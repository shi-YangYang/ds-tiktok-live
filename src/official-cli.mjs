import {spawn} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rm,realpath,stat,chmod} from 'node:fs/promises';
import {join,resolve,extname,relative,isAbsolute} from 'node:path';
import catalog from './official-cli-catalog.json' with {type:'json'};
import {makeCreatorWeb} from './creator-web.mjs';
import {makeOfficialResource,officialEnvironment,prepareOfficialHome,digest} from './official-cli-resource.mjs';

const MiB=1024*1024,commands=new Map(catalog.commands.map(c=>[c.id,c]));
export const fileKinds={video:{extensions:['.mp4','.mov','.webm'],limit:300*MiB},image:{extensions:['.png','.jpg','.jpeg','.webp'],limit:300*MiB},audio:{extensions:['.m4a','.mp3','.wav'],limit:8*MiB},zip:{extensions:['.zip'],limit:20*MiB},text:{extensions:['.txt'],limit:MiB}};
const secretKey=/^(?:access.?token|refresh.?token|token|authorization|cookie|set.cookie|secret|client.secret|private.?key|public.?key|credentials?|signature|sign|device.?id|did|iid|qr_image_path|verification_url|http_requests?|request_headers?|request_body|headers|debug|curl)$/i;
export function redact(value,root=''){
  if(Array.isArray(value))return value.map(v=>redact(v,root));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!secretKey.test(k)).map(([k,v])=>[k,redact(v,root)]));
  if(typeof value!=='string')return value;
  let v=value.replace(/Bearer\s+[\w.\-+/=]+/gi,'Bearer [已隐藏]').replace(/((?:access_token|refresh_token|sessionid|client_secret)=)[^&\s]+/gi,'$1[已隐藏]');
  if(root)v=v.split(root).join('[私有目录]');return v;
}
function parseResult(stdout){
  // Some vendor builds print a version notice before the final JSON line.
  // Preserve int64 IDs before JavaScript rounds them; the UI and subsequent commands use strings.
  const parse=text=>JSON.parse(text.replace(/("(?:\\.|[^"\\])*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,(all,string,number)=>string||(!/[.eE]/.test(number)&&!Number.isSafeInteger(Number(number))?JSON.stringify(number):number)));
  try{return parse(stdout);}catch{}
  for(const line of stdout.trim().split('\n').reverse())try{const v=parse(line);if(v&&typeof v==='object'&&'ok' in v)return v;}catch{}
  throw Error('官方组件没有返回可识别的结果。');
}
export function runOfficial(file,args,{env,cwd,input='',signal,timeout=90000}={}){
  return new Promise((yes,no)=>{
    const child=spawn(file,args,{env,cwd,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});
    let out=[],size=0,err=[],errSize=0,reason,killTimer;
    const stop=message=>{if(reason)return;reason=Error(message);child.kill('SIGTERM');killTimer=setTimeout(()=>child.kill('SIGKILL'),1500);killTimer.unref();};
    const cancel=()=>stop('操作已取消；如涉及写入，请先核对实际结果，不要直接重发。');
    const timer=setTimeout(()=>stop('官方组件响应超时；写入结果可能未知，请先核对，不会自动重试。'),timeout);
    signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
    child.stdout.on('data',b=>{size+=b.length;if(size>12*MiB)stop('返回内容超过限制；请缩小查询范围。');else out.push(b);});
    child.stderr.on('data',b=>{errSize+=b.length;if(errSize<=65536)err.push(b);});
    const clean=()=>{clearTimeout(timer);clearTimeout(killTimer);signal?.removeEventListener('abort',cancel);};
    child.once('error',()=>{clean();no(Error('无法启动官方组件，请到资源中心重新安装。'));});
    child.once('close',code=>{clean();if(reason)return no(reason);try{const v=parseResult(Buffer.concat(out).toString());yes({...v,exitCode:code});}catch(e){no(Error(code===0?e.message:'官方组件执行失败（退出码 '+code+'），请重新检查组件与网络。'));}});
    child.stdin.on('error',()=>{});child.stdin.end(input);
  });
}

