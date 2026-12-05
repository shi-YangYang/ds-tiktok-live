// Embedded verbatim in the standalone composition page. No network, wall clock
// or previous frame state. Only artwork participates; lyrics are separate DOM.
export function paintTransition(g, from, into, effect, phase) {
  const w=g.canvas.width,h=g.canvas.height, p=Math.max(0,Math.min(1,phase));
  const ease=x=>x*x*(3-2*x);
  const mix=k=>{
    g.globalCompositeOperation='lighter';
    g.globalAlpha=1-k;g.drawImage(from,0,0);
    g.globalAlpha=k;g.drawImage(into,0,0);
    g.globalAlpha=1;g.globalCompositeOperation='source-over';
  };
  g.save();
  try{
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w,h);g.imageSmoothingEnabled=false;
    if(p===0||p===1){g.drawImage(p?into:from,0,0);return;}
    if(effect.type==='match-dissolve'){mix(p);return;}
    if(effect.type==='light-bridge'){
      // One exposure lifting out of a real highlight, not a flashing loop.
      const [ox,oy]=effect.origin,x=ox*w,y=oy*h;
      mix(ease(p));const amount=Math.sin(Math.PI*p)**2;
      const radius=Math.max(Math.hypot(x,y),Math.hypot(w-x,y),Math.hypot(x,h-y),Math.hypot(w-x,h-y));
      const light=g.createRadialGradient(x,y,0,x,y,Math.max(1,radius*(.05+1.14*amount)));
      light.addColorStop(0,'rgba(255,250,233,.94)');light.addColorStop(.5,'rgba(254,248,234,.83)');light.addColorStop(1,'rgba(249,246,241,0)');
      g.globalAlpha=amount;g.fillStyle=light;g.fillRect(0,0,w,h);
      g.translate(x,y);g.fillStyle='#fffdf2';
      for(let i=0;i<8;i++){
        g.rotate(Math.PI/4);const length=(i%2?.07:.16)*Math.min(w,h)*amount;
        const half=Math.max(.5,Math.min(w,h)*.004)*amount;
        g.beginPath();g.moveTo(0,-half);g.lineTo(length,0);g.lineTo(0,half);g.fill();
      }return;
    }
    if(effect.type==='color-wash'){
      g.drawImage(p<.5?from:into,0,0);
      g.fillStyle=effect.tint??'#fff1d6';
      g.globalAlpha=ease(Math.min(1,Math.min(p,1-p)/.42));
      g.fillRect(0,0,w,h);return;
    }
    if(effect.type==='motif-cover'){
      // The new take is cut under a fully opaque field. Circle centres and lag
      // are spatial hashes, never randomised by time. At the peak even corners cover.
      g.drawImage(p<.5?from:into,0,0);
      g.fillStyle=effect.tint??'#edf3fa';
      const grow=Math.min(1,Math.min(p,1-p)/.42), nx=Math.max(3,Math.round(5*w/Math.max(w,h))),ny=Math.max(3,Math.round(5*h/Math.max(w,h)));
      const cw=w/nx,ch=h/ny,R=.75*Math.hypot(cw,ch)+1;
      const hash=n=>((Math.imul((n+1)*31,2654435761)>>>0)%997)/997;
      for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
        const n=i+j*nx, lag=.34*hash(n+13);
        const k=ease(Math.max(0,(grow-lag)/(1-lag)));if(!k)continue;
        const x=cw*(i+.3+.4*hash(n)),y=ch*(j+.3+.4*hash(n+31));
        g.beginPath();g.arc(x,y,R*k,0,Math.PI*2);g.fill();
      }return;
    }
    throw Error('未支持的镜头转场：'+effect.type);
  }finally{g.restore();}
}
