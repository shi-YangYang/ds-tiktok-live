import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const defaults=[
  {gift:'小心心',action:'heart',line:'接住小心心啦！我也比一颗，放进你手心。'},
  {gift:'玫瑰',action:'flower',line:'谢谢你的玫瑰！我把它插在键盘旁，今天的工位开花啦。'},
  {gift:'墨镜',action:'patrol',line:'收到墨镜！嘘，老板巡岗，让我装一会儿认真鱼。'}
];
const actions=new Set(['heart','flower','patrol']);
function field(value,label,limit){
  if(typeof value!=='string'||/[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value))
    throw Error(label+'必须是单行文本，且不含控制字符');
  const text=value.trim();
  if(!text||[...text].length>limit)throw Error(label+'须为 1 至 '+limit+' 个字符');
  return text;
}
function validate(input){
  if(!Array.isArray(input)||input.length>32)throw Error('礼物规则必须是数组，最多 32 条');
  const seen=new Set();
  return Array.from(input,row=>{
    if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(k=>!['gift','action','line'].includes(k)))
      throw Error('每条规则只填写礼物名、动作和台词');
    const gift=field(row.gift,'礼物名',32),line=field(row.line,'台词',80);
    if(!actions.has(row.action))throw Error('未知的礼物动作');
    if(seen.has(gift))throw Error('礼物名重复：'+gift);
    seen.add(gift);
    return {gift,action:row.action,line};
  });
}

export function makeGiftRules(file){
  let rules;
  try{rules=validate(JSON.parse(readFileSync(file,'utf8')));}
  catch(error){
    if(error.code==='ENOENT')rules=defaults;
    else{rules=[];console.warn('礼物规则读取失败，已暂停礼物动作并保留原文件：'+error.message);}
  }
  const list=()=>rules.map(row=>({...row}));
  return {
    list,
    match(gift){const row=rules.find(r=>r.gift===gift);return row?{...row}:null;},
    replace(input){
      const next=validate(input),temp=file+'.'+randomUUID()+'.tmp';
      try{
        writeFileSync(temp,JSON.stringify(next,null,2)+'\n',{flag:'wx',mode:0o600,flush:true});
        renameSync(temp,file);
      }catch(error){
        if(error.code!=='EEXIST')try{rmSync(temp,{force:true});}catch{} // Report the original save error.
        throw Error('礼物规则保存失败：'+error.message,{cause:error});
      }
      rules=next;return list();
    }
  };
}
