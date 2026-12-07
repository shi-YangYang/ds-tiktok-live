import {chromium} from 'playwright-core';
import {randomUUID} from 'node:crypto';
import {videoPath} from './video-files.mjs';
import {findBrowser} from '../live/room.mjs';
// Research browser is separate from both the offline renderer and live/CLI profiles.
export function makeVideoBrowser(project,{signal,browserPath=findBrowser()}={}){
  let browser,page,starting,closing;
  async function close(){
    if(closing)return closing;
    closing=(async()=>{await starting?.catch(()=>{});await browser?.close();browser=null;page=null;})().finally(()=>{closing=null;});return closing;
  }
  const aborted=()=>void close().catch(()=>{});signal?.addEventListener('abort',aborted,{once:true});
  async function ready(){
    if(signal?.aborted)throw Error('任务已取消。');
    if(!page){
      if(!browserPath)throw Error('请先安装 Chrome 或 Edge。');
      starting=(async()=>{browser=await chromium.launch({executablePath:browserPath,headless:true,chromiumSandbox:true});
        const context=await browser.newContext({acceptDownloads:false});page=await context.newPage();page.setDefaultTimeout(30000);
      })();try{await starting;}finally{starting=null;}
    }
    if(signal?.aborted){await close();throw Error('任务已取消。');}return page;
  }
  async function snapshot(p){return {url:p.url(),title:await p.title(),...await p.evaluate(()=>({text:document.body?.innerText||'',controls:[...document.querySelectorAll('a,button,input,textarea,select,[role="button"]')].map(e=>({tag:e.tagName.toLowerCase(),text:(e.innerText||e.getAttribute('aria-label')||e.getAttribute('placeholder')||'').trim(),id:e.id||undefined,name:e.getAttribute('name')||undefined,href:e.getAttribute('href')||undefined,type:e.getAttribute('type')||undefined}))}))};}
  return {async execute(args){
    if(args.action==='close'){await close();return {closed:true};}
    const p=await ready();
    switch(args.action){
      case 'open':{const url=new URL(args.url);if(!['http:','https:'].includes(url.protocol))throw Error('浏览器地址须为 HTTP 或 HTTPS。');await p.goto(url.href,{waitUntil:'domcontentloaded'});break;}
      case 'snapshot':break;
      case 'click':await p.locator(args.selector).click();break;
      case 'fill':await p.locator(args.selector).fill(args.text);break;
      case 'press':await p.locator(args.selector||'body').press(args.key);break;
      case 'evaluate':return {value:await p.evaluate(args.script)};
      case 'screenshot':{const name='assets/browser-'+randomUUID().slice(0,8)+'.png';await p.screenshot({path:await videoPath(project,name,{write:true}),fullPage:true});return {path:name,url:p.url()};}
      default:throw Error('未知浏览器操作。');
    }
    return snapshot(p);
  },async close(){signal?.removeEventListener('abort',aborted);await close();}};
}
