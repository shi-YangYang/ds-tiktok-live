import { chromium } from 'playwright-core';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import {monitorProfile} from '../browser/monitor-profile.mjs';
import {observeRoomStream} from './room-stream-observer.mjs';
import {prepareBackgroundPage} from '../browser/background-browser.mjs';
import {makeRoomCommentAPI} from './room-comment-api.mjs';
export function roomURL(value) {
  const v=String(value||'').trim();
  if (!/^\d{1,24}$/.test(v) && !/^https:\/\/live\.douyin\.com\//i.test(v)) throw Error('请输入 live.douyin.com 的直播间公开链接或数字房间号');
  const u=new URL(/^\d+$/.test(v)?'https://live.douyin.com/'+v:v);
  if(u.hostname!=='live.douyin.com'||u.port||u.username||u.password||!/^\/\d{1,24}\/?$/.test(u.pathname)) throw Error('请使用独立直播间的数字链接');
  return 'https://live.douyin.com/'+u.pathname.split('/')[1];
}
// Runs in a normal rendered document. Unknown markup is not a chat or a receipt.
export function observeChat(background=false) {
  if(window.__waveObserver||window!==top)return;
  window.__waveObserver=true;
  const lists='.webcast-chatroom___list,[data-e2e="live-chat-room"]';
  const chatBox='#chatroom,'+lists;
  const rowSel='.webcast-chatroom___item, [class*="webcast-chatroom___item-wrapper"], [data-e2e="chat-message"], [data-e2e="live-chat-message"]';
  const bodySel='[class*="content-with-emoji-text"], [data-e2e="message-content"], [data-e2e="chat-content"]';
  const nickSel='[data-e2e="message-owner-name"], [data-e2e="message-nickname"], [class*="webcast-chatroom___user-name"], [class*="webcast-chatroom___nickname"]';
  const types=['data-message-type','data-msg-type','data-event-type','data-message-kind','data-event-kind','data-message-method','data-method'];
  const typesSel=types.map(k=>'['+k+']').join(',');
  const norm=v=>String(v||'').toLowerCase().replace(/[-_\s]/g,'');
  const chatTypes=new Set(['chat','comment','chatmessage','commentmessage','webcastchatmessage']);
  const giftTypes=new Set(['gift','giftmessage','giftreceipt','webcastgiftmessage']);
  const notice=/(?:^|[\s_-])(?:like|digg|praise|enter|join|member|follow|social|system|notice|notification|control|room-stats)(?:[\s_-]|$)/i;
  const genericType=/^(?:webcast.*message|like|digg|praise|enter|join|member|follow|social|system|notice|gift|chat|comment)(?:message)?$/;
  function allowed(el,root,expected){
    let typed=false;
    // Examine event envelopes, not user-authored words (or reaction buttons
    // inside the chat body). An explicit non-chat type wins over generic CSS.
    const envelopes=[...el.querySelectorAll(typesSel+',[data-e2e],[data-event],[data-kind],[data-type],[class*="webcast-chatroom___"]')];
    for(let n=el;n&&n!==root;n=n.parentElement)envelopes.push(n);
    for(const n of envelopes){
      for(const k of types)if(n.hasAttribute(k)){
        if(!expected.has(norm(n.getAttribute(k))))return false;
        typed=true;
      }
      const generic=norm(n.getAttribute('data-event')||n.getAttribute('data-kind')||n.getAttribute('data-type'));
      if(genericType.test(generic)){
        if(!expected.has(generic))return false;
        typed=true;
      }
      if(n!==el&&el.contains(n)&&n.closest('button,[role="button"]'))continue;
      const e2e=n.getAttribute('data-e2e')||'',cls=n.getAttribute('class')||'';
      if(notice.test(e2e)||notice.test(cls)||/webcast(?:like|member|social|control|roomstats)message/i.test(cls))return false;
      if(expected===chatTypes&&/(?:^|[\s_-])gift(?:[\s_-]|$)/i.test(e2e+' '+cls))return false;
    }
    return typed?'typed':'structural';
  }
  const str=v=>String(v||'').replace(/\s+/g,' ').trim();
  const shown=el=>!!el?.getClientRects().length&&!el.closest('[hidden],[aria-hidden="true"]')&&
    (!el.checkVisibility||el.checkVisibility({opacityProperty:true,visibilityProperty:true}));
  const visible=el=>{
    if(!shown(el))return '';
    if(el.tagName==='IMG')return str(el.getAttribute('alt'));
    if(!el.querySelector('img'))return str(el.innerText);
    const visit=n=>n.nodeType===3?n.nodeValue:n.nodeType!==1||!shown(n)?'':n.tagName==='IMG'?n.getAttribute('alt')||'':[...n.childNodes].map(visit).join('');
    return str(visit(el));
  };
  const send=e=>Promise.resolve(window.fishRead(e)).catch(()=>{});
  const prefix=crypto.randomUUID();let local=0,roots=new Set(),tray=null,lastState,blocked=false,trayObserver;
  const seen=new WeakMap(),chatIds=new Set();
  const idOf=el=>el?.getAttribute('data-combo-id')||el?.getAttribute('data-message-id')||el?.getAttribute('data-msg-id')||'';
  const receiptSel='[data-combo-id],[data-message-id],[data-msg-id],[data-gift-id],[data-e2e="gift-receipt"],[data-e2e="gift-tray-item"],[class*="gift-tray-item"],[data-message-type="gift" i],[data-message-type="WebcastGiftMessage" i]';
  const senderSel='[data-gift-sender],[data-e2e="gift-sender"],[class*="gift-sender"]';
  const giftNameSel='[data-gift-name],[data-e2e="gift-name"],[class*="gift-name"],img[data-e2e="gift-icon"][alt]';
  const chatMarkup=[rowSel,bodySel,nickSel,chatBox].join(',');
  let activeGifts=new Set();const knownIds=new Set(),recentGifts=new Map();
  function replyIdentity(author,row){
    const out={},link=author?.closest('a[href*="/user/"]')||author?.querySelector('a[href*="/user/"]');
    // Read platform-owned author attributes, never parse IDs from chat text.
    const sources=[author,author?.parentElement===row?null:author?.parentElement,row].filter(Boolean);
    for(const [names,key,pattern] of [
      [['data-user-id','data-uid','data-user-id-str'],'userId',/^[1-9]\d{0,24}$/],
      [['data-sec-uid'],'secUid',/^[A-Za-z0-9_-]{1,512}$/],
      [['data-webcast-uid'],'webcastUid',/^[A-Za-z0-9_-]{1,512}$/]
    ])for(const source of sources){
      const value=names.map(name=>source.getAttribute(name)).find(x=>pattern.test(x||''));
      if(value){out[key]=value;break;}
    }
    if(!out.secUid&&link)try{
      const url=new URL(link.getAttribute('href'),location.href),value=url.pathname.match(/^\/user\/([A-Za-z0-9_-]{1,512})\/?$/)?.[1];
      if(url.origin==='https://www.douyin.com'&&value)out.secUid=value;
    }catch{}
    return out;
  }
  function receipt(el){
    const pick=sel=>el.matches(sel)?el:el.querySelector(sel);
    const sender=pick(senderSel),name=pick(giftNameSel);
    if(!el.matches(receiptSel)&&!(sender&&name))return;
    if(!allowed(el,tray,giftTypes)||el.querySelector(chatMarkup)||el.querySelector(receiptSel))return;
    const line=str(el.innerText);
    const suffix=line.match(/\s*[×xX]\s*(\d+)$/u);
    let user,gift,count;
    if(sender&&name){
      user=str(sender.getAttribute('data-gift-sender')||visible(sender)).replace(/[：:]$/u,'').trim();
      gift=str(name.getAttribute('data-gift-name')||visible(name));
      count=Number(el.getAttribute('data-gift-count')??suffix?.[1]??1);
    }else{
      // Text can describe a verified tray receipt, but cannot turn a message
      // into one. Never accept a naked "name: sent X" as a gift.
      const verbs=[...line.matchAll(/送出了?|送给主播|赠送了?|送了/gu)];
      if(verbs.length!==1)return;
      user=line.slice(0,verbs[0].index).trim();
      const tail=line.slice(verbs[0].index+verbs[0][0].length,suffix?suffix.index:undefined).trim();
      const quantity=tail.match(/^(\d+)\s*个\s*/u);
      if(suffix&&quantity)return;
      gift=tail.slice(quantity?.[0].length||0).trim();
      count=Number(suffix?.[1]??quantity?.[1]??1);
    }
    if(!/^[^：:]{1,48}$/u.test(user)||!/^[^：:×]{1,32}$/u.test(gift)||!Number.isSafeInteger(count)||count<1||count>99999)return;
    return {id:idOf(el),user,gift,count,...replyIdentity(sender,el)};
  }
  function scanGifts(backlog=false){
    if(!tray||blocked||tray.closest(chatMarkup))return;
    const next=new Set(),now=Date.now();
    function visit(el){
      if(!shown(el)||el.matches(chatMarkup))return;
      const g=receipt(el);
      if(!g){for(const child of el.children)visit(child);return;}
      const {id,user,gift,count}=g,signature=JSON.stringify([user,gift]),key=id?'id:'+id:signature,last=recentGifts.get(signature);
      const repeat=id?knownIds.has(id):activeGifts.has(key)||(count>1&&last&&count>=last.count&&now-last.at<5000);
      if(!backlog&&!next.has(key)&&!repeat)send({...g,kind:'gift',id:id||prefix+'-gift-'+(++local),user,gift,count});
      next.add(key);
      if(id){knownIds.add(id);if(knownIds.size>512)knownIds.delete(knownIds.values().next().value);}
      recentGifts.delete(signature);recentGifts.set(signature,{at:now,count});if(recentGifts.size>256)recentGifts.delete(recentGifts.keys().next().value);
    }
    for(const child of tray.children)visit(child);activeGifts=next;
  }
  function findTray(){
    const current=document.getElementById('GiftTrayLayout');
    if(current===tray)return;
    trayObserver?.disconnect();tray=current;activeGifts.clear();
    if(!tray)return;
    scanGifts(true);
    trayObserver=new MutationObserver(()=>{if(background)poll();scanGifts();});
    trayObserver.observe(tray,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:
      ['class','style','hidden','aria-hidden','data-combo-id','data-message-id','data-msg-id','data-gift-count','data-gift-name','data-gift-sender']});
  }
  // Counts of reader decisions, not distinct messages. An updating or recycled
  // row may be inspected more than once. Never retain example names or text.
  const decisions={historyRows:0,deliveredRows:0,excludedAttempts:0,noAuthorAttempts:0,noBodyAttempts:0,emptyAttempts:0,repeatAttempts:0};
  function read(row,root,history=false) {
    if(blocked||!shown(row)||row.closest('#GiftTrayLayout')||row.querySelector('#GiftTrayLayout')||row.querySelector(rowSel))return;
    const type=allowed(row,root,chatTypes);if(!type){decisions.excludedAttempts++;return;}
    let nick=row.querySelector(nickSel),content;
    // A nickname may itself contain an emoji-text span. The first such span
    // in the row is then the author, not the body. Look after the author's subtree.
    const segments=[...row.querySelectorAll(bodySel)];
    if(nick)content=segments.find(x=>!x.contains(nick)&&!nick.contains(x)&&(nick.compareDocumentPosition(x)&Node.DOCUMENT_POSITION_FOLLOWING));
    else for(const body of segments){
      // Some public room templates place the labelled message inside one or
      // two inline wrappers, with an unlabelled "author：" sibling before them.
      // Never split the whole row on a colon: ranks, notices and gifts also have text.
      const bodyText=visible(body);
      if(!bodyText)continue;
      let wrap=body;
      for(let depth=0;depth<=2&&wrap&&wrap!==row;depth++,wrap=wrap.parentElement){
        if(depth>0&&(wrap.tagName!=='SPAN'||visible(wrap)!==bodyText||wrap.querySelectorAll(bodySel).length!==1))break;
        const author=wrap.previousElementSibling;
        if(author?.tagName!=='SPAN'||author.closest('button,[role="button"]')||author.querySelector('img,button,[role="button"]'))continue;
        if(/^[^：:]{1,48}[：:]$/u.test(visible(author))){nick=author;content=body;break;}
      }
      if(nick)break;
    }
    if(!nick){decisions.noAuthorAttempts++;return;}
    if(!content){decisions.noBodyAttempts++;return;}
    const user=visible(nick).replace(/[：:]\s*$/,'').trim(),body=visible(content);
    if(!user||!body){decisions.emptyAttempts++;return;}
    if(/^(?:系统消息|系统通知|直播公告|平台公告|管理员公告)$/.test(user)){decisions.excludedAttempts++;return;}
    // Some old generic row templates reuse nickname and content spans for
    // system activity. Only suppress complete platform notice templates; a
    // real chat ("今天点赞了吗", "送出玫瑰") is never promoted by its words.
    if(type!=='typed'&&/^(?:(?:为|给)?(?:主播|直播间)?(?:点了|点亮了|送上了|赠送了)\s*(?:[0-9]+\s*(?:个|次|下)\s*)?(?:赞|小红心|爱心)|(?:给主播|为主播)?点(?:了个)?赞|(?:给主播|为主播)?点赞(?:了)?(?:\s*[×xX]?\s*[0-9]+\s*(?:次|下|个)?)?|(?:来|进入|加入)了(?:直播间)?)[！!。]?$/u.test(body)){decisions.excludedAttempts++;return;}
    const owner=row.closest('[data-message-id],[data-msg-id]');
    const id=owner&&root.contains(owner)?idOf(owner):'';
    const sig=JSON.stringify([id,user,body]);if(seen.get(row)===sig){decisions.repeatAttempts++;return;}seen.set(row,sig);
    if(id){
      if(chatIds.has(id)){decisions.repeatAttempts++;return;}
      chatIds.add(id);if(chatIds.size>4096)chatIds.delete(chatIds.values().next().value);
    }
    if(history)decisions.historyRows++;else decisions.deliveredRows++;
    return {kind:'chat',id:id||prefix+'-'+(++local),user,text:body,...replyIdentity(nick,row)};
  }
  function ended(){
    const videos=[...document.getElementsByTagName('video')].filter(shown);
    if(videos.some(v=>!v.paused&&!v.ended))return false;
    const outsideChat=chatMarkup+',#GiftTrayLayout,#GiftMenuLayout,header,footer,aside,nav,article,a,button,form,[role="dialog"],[contenteditable="true"],[class*="danmaku"],[class*="danmu"],[class*="recommend" i]';
    const stranded=/^(?:本场)?直播已结束[。！!]?$/u;
    const badge=el=>stranded.test((el.textContent||'').trim())&&!el.closest(outsideChat)&&shown(el);
    if([...document.querySelectorAll('[data-e2e="live-end"]')].some(el=>badge(el)&&!el.querySelector(chatMarkup)))return true;
    const leaf=el=>!el.childElementCount&&badge(el);
    // A player may keep its previous chat list mounted after the broadcast ends.
    for(const v of videos){
      const player=v.closest('.xgplayer,[data-e2e="live-player"],#PlayerLayout');
      if(player&&[...player.querySelectorAll('span,div,p,h1,h2,h3')].some(leaf))return true;
    }
    // Some end cards have no semantic marker. Require the combination seen on
    // that room: no live chat list, a stopped player, and a separate end label.
    if(!videos.length||!videos.every(v=>v.ended||(v.paused&&v.readyState===0))||
       [...document.querySelectorAll(lists)].some(shown))return false;
    return [...document.querySelectorAll('h1,h2,h3,main span,main div,section span,section div')].some(leaf);
  }
  function gate(){
    const strong='[data-e2e="captcha"],[data-e2e="verify-dialog"],#captcha_container,[data-e2e="login-modal"],[data-e2e="login-dialog"]';
    for(const el of document.querySelectorAll(strong+',[role="dialog"],[role="alertdialog"],[aria-modal="true"],h1')){
      if(!shown(el)||el.closest(rowSel+',#GiftTrayLayout'))continue;
      const label=str(el.innerText).slice(0,300);
      if(/验证码|安全验证|验证后继续|完成验证|访问受限|拒绝访问|访问被拒绝|禁止访问|Access Denied|Verify you are human/i.test(label)||el.matches('#captcha_container,[data-e2e="captcha"],[data-e2e="verify-dialog"]'))return 'denied';
      if((el.matches('[role="dialog"],[role="alertdialog"],[aria-modal="true"],h1')&&/请(?:先)?登录|扫码登录|登录后(?:观看|继续|查看)/.test(label))||el.matches('[data-e2e="login-modal"],[data-e2e="login-dialog"]'))return 'login';
    }
    if(!document.querySelector(chatBox)&&document.body?.childElementCount<8){
      const prompt=str(document.body.innerText).slice(0,170);
      if(/^(?:访问受限|拒绝访问|访问被拒绝|禁止访问|安全验证|Access Denied|403 Forbidden)[。.!！]?$/i.test(prompt))return 'denied';
      if(/^(?:请(?:先)?登录|扫码登录|登录后(?:观看|继续|查看))[。.!！]?$/u.test(prompt))return 'login';
    }
    if(/^(?:安全验证|访问受限|拒绝访问|访问被拒绝|禁止访问|Access Denied|403 Forbidden)(?:$|\s*[-｜|])/i.test(str(document.title)))return 'denied';
  }
  let nextSample=0,lastReport=-Infinity,seq=0,listChanges=0;
  // Diagnostics never ingest messages from outside the established reader.
  // Return counts, not markup, text, URLs, cookies or participant identifiers.
  function structuredRows(doc,outsideOnly){
    let count=0;
    for(const row of doc.querySelectorAll(rowSel)){
      if(!shown(row)||row.querySelector(rowSel)||row.closest('#GiftTrayLayout')||(outsideOnly&&ownerRoot(row)))continue;
      const nick=row.querySelector(nickSel);
      if(nick&&[...row.querySelectorAll(bodySel)].some(el=>el!==nick&&!nick.contains(el)&&!el.contains(nick)&&shown(el)))count++;
    }
    return count;
  }
  function diagnostic(empty){
    const result={seq:++seq,docVisible:document.visibilityState==='visible',outsideRows:null,visibleFrames:null,sameOriginFrameRows:null,listChanges,...decisions};
    if(!empty)return result;
    result.outsideRows=structuredRows(document,true);
    const frames=[...document.querySelectorAll('iframe')].filter(shown);
    result.visibleFrames=frames.length;result.sameOriginFrameRows=0;
    for(const frame of frames){
      // contentDocument is null when the embedding page cannot access the frame.
      // Never open, navigate or inspect a cross-origin frame.
      try{const d=frame.contentDocument;if(d&&d.location.origin===location.origin)result.sameOriginFrameRows+=structuredRows(d,false);}catch{}
    }
    return result;
  }
  function poll(){
    const reason=gate()||(background&&ended()?'offline':'');
    if(reason){
      if(reason!==blocked){blocked=reason;send({kind:'gate',reason});}
      return;
    }
    if(blocked){
      // Visible monitoring can resume in the same tab after manual sign-in.
      blocked=false;roots.clear();lastState=undefined;nextSample=0;deferred.clear();
      trayObserver?.disconnect();tray=null;
    }
    findTray();
    // The site can mount several lists at once, including an empty one before
    // the active feed. Do not pick the first list or switch roots on each row.
    const previous=roots;
    roots=new Set([...document.querySelectorAll(chatBox)].filter(el=>shown(el)&&!el.closest('#GiftTrayLayout')));
    for(const root of roots)if(!previous.has(root)){
      // Seed only existing rows, not an incremental insertion into a list
      // mounted in the same mutation batch. Neither hydration nor mirrors replay history.
      for(const row of root.querySelectorAll(rowSel)){
        if(ownerRoot(row)===root&&!incremental.has(row))read(row,root,true);
      }
    }
    const now=performance.now();if(now<nextSample)return;
    nextSample=now+850;
    const listsWithEvidence=new Set(),sampled=new Set();let listHasText=false;
    for(const root of roots){
      if(root.matches(lists)){
        listsWithEvidence.add(root);
        if(root.innerText.trim())listHasText=true;
      }
      for(const row of root.querySelectorAll(rowSel)){
        if(sampled.has(row)||ownerRoot(row)!==root||row.querySelector(rowSel)||!shown(row)||row.closest('#GiftTrayLayout'))continue;
        sampled.add(row);listsWithEvidence.add(root);
        if(row.innerText.trim())listHasText=true;
      }
    }
    const count=listsWithEvidence.size,key=[count,sampled.size,listHasText].join(':');
    if(key!==lastState||now-lastReport>=5000){
      lastState=key;lastReport=now;
      send({kind:'state',visible:count>0,visibleLists:count,domRows:sampled.size,listHasText,diag:diagnostic(count>0&&!sampled.size&&!listHasText)});
    }
  }
  const rows=new Set(),incremental=new Set(),deferred=new Set();let queued=false;
  function ownerRoot(row){
    for(let el=row.closest(chatBox);el;el=el.parentElement?.closest(chatBox)){
      if(roots.has(el))return el;
    }
    return null;
  }
  function deliver(row){
    const root=ownerRoot(row);
    if(blocked||!root){deferred.delete(row);return;}
    if(!shown(row)){
      // A virtual list may insert its next row before a CSS transition reveals it.
      deferred.add(row);if(deferred.size>128)deferred.delete(deferred.values().next().value);
      return;
    }
    deferred.delete(row);const e=read(row,root);if(e)send(e);
  }
  function flush(){queued=false;poll();const list=[...rows];rows.clear();incremental.clear();for(const r of list)deliver(r);}
  function add(n,destination){
    const el=n.nodeType===1?n:n.parentElement;if(!el)return;
    function collect(row){
      rows.add(row);if(destination&&row.closest(chatBox)===destination)incremental.add(row);
    }
    const row=el.closest(rowSel);if(row)collect(row);el.querySelectorAll(rowSel).forEach(collect);
  }
  poll();
  const mo=new MutationObserver(records=>{
    if(blocked)return;
    for(const r of records){
      const target=r.target.nodeType===1?r.target:r.target.parentElement, dest=target?.closest(chatBox);
      if(dest&&roots.has(dest)&&r.type!=='attributes')listChanges++;
      if(r.type==='characterData'||r.type==='attributes')add(r.target,dest);
      else{const own=target?.closest(rowSel);if(own)rows.add(own);for(const n of r.addedNodes)add(n,dest);}
    }
    if(!queued){queued=true;queueMicrotask(flush);}
  });
  mo.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','aria-hidden','data-message-type','data-e2e']});
  setInterval(()=>{poll();for(const row of [...deferred])deliver(row);scanGifts();},1000);
}
export function findBrowser(){
  if(process.env.CHROME_PATH)return process.env.CHROME_PATH;
  if(process.platform==='darwin'){
    for(const root of ['/Applications',join(homedir(),'Applications')])
      for(const app of ['Google Chrome','Microsoft Edge']){
        const file=join(root,app+'.app','Contents','MacOS',app);if(existsSync(file))return file;
      }
    return '';
  }
  if(process.platform!=='win32')return ['/usr/bin/google-chrome','/usr/bin/microsoft-edge','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync)||'';
  const roots=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean);
  for(const relative of ['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'])
    for(const root of roots){const path=join(root,relative);if(existsSync(path))return path;}
  return '';
}
export const chromePath=findBrowser();
const openMonitor=(options,profile)=>chromium.launchPersistentContext(profile,options);
export function makeRoom(runtime,emit,onChat,onGift,{launch=openMonitor,mode:defaultMode='web',listTimeoutMs=30000,backgroundLogin,prepareBackground=prepareBackgroundPage,commentFactory=makeRoomCommentAPI}={}) {
  const fresh=(mode='web')=>({mode,phase:'local',url:'',received:0,giftReceived:0,chatVisible:false,detail:'未连接直播间'});
  let ctx,serial=0,info=fresh(),handoff=Promise.resolve(),timer,pendingAuth,commentAPI;
  const disposeComments=()=>{commentAPI?.dispose();commentAPI=null;};
  const set=patch=>{info={...info,...patch};emit();};
  const close=c=>c?.close().catch(()=>{});
  // Chromium permits only one owner of a profile, including when a pending
  // launch is cancelled and the user immediately switches modes.
  function sequence(fn){const result=handoff.then(fn);handoff=result.catch(()=>{});return result;}
  function clearTimer(){clearTimeout(timer);timer=null;}
  function cancelAuth(){
    const ticket=pendingAuth;
    if(!ticket)return;
    ticket.controller.abort();
    return ticket.result.catch(()=>{});
  }
  async function disconnect(){
    ++serial;disposeComments();clearTimer();const old=ctx;ctx=null;
    const drain=cancelAuth();info=fresh();emit();
    if(old)await sequence(()=>close(old));
    await drain;
  }
  function recheckLogin(url){
    return info.mode==='background' && info.phase==='login_required' && info.url===url && !!backgroundLogin?.recheck();
  }
  function connect(value,mode=defaultMode){return begin(value,mode,false);}
  async function begin(value,mode,forceInteractive) {
    if(!['web','background'].includes(mode))throw Error('请选择网页监控或后台监控。');
    const url=roomURL(value),my=++serial,previous=ctx;ctx=null;disposeComments();clearTimer();
    const resumed=info.phase==='login_ready' && info.mode===mode && info.url===url;
    const drain=cancelAuth(),hidden=mode==='background',label=hidden?'后台监控':'网页监控';
    const active=()=>my===serial,matches=u=>{try{return roomURL(u)===url;}catch{return false;}};
    const ids=new Set();
    let c,page,problem='',closing,disposeStream=()=>{};
    function finish(patch,message=''){
      if(!active())return closing;
      problem=message;disposeStream();++serial;disposeComments();ctx=null;clearTimer();
      closing=sequence(()=>close(c));set(patch);return closing;
    }
    const fail=(detail,phase='error')=>finish({phase,detail},detail);
    function requireRoomLogin(){
      if(!active())return;
      if(hidden && backgroundLogin && !resumed && !forceInteractive){
        // The room's own login requirement takes precedence over an earlier
        // account receipt. Retire the headless context before asking the user.
        void begin(url,mode,true).catch(()=>{});
      }else if(hidden){
        void fail(backgroundLogin?'已确认账号登录，但该直播间仍要求登录。后台监控已停止，请在网页监控中查看房间要求。':'直播间要求登录，后台监控已停止。');
      }else{
        clearTimer();set({phase:'login_required',chatVisible:false,detail:'请在已打开的直播间网页中登录。登录后将自动继续监控。'});
      }
    }
    function armList(){
      if(timer||info.phase==='no_list')return;
      timer=setTimeout(()=>{
        timer=null;if(!active())return;
        if(hidden)void fail('后台监控未找到弹幕区，已停止。请切换到「网页监控」查看直播间。');
        else set({phase:'no_list',chatVisible:false,detail:'未找到弹幕区。浏览器仍然打开；请查看直播间，弹幕区出现后会自动读取。'});
      },listTimeoutMs);timer.unref?.();
    }
    function deliver(e){
        if(!active()||!matches(page.url())||info.phase==='login_required')return;
        if(!['chat','gift'].includes(e?.kind)||typeof e.id!=='string'||!e.id||typeof e.user!=='string'||!e.user.trim())return;
        if(e.kind==='gift'&&(typeof e.gift!=='string'||!e.gift.trim()||!Number.isInteger(e.count)||e.count<1||e.count>99999))return;
        if(e.kind==='chat'&&(typeof e.text!=='string'||!e.text.trim()))return;
        commentAPI?.observe?.(e);
        if(commentAPI?.isOwn(e))return;
        const key=e.kind+':'+e.id;if(ids.has(key))return;
        ids.add(key);if(ids.size>4096)ids.delete(ids.values().next().value);
        if(hidden)clearTimer();
        const payload={source:'douyin',room:url,roomSession:String(my),id:e.id,user:e.user};
        for(const field of ['userId','secUid','webcastUid','platformRoomId'])if(e[field])payload[field]=e[field];
        if(e.kind==='gift'){set({phase:'watching',giftReceived:info.giftReceived+1,detail:'已收到平台礼物通知。'});onGift?.({...payload,gift:e.gift,count:e.count});}
        else{set({phase:'watching',received:info.received+1,detail:'正在读取直播间弹幕。'});onChat({...payload,text:e.text});}
    }
    info={...fresh(mode),phase:'opening',url,detail:hidden&&backgroundLogin?
      (forceInteractive?'直播间要求登录，正在打开抖音登录窗口…':'正在检查后台监控的抖音登录状态…'):
      hidden?'正在后台打开直播间…':'正在打开直播间浏览器窗口…'};emit();
    try{
      c=await sequence(async()=>{
        await drain;await close(previous);if(!active())return;
        const executablePath=findBrowser();
        if(!executablePath||!existsSync(executablePath))throw Error('未找到监控浏览器，请安装 Microsoft Edge 或 Google Chrome。');
        set({browser:/msedge|microsoft edge/i.test(executablePath)?'Edge':'Chrome'});
        let opened;
        if(hidden && backgroundLogin){
          let terminal;
          const ticket={controller:new AbortController()};
          pendingAuth=ticket;
          try{
            ticket.result=backgroundLogin.acquire({signal:ticket.controller.signal,forceInteractive,onStatus:s=>{
              if(!active())return;
              if(s.phase==='login_required')set(s);else terminal=s;
            }});
            opened=await ticket.result;
          }finally{if(pendingAuth===ticket)pendingAuth=null;}
          if(!opened){
            if(active())set(terminal||{phase:'closed',detail:'登录窗口已关闭，可再次连接。'});
            return;
          }
          if(active())set({phase:'opening',detail:'账号会话有效，正在后台打开直播间网页…'});
        }else{
          opened=await launch({executablePath,headless:hidden,acceptDownloads:false,timeout:20000,viewport:{width:1180,height:800},args:['--mute-audio','--no-first-run']},monitorProfile(runtime));
        }
        if(!active()){await close(opened);return;}ctx=opened;return opened;
      });
      if(!c||!active())return;
      page=c.pages()[0]||await c.newPage();
      commentAPI=commentFactory(page,url,{isActive:active});
      if(hidden)await prepareBackground(page);
      if(!active()){await close(c);return;}
      c.on('close',()=>{disposeStream();if(active()){++serial;disposeComments();ctx=null;clearTimer();set({phase:'closed',detail:label+'已关闭。'});}});
      page.on('close',()=>{if(active())void fail('直播间页面已关闭。','closed');});
      page.on('crash',()=>{if(active())void fail('直播间页面异常退出。');});
      if(hidden){
        set({transport:'page-stream'});
        disposeStream=observeRoomStream(page,url,{isActive:active,onEvent:deliver,
          onStop:reason=>{
            if(reason==='login')requireRoomLogin();
            else if(reason==='offline')void finish({phase:'closed',detail:'本场直播已结束，后台监控已停止。',chatVisible:false});
            else if(reason==='closed')void fail('直播间页面已关闭。','closed');
            else void fail(reason==='left_room'?'页面已离开指定直播间，后台监控已停止。':'直播间要求验证或拒绝访问，后台监控已停止。');
          },onError:detail=>{void fail(detail);}});
      }
      await page.exposeBinding('fishRead',({frame},e)=>{
        if(!active()||frame!==page.mainFrame()||!matches(frame.url()))return;
        if(e?.kind==='gate'){
          clearTimer();
          if(e.reason==='offline'){
            if(hidden)void finish({phase:'closed',detail:'本场直播已结束，后台监控已停止。',chatVisible:false});
            return;
          }
          if(e.reason==='login')requireRoomLogin();
          else void fail('直播间要求验证或拒绝访问，'+label+'已停止。');
          return;
        }
        if(e?.kind==='state'){
          if(typeof e.visible==='boolean'){
            const receiving=(hidden||e.visible)&&(info.received>0||info.giftReceived>0);
            const number=v=>Number.isSafeInteger(v)&&v>=0?v:null;
            const d=e.diag, pageSample=d&&number(d.seq)!==null&&typeof d.docVisible==='boolean'?
              {at:Date.now(),seq:d.seq,docVisible:d.docVisible,outsideRows:number(d.outsideRows),visibleFrames:number(d.visibleFrames),
               sameOriginFrameRows:number(d.sameOriginFrameRows),listChanges:number(d.listChanges),historyRows:number(d.historyRows),
               deliveredRows:number(d.deliveredRows),excludedAttempts:number(d.excludedAttempts),noAuthorAttempts:number(d.noAuthorAttempts),
               noBodyAttempts:number(d.noBodyAttempts),emptyAttempts:number(d.emptyAttempts),repeatAttempts:number(d.repeatAttempts)}:null;
            if(e.visible||receiving)clearTimer();else armList();
            if(!e.visible && !receiving && info.phase==='no_list')return;
            set({chatVisible:e.visible,pageSample,visibleLists:Number.isSafeInteger(e.visibleLists)&&e.visibleLists>=0?e.visibleLists:undefined,domRows:Number.isSafeInteger(e.domRows)&&e.domRows>=0?e.domRows:0,
              listHasText:e.listHasText===true,phase:receiving?'watching':'waiting',
              detail:receiving?'正在接收直播间互动。':e.visible?'消息列表已出现，尚未收到新互动。':'正在等待直播间弹幕区。'});
          }
          return;
        }
        if(!hidden)deliver(e);
      });
      // Main document only: third-party images and other subresources cannot
      // make an otherwise accessible room fail. Refusals are terminal.
      const check=response=>{
        if(!active()||!response)return;
        const status=response.status();if(status<400)return;
        if(hidden&&status===401){requireRoomLogin();return;}
        void fail('直播间页面返回 HTTP '+status+'，'+label+'已停止。');
      };
      page.on('response',r=>{
        const q=r.request();if(!q.isNavigationRequest())return;
        let frame;try{frame=q.frame();}catch{return;} // A subframe can be gone before its response.
        if(frame===page.mainFrame())check(r);
      });
      page.on('framenavigated',f=>{
        if(!active()||f!==page.mainFrame())return;
        if(!matches(f.url())){void fail('页面已离开指定直播间，'+label+'已停止。');return;}
        set({phase:'waiting',chatVisible:false,pageSample:null,domRows:undefined,listHasText:undefined,visibleLists:undefined,detail:'正在等待直播间弹幕区。'});armList();
      });
      const mount=async()=>{if(active()&&matches(page.url()))await page.evaluate(observeChat,hidden);};
      page.on('domcontentloaded',()=>void mount().catch(()=>{})); // Also reattach after a normal refresh.
      const response=await page.goto(url,{waitUntil:'domcontentloaded',timeout:30000});
      check(response);await mount();
      if(problem)throw Error(problem);
    }catch(e){
      if(!active()){await closing;if(problem)throw Error(problem);return;}
      const message='直播间未接通：'+String(e.message).split('\n')[0];
      await fail(message);throw Error(message);
    }
  }
  return {get state(){return info;},connect,disconnect,recheckLogin,
    sessionToken:()=>String(serial),isOwn:event=>!!commentAPI?.isOwn(event),
    async sendReply(message,text,options={}){
      if(!commentAPI||!ctx||!['waiting','watching'].includes(info.phase)||message.source!=='douyin'||
         message.room!==info.url||message.roomSession!==String(serial))throw Error('直播间已变化，本条文字回复已取消。');
      return commentAPI.send({userId:message.userId,secUid:message.secUid,webcastUid:message.webcastUid,platformRoomId:message.platformRoomId,
        user:message.user,text,sourceMessageId:message.id},options);
    }
  };
}
