import { spawn, execFile } from 'node:child_process';
import { voiceSession } from './voice-session.mjs';
import { createWriteStream, existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { bundledDesktop as bundled } from '../desktop/desktop-setup.mjs';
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
    const sameHome=process.platform==='win32'?stamp.home.toLowerCase()===home.toLowerCase():stamp.home===home;
    return existsSync(join(home,process.platform==='win32'?'python.exe':'bin/python3'))&&/^[0-9a-f]{64}$/.test(revision)&&sameHome&&stamp.revision===revision;
  }catch{return false;}
}
const failure=(message,deviceFailure=false)=>Object.assign(Error(message),{deviceFailure});
const options=(base,runtime,forced=false)=>({cwd:base,windowsHide:true,
  env:{...process.env,...(bundled?{PYTHONHOME:'',PYTHONPATH:'',PYTHONNOUSERSITE:'1',PYTHONDONTWRITEBYTECODE:'1'}:{}),
    FISH_VOICE_DEVICE:forced?'cpu':'auto',FISH_RUNTIME:runtime,PYTHONUTF8:'1',PYTHONIOENCODING:'utf-8'}});
function startWorker(base,runtime,forced,lost){
  if(bundled&&!voiceEnvReady(base,runtime))throw Error('语音模型未安装。');
  const p=spawn(voicePython(runtime),['-u',join(base,'scripts/gentle_worker.py')],{...options(base,runtime,forced),stdio:['pipe','pipe','pipe']});
  const boot=Promise.withResolvers(),done=new Promise(ok=>p.once('close',ok));
  let selected='cpu',loaded=false,pending=null,ended=null,stopping=false;
  const gpu=()=>!forced&&(selected==='cuda'||selected==='mps');
  const log=createWriteStream(join(runtime,'gentle-worker.log'),{flags:'a'});
  const quiet=()=>{p.stderr.unpipe(log);p.stderr.resume();if(!log.writableEnded)log.end();};
  log.on('error',quiet);p.stderr.pipe(log);p.stdin.on('error',()=>{});
  const timer=setTimeout(()=>terminate(failure('C3 启动超时',gpu())),240000);
  function fail(e){
    if(ended)return;ended=e;clearTimeout(timer);boot.reject(e);
    pending?.reject(e);quiet();
    if(loaded&&!stopping)lost(w,e);
  }
  function terminate(e){fail(e);if(p.exitCode===null&&p.signalCode===null)p.kill('SIGKILL');}
  p.once('error',e=>fail(failure(e.code==='ENOENT'?'语音运行环境缺失。':e.message)));
  p.once('exit',(code,sig)=>fail(failure('C3 进程退出：'+(sig||code),gpu())));
  const w={forced,ready:boot.promise,get error(){return ended;},stop(){stopping=true;terminate(failure('播音已关闭'));return done;},
    async speak(text){
      if(ended)throw ended;
      const id=randomUUID(),dest=join(runtime,'gentle-audio',id+'.wav');
      const req=Promise.withResolvers();pending={...req,id};
      const timeout=setTimeout(()=>terminate(failure('C3 合成超时',gpu())),150000);
      try{
        p.stdin.write(JSON.stringify({id,text})+'\n',e=>{if(e)terminate(failure('播音进程连接中断',gpu()));});
        const r=await req.promise,buffer=await readFile(dest);
        return {buffer,duration:wavDuration(buffer),voice:r.voice,computeMs:r.computeMs};
      }finally{clearTimeout(timeout);pending=null;if(ended)await done;await rm(dest,{force:true});}
    }};
  createInterface({input:p.stdout}).on('line',line=>{
    if(ended||!line.startsWith('WHALE '))return;
    let o;try{o=JSON.parse(line.slice(6));}catch{return;}
    if(o.event==='device'){selected=o.device;return;}
    if(o.event==='fatal'){terminate(failure(o.error,o.code==='device'&&!forced));return;}
    if(o.event==='ready'){
      if(!validated(o.voice)||o.voice.device!==selected){terminate(failure('实际声线或计算设备不匹配'));return;}
      // Do not persist CosyVoice warnings containing viewer text.
      quiet();clearTimeout(timer);loaded=true;boot.resolve(o);return;
    }
    if(!pending||o.id!==pending.id)return;
    if(o.event==='audio'&&validated(o.voice)&&o.voice.device===selected)pending.resolve(o);
    else pending.reject(failure(o.error||'声线或设备不匹配',o.code==='device'&&gpu()));
  });
  return w;
}
function acceleratorPaths(base,runtime,baseInstalling=false){
  const baseReady=!baseInstalling&&voiceEnvReady(base,runtime);
  return {baseReady,python:baseReady?voicePython(runtime):bundled?join(base,'python','python.exe'):null};
}
function probeCUDA(base,runtime,baseInstalling){
  const {baseReady,python}=acceleratorPaths(base,runtime,baseInstalling);
  if(!python||!existsSync(python))return Promise.resolve({baseReady:false,detail:'请先准备播音运行环境。'});
  return new Promise((ok,no)=>execFile(python,['-I',join(base,'scripts/gentle_cuda.py'),'status'],{
    ...options(base,runtime),encoding:'utf8',timeout:15000,maxBuffer:16384},(e,stdout)=>{
      if(e)return no(e);
      try{ok({...JSON.parse(stdout),baseReady});}catch(err){no(err);}
    }));
}
function prepareCUDA(base,runtime,flavor,mode,report,baseInstalling){
  if(!['cu126','cu128'].includes(flavor)||!['prepare','download-only','install-only'].includes(mode))throw Error('CUDA 运行组件不匹配。');
  if(baseInstalling&&mode==='prepare')mode='download-only';
  const {baseReady,python}=acceleratorPaths(base,runtime,baseInstalling);
  if(!python||(!baseReady&&mode!=='download-only'))throw Error('播音运行环境未就绪。');
  const p=spawn(python,['-I','-u',join(base,'scripts/gentle_cuda.py'),mode,flavor],{
    ...options(base,runtime),stdio:['ignore','pipe','pipe']});
  const log=createWriteStream(join(runtime,'nvidia-install.log'),{flags:'a'});
  log.on('error',()=>{p.stderr.unpipe(log);p.stderr.resume();});p.stderr.pipe(log);
  let result,detail;
  createInterface({input:p.stdout}).on('line',line=>{
    if(line.length>2048)return;
    let event;try{event=JSON.parse(line);}catch{return;}
    if(event.result)result=event.result;
    else if(typeof event.error==='string')detail=event.error.slice(0,240);
    else report(event);
  });
  const done=new Promise((resolve,reject)=>{
    p.once('error',()=>reject(Error('NVIDIA 组件工具启动失败。')));
    p.once('close',code=>{if(!log.writableEnded)log.end();
      if(code===0&&['downloaded','ready'].includes(result))resolve(result);
      else reject(Error(detail||'NVIDIA 组件任务中止，请重试。'));});
  });
  return {done,stop(){
    if(!p.pid||p.exitCode!==null||p.signalCode!==null)return;
    const system=process.env.SystemRoot;
    if(system)execFile(join(system,'System32','taskkill.exe'),['/PID',String(p.pid),'/T','/F'],{windowsHide:true,timeout:5000},e=>{if(e&&p.exitCode===null)p.kill();});
    else p.kill();
  }};
}
export function deviceSettings(runtime,platform=process.platform){
  const file=join(runtime,'voice-device.json');
  let preference=platform==='win32'?'cpu':'gpu';
  try{const p=JSON.parse(readFileSync(file,'utf8')).preference;if(['cpu','gpu'].includes(p))preference=p;}catch{}
  return {preference,persist(device){
    if(!['cpu','gpu'].includes(device))throw Error('推理设备无效。');
    const pending=file+'.'+randomUUID()+'.tmp';
    try{writeFileSync(pending,JSON.stringify({preference:device})+'\n',{mode:0o600});renameSync(pending,file);}
    catch{throw Error('未能保存推理设备，请检查数据目录的写入权限。');}
    finally{rmSync(pending,{force:true});}
  }};
}
export function makeGentleVoice(base,runtime,changed,baseInstalling=()=>false){
  const windows=process.platform==='win32';
  return voiceSession({changed,cpuOnly:process.env.FISH_VOICE_DEVICE==='cpu',...deviceSettings(runtime),
    open:(forced,lost)=>startWorker(base,runtime,forced,lost),
    probeCUDA:windows?()=>probeCUDA(base,runtime,baseInstalling()):null,
    prepareCUDA:windows?(flavor,mode,report)=>prepareCUDA(base,runtime,flavor,mode,report,baseInstalling()):null});
}
