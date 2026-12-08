// App-owned first-party browser, following BigFatFish's creator upload and
// receipt boundary. Public upload-to-publish is covered by one explicit confirmation.
import {mkdir} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {monitorProfile} from '../browser/monitor-profile.mjs';
import {sharedBrowserFor} from '../browser/shared-browser.mjs';
import {findBrowser} from '../live/room.mjs';
import {publishUploadedVideo,uploadTitle} from './creator-publish.mjs';

export const creatorOrigin='https://creator.douyin.com';
const webOrigin='https://www.douyin.com';
const webApiOrigins=new Set([webOrigin,'https://www-hj.douyin.com']);
const replyPath='/aweme/v1/web/comment/publish/';
const manager=creatorOrigin+'/creator-micro/content/manage';
const editor=creatorOrigin+'/creator-micro/content/upload';
const selfPath='/web/api/media/user/info/';
const listPath='/web/api/creator/item/list';
const id=v=>typeof v==='string'&&/^[1-9]\d{7,23}$/.test(v);
const fail=(code,message)=>Object.assign(Error(message),{code});
const problems={
 CREATOR_LOGIN_REQUIRED:'备用网页尚未登录，请打开创作者中心扫码，再检查网页账号。',
 CREATOR_VERIFY_REQUIRED:'抖音要求安全验证，请在已打开的抖音页面手动完成。',
 CREATOR_ACCOUNT_CHANGED:'网页账号已变化，请重新查询并确认操作。',
 CREATOR_NOT_OWN_WORK:'未在当前网页账号的作品列表中找到该作品，未读取评论或发送回复。',
 CREATOR_COMMENT_NOT_FOUND:'未在这条本人作品中找到指定评论，未发送回复。',
 CREATOR_SCHEMA_CHANGED:'网页接口返回格式已变化，未确认成功。',
 WRITE_OUTCOME_UNKNOWN:'请求可能已提交，但没有取得有效回执；请在抖音核对，不会自动重发。'
};
function problem(code){return fail(code,problems[code]||'创作者中心操作未完成。');}
export function parseWebJSON(text){
 return JSON.parse(text.replace(/("(?:\\.|[^"\\])*")|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,(all,s,n)=>s||(!/[.eE]/.test(n)&&!Number.isSafeInteger(Number(n))?JSON.stringify(n):n)));
}
function validBody(body){
 if(!body||typeof body!=='object')throw problem('CREATOR_SCHEMA_CHANGED');
 const code=body.status_code??body.err_no;
 if(code===8||code===401||code===1001)throw problem('CREATOR_LOGIN_REQUIRED');
 if(code!==0)throw fail('CREATOR_API_ERROR','网页接口未确认成功（业务码 '+String(code??'缺失')+'）。');
 return body;
}
export function creatorIdentity(body){
 validBody(body);
 const u=body.user??body.user_info??body.data?.user??body.data?.user_info??body.data;
 const uid=u?.uid??u?.user_id??u?.id;
 if(!id(String(uid??'')))throw problem('CREATOR_LOGIN_REQUIRED');
 return {uid:String(uid),nickname:String(u.nickname??u.nick_name??'抖音账号').slice(0,100)};
}
export function creatorItems(body){
 validBody(body);
 const d=body.data??body,items=d.aweme_list??d.item_list??d.items;
 if(!Array.isArray(items))throw problem('CREATOR_SCHEMA_CHANGED');
 return {items:items.map(v=>{
  const videoId=String(v.aweme_id??v.item_id??v.id??'');
  if(!id(videoId))throw problem('CREATOR_SCHEMA_CHANGED');
  return {id:videoId,title:String(v.desc??v.title??v.description??''),createdAt:v.create_time??null,statistics:v.statistics??v.metrics??{},status:v.status??v.status_value??v.review??null,url:webOrigin+'/video/'+videoId};
 }),cursor:String(d.max_cursor??d.cursor??'0'),hasMore:d.has_more===true||d.has_more===1};
}
export function commentItems(body){
 validBody(body);
 if(![0,1,false,true].includes(body.has_more))throw problem('CREATOR_SCHEMA_CHANGED');
 const entries=body.comments===null&&body.total===0&&[0,false].includes(body.has_more)?[]:body.comments;
 if(!Array.isArray(entries))throw problem('CREATOR_SCHEMA_CHANGED');
 return {items:entries.map(v=>{
  if(!id(String(v.cid??'')))throw problem('CREATOR_SCHEMA_CHANGED');
  const nested=v.reply_to_reply_id;
  return {id:String(v.cid),text:String(v.text??''),createdAt:v.create_time??null,user:String(v.user?.nickname??''),userId:String(v.user?.uid??''),replyCount:v.reply_comment_total??null,replyTo:String(nested&&String(nested)!=='0'?nested:v.reply_id??'0')};
 }),cursor:String(body.cursor??'0'),hasMore:body.has_more===true||body.has_more===1};
}
// The official work-comment response embeds replies. Never treat a truncated
// preview as a complete thread, or an absent reply array as an empty thread.
export function embeddedReplies(parent,{videoId,commentId,cursor='0',count='50'}){
 const total=parent?.reply_comment_total,offset=Number(cursor),size=Number(count);
 const rows=parent?.reply_comment===null&&total===0?[]:parent?.reply_comment;
 if(String(parent?.cid)!==commentId||(parent?.aweme_id!==undefined&&String(parent.aweme_id)!==videoId)||!Number.isSafeInteger(total)||total<0||!Array.isArray(rows)||rows.length>total||
    !Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(size)||size<1||size>50||
    new Set(rows.map(v=>String(v.cid))).size!==rows.length||
    rows.some(v=>String(v.reply_id)!==commentId||(v.aweme_id!==undefined&&String(v.aweme_id)!==videoId)))throw problem('CREATOR_SCHEMA_CHANGED');
 if(offset>rows.length||offset===rows.length&&rows.length<total)throw fail('CREATOR_REPLY_PAGE_UNAVAILABLE','网页仅返回部分回复，不能将未加载部分视为空列表；请在作品页展开回复。');
 const end=Math.min(offset+size,rows.length);
 return commentItems({status_code:0,comments:rows.slice(offset,end),cursor:end,has_more:end<total?1:0});
}
export function replyReceipt(body,{videoId,commentId,text},readback){
 validBody(body);const c=body.comment;
 if(!c||!id(String(c.cid??''))||(c.aweme_id!==undefined&&String(c.aweme_id)!==videoId)||c.text!==text||
    (![c.reply_id,c.reply_to_reply_id].some(v=>String(v)===commentId)||[c.reply_id,c.reply_to_reply_id].some(v=>v!==undefined&&!['','0',commentId].includes(String(v)))))throw problem('WRITE_OUTCOME_UNKNOWN');
 const scoped=readback?.videoId===videoId&&readback?.commentId===commentId&&id(String(readback?.userId??''))&&readback.items?.some(v=>v.id===String(c.cid)&&v.text===text&&v.replyTo===commentId&&v.userId===readback.userId);
 if(c.aweme_id===undefined&&!scoped)throw problem('WRITE_OUTCOME_UNKNOWN');
 return {id:String(c.cid),videoId,commentId,text,submitted:true,verified:true,verifiedBy:c.aweme_id===undefined?'reply-list':'write-receipt'};
}
// Recover only a unique new reply absent from a complete pre-submit snapshot.
export function recoverReply(before,after,{videoId,commentId,text,userId}){
 if(!before||before.hasMore!==false||!Array.isArray(before.items)||!after||after.hasMore!==false||!Array.isArray(after.items))throw problem('WRITE_OUTCOME_UNKNOWN');
 const old=new Set(before.items.map(v=>v.id));
 const matches=after.items.filter(v=>!old.has(v.id)&&id(v.id)&&v.replyTo===commentId&&v.text===text&&v.userId===userId);
 if(matches.length!==1)throw problem('WRITE_OUTCOME_UNKNOWN');
 return {id:matches[0].id,videoId,commentId,text,submitted:true,verified:true,verifiedBy:'new-reply-readback'};
}
// The write receipt and list index are not necessarily visible at the same time.
// Retry only the scoped READ, never the submission, and stop on verification.
export async function settleReply({response,before,args,read,signal,wait=ms=>delay(ms,undefined,{signal})}){
 const unknown=cause=>Object.assign(problem('WRITE_OUTCOME_UNKNOWN'),{causeCode:cause});
 // An explicit success/rejection must not be overwritten by a later read error.
 if(response){try{return replyReceipt(response,args);}catch(e){if(e.code!=='WRITE_OUTCOME_UNKNOWN')throw e;}}
 for(const ms of [0,1200,3000]){
  if(signal?.aborted)throw unknown('OPERATION_ABORTED');
  if(ms){try{await wait(ms);}catch{throw unknown('OPERATION_ABORTED');}}
  let after;
  try{after=await read();}catch(e){
   if(signal?.aborted)throw unknown('OPERATION_ABORTED');
   if(['CREATOR_VERIFY_REQUIRED','CREATOR_LOGIN_REQUIRED','CREATOR_ACCOUNT_CHANGED','WATCH_RATE_LIMIT','WATCH_READ_BUDGET','CREATOR_ACCESS_REFUSED'].includes(e.code))throw unknown(e.code);
  }
  if(response){try{return replyReceipt(response,args,after);}catch(e){if(e.code!=='WRITE_OUTCOME_UNKNOWN')throw e;}}
  try{return recoverReply(before,after,args);}catch(e){if(e.code!=='WRITE_OUTCOME_UNKNOWN')throw e;}
 }
 throw problem('WRITE_OUTCOME_UNKNOWN');
}
// Fixed same-origin paths only. Website cookies and its security runtime remain
// inside this dedicated browser. Non-JSON/challenge responses are not success.
async function pageFetch(page,path,{method='GET',body,signal}={}){
 signal?.throwIfAborted();
 const expectedOrigin=path.startsWith('/web/api/')?creatorOrigin:webOrigin;
 const raw=await page.evaluate(async({path,method,body,expectedOrigin})=>{
  if(location.origin!==expectedOrigin||!path.startsWith('/')||path.startsWith('//'))return {status:0,error:'CREATOR_ACCOUNT_CHANGED'};
  // The public site's native security runtime wraps XHR, not fetch. Use that
  // transport directly; never export cookies or implement/replay a signer.
  if(expectedOrigin==='https://www.douyin.com')return new Promise(resolve=>{
   const xhr=new XMLHttpRequest();let done=false;
   const finish=value=>{if(!done){done=true;clearTimeout(timer);resolve(value);}};
   const timer=setTimeout(()=>{finish({status:0,text:''});try{xhr.abort();}catch{}},20000);
   try{
    xhr.open(method,path);xhr.withCredentials=true;xhr.timeout=20000;
    if(body)xhr.setRequestHeader('Content-Type','application/x-www-form-urlencoded');
    xhr.onload=()=>{try{
     if(!['https://www.douyin.com','https://www-hj.douyin.com'].includes(new URL(xhr.responseURL).origin))return finish({status:0,error:'CREATOR_ACCOUNT_CHANGED'});
     finish({status:xhr.status,text:xhr.responseText.slice(0,8*1024*1024)});
    }catch{finish({status:0,text:''});}};
    xhr.onerror=xhr.ontimeout=xhr.onabort=()=>finish({status:0,text:''});xhr.send(body??null);
   }catch{finish({status:0,text:''});}
  });
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
  try{
   const r=await fetch(path,{method,credentials:'same-origin',redirect:'error',
    headers:body?{'Content-Type':'application/x-www-form-urlencoded'}:undefined,body,signal:ctl.signal});
   return {status:r.status,text:(await r.text()).slice(0,8*1024*1024)};
  }catch{return {status:0,text:''};}finally{clearTimeout(timer);}
 },{path,method,body,expectedOrigin});
 signal?.throwIfAborted();
 if(raw.error)throw problem(raw.error);
 if([403,429,451].includes(raw.status)){
  if(raw.status===429)throw Object.assign(fail(method==='POST'?'WRITE_OUTCOME_UNKNOWN':'WATCH_RATE_LIMIT','平台要求降低请求频率，请稍后再继续。'),{causeCode:'WATCH_RATE_LIMIT'});
  if(await page.locator('#captcha_container:visible,[id^="captcha_container"]:visible,iframe[src*="captcha"]:visible').count())throw problem('CREATOR_VERIFY_REQUIRED');
  if(method==='POST')throw problem('WRITE_OUTCOME_UNKNOWN');
  throw fail('CREATOR_ACCESS_REFUSED','网页请求被拒绝（HTTP '+raw.status+'），未检测到可手动完成的验证。');
 }
 if(raw.status===401)throw problem('CREATOR_LOGIN_REQUIRED');
 if(raw.status!==200)throw problem(method==='POST'?'WRITE_OUTCOME_UNKNOWN':'CREATOR_SCHEMA_CHANGED');
 try{return parseWebJSON(raw.text);}catch{throw problem(method==='POST'?'WRITE_OUTCOME_UNKNOWN':'CREATOR_SCHEMA_CHANGED');}
}
// One bound POST only. Stop redirects at the response, before XHR can resend.
async function guardedReply(page,body,signal,watchGuard,onDispatch){
 const session=await page.context().newCDPSession(page);let sent=false,acceptReceipt;const accepted=new WeakSet();
 const networkReceipt=new Promise(resolve=>{acceptReceipt=resolve;});
 const observe=async response=>{if(accepted.has(response.request())&&response.status()===200){try{acceptReceipt(parseWebJSON(await response.text()));}catch{}}};
 const matches=url=>url.pathname===replyPath;
 const authorize=async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='OPTIONS'&&webApiOrigins.has(url.origin))return route.fallback();
  if(req.method()!=='POST'||!webApiOrigins.has(url.origin)||req.postData()!==body||sent||req.redirectedFrom()||new URL(req.frame().url()).origin!==webOrigin)return route.abort('blockedbyclient');
  try{signal?.throwIfAborted();watchGuard?.();onDispatch?.();}catch{return route.abort('blockedbyclient');}
  sent=true;accepted.add(req);await route.fallback();
 };
 session.on('Fetch.requestPaused',e=>{
  const redirect=e.responseStatusCode>=300&&e.responseStatusCode<400;
  void session.send(redirect?'Fetch.failRequest':'Fetch.continueRequest',redirect?{requestId:e.requestId,errorReason:'BlockedByClient'}:{requestId:e.requestId}).catch(()=>{});
 });
 try{
  await session.send('Fetch.enable',{patterns:[{urlPattern:'*://*/aweme/v1/web/comment/publish/*',requestStage:'Response'}]});
  await page.route(matches,authorize);
  page.on('response',observe);
  return await Promise.race([networkReceipt,pageFetch(page,replyPath+'?aid=6383&device_platform=webapp',{method:'POST',body,signal})]);
 }finally{page.off('response',observe);await page.unroute(matches,authorize).catch(()=>{});await session.detach().catch(()=>{});}
}
export function makeCreatorWeb({runtime,session,launch,browserPath=findBrowser}={}){
 session??=launch?null:sharedBrowserFor(runtime);
 const profile=session?.profile??monitorProfile(runtime),owner=Symbol('creator');let context,landing,contentPage,opening,identity=null,operation=false,retained=null,visibleContext=false,assisted=false,pendingWork=null;
 const readTabs=new Map();let readGate;
 async function request(page,path,options={}){
  // Count explicit automatic work/comment reads, including ownership and readback.
  // Local auth/identity, page assets and writes are not this read budget.
  if((options.method||'GET')==='GET'&&(path.startsWith(listPath)||path.includes('/comment/')))await readGate?.(options.signal);
  return pageFetch(page,path,options);
 }
 const state={phase:'closed',account:null,detail:''};
 function status(){return {...state,account:state.account?{...state.account}:null,uploadOpen:!!retained&&!retained.isClosed(),browserMode:context?(visibleContext?'visible':'headless'):null};}
 async function browser(visible=false){
  if(opening)await opening;
  if(context&&visible&&!visibleContext){
   if(context.hasOtherPages?.()||await hasDraft(contentPage))throw fail('CREATOR_DRAFT_OPEN','作品页有未发送的内容，未自动切换窗口。');
   if(retained&&!retained.isClosed())throw fail('CREATOR_DRAFT_OPEN','后台上传编辑页仍保留。切换窗口须先结束该会话；未保存的编辑内容会丢失，不会自动发布或重传。');
   if(!session){await context.close();context=null;landing=null;contentPage=null;}
  }
  if(context&&(!visible||visibleContext))return context;
  opening=(async()=>{
   const executablePath=browserPath();if(!executablePath)throw fail('CREATOR_BROWSER_MISSING','请安装 Chrome 或 Edge。');
   await mkdir(profile,{recursive:true,mode:0o700});
   const options={executablePath,viewport:{width:1280,height:860}};
   const ctx=session?await session.acquire(owner,{...options,mode:visible?'visible':'inherit',allowModeChange:visible}):await launch(profile,{...options,headless:!visible,serviceWorkers:'block'});
   context=ctx;visibleContext=ctx.mode?ctx.mode==='visible':visible;ctx.on('close',()=>{if(context===ctx){context=null;landing=null;contentPage=null;identity=null;retained=null;assisted=false;Object.assign(state,{phase:'closed',account:null,detail:''});}});
   return ctx;
  })().finally(()=>{opening=null;});
  return opening;
 }
 async function hasDraft(page){
  if(!page||page.isClosed())return false;
  return page.locator('[contenteditable=true],textarea,input[placeholder*="评论"],input[placeholder*="回复"]').filter({visible:true}).evaluateAll(es=>es.some(e=>(e.value??e.innerText??'').replace(/[\s\u200b-\u200d\ufeff]/g,'')));
 }
 async function verificationVisible(page){return !!page&&!page.isClosed()&&await page.locator('#captcha_container:visible,[id^="captcha_container"]:visible,iframe[src*="captcha"]:visible').count()>0;}
 async function gate(page,signal){
  signal?.throwIfAborted();
  if(await verificationVisible(page))throw problem('CREATOR_VERIFY_REQUIRED');
  if(![creatorOrigin,webOrigin].includes(new URL(page.url()).origin))throw problem('CREATOR_LOGIN_REQUIRED');
 }
 async function who(page,signal){
  await gate(page,signal);
  if(new URL(page.url()).origin!==creatorOrigin)throw problem('CREATOR_LOGIN_REQUIRED');
  const user=creatorIdentity(await request(page,selfPath,{signal}));
  identity=user;Object.assign(state,{phase:'verified',account:user,detail:''});return user;
 }
 function checkIdentity(user,expected){if(expected&&user.uid!==expected.uid)throw problem('CREATOR_ACCOUNT_CHANGED');}
 async function creatorPage(ctx){
  if(!landing||landing.isClosed()){
   landing=ctx.pages?.().find(p=>p.url()===manager)??await ctx.newPage();
   if(landing.url()!==manager)await landing.goto(manager,{waitUntil:'domcontentloaded',timeout:30000});
  }
  return landing;
 }
 async function showLogin(){
  // Switching from headless restarts Chromium. Preserve only our own read-only
  // work URL, not verification payloads, cookies or a pending write.
  const previous=pendingWork?webOrigin+'/video/'+pendingWork:!visibleContext&&await verificationVisible(contentPage)?contentPage.url():null;
  const restore=previous&&/^https:\/\/www\.douyin\.com\/video\/[1-9]\d{7,23}$/.test(previous)?previous:null;
  const ctx=await browser(true);
  await creatorPage(ctx);
  if(restore&&(!contentPage||contentPage.isClosed()||contentPage.url()!==restore)){
   if(contentPage&&!contentPage.isClosed())throw fail('CREATOR_DRAFT_OPEN','请先处理当前作品页，未覆盖页面。');
   contentPage=await ctx.newPage();
   await contentPage.goto(restore,{waitUntil:'domcontentloaded',timeout:30000});
  }
  const verificationPage=await verificationVisible(contentPage)?contentPage:await verificationVisible(retained)?retained:await verificationVisible(landing)?landing:null;
  if(verificationPage){
   Object.assign(state,{phase:'verification_required',detail:problems.CREATOR_VERIFY_REQUIRED});
   await verificationPage.bringToFront();return status();
  }
  if(state.phase!=='verified')Object.assign(state,{phase:'login',account:null,detail:'完成后点击「检查登录／验证」。'});
  await (restore?contentPage:landing).bringToFront();return status();
 }
 async function openLogin(){
  if(operation)throw fail('CREATOR_BUSY','请先结束当前操作。');
  operation=true;try{return await showLogin();}finally{operation=false;}
 }
 // No polling or replay: hand off only an explicit account challenge, in the current operation's lock.
 async function handoff(error,signal){
  const reason=[error.code,error.causeCode].find(x=>x==='CREATOR_VERIFY_REQUIRED'||x==='CREATOR_LOGIN_REQUIRED');
  if(!reason||signal?.aborted)return;
  Object.assign(state,{phase:reason==='CREATOR_VERIFY_REQUIRED'?'verification_required':'login_required',detail:problems[reason]});
  if(reason==='CREATOR_LOGIN_REQUIRED')state.account=null;
  const needVisible=!context||!visibleContext;
  try{await showLogin();if(needVisible)assisted=true;}
  catch(openError){state.detail=openError.code?openError.message:'未能打开验证窗口，请手动打开后检查。';}
 }
 async function check(signal,beforeRead){
  if(operation)throw fail('CREATOR_BUSY','请先结束当前操作。');
  operation=true;readGate=beforeRead;
  try{
   const ctx=await browser();
   if(await verificationVisible(contentPage)){
    const hit=/^https:\/\/www\.douyin\.com\/video\/([1-9]\d{7,23})$/.exec(contentPage.url());
    if(hit)pendingWork=hit[1];
    throw problem('CREATOR_VERIFY_REQUIRED');
   }
   if(await verificationVisible(retained))throw problem('CREATOR_VERIFY_REQUIRED');
   // Reuse the login document: polling must never open or navigate another tab.
   await creatorPage(ctx);
   const user=await who(landing,signal);
   if(pendingWork){
    // Checking the manager alone cannot prove that the challenged work page is usable.
    if(!contentPage||contentPage.isClosed()||contentPage.url()!==webOrigin+'/video/'+pendingWork)throw problem('CREATOR_VERIFY_REQUIRED');
    await gate(contentPage,signal);
    const workUser=creatorIdentity(await request(contentPage,'/aweme/v1/web/user/profile/self/?aid=6383&device_platform=webapp',{signal}));
    checkIdentity(workUser,user);
    await own(landing,pendingWork,signal);
    await comments(contentPage,{'video-id':pendingWork,'page-size':'1'},signal);
    pendingWork=null;
   }
   const extraPages=ctx.pages?.().filter(p=>p!==landing&&p!==contentPage&&!p.isClosed());
   if(assisted&&landing.url()===manager&&(!retained||retained.isClosed())&&!extraPages?.length&&!ctx.hasOtherPages?.()&&!(await hasDraft(landing))&&!(await hasDraft(contentPage))){
    await close();assisted=false;Object.assign(state,{phase:'verified',account:user,detail:''});
   }
   return status();
  }catch(e){Object.assign(state,{phase:e.code==='CREATOR_VERIFY_REQUIRED'?'verification_required':e.code==='CREATOR_LOGIN_REQUIRED'?'login_required':'error',account:e.code==='CREATOR_VERIFY_REQUIRED'?state.account:null,detail:e.code?e.message:'网页账号暂未确认。'});await handoff(e,signal);throw e;}
  finally{operation=false;readGate=undefined;}
 }
 async function list(page,{count='20',cursor='0'}={},signal){
  if(!/^\d+$/.test(String(count))||+count<1||+count>50||!/^\d+$/.test(String(cursor)))throw fail('CREATOR_INVALID_INPUT','每页 1–50 条，分页游标须为非负整数。');
  const q=new URLSearchParams({count:String(count),max_cursor:String(cursor),fields:'metrics,review,play_info'});
  return creatorItems(await request(page,listPath+'?'+q,{signal}));
 }
 async function own(page,videoId,signal){
  if(!id(videoId))throw fail('CREATOR_INVALID_INPUT','请输入本人作品的数字 ID。');
  let cursor='0';
  for(let n=0;n<25;n++){
   const batch=await list(page,{count:'50',cursor},signal),item=batch.items.find(v=>v.id===videoId);
   if(item)return item;
   if(!batch.hasMore||batch.cursor===cursor)break;cursor=batch.cursor;
  }throw problem('CREATOR_NOT_OWN_WORK');
 }
 // Check an entire window against the same owner's catalogue in one traversal.
 async function findOwned(page,targets,signal){
  const remaining=new Set(targets),found=new Map(),visited=new Set();let cursor='0';
  while(remaining.size){
   if(visited.has(cursor))throw fail('WATCH_SCHEMA','本人作品分页没有前进。');visited.add(cursor);
   const pg=await list(page,{count:'50',cursor},signal);
   for(const v of pg.items)if(remaining.delete(v.id))found.set(v.id,v);
   if(!pg.hasMore)break;cursor=pg.cursor;
  }
  return found;
 }
 async function comments(page,fields,signal){
  const cursor=String(fields['page-token']||'0'),count=String(fields['page-size']||'20');
  if(!/^\d+$/.test(cursor)||!/^\d+$/.test(count)||+count<1||+count>50)throw fail('CREATOR_INVALID_INPUT','评论分页游标须为非负整数，每页不超过 50 条。');
  await gate(page,signal);
  if(fields['comment-id']){
   if(!id(fields['comment-id']))throw fail('CREATOR_INVALID_INPUT','请输入这条作品中的评论 ID。');
   // Read the real reply page, not the truncated preview embedded in the top-level list.
   // Credentials stay in the shared creator document; this path never submits a reply.
   const home=await creatorPage(context);
   await gate(home,signal);
   const q=new URLSearchParams({item_id:fields['video-id'],comment_id:fields['comment-id'],cursor,count,channel_id:'618',app_id:'2906',aid:'2906',device_platform:'webapp'});
   let body;
   try{body=await request(home,'/web/api/third_party/aweme/api/comment/read/aweme/v1/web/comment/list/reply/?'+q,{signal});}
   catch(e){await gate(home,signal);await gate(page,signal);throw e;}
   await gate(home,signal);await gate(page,signal);
   const batch=commentItems(body),rows=body.comments??[];
   if(rows.some(v=>String(v.reply_id)!==fields['comment-id']||(v.aweme_id!==undefined&&String(v.aweme_id)!==fields['video-id']))||
      new Set(batch.items.map(v=>v.id)).size!==rows.length||!/^\d+$/.test(batch.cursor)||
      (batch.hasMore&&batch.cursor===cursor))throw problem('CREATOR_SCHEMA_CHANGED');
   return batch;
  }
  const q=new URLSearchParams({device_platform:'webapp',aid:'6383',channel:'channel_pc_web',aweme_id:fields['video-id'],cursor,count,item_type:'0'});
  let body;
  try{body=await request(page,'/aweme/v1/web/comment/list/?'+q,{signal});}
  catch(e){await gate(page,signal);throw e;}
  await gate(page,signal);return commentItems(body);
 }
 async function upload(page,file,signal,expected,publishTitle){
  if(!file||file.kind!=='video')throw fail('CREATOR_INVALID_INPUT','网页上传需要本机视频文件。');
  if(retained&&!retained.isClosed())throw fail('CREATOR_DRAFT_OPEN','上次上传的编辑页仍开着，请先处理它，避免覆盖草稿。');
  const uploads=[];
  const observe=async r=>{
   try{
    const url=new URL(r.url());
    if(r.status()!==200||r.request().method()!=='POST'||!/(?:^|\.)(?:douyinvod.com|volcvod.com|bytedanceapi.com)$/.test(url.hostname)||
       !/^CommitUpload/.test(url.searchParams.get('Action')||''))return;
    const d=await r.json(),s=d.Result?.Results?.[0]?.Vid??d.Result?.Vid;
    if(!d.ResponseMetadata?.Error&&typeof s==='string'&&s)uploads.push(s);
   }catch{}
  };
  await page.goto(editor,{waitUntil:'domcontentloaded',timeout:30000});await gate(page,signal);await who(page,signal).then(u=>checkIdentity(u,expected));
  const picker=page.locator('input[type=file][accept*="video" i],input[type=file][accept*="mp4" i]');
  await picker.first().waitFor({state:'attached',timeout:12000});
  if(await picker.count()!==1||await picker.evaluate(e=>(e.files?.length??0)!==0))throw fail('CREATOR_DRAFT_OPEN','上传页不是空白编辑页，已停止。');
  const existing=page.locator('input[placeholder*="作品标题"],input[placeholder*="添加标题"],[data-e2e="title-input"] input,[contenteditable=true],textarea').filter({visible:true});
  if(await existing.evaluateAll(es=>es.some(e=>(e.value??e.innerText??'').trim()))||await page.locator('[data-e2e="video-preview"] video[src],video[controls][src^="blob:"]').count()){
   retained=page;throw fail('CREATOR_DRAFT_OPEN','检测到已有编辑内容，未覆盖或发布该草稿。');
  }
  page.on('response',observe);
  try{
   retained=page; // Keep this editor even on a timeout: it may contain an upload.
   await picker.setInputFiles(file.path,{timeout:10000});
   const end=Date.now()+90000;
   while(!uploads.length&&Date.now()<end){
    signal?.throwIfAborted();await gate(page,signal);
    if(await page.getByText(/^(上传失败|转码失败|视频处理失败)$/).filter({visible:true}).count())throw fail('CREATOR_UPLOAD_FAILED','创作者中心提示上传失败，编辑页已保留。');
    await new Promise(r=>setTimeout(r,250));
   }
   if(!uploads.length)throw problem('WRITE_OUTCOME_UNKNOWN');
   await page.waitForFunction(()=>!!document.querySelector('input[placeholder*="作品标题"],input[placeholder*="添加标题"],[data-e2e="title-input"] input'),{},{timeout:90000});
   await gate(page,signal);await who(page,signal).then(u=>checkIdentity(u,expected));
   const title=page.locator('input[placeholder*="作品标题"],input[placeholder*="添加标题"],[data-e2e="title-input"] input').filter({visible:true});
   if(await title.count()!==1)throw problem('CREATOR_SCHEMA_CHANGED');
   // Editor + official upload receipt, not a local file-picker echo.
   if(!uploads.length)throw problem('WRITE_OUTCOME_UNKNOWN');
   const videoId=uploads.at(-1);
   const publication=await publishUploadedVideo(page,{videoId,title:uploadTitle(file,publishTitle),signal,parseJSON:parseWebJSON,check:()=>gate(page,signal),
    verify:async()=>{await gate(page,signal);await who(page,signal).then(u=>checkIdentity(u,expected));}});
   retained=null;
   return {uploaded:true,videoId,name:file.name,...publication};
  }finally{page.off('response',observe);}
 }
 async function releaseWatchWindow(){
  let kept=false;
  for(const [id,p] of readTabs){
   if(!p.isClosed()&&visibleContext&&await hasDraft(p)){kept=true;continue;}
   if(!p.isClosed())await p.close();
   readTabs.delete(id);
  }
  if(kept)throw fail('CREATOR_DRAFT_OPEN','检测页有未发送内容，已保留；请处理后再继续。');
 }
 // A batch has up to three work tabs in one existing browser context, not three
 // profiles/windows. Keep all navigation and polling outside the writer tab.
 async function readWindow(fields,{expectedAccount,signal,guard,beforeRead}){
  if(operation)throw fail('CREATOR_BUSY','请先结束当前操作。');
  if(!fields.length||fields.length>3||!expectedAccount?.uid||fields.some(f=>!id(f['video-id'])))throw fail('CREATOR_INVALID_INPUT','无效的只读窗口。');
  operation=true;readGate=beforeRead;const out=[],stop=new AbortController(),batchSignal=AbortSignal.any([signal,stop.signal]);let fault,challenged;
  try{
   const ctx=await browser(),home=await creatorPage(ctx);
   const verify=async()=>checkIdentity(await who(home,batchSignal),expectedAccount);
   await verify();guard();
   // Release the previous writer page only if it is idle; never replace a draft or a challenge.
   if(contentPage&&!contentPage.isClosed()){
    if(await verificationVisible(contentPage)){const hit=/^https:\/\/www\.douyin\.com\/video\/([1-9]\d{7,23})$/.exec(contentPage.url());if(hit)pendingWork=hit[1];throw problem('CREATOR_VERIFY_REQUIRED');}
    if(await hasDraft(contentPage))throw fail('CREATOR_DRAFT_OPEN','请先处理当前作品页的未发送内容。');
    await contentPage.close();contentPage=null;
   }
   const owned=await findOwned(home,fields.map(f=>f['video-id']),batchSignal);
   let next=0;
   async function worker(){
    while(!fault&&next<fields.length){
     const i=next++,f=fields[i],work=f['video-id'];
     try{
      guard();batchSignal.throwIfAborted();if(!owned.has(work)){out[i]={ok:false,error:{code:'CREATOR_NOT_OWN_WORK',message:problems.CREATOR_NOT_OWN_WORK}};continue;}
      let page=readTabs.get(work);
      if(!page||page.isClosed()){
       if(!page&&readTabs.size>=3)throw fail('CREATOR_BUSY','只读窗口标签已满。');
       page=await ctx.newPage();readTabs.set(work,page);
       batchSignal.throwIfAborted();await page.goto(webOrigin+'/video/'+work,{waitUntil:'domcontentloaded',timeout:30000});
      }
      if(page.url()!==webOrigin+'/video/'+work)throw problem('CREATOR_ACCOUNT_CHANGED');
      await gate(page,batchSignal);guard();
      const data=await comments(page,f,batchSignal);guard();out[i]={ok:true,data};
     }catch(e){if(!fault){fault=e;challenged=work;stop.abort();}}
    }
   }
   await Promise.all(Array.from({length:Math.min(3,fields.length)},worker));
   if(fault)throw fault;
   await verify();guard();return out;
  }catch(e){
   if(challenged&&['CREATOR_VERIFY_REQUIRED','CREATOR_LOGIN_REQUIRED'].includes(e.code)){
    pendingWork=challenged;const original=readTabs.get(challenged);
    if(visibleContext&&original&&!original.isClosed()){contentPage=original;readTabs.delete(challenged);}
   }
   await releaseWatchWindow();
   await handoff(e,signal);throw e;
  }finally{operation=false;readGate=undefined;}
 }
 async function execute(plan,{signal,expectedAccount}={}){
  if(operation)throw fail('CREATOR_BUSY','创作者中心已有操作正在执行。');
  operation=true;readGate=plan.beforeRead;let page,watchDispatched=false;
  try{
   const ctx=await browser();page=await creatorPage(ctx);
   const abort=()=>{if(page!==retained)void page.close().catch(()=>{});};signal?.addEventListener('abort',abort,{once:true});
   try{
    const user=await who(page,signal);
    if(plan.write&&!expectedAccount)throw fail('CREATOR_CONFIRM_REQUIRED','请先检查网页账号，再重新预览并确认写入。');
    checkIdentity(user,expectedAccount);
    let data;
    const f=plan.fields||{};
    if(plan.command==='video upload'){page=await ctx.newPage();data=await upload(page,plan.files.find(v=>v.kind==='video'),signal,user,plan.publishTitle);}
    else if(plan.command==='video list'){
     if(!plan.watch&&['extra','min-time','max-time','type'].some(k=>f[k]!==undefined&&f[k]!==''))throw fail('CREATOR_UNSUPPORTED_FILTER','网页备用通道不支持 CLI 时间/类型/扩展筛选，请清空这些参数。');
     data=await list(page,{count:f.count,cursor:plan.watchCursor||'0'},signal);
    }
    else{
     const item=plan.watch?(await findOwned(page,[f['video-id']],signal)).get(f['video-id']):await own(page,f['video-id'],signal);
     if(!item)throw problem('CREATOR_NOT_OWN_WORK');
     if(plan.command==='video get')data={items:[item]};
     else{
      if(!contentPage||contentPage.isClosed())contentPage=await ctx.newPage();
      page=contentPage;
      if(page.url()!==webOrigin+'/video/'+item.id){
       if(page.url()!=='about:blank'&&await page.locator('[contenteditable=true],textarea[placeholder*="评论"],textarea[placeholder*="回复"],input[placeholder*="评论"],input[placeholder*="回复"]').filter({visible:true}).evaluateAll(es=>es.some(e=>(e.value??e.innerText??'').replace(/[\s\u200b-\u200d\ufeff]/g,''))))throw fail('CREATOR_DRAFT_OPEN','作品页有未发送的内容，请先处理；未跳转或覆盖草稿。');
       await page.goto(webOrigin+'/video/'+item.id,{waitUntil:'domcontentloaded',timeout:30000});
      }
      await gate(page,signal);
      if(plan.command==='comment list'||plan.command==='comment reply-list')data=await comments(page,f,signal,plan.watch);
      else if(plan.command==='comment reply'){
       // Refuse an arbitrary comment ID. It must appear in this work's thread.
       const target=f['comment-id'];if(!id(target))throw fail('CREATOR_INVALID_INPUT','请输入这条作品中的评论 ID。');
       let cursor='0',found=false;const visited=new Set();
       for(let n=0;plan.watch||n<20;n++){if(visited.has(cursor))throw fail('WATCH_SCHEMA','评论分页没有前进。');visited.add(cursor);const batch=await comments(page,{'video-id':item.id,'page-size':'50','page-token':cursor},signal);
        if(batch.items.some(v=>v.id===target)){found=true;break;}if(!batch.hasMore||batch.cursor===cursor)break;cursor=batch.cursor;
       }
       if(!found)throw problem('CREATOR_COMMENT_NOT_FOUND');
       const body=new URLSearchParams({aweme_id:item.id,reply_id:target,text:plan.replyText||f.text||''});
       if(!body.get('text')||[...body.get('text')].length>500)throw fail('CREATOR_INVALID_INPUT','回复须为 1–500 字。');
       // Same-site self identity must match creator account, immediately before send.
       const web=validBody(await request(page,'/aweme/v1/web/user/profile/self/?aid=6383&device_platform=webapp',{signal}));
       if(String(web.user?.uid)!==user.uid)throw problem('CREATOR_ACCOUNT_CHANGED');
       const scope={'video-id':item.id,'comment-id':target,'page-size':'50'};
       const before=await comments(page,scope,signal,plan.watch);
       if(plan.watch){
        if(before.items.some(v=>v.userId===user.uid))return {ok:true,data:{skipped:'own-reply'},account:user};
        if(before.hasMore||before.items.some(v=>!v.userId))throw fail('WATCH_INCOMPLETE','无法排除本人已回复，未发送。');
       }
       let response;
       await gate(page,signal);plan.watchGuard?.();
       try{response=await guardedReply(page,body.toString(),signal,plan.watchGuard,()=>{plan.watchDispatch?.();watchDispatched=true;});}catch(e){if(e.code!=='WRITE_OUTCOME_UNKNOWN'||e.causeCode==='WATCH_RATE_LIMIT')throw e;}
       const receiptArgs={videoId:item.id,commentId:target,text:body.get('text'),userId:user.uid};
       data=await settleReply({response,before,args:receiptArgs,signal,read:async()=>{
        const batch=await comments(page,scope,signal,plan.watch);
        return {...batch,videoId:item.id,commentId:target,userId:user.uid};
       }});
      }else throw fail('CREATOR_UNSUPPORTED','只有上传、本人作品、评论和回复支持网页备用通道。');
     }
    }
    return {ok:true,data,account:user};
   }finally{signal?.removeEventListener('abort',abort);}
  }catch(e){
   if(page&&page===contentPage&&id(plan.fields?.['video-id'])&&[e.code,e.causeCode].some(c=>c==='CREATOR_VERIFY_REQUIRED'||c==='CREATOR_LOGIN_REQUIRED'))pendingWork=plan.fields['video-id'];
   await handoff(e,signal);
   if(plan.watch&&plan.write&&watchDispatched&&['CREATOR_VERIFY_REQUIRED','CREATOR_LOGIN_REQUIRED','CREATOR_ACCOUNT_CHANGED','WATCH_READ_BUDGET'].includes(e.code))
    return {ok:false,error:{code:'WRITE_OUTCOME_UNKNOWN',message:problems.WRITE_OUTCOME_UNKNOWN,causeCode:e.code}};
   return {ok:false,error:{...(plan.watch&&plan.write&&!watchDispatched?{notDispatched:true}:{}),code:e.code||'CREATOR_FAILED',message:e.code?e.message:'网页操作未完成，请检查登录和编辑页；不会自动重试。',...(e.causeCode?{causeCode:e.causeCode}:{})}};
  }finally{operation=false;readGate=undefined;if(page&&page!==retained&&page!==landing&&page!==contentPage)await page.close().catch(()=>{});}
 }
 async function close(){readTabs.clear();await opening?.catch(()=>{});await context?.close();context=null;landing=null;contentPage=null;retained=null;identity=null;assisted=false;pendingWork=null;Object.assign(state,{phase:'closed',account:null,detail:''});}
 return {status,openLogin,check,execute,readWindow,releaseWatchWindow,close};
}
