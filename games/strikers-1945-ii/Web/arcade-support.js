// Support attacks reconstruct the six documented aircraft/rocket identities.
// Entry times, durability, damage and dimensions are authored browser-game tuning,
// not extracted arcade frame tables. Every actor is plain checkpoint-safe data.
import { drawPixelSprite, pixelPolygon } from './arcade-pixel.js';

const WIDTH=224, HEIGHT=320;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>1-(1-clamp(t,0,1))**3;

const PROFILES={
  p38:{name:'MUSTANG FORMATION',invul:.65,flip:.65},
  f5u:{name:'B-35 FORMATION',invul:.55,flip:0},
  ta152:{name:'A9 / A10 ROCKET',invul:.65,flip:.65},
  ki84:{name:'FUGAKU COVER FIRE',invul:.55,flip:0},
  j7w:{name:'RYUSEI DIVE FORMATION',invul:.65,flip:.65},
  mosquito:{name:'MOSQUITO ATTACKERS',invul:.6,flip:0},
};

function actor(kind,index,startX,startY,targetX,targetY,options={}){
  return {id:`${kind}-${index}`,kind,index,x:startX,y:startY,previousX:startX,previousY:startY,
    startX,startY,targetX,targetY,anchorX:targetX,anchorY:targetY,age:0,phase:'entry',
    delay:0,entry:.65,hold:2.8,exit:1.0,exitX:targetX,exitY:-70,
    rx:12,ry:14,hp:9,maxHp:9,fire:.1+index*.035,rate:.24,damage:5,
    contactDamage:28,follow:false,offsetX:0,offsetY:0,bank:0,flash:0,
    visible:false,dead:false,...options};
}

function buildFormation(plane,p){
  if(plane==='p38')return [-2,-1,0,1,2].map((side,i)=>{
    const dx=side*25,dy=-43-Math.abs(side)*9;
    return actor('mustang',i,clamp(p.x+side*40,-15,239),365+Math.abs(side)*15,
      clamp(p.x+dx,15,209),clamp(p.y+dy,48,275),
      {delay:Math.abs(side)*.045,entry:.58,hold:3.15,exit:.85,hp:8,maxHp:8,
        follow:true,offsetX:dx,offsetY:dy,exitX:112+side*42,rate:.24,damage:4.5});
  });
  if(plane==='f5u')return [-1,1].map((side,i)=>actor('b35',i,112+side*72,382,
    112+side*55,146,{entry:1.05,hold:3.35,exit:1.15,rx:43,ry:15,
      hp:64,maxHp:64,rate:.28,damage:6,contactDamage:45,exitX:112+side*68}));
  if(plane==='ta152')return [actor('a9a10',0,p.x,390,p.x,115,
    {entry:1.08,hold:.08,exit:1.32,exitY:-110,rx:13,ry:34,
      hp:56,maxHp:56,rate:0,damage:0,contactDamage:220})];
  if(plane==='ki84')return [actor('fugaku',0,clamp(p.x,95,129),413,112,157,
    {entry:1.18,hold:3.05,exit:1.45,rx:96,ry:22,
      hp:120,maxHp:120,rate:.2,damage:5,contactDamage:60,exitY:-100})];
  if(plane==='j7w')return [-3,-2,-1,1,2,3].map((side,i)=>{
    const dx=side*22,dy=-45-Math.abs(side)*6;
    return actor('ryusei',i,side<0?-36:260,-35-i*10,
      clamp(p.x+dx,13,211),clamp(p.y+dy,55,270),
      {delay:Math.abs(side)*.055,entry:.64,hold:2.55,exit:.76,hp:7,maxHp:7,
        rx:12,ry:15,follow:true,offsetX:dx,offsetY:dy,exitX:112+side*33,
        rate:.2,damage:4,contactDamage:34});
  });
  const bombers=[-1,0,1].map((side,i)=>actor('mosquito-bomber',i,112+side*165,373+i*18,
    clamp(p.x+side*49,35,189),126+Math.abs(side)*22,
    {delay:i*.08,entry:1.03,hold:1.0,exit:1.15,rx:30,ry:19,
      hp:26,maxHp:26,rate:.34,damage:10,contactDamage:65,exitX:112+side*70}));
  const escorts=[-1.5,-.5,.5,1.5].map((side,i)=>actor('mosquito-escort',i,112+side*48,407+i*9,
    clamp(p.x+side*29,17,207),clamp(p.y-48-Math.abs(side)*7,48,270),
    {delay:.48,entry:.8,hold:2.8,exit:.9,rx:15,ry:13,hp:12,maxHp:12,
      follow:true,offsetX:side*29,offsetY:-48-Math.abs(side)*7,
      rate:.26,damage:5,contactDamage:30,exitX:112+side*52}));
  return [...bombers,...escorts];
}

