// Platform bootstrap responses are fixtures. fetchImpl never makes an HTTP request.
import assert from 'node:assert/strict';
import {resolveRoomSession} from '../src/live/room-session.mjs';
import {roomURL} from '../src/live/room.mjs';
const url=roomURL('12345'), signal=new AbortController().signal;
const realId='9876543210123456789', guest='9007199254740999';
const pushHost='webcast5-ws-web-lq.douyin.com';
const text=(n,s)=>{
  const bytes=Buffer.from(s),length=[];let size=bytes.length;
  while(size>=128){length.push((size%128)|128);size>>>=7;}
  return Buffer.concat([Buffer.from([n*8+2,...length,size]),bytes]);
};
const route=(host)=>Buffer.concat([text(2,'cursor_1'),text(5,'x:15|y:17'),text(7,Buffer.concat([text(1,'route'),text(2,'r1')])),text(10,host)]);
function page(status=2){
  const state={roomStore:{roomInfo:{roomId:realId,room:{status}}},userStore:{odin:{user_unique_id:guest}}};
  // Flight stream split even within a JSON token; no JS evaluation. Numeric literals must not round.
  const row='a:'+JSON.stringify(['$','$L2',null,{state}]).replace('"'+guest+'"',guest)+'\n';
  return [row.slice(0,52),row.slice(52)].map(s=>'<script nonce="x">self.__pace_f.push('+JSON.stringify([1,s])+')</script>').join('');
}
const html=(s)=>new Response(s,{headers:[['content-type','text/html'],
  ['set-cookie','pageOnly=1; Secure; Path=/'],['set-cookie','guest=demo; Domain=douyin.com; Secure; Path=/']]});
const binary=(b)=>new Response(b,{headers:{'content-type':'application/octet-stream'}});
let calls=0;
function resolveWith(...responses){
  let idx=0;
  return resolveRoomSession(url,signal,{async fetchImpl(u,o){
    calls++;
    assert.equal(o.signal,signal);assert.equal(o.redirect,'manual');
    if(idx===0){assert.equal(u,url);assert.equal(o.headers.Cookie,undefined);}
    else{
      const q=new URL(u);assert.equal(q.origin,'https://live.douyin.com');assert.equal(q.pathname,'/webcast/im/fetch/');
      assert.equal(q.searchParams.get('room_id'),realId);assert.equal(q.searchParams.get('user_unique_id'),guest);
      assert.match(o.headers.Cookie,/pageOnly=1/);assert.match(o.headers.Cookie,/guest=demo/);
    }
    assert.ok(responses[idx],'unexpected request');return responses[idx++];
  }});
}
const negotiated=await resolveWith(html(page()),binary(route(pushHost)));
const ws=new URL(negotiated.url);
assert.equal(ws.protocol,'wss:');assert.equal(ws.host,pushHost);assert.equal(ws.pathname,'/webcast/im/push/v2/');
assert.equal(ws.searchParams.get('room_id'),realId);assert.equal(ws.searchParams.get('user_unique_id'),guest);
assert.equal(ws.searchParams.get('cursor'),'cursor_1');assert.equal(ws.searchParams.get('internal_ext'),'x:15|y:17');
assert.equal(ws.searchParams.get('route'),'r1');assert.equal(negotiated.headers.Cookie,'guest=demo');
const full='wss://'+pushHost+'/webcast/im/push/v2/?room_id='+realId+'&ticket=issued%2f%20x';
assert.equal((await resolveWith(html(page()),binary(route(full)))).url,full);
await assert.rejects(resolveWith(html(page()),binary(route('wss://bad.example/webcast/im/push/v2/'))),{code:'PROTOCOL'});
await assert.rejects(resolveWith(html(page()),binary(route(''))),{code:'NO_STREAM'});
await assert.rejects(resolveWith(html(page()),binary(route(full.replace(realId,'999')))),{code:'PROTOCOL'});
await assert.rejects(resolveWith(html(page(4))),{code:'OFFLINE'});
await assert.rejects(resolveWith(html('<title>安全验证</title>')),{code:'DENIED'});
await assert.rejects(resolveWith(html(page()),new Response(null,{status:403})),{code:'DENIED'});
await assert.rejects(resolveWith(new Response(null,{status:302,headers:{location:'https://example.org'}})),{code:'DENIED'});
assert.equal(calls,15);
console.log('PASS：房间号协商、64 位房间与访客 ID、临时 Cookie 作用域、平台路由原样保留；离线、拒绝、跨域和缺少路由均停止。');
