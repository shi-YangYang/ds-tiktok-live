// Original pixel players: a traveller (ink hair, vermilion tie) and a keeper
// (hairpin, two beads, crossed silk collar). All poses share one foot origin.
// Copy into the project and edit the masks/palettes to design a different cast.
// Classic script; no imports, fonts, clock, random numbers, or network.
(() => {
  'use strict';
  const round = Math.round;
  const clamp = n => Math.min(1, Math.max(0, n));
  // Each row is already a pixel cluster, not a scaled vector outline.
  // Left: back of the skull. Right: forehead, bridge of nose and chin.
  const FACE = [
    '      oooooooo', '    oohhhhmhhhoo', '  oohhmmlllmmhhho',
    ' ohhhmlmmhhmllmhho',' ohhmmlmhhmhhmlmhho','ohhmmhmhhmmhhhmmhho',
    'ohhmhhmhhtffthffmho','ohhmhmhttffffhfftho','ohhhhmhtfffffffffto',
    'ohhmhhttfffffffffto','ohhmhhtffffffffffft',' ohhhhttffffffffffft',
    ' ohhhhtfffffffffffft','  ohhhtfffffffffffft','  ohhhtffccfffffffft',
    '   ohhhttffffffffft','    ohhhttfffffffts','     ohhhtttffttt',
    '      ohhnttttt','       ohhnntt'
  ];
  const BACK = [
    '       oooooo','     oohhhhmhoo','   oohhmmmlmhhho','  ohhhmmlhmhmmhho',
    ' ohhmmlmhmmhmmlhho',' ohhmmlmhmmhmmhho','ohhmmhmmlhhmhmmlho','ohmmhmmlhhmhhmmlho',
    'ohhmmlhhmmhhmhmhho','ohmmlhhhmhhmmhmhho',' ohmmhhhmhhmmhhhho',' ohmmhhmhhhmmmhhho',
    ' ohhhmmhhmmhhmhhho',' ohhmhhhmhmmhmhho','  ohhmhhmhhmhhmho','  ohmmhhhhmmhmmho',
    '   ohmmhhmhmhhho','   ohhmhhmmhmhho','    ohhhhmmhhho','     ohmhhhmho','      ohhhhoo'
  ];
  const cache = new Map();
  const rows = arr => arr.map(row => [...row.matchAll(/([^ ])\1*/g)].map(m=>[m.index,m[0].length,m[1]]));
  const faceRows = rows(FACE), backRows = rows(BACK);
  const ink = '#282333';
  const mix = (a,b,k) => '#'+[1,3,5].map(i=>round(parseInt(a.slice(i,i+2),16)*(1-k)+parseInt(b.slice(i,i+2),16)*k).toString(16).padStart(2,'0')).join('');
  const dark = ['#282435','#342e43','#48445a','#625c72'];
  const light = ['#665b76','#9b96a8','#c4c3d3','#eee9de'];
  const cloth = {
    traveller:['#263044','#344a65','#476784','#6683a0','#9eaec1','#ded5c3','#b47c4f'],
    keeper:['#766c7c','#9d92a3','#c7bbc2','#e8dbd5','#eee1d5','#fcf1db','#aa5562']
  };
  function palette(w,aged) {
    const step=round(clamp(aged)*12),key=w+':'+step;
    if(cache.has(key))return cache.get(key);
    const k=step/12, hair=dark.map((v,i)=>mix(v,light[i],k));
    const p={o:hair[0],h:hair[1],m:hair[2],l:hair[3],f:'#f3ccab',t:'#ddb195',s:'#f8d7b7',n:'#b87f75',c:'#e5a18e',d:'#774e58', r:'#af454d',R:'#e47666',j:'#578e92',J:'#a2d6c0',iv:'#fff1d6',gold:'#d2a45e', cloth:cloth[w?'keeper':'traveller']};
    cache.set(key,p);return p;
  }
  function box(g,c,x,y,w=1,h=1){g.fillStyle=c;g.fillRect(round(x),round(y),round(w),round(h));}
  function stroke(g,c,x,y,X,Y,w=1) {
    x=round(x);y=round(y);X=round(X);Y=round(Y);
    const dx=Math.abs(X-x),dy=-Math.abs(Y-y),sx=X>x?1:-1,sy=Y>y?1:-1;let err=dx+dy;
    for(;;){box(g,c,x,y,w,w);if(x===X&&y===Y)break;const e=2*err;if(e>=dy){err+=dy;x+=sx;}if(e<=dx){err+=dx;y+=sy;}}
  }
  function patch(g,c,...v) {
    const xs=v.filter((_,i)=>!(i&1)),ys=v.filter((_,i)=>i&1), n=xs.length;
    g.fillStyle=c;
    for(let y=Math.round(Math.min(...ys));y<Math.max(...ys);y++){
      const z=y+.5,hits=[];
      for(let a=n-1,b=0;b<n;a=b++){if((ys[a]>z)!==(ys[b]>z))hits.push(xs[a]+(z-ys[a])*(xs[b]-xs[a])/(ys[b]-ys[a]));}
      hits.sort((a,b)=>a-b);
      for(let i=0;i+1<hits.length;i+=2){const lo=Math.ceil(hits[i]-.5),hi=Math.ceil(hits[i+1]-.5);if(hi>lo)g.fillRect(lo,y,hi-lo,1);}
    }
  }
  function mask(g,map,x,y,p){map.forEach((r,i)=>r.forEach(([dx,w,k])=>box(g,p[k],x+dx,y+i,w,1)));}
  function rearHair(g,p,w,hx,hy,wind,pony) {
    // Two tapered locks: one swings free; the other stays at the collar.
    const L=wind,off=pony?1:0;
    g.save();g.translate(hx,hy);
    patch(g,p.o,-7,-8,-2,-9,1,-5,-2,5,-4,15,-6+L,22,-10+L,26,-9+L,21,-14+L,24,-13+L,19,-15+L,20,-13+L,14,-12,7);
    patch(g,p.h,-7,-6,-3,-6,-2,1,-5,10,-6,16,-10+L,22,-8+L,16,-12+L,19,-10+L,11,-10,5);
    stroke(g,p.m,-8,-2,-10,8);stroke(g,p.m,-10,9,-11+L,16);stroke(g,p.l,-8,0,-9,4);
    if(w){patch(g,p.m,-6,4,-2,4,0,12,-1,19,-5+L,21,-4,16,-6,11);box(g,p.r,-8,6+off,5,2);box(g,p.R,-8,6+off,3); }
    g.restore();
  }
  function head(g,p,w,hx,hy,o) {
    const back=!!o.back, ox=-10, oy=-10;
    g.save();g.translate(hx,hy);
    if(w) {
      // An oblong jade pin and two bead drops, invariant even when the hair whitens.
      patch(g,p.o,-9,-5,-13,-7,-14,-11,-12,-13,-9,-13,-6,-10,-5,-6);
      box(g,p.m,-12,-11,3);box(g,p.l,-12,-10,2);
    } else {
      patch(g,p.o,-8,-6,-10,-8,-11,-11,-9,-15,-6,-17,-2,-17,1,-15,2,-12,1,-9,-3,-7);
      patch(g,p.h,-8,-8,-9,-11,-6,-15,-2,-15,0,-13,-1,-10,-4,-9);
      box(g,p.m,-7,-13,4);box(g,p.l,-7,-14,3);box(g,p.r,-7,-10,8,2);box(g,p.R,-6,-10,4);
      stroke(g,p.r,-7,-9,-12,-6);box(g,p.R,-12,-6,2);
    }
    mask(g,back?backRows:faceRows,ox,oy,p);
    if(back){stroke(g,p.m,-3,-6,-5,5);stroke(g,p.l,-4,-4,-5,-1);}
    else {
      // Three-quarter view: rounding both cheeks and turning the far eye into a
      // half iris reads as a face, not a nose projecting from a one-eyed profile.
      const shift=o.gaze==='away'?-1:0, down=o.gaze==='down'?1:0;
      box(g,'#a47978',-2,-5,3);box(g,'#bc9088',1,-5+(o.brow>.6?1:0),2);
      box(g,'#ae8682',7,-4,2);
      if(o.closed){
        stroke(g,'#504354',-3,0,-2,1);box(g,'#504354',-1,2,4);box(g,'#504354',3,1);
        box(g,'#594851',7,1,2);
      }else{
        // The foreground eye has a stepped silhouette and is six cells tall;
        // its white rim, two-tone iris, dark pupil and glint survive the wide shot.
        box(g,'#544457',-2,-2,5);box(g,'#544457',-3,-1,7);box(g,'#544457',-4,0,7);
        box(g,'#fff3dd',-2,-1,5,5);box(g,'#fff3dd',-3,0,7,3);
        box(g,'#e5d6c8',-2,3,5);box(g,'#e1ad9e',0,4,2);
        const ex=shift-1,ey=-1+down;
        box(g,'#39485c',ex,ey,3,4);box(g,'#526b85',ex-1,ey+1,5,2);
        box(g,'#2f3a50',ex+1,ey,2,3);box(g,'#89afbe',ex,ey+3,3);
        box(g,'#c0d6d8',ex,ey+3);box(g,'#fff8df',ex,ey,2);box(g,'#e4f0e8',ex-1,ey+1);
        box(g,'#665262',6,-1,3);box(g,'#fff3dd',6,0,3,3);
        box(g,'#445268',7,0,2,2);box(g,'#8aa8b7',7,2,2);box(g,'#f2eedc',7,0);
      }
      box(g,'#ecb49f',-3,4,3);box(g,'#f6c7ae',-2,5,2);
      box(g,'#e0a991',5,3);box(g,'#f8d6b7',6,3);
      box(g,'#ba7e7c',3,5,2);
      if(o.mouth>.35){box(g,'#a26c73',4,5,1,2);box(g,'#e19c94',3,6);}
      if(o.tear>.05){const len=1+round(o.tear*2);box(g,'#aed4d8',-1,4,1,len);box(g,'#eff0e0',-1,3+len);}
      if(w){patch(g,p.m,-7,-6,-5,-7,-3,-5,-4,-1,-4,3,-6,6,-7,7,-6,2);}
      else {stroke(g,p.m,-5,-5,-5,1);box(g,p.m,-5,2,2);box(g,p.h,-4,3,2);}
    }
    if(w){ stroke(g,p.gold,-11,-7,-6,-4);box(g,p.j,-12,-8,3,2);box(g,p.J,-12,-8,2);box(g,p.r,-10,-3,3,2);box(g,p.j,-11,-3,1,5);box(g,p.J,-11,2,1,2);box(g,p.gold,-8,-2,1,4);box(g,p.iv,-8,2,1,1);}
    else {box(g,p.r,-8,-9,6,2);box(g,p.R,-8,-9,3);}
    g.restore();
  }
  function boot(g,x,y,c){box(g,ink,x,y-4,5,4);box(g,c,x,y-4,4);box(g,ink,x+1,y-2,6,2);box(g,'#796d6e',x+1,y-1,5);}
  function arm(g,p,w,near,sx,sy,h,hold){
    const c=p.cloth, ex=round(sx+(h[0]-sx)*.34)-(near?2:3),ey=round(Math.max(sy+4,h[1]+2)),hx=round(h[0]),hy=round(h[1]);
    patch(g,near?c[0]:ink,sx-2,sy-2,sx+3,sy,sx+4,sy+4,ex+4,ey-1,hx-1,hy-3,hx+2,hy+1,ex+2,ey+4,ex-3,ey+3,sx-3,sy+4);
    patch(g,near?c[2]:c[1],sx-2,sy,sx+2,sy,sx+3,sy+3,ex+2,ey,hx-2,hy-2,hx,hy,ex+1,ey+2,ex-2,ey+2,sx-2,sy+3);
    stroke(g,near?c[3]:c[2],sx-1,sy+2,ex-1,ey-1);
    box(g,near?c[5]:c[4],hx-3,hy-2,2,4);box(g,w?p.r:p.gold,hx-2,hy-2,1,3);
    box(g,p.n,hx-1,hy-1,4,3);box(g,p.f,hx-1,hy-1,3,2);box(g,p.s,hx,hy-2,2,1);
    if(hold){g.save();hold(g,{x:hx,y:hy});g.restore();box(g,p.t,hx,hy,2,2);box(g,p.s,hx,hy,2);}
  }
  // Pose coordinates are native grid units relative to feet, even when flipped.
  // hand/otherHand: [x,y]; attached props: hold(ctx,{x,y}), otherHold likewise.
  function drawBody(g,o={}) {
    const w=o.cast==='keeper',p=palette(w,o.silver||0), c=p.cloth;
    const dir=o.facing==='left'?-1:1, s=o.scale??1, bend=round(o.bend||0), seated=!!o.seated, kneel=!!o.kneel;
    const walk=o.walk?Math.sin(o.phase||0):0,swing=round(walk*3),lift=o.walk&&Math.abs(walk)>.72?-1:0;
    const hy=-36+bend+round(o.headTilt||0)+lift+(kneel?5:0),hx=round(bend*.35)+(o.back?0:1);
    const sy=-29+bend+lift+(kneel?4:0),hip=(seated?-15:kneel?-12:-19)+round(bend*.25),hem=seated?-7:kneel?-4:-6;
    const far=o.otherHand||[-4,-18],near=o.hand||[8,-19];
    g.save();g.translate(round(o.x||0),round(o.y||0));g.scale(dir*s,s);
    rearHair(g,p,w,hx,hy,round(o.wind??(walk*2)),o.ponytail);
    if(!seated&&!kneel){boot(g,-6+swing,0,c[1]);boot(g,2-swing,0,c[2]);}
    if(kneel){boot(g,-9,0,c[1]);boot(g,3,0,c[2]);} else if(seated){boot(g,-4,0,c[1]);boot(g,4,0,c[2]);}
    // Broad robe, narrow waist, overlapping skirt and two trim paths.
    patch(g,c[0],-5,sy-2,4,sy-2,8,sy+2,7,hip,9,hem-3,11,hem,-1,hem+2,-10,hem,-8,hip,-9,sy+4);
    patch(g,c[2],-5,sy-1,3,sy-1,6,sy+2,5,hip,8,hem-1,-2,hem,-8,hem-1,-6,hip,-7,sy+4);
    patch(g,c[1],-6,hip,-2,hip,-4,hem,-8,hem-1);
    patch(g,c[3],2,hip,4,hip,7,hem-2,4,hem-1);
    stroke(g,c[0],0,hip+2,-1,hem-1);stroke(g,c[3],-4,hip+4,-6,hem-2);
    box(g,c[4],-8,hem,5);box(g,w?p.r:c[3],1,hem,5);box(g,c[0],-7,hip-1,14,3);box(g,w?p.r:'#78584f',-7,hip-1,13,2);box(g,p.gold,1,hip-1,3,2);box(g,p.iv,2,hip-1);
    if(!w){ // A little bronze-bound traveller's case. No added weapon.
      stroke(g,'#4c3d41',-5,hip,-9,hem+2,2);box(g,p.gold,-9,hem,2);box(g,'#b26a56',-10,hem+2,2,2);
    }else {stroke(g,p.r,3,hip+1,5,hip+6);box(g,p.gold,5,hip+7);}
    if(!o.back){
      patch(g,c[4],-6,sy,-3,sy-2,1,sy+2,4,sy-2,7,sy,3,sy+4,0,sy+8,-2,sy+4);
      stroke(g,w?p.r:c[5],4,sy-1,0,sy+5);stroke(g,c[1],0,sy+6,-3,sy+9);
      if(!w){box(g,c[5],-6,sy,4,2);box(g,c[4],-7,sy+1,2,2);box(g,c[5],4,sy,3,2);}
      else {box(g,p.r,0,sy+5,2);box(g,p.gold,1,sy+5);}
    }
    arm(g,p,w,false,-3,sy+3,far,o.otherHold);
    head(g,p,w,hx,hy,o);
    // The nearer arm can veil the chin when deliberately raised, never the eyes at rest.
    arm(g,p,w,true,3,sy+2,near,o.hold);
    g.restore();
  }
  // Drawing hundreds of source cells under a fractional camera transform can
  // leave lines at their joins. Stamp a completed, native-resolution sprite once.
  const stamps=new WeakMap();
  function draw(g,o={}) {
    let stamp=stamps.get(g.canvas);
    if(!stamp){
      const c=g.canvas.ownerDocument?g.canvas.ownerDocument.createElement('canvas'):new OffscreenCanvas(128,128);
      c.width=c.height=128;stamp=c.getContext('2d');stamps.set(g.canvas,stamp);
    }
    stamp.clearRect(0,0,128,128);
    drawBody(stamp,{...o,x:64,y:92,scale:1,facing:'right'});
    const sc=o.scale??1,dir=o.facing==='left'?-1:1;
    g.save();g.translate(round(o.x||0),round(o.y||0));g.scale(dir*sc,sc);g.imageSmoothingEnabled=false;
    g.drawImage(stamp.canvas,-64,-92);g.restore();
  }
  function portrait(g,o={}) {
    // Crop the *same* face, hairpin and clothing. Anchor x,y at the centre of the face.
    const sc=o.scale||4,face=o.facing==='left'?-1:1;
    draw(g,{...o,x:(o.x||0)-face*sc,y:(o.y||0)+36*sc,scale:sc,hand:o.hand||[5,-12],otherHand:o.otherHand||[-5,-12]});
  }
  globalThis.PixelActors=Object.freeze({draw,portrait});
})();
