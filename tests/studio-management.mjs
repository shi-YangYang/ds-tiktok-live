import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import http from 'node:http';
import {makeStudioManagement} from '../src/agent/studio-management.mjs';
import {makeStudioAgent} from '../src/video/video-agent.mjs';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';

test('automation: explicit per-task consent, local-only tools, isolated model result, no restart replay',async()=>{
  const runtime=await mkdtemp(join(tmpdir(),'ds-settings-')),requests=[],reads=[];
  const host=http.createServer(async(req,res)=>{const chunks=[];for await(const c of req)chunks.push(c);requests.push(JSON.parse(Buffer.concat(chunks)));res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:'prepared'}}]}));});
  await new Promise(r=>host.listen(0,'127.0.0.1',r));
  let clock=1000;
  const opts={runtime,model:()=>({model:'fixture',baseUrl:'http://127.0.0.1:'+host.address().port}),controls:{execute:async name=>{reads.push(name);return {data:{pending:2}};}},now:()=>clock,tickMs:3600000};
  let m=makeStudioManagement(opts);
  const change=b=>m.mutate('automation',{confirmed:true,...b});
  try{
    const draft={action:'save',title:'梳理提纲',kind:'prompt',prompt:'整理提纲',minutes:5,enabled:true};
    await assert.rejects(change({...draft,confirmed:false}),/确认/);
    const [{id}]=(await change(draft)).items;await m.tick();assert.equal(requests.length,0);
    clock+=300001;await m.tick();assert.equal((await m.list('automation')).items[0].last.text,'prepared');assert.deepEqual(requests,[{model:'fixture',stream:false,messages:[{role:'user',content:'整理提纲'}]}]);
    await m.close();clock+=999999;m=makeStudioManagement(opts);await m.tick();assert.equal(requests.length,1);
    await change({...draft,id,kind:'status',title:'状态',enabled:false});clock+=999999;await m.tick();assert.deepEqual(reads,[]);
    const ran=await change({action:'run',id});assert.equal(ran.items[0].last.state,'done');assert.equal(JSON.parse(ran.items[0].last.text).pending,2);assert.deepEqual(reads,['ds_live_get_status']);
    await change({action:'set',id,enabled:true});await change({action:'remove',id});assert.equal((await m.list('automation')).items.length,0);
  }finally{await m.close();host.closeAllConnections();await new Promise(r=>host.close(r));await rm(runtime,{recursive:true,force:true});}
});

test('pinned SDK applies plugin toggles and imported Markdown; command resolves without a provider request',{skip:!process.env.DS_VIDEO_ENGINE,timeout:90000},async()=>{
  const runtime=await mkdtemp(join(tmpdir(),'ds-managed-')),controls={},payloads=[],paths=videoRuntimePaths(process.env.DS_VIDEO_ENGINE);
  const resource={state:{phase:'ready'},inspect:async()=>({phase:'ready'}),paths:async()=>paths};
  const management=makeStudioManagement({runtime,controls,resource});
  const badge='@deepseek-ai/dsh-experimental-badge-skill-bundle',search='@deepseek-ai/dsh-experimental-session-search';
  const setBundle=(id,enabled)=>management.mutate('plugins',{action:'bundle',id,enabled,confirmed:true});
  const desk=makeStudioAgent({runtime,resource,controls,management,model:async()=>({model:'ds-plugins',baseUrl:'http://unused.invalid'}),fetchImpl:async(url,req)=>{
    payloads.push(JSON.parse(req.body));return Response.json({choices:[{index:0,message:{role:'assistant',content:'OK'},finish_reason:'stop'}]});
  }});
  async function turn(id,prompt){await desk.start({id,prompt});while(desk.running())await new Promise(r=>setTimeout(r,75));const {job}=await desk.status(id);assert.equal(job.phase,'replied',job.error);return job;}
  try{
    const catalog=(await management.list('plugins')).directory;assert.equal(catalog.message,undefined);
    assert(catalog.items.length>=20);assert(catalog.items.some(x=>x.id===badge&&x.supported&&!x.enabled&&x.installed));
    const unknown=catalog.items.find(x=>!x.supported);assert(unknown);await assert.rejects(setBundle(unknown.id,true),/运行时管理/);
    await setBundle(badge,true);await setBundle(search,true);
    await management.mutate('plugins',{action:'set',id:'tool-todo',enabled:false,confirmed:true});
    const {skills:[skill]}=await management.mutate('plugins',{action:'import',confirmed:true,markdown:'---\nname: explicit-review\ndescription: ONLY_SELECTED_MARKDOWN\n---\nReview a local note.'});
    const {id}=await desk.create();await turn(id,'你好');
    assert(!payloads.at(-1).tools.some(t=>t.function.name==='todo_write'));assert(JSON.stringify(payloads.at(-1).messages).includes('ONLY_SELECTED_MARKDOWN'),'native skill registry did not expose the selected import');
    assert(JSON.stringify(payloads.at(-1).messages).includes('dsh-badge'));assert(payloads.at(-1).tools.some(t=>t.function.name==='session_event_trace'));
    const badgeState=(await setBundle(badge,false)).directory.items.find(x=>x.id===badge);assert(!badgeState.enabled);
    await setBundle(search,false);
    await management.mutate('plugins',{action:'set',id:'tool-todo',enabled:true,confirmed:true});await management.mutate('plugins',{action:'remove',id:skill.id,confirmed:true});
    const {id:id2}=await desk.create();await turn(id2,'你好');assert(payloads.at(-1).tools.some(t=>t.function.name==='todo_write'));assert(!JSON.stringify(payloads.at(-1).messages).includes('ONLY_SELECTED_MARKDOWN'));
    assert(!JSON.stringify(payloads.at(-1).messages).includes('dsh-badge'));assert(!payloads.at(-1).tools.some(t=>t.function.name==='session_event_trace'));
    console.log('OFFICIAL_CATALOG:',catalog.items.length,'official entries;',catalog.items.filter(x=>x.installed).length,'installed;',catalog.items.filter(x=>x.supported).length,'switchable; dsh-badge and session_event_trace advertised only while enabled.');
    const before=payloads.length;const resolved=await turn(id2,'/goal');assert.equal(before,payloads.length);assert(resolved.messages.at(-1).text.trim());
  }finally{await desk.close();await management.close();await rm(runtime,{recursive:true,force:true});}
});
