import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {runInNewContext} from 'node:vm';
import {observeRoomStream} from '../src/live/room-stream-observer.mjs';

const room='https://live.douyin.com/123456789';
const stream='wss://webcast3-ws-web-lq.douyin.com/webcast/im/push/v2/?opaque=not-read';
const varint=value=>{let n=BigInt(value);const out=[];while(n>127n){out.push(Number(n&127n)|128);n>>=7n;}return Buffer.from([...out,Number(n)]);};
const n=(tag,value)=>Buffer.concat([varint(tag*8),varint(value)]);
const b=(tag,value)=>{const bytes=Buffer.from(value);return Buffer.concat([varint(tag*8+2),varint(bytes.length),bytes]);};
const s=(tag,value)=>b(tag,Buffer.from(value));
const cat=(...parts)=>Buffer.concat(parts);
const entry=(kind,id,data)=>cat(s(1,kind),b(2,data),n(3,id));
const chat=(id,text='新的普通弹幕')=>entry('WebcastChatMessage',id,cat(b(2,s(3,'观众')),s(3,text)));
const gift=id=>entry('WebcastGiftMessage',id,cat(n(2,10),n(5,2),b(7,cat(n(1,99),s(3,'观众'))),n(9,1),b(15,cat(n(5,10),s(16,'小心心')))));
const like=id=>entry('WebcastLikeMessage',id,cat(n(2,100),s(3,'点赞')));
const end=id=>entry('WebcastControlMessage',id,n(2,3));
const packet=(...messages)=>cat(n(2,7),s(7,'msg'),b(8,cat(...messages.map(m=>b(1,m)),n(9,1),s(5,'ack-data'))));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};

class Socket extends EventEmitter {
  constructor(address=stream){super();this.address=address;this.sent=0;}
  url(){return this.address;}
  send(){this.sent++;throw Error('observer must not send packets');}
  close(){throw Error('observer must not manage the page connection');}
  receive(...messages){this.emit('framereceived',{payload:packet(...messages)});}
}
class Page extends EventEmitter {
  address=room;closed=false;checks=0;checking=0;peak=0;status='ready';networkCalls=0;
  frame={url:()=>this.address};
  request=new Proxy({}, {get:()=>{this.networkCalls++;throw Error('observer must not request');}});
  url(){return this.address;}
  isClosed(){return this.closed;}
  mainFrame(){return this.frame;}
  context(){this.networkCalls++;throw Error('observer must not read a browser context');}
  goto(){this.networkCalls++;throw Error('observer must not navigate');}
  async evaluate(fn,arg){
    this.checks++;this.checking++;this.peak=Math.max(this.peak,this.checking);this.gate=fn;
    try{return await (this.evaluateImpl?this.evaluateImpl(fn,arg):this.status);}finally{this.checking--;}
  }
  navigate(address){this.address=address;this.emit('framenavigated',this.frame);}
  shut(){this.closed=true;this.emit('close');}
}
function setup(options={}){
  const page=new Page(),events=[],stops=[],errors=[];
  let enabled=true;
  const dispose=observeRoomStream(page,room,{isActive:()=>enabled,onEvent:e=>events.push(e),onStop:r=>stops.push(r),onError:e=>errors.push(e),...options});
  const socket=new Socket();page.emit('websocket',socket);
  return {page,socket,events,stops,errors,dispose,deactivate:()=>{enabled=false;}};
}
function clean(t){
  t.dispose();t.dispose();assert.equal(t.page.eventNames().length,0);assert.equal(t.socket.eventNames().length,0);
  assert.equal(t.page.networkCalls,0);assert.equal(t.socket.sent,0);assert.equal(t.page.listenerCount('response'),0);
}

// Acknowledgements in the protocol are intentionally ignored. Only chat/gift
// packets, not likes or gift-looking ordinary text, become their typed events.
{
  const t=setup();t.socket.receive(chat(1,'送出小心心'),gift(2),like(3),chat(1,'重复'));
  await tick();
  assert.deepEqual(t.events,[{kind:'chat',id:'1',user:'观众',text:'送出小心心'},{kind:'gift',id:'2',user:'观众',gift:'小心心',count:2,userId:'99'}]);
  t.socket.receive(chat(1),gift(2),chat(4,'送出小心心'));await tick();
  assert.equal(t.events.length,3);assert.equal(t.events[2].id,'4');assert.equal(t.page.peak,1);
  clean(t);
}

// The DOM gate is performed for each delivered event, not only connection setup.
for(const status of ['login','denied','offline','left_room']){
  const t=setup();t.socket.receive(chat(1));await tick();t.page.status=status;
  t.socket.receive(chat(2));await tick();
  assert.equal(t.events.length,1);assert.deepEqual(t.stops,[status]);assert.deepEqual(t.errors,[]);clean(t);
}

