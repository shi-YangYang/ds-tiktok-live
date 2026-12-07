// Focused test: typing pixels -> rendered comment -> actual C3/N10 speech -> resume typing.
// Only the incoming room DOM is a fixture. No Douyin room, microphone, or push service is used.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright-core';
import { observeChat, chromePath } from '../src/live/room.mjs';
const base='http://127.0.0.1:'+(process.env.FISH_PORT||17871),dir=resolve(process.env.FISH_PREVIEW_DIR||'.runtime/preview');
const initial=await (await fetch(base+'/api/state')).json();
assert.equal(initial.room.phase,'local','运行试播测试前，请先断开真实直播间');
assert(!initial.turn&&!initial.working&&!initial.pending,'请在电台空闲时测试');
assert.equal(initial.voice?.phase,'ready','请等待导播台温柔 C3 就绪');
// An integration run must not spend the broadcaster's saved remote API credentials.
if(initial.brain?.provider!=='development-preview'){
  const config=await (await fetch(base+'/api/model-settings')).json();
  assert(initial.brain?.configured && ['localhost','127.0.0.1','[::1]'].includes(new URL(config.baseUrl).hostname),
    '请指定源码开发窗口的试播端口，或在隔离数据目录配置本机 API 测试服务。');
}
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({executablePath:chromePath,headless:true,args:['--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
try{
  const stage=await browser.newPage({viewport:{width:540,height:960},deviceScaleFactor:1});
  const errors=[];stage.on('pageerror',e=>errors.push(e.message));await stage.goto(base+'/stage');
  const room=await browser.newPage();await room.route('http://room.localhost/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<html><body><div id="chatroom"><div class="webcast-chatroom___item">旧观众：旧弹幕不应该补播</div></div></body></html>'}));await room.goto('http://room.localhost/fixture');
  const comments=[],id='local-'+randomUUID(),question='大肥鱼，我写代码写累了，能温柔地鼓励我一句吗？',user='海盐泡泡';
  await room.exposeBinding('fishRead',async(_,e)=>{
    if(e.kind!=='chat')return;comments.push(e);
    const res=await fetch(base+'/api/trial',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(e)});assert(res.ok);
  });await room.evaluate(observeChat);await stage.bringToFront();
  await stage.waitForFunction(()=>{const d=document.querySelector('canvas').dataset;return d.model==='ready' && d.actor==='work-whale' && d.scene==='ready' && d.pose==='work' && +d.typed>0 && d.shift==='focus' && +d.remainingSeconds>=9;},null,{timeout:35000});
  const editor=await stage.evaluate(async()=>{
    const {sourceBook,deskClock}=await import('/art.js');
    const files=sourceBook([{name:'a.js',text:'qwer tyuio p asdfg hjkl; zxcvb nm,. /\nconst example = "A rather long real source line to wrap, not replay.";'},
                             {name:'b.js',text:'return tide;'}]);
    const advance=deskClock(files,{name:'a.js',row:0,col:0}),used=new Set(),visited=new Set();let d,count=-1,forward=true,atEnd=-1,prevHands=null,maxWristStep=0;
    for(let i=0;i<1900;i++){
      d=advance(i/30,{});if(prevHands)d.hands.forEach((h,j)=>{maxWristStep=Math.max(maxWristStep,Math.hypot(h.x-prevHands[j][0],h.y-prevHands[j][1]));});prevHands=d.hands.map(h=>[h.x,h.y]);if(d.mode==='type'&&d.press>.6){const k=d.keys[d.next];used.add(k.hand+':'+k.finger);}
      if(d.count!==count){const key=[d.file,d.row,d.col].join('/');if(visited.has(key))forward=false;visited.add(key);count=d.count;}
      if(d.eof&&atEnd===-1)atEnd=d.count;
    }return {maxWristStep,forward,used:[...used].sort(),files:files.length,eof:d.eof,stopped:d.mode==='review'&&d.count===atEnd,source:files[d.file].name};
  });
  assert(editor.maxWristStep<5&&editor.forward&&editor.eof&&editor.stopped&&editor.source==='b.js'&&editor.used.length===10,JSON.stringify(editor));
  await stage.locator('#scene').screenshot({path:resolve(dir,'desk.png')});
  await stage.evaluate(async({id})=>{
    const {programAudio}=await import('/stage.js');const canvas=document.querySelector('canvas');
    const recording=document.createElement('canvas');recording.width=540;recording.height=960;const ctx=recording.getContext('2d',{willReadFrequently:true});ctx.drawImage(canvas,0,0,540,960);
    const stream=recording.captureStream(24);stream.addTrack(programAudio());
    const mime=['video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));
    const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3000000,audioBitsPerSecond:96000}),chunks=[];
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};rec.start(200);
    const start=performance.now(),regions=[new Set(),new Set()],faces=new Set(),poses=new Set(),stopped={thinking:new Set(),reply:new Set()};let sampled=-1000,thinkingAt=0,spokenAt=0,maxTyped=0,firstTyped=Number(canvas.dataset.typed);
    const pixels=(x,y,w,h)=>{const p=ctx.getImageData(x,y,w,h).data;let n=2166136261;for(let i=0;i<p.length;i+=12)n=Math.imul(n^p[i],16777619);return n>>>0;};
    const ev=new EventSource('/events');
    window.testResult=new Promise(resolve=>{
      let turn,frame='',grinFrame='',answer='',peak=0,lipPeak=0,smilePeak=0,stopping=false;const prefixes=[];
      const deadline=setTimeout(()=>{ev.close();resolve({error:'没有完成来信播音'});},185000);
      let raf;
      const sample=()=>{ctx.drawImage(canvas,0,0,540,960);const ds=canvas.dataset,now=performance.now();
        poses.add(ds.pose);if(!thinkingAt&&ds.pose==='work'&&now-sampled>90){sampled=now;maxTyped=Number(ds.typed);regions[0].add(pixels(24,506,145,79));regions[1].add(pixels(321,609,50,31));}
        if(ds.desk in stopped){stopped[ds.desk].add(Number(ds.typed));if(ds.desk==='thinking'&&!thinkingAt)thinkingAt=now-start;}
        if(turn && canvas.dataset.playing===turn.id){if(!spokenAt)spokenAt=now-start;const amp=+canvas.dataset.amplitude;peak=Math.max(peak,amp);
        const shown=document.querySelector('#answer').textContent;
        if(ds.pose==='reply'){faces.add(pixels(339,537,36,24));lipPeak=Math.max(lipPeak,+ds.lip);smilePeak=Math.max(smilePeak,+ds.smile);
          if(!grinFrame&&+ds.smile>.84&&+ds.lip>.32&&shown)grinFrame=canvas.toDataURL('image/png').split(',')[1];}
        if(shown!==prefixes.at(-1))prefixes.push(shown);
        if(!frame&&shown.length>=Math.max(1,Math.floor(turn.answer.length*.36))&&shown.length<turn.answer.length&&Number(canvas.dataset.lip)>.10)frame=canvas.toDataURL('image/png').split(',')[1];}
        raf=requestAnimationFrame(sample);};sample();
      ev.onmessage=async e=>{
        const s=JSON.parse(e.data);
        if(s.problem&&!stopping){stopping=true;ev.close();clearTimeout(deadline);cancelAnimationFrame(raf);return resolve({error:s.problem});}
        if(s.working?.user && rec.state==='inactive'&&!stopping)rec.start(160);
        if(s.turn?.commentId===id&&!turn){turn=s.turn;if(rec.state==='inactive')rec.start(160);}
        if(s.last?.commentId===id&&turn&&!stopping){
          stopping=true;ev.close();clearTimeout(deadline);const before=Number(canvas.dataset.typed);
          await new Promise(r=>setTimeout(r,1450));const resumed=canvas.dataset.desk==='type' && Number(canvas.dataset.typed)>before;cancelAnimationFrame(raf);
          const done=new Promise(r=>rec.addEventListener('stop',r,{once:true}));rec.stop();await done;
          const blob=new Blob(chunks,{type:rec.mimeType}),video=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.split(',').at(-1));f.readAsDataURL(blob);});
          answer=document.querySelector('#answer').textContent;stream.getTracks().forEach(t=>t.stop());resolve({turn,frame,grinFrame,answer,peak,prefixes,video,mime:rec.mimeType,brain:s.brain.label,
            motion:{actor:canvas.dataset.actor,poses:[...poses],mouthVariants:faces.size,lipPeak,smilePeak,pixelVariants:regions.map(v=>v.size),strokes:maxTyped-firstTyped,holdThinking:[...stopped.thinking],holdReply:[...stopped.reply],resumed},thinkingAt,spokenAt});
        }
      };
    });
    await new Promise((ok,fail)=>{ev.onopen=ok;ev.onerror=fail;});
    await new Promise(r=>setTimeout(r,2400));
  },{id});
  await room.evaluate(({id,question,user})=>{
    const row=document.createElement('div');row.className='webcast-chatroom___item';row.dataset.messageId=id;
    const n=document.createElement('span');n.dataset.e2e='message-owner-name';n.textContent=user+'：';
    const t=document.createElement('span');t.className='webcast-chatroom___content-with-emoji-text';t.textContent=question;
    row.append(n,t);document.querySelector('#chatroom').append(row);
  },{id,question,user});
  const clip=await stage.evaluate(()=>window.testResult);assert(!clip.error,clip.error);
  await writeFile(resolve(dir,'capture.json'),JSON.stringify({motion:clip.motion,voice:clip.turn?.voice,answer:clip.answer,phaseStartMs:clip.thinkingAt,audioAtMs:clip.spokenAt},null,2));
  assert(clip.motion.strokes>=2 && clip.motion.pixelVariants.every(n=>n>1),'副屏或键盘边的手没有变化：'+JSON.stringify(clip.motion));
  assert(clip.motion.holdThinking.length===1 && clip.motion.holdReply.length===1 && clip.motion.resumed,'思考、回答、继续敲键状态异常：'+JSON.stringify(clip.motion));
  assert(clip.motion.actor==='work-whale'&&['work','thinking','reply'].every(p=>clip.motion.poses.includes(p))&&clip.motion.lipPeak>.15&&clip.motion.smilePeak>.80&&clip.motion.mouthVariants>2,'演员表情或转场未跟随播音：'+JSON.stringify(clip.motion));
  assert.equal(clip.turn.voice?.candidate,'C3');assert.equal(clip.turn.voice?.reference,'gentle_N10.wav');
  assert.deepEqual(comments.map(e=>[e.user,e.text]),[[user,question]]);
  assert(clip.peak>.13,'画面未检测到实际播音：peak='+clip.peak);
  assert(clip.frame&&clip.prefixes.some(p=>p.length&&p.length<clip.turn.answer.length),'没有采到半句字幕');
  assert(clip.prefixes.every((p,i)=>clip.turn.answer.startsWith(p)&&(!i||p.startsWith(clip.prefixes[i-1]))),'字幕泄露或倒退');
  assert.equal(clip.answer,clip.turn.answer);assert.notEqual(clip.answer,question);assert(clip.answer.length>=2);
  const wav=Buffer.from(await (await fetch(base+clip.turn.audio)).arrayBuffer());assert.equal(wav.toString('ascii',0,4),'RIFF');assert(wav.length>8192);
  await writeFile(resolve(dir,'gentle-c3.wav'),wav);
  const dup=await fetch(base+'/api/trial',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,user,text:question})});
  assert.equal((await dup.json()).reason,'duplicate');assert.equal(errors.length,0,errors.join('\n'));
  if(clip.grinFrame)await writeFile(resolve(dir,'smile.png'),Buffer.from(clip.grinFrame,'base64'));
  const media=resolve(dir,'sea-radio.'+(clip.mime.startsWith('video/mp4')?'mp4':'webm'));
  const file=Buffer.from(clip.video,'base64');await writeFile(media,file);await writeFile(resolve(dir,'on-air.png'),Buffer.from(clip.frame,'base64'));assert(file.length>12000,'Empty recording: '+clip.mime+' '+file.length);
  const evidence={source:'本地模拟弹幕（真实监听器）',received:comments.length,user,question,answer:clip.answer,brain:clip.brain,audio:'PCM 24000 Hz',actualPeak:clip.peak,lengthMs:clip.turn.duration,bubbleEqualsVoiceText:true,duplicate:'ignored',recording:media,recordingBytes:file.length,stageScreenshot:resolve(dir,'on-air.png'),douyin:'未连接'};
  Object.assign(evidence,{editor,prefixes:clip.prefixes,motion:clip.motion,voice:clip.turn.voice,synthesisMs:clip.turn.computeMs,thinkingAtMs:clip.thinkingAt,audioAtMs:clip.spokenAt});
  await writeFile(resolve(dir,'turn.json'),JSON.stringify(evidence,null,2)+'\n');console.log('PASS：工位鲸鱼娘敲键、停手思考、带笑播音、气泡逐字、回到工位。');
}finally{await browser.close();}
