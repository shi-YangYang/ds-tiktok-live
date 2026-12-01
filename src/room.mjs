import { chromium } from 'playwright-core';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
export function roomURL(value) {
  const v=String(value||'').trim();
  if (!/^\d{1,24}$/.test(v) && !/^https:\/\/live\.douyin\.com\//i.test(v)) throw Error('请输入 live.douyin.com 的直播间公开链接或数字房间号');
  const u=new URL(/^\d+$/.test(v)?'https://live.douyin.com/'+v:v);
  if(u.hostname!=='live.douyin.com'||u.port||u.username||u.password||!/^\/\d{1,24}\/?$/.test(u.pathname)) throw Error('请使用独立直播间的数字链接');
  return 'https://live.douyin.com/'+u.pathname.split('/')[1];
}
// Installed inside the reader page. Only visible comment elements, never the network stream.
export function observeChat() {
  if(window.__waveObserver || window!==top) return;
  window.__waveObserver=true;
  const chatBox='#chatroom, [class*="webcast-chatroom___list"], [data-e2e="live-chat-room"]';
  const rowSel='.webcast-chatroom___item, [class*="webcast-chatroom___item-wrapper"], [data-e2e="chat-message"], [data-e2e="live-chat-message"]';
  const bodySel='[class*="content-with-emoji-text"], [data-e2e="message-content"], [data-e2e="chat-content"]';
  const nickSel='[data-e2e="message-owner-name"], [data-e2e="message-nickname"], [class*="webcast-chatroom___user-name"], [class*="webcast-chatroom___nickname"]';
  let seen=new WeakMap(), lastState, box=null, local=0; const prefix=crypto.randomUUID();
  const send=(e)=>Promise.resolve(window.fishRead(e)).catch(()=>{});
  const str=(v)=>String(v||'').replace(/\s+/g,' ').trim();
  function read(row) {
    if (!row.isConnected || !row.getClientRects().length) return;
    if (row.querySelector(rowSel)) return; // the inner row owns the message
    const nickNode=row.querySelector(nickSel), bodyNode=row.querySelector(bodySel);
    if (!nickNode&&!bodyNode) {
      const plain=str(row.innerText); if (!/^.{1,48}?[：:]\s*\S/.test(plain)) return;
    }
    const visible=el=> {
      if(!el)return '';
      const clone=el.cloneNode(true);
      clone.querySelectorAll('img').forEach(img=>img.replaceWith(img.getAttribute('alt')||''));
      clone.querySelectorAll('[aria-hidden="true"],[hidden],style,script').forEach(x=>x.remove());
      return str(clone.textContent);
    };
    const line=str(row.innerText), match=line.match(/^(.{1,48}?)[：:]\s*(.+)$/u);
    const user=str(nickNode?.innerText || match?.[1]).replace(/[：:]\s*$/,'').trim();
    const body=visible(bodyNode) || str(match?.[2]);
    if(!user||!body||/^(?:系统消息|系统通知|直播公告|平台公告|管理员公告)$/.test(user))return;
    const sig=user+'\u0000'+body; if(seen.get(row)===sig)return; seen.set(row,sig);
    return {kind:'chat',id:row.getAttribute('data-message-id')||row.getAttribute('data-msg-id')||prefix+'-'+(++local),user,text:body};
  }
  function poll() {
    const next=document.querySelector(chatBox);
    if(next!==box) {box=next; seen=new WeakMap(); box?.querySelectorAll(rowSel).forEach(read);} // skip backlog, also on navigation
    const state=!!box?.getClientRects().length;
    if(state!==lastState){lastState=state;send({kind:'state',visible:state});}
  }
  const rows=new Set(); let queued=false;
  function flush(){queued=false;poll(); const list=[...rows];rows.clear();
    if(box)for(const r of list){if(!box.contains(r))continue; const e=read(r);if(e)send(e);}
  }
  function add(n){const el=n.nodeType===1?n:n.parentElement;if(!el)return;const row=el.closest(rowSel);if(row)rows.add(row);el.querySelectorAll?.(rowSel).forEach(r=>rows.add(r));}
  poll();
  const mo=new MutationObserver(records=>{
    for(const r of records){if(r.type==='characterData')add(r.target);else {if(r.target.nodeType===1){const own=r.target.closest(rowSel);if(own)rows.add(own);}r.addedNodes.forEach(add);}}
    if(!queued){queued=true;queueMicrotask(flush);}
  });
  mo.observe(document.documentElement,{subtree:true,childList:true,characterData:true});
  setInterval(poll,1000);
}
export const chromePath=process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export function makeRoom(runtime,emit,onChat) {
  let ctx,serial=0,info={phase:'local',url:'',received:0,detail:'本地试播'}, changing=false;
  const set=(patch)=>{info={...info,...patch};emit();};
  async function disconnect(){
    ++serial;const old=ctx;ctx=null;
    set({phase:'local',url:'',received:0,detail:'本地试播'});await old?.close().catch(()=>{});
  }
  async function connect(value) {
    const url=roomURL(value); if(changing)throw Error('正在切换直播间');
    changing=true;
    try {
      await disconnect();const my=serial;
      set({phase:'opening',url,received:0,detail:'正在打开抖音直播间'});
      ctx=await chromium.launchPersistentContext(join(runtime,'room-profile'),{executablePath:chromePath,headless:false,viewport:{width:1180,height:800},args:['--mute-audio','--no-first-run']});
      const c=ctx,page=c.pages()[0] || await c.newPage();
      const matches=(u)=>{try{return roomURL(u)===url;}catch{return false;}};
      c.on('close',()=>{if(my===serial)set({phase:'closed',detail:'弹幕窗口已关闭'});});
      await page.exposeBinding('fishRead',({frame},e)=>{
        if(my!==serial||frame!==page.mainFrame()||!matches(frame.url()))return;
        if(e?.kind==='state'){set({phase:e.visible?'watching':'waiting',detail:e.visible?'已找到弹幕区':'等待可见的直播弹幕区'});return;}
        if(e?.kind!=='chat'||typeof e.text!=='string'||typeof e.user!=='string')return;
        set({phase:'watching',received:info.received+1,detail:'正在读取抖音弹幕'});
        onChat({source:'douyin',room:url,id:typeof e.id==='string'?e.id:randomUUID(),user:e.user,text:e.text});
      });
      const mount=async()=>{if(my!==serial)return; if(matches(page.url()))await page.evaluate(observeChat).catch(()=>{});};
      page.on('domcontentloaded',mount);
      page.on('framenavigated',f=>{if(my===serial&&f===page.mainFrame())set({phase:'waiting',detail:'等待可见的直播弹幕区'});});
      await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
      await mount();
    } catch(e){set({phase:'error',detail:'直播间未接通：'+String(e.message).split('\n')[0]});throw e;}
    finally {changing=false;}
  }
  return {get state(){return info;},connect,disconnect};
}
