// User uploads establish provenance; derived captions in the working directory do not.
import {createHash} from 'node:crypto';
import {readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {videoRead} from './video-files.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function ensureLrcInputs(dir,job){
  if(job.lrcInputs!=null)return;
  let list;
  try{list=await readdir(join(dir,'assets'),{withFileTypes:true});}catch(e){if(e.code!=='ENOENT')throw e;list=[];}
  // Older upload receipts had no hash. Migrate only the uploader's UUID-prefixed
  // files, not captions written by Flash or copied out of an installed Skill.
  const inputs={};
  for(const row of list){
    const path='assets/'+row.name;
    if(row.isFile()&&/^[a-f0-9]{8}-.+\.lrc$/iu.test(row.name)&&!job.materials?.some(m=>m.path===path))
      inputs[path]=hash(await videoRead(dir,path));
  }
  job.lrcInputs??=inputs;
}
export async function recordLrcInput(dir,job,path){
  if(/\.lrc$/iu.test(path))job.lrcInputs[path]=hash(await videoRead(dir,path));
}
export async function snapshotLrcInputs(dir,job){
  await ensureLrcInputs(dir,job);
  return Promise.all(Object.entries(job.lrcInputs).map(async ([path,expected])=>{
    let bytes;
    try{bytes=await videoRead(dir,path);}catch(e){throw Error('无法读取原始 LRC，请在素材里重新添加：'+path,{cause:e});}
    if(hash(bytes)!==expected)throw Error('原始 LRC 已在素材管理以外被改写，请在素材里替换后再制作：'+path);
    return {path,bytes};
  }));
}
// Only the user's explicit source range can narrow the required cues.
export function requestedLrcClip(prompt){
  const match=String(prompt).match(/^\s*(?:选段\s*[:：]?\s*|--clip\s+)(\d+(?:\.\d+)?)\s*(?:[-–—至到]|\s)\s*(\d+(?:\.\d+)?)\s*(?:秒|s)?\s*$/imu);
  if(!match)return;
  const sourceIn=Number(match[1]),sourceOut=Number(match[2]);
  if(sourceOut<=sourceIn)throw Error('选段的结束时间必须晚于开始时间。');
  return {sourceIn,sourceOut};
}
