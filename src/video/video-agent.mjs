import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile,readdir,rm,stat,lstat,copyFile,realpath,mkdtemp} from 'node:fs/promises';
import {join,dirname,extname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {makeVideoResource,videoEnvironment} from './video-resource.mjs';
import {studioInstructions} from '../agent/studio-tools.mjs';
import {studioReferences} from '../agent/studio-references.mjs';
import {takeImages,saveImages,imagePath,sdkImagePrompt} from '../agent/studio-images.mjs';
import {recordProviderUsage,recordSdkRow,turnTrace} from '../agent/studio-trace.mjs';
import {followupText,queueEntry,queueView,steerControl} from '../agent/studio-followups.mjs';
import {studioNativeDisabled} from '../agent/studio-native.mjs';
import {studioCatalogue,productionTools,productInventory,modelInventory} from '../agent/studio-capabilities.mjs';
import {resolveWorkspace,resolveWorkspaceFile,runGeneralTool} from '../agent/general-files.mjs';
import {extensionTools} from '../agent/general-extension-catalogue.mjs';
import {generalTools} from '../agent/general-catalogue.mjs';
import {runExtensionTool} from '../agent/general-extensions.mjs';
import {makeVideoSkills} from './video-skills.mjs';
import {makeVideoBridge} from './video-bridge.mjs';
import {videoJSON,videoList,videoRead,videoWrite,videoUpload,videoReplace,videoPath} from './video-files.mjs';
import {ensureLrcInputs,recordLrcInput,snapshotLrcInputs,requestedLrcClip} from './video-lyric-inputs.mjs';
import {renderVideo,inspectVideo} from './video-render.mjs';
import {analyzeVideoAudio} from './video-audio-analysis.mjs';
import {makeVideoBrowser} from './video-browser.mjs';
import {videoToolEnvironment,prepareVideoPython} from './video-toolchain.mjs';
import {videoMessages,videoPrompt} from './video-chat.mjs';
import {videoTools,videoAgentInstructions} from './video-tool-schema.mjs';

import {effortSetting} from '../agent/studio-reasoning.mjs';
import {studioPermission,requirePreset,readonlyHostAllows} from '../agent/studio-permission.mjs';

export const videoCapabilities={sdk:true,dynamicSkills:true,tools:videoTools.map(t=>t.name)};
const here=dirname(fileURLToPath(import.meta.url));
const jobPattern=/^[0-9a-f-]{36}$/;
const generalNames=new Set(generalTools.map(x=>x.definition.name));
const productionNames=new Set(productionTools.map(x=>x.definition.name));
const extensionNames=new Set(extensionTools.map(x=>x.definition.name));
async function directoryKey(path){
  const info=await lstat(path,{bigint:true});
  if(!info.isDirectory()||info.isSymbolicLink())throw Error('工作区已移动，请重新打开文件夹。');
  return info.dev+':'+info.ino;
}
export function makeVideoAgent(options){return makeWorkspaceAgent(options);}
export function makeStudioAgent({controls,resource,...options}){
  if(!controls||!resource)throw Error('独立 Agent 需要共享 DSH 运行环境与本机工具。');
  return makeWorkspaceAgent({...options,resource},controls);
}
function makeWorkspaceAgent({runtime,model,voice,management,resource:givenResource,render=renderVideo,fetchImpl=fetch,skillFetch=fetch,otherRunning=()=>false}={},controls=null){
  const studio=!!controls,defaultTitle=studio?'新会话':'新视频';
  const root=join(runtime,studio?'studio-agent':'video-agent'),jobsRoot=join(root,studio?'sessions':'projects'),skillsRoot=join(runtime,'video-agent','skills');
  const resource=givenResource||makeVideoResource(root),skills=makeVideoSkills(skillsRoot,{fetchImpl:skillFetch,bundledRoot:join(here,'..','..','.agents','skills'),availableRoot:join(runtime,'video-agent','available-skills')});
  const jobs=new Map(),writes=new Map(),mutations=new Set(),deleting=new Set(),uploads=new Map();let initialized,active=null,closed=false;
  const registry=new Map();let probedTools=null,inspection=null,closeProbe;
  const protectedPaths=[runtime,join(here,'..','..','.runtime')];
  // Pin selection across turns/restarts; replacing a folder at the same pathname
  // must not silently transfer the grant to a different project.
  async function checkedWorkspace(job){
    if(!job.workspace){
      const path=await realpath(project(job.id));
      if(path!==join(await realpath(jobsRoot),job.id,'files')||!(await lstat(path)).isDirectory())throw Error('默认工作目录已移动。');
      return {path,managedRoot:path};
    }
    const folder=await resolveWorkspace(job.workspace.path,{protectedPaths});
    if(folder.path!==job.workspace.path||await directoryKey(folder.path)!==job.workspaceKey)throw Error('工作区已更换，请重新打开文件夹。');
    return folder;
  }
  const imageDir=id=>join(jobsRoot,id,'images');
  const project=id=>join(jobsRoot,id,'files');
  const persist=job=>{const snapshot=JSON.parse(JSON.stringify(job)),next=(writes.get(job.id)||Promise.resolve()).catch(()=>{}).then(()=>videoJSON(join(jobsRoot,job.id,'job.json'),snapshot));writes.set(job.id,next);return next;};
  const event=(job,label)=>{job.events.push({at:Date.now(),label:String(label).slice(0,200)});job.events=job.events.slice(-80);};
  async function init(){
    if(!initialized)initialized=(async()=>{await mkdir(jobsRoot,{recursive:true,mode:0o700});if(!studio)await mkdir(skillsRoot,{recursive:true,mode:0o700});
      for(const row of await readdir(jobsRoot,{withFileTypes:true})){if(!row.isDirectory()||!jobPattern.test(row.name))continue;try{
        const job=JSON.parse(await readFile(join(jobsRoot,row.name,'job.json'),'utf8'));if(job.id!==row.name||!Array.isArray(job.events)||!Array.isArray(job.artifacts))continue;
        if(studio&&!studioPermission.options.includes(job.permissionPreset))job.permissionPreset=job.permissionPreset==null?studioPermission.defaultPreset:'read-only';
        videoMessages(job);
        if(studio&&job.steeringInFlight){job.sessionId=null;job.sessionReady=false;delete job.steeringInFlight;}
        if(['starting','running','cancelling'].includes(job.phase)){for(const m of job.messages)if(m.status==='running')m.status='stopped';job.phase='interrupted';job.error='上次任务被中断，未自动重新执行。';await persist(job);}jobs.set(job.id,job);
      }catch{}}
    })();return initialized;
  }
  const missingProject=()=>Object.assign(Error(studio?'会话不存在。':'视频工程不存在。'),{code:studio?'AGENT_SESSION_MISSING':'VIDEO_PROJECT_MISSING'});
  async function jobOf(id){
    await init();if(!jobPattern.test(id||'')||!jobs.has(id)||deleting.has(id))throw missingProject();
    let info;try{info=await lstat(join(jobsRoot,id));}catch(e){if(e.code==='ENOENT')throw missingProject();throw e;}
    if(info.isSymbolicLink()||!info.isDirectory())throw Error('工程目录不合法。');return jobs.get(id);
  }
  const ordered=()=>[...jobs.values()].filter(x=>!deleting.has(x.id)).sort((a,b)=>b.updatedAt-a.updatedAt);
  const summary=j=>({id:j.id,title:j.title,phase:j.phase,updatedAt:j.updatedAt,outputs:j.artifacts.length,...(studio?{runningSubagentCount:active?.job===j?(active.assistant.trace?.agents||[]).filter(a=>a.startedAt&&!a.endedAt).length:0,pinned:j.pinned===true}:{}),...(studio&&j.workspace?{workspace:j.workspace}:{})});
  async function listProjects(){await init();return ordered().map(summary);}
  async function status(id){
    await init();const all=ordered(),job=id?await jobOf(id):active?.job||all[0]||null;let list=[];
    try{if(job){await jobOf(job.id);list=await videoList(project(job.id));}}
    catch(e){if(['VIDEO_PROJECT_MISSING','AGENT_SESSION_MISSING'].includes(e.code)||(e.code==='ENOENT'&&job&&(deleting.has(job.id)||!jobs.has(job.id)))){if(id||(job&&jobs.has(job.id)&&!deleting.has(job.id)))throw missingProject();return status();}throw e;}
    if(studio)list=list.filter(f=>['.txt','.md','.json'].includes(extname(f.path).toLowerCase()));
    return {resource:await resource.inspect(),active:active?.job.id||null,job,files:list,projects:all.map(summary),skills:studio?[]:await skills.list(),runtimeInUse:otherRunning(),...(studio?{permission:studioPermission,followups:active?.job===job&&active?queueView(active):null,...inventory(job?.id),approval:active?.job===job?active?.permission?.view||null:null}:{})};
  }
  let pluginRevision=0;
  function syncPluginRevision(){if(management&&pluginRevision!==management.revision){registry.clear();probedTools=null;pluginRevision=management.revision;}}
  function inventory(id){
    syncPluginRevision();
    const actual=registry.get(id)||probedTools;
    return {tools:actual||productInventory,toolsKnown:!!actual};
  }
  // Inspect the installed runtime, not a hand-maintained list. This disposable
  // session receives only a local stub response; no user prompt/files/key reach a provider.
  async function inspectTools(id){
    if(closed)throw Error('应用正在关闭。');
    if(id)await jobOf(id);
    if(inventory(id).toolsKnown)return inventory(id);
    if(!inspection)inspection=(async()=>{
      const revision=management?.revision;
      const paths=await resource.paths(),temp=await mkdtemp(join(tmpdir(),'ds-tool-list-'));
      const inspectDesk=makeStudioAgent({runtime:temp,management,resource:{...resource,paths:async()=>paths},controls,
        model:()=>({model:'ds-inventory',baseUrl:'http://unused.invalid'}),
        fetchImpl:async()=>Response.json({model:'ds-inventory',choices:[{index:0,message:{role:'assistant',content:'OK'},finish_reason:'stop'}]})});
      closeProbe=()=>inspectDesk.close();
      const timer=setTimeout(()=>void inspectDesk.close(),50000);timer.unref();
      try{
        if(closed)throw Error('应用正在关闭。');
        const j=await inspectDesk.create();await inspectDesk.start({id:j.id,prompt:'工具清单检查，不执行任何工具。'});
        while(inspectDesk.running())await new Promise(ok=>setTimeout(ok,60));
        const result=await inspectDesk.status(j.id);
        if(!result.toolsKnown||result.job.phase!=='replied')throw Error(result.job.error||'未能读取 Harness 工具清单。');
        if(management?.revision!==revision)throw Error('插件配置刚刚变化，请重新读取工具。');
        probedTools=result.tools;return inventory(id);
      }finally{clearTimeout(timer);closeProbe=null;await inspectDesk.close();await rm(temp,{recursive:true,force:true});}
    })().finally(()=>{inspection=null;});
    return inspection;
  }
  async function create(title=defaultTitle,options={}){
    await init();
    if(typeof title!=='string'||!title.trim())throw Error('请输入名称。');
    if(closed)throw Error('应用正在关闭。');
    const scope=studio?{permissionPreset:requirePreset(Object.hasOwn(options,'permissionPreset')?options.permissionPreset:studioPermission.defaultPreset,options.confirmed)}:{};
    if(studio&&options.reasoning){
      const cfg=await model(),current=cfg?.model;if(options.reasoning.model!==current)throw Error('回复模型已更改，请重新选择推理强度。');
      scope.reasoning=effortSetting(current,options.reasoning.value,cfg);
    }
    if(Object.hasOwn(options,'workspacePath')){
      if(!studio)throw Error('视频工程不能绑定外部工作区。');
      const workspace=await resolveWorkspace(options.workspacePath,{protectedPaths});
      scope.workspace=workspace;scope.workspaceKey=await directoryKey(workspace.path);
    }
    const id=randomUUID(),job={id,title:title.trim(),...scope,prompt:'',phase:'draft',updatedAt:Date.now(),events:[],artifacts:[],lrcInputs:{},messages:[],answer:'',error:'',requests:0};
    await mkdir(project(id),{recursive:true,mode:0o700});await persist(job);jobs.set(id,job);return job;
  }
  function editable(job){if(closed)throw Error('应用正在关闭。');if(active?.job.id===job.id)throw Error('请先停止当前工程的任务。');if(mutations.has(job.id)||uploads.has(job.id))throw Error('工程正在保存素材，请稍候。');}
  async function mutate(id,fn){const job=await jobOf(id);editable(job);mutations.add(id);try{return await fn(job);}finally{mutations.delete(id);}}
  async function setPermission(id,preset,confirmed){return mutate(id,async job=>{
    const next=requirePreset(preset,confirmed,job.permissionPreset);
    if(next===job.permissionPreset)return job;
    const previous=job.permissionPreset;job.permissionPreset=next;
    try{await persist(job);}catch(e){job.permissionPreset=previous;throw e;}
    return job;
  });}
  async function setReasoning(id,modelId,value){return mutate(id,async job=>{
    const cfg=await model(),current=cfg?.model;
    if(!current||current!==modelId)throw Error('回复模型已更改，请重新选择推理强度。');
    const previous=job.reasoning;job.reasoning=effortSetting(current,value,cfg);
    try{await persist(job);}catch(e){job.reasoning=previous;throw e;}return job;
  });}
  async function setPinned(id,pinned){return mutate(id,async job=>{
    if(typeof pinned!=='boolean')throw Error('请选择置顶或取消置顶。');
    const old=job.pinned;job.pinned=pinned;
    try{await persist(job);}catch(e){job.pinned=old;throw e;}return {id,pinned};
  });}
  async function renameProject(id,title){return mutate(id,async job=>{if(typeof title!=='string'||!title.trim())throw Error('请输入工程名称。');job.title=title.trim();job.updatedAt=Date.now();await persist(job);return job;});}
  async function removeProject(id){return mutate(id,async job=>{
    const folder=join(jobsRoot,id),info=await lstat(folder);if(info.isSymbolicLink()||!info.isDirectory())throw Error('工程目录不合法。');
    deleting.add(id);try{await writes.get(id);await rm(folder,{recursive:true});jobs.delete(id);registry.delete(id);writes.delete(id);return {removed:true,id};}finally{deleting.delete(id);}
  });}
  async function upload(id,name,stream){const job=await jobOf(id);if(closed||active?.job.id===id||mutations.has(id))throw Error('请等待工程任务结束后添加素材。');uploads.set(id,(uploads.get(id)||0)+1);
    try{await ensureLrcInputs(project(id),job);const file=await videoUpload(project(id),name,stream);await recordLrcInput(project(id),job,file.path);job.updatedAt=Date.now();await persist(job);return file;}finally{const n=uploads.get(id)-1;if(n)uploads.set(id,n);else uploads.delete(id);}
  }
  async function replaceAsset(id,path,name,stream){return mutate(id,async job=>{await ensureLrcInputs(project(id),job);const file=await videoReplace(project(id),path,name,stream);await recordLrcInput(project(id),job,file.path);job.materials=job.materials?.filter(x=>x.path!==path);job.updatedAt=Date.now();await persist(job);return file;});}
  async function removeFile(id,path,artifactId){return mutate(id,async job=>{
    const same=job.artifacts.filter(x=>x.path===path);
    if(typeof path!=='string'||(!path.startsWith('assets/')&&!same.length))throw Error('只能删除素材或已登记的成片。');
    if(artifactId&&!same.some(x=>x.id===artifactId))throw Error('成片版本不存在。');
    if(!artifactId&&same.length>1)throw Error('请选择要删除的具体成片版本。');
    const remaining=job.artifacts.filter(x=>artifactId?x.id!==artifactId:x.path!==path);
    if(!remaining.some(x=>x.path===path)){const file=await videoPath(project(id),path);await rm(file);if(job.lrcInputs)delete job.lrcInputs[path];job.materials=job.materials?.filter(x=>x.path!==path);}
    job.artifacts=remaining;if(job.phase==='completed'&&!remaining.length)job.phase=job.answer?'replied':'draft';job.updatedAt=Date.now();await persist(job);return {removed:true,path,artifactId};
  });}
  async function clearChat(id){return mutate(id,async job=>{
    const home=join(jobsRoot,id,'agent-home');try{const info=await lstat(home);if(info.isSymbolicLink()||!info.isDirectory())throw Error('对话目录不合法。');await rm(join(home,'sessions'),{recursive:true,force:true});}catch(e){if(e.code!=='ENOENT')throw e;}
    if(studio){await rm(imageDir(id),{recursive:true,force:true});await rm(join(home,'attachments'),{recursive:true,force:true});}
    job.messages=[];job.sessionId=null;job.sessionReady=false;job.sessionModel=null;job.prompt='';job.answer='';job.error='';job.events=[];job.requests=0;job.phase=job.artifacts.length?'completed':'draft';job.updatedAt=Date.now();await persist(job);return {cleared:true};
  });}
  async function files(id){await jobOf(id);return videoList(project(id));}
  async function file(id,name){await jobOf(id);if(!['.mp4','.png','.jpg','.jpeg','.webp','.wav','.mp3','.m4a','.txt','.md','.json'].includes(extname(name).toLowerCase()))throw Error('此文件不提供浏览器预览。');return videoPath(project(id),name);}
  async function artifactFile(id,artifact){
    const job=await jobOf(id),row=job.artifacts.find(a=>a.id===artifact);
    if(!row||!/^outputs\/[^/]+\.mp4$/i.test(row.path))throw Error('没有这份已登记的成片。');
    return videoPath((await checkedWorkspace(job)).path,row.path);
  }
  async function callTool(op,name,args={}){
    if(!studio&&op.toolTask)throw Error('上一个工具仍在执行，请等待结果后再调用。');
    const task=op.toolTask?op.toolTask.catch(()=>{}).then(()=>performTool(op,name,args)):performTool(op,name,args);
    op.toolTask=task;
    try{return await task;}catch(e){if(e.code==='VIDEO_PROCESS_CLEANUP')op.cleanupError=e.message;throw e;}finally{if(op.toolTask===task)op.toolTask=null;}
  }
  function ask(op,request){
    const {signal}=op.controller,native=!!request.requestId;
    if(!native&&op.denied.has(request.tool))return Promise.resolve(false);
    signal.throwIfAborted();
    return new Promise(resolve=>{
      const view={...request,id:randomUUID(),conversation:op.job.id};
      const finish=value=>{
        const at=op.pending.indexOf(slot);if(at<0)return;
        op.pending.splice(at,1);op.permission=op.pending[0]||null;
        signal.removeEventListener('abort',abort);
        const rejected=value===false||Array.isArray(value)&&request.questions?.some(q=>q.intent?.kind==='approval'&&value.find(a=>a.id===q.id)?.selected.includes(q.intent.reject));
        if(rejected&&op.queue?.length){op.queue.length=0;event(op.job,'本次确认未获允许，已清除待发追问');}
        if(!native&&!value)op.denied.add(request.tool);
        resolve(value);
      };
      const abort=()=>finish(false),slot={view,finish};
      op.pending.push(slot);op.permission=op.pending[0];signal.addEventListener('abort',abort,{once:true});
    });
  }
  function decide({id,permissionId,allow,answers}){
    const p=active?.permission;
    if(!studio||!p||p.view.id!==permissionId||active.job.id!==id)throw Error('这次确认已失效。');
    if(p.view.kind==='question'&&allow!==false){
      const qs=p.view.questions;
      if(!Array.isArray(answers)||answers.length!==qs.length)throw Error('请回答每个问题。');
      const rows=qs.map(q=>{
        const a=answers.find(v=>v?.id===q.id),options=q.options||[];
        if(!a||!Array.isArray(a.selected)||(!q.multiSelect&&a.selected.length>1)||a.selected.some(x=>!options.some(o=>o.label===x))||new Set(a.selected).size!==a.selected.length||
            (q.intent?.kind==='approval'&&(a.custom||a.selected.length!==1||![q.intent.approve,q.intent.reject].includes(a.selected[0])))||
            (!q.multiSelect&&a.custom&&a.selected.length)||
            (a.custom!=null&&(typeof a.custom!=='string'||a.custom.length>16000))||(q.intent&&!a.selected.length&&!a.custom?.trim()))throw Error('回答格式不正确。');
        return {id:q.id,selected:a.selected,...(a.custom?{custom:a.custom}:{})};
      });p.finish(rows);
    }else{if(typeof allow!=='boolean')throw Error('请确认或拒绝本次操作。');p.finish(allow);}
    return {accepted:true};
  }
  async function performTool(op,name,args={}){

    if(active!==op||op.controller.signal.aborted)throw Error('任务已取消。');
    if(studio){
      const item=studioCatalogue().find(x=>x.definition.name===name);
      if(!item)throw Error('这个工具未开放给导播助手。');
      event(op.job,'正在'+item.label);
      let record;
      try{
        let receipt;
        const basic={signal:op.controller.signal,approve:req=>ask(op,req)};
        if(op.job.permissionPreset==='read-only'&&!readonlyHostAllows(name)){
          receipt={outcome:'denied',summary:'当前会话为只读权限，未执行此操作。',data:null};
        }else if(generalNames.has(name)||extensionNames.has(name)){
          const scope=await checkedWorkspace(op.job);
          const context={...basic,root:scope.path,managedRoot:scope.managedRoot,protectedPaths,paths:op.paths,engineRoot:op.paths.root,
            approve:async req=>{
              const granted=await ask(op,req);
              if(granted){basic.signal.throwIfAborted();await checkedWorkspace(op.job);}
              return granted;
            }};
          try{
            receipt=await (generalNames.has(name)?runGeneralTool:runExtensionTool)(name,args,context);
          }catch(e){
            if(name!=='ds_skill_read'||e.code!=='ENOENT')throw e;
            receipt={outcome:'done',summary:'已读取资源中心安装的 Skill',data:await skills.read({name:args.name})};
          }
        }else if(productionNames.has(name)){
          const mcp=['ds_mcp_connect','ds_mcp_disconnect'].includes(name);
          const confirm=mcp||['ds_browser','ds_project_write','ds_voice_synthesize','ds_python_prepare','ds_video_render','ds_video_register','ds_skill_install','ds_skill_copy','ds_publish_draft'].includes(name);
          if(name==='ds_project_write'||name==='ds_project_read'){
            const ctx={...basic,root:op.scope.path,managedRoot:op.scope.managedRoot,paths:op.paths,protectedPaths,approve:async r=>{
              const yes=await ask(op,{...r,tool:name,label:item.label});if(yes)await checkedWorkspace(op.job);return yes;
            }};
            receipt=await runGeneralTool(name==='ds_project_write'?'ds_general_write':'ds_general_read',args,ctx);
          }else if(confirm&&!await ask(op,{tool:name,label:item.label,detail:item.label+' · '+op.scope.path+'\n'+JSON.stringify(args,null,2)})){
            receipt={outcome:'denied',summary:'已拒绝，未执行。',data:null};
          }else if(mcp)receipt={outcome:'approved',summary:'已确认本次 MCP 操作',data:null};
          else{
            basic.signal.throwIfAborted();await checkedWorkspace(op.job);
            if(name==='ds_audio_analyze')await resolveWorkspaceFile({...basic,root:op.scope.path,managedRoot:op.scope.managedRoot,protectedPaths},args.audio);
            const data=await performProduction(op,name==='ds_video_skill_read'?'ds_skill_read':name,args,op.scope.path);
            receipt={outcome:'done',summary:item.label+'已完成',data};
          }
        }else receipt=await controls.execute(name,args,{...basic,directory:project(op.job.id)});
        record={tool:name,label:item.label,status:receipt.outcome,summary:receipt.summary};return receipt;
      }catch(e){record={tool:name,label:item.label,status:op.controller.signal.aborted?'stopped':'failed',summary:op.controller.signal.aborted?'本次操作已停止':String(e.message).split('\n')[0]};throw e;}
      finally{if(record){(op.assistant.actions??=[]).push(record);event(op.job,item.label+'：'+record.summary);await persist(op.job);}}
    }
    return performProduction(op,name,args,project(op.job.id));
  }
  async function performProduction(op,name,args,dir){
    if(!videoCapabilities.tools.includes(name)||!args||typeof args!=='object'||Array.isArray(args))throw Error('工具不存在或参数无效。');
    const {job,paths,controller}=op;event(job,'调用 '+name);let result;
    switch(name){
      case 'ds_audio_analyze':result=await analyzeVideoAudio(dir,args,paths,{signal:controller.signal});break;
      case 'ds_browser':op.browser??=makeVideoBrowser(dir,{signal:controller.signal});result=await op.browser.execute(args);break;
      case 'ds_python_prepare':result=await prepareVideoPython(dir,{runtime,env:op.env,signal:controller.signal});break;
      case 'ds_video_register':{
        if(op.lrcSources?.length)throw Error('本工程有用户上传的原始 LRC，不能登记未经逐句校验的 MP4。请用 song_compose 合成，再调用 ds_video_render。');
        if(extname(args.path||'').toLowerCase()!=='.mp4')throw Error('请选择工程内的 MP4。');
        const source=await videoPath(dir,args.path),id=randomUUID(),path='outputs/video-'+id+'.mp4',file=await videoPath(dir,path,{write:true});
        try{await copyFile(source,file);const info=await inspectVideo(file,paths,{signal:controller.signal});
          if(controller.signal.aborted)throw Error('任务已取消。');result={id,path,source:args.path,bytes:(await stat(file)).size,...info};job.artifacts.push(result);
        }catch(e){await rm(file,{force:true});throw e;}break;
      }
      case 'ds_project_list':result=await videoList(dir);break;
      case 'ds_project_read':result=(await videoRead(dir,args.path)).toString();break;
      case 'ds_project_write':if(typeof args.content!=='string'||!['.html','.css','.js','.mjs','.json','.md','.txt','.svg'].includes(extname(args.path||'').toLowerCase()))throw Error('只可写入工程代码、文字或 SVG 文件。');result=await videoWrite(dir,args.path,args.content);break;
      case 'ds_skill_search':result=await skills.search(args,controller.signal);break;
      case 'ds_skill_inspect':result=await skills.inspect(args,controller.signal);break;
      case 'ds_skill_install':result=await skills.install(args,controller.signal);break;
      case 'ds_skill_read':result=await skills.read(args);break;
      case 'ds_skill_copy':{
        if(typeof args.destination!=='string'||!args.destination.startsWith('assets/')||extname(args.destination)!==extname(args.path||''))throw Error('素材应复制到 assets/ 下，并保留扩展名。');
        const item=await skills.asset(args);await writeFile(await videoPath(dir,args.destination,{write:true}),item.buffer,{mode:0o600});
        result={path:args.destination,bytes:item.buffer.length,source:item.source};job.materials??=[];job.materials.push(result);break;
      }
      case 'ds_voice_synthesize':{
        if(typeof args.text!=='string'||!args.text.trim())throw Error('请输入配音文字。');
        if(!voice)throw Error('本机语音工具不可用。');const audio=await voice(args.text,controller.signal);
        if(controller.signal.aborted)throw Error('任务已取消。');const name='assets/narration-'+randomUUID().slice(0,8)+'.wav';await writeFile(await videoPath(dir,name,{write:true}),audio.buffer,{mode:0o600});result={path:name,durationMs:audio.duration};break;
      }
      case 'ds_video_render':{
        result=await render(dir,args,paths,{signal:controller.signal,lrcSources:op.lrcSources,lrcClip:op.lrcClip,onProgress:progress=>{job.progress=progress;}});
        if(controller.signal.aborted)throw Error('任务已取消。');job.artifacts.push(result);job.progress=null;break;
      }
      case 'ds_publish_draft':{
        if(!job.artifacts.some(x=>x.path===args.video))throw Error('请先生成并检验成片。');if(typeof args.title!=='string'||!args.title.trim())throw Error('请输入投稿标题。');
        result={video:args.video,title:args.title,published:false};await videoWrite(dir,'publication-draft.json',JSON.stringify(result));break;
      }
    }
    await persist(job);return result;
  }
  async function execute(op,prompt){
    const {job,controller}=op;let bridge,child;
    try{
      if(studio)op.scope=await checkedWorkspace(job);
      const cwd=op.scope?.path||project(job.id);
      if(!job.workspace){op.lrcSources=await snapshotLrcInputs(cwd,job);if(op.lrcSources.length)op.lrcClip=requestedLrcClip(prompt);}
      op.paths=await resource.paths();const config=await model();if(!config?.model||!config?.baseUrl)throw Error('请先配置支持工具调用的云端回复模型。');
      if((studio&&job.sessionProfile!=='sdk')||(job.sessionModel&&job.sessionModel!==config.model)){job.sessionId=null;job.sessionReady=false;}
      job.sessionId??='session-'+randomUUID().replaceAll('-','');job.sessionModel=config.model;if(studio)job.sessionProfile='sdk';
      const home=join(jobsRoot,job.id,'agent-home');await mkdir(join(home,'tmp'),{recursive:true,mode:0o700});
      if(studio)op.control=steerControl(op);
      const reasoning=studio?(job.reasoning??null):{model:config.model,value:config.reasoningEffort??'default'};
      bridge=await makeVideoBridge({model:config,sessionId:job.sessionId,onUsage:studio?u=>recordProviderUsage(op.assistant,u):undefined,reasoning,signal:controller.signal,fetchImpl,onControl:op.control?.route,tool:async(name,args)=>{try{return await callTool(op,name,args);}catch(e){event(job,name+' 未完成：'+e.message);throw e;}},onTools:studio?list=>{syncPluginRevision();registry.set(job.id,modelInventory(list));}:undefined,onModel:count=>{if(studio)turnTrace(op.assistant).usage.requests=count;job.requests=count;event(job,'模型请求 '+count);}});
      // Keep platform-native terminal, filesystem and MCP services. Disable only
      // DeepSeek account/model defaults and telemetry; use the configured model bridge.
      const disabled=['session-log-deepseek','plugin-package-inventory-deepseek','deepseek-llm-api-extensions','deepseek-auth','llm-deepseek'];

      const currentUser=job.messages.at(-2);
      const typed=studio&&prompt.startsWith('/')?prompt:videoPrompt(job,prompt,!!job.sessionReady);
      const sourceNote=!studio&&op.lrcSources?.length
        ? '字幕的原始 LRC（用户素材路径）：'+JSON.stringify(op.lrcSources.map(s=>s.path))+'。先用原件执行 song_plan，再按每个时间点写分镜。另做句尾标注不能删词。'+(op.lrcClip?'用户指定选段（源音轨秒数）：'+JSON.stringify(op.lrcClip):'本轮按整首验收。')+'\n'
        : '';
      const sdkPrompt=studio?await sdkImagePrompt(imageDir(job.id),job,typed,currentUser?.images):sourceNote+typed;
      const availableSkills=await skills.availableDirectory();
      const patch=join(home,'ds-live.patch.json');
      const modelProvider={providers:{'ds-live':{api:'openai-completions',apiKeyEnv:'DS_LIVE_MODEL_TOKEN',baseURL:bridge.url+'/model/v1',models:[{id:config.model,input:studio?['text','image']:['text']}],retryPolicy:{mode:'normal',maxRetries:0}}}};
      const bundlePatches=studio&&management?await management.bundlePaths():[];
      const settings=[...(studio?studioNativeDisabled:disabled).map(id=>({id,disabled:true})),
        ...(studio?[{id:'llm-pi-ai',config:modelProvider},...(management?await management.patch():[])]:[]),
        ...(studio?[]:[{id:'tool-fs',config:{read:true,readImage:true,write:true,edit:true}}]),
        {id:'system-prompt',config:{includeHarnessIdentity:studio,includeRuntimeContext:studio,personaPrefix:studio?studioInstructions:videoAgentInstructions}},
        {insert:[...(studio?[]:[{id:'ds-live-model',name:'@deepseek-ai/dsh-llm-pi-ai',config:modelProvider}]),
          ...(studio?[{id:'ds-studio-tools',name:pathToFileURL(join(here,'../agent/studio-plugin.mjs')).href}]:[
          {id:'mcp-manager',name:'@deepseek-ai/dsh-mcp-manager',config:{servers:{}}},
          {id:'ds-live-tools',name:pathToFileURL(join(here,'video-plugin.mjs')).href},
          {id:'skills',name:'@deepseek-ai/dsh-skill'},
          {id:'skill-filesystem',name:'@deepseek-ai/dsh-skill-filesystem',config:{includeDefaultRoots:false,customSkillDirs:[availableSkills]}},
          {id:'tool-skill',name:'@deepseek-ai/dsh-tool-skill'}])]}];
      await writeFile(patch,JSON.stringify(settings),{mode:0o600});
      if(controller.signal.aborted)throw Error('任务已取消。');
      job.phase='running';event(job,'启动 DSH SDK');await persist(job);
      if(controller.signal.aborted)throw Error('任务已取消。');
      const env=videoToolEnvironment(home,op.paths,cwd,availableSkills);
      if(studio){
        // Do not prepend arbitrary external project executables to the SDK launcher's PATH.
        env.PATH=videoEnvironment(home,op.paths.bin).PATH;
        env.DSH_TELEMETRY_DISABLED='1';env.DS_LIVE_TOOL_CWD=cwd;
        env.DSH_PERMISSION_MODE=job.permissionPreset;
      }
      op.env=env;
      child=spawn(op.paths.node,[join(here,'video-sdk-runner.mjs')],{cwd,env,stdio:['pipe','pipe','pipe'],windowsHide:true,detached:process.platform!=='win32'});op.child=child;
      let buffer='',stderr='',result,error;
      const ended=new Promise((yes,no)=>{child.once('error',no);child.once('close',code=>yes(code));});op.ended=ended;
      const terminate=()=>{job.phase='cancelling';
        // On Windows, SIGTERM kills the worker before it can close the nested SDK process.
        // EOF lets its existing shutdown handler await Harness.close first.
        if(process.platform==='win32')child.stdin.end();else child.kill('SIGTERM');
        op.killTimer=setTimeout(()=>{
        if(child.exitCode!==null)return;
        if(process.platform==='win32')spawn(join(process.env.SystemRoot||'C:\\Windows','System32','taskkill.exe'),['/pid',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
        else try{process.kill(-child.pid,'SIGKILL');}catch{}
      },12000);op.killTimer.unref();};
      controller.signal.addEventListener('abort',terminate,{once:true});
      if(controller.signal.aborted)terminate();
      child.stderr.on('data',b=>{stderr=(stderr+b.toString()).slice(-3000);});
      child.stdout.setEncoding('utf8');child.stdout.on('data',b=>{buffer+=b;
        let end;while((end=buffer.indexOf('\n'))!==-1){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!line.startsWith('DS_VIDEO '))continue;
          try{const value=JSON.parse(line.slice(9));if(value.type==='interaction'&&studio){
              const reply=answer=>{
                if(child.stdin.writable&&!child.stdin.destroyed)child.stdin.write(JSON.stringify({type:'interaction-result',requestId:value.requestId,...(Array.isArray(answer)?{answers:answer}:{allow:answer===true})})+'\n');
              };
              const {requestId,kind,tool,label,detail,questions}=value;
              if(!requestId||op.pending.some(p=>p.view.requestId===requestId))return;
              void ask(op,{requestId,kind,tool,label,detail,questions}).then(reply,()=>reply(false));
            }else if(value.type==='interaction-cancelled'&&studio)op.pending.find(p=>p.view.requestId===value.requestId)?.finish(false);
            else if(value.type==='studio-trace'&&studio){const row=value.row;if(row.name&&(row.name.includes(bridge.token)||(config.apiKey&&row.name.includes(config.apiKey))))row.name='tool';recordSdkRow(op.assistant,row);}
            else if(value.type==='ready')event(job,'DSH 已连接');else if(value.type==='event'&&value.event==='tool/call'&&value.name&&!value.name.startsWith('ds_'))event(job,'调用 '+value.name);else if(value.type==='session'){job.sessionReady=true;void persist(job).catch(e=>{op.storageError=e.message;});}
            else if(value.type==='message'&&typeof value.text==='string'){const text=value.text.replaceAll(bridge.token,'[已隐藏]').replaceAll(config.apiKey||'__NO_KEY__','[已隐藏]');op.parts.set(value.id||String(op.parts.size),text);op.assistant.text=[...op.parts.values()].join('\n\n');void persist(job).catch(e=>{op.storageError=e.message;});}
            else if(value.type==='result')result=value;else if(value.type==='error')error=value.error;}catch{}
        }
      });
      child.stdin.on('error',()=>{});child.stdin.write(JSON.stringify({paths:op.paths,studio,...(studio?{permissionPreset:job.permissionPreset}:{}),home,project:cwd,patch,bundlePatches,bridge:bridge.url,token:bridge.token,env,model:config.model,sessionId:job.sessionId,resume:!!job.sessionReady,prompt:sdkPrompt})+'\n');
      const code=await ended;op.acceptInput=false;clearTimeout(op.killTimer);controller.signal.removeEventListener('abort',terminate);
      if(controller.signal.aborted)throw Error('任务已取消。');
      if(code!==0||error||!result||result.finishReason==='error'){
        if(studio&&currentUser?.images?.length)throw Error('当前配置的模型未能完成含图片的请求。请检查连接和该模型的图片输入能力；未改发纯文本。');
        throw Error(error||'DSH 未完成任务：'+stderr.slice(-1000));
      }
      job.answer=String(result.text||'').replaceAll(bridge.token,'[已隐藏]').replaceAll(config.apiKey||'__NO_KEY__','[已隐藏]');
      if(job.answer&&!op.partsHasFinal(job.answer))op.assistant.text=[op.assistant.text,job.answer].filter(Boolean).join('\n\n');
      op.assistant.status='done';job.phase=job.artifacts.length>op.previousArtifacts?'completed':job.answer?'replied':'needs_input';if(job.phase==='needs_input')job.error='Agent 未返回回复，请重试。';
      event(job,job.phase==='completed'?'成片已验证':job.phase==='replied'?'Agent 已回复':'等待回复');
    }catch(e){job.phase=controller.signal.aborted?'cancelled':'failed';job.error=String(e.message||e).replaceAll(bridge?.token||'__NO_TOKEN__','[已隐藏]').slice(0,1500);op.assistant.status=controller.signal.aborted?'stopped':'failed';event(job,job.phase==='cancelled'?'任务已停止':'任务失败');}
    finally{let saved=false;op.acceptInput=false;op.control?.close();clearTimeout(op.killTimer);for(const p of [...op.pending])p.finish(false);try{await op.toolTask?.catch(()=>{});await op.browser?.close();await bridge?.close();if(op.cleanupError){job.phase='failed';job.error=op.cleanupError;event(job,'子进程清理未确认');}if(op.storageError){job.phase='failed';job.error='对话保存失败：'+op.storageError;}if(job.steeringInFlight){
          if(controller.signal.aborted||!['replied','completed'].includes(job.phase)){job.sessionId=null;job.sessionReady=false;}
          delete job.steeringInFlight;
        }
        job.progress=null;job.updatedAt=Date.now();await persist(job);saved=true;}finally{
        if(active===op){
          active=null;
          if(saved&&studio&&!closed&&!controller.signal.aborted&&['replied','completed'].includes(job.phase)&&op.queue.length){
            const next=op.queue.shift();await begin(job,next.prompt,next.attachments,op.queue);
          }
        }
      }}
  }
  async function start({id,prompt,images}){
    const job=await jobOf(id);editable(job);if(closed||active)throw Error('已有任务正在执行或关闭，请稍候。');
    const attachmentItems=studio?takeImages(job,images):[];
    if(typeof prompt!=='string'||(!prompt.trim()&&!attachmentItems.length))throw Error(studio?'请输入消息。':'请输入制作要求。');
    if(studio&&/^\/(?:permission|权限|sandbox|approval)(?=\s|$)/iu.test(prompt.trimStart()))throw Error('请在输入框的权限菜单切换，完全权限需要手动确认。');
    if(['downloading','installing'].includes(resource.state.phase))throw Error('请等待 DSH 安装完成。');
    return begin(job,prompt,attachmentItems,[]);
  }
  async function begin(job,prompt,attachmentItems,queue){
    const id=job.id;
    const user={id:randomUUID(),role:'user',text:prompt.trim(),...(attachmentItems.length?{images:attachmentItems.map(i=>i.meta)}:{}),at:Date.now(),status:'done'},assistant={id:randomUUID(),role:'assistant',text:'',at:Date.now(),status:'running'};videoMessages(job).push(user,assistant);
    let setupDone;const op={job,assistant,queue,acceptInput:true,parts:new Map(),partsHasFinal(text){return [...this.parts.values()].includes(text);},controller:new AbortController(),pending:[],denied:new Set(),previousArtifacts:job.artifacts.length,setup:new Promise(ok=>{setupDone=ok;})};active=op;job.prompt=prompt;if(job.title===defaultTitle&&job.messages.length===2)job.title=(prompt.trim()||attachmentItems[0]?.meta.name||defaultTitle).slice(0,36);job.phase='starting';job.error='';job.answer='';job.requests=0;job.updatedAt=Date.now();
    try{if(attachmentItems.length)await saveImages(imageDir(id),attachmentItems);await persist(job);}catch(e){if(active===op)active=null;job.phase='failed';job.error='工程状态保存失败。';assistant.status='failed';setupDone();throw e;}
    op.done=execute(op,prompt).catch(()=>{job.phase='failed';job.error='工程状态保存失败，请检查磁盘空间。';});setupDone();return job;
  }
  function currentTurn({id,turnId}){
    const op=active;
    if(!studio||!op||!op.acceptInput||closed||op.controller.signal.aborted||op.job.id!==id||op.assistant.id!==turnId)throw Error('这轮任务已结束，未发送消息。');
    return op;
  }
  async function followup(body){
    const op=currentTurn(body);
    if(op.permission)throw Error('请先回答当前提问或确认操作。');
    if(!['queue','steer'].includes(body.mode))throw Error('未知的追问方式。');
    const attachments=takeImages(op.job,body.images),prompt=followupText(body.prompt,attachments.length);
    if(body.mode==='steer'){
      if(attachments.length)throw Error('纠偏只支持文字，带图片的消息可以加入下一轮队列。');
      if(!op.control)throw Error('Harness 正在启动，请稍候或加入队列。');
      // Native next-step input is durable. If the worker is lost before the
      // boundary, never resume that inbox and accidentally replay the correction.
      op.job.steeringInFlight=true;await persist(op.job);
      currentTurn(body);if(op.permission)throw Error('请先回答当前提问或确认操作。');
      await op.control.send(prompt);
      (op.assistant.corrections??=[]).push({id:randomUUID(),prompt,at:Date.now()});event(op.job,'纠偏已交给当前轮次');
      await persist(op.job);return {accepted:true};
    }
    if(op.queue.length>=8||[...op.queue.flatMap(e=>e.attachments),...attachments].reduce((n,i)=>n+i.meta.bytes,0)>32*1024*1024)throw Error('待发队列最多 8 条，图片合计不能超过 32 MiB。');
    const item=queueEntry(prompt,attachments);op.queue.push(item);return {queued:true,itemId:item.id};
  }
  function editQueue(body){
    const op=currentTurn(body),at=op.queue.findIndex(x=>x.id===body.itemId);
    if(at<0)throw Error('这条追问不在队列中。');
    if(body.kind==='edit')op.queue[at].prompt=followupText(body.prompt,op.queue[at].attachments.length);
    else if(body.kind==='remove')op.queue.splice(at,1);else throw Error('未知的队列操作。');
    return {updated:true};
  }
  async function cancel(){const op=active;if(op){op.acceptInput=false;op.queue.length=0;op.controller.abort();await op.setup;await op.done;}return op?.cleanupError?{cancelled:false,error:op.cleanupError}:{cancelled:true};}
  const running=()=>!!active;
  if(studio)return {...studioReferences({init,ordered,jobOf,project,jobsRoot,checkedWorkspace,protectedPaths}),setPinned,image:async(id,img)=>imagePath(imageDir(id),await jobOf(id),img),status,followup,editQueue,inspectTools,create,setPermission,setReasoning,renameProject,removeProject,clearChat,start,decide,file,artifactFile,running,
    async cancelSession(id){if(!active||active.job.id!==id)throw Error('这个会话没有正在运行的任务。');return cancel();},
    async close(){closed=true;await Promise.all([cancel(),closeProbe?.()]);await inspection?.catch(()=>{});}};
  return {resource,status,create,listProjects,running,upload,replaceAsset,removeFile,renameProject,removeProject,clearChat,files,file,start,cancel,capabilities:videoCapabilities,
    async install(){if(active||otherRunning())throw Error('Agent 任务执行中不能替换运行环境。');return resource.install();},
    async removeSkill(name){if(active||otherRunning())throw Error('请等待当前任务结束。');await skills.remove(name);return {ok:true};},
    async close(){closed=true;await cancel();await resource.close();}
  };
}
