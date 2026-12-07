import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,realpath,symlink,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {runExtensionTool} from '../src/agent/general-extensions.mjs';

const mcp=String.raw`import {readFileSync,appendFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
appendFileSync('launch.log',JSON.stringify({pid:process.pid,secret:!!process.env.DS_LIVE_MODEL_TOKEN,home:process.env.HOME})+'\n');
createInterface({input:process.stdin}).on('line',line=>{
 const q=JSON.parse(line);if(q.id===undefined)return;
 const result=q.method==='initialize'?{protocolVersion:'2025-03-26',serverInfo:{name:'fixture',version:'1'},capabilities:{tools:{}}}
 :q.method==='tools/list'?{tools:[{name:'echo',description:'echo input',inputSchema:{type:'object',properties:{text:{type:'string'}}}}]}
 :q.method==='tools/call'&&q.params.name==='echo'?{content:[{type:'text',text:'LOCAL:'+q.params.arguments.text}]}:{};
 process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:q.id,result})+'\n');
});`;
async function fixture(t){
  const root=await realpath(await mkdtemp(join(tmpdir(),'ds-live-ext-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const ctx={root,engineRoot:process.env.DS_VIDEO_ENGINE,signal:new AbortController().signal,approve:async()=>false};
  return {ctx,run:(n,a={})=>runExtensionTool(n,a,ctx),folder:p=>mkdir(join(root,p),{recursive:true}),write:(p,t)=>writeFile(join(root,p),t)};
}
test('project Skills are opt-in documents, discovery never executes code, links are rejected',async t=>{
  const {ctx,folder,write,run}=await fixture(t);
  assert.deepEqual((await run('ds_skill_list')).data,[]);
  assert.deepEqual((await run('ds_mcp_servers')).data,[]);
  await folder('.agents/skills/notes');await write('.agents/skills/notes/SKILL.md','Read these as notes.');
  assert.deepEqual((await run('ds_skill_list')).data.map(e=>e.name),['notes']);
  assert.equal((await run('ds_skill_read',{name:'notes'})).data.content,'Read these as notes.');
  await assert.rejects(run('ds_skill_read',{name:'../../escape'}));
  await folder('.ds-live');await write('config.json','{"mcpServers":{}}');
  if(process.platform!=='win32'){await symlink(join(ctx.root,'config.json'),join(ctx.root,'.ds-live/mcp.json'));await assert.rejects(run('ds_mcp_servers'));}
});
test('configured stdio service requires each grant and uses actual MCP initialize/list/call; denial does not start a process',{skip:!process.env.DS_VIDEO_ENGINE},async t=>{
  const {ctx,folder,write,run}=await fixture(t);
  const config={mcpServers:{demo:{command:'node',args:['fixture.mjs']}}};
  await folder('.ds-live');await write('.ds-live/mcp.json',JSON.stringify(config));await write('fixture.mjs',mcp);
  assert.deepEqual((await run('ds_mcp_servers')).data,[{name:'demo',transport:'stdio'}]);
  assert.equal((await run('ds_mcp_tools',{server:'demo'})).outcome,'denied');
  await assert.rejects(stat(join(ctx.root,'launch.log')),{code:'ENOENT'});
  ctx.approve=async()=>{await write('.ds-live/mcp.json',JSON.stringify({mcpServers:{demo:{command:'node',args:['changed.mjs']}}}));return true;};
  await assert.rejects(run('ds_mcp_tools',{server:'demo'}),/配置已变化/);
  await assert.rejects(stat(join(ctx.root,'launch.log')),{code:'ENOENT'});
  await write('.ds-live/mcp.json',JSON.stringify(config));
  const approvals=[];
  ctx.approve=async request=>{approvals.push(request);return true;};
  const old=process.env.DS_LIVE_MODEL_TOKEN;process.env.DS_LIVE_MODEL_TOKEN='test-only-marker';
  t.after(()=>{if(old===undefined)delete process.env.DS_LIVE_MODEL_TOKEN;else process.env.DS_LIVE_MODEL_TOKEN=old;});
  assert.deepEqual((await run('ds_mcp_tools',{server:'demo'})).data.map(x=>x.name),['echo']);
  const actual=await run('ds_mcp_call',{server:'demo',tool:'echo',arguments:{text:'receipt'}});
  assert.equal(actual.outcome,'done');assert.equal(actual.data.content[0].text,'LOCAL:receipt');
  assert.deepEqual(approvals.map(x=>x.tool),['ds_mcp_tools','ds_mcp_call']);
  assert(approvals.every(x=>x.detail.includes(ctx.root)&&x.detail.includes('fixture.mjs')));
  assert(approvals[1].detail.includes('echo')&&approvals[1].detail.includes('receipt'));
  const launches=(await readFile(join(ctx.root,'launch.log'),'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(launches.length,2);assert(launches.every(v=>!v.secret&&v.home&&v.home!==process.env.HOME));
  for(const {pid,home} of launches){assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});await assert.rejects(stat(home),{code:'ENOENT'});}
  t.diagnostic('MCP echo = '+actual.data.content[0].text+'; scoped launch grants = '+approvals.length+'; sessions closed = '+launches.length);
});
