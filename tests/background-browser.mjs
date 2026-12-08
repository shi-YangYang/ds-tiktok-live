// Fresh profile, loopback HTTP only. No live room, account or model requests.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {prepareBackgroundPage} from '../src/browser/background-browser.mjs';
import {findBrowser} from '../src/live/room.mjs';

const requests=[];
const server=createServer((request,response)=>{
  requests.push({path:request.url,userAgent:request.headers['user-agent'],clientHints:Object.fromEntries(Object.entries(request.headers).filter(([name])=>name.startsWith('sec-ch-ua')))});
  response.setHeader('content-type','text/html');response.end('<!doctype html><title>Background fixture</title>local');
});
server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
const profile=await mkdtemp(join(tmpdir(),'ds-background-test-'));let context;
try{
  context=await chromium.launchPersistentContext(profile,{executablePath:findBrowser(),headless:true,acceptDownloads:false,
    args:['--disable-background-networking','--disable-component-update','--proxy-server=http://127.0.0.1:9']});
  const page=context.pages()[0],cdp=await context.newCDPSession(page),version=await cdp.send('Browser.getVersion'),observations=[];
  assert.match(version.userAgent,/HeadlessChrome\//);
  async function inspect(page,phase){
    const path='/'+phase;await page.goto(origin+path,{waitUntil:'domcontentloaded'});
    const state=await page.evaluate(()=>({userAgent:navigator.userAgent,webdriver:navigator.webdriver,brands:navigator.userAgentData?.brands??null}));
    const request=requests.find(request=>request.path===path);assert.ok(request);
    assert.equal(request.userAgent,state.userAgent);assert.equal(state.webdriver,true);
    const observed={phase,userAgent:request.userAgent,clientHints:request.clientHints,brands:state.brands,webdriver:state.webdriver};observations.push(observed);return observed;
  }
  const before=await inspect(page,'account-before-prepare');
  assert.equal(before.userAgent,version.userAgent);assert.ok(Object.keys(before.clientHints).length>0);assert.ok(before.brands.length>0,'native account page retains UA hints');
  await prepareBackgroundPage(page);
  const prepared=await inspect(page,'room-after-prepare');
  assert.equal(prepared.userAgent,version.userAgent.replace(/HeadlessChrome\//g,'Chrome/'));assert.equal(prepared.webdriver,before.webdriver);
  const independent=await context.newPage(),fresh=await inspect(independent,'independent-account-page');
  assert.equal(fresh.userAgent,before.userAgent);assert.deepEqual(fresh.clientHints,before.clientHints);assert.deepEqual(fresh.brands,before.brands);assert.equal(fresh.webdriver,before.webdriver);
  console.log(JSON.stringify({onlyLoopback:true,engine:version.product,observations}));
  await cdp.detach();await context.close();
  console.log('PASS background-browser: native account UA/CH before prepare; only prepared room page receives compatibility override; independent page UA/CH and webdriver unchanged; localhost only');
}finally{await context?.close();await new Promise(resolve=>server.close(resolve));await rm(profile,{recursive:true,force:true});}
