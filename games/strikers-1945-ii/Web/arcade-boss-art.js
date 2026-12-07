// Vehicle-scale boss art, independently authored from the proportions and
// materials visible in the publisher's arcade screenshots. All geometry is
// rasterised at the 224 x 320 playfield's native resolution; no image assets.
// Metadata deliberately has no DOM dependency: gameplay imports it as well.
const OLIVE=['#090e0b','#192119','#303b28','#4e5c3d','#6a7853','#8d9870','#b1b98b','#d6d7ad'];
const STEEL=['#080e10','#1a2628','#344346','#526367','#71827f','#92a29a','#bdc7b2','#e4e4c5'];
const GOLD=['#130e08','#302616','#53442a','#79663d','#9d8c55','#c1b176','#dbcc92','#f0dfac'];
const IVORY=['#11100e','#302d27','#504b40','#746c57','#9a9077','#beb49a','#dcd4b5','#f5eccb'];
const DARK=['#060c0f','#152226','#2a3c42','#435c63','#658087','#8ca6a5','#b8c9bd','#dfdfbf'];
const PROFILES=[
  {width:188,height:136,rx:76,ry:46,palette:'olive',name:'twin-hull flying boat',mounts:[{x:-36,y:25,barrel:12},{x:36,y:25,barrel:12},{x:0,y:3,barrel:14}],hitRegions:[{x:-36,y:0,rx:14,ry:55},{x:36,y:0,rx:14,ry:55},{x:0,y:-11,rx:88,ry:18},{x:0,y:8,rx:29,ry:15}]},
  {width:146,height:174,rx:52,ry:71,palette:'steel',name:'armored carrier',mounts:[{x:-38,y:34,barrel:14},{x:38,y:34,barrel:14},{x:0,y:4,barrel:14}],hitRegions:[{x:0,y:0,rx:38,ry:76},{x:-41,y:12,rx:21,ry:43},{x:41,y:12,rx:21,ry:43}]},
  {width:164,height:154,rx:62,ry:61,palette:'olive',name:'siege crawler',mounts:[{x:-48,y:30,barrel:12},{x:48,y:30,barrel:12},{x:0,y:7,barrel:14}],hitRegions:[{x:0,y:-1,rx:39,ry:59},{x:-49,y:2,rx:23,ry:57},{x:49,y:2,rx:23,ry:57}]},
  {width:130,height:184,rx:46,ry:78,palette:'gold',name:'armored rail engine',mounts:[{x:-29,y:26,barrel:12},{x:29,y:26,barrel:12},{x:0,y:-13,barrel:14}],hitRegions:[{x:0,y:0,rx:29,ry:83},{x:0,y:-18,rx:55,ry:24},{x:0,y:27,rx:46,ry:25}]},
  {width:118,height:192,rx:39,ry:82,palette:'steel',name:'heavy battleship',mounts:[{x:0,y:38,barrel:14},{x:-25,y:5,barrel:10},{x:25,y:5,barrel:10}],hitRegions:[{x:0,y:0,rx:34,ry:85},{x:0,y:2,rx:48,ry:35}]},
  {width:202,height:124,rx:83,ry:40,palette:'dark',name:'swept mechanical wing',mounts:[{x:-62,y:7,barrel:12},{x:62,y:7,barrel:12},{x:0,y:22,barrel:14}],hitRegions:[{x:0,y:3,rx:24,ry:46},{x:-47,y:-10,rx:39,ry:20},{x:47,y:-10,rx:39,ry:20},{x:-77,y:17,rx:13,ry:23},{x:77,y:17,rx:13,ry:23}]},
  {width:166,height:170,rx:65,ry:68,palette:'olive',name:'industrial walker',mounts:[{x:-48,y:19,barrel:14},{x:48,y:19,barrel:14},{x:0,y:14,barrel:12}],hitRegions:[{x:0,y:-6,rx:35,ry:61},{x:-48,y:4,rx:24,ry:54},{x:48,y:4,rx:24,ry:54},{x:-35,y:54,rx:18,ry:22},{x:35,y:54,rx:18,ry:22}]},
  {width:172,height:176,rx:66,ry:70,palette:'ivory',name:'final articulated machine',mounts:[{x:-50,y:17,barrel:14},{x:50,y:17,barrel:14},{x:0,y:11,barrel:14}],hitRegions:[{x:0,y:-33,rx:34,ry:37},{x:0,y:12,rx:26,ry:29},{x:-52,y:-5,rx:25,ry:30},{x:52,y:-5,rx:25,ry:30},{x:-29,y:52,rx:13,ry:30},{x:29,y:52,rx:13,ry:30}]},
];
export const BOSS_ART_PROFILES=Object.freeze(PROFILES.map(p=>Object.freeze({...p,entryY:Math.max(58,Math.round(p.height/2-8)),mounts:Object.freeze(p.mounts.map(Object.freeze)),hitRegions:Object.freeze(p.hitRegions.map(Object.freeze))})));
const PALETTES={olive:OLIVE,steel:STEEL,gold:GOLD,ivory:IVORY,dark:DARK};
const r=(c,color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));};
function line(c,color,x,y,xx,yy){x=Math.round(x);y=Math.round(y);xx=Math.round(xx);yy=Math.round(yy);c.fillStyle=color;const dx=Math.abs(xx-x),sx=x<xx?1:-1,dy=-Math.abs(yy-y),sy=y<yy?1:-1;let e=dx+dy;for(let n=0;n<1024;n++){c.fillRect(x,y,1,1);if(x===xx&&y===yy)break;const z=2*e;if(z>=dy){e+=dy;x+=sx;}if(z<=dx){e+=dx;y+=sy;}}}
function poly(c,color,points){c.fillStyle=color;const lo=Math.ceil(Math.min(...points.map(v=>v[1]))),hi=Math.ceil(Math.max(...points.map(v=>v[1])));for(let y=lo;y<hi;y++){const xs=[];for(let i=0,j=points.length-1;i<points.length;j=i++){const a=points[i],b=points[j];if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y))xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));}xs.sort((a,b)=>a-b);for(let i=0;i<xs.length-1;i+=2)c.fillRect(Math.ceil(xs[i]),y,Math.ceil(xs[i+1])-Math.ceil(xs[i]),1);}}
function oval(c,color,x,y,rx,ry=rx){c.fillStyle=color;for(let yy=-Math.floor(ry);yy<=Math.floor(ry);yy++){const w=Math.floor(rx*Math.sqrt(Math.max(0,1-yy*yy/(ry*ry))));c.fillRect(Math.round(x)-w,Math.round(y)+yy,w*2+1,1);}}
function rod(c,x,y,xx,yy,p,w=5){for(let i=w;i>=0;i--){const color=i===w?p[0]:i===w-1?p[2]:i===1?p[6]:p[4];line(c,color,x+i-w/2,y,xx+i-w/2,yy);}line(c,p[0],x-w/2,y+2,xx-w/2,yy+2);}
function rivet(c,x,y,p){r(c,p[0],x+1,y+1,2,2);r(c,p[6],x,y,1,1);r(c,p[3],x+1,y,1,1);}
function seam(c,x,y,xx,yy,p){line(c,p[1],x+1,y+1,xx+1,yy+1);line(c,p[5],x,y,xx,yy);}
function armor(c,pts,p=OLIVE){poly(c,p[0],pts.map(([x,y])=>[x+3,y+4]));poly(c,p[2],pts);const cx=pts.reduce((a,v)=>a+v[0],0)/pts.length,cy=pts.reduce((a,v)=>a+v[1],0)/pts.length;poly(c,p[4],pts.map(([x,y])=>[x+(cx-x)*.055,y+(cy-y)*.055]));for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];if(b[0]-a[0]-(b[1]-a[1])>0)line(c,p[6],a[0]+1,a[1]+1,b[0]-1,b[1]+1);else line(c,p[1],a[0],a[1],b[0],b[1]);}}
function plate(c,x,y,w,h,p=OLIVE,bevel=3){armor(c,[[x+bevel,y],[x+w-bevel,y],[x+w,y+bevel],[x+w,y+h-bevel],[x+w-bevel,y+h],[x+bevel,y+h],[x,y+h-bevel],[x,y+bevel]],p);r(c,p[3],x+3,y+h-5,w-6,3);r(c,p[5],x+3,y+2,w-6,2);if(w>13&&h>12){for(const xx of[x+4,x+w-6])for(const yy of[y+5,y+h-7])rivet(c,xx,yy,p);}if(w>28&&h>25){line(c,p[2],x+w-6,y+8,x+w-6,y+h-9);line(c,p[5],x+w-7,y+8,x+w-7,y+h-10);line(c,p[2],x+8,y+h-9,x+w-11,y+h-9);line(c,p[5],x+8,y+h-8,x+w-11,y+h-8);r(c,p[2],x+7,y+9,4,3);r(c,p[6],x+7,y+9,3,1);}}
function dome(c,x,y,rx,ry,p=OLIVE){oval(c,p[0],x+2,y+3,rx+1,ry+1);oval(c,p[1],x,y,rx,ry);for(let k=2;k<8;k++){const z=1-(k-1)*.105;oval(c,p[k],x-(k-1)*.7,y-(k-1)*.65,Math.max(1,rx*z),Math.max(1,ry*z));}oval(c,p[5],x-2,y-2,rx*.55,ry*.52);}
function cylinder(c,x,y,w,h,p=OLIVE){oval(c,p[0],x+w/2+2,y+3,w/2+1,4);r(c,p[0],x,y,w,h);for(let i=0;i<w;i++){const t=i/w;const shade=t<.12?2:t<.24?5:t<.40?6:t<.64?4:t<.82?3:1;r(c,p[shade],x+i,y+2,1,h-4);}oval(c,p[3],x+w/2,y,w/2,4);line(c,p[6],x+2,y-2,x+w-3,y-2);oval(c,p[1],x+w/2,y+h,w/2,4);line(c,p[4],x+2,y+h-1,x+w-3,y+h-1);}
function grille(c,x,y,w,h,p=OLIVE,spacing=3){r(c,p[0],x-1,y-1,w+2,h+2);r(c,p[2],x,y,w,h);for(let yy=y;yy<y+h;yy+=spacing){r(c,p[5],x,yy,w-1,1);r(c,p[0],x+1,yy+1,w-1,1);}line(c,p[6],x-1,y-1,x+w,y-1);}
function hatch(c,x,y,w,h,p,open=false){if(!open){plate(c,x,y,w,h,p);seam(c,x+w/2,y+2,x+w/2,y+h-3,p);r(c,p[1],x+w/2-3,y+h/2,7,2);return;}plate(c,x-5,y-3,6,h+5,p,1);plate(c,x+w-1,y-3,6,h+5,p,1);r(c,p[0],x,y,w,h);for(let xx=x+2;xx<x+w-2;xx+=5){r(c,p[3],xx,y+2,2,h-4);r(c,p[6],xx,y+3,1,h-7);}for(let yy=y+4;yy<y+h;yy+=8)r(c,p[1],x+1,yy,w-2,3);}
function cockpit(c,x,y,w,h,p=OLIVE){poly(c,p[0],[[x+2,y],[x+w-2,y],[x+w,y+h],[x,y+h]]);r(c,'#244247',x+2,y+1,w-4,h-3);r(c,'#58878a',x+2,y+1,w-4,2);r(c,'#aacac0',x+3,y+1,w-6,1);for(let xx=x+3;xx<x+w-1;xx+=4)r(c,p[1],xx,y+2,1,h-2);line(c,p[5],x,y+h,x+w,y+h);}
function gear(c,x,y,size,p=STEEL){oval(c,p[0],x,y,size+2);for(let i=0;i<12;i++){const a=i*Math.PI/6;const xx=Math.round(x+Math.cos(a)*size),yy=Math.round(y+Math.sin(a)*size);r(c,p[3],xx-2,yy-2,4,4);}dome(c,x,y,size-2,size-2,p);oval(c,p[0],x,y,size-5);oval(c,p[4],x,y,2);}
function base(c,x,y,p=OLIVE,size=8){dome(c,x,y,size,size-1,p);oval(c,p[1],x,y,size-4,size-5);r(c,p[6],x-size+3,y-3,2,2);r(c,p[0],x+size-2,y-1,2,3);}
function markings(c,x,y,p=OLIVE){r(c,p[1],x,y,9,5);r(c,p[6],x+1,y+1,2,3);r(c,p[6],x+5,y+1,3,1);r(c,p[6],x+7,y+2,1,2);}
function torn(c,x,y,w,h,p=OLIVE){poly(c,p[0],[[x,y+2],[x+5,y],[x+8,y+3],[x+w-5,y-1],[x+w,y+4],[x+w-2,y+h-2],[x+w-8,y+h+2],[x+7,y+h],[x+2,y+h-4]]);for(let i=0;i<5;i++){const xx=x+3+i*(w-6)/5;line(c,p[2],xx,y+3,xx+3,y+h-3);r(c,p[5],xx,y+2,2,1);}line(c,p[6],x+2,y+2,x+5,y);line(c,p[3],x+w-7,y+h,x+w-2,y+h-2);r(c,'#bc5121',x+w/2,y+h/2,3,2);r(c,'#edb15c',x+w/2,y+h/2,1,1);}
function track(c,x,y,w,h,p=OLIVE){r(c,p[0],x-2,y-3,w+4,h+7);for(let yy=y;yy<y+h;yy+=5){r(c,p[2],x,yy,w,3);r(c,p[4],x,yy,w-2,1);r(c,p[1],x+3,yy+1,w-5,2);}for(let yy=y+7;yy<y+h-2;yy+=14)gear(c,x+w/2,yy,5,p);line(c,p[5],x,y,x,y+h);line(c,p[0],x+w-1,y,x+w-1,y+h);}
function floatplane(c,damaged){const p=OLIVE;
  // Two deep boat hulls and a high straight wing are the recognisable shape.
  for(const s of[-1,1]){const x=s*36;armor(c,[[x-6,-58],[x+6,-58],[x+11,-25],[x+14,36],[x+9,54],[x,61],[x-10,54],[x-14,34],[x-10,-25]],p);cylinder(c,x-7,-38,14,71,p);armor(c,[[x-11,27],[x+11,27],[x+12,40],[x+7,53],[x,57],[x-8,51]],p);cockpit(c,x-8,32,16,9,p);line(c,p[1],x+8,-34,x+10,29);for(let yy=-34;yy<30;yy+=12)seam(c,x-6,yy,x+7,yy,p);armor(c,[[x-15,-49],[x-8,-57],[x+13,-54],[x+20,-44],[x+18,-39],[x-15,-41]],p);}
  armor(c,[[-89,-19],[-69,-30],[-15,-28],[0,-34],[15,-28],[69,-30],[89,-19],[90,-5],[58,0],[16,0],[12,17],[-12,17],[-16,0],[-58,0],[-90,-5]],p);
  for(const s of[-1,1]){for(const k of[0,1]){const x=s*(26+k*36);cylinder(c,x-6,-29,12,27,p);grille(c,x-4,-23,8,8,p);oval(c,p[0],x,0,7,4);oval(c,p[4],x-1,-1,5,3);}seam(c,s*15,-23,s*77,-19,p);line(c,p[2],s*45,-10,s*84,-8);for(let xx=19;xx<83;xx+=13)rivet(c,s*xx,-17,p);markings(c,s*76-4,-15,p);}
  plate(c,-13,-17,26,30,p);cockpit(c,-8,-13,16,7,p);hatch(c,-8,-2,16,13,p,damaged);for(const x of[-36,36])base(c,x,25,p,7);base(c,0,3,p,7);
  if(damaged){for(const x of[-36,36])torn(c,x-8,-39,16,18,p);torn(c,-73,-13,15,10,p);torn(c,59,-11,17,8,p);}
}
function carrier(c,damaged){const p=STEEL;
  for(const s of[-1,1]){const x=s*42;armor(c,[[x-15,-42],[x+12,-40],[x+20,-21],[x+19,37],[x+9,60],[x-9,60],[x-18,34],[x-18,-19]],p);cylinder(c,x-9,-30,18,61,p);grille(c,x-6,-23,12,16,p);plate(c,x-13,8,26,28,p);base(c,s*38,34,p,9);}
  armor(c,[[-13,-80],[12,-80],[28,-62],[34,-28],[31,47],[17,76],[0,82],[-18,72],[-33,42],[-31,-31],[-26,-63]],p);
  armor(c,[[-19,-64],[20,-64],[26,-47],[26,41],[14,65],[-13,65],[-26,40],[-26,-47]],p);line(c,p[7],-24,-41,-24,41);line(c,p[1],23,-42,23,43);
  for(let yy=-51;yy<57;yy+=13){line(c,p[2],-24,yy,24,yy);rivet(c,-22,yy-3,p);rivet(c,20,yy-3,p);}
  plate(c,-21,-42,42,34,p);cylinder(c,-13,-53,26,21,p);grille(c,-9,-52,18,10,p);cockpit(c,-16,-30,32,8,p);plate(c,-14,-16,28,27,p);base(c,0,4,p,10);hatch(c,-16,25,32,28,p,damaged);grille(c,-10,59,20,7,p);rod(c,0,-60,0,-77,p,3);line(c,p[6],-16,-71,17,-71);markings(c,-4,13,p);
  if(damaged){torn(c,-18,-37,17,14,p);torn(c,26,-12,20,17,p);gear(c,0,37,10,p);}
}
function crawler(c,damaged){const p=OLIVE;
  for(const s of[-1,1]){const x=s*53;track(c,x-15,-57,30,119,p);plate(c,x-17,-43,34,39,p);armor(c,[[x-18,-3],[x+18,-3],[x+22,26],[x+14,48],[x-15,48],[x-21,24]],p);cylinder(c,x-9,36,18,20,p);oval(c,p[0],x,57,8,6);oval(c,p[3],x-1,55,5,3);base(c,s*48,30,p,10);}
  armor(c,[[-23,-66],[23,-66],[41,-43],[39,31],[24,59],[-24,59],[-39,31],[-40,-43]],p);plate(c,-28,-52,56,43,p);grille(c,-19,-45,38,15,p);cockpit(c,-15,-23,30,7,p);cylinder(c,-14,-7,28,46,p);hatch(c,-21,25,42,23,p,damaged);dome(c,0,2,23,20,p);base(c,0,7,p,13);markings(c,-4,-13,p);
  for(const s of[-1,1]){rod(c,s*27,-31,s*38,19,STEEL,4);plate(c,s*34-7,-9,14,18,p);grille(c,s*53-9,-35,18,13,p);}
  if(damaged){for(const x of[-53,53])torn(c,x-13,-30,26,18,p);gear(c,0,34,12,STEEL);torn(c,-20,-47,24,14,p);}
}
function railEngine(c,damaged){const p=GOLD;
  // The rail stage boss is longitudinal: gold spine, broad gray crossbars,
  // round lower guns and exposed side wheel assemblies, never a wide tank.
  for(const s of[-1,1]){const x=s*25;track(c,x-7,-79,14,160,STEEL);for(const yy of[-59,-29,7,44,66]){gear(c,x,yy,8,STEEL);rod(c,x-5,yy-8,x+5,yy+9,STEEL,3);}}
  armor(c,[[-12,-86],[12,-86],[21,-72],[23,65],[13,83],[-13,83],[-23,65],[-22,-72]],p);cylinder(c,-16,-75,32,135,p);plate(c,-21,-80,42,33,p);grille(c,-12,-72,24,14,p);plate(c,-24,-44,48,38,p);
  for(const yy of[-34,6]){plate(c,-55,yy,110,13,STEEL,2);for(const x of[-47,38]){plate(c,x,yy-5,10,21,p,2);r(c,p[7],x+2,yy-3,2,10);}line(c,STEEL[6],-49,yy+2,48,yy+2);line(c,STEEL[1],-48,yy+8,48,yy+8);}
  cylinder(c,-13,-44,26,34,p);base(c,0,-13,p,12);for(const s of[-1,1]){plate(c,s*29-16,17,32,29,p);base(c,s*29,26,STEEL,12);grille(c,s*25-5,50,10,13,p);}
  armor(c,[[-20,34],[20,34],[24,59],[17,78],[0,85],[-18,77],[-24,58]],p);hatch(c,-13,40,26,27,p,damaged);grille(c,-13,70,26,7,STEEL);r(c,STEEL[0],-25,78,50,5);r(c,STEEL[4],-23,78,46,2);cockpit(c,-10,-64,20,8,p);markings(c,-4,-47,p);
  if(damaged){torn(c,-21,-37,18,18,p);torn(c,8,-67,12,16,p);gear(c,0,50,10,STEEL);}
}
function battleship(c,damaged){const p=STEEL;
  armor(c,[[-10,-89],[10,-89],[25,-71],[34,-39],[38,17],[29,61],[15,83],[0,91],[-16,83],[-30,60],[-38,16],[-34,-39],[-24,-72]],p);
  armor(c,[[-9,-80],[9,-80],[22,-62],[29,-34],[31,19],[24,56],[12,76],[0,82],[-12,76],[-24,55],[-31,19],[-29,-34],[-21,-62]],p);
  for(const s of[-1,1]){line(c,p[6],s*24,-52,s*29,30);line(c,p[1],s*21,-51,s*26,29);for(let yy=-46;yy<36;yy+=8)line(c,p[5],s*25,yy,s*30,yy+1);plate(c,s*32-13,-9,26,29,p);base(c,s*25,5,p,7);}
  plate(c,-18,-35,36,60,p);plate(c,-15,-27,30,30,p);cylinder(c,-9,-52,18,22,p);grille(c,-6,-51,12,12,p);cockpit(c,-12,-20,24,9,p);plate(c,-20,14,40,33,p);base(c,0,38,p,13);hatch(c,-13,50,26,19,p,damaged);dome(c,0,-66,11,10,p);rod(c,0,-69,0,-84,p,4);rod(c,0,-39,0,-61,p,2);line(c,p[5],-15,-44,15,-44);grille(c,-10,2,20,8,p);markings(c,-4,73,p);
  if(damaged){torn(c,-16,-29,18,23,p);torn(c,13,14,12,20,p);gear(c,0,57,8,p);}
}
function sweptWing(c,damaged){const p=DARK;
  for(const side of[-1,1]){const points=[[side*10,-34],[side*38,-44],[side*63,-36],[side*91,-15],[side*97,23],[side*83,43],[side*70,38],[side*61,5],[side*35,-5],[side*11,12]];armor(c,side>0?points:points.reverse(),p);for(let k=0;k<4;k++){const x=side*(28+k*15),y=-25+k*10;plate(c,x-8,y-8,16,14,p,2);seam(c,x-5,y-6,x+5,y+4,p);}cylinder(c,side*77-7,-6,14,28,p);oval(c,p[0],side*77,26,9,7);oval(c,'#235d72',side*77,25,6,5);oval(c,'#5eafba',side*77-1,24,4,3);oval(c,'#d0ebe2',side*77-2,23,2,1);base(c,side*62,7,p,8);}
  armor(c,[[-11,-51],[11,-51],[20,-20],[17,33],[0,54],[-17,33],[-20,-20]],p);cylinder(c,-11,-39,22,58,p);cockpit(c,-8,-29,16,11,p);hatch(c,-11,-10,22,26,p,damaged);base(c,0,22,p,10);armor(c,[[-11,31],[11,31],[5,48],[0,54],[-6,47]],p);grille(c,-7,32,14,9,p);
  if(damaged){for(const x of[-49,49])torn(c,x-10,-21,20,15,p);gear(c,0,2,8,STEEL);}
}
function walker(c,damaged){const p=OLIVE;
  for(const s of[-1,1]){rod(c,s*20,17,s*35,61,STEEL,10);plate(c,s*35-15,45,30,31,p);cylinder(c,s*35-8,53,16,19,STEEL);oval(c,p[0],s*35,73,9,5);rod(c,s*27,-31,s*57,-5,STEEL,9);rod(c,s*57,-3,s*49,29,STEEL,9);dome(c,s*58,-6,15,14,p);armor(c,[[s*40,-45],[s*65,-40],[s*74,-21],[s*66,19],[s*43,28],[s*30,4]],p);plate(c,s*48-16,7,32,34,p);base(c,s*48,19,p,12);grille(c,s*53-9,-28,18,14,p);}
  armor(c,[[-23,-74],[23,-74],[37,-49],[34,3],[23,35],[-23,35],[-34,3],[-37,-49]],p);plate(c,-23,-63,46,43,p);cockpit(c,-16,-55,32,11,p);cylinder(c,-13,-31,26,51,p);plate(c,-27,-10,54,35,p);base(c,0,14,p,11);hatch(c,-17,-25,34,27,p,damaged);grille(c,-12,29,24,10,p);for(const x of[-10,10])cylinder(c,x-4,-76,8,13,GOLD);markings(c,-5,-66,p);
  if(damaged){for(const x of[-49,49])torn(c,x-10,-25,20,16,p);gear(c,0,-11,12,STEEL);torn(c,-22,-59,17,18,p);}
}
function finalMachine(c,damaged){const p=IVORY;
  // Round ivory head, articulated abdomen and two separated gun rails are
  // based on the published 1-8 screenshot, including the twin red eyes.
  for(const s of[-1,1]){rod(c,s*21,-9,s*30,28,STEEL,8);rod(c,s*30,26,s*29,73,STEEL,6);armor(c,[[s*19,21],[s*34,18],[s*43,45],[s*34,78],[s*25,82],[s*20,56]],p);grille(c,s*29-4,39,8,28,p);rod(c,s*29,69,s*29,83,p,5);rod(c,s*23,-49,s*59,-32,STEEL,10);dome(c,s*57,-30,15,13,p);armor(c,[[s*46,-36],[s*69,-32],[s*77,-11],[s*68,11],[s*49,24],[s*35,3]],p);base(c,s*50,17,p,12);grille(c,s*56-7,-18,14,16,p);dome(c,s*69,-6,10,9,p);}
  plate(c,-25,-81,50,19,p);grille(c,-16,-76,32,8,p);dome(c,0,-44,35,34,p);for(const x of[-18,18]){oval(c,p[2],x,-53,7,8);oval(c,p[4],x-1,-55,5,6);line(c,p[1],x,-60,x+3,-54);}dome(c,0,-29,20,18,p);poly(c,p[0],[[-21,-28],[-12,-31],[-6,-24],[-7,-16],[-20,-18]]);poly(c,p[0],[[21,-28],[12,-31],[6,-24],[7,-16],[20,-18]]);oval(c,'#640d08',-13,-24,5,5);oval(c,'#640d08',13,-24,5,5);oval(c,'#cb3920',-14,-25,3,3);oval(c,'#cb3920',12,-25,3,3);r(c,'#ffad63',-15,-26,2,1);r(c,'#ffad63',11,-26,2,1);
  armor(c,[[-15,-15],[15,-15],[23,12],[14,34],[-14,34],[-23,12]],p);for(let y=-10;y<28;y+=9){plate(c,-15,y,30,7,p,1);r(c,p[0],-2,y,4,7);}base(c,0,11,p,9);hatch(c,-10,-9,20,18,p,damaged);
  if(damaged){torn(c,-23,-62,21,22,p);torn(c,13,-44,16,18,p);gear(c,0,1,8,STEEL);for(const s of[-1,1])torn(c,s*56-7,-17,14,15,p);}
}
const DRAW=[floatplane,carrier,crawler,railEngine,battleship,sweptWing,walker,finalMachine];
function materialGrain(sprite,seed){const c=sprite.getContext('2d'),image=c.getImageData(0,0,sprite.width,sprite.height),data=image.data,src=new Uint8ClampedArray(data),w=sprite.width;
  // Broad painted metal has curved light falloff within each plate, stopped
  // by its seams. Recesses stay black; tiny warm glints are deliberately sparse.
  for(let y=0;y<sprite.height;y++)for(let x=0;x<w;){const at=(y*w+x)*4,luma=src[at]*.27+src[at+1]*.62+src[at+2]*.11;let end=x+1;if(src[at+3]&&luma>46&&luma<186){while(end<w){const q=(y*w+end)*4;if(!src[q+3]||Math.abs(src[q]-src[at])+Math.abs(src[q+1]-src[at+1])+Math.abs(src[q+2]-src[at+2])>8)break;end++;}if(end-x>=8)for(let xx=x;xx<end;xx++){const u=(xx-x)/(end-x-1),shade=.73+.32*Math.sin((u*.88+.12)*Math.PI)+(.5-u)*.13,q=(y*w+xx)*4;for(let k=0;k<3;k++)data[q+k]=Math.round(src[q+k]*shade);}}x=end;}
  for(let y=1;y<sprite.height-1;y++)for(let x=1;x<w-1;x++){const at=(y*w+x)*4;if(!data[at+3])continue;const hash=(Math.imul(x+seed,73)^Math.imul(y+seed*3,1597))>>>0;if(hash%29===0){const d=(hash&32)?5:-5;for(let k=0;k<3;k++)data[at+k]=Math.max(0,Math.min(255,data[at+k]+d));}}
  c.putImageData(image,0,0);return sprite;}
