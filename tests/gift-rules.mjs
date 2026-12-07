import assert from 'node:assert/strict';
import { makeGiftRules } from '../src/live/gift-rules.mjs';
import { wavDuration } from '../src/voice/voice.mjs';

const store=makeGiftRules();
const expected=[
  ['小心心','heart','接住小心心啦！本鱼也比一颗，放进你手心。'],
  ['玫瑰','flower','玫瑰放在键盘旁，本鱼今天的工位也开花啦。'],
  ['墨镜','patrol','嘘，老板巡岗！本鱼戴上墨镜，装一会儿认真鱼。']
];
assert.deepEqual(store.list(),expected.map(([gift,action,line])=>({gift,action,line})));
assert.equal(store.match('小玫瑰'),null);
await assert.rejects(store.audioFor('小玫瑰'),/没有对应的礼物录音/);
for(const [gift,action,line] of expected){
  assert.deepEqual(store.match(gift),{gift,action,line});
  const {buffer,duration,voice,computeMs}=await store.audioFor(gift);
  assert.equal(duration,wavDuration(buffer));assert(duration>1000);
  assert.equal(voice.style,'gentle');assert.equal(voice.candidate,'C3');
  assert.equal(voice.reference,'gentle_N10.wav');assert.equal(voice.sampleRate,24000);
  assert.equal(computeMs,0);
}
console.log('PASS：三种礼物精确匹配固定台词及温柔 C3 / N10 录音，播放无需合成。');
