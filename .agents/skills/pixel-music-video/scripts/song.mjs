import {extname} from 'node:path';
import {mediaInspect} from './media.mjs';
import {captionImport} from './timeline.mjs';
import {openingPlan,openingIssues} from './opening.mjs';
import {castIssues} from './cast-layer.mjs';

const epsilon=1e-6;
const sec=value=>Math.round(value*1e6)/1e6;
const positive=value=>Number.isFinite(value)&&value>0;
const span=(start,end)=>Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>start;
const offsetArg=value=>typeof value==='string'&&value.trim()!=='' ? Number(value) : NaN;
const usage='用法：song_plan AUDIO TIMED_LYRICS|--instrumental [--clip FROM TO]（秒）。';

// The audio, never the first/last lyric timestamp, is the master clock.
export async function songPlan(args) {
  if(!Array.isArray(args)||(args.length!==2&&args.length!==5)||(args.length===5&&args[2]!=='--clip'))throw Error(usage);
  const [audio,lyricsPath]=args;
  if(!['.wav','.m4a','.mp3'].includes(extname(audio).toLowerCase()))throw Error('请选择工程内这版歌曲的 WAV/MP3/M4A 原始音轨。');
  const info=await mediaInspect([audio]),track=info.streams.find(s=>s.type==='audio');
  if(!track)throw Error('所选文件没有音轨。');
  const sourceDuration=sec(positive(track.duration)?track.duration:info.duration);
  if(!positive(sourceDuration))throw Error('不能确定源音轨时长。');
  const excerpt=args.length===5;
  const sourceIn=excerpt?offsetArg(args[3]):0, requestedOut=excerpt?offsetArg(args[4]):sourceDuration;
  if(!span(sourceIn,requestedOut)||requestedOut>sourceDuration+epsilon)throw Error('选段须满足 0 ≤ FROM < TO ≤ 源音轨时长 '+sourceDuration+' 秒。');
  const start=sec(sourceIn),end=sec(Math.min(sourceDuration,requestedOut)),duration=sec(end-start);
  if(!positive(duration))throw Error('选段时长太短。');
  const instrumental=lyricsPath==='--instrumental';
  const imported=instrumental?{format:null,captions:[]}:await captionImport([lyricsPath,String(sourceDuration)]);
  const rows=imported.captions.slice().sort((a,b)=>a.start-b.start);
  const captions=[];
  rows.forEach((line,i)=>{
    if(i&&line.start<rows[i-1].end-epsilon)throw Error('第 '+(i+1)+' 句与前句时间重叠；请先整理为与该录音对应的单轨字幕。');
    if(line.start>=end||line.end<=start)return;
    const left=sec(Math.max(start,line.start)-start),right=sec(Math.min(end,line.end)-start);
    if(right>left)captions.push({id:'l'+(i+1),start:left,end:right,text:line.text});
  });
  const shots=[];
  function slot(from,to,kind,lyricIds){if(to>from)shots.push({id:'s'+(shots.length+1),start:from,end:to,kind,lyricIds,visual:''});}
  let cursor=0;
  for(const cue of captions){
    slot(cursor,cue.start,cursor===0?'intro':'interlude',[]);
    slot(cue.start,cue.end,'lyric',[cue.id]);cursor=cue.end;
  }
  slot(cursor,duration,captions.length?'outro':'instrumental',[]);
  const credits=(imported.credits??[]).filter(c=>c.start<end&&c.end>start).map(c=>({start:sec(Math.max(start,c.start)-start),end:sec(Math.min(end,c.end)-start),text:c.text}));
  const opening=!instrumental&&!excerpt&&captions.length?openingPlan(captions[0].start):null;
  return {audio,lyricsPath:instrumental?null:lyricsPath,format:imported.format,instrumental,metadata:imported.metadata??{},credits,opening,
    mode:excerpt?'clip':'full',sourceDuration,sourceIn:start,sourceOut:end,duration,captions,shots,
    timingNote:imported.format==='lrc'?'原始 LRC 决定每句的文字、顺序和起点。念唱、重复句也要显示；听歌和分镜不能删句、移时或改词。空时间标签清屏，未标注的收词可在下个标签前提早结束。':'字幕采用源文件已标注的演唱起止，不从鼓点推测。无词区间保留画面，不提前显示下一句。'};
}

function hasVisual(value){
  if(typeof value!=='string')return false;
  const text=value.trim();
  return /[\p{L}\p{N}]/u.test(text)&&!/^(todo\b|tbd\b|待填|待补|待定|待写|占位|镜头\s*\d+\s*$|歌词画面\s*$)/iu.test(text);
}