// The body or public room shell must exist. A pending page never admits packets.
{
  const t=setup();t.page.status='pending';t.socket.receive(chat(1));await tick();assert.equal(t.events.length,0);
  t.page.status='ready';t.socket.receive(chat(2));await tick();assert.deepEqual(t.events.map(e=>e.id),['1','2']);clean(t);
}

// No queued packet survives cancellation, leaving the room, or a closed page
// while its asynchronous main-document check is still in flight.
for(const action of ['cancel','navigate','close']){
  const t=setup(),gate=deferred();t.page.evaluateImpl=()=>gate.promise;
  t.socket.receive(chat(1));t.socket.receive(chat(2));await tick();assert.equal(t.page.checks,1);
  if(action==='cancel')t.deactivate();else if(action==='navigate')t.page.navigate('https://live.douyin.com/987654321');else t.page.shut();
  gate.resolve('ready');await tick();assert.deepEqual(t.events,[]);
  assert.deepEqual(t.stops,action==='cancel'?[]:[action==='navigate'?'left_room':'closed']);clean(t);
}

// The official page may reconnect; the observer never initiates a reconnect and
// must not publish a stale packet from its old socket after an await.
{
  const t=setup(),gate=deferred();t.page.evaluateImpl=()=>gate.promise;
  t.socket.receive(chat(1));await tick();t.socket.emit('close');
  gate.resolve('ready');await tick();assert.deepEqual(t.events,[]);
  t.page.evaluateImpl=undefined;
  const replacement=new Socket();t.page.emit('websocket',replacement);replacement.receive(chat(1));await tick();
  assert.equal(t.events.length,1);replacement.receive(chat(1));await tick();assert.equal(t.events.length,1);
  t.dispose();assert.equal(replacement.eventNames().length,0);clean(t);
}

// Same-room navigation invalidates old work before observing the next document.
{
  const t=setup(),gate=deferred();t.page.evaluateImpl=()=>gate.promise;t.socket.receive(chat(1));await tick();
  t.page.navigate(room);const replacement=new Socket();t.page.emit('websocket',replacement);replacement.receive(chat(2));
  t.page.evaluateImpl=undefined;gate.resolve('ready');await tick();
  assert.deepEqual(t.events.map(e=>e.id),['2']);assert.equal(t.page.peak,1);t.dispose();assert.equal(replacement.eventNames().length,0);clean(t);
}

// Same-room client-side navigation retains the page-owned socket listeners.
{
  // A hash/history update need not create a replacement WebSocket.
  const t=setup();t.socket.receive(chat(1));await tick();
  t.page.navigate(room+'#chat');t.socket.receive(chat(2));await tick();
  t.page.navigate(room+'?from=history#chat');t.socket.receive(chat(3));await tick();
  assert.deepEqual(t.events.map(e=>e.id),['1','2','3']);assert.deepEqual(t.stops,[]);
  t.page.navigate('https://live.douyin.com/987654321');t.socket.receive(chat(4));await tick();
  assert.equal(t.events.length,3);assert.deepEqual(t.stops,['left_room']);clean(t);
}

// Ignore look-alike origins, HTTP, arbitrary socket paths and payload strings.
{
  const t=setup();
  for(const url of ['ws://webcast.douyin.com/webcast/im/push/v2/','wss://douyin.com.evil.invalid/webcast/im/push/v2/','wss://webcast.douyin.com/elsewhere','wss://u@webcast.douyin.com/webcast/im/push/v2/','wss://webcast.douyin.com:444/webcast/im/push/v2/']){
    const ws=new Socket(url);t.page.emit('websocket',ws);ws.receive(chat(1));assert.equal(ws.eventNames().length,0);
  }
  t.socket.emit('framereceived',{payload:'not a binary room message'});await tick();assert.equal(t.page.checks,0);clean(t);
  assert.throws(()=>observeRoomStream(new Page(),'https://live.douyin.com/123.evil',{onEvent(){}}));
  const p=new Page(),dispose=observeRoomStream(p,room+'/',{onEvent(){}});dispose();
}

