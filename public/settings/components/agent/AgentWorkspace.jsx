import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Alert,App,Button,ConfigProvider,Drawer,Dropdown,Input,Modal,Spin,Tabs,theme} from 'antd';
import {ArrowLeft,Boxes,Download,Ellipsis,FileText,FolderOpen,FolderPlus,Film,
  CalendarClock,Command,Puzzle,Pin,PinOff,PanelLeft,PanelRight,Pencil,Search,Settings2,Trash2,Unplug,X} from 'lucide-react';
import {HarnessManagement} from './HarnessManagement';
import {HarnessConversation} from './HarnessConversation';
import {nativeWindow} from '../../services/desktop';
import {downloadSessionArtifact,downloadSessionFile} from '../../services/video';
import {AppFrame, SidebarRoot, ProjectRowItem, SessionNodeItem, ICON_SYMBOLS, SIDEBAR_AUTO_COLLAPSE, SIDEBAR_DEFAULT, SIDEBAR_MIN, SIDEBAR_MAX, clampWidth, sidebarZh, workspaceZh} from '../../vendor/harness/shell';
import './harness-shell.css';

const light={
  inherit:false,algorithm:theme.defaultAlgorithm,
  token:{colorPrimary:'#436fff',colorText:'#16191e',colorTextSecondary:'#747b86',colorBgBase:'#fff',colorBorder:'#d7dce2',
    fontFamily:'-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif',borderRadius:8,fontSize:14,controlHeight:34}
};
const words={...workspaceZh,...sidebarZh,'brand.localBuild':'ds-live Harness',
  'session.new.label':'新会话','toggle.collapse':'收起侧栏','toggle.open':'打开侧栏','navigation.label':'Harness 侧栏'};
const t=(key,data={})=>String(words[key]||key)
  .replace(/\{(\w+)\}/g,(_,name)=>String(data[name]??''));
const empty=()=>null, states=value=>selector=>selector(value), noContext=()=>({getTriggerProps:(_target,props)=>props||{}});
const defaultFolder={id:'ds-live',label:'ds-live',path:''};
const managementPanels=[{id:'plugins',label:'插件',Icon:Puzzle},{id:'automation',label:'自动化',Icon:CalendarClock},{id:'commands',label:'命令',Icon:Command}];
const panels=[...managementPanels,{id:'tools',label:'工具',Icon:Boxes},{id:'files',label:'会话文件',Icon:FileText},{id:'resources',label:'资源中心',Icon:Settings2}];

// The upstream product icons reference SVG symbols. Only bundled, pinned icon artwork enters this sprite.
function ProductIcons(){
  const element=useRef(null);
  useLayoutEffect(()=>{
    const parser=new DOMParser(),fragment=document.createDocumentFragment();
    for(const [id,source] of Object.entries(ICON_SYMBOLS)){
      const graphic=parser.parseFromString(source,'image/svg+xml').documentElement;
      const symbol=document.createElementNS('http://www.w3.org/2000/svg','symbol');symbol.id=id;
      for(const a of graphic.attributes)if(!['xmlns','id','width','height'].includes(a.name))symbol.setAttribute(a.name,a.value);
      for(const child of graphic.children)symbol.append(document.importNode(child,true));fragment.append(symbol);
    }
    element.current.replaceChildren(fragment);
  },[]);
  return <svg width="0" height="0" className="harness-sprite" aria-hidden="true"><defs ref={element}/></svg>;
}

