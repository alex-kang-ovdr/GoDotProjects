import {SIM_HZ, MOTION_TIMING} from './timing.js';

const $=id=>document.getElementById(id);
const PHASE={ready:'대기',windup:'투구 준비',pitch:'투구',contact:'타격 접촉',field:'수비 · 주루',result:'판정',change:'공수 교대',ended:'경기 종료'};
const STAGE={flight:'타구 비행',bounce:'바운드',chase:'추적',catch:'포구',gather:'송구 준비',hold:'공 보유',throw:'송구',receive:'수신',settle:'플레이 종료',roll:'땅볼',home_run:'홈런'};
const POSE={ready:'대기',set:'셋 포지션',lift:'다리 들기',coil:'몸 모으기',stride:'내딛기',release:'릴리스',follow:'후속 동작',recover:'복귀',load:'스윙 준비',accelerate:'스윙',contact:'접촉',extend:'배트 내밀기',hold:'유지',catch:'포구',gather:'공 모으기',throw:'송구',reach:'받기 준비',receive:'수신',jump:'점프',dive:'다이빙',run0:'달리기 1',run1:'달리기 2',run2:'달리기 3',run3:'달리기 4'};
const ACTORS=[['pitcher','투수'],['batter','타자'],['catcher','포수'],['fielder','야수']];

/** Records real engine snapshots. Scrubbing restores the simulation, including
 * its random seed and pending event, rather than displaying a detached pose. */
