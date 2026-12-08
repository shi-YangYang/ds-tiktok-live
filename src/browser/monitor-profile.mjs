import {join} from 'node:path';
import {lstatSync,readFileSync} from 'node:fs';

// All Douyin web features share one app-owned profile. Preserve an existing
// creator session from before unification; never copy/export browser cookies.
export function monitorProfile(runtime) {
  const stat=p=>lstatSync(p,{throwIfNoEntry:false});
  const creator=join(runtime,'creator-browser'), priorCreator=stat(creator);
  if(priorCreator){if(!priorCreator.isDirectory())throw Error('抖音共用浏览器目录异常。');return creator;}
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
