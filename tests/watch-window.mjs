// Local business and browser doubles: no network, account, key or public write.
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {makeWorkCommentWatch} from '../src/douyin/work-comment-watch.mjs';
import {makeOfficialCli} from '../src/douyin/official-cli.mjs';
import {makeCreatorWeb} from '../src/douyin/creator-web.mjs';
const dir=await mkdtemp(join(tmpdir(),'ds-batch-')),ids=Array.from({length:7},(_,i)=>String(123000001+i)),uid='818181818',author='898989898',since=1710000000000;
let t=since,fail429=false,models=0,reads=0,inRead=0,maxRead=0;const batches=[],sent=[],windows=[],workTabs=[];
const mgr='https://creator.douyin.com',origin='https://www.douyin.com';
let readBarrier;
function page(){
 let url='about:blank',closed=false;const locator={count:async()=>0,filter:()=>locator,evaluateAll:async()=>false};
 const p={url:()=>url,isClosed:()=>closed,close:async()=>{closed=true;},goto:async u=>{url=u;if(u.startsWith(origin+'/video/'))workTabs.push(p);},locator:()=>locator,
 evaluate:async(fn,{path})=>{let data;
 if(path.includes('user/info'))data={status_code:0,user:{uid}};
 else if(path.includes('item/list'))data={status_code:0,items:ids.map(id=>({aweme_id:id,desc:'作品 '+id})),has_more:0};
 else if(path.includes('comment/list')){inRead++;maxRead=Math.max(maxRead,inRead);reads++;try{await readBarrier();if(fail429)return {status:429,text:''};
 const q=new URL(path,origin).searchParams,id=q.get('aweme_id'),next=q.get('cursor')==='2';
 data={status_code:0,comments:[{cid:id+(next?'2':'1'),text:'本地'+id,user:{uid:author},create_time:since/1000+1,reply_comment_total:0}],has_more:next?0:1,cursor:next?'0':'2'};
 }finally{inRead--;}}
 else throw Error(path);return {status:200,text:JSON.stringify(data)};}};return p;
}
const pages=[];
const web=makeCreatorWeb({runtime:dir,browserPath:()=>'/fixture',launch:async()=>({on(){},pages:()=>pages,newPage:async()=>{const p=page();pages.push(p);return p;},close:async()=>{}})});
const empty={ok:true,data:{items:[],hasMore:false},source:'creator-web'};
const creator={...web,execute:async(p,opts)=>{
 if(p.command==='comment reply-list')return empty;
 if(p.command==='comment reply'){p.watchGuard();p.watchDispatch?.();const f=p.fields;sent.push({w:f['video-id'],c:f['comment-id'],at:t});return {ok:true,data:{id:'991212121',submitted:true,verified:true,videoId:f['video-id'],commentId:f['comment-id'],text:f.text}};}
 return web.execute(p,opts);
}};
const cli=makeOfficialCli({runtime:dir,creator,resource:{state:{phase:'ready'},executable:async()=>'/fixture',close:async()=>{}},runner:async(_file,args)=>{
 if(args[0]==='auth')return {ok:true,data:{logged_in:false}};
 return {ok:false,error:{code:'MISSING_SCOPE'}};
}});
const ops={...cli,watchReadWindow:async(rows,opts)=>{
 batches.push(rows.map(v=>v.id));
 // Hold fixture responses until every read in this batch has actually started.
 // A 4ms sleep cannot establish overlap on a busy/Windows event loop.
 let arrived=0,timer;const ready=Promise.withResolvers();
 readBarrier=()=>{
  timer??=setTimeout(()=>ready.reject(Error('Read batch did not start concurrently')),5000);
  if(++arrived===rows.length){clearTimeout(timer);ready.resolve();}
  return ready.promise;
 };
 try{return await cli.watchReadWindow(rows,opts);}finally{clearTimeout(timer);}
},releaseWatchWindow:async()=>{windows.push(workTabs.filter(p=>!p.isClosed()).length);await cli.releaseWatchWindow();}};
let draws=0;const samples=[0,0.5,1-Number.EPSILON];
const options={runtime:dir,cli:ops,now:()=>t,interval:0,wait:async(ms,signal)=>{await new Promise(r=>setImmediate(r));signal.throwIfAborted();t+=ms;},random:()=>samples[(draws++)%3],configured:()=>true,generate:async()=>{models++;return '模拟回复';}};
let watch=makeWorkCommentWatch(options);const tick=async(ms=Math.max(1,watch.status().next-t))=>{t+=ms;await watch.tick();};
try{
 await watch.configure({enabled:true,confirmed:true,expectedUid:uid});await tick();await tick();
 assert.equal(watch.status().queued,6);assert.equal(models,0);assert.equal(sent.length,0);assert.equal(maxRead,3);
 await watch.close();watch=makeWorkCommentWatch(options);await tick();assert.equal(models,0);await tick();
 assert.deepEqual(windows,[3,3,1]);assert.equal(workTabs.length,7);assert(workTabs.every(p=>p.isClosed()));
 assert.deepEqual(batches.map(b=>b.length),[3,3,3,3,1,1]);assert.equal(reads,14);assert.equal(watch.status().phase,'reply');assert.equal(watch.status().queued,14);assert.equal(models,0);
 for(let i=0;i<80&&watch.status().queued;i++){await tick();if(sent.length===1&&i===0){
   const deadline=watch.status().next;assert.equal(deadline-t,5000);
   await watch.close();watch=makeWorkCommentWatch(options);
   assert.equal(watch.status().next,deadline);assert.equal(draws,1);
   await tick(4999);assert.equal(sent.length,1);assert.equal(draws,1);
  }}
 assert.equal(sent.length,14);assert.equal(watch.status().queued,0);assert.equal(new Set(sent.map(v=>v.c)).size,14);
 assert.deepEqual(sent.map(v=>v.w),ids.flatMap(id=>[id,id]));assert(sent.slice(1).every((v,i)=>v.at-sent[i].at>=[5000,7500,10000][i%3]));assert.equal(draws,14);
 console.log('PASS 7 works: 3 + 3 + 1 work tabs in one context, each reused across 2 pages, peak concurrent reads = '+maxRead+'. All 14 jobs queued before first model call.');
 console.log('PASS groups 2/2/2/2/2/2/2; 14 unique fixture sends; min gap '+Math.min(...sent.slice(1).map((v,i)=>v.at-sent[i].at))+' ms; each gap respects sampled cooldown plus shared read pacing; queue/deadline survive restart, no early send or resample.');
 // A vendor executable may make its actual request just before exiting. Fence from completion, not process launch.
 const binding={uid,openId:'bound'},scope={binding,guard:()=>{},signal:new AbortController().signal};
 let clock=0,deadline=0,webAt;
 const primary={state:{phase:'ready'},executable:async()=>'/fixture',close:async()=>{}};
 const slow=makeOfficialCli({runtime:dir,resource:primary,creator:{check:async()=>({phase:'verified',account:{uid}}),close:async()=>{},execute:async p=>{
  if(p.command==='video get')return {ok:true,account:{uid},data:{items:[{id:ids[0]}]}};
  webAt=clock;return {ok:true,data:{}};
 }},runner:async(_f,a)=>{
  if(a[0]==='auth')return {ok:true,data:{logged_in:true,open_id:'bound'}};
  if(a[0]==='video')return {ok:true,data:{items:[{id:ids[0]}],hasMore:false}};
  assert(!a.includes('--dry-run'));clock+=9000;return {ok:false,error:{code:'MISSING_SCOPE'}};
 }});
 try{await slow.watchCommand('video list',{count:'1'},scope);
  await slow.watchCommand('comment reply',{'video-id':ids[0],'comment-id':ids[0]+'1',text:'fixture'},{...scope,source:'cli',onDispatch:()=>{deadline=clock+10000;},onSettled:()=>{deadline=clock+10000;},waitCooldown:async()=>{clock=Math.max(clock,deadline);}});
  assert.equal(webAt,19000);console.log('PASS slow CLI refused at t=9000; fallback not attempted before t=19000 (fixture clock).');
 }finally{await slow.close();}
 const legacy=await mkdtemp(join(tmpdir(),'ds-jitter-legacy-'));const d=new DatabaseSync(join(legacy,'work-comments.sqlite'));
 d.exec('CREATE TABLE config(id INTEGER PRIMARY KEY,value TEXT NOT NULL)');
 d.prepare('INSERT INTO config VALUES(1,?)').run(JSON.stringify({enabled:false,paused:false,ids:[],binding:null,next:0,epoch:0}));d.close();
 const migrated=makeWorkCommentWatch({...options,runtime:legacy});
 try{const check=new DatabaseSync(join(legacy,'work-comments.sqlite'));const v=JSON.parse(check.prepare('SELECT value FROM config').get().value);check.close();assert.equal(v.sendAfter,t+10000);}finally{await migrated.close();await rm(legacy,{recursive:true,force:true});}
 console.log('PASS legacy migration keeps a conservative 10s deadline.');
 fail429=true;for(let i=0;i<10&&!watch.status().paused;i++)await tick(65000);
 assert.equal(watch.status().paused,true);assert.match(watch.status().detail,/限流/);const count=reads;await tick(65000);assert.equal(reads,count);assert(workTabs.every(p=>p.isClosed()));
 console.log('PASS an HTTP 429 pauses subsequent windows and sending; read tabs are closed.');
}finally{await watch.close();await cli.close();await rm(dir,{recursive:true,force:true});}
