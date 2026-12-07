import {spawn} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rm,realpath,stat,chmod} from 'node:fs/promises';
import {join,resolve,extname,relative,isAbsolute} from 'node:path';
import {issue,watchPage,rateLimited} from './watch-douyin.mjs';
import catalog from './official-cli-catalog.json' with {type:'json'};
import {makeCreatorWeb} from './creator-web.mjs';
import {uploadTitle} from './creator-publish.mjs';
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
  const uploads=new Map(),plans=new Map();let watchPair='';
  async function init(){
    if(!initialized)initialized=(async()=>{await prepareOfficialHome(root);await rm(join(root,'uploads'),{recursive:true,force:true});await mkdir(join(root,'uploads'),{mode:0o700});})();
    return initialized;
  }
  const cancelled=turn=>{if(closed||turn!==generation)throw Error('操作已取消；如涉及写入，请先核对实际结果。');};
  async function call(args,input='',turn=generation,after,guard,parentSignal,runnerSettled){
    await init();cancelled(turn);if(active||resource.state.phase==='downloading')throw Error('已有操作进行中，请等待或取消。');
    let finished;const op={controller:new AbortController(),label:args.slice(0,4).join(' '),done:new Promise(ok=>{finished=ok;})};active=op;
    const signal=parentSignal?AbortSignal.any([op.controller.signal,parentSignal]):op.controller.signal;
    try{const file=await resource.executable();cancelled(turn);await guard?.();cancelled(turn);signal.throwIfAborted();let response;try{response=await runner(file,args,{env:officialEnvironment(root),cwd:root,input,signal,timeout:args.includes('upload')?10*60*1000:90000});}finally{runnerSettled?.();}cancelled(turn);return after?await after(response,signal,file):response;}
    finally{if(active===op)active=null;finished();}
  }
  async function creatorControl(method,beforeRead){
    await init();if(active||closed)throw Error('请先结束当前操作。');
    let finished;const op={controller:new AbortController(),label:'creator '+method,done:new Promise(ok=>{finished=ok;})};active=op;
    const turn=generation;
    try{
      if(method==='close'){revision++;plans.clear();}
      const result=await creator[method](op.controller.signal,beforeRead);cancelled(turn);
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
        if(!(c.id==='video upload'&&f.name==='title'))args.push(`--${f.name}=${value}`);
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
    const publishTitle=c.id==='video upload'?uploadTitle(files.find(f=>f.kind==='video'),input.fields?.title):undefined;
    if(publishTitle){preview['作品标题']=publishTitle;preview['发布范围']='公开（所有人可见）；上传完成后自动提交发布';}
    return {command:c.id,label:c.label,write:c.write,args,input:stdin,files,preview,publishTitle,fields:input.raw===undefined?{...(input.fields||{})}:null};
  }
  async function execute(plan,turn){
    cancelled(turn);
    for(const u of plan.files){if(!uploads.has(u.id)||await digest(u.path)!==u.sha256)throw Error('确认后的文件已变化，请重新确认。');cancelled(turn);}
    const args=[...plan.args,...(plan.watchProbe?['--dry-run']:plan.write?['--yes']:[])];
    const response=await call(args,plan.input,turn,async(primary,signal,file)=>{
      let publishRefused=false,uploadAttempt;
      if(plan.command==='video upload'&&primary.ok){
        const d=primary.data?.data??primary.data,videoId=d?.video?.video_id??d?.video_id;
        if(typeof videoId!=='string'||!videoId||d.error_code!=null&&d.error_code!==0)return {ok:false,source:'cli',error:{code:'UPLOAD_RECEIPT_INVALID',message:'没有取得有效上传 ID，未提交发布。'}};
        uploadAttempt={source:'cli',step:'upload',ok:true};
        cancelled(turn);signal.throwIfAborted();
        const auth=await runner(file,['auth','status'],{env:officialEnvironment(root),cwd:root,signal,timeout:90000});
        cancelled(turn);signal.throwIfAborted();
        if(!auth.ok||!auth.data?.logged_in||auth.data.token_expired||auth.data.open_id!==plan.openId)return {ok:false,source:'cli',error:{code:'CREATOR_ACCOUNT_CHANGED',message:'上传后 CLI 账号或授权已变化，未提交发布。'}};
        primary=await runner(file,['video','publish','--output=json','--data=-','--retries=0','--yes'],{env:officialEnvironment(root),cwd:root,input:JSON.stringify({video_id:videoId,text:plan.publishTitle,private_status:0}),signal,timeout:90000});
        cancelled(turn);
        if(primary.ok){
          const body=primary.data?.data??primary.data,id=body?.item_id;
          if(typeof id!=='string'||!id||body.error_code!=null&&body.error_code!==0)return {ok:false,source:'cli',error:{code:'WRITE_OUTCOME_UNKNOWN',message:'发布可能已提交，但回执无法确认；请在抖音核对，不会重发。'}};
          return {ok:true,source:'cli',data:{uploaded:true,videoId,id,published:true,visibility:'public',publicationStatus:'submitted',note:'已提交公开发布；是否已对外可见仍以抖音审核结果为准。'},attempts:[uploadAttempt,{source:'cli',step:'publish',ok:true}]};
        }
        publishRefused=canUseCreator('video upload',primary)||primary.error?.code==='INVALID_ARGUMENT'&&primary.exitCode===1&&primary.error.message==='unknown command "publish" for "douyin-open-cli video"';
      }
      if(plan.watch&&!primary.ok&&rateLimited(primary))throw issue('WATCH_RATE_LIMIT','平台要求限流，已暂停。');
      if(plan.watchProbe&&!canUseCreator(plan.command,primary))throw issue('WATCH_ROUTE','评论读取与发送通道不一致，未发送，请检查账号。');

      if(plan.watch&&primary.ok&&!plan.watchBinding.openId)throw issue('WATCH_ACCOUNT','CLI 返回了未绑定账号的数据，已暂停。');
      if(plan.watch&&primary.ok&&plan.command==='video list'){
        const key=JSON.stringify([plan.watchBinding.openId,plan.watchBinding.uid]);
        if(watchPair!==key){
          const sample=watchPage({...primary,source:'cli'},'works').items[0];
          if(sample){
            // The same published work cannot belong to two different accounts. No nickname or uid/open-id string matching.
            const proof=await creator.execute({command:'video get',fields:{'video-id':sample.id},files:[],beforeRead:plan.beforeRead},{expectedAccount:plan.creatorAccount,signal});
            plan.watchGuard();
            if(!proof.ok&&['CREATOR_VERIFY_REQUIRED','CREATOR_LOGIN_REQUIRED','WATCH_READ_BUDGET'].includes(proof.error?.code))throw issue(proof.error.code,proof.error.message);
            if(!proof.ok||proof.account?.uid!==plan.creatorAccount.uid||!proof.data?.items?.some(v=>v.id===sample.id))throw issue('WATCH_ACCOUNT','无法确认 CLI 与网页属于同一作品账号，未启用跨通道回复。');
            watchPair=key;
          }
        }
      }
      if(!publishRefused&&!canUseCreator(plan.command,primary))return {...primary,source:'cli'};
      if(!plan.fields)return {...primary,source:'cli',fallbackBlocked:'网页备用通道只接受表单参数，请关闭完整 JSON 模式。'};
      cancelled(turn);
      for(const file of plan.files)if(await digest(file.path)!==file.sha256)throw Error('文件已变化，未转交网页上传。');
      let replyText=plan.fields.text;
      const textFile=plan.files.find(f=>f.kind==='text');
      if(plan.command==='comment reply'&&textFile)replyText=await readFile(textFile.path,'utf8');
      plan.watchGuard?.();
      if(plan.watch&&plan.write&&!plan.watchProbe)await plan.waitCooldown?.();
      const secondary=await creator.execute({...plan,replyText},{signal,expectedAccount:plan.creatorAccount});
      cancelled(turn);
      return {...secondary,source:'creator-web',attempts:[...(uploadAttempt?[uploadAttempt]:[]),{source:'cli',ok:false,error:primary.error},{source:'creator-web',ok:secondary.ok,error:secondary.error}]};
    },async()=>{plan.watchGuard?.();if(plan.watch&&!plan.write)await plan.beforeRead?.(plan.watchSignal);plan.watchGuard?.();if(plan.write&&!plan.watchProbe)plan.watchDispatch?.();},plan.watchSignal,plan.write&&!plan.watchProbe?plan.watchSettled:undefined);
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
      if(plan.command==='video upload')plan.preview['上传范围']='上传后自动公开发布；平台审核期间可能仅自己可见。结果不明时不会重发。';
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
  // Only the internal watcher can use its explicit subscription; manual writes still need a one-shot confirmation.
  async function watchCliAccount(guard,signal){
    const r=await call(['auth','status'],'',generation,undefined,guard,signal),a=r?.data;
    if(r?.ok!==true||typeof a?.logged_in!=='boolean'||(a.logged_in&&!a.token_expired&&!a.open_id))throw issue('WATCH_ACCOUNT','无法核验 CLI 账号，请检查授权。');
    return a.logged_in&&!a.token_expired?String(a.open_id):'';
  }
  async function watchIdentity(){
    const openId=await watchCliAccount();
    const web=await creatorControl('check');
    if(web?.phase!=='verified'||!web.account?.uid)throw issue('WATCH_ACCOUNT','请先检查网页账号，再开启评论值守。');
    return {uid:web.account.uid,nickname:web.account.nickname,openId};
  }
  async function watchCommand(command,fields,{binding,guard,source,cursor,signal,onDispatch,onSettled,waitCooldown,beforeRead}){
    if(!['video list','comment list','comment reply-list','comment reply'].includes(command))throw Error('不支持的值守操作。');
    guard();const turn=generation;
    const openId=await watchCliAccount(guard,signal);guard();
    if(openId!==binding.openId)throw issue('WATCH_ACCOUNT','CLI 账号已改变，请关闭后为新账号重新开启。');
    const p=await build({command,fields});guard();
    const key=JSON.stringify([openId,binding.uid]);
    if(p.write&&source==='cli'&&watchPair!==key)throw issue('WATCH_ACCOUNT','尚未核验 CLI 与网页的作品归属，未发送。');
    if(p.write&&watchPair===key){
      let web;try{web=await creatorControl('check',beforeRead);}catch(e){if(e.code==='WATCH_READ_BUDGET')return {ok:false,source:'creator-web',error:{code:e.code,message:e.message,notDispatched:true}};throw e;}guard();
      if(web?.phase!=='verified'||web.account?.uid!==binding.uid)throw issue('WATCH_ACCOUNT','网页账号与开启值守时不同，未发送。');
    }
    const result=await execute({...p,watch:true,watchDispatch:onDispatch,watchSettled:onSettled,waitCooldown,beforeRead,watchSignal:signal,watchGuard:guard,watchBinding:binding,watchSource:source,
      watchProbe:p.write&&source==='creator-web'&&watchPair!==key,watchCursor:cursor,creatorAccount:{uid:binding.uid}},turn);
    if(result.ok&&result.source==='cli'&&command!=='video list'&&watchPair!==key){
      await watchCommand('video list',{count:'1'},{binding,guard,signal,beforeRead});
      if(watchPair!==key)throw issue('WATCH_ACCOUNT','CLI 评论作者与网页账号未能关联，已暂停。');
    }
    return result;
  }
  // Hold the normal account operation lock for this whole read-only batch. Assess
  // each CLI response independently. Only definite refusals reach a browser tab.
  async function watchReadWindow(rows,{binding,guard,signal,beforeRead}){
    if(!rows.length||rows.length>3||new Set(rows.map(w=>w.id)).size!==rows.length)throw Error('每个窗口最多检查三个不同作品。');
    guard();const turn=generation;
    if(await watchCliAccount(guard,signal)!==binding.openId)throw issue('WATCH_ACCOUNT','CLI 账号已变化，未读取。');
    const plans=await Promise.all(rows.map(w=>build({command:'comment list',fields:{'video-id':w.id,'page-size':'30','page-token':w.cursor}})));
    const result=await call(plans[0].args,'',turn,async(first,opSignal,file)=>{
      const out=[],fallback=[];
      for(let i=0;i<rows.length;i++){
        guard();opSignal.throwIfAborted();
        if(i){await beforeRead?.(opSignal);guard();opSignal.throwIfAborted();}
        const r=i===0?first:await runner(file,plans[i].args,{env:officialEnvironment(root),cwd:root,signal:opSignal,timeout:90000});
        if(!r?.ok&&rateLimited(r))throw issue('WATCH_RATE_LIMIT','平台要求限流，已暂停。');
        if(canUseCreator('comment list',r))fallback.push(i);
        else if(!r?.ok)throw issue(r?.error?.code||'WATCH_API',r?.error?.message||'官方评论查询未完成。');
        else {if(!binding.openId)throw issue('WATCH_ACCOUNT','CLI 返回了未绑定账号的数据。');out[i]={...r,source:'cli'};}
      }
      if(fallback.length){
        guard();opSignal.throwIfAborted();
        const pages=await creator.readWindow(fallback.map(i=>plans[i].fields),{expectedAccount:{uid:binding.uid},signal:opSignal,guard,beforeRead});
        for(let j=0;j<fallback.length;j++)out[fallback[j]]={...pages[j],source:'creator-web'};
      }
      return out;
    },async()=>{guard();await beforeRead?.(signal);guard();},signal);
    guard();
    const key=JSON.stringify([binding.openId,binding.uid]);
    if(result.some(r=>r.source==='cli')&&watchPair!==key){
      await watchCommand('video list',{count:'1'},{binding,guard,signal,beforeRead});
      if(watchPair!==key)throw issue('WATCH_ACCOUNT','无法确认 CLI 与网页的作品归属。');
    }
    return result;
  }
  return {catalog,resource,status,watchIdentity,watchCommand,watchReadWindow,releaseWatchWindow:()=>creator.releaseWatchWindow?.(),accountStatus,login,cancelLogin,logout,prepare,confirm,addFile,removeFile,
    async creatorLogin(){return creatorControl('openLogin');},
    async creatorCheck(){return creatorControl('check');},
    async creatorClose(){return creatorControl('close');},
    async qr(){expire();if(!qr)throw Error('二维码已失效。');return qr.image;},
    async install(){if(active)throw Error('请先结束当前操作。');await init();return resource.install();},
    cancel(){generation++;active?.controller.abort();resource.cancel();return {ok:true};},
    async close(){closed=true;generation++;const pending=active;pending?.controller.abort();qr=null;plans.clear();await Promise.all([pending?.done,resource.close(),creator.close()]);await rm(join(root,'uploads'),{force:true,recursive:true});}
  };
}
