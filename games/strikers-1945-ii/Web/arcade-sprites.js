import { createBossArt } from './arcade-boss-art.js';
// Arcade material sprite renderer. Independently drawn pixel geometry with
// directional metal shading, solid occlusion, engraved seams and selected-plane colors.
// All canvases are built once by ArcadeArt; no runtime image requests.
const TAU=Math.PI*2;
const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function rect(c,color,x,y,w,h){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function line(c,color,x0,y0,x1,y1){c.fillStyle=color;x0=Math.round(x0);y0=Math.round(y0);x1=Math.round(x1);y1=Math.round(y1);let dx=Math.abs(x1-x0),sx=x0<x1?1:-1,dy=-Math.abs(y1-y0),sy=y0<y1?1:-1,err=dx+dy;for(let i=0;i<2048;i++){c.fillRect(x0,y0,1,1);if(x0===x1&&y0===y1)break;let e=err*2;if(e>=dy){err+=dy;x0+=sx;}if(e<=dx){err+=dx;y0+=sy;}}}
function poly(c,color,points){let lo=99999,hi=-99999;for(const p of points){lo=Math.min(lo,p[1]);hi=Math.max(hi,p[1]);}c.fillStyle=color;for(let y=Math.ceil(lo);y<Math.ceil(hi);y++){const xs=[];for(let i=0,j=points.length-1;i<points.length;j=i++){const a=points[i],b=points[j];if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y))xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));}xs.sort((a,b)=>a-b);for(let i=0;i<xs.length;i+=2)c.fillRect(Math.ceil(xs[i]),y,Math.ceil(xs[i+1])-Math.ceil(xs[i]),1);}}
function ellipse(c,color,x,y,rx,ry){c.fillStyle=color;for(let yy=-Math.floor(ry);yy<=Math.floor(ry);yy++){const xx=Math.floor(rx*Math.sqrt(Math.max(0,1-yy*yy/(ry*ry))));c.fillRect(Math.round(x)-xx,Math.round(y)+yy,xx*2+1,1);}}
function ring(c,outer,inner,x,y,r){ellipse(c,outer,x,y,r,r);ellipse(c,inner,x,y,r-1,r-1);}
function panel(c,x,y,w,h,p=['#101210','#5d6254','#a2a58b','#eee4bd']){
  const b=w>16&&h>14?3:1;
  poly(c,p[0],[[x+b,y],[x+w-b,y],[x+w,y+b],[x+w,y+h-b],[x+w-b,y+h],[x+b,y+h],[x,y+h-b],[x,y+b]]);
  poly(c,p[1],[[x+b,y+1],[x+w-b-1,y+1],[x+w-2,y+b],[x+w-2,y+h-b-1],[x+b,y+h-3],[x+1,y+h-b-1],[x+1,y+b]]);
  poly(c,p[2],[[x+b,y+1],[x+w-b-1,y+1],[x+w-b-3,y+3],[x+b+1,y+3],[x+2,y+b+1],[x+1,y+h-b-3],[x+1,y+b]]);
  line(c,p[3],x+b,y+1,x+w-b-2,y+1);line(c,p[3],x+1,y+b,x+1,y+h-b-3);
  rect(c,p[0],x+w-3,y+b,2,h-b-1);line(c,p[0],x+b,y+h-2,x+w-b,y+h-2);
  for(let xx=x+b+3;xx<x+w-b-2;xx+=7){rect(c,p[0],xx+1,y+4,1,1);rect(c,p[3],xx,y+3,1,1);rect(c,p[0],xx,y+h-5,1,1);}
  if(w>20&&h>20){line(c,p[0],x+4,y+h-7,x+w-6,y+h-7);line(c,p[2],x+4,y+h-6,x+w-6,y+h-6);}
}
function cockpit(c,x,y,w=5,h=8){rect(c,'#182e33',x,y,w,h);rect(c,'#3d6870',x+1,y+1,w-2,h-2);rect(c,'#72b8bf',x+1,y+1,w-2,2);rect(c,'#aecfd0',x+1,y+1,1,h-3);line(c,'#101d22',x,y+h-3,x+w-1,y+h-3);}
function roundel(c,x,y,color='#b44635'){ellipse(c,'#ddd9bb',x,y,2,2);ellipse(c,color,x,y,1,1);}
function vent(c,x,y,w,n=3){for(let i=0;i<n;i++){rect(c,'#1a2426',x,y+i*3,w,1);rect(c,'#71817a',x,y+i*3+1,w,1);}}
function turret(c,x,y,size=6,dir=1,color='#7b8a75'){ellipse(c,'#141c1b',x+2,y+3,size+1,size+1);ellipse(c,'#353f35',x,y,size,size);ellipse(c,color,x,y,size-1,size-1);line(c,'#b8bca0',x-size+2,y-size+2,x+size-3,y-size+2);rect(c,'#2b3430',x-2,y+(dir>0?0:-size-7),5,size+7);rect(c,'#8d9982',x-1,y+(dir>0?0:-size-6),2,size+7);rect(c,'#202827',x-2,y+(dir>0?size+6:-size-8),5,2);rect(c,'#c4c5a0',x-2,y-2,2,2);}

