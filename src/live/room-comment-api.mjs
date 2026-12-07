// Direct live-room comments using the official page's current session and SDK.
// Protocol evidence, 2026-12-04 (no third-party signing implementation copied):
// https://lf-webcast-platform.bytetos.com/obj/webcast-platform-cdn/webcast/douyin_live/chunks/5934.b45bb452.js
// https://lf-webcast-platform.bytetos.com/obj/webcast-platform-cdn/webcast/douyin_live/chunks/ChatRoom.1ad4a5c3.js
// The editor serializes a type=2 mention with UTF-16 offsets into a JSON array.
// This is a private website contract: fail closed when the page no longer matches.
const userID=value=>typeof value==='string'&&/^[1-9]\d{0,24}$/.test(value);
const clean=value=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
const problems={
  SESSION_CHANGED:'直播间已切换或断开，文字回复已取消。',
  INVALID_TARGET:'这条弹幕缺少有效用户标识，无法准确艾特。',
  LOGIN_REQUIRED:'直播网页尚未确认登录，请先完成登录。',
  CONTEXT_NOT_READY:'直播网页的账号或房间资料尚未就绪。',
  UNSUPPORTED_MENTION:'直播网页的艾特格式已变化，已停止文字回复。',
  SDK_NOT_READY:'直播网页的发送组件尚未就绪，请重新连接后再试。',
  VERIFICATION_REQUIRED:'直播间要求验证，文字回复已停止。',
  ACCESS_DENIED:'平台拒绝发送或限制了发言，文字回复已停止。',
  INVALID_TEXT:'文字回复为空或超出可发送长度。'
};
function failure(code){const error=Error(problems[code]||'文字回复未完成。');error.code=code;return error;}
const sameRoom=(value,expected)=>{
  try{const u=new URL(value),r=new URL(expected);return u.origin==='https://live.douyin.com'&&!u.username&&!u.password&&/^\/\d{1,24}\/?$/.test(u.pathname)&&u.origin===r.origin&&u.pathname.replace(/\/$/,'')===r.pathname.replace(/\/$/,'');}catch{return false;}
};
export function makeMention({userId,webcastUid,user,text}){
  if(!userID(userId))throw failure('INVALID_TARGET');
  const name=clean(user),answer=clean(text);
  if(!name||name.length>80)throw failure('INVALID_TARGET');
  if(!answer)throw failure('INVALID_TEXT');
  // One ordinary comment, never split into a burst. Keep code points intact.
  const mention='@'+name,room=100-mention.length-1;
  if(room<2)throw failure('INVALID_TEXT');
  let suffix=answer;
  if(suffix.length>room){suffix='';for(const char of answer){if((suffix+char).length>room-1)break;suffix+=char;}suffix+='…';}
  const target={uid:userId};
  if(typeof webcastUid==='string'&&webcastUid.length<=256&&!/[\u0000-\u001f\u007f]/.test(webcastUid)&&webcastUid)target.webcast_uid=webcastUid;
  return {content:mention+' '+suffix,rtf_content:JSON.stringify([{type:2,value:JSON.stringify(target),start:0,length:mention.length}])};
}

