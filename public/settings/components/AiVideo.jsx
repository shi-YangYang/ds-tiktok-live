import React,{useEffect,useState} from 'react';
import {Alert,Button,Collapse,List,Progress,Tabs,Tag} from 'antd';
import {Download} from 'lucide-react';
import {Panel,SettingsForm} from './shared';
import {ResourceSection} from './ResourceSection';
import {videoRequest} from '../services/video';
import {VideoProjectBar} from './VideoProjectBar';
import {VideoAssets} from './VideoAssets';
import {VideoOutputs} from './VideoOutputs';
import {VideoChat} from './VideoChat';
const labels={draft:'待开始',starting:'正在启动',running:'制作中',cancelling:'正在停止',cancelled:'已停止',failed:'失败',interrupted:'已中断',needs_input:'待补充',completed:'已完成',replied:'已回复'};
export function VideoResource({video}){
  const resource=video.state?.resource,installing=['downloading','installing'].includes(resource?.phase),ready=resource?.phase==='ready';
  return <ResourceSection id="video-resource-heading" title="DSH 运行环境" status={<Tag color={ready?'success':'default'}>{ready?'已就绪':installing?'安装中':resource?.phase==='error'?'安装失败':'未安装'}</Tag>}
    actions={<Button loading={installing||video.busy==='install'} disabled={!resource?.supported||video.state?.runtimeInUse||!!video.state?.active||!!video.busy} icon={<Download/>} onClick={()=>void video.run('install',()=>videoRequest('install',{}))}>{ready?'修复运行环境':'安装运行环境'}</Button>}>
    {installing&&<><div className="video-resource-progress"><span>{resource.stage}</span><Button size="small" onClick={()=>void video.run('install-cancel',()=>videoRequest('install/cancel',{}))}>取消安装</Button></div>{resource.phase==='downloading'&&resource.total>0?<Progress percent={Math.floor(resource.received/resource.total*100)} size="small"/>:<Tag color="processing">正在安装组件</Tag>}</>}
    {resource?.error&&<p className="resource-error">{resource.error}</p>}
    {!!video.state?.skills?.length&&<Collapse ghost size="small" items={[{key:'skills',label:'已安装 Skill · '+video.state.skills.length,children:<List size="small" dataSource={video.state.skills} renderItem={skill=><List.Item actions={skill.bundled?[<Tag key="builtin">内置</Tag>]:[<Button key="remove" type="link" size="small" disabled={!!video.state?.active||!!video.busy} onClick={()=>void video.run('remove-skill',()=>videoRequest('skills/remove',{name:skill.name}))}>移除</Button>]}><span>{skill.name}<small className="video-skill-origin">{skill.bundled?skill.repository:skill.repository+' · '+skill.commit.slice(0,8)}</small></span></List.Item>}/>}]}/>}
  </ResourceSection>;
}
export function AiVideo({video,go}){
  const {state,busy,error,uploading}=video,job=state?.job,running=!!state?.active,[tab,setTab]=useState('chat');
  useEffect(()=>setTab('chat'),[job?.id]);
  const ready=state?.resource?.phase==='ready',blocked=running||!!busy||uploading>0,assets=(state?.files||[]).filter(f=>f.path.startsWith('assets/'));
  return <Panel title="ai视频" action={<Tag color={job?.phase==='completed'?'success':running?'processing':'default'}>{job?labels[job.phase]||job.phase:'DSH Agent'}</Tag>}>
    {error&&<Alert type="error" showIcon title={error}/>}
    {!ready&&<Alert type="info" showIcon title="先准备 DSH 运行环境" action={<Button size="small" onClick={()=>go('resources')}>前往资源中心</Button>}/>}
    <SettingsForm component="div"><VideoProjectBar video={video} blocked={blocked}/></SettingsForm>
    <Tabs activeKey={tab} onChange={setTab} items={[
      {key:'chat',label:'制作任务',children:<VideoChat video={video} onOutputs={()=>setTab('outputs')} go={go}/>},
      {key:'assets',label:'素材 · '+assets.length,children:<VideoAssets video={video} blocked={blocked}/>},
      {key:'outputs',label:'成片 · '+(job?.artifacts?.length||0),children:<VideoOutputs video={video} blocked={blocked}/>}
    ]}/>
  </Panel>;
}