function rawPlayer(id){const s=canvas(42,42),c=s.getContext('2d');
  if(id==='p38'){
    poly(c,'#273c40',[[3,19],[14,15],[18,11],[24,11],[28,15],[39,19],[39,23],[27,23],[27,34],[32,36],[32,39],[10,39],[10,36],[15,34],[15,23],[3,23]]);
    poly(c,'#8ca9a5',[[4,19],[17,16],[19,12],[23,12],[26,16],[38,19],[38,22],[26,22],[25,34],[29,36],[29,38],[12,38],[12,36],[16,34],[16,22],[4,22]]);
    line(c,'#dce5d5',5,19,37,19);line(c,'#526e72',6,22,35,22);
    for(const x of [13,27]){poly(c,'#334b4d',[[x-3,11],[x-2,8],[x+2,8],[x+3,12],[x+2,35],[x-2,35]]);rect(c,'#a8bbb0',x-2,11,4,23);rect(c,'#d8ded0',x-2,12,1,21);rect(c,'#627e7d',x+1,13,2,21);rect(c,'#222e32',x-2,14,5,2);rect(c,'#c9d8c9',x-1,7,3,5);rect(c,'#d44c30',x-2,30,4,2);}
    poly(c,'#3e5a5b',[[18,20],[18,10],[20,5],[23,9],[24,24],[21,29]]);poly(c,'#c7d4c7',[[19,18],[19,10],[20,7],[22,10],[23,24],[21,27]]);cockpit(c,19,13,4,8);rect(c,'#bbc4ad',20,5,2,4);rect(c,'#455d61',19,24,4,2);roundel(c,8,21,'#395d8f');roundel(c,34,21,'#395d8f');
  }else if(id==='f5u'){
    // Oval lifting body; the two exposed nacelles and split vertical fins
    // carry the silhouette instead of a rectangular centre cockpit panel.
    poly(c,'#162334',[[15,7],[25,7],[30,11],[34,18],[35,24],[32,29],[27,34],[15,35],[10,31],[7,25],[7,18],[11,11]]);
    poly(c,'#617c92',[[15,8],[25,8],[29,12],[33,18],[33,25],[30,29],[26,32],[16,33],[11,29],[9,24],[9,18],[12,12]]);
    poly(c,'#96abb9',[[15,9],[24,9],[28,12],[30,18],[27,24],[16,27],[10,23],[11,17],[13,12]]);
    poly(c,'#728b9d',[[17,11],[23,10],[27,15],[27,25],[23,31],[17,30],[15,24],[15,18]]);
    line(c,'#c4d4de',13,13,16,9);line(c,'#c4d4de',16,9,24,9);
    line(c,'#354b61',10,26,15,31);line(c,'#253b51',26,32,32,26);
    for(const x of [12,30]){
      poly(c,'#142334',[[x-2,5],[x+1,4],[x+3,9],[x+3,22],[x+1,27],[x-2,25],[x-3,11]]);
      rect(c,'#829faf',x-2,7,4,15);rect(c,'#c7dce5',x-2,7,1,13);rect(c,'#263d58',x+1,8,2,16);
      rect(c,'#142233',x-2,13,5,2);rect(c,'#d3e1e5',x-1,5,2,3);
      rect(c,'#1a2a40',x-1,24,3,4);rect(c,'#adc4d1',x-1,24,1,3);
    }
    for(const x of [14,27]){
      poly(c,'#1b293b',[[x,28],[x+2,27],[x+3,36],[x+1,39],[x-1,37]]);
      rect(c,'#7495af',x,29,2,7);rect(c,'#b7d4e4',x,29,1,5);rect(c,'#bf3536',x,37,2,1);
    }
    poly(c,'#203447',[[19,13],[22,12],[24,15],[23,22],[20,24],[18,21]]);
    rect(c,'#0e1d2b',20,14,3,8);rect(c,'#85bdd3',20,15,1,5);rect(c,'#294e66',21,16,1,5);
    rect(c,'#bacbce',20,25,2,4);rect(c,'#3e5a75',20,29,3,3);
    roundel(c,9,22,'#315f91');roundel(c,32,22,'#315f91');
  }else if(id==='ta152'){
    poly(c,'#172c28',[[19,5],[23,5],[25,17],[40,20],[40,24],[25,23],[24,32],[30,35],[30,38],[12,38],[12,35],[18,32],[17,23],[2,24],[2,20],[17,17]]);
    poly(c,'#738972',[[20,5],[22,5],[24,18],[39,21],[39,23],[23,22],[23,33],[29,36],[29,37],[13,37],[13,36],[19,33],[19,22],[3,23],[3,21],[18,18]]);
    line(c,'#bbbea0',4,21,38,21);line(c,'#bfc3a5',20,9,20,32);rect(c,'#4d6253',22,9,2,23);rect(c,'#b6b785',18,8,6,4);rect(c,'#e7d1a0',20,4,2,4);cockpit(c,19,14,4,8);rect(c,'#a7ad86',18,27,6,3);rect(c,'#3c4f46',19,31,5,2);for(const x of [7,32]){rect(c,'#dddfc7',x,20,4,3);rect(c,'#253532',x+1,20,2,3);rect(c,'#253532',x,21,4,1);}
  }else if(id==='ki84'){
    poly(c,'#3b2925',[[19,6],[24,6],[25,16],[36,22],[36,26],[24,24],[24,33],[29,36],[29,39],[13,39],[13,36],[18,33],[18,24],[6,26],[6,22],[17,16]]);
    poly(c,'#9e6b4f',[[20,7],[23,7],[24,17],[35,23],[35,25],[23,23],[23,34],[28,37],[14,37],[19,34],[19,23],[7,25],[7,23],[18,17]]);
    poly(c,'#c5a580',[[19,10],[23,10],[23,18],[33,23],[26,23],[22,20],[20,20],[15,23],[8,24],[19,17]]);line(c,'#dbb789',8,23,18,19);line(c,'#dbb789',24,19,34,23);rect(c,'#665849',20,26,3,8);rect(c,'#d4bd90',19,28,4,2);cockpit(c,19,15,4,9);rect(c,'#b84c33',18,10,6,3);roundel(c,11,23);roundel(c,31,23);
  }else if(id==='j7w'){
    poly(c,'#333a2c',[[20,5],[23,7],[24,14],[30,15],[30,18],[24,18],[25,23],[37,29],[37,34],[24,32],[24,36],[18,36],[18,32],[5,34],[5,29],[17,23],[18,18],[12,18],[12,15],[18,14]]);
    poly(c,'#b2b18a',[[21,6],[23,14],[29,16],[29,17],[22,17],[24,24],[35,30],[35,32],[23,30],[23,35],[19,35],[19,30],[7,32],[7,30],[18,24],[20,17],[13,17],[13,16],[20,14]]);
    line(c,'#e4dbaf',8,30,18,26);line(c,'#e4dbaf',24,26,34,30);rect(c,'#dbd6ad',20,9,2,15);cockpit(c,19,19,5,8);rect(c,'#777e62',19,29,5,5);rect(c,'#404e3c',10,28,2,6);rect(c,'#d4d2a6',10,27,1,6);rect(c,'#404e3c',30,28,2,6);rect(c,'#d4d2a6',30,27,1,6);roundel(c,12,30);roundel(c,30,30);
  }else{
    poly(c,'#343c2d',[[19,5],[23,5],[25,14],[40,20],[40,25],[27,24],[26,33],[31,36],[31,39],[11,39],[11,36],[16,33],[15,24],[2,25],[2,20],[17,14]]);
    poly(c,'#918d69',[[20,6],[22,6],[24,15],[39,21],[39,24],[26,23],[24,33],[30,37],[12,37],[18,33],[17,23],[3,24],[3,21],[18,15]]);
    line(c,'#d4c39a',4,21,16,17);line(c,'#d4c39a',25,17,38,21);for(const x of [12,30]){rect(c,'#404d3b',x-3,11,6,19);rect(c,'#b7ad83',x-2,12,4,16);rect(c,'#e2caa2',x-2,13,1,12);rect(c,'#796e50',x+1,14,2,12);rect(c,'#313e34',x-2,17,4,2);rect(c,'#ac5d3b',x-2,13,4,2);}
    rect(c,'#c6bc8f',19,8,4,25);rect(c,'#697453',22,12,2,21);cockpit(c,18,13,6,9);line(c,'#dad0aa',19,7,19,12);roundel(c,6,22,'#3f5b7b');roundel(c,36,22,'#3f5b7b');rect(c,'#b7c0a3',16,35,10,1);
  }
  return s;
}

