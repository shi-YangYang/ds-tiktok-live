import {mkdir,lstat,readFile,writeFile,readdir,rename,rm} from 'node:fs/promises';
import {join,extname,dirname,resolve,relative,isAbsolute} from 'node:path';
import {randomUUID} from 'node:crypto';
export const VIDEO_FILE_LIMIT=100*1024*1024;
export function videoRelative(value){
  if(typeof value!=='string'||!value||value.length>240||/[\x00-\x1f\\:]/.test(value)||isAbsolute(value)||value.split('/').some(p=>!p||p==='.'||p==='..'||p.startsWith('.')))throw Error('请使用工程内的相对文件路径。');
  return value;
}
export async function videoPath(root,name,{write=false}={}){
  videoRelative(name);let current=resolve(root);const parts=name.split('/');
  for(let i=0;i<parts.length;i++){
    current=join(current,parts[i]);let s;
    try{s=await lstat(current);}catch(e){if(e.code!=='ENOENT'||!write)throw e;if(i<parts.length-1)await mkdir(current,{mode:0o700});continue;}
    if(s.isSymbolicLink()||(i<parts.length-1?!s.isDirectory():!s.isFile()))throw Error('不支持链接或特殊文件。');
  }
  if(isAbsolute(relative(root,current))||relative(root,current).startsWith('..'))throw Error('文件不在工程内。');
  return current;
}
export async function videoRead(root,name,limit=1024*1024){const p=await videoPath(root,name),s=await lstat(p);if(s.size>limit)throw Error('文件超过读取限制。');return readFile(p);}
export async function videoWrite(root,name,content){
  if(Buffer.byteLength(content)>2*1024*1024)throw Error('单个代码文件不能超过 2 MiB。');
  const p=await videoPath(root,name,{write:true});await writeFile(p,content,{mode:0o600,flag:'w'});return {path:name,bytes:Buffer.byteLength(content)};
}
export async function videoList(root,prefix='',depth=0){
  if(depth>5)return [];const out=[];
  for(const row of await readdir(join(root,prefix),{withFileTypes:true})){if(row.name.startsWith('.')||row.isSymbolicLink())continue;
    const name=prefix?prefix+'/'+row.name:row.name;
    if(row.isDirectory())out.push(...await videoList(root,name,depth+1));else if(row.isFile()){const s=await lstat(join(root,name));out.push({path:name,bytes:s.size});}
    if(out.length>200)break;
  }return out;
}
export async function videoUpload(root,name,stream){
  const allowed=['.png','.jpg','.jpeg','.webp','.mp3','.wav','.m4a','.txt','.md','.json'];
  if(typeof name!=='string'||!allowed.includes(extname(name).toLowerCase()))throw Error('支持图片、音频和文字资料。');
  const safe=name.replace(/[^\p{L}\p{N}_. -]/gu,'_').slice(-100),id=randomUUID().slice(0,8),path='assets/'+id+'-'+safe;
  const file=await videoPath(root,path,{write:true});const chunks=[];let size=0;
  for await(const b of stream){size+=b.length;if(size>VIDEO_FILE_LIMIT)throw Error('单个素材不能超过 100 MiB。');chunks.push(b);}
  if(!size)throw Error('素材文件为空。');await writeFile(file,Buffer.concat(chunks),{mode:0o600,flag:'wx'});return {path,bytes:size};
}
export async function videoJSON(file,value){const temp=file+'.'+randomUUID()+'.tmp';try{await writeFile(temp,JSON.stringify(value),{mode:0o600});await rename(temp,file);}finally{await rm(temp,{force:true});}}