// Registration precedes the explicit room navigation, including a leased page.
{
  // Login acquisition can lease a context whose page has not reached the room.
  // Register before goto, without treating account-page sockets as leaving it.
  const page=new Page(),events=[],stops=[];page.address='https://www.douyin.com/user/self';
  const dispose=observeRoomStream(page,room,{onEvent:e=>events.push(e),onStop:r=>stops.push(r)});
  const oldSocket=new Socket();page.emit('websocket',oldSocket);oldSocket.receive(chat(1));
  const otherSocket=new Socket('wss://www.douyin.com/account/notifications');page.emit('websocket',otherSocket);
  assert.deepEqual(stops,[]);assert.equal(oldSocket.eventNames().length,0);assert.equal(otherSocket.eventNames().length,0);
  page.navigate(room);const socket=new Socket();page.emit('websocket',socket);socket.receive(chat(2));await tick();
  assert.deepEqual(events.map(e=>e.id),['2']);page.navigate('https://www.douyin.com/user/self');
  assert.deepEqual(stops,['left_room']);dispose();assert.equal(socket.eventNames().length,0);
}

// Protocol terminal events and closes cannot start another reply.
for(const payload of [packet(end(9)),s(7,'close')]){
  const t=setup();t.socket.emit('framereceived',{payload});await tick();
  assert.deepEqual(t.stops,['offline']);assert.deepEqual(t.events,[]);clean(t);
}

// Errors must not leak packet content, URL parameters, or browser exception text.
for(const source of ['decode','evaluate','socket','crash']){
  const t=setup();
  if(source==='decode')t.socket.emit('framereceived',{payload:Buffer.from([255])});
  if(source==='evaluate'){t.page.evaluateImpl=()=>{throw Error('secret session token');};t.socket.receive(chat(1));}
  if(source==='socket')t.socket.emit('socketerror','secret session token');
  if(source==='crash')t.page.emit('crash');
  await tick();assert.equal(t.errors.length,1);assert.match(t.errors[0],/后台消息监控已停止/);assert.ok(!/secret|opaque|token/.test(t.errors[0]));clean(t);
}

// There is at most one outstanding evaluate and a bounded pending-event queue.
{
  const t=setup(),gate=deferred();t.page.evaluateImpl=()=>gate.promise;
  for(let id=1;id<=129;id++)t.socket.receive(chat(id));
  assert.equal(t.page.peak,1);assert.equal(t.errors.length,1);gate.resolve('ready');await tick();assert.deepEqual(t.events,[]);clean(t);
}

// Deduplication is bounded at 4096 delivered IDs, rather than growing forever.
{
  const t=setup();
  for(let base=1;base<=4097;base+=64){
    const count=Math.min(64,4098-base);t.socket.receive(...Array.from({length:count},(_,i)=>chat(base+i)));await tick();
  }
  assert.equal(t.events.length,4097);t.socket.receive(chat(4097),chat(1));await tick();
  assert.equal(t.events.length,4098);assert.equal(t.events.at(-1).id,'1');clean(t);
}

// Execute the actual main-document gate with a small DOM, including a viewer
// saying "安全验证" in the chat list: that is content, not an official restriction.
{
  const t=setup();t.socket.receive(chat(1));await tick();const gate=t.page.gate;clean(t);
  const el=(text,{kind='',inChat=false,visible=true}={})=>({
    innerText:text,getClientRects:()=>visible?[{}]:[],checkVisibility:()=>visible,
    closest:selector=>selector.startsWith('#chatroom')&&inChat?{}:null,
    matches:selector=>kind==='captcha'?selector.startsWith('#captcha_container'):kind==='login'?selector.startsWith('[data-e2e="login-modal"]'):false
  });
  function check({body=true,ready='complete',shell=true,dialogs=[],title='',bodyText='',url=room}={}){
    const document={body:body?{childElementCount:1,innerText:bodyText}:null,readyState:ready,title,
      querySelectorAll:()=>dialogs,querySelector:()=>shell?{}:null};
    return runInNewContext('('+gate.toString()+')(room)',{URL,location:{href:url},document,room});
  }
  assert.equal(check(),'ready');assert.equal(check({body:false}),'pending');assert.equal(check({shell:false}),'pending');
  assert.equal(check({ready:'loading'}),'pending');assert.equal(check({url:'https://www.douyin.com/'}),'left_room');
  assert.equal(check({dialogs:[el('安全验证',{inChat:true})]}),'ready');
  assert.equal(check({dialogs:[el('',{kind:'captcha'})]}),'denied');
  assert.equal(check({dialogs:[el('扫码登录',{kind:'login'})]}),'login');
  assert.equal(check({dialogs:[el('直播已结束')]}),'offline');
  assert.equal(check({dialogs:[el('访问受限',{visible:false})]}),'ready');
  assert.equal(check({shell:false,bodyText:'403 Forbidden'}),'denied');
  assert.equal(check({shell:false,bodyText:'请先登录'}),'login');
}

console.log('PASS room-stream-observer: native chat/gift, strict gates, bounded serial intake, dedup, cancellation, cleanup; no network calls');