// Check coverage and explicit cue bindings, not the artistic truth of a drawing.
export function songCheck(plan,board){
  const issues=[];
  if(!plan||!positive(plan.duration)||!Array.isArray(plan.captions))return {ok:false,issues:['请用 song_plan 从实际音轨和歌词生成计划。']};
  if(!board||!Array.isArray(board.shots)||!board.shots.length)return {ok:false,issues:['分镜表需要覆盖全片的非空 shots。']};
  if(!positive(board.duration)||Math.abs(plan.duration-board.duration)>epsilon)
    issues.push('duration：分镜时长须与音频计划的 '+plan.duration+' 秒一致，不能丢前奏、间奏或尾奏。');
  issues.push(...openingIssues(plan,board,hasVisual));
  issues.push(...castIssues(board));
  let cursor=0;
  board.shots.forEach((shot,i)=>{
    const at='shots['+i+']';
    if(!shot||!span(shot.start,shot.end)){issues.push(at+'：需要 0 ≤ start < end 的有效区间。');return;}
    if(Math.abs(shot.start-cursor)>epsilon)issues.push(at+'：镜头未在 '+cursor+' 秒衔接，有空档、重叠或次序不对。');
    if(shot.end>plan.duration+epsilon)issues.push(at+'：镜头超出音轨。');
    cursor=shot.end;
    if(!hasVisual(shot.visual))issues.push(at+'.visual：请写清这段能看到谁、什么动作或画面变化，不要留空或占位。');
    if(shot.transitionIn!==undefined){
      const tr=shot.transitionIn,prev=board.shots[i-1],key=at+'.transitionIn';
      if(!prev)issues.push(key+'：首镜没有来源画面，不能设置入场转场。');
      if(!tr||!['match-dissolve','light-bridge','motif-cover','color-wash'].includes(tr.type)||!positive(tr.duration)||!hasVisual(tr.match))
        issues.push(key+'：需要支持的 type、正数 duration，以及说明两镜怎样相连的 match。');
      else {
        if(tr.type==='light-bridge'&&(!Array.isArray(tr.origin)||tr.origin.length!==2||!tr.origin.every(x=>Number.isFinite(x)&&x>=0&&x<=1)))
          issues.push(key+'.origin：填写反光物在画面中的归一化坐标 [x,y]（0 到 1）。');
        if(tr.tint!==undefined&&(!['motif-cover','color-wash'].includes(tr.type)||typeof tr.tint!=='string'||!/^#[a-f0-9]{6}$/i.test(tr.tint)))
          issues.push(key+'.tint：遮挡或色洗可指定 #RRGGBB 颜色。');
        const limit=shot.start+tr.duration, firstInterior=(Math.floor(shot.start*12)+1)/12;
        if(tr.duration>shot.end-shot.start+epsilon||(prev&&tr.duration>prev.end-prev.start+epsilon))
          issues.push(key+'：转场时长不能超过前镜或后镜长度。');
        if(firstInterior>=limit-epsilon)issues.push(key+'：12fps 下没有可见的中间帧，请调整时长。');
        if(prev&&(Math.ceil(prev.end*12)-1)/12<prev.start-epsilon)issues.push(key+'：前镜没有可用于转场的实际末帧。');
      }
    }
    if(shot.contacts!==undefined&&(!Array.isArray(shot.contacts)||shot.contacts.some(t=>!Number.isFinite(t)||t<shot.start||t>=shot.end)))
      issues.push(at+'.contacts：接触帧须落在本镜头内。');
    if(!Array.isArray(shot.lyricIds)){issues.push(at+'.lyricIds：填写本镜对应的原词 ID，无唱词填 []。');return;}
    const bound=new Set(shot.lyricIds);
    if(bound.size!==shot.lyricIds.length)issues.push(at+'.lyricIds：有重复歌词 ID。');
    const needed=new Set(plan.captions.filter(c=>c.start < shot.end-epsilon && c.end > shot.start+epsilon).map(c=>c.id));
    for(const id of needed)if(!bound.has(id))issues.push(at+'：漏掉在本镜演唱的 '+id+'；为这句设计相应可见动作。');
    for(const id of bound)if(!needed.has(id))issues.push(at+'：'+String(id)+' 不是在本镜演唱的原词 ID，不能错配。');
  });
  if(Math.abs(plan.duration-cursor)>epsilon)issues.push('shots：镜头必须一直覆盖到 '+plan.duration+' 秒。');
  return {ok:issues.length===0,issues};
}
