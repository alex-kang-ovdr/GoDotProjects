import {findTechnique} from './technique-catalog.js';

const NORMALS=['lp','lk','hp','hk'];
const WAIT_STATES=new Set(['attack','max','land','backstepLand','jumpStart','roll']);
const reply=(allowed,reason='',extra={})=>({allowed,reason,...extra});
function context(arena,player,id){const f=arena.fighters[player];return {f,target:arena.fighters[1-player],entry:f&&findTechnique(f.id,id,arena.motionData)};}
function chainReady(f,entry){return f.state==='attack'&&f.moveKey===entry.followup&&f.move?.rekka&&f.rekkaStep<2&&f.stateFrame<f.move.startup+f.move.active+18;}
function validRequest(arena,player,q){return q&&q.fighter===arena.fighters[player]&&q.round===arena.round&&q.fighter.id===q.fighterId&&arena.phase==='fight';}

export function techniqueStatus(arena,player,id){
 if(!Number.isInteger(player)||player<0||player>1)return reply(false,'플레이어를 확인해 주세요.');
 const {f,target,entry}=context(arena,player,id);
 if(!f||!entry)return reply(false,'현재 캐릭터의 기술이 아닙니다.');
 if(player===1&&arena.mode!=='versus')return reply(false,'2P 대전에서 사용할 수 있습니다.');
 if(arena.phase!=='fight')return reply(false,arena.phase==='select'?'대전을 시작해 주세요.':'라운드 시작을 기다려 주세요.');
 if(arena.paused)return reply(false,'일시정지를 해제해 주세요.');
 const profile=arena.motionData?.data?.[f.id]?.combat;
 if(profile?.strict&&!profile.program)return reply(false,'캐릭터 기술을 불러오고 있습니다.');
 const q=arena.techniqueRequests?.[player],queued=validRequest(arena,player,q)&&q.id===id;
 if(entry.followupState!==undefined)return f.state==='attack'&&f.sourceRun?.state===entry.followupState?reply(true,'',{queued}):reply(false,'해당 자세에서 사용합니다.');
 if(f.hp<=0||target?.hp<=0)return reply(false,'다음 라운드를 기다려 주세요.');
 if(entry.followup&&!chainReady(f,entry))return reply(false,'앞 기술을 먼저 사용해 주세요.');
 if(f.state==='attack'&&f.id==='chin'&&f.sourceRun?.state===1510)return reply(false,'자세 해제를 먼저 사용해 주세요.');
 if(entry.action==='max'&&f.maxMode)return reply(false,'이미 MAX 상태입니다.');
 const isGuardCancel=f.state==='block'&&(entry.action==='roll'||entry.token==='blowback'||profile?.moves?.[entry.moveKey]?.category==='blowback');
 const cost=Math.max(entry.cost||0,isGuardCancel?100:0);
 if(f.power<cost)return reply(false,`파워 ${cost/100}칸이 필요합니다.`);
 const distance=Math.abs(f.x-target.x);
 if(entry.near&&distance>=(entry.throwing?68:82))return reply(false,'상대에게 가까이 다가가세요.');
 if(entry.far&&distance<82)return reply(false,'상대와 거리를 벌려 주세요.');
 if(entry.throwing){
  if(entry.air&&(target.y<=0||f.y>0&&Math.abs(f.y-target.y)>90))return reply(false,'공중의 가까운 상대에게 사용합니다.');
  if(!entry.air&&target.y>0)return reply(false,'지상의 상대에게 사용합니다.');
  if(['hit','block','down','getup','ko'].includes(target.state))return reply(false,'지금은 상대를 잡을 수 없습니다.');
 }
 if(!entry.air&&f.y>0)return reply(false,'지상에서 사용합니다.');
 if(entry.stance==='airForward'&&f.y>0&&Math.abs(f.vx)<=.2)return reply(false,'이동 점프 중 사용합니다.');
 if(entry.stance==='air'&&f.y>0&&['mai','leona'].includes(f.id)&&NORMALS.includes(entry.token)&&Math.abs(f.vx)>.2)return reply(false,'제자리 점프 중 사용합니다.');
 const category=profile?.moves?.[entry.moveKey]?.category||entry.token;
 if(entry.air&&f.y>0&&f.airAttack&&(NORMALS.includes(category)||category==='blowback'))return reply(false,'착지 후 다시 사용합니다.');
 if(!arena.canAct(f)&&!entry.followup&&!isGuardCancel&&!WAIT_STATES.has(f.state))return reply(false,'조작이 가능해진 뒤 사용해 주세요.');
 return reply(true,'',{queued});
}

export function requestTechnique(arena,player,id){
 const status=techniqueStatus(arena,player,id);if(!status.allowed)return {accepted:false,reason:status.reason,queued:false};
 const {f,entry}=context(arena,player,id);
 arena.techniqueRequests??=[null,null];
 arena.techniqueRequests[player]={id,fighter:f,fighterId:f.id,round:arena.round,remaining:18,entry,autoJump:false};
 arena.inputs[player].buffer=null;
 arena.emit('technique',{player,id,label:entry.label,status:'queued'});
 return {accepted:true,reason:'',queued:true};
}

