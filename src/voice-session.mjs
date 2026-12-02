// One model per session and one complete WAV per turn. Model replacement,
// optional CUDA promotion and syntheses all use the same serial boundary.
export function voiceSession({open,prepare,changed,cpuOnly=false}){
  let worker=null,helper=null,closed=false,tail=Promise.resolve(),forced=cpuOnly,tried=false;
  let phase='idle',problem='',voice=null,acceleration='',candidate=null;
  const set=(next,message='')=>{phase=next;problem=message;changed();};
  const ordered=fn=>{const p=tail.then(()=>{if(closed)throw Error('播音已关闭');return fn();});tail=p.catch(()=>{});return p;};
  const retire=async w=>{if(worker===w)worker=null;if(w)await w.stop();};
  const useCPU=()=>{forced=true;acceleration='fallback';};
  function lost(w,e){
    if(closed||worker!==w)return;
    worker=null;voice=null;
    if(e.deviceFailure&&!w.forced){
      useCPU();set('loading');
      void ordered(async()=>{await w.stop();await ensure();}).catch(()=>{});
    }else set('error',e.message);
  }
  function maybePrepare(flavor){
    if(!flavor||!prepare||forced||tried||closed)return;
    tried=true;
    try{helper=prepare(flavor);}catch{acceleration='unavailable';changed();return;}
    const task=helper;acceleration='preparing';changed();
    void task.done.then(ok=>{
      if(closed||helper!==task)return;
      helper=null;
      if(!ok){acceleration='unavailable';changed();return;}
      // The wheels were installed beside the running CPU process. Wait for
      // every previously accepted utterance before unloading that process.
      return ordered(async()=>{
        if(forced||voice?.device!=='cpu')return;
        acceleration='';voice=null;set('loading');await retire(worker);await ensure();
      });
    }).catch(()=>{if(!closed&&helper===task){helper=null;acceleration='unavailable';changed();}});
  }
  async function ensure(){
    if(closed)throw Error('播音已关闭');
    if(worker)return worker;
    voice=null;set('loading');
    for(;;){
      let w;
      try{
        w=open(forced,lost);worker=w;
        const info=await w.ready;
        if(closed)throw Error('播音已关闭');
        if(worker!==w)throw w.error||Error('播音进程已退出');
        voice=info.voice;candidate=info.prepareCUDA;set('ready');maybePrepare(candidate);return w;
      }catch(e){
        await retire(w);
        if(closed)throw e;
        if(w&&!w.forced&&e.deviceFailure){useCPU();continue;}
        voice=null;set('error',e.message);throw e;
      }
    }
  }
  return {
    warm:({retryAcceleration=false}={})=>ordered(async()=>{
      await ensure();
      if(retryAcceleration&&acceleration==='unavailable'){tried=false;maybePrepare(candidate);}
      return voice;
    }),
    speak:text=>ordered(async()=>{
      let w=await ensure();
      try{return await w.speak(text);}
      catch(e){
        if(closed||w.forced||!e.deviceFailure)throw e;
        useCPU();voice=null;set('loading');await retire(w);
        // Retry the *same text* once, with CUDA hidden before importing torch.
        w=await ensure();return w.speak(text);
      }
    }),
    close(){closed=true;helper?.stop();helper=null;const w=worker;worker=null;void w?.stop();},
    get state(){return {label:'大肥鱼 · 温柔 C3',phase,problem,voice,acceleration};}
  };
}
