import React,{useEffect,useId,useRef,useState} from 'react';
import {App,Button,Empty,Input,Modal,Popover,Spin,Tag} from 'antd';
import {ArrowLeft,Folder,FileText,MessageSquare,MessagesSquare} from 'lucide-react';
import './harness-references.css';

const idOf=r=>r.sessionId+':'+r.kind+':'+r.key;
function mentionAt(el){
  if(el?.tagName!=='TEXTAREA'||el.selectionStart!==el.selectionEnd)return null;
  const end=el.selectionStart,before=el.value.slice(0,end);
  const m=/(?:^|[^a-zA-Z0-9_.@-])([@＠]([^@＠\s]{0,160}))$/u.exec(before);
  return m?{start:end-m[1].length,end,raw:m[1],query:m[2]}:null;
}
function quoteText(row){
  return '引用「'+row.sessionTitle+'」· '+row.label+'：\n'+row.text.split(/\r?\n/).map(s=>'> '+s).join('\n');
}
async function lookup(route,params,signal){
  const res=await fetch('/api/agent/references'+route+'?'+new URLSearchParams(params),{signal,headers:{'X-DS-Agent':'1'},cache:'no-store'});
  const value=await res.json();if(!res.ok)throw Error(value.error||'读取会话引用失败。');return value;
}

