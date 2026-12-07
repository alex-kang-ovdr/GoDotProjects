/** Deterministic 60 Hz baseball simulation. Original-manual controls; reconstructed timings. */
import {SIM_HZ,MOTION_TIMING,CLIPS,sampleClip,FIELD_BASES,FIELD_POSITIONS} from './timing.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
const copy = value => JSON.parse(JSON.stringify(value));
const JUMP_LIFT=[0,0,1,3,5,7,9,10,11,11,10,9,7,5,3,1];
const DIVE_STEPS=[3,3,3,3,3,2,2,2,1,1];
const positions = ['중견수', '유격수', '우익수', '1루수', '3루수', '좌익수', '2루수', '포수', '투수'];
function makeTeam(id, name, short, english, color, secondary, names) {
  return {id, name, short, english, color, secondary, players:names.map((name, i) => ({name,number:[7,6,24,10,5,18,2,27,11][i],position:positions[i],avg:[.312,.289,.326,.303,.277,.294,.268,.251,.198][i],hr:[9,4,22,27,16,12,3,7,1][i],hand:i===2||i===5?'L':'R'}))};
}
export const TEAMS = [
  makeTeam('comets','서울 코멧츠','COM','COMETS','#d83d46','#fff3df',['강민준','이도윤','박지호','김태양','정시우','윤서준','한우진','오현우','최건우']),
  makeTeam('waves','부산 웨이브즈','WAV','WAVES','#2679db','#edf6ff',['이준호','김하늘','서지훈','박태민','강지안','정연우','장도현','송준서','윤성민']),
  makeTeam('tigers','대전 타이거즈','TIG','TIGERS','#ec9c2d','#fff2d9',['차민수','권주원','문태오','임승현','류도하','배준혁','신시윤','유현준','하진우']),
  makeTeam('stars','인천 스타즈','STR','STARS','#8c69df','#f4eeff',['홍지한','조민재','백우빈','구서진','남이안','허태준','우수현','성도경','양재윤'])
];
export const PITCHES = [
  {id:'fastball',name:'직구',short:'직구',speed:145,breakX:0,breakY:0},
  {id:'slider',name:'슬라이더',short:'슬라',speed:132,breakX:.55,breakY:.08},
  {id:'curve',name:'커브',short:'커브',speed:117,breakX:.34,breakY:.52},
  {id:'fork',name:'포크',short:'포크',speed:127,breakX:.03,breakY:.68},
  {id:'changeup',name:'체인지업',short:'체인지',speed:113,breakX:0,breakY:.05}
];
const MODES = ['match','batting','pitching','watch'];
const PHASES = ['ready','windup','pitch','contact','field','result','change','ended'];
const DIFFICULTIES = ['easy','normal','hard'];
const CHEATS = ['perfectContact','alwaysHR','autoAim','infiniteStamina'];
const RESULT_TITLES = {single:'안타!',double:'2루타!',triple:'3루타!',home_run:'홈런!',fly_out:'플라이 아웃',ground_out:'땅볼 아웃',foul:'파울',strikeout:'삼진 아웃',walk:'볼넷',strike:'스트라이크',ball:'볼'};

