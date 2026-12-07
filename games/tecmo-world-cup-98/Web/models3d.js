import * as THREE from './vendor/three.module.js';
import {sampleMotion} from './motion-clips.js';
import {createHUD} from './hud.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const randFactory=(n)=>()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
const cache=new Map();
function material(color,extra={}){return new THREE.MeshLambertMaterial({color,flatShading:true,...extra});}
function canvasTexture(canvas,nearest=true){const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.magFilter=nearest?THREE.NearestFilter:THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;return t;}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function box(w,h,d){return new THREE.BoxGeometry(w,h,d);}
function mesh(geometry,mat,parent,x=0,y=0,z=0){const m=new THREE.Mesh(geometry,mat);m.position.set(x,y,z);if(parent)parent.add(m);return m;}
function tapered(radiusTop,radiusBottom,height){return new THREE.CylinderGeometry(radiusTop,radiusBottom,height,5,1,false);}

export function kitFor(team,keeper=false){
 const id=team?.id||'korea';
 const kit={id,shirt:team?.primary||'#d62d3a',shorts:team?.secondary||'#14233a',socks:'#eee9d6',collar:team?.secondary||'#f2eadc',number:'#f4eedb'};
 if(id==='korea'){kit.shirt='#d72c38';kit.shorts='#142331';kit.socks='#c72b36';kit.collar='#e9e6d5';}
 if(id==='brazil'){kit.shirt='#edcd35';kit.shorts='#284da4';kit.socks='#ece9d9';kit.collar='#246642';kit.number='#27734a';}
 if(id==='japan'){kit.shirt='#2251a5';kit.shorts='#274e9d';kit.socks='#284ea2';kit.collar='#f1e9dc';}
 if(id==='argentina'){kit.shirt='#8dc7dc';kit.shorts='#15212b';kit.socks='#eee9df';kit.collar='#e6e6da';kit.number='#152b37';}
 if(id==='germany'){kit.shirt='#e8e8dc';kit.shorts='#1d242a';kit.socks='#e8e6d5';kit.collar='#1c282d';kit.number='#17232a';}
 if(id==='italy'){kit.shirt='#3266ba';kit.shorts='#e9e8e0';kit.socks='#3264b4';kit.collar='#ebeee5';}
 if(id==='france'){kit.shirt='#244eaa';kit.shorts='#edece4';kit.socks='#c93943';kit.collar='#ebeadd';}
 if(id==='england'||id==='usa'){kit.number='#183d75';kit.socks='#eae7da';}
 if(id==='netherlands'){kit.shirt='#d87728';kit.shorts='#e9e7dc';kit.socks='#df802f';kit.number='#eae9dc';}
 if(id==='nigeria'){kit.socks='#e8e9db';kit.collar='#e7e9dc';}
 if(id==='cameroon'){kit.shorts='#bc2b35';kit.socks='#cfad31';kit.collar='#e3ba2e';}
 if(id==='mexico'){kit.shorts='#e7e6dc';kit.socks='#b72e3c';kit.collar='#ece9dd';}
 if(keeper){kit.shirt='#c3a63d';kit.shorts='#233c36';kit.socks='#273a34';kit.collar='#243c35';kit.number='#20342e';kit.keeper=true;}
 return kit;
}