export function HarnessReferenceEditor({owner,value,onChange,children}){
  const {message}=App.useApp(),root=useRef(null),list=useRef(null),listId=useId(),sequence=useRef(0),quoteId=useRef(0);
  const [mention,setMention]=useState(null),[scope,setScope]=useState(null),[inside,setInside]=useState(''),[rows,setRows]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
  const [cursor,setCursor]=useState(0),[preview,setPreview]=useState(null),[quotes,setQuotes]=useState([]);
  const query=scope?inside:mention?.query;
  function close(){sequence.current++;setMention(null);setScope(null);setInside('');setRows([]);setError('');setPreview(null);}
  function detect(e){
    const next=mentionAt(e.target);if(!next){close();return;}
    if(!mention||mention.raw!==next.raw||mention.start!==next.start){sequence.current++;setRows([]);setScope(null);setInside('');setCursor(0);setPreview(null);}
    setMention(next);
  }
  useEffect(()=>{
    if(query===undefined||!mention)return;
    const ctrl=new AbortController();
    setLoading(true);setError('');setCursor(0);
    const timer=setTimeout(()=>{void lookup('',{q:query,...(scope?{session:scope.sessionId}:{}),...(owner==='new'?{}:{exclude:owner})},ctrl.signal)
      .then(result=>{if(!ctrl.signal.aborted){setRows(result.items);setError(result.projectError||'');}})
      .catch(e=>{if(!ctrl.signal.aborted){setRows([]);setError(e.message);}})
      .finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});},120);
    return ()=>{clearTimeout(timer);ctrl.abort();};
  },[query,scope,owner,!!mention]);
  useEffect(()=>{if(!mention||preview)return;
    const outside=e=>{if(!root.current?.contains(e.target)&&!list.current?.contains(e.target))close();};
    document.addEventListener('pointerdown',outside,true);return ()=>document.removeEventListener('pointerdown',outside,true);
  },[!!mention,!!preview]);
  useEffect(()=>()=>{sequence.current++;},[]);
  function editFocus(pos){
    requestAnimationFrame(()=>{const el=root.current?.querySelector('textarea');if(!el)return;el.focus();if(pos!==undefined)el.setSelectionRange(pos,pos);});
  }
  async function pick(row){
    if(!row||!mention)return;
    const seq=++sequence.current;
    if(row.kind==='session'){setRows([]);setScope(row);setInside('');setCursor(0);return;}
    try{const p=await lookup('/preview',{session:row.sessionId,kind:row.kind,key:row.key,q:query||''});if(seq===sequence.current)setPreview(p);}
    catch(e){if(seq===sequence.current)message.error(e.message);}
  }
  function confirm(){
    if(!preview||!mention)return;
    const {start,end,raw}=mention;
    if(value.slice(start,end)!==raw){close();message.info('草稿已变化，请重新选择引用。');return;}
    const quoted=quoteText(preview),token=(start&&value[start-1]!=='\n'?'\n':'')+quoted+'\n';
    onChange(value.slice(0,start)+token+value.slice(end));setQuotes(xs=>[...xs.filter(q=>value.includes(q.token)),{id:++quoteId.current,token,label:preview.sessionTitle+' · '+preview.label}]);close();editFocus(start+token.length);
  }
  function keys(e){
    if(!mention||preview||e.nativeEvent.isComposing||e.keyCode===229)return;
    if(!['Enter','Escape','ArrowUp','ArrowDown'].includes(e.key)||e.shiftKey)return;
    e.preventDefault();e.stopPropagation();
    if(e.key==='Escape'){close();editFocus();return;}
    if(!rows.length||loading)return;
    if(e.key==='Enter'){void pick(rows[cursor]);return;}
    const n=(cursor+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length;setCursor(n);
    list.current?.querySelectorAll('[role=option]')[n]?.scrollIntoView({block:'nearest'});
  }
  const results=<div className="hc-ref-results" ref={list} onKeyDownCapture={keys}>
    {scope?<div className="hc-ref-head"><Button type="text" size="small" aria-label="返回会话搜索" icon={<ArrowLeft size={15}/>} onClick={()=>{setScope(null);setInside('');editFocus();}}/>
      <Input size="small" autoFocus aria-label={'搜索「'+scope.sessionTitle+'」的公开消息和文档'} placeholder={scope.sessionTitle+' · 搜消息或文档'} value={inside} onChange={e=>{setRows([]);setInside(e.target.value.slice(0,160));}}/></div>:
      <div className="hc-ref-head">引用项目或其他会话</div>}
    <div role="listbox" id={listId} aria-label="会话引用候选" className="hc-ref-list">
      {loading?<Spin size="small"/>:error&&!rows.length?<span role="alert">{error}</span>:!rows.length?<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的项目路径、会话或文档"/>:
        rows.map((r,i)=>{const Glyph=r.kind==='workspace-directory'?Folder:r.kind==='workspace-file'||r.kind==='document'?FileText:r.kind==='session'?MessagesSquare:MessageSquare;return <button key={idOf(r)} type="button" role="option" aria-selected={i===cursor} onMouseDown={e=>e.preventDefault()} onClick={()=>void pick(r)}>
          <Glyph size={15}/><span><strong>{r.label}</strong><small>{r.kind==='session'?'进入会话选择内容':r.sessionTitle+' · '+(r.kind==='workspace-directory'?'项目目录':r.kind==='workspace-file'?'项目文件':r.kind==='document'?'文档':r.role==='user'?'用户消息':'Agent 回复')}</small></span></button>;})}
    </div>
  </div>;
  return <div className="hc-ref-editor" ref={root}>
    {quotes.filter(q=>value.includes(q.token)).map(q=><Tag key={q.id} closable closeIcon={<span aria-label={'移除引用：'+q.label}>×</span>} onClose={()=>{onChange(value.replace(q.token,''));setQuotes(xs=>xs.filter(x=>x.id!==q.id));}}>{q.label}</Tag>)}
    <Popover placement="topLeft" arrow={false} trigger={[]} open={!!mention&&!preview} content={results}>
      <div className="hc-ref-anchor" onKeyDownCapture={keys} onChange={detect} onClick={e=>{if(e.target.tagName==='TEXTAREA'&&mention)detect(e);}}>{children}</div>
    </Popover>
    <Modal open={!!preview} title="预览会话引用" okText="引用到草稿" cancelText="取消" onOk={confirm} onCancel={()=>{close();editFocus();}}
      getContainer={()=>root.current?.closest('.harness-shell')||document.body}>
      {preview?.pathOnly&&<p>仅引用项目相对路径，不附带文件内容。</p>}
      {preview?.kind==='workspace-directory'&&<p>只引用这一层的文件名，不读取文件内容。</p>}
      {preview&&<><strong>{preview.sessionTitle} · {preview.label}</strong><pre className="hc-ref-preview">{preview.text}</pre>{preview.truncated&&<small>仅引用上面预览的片段。</small>}</>}
    </Modal>
  </div>;
}
