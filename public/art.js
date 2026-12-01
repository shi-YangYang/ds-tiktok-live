import {makeAvatar,HAND} from './avatar.js';
const W=540,H=960,cn='"PingFang SC","Microsoft YaHei",sans-serif',serif='"Songti SC","Noto Serif CJK SC","STSong",serif',mono='"SF Mono",Menlo,monospace';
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
function storeCursor(d){
  if(!d.files.length)return;
  try{
    const current={sheet:d.sheet,name:d.files[d.file].name,row:d.row,col:d.col,eof:d.eof},old=storedCursor();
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
function strikePad(n){
  const p=HAND[n].pad;
  return n===4?[p[0]+1.60,p[1]-.95]:p;
}
export function deskClock(files=[],saved={},onSave=()=>{},nextSheet=null){
  const initHand=(x,i)=>({x,y:633,restX:x,restY:633,planX:x,planY:633,
    vx:0,vy:0,roll:neutralRoll[i],planRoll:neutralRoll[i],
    fingers:HAND.map(({pad:[x,y]})=>({x,y:y-1.6,curl:.23,press:0}))});
  const d={files,file:0,sheet:0,row:0,col:0,eof:false,mode:'type',beat:'work',count:0,elapsed:0,span:.2,scroll:0,press:0,next:0,breaking:false,gameTime:0,gameOpen:false,
    keys:[{hand:0,finger:3,row:2,col:6},{hand:1,finger:3,row:2,col:3}],hands:homes.map(initHand)};
  function openSheet(n){d.files=[nextSheet(n)];d.sheet=n;d.file=d.col=0;d.row=d.files[0].start||0;d.eof=false;d.scroll=1;}
  if(nextSheet&&Number.isSafeInteger(saved.sheet)&&saved.sheet>0)openSheet(saved.sheet);
  const f=d.files.findIndex(v=>v.name===saved.name);
  if(f>=0){
    const rows=d.files[f].rows;d.file=f;d.row=clamp(Math.trunc(saved.row)||0,0,rows.length-1);
    const length=Array.from(rows[d.row].text).length;d.col=clamp(Math.trunc(saved.col)||0,0,length);
    d.eof=!!saved.eof&&f===d.files.length-1&&d.row===rows.length-1&&d.col===length;
    if(d.eof&&nextSheet){openSheet(d.sheet+1);onSave(d);}
  }else if(!d.sheet&&d.files.length)d.row=Math.min(6,d.files[0].rows.length-1);
  let previous=null,committed=false,ready=false,key=null,pressType='',strikeTime=.16,approach=0,lastHand=1,lastSave=0;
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
  return (now,scene)=>{
    const dt=previous===null?0:Math.min(.09,Math.max(0,now-previous));previous=now;
    const shift=scene.shift, closing=Number.isFinite(shift?.remainingSeconds)&&shift.remainingSeconds<=3;
    d.gameOpen=shift?.mode==='break';
    // Sub-acts follow the shared shift. Reading or speaking suspends them;
    // after a reply we continue the same shift without minting a new break.
    const routine=d.gameOpen?(closing?(shift.breakCount%2?'think':'doze'):'break')
      :d.eof||!key?'review':closing?'scan':'type';
    const mode=scene.speaking?'reply':scene.working||shift?.paused?'read':routine;
    d.actAge=mode===d.mode?(d.actAge||0)+dt:0;
    if(mode==='break')d.gameTime+=dt;
    if(mode!==d.mode){
      if(d.mode==='type')onSave(d);rest();d.mode=mode;d.press=0;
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
      if(!committed&&stroke>=.62){committed=true;commit();if(now-lastSave>2){onSave(d);lastSave=now;}}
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
    return d;
  };
}
function openDesk(){
  const saved=storedCursor();
  const start=Number.isSafeInteger(saved.sheet)&&saved.sheet>0?saved:{sheet:1,name:'tidepool.js',row:7,col:0};
  const clock=deskClock([],start,storeCursor,reefSheet);
  let last=null;addEventListener('pagehide',()=>{if(last)storeCursor(last);},{once:true});
  return (now,scene)=>(last=clock(now,scene));
}
// A pocket-size reef game. The pearl's position and the swimmer's path use
// the same play clock, so a chat interruption freezes the whole little world.
function pearlDive(c,t,paused){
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
  if(paused){rounded(c,67,43,52,19,4,'#153747eb');txt(c,'已暂停',93,56,9,'#ffeccc',680,cn,'center');}
  c.restore();
}
function terminal(c,d,t){
  c.save();c.translate(12,461);c.transform(.98,.045,0,1,0,0);
  if(d.gameOpen){pearlDive(c,d.gameTime,d.mode!=='break');c.restore();return;}
  const doc=d.files[d.file];rounded(c,30,8,150,10,1,'#29334a');txt(c,doc?.name||'workbench',37,16,7.2,'#d7e4f8',600,mono);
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
  rounded(c,7,119,185,10,0,'#293953');txt(c,d.mode==='type'?'●  INSERT':d.mode==='read'?'○  INBOX':d.mode==='reply'?'♫  VOICE':'✓  REVIEW',12,126,5.7,'#a9e8d5',680,mono);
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
const roomBadge={
  local:['本地试播','#ddbf80'],watching:['弹幕已接入','#92dfbf'],
  opening:['正在连接','#ddbf80'],waiting:['等待弹幕区','#ddbf80'],
  connecting:['正在连接','#ddbf80'],reconnecting:['重新连接中','#ddbf80'],
  closed:['弹幕窗口已关闭','#ffb3a2'],error:['接入失败','#ffb3a2']
};
function tail(c,x,y,size,color){
  c.save();c.translate(x,y);c.scale(size/32,size/32);
  shape(c,'M16 24 C15 20 12 18 8 17 C3 15 2 9 2 5 C9 5 14 8 16 13 C19 8 25 5 30 5 C30 11 27 16 22 18 C19 19 18 22 18 24 Q17 27 16 24 Z',color);
  c.restore();
}
// The scene fills the embed; only the floating work card has a CSS-pixel margin.
// The clock belongs to the server; drawing another preview must not earn a second wage.
const cardHeight=110;
const workDigits=new Intl.NumberFormat('zh-CN');
const clockFace=seconds=>{
  const s=Math.max(0,Math.floor(seconds)), pad=v=>String(v).padStart(2,'0');
  return s>=3600?Math.floor(s/3600)+':'+pad(Math.floor(s/60)%60)+':'+pad(s%60):pad(Math.floor(s/60))+':'+pad(s%60);
};
const actLabel={type:'专心敲代码',scan:'检查代码',think:'歪头想想',doze:'打个小盹',break:'偷偷摸鱼中',read:'正在读弹幕',reply:'正在回弹幕',review:'查看代码'};
function header(c,s,w,radius,mode){
  const x=0,y=0,shift=s.shift;
  const off=shift?.mode==='break',accent=off?'#ffc182':'#90ead1',panel='#123349';
  const [signalText,signal]=roomBadge[s.phase]||['等待接入','#ddbf80'];
  c.save();c.shadowColor='rgba(8,26,46,.38)';c.shadowBlur=9;c.shadowOffsetY=3;
  rounded(c,x,y,w,cardHeight,radius,panel);c.restore();
  rounded(c,x+.6,y+.6,w-1.2,cardHeight-1.2,Math.max(0,radius-.6),grad(c,x,y,x+w,y+cardHeight,[[0,'#143d52'],[.66,'#15334d'],[1,'#0e293d']]),'#84bdc8',1.2);
  c.save();c.shadowColor='#092c4a';c.shadowBlur=6;
  tail(c,x+10,3,23,'#e2fff0');
  txt(c,'摸鱼工位',x+39,22,22,'#fff8e9',760,serif);
  c.restore();
  const meta='AI 虚拟主播 · '+signalText;
  c.font='600 12px '+cn;
  const mw=Math.ceil(c.measureText(meta).width)+25;
  rounded(c,x+133,5,mw,19,9.5,'rgba(6,30,47,.82)');
  dot(c,x+142,14.3,2.4,signal);txt(c,meta,x+149,18.5,12,'#e1eee8',600);

  const status=shift||s.speaking||s.working?actLabel[mode]:'正在入座';
  rounded(c,x+10,41,130,29,8,accent);
  // A small keyboard or gamepad makes the switch readable without relying on colour.
  const ix=x+21,iy=56,ink='#193c42';
  if(off){
    shape(c,'M'+(ix+2)+' '+(iy-5)+' q-3 1 -4 9 q0 3 3 2 l4 -3 h6 l4 3 q4 1 3 -3 l-2 -7 q-1 -2 -4 -2 z',null,ink,1.6);
    line(c,ix+2,iy-.5,ix+7,iy-.5,ink,1.4);line(c,ix+4.5,iy-3,ix+4.5,iy+2,ink,1.4);dot(c,ix+12,iy-.5,1,ink);
  }else{
    rounded(c,ix-1,iy-6,17,12,2.5,null,ink,1.4);
    for(let k=0;k<3;k++)dot(c,ix+3+k*4,iy-2,1,ink);
    line(c,ix+3,iy+2.5,ix+12,iy+2.5,ink,1.3);
  }
  txt(c,status,x+47,62,17,ink,750);
  line(c,x+150,40,x+150,70,'#386173',1);
  const focusX=Math.max(x+163,w*.40),countX=w*.76;
  txt(c,'专注时长',focusX,46,12,'#b4cdd4',620);
  txt(c,shift?clockFace(shift.focusSeconds):'—',focusX,67,19,'#fff9eb',700,mono);
  txt(c,'摸鱼次数',countX,46,12,'#b4cdd4',620);
  txt(c,shift?workDigits.format(shift.breakCount)+' 次':'—',countX,67,17,'#fff9eb',700);
  line(c,x+12,76,x+w-12,76,'#365869',1);
  txt(c,'今日工资',x+13,93,14,'#fff6dc',700);
  let val=shift?workDigits.format(shift.earned):'—';
  txt(c,val,x+86,93,17,'#ffdd8a',750,mono);
  const vx=x+86+c.measureText(val).width+5;
  txt(c,shift?'/ '+workDigits.format(shift.goal)+' 鱼币':'鱼币',vx,93,12,'#bdd1d4',600);
  const ratio=shift?.goal>0?clamp(shift.earned/shift.goal,0,1):0;
  txt(c,shift?(ratio*100).toFixed(ratio>0&&ratio<.1?1:0)+'%':'—',x+w-13,93,13,'#ffdf9d',700,mono,'right');
  const bw=w-26;
  rounded(c,x+13,99,bw,4,2,'#34546a');
  if(ratio>0)rounded(c,x+13,99,bw*ratio,4,Math.min(2,bw*ratio/2),'#ffce7c');
}
let quoteCache, replyCache;
function quoteLayout(c,user,text,width){
  if(quoteCache?.user===user&&quoteCache.text===text&&quoteCache.width===width)return quoteCache;
  c.font='700 15px '+cn;
  const nick=fit(c,'@'+user,100)[0], nameWidth=Math.ceil(c.measureText(nick).width);
  const indent=12+nameWidth+15, limit=width-indent-14;
  c.font='600 17px '+cn;
  const lines=fit(c,text,limit,1),longest=Math.max(0,...lines.map(line=>c.measureText(line).width));
  return quoteCache={user,text,width,nick,indent,lines,w:Math.ceil(indent+longest+14),h:27};
}
function replyLayout(c,full,width){
  if(replyCache?.full===full&&replyCache.width===width)return replyCache;
  const gutter=65, size=20, max=width-gutter-16;
  c.font='650 '+size+'px '+cn;
  const lines=fit(c,full,max,Infinity),pages=[];
  let pos=0;
  for(let i=0;i<lines.length;i+=2){
    const pair=lines.slice(i,i+2);pages.push({at:pos,lines:pair});
    for(const line of pair)pos+=line.length;
  }
  const longest=Math.max(0,...lines.map(v=>c.measureText(v).width));
  return replyCache={full,width,gutter,size,pages,w:Math.ceil(gutter+longest+16),h:lines.length>1?56:32};
}
// Only the head of a long line is drawn. Positions always come from the full
// server FIFO; the current speaker is not part of it. Cache wrapping between ticks.
let lineCache;
function waitingList(c,items,width,y){
  if(!items?.length)return;
  const w=Math.min(width,348);
  if(lineCache?.items!==items||lineCache.width!==w){
    const rows=items.slice(0,3).map((it,i)=>{
      const badge='【排队中'+(i+1)+'】';
      c.font='650 14px '+cn;
      const name=fit(c,'@'+it.user,79)[0], nx=87, tx=nx+Math.ceil(c.measureText(name).width)+9;
      c.font='550 16px '+cn;
      return {badge,name,nx,tx,text:fit(c,it.text,w-tx-9)[0]||''};
    });
    lineCache={items,width:w,rows};
  }
  const rows=lineCache.rows,h=rows.length*22+4;
  rounded(c,0,y,w,h,8,'rgba(10,38,54,.93)','rgba(158,211,205,.58)');
  rows.forEach((r,i)=>{
    const base=y+18+i*22;
    txt(c,r.badge,5,base,14,'#9ee7d3',720);
    txt(c,r.name,r.nx,base,14,'#c8dfdf',650);
    txt(c,r.text,r.tx,base,16,'#fff8ea',550);
    if(i+1<rows.length)line(c,11,base+5,w-11,base+5,'rgba(169,210,212,.18)',1);
  });
  if(items.length>rows.length){
    const extra='另有 '+(items.length-rows.length)+' 条';
    c.font='650 13px '+cn;const bw=c.measureText(extra).width+16;
    rounded(c,w+6,y,bw,22,9,'#214859');
    txt(c,extra,w+14,y+16,13,'#e4f2e9',650);
  }
}
function conversation(c,s,width,firstRowY){
  waitingList(c,s.waiting,width,firstRowY);
  const current=s.working||s.display,question=current?.text||current?.question;
  if(!question||s.chatOpacity===0||!s.currentStatus)return;
  const user=current.user||'小听众',cap=Math.min(width,430);
  const q=quoteLayout(c,user,question,cap),center=width/2,qx=center-q.w/2;
  // Reserve a steady central rail; arrivals in the left-hand queue do not
  // push an in-progress answer or its caption down onto the character.
  const badgeY=firstRowY+75,qy=badgeY+21;
  c.save();c.globalAlpha=s.chatOpacity??1;
  const hot=s.currentStatus==='【回答中】';
  rounded(c,center-42,badgeY,84,20,10,hot?'#ffe0a1':'#d1ebe3');
  txt(c,s.currentStatus,center,badgeY+15,14,hot?'#563b22':'#234d4b',750,cn,'center');
  rounded(c,qx,qy,q.w,q.h,12,'rgba(8,35,51,.95)','rgba(178,225,215,.55)');
  txt(c,q.nick,qx+13,qy+20,15,'#a7e9d6',700);
  line(c,qx+q.indent-9,qy+8,qx+q.indent-9,qy+22,'#548582',1);
  txt(c,q.lines[0]||'',qx+q.indent,qy+20,17,'#f6faf2',600);

  // Place the spoken prefix on paper under the question; never draw future words.
  const full=s.display?.answer,shown=s.caption;
  if(!s.working&&full&&shown){
    const r=replyLayout(c,full,cap),page=r.pages.findLast(p=>shown.length>p.at);
    if(page){
      const x=center-r.w/2,top=qy+q.h+4,tip=x+r.w-26;
      c.save();c.shadowColor='rgba(8,26,42,.30)';c.shadowBlur=6;c.shadowOffsetY=2;
      rounded(c,x,top,r.w,r.h,13,'#fff8e7');c.restore();
      shape(c,'M'+(tip-10)+' '+(top+r.h-1)+' l12 7 -2 -8Z','#fff8e7');
      rounded(c,x+7,top+5,52,23,10,'#dceedf');
      txt(c,'大肥鱼',x+33,top+22,14,'#2d6155',700,cn,'center');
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
export function createArt(canvas){
  const args=new URLSearchParams(location.search),userHat=args.get('hat')==='1',classic=args.get('skin')==='classic'||userHat;
  const c=canvas.getContext('2d',{alpha:false});
  const back=document.createElement('canvas'),front=document.createElement('canvas');
  const b=back.getContext('2d',{alpha:false}),f=front.getContext('2d');
  let avatar,issue='',loaded=false,illustration=null;
  let viewW=W,viewH=H,dx=0,dy=0,kx=2,ky=2,cardInset=10;
  const advance=openDesk();
  function paintSet(){
    b.setTransform(kx,0,0,ky,0,0);b.fillStyle='#253e70';b.fillRect(0,0,viewW,viewH);
    if(illustration){
      const sc=Math.max(viewW/illustration.width,viewH/illustration.height);
      b.drawImage(illustration,(viewW-illustration.width*sc)/2,(viewH-illustration.height*sc)/2,illustration.width*sc,illustration.height*sc);
    }
    f.setTransform(kx,0,0,ky,0,dy*ky);
    desk(f,viewW,viewH-dy);f.translate(dx,0);atMonitor(f,classic,monitor);mug(f);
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
    .catch(e=>{issue=e.message;canvas.dataset.model='error';console.error('工位角色：',e);});
  return (s,t,amp)=>{
    c.setTransform(1,0,0,1,0,0);c.drawImage(back,0,0);c.setTransform(kx,0,0,ky,dx*kx,dy*ky);c.lineJoin='round';c.lineCap='round';
    const rig=advance(t,s);
    if(loaded&&classic){const hat=userHat||/钢盆|锅盖/.test(s.working?.text||s.display?.question||'');avatar.draw(t,amp,rig,hat);
      avatar.paint(c);canvas.dataset.lip=(amp*1.35).toFixed(3);}
    else if(loaded){avatar.draw(t,amp,rig);avatar.body(c);canvas.dataset.pose=avatar.mode;
      canvas.dataset.lip=avatar.mouth.toFixed(3);canvas.dataset.smile=avatar.smile.toFixed(3);}
    else {rounded(c,202,437,310,47,14,'rgba(16,26,50,.68)');txt(c,issue?'角色素材未就绪':'大肥鱼正在入座…',357,466,14,'#eff5fc',620,cn,'center');}
    c.setTransform(1,0,0,1,0,0);c.drawImage(front,0,0);
    c.setTransform(kx,0,0,ky,dx*kx,dy*ky);atMonitor(c,classic,ctx=>terminal(ctx,rig,t));
    if(classic){keyboard(c,rig);if(loaded)avatar.hands(c,rig);}else if(loaded)avatar.foreground(c);
    canvas.dataset.beat=rig.beat;canvas.dataset.desk=rig.mode;canvas.dataset.typed=String(rig.count);canvas.dataset.pressed=String(rig.next)+':'+rig.press.toFixed(2);
    canvas.dataset.source=rig.files[rig.file]?.name||'';canvas.dataset.cursor=rig.row+':'+rig.col;
    c.setTransform(kx,0,0,ky,cardInset*kx,cardInset*ky);
    const cardWidth=viewW-2*cardInset;
    s.review=rig.mode==='review';header(c,s,cardWidth,cardInset,rig.mode);
    conversation(c,s,cardWidth,cardHeight+cardInset);
  };
}
