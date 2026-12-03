import {join} from 'node:path';
import {lstatSync,readFileSync} from 'node:fs';

// Both modes use the same app-owned browser storage so a login completed in
// the visible window is usable in the background. Never import browser cookies.
export function monitorProfile(runtime) {
  const stat=p=>lstatSync(p,{throwIfNoEntry:false});
  const room=join(runtime,'room-profile'), old=join(runtime,'direct-official-browser'), profile=join(old,'profile');
  const existing=stat(room);
  if(existing){if(!existing.isDirectory())throw Error('直播间专用浏览器目录异常。');return room;}
  if(stat(old)?.isDirectory() && stat(profile)?.isDirectory()){
    const marker=join(old,'consent.json');
    if(stat(marker)?.isFile()){
      try { if(JSON.parse(readFileSync(marker,'utf8')).owner==='ds-live/direct-official-profile/v1')return profile; } catch {}
    }
  }
  return room;
}
