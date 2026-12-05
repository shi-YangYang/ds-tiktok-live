import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {inputFile} from './local.mjs';
import {decodeLrc,lrcTracks} from './lrc-source.mjs';

async function textFile(path) {
  const bytes = await readFile(await inputFile(path));
  return new TextDecoder('utf-8', {fatal:true}).decode(bytes).replace(/\r\n?/g, '\n');
}
const finite = Number.isFinite;
const epsilon = 1e-6; // absorb timestamp arithmetic, not a missed video frame
const validSpan = (start,end) => finite(start) && finite(end) && start >= 0 && end > start;
const clean = value => Math.round(value*1e6)/1e6;

function blockTime(s) {
  const m = /^(?:(\d+):)?(\d{2}):([0-5]\d)[.,](\d{3})$/.exec(s);
  if (!m || (m[1] && +m[2]>59)) throw Error('无效的字幕时间码：'+s);
  return (+m[1]||0)*3600 + +m[2]*60 + +m[3] + +m[4]/1000;
}

function readBlocks(text,format) {
  const blocks = text.split(/\n[ \t]*\n+/);
  if (format==='vtt'){
    if (!/^WEBVTT(?:[ \t]|\n|$)/.test(blocks[0])) throw Error('VTT 文件缺少 WEBVTT 标头。');
    blocks.shift(); // Header metadata is not cue text.
  }
  const cues=[];
  for (const block of blocks) {
    if (!block.trim()) continue;
    const lines=block.replace(/^\n+|\n+$/g,'').split('\n');
    if (format==='vtt' && /^(?:NOTE(?:[ \t]|$)|STYLE$|REGION$)/.test(lines[0])) continue;
    const i=lines[0].includes('-->')?0:1; // optional SRT number or VTT cue identifier
    const row=/^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines[i]??'');
    if (!row) throw Error('字幕块缺少时间范围：'+lines[0]);
    const start=blockTime(row[1]),end=blockTime(row[2]),value=lines.slice(i+1).join('\n');
    if (!validSpan(start,end)||!value.trim()) throw Error('字幕范围无效或字幕为空：'+lines[i]);
    cues.push({start:clean(start),end:clean(end),text:value});
  }
  return cues;
}

export async function captionImport(args) {
  if(args.length<1||args.length>2)throw Error('用法：caption_import <LRC/SRT/VTT 或同内容 TXT> [音轨时长秒]');
  const [file,length]=args, duration=length===undefined?undefined:Number(length);
  if(length!==undefined&&(!finite(duration)||duration<=0))throw Error('音轨时长须为有限正数（秒）。');
  const ext=extname(file).slice(1).toLowerCase(), bytes=await readFile(await inputFile(file));
  const text=ext==='lrc'||ext==='txt'?decodeLrc(bytes):new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\r\n?/g,'\n');
  let format=ext;
  if(ext==='txt'){
    if(/^WEBVTT(?:[ \t]|\n|$)/.test(text))format='vtt';
    else if(/^\s*\[\d+:[0-5]\d/m.test(text))format='lrc';
    else if(text.includes('-->'))format='srt';
    else throw Error('TXT 没有可识别的字幕时间码；请提供带时间码的 LRC、SRT 或 VTT。');
  }
  if(!['lrc','srt','vtt'].includes(format))throw Error('支持 LRC、SRT、VTT，以及同内容的 TXT。');
  const tracks=format==='lrc'?lrcTracks(text,duration):null;
  const captions=tracks?tracks.cues:readBlocks(text,format);
  if(!captions.length)throw Error('没有可导入的带时间码字幕。');
  if(duration!==undefined && captions.some(c=>c.end>duration+epsilon))throw Error('字幕时间超出给定音轨时长。');
  return {format,captions,...(tracks?{metadata:tracks.metadata,credits:tracks.credits}:{})};
}

export async function timelineValidate(args) {
  if(args.length!==1)throw Error('用法：timeline_validate <timeline.json>');
  const file=await textFile(args[0]);let t;
  try{t=JSON.parse(file);}catch(e){return {ok:false,issues:['不能解析时间线 JSON：'+e.message]};}
  if(!t||typeof t!=='object'||Array.isArray(t))return {ok:false,issues:['时间线须为 JSON 对象。']};
  const issues=[],duration=t.duration;
  const issue=(path,message)=>issues.push(path+': '+message);
  if(!finite(duration)||duration<=0)issue('duration','须为成片总时长（有限正数，秒）。');
  const sourceIn=t.sourceIn===undefined?0:t.sourceIn;
  if(!finite(sourceIn)||sourceIn<0)issue('sourceIn','须为非负的源音轨秒数。');
  if(t.sourceOut!==undefined){
    if(!validSpan(sourceIn,t.sourceOut))issue('sourceOut','须为大于 sourceIn 的有限源时间。');
    else if(finite(duration)&&Math.abs((t.sourceOut-sourceIn)-duration)>epsilon)issue('sourceOut','选段长 '+clean(t.sourceOut-sourceIn)+'s，与成片 '+duration+'s 不符。');
  }
  const inspect=(rows,name)=>{
    const shots=name==='shots';
    if(!Array.isArray(rows)||(!rows.length&&shots)){issue(name,shots?'需要按播放顺序排列的非空镜头列表。':'须为单轨字幕数组。');return;}
    let frontier=0;
    rows.forEach((r,i)=>{
      const path=name+'['+i+']';
      if(!r||!validSpan(r.start,r.end)){issue(path,'需要 0 ≤ start < end 的有限秒数。');return;}
      if(finite(duration)&&r.end>duration+epsilon)issue(path+'.end',r.end+'s 超出成片 '+duration+'s。');
      if(r.start<frontier-epsilon)issue(path+'.start','与前一段重叠或次序错误：'+r.start+'s < '+frontier+'s。');
      if(shots&&r.start>frontier+epsilon)issue(path+'.start','镜头之间有空档：'+frontier+'–'+r.start+'s。');
      frontier=Math.max(frontier,r.end);
      if(shots&&r.contacts!==undefined){
        if(!Array.isArray(r.contacts))issue(path+'.contacts','须为成片秒数数组。');
        else r.contacts.forEach((v,j)=>{if(!finite(v)||v<r.start||v>=r.end)issue(path+'.contacts['+j+']','接触帧须落在镜头 ['+r.start+', '+r.end+') 秒内。');});
      }
      if(!shots&&(typeof r.text!=='string'||!r.text.trim()))issue(path+'.text','需要非空字幕原文。');
    });
    if(shots&&finite(duration)&&frontier<duration-epsilon)issue('shots','结尾 '+frontier+'–'+duration+'s 没有镜头。');
  };
  inspect(t.shots,'shots');
  if(t.captions!==undefined)inspect(t.captions,'captions');
  return {ok:issues.length===0,issues};
}
