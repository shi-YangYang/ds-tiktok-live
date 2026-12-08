import http from 'node:http';
import {modelAttribution} from '../model/model-attribution.mjs';
import {providerFor} from '../model/model-providers.mjs';
import {applyEffort,effortFor} from '../agent/studio-reasoning.mjs';
import {randomBytes} from 'node:crypto';
export async function videoBody(req){const all=[];for await(const b of req.body||req)all.push(b);return JSON.parse(Buffer.concat(all).toString()||'{}');}
export async function makeVideoBridge({model,reasoning,sessionId,tool,signal,onModel=()=>{},onTools,onUsage,fetchImpl=fetch,onControl}){
  const token=randomBytes(32).toString('hex');let requests=0,port;
  const server=http.createServer(async(req,res)=>{
    const json=(v,code=200)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(v));};
    if(req.headers.host!=='127.0.0.1:'+port||req.headers.authorization!=='Bearer '+token||req.method!=='POST'||signal.aborted)return json({error:'任务通道不可用。'},403);
    const disconnected=new AbortController(),requestSignal=AbortSignal.any([signal,disconnected.signal]);
    const disconnect=()=>{if(!res.writableEnded)disconnected.abort();};res.on('close',disconnect);
    const check=value=>{if(model.apiKey&&JSON.stringify(value).includes(model.apiKey))throw Error('模型返回内容含敏感字段，已阻止显示。');return value;};
    const sse=value=>{
      if(!res.headersSent)res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
      res.write('data: '+(value==='[DONE]'?value:JSON.stringify(check(value)))+'\n\n');
    };
    let usage;
    try{
      const data=await videoBody(req);
      if(req.url==='/studio/control'&&onControl)return onControl(data,res,json);
      if(req.url==='/tools')return json(await tool(data.name,data.args));
      if(req.url!=='/model/v1/chat/completions')return json({error:'接口不存在。'},404);
      onModel(++requests);if(onTools&&Array.isArray(data.tools))onTools(data.tools);
      const payload={...data,model:model.model,stream:!!data.stream};
      // The SDK may reinsert a catalog default. Never impose an output quota at the provider boundary.
      for(const key of ['max_tokens','max_completion_tokens','max_output_tokens'])delete payload[key];
      applyEffort(payload,reasoning,model.baseUrl);
      if(!payload.stream)delete payload.stream_options;
      if(!Array.isArray(payload.messages))throw Error('模型输入无效。');
      const provider=providerFor(model.baseUrl),headers={'Content-Type':'application/json',...(model.apiKey?{Authorization:'Bearer '+model.apiKey}:{}),...modelAttribution(model.baseUrl,sessionId)};
      const response=await fetchImpl((provider?.id==='go'?provider.url:model.baseUrl.replace(/\/$/,''))+'/chat/completions',{method:'POST',redirect:'error',headers,body:JSON.stringify(payload),signal:requestSignal});
      if(!response.ok){
        await response.body?.cancel();
        const invalid=[400,415,422].includes(response.status),images=payload.messages.some(m=>Array.isArray(m.content)&&m.content.some(b=>b.type==='image_url'));
        const hints=[];
        if(invalid&&images)hints.push('服务未接受含图片的请求，没有改发纯文本');
        if(invalid&&effortFor(payload.model,reasoning)!=='default')hints.push('可将推理强度改回「模型默认」后重试');
        throw Error('云端模型返回 HTTP '+response.status+'，'+(hints.join('；')||'请检查模型设置')+'。');
      }
      if(payload.stream&&response.headers.get('content-type')?.includes('text/event-stream')){
        // Forward real model events as they arrive, rather than buffering a whole reasoning turn.
        // SDK connection/idle health checks remain; no fake text or heartbeat enters its history.
        let buffer='',finished=false;const decoder=new TextDecoder(),tails=new Map();
        const flush=choiceIndex=>{for(const [key,entry] of tails){if(choiceIndex!==undefined&&entry.choice!==choiceIndex)continue;if(entry.tail)sse(entry.chunk(entry.tail));tails.delete(key);}};
        const protect=(text,key,choice,chunk)=>{
          if(!model.apiKey)return text;
          const combined=(tails.get(key)?.tail||'')+text;
          if(combined.includes(model.apiKey))throw Error('模型返回内容含敏感字段，已阻止显示。');
          // Hold only a suffix that could become the key in a later delta.
          let length=Math.min(model.apiKey.length-1,combined.length);
          while(length&&!model.apiKey.startsWith(combined.slice(-length)))length--;
          tails.set(key,{tail:length?combined.slice(-length):'',choice,chunk});return combined.slice(0,combined.length-length);
        };
        const frame=block=>{
          const text=block.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');if(!text)return;
          if(text==='[DONE]'){finished=true;flush();sse(text);return;}
          const value=check(JSON.parse(text));if(value.usage)usage=value.usage;
          for(const choice of value.choices||[]){
            const delta=choice.delta||{},chunk=delta=>({...value,choices:[{index:choice.index,delta,finish_reason:null}],usage:undefined});
            for(const field of ['content','reasoning_content','reasoning'])if(typeof delta[field]==='string')delta[field]=protect(delta[field],choice.index+':'+field,choice.index,text=>chunk({[field]:text}));
            for(const call of delta.tool_calls||[])for(const field of ['arguments'])if(typeof call.function?.[field]==='string')call.function[field]=protect(call.function[field],choice.index+':tool:'+call.index+':'+field,choice.index,text=>chunk({tool_calls:[{index:call.index,function:{[field]:text}}]}));
          }
          const ended=(value.choices||[]).filter(choice=>choice.finish_reason);
          if(ended.length){
            finished=true;sse({...value,usage:undefined,choices:value.choices.map(choice=>({...choice,finish_reason:null}))});
            for(const choice of ended)flush(choice.index);
            sse({...value,choices:ended.map(choice=>({...choice,delta:{}}))});
          }else sse(value);
        };
        for await(const bytes of response.body){
          buffer+=decoder.decode(bytes,{stream:true});let boundary;
          while((boundary=/\r?\n\r?\n/.exec(buffer))){frame(buffer.slice(0,boundary.index));buffer=buffer.slice(boundary.index+boundary[0].length);}
        }
        buffer+=decoder.decode();if(buffer.trim())frame(buffer);if(!finished)throw Error('模型响应中途断开，未收到结束标记。');res.end();return;
      }
      const result=check(await videoBody(response)),choice=result.choices?.[0];
      usage=result.usage;
      if(!choice?.message)throw Error('云端模型没有返回有效的消息。');
      if(!data.stream)return json(result);
      // Some compatible providers return JSON even when streaming was requested.
      const chunk={id:result.id||'ds-live',object:'chat.completion.chunk',created:result.created||Math.floor(Date.now()/1000),model:model.model};
      const message=choice.message,delta={role:'assistant',content:message.content||'',...(message.reasoning_content?{reasoning_content:message.reasoning_content}:{}),...(message.tool_calls?{tool_calls:message.tool_calls.map((t,index)=>({...t,index}))}:{})};
      sse({...chunk,choices:[{index:0,delta,finish_reason:null}]});
      sse({...chunk,choices:[{index:0,delta:{},finish_reason:choice.finish_reason||'stop'}],usage:result.usage});sse('[DONE]');res.end();
    }catch(e){const error=signal.aborted?'任务已取消。':String(e.message).replaceAll(model.apiKey||'__NO_KEY__','[已隐藏]').slice(0,300);if(!res.destroyed){if(!res.headersSent)json({error},400);else{sse({error:{message:error}});res.end();}}}
    finally{if(usage)onUsage?.(usage);res.removeListener('close',disconnect);}
  });
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes);});port=server.address().port;
  return {url:'http://127.0.0.1:'+port,token,close:()=>new Promise(ok=>{server.closeAllConnections();server.close(ok);})};
}
