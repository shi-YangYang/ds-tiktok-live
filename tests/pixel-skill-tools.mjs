import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cp, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('installed pixel Skill imports timed text and validates a cut without a repository or media engine', async t=>{
  const root=await mkdtemp(join(tmpdir(),'pixel-skill-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const skill=join(root,'installed skill'),cwd=join(root,'empty project'),cli=join(skill,'scripts','mv.mjs');
  await cp(new URL('../.agents/skills/pixel-music-video/',import.meta.url),skill,{recursive:true});
  await mkdir(cwd);
  const run=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd,encoding:'utf8'});
  const files=(name,data)=>writeFile(join(cwd,name),data);
  const expected=[{start:0.5,end:1.5,text:'灯从左侧入画\n停。'}];
  await files('字幕样本.txt','\uFEFFWEBVTT\r\n\r\n开场\r\n00:00.500 --> 00:01.500\r\n灯从左侧入画\r\n停。\r\n');
  const imported=run('caption_import','字幕样本.txt');
  assert.equal(imported.status,0,imported.stderr);
  const {format,captions}=JSON.parse(imported.stdout);
  assert.equal(format,'vtt');
  assert.deepEqual(captions,expected);
  await files('raw.txt','只有文字，没有时间码');
  const untimed=run('caption_import','raw.txt');
  assert.equal(untimed.status,1);
  assert.match(untimed.stderr,/时间码/);

  const timeline={duration:3,sourceIn:8,sourceOut:11,shots:[{start:0,end:1.5,contacts:[0.5]},{start:1.5,end:3}],captions};
  await files('cut.json',JSON.stringify(timeline));
  const valid=run('timeline_validate','cut.json');
  assert.equal(valid.status,0,valid.stderr);
  assert.deepEqual(JSON.parse(valid.stdout),{ok:true,issues:[]});
  timeline.sourceOut=12;
  timeline.shots[0].contacts=[1.5]; // This frame belongs to the next shot.
  timeline.shots[1].start=1.8;
  await files('bad.json',JSON.stringify(timeline));
  const invalid=run('timeline_validate','bad.json');
  assert.equal(invalid.status,1);
  const errors=JSON.parse(invalid.stdout);
  assert.equal(errors.ok,false);
  const detail=errors.issues.join('\n');
  for(const path of ['sourceOut','shots[0].contacts[0]','shots[1].start'])assert.ok(detail.includes(path),detail);
});
