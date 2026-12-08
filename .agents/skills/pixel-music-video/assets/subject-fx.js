// Paint one transparent subject, in its own local coordinates. Leave some empty
// space around hair/cuffs inside w×h so detached flecks have room to travel.
// progress: 0 = intact, 1 = gone. Reverse progress to gather the same flecks.
(() => {
  const pools=new WeakMap();
  const clamp=n=>Math.max(0,Math.min(1,n));
  function make(canvas){
    const c=canvas.ownerDocument?.createElement('canvas')??new OffscreenCanvas(1,1);
    return c.getContext('2d');
  }
  // Fixed for a given cell and seed, independent of seeking and render order.
  function hash(n){
    n=Math.imul(n^(n>>>16),0x21f0aaad);
    n=Math.imul(n^(n>>>15),0x735a2d97);
    return ((n^(n>>>15))>>>0)/4294967296;
  }
  function subject(ctx,{x,y,w,h,progress,cell=2,seed=1},draw){
    if(![x,y,progress].every(Number.isFinite)||![w,h,cell].every(v=>Number.isSafeInteger(v)&&v>0)||!Number.isSafeInteger(seed))
      throw Error('PixelFX.subject: expected finite position/progress, positive integer size/cell, and integer seed');
    const t=clamp(progress);
    if(t===1)return; // No erasing: the underlying scenery belongs to the caller.
    let pool=pools.get(ctx.canvas);
    if(!pool){pool=[make(ctx.canvas),make(ctx.canvas)];pools.set(ctx.canvas,pool);}
    const [source,scatter]=pool;
    const prep=g=>{
      if(g.canvas.width!==w)g.canvas.width=w;if(g.canvas.height!==h)g.canvas.height=h;
      g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';
      g.imageSmoothingEnabled=false;g.clearRect(0,0,w,h);
    };
    prep(source);source.save();
    try{draw(source);}finally{source.restore();}
    let image=source.canvas;
    if(t>0){
      prep(scatter);image=scatter.canvas;
      for(let j=0;j<h;j+=cell)for(let i=0;i<w;i+=cell){
        const key=Math.imul(i/cell+1,73856093)^Math.imul(j/cell+1,19349663)^seed;
        const u=hash(key),v=hash(key^0x5f356495);
        const begin=.33*(j/h)+.2*u, end=begin+.25+.2*v;
        if(t>=end)continue;
        const p=clamp((t-begin)/(end-begin)),e=p*p*(3-2*p);
        const dx=Math.round((.2+1.3*v)*Math.min(w*.12,cell*6)*e);
        const dy=-Math.round((.5+u)*Math.min(h*.16,cell*8)*e);
        const sw=Math.min(cell,w-i),sh=Math.min(cell,h-j);
        scatter.globalAlpha=1-e;
        scatter.drawImage(source.canvas,i,j,sw,sh,i+dx,j+dy,sw,sh);
      }
    }
    ctx.save();
    try{
      const xx=Math.round(x),yy=Math.round(y),bounds=new Path2D();
      bounds.rect(xx,yy,w,h);ctx.clip(bounds);ctx.globalCompositeOperation='source-over';
      ctx.imageSmoothingEnabled=false;ctx.drawImage(image,xx,yy);
    }
    finally{ctx.restore();}
  }
  globalThis.PixelFX=Object.freeze({subject});
})();
