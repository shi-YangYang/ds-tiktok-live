// Project the SDK wire protocol before crossing the worker boundary. No prompts,
// assistant blocks, tool arguments/results, reasoning or model-issued ids leave here.
const count=n=>Number.isSafeInteger(n)&&n>=0;
const stamp=n=>count(n)&&n>0?n:Date.now();
const statuses=new Set(['completed','aborted','error','max-tokens','refusal','ok']);
const status=s=>statuses.has(s)?s:'unknown';
const toolName=s=>typeof s==='string'&&/^[A-Za-z][\w.:-]{0,79}$/.test(s)?s:'tool';
const kinds=new Set(['turn/start','turn/end','step/start','step/end','assistant/message','assistant/attempt','tool/call','tool/result']);
export function sdkTraceObserver(root,send){
  const agents=new Map([[root,0]]),calls=new Map(),starts=new Map();
  let callNo=0;
  const emit=row=>send({type:'studio-trace',row});
  return n=>{
    const p=n.params;
    if(n.method==='subagent.started'||n.method==='subagent.finished'){
      const parent=agents.get(p.parentSessionId);
      if(parent===undefined||!p.childSessionId||p.childSessionId===root)return;
      if(!agents.has(p.childSessionId))agents.set(p.childSessionId,agents.size);
      const agent=agents.get(p.childSessionId);
      emit({kind:n.method,at:Date.now(),agent,parent,...(n.method==='subagent.finished'?{state:status(p.stopReason??p.status)}:{})});
      return;
    }
    if(n.method!=='session.event'||!agents.has(p.sessionId))return;
    const e=p.event,d=e?.data;
    if(!d||!kinds.has(e.type))return;
    const agent=agents.get(p.sessionId),row={kind:e.type,at:stamp(e.time),agent};
    if(count(e.seq))row.seq=e.seq;
    if(count(d.turn))row.turn=d.turn;
    if(count(d.step))row.step=d.step;
    const interval=agent+':'+d.turn+(e.type.startsWith('turn/')?'':':'+d.step);
    if(e.type==='turn/start'||e.type==='step/start')starts.set(interval,row.at);
    if(e.type==='turn/end'||e.type==='step/end'){
      const start=starts.get(interval);
      if(start!==undefined){row.ms=Math.max(0,row.at-start);starts.delete(interval);}
      if(e.type==='turn/end')row.state=status(d.reason?.kind);
    }
    if(e.type==='tool/call'||e.type==='tool/result'){
      const id=d.callId??d.message?.toolCallId,key=agent+':'+id;
      if(e.type==='tool/call'){
        row.name=toolName(d.name);row.call=++callNo;
        if(id)calls.set(key,{name:row.name,call:row.call,at:row.at});
      }else{
        const call=calls.get(key);if(call){row.name=call.name;row.call=call.call;row.ms=Math.max(0,row.at-call.at);calls.delete(key);}
        row.state=d.message?.isError?'error':'ok';
      }
    }
    if(e.type==='assistant/message'){
      // pi-ai fills all token fields with zero when the provider omits usage.
      // Only positive corroborating SDK totals are informative for this message.
      const u=d.usage;
      if(count(u?.totalTokens)&&u.totalTokens>0&&count(u.outputTokens)&&u.outputTokens<=u.totalTokens)
        row.tokens={input:u.totalTokens-u.outputTokens,output:u.outputTokens};
      if(d.interrupted)row.state='aborted';
    }
    emit(row);
  };
}
export function turnTrace(assistant){
  return assistant.trace??={events:[],agents:[],dropped:0,usage:{requests:0,reported:0,input:0,output:0,total:0}};
}
export function recordSdkRow(assistant,row){
  const trace=turnTrace(assistant);
  if(row.kind==='subagent.started'||row.kind==='subagent.finished'){
    let child=trace.agents.find(a=>a.id===row.agent);
    if(!child){child={id:row.agent,parent:row.parent};trace.agents.push(child);}
    if(row.kind==='subagent.started')child.startedAt=row.at;
    else{child.endedAt=row.at;child.state=row.state;}
  }
  trace.events.push(row);
  if(trace.events.length>400){trace.events.shift();trace.dropped++;}
}
// Consume the last cumulative provider usage sample once per actual HTTP request.
// Pi-ai's zero-filled SDK usage alone cannot distinguish a missing provider sample.
export function recordProviderUsage(assistant,u){
  const input=u?.prompt_tokens,output=u?.completion_tokens,total=u?.total_tokens??(input+output);
  if(!count(input)||!count(output)||!count(total)||total!==input+output)return;
  const usage=turnTrace(assistant).usage;
  usage.reported++;usage.input+=input;usage.output+=output;usage.total+=total;
  const deepSeek=u.prompt_cache_hit_tokens,openAI=u.prompt_tokens_details?.cached_tokens;
  const hit=deepSeek??openAI;
  // Missing is not zero. Only count the input base paired with a usable sample.
  if(!count(hit)||hit>input||(deepSeek!=null&&openAI!=null&&deepSeek!==openAI))return;
  const cache=usage.cache??={reported:0,input:0,hit:0};
  cache.reported++;cache.input+=input;cache.hit+=hit;
}
