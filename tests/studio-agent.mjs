import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,readdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {findBrowser} from '../src/live/room.mjs';
import {DSH_VERSION} from '../src/video/video-resource.mjs';
import {officialSdkTools} from './fixtures/harness-reference.mjs';
import {studioCatalogue} from '../src/agent/studio-capabilities.mjs';
import {makeStudioTools} from '../src/agent/studio-tools.mjs';
import {makeAutonomy} from '../src/live/autonomy.mjs';
import {settingsNavigation} from '../public/settings/services/navigation.js';

const root=dirname(dirname(fileURLToPath(import.meta.url))),engine=process.env.DS_VIDEO_ENGINE,delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,what,ms=12000){const end=Date.now()+ms;do{const v=await fn();if(v)return v;await delay(40);}while(Date.now()<end);throw Error('Timed out: '+what);}
test('direct controls: explicit arguments, a double check on approval, scoped workspace and refusal',async()=>{
  const a=makeAutonomy(),host={autonomy:a.settings,configure:a.configure,snapshot:()=>({room:'local'}),trial:()=>assert.fail('no trial should run')},bank=makeStudioTools(host);
  const directory=await mkdtemp(join(tmpdir(),'ds-operator-unit-')),ctx={directory,signal:new AbortController().signal,approve:async()=>false},run=(n,args,options={})=>bank.execute(n,args,{...ctx,...options});
  try{
    assert.ok(settingsNavigation.find(x=>!x.children&&x.key==='agent'));
    for(const args of [{},{intervalSeconds:181},{intervalSeconds:'75'},{enabled:'no'},{rehearsal:true}])await assert.rejects(run('ds_live_set_autonomy',args));
    await assert.rejects(run('shell',{command:'echo not mounted'}));
    assert.equal((await run('ds_live_set_autonomy',{intervalSeconds:75})).outcome,'denied');assert.equal(a.settings().intervalSeconds,60);
    await assert.rejects(run('ds_live_set_autonomy',{intervalSeconds:75},{approve:async()=>{a.configure({intervalSeconds:90});return true;}}),/已变化/);
    assert.equal(a.settings().intervalSeconds,90);
    assert.equal((await run('ds_live_trial_comment',{text:'测试'})).outcome,'denied');
    host.snapshot=()=>({room:'watching'});await assert.rejects(run('ds_live_trial_comment',{text:'测试'},{approve:()=>assert.fail()}),/不能/);
    assert.equal((await run('ds_workspace_save',{path:'notes.md',content:'one'})).data.path,'notes.md');assert.equal((await run('ds_workspace_read',{path:'notes.md'})).data.content,'one');await assert.rejects(run('ds_workspace_read',{path:'../model-settings.json'}));
  }finally{await rm(directory,{recursive:true,force:true});}
});
test('embedded UI matches the pinned SDK distribution, not just its class names',{skip:!engine},async()=>{
  const vendor=join(root,'public/settings/vendor/harness'),up=join(engine,'node_modules','@deepseek-ai');
  const shellFiles=['dsh-client-ui-layout/src/client/AppFrame.tsx','dsh-client-ui-sidebar/src/client/SidebarRoot.tsx','dsh-client-ui-workspace/src/client/rows/Rows.tsx'];
  const sources=[
    ...shellFiles.map(path=>['shell/@deepseek-ai/'+path,path]),
    ['trajectory/TrajectoryCell.tsx','dsh-client-ui-trajectory/src/client/TrajectoryCell.tsx'],
    ['conversation/UserMessageBubble.tsx','dsh-client-ui-primitives/src/client/UserMessageBubble.tsx'],
    ['conversation/InputBar.module.css','dsh-client-ui-conversation/src/client/skeleton/InputBar.module.css'],
    ['conversation/ConversationRoot.module.css','dsh-client-ui-conversation/src/client/skeleton/ConversationRoot.module.css'],
    ['conversation/TurnProcessNodeView.module.css','dsh-client-ui-chat/src/client/chat/TurnProcessNodeView.module.css'],
  ];
  for(const [local,published] of sources){
    const [actual,reference]=await Promise.all([readFile(join(vendor,local)),readFile(join(up,published))]);
    assert.ok(actual.equals(reference),local+' does not match the installed official '+published);
  }
  // The host bindings differ; the exported renderers themselves are from these
  // packages. This check would fail if the old HTML just adopted upstream data-*.
  for(const [name,from,signature] of [
    ['ConversationContent.tsx','dsh-client-ui-conversation/src/client/skeleton/','export function ConversationContent('],
    ['TurnProcessNodeView.tsx','dsh-client-ui-chat/src/client/chat/','export const TurnProcessNodeView ='],
  ]){
    const [actual,reference]=await Promise.all([readFile(join(vendor,'conversation',name),'utf8'),readFile(join(up,from,name),'utf8')]);
    const i=actual.indexOf(signature),j=reference.indexOf(signature);
    assert.ok(i>=0&&j>=0&&actual.slice(i)===reference.slice(j),'upstream renderer implementation changed: '+name);
  }
});
test('standalone DSH through the real settings UI and live business services',{skip:!engine,timeout:150000},async()=>{
  const runtime=await mkdtemp(join(tmpdir(),'ds-operator-e2e-')),out=process.env.DS_STUDIO_SHOTS,src=join(runtime,'video-agent');
  await mkdir(src);await symlink(engine,join(src,'engine-'+DSH_VERSION),'dir');if(out)await mkdir(out,{recursive:true});
  const folder=await mkdtemp(join(tmpdir(),'ds-project-integration-'));
  const guide=join(folder,'.agents','skills','opening');
  await mkdir(guide,{recursive:true});await writeFile(join(guide,'SKILL.md'),'LOCAL_SKILL_FIXTURE: penguin');
  const native=await officialSdkTools(engine),hostNames=studioCatalogue().map(t=>t.definition.name);
  const expected=[...new Set([...native,...hostNames])].sort();
  // This is a separately started upstream sdk profile, not the app's presentation list.
  assert.ok(native.includes('read')&&native.includes('skill')&&native.includes('apply_patch'));
  assert.ok(hostNames.includes('ds_live_get_status')&&hostNames.includes('ds_video_render'));
  let seq=0,gotHistory=false,advertised,ordinary,calls=0;const received=[],turnEvidence=[];
  const fixture=http.createServer(async(req,res)=>{
    const chunks=[];for await(const b of req)chunks.push(b);const d=JSON.parse(Buffer.concat(chunks).toString('utf8'));calls++;advertised=d.tools.map(t=>t.function.name).sort();
    const idx=d.messages.findLastIndex(m=>m.role==='user'&&JSON.stringify(m.content).includes('本轮用户消息：')),prompt=JSON.stringify(d.messages[idx]?.content||''),done=d.messages.slice(idx+1).filter(m=>m.role==='tool');
    turnEvidence.push({roles:d.messages.map(m=>m.role),user:prompt,after:done.length});
    let steps,answer;
    if(prompt.includes('查询状态并把间隔改为75秒')){
      steps=[['ds_live_get_status',{}],['ds_live_set_autonomy',{intervalSeconds:75}]];answer='已读回：自主内容间隔为 75 秒。';
    }else if(prompt.includes('做一份记录')){
      gotHistory=d.messages.slice(0,idx).some(m=>m.role==='assistant'&&JSON.stringify(m.content).includes('已读回'));
      steps=[['ds_workspace_save',{path:'工位记录.md',content:'本次间隔 75 秒。'}],['read',{file_path:'工位记录.md'}]];answer=['已保存本会话记录。','','## 工位记录','','- 自主内容间隔已从 **60 秒** 调整为 **75 秒**。','- 本次调整只影响自主内容，不会连接直播间。','','记录保存在 `工位记录.md`。'].join('\n');
    }else if(prompt.includes('将间隔改成120秒')){steps=[['ds_live_set_autonomy',{intervalSeconds:120}]];answer='未修改间隔。';}
    else if(prompt.includes('将间隔改成110秒')){steps=[['ds_live_set_autonomy',{intervalSeconds:110}]];answer='停止。';}
    else if(prompt.includes('在所选目录查开场说明')){steps=[['read',{file_path:'.agents/skills/opening/SKILL.md'}],['ds_skill_list',{}],['ds_skill_read',{name:'opening'}],['ds_live_get_status',{}]];answer='已查阅项目说明和本机状态。';}
    else if(prompt.includes('让本人选海水颜色')){steps=[['ask_user_question',{questions:[{id:'sea',header:'颜色',question:'请选择海水的颜色',options:[{label:'靛蓝'},{label:'碧绿'}]}]}]];answer='已收到颜色选择。';}
    else{steps=[];answer='独立会话已就绪。';}
    if(done.length)received.push({tool:steps[done.length-1]?.[0],content:done.at(-1).content});
    const step=steps[done.length],message=step?{role:'assistant',content:null,tool_calls:[{id:'op_'+(++seq),type:'function',function:{name:step[0],arguments:JSON.stringify(step[1])}}]}:{role:'assistant',content:answer};
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({id:'op-fixture',model:'fixture',choices:[{index:0,message,finish_reason:step?'tool_calls':'stop'}],usage:{prompt_tokens:5,completion_tokens:3}}));
  });
  await new Promise(r=>fixture.listen(0,'127.0.0.1',r));
  await writeFile(join(runtime,'model-settings.json'),JSON.stringify({mode:'api',model:'fixture',baseUrl:'http://127.0.0.1:'+fixture.address().port,apiKey:'FIXTURE_KEY_NOT_REAL',verified:true}));
  const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,FISH_RUNTIME:runtime,FISH_PORT:'0',FISH_DESKTOP:'0',FISH_DESKTOP_SOURCE:'0'},stdio:['ignore','pipe','pipe']});
  let log='',stderr='',browser,page;child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>stderr+=b);
  try{
    const origin=await wait(()=>log.match(/ds-live (http:\/\/127\.0\.0\.1:\d+)/)?.[1],'isolated server');const ah={'X-DS-Agent':'1'},vh={'X-DS-Video':'1'};
    const get=async(p,h={})=>(await fetch(origin+'/api/'+p,{headers:h})).json();
    const post=async(p,h,body)=>(await fetch(origin+'/api/'+p,{method:'POST',headers:{...h,'Content-Type':'application/json'},body:JSON.stringify(body)}));
    const s=()=>get('agent/status',ah),v=()=>get('video/status',vh),aut=()=>get('autonomy');
    assert.equal((await v()).projects.length,0);assert.equal((await s()).projects.length,0);
    assert.equal((await post('agent/create',{...ah,Origin:'https://foreign.invalid'},{})).status,403);assert.equal((await post('agent/create',vh,{})).status,403);
    const prior=await (await post('video/create',vh,{})).json();
    browser=await chromium.launch({executablePath:findBrowser(),headless:true});page=await browser.newPage({viewport:{width:1280,height:820}});await page.emulateMedia({reducedMotion:'reduce'});
    const jsErrors=[];page.on('pageerror',e=>jsErrors.push(e.message));await page.goto(origin+'/settings');
    const nav=page.getByRole('navigation',{name:'设置分类'});await nav.getByRole('menuitem',{name:'智能体',exact:true}).click();
    const panel=page.locator('#settings-page-agent'),input=panel.getByRole('textbox',{name:'发给 Agent 的消息'}),send=panel.getByRole('button',{name:'发送',exact:true});
    const tab=name=>panel.getByRole('tab',{name,exact:true});const inViewport=async locator=>{const box=await locator.boundingBox(),size=page.viewportSize();return box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=size.width+1&&box.y+box.height<=size.height+1;};
    const rootFits=()=>page.evaluate(()=>{const e=document.documentElement;return e.scrollWidth<=innerWidth+1&&e.scrollHeight<=innerHeight+1;});
    await tab('对话').waitFor();assert.equal(await nav.isVisible(),false,'the selected agent should use the whole settings window');
    // These are the public DOM contracts of upstream AppFrame, Rows, ConversationContent, InputBar,
    // UserContent and TurnProcessNodeView. Also check source provenance separately.
    assert.equal(await panel.locator('[data-shell-overlay]').count(),1,'upstream AppFrame overlay was mounted');
    await panel.locator('[data-side="sidebar"]').waitFor({state:'attached'});
    const treeRow=id=>panel.locator('[role="treeitem"][data-row-key="session:'+id+'"]');
    const content=panel.locator('[data-conversation-content]');
    const seat=content.locator('[data-composer-seat]'),card=seat.locator('[data-composer-card]');
    await card.waitFor();assert.equal(await card.getByRole('textbox',{name:'发给 Agent 的消息'}).count(),1);
    assert.equal(await seat.locator('[data-composer-dock]').count(),1);
    assert.ok(await inViewport(input));assert.ok(await rootFits());
    await panel.getByRole('button',{name:'工具',exact:true}).click();
    const toolsPane=panel.getByRole('dialog',{name:'可用工具',exact:true});await toolsPane.locator('code').first().waitFor();assert.deepEqual((await toolsPane.locator('code').allTextContents()).sort(),expected);
    await page.keyboard.press('Escape');await toolsPane.waitFor({state:'hidden'});
    await input.fill('查询状态并把间隔改为75秒');await send.click();await panel.getByText('间隔：60 秒 → 75 秒',{exact:true}).waitFor();
    assert.equal((await aut()).intervalSeconds,60);let snap=await s();const id=snap.job.id,first=snap.approval.id;assert.notEqual(id,prior.id);assert.equal((await v()).projects.length,1);
    assert.deepEqual(advertised,expected,'fresh default chat exposes upstream defaults plus all product tools');
    ordinary=[...advertised];
    if(out)await page.screenshot({path:join(out,'harness-approval.png')});
    assert.equal((await post('agent/decision',ah,{id:prior.id,permissionId:first,allow:true})).status,400);
    await panel.getByRole('button',{name:'允许本次'}).click();await panel.getByText('已读回：自主内容间隔为 75 秒。',{exact:true}).waitFor();
    assert.equal((await aut()).intervalSeconds,75);assert.ok(received.some(r=>JSON.stringify(r).includes('intervalSeconds')&&JSON.stringify(r).includes('75')));assert.equal((await post('agent/decision',ah,{id,permissionId:first,allow:true})).status,400);
    await input.fill('做一份记录');await send.click();await panel.getByText('已保存本会话记录。',{exact:true}).waitFor();assert.ok(gotHistory);assert.ok(received.some(r=>r.tool==='read'&&JSON.stringify(r.content).includes('本次间隔 75 秒。')),'native read executed in default session cwd');snap=await s();assert.ok(snap.files.some(f=>f.path==='工位记录.md'));
    assert.equal(await (await fetch(origin+'/api/agent/file?'+new URLSearchParams({id,path:'工位记录.md'}),{headers:ah})).text(),'本次间隔 75 秒。');
    await panel.getByRole('heading',{name:'工位记录',exact:true}).waitFor();await panel.locator('code').filter({hasText:/^工位记录\.md$/}).first().waitFor();
    assert.ok(await panel.locator('li').filter({hasText:'本次调整只影响自主内容'}).isVisible());
    await panel.locator('[role="treeitem"][data-row-key^="workspace:"]').first().waitFor();
    const secondBubble=content.locator('[data-message-bubble]').filter({hasText:'做一份记录'});await secondBubble.waitFor();
    assert.ok(await content.locator('[data-turn-process]').count()>0,'completed tool turn rendered by the upstream process view');
    assert.ok(await inViewport(input));if(out)await page.screenshot({path:join(out,'harness-desktop.png')});
    await tab('轨迹').click();assert.equal(await tab('轨迹').getAttribute('aria-selected'),'true');
    const traceEvent=snap.job.events.find(x=>x.label==='DSH 已连接');assert.ok(traceEvent);await panel.getByRole('region',{name:'执行轨迹'}).locator('[data-kind="system"]').getByText(traceEvent.label,{exact:true}).first().waitFor();
    if(out)await page.screenshot({path:join(out,'harness-trace.png')});await tab('对话').click();
    await page.setViewportSize({width:390,height:844});
    const drawer=panel.getByRole('button',{name:'打开侧栏',exact:true});await drawer.waitFor();assert.ok(await inViewport(drawer));
    await drawer.click();const row=treeRow(snap.job.id);await row.click();await drawer.waitFor();assert.ok(await inViewport(input));assert.ok(await inViewport(send));assert.ok(await rootFits());
    if(out)await page.screenshot({path:join(out,'harness-mobile.png')});await page.setViewportSize({width:1280,height:820});
    await input.fill('将间隔改成120秒');await send.click();await panel.getByRole('button',{name:'拒绝',exact:true}).click();await panel.getByText('未修改间隔。',{exact:true}).waitFor();assert.equal((await aut()).intervalSeconds,75);
    await input.fill('将间隔改成110秒');await send.click();await panel.getByText('间隔：75 秒 → 110 秒',{exact:true}).waitFor();const pending=(await s()).approval.id;
    await panel.getByRole('button',{name:'停止任务'}).click();await wait(async()=>!(await s()).active,'stopped');assert.equal((await post('agent/decision',ah,{id,permissionId:pending,allow:true})).status,400);assert.equal((await aut()).intervalSeconds,75);
    await panel.getByRole('button',{name:'新会话',exact:true}).filter({hasText:/^新会话$/}).click();await wait(async()=>(await s()).projects.length===2,'new thread');
    const fresh=await s();assert.notEqual(fresh.job.id,id);assert.deepEqual(fresh.job.messages,[]);assert.deepEqual(fresh.files,[]);
    const old=await get('agent/status?id='+id,ah);assert.ok(old.job.messages.length>=8);assert.ok(old.job.messages.flatMap(m=>m.actions||[]).some(a=>a.status==='denied'));
    assert.equal((await get('agent/status?id='+prior.id,ah)).code,'AGENT_SESSION_MISSING');assert.equal((await get('video/status?id='+id,vh)).code,'VIDEO_PROJECT_MISSING');
    assert.equal((await v()).projects.length,1);assert.equal((await v()).job.id,prior.id);
    const earlier=treeRow(old.job.id);await earlier.click();await panel.getByRole('heading',{name:'工位记录',exact:true}).waitFor();
    // Open a real folder in the same UI, not a session-private video or scratch directory.
    await panel.getByRole('button',{name:'打开本地工作区',exact:true}).first().click();
    const openFolder=panel.getByRole('dialog',{name:'打开本地工作区'});
    await openFolder.getByLabel('工作区文件夹').fill(folder);
    await openFolder.getByRole('button',{name:'打开并新建会话'}).click();
    await openFolder.waitFor({state:'hidden'});
    const projectInput=panel.getByPlaceholder('发送消息，或描述要完成的任务…');
    await projectInput.fill('在所选目录查开场说明，并查看本机导播状态。');await send.click();
    await panel.getByText('已查阅项目说明和本机状态。',{exact:true}).waitFor();
    assert.deepEqual(advertised,ordinary,'opening a folder must not change model-visible tools');
    assert.ok(received.some(r=>r.tool==='read'&&JSON.stringify(r.content).includes('LOCAL_SKILL_FIXTURE: penguin')),'native read executed against selected cwd');
    assert.ok(received.some(v=>JSON.stringify(v).includes('LOCAL_SKILL_FIXTURE: penguin')));
    assert.deepEqual((await s()).job.messages.at(-1).actions.filter(a=>a.tool.startsWith('ds_')).map(a=>[a.tool,a.status]),[['ds_skill_list','done'],['ds_skill_read','done'],['ds_live_get_status','done']]);
    await input.fill('让本人选海水颜色。');await send.click();
    await panel.getByRole('radio',{name:/靛蓝/}).check();await panel.getByRole('button',{name:'提交回答',exact:true}).click();
    await panel.getByText('已收到颜色选择。',{exact:true}).waitFor();
    assert.ok(received.some(r=>r.tool==='ask_user_question'&&JSON.stringify(r.content).includes('靛蓝')),'user choice reached the original Harness tool call');
    await panel.getByRole('button',{name:'返回 ds-live',exact:true}).click();await nav.waitFor();
    await nav.getByText('抖音连接',{exact:true}).click();await nav.getByText('ai视频',{exact:true}).click();
    const vp=page.locator('#settings-page-video');await vp.getByRole('tab',{name:'制作任务'}).waitFor();assert.equal(await vp.getByRole('tab',{name:'Agent 对话'}).count(),0);assert.equal((await v()).job.messages.length,0);
    assert.deepEqual(jsErrors,[]);
    console.log('STUDIO_OK: official SDK reference',native.length,'+ ds-live',hostNames.length,'=',ordinary.length,'model-visible tools; same set with/without selected folder; native read returned real content from both directories; ds-live status, one-shot approval, denial, cancellation, conversation history, UI and isolation preserved. Local model fixture calls:',calls);
  }catch(e){console.log('STUDIO_FAILURE',JSON.stringify({turnEvidence,advertised}),String(e),log.slice(-1000),stderr.slice(-1200));if(page){console.log((await page.locator('body').innerText().catch(()=>'' )).slice(-2500));if(out)await page.screenshot({path:join(out,'harness-failure.png')}).catch(()=>{});}throw e;}
  finally{await browser?.close();if(child.exitCode===null&&child.signalCode===null){const closed=once(child,'exit');child.kill('SIGTERM');await closed;}fixture.closeAllConnections();await new Promise(r=>fixture.close(r));await rm(runtime,{recursive:true,force:true});await rm(folder,{recursive:true,force:true});}
});
