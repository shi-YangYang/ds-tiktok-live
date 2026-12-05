// A read-only-by-convention view for the SDK and its terminal. Keep original user
// installs separate: a same-named GitHub Skill never replaces an app resource.
import {mkdir,mkdtemp,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {videoList,videoRead,videoWrite} from './video-files.mjs';

const digest=b=>createHash('sha256').update(b).digest('hex');
const pending=new Map();
function serial(root,fn){
  const op=(pending.get(root)||Promise.resolve()).catch(()=>{}).then(fn);
  pending.set(root,op);
  return op.finally(()=>{if(pending.get(root)===op)pending.delete(root);});
}
export function videoSkillLibrary(root,bundledRoot,availableRoot){
  const builtin='pixel-music-video',source=join(bundledRoot,builtin);
  let manifest;
  function bundled(){
    return manifest??=(async()=>{
      const files={};
      for(const {path} of (await videoList(source)).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0))files[path]=digest(await videoRead(source,path));
      if(!files['SKILL.md']||!files['scripts/mv.mjs'])throw Error('安装包缺少像素 MV Skill。');
      return {name:builtin,bundled:true,repository:'ds-live',commit:digest(JSON.stringify(files)),files};
    })().catch(e=>{manifest=null;throw e;});
  }
  async function project(record){
    await mkdir(availableRoot,{recursive:true,mode:0o700});
    const dest=join(availableRoot,record.name),from=record.bundled?source:join(root,record.name);
    let previous;
    try{previous=JSON.parse(await videoRead(dest,'source.json'));}catch(e){if(e.code!=='ENOENT')throw e;}
    if(previous?.commit===record.commit&&previous?.repository===record.repository&&!!previous?.bundled===!!record.bundled)return;
    const stage=await mkdtemp(join(availableRoot,'.install-'));let backup;
    try{
      for(const [path,hash] of Object.entries(record.files||{})){
        const bytes=await videoRead(from,path);
        if(digest(bytes)!==hash)throw Error('Skill 文件与版本不匹配：'+record.name+'/'+path);
        await videoWrite(stage,path,bytes);
      }
      await writeFile(join(stage,'source.json'),JSON.stringify(record),{mode:0o600});
      if(previous){backup=join(availableRoot,'.previous-'+randomUUID());await rename(dest,backup);}
      try{await rename(stage,dest);}catch(e){if(backup)await rename(backup,dest);throw e;}
      if(backup)await rm(backup,{recursive:true,force:true});
    }finally{await rm(stage,{recursive:true,force:true});}
  }
  return {builtin,bundled,path:availableRoot,
    refresh:records=>serial(availableRoot,async()=>{for(const record of records)await project(record);}),
    remove:name=>serial(availableRoot,()=>rm(join(availableRoot,name),{recursive:true,force:true}))
  };
}
