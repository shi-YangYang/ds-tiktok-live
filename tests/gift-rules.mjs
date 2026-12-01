import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeGiftRules } from '../src/gift-rules.mjs';

const dir=mkdtempSync(join(tmpdir(),'gift-rules-')),file=join(dir,'gift-rules.json');
try{
  const store=makeGiftRules(file);
  assert.deepEqual(store.list().map(r=>[r.gift,r.action]),[['小心心','heart'],['玫瑰','flower'],['墨镜','patrol']]);
  const rule={gift:'贝壳',action:'flower',line:'贝壳开花啦！'},saved=[rule];
  assert.deepEqual(store.replace(saved),saved);
  assert.deepEqual(makeGiftRules(file).match('贝壳'),rule);
  assert.equal(store.match('金贝壳'),null);assert.equal(store.match('玫瑰'),null);
  store.list()[0].line='只改了快照';assert.deepEqual(store.match('贝壳'),rule);
  const before=readFileSync(file,'utf8');
  for(const invalid of [null,[null],[rule,{...rule,gift:' 贝壳 '}],Array(33).fill(rule),
    [{...rule,gift:' ' }],[{...rule,gift:'🐟'.repeat(33)}],[{...rule,line:'字'.repeat(81)}],
    [{...rule,line:'换\n行'}],[{...rule,line:123}],[{...rule,action:'new-action'}]]){
    assert.throws(()=>store.replace(invalid));
  }
  assert.equal(readFileSync(file,'utf8'),before);assert.deepEqual(store.list(),saved);
  renameSync(dir,dir+'-offline');
  try{assert.throws(()=>store.replace([]),/保存失败/);assert.deepEqual(store.list(),saved);}
  finally{renameSync(dir+'-offline',dir);}
  assert.deepEqual(store.replace([]),[]);assert.deepEqual(makeGiftRules(file).list(),[]);
  console.log('PASS：礼物精确匹配、规则校验、原子保存与重启恢复；保存失败保留旧规则，空列表可停用。');
}finally{rmSync(dir,{recursive:true,force:true});}