// Runs only in the existing top-level official room page. Secrets stay there.
// No input field manipulation, Cookie export, endpoint discovery or request replay.
async function pageCommentTask(input){
  let requests=window.__dsLiveCommentRequests;
  if(!(requests instanceof Map))Object.defineProperty(window,'__dsLiveCommentRequests',{value:requests=new Map(),configurable:true});
  if(input.mode==='cancel'){
    const request=requests.get(input.nonce);
    requests.set(input.nonce,{allowed:false});
    request?.cancelSDK?.();
    request?.xhr?.abort();
    if(requests.size>64)requests.delete(requests.keys().next().value);
    return {cancelled:true};
  }
  if(input.mode==='release'){requests.delete(input.nonce);return null;}
  if(input.mode==='identity'&&!requests.has(input.nonce))requests.set(input.nonce,{allowed:true});
  const authorized=()=>requests.get(input.nonce)?.allowed===true;
  if(!authorized())return {error:'SESSION_CHANGED'};
  const id=value=>typeof value==='string'&&/^[1-9]\d{0,24}$/.test(value);
  const here=()=>{
    try{const wanted=new URL(input.room);return location.origin==='https://live.douyin.com'&&location.origin===wanted.origin&&location.pathname.replace(/\/$/,'')===wanted.pathname.replace(/\/$/,'');}catch{return false;}
  };
  if(!here())return {error:'SESSION_CHANGED'};
  const store=window.__STORE__,account=store?.userStore?.userInfo,room=store?.roomStore?.roomInfo;
  if(!id(account?.id_str))return {error:'LOGIN_REQUIRED'};
  if(!id(room?.roomId))return {error:'CONTEXT_NOT_READY'};
  const identity={ownUserId:account.id_str,ownSecUid:typeof account.sec_uid==='string'?account.sec_uid:'',roomId:room.roomId};
  if(input.mode==='identity')return identity;
  if(input.expectedUserId!==identity.ownUserId||input.expectedRoomId!==identity.roomId)return {error:'SESSION_CHANGED'};
  const valid=()=>authorized()&&here()&&window.__STORE__?.userStore?.userInfo?.id_str===identity.ownUserId&&window.__STORE__?.roomStore?.roomInfo?.roomId===identity.roomId;
  let dispatched=false;
  try{
    // Obtain the already loaded website runtime, not a copied third-party signer.
    // A single inert chunk callback is cached for this document only.
    let require=window.__dsLiveCommentRuntime;
    if(typeof require!=='function'){
      const chunks=window.webpackChunkdouyin_live_v2;
      if(!Array.isArray(chunks)||chunks.push===Array.prototype.push)return {error:'SDK_NOT_READY'};
      chunks.push([['ds-live-comment-'+Date.now()],{},r=>{require=r;}]);
      if(typeof require!=='function'||!require.m)return {error:'SDK_NOT_READY'};
      Object.defineProperty(window,'__dsLiveCommentRuntime',{value:require,configurable:true});
    }
    // Module numbers change across deployments; inspect signatures and stop on
    // ambiguous/missing contracts rather than invoking arbitrary candidates.
    const modules=Object.entries(require.m||{});
    const find=(...terms)=>modules.filter(([,fn])=>{const code=Function.prototype.toString.call(fn);return terms.every(term=>code.includes(term));});
    const mention=find('rtfElements','webcast_uid','type:2');
    const security=find('securitySdkInitWeb:function','isNeedInitSecuritySdk:function');
    const device=find('{f:function','cookie_enabled','browser_version','screen_width','os_version');
    if(mention.length!==1)return {error:'UNSUPPORTED_MENTION'};
    if(security.length!==1||device.length!==1)return {error:'SDK_NOT_READY'};
    const sdk=require(security[0][0]);
    if(typeof sdk.securitySdkInitWeb!=='function')return {error:'SDK_NOT_READY'};
    const request=requests.get(input.nonce);
    let timer;
    const cancelled=new Promise(resolve=>{request.cancelSDK=()=>resolve('cancelled');});
    const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve('timeout'),8000);});
    let status;
    try{status=await Promise.race([sdk.securitySdkInitWeb('/webcast/room/chat/'),cancelled,timeout]);}
    finally{clearTimeout(timer);delete request.cancelSDK;}
    if(!valid())return {error:'SESSION_CHANGED'};
    if(status!=='success')return {error:'SDK_NOT_READY'};
    const deviceModule=require(device[0][0]);
    const helpers=Object.values(deviceModule).filter(fn=>typeof fn==='function'&&Function.prototype.toString.call(fn).includes('cookie_enabled'));
    if(helpers.length!==1)return {error:'SDK_NOT_READY'};
    const metadata=helpers[0]();
    const params=new URLSearchParams();
    const fields={aid:6383,app_name:'douyin_web',live_id:1,device_platform:'web',language:navigator.language,
      enter_from:window.__INVISIBLE_QUERY__?.enter_from_merge,...metadata,
      room_id:identity.roomId,content:input.content,type:0,rtf_content:input.rtf_content,paste_edit_method:'non_paste'};
    for(const [key,value] of Object.entries(fields))if(value!==undefined&&value!==null)params.set(key,String(value));
    if(!valid())return {error:'SESSION_CHANGED'};
    // The site's SDK patches XHR (the official Axios transport). Do not use its
    // response interceptor, which can open challenges and replay the request.
    const wire=await new Promise(resolve=>{
      const xhr=new XMLHttpRequest();
      requests.get(input.nonce).xhr=xhr;
      xhr.open('GET','/webcast/room/chat/?'+params.toString());xhr.withCredentials=true;xhr.timeout=8000;
      xhr.setRequestHeader('Content-Type','application/json');
      xhr.onload=()=>resolve({status:xhr.status,body:typeof xhr.responseText==='string'?xhr.responseText.slice(0,1048576):'',
        challenge:!!(xhr.getResponseHeader('X-Vc-Bdturing-Parameters')||xhr.getResponseHeader('X-Tt-Verify-Passport-Decision')||xhr.getResponseHeader('bdturing-verify'))});
      xhr.onerror=xhr.ontimeout=xhr.onabort=()=>resolve({unknown:true});
      if(!valid()){resolve({cancelled:true});return;}
      dispatched=true;
      xhr.send();
    });
    if(!valid())return {unknown:true};
    if(wire.unknown)return {unknown:true};
    if(wire.challenge)return {error:'VERIFICATION_REQUIRED'};
    if(wire.status===401)return {error:'LOGIN_REQUIRED'};
    if([403,407,429,451].includes(wire.status))return {error:'ACCESS_DENIED'};
    if(wire.status!==200)return {unknown:true};
    let body;try{body=JSON.parse(wire.body);}catch{return {unknown:true};}
    if(body?.status_code!==0){
      if(body?.status_code===8)return {error:'LOGIN_REQUIRED'};
      if(body?.data?.shark_decision_conf)return {error:'VERIFICATION_REQUIRED'};
      return {error:'ACCESS_DENIED'};
    }
    const receipt=body.data,mid=receipt?.msg_id_str,sender=receipt?.user?.id_str;
    const pieces=receipt?.rtf_content_v2?.pieces;
    const mentioned=Array.isArray(pieces)&&pieces.some(piece=>{
      const target=piece?.user_value?.user;
      return target?.id_str===input.targetUserId||(Number.isSafeInteger(target?.id)&&String(target.id)===input.targetUserId);
    });
    if(!id(mid)||sender!==identity.ownUserId||receipt.content!==input.content||!mentioned)return {unknown:true};
    return {phase:'sent',messageId:mid};
  }catch{return dispatched?{unknown:true}:{error:'SDK_NOT_READY'};}
}

