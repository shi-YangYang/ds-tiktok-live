// The SDK worker is per turn. Keep plugin choices and the app-lifetime task clock in the host.
import {mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {studioPluginDirectory} from './studio-plugin-directory.mjs';
import {videoJSON} from '../video/video-files.mjs';
import {automatedPrompt} from '../model/model-settings.mjs';

const plugins=[
  {id:'tool-todo',label:'任务清单',description:'向 Agent 提供 Harness 原生 todo_write 工具。'},
  {id:'command-compact',label:'压缩上下文',description:'提供 /compact 指令，用于整理较长的会话历史。'}
];
const commands=[
  {command:'/permission',label:'选择会话访问权限',local:true},
  {command:'/plan',label:'进入计划模式'},
  {command:'/plan off',label:'退出计划模式'},
  {command:'/goal',label:'查看当前目标'},
  {command:'/goal ',usage:'/goal <目标>',label:'创建会话目标；插入后填写要完成的目标。'},
  {command:'/goal pause',label:'暂停当前目标'},
  {command:'/goal resume',label:'恢复已暂停的目标'},
  {command:'/compact',label:'压缩会话上下文（可能调用模型）',plugin:'command-compact'}
];
const kinds={prompt:'定时提示',status:'直播状态快照',resources:'资源状态快照'};
const validName=v=>typeof v==='string'&&v.length<=64&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v);
const trim=(v,n,label)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>n)throw Error(label+'内容为空或过长。');return v.trim();};
const requireConfirmed=b=>{if(b.confirmed!==true)throw Error('请先确认本次操作。');};
function parseSkill(text){
  if(typeof text!=='string'||Buffer.byteLength(text)>65536||text.includes('\0'))throw Error('请选择不超过 64 KiB 的 UTF-8 SKILL.md。');
  const match=/^---\n([\s\S]*?)\n---\n([\s\S]+)$/.exec(text.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n'));
  if(!match||!match[2].trim())throw Error('SKILL.md 需包含 name、单行 description 和正文。');
  const fields=Object.create(null);
  for(const line of match[1].split('\n')){
    if(!line.trim())continue;
    const m=/^(name|description):[ \t]*(.+?)\s*$/.exec(line);
    if(!m||Object.hasOwn(fields,m[1]))throw Error('仅支持 name 和单行 description 字段的声明式 Skill。');
    fields[m[1]]=m[2].replace(/^(["'])(.*)\1$/,'$2');
  }
  if(!validName(fields.name)||!fields.description||fields.description.length>512||/[\x00-\x1f]/.test(fields.description))throw Error('Skill 名称或说明无效。');
  // Rebuild front matter from scalars, never load imported YAML tags or code.
  return {name:fields.name,description:fields.description,markdown:'---\nname: '+JSON.stringify(fields.name)+'\ndescription: '+JSON.stringify(fields.description)+'\n---\n'+match[2]};
}
function store(root,name,fallback){
  const file=join(root,name);let pending=Promise.resolve();
  async function read(){try{return JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return structuredClone(fallback);throw e;}}
  const get=()=>pending.then(read);
  function update(change){
    const op=pending.then(async()=>{const state=await read(),result=await change(state);await mkdir(root,{recursive:true,mode:0o700});await videoJSON(file,state);return result;});
    pending=op.catch(()=>{});return op;
  }
  return {get,update,done:()=>pending};
}
export function makeStudioManagement({runtime,controls,model,resource,isRunning=()=>false,now=Date.now,tickMs=10000}){
  const root=join(runtime,'studio-agent','management');
  const prefs=store(root,'plugins.json',{disabled:[],skills:[]}),tasks=store(root,'tasks.json',[]);
  const directory=studioPluginDirectory(resource);
  let epoch=0,closed=false,ticking=false,alarmError='',flight=null;
  const checkIdle=()=>{if(isRunning())throw Error('请等待当前 Agent 任务结束后再更改插件。');};
  const skillDir=id=>join(root,'skills',id);
  async function pluginList(p){return {directory:await directory.list(p.bundles),items:plugins.map(row=>({...row,enabled:!p.disabled.includes(row.id)})),skills:p.skills};}
  async function patch(){
    const p=await prefs.get(),rows=plugins.filter(x=>p.disabled.includes(x.id)).map(x=>({id:x.id,disabled:true}));
    const dirs=p.skills.filter(x=>x.enabled).map(x=>skillDir(x.id));
    // A separate provider preserves the profile's bundled and project skill roots.
    if(dirs.length)rows.push({insert:[{id:'ds-live-imported-skills',name:'@deepseek-ai/dsh-skill-filesystem',config:{providerName:'ds-live-import',includeDefaultRoots:false,customSkillDirs:dirs,watch:false}}]});
    return rows;
  }
  async function updatePlugin(b){
    requireConfirmed(b);checkIdle();
    let deleted;
    const result=await prefs.update(async p=>{
      checkIdle();
      if(b.action==='bundle'&&typeof b.enabled==='boolean'){
        await directory.check(b.id);p.bundles=(p.bundles||[]).filter(id=>id!==b.id);if(b.enabled)p.bundles.push(b.id);
      }else if(b.action==='set'&&typeof b.enabled==='boolean'&&plugins.some(x=>x.id===b.id)){
        p.disabled=p.disabled.filter(id=>id!==b.id);if(!b.enabled)p.disabled.push(b.id);
      }else if(b.action==='import'){
        const {name,description,markdown}=parseSkill(b.markdown);
        if(p.skills.some(s=>s.name===name)||p.skills.length>=64)throw Error('Skill 已存在或导入数量已达上限（64 个）。');
        const id=randomUUID(),dir=join(skillDir(id),name);await mkdir(dir,{recursive:true,mode:0o700});
        await writeFile(join(dir,'SKILL.md'),markdown,{mode:0o600,flag:'wx'});
        p.skills.push({id,name,description,enabled:true});
      }else{
        const item=p.skills.find(x=>x.id===b.id);if(!item)throw Error('插件或 Skill 不存在。');
        if(b.action==='set'&&typeof b.enabled==='boolean')item.enabled=b.enabled;
        else if(b.action==='remove'){p.skills=p.skills.filter(x=>x!==item);deleted=item.id;}
        else throw Error('插件操作无效。');
      }
      return pluginList(p);
    });
    epoch++;
    if(deleted)await rm(skillDir(deleted),{recursive:true,force:true});
    return result;
  }
  const later=(task)=>now()+task.minutes*60000;
  const find=(all,id)=>{const task=all.find(t=>t.id===id);if(!task)throw Error('自动化任务不存在。');return task;};
  // A restart never catches up missed calls. Only a fresh future occurrence can run.
  const ready=tasks.get().then(all=>all.some(t=>t.enabled||t.last?.state==='running')&&tasks.update(rows=>{
    for(const t of rows){if(t.enabled)t.nextAt=later(t);if(t.last?.state==='running')t.last={state:'interrupted',at:now(),text:'应用已退出，本次任务未重试。'};}
  }));
  ready.catch(()=>{}); // Surface storage errors through the next request, not an unhandled rejection.
  async function runTask(id,scheduled=false){
    if(closed||flight)throw Error('已有自动化任务正在运行或应用正在关闭。');
    const controller=new AbortController();let done;
    flight={id,controller,done:new Promise(resolve=>{done=resolve;})};
    try{
      const task=await tasks.update(rows=>{
        const t=find(rows,id);
        if(scheduled&&(!t.enabled||t.nextAt>now()))throw Error('任务计划已变更。');
        if(scheduled)t.nextAt=later(t);
        t.last={at:now(),state:'running',text:''};return structuredClone(t);
      });
      let last;
      try{
        controller.signal.throwIfAborted();
        const text=task.kind==='prompt'?await automatedPrompt(await model(),task.prompt,controller.signal):
          JSON.stringify((await controls.execute(task.kind==='status'?'ds_live_get_status':'ds_live_get_resources',{},{signal:controller.signal})).data,null,2);
        last={at:now(),state:'done',text};
      }catch(e){last={at:now(),state:controller.signal.aborted?'interrupted':'failed',text:controller.signal.aborted?'应用关闭，本次任务中断。':String(e.message).slice(0,500)};}
      await tasks.update(rows=>{find(rows,id).last=last;});
    }finally{flight=null;done();}
  }
  async function tick(){
    if(closed||flight||ticking)return;ticking=true;
    try{
      await ready;
      const next=(await tasks.get()).filter(t=>t.enabled&&t.nextAt<=now()).sort((a,b)=>a.nextAt-b.nextAt)[0];
      if(next&&!closed&&!flight)await runTask(next.id,true);alarmError='';
    }catch(e){alarmError=e.message;}finally{ticking=false;}
  }
  const timer=setInterval(()=>void tick(),tickMs);timer.unref();
  async function taskList(){await ready;return {items:await tasks.get(),kinds,alarmError};}
  async function updateTask(b){
    requireConfirmed(b);await ready;
    if(closed)throw Error('应用正在关闭。');
    if(b.action==='run'){await runTask(b.id);return taskList();}
    await tasks.update(rows=>{
      if(b.id&&flight?.id===b.id)throw Error('请等待这次执行结束。');
      if(b.action==='save'){
        if(!Object.hasOwn(kinds,b.kind)||!Number.isInteger(b.minutes)||b.minutes<5||b.minutes>10080||typeof b.enabled!=='boolean')throw Error('请选择任务类型及 5 至 10080 分钟的间隔。');
        const fields={title:trim(b.title,80,'任务名称'),kind:b.kind,prompt:b.kind==='prompt'?trim(b.prompt,4000,'任务提示'):'',minutes:b.minutes,enabled:b.enabled};
        if(!b.id&&rows.length>=32)throw Error('自动化任务最多 32 个。');
        const t=b.id?find(rows,b.id):{id:randomUUID(),last:null};Object.assign(t,fields);
        t.nextAt=t.enabled?later(t):null;if(!b.id)rows.push(t);
      }else{
        const t=find(rows,b.id);
        if(b.action==='set'&&typeof b.enabled==='boolean'){t.enabled=b.enabled;t.nextAt=t.enabled?later(t):null;}
        else if(b.action==='remove')rows.splice(rows.indexOf(t),1);
        else throw Error('自动化任务操作无效。');
      }
    });return taskList();
  }
  return {patch,bundlePaths:async()=>directory.patchPaths((await prefs.get()).bundles),get revision(){return epoch;},tick,
    async list(panel){
      if(panel==='automation')return taskList();
      const p=await prefs.get();
      if(panel==='plugins')return pluginList(p);
      if(panel==='commands')return {items:commands.filter(c=>!c.plugin||!p.disabled.includes(c.plugin))};
      throw Error('管理页面不存在。');
    },
    mutate(panel,b){if(panel==='automation')return updateTask(b);if(panel==='plugins')return updatePlugin(b);throw Error('此页面不可修改。');},
    async close(){closed=true;clearInterval(timer);const op=flight;op?.controller.abort();await Promise.all([ready.catch(()=>{}),op?.done,prefs.done(),tasks.done()]);}
  };
}
