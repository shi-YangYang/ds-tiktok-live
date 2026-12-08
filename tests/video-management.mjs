import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm,readdir,symlink,access} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {makeVideoAgent} from '../src/video/video-agent.mjs';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';
import {videoPublicText} from '../src/video/video-chat.mjs';
import {videoHttp} from '../src/video/video-http.mjs';
import http from 'node:http';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const temp=()=>mkdtemp(join(tmpdir(),'ds-video-management-')),delay=ms=>new Promise(r=>setTimeout(r,ms));
const resource={state:{phase:'ready'},inspect:async()=>({phase:'ready'}),close:async()=>{}};
const agentFor=runtime=>makeVideoAgent({runtime,resource,model:async()=>({})});
test('project CRUD, atomic asset replacement and single-version deletion persist',async()=>{
 const runtime=await temp(),agent=agentFor(runtime);
 try{
  const a=await agent.create(),b=await agent.create();await agent.renameProject(a.id,'雪夜工程');assert.equal((await agent.status(a.id)).job.title,'雪夜工程');
  const asset=await agent.upload(a.id,'说明.txt',[Buffer.from('original')]);const source=await agent.file(a.id,asset.path);
  async function* broken(){yield Buffer.from('partial');throw Error('interrupted upload');}
  await assert.rejects(agent.replaceAsset(a.id,asset.path,'说明.txt',broken()),/interrupted/);assert.equal(await readFile(source,'utf8'),'original');assert.ok(!(await readdir(join(runtime,'video-agent/projects',a.id,'files/assets'))).some(x=>x.endsWith('.upload')));
  await agent.replaceAsset(a.id,asset.path,'说明.txt',[Buffer.from('updated')]);assert.equal(await readFile(source,'utf8'),'updated');
  await assert.rejects(agent.replaceAsset(a.id,asset.path,'image.png',[Buffer.from('bad')]),/相同文件类型/);
  const folder=join(runtime,'video-agent/projects',a.id,'files');await mkdir(join(folder,'outputs'));await writeFile(join(folder,'outputs/one.mp4'),'one');await writeFile(join(folder,'outputs/two.mp4'),'two');
  a.artifacts.push({path:'outputs/one.mp4',duration:1,width:10,height:10},{path:'outputs/two.mp4',duration:1,width:10,height:10});
  a.artifacts.push({id:'legacy-second',path:'outputs/one.mp4',duration:1,width:10,height:10});a.artifacts[0].id='legacy-first';
  await agent.removeFile(a.id,'outputs/one.mp4','legacy-first');assert.equal(await readFile(join(folder,'outputs/one.mp4'),'utf8'),'one');
  await agent.removeFile(a.id,'outputs/one.mp4','legacy-second');assert.equal((await agent.status(a.id)).job.artifacts.length,1);assert.equal(await readFile(join(folder,'outputs/two.mp4'),'utf8'),'two');
  await agent.removeFile(a.id,asset.path);await assert.rejects(access(source));await agent.clearChat(a.id);assert.equal((await agent.status(a.id)).job.artifacts.length,1);
  const removing=agent.removeProject(a.id);await Promise.all([removing,(async()=>{for(let n=0;n<15;n++){await agent.status();await agent.status(a.id).catch(e=>assert.equal(e.code,'VIDEO_PROJECT_MISSING'));}})()]);assert.equal((await agent.status()).projects.length,1);assert.equal((await agent.status(b.id)).job.id,b.id);await assert.rejects(agent.status(a.id),e=>e.code==='VIDEO_PROJECT_MISSING');await assert.rejects(access(join(runtime,'video-agent/projects',a.id)));
  const reopened=agentFor(runtime);try{assert.deepEqual((await reopened.status()).projects.map(x=>x.id),[b.id]);}finally{await reopened.close();}
  await agent.removeProject(b.id);assert.equal((await agent.status()).job,null);console.log('CRUD_OK create/read/rename/delete; replacement atomic; versions isolated; restart and empty state');
 }finally{await agent.close();await rm(runtime,{recursive:true,force:true});}
});
test('pending uploads block destructive actions and start, parallel uploads remain valid',async()=>{
 const runtime=await temp(),agent=agentFor(runtime);let release,entered;const hold=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 try{const j=await agent.create();async function* source(){yield Buffer.from('first');entered();await hold;yield Buffer.from('last');}
  const upload=agent.upload(j.id,'slow.txt',source());await started;
  for(const op of [()=>agent.removeProject(j.id),()=>agent.renameProject(j.id,'no'),()=>agent.clearChat(j.id),()=>agent.start({id:j.id,prompt:'do not start'})])await assert.rejects(op(),/保存素材/);
  const second=await agent.upload(j.id,'parallel.txt',[Buffer.from('second')]);release();const first=await upload;assert.equal((await agent.files(j.id)).length,2);assert.equal(await readFile(await agent.file(j.id,first.path),'utf8'),'firstlast');await agent.removeFile(j.id,second.path);
 }finally{release?.();await agent.close();await rm(runtime,{recursive:true,force:true});}
});
test('deletion rejects traversal and symlink escape; project delete does not follow child links',async()=>{
 const runtime=await temp(),outside=await temp(),agent=agentFor(runtime);
 try{const j=await agent.create();await writeFile(join(outside,'keep.txt'),'keep');const folder=join(runtime,'video-agent/projects',j.id,'files');await mkdir(join(folder,'assets'));
  await symlink(outside,join(folder,'assets/link'));for(const path of ['assets/../../keep.txt','assets/link/keep.txt','../job.json'])await assert.rejects(agent.removeFile(j.id,path));
  await rm(folder,{recursive:true});await symlink(outside,folder);await assert.rejects(agent.removeFile(j.id,'assets/keep.txt'),/目录不能/);await assert.rejects(agent.files(j.id),/目录不能/);await assert.rejects(agent.status(j.id),/目录不能/);await agent.removeProject(j.id);assert.equal(await readFile(join(outside,'keep.txt'),'utf8'),'keep');
  const missing=await agent.create();await rm(join(runtime,'video-agent/projects',missing.id),{recursive:true});await assert.rejects(agent.status(),e=>e.code==='VIDEO_PROJECT_MISSING');
 }finally{await agent.close();await rm(runtime,{recursive:true,force:true});await rm(outside,{recursive:true,force:true});}
});
test('new management HTTP routes retain same-origin guard and structured missing-project error',async()=>{
 const runtime=await temp(),agent=agentFor(runtime),handler=videoHttp(agent),server=http.createServer((q,r)=>void handler(q,r,new URL(q.url,'http://local').pathname));await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 try{const j=await agent.create();const send=(route,body,extra={})=>fetch(url+'/api/video/'+route,{method:'POST',headers:{'X-DS-Video':'1','Content-Type':'application/json',...extra},body:JSON.stringify(body)});
  assert.equal((await send('projects/remove',{id:j.id},{Origin:'https://outside.invalid'})).status,403);assert.equal((await send('projects/rename',{id:j.id,title:'HTTP工程'})).status,200);
  assert.equal((await send('projects/remove',{id:j.id})).status,200);const missing=await fetch(url+'/api/video/status?id='+j.id,{headers:{'X-DS-Video':'1'}});assert.equal(missing.status,404);assert.equal((await missing.json()).code,'VIDEO_PROJECT_MISSING');
 }finally{await agent.close();server.closeAllConnections();await new Promise(r=>server.close(r));await rm(runtime,{recursive:true,force:true});}
});
test('public chat extraction excludes reasoning and tool arguments',()=>{
 assert.equal(videoPublicText({type:'assistant/message',data:{message:{content:[{type:'reasoning',text:'PRIVATE_THOUGHT'},{type:'text',text:'公开回复'},{type:'tool-call',arguments:{secret:'hidden'}}]}}}),'公开回复');
 assert.equal(videoPublicText({type:'tool/result',data:{message:{content:[{type:'text',text:'SECRET_TOOL_RESULT'}]}}}), '');
});
const engine=process.env.DS_VIDEO_ENGINE;
test('real SDK chat persists, resumes across workers, displays public text and can stop/clear safely',{skip:!engine,timeout:90000},async()=>{
 const runtime=await temp(),paths=videoRuntimePaths(engine),trace=[];let agent,mode='first',heldResolve,hold,stage=0;
 const fetchImpl=async(u,o)=>{const body=JSON.parse(o.body);trace.push(body);let message;
  if(mode==='hold'&&stage++>0){heldResolve();return new Promise((yes,no)=>{o.signal.addEventListener('abort',()=>no(Error('cancelled')),{once:true});});}
  if(mode==='hold')message={role:'assistant',content:'开始检查素材。',reasoning_content:'PRIVATE_THOUGHT',tool_calls:[{id:'check',type:'function',function:{name:'ds_project_list',arguments:'{}'}}]};
  else message={role:'assistant',content:mode==='first'?'记住了，主色用青色。':mode==='second'?'上一轮确定的是青色。':'这是新的对话。',reasoning_content:'PRIVATE_THOUGHT'};
  return Response.json({id:'fixture',model:'fixture',choices:[{index:0,message,finish_reason:message.tool_calls?'tool_calls':'stop'}],usage:{prompt_tokens:1,completion_tokens:1}});
 };
 const make=()=>makeVideoAgent({runtime,resource:{...resource,paths:async()=>paths},model:async()=>({baseUrl:'https://local-fixture.invalid/v1',model:'fixture',apiKey:'FIXTURE_KEY'}),fetchImpl});
 const wait=async id=>{for(let i=0;i<250;i++){const s=await agent.status(id);if(!s.active)return s;await delay(100);}throw Error('SDK fixture timed out');};
 try{
  agent=make();const j=await agent.create();await agent.renameProject(j.id,'保留自定义名称');await agent.start({id:j.id,prompt:'主色使用青色，只需记住，不要制作视频。'});let s=await wait(j.id);assert.equal(s.job.phase,'replied',JSON.stringify(s.job));assert.equal(s.job.messages.length,2);assert.equal(s.job.messages[1].text,'记住了，主色用青色。');assert.equal(s.job.sessionReady,true);const session=s.job.sessionId;await agent.close();
  mode='second';agent=make();await agent.start({id:j.id,prompt:'上一轮主色是什么？'});s=await wait(j.id);assert.equal(s.job.phase,'replied',JSON.stringify(s.job));assert.equal(s.job.sessionId,session);assert.equal(s.job.messages.length,4);assert.equal(s.job.title,'保留自定义名称');assert.ok(trace.at(-1).messages.some(x=>x.role==='assistant'&&JSON.stringify(x.content).includes('主色用青色')),'SDK restored the original assistant history');assert.ok(!JSON.stringify(s.job.messages).includes('PRIVATE_THOUGHT'));
  mode='hold';stage=0;hold=new Promise(r=>heldResolve=r);await agent.start({id:j.id,prompt:'检查素材，等待停止。'});await hold;s=await agent.status(j.id);assert.match(s.job.messages.at(-1).text,/开始检查素材/);assert.equal(s.job.messages.at(-1).status,'running');
  for(const op of [()=>agent.removeProject(j.id),()=>agent.renameProject(j.id,'no'),()=>agent.clearChat(j.id),()=>agent.removeFile(j.id,'assets/any.txt')])await assert.rejects(op(),/先停止/);
  await agent.cancel();s=await agent.status(j.id);assert.equal(s.job.phase,'cancelled');assert.equal(s.job.messages.at(-1).status,'stopped');assert.equal(s.active,null);
  const asset=await agent.upload(j.id,'keep.txt',[Buffer.from('keep')]);await agent.clearChat(j.id);s=await agent.status(j.id);assert.deepEqual(s.job.messages,[]);assert.equal(s.job.sessionReady,false);assert.equal(await readFile(await agent.file(j.id,asset.path),'utf8'),'keep');
  mode='fresh';await agent.start({id:j.id,prompt:'新的对话，只问好。'});s=await wait(j.id);assert.equal(s.job.phase,'replied');assert.notEqual(s.job.sessionId,session);assert.ok(!trace.at(-1).messages.some(x=>JSON.stringify(x.content).includes('主色用青色')));await agent.removeProject(j.id);
  console.log('SDK_CHAT_OK history restored across workers; public messages during execution; active deletion blocked; cancel/clear/new session passed');
 }finally{await agent?.close();if(process.env.DS_VIDEO_KEEP_TEST)console.log('CHAT_FIXTURE',runtime);else await rm(runtime,{recursive:true,force:true});}
});

