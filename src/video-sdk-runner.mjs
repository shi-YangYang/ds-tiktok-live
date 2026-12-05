// Separate modern-Node process. The desktop's Node 22 service is not upgraded.
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {videoEnvironment} from './video-resource.mjs';
const emit=value=>process.stdout.write('DS_VIDEO '+JSON.stringify(value)+'\n');
// The pinned SDK does not set windowsHide on its nested Node process.
// Keep this override inside this one worker, before importing the SDK.
if(process.platform==='win32'){const spawn=childProcess.spawn;childProcess.spawn=(command,args,options)=>spawn(command,args,{...options,windowsHide:true});syncBuiltinESMExports();}
let harness,stopping=false,finished=false;
async function stop(){if(stopping)return;stopping=true;try{await harness?.close();}finally{if(!finished)emit({type:'cancelled'});process.exit(0);}}
process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());
const input=createInterface({input:process.stdin});input.once('close',()=>{if(!finished)void stop();});
input.once('line',async line=>{
  try{
    const c=JSON.parse(line),{DeepSeekHarness}=await import(pathToFileURL(c.paths.sdk));
    const env={...videoEnvironment(c.home,c.paths.bin),DSH_HOME:c.home,DSH_AGENTS_HOME:c.home,DS_LIVE_BRIDGE:c.bridge,DS_LIVE_BRIDGE_TOKEN:c.token,DS_LIVE_MODEL_TOKEN:c.token};
    // Omit requestTimeoutMs: this SDK version waits without a task-wide deadline.
    // Startup timeout and explicit shutdown/cancellation remain enabled.
    harness=new DeepSeekHarness({profile:'sdk-minimal',dshBin:c.paths.cli,processCwd:c.project,cwd:c.project,dshHome:c.home,patches:[c.patch],env,
      provider:'ds-live',model:c.model,maxTokens:8192,initializeTimeoutMs:45000});
    await harness.start();emit({type:'ready'});
    const result=await harness.run(c.prompt,{timeZone:'Asia/Shanghai',onNotification:n=>{
      if(n.method==='session.event'){
        const e=n.params.event||n.params;const type=e.type||e.event?.type||'';
        // Only structural status leaves the SDK; never dump whole prompts, headers or tool payloads.
        if(/tool|assistant|agent/.test(type))emit({type:'event',event:String(type).slice(0,100)});
      }
    }});
    await harness.close();finished=true;emit({type:'result',text:result.finalResponse,finishReason:result.finishReason});input.close();
  }catch(e){await harness?.close().catch(()=>{});finished=true;emit({type:'error',error:String(e.message).slice(0,1500)});input.close();process.exitCode=1;}
});
