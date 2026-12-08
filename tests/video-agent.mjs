import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,readFile,symlink,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {videoRelative,videoPath,videoRead,videoWrite,videoUpload} from '../src/video/video-files.mjs';
import {makeVideoSkills} from '../src/video/video-skills.mjs';
import {makeVideoResource,videoRuntimePaths,NODE_RELEASES,videoEnvironment} from '../src/video/video-resource.mjs';
import {makeVideoBridge} from '../src/video/video-bridge.mjs';
import {makeVideoAgent} from '../src/video/video-agent.mjs';
import {videoHttp} from '../src/video/video-http.mjs';
const temp=()=>mkdtemp(join(tmpdir(),'ds-live-video-test-'));
const sha='1'.repeat(40),skill='---\nname: fixture-motion\ndescription: Make local HTML animation using ds-live tools.\n---\nUse window.renderFrame(t). Never execute downloaded code on the host.';
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><ellipse cx="38" cy="30" rx="28" ry="21" fill="#86e5d0"/><circle cx="50" cy="24" r="4" fill="#122c40"/></svg>';
const github=async url=>{
  assert.match(url,/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//);
  if(url.includes('/commits/'))return Response.json({sha});
  if(url.includes('/git/trees/'))return Response.json({tree:[{path:'SKILL.md',type:'blob',mode:'100644',size:skill.length},{path:'fish.svg',type:'blob',mode:'100644',size:svg.length}]});
  if(url.endsWith('/SKILL.md'))return new Response(skill);if(url.endsWith('/fish.svg'))return new Response(svg);
  throw Error('Unexpected fixture URL '+url);
};
test('project paths reject traversal, hidden paths, links and special files',async()=>{
  const root=await temp();try{for(const x of ['../secret','/etc/passwd','a/../x','.private','a\\x','C:foo','a//x'])assert.throws(()=>videoRelative(x));
    await videoWrite(root,'assets/a.txt','ok');assert.equal((await videoRead(root,'assets/a.txt')).toString(),'ok');
    await symlink(tmpdir(),join(root,'link'));await assert.rejects(videoRead(root,'link/x'));
    await mkdir(join(root,'folder'));await assert.rejects(videoRead(root,'folder'));
    await assert.rejects(videoUpload(root,'run.exe',[Buffer.from('no')]));
  }finally{await rm(root,{recursive:true,force:true});}
});
test('root-directory Skill installation is pinned, reusable, and preserves binary/source access',async()=>{
  const root=await temp(),skills=makeVideoSkills(root,{fetchImpl:github});try{const installed=await skills.install({repository:'test-owner/test-skill',directory:''});assert.equal(installed.commit,sha);assert.equal((await skills.list()).length,1);assert.match(await skills.read({name:'fixture-motion'}),/renderFrame/);const asset=await skills.asset({name:'fixture-motion',path:'fish.svg'});assert.equal(asset.buffer.toString(),svg);assert.equal(asset.source.commit,sha);await assert.rejects(skills.asset({name:'fixture-motion',path:'../secret'}));await skills.remove('fixture-motion');assert.equal((await skills.list()).length,0);}finally{await rm(root,{recursive:true,force:true});}
});
test('bundled MV is available offline, supersedes stale copies without deleting them, and ships updates to both tools and shell',async()=>{
  const root=await temp(),store=join(root,'user'),bundledRoot=join(root,'app'),availableRoot=join(root,'available'),name='pixel-music-video';
  const create=()=>makeVideoSkills(store,{bundledRoot,availableRoot,fetchImpl:github});
  try{
    const pack=join(bundledRoot,name),other=join(store,name);
    await mkdir(join(pack,'scripts'),{recursive:true});await mkdir(other,{recursive:true});
    await writeFile(join(pack,'SKILL.md'),'app A');await writeFile(join(pack,'scripts','mv.mjs'),'console.log("A");');
    await writeFile(join(other,'SKILL.md'),'user-owned');await writeFile(join(other,'source.json'),JSON.stringify({name,repository:'someone/else',commit:sha}));
    const skills=create(),dir=await skills.availableDirectory();
    assert.equal((await skills.list()).find(s=>s.name===name).bundled,true);
    assert.equal(await skills.read({name}),'app A');assert.equal(await readFile(join(dir,name,'SKILL.md'),'utf8'),'app A');
    const source={repository:'test-owner/test-skill',directory:''};
    const firstInstall=await skills.install(source);assert.deepEqual(await skills.install(source),firstInstall);
    assert.deepEqual(await readFile(join(dir,'fixture-motion','fish.svg')),(await skills.asset({name:'fixture-motion',path:'fish.svg'})).buffer);
    await skills.remove('fixture-motion');await assert.rejects(readFile(join(dir,'fixture-motion','SKILL.md')),{code:'ENOENT'});
    await writeFile(join(pack,'scripts','mv.mjs'),'console.log("B");');await create().availableDirectory();
    assert.equal(await readFile(join(dir,name,'scripts','mv.mjs'),'utf8'),'console.log("B");');
    await assert.rejects(skills.remove(name),/内置/);assert.equal(await readFile(join(other,'SKILL.md'),'utf8'),'user-owned');
  }finally{await rm(root,{recursive:true,force:true});}
});
test('Skill raw-host connection failure falls back to exact GitHub blob with digest verification',async()=>{
  const root=await temp(),body=Buffer.from(skill),blobSha=createHash('sha1').update('blob '+body.length+'\0').update(body).digest('hex');let corrupt=false;
  const skills=makeVideoSkills(root,{fetchImpl:async url=>{
    if(url.includes('raw.githubusercontent.com'))throw Error('ECONNRESET');
    if(url.includes('/commits/'))return Response.json({sha});
    if(url.includes('/git/trees/'))return Response.json({tree:[{path:'SKILL.md',type:'blob',mode:'100644',size:body.length,sha:blobSha}]});
    assert.ok(url.endsWith('/git/blobs/'+blobSha));return Response.json({encoding:'base64',content:(corrupt?Buffer.from('changed'):body).toString('base64')});
  }});
  try{assert.equal((await skills.install({repository:'test-owner/test-skill',directory:''})).name,'fixture-motion');await skills.remove('fixture-motion');corrupt=true;await assert.rejects(skills.install({repository:'test-owner/test-skill',directory:''}),/摘要/);}finally{await rm(root,{recursive:true,force:true});}
});
test('remote Skill discovery supports hidden convention directories without accepting traversal',async()=>{
  let seen='',requestSignal;const controller=new AbortController(),skills=makeVideoSkills('/unused',{fetchImpl:async(url,options)=>{seen=url;requestSignal=options.signal;return Response.json([]);}});
  await skills.inspect({repository:'example/skills',directory:'.agents/skills'},controller.signal);assert.equal(requestSignal,controller.signal);assert.ok(seen.includes('/.agents/skills?'));
  await assert.rejects(skills.inspect({repository:'example/skills',directory:'../private'}),/目录/);
  await assert.rejects(skills.inspect({repository:'example/skills',directory:'/private'}),/目录/);
});
test('Skill tree with symlinks is rejected before fetching data',async()=>{
  const root=await temp(),skills=makeVideoSkills(root,{fetchImpl:async u=>u.includes('/commits/')?Response.json({sha}):Response.json({tree:[{path:'SKILL.md',type:'blob',mode:'120000',size:10}]})});try{await assert.rejects(skills.install({repository:'test-owner/test-skill',directory:''}),/类型/);}finally{await rm(root,{recursive:true,force:true});}
});
test('resource supports the two packaged targets; unsupported error remains visible',async()=>{
  assert.ok(NODE_RELEASES['darwin-arm64']);assert.ok(NODE_RELEASES['win32-x64']);const p=videoRuntimePaths('/private/runtime','win32');assert.match(p.node,/node.exe$/);assert.match(p.ffprobe,/win32-x64.*ffprobe.exe$/);const env=videoEnvironment('/private/home','/private/bin');assert.equal(env.FISH_RUNTIME,undefined);assert.equal(env.OPENAI_API_KEY,undefined);assert.equal(env.NODE_OPTIONS,undefined);
  const root=await temp(),r=makeVideoResource(root,{platform:'freebsd',arch:'x64'});try{r.install();await r.wait();assert.equal((await r.inspect()).phase,'error');}finally{await r.close();await rm(root,{recursive:true,force:true});}
});
test('model bridge allows more than 60 requests while binding model/upstream and protecting the key',async()=>{
  const controller=new AbortController();let captured,observedCount=0;const bridge=await makeVideoBridge({model:{baseUrl:'https://model.invalid/v1',model:'fixed',apiKey:'SECRET_CANARY'},signal:controller.signal,onModel:n=>observedCount=n,tool:async()=>({ok:true}),fetchImpl:async(u,o)=>{captured={url:u,body:JSON.parse(o.body),headers:o.headers};return Response.json({choices:[{message:{role:'assistant',content:'ok'},finish_reason:'stop'}]});}});
  try{const post=body=>fetch(bridge.url+'/model/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+bridge.token,'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal((await fetch(bridge.url+'/tools',{method:'POST',body:'{}'})).status,403);const result=await post({model:'evil',baseUrl:'http://localhost',messages:[],max_tokens:99999});assert.equal(result.status,200);assert.equal(captured.body.model,'fixed');for(const key of ['max_tokens','max_completion_tokens','max_output_tokens'])assert.equal(captured.body[key],undefined);assert.equal(captured.url,'https://model.invalid/v1/chat/completions');assert.equal(captured.headers.Authorization,'Bearer SECRET_CANARY');for(let i=1;i<61;i++)assert.equal((await post({messages:[]})).status,200);assert.equal(observedCount,61);}finally{await bridge.close();}
});
test('video HTTP requires app header and same-origin; no cross-site action',async()=>{
  let touched=0;const handler=videoHttp({status:async()=>{touched++;return {ok:true};}}),server=http.createServer((req,res)=>handler(req,res,new URL(req.url,'http://local').pathname));await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
  try{assert.equal((await fetch(origin+'/api/video/status')).status,403);assert.equal((await fetch(origin+'/api/video/status',{headers:{'X-DS-Video':'1',Origin:'https://evil.invalid'}})).status,403);assert.equal(touched,0);assert.equal((await fetch(origin+'/api/video/status',{headers:{'X-DS-Video':'1'}})).status,200);assert.equal(touched,1);}finally{server.closeAllConnections();await new Promise(ok=>server.close(ok));}
});
test('interrupted tasks do not resume; persistence failure does not retain the active lock',async()=>{
  const root=await temp(),options={runtime:root,model:async()=>({}),resource:{state:{phase:'missing'},inspect:async()=>({phase:'missing'}),paths:async()=>{throw Error('not installed');},close:async()=>{}}};const first=makeVideoAgent(options);try{const job=await first.create();const file=join(root,'video-agent/projects',job.id,'job.json');await writeFile(file,JSON.stringify({...job,phase:'running'}));const restored=makeVideoAgent(options);assert.equal((await restored.status(job.id)).job.phase,'interrupted');await restored.close();await rm(file);await mkdir(file);await assert.rejects(first.start({id:job.id,prompt:'test'}));assert.equal((await first.status(job.id)).active,null);}finally{await first.close();await rm(root,{recursive:true,force:true});}
});
function wav(){const data=Buffer.alloc(16000),b=Buffer.alloc(44+data.length);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(data.length,40);for(let i=0;i<8000;i++)b.writeInt16LE(Math.sin(i/8000*440*Math.PI*2)*2000,44+i*2);return b;}
const engine=process.env.DS_VIDEO_ENGINE;
test('real SDK: more than 60 calls produce a verified MP4; cancellation still stops the job', {skip:!engine,timeout:150000},async()=>{
  const root=await temp(),trace=[];let count=0,networkHits=0,voiceCalls=0,holding=false,heldResolve;const held=new Promise(ok=>{heldResolve=ok;});
  const server=http.createServer(async(req,res)=>{if(req.url==='/canary'){networkHits++;res.end('leak');return;}let body='';for await(const b of req)body+=b;const data=JSON.parse(body);if(holding){heldResolve();req.on('close',()=>res.end());return;}count++;trace.push(data);
    const toolValues=data.messages.filter(m=>m.role==='tool').map(m=>{try{return JSON.parse(m.content);}catch{return m.content;}}),audio=toolValues.find(x=>x?.path?.endsWith('.wav'))?.path,video=toolValues.find(x=>x?.path?.endsWith('.mp4'))?.path;
    const steps=[['ds_project_read',{path:'../secret'}],['ds_skill_install',{repository:'test-owner/test-skill',directory:''}],['skill',{name:'fixture-motion'}],['ds_skill_copy',{name:'fixture-motion',path:'fish.svg',destination:'assets/fish.svg'}],['ds_project_write',{path:'scene.html',content:'<!doctype html><html><meta charset="utf-8"><style>body{margin:0;background:#103d5c;color:#b3f2dd;font:28px sans-serif;text-align:center;padding-top:65px}img{width:130px}</style><p>DSH × ds-live</p><img id="fish" src="assets/fish.svg"><script>fetch("http://127.0.0.1:'+server.address().port+'/canary").catch(()=>{});window.renderFrame=t=>document.querySelector("#fish").style.transform=`translateY(${Math.sin(t*3)*30}px)`</script></html>'}],['ds_voice_synthesize',{text:'测试配音'}],['ds_video_render',{html:'scene.html',audio,duration:2,width:1440,height:2160}],['ds_publish_draft',{video,title:'仅本机验收，不投稿'}]];
    const step=count<=61?['ds_project_list',{}]:steps[count-62],message=step?{role:'assistant',content:null,tool_calls:[{id:'call_'+count,type:'function',function:{name:step[0],arguments:JSON.stringify(step[1])}}]}:{role:'assistant',content:'已生成本机测试视频。'.repeat(2500)};
    const chunk={id:'test-'+count,object:'chat.completion.chunk',created:Math.floor(Date.now()/1000),model:data.model};
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    res.write('data: '+JSON.stringify({...chunk,choices:[{index:0,delta:{...message,...message.tool_calls?{tool_calls:message.tool_calls.map((call,index)=>({...call,index}))}:{}},finish_reason:null}]})+'\n\n');
    res.end('data: '+JSON.stringify({...chunk,choices:[{index:0,delta:{},finish_reason:step?'tool_calls':'stop'}],usage:{prompt_tokens:80,completion_tokens:30,total_tokens:110}})+'\n\ndata: [DONE]\n\n');
  });await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const agent=makeVideoAgent({runtime:root,resource:makeVideoResource(engine),skillFetch:github,voice:async()=>{voiceCalls++;return {buffer:wav(),duration:1000};},model:async()=>({baseUrl:'http://127.0.0.1:'+server.address().port,model:'fixture-model',apiKey:'LOCAL_SECRET_CANARY'})});
  try{
    const job=await agent.create();await agent.start({id:job.id,prompt:'制作本机测试动画。'});let state;for(let i=0;i<150;i++){state=await agent.status(job.id);if(!state.active)break;await new Promise(ok=>setTimeout(ok,300));}
    assert.equal(state.job.phase,'completed',JSON.stringify(state.job));assert.equal(count,70);assert.equal(voiceCalls,1);assert.equal(networkHits,0);assert.equal(state.job.artifacts.length,1);assert.equal(state.job.artifacts[0].audio,true);assert.equal(state.job.artifacts[0].duration,2);assert.equal(state.job.artifacts[0].width,1440);assert.equal(state.job.artifacts[0].height,2160);assert.equal(state.job.answer.length,'已生成本机测试视频。'.length*2500);for(const request of trace)for(const field of ['max_tokens','max_completion_tokens','max_output_tokens'])assert.equal(request[field],undefined);assert.equal(state.skills[0].commit,sha);
    const names=trace[0].tools.map(x=>x.function.name);assert.ok(names.includes('ds_project_write'));assert.ok(names.some(x=>/^(bash|pwsh)$/.test(x)));assert.ok(names.includes('ds_mcp_connect'));assert.ok(names.includes('ds_browser'));
    assert.ok(trace.slice(2).some(x=>JSON.stringify(x.messages).includes('fixture-motion')));assert.ok(trace.some(x=>x.messages.some(m=>m.role==='tool'&&m.content.includes('相对文件'))));
    const home=join(root,'video-agent/projects',job.id,'agent-home');assert.ok(!(await readFile(join(home,'ds-live.patch.json'),'utf8')).includes('LOCAL_SECRET_CANARY'));
    console.log('SDK_E2E',JSON.stringify({root,modelCalls:count,voice:'PCM fixture, not gentle voice synthesis',artifact:state.job.artifacts[0],networkHits,toolNames:names}));
    holding=true;const second=await agent.create();await agent.start({id:second.id,prompt:'取消流程测试。'});await held;await agent.cancel();const cancelled=await agent.status(second.id);assert.equal(cancelled.job.phase,'cancelled');assert.equal(cancelled.active,null);console.log('SDK_CANCEL actual runtime stopped, active=null');
  }finally{await agent.close();server.closeAllConnections();await new Promise(ok=>server.close(ok));if(!process.env.DS_VIDEO_KEEP_TEST)await rm(root,{recursive:true,force:true});}
});

test('video SSE forwards live deltas without token fields and blocks split credentials',async()=>{
  const controller=new AbortController();let source,captured;
  const frame=delta=>'data: '+JSON.stringify({id:'local-fixture',object:'chat.completion.chunk',choices:[{index:0,delta,finish_reason:null}]})+'\n\n';
  const bridge=await makeVideoBridge({model:{baseUrl:'https://fixture.invalid/v1',model:'fixed',apiKey:'SECRET_CANARY'},signal:controller.signal,tool:async()=>({}),fetchImpl:async(u,o)=>{
    captured=JSON.parse(o.body);return new Response(new ReadableStream({start(c){source=c;}}),{headers:{'Content-Type':'text/event-stream'}});
  }});
  try{
    const pending=fetch(bridge.url+'/model/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+bridge.token,'Content-Type':'application/json'},body:JSON.stringify({stream:true,messages:[],max_tokens:8192,max_completion_tokens:8192,max_output_tokens:8192})});
    while(!source)await new Promise(ok=>setTimeout(ok,5));
    const first=Buffer.from(frame({reasoning_content:'正在生成雪景。'}));source.enqueue(first.subarray(0,first.length-3));source.enqueue(first.subarray(first.length-3));
    const response=await pending,reader=response.body.getReader(),decoder=new TextDecoder();let text=decoder.decode((await reader.read()).value,{stream:true});assert.match(text,/正在生成雪景/);
    assert.equal(captured.stream,true);for(const field of ['max_tokens','max_completion_tokens','max_output_tokens'])assert.equal(captured[field],undefined);
    source.enqueue(Buffer.from(frame({content:'雪'.repeat(9000)})));source.enqueue(Buffer.from(frame({content:'SECRET_'})));source.enqueue(Buffer.from(frame({content:'CANARY'})));source.close();
    for(;;){const {value,done}=await reader.read();if(done)break;text+=decoder.decode(value,{stream:true});}
    text+=decoder.decode();
    const events=text.split('\n').filter(x=>x.startsWith('data: {')).map(x=>JSON.parse(x.slice(6))),content=events.map(x=>x.choices?.[0]?.delta?.content||'').join('');
    assert.equal(content,'雪'.repeat(9000));assert.ok(events.some(x=>x.error?.message?.includes('敏感字段')));assert.ok(!text.includes('SECRET_'));
  }finally{await bridge.close();}
});
test('video SSE flushes safe partial prefixes and cancellation reaches upstream',async()=>{
  const controller=new AbortController();let started,upstreamSignal,source;const ready=new Promise(ok=>started=ok);
  const bridge=await makeVideoBridge({model:{baseUrl:'https://fixture.invalid/v1',model:'fixed',apiKey:'SECRET_CANARY'},signal:controller.signal,tool:async()=>({}),fetchImpl:async(u,o)=>{
    upstreamSignal=o.signal;return new Response(new ReadableStream({start(c){source=c;c.enqueue(Buffer.from('data: '+JSON.stringify({choices:[{index:0,delta:{content:'safe S'},finish_reason:'stop'}]})+'\n\n'));started();},cancel(){}}),{headers:{'Content-Type':'text/event-stream'}});
  }});
  try{
    const pending=fetch(bridge.url+'/model/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+bridge.token,'Content-Type':'application/json'},body:JSON.stringify({stream:true,messages:[]})});await ready;
    source.enqueue(Buffer.from('data: '+JSON.stringify({choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'));source.close();const text=await (await pending).text();
    assert.equal(text.split('\n').filter(x=>x.startsWith('data: {')).map(x=>JSON.parse(x.slice(6)).choices?.[0]?.delta?.content||'').join(''),'safe S');
    controller.abort();assert.equal(upstreamSignal.aborted,true);
  }finally{await bridge.close();}
});
test('video project large files are not capped and failed upload leaves no partial file',async()=>{
  const root=await temp();try{
    const content='x'.repeat(2*1024*1024+1);await videoWrite(root,'scene.js',content);assert.equal((await videoRead(root,'scene.js')).length,content.length);
    async function* broken(){yield Buffer.from('partial');throw Error('upload interrupted');}
    await assert.rejects(videoUpload(root,'broken.wav',broken()),/upload interrupted/);assert.deepEqual(await readdir(join(root,'assets')),[]);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('video render has no duration or resolution quota but rejects invalid geometry',async()=>{
  const {renderVideo}=await import('../src/video/video-render.mjs'),root=await temp();
  try{await videoWrite(root,'scene.html','<!doctype html><p>fixture</p>');
    for(const args of [{duration:61,width:720,height:1280},{duration:2,width:1440,height:2160},{duration:.5,width:32,height:32}])await assert.rejects(renderVideo(root,{html:'scene.html',...args},{},{browserPath:''}),/安装 Chrome/);
    for(const args of [{duration:Infinity,width:720,height:1280},{duration:2,width:1,height:1280},{duration:2,width:0,height:1280}])await assert.rejects(renderVideo(root,{html:'scene.html',...args},{},{browserPath:''}),/有限正数/);
  }finally{await rm(root,{recursive:true,force:true});}
});

test('video SSE keeps complete tool names when a key prefix matches the name suffix',async()=>{
  const controller=new AbortController(),bridge=await makeVideoBridge({model:{baseUrl:'https://fixture.invalid/v1',model:'fixed',apiKey:'list-secret-key'},signal:controller.signal,tool:async()=>({}),fetchImpl:async()=>{
    const events=[{choices:[{index:0,delta:{tool_calls:[{index:0,id:'call1',type:'function',function:{name:'ds_project_list',arguments:'{}'}}]},finish_reason:null}]},{choices:[{index:0,delta:{},finish_reason:'tool_calls'}]}];
    return new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')+'data: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});
  }});
  try{const text=await(await fetch(bridge.url+'/model/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+bridge.token,'Content-Type':'application/json'},body:JSON.stringify({stream:true,messages:[]})})).text();
    const names=text.split('\n').filter(x=>x.startsWith('data: {')).map(x=>JSON.parse(x.slice(6)).choices?.[0]?.delta?.tool_calls?.[0]?.function?.name).filter(Boolean);assert.deepEqual(names,['ds_project_list']);
  }finally{await bridge.close();}
});