function planeEnemy(kind){const heavy=kind==='heavy'||kind==='carrier',sz=heavy?50:32,s=canvas(sz,sz),c=s.getContext('2d'),m=sz/2;
  c.translate(m,m);c.rotate(Math.PI);c.translate(-21,-21);
  const body=kind==='scout'?'#96866b':kind==='fighter'?'#687c72':'#8a8d70',hi=kind==='scout'?'#c8ba8e':kind==='fighter'?'#a7b7a2':'#c0c1a1',lo='#2a3532';
  if(heavy){
    poly(c,lo,[[19,3],[24,3],[26,13],[43,18],[43,25],[27,24],[26,34],[34,38],[34,42],[9,42],[9,38],[17,34],[16,24],[0,25],[0,18],[17,13]]);
    poly(c,body,[[20,4],[23,4],[25,14],[42,19],[42,24],[26,23],[24,35],[32,39],[10,39],[19,35],[18,23],[1,24],[1,19],[18,14]]);
    line(c,hi,2,19,17,15);line(c,hi,25,15,41,19);
    for(const x of [7,14,29,36]){rect(c,lo,x-2,12,5,17);rect(c,body,x-1,13,3,14);rect(c,hi,x-1,13,1,11);line(c,'#c1c1a6',x-4,12,x+4,12);rect(c,'#303c34',x-1,25,3,3);}
    rect(c,hi,20,5,3,30);cockpit(c,19,8,5,8);vent(c,19,22,5,3);roundel(c,4,21,'#bc4936');roundel(c,39,21,'#bc4936');
    if(kind==='carrier'){turret(c,21,29,4,-1);rect(c,'#e4ba65',17,18,9,2);}
  }else{
    poly(c,lo,[[20,7],[23,7],[25,18],[34,22],[34,26],[25,24],[24,31],[29,34],[29,37],[14,37],[14,34],[19,31],[18,24],[9,26],[9,22],[18,18]]);
    poly(c,body,[[20,8],[22,8],[24,19],[33,23],[33,25],[23,23],[23,32],[28,35],[15,35],[20,32],[20,23],[10,25],[10,23],[19,19]]);
    line(c,hi,11,23,18,20);line(c,hi,24,20,32,23);rect(c,hi,20,9,2,22);cockpit(c,20,15,3,7);rect(c,'#b84b37',19,11,5,3);line(c,'#c5c8ab',16,9,27,9);roundel(c,13,24);roundel(c,30,24);
  }return s;
}