test('registered MP4 versions are immutable copies, not aliases of a working file',{skip:!engine,timeout:45000},async()=>{
 const runtime=await temp(),paths=videoRuntimePaths(engine);let count=0;const agent=makeVideoAgent({runtime,resource:{...resource,paths:async()=>paths},model:async()=>({baseUrl:'https://fixture.invalid/v1',model:'fixture'}),fetchImpl:async(u,o)=>{
  const steps=[['ds_video_register',{path:'working.mp4'}],['bash',{command:'"$DS_LIVE_FFMPEG" -hide_banner -loglevel error -y -f lavfi -i "color=c=red:s=32x32:r=24" -t 1 -c:v libx264 -pix_fmt yuv420p working.mp4'}],['ds_video_register',{path:'working.mp4'}]],step=steps[count++];
  return Response.json({id:'fixture',model:'fixture',choices:[{index:0,message:step?{role:'assistant',content:null,tool_calls:[{id:'version_'+count,type:'function',function:{name:step[0],arguments:JSON.stringify(step[1])}}]}:{role:'assistant',content:'两个版本已保留。'},finish_reason:step?'tool_calls':'stop'}],usage:{prompt_tokens:1,completion_tokens:1}});
 }});
 try{const j=await agent.create(),folder=join(runtime,'video-agent/projects',j.id,'files');execFileSync(paths.ffmpeg,['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=blue:s=32x32:r=24','-t','1','-c:v','libx264','-pix_fmt','yuv420p',join(folder,'working.mp4')]);
  await agent.start({id:j.id,prompt:'只执行本地版本登记夹具。'});let s;for(let i=0;i<250;i++){s=await agent.status(j.id);if(!s.active)break;await delay(100);}assert.equal(s.job.phase,'completed',JSON.stringify(s.job));const [a,b]=s.job.artifacts;assert.notEqual(a.path,b.path);assert.notEqual(a.path,'working.mp4');const hash=async p=>createHash('sha256').update(await readFile(join(folder,p))).digest('hex');assert.notEqual(await hash(a.path),await hash(b.path));const original=await hash(b.path);
  await agent.removeFile(j.id,a.path,a.id);assert.equal(await hash(b.path),original);assert.equal(await hash('working.mp4'),original);assert.equal((await agent.status(j.id)).job.artifacts.length,1);console.log('VERSION_ISOLATION_OK registered files preserved across source overwrite; deleting one retained the other');
 }finally{await agent.close();await rm(runtime,{recursive:true,force:true});}
});

