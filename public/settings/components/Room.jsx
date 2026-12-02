import React, {useEffect, useRef, useState} from 'react';
import {App, Badge, Button, Form, Input, Radio} from 'antd';
import {Bookmark, Hash, Link2} from 'lucide-react';
import {api} from '../services/api';
import {settingsView} from '../services/desktop';
import {roomOccupied} from '../services/session';
import {Field, Panel, useValidation} from './shared';

const phases = {
  local: ['未连接','default'], opening: ['连接中','processing'], waiting: ['等待首条互动','warning'],
  watching: ['正在接收','success'], reconnecting: ['正在重连','processing'],
  closed: ['连接已关闭','warning'], error: ['接入失败','error']
};
function roomInfo(room) {
  if (!room || room.phase === 'local') return '';
  if (room.mode === 'web' && room.phase === 'waiting') return '等待弹幕区出现，请保持直播间网页打开。';
  if (['waiting','watching','reconnecting'].includes(room.phase)) {
    const id = room.url?.split('/').filter(Boolean).at(-1);
    return [id && '房间 ' + id,'弹幕 ' + (room.received || 0) + ' 条','礼物 ' + (room.giftReceived || 0) + ' 条'].filter(Boolean).join(' · ');
  }
  return room.detail || '';
}
export function Room({live}) {
  const {message} = App.useApp(), invalid = useValidation();
  const [address, setAddress] = useState(''), [memory, setMemory] = useState(null);
  const touched = useRef(false), field = useRef(null);
  const {snapshot, online, busy, source, setSource, run} = live, room = snapshot?.room;
  const locked = !online || !!busy || roomOccupied(room?.phase);
  useEffect(() => {
    if (!settingsView) return;
    let mounted = true;
    api.roomMemory().then(({url}) => {
      if (!mounted) return;
      setMemory(url || ''); if (!touched.current && url) setAddress(url);
    }).catch(error => { if (mounted && error.status !== 404) message.error('未能读取房间记录。'); });
    return () => {mounted = false;};
  }, [message]);
  const check = () => !!address.trim() || invalid('请输入抖音房间号或直播链接。', field);
  const connect = () => { if (!locked && check()) void run('connect', () => api.connect(address.trim(),source)); };
  function remember(clear = false) {
    if (!clear && !check()) return;
    void run('remember', async () => {
      const result = await api.roomMemory(clear ? '' : address.trim());
      setMemory(result.url || ''); message.success(clear ? '已清除房间记录。' : '已记住这个房间。');
    });
  }
  let [label, tone] = online ? phases[room?.phase] || ['读取中','processing'] : ['未连接服务','default'];
  if (online && room?.mode === 'web' && room?.phase === 'waiting') label = '等待弹幕区';
  if (online && room?.mode === 'web' && room?.phase === 'watching' && !room.received && !room.giftReceived) label = '弹幕区可见';
  const attached = online && room?.phase && room.phase !== 'local';
  return <Panel title="连接直播间" action={<Badge id="phase" status={tone} text={label}/>}>
    <Form layout="vertical" noValidate onFinish={connect}>
      <Field label="弹幕来源" id="room-mode">
        <Radio.Group id="room-mode" name="room-mode" aria-label="弹幕来源" value={source} onChange={e=>setSource(e.target.value)}
          disabled={locked} optionType="button" buttonStyle="solid" options={[{value:'direct',label:'直连消息流'},{value:'web',label:'网页读取'}]}/>
      </Field>
      <Field label="抖音房间号或直播链接" id="url">
        <Input id="url" ref={field} value={address} disabled={locked} autoComplete="off" spellCheck={false}
          prefix={<Hash size={15}/>} placeholder="房间号或 https://live.douyin.com/…" onChange={e=>{touched.current=true; setAddress(e.target.value);}}/>
      </Field>
      <div className="actions">
        <Button id="connect" type="primary" htmlType="submit" icon={<Link2/>} loading={busy==='connect'||room?.phase==='opening'} disabled={locked}>连接直播间</Button>
        {attached && <Button id="off" disabled={!!busy} loading={busy==='disconnect'} onClick={()=>void run('disconnect',async()=>{await api.disconnect();message.success('已断开直播间。');})}>断开连接</Button>}
        {memory !== null && <Button id="remember-room" icon={<Bookmark/>} disabled={!online||!!busy} onClick={()=>remember()}>记住这个房间</Button>}
      </div>
    </Form>
    {memory && <div className="saved-room"><span>已记住房间 {memory.split('/').filter(Boolean).at(-1)}</span><Button id="forget-room" type="link" size="small"
      disabled={!online||!!busy} onClick={()=>remember(true)}>清除记录</Button></div>}
    {!!roomInfo(room) && <p className="quiet room-detail" role="status">{roomInfo(room)}</p>}
  </Panel>;
}
