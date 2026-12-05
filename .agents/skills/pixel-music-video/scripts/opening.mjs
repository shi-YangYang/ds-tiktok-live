// Directors fill the shot descriptions. Durations are suggestions until composition,
// where coverage, the handoff to the first lyric and the title's source are checked.
const sec=n=>Math.round(n*1e6)/1e6;
const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6;
const labels={title:'片名',artist:'演唱',lyricist:'词',composer:'曲',arranger:'编曲',producer:'制作人'};
export function openingPlan(end){
  if(!(end>0))return null;
  const boundaries=end<6?[0,end]:[0,sec(Math.min(4,end*.28)),sec(end*.72),end];
  const phases=end<6?['compact']:['prop','place','handoff'];
  return {start:0,end,beats:phases.map((phase,i)=>({phase,start:boundaries[i],end:boundaries[i+1],visual:'',camera:'',anchor:''}))};
}
export function resolveMetadata(plan,board){
  const metadata={...plan.metadata};
  if(board.metadata!==undefined){
    if(!board.metadata||typeof board.metadata!=='object'||Array.isArray(board.metadata))throw Error('board.metadata 必须是已核实的歌曲署名对象。');
    for(const [key,val] of Object.entries(board.metadata)){
      if(!Object.hasOwn(labels,key)||typeof val!=='string'||!val.trim())throw Error('board.metadata.'+key+'：只接受已核实的片名和署名文字。');
      if(metadata[key]&&metadata[key]!==val.trim())throw Error('board.metadata.'+key+' 与原始歌词署名冲突，不能覆盖原件。');
      metadata[key]=val.trim();
    }
  }
  return metadata;
}
export function openingIssues(plan,board,hasVisual){
  const issues=[];
  let metadata;
  try{metadata=resolveMetadata(plan,board);}catch(e){issues.push(e.message);}
  if(!plan.opening){
    if(board.opening!=null)issues.push('opening：此计划没有完整歌曲前奏，请不要额外插入或延长片头。');
    return issues;
  }
  if(metadata&&!metadata.title)issues.push('metadata.title：请从用户或已核实的歌曲资料提供片名，不要从文件名猜。');
  const op=board.opening,spec=plan.opening;
  if(!op||!close(op.start,0)||!close(op.end,spec.end)||!Array.isArray(op.beats)||op.beats.length!==spec.beats.length)
    return [...issues,'opening：复制 song_plan.opening，填写道具题名、环境和首句交接的完整分镜，覆盖 0–'+spec.end+' 秒。'];
  let cursor=0;const visuals=new Set();
  op.beats.forEach((b,i)=>{
    const path='opening.beats['+i+']';
    if(!b||b.phase!==spec.beats[i].phase||!close(b.start,cursor)||!Number.isFinite(b.end)||b.end<=b.start||b.end>spec.end+1e-6){issues.push(path+'：阶段或时间错误；片头必须按时序无缝交到首句。');return;}
    // At least one real 12fps sample is needed for a purported phase.
    if(Math.ceil(b.start*12)/12>=b.end)issues.push(path+'：这个阶段没有可渲染的帧。');
    cursor=b.end;
    for(const key of ['visual','camera','anchor'])if(!hasVisual(b[key]))issues.push(path+'.'+key+'：填写实际能看见的动作、取景或承接物，不要留空或占位。');
    if(hasVisual(b.visual)&&visuals.has(b.visual.trim()))issues.push(path+'.visual：各阶段不能重复使用同一个静止画面说明。');
    else if(hasVisual(b.visual))visuals.add(b.visual.trim());
  });
  if(!close(cursor,spec.end))issues.push('opening：最后一个阶段必须恰在首句起点结束。');
  return issues;
}
export function openingCredits(plan,metadata){
  if(plan.credits?.length||!plan.opening)return plan.credits??[];
  // SRT/VTT or LRC without timed credits. Only display confirmed information.
  const texts=[ [metadata.title,metadata.artist].filter(Boolean).join(' - '),
    ...['lyricist','composer','arranger','producer'].filter(k=>metadata[k]).map(k=>labels[k]+'：'+metadata[k]) ].filter(Boolean);
  // Never flash an unreadable carousel during a very short lead-in. The remaining
  // confirmed roles remain available to the artist as metadata.
  const count=Math.max(1,Math.min(texts.length,Math.floor(plan.opening.end/2)));
  const groups=Array.from({length:count},(_,i)=>texts.slice(Math.floor(i*texts.length/count),Math.floor((i+1)*texts.length/count)).join('  ·  '));
  return groups.map((text,i)=>({start:sec(i*plan.opening.end/count),end:sec((i+1)*plan.opening.end/count),text}));
}
