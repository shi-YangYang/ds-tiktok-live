import React,{memo,createContext,useContext,useEffect,useRef,useState} from 'react';
import {Alert,App,Button,Input,Spin} from 'antd';
import {Activity,ChevronDown,Copy,FolderOpen,Layers3,MessageCircle,Radio,RotateCcw} from 'lucide-react';
import {ConversationContent} from '../../vendor/harness/conversation/ConversationContent';
import conversationStyle from '../../vendor/harness/conversation/ConversationRoot.module.css';
import {InputBar} from '../../vendor/harness/conversation/InputBar';
import {TurnProcessNodeView} from '../../vendor/harness/conversation/TurnProcessNodeView';
import {UserMessageBubble} from '../../vendor/harness/conversation/UserMessageBubble';
import userStyle from '../../vendor/harness/conversation/MessageItem.module.css';
import mdStyle from '../../vendor/harness/conversation/MarkdownText.module.css';
import {HarnessReasoning} from './HarnessReasoning';
import {HarnessImages} from './HarnessImages';
import {HarnessFollowups} from './HarnessFollowups';
import {validatedImageDraft,imageInputs} from '../../services/harness-images';
import {HarnessInputMenu} from './HarnessInputMenu';
import {HarnessReferenceEditor} from './HarnessReferenceEditor';
import {HarnessTrace} from './HarnessTrace';
import {HarnessQuestions} from './HarnessQuestions';
import {HarnessAccessPicker,isPermissionCommand} from './HarnessAccessPicker';
import './harness-conversation.css';
const ViewContext=createContext(null);
const SessionView=()=>useContext(ViewContext);
const words={'hero.headline':'有什么可以帮你？','hero.preview':'预览','hero.chooseWorkspace':'选择工作区','workspace.defaultName':'ds-live','duration.secondUnit':' 秒','duration.minuteUnit':' 分','duration.hourUnit':' 小时','message.stopped':'已停止','message.turnProcess.worked':'已完成','message.turnProcess.took':'已完成，用时 ','message.turnProcess.failed':'未完成'};
const t=key=>words[key]||key;
const asStore=value=>select=>select(value);


const suggestions=[
  {icon:Radio,title:'直播状态',prompt:'查看当前直播状态'},
  {icon:Layers3,title:'检查资源',prompt:'检查声库和浏览器'},
  {icon:FolderOpen,title:'视频工程',prompt:'列出我的视频工程'},
  {title:'了解工程',prompt:'查看工作区的目录和 README，介绍主要模块。'},
  {title:'查找待办',prompt:'查找当前工程中标记 TODO 的地方。'},
  {title:'查看扩展',prompt:'列出这个工作区中已配置的 Skills 和 MCP 服务。'}
];
const statuses={done:'已完成',running:'处理中',stopped:'已停止',failed:'未完成',denied:'已拒绝',not_applied:'未更改'};
const formattedTime=(value,short=false)=>value?new Date(value).toLocaleString('zh-CN',short?
  {hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}:
  {month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'';

// Render the small Markdown vocabulary used in replies as React text nodes. Never execute HTML,
// load remote images or open a model-supplied URL from this desktop control surface.
const inline=value=>value.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part,i)=>
  part.startsWith('`')&&part.endsWith('`')&&part.length>2?<code key={i}>{part.slice(1,-1)}</code>:
  part.startsWith('**')&&part.endsWith('**')&&part.length>4?<strong key={i}>{part.slice(2,-2)}</strong>:part);
