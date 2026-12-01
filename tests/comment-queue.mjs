import assert from 'node:assert/strict';
import {makeCommentQueue} from '../src/comment-queue.mjs';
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
