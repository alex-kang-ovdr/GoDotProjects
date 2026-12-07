import {RASTER_FIGHTERS,sampleMotion,animationKey,animationTick} from './motion.js';
import {STAGE_ASSETS} from './stage-data.js';
import {FX_ASSETS} from './fx-data.js';
import {HUD_ASSETS} from './hud-data.js';
import {ROSTER} from './roster.js';
const FLOOR=203;
export const CHARS=ROSTER;
export const STAGES=Object.entries(STAGE_ASSETS).map(([id,s])=>({id,name:s.name,ko:s.ko}));
function loadImage(src){return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error(`Asset unavailable: ${src}`));i.src=new URL(src,import.meta.url).href;});}
export class ArcadeArt{
 constructor(){this.fighters={};this.stages={};this.fx={};this.portraits=new Map();this.flashes=new Map();this.blendMasks=new Map();this.loaded=false;this.error=null;
  this.ready=Promise.all([
    ...Object.entries(RASTER_FIGHTERS).map(async([id,data])=>{this.fighters[id]=await loadImage(data.image);}),
    ...Object.entries(STAGE_ASSETS).map(async([id,data])=>{this.stages[id]=await loadImage(data.image);}),
    ...[...new Set(Object.values(FX_ASSETS).map(data=>data.image))].map(async src=>{this.fx[src]=await loadImage(src);}),
    loadImage(HUD_ASSETS.image).then(i=>this.hud=i),
    loadImage('./assets/title.png').then(i=>this.title=i)
  ]).then(()=>{this.loaded=true;}).catch(e=>{this.error=e;throw e;});
 }
 drawStage(ctx,stageId='castle',tick=0,opts={}){const id=STAGE_ASSETS[stageId]?stageId:'castle',data=STAGE_ASSETS[id],img=this.stages[id];ctx.imageSmoothingEnabled=false;if(!img){ctx.fillStyle='#090d13';ctx.fillRect(0,0,320,224);return;}const total=data.frames.reduce((sum,f)=>sum+f.duration,0);let t=Math.max(0,Math.floor(tick))%total,frame=data.frames[0];for(const f of data.frames){frame=f;if(t<f.duration)break;t-=f.duration;}ctx.drawImage(img,frame.x,frame.y,frame.w,frame.h,0,0,320,224);}
 drawTitle(ctx){if(this.title)ctx.drawImage(this.title,0,0,320,224);}
 drawHudSprite(ctx,key,x,y,{facing=1,pivot=false}={}){const r=HUD_ASSETS.frames[key];if(!this.hud||!r)return;ctx.save();ctx.imageSmoothingEnabled=false;ctx.translate(Math.round(x),Math.round(y));ctx.scale(facing,1);ctx.drawImage(this.hud,r.x,r.y,r.w,r.h,pivot?-r.ax:0,pivot?-r.ay:0,r.w,r.h);ctx.restore();}
 drawHudAnimation(ctx,key,tick,x,y){const a=HUD_ASSETS.animations[key];if(!a)return;const total=a.frames.reduce((n,f)=>n+f.duration,0);let t=Math.max(0,Math.floor(tick));t=a.loop?t%total:Math.min(t,total-1);let f=a.frames[0];for(const item of a.frames){f=item;if(t<f.duration)break;t-=f.duration;}if(!f.blank)this.drawHudSprite(ctx,f.sprite,x+(f.dx||0),y+(f.dy||0),{pivot:true});}
 bitmapText(ctx,text,x,y,font='name',align='left'){const f=HUD_ASSETS.fonts[font];if(!f)return;const chars=[...String(text).toUpperCase()],width=chars.reduce((n,ch)=>n+(HUD_ASSETS.frames[f.glyphs[ch]]?.w||4)+f.spacing,0)-f.spacing;let dx=Math.round(x-(align==='center'?width/2:align==='right'?width:0));for(const ch of chars){const key=f.glyphs[ch],r=HUD_ASSETS.frames[key];if(r){this.drawHudSprite(ctx,key,dx,Math.round(y));dx+=r.w+f.spacing;}else dx+=4+f.spacing;}}
 drawEffect(ctx,e,players=[]){const a=FX_ASSETS[e.key],img=a&&this.fx[a.image];if(!a||!img)return;let t=Math.max(0,Math.floor(e.age||0));if(a.loop)t%=a.durationTicks;else if(t>=a.durationTicks)return;let f=a.frames[0];for(const item of a.frames){f=item;if(t<f.duration)break;t-=f.duration;}if(f.blank)return;const p=e.bind&&players[e.owner];const x=p?p.x:e.x,y=p?(a.anchor==='ground'?FLOOR:FLOOR-p.y)+(e.bindOffsetY||0):e.y;ctx.save();ctx.imageSmoothingEnabled=false;ctx.translate(Math.round(x),Math.round(y));ctx.scale((e.facing||1)*(f.flipX?-1:1),f.flipY?-1:1);if(f.blend==='A'||f.blend?.startsWith('AS'))ctx.globalCompositeOperation='lighter';ctx.drawImage(img,f.x,f.y,f.w,f.h,(f.dx||0)-f.ax,(f.dy||0)-f.ay,f.w,f.h);ctx.restore();}
 drawProjectile(ctx,q){
  if(q.type==='source'){this.drawAtlasMotion(ctx,q.id,q.animation,q.frame,q.x,q.y,{facing:q.facing||Math.sign(q.vx)||1,anchor:q.anchor});return;}
  const id=q.type==='wind'?'haohmaru':q.type==='card'?'genjuro':'nakoruru';
  const key=q.type==='hawk'?(q.companion?'hawkFly':'hawkAttack'):q.type;
  const sampled=sampleMotion(id,key,q.frame||0),img=this.fighters[id];if(!sampled||!img)return;
  const r=sampled.sprite,f=sampled.frame;
  ctx.save();ctx.imageSmoothingEnabled=false;ctx.translate(Math.round(q.x),Math.round(q.type==='wind'?FLOOR:q.y));ctx.scale(q.vx<0?-1:1,1);
  if(f.flipX||f.flipY)ctx.scale(f.flipX?-1:1,f.flipY?-1:1);
  const ref=sampleMotion(id,key,0).sprite;
  const ox=q.type==='wind'?0:Math.round(ref.w/2-ref.ax),oy=q.type==='wind'?0:Math.round(ref.h/2-ref.ay);
  const x=-r.ax-ox+(f.dx||0),y=-r.ay-oy+(f.dy||0);
  ctx.drawImage(img,r.x,r.y,r.w,r.h,x,y,r.w,r.h);ctx.restore();
 }
 drawAtlasMotion(ctx,id,key,tick,x,y,{facing=1,anchor='ground'}={}){
  const sampled=sampleMotion(id,key,tick),img=this.fighters[id];if(!sampled||!img||sampled.frame.blank)return;
  const {frame:f,sprite:r,asset}=sampled,ref=sampleMotion(id,key,0).sprite,scale=asset.scale||1;
  const ox=anchor==='center'?Math.round(ref.w/2-ref.ax):0,oy=anchor==='center'?Math.round(ref.h/2-ref.ay):0;
  ctx.save();ctx.imageSmoothingEnabled=false;ctx.translate(Math.round(x),Math.round(y));ctx.scale(facing*scale,scale);
  ctx.translate((f.dx||0)-ox,(f.dy||0)-oy);ctx.scale(f.flipX?-1:1,f.flipY?-1:1);
  this.sourceBlend(ctx,img,r,f,id+':'+f.sprite);
  ctx.drawImage(img,r.x,r.y,r.w,r.h,-r.ax,-r.ay,r.w,r.h);ctx.restore();
 }
 sourceBlend(ctx,img,r,f,key){
  if(!f.blend?.startsWith('A'))return;
  // AIR A1 is AS256D128: full source added to a half-darkened destination.
  // Darken only the sprite's nontransparent pixels, then perform pixel addition.
  const match=f.blend.match(/^AS(\d+)D(\d+)$/),source=match?Math.min(256,+match[1])/256:1,dest=match?Math.min(256,+match[2])/256:f.blend==='A1'?.5:1;
  if(dest<1){let mask=this.blendMasks.get(key);if(!mask){mask=document.createElement('canvas');mask.width=r.w;mask.height=r.h;const m=mask.getContext('2d');m.drawImage(img,r.x,r.y,r.w,r.h,0,0,r.w,r.h);m.globalCompositeOperation='source-in';m.fillStyle='#000';m.fillRect(0,0,r.w,r.h);this.blendMasks.set(key,mask);}ctx.save();ctx.globalAlpha*=1-dest;ctx.drawImage(mask,-r.ax,-r.ay);ctx.restore();}
  ctx.globalAlpha*=source;ctx.globalCompositeOperation='lighter';
 }
 drawFighterEffect(ctx,e,players){const p=e.bind&&players[e.owner],face=e.facing||1;this.drawAtlasMotion(ctx,e.id,e.key,e.age,p?p.x+(e.bindOffsetX||0)*face:e.x,p?FLOOR-p.y+(e.bindOffsetY||0):e.y,{facing:face});}
 drawFighter(ctx,p,tick=0){const img=this.fighters[p.id];if(!img)return;const sampled=sampleMotion(p.id,animationKey(p),animationTick(p));if(!sampled)return;const {frame:f,sprite:r}=sampled;const scale=sampled.asset.scale||1;const face=p.facing<0?-1:1;
  ctx.save();ctx.imageSmoothingEnabled=false;
  if(!p.afterimage){ctx.fillStyle='#0008';ctx.beginPath();ctx.ellipse(Math.round(p.x),FLOOR+1,Math.max(8,24-p.y*.12),3,0,0,Math.PI*2);ctx.fill();}
  ctx.translate(Math.round(p.x),Math.round(FLOOR-(p.y||0)));ctx.scale(face*scale,scale);ctx.translate(Math.round(f.dx||0),Math.round(f.dy||0));ctx.scale(f.flipX?-1:1,f.flipY?-1:1);
  this.sourceBlend(ctx,img,r,f,p.id+':'+f.sprite);
  ctx.drawImage(img,r.x,r.y,r.w,r.h,-r.ax,-r.ay,r.w,r.h);
  if(p.flash>0&&Math.floor(tick/2)%2===0){const key=`${p.id}:${f.sprite}`;let mask=this.flashes.get(key);if(!mask){mask=document.createElement('canvas');mask.width=r.w;mask.height=r.h;const m=mask.getContext('2d');m.drawImage(img,r.x,r.y,r.w,r.h,0,0,r.w,r.h);m.globalCompositeOperation='source-in';m.fillStyle='#ffffcf';m.fillRect(0,0,r.w,r.h);this.flashes.set(key,mask);}ctx.globalAlpha=.68;ctx.drawImage(mask,-r.ax,-r.ay);}
  ctx.restore();
 }
 drawPortrait(ctx,id,x,y,size,facing=1){const atlas=this.fighters[id];if(!atlas)return;let portrait=this.portraits.get(id);if(!portrait){portrait=document.createElement('canvas');portrait.width=96;portrait.height=96;const c=portrait.getContext('2d');c.imageSmoothingEnabled=false;c.fillStyle='#1c1821';c.fillRect(0,0,96,96);const data=RASTER_FIGHTERS[id],r=data.frames[data.portrait?.sprite];if(r){const scale=Math.max(96/r.w,96/r.h);c.drawImage(atlas,r.x,r.y,r.w,r.h,Math.round((96-r.w*scale)/2),0,Math.round(r.w*scale),Math.round(r.h*scale));}else{const s=sampleMotion(id,'idle',0);if(s){const r=s.sprite,scale=1.45,baseline=140;c.drawImage(atlas,r.x,r.y,r.w,r.h,48-r.ax*scale,baseline-r.ay*scale,r.w*scale,r.h*scale);}}this.portraits.set(id,portrait);}ctx.save();ctx.imageSmoothingEnabled=false;if(facing<0){ctx.translate(x+size,y);ctx.scale(-1,1);ctx.drawImage(portrait,0,0,size,size);}else ctx.drawImage(portrait,x,y,size,size);ctx.restore();}
}
