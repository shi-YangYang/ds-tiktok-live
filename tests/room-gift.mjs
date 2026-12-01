// Run the production observer in Chrome against local rendered DOM; no live account or network.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { chromePath,observeChat } from '../src/room.mjs';

const browser=await chromium.launch({executablePath:chromePath});
try{
  const page=await browser.newPage();
  await page.route('http://room.localhost/**',route=>route.fulfill({contentType:'text/html; charset=utf-8',
    body:'<div id="chatroom"></div><div id="GiftMenuLayout"></div><div id="GiftTrayLayout"><div data-message-id="old">旧观众 送出 玫瑰 ×1</div></div>'}));
  await page.goto('http://room.localhost/fixture');
  await page.evaluate(()=>{window.events=[];window.fishRead=e=>window.events.push(e);});
  await page.evaluate(observeChat);
  await page.evaluate(()=>{
    document.querySelector('#GiftMenuLayout').innerHTML='<div>面板 送出 玫瑰</div>';
    document.querySelector('#chatroom').innerHTML='<div class="webcast-chatroom___item" data-message-id="chat">小鱼：某某送了玫瑰</div>';
    document.querySelector('#GiftTrayLayout').insertAdjacentHTML('beforeend',
      '<div hidden>暗处送出玫瑰</div><div>送出玫瑰</div><div data-combo-id="g1"><b>海盐</b>送出玫瑰<span> ×3</span></div>');
  });
  await page.evaluate(()=>{
    const tray=document.querySelector('#GiftTrayLayout');
    tray.querySelector('[data-message-id="old"]').textContent='旧观众 送出 玫瑰 ×5';
    tray.querySelector('[data-combo-id]').outerHTML='<div data-combo-id="g1">海盐送出玫瑰 ×7</div>';
    tray.insertAdjacentHTML('beforeend','<div id="wrap"><div>泡泡 送给主播 2个灯牌</div><div id="no-id">小鲸送出了珊瑚 ×1</div></div>');
  });
  await page.evaluate(()=>{
    document.querySelector('#no-id').outerHTML='<div>小鲸送出了珊瑚 ×2</div>';
    document.querySelector('[data-combo-id="g1"]').remove();
    document.querySelector('#wrap').insertAdjacentHTML('beforeend','<div data-message-id="g2">海盐送出玫瑰</div>');
  });
  const events=await page.evaluate(()=>window.events.filter(e=>e.kind!=='state'));
  assert.deepEqual(events.filter(e=>e.kind==='chat').map(e=>[e.id,e.user,e.text]),[['chat','小鱼','某某送了玫瑰']]);
  const gifts=events.filter(e=>e.kind==='gift');
  assert.deepEqual(gifts.map(e=>[e.user,e.gift,e.count]),[['海盐','玫瑰',3],['泡泡','灯牌',2],['小鲸','珊瑚',1],['海盐','玫瑰',1]]);
  assert.equal(gifts[0].id,'g1');assert.equal(gifts.at(-1).id,'g2');assert.equal(new Set(gifts.map(e=>e.id)).size,4);
  console.log('PASS：可见礼物与弹幕分流；跳过旧记录、隐藏项及送礼面板；连击只触发一次。');
}finally{await browser.close();}
