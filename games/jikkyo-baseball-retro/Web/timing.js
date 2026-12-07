/** Original-manual action order, reconstructed 60 Hz playback timings.
 * These holds are a tunable recreation, not timings extracted from a ROM. */
export const SIM_HZ=60;
export const MOTION_TIMING=Object.freeze({pitchRelease:42,swingContact:5,buntContact:4,contactHold:9,catchHold:10,gather:10,throwWindup:8,receiveHold:10,runnerBase:108,fieldJump:24,fieldDive:26,fieldCooldown:12});
const make=(poses,loop=false)=>({poses:poses.map(([pose,hold])=>({pose,hold})),durationFrames:poses.reduce((n,p)=>n+p[1],0),loop});
export const CLIPS={
 ready:make([['ready',18],['ready',18]],true),
 pitch:make([['set',10],['lift',12],['coil',10],['stride',10],['release',4],['follow',10],['recover',10]]),
 swing:make([['load',3],['accelerate',2],['contact',2],['follow',7],['recover',8]]),
 bunt:make([['extend',4],['contact',2],['hold',8],['recover',8]]),
 catch:make([['ready',2],['catch',5],['gather',7],['ready',4]]),
 run:make([['run0',4],['run1',4],['run2',4],['run3',4]],true),
 gather:make([['catch',4],['gather',6]]),
 throw:make([['gather',4],['throw',4],['release',2],['follow',5]]),
 receive:make([['reach',3],['receive',5],['ready',6]]),
 jump:make([['ready',3],['jump',4],['reach',5],['jump',4],['recover',8]]),
 dive:make([['ready',2],['dive',3],['dive',5],['recover',16]])
};
CLIPS.pitch.releaseFrame=MOTION_TIMING.pitchRelease;
CLIPS.swing.contactFrame=MOTION_TIMING.swingContact;
CLIPS.bunt.contactFrame=MOTION_TIMING.buntContact;
export function sampleClip(name,tick=0){
 const clip=CLIPS[name]||CLIPS.ready,total=clip.durationFrames;
 const frame=clip.loop?Math.max(0,Math.floor(tick))%total:Math.min(total-1,Math.max(0,Math.floor(tick)));
 let offset=0,index=0;while(index<clip.poses.length-1&&frame>=offset+clip.poses[index].hold){offset+=clip.poses[index].hold;index++;}
 return {clip:name,frame,durationFrames:total,total,pose:clip.poses[index].pose,poseFrame:frame-offset,index,cel:index};
}
export const FIELD_BASES=Object.freeze([{x:320,y:380},{x:452,y:291},{x:325,y:202},{x:190,y:291},{x:320,y:380}]);
export const FIELD_POSITIONS=Object.freeze([{x:323,y:293},{x:320,y:391},{x:190,y:288},{x:259,y:240},{x:451,y:289},{x:376,y:238},{x:171,y:158},{x:322,y:116},{x:470,y:155}]);
