import React,{useRef} from 'react';
import {App,Dropdown} from 'antd';
import {readSessionTextFile} from '../../services/harness-documents';
import {imageAccept} from '../../services/harness-images';
import {Files,ImagePlus,Paperclip,Plus} from 'lucide-react';

const accept='.txt,.md,.markdown,.csv,.json,.jsonl,.yaml,.yml,.toml,.log,.js,.mjs,.ts,.tsx,.jsx,.css,.html,.rs,.py,.sql';
const maxBytes=256*1024;
const extensions=new Set(accept.split(',').map(s=>s.slice(1)));

async function readQuote(file){
  if(file.size>maxBytes)throw Error('文件超过 256 KiB，请从工作区读取。');
  if(!extensions.has(file.name.split('.').pop().toLowerCase()))throw Error('请选择文本、代码或 Markdown 文件。');
  const content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  if(content.includes('\0'))throw Error('不能按文本引用二进制文件。');
  const longest=Array.from(content.matchAll(/^\s{0,3}(`{3,})/gm),m=>m[1].length).reduce((max,n)=>Math.max(max,n),2);
  const fence='`'.repeat(longest+1);
  return '引用文件：'+file.name.replace(/[\r\n]/g,' ')+'\n'+fence+'\n'+content+(content.endsWith('\n')?'':'\n')+fence;
}

// The native picker never uploads by itself: insert visible, editable text into
// the session draft that opened it. The usual Send action is the only network path.
export function HarnessInputMenu({className,sessionKey,documents,suggestions,choose,append,addImages,onShowCommands}){
  const picker=useRef(null),owner=useRef(null),{message}=App.useApp();
  const imagePicker=useRef(null),imageOwner=useRef(null);
  const pickImages=()=>{imageOwner.current=sessionKey;imagePicker.current?.click();};
  const pick=()=>{owner.current=sessionKey;picker.current?.click();};
  const change=async e=>{
    const files=Array.from(e.target.files||[]),key=owner.current;e.target.value='';
    if(!files.length||key==null)return;
    try{
      if(files.reduce((sum,f)=>sum+f.size,0)>maxBytes)throw Error('一次可引用 256 KiB 文本；较大的文件请从工作区读取。');
      const blocks=await Promise.all(files.map(readQuote));append(key,blocks.join('\n\n'));
    }catch(err){message.error(err instanceof TypeError?'文件不是 UTF-8 文本。':err.message);}
  };
  const refs=(documents||[]).filter(doc=>/\.(?:txt|md|json)$/i.test(doc.path));
  const addDocument=async path=>{
    try{append(sessionKey,await readQuote(await readSessionTextFile(sessionKey,path,maxBytes)));}
    catch(err){message.error(err.message);}
  };
  return <><input ref={picker} type="file" accept={accept} multiple hidden aria-label="引用本地文本文件" onChange={change}/>
    <input ref={imagePicker} type="file" accept={imageAccept} multiple hidden aria-label="添加图片" onChange={e=>{
      const files=Array.from(e.target.files||[]);e.target.value='';
      if(files.length&&imageOwner.current!=null)addImages(imageOwner.current,files);
    }}/>
    <Dropdown trigger={['click']} menu={{items:[{key:'images',icon:<ImagePlus size={14}/>,label:'添加图片…'},{key:'file',icon:<Paperclip size={14}/>,label:'引用本地文本文件…'},...(refs.length?[{key:'docs',icon:<Files size={14}/>,label:'引用会话文档',children:refs.map(f=>({key:'doc:'+f.path,label:f.path}))}]:[]),
      ...(onShowCommands?[{key:'commands',label:'命令面板…'}]:[]),{type:'divider'},...suggestions.map(({prompt})=>({key:prompt,label:prompt}))],
      onClick:({key})=>key==='commands'?onShowCommands():key==='images'?pickImages():key==='file'?pick():key.startsWith('doc:')?void addDocument(key.slice(4)):choose(key)}}>
      <button type="button" className={className} aria-label="引用文件或插入快捷指令"><Plus size={14}/></button></Dropdown></>;
}
