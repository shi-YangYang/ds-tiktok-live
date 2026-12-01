// Desk actor: the three credited, locally installed yanzwzz animations. The
// laptop, sleeves and paws are one painting; no legacy hands are drawn on it.
const N=360,scale=1.60,left=62,backEdge=635,top=backEdge-252*scale;
const clamp=(x,l=0,h=1)=>Math.max(l,Math.min(h,x));
const ease=x=>(x=clamp(x),x*x*(3-2*x));
const rise=(x,a,b)=>ease((x-a)/(b-a));
const oval=(x,y,cx,cy,rx,ry,b=.23)=>ease((1-((x-cx)/rx)**2-((y-cy)/ry)**2)/b);
// Keep pose geometry in the author's 360-unit coordinates, but composite every
// layer (including the eyes, mouth and hand) at the decoded pixel density.
function surface(w=N,h=N,read=false,px=1){
  const v=document.createElement('canvas');v.width=w*px;v.height=h*px;
  const g=v.getContext('2d',{willReadFrequently:read});g.scale(px,px);return [v,g];
}
function until(v,event,action){
  return new Promise((ok,bad)=>{
    const clean=()=>{clearTimeout(timer);v.removeEventListener(event,done);v.removeEventListener('error',fail)};
    const done=()=>{clean();ok()},fail=()=>{clean();bad(Error('工位素材解码失败：'+event))};
    const timer=setTimeout(fail,9000);v.addEventListener(event,done);v.addEventListener('error',fail);action();
  });
}
async function film(name){
  const r=await fetch('/work-whale/'+name+'.webm?detail=cleanrim2');if(!r.ok)throw Error('工位素材未安装：'+name);
  const url=URL.createObjectURL(await r.blob()),v=document.createElement('video');
  v.playsInline=true;v.muted=true;v.defaultMuted=true;v.preload='auto';
  try{await until(v,'loadeddata',()=>{v.src=url;v.load()});
    if(![N,3*N].includes(v.videoWidth)||v.videoHeight!==v.videoWidth)throw Error('工位素材版本不符');
    return {v,close(){v.pause();v.removeAttribute('src');v.load();URL.revokeObjectURL(url)}};
  }catch(e){v.removeAttribute('src');URL.revokeObjectURL(url);throw e}
}
async function shot(v,time,px){
  await until(v,'seeked',()=>{v.currentTime=time});
  const [plate,g]=surface(N,N,true,px);g.drawImage(v,0,0,N,N);return plate;
}
// Build expression pieces from the chosen character, not vector emoji laid on
// top of her eyes. Both expressions have the same seated head/shoulder anchor.
function faceParts(seat,joy,px){
  const [clean,g]=surface(N,N,true,px);g.drawImage(seat,0,0,N,N);
  const x0=169,y0=194,w=24*px,skin=g.getImageData(x0*px,y0*px,w,11*px),a=skin.data;
  for(let iy=0;iy<11*px;iy++)for(let ix=0;ix<w;ix++){
    const x=x0+(ix+.5)/px-.5,y=y0+(iy+.5)/px-.5,k=4*(iy*w+ix);
    const weight=oval(x,y,180.8,199,8,4.3);if(!weight)continue;
    const lo=4*(iy*w+2*px),hi=4*(iy*w+22*px),ratio=(x-171)/20;
    for(let i=0;i<3;i++)a[k+i]+=(a[lo+i]*(1-ratio)+a[hi+i]*ratio-a[k+i])*weight;
  }
  g.putImageData(skin,x0*px,y0*px);
  const [eyes,e]=surface(91,47,false,px),data=e.createImageData(91*px,47*px),pitch=N*px;
  const j=joy.getContext('2d').getImageData(0,0,pitch,pitch).data;
  for(let iy=0;iy<47*px;iy++)for(let ix=0;ix<91*px;ix++){
    const x=137+(ix+.5)/px-.5,y=157+(iy+.5)/px-.5,side=x<181,tx=side?158:206.6,sx=side?141.5:196.0;
    const weight=oval(x,y,tx,179.3,18.1,16.2,.34);if(!weight)continue;
    const u=clamp((sx+(x-tx)*.98+.5)*px-.5,0,pitch-2),v=clamp((132.7+(y-179.3)*.98+.5)*px-.5,0,pitch-2);
    const X=Math.floor(u),Y=Math.floor(v),fx=u-X,fy=v-Y,k=4*(Y*pitch+X),to=4*(iy*91*px+ix);
    for(let i=0;i<3;i++)data.data[to+i]=(j[k+i]*(1-fx)+j[k+4+i]*fx)*(1-fy)+(j[k+pitch*4+i]*(1-fx)+j[k+pitch*4+4+i]*fx)*fy;
    data.data[to+3]=255*weight;
  }
  e.putImageData(data,0,0);
  const [mouth,m]=surface(34,26,false,px);m.save();
  const contour=new Path2D('M2 3 Q7 3 10 3 Q20 4 26 1 Q30 0 31 4 Q32 14 26 20 Q22 25 15 24 Q7 24 5 17 Q2 12 2 3Z');
  m.clip(contour);m.drawImage(joy,153*px,142*px,34*px,26*px,0,0,34,26);m.restore();
  return {clean,eyes,mouth};
}
// The upstream chroma matte also knocks holes in the painted face. Restore the
// solid interior (not the silhouette) so the aquarium frame cannot show through
// her cheeks or bangs. Clear the small green remnant directly above the laptop.
function restoreMatte(ctx){
  const ox=66,oy=54,w=240,h=212,patch=ctx.getImageData(ox,oy,w,h),a=patch.data;
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
    const alpha=a[i+3];if(alpha<8){a[i+3]=0;continue}
    const X=x+ox,Y=y+oy;
    if(X<149&&Y>185&&Y<219){
      const r=a[i],g=a[i+1],b=a[i+2];
      if(g>r+10&&b<g+13){a[i+3]=0;continue}
    }
    if(alpha===255)continue;
    const q=((X-184)/61)**2+((Y-167)/49)**2;
    a[i+3]=q<1.0&&alpha>16?255:Math.min(255,(alpha-7)*1.18);
  }
  ctx.putImageData(patch,ox,oy);
}
// Use a single seated painting throughout. Coordinates here and in the keyboard
// clock stay in author units even when the decoded artwork is 3x larger.
const lid=new Path2D('M80.0 216 Q79.5 211.5 84.1 210.6 L147.9 213.5 Q151 213.9 152 219 L162.1 258.8 Q164.3 265.3 159.1 266 L93.9 262.8 Q90.7 262.6 90.0 258.5 Z');
const deck=new Path2D('M92 258.2 L154.8 253.1 194.7 256.4 Q201.4 256.8 199.8 260.4 L165 266.1 Q161.4 267.0 157.2 266.4 L92.6 262.7Z');
const frontObjects=new Path2D();frontObjects.addPath(lid);frontObjects.addPath(deck);
// Only actual, premultiplied moving fingertips appear over the table, not a
// frozen silhouette of the resting hand. The sleeve recedes behind the table.
const handOverDesk=new Path2D('M166 245 H219 Q214 248 210 255 Q208 260 202 260 H166Z');
function makeLid(seat,px){
  const [plate,c]=surface(N,N,false,px);c.save();c.clip(lid);c.drawImage(seat,0,0,N,N);
  // The source painting itself has two blue notches cutting across the silver
  // bevel. Extend a clean sample from that same bevel along its existing slope.
  c.transform(1,.047,0,1,0,-100*.047);
  c.drawImage(seat,99*px,211.3*px,2*px,6.1*px,110.7,211.3,37.5,6.1);c.restore();
  return plate;
}
function spring(s,target,rate,dt){
  const z=s.p-target,k=s.v+rate*z,decay=Math.exp(-rate*dt);
  s.p=target+(z+k*dt)*decay;s.v=(s.v-rate*k*dt)*decay;return s.p;
}

