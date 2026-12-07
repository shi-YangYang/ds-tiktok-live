// Offline Playwright contract; the fixture never opens a browser or account.
// A local marker is a hint, never proof: its fixture database has no secret columns.
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,access} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {EventEmitter} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {makeDirectLogin} from '../src/browser/direct-login.mjs';
import {localSessionState} from '../src/browser/direct-session-state.mjs';
import {monitorProfile} from '../src/browser/monitor-profile.mjs';

const root=await mkdtemp(join(tmpdir(),'ds-official-account-')),profile=join(root,'direct-official-browser','profile');
const dir=join(profile,'Default','Network'),file=join(dir,'Cookies'),account='https://www.douyin.com/aweme/v1/web/user/profile/self/';
const self='https://www.douyin.com/user/self',home='https://www.douyin.com/';
const identity={uid:'12345',sec_uid:'MS4wLjABAAAAfixture_only_nonexistent_account_credential_free'};
const live={body:{status_code:0,user:identity}},guestPageReply={body:{status_code:8}};
const contexts=[],navigations=[];
let expectedProfile=profile,documentStatus=200,personalRedirect='',gate=false,pagesRespond=()=>[],db;
function launch(path,opt){
  assert.equal(path,expectedProfile);
  const c=new EventEmitter(),tabs=[],headless=opt.headless;
  let closed=false;
  function tab(){
    const p=new EventEmitter();let url='about:blank',tabClosed=false;
    const frame={url:()=>url};
    p.url=()=>url;p.mainFrame=()=>frame;p.isClosed=()=>tabClosed;
    p.goto=async u=>{
      assert([self,home].includes(u),'only the official account page may be opened');
      url=u===self&&personalRedirect?'https://www.douyin.com/user/'+personalRedirect:u; navigations.push({c,p,url:u});
      if(u===self&&documentStatus===200){
        // An account response can arrive before DOMContentLoaded/goto completion.
        for(const item of pagesRespond({headless,c,p})||[]){
          const dest=item.url||account;
          const request={url:()=>dest,method:()=>item.method||'GET',resourceType:()=>item.kind||'xhr',
            frame:()=>item.subframe?{url:()=>url}:frame};
          const r={url:()=>dest,request:()=>request,status:()=>item.http||200,
            headerValue:async k=>k.toLowerCase()==='content-type'?(item.mime||'application/json; charset=utf-8'):null,
            json:async()=>{if(item.malformed)throw Error('not JSON');return item.body;}};
          p.emit('response',r);
        }
      }
      return {status:()=>u===self?documentStatus:200};
    };
    p.evaluate=async fn=>{assert.equal(fn.name,'showsPlatformGate','only platform gate UI is read');return gate;};
    p.close=async()=>{if(!tabClosed){tabClosed=true;tabs.splice(tabs.indexOf(p),1);p.emit('close');}};
    tabs.push(p);return p;
  }
  c.pages=()=>[...tabs];c.newPage=async()=>tab();c.close=async()=>{
    if(!closed){closed=true;await Promise.all([...tabs].map(t=>t.close()));c.emit('close');}
  };
  contexts.push({c,headless});tab();return c;
}
const mgr=makeDirectLogin(root,{launch,findBrowser:()=>'/fixture/browser',accountTimeoutMs:60,checkTimeoutMs:600,loginTimeoutMs:2200,pollMs:10});
const wait=async fn=>{const deadline=Date.now()+2000;while(!fn()){assert(Date.now()<deadline,'fixture observation timed out');await sleep(6);}};
function start(){
  const states=[],job={states,settled:false,done:null,result:null};
  job.done=mgr.acquire({onStatus:s=>states.push(s)}).then(value=>({value}),error=>({error})).then(result=>{job.result=result;job.settled=true;return result;});
  return job;
}
const has=(j,s)=>j.states.some(x=>x.phase===s);
async function settleOrCancel(job){
  if(!job.settled)await mgr.cancel();
  const result=await job.done;
  assert(!result.value,'unexpected authenticated browser lease');assert(!has(job,'login_ready'),'unexpected sign-in success');
  return [result.error?.message,...job.states.map(s=>s.detail)].filter(Boolean).join(' ');
}

