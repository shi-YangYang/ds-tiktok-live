import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeDeskStory} from '../src/live/desk-story.mjs';

const dir=mkdtempSync(join(tmpdir(),'desk-story-'));
function fixture(name,random=()=>0){
  let now=new Date(2026,11,4,10).getTime(),engine=makeDeskStory(join(dir,name+'.json'),()=>now,random);
  let mode='focus',running=false;
  const read=()=>engine.update({running,shift:{mode,paused:!running}});
  return {
    file:join(dir,name+'.json'),read,
    run(value=true){running=value;return read();},
    mode(value){mode=value;return read();},
    tick(seconds){let value=read();for(let i=0;i<seconds;i++){now+=1000;value=read();assert.deepEqual(read(),value,'Multiple clients must not advance the same instant twice');}return value;},
    jump(ms){now+=ms;return read();},
    at(value){now=value;return read();},
    save(){engine.save();},
    restore(){engine=makeDeskStory(join(dir,name+'.json'),()=>now,random);return read();}
  };
}
try{
  const f=fixture('task');
  assert.equal(f.tick(60).task.progress,0,'No open stage means no progress');
  f.run();let s=f.tick(44);
  assert.equal(s.task.step,0);assert.equal(s.task.remainingSeconds,1);
  const faulty=s.task.monitor.lines.join('\n');
  s=f.tick(1);assert.equal(s.task.step,1);assert.equal(s.task.remainingSeconds,45);
  assert.notEqual(s.task.monitor.lines.join('\n'),faulty,'The monitor program changes with the task');
  f.run(false);const paused=f.read();f.tick(50);assert.deepEqual(f.read(),paused,'Reply/closed-stage pause is exact');
  f.run();s=f.tick(45);assert.equal(s.task.step,2);
  s=f.tick(45);assert.equal(s.task.phase,'celebrate');assert.equal(s.task.completed,1);
  assert.equal(s.task.monitor.status,'演示验证通过');assert(s.task.monitor.output.includes('白米饭'));
  s=f.tick(8);assert.equal(s.task.id,'nap');assert.equal(s.task.progress,0);
  s=f.tick(143);assert.equal(s.task.id,'parcel');assert.equal(s.task.completed,2);
  s=f.tick(143);assert.equal(s.task.phase,'done');assert.equal(s.task.completed,3);assert.equal(s.task.remainingSeconds,0);
  assert(s.task.monitor.output.includes('A01'));
  const done=s;assert.deepEqual(f.tick(100).task,done.task,'All-done is retained, not another fake task');
  s.task.monitor.lines.push('must not leak');assert(!f.read().task.monitor.lines.includes('must not leak'));
  console.log('PASS: tasks progress through three visible program stages, celebrate, advance through all three tasks, and retain final results.');

  for(const [name,roll,outcome,wait] of [['safe',0,'safe',60],['caught',1,'caught',100]]){
    const p=fixture(name,()=>roll);p.run();p.tick(24);
    assert.equal(p.mode('break').patrol.phase,'idle');
    let v=p.tick(1);assert.equal(v.patrol.phase,'warning');assert.equal(v.patrol.outcome,'');
    const progress=v.task.progress;
    p.mode('focus');v=p.tick(4);assert.equal(v.patrol.phase,'cover');
    p.run(false);const hold=p.read();p.tick(40);assert.deepEqual(p.read(),hold);
    p.run();v=p.tick(5);assert.equal(v.patrol.phase,'inspection');assert.equal(v.patrol.outcome,'');
    v=p.tick(4);assert.equal(v.patrol.phase,'result');assert.equal(v.patrol.outcome,outcome);
    v=p.tick(6);assert.equal(v.patrol.phase,'idle');assert.equal(v.patrol.remainingSeconds,wait);
    assert.equal(v.task.progress,progress,'Patrol must not silently finish tasks');
    assert.equal(v.patrol.id,1);
    p.mode('break');v=p.tick(wait);assert.equal(v.patrol.phase,'warning');assert.equal(v.patrol.id,2);
  }
  console.log('PASS: warning -> cover -> inspection -> safe/caught result; pause, cooldown, and task exclusion share one clock.');

  const p=fixture('persist');p.run();p.tick(25);p.mode('break');p.tick(2);p.run(false);p.save();
  const saved=p.read();p.jump(3600000);assert.deepEqual(p.restore(),saved,'Same-day reopen excludes offline time');
  p.run();let prior=p.read();assert.deepEqual(p.jump(60000).task,prior.task,'Long suspension is not work');
  assert.deepEqual(p.jump(-60000).patrol,prior.patrol,'Backward wall clock is not patrol progress');
  p.run(false);const nextDay=new Date(2026,11,5,0,0,0).getTime();
  let reset=p.at(nextDay);assert.equal(reset.date,'2026-12-05');assert.equal(reset.task.id,'meal');assert.equal(reset.task.progress,0);assert.equal(reset.patrol.id,0);
  p.save();assert.equal(JSON.parse(readFileSync(p.file,'utf8')).day,'2026-12-05');
  const bad=JSON.parse(readFileSync(p.file,'utf8'));bad.patrolPhase='unknown';bad.stepMs=-100;
  writeFileSync(p.file,JSON.stringify(bad));reset=p.restore();assert.equal(reset.task.progress,0);assert.equal(reset.patrol.phase,'idle');
  writeFileSync(p.file,'{corrupt');assert.doesNotThrow(()=>p.restore());
  console.log('PASS: same-day save/restore, no suspension catch-up, local-day reset, and invalid/corrupt-save recovery.');
}finally{rmSync(dir,{recursive:true,force:true});}
