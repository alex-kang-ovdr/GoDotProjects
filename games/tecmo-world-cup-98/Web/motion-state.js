/** Timing reconstructed from observed play, not extracted original ROM frame data. */
export const SIM_HZ = 59.764802;
export const MOTION_TIMING = Object.freeze({
  idle:{total:72,contactFrame:-1,loop:true},
  run:{total:30,contactFrame:0,loop:true},
  dribble:{total:30,contactFrame:0,loop:true},
  dash:{total:24,contactFrame:0,loop:true},
  pass:{total:30,contactFrame:9,loop:false},
  kick:{total:42,contactFrame:14,loop:false},
  lob:{total:42,contactFrame:13,loop:false},
  header:{total:40,contactFrame:14,loop:false},
  volley:{total:42,contactFrame:14,loop:false},
  overhead:{total:60,contactFrame:21,loop:false},
  slide:{total:54,contactFrame:8,loop:false},
  tackle:{total:30,contactFrame:8,loop:false},
  fall:{total:46,contactFrame:-1,loop:false},
  getup:{total:38,contactFrame:-1,loop:false},
  keeperReady:{total:72,contactFrame:-1,loop:true},
  keeperDive:{total:54,contactFrame:14,loop:false},
  keeperCatch:{total:36,contactFrame:8,loop:false},
  keeperThrow:{total:48,contactFrame:16,loop:false},
  celebrate:{total:96,contactFrame:-1,loop:true},
  lifting:{total:36,contactFrame:10,loop:true},
  scissors:{total:42,contactFrame:14,loop:false},
  heelLift:{total:42,contactFrame:13,loop:false}
});

export function createMotion(name='idle') {
  const def=MOTION_TIMING[name]||MOTION_TIMING.idle;
  return {name:MOTION_TIMING[name]?name:'idle',frame:0,total:def.total,contactFrame:def.contactFrame,
    phase:def.contactFrame>0?'windup':'recovery',loop:def.loop,elapsed:0,duration:def.total/SIM_HZ,
    progress:0,finished:false,contactDone:false,cycles:0};
}

export function advanceMotion(motion,dt) {
  if(!motion||motion.finished)return {contact:false,finished:!!motion?.finished,wrapped:false};
  const oldElapsed=motion.elapsed,oldCycle=motion.cycles;
  motion.elapsed+=dt;
  if(motion.loop) {
    motion.cycles=Math.floor(motion.elapsed/motion.duration);
    motion.frame=Math.floor((motion.elapsed%motion.duration)*SIM_HZ+1e-7)%motion.total;
  } else {
    motion.frame=Math.min(motion.total-1,Math.floor(motion.elapsed*SIM_HZ+1e-7));
    motion.finished=motion.elapsed>=motion.duration-1e-8;
  }
  motion.progress=motion.loop?motion.frame/motion.total:Math.min(1,motion.elapsed/motion.duration);
  motion.phase=motion.contactFrame<0?'recovery':motion.frame<motion.contactFrame?'windup':motion.frame===motion.contactFrame?'contact':'recovery';
  const crossed=motion.contactFrame>=0&&!motion.loop&&!motion.contactDone&&
    oldElapsed<motion.contactFrame/SIM_HZ+1e-8&&motion.elapsed>=motion.contactFrame/SIM_HZ-1e-8;
  if(crossed)motion.contactDone=true;
  return {contact:crossed,finished:motion.finished,wrapped:motion.cycles!==oldCycle};
}

export function motionLocked(player) {return !!player.motion&&!player.motion.loop&&!player.motion.finished;}
