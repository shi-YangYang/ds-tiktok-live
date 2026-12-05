import {useCallback,useEffect,useRef,useState} from 'react';
import {App} from 'antd';
export const videoHeaders={'X-DS-Video':'1'};
export async function videoRequest(route,data){
  const response=await fetch('/api/video/'+route,data===undefined?{headers:videoHeaders,cache:'no-store'}:{method:'POST',headers:{...videoHeaders,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();if(!response.ok)throw Error(result.error||'视频任务请求失败。');return result;
}
export function useVideoAgent(active){
  const [state,setState]=useState(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),selected=useRef(''),mounted=useRef(true),sequence=useRef(0);const {message}=App.useApp();
  const refresh=useCallback(async()=>{const request=++sequence.current,id=selected.current;try{const value=await videoRequest('status'+(id?'?id='+id:''));if(mounted.current&&request===sequence.current&&id===selected.current){setState(value);setError('');}return value;}catch(e){if(mounted.current&&request===sequence.current&&id===selected.current)setError(e.message);}},[]);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  useEffect(()=>{if(!active)return;void refresh();const timer=setInterval(()=>void refresh(),1500);return ()=>clearInterval(timer);},[active,refresh]);
  const run=useCallback(async(key,action)=>{setBusy(key);try{const value=await action();await refresh();return value;}catch(e){message.error(e.message);return null;}finally{if(mounted.current)setBusy('');}},[message,refresh]);
  const select=useCallback(id=>{selected.current=id;void refresh();},[refresh]);
  const create=useCallback(()=>run('create',async()=>{const job=await videoRequest('create',{});selected.current=job.id;return job;}),[run]);
  return {state,busy,error,run,refresh,select,create};
}
export async function videoFile(id,path){const response=await fetch('/api/video/file?id='+encodeURIComponent(id)+'&path='+encodeURIComponent(path),{headers:videoHeaders});if(!response.ok)throw Error((await response.json()).error||'文件读取失败。');return URL.createObjectURL(await response.blob());}
export function uploadVideo(id,file,{onProgress,onSuccess,onError}){
  const xhr=new XMLHttpRequest();xhr.open('POST','/api/video/upload?id='+encodeURIComponent(id));for(const[k,v]of Object.entries({...videoHeaders,'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name)}))xhr.setRequestHeader(k,v);
  xhr.upload.onprogress=e=>e.lengthComputable&&onProgress?.({percent:e.loaded/e.total*100});xhr.onload=()=>{try{const data=JSON.parse(xhr.responseText);if(xhr.status!==200)throw Error(data.error);onSuccess?.(data);}catch(e){onError?.(e);}};xhr.onerror=()=>onError?.(Error('素材上传中断。'));xhr.send(file);return {abort:()=>xhr.abort()};
}
