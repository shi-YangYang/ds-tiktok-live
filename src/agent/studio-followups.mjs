// Pending next turns belong to one live chain, not to the durable SDK inbox.
// Only a successfully completed turn may claim the next entry.
import {randomUUID} from 'node:crypto';
export function followupText(prompt,hasImages){
  if(typeof prompt!=='string'||prompt.length>64000||(!prompt.trim()&&!hasImages))throw Error('请输入消息（最多 64000 字）或添加图片。');
  if(prompt.trimStart().startsWith('/'))throw Error('运行期间不能执行斜杠命令，请在任务结束后发送。');
  return prompt.trim();
}
export const queueEntry=(prompt,attachments)=>({id:randomUUID(),at:Date.now(),prompt,attachments});
export const queueView=op=>op?{turnId:op.assistant.id,canSteer:!!op.acceptInput&&op.control?.ready===true&&!op.permission,
  items:op.queue.map(({id,prompt,at,attachments})=>({id,prompt,at,images:attachments.map(i=>({name:i.meta.name}))}))}:null;

// Reverse channel: the installed Studio plugin listens on this turn's private
// authenticated bridge. It is not a model tool or a public command.
export function steerControl(op){
  let stream,pending;
  const settle=value=>{if(!pending)return;const p=pending;pending=null;clearTimeout(p.timer);value?p.ok(value):p.no(Error('未确认当前轮次收到纠偏；不会作为追问重发。'));};
  return {
    get ready(){return !!stream&&!stream.destroyed&&!pending;},
    route(data,res,json){
      if(data.sessionId!==op.job.sessionId||op.controller.signal.aborted)return json({error:'轮次已结束。'},409);
      if(data.kind==='listen'&&!stream){
        stream=res;res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'});res.flushHeaders();
        res.once('close',()=>{stream=null;settle(null);});return;
      }
      if(data.kind==='receipt'&&pending&&pending.id===data.id){settle(data.accepted===true);return json({ok:true});}
      return json({error:'无效的纠偏请求。'},409);
    },
    send(prompt){
      if(!this.ready)throw Error('纠偏通道暂不可用，请稍候或加入下一轮队列。');
      return new Promise((ok,no)=>{const id=randomUUID();pending={id,ok,no,timer:setTimeout(()=>settle(null),5000)};
        stream.write(JSON.stringify({id,prompt})+'\n',error=>{if(error&&pending?.id===id)settle(null);});
      });
    },
    close(){settle(null);stream?.end();stream=null;}
  };
}
