// Product tools are registered alongside (not in place of) the installed Harness profile.
import {installSteering} from './studio-steer-plugin.mjs';
import {videoMcpTools} from '../video/video-mcp.mjs';
import {studioCatalogue} from './studio-capabilities.mjs';
export const name='ds-live-studio-tools';
export const inject=['tools','mcpManager','agents'];
export function apply(ctx){
  const endpoint=process.env.DS_LIVE_BRIDGE,token=process.env.DS_LIVE_BRIDGE_TOKEN;
  if(!endpoint||!token)throw Error('ds-live tool bridge unavailable');
  installSteering(ctx,endpoint,token);
  let mcp;
  for(const {definition} of studioCatalogue())ctx.tools.register({...definition,
    output:{schema:{},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},
    async execute(args,exec){
      const managesMcp=['ds_mcp_connect','ds_mcp_list','ds_mcp_disconnect'].includes(definition.name);
      if(managesMcp&&definition.name==='ds_mcp_list'){mcp??=videoMcpTools(ctx,{restore:false,cwd:process.env.DS_LIVE_TOOL_CWD});return (await mcp)(definition.name,args,exec.signal);}
      const res=await fetch(endpoint+'/tools',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({name:definition.name,args}),signal:exec.signal});
      const result=await res.json();if(!res.ok)throw Error(result.error||'操作失败');if(managesMcp&&result.outcome==='approved'){mcp??=videoMcpTools(ctx,{restore:false,cwd:process.env.DS_LIVE_TOOL_CWD});return (await mcp)(definition.name,args,exec.signal);}
      return result;
    }
  });
}