export class BaseballGame {
  constructor(options={}) {
    this.onEvent = typeof options.onEvent==='function' ? options.onEvent : ()=>{};
    this._settings = {innings:3,difficulty:'normal',mode:'match',userTeam:0,away:'comets',home:'waves',seed:20261205};
    this.reset(options);
  }
  get state() { return this._state; }
  _rand() { this._seed = (Math.imul(1664525,this._seed)+1013904223)>>>0; return this._seed/4294967296; }
  _range(a,b) { return a + this._rand()*(b-a); }
  reset(options={}) {
    const previous = this._settings;
    const innings = [1,3,6,9].includes(Number(options.innings)) ? Number(options.innings) : previous.innings;
    let difficulty = options.difficulty==='beginner' ? 'easy' : options.difficulty;
    if (!DIFFICULTIES.includes(difficulty)) difficulty=previous.difficulty;
    this._settings = {...previous,innings,difficulty,mode:MODES.includes(options.mode)?options.mode:previous.mode,userTeam:options.userTeam===1?1:options.userTeam===0?0:previous.userTeam};
    for (const side of ['away','home']) if (TEAMS.some(t=>t.id===options[side])) this._settings[side]=options[side];
    if (Number.isInteger(options.seed)) this._settings.seed=options.seed>>>0;
    this._seed=this._settings.seed>>>0;
    this._timer=.8;
    this._accumulator=0;this._contactPlay=null;this._fieldInput={x:0,y:0};this._fielderLock=false;this._runnerCommand='auto';
    this._afterResult='ready';
    this._pendingPlay=null;
    this._swung=false;
    this._pitchRecorded=false;
    this._cpuWillSwing=false;
    this._cpuSwingTime=1;
    this._cpuAim={x:0,y:0};
    this._chargeDirection=1;
    this._runnerId=0;
    const teams=[TEAMS.find(t=>t.id===this._settings.away),TEAMS.find(t=>t.id===this._settings.home)].map(copy);
    this._pitchers=teams.map(team=>({...team.players[8],stamina:100,pitchCount:0,strikeouts:0}));
    const userTeam=this._settings.userTeam;
    const battingTeam=this._settings.mode==='pitching'?1-userTeam:this._settings.mode==='batting'?userTeam:0;
    this._state={
      inning:1,half:battingTeam===0?'top':'bottom',innings,score:[0,0],hits:[0,0],errors:[0,0],lines:[[0],[0]],
      balls:0,strikes:0,outs:0,bases:[null,null,null],battingTeam,userTeam,teams,battingIndex:[0,0],
      batter:null,pitcher:null,mode:this._settings.mode,userBatting:false,userPitching:false,
      phase:'ready',phaseFrame:0,frame:0,motion:{},running:false,paused:false,time:0,aim:{x:0,y:0},pitchType:'changeup',power:false,
      pitchCharging:false,pitchCharge:0,pitch:null,windup:0,swing:null,fieldPlay:null,
      message:{title:'PLAY BALL',detail:'경기 시작 버튼을 눌러 플레이하세요',tone:'info'},messageTtl:3,
      lastResult:null,lastPitch:null,pitchHistory:[],logs:[],stats:{pitches:0,swings:0,contacts:0,homeRuns:0,perfectHits:0},
      cheats:{perfectContact:false,alwaysHR:false,autoAim:false,infiniteStamina:false},
      options:{difficulty,autoPitch:true,showTrail:true,autoField:true}
    };
    this._refreshRoles();this._refreshMotion();
    this._emit('reset','새 경기','경기 준비가 완료되었습니다');
    return this._state;
  }
  _refreshRoles(preserveDisplayBatter=false) {
    const s=this._state;
    const displayNumber=preserveDisplayBatter?s.batter?.number:null;
    s.battingTeam=s.half==='top'?0:1;
    s.userBatting=s.mode==='batting'||(s.mode==='match'&&s.battingTeam===s.userTeam);
    s.userPitching=s.mode==='pitching'||(s.mode==='match'&&s.battingTeam!==s.userTeam);
    s.batter=s.teams[s.battingTeam].players[s.battingIndex[s.battingTeam]%9];
    if(preserveDisplayBatter&&['result','change','ended'].includes(s.phase))s.batter=s.teams[s.battingTeam].players.find(p=>p.number===displayNumber)||s.batter;
    s.pitcher=this._pitchers[1-s.battingTeam];
    while(s.lines[0].length<s.inning)s.lines[0].push(0);
    while(s.lines[1].length<s.inning)s.lines[1].push(0);
  }
  _emit(type,title='',detail='',extra={}) {
    try { this.onEvent({type,title,detail,...extra}); } catch (_) { /* presentation errors must not stop the rules */ }
  }
  _log(title,detail='') {
    this._state.logs.unshift({time:this._state.time,title,detail});
    if(this._state.logs.length>100)this._state.logs.length=100;
  }
  _message(title,detail='',tone='info',ttl=1.5) {
    Object.assign(this._state,{message:{title,detail,tone},messageTtl:ttl});
  }
  start() {
    if(this._state.phase==='ended')this.reset();
    const first=!this._state.running;
    this._state.running=true;this._state.paused=false;
    if(first){this._message('PLAY BALL',this._state.userBatting?'커서를 맞추고 타이밍에 맞춰 스윙!':'코스를 정하고 투구 버튼을 누르세요','info',1.4);this._emit('start','PLAY BALL');}
    return true;
  }
  togglePause() {
    if(!this._state.running||this._state.phase==='ended')return false;
    this._state.paused=!this._state.paused;
    this._emit('pause',this._state.paused?'일시 정지':'경기 재개');
    return this._state.paused;
  }
  setAim(x,y) {this._state.aim={x:clamp(x,-1,1),y:clamp(y,-1,1)};return this._state.aim;}
  setPitchType(id) {
    if(!PITCHES.some(p=>p.id===id)||!['ready','result'].includes(this._state.phase))return false;
    this._state.pitchType=id;return true;
  }
  togglePower() {this._state.power=!this._state.power;return this._state.power;}
  setCheat(key,value) {
    if(!CHEATS.includes(key))return false;
    this._state.cheats[key]=!!value;
    if(key==='infiniteStamina'&&value)this._pitchers.forEach(p=>p.stamina=100);
    this._emit('cheat',key, value?'ON':'OFF');return true;
  }
  setOption(key,value) {
    if(key==='difficulty'){
      if(value==='beginner')value='easy';
      if(!DIFFICULTIES.includes(value))return false;
      this._settings.difficulty=value;this._state.options.difficulty=value;return true;
    }
    if(key==='autoPitch'||key==='showTrail'||key==='autoField'){this._state.options[key]=!!value;return true;}
    return false;
  }
  setFieldInput(x,y) {this._fieldInput={x:clamp(x,-1,1),y:clamp(y,-1,1)};return {...this._fieldInput};}
  setFielderLock(value) {this._fielderLock=!!value;return this._fielderLock;}
  setRunnerCommand(command) {
    if(!['auto','advance','hold','retreat'].includes(command))return false;
    this._runnerCommand=command;
    const p=this._state.fieldPlay;if(p)p.runnerCommand=command;
    return true;
  }
  throwTo(base) {
    const s=this._state,p=s.fieldPlay;base=Number(base);
    if(![1,2,3,4].includes(base)||s.paused||!s.running||s.phase!=='field'||!p||p.possession===null||p.throw)return false;
    return this._startThrow(base);
  }
  fieldAction(type='auto') {
    const s=this._state,p=s.fieldPlay;
    if(!['auto','jump','dive'].includes(type)||!s.running||s.paused||s.phase!=='field'||!p||!['flight','chase'].includes(p.stage)||p.possession!==null||p.ball.owner!==null)return false;
    const f=p.fielders[p.selected],d=Math.hypot(this._fieldInput.x,this._fieldInput.y);
    if(!f||f.action||(f.actionCooldown||0)>0)return false;
    if(type==='auto')type=d>.15?'dive':'jump';
    // The original manual explicitly excludes pitcher dives. A direction is
    // required for a dive; no input produces a vertical jump through auto.
    if(type==='dive'&&(f.index===0||d<=.15))return false;
    f.action={type,frame:0,durationFrames:type==='jump'?MOTION_TIMING.fieldJump:MOTION_TIMING.fieldDive,activeFrames:type==='jump'?16:10,dir:type==='dive'?{x:this._fieldInput.x/d,y:this._fieldInput.y/d}:{x:0,y:0}};
    f.pose=type;f.frame=0;f.lift=0;this._refreshMotion();
    this._emit('fieldAction',type==='jump'?'점프':'다이빙','',{action:type,fielder:f.index,frame:s.frame});return true;
  }
  _stepFieldActions(p) {
    for(const f of p.fielders||[]){
      if(f.actionCooldown>0)f.actionCooldown--;
      const a=f.action;if(!a)continue;
      a.frame++;
      if(a.frame>=a.durationFrames){f.action=null;f.lift=0;f.pose='ready';f.frame=0;f.actionCooldown=MOTION_TIMING.fieldCooldown;continue;}
      if(a.type==='dive'&&a.frame<=a.activeFrames){const move=DIVE_STEPS[a.frame-1]||0;f.x=clamp(f.x+a.dir.x*move,0,511);f.y=clamp(f.y+a.dir.y*move,0,447);}
      f.frame=a.frame;f.lift=a.type==='jump'&&a.frame<a.activeFrames?(JUMP_LIFT[a.frame]||0):0;
      f.pose=a.frame>=a.activeFrames?'recover':a.type;
    }
  }
  _catchReach(f,ball) {
    const a=f.action;
    if(a&&a.frame>=a.activeFrames)return false;
    if(a?.type==='jump')return a.frame>=3&&Math.hypot(f.x-ball.x,f.y-ball.y)<7&&ball.z<f.lift+9&&ball.z>=Math.max(0,f.lift-4);
    if(a?.type==='dive')return a.frame>=1&&Math.hypot(f.x+a.dir.x*4-ball.x,f.y+a.dir.y*4-ball.y)<9&&ball.z<5;
    return Math.hypot(f.x-ball.x,f.y-ball.y)<7&&ball.z<9;
  }
  _moveOwnedFielder(p,auto) {
    const f=p.fielders[p.possession];if(!f)return;
    if(!f.action){
      f.pose='gather';f.frame++;
      if(!auto){const d=Math.hypot(this._fieldInput.x,this._fieldInput.y),speed=1.55/Math.max(1,d);f.x=clamp(f.x+this._fieldInput.x*speed,0,511);f.y=clamp(f.y+this._fieldInput.y*speed,0,447);if(d>.05)f.pose='run';}
    }
    p.ball={x:f.x,y:f.y,z:6+(f.lift||0),visible:true,owner:f.index};
  }
  _forceAtBase(base,method) {
    const s=this._state,p=s.fieldPlay,f=p?.fielders[p.possession];
    if(!p||!f||f.action||p.flyCaught||p.ball.owner!==f.index||Math.hypot(f.x-FIELD_BASES[base].x,f.y-FIELD_BASES[base].y)>=7)return false;
    const runner=p.runners.find(r=>r.from===base-1&&!r.out);
    // A trailing runner's out removes the force on runners ahead of him.
    const force=Array.from({length:base},(_,from)=>p.runners.some(r=>r.from===from&&!r.out)).every(Boolean);
    if(p.forced&&['single','double','triple'].includes(p.kind)||!runner||!force||runner.route>=base-1e-8)return false;
    runner.out=true;p.outRunner=runner.id;p.outRecorded=true;s.outs++;p.throw=null;
    s.bases=s.bases.map(r=>r?.id===runner.id?null:r);
    if(runner.id!==p.batterRunner.id)p.runners[0].to=1;
    p.lastFieldEvent={type:'force_out',frame:p.frame,base,fielder:f.index,runner:runner.id,method};
    this._fieldStage('settle',MOTION_TIMING.receiveHold);this._emit('field','아웃',`${s.outs} 아웃`,{kind:'force_out',method,base,frame:s.frame});
    if(s.outs>=3)this._finishField('ground_out');
    this._updateFieldVisuals();return true;
  }
  _touchForceBase() {
    const p=this._state.fieldPlay;if(!p||p.possession===null||p.throw)return false;
    for(let base=1;base<=4;base++)if(this._forceAtBase(base,'touch'))return true;
    return false;
  }
  _catchFly(f) {
    const s=this._state,p=s.fieldPlay;
    p.possession=f.index;p.ball={x:f.x,y:f.y,z:6+(f.lift||0),visible:true,owner:f.index};
    if(!f.action){f.pose='catch';f.frame=0;}
    p.flyCaught=true;p.catchFrame=p.frame;p.kind='fly_out';this._pendingPlay.kind='fly_out';
    p.runners[0].out=true;p.runners[0].scored=false;p.outRunner=p.batterRunner.id;p.outRecorded=true;s.outs++;
    for(const r of p.runners.slice(1)){r.scored=false;r.to=r.from;r.tagged=Math.abs(r.route-r.from)<1e-8;r.returning=!r.tagged;r.arrived=r.tagged;}
    p.lastFieldEvent={type:'fly_out',frame:p.frame,fielder:f.index,runner:p.batterRunner.id,method:'air'};
    this._fieldStage('catch',MOTION_TIMING.catchHold);this._emit('field','포구 아웃',`${s.outs} 아웃`,{kind:'fly_out',frame:s.frame});
    if(s.outs>=3)this._finishField('fly_out');
    this._updateFieldVisuals();
  }
  _runnersSettled(p) {return p.runners.every(r=>r.out||r.arrived)&&(p.runners[0].out||p.runners[0].route>=1-1e-8);}
  beginPitch() {
    const s=this._state;
    if(!s.running||s.paused||s.phase!=='ready')return false;
    if(!s.userPitching){this._queueCpuPitch();return true;}
    this._queuePitch(s.pitchType,{...s.aim},.75,true);return true;
  }
  // Legacy release events never start a second pitch. The original starts on press.
  releasePitch() {return !!(this._state.running&&!this._state.paused&&this._state.pitch&&['windup','pitch'].includes(this._state.phase));}
  _setPhase(phase) {this._state.phase=phase;this._state.phaseFrame=0;}
  _queueCpuPitch() {
    const type=PITCHES[Math.floor(this._rand()*PITCHES.length)].id;
    const strike=this._rand()<.74;
    let target;
    if(strike)target={x:this._range(-.7,.7),y:this._range(-.7,.7)};
    else if(this._rand()<.5)target={x:this._range(-.8,.8),y:(this._rand()<.5?-1:1)*this._range(1.02,1.32)};
    else target={x:(this._rand()<.5?-1:1)*this._range(1.02,1.32),y:this._range(-.9,.9)};
    this._queuePitch(type,target,.75,false);
  }
  _queuePitch(type,target,charge=.75,controlled=false) {
    const s=this._state,p=PITCHES.find(p=>p.id===type)||PITCHES[0];
    const base={easy:.98,normal:.77,hard:.61}[s.options.difficulty];
    const speed=Math.round(p.speed+this._range(-3,3)-(100-s.pitcher.stamina)*.045);
    const durationFrames=Math.max(12,Math.round(base*(145/speed)*SIM_HZ));
    s.pitch={type:p.id,progress:0,frame:0,durationFrames,duration:durationFrames/SIM_HZ,speed,target:{...target},breakX:p.breakX,breakY:p.breakY,controlled,targetLocked:!controlled,released:false};
    s.pitchType=type;s.windup=0;this._setPhase('windup');s.swing=null;s.fieldPlay=null;s.pitchCharging=false;s.pitchCharge=0;
    s.pitcher.pitchCount++;s.stats.pitches++;
    s.pitcher.stamina=s.cheats.infiniteStamina?100:Math.max(25,s.pitcher.stamina-.6);
    this._swung=false;this._pitchRecorded=false;this._pendingPlay=null;this._contactPlay=null;this._runnerCommand='auto';
    this._planCpuSwing();this._refreshMotion();
    this._emit('windup',p.name,`${speed} km/h`,{frame:s.frame});
  }
  _planCpuSwing() {
    const s=this._state,target=s.pitch.target,strike=this._isStrike(target);
    this._cpuWillSwing=this._rand()<(strike?.89:.20);
    const spread={easy:.205,normal:.145,hard:.105}[s.options.difficulty];
    this._cpuSwingTime=1+this._range(-spread,spread);
    const aimSpread={easy:.62,normal:.45,hard:.33}[s.options.difficulty];
    this._cpuAim={x:target.x+this._range(-aimSpread,aimSpread),y:target.y+this._range(-aimSpread,aimSpread)};
  }
  _releaseBall() {
    const s=this._state,p=s.pitch;
    if(p.controlled){
      const error=.025+(100-s.pitcher.stamina)*.0015;
      p.target={x:clamp(s.aim.x+this._range(-error,error),-1.5,1.5),y:clamp(s.aim.y+this._range(-error,error),-1.5,1.5)};
      this._planCpuSwing();
    }
    p.targetLocked=true;p.released=true;p.frame=0;p.progress=0;
    this._setPhase('pitch');this._emit('pitch',PITCHES.find(v=>v.id===p.type).name,`${p.speed} km/h`,{frame:s.frame});
  }
  _isStrike(target) {return Math.abs(target.x)<=.86&&Math.abs(target.y)<=.86;}
  swing({bunt=false}={}) {return this._swing(!!bunt,false);}
  _swing(bunt,cpu) {
    const s=this._state;
    if(!s.running||s.paused||s.phase!=='pitch'||this._swung||(!s.userBatting&&!cpu))return false;
    this._swung=true;s.stats.swings++;
    s.swing={progress:0,frame:0,contact:false,bunt,cpu,evaluated:false,aim:{...(cpu?this._cpuAim:s.aim)},contactFrame:bunt?MOTION_TIMING.buntContact:MOTION_TIMING.swingContact,durationFrames:CLIPS[bunt?'bunt':'swing'].durationFrames};
    this._emit('swing',bunt?'번트':'스윙','',{frame:s.frame});this._refreshMotion();return true;
  }
  _evaluateSwing() {
    const s=this._state,sw=s.swing,p=s.pitch;if(!sw||sw.evaluated||!p)return;
    sw.evaluated=true;
    const cpu=sw.cpu,bunt=sw.bunt,aim=sw.aim,force=!cpu&&(s.cheats.perfectContact||s.cheats.alwaysHR);
    const timing=p.progress-1;
    const radius=({easy:.66,normal:.53,hard:.43}[s.options.difficulty])*(s.power&&!cpu?.64:1)*(bunt?1.25:1);
    const error=Math.hypot(aim.x-p.target.x,aim.y-p.target.y);
    const window={easy:.235,normal:.185,hard:.15}[s.options.difficulty]*(bunt?1.18:1);
    sw.contact=force||(Math.abs(timing)<=window&&error<=radius);
    if(!sw.contact)return;
    const quality=force?1:clamp((1-error/radius)*.57+(1-Math.abs(timing)/window)*.43,0,1);
    s.stats.contacts++;if(quality>.88)s.stats.perfectHits++;
    let angle=clamp(-timing*4.3+(aim.x-p.target.x)*.42,-1.08,1.08),distance=28+quality*79+this._range(-8,17)+(!cpu&&s.power?18:0),height=8+quality*27+this._range(-5,9),kind,forced=false;
    if(!cpu&&s.cheats.alwaysHR){kind='home_run';distance=this._range(117,133);height=38;angle=clamp(angle,-.65,.65);forced=true;}
    else if(bunt){distance=this._range(5,16);height=2.5;angle=clamp(aim.x*.9,-1.08,1.08);kind=Math.abs(angle)>.79?'foul':'single';}
    else if(Math.abs(angle)>.79||quality<.2&&this._rand()<.55){kind='foul';angle=(angle>=0?1:-1)*this._range(.84,1.18);distance*=.65;}
    else if(distance>110&&quality>.78){kind='home_run';height=Math.max(32,height);}
    else {if(aim.y<p.target.y-.15)height=4+this._rand()*7;kind=distance>98&&Math.abs(angle)>.45?'triple':distance>76&&height>13?'double':'single';}
    // Outcome of every ordinary in-play ball is settled by catch/possession/throw,
    // not a random hit/out coin flip. A short foreground follow-through remains visible.
    sw.launch={angle,height,distance};this._recordPitch();this._contactPlay={kind,info:{quality,timing,distance,height,angle,forced,bunt}};
    this._setPhase('contact');this._emit('contact',kind==='home_run'?'장타!':'타격',kind,{quality,frame:s.frame});
  }
  _beginField(kind,info={}) {
    const s=this._state;
    const distance=info.distance??(kind==='home_run'?122:kind==='ground_out'?32:kind==='foul'?45:kind==='double'?85:kind==='triple'?103:65),height=info.height??(kind==='home_run'?38:kind==='ground_out'?3:22),angle=info.angle??this._range(-.5,.5);
    const landing={x:320+Math.sin(angle)*distance*2.85,y:380-Math.cos(angle)*distance*2.75};
    const flightFrames=Math.max(35,Math.round(38+height*2.6));
    const advance={single:1,double:2,triple:3,home_run:4,ground_out:1,fly_out:1,foul:0}[kind]||1;
    const preBases=copy(s.bases),batterRunner=this._runner();
    const runners=[{...batterRunner,from:0},...preBases.flatMap((r,i)=>r?[{...r,from:i+1}]:[])].map(r=>({...r,to:Math.min(4,r.from+advance),route:r.from,progress:0,x:FIELD_BASES[r.from].x,y:FIELD_BASES[r.from].y,scored:false,out:false,arrived:false,tagged:false,returning:false}));
    const fielders=FIELD_POSITIONS.map((p,index)=>({...p,index,pose:'ready',frame:0,action:null,actionCooldown:0,lift:0}));
    let selected=0;for(let i=1;i<fielders.length;i++)if(Math.hypot(fielders[i].x-landing.x,fielders[i].y-landing.y)<Math.hypot(fielders[selected].x-landing.x,fielders[selected].y-landing.y))selected=i;
    s.fieldPlay={kind,progress:0,frame:0,totalFrames:Math.max(flightFrames+72,advance*MOTION_TIMING.runnerBase+20),angle,distance,height,duration:Math.max(flightFrames+72,advance*MOTION_TIMING.runnerBase+20)/SIM_HZ,flightFrames,landing,preBases,batterRunner,runners,fielders,selected,fielder:fielders[selected],stage:'flight',stageFrame:0,stageDuration:flightFrames,ball:{x:320,y:380,z:0,visible:true,owner:null},possession:null,throw:null,bounced:false,forced:!!info.forced,runnerCommand:'auto',resolved:false,outRecorded:false,bunt:!!info.bunt,received:false,flyCaught:false,catchFrame:null,lastFieldEvent:null};
    this._pendingPlay={kind,quality:info.quality??1,timing:info.timing??0,distance,bunt:!!info.bunt};this._contactPlay=null;
    this._setPhase('field');s.pitchCharging=false;this._runnerCommand='auto';
    this._message(kind==='home_run'?'大きい!':'',kind==='home_run'?'쭉쭉 뻗어 갑니다!':'','info',1);
    this._updateFieldVisuals();this._refreshMotion();
  }
  _fieldStage(stage,duration=1) {const p=this._state.fieldPlay;if(p.stage!==stage){p.stage=stage;p.stageFrame=0;}p.stageDuration=duration;}
  _moveFielder(f,target,speed) {
    const dx=target.x-f.x,dy=target.y-f.y,d=Math.hypot(dx,dy),move=Math.min(speed,d);
    if(d>1){f.x+=dx/d*move;f.y+=dy/d*move;f.pose='run';f.frame++;}else{f.pose='ready';f.frame=0;}
  }
  _updateRunners() {
    const p=this._state.fieldPlay,cmd=this._runnerCommand;
    for(const r of p.runners){
      if(r.out||r.scored)continue;
      const needsTag=p.flyCaught&&r.from>0&&!r.tagged;
      let goal=r.to;if(cmd==='advance'&&p.kind!=='foul')goal=4;if(cmd==='retreat')goal=r.from;
      if(p.kind==='foul'||needsTag)goal=r.from;
      const delta=goal-r.route,move=1/MOTION_TIMING.runnerBase;
      if(cmd!=='hold'&&Math.abs(delta)>1e-8)r.route+=Math.sign(delta)*Math.min(move,Math.abs(delta));
      r.route=clamp(r.route,0,4);r.arrived=Math.abs(r.route-goal)<1e-8;
      if(needsTag&&Math.abs(r.route-r.from)<1e-8){r.tagged=true;r.returning=false;}
      else r.returning=needsTag;
      if(p.flyCaught&&r.tagged&&cmd==='advance'&&r.route<4-1e-8)r.arrived=false;
      r.scored=r.route>=4-1e-8&&(!p.flyCaught||r.tagged);
      const seg=Math.min(3,Math.floor(r.route)),t=r.route>=4?1:r.route-seg,a=FIELD_BASES[seg],b=FIELD_BASES[seg+1];r.x=a.x+(b.x-a.x)*t;r.y=a.y+(b.y-a.y)*t;r.progress=clamp((r.route-r.from)/Math.max(1,goal-r.from),0,1);
    }
  }
  _startThrow(base) {
    const p=this._state.fieldPlay;if(p.possession===null||p.throw)return false;
    const f=p.fielders[p.possession];if(f.action)return false;const to=FIELD_BASES[base],from={x:f.x,y:f.y};
    const receiver=base===1?4:base===2?5:base===3?2:1;
    p.throw={base,from,to:{...to},frame:0,windupFrames:MOTION_TIMING.throwWindup,durationFrames:Math.max(10,Math.ceil(Math.hypot(to.x-from.x,to.y-from.y)/7)),progress:0,receiver};
    p.fielders[receiver].pose='receive';
    this._fieldStage('throw',p.throw.windupFrames+p.throw.durationFrames);return true;
  }
  _updateFieldVisuals() {
    const p=this._state.fieldPlay;if(!p)return;
    p.fielder=p.fielders[p.selected];p.progress=Math.min(1,p.frame/Math.max(1,p.totalFrames));
  }
  _updateField() {
    const s=this._state,p=s.fieldPlay;if(!p)return;
    p.frame++;p.stageFrame++;this._stepFieldActions(p);this._updateRunners();
    const auto=s.options.autoField||!s.userPitching;
    if(p.stage==='flight'||p.stage==='chase'){
      const t=Math.min(1,p.frame/p.flightFrames);
      p.ball={x:320+(p.landing.x-320)*t,y:380+(p.landing.y-380)*t,z:Math.max(0,Math.sin(t*Math.PI)*p.height*.9),visible:true,owner:null};
      const target=p.frame<p.flightFrames?p.landing:p.ball;
      if(!this._fielderLock&&!p.fielders[p.selected].action){let nearest=0;for(let i=1;i<p.fielders.length;i++)if(Math.hypot(p.fielders[i].x-target.x,p.fielders[i].y-target.y)<Math.hypot(p.fielders[nearest].x-target.x,p.fielders[nearest].y-target.y))nearest=i;p.selected=nearest;}
      const f=p.fielders[p.selected];
      if(!f.action){if(auto)this._moveFielder(f,target,1.45);else{const d=Math.hypot(this._fieldInput.x,this._fieldInput.y),speed=1.55/Math.max(1,d);f.x=clamp(f.x+this._fieldInput.x*speed,0,511);f.y=clamp(f.y+this._fieldInput.y*speed,0,447);f.pose=d>.05?'run':'ready';f.frame++;}}
      if(p.kind==='foul'&&p.frame>=p.flightFrames){this._finishField('foul');return;}
      if(p.kind==='home_run'){
        if(p.frame>=p.flightFrames)p.ball.visible=false;
        // No elapsed-time fallback may award home to a runner held between bases.
        if(p.runners.every(r=>r.scored)){this._finishField('home_run');return;}
      }else if(this._catchReach(f,p.ball)&&p.frame>p.flightFrames*(f.action?.type==='jump'?.35:.6)){
        const air=!p.bounced&&p.height>13&&p.frame<p.flightFrames;
        const forceOut=p.forced&&p.kind==='fly_out'&&!p.bounced&&p.frame<=p.flightFrames;
        const forceSafe=p.forced&&['single','double','triple'].includes(p.kind);
        if((air&&!forceSafe)||forceOut){this._catchFly(f);return;}
        if(p.frame>=p.flightFrames||p.height<=13){
          p.possession=f.index;p.ball={x:f.x,y:f.y,z:6+(f.lift||0),visible:true,owner:f.index};if(!f.action){f.pose='gather';f.frame=0;}
          p.lastFieldEvent={type:'catch',frame:p.frame,fielder:f.index,method:'ground'};this._fieldStage('gather',MOTION_TIMING.gather);this._emit('field','포구','',{frame:s.frame});
          if(this._touchForceBase())return;
        }
      }
      if(p.frame>=p.flightFrames){p.bounced=true;if(p.stage==='flight')this._fieldStage('chase',60);}
    }else if(p.stage==='catch'){
      this._moveOwnedFielder(p,auto);
      if(!p.fielders[p.possession].action&&p.stageFrame>=MOTION_TIMING.catchHold&&this._runnersSettled(p))this._finishField('fly_out');
    }else if(p.stage==='gather'||p.stage==='hold'){
      this._moveOwnedFielder(p,p.stage==='gather'||auto);
      if(this._touchForceBase())return;
      if(p.stageFrame>=MOTION_TIMING.gather&&!p.fielders[p.possession].action){
        if(auto){const base=p.forced&&p.kind!=='ground_out'?2:1;this._startThrow(base);}
        else this._fieldStage('hold',1);
      }
    }else if(p.stage==='throw'){
      const th=p.throw,f=p.fielders[p.possession];th.frame++;f.pose='throw';f.frame=th.frame;
      this._moveFielder(p.fielders[th.receiver],th.to,2.4);
      if(th.frame<=th.windupFrames)p.ball={x:th.from.x,y:th.from.y,z:6,visible:true,owner:f.index};
      else {const t=clamp((th.frame-th.windupFrames)/th.durationFrames,0,1);th.progress=t;p.ball={x:th.from.x+(th.to.x-th.from.x)*t,y:th.from.y+(th.to.y-th.from.y)*t,z:6+Math.sin(t*Math.PI)*10,visible:true,owner:null};}
      if(th.progress>=1&&Math.hypot(p.fielders[th.receiver].x-th.to.x,p.fielders[th.receiver].y-th.to.y)<7){
        p.possession=th.receiver;p.selected=th.receiver;p.ball={x:th.to.x,y:th.to.y,z:6,visible:true,owner:th.receiver};p.fielders[th.receiver].pose='receive';p.fielders[th.receiver].frame=0;p.received=true;
        if(this._forceAtBase(th.base,'throw'))return;
        this._fieldStage('receive',MOTION_TIMING.receiveHold);
      }
    }else if(p.stage==='receive'){
      p.fielders[p.possession].frame++;
      if(p.stageFrame>=MOTION_TIMING.receiveHold){p.throw=null;this._fieldStage(p.flyCaught?'catch':'settle',12);}
    }else if(p.stage==='settle'){
      this._moveOwnedFielder(p,auto);
      if(this._touchForceBase())return;
      if(this._runnersSettled(p)&&p.stageFrame>=MOTION_TIMING.receiveHold)this._finishField(p.outRecorded?'ground_out':p.forced&&['single','double','triple'].includes(p.kind)?p.kind:this._kindFromRunners());
    }
    this._updateFieldVisuals();
  }
  _kindFromRunners() {const r=this._state.fieldPlay.runners[0];if(r.scored)return 'home_run';const base=Math.max(1,Math.min(3,Math.round(r.route)));return ['single','double','triple'][base-1];}
  _finishField(kind) {
    const p=this._state.fieldPlay;if(p.resolved)return;p.resolved=true;p.kind=kind;this._pendingPlay.kind=kind;
    this._updateFieldVisuals();this._resolvePlay();
  }
  _refreshMotion() {
    const s=this._state,p=s.pitch,fp=s.fieldPlay;
    const pitchFrame=s.phase==='windup'?s.phaseFrame:p?.released?MOTION_TIMING.pitchRelease+(p.frame||0):0;
    const pitcher=p&&['windup','pitch','contact'].includes(s.phase)?sampleClip('pitch',pitchFrame):sampleClip('ready',s.frame);
    const batter=s.swing?sampleClip(s.swing.bunt?'bunt':'swing',s.swing.frame):sampleClip('ready',s.frame);
    const catcher=s.phase==='result'&&s.lastPitch&&!fp?sampleClip('catch',s.phaseFrame):sampleClip('ready',s.frame);
    let fielder=sampleClip('ready',s.frame);
    if(fp){const pose=fp.fielder?.pose||'ready',clip=fp.fielder?.action?.type||(pose==='run'?'run':pose==='throw'?'throw':pose==='receive'?'receive':pose==='catch'?'catch':pose==='gather'?'gather':'ready');fielder=sampleClip(clip,fp.fielder?.frame||0);}
    s.motion={pitcher,batter,catcher,fielder,stage:fp?.stage||s.phase};
  }
  _recordPitch() {
    const s=this._state,p=s.pitch;
    if(!p||this._pitchRecorded)return;
    this._pitchRecorded=true;
    s.lastPitch={speed:p.speed,type:p.type,x:p.target.x,y:p.target.y,strike:this._isStrike(p.target)};
    s.pitchHistory.unshift({...s.lastPitch,inning:s.inning,half:s.half});
    if(s.pitchHistory.length>20)s.pitchHistory.length=20;
  }
  _result(kind,detail='',extra={}) {
    const s=this._state;
    const title=RESULT_TITLES[kind]||kind;
    this._setPhase('result');s.pitchCharging=false;
    this._timer=kind==='home_run'?2.3:kind==='strike'||kind==='ball'?1:1.5;
    const good=['single','double','triple','home_run','walk'].includes(kind);
    s.lastResult={kind,title,detail,...extra};
    this._message(title,detail,kind==='home_run'?'home':good?'good':kind==='foul'||kind==='ball'?'info':'bad',this._timer);
    this._log(title,detail);this._emit('result',title,detail,{kind,...extra});
  }
  _runner() {return {id:++this._runnerId,name:this._state.batter.name,number:this._state.batter.number,team:this._state.battingTeam};}
  _scoreRuns(count,team=this._state.battingTeam) {
    if(count<=0)return;
    this._state.score[team]+=count;
    this._state.lines[team][this._state.inning-1]=(this._state.lines[team][this._state.inning-1]||0)+count;
    this._emit('score','득점!',`${this._state.teams[team].name} +${count}`,{team,runs:count});
  }
  _nextBatter() {
    const s=this._state;
    s.battingIndex[s.battingTeam]=(s.battingIndex[s.battingTeam]+1)%9;
    s.balls=0;s.strikes=0;
    // Keep the old batter through the result; refresh at ready / side change.
  }
  _walk() {
    const s=this._state;
    let runs=0;
    if(s.bases[0]){
      if(s.bases[1]){if(s.bases[2])runs++;s.bases[2]=s.bases[1];}
      s.bases[1]=s.bases[0];
    }
    s.bases[0]=this._runner();
    this._scoreRuns(runs);this._nextBatter();
    this._result('walk',runs?'밀어내기 득점!':'타자 1루 진루');
    this._checkWalkoff();
  }
  _out(kind,detail='') {
    const s=this._state;
    s.outs++;
    if(kind==='strikeout')s.pitcher.strikeouts++;
    this._nextBatter();
    if(s.outs>=3)this._afterResult='half';
    this._result(kind,detail||(s.outs>=3?'쓰리 아웃! 공수 교대':`${s.outs} 아웃`));
  }
  _resolvePlay() {
    const s=this._state,p=this._pendingPlay,fp=s.fieldPlay;
    if(!p)return this._ready();
    this._pendingPlay=null;
    if(p.kind==='foul'){
      if((p.bunt||s.swing?.bunt)&&s.strikes>=2){this._out('strikeout','2스트라이크 번트 파울');return;}
      s.strikes=Math.min(2,s.strikes+1);this._result('foul',`${s.balls} 볼 · ${s.strikes} 스트라이크`,p);return;
    }
    if(p.kind==='fly_out'){
      if(fp?.flyCaught){
        const next=[null,null,null];let runs=0;
        for(const r of fp.runners){if(r.out)continue;const base=Math.min(4,Math.floor(r.route+1e-7));if(r.scored&&r.tagged)runs++;else if(base>=1&&base<=3)next[base-1]={id:r.id,name:r.name,number:r.number,team:r.team};}
        s.bases=next;if(s.outs<3)this._scoreRuns(runs);this._nextBatter();if(s.outs>=3)this._afterResult='half';this._result('fly_out',s.outs>=3?'쓰리 아웃! 공수 교대':`${s.outs} 아웃`);this._checkWalkoff();
      }else this._out('fly_out');return;
    }
    if(p.kind==='ground_out'){
      // The throw/catch event already selected the actual forced runner. Other
      // runners retain only bases they reached, with no run on a third force out.
      if(fp){
        const next=[null,null,null];let runs=0;
        for(const r of fp.runners){if(r.out)continue;const base=Math.min(4,Math.floor(r.route+1e-7));if(base===4)runs++;else if(base>=1)next[base-1]={id:r.id,name:r.name,number:r.number,team:r.team};}
        if(fp.outRunner!==fp.batterRunner.id&&!fp.runners[0].out){fp.runners[0].to=1;if(!next[0])next[0]={...fp.batterRunner};}
        s.bases=next;if(s.outs<(fp.outRecorded?3:2))this._scoreRuns(runs);
      }
      if(fp?.outRecorded){this._nextBatter();if(s.outs>=3)this._afterResult='half';this._result('ground_out',s.outs>=3?'쓰리 아웃! 공수 교대':`${s.outs} 아웃`);this._checkWalkoff();}
      else this._out('ground_out');return;
    }
    const bases={single:1,double:2,triple:3,home_run:4}[p.kind];
    if(!bases){this._ready();return;}
    let runs=0;const next=[null,null,null];
    if(fp?.runners){
      // Runner paths are captured at contact, so changing live bases cannot
      // spawn a second batter-runner or render a runner at his destination early.
      for(const r of fp.runners){
        if(r.out)continue;
        const base=p.kind==='home_run'?4:Math.min(3,Math.max(r.from,Math.floor(r.route+1e-7)));
        if(r.scored||base===4)runs++;else if(base>=1){const runner={id:r.id,name:r.name,number:r.number,team:r.team};let slot=base-1;while(slot>=0&&next[slot])slot--;if(slot>=0)next[slot]=runner;}
      }
    }else{
      // Version1 save compatibility: its result records only a uniform advance.
      for(let i=2;i>=0;i--){if(!s.bases[i])continue;const target=i+bases;if(target>=3)runs++;else next[target]=s.bases[i];}
      if(bases===4)runs++;else next[bases-1]=this._runner();
    }
    s.bases=next;s.hits[s.battingTeam]++;
    if(p.kind==='home_run')s.stats.homeRuns++;
    if(p.kind!=='home_run'&&['match','watch'].includes(s.mode)&&s.half==='bottom'&&s.inning>=s.innings)runs=Math.min(runs,Math.max(0,s.score[0]-s.score[1]+1));
    this._scoreRuns(runs);this._nextBatter();
    this._result(p.kind,`${Math.round(p.distance)} m${runs?` · ${runs}점 득점`:''}`,p);this._checkWalkoff();
  }
  _checkWalkoff() {
    const s=this._state;
    if(['match','watch'].includes(s.mode)&&s.half==='bottom'&&s.inning>=s.innings&&s.score[1]>s.score[0]){
      this._afterResult='end';
      s.message.detail=`끝내기! ${s.teams[1].name} 승리`;
    }
  }
  _resolvePitch() {
    const s=this._state;
    this._recordPitch();
    if(this._swung||this._isStrike(s.pitch.target)){
      s.strikes++;
      if(s.strikes>=3)this._out('strikeout',this._swung?'헛스윙 삼진!':'루킹 삼진!');
      else this._result('strike',this._swung?'헛스윙':`${s.balls} 볼 · ${s.strikes} 스트라이크`);
    }else{
      s.balls++;
      if(s.balls>=4)this._walk();
      else this._result('ball',`${s.balls} 볼 · ${s.strikes} 스트라이크`);
    }
  }
  _ready() {
    const s=this._state;
    this._setPhase('ready');s.pitch=null;s.fieldPlay=null;s.swing=null;s.windup=0;s.pitchCharging=false;s.pitchCharge=0;
    this._pendingPlay=null;this._contactPlay=null;this._swung=false;this._pitchRecorded=false;this._afterResult='ready';this._timer=.85;
    this._refreshRoles();
  }
  _beginHalfChange() {
    const s=this._state;
    if(['match','watch'].includes(s.mode)){
      if(s.half==='top'&&s.inning>=s.innings&&s.score[1]>s.score[0])return this._finish();
      if(s.half==='bottom'&&s.inning>=s.innings&&(s.score[0]!==s.score[1]||s.inning>=12))return this._finish();
    }
    this._setPhase('change');this._timer=1.8;s.pitch=null;s.fieldPlay=null;
    this._message('CHANGE','공수 교대','info',1.8);this._log('공수 교대',`${s.inning}회 ${s.half==='top'?'초':'말'} 종료`);this._emit('change','공수 교대');
  }
  _advanceHalf() {
    const s=this._state;
    if(s.mode==='batting'||s.mode==='pitching')s.inning++;
    else if(s.half==='top')s.half='bottom';
    else{s.half='top';s.inning++;}
    s.outs=0;s.balls=0;s.strikes=0;s.bases=[null,null,null];s.aim={x:0,y:0};
    this._ready();
    this._message(`${s.inning}회 ${s.half==='top'?'초':'말'}`,s.userBatting?'공격 · 타격 준비':s.userPitching?'수비 · 투구 준비':'관전','info',1.1);
  }
  _finish() {
    const s=this._state;
    this._setPhase('ended');s.running=false;s.paused=false;s.pitchCharging=false;s.pitch=null;s.fieldPlay=null;this._pendingPlay=null;
    const winner=s.score[0]===s.score[1]?'무승부':`${s.teams[s.score[0]>s.score[1]?0:1].name} 승리`;
    this._message('GAME SET',`${s.score[0]} : ${s.score[1]} · ${winner}`,'home',99999);
    this._log('경기 종료',s.message.detail);this._emit('ended','GAME SET',s.message.detail);
  }
  update(dt) {
    const s=this._state;
    if(!s.running||s.paused||!Number.isFinite(dt)||dt<=0)return;
    this._accumulator+=Math.min(dt,.5)*SIM_HZ;
    const ticks=Math.floor(this._accumulator+1e-8);this._accumulator=Math.max(0,this._accumulator-ticks);
    if(this._accumulator<1e-8)this._accumulator=0;
    for(let i=0;i<ticks&&s.running&&!s.paused;i++)this._step();
  }
  stepFrame() {
    if(!this._state.running||this._state.phase==='ended')return false;
    const paused=this._state.paused;this._state.paused=false;this._accumulator=0;this._step();if(this._state.phase!=='ended')this._state.paused=paused;return true;
  }
  _step() {
    const s=this._state,dt=1/SIM_HZ;s.frame++;s.phaseFrame++;s.time=s.frame/SIM_HZ;s.messageTtl=Math.max(0,s.messageTtl-dt);
    if(s.swing){s.swing.frame=Math.min(s.swing.durationFrames,s.swing.frame+1);s.swing.progress=Math.min(1,s.swing.frame/s.swing.durationFrames);}
    if(s.cheats.infiniteStamina)this._pitchers.forEach(p=>p.stamina=100);
    if(s.phase==='ready'){
      this._timer=Math.max(0,this._timer-dt);
      if(this._timer<1e-8&&!s.userPitching&&s.options.autoPitch)this._queueCpuPitch();
    }else if(s.phase==='windup'){
      s.windup=Math.min(1,s.phaseFrame/MOTION_TIMING.pitchRelease);
      if(s.pitch.controlled)s.pitch.target={...s.aim};
      if(s.cheats.autoAim&&s.userBatting)this.setAim(s.pitch.target.x,s.pitch.target.y);
      if(s.phaseFrame>=MOTION_TIMING.pitchRelease)this._releaseBall();
    }else if(s.phase==='pitch'){
      s.pitch.frame++;s.pitch.progress=Math.min(1.3,s.pitch.frame/s.pitch.durationFrames);
      if(s.cheats.autoAim&&s.userBatting)this.setAim(s.pitch.target.x,s.pitch.target.y);
      const lead=MOTION_TIMING.swingContact/s.pitch.durationFrames;
      if(!s.userBatting&&this._cpuWillSwing&&!this._swung&&s.pitch.progress>=this._cpuSwingTime-lead)this._swing(false,true);
      if(s.swing&&!s.swing.evaluated&&s.swing.frame>=s.swing.contactFrame)this._evaluateSwing();
      if(s.phase==='pitch'&&s.pitch.progress>=1.3&&(!s.swing||s.swing.evaluated))this._resolvePitch();
    }else if(s.phase==='contact'){
      if(s.phaseFrame>=MOTION_TIMING.contactHold){const next=this._contactPlay;this._beginField(next.kind,next.info);}
    }else if(s.phase==='field')this._updateField();
    else if(s.phase==='result'){
      this._timer-=dt;
      if(s.fieldPlay){const p=s.fieldPlay;p.stageFrame++;this._stepFieldActions(p);if(p.fielder&&!p.fielder.action)p.fielder.frame++;if(p.possession!==null&&p.fielders?.[p.possession]){const f=p.fielders[p.possession];p.ball={x:f.x,y:f.y,z:6+(f.lift||0),visible:true,owner:f.index};}}
      if(this._timer<1e-8){if(this._afterResult==='half')this._beginHalfChange();else if(this._afterResult==='end')this._finish();else this._ready();}
    }else if(s.phase==='change'){
      this._timer-=dt;if(this._timer<1e-8)this._advanceHalf();
    }
    this._refreshMotion();
  }
  _cancelAction() {
    this._pendingPlay=null;this._afterResult='ready';this._ready();
  }
  command(name,payload={}) {
    const s=this._state;
    if(name==='setTeams'){
      const away=TEAMS.find(t=>t.id===payload.away),home=TEAMS.find(t=>t.id===payload.home);
      if(!away||!home||away.id===home.id)return false;
      this.reset({away:away.id,home:home.id});return true;
    }
    if(name==='setMode'){
      if(!MODES.includes(payload.mode))return false;
      this.reset({mode:payload.mode});return true;
    }
    if(name==='pitch')return this.beginPitch();
    if(name==='testPitch'){
      if(s.phase==='ended'||!PITCHES.some(p=>p.id===payload.type))return false;
      this._cancelAction();this._queuePitch(payload.type,{x:clamp(payload.target?.x,-1.5,1.5),y:clamp(payload.target?.y,-1.5,1.5)},.75,false);return true;
    }
    if(name==='testPlay'&&!['single','double','triple','home_run','fly_out','ground_out','foul'].includes(payload.kind))return false;
    if(name==='scenario'){
      if(!['normal','bases_loaded','two_outs','full_count','walk_off'].includes(payload.id))return false;
      if(s.phase==='ended')this.reset();
      this._cancelAction();
      const t=this._state;t.balls=0;t.strikes=0;t.outs=0;t.bases=[null,null,null];
      if(payload.id==='bases_loaded'){t.bases=[this._runner(),this._runner(),this._runner()];t.outs=1;}
      if(payload.id==='two_outs'){t.outs=2;t.bases=[null,this._runner(),null];}
      if(payload.id==='full_count'){t.balls=3;t.strikes=2;}
      if(payload.id==='walk_off'){
        t.mode='match';this._settings.mode='match';t.inning=t.innings;t.half='bottom';t.userTeam=1;this._settings.userTeam=1;
        t.score=[3,3];t.lines=[Array(t.innings).fill(0),Array(t.innings).fill(0)];t.lines[0][0]=3;t.lines[1][0]=3;t.outs=1;
        this._refreshRoles();t.bases=[null,null,this._runner()];
      }
      this._refreshRoles();this._message('상황 설정',payload.id,'info',1.2);this._log('상황 설정',payload.id);this._emit('scenario','상황 설정',payload.id);return true;
    }
    if(!['loadBases','clearBases','resetCount','nextHalf','homeRun','strikeout','walk','addRun','testPlay'].includes(name))return false;
    if(s.phase==='ended')return false;
    // A queued third out is already final. Settle that half before accepting a
    // developer mutation, so cancelling an animation cannot leave three outs
    // in a live ready state or charge a hit to the wrong team.
    if(s.outs>=3){
      this._beginHalfChange();
      if(s.phase==='ended')return false;
      if(name==='nextHalf')return true;
      this._advanceHalf();
    }
    this._cancelAction();
    if(name==='loadBases'){s.bases=[this._runner(),this._runner(),this._runner()];this._message('만루 상황','주자 1 · 2 · 3루','info',1.2);}
    if(name==='clearBases'){s.bases=[null,null,null];this._message('주자 초기화','','info',1.2);}
    if(name==='resetCount'){s.balls=0;s.strikes=0;s.outs=0;this._message('카운트 초기화','','info',1.2);}
    if(name==='nextHalf'){this._beginHalfChange();}
    if(name==='homeRun'){this._beginField('home_run',{distance:125,height:38,quality:1,timing:0,angle:.2,forced:true});}
    if(name==='testPlay'){this._beginField(payload.kind,{forced:true,quality:.85,timing:0,angle:payload.kind==='triple'?.5:.15});}
    if(name==='strikeout'){this._out('strikeout','테스트 삼진');}
    if(name==='walk'){this._walk();}
    if(name==='addRun'){
      const team=payload.team===1?1:0;this._scoreRuns(1,team);this._message('득점 추가',s.teams[team].name,'good',1.2);
      if(team===1){this._checkWalkoff();if(this._afterResult==='end'){this._setPhase('result');this._timer=1.2;}}
    }
    this._refreshMotion();this._emit('command',name);return true;
  }
  exportState() {
    return copy({version:2,state:this._state,internal:{accumulator:this._accumulator,contactPlay:this._contactPlay,fieldInput:this._fieldInput,fielderLock:this._fielderLock,runnerCommand:this._runnerCommand,settings:this._settings,seed:this._seed,timer:this._timer,afterResult:this._afterResult,pendingPlay:this._pendingPlay,swung:this._swung,pitchRecorded:this._pitchRecorded,cpuWillSwing:this._cpuWillSwing,cpuSwingTime:this._cpuSwingTime,cpuAim:this._cpuAim,chargeDirection:this._chargeDirection,runnerId:this._runnerId,pitchers:this._pitchers}});
  }
  importState(data) {
    // Validate the entire snapshot before mutating the live match. No executable data is accepted.
    let d;
    try {
      const encoded=typeof data==='string'?data:JSON.stringify(data);
      if(encoded.length>500000)throw new Error('저장 파일이 너무 큽니다.');
      d=JSON.parse(encoded);
      const check=(condition,message='올바른 경기 저장 파일이 아닙니다.')=>{if(!condition)throw new Error(message);};
      const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
      const integer=(v,min,max)=>Number.isInteger(v)&&num(v,min,max);
      const bool=v=>typeof v==='boolean';
      const point=(v,bound=2)=>v&&num(v.x,-bound,bound)&&num(v.y,-bound,bound);
      const text=(v,max=500)=>typeof v==='string'&&v.length<=max;
      const scan=o=>{if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){check(!['__proto__','prototype','constructor'].includes(k));if(typeof o[k]==='object')scan(o[k]);}};
      scan(d);check([1,2].includes(d?.version)&&d.state&&d.internal);
      const legacy=d.version===1;
      const s=d.state,i=d.internal;
      if(legacy){
        s.frame=Math.round(s.time*SIM_HZ);s.phaseFrame=s.phase==='windup'?Math.round(s.windup*MOTION_TIMING.pitchRelease):0;s.time=s.frame/SIM_HZ;s.motion={};s.options.autoField=true;
        i.accumulator=0;i.contactPlay=null;i.fieldInput={x:0,y:0};i.fielderLock=false;i.runnerCommand='auto';
        s.pitchCharging=false;s.pitchCharge=0;
        if(s.pitch){s.pitch.durationFrames=Math.round(s.pitch.duration*SIM_HZ);s.pitch.frame=Math.round(s.pitch.progress*s.pitch.durationFrames);s.pitch.controlled=false;s.pitch.targetLocked=true;s.pitch.released=s.phase!=='windup';}
        if(s.swing){s.swing.durationFrames=CLIPS[s.swing.bunt?'bunt':'swing'].durationFrames;s.swing.frame=Math.round(s.swing.progress*s.swing.durationFrames);s.swing.contactFrame=s.swing.bunt?MOTION_TIMING.buntContact:MOTION_TIMING.swingContact;s.swing.evaluated=true;s.swing.cpu=!s.userBatting;s.swing.aim={...s.aim};}
      }

      // Version2 saves predate action/return metadata. Default only absent
      // optional fields, then validate before replacing the running match.
      if(!legacy&&s.fieldPlay){
        const f=s.fieldPlay;
        if(f.flyCaught===undefined)f.flyCaught=false;if(f.catchFrame===undefined)f.catchFrame=null;if(f.lastFieldEvent===undefined)f.lastFieldEvent=null;
        if(Array.isArray(f.fielders))for(const actor of f.fielders){if(actor.action===undefined)actor.action=null;if(actor.actionCooldown===undefined)actor.actionCooldown=0;if(actor.lift===undefined)actor.lift=0;}
        if(Array.isArray(f.runners))for(const runner of f.runners){if(runner.tagged===undefined)runner.tagged=false;if(runner.returning===undefined)runner.returning=false;}
      }

      check(integer(s.inning,1,10000)&&[1,3,6,9].includes(s.innings)&&['top','bottom'].includes(s.half));
      check(MODES.includes(s.mode)&&PHASES.includes(s.phase)&&[0,1].includes(s.userTeam)&&[0,1].includes(s.battingTeam));
      check(s.battingTeam===(s.half==='top'?0:1));
      check(integer(s.balls,0,3)&&integer(s.strikes,0,2)&&integer(s.outs,0,3));
      for(const key of ['score','hits','errors'])check(Array.isArray(s[key])&&s[key].length===2&&s[key].every(v=>integer(v,0,1000000)));
      check(Array.isArray(s.lines)&&s.lines.length===2&&s.lines.every(a=>Array.isArray(a)&&a.length>=s.inning&&a.length<=10000&&a.every(v=>integer(v,0,1000000))));
      check(s.lines.every((a,j)=>a.reduce((n,v)=>n+v,0)===s.score[j]),'점수와 이닝 기록이 일치하지 않습니다.');
      check(Array.isArray(s.battingIndex)&&s.battingIndex.length===2&&s.battingIndex.every(v=>integer(v,0,8)));
      const player=p=>p&&text(p.name,40)&&integer(p.number,0,99)&&text(p.position,30)&&num(p.avg,0,1)&&integer(p.hr,0,1000);
      check(Array.isArray(s.teams)&&s.teams.length===2&&s.teams.every(t=>TEAMS.some(x=>x.id===t.id)&&Array.isArray(t.players)&&t.players.length===9&&t.players.every(player)));
      check(Array.isArray(s.bases)&&s.bases.length===3&&s.bases.every(r=>r===null||(r&&integer(r.id,1,10000000)&&text(r.name,40)&&integer(r.number,0,99)&&[0,1].includes(r.team))));
      check(bool(s.running)&&bool(s.paused)&&num(s.time,0,100000000)&&point(s.aim,1)&&bool(s.power)&&bool(s.pitchCharging)&&num(s.pitchCharge,0,1));
      check(PITCHES.some(p=>p.id===s.pitchType)&&num(s.windup,0,1));
      check(s.options&&DIFFICULTIES.includes(s.options.difficulty)&&bool(s.options.autoPitch)&&bool(s.options.showTrail)&&bool(s.options.autoField));
      check(integer(s.frame,0,6000000000)&&integer(s.phaseFrame,0,6000000000)&&Math.abs(s.time-s.frame/SIM_HZ)<1e-6);
      check(num(i.accumulator,0,1)&&point(i.fieldInput,1)&&bool(i.fielderLock)&&['auto','advance','hold','retreat'].includes(i.runnerCommand));
      check(s.cheats&&CHEATS.every(k=>bool(s.cheats[k])));
      check(s.stats&&['pitches','swings','contacts','homeRuns','perfectHits'].every(k=>integer(s.stats[k],0,10000000)));
      check(s.message&&text(s.message.title)&&text(s.message.detail)&&['info','good','bad','home'].includes(s.message.tone)&&num(s.messageTtl,0,100000));
      check(Array.isArray(s.logs)&&s.logs.length<=100&&s.logs.every(l=>num(l.time,0,100000000)&&text(l.title)&&text(l.detail)));
      check(Array.isArray(s.pitchHistory)&&s.pitchHistory.length<=20&&s.pitchHistory.every(p=>num(p.speed,50,200)&&PITCHES.some(v=>v.id===p.type)&&point(p)&&bool(p.strike)));
      if(s.pitch)check(PITCHES.some(p=>p.id===s.pitch.type)&&num(s.pitch.progress,0,1.3)&&num(s.pitch.duration,.2,5)&&num(s.pitch.speed,50,200)&&point(s.pitch.target)&&num(s.pitch.breakX,-2,2)&&num(s.pitch.breakY,-2,2));
      if(['windup','pitch','contact'].includes(s.phase))check(!!s.pitch);
      if(s.pitch)check(integer(s.pitch.frame,0,1000)&&integer(s.pitch.durationFrames,12,300)&&bool(s.pitch.controlled)&&bool(s.pitch.targetLocked)&&bool(s.pitch.released));
      if(s.swing)check(num(s.swing.progress,0,1)&&bool(s.swing.contact)&&bool(s.swing.bunt)&&integer(s.swing.frame,0,100)&&integer(s.swing.durationFrames,1,100)&&integer(s.swing.contactFrame,1,20)&&bool(s.swing.evaluated)&&bool(s.swing.cpu)&&point(s.swing.aim,2.2));
      if(s.swing?.launch){const a=s.swing.launch;check(num(a.angle,-2,2)&&num(a.height,0,80)&&num(a.distance,0,200));}
      const kinds=['single','double','triple','home_run','fly_out','ground_out','foul'];
      if(s.fieldPlay)check(kinds.includes(s.fieldPlay.kind)&&num(s.fieldPlay.progress,0,1)&&num(s.fieldPlay.duration,.2,20)&&num(s.fieldPlay.angle,-2,2)&&num(s.fieldPlay.distance,0,200)&&num(s.fieldPlay.height,0,80));
      if(s.phase==='field')check(s.fieldPlay&&i.pendingPlay&&s.fieldPlay.kind===i.pendingPlay.kind&&(legacy||s.fieldPlay.resolved===false));
      if(i.pendingPlay)check(s.phase==='field');
      if(i.contactPlay)check(s.phase==='contact');
      if(s.phase==='contact')check(s.swing?.contact&&i.contactPlay&&kinds.includes(i.contactPlay.kind)&&i.contactPlay.info);
      if(i.contactPlay)check(kinds.includes(i.contactPlay.kind)&&num(i.contactPlay.info.quality,0,1)&&num(i.contactPlay.info.timing,-2,2)&&num(i.contactPlay.info.distance,0,200)&&num(i.contactPlay.info.height,0,80)&&num(i.contactPlay.info.angle,-2,2)&&bool(i.contactPlay.info.forced)&&bool(i.contactPlay.info.bunt));
      if(s.fieldPlay&&!legacy){
        const f=s.fieldPlay,world=v=>v&&num(v.x,-300,900)&&num(v.y,-300,900);
        check(integer(f.frame,0,100000)&&integer(f.totalFrames,1,2000)&&integer(f.flightFrames,1,1000)&&world(f.landing));
        check(['flight','chase','catch','gather','hold','throw','receive','settle'].includes(f.stage)&&integer(f.stageFrame,0,100000)&&integer(f.stageDuration,1,2000));
        check(integer(f.selected,0,8)&&(f.possession===null||integer(f.possession,0,8))&&bool(f.bounced)&&bool(f.forced)&&bool(f.resolved)&&bool(f.received)&&bool(f.outRecorded));
        check(['auto','advance','hold','retreat'].includes(f.runnerCommand)&&f.runnerCommand===i.runnerCommand&&world(f.ball)&&num(f.ball.z,0,100)&&bool(f.ball.visible)&&(f.ball.owner===null||integer(f.ball.owner,0,8)));
        check(Array.isArray(f.fielders)&&f.fielders.length===9&&f.fielders.every((v,n)=>world(v)&&v.index===n&&text(v.pose,20)&&integer(v.frame,0,100000)&&integer(v.lift,0,11)&&integer(v.actionCooldown,0,MOTION_TIMING.fieldCooldown)));
        for(const actor of f.fielders)if(actor.action!==null){
          const a=actor.action;check(a&&['jump','dive'].includes(a.type)&&point(a.dir,1));
          const duration=a.type==='jump'?MOTION_TIMING.fieldJump:MOTION_TIMING.fieldDive,active=a.type==='jump'?16:10;
          check(a.durationFrames===duration&&a.activeFrames===active&&integer(a.frame,0,duration-1)&&actor.frame===a.frame);
          check(a.type!=='dive'||actor.index!==0&&Math.abs(Math.hypot(a.dir.x,a.dir.y)-1)<1e-6);
          check(actor.lift===(a.type==='jump'&&a.frame<16?(JUMP_LIFT[a.frame]||0):0));
        }
        check(bool(f.flyCaught)&&(f.catchFrame===null||integer(f.catchFrame,0,f.frame)));
        if(f.lastFieldEvent!==null){const e=f.lastFieldEvent;check(e&&['catch','fly_out','force_out'].includes(e.type)&&integer(e.frame,0,f.frame)&&integer(e.fielder,0,8)&&['air','ground','throw','touch'].includes(e.method));if(e.type==='force_out')check(integer(e.base,1,4)&&integer(e.runner,1,10000000));}

        const savedRunner=r=>r&&integer(r.id,1,10000000)&&text(r.name,40)&&integer(r.number,0,99)&&[0,1].includes(r.team);
        check(Array.isArray(f.preBases)&&f.preBases.length===3&&f.preBases.every(r=>r===null||savedRunner(r))&&Array.isArray(f.runners)&&f.runners.length>=1&&f.runners.length<=4);
        check(new Set(f.runners.map(r=>r.id)).size===f.runners.length);
        if(['gather','hold','throw','receive','settle','catch'].includes(f.stage))check(f.possession!==null);
        if(f.stage==='throw')check(!!f.throw);
        check(f.runners.every(r=>world(r)&&integer(r.id,1,10000000)&&text(r.name,40)&&integer(r.number,0,99)&&[0,1].includes(r.team)&&integer(r.from,0,3)&&integer(r.to,0,4)&&num(r.route,0,4)&&num(r.progress,0,1)&&bool(r.scored)&&bool(r.out)&&bool(r.arrived)&&bool(r.tagged)&&bool(r.returning)));
        check(savedRunner(f.batterRunner)&&f.runners[0].id===f.batterRunner.id);
        if(f.flyCaught)check(f.kind==='fly_out'&&f.outRecorded&&f.runners[0].out&&f.catchFrame!==null&&s.outs>0);
        if(f.throw)check([1,2,3,4].includes(f.throw.base)&&world(f.throw.from)&&world(f.throw.to)&&integer(f.throw.frame,0,100000)&&integer(f.throw.windupFrames,0,100)&&integer(f.throw.durationFrames,1,1000)&&num(f.throw.progress,0,1)&&integer(f.throw.receiver,0,8));
      }

      if(i.pendingPlay)check(kinds.includes(i.pendingPlay.kind)&&num(i.pendingPlay.quality,0,1)&&num(i.pendingPlay.timing,-2,2)&&num(i.pendingPlay.distance,0,200));
      check(integer(i.seed,0,4294967295)&&num(i.timer,-1,10)&&['ready','half','end'].includes(i.afterResult));
      check(bool(i.swung)&&bool(i.pitchRecorded)&&bool(i.cpuWillSwing)&&num(i.cpuSwingTime,.5,1.5)&&point(i.cpuAim,2.2)&&[-1,1].includes(i.chargeDirection)&&integer(i.runnerId,0,10000000));
      check(Array.isArray(i.pitchers)&&i.pitchers.length===2&&i.pitchers.every(p=>player(p)&&num(p.stamina,0,100)&&integer(p.pitchCount,0,10000000)&&integer(p.strikeouts,0,10000000)));
      check(i.settings&&[1,3,6,9].includes(i.settings.innings)&&DIFFICULTIES.includes(i.settings.difficulty)&&MODES.includes(i.settings.mode)&&[0,1].includes(i.settings.userTeam)&&TEAMS.some(t=>t.id===i.settings.away)&&TEAMS.some(t=>t.id===i.settings.home)&&integer(i.settings.seed,0,4294967295));
      // Replace display metadata with trusted built-in team data; preserve player progress separately.
      s.teams=s.teams.map(t=>copy(TEAMS.find(v=>v.id===t.id)));
      this._state=s;this._settings=i.settings;this._seed=i.seed;this._timer=i.timer;this._afterResult=i.afterResult;this._pendingPlay=i.pendingPlay;
      this._swung=i.swung;this._pitchRecorded=i.pitchRecorded;this._cpuWillSwing=i.cpuWillSwing;this._cpuSwingTime=i.cpuSwingTime;this._cpuAim=i.cpuAim;
      this._chargeDirection=i.chargeDirection;this._runnerId=i.runnerId;this._pitchers=i.pitchers;
      this._accumulator=i.accumulator;this._contactPlay=i.contactPlay;this._fieldInput=i.fieldInput;this._fielderLock=i.fielderLock;this._runnerCommand=i.runnerCommand;
      this._refreshRoles(true);
      if(legacy&&s.fieldPlay&&s.phase==='field'){
        const old=copy(s.fieldPlay),pending=copy(i.pendingPlay);this._beginField(old.kind,{...old,...pending,forced:true});
        const f=s.fieldPlay;f.frame=Math.floor(old.progress*f.totalFrames);f.progress=old.progress;
      }
      if(s.fieldPlay?.fielders)this._updateFieldVisuals();this._refreshMotion();
      this._emit('import','경기 불러오기','저장한 시점에서 이어집니다');return true;
    } catch(error) {throw new Error(error.message||'저장 파일을 읽을 수 없습니다.');}
  }
}