try{
  // Manual confirmation does not wait for a cookie DB entry or close/flush a
  // possibly locked browser. It rechecks in a different tab of the same context.
  pagesRespond=()=>[guestPageReply];
  const first=start();await wait(()=>has(first,'login_required')&&navigations.length>0);
  assert.equal(localSessionState(profile),'absent');
  const firstCtx=contexts[0].c,initial=navigations[0].p;assert.equal(navigations[0].url,home);
  pagesRespond=()=>[live];assert(mgr.recheck());
  const firstResult=await first.done;assert.ifError(firstResult.error);
  assert.equal(firstResult.value,null);assert(has(first,'login_ready'));
  assert.deepEqual(contexts.map(x=>x.headless),[false]);
  assert(navigations.some(n=>n.c===firstCtx&&n.p!==initial&&n.url===self),'recheck must use a fresh tab, not the original sign-in page');

  await mkdir(dir,{recursive:true});db=new DatabaseSync(file);
  db.exec('CREATE TABLE cookies(host_key TEXT, name TEXT,path TEXT,is_secure INTEGER,is_httponly INTEGER,top_frame_site_key TEXT,expires_utc INTEGER)');
  const now=Date.now(),valid=BigInt(now+11644473600000+86400000)*1000n;
  const add=(over={})=>{const vals={host:'.douyin.com',name:'sessionid',path:'/',secure:1,http:1,partition:'',expiry:valid,...over};
    db.prepare('INSERT INTO cookies VALUES (?,?,?,?,?,?,?)').run(...Object.values(vals));};
  for(const bad of [{host:'other.invalid'},{name:'guest'},{path:'/else'},{http:0},{secure:0},{partition:'https://example.invalid'}]){
    add(bad);assert.equal(localSessionState(profile,now),'absent');
  }
  add({expiry:1n});assert.equal(localSessionState(profile,now),'expired');
  add();assert.equal(localSessionState(profile,now),'present');db.close();db=null;

  personalRedirect=identity.sec_uid;const second=await mgr.acquire();assert(second);assert.deepEqual(contexts.map(x=>x.headless),[false,true]);
  await second.close();personalRedirect='';
  // Even with the valid marker, HTTP 200 HTML, status_code=0 without both IDs,
  // a positive-looking unrelated response and no account response are all inconclusive.
  for(const items of [[],[guestPageReply],[{...live,mime:'text/html'}],[{malformed:true}],[{body:{status_code:0,user:{...identity,uid:'0'}}}],
    [{body:{status_code:0,user:{uid:identity.uid}}}],[{body:{status_code:0,user:{...identity,sec_uid:'0'}}}],[{body:{status_code:31415,user:identity}}],
    [{...live,url:'https://other.invalid/aweme/v1/web/user/profile/self/'},{...live,subframe:true},{...live,method:'POST'},{...live,url:home+'some-other-path/'}]]){
    pagesRespond=()=>items;
    const j=start();
    await wait(()=>j.settled||j.states.some(s=>s.phase==='login_required'&&/未能确认/.test(s.detail)));
    const detail=await settleOrCancel(j);
    assert.match(detail,/核验|核实|确认|检查|响应|回执|暂时|暂未|未返回|无法判断/u,'unknown receipt must be described as inconclusive');
    assert.doesNotMatch(detail,/抖音(?:已经|已)?(?:明确)?(?:退出|撤销|要求重新登录)|登录(?:已经|已)失效/u,'unknown response must not be called a revoked session');
  }

  // An explicit guest/revoked response differs from a blocked or unavailable check.
  documentStatus=401;pagesRespond=()=>[];const guest=start();
  await wait(()=>guest.settled||guest.states.some(s=>/未登录|重新登录|过期|失效|撤销/.test(s.detail)));
  assert.match(await settleOrCancel(guest),/未登录|重新登录|过期|失效|撤销/u);
  documentStatus=200;pagesRespond=()=>[{...live,http:403}];await assert.rejects(mgr.acquire(),/验证|未开放|拒绝|限制/);
  pagesRespond=()=>[live];documentStatus=403;await assert.rejects(mgr.acquire(),/验证|未开放|拒绝|限制/);
  documentStatus=200;gate=true;await assert.rejects(mgr.acquire(),/验证|未开放|拒绝|限制/);gate=false;

  // Cancel a pending check, then prove the same retained profile and manager
  // can be reused without any late callback granting a lease after cancellation.
  pagesRespond=()=>[];const previous=navigations.length,cancelled=start();
  await wait(()=>navigations.length>previous);await mgr.cancel();
  assert.equal((await cancelled.done).value,null);assert(has(cancelled,'closed'));assert(!has(cancelled,'login_ready'));
  await access(file);pagesRespond=()=>[live];const fresh=await mgr.acquire();assert(fresh);await fresh.close();
  await mgr.forget();assert.equal(localSessionState(profile),'absent');
  // The first mode created an app-owned room profile, with no manager consent
  // file or cookie metadata. A valid official receipt must still reuse it.
  expectedProfile=join(root,'room-profile');await mkdir(expectedProfile);
  let resolutions=0;
  const shared=makeDirectLogin(root,{profileFor:runtime=>{assert.equal(runtime,root);++resolutions;return expectedProfile;},
    launch,findBrowser:()=>'/fixture/browser',accountTimeoutMs:60,loginTimeoutMs:2200,pollMs:10});
  try{
    const base=contexts.length;
    const ctx=await shared.acquire();assert(ctx);await ctx.close();
    assert.deepEqual(contexts.slice(base).map(x=>x.headless),[true]);
    // A room explicitly asked for renewed sign-in. Open a visible window on
    // the same profile one time instead of re-probing headless and looping.
    const notices=[];const prompted=shared.acquire({forceInteractive:true,onStatus:s=>notices.push(s)});
    await wait(()=>notices.some(x=>x.phase==='login_required'));
    assert.deepEqual(contexts.slice(base).map(x=>x.headless),[true,false]);
    assert(shared.recheck());assert.equal(await prompted,null);
    assert.equal(notices.at(-1).phase,'login_ready');assert.match(notices.at(-1).detail,/后台监控/);
    assert.equal(resolutions,2,'one stable profile selection per acquisition');
    await assert.rejects(shared.forget(),/共用/);await access(expectedProfile);
    // Migration retains the previously signed-in creator profile in place.
    expectedProfile=join(root,'creator-browser');await mkdir(expectedProfile);
    assert.equal(monitorProfile(root),expectedProfile);
    const migrated=await shared.acquire();assert(migrated);await migrated.close();
    assert.equal(contexts.at(-1).headless,true);await assert.rejects(shared.forget(),/共用/);
  }finally{await shared.cancel();}
  console.log('PASS: official JSON is required; visible recheck without a local marker; authenticated headless lease; shared profile reuse + interactive recovery; guest vs unknown; denial, timeout and cancellation; metadata-only fixture; no live room.');
}finally{db?.close();await mgr.cancel();await rm(root,{recursive:true,force:true});}