function jerseyTexture(kit,number){
 const key=`shirt-${kit.id}-${kit.keeper}-${number}`;if(cache.has(key))return cache.get(key);
 const c=canvas(256,128),g=c.getContext('2d');
 for(let side=0;side<2;side++){
  const x=side*128;g.fillStyle=kit.shirt;g.fillRect(x,0,128,128);
  if(!kit.keeper&&kit.id==='argentina'){g.fillStyle='#eeeede';for(let i=0;i<4;i++)g.fillRect(x+6+i*34,0,17,128);}
  if(!kit.keeper&&kit.id==='japan'){g.fillStyle='#c73342';for(let i=0;i<4;i++)g.fillRect(x+5+i*32,0,13,128);}
  if(!kit.keeper&&kit.id==='usa'){g.fillStyle='#173a73';g.fillRect(x,27,128,14);g.fillStyle='#b93240';g.fillRect(x,43,128,8);}
  if(!kit.keeper&&kit.id==='germany'){g.fillStyle='#273130';g.fillRect(x,22,128,5);g.fillStyle='#a9372f';g.fillRect(x,28,128,4);g.fillStyle='#c9a83b';g.fillRect(x,33,128,4);}
  g.fillStyle=kit.collar;g.fillRect(x,0,128,9);g.fillRect(x,9,16,5);g.fillRect(x+112,9,16,5);
  g.beginPath();g.moveTo(x+42,0);g.lineTo(x+64,24);g.lineTo(x+87,0);g.closePath();g.fill();
  g.fillStyle=kit.shirt;g.beginPath();g.moveTo(x+48,0);g.lineTo(x+64,15);g.lineTo(x+81,0);g.closePath();g.fill();
  g.fillStyle=kit.number;g.font=`bold ${side?60:23}px Arial`;g.textAlign='center';g.textBaseline='middle';g.fillText(String(number),x+64,side?68:72);
  if(!side){g.fillStyle=kit.id==='brazil'?'#28643e':kit.collar;g.fillRect(x+88,29,13,19);g.fillStyle='#eee7b3';g.fillRect(x+91,33,7,9);}
  g.fillStyle='rgba(30,35,24,.15)';g.fillRect(x+2,13,4,115);g.fillRect(x+121,13,4,115);g.fillRect(x,122,128,6);
 }
 const tex=canvasTexture(c);cache.set(key,tex);return tex;
}
function torsoGeometry(){
 const geo=box(24,21,13),pos=geo.attributes.position,uv=geo.attributes.uv;
 for(let i=0;i<pos.count;i++){const y=pos.getY(i);pos.setX(i,pos.getX(i)*(y>0?1.07:.86));}
 for(let i=0;i<uv.count;i++){
  const face=Math.floor(i/4),u=uv.getX(i),v=uv.getY(i);
  if(face===4)uv.setXY(i,u*.5,v);
  else if(face===5)uv.setXY(i,.5+u*.5,v);
  else if(face===2)uv.setXY(i,.02+u*.04,.95+v*.04);
  else uv.setXY(i,.005+u*.018,.15+v*.5);
 }
 geo.clearGroups();geo.computeVertexNormals();return geo;
}
function faceTexture(skin){
 const c=canvas(32,32),g=c.getContext('2d');g.fillStyle=skin;g.fillRect(0,0,32,32);g.fillStyle='#35291d';g.fillRect(0,0,32,7);g.fillRect(0,6,4,9);g.fillRect(28,6,4,9);
 g.fillStyle='#28251d';g.fillRect(5,12,7,2);g.fillRect(20,12,7,2);g.fillStyle='#eee7d7';g.fillRect(7,15,4,2);g.fillRect(21,15,4,2);g.fillStyle='#332a23';g.fillRect(9,15,2,2);g.fillRect(21,15,2,2);g.fillStyle='#926d53';g.fillRect(15,15,3,8);g.fillStyle='#775343';g.fillRect(12,26,10,2);return canvasTexture(c);
}
function shadowTexture(){
 if(cache.has('shadow'))return cache.get('shadow');const c=canvas(64,64),g=c.getContext('2d'),bayer=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
 g.fillStyle='rgba(7,16,3,.69)';
 for(let y=0;y<64;y++)for(let x=0;x<64;x++){const d=((x-32)/31)**2+((y-32)/31)**2;if(d<1&&bayer[(x%4)+(y%4)*4]<Math.min(11,(1-d)*22))g.fillRect(x,y,1,1);}
 const t=canvasTexture(c);cache.set('shadow',t);return t;
}

