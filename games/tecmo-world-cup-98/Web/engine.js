/** Standalone fixed-step arcade football simulation. All artwork and rules code are new. */
import { SIM_HZ, MOTION_TIMING, createMotion, advanceMotion, motionLocked } from './motion-state.js';
export { SIM_HZ };
export const FIELD = Object.freeze({ length: 1600, width: 1000, goalWidth: 220 });

export const TEAMS = [
  { id:'korea', name:'대한민국', short:'KOR', primary:'#e42c3b', secondary:'#142750', skill:'HIGH SPEED DRIBBLE', skill2:'SUPER SLIDING', speed:91, shoot:78, defense:78 },
  { id:'brazil', name:'브라질', short:'BRA', primary:'#f6d63f', secondary:'#173eac', skill:'BANANA SHOOT', skill2:'SCISSORS', skill3:'SUPER LIFTING', speed:94, shoot:95, defense:80 },
  { id:'japan', name:'일본', short:'JPN', primary:'#2252d5', secondary:'#f3f4f5', skill:'SUPER THRU PASS', skill2:'SUPER SAVE', speed:82, shoot:78, defense:85 },
  { id:'germany', name:'독일', short:'GER', primary:'#f1f1e9', secondary:'#252a30', skill:'POWER SHOOT', skill2:'POWER TACKLE', speed:80, shoot:96, defense:94 },
  { id:'italy', name:'이탈리아', short:'ITA', primary:'#3474dc', secondary:'#eeeef2', skill:'SUPER THRU PASS', skill2:'SUPER SLIDING', speed:82, shoot:88, defense:96 },
  { id:'argentina', name:'아르헨티나', short:'ARG', primary:'#87cbec', secondary:'#f4f5f1', skill:'HIGH SPEED DRIBBLE', skill2:'DRIVE SHOOT', speed:88, shoot:95, defense:85 },
  { id:'france', name:'프랑스', short:'FRA', primary:'#214dc1', secondary:'#f5f2ec', skill:'SUPER COMBINATION', skill2:'HEEL LIFT', speed:88, shoot:90, defense:90 },
  { id:'england', name:'잉글랜드', short:'ENG', primary:'#f4f4ed', secondary:'#183359', skill:'SUPER COUNTER PASS', skill2:'SUPER DIRECT', speed:86, shoot:90, defense:87 },
  { id:'spain', name:'스페인', short:'ESP', primary:'#d92732', secondary:'#18356d', skill:'HIGH SPEED DRIBBLE', skill2:'POWER TACKLE', speed:88, shoot:88, defense:83 },
  { id:'netherlands', name:'네덜란드', short:'HOL', primary:'#f58428', secondary:'#f4f1e8', skill:'SUPER DIRECT', skill2:'SUPER OVERHEAD', speed:90, shoot:92, defense:86 },
  { id:'nigeria', name:'나이지리아', short:'NGR', primary:'#1f9e54', secondary:'#eaf4ed', skill:'HIGH SPEED DRIBBLE', skill2:'SUPER OVERHEAD', speed:97, shoot:83, defense:78 },
  { id:'usa', name:'미국', short:'USA', primary:'#f4f1e9', secondary:'#2852ad', skill:'SUPER COUNTER PASS', skill2:'POWER TACKLE', speed:84, shoot:81, defense:84 },
  { id:'mexico', name:'멕시코', short:'MEX', primary:'#168b57', secondary:'#f0eeec', skill:'SUPER COMBINATION', skill2:'SUPER SAVE', speed:87, shoot:84, defense:83 },
  { id:'yugoslavia', name:'유고슬라비아', short:'YUG', primary:'#274db7', secondary:'#f1efef', skill:'DRIVE SHOOT', skill2:'HEEL LIFT', speed:83, shoot:88, defense:85 },
  { id:'colombia', name:'콜롬비아', short:'COL', primary:'#ecd332', secondary:'#23438d', skill:'SUPER THRU PASS', skill2:'SCISSORS', speed:88, shoot:86, defense:81 },
  { id:'cameroon', name:'카메룬', short:'CMR', primary:'#16854e', secondary:'#cc2334', skill:'SUPER LIFTING', skill2:'SUPER SAVE', speed:96, shoot:83, defense:80 }
];

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const length = (x, y) => Math.hypot(x, y);
const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y);
const normalize = (x, y) => { const d=Math.hypot(x,y)||1; return { x:x/d, y:y/d }; };
const defaultOptions = { home:'korea', away:'brazil', duration:120, difficulty:'normal', seed:98 };
const formation = [
  [0.045,0.50,'GK'], [0.22,0.16,'DF'], [0.18,0.39,'DF'], [0.18,0.61,'DF'], [0.22,0.84,'DF'],
  [0.39,0.20,'MF'], [0.34,0.43,'MF'], [0.34,0.63,'MF'], [0.39,0.83,'MF'], [0.47,0.38,'FW'], [0.47,0.61,'FW']
];

export class SoccerGame {
  constructor(options={}) {
    this.settings = { ai:true, freezeClock:false, infiniteSuper:true, invincible:false, keeper:true, shotAssist:true, speed:1, playerSpeed:1, ballSpeed:1 };
    this.options = {...defaultOptions};
    this.reset(options);
  }

  random() { let s=this.seed|0; s^=s<<13; s^=s>>>17; s^=s<<5; this.seed=s>>>0; return (this.seed>>>0)/4294967296; }
  attackDirection(team) { return team===0 ? 1 : -1; }
  getPlayer(id) { return this.players.find(p=>p.id===id); }
  get owner() { return this.ball.owner==null ? null : this.getPlayer(this.ball.owner); }

  reset(options={}) {
    this.options={...this.options,...options};
    this.seed=(this.options.seed||98)>>>0;
    this.teams=[TEAMS.find(t=>t.id===this.options.home)||TEAMS[0],TEAMS.find(t=>t.id===this.options.away)||TEAMS[1]];
    this.duration=clamp(Number(this.options.duration)||120,15,3600);
    this.clock=this.duration;
    this.elapsed=0;
    this.score=[0,0];
    this.super=[100,100];
    this.shotCharge=0;
    this.phase='ready'; this.phaseTime=0; this.message='PRESS START';
    this.messageTime=0; this.events=[]; this.lastEvent=null;this.effects=[];
    this.oneTwo=null;this.combination=null;this.lastPass=null;
    this.stats={shots:[0,0],passes:[0,0],tackles:[0,0],saves:[0,0],possession:[0,0],corners:[0,0]};
    this.inputs={x:0,y:0}; this._lastButtons={}; this._aiTick=0;
    this.difficulty=this.options.difficulty;
    this.restartInfo=null; this.goalTeam=null; this.lastGoal=null; this.setPieceTaker=null;
    this.players=[];
    for(let team=0;team<2;team++) {
      formation.forEach(([fx,fy,role],i)=>{
        const x=(team===0?fx:1-fx)*FIELD.length,y=fy*FIELD.width;
        this.players.push({id:team*11+i,team,number:i+1,role,x,y,vx:0,vy:0,dirX:team===0?1:-1,dirY:0,
          homeX:x,homeY:y,anim:'idle',animTime:0,actionTime:0,stamina:100,aiCooldown:0.2+this.random(),
          stun:0,dash:0,skillTime:0,skillType:'',lastTackle:0,targetX:x,targetY:y,skin:i%3===0?'#af7554':'#e2b08a',
          motion:createMotion(role==='GK'?'keeperReady':'idle'),pendingAction:null,dashPushCooldown:0,chaseBallTime:0,diveDirection:0});
      });
    }
    this.ball={x:800,y:500,z:0,vx:0,vy:0,vz:0,owner:null,lastTouch:0,trail:[],special:'',specialTime:0,pickupDelay:0,ignorePlayer:null,shot:false,shotTeam:null};
    this.controlled=10;
    this._placeKickoff(0);
    this.emit('ready',`${this.teams[0].name} · ${this.teams[1].name}`);
    return this;
  }

