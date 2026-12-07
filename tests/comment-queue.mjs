import assert from 'node:assert/strict';
import {makeCommentQueue} from '../src/live/comment-queue.mjs';
let clock=0;
const queue=makeCommentQueue(()=>clock);
const comment=id=>({source:'trial',room:'local',id:String(id),user:'小海星',text:'问题'+id});
for(let i=1;i<=3;i++)assert(queue.add(comment(i)));
assert.equal(queue.take().id,'1');
assert.deepEqual(queue.waiting(),[2,3].map(i=>({id:String(i),user:'小海星',text:'问题'+i})));
assert.equal(queue.add(comment(1)),false); // already being answered
assert.equal(queue.add(comment(3)),false); // still waiting
assert.equal(queue.take().id,'2');assert.equal(queue.waiting()[0].id,'3');
clock=90_000;assert.equal(queue.waiting().length,1);
clock++;assert.equal(queue.waiting().length,0);assert.equal(queue.take(),undefined);
assert.equal(queue.skipped,1); // a second snapshot must not count the same expiry again
for(let i=4;i<=24;i++)assert(queue.add(comment(i)));
assert.equal(queue.waiting().length,20);assert.equal(queue.take().id,'5');assert.equal(queue.skipped,2);
queue.clear();assert.deepEqual(queue.waiting(),[]);assert.equal(queue.accepted,24);
console.log('PASS：FIFO 接单与补位、等待/已接单去重、90 秒过期、20 条容量和清空。');

// A new platform ID does not make the same question new content.
clock=200_000;queue.clear();
const ask=(id,text,room='r1')=>({source:'douyin',room,id,user:'海盐',text});
assert(queue.add(ask('a','今天 在忙 什么？')));
assert(!queue.add(ask('b','今天在忙什么！')));assert.equal(queue.repeated,1);
assert(!queue.add(ask('b','今天在忙什么！')));assert.equal(queue.repeated,1); // same ID delivered again
assert(queue.add(ask('c','今天在忙什么？','r2'))); // separate room
assert(queue.add(ask('d','今天吃什么？'))); // distinct question
assert(queue.add(ask('e',' ＡＢＣ，１２３！')));assert(!queue.add(ask('f','abc123')));
assert(queue.add(ask('g','?')));assert(queue.add(ask('h','!')));
clock+=60_000;assert(queue.add(ask('i','今天在忙什么？')));
clock+=90_001;assert.equal(queue.waiting().length,0);assert(queue.add(ask('j','今天在忙什么？')));
queue.clear();assert(queue.add(ask('k','今天在忙什么？')));
console.log('PASS：60 秒内新 ID 同内容去重、标点与全半角归一、房间隔离、不同问题保留、标点表情不误杀、过期与换房恢复。');
