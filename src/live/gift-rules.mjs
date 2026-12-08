import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { wavDuration } from '../voice/voice.mjs';

// Each line, action, and recording is shipped together. Runtime settings never override them.
const directory=new URL('../gift-lines/',import.meta.url);
const {voice,clips}=JSON.parse(readFileSync(new URL('manifest.json',directory),'utf8'));
const rules=new Map(clips.map(({gift,action,line,file,sha256})=>[gift,{
  rule:Object.freeze({gift,action,line}),file,sha256
}]));

export function makeGiftRules(){
  const cache=new Map();
  return {
    list:()=>Array.from(rules.values(),entry=>entry.rule),
    match:gift=>rules.get(gift)?.rule??null,
    async audioFor(gift){
      if(cache.has(gift))return cache.get(gift);
      const entry=rules.get(gift);
      if(!entry)throw Error('没有对应的礼物录音');
      const buffer=await readFile(new URL(entry.file,directory));
      if(createHash('sha256').update(buffer).digest('hex')!==entry.sha256)throw Error('礼物录音校验失败：'+gift);
      const clip={buffer,duration:wavDuration(buffer),voice,computeMs:0};
      cache.set(gift,clip);return clip;
    }
  };
}
