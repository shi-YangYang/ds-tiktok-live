import React,{useEffect,useState} from 'react';
import {App,Button,Empty,List,Modal,Space,Spin,Upload} from 'antd';
import {Download,Eye,RefreshCw,Trash2,Upload as UploadIcon} from 'lucide-react';
import {videoBlob,videoRequest} from '../../services/video';
const extension=path=>'.'+path.split('.').at(-1).toLowerCase();
const filename=path=>path.split('/').at(-1).replace(/^[0-9a-f]{8}-/,'');
function AssetPreview({job,file,onClose}){
  const [value,setValue]=useState(null),[error,setError]=useState('');
  useEffect(()=>{let alive=true,url;setValue(null);setError('');if(!file)return;
    void videoBlob(job.id,file.path).then(async blob=>{url=URL.createObjectURL(blob);const text=['.txt','.md','.json','.lrc','.srt','.vtt'].includes(extension(file.path))?await blob.text():null;if(alive)setValue({url,text});else URL.revokeObjectURL(url);}).catch(e=>{if(alive)setError(e.message);});return ()=>{alive=false;if(url)URL.revokeObjectURL(url);};
  },[job.id,file?.path,file?.modifiedAt]);
  const ext=file&&extension(file.path);
  return <Modal title={file?filename(file.path):'素材预览'} open={!!file} onCancel={onClose} footer={<Space><Button onClick={onClose}>关闭</Button>{file&&value&&<Button href={value.url} download={filename(file.path)} icon={<Download/>}>下载素材</Button>}</Space>} width={720} destroyOnHidden>
    <div className="video-asset-preview">{!file?null:error?<p role="alert">{error}</p>:!value?<Spin/>:value.text!==null?<pre>{value.text}</pre>:['.mp3','.wav','.m4a'].includes(ext)?<audio controls src={value.url}/>:<img src={value.url} alt={filename(file.path)}/>}</div>
  </Modal>;
}
export function VideoAssets({video,blocked}){
  const {state}=video,job=state?.job,{modal}=App.useApp(),[preview,setPreview]=useState(''),[transfers,setTransfers]=useState([]),assets=(state?.files||[]).filter(f=>f.path.startsWith('assets/'));
  useEffect(()=>{setPreview('');setTransfers([]);},[job?.id]);
  return <div className="video-assets-manager">
    <Upload multiple disabled={!job||!!state?.active||!!video.busy} accept=".png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.txt,.md,.json,.lrc,.srt,.vtt" fileList={transfers} onChange={({fileList})=>setTransfers(fileList.filter(f=>f.status!=='done'))} customRequest={options=>video.transfer(job.id,options.file,options)}><Button icon={<UploadIcon/>} disabled={!job||!!state?.active||!!video.busy}>添加素材</Button></Upload>
    <List locale={{emptyText:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={job?'还没有素材':'先新建一个视频工程'}/>}} dataSource={assets} renderItem={file=><List.Item key={file.path} actions={[
      <Button key="preview" size="small" icon={<Eye/>} onClick={()=>setPreview(file.path)}>预览</Button>,
      <Upload key="replace" disabled={blocked} accept={extension(file.path)} showUploadList={false} customRequest={options=>video.transfer(job.id,options.file,options,file.path)}><Button size="small" icon={<RefreshCw/>} disabled={blocked}>替换</Button></Upload>,
      <Button key="delete" danger size="small" icon={<Trash2/>} disabled={blocked} onClick={()=>modal.confirm({title:'删除这个素材？',content:'已有 MP4 不受影响；引用它的动画可能需要补充素材后才能重新渲染。',okText:'删除素材',cancelText:'取消',okButtonProps:{danger:true},onOk:async()=>{if(!await video.run('remove-file',()=>videoRequest('files/remove',{id:job.id,path:file.path})))throw Error('删除未完成');setPreview('');}})}>删除</Button>
    ]}><List.Item.Meta title={filename(file.path)} description={Math.ceil(file.bytes/1024)+' KiB'}/></List.Item>}/>
    {job&&<AssetPreview job={job} file={assets.find(f=>f.path===preview)} onClose={()=>setPreview('')}/>}
  </div>;
}