export function createPlayerModel(team,number=10,role='FW',skin='#c99a73'){
 const kit=kitFor(team,role==='GK'),root=new THREE.Group();root.name=`player-${team?.id}-${number}`;
 const bones={},skinMat=material(skin),shortMat=material(kit.shorts),sockMat=material(kit.socks),bootMat=material('#151c1c'),hairMat=material('#30281f');
 const shirtMat=material('#ffffff',{map:jerseyTexture(kit,number)}),sleeveMat=material(kit.shirt);
 const hips=new THREE.Group();hips.position.y=30;root.add(hips);bones.hips=hips;
 mesh(box(21,11,14),shortMat,hips,0,1,0);
 const torso=new THREE.Group();torso.position.y=5;hips.add(torso);bones.torso=torso;mesh(torsoGeometry(),shirtMat,torso,0,10.5,0);
 mesh(tapered(3,3.2,4),skinMat,torso,0,23,0);
 const head=new THREE.Group();head.position.set(0,28,1);torso.add(head);bones.head=head;
 mesh(box(8.5,10,8.4),skinMat,head,0,0,0);
 const face=mesh(new THREE.PlaneGeometry(8.5,10),material('#ffffff',{map:faceTexture(skin)}),head,0,0,4.23);
 mesh(box(8.8,3,8.8),hairMat,head,0,4.3,-.1);
 for(const [name,sign] of [['left',-1],['right',1]]){
  const arm=new THREE.Group();arm.position.set(sign*13,18,0);torso.add(arm);bones[`${name}Arm`]=arm;
  mesh(tapered(5.2,4.3,8),sleeveMat,arm,0,-4,0);mesh(tapered(3.8,3.2,6),skinMat,arm,0,-10.5,0);
  const elbow=new THREE.Group();elbow.position.y=-13;arm.add(elbow);bones[`${name}Elbow`]=elbow;mesh(tapered(3.2,2.5,11),skinMat,elbow,0,-5.5,0);
  const handMat=role==='GK'?material('#d7d8a6'):skinMat;mesh(box(role==='GK'?5.7:4.6,5.2,role==='GK'?4:3.6),handMat,elbow,0,-12,1);
  const thigh=new THREE.Group();thigh.position.set(sign*6.4,-2,0);hips.add(thigh);bones[`${name}Leg`]=thigh;
  mesh(tapered(5.4,4.1,14),skinMat,thigh,0,-7,0);mesh(tapered(5.8,5.3,5),shortMat,thigh,0,-2.5,0);
  const knee=new THREE.Group();knee.position.y=-14;thigh.add(knee);bones[`${name}Knee`]=knee;
  mesh(tapered(3.9,2.7,13),sockMat,knee,0,-6.5,0);
  const ankle=new THREE.Group();ankle.position.y=-13;knee.add(ankle);bones[`${name}Ankle`]=ankle;
  const foot=mesh(box(6.3,4.2,11.5),bootMat,ankle,0,1.2,3.3);
  const stripe=mesh(box(6.5,1.2,3.5),material('#e0dfc8'),ankle,0,2,2);
 }
 const shadow=mesh(new THREE.PlaneGeometry(38,30),new THREE.MeshBasicMaterial({map:shadowTexture(),transparent:true,depthWrite:false,opacity:1}),root,0,.25,0);shadow.rotation.x=-Math.PI/2;shadow.renderOrder=1;
 const floorBounds=[];
 root.traverse(o=>{if(o.isMesh&&o!==shadow){o.geometry.computeBoundingBox();floorBounds.push({mesh:o,center:o.geometry.boundingBox.getCenter(new THREE.Vector3()),half:o.geometry.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(.5)});}});
 return {root,bones,shadow,team,number,role,kit,floorBounds};
}

