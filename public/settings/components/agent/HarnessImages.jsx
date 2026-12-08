import React,{useEffect,useRef,useState} from 'react';
import {Button,Modal} from 'antd';
import {ImageOff,X} from 'lucide-react';
import {readMessageImage} from '../../services/harness-images';

// Off-screen conversation history can contain hundreds of images. Do not fetch
// or decode them all when reopening a session. Never put credentials in image URLs.
function ImageTile({sessionId,item,remove}){
  const anchor=useRef(null),[visible,setVisible]=useState(false),[src,setSrc]=useState(''),[failed,setFailed]=useState(false),[large,setLarge]=useState(false);
  const local=!!item.file;
  useEffect(()=>{
    if(local||visible)return;
    if(!window.IntersectionObserver){setVisible(true);return;}
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'200px'});
    observer.observe(anchor.current);return ()=>observer.disconnect();
  },[visible,local]);
  useEffect(()=>{
    if(!local&&!visible)return;
    let objectUrl;const controller=new AbortController();
    const show=blob=>{if(!controller.signal.aborted){objectUrl=URL.createObjectURL(blob);setSrc(objectUrl);setFailed(false);}};
    if(local)show(item.file);else readMessageImage(sessionId,item.id,controller.signal).then(show).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[local,visible,item.id,item.file,sessionId]);
  return <div ref={anchor} className="hc-image-tile" data-draft-image={local?'':undefined} data-message-image={local?undefined:''}>
    <button type="button" className="hc-image-open" disabled={!src||failed} title={item.name} aria-label={'预览 '+item.name} onClick={()=>setLarge(true)}>
      {failed?<ImageOff size={20} aria-label="无法显示图片"/>:src?<img alt={item.name} src={src} onError={()=>setFailed(true)}/>:null}
    </button>
    {remove&&<Button className="hc-image-remove" type="primary" size="small" shape="circle" title="移除图片" aria-label={'移除 '+item.name} icon={<X size={12}/>} onClick={remove}/>}
    {large&&<Modal open title={item.name} getContainer={()=>anchor.current?.closest('.harness-shell')||document.body}
      onCancel={()=>setLarge(false)} footer={null} width="min(760px,94vw)"><img className="hc-image-full" src={src} alt={item.name}/></Modal>}
  </div>;
}
export function HarnessImages({sessionId,items,onRemove}){
  if(!items?.length)return null;
  return <div className="hc-images" aria-label={onRemove?'待发送图片':'消息图片'}>{items.map(item=><ImageTile key={item.localId||item.id}
    sessionId={sessionId} item={item} remove={onRemove?()=>onRemove(item.localId):null}/>)}</div>;
}
