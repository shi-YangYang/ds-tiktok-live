import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, readFileSync, realpathSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { bundledWindows as bundled } from './desktop-setup.mjs';
export function wavDuration(buf) {
  if (buf.toString('ascii',0,4) !== 'RIFF' || buf.toString('ascii',8,12) !== 'WAVE') throw Error('播音文件格式错误');
  let rate = 0, bytes = 0;
  for (let p=12; p+8<=buf.length;) {
    const len=buf.readUInt32LE(p+4), type=buf.toString('ascii',p,p+4);
    if (type==='fmt ') rate=buf.readUInt32LE(p+16);
    if (type==='data') bytes=Math.min(len,buf.length-p-8);
    p+=8+len+(len&1);
  }
  if (!rate || bytes < rate*0.12) throw Error('没有生成语音');
  return Math.ceil(bytes * 1000 / rate);
}
const N10='d6f6365b66bc14f26def0f281beb2bd1db6392b76150b990603d04e34e364356';
const C3='69f43bd545131c30e98947fb360ea8b4dc9916d8e83dded7757c7ea4f5a24970';
function validated(v){return v?.style==='gentle'&&v.candidate==='C3'&&v.referenceSha256===N10&&v.checkpointSha256===C3&&v.sampleRate===24000;}
const voiceEnv=runtime=>join(runtime,bundled?'feiyu-desktop-env':'feiyu-env');
const voicePython=runtime=>join(voiceEnv(runtime),process.platform==='win32'?'Scripts/python.exe':'bin/python');
export function voiceEnvReady(base,runtime){
  if(!existsSync(voicePython(runtime)))return false;
  if(!bundled)return true;
  try{
    const home=realpathSync.native(join(base,'python')),stamp=JSON.parse(readFileSync(join(voiceEnv(runtime),'.whale-python.json'),'utf8'));
    const revision=readFileSync(join(home,'runtime-id.txt'),'ascii').trim();
    return existsSync(join(home,'python.exe'))&&/^[0-9a-f]{64}$/.test(revision)&&stamp.home.toLowerCase()===home.toLowerCase()&&stamp.revision===revision;
  }catch{return false;}
}
export function makeGentleVoice(base,runtime,changed){
  let child,boot,phase='idle',problem='',meta=null;const jobs=new Map();
  function warm(){
    if(child&&phase==='ready')return Promise.resolve(meta);if(boot)return boot;
    if(bundled&&!voiceEnvReady(base,runtime)){
      phase='error';problem='语音模型未安装。';changed();return Promise.reject(Error(problem));
    }
    phase='loading';problem='';changed();
    const proc=spawn(voicePython(runtime),['-u',join(base,'scripts/gentle_worker.py')],{
      cwd:base,env:{...process.env,...(bundled?{PYTHONHOME:'',PYTHONPATH:'',PYTHONNOUSERSITE:'1',PYTHONDONTWRITEBYTECODE:'1'}:{}),FISH_RUNTIME:runtime,PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8'},windowsHide:true,stdio:['pipe','pipe','pipe']});
    child=proc;const log=createWriteStream(join(runtime,'gentle-worker.log'),{flags:'a'});proc.stderr.pipe(log);proc.stdin.on('error',()=>{});
    const promise=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{die('C3 启动超时');proc.kill('SIGKILL');},240000);
      function die(message){
        if(child!==proc)return;child=null;boot=null;phase='error';meta=null;problem=message;clearTimeout(timer);
        for(const x of jobs.values())x.reject(Error(message));jobs.clear();reject(Error(message));changed();
      }
      proc.once('error',e=>die(e.code==='ENOENT'?(bundled?'语音模型未安装。':'请按 README 安装温柔声库。'):e.message));
      proc.once('exit',(code,sig)=>{die('C3 进程退出：'+(sig||code));});
      const lines=createInterface({input:proc.stdout});
      lines.on('line',line=>{
        if(!line.startsWith('WHALE '))return;let o;try{o=JSON.parse(line.slice(6));}catch{return;}
        if(o.event==='fatal'){die(o.error);return;}
        if(o.event==='ready'){
          if(!validated(o.voice)){die('实际载入的声线不是 Gentle C3 / N10');proc.kill();return;}
          // CosyVoice can log a viewer's text in a short-utterance warning.
          // Keep startup diagnostics, never append live speech to a persistent log.
          proc.stderr.unpipe(log);proc.stderr.resume();log.end();
          clearTimeout(timer);phase='ready';meta=o.voice;problem='';resolve(meta);changed();return;
        }
        const pending=jobs.get(o.id);if(!pending)return;jobs.delete(o.id);
        if(o.event==='audio'&&validated(o.voice))pending.resolve(o);else pending.reject(Error(o.error||'声线与 C3 不匹配'));
      });
    });boot=promise;return promise;
  }
  async function speak(text){
    await warm();const id=randomUUID(),dest=join(runtime,'gentle-audio',id+'.wav');
    let timer;try{
      const r=await new Promise((resolve,reject)=>{
        jobs.set(id,{resolve,reject});timer=setTimeout(()=>{jobs.delete(id);child?.kill('SIGKILL');reject(Error('C3 合成超时'));},150000);
        child.stdin.write(JSON.stringify({id,text})+'\n',e=>{if(e){jobs.delete(id);reject(e);}});
      });
      const buffer=await readFile(dest);return {buffer,duration:wavDuration(buffer),voice:r.voice,computeMs:r.computeMs};
    }finally{clearTimeout(timer);await rm(dest,{force:true});}
  }
  return {warm,speak,close:()=>child?.kill('SIGTERM'),get state(){return {label:'大肥鱼 · 温柔 C3',phase,problem,voice:meta};}};
}
