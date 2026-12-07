import http from 'node:http';
import {makeWorkCommentWatch} from './src/douyin/work-comment-watch.mjs';
import {makeAutomationContext} from './src/douyin/automation-context.mjs';
import {makeOfficialCli} from './src/douyin/official-cli.mjs';
import {officialCliHttp} from './src/douyin/official-cli-http.mjs';
import {makeVideoAgent,makeStudioAgent} from './src/video/video-agent.mjs';
import {makeStudioTools} from './src/agent/studio-tools.mjs';
import {makeStudioManagement} from './src/agent/studio-management.mjs';
import {studioAgentHttp} from './src/agent/studio-agent-http.mjs';
import {videoHttp} from './src/video/video-http.mjs';
import { createInterface } from 'node:readline';
import { bundledDesktop,bundledWindows,makeDesktopSetup } from './src/desktop/desktop-setup.mjs';
import { pruneLegacyChat } from './src/desktop/prune-legacy-chat.mjs';
import { fileURLToPath } from 'node:url';
import { join, basename, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { readFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { makeConfiguredBrain,workCommentReply } from './src/model/model-settings.mjs';
import { makeReplyRouter } from './src/model/reply-router.mjs';
import { makeLiveContext } from './src/live/live-context.mjs';
import { makeRoom,roomURL,findBrowser } from './src/live/room.mjs';
import { makeShift } from './src/live/shift.mjs';
import { makeDeskStory } from './src/live/desk-story.mjs';
import { makeGiftQueue,giftDescription } from './src/live/gift-queue.mjs';
import { makeGiftRules } from './src/live/gift-rules.mjs';
import { makeCommentQueue } from './src/live/comment-queue.mjs';
import { makeCommentReplies } from './src/live/comment-replies.mjs';
import { makeAutonomy } from './src/live/autonomy.mjs';
import { resourceInventory } from './src/desktop/resources.mjs';
import {makeDirectLogin} from './src/browser/direct-login.mjs';
import {sharedBrowserFor} from './src/browser/shared-browser.mjs';
import {makeCreatorWeb} from './src/douyin/creator-web.mjs';
import { makeSourceVoiceInstall } from './src/voice/source-voice-install.mjs';
import { makeGentleVoice,voiceEnvReady } from './src/voice/voice.mjs';
const base=fileURLToPath(new URL('./',import.meta.url));
const runtime=resolve(process.env.FISH_RUNTIME||join(base,'.runtime'));await mkdir(runtime,{recursive:true});
const douyinBrowser=sharedBrowserFor(runtime);
const official=makeOfficialCli({runtime,creator:makeCreatorWeb({runtime,session:douyinBrowser})});
const desktop=process.env.FISH_DESKTOP==='1',listenPort=Number(process.env.FISH_PORT||17871);
let port,origin;
const savedRoom=join(runtime,'remembered-room.json');
let roomMaintenance=false;
async function roomPreference(){
  try{const {url}=JSON.parse(await readFile(savedRoom,'utf8'));return {url:url?roomURL(url):''};}
  catch(e){if(e.code&&e.code!=='ENOENT')throw e;return {url:''};}
}
async function saveRoomPreference(input){
  if(typeof input!=='string')throw Error('房间号或地址须为文字，留空可清除');
  const value={url:input.trim()?roomURL(input):''},temp=savedRoom+'.'+randomUUID()+'.tmp';
  try{await writeFile(temp,JSON.stringify(value),{mode:0o600});await rename(temp,savedRoom);}finally{await rm(temp,{force:true});}
  return value;
}
const brain=makeConfiguredBrain(join(runtime,'model-settings.json'));
const sourceEntry=desktop && process.env.FISH_DESKTOP_SOURCE==='1' &&
  process.argv[1] && resolve(process.argv[1])===join(base,'scripts','desktop-dev-service.mjs');
const replies=makeReplyRouter(brain,sourceEntry
  ? (await import('./scripts/dev-trial-reply.mjs')).developmentReply : undefined);
const voice=makeGentleVoice(base,runtime,broadcast,()=>setup.state.phase==='installing');
const setup=makeDesktopSetup({inventory:desktopStatus,voice,changed:broadcast});
const installMode=bundledWindows?'desktop':bundledDesktop?'managed':sourceEntry||!desktop?'source':'manual';
const downloader=['source','managed'].includes(installMode)?makeSourceVoiceInstall(base,runtime,(line,detail)=>setup.signal(line,detail),{bundled:installMode==='managed'}):null;
const shift=makeShift(join(runtime,'desk-shift.json')), stages=new Set();
const deskStory=makeDeskStory(join(runtime,'desk-story.json'));let storySnapshot;
const listeners=new Set(), audio=new Map(), queue=makeCommentQueue(), gifts=makeGiftQueue();
const rules=makeGiftRules(), autonomy=makeAutonomy({file:join(runtime,'autonomy-settings.json')});
const audioClients=new Map(),recentSpoken=[];
let programController=null,programPlayback=null,voiceWasReady=false,voiceRecovering=false,voiceRetryAt=0,voiceRetries=0;
let active=null,last=null,working=null,busy=false,problem='',epoch=0,context;
let shuttingDown=false,commentReplies;
const replyRoom=()=>({room:room.state.url,roomSession:room.sessionToken?.()||'',connected:['waiting','watching'].includes(room.state.phase)});
const counts={answered:0,failed:0,giftAnswered:0,giftFailed:0,programAnswered:0,programFailed:0};
function audibleStage(){return [...audioClients.values()].some(c=>c.ready&&Date.now()-c.at<15000);}
function programSourceReady(){
  return room.state.phase==='local'?autonomy.settings().rehearsal:['watching','waiting'].includes(room.state.phase);
}
function programGate(){
  if(shuttingDown||!autonomy.settings().enabled)return '已关闭';
  if(!programSourceReady())return room.state.phase==='local'?'本机试播未开启':'等待直播间连接';
  if(!audibleStage())return '等待有声舞台开启播音';
  if(!brain.state.configured)return '请先配置云端回复模型';
  if(voiceRecovering)return '正在恢复声线';
  if(voice.state.phase!=='ready')return voiceRetryAt>Date.now()?'等待声线重试':'等待温柔声线就绪';
  return '';
}
function autonomyState(){
  const a=autonomy.state,reason=programGate();
  const preparing=working?.kind==='program',playing=active?.kind==='program';
  const phase=playing?'playing':preparing?'preparing':reason?'paused':a.retryAt>Date.now()?'backoff':busy?'replying':'waiting';
  const label={playing:'正在聊一聊',preparing:'正在准备话题',paused:reason,backoff:'稍后自动重试',replying:'优先回复观众',waiting:'等待下一段'}[phase];
  return {...a,phase,label,detail:phase==='backoff'?'本段未播出，稍后重试。':reason||''};
}
function cancelUnplayedProgram(force=false){
  if(!programController)return;
  // Once speech has started, real arrivals wait for its natural end. Room
  // reset or loss of the last audible stage can still discard that stage turn.
  if(!force&&active?.kind==='program'&&Date.now()>=active.startAt)return;
  programController.abort();
  if(active?.kind==='program'){audio.delete(active.id);active=null;programPlayback=null;broadcast();}
}
function rememberSpeech(answer){recentSpoken.push(answer);if(recentSpoken.length>24)recentSpoken.shift();}
async function recoverVoice(){
  if(voice.state.phase==='ready'){voiceWasReady=true;voiceRetries=0;voiceRetryAt=0;return;}
  if(!voiceWasReady||voiceRecovering||voice.state.phase!=='error'||Date.now()<voiceRetryAt||busy||
    !autonomy.settings().enabled||!programSourceReady()||!audibleStage()||shuttingDown)return;
  voiceRecovering=true;broadcast();
  try{await voice.warm();voiceRetries=0;voiceRetryAt=0;}
  catch{voiceRetryAt=Date.now()+Math.min(300000,30000*2**Math.min(voiceRetries++,4));}
  finally{voiceRecovering=false;broadcast();}
}

function shiftState(){
  const running=stages.size>0 && !working && !active;
  const desk=shift.update(running);
  storySnapshot=deskStory.update({running,shift:desk});
  return desk;
}
function storyFacts(){
  const {task,patrol}=storySnapshot;
  return {task:{title:task.title,phase:task.phase,stepTitle:task.stepTitle,completed:task.completed,total:task.total},
    patrol:{phase:patrol.phase,outcome:patrol.outcome,title:patrol.title,detail:patrol.detail}};
}
function state(){
  const waiting=queue.waiting(),desk=shiftState();
  const slot=working?.kind==='gift'?working:active?.kind==='gift'?active:null;
  const currentGift=slot?{id:slot.commentId??slot.id,user:slot.user,gift:slot.gift,count:slot.count,
    line:slot.line,action:slot.action,phase:working||Date.now()<active.startAt?'preparing':'playing'}:null;
  const guide=rules.list().map(({gift,action})=>({gift,action}));
  return {setup:setup.state,shift:desk,story:storySnapshot,gift:{waiting:gifts.waiting(),active:currentGift,guide},room:room.state,brain:replies.state(room.state.phase),voice:voice.state,
    autonomy:autonomyState(),commentReplies:commentReplies?.state??{enabled:false,phase:'disabled',pending:0,sent:0,failed:0,detail:''},counts:{...counts,accepted:queue.accepted,skipped:queue.skipped,repeated:queue.repeated},pending:waiting.length,waiting,working,turn:active,last,problem};
}
function broadcast(){if(!listeners.size)return;const evt='data: '+JSON.stringify(state())+'\n\n';for(const r of listeners)r.write(evt);}
// Room and creator lease separate pages in one app-owned Douyin browser.
const room=makeRoom(runtime,()=>{
  if(['error','closed'].includes(room.state.phase))gifts.clear();
  commentReplies?.syncRoom();
  if(!programSourceReady())cancelUnplayedProgram(true);
  broadcast();
},enqueue,receiveGift,{
  launch:options=>douyinBrowser.acquire('room',options),
  backgroundLogin:makeDirectLogin(runtime,{profileFor:()=>douyinBrowser.profile,launch:(_profile,options)=>douyinBrowser.acquire('room',options)})
});
async function agentModel(){
  const config=JSON.parse(await readFile(join(runtime,'model-settings.json'),'utf8').catch(()=>'{"model":""}'));
  return {model:config.model,baseUrl:config.baseUrl,apiKey:config.apiKey,reasoningEffort:config.reasoningEffort??'default',reasoningCaps:config.reasoningCaps};
}
const automationContext=makeAutomationContext(join(runtime,'automation-reply-settings.json'));
const workWatch=makeWorkCommentWatch({runtime,cli:official,configured:()=>brain.state.configured,generate:async(input,signal)=>workCommentReply(await agentModel(),input,signal,automationContext.settings().systemPrompt)});
const officialHttp=officialCliHttp(official,workWatch,automationContext);
const agentVoice=async(text,signal)=>{
  if(room.state.phase!=='local'||stages.size||busy||active||working||queue.waiting().length||gifts.waiting().length||voice.state.phase!=='ready')throw Error('请先关闭舞台、断开直播监控，并等待温柔声线空闲后配音。');
  if(signal.aborted)throw Error('任务已取消。');return voice.speak(text);
};
const video=makeVideoAgent({runtime,model:agentModel,otherRunning:()=>studioAgent.running(),voice:agentVoice}),videoRoutes=videoHttp(video);
class TrialConflict extends Error {}
function configureAutonomy(data){
  if(data.rehearsal===true&&room.state.phase!=='local')throw new TrialConflict('连接直播间后不可开启本机试播');
  autonomy.configure(data);if(programGate())cancelUnplayedProgram();broadcast();return autonomyState();
}
function submitTrial(data){
  if(room.state.phase!=='local')throw new TrialConflict('接入直播间后将停用试播弹幕');
  if(replies.state('local').phase==='unconfigured')throw new TrialConflict('请先在「回复模型」中配置云端 API。');
  return enqueue({...data,source:'trial',room:'local'});
}
const controls=makeStudioTools({
  snapshot:()=>({room:room.state.phase,monitorMode:room.state.mode||null,stageClients:stages.size,audibleStage:!!audibleStage(),
    pending:queue.waiting().length,pendingGifts:gifts.waiting().length,speaking:!!active,working:!!working,
    voice:voice.state.phase,replyModel:replies.state(room.state.phase).phase}),
  resources:async()=>{const [i,dsh]=await Promise.all([desktopStatus(),video.resource.inspect()]);return {actor:i.actor,voiceInstalled:i.voiceInstalled,
    browser:i.browser,voiceFiles:{present:i.voicePack?.present,total:i.voicePack?.total},dsh:dsh.phase};},
  autonomy:()=>autonomy.settings(),configure:configureAutonomy,trial:submitTrial,video
});
const studioManagement=makeStudioManagement({runtime,controls,resource:video.resource,model:agentModel,isRunning:()=>studioAgent.running()});
const studioAgent=makeStudioAgent({runtime,management:studioManagement,model:agentModel,resource:video.resource,voice:agentVoice,controls}),agentRoutes=studioAgentHttp(studioAgent,studioManagement);
commentReplies=makeCommentReplies({send:(q,text,options)=>room.sendReply(q,text,options),current:replyRoom,changed:broadcast});
const clean=(s,n)=>[...String(s??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim()].slice(0,n).join('');
function enqueue(raw){
  const text=clean(raw.text,140),user=clean(raw.user,32)||'小听众',id=clean(raw.id,120)||randomUUID();
  if(!text)throw Error('弹幕不能为空');
  if(shuttingDown)return {accepted:false,reason:'closed',id};
  const contextId=context.incoming({type:'chat',id,username:user,content:text});
  if(contextId===null||!queue.add({source:raw.source,room:raw.room,userId:raw.userId,secUid:raw.secUid,webcastUid:raw.webcastUid,roomSession:raw.roomSession,platformRoomId:raw.platformRoomId,id,user,text,contextId}))return {accepted:false,reason:'duplicate',id};
  cancelUnplayedProgram();
  // An idle worker claims the head synchronously before publishing the first snapshot.
  if(busy)broadcast();else void run();
  return {accepted:true,id};
}
function receiveGift(raw){
  const gift=clean(raw.gift,48),user=clean(raw.user,32)||'观众',id=clean(raw.id,120)||randomUUID(),count=raw.count??1;
  if(!gift||!Number.isSafeInteger(count)||count<1)throw Error('需要礼物名和有效数量');
  if(shuttingDown)return {accepted:false,reason:'closed',id};
  const text=giftDescription(gift,count);
  const contextId=context.incoming({type:'gift',id,username:user,content:text,gift,count});
  if(contextId===null)return {accepted:false,reason:'duplicate',id};
  const receipt=gifts.add({source:raw.source,room:raw.room,userId:raw.userId,secUid:raw.secUid,webcastUid:raw.webcastUid,roomSession:raw.roomSession,platformRoomId:raw.platformRoomId,id,user,gift,count,contextId},rules.match(gift));
  if(receipt.accepted){cancelUnplayedProgram();if(busy)broadcast();else void run();}
  return receipt;
}
function reset(){
  epoch++;commentReplies.reset();cancelUnplayedProgram();autonomy.reset();recentSpoken.length=0;programPlayback=null;
  gifts.clear();queue.clear();audio.clear();active=null;last=null;working=null;problem='';context.reset();brain.resetSession();broadcast();
}
async function run(program){
  if(busy)return;busy=true;
  try {
    // An active utterance finishes before the next gift, chat or host segment.
    for(let q;(q=gifts.take()||queue.take()||program);){
      if(q===program)program=null;
      const gen=epoch,isProgram=q.kind==='program',isGift=q.kind==='gift';
      const textTicket=commentReplies.claim(q);
      const meta=isGift?{kind:'gift',gift:q.gift,count:q.count,action:q.action,line:q.line}:
        isProgram?{kind:'program',topic:q.text}:{kind:'chat'};
      const controller=isProgram?new AbortController():null;
      if(controller)programController=controller;
      const stale=()=>gen!==epoch||(isProgram&&(controller.signal.aborted||!!programGate()));
      // Capture the desk before the speaking/thinking animation pauses its clock.
      // Only public stage facts enter the prompt, never the whole application state.
      const {mode,focusSeconds,breakCount,paused}=shiftState();
      const stage={mode,focusSeconds,breakCount,paused,story:storyFacts()};
      working={id:q.id,user:q.user,text:q.text,...meta};problem='';broadcast();
      try {
        const input={...(isProgram?context.forProgram(q,recentSpoken):context.forReply(q.contextId)),stage};
        const answer=isGift?q.line:await replies.answer(q,room.state.phase,input,{signal:controller?.signal});
        if(stale())continue;
        if(isProgram&&!autonomy.acceptAnswer(answer))throw Error('本段与最近内容重复，稍后换一个角度。');
        commentReplies.answerReady(textTicket,answer);
        const {buffer,duration,voice:voiceInfo,computeMs}=isGift?await rules.audioFor(q.gift):await voice.speak(answer);
        if(stale())continue;
        const key=randomUUID();audio.set(key,buffer);while(audio.size>6)audio.delete(audio.keys().next().value);
        const turn={...meta,id:key,source:q.source,commentId:q.id,user:q.user,question:q.text,answer,audio:'/audio/'+key+'.wav',startAt:Date.now()+650,duration,voice:voiceInfo,computeMs};
        if(isProgram)programPlayback={id:key,started:new Set(),ended:new Set(),errors:new Set()};
        working=null;active=turn;broadcast();
        while(epoch===gen && !controller?.signal.aborted && Date.now()<turn.startAt+duration+160) await sleep(Math.max(1,Math.min(300,turn.startAt+duration+160-Date.now())));
        if(controller?.signal.aborted)continue;
        if(isProgram){
          // The clock is not proof of sound. Only an audible stage's actual
          // playback completion advances host content or writes its transcript.
          while(gen===epoch&&!controller.signal.aborted&&programPlayback?.id===key&&!programPlayback.ended.size&&Date.now()<turn.startAt+duration+2000)
            await sleep(100);
          if(controller.signal.aborted)continue;
          if(gen===epoch&&!programPlayback?.ended.size)throw Error('舞台未确认本段播音完成，将稍后重试。');
        }
        if(gen===epoch){
          last=turn;active=null;counts[isGift?'giftAnswered':isProgram?'programAnswered':'answered']++;
          if(isProgram)autonomy.finish(q,{answer});else autonomy.spoken(answer);
          rememberSpeech(answer);
          try{if(isProgram)context.programSpoken(q,answer);else context.spoken(q.contextId,answer);}
          catch{problem='这句已播完，但未写入本场上下文。';console.warn(problem);}
          broadcast();await sleep(320);
        }
      }catch(e){
        if(gen===epoch&&!controller?.signal.aborted){
          problem=String(e.message).split('\n')[0];counts[isGift?'giftFailed':isProgram?'programFailed':'failed']++;
          if(isProgram)autonomy.finish(q,{failed:true});
          console.error((isProgram?'自主内容：':'来信处理：')+problem);
        }
      }finally{
        if(isProgram){
          if(gen===epoch&&controller.playbackError){
            problem=controller.playbackError;counts.programFailed++;autonomy.finish(q,{failed:true});
          }else autonomy.finish(q,{cancelled:true});
          if(programController===controller)programController=null;
        }
        if(gen===epoch){working=null;if(isProgram){active=null;programPlayback=null;}}
        broadcast();
      }
    }
  }finally{busy=false;broadcast();}
}
const skinManifest=JSON.parse(await readFile(join(base,'scripts/skin-sources.json'),'utf8'));
const staticAssets=new Map(Object.keys(skinManifest).map(p=>{const name=p.replace('live2d_viewer/forms/small/','');return ['/skin/'+name,join(runtime,'skin',name)];}));
staticAssets.set('/assets/feiyu-mark.png',join(base,'public','assets','feiyu-mark.png'));
staticAssets.set('/vendor/cubism.js',join(runtime,'skin/live2dcubismcore.min.js'));
for(const [url,local] of Object.entries({'/vendor/pixi.js':'node_modules/pixi.js/dist/browser/pixi.min.js','/vendor/avatar.js':'node_modules/pixi-live2d-display/dist/cubism4.min.js','/assets/studio.webp':'public/assets/studio.webp'}))staticAssets.set(url,join(base,local));
// The stage uses baked RGBA poses; retain the optional source clip URLs for compatibility.
const poseFiles=['seat.png','joy.png'].map(n=>join(base,'public','assets','work-whale',n));
for(const file of poseFiles)staticAssets.set('/assets/work-whale/'+basename(file),file);
const actorFiles=['work','look','laugh'].map(n=>n+'.webm');
const actorURLs=new Map(actorFiles.map(file=>['/work-whale/'+file,file]));
function actorDir(){
  return [join(runtime,'work-whale'),process.env.FISH_ACTOR_DIR].find(dir=>dir&&actorFiles.every(n=>existsSync(join(dir,n))));
}
const weightFiles=Object.entries(JSON.parse(await readFile(join(base,'scripts/gentle-sources.json'),'utf8')));
async function desktopStatus(){
  return resourceInventory({base,runtime,weights:weightFiles,actorFiles:poseFiles,browserPath:findBrowser(),
    desktop,bundled:bundledDesktop,installMode,installing:setup.state.phase==='installing'});
}
const fileType=p=>p.endsWith('.svg')?'image/svg+xml':p.endsWith('.webm')?'video/webm':p.endsWith('.js')?'text/javascript':p.endsWith('.json')?'application/json':p.endsWith('.png')?'image/png':p.endsWith('.webp')?'image/webp':'application/octet-stream';
const files={
  '/work-whale.js':['work-whale.js','text/javascript'],'/avatar.js':['avatar.js','text/javascript'],
  '/':['stage.html','text/html'],'/stage':['stage.html','text/html'],'/studio':['studio.html','text/html'],
  '/stage.js':['stage.js','text/javascript'],'/art.js':['art.js','text/javascript'],
  '/settings/bundle/app.js':['settings/bundle/app.js','text/javascript'],
  '/settings/bundle/app.css':['settings/bundle/app.css','text/css'],
};
files['/settings']=files['/studio'];
async function body(req,limit){let size=0,parts=[];for await(const c of req){size+=c.length;if(size>limit)throw Error('输入过长');parts.push(c);}return JSON.parse(Buffer.concat(parts).toString()||'{}');}
const server=http.createServer(async(req,res)=>{
  const json=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(v));};
  if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host))return json({error:'本机地址无效'},403);
  try {
    const path=new URL(req.url,origin).pathname;
    if(await officialHttp(req,res,path))return;
    if(await videoRoutes(req,res,path))return;
    if(await agentRoutes(req,res,path))return;
    if(req.method==='GET' && path==='/events'){
      const isStage=new URL(req.url,origin).searchParams.get('stage')==='1';
      if(isStage)stages.add(res);
      const params=new URL(req.url,origin).searchParams,client=params.get('client');
      const audible=isStage&&params.get('audible')==='1'&&/^[a-f0-9-]{36}$/i.test(client||'');
      const audioClient=audible?{res,ready:false,at:0}:null;
      if(audioClient)audioClients.set(client,audioClient);
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});res.write('retry: 1200\ndata: '+JSON.stringify(state())+'\n\n');
      listeners.add(res);const ping=setInterval(()=>res.write(': keepalive\n\n'),15000);
      res.on('close',()=>{
        clearInterval(ping);listeners.delete(res);
        if(audioClients.get(client)===audioClient){audioClients.delete(client);if(!audibleStage())cancelUnplayedProgram(true);}
        if(stages.delete(res)&&!stages.size){ shiftState();shift.save();broadcast(); }
      });return;
    }
    if(req.method==='GET' && path==='/api/autonomy')return json(autonomyState());
    if(req.method==='GET' && path==='/api/comment-replies')return json(commentReplies.state);
    if(req.method==='GET' && path==='/api/model-settings')return json(brain.settings());
    if(path==='/api/gift-rules'){
      if(req.method==='GET')return json({rules:rules.list()});
      res.setHeader('Allow','GET');return json({error:'礼物台词已固定'},405);
    }
    if(req.method==='GET' && path==='/api/state')return json(state());
    if(req.method==='GET' && path==='/api/desktop-status')return json(await desktopStatus());
    if(desktop && req.method==='GET' && path==='/api/desktop-room')return json(await roomPreference());
    if(req.method==='GET' && path.startsWith('/audio/')){
      const b=audio.get(basename(path,'.wav'));
      if(!b)return json({error:'这段音频已过期'},404);
      res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':b.length,'Cache-Control':'private, max-age=60'});res.end(b);return;
    }
    if(req.method==='GET' && (staticAssets.has(decodeURIComponent(path))||actorURLs.has(path))){
      const actor=actorURLs.get(path),dir=actor&&actorDir();
      if(actor&&!dir)return json({error:'请先准备工位角色素材'},404);
      const target=actor?join(dir,actor):staticAssets.get(decodeURIComponent(path));const b=await readFile(target);res.writeHead(200,{'Content-Type':fileType(target),'X-Content-Type-Options':'nosniff','Cache-Control':'private, max-age=60'});res.end(b);return;
    }
    if(req.method==='GET'&&Object.hasOwn(files,path)){
      const [name,mime]=files[path];const b=await readFile(join(base,'public',name));res.writeHead(200,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(b);return;
    }
    if(req.method==='POST'){
      if((req.headers.origin && req.headers.origin!=='http://'+req.headers.host)||req.headers['sec-fetch-site']==='cross-site'||!/^application\/json\b/.test(req.headers['content-type']||''))return json({error:'只接受本机控制台'},403);
      // Keep malformed input (including any partial key) out of parser error messages.
      const data=await body(req,8192).catch(()=>{throw Error('输入格式不正确或内容过长');});
      if(path==='/api/stage-audio'){
        const client=audioClients.get(data.client);
        if(!client||typeof data.ready!=='boolean')return json({error:'有声舞台未连接'},409);
        client.ready=data.ready;client.at=Date.now();
        if(data.event==='error'&&active?.kind==='program'&&active.id===data.turnId&&!audibleStage()&&programController)
          programController.playbackError='舞台读取播音失败，将自动恢复后重试。';
        if(!audibleStage())cancelUnplayedProgram(true);
        const play=programPlayback;
        if(play&&active?.id===data.turnId&&play.id===data.turnId){
          if(data.event==='started'&&data.ready)play.started.add(data.client);
          if(data.event==='ended'&&data.ready&&play.started.has(data.client)&&Date.now()>=active.startAt+active.duration-100)play.ended.add(data.client);
          if(data.event==='error')play.errors.add(data.client);
        }
        return json({ok:true});
      }
      if(path==='/api/comment-replies')return json(commentReplies.configure(data));
      if(path==='/api/autonomy')return json(configureAutonomy(data));
      if(path==='/api/model-settings'){
        const previous=brain.state.error,settings=brain.save(data);
        if(previous && problem===previous)problem='';
        broadcast();return json(settings);
      }
      if(path==='/api/model-settings/reasoning')return json(await brain.discover(data));
      if(path==='/api/model-settings/models')return json(await brain.list(data));
      if(path==='/api/model-settings/test'){try{return json(await brain.test(data));}finally{broadcast();}}
      if(desktop && path==='/api/desktop-room')return json(await saveRoomPreference(data.url));
      if(path==='/api/resources/check-device'){await voice.refreshCompute();return json(voice.state.compute);}
      if(path==='/api/resources/voice-device'){
        if(data?.device!=='cpu'&&data?.device!=='gpu')return json({error:'请选择 CPU 或 GPU。'},400);
        return json(await voice.setDevice(data.device));
      }
      if(path==='/api/resources/nvidia'){
        return json(await voice.downloadCUDA(),202);
      }
      if(path==='/api/resources/nvidia/cancel')return json(await voice.cancelCUDA());
      if(path==='/api/resources/install-voice'){
        if(voiceEnvReady(base,runtime)&&['downloading','installing','verifying'].includes(voice.state.compute?.cuda.phase))return json({error:'请等 NVIDIA 组件任务完成，或先取消任务。'},409);
        if(!downloader)return json({error:'请使用桌面资源中心下载声库。'},409);
        if(['installing','loading'].includes(setup.state.phase)||!downloader.start())return json({error:'声库已有任务正在进行。'},409);
        return json({installing:true},202);
      }
      if(path==='/api/resources/install-voice/cancel'){
        if(!downloader)return json({error:'请从桌面窗口取消下载。'},409);
        await downloader.stop(true);return json({cancelled:true});
      }
      if(path==='/api/desktop-resources/retry-load'){
        if(!setup.retryLoad((await desktopStatus()).voiceInstalled))return json({error:'当前没有需要重新加载的模型。'},409);
        return json({loading:true},202);
      }
      if(path==='/api/trial-gift'){
        if(room.state.phase!=='local')return json({error:'接入直播间后停用模拟礼物'},409);
        return json(receiveGift({...data,source:'trial',room:'local'}),202);
      }
      if(path==='/api/trial')return json(submitTrial(data),202);
      if(path==='/api/connect'){
        const u=roomURL(data.url), next=data.mode??'web';
        if(!['web','background'].includes(next)||'checkOnly' in data)return json({error:'请选择「网页监控」或「后台监控」连接直播间。'},400);
        const current=room.state;
        const resume=current.phase==='login_ready' && next==='background' && current.mode===next && current.url===u;
        if(roomMaintenance||(!resume&&!['local','closed','error'].includes(current.phase)))return json({error:'请先断开当前房间'},409);
        if(!resume)reset();
        void room.connect(u,next).catch(()=>{});return json({opening:u,mode:next},202);
      }
      if(path==='/api/background-login/check'){
        if(roomMaintenance||!room.recheckLogin(roomURL(data.url)))return json({error:'没有等待重新检查的后台登录窗口。'},409);
        return json({checking:true},202);
      }
      if(path==='/api/disconnect'){
        if(roomMaintenance)return json({error:'正在关闭连接，请稍候。'},409);
        roomMaintenance=true;
        try{reset();await room.disconnect();return json({local:true});}finally{roomMaintenance=false;}
      }
    }
    json({error:'没有这个页面'},404);
  }catch(e){json({error:String(e.message).split('\n')[0]},e instanceof TrialConflict?409:400);}
});
server.listen(listenPort,'127.0.0.1',()=>{
  context=makeLiveContext(runtime);
  port=server.address().port;origin='http://127.0.0.1:'+port;
  if(desktop)console.log('FISH_READY '+origin);
  if(bundledWindows)void pruneLegacyChat(runtime).catch(()=>console.warn('旧文字模型清理未完成，已保留原文件。'));
  console.log('ds-live '+origin+'   控制台 '+origin+'/studio');
  void setup.startup();
});
// Only a stage subscription starts the shared clock; REST reads or a control-only client do not.
const heartbeat=setInterval(()=>{
  const expired=queue.expire();
  void recoverVoice();
  const available=!programGate();
  if(!available)cancelUnplayedProgram(!audibleStage()||!programSourceReady());
  const job=autonomy.take({available,busy:busy||queue.waiting().length>0||gifts.waiting().length>0});
  if(job)void run(job);
  if(stages.size||expired)broadcast();
},1000);heartbeat.unref();
process.once('exit',()=>context?.close());
async function shutdown(){
  if(shuttingDown)return;shuttingDown=true;epoch++;commentReplies.close();cancelUnplayedProgram();autonomy.reset();audioClients.clear();gifts.clear();queue.clear();clearInterval(heartbeat);context?.close();await downloader?.stop().catch(()=>{});
  await workWatch.close();await studioManagement.close();await studioAgent.close();await video.close();stages.clear();shiftState();shift.save();deskStory.save();voice.close();await official.close();await room.disconnect().catch(()=>{});await douyinBrowser.close();process.exit(0);
}
process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
if(desktop){
  const commands=createInterface({input:process.stdin,crlfDelay:Infinity});
  commands.on('line',line=>setup.signal(line));
  commands.once('close',shutdown); // loss of the parent still ends the service
}