function tankSprite(dynamicTurret=false){const s=canvas(26,30),c=s.getContext('2d');rect(c,'#17211f',4,5,19,22);for(const x of [4,19]){rect(c,'#3b4235',x,5,4,21);for(let y=6;y<26;y+=3){rect(c,'#797d65',x,y,4,1);rect(c,'#1e2925',x,y+1,1,1);}}panel(c,8,6,11,18);rect(c,'#a5ac82',10,8,7,3);vent(c,10,17,7,2);if(!dynamicTurret)turret(c,13,14,6,1);return s;}
function boatSprite(dynamicTurret=false){const s=canvas(30,44),c=s.getContext('2d');poly(c,'#132727',[[14,1],[19,7],[23,21],[22,38],[18,42],[9,42],[6,37],[6,18],[10,7]]);poly(c,'#899486',[[14,3],[17,8],[21,21],[20,37],[17,40],[10,40],[8,36],[8,20],[11,8]]);line(c,'#d3c9a5',14,4,9,19);line(c,'#b5b89c',9,20,9,36);panel(c,10,18,10,13);cockpit(c,12,19,6,4);rect(c,'#3f5146',12,25,5,6);rect(c,'#171f22',12,25,5,2);if(!dynamicTurret){turret(c,14,12,4,1);turret(c,14,35,4,1);}return s;}

