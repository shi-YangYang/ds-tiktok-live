// Optional local Canvas helpers, on the film's logical pixel grid.
(() => {
  const buffers = new WeakMap();
  function reflection(ctx, {x,y,w,h,waterY,t=0,opacity=.25,compression=.44,amplitude=1}, draw) {
    w=Math.ceil(w);h=Math.ceil(h); if(w<1||h<1||compression<=0||opacity<=0)return;
    let c=buffers.get(ctx.canvas);
    if(!c){c=ctx.canvas.ownerDocument.createElement('canvas');buffers.set(ctx.canvas,c);}
    if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;
    const g=c.getContext('2d');g.save();
    try{g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,w,h);g.imageSmoothingEnabled=false;draw(g);}finally{g.restore();}
    ctx.save();
    try {
      ctx.globalAlpha*=Math.min(1,opacity);ctx.imageSmoothingEnabled=false;
      const top=Math.round(waterY+(waterY-(y+h))*compression), height=Math.max(1,Math.round(h*compression));
      for(let j=0;j<height;j++){
        const yy=top+j;if(yy<waterY||j%4===3)continue;
        const sy=Math.max(0,h-1-Math.floor(j*h/height));
        ctx.drawImage(c,0,sy,w,1,Math.round(x+amplitude*Math.sin(t*.9+j*.65)), yy,w,1);
      }
    }finally{ctx.restore();}
  }
  function hangingTag(g,{hook:[x,y],swing=0,drop=5,width=42,height=12,text='',size=8,face='#dec598',ink='#352c36',cord='#906642'}) {
    g.save();
    try{
      g.translate(Math.round(x),Math.round(y));g.rotate(swing);g.fillStyle=cord;g.fillRect(0,0,1,drop+1);
      g.fillStyle=ink;g.fillRect(-Math.floor(width/2),drop,width,height);
      g.fillStyle=face;g.fillRect(-Math.floor(width/2)+1,drop+1,width-2,height-2);
      g.fillStyle=ink;g.font='600 '+size+'px "Songti SC","STSong","SimSun",serif';
      g.textAlign='center';g.textBaseline='middle';g.fillText(text,0,drop+height/2+.5,width-4);
    }finally{g.restore();}
  }
  window.PixelProps=Object.freeze({reflection,hangingTag});
})();
