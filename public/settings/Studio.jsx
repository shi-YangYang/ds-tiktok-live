import React, {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {App, ConfigProvider, Tabs, theme} from 'antd';
import zhCN from 'antd/es/locale/zh_CN';
import {Cloud, FlaskConical, Layers, RadioTower, Sparkles, PanelsTopLeft} from 'lucide-react';
import {OfficialCli} from './components/OfficialCli';
import {useOfficialCli} from './services/official';
import {settingsView} from './services/desktop';
import {useLiveSettings} from './services/session';
import {Room} from './components/Room';
import {Trial} from './components/Trial';
import {Autonomy} from './components/Autonomy';
import {ReplyModel} from './components/ReplyModel';
import {Resources} from './components/Resources';
import {Monitor, StageButton} from './components/Stage';
import {AnimatedBadge} from './vendor/beui/AnimatedBadge';

const seaTheme={
  algorithm:theme.darkAlgorithm,
  token:{
    colorPrimary:'#86e5d0',colorLink:'#96ebd6',colorText:'#f1f6f9',colorTextSecondary:'#b5c6d0',
    colorBgBase:'#0c2030',colorBgContainer:'#142c3e',colorBgElevated:'#203b4b',
    colorBorder:'#40596a',colorBorderSecondary:'#2a4558',colorError:'#ffaba8',colorWarning:'#f7cd90',
    fontFamily:'-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif',
    fontSize:14,borderRadius:8,controlHeight:38,wireframe:false
  },
  components:{
    Button:{primaryColor:'#092c31',colorPrimary:'#86e5d0',colorPrimaryHover:'#acf0e1',colorPrimaryActive:'#68ccb7',primaryShadow:'none'},
    Tabs:{itemSelectedColor:'#a2f0db',inkBarColor:'#86e5d0',itemColor:'#b7ccd8',itemHoverColor:'#e4faf3'},
    Message:{contentBg:'#203d4d',contentPadding:'10px 15px'}
  }
};
const popupMessage={maxCount:2,top:14,duration:3};
function useMatch(query){
  const [value,setValue]=useState(()=>window.matchMedia(query).matches);
  useEffect(()=>{
    const mq=window.matchMedia(query),listen=()=>setValue(mq.matches);
    listen();mq.addEventListener('change',listen);return ()=>mq.removeEventListener('change',listen);
  },[query]);
  return value;
}
function Studio(){
  const live=useLiveSettings(), [tab,setTab]=useState('room');
  const official=useOfficialCli(tab==='official'||tab==='resources');
  const compact=useMatch('(max-width: 575px)'),compactStudio=useMatch('(max-width: 940px)');
  const title=settingsView?'直播设置':'导播台',inlineMonitor=!settingsView&&compactStudio;
  const items=[
    {key:'room',label:'直播间',icon:<RadioTower/>,children:<Room live={live}/>},
    {key:'autonomy',label:'自主内容',icon:<Sparkles/>,children:<Autonomy live={live}/>},
    {key:'trial',label:'本机试播',icon:<FlaskConical/>,children:<Trial live={live} go={setTab}/>},
    {key:'model',label:'回复模型',icon:<Cloud/>,children:<ReplyModel live={live}/>},
    {key:'official',label:'抖音工具',icon:<PanelsTopLeft/>,children:<OfficialCli official={official} go={setTab} active={tab==='official'}/>},
    {key:'resources',label:'资源中心',icon:<Layers/>,forceRender:inlineMonitor,
      children:<Resources live={live} official={official} go={setTab} active={tab==='resources'} monitor={inlineMonitor?<Monitor live={live}/>:null}/>}
  ];
  useEffect(()=>{document.title='ds-live · '+title;},[title]);
  return <div className={'shell '+(settingsView?'settings-view':'studio-view')}>
    <header className="mast">
      <div className="identity"><img src="/assets/feiyu-mark.png" alt="大肥鱼娘" width="48" height="48" draggable="false"/>
        <div className="brand"><span>ds-live</span><h1>{title}</h1></div></div>
      <button className="readiness-link" type="button" aria-label={(live.ready?'已准备':'准备中')+'，查看资源中心'} title="查看资源中心" onClick={()=>setTab('resources')}>
        <AnimatedBadge size="sm" id="readiness" role="status" aria-live="polite"
        aria-label={'直播准备状态：'+(live.ready?'已准备':'准备中')} status={live.ready?'success':'loading'}>{live.ready?'已准备':'准备中'}</AnimatedBadge>
      </button>
      <div className="stage-slot"><StageButton visible={live.visible}/></div>
    </header>
    <main className={'workspace'+(!settingsView&&!compactStudio?' with-monitor':'')}>
      {!settingsView&&!compactStudio&&<Monitor live={live}/>}
      <Tabs id="settings-nav" className="desk-tabs" classNames={{body:'desk-pane-list',content:'desk-pane'}} aria-label="设置分类" activeKey={tab} onChange={setTab}
        tabPlacement={compact?'top':'start'} animated={false} items={items}/>
    </main>
  </div>;
}
createRoot(document.getElementById('studio-app')).render(
  <ConfigProvider locale={zhCN} theme={seaTheme} button={{autoInsertSpace:false}}>
    <App message={popupMessage}><Studio/></App>
  </ConfigProvider>
);
