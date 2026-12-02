import assert from 'node:assert/strict';
import { makeGiftRules } from '../src/gift-rules.mjs';
import { wavDuration } from '../src/voice.mjs';

const store=makeGiftRules();
const expected=[
  ['小心心','heart','接住小心心啦！我也比一颗，放进你手心。'],
  ['玫瑰','flower','谢谢你的玫瑰！我把它插在键盘旁，今天的工位开花啦。'],
  ['墨镜','patrol','收到墨镜！嘘，老板巡岗，让我装一会儿认真鱼。']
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
