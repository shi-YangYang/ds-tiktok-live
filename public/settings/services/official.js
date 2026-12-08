import {useCallback,useEffect,useRef,useState} from 'react';
import {App} from 'antd';
import {nativeWindow} from './desktop';
export const officialHeaders={'X-DS-Official':'1'};
export async function officialRequest(route,data){
  const response=await fetch('/api/official-cli/'+route,data===undefined?{headers:officialHeaders,cache:'no-store'}:{method:'POST',headers:{...officialHeaders,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();if(!response.ok)throw Error(result.error||'操作未完成。');return result;
}
export const automationKnowledge={read:()=>officialRequest('knowledge'),save:systemPrompt=>officialRequest('knowledge',{systemPrompt})};
export function uploadOfficial(file,kind,{onProgress,onSuccess,onError}){
  const xhr=new XMLHttpRequest();xhr.open('POST','/api/official-cli/files');
  for(const[k,v]of Object.entries({...officialHeaders,'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name),'X-File-Kind':kind}))xhr.setRequestHeader(k,v);
  xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress?.({percent:e.loaded/e.total*100});};
  xhr.onload=()=>{try{const result=JSON.parse(xhr.responseText);if(xhr.status!==200)throw Error(result.error||'文件上传失败。');onSuccess?.(result);}catch(e){onError?.(e);}};
  xhr.onerror=()=>onError?.(Error('文件上传连接中断。'));xhr.send(file);return {abort:()=>xhr.abort()};
}
export function officialLink(url){
  try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&['douyin.com','open-douyin.com','douyinpic.com','douyincdn.com','douyinstatic.com','draftstatic.com','byteimg.com','bytedance.com','amemv.com','volces.com','volccdn.com','ibytedtos.com'].some(d=>u.hostname===d||u.hostname.endsWith('.'+d));}catch{return false;}
}
export function openOfficialLink(url){
  if(!officialLink(url))return;
  if(nativeWindow)location.assign('/desktop-ui/open-official-link?url='+encodeURIComponent(url));
  else window.open(url,'_blank','noopener,noreferrer');
}
export function useOfficialCli(active){
  const {message}=App.useApp(),[state,setState]=useState(null),[catalog,setCatalog]=useState(null),[busy,setBusy]=useState('');
  const lock=useRef(false),mounted=useRef(true);
  useEffect(()=>()=>{mounted.current=false;},[]);
  const refresh=useCallback(async()=>{const next=await officialRequest('status');if(mounted.current)setState(next);return next;},[]);
  useEffect(()=>{
    if(!active)return;let alive=true;
    void Promise.all([refresh(),officialRequest('catalog')]).then(([,c])=>{if(alive)setCatalog(c);}).catch(e=>message.error(e.message));
    const timer=setInterval(()=>{if(lock.current||state?.resource?.phase==='downloading')void refresh().catch(()=>{});},2000);
    return ()=>{alive=false;clearInterval(timer);};
  },[active,state?.resource?.phase,refresh,message]);
  const run=useCallback(async(route,data={},quiet=false)=>{
    if(lock.current)return;lock.current=true;setBusy(route);
    try{return await officialRequest(route,data);}
    catch(e){if(!quiet)message.error(e.message);throw e;}
    finally{lock.current=false;if(mounted.current)setBusy('');await refresh().catch(()=>{});}
  },[refresh,message]);
  return {state,catalog,busy,run,refresh};
}