  emit(type,text,extra={}) {
    const event={time:this.elapsed,type,text,...extra};
    this.events.unshift(event); if(this.events.length>80)this.events.length=80;
    this.lastEvent=event;
    if(typeof this.onEvent==='function')this.onEvent(event);
  }

  effect(type,p,duration=0.6,extra={}) {
    this.effects.push({type,x:p.x,y:p.y,z:p.z||0,age:0,duration,team:p.team??this.ball.lastTouch,...extra});
    if(this.effects.length>64)this.effects.shift();
  }

  _setMotion(p,name) {
    p.motion=createMotion(name);p.anim=name;p.animTime=0;
    p.actionTime=p.motion.loop?0:p.motion.duration;
    return p.motion;
  }

  _queueAction(p,name,data={}) {
    if(p.stun>0||motionLocked(p)||p.pendingAction)return false;
    const requiresOwner=data.requiresOwner??['shoot','pass','scissors','heelLift'].includes(data.kind);
    if(requiresOwner&&this.ball.owner!==p.id)return false;
    this._setMotion(p,name);
    p.pendingAction={...data,requiresOwner,createdAt:this.elapsed,
      userInitiated:data.userInitiated??(p.team===0&&p.id===this.controlled),aimX:this.inputs.x,aimY:this.inputs.y};
    if(!['slide','tackle','keeperDive'].includes(name)){p.vx*=0.2;p.vy*=0.2;}
    p.aiCooldown=Math.max(p.aiCooldown,p.motion.duration+0.12);
    return true;
  }

  _cancelAction(p,reason='cancelled') {
    if(!p.pendingAction)return;
    p.pendingAction=null;this._setMotion(p,p.role==='GK'?'keeperReady':'idle');
    this.emit('cancel',`${this.teams[p.team].short} #${p.number} 동작 취소`,{player:p.id,reason});
  }

  _knockDown(p,dx=0,dy=0,power=1) {
    p.pendingAction=null;p.dash=0;p.skillTime=0;p.skillType='';
    this._setMotion(p,'fall');p.stun=(MOTION_TIMING.fall.total+MOTION_TIMING.getup.total)/SIM_HZ;
    p.vx=dx*power*115;p.vy=dy*power*115;
    this.effect('impact',p,0.4,{radius:35*power});
  }

  _tickMotions(dt,allowContacts=true) {
    for(const effect of this.effects)effect.age+=dt;
    this.effects=this.effects.filter(e=>e.age<e.duration);
    if(this.oneTwo&&this.elapsed>this.oneTwo.expires)this.oneTwo=null;
    if(this.combination&&this.elapsed>this.combination.expires)this.combination=null;
    for(const p of this.players) {
      const queued=p.pendingAction;
      if(queued&&queued.requiresOwner&&this.ball.owner!==p.id){this._cancelAction(p,'possession lost');}
      else if(queued&&!this.settings.ai&&p.role!=='GK'&&!queued.userInitiated){this._cancelAction(p,'AI disabled');}
      if(!p.motion)p.motion=createMotion(p.role==='GK'?'keeperReady':'idle');
      const state=advanceMotion(p.motion,dt);p.animTime=p.motion.elapsed;
      p.actionTime=p.motion.loop?0:Math.max(0,p.motion.duration-p.motion.elapsed);
      if(state.contact&&allowContacts&&p.pendingAction) {
        const action=p.pendingAction;p.pendingAction=null;
        this._performContact(p,action);
      }
      if(state.finished) {
        if(p.motion.name==='fall'){this._setMotion(p,'getup');continue;}
        if(p.motion.name==='getup')p.stun=0;
        if(p.role==='GK'&&this.ball.owner===p.id){this._setMotion(p,'keeperReady');p.aiCooldown=Math.max(p.aiCooldown,0.2);}
      }
    }
  }

  _performContact(p,a) {
    if(a.requiresOwner&&this.ball.owner!==p.id)return;
    if(a.kind==='shoot') {
      if(!a.requiresOwner&&(distance(p,this.ball)>120||this.ball.z>175||this.ball.owner!=null))return;
      this._shootNow(p,a.power,a.type,a);
    } else if(a.kind==='pass')this._passNow(p,a.lob,a.options||{});
    else if(a.kind==='tackle')this._tackleNow(p,a.slide,a.superMove,a.powerTackle);
    else if(a.kind==='scissors') {
      this.effect('scissors',p,0.85,{radius:130});this.effect('flame',p,0.7,{radius:115});
      for(const q of this.players)if(q.team!==p.team&&q.role!=='GK'&&distance(p,q)<135) {
        const away=normalize(q.x-p.x,q.y-p.y);this._knockDown(q,away.x,away.y,1.6);
      }
      this.ball.z=13;p.skillTime=0.55;p.skillType='scissors';
    } else if(a.kind==='heelLift') {
      this._launch(p,p.dirX*235,p.dirY*235,255,{special:'rainbow'});
      p.skillType='heel';p.skillTime=1.6;p.chaseBallTime=1.4;p.dash=0.8;
      this.effect('rainbow',p,1.15,{radius:75});
    } else if(a.kind==='keeperContact')this._resolveKeeperContact(p);
    this.emit('contact',`${this.teams[p.team].short} #${p.number} ${p.motion.name} 접촉`,
      {player:p.id,motion:p.motion.name,frame:p.motion.frame,contactFrame:p.motion.contactFrame});
  }

  _syncLocomotion(p) {
    if(motionLocked(p))return;
    let name=p.role==='GK'?'keeperReady':'idle';
    if(this.phase==='goal'&&p.team===this.goalTeam)name='celebrate';
    else if(p.skillType==='lifting'&&p.skillTime>0&&this.ball.owner===p.id)name='lifting';
    else if(length(p.vx,p.vy)>14)name=p.dash>0||p.sprinting?'dash':this.ball.owner===p.id?'dribble':'run';
    if(p.motion?.name!==name)this._setMotion(p,name);
    p.anim=name;
  }

  _startDash(p,duration=0.75,superMove=false) {
    if(motionLocked(p))return false;
    p.dash=duration;p.skillTime=duration;p.skillType='dash';p.chaseBallTime=duration;
    this._setMotion(p,'dash');
    if(this.ball.owner===p.id)this._pushDashBall(p,superMove);
    else this.effect('dust',p,0.4,{radius:25});
    return true;
  }

  _pushDashBall(p,superMove=false) {
    if(this.ball.owner!==p.id||p.dashPushCooldown>0)return;
    const d=normalize(this.inputs.x||p.dirX,this.inputs.y||p.dirY);
    p.dirX=d.x;p.dirY=d.y;
    this._launch(p,d.x*(superMove?480:350),d.y*(superMove?480:350),18,{special:'dash'});
    this.ball.pickupDelay=0.22;this.ball.dashOwner=p.id;p.dashPushCooldown=0.4;p.chaseBallTime=0.85;
    this.effect('dust',p,0.5,{radius:superMove?55:30,dx:d.x,dy:d.y});
  }

  _oneTwo(p) {
    if(p.pendingAction?.kind==='pass'){p.pendingAction.options={...p.pendingAction.options,oneTwo:true};return true;}
    const last=this.lastPass;
    if(last&&last.team===p.team&&this.elapsed-last.time<1.4) {
      this.oneTwo={team:p.team,origin:last.from,receiver:last.to,stage:'outbound',expires:this.elapsed+5};
      this.controlled=last.from;
      const receiver=this.getPlayer(last.to);
      if(this.ball.owner===receiver.id)this._onReceive(receiver);
      this.emit('oneTwo','ONE TWO',{team:p.team});return true;
    }
    if(this.ball.owner===p.id)return this._pass(p,false,{oneTwo:true,userInitiated:true});
    return false;
  }

