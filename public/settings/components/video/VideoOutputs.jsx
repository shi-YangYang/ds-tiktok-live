import React,{useEffect,useState} from 'react';
import {App,Button,Empty,Select,Space} from 'antd';
import {Download,Trash2} from 'lucide-react';
import {videoFile,videoRequest} from '../../services/video';
export function VideoOutputs({video,blocked}){
  const job=video.state?.job,{message,modal}=App.useApp(),[selected,setSelected]=useState(''),[url,setUrl]=useState(''),[loading,setLoading]=useState(false);
  const artifacts=job?.artifacts||[],key=a=>a.id||a.path,artifact=artifacts.find(a=>key(a)===selected)||artifacts.at(-1);
  useEffect(()=>{setSelected('');},[job?.id]);
  useEffect(()=>{let alive=true,objectURL;setUrl('');if(!artifact)return;setLoading(true);
    void videoFile(job.id,artifact.path).then(value=>{objectURL=value;if(alive)setUrl(value);else URL.revokeObjectURL(value);}).catch(e=>{if(alive)message.error(e.message);}).finally(()=>{if(alive)setLoading(false);});return ()=>{alive=false;if(objectURL)URL.revokeObjectURL(objectURL);};
  },[job?.id,artifact?.path,artifact?.id]);
  if(!artifact)return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有成片"/>;
  return <div className="video-output">
    <div className="video-output-toolbar"><Select aria-label="成片版本" value={key(artifact)} onChange={setSelected} options={artifacts.map((a,i)=>({value:key(a),label:'版本 '+(i+1)+' · '+a.duration.toFixed(1)+' 秒'})).reverse()}/><Space wrap>
      <Button href={url||undefined} download={artifact.path.split('/').pop()} disabled={!url} loading={loading} icon={<Download/>}>导出 MP4</Button>
      <Button danger icon={<Trash2/>} disabled={blocked} onClick={()=>modal.confirm({title:'删除这个成片版本？',content:'只删除选中版本，不删除素材和其他成片。',okText:'删除版本',cancelText:'取消',okButtonProps:{danger:true},onOk:async()=>{if(!await video.run('remove-output',()=>videoRequest('files/remove',{id:job.id,path:artifact.path,artifactId:artifact.id})))throw Error('删除未完成');setSelected('');}})}>删除版本</Button>
    </Space></div>
    {url&&<video key={url} src={url} controls preload="metadata"/>}<span className="video-output-meta">{artifact.width} × {artifact.height} · {artifact.duration.toFixed(1)} 秒 · {artifact.audio?'含音轨':'无声'}</span>
  </div>;
}
