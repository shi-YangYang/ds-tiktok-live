import {constants} from 'node:fs';
import {lstat,stat,realpath,open,opendir,mkdir,link,rename,rm,mkdtemp} from 'node:fs/promises';
import {basename,dirname,isAbsolute,join,normalize,parse,relative,resolve,sep} from 'node:path';
import {homedir,tmpdir} from 'node:os';
import {createHash,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {generalTools} from './general-catalogue.mjs';
import {videoEnvironment,videoWindowsStop} from '../video/video-resource.mjs';

const byName=new Map(generalTools.map(tool=>[tool.definition.name,tool]));
const FILE_BYTES=512*1024,RESPONSE=24000,OUTPUT_BYTES=16000;
const privateName=/^(?:\.(?:git|hg|svn|runtime|ssh|gnupg|aws|azure|kube|docker|config|codex|dsh|local|npmrc|pypirc|netrc|git-credentials|ds-store)|\.env(?:\..+)?|id_(?:rsa|ed25519|ecdsa|dsa)(?:\..+)?|credentials?(?:\..+)?|secrets?(?:\..+)?|cookie[s]?(?:\..+)?|login data|appdata|library|node_modules|__pycache__)$/i;
const protectedPart=s=>privateName.test(s)||/\.(?:pem|p12|pfx|key|kdbx)$/i.test(s);
const within=(base,p)=>{const r=relative(base,p);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep));};
const canon=async p=>realpath(p).catch(()=>resolve(p));
const canonicalBlocks=paths=>Promise.all(paths.filter(p=>typeof p==='string'&&p).map(canon));
const forbidden=(abs,blocks)=>normalize(abs).split(sep).some(protectedPart)||blocks.some(p=>within(p,abs));
const stopped=ctx=>ctx.signal?.throwIfAborted();
const done=(data,summary,outcome='done')=>({outcome,data,summary});
const denied=()=>done({changed:false},'已拒绝，未执行','denied');
function validate(name,args){
  const tool=byName.get(name);if(!tool||!args||typeof args!=='object'||Array.isArray(args))throw Error('通用工作区工具或参数无效。');
  const {properties,required}=tool.definition.parameters;
  for(const key of Object.keys(args)){
    const v=args[key],s=Object.hasOwn(properties,key)&&properties[key];
    if(!s||(s.type==='integer'?(!Number.isInteger(v)||v<s.minimum||v>s.maximum):(typeof v!=='string'||v.length>(s.maxLength??Infinity)||v.length<(s.minLength??0))))throw Error('通用工作区工具参数不正确。');
  }
  if(required.some(k=>!Object.hasOwn(args,k)))throw Error('缺少通用工作区工具参数。');return tool.label;
}
export async function resolveWorkspace(userPath,{protectedPaths=[]}={}){
  if(typeof userPath!=='string'||!userPath.trim()||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(userPath))throw Error('请输入工作目录的绝对路径。');
  let p=userPath.trim();if(/^~[/\\]/.test(p))p=join(homedir(),p.slice(2));
  if(!isAbsolute(p)||/^[/\\]{2}/.test(p))throw Error('请选择本机的一个绝对目录。');
  const path=await realpath(p).catch(()=>{throw Error('找不到这个工作目录。');});
  const blocks=await canonicalBlocks(protectedPaths);
  const system=process.platform==='win32'?[process.env.SystemRoot,process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.ProgramData].filter(Boolean):['/System','/Library','/Applications','/etc','/private/etc','/bin','/sbin','/usr','/dev','/proc','/sys','/var/root','/private/var/root'];
  if(path.split(sep).some(s=>s.toLowerCase()==='.ds-live')||path===parse(path).root||path===await canon(tmpdir())||within(path,await canon(homedir()))||forbidden(path,blocks)||system.some(p=>within(p,path))||!(await stat(path)).isDirectory())throw Error('请选择普通项目目录，而非主目录、系统目录或受保护的目录。');
  return {path,label:basename(path)};
}
function partsOf(input,{directory=false}={}){
  if(directory&&(input===undefined||input==='.'||input===''))return [];
  if(typeof input!=='string'||!input||isAbsolute(input)||/[\x00-\x1f\x7f<>:"|?*\\\u202a-\u202e\u2066-\u2069]/u.test(input))throw Error('请使用工作区内的相对路径。');
  const parts=input.split('/');
  if(parts.some(s=>!s||s==='.'||s==='..'||s.length>255||/[. ]$/.test(s)||protectedPart(s)||/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(s)||/~\d(?:\.|$)/.test(s)))throw Error('不允许访问此路径。');
  return parts;
}
function blockedPath(ctx,p){
  if(ctx.managedRoot!==ctx.root)return forbidden(p,ctx.blocks);
  return !within(ctx.root,p)||relative(ctx.root,p).split(sep).some(protectedPart);
}
async function locate(ctx,rel,{directory=false,missing=false}={}){
  const parts=partsOf(rel,{directory}),root=ctx.root;
  if(!ctx.extensionFile&&parts.some(s=>s.toLowerCase()==='.ds-live'))throw Error('此配置只供工作区扩展读取。');
  if(root!==await realpath(root))throw Error('工作目录已移动或替换，请重新打开。');
  let p=root;
  for(const [i,s] of parts.entries()){
    p=join(p,s);if(blockedPath(ctx,p))throw Error('路径受到保护。');
    const meta=await lstat(p).catch(e=>{if(missing&&e.code==='ENOENT')return null;throw e;});
    if(!meta)continue;
    if(meta.isSymbolicLink()||((i<parts.length-1||directory)?!meta.isDirectory():(!meta.isFile()||meta.nlink!==1)))throw Error('不支持链接或特殊文件。');
    const canonical=await realpath(p);if(!within(root,canonical)||blockedPath(ctx,canonical))throw Error('路径不在可访问的工作区内。');
  }
  return p;
}
function textFile(bytes){
  if(bytes.includes(0))throw Error('不是 UTF-8 文本文件。');
  try{return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}catch{throw Error('不是 UTF-8 文本文件。');}
}
async function fileData(ctx,name,{missing=false}={}){
  const path=await locate(ctx,name,{missing});
  let fd;try{fd=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0)|(constants.O_NONBLOCK||0));}
  catch(e){if(missing&&e.code==='ENOENT')return null;throw e;}
  try{
    const s=await fd.stat();if(!s.isFile()||s.nlink!==1||s.size>FILE_BYTES)throw Error('只支持单个 512 KiB 以内的普通文本文件。');
    const bytes=Buffer.alloc(s.size+1);let n=0;
    while(n<bytes.length){const {bytesRead}=await fd.read(bytes,n,bytes.length-n,n);if(!bytesRead)break;n+=bytesRead;}
    if(n!==s.size)throw Error('读取期间文件发生变化。');
    const data=bytes.subarray(0,n);
    return {body:textFile(data),version:[s.dev,s.ino,s.mode,s.mtimeMs,createHash('sha256').update(data).digest('hex')].join(':'),mode:s.mode&0o777,size:n};
  }finally{await fd.close();}
}
async function* entries(ctx,rel){
  const dir=await opendir(await locate(ctx,rel,{directory:true}));let inspected=0;
  for await(const e of dir){
    stopped(ctx);if(++inspected>8000){yield null;return;}
    const path=rel?rel+'/'+e.name:e.name;
    try{partsOf(path);}catch{continue;}if(e.name.toLowerCase()==='.ds-live')continue;
    if(e.isSymbolicLink()||(!e.isDirectory()&&!e.isFile())||blockedPath(ctx,join(ctx.root,path)))continue;
    yield {path,type:e.isDirectory()?'directory':'file'};
  }
}
async function search(ctx,path,query){
  const todo=[path],matches=[];let entriesScanned=0,totalBytes=0,limited=false;
  while(todo.length&&!limited){
    const next=todo.shift();
    for await(const e of entries(ctx,next)){
      if(!e||++entriesScanned>2000||totalBytes>=8*1024*1024||matches.length>=50){limited=true;break;}
      if(e.type==='directory'){if(e.path.split('/').length<12)todo.push(e.path);continue;}
      const f=await fileData(ctx,e.path).catch(()=>null);if(!f)continue;totalBytes+=f.size;
      const lines=f.body.split('\n');
      for(let i=0;i<lines.length&&matches.length<50;i++){
        const at=lines[i].indexOf(query);if(at!==-1)matches.push({path:e.path,line:i+1,text:lines[i].slice(Math.max(0,at-65),at+180)});
      }
      if(matches.length>=50){limited=true;break;}
    }
  }
  return {matches,limited};
}
function preview(before,after){
  const l=before.split('\n'),r=after.split('\n');let first=0,i=l.length,j=r.length;
  while(first<i&&first<j&&l[first]===r[first])first++;
  while(i>first&&j>first&&l[i-1]===r[j-1]){i--;j--;}
  // Never approve an omitted or visually reordered line. Keep all changed text off the persisted summary.
  const visible=line=>line.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/gu,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  const render=(lines,from,to,prefix)=>lines.slice(from,to).map(line=>prefix+' '+visible(line)).join('\n');
  return ['第 '+(first+1)+' 行起（−'+(i-first)+' / +'+(j-first)+'）',render(l,first,i,'−'),render(r,first,j,'+')].filter(Boolean).join('\n');
}
async function writeFile(ctx,name,args,label){
  const rel=args.path,before=await fileData(ctx,rel,{missing:name==='ds_general_write'});let body=args.content;
  if(name==='ds_general_edit'){
    const index=before.body.indexOf(args.oldText);if(index===-1||before.body.indexOf(args.oldText,index+1)!==-1)throw Error('待替换文字没有唯一匹配，未编辑。');
    body=before.body.slice(0,index)+args.newText+before.body.slice(index+args.oldText.length);
  }
  if(Buffer.byteLength(body)>FILE_BYTES||body.includes('\0'))throw Error('文件超过大小限制或不是文本。');
  if(before?.body===body)return done({changed:false,path:rel},'文件已经是目标内容');
  if(!await consent(ctx,name,label,(before?'修改':'新建')+'：'+join(ctx.root,rel)+'\n'+preview(before?.body??'',body)))return denied();
  const assertFresh=async()=>{const now=await fileData(ctx,rel,{missing:true});if(now?.version!==before?.version)throw Error('等待确认时文件已变化，未覆盖。');};
  await assertFresh();stopped(ctx);
  const parts=partsOf(rel);
  for(let i=1;i<parts.length;i++){const p=parts.slice(0,i).join('/'),dir=await locate(ctx,p,{directory:true,missing:true});await mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});await locate(ctx,p,{directory:true});}
  const path=await locate(ctx,rel,{missing:true}),temp=join(dirname(path),'.ds-write-'+randomUUID());let created=false;
  try{
    const fd=await open(temp,'wx',before?.mode??0o600);created=true;
    try{await fd.writeFile(body);if(before)await fd.chmod(before.mode);}finally{await fd.close();}
    await assertFresh();stopped(ctx);
    if(before)await rename(temp,path);else await link(temp,path);
  }finally{if(created)await rm(temp,{force:true});}
  return done({changed:true,path:rel,bytes:Buffer.byteLength(body)},before?'已更新工程文件':'已新建工程文件');
}
async function consent(ctx,name,label,detail){
  stopped(ctx);if(typeof ctx.approve!=='function')throw Error('此操作需要在设置页确认。');
  const yes=await ctx.approve({tool:name,label,detail});stopped(ctx);return yes===true;
}
async function terminal(ctx,args,label){
  if(!args.command.trim()||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(args.command))throw Error('只接受无控制字符的完整单行命令。');
  const cwd=await locate(ctx,args.cwd,{directory:true}),before=await stat(cwd),win=process.platform==='win32';
  if(!await consent(ctx,'ds_general_terminal',label,'此命令以本机用户身份执行，不受工作区文件边界限制。\n目录：'+cwd+'\n'+(win?'cmd.exe':'/bin/sh')+'：\n'+args.command))return denied();
  const current=await stat(await locate(ctx,args.cwd,{directory:true}));if(current.ino!==before.ino||current.dev!==before.dev)throw Error('等待确认时工作目录已变化，未运行。');
  const home=await mkdtemp(join(tmpdir(),'ds-live-shell-'));
  try{
    await mkdir(join(home,'tmp'),{mode:0o700});const env=videoEnvironment(home,ctx.paths?.bin||dirname(process.execPath));env.LANG='en_US.UTF-8';stopped(ctx);
    const result=await executeShell(args.command,{cwd,env,signal:ctx.signal,win});
    return done(result,'命令退出码 '+(result.exitCode??result.signal),result.exitCode===0?'done':'failed');
  }finally{await rm(home,{recursive:true,force:true});}
}
function executeShell(command,{cwd,env,signal,win}){
  return new Promise((yes,no)=>{
    const sh=win?env.ComSpec:'/bin/sh';const child=spawn(sh,win?['/d','/s','/c','"'+command+'"']:['-c',command],{cwd,env,detached:!win,windowsHide:true,windowsVerbatimArguments:win,stdio:['ignore','pipe','pipe']});
    const out={stdout:[],stderr:[]},size={stdout:0,stderr:0};let truncated=false,why='',stopping;
    function capture(channel,chunk){const take=Math.min(chunk.length,OUTPUT_BYTES-size[channel]);if(take)out[channel].push(Buffer.from(chunk.subarray(0,take)));size[channel]+=take;if(take<chunk.length)truncated=true;}
    child.stdout.on('data',b=>capture('stdout',b));child.stderr.on('data',b=>capture('stderr',b));
    const stop=reason=>{if(why)return;why=reason;if(!child.pid)return;
      if(win){stopping=videoWindowsStop(child).catch(()=>{why='未能确认命令的子进程已经停止。';});}
      else {try{process.kill(-child.pid,'SIGKILL');}catch(e){if(e.code!=='ESRCH')why='未能确认命令的子进程已经停止。';}}
    };
    const abort=()=>stop('操作已取消。'),timer=setTimeout(()=>stop('命令运行超过 90 秒，已停止。'),90000);
    const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);};
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    child.once('error',e=>{cleanup();no(e);});child.once('close',async(exitCode,exitSignal)=>{cleanup();await stopping;
      if(why)no(Error(why));else yes({exitCode,signal:exitSignal,stdout:Buffer.concat(out.stdout).toString(),stderr:Buffer.concat(out.stderr).toString(),truncated});
    });
  });
}
async function scoped(context){
  const {root,protectedPaths=[]}=context;stopped(context);
  if(context.managedRoot===root&&root===await realpath(root)&&(await lstat(root)).isDirectory())
    return {...context,extensionFile:false,blocks:[]}; // host-owned per-session files directory, not a user argument
  const verified=await resolveWorkspace(root,{protectedPaths});
  if(verified.path!==root)throw Error('工作目录已移动或替换，请重新打开。');
  return {...context,extensionFile:false,blocks:await canonicalBlocks(protectedPaths)};
}
// Only the extensions host, not the model's file/search tools, may read the one reserved MCP manifest.
export async function resolveWorkspaceFile(context,rel){
  return locate(await scoped(context),rel);
}
export async function readWorkspaceText(context,rel){
  const ctx=await scoped(context);ctx.extensionFile=rel==='.ds-live/mcp.json';return (await fileData(ctx,rel)).body;
}
export async function resolveWorkspaceDirectory(context,rel){
  const ctx=await scoped(context);ctx.extensionFile=rel==='.ds-live';return locate(ctx,rel,{directory:true});
}
export async function runGeneralTool(name,args,context){
  const label=validate(name,args),ctx=await scoped(context);
  if(name==='ds_general_list'){
    const path=partsOf(args.path,{directory:true}).join('/'),rows=[];let limited=false;
    for await(const row of entries(ctx,path)){if(!row||rows.length>=250){limited=true;break;}rows.push(row);}
    rows.sort((a,b)=>a.type.localeCompare(b.type)||a.path.localeCompare(b.path));return done({entries:rows,limited},'已列出 '+rows.length+' 个条目');
  }
  if(name==='ds_general_read'){
    const {body}=await fileData(ctx,args.path),start=args.startLine??1,rows=body.split('\n'),slice=rows.slice(start-1,start-1+350).join('\n');
    return done({path:args.path,startLine:start,content:slice.slice(0,RESPONSE),limited:slice.length>RESPONSE||rows.length>start-1+350},'已读取工程文件');
  }
  if(name==='ds_general_search'){const result=await search(ctx,partsOf(args.path,{directory:true}).join('/'),args.query);return done(result,'找到 '+result.matches.length+' 处匹配');}
  if(name==='ds_general_terminal')return terminal(ctx,args,label);
  return writeFile(ctx,name,args,label);
}

