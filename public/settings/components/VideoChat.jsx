import React,{useEffect,useRef,useState} from 'react';
import {Alert,App,Button,Collapse,Empty,Input,Progress,Space,Spin,Typography} from 'antd';
import {RotateCcw,Send,Square,Trash2} from 'lucide-react';
const prompts=['查看当前直播状态','检查声库和浏览器','把自主内容间隔设为 75 秒'];
export function Conversation({workspace:video,onOutputs,go,studio=false}){
  const {state,busy,uploading,request}=video,job=state?.job,running=!!state?.active,{message,modal}=App.useApp(),[text,setText]=useState(''),drafts=useRef(new Map()),list=useRef(),input=useRef(),stick=useRef(true),messages=job?.messages||[];
  const ready=state?.resource?.phase==='ready',blocked=running||!!busy||uploading>0,key=job?.id||'new';
  useEffect(()=>{setText(drafts.current.get(key)||'');stick.current=true;},[key]);
  useEffect(()=>{if(stick.current&&list.current)list.current.scrollTop=list.current.scrollHeight;},[key,messages.at(-1)?.text,messages.at(-1)?.actions?.length,messages.length,running]);
  const draft=value=>{setText(value);drafts.current.set(key,value);};
  const send=async value=>{if(blocked)return;if(!value.trim()){message.warning('请输入消息。');input.current?.focus();return;}if(await video.send(value)){if(drafts.current.get(key)===value){drafts.current.delete(key);setText('');}stick.current=true;}};
  const lastUser=[...messages].reverse().find(m=>m.role==='user');
  return <div className="video-chat">
    <div className="video-chat-toolbar"><span>{studio?'聊天记录':'制作记录'}</span><Space wrap>{!!job?.artifacts?.length&&<Button size="small" onClick={onOutputs}>查看成片</Button>}<Button size="small" icon={<Trash2/>} disabled={!messages.length||blocked} onClick={()=>modal.confirm({title:studio?'清空当前聊天记录？':'清空这个工程的制作记录？',content:studio?'会话文档将保留。':'只清除制作对话，不删除素材和成片。',okText:'清空对话',cancelText:'取消',okButtonProps:{danger:true},onOk:async()=>{if(!await video.run('clear-chat',()=>request('chat/clear',{id:job.id})))throw Error('清空未完成');}})}>清空对话</Button></Space></div>
    <div className="video-chat-log" ref={list} role="log" aria-label={studio?'Agent 聊天记录':'视频制作记录'} onScroll={()=>{const e=list.current;stick.current=e.scrollHeight-e.scrollTop-e.clientHeight<64;}}>
      {!messages.length?studio?<div className="agent-welcome"><h3>想让 DSH 帮你做什么？</h3><Space wrap>{prompts.map(p=><Button key={p} size="small" onClick={()=>{draft(p);input.current?.focus();}}>{p}</Button>)}</Space></div>:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="描述要制作的视频，或继续修改当前作品。"/>:messages.map(m=><article key={m.id} className={'video-chat-message '+m.role}><div className="video-chat-author">{m.role==='user'?'你':'DSH Agent'}{m.status==='running'&&<Spin size="small"/>}{m.status==='stopped'&&<span>已停止</span>}{m.status==='failed'&&<span>未完成</span>}</div>{m.actions?.map((a,i)=><div key={i} className={'agent-receipt '+a.status}><strong>{a.label}</strong><span>{a.summary}</span></div>)}{m.text?<Typography.Paragraph copyable={{text:m.text}}>{m.text}</Typography.Paragraph>:<p className="video-chat-pending">{m.status==='running'?'正在处理…':m.status==='failed'?'本次回复未完成。':'已停止本次回复。'}</p>}</article>)}
    </div>
    {studio&&state?.approval&&<Alert type="warning" showIcon title={'需要确认 · '+state.approval.label} description={<div className="agent-approval"><span>{state.approval.detail}</span><Space><Button disabled={!!busy} onClick={()=>void video.run('decision',()=>request('decision',{id:job.id,permissionId:state.approval.id,allow:false}))}>拒绝</Button><Button type="primary" disabled={!!busy} onClick={()=>void video.run('decision',()=>request('decision',{id:job.id,permissionId:state.approval.id,allow:true}))}>允许本次</Button></Space></div>}/>}
    {running&&!state?.approval&&<div className="video-chat-status"  role="status">{job?.events?.at(-1)?.label||'正在启动 Agent'}</div>}
    {job?.progress&&<div className="video-progress"><span>{job.progress.stage}</span>{job.progress.total>0&&<Progress percent={Math.floor(job.progress.current/job.progress.total*100)} size="small"/>}</div>}
    {job?.error&&<Alert showIcon type={['cancelled','needs_input'].includes(job.phase)?'info':'error'} title={job.phase==='cancelled'?'本次任务已停止。':job.error}/>}
    {!!job?.events?.length&&<Collapse ghost size="small" items={[{key:'events',label:'执行记录 · 模型请求 '+job.requests,children:<ol className="video-events">{job.events.slice(-12).map((e,i)=><li key={i}><time>{new Date(e.at).toLocaleTimeString('zh-CN',{hour12:false})}</time>{e.label}</li>)}</ol>}]}/>}
    <Input.TextArea aria-label={studio?'发给 Agent 的消息':'视频制作要求'} ref={input} value={text} onChange={e=>draft(e.target.value)} autoSize={{minRows:3,maxRows:8}} placeholder={studio?'问 DSH，或告诉它要在 ds-live 做什么……':'描述你想做的视频，或继续修改当前作品……'} onPressEnter={e=>{if(!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();void send(text);}}}/>
    <div className="video-chat-compose-actions"><Button type="link" onClick={()=>go('model')}>配置模型</Button><Space wrap>{['failed','cancelled','interrupted'].includes(job?.phase)&&lastUser&&<Button icon={<RotateCcw/>} disabled={!ready||blocked} onClick={()=>void send(lastUser.text)}>重试上一条</Button>}{running?<Button icon={<Square/>} loading={busy==='cancel'} onClick={()=>void video.run('cancel',()=>request('cancel',{id:job?.id}))}>停止任务</Button>:<Button type="primary" icon={<Send/>} loading={busy==='send'} disabled={!ready||blocked} onClick={()=>void send(text)}>发送</Button>}</Space></div>
  </div>;
}

export function VideoChat({video,...props}){return <Conversation workspace={video} {...props}/>;}