test('original LRC receipt survives sessions; only a user replacement can revise it',async()=>{
 const {snapshotLrcInputs,requestedLrcClip}=await import('../src/video/video-lyric-inputs.mjs');
 const runtime=await temp(),agent=agentFor(runtime);
 try{
  const job=await agent.create(),dir=join(runtime,'video-agent/projects',job.id,'files');
  const upload=await agent.upload(job.id,'words.lrc',[Buffer.from('[00:00.20]LIGHT')]);
  const src=join(dir,upload.path);
  const before=await snapshotLrcInputs(dir,job);
  await writeFile(join(dir,'assets/edited.vtt'),'WEBVTT');
  await writeFile(src,'[00:00.50]DARK');
  assert.equal(before[0].bytes.toString(),'[00:00.20]LIGHT');
  await assert.rejects(snapshotLrcInputs(dir,job),/改写/);
  await agent.replaceAsset(job.id,upload.path,'new.lrc',[Buffer.from('[00:00.30]TURN')]);
  const data=JSON.parse(await readFile(join(dir,'../job.json'),'utf8'));
  assert.deepEqual((await snapshotLrcInputs(dir,data)).map(s=>s.bytes.toString()),['[00:00.30]TURN']);
  delete data.lrcInputs;await writeFile(join(dir,'assets/alternative.lrc'),'[00:00.80]WRONG');
  assert.deepEqual((await snapshotLrcInputs(dir,data)).map(s=>s.path),[upload.path]);
  await agent.removeFile(job.id,upload.path);assert.deepEqual(await snapshotLrcInputs(dir,job),[]);
  assert.deepEqual(requestedLrcClip('请生成 MV\n选段 12–27 秒'),{sourceIn:12,sourceOut:27});
  assert.equal(requestedLrcClip('不要只做前 15 秒'),undefined);
 }finally{await agent.close();await rm(runtime,{recursive:true,force:true});}
});

