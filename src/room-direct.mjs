import WebSocket from 'ws';
import {decodeFrame, heartbeatFrame} from './room-frames.mjs';

const fresh = () => ({phase:'local',url:'',received:0,giftReceived:0,detail:'本机试播'});
const messages = {
  OFFLINE:'直播间未开播或已经下播。', DENIED:'平台拒绝直连或需要额外验证，可手动选择网页读取。',
  NO_STREAM:'直播间未提供可用的消息流地址。', NETWORK:'消息连接中断，请稍后重新连接。',
  PROTOCOL:'直播消息格式不受支持。', TLS:'消息连接的安全校验失败。', LOCAL:'处理直播消息时出错。'
};
const network = new Set(['ECONNRESET','ENOTFOUND','EAI_AGAIN','ETIMEDOUT','EPIPE','EHOSTUNREACH','ENETUNREACH','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET']);
const statusCode = status => [401,403,407,429,451].includes(status) ? 'DENIED' :
  status === 404 || status === 410 ? 'NO_STREAM' :
  [502,503,504].includes(status) ? 'NETWORK' : 'PROTOCOL';
function errorCode(err) {
  if (Object.hasOwn(messages,err?.code)) return err.code;
  if (err?.status || err?.statusCode) return statusCode(Number(err.status || err.statusCode));
  if (network.has(err?.code) || network.has(err?.cause?.code)) return 'NETWORK';
  if (/^(ERR_TLS|CERT_|UNABLE_TO_VERIFY)/.test(err?.code || '')) return 'TLS';
  return 'PROTOCOL'; // Unknown errors can be authentication challenges. Do not retry.
}
const clampHeartbeat = value => Math.min(60000, Math.max(5000, Number(value) || 10000));

