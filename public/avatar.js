// Articulated sleeves use the original Cubism fabric, shoulder anchors and cuff colours.
const limbs=[
  {ids:['ArtMesh85','ArtMesh86','ArtMesh87'],s:[373,415],seam:[321,546.8],side:-1},
  {ids:['ArtMesh88','ArtMesh89','ArtMesh90'],s:[481,415],seam:[540,546.8],side:1},
];
// Stage-space pose: sink her into the chair so the table supports her elbows.
const seatHeight=241;
const unit=x=>Math.max(0,Math.min(1,x)),ease=x=>(x=unit(x),x*x*(3-2*x));
const mix=(a,b,t)=>a+(b-a)*t;
// Screen-left is HER right hand. In either hand's frame +x is towards her
// opposite thumb, +y is out over the keys. Knuckles, pads and art share a rig.
export const HAND=[
  {joint:[-6.7,7.3],pad:[-8.7,14.2],radius:2.62},
  {joint:[-3.1,8.3],pad:[-3.1,17.1],radius:2.93},
  {joint:[ 2.1,8.1],pad:[ 2.8,18.8],radius:3.00},
  {joint:[ 6.8,7.0],pad:[ 8.8,17.4],radius:2.91},
  {joint:[ 7.4,2.6],pad:[11.8,10.6],radius:2.65},
];
function handInk(c,h,side){
  const fingers=h.fingers,th=fingers[4];
  c.save();c.translate(h.x,h.y);c.scale(side,1);c.rotate(h.roll);c.lineJoin='round';c.lineCap='round';
  // The thumb rests on the far side of the hand. Paint it behind the mound
  // of knuckles: a small pad peeks out, rather than a fifth splayed spike.
  const thumb=new Path2D();thumb.moveTo(3.2,-3.5);
  thumb.bezierCurveTo(7.9,-2.4,th.x+1.5,th.y-7.1,th.x+2.1,th.y-3.05);
  thumb.bezierCurveTo(th.x+2.37,th.y-1.25,th.x+1.12,th.y,th.x,th.y);
  thumb.bezierCurveTo(th.x-1.6,th.y,th.x-2.55,th.y-1.48,th.x-3.15,th.y-2.1);
  thumb.quadraticCurveTo(7.1,8.4,4.2,7.5);thumb.closePath();
  const back=new Path2D(),webs=[];
  back.moveTo(-6.55,-5.9);back.bezierCurveTo(-5.9,-.9,-9.7,2.05,-9.36,7.35);
  let start=[-9.36,7.35];
  for(let i=0;i<4;i++){
    const f=fingers[i],kn=HAND[i].joint,x=f.x,y=f.y;
    // Preserve the narrow valleys when a neighbouring pad reaches sideways.
    const gap=Math.min(i?x-fingers[i-1].x:Infinity,i<3?fingers[i+1].x-x:Infinity);
    const r=Math.min(HAND[i].radius,.49*gap);
    back.bezierCurveTo(mix(start[0],kn[0]-r,.5),start[1]+.65,
      x-r*1.08,y-3.2-f.curl*.45,x-r*.95,y-1.92);
    back.bezierCurveTo(x-r*.82,y-.59,x-r*.39,y,x,y);
    back.bezierCurveTo(x+r*.48,y,x+r*.93,y-.59,x+r*.95,y-1.63);
    if(i<3){
      const n=fingers[i+1],wx=mix(x,n.x,.51),wy=Math.min(y,n.y)-2.05;
      back.quadraticCurveTo(x+r,wy+.34,wx,wy);webs.push([wx,wy]);start=[wx,wy];
    }else{
      back.bezierCurveTo(x+r*.98,y-4.35,10.98,9.05,10.37,6.65);
      back.bezierCurveTo(10.3,3.55,6.85,1.25,5.9,-5.9);
    }
  }back.closePath();
  c.save();c.translate(.42,1.5);c.fillStyle='rgba(41,43,65,.17)';c.fill(thumb);c.fill(back);c.restore();
  const tg=c.createLinearGradient(5,1,13,12);tg.addColorStop(0,'#efc6b6');tg.addColorStop(.62,'#ffe8d6');tg.addColorStop(1,'#e6b7ab');
  c.strokeStyle='#574452';c.lineWidth=1.55;c.stroke(thumb);c.stroke(back);c.fillStyle=tg;c.fill(thumb);
  const skin=c.createLinearGradient(-2,-2,2,20);
  for(const [s,col] of [[0,'#e7bfb1'],[.20,'#fae4d2'],[.46,'#fff2e2'],[.70,'#ffe9d7'],[.84,'#f7d8c8'],[1,'#edbeaf']])skin.addColorStop(s,col);
  c.fillStyle=skin;c.fill(back);
  c.save();c.clip(back);
  const top=c.createRadialGradient(.4,5.9,1,.4,5.9,11);top.addColorStop(0,'rgba(255,252,236,.84)');top.addColorStop(1,'rgba(255,250,236,0)');
  c.fillStyle=top;c.fillRect(-12,-5,25,23);
  for(const [i,[wx,wy]] of webs.entries()){
    const f=fingers[i];c.strokeStyle='rgba(168,119,116,.67)';c.lineWidth=.59;
    c.beginPath();c.moveTo(wx,wy+.35);c.bezierCurveTo(wx+.15,wy-1.08,wx-.27,wy-2.20,mix(wx,HAND[i].joint[0]+2.4,.41),wy-2.9-.65*f.curl);c.stroke();
  }
  c.strokeStyle='rgba(168,119,116,.60)';c.lineWidth=.64;c.beginPath();c.moveTo(10.4,8.5);
  c.quadraticCurveTo(10.85,7.35,10.5,6.28);c.stroke();
  for(let i=0;i<4;i++){
    const f=fingers[i],r=HAND[i].radius;
    // Rounded dorsal knuckle and small nail over the tucked tip (no palm lines).
    const kn=c.createRadialGradient(f.x-.36,f.y-4.45,0,f.x-.36,f.y-4.45,3.45);
    kn.addColorStop(0,'rgba(255,249,232,.85)');kn.addColorStop(1,'rgba(255,240,225,0)');
    c.fillStyle=kn;c.fillRect(f.x-4.2,f.y-8,8.4,8);
    c.fillStyle='rgba(222,155,144,.32)';c.beginPath();c.ellipse(f.x+.05,f.y-1.26,r*.51,.77,-.12,0,Math.PI*2);c.fill();
    c.fillStyle='rgba(255,246,232,.9)';c.beginPath();c.ellipse(f.x-.16,f.y-1.59,r*.34,.44,-.12,0,Math.PI*2);c.fill();
  }
  c.restore();c.restore();
}
// One uninterrupted strip of cloth from the armhole to the cuff, drawn at
// the original sleeve's Cubism depth. The skin ships separate hanging-arm
// paintings; rotating their already inked edges made a cut across each elbow.
function installArmRig(P,model,limbs,seat,app){
  const im=model.internalModel,core=im.coreModel;
  const mat=model.worldTransform.clone().append(im.localTransform).append(new P.Matrix(im.pixelsPerUnit,0,0,-im.pixelsPerUnit,im.originalWidth/2,im.originalHeight/2));
  const inv=mat.clone().invert(),baseVerts=core.getDrawableVertices.bind(core);
  const toView=(x,y)=>[mat.a*x+mat.c*y+mat.tx,mat.b*x+mat.d*y+mat.ty];
  const positions=raw=>Array.from({length:raw.length/2},(_,i)=>toView(raw[2*i],raw[2*i+1]));
  const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  const toward=(a,b)=>{const n=dist(a,b)||1;return [(b[0]-a[0])/n,(b[1]-a[1])/n];};
  const add=(p,v,k)=>[p[0]+v[0]*k,p[1]+v[1]*k],normal=v=>[-v[1],v[0]];
  const rotate=(v,a)=>[v[0]*Math.cos(a)-v[1]*Math.sin(a),v[0]*Math.sin(a)+v[1]*Math.cos(a)];
  const vis=core.getDrawableDynamicFlagIsVisible.bind(core);
  const strips=new Map(),hidden=new Set(),arms=[];
  // Read the ORIGINAL fabric and trim once, isolated in its original draw
  // order. Keep its cuff, gold braid and highlights. Across the elbow only,
  // blend neighbouring cloth instead of baking the ends of two cut layers.
  function fabric(spec,ids){
    const cv=document.createElement('canvas');cv.width=cv.height=app.view.width;const ctx=cv.getContext('2d');
    try{core.getDrawableDynamicFlagIsVisible=i=>ids.includes(i)&&vis(i);app.renderer.render(app.stage);ctx.drawImage(app.view,0,0);}
    finally{core.getDrawableDynamicFlagIsVisible=vis;}
    const src=ctx.getImageData(0,0,cv.width,cv.height).data,dir=toward(spec.s,spec.seam),n=normal(dir);
    const top=add(spec.s,dir,-17),end=add(spec.seam,dir,-.60),w=96,h=256;
    const tex=document.createElement('canvas');tex.width=w;tex.height=h;
    const c=tex.getContext('2d'),im=c.createImageData(w,h),out=im.data;
    const pixel=(cx,cy,t)=>(Math.round(cy+n[1]*t)*cv.width+Math.round(cx+n[0]*t))*4;
    for(let y=0;y<h;y++){
      const t=y/(h-1),cx=mix(top[0],end[0],t),cy=mix(top[1],end[1],t);
      let lo=64,hi=-64;
      for(let k=-54;k<=54;k+=.5){if(src[pixel(cx,cy,k)+3]>150){lo=Math.min(lo,k);hi=Math.max(hi,k);}}
      for(let x=0;x<w;x++){
        const j=(y*w+x)*4,p=pixel(cx,cy,mix(lo+.38,hi-.38,x/(w-1)));
        for(let k=0;k<3;k++)out[j+k]=hi>lo?src[p+k]:[38,47,94][k];
        out[j+3]=255;
      }
    }
    const orig=out.slice();
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const t=y/(h-1),u=x/(w-1),blend=ease((t-.26)/.15)*(1-ease((t-.65)/.13));
      const edge=ease((.043-Math.min(u,1-u))/.03)*.70;
      for(let k=0;k<3;k++){
        const at=r=>orig[(Math.round(r*(h-1))*w+x)*4+k],j=(y*w+x)*4+k;
        const clean=mix(at(.25),at(.765),ease((t-.25)/.515));
        out[j]=mix(mix(orig[j],clean,blend),[20,24,46][k],edge);
      }
    }
    c.putImageData(im,0,0);c.save();if(spec.side>0){c.translate(w,0);c.scale(-1,1);}
    // A short tapered crease on the INSIDE of the bend; the outer elbow is round.
    c.scale(w,h);
    const gleam=c.createLinearGradient(0,.13,0,.78);gleam.addColorStop(0,'rgba(95,112,171,0)');gleam.addColorStop(.48,'rgba(95,112,171,.14)');gleam.addColorStop(1,'rgba(95,112,171,0)');
    c.fillStyle=gleam;c.beginPath();c.moveTo(.73,.14);c.bezierCurveTo(.93,.37,.80,.59,.72,.77);
    c.bezierCurveTo(.78,.54,.65,.33,.73,.14);c.fill();
    c.fillStyle='rgba(15,20,49,.54)';c.beginPath();c.moveTo(.018,.558);
    c.bezierCurveTo(.092,.557,.21,.592,.34,.593);c.bezierCurveTo(.19,.601,.09,.58,.018,.582);c.closePath();c.fill();
    c.fillStyle='rgba(73,83,137,.30)';c.beginPath();c.moveTo(.03,.584);c.quadraticCurveTo(.14,.586,.25,.601);
    c.quadraticCurveTo(.13,.597,.03,.596);c.closePath();c.fill();c.restore();
    const slot=model.textures.length;model.textures.push(P.Texture.from(tex));return slot;
  }
  function landmark(points,indices,target){
    let best=-Infinity,ids,weights;const [x,y]=target;
    for(let k=0;k<indices.length;k+=3){
      const ix=[indices[k],indices[k+1],indices[k+2]],[a,b,c]=ix.map(i=>points[i]);
      const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(den)<1e-7)continue;
      const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/den,v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/den;
      const w=1-u-v,score=Math.min(u,v,w);if(score>best){best=score;ids=ix;weights=[u,v,w];}
    }
    return raw=>{let x=0,y=0;for(let k=0;k<3;k++){x+=raw[2*ids[k]]*weights[k];y+=raw[2*ids[k]+1]*weights[k];}return toView(x,y);};
  }
  const rows=40,cols=3;
  for(const spec of limbs){
    const ids=spec.ids.map(id=>core.getDrawableIndex(id));if(ids.includes(-1))throw Error('缺少袖子曲面');
    const index=ids[0],track=landmark(positions(baseVerts(index)),core.getDrawableVertexIndices(index),spec.s);
    const uv=new Float32Array((rows+1)*(cols+1)*2),out=new Float32Array(uv.length),idx=[];
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const v=j*(cols+1)+i;uv[v*2]=i/cols;uv[v*2+1]=1-j/rows;
      if(i<cols&&j<rows){const next=v+cols+1;idx.push(v,next,v+1,v+1,next,next+1);}
    }
    const arm={spec,index,track,uv,out,idx:Uint16Array.from(idx),texture:fabric(spec,ids)};
    strips.set(index,arm);arms.push(arm);hidden.add(ids[1]);hidden.add(ids[2]);
  }
  const widths=[[0,4.6],[.10,11.4],[.24,14.5],[.43,12.8],[.64,13.7],[.80,12.6],[.90,10.2],[1,8.7]];
  const width=t=>{let k=1;while(k<widths.length-1&&t>widths[k][0])k++;
    const [a,x]=widths[k-1],[b,y]=widths[k];return mix(x,y,ease((t-a)/(b-a)));};
  const lipIndex=core.getDrawableIndex('ArtMesh42');
  let posedHands,frontFold;
  function pose(d){
    posedHands=d.hands;frontFold=null;
    const lift=d.chin;
    if(lift){
      // Track the posed lip in stage space. The same wrist goes to both the
      // fabric mesh and the palm painter; no spare hand stays at the keyboard.
      const lip=positions(baseVerts(lipIndex)),xs=lip.map(p=>p[0]),ys=lip.map(p=>p[1]);
      const cx=seat.x+seat.scale*(Math.min(...xs)+Math.max(...xs))/2;
      const cy=seat.y+seat.scale*(Math.min(...ys)+Math.max(...ys))/2,h=d.hands[1];
      const hand={...h,x:mix(h.x,cx+24,lift)+4*Math.sin(lift*Math.PI),y:mix(h.y,cy+28,lift),
        roll:mix(h.roll,-2.65,lift),fingers:h.fingers.map(f=>({...f,y:mix(f.y,f.y*.62,lift),curl:mix(f.curl,.85,lift)}))};
      posedHands=[d.hands[0],hand];
    }
    for(const [side,arm] of arms.entries()){
      const h=posedHands[side],v=arm.track(baseVerts(arm.index)),s=[seat.x+seat.scale*v[0],seat.y+seat.scale*v[1]];
      const rest=d.hands[side],travel=rest.x-(side?385:314),w=[h.x,h.y];
      const e=[(side?411:272)+travel*.42,Math.min(617+(side?-1.6:0)+travel*arm.spec.side*.045,rest.y-15)];
      if(side&&lift){e[0]=mix(e[0],s[0]+27,lift);e[1]=mix(e[1],s[1]+33,lift);}
      const a=toward(s,e),b=toward(e,w),root=add(s,a,-12),na=normal(a);
      // A circular fillet joins both bones tangentially. Bound the inner
      // radius by the available forearm length so neither rail ever folds back.
      const angle=Math.atan2(a[0]*b[1]-a[1]*b[0],a[0]*b[0]+a[1]*b[1]),sign=Math.sign(angle)||1;
      const tu=Math.max(.001,Math.tan(Math.abs(angle)/2)),l1=dist(root,e),l2=dist(e,w);
      const radius=Math.min(26,l1*.62/tu,l2*.76/tu),trim=radius*tu,pre=l1-trim,arc=radius*Math.abs(angle),length=pre+arc+l2-trim;
      const start=add(e,a,-trim),centre=add(start,na,sign*radius),end=add(e,b,trim);
      const wristAngle=Math.atan2(Math.cos(h.roll),arm.spec.side*Math.sin(h.roll));
      const twist=Math.max(-.39,Math.min(.39,wristAngle-Math.atan2(b[1],b[0])));
      const rails=side&&lift?[[],[]]:null;
      for(let j=0;j<=rows;j++){
        const t=j/rows,l=t*length;let p,tangent;
        if(l<pre){p=add(root,a,l);tangent=a;}
        else if(l<pre+arc){tangent=rotate(a,sign*(l-pre)/radius);p=add(centre,normal(tangent),-sign*radius);}
        else{p=add(end,b,l-pre-arc);tangent=b;}
        const n=normal(rotate(tangent,twist*ease((t-.84)/.16))),w0=width(t);
        const near=ease((l-pre+9)/9)*(1-ease((l-pre-arc)/9));
        const inner=mix(w0,Math.min(w0,radius*.73),near);
        for(let i=0;i<=cols;i++){
          const f=i/cols*2-1,k=f*(f*sign>0?inner:w0);
          const posX=p[0]+n[0]*k,posY=p[1]+n[1]*k;
          if(rails&&l>pre*.65&&(i===0||i===cols))rails[Number(i>0)].push([posX,posY]);
          const x=(posX-seat.x)/seat.scale,y=(posY-seat.y)/seat.scale,at=(j*(cols+1)+i)*2;
          arm.out[at]=inv.a*x+inv.c*y+inv.tx;arm.out[at+1]=inv.b*x+inv.d*y+inv.ty;
        }
      }
      if(rails){
        const [first,...outline]=rails[0].concat(rails[1].reverse());
        frontFold=new Path2D();frontFold.moveTo(...first);for(const p of outline)frontFold.lineTo(...p);frontFold.closePath();
      }
    }
  }
  core.getDrawableVertices=i=>strips.get(i)?.out??baseVerts(i);
  for(const [method,access]of Object.entries({getDrawableVertexCount:s=>s.out.length/2,getDrawableVertexIndexCount:s=>s.idx.length,
    getDrawableVertexIndices:s=>s.idx,getDrawableVertexUvs:s=>s.uv,getDrawableTextureIndices:s=>s.texture,getDrawableCulling:()=>false})){
    const original=core[method].bind(core);core[method]=i=>strips.has(i)?access(strips.get(i)):original(i);
  }
  // Put the whole sleeve in front of the waist but behind BOTH shoulder
  // frills. Moving whole draw slots preserves occlusion without a screen-y
  // cutoff through the elbow. Preserve the relative order of all other art.
  const sourceOrder=core.getDrawableRenderOrders.bind(core),order=sourceOrder().slice();
  const trims=['ArtMesh63','ArtMesh64'].map(id=>core.getDrawableIndex(id));
  core.getDrawableRenderOrders=()=>{
    const src=sourceOrder(),pivot=Math.min(src[trims[0]],src[trims[1]]),a=src[arms[0].index],b=src[arms[1].index];
    for(let i=0;i<src.length;i++){const k=src[i];order[i]=k-(a<k)-(b<k)+(k>=pivot?2:0);}
    const at=pivot-(a<pivot)-(b<pivot);order[arms[0].index]=at+(a>b);order[arms[1].index]=at+(b>a);
    return order;
  };
  let foreground=false,desk;
  core.getDrawableDynamicFlagIsVisible=i=>!hidden.has(i)&&(!foreground||strips.has(i))&&vis(i);
  const draw=im.draw.bind(im);im.draw=gl=>{if(!foreground&&desk)pose(desk);return draw(gl);};
  return {set(d){desk=d;},get hands(){return posedHands;},get frontFold(){return frontFold;},
    front(render){foreground=true;try{render();}finally{foreground=false;}}};
}
// The desk clock still controls the hands. Its look-up/rest beats now read
// as a grin and a happy exhale, not a plea and a sigh.
const faceBeat={work:'type',peek:'beam',sigh:'afterglow',read:'listen',reply:'chat',review:'rest',break:'sneak',scan:'scan',think:'think',thinking:'thinking',doze:'doze'};
// eyelids L/R, gaze X/Y, head X/Y/Z, shoulders, mouth form, silent opening,
// native smile-eye blend and cheek puff. All resting mouths turn up.
const acting={
  type:      [.95,.92,-.47,-.23,-8,-3, 2, .8,.86,.16,.38,.11],
  beam:      [0,0,     .10,.19,  3, 6,-8,-2,1.0,.86,1.0,.22],
  afterglow: [.82,.85,-.26,.03, -3, 1,-3, 0,.94,.29,.67,.13],
  listen:    [.96,.94,-.58,.19,-10, 2,-4,-1,.91,.20,.51,.10],
  chat:      [.88,.91, .12,.16,  4, 4,-5,-1,.97,  0,.63,.13],
  rest:      [.91,.94,-.37,.03, -4, 2, 3, 1,.89,.19,.47,.11],
  sneak:     [.84,.91,-.85,-.06,-12,1, 4, 0,.96,.18,.56,.14],
  scan:      [.78,.80,-.85,-.20,-10,-3, 1,-1,.86,.08,.34,.08],
  think:     [.99,.99, .50,.70,   4, 7,-9,-1,.95,.10,.47,.19],
  thinking:  [.51,.76, .82,.54,   2, 1, 0, 0,.19,  0,.16,.36],
  doze:      [0,0,     -.12,-.4, -2,-3, 5, 1,.94,.04,.55,.09],
};
const smilePose=(pose,strength)=>{
  for(let i=0;i<pose.length;i++)pose[i]=mix(pose[i],acting.beam[i],strength);
};
const pulse=(age,start,rise,hold,fall)=>ease((age-start)/rise)*(1-ease((age-start-rise-hold)/fall));

