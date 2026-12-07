import {randomUUID} from 'node:crypto';
export function videoMessages(job){
  if(!Array.isArray(job.messages)){
    job.messages=[];
    if(job.prompt)job.messages.push({id:randomUUID(),role:'user',text:job.prompt,at:job.updatedAt,status:'done'});
    if(job.answer)job.messages.push({id:randomUUID(),role:'assistant',text:job.answer,at:job.updatedAt,status:'done'});
  }
  return job.messages;
}
// Only public assistant text. Never expose reasoning blocks or raw tool payloads.
export function videoPublicText(event){
  const e=event?.data||event;
  if(event?.type!=='assistant/message')return '';
  const content=e?.message?.content;
  return typeof content==='string'?content:Array.isArray(content)?content.filter(x=>x?.type==='text'&&typeof x.text==='string').map(x=>x.text).join(''):'';
}
export function videoPrompt(job,prompt,resuming){
  const history=resuming?[]:videoMessages(job).slice(0,-2).filter(x=>x.text&&['user','assistant'].includes(x.role)).map(({role,text})=>({role,text}));
  return (history.length?'以下是本工程过去的公开对话，仅作为背景，不要重新执行已完成的操作：\n'+JSON.stringify(history)+'\n\n':'')+'本轮用户消息：\n'+prompt;
}
