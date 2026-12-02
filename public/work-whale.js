// Desk actor: pose textures from the credited yanzwzz animations. The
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
// Some WebViews decode VP9's RGB plane but drop its separate alpha plane
// when drawing video to canvas. Read the same two poses from true RGBA textures.
async function pose(name){
  const image=new Image();image.src='/assets/work-whale/'+name+'.png';
  try{await image.decode()}catch{throw Error('工位角色素材读取失败：'+name)}
  if(image.naturalWidth!==3*N||image.naturalHeight!==3*N)throw Error('工位角色尺寸不符：'+name);
  const [plate,g]=surface(N,N,true,3);g.drawImage(image,0,0,N,N);return plate;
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
  const [mouth,m]=surface(34,26,false,px);m.save();
  const contour=new Path2D('M2 3 Q7 3 10 3 Q20 4 26 1 Q30 0 31 4 Q32 14 26 20 Q22 25 15 24 Q7 24 5 17 Q2 12 2 3Z');
  m.clip(contour);m.drawImage(joy,153*px,142*px,34*px,26*px,0,0,34,26);m.restore();
  return {clean,mouth};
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

// Author-space landmarks: x, upper lash, underside of lash, lower eye,
// closed lash center, first/last visible skin (the blue fringe is in front).
const eyeColumns=[
 [[141,173,177,178,176.8,172.7,178],[144,168.5,175.7,182,179.6,168.5,182],
  [147,164.3,172,186.5,178.3,163.1,186.5],[151,164.5,169.8,189.7,176.5,163,190],
  [155,164.2,169.2,191.4,175.7,163.5,192],[159,165,169,191.6,175.4,163.5,192],
  [162,166.2,169.8,190.7,176.2,167.3,192],[165,168.4,171.7,188.8,177.1,173.2,190.4],
  [168,171.0,173.8,185,178.2,175,186],[171,173.5,174.3,179.4,179.2,177.4,180]],
 [[192,171.8,172.2,173.1,179.4,168.5,183],[195,166.4,170.9,181.5,177.7,165.8,186],
  [198,164.7,170.1,186.8,176.3,163.9,189],[202,164,169,190.8,175.8,163,192],
  [207,164,169.1,191.7,175.9,163,192.5],[211,164.4,170.8,191.3,176.6,163.2,192.1],
  [213.4,163.1,171.8,190.5,177.6,164.6,191.9],[216.4,166.8,173.3,188.9,178.9,167.6,191],
  [219.3,168.6,175.2,185.6,180.5,169.6,186.4],[222,171.1,177.8,181.9,181.3,171.6,181.9],
  [224.3,172.6,175.5,177.4,176.8,172,178]]
];
// One opaque texture evaluation per visible eye pixel: the iris can only
// appear inside the current aperture. Do not alpha-blend different gazes or
// paste a closed-eye cel over an open iris. Read the original artwork once.
function makeEyes(seat,px){
  const x0=138,y0=156,W=90,H=43,w=W*px,h=H*px;
  const [patch,c]=surface(W,H,false,px),img=c.createImageData(w,h),out=img.data;
  const src=seat.getContext('2d').getImageData(x0*px,y0*px,w,h).data;
  const at=(x,y)=>4*(clamp(Math.round((y-y0)*px-.5),0,h-1)*w+clamp(Math.round((x-x0)*px-.5),0,w-1));
  const donors=[];
  for(let y=y0+.5;y<y0+H;y+=1.5)for(let x=x0+.5;x<x0+W;x+=1.5){
    const k=at(x,y),r=src[k],g=src[k+1],b=src[k+2],cx=x<180?156:207;
    // Only unambiguous surrounding skin; no sclera, brow, hair or iris.
    if(((x-cx)/18)**2+((y-177.5)/15.8)**2>1&&r>199&&r-g>14&&r-b>23&&g-b>0)
      donors.push([x,y,r,g,b]);
  }
  const tone=new Uint8ClampedArray(W*H*3);
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    let wsum=0,r=0,g=0,b=0;
    for(const a of donors){
      const dist=1+((x0+i+.5)-a[0])**2+((y0+j+.5)-a[1])**2;
      const f=1/(dist*dist);
      wsum+=f;r+=a[2]*f;g+=a[3]*f;b+=a[4]*f;
    }
    const k=(j*W+i)*3;tone[k]=r/wsum;tone[k+1]=g/wsum;tone[k+2]=b/wsum;
  }
  out.set(src);
  const cols=[],blank=new Uint8ClampedArray(src.length),stencil=new Float32Array(w*h);
  const ink=[39,21,26];
  for(let i=0;i<w;i++){
    const x=x0+(i+.5)/px,side=x<180?0:1,points=eyeColumns[side];
    if(x<=points[0][0]||x>=points.at(-1)[0])continue;
    const end=points.findIndex(p=>p[0]>x),v=points[end-1],u=points[end];
    const f=(x-v[0])/(u[0]-v[0]),[top,lash,bottom,closed,thickEdge,limit]=v.slice(1).map((n,k)=>n+(u[k+1]-n)*f);
    const rx=(x-points[0][0])/(points.at(-1)[0]-points[0][0]),thick=.35+3.7*Math.pow(Math.sin(Math.PI*rx),.65);
    const min=Math.max(0,Math.floor((Math.min(top,thickEdge)-2-y0)*px)),max=Math.min(h,Math.ceil((Math.max(limit,bottom,closed+thick)+3-y0)*px));
    for(let j=min;j<max;j++){
      const y=y0+(j+.5)/px,k=(j*w+i)*4;
      const fringe=side?x>211:x>159.8,outer=side?x>218:x<146.7,edge=thickEdge;
      let a=rise(y,edge-1.6,edge-.05)*(1-rise(y,limit+1,limit+3));
      if(outer||fringe&&y<edge+1.3){
        // Preserve the narrow ink seam adjoining the blue hair as well as its
        // antialiasing; thresholding just this pixel would scallop the fringe.
        let hair=0;
        for(const [ox,oy] of [[0,0],[-.55,0],[.55,0],[0,-.55],[0,.55]]){
          const k0=at(x+ox,y+oy);
          hair=Math.max(hair,rise(src[k0+2]-src[k0],0,10));
        }
        a*=1-hair;
      }
      stencil[k/4]=a;
      const xx=clamp((i+.5)/px-.5,0,W-1.01),yy=clamp((j+.5)/px-.5,0,H-1.01),X=xx|0,Y=yy|0,fx=xx-X,fy=yy-Y;
      const t=3*(Y*W+X);
      for(let n=0;n<3;n++)blank[k+n]=(tone[t+n]*(1-fx)+tone[t+3+n]*fx)*(1-fy)+(tone[t+3*W+n]*(1-fx)+tone[t+3*W+3+n]*fx)*fy;
    }
    cols.push({i,x,side,top,lash,bottom,closed,thick,edge:thickEdge,min,max});
  }
  let lastX=NaN,lastY=NaN,lastL=NaN,lastR=NaN;
  return (dest,dx,dy,leftLid,rightLid=leftLid)=>{
    if(!leftLid&&!rightLid&&Math.abs(dx)+Math.abs(dy)<.015)return;
    if(Math.abs(dx-lastX)+Math.abs(dy-lastY)>.012||Math.abs(leftLid-lastL)+Math.abs(rightLid-lastR)>.001||!Number.isFinite(lastL)){
      lastX=dx;lastY=dy;lastL=leftLid;lastR=rightLid;
      const moving=[rise(leftLid,0,.085),rise(rightLid,0,.085)],aa=.6+.35/px;
      for(const {i,x,side,top,lash,bottom,closed,thick,edge,min,max} of cols){
        const lid=side?rightLid:leftLid,normal=1-moving[side];
        const cap=closed-thick*.52,join=closed+thick*.48;
        const lineTop=top+(cap-top)*lid,lineEnd=lash+(join-lash)*lid;
        const lower=bottom+(join-bottom)*lid,aperture=lower-lineEnd;
        for(let j=min;j<max;j++){
          const y=y0+(j+.5)/px,k=4*(j*w+i),mask=stencil[k/4];if(!mask)continue;
          let sx=i,sy=j,tint=0;
          const inLash=y<lineEnd||aperture<aa&&y<lineEnd+aa;
          let coverage;
          if(inLash){
            coverage=rise(y,lineTop-aa,lineTop+aa)*(1-(1-clamp(aperture/aa))*rise(y,lineEnd-aa,lineEnd+aa));
            sy=(top+clamp((y-lineTop)/(lineEnd-lineTop))*(lash-top)-y0)*px-.5;
            tint=clamp((edge-y0-(sy+.5)/px)/1.4)*lid;
          }else{
            // Follow the native lower rim as it lifts. This retains the curved,
            // painted pupil edge instead of chopping it flat with a rectangle.
            const at=clamp((y-lineEnd)/Math.max(.0001,aperture));
            const v=lash+(bottom-lash)*(.35*lid+(1-.35*lid)*at);
            const gaze=oval(x,v,side?206.7:157.8,179.7,13.3,11.9,.58)*rise(v,168.7,172.5);
            sx+=px*dx*gaze;sy=(v-y0-dy*gaze)*px-.5;
            coverage=clamp(aperture/aa)*(1-rise(y,lower-aa,lower+aa));
          }
          sx=clamp(sx,0,w-1.01);sy=clamp(sy,0,h-1.01);
          const X=sx|0,Y=sy|0,fx=sx-X,fy=sy-Y,index=(Y*w+X)*4;
          // For a completely open eye preserve every original lash & skin texel.
          for(let n=0;n<3;n++){
            const from=(src[index+n]*(1-fx)+src[index+4+n]*fx)*(1-fy)+(src[index+w*4+n]*(1-fx)+src[index+w*4+4+n]*fx)*fy;
            let col=blank[k+n]+(from+(ink[n]-from)*tint-blank[k+n])*coverage;
            // Only a subpixel movement at this seam, not a dissolve between poses.
            if(normal)col+=( (y>=lash&&y<=bottom?from:src[k+n])-col)*normal;
            out[k+n]=src[k+n]+(col-src[k+n])*mask;
          }
        }
      }
      c.putImageData(img,0,0);
    }
    dest.drawImage(patch,x0,y0,W,H);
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
  // Trace the actual knuckles and cuff, not the rectangular typing repair:
  // neither apron nor keybed should travel to the cheek. The upper section
  // rounds into the planted elbow even halfway through the turn.
  const forearm=new Path2D('M186.3 243.1 Q186.8 237.0 191.6 235.3 Q195.0 234.3 198.8 235.5 L200.1 234.0 Q204.3 233.1 206.6 234.6 Q211.8 231.9 212.2 228.0 Q212.8 223.2 217.8 223.1 Q222.4 223.9 223.0 229.0 Q225.1 236.8 221.0 245.0 Q218.4 252.4 209.0 255.4 L203.3 255.5 Q199.3 254.2 197.2 251.6 Q193.8 251.2 191.4 249.5 Q187.0 249.6 185.7 247.2 Q185.0 245.0 186.3 243.1Z');
  const [elbow,e]=surface(w,h,false,px);e.translate(-ox,-oy);e.clip(forearm);e.drawImage(seat,0,0,N,N);
  e.globalCompositeOperation='destination-out';e.fill(region);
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
    // Continue the side seam of the apron behind the wrist. This area is
    // completely exposed at the chin pose: a broad white/navy blend would
    // read as a rectangular smudge on the waist, not two layers of fabric.
    const hem=204.0+.28*(Y-237)+1.15*Math.sin(Math.PI*clamp((Y-234)/27));
    const coat=at(217.4+clamp((X-hem)*.43,0,2.6),Y);
    const sleeve=rise(X,hem-.43,hem+.60),rim=rise(X,hem-1.4,hem-.38)*(1-rise(X,hem+.35,hem+1.02));
    for(let j=0;j<3;j++){
      const tone=src[shirt+j]*(1-sleeve)+src[coat+j]*sleeve;
      restore.data[i+j]=tone+([46,43,61][j]-tone)*rim*.88;
    }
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
  let lastStrike,hold=0,press=0,lead=1,lift=0;
  const reachPhase={p:0,v:0},wrist={p:0,v:0};
  function bend(c){
    c.translate(217,228.2);c.rotate(lift*1.51);c.translate(-217,-228.2);
  }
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
    lift=rig.chin;
    const k=rig.keys[rig.next];
    const strike=rig.strikes??rig.count;
    if(typing&&lastStrike!==undefined&&strike!==lastStrike){hold=.052;lead=[3,2,1,0,0][k.finger]??1}
    lastStrike=strike;
    if(!typing)hold=0;
    const goal=typing?Math.max(rig.press,hold>0?1:0):0;
    hold-=dt;press+=(goal-press)*(1-Math.exp(-(goal>press?74:21)*dt));
    const engaged=spring(reachPhase,typing?1:0,18,dt),reach=-3.0*engaged;
    // Release toward the desktop from the current stroke. Multiplying a
    // fading press by a fading lift made a stopped paw hop up then back down.
    const travel=spring(wrist,typing?engaged*(-6.6+9.9*press):0,typing?83:20,dt);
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
    g.putImageData(out,0,0);fg.putImageData(frontOut,0,0);
    if(!lift){c.drawImage(moving,ox,oy,w,h);return;}
    c.save();bend(c);c.clip(forearm);c.drawImage(elbow,ox,oy,w,h);c.drawImage(moving,ox,oy,w,h);c.restore();
  },front(c){
    keyCaps(c,press*reachPhase.p,lead);
    c.save();if(lift)bend(c);c.drawImage(nearHand,ox,oy,w,h);c.restore();
  }};
}