export function createBossArt(index=0,phase=0){const i=Math.max(0,Math.min(7,index|0)),profile=BOSS_ART_PROFILES[i],sprite=document.createElement('canvas');sprite.width=profile.width;sprite.height=profile.height;const c=sprite.getContext('2d');c.imageSmoothingEnabled=false;c.save();c.translate(profile.width/2,profile.height/2);DRAW[i](c,phase>0);c.restore();return materialGrain(sprite,53+i*19);}
function gun(c,m,state,p){const x=state.x??m.x,y=state.y??m.y,angle=Number.isFinite(state.angle)?state.angle:Math.PI/2;if(state.destroyed||state.hp===0){oval(c,p[0],x,y,7,6);r(c,p[3],x-5,y-3,3,2);r(c,'#7f3b1c',x+1,y+1,3,2);return;}const recoil=Math.max(0,Math.min(1,state.recoil||0))*4,length=m.barrel-recoil,co=Math.cos(angle),si=Math.sin(angle),xx=x+co*length,yy=y+si*length,px=-si,py=co;for(let n=-2;n<=2;n++){line(c,n===-2||n===2?p[0]:n===-1?p[6]:n===0?p[4]:p[2],x+px*n,y+py*n,xx+px*n,yy+py*n);}line(c,p[1],xx+px*3,yy+py*3,xx-px*3,yy-py*3);r(c,p[5],x-2,y-3,3,2);if(state.flash){const tx=Math.round(xx+co*2),ty=Math.round(yy+si*2);line(c,'#ffd77a',tx+px*2,ty+py*2,tx-px*2,ty-py*2);r(c,'#fff5d7',tx,ty,1,1);}}
function propeller(c,x,y,frame){const phase=frame%4;const blades=phase===0?[[-8,0,8,0]]:phase===1?[[-6,-2,6,2],[-3,2,3,-2]]:phase===2?[[-3,-3,3,3],[-6,1,6,-1]]:[[-7,2,7,-2]];for(const b of blades){line(c,'#18231d',x+b[0],y+b[1]+1,x+b[2],y+b[3]+1);line(c,'#9da58b',x+b[0],y+b[1],x+b[2],y+b[3]);}r(c,'#d1d3ac',x-1,y-1,3,2);}
export function drawBossMechanisms(c,index,{time=0,phase=0,turrets,transition=0,wreck=false}={}){const i=Math.max(0,Math.min(7,index|0)),profile=BOSS_ART_PROFILES[i],p=PALETTES[profile.palette],frame=Math.floor(time*30);if(!wreck){if(i===0){for(const x of[-62,-26,26,62])propeller(c,x,3,frame+(x<0?1:0));}if(i===2||i===3){const xx=i===2?65:29;for(const side of[-1,1])for(let y=-47;y<53;y+=13){const yy=y+frame%4;r(c,p[4],side*xx-1,yy,3,1);r(c,p[0],side*xx,yy+1,2,1);}}if(i===5){for(const x of[-77,77]){r(c,frame%3===0?'#e0f8e7':'#96c7c5',x-2,23,3,1);}}}
  // Real gun state is supplied by gameplay; default poses preserve old API.
  for(let k=0;k<profile.mounts.length;k++)gun(c,profile.mounts[k],turrets?.[k]||{},p);
  if(phase>0&&!wreck){const points=i===0?[[-36,-31],[36,-31]]:i===7?[[-14,-48],[18,-35]]:i===3?[[-14,-29],[10,-60]]:[[-14,-24],[19,13]];for(let k=0;k<points.length;k++){const [x,y]=points[k];if((frame+k)%5<2){r(c,'#9b3014',x-2,y,4,4);r(c,'#ed7430',x-1,y-2,3,4);r(c,'#f5cd74',x,y-2,1,3);}}}
  if(transition>0&&!wreck){const amount=Math.max(0,Math.min(1,transition)),offset=Math.round(Math.sin(amount*Math.PI)*4);for(const side of[-1,1]){r(c,p[0],side*17-offset,-6,3,19);r(c,p[6],side*17-offset,-7,2,10);}}
}
export function drawEnemyTurret(c,type,{angle=Math.PI/2,recoil=0,flash=0}={}){const mount={x:0,y:type==='boat'?6:3,barrel:7};gun(c,mount,{angle,recoil,flash},type==='boat'?STEEL:OLIVE);}
