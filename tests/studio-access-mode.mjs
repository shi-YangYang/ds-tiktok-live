import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {studioAgentHttp} from '../src/agent/studio-agent-http.mjs';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {makeStudioAgent} from '../src/video/video-agent.mjs';
import {makeStudioTools} from '../src/agent/studio-tools.mjs';
import {makeAutonomy} from '../src/live/autonomy.mjs';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';

test('one resumed Harness session enforces native workspace access and ds-live confirmations',
  {skip:!process.env.DS_VIDEO_ENGINE,timeout:90000},async t=>{
    const tmp=await realpath(await mkdtemp(join(tmpdir(),'ds-access-'))),runtime=join(tmp,'runtime'),project=join(tmp,'workspace');
    await mkdir(project);
    const paths=videoRuntimePaths(process.env.DS_VIDEO_ENGINE),autonomy=makeAutonomy();
    let steps=[],results=[],sequence=0,next=0;
    const options={
      runtime,resource:{state:{phase:'ready'},inspect:async()=>({phase:'ready'}),paths:async()=>paths},
      controls:makeStudioTools({snapshot:()=>({room:'local',pending:0}),autonomy:autonomy.settings,configure:autonomy.configure}),
      model:async()=>({baseUrl:'http://fixture.invalid',model:'fixture',apiKey:'local-only'}),
      // The official worker still executes the tool call; only the model is a fixture.
      fetchImpl:async(_url,{body})=>{
        const d=JSON.parse(body),call=steps[next++],last=d.messages.at(-1);
        if(last.role==='tool')results.push(JSON.stringify(last.content));
        if(call)assert.ok(d.tools.some(t=>t.function.name===call[0]),'tool not advertised: '+call[0]);
        const message=call?{role:'assistant',content:null,tool_calls:[{id:'test_'+(++sequence),type:'function',function:{name:call[0],arguments:JSON.stringify(call[1])}}]}:{role:'assistant',content:'local fixture complete'};
        return Response.json({id:'local',model:'fixture',choices:[{index:0,message,finish_reason:call?'tool_calls':'stop'}],usage:{prompt_tokens:3,completion_tokens:2}});
      }
    };
    let desk=makeStudioAgent(options);
    const server=createServer((req,res)=>studioAgentHttp(desk)(req,res,new URL(req.url,'http://localhost').pathname));
    server.listen(0,'127.0.0.1');await once(server,'listening');
    t.after(async()=>{await desk.close();await new Promise(resolve=>server.close(resolve));await rm(tmp,{recursive:true,force:true});});
    const created=await desk.create('permission test',{workspacePath:project}),id=created.id;
    // Simulate a session created by a version that did not store an access mode.
    await desk.close();
    const meta=join(runtime,'studio-agent','sessions',id,'job.json'),old=JSON.parse(await readFile(meta,'utf8'));delete old.permissionPreset;await writeFile(meta,JSON.stringify(old));
    desk=makeStudioAgent(options);
    const mode=async()=> (await desk.status(id)).job.permissionPreset;
    const set=async(preset,confirmed=false)=>{
      const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/agent/sessions/permission',{method:'POST',headers:{'X-DS-Agent':'1','Content-Type':'application/json'},body:JSON.stringify({id,preset,confirmed})});
      const data=await res.json();if(!res.ok)throw Error(data.error);return data;
    };
    assert.deepEqual((await desk.status(id)).permission.options,['read-only','workspace-write','danger-full-access']);
    await assert.rejects(set('danger-full-access'));await assert.rejects(set('unknown'));
    assert.equal(await mode(),'workspace-write');
    const patch=file=>['apply_patch',{input:'*** Begin Patch\n*** Add File: '+file+'\n+yes\n*** End Patch'}];
    const save=file=>['ds_workspace_save',{path:file,content:'yes'}];
    const setAutonomy=['ds_live_set_autonomy',{intervalSeconds:75}];
    const docs=join(runtime,'studio-agent','sessions',id,'files');
    const turn=async(calls,expectedApproval=[])=>{
      steps=calls;next=0;results=[];const approvals=[];
      await desk.start({id,prompt:'本地权限验证 '+sequence});
      assert.ok(desk.running());await assert.rejects(set('workspace-write'));
      for(const until=Date.now()+22000;desk.running();){
        const {approval}=await desk.status(id);
        if(approval){approvals.push(approval.tool);desk.decide({id,permissionId:approval.id,allow:false});}
        if(Date.now()>until)throw Error('Timed out waiting for the native worker');await delay(25);
      }
      const {job}=await desk.status(id);assert.equal(job.phase,'replied',job.error);assert.deepEqual(approvals,expectedApproval);
      assert.equal(results.length,calls.length);return job;
    };
    const first=await turn([patch('workspace.txt')]);assert.equal(await readFile(join(project,'workspace.txt'),'utf8'),'yes\n');
    const originalSession=first.sessionId;
    await set('read-only');assert.equal(await mode(),'read-only');
    const limited=await turn([patch('blocked.txt'),save('blocked.md'),setAutonomy,['ds_live_get_status',{}]]);
    assert.equal(limited.sessionId,originalSession);assert.equal(autonomy.settings().intervalSeconds,60);
    await assert.rejects(readFile(join(project,'blocked.txt')),{code:'ENOENT'});await assert.rejects(readFile(join(docs,'blocked.md')),{code:'ENOENT'});
    assert.match(results[0],/read.only|sandbox|只读|仅可查看|denied|not permitted/i,'native result must report why the patch was denied');
    assert.match(results[1],/read.only|只读|仅可查看|denied/i);assert.match(results[2],/read.only|只读|仅可查看|denied/i);
    assert.match(results[3],/local|直播状态/);
    await desk.close();desk=makeStudioAgent(options);assert.equal(await mode(),'read-only');
    await set('danger-full-access',true);
    const full=await turn([patch('full.txt'),save('full.md'),setAutonomy],['ds_live_set_autonomy']);
    assert.equal(full.sessionId,originalSession);assert.equal(autonomy.settings().intervalSeconds,60);
    assert.equal(await readFile(join(project,'full.txt'),'utf8'),'yes\n');assert.equal(await readFile(join(docs,'full.md'),'utf8'),'yes');
    console.log('ACCESS_OK: legacy default workspace write; same native session denied writes in read-only, allowed them in full; ds-live denied read-only writes and still requested product confirmation in full; mode survived reopen.');
  });
