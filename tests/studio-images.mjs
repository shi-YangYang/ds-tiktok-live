import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {makeStudioAgent} from '../src/video/video-agent.mjs';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';
import {studioAgentHttp} from '../src/agent/studio-agent-http.mjs';
import {createServer} from 'node:http';

test('real Harness sends image blocks to the configured provider and restores session-owned images without exposing bytes in status', {skip:!process.env.DS_VIDEO_ENGINE,timeout:65000},async t=>{
  const runtime=await mkdtemp(join(tmpdir(),'ds-image-check-')),paths=videoRuntimePaths(process.env.DS_VIDEO_ENGINE);
  const png=await readFile(new URL('../public/assets/feiyu-mark.png',import.meta.url)),uri='data:image/png;base64,'+png.toString('base64');
  const requests=[];let reject=false;
  const opts={runtime,resource:{state:{phase:'ready'},inspect:async()=>({phase:'ready'}),paths:async()=>paths},controls:{},
    model:async()=>({baseUrl:'http://local.invalid',model:'ds-image-fixture',apiKey:'not-a-secret'}),
    fetchImpl:async(url,{body})=>{const d=JSON.parse(body);assert.equal(d.model,'ds-image-fixture');
      const images=d.messages.filter(m=>m.role==='user').flatMap(m=>Array.isArray(m.content)?m.content.filter(b=>b.type==='image_url').map(b=>b.image_url.url):[]);
      requests.push(images);
      if(reject)return Response.json({error:{message:'Images not supported for model'}},{status:400});
      return Response.json({id:'fixture',model:d.model,choices:[{index:0,message:{role:'assistant',content:images.includes(uri)?'收到同一张图片。':'未收到原始图。'},finish_reason:'stop'}],usage:{prompt_tokens:4,completion_tokens:4}});
    }};
  let desk=makeStudioAgent(opts);
  const server=createServer((req,res)=>studioAgentHttp(desk)(req,res,new URL(req.url,'http://localhost').pathname));await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port+'/api/agent/';
  t.after(async()=>{await desk.close();await new Promise(ok=>server.close(ok));await rm(runtime,{force:true,recursive:true});});
  const get=(route,headers={'X-DS-Agent':'1'})=>fetch(origin+route,{headers});
  const post=(route,body)=>fetch(origin+route,{method:'POST',headers:{'Content-Type':'application/json','X-DS-Agent':'1'},body:JSON.stringify(body)});
  const job=await (await post('create',{})).json(),id=job.id,now=()=>desk.status(id);
  const finish=async()=>{for(let i=0;i<300;i++){const s=await now();if(!s.active)return s.job;await delay(80);}throw Error('timeout');};
  const file={name:'avatar.png',mimeType:'image/png',data:png.toString('base64')};
  for(const images of [[{...file,mimeType:'image/jpeg'}],[{...file,data:'aGVsbG8='}],[file,file,file,file,file]])assert.equal((await post('start',{id,prompt:'',images})).status,400);
  assert.equal(requests.length,0);assert.equal((await post('start',{id,prompt:'',images:[file]})).status,200);
  const first=await finish();assert.equal(first.phase,'replied',first.error);assert.equal(first.answer,'收到同一张图片。');assert.deepEqual(requests[0],[uri]);
  assert.equal(first.messages[0].text,'');const [img]=first.messages[0].images;assert.equal(img.name,file.name);assert.equal(img.bytes,png.length);
  const snapshot=JSON.stringify(await now());assert.ok(!snapshot.includes(png.toString('base64').slice(0,100)));assert.ok(!snapshot.includes('data:image/'));
  const getImage='image?'+new URLSearchParams({id,image:img.id}),r=await get(getImage);assert.equal(r.headers.get('content-type'),'image/png');assert.ok(Buffer.from(await r.arrayBuffer()).equals(png));
  assert.equal((await get(getImage,{})).status,403);
  const other=await (await post('create',{})).json();assert.equal((await get('image?'+new URLSearchParams({id:other.id,image:img.id}))).status,400);
  assert.equal((await post('start',{id:other.id,prompt:'',images:[{id:img.id}]})).status,400);
  await desk.close();desk=makeStudioAgent(opts);assert.equal((await get(getImage)).status,200);
  assert.equal((await post('start',{id,prompt:'再看一次',images:[{id:img.id}]})).status,200);
  const twice=await finish();assert.equal(twice.answer,'收到同一张图片。');assert.equal(twice.sessionId,first.sessionId);assert.ok(requests.at(-1).every(u=>u===uri));
  const before=requests.length;reject=true;assert.equal((await post('start',{id,prompt:'',images:[{id:img.id}]})).status,200);const denied=await finish();
  assert.equal(denied.phase,'failed',denied.error);assert.match(denied.error,/图片/);assert.ok(requests.length>before);assert.ok(requests.slice(before).every(row=>row.includes(uri)));
  assert.equal((await post('chat/clear',{id})).status,200);assert.equal((await get(getImage)).status,400);await assert.rejects(access(join(runtime,'studio-agent','sessions',id,'images')),{code:'ENOENT'});
  console.log('IMAGE_PIPELINE_OK: configured model received image/png, SHA256='+createHash('sha256').update(png).digest('hex')+'; image-only, retry after reopen, private preview, rejection without text fallback, and clear succeeded.');
});