export function posePlayer(model,name,frame,total,options={}){
 const p=sampleMotion(name,frame,total),b=model.bones;model.motionName=name;
 b.hips.position.y=30+p.hip;b.hips.rotation.set(p.rootX,p.rootY,p.rootZ*(options.diveSign||1));
 b.torso.rotation.set(p.bodyX,p.bodyY,p.bodyZ);b.head.rotation.set(p.headX,p.headY,0);
 for(const side of ['left','right']){
  b[`${side}Arm`].rotation.set(p[`${side}ArmX`],0,p[`${side}ArmZ`]);
  b[`${side}Elbow`].rotation.set(-p[`${side}Elbow`],0,p[`${side}ElbowZ`]);
  b[`${side}Leg`].rotation.set(p[`${side}LegX`],p[`${side}LegY`],p[`${side}LegZ`]);
  b[`${side}Knee`].rotation.x=p[`${side}Knee`];
  b[`${side}Ankle`].rotation.x=-p[`${side}LegX`]-p[`${side}Knee`]+p[`${side}Ankle`];
 }
 // Pose-only floor contact: keep planted soles and sliding limbs above grass.
 // This does not alter simulation position, collision radii or action timing.
 model.root.updateMatrixWorld(true);let lowest=Infinity;
 for(const {mesh,center:c,half:h}of model.floorBounds){const m=mesh.matrixWorld.elements;lowest=Math.min(lowest,m[1]*c.x+m[5]*c.y+m[9]*c.z+m[13]-Math.abs(m[1])*h.x-Math.abs(m[5])*h.y-Math.abs(m[9])*h.z);}
 model.floorLift=Math.max(0,.15-lowest);if(model.floorLift>0){b.hips.position.y+=model.floorLift;b.hips.updateMatrixWorld(true);}
 model.shadow.material.opacity=clamp(1-Math.max(0,p.hip)*.013,.35,1);
 return p;
}

export function disposePlayerModel(model){
 const geometries=new Set(),materials=new Set(),textures=new Set(),retained=new Set(cache.values());
 model.root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);});
 for(const m of materials){if(m.map&&!retained.has(m.map))textures.add(m.map);m.dispose();}
 for(const g of geometries)g.dispose();for(const t of textures)t.dispose();
}

