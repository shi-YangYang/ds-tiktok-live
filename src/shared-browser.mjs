// One persistent browser owns the app's existing Douyin profile. Consumers
// lease pages, not the whole browser; no cookie export or profile copying.
import {chromium} from 'playwright-core';
import {EventEmitter} from 'node:events';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {monitorProfile} from './monitor-profile.mjs';

const instances=new Map();
const conflict=()=>Object.assign(Error('抖音浏览器正被其他功能使用。切换可见窗口与无头后台前，请先关闭作品网页或断开直播监控；登录态会保留。'),{code:'DOUYIN_BROWSER_MODE_BUSY',display:true});
export function makeSharedBrowser({runtime,profile=monitorProfile(runtime),launch=(dir,options)=>chromium.launchPersistentContext(dir,options)}={}){
 let context=null,mode=null,queue=Promise.resolve();const leases=new Map();
 const sequence=fn=>{const task=queue.then(fn);queue=task.catch(()=>{});return task;};
 function lease(owner,raw){
  const events=new EventEmitter(),pages=new Set();let ended=false,notified=false,closing,pending=0;
  const notify=()=>{if(!notified){notified=true;events.emit('close');}};
  const own=page=>{
   pages.add(page);
   page.on('popup',own);
   page.once('close',()=>{pages.delete(page);if(!ended&&!pages.size&&!pending)void api.close().catch(()=>{});});
   return page;
  };
  const end=()=>{ended=true;leases.delete(owner);pages.clear();notify();};
  const api={
   mode,profile,
   pages:()=>[...pages].filter(p=>!p.isClosed()),
   hasOtherPages:()=>leases.size===1&&raw.pages().some(p=>!pages.has(p)&&p.url()!=='about:blank'),
   newPage(){
    pending++;
    return sequence(async()=>{
     if(ended||context!==raw)throw Error('共享抖音会话已关闭。');
     const page=await raw.newPage();
     if(ended||context!==raw){await page.close();throw Error('共享抖音会话已关闭。');}
     return own(page);
    }).finally(()=>{pending--;});
   },
   newCDPSession:page=>raw.newCDPSession(page),
   on:(name,fn)=>{events.on(name,fn);return api;},
   once:(name,fn)=>{events.once(name,fn);return api;},
   off:(name,fn)=>{events.off(name,fn);return api;},
   close(){
    if(closing)return closing;
    closing=sequence(async()=>{
     if(ended)return;
     ended=true;leases.delete(owner);
     try{
      await Promise.all([...pages].map(p=>p.close().catch(()=>{})));pages.clear();
      if(!leases.size&&context===raw){context=null;mode=null;await raw.close();}
     }finally{notify();}
    });return closing;
   },
   ended:end
  };
  return api;
 }
 function acquire(owner,options={}){
  return sequence(async()=>{
   const requested=options.mode??(options.headless===true?'headless':options.headless===false?'visible':'inherit');
   if(!['visible','headless','inherit'].includes(requested))throw Error('无效的抖音浏览器模式。');
   const wanted=requested==='inherit'?(mode||'headless'):requested;
   if(context&&mode!==wanted){
    // Check all owners before touching any page. The queued handoff cannot
    // race another acquisition between the permission check and browser close.
    if(!options.allowModeChange||leases.size!==1||!leases.has(owner))throw conflict();
    const raw=context;await raw.close();
   }
   if(leases.has(owner))return leases.get(owner);
   if(!context){
    await mkdir(profile,{recursive:true,mode:0o700});
    const {mode:unused,allowModeChange:unusedChange,...launchOptions}=options;
    // page.route cannot guard a write intercepted by a Service Worker. This
    // must hold even when live monitoring creates the shared context first.
    // Only this app-owned browser bypasses OS proxies; system/CLI settings stay unchanged.
    const args=[...new Set([...(launchOptions.args||[]),'--mute-audio','--no-first-run','--no-proxy-server'])];
    const raw=await launch(profile,{...launchOptions,args,acceptDownloads:false,headless:wanted==='headless',serviceWorkers:'block'});context=raw;mode=wanted;
    raw.on('close',()=>{if(context!==raw)return;context=null;mode=null;for(const item of [...leases.values()])item.ended();});
   }
   const item=lease(owner,context);leases.set(owner,item);return item;
  });
 }
 async function close(){
  await sequence(async()=>{
   const raw=context;context=null;mode=null;
   for(const item of [...leases.values()])item.ended();
   if(raw)await raw.close();
  });
 }
 return {profile,acquire,close,status:()=>({open:!!context,mode,owners:leases.size})};
}
export function sharedBrowserFor(runtime){
 const key=resolve(runtime);if(!instances.has(key))instances.set(key,makeSharedBrowser({runtime:key}));return instances.get(key);
}
