import { COURT } from './engine.js';
import { NativeHUD, drawPlayerIndicator, drawBall } from './native-hud.js';
import { NativeArt } from './native-art.js';
import { MOTION_HZ } from './motion.js';
import { inspectFX } from './presentation.js';
import { drawNativeNet, drawSuperBall, superEchoes } from './native-fx.js';
const W=320,H=224,INK='#000000';
const FONT = {
  A:['01110','11011','11011','11111','11011','11011','11011'],B:['11110','11011','11011','11110','11011','11011','11110'],
  C:['01111','11000','11000','11000','11000','11000','01111'],D:['11110','11011','11011','11011','11011','11011','11110'],
  E:['11111','11000','11000','11110','11000','11000','11111'],F:['11111','11000','11000','11110','11000','11000','11000'],
  G:['01111','11000','11000','11011','11011','11011','01111'],H:['11011','11011','11011','11111','11011','11011','11011'],
  I:['11111','00100','00100','00100','00100','00100','11111'],J:['00111','00011','00011','00011','11011','11011','01110'],
  K:['11011','11011','11110','11100','11110','11011','11011'],L:['11000','11000','11000','11000','11000','11000','11111'],
  M:['10001','11011','11111','10101','10101','10001','10001'],N:['11001','11101','11101','11011','11011','11011','11001'],
  O:['01110','11011','11011','11011','11011','11011','01110'],P:['11110','11011','11011','11110','11000','11000','11000'],
  Q:['01110','11011','11011','11011','11011','01110','00011'],R:['11110','11011','11011','11110','11100','11010','11011'],
  S:['01111','11000','11000','01110','00011','00011','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],
  U:['11011','11011','11011','11011','11011','11011','01110'],V:['11011','11011','11011','11011','01010','01110','00100'],
  W:['10001','10001','10101','10101','11111','11011','10001'],X:['11011','11011','01110','00100','01110','11011','11011'],
  Y:['11011','11011','11011','01110','00100','00100','00100'],Z:['11111','00011','00110','00100','01100','11000','11111'],
  '0':['01110','11011','11011','11011','11011','11011','01110'],'1':['00100','01100','00100','00100','00100','00100','01110'],
  '2':['01110','11011','00011','00110','01100','11000','11111'],'3':['11110','00011','00011','01110','00011','00011','11110'],
  '4':['00011','00111','01111','11011','11111','00011','00011'],'5':['11111','11000','11000','11110','00011','00011','11110'],
  '6':['01110','11000','11000','11110','11011','11011','01110'],'7':['11111','00011','00110','00110','01100','01100','01100'],
  '8':['01110','11011','11011','01110','11011','11011','01110'],'9':['01110','11011','11011','01111','00011','00011','01110'],
  ':':['00000','00100','00100','00000','00100','00100','00000'],'.':['00000','00000','00000','00000','00000','00100','00100'],
  '-':['00000','00000','00000','11111','00000','00000','00000'],'!':['00100','00100','00100','00100','00100','00000','00100'],
  '/':['00001','00011','00010','00100','01000','11000','10000'],'+':['00000','00100','00100','11111','00100','00100','00000'],
  ' ':['00000','00000','00000','00000','00000','00000','00000']
};


const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export class Renderer {
 constructor(canvas){
  this.canvas=canvas;canvas.width=W;canvas.height=H;this.ctx=canvas.getContext('2d',{alpha:false});this.ctx.imageSmoothingEnabled=false;
  this.art=new NativeArt();this.hud=new NativeHUD();this.camera=0;this.cameraPixel=0;this.vertical=-20;this.verticalPixel=-20;this.clock=0;this.lastElapsed=0;this.textCache=new Map();
  this.shadow=document.createElement('canvas');this.shadow.width=34;this.shadow.height=12;const sc=this.shadow.getContext('2d');sc.fillStyle='#000';
  for(let y=0;y<12;y++)for(let x=0;x<34;x++)if((x+y)%2===0&&((x-17)/17)**2+((y-6)/6)**2<1)sc.fillRect(x,y,1,1);
  this.ballShadow=document.createElement('canvas');this.ballShadow.width=14;this.ballShadow.height=6;const bc=this.ballShadow.getContext('2d');bc.fillStyle='#000';
  for(let y=0;y<6;y++)for(let x=0;x<14;x++)if((x+y)%2===0&&((x-7)/7)**2+((y-3)/3)**2<1)bc.fillRect(x,y,1,1);
 }
 project(x,y,z=0){
  // Preserve the rim's height; compress only the high arc above it to fit 224 lines.
  const elevation=z<=94?z*.95:94*.95+(z-94)*.32;
  return{x:160+(x-480)*(.72+y*.0003)-this.cameraPixel,y:132+y*.25-elevation+this.verticalPixel};
 }
 playerPosition(player,state){
  const p=this.project(player.x,player.y),pose=this.art.pose(player,state),m=player.motion||{};
  const dunk=player.action==='dunk'||['dunk','dunk-fake','super-dunk'].includes(m.clip);
  if(dunk&&['release','hang'].includes(m.phase)){
   // The captured contact pose has a measured rim socket. Freeze the hand at
   // that world rim through the contact/hang frames; no pose rotation/scaling.
   const hoop=COURT.hoops[state.attackDirection?.[player.team]>0?1:0],rim=this.project(hoop.x,hoop.y,hoop.z);
   return {x:rim.x-pose.handX,y:rim.y-pose.handY};
  }
  if(dunk&&['rise','carry','fake','fall'].includes(m.phase)){
   const peak=m.clip==='super-dunk'?145:98,u=clamp((player.z||0)/peak,0,1);
   // Bent-leg and extended-leg frames have different visible foot positions.
   // Align the native torso trajectory, rather than stretching either sprite.
   // These root offsets are capture-calibrated, not extracted ROM coordinates.
   const headHeight=m.phase==='fall'?71+u*8:81+u*(m.clip==='super-dunk'?40:17);
   p.y-=Math.max(0,headHeight+pose.headY);
  }else p.y-=(player.z||0)*.35;
  return p;
 }
 handPosition(player,state){const feet=this.playerPosition(player,state),pose=this.art.pose(player,state);return{x:feet.x+pose.handX,y:feet.y+pose.handY};}
 releasePosition(state,ball){
  if(!ball.releaseFoot)return null;
  const passing=ball.mode==='pass',dunk=!passing&&ball.kind==='dunk';
  const clip=passing?'pass':dunk?'dunk':'shoot';
  const frozen={...ball.releaseFoot,team:ball.team,facing:ball.releaseFacing??state.attackDirection?.[ball.team]??1,action:clip,
   motion:{clip,phase:'release',pose:ball.releasePose||(passing?'pass-release':dunk?'dunk-rim':'shoot'),facing:ball.releaseFacing??state.attackDirection?.[ball.team]??1}};
  return this.handPosition(frozen,state);
 }
 ballPosition(state){
  const b=state.ball,p=this.project(b.x,b.y,b.z||0);
  if(b.mode==='held'){
   const owner=state.players.find(player=>player.id===b.ownerId);if(!owner)return p;
   const hand=this.handPosition(owner,state);if(b.attached||owner.pendingAction||owner.actionTimer>0)return hand;
   // The engine owns the bounce clock. One shared hand→floor→hand cycle keeps
   // the ball contact at the exact dribble event, including paused frame steps.
   const ground=this.project(owner.x,owner.y),facing=owner.motion?.facing??owner.facing??1;
   const floor={x:ground.x+facing*17,y:ground.y-4},u=clamp(((b.z||0)-4)/36,0,1);
   return{x:floor.x+(hand.x-floor.x)*u,y:floor.y+(hand.y-floor.y)*u};
  }
  if(!['shot','pass'].includes(b.mode)||!b.from)return p;
  const u=clamp((b.t||0)/(b.duration||1),0,1),release=this.releasePosition(state,b);
  if(release){const from=this.project(b.from.x,b.from.y,b.from.z||0);p.x+=(release.x-from.x)*(1-u);p.y+=(release.y-from.y)*(1-u);}
  if(b.mode==='pass'){
   const target=state.players.find(player=>player.id===b.targetId);
   if(target){
    const reception={...target,motion:{...target.motion,clip:b.lob?'rebound':'catch',phase:b.lob?'active':'catch',pose:b.lob?'rebound-catch':'catch'}};
    const hand=this.handPosition(reception,state),end=this.project(target.x,target.y,b.lob?104:42);
    p.x+=(hand.x-end.x)*u;p.y+=(hand.y-end.y)*u;
   }
  }
  return p;
 }
   text(text,x,y,color='#f8ebc8',scale=1,align='left',shadow=true,c=this.ctx) {
    text=String(text).toUpperCase();if(!text)return;const width=(text.length*6-1)*scale;
    if(align==='center')x-=width/2;else if(align==='right')x-=width;
    x=Math.round(x);y=Math.round(y);
    const key=`${text}|${color}|${scale}|${shadow?1:0}`;
    let raster=this.textCache.get(key);
    if(!raster){
      raster=document.createElement('canvas');raster.width=width+4;raster.height=7*scale+5;
      const tc=raster.getContext('2d');
      const draw=(dx,dy,col)=>{tc.fillStyle=col;for(let j=0;j<text.length;j++){const g=FONT[text[j]]||FONT[' '];for(let row=0;row<7;row++)for(let coln=0;coln<5;coln++)if(g[row][coln]==='1')tc.fillRect(2+j*6*scale+coln*scale+dx,2+row*scale+dy,scale,scale);}};
      if(shadow){draw(-1,0,INK);draw(1,0,INK);draw(0,-1,INK);draw(0,1,INK);draw(1,2,INK);}draw(0,0,color);
      if(this.textCache.size>=512)this.textCache.delete(this.textCache.keys().next().value);
      this.textCache.set(key,raster);
    }
    c.drawImage(raster,x-2,y-2);
  }


 announcement(state){
  const c=this.ctx;
  if(state.mode==='halftime'||state.mode==='finished'){
   c.fillStyle='#000';c.fillRect(59,91,202,36);const label=state.mode==='halftime'?(state.half>=2?'OVERTIME':'HALF TIME'):state.scores[0]>state.scores[1]?'YOU WIN!':state.scores[0]===state.scores[1]?'DRAW GAME':'GAME OVER';
   this.text(label,160,97,'#FFFFFF',2,'center');this.text(`${state.scores[0]} - ${state.scores[1]}`,160,115,'#FFD900',1,'center');
  }else if(!inspectFX(state).score&&!(state.message==='SUPER SHOT!'&&inspectFX(state).active.some(c=>c.type==='super'))&&state.message&&state.messageTimer>0){const msg=String(state.message).toUpperCase().replace(/[^A-Z0-9 !+:.-]/g,'').slice(0,24);if(msg)this.text(msg,160,34,'#FFFFFF',msg.length<13?2:1,'center');}
  if(state.paused&&!state.rehearsal?.active&&state.mode!=='halftime'&&state.mode!=='finished'){c.fillStyle='#000';c.fillRect(119,94,82,23);this.text('PAUSE',160,99,'#FFFFFF',2,'center');}
 }
 drawHoop(h,side,cue){
  if(!this.art.ready)return;const c=this.ctx,p=this.project(h.x,h.y,h.z);c.save();c.translate(Math.round(p.x),Math.round(p.y));
  if(side===1)c.scale(-1,1);c.drawImage(this.art.images.hoop,-69,-58);c.restore();
  drawNativeNet(c,p.x,p.y,side,cue);
 }
 render(state,options={}){
  const c=this.ctx,ball=state.ball||{x:480,y:200,z:0};this.clock=state.elapsed||0;
  const newScene=state!==this.cameraState||state.rehearsal!==this.cameraRehearsal;
  const advanced=newScene||state.tick!==this.cameraTick||state.elapsed!==this.lastElapsed;
  const dt=clamp((state.elapsed||0)-this.lastElapsed,1/MOTION_HZ,.10),cameraTarget=clamp((ball.x-480)*.78,-265,265);
  if(newScene)this.camera=cameraTarget;else if(advanced)this.camera+=(cameraTarget-this.camera)*(1-Math.exp(-6.3*dt));
  this.cameraPixel=Math.round(this.camera);
  const baseY=-20-clamp((ball.y-200)*.1,-10,10);
  let highest=this.ballPosition(state).y-this.verticalPixel-7;
  for(const p of state.players){
   const pos=this.playerPosition(p,state);if(pos.x< -45||pos.x>365)continue;
   const pose=this.art.pose(p,state);let top=pos.y-this.verticalPixel+pose.topY;
   if(p.id===state.controlledId)top=Math.min(top,pos.y-this.verticalPixel+pose.headY-20);
   highest=Math.min(highest,top);
  }
  const requiredY=26-highest,targetY=clamp(Math.max(baseY,requiredY),-30,60);
  if(newScene)this.vertical=targetY;else if(advanced)this.vertical+=(targetY-this.vertical)*(1-Math.exp(-8.9*dt));
  if(advanced)this.vertical=Math.max(this.vertical,Math.min(60,requiredY));this.verticalPixel=Math.round(this.vertical);
  this.cameraState=state;this.cameraRehearsal=state.rehearsal;this.cameraTick=state.tick;this.lastElapsed=state.elapsed||0;
  c.setTransform(1,0,0,1,0,0);c.imageSmoothingEnabled=false;c.fillStyle='#6D676D';c.fillRect(0,0,320,224);
  if(!this.art.ready){this.text(this.art.failed?'ART LOAD ERROR':'LOADING',160,109,'#FFFFFF',1,'center');this.hud.render(c,state,{difficulty:options.difficulty});return;}
  if(state.impactFlash>0){c.fillStyle='#FFFFFF';c.fillRect(8,0,304,224);}
  else{c.drawImage(this.art.images.park,Math.round(-224-this.cameraPixel*.65),this.verticalPixel);
   c.drawImage(this.art.images.court,-352-this.cameraPixel,this.verticalPixel);}
  const fx=inspectFX(state),netFor=side=>fx.active.find(c=>c.type==='net'&&(state.attackDirection?.[c.team]>0?1:0)===side);
  for(let i=0;i<COURT.hoops.length;i++)this.drawHoop(COURT.hoops[i],i,netFor(i));
  const players=[...state.players].sort((a,b)=>a.y-b.y||a.x-b.x);
  for(const p of players){const ground=this.project(p.x,p.y);c.drawImage(this.shadow,Math.round(ground.x)-17,Math.round(ground.y)-4);}
  if(ball.mode!=='held'||!ball.attached){const ground=this.project(ball.x,ball.y);c.drawImage(this.ballShadow,Math.round(ground.x)-7,Math.round(ground.y)-2);}
  let ballDrawn=false;
  const paintBall=()=>{
   for(const echo of superEchoes(ball)){const p=this.ballPosition({...state,ball:echo});drawSuperBall(c,p.x,p.y,echo.fire);}
   const b=this.ballPosition(state);if(ball.mode==='shot'&&ball.super&&ball.kind!=='dunk')drawSuperBall(c,b.x,b.y,true);else drawBall(c,b.x,b.y);
  };
  for(const p of players){if(!ballDrawn&&ball.mode!=='held'&&ball.y<p.y){paintBall();ballDrawn=true;}this.art.player(c,p,state,this.playerPosition(p,state));if(ball.mode==='held'&&ball.ownerId===p.id){paintBall();ballDrawn=true;}}
  if(!ballDrawn)paintBall();
  // Repaint the foreground mesh as the ball passes the rim. The rigid board
  // stays behind the players; a descending ball is occluded by the net strands.
  const basket=state.attackDirection?.[ball.team]>0?1:0,hoop=COURT.hoops[basket];
  if(ball.team!==undefined&&['shot','dunked','scored'].includes(ball.mode)&&Math.abs(ball.x-hoop.x)<26&&ball.z<=hoop.z+8){const rim=this.project(hoop.x,hoop.y,hoop.z);drawNativeNet(c,rim.x,rim.y,basket,netFor(basket));}
  const selected=state.players.find(p=>p.id===state.controlledId);if(selected){const p=this.playerPosition(selected,state),pose=this.art.pose(selected,state);drawPlayerIndicator(c,p.x+pose.headX,p.y+pose.headY-4);}
  this.announcement(state);this.hud.render(c,state,{difficulty:options.difficulty});
  c.fillStyle='#000';c.fillRect(0,0,8,224);c.fillRect(312,0,8,224);
 }
}
