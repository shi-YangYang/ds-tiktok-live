// Obtain the actual platform/model-visible defaults from the installed SDK. The
// reference does not import any studio plugin, catalogue, preset or registry.
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {videoEnvironment,videoRuntimePaths} from '../../src/video/video-resource.mjs';
import {makeVideoBridge} from '../../src/video/video-bridge.mjs';

export async function officialSdkTools(engine){
  const home=await mkdtemp(join(tmpdir(),'dsh-registry-reference-')),cwd=join(home,'project'),paths=videoRuntimePaths(engine);
  await Promise.all([mkdir(cwd),mkdir(join(home,'tmp'))]);
  const signal=AbortSignal.timeout(60000);let names,harness,bridge;
  try{
    bridge=await makeVideoBridge({model:{model:'fixture',baseUrl:'http://127.0.0.1/unused'},signal,tool:()=>{throw Error('No host tools in reference');},
      fetchImpl:async(_u,opts)=>{names=JSON.parse(opts.body).tools.map(t=>t.function.name).sort();
      return Response.json({model:'fixture',choices:[{index:0,message:{role:'assistant',content:'local reference'},finish_reason:'stop'}]});}});
    const patch=join(home,'fixture.patch.json');
    // Default sdk profile with only a test model/transport and telemetry off.
    await writeFile(patch,JSON.stringify([
      {id:'session-log-deepseek',disabled:true},{id:'plugin-package-inventory-deepseek',disabled:true},
      {id:'llm-pi-ai',config:{providers:{fixture:{api:'openai-completions',apiKeyEnv:'DSH_FIXTURE',baseURL:bridge.url+'/model/v1',models:[{id:'fixture',input:['text']}],retryPolicy:{mode:'normal',maxRetries:0}}}}}
    ]));
    // This authorization is a random localhost fixture ticket, not user credentials.
    const env={...videoEnvironment(home,paths.bin),DSH_HOME:home,DSH_AGENTS_HOME:home,DSH_FIXTURE:bridge.token};
    const {DeepSeekHarness}=await import(pathToFileURL(paths.sdk));
    harness=new DeepSeekHarness({profile:'sdk',processCwd:cwd,cwd,dshHome:home,dshBin:paths.cli,provider:'fixture',model:'fixture',env,patches:[patch],initializeTimeoutMs:45000,onUserQuestion:()=>({cancelled:true})});
    const result=await harness.run('Return local reference.');
    if(result.finishReason==='error'||!names?.length)throw Error('Official SDK reference produced no model-visible tools: '+JSON.stringify(result.finalResponse));
    return names;
  }finally{try{await harness?.close();}finally{await bridge?.close();await rm(home,{recursive:true,force:true});}}
}
