import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {makeStudioAgent} from '../src/video/video-agent.mjs';
import {studioAgentHttp} from '../src/agent/studio-agent-http.mjs';

test('cross-session @ searches public records and previews a single selected item without model calls',async t=>{
  const runtime=await mkdtemp(join(tmpdir(),'studio-mentions-')),other=randomUUID(),current=randomUUID(),sessionRoot=join(runtime,'studio-agent','sessions');
  const model=()=>assert.fail('reference lookup must not invoke a model');
  for(const [id,title] of [[other,'昨天的潮汐'],[current,'现在的草稿']]){
    const folder=join(sessionRoot,id);await mkdir(join(folder,'files'),{recursive:true});
    await writeFile(join(folder,'job.json'),JSON.stringify({id,title,updatedAt:12,phase:'replied',events:[{label:'潮汐 INTERNAL EVENT'}],artifacts:[],messages:[
      {id:'u',role:'user',text:'只引用潮汐 RAIN-1842',status:'done'},
      {id:'a',role:'assistant',text:'公开回复',actions:[{summary:'潮汐 INTERNAL TOOL'}],status:'done'},
      {id:'hidden',role:'tool',text:'潮汐 INTERNAL TOOL'},
      {id:'unfinished',role:'assistant',text:'潮汐 PARTIAL',status:'running'},
      {id:'unrelated',role:'user',text:'单独的另一条消息，不应一并发送。'}]}));
    await writeFile(join(folder,'files','潮汐记录.md'),'公开文档正文');await writeFile(join(folder,'files','.private.md'),'不应公开');
  }
  if(process.platform!=='win32')await symlink(join(runtime,'not-present'),join(sessionRoot,other,'files','潮汐链接.md'));
  const desk=makeStudioAgent({runtime,resource:{inspect:async()=>({})},controls:{},model});
  const serve=studioAgentHttp(desk),server=createServer((req,res)=>void serve(req,res,new URL(req.url,'http://local').pathname));server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{await desk.close();await new Promise(r=>server.close(r));await rm(runtime,{recursive:true,force:true});});
  const get=(route,args,headers={'X-DS-Agent':'1'})=>fetch('http://127.0.0.1:'+server.address().port+'/api/agent/references'+route+'?'+new URLSearchParams(args),{headers});
  const search=await (await get('',{q:'潮汐',exclude:current})).json();
  assert.deepEqual(search.items.map(x=>x.kind),['workspace-file','session','message','document']);
  assert.ok(search.items.every(x=>x.sessionId===(x.kind==='workspace-file'?current:other)));assert.doesNotMatch(JSON.stringify(search),/INTERNAL|PARTIAL|不应公开|不应一并发送|链接/);
  const body=await (await get('/preview',{session:other,kind:'message',key:'u'})).json();
  assert.equal(body.text,'只引用潮汐 RAIN-1842');assert.doesNotMatch(JSON.stringify(body),/单独的另一条/);
  assert.equal((await (await get('/preview',{session:other,kind:'document',key:'潮汐记录.md'})).json()).text,'公开文档正文');
  assert.equal((await get('/preview',{session:other,kind:'message',key:'hidden'})).status,400);
  assert.equal((await get('/preview',{session:other,kind:'document',key:'../job.json'})).status,400);
  assert.equal((await get('/preview',{session:other,kind:'document',key:'.private.md'})).status,400);
  if(process.platform!=='win32')assert.equal((await get('/preview',{session:other,kind:'document',key:'潮汐链接.md'})).status,400);
  assert.equal((await get('',{q:'潮汐'},{})).status,403);
  assert.equal((await get('/preview',{session:randomUUID(),kind:'message',key:'u'})).status,404);
});
