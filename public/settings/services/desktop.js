export const settingsView = location.pathname === '/settings';
export const nativeWindow = settingsView && window.__FISH_NATIVE_SETTINGS__ === true;
export const stageURL = new URL('/stage', location.origin).href;
const actions = {show:'show-stage', close:'close-stage', fit:'stage-fit', hd:'stage-1080', install:'setup-resources', cancelDownload:'cancel-voice-download', installLog:'open-voice-install-log', state:'stage-state'};

export function desktopAction(action) {
  if (nativeWindow && Object.hasOwn(actions, action)) location.assign('/desktop-ui/' + actions[action]);
}
export function watchStage(callback) {
  if (!nativeWindow) return () => {};
  const report = visible => { if (typeof visible === 'boolean') callback(visible); };
  const receive = e => report(e.detail);
  window.addEventListener('fish-stage-visibility', receive);
  if (typeof window.__FISH_STAGE_VISIBLE__ === 'boolean') report(window.__FISH_STAGE_VISIBLE__);
  else desktopAction('state');
  return () => window.removeEventListener('fish-stage-visibility', receive);
}
