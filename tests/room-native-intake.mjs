// Actual makeRoom integration with an in-memory browser surface and protobuf
// frames. No browser process, account, room request, socket or other network IO.
// node tests/room-native-intake.mjs [/absolute/path/to/source-directory]
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';

const source=resolve(process.argv[2]||join(dirname(fileURLToPath(import.meta.url)),'../src'));
const {makeRoom}=await import(pathToFileURL(join(source,'live/room.mjs')).href);
const roomURL='https://live.douyin.com/123456789';
const streamURL='wss://webcast3-ws-web-lq.douyin.com/webcast/im/push/v2/';
const cat=(...parts)=>Buffer.concat(parts);
function varint(value){let n=BigInt(value);const out=[];while(n>127n){out.push(Number(n&127n)|128);n>>=7n;}return Buffer.from([...out,Number(n)]);}
const int=(tag,value)=>cat(varint(tag*8),varint(value));
const bytes=(tag,value)=>{const b=Buffer.from(value);return cat(varint(tag*8+2),varint(b.length),b);};
const entry=(kind,id,payload)=>bytes(1,cat(bytes(1,kind),bytes(2,payload),int(3,id)));
const user=cat(int(1,9007199254740999n),bytes(3,'海盐'),bytes(46,'sec_fixture'),bytes(73,'webcast_fixture'));
const chat=(id,text)=>entry('WebcastChatMessage',id,cat(bytes(2,user),bytes(3,text)));
const gift=id=>entry('WebcastGiftMessage',id,cat(bytes(7,user),int(5,3),int(9,1),bytes(15,bytes(16,'玫瑰'))));
const like=id=>entry('WebcastLikeMessage',id,int(2,100));
const packet=(...entries)=>cat(int(2,7),bytes(7,'msg'),bytes(8,cat(...entries,int(9,1),bytes(5,'fixture-ack'))));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const forbid=label=>()=>{throw Error('No network or connection ownership allowed: '+label);};

class Socket extends EventEmitter {
  url(){return streamURL;}
  send=forbid('send');close=forbid('socket close');
  receive(...entries){this.emit('framereceived',{payload:packet(...entries)});}
}
class Page extends EventEmitter {
  address='about:blank';closed=false;bindings=new Map();socket=new Socket();
  frame={url:()=>this.address};
  request=new Proxy({}, {get:forbid('page request')});
  url(){return this.address;}
  isClosed(){return this.closed;}
  mainFrame(){return this.frame;}
  async exposeBinding(name,handler){this.bindings.set(name,handler);}
  async dom(event){return this.bindings.get('fishRead')?.({frame:this.frame},event);}
  async evaluate(fn,arg){
    if(fn.name==='observeChat'){
      // The room player exists, but the DOM list never renders a row.
      await this.dom({kind:'state',visible:false,visibleLists:0,domRows:0,listHasText:false});
      return;
    }
    // Execute the real native observer's document gate against an empty room
    // shell rather than replacing its answer with an unconditional ready value.
    const document={body:{childElementCount:1,innerText:''},readyState:'complete',title:'',
      querySelectorAll:()=>[],querySelector:selector=>selector.includes('#PlayerLayout')?{}:null};
    return runInNewContext('('+fn.toString()+')(argument)',{URL,document,location:{href:this.address},argument:arg});
  }
  async goto(address){
    assert.equal(address,roomURL);this.address=address;
    this.emit('framenavigated',this.frame);this.emit('domcontentloaded');
    // As in Playwright, the page owns the connection; consumers observe its event.
    this.emit('websocket',this.socket);
    return {status:()=>200};
  }
}
class Context extends EventEmitter {
  page=new Page();closed=false;
  pages(){return [this.page];}
  async close(){if(this.closed)return;this.closed=true;this.page.closed=true;this.page.emit('close');this.emit('close');}
}

