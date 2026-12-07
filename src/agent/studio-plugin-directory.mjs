// Discovery reads the pinned installation's offline Official catalog and metadata.
// A catalog entry is not permission to load code. Only these reviewed shipped
// patches may be added to an SDK worker; user input never becomes a path/spec.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {DSH_VERSION} from '../video/video-resource.mjs';

const badge='@deepseek-ai/dsh-experimental-badge-skill-bundle',search='@deepseek-ai/dsh-experimental-session-search';
const reviewed=new Map([
  [badge,'e039b0d413e33ed1294dbe03dd84176d0d52e96dffa856d612d74631cb023c87'],
  [search,'a6eb3a40b4319396403e9cdbe503401b3785c5d3c066e58b4a931c0027dc7f35']
]);
const sha=b=>createHash('sha256').update(b).digest('hex');
const json=async p=>JSON.parse(await readFile(p,'utf8'));
async function metadata(root,id){
  let m;
  try{m=await json(join(root,id,'package.json'));}catch(e){if(e.code==='ENOENT')return {};throw e;}
  if(m.name!==id)throw Error('本机插件清单与官方条目不符。');
  let meta={};
  try{meta=(await json(join(root,id,'locale','zh.json'))).meta||{};}catch(e){if(e.code!=='ENOENT')throw e;}
  return {version:m.version,title:meta.title,description:meta.description||m.description};
}
async function checkedPatch(root,id){
  const expected=reviewed.get(id);
  if(!expected)throw Error('此插件由运行时管理，不能从这里启用。');
  if((await metadata(root,id)).version!==DSH_VERSION)throw Error('本机插件不存在或不是固定的 SDK 版本。');
  const file=join(root,id,'cordis.patch.yml');
  if(sha(await readFile(file))!==expected)throw Error('本机插件入口与发行版不一致。');
  return file;
}
export function studioPluginDirectory(resource){
  const modules=async()=>join((await resource.paths()).root,'node_modules');
  return {
    async patchPaths(ids=[]){
      if(!ids.length)return [];
      const root=await modules();return Promise.all(ids.map(id=>checkedPatch(root,id)));
    },
    async list(enabled=[]){
      if(!resource)return {items:[],message:'请先在资源中心安装 DSH 以查看本机官方目录。'};
      try{
        const root=await modules(),owner=join(root,'@deepseek-ai/dsh-official-bundles');
        const file=join(owner,'lib/index.js');
        if((await json(join(owner,'package.json'))).version!==DSH_VERSION||
           sha(await readFile(file))!=='089669a2dc5e8fb5d9205067ad575e4c8a70bcd42422e068ccbf4fa919c071d0')throw Error('本机官方目录与固定发行版不匹配。');
        // This distribution module exports data only, independently of provider code.
        const {OPTIONAL_BUNDLES,OFFICIAL_ON_DEMAND_CATALOG,OFFICIAL_CONNECTOR_CATALOG}=await import(pathToFileURL(file));
        const entries=[...OPTIONAL_BUNDLES.map(packageName=>({packageName,type:'optional'})),
          ...OFFICIAL_ON_DEMAND_CATALOG.map(c=>({...c,type:'on-demand'})),
          ...OFFICIAL_CONNECTOR_CATALOG.map(c=>({...c,type:'connector'}))];
        const items=await Promise.all(entries.map(async({packageName:id,type,meta})=>{
          const m=await metadata(root,id),supported=reviewed.has(id)&&m.version===DSH_VERSION;
          return {id,type,title:m.title||meta?.title.zh||id,description:m.description||meta?.description.zh||'',
            installed:!!m.version,version:m.version||null,supported,enabled:supported&&enabled.includes(id)};
        }));
        return {items:items.sort((a,b)=>Number(b.supported)-Number(a.supported)||a.title.localeCompare(b.title,'zh-CN')),version:DSH_VERSION};
      }catch(e){return {items:[],message:e.code?'本机官方目录不可读取；请在资源中心检查 DSH。':e.message};}
    },
    async check(id){await checkedPatch(await modules(),id);}
  };
}