const heading=/^ {0,3}(#{1,6})\s+(.+)/,item=/^\s*(?:([-*+])|(\d+)[.)])\s+(.+)/,fence=/^ {0,3}```(.*)$/,quote=/^>\s?(.*)$/;
const RichText=memo(function RichText({text}){
  const lines=text.replace(/\r\n?/g,'\n').split('\n'),parts=[];
  for(let i=0;i<lines.length;){
    const start=i,line=lines[i++];if(!line.trim())continue;
    let match;
    if((match=fence.exec(line))){
      const body=[];while(i<lines.length&&!/^ {0,3}```\s*$/.test(lines[i]))body.push(lines[i++]);if(i<lines.length)i++;
      parts.push(<pre key={start}><code>{body.join('\n')}</code></pre>);
    }else if((match=heading.exec(line))){
      const H='h'+Math.max(2,match[1].length);parts.push(<H key={start}>{inline(match[2])}</H>);
    }else if((match=item.exec(line))){
      const numbered=!!match[2],List=numbered?'ol':'ul',items=[match[3]],first=Number(match[2]);
      while(i<lines.length){const next=item.exec(lines[i]);if(!next||!!next[2]!==numbered)break;items.push(next[3]);i++;}
      parts.push(<List key={start} start={numbered&&first!==1?first:undefined}>{items.map((s,n)=><li key={n}>{inline(s)}</li>)}</List>);
    }else if((match=quote.exec(line))){
      const block=[match[1]];while(i<lines.length&&quote.test(lines[i]))block.push(quote.exec(lines[i++])[1]);
      parts.push(<blockquote key={start}>{inline(block.join('\n'))}</blockquote>);
    }else{
      const block=[line];while(i<lines.length&&lines[i].trim()&&![heading,item,fence,quote].some(re=>re.test(lines[i])))block.push(lines[i++]);
      parts.push(<p key={start}>{inline(block.join('\n'))}</p>);
    }
  }
  return <div className={mdStyle.markdown}>{parts}</div>;
});

function CopyText({text}){
  const {message}=App.useApp();
  return <Button type="text" size="small" shape="circle" title="复制消息" aria-label="复制消息" icon={<Copy size={14}/>} onClick={async()=>{
    try{await navigator.clipboard.writeText(text);message.success('已复制');}catch{message.warning('无法访问剪贴板，请选中文字复制。');}
  }}/>;
}
function Reply({row,events,until,turn}){
  const [open,setOpen]=useState(false),actions=row.actions||[];
  const finish=events.find(e=>e.at>=row.at&&e.at<until&&['Agent 已回复','任务失败','任务已停止','等待回复'].includes(e.label));
  const closed=row.status!=='running',reason=row.status==='stopped'?'aborted':row.status==='failed'?'error':'done';
  const node={data:{turn,toolCallCount:actions.length},location:{kind:'turn',turn:{status:closed?'closed':'open',start:{time:row.at},end:finish||reason!=='done'?{time:finish?.at??row.at,data:{reason:{kind:reason}}}:undefined}}};
  const foldable=actions.length>0&&reason==='done',expanded=!foldable||open;
  return <article className="hc-assistant">
    {closed?<TurnProcessNodeView t={t} node={node} turnProcess={{foldable,hasContent:actions.length>0,open:expanded,setOpen}}/>:<Spin size="small"/>}
    {expanded&&actions.length>0&&<ul className="hc-receipts">{actions.map((a,i)=><li key={i}><span>{statuses[a.status]||a.status}</span><strong>{a.label}</strong><p>{a.summary}</p></li>)}</ul>}
    {row.corrections?.map(c=><aside className="hc-correction" key={c.id}><strong>本轮纠偏</strong> {c.prompt}</aside>)}
    {row.text&&<RichText text={row.text}/>}
    {(row.text||closed)&&<footer>{row.text&&<CopyText text={row.text}/>}<time>{formattedTime(finish?.at||row.at)}</time></footer>}
  </article>;
}
export function HarnessConversation({agent,go,view='chat',onView,modelLabel,modelConfig,workspaceGroups,onOpenWorkspace,onNewWorkspace,onShowCommands}){
  const {state,busy,request}=agent,{message}=App.useApp(),job=state?.job,key=job?.id||'new',rows=job?.messages||[],events=job?.events||[];
  const [text,setText]=useState(''),drafts=useRef(new Map()),shell=useRef(),input=useRef(),stick=useRef(true),submitting=useRef(false);
  const running=!!job&&state?.active===job.id,blocked=!!state?.active||!!busy,ready=state?.resource?.phase==='ready';
  const access=useRef(null),imageDrafts=useRef(new Map()),[,setImageRevision]=useState(0);
  const images=imageDrafts.current.get(key)||[];
  const updateImages=(owner,list)=>{
    if(list.length)imageDrafts.current.set(owner,list);else imageDrafts.current.delete(owner);
    setImageRevision(n=>n+1);
  };
  const addImages=(owner,files)=>{
    try{updateImages(owner,validatedImageDraft(imageDrafts.current.get(owner)||[],files));}
    catch(err){message.error(err.message);}
  };
  const pasteImages=e=>{
    if(!e.target.matches?.('textarea[data-composer-input]'))return;
    const files=Array.from(e.clipboardData?.files||[]).filter(f=>f.type.startsWith('image/'));
    if(!files.length)return;
    if(!e.clipboardData.getData('text/plain'))e.preventDefault();
    addImages(key,files);
  };
  const permission=state?.approval,latest=rows.at(-1),lastUser=rows.findLast(m=>m.role==='user');
  const retry=lastUser&&['failed','cancelled','interrupted','needs_input'].includes(job.phase),rounds=rows.filter(m=>m.role==='user').length;
  useEffect(()=>{setText(drafts.current.get(key)||'');stick.current=true;},[key]);
  useEffect(()=>{const el=shell.current?.querySelector('[data-conversation-scroll]');if(view==='chat'&&stick.current&&el)el.scrollTop=el.scrollHeight;},[view,key,latest?.text,latest?.actions?.length,rows.length,permission?.id]);
  const draft=v=>{setText(v);drafts.current.set(key,v);};
  const activeDraft=useRef(key);activeDraft.current=key;
  const appendQuote=(owner,quote)=>{
    const previous=drafts.current.get(owner)||'';
    const next=(previous?previous+'\n\n':'')+quote;
    drafts.current.set(owner,next);
    if(owner===activeDraft.current){setText(next);input.current?.focus();}
  };
  const choose=v=>{draft(v);input.current?.focus();};
  useEffect(()=>{
    const insert=e=>{
      if(e.detail?.owner!==key||blocked||typeof e.detail.command!=='string'||!e.detail.command.startsWith('/'))return;
      if(drafts.current.get(key)||imageDrafts.current.get(key)?.length){message.warning('请先发送或清空草稿，再插入命令。');return;}
      drafts.current.set(key,e.detail.command);setText(e.detail.command);input.current?.focus();e.preventDefault();
    };
    window.addEventListener('fish-agent-command-draft',insert);return ()=>window.removeEventListener('fish-agent-command-draft',insert);
  },[key,blocked,message]);
  const followups=running?state.followups:null,turnId=followups?.turnId;
  const send=async (v,retryRow,mode='queue')=>{
    if(submitting.current||busy||(running?(!turnId||permission):blocked))return;
    const files=retryRow?(retryRow.images||[]):images;
    if(!retryRow&&isPermissionCommand(v)){
      if(access.current?.command(v)&&drafts.current.get(key)===v){drafts.current.delete(key);setText('');}
      return;
    }
    if(!ready)return;
    if(!v.trim()&&!files.length){message.warning('请输入消息或添加图片。');input.current?.focus();return;}
    submitting.current=true;stick.current=true;onView?.('chat');
    let owner=key;
    const onCreate=id=>{
      // Creation and start are separate calls. Migrate the draft even if start
      // fails so the new session can retry with exactly the selected images.
      if(key!=='new'||retryRow)return;
      const previous=drafts.current.get(key);
      if(previous!==undefined){drafts.current.set(id,previous);drafts.current.delete(key);}
      const pending=imageDrafts.current.get(key);
      if(pending){imageDrafts.current.delete(key);updateImages(id,pending);}
      owner=id;
    };
    try{
      const receipt=running?await agent.run('followup',async()=>request('chat/followup',{id:key,turnId,mode,prompt:v,...(files.length?{images:await imageInputs(files)}:{})})):await agent.send(v,{images:files,owner:key,onCreate});
      if(receipt&&!retryRow){
        if(drafts.current.get(owner)===v){drafts.current.delete(owner);if(activeDraft.current===owner||activeDraft.current===key)setText('');}
        if(files.length){const sent=new Set(files.map(i=>i.localId));updateImages(owner,(imageDrafts.current.get(owner)||[]).filter(i=>!sent.has(i.localId)));}
      }
    }finally{submitting.current=false;}
  };
  const respond=answer=>void agent.run('decision',()=>request('decision',{id:job.id,permissionId:permission.id,...answer}));
  const decide=allow=>respond({allow});
  const workspace=job?.workspace;
  const model=modelLabel||job?.sessionModel||'配置模型';
  const transcript=view==='trace'?<HarnessTrace events={events} messages={rows}/>:<div role="log" aria-label="智能体记录" className="hc-transcript">{rows.map((m,i)=>m.role==='user'?
    <article key={m.id} className={userStyle.userRow}><div className={userStyle.userStack}><HarnessImages sessionId={job.id} items={m.images}/>{m.text&&<UserMessageBubble data-message-bubble="" data-text-interaction-source="">{m.text}</UserMessageBubble>}</div><footer><time>{formattedTime(m.at)}</time>{m.text&&<CopyText text={m.text}/>}</footer></article>:
    <Reply key={m.id} row={m} events={events} until={rows[i+1]?.at??Infinity} turn={rows.slice(0,i).filter(r=>r.role==='user').length}/>)}</div>;
  const editQueue=(itemId,kind,prompt)=>agent.run('edit-queue',()=>request('chat/queue',{id:key,turnId,itemId,kind,prompt}));
  const alerts=<div className="hc-notices">
      <HarnessFollowups key={key} items={followups?.items} disabled={!!busy} onEdit={editQueue}/>
      {permission?.kind==='question'?<HarnessQuestions key={permission.id} request={permission} busy={!!busy} submit={answers=>respond({answers})} cancel={()=>decide(false)}/>:permission&&<Alert className="hc-confirm" type="warning" showIcon title={'需要确认 · '+permission.label} description={<div><pre className="hc-approval-detail" dir="auto">{permission.detail}</pre><div className="hc-btnrow"><Button size="small" disabled={!!busy} onClick={()=>decide(false)}>拒绝</Button><Button size="small" type="primary" disabled={!!busy} onClick={()=>decide(true)}>允许本次</Button></div></div>}/>}
      {job?.error&&<Alert showIcon type={job.phase==='cancelled'?'info':'warning'} title={job.phase==='cancelled'?'本次任务已停止。':job.error}/>}
      {running&&!permission&&<div role="status" className="hc-running"><Spin size="small"/>{events.at(-1)?.label||'正在启动 DSH'}</div>}
      {retry&&!blocked&&<Button size="small" icon={<RotateCcw size={14}/>} disabled={!ready} onClick={()=>void send(lastUser.text,lastUser)}>重试上一条</Button>}
    </div>;
  // ConversationContent owns the resident composer, scrollport, hero and measurements. Only
  // provide the slots backed by this operator's real session; do not start a second DSH Host.
  const slot=(name,props,extra={})=>{
    if(name==='conversation.hero.frame')return <div className="hc-content-frame">{extra.children}</div>;
    if(name==='conversation.hero.workspace'&&props.open)return <div className="hc-workspace-picker" aria-label="选择工作区">
      {workspaceGroups.map(g=><Button key={g.id} size="small" type="text" title={g.path||'默认工作目录'} disabled={blocked||g.id===props.selectedId}
        onClick={()=>props.onPick(g.id)}>{g.id===props.selectedId?g.label:'在 '+g.label+' 新建会话'}</Button>)}
      <Button size="small" type="text" icon={<FolderOpen size={14}/>} disabled={blocked||!state} onClick={()=>{props.onClose();onOpenWorkspace();}}>打开本地工作区…</Button>
      <Button size="small" type="text" onClick={props.onClose}>关闭</Button>
    </div>;
    if(name==='conversation.input.dock')return alerts;
    if(name==='conversation.composer.bar')return <InputBar variant={props.variant}
      attachments={<HarnessImages sessionId={key} items={images} onRemove={id=>updateImages(key,images.filter(i=>i.localId!==id))}/>}
      editor={className=><HarnessReferenceEditor key={key} owner={key} value={text} onChange={draft}><Input.TextArea className={className} data-composer-input="" aria-label="发给 Agent 的消息" ref={input} value={text} onChange={e=>draft(e.target.value)} autoSize={{minRows:props.variant==='hero'?2:1,maxRows:8}} variant="borderless" placeholder={running?"Enter 加入下一轮，或选择纠偏本轮…":"发送消息，或描述要完成的任务…"} onPressEnter={e=>{if(!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();void send(text);}}}/></HarnessReferenceEditor>}
      commands={className=><HarnessInputMenu onShowCommands={onShowCommands} className={className} sessionKey={key} documents={state?.files} suggestions={suggestions} choose={choose} append={appendQuote} addImages={addImages}/>}
      permission={<HarnessAccessPicker key={key} ref={access} value={agent.accessMode} options={agent.accessOptions||[]} locked={!state||blocked} onChange={agent.changeAccess}/>}
      model={<><HarnessReasoning config={modelConfig} model={modelLabel||job?.sessionModel} setting={agent.reasoning} locked={!state||blocked} onChoose={agent.changeReasoning}/><Button size="small" type="text" className="hc-model" title={'配置回复模型：'+model} onClick={()=>go('model')}><span>{model}</span><ChevronDown size={13}/></Button></>}
      running={running} sending={busy==='send'} disabled={running?!!busy:(!text.trim()&&!images.length)||blocked||(!ready&&!isPermissionCommand(text))}
      onPrimary={()=>running?void agent.run('cancel',()=>request('cancel',{id:job.id})):void send(text)}
      dock={running?<div className="hc-followup-actions"><Button size="small" disabled={!!busy||!turnId||!!permission||(!text.trim()&&!images.length)} onClick={()=>void send(text)}>加入下一轮</Button>
        <Button size="small" disabled={!!busy||!followups?.canSteer||!!permission||!text.trim()||!!images.length} title={images.length?'带图片的追问请加入下一轮':'在当前任务的下一步使用这条文字说明'} onClick={()=>void send(text,undefined,'steer')}>纠偏本轮</Button></div>:rounds>0?<div className="hc-meta"><span><MessageCircle/>{rounds} 轮对话</span><span><Activity/>本轮 {job.requests||0} 次模型请求</span></div>:null}/>;
    return extra.fallback??null;
  };
  const hero=!rows.length&&view==='chat',phase=hero?'hero':'active',session={id:key};
  return <div ref={shell} className={conversationStyle.root+' harness-conversation'} data-phase={phase} onPasteCapture={pasteImages} onScrollCapture={e=>{const el=e.target;if(el.hasAttribute('data-conversation-scroll'))stick.current=el.scrollHeight-el.scrollTop-el.clientHeight<64;}}>
    <ViewContext.Provider value={transcript}><ConversationContent variant="main" sessionId={key} phase={phase} hero={hero} headline="有什么可以帮你？" useSession={asStore(session)} useSessions={asStore({byId:{[key]:session}})} useSessionStatus={asStore(new Map())} useWorkspaces={asStore({phase:'ready',items:workspaceGroups.map(g=>({workspaceId:g.id,title:g.label,sessionIds:g.id===(workspace?.path||'ds-live')?[key]:[]}))})} useComposerBlock={asStore(undefined)} useInput={asStore({})}
      renderSlot={slot} renderSlotChain={(_key,_props,{fallback})=>fallback} useFactorySlot={(key,fallback)=>key==='views'?SessionView:fallback} onWorkspaceSelected={async id=>{const g=workspaceGroups.find(group=>group.id===id);if(!g||!await onNewWorkspace(g.path))throw Error('未打开工作区');}} t={t}/></ViewContext.Provider>
  </div>;
}