test('video agent refuses external register before inspecting an unverified file in LRC jobs',{skip:!process.env.DS_VIDEO_ENGINE},async()=>{
 const runtime=await temp();const paths=videoRuntimePaths(process.env.DS_VIDEO_ENGINE);
 let calls=0,toolOutput='';
 const agent=makeVideoAgent({runtime,resource:{...resource,paths:async()=>paths},model:async()=>({model:'lyric-fixture',baseUrl:'http://unused.invalid'}),fetchImpl:async(_,o)=>{
  const data=JSON.parse(o.body);calls++;
  if(calls===1)assert(data.messages.some(x=>JSON.stringify(x.content).includes('字幕的原始 LRC')));
  if(calls===1)return Response.json({choices:[{index:0,finish_reason:'tool_calls',message:{role:'assistant',content:'',tool_calls:[{id:'one',type:'function',function:{name:'ds_video_register',arguments:'{"path":"no-file.mp4"}'}}]}}]});
  toolOutput=data.messages.filter(m=>m.role==='tool').map(m=>m.content).join('\n');
  return Response.json({choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:'已停止登记。'}}]});
 }});
 try{
  const job=await agent.create();await agent.upload(job.id,'song.lrc',[Buffer.from('[00:00.10]LIGHT')]);
  await agent.start({id:job.id,prompt:'用字幕登记本机样片'});let s;
  for(let i=0;i<300;i++){s=await agent.status(job.id);if(!s.active)break;await delay(100);}
  assert.equal(s.active,null);assert.equal(s.job.artifacts.length,0);assert.match(toolOutput,/原始 LRC/);assert.equal(calls,2);
 }finally{await agent.close();await rm(runtime,{recursive:true,force:true});}
});
