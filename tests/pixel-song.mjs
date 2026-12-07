import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {videoRuntimePaths} from '../src/video/video-resource.mjs';
import {songCheck} from '../.agents/skills/pixel-music-video/scripts/song.mjs';

const cli=fileURLToPath(new URL('../.agents/skills/pixel-music-video/scripts/mv.mjs',import.meta.url));
const engine=process.env.DS_VIDEO_ENGINE;
test('song_plan keeps the full measured recording, places no captions in the intro and trims only on request',{skip:!engine},async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'pixel-song-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const paths=videoRuntimePaths(engine);
  // The fixture contains no commercial recording. Lyrics and timecodes are original test data.
  execFileSync(paths.ffmpeg,['-nostdin','-v','error','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','135','-c:a','pcm_s16le','song.wav'],{cwd});
  await writeFile(join(cwd,'words.srt'),'1\n00:00:09,000 --> 00:00:19,000\n纸船越过石桥\n\n2\n00:00:22,000 --> 00:00:26,000\n桥上收起雨伞\n');
  const plan=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,'song_plan','song.wav',...args],{cwd,encoding:'utf8',env:{...process.env,DS_LIVE_FFPROBE:paths.ffprobe}}));
  const all=plan('words.srt');
  assert.deepEqual([all.sourceIn,all.sourceOut,all.duration],[0,135,135]);
  assert.deepEqual(all.shots.map(s=>[s.start,s.end,s.lyricIds]),[[0,9,[]],[9,19,['l1']],[19,22,[]],[22,26,['l2']],[26,135,[]]]);
  const clip=plan('words.srt','--clip','15','25');
  assert.deepEqual([clip.sourceIn,clip.sourceOut,clip.duration],[15,25,10]);
  assert.deepEqual(clip.captions.map(c=>[c.id,c.start,c.end]),[['l1',0,4],['l2',7,10]]);
  const instrumental=plan('--instrumental');
  assert.equal(instrumental.duration,135);assert.deepEqual(instrumental.captions,[]);assert.deepEqual(instrumental.shots.map(s=>s.lyricIds),[[]]);
});

test('artGrid selects the artwork grid without changing export dimensions or stretching legacy work',{skip:!engine},async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'pixel-grid-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const {ffmpeg,ffprobe}=videoRuntimePaths(engine);
  const run=(...args)=>execFileSync(process.execPath,[cli,...args],{cwd,env:{...process.env,DS_LIVE_FFPROBE:ffprobe},encoding:'utf8',stdio:'pipe'});
  execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','1','demo.wav'],{cwd});
  const board={duration:1,width:960,height:540,shots:[{id:'s1',start:0,end:1,visual:'雨落在石栏上',lyricIds:[]}]};
  await writeFile(join(cwd,'art.js'),"window.drawArt=g=>g.fillRect(1,1,1,1);");
  const compose=async(name,grid)=>{
    await writeFile(join(cwd,'board.json'),JSON.stringify({...board,artGrid:grid}));
    return JSON.parse(run('song_compose','demo.wav','--instrumental','board.json','art.js',name+'.html'));
  };
  const {readFile}=await import('node:fs/promises');
  for(const [name,grid,pw,ph] of [['legacy',undefined,320,180],['fine',{width:480,height:270},480,270],['full',{width:960,height:540},960,540]]){
    const {renderArgs}=await compose(name,grid);
    assert.deepEqual([renderArgs.width,renderArgs.height],[960,540]);
    assert.ok((await readFile(join(cwd,name+'.html'),'utf8')).includes(`<canvas id="art" width="${pw}" height="${ph}">`));
  }
  for(const grid of [{width:480,height:180},{width:640,height:360}])
    await assert.rejects(compose('invalid',grid),e=>e.stderr.includes('artGrid'));
});

