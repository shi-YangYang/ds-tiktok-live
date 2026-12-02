import React from 'react';
import {Button, Collapse} from 'antd';
import {Download, Folder, RefreshCw} from 'lucide-react';
import {api} from '../services/api';
import {desktopAction, nativeWindow, stageURL} from '../services/desktop';
import {Panel} from './shared';

function Row({label,children}) {return <div className="resource-row"><dt>{label}</dt><dd>{children}</dd></div>;}
export function Resources({live, monitor}) {
  const {inventory, inventoryBusy, refresh, online, busy, source, snapshot, visible,run}=live;
  const setup=snapshot?.setup||{}, installing=setup.phase==='installing', loading=setup.phase==='loading';
  const installable=nativeWindow&&!installing&&!loading&&(setup.phase==='failed'||inventory?.voiceInstalled===false);
  const installed=(key,yes,no)=>typeof inventory?.[key]==='boolean' ? inventory[key]?yes:no : '—';
  return <Panel title={monitor?'舞台监看':'舞台与资源'} action={<Button id="resources-refresh" size="small" disabled={!online} icon={<RefreshCw/>}
    loading={inventoryBusy} onClick={refresh}>重新检查</Button>}>
    {monitor}
    <dl className="resource-list">
      <Row label={nativeWindow?'直播采集窗口':'有声舞台地址'}><span id="capture-target">{nativeWindow?'【大肥鱼】':stageURL}</span></Row>
      {nativeWindow && visible && <Row label="舞台尺寸"><div className="actions">
        <Button size="small" id="fit-stage" onClick={()=>desktopAction('fit')}>适应屏幕</Button>
        <Button size="small" id="hd-stage" onClick={()=>desktopAction('hd')}>1080 × 1920</Button>
      </div></Row>}
      <Row label="工位角色"><span data-res="actor">{installed('actor','已安装','缺少角色')}</span></Row>
      <Row label="大肥鱼 · 温柔版"><span data-res="voiceInstalled">{installing?'正在下载…':loading?'正在加载…':installed('voiceInstalled','已安装','未安装')}</span></Row>
      {source==='web'&&<Row label="网页读取浏览器"><span data-res="browser">{installed('browser','已找到','未找到')}</span></Row>}
    </dl>
    {installable && <Button id="prepare-assets" disabled={!online||!!busy} icon={<Download/>} onClick={()=>{
      if(setup.retry==='load')void run('voice-load',()=>api.retryLoad());else desktopAction('install');
    }}>{setup.retry==='load'?'重新加载声库':'下载温柔声库'}</Button>}
    {setup.phase==='failed'&&<p className="quiet" role="status">{setup.error}</p>}
    {inventory?.runtime && <Collapse className="data-location" size="small" ghost items={[{
      key:'data',label:<span className="with-icon"><Folder/>数据目录</span>,children:<code id="data-dir">{inventory.runtime}</code>
    }]}/>}
  </Panel>;
}
