import {chromium} from 'playwright-core';
import {mkdir,rm,readFile,stat} from 'node:fs/promises';
import {join,extname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {videoPath,videoRead} from './video-files.mjs';
import {videoProcess} from './video-resource.mjs';
import {findBrowser} from './room.mjs';
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.svg':'image/svg+xml'};
const csp="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'; worker-src 'none'; child-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; media-src 'none'";
export async function inspectVideo(file,paths,{signal}={}){
  const raw=await videoProcess(paths.ffprobe,['-v','error','-show_entries','format=duration:stream=codec_type,width,height','-of','json',file],{signal,timeout:30000});
  let info;try{info=JSON.parse(raw);}catch{throw Error('成片探测没有返回有效结果。');}
  const stream=info.streams?.find(x=>x.codec_type==='video'),duration=Number(info.format?.duration);
  if(!stream||!Number.isFinite(duration)||duration<=0)throw Error('没有检测到可播放的视频轨道。');
  return {duration,width:stream.width,height:stream.height,audio:info.streams.some(x=>x.codec_type==='audio')};
}
export async function renderVideo(project,args,paths,{signal,onProgress=()=>{},browserPath=findBrowser()}={}){
  const {html,audio}=args,duration=Number(args.duration??10),width=Number(args.width??720),height=Number(args.height??1280),fps=12;
  if(!Number.isFinite(duration)||duration<1||duration>60||![360,480,720,1080].includes(width)||![360,480,640,720,854,1280,1920].includes(height)||width*height>1080*1920)throw Error('视频须为 1–60 秒、最大 1080×1920。');
  if(extname(html||'').toLowerCase()!=='.html')throw Error('请提供工程内的 HTML 动画文件。');await videoPath(project,html);
  const audioFile=audio?await videoPath(project,audio):null;
  if(audioFile&&!['.wav','.mp3','.m4a'].includes(extname(audioFile).toLowerCase()))throw Error('配音或配乐格式无效。');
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
        const body=await videoRead(project,path,8*1024*1024);
        await route.fulfill({status:200,contentType:type,headers:{'Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff'},body});
      }catch{await route.abort().catch(()=>{});}
    });
    await context.routeWebSocket('**/*',ws=>ws.close());
    const page=await context.newPage();context.on('page',p=>{if(p!==page)void p.close();});page.on('dialog',d=>void d.dismiss());
    await page.goto('http://ds-live-video.invalid/'+html.split('/').map(encodeURIComponent).join('/'),{waitUntil:'load',timeout:20000});
    for(let i=0,total=Math.ceil(duration*fps);i<total;i++){
      if(signal?.aborted)throw Error('任务已取消。');
      await page.evaluate(t=>{for(const a of document.getAnimations()){a.pause();a.currentTime=t*1000;}if(typeof window.renderFrame==='function')window.renderFrame(t);},i/fps);
      await page.screenshot({path:join(frames,String(i).padStart(6,'0')+'.png'),timeout:15000});onProgress({stage:'渲染画面',current:i+1,total});
    }
    await close();onProgress({stage:'合成视频',current:0,total:0});
    const audioFormat=audioFile?({'.wav':'wav','.mp3':'mp3','.m4a':'mov'})[extname(audioFile).toLowerCase()]:'';
    await videoProcess(paths.ffmpeg,['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-i',join(frames,'%06d.png'),...(audioFile?['-protocol_whitelist','file,pipe','-f',audioFormat,...(audioFormat==='mov'?['-enable_drefs','0']:[]),'-i',audioFile]:[]),'-map','0:v:0',...(audioFile?['-map','1:a:0','-af','apad','-c:a','aac','-b:a','128k']:[]),'-t',String(duration),'-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-r','24','-movflags','+faststart',target],{signal,timeout:5*60*1000});
    const media=await inspectVideo(target,paths,{signal});if(Math.abs(media.duration-duration)>.3)throw Error('成片时长与请求不符。');
    return {path:out,bytes:(await stat(target)).size,...media};
  }catch(e){await rm(target,{force:true});throw e;}
  finally{signal?.removeEventListener('abort',abort);await close();await rm(frames,{recursive:true,force:true});}
}