const context=new Context(),page=context.page,chats=[],gifts=[],sent=[];let senderDisposed=0;
const room=makeRoom('',()=>{},m=>chats.push(m),m=>gifts.push(m),{
  mode:'background',prepareBackground:async()=>{},
  commentFactory:()=>({observe(){},isOwn:e=>e.id==='999',dispose(){senderDisposed++;},
    async send(target){sent.push(target);return {phase:'sent',messageId:'500'};}}),launch:async options=>{assert.equal(options.headless,true);assert.equal(options.acceptDownloads,false);return context;}
});
const counts=()=>({chats:chats.length,gifts:gifts.length,received:room.state.received,giftReceived:room.state.giftReceived});
try{
  await room.connect(roomURL);await tick();
  assert.equal(room.state.domRows,0);assert.equal(room.state.chatVisible,false);
  page.socket.receive(chat(11,'送出玫瑰'),gift(22),like(33),chat(11,'重复弹幕'));
  await tick();const native=counts();
  assert.equal(chats[0].userId,'9007199254740999');
  assert.equal(chats[0].secUid,'sec_fixture');assert.equal(chats[0].webcastUid,'webcast_fixture');
  assert.equal(chats[0].roomSession,room.sessionToken());assert.equal(gifts[0].userId,'9007199254740999');
  const receipt=await room.sendReply(chats[0],'同一份答案');assert.equal(receipt.messageId,'500');
  assert.deepEqual(sent,[{userId:'9007199254740999',secUid:'sec_fixture',webcastUid:'webcast_fixture',platformRoomId:undefined,user:'海盐',text:'同一份答案',sourceMessageId:'11'}]);
  await assert.rejects(room.sendReply({...chats[0],roomSession:'stale'},'不要发送'),/已变化/);
  await assert.rejects(room.sendReply({...chats[0],room:'https://live.douyin.com/987'},'不要发送'),/已变化/);
  page.socket.receive(chat(999,'自己的回复回显'));await tick();assert.deepEqual(counts(),native);

  await page.dom({kind:'chat',id:'dom-chat',user:'页面内容',text:'不是平台消息'});
  await page.dom({kind:'gift',id:'dom-gift',user:'页面内容',gift:'玫瑰',count:1});
  await tick();const afterDOM=counts();
  page.socket.receive(chat(11,'重放弹幕'),gift(22),like(34));
  await tick();const afterDuplicates=counts();

  await room.disconnect();
  assert.equal(senderDisposed,1);await assert.rejects(room.sendReply(chats[0],'已断开不要发'),/已变化/);assert.equal(sent.length,1);
  page.socket.receive(chat(44,'断开后的弹幕'),gift(55));
  await page.dom({kind:'chat',id:'late-dom',user:'页面内容',text:'断开后'});
  await tick();
  const afterDisconnect={chats:chats.length,gifts:gifts.length,phase:room.state.phase,closed:context.closed};
  console.log(JSON.stringify({source,emptyDOM:true,native,afterDOM,afterDuplicates,afterDisconnect,
    chats:chats.map(({id,user,text})=>({id,user,text})),gifts:gifts.map(({id,user,gift,count})=>({id,user,gift,count}))}));

  assert.deepEqual(native,{chats:1,gifts:1,received:1,giftReceived:1},'native packets must enter the actual room queues with empty DOM');
  assert.deepEqual(afterDOM,native,'DOM messages cannot enter background queues');
  assert.deepEqual(afterDuplicates,native,'duplicate IDs and likes cannot enter background queues');
  assert.deepEqual(afterDisconnect,{chats:1,gifts:1,phase:'local',closed:true});
  assert.deepEqual(chats.map(({id,user,text,source,room})=>({id,user,text,source,room})),[
    {id:'11',user:'海盐',text:'送出玫瑰',source:'douyin',room:roomURL}
  ]);
  assert.deepEqual(gifts.map(({id,user,gift,count,source,room})=>({id,user,gift,count,source,room})),[
    {id:'22',user:'海盐',gift:'玫瑰',count:3,source:'douyin',room:roomURL}
  ]);
  assert.equal(page.socket.listenerCount('framereceived'),0,'disconnect removes native intake listeners');
  console.log('PASS room-native-intake: actual makeRoom, empty DOM native chat/gift, no DOM intake, dedup, no likes, disconnect, stable reply identity, room-scoped send and self-echo filter; zero network IO');
}finally{await room.disconnect();}
