// The official page owns its connection, session, acknowledgements and heartbeat.
// This module observes incoming room packets only; it never opens a connection.
import {decodeFrame} from './room-frames.mjs';

const sameRoom=(address,room)=>{
  try {
    const u=new URL(address),r=new URL(room);
    return u.protocol==='https:'&&u.hostname==='live.douyin.com'&&!u.port&&!u.username&&!u.password&&
      /^\/\d{1,24}\/?$/.test(u.pathname)&&u.pathname.replace(/\/$/,'')===r.pathname.replace(/\/$/,'');
  }catch{return false;}
};
const roomSocket=address=>{
  try {
    const u=new URL(address);
    return u.protocol==='wss:'&&!u.port&&!u.username&&!u.password&&u.hostname.endsWith('.douyin.com')&&
      /^\/webcast\/im\/push\/v2\/?$/.test(u.pathname);
  }catch{return false;}
};

// Evaluated in the main document only. Do not read account, storage or frame data.
function documentStatus(room){
  const u=new URL(location.href),r=new URL(room);
  if(u.origin!=='https://live.douyin.com'||u.username||u.password||u.pathname.replace(/\/$/,'')!==r.pathname)return 'left_room';
  if(!document.body||document.readyState==='loading')return 'pending';
  const chat='#chatroom,.webcast-chatroom___list,[class*="webcast-chatroom___item"],[data-e2e="live-chat-room"],[data-e2e="chat-message"],[data-e2e="live-chat-message"],#GiftTrayLayout';
  const shown=e=>!!e?.getClientRects().length&&!e.closest('[hidden],[aria-hidden="true"]')&&
    (!e.checkVisibility||e.checkVisibility({opacityProperty:true,visibilityProperty:true}));
  const captcha='#captcha_container,[data-e2e="captcha"],[data-e2e="verify-dialog"]';
  const login='[data-e2e="login-modal"],[data-e2e="login-dialog"]';
  const dialogs=captcha+','+login+',[role="dialog"],[role="alertdialog"],[aria-modal="true"],h1,[data-e2e="live-end"]';
  for(const el of document.querySelectorAll(dialogs)){
    if(!shown(el)||el.closest(chat))continue;
    const text=(el.innerText||'').trim().slice(0,300);
    if(el.matches(captcha)||/安全验证|人机验证|验证后继续|访问受限|拒绝访问|访问被拒绝|禁止访问|Access Denied|Verify you are human/i.test(text))return 'denied';
    if(el.matches(login)||/请先登录|扫码登录|登录后(?:观看|继续|查看)/.test(text))return 'login';
    if(/^(?:本场)?直播已结束[。！!]?$/u.test(text)||/^(?:主播已下播|暂未开播)[。！!]?$/u.test(text))return 'offline';
  }
  if(/^(?:安全验证|访问受限|拒绝访问|访问被拒绝|禁止访问|Access Denied|403 Forbidden)(?:$|\s*[-｜|])/i.test(document.title||''))return 'denied';
  if(!document.querySelector(chat)&&document.body.childElementCount<8){
    const text=(document.body.innerText||'').trim().slice(0,180);
    if(/^(?:访问受限|拒绝访问|访问被拒绝|禁止访问|安全验证|Access Denied|403 Forbidden)[。.!！]?$/i.test(text))return 'denied';
    if(/^(?:请先登录|扫码登录|登录后(?:观看|继续|查看))[。.!！]?$/u.test(text))return 'login';
  }
  // A public room shell is evidence of the intended page, not evidence of data.
  // A temporarily empty chat list is valid: packets need not be rendered first.
  return document.querySelector(chat+',#PlayerLayout,.xgplayer,[data-e2e="live-player"]')?'ready':'pending';
}

const validEvent=e=>e&&typeof e.id==='string'&&e.id.length>0&&e.id.length<=160&&
  typeof e.user==='string'&&e.user.trim().length>0&&Buffer.byteLength(e.user)<=512&&(
    e.kind==='chat'&&typeof e.text==='string'&&e.text.trim().length>0&&Buffer.byteLength(e.text)<=16384||
    e.kind==='gift'&&typeof e.gift==='string'&&e.gift.trim().length>0&&Buffer.byteLength(e.gift)<=512&&Number.isSafeInteger(e.count)&&e.count>0&&e.count<=99999
  );

