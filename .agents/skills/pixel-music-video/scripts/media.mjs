import {open, unlink, rmdir} from 'node:fs/promises';
import {join, posix} from 'node:path';
import {inputFile, newDirectory, mediaArgs, runBinary} from './local.mjs';

const numeric = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
function rate(value) {
  const [n, d] = (value || '').split('/').map(Number);
  return n > 0 && d > 0 ? n / d : null;
}
const seconds = value => Number(value.toFixed(6));
const withFields = 'format=format_name,start_time,duration:stream=index,codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,sample_rate,channels,start_time,duration:stream_disposition=attached_pic';
async function inspect(file, path) {
  const meta = JSON.parse(await runBinary('ffprobe', ['-v','error','-show_entries',withFields,'-of','json',...mediaArgs(file)]));
  const streams = (meta.streams || []).map(s => ({
    index: s.index, type: s.codec_type, codec: s.codec_name,
    startTime:numeric(s.start_time), duration:numeric(s.duration),
    ...(s.codec_type === 'video' ? {width:s.width,height:s.height,fps:rate(s.avg_frame_rate)??rate(s.r_frame_rate),attachedPicture:!!s.disposition?.attached_pic} : {}),
    ...(s.codec_type === 'audio' ? {sampleRate:numeric(s.sample_rate),channels:s.channels} : {})
  }));
  return {path,format:meta.format?.format_name??null,duration:numeric(meta.format?.duration),startTime:numeric(meta.format?.start_time),streams};
}

export async function mediaInspect(args) {
  if (args.length !== 1) throw Error('用法：media_inspect <工程内媒体路径>');
  return inspect(await inputFile(args[0]), args[0]);
}

// Locate an actual presentation timestamp, not round(t * averageFPS).
// Seeking the input first means we normally inspect only the surrounding GOP.
// A short lookahead allows reordered pictures to be decoded before checking PTS.
async function findFrame(file,index,absolute,streamStart) {
  for (const from of [...new Set([Math.max(streamStart,absolute-.25),streamStart])]) {
    const interval = from.toFixed(6)+'%'+(absolute+1).toFixed(6);
    const raw=await runBinary('ffprobe',['-v','error','-select_streams',String(index),'-read_intervals',interval,
      '-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',...mediaArgs(file)]);
    let best=-Infinity;
    for(const frame of JSON.parse(raw).frames || []){
      const t=numeric(frame.best_effort_timestamp_time);
      if(t!==null && t<=absolute+0.0000006 && t>best)best=t;
    }
    if(Number.isFinite(best))return best;
  }
  throw Error('此时间没有可验证的视频帧。');
}
async function validPng(path) {
  const f=await open(path,'r');
  try {const h=Buffer.alloc(8);await f.read(h);if(!h.equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('抽帧未得到 PNG。');}
  finally{await f.close();}
}

export async function videoExtractFrames(args) {
  if(args.length<3)throw Error('用法：video_extract_frames <工程内视频> <新目录> <秒数> [秒数…]');
  const [path,destination,...rawTimes]=args;
  const times=rawTimes.map(s=>{
    if(typeof s!=='string'||!s.trim()||!Number.isFinite(Number(s))||Number(s)<0)throw Error('抽帧时间须为非负的有限秒数。');
    return Number(s);
  });
  const file=await inputFile(path),info=await inspect(file,path);
  const video=info.streams.find(s=>s.type==='video'&&!s.attachedPicture);
  if(!video)throw Error('素材没有可抽取的画面轨道。');
  const base=info.startTime??0,start=video.startTime??base;
  const end=video.duration!==null ? start-base+video.duration : info.duration;
  if(!(end>0)||times.some(t=>t<start-base-.0000006||t>=end||info.duration!==null&&t>=info.duration))
    throw Error('请求时间超出视频轨道范围；结尾本身不是一帧。');
  const folder=await newDirectory(destination),owned=[],frames=[];
  try {
    for(const [i,requested] of times.entries()){
      const pts=await findFrame(file,video.index,base+requested,start), actual=seconds(pts-base);
      const name='frame-'+String(i+1).padStart(3,'0')+'.png',out=join(folder,name);owned.push(out);
      // Request one microsecond before the decoded timestamp to tolerate display
      // rounding. FFmpeg accurate input seeking discards preceding pictures.
      const seek=Math.max(0,pts-base-.000001).toFixed(6);
      await runBinary('ffmpeg',['-nostdin','-v','error','-n','-ss',seek,...mediaArgs(file),'-map','0:'+video.index,
        '-an','-sn','-dn','-frames:v','1','-c:v','png','-f','image2','-update','1',out]);
      await validPng(out);
      frames.push({requested,actual,path:posix.join(destination,name)});
    }
    return {video:path,frames};
  } catch(error) {
    for(const p of owned)await unlink(p).catch(()=>{});
    await rmdir(folder).catch(()=>{});
    throw error;
  }
}
