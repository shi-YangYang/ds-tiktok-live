import http from 'node:http';
import {randomBytes} from 'node:crypto';
export async function videoBody(req,limit=2*1024*1024){let n=0;const all=[];for await(const b of req.body||req){n+=b.length;if(n>limit)throw Error('输入过长。');all.push(b);}return JSON.parse(Buffer.concat(all).toString()||'{}');}
export async function makeVideoBridge({model,tool,signal,onModel=()=>{},fetchImpl=fetch}){
  const token=randomBytes(32).toString('hex');let requests=0,port;
  const server=http.createServer(async(req,res)=>{
    const json=(v,code=200)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(v));};
    if(req.headers.host!=='127.0.0.1:'+port||req.headers.authorization!=='Bearer '+token||req.method!=='POST'||signal.aborted)return json({error:'任务通道不可用。'},403);
    try{
      const data=await videoBody(req,8*1024*1024);
      if(req.url==='/tools')return json(await tool(data.name,data.args));
      if(req.url!=='/model/v1/chat/completions')return json({error:'接口不存在。'},404);
      onModel(++requests);
      const payload={...data,model:model.model,stream:false,max_tokens:Math.min(8192,Number(data.max_tokens)||8192)};delete payload.stream_options;delete payload.max_completion_tokens;
      if(!Array.isArray(payload.messages))throw Error('模型输入无效。');
      const response=await fetchImpl(model.baseUrl.replace(/\/$/,'')+'/chat/completions',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',...(model.apiKey?{Authorization:'Bearer '+model.apiKey}:{})},body:JSON.stringify(payload),signal:AbortSignal.any([signal,AbortSignal.timeout(120000)])});
      if(!response.ok){await response.body?.cancel();throw Error('云端模型返回 HTTP '+response.status+'，请检查模型设置。');}
      const result=await videoBody(response,2*1024*1024);const choice=result.choices?.[0];
      if(!choice?.message)throw Error('云端模型没有返回有效的消息。');
      if(model.apiKey&&JSON.stringify(result).includes(model.apiKey))throw Error('模型返回内容含敏感字段，已阻止显示。');
      if(!data.stream)return json(result);
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
      const chunk={id:result.id||'ds-live',object:'chat.completion.chunk',created:result.created||Math.floor(Date.now()/1000),model:model.model};
      const message=choice.message,delta={role:'assistant',content:message.content||'',...(message.reasoning_content?{reasoning_content:message.reasoning_content}:{}),...(message.tool_calls?{tool_calls:message.tool_calls.map((t,index)=>({...t,index}))}:{})};
      res.write('data: '+JSON.stringify({...chunk,choices:[{index:0,delta,finish_reason:null}]})+'\n\n');
      res.write('data: '+JSON.stringify({...chunk,choices:[{index:0,delta:{},finish_reason:choice.finish_reason||'stop'}],usage:result.usage})+'\n\n');res.end('data: [DONE]\n\n');
    }catch(e){if(!res.headersSent)json({error:signal.aborted?'任务已取消。':String(e.message).replaceAll(model.apiKey||'__NO_KEY__','[已隐藏]').slice(0,300)},400);else res.end();}
  });
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes);});port=server.address().port;
  return {url:'http://127.0.0.1:'+port,token,close:()=>new Promise(ok=>{server.closeAllConnections();server.close(ok);})};
}
