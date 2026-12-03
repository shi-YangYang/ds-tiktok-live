import {cudaResource} from './voice-accelerator.mjs';

// Device changes and syntheses share a serial boundary. Downloading the optional
// runtime has its own lifetime; it neither interrupts speech nor selects a GPU.
export function voiceSession({open,changed,platform=process.platform,cpuOnly=false,preference,persist=()=>{},probeCUDA,prepareCUDA}){
  preference=cpuOnly?'cpu':preference??(platform==='win32'?'cpu':'gpu');
  let worker=null,closed=false,tail=Promise.resolve(),fallback=false,detail='',switching=false,revision=0;
  let phase='idle',problem='',voice=null,nativeGPU=null;
  const set=(next,message='')=>{phase=next;problem=message;changed();};
  const ordered=fn=>{const p=tail.then(()=>{if(closed)throw Error('播音已关闭');return fn();});tail=p.catch(()=>{});return p;};
  const retire=async w=>{if(worker===w)worker=null;if(w)await w.stop();};
  const useCPU=()=>{fallback=true;detail='GPU 本次推理失败，已使用 CPU。';};
  const cuda=cudaResource({probe:cpuOnly?null:probeCUDA,prepare:prepareCUDA,changed,
    onReady:()=>{if(preference==='gpu'&&!fallback&&voice?.device==='cpu')queueSwitch();}});
  if(platform==='win32'&&!cpuOnly)queueMicrotask(()=>void cuda.refresh());
  function gpuAvailable(){
    if(cpuOnly)return false;
    return platform==='win32'?cuda.state.phase==='ready':!!nativeGPU;
  }
  function compute(){
    return {platform,preference,actual:voice?.device??null,switching,gpuAvailable:gpuAvailable(),
      detail:cpuOnly?'已由启动配置固定使用 CPU。':detail,cuda:cuda.state};
  }
  const wantCPU=()=>cpuOnly||preference==='cpu'||fallback;
  function lost(w,e){
    if(closed||worker!==w)return;
    worker=null;voice=null;
    if(e.deviceFailure&&!w.forced){
      useCPU();set('loading');
      void ordered(async()=>{await w.stop();await ensure();}).catch(()=>{});
    }else set('error',e.message);
  }
  async function ensure(){
    if(closed)throw Error('播音已关闭');
    if(worker)return worker;
    voice=null;set('loading');
    for(;;){
      let w;
      try{
        w=open(wantCPU(),lost);worker=w;
        const info=await w.ready;
        if(closed)throw Error('播音已关闭');
        if(worker!==w)throw w.error||Error('播音进程已退出');
        voice=info.voice;
        if(typeof info.gpuCapable==='boolean')nativeGPU=info.gpuCapable;
        if(voice.device!=='cpu')nativeGPU=true;
        if(!w.forced&&voice.device==='cpu')detail='GPU 未就绪，当前使用 CPU。';
        set('ready');return w;
      }catch(e){
        await retire(w);
        if(closed)throw e;
        if(w&&!w.forced&&e.deviceFailure){useCPU();continue;}
        voice=null;set('error',e.message);throw e;
      }
    }
  }
  function queueSwitch(){
    const rev=++revision;
    if(!worker&&phase!=='loading'){switching=false;changed();return;}
    switching=true;changed();
    void ordered(async()=>{
      if(rev!==revision)return;
      const forced=wantCPU();
      if(worker&&voice&&worker.forced===forced&&(forced?voice.device==='cpu':voice.device!=='cpu'))return;
      voice=null;set('loading');await retire(worker);await ensure();
    }).catch(e=>{if(!closed&&rev===revision&&phase!=='error')set('error',e.message);})
      .finally(()=>{if(!closed&&rev===revision){switching=false;changed();}});
  }
  return {
    warm:()=>ordered(async()=>{
      if(platform==='win32'&&!cpuOnly)void cuda.refresh(); // local probe / cached install only
      await ensure();return voice;
    }),
    speak:text=>ordered(async()=>{
      let w=await ensure();
      try{return await w.speak(text);}
      catch(e){
        if(closed||w.forced||!e.deviceFailure)throw e;
        useCPU();voice=null;set('loading');await retire(w);
        w=await ensure();return w.speak(text); // same text, one CPU retry
      }
    }),
    setDevice(device){
      if(closed)throw Error('播音已关闭');
      if(!['cpu','gpu'].includes(device))throw Error('推理设备须为 CPU 或 GPU。');
      if(device==='gpu'&&!gpuAvailable())
        throw Error(cpuOnly?'已由启动配置固定使用 CPU。':platform==='win32'?'请先准备 NVIDIA 加速组件和兼容驱动。':'当前没有可用的 GPU。');
      if(!cpuOnly)persist(device); // save first, never claim a change if writing failed
      const mustSwitch=device!==preference||fallback||device==='gpu'&&voice?.device==='cpu';
      preference=device;fallback=false;detail='';
      if(mustSwitch)queueSwitch();else changed();
      return compute();
    },
    async downloadCUDA(){await cuda.download();return compute();},
    cancelCUDA(){cuda.cancel();return compute();},
    refreshCompute:()=>cuda.refresh(),
    close(){closed=true;cuda.close();const w=worker;worker=null;void w?.stop();},
    get state(){return {label:'大肥鱼 · 温柔 C3',phase,problem,voice,compute:compute(),acceleration:fallback?'fallback':''};}
  };
}