  _onReceive(p) {
    if(this.oneTwo) {
      const plan=this.oneTwo;
      if(p.team!==plan.team){this.oneTwo=null;return;}
      if(plan.stage==='outbound'&&p.id===plan.receiver) {
        const origin=this.getPlayer(plan.origin);plan.stage='return';
        this._setMotion(p,'idle');
        this._pass(p,false,{targetId:origin.id,userInitiated:true,oneTwoReturn:true,speed:570});
        if(p.team===0)this.controlled=origin.id;
      } else if(plan.stage==='return'&&p.id===plan.origin) {
        this.oneTwo=null;this.emit('oneTwo','원투 패스 완료',{team:p.team});
      }
    }
    if(this.combination) {
      const plan=this.combination;
      if(p.team!==plan.team){this.combination=null;return;}
      const expected=plan.route[plan.leg];
      if(p.id===expected&&plan.leg<plan.route.length-1) {
        plan.leg++;this._setMotion(p,'idle');
        this._pass(p,plan.leg===2,{targetId:plan.route[plan.leg],userInitiated:true,special:'combination',speed:plan.leg===2?760:590});
      } else if(plan.leg===plan.route.length-1&&p.id===expected){this.combination=null;this.emit('combination','SUPER COMBINATION 완료',{team:p.team});}
    }
  }

  start() {
    if(this.phase==='finished')this.reset();
    if(this.phase==='ready') {this.phase='kickoff';this.phaseTime=1.2;this.message='KICK OFF';this.emit('kickoff','킥오프');}
    return this;
  }

  _placeKickoff(team) {
    this.oneTwo=null;this.combination=null;this.lastPass=null;
    for(const p of this.players) {
      p.x=p.homeX; p.y=p.homeY; p.vx=0; p.vy=0; p.stun=0; p.dash=0; p.skillTime=0;
      p.pendingAction=null;p.dashPushCooldown=0;p.chaseBallTime=0;
      this._setMotion(p,p.role==='GK'?'keeperReady':'idle');p.wallFrozen=false;p.aiCooldown=0.3+this.random()*0.8;
    }
    const holder=this.players[team*11+10];
    holder.x=800-this.attackDirection(team)*22;holder.y=500;
    const receiver=this.players[team*11+9];receiver.x=800-this.attackDirection(team)*65;receiver.y=575;
    this.controlled=team===0?holder.id:9;
    this._giveBall(holder);
    this.ball.trail=[];this.ball.special='';this.ball.specialTime=0;this.ball.shot=false;
    this.ball.lastTouch=team;
    this.restartInfo=null;this.setPieceTaker=null;
  }

  _giveBall(p) {
    const previous=this.owner;
    if(previous&&previous.id!==p.id&&previous.pendingAction?.requiresOwner)this._cancelAction(previous,'possession lost');
    this.ball.owner=p.id;this.ball.lastTouch=p.team;
    this.ball.vx=this.ball.vy=this.ball.vz=0;this.ball.z=0;
    this.ball.shot=false;this.ball.shotTeam=null;this.ball.pickupDelay=0;
    this.ball.special='';this.ball.specialTime=0;this.ball.ignorePlayer=null;
    if(p.team===0)this.controlled=p.id;
    this._attachBall();
    this._onReceive(p);
  }

  _attachBall() {
    const p=this.owner;if(!p)return;
    const bounce=p.skillType==='lifting'&&p.skillTime>0;
    const forward=p.role==='GK'?11:16+Math.sin(p.motion.elapsed*14)*3;
    this.ball.x=p.x+p.dirX*forward;this.ball.y=p.y+p.dirY*forward;
    this.ball.z=p.role==='GK'?51:bounce?18+Math.abs(Math.sin(p.motion.elapsed*SIM_HZ/36*Math.PI))*65:Math.abs(Math.sin(p.motion.elapsed*12))*3;
    if(p.pendingAction?.kind==='shoot'&&['direct','overhead'].includes(p.pendingAction.type)) {
      const progress=clamp(p.motion.frame/Math.max(1,p.motion.contactFrame),0,1);
      this.ball.z=8+Math.sin(progress*Math.PI/2)*(p.pendingAction.type==='direct'?78:66);
    }
  }

  action(name, options={}) {
    if(name==='start'){this.start();return true;}
    if(this.phase!=='playing')return false;
    const p=this.getPlayer(this.controlled);if(!p||p.stun>0)return false;
    const own=this.ball.owner===p.id;
    if(name==='switch'){this.switchPlayer();return true;}
    if(name==='oneTwo')return this._oneTwo(p);
    if(motionLocked(p))return false;
    if(name==='shoot') {
      if(own)return this._shoot(p,clamp(Number(options.power)||0.6,0.1,1));
      if(this.ball.owner==null&&distance(p,this.ball)<110&&this.ball.z<155) {
        const aerial=this.ball.z>92?'header':p.dirX*this.attackDirection(p.team)<-0.2?'overhead':'volley';
        return this._shoot(p,0.8,aerial);
      }
      return this._tackle(p,true);
    }
    if(name==='pass') {
      if(own)return this._pass(p,false);
      return this._tackle(p,false);
    }
    if(name==='lob') {if(own)return this._pass(p,true);this.switchPlayer();return true;}
    if(name==='tackle')return this._tackle(p,!!options.slide);
    if(name==='special'||name==='special2'||name==='special3')return this._special(p,name==='special2',name==='special3');
    if(name==='dash')return this._startDash(p);
    if(['header','volley','overhead'].includes(name))return this._shoot(p,0.85,name);
    if(name==='lift'&&own){p.skillTime=36/SIM_HZ;p.skillType='lifting';this._setMotion(p,'lifting');return true;}
    return false;
  }

  switchPlayer() {
    const target=this.owner&&this.owner.team===1?this.owner:this.ball;
    const choices=this.players.filter(p=>p.team===0&&p.role!=='GK'&&p.stun<=0).sort((a,b)=>distance(a,target)-distance(b,target));
    if(choices.length) {
      let next=choices[0];
      if(next.id===this.controlled&&choices.length>1)next=choices[1];
      this.controlled=next.id;
    }
  }

  _special(p,second=false,third=false) {
    if(motionLocked(p)||p.skillTime>0.18)return false;
    const nation=this.teams[p.team],skill=third?nation.skill3:second?nation.skill2:nation.skill;
    if(!skill)return false;
    const own=this.ball.owner===p.id;
    let used=false;
    if(skill==='SUPER SAVE') {
      if(!this.settings.keeper)return false;
      const keeper=this.players[p.team*11];keeper.skillTime=2.6;keeper.skillType='save';keeper.reactionDelay=0;
      this.effect('save',keeper,0.5,{radius:90});used=true;
    } else if(skill==='SUPER SLIDING'||skill==='POWER TACKLE') {
      if(own)return false;
      used=this._tackle(p,skill==='SUPER SLIDING',true,skill==='POWER TACKLE');
    } else {
      if(!own&&!(skill==='SUPER OVERHEAD'&&this.ball.owner==null&&distance(p,this.ball)<110))return false;
      if(skill==='HIGH SPEED DRIBBLE')used=this._startDash(p,1.15,true);
      else if(skill==='SUPER LIFTING') {
        p.skillTime=108/SIM_HZ;p.skillType='lifting';p.liftingCycles=3;
        this._setMotion(p,'lifting');this.effect('contact',p,0.4,{z:18,radius:25});used=true;
      } else if(skill==='HEEL LIFT')used=this._queueAction(p,'heelLift',{kind:'heelLift'});
      else if(skill==='SCISSORS')used=this._queueAction(p,'scissors',{kind:'scissors'});
      else if(skill==='SUPER THRU PASS')used=this._pass(p,false,{through:true,special:'through',speed:720});
      else if(skill==='SUPER COUNTER PASS')used=this._pass(p,true,{counter:true,special:'counter',speed:850});
      else if(skill==='SUPER COMBINATION') {
        const mates=this.players.filter(q=>q.team===p.team&&q.role!=='GK'&&q.id!==p.id)
          .sort((a,b)=>distance(a,p)-distance(b,p));
        const first=mates.find(q=>distance(q,p)>60),secondMate=mates.find(q=>q.id!==first?.id&&distance(q,p)>70);
        if(first&&secondMate){this.combination={team:p.team,route:[first.id,secondMate.id,p.id],leg:0,expires:this.elapsed+9};used=this._pass(p,false,{targetId:first.id,special:'combination',speed:590,userInitiated:true});if(!used)this.combination=null;}
      } else if(skill==='SUPER DIRECT')used=this._shoot(p,1,'direct');
      else if(skill==='SUPER OVERHEAD')used=this._shoot(p,1,'overhead');
      else used=this._shoot(p,1,skill==='BANANA SHOOT'?'banana':skill==='DRIVE SHOOT'?'drive':'power');
    }
    if(used){this.message=skill;this.messageTime=1.4;this.emit('special',skill,{team:p.team});}
    return used;
  }

