import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {resourceInventory} from '../src/desktop/resources.mjs';
const runtime=await mkdtemp(join(tmpdir(),'fish-resource-catalog-'));
const add=async(file,bytes=0)=>{const p=join(runtime,file);await mkdir(dirname(p),{recursive:true});await writeFile(p,Buffer.alloc(bytes));};
const scan=installing=>resourceInventory({base:runtime,runtime,weights:[['a.bin',{bytes:10}],['b.bin',{bytes:11}],['c.bin',{bytes:12}]],
  actorFiles:[join(runtime,'seat.png')],browserPath:join(runtime,'browser'),installMode:'source',installing,desktop:false,bundled:false});
try{
  await add('feiyu-gentle/a.bin',10);await add('feiyu-gentle/b.bin',5);
  await add('feiyu-gentle/.parts/c.bin/0.tmp',3);
  await add('feiyu-gentle/.parts/c.bin/0',1);await add('feiyu-gentle/.parts/c.bin/9',22); // same segment and out-of-range fragments are not counted twice
  const partial=await scan(true);
  assert.deepEqual(partial.logs,{install:false,load:false});
  await add('voice-install.log',1);await mkdir(join(runtime,'gentle-worker.log'));
  assert.deepEqual((await scan(false)).logs,{install:true,load:false});
  assert.deepEqual(partial.voicePack.issues,[{file:'b.bin',status:'incomplete'},{file:'c.bin',status:'missing'}]);
  assert.equal(partial.voicePack.present,1);assert.equal(partial.voicePack.received,13);assert(!partial.voiceInstalled&&!partial.actor&&!partial.browser);
  for(const [f,n] of [['b.bin',11],['c.bin',12]])await add('feiyu-gentle/'+f,n);
  assert(!(await scan(false)).voiceInstalled); // all 3 files, but no inference environment
  for(const f of [process.platform==='win32'?'feiyu-env/Scripts/python.exe':'feiyu-env/bin/python','feiyu-engine/CosyVoice/cosyvoice/cli/cosyvoice.py',
    'feiyu-engine/CosyVoice/third_party/Matcha-TTS/matcha/models/components/flow_matching.py','seat.png','browser'])await add(f);
  const complete=await scan(false);
  assert(complete.voiceInstalled&&complete.actor&&complete.browser);assert.equal(complete.voicePack.received,33);assert.equal(complete.voicePack.issues.length,0);
  console.log('PASS: manifest files and runtime components are distinct; partial download bytes are measured, bounded and not double counted.');
}finally{await rm(runtime,{recursive:true,force:true});}