// Retain the native lash ink, eyelid masks, lips and tongue. The stock closed
// eye is almost a straight line: lift the middle of the *whole* closed-eye
// group as one arc in head-local axes. Open eyes keep their authored shape.
function smileContours(P,model){
  const im=model.internalModel,core=im.coreModel,read=core.getDrawableVertices.bind(core);
  const mat=model.worldTransform.clone().append(im.localTransform).append(new P.Matrix(im.pixelsPerUnit,0,0,-im.pixelsPerUnit,im.originalWidth/2,im.originalHeight/2));
  const inv=mat.clone().invert(),mapped=new Map();
  function group(first,last){
    const g=[];for(let n=first;n<=last;n++){
      const i=core.getDrawableIndex('ArtMesh'+n);if(i<0)continue;
      const out=new Float32Array(read(i).length);g.push({i,out});mapped.set(i,out);
    }return g;
  }
  const eyes=[group(20,28),group(29,38)],mouth=group(42,46);
  const lids=['ArtMesh21','ArtMesh30'].map(id=>core.getDrawableIndex(id));
  const box=indices=>{
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for(const i of indices){const v=read(i);for(let j=0;j<v.length;j+=2){
      const x=mat.a*v[j]+mat.c*v[j+1]+mat.tx,y=mat.b*v[j]+mat.d*v[j+1]+mat.ty;
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    }}return {x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t};
  };
  let pending=true,openL=1,openR=1,joy=0,gap=0,pursed=0;
  function update(){
    const e=lids.map(i=>box([i])),ang=Math.atan2(e[1].y-e[0].y,e[1].x-e[0].x);
    const co=Math.cos(ang),sn=Math.sin(ang),lip=box(mouth.map(m=>m.i));
    function remap(g,center,delta){
      for(const {i,out} of g){const v=read(i);for(let k=0;k<v.length;k+=2){
        const x=mat.a*v[k]+mat.c*v[k+1]+mat.tx-center.x,y=mat.b*v[k]+mat.d*v[k+1]+mat.ty-center.y;
        const [u,z]=delta(x*co+y*sn,-x*sn+y*co),dx=u*co-z*sn,dy=u*sn+z*co;
        out[k]=v[k]+inv.a*dx+inv.c*dy;out[k+1]=v[k+1]+inv.b*dx+inv.d*dy;
      }}
    }
    for(let side=0;side<2;side++){
      const E=e[side],op=side?openR:openL,lift=E.w*.153*joy*ease((.68-op)/.68);
      remap(eyes[side],E,x=>{const u=(x/(E.w*.47))+(side?-.025:.025);
        return [0,-lift*Math.max(0,1-u*u)**1.42];});
    }
    // Widen the corners and deepen the lower bowl when laughing. Scaling the
    // same native shapes does not invent a mouth opening in a silent syllable.
    remap(mouth,lip,(x,y)=>[x*(.07+.27*joy-.52*pursed),y*(.07+.69*joy*gap)+.88*joy*gap]);
    pending=false;
  }
  core.getDrawableVertices=i=>{if(!mapped.has(i))return read(i);if(pending)update();return mapped.get(i);};
  return (l,r,s,g,p)=>{openL=l;openR=r;joy=s;gap=g;pursed=p;pending=true;};
}