// Keep the lashes and cheeks registered to the rigid head. Only the iris area
// looks toward the keys. A tiny atlas reconstructed from this very face avoids
// a per-frame readback and lets the eyes lead the head when a comment arrives.
function makeGaze(seat,px,shiftX=3.4,shiftY=2.2,steps=12){
  const x0=139,y0=164,W=84,H=31,w=W*px,h=H*px;
  const src=seat.getContext('2d').getImageData(x0*px,y0*px,w,h).data;
  const frames=[null];
  for(let i=1;i<=steps;i++){
    const [plate,c]=surface(W,H,false,px),out=c.createImageData(w,h),k=i/steps;
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const X=x0+(x+.5)/px,Y=y0+(y+.5)/px;
      const center=X<181?157.8:206.7;
      // Never displace the dark upper lash or the face silhouette.
      const a=oval(X,Y,center,179.7,13.3,11.9,.58)*rise(Y,168.7,172.5);
      if(a<=.001)continue;
      const u=clamp(x+px*shiftX*k*a,0,w-1.01),v=clamp(y-px*shiftY*k*a,0,h-1.01);
      const U=u|0,V=v|0,fx=u-U,fy=v-V,p=(V*w+U)*4,to=(y*w+x)*4;
      for(let j=0;j<3;j++)out.data[to+j]=(src[p+j]*(1-fx)+src[p+4+j]*fx)*(1-fy)+(src[p+4*w+j]*(1-fx)+src[p+4*w+4+j]*fx)*fy;
      out.data[to+3]=src[to+3];
    }
    c.putImageData(out,0,0);frames.push(plate);
  }
  return (c,down)=>{
    const s=clamp(down)*steps,lo=Math.floor(s),f=s-lo;
    if(lo)c.drawImage(frames[lo],x0,y0,W,H);
    if(f>.001&&lo<steps){c.globalAlpha=f;c.drawImage(frames[lo+1],x0,y0,W,H);c.globalAlpha=1}
  };
}