  _launch(p,vx,vy,vz,{special='',shot=false}={}) {
    const b=this.ball;
    b.owner=null;b.lastTouch=p.team;b.vx=vx*this.settings.ballSpeed;b.vy=vy*this.settings.ballSpeed;b.vz=vz;b.speedScale=this.settings.ballSpeed;
    b.z=Math.max(4,b.z);b.pickupDelay=0.24;b.ignorePlayer=p.id;b.special=special;b.specialTime=special?1.8:0;
    b.shot=shot;b.shotTeam=shot?p.team:null;b.shotSerial=(b.shotSerial||0)+(shot?1:0);b.originX=b.x;b.originY=b.y;b.trail=[];
    p.aiCooldown=Math.max(p.aiCooldown,0.8);
  }

  _shoot(p,power=0.6,type='') {
    const own=this.ball.owner===p.id;
    if(!own&&(this.ball.owner!=null||distance(p,this.ball)>120||this.ball.z>175))return false;
    if(!type&&p.skillType==='lifting')type=this.ball.z>60?'header':'volley';
    const clip=type==='direct'||type==='header'?'header':type==='overhead'?'overhead':type==='volley'?'volley':'kick';
    if(motionLocked(p))return false;
    if(own){const aim=normalize(this.attackDirection(p.team),this.inputs.y*0.3);p.dirX=aim.x;p.dirY=aim.y;}
    return this._queueAction(p,clip,{kind:'shoot',power,type,requiresOwner:own});
  }

  _shootNow(p,power=0.6,type='',options={}) {
    const b=this.ball;
    if(b.owner!==p.id){b.x=p.x+p.dirX*13;b.y=p.y+p.dirY*13;}
    const dir=this.attackDirection(p.team),targetX=dir>0?FIELD.length+22:-22;
    const aimX=options.aimX??this.inputs.x,aimY=options.aimY??this.inputs.y;
    let targetY=500;
    if(p.team===0&&this.settings.shotAssist) {
      targetY=500+clamp(aimY||0,-1,1)*82;
      if(Math.abs(aimY||0)<0.1)targetY=500+(p.y<500?-1:1)*(54+this.random()*44);
    } else if(p.team===0&&!this.settings.shotAssist) {
      const x=aimX||dir,y=aimY||0;
      targetY=b.y+(targetX-b.x)*y/(Math.abs(x)<0.15?dir*0.15:x);
    } else targetY=500+(this.random()-0.5)*172;
    const isSpecial=['power','banana','drive','direct','overhead'].includes(type);
    if(!isSpecial)targetY+=((this.random()-0.5)*(100-this.teams[p.team].shoot)*1.1);
    const d=normalize(targetX-b.x,targetY-b.y);
    const speed=isSpecial?1110:650+power*360;
    const travel=Math.abs(targetX-b.x)/(Math.abs(d.x)*speed||speed);
    let vz=clamp(travel*112,48,210);
    if(this.setPieceTaker===p.id&&!isSpecial)vz=150+power*45;
    if(type==='power')vz=12;
    if(type==='drive')vz=210;
    if(type==='direct'||type==='header'){b.z=86;vz=-28;}
    if(type==='overhead'){b.z=74;vz=28;}
    if(type==='volley'){b.z=Math.min(70,Math.max(24,b.z));vz=40;}
    this._launch(p,d.x*speed,d.y*speed,vz,{special:type,shot:true});
    if(type==='banana'){
      const flight=Math.max(0.1,Math.abs((targetX-b.x)/(b.vx||1)));
      b.curve=(b.y>500?1:-1)*900;b.vy=(targetY-b.y)/flight-b.curve*flight*0.5;
    }
    if(type==='drive'){b.driveTargetX=targetX;b.driveDropTriggered=false;}
    this.effect(isSpecial?type:'kick',b,0.6,{team:p.team,radius:isSpecial?65:30,dx:d.x,dy:d.y});
    this.stats.shots[p.team]++;
    this.emit('shot',`${this.teams[p.team].short} #${p.number} ${isSpecial?'스페셜 슛':'슛'}`,{team:p.team,power});
  }

  _choosePassTarget(p,lob=false,options={}) {
    if(options.targetId!=null){const explicit=this.getPlayer(options.targetId);return explicit?.team===p.team&&explicit.id!==p.id?explicit:null;}
    const dir=this.attackDirection(p.team),input=normalize(this.inputs.x||dir,this.inputs.y||0);
    let mates=this.players.filter(t=>t.team===p.team&&t.id!==p.id&&t.role!=='GK'&&t.stun<=0);
    if(!mates.length)return false;
    let best=null,bestScore=-Infinity;
    for(const t of mates) {
      const dx=t.x-p.x,dy=t.y-p.y,d=length(dx,dy);if(d<38)continue;
      const dot=p.team===0?(dx*input.x+dy*input.y)/d:dx*dir/d;
      const ahead=dx*dir;
      const pressure=Math.min(...this.players.filter(q=>q.team!==p.team).map(q=>distance(q,t)));
      const ideal=lob?480:260;
      const score=dot*220-Math.abs(d-ideal)*0.22+clamp(pressure,0,180)*0.4+ahead*(options.counter?0.8:options.through?0.4:0.08);
      if(score>bestScore){best=t;bestScore=score;}
    }
    return best;
  }

  _pass(p,lob=false,options={}) {
    if(this.ball.owner!==p.id||motionLocked(p))return false;
    const target=this._choosePassTarget(p,lob,options);if(!target)return false;
    const aim=normalize(target.x-p.x,target.y-p.y);p.dirX=aim.x;p.dirY=aim.y;
    return this._queueAction(p,p.role==='GK'?'keeperThrow':p.skillType==='lifting'&&this.ball.z>45?'header':lob?'lob':'pass',
      {kind:'pass',lob,options:{...options,targetId:target.id},userInitiated:options.userInitiated});
  }

  _passNow(p,lob=false,options={}) {
    const best=this._choosePassTarget(p,lob,options);if(!best)return false;
    const dir=this.attackDirection(p.team);
    let speed=options.speed||(lob?570:460),lead=0.25;
    if(options.oneTwoReturn) {
      const rx=best.x-this.ball.x,ry=best.y-this.ball.y;
      const a=best.vx*best.vx+best.vy*best.vy-speed*speed,b=2*(rx*best.vx+ry*best.vy),c=rx*rx+ry*ry;
      const discriminant=b*b-4*a*c;
      if(discriminant>=0&&Math.abs(a)>1){const roots=[(-b+Math.sqrt(discriminant))/(2*a),(-b-Math.sqrt(discriminant))/(2*a)].filter(t=>t>0);if(roots.length)lead=clamp(Math.min(...roots)+0.025,0,2.5);}
    }
    const targetX=clamp(best.x+best.vx*lead+(options.through?dir*155:0),25,1575),targetY=clamp(best.y+best.vy*lead,25,975);
    const d=normalize(targetX-this.ball.x,targetY-this.ball.y),dist=length(targetX-this.ball.x,targetY-this.ball.y);
    let travel=dist/speed;
    if(lob){travel=clamp(travel,options.counter?1.05:0.8,2.25);speed=dist/travel;}
    const vz=lob?120*travel+(4-this.ball.z)/travel:options.through?12:options.oneTwoReturn?clamp(travel*120,22,170):clamp(travel*100,22,90);
    this._launch(p,d.x*speed,d.y*speed,vz,{special:options.special||''});
    this.ball.passTarget=best.id;this.ball.pickupDelay=0.15;
    this.stats.passes[p.team]++;
    if(p.team===0)this.controlled=best.id;
    this.lastPass={from:p.id,to:best.id,time:this.elapsed,team:p.team};
    if(options.oneTwo){this.oneTwo={team:p.team,origin:p.id,receiver:best.id,stage:'outbound',expires:this.elapsed+5};if(p.team===0)this.controlled=p.id;this.emit('oneTwo','ONE TWO',{team:p.team});}
    if(options.oneTwoReturn&&p.team===0)this.controlled=best.id;
    if(options.through){best.targetX=targetX;best.targetY=targetY;best.chaseBallTime=1.1;}
    this.effect(options.special||'contact',this.ball,0.5,{team:p.team,radius:options.special?55:22,dx:d.x,dy:d.y});
    this.emit('pass',`${this.teams[p.team].short} #${p.number} → #${best.number} ${lob?'로빙 패스':'패스'}`,{team:p.team});
    return true;
  }

