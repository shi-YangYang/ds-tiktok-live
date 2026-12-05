// Portable, optional shot helpers. Concatenate before the project's Canvas art.
// Coordinates refer to the native pixel grid, not the MP4's export dimensions.
(() => {
  const layers = new WeakMap(), worlds = new WeakMap();
  const clamp = n => Math.min(1, Math.max(0, n));
  const ease = u => { const k=clamp(u); return k*k*(3-2*k); };
  function layer(canvas) {
    const out=canvas.ownerDocument.createElement('canvas');
    out.width=canvas.width; out.height=canvas.height;
    return out.getContext('2d');
  }
  function clean(c,draw) {
    c.save();
    try {
      c.setTransform(1,0,0,1,0,0); c.globalAlpha=1; c.globalCompositeOperation='source-over';
      c.clearRect(0,0,c.canvas.width,c.canvas.height); c.imageSmoothingEnabled=false;
      draw(c);
    } finally { c.restore(); }
  }
  function validPose(p) { return Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&p[2]>0; }
  // A locked set is the default for incidental reframing. For a genuinely small
  // travelling shot opt in with motion:'move'; motion:'hold' always locks.
  function frame(ctx,{from,to=from,motion='auto'},u,drawWorld) {
    if(!validPose(from)||!validPose(to)||!Number.isFinite(u)||!['auto','move','hold'].includes(motion))throw Error('camera: check pose, time and motion');
    const [x0,y0,z0]=from,[x1,y1,z1]=to;
    const locked=motion==='hold'||(motion==='auto'&&Math.hypot(x1-x0,y1-y0)*Math.min(z0,z1)<12&&Math.abs(Math.log(z1/z0))<.085);
    const k=locked?0:ease(u), z=z0+(z1-z0)*k;
    // Interpolate the projection endpoints. For any fixed world landmark its
    // screen position is monotonic; rounding translation separately from zoom
    // made roof edges alternate between adjacent pixels during a slow push.
    const cx=ctx.canvas.width/2, cy=ctx.canvas.height/2;
    const tx=Math.round(cx-x0*z0)*(1-k)+Math.round(cx-x1*z1)*k;
    const ty=Math.round(cy-y0*z0)*(1-k)+Math.round(cy-y1*z1)*k;
    // Rasterise adjacent one-pixel fills on one native world surface first.
    // Scaling each fill separately produces hairline seams even on a tripod.
    const pad=2, left=Math.floor(-tx/z)-pad,top=Math.floor(-ty/z)-pad;
    const w=Math.ceil(ctx.canvas.width/Math.min(z0,locked?z0:z1))+pad*2+1;
    const h=Math.ceil(ctx.canvas.height/Math.min(z0,locked?z0:z1))+pad*2+1;
    let world=worlds.get(ctx.canvas);if(!world){world=layer(ctx.canvas);worlds.set(ctx.canvas,world);}
    if(world.canvas.width!==w)world.canvas.width=w;if(world.canvas.height!==h)world.canvas.height=h;
    clean(world,g=>{g.translate(-left,-top);drawWorld(g);});
    ctx.save();
    try {ctx.imageSmoothingEnabled=false;ctx.translate(tx,ty);ctx.scale(z,z);ctx.drawImage(world.canvas,left,top);}
    finally {ctx.restore();}
  }
  // Use at a deliberate change of place. Both callbacks paint self-contained
  // shots at absolute song time; match a silhouette or line of sight in-frame.
  function cross(ctx,u,drawOutgoing,drawIncoming) {
    if(!Number.isFinite(u))throw Error('cross: invalid phase');
    const k=ease(u);
    if(k===0||k===1){ctx.save();try{(k?drawIncoming:drawOutgoing)(ctx);}finally{ctx.restore();}return;}
    let pair=layers.get(ctx.canvas);
    const {width:w,height:h}=ctx.canvas;
    if(!pair||pair[0].canvas.width!==w||pair[0].canvas.height!==h){
      pair=[layer(ctx.canvas),layer(ctx.canvas),layer(ctx.canvas)];layers.set(ctx.canvas,pair);
    }
    const [out,into,mix]=pair;
    clean(out,drawOutgoing);clean(into,drawIncoming);
    clean(mix,g=>{
      g.globalAlpha=1-k;g.drawImage(out.canvas,0,0);
      g.globalCompositeOperation='lighter';g.globalAlpha=k;g.drawImage(into.canvas,0,0);
    });
    ctx.save();
    try {ctx.imageSmoothingEnabled=false;ctx.drawImage(mix.canvas,0,0);}finally{ctx.restore();}
  }
  window.PixelCamera=Object.freeze({frame,cross});
})();