// The sweep is outside the transparent silhouette except along the inked lower
// edge of the ears, front locks and chin. The ponytail, apron, hands and laptop
// remain rooted on the body plate. Coordinates refer to the 360-unit author rig.
const crownOutline=new Path2D(`M55 30 H318 V194
  L282 188.4 Q278 187.4 275 187.8 Q271 188.9 269 187.8
  Q265 189.7 261.6 188.0 Q258 187.8 255.0 186.8
  Q254.0 190.8 252.3 193.6 Q250.7 196.2 247.4 197.4
  L245.5 198.4 Q243.4 201.2 238.0 204.6
  Q239.5 201.5 240.4 197.6 Q236.1 202.8 231.2 204.9
  Q230.8 204.6 231.6 203.3 Q224.5 207.5 216.3 207.2
  Q213.8 207.2 212.6 206.3 L215.2 203.6
  Q209.8 206.6 201.4 207.8 Q191.1 210.0 179.5 209.2
  Q164.2 209.1 153.4 205.3 Q148.3 204.1 146.1 201.6
  Q146.3 203.2 148.2 204.1 Q140.0 205.1 132.0 199.9
  L133.2 202.4 Q128.5 201.3 125.8 196.9
  L125.6 199.3 Q120.5 199.9 117 193.4
  L113 188.6 Q102 189 91 182 L55 185 Z`);
