// Original scenery for the pocket cast. World units are pixels on a 480 × 270 stage.
// Draw back, then actors/handheld props, then front. The walking line is y=219.
// No camera, text, characters, global clock, external fonts or external assets here.
(() => {
  'use strict';
  const W=480,H=270, defaults={platform:'night',classroom:'memory',room:'night',pavilion:'snow'};
  const hash=n=>{const k=Math.sin(n*127.1+311.7)*43758.5453;return k-Math.floor(k);};
  function rect(g,x,y,w,h,c){g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
  function bands(g,entries){for (const [y,h,c] of entries) rect(g,0,y,W,h,c);}
  function line(g,x0,y0,x1,y1,c,n=1){
    x0=Math.round(x0);y0=Math.round(y0);x1=Math.round(x1);y1=Math.round(y1);
    const dx=Math.abs(x1-x0),sx=x0<x1?1:-1,dy=-Math.abs(y1-y0),sy=y0<y1?1:-1;
    let err=dx+dy;g.fillStyle=c;
    for(;;){g.fillRect(x0,y0,n,n);if(x0===x1&&y0===y1)break;
      const z=2*err;if(z>=dy){err+=dy;x0+=sx;}if(z<=dx){err+=dx;y0+=sy;}}
  }
  function poly(g,points,c){
    // Fill on the native grid; the cached art therefore has no grey antialiased edges.
    const ys=points.map(p=>p[1]); const m=Math.ceil(Math.min(...ys)),M=Math.ceil(Math.max(...ys));
    g.fillStyle=c;
    for(let y=m;y<M;y++){const cuts=[],s=y+.5;
      for(let j=points.length-1,i=0;i<points.length;j=i++){
        const a=points[j],b=points[i];if((a[1]<=s && s<b[1])||(b[1]<=s && s<a[1]))cuts.push(a[0]+(s-a[1])*(b[0]-a[0])/(b[1]-a[1]));
      }
      cuts.sort((a,b)=>a-b);for(let j=0;j+1<cuts.length;j+=2){const x=Math.ceil(cuts[j]-.5),end=Math.ceil(cuts[j+1]-.5);if(end>x)g.fillRect(x,y,end-x,1);}
    }
  }
  function oval(g,x,y,rx,ry,c){g.fillStyle=c;for(let d=-ry;d<=ry;d++){const k=Math.round(rx*Math.sqrt(Math.max(0,1-d*d/(ry*ry))));g.fillRect(x-k,y+d,k*2+1,1);}}
  function frame(g,x,y,w,h,edge,face){rect(g,x,y,w,h,edge);rect(g,x+2,y+2,w-4,h-4,face);}
  function stars(g,top,bottom,qty,c){for(let i=0;i<qty;i++){const x=Math.floor(hash(i+9)*W),y=top+Math.floor(hash(122+i)*(bottom-top));rect(g,x,y,i%11===0?2:1,1,c);}}
  function city(g,base,depth,color,glass,warm){
    let x=-7,i=0;while(x<W){let k=i+depth*107,w=8+Math.floor(hash(k+6)*18),h=9+Math.floor(hash(k+47)*36);
      rect(g,x,base-h,w,h,color);if(i%5===1){rect(g,x+3,base-h-3,7,3,color);rect(g,x+4,base-h-8,1,5,color);}
      for(let v=3;v<h-2;v+=5)for(let u=3;u<w-2;u+=4){let v0=hash(k*47+3*v+5*u);if(v0>.55)rect(g,x+u,base-h+v,2,2,v0>.86?warm:glass);}
      x+=w+1+Math.floor(hash(k+62)*4);i++;
    }
  }
  function plank(g,x,y,w){rect(g,x,y,w,5,'#393a4a');rect(g,x+2,y,w-4,2,'#ab7873');rect(g,x+1,y+2,w-2,1,'#735957');}
  function platform(g){
    bands(g,[[0,38,'#202c4d'],[38,30,'#28365a'],[68,40,'#30425f'],[108,48,'#405570'],[156,45,'#414d5e'],[201,31,'#555b70'],[232,38,'#2a344d']]);
    stars(g,6,60,32,'#77849a');
    // Staggered brick warehouses, not wallpaper with every light switched on.
    city(g,135,1,'#33465f','#516781','#887a78');city(g,160,2,'#2b394e','#566b80','#c19d7e');
    for(let i=0;i<6;i++){const x=12+i*87;rect(g,x,133,2,29,'#63717c');rect(g,x-3,130,10,2,'#455266');rect(g,x-2,132,6,1,'#f0c68f');}
    rect(g,0,161,W,3,'#687582');rect(g,0,164,W,2,'#263b50');
    // Shelter with a shallow pitched metal roof, cut glass backing and an open central bay.
    rect(g,54,92,291,78,'#52667a');rect(g,59,96,281,70,'#405569');
    rect(g,60,97,279,16,'#455c70');
    for(const x of [61,136,264,337]){rect(g,x,95,2,74,'#657986');rect(g,x+2,95,1,74,'#324756');}
    for(const [x,y,len] of [[86,108,23],[102,109,7],[224,126,15],[304,106,19],[90,141,11]])line(g,x,y,x+len,y-9,'#536a7b');
    rect(g,58,162,281,3,'#324657');rect(g,58,166,281,1,'#738189');
    poly(g,[[35,81],[56,71],[352,71],[369,78],[369,84],[35,89]],'#253c4b');
    poly(g,[[40,80],[58,73],[349,73],[363,78]],'#738e97');
    rect(g,39,80,327,4,'#486777');rect(g,39,84,327,2,'#93a6a4');rect(g,43,86,319,5,'#394e5d');
    rect(g,68,88,63,2,'#f5d6a0');rect(g,237,88,66,2,'#f5d6a0');
    for(const x of [48,349]){rect(g,x,89,6,103,'#283a4b');rect(g,x+1,90,2,100,'#869093');rect(g,x+1,154,2,12,'#aa997d');rect(g,x-2,191,10,3,'#374353');}
    // Fixed route map forms a secondary story point left; no baked-in lettering.
    frame(g,67,104,41,47,'#344754','#b0b7a5');rect(g,70,107,35,5,'#497173');
    line(g,72,131,81,121,'#477e7e',2);line(g,81,121,91,127,'#477e7e',2);line(g,91,127,100,117,'#477e7e',2);
    for(const [x,y] of [[73,131],[81,122],[91,127],[99,118]])rect(g,x,y,2,2,'#f3ca84');
    for(let i=0;i<3;i++)rect(g,72,137+i*3,29-(i%2)*6,1,'#768a86');
    for(const x of [69,119]){rect(g,x,176,4,16,'#313f4c');rect(g,x+1,177,1,12,'#83918c');}
    plank(g,62,159,67);plank(g,62,165,67);plank(g,59,173,73);
    // Bus flag and little night-bus pictogram are real silhouettes at normal shot size.
    rect(g,403,99,4,99,'#303e50');rect(g,404,101,1,94,'#a7a3a0');
    frame(g,392,88,27,24,'#34465a','#deb773');rect(g,399,93,13,12,'#4c5465');rect(g,400,94,11,5,'#e1cd9b');
    for(const x of [400,408]){rect(g,x,101,2,1,'#edc57e');rect(g,x,105,2,2,'#455063');}
    rect(g,394,114,23,12,'#72909b');rect(g,397,117,16,1,'#d2cca9');rect(g,397,120,9,1,'#adbbad');
    for(const [x,y,w] of [[6,181,22],[73,194,17],[125,189,32],[292,184,24],[372,194,31],[448,181,20]])rect(g,x,y,w,1,'#596578');
    rect(g,0,200,W,2,'#717383');rect(g,0,224,W,3,'#83838c');rect(g,0,227,W,5,'#434c63');rect(g,0,231,W,1,'#9c99a1');
    for(let i=0;i<14;i++){const x=9+i*35;rect(g,x,217,13,2,'#938c79');rect(g,x+2,217,3,1,'#b4a486');}
    for(let i=0;i<30;i++){const x=Math.floor(hash(i+28)*W),y=235+Math.floor(hash(i+50)*32);rect(g,x,y,2+Math.floor(hash(i+76)*16),1,i%4===0?'#8d827d':'#45526a');}
    for(let i=0;i<7;i++){const x=19+67*i;rect(g,x,258,28,2,'#6c6c74');rect(g,x+2,258,10,1,'#968e84');}
  }
  function desk(g,x,y,w,tall){
    const e='#69574c';rect(g,x+3,y+3,4,tall,e);rect(g,x+w-8,y+3,4,tall,e);
    rect(g,x+4,y+4,1,tall-2,'#b48762');rect(g,x+w-7,y+4,1,tall-3,'#b48762');
    rect(g,x+3,y+3,w-7,5,'#aa795a');rect(g,x+2,y,w-2,4,'#6e604c');rect(g,x,y-2,w,3,'#cea372');rect(g,x+2,y-2,w-4,1,'#ead39a');
  }
  function chair(g,x,y){rect(g,x+2,y+3,3,15,'#756454');rect(g,x+16,y+3,3,15,'#756454');rect(g,x,y,21,4,'#ab8660');rect(g,x+3,y-12,3,14,'#826d55');rect(g,x+15,y-12,3,14,'#826d55');rect(g,x+1,y-15,19,8,'#ab8660');rect(g,x+2,y-15,17,1,'#ddbd84');}
  function classroom(g){
    bands(g,[[0,13,'#c5b594'],[13,127,'#e4d6af'],[140,19,'#a7b0a0'],[159,111,'#c6a98a']]);
    rect(g,0,10,W,2,'#f4e4bd');rect(g,0,139,W,3,'#909b88');rect(g,0,156,W,5,'#7e887c');
    // Tall ribbon windows and irregular silhouettes of the trees beyond them.
    rect(g,0,29,143,102,'#8c927d');rect(g,0,33,140,92,'#a8d2c2');rect(g,0,72,140,48,'#cedbb8');
    g.save();g.beginPath();g.rect(0,33,140,92);g.clip();
    for(let i=0;i<18;i++){const x=Math.round(i*9),y=76+Math.round(Math.sin(i*.7)*9);oval(g,x,y,11+(i%3),8,'#9db49a');rect(g,x-8,y,15,35,'#9db49a');}
    for(let i=0;i<13;i++){const x=i*12,y=93+Math.round(Math.sin(i*2)*5);oval(g,x,y,12,12,'#83a68d');rect(g,x-9,y,17,28,'#83a68d');}
    g.restore();
    for(const x of [28,70,111,139]){rect(g,x,31,4,95,'#e7ddbd');rect(g,x+4,32,1,92,'#879d95');}
    rect(g,0,63,140,3,'#e9dfbf');rect(g,0,65,140,1,'#9daf9b');rect(g,0,124,146,4,'#f4e6bd');rect(g,0,128,144,3,'#959984');
    frame(g,192,32,194,87,'#786852','#a48363');rect(g,196,36,186,79,'#457165');rect(g,198,38,182,74,'#527a69');
    rect(g,199,39,178,2,'#638473');rect(g,197,111,184,2,'#3f6659');rect(g,187,117,202,3,'#d2b48b');rect(g,189,120,199,2,'#8f866a');
    for(const [x,y] of [[213,53],[222,66],[241,57],[247,64],[257,50]])rect(g,x,y,2,2,'#b0c2a0');
    line(g,214,54,223,67,'#91aa92');line(g,223,67,241,57,'#91aa92');line(g,241,57,248,64,'#91aa92');
    for(let x=316;x<365;x+=4){const y=59+Math.round(Math.sin((x-316)*.12)*7);rect(g,x,y,3,1,'#9db291');}
    rect(g,337,115,10,2,'#b7b797');rect(g,317,116,6,1,'#eee2b0');
    frame(g,403,55,35,48,'#a28a69','#c7ae86');rect(g,406,60,16,21,'#eee1af');rect(g,409,63,2,2,'#bd8068');rect(g,419,77,14,21,'#d4d4ab');for(let i=0;i<3;i++)rect(g,421,83+i*3,8,1,'#91a38c');
    oval(g,454,35,12,12,'#93947f');oval(g,454,35,10,10,'#f0e9c8');line(g,454,35,454,28,'#65746c');line(g,454,35,458,37,'#65746c');
    // The obliquely cast window light is painted into this room, not a fullscreen filter.
    for(let i=0;i<3;i++)poly(g,[[i*45,161],[22+i*45,161],[112+i*45,270],[74+i*45,270]],'#e6c99b');
    for(let i=0;i<8;i++){const y=167+i*i*2;rect(g,0,y,480,1,'#bda184');}
    for(const x of [-130,10,147,300,435,580])line(g,230+(x-230)*.54,160,x,269,'#bda488');
    chair(g,30,170);desk(g,4,166,67,29);chair(g,104,163);desk(g,80,156,58,26);
    chair(g,391,160);desk(g,371,156,62,26);chair(g,451,179);desk(g,426,168,56,30);
    rect(g,17,162,20,2,'#6e9086');rect(g,18,161,19,1,'#e6ddb3');rect(g,386,153,10,2,'#ad816d');
  }
  function book(g,x,y,h,sh,hi,w=4){rect(g,x,y-h,w,h,sh);rect(g,x+1,y-h+2,w-2,1,hi);if(h>8)rect(g,x+1,y-3,w-2,1,hi);}
  function room(g){
    bands(g,[[0,13,'#343651'],[13,148,'#474763'],[161,13,'#626078'],[174,96,'#6b595d']]);
    rect(g,0,13,W,2,'#51506d');rect(g,0,171,W,4,'#353c51');
    // The real window is open slightly on the right: overlapping rails & a warm sash catch.
    frame(g,39,36,161,100,'#393b54','#afa0a4');rect(g,44,40,151,89,'#293956');rect(g,44,39,151,38,'#24314d');
    for(let i=0;i<18;i++)rect(g,49+Math.floor(hash(i+8)*139),45+Math.floor(hash(i+57)*37),1,1,'#a9adba');
    oval(g,154,57,7,7,'#e8d6a5');oval(g,157,54,6,6,'#24314d');
    for(let i=0;i<15;i++){const x=45+i*10,h=8+Math.floor(hash(i+88)*28);rect(g,x,128-h,9,h,'#344460');for(let k=0;k<h/5;k++)if(hash(i*31+k)>.36)rect(g,x+2,131-h+k*4,2,1,hash(i+k)>.5?'#c09879':'#718097');}
    rect(g,45,77,149,3,'#938c97');rect(g,115,39,3,91,'#bcabb0');rect(g,157,40,2,90,'#827e8b');rect(g,157,86,3,5,'#d2b783');
    rect(g,35,132,169,4,'#c1a8a4');rect(g,36,136,166,2,'#6b6576');
    for(const x of [27,186]){poly(g,[[x,32],[x+17,32],[x+14,57],[x+9,87],[x+17,128],[x+3,128],[x,125]],'#777187');line(g,x+5,40,x+5,85,'#908596');rect(g,x+2,86,10,3,'#c69c83');}
    rect(g,24,31,185,3,'#a39791');oval(g,23,32,2,2,'#d7b18c');oval(g,210,32,2,2,'#d7b18c');
    // Wall shelves, record sleeves and a radio console with tactile controls.
    for(const x of [329,369]){frame(g,x,29,30,37,'#756b79','#d1b995');rect(g,x+4,33,22,27,x===329?'#8c7979':'#889a95');if(x===329){oval(g,x+16,46,8,8,'#45485c');oval(g,x+16,46,3,3,'#caa382');}else{poly(g,[[x+5,55],[x+13,44],[x+17,50],[x+22,42],[x+25,55]],'#e5c990');}}
    rect(g,303,86,111,4,'#8f7975');rect(g,305,90,106,2,'#393c4f');
    for(let i=0;i<5;i++)book(g,311+i*5,86,12+Math.round(hash(i+2)*8),['#859d95','#bd9690','#a38986','#747b91','#bba37e'][i],'#d7c0a2');
    rect(g,358,78,19,8,'#526274');rect(g,360,76,16,2,'#ad9184');rect(g,378,74,14,12,'#807c86');
    // Desk lamp with visible bent arm and a local pool on the wood desktop.
    rect(g,346,152,113,4,'#b2947e');rect(g,346,156,113,6,'#594d57');rect(g,349,162,4,39,'#454354');rect(g,450,162,5,39,'#494351');
    poly(g,[[389,125],[409,125],[425,150],[366,150]],'#797078');
    rect(g,374,150,44,2,'#c3a387');line(g,400,146,404,130,'#434657',2);line(g,404,130,395,119,'#a8a094',2);
    poly(g,[[386,120],[398,118],[404,129],[382,128]],'#576e71');rect(g,382,128,22,2,'#e8c491');rect(g,396,147,11,3,'#76817c');
    rect(g,354,144,22,7,'#3e495a');rect(g,356,143,18,2,'#b29581');rect(g,356,147,7,1,'#94a59a');rect(g,371,146,2,2,'#cbab85');
    for(let i=0;i<4;i++)book(g,429+i*4,152,10+i%3*3,['#b18883','#868e85','#727c8b','#c2ab8a'][i],'#d5c29b');
    // A low record crate next to the window, an LP only just slipped into its sleeve.
    rect(g,34,158,57,29,'#654f54');rect(g,37,159,51,26,'#927566');oval(g,67,157,11,11,'#333848');oval(g,67,157,6,6,'#596070');oval(g,67,157,3,3,'#b58271');
    rect(g,41,157,29,23,'#82a39e');poly(g,[[42,175],[51,164],[59,176],[67,167],[69,178],[42,178]],'#bdc3ac');rect(g,34,172,58,15,'#936f5d');rect(g,36,174,54,2,'#af8a71');rect(g,51,178,17,3,'#604f50');
    for(const y of [186,205,230,264]){rect(g,0,y,W,1,'#5b5059');rect(g,0,y+1,W,1,'#786366');}
    for(let i=0;i<13;i++){const x=Math.floor(hash(i+191)*W),y=181+Math.floor(hash(i+219)*80);rect(g,x,y,5+Math.round(hash(i+319)*11),1,'#766568');}
    poly(g,[[132,193],[320,193],[350,231],[109,231]],'#786b72');poly(g,[[137,196],[315,196],[339,227],[119,227]],'#877a80');
    for(let i=0;i<4;i++)line(g,135+i*2,195+i,315-i,195+i,'#968384');
  }
  function flower(g,x,y,s=1){
    const petal='#c76f7c',shade='#a5596a';rect(g,x-s,y-2*s,s*2,s,petal);rect(g,x-2*s,y-s,s*4,s,petal);
    rect(g,x-s,y,s*3,s,shade);rect(g,x-s,y+s,s*2,s,petal);rect(g,x,y-s,s,s,'#efb99a');
  }
  function plum(g,dx,dy){
    // A forked limb, minor spurs and pairs of buds; branches grow from a single root.
    const a='#463d46',b='#695259';
    const segments=[[0,12,27,19,5],[25,20,51,30,4],[48,30,73,30,3],[73,30,98,18,2],[97,18,109,17,1],[42,27,51,13,2],[51,13,64,4,1],[57,30,70,45,2],[70,45,87,49,1],[80,26,87,13,1],[19,18,23,4,2],[27,20,32,34,2]];
    for(const [x,y,xx,yy,n] of segments)line(g,x+dx,y+dy,xx+dx,yy+dy,n>2?a:b,n);
    line(g,dx,dy+11,dx+26,dy+18,'#dbd6c6',2);line(g,dx+52,dy+29,dx+68,dy+29,'#d6cdbd');
    for(const [x,y] of [[22,7],[34,36],[51,12],[59,9],[60,32],[69,43],[82,47],[88,14],[94,19],[106,17]]){flower(g,dx+x,dy+y);rect(g,dx+x+3,dy+y-4,2,2,'#a86071');}
  }
  function pavilion(g){
    bands(g,[[0,43,'#9eacb6'],[43,38,'#b5bdc4'],[81,55,'#c9caca'],[136,36,'#a6b6b8'],[172,38,'#929fa6'],[210,60,'#9aa5a5']]);
    oval(g,387,39,16,16,'#e9ddcc');oval(g,387,39,13,13,'#f1e5d0');rect(g,358,43,40,1,'#d1c9c4');
    poly(g,[[0,123],[27,112],[52,98],[68,100],[118,83],[140,88],[163,77],[174,77],[212,60],[218,60],[233,69],[249,68],[264,81],[282,87],[301,98],[333,82],[347,79],[362,66],[372,64],[402,86],[419,80],[443,95],[466,86],[480,79],[480,140],[0,140]],'#97a5b1');
    poly(g,[[156,94],[188,74],[212,60],[220,62],[233,71],[242,71],[253,78],[229,73],[216,68],[211,69],[204,67],[190,81],[180,82]],'#c5c6c6');
    poly(g,[[0,135],[38,109],[65,116],[111,103],[141,120],[180,106],[208,112],[232,98],[253,91],[271,100],[283,99],[312,114],[348,92],[373,108],[405,103],[432,91],[457,101],[480,97],[480,151],[0,151]],'#8296a0');
    poly(g,[[0,144],[44,140],[78,139],[109,143],[162,137],[189,143],[215,138],[260,141],[298,132],[345,136],[377,123],[405,127],[430,117],[462,120],[480,113],[480,150],[0,150]],'#798f94');
    rect(g,0,148,W,3,'#bfcbc5');for(let i=0;i<30;i++){const x=Math.floor(hash(i+391)*W),y=152+Math.floor(hash(i+412)*32);rect(g,x,y,5+Math.floor(hash(i+711)*20),1,i%4===0?'#d0d4ca':'#a6b8b8');}
    // Distant pines on the snowy spit at the right waterline.
    for(let i=0;i<15;i++){const x=346+i*10,y=139-Math.floor(i*.22),h=6+Math.floor(hash(220+i)*10);line(g,x,y-h,x,y,'#6c8388');
      for(let j=0;j<3;j++)poly(g,[[x,y-h+j*2],[x+3+j,y-h+4+j*2],[x-3-j,y-h+4+j*2]],'#70898b');}
    // Raised open pavilion, offset to the left; its roof does not bisect the casts' eyes.
    poly(g,[[-12,31],[2,40],[38,43],[85,35],[124,17],[153,35],[195,45],[219,44],[235,37],[229,48],[213,54],[123,51],[28,55],[0,52]],'#45505b');
    poly(g,[[-7,32],[3,37],[37,40],[83,32],[119,14],[124,13],[155,32],[194,42],[218,41],[237,34],[233,39],[219,45],[191,46],[152,37],[123,21],[87,37],[37,45],[2,42]],'#ede1d5');
    for(const x of [6,20,35,50,65,81,98,115,134,151,168,185,202,217]){const y=x<124?48-(Math.max(0,x-32)*.16):34+(x-124)*.13;line(g,x,y,x-3,y+4,'#68737a');}
    rect(g,13,53,195,6,'#785053');rect(g,17,54,187,1,'#ac7769');rect(g,17,60,187,3,'#59484e');
    for(const x of [23,194]){poly(g,[[x-4,61],[x+15,61],[x+15,64],[x+9,64],[x+6,70],[x,70]],'#835855');rect(g,x,68,8,119,'#6d4a4c');rect(g,x+2,68,3,117,'#9b665b');rect(g,x-2,183,11,4,'#665258');rect(g,x-3,187,13,3,'#8c8b86');}
    rect(g,30,154,163,4,'#ad8f83');rect(g,30,158,163,2,'#795d5c');rect(g,30,173,163,3,'#8d6e66');
    for(let x=37;x<190;x+=17){rect(g,x,158,3,21,'#856962');rect(g,x,158,1,20,'#ac8d7e');}
    rect(g,13,185,200,3,'#e4d8c8');rect(g,12,188,203,5,'#927c71');
    poly(g,[[0,190],[83,195],[154,192],[213,186],[244,187],[253,193],[286,195],[318,194],[356,189],[391,186],[433,190],[480,185],[480,270],[0,270]],'#778b90');
    poly(g,[[0,191],[83,197],[154,194],[212,188],[242,189],[252,196],[288,198],[318,197],[357,192],[392,189],[433,192],[480,188],[480,219],[415,219],[369,225],[280,218],[231,222],[173,217],[116,222],[64,218],[0,224]],'#d4d2c5');
    poly(g,[[0,218],[65,213],[119,217],[167,211],[211,217],[246,216],[285,213],[366,219],[411,214],[480,215],[480,270],[0,270]],'#b5b8af');
    for(let i=0;i<34;i++){let x=Math.floor(hash(980+i)*W),y=221+Math.floor(hash(840+i)*46);rect(g,x,y,2+Math.floor(hash(i+499)*10),1,i%4===0?'#d4d0c0':'#a6ada9');}
    // The near bank stays calm for performers; exposed reed clumps sit at its edges.
    for(const x of [6,18,428,452,468]){const y=x<100?209:203;for(let j=0;j<3;j++){const h=6+j*3;line(g,x+j*2,y,x+j*3-3,y-h,'#8d897e');rect(g,x+j*3-3,y-h-2,2,3,'#aa9880');}}
  }
  function front(g,set){
    if(set==='platform'){rect(g,0,266,61,4,'#222f46');rect(g,417,268,63,2,'#243146');}
    if(set==='classroom'){
      chair(g,8,239);desk(g,-24,234,73,37);chair(g,470,239);desk(g,445,236,62,37);
      rect(g,5,229,20,4,'#74908a');rect(g,6,229,18,2,'#e2d4a9');rect(g,12,228,9,1,'#ac806a');
    }
    if(set==='room'){
      rect(g,0,244,30,5,'#4c4c5b');poly(g,[[1,225],[23,225],[20,243],[5,243]],'#906f6a');rect(g,0,224,25,3,'#b28c78');
      for(const [x,y] of [[0,204],[6,191],[20,197],[28,203],[7,209]]){
        line(g,11,225,x,y,'#596c66',2);oval(g,x,y,4,3,'#708477');rect(g,x-1,y-1,3,1,'#899385');}
    }
    if(set==='pavilion'){plum(g,-11,-1);for(const [x,y] of [[440,250],[451,244],[466,252]]){line(g,x,y+15,x-1,y,'#888a80');line(g,x-1,y+4,x-5,y+1,'#888a80');rect(g,x-3,y-2,3,4,'#aca08b');}}
  }
  const paletteWash={night:['#202b50',.29],memory:['#f5c784',.20],day:['#f2dbb6',.20],snow:['#d8e3e6',.26],dusk:['#b56c81',.24]};
  const backs={platform,classroom,room,pavilion};
  // Only static scenery is cached. Every moving detail uses absolute seconds.
  const banks=new WeakMap();
  function backdrop(ctx,set,palette,layer){
    const host=ctx.canvas.ownerDocument || globalThis;let bank=banks.get(host);if(!bank){bank=new Map();banks.set(host,bank);}
    const key=set+':'+palette+':'+layer;if(bank.has(key))return bank.get(key);
    const can=host.createElement?host.createElement('canvas'):new OffscreenCanvas(W,H);can.width=W;can.height=H;const g=can.getContext('2d');
    if(layer==='back')backs[set](g);else front(g,set);
    if(palette!==defaults[set] && paletteWash[palette]){const [col,alpha]=paletteWash[palette];g.save();g.globalCompositeOperation='source-atop';g.globalAlpha=alpha;rect(g,0,0,W,H,col);g.restore();}
    bank.set(key,can);return can;
  }
  const mod=(x,n)=>((x%n)+n)%n;
  function atmosphere(g,set,t,layer){
    if(set==='platform'){
      if(layer==='back'){
        for(let i=0;i<45;i++){const y=mod(hash(i+900)*270+t*(42+hash(i+326)*24),267);const x=mod(hash(i+830)*490-y*.21,490)-5;
          if(x>36&&x<367&&y>82&&y<196)continue;line(g,x,y,x-1,y+3,'#718395');}
      }else{
        for(let i=0;i<8;i++){const f=mod(t*.65+hash(i+52),1);if(f>.38)continue;const x=8+Math.floor(hash(i+45)*464),y=235+Math.floor(hash(i+80)*20),w=2+Math.floor(f*14);
          rect(g,x-w,y,w,1,'#748090');rect(g,x+1,y,w,1,'#5a6b81');}
      }
    }else if(set==='pavilion'&&layer==='back'){
      for(let i=0;i<29;i++){const y=mod(hash(i+197)*208+t*(3+hash(i+45)*9),208),x=mod(hash(i+33)*W+Math.sin(t*.31+i)*3+y*.14,W);if(x<216&&y>54&&y<183)continue;rect(g,x,y,i%6===0?2:1,1,'#e4dfd2');}
      for(let i=0;i<5;i++){let x=230+i*48;rect(g,x+Math.round(Math.sin(i*3+t*.48)*3),156+i%3*6,7+i%3*2,1,'#cad0c7');}
    }else if(set==='classroom'&&layer==='back'){
      for(let i=0;i<7;i++){const x=10+i*15+Math.sin(t*.22+i)*2,y=mod(17*i-t*(.8+hash(i)),65)+66;rect(g,x,y,1,1,'#e5dcb4');}
    }
  }
  function draw(ctx,{set='platform',palette,time=0,layer='back'}={}){
    if(!Object.hasOwn(backs,set))throw new RangeError('Unknown story set: '+set);
    if(layer!=='back'&&layer!=='front')throw new RangeError('StorySets layer must be back or front');
    palette=Object.hasOwn(paletteWash,palette)?palette:defaults[set];
    ctx.save();try{ctx.imageSmoothingEnabled=false;ctx.drawImage(backdrop(ctx,set,palette,layer),0,0);atmosphere(ctx,set,Number.isFinite(time)?time:0,layer);}finally{ctx.restore();}
  }
  function umbrella(g){
    // The ferrule is above the ribs, shaft comes down at x=0, actual grip ends at y=0.
    line(g,0,-67,0,-4,'#4a4449',2);line(g,0,-53,0,-7,'#c9bca2');line(g,1,-8,1,-3,'#795e50',2);
    rect(g,-4,-2,6,2,'#634b49');rect(g,-6,-6,2,5,'#634b49');rect(g,-5,-3,2,1,'#b08b67');
    poly(g,[[-50,-43],[-44,-53],[-33,-63],[-19,-69],[-3,-73],[3,-73],[18,-69],[33,-63],[44,-54],[51,-43],[49,-42],[41,-45],[30,-44],[21,-41],[15,-44],[7,-45],[0,-42],[-7,-45],[-17,-44],[-24,-41],[-32,-44],[-41,-45],[-49,-41]],'#74554d');
    poly(g,[[-47,-46],[-42,-53],[-31,-63],[-17,-68],[0,-71],[-12,-58],[-23,-44],[-32,-46],[-40,-47]],'#d99847');
    poly(g,[[-21,-45],[-15,-56],[-6,-67],[0,-71],[3,-70],[6,-57],[4,-46],[0,-44],[-6,-47],[-15,-46]],'#f6cd6c');
    poly(g,[[2,-71],[17,-67],[30,-62],[40,-54],[47,-46],[40,-47],[31,-46],[23,-44],[18,-51],[11,-64]],'#dfa553');
    poly(g,[[4,-70],[11,-64],[19,-51],[21,-45],[14,-46],[8,-47],[5,-46],[6,-57]],'#efbd5d');
    line(g,-37,-58,-26,-64,'#efb765');line(g,-22,-65,-13,-68,'#f6c772');rect(g,-1,-75,3,4,'#5f5354');rect(g,0,-75,1,2,'#e6d3ad');
  }
  function ticket(g){
    const ink='#687d80';poly(g,[[-50,-21],[50,-21],[50,-9],[47,-7],[47,-4],[50,-2],[50,21],[-50,21],[-50,8],[-47,6],[-47,3],[-50,1]],'#694f54');
    poly(g,[[-48,-19],[48,-19],[48,-10],[45,-7],[45,-4],[48,0],[48,19],[-48,19],[-48,9],[-45,6],[-45,3],[-48,-1]],'#e7cda2');
    rect(g,-43,-15,62,4,ink);for(let j=0;j<8;j++)rect(g,24,-17+j*5,1,3,'#ad8771');
    line(g,-36,3,-20,-4,ink,2);line(g,-20,-4,4,5,ink,2);for(const [x,y] of [[-37,3],[-20,-4],[4,5]]){rect(g,x-1,y-1,5,5,ink);rect(g,x,y,3,3,'#e7cda2');}
    rect(g,-40,13,26,2,'#a5907b');rect(g,-5,13,15,2,'#a5907b');for(let i=0;i<6;i++)rect(g,28+i*3,-10,1+(i%3===0),21,'#7a7670');
  }
  function letter(g){
    rect(g,-50,-31,100,62,'#8a7167');rect(g,-48,-29,96,58,'#e1caa1');
    line(g,-47,27,-16,-3,'#b7a185',2);line(g,47,27,16,-3,'#b7a185',2);
    poly(g,[[-48,-29],[48,-29],[48,-25],[4,5],[0,7],[-5,5],[-48,-25]],'#b79b81');
    poly(g,[[-47,-29],[47,-29],[2,3],[-2,3]],'#f1dfb9');oval(g,0,5,6,5,'#a96766');oval(g,0,4,4,3,'#be7d70');rect(g,-1,2,2,1,'#dcc091');
  }
  function bus(g){
    for(const x of [-30,31]){oval(g,x,-7,8,7,'#2e3544');oval(g,x,-7,4,4,'#788088');oval(g,x,-7,2,2,'#a5aaa5');}
    poly(g,[[-48,-43],[-45,-47],[38,-47],[44,-43],[49,-31],[50,-9],[47,-6],[-48,-6],[-50,-10],[-50,-36]],'#394956');
    poly(g,[[-47,-42],[-44,-45],[38,-45],[43,-41],[47,-31],[48,-10],[-47,-10]],'#79a5a1');
    rect(g,-48,-22,96,4,'#d4bf88');
    for(let i=0;i<4;i++){rect(g,-43+14*i,-40,12,15,'#3f5468');rect(g,-42+14*i,-39,10,12,'#7895a3');line(g,-41+14*i,-28,-35+14*i,-38,'#8ba9b1');}
    rect(g,15,-40,15,29,'#465b68');rect(g,16,-38,6,16,'#859fa7');rect(g,24,-38,4,16,'#859fa7');
    poly(g,[[33,-41],[38,-41],[42,-38],[46,-27],[33,-27]],'#748d9c');rect(g,43,-18,5,3,'#f7da99');rect(g,-47,-17,3,3,'#c98072');
    for(const x of [-30,31]){oval(g,x,-8,7,6,'#414753');oval(g,x,-8,4,4,'#9ca3a1');oval(g,x,-8,2,2,'#687480');}
  }
  const props={umbrella:[umbrella,102],ticket:[ticket,27],letter:[letter,25],bus:[bus,168]};
  // size is width. Umbrella: grip anchor, canopy top y−.75*size.
  // Ticket & letter: center; bus faces right, anchor is bottom center. flip is optional.
  function prop(ctx,{kind,x=0,y=0,size,flip=false}={}){
    if(!Object.hasOwn(props,kind))throw new RangeError('Unknown story prop: '+kind);
    const [paint,defaultSize]=props[kind];size=size??defaultSize;
    if(!Number.isFinite(size)||size<=0)return;
    ctx.save();try{ctx.imageSmoothingEnabled=false;const host=ctx.canvas.ownerDocument||globalThis;let bank=banks.get(host);if(!bank){bank=new Map();banks.set(host,bank);}
      const id='prop:'+kind;if(!bank.has(id)){const c=host.createElement?host.createElement('canvas'):new OffscreenCanvas(104,132);c.width=104;c.height=132;const g=c.getContext('2d');g.translate(52,81);paint(g);bank.set(id,c);}
      ctx.translate(Math.round(x),Math.round(y));ctx.scale(flip?-1:1,1);
      const k=size/100;ctx.drawImage(bank.get(id),Math.round(-52*k),Math.round(-81*k),Math.max(1,Math.round(104*k)),Math.max(1,Math.round(132*k)));
    }finally{ctx.restore();}
  }
  window.StorySets=Object.freeze({width:W,height:H,feetY:219,sets:Object.freeze(Object.keys(backs)),draw,prop});
})();
