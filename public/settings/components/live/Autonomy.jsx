import React, {useEffect, useRef, useState} from 'react';
import {App, Badge, Button, InputNumber, Switch} from 'antd';
import {api} from '../../services/api';
import {Field, Panel, SettingsForm, useValidation} from '../shared/shared';

export function Autonomy({live}) {
  const {message}=App.useApp(),invalid=useValidation(),field=useRef(null);
  const {snapshot,online,busy,run}=live, show=snapshot?.autonomy;
  const [seconds,setSeconds]=useState(60);
  useEffect(()=>{if(show?.intervalSeconds!==undefined)setSeconds(show.intervalSeconds);},[show?.intervalSeconds]);
  const locked=!online||!show||!!busy;
  const tone=!online?'default':show?.phase==='backoff'?'warning':show?.phase==='playing'?'success':show?.enabled?'processing':'default';
  const save=(data)=>void run('autonomy',async()=>{await api.autonomy(data);});
  function saveInterval(){
    if(!Number.isInteger(seconds)||seconds<10||seconds>180){invalid('请输入 10 到 180 秒的整数。',field);return;}
    void run('autonomy',async()=>{await api.autonomy({intervalSeconds:seconds});message.success('开聊间隔已保存。');});
  }
  return <Panel title="自主内容" action={<Badge status={tone} text={online?(show?.label||'等待状态'):'未连接'}/> }>
    <SettingsForm noValidate onFinish={saveInterval}>
      <Field label="主动开聊" id="autonomy-enabled" hint="接入直播间且舞台可播音后生效；会使用云端 API。">
        <Switch id="autonomy-enabled" aria-label="空闲时主动开聊" checked={show?.enabled??true} disabled={locked}
          onChange={enabled=>save({enabled})}/>
      </Field>
      <Field label="开聊间隔" id="autonomy-interval" hint="从上一句结束开始计时，有弹幕或礼物时优先回应。">
        <div className="field-row">
          <InputNumber id="autonomy-interval" ref={field} aria-label="开聊间隔，秒" min={10} max={180} precision={0}
            value={seconds} onChange={setSeconds} disabled={locked} suffix="秒" style={{width:132}}/>
          <Button htmlType="submit" disabled={locked||seconds===show?.intervalSeconds} loading={busy==='autonomy'}>保存间隔</Button>
        </div>
      </Field>
    </SettingsForm>
    <div className="subgroup" role="status" aria-live="polite">
      <p className="quiet">{show?.detail||'等待自主内容状态。'}</p>
      {show?.topic&&<dl className="resource-list"><div className="resource-row"><dt>当前话题</dt><dd>{show.topic}</dd></div>
        <div className="resource-row"><dt>已播片段</dt><dd>{show.completed??0}</dd></div></dl>}
    </div>
  </Panel>;
}
