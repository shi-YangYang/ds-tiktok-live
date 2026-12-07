// Windows source development uses the project environment, not the installer's runtimes.
export const bundledDesktop = ['win32','darwin'].includes(process.platform) && process.env.FISH_DESKTOP === '1'
  && process.env.FISH_DESKTOP_SOURCE !== '1';
export const bundledWindows = bundledDesktop && process.platform === 'win32';

// Completion comes from the owned installer (the private parent pipe on Windows).
// Files on disk are an installation check, not a successful model load.
export function makeDesktopSetup({inventory, voice, changed}) {
  let revision = 0, state = {phase:'idle', error:'', retry:null};
  function set(phase, error='', retry=null, info={}) {
    state = {phase, error, retry, ...info}; changed();
  }
  async function activate(startup=false) {
    const rev = ++revision;
    if (!startup) set('loading');
    let files;
    try { files = await inventory(); }
    catch {
      if (rev === revision) set('failed','声库文件检查失败。','install');
      return;
    }
    if (rev !== revision) return;
    if (!files.voiceInstalled) {
      if (startup) set('idle'); else set('failed','声库文件不完整。','install');
      return;
    }
    if (startup) set('loading');
    try{await voice.warm();if(rev===revision)set('ready');}
    catch{if(rev===revision)set('failed','温柔声库加载失败。','load');}
  }
  return {
    get state() { return state; },
    startup: () => activate(true),
    signal(line,detail='') {
      if (line === 'FISH_SETUP START' && state.phase !== 'installing') {
        ++revision; set('installing');
      } else if (state.phase === 'installing') {
        if (line === 'FISH_SETUP OK') {void activate();return;}
        if (line === 'FISH_SETUP CANCELLED') {++revision;set('idle');return;}
        // Only the native parent writes to this pipe. Keep the current failure
        // visible after a toast disappears; never interpret log text as control.
        if (line.startsWith('FISH_SETUP ERROR ')) {
          let item;
          try { item=JSON.parse(line.slice('FISH_SETUP ERROR '.length)); } catch {}
          ++revision;
          const error=typeof item?.message==='string'&&item.message.trim()?item.message.trim().slice(0,600):'声库安装进程发生错误。';
          set('failed',error,'install',{installLog:item?.logged===true});
          return;
        }
        const failure={
          'FISH_SETUP FAILED':detail||'温柔声库安装未完成，可重新下载。',
          'FISH_SETUP FAILED VC':'缺少 Microsoft Visual C++ v14 x64 运行库。安装运行库后再点下载。',
          'FISH_SETUP FAILED PYTHON':'应用内置的播音运行环境不完整。请重新运行 ds-live 安装包修复。'
        };
        if(Object.hasOwn(failure,line)){++revision;set('failed',failure[line],'install');}
      }
    },
    retryLoad(filesPresent=false) {
      const installedLater=filesPresent && !['installing','loading'].includes(state.phase) && voice.state?.phase!=='ready';
      if (!installedLater && !(state.phase==='failed' && state.retry==='load')) return false;
      void activate(); return true;
    }
  };
}
