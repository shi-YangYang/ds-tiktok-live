// Original teaching scene. Local system lettering on a 320 × 180 pixel grid.
(() => {
  const W=320,H=180,TAU=Math.PI*2,round=Math.round;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  const between=(t,a,b)=>ease((t-a)/(b-a));
  const noise=i=>{const n=Math.sin(i*51.73+11.2)*32723.9;return n-Math.floor(n)};
  const P={ink:'#2d303c',hair:'#363341',lock:'#4c4656',glint:'#6b6075',
    coat:'#435873',blue:'#5f7892',silk:'#90a5ac',waist:'#59655b',
    cheek:'#d69d8d',skin:'#ebc9ab',snow:'#f1e9d6',knot:'#b85648',cord:'#e58b6a'};
  window.drawArt=(g,t,shot,intro)=>{
    g.save(); g.scale(g.canvas.width/W,g.canvas.height/H); g.imageSmoothingEnabled=false;
    // A two-second prelude is one shot, not three tiny cards. Hold for a read,
    // then pull back from the chime's inscription to both chime and traveller.
    const pull=between(t,.97,1.96),z=1+1.9*(1-pull);
    const focusX=88+(160-88)*pull,focusY=68+(90-68)*pull;
    g.translate(round(W/2-z*focusX),round(H/2-z*focusY));g.scale(z,z);
    const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(round(x),round(y),w,h)};
    // Scan lines and integer strokes keep all silhouettes on the native grid.
    const poly=(pts,c)=>{
      const xy=pts.map(round); let lo=H,hi=-1;
      for(let i=1;i<xy.length;i+=2){lo=Math.min(lo,xy[i]);hi=Math.max(hi,xy[i])}
      for(let y=Math.max(0,lo);y<Math.min(H,hi);y++){
        const hits=[];
        for(let i=0,j=xy.length-2;i<xy.length;j=i,i+=2){
          const a=xy[j+1],b=xy[i+1],m=y+.5;
          if((a<=m&&m<b)||(b<=m&&m<a))hits.push(xy[j]+(m-a)*(xy[i]-xy[j])/(b-a));
        }
        hits.sort((a,b)=>a-b);
        for(let i=0;i<hits.length;i+=2){const x=Math.ceil(hits[i]-.5); rect(x,y,Math.ceil(hits[i+1]-.5)-x,1,c)}
      }
    };
    const line=(x,y,u,v,c,w=1)=>{
      x=round(x);y=round(y);u=round(u);v=round(v);
      const dx=Math.abs(u-x),dy=-Math.abs(v-y),sx=x<u?1:-1,sy=y<v?1:-1;let err=dx+dy;
      for(;;){rect(x,y,w,w,c);if(x===u&&y===v)break;const z=2*err;if(z>=dy){err+=dy;x+=sx}if(z<=dx){err+=dx;y+=sy}}
    };
    const sprig=(x,y,s,c,flip)=>{
      const a=flip*s;
      line(x,y,x+12*a,y-6*s,c);
      for(const [u,v,ex,ey] of [[3,-1,5,-7],[6,-3,12,-1],[9,-4,12,-10],[12,-6,18,-8]])
        poly([x+u*a,y+v*s,x+(u+2)*a,y+(v-1)*s,x+ex*a,y+ey*s],c);
    };
    // Withhold the darkest values for the actor. Place heavier stems at the edges.
    rect(0,0,W,H,'#e7d9c3');rect(226,12,17,1,'#f4e9cf');rect(222,13,23,3,'#f4e9cf');rect(220,16,27,8,'#f4e9cf');rect(222,24,23,3,'#f4e9cf');rect(226,27,15,1,'#f4e9cf');
    poly([0,52,23,45,40,49,66,30,79,32,98,20,117,27,144,52,176,38,191,40,212,33,226,41,245,25,260,27,290,46,320,31,320,104,0,104],'#b9b8b4');
    poly([0,62,25,51,39,57,63,53,82,60,105,47,126,48,154,62,184,53,201,59,230,46,246,51,270,38,282,42,310,58,320,56,320,110,0,110],'#a7afa7');
    function cane(x,top,base,w,c,lip,leaves,seed){
      const lean=(noise(seed)-.5)*8;line(x,base,x+lean,top,c,w);
      for(let y=top+6; y<base-3;y+=Math.max(12,w*4+4)){
        const xx=x+lean*(base-y)/(base-top);rect(xx-1,y,w+2,1,lip);
        if(noise(seed+y)>.42)sprig(xx,y,.68+w*.07,leaves,(y+seed)%3===0?-1:1);
      }
    }
    for(let i=0;i<23;i++)cane(i*15+noise(i)*13,-13,90,1,'#a6b4a8','#96a59a','#a1ad9f',i+100);
    for(const [i,x] of [-5,6,31,45,69,117,139,199,227,271,297,309,325].entries())
      cane(x,-14-i%6*5,91,2,'#829b89','#738d80','#899e88',i+52);
    rect(0,83,W,28,'#c3c7b8');
    for(let i=0;i<38;i++)rect(noise(i+56)*W,85+(i%4)*6,4+Math.floor(noise(i)*21),1,'#b1c0b4');
    for(const [i,x] of [-7,2,18,56,278,306,320].entries())
      cane(x,-17+i%2*7,101,3,'#718877','#627b69','#758e70',i+13);
    // Sparse wind-blown leaves, then the stone abutments in front of the water.
    for(let i=0;i<6;i++){const x=(52*i+8*t)%336-8,y=35+i*9+2*Math.sin(t*1.8+i);line(x,y,x+3,y-1,'#b9ad89')}
    rect(0,126,W,54,'#879fa4');
    for(let i=0;i<50;i++){const x=(noise(i+13)*W+t*(1+i%3))%(W+18)-9,y=132+noise(i+92)*47;rect(x,y,i%11+2,1,i%3?'#a3b6b1':'#778f98')}
    for(const [a,b] of [[0,53],[248,320]])poly([a,113,b,113,b-3,137,b-12,143,a,145], '#9c9e90');
    for(let i=0;i<25;i++){const x=(i<13?0:249)+noise(10+i)*50;rect(x,128+noise(67+i)*12,2+i%4,1,'#838d84')}
    // One continuous bridge: the distinctive post at x=164 anchors both shots.
    for(const x of [40,131,242]){rect(x,124,6,30,'#686e61');rect(x+5,124,2,28,'#808576');line(x+7,142,x+22,128,'#73786a',2)}
    rect(0,119,W,9,'#727866');rect(0,119,W,2,'#d1c5a5');rect(0,121,W,3,'#b3aa8c');rect(0,125,W,1,'#92917b');
    for(let i=0;i<23;i++)line(i*16+5,119,i*16+2,122,'#8d917b');
    rect(0,101,W,3,'#8b9279');rect(0,101,W,1,'#c7c0a0');
    for(const x of [-4,31,72,116,164,211,253,299]){rect(x-2,94,5,25,'#7a846f');rect(x-1,94,3,24,'#a4a488');rect(x-2,94,5,2,'#d1c8a8');rect(x-2,101,5,2,'#787e67')}
    // Two hollow bamboo bells rock about fixed points, not by sliding the entire prop.
    rect(94,53,3,65,'#89927b');rect(87,52,34,3,'#777f69');rect(88,52,32,1,'#beb999');
    // The title belongs to a carved bamboo tally, not to the screen. Its
    // hanging maker's seal uses the project name; this instrumental demo has no singer.
    line(60,52,97,52,'#777f69',2);line(61,52,97,52,'#bcb997');
    const sway=round(1.3*Math.sin(2.6*t)),silver='#c9bb91';
    g.save();g.translate(sway,0);
    for(const u of [63,90]){line(u,53,u-1,58,'#675f50');rect(u-2,57,3,2,'#9a7351')}
    poly([54,58,96,58,98,60,98,75,96,77,54,77,52,75,52,60],'#554f43');
    poly([54,59,95,59,97,61,97,73,95,75,54,75,53,73,53,61],'#70634c');
    rect(55,60,39,1,'#a4946f');rect(54,73,41,1,'#9a8964');rect(55,62,1,9,silver);rect(94,63,1,8,silver);
    const titleLook={size:14,color:'#feefbc',align:'center',baseline:'middle',maxWidth:34};
    if(intro)intro.drawTitle(75,67,titleLook);
    else{g.save();g.font='bold 14px "Songti SC","SimSun",serif';g.textAlign='center';g.textBaseline='middle';g.fillStyle=titleLook.color;g.fillText('等风',75,67,34);g.restore()}
    const tagLean=round(1.7*Math.sin(t*3-.4));
    line(66,76,68+tagLean,79,'#a25142');line(84,76,83+tagLean,79,'#ba7053');
    g.save();g.translate(tagLean,0);
    poly([64,79,87,79,89,81,88,88,63,88,62,86,62,81],'#76624f');
    rect(63,80,24,7,'#dfc49a');rect(64,81,2,2,'#b65e4f');
    g.font='bold 6px monospace';g.textAlign='center';g.textBaseline='middle';g.fillStyle='#49463e';g.fillText('ds-live',76,84,21);
    g.restore();g.restore();
    const bellAmp=t<1.95?0:Math.exp(-1.05*(t-1.95))*Math.sin(11*(t-1.95))*5;
    [104,115].forEach((x,i)=>{const dx=bellAmp*(i?-.65:1),bottom=76+i*3;
      line(x,55,x+dx*.35,64,'#777c69');line(x+dx*.35,64,x+dx,bottom,'#636953',5);
      line(x+1+dx*.35,64,x+1+dx,bottom-1,'#b2ae78',3);
      line(x+dx,bottom+1,x+dx+4,bottom+1,'#555d50');line(x+2+dx,bottom+2,x+dx*1.4+2,bottom+6,'#867d63');
    });
    const rise=clamp((t-1.8)/.65),dist=t<1.8?26*t:46.8+26*.65*(rise-rise*rise/2);
    const retreat=between(t,7.05,7.9)*10,xx=round(128+dist+retreat),ground=118;
    const stepOn=t<2.45||retreat>0&&retreat<10,step=dist+retreat,face=t<3.02?1:-1;
    // In the support half of a step, worldX = bodyX + footOffset is constant.
    const foot=(offset)=>{const ph=(step+offset)%16;if(ph<8)return [4-ph,0];
      const q=(ph-8)/8;return [-4+8*ease(q),-3*Math.sin(q*Math.PI)]};
    const rest=between(t,2.05,2.7)*(1-between(t,7.02,7.23))+between(t,7.72,7.98);
    const bodyBob=stepOn&&rest<.6?round(Math.sin(step*Math.PI/8)**2):0;
    const lean=round(2*between(t,4.8,5.7)*(1-between(t,6.75,7.2)));
    const anchor={x:164,y:98};
    const tie=between(t,4.8,5.85),release=between(t,6.74,7.05);
    const baseY=ground-bodyBob;
    const at=(x,y)=>[xx+x,baseY+y];
    const shape=(arr,c)=>poly(arr.flatMap(([x,y])=>at(x*face-lean,y)),c);
    const shadowW=13;rect(xx-shadowW,118,shadowW*2,1,'#9c967f');
    const legs=[[0,1,'#45495a'],[8,-1,'#363b49']];
    for(const [phase,k,col] of legs){const [fx,fy]=foot(phase),x=xx+round(fx*(1-rest)+k*3*rest),y=ground+round(fy*(1-rest));
      poly([xx+k*3-3,ground-15,xx+k*3+2,ground-15,x+2,y-3,x-1,y-2,x-4,y-5],col);
      rect(x-2,y-3,5,2,'#566165');rect(x-2+(face<0?-3:0),y-2,7,2,P.ink);
    }
    const turn=clamp((t-2.72)/.60),backView=turn>.22&&turn<.77;
    // Hair plume, mantle and robe share a base pose; loose tips lag behind the step.
    const tailW=round(Math.sin(t*4.1)*(stepOn?1.7:.8));
    shape([[-4,-37],[-10,-39],[-13,-34],[-14,-23],[-16+tailW,-17],[-20+tailW,-11],[-15+tailW,-13],[-15,-11],[-9,-15],[-5,-24],[-1,-30]],P.hair);
    shape([[-9,-35],[-12,-30],[-12,-22],[-16+tailW,-16],[-12,-18],[-9,-24]],P.lock);
    shape([[-5,-28],[3,-29],[7,-24],[6,-15],[10,-6],[4,-5],[0,-8],[-5,-5],[-11,-7],[-7,-16],[-8,-22]],P.ink);
    shape([[-5,-27],[3,-27],[5,-23],[4,-15],[8,-8],[3,-7],[-1,-11],[-5,-7],[-9,-8],[-5,-17]],P.coat);
    shape([[-4,-26],[1,-26],[3,-23],[-1,-18],[0,-13],[-3,-9],[-6,-9],[-4,-17]],P.blue);
    shape([[-4,-28],[-1,-29],[3,-27],[-1,-22]],P.silk);
    shape([[1,-26],[5,-27],[6,-24],[-1,-19],[-2,-21]],'#d8ccb2');
    shape([[-6,-18],[5,-19],[5,-16],[-5,-15]],P.waist);
    // Stable silhouette throughout the turn; the back of the head occludes the face briefly.
    const headFace=t<2.94?1:-1,tilt=round(between(t,2.06,2.46)*(1-between(t,2.56,2.80)));
    const hp=(pts,col)=>poly(pts.flatMap(([x,y])=>at(x*headFace-lean,y+tilt)),col);
    hp([[-10,-39],[-9,-45],[-5,-49],[-1,-50],[5,-49],[9,-47],[11,-42],[10,-36],[6,-30],[0,-28],[-6,-30],[-10,-33]],P.ink);
    hp([[-10,-39],[-8,-45],[-3,-48],[4,-48],[8,-46],[10,-41],[8,-36],[3,-31],[-4,-30],[-8,-32]],P.hair);
    // Topknot and a jade pin differentiate the character at even a small screen size.
    hp([[-9,-45],[-10,-49],[-7,-53],[-2,-53],[1,-50],[0,-46]],P.ink);
    hp([[-8,-49],[-6,-52],[-3,-52],[-1,-49]],P.lock);
    hp([[-10,-47],[-9,-49],[-2,-47],[-2,-45]],'#b29c72');
    hp([[-12,-47],[-13,-49],[-11,-50],[-9,-48]],'#8eaca1');
    hp([[-8,-41],[-6,-44],[-2,-46],[3,-46],[4,-45],[-2,-45]],P.glint);
    if(!backView){
      hp([[-3,-38],[0,-41],[7,-42],[9,-40],[9,-37],[12,-35],[10,-34],[9,-31],[6,-30],[5,-27],[1,-28],[1,-31],[-2,-33]],P.skin);
      hp([[-5,-39],[-3,-43],[6,-45],[9,-43],[11,-40],[8,-39],[8,-41],[4,-38],[3,-39],[0,-36],[-1,-39],[-3,-36]],P.hair);
      hp([[5,-37],[7,-38],[9,-37],[9,-35],[7,-35],[7,-36]],P.ink);
      hp([[4,-34],[7,-35],[7,-33],[4,-33]],P.cheek);
      hp([[-5,-38],[-2,-38],[-2,-34],[-4,-32],[-5,-35]],'#cba58e');
    }else{
      hp([[-4,-41],[-2,-43],[6,-42],[9,-37],[8,-35],[5,-40]],P.lock);
      hp([[8,-36],[9,-36],[9,-33],[7,-32]],'#bfa18f');
    }
    // The traveller first holds the cord. After the loop closes, it belongs to the rail.
    const home=at(5*face-lean,-17);
    const hand={x:round(home[0]+(anchor.x-home[0])*tie*(1-release)),
      y:round(home[1]+(anchor.y-home[1])*tie*(1-release)-Math.sin(tie*Math.PI)*3)};
    const shoulder=at(2*face-lean,-24),elbow=at(5*face-lean,-16-2*tie),dx=hand.x-elbow[0],dy=hand.y-elbow[1];
    line(shoulder[0],shoulder[1],elbow[0]-2,elbow[1]-1,P.ink,6);
    line(shoulder[0],shoulder[1],elbow[0]-1,elbow[1]-2,P.blue,4);
    line(elbow[0]-1,elbow[1]-2,hand.x-round(dx*.22)-1,hand.y-round(dy*.22)-1,P.ink,5);
    line(elbow[0],elbow[1]-2,hand.x-round(dx*.20)-1,hand.y-round(dy*.20)-1,P.coat,4);
    const tied=t>=6.45,src=tied?anchor:hand;
    const flap=round(Math.sin(t*4)*1.8),k=between(t,6.02,6.45);
    line(src.x,src.y,src.x-2,src.y+4,P.knot,2);line(src.x-2,src.y+4,src.x-1+flap,src.y+9,P.knot,2);
    line(src.x+1,src.y+1,src.x+2,src.y+5,P.cord);
    if(k>0){line(anchor.x-2,anchor.y,anchor.x+round(3*k),anchor.y-1,P.knot,2);rect(anchor.x-1,anchor.y,2,1,P.cord)}
    rect(hand.x-1,hand.y-1,3,3,P.skin);if(tied)rect(anchor.x-1,anchor.y+2,2,2,P.knot);
    g.restore();
  };
})();