test('a lyric must be bound throughout its shots, and must not be attributed to another moment',()=>{
  const plan={duration:10,captions:[{id:'l1',start:3,end:7,text:'纸船入桥洞'},{id:'l2',start:8,end:9,text:'伞面收拢'}]};
  const board={duration:10,shots:[
    {start:0,end:3,visual:'桥边渐渐落雨',lyricIds:[]},
    {start:3,end:5,visual:'纸船贴近桥墩',lyricIds:['l1']},
    {start:5,end:7,visual:'从桥洞的另一侧看纸船',lyricIds:['l1']},
    {start:7,end:10,visual:'行人把伞面折起后离开',lyricIds:['l2']}]};
  assert.deepEqual(songCheck(plan,board),{ok:true,issues:[]});
  board.shots[0].lyricIds=['l2'];board.shots[2].lyricIds=[];board.shots[3].visual='';board.duration=9;
  const bad=songCheck(plan,board);assert.equal(bad.ok,false);
  for(const term of ['duration','shots[0]','shots[2]','shots[3].visual'])assert.ok(bad.issues.some(x=>x.includes(term)),bad.issues.join('\n'));
});

test('原始署名与演唱分别绘制；实际片头调用、交接帧、选段和拒绝空计划', {skip:!engine}, async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'pixel-opening-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const paths=videoRuntimePaths(engine);
  const env={...process.env,DS_LIVE_FFPROBE:paths.ffprobe,DS_LIVE_FFMPEG:paths.ffmpeg};
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',env}));
  execFileSync(paths.ffmpeg,['-nostdin','-v','error','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','12','-c:a','pcm_s16le','demo.wav'],{cwd});
  const lrc='[ti:纸舟][ar:演唱者][by:制轴者]\n[00:00.00]纸舟 - 演唱者\n[00:03.00]词：甲\n[00:05.50]曲：乙\n[00:08.00]桥下有一只船\n[00:10.00]桥下有一只船\n';
  await writeFile(join(cwd,'demo.lrc'),lrc);await writeFile(join(cwd,'scene.js'),'/* test artwork */');
  const plan=run('song_plan','demo.wav','demo.lrc');
  assert.deepEqual(plan.metadata,{title:'纸舟',artist:'演唱者',lyricist:'甲',composer:'乙'});
  assert.deepEqual(plan.credits.map(c=>[c.start,c.end,c.text]),[[0,3,'纸舟 - 演唱者'],[3,5.5,'词：甲'],[5.5,8,'曲：乙']]);
  assert.deepEqual(plan.captions.map(c=>c.start),[8,10]);
  const board={duration:12,width:640,height:360,shots:plan.shots.map(s=>({...s,visual:'纸舟从古桥下游出'}))};
  assert.match(songCheck(plan,board).issues.join('；'),/opening/);
  board.opening=plan.opening;
  assert.match(songCheck(plan,board).issues.join('；'),/camera/);
  board.opening.beats.forEach((b,i)=>Object.assign(b,{visual:['拇指压住纸舟','纸舟在弯桥前入水','船头进入桥洞'][i],camera:'从纸面移向桥洞',anchor:'红色船帆'}));
  assert.deepEqual(songCheck(plan,board),{ok:true,issues:[]});
  assert.equal(songCheck(plan,{...board,metadata:{title:'错片名'}}).ok,false);
  await writeFile(join(cwd,'board.json'),JSON.stringify(board));
  const composed=run('song_compose','demo.wav','demo.lrc','board.json','scene.js','film.html');
  assert.equal(composed.captionCount,2);
  const html=await (await import('node:fs/promises')).readFile(join(cwd,'film.html'),'utf8');
  const {runInNewContext}=await import('node:vm');
  const cues=(id)=>html.match(new RegExp('<script id="'+id+'" type="application/json">([^<]+)</script>'))[1];
  const strings=[],noop=()=>{},ctx={save:noop,restore:noop,setTransform:noop,clearRect:noop,fillText:(text,x,y)=>strings.push([text,x,y])};
  const labels={lyrics:{style:{},dataset:{}},credits:{},art:{getContext:()=>ctx},'pixel-song-cues':{textContent:cues('pixel-song-cues')},'pixel-song-credits':{textContent:cues('pixel-song-credits')}};
  const window={drawArt(_c,_t,_s,intro){if(intro?.phase==='prop')intro.drawTitle(24,42);}},sandbox={window,innerHeight:360,document:{getElementById:id=>labels[id]}};
  runInNewContext(html.split('<script>')[1].split('</script>')[0],sandbox);
  for(const [at,credit,lyric] of [[0,'纸舟 - 演唱者',''],[3,'词：甲',''],[5.5,'曲：乙',''],[7.99,'曲：乙',''],[8,'','桥下有一只船'],[10,'','桥下有一只船']]){
    window.renderFrame(at);assert.equal(labels.credits.textContent,credit);assert.equal(labels.lyrics.textContent,lyric);
  }
  assert.deepEqual(strings[0],['纸舟',24,42]);
  window.drawArt=noop;assert.throws(()=>window.renderFrame(.5),/道具题名未绘制/);
  const clip=run('song_plan','demo.wav','demo.lrc','--clip','5','9');
  assert.equal(clip.opening,null);assert.deepEqual(clip.captions.map(c=>c.start),[3]);
  assert.deepEqual(clip.credits.map(c=>[c.start,c.end,c.text]),[[0,.5,'词：甲'],[.5,3,'曲：乙']]);
  await writeFile(join(cwd,'instant.lrc'),'[00:00.00]第一句就起唱\n');
  assert.equal(run('song_plan','demo.wav','instant.lrc').opening,null);
});

