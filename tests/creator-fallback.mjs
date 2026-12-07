import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {makeOfficialCli,canUseCreator} from '../src/douyin/official-cli.mjs';
import {creatorIdentity,creatorItems,commentItems,replyReceipt,recoverReply,parseWebJSON,makeCreatorWeb,embeddedReplies,settleReply} from '../src/douyin/creator-web.mjs';
const down={ok:false,error:{code:'API_ERROR',message:'err_no=28001056 message=该能力API已下线',http_status:200}};
assert(canUseCreator('video upload',down));assert(canUseCreator('comment reply',down));
assert(!canUseCreator('video publish',down));assert(!canUseCreator('avatar create',down));
for(const r of [{ok:true,data:[]},{ok:false,error:{code:'WRITE_OUTCOME_UNKNOWN'}},{ok:false,error:{code:'API_ERROR',message:'temporary error'}},{ok:false,error:{code:'TIMEOUT'}},{ok:false,error:{code:'API_ERROR',message:'err_no=28003018'}}])assert(!canUseCreator('comment reply',r));
assert(canUseCreator('video list',{ok:false,error:{code:'AUTH_REQUIRED'}}));
const missingFlag={ok:false,exitCode:1,error:{code:'INVALID_ARGUMENT',message:'unknown flag: --output'}};
assert(canUseCreator('video upload',missingFlag));assert(!canUseCreator('video publish',missingFlag));
assert(!canUseCreator('video upload',{...missingFlag,error:{code:'INVALID_ARGUMENT',message:'server error'}}));
assert(canUseCreator('comment reply',{ok:false,exitCode:1,error:{code:'INVALID_ARGUMENT',message:'unknown command "comment" for "douyin-open-cli"'}}));
const own='7710000000000000001',other='7710000000000000002',video='7710000000000000003',cid='7710000000000000004',newcid='7710000000000000005';
assert.equal(parseWebJSON('{"id":7710000000000000003,"title":"数字7710000000000000003"}').id,video);
assert.throws(()=>creatorIdentity({status_code:0,data:{}}),/尚未登录/);
assert.deepEqual(creatorIdentity({status_code:0,user:{uid:own,nickname:'本人'}}),{uid:own,nickname:'本人'});
assert.throws(()=>creatorItems({status_code:0}),/格式/);
assert.equal(creatorItems({status_code:0,aweme_list:[{aweme_id:video,desc:'作品'}],has_more:0}).items[0].id,video);
const creatorItem=creatorItems({status_code:0,items:[{id:video,description:'私密测试作品',review:{status:2},metrics:{comment_count:'0'}}],has_more:false}).items[0];
assert.equal(creatorItem.id,video);assert.equal(creatorItem.title,'私密测试作品');assert.deepEqual(creatorItem.status,{status:2});
assert.throws(()=>creatorItems({status_code:8}),/登录/);
assert.equal(commentItems({status_code:0,comments:[{cid,text:'hello'}],has_more:0}).items[0].id,cid);
assert.deepEqual(commentItems({status_code:0,comments:null,total:0,has_more:0}).items,[]);
assert.throws(()=>commentItems({status_code:0,comments:null,total:1,has_more:0}),/格式/);
assert.throws(()=>commentItems({status_code:0,comments:[]}),/格式/);
assert.throws(()=>commentItems({status_code:0,comments:[],has_more:'0'}),/格式/);
const args={videoId:video,commentId:cid,text:'收到'};
const receipt={status_code:0,comment:{cid:newcid,aweme_id:video,reply_id:cid,text:'收到'}};
assert.equal(replyReceipt(receipt,args).verified,true);
const nativeReceipt={status_code:0,comment:{cid:newcid,reply_id:cid,text:'收到'}};
assert.throws(()=>replyReceipt(nativeReceipt,args),/回执/);
const proof={videoId:video,commentId:cid,userId:own,items:[{id:newcid,text:'收到',replyTo:cid,userId:own}]};
assert.equal(replyReceipt(nativeReceipt,args,proof).verifiedBy,'reply-list');
assert.throws(()=>replyReceipt(nativeReceipt,args,{...proof,videoId:other}),/回执/);
assert.throws(()=>replyReceipt(nativeReceipt,args,{...proof,userId:other}),/回执/);
const beforeReply={items:[],hasMore:false},afterReply={items:proof.items,hasMore:false};
assert.equal(recoverReply(beforeReply,afterReply,{...args,userId:own}).id,newcid);
assert.throws(()=>recoverReply({...beforeReply,hasMore:true},afterReply,{...args,userId:own}),/回执/);
assert.throws(()=>recoverReply(beforeReply,{...afterReply,hasMore:true},{...args,userId:own}),/回执/);
assert.throws(()=>recoverReply(beforeReply,{...afterReply,hasMore:undefined},{...args,userId:own}),/回执/);
assert.throws(()=>recoverReply(afterReply,afterReply,{...args,userId:own}),/回执/);
assert.throws(()=>recoverReply(beforeReply,afterReply,{...args,userId:other}),/回执/);
assert.throws(()=>recoverReply(beforeReply,{items:[...proof.items,{...proof.items[0],id:other}]},{...args,userId:own}),/回执/);
for(const comment of [{...receipt.comment,text:'OTHER'},{...receipt.comment,reply_id:other},{...receipt.comment,aweme_id:other},{...receipt.comment,cid:undefined}])
 assert.throws(()=>replyReceipt({status_code:0,comment},args),/回执/);

