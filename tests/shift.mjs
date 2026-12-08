import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeShift} from '../src/live/shift.mjs';
const dir=mkdtempSync(join(tmpdir(),'desk-clock-')), file=join(dir,'shift.json');
try {
 let now=new Date(2026,11,1,17).getTime(), engine=makeShift(file,()=>now);
 const read=run=>engine.update(run),tick=(seconds,run)=>{let v;for(let i=0;i<seconds;i++){now+=1000;v=read(run);assert.deepEqual(v,read(run));}return v;};
 read(false);assert.equal(tick(60,false).focusSeconds,0);
 read(true);let s=tick(15,true);assert.deepEqual([s.mode,s.focusSeconds,s.breakCount,s.remainingSeconds],['focus',15,0,1]);
 read(false);tick(7,false);s=read(true);assert.equal(s.focusSeconds,15);
 s=tick(1,true);assert.deepEqual([s.mode,s.breakCount,s.earned,s.remainingSeconds],['break',1,16,9]);
 s=tick(5,true);read(false);engine.save();const snapshot=read(false);now+=3600000;
 engine=makeShift(file,()=>now);assert.deepEqual(read(false),snapshot);
 read(true);assert.equal(tick(4,true).mode,'focus');assert.equal(tick(2,true).focusSeconds,18);
 now=new Date(2026,11,1,23,59,59,500).getTime();read(true);
 now+=1500;s=read(true);assert.deepEqual([s.date,s.focusSeconds,s.breakCount,s.mode,s.earned],['2026-12-02',1,0,'focus',1]);
 console.log('PASS: first break at 16s lasts 9s; second subscriber does not double count; chat/idle pause; same-day restore excludes offline time; local midnight resets.');
}finally{rmSync(dir,{recursive:true,force:true});}