  _tackle(p,slide=false,superSlide=false,powerTackle=false) {
    if(this.ball.owner===p.id||motionLocked(p))return false;
    const carrier=this.owner;
    const target=carrier&&carrier.team!==p.team?carrier:this.ball;
    const d=normalize(target.x-p.x,target.y-p.y);
    if(distance(p,target)<140||superSlide){p.dirX=d.x;p.dirY=d.y;}
    const queued=this._queueAction(p,slide?'slide':'tackle',{kind:'tackle',slide,superMove:superSlide,powerTackle,requiresOwner:false});
    if(!queued)return false;
    if(slide){p.vx=p.dirX*(superSlide?560:360)*this.settings.playerSpeed;p.vy=p.dirY*(superSlide?560:360)*this.settings.playerSpeed;}
    else if(powerTackle){p.vx=p.dirX*300*this.settings.playerSpeed;p.vy=p.dirY*300*this.settings.playerSpeed;}
    p.skillType=powerTackle?'powerTackle':superSlide?'slide':'';
    p.skillTime=superSlide?p.motion.duration:0;
    return true;
  }

  _tackleNow(p,slide=false,superSlide=false,powerTackle=false) {
    const carrier=this.owner;
    this.stats.tackles[p.team]++;
    this.effect(slide?'dust':'impact',p,0.5,{radius:superSlide?75:30});
    if(carrier&&carrier.team!==p.team&&distance(p,carrier)<(superSlide?115:slide?84:60)) {
      if(this.settings.invincible&&carrier.team===0)return false;
      if(carrier.skillType==='lifting'&&carrier.skillTime>0&&!superSlide&&this.random()<0.5)return false;
      if(slide||powerTackle)this._knockDown(carrier,p.dirX,p.dirY,powerTackle?1.8:1);
      else {carrier.pendingAction=null;carrier.stun=0.26;this._setMotion(carrier,'tackle');}
      this._giveBall(p);
      this.emit('tackle',`${this.teams[p.team].short} 태클 성공`,{team:p.team});
      return true;
    }
    return true;
  }

  update(dt,input={}) {
    dt=clamp(Number(dt)||0,0,0.05);if(!dt)return;
    this.inputs={x:clamp(input.x||0,-1,1),y:clamp(input.y||0,-1,1),sprint:!!input.sprint};
    for(const key of ['shoot','pass','special','special2','special3','switch','lob','oneTwo']) {
      if(input[key]&&!this._lastButtons[key])this.action(key);
      this._lastButtons[key]=!!input[key];
    }
    this.elapsed+=dt;
    this._tickMotions(dt,this.phase==='playing');
    if(this.messageTime>0){this.messageTime-=dt;if(this.messageTime<=0&&this.phase==='playing')this.message='';}
    if(this.phase==='ready'||this.phase==='finished')return;
    if(this.phase!=='playing') {
      this.phaseTime-=dt;
      if(this.phase==='goal')this._animateGoal(dt);
      if(this.phaseTime<=0) {
        if(this.phase==='goal') {
          if(this.clock<=0){this._finish();return;}
          this._placeKickoff(1-this.goalTeam);this.phase='kickoff';this.phaseTime=1.15;this.message='KICK OFF';
        } else if(this.phase==='restart') {
          this._executeRestart();
        } else {this.phase='playing';this.message='';}
      }
      return;
    }
    if(!this.settings.freezeClock){this.clock=Math.max(0,this.clock-dt);if(this.clock<=0){this._finish();return;}}
    for(let t=0;t<2;t++)this.super[t]=this.settings.infiniteSuper?100:Math.min(100,this.super[t]+dt*5);
    const own=this.owner;if(own)this.stats.possession[own.team]+=dt;
    this._aiTick-=dt;
    if(this._aiTick<=0){this._aiTick=0.12;this._planAI();}
    this._updatePlayers(dt);
    this._updateBall(dt);
  }

  _planAI() {
    if(!this.settings.ai)return;
    const carrier=this.owner,b=this.ball;
    for(let team=0;team<2;team++) {
      const dir=this.attackDirection(team),hasBall=carrier?.team===team;
      const fieldPlayers=this.players.filter(p=>p.team===team&&p.role!=='GK');
      const nearest=[...fieldPlayers].sort((a,c)=>distance(a,b)-distance(c,b));
      const chasers=new Set(nearest.slice(0,carrier?2:2).map(p=>p.id));
      for(const p of fieldPlayers) {
        if(p.id===this.controlled&&team===0)continue;
        if(p.wallFrozen||motionLocked(p)||p.pendingAction)continue;
        if(carrier?.id===p.id) {
          const targetGoal=dir>0?1560:40;
          const shootingDistance=Math.abs(targetGoal-p.x);
          const pressure=this.players.filter(q=>q.team!==team&&q.role!=='GK').reduce((a,q)=>Math.min(a,distance(p,q)),1000);
          p.targetX=targetGoal;p.targetY=clamp(500+(p.homeY-500)*0.2,405,595);
          if(p.aiCooldown<=0) {
            const difficulty=this.difficulty==='hard'?1.1:this.difficulty==='easy'?0.7:1;
            if(shootingDistance<360*difficulty&&Math.abs(p.y-500)<275) {
              if(team===1&&this.random()<0.12&&this.teams[team].skill.includes('SHOOT'))this._special(p,false);
              else this._shoot(p,0.75);
              p.aiCooldown=1.1;
            } else if(pressure<105&&this.random()<0.55||this.random()<0.012) {
              this._pass(p,this.random()<0.12);p.aiCooldown=0.7;
            }
          }
          continue;
        }
        if(!carrier||!hasBall&&chasers.has(p.id)) {
          p.targetX=b.x+clamp(b.vx*0.12,-80,80);p.targetY=b.y+clamp(b.vy*0.12,-80,80);
          if(carrier&&p.aiCooldown<=0&&distance(p,carrier)<55) {
            if(!this.settings.invincible||team===0)this._tackle(p,this.random()<0.24);
            p.aiCooldown=this.difficulty==='easy'?1.4:this.difficulty==='hard'?0.4:0.85;
          }
          if(!carrier&&!chasers.has(p.id)) {
            p.targetX=clamp(p.homeX+(b.x-800)*0.4,90,1510);p.targetY=clamp(p.homeY+(b.y-500)*0.2,50,950);
          }
        } else if(hasBall) {
          const push=p.role==='FW'?235:p.role==='MF'?125:0;
          p.targetX=clamp(p.homeX+(b.x-800)*0.70+dir*push,80,1520);
          p.targetY=clamp(p.homeY+(b.y-500)*0.17,65,935);
          if(Math.abs(p.targetX-carrier.x)<90&&Math.abs(p.targetY-carrier.y)<130)p.targetY=clamp(p.targetY+(p.homeY<500?-150:150),60,940);
        } else {
          p.targetX=clamp(p.homeX+(b.x-800)*0.47-dir*60,80,1520);
          p.targetY=clamp(p.homeY+(b.y-500)*0.36,50,950);
        }
      }
    }
  }

