import {createArt,giftActionLabels} from './art.js';
const canvas=document.querySelector('#scene'), draw=createArt(canvas,document.querySelector('#hostIdentity').textContent), button=document.querySelector('#unlock');
const stageArgs=new URLSearchParams(location.search), monitor=stageArgs.has('monitor');
const stageClient=monitor?'':crypto.randomUUID();
let stageConnected=false;
function reportAudioReady(event={}){
  if(monitor||!stageConnected)return;
  void fetch('/api/stage-audio',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({client:stageClient,ready:ac.state==='running'&&!canvas.dataset.audioError,...event})}).catch(()=>{});
}
const ac=new AudioContext(), analyser=ac.createAnalyser(), master=ac.createGain();
analyser.fftSize=512;master.gain.value=monitor?0:1;analyser.connect(master);master.connect(ac.destination);
let tap; export function programAudio(){ if(!tap){tap=ac.createMediaStreamDestination();analyser.connect(tap);}return tap.stream.getAudioTracks()[0].clone();}
const samples=new Uint8Array(analyser.fftSize);
let state={room:{phase:'local'}}, token=null, src=null, pcm=null, playingID=null, envelope=0, lastFrame=-Infinity, lastAria='';
let cues=[],audioZero=0,announced=null;
let audioRecoveryTimer=null,audioErrorVersion=0;
function clearAudioError(){
  clearTimeout(audioRecoveryTimer);audioRecoveryTimer=null;audioErrorVersion++;
  canvas.dataset.audioError='';
}
function audioFailed(turn,error){
  clearAudioError();const version=audioErrorVersion;
  canvas.dataset.audioError=String(error.message||error);reportAudioReady({turnId:turn.id,event:'error'});
  // Release the gate for the next segment, never replay this failed/expired turn.
  audioRecoveryTimer=setTimeout(()=>{
    if(version!==audioErrorVersion)return;
    audioRecoveryTimer=null;canvas.dataset.audioError='';afford();reportAudioReady();
  },10000);
}
// Build the caption clock once from the already decoded, complete WAV. Its
// silent lead-in and pauses do not spend characters. This is not streaming TTS.
const graphemes=new Intl.Segmenter('zh',{granularity:'grapheme'});
function captionTrack(text,buffer){
  const chars=Array.from(graphemes.segment(text),x=>x.segment),samples=buffer.getChannelData(0);
  const step=Math.max(1,Math.round(buffer.sampleRate*.018)),power=[];
  let peak=0;
  for(let i=0;i<samples.length;i+=step){let e=0,n=0;for(let j=i;j<Math.min(samples.length,i+step);j+=4){e+=samples[j]**2;n++;}const rms=Math.sqrt(e/Math.max(1,n));power.push(rms);peak=Math.max(peak,rms);}
  const gate=Math.max(.0025,peak*.038), mass=[0];
  for(const p of power){const v=p<gate?0:.58+.42*Math.min(1,p/(gate*5));mass.push(mass.at(-1)+v);}
  const units=chars.map(ch=>/^[\s\p{P}]+$/u.test(ch)?.17:/^[A-Za-z0-9]$/.test(ch)?.55:1);
  const total=units.reduce((a,b)=>a+b,0)||1,cues=[];let used=0,frame=0,prefix='';
  for(let i=0;i<chars.length;i++){
    const target=used/total*mass.at(-1);
    while(frame+1<power.length&&mass[frame+1]<=target)frame++;
    const frac=mass[frame+1]>mass[frame]?(target-mass[frame])/(mass[frame+1]-mass[frame]):0;
    const at=mass.at(-1)>0?(frame+frac)*step/buffer.sampleRate:buffer.duration*used/total;
    prefix+=chars[i];cues.push({at:Math.max(0,at-.035),text:prefix});used+=units[i];
  }
  return cues;
}
function captionAt(cues,seconds){
  let lo=0,hi=cues.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(cues[mid].at<=seconds)lo=mid+1;else hi=mid;}
  return lo?cues[lo-1].text:'';
}
function afford(){button.hidden=monitor||ac.state==='running';}
button.onclick=async()=>{await ac.resume();afford();if(state.turn)start(state.turn);};
ac.onstatechange=()=>{afford();reportAudioReady();if(ac.state==='running'&&state.turn)start(state.turn);};
if(!monitor){ac.resume().catch(()=>{});setTimeout(afford,350);}
function releaseVoice(node){
  clearTimeout(node.startTimer);
  node.source.onended=null;node.source.disconnect();node.level.disconnect();
}
function stop(){
  if(src){
    const node=src;src=null;clearTimeout(node.startTimer);const now=ac.currentTime,g=node.level.gain;
    // Reset / reconnect can arrive in the middle of a non-zero sample.
    // Leave the nodes connected until the short release actually plays.
    if(ac.state==='running'){
      g.cancelAndHoldAtTime(now);g.linearRampToValueAtTime(0,now+.007);
      node.source.onended=()=>releaseVoice(node);try{node.source.stop(now+.008);}catch{releaseVoice(node);}
    }else{try{node.source.stop();}catch{}releaseVoice(node);}
  }
  playingID=null;canvas.dataset.playing='';
}
function start(turn){
  if(!turn||!pcm||turn.id!==token||playingID===turn.id||ac.state!=='running')return;
  const when=(turn.startAt-Date.now())/1000,offset=Math.max(0,-when);if(offset>=pcm.duration)return;
  stop();const source=ac.createBufferSource(),level=ac.createGain(),node={source,level};
  source.buffer=pcm;source.connect(level);level.connect(analyser);src=node;playingID=turn.id;
  const at=ac.currentTime+Math.max(0,when),end=at+pcm.duration-offset,edge=Math.min(.007,(end-at)/3);
  level.gain.setValueAtTime(0,at);level.gain.linearRampToValueAtTime(1,at+edge);
  level.gain.setValueAtTime(1,end-edge);level.gain.linearRampToValueAtTime(0,end);
  function reportStarted(){
    clearTimeout(node.startTimer);
    if(src!==node||node.started)return;
    const remaining=at-ac.currentTime;
    if(ac.state!=='running'||remaining>0){
      node.startTimer=setTimeout(reportStarted,ac.state==='running'?Math.max(1,Math.ceil(remaining*1000)):100);return;
    }
    node.started=true;reportAudioReady({turnId:turn.id,event:'started'});
  }
  source.onended=()=>{if(src===node){reportStarted();playingID=null;src=null;canvas.dataset.playing='';reportAudioReady({turnId:turn.id,event:'ended'});}releaseVoice(node);};
  audioZero=at-offset;source.start(at,offset);reportStarted();
}
const waitNode=document.querySelector('#waitingList'), statusNode=document.querySelector('#currentStatus');
const guideNode=document.querySelector('#giftGuide');
let giftGuide=[],guideKey='[]';
function syncGiftGuide(items){
  const key=JSON.stringify(items);
  if(guideKey===key)return;
  guideKey=key;giftGuide=items;
  const summary=items.length?'礼物玩法：'+items.map(({gift,action})=>`送「${gift}」，大肥鱼会${giftActionLabels[action]}`).join('；')+'。':'';
  if(guideNode.textContent!==summary)guideNode.textContent=summary;
}
let waiting=[],waitingKey='[]';
function syncWaiting(items){
  const key=JSON.stringify(items);
  if(key===waitingKey)return;
  waitingKey=key;waiting=items;
  waitNode.replaceChildren(...items.map(({user,text},i)=>{
    const row=document.createElement('li');row.textContent='【排队中'+(i+1)+'】 @'+user+'：'+text;return row;
  }));
}
async function receive(s){
  state=s;syncWaiting([...(s.gift?.waiting||[]),...(s.waiting||[])]);
  syncGiftGuide(s.gift?.guide||[]);
  const task=s.story?.task,patrol=s.story?.patrol;
  const storySummary=document.querySelector('#storySummary');
  if(storySummary){
    const summary=task?'今日任务：'+task.title+'，'+task.stepTitle+'；完成 '+task.completed+' / '+task.total+' 项。'+
      (patrol?.phase&&patrol.phase!=='idle'?patrol.title+'，'+patrol.detail+'。':'')+(s.story.paused?'剧情暂停，先回应观众。':''):'';
    if(storySummary.textContent!==summary)storySummary.textContent=summary;
  }
  if(s.shift){
    const sh=s.shift;
    canvas.dataset.shift=sh.mode;canvas.dataset.remainingSeconds=sh.remainingSeconds;canvas.dataset.focusSeconds=sh.focusSeconds;
    canvas.dataset.breakCount=sh.breakCount;canvas.dataset.earned=sh.earned;
    document.querySelector('#workSummary').textContent=(sh.mode==='break'?'摸鱼':'专注')+'，累计专注 '+sh.focusSeconds+' 秒，摸鱼 '+sh.breakCount+' 次，今日工资 '+sh.earned+' / '+sh.goal+' 鱼币。';
  }
  const turn=s.turn;
  if(!turn){if(token){stop();token=null;pcm=null;cues=[];}return;}
  if(token===turn.id){start(turn);return;}
  stop();token=turn.id;pcm=null;cues=[];clearAudioError();
  try{const r=await fetch(turn.audio);if(!r.ok)throw Error('音频已过期');const buffer=await ac.decodeAudioData(await r.arrayBuffer());
    if(token!==turn.id)return;pcm=buffer;cues=captionTrack(turn.answer,buffer);start(turn);
  }catch(e){if(token===turn.id)audioFailed(turn,e);}
}
const sse=new EventSource('/events?stage=1'+(monitor?'':'&audible=1&client='+encodeURIComponent(stageClient)));
sse.onopen=()=>{stageConnected=true;reportAudioReady();};
sse.onmessage=e=>{void receive(JSON.parse(e.data));};
sse.onerror=()=>{stageConnected=false;syncWaiting([]);};
const readyPing=setInterval(reportAudioReady,5000);
window.addEventListener('pagehide',()=>{clearInterval(readyPing);clearAudioError();stageConnected=false;sse.close();},{once:true});
function sampleAmp(turn,now){
  if(!turn||!pcm||now<turn.startAt||now>=turn.startAt+turn.duration)return 0;
  let rms=0;
  if(ac.state==='running'&&playingID===turn.id){analyser.getByteTimeDomainData(samples);for(const x of samples)rms+=((x-128)/128)**2;rms=Math.sqrt(rms/samples.length);}
  else if(monitor){const ch=pcm.getChannelData(0),p=Math.floor((now-turn.startAt)*pcm.sampleRate/1000);let n=0;for(let i=p;i<Math.min(ch.length,p+800);i+=4){rms+=ch[i]**2;n++;}rms=Math.sqrt(rms/(n||1));}
  return Math.min(1,rms*7);
}
function frame(ts){
  requestAnimationFrame(frame);if(ts-lastFrame<1000/30-.8)return;lastFrame=ts;
  const now=Date.now(),turn=state.turn, inTime=!!turn&&now>=turn.startAt&&now<turn.startAt+turn.duration;
  const speaking=!!(inTime && (monitor?!!pcm:playingID===turn.id&&ac.state==='running'));
  const queued=turn&&now<turn.startAt?{kind:turn.kind,user:turn.user,text:turn.question}:null;
  const display=queued?state.last:(turn||state.last);
  const working=queued||state.working;
  const isCurrent=!!turn&&display?.id===turn.id;
  const elapsed=turn?(playingID===turn.id&&ac.state==='running'?ac.currentTime-audioZero:(now-turn.startAt)/1000):0;
  // Never leak the whole answer on loading/queued frames. A late monitor seeks
  // into the same caption, and the last bubble retains the complete sentence.
  const caption=working?'':isCurrent&&inTime?(token===turn.id&&pcm?captionAt(cues,elapsed):''):(display?.answer||'');
  // A completed exchange lingers briefly; it isn't a permanent overlay on the game.
  const age=display?now-(display.startAt+display.duration):Infinity;
  const chatOpacity=working||turn?1:Math.max(0,Math.min(1,(8500-age)/650));
  const isGift=(working||display)?.kind==='gift',isProgram=(working||display)?.kind==='program';
  const currentStatus=isProgram&&(working||inTime||display&&chatOpacity>0)?'【聊一聊】':working?'【思考中】':inTime?(isGift?'【答谢中】':'【回答中】'):display&&chatOpacity>0?(isGift?'【已答谢】':'【已回答】'):'';
  const giftAct=inTime&&turn.kind==='gift'?{action:turn.action,user:turn.user,gift:turn.gift,startedAt:turn.startAt,endsAt:turn.startAt+turn.duration}:null;
  const view={display,speaking,working,caption,shift:state.shift,story:state.story,chatOpacity,waiting,currentStatus,giftAct,giftGuide};
  if(statusNode.textContent!==currentStatus)statusNode.textContent=currentStatus;
  const a=sampleAmp(turn,now);envelope=a>envelope?a:envelope*.67;
  const id=speaking?turn.id:'';if(canvas.dataset.playing!==id)canvas.dataset.playing=id;
  canvas.dataset.amplitude=envelope.toFixed(3);
  const who=working?.text||display?.question||'';
  const answer=caption;
  const sig=[who,answer].join('|');if(sig!==lastAria){lastAria=sig;
    document.querySelector('#question').textContent=who;document.querySelector('#answer').textContent=answer;}
  // Do not ask screen readers to announce every growing prefix.
  if(queued||working){if(announced!==null){announced=null;document.querySelector('#utterance').textContent='';}}
  else if(display?.id&&answer&&announced!==display.id){announced=display.id;document.querySelector('#utterance').textContent=display.answer;}
  draw(view,ts/1000,envelope);
}
requestAnimationFrame(frame);
// A window capture carries the whole client rectangle, including its corners.
if (stageArgs.get('capture') === 'window') {
  document.documentElement.classList.add('window-capture');
  document.title = '【大肥鱼】';
}
