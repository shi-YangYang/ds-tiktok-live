import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { join, basename } from 'node:path';
import { readFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { makeBrain } from './src/brain.mjs';
import { makeRoom,roomURL } from './src/room.mjs';
import { makeShift } from './src/shift.mjs';
import { makeGentleVoice } from './src/voice.mjs';
const base=fileURLToPath(new URL('./',import.meta.url));
const runtime=join(base,'.runtime');await mkdir(runtime,{recursive:true});
const port=Number(process.env.FISH_PORT||17871), origin='http://127.0.0.1:'+port;
const brain=makeBrain(process.env.FISH_MODEL||join(runtime,'models/qwen.gguf'));
const voice=makeGentleVoice(base,runtime,broadcast);
const shift=makeShift(join(runtime,'desk-shift.json')), stages=new Set();
const listeners=new Set(), audio=new Map(), seen=new Map(), queue=[];
let active=null,last=null,working=null,busy=false,problem='',epoch=0;
const counts={accepted:0,answered:0,skipped:0,failed:0};
function shiftState(){return shift.update(stages.size>0 && !working && !active);}
function state(){return {shift:shiftState(),room:room.state,brain:brain.state,voice:voice.state,counts,pending:queue.length,working,turn:active,last,problem};}
function broadcast(){if(!listeners.size)return;const evt='data: '+JSON.stringify(state())+'\n\n';for(const r of listeners)r.write(evt);}
const room=makeRoom(runtime,broadcast,enqueue);
const clean=(s,n)=>[...String(s??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim()].slice(0,n).join('');
function enqueue(raw){
  const text=clean(raw.text,140),user=clean(raw.user,32)||'小听众',id=clean(raw.id,120)||randomUUID();
  if(!text)throw Error('弹幕不能为空');
  const key=JSON.stringify([raw.source,raw.room||'',id]);
  if(seen.has(key))return {accepted:false,reason:'duplicate',id};
  seen.set(key,true); if(seen.size>1800)seen.delete(seen.keys().next().value);
  if(queue.length>=20){queue.shift();counts.skipped++;}
  queue.push({source:raw.source,user,text,id,at:Date.now(),epoch});
  counts.accepted++;broadcast();void run();
  return {accepted:true,id};
}
function reset(){epoch++;queue.length=0;active=null;last=null;working=null;problem='';broadcast();}
async function run(){
  if(busy)return;busy=true;
  try {
    while(queue.length){
      const q=queue.shift(),gen=q.epoch; if(gen!==epoch||Date.now()-q.at>90000){counts.skipped++;continue;}
      working={user:q.user,text:q.text};problem='';broadcast();
      try {
        const answer=await brain.answer(q.text);
        if(gen!==epoch)continue;
        const {buffer,duration,voice:voiceInfo,computeMs}=await voice.speak(answer);
        if(gen!==epoch)continue;
        const key=randomUUID();audio.set(key,buffer);while(audio.size>6)audio.delete(audio.keys().next().value);
        const turn={id:key,source:q.source,commentId:q.id,user:q.user,question:q.text,answer,audio:'/audio/'+key+'.wav',startAt:Date.now()+650,duration,voice:voiceInfo,computeMs};
        working=null;active=turn;broadcast();
        while(epoch===gen && Date.now()<turn.startAt+duration+160) await sleep(Math.max(1,Math.min(300,turn.startAt+duration+160-Date.now())));
        if(gen===epoch){last=turn;active=null;counts.answered++;broadcast();await sleep(320);}
      }catch(e){if(gen===epoch){problem=String(e.message).split('\n')[0];counts.failed++;console.error('来信处理：'+problem);}}
      finally{if(gen===epoch)working=null;broadcast();}
    }
  }finally{busy=false;broadcast();}
}
const skinManifest=JSON.parse(await readFile(join(base,'scripts/skin-sources.json'),'utf8'));
const staticAssets=new Map(Object.keys(skinManifest).map(p=>{const name=p.replace('live2d_viewer/forms/small/','');return ['/skin/'+name,join(runtime,'skin',name)];}));
for(const [url,local] of Object.entries({'/vendor/cubism.js':'.runtime/skin/live2dcubismcore.min.js','/vendor/pixi.js':'node_modules/pixi.js/dist/browser/pixi.min.js','/vendor/avatar.js':'node_modules/pixi-live2d-display/dist/cubism4.min.js','/assets/studio.webp':'public/assets/studio.webp'}))staticAssets.set(url,join(base,local));
// Serve only the three pinned local actor assets (no remote player or arbitrary file path).
for(const name of ['work','look','laugh'])staticAssets.set('/work-whale/'+name+'.webm',join(runtime,'work-whale',name+'.webm'));
const fileType=p=>p.endsWith('.webm')?'video/webm':p.endsWith('.js')?'text/javascript':p.endsWith('.json')?'application/json':p.endsWith('.png')?'image/png':p.endsWith('.webp')?'image/webp':'application/octet-stream';
const files={'/work-whale.js':['work-whale.js','text/javascript'],'/avatar.js':['avatar.js','text/javascript'],'/':['stage.html','text/html'],'/stage':['stage.html','text/html'],'/studio':['studio.html','text/html'],'/stage.js':['stage.js','text/javascript'],'/art.js':['art.js','text/javascript'],'/studio.js':['studio.js','text/javascript'],'/studio.css':['studio.css','text/css']};
async function body(req){let size=0,parts=[];for await(const c of req){size+=c.length;if(size>8192)throw Error('输入过长');parts.push(c);}return JSON.parse(Buffer.concat(parts).toString()||'{}');}
const server=http.createServer(async(req,res)=>{
  const json=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(v));};
  if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host))return json({error:'本机地址无效'},403);
  try {
    const path=new URL(req.url,origin).pathname;
    if(req.method==='GET' && path==='/events'){
      const isStage=new URL(req.url,origin).searchParams.get('stage')==='1';
      if(isStage)stages.add(res);
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});res.write('retry: 1200\ndata: '+JSON.stringify(state())+'\n\n');
      listeners.add(res);const ping=setInterval(()=>res.write(': keepalive\n\n'),15000);
      res.on('close',()=>{
        clearInterval(ping);listeners.delete(res);
        if(stages.delete(res)&&!stages.size){ shiftState();shift.save();broadcast(); }
      });return;
    }
    if(req.method==='GET' && path==='/api/state')return json(state());
    if(req.method==='GET' && path.startsWith('/audio/')){
      const b=audio.get(basename(path,'.wav'));
      if(!b)return json({error:'这段音频已过期'},404);
      res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':b.length,'Cache-Control':'private, max-age=60'});res.end(b);return;
    }
    if(req.method==='GET' && staticAssets.has(decodeURIComponent(path))){
      const target=staticAssets.get(decodeURIComponent(path));const b=await readFile(target);res.writeHead(200,{'Content-Type':fileType(target),'X-Content-Type-Options':'nosniff','Cache-Control':'private, max-age=60'});res.end(b);return;
    }
    if(req.method==='GET'&&Object.hasOwn(files,path)){
      const [name,mime]=files[path];const b=await readFile(join(base,'public',name));res.writeHead(200,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(b);return;
    }
    if(req.method==='POST'){
      if((req.headers.origin && req.headers.origin!=='http://'+req.headers.host)||req.headers['sec-fetch-site']==='cross-site'||!/^application\/json\b/.test(req.headers['content-type']||''))return json({error:'只接受本机控制台'},403);
      const data=await body(req);
      if(path==='/api/trial'){
        if(room.state.phase!=='local')return json({error:'接入直播间后将停用试播弹幕'},409);
        return json(enqueue({...data,source:'trial',room:'local'}),202);
      }
      if(path==='/api/connect'){const u=roomURL(data.url);if(room.state.phase==='opening')return json({error:'正在连接'},409);reset();void room.connect(u).catch(()=>{});return json({opening:u},202);}
      if(path==='/api/disconnect'){reset();await room.disconnect();return json({local:true});}
    }
    json({error:'没有这个页面'},404);
  }catch(e){json({error:String(e.message).split('\n')[0]},400);}
});
server.listen(port,'127.0.0.1',()=>{
  console.log('海底电台 '+origin+'   控制台 '+origin+'/studio');
  voice.warm().catch(e=>console.error('温柔声线：'+e.message)).finally(broadcast);
  brain.ready().catch(e=>{problem=e.message;}).finally(broadcast);
});
// Only a stage subscription starts the shared clock; REST reads or a control-only client do not.
const heartbeat=setInterval(()=>{if(stages.size)broadcast();},1000);heartbeat.unref();
let shuttingDown=false;
async function shutdown(){
  if(shuttingDown)return;shuttingDown=true;clearInterval(heartbeat);
  stages.clear();shiftState();shift.save();voice.close();await room.disconnect().catch(()=>{});process.exit(0);
}
process.once('SIGTERM',shutdown);process.once('SIGINT',shutdown);
