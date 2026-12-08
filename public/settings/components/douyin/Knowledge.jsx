import React,{useCallback,useEffect,useRef,useState} from 'react';
import {App,Alert,Button,Input} from 'antd';
import {automationKnowledge} from '../../services/official';
import {Field,HelpLabel,Panel,SettingsForm} from '../shared/shared';

export function Knowledge(){
 const {message}=App.useApp(),[saved,setSaved]=useState(null),[prompt,setPrompt]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const input=useRef(null),version=useRef(0),pending=useRef(false);
 const read=useCallback(async()=>{
  const current=++version.current;setLoading(true);setError('');
  try{const value=await automationKnowledge.read();if(version.current===current){setSaved(value);setPrompt(value.systemPrompt);}}
  catch(e){if(version.current===current)setError(e.message);}
  finally{if(version.current===current)setLoading(false);}
 },[]);
 useEffect(()=>{void read();return()=>{version.current++;};},[read]);
 async function save(){
  if(pending.current||loading)return;
  if(!prompt.trim()){input.current?.focus();message.warning('请输入自动化回复系统提示词。');return;}
  const current=version.current;pending.current=true;setSaving(true);
  try{const value=await automationKnowledge.save(prompt);if(version.current===current){setSaved(value);setPrompt(value.systemPrompt);setError('');message.success('已保存，下一条开始生成的自动化回复将使用此提示词。');}}
  catch(e){if(version.current===current)message.error(e.message);}
  finally{pending.current=false;if(version.current===current)setSaving(false);}
 }
 const locked=loading||saving,dirty=prompt!==saved?.systemPrompt;
 return <Panel title="知识库">
  {error&&<Alert type="error" showIcon title="未能读取自动化回复提示词" description={error} action={<Button disabled={locked} onClick={read}>重新读取</Button>}/>}
  <SettingsForm onFinish={save}>
   <Field id="automation-system-prompt" label={<HelpLabel help="只用于作品评论自动回复。每条评论独立生成，上下文只有此系统提示词和当前评论，不带直播或 Agent 历史。">系统提示词</HelpLabel>}>
    <Input.TextArea ref={input} id="automation-system-prompt" aria-label="自动化回复系统提示词" value={prompt} onChange={e=>setPrompt(e.target.value)} disabled={locked} rows={14} maxLength={saved?.maxLength??64000} showCount placeholder="填写自动化回复的角色、知识和回复要求"/>
   </Field>
   <Field label="提示词设置"><div className="actions">
    <Button type="primary" htmlType="submit" loading={saving} disabled={locked||!dirty}>保存提示词</Button>
    <Button disabled={locked||!saved||!dirty} onClick={()=>setPrompt(saved.systemPrompt)}>撤销修改</Button>
   </div></Field>
  </SettingsForm>
 </Panel>;
}
