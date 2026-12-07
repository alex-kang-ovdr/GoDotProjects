// Cached, independently drawn arcade terrain. All surfaces use native 224 px pixels.
// The sea, weathered concrete, baked shadows and metal highlights are referenced
// to the official STRIKERS 1945 II playfield; no source game images are embedded.
const W=224,H=960,TAU=Math.PI*2;
// Short, cool-shadow / warm-highlight ramps keep the ground quieter than bullets.
// These are authored colors sampled by eye from the official playfield references.
const RAMPS={
  sea:[[5,24,20],[10,36,28],[15,46,34],[22,57,42],[32,67,49],[48,79,60],[68,93,73],[104,119,96]],
  sand:[[57,47,33],[77,63,43],[98,79,51],[117,94,61],[137,111,72],[156,128,83],[176,149,103],[196,172,125]],
  stone:[[35,39,30],[50,55,41],[65,70,52],[82,86,65],[102,106,81],[128,130,105],[160,160,133],[195,191,164]],
  steel:[[28,32,25],[40,45,34],[54,59,44],[69,73,55],[86,88,66],[106,106,81],[131,128,99],[163,154,120]],
  cloud:[[22,45,65],[39,65,86],[63,91,111],[91,119,132],[126,150,157],[162,180,178],[194,203,193],[221,221,207]]
};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function surface(w,h){const s=document.createElement('canvas');s.width=w;s.height=h;return s;}
function random(seed){return()=>{seed|=0;seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function hash(x,y,seed){let n=Math.imul(x+seed,374761393)^Math.imul(y+seed*17,668265263);n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967295;}
function noise(x,y,size,seed,height=H){
  const gx=Math.floor(x/size),gy=Math.floor(y/size),period=Math.round(height/size);
  let fx=x/size-gx,fy=y/size-gy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
  const a=hash(gx,((gy%period)+period)%period,seed),b=hash(gx+1,((gy%period)+period)%period,seed);
  const c=hash(gx,((gy+1)%period+period)%period,seed),d=hash(gx+1,((gy+1)%period+period)%period,seed);
  return (a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy;
}
function rgb(r,g,b){return`rgb(${clamp(Math.round(r),0,255)},${clamp(Math.round(g),0,255)},${clamp(Math.round(b),0,255)})`;}
function rampColor(ramp,value,dither=0){
  // Three interpolants per shade retain baked shading without smooth gradients.
  const t=clamp(Math.floor((value+dither)*21)/3,0,6.999),i=Math.floor(t),f=t-i;
  return ramp[i].map((v,k)=>Math.round(v+(ramp[i+1][k]-v)*f));
}
function rect(c,color,x,y,w,h){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function line(c,color,x0,y0,x1,y1){
  c.fillStyle=color;x0=Math.round(x0);y0=Math.round(y0);x1=Math.round(x1);y1=Math.round(y1);
  const dx=Math.abs(x1-x0),sx=x0<x1?1:-1,dy=-Math.abs(y1-y0),sy=y0<y1?1:-1;let err=dx+dy;
  for(let n=0;n<2048;n++){c.fillRect(x0,y0,1,1);if(x0===x1&&y0===y1)break;const e=err*2;if(e>=dy){err+=dy;x0+=sx;}if(e<=dx){err+=dx;y0+=sy;}}
}
function poly(c,color,points){
  let lo=Infinity,hi=-Infinity;for(const p of points){lo=Math.min(lo,p[1]);hi=Math.max(hi,p[1]);}
  c.fillStyle=color;
  for(let y=Math.ceil(lo);y<Math.ceil(hi);y++){
    const xs=[];for(let i=0,j=points.length-1;i<points.length;j=i++){
      const a=points[i],b=points[j];if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y))xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));
    }
    xs.sort((a,b)=>a-b);for(let i=0;i<xs.length;i+=2)c.fillRect(Math.ceil(xs[i]),y,Math.ceil(xs[i+1])-Math.ceil(xs[i]),1);
  }
}
function ellipse(c,color,x,y,rx,ry){c.fillStyle=color;for(let yy=-Math.floor(ry);yy<=Math.floor(ry);yy++){const xx=Math.floor(rx*Math.sqrt(Math.max(0,1-yy*yy/(ry*ry))));c.fillRect(Math.round(x)-xx,Math.round(y)+yy,xx*2+1,1);}}
function baseTexture(c,theme,index){
  const sea=['ocean','harbor','fleet'].includes(theme),sky=theme==='sky',mountain=theme==='alpine',desert=theme==='desert',core=theme==='core';
  const data=c.createImageData(W,H),p=data.data,seed=127+index*71;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const n=noise(x,y,64,seed)*.48+noise(x,y,16,seed+1)*.32+noise(x,y,4,seed+2)*.2;
    const grain=hash(x,y,seed+33)-.5;let red,green,blue;
    if(sea){
      // Small interlocking eddies, with a handful of pale crests above deep green.
      const flow=noise(x+n*17,y*.5,8,seed+3,H/2),ripple=noise(x*1.6+flow*7,y*.5,4,seed+4,H/2);
      const edge=noise(x+1+n*17,y*.5+1,8,seed+3,H/2)-flow,depth=theme==='fleet'?-.06:0;
      const crest=clamp((ripple-.61)*1.4,0,.16);
      [red,green,blue]=rampColor(RAMPS.sea,.29+n*.18+(flow-.5)*.16+grain*.08+crest+depth+edge*.3);
      if(ripple>.68&&edge<-.015&&hash(Math.floor(x/2),y,seed+5)>.71){red+=13;green+=15;blue+=11;}
    }else if(sky){
      const cloud=noise(x+30,y,64,seed+10)*.6+noise(x,y,16,seed+11)*.3+noise(x,y,4,seed+12)*.1;
      const broadShade=noise(x+6,y+8,64,seed+10)*.6+noise(x+6,y+8,16,seed+11)*.3;
      const light=(cloud-broadShade-.05)*2.2,v=clamp((cloud-.36)*3.1,0,1);
      [red,green,blue]=rampColor(RAMPS.cloud,v+light+grain*.035);
    }else if(mountain){
      const ridge=1-Math.abs(noise(x,y,64,seed)*2-1),detail=noise(x,y,16,seed+4);
      const a=noise(x-2,y-2,16,seed+4),b=noise(x+2,y+2,16,seed+4),light=(a-b)*185;
      const v=(ridge-.5)*36+(detail-.5)*40+light+grain*18;
      const snow=clamp((ridge+detail*.2-.91)*5,0,.76);
      [red,green,blue]=rampColor(RAMPS.stone,.36+v/170+snow*.54);
    }else{
      const v=(n-.5)*.37+grain*(core?.06:.12);
      [red,green,blue]=rampColor(desert?RAMPS.sand:RAMPS.steel,(desert?.56:core?.33:.49)+v);
      const fracture=noise(x,y,8,seed+7);if(fracture<.23){red*=.7;green*=.72;blue*=.75;}
    }
    const at=(y*W+x)*4;p[at]=clamp(red,0,255);p[at+1]=clamp(green,0,255);p[at+2]=clamp(blue,0,255);p[at+3]=255;
  }
  c.putImageData(data,0,0);
}
function textureRect(c,x,y,w,h,r,base=[115,112,95],amount=18){
  rect(c,rgb(...base),x,y,w,h);
  for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){
    const v=(r()-.5)*amount;rect(c,rgb(base[0]+v,base[1]+v,base[2]+v),x+xx,y+yy,1,1);
  }
}
function slab(c,x,y,w,h,r){
  rect(c,'#050f0d',x+5,y+7,w,h);textureRect(c,x,y,w,h,r,[111,113,101],22);
  rect(c,'#d0ccaf',x,y,w,1);rect(c,'#b7b7a3',x,y+1,1,h-1);
  rect(c,'#434b42',x+w-3,y+2,3,h-2);rect(c,'#26382e',x,y+h-4,w,4);
  line(c,'#d1c9a9',x+1,y+h-5,x+w-5,y+h-5);
  for(let xx=x+16;xx<x+w-3;xx+=17)line(c,'#727769',xx,y+3,xx,y+h-6);
  for(let yy=y+20;yy<y+h-5;yy+=21)line(c,'#656f60',x+2,yy,x+w-4,yy);
  for(let i=0;i<w*h/90;i++){const xx=x+3+r()*(w-7),yy=y+3+r()*(h-10);line(c,'#525d51',xx,yy,xx+3,yy+2);}
  // Embedded drain covers and chipped edges break up the large concrete fields.
  for(let yy=y+8;yy<y+h-8;yy+=31){rect(c,'#3b453a',x+w-7,yy,3,9);for(let k=0;k<4;k++)rect(c,'#a3a48d',x+w-7,yy+k*2,2,1);}
  for(let xx=x+6;xx<x+w-5;xx+=13){rect(c,'#4e5648',xx,y+h-3,3,2);rect(c,'#bfc0a1',xx,y+h-5,2,1);}
}
function warehouse(c,x,y,w,h,r,warm=false){
  x=Math.round(x);y=Math.round(y);w=Math.round(w);h=Math.round(h);
  poly(c,'#050906',[[x+2,y+6],[x+w+8,y+6],[x+w+9,y+h+10],[x+7,y+h+10],[x+2,y+h]]);
  rect(c,warm?'#3b3323':'#27312a',x,y,w,h);
  const half=Math.floor(w*.48),base=warm?[145,127,88]:[125,130,111];
  for(let xx=1;xx<w-1;xx++){
    const v=xx<half?24+xx*.3:-20-(xx-half)*.8;
    rect(c,rgb(base[0]+v,base[1]+v,base[2]+v),x+xx,y+1,1,h-5);
  }
  for(let yy=y+4;yy<y+h-6;yy+=3){line(c,warm?'#897752':'#858a76',x+2,yy,x+w-3,yy);line(c,warm?'#e3ca90':'#cad0b4',x+2,yy+1,x+half-1,yy+1);}
  line(c,'#eee1b9',x+half,y+1,x+half,y+h-6);line(c,'#252e26',x+w-2,y+1,x+w-2,y+h-5);
  rect(c,'#454a3b',x+1,y+h-5,w-2,4);line(c,'#b7b698',x+2,y+h-5,x+w-3,y+h-5);
  for(let xx=x+4;xx<x+w-4;xx+=7){rect(c,'#111a15',xx,y+h-4,3,3);rect(c,'#7c8977',xx,y+h-4,3,1);}
  for(let i=0;i<w*h/35;i++){const xx=x+2+Math.floor(r()*(w-4)),yy=y+2+Math.floor(r()*(h-8));rect(c,r()>.55?'#c0c0a4':'#596250',xx,yy,1+r()*2,1);}
  if(w>20){rect(c,'#252a22',x+w-9,y+4,5,8);rect(c,'#a2aa93',x+w-10,y+3,5,7);line(c,'#e0dbc0',x+w-10,y+3,x+w-6,y+3);for(let yy=y+5;yy<y+10;yy+=2)rect(c,'#374437',x+w-9,yy,3,1);}
  if(h>31&&w>23){
    for(let yy=y+12;yy<y+h-11;yy+=13){
      rect(c,'#28372f',x+4,yy,Math.max(4,half-7),5);rect(c,'#859c8c',x+4,yy,Math.max(4,half-7),1);
      rect(c,'#c3c7ab',x+4,yy+5,Math.max(4,half-7),1);line(c,'#aeb9a2',x+7,yy,x+7,yy+4);
    }
  }
}
function crate(c,x,y,w=9,h=8){
  rect(c,'#151a10',x+2,y+3,w,h);rect(c,'#9f7c3b',x,y,w,h);rect(c,'#dbc080',x,y,w,1);rect(c,'#604b25',x,y+h-2,w,2);
  line(c,'#e2c990',x+1,y+1,x+w-3,y+h-3);line(c,'#5a4a2d',x+w-2,y+1,x+1,y+h-3);rect(c,'#4e4227',x,y,1,h);rect(c,'#6d542f',x+w-2,y+1,2,h-2);
}
function cylinder(c,x,y,rx,ry){
  ellipse(c,'#0a100b',x+5,y+7,rx+2,ry+3);rect(c,'#4b5344',x-rx,y,rx*2,6);ellipse(c,'#555d4d',x,y+5,rx,ry);
  ellipse(c,'#858d75',x,y,rx,ry);ellipse(c,'#b9bba0',x-1,y-1,rx-2,ry-2);ellipse(c,'#8f9b7c',x,y,rx-4,ry-3);
  line(c,'#e0d9b6',x-rx+3,y-ry+2,x+rx-5,y-ry+2);rect(c,'#313e30',x-1,y-3,2,5);
}
function tree(c,x,y,r,snow=false){
  const size=3+Math.floor(r()*4);ellipse(c,'#091c12',x+3,y+4,size+1,size);
  for(let k=0;k<9;k++){const xx=x+(r()-.5)*size,yy=y+(r()-.5)*size;ellipse(c,['#162d18','#283b22','#3d4b2d','#4b5735'][k%4],xx,yy,size*.7,size*.6);}
  rect(c,snow?'#bbbca8':'#768059',x-2,y-size+1,2,1);if(snow)rect(c,'#d5d2bd',x-2,y-size+2,3,1);
}
function rock(c,x,y,rx,ry,r,warm=false){
  const points=[];for(let k=0;k<10;k++){const a=k/10*TAU,scale=.65+r()*.4;points.push([x+Math.cos(a)*rx*scale,y+Math.sin(a)*ry*scale]);}
  poly(c,'#171a13',points.map(p=>[p[0]+4,p[1]+5]));poly(c,warm?'#6d5637':'#4c4c40',points);
  // Scan-converted eroded strata avoid the flat triangular facets of a polygon fan.
  const seed=Math.floor(r()*65535),ramp=warm?RAMPS.sand:RAMPS.stone;
  const shades=Array.from({length:22},(_,k)=>rgb(...rampColor(ramp,k/21)));
  for(let yy=Math.ceil(y-ry*1.1);yy<=Math.ceil(y+ry*1.1);yy++){
    const xs=[];
    for(let i=0,j=points.length-1;i<points.length;j=i++){
      const a=points[i],b=points[j];if((a[1]<=yy&&b[1]>yy)||(b[1]<=yy&&a[1]>yy))xs.push(a[0]+(yy-a[1])*(b[0]-a[0])/(b[1]-a[1]));
    }
    xs.sort((a,b)=>a-b);
    for(let i=0;i<xs.length;i+=2)for(let xx=Math.ceil(xs[i]);xx<Math.ceil(xs[i+1]);xx++){
      const nx=(xx-x)/rx,ny=(yy-y)/ry,ridge=1-Math.abs(nx*.8+ny*.24+Math.sin(ny*7)*.13);
      const coarse=hash(Math.floor(xx/3),Math.floor(yy/2),seed)-.5,fine=hash(xx,yy,seed+1)-.5;
      const stratum=Math.sin((yy-x*.3)*1.1)*.035,value=.24+ridge*.29-nx*.14-ny*.09+coarse*.12+fine*.055+stratum;
      rect(c,shades[clamp(Math.round(value*21),0,21)],xx,yy,1,1);
    }
  }
}
function road(c,center,width,base='#79796b'){
  for(let y=0;y<H;y++){
    const x=Math.round(center(y));rect(c,'#252f28',x-width/2-2,y,width+4,1);rect(c,base,x-width/2,y,width,1);
    rect(c,'#b6b29b',x-width/2,y,1,1);rect(c,'#4a5346',x+width/2-1,y,1,1);
    if(y%24<8)rect(c,'#c9c4a8',x,y,1,1);
    if(y%13===0){rect(c,'#5e6654',x-width/2+3,y,width-6,1);rect(c,'#969b86',x-width/2+3,y+1,1,1);}
  }
}
function rail(c,x,y,h,r,curve=0){
  for(let yy=0;yy<h;yy++){
    const t=yy/Math.max(1,h-1),xx=Math.round(x+(typeof curve==='function'?curve(t):Math.sin(t*Math.PI)*curve));
    rect(c,'#64563d',xx-11,y+yy,23,1);
    for(let dx=-11;dx<=11;dx+=2){const g=hash(dx+xx,yy+y,925);if(g<.35)rect(c,'#3e3b2b',xx+dx,y+yy,2,1);else if(g>.77)rect(c,'#a28d63',xx+dx,y+yy,1,1);}
    if(yy%5===0){rect(c,'#29271d',xx-9,y+yy,19,3);rect(c,'#9e8052',xx-8,y+yy,17,1);rect(c,'#5d4c32',xx-8,y+yy+2,17,1);}
    for(const offset of [-6,6]){rect(c,'#101910',xx+offset,y+yy,3,1);rect(c,'#c1b293',xx+offset,y+yy,1,1);if(yy%5===0)rect(c,'#b0a27e',xx+offset-1,y+yy,3,1);}
    if(r()>.97)rect(c,'#d2c19a',xx-9+r()*18,y+yy,1,1);
  }
}
function railcar(c,x,y,length=43,tone=0){
  const paints=[['#743d24','#b37a40','#3c291d'],['#685438','#ad9360','#302d21'],['#464b37','#8a8e61','#272d21']][tone%3];
  rect(c,'#151810',x-7,y+5,20,length);rect(c,'#24251a',x-8,y+1,16,length);
  for(const yy of [y+5,y+length-10]){rect(c,'#0e140f',x-10,yy,20,5);rect(c,'#8f8a69',x-9,yy+1,1,3);rect(c,'#494c37',x+8,yy+1,2,3);}
  rect(c,paints[2],x-7,y,15,length);rect(c,paints[0],x-6,y+1,12,length-3);rect(c,paints[1],x-6,y+1,1,length-3);
  for(let yy=y+3;yy<y+length-3;yy+=5){rect(c,paints[1],x-5,yy,10,1);rect(c,paints[2],x-5,yy+2,10,2);rect(c,'#c7b080',x-5,yy,1,1);}
  rect(c,'#cebf91',x-4,y+5,8,5);rect(c,'#f0dbad',x-3,y+5,6,1);rect(c,'#3e3c2a',x-1,y-3,2,3);rect(c,'#171e14',x-1,y+length,2,3);
}
function bunker(c,x,y,w=27,h=23){
  poly(c,'#0c130c',[[x+3,y+7],[x+w+7,y+7],[x+w+7,y+h+7],[x+5,y+h+7]]);
  poly(c,'#505844',[[x+3,y],[x+w-4,y],[x+w,y+6],[x+w,y+h],[x,y+h],[x,y+5]]);
  poly(c,'#8f9476',[[x+3,y],[x+w-4,y],[x+w-2,y+5],[x+2,y+5]]);
  line(c,'#c8c6a0',x+4,y,x+w-6,y);rect(c,'#313c2b',x+1,y+6,w-3,h-7);
  rect(c,'#101a11',x+5,y+h-8,w-10,5);rect(c,'#b2b18e',x+4,y+h-9,w-9,1);rect(c,'#6d7b5c',x+4,y+h-8,1,6);
  for(let xx=x+4;xx<x+w-3;xx+=6){rect(c,'#a0a180',xx,y+3,2,2);rect(c,'#707a5e',xx,y+7,1,2);}
}
function ship(c,x,y,length,r){
  const w=length*.24,rx=w/2,stern=y+length*.46,bow=y-length*.54;
  // Thin bow foam and broken twin stern wakes sit below the dark hull silhouette.
  for(let k=0;k<190;k++){
    const t=r(),yy=stern+t*length*.6,spread=w*.28+t*length*.12,side=k%2?-1:1;
    const xx=x+side*spread+(r()-.5)*(3+t*8);
    if(r()>t*.65)rect(c,k%4?'#4b7862':'#9cae8e',xx,yy,1+(k%5===0?1:0),1);
  }
  for(const side of [-1,1]){line(c,'#8aab8a',x+side*2,bow+2,x+side*(rx+2),bow+20);line(c,'#446e55',x+side*(rx+2),bow+20,x+side*(rx+4),y+length*.2);}
  const hull=[[x,bow],[x+rx*.66,bow+9],[x+rx,y-length*.22],[x+rx,stern-8],[x+rx*.65,stern],[x-rx*.65,stern],[x-rx,stern-8],[x-rx,y-length*.22],[x-rx*.66,bow+9]];
  poly(c,'#020c09',hull.map(p=>[p[0]+5,p[1]+7]));poly(c,'#323e31',hull);
  poly(c,'#ae8a46',hull.map(p=>[x+(p[0]-x)*.82,y+(p[1]-y)*.94]));
  line(c,'#ddc28e',x-rx+3,y-length*.22,x-rx+3,stern-8);line(c,'#e2c793',x,bow+4,x-rx+3,y-length*.22);
  for(let yy=bow+12;yy<stern-3;yy+=4)line(c,'#7a673f',x-rx+5,yy,x+rx-5,yy);
  for(let yy=y-length*.2;yy<y+length*.27;yy+=12){rect(c,'#161f18',x-5,yy+3,13,11);rect(c,'#8f9381',x-6,yy,12,10);rect(c,'#d6d0b7',x-6,yy,12,1);rect(c,'#4c584a',x+3,yy+1,3,8);rect(c,'#202c24',x-3,yy+3,5,4);}
  for(const yy of [bow+14,stern-14]){ellipse(c,'#1c2b22',x+2,yy+3,rx*.53,rx*.48);ellipse(c,'#a1a48c',x,yy,rx*.5,rx*.46);line(c,'#dfd9bd',x-rx*.3,yy-rx*.3,x+rx*.2,yy-rx*.3);for(const dx of [-2,2]){rect(c,'#313c30',x+dx,yy-11,2,11);rect(c,'#d0ccb2',x+dx,yy-11,1,9);}}
  line(c,'#080e0b',x,y-9,x,y+13);line(c,'#d6d9c0',x-1,y-10,x-1,y+10);line(c,'#090f0c',x-9,y-5,x+9,y-5);line(c,'#b3b9a0',x-9,y-6,x+9,y-6);
}
function crane(c,x,y,side=1){
  const end=x+side*30;line(c,'#020a07',x+7,y+7,end+7,y-16+7);line(c,'#080e0a',x+7,y+7,x+7,y+25);
  rect(c,'#252e22',x-3,y-2,7,22);rect(c,'#a48d4f',x-2,y-3,5,20);rect(c,'#e1c37e',x-2,y-3,1,20);
  for(let k=0;k<3;k++)line(c,k===0?'#e7ce8a':'#786b3d',x,y+k,end,y-23+k);
  for(let k=1;k<5;k++){const t=k/5;line(c,'#ad9458',x+(end-x)*t,y-23*t,x+(end-x)*(t-.1),y-23*(t-.1)+3);}
  line(c,'#121c14',end,y-22,end,y+10);rect(c,'#b2b595',end-1,y+9,3,3);
}
function rubble(c,x,y,w,h,r,density=80){
  for(let k=0;k<density;k++){
    const xx=x+r()*w,yy=y+r()*h,ww=2+r()*5,hh=2+r()*4;
    rect(c,'#171a12',xx+2,yy+3,ww,hh);rect(c,['#918366','#b19b72','#675f49','#8c8d72'][k%4],xx,yy,ww,hh);line(c,'#c6b28b',xx,yy,xx+ww-1,yy);if(k%3===0)line(c,'#34372b',xx,yy,xx+ww,yy+hh);
  }
}
function coastal(c,theme,r){
  // The first stage opens directly over dark green harbor water and dense quays.
  const edge=y=>37+Math.round(10*Math.sin(y/H*TAU)+5*Math.sin(y/H*TAU*3));
  for(let y=0;y<H;y++){
    const e=edge(y);rect(c,'#6c6f59',0,y,e,1);rect(c,'#888e78',e-2,y,3,1);rect(c,'#29382b',e+1,y,5,1);rect(c,'#071b13',e+6,y,3,1);
    for(let x=0;x<e-2;x++){const v=(hash(x,y,623)-.5)*24;rect(c,rgb(90+v,94+v,72+v),x,y,1,1);}
  }
  road(c,y=>edge(y)-13,12,'#818577');
  for(let block=0;block<6;block++){
    const y=18+block*160,e=edge(y),kind=block%3,depth=kind===1?36:kind===2?54:46,height=kind===2?80:66;
    slab(c,e-3,y,depth,height,r);
    if(kind===0){warehouse(c,e+4,y+7,21,36,r);crate(c,e+28,y+7);crate(c,e+28,y+19);crane(c,e+21,y+54,1);}
    if(kind===1){cylinder(c,e+11,y+16,9,7);cylinder(c,e+12,y+38,9,7);rect(c,'#283e2b',e+8,y+48,5,12);rect(c,'#9da485',e+8,y+48,1,12);crane(c,e+24,y+58,1);}
    if(kind===2){warehouse(c,e+5,y+7,32,44,r);warehouse(c,e+5,y+58,20,16,r,true);crate(c,e+35,y+54);crate(c,e+35,y+64);crane(c,e+43,y+21,1);}
    for(let yy=y+5;yy<y+height-3;yy+=12){rect(c,'#0c1c13',e+depth-6,yy,4,3);rect(c,'#d6ceb0',e+depth-6,yy,2,1);}
    if(block%2===0)ship(c,e+depth+15,y+height*.55,70+kind*8,r);
    warehouse(c,-9,y+7,24,46,r);warehouse(c,-4,y+65,22,35,r);
    if(block%2){bunker(c,-7,y+112,29,22);crate(c,25,y+125,7,6);}else{cylinder(c,10,y+119,10,7);cylinder(c,11,y+139,9,7);}
  }
  if(theme==='harbor'){
    for(let block=0;block<4;block++){
      const y=75+block*240;slab(c,163,y,61,114,r);slab(c,135,y+36,44,33,r);
      if(block%2){cylinder(c,185,y+25,12,9);cylinder(c,209,y+25,10,8);cylinder(c,191,y+49,11,8);warehouse(c,178,y+71,31,23,r);}
      else{warehouse(c,176,y+8,34,54,r);warehouse(c,178,y+71,31,23,r);}
      crane(c,153,y+51,-1);cylinder(c,201,y+105,9,6);crate(c,165,y+76);ship(c,147,y+111,76,r);
    }
  }else{
    for(let y=170;y<H;y+=320){slab(c,182,y,44,74,r);warehouse(c,190,y+9,30,41,r);cylinder(c,202,y+62,10,7);ship(c,169,y+10,84,r);}
  }
}
function alpine(c,r){
  // Jagged, clustered slabs read as a baked mountain heightfield, never triangles.
  for(let k=0;k<55;k++){
    const side=k%2?1:-1,x=112+side*(39+r()*70),y=r()*H;
    rock(c,x,y,10+r()*21,16+r()*34,r);
    if(k%3===0){const sx=x-8+r()*8,sy=y-11;line(c,'#d3d1bc',sx,sy,sx+8,sy-3);line(c,'#aeb19c',sx+2,sy+1,sx+12,sy-2);}
  }
  const center=y=>107+16*Math.sin(y/H*TAU*2)+6*Math.sin(y/H*TAU*5);road(c,center,14,'#938b73');
  for(let k=0;k<210;k++){const y=r()*H,x=r()*W;if(Math.abs(x-center(y))>14)tree(c,x,y,r,k%6===0);}
  for(let y=95;y<H;y+=280){slab(c,center(y)+17,y,59,49,r);warehouse(c,center(y)+24,y+7,27,31,r,true);warehouse(c,center(y)+56,y+11,13,29,r);}
}
function desert(c,r){
  for(let k=0;k<120;k++){const x=r()*W,y=r()*H;if(x<30||x>200)rock(c,x,y,2+r()*7,2+r()*5,r,true);}
  // Weathered multi-track railway, including real joins instead of sine-wave spurs.
  for(const x of [50,88,151,187])rail(c,x,0,H,r);
  for(let block=0;block<3;block++){
    const y=65+block*320;rail(c,50,y+121,136,r,t=>38*t*t*(3-2*t));rail(c,151,y+14,128,r,t=>36*t*t*(3-2*t));
    slab(c,2,y+12,29,106,r);warehouse(c,5,y+17,20,52,r,true);
    if(block%2){bunker(c,104,y+36,28,25);cylinder(c,120,y+86,10,8);}else{warehouse(c,107,y+43,25,51,r,true);crate(c,111,y+101,11,10);crate(c,125,y+103,9,8);}
    cylinder(c,214,y+48,9,7);cylinder(c,213,y+71,9,7);
    // Low signal housings, frogs, coupling gaps and offset wagon shadows.
    for(const yy of [y+7,y+154]){rect(c,'#27291c',70,yy,2,15);rect(c,'#b8a477',69,yy,1,15);rect(c,'#292b1c',67,yy,5,6);rect(c,'#b88439',68,yy+1,1,2);}
    railcar(c,187,y+171,42,block);railcar(c,187,y+219,39,block);
    railcar(c,50,y+13,46,block+1);if(block===1)railcar(c,50,y+65,38,2);
    rect(c,'#3d3827',82,y+249,12,3);rect(c,'#baaa7b',83,y+248,10,1);
  }
}
function factory(c,theme,r){
  for(let section=0;section<6;section++){
    const y=section*160;
    slab(c,8,y+8,69,118,r);slab(c,145,y+5,73,120,r);
    if(section%3===0){
      warehouse(c,16,y+17,46,54,r,true);warehouse(c,151,y+14,56,46,r);
      cylinder(c,30,y+94,13,10);cylinder(c,61,y+95,10,8);
      warehouse(c,153,y+74,24,42,r,true);warehouse(c,181,y+77,26,37,r,true);
    }else if(section%3===1){
      cylinder(c,30,y+31,13,10);cylinder(c,59,y+31,11,9);cylinder(c,30,y+60,13,10);cylinder(c,59,y+60,11,9);
      warehouse(c,17,y+82,48,24,r);bunker(c,155,y+17,49,31);warehouse(c,157,y+65,44,49,r,true);
    }else{
      warehouse(c,16,y+18,23,72,r);warehouse(c,44,y+18,22,72,r,true);bunker(c,23,y+97,34,20);
      for(let j=0;j<3;j++){cylinder(c,165+j*17,y+26,7,6);cylinder(c,165+j*17,y+44,7,6);}
      warehouse(c,153,y+69,26,44,r);bunker(c,185,y+77,24,33);
    }
    for(let x=17;x<68;x+=12)crate(c,x,y+113,9,8);
    // Exposed pipes and crosswalks connect the dense blocks.
    if(section%2===0){
      rect(c,'#0b130d',70,y+35,84,9);rect(c,'#848872',69,y+32,84,5);rect(c,'#c8c1a0',69,y+32,84,1);
      for(let x=73;x<151;x+=7){rect(c,'#3c4837',x,y+33,2,4);rect(c,'#e0d5af',x,y+33,1,1);}
      line(c,'#111b11',82,y+33,91,y+43);line(c,'#80916e',82,y+32,91,y+42);
      line(c,'#111b11',139,y+33,130,y+43);line(c,'#80916e',139,y+32,130,y+42);
    }
    for(const x of [83,136]){rect(c,'#101b11',x+3,y+7,5,118);rect(c,'#4c5942',x,y+4,5,118);rect(c,'#b1ad88',x,y+4,1,117);for(let yy=y+9;yy<y+121;yy+=15)rect(c,'#2b3728',x,yy,5,2);}
    if(theme==='core'){
      rubble(c,1,y+125,222,33,r,60);slab(c,94,y+56,31,51,r);
      rect(c,'#0c1510',101,y+61,20,39);rect(c,'#7b351e',102,y+62,17,35);
      for(let yy=y+64;yy<y+96;yy+=4){rect(c,'#ca682f',103,yy,14,2);rect(c,'#e29c49',104,yy,8,1);rect(c,'#282b1b',102,yy+2,16,1);}
    }else{
      rail(c,111,y,160,r);rubble(c,4,y+132,215,23,r,22);
    }
  }
  if(theme==='core')for(let k=0;k<17;k++){const x=r()*W,y=r()*H;ellipse(c,'#1b1d14',x,y,12+r()*9,7+r()*6);rubble(c,x-11,y-7,21,15,r,12);}
}

