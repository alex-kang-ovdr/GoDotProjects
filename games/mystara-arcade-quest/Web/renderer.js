import { CLASS_MAP } from './data.js';
import { getMove, MOTION_PROFILES } from './motion.js';

// Original CPS2 framebuffer. The cabinet displayed these non-square pixels at 4:3.
// World/simulation coordinates deliberately remain independent of display resolution.
export const NATIVE_WIDTH = 384, NATIVE_HEIGHT = 224;
const W=NATIVE_WIDTH,H=NATIVE_HEIGHT,X=.4;
const round=Math.round,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const ground=y=>round(130+(y-422)*64/218);
const makeCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const box=(c,x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(round(x),round(y),round(w),round(h));};

// A bitmap HUD font: integer pixels, no browser font rasterization or antialiasing.
// Dynamic labels are reconstructed; the original plaques and item pixels are in ui.png.
const FONT={
 'A':['01110','10001','10001','11111','10001','10001','10001'],
 'B':['11110','10001','10001','11110','10001','10001','11110'],
 'C':['01111','10000','10000','10000','10000','10000','01111'],
 'D':['11110','10001','10001','10001','10001','10001','11110'],
 'E':['11111','10000','10000','11110','10000','10000','11111'],
 'F':['11111','10000','10000','11110','10000','10000','10000'],
 'G':['01111','10000','10000','10111','10001','10001','01111'],
 'H':['10001','10001','10001','11111','10001','10001','10001'],
 'I':['111','010','010','010','010','010','111'],
 'J':['00111','00010','00010','00010','10010','10010','01100'],
 'K':['10001','10010','10100','11000','10100','10010','10001'],
 'L':['10000','10000','10000','10000','10000','10000','11111'],
 'M':['10001','11011','10101','10101','10001','10001','10001'],
 'N':['10001','11001','11001','10101','10011','10011','10001'],
 'O':['01110','10001','10001','10001','10001','10001','01110'],
 'P':['11110','10001','10001','11110','10000','10000','10000'],
 'Q':['01110','10001','10001','10001','10101','10010','01101'],
 'R':['11110','10001','10001','11110','10100','10010','10001'],
 'S':['01111','10000','10000','01110','00001','00001','11110'],
 'T':['11111','00100','00100','00100','00100','00100','00100'],
 'U':['10001','10001','10001','10001','10001','10001','01110'],
 'V':['10001','10001','10001','10001','10001','01010','00100'],
 'W':['10001','10001','10001','10101','10101','10101','01010'],
 'X':['10001','10001','01010','00100','01010','10001','10001'],
 'Y':['10001','10001','01010','00100','00100','00100','00100'],
 'Z':['11111','00001','00010','00100','01000','10000','11111'],
 '0':['01110','10001','10011','10101','11001','10001','01110'],
 '1':['010','110','010','010','010','010','111'],
 '2':['01110','10001','00001','00010','00100','01000','11111'],
 '3':['11110','00001','00001','01110','00001','00001','11110'],
 '4':['00010','00110','01010','10010','11111','00010','00010'],
 '5':['11111','10000','10000','11110','00001','00001','11110'],
 '6':['01110','10000','10000','11110','10001','10001','01110'],
 '7':['11111','00001','00010','00100','01000','01000','01000'],
 '8':['01110','10001','10001','01110','10001','10001','01110'],
 '9':['01110','10001','10001','01111','00001','00001','01110'],
 ':':['0','1','0','0','1','0','0'],'.':['0','0','0','0','0','1','1'],
 '/':['00001','00001','00010','00100','01000','10000','10000'],
 '-':['000','000','000','111','000','000','000'],
 '+':['00000','00100','00100','11111','00100','00100','00000'],
 '>':['1000','0100','0010','0001','0010','0100','1000'],
 '?':['01110','10001','00010','00100','00100','00000','00100'],
 '!':['1','1','1','1','1','0','1'],
 ' ':['000','000','000','000','000','000','000']
};
function label(c,value,x,y,color='#ffffff',align='left',shadow=true){
 const chars=String(value).toUpperCase().split(''),width=chars.reduce((n,ch)=>n+(FONT[ch]||FONT['?'])[0].length+1,0)-1;
 x=round(x-(align==='right'?width:align==='center'?width/2:0));y=round(y);
 const paint=(dx,dy,col)=>{let cursor=x;c.fillStyle=col;for(const ch of chars){const bits=FONT[ch]||FONT['?'];for(let r=0;r<7;r++)for(let k=0;k<bits[r].length;k++)if(bits[r][k]==='1')c.fillRect(cursor+k+dx,y+r+dy,1,1);cursor+=bits[0].length+1;}};
 if(shadow)paint(1,1,'#000000');paint(0,0,color);
}
function pixelLine(c,x0,y0,x1,y1,color,width=1){
 x0=round(x0);y0=round(y0);x1=round(x1);y1=round(y1);
 const dx=Math.abs(x1-x0),sx=x0<x1?1:-1,dy=-Math.abs(y1-y0),sy=y0<y1?1:-1;let err=dx+dy;
 for(let i=0;i<1000;i++){box(c,x0,y0,width,width,color);if(x0===x1&&y0===y1)break;const e2=2*err;if(e2>=dy){err+=dy;x0+=sx;}if(e2<=dx){err+=dx;y0+=sy;}}
}
function oval(c,x,y,rx,ry,color,outline=false){
 for(let row=-round(ry);row<=round(ry);row++){const d=round(rx*Math.sqrt(Math.max(0,1-row*row/(ry*ry||1))));if(outline){box(c,x-d,y+row,1,1,color);box(c,x+d,y+row,1,1,color);}else box(c,x-d,y+row,d*2+1,1,color);}
}
function imageAt(url){return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error(`이미지 로드 실패: ${url}`));i.src=url;});}
async function atlas(name){const response=await fetch(new URL(`./assets/${name}.json`,import.meta.url));if(!response.ok)throw new Error(`그래픽 자료 로드 실패: ${name}`);const data=await response.json();const path=data.image.includes('/')?data.image:`./assets/${data.image}`;return{data,image:await imageAt(new URL(path,import.meta.url).href)};}
const hold=f=>Math.max(1,f.holdTicks||Math.round((f.duration||.12)*60));
function weightedIndex(frames,start,end,progress){
 start=clamp(start,0,frames.length-1);end=clamp(end,start+1,frames.length);
 const duration=frames.slice(start,end).reduce((n,f)=>n+hold(f),0);
 let remaining=clamp(progress,0,.999999)*duration;
 for(let i=start;i<end;i++){remaining-=hold(frames[i]);if(remaining<0)return i;}
 return end-1;
}
// Action phase is the simulation's clock. A hit cannot show a preparation pose,
// and a paused/hit-stopped action cannot advance just because it was redrawn.
// The phase lengths and source-group assignments are calibrated, not ROM tables.
export function samplePlayerPose(spec,p){
 let clip=p.dead?'dead':p.action?getMove(p.classId,p.action).clip:p.state||'idle';
 if(!p.action&&spec.animations[p.state])clip=p.dead?'dead':p.state;
 if(p.action==='backstep'&&p.classId==='mage')clip='teleport';
 if(p.action==='useItem')clip=p.classId==='elf'&&p.actionExtra?.item==='arrow'?(p.z>0?'jumpBow':'bow'):'cast';
 if(p.action==='cast'&&p.classId==='mage'&&['iceStorm','cloudkill'].includes(p.actionExtra?.spell))clip='castBook';
 if(!p.action&&p.state==='jump'&&p.classId==='thief'&&p.airJumps===2)clip='doubleJump';
 if(p.action==='land')clip='jump';
 if(!spec.animations[clip]?.length)clip=spec.animations[p.state]?.length?p.state:'idle';
 const frames=spec.animations[clip],meta=spec.animationMeta?.[clip]||{},tick=p.action?p.actionTick||0:(p.anim||0)*60;
 if(!frames?.length)return {frame:null,index:0,clip,frameCount:0,phase:'idle',tick};
 let index=0,phase=p.action?p.actionPhase||'startup':'loop';
 if(p.dead){phase='dead';index=weightedIndex(frames,0,frames.length,(p.deathTime||0)*3);}
 else if(p.action==='land'){phase='recovery';index=frames.length-1;}
 else if(p.action){
  const move=getMove(p.classId,p.action),total=p.actionDurationTicks||move.totalTicks;
  if(!move.activeTicks){index=weightedIndex(frames,0,frames.length,tick/total);phase='recovery';}
  else{
   const impact=clamp(meta.impactFrame??Math.floor(frames.length*.5),0,frames.length-1);
   const recovery=clamp(meta.recoveryFrame??Math.ceil(frames.length*.8),impact+1,frames.length);
   if(tick<move.startupTicks){phase='startup';index=weightedIndex(frames,0,Math.max(1,impact),tick/Math.max(1,move.startupTicks));}
   else if(tick<move.startupTicks+move.activeTicks){phase='active';index=weightedIndex(frames,impact,recovery,(tick-move.startupTicks)/move.activeTicks);}
   else{phase='recovery';index=weightedIndex(frames,Math.min(recovery,frames.length-1),frames.length,(tick-move.startupTicks-move.activeTicks)/Math.max(1,move.recoveryTicks));}
  }
 }else if(p.state==='jump'){
  const speed=(MOTION_PROFILES[p.classId]?.jumpSpeed||535)*1.2;
  index=weightedIndex(frames,0,frames.length,(speed-(p.vz||0))/(speed*2));phase=p.vz>0?'rising':'falling';
 }else if(meta.loop===false){index=weightedIndex(frames,0,frames.length,tick/frames.reduce((n,f)=>n+hold(f),0));}
 else{const total=frames.reduce((n,f)=>n+hold(f),0);index=weightedIndex(frames,0,frames.length,(tick%total)/total);}
 return {frame:frames[index],index,clip,frameCount:frames.length,phase,tick};
}
function enemyFrame(spec,e){
 let clip=e.dead?'dead':e.state||'idle';if(clip==='windup')clip='attack';if(clip==='launched')clip='hurt';if(['knockdown','getup'].includes(clip))clip='dead';
 const frames=spec.animations[clip]||spec.animations.idle;if(!frames?.length)return null;
 let progress;
 if(e.state==='windup')return frames[weightedIndex(frames,0,Math.max(1,Math.floor(frames.length/2)),1-(e.telegraph||0)/(e.telegraphMax||1))];
 if(e.state==='attack'){
  const tick=e.actionTick??(e.attackTime||0)*60,start=e.startupTicks||6,total=e.actionDurationTicks||24;
  const impact=Math.max(1,Math.floor(frames.length/2));
  return frames[tick<start?weightedIndex(frames,0,impact,tick/start):weightedIndex(frames,impact,frames.length,(tick-start)/Math.max(1,total-start))];
 }
 if(e.dead)progress=(e.deathTime||0)*3;
 else if(e.state==='knockdown')progress=(e.anim||0)/.22;
 else if(e.state==='getup')progress=clamp((e.hurtTimer||0)/.3,0,1);
 else{const total=frames.reduce((n,f)=>n+hold(f),0);progress=((e.anim||0)*60%total)/total;}
 return frames[weightedIndex(frames,0,frames.length,progress)];
}

