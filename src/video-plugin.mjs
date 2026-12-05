import {videoTools} from './video-tool-schema.mjs';
export const name='ds-live-video-tools';
export const inject=['tools'];
export function apply(ctx){
  const endpoint=process.env.DS_LIVE_BRIDGE,token=process.env.DS_LIVE_BRIDGE_TOKEN;
  if(!endpoint||!token)throw Error('ds-live tool bridge unavailable');
  for(const definition of videoTools)ctx.tools.register({...definition,
    output:{schema:{},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},
    async execute(args,exec){
      const response=await fetch(endpoint+'/tools',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({name:definition.name,args}),signal:exec.signal});
      const value=await response.json();if(!response.ok)throw Error(value.error||'Tool failed');return value;
    }
  });
}
