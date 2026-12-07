// This subtree has a separate size limit and a non-simple header, including GET/QR.
// A third-party web page cannot read credentials or trigger local CLI actions via forms/images.
export function officialCliHttp(cli,watch,knowledge){
  return async(req,res,path)=>{
    if(!path.startsWith('/api/official-cli/'))return false;
    const json=(value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
    const suffix=path.slice('/api/official-cli/'.length);
    if(req.headers['x-ds-official']!=='1'||(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)||req.headers['sec-fetch-site']==='cross-site'){
      json({error:'只接受本机设置页操作。'},403);return true;
    }
    try{
      if(req.method==='GET'){
        if(suffix==='knowledge'&&knowledge)json(knowledge.settings());
        else if(suffix==='watch/status'&&watch)json(watch.status());
        else if(suffix==='status')json(await cli.status());
        else if(suffix==='catalog')json(cli.catalog);
        else if(suffix==='qr'){const image=await cli.qr();res.writeHead(200,{'Content-Type':'image/png','Content-Length':image.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(image);}
        else json({error:'接口不存在。'},404);
      }else if(req.method==='POST'){
        if(suffix==='files'){
          if(req.headers['content-type']!=='application/octet-stream')throw Error('文件上传格式无效。');
          let name;try{name=decodeURIComponent(req.headers['x-file-name']||'');}catch{throw Error('文件名无效。');}
          json(await cli.addFile({name,kind:req.headers['x-file-kind'],stream:req}));return true;
        }
        if(!/^application\/json\b/.test(req.headers['content-type']||''))throw Error('请求格式无效。');
        let size=0;const parts=[];for await(const p of req){size+=p.length;if(size>2*1024*1024)throw Error('输入超过大小限制。');parts.push(p);}
        let data;try{data=JSON.parse(Buffer.concat(parts).toString()||'{}');}catch{throw Error('输入不是有效的 JSON。');}
        if(!data||typeof data!=='object'||Array.isArray(data))throw Error('输入格式无效。');
        const actions={
          ...(watch?{'watch/configure':()=>watch.configure(data)}:{}),
          ...(knowledge?{knowledge:()=>knowledge.save(data)}:{}),
          install:()=>cli.install(),cancel:()=>cli.cancel(),
          'account/check':()=>cli.accountStatus(data.verify===true),
          'login/begin':()=>cli.login(false,data.force===true),'login/check':()=>cli.login(true),'login/cancel':()=>cli.cancelLogin().then(()=>({ok:true})),
          logout:()=>cli.logout(),prepare:()=>cli.prepare(data),confirm:()=>cli.confirm(data.id),
          'creator/login':()=>cli.creatorLogin(),'creator/check':()=>cli.creatorCheck(),'creator/close':()=>cli.creatorClose(),
          'files/remove':()=>cli.removeFile(data.id)
        };
        if(!Object.hasOwn(actions,suffix))json({error:'接口不存在。'},404);else json(await actions[suffix]());
      }else json({error:'不支持的请求方法。'},405);
    }catch(e){json({error:String(e.message||'操作未完成。').split('\n')[0].slice(0,300)},400);}
    return true;
  };
}
