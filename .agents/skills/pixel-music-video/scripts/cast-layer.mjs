// Only declared pocket boards opt into a built-in character layer. Old art
// pages can keep their existing renderer and any private storyboard fields.
const unit=n=>Number.isFinite(n)&&n>=0&&n<=1;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const wardrobeChoices={outfit:['robe','uniform','hoodie','coat'],hairStyle:['bun','crop','ponytail','bob']};
const hexColor=v=>typeof v==='string'&&/^#[\da-f]{6}$/i.test(v);
function wardrobeIssues(issues,where,entry){
  for(const [k,allowed] of Object.entries(wardrobeChoices))if(entry?.[k]!==undefined&&!allowed.includes(entry[k]))issues.push(where+'.'+k+'：请选择 '+allowed.join(' / ')+'。');
  if(entry?.accent!==undefined&&!hexColor(entry.accent))issues.push(where+'.accent：须为 #rrggbb 六位颜色。');
}
const choices={facing:['front','left','right','back'],pose:['idle','walk','wave','hold','play','sit','share'],mood:['calm','joy','shy','sad'],hair:['snow']};
export function castIssues(board){
  if(board.castStyle===undefined)return [];
  if(board.castStyle!=='pocket')return ['castStyle：使用内置小演员请填 pocket；已有自绘工程不需要该字段。'];
  const issues=[],cast=object(board.cast)?board.cast:{};
  if(!Object.keys(cast).length)issues.push('cast：请用角色 ID 建立角色表，如 {"a":{"look":"ink"}}。');
  for(const [id,entry] of Object.entries(cast)){
    wardrobeIssues(issues,'cast['+id+']',entry);
    if(!id.trim()||!['ink','plum'].includes(entry?.look))issues.push('cast['+id+'].look：每位具名演员须选择 ink 或 plum。');
  }
  let seen=false;
  board.shots.forEach((shot,i)=>{
    const key='shots['+i+'].actors';
    if(!Array.isArray(shot?.actors)){issues.push(key+'：填写本镜的演员，空镜请填 []。');return;}
    for(const [j,a] of shot.actors.entries()){
      const where=key+'['+j+']';
      if(!object(a)||typeof a.id!=='string'||!Object.hasOwn(cast,a.id)){issues.push(where+'.id：必须引用 cast 中已声明的演员。');continue;}
      seen=true;wardrobeIssues(issues,where,a);
      if(!unit(a.x)||!unit(a.y)||!unit(a.height)||a.height<=0)issues.push(where+'：x、y 是脚底相对画布的位置（0–1），height 是相对画高（大于 0 且不超过 1）。');
      for(const k of ['toX','toY'])if(a[k]!==undefined&&!unit(a[k]))issues.push(where+'.'+k+'：镜尾脚底目标须在 0–1 范围内。');
      for(const [k,allowed] of Object.entries(choices))if(a[k]!==undefined&&!allowed.includes(a[k]))issues.push(where+'.'+k+'：请选择 '+allowed.join(' / ')+'。');
    }
  });
  if(!seen)issues.push('cast：已选 pocket，但全片没有已声明的人物出镜。');
  return issues;
}

// Embedded directly into composed HTML. x/y and optional movement targets
// are screen-relative foot positions, unaffected by a background's camera.
export function pocketActorOptions(cast,a,shot,t,w,h){
  const identity=cast.get(a.id);
  const u=Math.max(0,Math.min(1,(t-shot.start)/(shot.end-shot.start)));
  const x=a.x+((a.toX??a.x)-a.x)*u, y=a.y+((a.toY??a.y)-a.y)*u;
  return {look:identity.look,x:Math.round(w*x),y:Math.round(h*y),height:h*a.height,
    pose:a.pose??'idle',facing:a.facing??'front',mood:a.mood??'calm',hair:a.hair,
    outfit:a.outfit??identity.outfit,hairStyle:a.hairStyle??identity.hairStyle,accent:a.accent??identity.accent,t};
}
export function paintPocketCast(g,kit,cast,shot,t){
  const {width:w,height:h}=g.canvas;
  for(const a of shot.actors)kit.draw(g,pocketActorOptions(cast,a,shot,t,w,h));
}