test('可选的匹配叠化混合前后实画但不叠歌词；首帧、中帧、末帧可重复寻址',{skip:!engine},async t=>{
  const {findBrowser}=await import('../src/live/room.mjs'),executablePath=findBrowser();
  if(!executablePath){t.skip('requires Chrome/Edge for real compositor pixels');return;}
  const cwd=await mkdtemp(join(tmpdir(),'pixel-match-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const {ffmpeg,ffprobe}=videoRuntimePaths(engine);
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',env:{...process.env,DS_LIVE_FFPROBE:ffprobe}}));
  execFileSync(ffmpeg,['-nostdin','-v','error','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','4','-c:a','pcm_s16le','demo.wav'],{cwd});
  await writeFile(join(cwd,'demo.lrc'),'[ti:夜灯][ar:甲]\n[00:00.00]夜灯 - 甲\n[00:02.00]白舟入水\n');
  const plan=run('song_plan','demo.wav','demo.lrc');
  const board={duration:4,width:320,height:180,shots:plan.shots.map(s=>({...s,visual:'小灯在河面拉出反光'})),opening:plan.opening};
  Object.assign(board.opening.beats[0],{visual:'灯身题名并晃动',anchor:'白色灯芯映出同形倒影',camera:'镜头贴近灯罩'});
  const transitionIn={type:'match-dissolve',duration:.5,match:'灯芯与小舟同一位置的白色亮点'};
  for(const [i,invalid] of [[0,transitionIn],[1,{...transitionIn,duration:1/12}],[1,{...transitionIn,duration:3}],[1,{...transitionIn,match:''}],[1,{...transitionIn,type:'unknown'}]]){
    board.shots[i].transitionIn=invalid;assert.match(songCheck(plan,board).issues.join(';'),/transitionIn/);delete board.shots[i].transitionIn;
  }
  board.shots[1].transitionIn=transitionIn;
  const art=`window.drawArt=(ctx,t,s,intro)=>{
    if(t<s.start||t>=s.end)throw Error('渲染时间超出本镜');
    const prev=s.id==='s1';ctx.fillStyle=prev?(t>=1.9?'#ff0000':'#00ff00'):'#0000ff';
    ctx.fillRect(0,0,320,180);ctx.fillStyle='#fff';ctx.fillRect(20,20,6,6);
    if(intro)intro.drawTitle(42,42);
  }`;
  await writeFile(join(cwd,'scene.js'),art);await writeFile(join(cwd,'board.json'),JSON.stringify(board));
  run('song_compose','demo.wav','demo.lrc','board.json','scene.js','film.html');
  const {chromium}=await import('playwright-core'),browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage();const {pathToFileURL}=await import('node:url');
    await page.goto(pathToFileURL(join(cwd,'film.html')).href);
    const at=async time=>page.evaluate(t=>{
      window.renderFrame(t);const ctx=document.getElementById('art').getContext('2d'),p=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
      return {rgb:p(0,0),anchor:p(22,22),lyric:document.getElementById('lyrics').textContent,credit:document.getElementById('credits').textContent};
    },time);
    assert.equal((await at(1.8)).credit,'夜灯 - 甲');
    const start=await at(2),middle=await at(2.25),end=await at(2.5);
    assert.deepEqual(start.rgb,[255,0,0,255]);assert.deepEqual(end.rgb,[0,0,255,255]);
    assert.ok(Math.abs(middle.rgb[0]-127.5)<=1.5&&middle.rgb[1]===0&&Math.abs(middle.rgb[2]-127.5)<=1.5&&middle.rgb[3]>=254,JSON.stringify(middle));
    for(const frame of [start,middle,end]){
      assert.ok(frame.anchor.every(n=>n>=254));assert.equal(frame.lyric,'白舟入水');assert.equal(frame.credit,'');
    }
    assert.deepEqual(await at(2.25),middle);assert.deepEqual(await at(2),start);
    t.diagnostic('真实 Canvas RGBA：'+[start,middle,end].map(f=>f.rgb.join(',')).join(' → '));
  }finally{await browser.close();}
});

test('pocket 人物由合成器实画：背景、演员、前景顺序固定，镜尾移位、叠化和原词可寻址',{skip:!engine},async t=>{
  const {findBrowser}=await import('../src/live/room.mjs'),executablePath=findBrowser();
  if(!executablePath){t.skip('requires a real Chrome or Edge');return;}
  const cwd=await mkdtemp(join(tmpdir(),'pixel-pocket-'));t.after(()=>rm(cwd,{recursive:true,force:true}));
  const {ffmpeg,ffprobe}=videoRuntimePaths(engine);
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd,env:{...process.env,DS_LIVE_FFPROBE:ffprobe},encoding:'utf8'}));
  execFileSync(ffmpeg,['-v','error','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','3','demo.wav'],{cwd});
  await writeFile(join(cwd,'words.lrc'),'[00:00.00]纸鸢飞起来\n[00:01.50]只见树影\n');
  const plan=run('song_plan','demo.wav','words.lrc');
  const actor={id:'a',x:.2,toX:.48,y:.8,height:.62,pose:'wave',mood:'joy'};
  const board={duration:3,width:320,height:180,castStyle:'pocket',cast:{a:{look:'plum'}},
    shots:plan.shots.map((s,i)=>({...s,visual:i?'空场只留树影':'阿梅在春风里挥手',actors:i?[]:[actor]}))};
  const tr={type:'match-dissolve',duration:.5,match:'两镜都留同一株树'};
  board.shots[1].transitionIn=tr;
  for(const [actors,why] of [[undefined,/actors/],[[{...actor,id:'who?'}],/\.id/],[[{...actor,height:0}],/height/],[[],/没有.*出镜/]]){
    const bad=structuredClone(board);bad.shots[0].actors=actors;
    assert.match(songCheck(plan,bad).issues.join(';'),why);
  }
  await writeFile(join(cwd,'board.json'),JSON.stringify(board));
  await writeFile(join(cwd,'art.js'),`window.drawArt=(g,t,s)=>{
    g.fillStyle='#263a51';g.fillRect(0,0,g.canvas.width,g.canvas.height);g.translate(9999,0);g.globalAlpha=0;};`);
  run('song_compose','demo.wav','words.lrc','board.json','art.js','film.html');
  const {chromium}=await import('playwright-core'),{pathToFileURL}=await import('node:url');
  const browser=await chromium.launch({executablePath,headless:true});try{
    const page=await browser.newPage();
    // No extra project scripts or character sheets: the generated page is self-contained.
    await page.goto(pathToFileURL(join(cwd,'film.html')).href);
    const data=await page.evaluate(()=>{
      const g=document.getElementById('art').getContext('2d'),w=g.canvas.width,h=g.canvas.height,bg=[38,58,81];
      function scan(t){
        window.renderFrame(t);const b=g.getImageData(0,0,w,h).data;
        let sum=0,count=0,low=0,hash=2166136261;
        for(let k=0;k<b.length;k+=4){
          hash=Math.imul(hash^b[k],16777619);
          if(bg.some((c,i)=>Math.abs(c-b[k+i])>2)){
            count++;sum+=(k/4)%w;
            if(Math.floor(k/4/w)>=h*.71&&Math.floor(k/4/w)<h*.8)low++;
          }
        }return {count,low,mean:sum/count,hash,cue:document.getElementById('lyrics').textContent};
      }
      const start=scan(0),moved=scan(1.4);
      // Force a strong foreground occluder over the bottom of this sprite.
      window.drawForeground=g=>{g.fillStyle='#263a51';g.fillRect(0,Math.ceil(h*.71),w,Math.ceil(h*.11));};
      const occluded=scan(1.4),blend=scan(1.75),empty=scan(2);
      const repeated=scan(1.4);
      return {start,moved,occluded,blend,empty,repeated};
    });
    assert.ok(data.start.count>50&&data.moved.mean>data.start.mean+40,'visible actor actually traverses the stage');
    assert.ok(data.moved.low>0&&data.occluded.count>0&&data.occluded.low===0,'rail covers the shoes, not the whole actor');
    assert.ok(data.blend.count>0&&data.empty.count===0,'outgoing actor is present in dissolve but not next empty shot');
    assert.equal(data.moved.cue,'纸鸢飞起来');assert.equal(data.blend.cue,'只见树影');
    assert.deepEqual(data.repeated,data.occluded);t.diagnostic(JSON.stringify(data));
  }finally{await browser.close();}
});