function makeHeadLayers(seat,px){
  const [head,h]=surface(N,N,true,px),[body,b]=surface(N,N,true,px),[mask,m]=surface(N,N,true,px);
  m.fillStyle='white';m.fill(crownOutline);
  h.save();h.clip(crownOutline);h.drawImage(seat,0,0,N,N);h.restore();
  // Infill only the concealed upper 16 units of the back hair. Sample its actual
  // color from just below the parting, so lifting the rigid head does not expose
  // a transparent slash or repeat the original chin/ear at the old position.
  const pitch=N*px,src=seat.getContext('2d').getImageData(0,0,pitch,pitch).data;
  const silhouette=m.getImageData(0,0,pitch,pitch).data,under=b.createImageData(pitch,pitch);
  for(let x=117*px;x<280*px;x++){
    const X=(x+.5)/px;let edge=213*px;
    while(edge>172*px&&silhouette[4*(edge*pitch+x)+3]<200)edge--;
    const extension=Math.min(16,(X-117)*.53,(280-X)*.64);
    for(let y=edge-Math.floor(extension*px);y<edge+5*px;y++){
      const delta=(edge-y)/px,k=(y*pitch+x)*4;
      const sy=Math.min(230*px,edge+Math.round((4+Math.max(0,delta)*.16)*px)),p=(sy*pitch+x)*4;
      if(src[p+3]<120)continue;
      // Light fabric or flesh at this seam belongs to the collar or the new
      // neck below, not to a vertical smear in the blue rear hair.
      const hair=src[p+2]>src[p]+13&&src[p+1]<132;
      under.data[k]=hair?src[p]:46;under.data[k+1]=hair?src[p+1]:55;under.data[k+2]=hair?src[p+2]:83;
      under.data[k+3]=src[p+3];
    }
  }
  b.putImageData(under,0,0);
  const skin=b.createLinearGradient(174,198,184,217);skin.addColorStop(0,'#bc8d92');skin.addColorStop(1,'#e5b9ab');
  b.save();b.fillStyle=skin;b.fill(new Path2D('M174.4 197 Q180 194 195.5 197 L194.4 207.2 Q192.4 211.3 182.7 213.5 L177.2 210.5Z'));
  b.restore();
  const [rest,s]=surface(N,N,false,px);s.drawImage(seat,0,0,N,N);s.globalCompositeOperation='destination-out';s.fill(crownOutline);s.lineWidth=2;s.stroke(crownOutline);
  b.drawImage(rest,0,0,N,N);
  return {head,body,mask};
}

