import assert from 'node:assert/strict';
import test from 'node:test';
import {lrcCues,compareLrc} from '../src/video/video-lrc-source.mjs';

const microlrc=Buffer.from('[ar:测试作者]\n[00:00.20][00:01.20]灯亮了\n[00:00.55]灯转身\n[00:01.00]\n[00:01.50]\n');
const span={sourceIn:0,sourceOut:2};
const rows=()=>lrcCues(microlrc,2);
const clean=r=>r.map(({start,end,text})=>({start,end,text}));

test('双时间戳的重复句不去重；无词的空时间标签只负责收词',()=>{
  assert.deepEqual(clean(rows()),[
    {start:.2,end:.55,text:'灯亮了'},
    {start:.55,end:1,text:'灯转身'},
    {start:1.2,end:1.5,text:'灯亮了'}
  ]);
  assert.equal(compareLrc(rows(),clean(rows()),span).ok,true);
});

test('逐时间点对照，不靠去重文本或总句数：少、改、挪、重排、多都拒绝',()=>{
  const src=rows(),c=clean(src);
  for(const draft of [
    c.slice(0,2),
    c.map((line,i)=>i===1?{...line,text:'另一个词'}:line),
    c.map((line,i)=>i===2?{...line,start:1.3}:line),
    [c[1],c[0],c[2]],
    [...c,{start:1.6,end:1.8,text:'额外的一句'}],
    c.map((line,i)=>i===0?{...line,end:line.start}:line)
  ]){
    const result=compareLrc(src,draft,span);
    assert.equal(result.ok,false);
    assert(result.issues.length>0);
  }
});

test('授权选段只使用本段的词，跨剪点的句子保留，成片时间从零开始',()=>{
  const src=rows(),clip={sourceIn:.3,sourceOut:1.3};
  const excerpt=[{start:0,end:.25,text:'灯亮了'},{start:.25,end:.7,text:'灯转身'},{start:.9,end:1,text:'灯亮了'}];
  assert.equal(compareLrc(src,excerpt,clip).ok,true);
  assert.equal(compareLrc(src,excerpt.slice(1),clip).ok,false);
  assert.equal(compareLrc(src,[],{sourceIn:1,sourceOut:1.2}).ok,true);
});

test('同一份 LRC 的编码方式不应改变字幕：UTF-8 BOM、UTF-16LE BOM、GB18030',()=>{
  const ascii='[00:00.00]',text='中国',str=ascii+text+'\n',expected=[{start:0,end:1,text}];
  for(const b of [Buffer.from('\uFEFF'+str,'utf8'),Buffer.from('\uFEFF'+str,'utf16le'),Buffer.concat([Buffer.from(ascii),Buffer.from('d6d0b9fa','hex'),Buffer.from('\n')])])
    assert.deepEqual(clean(lrcCues(b,1)),expected);
});

test('发布在 Skill 中的 LRC 规则与宿主逐字相同',async()=>{
  const {readFile}=await import('node:fs/promises');
  const files=['../src/video/video-lrc-source.mjs','../.agents/skills/pixel-music-video/scripts/lrc-source.mjs'];
  const [host,skill]=await Promise.all(files.map(p=>readFile(new URL(p,import.meta.url))));
  assert(host.equals(skill),'修改 LRC 规则时请同时更新宿主与可移植 Skill。');
});
