// No browser/account/network: answer readiness releases the queue at the current clock tick.
import assert from 'node:assert/strict';
import {makeCommentReplies} from '../src/live/comment-replies.mjs';
const tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function fixture({send,maxPending}={}){
  let clock=0,nextTimer=0,changes=0;
  const room={room:'https://live.douyin.com/123',roomSession:'7',connected:true},timers=new Map(),calls=[];
  const q=makeCommentReplies({send:async(target,text,options)=>{calls.push({target,text,at:clock});return send?send(target,text,options):{phase:'sent',messageId:'901'};},
    current:()=>({...room}),now:()=>clock,changed:()=>changes++,maxPending,
    schedule:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,at:clock+ms});return id;},cancel:id=>timers.delete(id)});
  const input=(id,extra={})=>({source:'douyin',kind:'chat',id,user:'观众',userId:'456',secUid:'sec_456',webcastUid:'opaque_456',platformRoomId:'777',room:room.room,roomSession:room.roomSession,...extra});
  const advance=async ms=>{clock+=ms;for(let n=0;n<20;n++){
    const due=[...timers].filter(([,t])=>t.at<=clock);if(!due.length)break;
    for(const [id,t] of due){timers.delete(id);t.fn();}await tick();
  }await tick();};
  const answer=(id,extra={},ticket=q.claim(input(id,extra)))=>{const text='已经生成的同一份答案';q.answerReady(ticket,text);return {ticket,text};};
  return {q,room,calls,input,answer,advance,get changes(){return changes;}};
}
{
  const f=fixture();assert.equal(f.q.state.enabled,false);assert.equal(f.q.claim(f.input('off')),null);
  f.room.connected=false;assert.throws(()=>f.q.configure({enabled:true}),/连接直播间/);f.room.connected=true;
  assert.throws(()=>f.q.configure({enabled:'true'}),/请选择/);
  f.q.configure({enabled:true});assert.equal(f.q.claim(f.input('trial',{source:'trial'})),null);assert.equal(f.q.claim(f.input('program',{kind:'program'})),null);
  const {ticket,text}=f.answer('one');await tick();
  assert.equal(f.calls.length,1,'generated text must send without audio synthesis or playback callbacks');
  assert.equal(f.calls[0].at,0,'no clock advance or audio-duration wait is required');assert.equal(f.calls[0].text,text);
  assert.equal(f.calls[0].target.webcastUid,'opaque_456');assert.equal(f.calls[0].target.platformRoomId,'777');assert.equal(f.q.state.sent,1);
  f.q.answerReady(ticket,text);assert.equal(f.q.claim(f.input('one')),null);await tick();assert.equal(f.calls.length,1);
  assert.equal(typeof f.q.attach,'undefined');assert.equal(typeof f.q.playback,'undefined');
  f.q.close();console.log('PASS: generated text sends immediately at the same clock tick, without synthesis/playback ACK; default off, live-only authorization and one-answer dedup remain.');
}
{
  const f=fixture();const before=f.q.claim(f.input('before'));f.q.configure({enabled:true});f.answer('before',{},before);await tick();assert.equal(f.calls.length,0);
  const old=f.q.claim(f.input('cycle'));f.q.configure({enabled:false});f.q.configure({enabled:true});f.answer('cycle',{},old);await tick();assert.equal(f.calls.length,0);
  const expired=f.q.claim(f.input('expired'));await f.advance(90001);f.answer('expired',{},expired);await tick();assert.equal(f.calls.length,0);
  const empty=f.q.claim(f.input('empty'));f.q.answerReady(empty,'   ');await tick();assert.equal(f.calls.length,0);
  f.q.close();console.log('PASS: enabling later, old tickets after off/on, expired authorizations and empty answers cannot send.');
}
{
  const hold=defer();let first=true;
  const f=fixture({send:()=>{if(first){first=false;return hold.promise;}return {phase:'sent',messageId:'902'};}});
  f.q.configure({enabled:true});const a=f.answer('a');f.q.answerReady(a.ticket,a.text);await tick();f.answer('b');await tick();
  assert.equal(f.calls.length,1,'only one public request may be in flight');assert.equal(f.q.state.pending,1);
  hold.resolve({phase:'sent',messageId:'901'});await tick();await f.advance(2999);assert.equal(f.calls.length,1);
  await f.advance(1);assert.equal(f.calls.length,2);assert(f.calls[1].at-f.calls[0].at>=3000);
  f.q.close();console.log('PASS: immediate queue release preserves serial requests, repeated-ticket protection and a three-second send interval.');
}
{
  const f=fixture({send:async()=>({phase:'unknown'})});f.q.configure({enabled:true});f.answer('unknown');await tick();
  assert.equal(f.q.state.enabled,false);assert.equal(f.q.state.phase,'unknown');assert.equal(f.q.state.failed,1);
  await f.advance(60000);assert.equal(f.calls.length,1);f.q.configure({enabled:true});assert.equal(f.q.claim(f.input('unknown')),null);f.q.close();
  const g=fixture({send:async()=>{throw Object.assign(Error('raw cookie must not escape'),{code:'VERIFICATION_REQUIRED'});}});
  g.q.configure({enabled:true});g.answer('blocked');await tick();
  assert.equal(g.q.state.enabled,false);assert.equal(g.q.state.phase,'error');assert.match(g.q.state.detail,/验证/);assert(!JSON.stringify(g.q.state).includes('cookie'));
  g.q.close();console.log('PASS: unknown delivery and platform refusal stop automatic sending, redact errors and never retry the original message.');
}
{
  const hold=defer(),f=fixture({send:()=>hold.promise});f.q.configure({enabled:true});f.answer('in-flight');await tick();f.answer('old-room');await tick();
  f.room.roomSession='8';f.q.syncRoom();assert.equal(f.q.state.enabled,false);assert.equal(f.q.state.pending,0);
  hold.resolve({phase:'sent',messageId:'999'});await tick();await f.advance(6000);assert.equal(f.calls.length,1);assert.equal(f.q.state.sent,0);
  f.q.configure({enabled:true});const old=f.q.claim(f.input('new-session'));f.q.reset();f.answer('new-session',{},old);await tick();assert.equal(f.calls.length,1);
  f.q.close();console.log('PASS: reconnect/reset revoke unsent answers and old tickets; late HTTP completion cannot revive them.');
}
{
  const f=fixture();f.q.configure({enabled:true});f.answer('missing-user',{userId:undefined});await tick();
  assert.equal(f.calls.length,0);assert.equal(f.q.state.phase,'error');assert.match(f.q.state.detail,/用户标识/);f.q.close();
  console.log('PASS: missing stable user identity never becomes a plain-text @ send.');
}
{
  const hold=defer(),f=fixture({maxPending:1,send:()=>hold.promise});f.q.configure({enabled:true});
  for(const id of ['busy','queued','overflow']){f.answer(id);await tick();}
  assert.equal(f.calls.length,1);assert.equal(f.q.state.enabled,false);assert.equal(f.q.state.phase,'error');assert.equal(f.q.state.pending,0);
  hold.resolve({phase:'sent',messageId:'901'});await tick();f.q.close();console.log('PASS: a full public-send queue stops safely rather than accumulating or claiming continued sending.');
}
{
  const preparation=defer();let signal,requests=0;
  const f=fixture({send:async(q,text,options)=>{signal=options.signal;await preparation.promise;if(signal.aborted)return {phase:'unknown'};requests++;return {phase:'sent',messageId:'901'};}});
  f.q.configure({enabled:true});f.answer('preparing-request');await tick();
  assert(signal&&!signal.aborted);f.q.configure({enabled:false});assert(signal.aborted,'disable must abort transport preparation, not only ignore its result');
  preparation.resolve();await tick();assert.equal(requests,0);assert.equal(f.q.state.enabled,false);assert.equal(f.q.state.sent,0);f.q.close();
  console.log('PASS: disabling during transport preparation aborts its signal before any public HTTP request.');
}