// Inspect the SDK tool registry even in a fresh chat. The folder is its cwd,
// not a capability switch. Inspection never starts a model turn.
function ToolList({agent,onResources}){
  const {state,request}=agent,sessionId=state?.job?.id,phase=state?.resource?.phase;
  const [snapshot,setSnapshot]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  const [reload,setReload]=useState(0),[query,setQuery]=useState('');
  useEffect(()=>{
    let current=true;
    if(!phase)return;
    setLoading(true);setError('');setSnapshot(null);
    request('tools/inspect',sessionId?{id:sessionId}:{}).then(result=>{
      if(current)setSnapshot(result);
    },err=>{if(current)setError(err.message);}).finally(()=>{if(current)setLoading(false);});
    return ()=>{current=false;};
  },[sessionId,phase,reload,request]);
  if(phase&&phase!=='ready')return <Alert type="info" title="DSH 运行环境未就绪" action={<Button size="small" onClick={onResources}>资源中心</Button>}/>;
  if(loading)return <span role="status" className="harness-tool-status"><Spin size="small"/>正在读取工具…</span>;
  if(error)return <Alert type="warning" showIcon title={error} action={<Button size="small" onClick={()=>setReload(n=>n+1)}>重试</Button>}/>;
  const data=state?.toolsKnown?state:snapshot,tools=data?.tools||[];
  if(!data?.toolsKnown)return <Alert type="info" title="工具清单尚未就绪" action={<Button size="small" onClick={()=>setReload(n=>n+1)}>重新读取</Button>}/>;
  const filter=query.trim().toLocaleLowerCase();
  const visible=filter?tools.filter(t=>[t.name,t.label,t.description].some(v=>v?.toLocaleLowerCase().includes(filter))):tools;
  return <><Input allowClear aria-label="筛选工具" prefix={<Search size={14}/>} placeholder="筛选工具…" value={query} onChange={e=>setQuery(e.target.value)}/>
    {visible.length?<ul className="harness-tool-list">{visible.map(t=><li key={t.name}>{t.label&&t.label!==t.name&&<strong>{t.label}</strong>}<code>{t.name}</code>{t.description&&<p>{t.description}</p>}</li>)}</ul>:
    <p className="harness-muted">{filter?'没有匹配的工具。':'当前运行环境没有注册工具。'}</p>}</>;
}
function SessionFiles({job,files}){
  const {message}=App.useApp();
  const output=(job?.artifacts||[]).filter(a=>a.id&&typeof a.path==='string');
  const docs=files.filter(f=>/\.(txt|json|md)$/i.test(f.path));
  if(!output.length&&!docs.length)return <p className="harness-muted">本会话还没有可下载的文件。</p>;
  const row=(key,path,Icon,load)=><li key={key}><Icon size={17}/><span>{path}</span><Button type="text" icon={<Download/>}
    aria-label={'下载 '+path} title="下载" onClick={()=>void load().catch(e=>message.error(e.message))}/></li>;
  return <>{output.length>0&&<><h4>成片</h4><ul className="harness-file-list">{output.map(a=>row(a.id,a.path,Film,()=>downloadSessionArtifact(job.id,a)))}</ul></>}
    {docs.length>0&&<><h4>文档</h4><ul className="harness-file-list">{docs.map(f=>row(f.path,f.path,FileText,()=>downloadSessionFile(job.id,f.path)))}</ul></>}</>;
}
function Workbench({agent,go,modelLabel,modelConfig}){
  const {state,busy,request}=agent,job=state?.job,blocked=!!state?.active||!!busy;
  const {modal,message}=App.useApp(),root=useRef(null),searchField=useRef(null);
  const [view,setView]=useState('chat'),[sheet,setSheet]=useState('');
  const [renameId,setRenameId]=useState(null),[title,setTitle]=useState(''),[searching,setSearching]=useState(false),[query,setQuery]=useState('');
  const [folded,setFolded]=useState(new Set()),[workspacePath,setWorkspacePath]=useState('');
  const workspaceInput=useRef(null),currentScope=job?.workspace?.path||defaultFolder.id;
  const projects=state?.projects||[],filter=query.trim().toLocaleLowerCase(),files=state?.files||[];
  // The canonical path, not its display name, identifies a folder: equal basenames remain independent.
  const groups=new Map([[defaultFolder.id,{...defaultFolder,jobs:[]}]]);
  for(const j of projects){
    const w=j.workspace,id=w?.path||defaultFolder.id;
    if(!groups.has(id))groups.set(id,{id,path:w.path,label:w.label,jobs:[]});
    groups.get(id).jobs.push(j);
  }
  for(const g of groups.values())g.jobs.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
  const workspaceGroups=[...groups.values()],matches=j=>!filter||j.title.toLocaleLowerCase().includes(filter);
  const ready=state?.resource?.phase==='ready',getContainer=()=>root.current||document.body;
  const [layout,setLayout]=useState(()=>({viewportWidth:window.innerWidth,sidebar:SIDEBAR_DEFAULT,rightbar:null,narrowExpanded:false,rightbarTrack:false,rightbarShown:false,rightbarFullscreen:false}));
  const actions=useMemo(()=>({
    setViewportWidth:width=>setLayout(s=>s.viewportWidth===width?s:{...s,viewportWidth:width,narrowExpanded:false}),
    setSidebar:px=>setLayout(s=>({...s,sidebar:clampWidth(px,SIDEBAR_MIN,SIDEBAR_MAX)})),
    toggleSidebar:()=>setLayout(s=>s.viewportWidth<SIDEBAR_AUTO_COLLAPSE?{...s,narrowExpanded:!s.narrowExpanded}:{...s,sidebar:s.sidebar?0:SIDEBAR_DEFAULT})
  }),[]);
  const compact=layout.viewportWidth<768, dismissRail=()=>{if(compact)setLayout(s=>s.narrowExpanded?{...s,narrowExpanded:false}:s);};
  useEffect(()=>{if(searching)searchField.current?.focus();},[searching]);
  const showSheet=s=>{dismissRail();setSheet(s);};
  const leave=key=>{dismissRail();setSheet('');go(key);};
  const select=id=>{if(blocked)return;agent.select(id);dismissRail();setView('chat');};
  const create=async(path='')=>{
    if(blocked||!state)return;
    const newJob=await agent.create(path);
    if(newJob){setView('chat');setSheet('');dismissRail();setQuery('');setFolded(prev=>{const next=new Set(prev);next.delete(newJob.workspace?.path||defaultFolder.id);return next;});}
    return newJob;
  };
  const openWorkspace=()=>{if(blocked)return;setWorkspacePath('');showSheet('workspace');};
  useEffect(()=>{
    if(!nativeWindow||sheet!=='workspace')return;
    const picked=e=>{if(typeof e.detail==='string'&&e.detail){setWorkspacePath(e.detail);workspaceInput.current?.focus();}};
    window.addEventListener('fish-agent-workspace-picked',picked);
    return ()=>window.removeEventListener('fish-agent-workspace-picked',picked);
  },[sheet]);
  const confirmWorkspace=()=>{
    const path=workspacePath.trim();
    if(!path){message.warning('请选择文件夹或输入绝对路径。');workspaceInput.current?.focus();return;}
    return create(path);
  };
  const edit=(id,name)=>{setRenameId(id);setTitle(name);showSheet('rename');};
  const rename=async()=>{if(!title.trim())return message.warning('请输入会话名称。');
    if(await agent.run('rename',()=>request('sessions/rename',{id:renameId,title})))setSheet('');};
  const confirmRemove=j=>modal.confirm({getContainer,title:'删除「'+j.title+'」？',content:'仅删除该会话及其私有文件，不会改动外部项目。',okText:'删除会话',okButtonProps:{danger:true},cancelText:'取消',onOk:async()=>{if(!await agent.remove(j.id))throw Error('删除未完成');if(j.id===job?.id)setView('chat');}});
  const confirmClear=()=>modal.confirm({getContainer,title:'清空当前聊天记录？',content:'会话文档将保留。',okText:'清空对话',okButtonProps:{danger:true},cancelText:'取消',onOk:async()=>{if(!await agent.run('clear-chat',()=>request('chat/clear',{id:job.id})))throw Error('清空未完成');}});
  const menuFor=(j,header=false)=>({items:[{key:'pin',label:j.pinned?'取消置顶':'置顶会话',icon:j.pinned?<PinOff size={15}/>:<Pin size={15}/>},
    {key:'rename',label:'重命名',icon:<Pencil size={15}/>},...(header?[{key:'clear',label:'清空对话',disabled:!job?.messages?.length,icon:<Unplug size={15}/>}]:[]),
    {type:'divider'},{key:'remove',label:'删除会话',danger:true,icon:<Trash2 size={15}/>}],onClick:({key,domEvent})=>{
      domEvent.stopPropagation();
      if(key==='pin')void agent.run('pin',()=>request('sessions/pin',{id:j.id,pinned:!j.pinned}));
      else if(key==='rename')edit(j.id,j.title);else if(key==='clear')confirmClear();else confirmRemove(j);
    }});
  function tree({wide,expandSidebar}){
    if(!wide)return <Button type="text" aria-label="打开工作区" icon={<FolderOpen/>} onClick={expandSidebar}/>;
    const rowRuntime={renderSlot:empty,renderFactorySlot:(name,p)=>{
      if(name!=='contextMenu.button'||p.target?.kind!=='session')return null;
      const j=projects.find(x=>x.id===p.target.value.sessionId);if(!j)return null;
      return <Dropdown menu={menuFor(j)} trigger={['click']} disabled={!!busy||state?.active===j.id} getPopupContainer={getContainer}>
        <Button type="text" size="small" icon={<Ellipsis size={14}/>} aria-label={j.title+'的操作'} title="会话操作"/></Dropdown>;
    },useContextMenu:noContext,useContextMenuOpener:states(null),t};
    return <div className="harness-tree">
      <div className="harness-tree-head"><span>工作区</span><span>
        <Button type="text" size="small" icon={searching?<X/>:<Search/>} aria-label={searching?'结束搜索':'搜索会话'} onClick={()=>{setSearching(!searching);setQuery('');}}/>
        <Button type="text" size="small" icon={<FolderPlus/>} aria-label="打开本地工作区" title="打开本地工作区" disabled={blocked||!state} onClick={openWorkspace}/>
      </span></div>
      {searching&&<Input ref={searchField} allowClear aria-label="搜索会话" placeholder="搜索会话…" value={query} onChange={e=>setQuery(e.target.value)}/>}
      <div role="tree" aria-label="会话列表">{workspaceGroups.map(group=>{
        const jobs=group.jobs.filter(matches),expanded=!!filter||!folded.has(group.id);
        if(filter&&!jobs.length)return null;
        return <React.Fragment key={group.id}><ProjectRowItem {...rowRuntime}
          group={{key:group.id,workspaceId:group.id,label:group.label,expanded,cwd:group.path||undefined,containsCurrent:currentScope===group.id}}
          onToggle={()=>setFolded(prev=>{const next=new Set(prev);if(next.has(group.id))next.delete(group.id);else next.add(group.id);return next;})}
          onCreate={()=>void create(group.path)} useWorkspaceAccess={(_id,method)=>!!state&&!blocked&&method==='session/create'}/>
          {expanded&&<div role="group" aria-label={group.path||'ds-live'}>{jobs.map(j=><SessionNodeItem {...rowRuntime} key={j.id} currentId={job?.id} now={Date.now()} onOpen={select}
            node={{id:j.id,title:j.title,updatedAt:j.updatedAt,blank:false,archived:false,pinned:!!j.pinned,running:state.active===j.id,
              pendingInteraction:state.approval&&state.active===j.id?'approval':undefined,runningSubagentCount:j.runningSubagentCount||0,failed:j.phase==='failed',completed:false}}
            useSessionAccess={(_id,method)=>!blocked&&method==='session/rename'} onRenameRequest={edit}/>)}</div>}
        </React.Fragment>;
      })}</div>
      {state&&!projects.some(matches)&&<p className="harness-muted">{query?'没有匹配的会话':'暂无历史会话'}</p>}
    </div>;
  }
  function renderSidebar(name,p={},options={}){
    if(name==='sidebar.workspaces')return tree(p);
    if(name==='sidebar.brand.name')return <span className="host-brand">ds-live <small>HARNESS</small></span>;
    if(name==='sidebar.settings')return <button className="harness-back" aria-label="返回 ds-live" onClick={()=>leave('room')}><ArrowLeft size={15}/>{p.wide&&'返回 ds-live'}</button>;
    return options.children??options.fallback??null;
  }
  function sidebar(p){
    return <SidebarRoot {...p} usePanels={states(panels)} usePanelInfo={states({activePanelId:null})} useEntryPins={states([])} useEntryActions={states(false)}
      useShortcuts={states([])} useRemoteAccess={()=>!!state&&!blocked} startSession={()=>create(job?.workspace?.path)} toggleSidebar={actions.toggleSidebar}
      selectPanel={id=>id==='resources'?leave(id):showSheet(id)} trackEntryClick={empty} setPinned={empty}
      renderSlot={renderSidebar} renderFactorySlot={(name,props)=>{if(name!=='sidebar.panel.icon')return null;const Icon=panels.find(item=>item.id===props.id)?.Icon;return Icon?<Icon size={props.size}/>:null;}} t={t}/>;
  }
  const hasConversation=!!job?.messages?.length;
  const currentView=hasConversation?view:'chat';
  const main=<div className="harness-main">
      <header className={'harness-head'+(hasConversation?'':' harness-head-blank')}><div className="harness-title-line">
        {compact&&<Button data-sidebar-opener type="text" icon={<PanelLeft/>} aria-label="打开侧栏" title="打开侧栏" onClick={actions.toggleSidebar}/>}
        {hasConversation&&<><h2 title={job?.title}>{job?.title||'新会话'}</h2><span className="harness-mode-label" title={job?.workspace?.path||'默认工作目录'}><FolderOpen size={14}/><span>{job?.workspace?.label||'默认工作区'}</span></span></>}
        <span className="harness-top-actions">{job&&<Dropdown disabled={blocked} trigger={['click']} menu={menuFor(job,true)} getPopupContainer={getContainer}><Button type="text" icon={<Ellipsis/>} aria-label="会话操作" title="会话操作" disabled={blocked}/></Dropdown>}
          <Button type="text" icon={<PanelRight/>} aria-label="查看会话文件" title="查看会话文件" onClick={()=>showSheet('files')}/></span>
      </div>{hasConversation&&<Tabs className="harness-tabs" activeKey={currentView} onChange={setView} items={[{key:'chat',label:'对话'},{key:'trace',label:'轨迹'}]}/>}</header>
      {agent.error&&<Alert className="harness-notice" type="error" showIcon title={agent.error}/>}
      {state&&!ready&&<Alert className="harness-notice" type="info" showIcon title="DSH 运行环境未就绪" action={<Button size="small" onClick={()=>leave('resources')}>资源中心</Button>}/>}
      {!state&&!agent.error&&<Spin className="harness-loader" size="small" aria-label="载入会话"/>}
      <HarnessConversation onShowCommands={()=>showSheet('commands')} agent={agent} go={go} view={currentView} onView={setView} modelLabel={modelLabel} modelConfig={modelConfig} workspaceGroups={workspaceGroups} onOpenWorkspace={openWorkspace} onNewWorkspace={create}/>
    </div>;
  const slot=(name,props)=>name==='main'?main:name==='sidebar'?sidebar(props):null;
  return <div className="harness-shell" ref={root} data-harness-source="upstream">
    <ProductIcons/>
    <AppFrame useStore={states({layoutInfo:layout})} useSessions={states({byId:job?{[job.id]:{id:job.id,title:job.title,retainedBy:{mainView:1}}}:{}})}
      usePanelInfo={states({activePanelId:null})} useFoldedLandscape={states(false)} actions={actions} renderSlot={slot} t={t}/>
    <Modal open={sheet==='workspace'} title="打开本地工作区" okText="打开并新建会话" cancelText="取消" confirmLoading={busy==='create'}
      getContainer={getContainer} onOk={()=>void confirmWorkspace()} onCancel={()=>{if(!busy)setSheet('');}} afterOpenChange={open=>{if(open)workspaceInput.current?.focus();}}>
      <label htmlFor="agent-workspace-path">工作区文件夹</label>
      <div className="harness-path-field"><Input id="agent-workspace-path" value={workspacePath} ref={workspaceInput}
        placeholder="输入已有文件夹的绝对路径" onChange={e=>setWorkspacePath(e.target.value)} onPressEnter={()=>{if(!busy)void confirmWorkspace();}}/>
        {nativeWindow&&<Button icon={<FolderOpen size={15}/>} onClick={()=>location.assign('/desktop-ui/pick-agent-workspace')}>浏览…</Button>}</div>
      <p className="harness-muted">此文件夹将作为会话的工作目录。Agent 读取的内容可能发送给当前模型。</p>
    </Modal>
    <Modal open={sheet==='rename'} title="重命名会话" okText="保存" cancelText="取消" getContainer={getContainer} confirmLoading={busy==='rename'} onOk={()=>void rename()} onCancel={()=>setSheet('')}>
      <Input value={title} aria-label="会话名称" maxLength={120} onChange={e=>setTitle(e.target.value)} onPressEnter={()=>void rename()}/>
    </Modal>
    {managementPanels.some(p=>p.id===sheet)&&<Drawer placement="right" open getContainer={false} rootStyle={{position:'absolute'}} onClose={()=>setSheet('')} size={compact?'94%':530} title={managementPanels.find(p=>p.id===sheet).label}>
      <HarnessManagement panel={sheet} agent={agent} onClose={()=>setSheet('')}/></Drawer>}
    <Drawer placement="right" getContainer={false} rootStyle={{position:'absolute'}} open={sheet==='files'||sheet==='tools'} onClose={()=>setSheet('')} size={compact?'88%':360} title={sheet==='tools'?'可用工具':'会话文件'} rootClassName="harness-inspector">
      {sheet==='tools'?<ToolList key={job?.id||'new'} agent={agent} onResources={()=>leave('resources')}/>:<SessionFiles job={job} files={files}/>}
    </Drawer>
  </div>;
}
export function AgentWorkspace(props){
  return <ConfigProvider theme={light} button={{autoInsertSpace:false}}><App className="harness-app"><Workbench {...props}/></App></ConfigProvider>;
}
