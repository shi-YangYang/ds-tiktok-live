import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {videoJSON} from './video-files.mjs';
// This module runs inside the SDK, so discovered MCP tools join its native registry.
export async function videoMcpTools(ctx,{restore=true,cwd=process.cwd()}={}){
  const file=join(process.env.DSH_HOME,'ds-live-mcp.json'),entries={},disposers=new Map();
  const views=()=>ctx.mcpManager.list().map(x=>({name:x.name,configured:x.configured,state:x.status.state,reason:x.status.reason}));
  const lifetime=new AbortController();ctx.effect(()=>()=>lifetime.abort());
  async function removed(name,signal){
    const wait=AbortSignal.any([signal,lifetime.signal,AbortSignal.timeout(15000)]);
    for await(const rows of ctx.mcpManager.watch(wait)){
      const row=rows.find(x=>x.name===name);if(!row)return;
      if(row.status.state==='failed'&&row.status.reason==='cleanup')throw Error('MCP 清理未确认，请停止当前任务后重试。');
    }
    throw Error('MCP 断开未完成。');
  }
  let saved={};try{if(restore)saved=JSON.parse(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw Error('本工程 MCP 配置无法读取。');}
  for(const [name,entry] of Object.entries(saved)){disposers.set(name,ctx.mcpManager.register(name,entry));entries[name]=entry;}
  // Restored servers must publish their tools before the first model request.
  await ctx.mcpManager.whenSettled(lifetime.signal);
  return async(name,args,signal)=>{
    if(name==='ds_mcp_list')return views();
    if(!/^[a-z][a-z0-9_-]{0,47}$/.test(args.name||''))throw Error('MCP 名称请使用小写字母、数字、横线或下划线。');
    if(name==='ds_mcp_disconnect'){
      disposers.get(args.name)?.();disposers.delete(args.name);delete entries[args.name];if(restore)await videoJSON(file,entries);await removed(args.name,signal);return {name:args.name,disconnected:true};
    }
    if(disposers.has(args.name))throw Error('同名 MCP 已存在；请先断开再更换配置。');
    const entry={transport:args.transport,...(args.transport==='stdio'?{cwd,command:args.command,args:args.args||[],env:args.env||{}}:{url:args.url,headers:args.headers||{}})};
    // Do not forward the model bridge credentials to arbitrary child servers.
    if(entry.transport==='stdio')entry.env={...entry.env,DS_LIVE_MODEL_TOKEN:'',DS_LIVE_BRIDGE_TOKEN:'',DS_LIVE_BRIDGE:''};
    const dispose=ctx.mcpManager.register(args.name,entry);disposers.set(args.name,dispose);
    await ctx.mcpManager.whenSettled(signal);
    const state=views().find(x=>x.name===args.name);
    if(signal?.aborted){dispose();disposers.delete(args.name);throw Error('任务已取消。');}
    if(state?.state!=='connected'){dispose();disposers.delete(args.name);await removed(args.name,signal);return {...state,error:'MCP 未连接；请检查服务地址、启动命令或所需授权。'};}
    entries[args.name]=entry;if(restore)await videoJSON(file,entries);return state;
  };
}
