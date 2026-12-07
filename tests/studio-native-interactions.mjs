import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,access,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {videoEnvironment,videoRuntimePaths} from '../src/video/video-resource.mjs';
import {makeVideoBridge} from '../src/video/video-bridge.mjs';
import {studioNativeDisabled} from '../src/agent/studio-native.mjs';

test('native SDK question answer and denied shell escalation use the real worker interaction channel',
  {skip:!process.env.DS_VIDEO_ENGINE,timeout:70000},async t=>{
    const tmp=await mkdtemp(join(tmpdir(),'ds-native-review-')),home=join(tmp,'home'),project=join(tmp,'workspace');
    t.after(()=>rm(tmp,{recursive:true,force:true}));await mkdir(join(home,'tmp'),{recursive:true});await mkdir(project);
    const paths=videoRuntimePaths(process.env.DS_VIDEO_ENGINE),env=videoEnvironment(home,paths.bin),shell=process.platform==='win32'?'pwsh':'bash';
    let round=0,results=[];
    const bridge=await makeVideoBridge({
      model:{model:'fixture',baseUrl:'http://fixture.invalid',apiKey:'local_fixture_key'},
      signal:new AbortController().signal,
      fetchImpl:async(_url,opts)=>{
        const req=JSON.parse(opts.body);results=req.messages.filter(m=>m.role==='tool').map(m=>m.content);
        const params=req.tools.find(x=>x.function.name===shell).function.parameters;
        const steps=[
          ['ask_user_question',{questions:[{id:'choice',question:'Choose a color',options:[{label:'blue'},{label:'green'}]}]}],
          [shell,{command:'echo rejected > unwanted.txt',description:'Test refusal',sandbox_permissions:params.properties.sandbox_permissions.enum.at(-1),justification:'Exercise an explicitly denied operation.'}]
        ];
        const step=steps[round++],message=step?{role:'assistant',content:null,tool_calls:[{id:'fixture_'+round,type:'function',function:{name:step[0],arguments:JSON.stringify(step[1])}}]}:{role:'assistant',content:'Local check done.'};
        return Response.json({id:'fixture',model:'fixture',choices:[{index:0,message,finish_reason:step?'tool_calls':'stop'}],usage:{prompt_tokens:5,completion_tokens:4}});
      }
    });
    t.after(()=>bridge.close());
    const patch=join(home,'patch.json');
    await writeFile(patch,JSON.stringify([
      ...studioNativeDisabled.map(id=>({id,disabled:true})),
      {id:'llm-pi-ai',config:{providers:{'ds-live':{api:'openai-completions',apiKeyEnv:'DS_LIVE_MODEL_TOKEN',baseURL:bridge.url+'/model/v1',models:[{id:'fixture',input:['text']}],retryPolicy:{mode:'normal',maxRetries:0}}}}}
    ]));
    const child=spawn(paths.node,[fileURLToPath(new URL('../src/video/video-sdk-runner.mjs',import.meta.url))],{cwd:project,env,windowsHide:true,stdio:['pipe','pipe','pipe']});
    const events=[];let result,error='';
    child.stderr.on('data',b=>{error=(error+b).slice(-2000);});
    createInterface({input:child.stdout}).on('line',line=>{
      if(!line.startsWith('DS_VIDEO '))return;
      const event=JSON.parse(line.slice(9));
      if(event.type==='error')error+=event.error;
      if(event.type==='result')result=event;
      if(event.type!=='interaction')return;
      events.push(event);
      const answer=event.kind==='question'?{answers:[{id:'choice',selected:['green']}]}:{allow:false};
      child.stdin.write(JSON.stringify({type:'interaction-result',requestId:event.requestId,...answer})+'\n');
    });
    const closed=once(child,'close'),timer=setTimeout(()=>child.stdin.end(),50000);
    try{
      child.stdin.write(JSON.stringify({studio:true,paths,project,home,patch,env,model:'fixture',bridge:bridge.url,token:bridge.token,sessionId:'test1',prompt:'Local fixture'})+'\n');
      assert.equal((await closed)[0],0,error);assert.equal(result?.text,'Local check done.');
      assert.deepEqual(events.map(e=>e.kind),['question','approval']);
      assert.equal(events[0].questions[0].question,'Choose a color');assert.match(events[1].detail,/echo rejected > unwanted\.txt/);
      assert.ok(JSON.stringify(results).includes('green'));await assert.rejects(access(join(project,'unwanted.txt')),{code:'ENOENT'});
    }finally{clearTimeout(timer);}
  });
