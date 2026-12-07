/**
 * Discrete, pre-baked 2D pose cels for the native 256×224 renderer.
 * Source-colored helmet/body pixels come from pixel94.js. Missing poses are
 * reconstructed pixel art, not recovered original ROM animation frames.
 * Cels are composed once; gameplay never rotates/interpolates sprite limbs.
 */
import {Raster,SPRITES,rgb} from './pixel94.js';
const C={ink:'#100898',cap:'#1800b8',capLight:'#4848f8',capDark:'#000078',skin:'#f0c078',skinMid:'#e0a060',skinDark:'#a04828',white:'#f8f8f8',cloth:'#b0c0d8',clothLight:'#c8d8e8',clothMid:'#90a0c0',clothDark:'#587088',glove:'#b86840',gloveLight:'#d08850',gloveDark:'#583018',bat:'#a04828',batLight:'#d08850',batDark:'#783010'};
function crop(s,x,y,w,h){const r=new Raster(w,h);for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(x+i>=0&&x+i<s.w&&y+j>=0&&y+j<s.h)r.pixels[j*w+i]=s.pixels[(y+j)*s.w+x+i];return r}
function clean(s,fn){const r=crop(s,0,0,s.w,s.h);for(let y=0;y<r.h;y++)for(let x=0;x<r.w;x++)if(fn(x,y,r.pixels[y*r.w+x]))r.pixels[y*r.w+x]=0;return r}
function asset(r,ax,ay){r.anchorX=ax;r.anchorY=ay;return r}
function hand(r,x,y,size=3){r.ellipse(x,y,size,size,C.skinDark);r.ellipse(x,y-1,Math.max(1,size-1),Math.max(1,size-1),C.skinMid);r.dot(x-1,y-2,C.skin)}
function shoe(r,x,y,side=1){r.ellipse(x,y,4,2,'#280070');r.ellipse(x+side,y-1,3,1,'#7000f8');r.dot(x+side,y-2,'#d8d8f8')}
function glove(r,x,y,size=4){r.ellipse(x,y,size,size-1,C.gloveDark);r.ellipse(x,y-1,size-1,size-2,C.glove);r.line(x-size+2,y-2,x+size-2,y-2,C.gloveLight);r.dot(x,y,C.gloveDark)}
function bat(r,grip,tip,width=5){const [x,y]=grip,[tx,ty]=tip,dx=tx-x,dy=ty-y,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len,points=[[x-nx,y-ny],[x+nx,y+ny],[tx+nx*width/2,ty+ny*width/2],[tx-nx*width/2,ty-ny*width/2]];r.polygon(points,C.batDark);r.line(x,y,tx,ty,C.bat,2);r.line(x+nx,y+ny,tx+nx,ty+ny,C.batLight,1);r.ellipse(tx,ty,width/2,width/2,C.bat);r.dot(tx-nx,ty-ny,C.batLight)}

