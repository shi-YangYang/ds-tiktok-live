// Negotiate one anonymous, read-only room session. Cookies live only for this
// attempt; no browser profile, login, guessed route or synthetic signature.
import {CookieJar} from 'tough-cookie';
import {decodeBootstrap} from './room-frames.mjs';

const origin='https://live.douyin.com', agent='WhaleWave/1.0';
const fail=code=>{throw Object.assign(new Error(code),{code});};
const numericId=value=>/^[1-9]\d{0,23}$/.test(String(value??''))?String(value):'';
const parse=text=>JSON.parse(text,(k,v,ctx)=>{
  if ((k==='roomId'||k==='user_unique_id') && typeof v==='number' && !Number.isSafeInteger(v)) return ctx?.source;
  return v;
});
function pageState(html) {
  // Read only bootstrap data (plain JSON or React flight chunks); never execute page JS.
  let budget=60000;
  function walk(value,depth=0) {
    if (--budget<0 || depth>22 || !value) return;
    if (typeof value==='string') {
      if (value.includes('roomStore') && /^[\s]*[\[{]/.test(value)) {
        try{return walk(parse(value),depth+1);}catch{}
      }
      return;
    }
    if (typeof value!=='object') return;
    const state=value.state??value, info=state?.roomStore?.roomInfo;
    if (info) {
      const roomId=numericId(info.roomId), status=Number(info.room?.status);
      if ([1,3,4].includes(status)) return {offline:true};
      if (roomId && status===2) return {roomId,guest:numericId(state.userStore?.odin?.user_unique_id)};
    }
    for(const child of Object.values(value)) {
      if(budget<=0) break;
      const result=walk(child,depth+1); if(result)return result;
    }
  }
  const chunks=[];
  for (const [,body] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    const s=body.trim();
    if (/^[\[{]/.test(s) && s.includes('roomStore')) {
      try {const v=walk(parse(s)); if(v)return v;} catch{}
    }
    const m=/^self\.__(?:pace|next)_f\.push\((\[[\s\S]*\])\);?$/.exec(s);
    if(m) {try{const a=JSON.parse(m[1]); if(a[0]===1 && typeof a[1]==='string') chunks.push(a[1]);}catch{}}
  }
  for(const line of chunks.join('').split('\n')) {
    if(!line.includes('roomStore'))continue;
    try {const value=walk(parse(line.replace(/^[\da-z]*:/i,''))); if(value)return value;}catch{}
  }
  if (/captcha|verifycenter|安全验证|访问验证/i.test(html))fail('DENIED');
  fail('NO_STREAM');
}
async function limited(res,limit){
  const chunks=[];let size=0;
  if(Number(res.headers.get('content-length'))>limit){await res.body?.cancel();fail('PROTOCOL');}
  for await (const c of res.body??[]) {
    if((size+=c.length)>limit)fail('PROTOCOL');
    chunks.push(c);
  }
  return Buffer.concat(chunks,size);
}
function route(im,room){
  if(!im.pushServer)fail('NO_STREAM');
  const host=im.pushServer;
  let u;
  try{u=new URL(host.includes('://')?host:'wss://'+host);}catch{fail('PROTOCOL');}
  if (!['wss:','https:'].includes(u.protocol) || !u.hostname.endsWith('.douyin.com') ||
      u.port||u.username||u.password||u.hash)fail('PROTOCOL');
  u.protocol='wss:';
  if(u.pathname==='/')u.pathname='/webcast/im/push/v2/';
  if(!/^\/webcast\/im\/push\/v2\/?$/.test(u.pathname))fail('PROTOCOL');
  if (u.searchParams.has('room_id') && u.searchParams.get('room_id')!==room.roomId) fail('PROTOCOL');
  // A complete server-issued subscription URL is opaque: preserve its query bytes.
  if(u.searchParams.has('room_id'))return u;
  const params={...im.routeParams,aid:'6383',app_name:'douyin_web',device_platform:'web',
    live_id:'1',endpoint:'live_pc',identity:'audience',room_id:room.roomId};
  if(room.guest)params.user_unique_id=room.guest;
  if(im.cursor)params.cursor=im.cursor;
  if(im.internalExt)params.internal_ext=im.internalExt;
  const extra=new URLSearchParams(Object.entries(params).filter(([k])=>!u.searchParams.has(k)));
  return new URL(u.href+(u.search?'&':'?')+extra);
}

export async function resolveRoomSession(roomURL,signal,{fetchImpl=fetch}={}) {
  if (!/^https:\/\/live\.douyin\.com\/[1-9]\d{0,23}$/.test(roomURL))fail('NO_STREAM');
  const jar=new CookieJar();
  async function get(url,accept,limit,referer) {
    const cookie=jar.getCookieStringSync(url);
    const res=await fetchImpl(url,{signal,redirect:'manual',headers:{
      Accept:accept,'User-Agent':agent,...(referer?{Referer:referer}:{}),...(cookie?{Cookie:cookie}:{})}});
    if(!res.ok){
      await res.body?.cancel();
      if([401,403,407,429,451].includes(res.status)||(res.status>=300&&res.status<400))fail('DENIED');
      if(res.status===404 || res.status===410)fail('NO_STREAM');
      fail([502,503,504].includes(res.status)?'NETWORK':'PROTOCOL');
    }
    for (const line of res.headers.getSetCookie().slice(0,64))jar.setCookieSync(line,url,{ignoreError:true});
    return {bytes:await limited(res,limit),type:(res.headers.get('content-type')??'').toLowerCase()};
  }
  const page=await get(roomURL,'text/html',4*1024*1024);
  const room=pageState(page.bytes.toString('utf8'));
  if (room.offline)fail('OFFLINE');
  const request=new URL('/webcast/im/fetch/',origin);
  request.search=new URLSearchParams({aid:'6383',app_name:'douyin_web',device_platform:'web',live_id:'1',
    endpoint:'live_pc',identity:'audience',resp_content_type:'protobuf',room_id:room.roomId,...(room.guest?{user_unique_id:room.guest}:{})}).toString();
  const {bytes,type}=await get(request.href,'application/x-protobuf, application/octet-stream, */*',4*1024*1024,roomURL);
  if (!bytes.length)fail('NO_STREAM');
  if(type.includes('html')||type.includes('json')||/^\s*(?:<!doctype|<html|\{\s*")/i.test(bytes.subarray(0,48).toString('utf8')))fail('DENIED');
  const im=decodeBootstrap(bytes), url=route(im,room);
  const cookie=jar.getCookieStringSync(url.href.replace(/^wss:/,'https:'));
  return {url:url.href,headers:{Origin:origin,'User-Agent':agent,...(cookie?{Cookie:cookie}:{})},heartbeatMs:im.heartbeatMs};
}
