// Original tiny stage players. Author at ONE pixel per cell; stamp the entire
// surface once. A close-up shares the full-body sprite's face and proportions.
(() => {
  'use strict';
  const W=48,H=56,AX=24,AY=53,U=49;
  const cut='#3a2b32', skin='#ffdbab', honey='#e9ae81', blush='#ed9a80';
  const palettes={
    ink:{coat:'#38546b',lit:'#52768a',shade:'#2c4155',fold:'#253849',band:'#b85146',tassel:'#e27b57',cloth:'#f0ddba',shoe:'#493a40',sock:'#afad9f'},
    plum:{coat:'#e9bcac',lit:'#f6d7be',shade:'#bd8884',fold:'#925965',band:'#97556a',tassel:'#c87b87',cloth:'#fff0cb',shoe:'#644751',sock:'#e5c6b2'}
  };
  // Half-open scan conversion: neighbouring cells meet exactly, even in close-up.
  function rect(g,c,x,y,w=1,h=1){g.fillStyle=c;g.fillRect(x,y,w,h);}
  function shape(g,c,pts){
    g.fillStyle=c;
    let lo=H,hi=-H;
    for(let i=1;i<pts.length;i+=2){lo=Math.min(lo,pts[i]);hi=Math.max(hi,pts[i]);}
    for(let y=lo;y<hi;y++){
      const yy=y+.5, cross=[];
      for(let i=0,j=pts.length-2;i<pts.length;j=i,i+=2){
        const x=pts[i],Y=pts[i+1],xx=pts[j],YY=pts[j+1];
        if((Y>yy)!==(YY>yy))cross.push(x+(yy-Y)*(xx-x)/(YY-Y));
      }
      cross.sort((a,b)=>a-b);
      for(let i=0;i+1<cross.length;i+=2){const a=Math.ceil(cross[i]-.5),b=Math.ceil(cross[i+1]-.5);if(b>a)g.fillRect(a,y,b-a,1);}
    }
  }
  function boot(g,x,y,p){rect(g,cut,x+1,y,5,3);rect(g,cut,x,y+1,7,2);rect(g,p.shoe,x+1,y,4,2);rect(g,'#876958',x+1,y,2);}
  function hand(g,x,y){
    rect(g,cut,x+1,y,3,5);rect(g,cut,x,y+1,5,3);
    rect(g,honey,x+1,y+2,3,2);rect(g,skin,x+1,y+1,3,2);
  }
  function sleeve(g,p,sx,sy,ex,ey,short){
    // Rounded mitten emerging from an ample cloth cuff. Anchor each end to its
    // own joint; every pose runs through the same shoulder.
    const c=p.coat,sh=p.shade;
    shape(g,cut,[sx-2,sy,sx+2,sy-1,ex+3,ey-1,ex+2,ey+2,ex-3,ey+2,sx-4,sy+4]);
    shape(g,c,[sx-2,sy+1,sx+1,sy,ex+2,ey,ex+1,ey+1,ex-2,ey+1,sx-3,sy+4]);
    rect(g,sh,ex-2,ey,4,1);rect(g,p.cloth,ex-2,ey+1,4,1);
    if(!short)hand(g,ex-2,ey+2);
  }
  function body(g,p,plum,pose,k,back){
    const sit=pose==='sit',walk=pose==='walk',step=walk?[0,1,0,-1][k%4]:0;
    const y=sit?5:0,hem=sit?43:44;
    // Short boots visually anchor the long, split hem; no whole-sprite idle bob.
    if(sit){
      shape(g,cut,[17,44,29,43,34,46,34,49,30,51,24,49,20,51,14,49,14,47]);
      rect(g,p.shade,16,46,6,3);rect(g,p.shade,27,46,5,3);
      boot(g,13,AY-3,p);boot(g,29,AY-3,p);
    }else{
      rect(g,cut,17,42+step,6,8);rect(g,p.fold,18,43+step,4,6);
      rect(g,cut,25,43-step,6,7);rect(g,p.fold,26,43-step,4,6);
      rect(g,p.sock,19,47+step,3,2);rect(g,p.sock,26,47-step,3,2);
      boot(g,16,AY-3+Math.min(0,step),p);boot(g,25,AY-3-Math.max(0,step),p);
    }
    g.save();g.translate(0,y);
    const hemY=hem-y;
    shape(g,cut,[20,23,27,23,32,26,30,33,31,39,33,hemY,28,hemY+2,24,hemY,21,hemY+2,14,hemY,16,38,17,30,15,26]);
    shape(g,p.coat,[20,24,27,24,30,26,29,32,30,38,31,hemY-1,27,hemY+1,24,hemY-1,21,hemY+1,16,hemY-1,18,33,17,27]);
    if(plum){
      shape(g,p.shade,[16,34,29,33,31,hemY-1,25,hemY-1,23,hemY+1,16,hemY-1]);
      shape(g,p.coat,[19,35,26,35,26,hemY-1,19,hemY]);rect(g,p.cloth,20,37,1,Math.max(1,hemY-38));
    }else shape(g,p.shade,[17,27,20,25,19,37,20,hemY,16,hemY-1,18,34]);
    if(!back){
      shape(g,p.cloth,[19,24,21,24,24,27,27,24,29,25,24,30,22,29]);
      shape(g,p.lit,[25,29,28,26,28,28,23,33,21,33]);
    }
    rect(g,p.band,17,33,13,2);rect(g,p.tassel,21,33,5);
    if(!back){rect(g,'#edce86',25,33,2,2);rect(g,p.band,26,35,2,5);rect(g,p.tassel,27,39,1,2);}
    g.restore();
  }
  // Each outfit is one intentionally drawn little silhouette, independent of
  // hair and identity. Clothes meet the same shoulder/hip grid as every pose.
  const wardrobe={
    uniform:[['#5b737e','#809da2','#465965','#344652','#db8d56'],['#5f7880','#8ba8a7','#475d68','#394754','#d07878']],
    hoodie:[['#c18654','#e6aa6b','#976646','#52464b','#719e98'],['#8b7595','#ab92ad','#695a72','#4c4559','#e9a471']],
    coat:[['#598d89','#87b4a9','#41686b','#354851','#df8c58'],['#b27d77','#d79d86','#885f64','#584951','#8fb9b0']]
  };
  function costume(look,outfit,accent){
    const base=palettes[look==='plum'?'plum':'ink'];
    const modern=Object.hasOwn(wardrobe,outfit)&&wardrobe[outfit][look==='plum'?1:0];
    const p=modern?{...base,coat:modern[0],lit:modern[1],shade:modern[2],fold:modern[3],band:modern[4]}:base;
    return accent?{...p,band:accent}:p;
  }
  function daywear(g,p,outfit,pose,k,back){
    const sit=pose==='sit', d=sit?5:0, step=pose==='walk'?[0,1,0,-1][k]:0;
    const left=sit?14:17,right=sit?28:25, lx=sit?0:Math.min(0,step),rx=sit?0:-Math.max(0,step);
    for(const [x,off] of [[left,lx],[right,rx]]){
      rect(g,cut,x,38+(sit?5:0),6,12-(sit?5:0)+off);
      rect(g,p.fold,x+1,39+(sit?5:0),4,10-(sit?5:0)+off);
      rect(g,p.shade,x+1,46+off,1,2);
      rect(g,cut,x-1,50+off,8,3);rect(g,p.shoe,x,50+off,6,2);
      rect(g,p.cloth,x,52+off,6);
    }
    if(sit){rect(g,cut,15,42,18,4);rect(g,p.fold,16,42,16,3);}
    g.save();g.translate(0,d);
    const hem=(outfit==='coat'?44:40)-d;
    const dst=outfit==='coat'?14:16;
    shape(g,cut,[18,24,22,23,28,23,31,25,32,27,31,32,33,hem-1,31,hem+1,dst+1,hem+1,dst,hem-1,17,30,16,26]);
    shape(g,p.coat,[19,25,25,24,29,25,31,27,30,32,32,hem-1,30,hem,dst+1,hem,dst+2,hem-3,18,29,17,27]);
    rect(g,p.shade,18,29,1,Math.max(1,hem-30));rect(g,p.shade,30,32,1,Math.max(1,hem-33));
    if(outfit==='uniform'){
      if(back){shape(g,p.cloth,[18,24,29,24,30,27,29,29,19,29]);rect(g,p.band,21,28,6);}
      else{
        shape(g,p.cloth,[19,24,22,24,25,27,27,24,30,25,28,27,25,31,22,28]);
        rect(g,p.band,24,28,2,1);rect(g,p.band,24,29,1,3);
        rect(g,p.lit,26,31,4);rect(g,p.shade,26,32,4,2);rect(g,p.band,27,31,2);
      }
      rect(g,p.shade,17,hem-1,14);rect(g,p.cloth,17,hem,14);
    }else if(outfit==='hoodie'){
      shape(g,p.shade,[17,25,20,24,28,24,31,26,30,29,27,back?32:28,23,back?32:29,19,28]);
      if(!back){
        rect(g,p.lit,20,26,3);rect(g,p.lit,27,26,2);rect(g,p.cloth,21,28,1,3);rect(g,p.cloth,27,28,1,2);
        if(hem>35){shape(g,p.shade,[21,34,27,34,29,37,28,38,20,38,19,37]);rect(g,p.lit,22,34,4);}
      }
      rect(g,p.band,17,hem-1,14,1);
    }else{
      if(!back){
        shape(g,p.lit,[19,24,22,24,24,28,21,29,22,30,20,29]);shape(g,p.lit,[27,24,30,25,27,29,24,30,25,27]);
        rect(g,p.shade,23,30,1,hem-30);rect(g,p.band,25,31,2,2);rect(g,p.band,25,36,2,1);
        rect(g,p.fold,17,36,4);rect(g,p.fold,28,36,3);
      }else{rect(g,p.lit,19,27,11);rect(g,p.shade,24,28,1,hem-28);}
      rect(g,p.shade,16,hem-1,15);
    }
    g.restore();
  }
  function bun(g,x,y,h,light,p){
    shape(g,h.edge,[x+3,y,x+7,y,x+9,y+2,x+9,y+5,x+7,y+7,x+2,y+7,x,y+5,x,y+3]);
    rect(g,h.main,x+2,y+2,5,3);rect(g,light,x+3,y+1,3);rect(g,p.band,x+2,y+5,5,1);
  }
  function head(g,p,plum,side,mood,blink,back,silver,style){
    const h=silver?{edge:'#725f67',main:'#c5bdc5',shine:'#eee8dc',dark:'#a49ba8'}:
      plum?{edge:'#382b36',main:'#583e4d',shine:'#896376',dark:'#493543'}:
           {edge:'#302a30',main:'#433947',shine:'#6a5968',dark:'#37313c'};
    if(style==='ponytail'){
      shape(g,h.edge,[12,10,16,10,18,13,16,17,15,21,15,24,12,29,7,31,6,30,8,26,7,21,8,15]);
      shape(g,h.main,[11,13,15,12,15,16,13,20,14,24,11,28,8,29,10,25,9,20,10,16]);
      rect(g,h.shine,9,16,2,3);rect(g,p.band,11,12,4,2);
    }else if(style==='bob'){
      shape(g,h.edge,[14,12,32,12,35,16,35,20,37,24,36,26,32,25,29,27,17,27,12,26,10,27,10,24,12,21]);
      shape(g,h.main,[14,16,33,15,34,20,35,24,32,23,29,26,18,25,12,25,14,21]);
    }else if(style==='crop'){
      shape(g,h.edge,[17,7,19,5,21,4,21,3,24,4,26,6,23,8]);rect(g,h.main,21,5,3);
    }else if(plum){
      bun(g,8,12,h,h.shine,p);
      shape(g,h.edge,[11,16,17,16,18,25,16,27,14,26,13,29,11,28]);
      rect(g,h.main,12,20,3,6);rect(g,h.shine,12,22);
    }else{
      bun(g,17,3,h,h.shine,p);
      shape(g,p.band,[18,8,21,8,19,12,14,13,16,10]);
    }
    const skull=[16,7,19,5,28,5,33,7,35,10,36,14,36,20,34,23,31,25,17,25,14,23,12,20,12,13,13,10];
    shape(g,h.edge,skull);
    shape(g,h.main,[16,8,20,6,28,6,32,8,34,10,35,14,35,19,32,22,17,23,13,20,13,13,14,10]);
    shape(g,h.dark,[13,14,16,12,18,18,17,22,14,21]);
    // Two little reflective clusters, not a gradient or scanlines.
    rect(g,h.shine,18,8,4);rect(g,h.shine,16,9,2);rect(g,h.shine,27,8,2);
    if(back){
      shape(g,h.dark,[15,17,17,18,18,21,21,22,19,23,16,22]);
      rect(g,h.shine,30,12,2);rect(g,p.band,15,22,3,1);
    }else{
      const dx=side?1:0;
      shape(g,honey,[16+dx,13,31+dx,12,34,14,34,20,32,23,29,24,20,24,17,23,15+dx,20]);
      shape(g,skin,[17+dx,13,31+dx,13,33,14,33,20,31,22,29,23,20,23,17,22,16+dx,20]);
      // Hairline consists of three broad, irregular locks around the same face.
      if(style==='crop')shape(g,h.main,[14,11,20,9,30,9,34,12,34,16,31,14,29,13,25,16,26,13,22,15,19,14,17,17,15,18]);
      else if(style==='bob')shape(g,h.main,[14,11,32,10,34,13,34,18,32,17,31,14,28,15,26,15,25,14,24,15,19,15,18,14,17,20,15,21,14,18]);
      else if(style==='ponytail')shape(g,h.main,[14,12,21,9,31,10,34,12,34,17,32,16,31,14,30,16,27,13,24,15,20,16,21,14,17,17,15,20,14,18]);
      else shape(g,h.main,[14,12,16,10,31,10,34,12,34,16,31,15,30,13,28,16,26,16,26,13,23,16,21,16,20,14,17,17,16,20,14,19]);
      const X=side?22:20, X2=side?30:28, yy=17;
      if(mood==='joy'){rect(g,cut,X-1,yy+1,1);rect(g,cut,X,yy,2);rect(g,cut,X2-1,yy+1,1);rect(g,cut,X2,yy,2);}
      else if(blink){rect(g,cut,X-1,yy+1,3);rect(g,cut,X2-1,yy+1,3);}
      else {rect(g,cut,X,yy,2,3);rect(g,cut,X2,yy,side?1:2,3);}
      rect(g,blush,X-3,20,mood==='shy'?4:2);rect(g,blush,X2+1,20,mood==='shy'?3:2);
      rect(g,'#a16559',side?26:24,mood==='sad'?20:21,2);
      if(mood==='joy')rect(g,'#bd7664',side?26:24,22,2);
    }
    if(style==='crop'){
      rect(g,h.shine,23,9,4);rect(g,h.shine,20,10,3);
    }else if(style==='bob'){
      rect(g,p.band,13,12,3);rect(g,p.cloth,13,14,2);
    }else if(style==='ponytail'){
      rect(g,p.band,11,11,3,2);rect(g,p.band,10,13,2,2);
    }else if(plum){
      rect(g,'#aa8a56',11,11,6,1);rect(g,'#aa8a56',10,10,2,1);
      rect(g,'#c65f65',12,11,3,3);rect(g,'#e89b8f',13,10,1,4);
      rect(g,'#edd4a1',13,12,1);rect(g,'#caa468',11,14,1,3);rect(g,'#a6bcb1',11,17,2,2);
    }else{rect(g,p.band,18,7,7,2);rect(g,'#db735c',18,7,4);}
  }
  function cup(g){
    rect(g,cut,20,30,9,4);rect(g,'#79989a',20,31,8,2);rect(g,'#e5e4c9',21,31,6,2);
    rect(g,cut,22,34,5);rect(g,'#a67952',21,30,6);rect(g,'#dcb47b',22,30,3);
  }
  function lute(g,k){
    // A four-string moon lute: round belly, short bridge, angled neck and pegs.
    shape(g,cut,[25,33,30,29,34,23,36,23,34,28,29,34,32,37,31,41,28,43,22,43,18,41,17,37,19,33,22,32]);
    shape(g,'#c88853',[23,33,27,34,31,37,30,40,28,42,22,42,19,40,18,37,20,34]);
    shape(g,'#e1ae6b',[23,34,27,35,29,37,28,40,25,41,21,40,20,37,21,35]);
    shape(g,'#9e6747',[25,36,34,24,35,24,34,27,27,36]);
    rect(g,'#e1b476',32,26,4);rect(g,cut,35,23,2);rect(g,cut,31,26,2);
    rect(g,'#986448',23,37,4);rect(g,'#775142',22,40,4);
    hand(g,18+k,34-k);hand(g,29,29);
  }
  function picture(c,o,k,blink){
    const g=c.getContext('2d'),plum=o.look==='plum',p=costume(o.look,o.outfit,o.accent),side=o.facing!=='front',back=o.facing==='back',sit=o.pose==='sit',dy=sit?5:0;
    g.clearRect(0,0,W,H);g.imageSmoothingEnabled=false;
    if(Object.hasOwn(wardrobe,o.outfit))daywear(g,p,o.outfit,o.pose,k,back);
    else body(g,p,plum,o.pose,k,back);
    g.save();g.translate(0,dy);
    if(o.pose==='share'){
      // Elbow out, wrist steady at shoulder level. The prop/handle goes
      // UNDER this hand; face and shoulder remain clear in reverse shots.
      sleeve(g,p,18,26,16,32);
      sleeve(g,p,30,26,34,29,true);
      shape(g,cut,[32,29,34,27,35,24,38,24,38,28,35,32,32,32]);
      shape(g,p.coat,[33,29,35,27,36,25,37,25,37,28,35,30,33,31]);
      rect(g,p.cloth,35,26,3);
      const grip=localGrip(o,k);hand(g,grip.x-2,grip.y-2);
    }else if(back){sleeve(g,p,18,26,16,32);sleeve(g,p,29,26,32,32);}
    else if(o.pose==='wave'){
      sleeve(g,p,18,26,16,32);const d=[0,1,2,1][k];sleeve(g,p,31,26,35+d,24,true);hand(g,34+d,20);
    }else if(o.pose==='hold'||o.pose==='play'){
      sleeve(g,p,18,26,20,32,true);sleeve(g,p,30,26,29,32,true);
      if(o.pose==='play')lute(g,[0,1,0,0][k]);
      else {cup(g);hand(g,17,31);hand(g,27,31);}
    }else{
      let j=o.pose==='walk'?[0,1,0,-1][k]:0;
      sleeve(g,p,18,26,16+j,32+j);sleeve(g,p,30,26,32-j,32-j);
    }
    head(g,p,plum,side,o.mood,blink,back,o.hair==='snow',o.hairStyle);g.restore();
  }
  function phase(pose,t){
    const rate=pose==='walk'?5:pose==='wave'||pose==='play'?3:0;
    return (Math.floor(t*rate)%4+4)%4;
  }
  // Coordinates identify the central cell of the prop-bearing mitten. The
  // mirrored/raster-snapped position below uses exactly the same feet as draw.
  function localGrip(o,k){
    if(o.pose==='share')return {x:37,y:24};
    if(o.facing==='back')return {x:32,y:36};
    if(o.pose==='wave')return {x:36+[0,1,2,1][k],y:22};
    if(o.pose==='hold'||o.pose==='play')return {x:o.pose==='play'?31:29,y:o.pose==='play'?31:33};
    const j=o.pose==='walk'?[0,1,0,-1][k]:0;return {x:32-j,y:36-j};
  }
  function handPoint(o={}){
    const {x=0,y=0,height=U,facing='front',pose='idle',t=0}=o;
    const h=localGrip({pose,facing},phase(pose,t)),s=height/U;
    return {x:Math.round(x)+(facing==='left'?-1:1)*(h.x+.5-AX)*s,y:Math.round(y)+(h.y+.5+(pose==='sit'?5:0)-AY)*s};
  }
  // Limited pose bank per destination; no per-frame geometry or clocks.
  const banks=new WeakMap();
  function draw(ctx,opts={}){
    const {x=0,y=0,height=U,t=0,look='ink',facing='front',pose='idle',mood='calm',hair='dark',outfit='robe',hairStyle='bun'}=opts;
    const accent=typeof opts.accent==='string'&&/^#[\da-f]{6}$/i.test(opts.accent)?opts.accent.toLowerCase():undefined;
    if(![x,y,height,t].every(Number.isFinite)||height<=0)return;
    const k=phase(pose,t);
    const cycle=((t+(look==='plum'?.8:0))%4.8+4.8)%4.8,blink=cycle>=4.59&&cycle<4.73;
    let bank=banks.get(ctx.canvas);if(!bank){bank=new Map();banks.set(ctx.canvas,bank);}
    const key=[look,facing==='left'?'right':facing,pose,mood,hair,outfit,hairStyle,accent,k,blink?1:0].join('|');
    let c=bank.get(key);
    if(!c){
      c=ctx.canvas.ownerDocument?.createElement('canvas')??new OffscreenCanvas(W,H);c.width=W;c.height=H;
      picture(c,{look,facing,pose,mood,hair,outfit,hairStyle,accent},k,blink);if(bank.size>=128)bank.clear();bank.set(key,c);
    }
    const scale=height/U,flip=facing==='left'?-1:1;
    ctx.save();
    try{ctx.imageSmoothingEnabled=false;ctx.translate(Math.round(x),Math.round(y));ctx.scale(flip,1);ctx.drawImage(c,-AX*scale,-AY*scale,W*scale,H*scale);}
    finally{ctx.restore();}
  }
  globalThis.PocketCast=Object.freeze({draw,handPoint});
})();