export function sampleFxFrame(clip,e){
 const frames=clip?.frames;if(!frames?.length)return {frame:null,index:0,frameCount:0,tick:0};
 const total=frames.reduce((n,f)=>n+hold(f),0),tick=Math.max(0,e.frameTick??(e.age??Math.max(0,(e.maxLife||0)-(e.life||0)))*60);
 // Native pictures stay discrete. One-shot holds are weighted across the event's
 // lifetime; looping effects use their own age, never a shared wall clock.
 const progress=clip.loop?(tick%total)/total:(e.maxLife>0?tick/(e.maxLife*60):tick/total);
 const index=weightedIndex(frames,0,frames.length,progress);
 return {frame:frames[index],index,frameCount:frames.length,tick};
}

export class Renderer {
 constructor(canvas){
  this.canvas=canvas;canvas.width=W;canvas.height=H;this.ctx=canvas.getContext('2d',{alpha:false});this.ctx.imageSmoothingEnabled=false;
  this.time=0;this.loaded=false;this.cachedPortraits=new Map();this.cachedFxMasks=new Map();
  this.ready=Promise.all([atlas('players'),atlas('world'),atlas('ui'),atlas('objects'),atlas('items'),atlas('fx'),atlas('equipment'),imageAt(new URL('./assets/title.png',import.meta.url).href)]).then(([players,world,ui,objects,items,fx,equipment,title])=>{
   Object.assign(this,{players,world,ui,objects,items,fx,equipment,title,loaded:true});
  });
 }
 blit(c,a,f,x,y,flip=false){
  if(!f)return;x=round(x);y=round(y);
  if(flip){c.save();c.translate(x,y);c.scale(-1,1);c.drawImage(a.image,f.x,f.y,f.w,f.h,0,0,f.w,f.h);c.restore();}
  else c.drawImage(a.image,f.x,f.y,f.w,f.h,x,y,f.w,f.h);
 }
 sprite(c,a,f,x,y,flip=false){
  if(!f)return;const ax=f.ax??f.w/2,ay=f.ay??f.h;
  this.blit(c,a,f,flip?x+ax:x-ax,y-ay,flip);
 }
 equipmentLayers(c,classId,body,x,y,flip,layer){
  if(!body)return;const entries=this.equipment.data.classes?.[classId]?.cells?.[`${body.sourceRow}:${body.sourceColumn}`]||[];
  for(const entry of entries)if((entry.layer||'front')===layer){
   const f=entry.frame||entry,dx=entry.offsetX??entry.x??0,dy=entry.offsetY??entry.y??0;
   this.blit(c,this.equipment,f,x+(flip?-dx:dx),y+dy,flip);
  }
 }
 portrait(canvas,classId,selected=false){
  const c=canvas.getContext('2d');canvas.width=96;canvas.height=96;c.imageSmoothingEnabled=false;c.clearRect(0,0,96,96);
  if(!this.loaded)return;const spec=this.players.data.classes[classId],f=spec?.portrait||spec?.animations.idle[0];if(!f)return;
  // Native full-body sprite, centered without resampling or a color overlay.
  const x=round((96-f.w)/2)+(f.ax??f.w/2),y=round(92-f.h)+(f.ay??f.h);
  this.equipmentLayers(c,classId,f,x,y,false,'back');this.sprite(c,this.players,f,x,y);this.equipmentLayers(c,classId,f,x,y,false,'front');
 }
 background(c,game){
  const spec=this.world.data.backgrounds[game.stage?.theme||'road'];box(c,0,0,W,H,'#000000');
  for(const layer of spec.layers){const f=layer.frame;let sx=round((game.camera||0)*X*layer.parallax);const y=layer.offsetY||0;
   if(layer.repeatX){sx=((sx%f.w)+f.w)%f.w;for(let x=-sx+(layer.offsetX||0);x<W;x+=f.w)this.blit(c,this.world,f,x,y);}
   else{sx=clamp(sx,0,Math.max(0,f.w-W));this.blit(c,this.world,f,-sx+(layer.offsetX||0),y);}
  }
 }
 entity(c,game,e){
  const hero=e.kind==='player',a=hero?this.players:this.world,spec=hero?a.data.classes[e.classId]:a.data.enemies[e.kind];if(!spec)return;
  const x=round((e.x-game.camera)*X),base=ground(e.y),y=base-round((e.z||0)*X);
  const pose=hero?samplePlayerPose(spec,e):null;
  if(hero){const {frame,...summary}=pose;this.playerPose=summary;}
  if(x<-250||x>W+250)return;
  if(e.invuln>0&&Math.floor(this.time*24)%2===0)return;
  if(e.dead&&e.deathTime>.55&&Math.floor(this.time*15)%2===0)return;
  const sourceFacing=spec.sourceFacing??spec.defaultFacing??-1,flip=(e.facing||1)!==sourceFacing;
  if(e.kind==='dragon'&&spec.fullBody){
   const f=spec.fullBody,anchor=spec.fullBodyDisplayAnchor;
   this.blit(c,a,f,x-anchor.x,base-anchor.y-12);return;
  }
  if(!spec.builtInShadow&&!e.dead)oval(c,x,base-1,e.kind==='ogre'?35:hero?17:14,3,'#081810');
  const f=hero?pose.frame:enemyFrame(spec,e);
  if(hero)this.equipmentLayers(c,e.classId,f,x,y,flip,'back');
  this.sprite(c,a,f,x,y,flip);
  if(hero)this.equipmentLayers(c,e.classId,f,x,y,flip,'front');
  if(game.options?.hitboxes){
   c.strokeStyle=hero?'#00ff88':'#ff3344';c.lineWidth=1;c.strokeRect(x-10.5,y-50.5,21,51);
   if(e.state==='attack'){const move=hero?getMove(e.classId,e.action):null,reach=(hero?e.range*(move.rangeScale||1):85)*X;c.strokeStyle=e.actionPhase==='active'?'#fff030':'#707078';c.strokeRect(x+(e.facing<0?-reach:0)+.5,base-30.5,reach,32);}
  }
 }
 prop(c,game,p){
  if(p.opened)return;const x=round((p.x-game.camera)*X),y=ground(p.y);if(x<-30||x>W+30)return;
  oval(c,x,y,16,3,'#101008');
  if(p.kind==='chest'){
   this.sprite(c,this.items,this.items.data.props.chestWood,x,y);
  }else{
   box(c,x-10,y-26,21,25,'#582810');box(c,x-12,y-21,25,16,'#884818');box(c,x-9,y-25,17,23,'#b87830');
   for(let k=-7;k<9;k+=5)box(c,x+k,y-24,1,23,'#704018');box(c,x-11,y-21,23,3,'#909088');box(c,x-11,y-7,23,3,'#909088');box(c,x-8,y-26,17,2,'#e0b068');
  }
 }
 pickup(c,game,p){
  const x=round((p.x-game.camera)*X),y=ground(p.y)-2-Math.round(Math.sin(this.time*5+p.id)*2);if(x<-15||x>W+15)return;
  if(p.kind==='gold'){const f=this.items.data.icons.gold;this.blit(c,this.items,f,x-Math.floor(f.w/2),y-f.h);}
  else if(p.kind==='mana'){const f=this.items.data.icons.scroll;this.blit(c,this.items,f,x-Math.floor(f.w/2),y-f.h);}
  else {box(c,x-2,y-13,5,3,'#f8c078');box(c,x-3,y-10,7,3,'#f8f8f8');box(c,x-5,y-7,11,7,'#d8e8f0');box(c,x-4,y-5,9,5,p.kind==='mana'?'#3058f8':'#f84068');box(c,x-3,y-6,2,4,'#ffffff');}
 }
 itemIcon(c,id,x,y){
  const f=this.items.data.icons[id]||this.items.data.icons.none;if(!f)return;
  // Most catalog tiles reduce losslessly to 32x16; fireball alone is supplied
  // at 64x32 and is marked nativeGridVerified:false in the source manifest.
  c.drawImage(this.items.image,f.x,f.y,f.w,f.h,round(x),round(y),f.displayW||f.w,f.displayH||f.h);
 }
 commandCircle(c,game){
  const wheel=game.wheel;if(!wheel?.open)return;
  const p=game.player,x=clamp(round((p.x-game.camera)*X),82,W-82),y=clamp(ground(p.y)-42,76,139);
  oval(c,x,y,47,36,'#382810',true);oval(c,x,y,48,37,'#c89840',true);
  const count=wheel.entries.length;
  for(let i=0;i<count;i++){
   const angle=-Math.PI/2+i*Math.PI*2/count,ix=round(x+Math.cos(angle)*47-16),iy=round(y+Math.sin(angle)*36-8);
   if(i===wheel.index){box(c,ix-2,iy-2,36,20,'#f8e870');box(c,ix-1,iy-1,34,18,'#482810');}
   this.itemIcon(c,wheel.entries[i].id,ix,iy);
  }
  const selected=wheel.selected;
  label(c,selected.english||selected.id,x,y+48,'#ffff88','center');
  label(c,`${selected.kind==='spell'?`L${selected.level} `:''}${selected.count<0?'--':selected.count}`,x,y-3,'#ffffff','center');
 }
 telegraph(c,game,e){
  if(!game.options?.hitboxes||!e.telegraph||e.dead)return;const x=(e.x-game.camera)*X,y=ground(e.y),r=(e.telegraphRange||90)*X;
  const urgency=(e.telegraphMax-e.telegraph)/(e.telegraphMax||1),color=urgency>.6?'#ff4848':'#d88838';
  pixelLine(c,x,y,x+e.facing*r,y,color);pixelLine(c,x+e.facing*r,y-2,x+e.facing*r,y+2,color);
  label(c,'!',x,y-(e.kind==='ogre'?118:85),'#ffff48','center');
 }
 effectClip(e){
  const aliases={hit:'hitSpark',ring:'guard',magic:'magicMissileImpact',orb:'magicMissile',fire:'flame',stone:'slingStone',oil:'oilBottle'};
  const clips=this.fx.data.clips,id=e.kind;
  if(clips[id])return {id,clip:clips[id]};
  const mapped=this.fx.data.aliases?.[id]||aliases[id];
  return clips[mapped]?{id:mapped,clip:clips[mapped]}:null;
 }
 fxSprite(c,clip,f,x,y,flip=false){
  const blend=f.blend||clip.blend;
  if(blend?.mode!=='add'){this.sprite(c,this.fx,f,x,y,flip);return;}
  // AIR A1 is source + destination/2, not an opaque black disk and not
  // unrestricted additive light. Preserve the source RGBA; attenuate only
  // the destination pixels covered by the sprite's alpha mask.
  const key=`${f.x}:${f.y}:${f.w}:${f.h}`;
  let mask=this.cachedFxMasks.get(key);
  if(!mask){
   const image=makeCanvas(f.w,f.h),m=image.getContext('2d');m.imageSmoothingEnabled=false;
   m.drawImage(this.fx.image,f.x,f.y,f.w,f.h,0,0,f.w,f.h);
   m.globalCompositeOperation='source-in';m.fillStyle='#000';m.fillRect(0,0,f.w,f.h);
   mask={image};if(this.cachedFxMasks.size>=64)this.cachedFxMasks.delete(this.cachedFxMasks.keys().next().value);this.cachedFxMasks.set(key,mask);
  }
  c.save();const alpha=c.globalAlpha;
  c.globalCompositeOperation='source-over';c.globalAlpha=alpha*(1-clamp((blend.destinationAlpha??256)/256,0,1));
  if(c.globalAlpha>0)this.sprite(c,mask,{...f,x:0,y:0},x,y,flip);
  c.globalCompositeOperation='lighter';c.globalAlpha=alpha*clamp((blend.sourceAlpha??256)/256,0,1);
  if(c.globalAlpha>0)this.sprite(c,this.fx,f,x,y,flip);
  c.restore();
 }
 nativeEffect(c,game,e){
  const found=this.effectClip(e);if(!found)return false;
  const {clip,id}=found,pose=sampleFxFrame(clip,e),f=pose.frame;if(!f)return true;
  const screen=clip.space==='screen',x=screen?(clip.origin?.[0]||0):round((e.x-game.camera)*X),y=screen?(clip.origin?.[1]||0):ground(e.y)-round((e.z||0)*X),facing=e.facing||(e.vx<0?-1:1),flip=!screen&&facing!==(clip.sourceFacing??1);
  this.fxPoses.push({clip:id,index:pose.index,frameCount:pose.frameCount,tick:pose.tick,phase:e.phase||'impact',preview:!!e.preview});
  if(e.shape==='line'&&Number.isFinite(e.endX)){
   const end=round((e.endX-game.camera)*X),left=Math.min(x,end),width=Math.max(1,Math.abs(end-x));
   c.save();c.beginPath();c.rect(left,y-(f.ay??f.h/2),width,f.h);c.clip();
   this.fxSprite(c,clip,f,x,y,flip);
   c.restore();
  }else this.fxSprite(c,clip,f,x,y,flip);
  return true;
 }
 effect(c,game,e){
  if(this.nativeEffect(c,game,e))return;
  const x=round((e.x-game.camera)*X),y=ground(e.y)-round((e.z||0)*X),t=1-e.life/e.maxLife,r=(e.radius||30)*X;
  if(e.kind==='fire'){
   const frames=this.world.data.fx.fireTrail||this.world.data.fx.fire;const f=frames?.[Math.floor(this.time*12)%frames.length];if(f)this.sprite(c,this.world,f,x,y);return;
  }
  if(e.kind==='slash'){
   if(e.owner==='enemy')return;
   const name=(e.classId||game.player.classId)+(e.spin?'Sweep':'Slash'),frames=this.objects.data.fx[name];
   if(frames?.length){const f=frames[Math.min(frames.length-1,Math.floor(t*frames.length))];this.sprite(c,this.objects,f,x,y,(e.facing||1)>0);return;}
  }
 }
 projectile(c,game,p){
  if(this.nativeEffect(c,game,p))return;
  const x=round((p.x-game.camera)*X),y=ground(p.y)-round((p.z||0)*X),facing=p.vx<0?-1:1;
  if(p.kind==='slingStone'){
   // The original sling raster is not available. This small authored pebble
   // keeps the real projectile visible without borrowing unrelated spell art.
   box(c,x-1,y-1,3,2,'#504838');box(c,x-1,y-1,2,1,'#b8b0a0');return;
  }
  if(p.kind==='fire'||p.kind==='oil'){
   const frames=this.world.data.fx.fire;const f=frames?.[Math.floor(this.time*14)%frames.length];if(f)this.sprite(c,this.world,f,x,y,facing<0);return;
  }
 }
 hud(c,game){
  const p=game.player,ui=this.ui,frames=ui.data.frames;
  // Original chrome: top24px and bottom24px, two192px player panels.
  for(let x=0;x<192;x+=24)this.blit(c,ui,frames.stonePatch,x,0);
  box(c,0,16,192,8,'#383830');this.blit(c,ui,frames.topPlaque,192,0);this.blit(c,ui,frames.bottomPlaque,192,200);
  const spec=this.players.data.classes[p.classId];
  box(c,0,0,32,16,'#000000');
  this.blit(c,this.players,spec.head,0,0);
  const name=p.classId==='mage'?'MAGIC-U':CLASS_MAP[p.classId].english;
  label(c,name,35,0,'#f8f8f8');label(c,`${Math.floor(game.gold)}SP`,190,0,'#ffff30','right');
  label(c,String(game.score).padStart(7,'0'),35,8,'#ffffff');label(c,`${p.xp||0}XP`,190,8,'#20f8f8','right');
  label(c,`L${String(p.level).padStart(2,'0')}`,1,16,'#ffffff');
  const hpWidth=clamp(round(p.maxHp*.7),63,158),remaining=round(hpWidth*p.hp/p.maxHp);
  box(c,32,17,hpWidth+1,6,'#000000');box(c,32,18,hpWidth,2,'#aa0202');box(c,32,20,hpWidth,2,'#fc0202');box(c,32,18,remaining,2,'#028a02');box(c,32,20,remaining,2,'#02fe02');
  // Native framed command tiles reflect this class's inventory. The arrangement
  // and dynamic counts are reconstructed; no unrelated class equipment is shown.
  const selected=game.selection,entries=[selected,...(game.wheel?.pages[0].entries||[]).filter(e=>e.id!==selected?.id)].filter(Boolean).slice(0,6);
  box(c,0,200,192,24,'#080808');
  entries.forEach((entry,i)=>{this.itemIcon(c,entry.id,i*32,200);label(c,entry.count<0?'--':entry.count,i*32+16,217,i===0?'#ffff78':'#d0d0b8','center');});
  if(game.combo>2)label(c,`${game.combo} HIT`,8,37,'#ffff58');
  const boss=(game.enemies||[]).find(e=>e.boss&&!e.dead&&Math.abs(e.x-game.camera-480)<800);
  const target=boss||(game.enemies||[]).find(e=>!e.dead&&e.hp<e.maxHp);
  if(target){const y=boss?184:26,name=this.world.data.enemies[target.kind]?.sourceName||target.kind;label(c,name,24,y,'#30f8f8');const width=boss?200:78;box(c,24,y+8,width,4,'#880018');box(c,24,y+8,width*Math.max(0,target.hp)/target.maxHp,2,'#f8e030');box(c,24,y+10,width*Math.max(0,target.hp)/target.maxHp,2,'#a0d000');}
  if(!game.encounter?.locked&&game.mode==='playing'&&Math.floor(this.time*2)%2===0)label(c,'GO >',371,92,'#ffff20','right');
 }
 render(game,dt=0){
  this.time=game.visualTime??game.time??0;this.fxPoses=[];const c=this.ctx;c.imageSmoothingEnabled=false;if(!this.loaded){box(c,0,0,W,H,'#000000');return;}
  if(game.mode==='title'){c.drawImage(this.title,0,0);return;}
  c.save();c.beginPath();c.rect(0,24,W,176);c.clip();
  const shake=game.shake||0;if(shake>0)c.translate(round(Math.sin(this.time*137)*shake*X),round(Math.cos(this.time*91)*shake*.3));
  this.background(c,game);
  const effectLayer=e=>this.effectClip(e)?.clip.layer||'front';
  for(const e of game.effects||[])if(effectLayer(e)==='back')this.effect(c,game,e);
  // The native400px giant is clipped by the viewport, never shrunk into a small dragon.
  for(const e of game.enemies||[])if(e.kind==='dragon')this.entity(c,game,e);
  for(const e of game.enemies||[])this.telegraph(c,game,e);
  const objects=[...(game.props||[]).map(p=>({y:p.y,kind:'prop',value:p})),...(game.pickups||[]).map(p=>({y:p.y,kind:'pickup',value:p})),...(game.projectiles||[]).map(p=>({y:p.y+.1,kind:'projectile',value:p})),...(game.effects||[]).filter(e=>effectLayer(e)==='ground').map(e=>({y:e.y-.1,kind:'effect',value:e})),...(game.enemies||[]).filter(e=>e.kind!=='dragon').map(e=>({y:e.y,kind:'entity',value:e})),{y:game.player.y,kind:'entity',value:game.player}];
  objects.sort((a,b)=>a.y-b.y);for(const o of objects)this[o.kind](c,game,o.value);
  for(const e of game.effects||[])if(!['back','ground'].includes(effectLayer(e)))this.effect(c,game,e);
  for(const f of game.floaters||[])if(/^[\d+\-]+$/.test(f.text))label(c,f.text,(f.x-game.camera)*X,ground(f.y)-33,'#fff8c0','center');
  this.commandCircle(c,game);
  c.restore();this.hud(c,game);
 }
}