export function makeRoomCommentAPI(page,room,{isActive=()=>true}={}){
  if(!sameRoom(room,room))throw failure('SESSION_CHANGED');
  let disposed=false,busy=false,cancelPending,boundIdentity;
  const ownIds=new Set(),ownSecIds=new Set(),sentIds=new Set();
  const active=()=>!disposed&&isActive()&&!page.isClosed()&&sameRoom(page.url(),room);
  const remember=(set,value)=>{if(!value)return;set.add(value);if(set.size>512)set.delete(set.values().next().value);};
  return {
    async send({userId,secUid,webcastUid,user,text,sourceMessageId,platformRoomId},{signal}={}){
      if(!active()||signal?.aborted)throw failure('SESSION_CHANGED');
      if(busy)throw Object.assign(Error('上一条文字回复尚未完成。'),{code:'BUSY'});
      if(typeof sourceMessageId!=='string'||!sourceMessageId||sourceMessageId.length>160)throw failure('INVALID_TARGET');
      const mention=makeMention({userId,webcastUid,user,text});
      const nonce=globalThis.crypto.randomUUID();
      let cancelled=false,dispatchStarted=false;
      const cancel=()=>{
        cancelled=true;
        // A tombstone also covers abort racing with the first identity task.
        void page.evaluate(pageCommentTask,{mode:'cancel',nonce}).catch(()=>{});
      };
      const ensureActive=()=>{if(cancelled||signal?.aborted||!active())throw failure('SESSION_CHANGED');};
      busy=true;
      cancelPending=cancel;
      signal?.addEventListener('abort',cancel,{once:true});
      try{
        ensureActive();
        const identity=await page.evaluate(pageCommentTask,{mode:'identity',room,nonce});
        ensureActive();
        if(identity?.error)throw failure(identity.error);
        if(!userID(identity?.ownUserId)||!userID(identity?.roomId))throw failure('CONTEXT_NOT_READY');
        if(platformRoomId!==undefined&&platformRoomId!==identity.roomId)throw failure('SESSION_CHANGED');
        if(boundIdentity&&(identity.ownUserId!==boundIdentity.ownUserId||identity.roomId!==boundIdentity.roomId))throw failure('SESSION_CHANGED');
        boundIdentity??={ownUserId:identity.ownUserId,roomId:identity.roomId};
        remember(ownIds,identity.ownUserId);remember(ownSecIds,identity.ownSecUid);
        if(ownIds.has(userId)||secUid&&ownSecIds.has(secUid))throw failure('INVALID_TARGET');
        dispatchStarted=true;
        const result=await page.evaluate(pageCommentTask,{mode:'send',room,nonce,...mention,targetUserId:userId,
          expectedUserId:identity.ownUserId,expectedRoomId:identity.roomId});
        ensureActive();
        if(result?.error)throw failure(result.error);
        if(result?.phase==='sent'&&userID(result.messageId)){remember(sentIds,result.messageId);return {phase:'sent',messageId:result.messageId};}
        return {phase:'unknown',detail:'平台未返回可核对的艾特回复回执，未自动重发。'};
      }catch(error){
        if(error?.code&&Object.hasOwn(problems,error.code))throw error;
        ensureActive();
        if(!dispatchStarted)throw failure('CONTEXT_NOT_READY');
        return {phase:'unknown',detail:'文字回复结果未确认，未自动重发。'};
      }finally{
        signal?.removeEventListener('abort',cancel);
        cancelPending=undefined;
        busy=false;
        void page.evaluate(pageCommentTask,{mode:'release',nonce}).catch(()=>{});
      }
    },
    observe(event){return this.isOwn(event);},
    isOwn(event){return !!event&&(ownIds.has(event.userId)||ownSecIds.has(event.secUid)||sentIds.has(event.id));},
    dispose(){disposed=true;cancelPending?.();ownIds.clear();ownSecIds.clear();sentIds.clear();}
  };
}
