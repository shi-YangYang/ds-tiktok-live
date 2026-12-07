// Inventory only the packaged manifest and known engine entry points. A size
// match means “file present”, not checksum verification or a running voice.
import {stat,lstat,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {voiceEnvReady} from '../voice/voice.mjs';

async function inspect(file,bytes){
  try{
    const s=await stat(file);
    if(!s.isFile())return 'invalid';
    return bytes===undefined||s.size===bytes?'present':'incomplete';
  }catch(e){return ['ENOENT','ENOTDIR'].includes(e.code)?'missing':'unreadable';}
}
const chunk=32<<20; // same on-disk chunk layout as gentle_assets.py
async function partialBytes(path,total){
  let entries;try{entries=await readdir(path,{withFileTypes:true});}catch{return 0;}
  const chunks=new Map();
  await Promise.all(entries.map(async e=>{
    const m=/^(0|[1-9]\d*)(?:\.tmp)?$/.exec(e.name);
    if(!m||!e.isFile())return;
    const index=Number(m[1]),cap=Math.min(chunk,total-index*chunk);if(cap<=0)return;
    const s=await stat(join(path,e.name)).catch(()=>null);
    if(s)chunks.set(index,Math.max(chunks.get(index)||0,Math.min(cap,s.size)));
  }));
  return [...chunks.values()].reduce((a,b)=>a+b,0);
}
export async function resourceInventory({base,runtime,weights,actorFiles,browserPath,desktop,bundled,installMode,installing}){
  const directory=join(runtime,'feiyu-gentle'), rows=await Promise.all(weights.map(async([file,{bytes}])=>{
    const status=await inspect(join(directory,file),bytes);
    const received=status==='present'?bytes:installing?await partialBytes(join(directory,'.parts',file),bytes):0;
    return {file,status,bytes,received};
  }));
  const environment=bundled?'feiyu-desktop-env':'feiyu-env';
  const parts=[
    {key:'environment',label:'播音运行环境',file:environment,ok:voiceEnvReady(base,runtime)},
    ...await Promise.all([
      ['engine','语音引擎','feiyu-engine/CosyVoice/cosyvoice/cli/cosyvoice.py'],
      ['matcha','语音引擎组件','feiyu-engine/CosyVoice/third_party/Matcha-TTS/matcha/models/components/flow_matching.py'],
    ].map(async([key,label,file])=>({key,label,file,ok:await inspect(join(runtime,file))==='present'})))
  ];
  const issues=rows.filter(r=>r.status!=='present').map(({file,status})=>({file,status}));
  const voicePack={total:rows.length,present:rows.length-issues.length,bytes:rows.reduce((a,r)=>a+r.bytes,0),
    received:rows.reduce((a,r)=>a+r.received,0),issues,parts};
  const actor=(await Promise.all(actorFiles.map(f=>inspect(f)))).every(s=>s==='present');
  const isLog=file=>lstat(join(runtime,file)).then(s=>s.isFile(),()=>false);
  const [install,load]=await Promise.all(['voice-install.log','gentle-worker.log'].map(isLog));
  return {desktop,runtime,installMode,actor,browser:!!browserPath&&await inspect(browserPath)==='present',
    voiceInstalled:!issues.length&&parts.every(p=>p.ok),voicePack,logs:{install,load}};
}