  _updatePlayers(dt) {
    for(const p of this.players) {
      p.aiCooldown-=dt;p.dash=Math.max(0,p.dash-dt);p.skillTime=Math.max(0,p.skillTime-dt);
      p.dashPushCooldown=Math.max(0,p.dashPushCooldown-dt);p.chaseBallTime=Math.max(0,p.chaseBallTime-dt);
      if(!p.skillTime)p.skillType='';
      if(p.stun>0){
        p.stun=Math.max(0,p.stun-dt);p.vx*=Math.exp(-dt*5);p.vy*=Math.exp(-dt*5);
        if(this.settings.ai||p.id===this.controlled){p.x+=p.vx*dt;p.y+=p.vy*dt;}continue;
      }
      if(p.role==='GK'){this._updateKeeper(p,dt);this._syncLocomotion(p);continue;}
      let mx=0,my=0;
      const manual=p.team===0&&p.id===this.controlled;
      if(p.wallFrozen) {
        if(this.ball.owner!==this.setPieceTaker)p.wallHoldTimer-=dt;
        if(p.wallHoldTimer<=0)p.wallFrozen=false;
        else {p.vx=p.vy=0;this._syncLocomotion(p);continue;}
      }
      if(!manual&&!this.settings.ai){p.vx=p.vy=0;this._syncLocomotion(p);continue;}
      if(motionLocked(p)) {
        const sliding=p.motion.name==='slide'||p.motion.name==='tackle'&&p.skillType==='powerTackle';
        p.vx*=Math.exp(-dt*(sliding?1.5:20));p.vy*=Math.exp(-dt*(sliding?1.5:20));
        p.x+=p.vx*dt;p.y+=p.vy*dt;
        const carrier=this.owner;
        if(sliding&&p.motion.frame>=p.motion.contactFrame&&p.motion.frame<32&&carrier&&carrier.team!==p.team&&distance(p,carrier)<54&&!(this.settings.invincible&&carrier.team===0)) {
          this._knockDown(carrier,p.dirX,p.dirY,p.skillType==='powerTackle'?1.8:1);
          this._giveBall(p);this.emit('tackle',`${this.teams[p.team].short} ${p.motion.name==='slide'?'슬라이딩':'몸통 태클'} 성공`,{team:p.team});
        }
        continue;
      }
      if(manual){mx=this.inputs.x;my=this.inputs.y;}
      else if(this.settings.ai){const dx=p.targetX-p.x,dy=p.targetY-p.y,d=length(dx,dy);if(d>12){mx=dx/d;my=dy/d;}}
      if(p.chaseBallTime>0&&this.ball.owner==null&&(!manual||length(mx,my)<0.1)){const chase=normalize(this.ball.x-p.x,this.ball.y-p.y);mx=chase.x;my=chase.y;}
      if(manual&&length(mx,my)<0.1&&this.oneTwo?.origin===p.id&&this.ball.owner!==p.id){mx=this.attackDirection(p.team);my=0;}
      if(p.skillType==='lifting'&&this.ball.owner===p.id&&length(mx,my)<0.1){mx=p.dirX;my=p.dirY;}
      let m=length(mx,my);if(m>1){mx/=m;my/=m;m=1;}
      let speed=(137+this.teams[p.team].speed*0.49)*this.settings.playerSpeed;
      if(p.team===1)speed*=this.difficulty==='easy'?0.83:this.difficulty==='hard'?1.07:0.96;
      if(this.ball.owner===p.id)speed*=0.93;
      const sprint=manual&&this.inputs.sprint&&p.stamina>8;
      p.sprinting=sprint;
      if(sprint){speed*=1.35;p.stamina=Math.max(0,p.stamina-dt*17);}else p.stamina=Math.min(100,p.stamina+dt*10);
      if(p.dash>0){speed*=1.8;if(m<0.1){mx=p.dirX;my=p.dirY;}}
      const ease=Math.min(1,dt*14);p.vx+=(mx*speed-p.vx)*ease;p.vy+=(my*speed-p.vy)*ease;
      if(m>0.1){p.dirX=mx/(length(mx,my)||1);p.dirY=my/(length(mx,my)||1);}
      p.x=clamp(p.x+p.vx*dt,8,1592);p.y=clamp(p.y+p.vy*dt,8,992);
      if(sprint&&m>0.1&&this.ball.owner===p.id)this._pushDashBall(p,false);
      this._syncLocomotion(p);
    }
    // Gentle separation keeps shape without an expensive rigid-body solver.
    for(let i=0;i<this.players.length;i++)for(let j=i+1;j<this.players.length;j++) {
      const a=this.players[i],b=this.players[j],dx=a.x-b.x,dy=a.y-b.y,d=length(dx,dy);
      if(d>0&&d<25&&a.stun<=0&&b.stun<=0){
        const movableA=!a.wallFrozen&&(a.role==='GK'?this.settings.keeper:this.settings.ai||a.id===this.controlled);
        const movableB=!b.wallFrozen&&(b.role==='GK'?this.settings.keeper:this.settings.ai||b.id===this.controlled);
        const push=(25-d)*0.5/((movableA&&movableB)?2:1);
        if(movableA){a.x+=dx/d*push;a.y+=dy/d*push;}
        if(movableB){b.x-=dx/d*push;b.y-=dy/d*push;}
      }
    }
    for(const p of this.players){p.x=clamp(p.x,8,1592);p.y=clamp(p.y,8,992);if(p.stun<=0)this._syncLocomotion(p);}
  }

  _updateKeeper(p,dt) {
    const b=this.ball,dir=this.attackDirection(p.team),goalX=dir>0?35:1565;
    if(!this.settings.keeper){
      p.vx=p.vy=0;p.pendingAction=null;this._setMotion(p,'keeperReady');
      if(b.owner===p.id){b.owner=null;b.x=p.x+dir*35;b.y=p.y;b.z=0;b.vx=dir*160*this.settings.ballSpeed;b.vy=b.vz=0;b.speedScale=this.settings.ballSpeed;b.pickupDelay=0.2;b.ignorePlayer=p.id;}
      return;
    }
    if(motionLocked(p)) {
      if(p.motion.name==='keeperDive'&&p.motion.frame<=p.motion.contactFrame+4) {
        const remaining=p.diveTargetY-p.y;
        p.vy=clamp(remaining*8,-(p.skillTime>0?500:340),p.skillTime>0?500:340)*this.settings.playerSpeed;
        p.vx=p.skillTime>0?dir*130*this.settings.playerSpeed:0;
        p.x=clamp(p.x+p.vx*dt,p.team===0?16:1390,p.team===0?210:1584);
        p.y=clamp(p.y+p.vy*dt,300,700);
      } else p.vx=p.vy=0;
      return;
    }
    if(b.owner===p.id){p.vx=p.vy=0;if(p.aiCooldown<=0){this._pass(p,true);p.aiCooldown=1.5;}return;}
    p.targetX=goalX;
    const incoming=b.owner==null&&b.shot&&b.shotTeam!==p.team;
    let predicted=b.y,timeToGoal=Infinity;
    if(incoming&&p.observedShot!==b.shotSerial) {
      p.observedShot=b.shotSerial;
      p.reactionDelay=p.skillTime>0?0:(this.difficulty==='hard'?0.055:this.difficulty==='easy'?0.19:0.11)+this.random()*0.055;
    }
    p.reactionDelay=Math.max(0,(p.reactionDelay||0)-dt);
    if(incoming&&Math.abs(b.vx)>50){timeToGoal=(goalX-b.x)/b.vx;if(timeToGoal>0&&timeToGoal<0.8)predicted=b.y+b.vy*timeToGoal;}
    predicted=clamp(predicted,365,635);
    if(incoming&&p.reactionDelay<=0) {
      const offset=predicted-p.y;
      const dive=Math.abs(offset)>28||p.skillTime>0;
      const triggerTime=dive?0.30:0.18;
      if(timeToGoal>0.06&&timeToGoal<triggerTime&&b.z<155) {
        p.diveDirection=Math.sign(offset)||1;p.diveTargetY=predicted;
        p.diveHeight=clamp(b.z+b.vz*timeToGoal-120*timeToGoal*timeToGoal,12,110);
        this._queueAction(p,dive?'keeperDive':'keeperCatch',{kind:'keeperContact',requiresOwner:false});
        return;
      }
    }
    if(incoming&&p.reactionDelay>0)predicted=p.y;
    p.targetY=clamp(predicted,391,609);
    if(!incoming&&b.owner==null&&Math.abs(b.x-goalX)<160&&Math.abs(b.y-500)<210){p.targetX=b.x;p.targetY=b.y;}
    if(b.owner==null&&!incoming&&distance(p,b)<63&&b.z<100) {
      this._queueAction(p,'keeperCatch',{kind:'keeperContact',requiresOwner:false});return;
    }
    const d=normalize(p.targetX-p.x,p.targetY-p.y),dist=length(p.targetX-p.x,p.targetY-p.y);
    const speed=(p.skillTime>0?430:158)*(this.difficulty==='easy'&&p.team===1?0.75:1)*this.settings.playerSpeed;
    p.vx=dist>6?d.x*speed:0;p.vy=dist>6?d.y*speed:0;
    p.x=clamp(p.x+p.vx*dt,p.team===0?16:1390,p.team===0?210:1584);p.y=clamp(p.y+p.vy*dt,220,780);
    p.dirX=dir;p.dirY=0;
  }

