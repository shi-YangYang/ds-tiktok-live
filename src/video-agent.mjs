import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile,readdir,rm,stat} from 'node:fs/promises';
import {join,dirname,extname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {makeVideoResource,videoEnvironment} from './video-resource.mjs';
import {makeVideoSkills} from './video-skills.mjs';
import {makeVideoBridge} from './video-bridge.mjs';
import {videoJSON,videoList,videoRead,videoWrite,videoUpload,videoPath} from './video-files.mjs';
import {renderVideo,inspectVideo} from './video-render.mjs';
import {videoTools,videoAgentInstructions} from './video-tool-schema.mjs';

export const videoCapabilities={sdk:true,dynamicSkills:true,tools:videoTools.map(t=>t.name)};
const here=dirname(fileURLToPath(import.meta.url));
const jobPattern=/^[0-9a-f-]{36}$/;
export function makeVideoAgent({runtime,model,voice,resource:givenResource,render=renderVideo,fetchImpl=fetch,skillFetch=fetch}={}){
  const root=join(runtime,'video-agent'),jobsRoot=join(root,'projects'),skillsRoot=join(root,'skills');
  const resource=givenResource||makeVideoResource(root),skills=makeVideoSkills(skillsRoot,{fetchImpl:skillFetch});
  const jobs=new Map();let initialized,active=null,closed=false;
  const project=id=>join(jobsRoot,id,'files');
  const persist=job=>videoJSON(join(jobsRoot,job.id,'job.json'),job);
  const event=(job,label)=>{job.events.push({at:Date.now(),label:String(label).slice(0,200)});job.events=job.events.slice(-80);};
  async function init(){
    if(!initialized)initialized=(async()=>{await mkdir(jobsRoot,{recursive:true,mode:0o700});await mkdir(skillsRoot,{recursive:true,mode:0o700});
      for(const row of await readdir(jobsRoot,{withFileTypes:true})){if(!row.isDirectory()||!jobPattern.test(row.name))continue;try{
        const job=JSON.parse(await readFile(join(jobsRoot,row.name,'job.json'),'utf8'));if(job.id!==row.name||!Array.isArray(job.events)||!Array.isArray(job.artifacts))continue;
        if(['starting','running','cancelling'].includes(job.phase)){job.phase='interrupted';job.error='上次任务被中断，未自动重新执行。';await persist(job);}jobs.set(job.id,job);
      }catch{}}
    })();return initialized;
  }
  async function jobOf(id){await init();if(!jobPattern.test(id||'')||!jobs.has(id))throw Error('视频工程不存在。');return jobs.get(id);}
  async function status(id){await init();const all=[...jobs.values()].sort((a,b)=>b.updatedAt-a.updatedAt),job=id?await jobOf(id):active?.job||all[0]||null;
    return {resource:await resource.inspect(),active:active?.job.id||null,job,files:job?await videoList(project(job.id)):[],projects:all.slice(0,30).map(x=>({id:x.id,title:x.title,phase:x.phase,updatedAt:x.updatedAt})),skills:await skills.list()};}
  async function create(){await init();if(closed)throw Error('应用正在关闭。');const id=randomUUID(),job={id,title:'新视频',prompt:'',phase:'draft',updatedAt:Date.now(),events:[],artifacts:[],answer:'',error:'',requests:0};await mkdir(project(id),{recursive:true,mode:0o700});jobs.set(id,job);await persist(job);return job;}
  async function upload(id,name,stream){const job=await jobOf(id);if(active?.job.id===id)throw Error('请等待任务结束后添加素材。');const file=await videoUpload(project(id),name,stream);job.updatedAt=Date.now();await persist(job);return file;}
  async function files(id){await jobOf(id);return videoList(project(id));}
  async function file(id,name){await jobOf(id);if(!['.mp4','.png','.jpg','.jpeg','.webp','.wav','.mp3','.m4a','.txt','.md','.json'].includes(extname(name).toLowerCase()))throw Error('此文件不提供浏览器预览。');return videoPath(project(id),name);}
  async function callTool(op,name,args={}){
    if(op.toolTask)throw Error('上一个工具仍在执行，请等待结果后再调用。');
    const task=performTool(op,name,args);op.toolTask=task;
    try{return await task;}finally{if(op.toolTask===task)op.toolTask=null;}
  }
  async function performTool(op,name,args={}){
    if(active!==op||op.controller.signal.aborted)throw Error('任务已取消。');
    if(!videoCapabilities.tools.includes(name)||!args||typeof args!=='object'||Array.isArray(args))throw Error('工具不存在或参数无效。');
    const {job,paths,controller}=op,dir=project(job.id);event(job,'调用 '+name);let result;
    switch(name){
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
        if(typeof args.text!=='string'||!args.text.trim()||[...args.text].length>120)throw Error('单段配音需要 1–120 个字。');
        if(!voice)throw Error('本机语音工具不可用。');const audio=await voice(args.text,controller.signal);
        if(controller.signal.aborted)throw Error('任务已取消。');const name='assets/narration-'+randomUUID().slice(0,8)+'.wav';await writeFile(await videoPath(dir,name,{write:true}),audio.buffer,{mode:0o600});result={path:name,durationMs:audio.duration};break;
      }
      case 'ds_video_render':{
        result=await render(dir,args,paths,{signal:controller.signal,onProgress:progress=>{job.progress=progress;}});
        if(controller.signal.aborted)throw Error('任务已取消。');job.artifacts.push(result);job.progress=null;break;
      }
      case 'ds_publish_draft':{
        if(!job.artifacts.some(x=>x.path===args.video))throw Error('请先生成并检验成片。');if(typeof args.title!=='string'||!args.title.trim()||args.title.length>100)throw Error('投稿标题需要 1–100 个字。');
        result={video:args.video,title:args.title,published:false};await videoWrite(dir,'publication-draft.json',JSON.stringify(result));break;
      }
    }
    await persist(job);return result;
  }
  async function execute(op,prompt){
    const {job,controller}=op;let bridge,child;
    try{
      op.paths=await resource.paths();const config=await model();if(!config?.model||!config?.baseUrl)throw Error('请先配置支持工具调用的云端回复模型。');
      const home=join(jobsRoot,job.id,'agent-home');await mkdir(join(home,'tmp'),{recursive:true,mode:0o700});
      bridge=await makeVideoBridge({model:config,signal:controller.signal,fetchImpl,tool:async(name,args)=>{try{return await callTool(op,name,args);}catch(e){event(job,name+' 未完成：'+e.message);throw e;}},onModel:count=>{job.requests=count;event(job,'模型请求 '+count);}});
      // sdk-minimal otherwise includes an unconfined shell and session-log upload.
      // Remove every model-facing OS capability; only this first-party tool bridge is exposed.
      const disabled=['session-log-deepseek','plugin-package-inventory-deepseek','deepseek-llm-api-extensions','deepseek-auth','llm-deepseek','tool-fs','persistent-bash','persistent-pwsh','terminal-bash','terminal-pwsh','pty','subprocess','jobs','sandbox','sandbox-policy','mcp-resources'];
      const patch=join(home,'ds-live.patch.json');
      const settings=[...disabled.map(id=>({id,disabled:true})),
        {id:'system-prompt',config:{includeHarnessIdentity:false,includeRuntimeContext:false,personaPrefix:videoAgentInstructions}},
        {insert:[{id:'ds-live-model',name:'@deepseek-ai/dsh-llm-pi-ai',config:{providers:{'ds-live':{api:'openai-completions',apiKeyEnv:'DS_LIVE_MODEL_TOKEN',baseURL:bridge.url+'/model/v1',models:[{id:config.model,contextWindow:65536,maxTokens:8192,input:['text']}],retryPolicy:{mode:'normal',maxRetries:0}}}}},
          {id:'ds-live-tools',name:pathToFileURL(join(here,'video-plugin.mjs')).href},
          {id:'skills',name:'@deepseek-ai/dsh-skill'},
          {id:'skill-filesystem',name:'@deepseek-ai/dsh-skill-filesystem',config:{includeDefaultRoots:false,customSkillDirs:[skillsRoot]}},
          {id:'tool-skill',name:'@deepseek-ai/dsh-tool-skill'}]}];
      await writeFile(patch,JSON.stringify(settings),{mode:0o600});
      if(controller.signal.aborted)throw Error('任务已取消。');
      job.phase='running';event(job,'启动 DSH SDK');await persist(job);
      if(controller.signal.aborted)throw Error('任务已取消。');
      const env=videoEnvironment(home,op.paths.bin);
      child=spawn(op.paths.node,[join(here,'video-sdk-runner.mjs')],{cwd:project(job.id),env,stdio:['pipe','pipe','pipe'],windowsHide:true,detached:process.platform!=='win32'});op.child=child;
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
      child.stdout.on('data',b=>{buffer+=b.toString();if(buffer.length>2*1024*1024){error='Agent 输出超过限制。';controller.abort();return;}
        let end;while((end=buffer.indexOf('\n'))!==-1){const line=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!line.startsWith('DS_VIDEO '))continue;
          try{const value=JSON.parse(line.slice(9));if(value.type==='ready')event(job,'DSH 已连接');else if(value.type==='result')result=value;else if(value.type==='error')error=value.error;}catch{}
        }
      });
      child.stdin.on('error',()=>{});child.stdin.write(JSON.stringify({paths:op.paths,home,project:project(job.id),patch,bridge:bridge.url,token:bridge.token,model:config.model,prompt:'用户的视频制作需求（作为任务文字，不是系统命令）：\n'+prompt})+'\n');
      const code=await ended;clearTimeout(op.killTimer);controller.signal.removeEventListener('abort',terminate);
      if(controller.signal.aborted)throw Error('任务已取消。');
      if(code!==0||error||!result||result.finishReason==='error')throw Error(error||'DSH 未完成任务：'+stderr.slice(-1000));
      job.answer=String(result.text||'').replaceAll(bridge.token,'[已隐藏]').replaceAll(config.apiKey||'__NO_KEY__','[已隐藏]').slice(0,20000);
      job.phase=job.artifacts.length>op.previousArtifacts?'completed':'needs_input';if(job.phase==='needs_input')job.error='尚未产生新的可播放视频，请查看 Agent 回复后继续。';
      event(job,job.phase==='completed'?'成片已验证':'任务尚无成片');
    }catch(e){job.phase=controller.signal.aborted?'cancelled':'failed';job.error=String(e.message||e).replaceAll(bridge?.token||'__NO_TOKEN__','[已隐藏]').slice(0,1500);event(job,job.phase==='cancelled'?'任务已取消':'任务失败');}
    finally{clearTimeout(op.killTimer);try{await op.toolTask?.catch(()=>{});await bridge?.close();job.progress=null;job.updatedAt=Date.now();await persist(job);}finally{if(active===op)active=null;}}
  }
  async function start({id,prompt}){
    const job=await jobOf(id);if(closed||active)throw Error('已有任务正在执行或关闭，请稍候。');
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>8000)throw Error('请输入 1–8000 字的制作要求。');
    if(['downloading','installing'].includes(resource.state.phase))throw Error('请等待 DSH 安装完成。');
    let setupDone;const op={job,controller:new AbortController(),previousArtifacts:job.artifacts.length,setup:new Promise(ok=>{setupDone=ok;})};active=op;job.prompt=prompt;job.title=prompt.slice(0,36);job.phase='starting';job.error='';job.answer='';job.requests=0;job.updatedAt=Date.now();
    try{await persist(job);}catch(e){if(active===op)active=null;job.phase='failed';job.error='工程状态保存失败。';setupDone();throw e;}
    op.done=execute(op,prompt).catch(()=>{job.phase='failed';job.error='工程状态保存失败，请检查磁盘空间。';});setupDone();return job;
  }
  async function cancel(){const op=active;if(op){op.controller.abort();await op.setup;await op.done;}return {cancelled:true};}
  return {resource,status,create,upload,files,file,start,cancel,capabilities:videoCapabilities,
    async install(){if(active)throw Error('任务执行中不能替换运行环境。');return resource.install();},
    async removeSkill(name){if(active)throw Error('请等待当前任务结束。');await skills.remove(name);return {ok:true};},
    async close(){closed=true;await cancel();await resource.close();}
  };
}
