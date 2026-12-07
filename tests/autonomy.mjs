import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {makeAutonomy} from '../src/live/autonomy.mjs';
import {contentKey,nearRepeat} from '../src/live/content-repeat.mjs';

const root=mkdtempSync(join(tmpdir(),'ds-live-autonomy-'));
let clock=0;
const file=join(root,'settings.json'),show=makeAutonomy({file,now:()=>clock});
const take=(available=true,busy=false)=>show.take({available,busy});
try{
  assert.deepEqual(show.settings(),{enabled:true,intervalSeconds:60,rehearsal:false});
  show.configure({intervalSeconds:25}); // Keep the existing configurable-interval timeline.
  assert.equal(take(false),null);clock=100_000;assert.equal(take(false),null);
  assert.equal(take(),null);clock+=24_999;assert.equal(take(),null);clock++;
  const first=take();assert.equal(first.kind,'program');assert.equal(first.source,'program');assert.equal(first.user,'');
  assert.equal(first.program.step,1);assert.equal(show.state.completed,0);assert.equal(take(),null);
  assert.equal(show.finish({id:'unknown'},{answer:'不可冒领。'}),false);
  first.program.previous.push('调用者不能改内部历史');
  show.finish(first,{cancelled:true});assert.equal(show.state.completed,0);
  clock+=25_000;const retry=take();assert.equal(retry.program.step,1);assert(!retry.program.previous.includes('调用者不能改内部历史'));
  show.finish(retry,{failed:true});assert.equal(show.state.failures,1);assert.equal(show.state.retryAt,clock+30_000);
  clock+=25_000;assert.equal(take(),null);clock+=5_000;
  const recovered=take();assert.equal(recovered.program.step,1);
  assert(show.acceptAnswer('给午饭账本起个清楚的名字，明天就不用猜了。'));
  show.finish(recovered,{answer:'给午饭账本起个清楚的名字，明天就不用猜了。'});
  assert.equal(show.state.completed,1);assert.equal(show.state.step,2);assert.equal(show.state.failures,0);assert.equal(show.state.retryAt,0);
  assert(!show.acceptAnswer('给午饭账本起个清楚的名字，明天就不用猜了！'));
  assert(!show.acceptAnswer('给午饭账本起个清楚的名字，明天就不用猜啦。'));
  assert(show.acceptAnswer('杯垫画一个小鱼尾巴，放稳杯子就可以了。'));
  clock+=25_000;assert.equal(take(true,true),null);
  show.spoken('这场真的有人问起了杯垫。');assert.equal(show.state.nextAt,clock+25_000);
  assert.equal(take(),null);clock+=25_000;
  const second=take();assert.equal(second.program.step,2);assert.equal(second.program.previous.length,2);
  show.finish(second,{answer:'清楚的名字比只写 temp 好找，也不用猜这是谁的午饭。'});
  // Four finished beats move to a new topic; rejected/cancelled jobs never do.
  for(let i=3;i<=4;i++){
    clock+=25_000;const job=take();assert.equal(job.program.step,i);show.finish(job,{answer:`变量起名第 ${i} 段的独立已播内容。`});
  }
  assert.notEqual(show.state.topic,first.text);assert.equal(show.state.step,1);assert.equal(show.state.completed,4);
  // The elapsed off-screen period cannot instantly trigger a new paid request.
  assert.equal(take(false),null);clock+=100_000;assert.equal(take(),null);clock+=25_000;
  const old=take();show.reset();assert.equal(show.finish(old,{answer:'换房后不能播回旧内容。'}),false);assert.equal(show.state.completed,0);
  assert.equal(take(),null);clock+=25_000;
  for(let failure=1;failure<=6;failure++){
    const job=take();assert(job);show.finish(job,{failed:true});
    assert.equal(show.state.retryAt-clock,Math.min(300_000,30_000*2**(failure-1)));
    clock=show.state.retryAt;
  }
  show.configure({enabled:false});assert.equal(take(),null);
  assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),{enabled:false,intervalSeconds:25});
  show.configure({intervalSeconds:10,rehearsal:true});assert.equal(show.settings().rehearsal,true);
  assert(!('rehearsal' in JSON.parse(readFileSync(file,'utf8'))));
  assert.deepEqual(makeAutonomy({file,now:()=>clock}).settings(),{enabled:false,intervalSeconds:10,rehearsal:false});
  for(const invalid of [null,[],{enabled:'true'},{intervalSeconds:9},{intervalSeconds:181},{intervalSeconds:25.5},{rehearsal:1},{unknown:true}])assert.throws(()=>show.configure(invalid));
  show.configure({enabled:true});show.reset();assert.equal(show.settings().rehearsal,false);
  assert.equal(take(),null);clock+=10_000;
  // Long sessions retain bounded spoken memory and choose a new angle on revisit.
  let chapterOne,chapterNine;
  for(let n=0;n<36;n++){
    const job=take();assert(job);
    if(n===0)chapterOne=job;
    if(n===32)chapterNine=job;
    assert(job.program.previous.length<=24);show.finish(job,{answer:`独立测试段落 ${n}：这是已播内容，不代表真实观众。`});clock+=10_000;
  }
  assert.equal(chapterOne.text,chapterNine.text);assert.notEqual(chapterOne.program.brief,chapterNine.program.brief);
  assert.equal(chapterNine.program.episode,2);assert.equal(take().program.previous.length,24);
  assert.equal(contentKey(' ＡＢＣ， １２３！ '),'abc123');assert.notEqual(contentKey('?'),contentKey('!'));
  assert.equal(nearRepeat('喜欢蓝色。','喜欢绿色。'),false);
  assert.equal(nearRepeat('',''),false);
  console.log('PASS：无互动自动排期、四段推进、真实发言重置空闲、取消不推进、重连冷却、失败退避、重复回答过滤、设置与会话隔离。');
}finally{rmSync(root,{recursive:true,force:true});}
