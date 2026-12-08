import React,{useEffect,useRef,useState} from 'react';
import {App,Button,Input,Modal,Space,Switch,Tag} from 'antd';
import {Plus,X} from 'lucide-react';
import {officialRequest} from '../../services/official';
import {Field,HelpLabel,SettingsForm} from '../shared/shared';

export function CommentWatch({official,active}){
 const {modal,message}=App.useApp();
 const [s,set]=useState(null),[ids,setIds]=useState([]),[all,setAll]=useState(false),[busy,lock]=useState(false);
 const [adding,setAdding]=useState(false),[workId,setWorkId]=useState(''),[idError,setIdError]=useState('');
 const input=useRef(null),changing=useRef(false),revision=useRef(0);
 useEffect(()=>{if(!active)return;let live=true,first=true,reported=false;
  async function refresh(){
   if(changing.current)return;const current=revision.current;
   try{const v=await officialRequest('watch/status');if(live&&current===revision.current){set(v);if(first){setIds(v.ids);setAll(v.enabled&&!v.ids.length);}first=false;}}
   catch(e){if(live&&first&&!reported){message.error(e.message);reported=true;}}
  }
  void refresh();const t=setInterval(refresh,5000);return()=>{live=false;clearInterval(t);};
 },[active,message]);
 const user=official.state?.creator?.account,editing=!s||busy||s.enabled;
 async function change(args){
  if(changing.current)return;changing.current=true;revision.current++;lock(true);
  try{const v=await officialRequest('watch/configure',args);set(v);setIds(v.ids);setAll(!v.ids.length);}
  catch(e){message.error(e.message);}
  finally{changing.current=false;lock(false);}
 }
 function enable(selected=all?[]:ids){
  if(official.state?.creator?.phase!=='verified'||!user?.uid){message.warning('请先点击「检查登录／验证」，确认要值守的网页账号。');return;}
  modal.confirm({title:'开启作品评论自动回复？',content:'网页账号：'+user.nickname+'。'+(selected.length?'仅处理指定的 '+selected.length+' 个本人作品。':'处理全部本人作品。')+'新评论将交给全局模型，回复直接公开发送，不再逐条确认。',okText:'开启自动回复',cancelText:'取消',onOk:()=>change({enabled:true,confirmed:true,expectedUid:user.uid,ids:selected})});
 }
 function startSelected(){
  if(!all&&!ids.length){message.warning('请先添加作品，或点击「全部监听」。');return;}
  enable();
 }
 function add(){
  if(editing)return;const id=workId.trim();
  if(!/^\d{8,24}$/.test(id)){setIdError('请输入 8～24 位数字作品 ID。');input.current?.focus();return;}
  if(ids.includes(id)){setIdError('该作品已添加。');input.current?.focus();return;}
  if(ids.length>=100){setIdError('最多添加 100 个作品；也可使用「全部监听」。');return;}
  setIds([...ids,id]);setAll(false);setAdding(false);
 }
 return <section className="official-account" aria-label="作品评论自动回复">
  <div className="official-account-row"><strong><HelpLabel help="只回复开启后的新评论。电脑需保持唤醒，ds-live 需保持运行。">作品评论自动回复</HelpLabel></strong><Space wrap>
   {s?.paused&&<Button disabled={busy} onClick={()=>change({enabled:true,resume:true,confirmed:true})}>继续值守</Button>}
   <Switch aria-label="作品评论自动回复" checked={!!s?.enabled} loading={busy} disabled={!s||busy} onChange={v=>v?startSelected():change({enabled:false})}/>
  </Space></div>
  <div className="watch-targets">
   <div className="official-account-row"><div className="official-account-label"><span id="watch-targets-label">监听作品</span>{all&&<Tag>全部本人作品</Tag>}</div><Space wrap>
    <Button icon={<Plus/>} disabled={editing||ids.length>=100} onClick={()=>{setWorkId('');setIdError('');setAdding(true);}}>添加作品</Button>
    <Button disabled={editing} onClick={()=>enable([])}>全部监听</Button>
   </Space></div>
   {all?null:ids.length?<ul className="watch-work-list" aria-labelledby="watch-targets-label">
    {ids.map(id=><li key={id}><span>{id}</span><Button type="text" size="small" icon={<X/>} aria-label={'移除作品 '+id} disabled={editing} onClick={()=>setIds(v=>v.filter(value=>value!==id))}/></li>)}
   </ul>:<p className="resource-hint">尚未添加作品</p>}
  </div>
  {s?.enabled&&<><p><Tag color={s.paused?'warning':'success'}>{s.paused?'已暂停':({catalogue:'读取作品列表',scan:'扫描评论',reply:'按作品回复'}[s.phase]||'值守中')}</Tag>{s.nickname} · {s.ids.length?'指定作品':'全部本人作品'} · 已扫描 {s.scanned||0}/{s.works} 个作品 · 待回复 {s.queued||0} 条 · 已回复 {s.sent} 条</p>
   <p className="resource-hint">上次检查：{s.last?new Date(s.last).toLocaleTimeString():'等待首次检查'}{s.uncertain?' · '+s.uncertain+' 条发送结果待核对，不会重发':''}</p></>}
  {s?.enabled&&s.detail&&<p role="status">{s.detail}</p>}
  <Modal title="添加作品" open={adding} okText="添加" cancelText="取消" onOk={add} onCancel={()=>setAdding(false)} afterOpenChange={open=>{if(open)input.current?.focus();}} okButtonProps={{disabled:editing}}>
   <SettingsForm component="div"><Field label="作品 ID" id="watch-work-id">
    <Input ref={input} id="watch-work-id" aria-label="作品 ID" value={workId} inputMode="numeric" maxLength={24} status={idError?'error':undefined} aria-invalid={!!idError} aria-describedby={idError?'watch-id-error':undefined} placeholder="输入一个作品 ID" onChange={e=>{setWorkId(e.target.value);setIdError('');}} onPressEnter={add}/>
    {idError&&<p id="watch-id-error" role="alert" className="resource-error">{idError}</p>}
   </Field></SettingsForm>
  </Modal>
 </section>;
}
