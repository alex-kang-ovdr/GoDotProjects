// Timings describe the prototype's animation windows, in seconds.
export const ACTIONS={
  ranged:{duration:.52,impact:.46},
  melee:{duration:.62,impact:.43},
  gather:{duration:.62,impact:.43},
  throw:{duration:.6,impact:.42},
  eat:{duration:.62,impact:.42},
};
export function actionState(kind,onImpact){const d=ACTIONS[kind]||ACTIONS.melee;return {kind,age:0,duration:d.duration,impact:d.impact,committed:false,onImpact};}
export function advanceAction(action,dt){
  if(!action)return false;action.age+=dt;
  if(!action.committed&&action.age>=action.duration*action.impact){action.committed=true;action.onImpact?.();}
  return action.age>=action.duration;
}
export function isBackCapture(target,player){
  const dx=player.x-target.x,dz=player.z-target.z,d=Math.max(.001,Math.hypot(dx,dz));
  const facing=(Math.sin(target.angle)*dx+Math.cos(target.angle)*dz)/d;
  return facing<-.6;
}
// One roll decides the catch. Shakes and bounces only visualize that result.
export function captureOutcome(chance,hpRatio,back=false,rng=Math.random){
  const success=rng()<chance;
  const canBounce=!back&&hpRatio>.5&&chance<.7;
  const bounce=!success&&canBounce&&rng()<.35;
  return {success,bounce,escapeAfter:success?2:rng()<.5?1:2};
}
const strong={fire:['grass','ice'],water:['fire'],grass:['ground'],ground:['electric'],electric:['water'],ice:['dragon'],dragon:['dark'],dark:['neutral'],neutral:[]};
export function elementMultiplier(attack,defenders=[]){
  let multiplier=1;
  for(const defense of defenders){
    if(strong[attack]?.includes(defense))multiplier*=2;
    else if(attack!=='neutral'&&(attack===defense||strong[defense]?.includes(attack)))multiplier*=.5;
  }
  return multiplier;
}
export function skillDamage(power,element,defenders=[],attacker=[]){
  return Math.max(1,Math.round(power*elementMultiplier(element,defenders)*(attacker.includes(element)?1.2:1)));
}
export function segmentDistance(point,start,end){
  const dx=end.x-start.x,dy=end.y-start.y,dz=end.z-start.z;
  const l=dx*dx+dy*dy+dz*dz;
  const t=l>0?Math.max(0,Math.min(1,((point.x-start.x)*dx+(point.y-start.y)*dy+(point.z-start.z)*dz)/l)):0;
  return Math.hypot(point.x-start.x-dx*t,point.y-start.y-dy*t,point.z-start.z-dz*t);
}
