// The official room page owns its authenticated connection (including heartbeats
// and acknowledgements). Observe only incoming room events; never move browser
// credentials, subscription URLs or outbound frames into a separate client.
import {decodeFrame} from './room-frames.mjs';
import {roomURL} from './room.mjs';

const fresh=()=>({phase:'local',url:'',received:0,giftReceived:0,detail:'本机试播'});
function sameRoom(address,room){
  try{const u=new URL(address);return u.origin==='https://live.douyin.com'&&!u.username&&!u.password&&u.pathname.replace(/\/$/,'')===new URL(room).pathname;}catch{return false;}
}
function roomStream(address){
  try{const u=new URL(address);return u.protocol==='wss:'&&!u.username&&!u.password&&!u.port&&
    u.hostname.endsWith('.douyin.com')&&/^\/webcast\/im\/push\/v2\/?$/.test(u.pathname);}catch{return false;}
}
// Only platform UI can end a session. A viewer's message about login or a
// banner advertising login is not a platform dialog.
function roomNotice(){
  const visible=e=>!!e.getClientRects().length&&(!e.checkVisibility||e.checkVisibility({visibilityProperty:true,opacityProperty:true}));
  const modals=document.querySelectorAll('#captcha_container,[data-e2e="captcha"],[data-e2e="verify-dialog"],[data-e2e="login-modal"],[data-e2e="login-dialog"],[role="dialog"],[aria-modal="true"],h1,[data-e2e="live-end"]');
  for(const e of modals){
    if(!visible(e)||e.closest('#chatroom,.webcast-chatroom___item,#GiftTrayLayout'))continue;
    const label=(e.innerText||'').trim().slice(0,300);
    if(e.matches('#captcha_container,[data-e2e="captcha"],[data-e2e="verify-dialog"]')||/安全验证|访问受限|拒绝访问|验证后继续/.test(label))return 'denied';
    if(e.matches('[data-e2e="login-modal"],[data-e2e="login-dialog"]')||/请先登录|扫码登录|登录后(?:观看|继续)/.test(label))return 'login';
    if(/直播已结束|暂未开播|主播已下播/.test(label))return 'offline';
  }
  return '';
}
const notices={denied:'平台要求验证或拒绝直连，连接已停止。',login:'直播间要求重新登录。请清除本机直连登录后再试。',offline:'直播间未开播或已经下播。'};

