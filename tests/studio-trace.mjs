import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {makeStudioAgent} from '../src/video/video-agent.mjs';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';

test('real SDK publishes a child tree, timed steps and per-run provider usage; missing counters remain unknown',
  {skip:!process.env.DS_VIDEO_ENGINE,timeout:65000},async t=>{
  const runtime=await mkdtemp(join(tmpdir(),'ds-trajectory-')),paths=videoRuntimePaths(process.env.DS_VIDEO_ENGINE);
  let requests=0,delegated=false,missing=false,childRequests=0;
  const message=(content)=>({role:'assistant',content});
  const options={runtime,resource:{state:{phase:'ready'},inspect:async()=>({phase:'ready'}),paths:async()=>paths},controls:{},
    model:async()=>({baseUrl:'http://local.invalid',model:'trace-fixture'}),
    fetchImpl:async(url,{body})=>{
      const index=++requests;
      const req=JSON.parse(body),child=req.messages.some(m=>m.role==='user'&&JSON.stringify(m.content).includes('CHILD_ONLY_PRIVATE_TASK'));
      let answer;
      if(!delegated&&!missing){
        assert.ok(req.tools.some(t=>t.function.name==='subagent'));
        delegated=true;answer={role:'assistant',content:null,tool_calls:[{id:'PRIVATE_TOOL_CALL_ID',type:'function',function:{name:'subagent',arguments:JSON.stringify({name:'reader',description:'check isolated fixture',prompt:'CHILD_ONLY_PRIVATE_TASK'})}}]};
      }else if(child){childRequests++;answer=message('CHILD_PRIVATE_OUTPUT');}
      else{if(!missing)await delay(160);answer=message('ROOT_PUBLIC_ANSWER');}
      const usage={prompt_tokens:12,completion_tokens:7,total_tokens:19,
        ...(index===1?{prompt_cache_hit_tokens:8}:index===2?{prompt_tokens_details:{cached_tokens:0}}:{})};
      return Response.json({model:req.model,choices:[{index:0,message:answer,finish_reason:answer.tool_calls?'tool_calls':'stop'}],...(!missing?{usage}:{})});
    }};
  let desk=makeStudioAgent(options);t.after(async()=>{await desk.close();await rm(runtime,{recursive:true,force:true});});
  const {id}=await desk.create();
  async function run(prompt){
    await desk.start({id,prompt});let state;
    for(let i=0;i<360;i++){state=await desk.status(id);if(!state.active)break;await delay(75);}
    assert.equal(state.active,null);assert.equal(state.job.phase,'replied',state.job.error);
    return state.job.messages.filter(m=>m.role==='assistant').at(-1).trace;
  }
  const first=await run('ROOT_PARENT_TASK');assert.ok(childRequests>0);
  assert.equal(first.agents.length,1);assert.equal(first.agents[0].parent,0);const child=first.agents[0].id;
  assert.ok(first.agents[0].startedAt>0);
  assert.ok(first.events.some(e=>e.kind==='assistant/message'&&e.agent===child));
  assert.ok(first.events.some(e=>e.kind==='turn/end'&&e.ms>=0&&e.agent===child));
  assert.ok(first.events.some(e=>e.kind==='tool/result'&&e.name==='subagent'&&e.ms>=0&&e.call===1));
  assert.deepEqual(first.usage,{requests,reported:requests,input:12*requests,output:7*requests,total:19*requests,cache:{reported:2,input:24,hit:8}});
  assert.doesNotMatch(JSON.stringify(first),/CHILD_ONLY_PRIVATE_TASK|CHILD_PRIVATE_OUTPUT|PRIVATE_TOOL_CALL_ID|ROOT_PARENT_TASK/);
  const n=requests;missing=true;const second=await run('NO_PROVIDER_USAGE');
  assert.deepEqual(second.usage,{requests:requests-n,reported:0,input:0,output:0,total:0});
  assert.ok(second.events.filter(e=>e.kind==='assistant/message').every(e=>e.tokens===undefined));assert.deepEqual(second.agents,[]);
  await desk.close();desk=makeStudioAgent(options);
  assert.deepEqual((await desk.status(id)).job.messages.filter(m=>m.role==='assistant').map(m=>m.trace),[first,second]);
  console.log('TRACE_OK: '+JSON.stringify({children:first.agents,usage:first.usage,unknown:second.usage,childTurn:first.events.find(e=>e.agent===child&&e.kind==='turn/end')}));
});
