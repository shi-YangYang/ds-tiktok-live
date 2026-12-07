import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {makeConfiguredBrain,automatedPrompt} from '../src/model/model-settings.mjs';
import {makeVideoAgent,makeStudioAgent} from '../src/video/video-agent.mjs';
import {DSH_VERSION,videoRuntimePaths} from '../src/video/video-resource.mjs';
import {modelAttribution} from '../src/model/model-attribution.mjs';
import {providers} from '../src/model/model-providers.mjs';

const router='https://openrouter.ai/api/v1',go='https://opencode.ai/inference/go/openai/v1';
const harnessUa='deepseek-harness/'+DSH_VERSION+' (+https://github.com/deepseek-ai/deepseek-harness)';
const mediaReply=(model,text='本鱼去听雨啦。')=>Response.json({id:'mock',model,choices:[{index:0,message:{role:'assistant',content:text},finish_reason:'stop'}]});
const viewer={history:[],current:{id:1,type:'chat',username:'雨点',content:'下班去哪儿？',timestamp:1}};

test('metadata lookup spends no completions; live and automated text both use the saved global effort',async t=>{
  const root=await mkdtemp(join(tmpdir(),'ds-live-model-prefs-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const file=join(root,'profile.json'),draft={baseUrl:router,model:'lab/score',apiKey:'fixture-only-key'}, calls=[];
  const entry={id:draft.model,reasoning:{mandatory:false,supported_efforts:['high','low'],default_effort:'low'},supported_parameters:['reasoning','reasoning_effort']};
  t.mock.method(globalThis,'fetch',async(url,init={})=>{
    const u=new URL(url);assert.equal(u.origin,'https://openrouter.ai','no third-party host in this case');
    const method=init.method||'GET',data=init.body?JSON.parse(init.body):null;
    calls.push({path:u.pathname,method,data,headers:new Headers(init.headers)});
    if(method==='GET')return Response.json({data:u.pathname.endsWith('/models')?[entry]:entry});
    assert.equal(u.pathname,'/api/v1/chat/completions');return mediaReply(data.model);
  });
  const brain=makeConfiguredBrain(file),caps=await brain.discover(draft);
  assert.ok(caps.options.includes('default')&&caps.options.includes('high')&&caps.options.includes('low'),JSON.stringify(caps));
  assert.ok(!caps.options.includes('max'),'unadvertised max must not be invented');
  assert.ok(calls.length&&calls.every(r=>r.method==='GET'));assert.equal(brain.settings().model,'','discovery is not Save');
  const config={...draft,reasoningEffort:'high'};brain.save(config);
  const reopened=makeConfiguredBrain(file);assert.equal(reopened.settings().reasoningEffort,'high');
  assert.equal(await reopened.answer(viewer),'本鱼去听雨啦。');assert.equal(await automatedPrompt(config,'城市电台',AbortSignal.timeout(3000)),'本鱼去听雨啦。');
  const writes=calls.filter(r=>r.method==='POST');assert.equal(writes.length,2);
  for(const {data,headers} of writes){
    assert.equal(data.reasoning?.effort,'high','OpenRouter wire dialect');
    assert.equal(headers.get('x-opencode-session'),null);assert.doesNotMatch(headers.get('user-agent')||'',/deepseek-harness/i);
  }
  t.diagnostic('Catalog: '+caps.source+'; live + automation: reasoning.effort=high; no Go attribution.');
});

test('third-party lookup uses only an uncredentialed public catalogue; ambiguous aliases do not claim a match',async t=>{
  const root=await mkdtemp(join(tmpdir(),'ds-live-metadata-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const brain=makeConfiguredBrain(join(root,'profile.json')),c={baseUrl:'https://models.example.invalid/v1',model:'pocket',apiKey:'fixture-custom-only'};
  let rows=[{id:'lab/pocket',reasoning:{supported_efforts:['medium']}}],reads=0;
  t.mock.method(globalThis,'fetch',async(url,init={})=>{
    const u=new URL(url);assert.equal(init.method||'GET','GET');assert.ok(!init.body);
    if(u.hostname==='models.example.invalid'){assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+c.apiKey);return Response.json({data:[{id:'pocket'}]});}
    assert.equal(u.href,router+'/models','private model ID is not sent as URLs or queries');assert.equal(new Headers(init.headers).get('authorization'),null);
    reads++;return Response.json({data:rows});
  });
  const fallback=await brain.discover(c);assert.equal(fallback.exact,false);assert.match(fallback.source,/OpenRouter/);assert.ok(fallback.options.includes('medium'));
  rows=[...rows,{id:'other/pocket',reasoning:{supported_efforts:['max']}}];
  const ambiguous=await brain.discover(c);assert.equal(ambiguous.exact,false);assert.ok(!ambiguous.options.includes('medium')&&!ambiguous.options.includes('max'));
  assert.equal(reads,2);
});

test('all Go paths carry client and stable session headers; aliases normalize and other hosts stay unchanged',async t=>{
  const root=await mkdtemp(join(tmpdir(),'ds-live-go-headers-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const calls=[];let reject=false,unfinished=false;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    const data=init.body?JSON.parse(init.body):null,headers=new Headers(init.headers);calls.push({url,data,headers});
    if(reject)return Response.json({error:'rejected'}, {status:403});
    if(url.endsWith('/models'))return Response.json({data:[{id:'deepseek-v4.1-flash',type:'chat',capabilities:{reasoning:{effort:['low','high','max']}}}]});
    if(unfinished){unfinished=false;return Response.json({choices:[{message:{content:'本鱼'},finish_reason:'length'}]});}
    return mediaReply(data.model);
  });
  const sessionIds=new Set();
  for(const baseUrl of [go,'https://opencode.ai/zen/go/v1','https://opencode.ai/inference/go/v1']){
    const start=calls.length,config={baseUrl,model:'deepseek-v4.1-flash',apiKey:'fixture-go-only',reasoningEffort:'high'};
    const brain=makeConfiguredBrain(join(root,'model.json'));brain.save(config);
    assert.notEqual(brain.state.phase,'interactive');
    await brain.list(config);await brain.discover(config);await brain.test(config);
    assert.equal(brain.state.phase,'ready','connection check actually generated a reply');
    unfinished=true;assert.equal(await brain.answer(viewer),'本鱼去听雨啦。');
    assert.equal(await brain.answer(viewer),'本鱼去听雨啦。');
    assert.equal(brain.state.phase,'ready');
    assert.equal(await automatedPrompt(config,'城市电台'),'本鱼去听雨啦。');
    assert.equal(await automatedPrompt(config,'下一项任务'),'本鱼去听雨啦。');
    const batch=calls.slice(start),metaSid=batch[0].headers.get('x-opencode-session'),sid=batch[3].headers.get('x-opencode-session');
    assert.ok(sid);assert.ok(!sessionIds.has(sid),'reopened live context gets a new session');sessionIds.add(sid);
    assert.notEqual(metaSid,sid,'settings checks are not live conversation turns');assert.ok(!sessionIds.has(metaSid));sessionIds.add(metaSid);
    assert.equal(batch.length,8,'catalog, efforts, test generation, repaired reply, second reply, two automation runs');
    for(const [index,{url,data,headers}] of batch.entries()){
      assert.equal(headers.get('user-agent'),harnessUa);
      assert.equal(headers.get('x-deepseek-harness-session-id'),headers.get('x-opencode-session'));
      if(index<6)assert.equal(headers.get('x-opencode-session'),index<3?metaSid:sid,'stable within settings or live context, including repair');
      else {assert.ok(!sessionIds.has(headers.get('x-opencode-session')),'each automation has its own session');sessionIds.add(headers.get('x-opencode-session'));}
      if(index<2){assert.equal(headers.get('authorization'),null);assert.equal(url,'https://opencode.ai/inference/go/v1/models');}
      else assert.equal(headers.get('authorization'),'Bearer '+config.apiKey);
      if(data){assert.equal(url,go+'/chat/completions');assert.equal(data.reasoning_effort,'high');}
    }
  }
  const brain=makeConfiguredBrain(join(root,'model.json')),before=calls.length;reject=true;
  assert.equal(brain.state.phase,'ready');
  await assert.rejects(()=>brain.test({}),/HTTP 403/);assert.equal(brain.state.phase,'error','failed subscription test invalidates prior generation success');
  await assert.rejects(()=>brain.answer(viewer),/HTTP 403/);assert.equal(calls.length,before+2,'provider rejection is not retried or bypassed');
  reject=false;await brain.test({});assert.equal(brain.state.phase,'ready','successful generation clears the error');
  await brain.test({apiKey:'fixture-unsaved-account'});assert.equal(brain.state.phase,'ready','draft test does not replace active status');
  brain.save({apiKey:'fixture-unsaved-account'});assert.equal(brain.state.phase,'ready','Save adopts the validated draft status');
  await brain.answer(viewer);const firstSid=calls.at(-1).headers.get('x-opencode-session');
  brain.resetSession();await brain.answer(viewer);const nextSid=calls.at(-1).headers.get('x-opencode-session');assert.notEqual(firstSid,nextSid,'room reset rotates live context');
  brain.save({apiKey:'fixture-another-account'});await brain.answer(viewer);const accountSid=calls.at(-1).headers.get('x-opencode-session');assert.notEqual(accountSid,nextSid,'account change rotates live context');
  brain.save({reasoningEffort:'low'});await brain.answer(viewer);assert.equal(calls.at(-1).headers.get('x-opencode-session'),accountSid,'effort change keeps conversation');
  for(const url of [router,'https://opencode.ai/zen/v1','https://opencode.ai.evil.invalid/inference/go/openai/v1'])assert.deepEqual(modelAttribution(url,'fixture-session'),{});
  t.diagnostic('All Go paths: 3 headers; live/repair stable; independent automation IDs; aliases normalized; no non-Go attribution.');
});

test('all provider presets share one global config for connection checks, live replies and scheduled generation',async t=>{
  const root=await mkdtemp(join(tmpdir(),'ds-live-go-guard-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const calls=[];let response=()=>mediaReply('fixture-model','OK');
  t.mock.method(globalThis,'fetch',async(url,init)=>{calls.push({url,init});return response();});
  for(const provider of providers){
    const config={baseUrl:provider.url,model:'fixture-model',apiKey:'fixture-key-only',reasoningEffort:'high'},brain=makeConfiguredBrain(join(root,provider.id+'.json'));brain.save(config);
    const before=calls.length;response=()=>mediaReply(config.model,'OK');
    assert.deepEqual(await brain.test({}),{ok:true,model:config.model});
    assert.equal(calls.length,before+1,'one generation per click, even on subscription presets');
    const {url,init}=calls.at(-1),payload=JSON.parse(init.body);
    assert.equal(url,provider.url+'/chat/completions');assert.equal(init.method,'POST');
    assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+config.apiKey);
    assert.equal(payload.model,config.model);assert.deepEqual(payload.messages,[{role:'user',content:'只回复 OK。'}]);
    assert.equal(payload.stream,false);assert.equal(payload.reasoning?.effort??payload.reasoning_effort,'high');
    assert.equal(payload.max_tokens,undefined,'thinking must not consume a 16-token probe budget');
    assert.match(brain.state.label,/已连接/);
    await brain.test({});assert.equal(calls.length,before+2,'never reuse previous success instead of requesting');
    assert.equal(brain.state.phase,'ready','a verified global model is ready regardless of preset');
    assert.equal(makeConfiguredBrain(join(root,provider.id+'.json')).state.phase,'ready','saved verification survives reopening');
    response=()=>mediaReply(config.model);
    assert.equal(await brain.answer(viewer),'本鱼去听雨啦。');
    assert.equal(await automatedPrompt(config,'回答一下',AbortSignal.timeout(1000)),'本鱼去听雨啦。');
    assert.equal(calls.length,before+4,'live and scheduled generation both reach the saved provider');
    for(const {url,init} of calls.slice(-2)){
      const data=JSON.parse(init.body);assert.equal(url,provider.url+'/chat/completions');assert.equal(data.model,config.model);
      assert.equal(data.reasoning?.effort??data.reasoning_effort,'high');
      assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+config.apiKey);
    }
    for(const invalid of [()=>mediaReply(config.model,'  '),()=>Response.json({choices:[{message:{content:'O'},finish_reason:'length'}]}),()=>Response.json({choices:[{message:{content:'OK',tool_calls:[{}]},finish_reason:'tool_calls'}]}),()=>new Response('',{status:401})]){
      response=invalid;const count=calls.length;
      await assert.rejects(()=>brain.test({}));assert.equal(calls.length,count+1);assert.equal(brain.state.phase,'error','failed test clears the old success for every preset');
    }
    response=()=>mediaReply(config.model,'OK');await brain.test({});assert.match(brain.state.label,/已连接/);
  }
});

test('real embedded SDK bridge: independent chat settings, global video effort, per-conversation Go attribution',{skip:!process.env.DS_VIDEO_ENGINE,timeout:90000},async t=>{
  const runtime=await mkdtemp(join(tmpdir(),'ds-live-real-model-bridge-'));t.after(()=>rm(runtime,{recursive:true,force:true}));
  const model={baseUrl:go,model:'deepseek-v4.1-flash',apiKey:'fixture-go-only',reasoningEffort:'high'};
  const calls=[],resource={close:async()=>{},state:{phase:'ready'},inspect:async()=>({phase:'ready'}),paths:async()=>videoRuntimePaths(process.env.DS_VIDEO_ENGINE)};
  const options={runtime,model:async()=>model,resource,fetchImpl:async(url,init)=>{
    assert.equal(url,go+'/chat/completions');const data=JSON.parse(init.body),headers=new Headers(init.headers);
    calls.push({body:data,ua:headers.get('user-agent'),sid:headers.get('x-opencode-session'),dshSid:headers.get('x-deepseek-harness-session-id')});
    return mediaReply(model.model,'收到。');
  }};
  const chat=makeStudioAgent({...options,controls:{}}),video=makeVideoAgent(options);
  try{
    async function turn(desk,job){
      const count=calls.length;await desk.start({id:job.id,prompt:'用文字答复，无需调用任何工具。'});
      let state;for(let i=0;i<280;i++){state=await desk.status(job.id);if(!state.active)break;await delay(85);}
      assert.ok(!state.active,'local SDK turn completed');assert.ok(calls.length>count,state.job.error||'SDK did not reach the provider');
      return calls.slice(count);
    }
    const a=await chat.create(),b=await chat.create(),v=await video.create();
    await chat.setReasoning(a.id,model.model,'low');
    const a1=await turn(chat,a),a2=await turn(chat,a),b1=await turn(chat,b),v1=await turn(video,v);
    for(const r of [...a1,...a2,...b1,...v1]){
      assert.equal(r.ua,harnessUa);assert.ok(r.sid,'real conversation id forwarded');assert.equal(r.dshSid,r.sid);
    }
    assert.ok([...a1,...a2].every(x=>x.sid===a1[0].sid&&x.body.reasoning_effort==='low'));
    assert.notEqual(b1[0].sid,a1[0].sid);assert.notEqual(v1[0].sid,a1[0].sid);
    assert.ok(b1.every(x=>x.body.reasoning_effort!=='high'),'default chat should not inherit global');
    assert.ok(v1.every(x=>x.body.reasoning_effort==='high'),'video should inherit global');
    t.diagnostic('Real SDK: chat low → low in same session; separate default chat; video global high. All upstream completions intercepted locally.');
  }finally{await Promise.all([chat.close(),video.close()]);}
});
