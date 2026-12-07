/**
 * Discrete 60 Hz motion timelines for the browser recreation.
 * Behaviors are based on the official manual; these frame holds and event ticks
 * are reconstruction parameters, NOT measurements recovered from the original ROM.
 * An action's local motionTick resets to zero on entry and stops during hitstop.
 */
const clip=(frames,meta={})=>Object.freeze({loop:false,...meta,totalTicks:frames.reduce((n,f)=>n+f.ticks,0),frames:Object.freeze(frames.map(f=>Object.freeze({...f,anchor:Object.freeze(f.anchor||[10,-18])})))});
const frame=(frame,ticks,phase,anchor)=>({frame,ticks,phase,anchor});
export const MOTIONS=Object.freeze({
 idle:clip([frame(0,24,'idle',[10,-18]),frame(1,24,'idle',[10,-18])],{loop:true}),
 walk:clip([frame(0,7,'walk',[10,-18]),frame(1,5,'walk',[11,-19]),frame(2,6,'walk',[10,-18]),frame(3,7,'walk',[9,-17]),frame(4,5,'walk',[10,-18]),frame(5,6,'walk',[11,-19])],{loop:true}),
 run:clip([frame(0,5,'run',[11,-19]),frame(1,3,'run',[13,-20]),frame(2,4,'run',[13,-20]),frame(3,5,'run',[11,-19]),frame(4,3,'run',[10,-18]),frame(5,4,'run',[11,-19])],{loop:true}),
 dash:clip([frame(0,3,'dash',[13,-20]),frame(1,2,'dash',[14,-20]),frame(2,3,'dash',[14,-20]),frame(3,3,'dash',[13,-20]),frame(4,2,'dash',[12,-19]),frame(5,3,'dash',[13,-20])],{loop:true}),
 jumpStart:clip([frame(0,2,'crouch',[9,-17]),frame(1,1,'push',[10,-19]),frame(2,1,'launch',[10,-23])],{launchTick:3}),
 jump:clip([frame(0,7,'rise',[10,-25]),frame(1,8,'rise',[11,-27]),frame(2,7,'apex',[11,-27]),frame(3,18,'fall',[10,-24])]),
 fall:clip([frame(3,12,'fall',[10,-24])]),
 land:clip([frame(0,3,'landing',[10,-15]),frame(1,3,'recovery',[10,-18])]),
 charge:clip([frame(0,6,'charge',[12,-35]),frame(1,6,'charge',[12,-36])],{loop:true}),
 throw:clip([frame(0,3,'windup',[11,-33]),frame(1,4,'windup',[13,-37]),frame(2,2,'release',[19,-24]),frame(3,5,'recovery',[15,-21]),frame(4,8,'recovery',[10,-18])],{releaseTick:7}),
 pass:clip([frame(0,5,'windup',[5,-24]),frame(1,2,'release',[17,-20]),frame(2,9,'recovery',[10,-18])],{releaseTick:5}),
 pickup:clip([frame(0,4,'reach',[8,-11]),frame(1,2,'reach',[11,-4]),frame(2,2,'grab',[11,-4]),frame(3,6,'recovery',[10,-16])],{releaseTick:6,grabTick:6}),
 catch:clip([frame(0,3,'windup',[9,-22]),frame(1,7,'active',[14,-25]),frame(2,12,'recovery',[10,-18])],{activeFrom:3,activeTo:9}),
 catchHold:clip([frame(0,4,'secure',[13,-25]),frame(1,8,'recovery',[10,-21])]),
 duck:clip([frame(0,3,'crouch',[10,-12]),frame(1,17,'active',[11,-9]),frame(2,6,'recovery',[10,-16])],{activeFrom:3,activeTo:19}),
 hurt:clip([frame(0,5,'impact',[1,-24]),frame(1,7,'recoil',[0,-19]),frame(2,12,'recovery',[8,-16])]),
 down:clip([frame(0,7,'impact',[0,-22]),frame(1,7,'fall',[0,-11]),frame(2,18,'down',[0,-5]),frame(3,16,'out',[0,-5])]),
 entry:clip([frame(0,5,'entry',[10,-18]),frame(1,5,'entry',[11,-19]),frame(2,5,'entry',[10,-18]),frame(3,5,'entry',[9,-17])])
});
export function motionDuration(pose){return (MOTIONS[pose]||MOTIONS.idle).totalTicks;}
export function sampleMotion(pose,elapsedTick=0){
 const motion=MOTIONS[pose]||MOTIONS.idle,elapsed=Math.max(0,Math.floor(Number.isFinite(elapsedTick)?elapsedTick:0));
 const done=!motion.loop&&elapsed>=motion.totalTicks;
 const localTick=motion.loop?elapsed%motion.totalTicks:Math.min(elapsed,motion.totalTicks-1);
 let at=0,index=motion.frames.length-1;
 for(let i=0;i<motion.frames.length;i++){at+=motion.frames[i].ticks;if(localTick<at){index=i;break;}}
 const selected=motion.frames[index];
 return {frame:selected.frame,phase:selected.phase,done,localTick,totalTicks:motion.totalTicks,frameTick:localTick-(at-selected.ticks)};
}
/** Direction-neutral pixel offsets relative to the player's ground/feet origin. */
export function getHandAnchor(p){
 const motion=MOTIONS[p?.pose]||MOTIONS.idle,sample=sampleMotion(p?.pose,p?.motionTick||0);
 const descriptor=motion.frames.find(f=>f.frame===sample.frame&&f.phase===sample.phase)||motion.frames[0];
 return {x:descriptor.anchor[0],y:descriptor.anchor[1]};
}
