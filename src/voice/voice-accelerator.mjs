// Only download() may start a network transfer. A previously requested, already
// cached download can be installed offline once its voice runtime exists.
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const flavors=new Set(['cu126','cu128']);
export function cudaResource({probe,prepare,changed,onReady}){
  let data={phase:probe?'checking':'unavailable',received:0,total:null,detail:''};
  let candidate=null,base=false,checking=null,job=null,closed=false,offlineTried=false,cancellation=0;
  const publish=p=>{data={...data,...p};changed();};
  function start(mode){
    if(job||closed)return;
    const token={cancelled:false,task:null};job=token;
    const install=mode==='install-only';
    publish({phase:install?'installing':'downloading',detail:''});
    const report=o=>{
      if(job!==token||closed||token.cancelled)return;
      if(!['downloading','installing','verifying'].includes(o?.phase)||!valid(o.received)||!valid(o.total)||o.total<1||o.received>o.total)return;
      publish({phase:o.phase,received:o.received,total:o.total,detail:''});
    };
    let task;
    try{task=prepare(candidate,mode,report);token.task=task;}
    catch(e){job=null;publish({phase:'error',detail:e.message||'无法启动 NVIDIA 组件任务。'});return;}
    void task.done.then(result=>{
      if(job!==token||closed)return;
      job=null;
      if(token.cancelled){publish({phase:'available',detail:'下载已取消，可继续。'});return;}
      if(!['ready','downloaded'].includes(result))throw Error('NVIDIA 组件未就绪。');
      publish({phase:result,detail:result==='downloaded'?'组件已下载，等待播音运行环境就绪。':''});
      if(result==='ready')onReady();
      // The runtime may have finished installing while the early download ran.
      if(result==='downloaded'){offlineTried=false;void refresh();}
    }).catch(e=>{
      if(closed||job&&job!==token)return;
      job=null;publish(token.cancelled?{phase:'available',detail:'下载已取消，可继续。'}:
        {phase:'error',detail:e.message||'NVIDIA 组件下载失败，可重试。'});
    });
  }
  function refresh(){
    if(!probe||closed||job)return Promise.resolve(data);
    if(checking)return checking;
    checking=(async()=>{
      const result=await probe();
      if(closed||job)return;
      candidate=flavors.has(result.flavor)?result.flavor:null;base=!!result.baseReady;
      const counts={received:valid(result.received)?result.received:0,total:valid(result.total)&&result.total?result.total:null};
      const previous=data.phase;
      if(result.installed&&candidate){
        publish({phase:'ready',...counts,detail:''});
        if(previous!=='ready')onReady();
      }else if(!candidate)publish({phase:'unavailable',...counts,detail:result.detail||'未检测到兼容的 NVIDIA GPU 或驱动。'});
      else if(previous!=='error'){
        publish({phase:result.downloaded?'downloaded':'available',...counts,
          detail:result.downloaded?'组件已下载，等待播音运行环境就绪。':''});
        if(result.downloaded&&base&&!offlineTried){offlineTried=true;start('install-only');}
      }
    })().catch(()=>{if(!closed&&!job){candidate=null;base=false;publish({phase:'error',detail:'NVIDIA 组件检测失败，可重新检查。'});}})
      .finally(()=>{checking=null;});
    return checking;
  }
  return {
    refresh,
    async download({isCurrent=()=>true}={}){
      if(!probe||!prepare||closed)throw Error('此平台不使用 NVIDIA 下载组件。');
      const intent=cancellation;
      if(!isCurrent())return data;
      if(job?.cancelled)throw Error('正在取消组件任务，请稍后重新选择 GPU。');
      if(job)return data;
      // A click can re-probe the driver / files after a failed attempt, but
      // repeated clicks share one in-flight probe and one installation.
      await refresh();
      if(closed)throw Error('播音已关闭');
      if(intent!==cancellation||!isCurrent())return data;
      if(job?.cancelled)throw Error('正在取消组件任务，请稍后重新选择 GPU。');
      if(job||data.phase==='ready'||data.phase==='downloaded'&&!base)return data;
      if(!candidate)throw Error(data.detail||'未检测到兼容的 NVIDIA 驱动。');
      offlineTried=base;start(base?'prepare':'download-only');
      return data;
    },
    cancel(){
      cancellation++;
      if(job&&!job.cancelled){job.cancelled=true;publish({detail:'正在取消…'});job.task?.stop();}
      return data;
    },
    close(){closed=true;job?.task?.stop();job=null;},
    get state(){return {...data,canDownload:!!candidate&&!!prepare&&!closed};}
  };
}
