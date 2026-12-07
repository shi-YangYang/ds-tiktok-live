// Product tools augment the official Harness profile. Folder selection only sets cwd.
import {catalogue} from './studio-catalogue.mjs';
import {generalTools} from './general-catalogue.mjs';
import {extensionTools} from './general-extension-catalogue.mjs';
import {videoTools} from '../video/video-tool-schema.mjs';
// Product names are fixed; upstream names are discovered from the active model request.
const labels=['制作文件','读制作文件','写制作文件','搜索 Skill','检查 Skill','安装 Skill','读已安装 Skill','复制 Skill 素材','准备 Python','研究浏览器','连接 MCP','MCP 连接','断开 MCP','登记视频','合成配音','渲染视频','保存本机投稿草稿','分析工程音频'];
export const productionTools=videoTools.map((tool,i)=>({label:labels[i],definition:tool.name==='ds_skill_read'?{...tool,name:'ds_video_skill_read'}:tool}));
const all=[...catalogue,...generalTools,...extensionTools,...productionTools];
export const studioCatalogue=()=>all;
const product=new Map(all.map(({definition:{name,description},label})=>[name,{name,description,label}]));
export const productInventory=[...product.values()];
export function modelInventory(tools){
  return (tools||[]).flatMap(t=>{
    const f=t.function;if(!f||typeof f.name!=='string')return [];
    return [product.get(f.name)||{name:f.name,label:f.name,description:String(f.description||'').slice(0,280)}];
  });
}