/** Begin a bomb attack. Initial clearing/brief dodge are followed by local shields. */
export function launchSupport(game){
  if(game.mode!=='playing')return false;
  if(game.supportState&&(game.supports||[]).some(a=>!a.dead))return false;
  const p=game.player;
  if(p.bombs<=0&&!game.settings.unlimitedBombs){
    game.emit('notice',{message:'보유 폭탄이 없습니다'});return false;
  }
  if(!game.settings.unlimitedBombs)p.bombs--;
  const plane=PROFILES[game.selected]?game.selected:'p38',profile=PROFILES[plane];
  game.supports=buildFormation(plane,p);
  const total=Math.max(...game.supports.map(a=>a.delay+a.entry+a.hold+a.exit));
  game.supportState={plane,name:profile.name,age:0,total,flipDuration:profile.flip};
  game.bombTime=total;
  // Only this activation clears the entire screen. Later bullets still spawn.
  const stride=Math.max(1,Math.ceil(game.bullets.length/36));
  for(let i=0;i<game.bullets.length;i+=stride)game.impact?.(game.bullets[i].x,game.bullets[i].y,'cancel');
  game.bullets=[];
  game.effects=game.effects.filter(e=>e.type!=='laser');
  game.flash=Math.max(game.flash||0,.2);game.shake=Math.max(game.shake||0,3.5);
  p.invul=Math.max(p.invul||0,profile.invul);
  p.bombFlip=profile.flip;
  game.audio.play('bomb');game.notify(profile.name,'#ffe79b');
  game.emit('bomb',{support:plane});return true;
}

function closestTarget(a,targets){
  let best=null,distance=Infinity;
  for(const t of targets){
    if(t.dead||t.y>a.y+12||t.y<-30)continue;
    const d=Math.abs(t.x-a.x)+Math.abs(t.y-a.y)*.35;
    if(d<distance){best=t;distance=d;}
  }
  return best;
}

function fireSupport(game,a,targets){
  if(a.rate<=0)return;
  if(a.kind==='b35'){
    const target=closestTarget(a,targets);
    for(const side of [-1,1]){
      const x=a.x+side*21,y=a.y-7;
      const angle=target?Math.atan2(target.y-y,target.x-x):-Math.PI/2;
      game.shot(x,y,Math.cos(angle)*315,Math.sin(angle)*315,a.damage,'laser',
        {special:true,support:true,color:'#79eaff',ttl:1.4,r:2});
    }
  }else if(a.kind==='fugaku'){
    for(const side of [-3,-2,-1,0,1,2,3])game.shot(a.x+side*23,a.y-8,side*5,-290,a.damage,'rocket',
      {special:true,support:true,color:'#ffcf78',ttl:1.5,r:2});
  }else if(a.kind==='mosquito-bomber'){
    for(const side of [-1,1])game.shot(a.x+side*13,a.y-15,side*9,-210,a.damage,'rocket',
      {special:true,support:true,color:'#ffe0a2',ttl:1.8,r:3});
  }else{
    game.shot(a.x-4,a.y-14,0,-310,a.damage,'rocket',
      {special:true,support:true,color:'#ffe5a5',ttl:1.4,r:1.8});
    game.shot(a.x+4,a.y-14,0,-310,a.damage,'rocket',
      {special:true,support:true,color:'#ffe5a5',ttl:1.4,r:1.8});
  }
}