function overrideInput(arena,player,{buttons=[],down=false,up=false,direction=0,pressed=[]}={}){
 const input=arena.inputs[player];arena.techniqueInputRestores??=[null,null];
 if(!arena.techniqueInputRestores[player])arena.techniqueInputRestores[player]={held:input.held,pressed:input.pressed};
 const held=new Set(input.held),press=new Set(input.pressed);
 for(const key of ['left','right','down','up',...NORMALS,'roll','max']){held.delete(key);press.delete(key);}
 for(const key of buttons)held.add(key);
 if(down)held.add('down');if(up)held.add('up');
 if(direction)held.add(direction>0?'right':'left');
 for(const key of pressed)press.add(key);
 input.held=held;input.pressed=press;
 for(const key of buttons)input.lastButtons[key]=arena.tick;
}
export function restoreTechniqueInputs(arena,side=null){
 for(const player of side===null?[0,1]:[side]){
  if(arena.fighters[player])delete arena.fighters[player].techniqueCommand;
  const saved=arena.techniqueInputRestores?.[player];if(!saved)continue;
  arena.inputs[player].held=saved.held;arena.inputs[player].pressed=saved.pressed;arena.techniqueInputRestores[player]=null;
 }
}
export function cancelTechniques(arena){
 restoreTechniqueInputs(arena);
 if(arena.techniqueRequests)arena.techniqueRequests=[null,null];
}
function complete(arena,player,q,status,reason=''){
 arena.techniqueRequests[player]=null;arena.emit('technique',{player,id:q.id,label:q.entry.label,status,reason});
}

// Called on the fixed simulation tick before normal player input. Synthetic
// buttons live only through that tick's CNS evaluation and never overwrite a
// physical key or touch hold after the step finishes.
export function processTechnique(arena,player){
 const q=arena.techniqueRequests?.[player];if(!q)return false;
 if(!validRequest(arena,player,q)){arena.techniqueRequests[player]=null;return false;}
 if(--q.remaining<0){complete(arena,player,q,'expired','입력 대기 시간이 지났습니다.');return false;}
 const {f,entry}=context(arena,player,q.id),status=techniqueStatus(arena,player,q.id);
 if(!status.allowed){complete(arena,player,q,'blocked',status.reason);return false;}
 if(entry.action==='stanceExit'){
  overrideInput(arena,player,{buttons:entry.buttons});complete(arena,player,q,'started');return true;
 }
 if(q.autoJump&&f.state!=='jumpStart'&&f.state!=='jump'){
  complete(arena,player,q,'cancelled','점프가 중단되었습니다.');return false;
 }
 if(entry.air&&f.y<=0){
  if(f.state==='jumpStart'){
   q.autoJump=true;q.remaining=Math.max(q.remaining,32);overrideInput(arena,player,{up:true});return true;
  }
  if(!arena.canAct(f))return false;
  q.autoJump=true;q.remaining=72;
  overrideInput(arena,player,{up:true,direction:entry.stance==='airForward'?f.facing:0,pressed:['up']});return false;
 }
 if(q.autoJump&&f.y>0&&f.y<(entry.category==='super'?96:48)&&f.vy>0){overrideInput(arena,player,{up:true});return true;}
 if(entry.action==='jump'){
  if(!arena.canAct(f))return false;
  overrideInput(arena,player,{up:true,pressed:['up']});complete(arena,player,q,'started');return false;
 }
 if(entry.action==='roll'){
  if(!arena.canAct(f)&&f.state!=='block')return false;
  overrideInput(arena,player,{direction:entry.direction*f.facing,pressed:['roll']});complete(arena,player,q,'started');return false;
 }
 if(entry.action==='max'){
  if(arena.activateMax(player)){complete(arena,player,q,'started');return true;}return false;
 }
 if(entry.followup&&!chainReady(f,entry)){complete(arena,player,q,'blocked','파생기 입력 구간이 지났습니다.');return false;}
 // An initial move button never silently turns into a differently named rekka.
 if(!entry.followup&&f.state==='attack'&&f.move?.rekka&&f.attack===entry.token)return false;
 overrideInput(arena,player,{buttons:entry.buttons,down:entry.stance==='crouch'});
 if(entry.throwing)f.throwButton=entry.button;
 const done=arena.startAttack(player,entry.token,entry.button,{exactSource:true});
 if(done){
  if(entry.sourceCommand&&f.moveKey===entry.moveKey)f.techniqueCommand={definition:entry.sourceCommand,tick:arena.tick,serial:f.attackSerial,moveKey:f.moveKey};
  complete(arena,player,q,'started');return true;
 }
 restoreTechniqueInputs(arena,player);return false;
}
