// Called only for ds-live's private, first-party browser profile. This detector
// checks metadata; the browser remains the only consumer of credential values.
import {lstatSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const stat=p=>lstatSync(p,{throwIfNoEntry:false});
export function localSessionState(profile,now=Date.now()){
  try{
    const root=join(profile,'Default');
    for(const path of [profile,root]){
      const s=stat(path);if(!s)return 'absent';if(!s.isDirectory())return 'unavailable';
    }
    const network=join(root,'Network'), s=stat(network);
    if(s&&!s.isDirectory())return 'unavailable';
    // Each Chromium platform/version has one current store. A stale legacy
    // copy must not overrule the active Network store.
    const file=s?.isDirectory()&&stat(join(network,'Cookies'))?join(network,'Cookies'):join(root,'Cookies');
    const meta=stat(file);if(!meta)return 'absent';if(!meta.isFile())return 'unavailable';
    const db=new DatabaseSync(file,{readOnly:true});
    try{
      db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=80;');
      const table=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='cookies'").get();
      if(!table)return 'unavailable';
      const partitioned=!!db.prepare("SELECT 1 FROM pragma_table_info('cookies') WHERE name='top_frame_site_key'").get();
      const expires=BigInt(Math.trunc(now)+11644473600000)*1000n;
      const {rank}=db.prepare(
        "SELECT MAX(CASE WHEN expires_utc=0 OR expires_utc>? THEN 2 ELSE 1 END) AS rank FROM cookies WHERE host_key IN ('.douyin.com','live.douyin.com','.live.douyin.com') "+
        "AND name IN ('sessionid','sessionid_ss') AND path='/' AND is_secure=1 AND is_httponly=1 "+
        (partitioned?"AND top_frame_site_key='' ":"")
      ).get(expires);
      return rank===2?'present':rank===1?'expired':'absent';
    }finally{db.close();}
  }catch{return 'unavailable';}
}
