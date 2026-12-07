// Offline S3 checks. No account login, external business request or real publication.
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import http from 'node:http';
import {makeOfficialCli,redact,runOfficial} from '../src/douyin/official-cli.mjs';
import {downloadOfficial,makeOfficialResource,officialEnvironment} from '../src/douyin/official-cli-resource.mjs';
import {officialCliHttp} from '../src/douyin/official-cli-http.mjs';
const temp=await mkdtemp(join(tmpdir(),'ds-official-test-')),calls=[];
let account='fixture-user',clock=1700000000000,prove=true,pending=false;
const png=Buffer.from('89504e470d0a1a0a00000000','hex');
const resource={state:{phase:'ready'},async inspect(){return {phase:'ready',version:'1.0.8',supported:true};},async executable(){return '/fixture/official-cli';},install(){return {phase:'downloading'};},cancel(){},async close(){}};
async function runner(file,args,options){
  calls.push({args:[...args],input:options.input});
  assert.equal(options.env.HOME,join(temp,'official-cli','home'));assert.equal(options.env.DOUYIN_OPEN_CLI_AUTH_DIR,join(temp,'official-cli','auth'));
  if(args.join(' ')==='auth status')return {ok:true,data:{logged_in:!!account,open_id:account,expires_at:'2027-01-01'}};
  if(args[0]==='auth'&&args[1]==='login'){
    const path=join(temp,'official-cli','tmp','login.png');await writeFile(path,png);
    return {ok:true,data:pending?{status:'pending',qr_image_path:path,expires_at:clock/1000+6,retry_after_seconds:2}:{status:'success'}};
  }
  if(args.join(' ')==='auth logout'){account='';return {ok:true};}
  if(args[0]==='user'&&args[1]==='profile')return {ok:true,data:prove?{user:{uid:'fixture-user',nickname:'测试用户'}}:{http_status:200}};
  if(args[0]==='video'&&args[1]==='upload')return {ok:true,data:{data:{video:{video_id:'fixture-upload-id'},error_code:0}}};
  if(args[0]==='video'&&args[1]==='publish')return {ok:true,data:{data:{item_id:'fixture-published-id',error_code:0}}};
  return {ok:true,data:{items:[{id:'1234567890123456789',text:'fixture result'}],access_token:'SECRET',http_responses:[{headers:{authorization:'SECRET'},data:{ok:1}}]}};
}
const cli=makeOfficialCli({runtime:temp,resource,runner,now:()=>clock});let server;
try{
  assert.equal(cli.catalog.commands.length,44);assert.equal(new Set(cli.catalog.commands.map(c=>c.id)).size,44);
  const special={keyword:'海底',text:'本鱼在认真敲代码。','comment-text':'收到这条评论。',content:'[{"type":0,"content":"你好"}]',profile:'本鱼是大肥鱼。','audio-format':'wav','video-id':'1234567890123456789','comment-id':'2345678901234567890','user-id':'1234567890123456789','code-artifact-url':'https://lf-aihub.douyinpic.com/fixture.zip',comment:'{"video_id":123,"level":1,"comment_id":456}'};
  for(const c of cli.catalog.commands){
    const fields={};
    for(const f of c.fields){
      if(f.name==='text-file'||c.id==='video publish'&&f.name==='file')continue;
      if(f.type==='file'){
        const ext={video:'mp4',image:'png',audio:'wav',zip:'zip',text:'txt'}[f.fileType];
        const u=await cli.addFile({kind:f.fileType,name:'fixture.'+ext,stream:Readable.from([Buffer.from('fixture only')])});fields[f.name]=u.id;
      }else if(special[f.name]!==undefined)fields[f.name]=special[f.name];
      else if(f.type==='boolean')fields[f.name]=true;
      else if(f.default!==undefined)fields[f.name]=f.default;
      else if(f.required)fields[f.name]=f.options?.[0]||'1';
    }
    const before=calls.filter(x=>x.args.includes('--yes')).length;
    const r=await cli.prepare({command:c.id,fields});
    if(c.write){assert(r.confirmation,c.id);assert.equal(calls.filter(x=>x.args.includes('--yes')).length,before);assert.equal((await cli.confirm(r.confirmation.id)).ok,true);await assert.rejects(cli.confirm(r.confirmation.id),/已失效|已执行/);}
    else assert.equal(r.ok,true,c.id);
    for(const f of c.fields.filter(f=>f.type==='file'))if(fields[f.name])await cli.removeFile(fields[f.name]);
  }
  console.log('PASS 44 public business operations: typed forms, reads, write preview and one-shot confirmation.');
  await assert.rejects(cli.prepare({command:'self update',fields:{}}),/不支持/);
  await assert.rejects(cli.prepare({command:'video list',fields:{'debug-unsafe':true}}),/不支持/);
  await assert.rejects(cli.prepare({command:'video publish',fields:{file:'/etc/passwd'}}),/重新选择/);
  await assert.rejects(cli.prepare({command:'video publish',fields:{}}),/请选择视频/);
  await assert.rejects(cli.prepare({command:'video publish',raw:'{"video":"/etc/passwd"}'}),/文件/);
  await assert.rejects(cli.prepare({command:'avatar profile update',raw:'@/etc/passwd'}),/JSON/);
  await assert.rejects(cli.prepare({command:'avatar biz activate',raw:'{"BizId":"im_group_chat"}'}),/场景/);
  await assert.rejects(cli.prepare({command:'avatar message send',raw:'{"biz_id":"im_doppe_single_chat"}'}),/仅支持/);
  await assert.rejects(cli.prepare({command:'avatar create',fields:{'biz-extra':'@/etc/passwd'}}),/JSON/);
  await assert.rejects(cli.prepare({command:'avatar agreement confirm',fields:{agreed:false}}),/明确同意/);
  await assert.rejects(cli.prepare({command:'high-code-avatar publish start',fields:{'code-artifact-url':'https://example.com/a.zip'}}),/官方/);
  await assert.rejects(cli.prepare({command:'high-code-avatar publish start',raw:'{"CodeArtifactURL":"https://172.16.0.1/a.zip"}'}),/官方/);
  const textFile=await cli.addFile({kind:'text',name:'comment.txt',stream:Readable.from([Buffer.from('本鱼把完整正文放在确认单里。')])});
  const textPlan=await cli.prepare({command:'comment create',fields:{'video-id':'1','text-file':textFile.id}});assert.equal(textPlan.confirmation.preview['将发表的完整正文'],'本鱼把完整正文放在确认单里。');await cli.removeFile(textFile.id);
  const stopPlan=await cli.prepare({command:'comment create',fields:{'video-id':'1',text:'never sent'}});
  const writesBefore=calls.filter(c=>c.args.includes('--yes')).length;
  const cancelled=cli.confirm(stopPlan.confirmation.id);cli.cancel();await assert.rejects(cancelled,/取消/);assert.equal(calls.filter(c=>c.args.includes('--yes')).length,writesBefore);
  const raw='{"ItemId":1234567890123456789,"Text":"本鱼来啦"}';
  const rawPlan=await cli.prepare({command:'comment create',raw});await cli.confirm(rawPlan.confirmation.id);assert.equal(calls.at(-1).input,raw,'int64 bytes preserved');
  const changed=await cli.prepare({command:'comment create',fields:{'video-id':'1',text:'x'}});account='other';await assert.rejects(cli.confirm(changed.confirmation.id),/账号已变化/);account='fixture-user';
  const old=await cli.prepare({command:'comment create',fields:{'video-id':'1',text:'x'}});clock+=301000;await assert.rejects(cli.confirm(old.confirmation.id),/已失效/);
  const file=await cli.addFile({kind:'video',name:'安全.mp4',stream:Readable.from([Buffer.from('test video')])});
  const fplan=await cli.prepare({command:'video publish',fields:{file:file.id,title:'测试'}});assert(fplan.confirmation.preview['上传文件'].includes(file.sha256));
  await writeFile(join(temp,'official-cli','uploads',file.id+'.mp4'),'tampered');await assert.rejects(cli.confirm(fplan.confirmation.id),/文件已变化/);
  await assert.rejects(cli.addFile({kind:'zip',name:'a.exe',stream:Readable.from(['x'])}),/格式/);
  const result=await cli.prepare({command:'video list'});assert(!JSON.stringify(result).includes('SECRET'));
  assert.equal((await cli.accountStatus(true)).account.verified,true);prove=false;assert.equal((await cli.accountStatus(true)).account.verified,false,'200 alone is not identity');
  pending=true;assert((await cli.login()).pending);assert.deepEqual(await cli.qr(),png);const beforePoll=calls.length;await cli.login(true);assert.equal(calls.length,beforePoll,'respect server retry interval');clock+=7000;await assert.rejects(cli.qr(),/失效/);await assert.rejects(cli.login(true),/失效/);
  assert((await cli.login()).pending);await cli.cancelLogin();assert.equal((await cli.status()).login,null);
  pending=false;assert((await cli.login()).success);
  console.log('PASS account identity, QR deadline/poll interval, isolation, int64, path/flag rejection, file hash binding and redaction.');
  const handler=officialCliHttp(cli);
  server=http.createServer(async(req,res)=>{if(!await handler(req,res,new URL(req.url,'http://localhost').pathname)){res.writeHead(404);res.end();}});
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(origin+'/api/official-cli/status')).status,403);
  assert.equal((await fetch(origin+'/api/official-cli/status',{headers:{'X-DS-Official':'1',Origin:'https://evil.test'}})).status,403);
  const catalog=await fetch(origin+'/api/official-cli/catalog',{headers:{'X-DS-Official':'1'}});assert.equal((await catalog.json()).commands.length,44);
  const unknown=await fetch(origin+'/api/official-cli/arbitrary',{method:'POST',headers:{'X-DS-Official':'1','Content-Type':'application/json'},body:'{}'});assert.equal(unknown.status,404);
  const malformed=await fetch(origin+'/api/official-cli/prepare',{method:'POST',headers:{'X-DS-Official':'1','Content-Type':'application/json'},body:'{"apiKey":"SECRET"'});assert(!(await malformed.text()).includes('SECRET'));
  const fake=join(temp,'process-fixture.mjs');await writeFile(fake,`if(process.argv[2]==='hang')setInterval(()=>{},1000);else if(process.argv[2]==='int64')console.log('{"ok":true,"data":{"id":1234567890123456789,"text":"1234567890123456789"}}');else console.log(JSON.stringify({ok:false,error:{code:'FIXTURE_ONLY'}}));`);
  assert.equal((await runOfficial(process.execPath,[fake],{cwd:temp,env:process.env})).error.code,'FIXTURE_ONLY');
  assert.equal((await runOfficial(process.execPath,[fake,'int64'],{cwd:temp,env:process.env})).data.id,'1234567890123456789');
  await assert.rejects(runOfficial(process.execPath,[fake,'hang'],{cwd:temp,env:process.env,timeout:30}),/超时/);
  let started,settled=false;const began=new Promise(ok=>{started=ok;});
  const shutdownCli=makeOfficialCli({runtime:join(temp,'shutdown'),resource,runner:(_f,_a,opts)=>{const pending=runOfficial(process.execPath,[fake,'hang'],opts);started();return pending.finally(()=>{settled=true;});}});
  const running=shutdownCli.prepare({command:'video list'});const rejected=assert.rejects(running,/取消/);await began;await shutdownCli.close();assert.equal(settled,true);await rejected;
  let progress;
  await assert.rejects(downloadOfficial({directory:join(temp,'bad-download'),platform:'darwin',arch:'arm64',fetchImpl:async url=>url.includes('/cli/version/')?Response.json({err_no:0,data:{latest_version:'1.0.12'}}):url.includes('/SHA256SUMS-')?new Response('0'.repeat(64)+'  douyin-open-cli-1.0.12-darwin-arm64.tar.gz'):new Response(Buffer.from('corrupt'),{headers:{'Content-Length':'7'}}),onProgress:p=>{progress=p;}}),/校验失败/);
  assert.equal(progress.received,7);assert.equal(await stat(join(temp,'bad-download','douyin-open-cli')).catch(()=>null),null);
  const cancelledResource=makeOfficialResource(join(temp,'cancel'),{download:({signal})=>new Promise((yes,no)=>signal.addEventListener('abort',()=>no(Error('cancel'))))});cancelledResource.install();cancelledResource.cancel();await cancelledResource.close();assert.equal(cancelledResource.state.phase,'cancelled');
  console.log('PASS HTTP origin/header boundary, malformed input, bounded process timeout, corrupt download rejection and cancellation.');
  await cli.logout();assert.equal((await cli.status()).account.phase,'signed-out');
}finally{server?.closeAllConnections();if(server)await new Promise(ok=>server.close(ok));await cli.close();await rm(temp,{recursive:true,force:true});}