// Eight material tones reproduce the strong black-to-ivory range of the arcade
// screenshots, while retaining deliberately distinct aircraft paint colors.
const RAMPS={
  p38:['#030611','#101c35','#253c68','#4d73a8','#82ade0','#badcf7','#e7f4ff','#ffffff'],
  f5u:['#020414','#071139','#102b68','#1753a4','#3183d2','#61b4ed','#b7e8ff','#f0fbff'],
  ta152:['#060803','#1b2408','#3e4b16','#63742a','#8e9e47','#c1cc76','#e3e8a6','#fff9d5'],
  ki84:['#030711','#111a2c','#35414b','#727d80','#a8b1ad','#d2d6c7','#f2efdc','#ffffff'],
  j7w:['#010c09','#002923','#005345','#008674','#1bb39c','#5bd7bc','#a5f0d8','#e6fff4'],
  mosquito:['#0a0706','#2a241e','#554a3b','#86765d','#bca784','#e1c9a5','#f8e6c7','#fff9e5'],
  olive:['#050603','#171b0d','#343b23','#586247','#7f8966','#aab18b','#d8d9b3','#fff8d5'],
  steel:['#030508','#10161b','#30383d','#555e61','#858e8c','#b5bbb1','#e2e1cc','#ffffeb'],
  sand:['#080604','#21170e','#4b3822','#7d6038','#ad8950','#d1ae69','#ead393','#fff1bd'],
  dark:['#000104','#080d12','#1a272e','#35434a','#5f6e70','#a2b2af','#dce8dd','#ffffff'],
};
const paletteRGB=p=>p.map(hex=>[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function finishMetal(s,ramp,seed=1,large=false){
  const c=s.getContext('2d'),image=c.getImageData(0,0,s.width,s.height),a=image.data,src=new Uint8ClampedArray(a),p=paletteRGB(ramp),w=s.width,h=s.height;
  const light=(x,y)=>{if(x<0||y<0||x>=w||y>=h)return 0;const n=(y*w+x)*4;return src[n+3]?(src[n]*.27+src[n+1]*.62+src[n+2]*.11):0;};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const n=(y*w+x)*4;if(src[n+3]<32)continue;
    const r=src[n],g=src[n+1],b=src[n+2],l=r*.27+g*.62+b*.11;
    // Stencilled red insignia and amber warning lights remain vivid.
    if(r>165&&g<110&&b<90){a[n]=Math.min(255,r*1.2);a[n+1]=Math.max(12,g*.7);a[n+2]=Math.max(8,b*.55);continue;}
    let t=clamp((l-26)/205,0,1);
    if(t<.25)t*=.66;
    const noise=(((Math.imul(x+seed,73)^Math.imul(y+seed*7,97))>>>0)%19-9)*(large?.0019:.0012);
    const facet=(light(x-1,y)+light(x,y-1)-light(x+1,y)-light(x,y+1))/1300;
    t=clamp(t+clamp(facet,-.065,.085)+noise,0,1);
    // Quantized interpolation keeps individual pixels crisp instead of blurred.
    const q=Math.round(t*21)/3,lo=Math.min(6,Math.floor(q)),f=q-lo;
    for(let k=0;k<3;k++)a[n+k]=Math.round(p[lo][k]*(1-f)+p[lo+1][k]*f);
    a[n+3]=255;
  }
  c.putImageData(image,0,0);return s;
}
function planeMarkings(c,id){
  const white='#f6ffff',navy='#071322';
  if(id==='p38'){
    // Twin boom tail, blue trim, bright aluminum leading edges.
    line(c,white,4,19,16,16);line(c,'#d8ecff',27,16,38,19);
    for(const x of [13,27]){rect(c,'#123b87',x-2,10,4,4);rect(c,'#77bcff',x-2,10,1,3);rect(c,'#f2faff',x-1,15,1,14);rect(c,'#17396c',x+1,15,1,18);rect(c,'#bc1818',x-1,31,3,1);}
    rect(c,navy,20,13,3,9);rect(c,'#b5ebff',20,14,1,5);rect(c,'#466f9c',21,16,1,3);line(c,'#effaff',11,36,30,36);
    rect(c,'#1f67d9',3,20,3,2);rect(c,'#184da9',36,20,3,2);
  }else if(id==='f5u'){
    line(c,'#76c8fc',13,13,16,9);line(c,'#a4ddff',16,9,24,9);
    line(c,'#165593',10,26,15,31);line(c,'#061c48',26,32,32,26);
    for(const x of [12,30]){
      rect(c,'#0b2555',x+1,8,2,16);rect(c,'#63baf4',x-2,7,2,14);rect(c,'#c6eeff',x-2,7,1,7);
      rect(c,'#081a39',x-2,13,5,2);rect(c,'#3b8cd4',x-1,24,2,3);
    }
    for(const x of [14,27]){rect(c,'#164b9a',x,29,2,7);rect(c,'#76c9ff',x,29,1,5);rect(c,'#ff2734',x,37,2,1);}
    // Narrow, dark bubble canopy; the bright patch is just the glass glint.
    rect(c,'#040d20',20,14,3,8);rect(c,'#8ddaf8',20,15,1,4);rect(c,'#244e86',21,16,1,5);
    rect(c,'#4c9ddf',20,25,2,3);rect(c,'#092957',20,29,3,2);
  }else if(id==='ta152'){
    rect(c,'#e4d844',18,8,6,3);rect(c,navy,20,13,3,17);rect(c,'#bdcd70',19,13,1,16);rect(c,'#eff9c8',20,15,1,4);
    line(c,'#dae594',3,21,17,18);line(c,'#b4c977',25,18,39,21);rect(c,'#f3d342',18,29,6,2);
    for(const x of [7,32]){rect(c,'#eff4d9',x,20,4,3);rect(c,'#111811',x+1,20,2,3);rect(c,'#111811',x,21,4,1);}
  }else if(id==='ki84'){
    rect(c,navy,20,9,3,25);rect(c,'#cde7ed',19,13,1,9);rect(c,'#7cc7df',20,15,1,5);rect(c,'#f8b333',18,11,6,2);
    line(c,'#e9a82a',7,23,17,19);line(c,'#ffcc49',25,19,35,23);line(c,'#faffef',7,24,17,21);line(c,'#e5e9d9',26,21,35,24);
    roundel(c,11,24,'#dc2624');roundel(c,31,24,'#dc2624');rect(c,'#f6f1db',19,35,4,2);
  }else if(id==='j7w'){
    rect(c,'#00251e',20,9,3,24);rect(c,'#97f9e4',19,16,1,10);rect(c,'#25bdaa',20,20,1,5);rect(c,'#f2ce39',12,29,5,1);rect(c,'#dcad21',26,29,5,1);
    line(c,'#78ead6',7,30,17,25);line(c,'#53cdb4',25,25,35,30);line(c,'#003a2f',7,32,17,30);line(c,'#003a2f',25,30,35,32);
    rect(c,'#59dbbd',13,16,6,1);rect(c,'#28ad95',24,16,5,1);roundel(c,11,30,'#df3030');roundel(c,31,30,'#d32927');
  }else{
    line(c,'#fff4df',3,21,17,15);line(c,'#fce3b9',25,15,39,21);line(c,'#ca8c36',3,22,16,18);line(c,'#b9782b',26,18,39,22);
    for(const x of [12,30]){rect(c,'#342d2a',x+1,13,2,13);rect(c,'#fff2dc',x-2,12,1,13);rect(c,'#dcb778',x-1,12,2,7);rect(c,'#fdf9ee',x-1,11,2,2);}
    rect(c,navy,19,12,4,13);rect(c,'#d9e7e2',19,14,1,7);rect(c,'#fff4e7',20,27,2,7);rect(c,'#d0ae7d',16,35,10,2);
  }
}
function gunPod(c,x,y,r,p,barrels=2){
  ellipse(c,p[0],x+2,y+3,r+2,r+1);ellipse(c,p[1],x,y,r,r);ellipse(c,p[3],x-1,y-1,r-1,r-1);ellipse(c,p[4],x-2,y-2,r-3,r-3);
  line(c,p[6],x-r+3,y-r+2,x+2,y-r+1);line(c,p[2],x-r+1,y+1,x+r-1,y+1);
  for(let k=0;k<barrels;k++){const xx=x+(k-(barrels-1)/2)*4;rect(c,p[0],xx-2,y+1,4,r+11);rect(c,p[3],xx-1,y+1,2,r+10);rect(c,p[6],xx-1,y+1,1,r+7);rect(c,p[0],xx-2,y+r+8,4,3);rect(c,p[2],xx-1,y+r+8,2,1);}
  rect(c,p[6],x-4,y-4,2,1);rect(c,p[0],x+2,y-3,2,2);
}
export function createPlayerSprite(id='p38'){
  const name=Object.hasOwn(RAMPS,id)?id:'p38',s=finishMetal(rawPlayer(name),RAMPS[name],13,false);
  planeMarkings(s.getContext('2d'),name);
  aircraftSurface(s,name);return s;
}

// Fine surface relief is drawn at source-pixel resolution. A small amount of
// opaque highlight is more legible at the 32 px play size than a glow/filter.
function aircraftSurface(s,id){
  const c=s.getContext('2d'),p=RAMPS[id],ink=p[1],shine=p[6];
  if(id==='p38'){
    for(const x of [13,27]){rect(c,p[7],x-2,17,1,10);rect(c,p[3],x,17,1,15);rect(c,ink,x+1,22,1,8);rect(c,'#f6ffff',x-1,7,1,3);}
    for(const x of [8,30]){line(c,p[2],x,21,x+4,21);rect(c,p[6],x,20,3,1);}
    line(c,p[6],12,37,29,37);rect(c,p[0],19,23,4,1);rect(c,p[6],19,24,2,1);
  }else if(id==='f5u'){
    // The lifting body is a rounded dish, with two separate nacelles. Broken
    // arcs and a restrained highlight keep it from reading as a blue box.
    line(c,p[5],12,16,15,11);line(c,p[6],16,10,23,10);line(c,p[3],14,25,17,29);
    line(c,p[1],24,30,28,27);line(c,p[2],28,26,31,22);rect(c,p[2],17,25,2,3);
    for(const x of [12,30]){rect(c,p[7],x-2,8,1,7);rect(c,p[0],x+2,16,1,7);rect(c,p[5],x-1,22,2,2);}
    rect(c,'#e1f7ff',20,14,1,2);rect(c,p[1],21,21,2,2);
  }else if(id==='ta152'){
    for(const x of [5,11,28,34]){rect(c,p[2],x,22,3,1);rect(c,p[5],x,21,3,1);}
    rect(c,p[5],19,22,1,6);rect(c,p[0],23,18,1,11);rect(c,p[7],20,5,1,3);
    line(c,p[3],14,36,18,34);line(c,p[2],24,34,28,36);rect(c,p[6],20,32,2,2);
  }else if(id==='ki84'){
    line(c,p[7],8,23,16,20);line(c,p[5],26,20,34,23);line(c,p[2],9,25,16,23);
    line(c,p[3],26,23,33,25);rect(c,p[6],19,25,1,8);rect(c,p[1],23,24,1,9);
    rect(c,'#cee7ee',20,16,1,3);rect(c,p[0],21,21,2,3);rect(c,p[7],20,7,1,2);
  }else if(id==='j7w'){
    line(c,p[6],8,30,16,26);line(c,p[4],26,26,34,30);line(c,p[1],8,32,16,30);
    line(c,p[0],26,30,34,32);rect(c,p[7],20,7,1,6);rect(c,p[5],19,27,1,6);
    rect(c,p[0],23,27,1,7);rect(c,p[6],11,28,1,3);rect(c,p[4],30,28,1,3);
  }else{
    for(const x of [12,30]){rect(c,p[7],x-2,15,1,9);rect(c,p[2],x+1,18,1,8);rect(c,p[0],x-1,26,3,2);}
    for(const x of [4,7,33,36]){rect(c,p[6],x,22,2,1);rect(c,p[2],x,24,2,1);}
    rect(c,p[7],19,26,1,7);rect(c,p[1],23,27,1,7);line(c,p[5],14,37,28,37);
  }
  // One-pixel canopy rim / reflected sky; never recolor the whole fuselage.
  const yy=id==='j7w'?20:id==='f5u'?15:15;
  rect(c,'#e4f8f8',19+(id==='f5u'?1:0),yy,1,2);
}

export const PLAYER_FLIP_HEIGHTS=[1,.86,.58,.25,-.25,-.66,-1,-.72,-.3,.28,.7,1];
export const PLAYER_FLIP_LIFT=[0,-3,-6,-9,-11,-12,-11,-9,-6,-4,-2,0];

function propeller(c,id,phase){
  const centers=id==='p38'?[[13,9],[27,9]]:id==='f5u'?[[12,5],[30,5]]:id==='mosquito'?[[12,11],[30,11]]:id==='j7w'?[[21,36]]:[[21,id==='ta152'?7:8]];
  const widths=[6,4,2,5],colors=['#acbfc4','#e0e9de','#73888c','#c1d0cc'];
  for(const [x,y]of centers){
    const n=widths[phase];line(c,colors[phase],x-n,y,x+n,y);
    if(phase===1||phase===3){rect(c,'#637a80',x-n,y+1,2,1);rect(c,'#c8d5d1',x+n-1,y-1,2,1);}
    rect(c,'#edf5eb',x,y,1,1);
  }
}

// Pixel-authored banking is a perspective pose, not a rotating flat card.
// Inverse sampling leaves every occupied destination pixel opaque and avoids
// fractional Canvas transforms, even when a 42 px source is shown at 32 px.
export function createPlayerPose(source,id,bank=0,phase=0,flipFrame=-1){
  const working=canvas(42,42),wc=working.getContext('2d');wc.drawImage(source,0,0);propeller(wc,id,phase%4);
  const s=canvas(42,42),c=s.getContext('2d'),src=wc.getImageData(0,0,42,42).data,out=c.createImageData(42,42),a=out.data;
  const b=clamp(Math.round(bank),-2,2),roll=Math.abs(b),scaleX=1-roll*.15;
  const fy=flipFrame<0?1:PLAYER_FLIP_HEIGHTS[clamp(flipFrame,0,11)],underside=fy<0;
  for(let y=0;y<42;y++)for(let x=0;x<42;x++){
    const sx=Math.round(21+(x-21)/scaleX),sy=Math.round(21+(y-21)/fy-b*(sx-21)*.055);
    if(sx<0||sy<0||sx>=42||sy>=42)continue;
    const q=(sy*42+sx)*4;if(!src[q+3])continue;
    const k=(y*42+x)*4,wing=Math.min(1,Math.max(0,(Math.abs(sx-21)-3)/10));
    const shade=underside?.6:(1+Math.sign((sx-21)*b)*wing*roll*.075);
    for(let v=0;v<3;v++)a[k+v]=clamp(Math.round(src[q+v]*shade),0,255);
    a[k+3]=src[q+3];
  }
  c.putImageData(out,0,0);return s;
}
export function createEnemySprite(type,{dynamicTurret=false}={}){
  const s=type==='tank'?tankSprite(dynamicTurret):type==='boat'?boatSprite(dynamicTurret):planeEnemy(type);
  const ramp=type==='scout'?RAMPS.olive:type==='fighter'?RAMPS.steel:type==='boat'?RAMPS.steel:RAMPS.olive;
  finishMetal(s,ramp,31,true);
  const c=s.getContext('2d');
  if(type==='tank'){gunPod(c,13,dynamicTurret?18:13,5,RAMPS.olive,dynamicTurret?0:1);rect(c,'#eff3b7',9,7,6,1);}
  if(type==='boat'){gunPod(c,14,12,4,RAMPS.steel,dynamicTurret?0:1);gunPod(c,dynamicTurret?15:14,dynamicTurret?28:34,3,RAMPS.steel,dynamicTurret?0:1);}
  return s;
}
export function createBossSprite(index=0,phase=0){return createBossArt(index,phase);}
