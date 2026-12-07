import * as THREE from './vendor/three.module.js';
import {createWorld,createPlayerModel,posePlayer,createBall,createEffects,disposePlayerModel} from './models3d.js';
import {MOTION_CLIP_MAP} from './motion-clips.js';
import {createHUD} from './hud.js';
export {MOTION_CLIPS} from './motion-clips.js';

const W=704,H=448,NATIVE_W=352,NATIVE_H=224,SIM_HZ=59.764802;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const lerp=(a,b,t)=>a+(b-a)*t;

/** Real WebGL scene. The presentation canvas remains 704×448 for original HUD
 * coordinates and pointer input; its 3D image is rendered at the arcade raster. */
export function createRenderer(canvas){
 canvas.width=W;canvas.height=H;
 const ctx=canvas.getContext('2d',{alpha:false}),hud=createHUD(ctx),surface=document.createElement('canvas');
 const info={backend:'Three.js · WebGL2',drawCalls:0,triangles:0,nativeResolution:'352 × 224',width:NATIVE_W,height:NATIVE_H,models:0,revision:THREE.REVISION};
 let gl;
 try{gl=new THREE.WebGLRenderer({canvas:surface,alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance',precision:'mediump'});}
 catch(error){
  info.backend='WebGL2 unavailable';info.error=String(error?.message||error);const camera={ready:false};
  return {camera,canvas,info,getInfo:()=>({...info}),project:()=>({x:0,y:0,s:0}),screenToWorld:()=>({x:800,y:500}),render(){ctx.fillStyle='#17231c';ctx.fillRect(0,0,W,H);hud.text('WEBGL 2 REQUIRED',W/2,190,26,'#f7ebbd');hud.text('3D 렌더링을 시작할 수 없습니다',W/2,232,17,'#e6e4d5',{font:'Arial'});return info;}};
 }
 gl.setPixelRatio(1);gl.setSize(NATIVE_W,NATIVE_H,false);gl.outputColorSpace=THREE.SRGBColorSpace;gl.toneMapping=THREE.NoToneMapping;gl.shadowMap.enabled=false;gl.sortObjects=true;
 const scene=new THREE.Scene();scene.background=new THREE.Color('#154c8a');
 const lens=new THREE.PerspectiveCamera(39,NATIVE_W/NATIVE_H,2,5000);
 scene.add(new THREE.AmbientLight('#fffbe8',1.12));
 const sunlight=new THREE.DirectionalLight('#fff9e5',1.7);sunlight.position.set(-300,1000,500);scene.add(sunlight);
 const world=createWorld(scene),effects=createEffects(scene),ball=createBall();scene.add(ball.root,ball.shadow);
 const players=new Map();let inspectionModel=null,inspectionKey='',lastTime=0,now=0,darkness=1,lastInspection=false;
 const camera={x:800,focusY:500,ready:false,three:lens};
 const raycaster=new THREE.Raycaster(),ground=new THREE.Plane(new THREE.Vector3(0,1,0),0),rayPoint=new THREE.Vector3(),projectPoint=new THREE.Vector3();
 const projected=(x,y,z=0)=>{
  projectPoint.set(x,z,-y).project(lens);
  const depth=new THREE.Vector3(x,z,-y).applyMatrix4(lens.matrixWorldInverse).z;
  return {x:(projectPoint.x+1)*W/2,y:(1-projectPoint.y)*H/2,s:Math.abs((H/2)/(Math.tan(lens.fov*Math.PI/360)*depth)),visible:projectPoint.z>=-1&&projectPoint.z<=1};
 };
 function screenToWorld(x,y){raycaster.setFromCamera(new THREE.Vector2(x/W*2-1,1-y/H*2),lens);const point=raycaster.ray.intersectPlane(ground,rayPoint);return point?{x:point.x,y:-point.z}:{x:camera.x,y:camera.focusY};}
 function configureCamera(game,view,dt){
  const inspection=view.inspection?.enabled;
  if(inspection){
   const angle=(Number(view.inspection.angle)||0)*Math.PI/180,zoom=clamp(Number(view.inspection.zoom)||1,.6,2.5),radius=150/zoom;
   lens.fov=39;lens.position.set(800+Math.sin(angle)*radius,54+(radius-110)*.08,-500+Math.cos(angle)*radius);lens.lookAt(800,34,-500);
  }else{
   const wide=view.cameraMode==='wide',tx=wide?800:clamp(game.ball?.x??800,235,1365),ty=wide?500:clamp(game.ball?.y??500,300,680),t=camera.ready?1-Math.exp(-dt*5.5):1;
   camera.x=lerp(camera.x,tx,t);camera.focusY=lerp(camera.focusY,ty,t);const zoom=clamp(Number(view.cameraZoom)||1,.75,1.5);
   lens.fov=(wide?46:42)/zoom;const height=wide?790:430,depth=wide?1140:650;
   let shake=0;for(const e of game.effects||[])if((e.type==='impact'||e.type==='kick')&&(e.age||0)<.16)shake=((Math.floor((e.age||0)*SIM_HZ)%2)*2-1)*1.4;
   lens.position.set(camera.x+shake,height,-camera.focusY+depth);lens.lookAt(camera.x,0,-camera.focusY);
  }
  lens.updateProjectionMatrix();lens.updateMatrixWorld(true);camera.ready=true;
 }
 function updatePlayers(game,view){
  const inspecting=view.inspection?.enabled;
  for(const p of game.players||[]){
   const team=game.teams[p.team],key=`${team.id}-${p.number}-${p.role}`;let entry=players.get(p.id);
   if(!entry||entry.key!==key){if(entry){scene.remove(entry.model.root);disposePlayerModel(entry.model);}const model=createPlayerModel(team,p.number,p.role,p.skin||(p.number%3===0?'#a87753':'#ce9c73'));entry={key,model};players.set(p.id,entry);scene.add(model.root);}
   const model=entry.model;model.root.visible=!inspecting;if(inspecting)continue;
   model.root.position.set(p.x,0,-p.y);model.root.rotation.y=Math.atan2(p.dirX??(p.team? -1:1),-(p.dirY||0));
   let name=p.motion?.name;
   if(!name){const speed=Math.hypot(p.vx||0,p.vy||0);name=p.anim==='shoot'?'kick':p.anim==='pass'?'pass':p.anim==='slide'?'slide':speed>7?(game.ball.owner===p.id?'dribble':'run'):'idle';}
   if(name==='idle'&&p.role==='GK')name='keeperReady';if(!MOTION_CLIP_MAP[name])name='idle';
   let frame=p.motion?.frame??((p.animTime||0)*SIM_HZ),total=p.motion?.total;
   if(p.role==='GK'&&game.ball.owner===p.id&&name==='keeperReady'){name='keeperCatch';frame=28;total=36;}
   posePlayer(model,name,frame,total,{diveSign:p.diveDirection||p.diveSign||1});
  }
  if(inspecting){
   const spec=view.inspection,team=typeof spec.team==='object'?spec.team:(game.teams?.[Number(spec.team)||0]||game.teams?.[0]),role=String(spec.motion).startsWith('keeper')?'GK':'FW',key=`${team?.id}-${role}`;
   if(!inspectionModel||key!==inspectionKey){if(inspectionModel){scene.remove(inspectionModel.root);disposePlayerModel(inspectionModel);}inspectionModel=createPlayerModel(team,10,role,'#c4936a');inspectionKey=key;scene.add(inspectionModel.root);}
   inspectionModel.root.visible=true;inspectionModel.root.position.set(800,0,-500);inspectionModel.root.rotation.set(0,0,0);posePlayer(inspectionModel,spec.motion||'idle',Number(spec.frame)||0);
  }else if(inspectionModel)inspectionModel.root.visible=false;
 }
 function handSocket(model){
  const left=model.bones.leftElbow.children.at(-1).getWorldPosition(new THREE.Vector3()),right=model.bones.rightElbow.children.at(-1).getWorldPosition(new THREE.Vector3());
  if(model.motionName==='keeperThrow')return right;
  if(model.motionName==='keeperDive')return left;
  return left.add(right).multiplyScalar(.5);
 }
 function updateBall(game,view){
  if(view.inspection?.enabled){
   const spec=view.inspection,clip=MOTION_CLIP_MAP[spec.motion]||MOTION_CLIP_MAP.idle,f=Number(spec.frame)||0,c=clip.contactFrame??0;let forward=18,height=6;
   if(spec.motion==='header'){height=f<14?74+Math.min(f,10)*1.8:96-(f-14)*.6;forward=14+Math.max(0,f-c)*8;}
   else if(spec.motion==='volley'){height=39+Math.max(0,f-c)*1.4;forward=19+Math.max(0,f-c)*10;}
   else if(spec.motion==='overhead'){height=f<c?75:90+Math.max(0,f-c)*.5;forward=f<c?-9:-8-Math.max(0,f-c)*9;}
   else if(spec.motion==='lifting'){const t=((f%36)+36)%36,elapsed=(t-10+36)%36/SIM_HZ;height=6+Math.max(0,126*elapsed-260*elapsed*elapsed);}
   else if(spec.motion==='heelLift'){const t=Math.max(0,f-c)/SIM_HZ;forward=f<c?-4:-6+t*75;height=f<c?6:6+310*t-200*t*t;}
   else if(['pass','kick','lob','keeperThrow'].includes(spec.motion)&&f>=c){const t=(f-c)/SIM_HZ;forward=18+t*(spec.motion==='pass'?340:550);height=6+Math.max(0,(spec.motion==='lob'?290:spec.motion==='keeperThrow'?210:75)*t-170*t*t);}
   else if(spec.motion==='keeperCatch'){height=f<8?65:40;forward=f<8?28:13;}
   else if(spec.motion==='keeperThrow'){height=45;forward=0;}
   ball.root.position.set(800,height,-500+forward);
   if(inspectionModel&&((spec.motion==='keeperCatch'&&f>=c)||(spec.motion==='keeperThrow'&&f<c)||(spec.motion==='keeperDive'&&f>=c)))ball.root.position.copy(handSocket(inspectionModel));
   ball.root.rotation.set(f*.2,f*.15,0);ball.shadow.position.set(ball.root.position.x,.35,ball.root.position.z);ball.shadow.material.opacity=clamp(1-ball.root.position.y*.006,.25,1);
  }else{
   const b=game.ball||{x:800,y:500,z:0};ball.root.position.set(b.x,6.2+Math.max(0,b.z||0),-b.y);
   const holder=b.owner==null?null:players.get(b.owner)?.model;if(holder?.role==='GK')ball.root.position.copy(handSocket(holder));
   ball.root.rotation.set((b.y||0)*.05,(b.x||0)*.035,(b.x+b.y)*.02);ball.shadow.position.set(ball.root.position.x,.35,ball.root.position.z);ball.shadow.material.opacity=clamp(1-(b.z||0)*.005,.2,1);
  }
 }
 function drawDebug(game,view){
  if(!view.hitboxes&&!view.aiTargets&&!view.showNames)return;ctx.save();ctx.lineWidth=1.3;ctx.font='bold 10px Arial';ctx.textAlign='center';
  for(const p of game.players||[]){
   if(view.hitboxes){ctx.strokeStyle=p.team?'#8ad7ff':'#fff198';ctx.beginPath();for(let i=0;i<=20;i++){const a=i/20*Math.PI*2,q=projected(p.x+Math.cos(a)*18,p.y+Math.sin(a)*18,1);if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);}ctx.stroke();}
   if(view.aiTargets&&p.id!==game.controlled&&Number.isFinite(p.targetX)){const a=projected(p.x,p.y,2),b=projected(p.targetX,p.targetY,2);ctx.strokeStyle=p.team?'rgba(115,213,255,.6)':'rgba(255,235,150,.6)';ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
   if(view.showNames){const q=projected(p.x,p.y,73);ctx.strokeStyle='#273719';ctx.lineWidth=3;ctx.strokeText(`${game.teams[p.team].short} ${p.number}`,q.x,q.y);ctx.fillStyle='#fff5d2';ctx.fillText(`${game.teams[p.team].short} ${p.number}`,q.x,q.y);}
  }ctx.restore();
 }
 function render(game,view={}){
  now=Number.isFinite(view.elapsed)?view.elapsed:performance.now()/1000;const dt=clamp(now-lastTime,1/240,.05);lastTime=now;const scale=Number(view.renderScale)===2?2:1;
  if(info.width!==NATIVE_W*scale){gl.setSize(NATIVE_W*scale,NATIVE_H*scale,false);info.width=NATIVE_W*scale;info.height=NATIVE_H*scale;info.nativeResolution=`${info.width} × ${info.height}`;}
  const inspecting=!!view.inspection?.enabled;if(inspecting!==lastInspection){camera.ready=false;lastInspection=inspecting;}
  configureCamera(game,view,dt);updatePlayers(game,view);updateBall(game,view);
  const specialShots=['banana','drive','power','direct','overhead'];
  const skill=(game.players||[]).some(p=>(p.skillTime>.05&&p.skillType&&!['dash','dribble'].includes(p.skillType))||specialShots.includes(p.pendingAction?.type)||['scissors','heelLift'].includes(p.pendingAction?.kind)||p.pendingAction?.options?.special)||(game.ball?.specialTime>0&&specialShots.includes(game.ball?.special));
  darkness=lerp(darkness,(skill&&!inspecting)?.52:1,1-Math.exp(-dt*12));world.pitch.material.color.setScalar(darkness);
  effects.update(view.ballTrail===false?{...game,ball:{...game.ball,trail:[]}}:game,inspecting);
  if(inspecting&&['scissors','heelLift','lifting'].includes(view.inspection.motion)){
   const f=Number(view.inspection.frame)||0,clip=MOTION_CLIP_MAP[view.inspection.motion];
   if(f>=(clip.contactFrame||0)){if(view.inspection.motion==='scissors')for(let i=0;i<10;i++){const a=i/10*Math.PI*2;effects.sprite('flame',800+Math.cos(a)*45,500+Math.sin(a)*45,48,24,95,view.inspection.team?.id==='colombia'?'#8084ff':'#ffffff',.6);}else for(let i=0;i<5;i++)effects.ring(800,500,12+i*12,24+i*2,.35,'#c1deff');}
  }
  gl.render(scene,lens);ctx.imageSmoothingEnabled=false;ctx.drawImage(surface,0,0,W,H);
  if(!inspecting){
   const selected=(game.players||[]).find(p=>p.id===game.controlled);if(selected){const q=projected(selected.x,selected.y,91);if(q.visible)hud.text('1',q.x,q.y,clamp(q.s*31,19,36),'#ff382f',{stroke:'#fff5d4',strokeWidth:3,shadowColor:'#923922'});}
   drawDebug(game,view);hud.render(game,view,now);
  }else if(view.scanlines){ctx.fillStyle='rgba(7,13,15,.15)';for(let y=0;y<H;y+=3)ctx.fillRect(0,y,W,1);}
  info.drawCalls=gl.info.render.calls;info.triangles=gl.info.render.triangles;info.models=inspecting?1:(game.players?.length||0);info.motion=inspecting?view.inspection.motion:null;info.backend='Three.js · WebGL2';return info;
 }
 surface.addEventListener('webglcontextlost',()=>{info.backend='WebGL2 context lost';});
 return {render,project:projected,screenToWorld,camera,canvas,info,getInfo:()=>({...info}),scene,threeRenderer:gl,dispose(){gl.dispose();}};
}
