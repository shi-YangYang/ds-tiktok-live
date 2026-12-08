import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {createWriteStream,createReadStream} from 'node:fs';
import {mkdir,readFile,writeFile,rename,rm,access,appendFile,chmod} from 'node:fs/promises';
import {join,delimiter} from 'node:path';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';

export const DSH_VERSION='0.2.3-alpha.3',NODE_VERSION='24.22.3';
export const VIDEO_RENDER_PACKAGES={
  'darwin-arm64':{'@ffmpeg-installer/darwin-arm64':'4.1.5','@ffprobe-installer/darwin-arm64':'5.0.1'},
  'win32-x64':{'@ffmpeg-installer/win32-x64':'4.1.0','@ffprobe-installer/win32-x64':'5.1.0'}
};
export const NODE_RELEASES={
  'darwin-arm64':{archive:'darwin-arm64.tar.gz',sha256:'ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd'},
  'win32-x64':{archive:'win-x64.zip',sha256:'e612af99f626ab415ea225af6bce5c971feb448cb5cae250bb1c3fa50c5f7d9f'}
};
export function videoEnvironment(home,bin){
  // Do not inherit cloud keys, browser/CLI paths, NODE_OPTIONS or global npm config.
  const env={HOME:home,USERPROFILE:home,APPDATA:join(home,'AppData','Roaming'),LOCALAPPDATA:join(home,'AppData','Local'),
    TMPDIR:join(home,'tmp'),TMP:join(home,'tmp'),TEMP:join(home,'tmp'),PATH:[bin,process.platform==='win32'?join(process.env.SystemRoot||'C:\\Windows','System32'):'/usr/bin:/bin:/usr/sbin:/sbin'].join(delimiter),
    LANG:'en_US.UTF-8',TZ:'Asia/Shanghai',NO_COLOR:'1',npm_config_cache:join(home,'npm-cache'),npm_config_userconfig:join(home,'empty.npmrc')};
  if(process.platform==='win32'){env.SystemRoot=process.env.SystemRoot||'C:\\Windows';env.ComSpec=join(env.SystemRoot,'System32','cmd.exe');}
  return env;
}
// taskkill returning is not proof of termination: preserve failures for the UI.
export function videoWindowsStop(child,{spawnImpl=spawn,systemRoot=process.env.SystemRoot||'C:\\Windows'}={}){
  return new Promise((yes,no)=>{
    let killer,done=false,timer;
    const finish=error=>{if(done)return;done=true;clearTimeout(timer);
      if(error){try{child.kill('SIGKILL');}catch{}const e=Error('无法确认 Python 子进程树已关闭：'+error);e.code='VIDEO_PROCESS_CLEANUP';no(e);}else yes();
    };
    try{killer=spawnImpl(join(systemRoot,'System32','taskkill.exe'),['/pid',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});}catch(e){finish(e.message);return;}
    killer.once('error',e=>finish(e.message));killer.once('close',code=>finish(code===0?null:'taskkill 退出码 '+code));
    timer=setTimeout(()=>{finish('taskkill 超时');try{killer.kill('SIGKILL');}catch{}},10000);timer.unref();
  });
}
export async function videoProcess(file,args,{cwd,env,signal,onLine=()=>{},timeout=20*60*1000,processTree=false}={}){
  return new Promise((yes,no)=>{
    if(signal?.aborted)return no(Error('操作已取消。'));
    const child=spawn(file,args,{cwd,env,shell:false,windowsHide:true,detached:processTree&&process.platform!=='win32',stdio:['ignore','pipe','pipe']});
    let tail='',reason,timer,killTimer,treeStop;
    const stop=why=>{reason??=why;if(treeStop||killTimer)return;
      if(processTree&&child.pid){
        treeStop=process.platform==='win32'?videoWindowsStop(child):(async()=>{try{process.kill(-child.pid,'SIGTERM');}catch{}await new Promise(r=>setTimeout(r,1500));try{process.kill(-child.pid,'SIGKILL');}catch{}})();
        treeStop=treeStop.catch(e=>{clean();no(e);});
      }else{child.kill('SIGTERM');killTimer=setTimeout(()=>child.kill('SIGKILL'),1500);killTimer.unref();}
    };
    const abort=()=>stop(Error('操作已取消。'));
    if(timeout>0)timer=setTimeout(()=>stop(Error('运行超时。')),timeout);signal?.addEventListener('abort',abort,{once:true});
    for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{tail=(tail+b.toString()).slice(-4000);onLine(b.toString().slice(-1000));});
    const clean=()=>{clearTimeout(timer);clearTimeout(killTimer);signal?.removeEventListener('abort',abort);};
    child.once('error',e=>{clean();no(e);});
    child.once('close',async code=>{await treeStop;clean();if(reason)no(reason);else if(code!==0)no(Error('组件运行失败（'+code+'）：'+tail.slice(-700)));else yes(tail);});
  });
}
export function videoRuntimePaths(root,platform=process.platform){
  const nodeHome=join(root,'node'),bin=platform==='win32'?nodeHome:join(nodeHome,'bin');
  return {root,node:join(bin,platform==='win32'?'node.exe':'node'),bin,
    npm:join(nodeHome,platform==='win32'?'node_modules/npm/bin/npm-cli.js':'lib/node_modules/npm/bin/npm-cli.js'),
    sdk:join(root,'node_modules/@deepseek-ai/dsh-sdk-client/lib/index.js'),
    cli:join(root,'node_modules/@deepseek-ai/dsh/lib/bin.js'),
    pnpm:join(root,'node_modules/pnpm/bin/pnpm.cjs'),
    ffmpeg:join(root,'node_modules/@ffmpeg-installer',platform==='win32'?'win32-x64':'darwin-arm64',platform==='win32'?'ffmpeg.exe':'ffmpeg'),
    ffprobe:join(root,'node_modules/@ffprobe-installer',platform==='win32'?'win32-x64':'darwin-arm64',platform==='win32'?'ffprobe.exe':'ffprobe')};
}
export function makeVideoResource(directory,{platform=process.platform,arch=process.arch,fetchImpl=fetch,run=videoProcess}={}){
  const key=platform+'-'+arch,release=NODE_RELEASES[key],root=join(directory,'engine-'+DSH_VERSION);
  const state={phase:'missing',supported:!!release,version:DSH_VERSION,stage:'',received:0,total:0,error:''};
  let controller,task;
  async function inspect(){
    if(controller)return {...state};
    try{
      const receipt=JSON.parse(await readFile(join(root,'receipt.json'),'utf8'));
      if(receipt.version!==DSH_VERSION||receipt.node!==NODE_VERSION||receipt.platform!==key)throw Error('运行环境版本不匹配。');
      const paths=videoRuntimePaths(root,platform);await Promise.all([access(paths.node),access(paths.sdk),access(paths.cli),access(paths.pnpm),access(paths.ffmpeg),access(paths.ffprobe)]);
      Object.assign(state,{phase:'ready',stage:'',error:''});
    }catch(e){if(!['error','cancelled'].includes(state.phase))Object.assign(state,{phase:e.code==='ENOENT'?'missing':'error',error:e.code==='ENOENT'?'':e.message});}
    return {...state};
  }
  async function installNow(signal){
    if(!release)throw Error('DSH 运行环境支持 Apple 芯片 Mac 和 Windows x64。');
    await mkdir(directory,{recursive:true,mode:0o700});const temp=join(directory,'.install-'+randomUUID());await mkdir(temp,{mode:0o700});
    try{
      const archive=join(temp,'node.archive'),name='node-v'+NODE_VERSION+'-'+release.archive;
      Object.assign(state,{stage:'下载 Node 运行环境',phase:'downloading'});
      const response=await fetchImpl('https://nodejs.org/dist/v'+NODE_VERSION+'/'+name,{signal,redirect:'error'});
      if(!response.ok||!response.body)throw Error('Node 下载失败（HTTP '+response.status+'）。');
      state.total=Number(response.headers.get('content-length'))||0;const hash=createHash('sha256');
      const meter=new Transform({transform(b,e,done){state.received+=b.length;hash.update(b);done(state.received>150*1024*1024?Error('安装包超过大小限制。'):null,b);}});
      await pipeline(Readable.fromWeb(response.body),meter,createWriteStream(archive,{flags:'wx',mode:0o600}),{signal});
      if(hash.digest('hex')!==release.sha256)throw Error('Node 安装包校验失败。');
      state.phase='installing';state.stage='解压已校验运行环境';
      const tar=platform==='win32'?join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'):'/usr/bin/tar';
      await run(tar,['-xf',archive,'-C',temp],{signal});await rm(archive);
      await rename(join(temp,name.replace(/\.tar\.gz$|\.zip$/,'')),join(temp,'node'));
      const paths=videoRuntimePaths(temp,platform),home=join(directory,'installer-home');await mkdir(join(home,'tmp'),{recursive:true,mode:0o700});
      await writeFile(join(temp,'package.json'),JSON.stringify({name:'ds-live-video-runtime',private:true,type:'module',dependencies:{'@deepseek-ai/dsh-sdk-client':DSH_VERSION,pnpm:'10.32.1',...VIDEO_RENDER_PACKAGES[key]}}));
      state.stage='安装 DSH SDK 与工具运行时';
      await writeFile(join(directory,'install.log'),'Installing DSH '+DSH_VERSION+'\n',{mode:0o600});
      const onLine=line=>void appendFile(join(directory,'install.log'),line).catch(()=>{});
      await run(paths.node,[paths.npm,'install','--ignore-scripts','--no-audit','--no-fund','--registry=https://registry.npmjs.org'],{cwd:temp,env:videoEnvironment(home,paths.bin),signal,onLine});
      // ffprobe's package normally sets this bit in a postinstall hook; we never execute hooks.
      await chmod(paths.ffmpeg,0o700);await chmod(paths.ffprobe,0o700);
      await run(paths.ffprobe,['-version'],{signal,timeout:30000,onLine});
      await run(paths.node,[paths.cli,'--version'],{cwd:temp,env:videoEnvironment(home,paths.bin),signal,timeout:60000,onLine});
      await writeFile(join(temp,'receipt.json'),JSON.stringify({version:DSH_VERSION,node:NODE_VERSION,platform:key,nodeArchiveSha256:release.sha256}),{mode:0o600});
      if(signal.aborted)throw Error('操作已取消。');
      const previous=root+'.previous';await rm(previous,{recursive:true,force:true});
      await rename(root,previous).catch(e=>{if(e.code!=='ENOENT')throw e;});
      try{await rename(temp,root);}catch(e){await rename(previous,root).catch(()=>{});throw e;}
      await rm(previous,{recursive:true,force:true});Object.assign(state,{phase:'ready',stage:'',error:''});
    }finally{await rm(temp,{recursive:true,force:true});}
  }
  return {state,inspect,async paths(){if((await inspect()).phase!=='ready')throw Error('请先在资源中心安装 DSH 运行环境。');return videoRuntimePaths(root,platform);},
    install(){if(controller)return {...state};controller=new AbortController();Object.assign(state,{phase:'downloading',stage:'连接下载服务',received:0,total:0,error:''});
      const own=controller;task=installNow(own.signal).catch(e=>Object.assign(state,{phase:own.signal.aborted?'cancelled':'error',error:e.message,stage:''})).finally(()=>{controller=null;});return {...state};},
    async cancel(){controller?.abort();await task;return {...state};},async close(){controller?.abort();await task;},async wait(){await task;return {...state};}
  };
}
