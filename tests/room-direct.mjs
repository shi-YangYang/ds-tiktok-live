// Real WebSocket upgrade, bytes and reconnect, all on loopback. No account, room page or external socket.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {setTimeout as sleep} from 'node:timers/promises';
import {gzipSync} from 'node:zlib';
import {WebSocketServer} from 'ws';
import {makeDirectRoom} from '../src/live/room-direct.mjs';

const cat=(...bufs)=>Buffer.concat(bufs);
function vint(value) {
  const octets=[]; let n=BigInt(value);
  while(n>=128n){octets.push(Number(n%128n)+128); n/=128n;}
  return Buffer.from([...octets,Number(n)]);
}
const int=(tag,value)=>cat(vint(tag*8),vint(value));
const data=(tag,value)=>{const buf=Buffer.from(value);return cat(vint(tag*8+2),vint(buf.length),buf);};
const entry=(method,id,payload)=>data(1,cat(data(1,method),data(2,payload),int(3,id)));
const user=data(3,'海盐');
const chat=(id,msg)=>entry('WebcastChatMessage',id,cat(data(2,user),data(3,msg)));
const gift=entry('WebcastGiftMessage',33,cat(data(7,user),int(5,3),int(9,1),data(15,data(16,'玫瑰'))));
const logId=9007199254740993n, cursor='local-ack';
function packet(...entries) {
  const payload=gzipSync(cat(...entries,data(5,cursor),int(9,1)));
  return cat(int(2,logId),data(6,'gzip'),data(7,'msg'),data(8,payload));
}
const expectedAck=cat(int(2,logId),data(7,'ack'),data(8,cursor));
const next=(emitter,event)=>once(emitter,event,{signal:AbortSignal.timeout(3000)});
async function until(check,label) {
  const end=Date.now()+3000;
  while(!check()){assert.ok(Date.now()<end,'等待超时：'+label); await sleep(5);}
}
async function deliver(socket,...entries) {
  const receipt=next(socket,'message'); socket.send(packet(...entries));
  const [ack,binary]=await receipt; assert.equal(binary,true); assert.deepEqual(ack,expectedAck);
}

const server=createServer(), wss=new WebSocketServer({noServer:true});
const paths=[];
server.on('upgrade',(req,socket,head)=>{
  const path=new URL(req.url,'http://localhost').pathname; paths.push(path);
  if(path==='/deny'){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');return;}
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws));
});
server.listen(0,'127.0.0.1');await next(server,'listening');
const local='ws://127.0.0.1:'+server.address().port;
const roomURL='https://live.douyin.com/12345';
let path='/stream';
const changes=[], chats=[], gifts=[];
const room=makeDirectRoom(()=>changes.push(room.state.phase),m=>chats.push(m),m=>gifts.push(m),{
  resolveSession:async(url,signal)=>{
    assert.equal(url,roomURL); assert.equal(signal.aborted,false);
    return {url:local+path+'?ticket=only-in-test'};
  }, retryDelays:[20],connectTimeoutMs:2000
});
try{
  assert.equal(room.state.phase,'local');
  const firstUpgrade=next(wss,'connection');
  await room.connect(roomURL);
  const [first]=await firstUpgrade;
  await until(()=>room.state.phase==='waiting','初次握手');
  assert.equal(room.state.received,0); assert.equal(room.state.giftReceived,0);
  const hello=chat(9007199254740999n,'今天几点下班？');
  await deliver(first,hello,gift,hello);
  assert.equal(room.state.phase,'watching');
  assert.equal(room.state.received,1); assert.equal(room.state.giftReceived,1);
  assert.deepEqual(chats,[{kind:'chat',id:'9007199254740999',user:'海盐',text:'今天几点下班？',source:'douyin',room:roomURL}]);
  assert.deepEqual(gifts,[{kind:'gift',id:'33',user:'海盐',gift:'玫瑰',count:3,source:'douyin',room:roomURL}]);

  const reconnect=next(wss,'connection'); first.terminate();
  const [second]=await reconnect;
  await until(()=>room.state.phase==='waiting','重连握手');
  await deliver(second,hello,gift);
  assert.equal(room.state.received,1); assert.equal(room.state.giftReceived,1);
  assert.equal(room.state.phase,'waiting');
  await deliver(second,chat(34,'下班啦！'));
  assert.equal(room.state.received,2); assert.equal(chats.length,2); assert.equal(gifts.length,1);
  assert.deepEqual(changes.filter((p,i)=>p!==changes[i-1]),['opening','waiting','watching','reconnecting','waiting','watching']);
  await room.disconnect(); assert.equal(room.state.phase,'local');

  path='/deny'; changes.length=0;
  await room.connect(roomURL); await until(()=>room.state.phase==='error','拒绝握手');
  assert.doesNotMatch(room.state.detail,/only-in-test|127\.0\.0\.1|ticket|wss?:\/\//);
  await sleep(60); // Three times the retry delay; neither the old room nor the denied upgrade may reconnect.
  assert.deepEqual(changes,['opening','error']);
  assert.deepEqual(paths,['/stream','/stream','/deny']);
  path='/stream';
  const lastUpgrade=next(wss,'connection'); await room.connect(roomURL);
  const [last]=await lastUpgrade;
  last.send(data(7,'close')); await until(()=>room.state.phase==='closed','服务端关流');
  assert.equal(room.state.received,0);
  console.log('PASS：本机 WebSocket 握手、弹幕和礼物分流、ACK、断线重连去重、主动断开及 403 停止重试。');
}finally{
  await room.disconnect();
  for(const ws of wss.clients)ws.terminate();
  await new Promise(resolve=>wss.close(resolve));
  await new Promise(resolve=>server.close(resolve));
}
