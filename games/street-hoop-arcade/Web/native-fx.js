import { FX_DATA } from './assets/native-fx-data.js';

/** Source-derived indexed sprites. See assets/native-fx-sources.json. */
const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const cache=new Map();
function canvas(w,h){const c=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');c.width=w;c.height=h;return c;}
function surface(sprite){
 if(cache.has(sprite))return cache.get(sprite);
 const c=canvas(sprite.w,sprite.h),ctx=c.getContext('2d');
 for(let i=0;i<sprite.d.length;i++){const color=sprite.p[alphabet.indexOf(sprite.d[i])];if(!color)continue;ctx.fillStyle=color;ctx.fillRect(i%sprite.w,Math.floor(i/sprite.w),1,1);}
 cache.set(sprite,c);return c;
}
function draw(ctx,sprite,x,y,scale=1){ctx.drawImage(surface(sprite),Math.round(x),Math.round(y),Math.max(1,Math.round(sprite.w*scale)),Math.max(1,Math.round(sprite.h*scale)));}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

export function drawLargeScore(ctx,cue){
 if(!cue)return;
 const returning=cue.phase==='return',u=returning?clamp((cue.tick-74)/10,0,1):0;
 const scores=cue.display||cue.after;
 for(let side=0;side<2;side++){
  const main=side===cue.team,baseScale=main?1:.75;
  const scale=baseScale*(1-u)+.24*u;
  const start=side===0?(main?69:82):(main?182:180);
  const x=start+(side===0?136-start:168-start)*u,y=(main?19:28)*(1-u);
  const text=String(clamp(Math.floor(scores?.[side]||0),0,99)).padStart(2,'0');
  [...text].forEach((char,i)=>draw(ctx,FX_DATA.digits[char],x+i*33*scale,y,scale));
 }
 const dash=FX_DATA.extras.dash;
 draw(ctx,dash,143+(152-143)*u,45*(1-u),1-u*.55);
}

export function drawGaugeBurst(ctx,side){
 const sprite=FX_DATA.extras.gaugeBurst;
 ctx.save();if(side){ctx.translate(320,0);ctx.scale(-1,1);}draw(ctx,sprite,15,183);ctx.restore();
}

export function drawSuperBall(ctx,x,y,fire=false){
 const sprite=FX_DATA.extras[fire?'fireball':'echo'];draw(ctx,sprite,x-sprite.w/2,y-sprite.h/2);
}

function netSurface(kind='rest',phase='rest'){
 const key='net:'+kind+':'+phase;if(cache.has(key))return cache.get(key);
 const s=FX_DATA.extras.net,c=canvas(38,42),ctx=c.getContext('2d');
 for(let i=0;i<s.d.length;i++){
  const color=s.p[alphabet.indexOf(s.d[i])];if(!color)continue;
  const x=i%s.w,y=Math.floor(i/s.w),red=color.toLowerCase().startsWith('#ff')&&color.toLowerCase()!=='#ffffff';
  let px=x,py=y;
  if(kind==='dunk'&&phase==='folded'){
   if(red)py=y+Math.round((28-x)*.10);else if(y>=10)py=9-Math.round((y-10)*.5);
  }else if(kind==='dunk'&&phase==='recover'){
   if(red)py=y+Math.round((28-x)*.04);else if(y>=10)py=10+Math.round((y-10)*.65);
  }else if(kind==='shot'&&['stretch','swing'].includes(phase)){
   if(!red&&y>=10){py=10+Math.round((y-10)*1.18);px=x+(phase==='swing'?Math.round((y-10)/9):0);}
  }else if(kind==='miss'&&phase==='contact'){
   py=y+(x<22?1:0);
  }
  ctx.fillStyle=color;ctx.fillRect(px+3,py+9,1,1);
 }
 cache.set(key,c);return c;
}

/** Board remains rigid. Only the separate native rim/mesh changes pose. */
export function drawNativeNet(ctx,x,y,side,cue){
 const image=netSurface(cue?.kind||'rest',cue?.phase||'rest');
 ctx.save();ctx.translate(Math.round(x),Math.round(y));
 // This captured net's support points right; mirror it at the left basket.
 if(side===0)ctx.scale(-1,1);
 ctx.drawImage(image,-14,-16);ctx.restore();
}

/** Pure samples of earlier positions on the same authoritative shot parabola. */
export function superEchoes(ball){
 if(ball?.mode!=='shot'||!ball.super||ball.kind==='dunk'||!ball.from||!ball.to)return [];
 const samples=[];
 for(let i=4;i>=1;i--){
  const t=(ball.t||0)-i*.045;if(t<=0)continue;
  const u=clamp(t/(ball.duration||1),0,1);
  samples.push({...ball,t,x:ball.from.x+(ball.to.x-ball.from.x)*u,y:ball.from.y+(ball.to.y-ball.from.y)*u,
   z:ball.from.z+(ball.to.z-ball.from.z)*u+Math.sin(u*Math.PI)*125,fire:i<=2});
 }
 return samples;
}

export const NATIVE_FX_PROVENANCE='assets/native-fx-sources.json';
