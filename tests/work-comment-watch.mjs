import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeWorkCommentWatch} from '../src/douyin/work-comment-watch.mjs';
import {makeOfficialCli} from '../src/douyin/official-cli.mjs';
import {watchPage,watchReceipt} from '../src/douyin/watch-douyin.mjs';

const runtime=await mkdtemp(join(tmpdir(),'ds-watch-')),uid='123456789001',work='123456789002',other='123456789003';
let time=1700000000000,idx=0;const now=()=>time,api={uid,nickname:'测试工位'},posts=[],cliCalls=[],inputs=[],entries=[],ownerReplies=new Set();
const webPage=(items,hasMore=false,cursor='0')=>({ok:true,data:{items,hasMore,cursor},account:api});
let gate=false,pagination=[],unknown=false,duringGenerate=null;
const creator={status:()=>({phase:'verified',account:api}),check:async()=>creator.status(),close:async()=>{},
 async execute(p,{expectedAccount}){
  assert.equal(expectedAccount.uid,uid);
  if(gate)return {ok:false,error:{code:'CREATOR_VERIFY_REQUIRED',message:'需要验证'}};
  const f=p.fields;
  if(p.command==='video list')return webPage([{id:work,title:'测试作品'},{id:other,title:'非选中作品'}]);
  assert.equal(f['video-id'],work);
  if(p.command==='comment list'){pagination.push(f['page-token']);return f['page-token']==='2'?webPage(entries.slice(2)):webPage(entries.slice(0,2),entries.length>2,'2');}
  if(p.command==='comment reply-list')return webPage(ownerReplies.has(f['comment-id'])?[{id:'88888888',userId:uid,text:'已回复'}]:[]);
  if(p.command==='comment reply'){p.watchGuard();posts.push(f['comment-id']);if(unknown)return {ok:false,error:{code:'WRITE_OUTCOME_UNKNOWN',...(unknown==='verify'?{causeCode:'CREATOR_VERIFY_REQUIRED'}:{})}};
   return {ok:true,data:{id:'99999999',text:f.text,videoId:work,commentId:f['comment-id'],submitted:true,verified:true}};}
  throw Error(p.command);
 }};