export class MotionLab {
  constructor(game,renderer,{changed=()=>{},message=()=>{},getSpeed=()=>1,setSpeed=()=>{}}={}){
    Object.assign(this,{game,renderer,changed,message,getSpeed,setSpeed});
    this.enabled=false;this.history=[];this.cursor=-1;this.accumulator=0;this.script=null;this.returnSnapshot=null;this.trackNodes=new Map();
    for(const [key,label] of ACTORS){
      const row=document.createElement('div');row.className='motion-track';
      const actor=document.createElement('span');actor.textContent=label;
      const pose=document.createElement('strong'),frame=document.createElement('small'),bar=document.createElement('progress');
      bar.max=1;bar.value=0;bar.setAttribute('aria-label',`${label} 모션 진행`);
      row.append(actor,pose,frame,bar);$('motionTracks').append(row);this.trackNodes.set(key,{pose,frame,bar});
    }
    $('motionStart').addEventListener('click',()=>this.run($('motionScenario').value));
    $('motionPause').addEventListener('click',()=>{
      if(!game.state.running){if(game.state.phase==='ended')return;game.start();}else game.togglePause();
      this.accumulator=0;this.changed();
    });
    $('motionBack').addEventListener('click',()=>this.step(-1));
    $('motionNext').addEventListener('click',()=>this.step(1));
    $('motionSeek').addEventListener('input',()=>this.seek(Number($('motionSeek').value)));
    $('motionRestore').addEventListener('click',()=>this.restore());
    $('motionSpeed').addEventListener('change',()=>{this.setSpeed(Number($('motionSpeed').value));this.changed();});
  }
  setEnabled(value){this.enabled=!!value;this.accumulator=0;if(value&&!this.history.length)this.record();}
  resetRecording(){this.script=null;this.history=[];this.cursor=-1;this.accumulator=0;}
  detach(){this.returnSnapshot=null;this.resetRecording();}
  record(){
    if(this.cursor<this.history.length-1)this.history.length=this.cursor+1;
    this.history.push({game:this.game.exportState(),script:this.script?{...this.script}:null});
    if(this.history.length>600)this.history.shift();
    this.cursor=this.history.length-1;
  }
  run(id){
    const g=this.game,s=g.state;
    if(!this.returnSnapshot)this.returnSnapshot={game:g.exportState(),speed:this.getSpeed()};
    const pitch=s.pitchType;
    g.reset({mode:['pitch','ground_out','fly_out','jump','dive'].includes(id)?'pitching':'batting',userTeam:s.userTeam,innings:s.innings,difficulty:s.options.difficulty,away:s.teams[0].id,home:s.teams[1].id,seed:20261206});
    g.setOption('autoPitch',false);g.setOption('autoField',true);g.start();
    this.history=[];this.cursor=-1;this.accumulator=0;this.script={id,pendingSwing:['swing','power','bunt','miss'].includes(id),pendingAction:['jump','dive'].includes(id)};
    if(['jump','dive'].includes(id))g.command('testPlay',{kind:id==='jump'?'fly_out':'double'});
    else if(['ground_out','fly_out','double','home_run'].includes(id))g.command('testPlay',{kind:id});
    else if(id==='pitch'){g.setPitchType(pitch);g.beginPitch();}
    else{
      if(id==='power')g.togglePower();
      if(id!=='miss'){g.setCheat('autoAim',true);g.setCheat('perfectContact',true);}else g.setAim(1,-1);
      g.command('testPitch',{type:pitch,target:{x:0,y:0}});
    }
    this.record();this.changed();
  }
  beforeTick(){
    const script=this.script,s=this.game.state;
    if(script?.pendingAction&&s.phase==='field'&&s.fieldPlay.frame>=Math.floor(s.fieldPlay.flightFrames*.55)){
      const p=s.fieldPlay,f=p.fielders[p.selected],dx=p.landing.x-f.x,dy=p.landing.y-f.y,length=Math.hypot(dx,dy);
      this.game.setFieldInput(script.id==='dive'?(length?dx/length:1):0,script.id==='dive'&&length?dy/length:0);
      if(this.game.fieldAction(script.id)||p.possession!==null)script.pendingAction=false;
      this.game.setFieldInput(0,0);
    }
    if(!script?.pendingSwing||s.phase!=='pitch'||!s.pitch)return;
    const contact=script.id==='bunt'?MOTION_TIMING.buntContact:MOTION_TIMING.swingContact;
    const threshold=script.id==='miss'?.25:Math.max(0,1-contact/(SIM_HZ*s.pitch.duration));
    if(s.pitch.progress>=threshold&&this.game.swing({bunt:script.id==='bunt'}))script.pendingSwing=false;
  }
  afterTick(){
    if(this.script&&['result','change','ended'].includes(this.game.state.phase)){
      this.script=null;if(this.game.state.running&&!this.game.state.paused)this.game.togglePause();
    }
  }
  advance(dt){
    const g=this.game;
    if(!this.enabled&&!this.script){
      const before=g.state.frame;g.update(dt);
      // Unrecorded play invalidates the old cursor; +1F must advance the live
      // match rather than jump to an older recording from a previous visit.
      if(g.state.frame!==before){this.history=[];this.cursor=-1;}
      return;
    }
    if(!g.state.running||g.state.paused){this.accumulator=0;return;}
    this.accumulator+=dt;
    while(this.accumulator+1e-9>=1/SIM_HZ&&g.state.running&&!g.state.paused){
      this.beforeTick();g.stepFrame();this.afterTick();this.record();this.accumulator=Math.max(0,this.accumulator-1/SIM_HZ);
    }
  }
  step(direction){
    const g=this.game;this.accumulator=0;
    if(direction<0){this.seek(this.cursor-1);return;}
    if(this.cursor>=0&&this.cursor<this.history.length-1){this.seek(this.cursor+1);return;}
    if(g.state.phase==='ended'){this.message('새 동작을 선택해 재생하세요.');return;}
    if(!g.state.running)g.start();
    if(!this.history.length)this.record();
    if(g.state.paused)g.togglePause();
    this.beforeTick();g.stepFrame();this.afterTick();
    if(g.state.running&&!g.state.paused)g.togglePause();
    this.record();this.changed();
  }
  seek(index){
    if(index<0||index>=this.history.length)return;
    this.cursor=index;this.accumulator=0;this.script=this.history[index].script?{...this.history[index].script}:null;
    this.game.importState(this.history[index].game);
    if(this.game.state.running&&!this.game.state.paused)this.game.togglePause();
    this.changed();
  }
  restore(){
    if(!this.returnSnapshot)return;
    const saved=this.returnSnapshot;this.detach();this.game.importState(saved.game);this.setSpeed(saved.speed);
    if(this.game.state.running&&!this.game.state.paused)this.game.togglePause();
    this.record();this.changed();
  }
  update(){
    const s=this.game.state,f=s.fieldPlay;
    $('motionFrame').textContent=`${s.frame||0}F`;
    $('motionStage').textContent=f&&s.phase==='field'?(f.kind==='home_run'&&f.frame>=f.flightFrames?'홈런 주루':STAGE[f.stage]||f.stage):PHASE[s.phase]||s.phase;
    $('motionSeek').max=Math.max(0,this.history.length-1);$('motionSeek').value=Math.max(0,this.cursor);$('motionSeek').disabled=this.history.length<2;
    $('motionBack').disabled=this.cursor<=0;$('motionNext').disabled=s.phase==='ended'&&this.cursor>=this.history.length-1;
    $('motionPause').textContent=s.running&&!s.paused?'일시정지':'재개';$('motionRestore').hidden=!this.returnSnapshot;
    $('motionSpeed').value=String(this.getSpeed());
    for(const [key,nodes] of this.trackNodes){
      const track=s.motion?.[key];nodes.pose.textContent=track?(POSE[track.pose]||track.pose||track.clip):'대기';
      nodes.frame.textContent=track?`${track.frame+1}/${track.durationFrames||track.total||1}F · ${track.index+1}번 포즈`:'—';
      nodes.bar.value=track?Math.min(1,(track.frame+1)/(track.durationFrames||track.total||1)):0;
    }
    const ball=f?.ball;
    $('motionBall').textContent=ball?(!ball.visible?'화면 밖':ball.owner!=null&&ball.owner!=='flight'?`소유 ${typeof ball.owner==='number'?ball.owner+1:ball.owner}`:`높이 ${(ball.z||0).toFixed(1)}`):s.phase==='windup'?'릴리스 전':s.phase==='pitch'?'투구 비행':'—';
    $('motionContact').textContent=s.swing?(s.swing.contact?'컨택':s.swing.evaluated?'헛스윙':`입력 후 ${s.swing.frame??Math.round(s.swing.progress*22)}F`):'—';
    $('motionVerdict').textContent=s.phase==='result'||s.phase==='ended'?(s.lastResult?.title||'—'):'진행 중';
  }
}