const temp=await mkdtemp(join(tmpdir(),'creator-fallback-'));let state='down',order=[],checks=0;
const resource={state:{phase:'ready'},inspect:async()=>({phase:'ready'}),executable:async()=>'/fixture',close:async()=>{}};
let identity={uid:own,nickname:'本人'};
const creator={status:()=>({phase:'verified',account:identity}),execute:async(p,o)=>{order.push('creator');assert.equal(o.expectedAccount?.uid,p.write?own:undefined);return {ok:true,data:{items:[]}};},close:async()=>{}};
const cli=makeOfficialCli({runtime:temp,resource,creator,runner:async(_f,a)=>{
 if(a[0]==='auth'){checks++;return {ok:true,data:{logged_in:true,open_id:'official-fixture'}};}
 order.push('cli');if(state==='throw')throw Error('timeout');return state==='ok'?{ok:true,data:{items:[]}}:state==='unknown'?{ok:false,error:{code:'WRITE_OUTCOME_UNKNOWN'}}:down;
}});
try{
 let r=await cli.prepare({command:'video list',fields:{count:'1'}});assert.deepEqual(order,['cli','creator']);assert.equal(r.source,'creator-web');assert.equal(r.attempts[0].error.code,'API_ERROR');
 order=[];state='ok';r=await cli.prepare({command:'video list'});assert.deepEqual(order,['cli']);assert.equal(r.source,'cli');
 order=[];state='down';r=await cli.prepare({command:'avatar voice config'});assert.deepEqual(order,['cli']);
 order=[];state='unknown';r=await cli.prepare({command:'video get',fields:{'video-id':video}});assert.deepEqual(order,['cli']);
 order=[];state='throw';await assert.rejects(cli.prepare({command:'video list'}),/timeout/);assert.deepEqual(order,['cli']);
 state='down';order=[];r=await cli.prepare({command:'video get',raw:JSON.stringify({ItemId:video})});assert.deepEqual(order,['cli']);assert(r.fallbackBlocked);
 order=[];const p=await cli.prepare({command:'comment reply',fields:{'video-id':video,'comment-id':cid,text:'收到'}});
 assert.equal(order.length,0);assert(p.confirmation.preview['备用网页账号'].includes(own));
 await cli.confirm(p.confirmation.id);assert.deepEqual(order,['cli','creator']);await assert.rejects(cli.confirm(p.confirmation.id),/失效/);
 console.log('PASS CLI first, empty success, explicit refusals, unknown/timeout no retry, raw rejection, one-shot write and account binding.');
}finally{await cli.close();await rm(temp,{recursive:true,force:true});}

