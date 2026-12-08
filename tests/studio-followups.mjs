import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {makeStudioAgent} from '../src/video/video-agent.mjs';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';

const wait=async fn=>{const end=Date.now()+30000;while(Date.now()<end){const result=await fn();if(result)return result;await new Promise(ok=>setTimeout(ok,35));}throw Error('Timed out waiting for local Harness transition');};
test('live Harness receives steering in the same native turn; next turns are editable FIFO and stop discards pending input',
  {skip:!process.env.DS_VIDEO_ENGINE,timeout:90000},async t=>{
    const root=await mkdtemp(join(tmpdir(),'studio-queue-')),paths=videoRuntimePaths(process.env.DS_VIDEO_ENGINE);
    const requests=[];let release,hold=true,askWrite=false;
    const resource={paths:async()=>paths,state:{phase:'ready'},inspect:async()=>({phase:'ready'})};
    const options={runtime:root,resource,controls:{},model:()=>({model:'queue-fixture',baseUrl:'http://local.invalid'}),fetchImpl:async(_url,opts)=>{
      const body=JSON.parse(opts.body);requests.push(body.messages);
      if(hold){hold=false;await new Promise(ok=>{release=ok;opts.signal.addEventListener('abort',ok,{once:true});});}
      const first=requests.length===1;
      const write=askWrite;askWrite=false;
      const message=write?{role:'assistant',content:null,tool_calls:[{id:'w1',type:'function',function:{name:'ds_project_write',arguments:JSON.stringify({path:'denied.txt',content:'do not write'})}}]}:first?{role:'assistant',content:null,tool_calls:[{id:'c1',type:'function',function:{name:'ds_project_list',arguments:'{}'}}]}:{role:'assistant',content:'OK '+requests.length};
      return Response.json({model:'queue-fixture',choices:[{index:0,message,finish_reason:(first||write)?'tool_calls':'stop'}]});
    }};
    const desk=makeStudioAgent(options);
    t.after(async()=>{release?.();await desk.close();await rm(root,{recursive:true,force:true});});
    const {id}=await desk.create();await desk.start({id,prompt:'ORIGINAL-TURN'});
    await wait(()=>requests.length===1);
    const status=await wait(async()=>{const s=await desk.status(id);return s.followups?.canSteer&&s;});
    const turnId=status.followups.turnId,base={id,turnId};
    await assert.rejects(desk.followup({...base,turnId:'stale',mode:'queue',prompt:'stale'}),/未发送/);
    const a=await desk.followup({...base,mode:'queue',prompt:'old text'});
    await desk.editQueue({...base,kind:'edit',itemId:a.itemId,prompt:'FOLLOW-TWO'});
    const b=await desk.followup({...base,mode:'queue',prompt:'DELETE-ME'});
    await desk.editQueue({...base,kind:'remove',itemId:b.itemId});
    await desk.followup({...base,mode:'queue',prompt:'FOLLOW-THREE'});
    assert.deepEqual((await desk.status(id)).followups.items.map(x=>x.prompt),['FOLLOW-TWO','FOLLOW-THREE']);
    assert.equal((await desk.followup({...base,mode:'steer',prompt:'CHANGE-COURSE'})).accepted,true);release();
    await wait(()=>!desk.running());
    const state=await desk.status(id),rows=state.job.messages;
    assert.equal(state.job.phase,'replied',state.job.error);
    assert.deepEqual(rows.filter(m=>m.role==='user').map(m=>m.text),['ORIGINAL-TURN','FOLLOW-TWO','FOLLOW-THREE']);
    assert.equal(rows[1].corrections[0].prompt,'CHANGE-COURSE');
    assert.match(JSON.stringify(requests[1]),/CHANGE-COURSE/);
    assert.doesNotMatch(JSON.stringify(requests[1]),/FOLLOW-TWO/);
    assert.match(JSON.stringify(requests[2]),/FOLLOW-TWO/);assert.match(JSON.stringify(requests[3]),/FOLLOW-THREE/);
    assert.doesNotMatch(JSON.stringify(requests),/DELETE-ME/);
    hold=askWrite=true;release=null;await desk.start({id,prompt:'ASK-BEFORE-WRITE'});await wait(()=>release);
    const approvalTurn=(await desk.status(id)).followups.turnId;
    await desk.followup({id,turnId:approvalTurn,mode:'queue',prompt:'DENIED-QUEUE'});release();
    const permission=await wait(async()=>(await desk.status(id)).approval);
    await assert.rejects(desk.followup({id,turnId:approvalTurn,mode:'steer',prompt:'NOT-AN-APPROVAL'}),/请先/);
    desk.decide({id,permissionId:permission.id,allow:false});
    await wait(()=>!desk.running());assert.doesNotMatch(JSON.stringify(requests),/DENIED-QUEUE|NOT-AN-APPROVAL/);
    hold=true;release=null;await desk.start({id,prompt:'STOP-HERE'});await wait(()=>release);
    const turn=(await desk.status(id)).followups.turnId;
    await desk.followup({id,turnId:turn,mode:'queue',prompt:'NEVER-SEND'});
    await wait(async()=>(await desk.status(id)).followups?.canSteer);
    await desk.followup({id,turnId:turn,mode:'steer',prompt:'CANCEL-THIS-STEER'});
    await desk.cancelSession(id);await desk.close();
    const reopened=makeStudioAgent(options);try{const s=await reopened.status(id);assert.equal(s.job.phase,'cancelled');assert.equal(s.followups,null);assert.equal(s.job.sessionReady,false);assert.equal(s.job.sessionId,null);assert.doesNotMatch(JSON.stringify(s.job.messages),/NEVER-SEND/);}finally{await reopened.close();}
  });
