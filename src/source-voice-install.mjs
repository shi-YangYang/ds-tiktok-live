// Source editions only. Run the fixed, manifest-verifying installer; the
// control request never supplies a command, URL, argument or filesystem path.
import {closeSync,openSync} from 'node:fs';
import {join} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
export function makeSourceVoiceInstall(base,runtime,signal){
  let job=null;
  const windows=process.platform==='win32';
  function start(){
    if(job)return false;
    const log=openSync(join(runtime,'voice-install.log'),'a',0o600);
    const self={child:null,log};job=self;
    const local=join(runtime,windows?'feiyu-env/Scripts/python.exe':'feiyu-env/bin/python');
    const candidates=process.env.FISH_PYTHON?[[process.env.FISH_PYTHON]]:windows?
      [[local],['py','-3.12'],['py','-3.11'],['python']]:[[local],['python3.12'],['python3.11'],['python3']];
    const opts={cwd:base,windowsHide:true,detached:!windows,stdio:['ignore',log,log],
      env:{...process.env,FISH_RUNTIME:runtime,FISH_DESKTOP:'0',PYTHONUNBUFFERED:'1',PYTHONUTF8:'1'}};
    function finish(ok,detail){
      if(job!==self)return;
      job=null;closeSync(log);
      signal(ok?'FISH_SETUP OK':'FISH_SETUP FAILED',detail);
    }
    function launch(args,onExit){
      const cp=spawn(args[0],args.slice(1),opts);self.child=cp;
      cp.once('error',()=>{if(job===self&&self.child===cp)onExit(null);});
      cp.once('exit',code=>{if(job===self&&self.child===cp)onExit(code);});
    }
    function attempt(index){
      if(index===candidates.length){finish(false,'源码版需先安装 Python 3.11 或 3.12，再点下载。');return;}
      const py=candidates[index];
      // A Windows py launcher may exist but not have the requested version.
      // Only probe subsequent candidates; never restart a failed real download.
      launch([...py,'-c','import sys;sys.exit(0 if sys.version_info[:2] in ((3,11),(3,12)) else 1)'],code=>{
        if(code!==0){attempt(index+1);return;}
        launch([...py,join(base,'scripts','setup_gentle.py')],status=>finish(status===0,
          status===0?'':'下载未完成。可重新下载，或查看数据目录中的 voice-install.log。'));
      });
    }
    signal('FISH_SETUP START');attempt(0);return true;
  }
  function stop(){
    if(!job)return;
    const {child,log}=job;job=null;closeSync(log);
    if(!child?.pid||child.exitCode!==null)return;
    if(windows){
      // Only the download process and its descendants; never terminate by image name.
      const system=process.env.SystemRoot;
      if(system)spawnSync(join(system,'System32/taskkill.exe'),['/T','/F','/PID',String(child.pid)],{windowsHide:true,timeout:2000,stdio:'ignore'});
    }else{try{process.kill(-child.pid,'SIGTERM');}catch{}}
  }
  return {start,stop};
}
