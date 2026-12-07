/** 320×224 framebuffer; indexed reference tiles and discrete pixel sprites.
 * Source limits are recorded in docs/VISUAL_REFERENCE.md. Web tools stay outside.
 */
import {PixelSprites} from './pixel-sprites.js';
import {PixelFX,FX_CLIPS} from './pixel-fx.js';
import {drawCharacterPortrait} from './characters.js';
import {nativeArt,drawNative} from './native-art.js';
import {box,line,poly,pixelText,scoreDigit} from './pixel-utils.js';
const W=320,H=224,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const C={black:'#000000',white:'#f8fcf8',line:'#f8fcd8',clay:'#d86c48',grain:'#b06c20',dirt:'#d89048',wall:'#909068',wallMid:'#686c48',wallDark:'#484820',wallBlack:'#202400',wallLight:'#d8d890',yellow:'#f8d800',blue:'#0048d8'};
function tile(c,name,y,width=640,start=0){const a=nativeArt(name);if(a)for(let x=start;x<width;x+=a.width)c.drawImage(a,x,y);}
export class GameRenderer{
 constructor(canvas){this.canvas=canvas;canvas.width=W;canvas.height=H;this.ctx=canvas.getContext('2d',{alpha:false});this.ctx.imageSmoothingEnabled=false;this.backgrounds=new Map();this.sprites=new PixelSprites();this.fx=new PixelFX();}
 background(arena='school'){
  arena=arena==='stadium'?'night':arena;if(!['school','sunset','night'].includes(arena))arena='school';if(this.backgrounds.has(arena))return this.backgrounds.get(arena);
  const b=document.createElement('canvas');b.width=640;b.height=H;const c=b.getContext('2d');c.imageSmoothingEnabled=false;
  // The original school wall fills the top of the raster; there is no sky band.
  box(c,0,0,640,96,C.wall);tile(c,'wallTop',0,640,-48);tile(c,'wallBand',8);
  tile(c,'wallBricks0',44,640,-40);tile(c,'wallBricks1',56,640,-40);tile(c,'wallBricks2',68);tile(c,'wallBricks3',80,640,-16);tile(c,'wallBricks4',92,640,-16);
  // 192px-spaced stone reliefs. Captured lower tiles preserve the original carving.
  for(let x=32;x<664;x+=192){
   box(c,x-24,0,48,40,C.wallMid);box(c,x-22,0,7,40,C.wallLight);box(c,x+16,0,8,40,C.wallLight);
   box(c,x-14,0,29,40,C.wallDark);box(c,x-13,3,26,2,C.wallMid);box(c,x-9,8,18,32,C.wallBlack);
   box(c,x-22,9,7,2,C.wallMid);box(c,x+16,9,8,2,C.wallMid);box(c,x-22,24,7,2,C.wallMid);box(c,x+16,24,8,2,C.wallMid);
   // Missing upper relief is reconstructed as stepped stone; no filtered vector paths.
   poly(c,[[x-7,35],[x-5,23],[x,19],[x+5,23],[x+7,35],[x+3,43],[x-3,43]],C.wallMid);
   line(c,[[x-5,34],[x-3,24],[x,22],[x+3,24],[x+5,34]],C.wallLight);
   drawNative(c,'eagle',x-24,40);
  }
  // Referee's sign is part of the scenery, behind the sprite.
  box(c,329,64,47,25,C.wallBlack);box(c,331,66,43,21,C.wallMid);box(c,332,67,41,1,C.wall);box(c,333,72,39,10,'#202420');
  pixelText(c,'SEGA',352,74,1,C.white,'center','#0048d8');
  box(c,0,96,640,128,C.dirt);
  for(let y=96;y<224;y+=8)tile(c,'dirt',y);
  const clay=nativeArt('clay'),floor=document.createElement('canvas');floor.width=640;floor.height=112;const fc=floor.getContext('2d');fc.imageSmoothingEnabled=false;box(fc,0,0,640,112,C.clay);for(let x=0;x<640;x+=32)fc.drawImage(clay,x,2);
  // Fill the perspective court with the captured clay strip, including its vertical grain falloff, one row at a time.
  for(let y=113;y<=207;y++){const l=Math.round(104-(y-113)*24/94),r=640-l;c.drawImage(floor,l,y-112,r-l,1,l,y,r-l,1);}
  for(let y=210;y<224;y+=12)tile(c,'bottomDirt',y);
  line(c,[[88,104],[552,104],[584,222],[56,222],[88,104]],C.line,1);
  line(c,[[104,113],[536,113],[560,207],[80,207],[104,113]],C.line,2);
  line(c,[[320,104],[320,223]],C.line,1);
  line(c,[[306,145],[334,145],[334,166],[306,166],[306,145]],C.line,1);
  if(arena!=='school'){
   // Explicit web-only alternate palettes; the default school frame is left untouched.
   const data=c.getImageData(0,0,640,224);const d=data.data;
   for(let i=0;i<d.length;i+=4){if(arena==='night'){d[i]=Math.round(d[i]*.45);d[i+1]=Math.round(d[i+1]*.55);d[i+2]=Math.min(248,Math.round(d[i+2]*.8+24));}else{d[i]=Math.min(248,Math.round(d[i]*1.04));d[i+1]=Math.round(d[i+1]*.78);d[i+2]=Math.round(d[i+2]*.72);}}
   c.putImageData(data,0,0);
  }
  this.backgrounds.set(arena,b);return b;
 }
 portrait(c,x,p,team,index){
  const hp=p?clamp((Number.isFinite(p.hudHp)?p.hudHp:p.hp)/(p.maxHp||100),0,1):0;const yy=4+Math.round((1-hp)*36);
  box(c,x+10,8,4,32,C.black);box(c,x+11,8,1,32,'#6890f8');box(c,x+12,8,1,32,'#0048d8');
  if(!p||hp<=0)return;
  const kind=Number.isFinite(p.kind)?p.kind:index;
  // The original HUD masks the lower face as its HP rail descends.
  c.save();c.beginPath();c.rect(x,0,24,41);c.clip();drawCharacterPortrait(c,team,kind,x,yy);c.restore();
 }
 player(c,p,t,cam,highlight=false){
  if(p.alive===false&&p.pose!=='down')return;const x=Math.round(p.x-cam),ground=Math.round(p.y);if(x<-32||x>352)return;
  this.sprites.draw(c,p,t,x,ground);
  if(highlight&&p.alive!==false&&x>-8&&x<328)this.marker(c,'1P',x,ground-Math.round(p.z||0)-44,C.white);
 }
 marker(c,text,x,y,color){
  x=Math.round(x);y=Math.round(y);pixelText(c,text,x,y,1,color);
  line(c,[[x-6,y+10],[x,y+16],[x+6,y+10],[x-6,y+10]],C.black,3);
  line(c,[[x-5,y+10],[x,y+15],[x+5,y+10],[x-5,y+10]],color,1);
 }
 referee(c,cam){drawNative(c,'referee',Math.round(320-cam)-10,55);}
 // Original captures show opaque black checker pixels, with the court visible
 // between them. A fixed raster avoids a translucent/antialiased ellipse.
 shadow(c,x,y,small=false){
  x=Math.round(x);y=Math.round(y);const rows=small?[4,8,4]:[8,14,16,12];c.fillStyle=C.black;
  for(let row=0;row<rows.length;row++){const width=rows[row],left=x-Math.floor(width/2);for(let col=0;col<width;col++)if((left+col+y+row)%2===0)c.fillRect(left+col,y+row,1,1);}
 }
 ball(c,b,cam){if(b)this.fx.drawBall(c,b,cam);}
 effect(c,e,cam){this.fx.drawEffect(c,e,cam);}
 target(s){
  const players=s.players||[],b=s.ball||{},selected=players.find(p=>p.id===s.selectedId),holder=players.find(p=>p.id===b.holder);
  if(holder?.team===1&&holder.alive)return holder;
  const id=selected?.pendingAction?.kind==='shot'?selected.pendingAction.targetId:b.mode==='shot'&&b.team===0?b.target:null;
  const locked=players.find(p=>p.id===id&&p.team===1&&p.alive&&p.role==='inner');if(locked)return locked;
  const origin=holder?.team===0?holder:selected;if(!origin)return null;
  return players.filter(p=>p.team===1&&p.alive&&p.role==='inner').reduce((a,p)=>!a||Math.abs(p.y-origin.y)+Math.abs(p.x-origin.x)*.12<Math.abs(a.y-origin.y)+Math.abs(a.x-origin.x)*.12?p:a,null);
 }
 overlay(c,s,t){
  if(s.phase==='title'){
   pixelText(c,'PRESS START',160,168,1,C.white);pixelText(c,'1P VS COM',160,183,1,C.yellow);
  }else if(s.phase==='paused')pixelText(c,'PAUSE',160,118,2,C.white);
  else if(s.phase==='result'){
   pixelText(c,'GAME SET',160,105,2,C.white);
   pixelText(c,s.winner==null?'DRAW GAME':s.winner===0?'1P WIN':'COM WIN',160,131,1,C.yellow);
   pixelText(c,'PRESS START',160,158,1,C.white);
  }
 }
 draw(s,settings={}){
  const c=this.ctx,cam=Math.round(clamp(Number.isFinite(s.cameraX)?s.cameraX:160,0,320)),t=s.time||0;this.arena=settings.arena||s.arena||'school';
  c.setTransform(1,0,0,1,0,0);c.imageSmoothingEnabled=false;c.globalAlpha=1;c.drawImage(this.background(this.arena),cam,0,W,H,0,0,W,H);
  const players=s.players||[],effects=s.effects||[],ball=s.ball;
  for(const p of players)if(p.alive!==false||p.pose==='down'&&(p.motionTick||0)<32)this.shadow(c,p.x-cam,p.y);
  if(ball&&(ball.z||0)>3)this.shadow(c,ball.x-cam,ball.y,true);
  for(const e of effects)if(FX_CLIPS[e.type]?.layer==='ground')this.effect(c,e,cam);
  this.referee(c,cam);
  // Ground Y determines overlap; jump height only moves the bitmap upwards.
  // A held ball shares its owner's depth and is drawn just after that owner.
  const world=players.map(p=>({y:p.y,player:p}));if(ball)world.push({y:ball.y+.001,ball});world.sort((a,b)=>a.y-b.y);
  for(const item of world){if(item.player)this.player(c,item.player,t,cam);else{const holder=players.find(p=>p.id===ball.holder);this.ball(c,ball,cam);if(holder)this.fx.drawHeldAura(c,holder,ball,cam);}}
  for(const e of effects)if(FX_CLIPS[e.type]?.layer!=='ground')this.effect(c,e,cam);
  const selected=players.find(p=>p.id===s.selectedId);if(selected?.alive){const x=selected.x-cam;if(x>-8&&x<328)this.marker(c,'1P',x,selected.y-(selected.z||0)-44,C.white);}
  const opponent=this.target(s);
  if(opponent&&s.phase==='playing'){const x=opponent.x-cam,y=opponent.y-(opponent.z||0)-44;if(x>12&&x<308)this.marker(c,'COM',x,y,'#68fcf8');}
  const roster=team=>{const alive=(s.players||[]).filter(p=>p.team===team&&p.role==='inner'&&p.alive!==false);const fallen=(s.players||[]).filter(p=>p.team===team&&p.alive===false);while(alive.length<4&&fallen.length)alive.push(fallen.shift());return alive.sort((a,b)=>team?a.kind-b.kind:((a.kind+3)%4)-((b.kind+3)%4)).slice(0,4);};
  const left=roster(0),right=roster(1);for(let i=0;i<4;i++){this.portrait(c,8+i*32,left[i],0,i);this.portrait(c,192+i*32,right[i],1,i);}
  scoreDigit(c,s.score?.[0]??7,138,18);pixelText(c,'-',160,19,1,C.white);scoreDigit(c,s.score?.[1]??7,172,18);
  if(s.timeLeft>0&&s.timeLimit!==0&&s.timeLimit!==false){const n=Math.ceil(s.timeLeft);pixelText(c,Math.floor(n/60)+':'+String(n%60).padStart(2,'0'),160,213,1,C.white);}
  if(s.phase==='playing'&&s.roundStage==='toss'&&(s.tossTick||0)<45)pixelText(c,'JUMP BALL',160,66,1,C.white);
  this.overlay(c,s,t);
 }
 drawDebug(canvas,s){
  if(!canvas)return;const c=canvas.getContext('2d'),w=canvas.width||640,h=canvas.height||224;c.setTransform(1,0,0,1,0,0);box(c,0,0,w,h,'#102126');c.save();c.scale(w/640,h/224);
  line(c,[[96,108],[544,108],[544,205],[96,205],[96,108]],'#46625d',2);line(c,[[320,95],[320,217]],'#46625d',1);
  for(const p of s.players||[]){if(p.alive===false)continue;c.strokeStyle=p.team===0?'#8bd9b0':'#f1b36e';c.lineWidth=2;c.beginPath();c.ellipse(p.x,p.y,8,8,0,0,Math.PI*2);c.stroke();if(p.id===s.selectedId)box(c,p.x-2,p.y-2,4,4,'#f2efda');}
  if(s.ball){const b=s.ball;c.fillStyle='#fff0ac';c.beginPath();c.arc(b.x,b.y,4,0,Math.PI*2);c.fill();line(c,[[b.x,b.y],[b.x+(b.vx||0)*.18,b.y+(b.vy||0)*.18]],'#fff0ac',2);}
  c.strokeStyle='#b3bfc578';c.setLineDash([6,5]);c.strokeRect(clamp(Number.isFinite(s.cameraX)?s.cameraX:160,0,320),3,320,218);c.setLineDash([]);c.restore();
 }
}
