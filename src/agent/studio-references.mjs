// Studio-local, public text only. A session title opens a picker; it never expands to its transcript.
import {constants} from 'node:fs';
import {open,realpath} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {workspaceMentionMatches,workspaceMentionPreview} from './general-files.mjs';
import {videoList,videoPath} from '../video/video-files.mjs';

const referenceLimit=24,previewChars=16000,previewBytes=65536;
const isText=name=>['.txt','.md','.json'].includes(extname(name).toLowerCase());
const isPublic=m=>m&&(m.role==='user'||m.role==='assistant')&&m.status!=='running'&&typeof m.id==='string'&&typeof m.text==='string'&&m.text.trim();
const flat=s=>s.replace(/\s+/g,' ').trim();
function sliceAround(s,q,limit){
  const at=q?s.toLowerCase().indexOf(q.toLowerCase()):-1;
  const start=Math.max(0,Math.min(at-Math.floor(limit/4),s.length-limit));
  return {text:s.slice(start,start+limit),truncated:start>0||start+limit<s.length};
}

export function studioReferences({init,ordered,jobOf,project,jobsRoot,checkedWorkspace,protectedPaths}){
  async function directory(id){
    await jobOf(id);
    const root=project(id);
    if(await realpath(root)!==join(await realpath(jobsRoot),id,'files'))throw Error('会话文档目录不合法。');
    return root;
  }
  async function projectContext(job){
    const folder=await checkedWorkspace(job);
    return {root:folder.path,managedRoot:folder.managedRoot,protectedPaths};
  }
  return {
    async searchReferences({query='',sessionId,exclude}){
      if(typeof query!=='string'||query.length>160)throw Error('搜索词过长。');
      await init();
      const q=query.trim().toLowerCase(),scoped=!!sessionId;
      const jobs=scoped?[await jobOf(sessionId)]:ordered(),sessions=[],messages=[],documents=[];
      for(const job of jobs){
        if(job.id===exclude)continue;
        const base={sessionId:job.id,sessionTitle:job.title};
        if(!scoped&&sessions.length<referenceLimit&&(!q||job.title.toLowerCase().includes(q)))sessions.push({...base,kind:'session',key:job.id,label:job.title});
        if(!scoped&&!q){if(sessions.length>=referenceLimit)break;continue;}
        for(let i=job.messages.length-1;messages.length<referenceLimit&&i>=0;i--){
          const m=job.messages[i];
          if(isPublic(m)&&(!q||m.text.toLowerCase().includes(q)))messages.push({...base,kind:'message',key:m.id,label:flat(sliceAround(m.text,q,100).text),role:m.role});
        }
        if(documents.length<referenceLimit){
          try{
            const files=await videoList(await directory(job.id));
            for(const f of files)if(isText(f.path)&&(!q||f.path.toLowerCase().includes(q))){
              documents.push({...base,kind:'document',key:f.path,label:f.path});if(documents.length>=referenceLimit)break;
            }
          }catch(e){if(e.code!=='ENOENT'&&e.code!=='AGENT_SESSION_MISSING')throw e;}
        }
        if(sessions.length>=referenceLimit&&messages.length>=referenceLimit&&documents.length>=referenceLimit)break;
      }
      let workspace=[],projectError='',projectLimited=false;
      if(!scoped&&exclude&&checkedWorkspace){
        const current=await jobOf(exclude);
        try{
          const result=await workspaceMentionMatches(await projectContext(current),q);
          projectLimited=result.limited;
          workspace=result.matches.map(r=>({sessionId:current.id,sessionTitle:current.workspace?.label||'当前工作区',kind:'workspace-'+r.type,key:r.path,label:r.path}));
        }catch(e){projectError=e.message;}
      }
      return {items:[...workspace,...sessions,...messages,...documents],projectLimited,projectError};
    },
    async previewReference({sessionId,kind,key,query=''}){
      const j=await jobOf(sessionId);if(typeof key!=='string'||typeof query!=='string'||query.length>160)throw Error('无效的引用。');
      if(kind==='workspace-file'||kind==='workspace-directory'){
        const result=await workspaceMentionPreview(await projectContext(j),key,kind);
        return {kind,key,sessionTitle:j.workspace?.label||'当前工作区',sessionId,label:key,...result};
      }
      if(kind==='message'){
        const m=j.messages.find(x=>x.id===key&&isPublic(x));if(!m)throw Error('这条公开消息已不存在。');
        return {kind,key,sessionTitle:j.title,sessionId,label:m.role==='user'?'用户消息':'Agent 回复',...sliceAround(m.text,query,previewChars)};
      }
      if(kind!=='document'||!isText(key))throw Error('请选择一条公开消息或文字文档。');
      const target=await videoPath(await directory(j.id),key);
      const handle=await open(target,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
      try{
        const st=await handle.stat();if(!st.isFile()||st.nlink!==1)throw Error('不支持链接或特殊文件。');
        const buf=Buffer.alloc(Math.min(st.size,previewBytes));let n=0;
        while(n<buf.length){const {bytesRead}=await handle.read(buf,n,buf.length-n,n);if(!bytesRead)break;n+=bytesRead;}
        let content;try{content=new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n),{stream:n<st.size});}catch{throw Error('文档不是 UTF-8 文本。');}
        if(content.includes('\0'))throw Error('不能引用二进制文件。');
        const {text,truncated}=sliceAround(content,'',previewChars);
        return {kind,key,sessionTitle:j.title,sessionId,label:key,text,truncated:truncated||n<st.size};
      }finally{await handle.close();}
    }
  };
}
