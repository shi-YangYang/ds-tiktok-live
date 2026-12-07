import {chromium} from 'playwright-core';
import {mkdir,rm,readFile,stat} from 'node:fs/promises';
import {join,extname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {videoPath,videoRead} from './video-files.mjs';
import {videoProcess} from './video-resource.mjs';
import {lrcCues,compareLrc} from './video-lrc-source.mjs';
import {findBrowser} from '../live/room.mjs';
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.svg':'image/svg+xml'};
const csp="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'; worker-src 'none'; child-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; media-src 'none'";
export async function inspectVideo(file,paths,{signal}={}){
  const raw=await videoProcess(paths.ffprobe,['-v','error','-show_entries','format=duration:stream=codec_type,width,height','-of','json',file],{signal,timeout:0});
  let info;try{info=JSON.parse(raw);}catch{throw Error('成片探测没有返回有效结果。');}
  const stream=info.streams?.find(x=>x.codec_type==='video'),duration=Number(info.format?.duration);
  if(!stream||!Number.isFinite(duration)||duration<=0)throw Error('没有检测到可播放的视频轨道。');
  return {duration,width:stream.width,height:stream.height,audio:info.streams.some(x=>x.codec_type==='audio')};
}
const sameTime=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6;
function sourceFor(sources,explicit,composedPath){
  if(explicit===undefined&&sources.length===1)return sources[0];
  const chosen=sources.find(s=>s.path===(explicit??composedPath));
  if(!chosen)throw Error('不能确定对应的原始 LRC。请用 sourceLrc 指定本次上传的原件路径。');
  return chosen;
}
// The bytes and optional clip authorization come from the host, not the generated page or tool arguments.
async function verifySong(page,args,output,{sources,clip,paths,audioFile,inputArgs,signal,fps}){
  const tags=await page.locator('head meta[name="pixel-song-contract"]').evaluateAll(nodes=>nodes.map(tag=>tag.content));
  if(!tags.length&&!sources.length)return null;
  let plan;try{if(tags.length===1)plan=JSON.parse(Buffer.from(tags[0],'base64url').toString('utf8'));}catch{}
  if(sources.length&&(plan?.version!==2||typeof plan.lyricsPath!=='string'||!plan.lyricsPath.trim()))
    throw Error('已提供原始 LRC；不能按纯音乐、旧版分镜或普通 HTML 导出。请用 song_compose 重新合成带字幕的页面。');
  if(![1,2].includes(plan?.version)||!sameTime(plan.duration,output.duration)||!args.audio||plan.audio!==args.audio||plan.width!==output.width||plan.height!==output.height)
    throw Error('歌曲合成参数与分镜不符。请使用 song_compose 返回的 renderArgs，不能替换音轨、截短前奏或重设画幅。');
  if(!sources.length)return null;
  const {sourceIn,sourceOut,sourceDuration}=plan;
  if(!Number.isFinite(sourceDuration)||!Number.isFinite(sourceIn)||!Number.isFinite(sourceOut)||sourceIn<0||sourceOut<=sourceIn||sourceOut>sourceDuration+1e-6||!sameTime(sourceOut-sourceIn,output.duration))
    throw Error('原始 LRC 对应的音轨与分镜时间范围不一致。');
  if(clip ? plan.mode!=='clip'||!sameTime(sourceIn,clip.sourceIn)||!sameTime(sourceOut,clip.sourceOut)
          : plan.mode!=='full'||sourceIn!==0||!sameTime(sourceOut,sourceDuration))
    throw Error('字幕锁定的选段没有匹配用户指定的时间范围。未明确选段时必须输出整首、保留前奏。');
  const source=sourceFor(sources,args.sourceLrc,plan.lyricsPath);
  const lists=await page.locator('script#pixel-song-cues[type="application/json"]').allTextContents();
  let cues;try{if(lists.length===1)cues=JSON.parse(lists[0]);}catch{}
  if(!Array.isArray(cues))throw Error('缺少用于实际绘字的 pixel-song-cues 字幕清单。请重新执行 song_compose。');
  const verdict=compareLrc(lrcCues(source.bytes,sourceDuration),cues,{sourceIn,sourceOut});
  if(!verdict.ok)throw Error('没有遵循原始 LRC：'+verdict.issues.slice(0,16).join('；'));
  for(const {start,end} of cues){
    if(Math.ceil(start*fps)/fps>=end)throw Error('原始 LRC '+(sourceIn+start).toFixed(3)+' 秒的字幕短到没有可显示的帧。');
  }
  const probe=await videoProcess(paths.ffprobe,['-v','quiet','-select_streams','a:0','-show_entries','format=duration:stream=duration','-of','json',...inputArgs,audioFile],{signal,timeout:0});
  let info;try{info=JSON.parse(probe);}catch{}
  const track=Number(info?.streams?.[0]?.duration),length=track>0?track:Number(info?.format?.duration);
  if(!Number.isFinite(length)||Math.abs(length-output.duration)>.002)throw Error('实际配乐时长与原始 LRC 的整首或授权选段不符。不能用截短音轨或补静音代替。');
  return {source:source.path,cues};
}
export async function renderVideo(project,args,paths,{signal,onProgress=()=>{},browserPath=findBrowser(),lrcSources=[],lrcClip}={}){
  const {html,audio}=args,duration=Number(args.duration??10),width=Number(args.width??720),height=Number(args.height??1280),fps=12;
  if(!Number.isFinite(duration)||duration<=0||!Number.isSafeInteger(Math.ceil(duration*fps))||![width,height].every(n=>Number.isSafeInteger(n)&&n>0&&n%2===0))throw Error('时长须为有限正数，宽高须为正偶数像素。');
  if(extname(html||'').toLowerCase()!=='.html')throw Error('请提供工程内的 HTML 动画文件。');await videoPath(project,html);
  const audioFile=audio?await videoPath(project,audio):null;
  if(audioFile&&!['.wav','.mp3','.m4a'].includes(extname(audioFile).toLowerCase()))throw Error('配音或配乐格式无效。');
  const audioFormat=audioFile?({'.wav':'wav','.mp3':'mp3','.m4a':'mov'})[extname(audioFile).toLowerCase()]:'';
  const audioInput=['-protocol_whitelist','file,pipe','-f',audioFormat,...(audioFormat==='mov'?['-enable_drefs','0']:[])];
  if(!browserPath)throw Error('请安装 Chrome 或 Edge 后再渲染。');
  const id=randomUUID().slice(0,8),frames=join(project,'.frames-'+id),out='outputs/video-'+id+'.mp4';await mkdir(frames,{mode:0o700});
  const target=await videoPath(project,out,{write:true});let browser,closing;
  const close=()=>closing||(closing=browser?.close().catch(()=>{}));
  const abort=()=>void close();signal?.addEventListener('abort',abort,{once:true});
  try{
    if(signal?.aborted)throw Error('任务已取消。');
    browser=await chromium.launch({executablePath:browserPath,headless:true,chromiumSandbox:true,args:['--disable-background-networking','--disable-extensions','--disable-component-update']});
    if(signal?.aborted)throw Error('任务已取消。');
    const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',acceptDownloads:false,permissions:[]});
    await context.route('**/*',async route=>{
      try{const u=new URL(route.request().url());if(u.origin!=='http://ds-live-video.invalid'||route.request().method()!=='GET')return route.abort();
        const path=decodeURIComponent(u.pathname.slice(1)),type=mime[extname(path).toLowerCase()];if(!type)return route.abort();
        const body=await videoRead(project,path);
        await route.fulfill({status:200,contentType:type,headers:{'Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff'},body});
      }catch{await route.abort().catch(()=>{});}
    });
    await context.routeWebSocket('**/*',ws=>ws.close());
    const page=await context.newPage();context.on('page',p=>{if(p!==page)void p.close();});page.on('dialog',d=>void d.dismiss());
    await page.goto('http://ds-live-video.invalid/'+html.split('/').map(encodeURIComponent).join('/'),{waitUntil:'load',timeout:0});
    const locked=await verifySong(page,args,{duration,width,height},{sources:lrcSources,clip:lrcClip,paths,audioFile,inputArgs:audioInput,signal,fps});
    let cueIndex=0;
    for(let i=0,total=Math.ceil(duration*fps);i<total;i++){
      if(signal?.aborted)throw Error('任务已取消。');
      const t=i/fps;
      while(locked&&cueIndex<locked.cues.length&&locked.cues[cueIndex].end<=t)cueIndex++;
      const cue=locked?.cues[cueIndex],expected=locked?(cue&&cue.start<=t?cue.text:''):null;
      await page.evaluate(async({t,expected})=>{
        for(const a of document.getAnimations()){a.pause();a.currentTime=t*1000;}
        if(typeof window.renderFrame==='function')await window.renderFrame(t);
        if(expected===null)return;
        const el=document.getElementById('lyrics');
        if(!el||el.textContent!==expected||expected&&(!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||!el.getClientRects().length))
          throw Error('成片在 '+t.toFixed(3)+' 秒未按原始 LRC 显示字幕。');
        if(expected){const r=el.getBoundingClientRect();if(r.bottom<=0||r.top>=innerHeight||r.right<=0||r.left>=innerWidth)
          throw Error('成片在 '+t.toFixed(3)+' 秒的字幕超出画面。');}
      },{t,expected});
      await page.screenshot({path:join(frames,String(i).padStart(6,'0')+'.png'),timeout:0});onProgress({stage:'渲染画面',current:i+1,total});
    }
    await close();onProgress({stage:'合成视频',current:0,total:0});
    await videoProcess(paths.ffmpeg,['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-i',join(frames,'%06d.png'),...(audioFile?[...audioInput,'-i',audioFile]:[]),'-map','0:v:0',...(audioFile?['-map','1:a:0','-af','apad','-c:a','aac','-b:a','128k']:[]),'-t',String(duration),'-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-r','24','-movflags','+faststart',target],{signal,timeout:0});
    const media=await inspectVideo(target,paths,{signal});if(Math.abs(media.duration-duration)>.3)throw Error('成片时长与请求不符。');
    return {path:out,bytes:(await stat(target)).size,...media,...(locked?{lyrics:{source:locked.source,cueCount:locked.cues.length}}:{})};
  }catch(e){await rm(target,{force:true});throw e;}
  finally{signal?.removeEventListener('abort',abort);await close();await rm(frames,{recursive:true,force:true});}
}