// Large left-handed batter is canonical; the complete cel is mirrored for R.
const batter=clean(SPRITES.batter,(x,y,c)=>y>=71&&x>=45&&((c&255)>180)&&(((c>>>8)&255)>160));
const bHead=crop(batter,0,0,56,45),bBody=crop(batter,6,43,46,34),bRearFoot=crop(batter,8,74,18,12),bFrontFoot=crop(batter,25,74,28,16);
const batterSpec={
 ready:{head:[0,0,1],body:[0,0,1],feet:[0,0,0,0],grip:[18,57],tip:[18,-14]},
 load:{head:[2,-1,1],body:[2,-1,.98],feet:[3,-1,-2,0],grip:[21,54],tip:[37,-12]},
 accelerate:{head:[-2,1,.98],body:[-3,1,.94],feet:[-5,0,2,0],grip:[12,58],tip:[-33,19]},
 contact:{head:[-4,1,.95],body:[-6,1,.86],feet:[-8,1,3,-1],grip:[7,63],tip:[-53,63]},
 follow:{head:[-3,-1,.91],body:[-7,-1,.86],feet:[-7,0,4,-1],grip:[7,44],tip:[55,25],behind:true},
 recover:{head:[-1,0,.97],body:[-2,0,.96],feet:[-2,0,2,0],grip:[16,53],tip:[26,-3]},
 extend:{head:[-3,2,.98],body:[-3,2,.96],feet:[-5,0,1,0],grip:[7,59],tip:[-35,52],second:[-22,55]},
 buntContact:{head:[-4,3,.96],body:[-4,3,.94],feet:[-5,0,1,0],grip:[6,63],tip:[-40,63],second:[-22,63]},
 hold:{head:[-3,2,.98],body:[-3,2,.96],feet:[-5,0,1,0],grip:[7,59],tip:[-35,52],second:[-22,55]}
};
function makeBatter(spec){const r=new Raster(144,128),ox=46,oy=32;const pos=a=>[ox+a[0],oy+a[1]];if(spec.behind)bat(r,pos(spec.grip),pos(spec.tip));
 const h=spec.head,b=spec.body,f=spec.feet;r.blit(bRearFoot,ox+8+f[0],oy+74+f[1]);r.blit(bFrontFoot,ox+25+f[2],oy+74+f[3]);r.blit(bBody,ox+6+b[0],oy+43+b[1],{scaleX:b[2]});r.blit(bHead,ox+h[0],oy+h[1],{scaleX:h[2]});
 if(!spec.behind)bat(r,pos(spec.grip),pos(spec.tip));hand(r,ox+spec.grip[0],oy+spec.grip[1]+1,4);if(spec.second)hand(r,ox+spec.second[0],oy+spec.second[1],3);return asset(r,83,120)}
const batters=Object.fromEntries(Object.entries(batterSpec).map(([name,spec])=>[name,makeBatter(spec)]));
// Integer aim variants are complete cached cels, not interpolated body joints.
// The contact barrel passes through the same native point as the live ball.
const aimCels=new Map();
function aimedBatter(pose,x,y){
 if(!['accelerate','contact','extend','buntContact','hold'].includes(pose))return batters[pose];
 x=Math.max(-22,Math.min(22,Math.round(x)));y=Math.max(-26,Math.min(26,Math.round(y)));
 const key=pose+':'+x+':'+y;if(aimCels.has(key))return aimCels.get(key);
 const src=batterSpec[pose],spec={...src,grip:[...src.grip],tip:[...src.tip],second:src.second?[...src.second]:undefined};
 if(pose==='contact'||pose==='buntContact'){
  spec.grip=[src.grip[0]+Math.round(x*.2),63+Math.round(y*.25)];
  const contact=[-31+x,63+y],ratio=pose==='buntContact'?1.25:1.55;
  spec.tip=[Math.round(spec.grip[0]+(contact[0]-spec.grip[0])*ratio),Math.round(spec.grip[1]+(contact[1]-spec.grip[1])*ratio)];
  if(spec.second)spec.second=[Math.round(spec.grip[0]+(contact[0]-spec.grip[0])*.72),Math.round(spec.grip[1]+(contact[1]-spec.grip[1])*.72)];
 }else{spec.grip[1]+=Math.round(y*.25);spec.tip[0]+=x;spec.tip[1]+=y;if(spec.second){spec.second[0]+=Math.round(x*.5);spec.second[1]+=Math.round(y*.5);}}
 const cel=makeBatter(spec);if(aimCels.size>=96)aimCels.delete(aimCels.keys().next().value);aimCels.set(key,cel);return cel;
}

