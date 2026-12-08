import {makeAvatar,HAND} from './avatar.js';
const W=540,H=960,cn='"PingFang SC","Microsoft YaHei",sans-serif',mono='"SF Mono",Menlo,monospace';
function rounded(c,x,y,w,h,r,fill,stroke,l=1){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=l;c.stroke();}}
function shape(c,d,fill,stroke,l=1){const p=new Path2D(d);if(fill){c.fillStyle=fill;c.fill(p);}if(stroke){c.strokeStyle=stroke;c.lineWidth=l;c.stroke(p);}}
function line(c,x,y,ex,ey,col,w=1){c.beginPath();c.moveTo(x,y);c.lineTo(ex,ey);c.strokeStyle=col;c.lineWidth=w;c.stroke();}
function dot(c,x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();}
function txt(c,s,x,y,size,color,weight=600,font=cn,align='left'){c.font=weight+' '+size+'px '+font;c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=color;c.fillText(s,x,y);}
function grad(c,x,y,ex,ey,stops){const g=c.createLinearGradient(x,y,ex,ey);for(const [v,col]of stops)g.addColorStop(v,col);return g;}
const noLineStart=/^[，。！？、：；）》〉」』】〕］”’…％,.!?:;)\]]/u;
const noLineEnd=/^[（《〈「『【〔［“‘(\[]/u;
const textUnits=new Intl.Segmenter('zh',{granularity:'grapheme'});
function fit(c,str,max,n=1){
  const units=Array.from(textUnits.segment(String(str||'')),s=>s.segment),lines=[];
  for(let start=0;start<units.length;){
    let end=start+1;
    while(end<units.length&&c.measureText(units.slice(start,end+1).join('')).width<=max)end++;
    if(end<units.length){
      // Keep closing marks with the preceding word and opening marks with
      // the following word. Only the break moves; caption offsets stay exact.
      let split=end;
      while(split>start+1&&(noLineStart.test(units[split])||noLineEnd.test(units[split-1])))split--;
      if(!noLineStart.test(units[split])&&!noLineEnd.test(units[split-1]))end=split;
      if(lines.length===n-1){
        while(end>start&&c.measureText(units.slice(start,end).join('')+'…').width>max)end--;
        lines.push(units.slice(start,end).join('')+'…');break;
      }
    }
    lines.push(units.slice(start,end).join(''));start=end;
  }
  return lines;
}
// The desk front doubles as an uncluttered backdrop for the platform chat.
function desk(c,width,bottom){
  c.fillStyle=grad(c,0,635,0,678,[[0,'#cdbda6'],[.12,'#fff0d9'],[.73,'#eddbc0'],[1,'#bc9977']]);c.fillRect(0,635,width,43);
  line(c,0,638,width,638,'#fff6e6',1.8);
  for(const [y,end] of [[650,85],[660,135],[664,62],[668,420]]){
    c.beginPath();c.moveTo(-12,y);c.bezierCurveTo(end*.36,y-2,end*.66,y+1,end,y);
    c.strokeStyle='rgba(125,94,67,.14)';c.lineWidth=.8;c.stroke();
  }
  c.fillStyle=grad(c,0,677,35,bottom,[[0,'#ab8864'],[.42,'#947457'],[1,'#70594b']]);c.fillRect(0,677,width,bottom-677);
  line(c,0,677,width,677,'#806143',2);line(c,0,680,width,680,'#c5a37c',1);
}
function monitor(c){
  c.save();c.translate(12,461);c.transform(.98,.045,0,1,0,0);
  shape(c,'M88 123 L109 125 L112 170 Q110 173 105 173 H88Z','#404657','#24273a',2);
  shape(c,'M62 171 L124 171 L140 176 Q142 180 134 181 L51 181 Q45 180 47 177Z','#5e6472','#282a3c',1.8);
  rounded(c,0,0,199,142,5,grad(c,0,0,180,142,[[0,'#586078'],[.42,'#303547'],[1,'#252637']]),'#1c2031',2.8);
  rounded(c,6,6,187,124,2,'#161d34');rounded(c,7,7,185,12,1,'#29334a');
  [0,1,2].forEach((v)=>dot(c,14+v*6,13,1.6,['#ed9f97','#eacd8f','#9dd6ba'][v]));
  txt(c,'workbench.ts',37,15,5.4,'#b0c2df',600,mono);
  rounded(c,77,135,44,1,1,'#727a88');dot(c,184,135.5,1.3,'#85dcc6');c.restore();
}
// Offsets in the previous cursor referred to real source files, not this editor.
const cursorKey='whale-desk:tidepool-cursor:v1';
const cellWidth=s=>/[^\u0000-\u00ff]/u.test(s)?2:1;
export function sourceBook(docs){
  return docs.map(({name,text})=>{
    const rows=[];
    const lines=text.replace(/\r\n?/g,'\n').split('\n');
    if(lines.at(-1)==='')lines.pop();
    for(const [lineIndex,line] of lines.entries()){
      const glyphs=Array.from(line.replace(/\t/g,'  '));let start=0,part=0;
      do{
        let end=start,width=0,word=-1;
        while(end<glyphs.length&&width+cellWidth(glyphs[end])<=33){
          const ch=glyphs[end];width+=cellWidth(ch);end++;
          if(/^[ ,;=({]$/.test(ch)&&width>=10)word=end;
        }
        if(end<glyphs.length&&word>start)end=word;
        rows.push({line:lineIndex+1,part:part++,text:glyphs.slice(start,end).join(''),end:end===glyphs.length});start=end;
      }while(start<glyphs.length);
    }
    return {name,rows};
  }).filter(f=>f.rows.length);
}
// One editor seen from a moving nine-line window. Each pass revisits the same
// aquarium helpers, like adjusting a scene, without rewinding the viewport.
const passages=[
`reef.tide = time => {
  const phase = time / 48;
  return Math.sin(phase) * 12;
};`,
`reef.palette = {
  deep: '#223b68',
  glass: '#89cedb',
  foam: '#ebf5ed'
};`,
`reef.lift = bubble => {
  bubble.y -= bubble.speed;
  if (bubble.y < -8) {
    bubble.y = 168;
    bubble.x += 3;
  }
};`,
`reef.shoal = fish => {
  for (const fin of fish) {
    fin.x += fin.speed;
    if (fin.x > 324) fin.x = -4;
  }
};`,
`reef.kelp = (g, bend) => {
  g.beginPath();
  g.moveTo(42, 160);
  g.quadraticCurveTo(
    50 + bend, 124, 44, 90
  );
  g.stroke();
};`,
`reef.ripple = (g, x, y, r) => {
  g.beginPath();
  g.ellipse(x, y, r, r / 4,
    0, 0, Math.PI * 2);
  g.stroke();
};`,
`reef.glow = depth => {
  const dim = depth / 160;
  return Math.max(0.15, 1 - dim);
};`,
`reef.lantern = (g, pos) => {
  const { x, y } = pos;
  g.fillStyle = reef.palette.foam;
  g.beginPath();
  g.arc(x, y, 3, 0, Math.PI * 2);
  g.fill();
};`
];
const arrangements=[
  [0,1,2,3,4,5,6,7], [1,0,3,2,5,4,7,6],
  [0,2,1,4,3,6,5,7], [2,0,3,1,5,4,7,6]
];
const linesPerPass=passages.reduce((n,code)=>n+code.split('\n').length+1,0);
function editorPass(pass){
  const order=arrangements[(pass-1)%arrangements.length];
  const blocks=order.map(i=>passages[i]);
  const text=(pass===1?'const reef = {};\n\n':'')+blocks.join('\n\n')+'\n\n';
  const doc=sourceBook([{name:'tidepool.js',text}])[0];
  const offset=pass===1?0:2+(pass-1)*linesPerPass;
  for(const row of doc.rows)row.line+=offset;
  return doc;
}
export function reefSheet(pass){
  const doc=editorPass(pass),tail=pass>1?editorPass(pass-1).rows.slice(-9):[];
  return {...doc,rows:tail.concat(doc.rows),start:tail.length};
}
function storedCursor(){
  try{return JSON.parse(localStorage.getItem(cursorKey))||{};}catch{return {};}
}
const editorCursor=d=>({sheet:d.sheet,name:d.files[d.file].name,row:d.row,col:d.col,eof:d.eof});
function storeCursor(d){
  if(!d.files.length)return;
  try{
    const current=editorCursor(d),old=storedCursor();
    const oldSheet=Number(old.sheet)||0;
    const file=d.files.findIndex(f=>f.name===old.name);
    if(oldSheet>d.sheet||(oldSheet===d.sheet&&(file>d.file||(file===d.file&&(old.row>d.row||(old.row===d.row&&(old.col>d.col||old.eof)))))))return;
    localStorage.setItem(cursorKey,JSON.stringify(current));
  }catch{}
}
const layout=['1234567890-=','QWERTYUIOP[]','ASDFGHJKL;\'↵','ZXCVBNM,./'],rowShift=[0,1.7,3.4,6];
const KEYX=272,KEYY=635,KEYSCALE=.80,KW=13.6,KH=6.2,dir=[1,-1];
const homes=[314,385],neutralRoll=[-.29,-.21];
const shifted=Object.fromEntries(Array.from('!@#$%^&*()_+{}:"<>?~|').map((v,i)=>[v,Array.from('1234567890-=[];\',./1]')[i]]));
function keyFor(glyph,lastHand){
  if(glyph===' '||glyph==='\t')return {row:4,col:0,hand:1-lastHand,finger:4};
  const symbol=glyph==='\n'?'↵':(shifted[glyph]||glyph).toUpperCase();
  for(let row=0;row<layout.length;row++){
    const col=layout[row].indexOf(symbol);
    if(col!==-1){
      const herLeft=col<5;
      return {row,col,hand:herLeft?1:0,finger:herLeft?Math.min(3,col):Math.max(0,3-Math.max(0,col-6))};
    }
  }
  return {row:2,col:3,hand:1,finger:3}; // Input-method composition.
}
// The keyboard faces the seated typist, not the camera: the space bar is at
// her thumbs, away from the viewer. Both drawing and contact use THIS cap.
function cap(k,press=0){
  const space=k.row===4,w=space?66:11.5,h=space?4.0:4.9;
  const x=space?53:3+k.col*KW+rowShift[k.row],y=space?25.6:1+k.row*KH;
  return {x:183-x-w,y:31-y-h+press*(space?1.5:2.15),w,h};
}
function keyPoint(k,press=0){
  const a=cap(k,press);
  const x=a.x+a.w*(k.row===4?(k.hand ? .80 : .20):.5),y=a.y+a.h*.53;
  return {x:KEYX+x*KEYSCALE-y*.24,y:KEYY+x*.016+y*.83};
}
function toHand(h,i,p){
  const x=(p.x-h.x)*dir[i],y=p.y-h.y,cs=Math.cos(h.roll),sn=Math.sin(h.roll);
  return [x*cs+y*sn,-x*sn+y*cs];
}
const smooth=(old,n,pace,dt)=>old+(n-old)*(1-Math.exp(-pace*dt));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ease=v=>(v=clamp(v,0,1),v*v*(3-2*v));
// One continuous elbow stroke, including a reply that arrives mid-gesture.
// The shared motion outlives the editor mode; the thought cloud does not.
function chinLift(m,thinking,dt){
  const target=Number(thinking),rate=thinking?12:15,z=(m.chin||0)-target;
  const k=(m.chinSpeed||0)+rate*z,decay=Math.exp(-rate*dt);
  m.chin=target+(z+k*dt)*decay;m.chinSpeed=(k-rate*(z+k*dt))*decay;
  if(Math.abs(m.chin-target)<.0006&&Math.abs(m.chinSpeed)<.01){m.chin=target;m.chinSpeed=0;}
  return m.chin;
}
function strikePad(n){
  const p=HAND[n].pad;
  return n===4?[p[0]+1.60,p[1]-.95]:p;
}
export function deskClock(files=[],saved={},onSave=()=>{},nextSheet=null,motion={}){
  const initHand=(x,i)=>({x,y:633,restX:x,restY:633,planX:x,planY:633,
    vx:0,vy:0,roll:neutralRoll[i],planRoll:neutralRoll[i],
    fingers:HAND.map(({pad:[x,y]})=>({x,y:y-1.6,curl:.23,press:0}))});
  const d={files,file:0,sheet:0,row:0,col:0,eof:false,mode:'type',beat:'work',count:0,elapsed:0,span:.2,scroll:0,press:0,next:0,breaking:false,gameTime:0,gameOpen:false,
    keys:[{hand:0,finger:3,row:2,col:6},{hand:1,finger:3,row:2,col:3}],hands:motion.hands??=homes.map(initHand)};
  function openSheet(n){d.files=[nextSheet(n)];d.sheet=n;d.file=d.col=0;d.row=d.files[0].start||0;d.eof=false;d.scroll=1;}
  if(nextSheet&&Number.isSafeInteger(saved.sheet)&&saved.sheet>0)openSheet(saved.sheet);
  const f=d.files.findIndex(v=>v.name===saved.name);
  if(f>=0){
    const rows=d.files[f].rows;d.file=f;d.row=clamp(Math.trunc(saved.row)||0,0,rows.length-1);
    const length=Array.from(rows[d.row].text).length;d.col=clamp(Math.trunc(saved.col)||0,0,length);
    d.eof=!!saved.eof&&f===d.files.length-1&&d.row===rows.length-1&&d.col===length;
    if(d.eof&&nextSheet){openSheet(d.sheet+1);onSave(d);}
  }else if(!d.sheet&&d.files.length)d.row=Math.min(6,d.files[0].rows.length-1);
  let committed=false,ready=false,key=null,pressType='',strikeTime=.16,approach=0,lastHand=1,lastSave=0;
  let act='work',age=0,stint=2.45,stints=0;
  function rest(){for(const h of d.hands){h.restX=h.x;h.restY=h.y;}}
  const current=()=>d.files[d.file].rows[d.row];
  function pick(){
    if(!d.files.length||d.eof)return;
    // A visual wrap isn't a keystroke. Advance to continuation before choosing the next key.
    const row=current();if(d.col>=Array.from(row.text).length&&!row.end){d.row++;d.col=0;d.scroll=1;}
    pressType=Array.from(current().text)[d.col]??'\n';key=keyFor(pressType,lastHand);d.next=key.hand;lastHand=key.hand;d.keys[key.hand]=key;
    aimStroke();
  }
  function aimStroke(){
    const i=key.hand,h=d.hands[i],p=keyPoint(key,.85),[bx,by]=strikePad(key.finger);
    const roll=neutralRoll[i]+clamp((p.x-homes[i])*dir[i]*.0014,-.055,.055);
    const co=Math.cos(roll),sn=Math.sin(roll);
    const x=p.x-dir[i]*(co*bx-sn*by),y=p.y-(sn*bx+co*by);
    // Let the pads cover small distances. Only the remainder moves the wrist;
    // the other hand stays on its keys instead of mirroring the active hand.
    h.planX=x+clamp(h.x-x,-.68,.68);h.planY=y+clamp(h.y-y,-.48,.48);h.planRoll=roll;
    d.elapsed=0;committed=false;ready=false;strikeTime=.172+((d.count*17+pressType.codePointAt(0))%8)*.009;
    approach=clamp((Math.hypot(h.planX-h.x,h.planY-h.y)-4)/154,0,.26);
    d.breaking=pressType==='\n'||/[,;{}]/.test(pressType);
    d.span=approach+strikeTime+(pressType==='\n'?.15:d.breaking?.07:.012);
  }
  function commit(){
    if(pressType==='\n'){
      if(d.row+1<d.files[d.file].rows.length)d.row++;
      else if(d.file+1<d.files.length){d.file++;d.row=0;}
      else if(nextSheet){openSheet(d.sheet+1);d.count++;onSave(d);return;}
      else{d.eof=true;onSave(d);return;}
      d.col=0;d.scroll=1;
    }else d.col++;
    d.count++;
  }
  pick();
  return (now,scene,cueMode)=>{
    const dt=motion.time===undefined?0:clamp(now-motion.time,0,.09);
    const handoff=!!motion.owner&&motion.owner!==d;
    motion.owner=d;motion.time=now;
    const shift=scene.shift, closing=Number.isFinite(shift?.remainingSeconds)&&shift.remainingSeconds<=3;
    d.gameOpen=shift?.mode==='break';
    // Sub-acts follow the shared shift. Reading or speaking suspends them;
    // after a reply we continue the same shift without minting a new break.
    const routine=d.gameOpen?(closing?(shift.breakCount%2?'think':'doze'):'break')
      :d.eof||!key?'review':closing?'scan':'type';
    const mode=cueMode||(scene.speaking?'reply':scene.working?'thinking':shift?.paused?'read':routine);
    d.actAge=mode===d.mode?(d.actAge||0)+dt:0;
    const thinking=mode==='thinking';
    d.chin=chinLift(motion,thinking,dt);
    const ageInThought=d.actAge;
    d.thought=thinking?{age:ageInThought,search:.5-.5*Math.cos(Math.max(0,ageInThought-.9)*2*Math.PI/4.8)}:null;
    if(mode==='break')d.gameTime+=dt;
    if(handoff||mode!==d.mode){
      if(!handoff&&d.mode==='type')onSave(d);rest();d.mode=mode;d.press=0;
      // A parked editor may have stale aim points. Start from the physical
      // wrists we just received, not its last keys or a fresh neutral pose.
      if(handoff)for(const h of d.hands){h.planX=h.x;h.planY=h.y;h.planRoll=h.roll;}
      act='work';age=0;stint=4.8;
      if(mode==='type'&&key){if(committed)pick();else aimStroke();}
    }
    if(mode==='type'){
      age+=dt;
      // Finish the stroke before she looks up. Her hands and her gaze act on
      // the same beat, so neither the code nor a depressed key hangs mid-air.
      if(act==='work'&&age>=stint&&committed&&d.elapsed>=approach+strikeTime*.96){act='peek';age=0;rest();}
      else if(act==='peek'&&age>=1.44){act='sigh';age=0;}
      else if(act==='sigh'&&age>=.72){act='work';age=0;stint=[8.1,10.6,6.9,9.2][stints++%4];}
    }
    d.beat=mode==='type'?act:mode;
    const typing=d.beat==='work';let stroke=0;
    if(typing){
      d.elapsed+=dt;
      if(d.elapsed>=d.span&&ready)pick();
      if(!ready&&d.elapsed>=approach){
        const h=d.hands[key.hand],pad=strikePad(key.finger);
        const [x,y]=toHand(h,key.hand,keyPoint(key,.85));
        // Never light a key because a timer expired while a wrist was still
        // travelling. Keep the fingertip inside its own lane before descent.
        if(Math.abs(x-pad[0])<=2.35&&Math.abs(y-pad[1])<=2.0)ready=true;
        else d.elapsed=approach;
      }
      if(ready)stroke=clamp((d.elapsed-approach)/strikeTime,0,1);
      d.press=ease((stroke-.50)/.15)*(1-ease((stroke-.76)/.13));
      if(!committed&&stroke>=.62){committed=true;commit();motion.strikes=(motion.strikes??0)+1;if(now-lastSave>2){onSave(d);lastSave=now;}}
    }else d.press=0;
    d.scroll=Math.max(0,d.scroll-dt*7);
    for(let i=0;i<2;i++){
      const h=d.hands[i],k=d.keys[i],active=typing&&i===d.next,j=k.finger;
      const wantX=typing?h.planX:h.restX*.92+homes[i]*.08;
      const wantY=typing?h.planY+(active?.75*d.press:0):h.restY*.75+(.25*(633+i))-(d.beat==='peek'&&i===0?1.15:0);
      const steps=Math.max(1,Math.ceil(dt*120)),delta=dt/steps,omega=typing?26:14;
      for(let n=0;n<steps;n++){
        h.vx+=clamp(omega*omega*(wantX-h.x)-2*omega*h.vx,-1480,1480)*delta;
        h.vy+=clamp(omega*omega*(wantY-h.y)-2*omega*h.vy,-1090,1090)*delta;
        const scale=Math.min(1,(typing?135:84)/(Math.hypot(h.vx,h.vy)||1));
        h.vx*=scale;h.vy*=scale;h.x+=h.vx*delta;h.y+=h.vy*delta;
      }
      h.roll=smooth(h.roll,typing?h.planRoll:neutralRoll[i]+.035,15,dt);
      const surface=keyPoint(k,active?d.press:0);
      // Press and release follow the descending and returning cap all the
      // way. Only the space above it belongs to the free finger animation.
      const air=(1-ease((stroke-.30)/.20))*3.6+ease((stroke-.89)/.11)*3.2;
      const [targetX,targetY]=toHand(h,i,{x:surface.x,y:surface.y-air});
      const aim=ease((stroke-.02)/.40)*(1-ease((stroke-.89)/.11));
      for(let n=0;n<HAND.length;n++){
        const f=h.fingers[n],[bx,by]=HAND[n].pad,hit=active&&j===n,near=active&&Math.abs(n-j)===1;
        const relax=typing?0:.48*Math.sin(now*1.45+i+n*.21);
        const baseY=by-(n===4?.65:1.12)+(near?1.10*d.press:0)+relax;
        if(hit&&ready&&stroke>0&&stroke<1){
          const lift=2.9*Math.sin(Math.PI*clamp(stroke/.44,0,1));
          f.x=bx+(targetX-bx)*aim;f.y=(baseY-lift)*(1-aim)+targetY*aim;
        }else{
          f.x=smooth(f.x,bx,27,dt);f.y=smooth(f.y,baseY,26,dt);
        }
        f.press=hit?d.press:0;f.curl=smooth(f.curl,hit?.7*(1-d.press):near?.40:.23,25,dt);
      }
    }
    d.strikes=motion.strikes??0;
    return d;
  };
}
function giftProgress(scene){
  const g=scene.giftAct;
  if(!scene.speaking||!g||!['heart','flower','patrol'].includes(g.action))return -1;
  const p=(Date.now()-g.startedAt)/(g.endsAt-g.startedAt);
  return g.endsAt>g.startedAt&&p>=0&&p<1?p:-1;
}
const giftMode={alert:'think',cover:'type',peek:'scan'};
const giftLabel={heart:'爱心收到',flower:'闭眼闻花',alert:'老板巡岗',cover:'假装工作',peek:'再瞄一眼',resume:'掩护成功'};
const patrolLabels={warning:'脚步声靠近',cover:'快速装忙',inspection:'老板检查',result:'巡岗结束'};
function storyMode(scene){
  const story=scene.story;
  if(!story||story.paused||scene.speaking||scene.working||scene.giftAct)return undefined;
  const patrol=story.patrol;
  if(patrol?.phase==='warning')return 'think';
  if(patrol?.phase==='cover')return 'type';
  if(patrol?.phase==='inspection')return 'scan';
  if(patrol?.phase==='result')return patrol.outcome==='caught'?'think':'reply';
  if(story.task?.phase==='celebrate')return 'reply';
  return undefined;
}

function openDesk(){
  const saved=storedCursor();
  const start=Number.isSafeInteger(saved.sheet)&&saved.sheet>0?saved:{sheet:1,name:'tidepool.js',row:7,col:0};
  const motion={},clock=deskClock([],start,storeCursor,reefSheet,motion);
  let last=null,decoy=null;addEventListener('pagehide',()=>{if(last)storeCursor(last);},{once:true});
  return (now,scene)=>{
    const p=giftProgress(scene),g=scene.giftAct,action=p>=0?g.action:'';
    const beat=action==='patrol'?(p<.17?'alert':p<.72?'cover':p<.88?'peek':'resume'):action;
    let rig;
    if(beat==='cover'||beat==='peek'){
      // The decoy types into a disposable copy. Neither the real editor
      // cursor nor the paused pearl game advances behind the boss's back.
      if(!decoy||decoy.start!==g.startedAt)decoy={start:g.startedAt,clock:deskClock([],last?editorCursor(last):start,()=>{},reefSheet,motion)};
      rig=decoy.clock(now,scene,giftMode[beat]);rig.gameOpen=false;
    }else{
      decoy=null;last=rig=clock(now,scene,giftMode[beat]||storyMode(scene));
    }
    rig.giftBeat=beat;rig.giftAction=action;rig.giftProgress=p;rig.voicing=scene.speaking;rig.giftUser=action?g.user:'';
    rig.story=scene.story;
    rig.patrolPhase=scene.story?.patrol?.phase||'idle';
    rig.storyMotion=!!scene.story&&!action&&!scene.story.paused&&!scene.speaking&&!scene.working;
    if(scene.story?.task?.phase==='celebrate'||
      ['cover','inspection','result'].includes(rig.patrolPhase))rig.gameOpen=false;
    return rig;
  };
}
// A pocket-size reef game. The pearl's position and the swimmer's path use
// the same play clock, so a chat interruption freezes the whole little world.
function pearlDive(c,t,paused,beat){
  c.save();c.translate(7,7);c.beginPath();c.rect(0,0,185,122);c.clip();
  c.fillStyle=grad(c,0,0,0,122,[[0,'#12596b'],[.38,'#1a8791'],[.70,'#215f71'],[1,'#183246']]);c.fillRect(0,0,185,122);
  const block=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(Math.round(x),Math.round(y),w,h);};
  for(let i=0;i<5;i++){
    const x=i*53-(t*3)%53;c.fillStyle='rgba(159,255,210,.09)';
    c.beginPath();c.moveTo(x,14);c.lineTo(x+10,14);c.lineTo(x-4,75);c.lineTo(x-17,75);c.fill();
  }
  // Two moving reef layers: blue silhouettes, then branching copper coral.
  for(let i=-1;i<7;i++){
    const x=i*35-(t*7)%35,y=91+Math.round(6*Math.sin(i*2+(Math.floor(t*7/35)*2)));
    block(x,y,36,34,'#295363');block(x+6,y-6,17,9,'#295363');block(x+10,y-12,8,8,'#295363');
  }
  for(let i=0;i<10;i++){
    const x=((i*43-t*10)%192+192)%192,y=31+(i*29+112-Math.floor(t*(3+i%3))%77)%77;
    block(x,y,i%2+1,2,i%2?'#78cbc0':'#a8ddd0');
  }
  const lane=time=>57+15*Math.sin(time*1.37)+4*Math.sin(time*2.2+.5);
  const heroX=50,heroY=Math.round(lane(t)),speed=32,span=61,pass=Math.floor(t*speed/span);
  for(let i=pass;i<=pass+4;i++){
    const x=heroX+i*span-t*speed,y=lane(i*span/speed);
    if(x<heroX-15)continue;
    if(x<heroX){
      const r=(heroX-x)*.45+3;
      for(let j=0;j<4;j++)block(heroX+Math.cos(j*Math.PI/2)*r,y+Math.sin(j*Math.PI/2)*r,2,2,'#ffe9a2');
    }else{
      block(x-3,y-2,6,4,'#f9c66e');block(x-2,y-3,4,6,'#ffe69c');block(x-1,y-2,2,2,'#ffffd5');
    }
  }
  // A golden fish with a flapping tail, ivory belly and a clearly marked eye.
  const f=heroX-8,v=heroY,flap=Math.sin(t*8)>.05?0:2;
  block(f-9+flap,v-6,4,12,'#ff9058');block(f-6,v-3,5,6,'#e56a50');
  block(f-1,v-5,18,11,'#ffac59');block(f+3,v-8,9,4,'#f98d56');
  block(f+16,v-3,4,6,'#ffc777');block(f+4,v+3,11,4,'#ffe0a0');block(f+12,v-4,4,4,'#fff1bc');block(f+14,v-4,2,3,'#29404b');
  block(f+5,v,5,4,'#ef8354');block(f-16,v+1,3,2,'#91d4c7');
  for(let i=-1;i<4;i++){
    const x=i*65-(t*19)%65,y=107;
    block(x,y-14,3,17,'#e49076');block(x-5,y-11,6,3,'#ffb889');block(x-6,y-17,2,8,'#ffb889');
    block(x+2,y-6,7,3,'#db836d');block(x+7,y-12,2,7,'#ffab80');
    block(x+22,y+1,43,8,'#235360');block(x+28,y-2,20,3,'#337166');block(x-4,y+3,18,4,'#5b7970');
  }
  block(0,112,185,10,'#183d49');block(0,0,185,16,'#153c4a');
  txt(c,'珍珠潜航',8,12,9.2,'#e1f6d9',740);block(163,6,3,5,'#64bbae');block(168,4,3,7,'#91d8b8');block(173,2,3,9,'#b9eead');
  if(beat==='alert'){
    rounded(c,51,40,83,22,4,'#493d3a');txt(c,'！老板来了',92.5,55,12,'#ffe6a5',720,cn,'center');
  }else if(paused){rounded(c,67,43,52,19,4,'#153747eb');txt(c,'已暂停',93,56,9,'#ffeccc',680,cn,'center');}
  c.restore();
}
// The monitor is the task's visible result, not a claim about a viewer's real files.
function taskScreen(c,d,t){
  const task=d.story.task,monitor=task.monitor,complete=task.phase!=='work',step=task.step;
  const accent=complete?'#9ce3bb':step===0?'#f4a89b':step===1?'#ffe0a1':'#9ddbec';
  rounded(c,7,7,185,122,1,'#132536');
  rounded(c,7,7,185,15,1,'#253b4c');
  c.font='650 7.5px '+mono;txt(c,fit(c,monitor.file,162)[0],14,17,7.5,'#e5e8dd',650,mono);
  // A bounded local reveal follows server progress. It is presentation only:
  // opening a second stage cannot progress a task or finish its checks.
  const progress=clamp((task.progress||0)*3-step,0,1),allRows=monitor.lines||[];
  const revealed=complete||step!==1?allRows.length:Math.max(1,Math.ceil(allRows.length*progress));
  const start=Math.max(0,revealed-6),rows=allRows.slice(start,revealed),visible=rows.length;
  c.save();c.beginPath();c.rect(9,24,181,65);c.clip();
  for(let i=0;i<visible;i++){
    txt(c,String(start+i+1),17,33+i*9.5,6.5,'#718c9a',500,mono,'right');
    c.font='550 7.5px '+mono;
    txt(c,fit(c,rows[i],162)[0]||'',24,33+i*9.5,7.5,i===visible-1?accent:'#c2d9dd',550,mono);
  }
  if(step===1&&!complete&&d.storyMotion&&d.mode==='type'&&t%1<.6)rounded(c,25,36+(visible-1)*9.5,4,1,0,'#ffe5a0');
  c.restore();
  line(c,13,91,187,91,'#385361',.8);
  c.font='700 8px '+cn;txt(c,fit(c,monitor.status,168)[0]||'',14,102,8,accent,700);
  c.font='550 8px '+cn;txt(c,fit(c,monitor.output,168)[0]||'',14,114,8,'#edf2d8',550);
  rounded(c,7,120,185,9,0,'#253b4c');
  const label=d.giftAction==='patrol'?'望风：'+d.giftUser:d.story.paused?'暂停 · 先回复观众':complete?'✓ 工位演示完成':step===0?'! 定位问题':step===1?'● 修改中':'✓ 验证中';
  c.font='650 5.8px '+cn;txt(c,fit(c,label,172)[0]||'',13,127,5.8,accent,650);
  if(complete){
    c.save();c.globalAlpha=.85;
    shape(c,'M164 42 l5 5 12 -13',null,'#b9f5ce',2.5);c.restore();
  }
}
function patrolVisit(c,story){
  const patrol=story?.patrol;
  if(!patrol||patrol.phase==='idle')return;
  const warning=patrol.phase==='warning',caught=patrol.phase==='result'&&patrol.outcome==='caught';
  const finished=patrol.phase==='result',accent=caught?'#ffb5a2':finished?'#a7ecd2':'#ffdd97';
  const x=23,y=329,w=173;
  c.save();
  if(story.paused)c.globalAlpha=.7;
  rounded(c,x,y,w,69,9,'rgba(14,39,53,.94)',accent,1.2);
  // A small door/briefcase sign reads as a visit without introducing a new body rig.
  rounded(c,x+12,y+13,23,35,3,null,accent,1.5);dot(c,x+30,y+31,1.4,accent);
  if(warning){txt(c,'!',x+23,y+37,18,accent,800,cn,'center');}
  else if(finished){
    txt(c,caught?'!':'✓',x+23,y+36,15,accent,750,cn,'center');
  }else{
    rounded(c,x+17,y+23,13,10,2,accent);
    rounded(c,x+21,y+20,5,4,1,null,accent,1.3);
  }
  const title=story.paused?'稍等，先回弹幕':caught?'被老板逮住啦':finished?'蒙混过关':patrolLabels[patrol.phase];
  txt(c,title,x+45,y+24,12.5,accent,750);
  const detail=story.paused?'巡岗剧情暂停':patrol.detail;
  c.font='550 10px '+cn;
  const lines=fit(c,detail,w-56,2);
  lines.forEach((text,i)=>txt(c,text,x+45,y+41+i*13,10,'#e2eee8',550));
  c.restore();
}
function terminal(c,d,t){
  c.save();c.translate(12,461);c.transform(.98,.045,0,1,0,0);
  if(d.gameOpen){pearlDive(c,d.gameTime,d.mode!=='break',d.patrolPhase==='warning'?'alert':d.giftBeat);c.restore();return;}
  if(d.story?.task?.monitor){taskScreen(c,d,t);c.restore();return;}
  const doc=d.files[d.file];rounded(c,30,8,150,10,1,'#29334a');txt(c,doc?.name||'workbench',37,16,7.2,'#d7e4f8',600,mono);
  if(d.giftAction==='patrol'){
    c.font='680 8px '+cn;txt(c,fit(c,'望风：'+d.giftUser,87)[0],187,16,8,'#ffe6a5',680,cn,'right');
  }
  c.save();c.beginPath();c.rect(7,20,185,99);c.clip();const lh=10.6,yr=29,first=Math.max(0,d.row-8);
  const checked=d.mode==='scan'?Math.min(d.row,Math.max(first,d.row-3)+Math.floor(d.actAge/.7)):null;
  if(doc)for(let n=first>0&&d.scroll>0?first-1:first;n<=d.row;n++){
    const row=doc.rows[n],active=n===d.row,l=active?Array.from(row.text).slice(0,d.col).join(''):row.text,y=yr+(n-first+(first?d.scroll:0))*lh;
    if(n===checked){rounded(c,7,y-7.6,185,lh,0,'#414038');line(c,9,y-6,9,y+1,'#f8cb74',2);}
    else if(active)rounded(c,7,y-7.6,185,lh,0,'#293654');
    txt(c,row.part?'·':String(row.line),20,y,6.2,'#92a2c2',500,mono,'right');
    let x=25;const tokens=l.match(/\/\/.*|"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|\w+|\s+|./gu)||[];
    for(const token of tokens){const color=token.startsWith('//')?'#9bba9f':/^["']/.test(token)?'#efd396':/^(?:const|function|if|let|await|return|else|new|for|of|export|import|from|async)$/.test(token)?'#e5b8ff':/^\d/.test(token)?'#f6bfa3':/[().;{}]/.test(token)?'#b1bbd3':'#afe1e4';txt(c,token,x,y,8.05,color,550,mono);x+=c.measureText(token).width;}
    if(active&&d.mode!=='scan'&&!d.eof&&(d.press>.12||t%1<.56))rounded(c,Math.min(187,x+.7),y-6.9,1.5,7.8,.75,'#ffe69f');
  }c.restore();
  rounded(c,7,119,185,10,0,'#293953');txt(c,d.mode==='type'?'●  INSERT':d.mode==='read'||d.mode==='thinking'?'○  INBOX':d.mode==='reply'?'♫  VOICE':'✓  REVIEW',12,126,5.7,'#a9e8d5',680,mono);
  txt(c,doc?(d.eof?'EOF':'Ln '+doc.rows[d.row].line+'  Col '+(d.col+1)):'',186,126,6.3,'#c2d7ed',550,mono,'right');c.restore();
}
function keyboard(c,d){
  c.save();c.translate(KEYX,KEYY);c.transform(KEYSCALE,.016,-.24,.83,0,0);
  rounded(c,-1,1,184,34,5,'#393f55','#252940',2);rounded(c,0,-1,183,32,4,'#747f99','#394660',1.3);
  function key(row,col){
    const k={row,col},s=d.keys[d.next],on=d.mode==='type'&&s.row===row&&s.col===col?d.press:0;
    const up=cap(k),down=cap(k,on),space=row===4,r=space?1.6:1.3;
    rounded(c,up.x,up.y+1.6,up.w,up.h+.3,r,'#474e67');
    rounded(c,down.x,down.y,down.w,down.h,r,on>.55?'#c0f1ff':space?'#c2cce0':(col+row)%6===0?'#d0c8db':'#a9b8cd');
    if(on>.45)rounded(c,down.x,down.y,down.w,down.h,r,null,'#81d6f5',.85);
  }
  key(4,0);
  for(let row=3;row>=0;row--)for(let col=0;col<layout[row].length;col++)key(row,col);
  c.restore();
}
function mug(c){
  c.save();c.translate(484,614);c.rotate(.045);
  shape(c,'M14 3 C35 -2 36 22 15 21 L15 15 C28 15 27 5 15 8 Z','#eee8dc','#606077',1.5);
  shape(c,'M-13 0 Q1 -3 16 0 L14 30 Q3 34 -8 30Z',grad(c,-14,0,16,20,[[0,'#aebdd4'],[.45,'#faf6e9'],[1,'#dacfc7']]),'#646479',1.7);
  c.beginPath();c.ellipse(1,0,14.4,3,0,0,Math.PI*2);c.fillStyle='#777188';c.fill();c.beginPath();c.ellipse(1,.5,11.3,1.7,0,0,Math.PI*2);c.fillStyle='#95664e';c.fill();
  shape(c,'M-6 14 Q-4 6 2 10 Q6 10 7 14 L11 11 Q11 16 7 17 Q4 20 -2 19 Q-6 18 -6 14Z','#7197c4');
  dot(c,-2.9,13.2,.6,'#263a64');c.restore();
}
// The scene fills the embed; the work card and disclosure have a CSS-pixel inset.
// The clock belongs to the server; drawing another preview must not earn a second wage.
const cardHeight=78;
const workDigits=new Intl.NumberFormat('zh-CN');
const clockFace=seconds=>{
  const s=Math.max(0,Math.floor(seconds)), pad=v=>String(v).padStart(2,'0');
  return s>=3600?Math.floor(s/3600)+':'+pad(Math.floor(s/60)%60)+':'+pad(s%60):pad(Math.floor(s/60))+':'+pad(s%60);
};
const actLabel={type:'专心敲代码',scan:'检查代码',think:'歪头想想',doze:'打个小盹',break:'偷偷摸鱼中',read:'正在读弹幕',thinking:'思考中',reply:'正在回弹幕',review:'查看代码'};
export const giftActionLabels=Object.freeze({heart:'歪头冒爱心',flower:'闭眼闻花',patrol:'切屏装忙'});

// A small sign resting over the desk’s front lip, anchored in scene coordinates.
function makeGiftBoard(c){
  const w=220,ink='#edf6de',gold='#ffda98',mint='#a2dfc8';
  let last,pages=[],firstAt=0,height=0;
  return (rules,t)=>{
    if(!rules?.length){last=null;return;}
    if(last!==rules){
      last=rules;firstAt=t;pages=[];let rows=[];
      const flush=()=>{if(rows.length){pages.push({rows});rows=[];}};
      c.font='650 16px '+cn;
      for(const rule of rules){
        if(c.measureText(rule.gift).width<=77){
          rows.push(rule);if(rows.length===3)flush();
        }else{
          flush();pages.push({solo:rule,lines:fit(c,rule.gift,w-34,Infinity)});
        }
      }
      flush();
      height=Math.max(...pages.map(p=>p.solo?63+18*p.lines.length:39+24*p.rows.length));
    }
    const index=Math.floor((t-firstAt)/8)%pages.length,page=pages[index];
    c.save();c.translate((W-w)/2,673);
    // The short returns of the clips sit on the tabletop; the face stays
    // readable against the wood, below the cup, keyboard, and moving hands.
    for(const x of [18,w-21]){
      shape(c,'M'+x+' 3 l3 -8 h5 l-3 8 Z','#896f52','#6a5745',.8);
      line(c,x+3,-4,x+7,-4,'#e8d3ac',1);
    }
    c.save();c.shadowColor='rgba(10,23,37,.38)';c.shadowBlur=4;c.shadowOffsetY=2;
    rounded(c,0,0,w,height,5,'#c99865');c.restore();
    rounded(c,1,1,w-2,height-2,4,null,'#f5d8aa',1.3);
    rounded(c,4,4,w-8,height-8,2,grad(c,0,0,w,height,[[0,'#1a4c4e'],[1,'#14383e']]));
    // Chalk title, a sketched parcel, and one piece of chalk on the sill.
    rounded(c,14,14,13,10,1,null,mint,1.5);line(c,13,17,28,17,mint,1.4);
    line(c,20.5,13,20.5,24,mint,1.4);
    shape(c,'M20.5 14 Q12 14 15.5 10.5 Q18 8 20.5 14 Q23 8 26 10.5 Q29 14 20.5 14',null,mint,1.3);
    txt(c,'礼物小黑板',35,25,17,ink,720);
    if(pages.length>1)txt(c,(index+1)+' / '+pages.length,w-13,23,12,mint,600,mono,'right');
    line(c,13,33,w-13,33,'#68938a',1);
    if(page.solo){
      page.lines.forEach((s,i)=>txt(c,s,15,52+i*18,16,gold,650));
      txt(c,'→ '+giftActionLabels[page.solo.action],15,52+page.lines.length*18,16,ink,650);
    }else page.rows.forEach(({gift,action},i)=>{
      const y=54+i*24;
      txt(c,gift,15,y,16,gold,650);txt(c,'→',98,y,15,mint,650);
      txt(c,giftActionLabels[action],121,y,16,ink,650);
    });
    rounded(c,w-34,height-5,17,3,1.3,'#f4e5cc');c.restore();
  };
}

function header(c,s,w,radius,rig){
  const x=0,y=0,shift=s.shift;
  const off=shift?.mode==='break',accent=off?'#ffc182':'#90ead1',panel='#123349';
  c.save();c.shadowColor='rgba(8,26,46,.38)';c.shadowBlur=9;c.shadowOffsetY=3;
  rounded(c,x,y,w,cardHeight,radius,panel);c.restore();
  rounded(c,x+.6,y+.6,w-1.2,cardHeight-1.2,Math.max(0,radius-.6),grad(c,x,y,x+w,y+cardHeight,[[0,'#143d52'],[.66,'#15334d'],[1,'#0e293d']]),'#84bdc8',1.2);
  if(s.story?.task){
    const task=s.story.task,patrol=s.story.patrol,visiting=patrol?.phase&&patrol.phase!=='idle';
    const inReply=s.speaking||s.working,celebrating=task.phase==='celebrate',done=task.phase==='done';
    const caught=patrol?.phase==='result'&&patrol.outcome==='caught';
    const eventLabel=giftLabel[rig.giftBeat]||(inReply?(s.working?'思考中':'正在回复'):
      visiting?(patrol.phase==='result'?(caught?'被抓包啦':'蒙混过关'):patrolLabels[patrol.phase]):celebrating?'任务完成':done?'今日收工':actLabel[rig.mode]);
    const tag=inReply||rig.giftAction?accent:visiting?(caught?'#ffc2b0':patrol.phase==='result'?'#a0e8cb':'#ffe0a0'):celebrating||done?'#a0e8cb':accent;
    txt(c,'今日小任务',x+13,15,10.5,'#a8d8d4',700);
    txt(c,task.completed+' / '+task.total+' 已完成',x+82,15,10.5,'#b8ced3',550);
    c.font='750 19px '+cn;
    txt(c,fit(c,task.title,w-153)[0]||'',x+13,36,19,'#fff8e6',750);
    rounded(c,w-133,10,120,28,8,tag);
    txt(c,eventLabel||'正在入座',w-73,29,14,'#183d43',750,cn,'center');
    const description=visiting?patrol.detail:celebrating?'修好啦，先得意一小会儿。':done?'三件小事都办妥了，工位继续营业。':task.stepTitle;
    c.font='600 12px '+cn;
    txt(c,fit(c,description,w-151)[0]||'',x+13,54,12,visiting?'#ffe0a0':'#cce6df',600);
    const bw=32,bx=w-127;
    for(let i=0;i<3;i++){
      rounded(c,bx+i*(bw+5),45,bw,5,2.5,'#34546a');
      const amount=celebrating||done||i<task.step?1:i===task.step?clamp((task.progress||0)*3-task.step,0,1):0;
      if(amount>0)rounded(c,bx+i*(bw+5),45,bw*amount,5,Math.min(2.5,bw*amount/2),'#97e4c8');
    }
    line(c,x+13,60,w-13,60,'#365869',.8);
    txt(c,shift?'专注 '+clockFace(shift.focusSeconds)+'  ·  摸鱼 '+shift.breakCount+' 次':'专注 —  ·  摸鱼 —',x+13,72,10.5,'#b4cbd2',550);
    txt(c,shift?'工资 '+workDigits.format(shift.earned)+' / '+workDigits.format(shift.goal)+' 鱼币':'工资 —',w-13,72,10.5,'#e8c888',600,cn,'right');
    return;
  }
  const program=(s.working||s.display)?.kind==='program';
  const status=giftLabel[rig.giftBeat]||(program&&s.working?'想个话题':program&&s.speaking?'正在聊一聊':shift||s.speaking||s.working?actLabel[rig.mode]:'正在入座');
  rounded(c,x+10,9,130,29,8,accent);
  // A small keyboard or gamepad makes the switch readable without relying on colour.
  const ix=x+21,iy=24,ink='#193c42';
  if(off){
    shape(c,'M'+(ix+2)+' '+(iy-5)+' q-3 1 -4 9 q0 3 3 2 l4 -3 h6 l4 3 q4 1 3 -3 l-2 -7 q-1 -2 -4 -2 z',null,ink,1.6);
    line(c,ix+2,iy-.5,ix+7,iy-.5,ink,1.4);line(c,ix+4.5,iy-3,ix+4.5,iy+2,ink,1.4);dot(c,ix+12,iy-.5,1,ink);
  }else{
    rounded(c,ix-1,iy-6,17,12,2.5,null,ink,1.4);
    for(let k=0;k<3;k++)dot(c,ix+3+k*4,iy-2,1,ink);
    line(c,ix+3,iy+2.5,ix+12,iy+2.5,ink,1.3);
  }
  txt(c,status,x+47,30,17,ink,750);
  line(c,x+150,8,x+150,38,'#386173',1);
  const focusX=Math.max(x+163,w*.40),countX=w*.76;
  txt(c,'专注时长',focusX,14,12,'#b4cdd4',620);
  txt(c,shift?clockFace(shift.focusSeconds):'—',focusX,35,19,'#fff9eb',700,mono);
  txt(c,'摸鱼次数',countX,14,12,'#b4cdd4',620);
  txt(c,shift?workDigits.format(shift.breakCount)+' 次':'—',countX,35,17,'#fff9eb',700);
  line(c,x+12,44,x+w-12,44,'#365869',1);
  txt(c,'今日工资',x+13,61,14,'#fff6dc',700);
  let val=shift?workDigits.format(shift.earned):'—';
  txt(c,val,x+86,61,17,'#ffdd8a',750,mono);
  const vx=x+86+c.measureText(val).width+5;
  txt(c,shift?'/ '+workDigits.format(shift.goal)+' 鱼币':'鱼币',vx,61,12,'#bdd1d4',600);
  const ratio=shift?.goal>0?clamp(shift.earned/shift.goal,0,1):0;
  txt(c,shift?(ratio*100).toFixed(ratio>0&&ratio<.1?1:0)+'%':'—',x+w-13,61,13,'#ffdf9d',700,mono,'right');
  const bw=w-26;
  rounded(c,x+13,67,bw,4,2,'#34546a');
  if(ratio>0)rounded(c,x+13,67,bw*ratio,4,Math.min(2,bw*ratio/2),'#ffce7c');
}
let replyCache;
function replyLayout(c,full,width){
  if(replyCache?.full===full&&replyCache.width===width)return replyCache;
  const gutter=16, size=20, max=width-2*gutter;
  c.font='650 '+size+'px '+cn;
  const lines=fit(c,full,max,Infinity),pages=[];
  let pos=0;
  for(let i=0;i<lines.length;i+=2){
    const pair=lines.slice(i,i+2);pages.push({at:pos,lines:pair});
    for(const line of pair)pos+=line.length;
  }
  const longest=Math.max(0,...lines.map(v=>c.measureText(v).width));
  return replyCache={full,width,gutter,size,pages,w:Math.ceil(longest+2*gutter),h:lines.length>1?56:32};
}
// One list for viewer messages. Promoting a viewer changes the status in
// their row; it never draws a second copy of their question above the reply.
const visibleWaiting=3,lineStep=22;
let lineCache;
function commentList(c,waiting,status,user,question,width,y,opacity){
  if(!status&&!waiting?.length)return;
  const w=Math.min(width,348);
  if(!lineCache||lineCache.waiting!==waiting||lineCache.width!==w||lineCache.status!==status||
     lineCache.user!==user||lineCache.question!==question){
    const row=(badge,nick,text)=>{
      c.font='650 14px '+cn;
      const name=nick?fit(c,'@'+nick,79)[0]:'',nx=87,tx=name?nx+Math.ceil(c.measureText(name).width)+9:nx;
      c.font='550 16px '+cn;
      return {badge,name,nx,tx,text:fit(c,text,w-tx-9)[0]||''};
    };
    const rows=(waiting||[]).slice(0,visibleWaiting).map((it,i)=>row('【排队中'+(i+1)+'】',it.user,it.text));
    if(status)rows.unshift(row(status,user,question));
    lineCache={waiting,width:w,status,user,question,rows};
  }
  const {rows}=lineCache;
  c.save();if(!waiting?.length)c.globalAlpha*=opacity;
  rounded(c,0,y,w,rows.length*lineStep+4,8,'rgba(10,38,54,.93)','rgba(158,211,205,.58)');
  rows.forEach((r,i)=>{
    const base=y+18+i*lineStep,active=!!status&&i===0;
    c.save();
    if(active){
      if(waiting?.length)c.globalAlpha*=opacity;
      const hot=status==='【回答中】'||status==='【聊一聊】';
      rounded(c,4,base-15,77,19,8,hot?'#ffe0a1':'#d1ebe3');
      txt(c,r.badge,42.5,base,14,hot?'#563b22':'#234d4b',750,cn,'center');
    }else txt(c,r.badge,5,base,14,'#9ee7d3',720);
    txt(c,r.name,r.nx,base,14,'#c8dfdf',650);
    txt(c,r.text,r.tx,base,16,'#fff8ea',550);
    c.restore();
    if(i+1<rows.length)line(c,11,base+5,w-11,base+5,'rgba(169,210,212,.18)',1);
  });
  if(waiting?.length>visibleWaiting){
    const extra='另有 '+(waiting.length-visibleWaiting)+' 条';
    c.font='650 13px '+cn;const bw=c.measureText(extra).width+16;
    rounded(c,w+6,y,bw,22,9,'#214859');
    txt(c,extra,w+14,y+16,13,'#e4f2e9',650);
  }
  c.restore();
}
function conversation(c,s,width,firstRowY){
  const current=s.working||s.display,question=current?.text||current?.question;
  const opacity=s.chatOpacity??1,status=question&&opacity>0?s.currentStatus:'';
  commentList(c,s.waiting,status,current?.kind==='program'?'':current?.user||'小听众',question,width,firstRowY,opacity);
  if(!status)return;
  const cap=Math.min(width,430),center=width/2;
  c.save();c.globalAlpha*=opacity;
  // Only the spoken prefix occupies the central bubble. Reserve space for
  // a full list so new arrivals don't move the caption while it is being read.
  const full=s.display?.answer,shown=s.caption;
  if(!s.working&&full&&shown){
    const r=replyLayout(c,full,cap),page=r.pages.findLast(p=>shown.length>p.at);
    if(page){
      const x=center-r.w/2,top=firstRowY+(1+visibleWaiting)*lineStep+12,tip=x+r.w-26;
      c.save();c.shadowColor='rgba(8,26,42,.30)';c.shadowBlur=6;c.shadowOffsetY=2;
      rounded(c,x,top,r.w,r.h,13,'#fff8e7');c.restore();
      shape(c,'M'+(tip-10)+' '+(top+r.h-1)+' l12 7 -2 -8Z','#fff8e7');
      let remaining=shown.length-page.at;
      for(const [i,row] of page.lines.entries()){
        if(remaining<=0)break;
        txt(c,row.slice(0,remaining),x+r.gutter,top+22+i*23,r.size,'#14343d',650);
        remaining-=row.length;
      }
    }
  }
  c.restore();
}
async function classicAvatar(){
  // Only the old rig needs WebGL and the Cubism runtime.
  for(const lib of ['cubism','pixi','avatar']){
    await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='/vendor/'+lib+'.js';
      script.onload=resolve;script.onerror=()=>reject(Error('缺少旧版组件：'+lib));document.head.append(script);});
  }
  return makeAvatar();
}
function atMonitor(c,classic,draw){
  c.save();if(!classic){c.translate(2,635*(1-.88));c.scale(.88,.88);}draw(c);c.restore();
}
// Two pearls lead to a small hand-inked cloud, clear of the eyes and the
// central caption lane. Only its three ink dots move during a long pause.
const cloudInk='M-23 9 C-34 8 -35 -4 -26 -9 C-27 -19 -14 -24 -7 -17 C0 -27 16 -23 18 -14 C32 -16 38 -4 30 4 C32 14 21 19 13 15 C7 23 -5 22 -10 15 C-17 19 -23 15 -23 9Z';
function thoughtCloud(c,{thought},classic){
  if(!thought)return;
  const show=ease(thought.age/.19);
  c.save();c.translate(classic?451:461,classic?324:350);c.globalAlpha=show;
  const size=.88+.12*show;c.scale(size,size);
  const rim='#523f58',paper='#fff4d9';
  for(const [x,y,r] of [[-27,30,2.8],[-20,23,4.5]]){
    dot(c,x,y,r+1.2,rim);dot(c,x,y,r,paper);
  }
  shape(c,cloudInk,paper,rim,2.1);
  for(let i=0;i<3;i++){
    const p=(thought.age/1.55-i*.18+2)%1,lift=Math.sin(Math.PI*Math.min(1,p/.48))**2;
    dot(c,(i-1)*11,-.5-3*lift,3.1+.6*lift,rim);
  }
  c.restore();
}
// Gift props stay beside the performer; neither captions nor viewer rows move.
function giftProp(c,rig,classic){
  const p=rig.giftProgress,kind=rig.giftAction;
  if(kind!=='heart'&&kind!=='flower')return;
  c.save();c.translate(classic?321:350,classic?504:543);
  c.globalAlpha=ease(p/.09)*(1-ease((p-.84)/.16));
  if(kind==='heart'){
    const heart='M0 10 C-3 7 -14 0 -12 -7 C-11 -14 -4 -14 0 -8 C5 -15 13 -12 13 -6 C14 0 5 7 0 10Z';
    for(const [i,x,y,s] of [[0,74,-26,1],[1,101,-39,.62],[2,68,-64,.48]]){
      const u=(p*1.7+i*.26)%1;
      c.save();c.globalAlpha*=Math.sin(Math.PI*u);c.translate(x+5*Math.sin(Math.PI*u),y-32*u);
      c.rotate(.18*(i-1));c.scale(s,s);shape(c,heart,'#ff9aa9','#9c4264',1.6);
      line(c,-8,-6,-6,-8,'#fff0da',2.1);c.restore();
    }
  }else{
    const bloom=ease(p/.32),sway=Math.sin(p*Math.PI*3);
    c.translate(-57+15*bloom,-1+26*(1-bloom));c.rotate((-.12+.05*sway));
    shape(c,'M0 1 Q-7 19 -17 43',null,'#336853',3);
    shape(c,'M-10 29 Q-25 29 -24 17 Q-12 18 -10 29Z','#68af82','#386e5a',1.2);
    c.scale(.25+.75*bloom,.32+.68*bloom);
    for(let i=0;i<5;i++){c.rotate(2*Math.PI/5);
      shape(c,'M0 3 C-4 -1 -16 -5 -11 -13 C-7 -18 -1 -14 0 -12 C5 -18 14 -13 12 -7 C11 -1 4 2 0 3Z',i%2?'#ef8a9b':'#ffb4b3','#ad606e',1);}
    dot(c,0,0,4.5,'#ffdb89');dot(c,-1.4,-1.2,1.4,'#fff5bb');
  }
  c.restore();
}
export function createArt(canvas,identity){
  const args=new URLSearchParams(location.search),userHat=args.get('hat')==='1',classic=args.get('skin')==='classic'||userHat;
  const c=canvas.getContext('2d',{alpha:false});
  const notices=Array.from(document.querySelectorAll('#stageNotice span'),node=>node.textContent);
  const back=document.createElement('canvas'),front=document.createElement('canvas');
  const b=back.getContext('2d',{alpha:false}),f=front.getContext('2d');
  let avatar,loaded=false,illustration=null;
  let viewW=W,viewH=H,dx=0,dy=0,kx=2,ky=2,cardInset=10;
  const advance=openDesk(),drawGiftBoard=makeGiftBoard(c);
  function paintSet(){
    b.setTransform(kx,0,0,ky,0,0);b.fillStyle='#253e70';b.fillRect(0,0,viewW,viewH);
    if(illustration){
      const sc=Math.max(viewW/illustration.width,viewH/illustration.height);
      b.drawImage(illustration,(viewW-illustration.width*sc)/2,(viewH-illustration.height*sc)/2,illustration.width*sc,illustration.height*sc);
    }
    f.setTransform(kx,0,0,ky,0,dy*ky);
    desk(f,viewW,viewH-dy);f.translate(dx,0);atMonitor(f,classic,monitor);mug(f);
    // Static notices belong to the captured canvas, clear of the actor and gift board.
    f.setTransform(kx,0,0,ky,0,0);
    if(notices.length){
      const width=Math.min(500,viewW-2*cardInset),left=(viewW-width)/2,top=dy+802;
      f.font='650 14px '+cn;
      const rows=notices.flatMap((text,i)=>fit(f,text,width-30,Infinity).map(text=>({text,color:i?'#d7eae6':'#ffe29c'})));
      rounded(f,left,top,width,rows.length*21+12,6,'rgba(12,35,45,.78)');
      rows.forEach((row,i)=>{
        rounded(f,left+5,top+8+i*21,2,14,1,row.color);
        txt(f,row.text,left+15,top+20+i*21,14,row.color,i?550:650);
      });
    }
    // Paint the non-interactive disclosure into the program, including canvas recordings.
    const size=Math.max(13,cardInset*1.1),pad=size*.68,h=size*1.75;
    f.font='600 '+size+'px '+cn;
    const w=Math.ceil(f.measureText(identity).width)+2*pad,left=viewW-cardInset-w,top=viewH-cardInset-h;
    rounded(f,left,top,w,h,h/2,'rgba(18,44,53,.90)');
    txt(f,identity,left+pad,top+h*.5+size*.35,size,'#eef5ed',600);
  }
  // The embed itself is the stage, not a portrait card inside a wider page.
  // Size the actual drawing buffer to the iframe; only the performer and her
  // props keep a fixed local coordinate system. OBS at 9:16 stays 1080×1920.
  function resize(width,height){
    if(!width||!height)return;
    const unit=Math.min(width/W,height/864);
    cardInset=(parseFloat(getComputedStyle(canvas).getPropertyValue('--card-margin'))||10)/unit;
    viewW=width/unit;viewH=height/unit;dx=(viewW-W)/2;dy=(viewH-H)/2;
    const density=Math.min(2,3072/Math.max(viewW,viewH));
    const pw=Math.round(viewW*density),ph=Math.round(viewH*density);
    kx=pw/viewW;ky=ph/viewH;
    for(const layer of [canvas,back,front]){layer.width=pw;layer.height=ph;}
    paintSet();
  }
  const bounds=canvas.getBoundingClientRect();
  resize(bounds.width||W,bounds.height||H);
  if(canvas.isConnected)new ResizeObserver(([entry])=>{
    resize(entry.contentRect.width,entry.contentRect.height);
  }).observe(canvas);
  const pic=new Image();pic.onload=()=>{illustration=pic;paintSet();canvas.dataset.scene='ready';};
  pic.onerror=()=>{canvas.dataset.scene='failed';};pic.src='/assets/studio.webp';
  const actor=classic?classicAvatar():import('./work-whale.js').then(({makeWorkWhale})=>makeWorkWhale());
  actor.then(a=>{avatar=a;loaded=true;canvas.dataset.actor=classic?'small-cubism':'work-whale';canvas.dataset.model='ready';})
    .catch(e=>{canvas.dataset.model='error';console.error('工位角色：',e);});
  return (s,t,amp)=>{
    c.setTransform(1,0,0,1,0,0);c.drawImage(back,0,0);c.setTransform(kx,0,0,ky,dx*kx,dy*ky);c.lineJoin='round';c.lineCap='round';
    const rig=advance(t,s);
    if(loaded&&classic){const hat=userHat||/钢盆|锅盖/.test(s.working?.text||s.display?.question||'');avatar.draw(t,amp,rig,hat);
      avatar.paint(c);canvas.dataset.lip=(amp*1.35).toFixed(3);}
    else if(loaded){avatar.draw(t,amp,rig);avatar.body(c);canvas.dataset.pose=avatar.mode;
      canvas.dataset.lip=avatar.mouth.toFixed(3);canvas.dataset.smile=avatar.smile.toFixed(3);}
    c.setTransform(1,0,0,1,0,0);c.drawImage(front,0,0);
    c.setTransform(kx,0,0,ky,dx*kx,dy*ky);atMonitor(c,classic,ctx=>terminal(ctx,rig,t));
    if(classic){keyboard(c,rig);if(loaded)avatar.hands(c,rig);}else if(loaded)avatar.foreground(c);
    if(loaded){thoughtCloud(c,rig,classic);giftProp(c,rig,classic);}
    patrolVisit(c,s.story);
    drawGiftBoard(s.giftGuide,t);
    canvas.dataset.storyTask=s.story?.task?.id||'';
    canvas.dataset.storyStep=String(s.story?.task?.step??'');
    canvas.dataset.storyPhase=s.story?.task?.phase||'';
    canvas.dataset.patrolPhase=s.story?.patrol?.phase||'idle';
    canvas.dataset.patrolOutcome=s.story?.patrol?.outcome||'';
    canvas.dataset.storyPaused=String(!!s.story?.paused);
    canvas.dataset.monitorPage=rig.gameOpen?'game':s.story?.task?.monitor?'task':'code';
    canvas.dataset.storyMotion=String(!!rig.storyMotion);
    canvas.dataset.beat=rig.beat;canvas.dataset.desk=rig.mode;canvas.dataset.giftAction=rig.giftAction;canvas.dataset.giftBeat=rig.giftBeat;canvas.dataset.typed=String(rig.count);canvas.dataset.pressed=String(rig.next)+':'+rig.press.toFixed(2);
    canvas.dataset.source=rig.files[rig.file]?.name||'';canvas.dataset.cursor=rig.row+':'+rig.col;
    c.setTransform(kx,0,0,ky,cardInset*kx,cardInset*ky);
    const cardWidth=viewW-2*cardInset;
    s.review=rig.mode==='review';header(c,s,cardWidth,cardInset,rig);
    conversation(c,s,cardWidth,cardHeight+cardInset);
  };
}
