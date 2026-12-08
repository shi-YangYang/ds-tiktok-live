// Real local Chromium; every request is fulfilled offline. No Douyin login or publication.
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import {createRequire} from 'node:module';
const root=resolve(process.argv[2]||fileURLToPath(new URL('..',import.meta.url)));
const {makeOfficialCli}=await import(pathToFileURL(join(root,'src/douyin/official-cli.mjs')));
const {makeCreatorWeb}=await import(pathToFileURL(join(root,'src/douyin/creator-web.mjs')));
const {chromium}=createRequire(join(root,'package.json'))('playwright-core');
const uid='710000000000000001',item='710000000000000002',uploadId='v0_fixture_uploaded';
const refused={ok:false,exitCode:1,error:{code:'API_ERROR',message:'err_no=28001056 API unavailable'}};
export async function run(scenario='ok'){
 const dir=await mkdtemp(join(tmpdir(),'ds-public-upload-'));let posts=0,uploads=0,published=false,identityReads=0;const commands=[];
 const web=makeCreatorWeb({runtime:dir,launch:async(profile,options)=>{
  const context=await chromium.launchPersistentContext(profile,options);
  context.on('page',page=>{page.on('pageerror',e=>console.error('FIXTURE_PAGE_ERROR',e.message));page.on('console',m=>{if(m.type()==='error')console.error('FIXTURE_CONSOLE',m.text());});});
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());let body,headers={'Access-Control-Allow-Origin':'*'};
   if(url.searchParams.get('Action')==='CommitUploadInner'){uploads++;body={Result:{Vid:uploadId}};}
   else if(url.pathname==='/web/api/media/user/info/'){identityReads++;body={status_code:0,user:{uid:scenario==='account_changed'&&uploads>0?'710000000000000099':uid,nickname:'fixture'}};}
   else if(url.pathname==='/web/api/creator/item/list')body={status_code:0,items:published?[{id:item,description:'fixture public',visibility:0,video_info:{vid:uploadId},review:{status:1}}]:[],has_more:false};
   else if(url.pathname==='/web/api/media/aweme/create_v2/'){
    posts++;const data=req.postDataJSON().item.common;assert.equal(data.visibility_type,0);assert.equal(data.video_id,uploadId);assert.equal(data.item_title,'fixture public');
    published=true;body=scenario==='unknown_receipt'?{status_code:0}:{status_code:0,item_id:item};
   }else{
    const editor=url.pathname.endsWith('/content/upload');
    const html=editor?`<input type="file" accept="video/mp4"><div id="editor">${scenario==='existing_draft'?'<textarea>existing unsent draft</textarea>':''}</div><script>
     document.querySelector('input').onchange=async()=>{
      await fetch('https://fixture.douyinvod.com/?Action=CommitUploadInner',{method:'POST',body:'fixture'});
      document.querySelector('#editor').innerHTML='<input placeholder="添加标题" value="fixture public"><fieldset role="radiogroup" aria-label="谁可以看"><label><input type="radio" name="visibility" value="0">公开</label><label><input type="radio" name="visibility" value="1" checked>仅自己可见</label></fieldset><button id="publish">发布</button>';
      ${scenario==='processing'?"document.querySelector('#publish').disabled=true;setTimeout(()=>{document.querySelector('#publish').disabled=false},1200);":''}
      document.querySelector('#publish').onclick=()=>{
       const payload={item:{common:{video_id:'${uploadId}',visibility_type:${scenario==='private_request'?'1':"Number(document.querySelector('input[name=visibility]:checked').value)"},item_title:${scenario==='title_mutated'?"'different title'":"document.querySelector('input[placeholder]').value"},media_type:4,timing:0}}};
       const send=()=>fetch('/web/api/media/aweme/create_v2/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}).catch(()=>{});
       send();${scenario==='duplicate'?'send();':''}
      };
     };</script>`:'<main>offline creator manager</main>';
    return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html});
   }
   return route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify(body)});
  });return context;
 }});
 const resource={state:{phase:'ready'},inspect:async()=>({phase:'ready',version:'fixture'}),executable:async()=>'/fixture',close:async()=>{}};
 const cli=makeOfficialCli({runtime:dir,resource,creator:web,runner:async(_file,args,options)=>{
  if(args[0]==='auth')return {ok:true,data:{logged_in:true,open_id:scenario==='cli_account_changed'&&commands.includes('video upload')?'different-account':'fixture-open-id'}};
  commands.push(args.slice(0,2).join(' '));
  if(scenario.startsWith('cli_')){
   if(args[1]==='upload')return {ok:true,data:{data:{video:{video_id:uploadId},error_code:0}}};
   if(args[1]==='publish'){
    assert(args.includes('--retries=0'));
    assert.deepEqual(JSON.parse(options.input),{video_id:uploadId,text:'fixture public',private_status:0});
    if(scenario==='cli_unknown')return {ok:false,error:{code:'WRITE_OUTCOME_UNKNOWN'}};
    if(scenario==='cli_publish_refused')return refused;
    return {ok:true,data:{data:{item_id:item,error_code:0}}};
   }
  }
  return refused;
 }});
 try{
  await cli.creatorCheck();
  const f=await cli.addFile({kind:'video',name:'fixture public.mp4',stream:Readable.from([Buffer.from('offline fixture')])});
  const plan=await cli.prepare({command:'video upload',fields:{file:f.id}});
  assert.equal(posts,0);assert.equal(uploads,0);assert.equal(commands.length,0);
  const r=await cli.confirm(plan.confirmation.id);await assert.rejects(cli.confirm(plan.confirmation.id),/失效|执行/);
  return {ok:r.ok,published:r.data?.published??false,visibility:r.data?.visibility??null,posts,uploads,commands,error:r.error?.code??null,preview:plan.confirmation.preview['发布范围']??null,retained:web.status().uploadOpen};
 }finally{await cli.close();await rm(dir,{recursive:true,force:true});}
}
if(process.env.PUBLIC_UPLOAD_PROBE==='1'||process.env.PUBLIC_UPLOAD_CASE)console.log(JSON.stringify(await run(process.env.PUBLIC_UPLOAD_CASE||'ok')));
else{
 const ok=await run();assert(ok.ok&&ok.published);assert.equal(ok.visibility,'public');assert.equal(ok.posts,1);assert.equal(ok.retained,false);assert.match(ok.preview,/公开/);
 const twice=await run('duplicate');assert(twice.ok);assert.equal(twice.posts,1);
 const privateRequest=await run('private_request');assert.equal(privateRequest.ok,false);assert.equal(privateRequest.posts,0);
 const titleChanged=await run('title_mutated');assert.equal(titleChanged.ok,false);assert.equal(titleChanged.posts,0);
 const processing=await run('processing');assert(processing.ok&&processing.published);assert.equal(processing.posts,1);
 const unknown=await run('unknown_receipt');assert.equal(unknown.error,'WRITE_OUTCOME_UNKNOWN');assert.equal(unknown.posts,1);assert(unknown.retained);
 const changed=await run('account_changed');assert.equal(changed.ok,false);assert.equal(changed.posts,0);
 const draft=await run('existing_draft');assert.equal(draft.error,'CREATOR_DRAFT_OPEN');assert.equal(draft.posts,0);assert.equal(draft.uploads,0);assert(draft.retained);
 const official=await run('cli_success');assert(official.ok&&official.published);assert.equal(official.uploads,0);assert.deepEqual(official.commands,['video upload','video publish']);
 const uncertain=await run('cli_unknown');assert.equal(uncertain.error,'WRITE_OUTCOME_UNKNOWN');assert.equal(uncertain.uploads,0);assert.deepEqual(uncertain.commands,['video upload','video publish']);
 const changedCli=await run('cli_account_changed');assert.equal(changedCli.error,'CREATOR_ACCOUNT_CHANGED');assert.equal(changedCli.uploads,0);assert.deepEqual(changedCli.commands,['video upload']);
 const fallback=await run('cli_publish_refused');assert(fallback.ok&&fallback.published);assert.equal(fallback.posts,1);assert.deepEqual(fallback.commands,['video upload','video publish']);
 console.log('PASS one confirmation, upload then public publication; private request blocked; one POST even on page retry; unknown receipt/account swap stop; CLI success/refusal/unknown branches. All browser traffic offline.');
}