function objectJSON(text){
  if(typeof text!=='string'||Buffer.byteLength(text)>MiB)throw Error('JSON 必须是 1 MiB 以内的对象。');
  let v;try{v=JSON.parse(text);}catch{throw Error('JSON 格式不正确。');}
  if(!v||typeof v!=='object'||Array.isArray(v))throw Error('请填写 JSON 对象。');return v;
}
function safeURL(input){try{const u=new URL(input);return u.protocol==='https:'&&!u.username&&!u.password&&['douyin.com','douyinpic.com','douyincdn.com','byteimg.com','bytedance.com','volces.com','volccdn.com','ibytedtos.com'].some(d=>u.hostname===d||u.hostname.endsWith('.'+d));}catch{return false;}}
const creatorCommands=new Set(['video upload','video list','video get','comment list','comment reply-list','comment reply']);
export function canUseCreator(command,result){
  if(!creatorCommands.has(command)||result?.ok!==false)return false;
  const e=result.error||{};
  if(e.code==='WRITE_OUTCOME_UNKNOWN'||/timeout|超时/i.test(e.code||''))return false;
  // 1.0.12 rejects removed commands in its local parser, before any platform request.
  if(e.code==='INVALID_ARGUMENT'&&result.exitCode===1){
    if(e.message==='unknown command "comment" for "douyin-open-cli"'&&command.startsWith('comment '))return true;
    if(['video get','video upload'].includes(command)&&e.message==='unknown flag: --output')return true;
  }
  return ['AUTH_REQUIRED','TOKEN_EXPIRED','MISSING_SCOPE','COMMAND_NOT_FOUND'].includes(e.code)||
    e.code==='API_ERROR'&&/(?:err_no|error_code)[=:\s]+(?:28001056|28001012|28001014)\b/.test(e.message||'');
}
export function makeOfficialCli({runtime,resource:injectedResource,runner=runOfficial,now=Date.now,creator:injectedCreator}={}){
  const root=join(runtime,'official-cli'),resource=injectedResource||makeOfficialResource(root);
  const creator=injectedCreator||makeCreatorWeb({runtime});
  let initialized,active=null,closed=false,qr=null,revision=0,generation=0,account={phase:'unknown'},lastResult=null;
  const uploads=new Map(),plans=new Map();
  async function init(){
    if(!initialized)initialized=(async()=>{await prepareOfficialHome(root);await rm(join(root,'uploads'),{recursive:true,force:true});await mkdir(join(root,'uploads'),{mode:0o700});})();
    return initialized;
  }
  const cancelled=turn=>{if(closed||turn!==generation)throw Error('操作已取消；如涉及写入，请先核对实际结果。');};
  async function call(args,input='',turn=generation,after){
    await init();cancelled(turn);if(active||resource.state.phase==='downloading')throw Error('已有操作进行中，请等待或取消。');
    let finished;const op={controller:new AbortController(),label:args.slice(0,4).join(' '),done:new Promise(ok=>{finished=ok;})};active=op;
    try{const file=await resource.executable();cancelled(turn);const response=await runner(file,args,{env:officialEnvironment(root),cwd:root,input,signal:op.controller.signal,timeout:args.includes('upload')?10*60*1000:90000});cancelled(turn);return after?await after(response,op.controller.signal):response;}
    finally{if(active===op)active=null;finished();}
  }
  async function creatorControl(method){
    await init();if(active||closed)throw Error('请先结束当前操作。');
    let finished;const op={controller:new AbortController(),label:'creator '+method,done:new Promise(ok=>{finished=ok;})};active=op;
    const turn=generation;
    try{
      if(method==='close'){revision++;plans.clear();}
      const result=await creator[method](op.controller.signal);cancelled(turn);
      return result||creator.status();
    }finally{if(active===op)active=null;finished();}
  }
  function expire(){
    if(qr&&qr.expiresAt<=now())qr=null;
    for(const [k,p] of plans)if(p.expiresAt<=now())plans.delete(k);
  }
  async function status(){expire();return {resource:await resource.inspect(),account,login:qr?{expiresAt:qr.expiresAt,retryAt:qr.retryAt}:null,busy:!!active,operation:active?.label||'',catalogVersion:catalog.version,creator:creator.status?.()||{phase:'closed'}};}
  async function accountStatus(verify=false){
    const response=await call(['auth','status']);const d=response.data||{};
    account={phase:d.logged_in?(d.token_expired?'expired':'local'):'signed-out',openId:d.open_id||'',expiresAt:d.expires_at||'',needsAuthorization:!!d.reauthorization_required,missingScopes:d.missing_scopes||[],verified:false};
    if(verify&&d.logged_in){
      const proof=await call(['user','profile','--output=json']);
      // Only a successful business identity is a verified session, not a local file or HTTP 200.
      const business=proof.data;
      const identity=findIdentity(business);
      account.verified=proof.ok===true&&!!identity;account.phase=account.verified?'verified':'unverified';
      if(account.verified)account.nickname=identity;
      else account.error='未取得有效账号资料，请查看接口结果或重新授权。';
      return {account,result:redact(proof,root)};
    }
    return {account};
  }
  function findIdentity(v,depth=0){if(!v||typeof v!=='object'||depth>5)return '';if(v.open_id||v.OpenId||v.uid||v.UserId||v.sec_uid)return String(v.nickname||v.Nickname||v.open_id||v.OpenId||v.uid||v.UserId||v.sec_uid);for(const child of Object.values(v)){const found=findIdentity(child,depth+1);if(found)return found;}return '';}
  async function login(complete=false,force=false){
    expire();if(complete&&!qr)throw Error('二维码已失效，请重新扫码。');
    if(complete&&now()<qr.retryAt)return {pending:true,expiresAt:qr.expiresAt,retryAt:qr.retryAt};
    const result=await call(['auth','login',complete?'--complete':'--begin',...(!complete&&force?['--force']:[])]),d=result.data||{};
    if(result.ok&&d.status==='success'){qr=null;revision++;plans.clear();await accountStatus();return {success:true,account};}
    if(d.status==='pending'){
      const expiry=typeof d.expires_at==='number'?(d.expires_at<1e12?d.expires_at*1000:d.expires_at):Date.parse(d.expires_at);
      if(!Number.isFinite(expiry)||expiry<=now())throw Error('官方二维码已过期，请重新发起登录。');
      const path=d.qr_image_path||qr?.path;if(!path)throw Error('官方未返回可显示的二维码。');
      const actual=await realpath(path),rel=relative(await realpath(root),actual);
      if(rel.startsWith('..')||isAbsolute(rel)||extname(actual).toLowerCase()!=='.png')throw Error('二维码不在应用私有目录内，已拒绝读取。');
      const image=await readFile(actual);if(image.length>MiB||image.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('二维码图片格式无效。');
      qr={path:actual,image,expiresAt:expiry,retryAt:now()+Math.max(2,Number(d.retry_after_seconds)||3)*1000};
      return {pending:true,expiresAt:expiry,retryAt:qr.retryAt};
    }
    return {success:false,result:redact(result,root)};
  }
  async function cancelLogin(){qr=null;revision++;generation++;plans.clear();active?.controller.abort();}
  async function logout(){if(active)throw Error('请先取消当前操作，再退出账号。');const r=await call(['auth','logout']);if(r.ok){qr=null;revision++;plans.clear();account={phase:'signed-out'};}return redact(r,root);}
  async function addFile({kind,name,stream}){
    await init();if(closed)throw Error('组件已关闭。');
    const spec=fileKinds[kind],ext=extname(String(name||'')).toLowerCase();
    if(!spec||!spec.extensions.includes(ext))throw Error('文件格式不支持。');
    if(uploads.size>=12)throw Error('临时文件已达上限，请先移除不用的文件。');
    const id=randomUUID(),path=join(root,'uploads',id+ext);let size=0;
    const handle=await import('node:fs/promises').then(fs=>fs.open(path,'wx',0o600));
    try{
      for await(const b of stream){size+=b.length;if(size>spec.limit)throw Error('文件超过允许大小。');await handle.writeFile(b);}
      if(!size)throw Error('不能上传空文件。');await handle.close();
      const item={id,path,kind,name:String(name).split(/[\\/]/).pop().slice(0,160),size,sha256:await digest(path)};uploads.set(id,item);
      return {id,name:item.name,size,sha256:item.sha256};
    }catch(e){await handle.close().catch(()=>{});await rm(path,{force:true});throw e;}
  }
  async function removeFile(id){const u=uploads.get(id);if(u){uploads.delete(id);await rm(u.path,{force:true});}return {ok:true};}
  async function build(input){
    const c=commands.get(input.command);if(!c)throw Error('不支持这个官方功能。');
    const args=[...c.id.split(' '),'--output=json'],files=[],preview={};let stdin='';
    if(input.raw!==undefined){
      if(!c.raw)throw Error('此功能请使用表单和文件选择器。');
      const raw=objectJSON(input.raw);
      // CLI --data also validates the documented schema. Never allow local-file syntax in JSON.
      function inspect(v){if(Array.isArray(v))return v.forEach(inspect);if(v&&typeof v==='object'){for(const[k,x]of Object.entries(v)){if(/^(?:file|image|video|audio_data|Code|text_file)$/i.test(k))throw Error('文件必须通过文件选择器上传。');if(secretKey.test(k))throw Error('认证信息由应用管理，不能作为业务参数传入。');if(/^(?:biz_id|BizId)$/.test(k)&&!['comment','format','im_doppe_single_chat'].includes(x))throw Error('不支持这个分身场景。');if(c.id==='avatar message send'&&k==='biz_id'&&x!=='format')throw Error('主动消息仅支持 AI 聊天。');inspect(x);}}else if(typeof v==='string'&&(v.startsWith('@')||v==='-'))throw Error('JSON 中不能引用本机文件或标准输入。');}
      inspect(raw);
      if(c.id==='high-code-avatar publish start'&&!safeURL(raw.CodeArtifactURL))throw Error('代码包必须是官方上传或查询返回的 HTTPS 地址。');
      stdin=input.raw;args.push('--data=-');preview.JSON=input.raw;
    }else{
      const fields=input.fields||{};if(!fields||typeof fields!=='object'||Array.isArray(fields))throw Error('参数格式无效。');
      for(const key of Object.keys(fields))if(!c.fields.some(f=>f.name===key))throw Error('含有不支持的参数。');
      for(const f of c.fields){
        const v=fields[f.name];if(v===undefined||v===''){if(f.required)throw Error('请填写'+f.label+'。');continue;}
        let value=v;
        if(f.type==='file'){
          const u=uploads.get(v);if(!u||u.kind!==f.fileType)throw Error('请重新选择'+f.label+'。');
          if(await digest(u.path)!==u.sha256)throw Error('上传文件已变化，请重新选择。');
          files.push({...u});value=(f.name==='audio-data'?'@':'')+u.path;preview[f.label]=`${u.name} · ${u.size} 字节 · SHA256 ${u.sha256}`;
          if(f.name==='text-file')preview['将发表的完整正文']=await readFile(u.path,'utf8');
        }else{
          if(f.type==='boolean'&&typeof v!=='boolean')throw Error(f.label+'必须为开关值。');
          if(f.type==='integer'&&!/^-?\d+$/.test(String(v)))throw Error(f.label+'必须为整数。');
          if(typeof v!=='string'&&typeof v!=='boolean')throw Error(f.label+'格式无效。');
          if(String(v).length>65536||String(v).includes('\0'))throw Error(f.label+'内容过长或含无效字符。');
          if(f.options&&!f.options.includes(String(v)))throw Error(f.label+'不在允许选项内。');
          if(f.type==='json')objectJSON(v);
          if(f.name==='code-artifact-url'&&!safeURL(v))throw Error('代码包必须是官方上传或查询返回的 HTTPS 地址。');
          preview[f.label]=v;
        }
        args.push(`--${f.name}=${value}`);
      }
      if(c.id==='avatar agreement confirm'&&fields.agreed!==true)throw Error('请先阅读并明确同意官方返回的协议。');
      if(c.id.startsWith('comment ')&&c.write&&(!fields.text&&!fields['text-file']||fields.text&&fields['text-file']))throw Error('请填写评论正文或选择文字文件，不能同时使用两者。');
      if(c.id==='video publish'&&(!fields.file&&!fields['video-id']||fields.file&&fields['video-id']))throw Error('请选择视频文件或填写已上传的视频 ID，不能同时使用两者。');
      if(c.id==='avatar voice create'){
        const u=uploads.get(fields['audio-data']),format=fields['audio-format']||'m4a';
        if(u&&extname(u.path)!=='.'+format)throw Error('录音格式必须与文件后缀一致。');
      }
      if(c.id==='video upload'||c.id==='video publish')args.push('--retries=0');
    }
    return {command:c.id,label:c.label,write:c.write,args,input:stdin,files,preview,fields:input.raw===undefined?{...(input.fields||{})}:null};
  }
  async function execute(plan,turn){
    cancelled(turn);
    for(const u of plan.files){if(!uploads.has(u.id)||await digest(u.path)!==u.sha256)throw Error('确认后的文件已变化，请重新确认。');cancelled(turn);}
    const args=[...plan.args,...(plan.write?['--yes']:[])];
    const response=await call(args,plan.input,turn,async(primary,signal)=>{
      if(!canUseCreator(plan.command,primary))return {...primary,source:'cli'};
      if(!plan.fields)return {...primary,source:'cli',fallbackBlocked:'网页备用通道只接受表单参数，请关闭完整 JSON 模式。'};
      cancelled(turn);
      for(const file of plan.files)if(await digest(file.path)!==file.sha256)throw Error('文件已变化，未转交网页上传。');
      let replyText=plan.fields.text;
      const textFile=plan.files.find(f=>f.kind==='text');
      if(plan.command==='comment reply'&&textFile)replyText=await readFile(textFile.path,'utf8');
      const secondary=await creator.execute({...plan,replyText},{signal,expectedAccount:plan.creatorAccount});
      cancelled(turn);
      return {...secondary,source:'creator-web',attempts:[{source:'cli',ok:false,error:primary.error},{source:'creator-web',ok:secondary.ok,error:secondary.error}]};
    });
    lastResult={command:plan.command,at:new Date(now()).toISOString(),...redact(response,root)};
    if(response.error?.code==='AUTH_REQUIRED'){account={...account,phase:'expired',verified:false};revision++;plans.clear();}
    return lastResult;
  }
  async function prepare(input){
    const turn=generation;if(active)throw Error('请先等待当前操作结束。');const plan=await build(input);cancelled(turn);
    if(!plan.write)return execute(plan,turn);
    const local=await accountStatus();
    cancelled(turn);
    let creatorState=creator.status?.();
    const cliIdentity=!!local.account.openId&&['local','expired'].includes(local.account.phase);
    if(creatorCommands.has(plan.command)&&!cliIdentity&&creatorState?.phase!=='verified'){
      await creatorControl('check');cancelled(turn);creatorState=creator.status();
    }
    const creatorAccount=creatorCommands.has(plan.command)&&creatorState?.phase==='verified'?creatorState.account:null;
    if(!cliIdentity&&!creatorAccount)throw Error('请先登录官方账号或检查备用网页账号，再确认写入。');
    if(creatorCommands.has(plan.command)){
      plan.preview['执行顺序']='先官方 CLI；明确拒绝后使用创作者网页。超时或结果不明不自动转交。';
      plan.preview['备用网页账号']=creatorAccount?creatorAccount.nickname+'（'+creatorAccount.uid+'）':'未核验；若 CLI 失败将要求先登录网页';
      if(plan.command==='video upload')plan.preview['上传范围']='只上传，不发布；网页通道会保留编辑页，不保证已保存草稿。';
    }
    expire();if(plans.size>8)plans.clear();
    const id=randomUUID(),expiresAt=now()+5*60*1000;
    plans.set(id,{...plan,expiresAt,revision,openId:account.openId,creatorAccount});
    return {confirmation:{id,label:plan.label,account:account.openId,expiresAt,preview:plan.preview}};
  }
  async function confirm(id){
    const turn=generation;expire();const plan=plans.get(id);if(!plan)throw Error('确认单已失效或已执行，请先核对结果。');
    plans.delete(id); // Consume before any await: a double click must never publish twice.
    if(plan.revision!==revision)throw Error('账号状态已变化，请重新确认。');
    await accountStatus();if(account.openId!==plan.openId)throw Error('账号已变化，请重新确认。');
    return execute(plan,turn);
  }
  return {catalog,resource,status,accountStatus,login,cancelLogin,logout,prepare,confirm,addFile,removeFile,
    async creatorLogin(){return creatorControl('openLogin');},
    async creatorCheck(){return creatorControl('check');},
    async creatorClose(){return creatorControl('close');},
    async qr(){expire();if(!qr)throw Error('二维码已失效。');return qr.image;},
    async install(){if(active)throw Error('请先结束当前操作。');await init();return resource.install();},
    cancel(){generation++;active?.controller.abort();resource.cancel();return {ok:true};},
    async close(){closed=true;generation++;const pending=active;pending?.controller.abort();qr=null;plans.clear();await Promise.all([pending?.done,resource.close(),creator.close()]);await rm(join(root,'uploads'),{force:true,recursive:true});}
  };
}