// Exercise the adapter's own-work gate with actual adapter logic and a fake browser.
// There is no network, no account and no write in this fixture.
let requests=[];
function page(){
 let url='about:blank';
 return {context:()=>({newCDPSession:async()=>({on:()=>{},send:async()=>{},detach:async()=>{}})}),route:async()=>{},unroute:async()=>{},on:()=>{},off:()=>{},url:()=>url,goto:async u=>{url=u;},close:async()=>{},isClosed:()=>false,
 locator:()=>({count:async()=>0}),evaluate:async(_fn,a)=>{
  requests.push(a.path);
  const b=a.path.startsWith('/web/api/media/user/info/')?{status_code:0,user:{uid:own,nickname:'本人'}}:
    a.path.startsWith('/web/api/creator/item/list')?{status_code:0,aweme_list:[{aweme_id:video,desc:'本人的作品'}],has_more:0}:
    a.path.startsWith('/aweme/v1/web/user/profile/self/')?{status_code:0,user:{uid:own}}:
    a.path.startsWith('/aweme/v1/web/comment/publish/')?receipt:
    a.path.includes('/comment/read/aweme/v1/web/comment/list/reply/')?{status_code:0,comments:[],cursor:0,has_more:0}:
    {status_code:0,comments:[{cid,text:'hello',reply_comment_total:0,reply_comment:[]}],has_more:0};
  return {status:200,text:JSON.stringify(b)};
 }};
}
const runtime=await mkdtemp(join(tmpdir(),'creator-web-fixture-'));
const fake={on:()=>{},newPage:async()=>page(),close:async()=>{}};
const web=makeCreatorWeb({runtime,browserPath:()=>'/fixture',launch:async()=>fake});
try{
 const p={command:'comment reply',write:true,fields:{'video-id':video,'comment-id':cid,text:'收到'},files:[]};
 let r=await web.execute({...p,fields:{...p.fields,'video-id':other}},{expectedAccount:identity});assert.equal(r.error.code,'CREATOR_NOT_OWN_WORK');assert(!requests.some(s=>s.includes('/comment/')));
 requests=[];r=await web.execute(p,{expectedAccount:{uid:other}});assert.equal(r.error.code,'CREATOR_ACCOUNT_CHANGED');assert(!requests.some(s=>s.includes('/comment/')));
 requests=[];r=await web.execute(p);assert.equal(r.error.code,'CREATOR_CONFIRM_REQUIRED');assert(!requests.some(s=>s.includes('/comment/')));
 requests=[];r=await web.execute(p,{expectedAccount:identity});assert.equal(r.ok,true);assert.equal(requests.filter(s=>s.includes('/comment/publish/')).length,1);
 assert(requests.some(s=>s.includes('/comment/read/aweme/v1/web/comment/list/reply/')));
 console.log('PASS own-work gate, creator identity changes, required confirmation, dedicated reply read API and exact comment receipt.');
}finally{await web.close();await rm(runtime,{recursive:true,force:true});}
{
 const dir=await mkdtemp(join(tmpdir(),'creator-lock-'));let begin,release,calls=0;
 const entered=new Promise(r=>begin=r),wait=new Promise(r=>release=r);
 const c=makeOfficialCli({runtime:dir,resource,runner:async()=>{calls++;return down;},creator:{status:()=>({phase:'verified'}),check:async()=>{begin();await wait;return {phase:'verified'};},close:async()=>{}}});
 try{
  const checking=c.creatorCheck();await entered;
  await assert.rejects(c.prepare({command:'video list'}),/等待|结束/);
  await assert.rejects(c.creatorLogin(),/结束/);assert.equal(calls,0);release();await checking;
  console.log('PASS creator login/check/close share operation lock with CLI business calls.');
 }finally{release();await c.close();await rm(dir,{recursive:true,force:true});}
}
{
 const dir=await mkdtemp(join(tmpdir(),'creator-origin-')),oldLocation=globalThis.location,oldFetch=globalThis.fetch;
 let sent=false;globalThis.location={origin:'https://untrusted.invalid'};
 globalThis.fetch=async()=>{sent=true;throw Error('must not send');};
 const p={...page(),evaluate:async(fn,a)=>fn(a)};
 const c=makeCreatorWeb({runtime:dir,browserPath:()=>'/fixture',launch:async()=>({on:()=>{},newPage:async()=>p,close:async()=>{}})});
 try{const r=await c.execute({command:'video list',fields:{},files:[]});assert.equal(r.error.code,'CREATOR_ACCOUNT_CHANGED');assert.equal(sent,false);console.log('PASS navigation race rejects wrong-origin fetch before network transmission.');}
 finally{globalThis.location=oldLocation;globalThis.fetch=oldFetch;await c.close();await rm(dir,{recursive:true,force:true});}
}

