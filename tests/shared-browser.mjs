// App-owned lease/lifecycle fixtures: no account, remote request or copied cookies.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {makeSharedBrowser} from '../src/browser/shared-browser.mjs';
import {makeCreatorWeb} from '../src/douyin/creator-web.mjs';
import {monitorProfile} from '../src/browser/monitor-profile.mjs';
const tick=()=>new Promise(r=>setImmediate(r));
class Page extends EventEmitter{
 closed=false;address='about:blank';
 isClosed(){return this.closed;}url(){return this.address;}
 async goto(url){this.address=url;}
 async bringToFront(){}
 locator(){return {count:async()=>0};}
 async evaluate(){return {status:200,text:JSON.stringify({status_code:0,user:{uid:'7710000000000000001',nickname:'fixture'}})};}
 async close(){if(!this.closed){this.closed=true;this.emit('close');}}
}
class Context extends EventEmitter{
 tabs=[];closed=false;pause=null;
 pages(){return this.tabs.filter(p=>!p.isClosed());}
 async newPage(){if(this.pause)await this.pause;const p=new Page();this.tabs.push(p);return p;}
 async close(){if(this.closed)return;this.closed=true;await Promise.all(this.tabs.map(p=>p.close()));this.emit('close');}
}
const runtime=await mkdtemp(join(tmpdir(),'shared-browser-')),started=[];
const mgr=makeSharedBrowser({runtime,launch:async(profile,opts)=>{assert.equal(profile,monitorProfile(runtime));assert.equal(opts.serviceWorkers,'block');assert.equal(opts.acceptDownloads,false);assert(opts.args.includes('--mute-audio'));assert(opts.args.includes('--no-proxy-server'));const ctx=new Context();started.push({profile,opts,ctx});return ctx;}});
try{
 const [room,creator]=await Promise.all([mgr.acquire('room',{headless:false}),mgr.acquire('creator',{mode:'inherit'})]);
 assert.equal(started.length,1);assert.equal(room.mode,'visible');assert.equal(creator.mode,'visible');
 const rp=await room.newPage(),cp=await creator.newPage();
 assert.deepEqual(room.pages(),[rp]);assert.deepEqual(creator.pages(),[cp]);
 assert.equal(await mgr.acquire('room',{headless:false}),room);
 await assert.rejects(mgr.acquire('background',{headless:true}),{code:'DOUYIN_BROWSER_MODE_BUSY'});
 assert.equal(started[0].ctx.closed,false);assert.equal(mgr.status().owners,2);
 let creatorClosed=0;creator.on('close',()=>{creatorClosed++;assert(cp.isClosed());});
 await creator.close();assert.equal(creatorClosed,1);assert.equal(rp.isClosed(),false);assert.equal(mgr.status().owners,1);
 await room.close();assert.equal(started[0].ctx.closed,true);assert.deepEqual(mgr.status(),{open:false,mode:null,owners:0});
 const bg=await mgr.acquire('room',{headless:true}),bp=await bg.newPage();assert.equal(started[1].opts.headless,true);
 const web=makeCreatorWeb({runtime,session:mgr,browserPath:()=>'/fixture'});
 assert.equal((await web.check()).phase,'verified');const count=started[1].ctx.tabs.length;
 await web.check();assert.equal(started[1].ctx.tabs.length,count,'checking must reuse the creator page');
 await assert.rejects(web.openLogin(),{code:'DOUYIN_BROWSER_MODE_BUSY'});
 assert.equal(bp.isClosed(),false);assert.equal(mgr.status().owners,2);assert(started[1].ctx.tabs.every(p=>!p.isClosed()));
 await web.close();await bg.close();
 await web.openLogin();assert.equal(started[2].opts.headless,false);await web.check();
 const live=await mgr.acquire('room',{headless:false}),lp=await live.newPage();
 await web.close();assert(!lp.isClosed());assert(!started[2].ctx.closed);await live.close();
 // A sole owner may explicitly switch mode; a competing owner cannot lose pages.
 const sole=await mgr.acquire('sole',{headless:true}),solePage=await sole.newPage();
 const promoted=await mgr.acquire('sole',{mode:'visible',allowModeChange:true});assert(solePage.isClosed());assert.equal(promoted.mode,'visible');await promoted.close();
 // A manual last-page close releases only that feature. Popups retain ownership.
 const a=await mgr.acquire('a'),b=await mgr.acquire('b'),ap=await a.newPage(),bp2=await b.newPage(),popup=new Page();
 ap.emit('popup',popup);await ap.close();assert.equal(mgr.status().owners,2);
 await popup.close();await tick();assert.equal(mgr.status().owners,1);assert(!bp2.isClosed());
 await started.at(-1).ctx.close();assert.deepEqual(mgr.status(),{open:false,mode:null,owners:0});
 // Release is serialized behind an in-flight new page and closes that page too.
 const slow=await mgr.acquire('slow');let resume;started.at(-1).ctx.pause=new Promise(r=>resume=r);
 const creating=slow.newPage(),closing=slow.close();resume();const sp=await creating;await closing;assert(sp.isClosed());
 await assert.rejects(slow.newPage(),/已关闭/);
 const auto=await mgr.acquire('automatic');assert.equal(auto.mode,'headless');assert.equal(started.at(-1).opts.headless,true);await auto.close();
 console.log('PASS one profile/browser; concurrent consumers; own-page isolation; inherited mode; true headless options; mode conflict preserves other lease; repeated checks reuse page; popup/user-close and pending-page shutdown.');
}finally{await mgr.close();await rm(runtime,{recursive:true,force:true});}