/** Call once per simulated update, with the already-scaled game dt. */
export function updateSupport(game,dt,targets=[]){
  const p=game.player;
  // Root rendering can use bombFlip / .65 as the remaining dodge-flip fraction.
  p.bombFlip=Math.max(0,(p.bombFlip||0)-dt);
  const state=game.supportState;
  if(!state)return;
  state.age+=dt;
  for(const a of game.supports){
    if(a.dead)continue;
    a.previousX=a.x;a.previousY=a.y;
    a.age=state.age-a.delay;a.flash=Math.max(0,a.flash-dt);
    if(a.age<0)continue;
    a.visible=true;
    if(a.age<a.entry){
      a.phase='entry';const t=ease(a.age/a.entry);
      a.x=mix(a.startX,a.targetX,t);a.y=mix(a.startY,a.targetY,t);
      a.bank=a.kind==='ryusei'?(a.startX<a.targetX?.3:-.3)*(1-t):0;
    }else if(a.age<a.entry+a.hold){
      a.phase='station';
      if(a.follow){
        const x=clamp(p.x+a.offsetX,a.rx+2,WIDTH-a.rx-2);
        const y=clamp(p.y+a.offsetY,45,HEIGHT-35);
        const t=Math.min(1,dt*7);
        a.x=mix(a.x,x,t);a.y=mix(a.y,y,t);
        a.bank=clamp((x-a.x)*.015,-.18,.18);
      }else{
        a.x=a.targetX;a.y=a.targetY;
        a.bank=0;
      }
      a.leaveX=a.x;a.leaveY=a.y;
    }else{
      a.phase='exit';
      const t=clamp((a.age-a.entry-a.hold)/a.exit,0,1);
      a.x=mix(a.leaveX??a.targetX,a.exitX,t);
      a.y=mix(a.leaveY??a.targetY,a.exitY,t*t*.35+t*.65);
      a.bank=clamp((a.exitX-(a.leaveX??a.targetX))*.004,-.2,.2);
      if(t>=1){a.dead=true;continue;}
    }
    if(a.y<-55||a.y>HEIGHT+55)continue;
    a.fire-=dt;
    if(a.rate>0&&a.fire<=0&&game.mode==='playing'){
      fireSupport(game,a,targets);a.fire+=a.rate;
    }
    // A support craft damages only enemies it actually overlaps.
    for(const t of targets){
      if(t.dead||t.y<-30||game.mode!=='playing')continue;
      if(((t.x-a.x)/(a.rx+(t.rx||8)))**2+((t.y-a.y)/(a.ry+(t.ry||8)))**2<1)
        game.damageEnemy(t,a.contactDamage*dt,true);
    }
  }
  game.supports=game.supports.filter(a=>!a.dead);
  if(!game.supports.length||state.age>=state.total){
    game.supports=[];game.supportState=null;game.bombTime=0;
  }else game.bombTime=Math.max(0,state.total-state.age);
}

function sweptInside(b,a){
  // Relative swept segment also catches fast bullets and moving support craft.
  const bx=Number.isFinite(b.prevX)?b.prevX:Number.isFinite(b.px)?b.px:b.x;
  const by=Number.isFinite(b.prevY)?b.prevY:Number.isFinite(b.py)?b.py:b.y;
  const rx=a.rx+(b.r||2),ry=a.ry+(b.r||2);
  const x0=(bx-(a.previousX??a.x))/rx,y0=(by-(a.previousY??a.y))/ry;
  const x1=(b.x-a.x)/rx,y1=(b.y-a.y)/ry;
  const dx=x1-x0,dy=y1-y0,d=dx*dx+dy*dy;
  const t=d>0?clamp(-(x0*dx+y0*dy)/d,0,1):0;
  return (x0+dx*t)**2+(y0+dy*t)**2<=1;
}

/** Call after bullet movement and before testing its collision with the player. */
export function supportIntercept(game,bullet){
  if(bullet.dead)return false;
  for(const a of game.supports||[]){
    if(a.dead||!a.visible||a.y<-a.ry||a.y>HEIGHT+a.ry)continue;
    if(!sweptInside(bullet,a))continue;
    bullet.dead=true;
    a.hp-=bullet.r>2.8?2:1;a.flash=.07;
    if(a.hp<=0){
      a.dead=true;game.explosion(a.x,a.y,a.rx>35?22:12,a.rx>35);
    }
    return true;
  }
  return false;
}

