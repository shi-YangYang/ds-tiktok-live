import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Alert,App,Button,Checkbox,Input,InputNumber,Modal,Select,Spin,Switch,Tabs} from 'antd';
import {Clock,Download,Play,Plus,Search} from 'lucide-react';
import './harness-management.css';

const time=ms=>ms?new Date(ms).toLocaleString():'—';
const states={running:'运行中',done:'已完成',failed:'失败',interrupted:'中断'};
const ask=(modal,opts)=>modal.confirm({cancelText:'取消',okText:'确认',...opts});
const getContainer=()=>document.querySelector('.harness-shell')||document.body;
function PluginDirectory({data,mutate,locked}){
  const {modal}=App.useApp(),[q,setQ]=useState(''),needle=q.trim().toLowerCase();
  const dir=data.directory,items=dir?.items.filter(row=>(row.title+' '+row.id+' '+row.description).toLowerCase().includes(needle))||[];
  const kinds={optional:'随包插件','on-demand':'按需插件',connector:'连接器'};
  return <><Input prefix={<Search size={14}/>} allowClear aria-label="搜索官方插件" placeholder="按名称、包名或用途搜索…" value={q} onChange={e=>setQ(e.target.value)}/>
    {dir?.message?<Alert showIcon type="info" title={dir.message}/>:<p>DSH {dir?.version} · 本机官方目录（{items.length} 项）。仅可添加适配本应用的随包插件，不下载外部软件包。</p>}
    {items.map(p=><section key={p.id}><div className="hm-line"><strong>{p.title}</strong>
      {p.supported&&<Button size="small" disabled={locked} onClick={()=>ask(modal,{getContainer,title:(p.enabled?'停用':'添加并启用')+'「'+p.title+'」？',
        content:'使用本机随包版本，下轮对话生效。'+(p.id.endsWith('session-search')?' 搜索范围限于当前 Harness 数据目录。':''),
        onOk:()=>mutate({action:'bundle',id:p.id,enabled:!p.enabled})})}>{p.enabled?'停用':'添加并启用'}</Button>}</div>
      <p>{p.description}</p><small>{p.id}</small><p>{kinds[p.type]} · {p.installed?'本机已安装 '+p.version:'本机未安装'} · {p.supported?p.enabled?'已接入':'可接入':'运行时管理（仅浏览）'}</p>
    </section>)}{!items.length&&!dir?.message&&<p>没有匹配的官方插件。</p>}</>;
}
function Plugins(props){
  return <Tabs defaultActiveKey="configured" items={[
    {key:'configured',label:'配置与 Skills',children:<ConfiguredPlugins {...props}/>},
    {key:'catalog',label:'官方插件目录',children:<PluginDirectory {...props}/>}
  ]}/>;
}
function ConfiguredPlugins({data,mutate,locked}){
  const {modal,message}=App.useApp(),picker=useRef(),[importing,setImporting]=useState(null);
  async function pick(e){
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      if(!/^SKILL\.md$/i.test(f.name)||f.size>65536)throw Error('请选择不超过 64 KiB 的 SKILL.md。');
      const markdown=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());setImporting(markdown);
    }catch(err){message.error(err instanceof TypeError?'无法读取 UTF-8 文本。':err.message);}
  }
  const set=(id,label,enabled)=>ask(modal,{getContainer,title:(enabled?'启用':'停用')+'「'+label+'」？',content:'设置对下一轮 Agent 对话生效。',onOk:()=>mutate({action:'set',id,enabled})});
  return <><h4>Harness 插件</h4><p className="harness-muted">这些可选插件随 DSH 提供，更改在下一轮对话生效。</p>{data.items.map(p=><section key={p.id}>
    <div className="hm-line"><strong>{p.label}</strong><Switch checked={p.enabled} disabled={locked} aria-label={p.label} checkedChildren="启用" unCheckedChildren="停用" onChange={v=>set(p.id,p.label,v)}/></div>
    <p>{p.description}</p></section>)}
    <div className="hm-line"><h4>已导入的 Skills</h4><Button size="small" icon={<Download size={14}/>} disabled={locked} onClick={()=>picker.current?.click()}>导入 Skill</Button></div>
    <input ref={picker} aria-label="导入 SKILL.md" type="file" accept=".md" hidden onChange={pick}/>
    {!data.skills.length&&<p>尚未导入 Skill。</p>}{data.skills.map(s=><section key={s.id}><div className="hm-line"><strong>{s.name}</strong><Switch aria-label={s.name} checkedChildren="启用" unCheckedChildren="停用" checked={s.enabled} disabled={locked} onChange={v=>set(s.id,s.name,v)}/></div>
      <p>{s.description}</p><Button size="small" type="text" danger disabled={locked} onClick={()=>ask(modal,{getContainer,title:'移除「'+s.name+'」？',content:'只删除导入的副本，不改动原文件。',onOk:()=>mutate({action:'remove',id:s.id})})}>移除</Button></section>)}
    <Modal open={importing!==null} title="导入并启用 Skill？" getContainer={getContainer} okText="信任并导入" cancelText="取消" okButtonProps={{disabled:locked}} onCancel={()=>setImporting(null)}
      onOk={async()=>{try{await mutate({action:'import',markdown:importing});setImporting(null);}catch{/* shown in panel */}}}>
      <p>只导入以下 Markdown，不安装脚本。启用后 Agent 可以读取这些指令，请确认来源可信。</p><pre className="hm-preview">{importing}</pre></Modal>
  </>;
}
function Commands({agent,data,onClose}){
  const [q,setQ]=useState(''),{message}=App.useApp(),owner=agent.state?.job?.id||'new',term=q.trim().toLowerCase();
  const rows=data.items.filter(c=>((c.usage||c.command)+' '+c.label).toLowerCase().includes(term));
  function insert(command){
    const e=new CustomEvent('fish-agent-command-draft',{detail:{owner,command},cancelable:true});
    if(!window.dispatchEvent(e))onClose?.();else message.warning('请先保留或清空现有草稿，再插入命令。');
  }
  return <><Input value={q} allowClear placeholder="筛选命令…" aria-label="筛选命令" prefix={<Search size={14}/>} onChange={e=>setQ(e.target.value)}/>
    <p>插入后可在输入框编辑，再按发送执行。</p>{rows.map(c=><section key={c.command}><div className="hm-line"><code>{c.usage||c.command}</code><Button size="small" aria-label={'插入 '+(c.usage||c.command)} disabled={!agent.state||!!agent.busy||!!agent.state?.active||(!c.local&&agent.state?.resource?.phase!=='ready')} onClick={()=>insert(c.command)}>插入</Button></div><p>{c.label}</p></section>)}{!rows.length&&<p>没有匹配的命令。</p>}</>;
}
const empty={title:'',kind:'prompt',minutes:60,enabled:false,prompt:''};
function Automations({data,mutate,busy}){
  const {modal}=App.useApp(),[form,setForm]=useState(null);
  const patch=updates=>setForm(f=>({...f,...updates}));
  function confirm(task,label,action,params={}){
    const usesModel=task.kind==='prompt';
    let content=action==='remove'?'将删除这个任务与上次执行结果。':action==='run'?'只运行一次，不改变定时计划。':params.enabled?'下次将在 '+task.minutes+' 分钟后运行。':'暂停后不会再定时执行。';
    if(usesModel&&(params.enabled||action==='run'))content+=' 只会向设置的回复模型发送此任务的提示，可能消耗模型额度。';
    ask(modal,{getContainer,title:label+'「'+task.title+'」？',content,okText:label,onOk:()=>mutate({action,id:task.id,...params})});
  }
  return <><div className="hm-line"><h4>定时任务</h4><Button size="small" icon={<Plus size={14}/>} onClick={()=>setForm({...empty})} disabled={busy}>新建任务</Button></div>
    <p>只在应用运行时执行；关闭期间错过的任务不会补跑。</p>
    {data.alarmError&&<Alert type="warning" title={data.alarmError}/>}
    {!data.items.length&&<p>还没有定时任务。</p>}{data.items.map(t=><section key={t.id}>
      <div className="hm-line"><strong>{t.title}</strong><Switch aria-label={t.title+'的计划'} checked={t.enabled} checkedChildren="启用" unCheckedChildren="暂停" disabled={busy||t.last?.state==='running'} onChange={enabled=>confirm(t,enabled?'启用':'暂停','set',{enabled})}/></div>
      <p>{data.kinds[t.kind]} · 每 {t.minutes} 分钟</p>{t.enabled&&<p><Clock size={12}/> 下次：{time(t.nextAt)}</p>}
      {t.last&&<details><summary>{states[t.last.state]} · {time(t.last.at)}</summary><pre>{t.last.text||'正在等待结果…'}</pre></details>}
      <div className="hm-actions"><Button size="small" icon={<Play size={12}/>} loading={t.last?.state==='running'} disabled={busy||data.items.some(i=>i.last?.state==='running')} onClick={()=>confirm(t,'立即运行','run')}>立即运行</Button>
      <Button size="small" disabled={busy||t.last?.state==='running'} onClick={()=>setForm({...t})}>编辑</Button><Button size="small" type="text" danger disabled={busy||t.last?.state==='running'} onClick={()=>confirm(t,'删除','remove')}>删除</Button></div>
    </section>)}
    <Modal open={!!form} title={form?.id?'编辑定时任务':'新建定时任务'} getContainer={getContainer} okText={form?.enabled?'保存并启用':'保存为暂停'} cancelText="取消" confirmLoading={busy}
      okButtonProps={{disabled:!form?.title.trim()||!Number.isInteger(form.minutes)||form.minutes<5||form.minutes>10080||(form.kind==='prompt'&&!form.prompt.trim())}}
      onCancel={()=>{if(!busy)setForm(null);}} onOk={async()=>{try{const {title,kind,minutes,enabled,prompt,id}=form;await mutate({action:'save',title,kind,minutes,enabled,prompt,id});setForm(null);}catch{/* keep editable */}}}>
      {form&&<div className="hm-form"><label htmlFor="hm-title">名称</label><Input id="hm-title" value={form.title} maxLength={80} onChange={e=>patch({title:e.target.value})}/>
      <label htmlFor="hm-kind">任务类型</label><Select id="hm-kind" getPopupContainer={node=>node.parentElement} value={form.kind} options={Object.entries(data.kinds).map(([value,label])=>({value,label}))} onChange={kind=>patch({kind})}/>
      {form.kind==='prompt'&&<><label htmlFor="hm-prompt">发送给回复模型的提示</label><Input.TextArea id="hm-prompt" value={form.prompt} maxLength={4000} autoSize={{minRows:3,maxRows:7}} onChange={e=>patch({prompt:e.target.value})}/><small>只发送上方文字，不使用会话、文件或工具。每次执行可能消耗模型额度。</small></>}
      <label htmlFor="hm-interval">间隔（分钟，5–10080）</label><InputNumber id="hm-interval" min={5} max={10080} precision={0} value={form.minutes} onChange={minutes=>patch({minutes})}/>
      <Checkbox checked={form.enabled} onChange={e=>patch({enabled:e.target.checked})}>保存后自动按间隔运行</Checkbox></div>}
    </Modal></>;
}
export function HarnessManagement(props){return <ManagementPage key={props.panel} {...props}/>;}
function ManagementPage({panel,agent,onClose}){
  const {message}=App.useApp();
  const request=agent.request,route='management/'+panel;
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const sequence=useRef(0),writing=useRef(false);
  const read=useCallback(async()=>{if(writing.current)return;const i=++sequence.current;
    try{const d=await request(route);if(i===sequence.current){setData(d);setError('');}}catch(e){if(i===sequence.current)setError(e.message);}
  },[request,route]);
  useEffect(()=>{setData(null);setError('');void read();const timer=panel==='automation'?setInterval(()=>void read(),3000):null;return ()=>{clearInterval(timer);++sequence.current;};},[panel,read]);
  async function mutate(b){
    if(writing.current)throw Error('请等待正在执行的操作。');
    writing.current=true;const i=++sequence.current;setBusy(true);setError('');
    try{const d=await request(route,{...b,confirmed:true});if(i===sequence.current)setData(d);return d;}
    catch(e){if(i===sequence.current){setError(e.message);message.error(e.message);}throw e;}
    finally{writing.current=false;setBusy(false);}
  }
  return <div className="harness-management">{error&&<Alert showIcon type="warning" title={error} action={<Button size="small" disabled={busy} onClick={()=>void read()}>重试读取</Button>}/>}
    {!data&&!error&&<Spin size="small" aria-label="读取管理设置"/>}
    {data&&panel==='commands'&&<Commands data={data} agent={agent} onClose={onClose}/>}
    {data&&panel==='plugins'&&<Plugins data={data} mutate={mutate} locked={busy||!!agent.state?.active}/>}
    {data&&panel==='automation'&&<Automations data={data} mutate={mutate} busy={busy}/>}
  </div>;
}
