import {contentKey} from './content-repeat.mjs';

// One FIFO for the worker and all viewers. A claimed comment no longer has a queue position.
const MAX_WAITING=20, MAX_AGE=90_000, RECENT_IDS=1800, REPEAT_AGE=60_000;
export function makeCommentQueue(now=Date.now){
  const entries=[],seen=new Set(),recent=new Map();
  let accepted=0,skipped=0,repeated=0;
  function expire(){
    let n=0;const time=now();
    for(let i=entries.length-1;i>=0;i--){
      if(time-entries[i].at>MAX_AGE){entries.splice(i,1);n++;}
    }
    for(const [key,at] of recent)if(time-at>=REPEAT_AGE)recent.delete(key);
    skipped+=n;return n;
  }
  return {
    add({id,user,text,source,room,contextId,userId,secUid,webcastUid,roomSession,platformRoomId}){
      const key=JSON.stringify([source,room||'',id]);
      if(seen.has(key))return false;
      seen.add(key);if(seen.size>RECENT_IDS)seen.delete(seen.values().next().value);
      expire();
      const normalized=contentKey(text),content=JSON.stringify([source,room||'',normalized]);
      if(normalized&&recent.has(content)){repeated++;return false;}
      if(normalized){recent.set(content,now());if(recent.size>RECENT_IDS)recent.delete(recent.keys().next().value);}
      if(entries.length===MAX_WAITING){entries.shift();skipped++;}
      entries.push({id,user,text,source,room,contextId,...(userId?{userId}:{}),...(secUid?{secUid}:{}),...(webcastUid?{webcastUid}:{}),...(roomSession?{roomSession}:{}),...(platformRoomId?{platformRoomId}:{}),at:now()});accepted++;return true;
    },
    take(){expire();return entries.shift();},
    waiting(){expire();return entries.map(({id,user,text})=>({id,user,text}));},
    expire,
    clear(){entries.length=0;seen.clear();recent.clear();},
    get accepted(){return accepted;},
    get skipped(){return skipped;},
    get repeated(){return repeated;}
  };
}
