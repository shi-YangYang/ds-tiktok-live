export const imageAccept='image/png,image/jpeg,image/webp';
const allowed=new Set(imageAccept.split(','));
const mib=1024*1024;

export function validatedImageDraft(current,files){
  const added=Array.from(files);
  if(current.length+added.length>4)throw Error('每条消息最多添加 4 张图片。');
  for(const f of added){
    if(!allowed.has(f.type))throw Error('支持 PNG、JPEG 和 WebP 图片。');
    if(!f.size||f.size>8*mib)throw Error('图片不能为空，单张不能超过 8 MiB。');
  }
  if([...current.map(i=>i.file),...added].reduce((n,f)=>n+f.size,0)>16*mib)throw Error('每条消息的图片总量不能超过 16 MiB。');
  return [...current,...added.map(file=>({localId:crypto.randomUUID(),file,name:file.name||'粘贴的图片'}))];
}

function imageData(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=reader.onabort=()=>reject(Error('图片未能读取，请重新选择。'));
    reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
    reader.readAsDataURL(file);
  });
}

// Only the send action encodes local files. Retries use the current session's stored IDs.
export const imageInputs=images=>Promise.all(images.map(async image=>image.file?
  {name:image.name,mimeType:image.file.type,data:await imageData(image.file)}:{id:image.id}));

export async function readMessageImage(id,image,signal){
  const res=await fetch('/api/agent/image?'+new URLSearchParams({id,image}),{signal,headers:{'X-DS-Agent':'1'}});
  if(!res.ok)throw Error('图片读取失败。');
  const blob=await res.blob();
  if(!allowed.has(blob.type))throw Error('图片格式不可预览。');
  return blob;
}
