// Local fixture only: exercise the real CLI/fallback/page transport plumbing, not Douyin's limit.
import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {DatabaseSync} from 'node:sqlite';
import {makeWorkCommentWatch} from '../src/douyin/work-comment-watch.mjs';import {makeOfficialCli} from '../src/douyin/official-cli.mjs';import {makeCreatorWeb} from '../src/douyin/creator-web.mjs';
const uid='810000001',ids=['710000001','710000002','710000003'],start=1700000000000,dir=await mkdtemp(join(tmpdir(),'ds-read-budget-'));
let clock=start;const attempts=[],pages=[];const note=kind=>attempts.push({kind,at:clock});
function page(){let url='about:blank',closed=false;const locator={count:async()=>0,filter:()=>locator,evaluateAll:async()=>false};return {url:()=>url,isClosed:()=>closed,close:async()=>{closed=true;},goto:async u=>{url=u;},locator:()=>locator,evaluate:async(_fn,{path})=>{let b;
 if(path.includes('user/info'))b={status_code:0,user:{uid}};
 else if(path.includes('item/list')){note('web-work');b={status_code:0,items:ids.map(id=>({id})),has_more:0};}
 else if(path.includes('/comment/list/')){note('web-comment');await new Promise(r=>setImmediate(r));const q=new URL(path,'https://www.douyin.com').searchParams,id=q.get('aweme_id');b={status_code:0,comments:[{cid:id+'1',text:'fixture',user:{uid:'820000001'},create_time:start/1000+1}],cursor:Number(q.get('cursor'))+1,has_more:Number(q.get('cursor'))<14?1:0};}
 else throw Error(path);return {status:200,text:JSON.stringify(b)};
}};}
const web=makeCreatorWeb({runtime:dir,browserPath:()=>'/fixture',launch:async()=>({on(){},pages:()=>pages,newPage:async()=>{const p=page();pages.push(p);return p;},close:async()=>{}})});
const cli=makeOfficialCli({runtime:dir,creator:web,resource:{state:{phase:'ready'},executable:async()=>'/fixture',close:async()=>{}},runner:async(_f,a)=>{if(a[0]==='auth')return {ok:true,data:{logged_in:false}};note('cli-'+a.slice(0,2).join(' '));return {ok:false,error:{code:'MISSING_SCOPE'}};}});
const opts={runtime:dir,cli,now:()=>clock,wait:async(ms,signal)=>{await new Promise(r=>setImmediate(r));signal.throwIfAborted();clock+=ms;},interval:0,configured:()=>true,generate:async()=>{throw Error('scan must finish first');}};
let watch=makeWorkCommentWatch(opts);
try{
 await watch.configure({enabled:true,confirmed:true,expectedUid:uid});clock++;await watch.tick();clock+=5000;await watch.tick();
 assert.equal(watch.status().paused,false);assert(attempts.length>80);assert.equal(watch.status().phase,'reply');assert.equal(watch.status().requestLimit,undefined);
 assert(attempts.slice(1).every((v,i)=>v.at-attempts[i].at>=2000),JSON.stringify(attempts));assert(watch.status().queued>0);const queued=watch.status().queued;
 console.log('PASS '+attempts.length+' reads across three workers without count pause; every start gap >= 2000ms, discovered queue retained.');
 await watch.close();
 function saved(edit){const db=new DatabaseSync(join(dir,'work-comments.sqlite'));try{const s=JSON.parse(db.prepare('SELECT value FROM config').get().value);edit(s,db);db.prepare('UPDATE config SET value=?').run(JSON.stringify(s));return s.readAfter;}finally{db.close();}}
 const fence=saved((s,db)=>{s.requestsUsed=80;s.paused=true;s.detail='已达到本地 80 次读取预算，进度已保留；请稍后手动继续。结果不明的回复不会重发。';db.prepare('INSERT INTO handled VALUES(?,?,?,?)').run(uid,ids[0],'910000001','reserved');});
 watch=makeWorkCommentWatch(opts);assert.equal(watch.status().paused,false);assert.equal(watch.status().queued,queued);assert.equal(watch.status().uncertain,1);assert.equal(watch.status().requestsUsed,undefined);
 await watch.close();saved(s=>{assert.equal(s.readAfter,fence);assert(!Object.hasOwn(s,'requestsUsed'));s.requestsUsed=80;s.paused=true;s.detail='平台要求限流，已暂停。请稍后手动继续；结果不明的回复不会重发。';});
 watch=makeWorkCommentWatch(opts);assert(watch.status().paused);assert.match(watch.status().detail,/平台要求限流/);assert.equal(watch.status().queued,queued);assert.equal(watch.status().uncertain,1);
 console.log('PASS old local-count pause cleared on reload; pacing deadline, queue and uncertain-write reservation preserved; platform rate-limit pause unchanged.');
}finally{await watch.close();await cli.close();await rm(dir,{recursive:true,force:true});}
