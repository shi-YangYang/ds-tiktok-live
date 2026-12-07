// Observe only the read-only current-account request made by the official self
// page. Never construct a request, read credentials, or expose the response body.
const origin='https://www.douyin.com';
export const selfPage=origin+'/user/self';
const selfApi='/aweme/v1/web/user/profile/self/';

function isCurrentAccountResponse(page,response){
  const r=response.request(), u=new URL(response.url());
  return u.origin===origin && !u.username && !u.password && u.pathname===selfApi &&
    r.method()==='GET' && ['fetch','xhr'].includes(r.resourceType()) && r.frame()===page.mainFrame();
}
function selfPath(address){
  const u=new URL(address);
  return u.origin===origin && !u.username && !u.password ? u.pathname.replace(/\/$/,'') : '';
}
function classify(body,path){
  const u=body?.user;
  if(body?.status_code!==0 || !u || typeof u.sec_uid!=='string' ||
     !/^[A-Za-z0-9_-]+$/.test(u.sec_uid) || /^(?:\d+|null|undefined)$/i.test(u.sec_uid) ||
     !(typeof u.uid==='string' ? /^[1-9]\d{0,24}$/.test(u.uid) : Number.isSafeInteger(u.uid)&&u.uid>0))
    return 'unknown';
  return path==='/user/self'||path==='/user/'+u.sec_uid?'verified':'unknown';
}

// Register before navigation: cached pages sometimes issue this request before
// DOMContentLoaded. The only result returned to the caller is a small enum.
export async function checkAccountPage(page,visit,{timeoutMs,signal}){
  signal.throwIfAborted();
  let resolveResult, done=false;
  const result=new Promise(r=>{resolveResult=r;});
  const finish=value=>{if(!done){done=true;resolveResult(value);}};
  const onClose=()=>finish('unknown');
  const onResponse=async response=>{
    try{
      if(done||!isCurrentAccountResponse(page,response))return;
      const path=selfPath(page.url());
      if(!path.startsWith('/user/'))return;
      const status=response.status();
      if(status===401)return finish('guest');
      if([403,407,429,451].includes(status))return finish('denied');
      if(status!==200)return finish('unknown');
      const type=await response.headerValue('content-type');
      if(!/^application\/(?:json|[\w.+-]+\+json)\s*(?:;|$)/i.test(type||''))return finish('unknown');
      // Discard all account fields immediately after checking their shape. Do
      // not log identifiers, headers, request URLs with query strings or errors.
      const state=classify(await response.json(),path);
      finish(path===selfPath(page.url())?state:'unknown');
    }catch{finish('unknown');}
  };
  page.on('response',onResponse);page.once('close',onClose);
  signal.addEventListener('abort',onClose,{once:true});
  const timer=setTimeout(onClose,timeoutMs);
  try{
    const nav=await visit(page,selfPage);
    if(nav==='guest')return 'guest';
    const account=await result;
    signal.throwIfAborted();
    return account;
  }finally{
    finish('unknown');clearTimeout(timer);
    page.off('response',onResponse);page.off('close',onClose);signal.removeEventListener('abort',onClose);
  }
}
