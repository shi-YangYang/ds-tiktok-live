// Check indexed lookback under a busy room (including older same-nickname
// context), multi-byte JSONL offsets, and the source-only rehearsal prompt.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeLiveContext} from '../src/live/live-context.mjs';
import {replyMessages} from '../src/model/reply-text.mjs';
import {developmentReply} from '../scripts/dev-trial-reply.mjs';

const root=mkdtempSync(join(tmpdir(),'whale-lookback-'));
const ctx=makeLiveContext(root);
try{
  const user='海盐🐳',inputs=[],range=Array.from({length:12},(_,i)=>i+1);
  const put=(id,name,content)=>ctx.incoming({type:'chat',id:('c'+id),username:name,content});
  for(const n of range){
    inputs.push(put(n,n<=4?user:'贝壳'+n,'弹幕「'+n+'」\n"🐟"'));
    ctx.spoken(inputs.at(-1),'答复：'+n);
  }
  const current=put(13,user,'我刚才说了什么？');
  // A waiting viewer is later than the target; the later gift actually played first.
  const waiting=put(14,'稍后的人','不要进入本轮');
  const gift=ctx.incoming({type:'gift',id:'g',username:'贝壳',content:'送出「玫瑰」 ×2',gift:'玫瑰',count:2});
  ctx.spoken(gift,'谢谢你的花。');
  const c=ctx.forReply(current), ids=c.history.filter(e=>e.type!=='reply').map(e=>e.id);
  assert.deepEqual(ids,[...inputs.slice(1,4),...inputs.slice(-5),gift]);
  assert(!c.history.some(e=>e.id===waiting||e.id===current));
  assert.equal(c.history.at(-1).replyTo,gift);
  assert.equal(c.history[0].content,'弹幕「2」\n"🐟"');
  assert.equal(c.current.username,user);
  const messages=replyMessages(c),system=messages[0],body=messages.at(-1);
  assert.equal(system.role,'system');assert(system.content.includes('傲娇'));assert(!system.content.includes(user));
  const {expressionReminder,replyEvidence,...bodyContext}=JSON.parse(body.content);
  assert.deepEqual(replyEvidence,{currentType:'chat',gifts:[{id:gift,username:'贝壳',gift:'玫瑰',count:2}]});
  assert.equal(body.role,'user');assert.deepEqual(bodyContext,c);
  assert.deepEqual(expressionReminder.recentPhrasingToAvoid,c.history.filter(e=>e.type==='reply').slice(-4).map(e=>e.content));
  assert(!JSON.stringify(messages.slice(0,-1)).includes(user),'Viewer data belongs only in the real context, never the persona or fictional examples');
  assert(developmentReply({user,text:c.current.content},c).includes('弹幕「4」'));
  assert(developmentReply({user,text:'刚刚是谁送的玫瑰？'},c).includes('贝壳送的玫瑰'));
  const dir=join(root,'live-context',readdirSync(join(root,'live-context'))[0]);
  const lines=readFileSync(join(dir,'events.jsonl'),'utf8').trimEnd().split('\n').map(s=>JSON.parse(s));
  assert.equal(lines.length,28);assert.equal(lines[0].username,user);assert.equal(lines[1].replyTo,lines[0].id);
  const program={id:'program-1',text:'海底找虫记',program:{topic:'海底找虫记',step:1}};
  const preparation=ctx.forProgram(program,['刚才那句']);
  assert.equal(preparation.current.type,'program');
  assert.deepEqual(preparation.recent,['刚才那句']);
  assert.equal(readFileSync(join(dir,'events.jsonl'),'utf8').trimEnd().split('\n').length,28,'Preparing content must not write a fake viewer');
  ctx.programSpoken(program,'虚构工位里的小闹钟今天迟到了一分钟。');
  const next=ctx.forProgram({...program,id:'program-2'});
  assert(next.history.some(e=>e.type==='program'&&e.username==='大肥鱼'));
  assert(next.history.some(e=>e.type==='reply'&&e.content.includes('小闹钟')));
  const programMessages=replyMessages(preparation);
  assert(programMessages[0].content.includes('不是回答观众'));
  assert.deepEqual(programMessages.map(m=>m.role),['system','user'],'Autonomous programs must not inherit viewer-dialogue examples');
  assert.deepEqual(JSON.parse(programMessages.at(-1).content),preparation);
  console.log('PASS: autonomous preparation is not persisted; completed host speech has an explicit program type.');
  console.log('PASS: bounded room + nickname lookup, JSONL byte offsets, gift overtaking, attributed replies and tsundere rehearsal.');
}finally{ctx.close();rmSync(root,{force:true,recursive:true});}