export function createTerrain(theme='ocean',index=0){
  const s=surface(W,H),c=s.getContext('2d',{alpha:false}),r=random(194502+index*1831);c.imageSmoothingEnabled=false;
  baseTexture(c,theme,index);
  // Draw beyond each end, then wrap the overhang. Ships, shadows, rocks and wakes
  // remain whole as the cached tile crosses its seam during continuous scrolling.
  const margin=176,layer=surface(W,H+margin*2),d=layer.getContext('2d');d.imageSmoothingEnabled=false;d.translate(0,margin);
  if(theme==='ocean'||theme==='harbor')coastal(d,theme,r);
  else if(theme==='alpine')alpine(d,r);
  else if(theme==='desert')desert(d,r);
  else if(theme==='fleet'){
    for(let y=70;y<H;y+=240){ship(d,37+r()*14,y,123+r()*22,r);ship(d,174+r()*10,y+121,106+r()*22,r);}
  }else if(theme==='fortress'||theme==='core')factory(d,theme,r);
  c.drawImage(layer,0,margin,W,H,0,0,W,H);
  c.drawImage(layer,0,0,W,margin,0,H-margin,W,margin);
  c.drawImage(layer,0,H+margin,W,margin,0,0,W,margin);
  return s;
}

export function createCloudLayer(){
  const h=640,s=surface(W,h),c=s.getContext('2d'),im=c.createImageData(W,h),p=im.data;
  for(let y=0;y<h;y++)for(let x=0;x<W;x++){
    const broad=noise(x,y,64,803,h),soft=noise(x,y,16,807,h),fine=noise(x,y,4,809,h);
    const density=broad*.65+soft*.27+fine*.08;
    const a=clamp((density-.54)*2.5,0,.27);
    const shade=clamp((soft-.35)*80,0,50),i=(y*W+x)*4;
    p[i]=190+shade;p[i+1]=200+shade*.8;p[i+2]=195+shade*.8;p[i+3]=Math.floor(a*255);
  }
  c.putImageData(im,0,0);return s;
}
