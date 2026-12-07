import assert from 'node:assert/strict';
import vm from 'node:vm';
import {makeRoomCommentAPI,makeMention} from '../src/live/room-comment-api.mjs';

const room='https://live.douyin.com/12345';
const own='8888888888888888888',internalRoom='9999999999999999999';
const input={userId:'7777777777777777777',webcastUid:'webcast-target',secUid:'sec-target',user:'小鱼🐟',text:'今天也辛苦啦！',sourceMessageId:'incoming-1'};
function fixture(options={}){
  const calls=[],metrics={evaluations:0,sdk:0,abort:0};
  let active=true,url=room;
  const store={userStore:{userInfo:{id_str:own,sec_uid:'sec-own'}},roomStore:{roomInfo:{roomId:internalRoom}}};
  if(options.noIdentity)store.userStore.userInfo={};
  function require(id){
    if(id==='security')return {securitySdkInitWeb:async()=>{metrics.sdk++;await options.onSDK?.();return options.sdkStatus??'success';}};
    if(id==='device')return {f:function(){return {cookie_enabled:true,browser_version:'fixture',screen_width:1180};}};
  }
  require.m={
    mention:function(){return {rtfElements:[{type:2,value:'webcast_uid'}]};},
    security:function(){return {securitySdkInitWeb:function(){},isNeedInitSecuritySdk:function(){}};},
    device:function(){return {f:function(){return {cookie_enabled:true,browser_version:'fixture',screen_width:1180,os_version:'fixture'};}};}
  };
  if(options.noMention)delete require.m.mention;
  const chunks=[];chunks.push=function(chunk){chunk[2](require);return 1;};
  const context=vm.createContext({URL,URLSearchParams,Date,setTimeout,clearTimeout,location:new URL(room),navigator:{language:'zh-CN'},window:{__STORE__:store,webpackChunkdouyin_live_v2:chunks},XMLHttpRequest:class{
    open(method,url){this.method=method;this.url=url;}setRequestHeader(){}getResponseHeader(){return options.challenge?'fixture-challenge':null;}
    abort(){metrics.abort++;this.onabort?.();}
    send(){
      calls.push({method:this.method,url:this.url,withCredentials:this.withCredentials,timeout:this.timeout});
      options.onSend?.();
      if(options.holdResponse)return;
      queueMicrotask(()=>{
        if(options.wireError){this.onerror();return;}
        this.status=options.httpStatus??200;
        const params=new URL(this.url,'https://live.douyin.com').searchParams;
        let body={status_code:0,data:{msg_id_str:'1111111111111111111',content:params.get('content'),user:{id_str:own},rtf_content_v2:{pieces:[{user_value:{user:{id_str:input.userId}}}]}}};
        if(options.changeBody)body=options.changeBody(body);
        this.responseText=options.rawBody??JSON.stringify(body);this.onload();
      });
    }
  }});
  const page={isClosed:()=>false,url:()=>url,evaluate:async(fn,arg)=>{metrics.evaluations++;context.arg=arg;return vm.runInContext(`(${fn.toString()})(arg)`,context);}};
  const api=makeRoomCommentAPI(page,room,{isActive:()=>active});
  return {api,calls,metrics,store,context,stop(){active=false;},move(){url='https://live.douyin.com/54321';context.location=new URL(url);}};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const mention=makeMention(input),rtf=JSON.parse(mention.rtf_content);
assert.equal(mention.content,'@小鱼🐟 今天也辛苦啦！');
assert.deepEqual(rtf,[{type:2,value:JSON.stringify({uid:input.userId,webcast_uid:input.webcastUid}),start:0,length:5}]);
assert.deepEqual(JSON.parse(JSON.parse(makeMention({...input,webcastUid:undefined}).rtf_content)[0].value),{uid:input.userId});
assert.ok(makeMention({...input,text:'🐟'.repeat(100)}).content.length<=100);
assert.throws(()=>makeMention({...input,userId:Number(input.userId)}),{code:'INVALID_TARGET'});
{
 const f=fixture(),result=await f.api.send(input);
 assert.deepEqual(result,{phase:'sent',messageId:'1111111111111111111'});assert.equal(f.calls.length,1);assert.equal(f.metrics.sdk,1);
 const request=new URL(f.calls[0].url,'https://live.douyin.com');assert.equal(request.pathname,'/webcast/room/chat/');assert.equal(request.searchParams.get('room_id'),internalRoom);
 assert.equal(request.searchParams.get('rtf_content'),mention.rtf_content);assert.equal(request.searchParams.has('a_bogus'),false);
 assert.ok(f.api.isOwn({userId:own}));assert.ok(f.api.isOwn({secUid:'sec-own'}));assert.ok(f.api.isOwn({id:result.messageId}));assert.equal(f.api.isOwn({user:input.user}),false);
 f.api.dispose();await assert.rejects(f.api.send(input),{code:'SESSION_CHANGED'});
}
{
 const f=fixture();f.move();await assert.rejects(f.api.send(input),{code:'SESSION_CHANGED'});assert.equal(f.calls.length,0);
}
for(const [options,code] of [[{noIdentity:true},'LOGIN_REQUIRED'],[{noMention:true},'UNSUPPORTED_MENTION'],[{sdkStatus:'fail'},'SDK_NOT_READY']]){
 const f=fixture(options);await assert.rejects(f.api.send(input),{code});assert.equal(f.calls.length,0);
}
{
 const f=fixture();await assert.rejects(f.api.send({...input,userId:own}),{code:'INVALID_TARGET'});assert.equal(f.calls.length,0);
}
for(const changeBody of [b=>({...b,data:{...b.data,msg_id_str:undefined}}),b=>({...b,data:{...b.data,user:{id_str:input.userId}}}),b=>({...b,data:{...b.data,content:'other'}}),b=>({...b,data:{...b.data,rtf_content_v2:{pieces:[]}}}),b=>({...b,data:{...b.data,rtf_content_v2:{pieces:[{user_value:{user:{id_str:own}}}]}}})]){
 const f=fixture({changeBody});assert.equal((await f.api.send(input)).phase,'unknown');assert.equal(f.calls.length,1);
}
for(const options of [{rawBody:''},{rawBody:'<html>blocked</html>'},{httpStatus:500},{wireError:true}]){
 const f=fixture(options);assert.equal((await f.api.send(input)).phase,'unknown');assert.equal(f.calls.length,1);
}
for(const [options,code] of [[{challenge:true},'VERIFICATION_REQUIRED'],[{httpStatus:403},'ACCESS_DENIED'],[{httpStatus:429},'ACCESS_DENIED'],[{changeBody:()=>({status_code:8})},'LOGIN_REQUIRED'],[{changeBody:()=>({status_code:1,data:{shark_decision_conf:'private'}})},'VERIFICATION_REQUIRED']]){
 const f=fixture(options);await assert.rejects(f.api.send(input),error=>error.code===code&&!error.message.includes('private'));assert.equal(f.calls.length,1);
}
// Abort during SDK initialization must not initiate a request afterwards.
for(const action of ['abort','dispose']){
 let releaseSDK;const sdkWait=new Promise(resolve=>{releaseSDK=resolve;});
 const f=fixture({onSDK:()=>sdkWait}),controller=new AbortController();
 let settled=false;
 const promise=f.api.send(input,{signal:controller.signal});const rejected=assert.rejects(promise,{code:'SESSION_CHANGED'}).then(()=>{settled=true;});
 await tick();assert.equal(f.metrics.sdk,1);
 if(action==='abort')controller.abort();else f.api.dispose();
 await tick();assert.equal(settled,true,'cancel must release an unresolved SDK wait');releaseSDK();await rejected;assert.equal(f.calls.length,0);
}
for(const field of ['ownUserId','roomId']){
 const f=fixture();await f.api.send(input);
 if(field==='ownUserId')f.store.userStore.userInfo.id_str='6666666666666666666';else f.store.roomStore.roomInfo.roomId='5555555555555555555';
 await assert.rejects(f.api.send({...input,sourceMessageId:'incoming-2'}),{code:'SESSION_CHANGED'});assert.equal(f.calls.length,1);
}
{
 const f=fixture();await assert.rejects(f.api.send({...input,platformRoomId:'5555555555555555555'}),{code:'SESSION_CHANGED'});assert.equal(f.calls.length,0);
 assert.equal((await f.api.send({...input,platformRoomId:internalRoom})).phase,'sent');assert.equal(f.calls.length,1);
}
// Aborting an in-flight XHR cannot promise remote recall; stop locally, no retry.
{
 const f=fixture({holdResponse:true}),controller=new AbortController();
 const promise=f.api.send(input,{signal:controller.signal});const rejected=assert.rejects(promise,{code:'SESSION_CHANGED'});
 await tick();assert.equal(f.calls.length,1);controller.abort();await rejected;assert.equal(f.metrics.abort,1);assert.equal(f.calls.length,1);
}
{
 const f=fixture(),controller=new AbortController();controller.abort();await assert.rejects(f.api.send(input,{signal:controller.signal}),{code:'SESSION_CHANGED'});assert.equal(f.metrics.evaluations,0);
}
console.log('PASS: native mention UTF-16 payload; same-room/account guards; site-SDK single XHR; identity/content/mention/message-id receipts; own-echo filter; challenge refusal; unknown-no-retry; SDK-wait cancellation and in-flight abort. Local VM fixtures only; no platform requests.');