  _resolveKeeperContact(p) {
    const b=this.ball;
    if(!this.settings.keeper||b.owner!=null)return false;
    const diving=p.motion.name==='keeperDive',superSave=p.skillType==='save'&&p.skillTime>0;
    const reach=superSave?120:diving?87:69;
    if(distance(p,b)>reach||b.z>(diving?135:112))return false;
    if(b.special==='power'&&!superSave&&distance(p,b)>52)return false;
    const shot=b.shot||b.lastTouch!==p.team,speed=length(b.vx,b.vy);
    if(shot)this.stats.saves[p.team]++;
    this.effect('save',b,0.65,{team:p.team,radius:superSave?95:50});
    this.emit('save',`${this.teams[p.team].short} 골키퍼 ${diving?'다이빙 ':''}선방`,{team:p.team,motion:p.motion.name,contactFrame:p.motion.frame});
    if(speed>930&&!superSave&&this.random()<0.4) {
      b.vx=-b.vx*0.42;b.vy+=(p.diveDirection||1)*125;b.vz=125;
      b.lastTouch=p.team;b.pickupDelay=0.25;b.ignorePlayer=p.id;b.shot=false;b.special='';
    } else {this._giveBall(p);p.aiCooldown=0.7;}
    return true;
  }

  _updateBall(dt) {
    const b=this.ball;
    b.pickupDelay=Math.max(0,b.pickupDelay-dt);b.specialTime=Math.max(0,b.specialTime-dt);
    if(!b.specialTime)b.special='';
    if(b.owner!=null){this._attachBall();return;}
    const speedScale=this.settings.ballSpeed;
    if(b.speedScale!=null&&b.speedScale!==speedScale){const ratio=speedScale/b.speedScale;b.vx*=ratio;b.vy*=ratio;}
    b.speedScale=speedScale;
    const previousX=b.x;
    if(b.special==='banana')b.vy+=(b.curve||0)*dt;
    if(b.special==='drive'&&!b.driveDropTriggered&&Math.abs(b.x-b.originX)>Math.abs((b.driveTargetX??1600)-b.originX)*0.55){b.vz=-260;b.driveDropTriggered=true;this.effect('drive',b,0.35,{team:b.shotTeam,radius:35});}
    const gravity=b.special==='power'?18:b.special==='drive'?(b.vz<0?620:310):240;
    b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;b.vz-=gravity*dt;
    if(b.z<=0){b.z=0;if(b.vz<-25){b.vz=-b.vz*0.35;b.vx*=0.86;b.vy*=0.86;}else b.vz=0;}
    const friction=b.z<1?Math.exp(-0.75*dt):Math.exp(-0.055*dt);
    b.vx*=friction;b.vy*=friction;
    if(Math.abs(b.vx)+Math.abs(b.vy)<9&&b.z===0){b.vx=0;b.vy=0;}
    b.trail.unshift({x:b.x,y:b.y,z:b.z});if(b.trail.length>13)b.trail.pop();
    // Cross the goal line before out-of-bounds handling, including fast special shots.
    if((previousX<=1600&&b.x>1600)||(previousX>=0&&b.x<0)) {
      const lineX=b.x>800?1600:0;
      const frac=clamp((lineX-previousX)/(b.x-previousX||1),0,1);
      const crossY=b.y-b.vy*dt*(1-frac);
      if(Math.abs(crossY-500)<FIELD.goalWidth/2&&b.z<100){this._goal(lineX===1600?0:1);return;}
      // Posts and crossbar rebound; the rest becomes a corner / goal kick.
      if((Math.abs(Math.abs(crossY-500)-110)<12&&b.z<108)||(Math.abs(crossY-500)<110&&b.z>=100&&b.z<113)) {
        b.x=clamp(b.x,4,1596);b.vx*=-0.68;b.vz=Math.max(35,b.vz);this.emit('post','골대!');return;
      }
      const defending=lineX===1600?1:0;
      if(b.lastTouch===defending){this._restart('corner',1-defending,lineX===1600?1570:30,b.y<500?22:978);this.stats.corners[1-defending]++;}
      else this._restart('goalKick',defending,lineX===1600?1515:85,500);
      return;
    }
    if(b.y<0||b.y>1000){this._restart('throwIn',1-b.lastTouch,clamp(b.x,80,1520),b.y<0?20:980);return;}
    for(const p of this.players) {
      if(p.stun>0||p.id===b.ignorePlayer&&b.pickupDelay>0||p.pendingAction?.kind==='shoot'||p.pendingAction?.kind==='pass')continue;
      const d=distance(p,b),speed=length(b.vx,b.vy);
      if(p.role==='GK')continue;
      if(d<27&&b.z<28&&b.pickupDelay<=0) {
        if(b.shot&&b.shotTeam!==p.team&&speed>650) {
          b.vx*=0.55;b.vy+=(this.random()-0.5)*180;b.vz=60;b.lastTouch=p.team;b.pickupDelay=0.12;b.ignorePlayer=p.id;b.shot=false;
          if(!motionLocked(p))this._setMotion(p,'tackle');this.effect('impact',b,0.35,{team:p.team,radius:22});
          return;
        }
        const scriptedReceiver=this.oneTwo?.receiver===p.id||this.oneTwo?.origin===p.id||this.combination?.route[this.combination.leg]===p.id;
        if(p.team===1||this.settings.ai||p.id===this.controlled||scriptedReceiver){this._giveBall(p);p.aiCooldown=0.35+this.random()*0.35;return;}
      }
    }
  }

  _goal(team) {
    this.oneTwo=null;this.combination=null;
    this.score[team]++;this.goalTeam=team;this.phase='goal';this.phaseTime=2.7;this.message='GOAL!';
    this.lastGoal={team,x:this.ball.x,y:this.ball.y,time:this.elapsed};
    this.ball.owner=null;this.ball.vx*=0.12;this.ball.vy*=0.12;
    this.ball.x=team===0?1620:-20;this.ball.z=Math.min(this.ball.z,70);
    for(const p of this.players){p.vx=p.vy=0;p.wallFrozen=false;p.pendingAction=null;p.stun=0;this._setMotion(p,p.team===team?'celebrate':p.role==='GK'?'keeperReady':'idle');}
    this.effect('goal',this.ball,2,{team,radius:150});
    this.emit('goal',`${this.teams[team].name} 득점! ${this.score[0]} : ${this.score[1]}`,{team});
  }

  _animateGoal(dt) {for(const p of this.players)if(p.team===this.goalTeam){p.dirX=Math.cos(this.elapsed*0.7);p.dirY=Math.sin(this.elapsed*0.7);}}
  _finish() {this.clock=0;this.phase='finished';this.phaseTime=0;this.message='FULL TIME';this.ball.vx=this.ball.vy=this.ball.vz=0;for(const p of this.players){p.pendingAction=null;p.vx=p.vy=0;this._setMotion(p,p.role==='GK'?'keeperReady':'idle');}this.emit('finished',`경기 종료 · ${this.score[0]} : ${this.score[1]}`);}

