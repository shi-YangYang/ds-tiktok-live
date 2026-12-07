import React, {useCallback, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {App, ConfigProvider, Menu, theme} from 'antd';
import zhCN from 'antd/es/locale/zh_CN';
import {Cloud, FlaskConical, Layers, RadioTower, Sparkles, PanelsTopLeft, Settings2, Clapperboard, Link2, MessagesSquare, BookOpen} from 'lucide-react';
import {OfficialCli} from './components/douyin/OfficialCli';
import {Knowledge} from './components/douyin/Knowledge';
import {AiVideo} from './components/video/AiVideo';
import './vendor/harness/theme/base.css';
import './vendor/harness/theme/design-platform.css';
import './vendor/harness/theme/gradient-shadow-text.css';
import {AgentWorkspace} from './components/agent/AgentWorkspace';
import {useOfficialCli} from './services/official';
import {useVideoAgent,useStudioAgent} from './services/video';
import {settingsNavigation,pageGroup} from './services/navigation';
import {api} from './services/api';
import {settingsView} from './services/desktop';
import {useLiveSettings} from './services/session';
import {Room} from './components/live/Room';
import {Trial} from './components/live/Trial';
import {Autonomy} from './components/live/Autonomy';
import {ReplyModel} from './components/settings/ReplyModel';
import {Resources} from './components/settings/Resources';
import {Monitor, StageButton} from './components/live/Stage';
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
    Menu:{itemBg:'transparent',subMenuItemBg:'transparent',itemColor:'#b7ccd8',itemSelectedColor:'#a2f0db',itemSelectedBg:'#214356',itemHoverBg:'#19394b',itemHoverColor:'#e4faf3',popupBg:'#142c3e'},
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
  const readinessText=live.ready?'已准备':'准备中';
  const readinessStatus=live.ready?'success':'loading';
  const [visited,setVisited]=useState(['room']),[openGroups,setOpenGroups]=useState(['live']),[mobileGroups,setMobileGroups]=useState([]);
  const go=useCallback(key=>{
    setTab(key);setVisited(pages=>pages.includes(key)?pages:[...pages,key]);
    const group=pageGroup(key);if(group)setOpenGroups(groups=>groups.includes(group)?groups:[...groups,group]);
    setMobileGroups([]);
  },[]);
  const official=useOfficialCli(tab==='official'||tab==='resources');
  const video=useVideoAgent(tab==='video'||tab==='resources');
  const agent=useStudioAgent(tab==='agent');
  const compact=useMatch('(max-width: 575px)'),compactStudio=useMatch('(max-width: 940px)');
  const inHarness=tab==='agent',[modelConfig,setModelConfig]=useState(null);
  useEffect(()=>{
    if(!inHarness)return;
    let current=true;
    api.model().then(s=>{if(current)setModelConfig(s);}).catch(()=>{if(current)setModelConfig(null);});
    return ()=>{current=false;};
  },[inHarness]);
  const inlineMonitor=!settingsView&&compactStudio;
  const items=[
    {key:'room',label:'直播间',icon:<RadioTower/>,children:<Room live={live} monitor={inlineMonitor?<Monitor live={live}/>:null}/>},
    {key:'autonomy',label:'自主内容',icon:<Sparkles/>,children:<Autonomy live={live}/>},
    {key:'trial',label:'本机试播',icon:<FlaskConical/>,children:<Trial live={live} go={go}/>},
    {key:'model',label:'回复模型',icon:<Cloud/>,children:<ReplyModel live={live}/>},
    {key:'official',label:'自动化设置',icon:<PanelsTopLeft/>,children:<OfficialCli official={official} go={go} active={tab==='official'}/>},
    {key:'knowledge',label:'知识库',icon:<BookOpen/>,children:<Knowledge/>},
    {key:'video',label:'ai视频',icon:<Clapperboard/>,children:<AiVideo video={video} go={go}/>},
    {key:'agent',label:'智能体',icon:<MessagesSquare/>,children:<AgentWorkspace agent={agent} go={go} modelLabel={modelConfig?.model} modelConfig={modelConfig}/>},
    {key:'resources',label:'资源中心',icon:<Layers/>,
      children:<Resources live={live} official={official} video={video} go={go} active={tab==='resources'}/>}
  ];
  const icons=Object.fromEntries(items.map(item=>[item.key,item.icon]));
  const menuItems=settingsNavigation.map(item=>({...item,icon:item.key==='live'?<RadioTower/>:item.key==='settings'?<Settings2/>:item.key==='douyin'?<Link2/>:icons[item.key],
    children:item.children?.map(page=>({...page,icon:icons[page.key]}))}));
  useEffect(()=>{document.title=inHarness?'ds-live · DeepSeek Harness':'ds-live';},[inHarness]);
  return <div className={'shell '+(settingsView?'settings-view':'studio-view')+(inHarness?' harness-mode':'')}>
    <header className="mast">
      <div className="identity"><img src="/assets/feiyu-mark.png" alt="大肥鱼娘" width="48" height="48" draggable="false"/>
        <div className="brand">
          <h1>ds-live</h1>
          <button className="readiness-link" type="button" aria-label={readinessText+'，查看资源中心'} title="查看资源中心" onClick={()=>go('resources')}>
            <AnimatedBadge size="sm" id="readiness" role="status" aria-live="polite"
              aria-label={'直播准备状态：'+readinessText} status={readinessStatus}>{readinessText}</AnimatedBadge>
          </button>
        </div>
      </div>
      <div className="stage-slot"><StageButton visible={live.visible}/></div>
    </header>
    <main className={'workspace'+(!settingsView&&!compactStudio?' with-monitor':'')}>
      {!settingsView&&!compactStudio&&<Monitor live={live}/>}
      <div className="settings-layout">
        <nav className="settings-sidebar" aria-label="设置分类">
          <Menu id="settings-nav" className="settings-menu" mode={compact?'horizontal':'inline'} triggerSubMenuAction="click"
            selectedKeys={[tab]} openKeys={compact?mobileGroups:openGroups} onOpenChange={compact?setMobileGroups:setOpenGroups}
            inlineIndent={16} onClick={({key})=>go(key)} items={menuItems}/>
        </nav>
        <div className="settings-content">
          {items.filter(item=>visited.includes(item.key)).map(item=><section key={item.key} id={'settings-page-'+item.key}
            className="settings-page" hidden={tab!==item.key} aria-label={item.label}>{item.children}</section>)}
        </div>
      </div>
    </main>
  </div>;
}
createRoot(document.getElementById('studio-app')).render(
  <ConfigProvider locale={zhCN} theme={seaTheme} button={{autoInsertSpace:false}}>
    <App message={popupMessage}><Studio/></App>
  </ConfigProvider>
);