{
 const dir=await mkdtemp(join(tmpdir(),'creator-page-reuse-'));let navigations=0,closed=0;const pages=[];
 const context={on:()=>{},pages:()=>pages,newPage:async()=>{const p=page(),go=p.goto;p.goto=async u=>{navigations++;await go(u);};pages.push(p);return p;},close:async()=>closed++};
 const c=makeCreatorWeb({runtime:dir,browserPath:()=>'/fixture',launch:async()=>context});
 try{
  await c.check();await c.check();
  for(let i=0;i<2;i++)assert((await c.execute({command:'video get',fields:{'video-id':video},files:[]})).ok);
  for(let i=0;i<2;i++)assert((await c.execute({command:'comment list',fields:{'video-id':video},files:[]})).ok);
  await c.check();assert.equal(pages.length,2);assert.equal(navigations,2);assert.equal(closed,0);
  console.log('PASS repeated account, own-work and comment reads reuse two pages with two initial navigations.');
 }finally{await c.close();await rm(dir,{recursive:true,force:true});}
}

// A read can trigger verification after the initial page gate. No real request.
{
const runtime=await mkdtemp(join(tmpdir(),'captcha-gate-')),uid='7710000000000000001',vid='7710000000000000002',cid='7710000000000000003',rid='7710000000000000004';
let challenged=false,posts=0,front='',pages=[],commentReads=0;
function makePage(){let url='about:blank';const p={url:()=>url,isClosed:()=>false,goto:async u=>url=u,bringToFront:async()=>{front=url;},close:async()=>{},on:()=>{},off:()=>{},route:async()=>{},unroute:async()=>{},context:()=>({newCDPSession:async()=>({on:()=>{},send:async()=>{},detach:async()=>{}})}),locator:()=>({count:async()=>url.includes('/video/')&&challenged?1:0}),evaluate:async(_fn,a)=>{let b;
if(a.path.startsWith('/web/api/media/user/info/')||a.path.startsWith('/aweme/v1/web/user/profile/self/'))b={status_code:0,user:{uid,nickname:'fixture'}};
else if(a.path.startsWith('/web/api/creator/item/list'))b={status_code:0,aweme_list:[{aweme_id:vid}],has_more:0};
else if(a.path.includes('/comment/read/aweme/v1/web/comment/list/reply/')){challenged=true;b={status_code:0,comments:[],has_more:0};}
else if(a.path.startsWith('/aweme/v1/web/comment/publish/')){posts++;b={status_code:0,comment:{cid:rid,aweme_id:vid,reply_id:cid,text:'fixture reply'}};}
else {if(++commentReads===2)challenged=true;b={status_code:0,comments:[{cid,text:'fixture comment',user:{uid},reply_comment_total:0,reply_comment:[]}],has_more:0};}
return {status:200,text:JSON.stringify(b)};}};pages.push(p);return p;}
const web=makeCreatorWeb({runtime,browserPath:()=>'/fixture',launch:async()=>({pages:()=>pages,newPage:async()=>makePage(),on:()=>{},close:async()=>{}})});
try{await web.openLogin();const r=await web.execute({command:'comment reply',write:true,fields:{'video-id':vid,'comment-id':cid,text:'fixture reply'},files:[]},{expectedAccount:{uid}});await web.openLogin();assert.equal(r.error?.code,'CREATOR_VERIFY_REQUIRED');assert.equal(posts,0);assert.equal(web.status().phase,'verification_required');assert(front.includes('/video/'));console.log('PASS late CAPTCHA stops POST and focuses existing verification page without clearing account.');}finally{await web.close();await rm(runtime,{recursive:true,force:true});}

}

