import {access,mkdtemp,readdir,rm,stat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join,dirname,isAbsolute,delimiter,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {readWorkspaceText,resolveWorkspaceDirectory} from './general-files.mjs';
import {extensionTools} from './general-extension-catalogue.mjs';

const SKILLS='.agents/skills',CONFIG='.ds-live/mcp.json',names=new Map(extensionTools.map(x=>[x.definition.name,x]));
const validName=s=>typeof s==='string'&&/^[\p{L}\p{N}_-][\p{L}\p{N}._-]{0,95}$/u.test(s)&&!s.endsWith('.');
const object=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const receipt=(data,summary,outcome='done')=>({outcome,data,summary});
const plainString=s=>typeof s==='string'&&!/[\x00-\x1f\x7f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/u.test(s);
function validate(name,args){
  const item=names.get(name);
  if(!item||!object(args))throw Error('扩展工具或参数无效。');
  const properties=item.definition.parameters.properties;
  if(Object.keys(args).some(k=>!Object.hasOwn(properties,k))||Object.keys(properties).some(k=>!Object.hasOwn(args,k)))
    throw Error('扩展工具参数与定义不符。');
  for(const [k,v] of Object.entries(args)){
    if(k==='arguments'){
      if(!object(v)||Buffer.byteLength(JSON.stringify(v))>8192)throw Error('MCP 工具参数必须是可供确认的 JSON 对象（不超过 8 KiB）。');
    }else if(!validName(v))throw Error('扩展名称无效。');
  }
  return item;
}
async function skills(ctx){
  let folder;
  try{folder=await resolveWorkspaceDirectory(ctx,SKILLS);}catch(e){if(e.code==='ENOENT')return [];throw e;}
  const found=[];
  for(const entry of (await readdir(folder,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    if(!entry.isDirectory()||!validName(entry.name))continue;
    const directory=await resolveWorkspaceDirectory(ctx,SKILLS+'/'+entry.name);
    if((await readdir(directory,{withFileTypes:true})).some(f=>f.name==='SKILL.md'&&f.isFile()))
      found.push({name:entry.name,path:SKILLS+'/'+entry.name+'/SKILL.md'});
  }
  return found;
}
async function servers(ctx){
  let raw;
  try{raw=await readWorkspaceText(ctx,CONFIG);}catch(e){if(e.code==='ENOENT')return Object.create(null);throw e;}
  let obj;try{obj=JSON.parse(raw);}catch{throw Error('工作区 MCP 配置不是有效的 JSON。');}
  if(!object(obj)||!object(obj.mcpServers))throw Error('请在 .ds-live/mcp.json 中配置 mcpServers。');
  const entries=Object.create(null);
  for(const [name,val] of Object.entries(obj.mcpServers)){
    if(!validName(name)||!object(val)||Object.keys(val).some(k=>!['command','args','type','transport'].includes(k))||
      [val.type,val.transport].some(t=>t!==undefined&&t!=='stdio')||!plainString(val.command)||!val.command.trim()||
      !Array.isArray(val.args??[])||!(val.args??[]).every(plainString)||JSON.stringify(val).length>8192)
      throw Error('MCP 配置仅支持具名 stdio 服务的 command、args；不要在启动配置中写入密钥。');
    entries[name]={command:val.command,args:val.args??[]};
  }
  return entries;
}
async function commandPath(command,ctx){
  // Never use a workspace-local PATH entry or let Windows silently invoke a batch file through cmd.
  const win=process.platform==='win32';
  let candidates;
  if(command==='node'||(win&&command.toLowerCase()==='node.exe'))candidates=[ctx.paths?.node||process.execPath];
  else if(isAbsolute(command))candidates=[command];
  else{
    if(!/^[\w.-]+$/.test(command)||command==='.'||command==='..')throw Error('MCP 命令请用绝对路径或 PATH 中的程序名。');
    const name=win&&!extname(command)?command+'.exe':command;
    candidates=(process.env.PATH||'').split(delimiter).filter(p=>isAbsolute(p)).map(p=>join(p,name));
  }
  for(const file of candidates){
    if(win&&extname(file).toLowerCase()!=='.exe')continue;
    try{if((await stat(file)).isFile()){await access(file,constants.X_OK);return file;}}catch{}
  }
  throw Error('找不到可执行的 MCP 程序；请检查工作区配置。');
}
function safeResult(value){
  if(Buffer.byteLength(JSON.stringify(value))>128*1024)throw Error('MCP 返回内容过大，请缩小请求。');
  return value;
}
async function mcpRequest(ctx,exe,argv,operation){
  if(!ctx.engineRoot||!isAbsolute(ctx.engineRoot))throw Error('请先在资源中心准备 DSH。');
  let Client,StdioClientTransport,defaultEnv;
  try{
    const fromEngine=createRequire(join(ctx.engineRoot,'package.json'));
    ({Client}=fromEngine('@modelcontextprotocol/client'));
    ({StdioClientTransport,DEFAULT_INHERITED_ENV_VARS:defaultEnv}=fromEngine('@modelcontextprotocol/client/stdio'));
  }catch{throw Error('DSH 的 MCP 客户端不可用，请在资源中心修复 DSH。');}
  const home=await mkdtemp(join(tmpdir(),'ds-live-mcp-'));
  let client;
  try{
    const env=Object.fromEntries(defaultEnv.map(k=>[k,'']));
    const path=(process.env.PATH||'').split(delimiter).filter(isAbsolute);
    Object.assign(env,{HOME:home,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,TMPDIR:home,TMP:home,TEMP:home,PATH:[dirname(exe),...path].join(delimiter)});
    if(process.platform==='win32')for(const k of ['SYSTEMROOT','WINDIR','COMSPEC','PATHEXT','SYSTEMDRIVE'])if(process.env[k])env[k]=process.env[k];
    const transport=new StdioClientTransport({command:exe,args:argv,cwd:ctx.root,env,stderr:'ignore',maxBufferSize:512*1024});
    client=new Client({name:'ds-live',version:'1.0.0'},{listMaxPages:16});
    const signal=AbortSignal.any([ctx.signal,AbortSignal.timeout(45000)]);
    signal.throwIfAborted();
    await client.connect(transport,{signal,timeout:12000});
    signal.throwIfAborted();
    return await operation(client,{signal,timeout:30000});
  }catch{
    ctx.signal.throwIfAborted();
    // Untrusted MCP errors and stderr may contain account data; don't copy them to the session ledger.
    throw Error('MCP 服务未返回可用结果。请检查启动程序、工具名称与参数。');
  }finally{
    try{await client?.close();}finally{await rm(home,{recursive:true,force:true});}
  }
}
export async function runExtensionTool(name,args,ctx){
  const item=validate(name,args);ctx.signal.throwIfAborted();
  if(name==='ds_skill_list'){
    const rows=await skills(ctx);return receipt(rows,'工作区有 '+rows.length+' 个 Skill');
  }
  if(name==='ds_skill_read'){
    const path=SKILLS+'/'+args.name+'/SKILL.md',content=await readWorkspaceText(ctx,path);
    return receipt({name:args.name,path,content},'已读取 Skill '+args.name);
  }
  const entries=await servers(ctx);
  if(name==='ds_mcp_servers'){
    const rows=Object.keys(entries).sort().map(name=>({name,transport:'stdio'}));
    return receipt(rows,'已配置 '+rows.length+' 个 MCP 服务，未启动');
  }
  const server=entries[args.server];
  if(!server)throw Error('工作区未配置这个 MCP 服务。');
  const cmd=await commandPath(server.command,ctx),call=name==='ds_mcp_call';
  const detail='在 '+ctx.root+' 启动本机进程（非沙箱）：'+JSON.stringify([cmd,...server.args])+'。'+
    (call?'执行 '+args.tool+'，参数：'+JSON.stringify(args.arguments):'仅发现工具，不调用工具。');
  const yes=await ctx.approve({tool:name,label:item.label,detail});ctx.signal.throwIfAborted();
  if(!yes)return receipt({started:false},'已拒绝，未启动 MCP','denied');
  const now=(await servers(ctx))[args.server];
  if(JSON.stringify(now)!==JSON.stringify(server))throw Error('等待确认时 MCP 配置已变化，本次未启动。');
  const r=await mcpRequest(ctx,cmd,server.args,async(client,options)=>{
    if(!call){
      const result=await client.listTools({},options);
      return safeResult(result.tools.map(({name,description,inputSchema})=>({name,description,inputSchema})));
    }
    const result=await client.callTool({name:args.tool,arguments:args.arguments},options);
    // Return data to the originating conversation only; history holds the receipt, not raw stdio.
    return safeResult({isError:!!result.isError,content:result.content,...(result.structuredContent===undefined?{}:{structuredContent:result.structuredContent})});
  });
  return receipt(r,call?(r.isError?'MCP 工具返回错误':'MCP 工具已返回结果'):('发现 '+r.length+' 个 MCP 工具'),call&&r.isError?'not_applied':'done');
}
