import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,rm,stat,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeConfiguredBrain} from '../src/model-settings.mjs';
import {makeReplyRouter} from '../src/reply-router.mjs';

const root=await mkdtemp(join(tmpdir(),'whalewave-model-')),file=join(root,'settings.json');
const calls=[],key='fixture-key-only';
let allowB=true;
const mock=http.createServer(async(req,res)=>{
  const parts=[];for await(const data of req)parts.push(data);
  const body=JSON.parse(Buffer.concat(parts).toString()||'{}');
  calls.push({path:req.url,auth:req.headers.authorization,body});
  if(body.model==='held')return;
  if(req.url.startsWith('/redirect/')){
    res.writeHead(307,{Location:'/should-not-follow'});return res.end();
  }
  if(req.url.endsWith('/models'))return res.end(JSON.stringify({data:[{id:'desk-a'},{id:'desk-b'},{id:'desk-a'}]}));
  if(req.url.endsWith('/chat/completions')&&(body.model==='desk-a'||(body.model==='desk-b'&&allowB))&&req.headers.authorization==='Bearer '+key){
    return res.end(JSON.stringify({choices:[{message:{content:body.messages[0].role==='system'?'来自海底的答复。':'OK'}}]}));
  }
  res.writeHead(401);res.end('remote provider diagnostic: '+key);
});
await new Promise(ok=>mock.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+mock.address().port,baseUrl=origin+'/v1';
try {
  const dormant=JSON.stringify({mode:'local',baseUrl,apiKey:key,model:'desk-a',verified:true});
  await writeFile(file,dormant);
  const m=makeConfiguredBrain(file);
  assert.deepEqual(m.settings(),{mode:'api',baseUrl:'https://api.deepseek.com',model:'',hasKey:false});
  assert.equal(m.state.phase,'unconfigured');assert.equal(await readFile(file,'utf8'),dormant);
  const trial=makeReplyRouter(m,({text})=>'试播：'+text),prod=makeReplyRouter(m);
  assert.equal(trial.state('local').provider,'development-preview');
  assert.equal(trial.state('watching').phase,'unconfigured');
  assert.equal(await trial.answer({source:'trial',text:'早'},'local'),'试播：早');
  for(const [router,source,phase] of [[prod,'trial','local'],[trial,'douyin','local'],[trial,'trial','watching']]){
    await assert.rejects(()=>router.answer({source,text:'hello'},phase),/配置云端 API/);
  }
  assert.equal(calls.length,0);
  const form={mode:'api',baseUrl,apiKey:key,model:'desk-a'};
  assert.deepEqual(await m.list({...form,model:''}),{models:['desk-a','desk-b']});
  assert.deepEqual(await m.test(form),{ok:true,model:'desk-a'});
  assert.equal(m.state.phase,'unconfigured'); // Neither action saves the draft.
  assert.deepEqual(m.save(form),{mode:'api',baseUrl,hasKey:true,model:'desk-a'});
  assert.equal(m.state.phase,'ready');
  assert.equal(makeConfiguredBrain(file).state.phase,'ready');
  assert.equal(trial.state('local').provider,'api');
  const other={...form,model:'desk-b'};
  await m.test(other);assert.equal(m.state.phase,'ready'); // Testing B must not relabel live A.
  allowB=false;
  await assert.rejects(()=>m.test(other),/401/);assert.equal(m.state.phase,'ready');
  m.save(other);assert(m.state.error.includes('401')); // A failed retest supersedes an older success.
  await assert.rejects(()=>trial.answer({source:'trial',text:'失败不能伪装成功'},'local'),/401/);
  assert.notEqual(makeConfiguredBrain(file).state.phase,'ready');
  m.save(form);
  const restored=makeConfiguredBrain(file);
  assert.equal(restored.state.phase,'configured');
  const context={history:[],current:{id:1,type:'chat',username:'海盐',content:'你在忙什么？',timestamp:42}};
  assert.equal(await makeReplyRouter(restored).answer({source:'douyin',text:context.current.content},'watching',context),'来自海底的答复。');
  assert.equal(makeConfiguredBrain(file).state.phase,'ready');
  assert.deepEqual(calls.at(-1).body.messages.map(x=>x.role),['system','user']);
  assert.deepEqual(JSON.parse(calls.at(-1).body.messages[1].content),context);
  assert.equal(calls.at(-1).body.stream,false);
  assert.equal(Object.hasOwn(calls.at(-1).body,'thinking'),false);
  assert.equal(calls.at(-1).auth,'Bearer '+key);
  await assert.rejects(()=>restored.test({model:'missing'}),e=>e.message.includes('401')&&!e.message.includes(key));
  assert(!JSON.stringify([restored.settings(),restored.state]).includes(key));
  await restored.list({baseUrl:origin+'/other'});assert.equal(calls.at(-1).auth,undefined);
  await assert.rejects(()=>restored.list({baseUrl:origin+'/redirect',apiKey:key}),/307/);
  assert(!calls.some(x=>x.path==='/should-not-follow'));
  await assert.rejects(()=>restored.list({baseUrl:'http://api.example.org'}),/HTTPS/);
  await assert.rejects(()=>restored.list({baseUrl:'https://invalid.invalid/?key=fixture'}),/参数/);
  assert.throws(()=>restored.save({mode:'local'}),/仅支持云端 API/);
  assert.equal(restored.save({mode:'api',apiKey:''}).hasKey,false);
  if(process.platform!=='win32')assert.equal((await stat(file)).mode&0o777,0o600);
  restored.save({...form,model:'held'});
  const abort=new AbortController(),pending=restored.answer(context,{signal:abort.signal});
  setTimeout(()=>abort.abort(),20);
  await assert.rejects(()=>pending,{name:'AbortError'});
  assert.equal(restored.state.phase,'configured','Canceled host content must not invalidate the cloud settings');
  console.log('PASS: canceled host generation leaves cloud configuration healthy.');
  console.log('PASS: cloud-only replies; inactive legacy config preserved, saved verification restored, source-only trial isolated; discovery, probe, credentials and errors checked against loopback API.');
}finally{await new Promise(ok=>mock.close(ok));await rm(root,{recursive:true,force:true});}