function pitchTexture(){
 const c=canvas(2048,1280),g=c.getContext('2d'),r=randFactory(98),sx=2048/1600,sy=1280/1000;
 g.fillStyle='#63a327';g.fillRect(0,0,2048,1280);
 for(let i=0;i<16;i++){g.fillStyle=i%2?'#5a8a07':'#63a327';g.fillRect(i*128,0,128,1280);}
 for(let i=0;i<92000;i++){g.fillStyle=r()>.5?'rgba(217,227,96,.09)':'rgba(21,45,5,.10)';g.fillRect(r()*2048,r()*1280,1+r()*2,1+r());}
 g.save();g.scale(sx,sy);g.strokeStyle='#dce6b6';g.lineWidth=3;g.strokeRect(2,2,1596,996);g.beginPath();g.moveTo(800,0);g.lineTo(800,1000);g.stroke();g.beginPath();g.arc(800,500,145,0,Math.PI*2);g.stroke();g.fillStyle='#e5e8c4';g.beginPath();g.arc(800,500,4,0,7);g.fill();
 for(const x of [0,1600]){const d=x===0?1:-1;g.strokeRect(x===0?0:1345,220,255,560);g.strokeRect(x===0?0:1505,365,95,270);g.beginPath();g.arc(x+d*185,500,3.5,0,7);g.fill();g.beginPath();g.arc(x+d*185,500,105,d===1?-1.05:Math.PI-1.05,d===1?1.05:Math.PI+1.05);g.stroke();for(const y of [0,1000]){g.beginPath();g.arc(x,y,25,0,Math.PI*2);g.stroke();}}
 g.restore();return canvasTexture(c);
}
function crowdTexture(){
 const c=canvas(2048,256),g=c.getContext('2d'),r=randFactory(1998),colors=['#e5dfc4','#b9c1ac','#ddd9ba','#6f7d6a','#d34b35','#405f87','#d9ba49','#a1b9a5','#e9e6cd'];g.fillStyle='#67765f';g.fillRect(0,0,c.width,c.height);
 for(let y=0;y<256;y+=5){g.fillStyle='#566751';g.fillRect(0,y,2048,1);for(let x=0;x<2048;x+=4){g.fillStyle=colors[Math.floor(r()*colors.length)];g.fillRect(x+((y/5)%2)*2,y+1,3,3);g.fillStyle='#d0aa7d';g.fillRect(x+1,y,2,1);}}
 for(let x=180;x<2048;x+=260){g.fillStyle='#aaa98d';g.fillRect(x,0,9,256);g.fillStyle='#59634f';g.fillRect(x+9,0,3,256);}return canvasTexture(c);
}
function advertsTexture(){
 const c=canvas(2048,64),g=c.getContext('2d');g.fillStyle='#eeebd8';g.fillRect(0,0,c.width,c.height);const ads=[['TECMO','#ca3129'],["WORLD CUP '98",'#244d9b'],['ARCADE FOOTBALL','#202925'],['SUPER SOCCER','#c22e30'],['O A S I S','#345494'],['TECMO','#ca3129'],['GO FOR THE CUP','#25426e'],['CHAMPIONSHIP','#be3232']];
 ads.forEach(([s,col],i)=>{g.fillStyle=i%2?'#eee9d0':'#ffffec';g.fillRect(i*256,0,255,64);g.fillStyle=col;g.font=`900 ${s==='TECMO'?41:23}px Arial`;g.textAlign='center';g.textBaseline='middle';g.fillText(s,i*256+128,35);g.fillStyle='#29495b';g.fillRect(i*256,0,4,64);});return canvasTexture(c);
}
function cylinderBetween(a,b,r,mat,parent){const d=new THREE.Vector3().subVectors(b,a),m=mesh(new THREE.CylinderGeometry(r,r,d.length(),7),mat,parent);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());return m;}
function createGoal(x){
 const group=new THREE.Group(),white=material('#e6e5d5'),back=x+(x===0?-65:65),positions=[];
 const A=(xx,y,z)=>new THREE.Vector3(xx,z,-y);
 cylinderBetween(A(x,390,0),A(x,390,87),3,white,group);cylinderBetween(A(x,610,0),A(x,610,87),3,white,group);cylinderBetween(A(x,390,87),A(x,610,87),3,white,group);
 for(const y of [390,610]){cylinderBetween(A(x,y,87),A(back,y,69),1.5,white,group);cylinderBetween(A(back,y,0),A(back,y,69),1.5,white,group);}
 const line=(a,b)=>{positions.push(...a,...b);};
 for(let y=390;y<=610;y+=18){line([back,0,-y],[back,69,-y]);line([back,69,-y],[x,87,-y]);}
 for(let z=0;z<=69;z+=12)line([back,z,-390],[back,z,-610]);
 for(let t=0;t<=1.01;t+=.2){const xx=x+(back-x)*t,h=87-18*t;line([xx,h,-390],[xx,h,-610]);for(const y of [390,610])line([xx,0,-y],[xx,h,-y]);}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));group.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:'#c3c6af',transparent:true,opacity:.55})));return group;
}

export function createWorld(scene){
 const staticGroup=new THREE.Group();scene.add(staticGroup);
 const pitch=mesh(new THREE.PlaneGeometry(1600,1000),new THREE.MeshBasicMaterial({map:pitchTexture()}),staticGroup,800,0,-500);pitch.rotation.x=-Math.PI/2;
 const apron=mesh(new THREE.PlaneGeometry(2300,1150),new THREE.MeshBasicMaterial({color:'#5b7e20'}),staticGroup,800,-.15,-500);apron.rotation.x=-Math.PI/2;
 const track=mesh(new THREE.PlaneGeometry(2300,85),new THREE.MeshBasicMaterial({color:'#a34426'}),staticGroup,800,-.05,-1042);track.rotation.x=-Math.PI/2;
 const stands=new THREE.Group();staticGroup.add(stands);
 const seating=mesh(new THREE.PlaneGeometry(2300,330),new THREE.MeshBasicMaterial({map:crowdTexture(),side:THREE.DoubleSide}),stands,800,155,-1125);seating.rotation.x=-.52;
 mesh(box(2300,14,25),material('#c3c0a3'),stands,800,185,-1350);
 mesh(box(2300,5,12),material('#394d4b'),stands,800,176,-1336);
 const advert=mesh(new THREE.PlaneGeometry(2300,25),new THREE.MeshBasicMaterial({map:advertsTexture()}),stands,800,14,-1027);
 for(let x=-300;x<2000;x+=260){mesh(box(7,170,7),material('#abae9a'),stands,x,88,-1290);}
 staticGroup.add(createGoal(0),createGoal(1600));
 for(const x of [0,1600])for(const y of [0,1000]){mesh(new THREE.CylinderGeometry(1.1,1.1,38,5),material('#eee3bd'),staticGroup,x,19,-y);const fl=mesh(new THREE.PlaneGeometry(15,11),new THREE.MeshBasicMaterial({color:'#e8bd31',side:THREE.DoubleSide}),staticGroup,x+7,33,-y);}
 return {staticGroup,pitch,stands};
}