// Composer @ searches names, never file contents. Use exactly the same grant,
// symlink, secret and regular-file checks as the workspace tools.
const mentionPrivate=rel=>rel.split('/').some(n=>n.startsWith('.')||['dist','build','target','coverage'].includes(n));
export async function workspaceMentionMatches(context,query){
  const ctx=await scoped(context),q=query.trim().toLowerCase(),todo=[''],matches=[];let examined=0,limited=false;
  while(todo.length&&!limited){
    const dir=todo.shift();
    try{for await(const row of entries(ctx,dir)){
      if(!row||++examined>3500){limited=true;break;}
      if(mentionPrivate(row.path))continue;
      if(!q||row.path.toLowerCase().includes(q)){
        matches.push(row);if(matches.length>=24){limited=true;break;}
      }
      if(q&&row.type==='directory'&&row.path.split('/').length<14)todo.push(row.path);
    }}catch(e){if(dir&&['EACCES','EPERM','ENOENT'].includes(e.code))continue;throw e;}
  }
  return {matches,limited};
}
export async function workspaceMentionPreview(context,rel,kind){
  if(typeof rel!=='string'||!rel||mentionPrivate(rel))throw Error('这个路径不能作为项目引用。');
  const ctx=await scoped(context);
  if(kind==='workspace-file'){
    await locate(ctx,rel); // grant applies to name-only references too
    try{
      const {body}=await fileData(ctx,rel);
      return {text:body.slice(0,16000),truncated:body.length>16000};
    }catch(e){
      if(e.message==='不是 UTF-8 文本文件。'||e.message==='只支持单个 512 KiB 以内的普通文本文件。'){
        await locate(ctx,rel);
        return {text:rel,truncated:false,pathOnly:true};
      }
      throw e;
    }
  }
  if(kind!=='workspace-directory')throw Error('无效的项目引用。');
  const names=[];let truncated=false;
  for await(const row of entries(ctx,rel)){
    if(!row){truncated=true;break;}
    if(mentionPrivate(row.path))continue;
    if(names.length>=80){truncated=true;break;}
    names.push(row.path+(row.type==='directory'?'/':''));
  }
  return {text:names.sort().join('\n')||'（空目录）',truncated};
}
