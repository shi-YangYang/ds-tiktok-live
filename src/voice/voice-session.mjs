import {cudaResource} from './voice-accelerator.mjs';

// Device changes and syntheses share a serial boundary. Downloading the optional
// runtime never interrupts speech. Only a device selection requests a download
// and opts into switching automatically once that resource is ready.
export function voiceSession({open,changed,platform=process.platform,cpuOnly=false,preference,persist=()=>{},probeCUDA,prepareCUDA}){
  preference=cpuOnly?'cpu':preference??(platform==='win32'?'cpu':'gpu');
  let worker=null,closed=false,tail=Promise.resolve(),fallback=false,detail='',switching=false,revision=0;
  let phase='idle',problem='',voice=null,nativeGPU=null,selection=0,gpuRequest=null;
  const set=(next,message='')=>{phase=next;problem=message;changed();};
  const ordered=fn=>{const p=tail.then(()=>{if(closed)throw Error('播音已关闭');return fn();});tail=p.catch(()=>{});return p;};
  const retire=async w=>{if(worker===w)worker=null;if(w)await w.stop();};
  const useCPU=()=>{fallback=true;detail='GPU 本次推理失败，已使用 CPU。';};
  const cuda=cudaResource({probe:cpuOnly?null:probeCUDA,prepare:prepareCUDA,changed,
    onReady:()=>{
      // A forced CPU worker may still be awaiting ready, before voice exists.
      // Queue behind its current turn so installation cannot strand it on CPU.
      if(preference==='gpu'&&!fallback&&(worker?.forced||voice?.device==='cpu'))queueSwitch();
    }});
  if(platform==='win32'&&!cpuOnly)queueMicrotask(()=>void cuda.refresh());
  function gpuAvailable(){
    if(cpuOnly)return false;
    return platform==='win32'?cuda.state.phase==='ready':!!nativeGPU;
  }
  function compute(){
    const available=gpuAvailable(),pending=platform==='win32'&&preference==='gpu'&&!available;
    const preparing=['downloading','installing','verifying','downloaded'].includes(cuda.state.phase);
    return {platform,preference,actual:voice?.device??null,switching,gpuAvailable:available,
      gpuSelectable:!cpuOnly&&(platform==='win32'?available||cuda.state.canDownload:available),
      detail:cpuOnly?'已由启动配置固定使用 CPU。':pending?(preparing?'正在准备显卡组件，暂用 CPU。':'显卡组件未就绪，暂用 CPU。'):detail,cuda:cuda.state};
  }
  const wantCPU=()=>cpuOnly||preference==='cpu'||fallback||(platform==='win32'&&!gpuAvailable());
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
      if(device==='gpu'&&cpuOnly)throw Error('已由启动配置固定使用 CPU。');
      if(device==='gpu'&&platform!=='win32'&&!gpuAvailable())throw Error('当前没有可用的 GPU。');
      if(device==='gpu'&&platform==='win32'&&!gpuAvailable()){
        // Repeated selections share one request. A CPU selection while the
        // driver's async probe is pending must prevent even the first download.
        if(gpuRequest)return gpuRequest.promise;
        const request={id:++selection,promise:null};
        const current=()=>!closed&&selection===request.id;
        gpuRequest=request;
        request.promise=(async()=>{
          const resource=await cuda.download({isCurrent:current});
          if(!current())return compute();
          if(resource.phase==='error')throw Error(resource.detail||'显卡组件准备失败，请重试。');
          try{persist('gpu');}catch(e){cuda.cancel();throw e;}
          preference='gpu';fallback=false;detail='';
          // A cached/instant installation may have completed before preference
          // was set, so do not depend exclusively on its onReady callback.
          if(gpuAvailable())queueSwitch();else changed();
          return compute();
        })().finally(()=>{if(gpuRequest===request)gpuRequest=null;});
        return request.promise;
      }
      if(!cpuOnly)persist(device); // save first, never claim a change if writing failed
      selection++;gpuRequest=null;
      if(device==='cpu')cuda.cancel();
      const mustSwitch=device!==preference||fallback||device==='gpu'&&voice?.device==='cpu';
      preference=device;fallback=false;detail='';
      if(mustSwitch)queueSwitch();else changed();
      return compute();
    },
    async downloadCUDA(){await cuda.download();return compute();},
    cancelCUDA(){
      if(preference==='gpu')return this.setDevice('cpu');
      selection++;gpuRequest=null;cuda.cancel();changed();return compute();
    },
    refreshCompute:()=>cuda.refresh(),
    close(){closed=true;selection++;gpuRequest=null;cuda.close();const w=worker;worker=null;void w?.stop();},
    get state(){return {label:'大肥鱼 · 温柔 C3',phase,problem,voice,compute:compute(),acceleration:fallback?'fallback':''};}
  };
}