export function createBall(){
 const source=new THREE.IcosahedronGeometry(6.2,1),geo=source.index?source.toNonIndexed():source,pos=geo.attributes.position,colors=[];let seed=7;
 for(let i=0;i<pos.count;i+=3){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const dark=(seed%9)<2,col=new THREE.Color(dark?'#25332d':'#e9e7d8');for(let j=0;j<3;j++)colors.push(col.r,col.g,col.b);}
 geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));const root=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true}));
 const shadow=new THREE.Mesh(new THREE.PlaneGeometry(18,15),new THREE.MeshBasicMaterial({map:shadowTexture(),transparent:true,depthWrite:false}));shadow.rotation.x=-Math.PI/2;return{root,shadow};
}

function effectTexture(kind){
 const key=`effect-${kind}`;if(cache.has(key))return cache.get(key);const c=canvas(64,kind==='flame'||kind==='afterimage'?128:64),g=c.getContext('2d');
 if(kind==='flame'){
  const gr=g.createLinearGradient(0,0,0,128);gr.addColorStop(0,'rgba(255,212,45,0)');gr.addColorStop(.24,'#f9b942');gr.addColorStop(.57,'#e96b36');gr.addColorStop(1,'#ba383b');
  g.fillStyle=gr;g.beginPath();g.moveTo(3,124);g.lineTo(7,70);g.lineTo(18,90);g.lineTo(24,10);g.lineTo(31,43);g.lineTo(42,0);g.lineTo(45,66);g.lineTo(58,42);g.lineTo(62,124);g.closePath();g.fill();
  g.fillStyle='#ffc45f';g.beginPath();g.moveTo(14,124);g.lineTo(24,65);g.lineTo(28,83);g.lineTo(37,30);g.lineTo(40,91);g.lineTo(49,72);g.lineTo(51,124);g.closePath();g.fill();g.fillStyle='#ffe5a1';g.beginPath();g.moveTo(25,124);g.lineTo(33,80);g.lineTo(38,111);g.lineTo(43,94);g.lineTo(43,124);g.fill();
 }else if(kind==='afterimage'){
  g.fillStyle='#ffd95d';g.beginPath();g.moveTo(25,6);g.lineTo(39,6);g.lineTo(43,21);g.lineTo(51,28);g.lineTo(60,56);g.lineTo(52,60);g.lineTo(43,42);g.lineTo(42,67);g.lineTo(55,112);g.lineTo(45,117);g.lineTo(31,80);g.lineTo(21,103);g.lineTo(9,125);g.lineTo(1,119);g.lineTo(15,90);g.lineTo(20,65);g.lineTo(18,41);g.lineTo(10,66);g.lineTo(2,62);g.lineTo(12,28);g.lineTo(24,21);g.closePath();g.fill();
 }else if(kind==='burst'){
  g.strokeStyle='#fffde8';g.lineWidth=1;for(let i=0;i<24;i++){const a=i/24*Math.PI*2;g.beginPath();g.moveTo(32+Math.cos(a)*11,32+Math.sin(a)*11);g.lineTo(32+Math.cos(a)*31,32+Math.sin(a)*31);g.stroke();}
 }else if(kind.startsWith('flag-')){
  createHUD(g).flag(kind.slice(5),0,11,64,42);
 }else{
  const gr=g.createRadialGradient(32,32,2,32,32,32);gr.addColorStop(0,'rgba(255,255,222,1)');gr.addColorStop(.3,'rgba(255,219,103,.9)');gr.addColorStop(1,'rgba(240,100,26,0)');g.fillStyle=gr;g.fillRect(0,0,64,64);
 }
 const tex=canvasTexture(c);cache.set(key,tex);return tex;
}