// Peel the painted hand/cuff away from the keybed once. All coordinates are
// in the original 360-unit drawing; the actual colour/alpha plates stay HD.
function buildHand(seat,px){
  const ox=177,oy=221,w=47,h=43,W=w*px,H=h*px;
  const region=new Path2D('M220.5 232.0 C214.9 232.4 209.0 233.6 204.1 235.0 Q202.5 235.0 200.9 236.6 Q199.4 236.6 197.4 237.8 Q193.2 237.1 190.0 239.7 Q187.7 241.4 187.0 245.2 Q184.6 248.8 187.5 250.6 Q188.9 251.5 190.8 251.7 Q193.4 252.8 197.4 254.4 L199.3 256.0 Q201.7 257.9 204.4 257.9 Q210.2 258.0 213.4 259.8 L220.5 260.7 Z');
  const [piece,p]=surface(w,h,true,px);p.save();p.translate(-ox,-oy);p.clip(region);
  p.drawImage(seat,0,0,N,N);p.restore();
  const tex=p.getImageData(0,0,W,H).data;
  // Only skin, the cream frill and its one-pixel outline can occlude the
  // tabletop. Their source-space coverage travels with the same warp; the
  // navy sleeve and planted elbow belong to the body pass behind the desk.
  const material=new Uint8Array(W*H),frontMask=new Uint8Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const X=ox+(x+.5)/px,Y=oy+(y+.5)/px,n=y*W+x,i=4*n;
    if(X<184.5||X>208.3||Y<235.9||Y>257.3||tex[i+3]<50)continue;
    if(tex[i]>119 && tex[i+1]>83 && tex[i+2]>77 && tex[i]>tex[i+2]-3)material[n]=1;
  }
  const margin=1.10*px,radius=Math.ceil(margin+.5);
  for(let y=radius;y<H-radius;y++)for(let x=radius;x<W-radius;x++){
    const n=y*W+x;if(!tex[n*4+3])continue;
    let nearest=material[n]?0:(radius+1)**2;
    if(nearest)for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
      if(material[n+dy*W+dx])nearest=Math.min(nearest,dx*dx+dy*dy);
    }
    frontMask[n]=Math.round(tex[n*4+3]*clamp(margin+.5-Math.sqrt(nearest)));
  }
  // Work with premultiplied texels to avoid a fringe at the moving tips.
  const premul=new Float32Array(tex.length);
  for(let i=0;i<tex.length;i+=4){const a=tex[i+3]/255;for(let j=0;j<3;j++)premul[i+j]=tex[i+j]*a;premul[i+3]=tex[i+3]}
  const context=seat.getContext('2d'),src=context.getImageData(0,0,seat.width,seat.height).data;
  const [back,b]=surface(w,h,false,px),restore=b.createImageData(W,H),size=N*px;
  function at(x,y){return 4*(Math.round(y*px)*size+Math.round(x*px))}
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const X=ox+(x+.5)/px,Y=oy+(y+.5)/px,i=4*(y*W+x);
    // Extrapolate the shirt and the laptop's sloped back edge from actual neighbouring pixels.
    const sx=182+2.1*clamp((X-186)/26),sy=Y-(X-sx)*.056,shirt=at(sx,sy);
    const coat=at(217+clamp((X-211)/2,-2,2),Y);
    const sleeve=rise(X,203+(Y-245)*.08,213+(Y-245)*.08);
    for(let j=0;j<3;j++)restore.data[i+j]=src[shirt+j]*(1-sleeve)+src[coat+j]*sleeve;
    restore.data[i+3]=255;
  }
  b.putImageData(restore,0,0);
  // Extend the repair a fraction of a source pixel beyond the original outline.
  const [mask,m]=surface(w,h,false,px);m.translate(-ox,-oy);m.shadowColor='black';m.shadowBlur=2.4*px;m.fill(region);m.strokeStyle='black';m.lineWidth=1.25;m.stroke(region);
  // Erase the baked contact shadow as well; otherwise it outlines a second
  // mitten below the lifted fingers. Keep the laptop rim out of the limb cut.
  // The video sample can shift by a decoder frame: cover the left
  // fingertip's ink, not merely the nominal centre of its contour.
  m.beginPath();m.ellipse(186.4,246.2,4.2,5.6,-.15,0,2*Math.PI);m.fill();
  m.fill(new Path2D('M187.5 248.7 L202.2 250.2 207.1 257.2 198.4 257.5 185.9 256.1Z'));
  b.globalCompositeOperation='destination-in';b.drawImage(mask,0,0,w,h);b.globalCompositeOperation='source-over';
  const [moving,g]=surface(w,h,false,px),out=g.createImageData(W,H);
  const [nearHand,fg]=surface(w,h,false,px),frontOut=fg.createImageData(W,H);
  let lastCount=-1,hold=0,press=0,engaged=0,lead=1;
  const lanes=[188.0,191.4,196.7,201.4];
  // The dark key tops sit inside the silver deck, never in the moving plate.
  function keyCaps(c,s,finger){
    c.save();c.lineJoin='round';
    for(let i=0;i<5;i++){
      // Centres are the registered finger lanes at contact, not graphic accents
      // off to the left. The narrow final key stays within the deck's tip.
      const center=[179.2,184.8,188.3,193.5,198.0][i],kw=i===4?2.0:3.15;
      const x=center-kw*.36,y=256.25+(center-180)*.053,hit=s*(i===finger+1?1:0),travel=.52*hit;
      c.beginPath();c.moveTo(x,y+travel);c.lineTo(x+kw,y+.19+travel);
      c.lineTo(x+kw-1.05,y+1.37+travel);c.lineTo(x-1.05,y+1.18+travel);c.closePath();
      c.fillStyle=i===finger+1&&hit>.7?'#566277':'#475267';c.fill();
      c.strokeStyle='#8793a3';c.lineWidth=.28;c.stroke();
    }
    c.restore();
  }
  return {base(c){c.drawImage(back,ox,oy,w,h)},draw(c,rig,typing,dt){
    const k=rig.keys[rig.next];
    if(lastCount<0)lastCount=rig.count;
    if(typing&&rig.count!==lastCount){hold=.052;lead=[3,2,1,0,0][k.finger]??1}
    lastCount=rig.count;
    if(!typing)hold=0;
    const goal=typing?Math.max(rig.press,hold>0?1:0):0;
    hold-=dt;press+=(goal-press)*(1-Math.exp(-(goal>press?74:21)*dt));
    engaged+=((typing?1:0)-engaged)*(1-Math.exp(-9*dt));
    const travel=engaged*(-6.6+9.9*press),reach=-3.0*engaged;
    keyCaps(c,press*engaged,lead);
    const dst=out.data,fdst=frontOut.data;dst.fill(0);fdst.fill(0);
    for(let x=0;x<W;x++){
      const X=ox+(x+.5)/px,free=1-rise(X,202.8,218.6);
      // Rigid hand travel plus graduated wrist/cuff bend, pinned into the upper sleeve.
      const u=(x-(reach-.07*travel)*free*px),U=Math.floor(u),fx=u-U;
      if(U<0||U+1>=W)continue;
      const lane=lanes[lead],atLane=Math.exp(-((ox+(u+.5)/px-lane)**2)/9.3);
      const tipReach=[3.8,2.45,1.05,2.25][lead];
      const detail=engaged*((tipReach*atLane-.62*(1-atLane))*press-(1-atLane)*.78);
      for(let y=0;y<H;y++){
        const Y=oy+(y+.5)/px,restY=Y-travel*free;
        const v=y-(travel*free+detail*rise(restY,241.8,251.7)*free)*px,V=Math.floor(v);
        if(V<0||V+1>=H)continue;const fy=v-V,idx=(V*W+U)*4,k=(y*W+x)*4,pitch=4*W;
        const w0=(1-fx)*(1-fy),w1=fx*(1-fy),w2=(1-fx)*fy,w3=fx*fy;
        const component=j=>premul[idx+j]*w0+premul[idx+4+j]*w1+premul[idx+pitch+j]*w2+premul[idx+pitch+4+j]*w3;
        const a=component(3);if(a<.6)continue;
        for(let j=0;j<3;j++)dst[k+j]=255*component(j)/a;
        dst[k+3]=a;
        const mi=V*W+U,ma=frontMask[mi]*w0+frontMask[mi+1]*w1+frontMask[mi+W]*w2+frontMask[mi+W+1]*w3;
        if(ma>.5){fdst[k]=dst[k];fdst[k+1]=dst[k+1];fdst[k+2]=dst[k+2];fdst[k+3]=ma}
      }
    }
    g.putImageData(out,0,0);fg.putImageData(frontOut,0,0);c.drawImage(moving,ox,oy,w,h);
  },front(c){keyCaps(c,press*engaged,lead);c.drawImage(nearHand,ox,oy,w,h)}};
}