export function observeRoomStream(page,room,{isActive=()=>true,onEvent,onStop=()=>{},onError=()=>{}}={}){
  if(!sameRoom(room,room)||typeof onEvent!=='function')throw Error('需要有效直播间和消息接收函数');
  room='https://live.douyin.com'+new URL(room).pathname.replace(/\/$/,'');
  let disposed=false,busy=false,epoch=0,retry,queuedBytes=0;
  let entered=sameRoom(page.url(),room);
  const queue=[],queuedIds=new Set(),seen=new Set(),pageOff=[],sockets=new Map();
  const maxEvents=128,maxBytes=256*1024;
  const bind=(obj,name,fn,off)=>{obj.on(name,fn);off.push(()=>obj.off(name,fn));};
  const clearQueue=()=>{queue.length=0;queuedIds.clear();queuedBytes=0;clearTimeout(retry);retry=undefined;};
  function dispose(){
    if(disposed)return;
    disposed=true;epoch++;clearQueue();for(const off of pageOff)off();pageOff.length=0;
    for(const off of sockets.values())for(const f of off)f();sockets.clear();seen.clear();
  }
  function stop(reason){if(disposed)return;dispose();try{onStop(reason);}catch{}}
  function error(message){if(disposed)return;dispose();try{onError(message);}catch{}}
  function active(){
    if(disposed)return false;
    if(!isActive()){dispose();return false;}
    if(page.isClosed()){stop('closed');return false;}
    if(!sameRoom(page.url(),room)){
      // Registration precedes goto. A leased login context may still be on its
      // account page; its sockets must not terminate the pending room visit.
      if(entered)stop('left_room');return false;
    }
    entered=true;
    return true;
  }
  async function drain(){
    if(busy||!queue.length||!active())return;
    clearTimeout(retry);retry=undefined;
    busy=true;const version=epoch;
    try{
      while(queue.length&&active()&&version===epoch){
        const next=queue[0];
        let status;
        try{status=await page.evaluate(documentStatus,room);}catch{
          if(active()&&version===epoch)error('读取直播间状态时出错，后台消息监控已停止。');return;
        }
        if(!active()||version!==epoch)return;
        // A socket may close while its document check is in flight.
        if(queue[0]!==next)continue;
        if(['login','denied','offline','left_room'].includes(status)){stop(status);return;}
        if(status!=='ready'){
          if(Date.now()-queue[0].at>=10000){error('直播间页面尚未准备好，后台消息监控已停止。');return;}
          retry=setTimeout(()=>{retry=undefined;void drain();},500);retry.unref?.();return;
        }
        const item=queue.shift();queuedIds.delete(item.key);queuedBytes-=item.bytes;
        if(!sockets.has(item.socket)||seen.has(item.key))continue;
        seen.add(item.key);if(seen.size>4096)seen.delete(seen.values().next().value);
        try{await onEvent(item.event);}catch{if(active())error('处理直播间消息时出错，后台消息监控已停止。');return;}
      }
    }finally{busy=false;if(version!==epoch&&queue.length&&!disposed)void drain();}
  }
  function attach(socket){
    if(!roomSocket(socket.url())||!active()||sockets.has(socket))return;
    if(sockets.size>=8){error('直播间消息通道过多，后台消息监控已停止。');return;}
    const off=[];sockets.set(socket,off);
    bind(socket,'framereceived',({payload})=>{
      if(!active()||!sockets.has(socket)||!(payload instanceof Uint8Array))return;
      let frame;try{frame=decodeFrame(payload);}catch{error('直播消息格式不受支持，后台消息监控已停止。');return;}
      if(frame.closed||frame.events.some(e=>e.kind==='end')){stop('offline');return;}
      for(const e of frame.events){
        if(!validEvent(e))continue;
        const key=e.id;if(seen.has(key)||queuedIds.has(key))continue;
        const bytes=Buffer.byteLength(e.user)+Buffer.byteLength(e.text??e.gift)+Buffer.byteLength(e.id);
        if(queue.length>=maxEvents||queuedBytes+bytes>maxBytes){error('直播消息积压，后台消息监控已停止。');return;}
        const event=e.kind==='chat'?{kind:'chat',id:e.id,user:e.user,text:e.text}:{kind:'gift',id:e.id,user:e.user,gift:e.gift,count:e.count};
        for(const field of ['userId','secUid','webcastUid','platformRoomId'])if(e[field])event[field]=e[field];
        queue.push({event,key,bytes,socket,at:Date.now()});queuedBytes+=bytes;queuedIds.add(key);
      }
      void drain();
    },off);
    bind(socket,'close',()=>{
      for(const remove of off)remove();sockets.delete(socket);
      // A page-managed reconnect may replay a packet not yet delivered. Keep
      // only delivered ids; never initiate that reconnect ourselves.
      for(let i=queue.length-1;i>=0;i--)if(queue[i].socket===socket){const item=queue.splice(i,1)[0];queuedIds.delete(item.key);queuedBytes-=item.bytes;}
    },off);
    bind(socket,'socketerror',()=>error('直播间消息通道异常，后台消息监控已停止。'),off);
  }
  bind(page,'websocket',attach,pageOff);
  bind(page,'close',()=>stop('closed'),pageOff);
  bind(page,'crash',()=>error('直播间页面异常退出，后台消息监控已停止。'),pageOff);
  bind(page,'framenavigated',frame=>{
    if(frame!==page.mainFrame()||disposed)return;
    if(!isActive()){dispose();return;}
    if(!sameRoom(frame.url(),room)){stop('left_room');return;}
    entered=true;
    // Same-document hash/history changes also emit framenavigated. Keep live
    // sockets: the official page may not reconnect them after that event.
    // Old pending checks are invalidated; naturally closed sockets clean up.
    epoch++;clearQueue();
  },pageOff);
  return dispose;
}