export function createEffects(scene){
 const group=new THREE.Group();scene.add(group);const pools={},ringPool=[];let cursor={};
 function sprite(kind,x,y,z,w,h,color='#ffffff',opacity=1){
  const index=cursor[kind]||0;cursor[kind]=index+1;const list=pools[kind]||(pools[kind]=[]);let s=list[index];
  if(!s){s=new THREE.Sprite(new THREE.SpriteMaterial({map:effectTexture(kind),transparent:true,depthWrite:false,alphaTest:.05}));group.add(s);list.push(s);}
  s.visible=true;s.position.set(x,z,-y);s.scale.set(w,h,1);s.material.color.set(color);s.material.opacity=opacity;
 }
 function ring(x,y,z,r,opacity,color='#c7efff',vertical=false){
  const idx=cursor.ring||0;cursor.ring=idx+1;let m=ringPool[idx];if(!m){m=mesh(new THREE.TorusGeometry(1,.025,4,32),new THREE.MeshBasicMaterial({color,transparent:true,depthWrite:false}),group);ringPool.push(m);}
  m.visible=true;m.position.set(x,z,-y);m.scale.setScalar(r);m.rotation.set(vertical?0:Math.PI/2,0,0);m.material.color.set(color);m.material.opacity=opacity;
 }
 function reset(){cursor={};for(const pool of Object.values(pools))for(const s of pool)s.visible=false;for(const m of ringPool)m.visible=false;}
 function update(game,inspection){
  reset();if(inspection)return;
  for(const p of game.players||[]){
   // Wind-up effects follow the queued action; no extra physics event is fired.
   const queued=p.pendingAction?.type,charge=clamp((p.motion?.frame||0)/Math.max(1,p.motion?.contactFrame||1),0,1);
   if(queued==='banana'){for(const side of [-1,1])for(let i=0;i<6;i++)ring(p.x-(p.dirY||0)*side*32,p.y+(p.dirX||1)*side*32,10+i*13,7+i*4,.4+charge*.35,i%2?'#a5d3f2':'#eef9ff');}
   else if(queued==='drive'){for(let i=0;i<7;i++)ring(p.x,p.y,8+i*9,28+(i%3)*7+charge*9,.4+charge*.3,i%2?'#9ebee5':'#e9f5ee');}
   else if(queued==='power'){sprite('burst',p.x,p.y,38,90+charge*45,90+charge*45,'#f0f4ff',.3+charge*.35);}
   else if(queued==='overhead'){for(let i=0;i<7;i++)ring(p.x,p.y,7+i*14,34+charge*7,.35+charge*.25,i%2?'#be99f2':'#aecbfa');}
   else if(queued==='direct'){sprite('glow',p.x,p.y,75,25+charge*18,25+charge*18,'#ffdda4',.35+charge*.35);}
   const type=p.skillType||'',time=p.skillTime||0;if(time<=0&&!(p.dash>0))continue;
   if(type==='dash'||type==='dribble'||p.dash>0){for(let i=1;i<=5;i++)sprite('afterimage',p.x-(p.dirX||0)*i*18,p.y-(p.dirY||0)*i*18,34,31,66,'#ffc85b',.48-i*.065);}
   if(type==='scissors'){
    const blue=game.teams[p.team]?.id==='colombia',phase=((p.motion?.frame||0)/42);
    for(let i=0;i<14;i++){const a=i/14*Math.PI*2,r=72+phase*17,h=75+((i*37)%61);sprite('flame',p.x+Math.cos(a)*r,p.y+Math.sin(a)*r,h*.5,35,h,blue?'#7e83ff':'#ffffff',.88);}
   }
   if(type==='lifting'||type==='heel'){for(let i=0;i<5;i++)ring(p.x,p.y,10+i*13,24+i*2,.5-i*.055,type==='heel'?'#9eb8ee':'#d4ebff');}
   if(type==='save'){for(let i=0;i<6;i++)ring(p.x-(p.dirX||0)*i*18,p.y-(p.dirY||0)*i*18,30,22+i*2,.55-i*.06,'#f0f2dc',true);}
   if(type==='powerTackle'){sprite(`flag-${game.teams[p.team]?.id||'korea'}`,p.x,p.y,48,110,78,'#ffffff',.72);}
  }
  for(const e of game.effects||[]){
   const t=clamp((e.age||0)/(e.duration||1),0,1),fade=1-t,x=e.x||0,y=e.y||0,z=e.z||0;
   if(e.type==='scissors'||e.type==='flame'){
    const blue=game.teams[e.team]?.id==='colombia';for(let i=0;i<12;i++){const a=i/12*Math.PI*2,r=(e.radius||78)*(.7+t*.5),h=(76+(i*31%63))*fade;sprite('flame',x+Math.cos(a)*r,y+Math.sin(a)*r,h*.5,32,h,blue?'#7e83ff':'#ffffff',fade*.85);}
   }else if(e.type==='banana'){
    const dx=e.dx||1,dy=e.dy||0;for(const side of [-1,1])for(let i=0;i<7;i++)ring(x-dy*side*36,y+dx*side*36,z+8+i*12+t*25,8+i*4,fade*(.75-i*.06),'#e3f2fb');
   }else if(e.type==='drive'){
    for(let i=0;i<7;i++)ring(x,y,z+8+i*9,32+(i%3)*8+t*18,fade*(.7-i*.05),i%2?'#9ebee5':'#e9f5ee');
   }else if(e.type==='power'){
    sprite('burst',x,y,z+15,95+t*100,95+t*100,'#ffffff',fade);sprite('glow',x,y,z+7,26+t*17,26+t*17,'#ffe1a1',fade*.85);
   }else if(e.type==='direct'){
    for(let i=0;i<5;i++)sprite('glow',x+(e.dx||1)*i*22,y+(e.dy||0)*i*22,z+20+i*3,17+i*2,17+i*2,'#ffce87',fade*(.9-i*.1));
   }else if(e.type==='overhead'){
    for(let i=0;i<8;i++)ring(x,y,z+4+i*14,40+t*12,fade*(.65-i*.045),i%2?'#be99f2':'#aecbfa');
   }else if(e.type==='counter'){
    sprite(`flag-${game.teams[e.team]?.id||'korea'}`,x,y,z+45,115,82,'#ffffff',fade*.68);sprite('burst',x,y,z+6,55+t*70,55+t*70,'#f4edcc',fade*.65);
   }else if(e.type==='rainbow'){for(let i=0;i<7;i++)ring(x,y,z+8+i*12+t*35,25+i*2,fade*(.5-i*.04),'#aac3f0');}
   else if(e.type==='dust'||e.type==='slide'){for(let i=0;i<4;i++)sprite('glow',x+(i-2)*8,y,3+i*2,13+t*22,8+t*13,'#bbd1a3',fade*.34);}
   else if(e.type==='goal'){for(let i=0;i<8;i++)sprite('glow',x+(i-4)*22,y,z+30+t*100,14,22,e.color||'#fff1a4',fade*.75);}
   else{sprite('glow',x,y,z+8,26+t*27,26+t*27,e.color||'#ffde82',fade*.8);if(t<.3)ring(x,y,z+5,10+t*50,fade,'#fff1c4');}
  }
  const b=game.ball;if(b?.trail?.length&&b.owner==null){const tail=b.trail.slice(-9);for(let i=0;i<tail.length;i++){const p=tail[i];if(!Number.isFinite(p.x))continue;const special=!!b.special;sprite('glow',p.x,p.y,(p.z||0)+6,(special?15:7)+(i/tail.length)*5,(special?19:9)+(i/tail.length)*7,special?'#ffd368':'#e5edce',i/tail.length*(special?.7:.22));}}
 }
 return{group,update,reset,sprite,ring};
}
