import {useCallback,useEffect,useRef,useState} from 'react';
import {imageInputs} from './harness-images';
import {App} from 'antd';
export const videoHeaders={'X-DS-Video':'1'};
const workspaceRequest=(base,headers)=>async(route,data)=>{
  const response=await fetch(base+route,data===undefined?{headers,cache:'no-store'}:{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await response.json();if(!response.ok)throw Object.assign(Error(result.error||'操作失败。'),{code:result.code});return result;
};
export const videoRequest=workspaceRequest('/api/video/',videoHeaders);
const agentHeaders={'X-DS-Agent':'1'},agentRequest=workspaceRequest('/api/agent/',agentHeaders);
export function useVideoAgent(active){return useWorkspace(active,false);}
export function useStudioAgent(active){return useWorkspace(active,true);}
function useWorkspace(active,studio){
  const request=studio?agentRequest:videoRequest;
  const [state,setState]=useState(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),selected=useRef(''),mounted=useRef(true),sequence=useRef(0);const {message}=App.useApp();
  const [uploading,setUploading]=useState(0);
  // Before the first real session exists, a choice belongs only to this draft.
  // Never inherit a previous conversation's elevated access when creating another one.
  const [draftAccess,setDraftAccess]=useState(null);
  const [draftReasoning,setDraftReasoning]=useState(null);
  const reasoning=state?.job?state.job.reasoning:draftReasoning;
  const accessOptions=state?.permission?.options||[];
  const accessMode=state?.job?.permissionPreset||(!state?.job&&draftAccess?.permissionPreset)||state?.permission?.defaultPreset;
  const refresh=useCallback(async()=>{let ticket=++sequence.current,id=selected.current;
    for(let attempt=0;attempt<2;attempt++)try{const value=await request('status'+(id?'?id='+encodeURIComponent(id):''));if(mounted.current&&ticket===sequence.current&&id===selected.current){selected.current=value.job?.id||'';setState(value);setError('');}return value;}catch(e){
      if(!mounted.current||ticket!==sequence.current||id!==selected.current)return;
      if(['VIDEO_PROJECT_MISSING','AGENT_SESSION_MISSING'].includes(e.code)&&id){selected.current='';id='';ticket=++sequence.current;continue;}setError(e.message);return;
    }
  },[request]);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const pollMs=studio&&state?.active?400:1500;
  useEffect(()=>{if(!active)return;let alive=true,timer;const poll=async()=>{await refresh();if(alive)timer=setTimeout(poll,pollMs);};void poll();
    return ()=>{alive=false;clearTimeout(timer);};},[active,refresh,pollMs]);
  const run=useCallback(async(key,action)=>{setBusy(key);try{const value=await action();await refresh();return value;}catch(e){message.error(e.message);return null;}finally{if(mounted.current)setBusy('');}},[message,refresh]);
  const select=useCallback(id=>{selected.current=id;void refresh();},[refresh]);
  const changeAccess=useCallback(async(preset,confirmed=false)=>{
    if(!studio||busy||state?.active||!state?.permission?.options.includes(preset))return false;
    const id=selected.current;
    if((state.job?.id||'')!==id)return false;
    if(!id){setDraftAccess({permissionPreset:preset,confirmed});return true;}
    return !!await run('permission',()=>request('sessions/permission',{id,preset,confirmed}));
  },[studio,busy,state,run,request]);
  const changeReasoning=useCallback(async(model,value)=>{
    if(!studio||busy||state?.active||!state||(state.job?.id||'')!==selected.current)return;
    if(!selected.current){setDraftReasoning(value==='default'?null:{model,value});return;}
    await run('reasoning',()=>request('sessions/reasoning',{id:selected.current,model,value}));
  },[studio,busy,state,request,run]);
  const makeSession=useCallback(async(workspacePath)=>{
    const body=studio&&typeof workspacePath==='string'&&workspacePath?{workspacePath}:{};
    if(studio&&!selected.current&&draftAccess)Object.assign(body,draftAccess);
    if(studio&&!selected.current&&draftReasoning)body.reasoning=draftReasoning;
    const job=await request('create',body);selected.current=job.id;
    if(studio){setDraftAccess(null);setDraftReasoning(null);}
    return job;
  },[request,studio,draftAccess,draftReasoning]);
  const create=useCallback(workspacePath=>run('create',()=>makeSession(workspacePath)),[run,makeSession]);
  const remove=useCallback(id=>run('remove-project',async()=>{const result=await request(studio?'sessions/remove':'projects/remove',{id});if(selected.current===id)selected.current='';return result;}),[run,request,studio]);
  const send=useCallback((prompt,{images=[],owner,onCreate}={})=>run('send',async()=>{
    const current=selected.current;
    if(owner&&owner!==(current||'new'))throw Error('当前会话已变更，请确认后再发送。');
    const blocks=studio&&images.length?await imageInputs(images):null;
    if(current!==selected.current)throw Error('当前会话已变更，请确认后再发送。');
    const id=current||(await makeSession()).id;
    if(!current)onCreate?.(id);
    try{return await request('start',{id,prompt,...(blocks?{images:blocks}:{})});}
    catch(e){if(!current)await refresh();throw e;}
  }),[run,request,makeSession,refresh,studio]);
  const transfer=useCallback((id,file,options,path)=>{setUploading(n=>n+1);let done=false;
    const finish=()=>{if(done)return false;done=true;if(mounted.current)setUploading(n=>Math.max(0,n-1));return true;};
    return uploadVideo(id,file,{...options,onSuccess:data=>{if(!finish())return;options.onSuccess?.(data);void refresh();},onError:e=>{if(!finish())return;options.onError?.(e);message.error(e.message);void refresh();}},path);
  },[refresh,message]);
  return {state,busy,error,run,refresh,select,create,remove,send,request,transfer,uploading,...(studio?{accessOptions,accessMode,changeAccess,reasoning,changeReasoning}:{})};
}
export async function videoBlob(id,path){const response=await fetch('/api/video/file?id='+encodeURIComponent(id)+'&path='+encodeURIComponent(path),{headers:videoHeaders});if(!response.ok)throw Error((await response.json()).error||'文件读取失败。');return response.blob();}
export async function videoFile(id,path){return URL.createObjectURL(await videoBlob(id,path));}
export function uploadVideo(id,file,{onProgress,onSuccess,onError},path){
  const xhr=new XMLHttpRequest();xhr.open('POST','/api/video/'+(path?'replace':'upload')+'?id='+encodeURIComponent(id)+(path?'&path='+encodeURIComponent(path):''));for(const[k,v]of Object.entries({...videoHeaders,'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name)}))xhr.setRequestHeader(k,v);
  xhr.upload.onprogress=e=>e.lengthComputable&&onProgress?.({percent:e.loaded/e.total*100});xhr.onload=()=>{try{const data=JSON.parse(xhr.responseText);if(xhr.status!==200)throw Error(data.error);onSuccess?.(data);}catch(e){onError?.(e);}};xhr.onerror=()=>onError?.(Error('素材上传中断。'));xhr.onabort=()=>onError?.(Error('已取消素材上传。'));xhr.send(file);return {abort:()=>xhr.abort()};
}

async function downloadAgentFile(route,params,name){
  const response=await fetch('/api/agent/'+route+'?'+new URLSearchParams(params),{headers:agentHeaders});
  if(!response.ok)throw Error((await response.json()).error||'文件无法下载。');
  const url=URL.createObjectURL(await response.blob()),a=document.createElement('a');
  a.href=url;a.download=name.split('/').at(-1);a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export const downloadSessionFile=(id,path)=>downloadAgentFile('file',{id,path},path);
export const downloadSessionArtifact=(id,item)=>downloadAgentFile('artifact',{id,artifact:item.id},item.path);
