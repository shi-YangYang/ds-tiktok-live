import React,{useEffect,useRef,useState} from 'react';
import {Alert,App,Button,Collapse,Input,List,Progress,Select,Space,Tag,Upload} from 'antd';
import {Download,Plus,Play,Square,Upload as UploadIcon} from 'lucide-react';
import {Field,Panel,SettingsForm,useValidation} from './shared';
import {ResourceSection} from './ResourceSection';
import {videoRequest,videoFile,uploadVideo} from '../services/video';
const labels={draft:'待开始',starting:'正在启动',running:'制作中',cancelling:'正在停止',cancelled:'已取消',failed:'失败',interrupted:'已中断',needs_input:'待补充',completed:'已完成'};
export function VideoResource({video}){
  const resource=video.state?.resource,installing=['downloading','installing'].includes(resource?.phase),ready=resource?.phase==='ready';
  return <ResourceSection id="video-resource-heading" title="DSH 视频 Agent" status={<Tag color={ready?'success':'default'}>{ready?'已就绪':installing?'安装中':resource?.phase==='error'?'安装失败':'未安装'}</Tag>}
    actions={<Button loading={installing||video.busy==='install'} disabled={!resource?.supported||!!video.state?.active||!!video.busy} icon={<Download/>} onClick={()=>void video.run('install',()=>videoRequest('install',{}))}>{ready?'修复运行环境':'安装运行环境'}</Button>}>
    {installing&&<><div className="video-resource-progress"><span>{resource.stage}</span><Button size="small" onClick={()=>void video.run('install-cancel',()=>videoRequest('install/cancel',{}))}>取消安装</Button></div>{resource.phase==='downloading'&&resource.total>0?<Progress percent={Math.floor(resource.received/resource.total*100)} size="small"/>:<Tag color="processing">正在安装组件</Tag>}</>}
    {resource?.error&&<p className="resource-error">{resource.error}</p>}
    {!!video.state?.skills?.length&&<Collapse ghost size="small" items={[{key:'skills',label:'已安装 Skill · '+video.state.skills.length,children:<List size="small" dataSource={video.state.skills} renderItem={skill=><List.Item actions={[<Button key="remove" type="link" size="small" disabled={!!video.state?.active||!!video.busy} onClick={()=>void video.run('remove-skill',()=>videoRequest('skills/remove',{name:skill.name}))}>移除</Button>]}><span>{skill.name}<small className="video-skill-origin">{skill.repository} · {skill.commit.slice(0,8)}</small></span></List.Item>}/>}]}/>}
  </ResourceSection>;
}
function VideoOutput({job,artifact}){
  const [url,setUrl]=useState('');const {message}=App.useApp();
  useEffect(()=>{let alive=true,objectURL;void videoFile(job.id,artifact.path).then(value=>{objectURL=value;if(alive)setUrl(value);else URL.revokeObjectURL(value);}).catch(e=>{if(alive)message.error(e.message);});return ()=>{alive=false;if(objectURL)URL.revokeObjectURL(objectURL);};},[job.id,artifact.path]);
  return <div className="video-output">{url&&<video src={url} controls preload="metadata"/>}<div><span>{artifact.width} × {artifact.height} · {artifact.duration.toFixed(1)} 秒</span>{url&&<Button href={url} download={artifact.path.split('/').pop()} icon={<Download/>}>导出 MP4</Button>}</div></div>;
}
export function AiVideo({video,go}){
  const {state,busy,error,run}=video,job=state?.job,running=!!state?.active,[prompt,setPrompt]=useState(''),[uploading,setUploading]=useState(0);const input=useRef(),warn=useValidation();
  useEffect(()=>setPrompt(job?.prompt||''),[job?.id]);
  const ready=state?.resource?.phase==='ready';
  const start=()=>{if(!prompt.trim())return warn('请输入视频制作要求。',input);void run('start',async()=>{const selected=job||await videoRequest('create',{});const started=await videoRequest('start',{id:selected.id,prompt});video.select(selected.id);return started;});};
  return <Panel title="ai视频" action={<Tag color={job?.phase==='completed'?'success':running?'processing':'default'}>{job?labels[job.phase]||job.phase:'DSH Agent'}</Tag>}>
    {error&&<Alert type="error" showIcon title={error}/>}
    {!ready&&<Alert type="info" showIcon title="先准备 DSH 运行环境" action={<Button size="small" onClick={()=>go('resources')}>前往资源中心</Button>}/>}
    <SettingsForm component="div">
      <Field label="视频工程" id="video-project"><div className="actions"><Select id="video-project" aria-label="视频工程" value={job?.id} style={{minWidth:180,flex:1}} placeholder="新建视频工程" disabled={running||!!busy||uploading>0} options={(state?.projects||[]).map(p=>({value:p.id,label:p.title}))} onChange={video.select}/><Button icon={<Plus/>} disabled={running||!!busy||uploading>0} onClick={()=>void video.create()}>新建</Button></div></Field>
      <Field label="制作要求" id="video-prompt" hint="描述画面、时长和风格；Agent 会按需获取 Skill 的指令和素材，编写 HTML 动画。"><Input.TextArea id="video-prompt" ref={input} value={prompt} disabled={running} onChange={e=>setPrompt(e.target.value)} rows={5} maxLength={8000} placeholder="用上传的图片和音乐，做一段 15 秒海底动画……"/></Field>
      <Field label="参考素材"><Upload key={job?.id||'none'} multiple disabled={!job||running||!!busy} accept=".png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.txt,.md,.json" showUploadList={{showRemoveIcon:false}}
        customRequest={options=>{setUploading(n=>n+1);return uploadVideo(job.id,options.file,{...options,onSuccess:data=>{setUploading(n=>Math.max(0,n-1));options.onSuccess(data);},onError:e=>{setUploading(n=>Math.max(0,n-1));options.onError(e);}});}}><Button icon={<UploadIcon/>} disabled={!job||running}>添加素材</Button></Upload></Field>
      {!!state?.files?.filter(f=>f.path.startsWith('assets/')).length&&<Field label="工程素材"><ul className="video-assets">{state.files.filter(f=>f.path.startsWith('assets/')).map(f=><li key={f.path}>{f.path.slice(7)} <small>{Math.ceil(f.bytes/1024)} KiB</small></li>)}</ul></Field>}
      <Field label="开始制作"><Space wrap><Button type="primary" icon={<Play/>} disabled={!ready||running||uploading>0||!!busy} loading={busy==='start'} onClick={start}>{job?.artifacts?.length?'继续修改':'生成视频'}</Button>{running&&<Button icon={<Square/>} loading={busy==='cancel'} onClick={()=>void run('cancel',()=>videoRequest('cancel',{}))}>停止任务</Button>}<Button type="link" onClick={()=>go('model')}>配置模型</Button></Space></Field>
    </SettingsForm>
    {job?.error&&<Alert type={job.phase==='needs_input'?'warning':'error'} showIcon title={job.error}/>}
    {job?.progress&&<div className="video-progress"><span>{job.progress.stage}</span>{job.progress.total>0?<Progress percent={Math.floor(job.progress.current/job.progress.total*100)} size="small"/>:<Tag color="processing">正在处理</Tag>}</div>}
    {!!job?.events?.length&&<Collapse ghost defaultActiveKey={['events']} items={[{key:'events',label:'执行记录 · 模型请求 '+job.requests,children:<ol className="video-events">{job.events.slice(-12).map((e,i)=><li key={i}><time>{new Date(e.at).toLocaleTimeString('zh-CN',{hour12:false})}</time>{e.label}</li>)}</ol>}]}/>}
    {job?.answer&&<div className="video-answer">{job.answer}</div>}
    {job?.artifacts?.slice(-1).map(artifact=><VideoOutput key={artifact.path} job={job} artifact={artifact}/>)}
  </Panel>;
}