export function makeAccountRoom(emit,onChat,onGift,{login,streamTimeoutMs=45000}){
  let info=fresh(),current=null;
  const set=patch=>{info={...info,...patch};emit();};
  const live=r=>current===r&&!r.controller.signal.aborted;
  function cleanup(r){
    if(!r.closing){
      r.controller.abort();clearTimeout(r.timer);clearInterval(r.monitor);
      r.closing=Promise.allSettled([login.cancel(), r.ctx?.close()]);
    }
    return r.closing;
  }
  async function end(r,phase,detail){
    if(!live(r))return;
    await cleanup(r);
    if(current===r){current=null;set({phase,detail});}
  }
  const arm=(r,detail)=>{clearTimeout(r.timer);r.timer=setTimeout(()=>void end(r,'error',detail),streamTimeoutMs);r.timer.unref?.();};
  async function connect(input,{checkOnly=false}={}){
    const url=roomURL(input);
    if(current||!['local','login_ready','error','closed'].includes(info.phase))return;
    if(info.phase==='login_ready'&&info.url!==url)throw Error('请重新直连刚才的房间或先取消。');
    const r={controller:new AbortController(),ctx:null,socket:null,seen:new Set()};current=r;
    set({...fresh(),phase:'opening',url,detail:'正在向抖音核验当前账号会话…'});
    let result;
    try{
      const ctx=await login.acquire({signal:r.controller.signal,onStatus:s=>{
        if(!live(r))return;
        // Release the attempt before publishing a terminal login state.
        if(s.phase==='login_required')set(s);else result=s;
      }});
      if(!live(r)){if(ctx)await ctx.close().catch(()=>{});return;}
      if(!ctx){current=null;set(result||{phase:'closed',detail:'登录窗口已关闭，可重新直连。'});return;}
      r.ctx=ctx;
      if(checkOnly){await end(r,'login_ready','抖音已确认当前账号会话有效。点击「重新直连」尝试进入房间。');return;}
      const oldPages=ctx.pages();
      const page=await ctx.newPage();if(!live(r))return;
      await Promise.all(oldPages.map(p=>p.close().catch(()=>{})));if(!live(r))return;
      set({phase:'opening',detail:'账号会话有效，正在打开直播间消息流。'});
      const stop=(phase,detail)=>void end(r,phase,detail);
      const isRoom=()=>sameRoom(page.url(),url);
      ctx.on('close',()=>stop('closed','直连浏览器已关闭。'));
      page.on('close',()=>stop('closed','直播间已关闭。'));
      page.on('crash',()=>stop('error','直播间页面异常退出。'));
      page.on('framenavigated',f=>{
        if(f===page.mainFrame()&&!sameRoom(f.url(),url))stop('error','页面已离开指定的直播间，直连已停止。');
      });
      const check=res=>{
        if(res.status()>=400)stop('error',[401,403,407,429,451].includes(res.status())?notices.denied:'直播间页面返回 HTTP '+res.status()+'。');
      };
      page.on('response',res=>{
        try{const q=res.request();if(q.isNavigationRequest()&&q.frame()===page.mainFrame())check(res);}catch{}
      });
      page.on('websocket',ws=>{
        if(!live(r)||!isRoom()||!roomStream(ws.url()))return;
        r.socket=ws;
        let ready=false;
        ws.on('socketerror',()=>{if(live(r)&&r.socket===ws)stop('error','平台消息通道未接通，请确认直播间状态。');});
        ws.on('close',()=>{
          if(!live(r)||r.socket!==ws)return;
          r.socket=null;
          set({phase:'reconnecting',detail:'消息通道已关闭，等待直播间重新连接。'});
          arm(r,'直播间未恢复消息通道，请重新直连。');
        });
        ws.on('framereceived',({payload})=>{
          if(!live(r)||r.socket!==ws||!isRoom()||!Buffer.isBuffer(payload))return;
          let frame;try{frame=decodeFrame(payload);}catch{stop('error','直播消息格式不受支持。');return;}
          if(!ready){ready=true;clearTimeout(r.timer);set({phase:'waiting',detail:'消息流已接通，等待首条弹幕或礼物。'});}
          if(frame.closed){stop('closed',notices.offline);return;}
          for(const e of frame.events){
            if(!live(r))break;
            if(e.kind==='end'){stop('closed',notices.offline);return;}
            if(!['chat','gift'].includes(e.kind)||!e.id||!e.user)continue;
            const key=e.kind+':'+e.id;if(r.seen.has(key))continue;
            r.seen.add(key);if(r.seen.size>4096)r.seen.delete(r.seen.values().next().value);
            try{(e.kind==='chat'?onChat:onGift)?.({...e,source:'douyin',room:url});}
            catch{stop('error','处理直播消息时出错。');return;}
            const n=e.kind==='chat'?'received':'giftReceived';set({[n]:info[n]+1,phase:'watching',detail:'已收到直播互动。'});
          }
        });
      });
      arm(r,'账号会话有效，但直播间未送达消息流。请确认房间正在直播后重试。');
      const res=await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
      if(!live(r))return;
      if(res)check(res);
      let sampling=false;
      const inspect=async()=>{
        if(sampling||!live(r)||!isRoom())return;
        sampling=true;
        try{const kind=await page.evaluate(roomNotice);if(kind)stop(kind==='offline'?'closed':'error',notices[kind]);}catch{}finally{sampling=false;}
      };
      if(live(r)){r.monitor=setInterval(inspect,1250);r.monitor.unref?.();await inspect();}
    }catch(error){
      if(live(r))await end(r,'error',result?.phase==='error'?result.detail:error?.display===true?error.message:'直连未能启动，请检查浏览器和网络后重试。');
    }
  }
  async function disconnect(){const r=current;current=null;if(r)await cleanup(r);set(fresh());}
  return {connect,disconnect,get state(){return {...info};}};
}