// Pitcher: head/body source pixels are painted into complete discrete poses.
const pitcher=clean(SPRITES.pitcher,(x,y,c)=>y>=30&&(x<8||x>29));
const pHead=crop(pitcher,6,0,26,23),pBody=crop(pitcher,2,20,28,11);
const pitcherSpec={
 set:{head:[0,0],body:[0,0],feet:[[7,34],[22,34]],glove:[17,27],arm:[18,26]},
 lift:{head:[0,-3],body:[1,-3],feet:[[10,28],[23,34]],glove:[18,22],arm:[18,22],knee:[10,27]},
 coil:{head:[-2,-3],body:[-2,-2],feet:[[9,27],[23,34]],glove:[12,22],arm:[26,14],ball:true,knee:[8,27]},
 stride:{head:[1,-2],body:[2,0],feet:[[1,35],[27,34]],glove:[11,25],arm:[27,9],ball:true},
 release:{head:[3,0],body:[3,1],feet:[[2,35],[27,35]],glove:[13,28],arm:[29,19],ball:false},
 follow:{head:[4,3],body:[4,3],feet:[[8,35],[27,34]],glove:[18,31],arm:[28,29]},
 recover:{head:[1,1],body:[1,1],feet:[[8,34],[23,34]],glove:[18,28],arm:[23,28]}
};
function makePitcher(spec){const r=new Raster(56,54),ox=12,oy=10;if(spec===pitcherSpec.set){r.blit(pitcher,ox,oy);return asset(r,29,45)}for(const [x,y]of spec.feet){r.ellipse(ox+x,oy+y-3,3,2,C.clothMid);r.dot(ox+x-1,oy+y-4,C.clothLight);shoe(r,ox+x,oy+y,1);}if(spec.knee){const[x,y]=spec.knee;r.ellipse(ox+x,oy+y,4,4,C.clothDark);r.ellipse(ox+x,oy+y-1,3,3,C.clothLight)}
 r.blit(pBody,ox+2+spec.body[0],oy+20+spec.body[1]);r.blit(pHead,ox+6+spec.head[0],oy+spec.head[1]);
 const ax=ox+spec.arm[0],ay=oy+spec.arm[1];r.ellipse(ax-1,ay+2,2,3,C.clothMid);hand(r,ax,ay,2);if(spec.ball){r.ellipse(ax,ay-3,1,1,C.white);r.dot(ax+1,ay-2,'#d08850')}glove(r,ox+spec.glove[0],oy+spec.glove[1],4);return asset(r,29,45)}
const pitchers=Object.fromEntries(Object.entries(pitcherSpec).map(([name,spec])=>[name,makePitcher(spec)]));

// Small upper-center batter preserves source viewing direction.
const small=clean(SPRITES.batterSmall,(x,y,c)=>y<7||((y===29||y===30)&&(x<8||x>17)));
const smallSpec={ready:[0,0,[17,25],[18,0]],load:[1,-1,[18,23],[24,0]],accelerate:[-1,1,[13,27],[-5,11]],contact:[-2,1,[10,27],[-12,27]],follow:[-2,0,[11,20],[29,14]],recover:[0,0,[17,24],[20,3]],extend:[-2,1,[8,26],[-10,24]],buntContact:[-3,2,[7,26],[-11,23]],hold:[-2,1,[8,26],[-10,24]]};
const smallBatters={};for(const [name,[dx,dy,g,t]]of Object.entries(smallSpec)){const r=new Raster(58,48),ox=19,oy=4;if(name==='follow')bat(r,[ox+g[0],oy+g[1]],[ox+t[0],oy+t[1]],2);r.blit(small,ox+dx,oy+dy);if(name!=='follow')bat(r,[ox+g[0],oy+g[1]],[ox+t[0],oy+t[1]],2);hand(r,ox+g[0],oy+g[1],2);smallBatters[name]=asset(r,31,43)}

// Catcher body cels; the glove uses the live aim before release and locks after.
const catchSource=clean(SPRITES.catcher,(x,y,c)=>y>28||(y>23&&(x<6||x>28)));
const catcherBase=clean(catchSource,(x,y,c)=>y>=16&&x>=4&&x<=23&&((c&255)>70)&&((c&255)>((c>>>8)&255)*1.2));
const catchers={};for(const [name,dy]of [['ready',0],['receive',1],['recover',0],['return',-3]]){const r=new Raster(43,40);r.blit(catcherBase,4,4+dy);catchers[name]=asset(r,21,35)}
const catcherMitt=new Raster(17,13);glove(catcherMitt,8,6,7);catcherMitt.ellipse(7,6,4,3,'#301808');catcherMitt.line(3,2,6,1,'#e0a060');

