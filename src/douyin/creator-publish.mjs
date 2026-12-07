// Operate the fresh first-party upload editor; never synthesize a signature or replay a publish.
import {setTimeout as delay} from 'node:timers/promises';
const origin='https://creator.douyin.com';
const publishPath='/web/api/media/aweme/create_v2/';
const fail=(code,message)=>Object.assign(Error(message),{code});
const publicLabel=/^(?:公开(?:\s*[（(·，].*)?|所有人可见)$/;
const audienceLabel=/^(?:谁可以看(?:这个作品|我的作品)?|谁可以观看|可见范围|作品可见范围|观看权限|作品可见性|隐私设置|权限设置)[：:]?$/;
export function uploadTitle(file,title){
 const value=String(title||file?.name?.replace(/\.[^.]+$/,'')||'').trim();
 if(!value)throw fail('CREATOR_INVALID_INPUT','请填写作品标题或使用有名称的视频文件。');
 if(title&&[...value].length>30)throw fail('CREATOR_INVALID_INPUT','作品标题最多 30 字。');
 return [...value].slice(0,30).join('');
}
async function audience(page){
 const group=page.getByRole('radiogroup',{name:audienceLabel}).or(page.getByRole('group',{name:audienceLabel})).filter({visible:true});
 if(await group.count()===1)return group;
 let field=page.getByText(audienceLabel).filter({visible:true});
 if(await field.count()!==1)throw fail('CREATOR_PUBLIC_REQUIRED','无法确认作品可见范围，未发布。');
 for(let i=0;i<4;i++){
  field=field.locator('..');
  if(await field.evaluate(e=>['BODY','HTML','MAIN','FORM'].includes(e.tagName)))break;
  if(await field.locator('label,[role=radio],[role=option],[role=combobox],button[aria-haspopup]').count())return field;
 }
 throw fail('CREATOR_PUBLIC_REQUIRED','无法确认作品可见范围，未发布。');
}
async function isPublic(field){
 const selected=field.locator('label:has(input[type=radio]:checked),[role=radio][aria-checked=true],label.semi-radio-checked,[role=combobox],button[aria-haspopup]').filter({hasText:publicLabel,visible:true});
 return await selected.count()===1;
}
export async function publishUploadedVideo(page,{videoId,title,signal,check,verify,parseJSON}){
 const field=await audience(page);
 if(!await isPublic(field)){
  let option=field.locator('label,[role=radio],[role=option]').filter({hasText:publicLabel,visible:true});
  if(await option.count()!==1){
   const trigger=field.locator('[role=combobox],button[aria-haspopup]').filter({visible:true});
   if(await trigger.count()!==1)throw fail('CREATOR_PUBLIC_REQUIRED','无法选择作品公开范围，未发布。');
   await trigger.click({timeout:5000});await option.first().waitFor({state:'visible',timeout:3000});
  }
  if(await option.count()!==1)throw fail('CREATOR_PUBLIC_REQUIRED','公开选项不明确，未发布。');
  await option.click({timeout:5000});
 }
 if(!await isPublic(field))throw fail('CREATOR_PUBLIC_REQUIRED','作品没有选中公开，未发布。');
 const input=page.locator('input[placeholder*="作品标题"],input[placeholder*="添加标题"],[data-e2e="title-input"] input').filter({visible:true});
 if(await input.count()!==1)throw fail('CREATOR_SCHEMA_CHANGED','作品标题输入框已变化，未发布。');
 await input.fill(title,{timeout:5000});
 const submit=page.getByRole('button',{name:/^(发布|发布作品)$/}).filter({visible:true});
 if(await submit.count()!==1)throw fail('CREATOR_SCHEMA_CHANGED','发布按钮不明确，未发布。');
 const readyUntil=Date.now()+90000;
 while(!await submit.isEnabled()){
  signal?.throwIfAborted();await check();
  if(await page.getByText(/^(上传失败|转码失败|视频处理失败)$/).filter({visible:true}).count())throw fail('CREATOR_UPLOAD_FAILED','视频处理失败，未发布。');
  if(Date.now()>=readyUntil)throw fail('CREATOR_PUBLISH_NOT_READY','视频处理尚未完成，未提交发布。');
  await delay(400,undefined,{signal});
 }
 await verify();signal?.throwIfAborted();
 if(new URL(page.url()).origin!==origin||!await isPublic(field)||await input.inputValue()!==title)throw fail('CREATOR_PUBLIC_REQUIRED','发布前内容或公开范围发生变化，已停止。');
 const session=await page.context().newCDPSession(page),accepted=new WeakSet();let sent=false,active=true,settle,timer;
 const receipt=new Promise(resolve=>{settle=resolve;});
 const matches=url=>url.pathname.startsWith('/web/api/media/aweme/create');
 const authorize=async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='OPTIONS'&&url.origin===origin)return route.fallback();
  if(!active||sent)return route.abort('blockedbyclient');
  let body;try{body=req.postDataJSON();}catch{}
  const common=body?.item?.common;
  if(req.method()!=='POST'||url.origin!==origin||url.pathname!==publishPath||req.redirectedFrom()||new URL(req.frame().url()).origin!==origin||!common||common.visibility_type!==0||common.video_id!==videoId||common.item_title!==title||common.media_type!==4||common.timing!==0){
   settle({error:fail('CREATOR_PUBLISH_BLOCKED','发布请求与本次视频或公开范围不一致，已阻止。')});return route.abort('blockedbyclient');
  }
  try{await verify();signal?.throwIfAborted();}catch(e){settle({error:e});return route.abort('blockedbyclient');}
  if(!active||sent)return route.abort('blockedbyclient');
  sent=true;accepted.add(req);await route.fallback();
 };
 const observe=async response=>{
  if(!accepted.has(response.request()))return;
  try{
   const body=parseJSON(await response.text());
   if(response.status()!==200||body.status_code!==0)throw fail('WRITE_OUTCOME_UNKNOWN','发布未取得有效回执，请先在抖音核对，不会重发。');
   const id=String(body.item_id??body.aweme_id??body.data?.item_id??body.data?.aweme_id??'');
   if(!/^[1-9]\d{7,23}$/.test(id))throw fail('WRITE_OUTCOME_UNKNOWN','发布响应没有作品 ID，请先在抖音核对，不会重发。');
   settle({id});
  }catch(e){settle({error:e.code?e:fail('WRITE_OUTCOME_UNKNOWN','发布回执无法识别，请先在抖音核对，不会重发。')});}
 };
 session.on('Fetch.requestPaused',e=>{void session.send(e.responseStatusCode>=300&&e.responseStatusCode<400?'Fetch.failRequest':'Fetch.continueRequest',e.responseStatusCode>=300&&e.responseStatusCode<400?{requestId:e.requestId,errorReason:'BlockedByClient'}:{requestId:e.requestId}).catch(()=>{});});
 await session.send('Fetch.enable',{patterns:[{urlPattern:'*://*/web/api/media/aweme/create*',requestStage:'Response'}]});
 await page.route(matches,authorize);page.on('response',observe);
 // The route remains on a retained editor, so a delayed page retry cannot publish again.
 page.once('close',()=>{void session.detach().catch(()=>{});});
 const abort=()=>settle({error:fail(sent?'WRITE_OUTCOME_UNKNOWN':'OPERATION_ABORTED',sent?'发布可能已提交，已停止，不会重发。':'已取消，未发布。')});
 signal?.addEventListener('abort',abort,{once:true});
 try{
  signal?.throwIfAborted();
  timer=setTimeout(()=>settle({error:fail(sent?'WRITE_OUTCOME_UNKNOWN':'CREATOR_PUBLISH_NOT_SENT',sent?'没有取得发布回执，请先在抖音核对，不会重发。':'平台未发出发布请求，请检查编辑页中的必填项。')}),20000);
  await submit.click({timeout:10000});
  const result=await receipt;if(result.error)throw result.error;
  return {id:result.id,published:true,visibility:'public',publicationStatus:'submitted',url:'https://www.douyin.com/video/'+result.id,note:'已提交公开发布；是否已对外可见仍以抖音审核结果为准。'};
 }catch(e){
  if(sent&&e.code!=='WRITE_OUTCOME_UNKNOWN')throw fail('WRITE_OUTCOME_UNKNOWN','发布可能已提交，结果未确认，不会重发。');
  throw e;
 }finally{active=false;clearTimeout(timer);signal?.removeEventListener('abort',abort);page.off('response',observe);}
}
