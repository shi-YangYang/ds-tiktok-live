import {mkdir,readFile,writeFile,readdir,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {videoSkillLibrary} from './video-skill-library.mjs';
import {videoRead,videoRelative,videoWrite,videoList} from './video-files.mjs';
const repoPattern=/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
function skillDirectory(value){
  if(typeof value!=='string'||value.length>240||/[\x00-\x1f\\:]/.test(value)||(value&&value.split('/').some(p=>!p||p==='.'||p==='..')))throw Error('Skill 目录无效。');
  // Remote repositories commonly put Skills under .agents/ or .claude/.
  // The selected directory is stripped before files reach the private local store.
}
const skillPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function makeVideoSkills(root,{fetchImpl=fetch,bundledRoot,availableRoot}={}){
  const library=bundledRoot&&availableRoot?videoSkillLibrary(root,bundledRoot,availableRoot):null;
  async function list(){
    await mkdir(root,{recursive:true,mode:0o700});
    const rows=[];
    for(const entry of await readdir(root,{withFileTypes:true})){
      if(!entry.isDirectory()||!skillPattern.test(entry.name)||entry.name===library?.builtin)continue;
      try{const record=JSON.parse(await videoRead(join(root,entry.name),'source.json'));if(record.name===entry.name)rows.push({...record,bundled:false});}catch{}
    }
    if(library)rows.push(await library.bundled());
    return rows;
  }
  async function activeDirectory(name){
    if(!skillPattern.test(name||''))throw Error('Skill 名称无效。');
    if(!library)return join(root,name);
    const record=name===library.builtin?await library.bundled():JSON.parse(await videoRead(join(root,name),'source.json'));
    if(record.name!==name)throw Error('Skill 来源名称无效。');
    await library.refresh([name===library.builtin?record:{...record,bundled:false}]);return join(library.path,name);
  }
  async function get(url,signal,json=true){
    const r=await fetchImpl(url,{signal,redirect:'error',headers:{Accept:json?'application/vnd.github+json':'application/octet-stream','User-Agent':'ds-live-video-agent'}});
    if(!r.ok)throw Error('Skill 来源返回 HTTP '+r.status+(r.status===403?'，可能达到 GitHub 访客限额。':'。'));
    const parts=[];for await(const b of r.body)parts.push(b);
    const body=Buffer.concat(parts);return json?JSON.parse(body.toString()):body;
  }
  async function blob(repository,commit,row,signal){
    const raw='https://raw.githubusercontent.com/'+repository+'/'+commit+'/'+row.path.split('/').map(encodeURIComponent).join('/');
    try{return await get(raw,signal,false);}catch(error){
      if(signal?.aborted||!/^[0-9a-f]{40}$/.test(row.sha||''))throw error;
      // Some networks can reach GitHub API but reset raw.githubusercontent.com.
      // Fetch the exact tree blob, never a branch's possibly changed contents.
      const data=await get('https://api.github.com/repos/'+repository+'/git/blobs/'+row.sha,signal);
      if(data.encoding!=='base64'||typeof data.content!=='string')throw Error('Skill 文件没有返回有效内容。');
      const bytes=Buffer.from(data.content,'base64');
      if(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==row.sha)throw Error('Skill 文件摘要不匹配。');
      return bytes;
    }
  }
  return {
    list,
    async availableDirectory(){if(!library)return root;await library.refresh(await list());return library.path;},
    async search({query},signal){if(typeof query!=='string'||!query.trim())throw Error('请提供简短的 Skill 搜索词。');const r=await get('https://api.github.com/search/repositories?q='+encodeURIComponent(query+' skill')+'&per_page=6',signal);return (r.items||[]).map(x=>({repository:x.full_name,description:x.description,ref:x.default_branch,url:x.html_url}));},
    async inspect({repository,ref='HEAD',directory=''},signal){
      if(!repoPattern.test(repository)||typeof ref!=='string'||ref.length>100)throw Error('Skill 仓库或版本无效。');skillDirectory(directory);
      const list=await get('https://api.github.com/repos/'+repository+'/contents/'+directory.split('/').map(encodeURIComponent).join('/')+'?ref='+encodeURIComponent(ref),signal);
      return (Array.isArray(list)?list:[list]).map(x=>({name:x.name,path:x.path,type:x.type}));
    },
    async install({repository,ref='HEAD',directory},signal){
      if(!repoPattern.test(repository)||typeof ref!=='string'||ref.length>100||typeof directory!=='string')throw Error('Skill 仓库或版本无效。');skillDirectory(directory);
      const commit=await get('https://api.github.com/repos/'+repository+'/commits/'+encodeURIComponent(ref),signal),sha=commit.sha;
      if(!/^[0-9a-f]{40}$/.test(sha||''))throw Error('未取得可锁定的 Skill 版本。');
      const tree=await get('https://api.github.com/repos/'+repository+'/git/trees/'+sha+'?recursive=1',signal);
      if(tree.truncated)throw Error('仓库目录过大，请使用独立 Skill 仓库。');
      const prefix=directory?directory+'/':'';
      const files=tree.tree.filter(x=>x.path.startsWith(prefix)&&x.type!=='tree');
      if(!files.length||files.some(x=>x.type!=='blob'||x.mode==='120000'))throw Error('Skill 为空或包含不支持的文件类型。');
      const entry=files.find(x=>x.path===prefix+'SKILL.md');if(!entry)throw Error('选定目录没有 SKILL.md。');
      const body=await blob(repository,sha,entry,signal),text=body.toString();
      const name=text.match(/^name:\s*["']?([a-z0-9-]+)["']?\s*$/m)?.[1];
      if(!skillPattern.test(name||'')||!text.startsWith('---')||!/^description:/m.test(text))throw Error('Skill 缺少有效的名称或说明。');
      if(name===library?.builtin)throw Error('此名称由 ds-live 内置 Skill 使用；未更动已安装的文件。');
      await mkdir(root,{recursive:true,mode:0o700});
      // Skills are instruction/data bundles only. Never run package install hooks or load Harness plugins from them.
      const temp=join(root,'.skill-'+randomUUID());await mkdir(temp,{mode:0o700});
      try{
        const hashes={};for(const row of files){if(signal?.aborted)throw Error('操作已取消。');const path=row.path.slice(prefix.length);videoRelative(path);if(path==='source.json')continue;
          const b=row===entry?body:await blob(repository,sha,row,signal);
          await videoWrite(temp,path,b);hashes[path]=createHash('sha256').update(b).digest('hex');}
        const record={name,repository,commit:sha,directory,installedAt:new Date().toISOString(),files:hashes};
        await writeFile(join(temp,'source.json'),JSON.stringify(record),{mode:0o600});
        const dest=join(root,name);try{const old=JSON.parse(await readFile(join(dest,'source.json'),'utf8'));if(old.commit===sha&&old.repository===repository){if(library)await activeDirectory(name);return old;}throw Error('同名 Skill 已安装其他版本，请先在资源中心移除。');}catch(e){if(e.code!=='ENOENT')throw e;}
        await rename(temp,dest);if(library)await library.refresh([record]);return record;
      }finally{await rm(temp,{recursive:true,force:true});}
    },
    async read({name,path='SKILL.md'}){return (await videoRead(await activeDirectory(name),path)).toString();},
    async asset({name,path}){const dir=await activeDirectory(name),source=JSON.parse(await videoRead(dir,'source.json'));return {buffer:await videoRead(dir,path),source:{skill:name,repository:source.repository,commit:source.commit,path}};},
    async remove(name){if(!skillPattern.test(name||''))throw Error('Skill 名称无效。');if(name===library?.builtin)throw Error('内置 Skill 随 ds-live 更新，无需移除。');await rm(join(root,name),{recursive:true,force:true});if(library)await library.remove(name);}
  };
}
