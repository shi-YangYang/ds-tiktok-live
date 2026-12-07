// Source editions and the packaged Mac app use the fixed installer; the
// control request never supplies a command, URL, argument or filesystem path.
import {closeSync,openSync} from 'node:fs';
import {join} from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
export function makeSourceVoiceInstall(base,runtime,signal,{bundled=false}={}){
  let job=null;
  const windows=process.platform==='win32';
  function start(){
    if(job)return false;
    const log=openSync(join(runtime,'voice-install.log'),'a',0o600);
    const self={child:null,log};job=self;
    const local=join(runtime,windows?'feiyu-env/Scripts/python.exe':'feiyu-env/bin/python');
    const candidates=bundled?[[join(base,'python','bin','python3')]]:process.env.FISH_PYTHON?[[process.env.FISH_PYTHON]]:windows?
      [[local],['py','-3.12'],['py','-3.11'],['python']]:[[local],['python3.12'],['python3.11'],['python3']];
    const opts={cwd:base,windowsHide:true,detached:!windows,stdio:['ignore',log,log],
      env:{...process.env,FISH_RUNTIME:runtime,FISH_DESKTOP:bundled?'1':'0',FISH_DESKTOP_SOURCE:bundled?'0':process.env.FISH_DESKTOP_SOURCE,
        ...(bundled?{PYTHONHOME:'',PYTHONPATH:'',PYTHONNOUSERSITE:'1',PYTHONDONTWRITEBYTECODE:'1'}:{}),PYTHONUNBUFFERED:'1',PYTHONUTF8:'1'}};
    function finish(ok,detail){
      if(job!==self)return;
      job=null;closeSync(log);
      signal(ok?'FISH_SETUP OK':'FISH_SETUP FAILED',detail);
    }
    function launch(args,onExit){
      const cp=spawn(args[0],args.slice(1),opts);self.child=cp;
      cp.once('error',()=>{if(job===self&&!self.cancelled&&self.child===cp)onExit(null);});
      cp.once('exit',code=>{if(job===self&&!self.cancelled&&self.child===cp)onExit(code);});
    }
    function attempt(index){
      if(index===candidates.length){finish(false,bundled?'应用内置的播音运行环境不完整，请重新安装 ds-live。':'源码版需先安装 Python 3.11 或 3.12，再点下载。');return;}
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
  function stop(notify=false){
    if(!job)return Promise.resolve();
    const self=job;
    if(self.stopping)return self.stopping;
    self.cancelled=true;
    self.stopping=(async()=>{
      const child=self.child;
      if(child?.pid){
        if(windows){
          const system=process.env.SystemRoot;
          if(system)spawnSync(join(system,'System32/taskkill.exe'),['/T','/F','/PID',String(child.pid)],{windowsHide:true,timeout:2000,stdio:'ignore'});
          if(child.exitCode===null)child.kill();
        }else{
          // Keep the installer slot until its entire owned process group is gone:
          // curl/pip may outlive their Python parent during cancellation.
          const alive=()=>{try{process.kill(-child.pid,0);return true;}catch(e){if(e.code==='ESRCH')return false;throw e;}};
          const kill=signal=>{try{process.kill(-child.pid,signal);}catch(e){if(e.code!=='ESRCH')throw e;}};
          kill('SIGTERM');
          const deadline=Date.now()+1500;
          while(alive()&&Date.now()<deadline)await sleep(50);
          if(alive())kill('SIGKILL');
          const forcedDeadline=Date.now()+1000;
          while(alive()&&Date.now()<forcedDeadline)await sleep(50);
          if(alive())throw Error('下载进程仍在退出，请稍后再取消。');
        }
      }
      if(job!==self)return;
      job=null;closeSync(self.log);
      if(notify)signal('FISH_SETUP CANCELLED');
    })().finally(()=>{self.stopping=null;});
    return self.stopping;
  }

  return {start,stop};
}