function paintAt(c,plate){
  c.translate(left,top);c.scale(scale,scale);c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.drawImage(plate,0,0,N,N);
}
export async function makeWorkWhale(){
  const [seat,joy]=await Promise.all(['seat','joy'].map(pose)),px=seat.width/N;
  const face=faceParts(seat,joy,px);
  const {head,body}=makeHeadLayers(face.clean,px),cover=makeLid(seat,px);
  const hand=buildHand(seat,px),drawEyes=makeEyes(face.clean,px);
  const [desk,base]=surface(N,N,false,px),[view,c]=surface(N,N,false,px);
  base.drawImage(body,0,0,N,N);hand.base(base);
  const attention={p:0,v:0},eyes={p:0,v:0},aside={p:0,v:0},upEye={p:0,v:0},cant={p:0,v:0};
  let mode='',since=0,prior,clock=0,lip=0,beam=0;
  const lidDriver={p:0,v:0},focusDriver={p:0,v:0};
  let eyeMode='',eyeSince=0,arrivedClosed=false;
  function draw(t,amp,rig){
    const next=rig.mode==='reply'?'reply':rig.mode==='read'?'listen':rig.mode==='type'?(rig.beat==='work'?'work':'glance'):rig.mode==='review'?'glance':rig.mode;
    const dt=prior===undefined?0:clamp(t-prior,0,.080);prior=t;clock+=dt;
    if(next!==mode){mode=next;since=clock;}
    const age=clock-since,typing=mode==='work',reply=mode==='reply';
    const heart=rig.giftAction==='heart',flower=rig.giftAction==='flower',p=rig.giftProgress;
    const sniff=flower?rise(p,.05,.28)*(1-rise(p,.74,.97)):0;
    const sneaking=mode==='break',checkRoom=sneaking?rise(age%4.8,2.95,3.25)*(1-rise(age%4.8,3.55,3.85)):0;
    const scan=mode==='scan',thought=mode==='think',nap=mode==='doze',ponder=rig.thought;
    const sweep=(1-Math.cos(2*Math.PI*age/1.4))*.5;
    const dip=nap?.5-.5*Math.cos(2*Math.PI*age/1.65):0;
    const target=flower?1-.36*sniff:ponder? .80:typing?0:sneaking?.69+.17*checkRoom:scan?.51+.17*sweep:nap?.57-.52*dip:mode==='glance'?.38:1;
    const up=spring(attention,target,6.2,dt),sight=spring(eyes,target,13.5,dt);
    const side=spring(aside,flower?.8:sneaking?1-.8*checkRoom:scan?.30+.70*sweep:0,13,dt);
    const focus=spring(focusDriver,ponder?1:0,15,dt);
    const gazeUp=spring(upEye,ponder?.44-.20*ponder.search:thought?1:0,14,dt);
    const tilt=spring(cant,heart?6+1.5*Math.sin(2*Math.PI*p):flower?-5.2*sniff:thought?4.2:scan?-1.5-.9*sweep:nap?-2*dip:0,7.5,dt);
    const want=rig.voicing?clamp((amp-.045)*1.30):0;
    lip+=(want-lip)*(1-Math.exp(-(want>lip?28:19)*dt));if(lip<.006)lip=0;
    const eyeAct=flower?'flower':heart?'heart':mode;
    if(eyeMode!==eyeAct){eyeMode=eyeAct;eyeSince=clock;arrivedClosed=beam>.62;}
    // If the next action also smiles/closes, join its first held eyelid pose
    // instead of opening for just one or two frames between doze and reply.
    const phrase=(clock-eyeSince+(arrivedClosed?.25:0))%3.9,blink=(clock+1.75)%5.3;
    const blinkAmount=rise(blink,4.06,4.14)*(1-rise(blink,4.18,4.30));
    const grin=heart?rise(p,.06,.19)*(1-rise(p,.65,.88)):reply?rise(phrase,.05,.25)*(1-rise(phrase,1.52,1.76)):0;
    const carry=arrivedClosed&&(flower&&p<.28||heart&&p<.19||nap&&age<.24);
    const wantLid=Math.max(blinkAmount,carry?1:flower?sniff:nap?rise(age,.04,.24):grin);
    beam=clamp(spring(lidDriver,wantLid,32,dt));
    if(Math.abs(wantLid-beam)<.001&&Math.abs(lidDriver.v)<.02){beam=lidDriver.p=wantLid;lidDriver.v=0;}

    c.clearRect(0,0,N,N);c.drawImage(desk,0,0,N,N);
    // Same native head throughout: R + T only, never a Y scale or scanline warp.
    // The eye shifts first, then the head turns about the neck. The torso,
    // keyboard and computer stay registered at their own original positions.
    const down=1-up,breath=Math.sin(clock*1.65);
    const angle=(.55-6.0*down+tilt+.10*breath)*Math.PI/180;
    c.save();c.translate(182-2.8*down,207+5.2*down-2.6*up+.34*breath);
    c.rotate(angle);c.translate(-182,-207);c.drawImage(head,0,0,N,N);
    const downEye=1-sight;
    const gx=3.4*downEye*(1-side)*(1-gazeUp)+5.9*side-4*gazeUp;
    const gy=2.2*downEye*(1-side)*(1-gazeUp)-.45*side-4*gazeUp;
    // One half-lidded eye and a more open one: concentration, not a blink or
    // the closed-eye smile used for speech. Both use their native hair masks.
    drawEyes(c,gx,gy+.85*focus,Math.max(beam,.42*focus),Math.max(beam,.23*focus));
    const mw=14.5+lip*9+beam*1.9,mh=1.6+lip*(12.3+beam);
    c.drawImage(face.mouth,180.8-mw/2,199.5-mh*.53,mw,mh);
    const pout=focus*(1-rise(lip,0,.18));
    if(pout>.001){
      // The seated painting already has the little pursed mouth we want.
      c.globalAlpha=pout;c.drawImage(seat,171*px,194*px,20*px,12*px,171,194,20,12);
    }
    c.restore();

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
