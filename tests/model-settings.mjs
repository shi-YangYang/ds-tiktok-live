import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeConfiguredBrain} from '../src/model-settings.mjs';

const root=await mkdtemp(join(tmpdir(),'whalewave-model-')),file=join(root,'settings.json');
const local={state:{label:'未加载',error:''},ready:async()=>{},answer:async s=>'local:'+s};
const calls=[],key='fixture-key-only';
let allowB=true;
const mock=http.createServer(async(req,res)=>{
  const parts=[];for await(const data of req)parts.push(data);
  const body=JSON.parse(Buffer.concat(parts).toString()||'{}');
  calls.push({path:req.url,auth:req.headers.authorization,body});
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
  const m=makeConfiguredBrain(file,local);
  assert.equal(m.settings().mode,'local');assert.equal(await m.answer('hello'),'local:hello');
  const form={mode:'api',baseUrl,apiKey:key,model:'desk-a'};
  assert.deepEqual(await m.list({...form,model:''}),{models:['desk-a','desk-b']});
  assert.deepEqual(await m.test(form),{ok:true,model:'desk-a'});
  assert.equal(m.settings().mode,'local'); // Neither action saves the draft.
  assert.deepEqual(m.save(form),{mode:'api',baseUrl,hasKey:true,model:'desk-a'});
  assert.equal(m.state.label,'API 已连接');
  const other={...form,model:'desk-b'};
  await m.test(other);assert.equal(m.state.label,'API 已连接'); // Testing B must not relabel live A.
  allowB=false;
  await assert.rejects(()=>m.test(other),/401/);assert.equal(m.state.label,'API 已连接');
  m.save(other);assert(m.state.error.includes('401')); // A failed retest supersedes an older success.
  m.save(form);
  const restored=makeConfiguredBrain(file,local);
  assert.equal(await restored.answer('你在忙什么？'),'来自海底的答复。');
  assert.deepEqual(calls.at(-1).body.messages.map(x=>x.role),['system','user']);
  assert.equal(calls.at(-1).body.messages[1].content,'你在忙什么？');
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
  assert.equal(restored.save({mode:'local'}).hasKey,true);assert.equal(await restored.answer('x'),'local:x');
  assert.equal(restored.save({mode:'api',apiKey:''}).hasKey,false);
  if(process.platform!=='win32')assert.equal((await stat(file)).mode&0o777,0o600);
  console.log('PASS: model discovery, selected-model probe, live reply routing, saved mode/key, host-bound credentials and redacted errors (local HTTP fixture).');
}finally{await new Promise(ok=>mock.close(ok));await rm(root,{recursive:true,force:true});}
