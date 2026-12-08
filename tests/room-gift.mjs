// A normal headless Chromium loads only local fixture documents; no live room, account or network.
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {makeRoom} from '../src/live/room.mjs';

const paths=[],closed=[],chats=[],gifts=[];
let page, releaseLaunch, launchStarted;
// A visible, empty sibling can precede the populated fallback chat container.
const shell='<section class="webcast-chatroom___list"></section><div id="chatroom"><div data-e2e="chat-message"><b data-e2e="message-owner-name">历史</b><span data-e2e="chat-content">旧消息</span></div></div>'+
  '<div id="GiftMenuLayout"></div><div id="GiftTrayLayout"><div data-message-id="old">旧观众 送出 玫瑰 ×1</div></div>';
async function launch(options){
  assert.equal(options.headless,true);assert.equal(options.acceptDownloads,false);
  if(launchStarted){launchStarted();await new Promise(ok=>{releaseLaunch=ok;});}
  const ctx=await chromium.launchPersistentContext('',options);
  const idx=closed.push(false)-1;ctx.once('close',()=>{closed[idx]=true;});
  await ctx.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin!=='https://live.douyin.com'||route.request().resourceType()!=='document')return route.abort();
    paths.push(u.pathname);
    return route.fulfill({status:u.pathname==='/403'?403:200,contentType:'text/html; charset=utf-8',body:shell});
  });
  page=ctx.pages()[0]||await ctx.newPage();return ctx;
}
// Production web mode remains visible; only this isolated fixture uses a headless browser.
const room=makeRoom('',()=>{},m=>chats.push(m),g=>gifts.push(g),{
  launch:o=>{assert.equal(o.headless,false);return launch({...o,headless:true});},mode:'web'
});
const backgroundChats=[],backgroundGifts=[];
const background=makeRoom('',()=>{},m=>backgroundChats.push(m),g=>backgroundGifts.push(g),{launch,mode:'background'});
async function until(fn,message){let n=125;while(!fn()&&n--)await sleep(20);assert.ok(fn(),message);}
const add=(fn,...args)=>page.evaluate(fn,...args);
try{
  await room.connect('123');
  await until(()=>room.state.phase==='waiting'&&room.state.chatVisible,'visible list without new chat');
  assert.equal(room.state.visibleLists,2);assert.equal(room.state.domRows,1);assert(room.state.listHasText);
  assert.equal(chats.length,0,'initial visible history must not be enqueued');
  await add(()=>{
    const box=document.querySelector('#chatroom'),tray=document.querySelector('#GiftTrayLayout');
    const item=(id,author,body,marker='')=>'<div class="webcast-chatroom___item" data-message-id="'+id+'" '+marker+'><span data-e2e="message-owner-name">'+author+'：</span><span data-e2e="chat-content">'+body+'</span></div>';
    for(let i=0;i<100;i++){
      const id='like'+i;
      const text=[
        '<div class="webcast-chatroom___item">海盐：点赞 ×'+i+'</div>',
        item(id,'海盐','+1','data-message-type="WebcastLikeMessage"'),
        item(id,'海盐','+1','data-kind="like"'),
        '<div data-e2e="like-message">'+item(id,'海盐','连击')+'</div>',
        item(id,'海盐','给主播点了'+i+'个赞')
      ][i%5];
      box.insertAdjacentHTML('beforeend',text);
    }
    box.insertAdjacentHTML('beforeend',item('join','海盐','欢迎','data-message-type="WebcastMemberMessage"'));
    box.insertAdjacentHTML('beforeend',item('chat','小鱼','送出玫瑰','data-user-id="4444" data-sec-uid="sec_web" data-webcast-uid="webcast_web"'));
    document.querySelector('#GiftMenuLayout').innerHTML='<div data-combo-id="menu">面板送出玫瑰</div>';
    tray.insertAdjacentHTML('beforeend',
      '<div hidden data-message-id="hidden">暗处送出玫瑰</div><div>匿名发言 送出玫瑰</div>'+
      '<div data-message-id="mirrored">小鱼：送出玫瑰</div>'+
      item('not-a-receipt','小鱼','送出玫瑰','data-message-type="WebcastChatMessage"')+
      '<div data-combo-id="g1"><b>海盐</b>送出玫瑰<span> ×3</span></div>');
  });
  await until(()=>chats.some(e=>e.id==='chat')&&gifts.some(e=>e.id==='g1'),'first paid receipt and authored chat');
  assert.deepEqual(chats.map(e=>[e.id,e.user,e.text]),[['chat','小鱼','送出玫瑰']]);
  assert.deepEqual(gifts.map(e=>[e.id,e.user,e.gift,e.count]),[['g1','海盐','玫瑰',3]]);
  assert.equal(room.state.received,1);assert.equal(room.state.giftReceived,1);
  await add(()=>{
    const tray=document.querySelector('#GiftTrayLayout'),box=document.querySelector('#chatroom');
    tray.querySelector('[data-message-id="old"]').textContent='旧观众 送出 玫瑰 ×9';
    tray.querySelector('[data-combo-id="g1"]').outerHTML='<div data-combo-id="g1">海盐送出玫瑰 ×10</div>';
    tray.insertAdjacentHTML('beforeend','<div data-e2e="gift-tray-item" id="g2">小鲸送出了珊瑚 ×1</div>');
    box.append(box.querySelector('[data-message-id="chat"]').cloneNode(true));
    box.insertAdjacentHTML('beforeend','<div data-e2e="chat-message"><b data-e2e="message-owner-name">小鱼</b><span data-e2e="message-content">今天点赞了吗？</span></div>');
  });
  await until(()=>chats.length>=2&&gifts.length>=2,'second unique messages');
  await add(()=>{document.querySelector('#g2').outerHTML='<div data-e2e="gift-tray-item">小鲸送出了珊瑚 ×2</div>';
    document.querySelector('#GiftTrayLayout').insertAdjacentHTML('beforeend','<div data-message-id="g3"><b data-e2e="gift-sender">泡泡</b><span data-e2e="gift-name">灯牌</span></div>');});
  await until(()=>gifts.some(g=>g.id==='g3'),'structured receipt, no sentence required');
  assert.deepEqual(chats.map(x=>x.text),['送出玫瑰','今天点赞了吗？']);
  assert.deepEqual(gifts.map(e=>[e.user,e.gift,e.count]),[['海盐','玫瑰',3],['小鲸','珊瑚',1],['泡泡','灯牌',1]]);
  await add(()=>{const box=document.querySelector('#chatroom');box.insertAdjacentHTML('beforeend',
    '<div style="display:none" data-e2e="chat-message" data-message-id="deferred"><b data-e2e="message-owner-name">西瓜：</b><span data-e2e="chat-content">刚显示的一行</span></div>');
    setTimeout(()=>box.lastElementChild.style.removeProperty('display'),80);
  });
  await until(()=>chats.some(c=>c.id==='deferred'),'render transition makes a new row readable without replaying history');
  assert.equal(chats.filter(c=>c.id==='deferred').length,1);
  await add(()=>document.querySelector('#chatroom').insertAdjacentHTML('beforeend',
    '<div class="webcast-chatroom___item"><span class="webcast-chatroom___nickname"><span class="content-with-emoji-text">云：</span></span><span class="content-with-emoji-text">第一条正文</span></div>'+
    '<div class="webcast-chatroom___item"><span>风：</span><span class="content-with-emoji-text">第二条正文</span></div>'));
  await until(()=>chats.some(c=>c.user==='风'&&c.text==='第二条正文'),'visible author sibling and explicit message body');
  assert.ok(chats.some(c=>c.user==='云'&&c.text==='第一条正文'));
  const beforeWrapped=chats.length;
  await add(()=>{
    const box=document.querySelector('#chatroom');
    function row(id,author,body,depth,type=''){
      const text='<span class="content-with-emoji-text">'+body+'</span>';
      return '<div class="webcast-chatroom___item" data-message-id="'+id+'" '+type+'><span>'+author+'：</span>'+
        '<span>'.repeat(depth)+text+'</span>'.repeat(depth)+'</div>';
    }
    box.insertAdjacentHTML('beforeend',
      row('wrapped1','甲','测试一',1)+row('wrapped2','乙','测试二',2)+
      row('wrapped-notice','丙','测试通知',1,'data-message-type="WebcastMemberMessage"')+
      row('wrapped-like','丁','点赞 ×2',2));
  });
  await until(()=>chats.some(c=>c.id==='wrapped2'),'nested inline wrappers must not hide the separate author');
  assert.deepEqual(chats.slice(beforeWrapped).map(c=>[c.id,c.user,c.text]),
    [['wrapped1','甲','测试一'],['wrapped2','乙','测试二']]);
  await add(()=>{
    document.body.insertAdjacentHTML('beforeend','<main data-e2e="live-player"><video></video><aside><span>直播已结束</span></aside></main>');
    document.querySelector('#chatroom').insertAdjacentHTML('beforeend','<div data-e2e="chat-message" data-message-id="not-end"><b data-e2e="message-owner-name">甲：</b><span data-e2e="chat-content">直播已结束</span></div>');
  });
  await until(()=>chats.some(c=>c.id==='not-end'),'a viewer mentioning the end is just a chat');
  await add(()=>{
    document.querySelector('main').insertAdjacentHTML('beforeend','<section><span>直播已结束</span></section>');
    document.querySelector('#chatroom').insertAdjacentHTML('beforeend','<div data-e2e="chat-message" data-message-id="late"><b data-e2e="message-owner-name">甲：</b><span data-e2e="chat-content">滞留消息</span></div>');
    document.querySelector('#GiftTrayLayout').insertAdjacentHTML('beforeend','<div data-combo-id="late-gift">甲送出玫瑰</div>');
  });
  await until(()=>chats.some(c=>c.id==='late')&&gifts.some(g=>g.id==='late-gift'),'web monitoring keeps its existing DOM intake');
  assert.equal(chats.find(c=>c.id==='chat').userId,'4444');
  assert.equal(chats.find(c=>c.id==='chat').secUid,'sec_web');
  assert.equal(chats.find(c=>c.id==='chat').webcastUid,'webcast_web');
  assert.equal(room.state.phase,'watching');assert.equal(closed[0],false,'end markers must not close visible web monitoring');
  await room.disconnect();assert.equal(room.state.phase,'local');assert.ok(closed[0]);

  await background.connect('123');
  await until(()=>background.state.chatVisible,'background page exposes a list but has no native messages');
  const sample=background.state.pageSample?.seq||0;
  await add(async()=>{
    document.querySelector('#chatroom').insertAdjacentHTML('beforeend','<div data-e2e="chat-message" data-message-id="fake-dom-chat"><b data-e2e="message-owner-name">甲：</b><span data-e2e="chat-content">页面伪造弹幕</span></div>');
    document.querySelector('#GiftTrayLayout').insertAdjacentHTML('beforeend','<div data-combo-id="fake-dom-gift">甲送出玫瑰</div>');
    await window.fishRead({kind:'chat',id:'fake-binding-chat',user:'甲',text:'绑定伪造弹幕'});
    await window.fishRead({kind:'gift',id:'fake-binding-gift',user:'甲',gift:'玫瑰',count:1});
  });
  await until(()=>background.state.pageSample?.seq>sample,'background observer sampled the changed page');
  assert.deepEqual(backgroundChats,[],'background DOM and bindings cannot enqueue chats');
  assert.deepEqual(backgroundGifts,[],'background DOM and bindings cannot enqueue gifts');
  assert.equal(background.state.received,0);assert.equal(background.state.giftReceived,0);
  await add(()=>{
    document.body.insertAdjacentHTML('beforeend','<main data-e2e="live-player"><video></video><section><span>直播已结束</span></section></main>');
    document.querySelector('#chatroom').insertAdjacentHTML('beforeend','<div data-e2e="chat-message" data-message-id="late"><b data-e2e="message-owner-name">甲：</b><span data-e2e="chat-content">滞留消息</span></div>');
    document.querySelector('#GiftTrayLayout').insertAdjacentHTML('beforeend','<div data-combo-id="late-gift">甲送出玫瑰</div>');
  });
  await until(()=>background.state.phase==='closed'&&closed[1],'official end card closes background monitoring');
  assert.match(background.state.detail,/直播已结束/);assert.equal(background.state.chatVisible,false);
  assert.deepEqual(backgroundChats,[]);assert.deepEqual(backgroundGifts,[],'the end card wins over same-batch stale DOM updates');
  await background.disconnect();assert.equal(background.state.phase,'local');assert.ok(closed[1]);
  await assert.rejects(background.connect('403'),/403/);
  assert.equal(background.state.phase,'error');assert.ok(closed[2]);assert.deepEqual(paths,['/123','/123','/403']);
  await background.connect('124');await until(()=>background.state.chatVisible,'second background room, no new messages');
  // An actual modal stops the hidden reader; chat contents mentioning login never do.
  await add(()=>document.body.insertAdjacentHTML('beforeend','<div role="dialog">请先登录</div>'));
  await until(()=>closed[3]&&background.state.phase==='error','login gate closes browser');assert.match(background.state.detail,/登录/);
  const waiting=new Promise(ok=>{launchStarted=ok;});
  const pending=background.connect('125');await waiting;await background.disconnect();releaseLaunch();await pending;
  assert.ok(closed[4]);assert.deepEqual(paths,['/123','/123','/403','/124']);assert.equal(background.state.phase,'local');
  launchStarted=null;
  await background.connect('126');
  await add(()=>{
    document.querySelector('.webcast-chatroom___list').remove();
    document.querySelector('#chatroom').remove();
    document.body.insertAdjacentHTML('beforeend','<main><video></video><section><span>直播已结束</span></section></main>');
  });
  await until(()=>background.state.phase==='closed'&&closed[5],'unlabelled end card with an empty player and no live list');
  console.log('PASS: unchanged web DOM chat/gift intake, wrappers, notices and deduplication; background rejects DOM messages and preserves gates, end cards and teardown.');
}finally{await room.disconnect();await background.disconnect();}
