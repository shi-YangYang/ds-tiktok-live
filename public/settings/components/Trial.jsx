import React, {useRef, useState} from 'react';
import {App, Button, Form, Input, Select} from 'antd';
import {Gift, Send} from 'lucide-react';
import {api} from '../services/api';
import {Field, Panel, useValidation} from './shared';

export function Trial({live, go}) {
  const {message} = App.useApp(), invalid = useValidation(), field = useRef(null);
  const [name, setName] = useState('小听众'), [text, setText] = useState(''), [selection, setSelection] = useState('');
  const {snapshot, online, busy, canTrial, run} = live, local = snapshot?.room.phase === 'local';
  const locked = !online || !local || !!busy;
  const gifts = (snapshot?.gift?.guide || []).map(item=>item.gift);
  const gift = gifts.includes(selection) ? selection : gifts[0];
  function send() {
    if (!text.trim()) { invalid('请输入试播弹幕。', field); return; }
    if (!canTrial || locked) return;
    const line=text;
    void run('trial', async()=>{
      const r=await api.trial(name.trim(),line.trim());
      if(r.accepted) {setText(current=>current===line?'':current); message.success('试播弹幕已加入队列。');}
      else message.info('这条弹幕没有加入队列。');
    });
  }
  const sendGift = () => {
    if (!gift || locked) return;
    void run('gift',async()=>{
      const r=await api.gift(gift);
      if(r.accepted) message.success('「'+gift+'」已加入答谢队列。');
      else message.info('这份礼物没有加入队列。');
    });
  };
  const missingApi = !snapshot?.brain?.configured && snapshot?.brain?.provider!=='development-preview';
  const active=snapshot?.gift?.active, waiting=snapshot?.gift?.waiting?.length;
  return <Panel title="本机试播">
    <Form layout="vertical" noValidate onFinish={send}>
      <Field id="name" label="观众昵称"><Input id="name" maxLength={32} autoComplete="off" disabled={!online||!local}
        value={name} onChange={e=>setName(e.target.value)}/></Field>
      <Field id="msg" label="弹幕内容"><Input.TextArea id="msg" ref={field} maxLength={140} rows={2} disabled={!online||!local} value={text}
        placeholder="大肥鱼，今天在忙什么？" onChange={e=>setText(e.target.value)}/></Field>
      <div className="actions">
        <Button id="send" type="primary" htmlType="submit" icon={<Send/>} disabled={locked||!canTrial} loading={busy==='trial'}>试发弹幕</Button>
        {online && !local ? <span className="quiet">断开直播间后可试播。</span> :
          !canTrial && online ? <Button type="link" size="small" onClick={()=>go(missingApi?'model':'resources')}>
            {missingApi?'配置云端回复模型':'查看声库状态'}</Button>:null}
      </div>
    </Form>
    <div className="subgroup">
      <label htmlFor="gift-choice">试播礼物</label>
      <div className="field-row">
        <Select id="gift-choice" aria-label="试播礼物" value={gift} placeholder="暂无礼物" className="grow" options={gifts.map(value=>({value,label:value}))}
          disabled={locked||!gifts.length} onChange={setSelection}/>
        <Button id="trial-gift" disabled={locked||!gift} loading={busy==='gift'} icon={<Gift/>} onClick={sendGift}>模拟送礼</Button>
      </div>
      {(active || waiting>0) && <p className="quiet">{[active && (active.phase==='playing'?'正在答谢：':'准备答谢：')+active.gift, waiting>0 && waiting+' 份礼物待答谢'].filter(Boolean).join(' · ')}</p>}
    </div>
  </Panel>;
}
