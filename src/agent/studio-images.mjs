// Original raster bytes live outside the workspace exposed as project files.
// Only small admission receipts belong in the session JSON and polling responses.
import {randomUUID} from 'node:crypto';
import {mkdir,rm,writeFile,lstat,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {videoPath} from '../video/video-files.mjs';

const one=8*1024*1024,total=16*1024*1024,allowed=new Set(['image/png','image/jpeg','image/webp']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const dims=(w,h)=>w>0&&h>0&&w*h<=64*1024*1024;
function format(b){
  const tag=(at,n)=>b.toString('latin1',at,at+n);
  if(b.length>=45&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.readUInt32BE(8)===13&&tag(12,4)==='IHDR'&&dims(b.readUInt32BE(16),b.readUInt32BE(20))){
    let data=false;
    for(let i=33;i+12<=b.length;){
      const n=b.readUInt32BE(i),kind=tag(i+4,4);i+=12+n;
      if(i>b.length)break;
      if(kind==='IDAT'&&n)data=true;
      if(kind==='IEND')return n===0&&data&&i===b.length?'image/png':null;
    }
  }
  if(b.length>=20&&b.readUInt16BE(0)===0xffd8&&b.readUInt16BE(b.length-2)===0xffd9){
    let size=false;
    for(let i=2;i+4<b.length;){
      if(b[i++]!==0xff)break;while(b[i]===0xff)i++;
      const marker=b[i++];if(i+2>b.length)break;const n=b.readUInt16BE(i);
      if(n<2||i+n>b.length)break;
      if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)&&n>=8)size=dims(b.readUInt16BE(i+3),b.readUInt16BE(i+5));
      if(marker===0xda&&size)return 'image/jpeg';
      i+=n;
    }
  }
  if(b.length>=24&&tag(0,4)==='RIFF'&&b.readUInt32LE(4)===b.length-8&&tag(8,4)==='WEBP'){
    let size=true,hasPixels=false;
    for(let i=12;i+8<=b.length;){
      const k=tag(i,4),n=b.readUInt32LE(i+4),p=i+8;i=p+n+(n%2);
      if(i>b.length)return null;
      if(k==='VP8X'&&n>=10)size&&=dims(1+b.readUIntLE(p+4,3),1+b.readUIntLE(p+7,3));
      if(k==='VP8 '&&n>=10&&b[p+3]===157&&b[p+4]===1&&b[p+5]===42)hasPixels=dims(b.readUInt16LE(p+6)&16383,b.readUInt16LE(p+8)&16383);
      if(k==='VP8L'&&n>=5&&b[p]===47){const d=b.readUInt32LE(p+1);hasPixels=dims(1+(d&16383),1+((d>>>14)&16383));}
      if(k==='ANMF'&&n>16)hasPixels=dims(1+b.readUIntLE(p+6,3),1+b.readUIntLE(p+9,3));
    }
    if(size&&hasPixels)return 'image/webp';
  }
  return null;
}
function known(job,id){
  if(typeof id!=='string'||!uuid.test(id))throw Error('这张图片不在当前会话中。');
  const found=job.messages.flatMap(m=>m.role==='user'?m.images||[]:[]).find(i=>i.id===id);
  if(!found||!allowed.has(found.mimeType))throw Error('这张图片不在当前会话中。');
  return found;
}
export function takeImages(job,entries){
  if(entries===undefined)return [];
  if(!Array.isArray(entries)||entries.length>4)throw Error('每条消息最多附四张图片。');
  let bytes=0;return entries.map(e=>{
    if(!e||typeof e!=='object'||Array.isArray(e))throw Error('图片附件无效。');
    if(Object.hasOwn(e,'id')){
      if(Object.keys(e).length!==1)throw Error('历史图片引用无效。');
      const meta=known(job,e.id);if((bytes+=meta.bytes)>total)throw Error('附件合计超过 16 MiB。');return {meta};
    }
    if(!allowed.has(e.mimeType)||typeof e.name!=='string'||!e.name.trim()||e.name.length>180||/[\x00-\x1f\x7f/\\]/.test(e.name))throw Error('图片必须为 PNG、JPEG 或 WebP 文件。');
    if(typeof e.data!=='string'||!e.data.length||e.data.length>Math.ceil(one/3)*4)throw Error('单张图片须在 8 MiB 以内。');
    const b=Buffer.from(e.data,'base64');
    if(b.length>one||(bytes+=b.length)>total)throw Error('单张图片不能超过 8 MiB，附件合计不能超过 16 MiB。');
    if(b.toString('base64')!==e.data||format(b)!==e.mimeType)throw Error('图片数据、尺寸或声明的格式不正确。');
    return {meta:{id:randomUUID(),name:e.name,mimeType:e.mimeType,bytes:b.length},buffer:b};
  });
}
export async function saveImages(root,items){
  if(!items.some(i=>i.buffer))return;
  await mkdir(root,{recursive:true,mode:0o700});const made=[];
  try{for(const {meta,buffer} of items){if(!buffer)continue;const f=await videoPath(root,meta.id,{write:true});made.push(f);await writeFile(f,buffer,{flag:'wx',mode:0o600});}}
  catch(e){await Promise.all(made.map(f=>rm(f,{force:true})));throw e;}
}
export async function imagePath(root,job,id){
  const meta=known(job,id),path=await videoPath(root,meta.id),s=await lstat(path);
  if(s.nlink!==1||s.size!==meta.bytes||s.size>one)throw Error('会话图片已丢失或被替换。');
  return {path,meta};
}
export async function sdkImagePrompt(root,job,prompt,images){
  if(!images?.length)return prompt;
  const blocks=[{type:'text',text:prompt}];
  for(const meta of images){
    const item=await imagePath(root,job,meta.id),b=await readFile(item.path);
    if(format(b)!==item.meta.mimeType)throw Error('会话图片已损坏。');
    blocks.push({type:'image',data:b.toString('base64'),mimeType:item.meta.mimeType,name:item.meta.name});
  }
  return blocks;
}