test('自有 PNG 场景和手持道具经过 story_compose 实画；断开原件仍可播放，重复与空行保留原 LRC 时序',{skip:!engine},async t=>{
  const {findBrowser}=await import('../src/live/room.mjs'),executablePath=findBrowser();
  if(!executablePath){t.skip('requires Chrome/Edge to check real PNG pixels');return;}
  const {chromium}=await import('playwright-core'),{pathToFileURL}=await import('node:url');
  const {mkdir,readFile,rename,readdir}=await import('node:fs/promises');
  const root=await mkdtemp(join(tmpdir(),'pixel-pack-')),cwd=join(root,'project'),offline=join(root,'detached');
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(cwd,'assets'),{recursive:true});await mkdir(offline);
  const {ffmpeg,ffprobe}=videoRuntimePaths(engine);
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd,encoding:'utf8',stdio:'pipe',env:{...process.env,DS_LIVE_FFPROBE:ffprobe,DS_LIVE_FFMPEG:ffmpeg}}));
  const browser=await chromium.launch({executablePath,headless:true});t.after(()=>browser.close());
  const page=await browser.newPage();
  // Make original lossless fixtures. Transparency in the foreground must reveal
  // the background and the actor, without erasing either during compositing.
  const assets=await page.evaluate(()=>{
    const png=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'));return c.toDataURL('image/png').split(',')[1];};
    return {
      back:png(480,270,g=>{g.fillStyle='#143656';g.fillRect(0,0,480,270);}),
      front:png(480,270,g=>{g.fillStyle='#2ec27e';g.fillRect(249,0,5,270);}),
      kite:png(8,12,g=>{g.fillStyle='#ff12d9';g.fillRect(0,0,8,12);})
    };
  });
  for(const [name,raw] of Object.entries(assets))await writeFile(join(cwd,'assets',name+'.png'),Buffer.from(raw,'base64'));
  execFileSync(ffmpeg,['-nostdin','-v','error','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','3','demo.wav'],{cwd});
  const words='[00:00.00]一起追纸鸢\n[00:01.30]\n[00:02.00]一起追纸鸢\n';
  await writeFile(join(cwd,'words.lrc'),words);const plan=run('song_plan','demo.wav','words.lrc');
  const actor={id:'kid',x:.25,toX:.65,y:.8,height:.4,pose:'share',facing:'right'};
  const board={duration:3,width:480,height:270,artGrid:{width:480,height:270},castStyle:'pocket',cast:{kid:{look:'ink'}},
    scenePacks:{harbor:{back:'assets/back.png',front:'assets/front.png'}},
    propPacks:{kite:{image:'assets/kite.png',anchor:[0,1]}},
    shots:plan.shots.map((s,i)=>({...s,visual:i===0?'孩子举着风筝走过码头栏杆':'码头上只留树影',
      actors:i===0?[actor]:[],stage:{set:'pack:harbor',props:i===0?[{kind:'pack:kite',actor:'kid',size:24}]:[]}}))};
  await writeFile(join(cwd,'board.json'),JSON.stringify(board));
  const composed=run('story_compose','demo.wav','words.lrc','board.json','film.html');
  assert.deepEqual([composed.captionCount,composed.renderArgs.duration,composed.renderArgs.audio],[2,3,'demo.wav']);
  assert.equal(await readFile(join(cwd,'words.lrc'),'utf8'),words);
  await rename(join(cwd,'film.html'),join(offline,'alone.html'));
  await Promise.all(Object.keys(assets).map(name=>rm(join(cwd,'assets',name+'.png'))));
  assert.throws(()=>run('story_compose','demo.wav','words.lrc','board.json','missing.html'),e=>e.status===1&&/ENOENT.*back\.png/.test(e.stderr));
  assert.ok(!(await readdir(cwd)).includes('missing.html'));
  const file=pathToFileURL(join(offline,'alone.html')).href,external=[];
  page.on('request',r=>{if(r.url()!==file&&!r.url().startsWith('data:'))external.push(r.url());});
  await page.goto(file,{waitUntil:'load'});
  const frames=await page.evaluate(({actor,shotEnd})=>{
    const cv=document.querySelector('#art'),g=cv.getContext('2d'),cue=document.querySelector('#lyrics');
    function sample(t){
      window.renderFrame(t);const {data}=g.getImageData(0,0,480,270);
      const rgb=(x,y)=>Array.from(data.slice((y*480+x)*4,(y*480+x)*4+3));
      let n=0,minX=480,maxX=-1,minY=270,maxY=-1,covered=false;
      for(let y=0;y<270;y++)for(let x=0;x<480;x++){const i=(y*480+x)*4;
        if(data[i]===255&&data[i+1]===18&&data[i+2]===217){n++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
      }
      if(t<shotEnd){
        const u=t/shotEnd,x=Math.round(480*(actor.x+(actor.toX-actor.x)*u));
        const hand=window.PocketCast.handPoint({...actor,x,y:216,height:108,t});
        const left=Math.round(hand.x),bottom=Math.round(hand.y);covered=left<254&&left+24>249;
        // Given an 8×12 PNG, 24px display width and lower-left anchor, the
        // magenta pixels end just above the grip. A 5px rail occludes it.
        let expected=0;for(let j=left;j<left+24;j++)if(j<249||j>=254)expected+=36;
        if(n!==expected||minY!==bottom-36||maxY!==bottom-1)throw Error('wrong attached image or layer order at '+t+': '+JSON.stringify({n,expected,minY,maxY,bottom}));
      }
      return {n,minX,maxX,covered,back:rgb(3,3),front:rgb(251,100),cue:cue.textContent,id:cue.dataset.cue};
    }
    return {embedded:[...document.images].every(im=>im.complete&&im.naturalWidth>0&&im.src.startsWith('data:image/png;base64,')),
      images:document.images.length,cues:JSON.parse(document.querySelector('#pixel-song-cues').textContent),
      start:sample(.05),middle:sample(.70),end:sample(1.2),gap:sample(1.3),repeat:sample(2),reseek:sample(.70)};
  },{actor,shotEnd:board.shots[0].end});
  assert.equal(frames.embedded,true);assert.equal(frames.images,3);assert.deepEqual(external,[]);
  assert.deepEqual(frames.cues.map(o=>[o.id,o.start,o.end,o.text]),[['l1',0,1.3,'一起追纸鸢'],['l2',2,3,'一起追纸鸢']]);
  assert.ok(frames.end.minX>frames.start.minX+120,'the carried sprite travels with the actor');
  assert.ok(frames.middle.covered&&frames.middle.n<frames.start.n,'opaque foreground crosses and occludes the moving prop');
  for(const f of [frames.start,frames.middle,frames.end,frames.gap,frames.repeat]){
    assert.deepEqual(f.back,[20,54,86]);assert.deepEqual(f.front,[46,194,126]);
  }
  assert.deepEqual([frames.start.id,frames.gap.cue,frames.repeat.id,frames.repeat.cue,frames.gap.n,frames.repeat.n],['l1','','l2','一起追纸鸢',0,0]);
  assert.deepEqual(frames.reseek,frames.middle);
  t.diagnostic('独立 HTML：3 个内嵌 PNG，额外请求 0；道具左缘 '+frames.start.minX+' → '+frames.end.minX+'，穿过栏杆时可见像素 '+frames.middle.n+' / '+frames.start.n+'；原词两次出现，中段空白。');
});
