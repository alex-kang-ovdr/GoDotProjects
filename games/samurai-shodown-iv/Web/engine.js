export const WIDTH = 320, HEIGHT = 224, FLOOR = 194;
export const MOVES = {
  light: {startup:5,active:4,recovery:14,damage:6,reach:40,stun:16,push:2.0,stop:5,height:'mid'},
  medium:{startup:10,active:5,recovery:22,damage:12,reach:53,stun:23,push:2.8,stop:8,height:'mid'},
  heavy: {startup:20,active:7,recovery:34,damage:27,reach:65,stun:37,push:5,stop:13,height:'mid',knock:true},
  kick: {startup:7,active:5,recovery:15,damage:5,reach:37,stun:17,push:1.8,stop:4,height:'low'},
  chain: {startup:8,active:4,recovery:22,damage:5,reach:44,stun:24,push:0.6,stop:4,height:'mid'},
  special:{startup:14,active:5,recovery:28,damage:15,reach:48,stun:27,push:3.4,stop:9,height:'mid'},
  upper: {startup:7,active:14,recovery:30,damage:19,reach:44,stun:34,push:3.4,stop:9,height:'high',knock:true},
  overhead:{startup:17,active:5,recovery:19,damage:10,reach:42,stun:22,push:2.6,stop:7,height:'overhead'},
  throw: {startup:4,active:3,recovery:30,damage:15,reach:27,stun:37,push:4.8,stop:9,height:'throw',knock:true},
  issen: {startup:8,active:18,recovery:32,damage:38,reach:49,stun:65,push:5.7,stop:18,height:'mid',knock:true},
  link:{startup:5,active:4,recovery:17,damage:7,reach:50,stun:27,push:0.6,stop:5,height:'mid'},
};
export const SPECIAL_NAMES = {haohmaru:['선풍열참','호월참'],ukyo:['거합 베기','츠바메가에시'],nakoruru:['마마하하','레라 무츠베'],genjuro:['삼연살','동패광익인']};
const CHARACTER = {haohmaru:{speed:1.25,jump:4.9,reach:1,damage:1},ukyo:{speed:1.4,jump:4.7,reach:1.07,damage:.94},nakoruru:{speed:1.63,jump:5.3,reach:.82,damage:.88},genjuro:{speed:1.2,jump:4.85,reach:1.04,damage:1.06}};
const FREE = new Set(['idle','walk','crouch','jump']);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const blank=()=>({left:false,right:false,up:false,down:false,guard:false,pressed:[]});
function fighter(id,x,facing,old){return {id,x,y:0,vx:0,vy:0,facing,state:'idle',stateFrame:0,hp:100,healthTrail:100,rage:0,weapon:true,flash:0,wins:old?.wins||0,move:null,connected:false,attackId:0,chain:0,chainWindow:0,combo:0,comboDamage:0,comboTimer:0,rageUsed:old?.rageUsed||false,explosion:0,explosionMax:1,issenUsed:old?.issenUsed||false,invul:0,guarded:false,lastHit:-999,inputs:[],lastDirection:5,hold:blank(),aiWait:0,aiAction:'',dash:0,lastTap:0,lastTapFrame:-99};}
export class Duel {
  constructor({onEvent=()=>{},random=Math.random}={}){
    this.onEvent=onEvent;this.random=random;this.frame=0;this.visualFrame=0;this.status='attract';this.phaseTimer=0;this.timer=60*60;this.round=1;this.stage='shrine';this.mode='arcade';this.difficulty='normal';this.dummy='idle';this.paused=false;this.hitstop=0;this.shake=0;this.flash=0;this.effects=[];this.projectiles=[];this.speed=1;this.winner=-1;this.matchWinner=-1;this.cheats={invincible:false,infiniteRage:false,infiniteTime:false,oneHit:false};this.players=[fighter('haohmaru',85,1),fighter('genjuro',235,-1)];this.lastEvent='';this.totalHits=0;this.attract=false;
  }
  event(type,data={}){this.lastEvent=type;this.onEvent({type,...data});}
  start({p1='haohmaru',p2='genjuro',stage='shrine',mode='arcade',difficulty='normal',dummy='idle'}={}){
    this.config={p1,p2,stage,mode,difficulty,dummy};this.mode=mode;this.stage=stage;this.difficulty=difficulty;this.dummy=dummy;this.paused=false;this.round=1;this.winner=-1;this.matchWinner=-1;this.players=[fighter(p1,85,1),fighter(p2,235,-1)];this.effects=[];this.projectiles=[];this.status=mode==='training'?'fight':'intro';this.phaseTimer=145;this.timer=3600;this.hitstop=0;this.shake=0;this.flash=0;this.event('start');
  }
  restart(){this.start(this.config||{});}
  refill(){for(const p of this.players){p.hp=100;p.healthTrail=100;p.rage=100;p.rageUsed=false;p.issenUsed=false;p.explosion=0;p.state='idle';p.stateFrame=0;p.move=null;p.y=0;p.vy=0;p.invul=0;p.combo=0;p.comboTimer=0;}this.timer=3600;this.hitstop=0;this.projectiles=[];if(this.status==='ko'||this.status==='result'){this.status='fight';this.matchWinner=-1;this.winner=-1;}this.event('refill');}
  resetPositions(){for(let i=0;i<2;i++){const p=this.players[i];p.x=i?235:85;p.y=0;p.vy=0;p.move=null;p.state='idle';p.stateFrame=0;p.vx=0;p.invul=0;}this.projectiles=[];this.hitstop=0;}
  nextRound(){this.round++;this.players=this.players.map((p,i)=>fighter(p.id,i?235:85,i?-1:1,p));this.timer=3600;this.status='intro';this.phaseTimer=145;this.winner=-1;this.effects=[];this.projectiles=[];this.hitstop=0;this.event('round');}
  setState(p,state){p.state=state;p.stateFrame=0;}
  hurtbox(p){return {x:p.x-10,y:FLOOR-p.y-(p.state==='crouch'?40:68),w:20,h:p.state==='crouch'?40:68};}
  hitbox(p){if(!p.move)return null;const m=p.move;if(p.stateFrame<m.startup||p.stateFrame>=m.startup+m.active)return null;const reach=m.reach*CHARACTER[p.id].reach;return {x:p.facing===1?p.x+3:p.x-reach-3,y:FLOOR-p.y-(m.height==='low'?22:m.height==='overhead'?67:58),w:reach,h:m.height==='low'?20:43};}
  recordInput(p,input){
    const h=(input.right?1:0)-(input.left?1:0);const v=(input.down?1:0)-(input.up?1:0);const local=h*p.facing;const dir=v===-1?8+local:v===1?2+local:5+local;
    if(dir!==p.lastDirection){p.inputs.push({dir,frame:this.frame});p.lastDirection=dir;if(h!==0&&v===0){if(p.lastTap===h&&this.frame-p.lastTapFrame<15){p.dash=12;p.vx=h*CHARACTER[p.id].speed*2.7;}p.lastTap=h;p.lastTapFrame=this.frame;}}
    p.inputs=p.inputs.filter(d=>this.frame-d.frame<24);
  }
  command(p,seq){let k=seq.length-1;for(let j=p.inputs.length-1;j>=0;j--){if(p.inputs[j].dir===seq[k])k--;if(k<0){p.inputs=[];return true;}}return false;}
  activate(p,type){
    const opp=this.players[1-this.players.indexOf(p)];
    if(type==='rage'){
      if(p.explosion>0){this.activate(p,'link');return;}
      if(p.rageUsed||p.hp<=0||p.y>0)return;
      p.rageUsed=true;p.rage=0;p.explosion=Math.round(300+(100-p.hp)*3.6);p.explosionMax=p.explosion;p.invul=35;p.move=null;p.chain=0;this.setState(p,'rage');this.flash=10;this.shake=8;
      if(Math.abs(p.x-opp.x)<85){opp.move=null;this.setState(opp,'hit');opp.vx=p.facing*5;opp.stun=22;}
      this.event('rage',{player:this.players.indexOf(p)});return;
    }
    if(type==='issen'&&(!p.explosion||p.issenUsed))return;
    if(type==='link'&&!p.explosion)return;
    const canCancel=p.connected&&p.chainWindow>0&&['light','medium','heavy','chain','link','special'].includes(type);
    if(!FREE.has(p.state)&&!canCancel)return;
    if(type==='evade'){
      if(p.y>0)return;p.invul=19;this.setState(p,'evade');p.move=null;p.vx=p.facing*2;
      if(Math.abs(p.x-opp.x)<44){p.x=clamp(opp.x+p.facing*28,17,303);p.facing*=-1;}
      this.event('evade');return;
    }
    if(type==='throw'&&(p.y>0||opp.y>5))return;
    const base=MOVES[type];if(!base)return;
    p.move={...base,type};p.connected=false;p.attackId++;p.guarded=false;p.vx=0;
    if(canCancel){p.chain++;p.move.startup=Math.max(3,base.startup-5);p.move.damage*=Math.max(.6,1-p.chain*.12);}
    else if(type==='chain'||type==='link')p.chain=1;else p.chain=0;
    p.chainWindow=0;
    if(type==='issen'){p.issenUsed=true;p.move.damage=34+(100-p.hp)*.4;p.invul=25;p.move.reach=54;this.flash=8;this.event('issen');}
    if(type==='special'){
      if(p.id==='ukyo'){p.move.reach=83;p.move.startup=11;p.move.damage=16;}
      if(p.id==='genjuro'){p.move.reach=52;p.move.startup=9;p.move.damage=8;p.chain=1;}
    }
    if(type==='upper'){p.invul=9;p.move.reach=p.id==='ukyo'?58:44;p.vy=4.5;}
    if(type==='overhead')p.vy=2;
    this.setState(p,type==='issen'?'super':type==='chain'||type==='link'?'medium':type==='upper'||type==='overhead'?'special':type);
    if(type!=='issen')this.event(type==='special'||type==='upper'?'special':'slash',{strength:type==='heavy'?1.5:.7});
  }
  ai(p,opp){
    const input=blank();const dist=Math.abs(p.x-opp.x);const toward=opp.x>p.x?'right':'left';const away=toward==='right'?'left':'right';
    if(this.mode==='training'){
      if(this.dummy==='guard'){input[away]=true;input.guard=true;}
      if(this.dummy==='crouch'){input.down=true;input[away]=true;input.guard=true;}
      if(this.dummy==='jump')input.up=p.y===0;
      if(this.dummy!=='cpu')return input;
    }
    const lvl=this.difficulty==='easy'?.45:this.difficulty==='hard'?.87:.65;
    p.aiWait--;
    if(p.state==='guard'){input[away]=true;input.guard=true;input.down=!!p.hold?.down;return input;}
    if(!FREE.has(p.state)){
      if(p.connected&&p.chainWindow>0&&p.chain<3&&this.random()<.16*lvl)input.pressed.push(p.chain===2?'heavy':'medium');return input;
    }
    if(opp.move&&dist<95&&this.random()<lvl*.9){input[away]=true;input.guard=true;if(opp.move.height==='low')input.down=true;return input;}
    if(p.aiWait>0){if(dist>68)input[toward]=true;return input;}
    p.aiWait=Math.round(9+(1-lvl)*25+this.random()*16);
    if(p.hp<30&&!p.rageUsed&&this.random()<.24*lvl){input.pressed.push('rage');return input;}
    if(p.explosion>0&&dist<145&&this.random()<.5){input.pressed.push('issen');return input;}
    if(dist>90){if(this.random()<.27)input.pressed.push('special');else input[toward]=true;if(this.random()<.10)input.up=true;}
    else if(dist>59){input[toward]=true;if(this.random()<.32)input.pressed.push(this.random()<.45?'special':'heavy');}
    else{const roll=this.random();if(dist<27&&roll<.15)input.pressed.push('throw');else if(roll<.27)input.pressed.push('chain');else if(roll<.53)input.pressed.push('light');else if(roll<.75)input.pressed.push('medium');else if(roll<.88)input.pressed.push('heavy');else input.pressed.push('kick');}
    return input;
  }
  controls(p,input){
    p.hold=input;this.recordInput(p,input);
    const attackKeys=input.pressed||[];
    // Original button chords and convenient single-key shortcuts share one command path.
    const a=attackKeys.includes('light'),b=attackKeys.includes('medium'),c=attackKeys.includes('heavy'),d=attackKeys.includes('kick');
    let requests=[...attackKeys];
    if(a&&b&&c)requests=['rage'];else if(b&&c&&d)requests=['issen'];else if(a&&b)requests=['evade'];else if(c&&d)requests=['chain'];else if(b&&c)requests=['overhead'];
    for(let action of requests){
      if(['light','medium','heavy'].includes(action)){
        if(this.command(p,[6,2,3]))action='upper';else if(this.command(p,[2,3,6]))action='special';
      }
      if(action==='heavy'&&Math.abs(p.x-this.players[1-this.players.indexOf(p)].x)<=28&&(input.left||input.right)&&p.y===0)action='throw';
      this.activate(p,action);
    }
    if(!FREE.has(p.state))return;
    if(p.y>0){if(p.state!=='jump')this.setState(p,'jump');return;}
    const h=(input.right?1:0)-(input.left?1:0);
    if(input.up){p.vy=CHARACTER[p.id].jump;p.vx=h*1.4;p.y=.1;this.setState(p,'jump');this.event('evade');return;}
    if(input.down){p.vx=0;if(p.state!=='crouch')this.setState(p,'crouch');return;}
    if(h&&!input.guard){p.vx=h*CHARACTER[p.id].speed*(h===p.facing?1:.72);if(p.dash>0)p.vx*=2.4;if(p.state!=='walk')this.setState(p,'walk');}
    else{p.vx=0;if(p.state!=='idle')this.setState(p,'idle');}
  }
  hit(attacker,defender,move,projectile=false){
    if(defender.invul>0||defender.hp<=0||defender.state==='knockdown')return false;
    const i=this.players.indexOf(defender),relative=attacker.x<defender.x?1:-1;
    const h=defender.hold||blank();const backing=relative===1?h.right:h.left;
    const guardable=move.height!=='throw'&&defender.y<5&&(FREE.has(defender.state)||defender.state==='guard');
    const blocking=guardable&&(backing||h.guard)&&((move.height==='low')?h.down:(move.height==='overhead')?!h.down:true);
    const hitX=defender.x-relative*7,hitY=FLOOR-defender.y-(move.height==='low'?17:45);
    if(blocking){
      defender.move=null;this.setState(defender,'guard');defender.stun=move.type==='heavy'?18:11;defender.vx=relative*(move.push*.7);attacker.guarded=true;
      const chip=projectile?1:0;if(!(i===0&&this.cheats.invincible))defender.hp=Math.max(1,defender.hp-chip);
      this.effects.push({type:'block',x:hitX,y:hitY,t:16,max:16,color:'#8cdbef'});this.hitstop=4;this.event('block');return true;
    }
    let damage=move.damage*CHARACTER[attacker.id].damage*(attacker.rage>=100&&!attacker.rageUsed?1.18:1);
    const isCounter=!!defender.move;
    if(isCounter)damage*=1.12;
    if(this.cheats.oneHit&&i===1)damage=100;
    if(this.cheats.invincible&&i===0)damage=0;
    damage=Math.round(damage);defender.hp=clamp(defender.hp-damage,0,100);
    if(!defender.rageUsed)defender.rage=clamp(defender.rage+damage*1.65,0,100);
    if(!attacker.rageUsed)attacker.rage=clamp(attacker.rage+damage*.35,0,100);
    defender.move=null;defender.stun=move.stun;defender.flash=5;defender.lastHit=this.frame;defender.vx=relative*move.push;defender.vy=move.knock?2.4:0;
    this.setState(defender,move.knock?'knockdown':'hit');defender.chain=0;defender.chainWindow=0;
    attacker.combo=attacker.comboTimer>0?attacker.combo+1:1;attacker.comboDamage=attacker.combo===1?damage:attacker.comboDamage+damage;attacker.comboTimer=75;
    if(attacker.chain>0&&attacker.chain<4)attacker.chainWindow=26;
    this.totalHits++;this.hitstop=move.stop;this.shake=move.knock?7:3;
    this.effects.push({type:move.type==='issen'?'issen':'hit',x:hitX,y:hitY,t:move.knock?25:17,max:move.knock?25:17,color:move.type==='issen'?'#fff4d3':'#ffdb82',facing:relative});
    this.event(move.type==='issen'?'heavy':move.knock?'heavy':'hit',{damage,player:1-i,counter:isCounter});
    if(this.mode==='training'&&defender.hp<=0){defender.hp=1;this.trainingReset=95;}
    return true;
  }
  spawnProjectile(p){
    const hawk=p.id==='nakoruru';this.projectiles.push({x:p.x+p.facing*23,y:hawk?FLOOR-65:FLOOR-25,vx:p.facing*(hawk?3.1:2.05),owner:this.players.indexOf(p),type:hawk?'hawk':'wind',life:160,frame:0,move:{...MOVES.special,damage:hawk?12:15,reach:18}});this.event('special');
  }
  updateFighter(p){
    p.stateFrame++;if(p.flash>0)p.flash--;if(p.invul>0)p.invul--;if(p.dash>0)p.dash--;if(p.comboTimer>0)p.comboTimer--;else{p.combo=0;p.comboDamage=0;}
    if(p.chainWindow>0)p.chainWindow--;
    if(p.explosion>0){p.explosion--;if(p.explosion===0){p.rage=0;this.event('rageEnd');}}
    if(this.cheats.infiniteRage&&p===this.players[0]&&!p.rageUsed)p.rage=100;
    p.healthTrail=Math.max(p.hp,p.healthTrail-.25);
    if(p.move){
      const m=p.move;
      if(m.type==='issen'&&p.stateFrame>=m.startup&&p.stateFrame<m.startup+m.active){p.vx=p.facing*8;this.effects.push({type:'after',x:p.x,y:p.y,id:p.id,facing:p.facing,t:10,max:10});}
      else if(m.type==='special'&&p.id==='genjuro'&&p.stateFrame<=m.startup+8)p.vx=p.facing*2.6;
      else if(m.type==='upper')p.vx=p.facing*.6;
      else if(m.type==='issen')p.vx=0;
      if(m.type==='special'&&['haohmaru','nakoruru'].includes(p.id)&&p.stateFrame===m.startup){this.spawnProjectile(p);p.connected=true;}
      if(p.stateFrame>=m.startup+m.active+m.recovery){if(m.type==='issen')p.explosion=0;p.move=null;p.chainWindow=0;this.setState(p,p.y>0?'jump':'idle');p.vx=0;}
    }else if(['hit','guard','knockdown'].includes(p.state)){
      p.vx*=.88;if(p.stateFrame>=(p.stun||20)){this.setState(p,p.y>0?'jump':'idle');p.invul=8;p.vx=0;}
    }else if(p.state==='evade'){if(p.stateFrame>24){this.setState(p,'idle');p.vx=0;}}
    else if(p.state==='rage'&&p.stateFrame>32)this.setState(p,'idle');
    p.x=clamp(p.x+p.vx,17,303);
    if(p.y>0||p.vy>0){p.y+=p.vy;p.vy-=.23;if(p.y<=0){p.y=0;p.vy=0;if(p.state==='jump'){this.setState(p,'idle');p.vx=0;}}}
  }
  step(input=blank(),force=false){
    this.visualFrame++;
    if(this.paused&&!force)return;
    this.frame++;
    if(this.shake>0)this.shake-=.6;if(this.flash>0)this.flash--;
    this.effects=this.effects.filter(e=>--e.t>0);
    if(this.status==='attract'){for(const p of this.players)p.stateFrame++;return;}
    if(this.status==='intro'){this.phaseTimer--;for(const p of this.players)p.stateFrame++;if(this.phaseTimer===47)this.event('round');if(this.phaseTimer<=0){this.status='fight';this.event('fight');}return;}
    if(this.status==='result')return;
    if(this.status==='ko'){
      this.phaseTimer--;for(const p of this.players){this.updateFighter(p);if(p===this.players[this.winner]&&p.stateFrame>20&&!p.move)this.setState(p,'win');}
      if(this.phaseTimer<=0){if(this.players.some(p=>p.wins>=2)||this.round>=5){this.status='result';this.matchWinner=this.players[0].wins===this.players[1].wins?-1:this.players[0].wins>this.players[1].wins?0:1;this.event('result',{winner:this.matchWinner});}else this.nextRound();}return;
    }
    if(this.hitstop>0){this.hitstop--;return;}
    if(this.mode!=='training'&&!this.cheats.infiniteTime&&!this.players.some(p=>p.explosion>0))this.timer=Math.max(0,this.timer-1);
    const [p1,p2]=this.players;
    if(FREE.has(p1.state))p1.facing=p1.x<p2.x?1:-1;if(FREE.has(p2.state))p2.facing=p2.x<p1.x?1:-1;
    this.controls(p1,input);this.controls(p2,this.ai(p2,p1));
    for(const p of this.players)this.updateFighter(p);
    // Body collision stays separate from weapon collision, and allows a jumping cross-up.
    if(p1.y<35&&p2.y<35&&p1.state!=='evade'&&p2.state!=='evade'&&p1.move?.type!=='issen'&&p2.move?.type!=='issen'){
      const diff=p2.x-p1.x;if(Math.abs(diff)<25){const push=(25-Math.abs(diff))/2;const sign=diff>=0?1:-1;p1.x=clamp(p1.x-push*sign,17,303);p2.x=clamp(p2.x+push*sign,17,303);}
    }
    for(let i=0;i<2;i++){
      const p=this.players[i],opp=this.players[1-i],box=this.hitbox(p),hurt=this.hurtbox(opp);
      if(box&&!p.connected&&box.x<hurt.x+hurt.w&&box.x+box.w>hurt.x&&box.y<hurt.y+hurt.h&&box.y+box.h>hurt.y){if(this.hit(p,opp,p.move)){p.connected=true;}}
    }
    for(const q of this.projectiles){q.x+=q.vx;q.life--;q.frame++;const target=this.players[1-q.owner];if(q.type==='hawk')q.y+=(FLOOR-target.y-42-q.y)*.025;
      if(Math.abs(q.x-target.x)<16&&q.y>FLOOR-target.y-75&&q.y<FLOOR-target.y+2){if(this.hit(this.players[q.owner],target,q.move,true))q.life=0;}
    }
    this.projectiles=this.projectiles.filter(q=>q.life>0&&q.x>-20&&q.x<340);
    if(this.mode==='training'){
      if(this.trainingReset>0&&--this.trainingReset===0){for(const p of this.players){p.hp=100;p.healthTrail=100;}}
      for(const p of this.players)if(p.hp<100&&this.frame-p.lastHit>180&&FREE.has(p.state)){p.hp=Math.min(100,p.hp+.6);}
    }
    if((p1.hp<=0||p2.hp<=0||this.timer<=0)&&this.mode!=='training'){
      this.winner=p1.hp===p2.hp?-1:p1.hp>p2.hp?0:1;if(this.winner>=0)this.players[this.winner].wins++;this.status='ko';this.phaseTimer=155;this.projectiles=[];for(const p of this.players){p.move=null;p.vx=0;}
      this.event('ko',{winner:this.winner,time:this.timer<=0});
    }
  }
  snapshot(){return {frame:this.frame,status:this.status,round:this.round,timer:this.timer,paused:this.paused,mode:this.mode,stage:this.stage,hitstop:this.hitstop,players:this.players.map(p=>({id:p.id,x:p.x,y:p.y,hp:p.hp,rage:p.rage,state:p.state,stateFrame:p.stateFrame,wins:p.wins,combo:p.combo,rageUsed:p.rageUsed,explosion:p.explosion,issenUsed:p.issenUsed,move:p.move?.type||null})),projectiles:this.projectiles.length};}
}