/** A hostile vertical beam ends at the first living support's front surface. */
export function supportLaserIntercept(game,e,dt){
  e.blockY=HEIGHT;
  let blocker=null;
  for(const a of game.supports||[]){
    if(a.dead||!a.visible||a.y<=e.y||a.y-a.ry>=HEIGHT)continue;
    const dx=Math.abs(e.x-a.x),rx=a.rx+(e.w||0)/2;
    if(dx>rx)continue;
    const front=Math.max(e.y,a.y-a.ry*Math.sqrt(Math.max(0,1-(dx/rx)**2)));
    if(front<e.blockY){e.blockY=front;blocker=a;}
  }
  if(!blocker)return false;
  blocker.hp-=8*Math.max(0,dt);blocker.flash=.07;
  if(blocker.hp<=0){
    blocker.dead=true;game.explosion(blocker.x,blocker.y,blocker.rx>35?22:12,blocker.rx>35);
  }
  return true;
}

function rect(c,color,x,y,w,h){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
const poly=pixelPolygon;

function smallPlane(c,kind,frame,shadow){
  const ryusei=kind==='ryusei',moss=kind==='mosquito-escort';
  const dark=shadow?'#000000':ryusei?'#10372b':moss?'#534834':'#344b69';
  const mid=shadow?'#000000':ryusei?'#436851':moss?'#b9ad89':'#a9b5be';
  const light=shadow?'#000000':ryusei?'#90ac84':moss?'#ede0ba':'#eef2e7';
  poly(c,dark,[[-3,-16],[3,-16],[5,-3],[15,1],[15,5],[4,3],[3,12],[8,15],[-8,15],[-3,12],[-4,3],[-15,5],[-15,1],[-5,-3]]);
  poly(c,mid,[[-2,-14],[2,-14],[3,-1],[13,2],[13,3],[2,1],[2,12],[-2,12],[-2,1],[-13,3],[-13,2],[-3,-1]]);
  rect(c,light,-1,-14,2,23);rect(c,light,-11,1,22,1);
  rect(c,shadow?'#000000':'#13343e',-2,-8,4,6);
  rect(c,shadow?'#000000':'#b6e4eb',-1,-8,1,3);
  rect(c,dark,-6,12,12,2);
  if(!shadow){
    rect(c,ryusei?'#eab430':'#374777',-13,2,3,2);
    rect(c,ryusei?'#eab430':'#374777',10,2,3,2);
    rect(c,frame%2?'#bbc6bb':'#89938e',-7,-16,15,1);
    if(moss){rect(c,mid,-8,-9,4,16);rect(c,mid,5,-9,4,16);}
  }
}

function flyingWing(c,frame,shadow){
  const dark=shadow?'#000000':'#24333e',mid=shadow?'#000000':'#748994',light=shadow?'#000000':'#cad3cf';
  poly(c,dark,[[0,-19],[12,-9],[43,5],[44,12],[11,9],[5,15],[-5,15],[-11,9],[-44,12],[-43,5],[-12,-9]]);
  poly(c,mid,[[0,-17],[12,-7],[40,6],[40,9],[9,7],[0,12],[-9,7],[-40,9],[-40,6],[-12,-7]]);
  poly(c,light,[[0,-17],[4,-11],[36,5],[31,5],[0,-10],[-31,5],[-36,5],[-4,-11]]);
  for(const x of [-27,-12,12,27]){
    rect(c,dark,x-2,1,5,13);rect(c,mid,x-1,1,2,11);
    if(!shadow)rect(c,frame%2?'#bec7bc':'#71858d',x-5,14,11,1);
  }
  rect(c,shadow?'#000000':'#113c51',-4,-9,8,5);
  if(!shadow){rect(c,'#9bc2c3',-3,-9,2,2);rect(c,'#c2d0ca',-19,1,7,1);rect(c,'#c2d0ca',13,1,7,1);}
}

function rocket(c,frame,shadow){
  const dark=shadow?'#000000':'#263337',mid=shadow?'#000000':'#929e91',light=shadow?'#000000':'#edf0d5';
  poly(c,dark,[[0,-37],[8,-25],[9,13],[16,27],[15,32],[6,27],[-6,27],[-15,32],[-16,27],[-9,13],[-8,-25]]);
  poly(c,mid,[[0,-34],[6,-24],[6,24],[-6,24],[-6,-24]]);
  rect(c,light,-4,-23,3,43);rect(c,dark,-6,-8,12,3);rect(c,dark,-6,14,12,3);
  if(!shadow){
    const h=13+frame%3*4;
    poly(c,'#b82b05',[[-6,26],[6,26],[3,26+h],[-2,33+h],[-4,26+h]]);
    poly(c,'#ffb020',[[-4,26],[4,26],[1,34+h*.6],[-2,34]]);
    rect(c,'#ffffdf',-2,26,4,8);
  }
}

function bomber(c,kind,frame,shadow){
  const large=kind==='fugaku',span=large?98:32,body=large?8:4;
  const dark=shadow?'#000000':large?'#283c36':'#554a36';
  const mid=shadow?'#000000':large?'#748475':'#b9ac88';
  const light=shadow?'#000000':large?'#c4cabb':'#ede4c6';
  const nose=large?-37:-24,tail=large?35:21;
  poly(c,dark,[[-3,nose],[3,nose],[body,-12],[span,1],[span,9],[body,1],[body-2,tail-7],[span*.32,tail],[span*.32,tail+4],[-span*.32,tail+4],[-span*.32,tail],[-body+2,tail-7],[-body,1],[-span,9],[-span,1],[-body,-12]]);
  poly(c,mid,[[-2,nose+3],[2,nose+3],[body-2,-9],[span-4,3],[span-4,6],[body-2,-1],[3,tail+1],[-3,tail+1],[-body+2,-1],[-span+4,6],[-span+4,3],[-body+2,-9]]);
  rect(c,light,-2,nose+4,3,tail-nose-1);
  rect(c,light,-span+8,2,span*2-16,1);
  const engines=large?[-68,-43,-20,20,43,68]:[-16,16];
  for(const x of engines){
    rect(c,dark,x-4,-14,9,24);rect(c,mid,x-3,-13,6,21);rect(c,light,x-2,-13,2,17);
    if(!shadow)rect(c,frame%2?'#d0d6c9':'#84948c',x-8,-15,17,1);
  }
  rect(c,shadow?'#000000':'#173e4a',-body+2,nose+8,body*2-4,6);
  if(!shadow){rect(c,'#99c1b4',-body+3,nose+8,2,3);rect(c,'#aa4c25',-span+12,3,5,2);rect(c,'#aa4c25',span-17,3,5,2);}
}

function silhouette(c,a,frame,shadow){
  if(a.kind==='b35')flyingWing(c,frame,shadow);
  else if(a.kind==='a9a10')rocket(c,frame,shadow);
  else if(a.kind==='fugaku'||a.kind==='mosquito-bomber')bomber(c,a.kind,frame,shadow);
  else smallPlane(c,a.kind,frame,shadow);
}

/** Pure Canvas drawing: no DOM creation, external assets or render-time RNG. */
export function drawSupport(game,ctx){
  const frame=Math.floor((game.drawTime||0)*24)%6;
  for(const a of game.supports||[]){
    if(a.dead||!a.visible||a.y<-110||a.y>HEIGHT+110)continue;
    const size=a.kind==='fugaku'?224:a.kind==='b35'||a.kind==='a9a10'?128:96;
    ctx.save();ctx.globalAlpha=.4;
    drawPixelSprite(ctx,`support-shadow:${a.kind}:${frame}`,c=>silhouette(c,a,frame,true),a.x+4,a.y+8,a.bank||0,{size,steps:64});ctx.restore();
    ctx.save();drawPixelSprite(ctx,`support:${a.kind}:${frame}`,c=>silhouette(c,a,frame,false),a.x,a.y,a.bank||0,{size,steps:64});
    if(a.flash>0){ctx.globalAlpha=.65;rect(ctx,'#fffbd8',a.x-3,a.y-8,6,14);}
    ctx.restore();
    if(game.settings.hitbox){
      ctx.save();ctx.strokeStyle='#ffd867';ctx.lineWidth=.7;
      ctx.beginPath();ctx.ellipse(a.x,a.y,a.rx,a.ry,0,0,Math.PI*2);ctx.stroke();ctx.restore();
    }
  }
}
