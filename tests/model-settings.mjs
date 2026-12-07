import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,rm,stat,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeConfiguredBrain} from '../src/model/model-settings.mjs';
import {makeReplyRouter} from '../src/model/reply-router.mjs';

const root=await mkdtemp(join(tmpdir(),'whalewave-model-')),file=join(root,'settings.json');
const calls=[],key='fixture-key-only';
let allowB=true, scripted=[];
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
    const next=scripted.shift();
    return res.end(JSON.stringify({choices:[next??{message:{content:body.messages[0].role==='system'?'来自海底的答复。':'OK'}}]}));
  }
  res.writeHead(401);res.end('remote provider diagnostic: '+key);
});
await new Promise(ok=>mock.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+mock.address().port,baseUrl=origin+'/v1';
try {
  const dormant=JSON.stringify({mode:'local',baseUrl,apiKey:key,model:'desk-a',verified:true});
  await writeFile(file,dormant);
  const m=makeConfiguredBrain(file);
  assert.deepEqual(m.settings(),{mode:'api',baseUrl:'https://api.deepseek.com',model:'',hasKey:false,reasoningEffort:'default'});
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
  assert.deepEqual(m.save(form),{mode:'api',baseUrl,hasKey:true,model:'desk-a',reasoningEffort:'default'});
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
  const context={history:[],current:{id:1,type:'chat',username:'隔离观众_9f31',content:'你在忙什么？',timestamp:42}};
  const beforeAnswer=calls.length;
  assert.equal(await makeReplyRouter(restored).answer({source:'douyin',text:context.current.content},'watching',context),'来自海底的答复。');
  assert.equal(calls.length,beforeAnswer+1,'One viewer reply must make exactly one model request');
  assert.equal(makeConfiguredBrain(file).state.phase,'ready');
  const request=calls.at(-1).body,messages=request.messages,examples=messages.slice(1,-1);
  assert.equal(messages[0].role,'system');assert.equal(messages.at(-1).role,'user');
  assert([6,8].includes(examples.length),'Ordinary replies carry three or four fictional dialogue pairs');
  assert.deepEqual(examples.map(x=>x.role),examples.map((_,i)=>i%2?'assistant':'user'));
  const {expressionReminder,replyEvidence,...bodyContext}=JSON.parse(messages.at(-1).content);
  assert.deepEqual(replyEvidence,{currentType:'chat',gifts:[]});
  assert.deepEqual(bodyContext,context);
  assert.deepEqual(expressionReminder,{recentPhrasingToAvoid:[]});
  assert(!JSON.stringify(messages.slice(0,-1)).includes(context.current.username));
  assert(!JSON.stringify(messages).includes(key),'Credentials must not enter model messages');
  assert.deepEqual(Object.keys(request).sort(),['max_tokens','messages','model','stream'],'Style examples must not change provider sampling or request options');
  assert.equal(request.model,'desk-a');assert.equal(request.max_tokens,192);
  assert.equal(calls.at(-1).body.stream,false);
  assert.equal(Object.hasOwn(calls.at(-1).body,'thinking'),false);
  assert.equal(calls.at(-1).auth,'Bearer '+key);
  // Invalid drafts never escape answer(), and only the exceptional path gets one correction.
  const giftChat={history:[],current:{type:'chat',username:'海带结',content:'送出玫瑰'}};
  const response=(content,finish_reason='stop')=>({message:{content},finish_reason});
  async function expectReply(ctx,drafts,wanted,requests){
    scripted=drafts;const start=calls.length;
    assert.equal(await restored.answer(ctx),wanted);
    assert.equal(calls.length-start,requests);assert.equal(scripted.length,0);
    if(requests===2){
      assert.equal(calls.at(-1).body.max_tokens,512);
      assert.equal(calls.at(-1).body.model,'desk-a');
      assert.equal(calls.at(-1).body.messages.at(-1).role,'user');
    }
  }
  await expectReply(giftChat,[response('玫瑰收到，海带结今天手挺','length'),response('这只是弹幕里的玫瑰，没有实际收礼记录。')],
    '这只是弹幕里的玫瑰，没有实际收礼记录。',2);
  await expectReply(giftChat,[response('玫瑰收到，谢谢你的礼物。'),response('本鱼看到的是文字，不是礼物记录。')],
    '本鱼看到的是文字，不是礼物记录。',2);
  await expectReply(context,[response('蓝色发夹今天挑了半'),response('蓝色衬本鱼，眼光不错。')],'蓝色衬本鱼，眼光不错。',2);
  await expectReply(context,[response('晚安。','length'),response('晚安，明天见。')],'晚安，明天见。',2);
  await expectReply(giftChat,[response('没有收到玫瑰。')],'没有收到玫瑰。',1);
  const realGift={id:1,type:'gift',username:'海带结',gift:'玫瑰',count:1};
  await expectReply({...giftChat,history:[realGift]},[response('收到你的玫瑰了。')],'收到你的玫瑰了。',1);
  const otherGift={...realGift,username:'小气泡'};
  await expectReply({...giftChat,history:[otherGift]},[response('收到你的玫瑰了。'),response('没有看到你送礼的记录。')],
    '没有看到你送礼的记录。',2);
  await expectReply({...giftChat,history:[{...realGift,type:'chat'},{type:'reply',content:'玫瑰收到。'}]},
    [response('谢谢你的玫瑰。'),response('普通弹幕不算礼物记录。')],'普通弹幕不算礼物记录。',2);
  await expectReply(context,[response('','length'),response('本鱼在这儿。')],'本鱼在这儿。',2);
  scripted=[response('还没说完','length'),response('这句也只说到半')];
  const invalidStart=calls.length;
  await assert.rejects(()=>restored.answer(context),e=>e.name==='ReplyQualityError');
  assert.equal(calls.length-invalidStart,2,'No third attempt or canned fallback');
  assert.equal(restored.state.phase,'ready','Content failures are not invalid credentials');
  assert.equal(makeConfiguredBrain(file).state.phase,'ready');
  scripted=[response('','length'),response('','length')];
  const emptyStart=calls.length;
  await assert.rejects(()=>restored.answer(context),e=>e.name==='ReplyQualityError');
  assert.equal(calls.length-emptyStart,2);
  assert.equal(makeConfiguredBrain(file).state.phase,'ready','Empty truncated responses are content failures, not bad credentials');
  console.log('PASS: fragments and unsupported gift thanks are corrected once before returning; repeated failure is withheld without invalidating the API.');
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
