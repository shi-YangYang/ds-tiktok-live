// Stage coordinates are fractions of the same illustrated 480×270 world;
// a panel is a crop, never a squeezed or independently scaled actor layer.
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const unit=v=>Number.isFinite(v)&&v>=0&&v<=1;
const size=v=>Number.isFinite(v)&&v>=1&&v<=960;
const sets=['room','platform','classroom','pavilion'];
const palettes=['day','night','memory','snow','dusk'];
const props=['umbrella','ticket','letter','bus'];
const packRef=(id,table)=>typeof id==='string'&&id.startsWith('pack:')&&id.length>5&&obj(table)&&Object.hasOwn(table,id.slice(5));
const point=p=>Array.isArray(p)&&p.length===3&&unit(p[0])&&unit(p[1])&&Number.isFinite(p[2])&&p[2]>=1&&p[2]<=4;
const hex=s=>typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s);
// Shared with the embedded runtime; take the same integer crop origins when
// checking titles on a split screen, portrait export or camera push.
export function storyCrop(camera,ease,index,count,w,h){
  const W=480,H=270,lerp=(a,b)=>a+(b-a)*ease,clamp=(n,hi)=>Math.max(0,Math.min(hi,n));
  const left=Math.round(index*w/count),dw=Math.round((index+1)*w/count)-left;
  const a=camera?.from??[.5,.5,1],b=camera?.to??a;
  const scale=Math.max(dw/W,h/H)*lerp(a[2],b[2]),sw=dw/scale,sh=h/scale;
  const sx=Math.round(clamp(W*lerp(a[0],b[0])-sw/2,W-sw)),sy=Math.round(clamp(H*lerp(a[1],b[1])-sh/2,H-sh));
  return {left,dw,sx,sy,sw:Math.min(W-sx,sw),sh:Math.min(H-sy,sh)};
}
function titleFits(a,camera,shot,beats,index,count,w,h){
  // Check the ink region including a little breathing room, not the corners
  // of long boards (their outer ends may intentionally extend off screen).
  const width=Math.round(a.width),x=Math.round(a.x*480),y=Math.round(a.y*270)-(a.kind==='letter'?Math.round(width*.14):0);
  const halfW=width*.36+2,halfH=Math.max(7,Math.round(width*.36)*.49)*.6+2;
  function visible(t){
    const k=Math.max(0,Math.min(1,(t-shot.start)/(shot.end-shot.start)));
    const c=storyCrop(camera,k*k*(3-2*k),index,count,w,h);
    return c.dw>0&&x-halfW>=c.sx&&x+halfW<=c.sx+c.sw&&y-halfH>=c.sy&&y+halfH<=c.sy+c.sh;
  }
  for(const b of beats){
    const t0=Math.max(shot.start,b.start),t1=Math.min(shot.end,b.end);
    if(!visible(t0)||!visible(t1))return false;
    for(let i=Math.ceil(t0*12);i<t1*12;i++)if(!visible(i/12))return false;
  }
  return true;
}
export function storyIssues(board,plan,dim){
  const issues=[];
  const w=dim?.pw??board.artGrid?.width??board.width??720,h=dim?.ph??board.artGrid?.height??board.height??1280;
  if(board.castStyle!=='pocket')issues.push('story_compose 需要 castStyle:"pocket" 和演员表；无人自绘片请用 song_compose。');
  for(const [i,shot] of board.shots.entries()){
    const stage=shot.stage,key='shots['+i+'].stage';
    if(!obj(stage)){issues.push(key+'：需要 set 或两个 panels。');continue;}
    const split=stage.panels!==undefined;
    if(split&&(!Array.isArray(stage.panels)||stage.panels.length!==2)){issues.push(key+'.panels：左右分屏须各提供一幅布景。');continue;}
    const seen=new Set(), ids=new Set(shot.actors.map(a=>a.id));
    if(shot.actors.length!==ids.size)issues.push(key+'：同一镜头的演员 ID 不可重复。');
    const titleBeats=(board.opening?.beats??[]).filter(b=>['prop','compact'].includes(b.phase)&&shot.start<b.end&&b.start<shot.end);
    let titled=false;
    for(const [n,s] of (split?stage.panels:[stage]).entries()){
      const path=split?key+'.panels['+n+']':key;
      const customSet=packRef(s?.set,board.scenePacks);
      if(!obj(s)||(!sets.includes(s.set)&&!customSet)){issues.push(path+'.set：请选择 '+sets.join(' / ')+'，或填已声明场景 pack:名称。');continue;}
      if(customSet&&s.palette!==undefined)issues.push(path+'.palette：自有 PNG 保留原有配色；需要变体时请声明另一组图片。');
      else if(s.palette!==undefined&&!palettes.includes(s.palette))issues.push(path+'.palette：请选择 '+palettes.join(' / ')+'。');
      const cameraOK=s.camera===undefined||(obj(s.camera)&&point(s.camera.from)&&(s.camera.to===undefined||point(s.camera.to)));
      if(!cameraOK)issues.push(path+'.camera：from 和可选的 to 为 [中心x,中心y,倍率1–4]。');
      let allowed=ids;
      if(split){
        if(!Array.isArray(s.ids)){issues.push(path+'.ids：须列出本分屏中的镜头演员，空景填 []。');continue;}
        for(const id of s.ids){
          if(!ids.has(id)||seen.has(id))issues.push(path+'.ids：演员 '+id+' 未出镜或分配了两次。');
          seen.add(id);
        }
        allowed=new Set(s.ids);
      }
      if(s.title!==undefined){
        const a=s.title;
        if(!obj(a)||(!['ticket','letter','plaque'].includes(a.kind)&&!packRef(a.kind,board.propPacks))||!unit(a.x)||!unit(a.y)||!size(a.width)||a.width<24||a.actor!==undefined)issues.push(path+'.title：给出 ticket / letter / plaque 或已声明的 pack:道具、固定中心 x/y、宽度 24–960 世界像素。');
        else {
          titled=true;
          if(a.color!==undefined&&!hex(a.color))issues.push(path+'.title.color：题字颜色须为 #RRGGBB。');
          if(cameraOK&&!titleFits(a,s.camera,shot,titleBeats,n,split?2:1,w,h))
            issues.push(path+'.title：片名在题名时段被本画格的相机裁切；请调整道具中心、宽度或镜头，再渲染。');
        }
      }
      if(s.props!==undefined&&!Array.isArray(s.props)){issues.push(path+'.props：须为道具数组。');continue;}
      for(const [j,p] of (s.props??[]).entries()){
        const at=path+'.props['+j+']';
        if(!obj(p)||(!props.includes(p.kind)&&!packRef(p.kind,board.propPacks))||!size(p.size)){issues.push(at+'：需要 kind ('+props.join('/')+' 或 pack:道具) 及像素宽 size。');continue;}
        if(p.layer!==undefined&&!['back','front'].includes(p.layer))issues.push(at+'.layer：请选择 back 或 front。');
        if(p.actor!==undefined){
          if(!allowed.has(p.actor)||p.kind==='bus'||['x','y','toX','toY'].some(k=>p[k]!==undefined))
            issues.push(at+'：手持物只引用本画格的一位演员；不要再填独立坐标。');
        }else if(!unit(p.x)||!unit(p.y)||['toX','toY'].some(k=>p[k]!==undefined&&!unit(p[k])))
          issues.push(at+'：固定或移动道具须填归一化 x、y、可选 toX、toY。');
      }
    }
    if(split&&[...ids].some(id=>!seen.has(id)))issues.push(key+'.panels：每个出镜演员须分配到且仅分配到一侧。');
    if(!titled&&titleBeats.length)issues.push(key+'.title：此镜覆盖前奏题名，请指定承载片名的道具。');
  }
  if(board.singers!==undefined&&(!obj(board.singers)||Object.values(board.singers).some(v=>!obj(v)||typeof v.label!=='string'||!v.label.trim()||[...v.label].length>8||!/^#[0-9a-f]{6}$/i.test(v.color))))issues.push('singers：每个声部须有简短 label 与 #RRGGBB color。');
  const cues=new Set(plan.captions.map(c=>c.id));
  if(board.cueSingers!==undefined&&(!obj(board.cueSingers)||Object.entries(board.cueSingers).some(([id,s])=>!cues.has(id)||typeof s!=='string'||!Object.hasOwn(board.singers??{},s))))issues.push('cueSingers：只引用本选段的原始歌词 ID 和已声明声部。');
  return issues;
}

// Embedded, with the kit and the art, inside each standalone composition.
export function makeStoryboard(sets,kit,cast,drawActors,options){
  const W=480,H=270,world=document.createElement('canvas');
  world.width=W;world.height=H;const g=world.getContext('2d');
  const mix=(a,b,k)=>a+(b-a)*k,clamp=(n,hi)=>Math.max(0,Math.min(hi,n));
  function prop(p,actors,shot,t,k){
    let x,y;
    if(p.actor!==undefined){
      const a=actors.find(a=>a.id===p.actor);
      ({x,y}=kit.handPoint(options(cast,a,shot,t,W,H)));
    }else{x=mix(p.x,p.toX??p.x,k)*W;y=mix(p.y,p.toY??p.y,k)*H;}
    sets.prop(g,{kind:p.kind,size:p.size,x:Math.round(x),y:Math.round(y),time:t});
  }
  function title(a,intro){
    const x=Math.round(a.x*W), y=Math.round(a.y*H), width=Math.round(a.width), h=Math.max(6,Math.round(width*.36));
    if(a.kind==='plaque'){
      g.fillStyle='#452f33';g.fillRect(x-width/2-2,y-h/2-2,width+4,h+4);
      g.fillStyle='#966e41';g.fillRect(x-width/2,y-h/2,width,h);
      g.fillStyle='#4f4245';g.fillRect(x-width/2+2,y-h/2+2,width-4,h-4);
      for(const side of [-1,1]){g.fillStyle='#d4af70';g.fillRect(Math.round(x+side*(width/2-5)),y-1,2,2);}
    }else sets.prop(g,{kind:a.kind,x,y,size:width,time:0,anchor:'center'});
    if(!intro||!['prop','compact'].includes(intro.phase))return;
    const labelY=y-(a.kind==='letter'?Math.round(width*.14):0);
    if(a.kind==='letter'||a.kind==='ticket'){
      const pad=Math.round(width*.32),lh=Math.max(9,Math.ceil(h*.58));
      g.fillStyle=a.kind==='letter'?'#f1dfb9':'#f4ddb0';g.fillRect(x-pad,labelY-Math.ceil(lh/2),pad*2,lh);
    }
    intro.drawTitle(x,labelY,{size:Math.max(7,Math.min(h*.49,width/Math.max(2,intro.metadata.title.length))),color:a.color??(a.kind==='plaque'?'#ffe3a6':'#3f343c'),baseline:'middle',maxWidth:width*(a.kind==='ticket'||a.kind==='letter'?.60:.72)},g);
  }
  return function paint(gout,t,shot,intro){
    const stage=shot.stage,split=!!stage.panels,panels=split?stage.panels:[stage];
    const progress=clamp((t-shot.start)/(shot.end-shot.start),1),ease=progress*progress*(3-2*progress);
    const w=gout.canvas.width,h=gout.canvas.height;
    for(const [i,s] of panels.entries()){
      const actors=split?shot.actors.filter(a=>s.ids.includes(a.id)):shot.actors;
      const opt={set:s.set,palette:s.palette,time:t,shot};
      g.clearRect(0,0,W,H);g.imageSmoothingEnabled=false;sets.draw(g,{...opt,layer:'back'});
      for(const p of s.props??[])if(p.layer==='back')prop(p,actors,shot,t,ease);
      drawActors(g,kit,cast,{...shot,actors},t);
      for(const p of s.props??[])if(p.layer!=='back')prop(p,actors,shot,t,ease);
      sets.draw(g,{...opt,layer:'front'});
      if(s.title)title(s.title,intro);
      const c=storyCrop(s.camera,ease,i,panels.length,w,h);
      gout.drawImage(world,c.sx,c.sy,c.sw,c.sh,c.left,0,c.dw,h);
    }
    if(split){gout.fillStyle='#303345';gout.fillRect(Math.floor(w/2)-1,0,2,h);}
  };
}