export function makeDirectRoom(emit,onChat,onGift,{
  resolveSession, openSocket=(url,options)=>new WebSocket(url,options),
  retryDelays=[1500,4000,9000], connectTimeoutMs=20000, heartbeatMs=10000,
  idleTimeoutMs=90000
}={}) {
  let current=null, info=fresh();
  const update = patch => { info={...info,...patch}; emit(); };
  const owns = (r,a) => current===r && r.attempt===a;
  function drop(r) {
    const a=r.attempt;
    if (!a) return;
    r.attempt=null;
    clearTimeout(a.deadline); clearInterval(a.heartbeat);
    a.controller.abort();
    // Keep the guarded error handler attached: ws can emit 'error' while aborting a handshake.
    if (a.ws && a.ws.readyState!==WebSocket.CLOSED) a.ws.terminate();
  }
  function stop() {
    const r=current; current=null;
    if (r) { clearTimeout(r.retryTimer); drop(r); }
  }
  function finish(r,a,code,normalClose=false) {
    if (!owns(r,a)) return;
    drop(r);
    if (code==='NETWORK' && r.retries<retryDelays.length) {
      const wait=retryDelays[r.retries++];
      update({phase:'reconnecting',detail:'消息连接中断，正在重连（'+r.retries+'/'+retryDelays.length+'）。'});
      r.retryTimer=setTimeout(()=>{if(current===r) void attempt(r);},wait);
    } else {
      current=null;
      update({phase:normalClose||code==='OFFLINE'?'closed':'error',
        detail:normalClose?'直播间消息通道已关闭。':messages[code]});
    }
  }
  function clock(r,a,interval) {
    const ms=clampHeartbeat(interval);
    if(a.heartbeat && a.heartbeatMs===ms)return;
    clearInterval(a.heartbeat); a.heartbeatMs=ms;
    a.heartbeat=setInterval(()=>{
      if (!owns(r,a)) return;
      if (Date.now()-a.lastSeen>Math.max(idleTimeoutMs,2*ms)) { finish(r,a,'NETWORK'); return; }
      try {
        a.ws.ping();
        a.ws.send(heartbeatFrame());
      } catch { finish(r,a,'NETWORK'); }
    },ms);
  }
  function handle(r,a,data,isBinary) {
    if (!owns(r,a)) return;
    if (!isBinary) { finish(r,a,'PROTOCOL'); return; }
    let frame;
    try { frame=decodeFrame(data); }
    catch { finish(r,a,'PROTOCOL'); return; }
    a.lastSeen=Date.now();
    if(frame.closed){finish(r,a,'OFFLINE',true);return;}
    if (frame.ack) { try { a.ws.send(frame.ack); } catch { finish(r,a,'NETWORK'); return; } }
    if (frame.heartbeatMs) clock(r,a,frame.heartbeatMs);
    for (const e of frame.events) {
      if (!owns(r,a)) break;
      if (e.kind==='end') { finish(r,a,'OFFLINE'); break; }
      if (!['chat','gift'].includes(e.kind) || typeof e.user!=='string' || !e.user.trim()) continue;
      if (e.kind==='chat' && (typeof e.text!=='string' || !e.text.trim())) continue;
      if (e.kind==='gift' && (typeof e.gift!=='string' || !e.gift.trim() || !Number.isSafeInteger(e.count) || e.count<1 || e.count>99999)) continue;
      if (typeof e.id!=='string' || !e.id) continue;
      const key=e.kind+':'+e.id;
      if (r.seen.has(key)) continue;
      r.seen.add(key); if (r.seen.size>4096) r.seen.delete(r.seen.values().next().value);
      const payload={...e,source:'douyin',room:r.url};
      const counter=e.kind==='chat'?'received':'giftReceived';
      info={...info,phase:'watching',detail:'已收到直播互动。',[counter]:info[counter]+1};
      try { if (e.kind==='chat') onChat(payload); else onGift?.(payload); }
      catch { finish(r,a,'LOCAL'); break; }
      emit();
    }
  }
  async function attempt(r) {
    const a={controller:new AbortController(),ws:null}; r.attempt=a;
    a.deadline=setTimeout(()=>finish(r,a,'NETWORK'),connectTimeoutMs);
    try {
      const session=await resolveSession(r.url,a.controller.signal);
      if (!owns(r,a)) return;
      const ws=openSocket(session.url,{headers:session.headers||{},followRedirects:false,
        handshakeTimeout:connectTimeoutMs,maxPayload:4*1024*1024,perMessageDeflate:false});
      a.ws=ws;
      ws.on('error',err=>finish(r,a,errorCode(err)));
      ws.on('unexpected-response',(req,res)=>{
        const code=statusCode(res.statusCode); res.destroy(); finish(r,a,code);
      });
      ws.on('close',code=>{
        if ([1006,1011,1012].includes(code)) finish(r,a,'NETWORK');
        else if (code===1000||code===1001) finish(r,a,'OFFLINE',true);
        else finish(r,a,code===1008 || code>=4000?'DENIED':'PROTOCOL');
      });
      ws.on('open',()=>{
        if (!owns(r,a)) return;
        clearTimeout(a.deadline); a.lastSeen=Date.now();
        clock(r,a,session.heartbeatMs||heartbeatMs);
        update({phase:'waiting',detail:'消息通道已打开，等待弹幕或礼物。'});
      });
      ws.on('pong',()=>{a.lastSeen=Date.now();});
      ws.on('message',(data,isBinary)=>handle(r,a,data,isBinary));
    } catch (err) { finish(r,a,errorCode(err)); }
  }
  return {
    connect(publicRoomURL) {
      if (!/^https:\/\/live\.douyin\.com\/\d{1,24}$/.test(publicRoomURL)) throw Error('需要规范的直播间地址');
      stop();
      const r={url:publicRoomURL,seen:new Set(),retries:0,attempt:null,retryTimer:null};
      current=r;
      update({...fresh(),url:r.url,phase:'opening',detail:'正在连接直播间消息流…'});
      return attempt(r);
    },
    async disconnect() { stop(); update(fresh()); },
    get state(){return {...info};}
  };
}
