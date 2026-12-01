import {makeAvatar,HAND} from './avatar.js';
const W=540,H=960,cn='"PingFang SC","Microsoft YaHei",sans-serif',en='"Avenir Next",system-ui,sans-serif',mono='"SF Mono",Menlo,monospace';
function rounded(c,x,y,w,h,r,fill,stroke,l=1){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=l;c.stroke();}}
function shape(c,d,fill,stroke,l=1){const p=new Path2D(d);if(fill){c.fillStyle=fill;c.fill(p);}if(stroke){c.strokeStyle=stroke;c.lineWidth=l;c.stroke(p);}}
function line(c,x,y,ex,ey,col,w=1){c.beginPath();c.moveTo(x,y);c.lineTo(ex,ey);c.strokeStyle=col;c.lineWidth=w;c.stroke();}
function dot(c,x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();}
function txt(c,s,x,y,size,color,weight=600,font=cn,align='left'){c.font=weight+' '+size+'px '+font;c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=color;c.fillText(s,x,y);}
function grad(c,x,y,ex,ey,stops){const g=c.createLinearGradient(x,y,ex,ey);for(const [v,col]of stops)g.addColorStop(v,col);return g;}
function fit(c,str,max,n=1){let a=[],s='';for(const ch of String(str||'')){if(s&&c.measureText(s+ch).width>max){a.push(s);s=ch;}else s+=ch;}if(s)a.push(s);if(a.length>n){a=a.slice(0,n);let k=a.pop();while(k&&c.measureText(k+'…').width>max)k=Array.from(k).slice(0,-1).join('');a.push(k+'…');}return a;}
function meter(c,x,y,t,amp,live,color){for(let i=0;i<5;i++){const h=live?4+Math.abs(Math.sin(t*8+i*.84))*(5+amp*12):4+(i%3)*2;rounded(c,x+i*5,y-h/2,2.7,h,1.3,color);}}
const staticCanvas=(w,h)=>{const v=document.createElement('canvas');v.width=w*2;v.height=h*2;const ctx=v.getContext('2d');ctx.scale(2,2);ctx.lineCap='round';ctx.lineJoin='round';return [v,ctx];};
function desk(c){
  c.fillStyle=grad(c,0,635,0,675,[[0,'#c3c8d0'],[.28,'#ffefda'],[.7,'#e5d1b9'],[1,'#ceb398']]);c.fillRect(0,635,W,40);
  c.fillStyle=grad(c,0,674,36,960,[[0,'#ddb795'],[.12,'#d5af90'],[.80,'#bb926f'],[1,'#a88065']]);c.fillRect(0,674,W,286);
  line(c,0,636,540,636,'#a7a6b3',2);line(c,0,641,540,641,'#fff4df',2);
  line(c,0,674,540,674,'#9d7f72',2.4);line(c,0,680,540,680,'#f2cca4',1.3);
  for(let i=0;i<24;i++){const y=686+i*12.9;c.beginPath();c.moveTo(-8,y);c.bezierCurveTo(130,y-8+(i%4)*4,260,y+11,550,y-3);c.strokeStyle=i%3?'rgba(255,235,204,.075)':'rgba(103,67,53,.075)';c.lineWidth=i%4===0?1.2:.7;c.stroke();}
  for(const x of [14,526])for(const y of [690,944]){dot(c,x,y,2.7,'#a57f66');line(c,x-1.1,y+.7,x+1.1,y-.7,'#6e6158',.65);}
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
  const d={files,file:0,sheet:0,row:0,col:0,eof:false,mode:'type',beat:'work',count:0,elapsed:0,span:.2,scroll:0,press:0,next:0,breaking:false,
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
    const mode=scene.speaking?'reply':scene.working?'read':d.eof||!key?'review':'type';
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
function terminal(c,d,t){
  c.save();c.translate(12,461);c.transform(.98,.045,0,1,0,0);
  const doc=d.files[d.file];rounded(c,30,8,150,10,1,'#29334a');txt(c,doc?.name||'workbench',37,16,7.2,'#d7e4f8',600,mono);
  c.save();c.beginPath();c.rect(7,20,185,99);c.clip();const lh=10.6,yr=29,first=Math.max(0,d.row-8);
  if(doc)for(let n=first>0&&d.scroll>0?first-1:first;n<=d.row;n++){
    const row=doc.rows[n],active=n===d.row,l=active?Array.from(row.text).slice(0,d.col).join(''):row.text,y=yr+(n-first+(first?d.scroll:0))*lh;
    if(active)rounded(c,7,y-7.6,185,lh,0,'#293654');
    txt(c,row.part?'·':String(row.line),20,y,6.2,'#92a2c2',500,mono,'right');
    let x=25;const tokens=l.match(/\/\/.*|"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|\w+|\s+|./gu)||[];
    for(const token of tokens){const color=token.startsWith('//')?'#9bba9f':/^["']/.test(token)?'#efd396':/^(?:const|function|if|let|await|return|else|new|for|of|export|import|from|async)$/.test(token)?'#e5b8ff':/^\d/.test(token)?'#f6bfa3':/[().;{}]/.test(token)?'#b1bbd3':'#afe1e4';txt(c,token,x,y,8.05,color,550,mono);x+=c.measureText(token).width;}
    if(active&&!d.eof&&(d.press>.12||t%1<.56))rounded(c,Math.min(187,x+.7),y-6.9,1.5,7.8,.75,'#ffe69f');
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
function chip(c,x,y,w,label,real){rounded(c,x,y,w,31,15,'rgba(13,24,57,.82)','rgba(174,207,243,.52)',1);dot(c,x+14,y+15.5,3.8,real?'#8ce9b7':'#ffab9c');txt(c,label,x+25,y+21,13,'#f4f5ff',680);}
function header(c,s,t){
  c.fillStyle=grad(c,0,0,0,239,[[0,'rgba(13,19,49,.72)'],[.63,'rgba(15,29,62,.32)'],[1,'rgba(26,45,75,0)']]);c.fillRect(0,0,W,239);
  chip(c,28,27,92,s.phase==='local'?'本地试播':s.phase==='watching'?'抖音弹幕':'等待接入',s.phase==='watching');
  txt(c,'AI  虚拟主播',510,48,12,'#e5f1ff',630,cn,'right');
  c.save();c.shadowColor='#122044';c.shadowBlur=7;c.shadowOffsetY=1.4;txt(c,'大肥鱼的摸鱼工位',27,110,36,'#fff4e7',800);c.restore();
  txt(c,'W H A L E   D E S K   /   N o . 0 1',30,135,11,'#c6e5f8',650,en);
  const active=s.speaking,lab=active?'正在回弹幕':s.working?'正在读弹幕':s.review?'正在看代码':'正在敲代码';
  rounded(c,29,158,116,31,15,active?'#f8c1bc':'#b6e4ce');dot(c,46,174,3.3,active?'#a95964':'#438a76');
  txt(c,lab,56,179,14,'#244752',720);if(active)meter(c,161,174,t,1,true,'#eff8ff');
}
let previousLayout=null;
function bubbleLayout(c,full){
  if(previousLayout?.full===full)return previousLayout;
  let size=27,lines,lh;
  for(;;){c.font='700 '+size+'px '+cn;lines=fit(c,full,439,6);lh=size*1.28;if(lh*lines.length<80||size<=18.5)break;size-=.5;}
  return previousLayout={full,size,lines:lines.slice(0,4),lh};
}
function bubble(c,s,t,amp){
  const active=s.speaking&&s.display,w=!active&&s.working,d=w?null:s.display;
  const from=d?.user||w?.user,q=d?.question||w?.text,answer=d?.answer||(w?'嗯，我看到这条弹幕啦……':'我在工位啦。今天想跟我聊什么？');
  const x=28,y=705,width=484,h=179;
  c.save();c.shadowColor='rgba(58,38,52,.23)';c.shadowBlur=15;c.shadowOffsetY=4;
  rounded(c,x,y,width,h,20,'#fffbf2');c.restore();
  shape(c,'M347 707 L366 686 Q368 683 369 686 L376 707Z','#fffbf2','#958584',1.3);
  rounded(c,x,y,width,h,20,'#fffbf2','#9a8989',1.3);line(c,350,705.3,373,705.3,'#fffbf2',3);
  const nick=from?'@'+from:'听众来信';c.font='650 13px '+cn;const nickText=fit(c,nick,122)[0],cw=Math.ceil(c.measureText(nickText).width)+20;
  rounded(c,47,y+19,cw,23,10,'#e3ecf6');txt(c,nickText,57,y+35,13,'#425780',670);
  c.font='550 16px '+cn;txt(c,fit(c,q||'在听，等你发弹幕',434-cw)[0],55+cw,y+36,16,'#55647e',560);
  line(c,47,y+54,490,y+54,'#dbe0e7',1);dot(c,51,y+74,3.3,'#f39791');
  txt(c,active?'大肥鱼娘  /  正在说':w?'大肥鱼娘  /  正在想':d?'大肥鱼娘  /  刚刚说':'大肥鱼娘',62,y+79,13,'#926074',700);
  meter(c,459,y+73,t,amp,active,active?'#d97d98':'#a7b5c9');
  // Lay out the final sentence once: line breaks and font size never jump as it appears.
  const page=bubbleLayout(c,answer),visible=d?s.caption:answer;let remaining=visible.length;
  for(let i=0;i<page.lines.length&&remaining>0;i++){
    const line=page.lines[i],slice=line.slice(0,remaining);
    txt(c,slice,48,y+112+i*page.lh,page.size,'#283554',700);remaining-=line.length;
    if(remaining<=0&&active&&visible!==answer&&Math.floor(t*3.3)%2===0){
      const pos=48+c.measureText(slice).width+3;rounded(c,pos,y+114+i*page.lh-page.size*.68,2,page.size*.64,1,'#d49798');
    }
  }
}
function footer(c){
  line(c,28,910,512,910,'rgba(97,70,65,.29)',1);txt(c,'WHALE  DESK',30,934,11,'#574953',730,en);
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
  canvas.width=W*2;canvas.height=H*2;const c=canvas.getContext('2d',{alpha:false});const [back,b]=staticCanvas(W,H),[front,f]=staticCanvas(W,H);
  let avatar,issue='',loaded=false;const advance=openDesk();
  function paintBackground(img){b.fillStyle='#253e70';b.fillRect(0,0,W,H);if(img){const sc=Math.max(W/img.width,H/img.height);b.drawImage(img,(W-img.width*sc)/2,(H-img.height*sc)/2,img.width*sc,img.height*sc);}}
  paintBackground();const pic=new Image();pic.onload=()=>{paintBackground(pic);canvas.dataset.scene='ready';};pic.onerror=()=>{canvas.dataset.scene='failed';};pic.src='/assets/studio.webp';
  desk(f);atMonitor(f,classic,monitor);mug(f);footer(f);
  const actor=classic?classicAvatar():import('./work-whale.js').then(({makeWorkWhale})=>makeWorkWhale());
  actor.then(a=>{avatar=a;loaded=true;canvas.dataset.actor=classic?'small-cubism':'work-whale';canvas.dataset.model='ready';})
    .catch(e=>{issue=e.message;canvas.dataset.model='error';console.error('工位角色：',e);});
  return (s,t,amp)=>{
    c.setTransform(1,0,0,1,0,0);c.drawImage(back,0,0);c.setTransform(2,0,0,2,0,0);c.lineJoin='round';c.lineCap='round';
    const rig=advance(t,s);
    if(loaded&&classic){const hat=userHat||/钢盆|锅盖/.test(s.working?.text||s.display?.question||'');avatar.draw(t,amp,rig,hat);
      avatar.paint(c);canvas.dataset.lip=(amp*1.35).toFixed(3);}
    else if(loaded){avatar.draw(t,amp,rig);avatar.body(c);canvas.dataset.pose=avatar.mode;
      canvas.dataset.lip=avatar.mouth.toFixed(3);canvas.dataset.smile=avatar.smile.toFixed(3);}
    else {rounded(c,202,437,310,47,14,'rgba(16,26,50,.68)');txt(c,issue?(classic?'模型未就绪，请运行 npm run setup':'素材未就绪，请运行 npm run setup:actor'):'大肥鱼娘正在入座…',357,466,14,'#eff5fc',620,cn,'center');}
    c.drawImage(front,0,0,W,H);atMonitor(c,classic,ctx=>terminal(ctx,rig,t));
    if(classic){keyboard(c,rig);if(loaded)avatar.hands(c,rig);}else if(loaded)avatar.foreground(c);
    canvas.dataset.beat=rig.beat;canvas.dataset.desk=rig.mode;canvas.dataset.typed=String(rig.count);canvas.dataset.pressed=String(rig.next)+':'+rig.press.toFixed(2);
    canvas.dataset.source=rig.files[rig.file]?.name||'';canvas.dataset.cursor=rig.row+':'+rig.col;
    s.review=rig.mode==='review';header(c,s,t);bubble(c,s,t,amp);
  };
}
