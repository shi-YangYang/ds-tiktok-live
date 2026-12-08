import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,link,symlink} from 'node:fs/promises';
import {homedir,tmpdir} from 'node:os';
import {join} from 'node:path';
import {resolveWorkspace,runGeneralTool,readWorkspaceText,resolveWorkspaceDirectory} from '../src/agent/general-files.mjs';

const temp=await mkdtemp(join(tmpdir(),'ds-general-test-'));
try{
  const path=join(temp,'project'),outside=join(temp,'outside');await mkdir(path);await mkdir(outside);
  const {path:root,label}=await resolveWorkspace(path);assert.equal(label,'project');
  const protectedPaths=[join(root,'local-state')];await mkdir(protectedPaths[0]);
  await writeFile(join(outside,'example.txt'),'private');await writeFile(join(root,'notes.txt'),'hello\n');
  await symlink(outside,join(root,'linked-dir'),process.platform==='win32'?'junction':'dir');await link(join(outside,'example.txt'),join(root,'hard.txt'));
  await mkdir(join(root,'.ds-live'));await writeFile(join(root,'.ds-live','mcp.json'),'private');await mkdir(join(root,'.agents'));
  await writeFile(join(root,'.env'),'KEY=never');await writeFile(join(protectedPaths[0],'unsafe.txt'),'private');
  const signal=new AbortController().signal,call=(name,args={},approve,other={})=>runGeneralTool('ds_general_'+name,args,{root,signal,protectedPaths,approve,...other});
  assert.equal((await call('read',{path:'notes.txt'})).data.content,'hello\n');
  const visible=(await call('list')).data.entries.map(e=>e.path);assert.ok(!visible.includes('.env')&&!visible.includes('linked-dir')&&!visible.includes('local-state')&&!visible.includes('.ds-live'));
  assert.deepEqual((await call('search',{query:'hello'})).data.matches,[{path:'notes.txt',line:1,text:'hello'}]);
  for(const path of ['../outside/example.txt','linked-dir/example.txt','local-state/unsafe.txt','.ds-live/mcp.json','.env','hard.txt']){
    await assert.rejects(call('read',{path}));await assert.rejects(call('write',{path,content:'bad'},()=>true));
  }
  assert.equal(await readWorkspaceText({root},'.ds-live/mcp.json'),'private');assert.equal(await resolveWorkspaceDirectory({root},'.agents'),join(root,'.agents'));assert.deepEqual((await call('search',{query:'private'})).data.matches,[]);
  await assert.rejects(resolveWorkspace(join(root,'.ds-live')));await assert.rejects(resolveWorkspace(homedir()));await assert.rejects(resolveWorkspace(protectedPaths[0],{protectedPaths}));
  assert.equal((await call('write',{path:'new/note.md',content:'written'},()=>false)).outcome,'denied');
  await assert.rejects(readFile(join(root,'new/note.md')));
  let detail='';assert.equal((await call('write',{path:'new/note.md',content:'written'},req=>{detail=req.detail;return true;})).outcome,'done');
  assert.ok(detail.includes(root)&&detail.includes('+ written'));
  assert.equal((await call('edit',{path:'new/note.md',oldText:'written',newText:'updated'},()=>true)).data.changed,true);
  await assert.rejects(call('write',{path:'new/note.md',content:'changed'},async()=>{await writeFile(join(root,'new/note.md'),'concurrent change');return true;}),/已变化/);
  assert.equal(await readFile(join(root,'new/note.md'),'utf8'),'concurrent change');
  const command='echo abc',reqs=[];assert.equal((await call('terminal',{command},()=>false)).outcome,'denied');
  const output=await call('terminal',{command},req=>{reqs.push(req);return true;});assert.equal(output.data.exitCode,0);assert.equal(output.data.stdout.trim(),'abc');
  assert.ok(reqs[0].detail.includes(root)&&reqs[0].detail.endsWith(command));
  assert.equal((await call('terminal',{command:'node --version'},()=>true,{paths:{bin:process.execPath.slice(0,process.execPath.lastIndexOf(process.platform==='win32'?'\\':'/'))}})).data.stdout.trim(),process.version);
  const bad=await call('terminal',{command:process.platform==='win32'?'exit /b 7':'exit 7'},()=>true);assert.equal(bad.outcome,'failed');assert.equal(bad.data.exitCode,7);
  const ctrl=new AbortController();
  const pending=call('terminal',{command:process.platform==='win32'?'ping -n 50 127.0.0.1':'sleep 50'},()=>{setTimeout(()=>ctrl.abort(),400);return true;},{signal:ctrl.signal});
  await assert.rejects(pending,/已取消/);assert.equal(await readFile(join(outside,'example.txt'),'utf8'),'private');
  console.log('通用工作区：目录和搜索、链接/凭据隔离、拒绝/批准/并发写入、真实命令退出码及运行中取消通过');
}finally{await rm(temp,{recursive:true,force:true});}
