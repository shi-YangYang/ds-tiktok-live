import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,mkdir,realpath,writeFile,readFile,rm,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {DSH_VERSION} from '../src/video/video-resource.mjs';
import {findBrowser} from '../src/live/room.mjs';

test('all sessions expose the same native and ds-live tools before the first turn; folders only set the workspace', {timeout:65000},async()=>{
  const root=fileURLToPath(new URL('../',import.meta.url));
  const dir=await realpath(await mkdtemp(join(tmpdir(),'ds-workspace-ui-'))), project=join(dir,'blue-sea'), runtime=join(dir,'runtime');
  await Promise.all([mkdir(runtime),mkdir(project)]);await writeFile(join(project,'user-owned.txt'),'untouched');
  if(process.env.DS_VIDEO_ENGINE){const base=join(runtime,'video-agent');await mkdir(base);await symlink(process.env.DS_VIDEO_ENGINE,join(base,'engine-'+DSH_VERSION),'dir');}
  const server=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,FISH_RUNTIME:runtime,FISH_PORT:'0',FISH_DESKTOP:'0'},stdio:['ignore','pipe','pipe']});
  let browser,logs='',page;
  try{
    const origin=await new Promise((res,rej)=>{
      const timer=setTimeout(()=>rej(Error('Server startup timed out '+logs)),9000);
      server.stdout.on('data',b=>{logs+=b;const url=logs.match(/ds-live (http:\/\/127\.0\.0\.1:\d+)/)?.[1];if(url){clearTimeout(timer);res(url);}});
      server.stderr.on('data',b=>logs+=b);server.once('exit',()=>{clearTimeout(timer);rej(Error('Server stopped '+logs));});
    });
    browser=await chromium.launch({executablePath:findBrowser(),headless:true});page=await browser.newPage({viewport:{width:1280,height:820}});
    await page.emulateMedia({reducedMotion:'reduce'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/settings');await page.getByRole('menuitem',{name:'智能体',exact:true}).click();
    const panel=page.locator('#settings-page-agent'), workspaceChip=panel.getByRole('button',{name:'选择工作区',exact:true});
    const open=panel.getByRole('button',{name:'打开本地工作区',exact:true}),dialog=panel.getByRole('dialog',{name:'打开本地工作区',exact:true});
    const count=async n=>page.waitForFunction(({n,path})=>[...document.querySelectorAll('[role="group"]')].find(e=>e.getAttribute('aria-label')===path)?.querySelectorAll('[data-row-key^="session:"]').length===n,{n,path:project});
    const get=async()=>await (await fetch(origin+'/api/agent/status',{headers:{'X-DS-Agent':'1'}})).json();
    const listTools=async()=>{
      const [res]=await Promise.all([
        page.waitForResponse(r=>r.url().endsWith('/api/agent/tools/inspect')&&r.request().method()==='POST'),
        panel.getByRole('button',{name:'工具',exact:true}).click()
      ]);
      const drawer=panel.getByRole('dialog',{name:'可用工具',exact:true});
      let result=[];
      if(process.env.DS_VIDEO_ENGINE){
        const response=await res.json();assert.equal(res.ok(),true,JSON.stringify(response));assert.equal(response.toolsKnown,true);
        await drawer.getByRole('textbox',{name:'筛选工具'}).waitFor();
        result=(await drawer.locator('code').allTextContents()).sort();
        assert.deepEqual(result,response.tools.map(t=>t.name).sort());
        for(const name of ['read','ask_user_question','ds_live_get_status','ds_video_render'])assert.ok(result.includes(name),name+' should be in the live registry');
        const search=drawer.getByRole('textbox',{name:'筛选工具'});await search.fill('ds_video_render');
        assert.ok(await drawer.locator('code').filter({hasText:/^ds_video_render$/}).isVisible());
      }else{
        await drawer.getByText('DSH 运行环境未就绪',{exact:true}).waitFor();
        assert.equal(await drawer.locator('code').count(),0);
      }
      await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});return result;
    };
    const defaults=await listTools();
    assert.equal((await get()).projects.length,0,'tool inspection must not create a user session');
    await open.click();await dialog.getByRole('textbox',{name:'工作区文件夹'}).fill(project);
    await dialog.getByRole('button',{name:'打开并新建会话'}).click();await dialog.waitFor({state:'hidden'});
    await count(1);await workspaceChip.filter({hasText:'blue-sea'}).waitFor();assert.equal((await get()).job?.workspace?.path,project);
    assert.deepEqual(await listTools(),defaults);
    await panel.getByRole('button',{name:'新会话',exact:true}).filter({hasText:/^新会话$/}).click();await count(2);
    assert.equal((await get()).projects.filter(j=>j.workspace?.path===project).length,2);
    const shots=process.env.DS_STUDIO_SHOTS;if(shots){await mkdir(shots,{recursive:true});await page.screenshot({path:join(shots,'general-workspace-desktop.png')});}
    await page.setViewportSize({width:390,height:844});const rail=panel.getByRole('button',{name:'打开侧栏',exact:true});
    await rail.click();await open.click();await dialog.waitFor();
    await page.waitForFunction(()=>document.activeElement?.id==='agent-workspace-path'); // after the open transition, not its transparent first frame
    const box=await dialog.boundingBox();assert.ok(box.width<=390&&box.x>=0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(shots)await page.screenshot({path:join(shots,'general-workspace-narrow.png')});
    await dialog.getByRole('button',{name:'取消',exact:true}).click();await panel.getByRole('button',{name:'会话操作',exact:true}).click();
    await page.getByRole('menuitem',{name:'删除会话',exact:true}).click();
    const deleteTitle='删除「'+(await get()).job.title+'」？';
    await Promise.all([page.waitForResponse(r=>r.url().endsWith('agent/sessions/remove')&&r.ok()),page.getByRole('dialog',{name:deleteTitle,exact:true}).getByRole('button',{name:'删除会话',exact:true}).click()]);
    assert.equal((await get()).projects.filter(j=>j.workspace?.path===project).length,1);
    assert.equal(await readFile(join(project,'user-owned.txt'),'utf8'),'untouched');assert.deepEqual(errors,[]);
    console.log('WORKSPACE_UI_OK: same '+defaults.length+' actual tools on both sides of folder selection, search returned native/product tools, inspect created no user conversation, external files kept on deletion.');
  }finally{await browser?.close();if(server.exitCode===null&&server.signalCode===null){const stop=once(server,'exit');server.kill('SIGTERM');await stop;}await rm(dir,{recursive:true,force:true});}
});
