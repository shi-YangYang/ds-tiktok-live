import React,{useState} from 'react';
import {App,Button,Input} from 'antd';

export function HarnessFollowups({items,disabled,onEdit}){
  const [editing,setEditing]=useState(null),[draft,setDraft]=useState(''),{message}=App.useApp();
  if(!items?.length)return null;
  const save=async item=>{
    if(!draft.trim()&&!item.images.length){message.warning('请输入追问内容。');return;}
    if(await onEdit(item.id,'edit',draft))setEditing(null);
  };
  return <section className="hc-followups" aria-label="待发追问">
    <strong>待发追问 · {items.length}</strong><ol>{items.map(item=><li key={item.id}>
      {editing===item.id?<><Input.TextArea aria-label="编辑待发内容" value={draft} autoSize={{minRows:1,maxRows:3}} onChange={e=>setDraft(e.target.value)}/>
        <Button size="small" disabled={disabled} onClick={()=>void save(item)}>保存追问</Button><Button size="small" onClick={()=>setEditing(null)}>取消编辑</Button></>:
        <><span>{[item.prompt,...item.images.map(i=>'［'+i.name+'］')].filter(Boolean).join(' ')}</span>
          <Button type="text" size="small" disabled={disabled} aria-label={'编辑追问：'+item.prompt} onClick={()=>{setDraft(item.prompt);setEditing(item.id);}}>编辑</Button>
          <Button type="text" size="small" disabled={disabled} aria-label={'移除追问：'+item.prompt} onClick={()=>void onEdit(item.id,'remove')}>移除</Button></>}
    </li>)}</ol></section>;
}