// Strengthen just the model's painted cheek tint, using its original UVs,
// transparency, draw order and occlusion under the hair, not circles on top.
function rosyCheeks(P,model){
  const core=model.internalModel.coreModel,i=core.getDrawableIndex('ArtMesh47');
  if(i<0)return ()=>{};
  const texture=core.getDrawableTextureIndices.bind(core),uvs=core.getDrawableVertexUvs.bind(core),opacity=core.getDrawableOpacity.bind(core);
  const image=model.textures[texture(i)].baseTexture.resource.source,uv=uvs(i),W=image.naturalWidth||image.width,H=image.naturalHeight||image.height;
  const xs=[],ys=[];for(let k=0;k<uv.length;k+=2){xs.push(uv[k]*W);ys.push((1-uv[k+1])*H);}
  const l=Math.max(0,Math.floor(Math.min(...xs))-2),t=Math.max(0,Math.floor(Math.min(...ys))-2);
  const w=Math.min(W,Math.ceil(Math.max(...xs))+2)-l,h=Math.min(H,Math.ceil(Math.max(...ys))+2)-t;
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;const c=cv.getContext('2d');
  c.drawImage(image,l,t,w,h,0,0,w,h);const pixels=c.getImageData(0,0,w,h),p=pixels.data;
  for(let k=0;k<p.length;k+=4){
    if(!p[k+3])continue;
    // This mesh includes the surrounding cream skin. Only intensify the
    // existing red pigment; colouring the whole patch leaves two pink polygons.
    const pigment=ease((p[k]-p[k+1]-13)/39)*ease((p[k]-198)/40);
    p[k]+=1.5*pigment;p[k+1]-=13*pigment;p[k+2]+=1.8*pigment;
    // Preserve the artist's edge alpha exactly, including hair-side cutouts.
  }
  c.putImageData(pixels,0,0);const slot=model.textures.length;model.textures.push(P.Texture.from(cv));
  const local=Float32Array.from(uv,(v,k)=>k%2?1-((1-v)*H-t)/h:(v*W-l)/w);
  core.getDrawableTextureIndices=k=>k===i?slot:texture(k);core.getDrawableVertexUvs=k=>k===i?local:uvs(k);
  let gain=.92;core.getDrawableOpacity=k=>opacity(k)*(k===i?gain:1);
  return joy=>{gain=.90+.10*joy;};
}
export async function makeAvatar() {
  const P=window.PIXI,L=P?.live2d?.Live2DModel;if(!L)throw Error('Live2D 渲染器未载入');
  const side=860,view=document.createElement('canvas');
  const app=new P.Application({view,width:side,height:side,resolution:1,autoStart:false,backgroundAlpha:0,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
  const model=await L.from('/skin/small.model3.json',{autoUpdate:false,autoInteract:false,motionPreload:'NONE'});app.stage.addChild(model);const whole=model.getLocalBounds();
  const sc=(side-12)/Math.max(whole.width,whole.height);model.scale.set(sc);model.position.set((side-whole.width*sc)/2-whole.x*sc,(side-whole.height*sc)/2-whole.y*sc);
  const im=model.internalModel,core=im.coreModel,set=(id,v)=>core.setParameterValueById(id,v);
  const seat={x:-2,y:seatHeight,scale:.79},posture={type:.5,beam:-2.0,afterglow:.1,listen:-1.4,chat:-.6,rest:.5,sneak:.3,scan:.2,think:-1.4,thinking:-1.4,doze:1.1};
  const f=[...acting.type],paces=[14,14,14,13,6.2,6.1,5.8,4.9,12,11,12,5];
  let shape,blush;
  let age=0,sink=.5,a=0,t=null,hat=false,voicing=false,chin=0,beat='type',clock=0,blinkAge=2,nextBlink=2.7,blinks=0;
  im.on('beforeModelUpdate',()=>{
    const blink=age=>1-ease(age/.078)*(1-ease((age-.103)/.138));
    const l=f[0]<.024?0:f[0]*blink(blinkAge),r=f[1]<.024?0:f[1]*blink(blinkAge-.012);
    set('ParamEyeLOpen',l);set('ParamEyeROpen',r);
    set('ParamEyeLSmile',f[10]);set('ParamEyeRSmile',f[10]);
    // Native relaxed eyebrows, with no geometry forcing their inner ends up.
    set('ParamBrowLForm',.08+.14*f[10]);set('ParamBrowRForm',.08+.12*f[10]);
    set('CheekPuff',f[11]);set('ParamEyeBallX',f[2]);set('ParamEyeBallY',f[3]);
    const hx=f[4],hy=f[5]+Math.sin(clock*1.64)*.74,hz=f[6],b=f[7];
    set('ParamAngleX2',hx);set('ParamAngleY2',hy);set('ParamAngleZ2',hz);
    set('ParamAngleX',hx);set('ParamAngleY',hy);set('ParamAngleZ',hz);
    set('ParamBodyAngleZ',b);set('ParamBodyAngleY',hy*.37);set('ParamBodyAngleX',hx*.27);
    set('ParamBreath',.5+Math.sin(clock*1.64)*.43);
    // Smile in the cheeks and corners while talking; only the actual audio
    // envelope opens the lips. A silent pause still shuts them completely.
    const opening=voicing?a:f[9];
    set('ParamMouthOpenY',opening);set('JawOpen',opening*.63);set('ParamMouthForm',f[8]);
    set('ParamMouthX',.025);set('Param89',hat?1:0);
    shape?.(l,r,f[10],opening,chin*(voicing?1-ease(a/.2):1));blush?.(f[10]);
  });
  model.update(30);app.renderer.render(app.stage);
  const armRig=installArmRig(P,model,limbs,seat,app);shape=smileContours(P,model);blush=rosyCheeks(P,model);
  const draw=(seconds,amp,desk,wear=false)=>{
    const dt=t===null?1/30:Math.min(.080,Math.max(0,seconds-t));t=seconds;clock+=dt;
    a=unit(amp*1.35);hat=wear;voicing=desk.voicing;chin=desk.chin;
    const next=faceBeat[desk.beat]||faceBeat[desk.mode]||'type';
    if(next!==beat){age=0;beat=next;}
    age+=dt;blinkAge+=dt;nextBlink-=dt;
    if(nextBlink<=0&&beat!=='beam'){blinkAge=0;nextBlink=[4.6,3.55,5.2][blinks++%3];}
    const aim=acting[beat].slice();
    if(desk.giftAction==='heart'){
      smilePose(aim,.85);aim[6]=-12+2*Math.sin(desk.giftProgress*Math.PI*2);
    }else if(desk.giftAction==='flower'){
      const sniff=pulse(desk.giftProgress,.05,.23,.46,.23);
      aim[0]=aim[1]=1-sniff;aim[2]=-.7;aim[4]-=10*sniff;aim[5]-=7*sniff;aim[6]+=8*sniff;
    }else if((beat==='type'||beat==='rest')&&clock<1.55){
      // A warm welcome on opening the stage, then eyes back on the keys.
      smilePose(aim,1-ease((clock-.86)/.64));
    }else if(beat==='beam'){
      // Eyes meet the viewer just before they crinkle; one held smile, not lip flaps.
      const look=1-ease((age-.10)/.23);
      aim[0]=.85*look;aim[1]=.87*look;aim[9]=.84-.39*look+.06*pulse(age,.55,.18,.19,.3);
    }else if(beat==='thinking'){
      aim[2]-=.50*desk.thought.search;
    }else if(beat==='listen'){
      const greet=pulse(age,.17,.22,.50,.36);smilePose(aim,greet);aim[2]+=.20*greet;
    }else if(beat==='chat'){
      const grin=pulse(age,.08,.24,.64,.41);smilePose(aim,grin);aim[5]-=2.9*pulse(age,.23,.21,.05,.32);
    }else if(beat==='sneak'){
      const check=pulse(age%4.8,2.95,.30,.30,.30);aim[2]+=.74*check;aim[3]+=.20*check;aim[4]+=6*check;
    }else if(beat==='scan'){
      const sweep=(1-Math.cos(2*Math.PI*age/1.4))*.5;
      aim[2]+=.56*sweep;aim[4]+=3.5*sweep;
    }else if(beat==='doze'){
      const dip=.5-.5*Math.cos(2*Math.PI*age/1.65);
      aim[5]-=7*dip;aim[6]+=3*dip;
    }else if(beat==='rest'){
      // The source editor can legitimately reach EOF; that shouldn't freeze her face.
      smilePose(aim,pulse(age%9.4,4.2,.32,.96,.44));
    }
    for(let i=0;i<f.length;i++)f[i]=mix(f[i],aim[i],1-Math.exp(-dt*paces[i]));
    sink=mix(sink,posture[beat],1-Math.exp(-dt*4));seat.y=seatHeight+sink;
    armRig.set(desk);model.update(dt*1000);app.renderer.render(app.stage);
  };
  function paint(c){c.drawImage(view,seat.x,seat.y,side*seat.scale,side*seat.scale);}
  // Only the tabletop erases an already-drawn sleeve. Never paste a
  // rectangular foreground strip starting halfway up a visible elbow.
  const palmLayer=document.createElement('canvas'),left=243,top=452,pw=191,ph=672-top;
  palmLayer.width=pw*2;palmLayer.height=ph*2;const palms=palmLayer.getContext('2d');
  function hands(c,d){
    armRig.front(()=>app.renderer.render(app.stage));
    // Only the folded elbow-to-cuff part passes in front of the apron; the
    // armhole stays tucked behind the original white shoulder frill.
    if(armRig.frontFold){c.save();c.clip(armRig.frontFold);c.drawImage(view,seat.x,seat.y,side*seat.scale,side*seat.scale);c.restore();}
    palms.setTransform(1,0,0,1,0,0);palms.clearRect(0,0,pw*2,ph*2);palms.setTransform(2,0,0,2,-2*left,-2*top);
    for(let i=0;i<2;i++)handInk(palms,armRig.hands[i],-limbs[i].side);
    // Hide just the skin behind the painted hem, not the apron behind the arm.
    palms.globalCompositeOperation='destination-out';palms.drawImage(view,seat.x,seat.y,side*seat.scale,side*seat.scale);
    palms.globalCompositeOperation='source-over';c.drawImage(palmLayer,left,top,pw,ph);
    // The tilted back lip of the keyboard extends above the wooden desktop.
    const deskY=635,propBleed=3;
    c.save();c.beginPath();c.rect(left,deskY-propBleed,pw,ph);c.clip();
    c.drawImage(view,seat.x,seat.y,side*seat.scale,side*seat.scale);c.restore();
  }
  return{view,draw,paint,hands};
}
