import React,{useEffect} from 'react';
import {App,Button,Collapse,Progress,Tag,Typography} from 'antd';
import {AudioLines,Download,Folder,RefreshCw} from 'lucide-react';
import {api} from '../services/api';
import {desktopAction,nativeWindow,stageURL} from '../services/desktop';
import {Panel} from './shared';
import {ComputeResources,cudaBusy} from './ComputeResources';
import {OfficialCliResource} from './OfficialCli';

const labels={missing:'缺少',incomplete:'大小不符',unreadable:'不可读取',invalid:'不是文件'};
const formatBytes=n=>n>=1024**3?(n/1024**3).toFixed(2)+' GiB':n>=1024**2?(n/1024**2).toFixed(1)+' MiB':Math.ceil(n/1024)+' KiB';
function Status({text,tone='default'}){return <Tag className="resource-status" color={tone}>{text}</Tag>;}
function Row({label,children}){return <div className="resource-row"><dt>{label}</dt><dd>{children}</dd></div>;}
function Detail({items}){
  if(!items.length)return null;
  return <Collapse ghost size="small" className="resource-detail" items={[{key:'problems',label:'查看 '+items.length+' 项文件与组件问题',children:
    <ul className="issue-list">{items.map(p=><li key={p.path}><span>{p.text}</span>{p.label&&<b>{p.label}</b>}<code>{p.path}</code></li>)}</ul>
  }]}/>;
}
function VoiceResource({live}){
  const {inventory,inventoryError,online,busy,run,snapshot}=live, p=inventory?.voicePack, setup=snapshot?.setup||{}, voice=snapshot?.voice||{};
  const installing=setup.phase==='installing',loading=!installing&&(setup.phase==='loading'||voice.phase==='loading');
  const installed=inventory?.voiceInstalled, failed=setup.phase==='failed'||voice.phase==='error';
  const state=!online?'未连接':installing?'正在下载':loading?'正在加载':failed?(setup.retry==='install'?'下载失败':'加载失败'):!p?(inventoryError?'检查失败':'待检查'):installed===false?'待补齐':voice.phase==='ready'?'已就绪':'待加载';
  const items=p?[
    ...p.parts.filter(x=>!x.ok).map(x=>({path:x.file,text:'未就绪',label:x.label})),
    ...p.issues.map(x=>({path:'feiyu-gentle/'+x.file,text:labels[x.status]||'需检查'}))
  ]:[];
  const mode=inventory?.installMode;
  const canInstall=['source','managed'].includes(mode)||(mode==='desktop'&&nativeWindow);
  const needInstall=!!p && (installed===false||failed);
  const canLoad=installed && !installing && !loading && (failed||voice.phase!=='ready');
  const alive=online&&!installing&&!loading;
  const repairingActiveEnv=cudaBusy(voice.compute)&&p?.parts.some(x=>x.key==='environment'&&x.ok);
  const download=()=>{
    if(mode==='desktop')desktopAction('install');
    else void run('voice-install',()=>api.installVoice());
  };
  return <section className="voice-resource" aria-labelledby="voice-heading">
    <div className="resource-heading"><h3 id="voice-heading"><AudioLines/>温柔声库</h3>
      <Status text={state} tone={state==='已就绪'?'success':failed||installed===false?'warning':'default'}/></div>
    {p&&<div className="file-count">模型文件 <strong>{p.present} / {p.total}</strong> 就位
      {p.parts.some(x=>!x.ok)&&<span> · {p.parts.filter(x=>!x.ok).length} 项运行组件未就绪</span>}</div>}
    {installing&&p&&<div className="resource-progress">
      <Progress percent={p.bytes?Math.min(100,Math.floor(100*p.received/p.bytes)):0} showInfo={false} size="small" aria-label="模型文件下载进度"/>
      <span>模型文件 {formatBytes(p.received)} / {formatBytes(p.bytes)} · 运行组件另行安装</span>
    </div>}
    {loading&&<p className="resource-hint">文件已就位，正在启动播音引擎。</p>}
    {failed && !installing && !loading && <p className="resource-error" role="status">{[setup.error,voice.problem].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' ')||'声库未就绪。'}</p>}
    {!p&&<p className="resource-hint">{!online?'连接本机服务后可检查文件。':inventoryError?'资源清单读取失败，请点「重新检查」。':'正在获取文件清单。'}</p>}
    <div className="actions resource-actions">
      {canLoad&&<Button id="reload-voice" type="primary" icon={<RefreshCw/>} disabled={!alive||!!busy} loading={busy==='voice-load'}
        onClick={()=>void run('voice-load',()=>api.retryLoad())}>{failed?'重新加载':'加载声库'}</Button>}
      {(installing||needInstall||installed)&&!loading&&canInstall&&<Button id="prepare-assets" type={installed?'default':'primary'} icon={<Download/>}
        disabled={!alive||!!busy||repairingActiveEnv} loading={installing||busy==='voice-install'} onClick={download}>
        {installing?'下载中':installed?'校验并修复':p?.present?'补齐声库文件':'下载温柔声库'}</Button>}
      {mode==='desktop'&&nativeWindow&&installing&&<Button onClick={()=>desktopAction('cancelDownload')}>取消下载</Button>}
      {mode==='managed'&&installing&&<Button onClick={()=>void run('voice-cancel',()=>api.cancelVoice())}>取消下载</Button>}
      {mode==='desktop'&&nativeWindow&&inventory?.logs?.install&&setup.installLog!==false&&<Button type="link" onClick={()=>desktopAction('installLog')}>查看安装日志</Button>}
    </div>
    {needInstall&&!canInstall&&mode&&<p className="resource-hint">{mode==='desktop'?'请在桌面的「直播设置 → 资源中心」下载声库。':'请使用源码安装命令 npm run setup:voice 补齐声库。'}</p>}
    <Detail items={items}/>
  </section>;
}
export function Resources({live,monitor,active,go,official}){
  const {inventory,inventoryBusy,refresh,online,snapshot,visible}=live;
  const {message}=App.useApp();
  const installing=snapshot?.setup?.phase==='installing';
  useEffect(()=>{
    if(!active||!online)return;
    void refresh();
    if(installing){const t=setInterval(()=>void refresh(true),2200);return ()=>clearInterval(t);}
  },[active,online,installing,refresh]);
  const brain=snapshot?.brain;
  const model=!online?'未连接':!brain?'待检查':brain.provider==='development-preview'?'本机试播':({
    ready:'已连接',unconfigured:'未配置',configured:'待测试',error:'连接失败'
  }[brain.phase]||'待检查');
  return <Panel title="资源中心" action={<Button id="resources-refresh" size="small" disabled={!online} icon={<RefreshCw/>}
    loading={inventoryBusy||live.busy==='resource-check'} onClick={()=>void live.run('resource-check',()=>Promise.all([refresh(),api.checkDevice()]))}>重新检查</Button>}>
    <VoiceResource live={live}/>
    <ComputeResources live={live}/>
    <OfficialCliResource official={official} go={go}/>
    <section className="resource-section" aria-labelledby="other-resources"><h3 id="other-resources">其他资源</h3>
      <dl className="resource-list">
        <Row label="云端回复模型"><span>{model}</span><Button type="link" size="small" onClick={()=>go('model')}>配置模型</Button></Row>
        <Row label="工位角色"><span data-res="actor">{!inventory?'待检查':inventory.actor?'已就绪':'缺少角色文件，请修复安装或恢复源码素材'}</span></Row>
        <Row label="直播间浏览器"><span data-res="browser">{!inventory?'待检查':inventory.browser?'已找到':'未找到 Edge 或 Chrome'}</span></Row>
      </dl>
    </section>
    {inventory?.runtime&&<div className="resource-location"><h3><Folder/>数据目录</h3>
      <Typography.Text code id="data-dir" copyable={{text:inventory.runtime,tooltips:['复制目录','已复制'],onCopy:()=>message.success('已复制数据目录。')}}>{inventory.runtime}</Typography.Text>
      {snapshot?.setup?.phase==='failed'&&snapshot.setup.retry==='load'&&inventory.logs?.load&&<span className="resource-hint">加载日志：gentle-worker.log</span>}
      {snapshot?.setup?.phase==='failed'&&snapshot.setup.retry==='install'&&inventory.logs?.install&&snapshot.setup.installLog!==false&&!(inventory.installMode==='desktop'&&nativeWindow)&&<span className="resource-hint">安装日志：voice-install.log</span>}
    </div>}
    {nativeWindow&&visible&&<section className="resource-section"><h3>舞台尺寸</h3><div className="actions">
      <Button size="small" id="fit-stage" onClick={()=>desktopAction('fit')}>适应屏幕</Button>
      <Button size="small" id="hd-stage" onClick={()=>desktopAction('hd')}>1080 × 1920</Button>
    </div></section>}
    {!nativeWindow&&<section className="resource-section"><h3>有声舞台地址</h3><code id="capture-target">{stageURL}</code></section>}
    {monitor}
  </Panel>;
}