function paintAt(c,plate){
  c.translate(left,top);c.scale(scale,scale);c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.drawImage(plate,0,0,N,N);
}
export async function makeWorkWhale(){
  const [look,laugh]=await Promise.all(['look','laugh'].map(film));
  const px=Math.min(look.v.videoWidth,laugh.v.videoWidth)/N;
  let seat,joy;
  try{[seat,joy]=await Promise.all([shot(look.v,3.97,px),shot(laugh.v,4.82,px)])}
  finally{look.close();laugh.close()}
  const face=faceParts(seat,joy,px);
  if(px===1)restoreMatte(face.clean.getContext('2d'));
  const {head,body}=makeHeadLayers(face.clean,px),cover=makeLid(seat,px);
  const hand=buildHand(seat,px),drawGaze=makeGaze(face.clean,px),lookLeft=makeGaze(face.clean,px,5.9,-.45,1);
  const lookUp=makeGaze(face.clean,px,-4,-4,1);
  const [desk,base]=surface(N,N,false,px),[view,c]=surface(N,N,false,px);
  base.drawImage(body,0,0,N,N);hand.base(base);
  const attention={p:0,v:0},eyes={p:0,v:0},aside={p:0,v:0},upEye={p:0,v:0},cant={p:0,v:0};
  let mode='',since=0,prior,clock=0,lip=0,beam=0;
  const singleLid=pose=>pose==='scan'||pose==='think'||pose==='doze';
  function draw(t,amp,rig){
    const next=rig.mode==='reply'?'reply':rig.mode==='read'?'listen':rig.mode==='type'?(rig.beat==='work'?'work':'glance'):rig.mode==='review'?'glance':rig.mode;
    const dt=prior===undefined?0:clamp(t-prior,0,.080);prior=t;clock+=dt;
    if(next!==mode){if(singleLid(mode))beam=0;mode=next;since=clock;}
    const age=clock-since,typing=mode==='work',reply=mode==='reply';
    const heart=rig.giftAction==='heart',flower=rig.giftAction==='flower',p=rig.giftProgress;
    const sniff=flower?rise(p,.05,.28)*(1-rise(p,.74,.97)):0;
    const sneaking=mode==='break',checkRoom=sneaking?rise(age%4.8,2.95,3.25)*(1-rise(age%4.8,3.55,3.85)):0;
    const scan=mode==='scan',thought=mode==='think',nap=mode==='doze';
    const sweep=(1-Math.cos(2*Math.PI*age/1.4))*.5;
    const dip=nap?.5-.5*Math.cos(2*Math.PI*age/1.65):0;
    const target=flower?1-.36*sniff:typing?0:sneaking?.69+.17*checkRoom:scan?.51+.17*sweep:nap?.57-.52*dip:mode==='glance'?.38:1;
    const up=spring(attention,target,6.2,dt),sight=spring(eyes,target,13.5,dt);
    const side=spring(aside,flower?.8:sneaking?1-.8*checkRoom:scan?.30+.70*sweep:0,13,dt);
    const gazeUp=spring(upEye,thought?1:0,14,dt);
    const tilt=spring(cant,heart?6+1.5*Math.sin(2*Math.PI*p):flower?-5.2*sniff:thought?4.2:scan?-1.5-.9*sweep:nap?-2*dip:0,7.5,dt);
    const want=rig.voicing?clamp((amp-.045)*1.30):0;
    lip+=(want-lip)*(1-Math.exp(-(want>lip?28:19)*dt));if(lip<.006)lip=0;
    const phrase=age%3.9,blink=(clock+1.75)%5.3;
    const blinkAmount=rise(blink,4.06,4.14)*(1-rise(blink,4.18,4.30));
    const grin=heart?rise(p,.06,.19)*(1-rise(p,.65,.88)):reply?rise(phrase,.05,.25)*(1-rise(phrase,1.52,1.76)):0;
    // These three quiet acts use a single cel for each blink, never the
    // open iris and an opaque painted eyelid fading through one another.
    if(flower)beam=sniff>.55||blinkAmount>=.55?1:0;
    else if(singleLid(mode))beam=(nap?age>=.20:blinkAmount>=.55)?1:0;
    else beam+=(Math.max(blinkAmount,grin)-beam)*(1-Math.exp(-24*dt));

    c.clearRect(0,0,N,N);c.drawImage(desk,0,0,N,N);
    // Same native head throughout: R + T only, never a Y scale or scanline warp.
    // The eye shifts first, then the head turns about the neck. The torso,
    // keyboard and computer stay registered at their own original positions.
    const down=1-up,breath=Math.sin(clock*1.65);
    const angle=(.55-6.0*down+tilt+.10*breath)*Math.PI/180;
    c.save();c.translate(182-2.8*down,207+5.2*down-2.6*up+.34*breath);
    c.rotate(angle);c.translate(-182,-207);c.drawImage(head,0,0,N,N);
    drawGaze(c,1-sight);
    if(side>.002)lookLeft(c,side);
    if(gazeUp>.002)lookUp(c,gazeUp);
    if(beam>.008){c.globalAlpha=beam;c.drawImage(face.eyes,137,157,91,47);c.globalAlpha=1}
    const mw=14.5+lip*9+beam*1.9,mh=1.6+lip*(12.3+beam);
    c.drawImage(face.mouth,180.8-mw/2,199.5-mh*.53,mw,mh);c.restore();

    hand.draw(c,rig,typing,dt);
    c.drawImage(cover,0,0,N,N); // Always put the unbroken screen bevel in front of hair.
  }
  return {draw,get mode(){return mode},get mouth(){return lip},get smile(){return beam},
    body(c){c.save();paintAt(c,view);c.restore()},
    foreground(c){c.save();c.beginPath();c.rect(0,backEdge,540,42);c.clip();c.translate(left,top);c.scale(scale,scale);
      c.imageSmoothingQuality='high';
      c.save();c.clip(frontObjects);c.drawImage(desk,0,0,N,N);c.restore();
      c.save();c.clip(handOverDesk);hand.front(c);c.restore();
      c.drawImage(cover,0,0,N,N);c.restore()}
  };
}
