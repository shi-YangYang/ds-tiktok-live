import React, {useEffect, useRef, useState} from 'react';
import {App, Badge, Button, Input, Radio, Switch} from 'antd';
import {Bookmark, Hash, Link2} from 'lucide-react';
import {api} from '../../services/api';
import {StageSettings} from './Stage';
import {settingsView} from '../../services/desktop';
import {roomOccupied} from '../../services/session';
import {Field, Panel, SettingsForm, useValidation} from '../shared/shared';

const phases = {
  local: ['未连接','default'], opening: ['连接中','processing'], waiting: ['等待首条互动','warning'],
  no_list: ['未找到弹幕区','warning'], watching: ['正在接收','success'], login_required: ['请在网页中登录','warning'],
  closed: ['连接已关闭','warning'], error: ['接入失败','error']
};
function roomStatus(online, room) {
  if (!online) return ['未连接服务','default',''];
  const [label,tone] = phases[room?.phase] || ['读取中','processing'];
  if (!room || room.phase === 'local') return [label,tone,''];
  const {phase,received=0,giftReceived=0} = room;
  if (room.mode==='background' && phase==='login_required')
    return ['等待直播间登录','warning',room.detail || '请在打开的抖音窗口中登录，完成后重新检查。'];
  if (room.mode==='background' && phase==='login_ready')
    return ['直播间已登录','success',room.detail || '尚未监控直播间。点「开始后台监控」继续。'];
  if (room.mode==='background' && room.transport==='page-stream' && ['waiting','watching'].includes(phase)) {
    const counts=`已读新弹幕 ${received} 条 · 礼物 ${giftReceived} 条`;
    return [label,tone,[room.browser,received||giftReceived?counts:'等待官网消息通道的新互动 · '+counts].filter(Boolean).join(' · ')];
  }
  const inspectRows = ['Edge','Chrome'].includes(room.browser)
    && Number.isSafeInteger(room.domRows) && room.domRows >= 0;
  let listInfo = `当前可识别 ${room.domRows} 行`;
  if (room.domRows === 0 && typeof room.listHasText === 'boolean') {
    listInfo = room.listHasText ? '列表有内容，尚未识别消息行' : '列表暂无内容';
    if (room.mode === 'background' && !room.listHasText) {
      listInfo = Number.isSafeInteger(room.visibleLists) && room.visibleLists > 1
        ? `后台页的 ${room.visibleLists} 个弹幕区均未显示内容`
        : room.visibleLists === 1 ? '后台页的弹幕区尚未显示内容' : '后台页暂未显示弹幕内容';
    }
  }
  const readStats = inspectRows ? `${room.browser} · ${listInfo} · 已读新弹幕 ${received} 条` : '';
  if (['waiting','watching'].includes(phase)) {
    const visible = room.chatVisible ?? (phase === 'watching');
    if (phase === 'waiting' && !visible) return ['等待弹幕区','processing',room.detail || '正在等待直播间弹幕区。'];
    if (received === 0 && giftReceived === 0) {
      return ['等待首条互动','warning',readStats || '弹幕区已打开。可从观众端发一条新弹幕，核对这里是否收到。'];
    }
    const id = room.url?.split('/').filter(Boolean).at(-1);
    return [label,tone,[id && '房间 ' + id,readStats || '弹幕 ' + received + ' 条','礼物 ' + giftReceived + ' 条'].filter(Boolean).join(' · ')];
  }
  return [label,tone,room.detail || ''];
}
const replyPhases = {
  disabled: ['未开启','default'], idle: ['等待回答生成','default'], waiting: ['等待发送','processing'],
  sending: ['发送中','processing'], sent: ['已提交','success'], error: ['发送已停止','error'], unknown: ['结果未确认','warning']
};
function CommentReplies({live}) {
  const status=live.snapshot?.commentReplies, enabled=status?.enabled===true;
  const connected=['waiting','watching'].includes(live.snapshot?.room?.phase);
  const [label,tone]=replyPhases[status?.phase] || replyPhases[enabled?'idle':'disabled'];
  const count=n=>Number.isSafeInteger(n)&&n>=0?n:0;
  return <section className="resource-section" aria-labelledby="comment-replies-heading">
    <div className="resource-heading">
      <h3 id="comment-replies-heading">自动文字回复</h3>
      <Switch id="comment-replies" aria-labelledby="comment-replies-heading" checked={enabled}
        loading={live.busy==='comment-replies'} disabled={!live.online||!!live.busy||(!connected&&!enabled)}
        onChange={value=>void live.run('comment-replies',()=>api.commentReplies({enabled:value}))}/>
    </div>
    {connected&&<p className="quiet">回答生成后，以登录账号在当前直播间艾特观众并发送。仅本场开启。</p>}
    <div className="actions" role="status" aria-live="polite">
      <Badge status={tone} text={label}/>
      <span className="quiet">已提交 {count(status?.sent)} 条 · 待发 {count(status?.pending)} 条{count(status?.failed)>0?' · 失败 '+count(status.failed)+' 条':''}</span>
    </div>
    {status?.detail&&<p className={['error','unknown'].includes(status.phase)?'resource-error':'quiet'}>{status.detail}</p>}
  </section>;
}
export function Room({live,monitor}) {
  const {message} = App.useApp(), invalid = useValidation();
  const [address, setAddress] = useState(''), [memory, setMemory] = useState(null);
  const touched = useRef(false), field = useRef(null);
  const {snapshot, online, busy, source, setSource, run} = live, room = snapshot?.room;
  const occupied = roomOccupied(room?.phase);
  const checkingLogin = room?.mode==='background' && room.phase==='login_required';
  const readyToMonitor = room?.mode==='background' && room.phase==='login_ready';
  const loginAction = checkingLogin || readyToMonitor;
  const locked = !online || !!busy || occupied;
  const displayAddress = occupied && room.url ? room.url : address;
  useEffect(() => {
    if (occupied && room?.url) { touched.current=true; setAddress(room.url); }
  }, [occupied,room?.url]);
  useEffect(() => {
    if (!settingsView) return;
    let mounted = true;
    api.roomMemory().then(({url}) => {
      if (!mounted) return;
      setMemory(url || ''); if (!touched.current && url) setAddress(url);
    }).catch(error => { if (mounted && error.status !== 404) message.error('未能读取房间记录。'); });
    return () => {mounted = false;};
  }, [message]);
  function connect() {
    if (loginAction) {
      if (!online || busy || !room.url) return;
      if (checkingLogin) void run('check-login',()=>api.checkBackgroundLogin(room.url));
      else void run('connect',()=>api.connect(room.url,'background'));
      return;
    }
    if (locked) return;
    if (!address.trim()) {invalid('请输入抖音房间号或直播链接。',field);return;}
    void run('connect',()=>api.connect(address.trim(),source));
  }
  const disconnect = () => void run('disconnect',async()=>{
    await api.disconnect();message.success(checkingLogin?'已取消登录。':readyToMonitor?'已取消后台监控。':'已断开直播间。');
  });
  function remember(clear = false) {
    if (!clear && !displayAddress.trim()) {invalid('请输入抖音房间号或直播链接。',field);return;}
    void run('remember', async () => {
      const result = await api.roomMemory(clear ? '' : displayAddress.trim());
      setMemory(result.url || ''); message.success(clear ? '已清除房间记录。' : '已记住这个房间。');
    });
  }
  const [label,tone,detail] = roomStatus(online,room);
  const attached = online && room?.phase && room.phase !== 'local';
  return <Panel title="连接直播间" action={<Badge id="phase" status={tone} text={label}/>}>
    <SettingsForm noValidate onFinish={connect}>
      <Field label="弹幕来源" id="room-mode">
        <Radio.Group id="room-mode" name="room-mode" aria-label="弹幕来源" value={source} onChange={e=>setSource(e.target.value)}
          disabled={locked} optionType="button" buttonStyle="solid" options={[{value:'web',label:'网页监控'},{value:'background',label:'后台监控'}]}/>
      </Field>
      <Field label="直播间" id="url">
        <Input id="url" ref={field} value={displayAddress} disabled={locked} autoComplete="off" spellCheck={false}
          prefix={<Hash size={15}/>} placeholder="房间号或 https://live.douyin.com/…" onChange={e=>{touched.current=true; setAddress(e.target.value);}}/>
      </Field>
      <Field label="连接操作"><div className="actions">
        {(!occupied || loginAction) && <Button id="connect" type="primary" htmlType="submit" icon={<Link2/>} loading={busy==='connect'||busy==='check-login'} disabled={loginAction?(!online||!!busy||!room.url):locked}>
          {checkingLogin?'我已登录，重新检查':readyToMonitor?'开始后台监控':'连接直播间'}
        </Button>}
        {attached && <Button id="off" type={occupied&&!loginAction?'primary':'default'} disabled={!online||!!busy} loading={busy==='disconnect'} onClick={disconnect}>{checkingLogin?'取消登录':readyToMonitor?'取消':'断开连接'}</Button>}
        {memory !== null && <Button id="remember-room" icon={<Bookmark/>} disabled={!online||!!busy} onClick={()=>remember()}>记住这个房间</Button>}
      </div></Field>
    </SettingsForm>
    {memory && <div className="saved-room"><span>已记住房间 {memory.split('/').filter(Boolean).at(-1)}</span><Button id="forget-room" type="link" size="small"
      disabled={!online||!!busy} onClick={()=>remember(true)}>清除记录</Button></div>}
    {online && <p className="quiet room-detail" role="status">{detail || (source==='web'?'连接后打开直播间浏览器窗口。':'后台监控前会检查登录；需要登录时会打开抖音窗口。')}</p>}
    <CommentReplies live={live}/>
    <StageSettings visible={live.visible}/>
    {monitor}
  </Panel>;
}