  _restart(kind,team,x,y) {
    this.setPieceTaker=null;this.oneTwo=null;this.combination=null;
    for(const p of this.players){p.wallFrozen=false;p.pendingAction=null;p.stun=0;this._setMotion(p,p.role==='GK'?'keeperReady':'idle');}
    this.restartInfo={kind,team,x,y};this.phase='restart';this.phaseTime=1.15;
    this.message={throwIn:'THROW IN',corner:'CORNER KICK',goalKick:'GOAL KICK',freeKick:'FREE KICK',penalty:'PENALTY KICK'}[kind]||'RESTART';
    this.ball.owner=null;this.ball.vx=this.ball.vy=this.ball.vz=0;this.ball.z=0;this.ball.x=x;this.ball.y=y;this.ball.trail=[];
    for(const p of this.players){p.vx=p.vy=0;}
    this.emit('restart',`${this.teams[team].short} · ${this.message}`,{team,kind});
  }

  _executeRestart() {
    const r=this.restartInfo;if(!r){this.phase='playing';return;}
    const useKeeper=r.kind==='goalKick'&&this.settings.keeper;
    const candidates=this.players.filter(p=>p.team===r.team&&(useKeeper?p.role==='GK':p.role!=='GK'));
    const p=candidates.sort((a,b)=>distance(a,r)-distance(b,r))[0];
    p.x=r.x;p.y=r.y;p.dirX=this.attackDirection(r.team);p.dirY=0;p.stun=0;this._setMotion(p,p.role==='GK'?'keeperReady':'idle');
    for(const q of this.players)if(q.team!==r.team&&distance(p,q)<100){q.x=clamp(q.x-this.attackDirection(r.team)*100,25,1575);q.y=clamp(q.y+(q.y<500?-65:65),25,975);}
    this._giveBall(p);p.aiCooldown=0.4;this.phase='playing';this.message='';this.restartInfo=null;
    if(useKeeper||this.settings.ai&&(r.kind==='goalKick'||r.kind==='throwIn')){this._pass(p,r.kind==='goalKick');}
  }

  debug(command,data={}) {
    if(command==='super'){this.super=[100,100];this.emit('debug','스페셜 준비 완료');return true;}
    if(command==='goalHome'||command==='goalAway'){this._goal(command==='goalHome'?0:1);return true;}
    if(command==='endMatch'){this._finish();return true;}
    if(command==='lastMinute'){this.clock=Math.min(10,this.duration);if(this.phase==='ready'||this.phase==='finished'){this.phase='playing';this.message='';}this.emit('debug','남은 시간 10초');return true;}
    if(command==='resetBall'){this._placeKickoff(0);this.phase='playing';this.message='';this.emit('debug','중앙 킥오프 리셋');return true;}
    if(command==='possession') {
      const p=this.getPlayer(this.controlled)||this.players[10];this._giveBall(p);
      this.phase='playing';this.message='';this.emit('debug','1P 공 소유');return true;
    }
    if(command==='aerial'||command==='keeperSave'||command==='skillScenario') {
      this.debug('shootScenario');this.effects=[];this.oneTwo=null;this.combination=null;
      const p=this.players[10];
      if(command==='aerial') {
        const modes=['header','volley','overhead'];
        const mode=data.motion||modes[(this._aerialIndex||0)%3];this._aerialIndex=(this._aerialIndex||0)+1;
        for(const q of this.players)if(q.team===1&&q.role!=='GK'){q.x=800;q.y=120+(q.number%5)*170;}
        p.dirX=mode==='overhead'?-1:1;p.dirY=0;
        Object.assign(this.ball,{owner:null,x:p.x+12,y:p.y,z:mode==='header'?125:mode==='volley'?67:78,vx:0,vy:0,vz:0,pickupDelay:0.35,ignorePlayer:p.id,lastTouch:0,shot:false,special:''});
        this.message=mode.toUpperCase();this.messageTime=1.2;
        this.emit('debug',`${mode.toUpperCase()} 공중볼 · A 버튼으로 연결`);return true;
      }
      if(command==='keeperSave') {
        for(const q of this.players)if(q.role!=='GK'){q.x=850+(q.id%3)*70;q.y=q.id%2?130:870;}
        const keeper=this.players[0];keeper.x=35;keeper.y=500;keeper.observedShot=-1;keeper.reactionDelay=0;
        this.controlled=0;
        Object.assign(this.ball,{owner:null,x:470,y:610,z:35,vx:-900,vy:-360,vz:15,lastTouch:1,shot:true,shotTeam:1,shotSerial:(this.ball.shotSerial||0)+1,pickupDelay:0,ignorePlayer:null,special:'',speedScale:this.settings.ballSpeed});
        this.stats.shots[1]++;this.message='KEEPER SAVE';this.messageTime=1.2;
        this.emit('debug','골키퍼 다이빙 · 손 접촉 프레임 테스트');return true;
      }
      const slot=Number(data.slot)||1,team=this.teams[0],skill=slot===3?team.skill3:slot===2?team.skill2:team.skill;
      if(skill==='SUPER SAVE')return this.debug('keeperSave');
      p.x=1110;p.y=500;
      const nearby=this.players[15];nearby.x=1175;nearby.y=505;
      const other=this.players[17];other.x=1130;other.y=580;
      if(skill==='POWER TACKLE'||skill==='SUPER SLIDING'){this._giveBall(nearby);this.controlled=p.id;p.dirX=1;p.dirY=0;}
      else this._giveBall(p);
      this.message=skill||'SUPER PLAY';this.messageTime=1.4;
      this.emit('debug',`${skill||'SUPER PLAY'} 기술 테스트`);return true;
    }
    if(command==='shootScenario'||command==='freeKick'||command==='penalty'||command==='corner') {
      const p=this.players[10];
      this.setPieceTaker=null;this.oneTwo=null;this.combination=null;this.lastPass=null;this.effects=[];
      for(const q of this.players){q.stun=0;q.pendingAction=null;q.dash=0;q.skillTime=0;q.skillType='';q.wallFrozen=false;q.vx=q.vy=0;q.x=q.homeX;q.y=q.homeY;q.dashPushCooldown=0;q.chaseBallTime=0;this._setMotion(q,q.role==='GK'?'keeperReady':'idle');}
      p.x=command==='penalty'?1370:command==='corner'?1560:1210;
      p.y=command==='corner'?65:500;p.dirX=1;p.dirY=0;
      for(const q of this.players)if(q.team===1&&q.role!=='GK'){q.x=1100+(q.number%3)*55;q.y=120+(q.number%5)*170;}
      if(command==='freeKick') {
        p.x=1180;this.setPieceTaker=p.id;
        for(const q of this.players)if(q.team===1&&q.role!=='GK'){q.wallFrozen=true;q.wallHoldTimer=0.5;}
        for(let i=0;i<4;i++){const q=this.players[12+i];q.x=1338;q.y=455+i*30;q.dirX=-1;q.dirY=0;q.wallFrozen=true;q.wallHoldTimer=0.5;q.targetX=q.x;q.targetY=q.y;}
      }
      if(command==='penalty')for(const q of this.players)if(q.role!=='GK'&&q.id!==p.id)q.x=Math.min(q.x,1100);
      this._giveBall(p);this.controlled=p.id;this.phase='playing';this.message=command==='penalty'?'PENALTY KICK':command==='freeKick'?'FREE KICK':command==='corner'?'CORNER KICK':'';
      this.messageTime=1.2;this.emit('debug',`${command} 테스트 장면`);return true;
    }
    if(command==='setClock'){this.clock=clamp(Number(data.seconds)||0,0,3600);return true;}
    if(command==='setScore'){this.score=[clamp(Number(data.home)||0,0,99),clamp(Number(data.away)||0,0,99)];return true;}
    return false;
  }
}
