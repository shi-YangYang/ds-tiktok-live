import React, {useCallback, useEffect, useRef, useState} from 'react';
import {App, AutoComplete, Button, Input, Select} from 'antd';
import {Cloud, KeyRound, List, Plug} from 'lucide-react';
import {providers,providerFor,effortLabels,levels,documentedEfforts} from '../../../src/model-providers.mjs';
import {api} from '../services/api';
import {Field, Panel, SettingsForm, useValidation} from './shared';

const endpoint = value=>value.trim().replace(/\/+$/,'');
export function ReplyModel({live}) {
  const {message}=App.useApp(), invalid=useValidation();
  const [saved,setSaved]=useState(null), [reading,setReading]=useState(true);
  const [base,setBase]=useState(''), [key,setKey]=useState(''), [id,setId]=useState('');
  const [removeKey,setRemoveKey]=useState(false), [options,setOptions]=useState([]), [listOpen,setListOpen]=useState(false);
  const [effort,setEffort]=useState('default'),[caps,setCaps]=useState(null);
  const resetEffort=()=>{setEffort('default');setCaps(null);};
  const provider=providerFor(base),known=caps??documentedEfforts(base,id);
  const selectable=known&&(known.exact||known.options.length>1)?known.options:levels;
  const baseField=useRef(null), idField=useRef(null), openAfterList=useRef(false), version=useRef(0);
  const apply=useCallback(data=>{
    setEffort(data.reasoningEffort??'default');setCaps(data.reasoningCaps??null);
    setSaved(data); setBase(data.baseUrl||''); setId(data.model||''); setKey(''); setRemoveKey(false); setOptions([]); setListOpen(false);
  },[]);
  const read=useCallback(async()=>{
    const current=++version.current;
    setReading(true);
    try {const result=await api.model(); if(current===version.current) apply(result);}
    catch {if(current===version.current) message.error({key:'model-settings',content:'未能读取模型设置。'});}
    finally {if(current===version.current) setReading(false);}
  },[apply,message]);
  useEffect(()=>{void read();return ()=>{version.current++;};},[read]);
  const {online,busy,run}=live, protectedEndpoint=!!saved?.hasKey && endpoint(base)===endpoint(saved.baseUrl);
  const locked=!online||reading||!saved||!!busy;
  useEffect(()=>{
    if(!locked && openAfterList.current) {
      openAfterList.current=false;idField.current?.focus();setListOpen(true);
    }
  },[locked]);
  const clearList=()=>{setOptions([]);setListOpen(false);openAfterList.current=false;};
  function changeBase(value){setBase(value);setKey('');setRemoveKey(false);clearList();resetEffort();}
  function changeId(value){if(value!==id){setId(value);resetEffort();}}
  function perform(kind) {
    if(locked)return;
    if(!base.trim()){invalid('请输入云端 API 地址。',baseField);return;}
    let destination;
    try{destination=new URL(base.trim());}catch{invalid('请输入完整的 API 地址。',baseField);return;}
    if(!['https:','http:'].includes(destination.protocol)){invalid('API 地址应以 https:// 或 http:// 开头。',baseField);return;}
    if(kind!=='list'&&!id.trim()){invalid('请输入或选择模型 ID。',idField);return;}
    const data={mode:'api',baseUrl:base.trim(),model:id.trim(),reasoningEffort:effort};
    if(key.trim()) data.apiKey=key.trim();
    else if(removeKey || endpoint(base)!==endpoint(saved.baseUrl)) data.apiKey='';
    setListOpen(false);
    void run('model-'+kind,async()=>{
      if(kind==='list'){
        clearList();
        const list=await api.listModels(data);
        if(!Array.isArray(list.models)||!list.models.every(v=>typeof v==='string')) throw Error('服务未返回模型列表。');
        if(!list.models.length){message.info('没有可选模型，可手动填写模型 ID。');return;}
        setOptions(list.models.map(value=>({value,label:value})));
        if(!id.trim()) changeId(list.models[0]);
        openAfterList.current=true;
        message.success({key:'model-list',content:'已获取 '+list.models.length+' 个模型。'});
      } else if(kind==='efforts'){
        const found=await api.modelEfforts(data);
        setCaps(found);
        if((found.exact||found.options.length>1)&&!found.options.includes(effort)){
          setEffort('default');message.info('原档位不在返回的列表中，已选「模型默认」，保存后生效。');
        }else message.info(found.source);
      } else if(kind==='test'){
        const result=await api.testModel(data);
        if(!result.ok)throw Error('模型没有返回有效回复。');
        message.success({key:'model-test',content:result.detail||('连接成功：'+result.model+' 已回复。')});
      } else {
        apply(await api.saveModel(data));
        message.success({key:'model-save',content:'模型设置已保存。'});
      }
    });
  }
  return <Panel title="云端回复模型">
    <SettingsForm noValidate autoComplete="off" onFinish={()=>perform('save')}>
      <Field label="服务预设" id="model-preset" hint={provider?.interactive?'交互式订阅：用于智能体或视频制作，不用于自动直播和定时任务。':null}>
        <Select id="model-preset" aria-label="服务预设" value={provider?.id??'custom'} disabled={locked}
          options={[...providers.map(p=>({value:p.id,label:p.label})),{value:'custom',label:'自定义兼容 API'}]}
          onChange={value=>{changeBase(providers.find(p=>p.id===value)?.url??'');changeId('');}}/>
      </Field>
      <Field label="API 地址" id="model-base">
        <Input id="model-base" ref={baseField} placeholder="https://api.deepseek.com" prefix={<Cloud/>} value={base} disabled={locked}
          autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={e=>changeBase(e.target.value)}/>
      </Field>
      <Field label="API 密钥" id="model-key">
        <div className="field-row">
          <Input.Password id="model-key" autoComplete="new-password" maxLength={4096} prefix={<KeyRound/>} value={key} disabled={locked}
            visibilityToggle={false} placeholder={protectedEndpoint?(removeKey?'保存后清除密钥':'密钥已保存，留空保留'):'按服务要求填写'}
            onChange={e=>{setKey(e.target.value); setRemoveKey(false); clearList();}}/>
          {protectedEndpoint && <Button id="clear-model-key" type="text" disabled={locked} onClick={()=>{
            setRemoveKey(!removeKey);setKey('');clearList();
          }}>{removeKey?'撤销清除':'清除密钥'}</Button>}
        </div>
      </Field>
      <Field label="模型 ID" id="model-id">
        <div className="field-row">
          <AutoComplete ref={idField} id="model-id" aria-label="模型 ID" className="grow" value={id} options={options}
            open={listOpen && !locked && options.length>0} onOpenChange={setListOpen} onChange={changeId}
            onSelect={()=>setListOpen(false)} disabled={locked} showSearch={{filterOption:false}} virtual={false} listHeight={176}
            placeholder="输入或从列表选择"/>
          <Button id="fetch-models" icon={<List/>} disabled={locked} loading={busy==='model-list'} onClick={()=>perform('list')}>获取模型列表</Button>
        </div>
      </Field>
      <Field label="全局思考强度" id="model-effort" hint={known?.source||'智能体聊天单独设置，其余模型任务共用。'}>
        <div className="field-row">
          <Select id="model-effort" aria-label="全局思考强度" className="grow" disabled={locked||!id.trim()} value={effort}
            options={selectable.map(value=>({value,label:effortLabels[value]}))} onChange={setEffort}/>
          <Button id="fetch-efforts" disabled={locked||!id.trim()} loading={busy==='model-efforts'} onClick={()=>perform('efforts')}>获取思考档位</Button>
        </div>
      </Field>
      <Field label="模型设置"><div className="actions">
        <Button id="save-model" type="primary" htmlType="submit" disabled={locked} loading={busy==='model-save'}>保存设置</Button>
        <Button id="test-model" icon={<Plug/>} disabled={locked} loading={busy==='model-test'} onClick={()=>perform('test')}>测试连接</Button>
        {!saved&&!reading&&<Button type="link" onClick={read}>重新读取设置</Button>}
      </div></Field>
    </SettingsForm>
  </Panel>;
}
