// Windows source development uses the project environment, not the installer's runtimes.
export const bundledWindows = process.platform === 'win32' && process.env.FISH_DESKTOP === '1'
  && process.env.FISH_DESKTOP_SOURCE !== '1';

// Only the desktop parent can announce a completed install, on its private stdin.
// Files on disk are an installation check, not a successful model load.
export function makeDesktopSetup({inventory, voice, changed}) {
  let revision = 0, state = {phase:'idle', error:'', retry:null};
  function set(phase, error='', retry=null) {
    state = {phase, error, retry}; changed();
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
    signal(line) {
      if (line === 'FISH_SETUP START' && state.phase !== 'installing') {
        ++revision; set('installing');
      } else if (state.phase === 'installing') {
        if (line === 'FISH_SETUP OK') void activate();
        if (line === 'FISH_SETUP FAILED') { ++revision; set('failed','温柔声库安装未完成。','install'); }
      }
    },
    retryLoad() {
      if (state.phase !== 'failed' || state.retry !== 'load') return false;
      void activate(); return true;
    }
  };
}
