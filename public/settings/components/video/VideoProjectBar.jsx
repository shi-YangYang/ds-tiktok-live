import React,{useRef,useState} from 'react';
import {App,Button,Input,Modal,Select,Space} from 'antd';
import {Plus,Pencil,Trash2} from 'lucide-react';
import {Field,useValidation} from '../shared/shared';
import {videoRequest} from '../../services/video';
export function VideoProjectBar({video,blocked}){
  const job=video.state?.job,{modal}=App.useApp(),[editing,setEditing]=useState(false),[title,setTitle]=useState(''),input=useRef(),warn=useValidation();
  const save=async()=>{if(!title.trim())return warn('请输入工程名称。',input);if(await video.run('rename',()=>videoRequest('projects/rename',{id:job.id,title})))setEditing(false);};
  return <><Field label="视频工程" id="video-project"><div className="video-project-toolbar"><Select id="video-project" aria-label="视频工程" value={job?.id} placeholder="新建视频工程" disabled={blocked} options={(video.state?.projects||[]).map(p=>({value:p.id,label:p.title}))} onChange={video.select}/><Space wrap>
    <Button icon={<Plus/>} disabled={blocked} onClick={()=>void video.create()}>新建</Button>
    <Button icon={<Pencil/>} disabled={!job||blocked} onClick={()=>{setTitle(job.title);setEditing(true);}}>重命名</Button>
    <Button danger icon={<Trash2/>} disabled={!job||blocked} onClick={()=>modal.confirm({title:'删除这个工程？',content:'工程中的素材、成片和对话将一起删除，无法撤销。',okText:'删除工程',okButtonProps:{danger:true},cancelText:'取消',onOk:async()=>{if(!await video.remove(job.id))throw Error('删除未完成');}})}>删除</Button>
  </Space></div></Field>
  <Modal title="重命名工程" open={editing} onCancel={()=>setEditing(false)} onOk={()=>void save()} okText="保存" cancelText="取消" confirmLoading={video.busy==='rename'} destroyOnHidden><Input ref={input} aria-label="工程名称" value={title} onChange={e=>setTitle(e.target.value)} onPressEnter={()=>void save()}/></Modal></>;
}
