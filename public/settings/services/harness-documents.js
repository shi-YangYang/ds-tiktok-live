// Read only the session document the user picked; this never contacts the model.
export async function readSessionTextFile(id,path,maxBytes){
  const res=await fetch('/api/agent/file?'+new URLSearchParams({id,path}),{headers:{'X-DS-Agent':'1'}});
  if(!res.ok)throw Error('未能读取这份会话文档。');
  const reader=res.body.getReader(),chunks=[];let size=0;
  try{
    for(;;){
      const {value,done}=await reader.read();if(done)break;
      size+=value.byteLength;
      if(size>maxBytes){await reader.cancel();throw Error('文档超过 256 KiB，请从工作区读取。');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  return new File(chunks,path,{type:'text/plain'});
}
