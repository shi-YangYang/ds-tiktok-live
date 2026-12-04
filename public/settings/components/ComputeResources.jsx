import React from 'react';
import {Button,Progress,Radio,Spin,Tag} from 'antd';
import {Cpu,RefreshCw} from 'lucide-react';
import {api} from '../services/api';

const labels={unavailable:'不可用',checking:'正在检查',available:'未安装',downloading:'下载中',installing:'正在安装',
  verifying:'正在验证',downloaded:'已下载，等待声库',ready:'已就绪',error:'未完成'};
const active=new Set(['downloading','installing','verifying']);
export const cudaBusy=compute=>active.has(compute?.cuda?.phase);
const deviceName={cpu:'CPU',cuda:'NVIDIA GPU',mps:'Apple GPU（MPS）'};
const bytes=n=>n>=2**30?(n/2**30).toFixed(2)+' GiB':n>=2**20?(n/2**20).toFixed(1)+' MiB':n>=1024?Math.floor(n/1024)+' KiB':n+' B';

function NvidiaResource({compute,live}){
  const {phase,received=0,total,detail}=compute.cuda, downloading=phase==='downloading',finishing=['installing','verifying'].includes(phase);
  const disabled=!live.online||!!live.busy;
  const selected=compute.preference==='gpu',canPrepare=compute.gpuSelectable??compute.gpuAvailable;
  const known=Number.isFinite(total)&&total>0;
  return <section className="resource-section" aria-labelledby="cuda-heading">
    <div className="resource-heading"><h3 id="cuda-heading">NVIDIA 加速组件</h3>
      <Tag className="resource-status" color={phase==='ready'?'success':phase==='error'?'warning':'default'}>{labels[phase]||'待检查'}</Tag></div>
    {downloading&&<div className="resource-progress" data-testid="cuda-progress">
      {known?<Progress percent={Math.min(100,Math.floor(100*received/total))} size="small" aria-label="NVIDIA 下载进度"/>:
        <span className="resource-hint" role="status"><Spin size="small"/> 正在获取下载大小</span>}
      <span>已下载 {bytes(received)}{known?' / '+bytes(total):' · 总大小待确认'}</span>
    </div>}
    {finishing&&<div className="resource-hint"><Spin size="small"/> {phase==='verifying'?'正在验证显卡能否执行推理。':'下载完成，正在安装组件。'}</div>}
    {detail&&!finishing&&!downloading&&<p className={phase==='error'?'resource-error':'resource-hint'}>{detail}</p>}
    {phase==='available'&&<p className="resource-hint">{known?(received?'已下载 '+bytes(received)+' / '+bytes(total)+'。':'下载大小 '+bytes(total)+'。'):''}{selected?'确认准备后开始下载。':'选择 NVIDIA GPU 后下载，CPU 无需下载。'}</p>}
    <div className="actions resource-actions">
      {selected&&['available','error'].includes(phase)&&<Button id="prepare-gpu" icon={<RefreshCw/>} disabled={disabled||!canPrepare}
        loading={live.busy==='voice-device'} onClick={()=>void live.run('voice-device',()=>api.voiceDevice('gpu'))}>{phase==='error'?'重试准备显卡':received?'继续准备显卡':'准备显卡组件'}</Button>}
      {active.has(phase)&&<Button disabled={!live.online||!!live.busy} onClick={()=>void live.run('nvidia-cancel',()=>api.cancelNvidia())}>取消任务</Button>}
    </div>
  </section>;
}
export function ComputeResources({live}){
  const compute=live.snapshot?.voice?.compute;
  if(!compute)return null;
  const {platform,preference,actual,gpuAvailable,gpuSelectable,switching,detail}=compute;
  const win=platform==='win32',apple=platform==='darwin';
  return <>
    <section className="resource-section" aria-labelledby="device-heading">
      <div className="resource-heading"><h3 id="device-heading"><Cpu/>语音推理设备</h3>
        <span className="quiet" role="status">{actual?'当前：'+deviceName[actual]+(switching?' · 切换中':''):switching?'切换中':'尚未启动'}</span></div>
      <Radio.Group className="device-choice" aria-labelledby="device-heading" value={preference}
        disabled={!live.online||!!live.busy} optionType="button" buttonStyle="solid"
        onChange={e=>void live.run('voice-device',()=>api.voiceDevice(e.target.value))}
        options={[{label:'CPU',value:'cpu'},{label:win?'NVIDIA GPU':apple?'Apple GPU':'GPU',value:'gpu',disabled:!(gpuSelectable??gpuAvailable)||switching}]}/>
      {win&&<p className="resource-hint">声库不含 NVIDIA 组件；选择显卡后按需下载，完成后自动切换。</p>}
      {detail&&<p className="resource-hint">{detail}</p>}
      {preference==='gpu'&&actual==='cpu'&&gpuAvailable&&!switching&&
        <Button type="link" size="small" disabled={!live.online||!!live.busy} onClick={()=>void live.run('voice-device',()=>api.voiceDevice('gpu'))}>重试 GPU</Button>}
    </section>
    {win&&compute.cuda&&<NvidiaResource compute={compute} live={live}/>}
  </>;
}