{
 const args={videoId:video,commentId:cid,count:'50'};
 const row={cid:newcid,reply_id:cid,aweme_id:video,text:'收到',user:{uid:own}};
 const parent={cid,reply_comment_total:1,reply_comment:[row]};
 assert.equal(embeddedReplies(parent,args).items[0].id,newcid);
 assert.equal(embeddedReplies(parent,args).hasMore,false);
 assert.equal(embeddedReplies({...parent,reply_comment_total:2},args).hasMore,true);
 assert.throws(()=>embeddedReplies({...parent,reply_comment_total:2},{...args,cursor:'1'}),/部分回复/);
 for(const bad of [{...parent,cid:other},{...parent,aweme_id:other},{...parent,reply_comment_total:undefined},{...parent,reply_comment:null},{...parent,reply_comment_total:2,reply_comment:[row,row]}, {...parent,reply_comment:[{...row,reply_id:other}]}, {...parent,reply_comment:[{...row,aweme_id:other}]}])assert.throws(()=>embeddedReplies(bad,args),/格式/);
 assert.deepEqual(embeddedReplies({cid,reply_comment_total:0,reply_comment:null},args).items,[]);
 const nested=embeddedReplies({...parent,reply_comment:[{...row,reply_to_reply_id:other}]},args);assert.equal(nested.items[0].replyTo,other);assert.throws(()=>recoverReply({items:[],hasMore:false},nested,{...args,text:'收到',userId:own}),/回执/);
 console.log('PASS embedded reply parent/work scope, count completeness, truncated pagination, missing data and duplicate-ID rejection.');
}

{
 let reads=0,waits=[];const args={videoId:video,commentId:cid,text:'收到',userId:own};
 const before={items:[],hasMore:false},after={items:[{id:newcid,replyTo:cid,text:'收到',userId:own}],hasMore:false};
 const result=await settleReply({before,args,read:async()=>++reads===1?before:after,wait:async ms=>waits.push(ms)});
 assert.equal(result.id,newcid);assert.equal(reads,2);assert.deepEqual(waits,[1200]);
 reads=0;await assert.rejects(settleReply({before,args,read:async()=>{reads++;return before;},wait:async()=>{}}),/回执/);assert.equal(reads,3);
 reads=0;await assert.rejects(settleReply({before,args,read:async()=>{reads++;throw Object.assign(Error('verify'),{code:'CREATOR_VERIFY_REQUIRED'});},wait:async()=>{}}),e=>e.code==='WRITE_OUTCOME_UNKNOWN'&&e.causeCode==='CREATOR_VERIFY_REQUIRED');assert.equal(reads,1);
 reads=0;assert.equal((await settleReply({response:receipt,before,args,read:async()=>{reads++;throw Error('must not read');}})).id,newcid);assert.equal(reads,0);
 await assert.rejects(settleReply({response:{status_code:42},before,args,read:async()=>{reads++;}}),/业务码/);assert.equal(reads,0);
 console.log('PASS eventual-consistency readback succeeds without resubmission; three-read cap and immediate verification stop.');
}

{
 const runtime=await mkdtemp(join(tmpdir(),'creator-auto-login-')),launches=[];let authenticated=false,front=0,opens=0;
 const web=makeCreatorWeb({runtime,browserPath:()=>'/fixture',launch:async(_dir,opts)=>{
  launches.push(opts.headless);const pages=[];return {pages:()=>pages,on(){},close:async()=>{},newPage:async()=>{
   let url='about:blank';opens++;const p={url:()=>url,goto:async next=>{url=next;},isClosed:()=>false,close:async()=>{},bringToFront:async()=>{front++;},
    locator:()=>({count:async()=>0,filter:()=>({evaluateAll:async()=>false})}),evaluate:async()=>({status:200,text:JSON.stringify(authenticated?{status_code:0,user:{uid:own,nickname:'本人'}}:{status_code:8})})};pages.push(p);return p;
  }};
 }});
 try{
  const result=await web.execute({command:'video list',fields:{}},{});assert.equal(result.error.code,'CREATOR_LOGIN_REQUIRED');
  assert.deepEqual(launches,[true,false]);assert.equal(opens,2);assert.equal(front,1);
  await assert.rejects(web.check(),/尚未登录/);assert.equal(opens,2);assert.equal(launches.length,2);
  authenticated=true;const verified=await web.check();assert.equal(verified.account.uid,own);assert.equal(verified.phase,'verified');assert.equal(verified.browserMode,null);
  console.log('PASS one headless-to-visible login handoff, repeated manual check reuses window, verified identity retained without replay.');
 }finally{await web.close();await rm(runtime,{recursive:true,force:true});}
}
