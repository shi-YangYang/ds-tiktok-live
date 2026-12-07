// These aren't tools. The SDK launch keeps the official sdk/base tool rows and
// provider-specific capability checks intact; ds-live owns its private model route.
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
export const studioNativeDisabled=['session-log-deepseek','plugin-package-inventory-deepseek','session-telemetry-otel'];

export function studioNativeRuntime(c,emit){
  const waiting=new Map(),calls=new Map();
  const CANCEL={outcome:'cancelled'},DISMISS={cancelled:true};
  let closed=false;
  function ask(view,signal){
    if(closed||signal?.aborted)return Promise.resolve(null);
    const requestId=randomUUID();
    return new Promise(resolve=>{
      const finish=value=>{
        if(!waiting.delete(requestId))return;
        signal?.removeEventListener('abort',abort);resolve(value);
      };
      const abort=()=>{finish(null);emit({type:'interaction-cancelled',requestId});};
      waiting.set(requestId,finish);signal?.addEventListener('abort',abort,{once:true});
      emit({type:'interaction',requestId,...view});
    });
  }
  return {
    // Boot in the session-private scratch directory, not in a user's project
    // with potentially ambient .env/config. cwd/session workingDirectory is
    // still the actual project for upstream tools and its workspace-write policy.
    options:{profile:'sdk',cwd:c.project,processCwd:join(c.home,'tmp'),approvalRequests:true,
      onUserQuestion:async(request,{signal})=>{
        const questions=request.questions;
        if(!Array.isArray(questions)||!questions.length)return DISMISS;
        const r=await ask({kind:'question',tool:'ask_user_question',label:'Harness 提问',detail:'',questions},signal);
        if(!Array.isArray(r?.answers)||r.answers.length!==questions.length)return DISMISS;
        const answers=[];
        for(const q of questions){
          const entries=r.answers.filter(a=>a?.id===q.id);if(entries.length!==1)return DISMISS;
          const a=entries[0],selected=a.selected||[],choices=(q.options||[]).map(o=>o.label);
          if(!Array.isArray(selected)||selected.some(v=>!choices.includes(v))||
             new Set(selected).size!==selected.length||(!q.multiSelect&&selected.length>1)||
             (a.custom!==undefined&&typeof a.custom!=='string')||(q.intent&&!selected.length&&!a.custom?.trim()))return DISMISS;
          // A fixed approval decision cannot be answered with custom text.
          if(q.intent?.kind==='approval'&&(!selected.length||a.custom))return DISMISS;
          answers.push({id:q.id,selected,...(a.custom?{custom:a.custom}:{})});
        }
        return {answers};
      }},
    install(harness){
      harness.client.start();
      harness.client.onRequest(async(method,p)=>{
        if(method!=='approval/request')throw Error('不支持的 Harness 交互请求。');
        const bucket=calls.get(p.sessionId);
        const match=p.callId?bucket?.get(p.callId):[...(bucket?.values()||[])].filter(x=>x.name===p.toolName);
        const call=Array.isArray(match)?(match.length===1?match[0]:null):match;
        // Use only observed tool events and the SDK's own reason. Never read
        // an approval decision from model text or an exposed tool endpoint.
        // Pinned Harness stores the original provider argument JSON as a string.
        // Show it verbatim rather than displaying an escaped JSON-inside-JSON.
        const args=call?(typeof call.args==='string'?call.args:JSON.stringify(call.args,null,2)):'';
        const detail=[p.reason,args].filter(Boolean).join('\n\n');
        if(!detail||detail.length>256*1024||detail.includes(c.token))return {outcome:'rejected'};
        const r=await ask({kind:'approval',tool:p.toolName,label:'Harness · '+p.toolName,detail});
        return !r?CANCEL:{outcome:r.allow===true?'allowed-once':'rejected'};
      });
    },
    observe(n){
      if(n.method!=='session.event')return;
      const p=n.params,e=p.event,d=e?.data;if(!d?.callId||!p.sessionId)return;
      if(e.type==='tool/call'){
        let m=calls.get(p.sessionId);if(!m)calls.set(p.sessionId,m=new Map());
        m.set(d.callId,{name:d.name,args:d.arguments});
      }else if(e.type==='tool/result'){
        const m=calls.get(p.sessionId);m?.delete(d.callId);if(m?.size===0)calls.delete(p.sessionId);
      }
    },
    receive(v){if(v?.type==='interaction-result'&&typeof v.requestId==='string')waiting.get(v.requestId)?.(v);},
    close(){closed=true;for(const settle of [...waiting.values()])settle(null);calls.clear();}
  };
}
