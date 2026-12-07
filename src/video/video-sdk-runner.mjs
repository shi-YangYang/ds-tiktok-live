// Separate modern-Node process. The desktop's Node 22 service is not upgraded.
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {videoPublicText} from './video-chat.mjs';
import {sdkTraceObserver} from '../agent/studio-trace.mjs';
import {studioNativeRuntime} from '../agent/studio-native.mjs';
const emit=value=>process.stdout.write('DS_VIDEO '+JSON.stringify(value)+'\n');
// The pinned SDK does not set windowsHide on its nested Node process.
// Keep this override inside this one worker, before importing the SDK.
if(process.platform==='win32'){const spawn=childProcess.spawn;childProcess.spawn=(command,args,options)=>spawn(command,args,{...options,windowsHide:true});syncBuiltinESMExports();}
let harness,studio,stopping=false,finished=false;
async function stop(){if(stopping)return;stopping=true;studio?.close();try{await harness?.close();}finally{if(!finished)emit({type:'cancelled'});process.exit(0);}}
process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());
const input=createInterface({input:process.stdin});input.once('close',()=>{if(!finished)void stop();});
input.once('line',async line=>{
  try{
    const c=JSON.parse(line),{DeepSeekHarness}=await import(pathToFileURL(c.paths.sdk));
    const env={...c.env,DSH_HOME:c.home,DSH_AGENTS_HOME:c.home,DS_LIVE_BRIDGE:c.bridge,DS_LIVE_BRIDGE_TOKEN:c.token,DS_LIVE_MODEL_TOKEN:c.token};
    const trace=c.studio===true?sdkTraceObserver(c.sessionId,emit):null;
    if(c.studio===true){
      studio=studioNativeRuntime(c,emit);
      env.DS_LIVE_ROOT_SESSION=c.sessionId;env.DS_LIVE_SDK_ENTRY=c.paths.sdk;
      env.DSH_TELEMETRY_DISABLED='1';
      input.on('line',line=>{let reply;try{reply=JSON.parse(line);}catch{return;}studio.receive(reply);});
    }
    // Omit requestTimeoutMs: this SDK version waits without a task-wide deadline.
    // Startup timeout and explicit shutdown/cancellation remain enabled.
    harness=new DeepSeekHarness({profile:'sdk-minimal',dshBin:c.paths.cli,processCwd:c.project,cwd:c.project,dshHome:c.home,patches:[...(c.studio?c.bundlePatches||[]:[]),c.patch],env,
      provider:'ds-live',model:c.model,initializeTimeoutMs:45000,...studio?.options});
    studio?.install(harness);
    await harness.start();if(c.resume)await harness.resumeSession(c.sessionId,studio?{permissionMode:c.permissionPreset}:{});emit({type:'ready'});
    const result=await harness.run(c.prompt,{sessionId:c.sessionId,timeZone:'Asia/Shanghai',onNotification:n=>{
      studio?.observe(n);trace?.(n);
      if(n.method==='session.event'){
        const e=n.params.event||n.params;const type=e.type||e.event?.type||'';
        // Expose public assistant text only, not reasoning, arguments or raw results.
        const rootSession=!studio||n.params.sessionId===c.sessionId;
        if(rootSession&&type==='user/message')emit({type:'session'});
        const text=rootSession&&videoPublicText(e);if(text)emit({type:'message',id:e.data?.message?.id||e.message?.id||String(e.seq),text});
        if(/tool|assistant|agent/.test(type))emit({type:'event',event:String(type).slice(0,100),...(type==='tool/call'?{name:String(e.name||e.data?.name||'').slice(0,100)}:{})});
      }
    }});
    studio?.close();await harness.close();finished=true;emit({type:'result',text:result.finalResponse,finishReason:result.finishReason});input.close();
  }catch(e){studio?.close();await harness?.close().catch(()=>{});finished=true;emit({type:'error',error:String(e.message).slice(0,1500)});input.close();process.exitCode=1;}
});
