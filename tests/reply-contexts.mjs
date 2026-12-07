// Local HTTP/model doubles and an optional installed Harness; no cloud or Douyin writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,mkdir,rm,stat,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeAutomationContext,automationMessages,automationSystemPrompt} from '../src/douyin/automation-context.mjs';
import {makeConfiguredBrain,workCommentReply} from '../src/model/model-settings.mjs';
import {persona} from '../src/model/reply-text.mjs';
import {officialCliHttp} from '../src/douyin/official-cli-http.mjs';
import {makeStudioAgent} from '../src/video/video-agent.mjs';
import {makeStudioTools,studioInstructions} from '../src/agent/studio-tools.mjs';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';
const dir=await mkdtemp(join(tmpdir(),'ds-reply-contexts-')),file=join(dir,'automation-reply-settings.json'),knowledge=makeAutomationContext(file),calls=[];
const provider=createServer(async(req,res)=>{let body='';for await(const c of req)body+=c;calls.push(JSON.parse(body));res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{role:'assistant',content:'本地验证回复。'},finish_reason:'stop'}]}));});
await new Promise(r=>provider.listen(0,'127.0.0.1',r));
const config={model:'fixture',baseUrl:'http://127.0.0.1:'+provider.address().port,apiKey:'FIXTURE_NOT_SECRET',reasoningEffort:'off'};
const route=officialCliHttp({},null,knowledge),server=createServer(async(req,res)=>{if(!await route(req,res,new URL(req.url,'http://localhost').pathname)){res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/api/official-cli/knowledge',headers={'X-DS-Official':'1','Content-Type':'application/json'},post=data=>fetch(url,{method:'POST',headers,body:JSON.stringify(data)});
let desk;
try{
 if(process.env.DS_CONTEXT_SECTION!=='agent'){
 assert.equal(knowledge.settings().systemPrompt,automationSystemPrompt);
 assert.equal((await fetch(url)).status,403);
 assert.equal((await fetch(url,{headers:{...headers,Origin:'https://foreign.invalid'}})).status,403);
 assert.equal((await fetch(url,{method:'POST',headers:{...headers,'Sec-Fetch-Site':'cross-site'},body:'{}'})).status,403);
 const saved='AUTO_SYSTEM_ONLY\n只回复当前评论。\n';
 assert.equal((await post({systemPrompt:saved})).status,200);
 assert.equal((await (await fetch(url,{headers})).json()).systemPrompt,saved);
 assert.equal(makeAutomationContext(file).settings().systemPrompt,saved);
 const bytes=await readFile(file);for(const data of [{systemPrompt:''},{systemPrompt:' '},{systemPrompt:7},{systemPrompt:'x\0x'},{systemPrompt:'x'.repeat(64001)},{systemPrompt:'x',history:['LIVE_HISTORY_ONLY']},{scope:'live',systemPrompt:'x'}]){assert.equal((await post(data)).status,400);assert.deepEqual(await readFile(file),bytes);}
 if(process.platform!=='win32')assert.equal((await stat(file)).mode&0o777,0o600);
 const messages=automationMessages(saved,'CURRENT_COMMENT_ONLY');messages[0].content='mutated';assert.equal(automationMessages(saved,'CURRENT_COMMENT_ONLY')[0].content,saved);
 console.log('PASS knowledge: protected read/save, exact prompt persistence/reload, validation, no scope/history input, fresh message arrays');
 const live=makeConfiguredBrain(join(dir,'model-settings.json'));live.save({...config,mode:'api'});
 const liveContext={history:[{type:'chat',username:'观众',content:'LIVE_HISTORY_ONLY'}],current:{type:'chat',username:'观众',content:'LIVE_NOW_ONLY'}};
 await live.answer(liveContext);const before=calls.at(-1);
 assert(before.messages[0].content.startsWith(persona));assert(JSON.stringify(before.messages).includes('LIVE_HISTORY_ONLY'));
 assert(!JSON.stringify(before).includes('AUTO_SYSTEM_ONLY'));
 const first='COMMENT_ONE_ONLY\n原始换行',second='COMMENT_TWO_ONLY'+ '鱼'.repeat(1600);
 const a=workCommentReply(config,{text:first,title:'WORK_TITLE_NOT_CONTEXT',history:liveContext,agent:'AGENT_HISTORY_ONLY'},undefined,knowledge.settings().systemPrompt);
 knowledge.save({systemPrompt:'AUTO_SECOND_SYSTEM'});
 const b=workCommentReply(config,{text:second,title:'OTHER_WORK_TITLE',history:[first]},undefined,knowledge.settings().systemPrompt);
 await Promise.all([a,b]);
 const x=calls.find(c=>c.messages.at(-1).content===first),y=calls.find(c=>c.messages.at(-1).content===second);
 assert.deepEqual(x.messages,[{role:'system',content:saved},{role:'user',content:first}]);assert.deepEqual(y.messages,[{role:'system',content:'AUTO_SECOND_SYSTEM'},{role:'user',content:second}]);
 assert(!JSON.stringify(y).includes('COMMENT_ONE_ONLY'));assert(!JSON.stringify([x,y]).includes('WORK_TITLE'));assert(!JSON.stringify([x,y]).includes('LIVE_HISTORY_ONLY'));assert(!JSON.stringify([x,y]).includes('AGENT_HISTORY_ONLY'));
 await live.answer(liveContext);assert.deepEqual(calls.at(-1).messages,before.messages);
 console.log('PASS model wire bodies: two concurrent comments each have exactly system + their full current text; prompt changes apply to next generation only; live persona/history remain independent');
 await writeFile(file,'broken-json');const count=calls.length;assert.equal((await fetch(url,{headers})).status,400);assert.throws(()=>knowledge.settings(),/读取失败/);assert.equal(calls.length,count);
 await post({systemPrompt:saved});assert.equal(knowledge.settings().systemPrompt,saved);
 const blocked=join(dir,'blocked.json');await mkdir(blocked);assert.throws(()=>makeAutomationContext(blocked).save({systemPrompt:'new'}),/保存失败/);assert(!(await readdir(dir)).some(n=>n.endsWith('.tmp')));
 console.log('PASS corrupt knowledge fails closed and can be repaired; failed disk write cleans temporary file without changing other contexts');
 }
 const engine=process.env.DS_VIDEO_ENGINE;
 if(engine){
  knowledge.save({systemPrompt:'AUTO_SYSTEM_ONLY'});
  const agentCalls=[];
  desk=makeStudioAgent({runtime:dir,model:()=>config,controls:makeStudioTools({}),resource:{state:{phase:'ready'},inspect:async()=>({phase:'ready'}),paths:async()=>videoRuntimePaths(engine)},fetchImpl:async(_url,init)=>{
   const body=JSON.parse(init.body);agentCalls.push(body);return Response.json({model:'fixture',choices:[{index:0,message:{role:'assistant',content:'AGENT_REPLY_'+agentCalls.length+'_ONLY'},finish_reason:'stop'}]});
  }});
  const finish=async(job,prompt)=>{await desk.start({id:job.id,prompt});const end=Date.now()+40000;while(desk.running()&&Date.now()<end)await new Promise(r=>setTimeout(r,40));assert(!desk.running(),'Harness did not finish');const result=await desk.status(job.id);assert.equal(result.job.phase,'replied',result.job.error);};
  const job=await desk.create();await finish(job,'AGENT_TURN_ONE_ONLY');await finish(job,'AGENT_TURN_TWO_ONLY');
  const secondBody=agentCalls.at(-1),serialized=JSON.stringify(secondBody.messages);
  assert(serialized.includes('AGENT_TURN_ONE_ONLY')&&serialized.includes('AGENT_REPLY_1_ONLY')&&serialized.includes('AGENT_TURN_TWO_ONLY'));
  for(const body of agentCalls){const text=JSON.stringify(body.messages);assert(text.includes(studioInstructions.split('\n')[0]));for(const bad of ['AUTO_SYSTEM_ONLY','AUTO_SECOND_SYSTEM','COMMENT_ONE_ONLY','COMMENT_TWO_ONLY','LIVE_HISTORY_ONLY',persona])assert(!text.includes(bad),bad);}
  const other=await desk.create();await finish(other,'AGENT_FRESH_SESSION_ONLY');assert(!JSON.stringify(agentCalls.at(-1).messages).includes('AGENT_TURN_ONE_ONLY'));
  console.log('PASS actual local Harness: own prompt and same-session history retained across two turns; new Agent session isolated; no live/automation context injected');
 }else console.log('SKIP actual Harness: DS_VIDEO_ENGINE not provided (not a live Agent verification)');
}finally{
 await desk?.close();server.closeAllConnections();provider.closeAllConnections();await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>provider.close(r))]);await rm(dir,{recursive:true,force:true});
}
