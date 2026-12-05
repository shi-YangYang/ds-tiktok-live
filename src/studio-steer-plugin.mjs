// The public SDK prompt endpoint always targets next-turn. Use the pinned
// engine's own agent.steer instead, so corrections never restart the worker or
// become a separate turn. No model-facing command, capability, or localhost
// input endpoint is added to the native process.
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline';
import {Readable} from 'node:stream';
export function installSteering(ctx,endpoint,token){
  const {DS_LIVE_SDK_ENTRY:entry,DS_LIVE_ROOT_SESSION:sessionId}=process.env;
  if(!entry||!sessionId)return;
  const controller=new AbortController(),{signal}=controller;
  const post=body=>fetch(endpoint+'/studio/control',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},signal,body:JSON.stringify({sessionId,...body})});
  async function listen(agent){
    const {createUserMessage}=await import(pathToFileURL(createRequire(entry).resolve('@deepseek-ai/dsh-llm')));
    const res=await post({kind:'listen'});if(!res.ok||!res.body)return;
    try{for await(const line of createInterface({input:Readable.fromWeb(res.body)})){
      const {id,prompt}=JSON.parse(line);let accepted=false;
      // A late frame must never wake an idle root or reach a subagent.
      if(!signal.aborted&&ctx.agents.get(sessionId)===agent&&agent.status==='running'&&ctx.agents.turnBoundaryOf(agent.session).openTurnStartSeq!==null){
        agent.steer(createUserMessage({content:[{type:'text',text:prompt}],source:{kind:'user',clientTimeZone:'Asia/Shanghai'}}));accepted=true;
      }
      await post({kind:'receipt',id,accepted});
    }}finally{controller.abort();}
  }
  ctx.on('agent/created',({agent})=>{if(agent.id===sessionId)void listen(agent).catch(()=>{});});
  ctx.effect(()=>()=>controller.abort());
}
