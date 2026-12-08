// Kept dependency-free: ds-live and the portable Skill must parse identical source bytes.
export function decodeLrc(bytes) {
  if (typeof bytes === 'string') return bytes.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const decode = charset => new TextDecoder(charset, {fatal:true}).decode(b);
  let text;
  if (b[0]===0xff && b[1]===0xfe || b[0]===0x5b && b[1]===0) text=decode('utf-16le');
  else if (b[0]===0xfe && b[1]===0xff || b[0]===0 && b[1]===0x5b) text=decode('utf-16be');
  else if (b[0]===0xef && b[1]===0xbb && b[2]===0xbf) text=decode('utf-8');
  else { try { text=decode('utf-8'); } catch { text=decode('gb18030'); } }
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}
const ms = value => Math.round(value*1000);
const compact = text => text.replace(/\s+/gu, '');
const valid = cue => cue && Number.isFinite(cue.start) && cue.start>=0 && Number.isFinite(cue.end) && cue.end>cue.start && typeof cue.text==='string' && !!cue.text.trim();

const roleKeys={词:'lyricist',作词:'lyricist',填词:'lyricist',曲:'composer',作曲:'composer',编曲:'arranger',制作人:'producer',演唱:'artist',歌手:'artist'};
function creditRole(text){
  return /^(词曲|词|曲|作词|作曲|填词|编曲|制作人|演唱|歌手)\s*[:：]\s*(\S[^\n]*)$/u.exec(text.trim());
}
function header(text, meta) {
  if (creditRole(text)) return true;
  const parts=text.trim().split(/\s*[-–—]\s*/u);
  if(parts.length!==2 || !meta.ti || !meta.ar || compact(parts[0])!==compact(meta.ti))return false;
  const artist=compact(parts[1]);
  return artist===compact(meta.ar) || artist.replace(/[(（][^()（）]+[)）]$/u,'')===compact(meta.ar);
}

// Source clock is absolute. Empty timestamp labels explicitly end the previous line.
export function lrcTracks(bytes, duration) {
  if(!Number.isFinite(duration)||duration<=0)throw Error('LRC 需要有效的源音轨时长。');
  const rows=[],meta=Object.create(null),tag=/^\[(\d+):([0-5]\d)(?:[.:](\d{1,3}))?\]/;
  let offset=0,current;
  for(const [i,line] of decodeLrc(bytes).split('\n').entries()) {
    if(!line.trim())continue;
    const fields=line.trim().match(/\[[a-z][\w-]*:[^\]]*\]/ig);
    if(fields && fields.join('')===line.trim()){
      for(const field of fields){
        const [,k,v]=/^\[([^:]+):(.*)\]$/.exec(field),name=k.toLowerCase();meta[name]=v.trim();
        if(name==='offset'){
          if(!/^[+-]?\d+$/.test(meta[name]) || !Number.isSafeInteger(+meta[name]))throw Error('无效的 LRC offset（毫秒）。');
          offset=+meta[name]; // positive offset: display earlier
        }
      }
      current=null;continue;
    }
    let rest=line.trimStart(),m;const times=[];
    while((m=tag.exec(rest))){
      const tick=(+m[1]*60 + +m[2])*1000 + Number((m[3]||'').padEnd(3,'0'));
      if(!Number.isSafeInteger(tick))throw Error('LRC 时间码超出范围。');
      times.push(tick);rest=rest.slice(m[0].length).trimStart();
    }
    if(times.length){current={times,lines:[rest]};rows.push(current);}
    else if(current && !/^\s*\[\d+:/.test(line))current.lines.push(line);
    else throw Error('无法解析第 '+(i+1)+' 行 LRC 时间码。');
  }
  const byTime=new Map();
  for(const {times,lines} of rows)for(const t of times){
    const tick=t-offset, value=lines.join('\n');
    if(!byTime.has(tick))byTime.set(tick,[]);
    if(value.trim())byTime.get(tick).push(value);
  }
  const metadata={};
  for(const [key,tag] of Object.entries({title:'ti',artist:'ar',lyricist:'lyricist',composer:'composer',arranger:'arranger',producer:'producer'}))
    if(meta[tag])metadata[key]=meta[tag];
  // [by:] is the LRC editor; never promote it to performer or songwriter.
  const ticks=[...byTime.keys()].sort((a,b)=>a-b),cues=[],credits=[];let prefix=true;
  for(let i=0;i<ticks.length;i++){
    const t=ticks[i]/1000,start=Math.max(0,t),end=Math.min(duration,(ticks[i+1]??Infinity)/1000);
    const strings=[],labels=[];
    for(const group of byTime.get(ticks[i]))for(const text of group.split('\n')){
      if(prefix && header(text,meta)){
        labels.push(text);
        const role=creditRole(text);
        if(role){
          const keys=role[1]==='词曲'?['lyricist','composer']:[roleKeys[role[1]]];
          for(const k of keys)if(!metadata[k])metadata[k]=role[2].trim();
        }
      }else{prefix=false;strings.push(text);}
    }
    // The singing line takes the first frame at a shared timestamp.
    if(labels.length&&!strings.length&&end>start)credits.push({start,end,text:labels.join('\n')});
    if(t>duration+1e-6 || (strings.length && t>=duration))throw Error('LRC 时间码超出音轨：'+t+'s。');
    if(strings.length && end>start)cues.push({start,end,text:strings.join('\n')});
  }
  if(!cues.length)throw Error('原始 LRC 没有可用的时间戳歌词。');
  return {metadata,credits,cues};
}
export function lrcCues(bytes,duration){return lrcTracks(bytes,duration).cues;}

// Compare displayed cues, not model labels or derivative subtitle files.
export function compareLrc(sourceCues,renderedCues,{sourceIn,sourceOut}={}) {
  const issues=[];
  if(!Array.isArray(sourceCues)||!sourceCues.length||!sourceCues.every(valid)||
      !Array.isArray(renderedCues)||!Number.isFinite(sourceIn)||!Number.isFinite(sourceOut)||sourceIn<0||sourceOut<=sourceIn)
    return {ok:false,issues:['原始 LRC、成片字幕或选段边界无效。']};
  const required=sourceCues.filter(c=>c.start<sourceOut && c.end>sourceIn).map(c=>({
    start:Math.max(sourceIn,c.start)-sourceIn,end:Math.min(sourceOut,c.end)-sourceIn,text:c.text
  }));
  if(required.length!==renderedCues.length)issues.push('原始 LRC 要求 '+required.length+' 条，成片为 '+renderedCues.length+' 条。');
  const actual=new Map();let last=-1;
  for(const cue of renderedCues){
    if(!valid(cue)) {issues.push('成片含无效字幕。');continue;}
    const at=ms(cue.start);
    if(at<=last)issues.push('成片字幕起点重复或次序错误：'+cue.start+'s。');
    last=at;actual.set(at,cue);
  }
  for(const cue of required){
    const at=ms(cue.start),a=actual.get(at),source=((at+ms(sourceIn))/1000)+'s';
    if(!a){issues.push('缺少原 LRC 起点 '+source+' 的字幕。');continue;}
    actual.delete(at);
    if(compact(a.text)!==compact(cue.text))issues.push('与原 LRC 的文字或顺序不符：'+source+'。');
    if(ms(a.end)>ms(cue.end))issues.push('收词超过原 LRC 边界：'+source+'。');
  }
  for(const cue of actual.values())issues.push('成片含额外或移位的字幕：'+cue.start+'s。');
  return {ok:issues.length===0,issues};
}
