// Wire fields: qinant/dycast-desktop src/core/model/{core,messages/*}.ts.
// Only decode already delivered payloads, and only the small subset the stage displays.
import {gunzipSync} from 'node:zlib';

const LIMIT = 4 * 1024 * 1024;
const bad = () => { throw new Error('直播消息格式无效'); };
function bytes(value) {
  if (!(value instanceof Uint8Array) || value.byteLength > LIMIT) bad();
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
}
function* fields(input) {
  const b=bytes(input);
  let i=0, count=0;
  function varint() {
    let n=0n;
    for (let shift=0n; shift<=63n && i<b.length; shift+=7n) {
      const x=b[i++];
      if (shift===63n && x>1) bad();
      n |= BigInt(x&127)<<shift;
      if (x<128) return n;
    }
    bad();
  }
  while (i<b.length) {
    const key=varint();
    if (key<8n || key>0xffffffffn || ++count>16384) bad();
    const wire=Number(key&7n), tag=Number(key>>3n);
    if (wire===0) { yield [tag,varint()]; continue; }
    if (![1,2,5].includes(wire)) bad();
    const n=wire===2 ? Number(varint()) : wire===1 ? 8 : 4;
    if (n>b.length-i) bad();
    const start=i; i+=n;
    if (wire===2) yield [tag,b.subarray(start,i)];
  }
}
function pick(input, tags) {
  const record=Object.create(null);
  if (input!==undefined) for (const [tag,v] of fields(input)) if (tags.includes(tag)) record[tag]=v;
  return record;
}
const str=(raw,max) => Buffer.isBuffer(raw) && raw.length<=max ? raw.toString('utf8') : '';
function num(value) {
  if (typeof value==='bigint') return value;
  const s=str(value,20);
  return /^\d{1,20}$/.test(s) ? BigInt(s) : 0n;
}
function interval(v) {
  const n=Number(num(v));
  return n>=1000 && n<=3600000 ? {heartbeatMs:n} : {};
}
function unpack(data, compressed=false) {
  const b=bytes(data);
  return compressed || (b[0]===0x1f && b[1]===0x8b) ? gunzipSync(b,{maxOutputLength:LIMIT}) : b;
}
function encodeVar(n) {
  const out=[];
  while (n>127n) { out.push(Number(n&127n)|128); n>>=7n; }
  out.push(Number(n)); return Buffer.from(out);
}
const lengthField=(tag,b) => Buffer.concat([Buffer.from([tag*8+2]),encodeVar(BigInt(b.length)),b]);
export const heartbeatFrame=()=>lengthField(7,Buffer.from('hb'));
function ackFrame(logId,ext) {
  if (ext!==undefined && (!Buffer.isBuffer(ext) || ext.length>65536)) bad();
  return Buffer.concat([Buffer.from([16]),encodeVar(num(logId)),lengthField(7,Buffer.from('ack')),
    lengthField(8,ext??Buffer.alloc(0))]);
}
// Keep only identity fields needed to reply to an already received message.
// User.webcast_uid is field 73, distinct from sec_uid (46).
function replyIdentity(user,common){
  const identity={},uid=num(user[1])||num(user[1028]),room=num(common[3]);
  if(uid>0n)identity.userId=String(uid);
  for(const [field,key] of [[46,'secUid'],[73,'webcastUid']]){
    const value=str(user[field],512);
    if(/^[A-Za-z0-9_-]{1,512}$/.test(value))identity[key]=value;
  }
  if(room>0n)identity.platformRoomId=String(room);
  return identity;
}
function readEvent(data) {
  const entry=pick(data,[1,2,3]), method=str(entry[1],128);
  if (!['WebcastChatMessage','WebcastGiftMessage','WebcastControlMessage'].includes(method)) return;
  const m=pick(entry[2],[1,2,3,5,6,7,9,11,15,29]);
  const common=pick(m[1],[2,3]);
  const mid=num(entry[3]) || num(common[2]), id=mid ? String(mid) : '';
  if (method==='WebcastControlMessage') return num(m[2])===3n ? {kind:'end',id} : undefined;
  if (method==='WebcastChatMessage') {
    const author=pick(m[2],[1,3,46,73,1028]),user=str(author[3],512).trim(),text=str(m[3],16384).trim();
    return id && user && text ? {kind:'chat',id,user,text,...replyIdentity(author,common)} : undefined;
  }
  const giftData=pick(m[15],[5,10,11,16]), giver=pick(m[7],[1,3,46,73,1028]);
  const user=str(giver[3],512).trim(), gift=str(giftData[16],512).trim();
  // Combo preview updates are not independent gifts; deliver the final receipt only.
  if ((num(giftData[10])===1n || num(giftData[11])===1n) && num(m[9])!==1n) return;
  const count=Number(num(m[5])||num(m[6])||num(m[29])||1n);
  const group=num(m[11]), who=num(giver[1]), what=num(m[2])||num(giftData[5]);
  const gid=group && who && what ? 'group:'+who+':'+what+':'+group : id;
  return gid && user && gift && count>=1 && count<=99999 ? {kind:'gift',id:gid,user,gift,count,...replyIdentity(giver,common)} : undefined;
}

export function decodeFrame(data) {
  const out={events:[],ack:null};
  let type='',gzip=false,logId,payload,parts=0;
  for (const [k,v] of fields(data)) {
    if (k===2) logId=v;
    if (k===5) {
      if (++parts>128) bad();
      const h=pick(v,[1,2]);
      if (str(h[1],64)==='compress_type' && str(h[2],64)==='gzip') gzip=true;
    }
    if (k===6 && str(v,64)==='gzip') gzip=true;
    if (k===7) type=str(v,64);
    if (k===8) payload=v;
  }
  if (type==='close') return {...out,closed:true};
  if (type && type!=='msg') return out; // server heartbeats and unrelated frame types
  if (!Buffer.isBuffer(payload)) bad();
  let ack=false,ext,numEntries=0;
  for (const [k,v] of fields(unpack(payload,gzip))) {
    if (k===1) {
      if (++numEntries>1024) bad();
      const e=readEvent(v); if (e) out.events.push(e);
    } else if (k===5) ext=v;
    else if (k===8) Object.assign(out,interval(v));
    else if (k===9) ack=num(v)!==0n;
  }
  if (ack) out.ack=ackFrame(logId,ext);
  return out;
}

// The bootstrap Response can contain historical messages. None enter the reply queue.
export function decodeBootstrap(data) {
  const routeParams=Object.create(null);
  const result={pushServer:'',cursor:'',internalExt:'',routeParams};
  let routes=0;
  for (const [k,v] of fields(unpack(data))) {
    if (k===2) result.cursor=str(v,8192);
    else if (k===5) result.internalExt=str(v,65536);
    else if (k===7) {
      if (++routes>64) bad();
      const p=pick(v,[1,2]), key=str(p[1],256);
      if (key && !['__proto__','constructor','prototype'].includes(key)) routeParams[key]=str(p[2],8192);
    } else if (k===8) Object.assign(result,interval(v));
    else if (k===10) result.pushServer=str(v,8192);
  }
  return result;
}
