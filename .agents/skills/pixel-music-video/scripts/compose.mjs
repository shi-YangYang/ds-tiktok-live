import {constants} from 'node:fs';
import {copyFile,lstat,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname,join,posix} from 'node:path';
import {songPlan,songCheck} from './song.mjs';
import {paintTransition} from './shot-effects.mjs';
import {pocketActorOptions,paintPocketCast} from './cast-layer.mjs';
import {resolveMetadata,openingCredits} from './opening.mjs';
import {inputFile,mediaArgs,runBinary} from './local.mjs';

import {bindStoryPacks,readStoryPacks} from './story-packs.mjs';
import {makeStoryboard,storyCrop,storyIssues} from './story-stage.mjs';
const storyUsage='story_compose AUDIO LYRICS|--instrumental BOARD.json NEW.html [--clip FROM TO]';
const usage='song_compose AUDIO LYRICS|--instrumental BOARD.json ART.js NEW.html [--clip FROM TO]';
const scriptJSON=value=>JSON.stringify(value).replace(/[<\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
const exists=async path=>{try{await lstat(path);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
function dimensions(board){
  const width=board.width??720,height=board.height??1280;
  if(![width,height].every(v=>Number.isSafeInteger(v)&&v>0&&v%2===0))throw Error('width、height 必须是正偶数。');
  // The export frame and the grid that the artist draws on are independent.
  // Preserve square pixels (and hard edges) when scaling the canvas to video.
  if(board.artGrid!==undefined){
    const {width:pw,height:ph}=board.artGrid??{};
    if(![pw,ph].every(v=>Number.isSafeInteger(v)&&v>0)||
        width%pw!==0||height%ph!==0||width/pw!==height/ph)
      throw Error('artGrid 的 width、height 须为正整数，等比例整数倍放大后须与输出画幅一致。');
    return {width,height,pw,ph};
  }
  // Old boards keep their original grid (~180 px on the short axis).
  let scale=Math.max(1,Math.round(Math.min(width,height)/180));
  while(scale>1&&(width%scale||height%scale))scale--;
  return {width,height,pw:width/scale,ph:height/scale};
}

function page(plan,board,artName,dim,contract,pocketSource,storySource,packs){
  const {width,height,pw,ph}=dim;
  const size=Math.max(12,Math.round(Math.min(width,height)*.055));
  const font='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  const metadata=resolveMetadata(plan,board), credits=openingCredits(plan,metadata).filter(c=>!storySource||plan.credits?.length||c.text!==metadata.title);
  // The bottom layer stays pixelated. Caption glyphs are drawn at export resolution.
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="pixel-song-contract" content="${contract}">
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#101321}
canvas{width:100%;height:100%;display:block;image-rendering:pixelated}
#lyrics,#credits{position:absolute;bottom:10%;left:8%;right:8%;margin:0 auto;width:fit-content;max-width:84%;padding:.12em .48em;text-align:center;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.35;letter-spacing:.025em;color:white;background:rgba(8,12,24,.82);text-shadow:0 1px 2px black;border-radius:.16em;font:650 ${size}px/1.35 ${font};pointer-events:none}
#credits{bottom:8%;background:rgba(8,12,24,.70);font-size:${Math.max(12,Math.round(size*.8))}px}
#lyrics[data-singer]:before{content:attr(data-singer);display:inline-block;vertical-align:.08em;margin-right:.6em;font-size:.7em;color:var(--singer);border:1px solid currentColor;border-radius:.18em;padding:0 .25em}
#lyrics:empty,#credits:empty{display:none}
</style></head><body><canvas id="art" width="${pw}" height="${ph}"></canvas>${packs?.markup??''}<p id="lyrics"></p><p id="credits"></p>
<script id="pixel-song-cues" type="application/json">${scriptJSON(plan.captions)}</script>
<script id="pixel-song-credits" type="application/json">${scriptJSON(credits)}</script>
${artName?'<script src="./'+encodeURIComponent(artName)+'"></script>':''}
<script>
(()=>{
  const shots=${scriptJSON(board.shots)}, cues=JSON.parse(document.getElementById('pixel-song-cues').textContent);
  const el=document.getElementById('lyrics'),cv=document.getElementById('art'),ctx=cv.getContext('2d');
  const credits=JSON.parse(document.getElementById('pixel-song-credits').textContent),creditEl=document.getElementById('credits');
  const opening=${scriptJSON(board.opening??null)}, metadata=Object.freeze(${scriptJSON(metadata)});
  ${pocketSource?`${pocketSource}
  const pocketKit=window.PocketCast, cast=new Map(${scriptJSON(Object.entries(board.cast))});
  ${pocketActorOptions.toString()}
  ${paintPocketCast.toString()}`:''}
  ${storySource?`${storySource}
  ${storyCrop.toString()}
  ${bindStoryPacks.toString()}
  ${makeStoryboard.toString()}
  const drawStory=makeStoryboard(bindStoryPacks(window.StorySets,${scriptJSON(packs?.maps??{})}),pocketKit,cast,paintPocketCast,pocketActorOptions);
  const singers=new Map(${scriptJSON(Object.entries(board.singers??{}))}), cueSingers=new Map(${scriptJSON(Object.entries(board.cueSingers??{}))});`:''}
  let shown;
  function at(rows,t){
    let a=0,b=rows.length;while(a<b){const m=Math.floor((a+b)/2);if(rows[m].start<=t)a=m+1;else b=m;}
    const row=rows[a-1];return row&&t<row.end?row:null;
  }
  // Paint only artwork into layers. Captions and credits must not inherit the dissolve.
  function paint(ctx,t,shot){
    const beat=opening&&at(opening.beats,t);
    let titled=false;
    const intro=beat?{phase:beat.phase,beat,elapsed:t-beat.start,progress:(t-beat.start)/(beat.end-beat.start),metadata,
      drawTitle(x,y,{size=12,color='#ffe5a4',align='center',baseline='alphabetic',maxWidth}={},surface=ctx){
        if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(size)||size<1||(maxWidth!==undefined&&(!Number.isFinite(maxWidth)||maxWidth<1)))throw Error('drawTitle：请给出原生画布中的位置和可读字号。');
        surface.save();try{
          surface.font='bold '+size+'px "Songti SC","STSong","SimSun","Noto Serif CJK SC",serif';surface.fillStyle=color;surface.textAlign=align;surface.textBaseline=baseline;
          if(maxWidth===undefined)surface.fillText(metadata.title,x,y);else surface.fillText(metadata.title,x,y,maxWidth);
          titled=true;
        }finally{surface.restore();}
      }}:null;
    ${!storySource?"if(typeof window.drawArt!=='function')throw Error('ART.js 必须定义 window.drawArt(ctx,t,shot)');":''}
    ctx.save();try{
      ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height);ctx.imageSmoothingEnabled=false;
      if(shot){
        ${storySource?'drawStory(ctx,t,shot,intro);':pocketSource?`// Isolate any transform/clip/opacity left by the scenery; actors are screen-space.
        ctx.save();try{window.drawArt(ctx,t,shot,intro);}finally{ctx.restore();}
        paintPocketCast(ctx,pocketKit,cast,shot,t);
        if(typeof window.drawForeground==='function')window.drawForeground(ctx,t,shot,intro);`:
          'window.drawArt(ctx,t,shot,intro);'}
      }
      if(beat&&(beat.phase==='prop'||beat.phase==='compact')&&!titled)throw Error('片头道具题名未绘制：'+t.toFixed(3)+'s，请在绘制道具的位置调用 intro.drawTitle(x,y,样式)。');
    }finally{ctx.restore();}
  }
  const shotIndex=new Map(shots.map((s,i)=>[s,i]));
  function newLayer(){
    const layer=document.createElement('canvas');layer.width=cv.width;layer.height=cv.height;
    return layer.getContext('2d');
  }
  ${paintTransition.toString()}
  let layers;
  window.renderFrame=t=>{
    const shot=at(shots,t),cue=at(cues,t);
    const credit=cue?null:at(credits,t);creditEl.textContent=credit?credit.text:'';
    if(shot?.transitionIn&&t<shot.start+shot.transitionIn.duration){
      layers??=[newLayer(),newLayer()];
      const prev=shots[shotIndex.get(shot)-1],last=Math.max(prev.start,(Math.ceil(prev.end*12)-1)/12);
      paint(layers[0],last,prev);paint(layers[1],t,shot);
      const incoming=(t-shot.start)/shot.transitionIn.duration;
      paintTransition(ctx,layers[0].canvas,layers[1].canvas,shot.transitionIn,incoming);
    }else paint(ctx,t,shot);
    if(shown!==cue){shown=cue;el.textContent=cue?cue.text:'';el.dataset.cue=cue?cue.id:'';
      
      ${storySource?`const singer=cue&&singers.get(cueSingers.get(cue.id));
      if(singer){el.dataset.singer=singer.label;el.style.setProperty('--singer',singer.color);}else delete el.dataset.singer;`:''}
      if(cue){let px=${size};el.style.fontSize=px+'px';
        while(el.offsetHeight>innerHeight*.48&&px>12){px--;el.style.fontSize=px+'px';}
        if(el.offsetHeight>innerHeight*.48)throw Error('此句字幕过长，请按演唱时间拆行：'+cue.id);
      }
    }
  };
})();
</script></body></html>\n`;
}

export const songCompose=args=>compose(args,false);
export const storyCompose=args=>compose(args,true);
async function compose(args,story){
  const count=story?4:5;
  if((args.length!==count&&args.length!==count+3)||(args.length>count&&args[count]!=='--clip'))throw Error('用法：'+(story?storyUsage:usage));
  const [audio,lyrics,boardPath]=args, artPath=story?null:args[3], html=args[count-1],range=args.slice(count);
  const anchor=story?boardPath:artPath,art=await inputFile(anchor);
  const name=posix.basename(html),parent=posix.dirname(html);
  // A vetted existing parent (the art file's folder) and a new exclusive output
  // leaf avoid traversal, symlink outputs, accidental replacement and shell quoting.
  if(!anchor.toLowerCase().endsWith(story?'.json':'.js')||parent!==posix.dirname(anchor)||
     !/^[^./\\:\x00-\x1f<>|"?*][^/\\:\x00-\x1f<>|"?*]*\.html$/iu.test(name)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])([ .]|$)/i.test(name)||
     html!==posix.join(parent,name))throw Error('输出须为与 '+(story?'BOARD.json':'ART.js')+' 同目录的新 .html，路径使用工程相对路径。');
  const board=JSON.parse((await readFile(await inputFile(boardPath),'utf8')).replace(/^\uFEFF/,''));
  const dim=dimensions(board),plan=await songPlan([audio,lyrics,...range]),check=await songCheck(plan,board);
  if(!check.ok)throw Error('分镜与歌曲不符：'+check.issues.join('；'));
  if(story){const issues=storyIssues(board,plan,dim);if(issues.length)throw Error('布景分镜无效：'+issues.join('；'));}
  const dir=dirname(art),dst=join(dir,name),wav=name.slice(0,-5)+'-clip.wav',part=join(dir,wav);
  if(await exists(dst)||(range.length&&await exists(part)))throw Error('输出已存在；请选择新的文件名，旧成片不会被覆盖。');
  const renderArgs={html,audio:range.length?posix.join(parent,wav):audio,duration:plan.duration,width:dim.width,height:dim.height};
  const contract=Buffer.from(JSON.stringify({version:2,audio:renderArgs.audio,sourceAudio:plan.audio,lyricsPath:plan.lyricsPath,mode:plan.mode,sourceIn:plan.sourceIn,sourceOut:plan.sourceOut,sourceDuration:plan.sourceDuration,duration:renderArgs.duration,width:dim.width,height:dim.height}),'utf8').toString('base64url');
  const pocket=board.castStyle==='pocket'?await readFile(new URL('../assets/pocket-cast.js',import.meta.url),'utf8'):'';
  const scenery=story?await readFile(new URL('../assets/story-sets.js',import.meta.url),'utf8'):'';
  const markup=page(plan,board,story?null:posix.basename(artPath),dim,contract,pocket,scenery,story?await readStoryPacks(board):null);
  const temp=await mkdtemp(join(dir,'.compose-'));let copiedAudio=false;
  try{
    await writeFile(join(temp,'scene.html'),markup,{flag:'wx',mode:0o600});
    if(range.length){
      const src=await inputFile(audio),tmpAudio=join(temp,'clip.wav');
      await runBinary('ffmpeg',['-nostdin','-v','error','-n',...mediaArgs(src),'-map','0:a:0','-af',
        'asetpts=N/SR/TB,atrim=start='+plan.sourceIn+':end='+plan.sourceOut+',asetpts=N/SR/TB','-c:a','pcm_s16le',tmpAudio]);
      const media=JSON.parse(await runBinary('ffprobe',['-v','error','-select_streams','a:0','-show_entries','stream=sample_rate,duration','-of','json',...mediaArgs(tmpAudio)]));
      const s=media.streams?.[0],actual=Number(s?.duration),rate=Number(s?.sample_rate);
      if(!Number.isFinite(actual)||!(rate>0)||Math.abs(actual-plan.duration)>(1/rate+1e-6))throw Error('解码选段时长与计划不符；未补静音，请核对音源实际范围。');
      await copyFile(tmpAudio,part,constants.COPYFILE_EXCL);copiedAudio=true;
    }
    await copyFile(join(temp,'scene.html'),dst,constants.COPYFILE_EXCL);
  }catch(e){if(copiedAudio)await rm(part,{force:true});throw e;}
  finally{await rm(temp,{recursive:true,force:true});}
  return {renderArgs,captionCount:plan.captions.length,sourceIn:plan.sourceIn,sourceOut:plan.sourceOut,mode:plan.mode};
}
