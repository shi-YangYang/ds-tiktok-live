import React, {useEffect, useRef, useState} from 'react';
import {App, Button} from 'antd';
import {ExternalLink, Monitor as MonitorIcon, Square, VolumeX} from 'lucide-react';
import {nativeWindow, stageURL, desktopAction} from '../../services/desktop';

export function StageButton({visible}) {
  const {message}=App.useApp(), [pending,setPending]=useState(false), timers=useRef([]);
  function clear(){timers.current.forEach(clearTimeout);timers.current=[];}
  useEffect(()=>{
    const updated=()=>{clear();setPending(false);};
    window.addEventListener('fish-stage-visibility',updated);
    return ()=>{clear();window.removeEventListener('fish-stage-visibility',updated);};
  },[]);
  if(!nativeWindow)return <Button type="primary" id="browser-stage" icon={<ExternalLink/>} href="/stage" target="_blank" rel="noopener noreferrer">打开有声舞台</Button>;
  function toggle(){
    if(pending||visible===null)return;
    setPending(true);clear();
    timers.current=[setTimeout(()=>desktopAction('state'),3000),setTimeout(()=>{
      setPending(false);message.warning('未收到舞台状态，请重试。');
    },7000)];
    desktopAction(visible?'close':'show');
  }
  return <Button id="stage-toggle" type="primary" loading={pending} disabled={visible===null}
    data-visible={String(visible===true)} icon={visible?<Square/>:<MonitorIcon/>} onClick={toggle}>{visible?'关闭大肥鱼':'显示大肥鱼'}</Button>;
}
export function Monitor({live}) {
  const {online,snapshot}=live;
  const program=(snapshot?.working||snapshot?.turn)?.kind==='program';
  const text=!online?'等待连接':program?(snapshot?.working?'正在准备话题':'正在聊一聊'):snapshot?.gift?.active?'正在答谢礼物':snapshot?.turn?'正在回复弹幕':snapshot?.working?'正在读弹幕':snapshot?.shift?.mode==='break'?'偷偷摸鱼中':'专心敲代码';
  return <section className="monitor" aria-label="舞台静音监看">
    <div className="monitor-label"><span><MonitorIcon/>舞台监看</span><span className="quiet"><VolumeX/>静音</span></div>
    <div className="monitor-frame"><iframe src="/stage?monitor=1" title="大肥鱼舞台静音预览"/></div>
    <div className="monitor-meta"><strong>{text}</strong><span>待播 {snapshot?.pending??'—'} 条</span></div>
    <code>{stageURL}</code>
  </section>;
}

export function StageSettings({visible}) {
  if(nativeWindow&&!visible)return null;
  return <section className="resource-section" aria-labelledby="stage-settings-heading">
    <div className="resource-heading"><h3 id="stage-settings-heading">{nativeWindow?'舞台尺寸':'有声舞台地址'}</h3>
      {nativeWindow&&<div className="actions">
        <Button size="small" id="fit-stage" onClick={()=>desktopAction('fit')}>适应屏幕</Button>
        <Button size="small" id="hd-stage" onClick={()=>desktopAction('hd')}>1080 × 1920</Button>
      </div>}
    </div>
    {!nativeWindow&&<code id="capture-target">{stageURL}</code>}
  </section>;
}
