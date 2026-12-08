import {mkdir,lstat,readFile,writeFile,readdir,rename,rm} from 'node:fs/promises';
import {join,extname,dirname,resolve,relative,isAbsolute} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
export function videoRelative(value){
  if(typeof value!=='string'||!value||value.length>240||/[\x00-\x1f\\:]/.test(value)||isAbsolute(value)||value.split('/').some(p=>!p||p==='.'||p==='..'||p.startsWith('.')))throw Error('请使用工程内的相对文件路径。');
  return value;
}
export async function videoPath(root,name,{write=false}={}){
  videoRelative(name);let current=resolve(root);const rootStat=await lstat(current);if(rootStat.isSymbolicLink()||!rootStat.isDirectory())throw Error('工程目录不能是链接或特殊文件。');const parts=name.split('/');
  for(let i=0;i<parts.length;i++){
    current=join(current,parts[i]);let s;
    try{s=await lstat(current);}catch(e){if(e.code!=='ENOENT'||!write)throw e;if(i<parts.length-1)await mkdir(current,{mode:0o700});continue;}
    if(s.isSymbolicLink()||(i<parts.length-1?!s.isDirectory():!s.isFile()||(write&&s.nlink>1)))throw Error('不支持链接或特殊文件。');
  }
  if(isAbsolute(relative(root,current))||relative(root,current).startsWith('..'))throw Error('文件不在工程内。');
  return current;
}
export async function videoRead(root,name){return readFile(await videoPath(root,name));}
export async function videoWrite(root,name,content){
  const p=await videoPath(root,name,{write:true});await writeFile(p,content,{mode:0o600,flag:'w'});return {path:name,bytes:Buffer.byteLength(content)};
}
export async function videoList(root,prefix='',depth=0){
  const folder=join(root,prefix),info=await lstat(folder);if(info.isSymbolicLink()||!info.isDirectory())throw Error('工程目录不能是链接或特殊文件。');
  const out=[];
  for(const row of await readdir(folder,{withFileTypes:true})){if(row.name.startsWith('.')||row.name.endsWith('.upload')||row.isSymbolicLink()||['node_modules','__pycache__'].includes(row.name))continue;
    const name=prefix?prefix+'/'+row.name:row.name;
    try{if(row.isDirectory())out.push(...await videoList(root,name,depth+1));else if(row.isFile()){const s=await lstat(join(root,name));if(s.isFile()&&!s.isSymbolicLink())out.push({path:name,bytes:s.size,modifiedAt:s.mtimeMs});}}catch(e){if(e.code!=='ENOENT')throw e;} // A file can be removed between listing and stat.
  }return out;
}
export const videoAssetExtensions=['.png','.jpg','.jpeg','.webp','.mp3','.wav','.m4a','.txt','.md','.json','.lrc','.srt','.vtt'];
export async function videoUpload(root,name,stream){
  if(typeof name!=='string'||!videoAssetExtensions.includes(extname(name).toLowerCase()))throw Error('支持图片、音频、文字和 LRC/SRT/VTT 字幕。');
  const safe=name.replace(/[^\p{L}\p{N}_. -]/gu,'_').slice(-100),id=randomUUID().slice(0,8),path='assets/'+id+'-'+safe;
  return storeUpload(root,path,stream);
}
export async function videoReplace(root,path,name,stream){
  if(!path?.startsWith('assets/')||!videoAssetExtensions.includes(extname(path).toLowerCase())||extname(name||'').toLowerCase()!==extname(path).toLowerCase())throw Error('替换素材须使用相同文件类型。');
  await videoPath(root,path);return storeUpload(root,path,stream);
}
async function storeUpload(root,path,stream){
  const file=await videoPath(root,path,{write:true}),temp=file+'.'+randomUUID()+'.upload';
  try{
    await pipeline(Readable.from(stream),createWriteStream(temp,{mode:0o600,flags:'wx'}));
    const {size}=await lstat(temp);if(!size)throw Error('素材文件为空。');
    await rename(temp,file);return {path,bytes:size};
  }finally{await rm(temp,{force:true});}
}
export async function videoJSON(file,value){const temp=file+'.'+randomUUID()+'.tmp';try{await writeFile(temp,JSON.stringify(value),{mode:0o600});await rename(temp,file);}finally{await rm(temp,{force:true});}}
