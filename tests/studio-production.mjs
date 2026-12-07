import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeStudioAgent} from '../src/video/video-agent.mjs';
import {makeStudioTools} from '../src/agent/studio-tools.mjs';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';
const engine=process.env.DS_VIDEO_ENGINE;

test('default chat can prepare a file and register an actual local video with the production tools',{skip:!engine,timeout:55000},async t=>{
  const temp=await mkdtemp(join(tmpdir(),'ds-media-tools-')),runtime=join(temp,'.runtime');
  const steps=[['ds_project_write',{path:'scene.txt',content:'snow'}],['ds_general_read',{path:'scene.txt'}],['ds_mcp_list',{}],['ds_video_register',{path:'sample.mp4'}]];
  const returned=[];let proposed=[],seq=0;
  const desk=makeStudioAgent({runtime,model:()=>({model:'offline',baseUrl:'http://unused.invalid'}),resource:{state:{phase:'ready'},inspect:async()=>({phase:'ready'}),paths:async()=>videoRuntimePaths(engine)},controls:makeStudioTools({}),fetchImpl:async(_url,init)=>{
    const data=JSON.parse(init.body),done=data.messages.filter(m=>m.role==='tool');if(done.length)returned.push(JSON.stringify(done.at(-1).content));
    proposed=data.tools.map(t=>t.function.name);const step=steps[done.length],message=step?{role:'assistant',content:null,tool_calls:[{id:'media_'+(++seq),type:'function',function:{name:step[0],arguments:JSON.stringify(step[1])}}]}:{role:'assistant',content:'完成'};
    return Response.json({model:'offline',choices:[{index:0,message,finish_reason:step?'tool_calls':'stop'}]});
  }});
  try{
    const job=await desk.create(),cwd=join(runtime,'studio-agent','sessions',job.id,'files');
    const sample=fileURLToPath(new URL('../preview/live-keyboard.mp4',import.meta.url));await copyFile(sample,join(cwd,'sample.mp4'));
    await desk.start({id:job.id,prompt:'整理文案并登记这份本机短片。'});let s;const approvals=[];const end=Date.now()+43000;
    do{await new Promise(ok=>setTimeout(ok,60));s=await desk.status(job.id);if(s.approval){
      assert.ok(['ds_project_write','ds_video_register'].includes(s.approval.tool));approvals.push(s.approval.tool);
      desk.decide({id:job.id,permissionId:s.approval.id,allow:true});
    }}while(s.active&&Date.now()<end);
    assert.equal(s.job.phase,'completed',s.job.error);assert.deepEqual(approvals,['ds_project_write','ds_video_register']);
    assert.ok(steps.every(([name])=>proposed.includes(name)));assert.ok(returned.some(r=>r.includes('snow')));
    assert.equal(await readFile(join(cwd,'scene.txt'),'utf8'),'snow');assert.equal(s.job.artifacts.length,1);
    const file=await desk.artifactFile(job.id,s.job.artifacts[0].id);
    assert.ok((await readFile(file)).equals(await readFile(sample)));await assert.rejects(desk.artifactFile(job.id,'not-registered'));
    t.diagnostic('Default working directory: real text and verified, exportable MP4; explicit approval for each write.');
  }finally{await desk.close();await rm(temp,{recursive:true,force:true});}
});
