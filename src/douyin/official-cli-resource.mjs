import {createHash,randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,readFile,writeFile,rm,rename,chmod,link} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {spawn,execFile} from 'node:child_process';
import {pipeline} from 'node:stream/promises';
import {Transform,Readable} from 'node:stream';
import {OFFICIAL_CLI_BASE,archives,latestRelease,validVersion} from './official-cli-release.mjs';

export async function digest(file){const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex');}
export const binaryName=platform=>platform==='win32'?'douyin-open-cli.exe':'douyin-open-cli';
export function officialEnvironment(root){
  // File-backed credentials are private to this app, never the user's global CLI or browser.
  return {...process.env,HOME:join(root,'home'),USERPROFILE:join(root,'home'),
    APPDATA:join(root,'home','AppData','Roaming'),LOCALAPPDATA:join(root,'home','AppData','Local'),
    XDG_CONFIG_HOME:join(root,'config'),XDG_DATA_HOME:join(root,'data'),
    TMPDIR:join(root,'tmp'),TEMP:join(root,'tmp'),TMP:join(root,'tmp'),
    DOUYIN_OPEN_CLI_AUTH_DIR:join(root,'auth'),DOUYIN_OPEN_CLI_CONFIG_DIR:join(root,'config'),
    DOUYIN_OPEN_CLI_SKILLS_DIR:join(root,'home','.agents','skills')};
}
export async function prepareOfficialHome(root){
  for(const p of ['', 'home','home/AppData/Roaming','home/AppData/Local','home/.agents/skills','config','data','auth','tmp','uploads']){
    await mkdir(join(root,p),{recursive:true,mode:0o700});await chmod(join(root,p),0o700);
  }
}
export async function downloadOfficial({directory,platform=process.platform,arch=process.arch,signal,onProgress=()=>{},fetchImpl=fetch}){
  const suffix=archives[`${platform}-${arch}`];if(!suffix)throw Error('此平台暂未提供已核验的官方组件。');
  signal=signal?AbortSignal.any([signal,AbortSignal.timeout(150000)]):AbortSignal.timeout(150000);
  const release=await latestRelease(suffix,fetchImpl,signal),{version}=release;
  await mkdir(directory,{recursive:true,mode:0o700});
  const temp=join(directory,'.download-'+randomUUID()),archive=temp+'.archive',out=temp+(platform==='win32'?'.exe':'.bin'),receipt=temp+'.json',backup=temp+'.prev';
  let preserveBackup=false;
  try{
    const response=await fetchImpl(`${OFFICIAL_CLI_BASE}/${release.name}`,{signal,redirect:'error'});
    if(!response.ok||!response.body)throw Error('官方组件下载失败（HTTP '+response.status+'）。');
    const total=Number(response.headers.get('content-length'))||0;let received=0;
    const meter=new Transform({transform(chunk,enc,done){received+=chunk.length;if(received>80*1024*1024)return done(Error('官方安装包超过大小限制。'));onProgress({received,total});done(null,chunk);}});
    await pipeline(Readable.fromWeb(response.body),meter,createWriteStream(archive,{flags:'wx',mode:0o600}),{signal});
    if(await digest(archive)!==release.sha256)throw Error('官方组件校验失败，未安装。');
    // Extract one named member to stdout, never archive paths or symlinks. bsdtar ships with Windows 10+.
    const tar=process.platform==='win32'?join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'):'tar';
    const child=spawn(tar,['-xOf',archive,binaryName(platform)],{shell:false,windowsHide:true,stdio:['ignore','pipe','pipe'],signal});
    let bytes=0;const bound=new Transform({transform(b,e,done){bytes+=b.length;done(bytes>100*1024*1024?Error('组件解压超出大小限制。'):null,b);}});
    child.stderr.resume();
    const ended=new Promise((yes,no)=>{child.once('error',no);child.once('close',code=>code===0?yes():no(Error('无法解压官方组件，请确认系统 tar 可用。')));});
    await Promise.all([ended,pipeline(child.stdout,bound,createWriteStream(out,{flags:'wx',mode:0o700}),{signal})]);
    if(bytes<1024)throw Error('官方组件内容不完整。');
    const sha256=await digest(out),file=join(directory,binaryName(platform));
    await chmod(out,0o700);
    const probe=await promisify(execFile)(out,['--version'],{timeout:8000,maxBuffer:4096,windowsHide:true,signal,env:officialEnvironment(join(directory,'..'))});
    if(probe.stdout.trim()!=='douyin-open-cli version '+version)throw Error('官方组件版本与发行清单不符，未安装。');
    await writeFile(receipt,JSON.stringify({version,sha256,platform,arch,archiveSha256:release.sha256}),{flag:'wx',mode:0o600});
    let previous=true;try{await link(file,backup);}catch(e){if(e.code!=='ENOENT')throw e;previous=false;}
    signal.throwIfAborted();await rename(out,file);
    try{await rename(receipt,join(directory,'receipt.json'));}catch(e){
      if(previous){try{await rename(backup,file);}catch{preserveBackup=true;throw Error('无法恢复被占用的旧组件，已保留备份：'+backup);}}
      else await rm(file);throw e;
    }
    return {version,file,sha256};
  }finally{await Promise.all([archive,out,receipt,...(preserveBackup?[]:[backup])].map(p=>rm(p,{force:true})));}
}

export function makeOfficialResource(root,{platform=process.platform,arch=process.arch,download=downloadOfficial}={}){
  const directory=join(root,'bin'),file=join(directory,binaryName(platform));
  let controller,task,installError='';
  const state={phase:'missing',version:'',received:0,total:0,error:'',supported:!!archives[`${platform}-${arch}`]};
  async function inspect(){
    if(controller)return {...state};
    try{
      const receipt=JSON.parse(await readFile(join(directory,'receipt.json'),'utf8'));
      if(!validVersion(receipt.version)||receipt.platform!==platform||receipt.arch!==arch||await digest(file)!==receipt.sha256)throw Error('组件已变化，请重新安装已核验版本。');
      Object.assign(state,{phase:'ready',version:receipt.version,error:installError});
    }catch(e){Object.assign(state,{phase:e.code==='ENOENT'?'missing':'error',version:'',error:installError||(e.code==='ENOENT'?'':e.message)});}
    return {...state};
  }
  async function executable(){if((await inspect()).phase!=='ready')throw Error('请先在资源中心安装或修复抖音官方组件。');return resolve(file);}
  function install(){
    if(controller)return {...state};
    installError='';controller=new AbortController();Object.assign(state,{phase:'downloading',error:'',received:0,total:0});
    task=download({directory,platform,arch,signal:controller.signal,onProgress:p=>Object.assign(state,p)})
      .then(result=>Object.assign(state,{phase:'ready',version:result.version,error:''}))
      .catch(e=>Object.assign(state,{phase:controller.signal.aborted?'cancelled':'error',error:installError=controller.signal.aborted?'下载已取消。':e.message}))
      .finally(()=>{controller=null;});
    return {...state};
  }
  return {state,inspect,executable,install,cancel(){controller?.abort();},async close(){controller?.abort();await task;}};
}
