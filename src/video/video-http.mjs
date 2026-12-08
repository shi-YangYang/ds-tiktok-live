import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {extname,basename} from 'node:path';
import {videoBody} from './video-bridge.mjs';
const mime={'.mp4':'video/mp4','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.wav':'audio/wav','.mp3':'audio/mpeg','.m4a':'audio/mp4','.lrc':'text/plain; charset=utf-8','.srt':'text/plain; charset=utf-8','.vtt':'text/vtt; charset=utf-8','.txt':'text/plain','.md':'text/plain','.json':'application/json'};
export function videoHttp(agent){
  return async(req,res,path)=>{
    if(!path.startsWith('/api/video/'))return false;
    const json=(v,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(v));};
    if(req.headers['x-ds-video']!=='1'||req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)){json({error:'只接受本机设置页操作。'},403);return true;}
    try{
      const u=new URL(req.url,'http://'+req.headers.host),route=path.slice('/api/video/'.length);
      if(req.method==='GET'){
        if(route==='status')json(await agent.status(u.searchParams.get('id')));
        else if(route==='files')json(await agent.files(u.searchParams.get('id')));
        else if(route==='file'){
          const file=await agent.file(u.searchParams.get('id'),u.searchParams.get('path')),{size}=await stat(file);
          res.writeHead(200,{'Content-Type':mime[extname(file).toLowerCase()]||'application/octet-stream','Content-Length':size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(basename(file))});
          createReadStream(file).on('error',()=>res.destroy()).pipe(res);
        }else json({error:'接口不存在。'},404);
      }else if(req.method==='POST'){
        if(route==='upload'||route==='replace'){
          if(req.headers['content-type']!=='application/octet-stream')throw Error('素材上传格式无效。');
          const id=u.searchParams.get('id'),name=decodeURIComponent(req.headers['x-file-name']||'');json(route==='replace'?await agent.replaceAsset(id,u.searchParams.get('path'),name,req):await agent.upload(id,name,req));return true;
        }
        if(!/^application\/json\b/.test(req.headers['content-type']||''))throw Error('请求格式无效。');
        const data=await videoBody(req);if(!data||Array.isArray(data)||typeof data!=='object')throw Error('请求格式无效。');
        const actions={'projects/rename':()=>agent.renameProject(data.id,data.title),'projects/remove':()=>agent.removeProject(data.id),'files/remove':()=>agent.removeFile(data.id,data.path,data.artifactId),'chat/clear':()=>agent.clearChat(data.id),create:()=>agent.create(),start:()=>agent.start(data),cancel:()=>agent.cancel(),install:()=>agent.install(),'install/cancel':()=>agent.resource.cancel(),'skills/remove':()=>agent.removeSkill(data.name)};
        if(!Object.hasOwn(actions,route))json({error:'接口不存在。'},404);else json(await actions[route]());
      }else json({error:'请求方法无效。'},405);
    }catch(e){if(!res.headersSent)json({error:String(e.message).slice(0,1500),code:e.code==='VIDEO_PROJECT_MISSING'?e.code:undefined},e.code==='VIDEO_PROJECT_MISSING'?404:400);else res.destroy();}
    return true;
  };
}
