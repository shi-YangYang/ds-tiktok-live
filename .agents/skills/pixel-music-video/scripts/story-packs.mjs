// Resolve artwork inside the video project at compose time. A finished HTML
// composition embeds its pixels and no longer depends on the original file tree.
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {inputFile} from './local.mjs';

const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const names=/^[A-Za-z][A-Za-z0-9_-]*$/;
const pngSignature=Buffer.from([137,80,78,71,13,10,26,10]);
const anchorOK=v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
function entries(table,label) {
  if(table===undefined)return [];
  if(!object(table))throw Error(label+' 应是按素材名索引的对象。');
  return Object.entries(table).map(([name,item])=>{
    if(!names.test(name))throw Error(label+' 的素材名须以英文字母开始，且只含字母、数字、下划线或短横。');
    if(!object(item))throw Error(label+'.'+name+' 应为对象。');
    return [name,item];
  });
}
function pngSize(data,path) {
  const bad=()=>Error(path+'：不是有效的静态 PNG。');
  if(data.length<33 || !data.subarray(0,8).equals(pngSignature) || data.readUInt32BE(8)!==13 || data.toString('ascii',12,16)!=='IHDR')throw bad();
  const width=data.readUInt32BE(16),height=data.readUInt32BE(20);
  if(!width||!height||width>2147483647||height>2147483647)throw bad();
  let pos=33,encoded=false;
  while(pos<=data.length-12){
    const n=data.readUInt32BE(pos),type=data.toString('ascii',pos+4,pos+8);
    if(n>data.length-pos-12)throw bad();
    if(type==='acTL')throw Error(path+'：请使用静态 PNG；镜头动画需由歌曲时间控制。');
    if(type==='IDAT'&&n)encoded=true;
    if(type==='IEND'&&!n&&encoded)return {width,height};
    pos+=12+n;
  }
  throw bad();
}

export async function readStoryPacks(board) {
  const maps={sets:{},props:{}},tags=[],byPath=new Map();
  async function asset(path,isScenery,label) {
    if(typeof path!=='string'||extname(path).toLowerCase()!=='.png')throw Error(label+'：需要工程内的 .png 文件。');
    let record=byPath.get(path);
    if(!record){
      const bytes=await readFile(await inputFile(path)),{width,height}=pngSize(bytes,path);
      const id='mv-story-sprite-'+byPath.size;
      record={width,height,id};byPath.set(path,record);
      // Never use a caller-supplied name, path or markup as an HTML attribute.
      tags.push('<img hidden alt="" loading="eager" decoding="sync" id="'+id+'" src="data:image/png;base64,'+bytes.toString('base64')+'">');
    }
    if(isScenery&&(record.width!==480||record.height!==270))throw Error(label+'：场景图层必须是 480×270 像素；读到 '+record.width+'×'+record.height+'。');
    return record.id;
  }
  for(const [name,item] of entries(board.scenePacks,'scenePacks')){
    const label='scenePacks.'+name;
    const set={back:await asset(item.back,true,label+'.back')};
    if(item.front!==undefined)set.front=await asset(item.front,true,label+'.front');
    maps.sets[name]=set;
  }
  for(const [name,item] of entries(board.propPacks,'propPacks')){
    const label='propPacks.'+name;
    if(!anchorOK(item.anchor))throw Error(label+'.anchor：需要两个 0–1 的数，标出持握点或落地锚点。');
    maps.props[name]={image:await asset(item.image,false,label+'.image'),anchor:[...item.anchor]};
  }
  return {markup:tags.join('\n'),maps};
}

// Serialized into the offline HTML by the composer. Keep everything it uses
// inside this function. Hidden <img>s take part in the normal document load.
export function bindStoryPacks(builtin,maps) {
  const own=(obj,k)=>Object.hasOwn(obj,k);
  function pack(table,ref) {
    const key=ref.slice(5);
    if(!own(table,key))throw Error('未声明的分镜素材：'+ref);
    return table[key];
  }
  function picture(id) {
    const img=document.getElementById(id);
    if(!img||!img.complete||!img.naturalWidth||!img.naturalHeight)throw Error('分镜 PNG 尚未就绪或无法解码：'+id);
    return img;
  }
  return {
    draw(ctx,options={}){
      const {set,layer='back'}=options;
      if(typeof set!=='string'||!set.startsWith('pack:'))return builtin.draw(ctx,options);
      if(layer!=='back'&&layer!=='front')throw Error('未知的分镜图层：'+layer);
      const s=pack(maps.sets,set);
      if(layer==='front'&&!s.front)return;
      const img=picture(s[layer]);
      ctx.save();try{ctx.imageSmoothingEnabled=false;ctx.drawImage(img,0,0,480,270);}finally{ctx.restore();}
    },
    prop(ctx,options={}){
      const {kind,x=0,y=0,flip=false}=options;
      if(typeof kind!=='string'||!kind.startsWith('pack:'))return builtin.prop(ctx,options);
      const p=pack(maps.props,kind),img=picture(p.image),w=options.size??img.naturalWidth;
      if(!Number.isFinite(w)||w<=0)throw Error('分镜道具的像素宽度必须为正数。');
      const h=w*img.naturalHeight/img.naturalWidth,[ax,ay]=options.anchor==='center'?[.5,.5]:p.anchor;
      ctx.save();try{
        ctx.imageSmoothingEnabled=false;ctx.translate(Math.round(x),Math.round(y));if(flip)ctx.scale(-1,1);
        ctx.drawImage(img,Math.round(-w*ax),Math.round(-h*ay),Math.max(1,Math.round(w)),Math.max(1,Math.round(h)));
      }finally{ctx.restore();}
    }
  };
}
