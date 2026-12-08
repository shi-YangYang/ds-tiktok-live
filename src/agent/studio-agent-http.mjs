import {createReadStream} from 'node:fs';
import {basename} from 'node:path';
import {documentPath} from './studio-tools.mjs';
import {videoBody} from '../video/video-bridge.mjs';

// Bound a base64 upload before accumulating or parsing it. Only the chat start
// route accepts image bytes; other tools and the video renderer are unchanged.
async function startBody(req,maxBytes=32*1024*1024){
  const parts=[];let size=0;
  for await(const b of req){
    if((size+=b.length)>maxBytes)throw Object.assign(Error('请求内容过大。'),{code:'STUDIO_REQUEST_TOO_LARGE'});
    parts.push(b);
  }
  return JSON.parse(Buffer.concat(parts).toString()||'{}');
}

export function studioAgentHttp(desk,management){
  const prefix='/api/agent/';
  return async(req,res,path)=>{
    if(!path.startsWith(prefix))return false;
    const json=(v,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(v));};
    const origin='http://'+req.headers.host;
    if(req.headers['x-ds-agent']!=='1'||req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==origin)){json({error:'仅接受本机设置页操作。'},403);return true;}
    try{
      const route=path.slice(prefix.length);
      if(req.method==='GET'){
        const p=new URL(req.url,origin).searchParams;
        if(management&&['management/plugins','management/automation','management/commands'].includes(route))json(await management.list(route.slice(11)));
        else if(route==='status')json(await desk.status(p.get('id')));
        else if(route==='references')json(await desk.searchReferences({query:p.get('q')||'',sessionId:p.get('session'),exclude:p.get('exclude')}));
        else if(route==='references/preview')json(await desk.previewReference({sessionId:p.get('session'),kind:p.get('kind'),key:p.get('key'),query:p.get('q')||''}));
        else if(route==='image'){
          const {path:source,meta}=await desk.image(p.get('id'),p.get('image'));
          res.writeHead(200,{'Content-Type':meta.mimeType,'Content-Length':meta.bytes,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; sandbox"});
          createReadStream(source).on('error',()=>res.destroy()).pipe(res);
        }else if(route==='file'||route==='artifact'){
          const f=route==='artifact'?await desk.artifactFile(p.get('id'),p.get('artifact')):await desk.file(p.get('id'),documentPath(p.get('path')));
          res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(basename(f)),'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});createReadStream(f).on('error',()=>res.destroy()).pipe(res);
        }else json({error:'会话接口不存在。'},404);
      }else if(req.method==='POST'){
        if(!/^application\/json\b/.test(req.headers['content-type']||''))throw Error('仅接受 JSON 操作。');
        const b=await (['start','chat/followup'].includes(route)?startBody(req):route.startsWith('management/')?startBody(req,512*1024):videoBody(req)).catch(e=>{if(e.code==='STUDIO_REQUEST_TOO_LARGE')throw e;throw Error('会话参数格式不正确。');});
        if(!b||typeof b!=='object'||Array.isArray(b))throw Error('会话参数格式不正确。');
        const actions={'tools/inspect':()=>desk.inspectTools(b.id),create:()=>desk.create(undefined,{...(Object.hasOwn(b,'reasoning')?{reasoning:b.reasoning}:{}),...(Object.hasOwn(b,'workspacePath')?{workspacePath:b.workspacePath}:{}),...(Object.hasOwn(b,'permissionPreset')?{permissionPreset:b.permissionPreset,confirmed:b.confirmed}:{})}),start:()=>desk.start({id:b.id,prompt:b.prompt,images:b.images}),cancel:()=>desk.cancelSession(b.id),decision:()=>desk.decide(b),
          'chat/followup':()=>desk.followup(b),'chat/queue':()=>desk.editQueue(b),'sessions/pin':()=>desk.setPinned(b.id,b.pinned),
          'sessions/reasoning':()=>desk.setReasoning(b.id,b.model,b.value),'sessions/permission':()=>desk.setPermission(b.id,b.preset,b.confirmed),'sessions/rename':()=>desk.renameProject(b.id,b.title),'sessions/remove':()=>desk.removeProject(b.id),'chat/clear':()=>desk.clearChat(b.id)};
        if(management&&['management/plugins','management/automation'].includes(route))json(await management.mutate(route.slice(11),b));
        else if(!Object.hasOwn(actions,route))json({error:'会话接口不存在。'},404);else json(await actions[route]());
      }else json({error:'请求方法无效。'},405);
    }catch(e){const missing=e.code==='AGENT_SESSION_MISSING';json({error:e.message,...(missing?{code:e.code}:{})},missing?404:400);}
    return true;
  };
}