creator.readWindow=async(fields,opts)=>Promise.all(fields.map(f=>creator.execute({command:'comment list',fields:f},opts)));
let openId='';
const resource={state:{phase:'ready'},executable:async()=>'/local-fixture',close:async()=>{}};
const cli=makeOfficialCli({runtime,resource,creator,runner:async(_f,args)=>{
 cliCalls.push(args);if(args[0]==='auth')return {ok:true,data:{logged_in:!!openId,open_id:openId}};
 if(args[0]==='video')return {ok:false,error:{code:'API_ERROR',message:'err_no=28001056'}};
 if(args[1]==='reply')assert(args.includes('--dry-run')&&!args.includes('--yes'));
 return {ok:false,exitCode:1,error:{code:'INVALID_ARGUMENT',message:'unknown command "comment" for "douyin-open-cli"'}};
}});
const options={runtime,now,interval:0,cli,configured:()=>true,generate:async(input)=>{assert.deepEqual(Object.keys(input),['text']);const {text}=input;inputs.push(text);if(duringGenerate)await duringGenerate();return '谢谢留言';}};
let watch=makeWorkCommentWatch(options),peer;
const tick=async()=>{time+=65000;await watch.tick();};
const until=async done=>{for(let i=0;i<30&&!done();i++)await tick();assert(done(),'阶段应在限定轮数内完成');};
const add=(text,user=other,created=time)=>{const id=String(2333333300+(++idx));entries.push({id,userId:user,text,replyCount:0,createdAt:Math.floor(created/1000)});return id;};
try{
 await watch.tick();assert.equal(cliCalls.length,0);
 await assert.rejects(watch.configure({enabled:true,ids:[work]}),/确认/);
 add('启用前');await watch.configure({enabled:true,ids:[work],confirmed:true,expectedUid:uid});
 time+=1500;add('本人',uid);const replied=add('已人工回复');ownerReplies.add(replied);
 const fresh=add('新评论');await until(()=>posts.includes(fresh));assert.deepEqual(posts,[fresh]);assert.deepEqual(pagination.slice(0,2),['0','2']);
 await watch.close();watch=makeWorkCommentWatch(options);await tick();assert.equal(watch.status().sent,1);assert.deepEqual(posts,[fresh]);
 console.log('PASS default off, explicit account and scope, ignores historical/own/already answered, pages, sends once through CLI refusal then web, survives restart');
 const lost=add('不确定回执');unknown=true;await until(()=>posts.includes(lost));assert.equal(watch.status().uncertain,1);
 unknown=false;for(let i=0;i<3;i++)await tick();assert.equal(posts.filter(v=>v===lost).length,1);
 gate=true;await until(()=>watch.status().paused);const prev=cliCalls.length;await tick();assert.equal(cliCalls.length,prev);gate=false;
 openId='changed';await assert.rejects(watch.configure({enabled:true,resume:true,confirmed:true}),/不同/);openId='';
 await watch.configure({enabled:true,resume:true,confirmed:true});
 console.log('PASS unknown submission is durable, verification pauses polling, account swap cannot resume');
 unknown='verify';add('提交遇验证');for(let i=0;i<30&&!watch.status().paused;i++)await tick();
 assert(watch.status().paused&&watch.status().uncertain===2);unknown=false;await watch.configure({enabled:true,resume:true,confirmed:true});
 console.log('PASS verification after an ambiguous send pauses the worker and keeps the no-retry reservation');
 let release,started;const entered=new Promise(r=>started=r),hold=new Promise(r=>release=r);duringGenerate=async()=>{started();await hold;};
 add('暂停期间不能发送');peer=makeWorkCommentWatch(options);
 let run;
 for(let i=0;i<30;i++){time+=65000;run=watch.tick();if(await Promise.race([entered.then(()=>true),run.then(()=>false)]))break;}
 const before=posts.length;const beforePeer=cliCalls.length;await peer.tick();assert.equal(cliCalls.length,beforePeer);
 await peer.configure({enabled:false});release();await run;assert.equal(posts.length,before);assert.equal(watch.status().enabled,false);
 console.log('PASS two instances share one worker; turning off during generation fences the pending public reply');
 const crossed=makeOfficialCli({runtime,resource,creator:{...creator,execute:async()=>({ok:false,error:{code:'CREATOR_NOT_OWN_WORK'}})},runner:async(_f,args)=>args[0]==='auth'?{ok:true,data:{logged_in:true,open_id:'another-account'}}:{ok:true,data:{ItemList:[{ItemId:work}],HasMore:false}}});
 try{await assert.rejects(crossed.watchCommand('video list',{count:'1'},{binding:{uid,openId:'another-account'},guard:()=>{}}),e=>e.code==='WATCH_ACCOUNT');}finally{await crossed.close();}
 console.log('PASS two separately authorized accounts cannot be silently mixed');
 assert.throws(()=>watchPage({ok:true,source:'cli',data:{list:[]}},'works'),/格式/);
 assert.equal(watchPage({ok:true,source:'cli',data:{Data:{ItemList:[{ItemId:work}],HasMore:false}}},'works').items[0].id,work);
 assert.throws(()=>watchReceipt({ok:true,source:'cli',data:{}},work,fresh,'谢谢留言'),/回执/);
 assert.deepEqual(watchPage({ok:true,source:'cli',data:{err_no:0,data:{Cursor:0,HasMore:false,ItemIds:[],AwemeList:[],FilterReason:{}}}},'works'),{items:[],more:false,cursor:'0',source:'cli'});
 assert.throws(()=>watchPage({ok:true,source:'cli',data:{AwemeList:{},HasMore:false}},'works'),/格式/);
 const nested={ok:true,source:'cli',data:{err_no:0,data:{AwemeList:[{ItemInfo:{BaseInfo:{Id:work,CreateTime:1700000000,ItemTitle:'本人作品',Desc:'作品说明'}}}],HasMore:false,Cursor:1700000000000,ItemIds:[work]}}};
 assert.deepEqual(watchPage(nested,'works'),{items:[{id:work,title:'本人作品',created:1700000000000}],more:false,cursor:'0',source:'cli'});
 const next=structuredClone(nested);next.data.data.HasMore=true;delete next.data.data.Cursor;assert.equal(watchPage(next,'works').cursor,'1700000000000');
 const missing=structuredClone(nested);delete missing.data.data.AwemeList[0].ItemInfo.BaseInfo.Id;assert.throws(()=>watchPage(missing,'works'),e=>e.code==='WATCH_SCHEMA');
 const unsafe=structuredClone(nested);unsafe.data.data.AwemeList[0].ItemInfo.BaseInfo.Id=Number('7716054132037094698');assert.throws(()=>watchPage(unsafe,'works'),e=>e.code==='WATCH_SCHEMA');
 assert.throws(()=>watchPage({ok:true,source:'cli',data:{AwemeList:[null],HasMore:false}},'works'),e=>e.code==='WATCH_SCHEMA');
 console.log('PASS CLI nested ItemInfo.BaseInfo work ID/title/time and pagination; empty pages still valid, missing/unsafe IDs and unknown schemas still pause');
}finally{await peer?.close();await watch.close();await cli.close();await rm(runtime,{recursive:true,force:true});}
