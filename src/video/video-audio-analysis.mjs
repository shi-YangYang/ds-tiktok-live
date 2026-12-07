import {spawn} from 'node:child_process';
import {extname} from 'node:path';
import {videoPath} from './video-files.mjs';
import {videoProcess} from './video-resource.mjs';

// Keep every event for short/sparse tracks. When the report fills, pick the
// strongest event in each time bucket, rather than dropping the second half.
function eventSummary(duration,limit) {
  let exact=[],count=0;
  const buckets=new Map();
  return {
    add(start,weight,value) {
      count++;
      if(exact){if(count<=limit)exact.push(value);else exact=null;}
      const key=Math.min(limit-1,Math.floor(start/duration*limit));
      if(!buckets.has(key)||buckets.get(key).weight<weight)buckets.set(key,{weight,value});
    },
    get count(){return count;},
    values:()=>exact??Array.from(buckets.values(),e=>e.value)
  };
}

const sampleRate=8000, frameSize=80; // 10 ms windows
const round=t=>Math.round(t*10000)/10000;
function meter(duration) {
  const energyWindowSeconds=Math.max(1,Math.ceil(duration/96)),energy=[];
  const peaks=eventSummary(duration,384),pauses=eventSummary(duration,48);
  let samples=0,frameSamples=0,squared=0,quietStart=null;
  // Positive RMS change against a short envelope, gated by recent activity.
  const history=new Float64Array(30);
  let index=0,histSum=0,floor=0,leftRise=0,previous=null,lastPeak=-1;
  const testPeak=right=>{
    if(previous && previous.rise>previous.threshold && previous.rise>leftRise &&
        previous.rise>=right && previous.start-lastPeak>=0.15){
      peaks.add(previous.start,previous.rise,round(previous.start));lastPeak=previous.start;
    }
  };
  const closeQuiet=end=>{
    if(quietStart!==null && end-quietStart>=0.25)pauses.add(quietStart,end-quietStart,{start:round(quietStart),end:round(end)});
    quietStart=null;
  };
  const finishFrame=()=>{
    const start=(samples-frameSamples)/sampleRate,rms=Math.sqrt(squared/frameSamples);
    const slot=Math.min(95,Math.floor(start/energyWindowSeconds)),row=energy[slot]??={start:slot*energyWindowSeconds,sum:0,n:0};
    row.n+=frameSamples;row.sum+=squared;
    if(rms<=0.008){quietStart??=start;}else closeQuiet(start);
    const rise=Math.max(0,rms-floor);floor+=0.12*(rms-floor);
    testPeak(rise);leftRise=previous?.rise??0;
    previous={start,rise,threshold:Math.max(.007,1.7*histSum/(Math.min(index,history.length)||1))};
    const j=index++%history.length;histSum+=rise-history[j];history[j]=rise;
    frameSamples=0;squared=0;
  };
  return {
    sample(v){samples++;squared+=v*v;if(++frameSamples===frameSize)finishFrame();},
    report(){
      if(!samples)throw Error('没有解码到音频采样。');
      if(frameSamples)finishFrame();testPeak(0);
      const end=samples/sampleRate;closeQuiet(end);
      return {duration:round(end),onsets:peaks.values(),onsetCount:peaks.count,energyWindowSeconds,
        energy:energy.map(row=>({start:row.start,end:round(row.start+row.n/sampleRate),rms:round(Math.sqrt(row.sum/row.n))})),
        quietRegions:pauses.values(),quietRegionCount:pauses.count};
    }
  };
}

// Read-only analysis. Only PCM is streamed back; no material leaves the machine.
export async function analyzeVideoAudio(project,{audio},paths,{signal}={}) {
  if(signal?.aborted)throw Error('任务已取消。');
  const file=await videoPath(project,audio);
  const demux={'.wav':'wav','.mp3':'mp3','.m4a':'mov'}[extname(file).toLowerCase()];
  if(!demux)throw Error('听歌工具仅接受工程内的 WAV、MP3 或 M4A。');
  const input=['-protocol_whitelist','file','-f',demux,...(demux==='mov'?['-enable_drefs','0']:[]),'-i',file];
  const raw=await videoProcess(paths.ffprobe,['-v','error',...input,'-select_streams','a:0','-show_entries','stream=codec_type,duration:format=duration','-of','json'],{signal,timeout:0});
  const info=JSON.parse(raw),stream=info.streams?.[0],duration=Number(stream?.duration)>0?Number(stream.duration):Number(info.format?.duration);
  if(stream?.codec_type!=='audio'||!Number.isFinite(duration)||duration<=0)throw Error('未检测到有效音轨或时长。');
  if(signal?.aborted)throw Error('任务已取消。');
  const child=spawn(paths.ffmpeg,['-nostdin','-v','error','-xerror',...input,'-map','0:a:0','-ac','1','-ar',String(sampleRate),'-f','s16le','-c:a','pcm_s16le','pipe:1'],
    {windowsHide:true,stdio:['ignore','pipe','pipe'],signal,killSignal:'SIGKILL'});
  const measured=meter(duration);let odd=-1,failed,tail='';
  child.stderr.on('data',b=>{tail=(tail+b.toString()).slice(-600);});
  const closed=new Promise(resolve=>{
    child.once('error',e=>{failed=e;});child.once('close',resolve);
  });
  try{
    for await(const b of child.stdout){
      let i=0;
      if(odd>=0 && b.length){measured.sample(((odd|b[0]<<8)<<16>>16)/32768);odd=-1;i=1;}
      for(;i+1<b.length;i+=2)measured.sample(b.readInt16LE(i)/32768);
      if(i<b.length)odd=b[i];
    }
    const code=await closed;
    if(signal?.aborted)throw Error('任务已取消。');
    if(failed)throw failed;
    if(code!==0||odd>=0)throw Error('音频解码失败：'+(tail.trim()||String(code)));
    return {audio,...measured.report()};
  }finally{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');await closed;}
}
