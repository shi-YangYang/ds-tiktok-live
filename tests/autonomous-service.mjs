// Offline service integration. Uses the real scheduler, HTTP/SSE, cloud adapter,
// queues and session context, but a loopback LLM, synthetic WAV and fake room.
// The SSE client acknowledges the simulated playback clock; this does NOT
// validate speakers, the gentle model, Douyin reception or moderation.
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {cp,mkdir,mkdtemp,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';

const source=resolve(process.argv[2]||fileURLToPath(new URL('..',import.meta.url)));
const temp=await mkdtemp(join(tmpdir(),'ds-autonomous-service-')),app=join(temp,'app'),runtime=join(temp,'runtime');
const calls=[],programAnswers=['我今天在虚构的工位里调试一台会挑午饭的键盘。','键盘把回车键藏进饭盒，故事得换个办法继续。','小鲸鱼带着蓝色螺丝刀，准备检查鱼缸里的闹钟。'];
let holdPrograms=false,holdChat=false,held=[],programCalls=0,chatCalls=0;
const model=http.createServer(async(req,res)=>{
  const parts=[];for await(const c of req)parts.push(c);
  const body=JSON.parse(Buffer.concat(parts).toString()||'{}');
  const context=JSON.parse(body.messages?.findLast(m=>m.role==='user')?.content||'{}');
  const program=context.current?.type==='program'||!!context.program||!!context.current?.program;
  calls.push({program,context});
  const answer=program?programAnswers[programCalls++%programAnswers.length]:['午饭选饭团，海苔要脆一点。','桌上的贝壳很适合做书签。','今晚准备读一本海洋故事。'][chatCalls++%3];
  const finish=()=>{if(!res.destroyed)res.end(JSON.stringify({choices:[{message:{content:answer}}]}));};
  if(program&&holdPrograms||!program&&holdChat)held.push(finish);else finish();
});
await new Promise(ok=>model.listen(0,'127.0.0.1',ok));
let processHandle,origin='',stderr='',stdout='';
const streams=[],snapshots=[];let audioTimer;
const deadline=async(fn,ms=15000,label='condition')=>{const end=Date.now()+ms;while(Date.now()<end){const value=await fn();if(value)return value;await sleep(30);}throw Error('Timed out: '+label+'\n'+stderr);};
async function api(path,data){
  const response=await fetch(origin+'/api/'+path,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  return {response,value:await response.json()};
}
async function post(path,data){const result=await api(path,data);assert(result.response.ok,`${path}: ${JSON.stringify(result.value)}`);return result.value;}
async function snapshot(){return (await api('state')).value;}
async function stream(query){
  const abort=new AbortController();
  const response=await fetch(origin+'/events'+query,{signal:abort.signal});assert(response.ok);
  const done=(async()=>{let pending='';try{for await(const bytes of response.body){pending+=Buffer.from(bytes).toString();let n;while((n=pending.indexOf('\n\n'))!==-1){const event=pending.slice(0,n);pending=pending.slice(n+2);const data=event.split('\n').find(l=>l.startsWith('data: '));if(data)snapshots.push(JSON.parse(data.slice(6)));}}}catch(e){if(e.name!=='AbortError')throw e;}})();
  const item={close:()=>abort.abort(),done};streams.push(item);return item;
}
async function finishTurn(turn,client){
  await sleep(Math.max(0,turn.startAt-Date.now()+15));
  await post('stage-audio',{client,ready:true,turnId:turn.id,event:'started'});
  await sleep(Math.max(0,turn.startAt+turn.duration-Date.now()+20));
  await post('stage-audio',{client,ready:true,turnId:turn.id,event:'ended'});
}
try{
  await cp(source,app,{recursive:true,filter:file=>!['node_modules','.runtime','.git'].includes(file.split(/[\\/]/).at(-1))});
  await symlink(join(source,'node_modules'),join(app,'node_modules'),'dir');
  await mkdir(runtime);
  await writeFile(join(runtime,'model-settings.json'),JSON.stringify({mode:'api',baseUrl:'http://127.0.0.1:'+model.address().port,model:'fixture',apiKey:'fixture-only',verified:true}));
  await writeFile(join(app,'src/voice/voice.mjs'),`
    const wave=()=>{const b=Buffer.alloc(44+24000*2*1.2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);return b;};
    export const voiceEnvReady=()=>true;
    export const wavDuration=()=>1200;
    export function makeGentleVoice(){return {state:{phase:'ready',voice:{candidate:'fixture'}},warm:async()=>{},close(){},async speak(){return {buffer:wave(),duration:1200,voice:{candidate:'fixture'},computeMs:0};}};}
  `);
  await writeFile(join(app,'src/desktop/resources.mjs'),'export const resourceInventory=async()=>({actor:true,voiceInstalled:true,browser:true});');
  await writeFile(join(app,'src/browser/direct-login.mjs'),'export const makeDirectLogin=()=>({});');
  await writeFile(join(app,'src/live/room.mjs'),`
    export const roomURL=x=>new URL(x).href;
    export const findBrowser=()=>'/fixture/browser';
    export function makeRoom(runtime,changed){let state={phase:'local',mode:'web',url:'',received:0};return {get state(){return state;},async connect(url,mode){state={...state,url,mode,phase:'watching'};changed();},async disconnect(){state={...state,phase:'local',url:''};changed();},recheckLogin(){return false;}};}
  `);
  processHandle=spawn(process.execPath,['server.mjs'],{cwd:app,env:{...process.env,FISH_RUNTIME:runtime,FISH_PORT:'0',FISH_DESKTOP:'0',FISH_DESKTOP_SOURCE:'0'},stdio:['ignore','pipe','pipe']});
  processHandle.stdout.on('data',b=>{stdout+=b;origin=stdout.match(/ds-live (http:\/\/127\.0\.0\.1:\d+)/)?.[1]||origin;});
  processHandle.stderr.on('data',b=>stderr+=b);
  await deadline(()=>origin,10000,'server start');
  const original=await api('autonomy');
  if(original.response.status===404){
    await stream('?stage=1');await sleep(1100);assert.equal(calls.length,0);
    console.log('BASELINE: no autonomous-content API; empty message queue produces no model calls.');
  }else if(process.argv[3]==='--desk-story'){
    const idle=await snapshot();
    assert(idle.story.paused);assert.equal(idle.story.task.title,'修好海底点餐机');
    await sleep(1100);
    assert.deepEqual((await snapshot()).story,idle.story,'REST reads alone must not run the story');
    const first=await stream('?stage=1');
    await sleep(1200);const one=await snapshot();assert(!one.story.paused);
    assert(one.story.task.progress>idle.story.task.progress);
    const second=await stream('?stage=1');
    const beforeTwo=await snapshot();await sleep(1200);const afterTwo=await snapshot();
    const workSeconds=(afterTwo.story.task.progress-beforeTwo.story.task.progress)*135;
    assert(workSeconds>0&&workSeconds<2,'Two stage subscriptions share one work clock');
    holdChat=true;
    await post('trial',{id:'desk-chat-a',user:'工位测试观众',text:'今天修什么？'});
    const preparing=await deadline(async()=>{const s=await snapshot();return s.working?.id==='desk-chat-a'&&s;},3000,'held chat');
    assert(preparing.story.paused);
    await sleep(1200);assert.deepEqual((await snapshot()).story,preparing.story,'Thinking freezes both task and patrol');
    assert.equal(calls.length,1,'Visual story must not generate autonomous model calls');
    assert.equal(calls[0].context.stage.story.task.title,'修好海底点餐机');
    assert.equal(Object.hasOwn(calls[0].context.stage.story.task,'monitor'),false,'Model sees public summary, not whole editor data');
    await post('trial-gift',{id:'desk-gift',user:'工位测试赠送者',gift:'小心心',count:1});
    await post('trial',{id:'desk-chat-b',user:'另一观众',text:'别忘了午饭'});
    const waiting=await snapshot();assert.equal(waiting.working.id,'desk-chat-a');assert.equal(waiting.gift.waiting.length,1);
    holdChat=false;held.splice(0).forEach(f=>f());
    const speaking=await deadline(async()=>{const s=await snapshot();return s.turn?.commentId==='desk-chat-a'&&s;},3000,'chat before gift');
    assert(speaking.story.paused);
    const gift=await deadline(async()=>{const s=await snapshot();return s.turn?.kind==='gift'&&s;},5000,'gift after chat');
    assert.equal(gift.turn.commentId,'desk-gift');assert(gift.story.paused);
    const finalChat=await deadline(async()=>{const s=await snapshot();return s.turn?.commentId==='desk-chat-b'&&s;},5000,'chat after gift');
    assert(finalChat.story.paused);
    await deadline(async()=>{const s=await snapshot();return !s.working&&!s.turn;},5000,'reply completion');
    assert.equal(calls.length,2,'Only the two requested chats use the loopback model');
    first.close();second.close();await sleep(100);
    const closed=await snapshot();assert(closed.story.paused);
    await sleep(1200);assert.deepEqual((await snapshot()).story,closed.story,'Closing all stages freezes the story');
    const reopened=await stream('?stage=1');
    await sleep(1100);const resumed=await snapshot();assert(!resumed.story.paused);
    assert(resumed.story.task.progress>=closed.story.task.progress);
    reopened.close();
    console.log('PASS: real service publishes one shared story clock; REST/closed windows pause; thinking, chat and gift keep story frozen; chat→gift→chat order and public context preserved; no extra model calls.');
  }else if(process.argv[3]==='--audio-error'){
    assert(original.response.ok);
    await post('autonomy',{enabled:true,intervalSeconds:10,rehearsal:true});
    const client=randomUUID(),audible=await stream('?stage=1&audible=1&client='+client);
    await post('stage-audio',{client,ready:true});
    audioTimer=setInterval(()=>void post('stage-audio',{client,ready:true}).catch(()=>{}),1000);
    const failedTurn=await deadline(async()=>{const s=await snapshot();return s.turn?.kind==='program'&&s.turn;},15000,'program for decode failure');
    clearInterval(audioTimer);audioTimer=undefined;
    const requestsBefore=calls.length;
    await post('stage-audio',{client,ready:false,turnId:failedTurn.id,event:'error'});
    const failed=await deadline(async()=>{const s=await snapshot();return !s.turn&&!s.working&&s.autonomy.failures===1&&s;},3000,'failed audio accounted with backoff');
    assert.equal(failed.autonomy.completed,0);assert(failed.autonomy.retryAt>Date.now());
    assert(failed.autonomy.retryAt<=Date.now()+31000,'First playback failure should use bounded first retry');
    await post('stage-audio',{client,ready:true});
    audioTimer=setInterval(()=>void post('stage-audio',{client,ready:true}).catch(()=>{}),1000);
    await sleep(Math.max(0,failedTurn.startAt+failedTurn.duration-Date.now()+30));
    await post('stage-audio',{client,ready:true,turnId:failedTurn.id,event:'started'});
    await post('stage-audio',{client,ready:true,turnId:failedTurn.id,event:'ended'});
    // Wait beyond the 10-second idle setting, but within the 30-second backoff.
    await sleep(11100);
    const recovering=await snapshot();
    assert.equal(calls.length,requestsBefore,'Restored readiness must not bypass failure backoff');
    assert.equal(recovering.autonomy.completed,0);assert.equal(recovering.autonomy.failures,1);
    assert.equal(recovering.autonomy.phase,'backoff');assert(!recovering.turn&&!recovering.working);
    audible.close();
    console.log('PASS: audio decode failure clears the program, records one failure and schedules backoff; restored readiness and late ACK do not trigger new model calls or mark it spoken.');
  }else if(process.argv[3]==='--edges'){
    assert(original.response.ok);
    await post('autonomy',{enabled:true,intervalSeconds:10,rehearsal:true});
    const monitor=await stream('?stage=1'),client=randomUUID();
    const audible=await stream('?stage=1&audible=1&client='+client);
    await post('stage-audio',{client,ready:true});
    audioTimer=setInterval(()=>void post('stage-audio',{client,ready:true}).catch(()=>{}),1000);
    const scheduled=await deadline(async()=>{const s=await snapshot();return s.turn?.kind==='program'&&s.turn;},15000,'pre-roll program');
    assert(Date.now()<scheduled.startAt,'The pre-roll cancellation sample missed its window');
    await post('trial',{id:'edge-chat',user:'本机测试观众',text:'午饭吃什么好？'});
    assert.notEqual((await snapshot()).turn?.id,scheduled.id,'New chat must cancel a program before its scheduled sound');
    const chat=await deadline(async()=>{const s=await snapshot();return s.turn?.kind==='chat'&&s.turn;},7000,'chat replaces pre-roll');
    await finishTurn(chat,client);
    await post('stage-audio',{client,ready:true,turnId:scheduled.id,event:'started'});
    await post('stage-audio',{client,ready:true,turnId:scheduled.id,event:'ended'});
    await deadline(async()=>{const s=await snapshot();return s.last?.id===chat.id;},3000,'chat finished');
    assert.equal((await snapshot()).autonomy.completed,0,'Canceled pre-roll and its late ACK must not advance the topic');
    console.log('PASS: incoming chat cancels the 650ms pre-roll; a late ACK cannot mark it spoken.');
    const active=await deadline(async()=>{const s=await snapshot();return s.turn?.kind==='program'&&s.turn;},15000,'program for stage closure');
    await sleep(Math.max(0,active.startAt-Date.now()+20));
    await post('stage-audio',{client,ready:true,turnId:active.id,event:'started'});
    clearInterval(audioTimer);audioTimer=undefined;audible.close();
    await deadline(async()=>{const s=await snapshot();return !s.turn&&!s.working&&s.autonomy.phase==='paused';},3000,'last audible stage closes');
    const late=await api('stage-audio',{client,ready:true,turnId:active.id,event:'ended'});
    assert.equal(late.response.status,409);
    assert.equal((await snapshot()).autonomy.completed,0,'Closed audio client must not complete a topic');
    await sleep(1300);
    assert(!(await snapshot()).turn,'Muted preview must not resurrect closed-stage audio');
    monitor.close();
    console.log('PASS: closing the last audible stage cancels current program; stale completion is rejected and muted preview stays idle.');
  }else{
    assert(original.response.ok);await post('autonomy',{enabled:true,intervalSeconds:10,rehearsal:true});
    const monitor=await stream('?stage=1');
    const client=randomUUID(),audible=await stream('?stage=1&audible=1&client='+client);
    await post('stage-audio',{client,ready:false});
    await sleep(11100);assert.equal(calls.length,0,'Muted preview / locked audio must not start cloud generation');
    console.log('PASS: muted preview and unready audio do not invoke the model.');
    await post('stage-audio',{client,ready:true});
    audioTimer=setInterval(()=>void post('stage-audio',{client,ready:true}).catch(()=>{}),1000);
    const first=await deadline(async()=>{const s=await snapshot();return s.turn?.kind==='program'&&s.turn;},15000,'first autonomous turn');
    assert.equal(first.user,'');assert.equal(first.answer,programAnswers[0]);
    assert.equal(calls[0].program,true);assert(!JSON.stringify(calls[0].context).includes('试播观众'));
    await sleep(Math.max(0,first.startAt-Date.now()+20));
    await post('stage-audio',{client,ready:true,turnId:first.id,event:'started'});
    await post('trial',{id:'chat-a',user:'本机测试观众',text:'午饭吃什么好？'});
    const dup=await post('trial',{id:'chat-a-repeat',user:'另一个测试观众',text:'午饭吃什么好！！！'});assert.equal(dup.accepted,false);
    await post('trial-gift',{id:'gift-a',user:'本机送礼样本',gift:'小心心',count:1});
    assert.equal((await snapshot()).turn?.id,first.id,'Incoming messages must not cut the spoken program');
    await sleep(Math.max(0,first.startAt+first.duration-Date.now()+20));
    await post('stage-audio',{client,ready:true,turnId:first.id,event:'ended'});
    const gift=await deadline(async()=>{const s=await snapshot();return s.turn?.kind==='gift'&&s.turn;},7000,'gift after complete program');
    await finishTurn(gift,client);
    const chat=await deadline(async()=>{const s=await snapshot();return s.turn?.kind==='chat'&&s.turn;},7000,'chat after gift');
    assert.equal(chat.question,'午饭吃什么好？');await finishTurn(chat,client);
    await deadline(async()=>{const s=await snapshot();return s.last?.id===chat.id;},3000,'chat completed');
    assert.equal((await snapshot()).autonomy.completed,1);
    console.log('PASS: real service plays a program turn, then gift, then chat; repeated text is not queued.');

    holdPrograms=true;
    await deadline(()=>held.length,16000,'second program generation held at loopback API');
    const before=snapshots.length;
    await post('trial',{id:'chat-b',user:'本机测试观众',text:'桌上的贝壳怎么用？'});
    held.splice(0).forEach(fn=>fn());
    const urgent=await deadline(async()=>{const s=await snapshot();return s.turn?.kind==='chat'&&s.turn.question==='桌上的贝壳怎么用？'&&s.turn;},7000,'chat preempts unspoken program');
    assert(!snapshots.slice(before).some(s=>s.turn?.answer===programAnswers[1]),'Canceled content leaked to the stage');
    await finishTurn(urgent,client);
    await deadline(async()=>{const s=await snapshot();return s.last?.id===urgent.id;},3000,'urgent reply completed');
    console.log('PASS: new chat cancels an unspoken program; the canceled answer is never broadcast.');

    await deadline(()=>held.length,16000,'third program held for disconnect');
    const disconnectedAt=snapshots.length;
    await post('disconnect',{});held.splice(0).forEach(fn=>fn());
    await sleep(1500);
    const ended=await snapshot();assert.equal(ended.room.phase,'local');assert.equal(ended.autonomy.rehearsal,false);
    assert(!ended.turn&&!ended.working);
    assert(!snapshots.slice(disconnectedAt).some(s=>s.turn?.kind==='program'),'Program survived room reset');
    console.log('PASS: disconnect clears rehearsal and invalidates pending program; no ghost playback.');
    monitor.close();audible.close();
    console.log('MODIFIED: offline HTTP/SSE integration passed; real API, gentle synthesis, speakers and Douyin moderation were not exercised.');
  }
}finally{
  clearInterval(audioTimer);held.splice(0).forEach(fn=>fn());
  for(const s of streams)s.close();await Promise.allSettled(streams.map(s=>s.done));
  if(processHandle&&processHandle.exitCode===null){processHandle.kill('SIGTERM');await Promise.race([new Promise(ok=>processHandle.once('exit',ok)),sleep(3000)]);if(processHandle.exitCode===null)processHandle.kill('SIGKILL');}
  model.closeAllConnections();await new Promise(ok=>model.close(ok));
  await rm(temp,{recursive:true,force:true});
}
