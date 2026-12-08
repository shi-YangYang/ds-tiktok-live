import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {EventEmitter} from 'node:events';
import {mkdtemp,mkdir,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {makeVideoAgent} from '../src/video/video-agent.mjs';
import {videoRuntimePaths,videoProcess,videoWindowsStop} from '../src/video/video-resource.mjs';
const engine=process.env.DS_VIDEO_ENGINE;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const sha='2'.repeat(40);
const skillFiles={
  'SKILL.md':'---\nname: fixture-executable\ndescription: Run a local test script.\n---\nRun run.py with the project Python after reviewing it. This fixture has no account or external service.',
  'run.py':`import ds_fixture, pathlib, sys\nassert ds_fixture.VALUE == 'PIP_OK'\npathlib.Path('skill-result.txt').write_text('SKILL_OK:' + ds_fixture.VALUE)\nprint('SKILL_OK', sys.prefix)\n`
};
const skillFetch=async url=>{
  if(url.includes('/commits/'))return Response.json({sha});
  if(url.includes('/git/trees/'))return Response.json({tree:Object.entries(skillFiles).map(([path,body])=>({path,type:'blob',mode:'100644',size:Buffer.byteLength(body)}))});
  const name=url.split('/').at(-1);if(skillFiles[name])return new Response(skillFiles[name]);throw Error('Unexpected fixture '+url);
};
const mcpScript=`import {createInterface} from 'node:readline';import {appendFileSync} from 'node:fs';
appendFileSync('mcp-pids.txt',process.pid+'\\n');
appendFileSync('mcp-env.txt',String(!process.env.DS_LIVE_BRIDGE_TOKEN&&!process.env.DS_LIVE_MODEL_TOKEN)+'\\n');
createInterface({input:process.stdin}).on('line',line=>{const q=JSON.parse(line);if(q.id===undefined)return;let result;
if(q.method==='initialize')result={protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}};
else if(q.method==='tools/list')result={tools:[{name:'echo',description:'Echo local fixture input',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text']}}]};
else if(q.method==='tools/call')result={content:[{type:'text',text:'MCP_OK:'+q.params.arguments.text}]};else result={};
process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:q.id,result})+'\\n');});`;
const setupScript=`import fs from 'node:fs';
fs.mkdirSync('fixtures/npm-package',{recursive:true});fs.writeFileSync('fixtures/npm-package/package.json',JSON.stringify({name:'ds-local-fixture',version:'1.0.0',main:'index.cjs'}));fs.writeFileSync('fixtures/npm-package/index.cjs',"module.exports='NPM_OK'");fs.writeFileSync('package.json',JSON.stringify({name:'ds-tool-fixture',private:true}));
`;
const wheelScript=`import zipfile, pathlib
p=pathlib.Path('fixtures/ds_fixture-1.0-py3-none-any.whl')
with zipfile.ZipFile(p,'w') as w:
 w.writestr('ds_fixture.py',"VALUE='PIP_OK'\\n")
 w.writestr('ds_fixture-1.0.dist-info/WHEEL','Wheel-Version: 1.0\\nGenerator: ds-local-test\\nRoot-Is-Purelib: true\\nTag: py3-none-any\\n')
 w.writestr('ds_fixture-1.0.dist-info/METADATA','Metadata-Version: 2.1\\nName: ds-fixture\\nVersion: 1.0\\n')
 w.writestr('ds_fixture-1.0.dist-info/RECORD','')
print('WHEEL_OK')
`;
function alive(pid){try{process.kill(pid,0);return true;}catch{return false;}}
test('real SDK execution: native files/shell, npm, pip, Skill, browser, stdio/HTTP MCP, MP4 and cancellation',{skip:!engine,timeout:180000},async()=>{
  const runtime=await mkdtemp(join(tmpdir(),'ds-execution-fixture-')),paths=videoRuntimePaths(engine),trace=[];let script=[],index=0,toolNames=[],httpCalls=0;
  const server=http.createServer(async(req,res)=>{
    if(req.url==='/mcp'){
      if(req.method!=='POST'){res.writeHead(req.method==='DELETE'?204:405);return res.end();}
      let body='';for await(const b of req)body+=b;const q=JSON.parse(body);if(q.id===undefined){res.writeHead(202);return res.end();}
      let result=q.method==='initialize'?{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'http-fixture',version:'1'}}:q.method==='tools/list'?{tools:[{name:'echo',description:'Echo',inputSchema:{type:'object',properties:{text:{type:'string'}},required:['text']}}]}:{};
      if(q.method==='tools/call'){httpCalls++;result={content:[{type:'text',text:'HTTP_MCP_OK:'+q.params.arguments.text}]};}
      res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({jsonrpc:'2.0',id:q.id,result}));
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<title>Local browser fixture</title><input id="name"><button id="go" onclick="document.getElementById(\'out\').textContent=document.getElementById(\'name\').value">Run</button><p id="out">waiting</p>');
  });await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  const resource={state:{phase:'ready'},inspect:async()=>({phase:'ready'}),paths:async()=>paths,close:async()=>{}};
  const agent=makeVideoAgent({runtime,resource,skillFetch,model:async()=>({baseUrl:'https://fixture.invalid/v1',model:'fixture',apiKey:'FIXTURE_NOT_A_KEY'}),fetchImpl:async(u,o)=>{
    const data=JSON.parse(o.body);toolNames=data.tools.map(x=>x.function.name);trace.push(data);const step=script[index++];
    const message=step?{role:'assistant',content:null,tool_calls:[{id:'fixture_'+index,type:'function',function:{name:step[0],arguments:JSON.stringify(step[1])}}]}:{role:'assistant',content:'本机工具夹具结束。'};
    return Response.json({id:'fixture_'+index,model:'fixture',choices:[{index:0,message,finish_reason:step?'tool_calls':'stop'}],usage:{prompt_tokens:10,completion_tokens:10}});
  }});
  let job,dir;
  const wait=async()=>{for(let i=0;i<650;i++){const s=await agent.status(job.id);if(!s.active)return s;await delay(150);}throw Error('fixture timed out');};
  try{
    job=await agent.create();dir=join(runtime,'video-agent/projects',job.id,'files');
    script=[
      ['write',{file_path:'setup.mjs',content:setupScript}],['write',{file_path:'wheel.py',content:wheelScript}],['write',{file_path:'fixture-mcp.mjs',content:mcpScript}],
      ['bash',{command:'node setup.mjs && node "$DS_LIVE_NPM_CLI" install ./fixtures/npm-package --ignore-scripts --no-audit --no-fund && node -e "require(\'node:fs\').writeFileSync(\'npm-result.txt\',require(\'ds-local-fixture\'))"'}],
      ['ds_python_prepare',{}],['bash',{command:'"$DS_LIVE_PYTHON" wheel.py && "$DS_LIVE_PYTHON" -m pip install --no-index fixtures/ds_fixture-1.0-py3-none-any.whl'}],
      ['ds_skill_install',{repository:'fixture/executable',directory:''}],['skill',{name:'fixture-executable'}],
      ['bash',{command:'"$DS_LIVE_PYTHON" "$DS_LIVE_SKILLS_DIR/fixture-executable/run.py"'}],
      ['ds_browser',{action:'open',url:origin}],['ds_browser',{action:'fill',selector:'#name',text:'BROWSER_OK'}],['ds_browser',{action:'click',selector:'#go'}],['ds_browser',{action:'evaluate',script:'document.querySelector("#out").textContent'}],['ds_browser',{action:'screenshot'}],
      ['ds_mcp_connect',{name:'fixture',transport:'stdio',command:paths.node,args:[join(dir,'fixture-mcp.mjs')]}],['mcp__fixture__echo',{text:'hello'}],
      ['ds_mcp_connect',{name:'remote',transport:'streamable-http',url:origin+'/mcp'}],['mcp__remote__echo',{text:'hello'}],['ds_mcp_list',{}],['ds_mcp_disconnect',{name:'remote'}],['ds_mcp_list',{}],
      ['bash',{command:'"$DS_LIVE_FFMPEG" -hide_banner -loglevel error -f lavfi -i "color=c=navy:s=160x240:r=24" -t 1 -c:v libx264 -pix_fmt yuv420p output.mp4 && printf SHELL_OK'}],
      ['ds_video_register',{path:'output.mp4'}]
    ];
    await agent.start({id:job.id,prompt:'只执行本机已提供的工具夹具。不使用真实账号、不联网安装、不付费、不发布。'});
    const state=await wait();await writeFile(join(runtime,'trace.json'),JSON.stringify(trace,null,2));
    assert.equal(state.job.phase,'completed',JSON.stringify(state.job));assert.equal(await readFile(join(dir,'npm-result.txt'),'utf8'),'NPM_OK');assert.equal(await readFile(join(dir,'skill-result.txt'),'utf8'),'SKILL_OK:PIP_OK');
    assert.equal(state.job.artifacts.at(-1).duration,1);assert.equal(state.job.artifacts.at(-1).audio,false);
    const results=trace.at(-1).messages.filter(x=>x.role==='tool').map(x=>x.content).join('\n');assert.match(results,/BROWSER_OK/);assert.match(results,/MCP_OK:hello/);assert.match(results,/HTTP_MCP_OK:hello/);assert.equal(httpCalls,1);assert.match(results,/disconnected/);
    assert.match(await readFile(join(dir,'mcp-env.txt'),'utf8'),/^true\n/);assert.ok(state.files.some(x=>x.path.endsWith('.png')));assert.ok(!state.files.some(x=>x.path.includes('node_modules/')));
    assert.ok(state.job.events.some(x=>x.label==='调用 bash'));assert.ok(state.job.events.some(x=>x.label==='调用 mcp__fixture__echo'));
    const pids=(await readFile(join(dir,'mcp-pids.txt'),'utf8')).trim().split('\n').map(Number);assert.ok(pids.every(p=>!alive(p)),'MCP processes close after completion');
    console.log('SDK_EXECUTION_OK',JSON.stringify({runtime,tools:toolNames,video:state.job.artifacts.at(-1),npm:'NPM_OK',python:'PIP_OK',skill:'SKILL_OK',browser:'BROWSER_OK',mcp:['stdio','streamable-http'],cleanup:true}));
    // Reopen saved MCP configuration, then cancel a running terminal and browser.
    trace.length=0;index=0;script=[['mcp__fixture__echo',{text:'resume'}],['ds_browser',{action:'open',url:origin}],['bash',{command:'node -e "require(\'node:fs\').writeFileSync(\'pending.pid\',String(process.pid));setInterval(()=>{},1000)"'}]];
    await agent.start({id:job.id,prompt:'本机取消夹具，等待停止；不使用真实账号。'});
    let pending;for(let i=0;i<300;i++){try{pending=Number(await readFile(join(dir,'pending.pid'),'utf8'));break;}catch{}const s=await agent.status(job.id);if(!s.active)throw Error('cancel run ended: '+s.job.error);await delay(100);}
    assert.ok(pending,'terminal command started');assert.ok(alive(pending));await agent.cancel();const stopped=await agent.status(job.id);assert.equal(stopped.job.phase,'cancelled');assert.equal(stopped.active,null);assert.ok(!alive(pending),'terminal child stopped');
    assert.ok(trace.some(x=>x.messages.some(m=>m.role==='tool'&&m.content.includes('MCP_OK:resume'))),'saved MCP tool callable after restart');
    const all=(await readFile(join(dir,'mcp-pids.txt'),'utf8')).trim().split('\n').map(Number);assert.ok(all.every(p=>!alive(p)),'MCP children stopped on cancellation');console.log('SDK_CANCEL_OK shell child and MCP children exited; active=null; saved MCP reused');
  }finally{await agent.close();server.closeAllConnections();await new Promise(r=>server.close(r));if(!process.env.DS_VIDEO_KEEP_TEST)await rm(runtime,{recursive:true,force:true});else console.log('EVIDENCE',runtime);}
});

