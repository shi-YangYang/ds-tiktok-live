// Exercise the adapter at the browser's inbound-event boundary. No real account,
// browser profile, remote hosts, or send method on the test socket.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {makeAccountRoom} from '../src/live/room-account.mjs';
const roomUrl='https://live.douyin.com/123', socketUrl='wss://webcast.example.douyin.com/webcast/im/push/v2/';
const cat=(...p)=>Buffer.concat(p), v=n=>{const out=[];for(;n>=128;n=Math.floor(n/128))out.push((n%128)+128);out.push(n);return Buffer.from(out);};
const field=(k,b)=>{b=Buffer.from(b);return cat(v(k*8+2),v(b.length),b);};
const integer=(k,n)=>cat(v(k*8),v(n));
const entry=(method,msg,id)=>field(1,cat(field(1,method),field(2,msg),integer(3,id)));
const user=field(3,'本地用户'),chat=entry('WebcastChatMessage',cat(field(2,user),field(3,'送出玫瑰')),21);
const gift=entry('WebcastGiftMessage',cat(field(7,user),integer(5,1),field(15,field(16,'玫瑰'))),22);
const like=entry('WebcastLikeMessage',Buffer.alloc(0),23);
const packet=(...items)=>cat(field(7,'msg'),field(8,cat(...items)));
const incoming=(ws,...entries)=>ws.emit('framereceived',{payload:packet(...entries)});
let context,page,roomNavigations=0,ask=true,notice='',nextStatus=200;
const chats=[],gifts=[];
const manager={
  async acquire({onStatus}){
    if(ask){onStatus({phase:'login_required',detail:'fixture'});onStatus({phase:'login_ready',detail:'fixture'});ask=false;return null;}
    const ctx=new EventEmitter(),p=new EventEmitter();let url='about:blank',closed=false;
    p.url=()=>url;p.mainFrame=()=>p;
    p.goto=async target=>{roomNavigations++;url=target;p.emit('framenavigated',p);return {status:()=>nextStatus};};
    p.evaluate=async()=>notice;
    Object.assign(ctx,{newPage:async()=>p,pages:()=>[],close:async()=>{if(!closed){closed=true;ctx.emit('close');}}});
    page=p;context=ctx;return ctx;
  },async cancel(){}
};
const statuses=[];
const room=makeAccountRoom(()=>statuses.push(room.state.phase),x=>chats.push(x),x=>gifts.push(x),{login:manager,streamTimeoutMs:5000});
const socket=(url=socketUrl)=>{const ws=Object.assign(new EventEmitter(),{url:()=>url});page.emit('websocket',ws);return ws;};
const settle=()=>wait(0);
try{
  await room.connect(roomUrl);assert.equal(room.state.phase,'login_ready');assert.equal(roomNavigations,0);
  assert.deepEqual(statuses,['opening','login_required','login_ready']);
  await assert.rejects(room.connect('456'),/刚才的房间/);
  await room.connect(roomUrl,{checkOnly:true});assert.equal(room.state.phase,'login_ready');assert.equal(roomNavigations,0);
  await room.connect(roomUrl);assert.equal(room.state.phase,'opening');assert.equal(roomNavigations,1);
  for(const address of ['wss://douyin.com.evil.invalid/webcast/im/push/v2/',socketUrl.replace('/webcast/im/push/v2/','/unrelated'),socketUrl.replace('wss','ws')]){
    incoming(socket(address),chat);
  }
  assert.equal(chats.length,0);
  const ws=socket();incoming(ws,like);assert.equal(room.state.phase,'waiting');
  incoming(ws,like,chat,chat,gift);assert.equal(room.state.phase,'watching');
  assert.deepEqual(chats.map(x=>[x.text,x.room]),[['送出玫瑰',roomUrl]]);assert.deepEqual(gifts.map(x=>x.gift),['玫瑰']);
  ws.emit('close');assert.equal(room.state.phase,'reconnecting');
  const next=socket();incoming(next,chat,gift);assert.equal(room.state.received,1);assert.equal(room.state.giftReceived,1);
  await room.disconnect();incoming(next,chat);assert.equal(chats.length,1);assert.equal(room.state.phase,'local');
  nextStatus=403;await room.connect(roomUrl);await settle();assert.equal(room.state.phase,'error');
  nextStatus=200;notice='denied';await room.connect(roomUrl);await settle();assert.equal(room.state.phase,'error');
  notice='';await room.connect(roomUrl);context.emit('close');await settle();assert.equal(room.state.phase,'closed');
  console.log('PASS manual second click; only authorized room socket accepted; comments/gifts deduplicated; likes ignored; refusal, disconnect and close stop intake');
}finally{await room.disconnect();}