// Tiny field cels. Each gait/throw pose is a complete cached bitmap.
const front=SPRITES.fielderFront,back=SPRITES.fielderBack;
function makeFielder(source,pose,step=0){
 if(pose==='dive'){
  const r=new Raster(58,38),head=crop(source,0,0,source.w,15),body=crop(source,2,14,source.w-3,7);
  r.blit(body,16,23,{scaleX:1.2});r.ellipse(12,28,6,2,C.clothDark);r.ellipse(13,27,5,1,C.clothLight);r.ellipse(20,30,4,1,C.clothDark);
  r.blit(head,24,10);r.line(35,24,44,23,C.clothLight,3);hand(r,43,23,1);glove(r,47,23,4);return asset(r,35,30);
 }
 const r=new Raster(30,34),bob=pose==='run'?[0,-1,0,-1][step]:pose==='catch'||pose==='recover'?2:0,head=crop(source,0,0,source.w,15),body=crop(source,0,14,source.w,8),ox=5,oy=7;
 r.blit(body,ox,oy+14+bob);r.blit(head,ox,oy+bob);
 if(pose==='run'){r.rect(ox+2,oy+18,16,7,0);const feet=[[-3,3],[0,0],[3,-3],[0,0]][step];for(let n=0;n<2;n++){const x=ox+7+n*5+feet[n];r.ellipse(x,oy+20+(n===step%2?-1:1),3,1,C.clothDark);r.dot(x,oy+19+(n===step%2?-1:1),C.clothLight)}hand(r,ox+3+(step%2?2:0),oy+15+bob,1);hand(r,ox+16-(step%2?2:0),oy+16+bob,1);}
 else if(pose==='catch'){glove(r,ox+16,oy+20,3);r.ellipse(ox+8,oy+20,3,1,C.clothLight)}
 else if(pose==='gather'){glove(r,ox+12,oy+16,3);hand(r,ox+15,oy+15,1)}
 else if(pose==='throw'){hand(r,ox+16,oy+3,2);r.ellipse(ox+15,oy+6,1,3,C.clothLight);r.dot(ox+16,oy+1,C.white);glove(r,ox+1,oy+15,3)}
 else if(pose==='release'){hand(r,ox+19,oy+12,1);r.line(ox+13,oy+14,ox+18,oy+12,C.clothLight,2);glove(r,ox+3,oy+16,3)}
 else if(pose==='receive'){glove(r,ox+15,oy+8,3);r.line(ox+11,oy+17,ox+15,oy+11,C.clothLight,2)}
 else if(pose==='jump'){r.rect(ox+2,oy+18,16,7,0);r.ellipse(ox+6,oy+20,3,2,C.clothLight);r.ellipse(ox+14,oy+19,3,2,C.clothMid);hand(r,ox+17,oy+7,2);glove(r,ox+16,oy+1,4);r.line(ox+16,oy+8,ox+16,oy+3,C.clothLight,2)}
 else if(pose==='recover'){r.ellipse(ox+6,oy+23,4,1,C.clothDark);r.ellipse(ox+15,oy+23,4,1,C.clothDark);hand(r,ox+17,oy+22,2);glove(r,ox+3,oy+21,3)}
 return asset(r,14,29)}
const fielders={};for(const side of ['front','back']){fielders[side]={};for(const pose of ['ready','catch','gather','throw','release','receive','jump','dive','recover'])fielders[side][pose]=makeFielder(side==='front'?front:back,pose);fielders[side].run=Array.from({length:4},(_,i)=>makeFielder(side==='front'?front:back,'run',i));}
export const MOTION_SPRITES={batter:batters,pitcher:pitchers,batterSmall:smallBatters,catcher:catchers,catcherMitt,fielder:fielders};
export const MOTION_CEL_COUNTS=Object.freeze({pitcher:7,batter:9,batterSmall:9,catcher:4,fielder:26});
export function spriteForActor(actor,pose='ready',frame=0,{back=false,bunt=false,aimX=0,aimY=0}={}){
 if(actor==='fielder'){const set=fielders[back?'back':'front'];if(pose==='run')return set.run[Math.floor(Math.max(0,frame)/4)%4];return set[pose]||set.ready;}
 const set=MOTION_SPRITES[actor];if(!set)return null;if(bunt&&pose==='contact')pose='buntContact';if(actor==='batter'&&set[pose])return aimedBatter(pose,aimX,aimY)||set[pose];return set[pose]||set[actor==='pitcher'?'set':'ready'];
}
