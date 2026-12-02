// Only the desktop parent can announce a completed install, on its private stdin.
// Files on disk are an installation check, not a successful model load.
export function makeDesktopSetup({inventory, brain, voice, changed}) {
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
      if (rev === revision) set('failed','模型文件检查失败。','install');
      return;
    }
    if (rev !== revision) return;
    const needLocal = brain.state.mode === 'local';
    const complete = files.voiceInstalled && (!needLocal || files.model);
    if (!startup && !complete) {
      set('failed','模型文件不完整。','install');
      return;
    }
    if (startup && complete) set('loading');
    // On a partial first install, keep any usable half (e.g. voice for an API) available.
    const [reply, speech] = await Promise.allSettled([
      needLocal && files.model ? brain.ready() : undefined,
      files.voiceInstalled ? voice.warm() : undefined
    ]);
    if (rev !== revision) return; // a newer install owns the status
    if (!complete) { set('idle'); return; }
    const badReply = brain.state.mode === 'local' && reply.status === 'rejected';
    if (badReply || speech.status === 'rejected') {
      const which = [badReply && '回复模型', speech.status === 'rejected' && '语音模型'].filter(Boolean).join('、');
      set('failed',which+'加载失败。','load');
    } else {
      set('ready');
    }
  }
  return {
    get state() { return state; },
    startup: () => activate(true),
    signal(line) {
      if (line === 'FISH_SETUP START' && state.phase !== 'installing') {
        ++revision; set('installing');
      } else if (state.phase === 'installing') {
        if (line === 'FISH_SETUP OK') void activate();
        if (line === 'FISH_SETUP FAILED') { ++revision; set('failed','模型安装未完成。','install'); }
      }
    },
    retryLoad() {
      if (state.phase !== 'failed' || state.retry !== 'load') return false;
      void activate(); return true;
    }
  };
}