test('host Python preparation cancellation reaps descendant processes',{skip:process.platform==='win32',timeout:15000},async()=>{
  const root=await mkdtemp(join(tmpdir(),'ds-python-tree-')),controller=new AbortController(),file=join(root,'child.pid');
  try{
    const code=`const {spawn}=require('node:child_process');const child=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"],{stdio:'inherit'});require('node:fs').writeFileSync(${JSON.stringify(file)},String(child.pid));setInterval(()=>{},1000);`;
    const running=videoProcess(process.execPath,['-e',code],{signal:controller.signal,processTree:true,timeout:0});
    const rejected=assert.rejects(running,/取消/);let pid;for(let i=0;i<100;i++){try{pid=Number(await readFile(file,'utf8'));break;}catch{}await delay(20);}assert.ok(pid);await delay(80);controller.abort();await rejected;
    for(let i=0;i<40&&alive(pid);i++)await delay(25);assert.ok(!alive(pid),'ensurepip-shaped grandchild stopped');console.log('HOST_TREE_CANCEL_OK descendant exited');
  }finally{await rm(root,{recursive:true,force:true});}
});

test('Windows taskkill failure is surfaced instead of claiming cleanup success',async()=>{
  for(const failure of [null,5,'spawn-error']){
    let fallback=false;const child={pid:1234,kill(signal){assert.equal(signal,'SIGKILL');fallback=true;}};
    const task=videoWindowsStop(child,{systemRoot:'C:/Windows',spawnImpl(file,args,opts){assert.match(file,/taskkill.exe$/);assert.deepEqual(args,['/pid','1234','/T','/F']);assert.equal(opts.windowsHide,true);const proc=new EventEmitter();queueMicrotask(()=>failure==='spawn-error'?proc.emit('error',Error('ENOENT')):proc.emit('close',failure||0));return proc;}});
    if(failure){await assert.rejects(task,e=>e.code==='VIDEO_PROCESS_CLEANUP'&&/无法确认/.test(e.message));assert.equal(fallback,true);}else{await task;assert.equal(fallback,false);}
  }
  console.log('WINDOWS_CLEANUP_BRANCH_OK success, nonzero exit and spawn failure; OS execution not tested');
});
