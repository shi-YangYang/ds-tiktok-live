import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {join} from 'node:path';
import {issue,numericId,watchPage,watchReceipt,rateLimited} from './watch-douyin.mjs';

const minute=60000,hard=new Set(['WATCH_ACCOUNT','WATCH_ROUTE','WATCH_SCHEMA','CREATOR_ACCOUNT_CHANGED','CREATOR_LOGIN_REQUIRED','CREATOR_VERIFY_REQUIRED','AUTH_REQUIRED','TOKEN_EXPIRED','MISSING_SCOPE','WATCH_RATE_LIMIT','WATCH_READ_BUDGET','CREATOR_ACCESS_REFUSED','CREATOR_DRAFT_OPEN','RATE_LIMITED','RATE_LIMIT','TOO_MANY_REQUESTS']);
const defaults={enabled:false,paused:false,detail:'',ids:[],binding:null,since:0,epoch:0,next:0,last:0,failures:0,listCursor:'0',listSource:'',discover:0,phase:'catalogue',sendAfter:0,readAfter:0};
export function makeWorkCommentWatch({runtime,cli,generate,configured,now=Date.now,interval=5000,random=Math.random,wait=(ms,signal)=>delay(ms,undefined,{signal})}){
 const file=join(runtime,'work-comments.sqlite'),db=new DatabaseSync(file);
 db.exec(`PRAGMA busy_timeout=1500;
 CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY CHECK(id=1),value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS works(id TEXT PRIMARY KEY,title TEXT NOT NULL,due INTEGER NOT NULL,cursor TEXT NOT NULL,source TEXT NOT NULL,head INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS watch_scope(seq INTEGER PRIMARY KEY,id TEXT NOT NULL UNIQUE,title TEXT NOT NULL,cursor TEXT NOT NULL DEFAULT '0',source TEXT NOT NULL DEFAULT '',done INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS watch_pending(owner TEXT NOT NULL,work TEXT NOT NULL,comment TEXT NOT NULL,created INTEGER NOT NULL,body TEXT NOT NULL,source TEXT NOT NULL,PRIMARY KEY(owner,work,comment));
 CREATE TABLE IF NOT EXISTS watch_cursors(kind TEXT,subject TEXT,cursor TEXT,PRIMARY KEY(kind,subject,cursor));
 CREATE TABLE IF NOT EXISTS handled(owner TEXT,work TEXT,comment TEXT,state TEXT NOT NULL,PRIMARY KEY(owner,work,comment));`);
 const get=sql=>db.prepare(sql),load=()=>JSON.parse(get('SELECT value FROM config WHERE id=1').get().value);
 get('INSERT OR IGNORE INTO config VALUES(1,?)').run(JSON.stringify(defaults));
 const legacy=load();
 if(!legacy.phase){txLegacy();}
 function txLegacy(){db.exec('BEGIN IMMEDIATE');try{const v=load();if(!v.phase)get('UPDATE config SET value=? WHERE id=1').run(JSON.stringify({...v,phase:'catalogue',listCursor:'0',listSource:'',sendAfter:now()+10000,next:0}));db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}
 const resetRound=()=>db.exec('DELETE FROM watch_scope; DELETE FROM watch_cursors;');
 const put=s=>get('UPDATE config SET value=? WHERE id=1').run(JSON.stringify(s));
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
 const modify=(epoch,f)=>tx(()=>{const s=load();if(s.epoch!==epoch)throw issue('WATCH_STOP','值守已变更。');f(s);put(s);});
 // Retire only the old local-count pause. Platform/verification pauses and
 // uncertain-write reservations remain untouched; never discard queued work.
 if(Object.hasOwn(load(),'requestsUsed'))tx(()=>{
  const s=load();delete s.requestsUsed;
  if(s.paused&&s.detail==='已达到本地 80 次读取预算，进度已保留；请稍后手动继续。结果不明的回复不会重发。'){
   s.paused=false;s.detail='';s.next=0;s.failures=0;
  }
  put(s);
 });
 let flight=null,controller,closed=false,configuring=false;
 function status(){const s=load(),counts=s.binding?get('SELECT state,count(*) AS n FROM handled WHERE owner=? GROUP BY state').all(s.binding.uid):[];
  return {enabled:s.enabled,paused:s.paused,detail:s.detail,ids:s.ids,nickname:s.binding?.nickname||'',last:s.last,next:s.next,working:!!flight,
   readIntervalMs:2000,phase:s.phase,queued:get('SELECT count(*) AS n FROM watch_pending').get().n,scanned:get('SELECT count(*) AS n FROM watch_scope WHERE done=1').get().n,works:get('SELECT count(*) AS n FROM watch_scope').get().n,sent:counts.find(v=>v.state==='sent')?.n||0,uncertain:counts.find(v=>v.state==='reserved')?.n||0};}
 async function configure({enabled,resume=false,ids=[],confirmed=false,expectedUid}={}){
  if(typeof enabled!=='boolean'||closed)throw Error('值守设置无效。');
  if(!enabled){tx(()=>{const s=load();s.epoch++;s.enabled=false;s.paused=false;s.detail='';db.exec('DELETE FROM watch_pending');resetRound();put(s);});controller?.abort();arm();return status();}
  if(configuring||flight)throw Error('请等待当前检查结束。');
  if(confirmed!==true||!Array.isArray(ids)||ids.length>100||ids.some(v=>!numericId(v)))throw Error('请确认开启；作品 ID 必须是数字，最多 100 个。');
  const before=load();if(before.enabled&&!resume)throw Error('请先关闭值守再调整范围。');
  if(resume&&(!before.enabled||!before.paused))throw Error('当前不需要恢复。');
  configuring=true;
  try{
   if(!await configured())throw Error('请先在资源中心配置全局回复模型。');
   const b=await cli.watchIdentity();
   if(!resume&&expectedUid!==b.uid)throw Error('网页账号与确认时不同，请重新检查。');
   if(resume&&(b.uid!==before.binding.uid||b.openId!==before.binding.openId))throw Error('账号与开启时不同，请关闭后重新开启。');
   modify(before.epoch,s=>{
    if(!resume){db.exec('DELETE FROM works; DELETE FROM watch_pending');resetRound();Object.assign(s,defaults,{sendAfter:s.sendAfter||0,readAfter:s.readAfter||0,since:now(),binding:b,ids:[...new Set(ids)]});}
    Object.assign(s,{epoch:before.epoch+1,enabled:true,paused:false,detail:'',next:0,failures:0});
   });
  }finally{configuring=false;}
  arm();return status();
 }
 // A sibling SQLite lock is released by the OS after a crash. Only one worker polls the shared data directory.
 async function scan(s,signal){
  const guard=()=>{if(signal.aborted||closed||load().epoch!==s.epoch)throw issue('WATCH_STOP','值守已停止。');};
  let readQueue=Promise.resolve();
  // All workers share a persisted start-time fence, without a request-count cap.
  const beforeRead=(requestSignal=signal)=>{
   const task=readQueue.then(async()=>{
    guard();requestSignal.throwIfAborted();
    const state=load();
    const ms=(state.readAfter||0)-now();if(ms>0)await wait(ms,requestSignal);
    guard();requestSignal.throwIfAborted();
    change(x=>{x.readAfter=now()+2000;});
   });
   readQueue=task.catch(()=>{});return task;
  };
  const command=(cmd,fields,opts={})=>{guard();return cli.watchCommand(cmd,fields,{binding:s.binding,guard,signal,beforeRead,...opts});};
  const change=fn=>modify(s.epoch,x=>{guard();fn(x);});
  const checked=r=>{
   if(!r?.ok){const e=r?.error||{};
    if(rateLimited(r))throw issue('WATCH_RATE_LIMIT','平台要求限流，已暂停值守。');
    throw Object.assign(issue(e.code||'WATCH_API',e.message||'读取失败。'),{causeCode:e.causeCode});}
   return r;
  };
  const loop=(kind,id,cursor)=>{if(!get('INSERT OR IGNORE INTO watch_cursors VALUES(?,?,?)').run(kind,id,cursor).changes)throw issue('WATCH_SCHEMA','平台分页游标重复，已暂停。');};
  if(s.phase==='catalogue'){
   const fields={count:'30'},cursor=s.listCursor;
   if(s.listSource==='cli'&&cursor!=='0')fields['max-time']=cursor;
   const pg=watchPage(checked(await command('video list',fields,{cursor:s.listSource==='creator-web'?cursor:'0'})),'works');
   change(x=>{
    if(cursor!=='0'&&s.listSource!==pg.source){resetRound();x.listCursor='0';x.listSource='';return;}
    if(pg.more)loop('catalogue','',pg.cursor);
    for(const v of pg.items)if(!s.ids.length||s.ids.includes(v.id))get('INSERT OR IGNORE INTO watch_scope(id,title) VALUES(?,?)').run(v.id,v.title);
    x.listCursor=pg.cursor;x.listSource=pg.source;if(!pg.more)x.phase='scan';
   });return;
  }
  if(s.phase==='scan'){
   const first=get('SELECT seq FROM watch_scope WHERE done=0 ORDER BY seq LIMIT 1').get();
   if(!first){change(x=>{x.phase='reply';});return;}
   const end=(Math.floor((first.seq-1)/3)+1)*3;
   try{for(;;){
    guard();const group=get('SELECT * FROM watch_scope WHERE done=0 AND seq<=? ORDER BY seq').all(end);if(!group.length)break;
    const result=await cli.watchReadWindow(group,{binding:s.binding,guard,signal,beforeRead});guard();
    if(result.length!==group.length)throw issue('WATCH_SCHEMA','作品窗口没有返回完整结果。');
    change(()=>{
     for(let i=0;i<group.length;i++){
      const w=group[i],r=result[i];
      if(r.source==='creator-web'&&r.error?.code==='CREATOR_NOT_OWN_WORK'){
       // Removed/private since the catalogue snapshot: don't send previously collected rows for it.
       get('DELETE FROM watch_pending WHERE owner=? AND work=?').run(s.binding.uid,w.id);
       get('UPDATE watch_scope SET done=1 WHERE id=?').run(w.id);continue;
      }
      const pg=watchPage(checked(r),'comments');
      if(w.cursor!=='0'&&pg.source!==w.source)throw issue('WATCH_ROUTE','评论分页通道变化，已暂停。');
      const self=pg.source==='creator-web'?s.binding.uid:s.binding.openId;
      if(!self)throw issue('WATCH_ACCOUNT','无法确认评论账号。');
      if(pg.more)loop('comments',w.id,pg.cursor);
      for(const c of pg.items){
       if(!c.created)throw issue('WATCH_SCHEMA','评论缺少有效发布时间。');
       if(c.created<=s.since||!c.text.trim()||c.user===self)continue;
       if(!c.user)throw issue('WATCH_SCHEMA','无法区分评论作者。');
       get('INSERT OR IGNORE INTO watch_pending SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM handled WHERE owner=? AND work=? AND comment=?)')
        .run(s.binding.uid,w.id,c.id,c.created,c.text.slice(0,1500),pg.source,s.binding.uid,w.id,c.id);
      }
      get('UPDATE watch_scope SET cursor=?,source=?,done=? WHERE id=?').run(pg.cursor,pg.source,pg.more?0:1,w.id);
     }
    });
   }}finally{await cli.releaseWatchWindow?.();}
   if(!get('SELECT 1 FROM watch_scope WHERE done=0 LIMIT 1').get())change(x=>{x.phase='reply';});
   return;
  }
  // The queue is sealed throughout this phase. One work stays at the front until drained.
  const w=get(`SELECT p.*,s.title FROM watch_pending p JOIN watch_scope s ON s.id=p.work
   WHERE owner=? ORDER BY s.seq,p.created,p.comment LIMIT 1`).get(s.binding.uid);
  if(!w){change(x=>{resetRound();Object.assign(x,{phase:'catalogue',listCursor:'0',listSource:'',next:now()+minute});});return;}
  if(now()<(s.sendAfter||0))return;
  const key=[s.binding.uid,w.work,w.comment],remove=()=>get('DELETE FROM watch_pending WHERE owner=? AND work=? AND comment=?').run(...key);
  const finish=state=>tx(()=>{get('INSERT OR REPLACE INTO handled VALUES(?,?,?,?)').run(...key,state);remove();});
  if(get('SELECT 1 FROM handled WHERE owner=? AND work=? AND comment=?').get(...key)){remove();return;}
  async function alreadyReplied(){
   let cursor='0';const visited=new Set(),self=w.source==='creator-web'?s.binding.uid:s.binding.openId;
   for(let i=0;i<20;i++){
    const r=watchPage(checked(await command('comment reply-list',{'video-id':w.work,'page-size':'30','comment-id':w.comment,'page-token':cursor})),'comments');guard();
    if(r.source!==w.source)throw issue('WATCH_ROUTE','评论读取通道已变化。');
    if(r.items.some(v=>!v.user))throw issue('WATCH_SCHEMA','无法核对楼中楼作者。');
    if(r.items.some(v=>v.user===self))return true;if(!r.more)return false;
    if(visited.has(r.cursor))break;visited.add(r.cursor);cursor=r.cursor;
   }throw issue('WATCH_INCOMPLETE','无法排除本人已回复。');
  }
  let text;
  try{
   if(await alreadyReplied()){finish('skipped');return;}
   text=await generate({title:w.title,text:w.body},signal);guard();if(text===null){finish('skipped');return;}
   if(typeof text!=='string'||!text.trim()||[...text].length>120)throw Error('模型未生成可发表的短回复。');
   if(await alreadyReplied()){finish('skipped');return;}
  }catch(e){guard();if(['CREATOR_COMMENT_NOT_FOUND','CREATOR_NOT_OWN_WORK','CREATOR_REPLY_PAGE_UNAVAILABLE','WATCH_INCOMPLETE'].includes(e.code)){finish('skipped');return;}throw e;}
  // Sample once per reply. Persist the deadline; dispatch and completion reuse the same
  // delay, and restart must not shorten an already committed cooldown.
  const cooldownMs=5000+Math.floor(random()*5001);
  const cooldown=x=>{x.sendAfter=Math.max(x.sendAfter||0,now()+cooldownMs);};
  change(x=>{get('INSERT INTO handled VALUES(?,?,?,?)').run(...key,'reserved');cooldown(x);});
  const settled=()=>tx(()=>{const x=load();cooldown(x);put(x);});
  let reply;try{reply=await command('comment reply',{'video-id':w.work,'comment-id':w.comment,text},{source:w.source,onDispatch:()=>change(cooldown),onSettled:settled,waitCooldown:async()=>{guard();const ms=load().sendAfter-now();if(ms>0)await delay(ms,undefined,{signal});guard();}});}finally{settled();}
  if(!reply.ok&&reply.source==='creator-web'&&reply.error?.notDispatched===true&&['CREATOR_VERIFY_REQUIRED','CREATOR_LOGIN_REQUIRED','CREATOR_ACCOUNT_CHANGED','WATCH_READ_BUDGET'].includes(reply.error?.code)){
   get("DELETE FROM handled WHERE owner=? AND work=? AND comment=? AND state='reserved'").run(...key);checked(reply);
  }
  if(!reply.ok){remove();checked(reply);}
  finish(watchReceipt(reply,w.work,w.comment,text));
 }

 async function cycle(){
  let s=load();if(!s.enabled||s.paused||s.next>now()||configuring)return;
  const lock=new DatabaseSync(join(runtime,'work-comments.guard.sqlite'));
  try{try{lock.exec('BEGIN IMMEDIATE');}catch{return;}
   s=load();if(!s.enabled||s.paused||s.next>now()||configuring)return;
   controller=new AbortController();
   try{await scan(s,controller.signal);modify(s.epoch,x=>Object.assign(x,{last:now(),next:Math.max(x.next,now()+5000,x.phase==='reply'?(x.sendAfter||0):0),failures:0,detail:''}));}
   catch(e){if(load().epoch!==s.epoch||closed||e.code==='WATCH_STOP')return;
    modify(s.epoch,x=>{x.failures++;x.paused=hard.has(e.code)||hard.has(e.causeCode);x.detail=e.code==='WATCH_RATE_LIMIT'||e.causeCode==='WATCH_RATE_LIMIT'?'平台要求限流，已暂停。请稍后手动继续；结果不明的回复不会重发。':hard.has(e.causeCode)?'发送结果待核对，且账号需要验证。请完成验证再继续；这条不会重发。':x.paused?(e.message||'请核验账号。').slice(0,160):e.code==='WRITE_OUTCOME_UNKNOWN'?'有一条回复待核对，不会重发。':'本轮未完成，将稍后重查。';x.next=now()+Math.min(10*minute,15000*2**Math.min(x.failures-1,6));});
   }
  }finally{controller=null;lock.close();}
 }
 function tick(){if(closed)return Promise.resolve();if(!flight)flight=cycle().finally(()=>{flight=null;});return flight;}
 // Wake at the persisted deadline instead of rounding every reply onto a 5s tick.
 let timer;
 function arm(){
  clearTimeout(timer);if(closed||!interval)return;
  const s=load(),wait=s.enabled&&!s.paused&&s.next>now()?s.next-now():interval;
  timer=setTimeout(()=>void tick().catch(()=>{}).finally(arm),Math.min(2147483647,Math.max(1,wait)));timer.unref();
 }
 arm();
 return {status,configure,tick,async close(){closed=true;clearTimeout(timer);controller?.abort();await flight?.catch(()=>{});db.close();}};
}
