/** Captured native poses: lossless stills plus audited palette-recovered gameplay frames. */
import { sampleMotion } from './motion.js';
import { MOTION_FRAMES } from './assets/native-motion-data.js';
const FRAMES = {"run-a":{"x":0,"y":0,"w":128,"h":128,"anchorX":64,"anchorY":116,"facing":1,"sourceTeam":"KOR","source":"native: (78, 117, 122, 194)"},"run-b":{"x":128,"y":0,"w":128,"h":128,"anchorX":64,"anchorY":116,"facing":1,"sourceTeam":"KOR","source":"4: (99, 91, 133, 165)"},"guard-a":{"x":256,"y":0,"w":128,"h":128,"anchorX":64,"anchorY":116,"facing":-1,"sourceTeam":"KOR","source":"1: (126, 107, 161, 180)"},"idle":{"x":384,"y":0,"w":128,"h":128,"anchorX":64,"anchorY":116,"facing":-1,"sourceTeam":"KOR","source":"4: (233, 82, 265, 176)"},"shoot":{"x":0,"y":128,"w":128,"h":128,"anchorX":64,"anchorY":116,"facing":1,"sourceTeam":"ITA","source":"native: (14, 56, 63, 167)"}};
const RAMPS = {
 KOR:[[95,182,255],[44,117,211],[0,65,160],[138,117,255],[79,73,182],[38,30,103]],
 USA:[[176,65,255],[133,44,211],[79,30,169],[255,217,0],[255,0,0],[138,0,0]],
 JPN:[[255,255,255],[211,211,211],[117,117,117],[255,0,0],[176,0,0],[109,0,0]],
 CHN:[[255,38,22],[198,0,0],[117,0,0],[255,217,0],[255,103,0],[138,65,0]],
 TWN:[[0,234,0],[0,177,0],[0,115,0],[106,106,115],[56,56,64],[0,0,0]],
 FRA:[[95,182,255],[44,117,211],[0,65,160],[255,0,0],[176,0,0],[109,0,0]],
 GER:[[255,35,0],[198,14,0],[146,0,0],[115,115,115],[73,73,73],[0,0,0]],
 ITA:[[0,73,0],[0,44,0],[0,30,0],[255,8,0],[169,0,0],[103,0,0]],
 ESP:[[255,217,0],[255,190,0],[255,103,0],[255,0,0],[176,0,0],[138,0,0]],
 ENG:[[79,79,79],[44,44,44],[0,0,0],[138,117,255],[79,73,182],[38,30,103]],
};
// Anchors refer to the unchanged native-pixel cutouts, relative to each foot pivot.
const ANCHORS = {
 'run-a':{headX:9,headY:-68,handX:16,handY:-43,topY:-68},
 'run-b':{headX:7,headY:-68,handX:13,handY:-45,topY:-68},
 'guard-a':{headX:-9,headY:-71,handX:-12,handY:-39,topY:-71},
 idle:{headX:-2,headY:-88,handX:-17,handY:-57,topY:-88},
 shoot:{headX:0,headY:-87,handX:31,handY:-104,topY:-105},
};
// Semantic choreography stays in motion.js; unavailable poses explicitly alias a
// captured pose. Captured frames are held, never bone-rigged or interpolated.
export const POSE_ALIASES = Object.freeze({
 idle:'guard-front', 'guard-a':'guard-front', 'guard-b':'guard-crouch',
 'run-a':'run-plant', 'run-b':'run-stride', 'run-c':'dribble-floor', 'run-d':'run-stride',
 'dribble-high':'run-plant', 'dribble-down':'dribble-floor', 'dribble-low':'dribble-floor',
 'dribble-up':'run-stride', 'dribble-catch':'run-plant',
 'gather-low':'gather-low', gather:'jump-gather', feint:'shoot-set',
 'shoot-set':'shoot-set', 'shoot-rise':'shoot-set', 'shoot-aim':'shoot-aim', shoot:'shoot-release',
 'shoot-follow':'shoot-release', 'shoot-fall':'shoot-release',
 'super-rise':'shoot-set', 'dunk-rise':'dunk-travel', 'dunk-carry':'dunk-carry',
 'dunk-reach':'dunk-rim', 'dunk-rim':'dunk-hang', 'dunk-hang':'dunk-hang', 'dunk-fake':'dunk-tuck',
 'dunk-fall':'dunk-drop', 'dunk-overhead':'dunk-overhead', 'jump-gather':'jump-gather',
 'pass-windup':'pass-windup', 'pass-release':'pass-extend', 'pass-follow':'pass-extend',
 catch:'pass-windup', 'block-gather':'guard-crouch', 'block-rise':'block-reach',
 block:'block-reach', 'block-fall':'block-reach', 'rebound-rise':'block-reach',
 'rebound-catch':'block-reach', 'rebound-fall':'block-reach',
 'steal-ready':'guard-crouch', 'steal-reach':'dribble-floor', 'steal-follow':'guard-crouch',
 stunned:'guard-crouch', land:'guard-crouch',
});
const ALL_FRAMES = {...FRAMES,...MOTION_FRAMES};
export class NativeArt {
 constructor(){
  this.images={};this.variants=new Map();this.ready=false;this.failed=false;
  this.readyPromise=Promise.all(['players','motion','motion-uniform','park','court','hoop','net'].map(name=>new Promise((resolve,reject)=>{
   const image=new Image();image.onload=()=>{this.images[name]=image;resolve();};image.onerror=reject;image.src=new URL(`./assets/native-${name}.png`,import.meta.url).href;
  }))).then(()=>{this.ready=true;}).catch(()=>{this.failed=true;});
 }
 atlas(team,atlasName='motion'){
  const key=`${atlasName}:${team}`;if(this.variants.has(key))return this.variants.get(key);
  const image=this.images[atlasName],c=document.createElement('canvas');c.width=image.width;c.height=image.height;
  const ctx=c.getContext('2d');ctx.drawImage(image,0,0);const data=ctx.getImageData(0,0,c.width,c.height);const target=RAMPS[team]||RAMPS.KOR;
  if(atlasName==='motion'){
   // Recolor only the traced shirt/shorts mask. White socks, skin, hair and shoes
   // never become team colors when a uniform ramp shares their RGB values.
   const mask=document.createElement('canvas');mask.width=c.width;mask.height=c.height;
   const mc=mask.getContext('2d');mc.drawImage(this.images['motion-uniform'],0,0);
   const pixels=mc.getImageData(0,0,c.width,c.height).data;
   for(let i=0;i<data.data.length;i+=4){const slot=pixels[i]-1;if(!pixels[i+3]||slot<0||slot>5||!data.data[i+3])continue;const mapped=target[slot];data.data[i]=mapped[0];data.data[i+1]=mapped[1];data.data[i+2]=mapped[2];}
  }else for(const frame of Object.values(FRAMES)){
   const source=RAMPS[frame.sourceTeam]||RAMPS.KOR;const lookup=new Map(source.map((v,i)=>[v.join(','),target[i]]));
   for(let y=frame.y;y<frame.y+frame.h;y++)for(let x=frame.x;x<frame.x+frame.w;x++){
    const i=(y*c.width+x)*4;if(!data.data[i+3])continue;const mapped=lookup.get(`${data.data[i]},${data.data[i+1]},${data.data[i+2]}`);
    if(mapped){data.data[i]=mapped[0];data.data[i+1]=mapped[1];data.data[i+2]=mapped[2];}
   }
  }
  ctx.putImageData(data,0,0);this.variants.set(key,c);return c;
 }
 pose(player,state={}){
  const m=player.motion||sampleMotion(player.motionClip||'idle',player.motionTicks||0);
  const semanticPose=m.pose||'idle';let frameName=POSE_ALIASES[semanticPose]||'guard-front';
  // The two captured gathers belong to different observed actions. Contextual
  // aliases preserve that distinction without inventing transition artwork.
  if(semanticPose==='gather'&&['shoot','super-shot','feint'].includes(m.clip))frameName='shoot-set';
  if(semanticPose==='super-rise'&&m.clip==='super-dunk')frameName='dunk-overhead';
  const frame=ALL_FRAMES[frameName],facing=m.facing??player.facing??1,flip=(facing<0?-1:1)!==frame.facing;
  const a=frame.atlas==='motion'?frame:ANCHORS[frameName];
  return {frameName,semanticPose,frame,flip,headX:a.headX*(flip?-1:1),headY:a.headY,
   handX:a.handX*(flip?-1:1),handY:a.handY,topY:a.topY,
   clip:m.clip,phase:m.phase,tick:m.tick,frameIndex:m.frame,holdTicks:m.holdTicks,
   source:frame.source,sourceFrame:frame.decodedFrame??null,provenance:frame.provenance||'lossless-still-cutout',
   timingSource:m.timingSource,alias:frameName!==semanticPose};
 }
 player(ctx,player,state,position){
  if(!this.ready)return false;
  const {frame,flip}=this.pose(player,state);
  ctx.save();ctx.translate(Math.round(position.x),Math.round(position.y));if(flip)ctx.scale(-1,1);
  ctx.drawImage(this.atlas(state.teams[player.team],frame.atlas||'players'),frame.x,frame.y,frame.w,frame.h,-frame.anchorX,-frame.anchorY,frame.w,frame.h);ctx.restore();return true;
 }
}
