import * as THREE from './vendor/three.module.js';

import { PAL_CATALOG, PAL_BY_ID } from './pal-catalog.js';
import { getPalModelProfile } from './pal-model-profiles.js';
import { buildExtendedPal, animateExtendedPal } from './pal-models-extended.js';
import { getPalOverride, applyPalProfileOverride } from './studio-store.js';

// Stable save IDs cover the complete verified public catalog.
// These locally constructed meshes are distinct from the original game assets.
export const PAL_SPECIES = PAL_CATALOG;

const materials = new Map();
function mat(color,opts={}) {
  const key = `${color}-${JSON.stringify(opts)}`;
  if (!materials.has(key)) materials.set(key,new THREE.MeshStandardMaterial({color,roughness:.76,flatShading:false,...opts}));
  return materials.get(key);
}
const geo = {
  sphere:new THREE.SphereGeometry(1,14,10),
  ico:new THREE.IcosahedronGeometry(1,1),
  low:new THREE.IcosahedronGeometry(1,0),
  cube:new THREE.BoxGeometry(1,1,1),
  cylinder:new THREE.CylinderGeometry(1,1,1,10),
  cone:new THREE.ConeGeometry(1,1,10),
  cone4:new THREE.ConeGeometry(1,1,4),
  taper:new THREE.CylinderGeometry(.65,1,1,10),
  ring:new THREE.TorusGeometry(1,.1,5,16),
  half:new THREE.SphereGeometry(1,12,7,0,Math.PI*2,Math.PI/2,Math.PI/2),
};
for(const geometry of Object.values(geo))geometry.userData.shared=true;
const C={ink:0x24383e,white:0xfff7df,pink:0xefafa0,wood:0x81543c,woodLight:0xba8451,metal:0x344e59,cyan:0x71e3dd};
function mesh(g,shape,color,p=[0,0,0],s=[1,1,1],r=[0,0,0],opts={}) {
  const m=new THREE.Mesh(typeof shape==='string'?geo[shape]:shape,typeof color==='number'?mat(color,opts):color);
  m.position.set(...p);m.scale.set(...s);m.rotation.set(...r);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
}
function pivot(g,x=0,y=0,z=0) {const p=new THREE.Group();p.position.set(x,y,z);g.add(p);return p;}
function eye(g,x,y,z,size=.07,color=C.ink) {
  mesh(g,'sphere',color,[x,y,z],[size,size*1.3,size*.5],[0,0,0],{roughness:.22});
  mesh(g,'sphere',0xffffff,[x-size*.27,y+size*.39,z+size*.46],[size*.27,size*.27,size*.16],[0,0,0],{roughness:.22});
}
function feet(g,x,y,z,color,size=.16) {
  const p=pivot(g,x,y,z);mesh(p,'sphere',color,[0,0,.055],[size,size*.7,size*1.3]);return p;
}
function face(g,y,z,width=.18,eyeSize=.065) {
  eye(g,-width,y,z,eyeSize);eye(g,width,y,z,eyeSize);
  mesh(g,'sphere',C.ink,[0,y-.095,z+.045],[.045,.032,.028]);
}
function leaf(g,color,p,s,r=[0,0,0]) {return mesh(g,'sphere',color,p,s,r);}

// Merge static facial and body details into a few draws, keeping rig pivots intact.
const batchMaterials = new Map();
function mergeDirect(group) {
  const sets=new Map();
  for(const child of [...group.children]) {
    if(child.isGroup) mergeDirect(child);
    if(!child.isMesh || Array.isArray(child.material) || child.material.transparent) continue;
    const m=child.material;
    const key=[m.roughness,m.metalness,m.emissive?.getHex(),m.emissiveIntensity,m.side,m.depthWrite].join(':');
    if(!sets.has(key)) sets.set(key,[]);
    sets.get(key).push(child);
  }
  for(const list of sets.values()) {
    if(list.length<2) continue;
    let count=0;const parts=[];
    for(const m of list) {
      m.updateMatrix();const part=(m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone());part.applyMatrix4(m.matrix);
      count+=part.attributes.position.count;parts.push(part);
    }
    const positions=new Float32Array(count*3),normals=new Float32Array(count*3),colors=new Float32Array(count*3);let offset=0;
    for(let i=0;i<parts.length;i++) {const p=parts[i],c=list[i].material.color,vc=p.attributes.color;positions.set(p.attributes.position.array,offset);normals.set(p.attributes.normal.array,offset);for(let j=0;j<p.attributes.position.count;j++){colors[offset+j*3]=c.r*(vc?vc.getX(j):1);colors[offset+j*3+1]=c.g*(vc?vc.getY(j):1);colors[offset+j*3+2]=c.b*(vc?vc.getZ(j):1);}offset+=p.attributes.position.array.length;p.dispose();}
    const combined=new THREE.BufferGeometry();combined.setAttribute('position',new THREE.BufferAttribute(positions,3));combined.setAttribute('normal',new THREE.BufferAttribute(normals,3));combined.setAttribute('color',new THREE.BufferAttribute(colors,3));combined.computeBoundingSphere();
    const source=list[0].material,key=[source.roughness,source.metalness,source.emissive?.getHex(),source.emissiveIntensity,source.side,source.depthWrite].join(':');
    if(!batchMaterials.has(key)){const material=source.clone();material.color.set(0xffffff);material.vertexColors=true;batchMaterials.set(key,material);}
    const m=new THREE.Mesh(combined,batchMaterials.get(key));m.castShadow=true;m.receiveShadow=true;
    for(const old of list) group.remove(old);group.add(m);
  }
}

function curvedTube(points,radii,radial=9,segments=20) {
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),frames=curve.computeFrenetFrames(segments,false),pos=[],indices=[];
  for(let i=0;i<=segments;i++){
    const t=i/segments,p=curve.getPointAt(t),f=t*(radii.length-1),j=Math.min(radii.length-2,Math.floor(f)),r=THREE.MathUtils.lerp(radii[j],radii[j+1],f-j);
    for(let k=0;k<=radial;k++){const a=k/radial*Math.PI*2,v=p.clone().addScaledVector(frames.normals[i],Math.cos(a)*r).addScaledVector(frames.binormals[i],Math.sin(a)*r);pos.push(v.x,v.y,v.z);}
  }
  for(let i=0;i<segments;i++)for(let k=0;k<radial;k++){const a=i*(radial+1)+k,b=a+radial+1;indices.push(a,b,a+1,b,b+1,a+1);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
function leafShape(width=.2,length=.6,depth=.055) {
  const s=new THREE.Shape();s.moveTo(0,0);s.bezierCurveTo(-width*.65,length*.12,-width,length*.55,0,length);s.bezierCurveTo(width,length*.55,width*.65,length*.12,0,0);
  const g=new THREE.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelSize:.018,bevelThickness:.018,bevelSegments:2,steps:1,curveSegments:8});g.translate(0,0,-depth/2);return g;
}
function paintedLeaf(width,length,depth,base,tip,threshold=.62){
  const g=leafShape(width,length,depth),p=g.attributes.position,colors=new Float32Array(p.count*3),a=new THREE.Color(base),b=new THREE.Color(tip);
  for(let i=0;i<p.count;i++){const y=p.getY(i),x=p.getX(i),border=length*threshold+Math.abs(x)*.38+(x>0?.015:-.015),c=y>border?b:a;colors[i*3]=c.r;colors[i*3+1]=c.g;colors[i*3+2]=c.b;}
  g.setAttribute('color',new THREE.BufferAttribute(colors,3));return g;
}
function paintHeight(g,base,tip,height){const p=g.attributes.position,c=new Float32Array(p.count*3),a=new THREE.Color(base),b=new THREE.Color(tip);for(let i=0;i<p.count;i++){const k=p.getY(i)>height?b:a;c[i*3]=k.r;c[i*3+1]=k.g;c[i*3+2]=k.b;}g.setAttribute('color',new THREE.BufferAttribute(c,3));return g;}
function palEye(g,rig,x,y,z,{w=.075,h=.11,outer=0xfff9e8,iris=0x30587a,pupil=0x152838,slant=0,lid=0}={}){
  const e=pivot(g,x,y,z);e.rotation.z=slant;e.scale.z=.55;rig.eyes.push(e);
  mesh(e,'sphere',outer,[0,0,0],[w,h,.027],[0,0,0],{roughness:.25});
  mesh(e,'sphere',iris,[0,-h*.07,.025],[w*.52,h*.76,.015],[0,0,0],{roughness:.25});
  mesh(e,'sphere',pupil,[0,-h*.02,.039],[w*.21,h*.58,.01],[0,0,0],{roughness:.25});
  mesh(e,'sphere',0xffffff,[-w*.22,h*.33,.051],[w*.22,h*.24,.008],[0,0,0],{roughness:.25});
  if(lid)mesh(e,'sphere',lid,[0,h*.63,.021],[w*1.05,h*.48,.018]);return e;
}
function diamond(g,color,x,y,z,s=.1){return mesh(g,new THREE.OctahedronGeometry(1,0),color,[x,y,z],[s,s*1.3,s*.32]);}
function rememberPose(rig,root) {
  rig.rest=[];root.traverse(o=>{if(o.isGroup&&o!==root)rig.rest.push({o,p:o.position.clone(),q:o.quaternion.clone(),s:o.scale.clone()});});
  rig.lastTime=null;rig.gait=0;rig.weight=0;rig.wasAttacking=false;rig.attackStarted=0;
}
function restorePose(rig) {for(const r of rig.rest){r.o.position.copy(r.p);r.o.quaternion.copy(r.q);r.o.scale.copy(r.s);}}
const clamp01=v=>Math.max(0,Math.min(1,v));
const ease=(a,b,v)=>{const t=clamp01((v-a)/(b-a));return t*t*(3-2*t);};
function advanceRig(r,t,speed,attacking,action,duration=.65) {
  const dt=r.lastTime===null?1/60:Math.max(0,Math.min(.1,t-r.lastTime));r.lastTime=t;
  r.weight+=((Math.min(1,Math.abs(speed)/2.6))-r.weight)*(1-Math.exp(-dt*12));
  r.gait+=dt*(Math.abs(speed)*2.7+1.4)*Math.min(1,r.weight*3);
  if(attacking&&!r.wasAttacking){r.attackStarted=t;r.attackSerial=(r.attackSerial||0)+1;}r.wasAttacking=attacking;
  const phase=Number.isFinite(action.attackPhase)?clamp01(action.attackPhase):attacking?clamp01((t-r.attackStarted)/duration):1;
  return {dt,phase,active:attacking||Number.isFinite(action.attackPhase)&&phase<1};
}

function wool(root,rig) {
  const b=rig.body,woolColor=0xfff5e8,shade=0x796269;
  mesh(b,'sphere',woolColor,[0,.79,0],[.66,.67,.59]);
  const tufts=[[-.51,.87,.1],[.51,.87,.1],[-.43,.45,.23],[.43,.45,.23],[-.29,.25,0],[.29,.25,0],[-.43,1.18,.06],[.43,1.18,.06],[0,1.38,.05],[-.28,1.34,.16],[.28,1.34,.16],[-.46,.73,-.35],[.46,.73,-.35],[-.2,1.06,-.48],[.2,1.06,-.48],[0,.4,-.48],[0,.82,-.56]];
  for(let i=0;i<tufts.length;i++)mesh(b,'sphere',i%4===0?0xf0e5df:woolColor,tufts[i],[.25,.245,.23]);
  const h=pivot(b,0,1.02,.43);rig.head=h;
  mesh(h,'sphere',shade,[0,0,.12],[.335,.28,.185]);
  for(const side of [-1,1]) {
    const ear=pivot(h,side*.36,.075,-.11);rig.ears.push(ear);ear.rotation.z=-side*.18;
    mesh(ear,'sphere',shade,[side*.14,.02,0],[.22,.085,.085]);
    mesh(ear,'sphere',0x9d7c7e,[side*.13,.035,.059],[.15,.043,.018]);
    mesh(h,'cone',0xe8b46b,[side*.29,.55,-.13],[.09,.24,.085],[0,0,-side*.18]);
    palEye(h,rig,side*.137,.03,.293,{w:.047,h:.067,outer:0x766253,iris:0xffd776,pupil:0xd5a844});
    const arm=pivot(b,side*.61,.62,.1);mesh(arm,'sphere',shade,[side*.025,-.06,.035],[.12,.19,.135]);rig.arms.push(arm);
    const foot=pivot(root,side*.28,.135,.07);mesh(foot,'sphere',shade,[0,-.015,.05],[.13,.12,.155]);rig.legs.push(foot);
  }
  mesh(h,'sphere',0x513e42,[0,-.065,.306],[.028,.019,.014]);
  mesh(h,curvedTube([[-.035,-.12,.294],[0,-.135,.302],[.035,-.12,.294]],[.008,.009,.008],6,8),0x47383e);
  for(const side of [-1,1])mesh(h,'sphere',woolColor,[side*.33,-.12,-.01],[.18,.21,.22]);
  mesh(h,'sphere',woolColor,[0,.255,-.03],[.25,.15,.20]);
  for(const [y,sz]of [[.66,.105],[.40,.067]]){diamond(b,0x72513c,0,y,.60,sz);diamond(b,0xeab557,0,y,.631,sz*.66);}
  const tail=pivot(b,0,.54,-.6);mesh(tail,'sphere',woolColor,[0,0,-.045],[.15,.15,.15]);rig.tail=tail;
}

function fox(root,rig) {
  const b=rig.body,orange=0xf18725,cream=0xffd66a;
  mesh(b,'sphere',orange,[0,.59,-.025],[.29,.34,.51]);
  mesh(b,'sphere',0xf6a237,[0,.67,.30],[.28,.32,.22]);
  mesh(b,'sphere',cream,[0,.61,.455],[.22,.27,.075]);
  const h=pivot(b,0,.96,.37);rig.head=h;
  mesh(h,'sphere',0xf9912a,[0,0,0],[.345,.29,.31]);
  mesh(h,'sphere',0xf69c32,[0,-.085,.27],[.19,.085,.18]);
  const jaw=pivot(h,0,-.15,.20);mesh(jaw,'sphere',0xf4ad45,[0,0,.10],[.145,.037,.14]);rig.jaw=jaw;
  for(const side of [-1,1]) {
    const e=pivot(h,side*.22,.20,-.025);e.rotation.z=-side*.13;rig.ears.push(e);
    mesh(e,paintedLeaf(.14,.67,.07,0xfb9c36,0x4d3027,.79),mat(0xffffff,{vertexColors:true}));
    mesh(e,leafShape(.065,.48,.018),0xffcf78,[0,.08,.067]);
    for(let j=0;j<2;j++)mesh(h,leafShape(.08,.23-j*.035,.035),orange,[side*(.22+j*.055),-.12-j*.055,.02],[1,1,1],[0,0,-side*(.85+j*.25)]);
    palEye(h,rig,side*.15,.032,.286,{w:.068,h:.087,outer:0xfff1dd,iris:0xf38c6e,pupil:0xc9543e,slant:-side*.15});
    for(const front of [1,-1]){
      const leg=pivot(root,side*.20,.53,front*.29);leg.userData.side=side;leg.userData.front=front;
      mesh(leg,'sphere',0xea7823,[0,-.16,0],[.085,.23,.105]);
      mesh(leg,'sphere',0xb85522,[0,-.39,.032],[.087,.09,.12]);
      const flame=mat(0xffad30,{emissive:0xf79619,emissiveIntensity:.55});
      mesh(leg,curvedTube([[0,-.40,.01],[side*.035,-.28,.015],[side*.01,-.16,-.015]],[.10,.077,.002],7,10),flame);
      mesh(leg,curvedTube([[0,-.41,.08],[side*.022,-.32,.09],[0,-.25,.08]],[.05,.038,.002],6,7),mat(0xffdf70,{emissive:0xf79619,emissiveIntensity:.55}));rig.legs.push(leg);
    }
  }
  mesh(h,'sphere',0x6a3f2a,[0,-.07,.468],[.036,.026,.023]);
  const tail=pivot(b,0,.57,-.46);rig.tail=tail;
  mesh(tail,paintHeight(curvedTube([[0,0,0],[0,.15,-.28],[0,.52,-.52],[0,.87,-.51],[0,1.1,-.34]],[.11,.22,.31,.27,.01],12,30),0xf38628,0x4d3027,.66),mat(0xffffff,{vertexColors:true}));
  mesh(tail,curvedTube([[0,.55,-.28],[0,.79,-.22],[0,1.12,-.20],[.04,1.32,-.16]],[.17,.19,.10,.002],11,24),mat(0xffb526,{emissive:0xf78315,emissiveIntensity:.48}));
  mesh(tail,curvedTube([[0,.66,-.33],[0,.93,-.34],[-.025,1.22,-.21]],[.12,.13,.002],9,18),mat(0xffd548,{emissive:0xffad1b,emissiveIntensity:.7}));
  for(const side of [-1,1])mesh(tail,curvedTube([[side*.15,.59,-.49],[side*.23,.86,-.43],[side*.17,1.12,-.35]],[.09,.07,.001],7,14),mat(0xffa620,{emissive:0xe9560a,emissiveIntensity:.4}));
  rig.flameAnchors=[new THREE.Vector3(0,1.60,-.9)];
}

function sprout(root,rig) {
  const b=rig.body,green=0xf1efbf,leafGreen=0x568d3b;
  mesh(b,'sphere',green,[0,.56,0],[.285,.35,.285]);
  mesh(b,'sphere',0xf5f1c9,[0,.49,.24],[.2,.24,.075]);
  const h=pivot(b,0,.96,.105);rig.head=h;
  mesh(h,'sphere',green,[0,0,0],[.365,.32,.315]);
  for(const side of [-1,1]){
    const e=pivot(h,side*.20,.23,-.045);e.rotation.z=-side*.29;rig.ears.push(e);
    mesh(e,leafShape(.205,.67,.072),0x527b39);
    mesh(e,leafShape(.163,.60,.045),0x8cb94f,[0,.028,.044]);
    mesh(e,curvedTube([[0,.06,.079],[0,.29,.08],[0,.54,.07]],[.009,.008,.002],5,9),0xc5d97a);
    palEye(h,rig,side*.17,.00,.29,{w:.091,h:.112,outer:0xe97843,iris:0xf16923,pupil:0xf7ac30});
    mesh(h,'sphere',0xf6f3cf,[side*.18,.044,.342],[.043,.044,.008],[0,0,0],{roughness:.22});
    const arm=pivot(b,side*.28,.61,.09);mesh(arm,'sphere',green,[side*.015,-.12,.04],[.09,.17,.105]);mesh(arm,'sphere',0xd5d991,[side*.015,-.23,.06],[.08,.07,.085]);rig.arms.push(arm);
    const foot=feet(root,side*.185,.09,.10,0xdde09c,.135);mesh(foot,'sphere',green,[0,.13,-.035],[.075,.18,.08]);rig.legs.push(foot);
  }
  mesh(h,leafShape(.12,.225,.07).rotateZ(Math.PI),0xf36d35,[0,.29,.264]);
  mesh(h,'sphere',0xffad61,[-.025,.205,.313],[.035,.047,.012],[0,0,0],{roughness:.32});
  mesh(h,'sphere',0x69784a,[0,-.095,.317],[.024,.017,.014]);
  mesh(h,curvedTube([[-.035,-.14,.296],[0,-.156,.3],[.035,-.14,.296]],[.007,.007,.007],5,7),0x5c6b43);
  for(let i=0;i<5;i++){
    const a=(i-2)*.48;mesh(b,leafShape(.11,.28,.04),leafGreen,[Math.sin(a)*.25,.76,Math.cos(a)*.22],[1,1,1],[0,0,Math.PI-a]);
  }
  for(const side of [-1,1])mesh(b,'sphere',0xe65c45,[side*.075,.57,.295],[.073,.076,.066],[0,0,0],{roughness:.48});
  const tail=pivot(b,0,.37,-.25);rig.tail=tail;
  mesh(tail,curvedTube([[0,0,0],[0,.18,-.32],[0,.65,-.61],[0,1.04,-.53],[0,1.12,-.17],[0,.96,-.01]],[.12,.23,.32,.30,.17,.008],13,32),0xe9edb9,[0,0,0],[1.12,1,1]);
  mesh(tail,curvedTube([[0,.72,-.40],[0,1.01,-.28],[0,1.13,-.12],[0,1.01,.005]],[.24,.22,.12,.004],11,18),0xfffae7);
  for(const side of [-1,1])mesh(tail,leafShape(.11,.35,.035),0x7aa74e,[side*.13,.46,-.66],[1,1,1],[-.2,0,-side*.4]);
}

function water(root,rig) {
  const b=rig.body,blue=0x1674bd,white=0xf9fae9;
  mesh(b,'sphere',blue,[0,.62,0],[.44,.52,.36]);
  mesh(b,'sphere',white,[0,.49,.312],[.32,.355,.075]);
  const h=pivot(b,0,1.04,.015);rig.head=h;
  mesh(h,'sphere',0x1b7bc2,[0,.02,0],[.395,.35,.32]);
  // One continuous, head-conforming white mask; the blue forehead forms a V.
  const maskOutline=new THREE.Shape();maskOutline.moveTo(-.285,-.035);
  maskOutline.bezierCurveTo(-.30,.10,-.25,.23,-.17,.225);
  maskOutline.bezierCurveTo(-.105,.22,-.07,.10,0,.055);
  maskOutline.bezierCurveTo(.07,.10,.105,.22,.17,.225);
  maskOutline.bezierCurveTo(.25,.23,.30,.10,.285,-.035);
  maskOutline.bezierCurveTo(.27,-.13,.17,-.16,0,-.135);
  maskOutline.bezierCurveTo(-.17,-.16,-.27,-.13,-.285,-.035);maskOutline.closePath();
  const flatMask=new THREE.ShapeGeometry(maskOutline,10),maskPositions=[],maskNormals=[];
  const emitMask=(a,b,c,depth)=>{
    if(depth){const ab=[(a[0]+b[0])/2,(a[1]+b[1])/2],bc=[(b[0]+c[0])/2,(b[1]+c[1])/2],ca=[(c[0]+a[0])/2,(c[1]+a[1])/2];emitMask(a,ab,ca,depth-1);emitMask(ab,b,bc,depth-1);emitMask(ca,bc,c,depth-1);emitMask(ab,bc,ca,depth-1);return;}
    for(const [x,y]of[a,b,c]){const z=.32*Math.sqrt(Math.max(.01,1-(x/.395)**2-((y-.02)/.35)**2)),n=new THREE.Vector3(x/(.395*.395),(y-.02)/(.35*.35),z/(.32*.32)).normalize();maskPositions.push(x,y,z+.008);maskNormals.push(n.x,n.y,n.z);}
  };
  for(let i=0;i<flatMask.index.count;i+=3){const v=[0,1,2].map(j=>{const k=flatMask.index.getX(i+j);return[flatMask.attributes.position.getX(k),flatMask.attributes.position.getY(k)];});emitMask(...v,2);}
  const maskGeometry=new THREE.BufferGeometry();maskGeometry.setAttribute('position',new THREE.Float32BufferAttribute(maskPositions,3));maskGeometry.setAttribute('normal',new THREE.Float32BufferAttribute(maskNormals,3));mesh(h,maskGeometry,white);flatMask.dispose();
  for(const side of [-1,1]){
    palEye(h,rig,side*.17,.035,.294,{w:.094,h:.15,outer:0xffffed,iris:0x194f72,pupil:0x183b55});
    const flipper=pivot(b,side*.39,.79,-.025);flipper.rotation.z=side*.32;rig.arms.push(flipper);
    mesh(flipper,curvedTube([[0,0,0],[side*.12,-.1,.02],[side*.15,-.28,.07],[side*.13,-.36,.10]],[.125,.12,.065,.004],10,16),0x1882ca,[0,0,0],[1,1,.8]);
    const foot=pivot(root,side*.215,.085,.14);mesh(foot,'sphere',0xf4bc35,[0,-.005,.075],[.14,.07,.185]);
    for(let j=-1;j<=1;j++)mesh(foot,'sphere',0xf7cd4f,[j*.067,.002,.195],[.044,.037,.065]);rig.legs.push(foot);
  }
  mesh(h,'sphere',0xffd34a,[0,-.067,.332],[.115,.06,.15]);
  const jaw=pivot(h,0,-.103,.325);mesh(jaw,'sphere',0xe9a827,[0,0,.03],[.105,.024,.115]);rig.jaw=jaw;
  mesh(h,curvedTube([[0,.29,-.04],[0,.43,-.09],[0,.54,-.18],[0,.53,-.25]],[.115,.085,.045,.002],10,18),0x76d6ed);
  mesh(h,curvedTube([[0,.43,-.11],[0,.55,-.18],[0,.56,-.25]],[.062,.037,.001],9,11),0xecfaf3);
  mesh(h,leafShape(.065,.20,.025),0xbbe9ef,[.035,.33,-.075],[1,1,1],[-.35,0,-.6]);
  const redDrop=leafShape(.105,.235,.045);redDrop.rotateZ(Math.PI);mesh(b,redDrop,0xef5a5d,[0,.90,.365]);
  mesh(b,'sphere',0xf88380,[-.023,.79,.395],[.025,.051,.009],[0,0,0],{roughness:.35});
  const tail=pivot(b,0,.33,-.31);mesh(tail,'sphere',0x1674bd,[0,.015,-.14],[.17,.065,.22],[-.18,0,0]);rig.tail=tail;
}

function cat(root,rig){
  const b=rig.body,pink=0xf48a96,darkPink=0xd35b73;
  mesh(b,'sphere',pink,[0,.58,0],[.31,.39,.29]);
  mesh(b,'sphere',0xffe5a4,[0,.56,.253],[.22,.28,.075]);
  const h=pivot(b,0,1.0,.035);rig.head=h;
  mesh(h,'sphere',0xf8949f,[0,0,0],[.37,.32,.30]);
  for(const side of [-1,1]){
    const e=pivot(h,side*.24,.20,-.035);e.rotation.z=-side*.36;rig.ears.push(e);
    mesh(e,leafShape(.17,.41,.065),0xf18a99);
    mesh(e,leafShape(.105,.29,.025),0x9f425e,[0,.045,.05]);
    mesh(e,leafShape(.065,.19,.018),0xc7657d,[0,.05,.071]);
    for(let i=0;i<3;i++)mesh(h,leafShape(.065,.23-i*.02,.035),pink,[side*(.29+i*.01),-.035-i*.075,-.005],[1,1,1],[0,0,-side*(1.05+i*.34)]);
    palEye(h,rig,side*.153,.015,.28,{w:.087,h:.12,outer:0xfffae1,iris:0x20a2d3,pupil:0x25729a,slant:-side*.12,lid:0xf595a0});
    const arm=pivot(b,side*.29,.71,.045);mesh(arm,'sphere',pink,[side*.025,-.17,.02],[.105,.23,.12]);mesh(arm,'sphere',0xf9a0a7,[side*.025,-.31,.06],[.11,.095,.11]);rig.arms.push(arm);
    const leg=feet(root,side*.20,.10,.07,pink,.15);mesh(leg,'sphere',pink,[0,.13,-.035],[.09,.18,.09]);rig.legs.push(leg);
  }
  mesh(h,curvedTube([[0,.24,-.01],[0,.45,-.04],[.035,.63,-.08],[.07,.69,-.12]],[.12,.085,.04,.002],10,18),0xf6959e);
  mesh(h,'sphere',0x8d4d5a,[0,-.078,.309],[.027,.018,.016]);
  mesh(h,curvedTube([[-.095,-.115,.28],[-.05,-.145,.298],[0,-.128,.308],[.05,-.145,.298],[.095,-.115,.28]],[.008,.009,.009,.009,.008],6,12),0x7c4c57);
  const tail=pivot(b,0,.42,-.26);rig.tail=tail;
  mesh(tail,curvedTube([[0,0,0],[.20,.12,-.22],[.34,.32,-.21],[.19,.48,-.31],[.38,.68,-.40],[.42,.92,-.46]],[.075,.07,.075,.065,.065,.015],9,28),pink);
  mesh(tail,leafShape(.10,.25,.055),0xf89ba8,[.40,.79,-.46],[1,1,1],[0,0,-.2]);
}

function dragon(root,rig,boss) {
  // Chillet: four short limbs, continuous weasel body, long tail, no wings/horns.
  const b=rig.body,blue=0x8dd7ef,white=0xe7f1f2,navy=0x31699d;
  mesh(b,'sphere',blue,[0,.69,-.25],[.47,.53,.76]);
  mesh(b,'sphere',white,[0,.62,.255],[.37,.46,.28]);
  const neck=pivot(b,0,.95,.1);rig.neck=neck;
  mesh(neck,curvedTube([[0,-.25,-.06],[0,.10,.04],[0,.49,.12],[0,.88,.23]],[.42,.39,.31,.26],14,27),blue);
  mesh(neck,curvedTube([[0,-.21,.255],[0,.16,.34],[0,.52,.375],[0,.81,.42]],[.30,.29,.235,.17],13,25),white,[0,0,0],[1,1,.66]);
  for(const [x,y,ang,sz]of [[0,.05,0,.36],[-.19,-.035,-.32,.26],[.19,-.035,.32,.26]])mesh(neck,leafShape(.075,sz,.017),navy,[x,y,.39],[1,1,1],[0,0,ang]);
  const h=pivot(neck,0,.91,.23);rig.head=h;
  mesh(h,'sphere',0x8cd9f2,[0,0,.035],[.37,.30,.40]);
  mesh(h,'sphere',white,[0,-.16,.225],[.31,.10,.29]);
  mesh(h,'sphere',0x9de4f6,[0,-.063,.338],[.24,.11,.20]);
  const jaw=pivot(h,0,-.17,.23);mesh(jaw,'sphere',white,[0,0,.07],[.255,.055,.22]);rig.jaw=jaw;
  for(const side of [-1,1]){
    const e=pivot(h,side*.23,.19,-.09);e.rotation.z=-side*.37;rig.ears.push(e);
    mesh(e,paintedLeaf(.21,.78,.09,0x86d5f0,navy,.66),mat(0xffffff,{vertexColors:true}));
    mesh(e,paintedLeaf(.135,.62,.035,0x9ee8f6,0x376e9d,.73),mat(0xffffff,{vertexColors:true}),[0,.065,.073]);
    palEye(h,rig,side*.163,.015,.356,{w:.079,h:.116,outer:0x466d93,iris:0xa2dbec,pupil:0x275674});
    for(let i=0;i<2;i++)mesh(h,leafShape(.085,.25-i*.025,.045),white,[side*.31,-.015-i*.095,-.015],[1,1,1],[0,0,-side*(.9+i*.4)]);
    for(const front of [1,-1]){
      const leg=pivot(root,side*(front>0?.35:.33),front>0?.73:.33,front>0?.33:-.61);leg.userData.side=side;leg.userData.front=front;
      mesh(leg,'sphere',front>0?white:blue,[0,-.14,.02],[.12,.235,.15]);mesh(leg,'sphere',white,[0,front>0?-.32:-.22,.09],[.14,.09,.20]);rig.legs.push(leg);
    }
  }
  mesh(h,'sphere',0x65c4e7,[0,-.055,.524],[.08,.042,.025]);
  for(const side of [-1,1])mesh(h,leafShape(.07,.19,.035),0xa0e4f5,[side*.07,.245,-.13],[1,1,1],[-.52,0,-side*.32]);
  const tail=pivot(b,0,.67,-.82);rig.tail=tail;
  mesh(tail,curvedTube([[0,0,0],[0,.05,-.35],[.04,.35,-.75],[.08,.72,-1.04],[.03,.98,-1.02]],[.37,.33,.24,.14,.002],14,32),blue);
  mesh(tail,curvedTube([[0,-.08,.025],[0,.07,-.31],[.04,.36,-.63]],[.26,.22,.09],11,18),white,[0,0,0],[1,.75,1]);
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){const x=side*(.24-i*.025),y=.10+i*.19,z=-.25-i*.20;mesh(tail,'sphere',navy,[x,y,z],[.018,.085-i*.008,.05],[0,0,side*.20]);}
  }
  const tip=pivot(tail,.04,.76,-1.0);mesh(tip,leafShape(.08,.26,.055),0xe2f4f5,[0,0,0],[1,1,1],[-.4,0,0]);rig.tailTip=tip;
  root.scale.setScalar(boss?1.17:.82);
}

const MODEL_KIT={mesh,pivot,mat,curvedTube,restorePose,advanceRig,clamp01,ease};
const LEGACY_FACTORIES={wool,fox,sprout,water,dragon,cat};

function recolorLegacyVariant(root,baseId,id){
  if(baseId===id)return;
  const hsl={h:0,s:0,l:0};
  function remap(color){
    const c=color.clone();c.getHSL(hsl);
    if(c.getHex()===0||hsl.s<.08)return c;
    if(baseId==='fox'){
      if(hsl.l<.13)return c.set(0x355878);
      if(hsl.h<.18||hsl.h>.94)return c.setHSL(.56,Math.min(.63,hsl.s*.70),Math.min(.86,hsl.l*.77+.22));
    }else if(baseId==='water'){
      if(hsl.h>.43&&hsl.h<.73)return hsl.l>.54?c.setHSL(.135,.77,.55):c.setHSL(.57,.22,Math.max(.10,hsl.l*.45));
    }else if(baseId==='dragon'){
      if(hsl.h>.42&&hsl.h<.76)return c.setHSL(.94,Math.min(.56,hsl.s*.74+.12),Math.min(.82,hsl.l*.81+.13));
    }
    return c;
  }
  root.traverse(o=>{
    if(!o.isMesh)return;
    const original=o.material;
    if(!Array.isArray(original)){
      const skipEyes=baseId==='fox'&&original.roughness===.25;
      const color=skipEyes?original.color:remap(original.color),emissive=original.emissive?remap(original.emissive):new THREE.Color(0);
      o.material=mat(color.getHex(),{roughness:original.roughness,metalness:original.metalness,emissive:emissive.getHex(),emissiveIntensity:original.emissiveIntensity,side:original.side,vertexColors:original.vertexColors});
    }
    const vc=o.geometry.attributes.color;
    if(vc){const geometry=o.geometry.clone();geometry.userData.shared=false;const out=geometry.attributes.color;
      for(let i=0;i<out.count;i++){const c=remap(new THREE.Color().setRGB(out.getX(i),out.getY(i),out.getZ(i)));out.setXYZ(i,c.r,c.g,c.b);}o.geometry=geometry;
    }
  });
}

function applyCustomPaletteTint(root,basePalette,nextPalette){
  if(!Array.isArray(nextPalette)||nextPalette.length<4||!Array.isArray(basePalette))return;
  if(nextPalette.every((c,i)=>c===basePalette[i]))return;
  const src=basePalette.slice(0,4).map(c=>new THREE.Color(c));
  const dst=nextPalette.slice(0,4).map(c=>new THREE.Color(c));
  const remap=col=>{
    let best=0,bestDist=Infinity;
    for(let i=0;i<4;i++){
      const d=(col.r-src[i].r)**2+(col.g-src[i].g)**2+(col.b-src[i].b)**2;
      if(d<bestDist){bestDist=d;best=i;}
    }
    return bestDist<.36?col.clone().lerp(dst[best],.78):col.clone();
  };
  root.traverse(o=>{
    if(!o.isMesh)return;
    const original=o.material;
    if(!Array.isArray(original)&&original?.color){
      const col=remap(original.color);
      o.material=mat(col.getHex(),{roughness:original.roughness,metalness:original.metalness,emissive:original.emissive?.getHex?.()||0,emissiveIntensity:original.emissiveIntensity||0,side:original.side,vertexColors:original.vertexColors});
    }
  });
}

export function createPal(speciesId,{boss=false,profileOverride=null,sizeOverride=null,ignoreStoredOverride=false}={}) {
  const metadata=PAL_BY_ID.get(speciesId);
  if(!metadata)throw new Error(`Unknown Pal species: ${speciesId}`);
  const stored=ignoreStoredOverride?null:getPalOverride(speciesId);
  const baseProfile=getPalModelProfile(metadata);
  const profile=profileOverride?{...baseProfile,...profileOverride}:stored?applyPalProfileOverride(baseProfile,stored):baseProfile;
  const effectiveSize=Number.isFinite(sizeOverride)?sizeOverride:Number.isFinite(stored?.size)?stored.size:(metadata.size||1);
  const root=new THREE.Group();root.name=`pal-${speciesId}`;
  const motion=pivot(root),legacyId=profile.family==='legacy'?profile.legacy:null,
    rig={motion,body:pivot(motion),head:null,neck:null,legs:[],arms:[],ears:[],eyes:[],wings:[],tailSegments:[],tail:null,boss,species:legacyId||speciesId,catalogSpecies:speciesId};
  if(legacyId){
    LEGACY_FACTORIES[legacyId](motion,rig,boss);recolorLegacyVariant(root,legacyId,speciesId);
    if(profile.palette&&baseProfile.palette)applyCustomPaletteTint(root,baseProfile.palette,profile.palette);
    if(legacyId==='dragon'){root.scale.copy(motion.scale);motion.scale.setScalar(1);}
    if(effectiveSize&&metadata.size&&Math.abs(effectiveSize-metadata.size)>.005)root.scale.multiplyScalar(effectiveSize/metadata.size);
    rig.family=legacyId==='wool'?'woolly':legacyId==='fox'?'firefox':legacyId==='sprout'?'leafsquirrel':legacyId==='water'?'penguin':legacyId==='dragon'?'longweasel':'feline-biped';
    rig.profile=profile;
  }else{
    buildExtendedPal(motion,rig,metadata,MODEL_KIT,profile);
    root.scale.setScalar(effectiveSize*(boss?1.22:1));
    root.updateMatrixWorld(true);
    const localBounds=new THREE.Box3().setFromObject(root);
    motion.position.y-=localBounds.min.y/root.scale.y;
  }
  mergeDirect(root);rememberPose(rig,root);root.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(root),dimensions=bounds.getSize(new THREE.Vector3()),headPosition=rig.head===rig.body&&rig.metrics?new THREE.Vector3(0,rig.metrics.bodyY,0).applyMatrix4(rig.body.matrixWorld):rig.head.getWorldPosition(new THREE.Vector3());
  const canonicalMetadata=legacyId?(PAL_BY_ID.get(legacyId)||metadata):metadata,
    aimHeight=legacyId?(canonicalMetadata.aimHeight||.9)*root.scale.y:Math.max(.30,Math.min(dimensions.y*.88,headPosition.y)),
    radius=legacyId?(canonicalMetadata.radius||.5)*root.scale.x:Math.max(.26,Math.min(1.85,Math.max(rig.metrics?.bodyR?.[0]||.4,(rig.metrics?.bodyR?.[2]||.5)*.60)*root.scale.x));
  root.userData={...root.userData,rig,species:speciesId,boss,baseScale:root.scale.clone(),animationVersion:4,family:rig.family,profileKey:profile.profileKey,variantOf:metadata.variantOf||null,modelSource:'procedural-portrait-study',aimHeight,radius,bounds:{width:dimensions.x,height:dimensions.y,depth:dimensions.z,min:bounds.min.toArray(),max:bounds.max.toArray()}};
  return root;
}

export function animatePal(group,t,speed=0,attacking=false,action={}) {
  const r=group.userData.rig;if(!r)return;
  if(r.extended){animateExtendedPal(group,t,speed,attacking,action,MODEL_KIT);return;}
  restorePose(r);const {phase,active}=advanceRig(r,t,speed,attacking,action,.68),w=r.weight*(action.carry?.82:1),gait=r.gait;
  const idle=Math.sin(t*1.7)*.009*(1-w),stride=Math.sin(gait),double=Math.cos(gait*2);
  r.body.position.y+=idle;
  if(r.species==='fox'){
    r.body.position.y+=double*.025*w;r.body.rotation.x+=Math.sin(gait*2)*.025*w;
    r.legs.forEach(leg=>{const diagonal=leg.userData.side*leg.userData.front,cycle=gait+(diagonal>0?0:Math.PI),angle=Math.sin(cycle)*.63*w;leg.rotation.x+=angle;leg.position.y-=(1-Math.cos(angle))*.52;leg.position.y+=Math.max(0,-Math.sin(cycle))*.12*w;});
    r.head.rotation.x-=double*.025*w;r.tail.rotation.x+=double*.055*w;r.tail.rotation.y+=Math.sin(gait-.6)*.07*w+Math.sin(t*1.8)*.045;
  }else if(r.species==='dragon'){
    r.body.position.y-=.07*w;r.body.rotation.y+=Math.sin(gait*.55)*.035*w;
    r.neck.rotation.x+=.20*w+Math.sin(gait*2-.4)*.025*w;r.neck.rotation.y+=Math.sin(gait*.55-.45)*.055*w;r.neck.position.y-=.10*w;
    r.head.rotation.x-=.12*w;r.head.rotation.y-=Math.sin(gait*.55-.9)*.025*w;
    r.legs.forEach(leg=>{const front=leg.userData.front,cycle=gait+(leg.userData.side*front>0?0:Math.PI),angle=Math.sin(cycle)*.48*w;leg.rotation.x+=angle;leg.position.y-=(front>0?.29*w:0)+(1-Math.cos(angle))*.33;leg.position.y+=Math.max(0,-Math.sin(cycle))*.075*w;});
    r.tail.rotation.y+=Math.sin(gait*.55-1.2)*.12*w+Math.sin(t*1.35)*.025;r.tail.rotation.x-=.20*w;r.tailTip.rotation.z+=Math.sin(gait*.55-1.8)*.16*w;
  }else if(r.species==='sprout'){
    const hop=Math.max(0,stride);r.body.position.y+=hop*.11*w;r.body.rotation.x+=double*.04*w;
    r.legs.forEach((leg,i)=>{leg.rotation.x+=(stride*.55+(i?-.08:.08))*w;leg.position.y+=hop*.065*w;});
    r.arms.forEach((arm,i)=>arm.rotation.x+=Math.sin(gait+.5+i*.12)*.33*w);
    r.tail.rotation.x+=Math.sin(gait-.8)*.13*w+Math.sin(t*1.8)*.025;r.tail.rotation.y+=Math.sin(gait*.5-.4)*.06*w;
  }else{
    const penguin=r.species==='water',feline=r.species==='cat';
    r.body.rotation.z+=stride*(penguin?.085:feline?.035:.06)*w;r.body.rotation.y+=stride*(feline?.06:0)*w;
    r.body.position.y+=(1-double)*.025*w;
    r.legs.forEach((leg,i)=>{const c=gait+i*Math.PI;leg.rotation.x+=Math.sin(c)*(penguin?.36:feline?.45:.34)*w;leg.position.y+=Math.max(0,-Math.sin(c))*.045*w;});
    r.arms.forEach((arm,i)=>{arm.rotation.x+=Math.sin(gait+(i+1)*Math.PI)*.21*w;if(penguin)arm.rotation.z+=(i?1:-1)*(.06+Math.abs(stride)*.07)*w;});
    if(r.tail)r.tail.rotation.y+=Math.sin(gait-.6)*.07*w+Math.sin(t*1.8)*.025;
    if(r.head)r.head.rotation.z-=stride*(penguin?.055:.025)*w;
  }
  if(!active){r.head.rotation.y+=Math.sin(t*.53)*.055*(1-w);if(r.neck)r.neck.rotation.z+=Math.sin(t*.85)*.018*(1-w);}
  r.ears.forEach((ear,i)=>{ear.rotation.z+=Math.sin(gait-.4+i*.5)*.035*w;ear.rotation.x-=Math.abs(stride)*.04*w;});
  const blinkTime=((t%4.6)+4.6)%4.6,blink=ease(3.8,3.86,blinkTime)*(1-ease(3.88,3.99,blinkTime));r.eyes.forEach(eye=>eye.scale.y=1-blink*.94);
  r.wings.forEach((wing,i)=>{wing.rotation.y+=(i?-1:1)*(.11+Math.sin(t*1.55)*.065);wing.rotation.z+=(i?1:-1)*Math.sin(t*1.55)*.025;});
  const working=!!action.work;
  if(active||working){
    const p=working?(t%1.35)/1.35:phase,anticipation=ease(0,.22,p)*(1-ease(.22,.38,p)),strike=ease(.2,.38,p)*(1-ease(.43,.88,p)),recover=ease(.4,.65,p)*(1-ease(.65,1,p));
    r.body.position.z+=strike*.18-anticipation*.07;r.body.position.y-=anticipation*.07;
    r.body.rotation.x+=anticipation*.13-strike*.19+recover*.035;
    r.head.rotation.x+=anticipation*.13-strike*.15;
    r.arms.forEach((arm,i)=>{arm.rotation.x+=anticipation*.25-strike*(r.species==='dragon'?.8:.58);arm.rotation.z+=(i?1:-1)*strike*.08;});
    r.wings.forEach((wing,i)=>wing.rotation.y+=(i?-1:1)*(anticipation*.15+strike*.45));
    if(r.tail)r.tail.rotation.x-=anticipation*.12-strike*.08;
    if(r.jaw)r.jaw.rotation.x+=strike*(r.species==='dragon'?.32:.22);
    if(r.species==='dragon'){r.neck.rotation.x-=anticipation*.18-strike*.24;r.head.rotation.x+=strike*.10;r.neck.position.z+=strike*.08;}
    if(r.species==='wool'){r.body.rotation.x-=strike*.20;r.arms.forEach((arm,i)=>arm.rotation.z+=(i?1:-1)*anticipation*.38);}
    if(r.species==='fox'){r.head.position.z+=strike*.055;r.tail.rotation.x-=anticipation*.12;r.ears.forEach(ear=>ear.rotation.x-=anticipation*.11);}
    if(r.species==='water')r.arms.forEach((arm,i)=>arm.rotation.z+=(i?1:-1)*(anticipation*.12+strike*.3));
    if(r.species==='cat'){const hand=(r.attackSerial||0)%2;r.arms[hand].rotation.x-=strike*.48;r.arms[1-hand].rotation.x+=strike*.30;r.body.rotation.y+=(hand?1:-1)*(anticipation*.2-strike*.22);}
  }
  if(action.carry&&!active){r.body.rotation.x-=.035;r.arms.forEach((arm,i)=>{arm.rotation.x=-.95;arm.rotation.z=(i?1:-1)*.17;});if(r.species==='water')r.arms.forEach((arm,i)=>{arm.rotation.x=-.68;arm.rotation.z=(i?1:-1)*.10;});}
  const hit=typeof action.hit==='number'?clamp01(action.hit):action.hit?1:0;
  if(hit){r.body.rotation.x-=hit*.17;r.body.position.z-=hit*.08;r.head.rotation.x+=hit*.11;r.eyes.forEach(eye=>eye.scale.y=Math.min(eye.scale.y,1-hit*.65));}
  const dead=typeof action.dead==='number'?clamp01(action.dead):action.dead?1:0;
  if(dead){r.motion.rotation.z=dead*1.5;r.motion.position.y+=dead*(r.species==='wool'?.58:r.species==='dragon'?.47:.37);r.eyes.forEach(eye=>eye.scale.y=1-dead*.96);if(r.neck)r.neck.rotation.x+=dead*.22;}
  const capture=typeof action.capture==='number'?clamp01(action.capture):action.capture?1:0;
  if(capture){r.motion.scale.setScalar(1-capture*.94);r.motion.position.y+=capture*.55;}
}

function humanoidLimb(parent,x,y,z,color,kind,style={}) {
  const upper=pivot(parent,x,y,z),long=kind==='leg',length=long?.43:.28,lowerLength=long?.42:.25;
  mesh(upper,'sphere',color,[0,-length*.48,0],[long?.105:.082,length*.57,long?.112:.085]);
  const lower=pivot(upper,0,-length,0);
  mesh(lower,'sphere',style.lowerColor??(long?0x3f4e52:0xd7a37b),[0,-lowerLength*.48,.007],[long?.085:.068,lowerLength*.56,long?.093:.073]);
  const end=pivot(lower,0,-lowerLength,.015);
  if(long){mesh(end,'sphere',0x4b3e35,[0,-.045,.07],[.11,.10,.19]);mesh(lower,'cylinder',0x6f5a42,[0,-.34,.008],[.103,.14,.103]);}
  else{mesh(end,'sphere',0xd9a77f,[0,-.025,.015],[.071,.085,.075]);mesh(end,'sphere',0xd9a77f,[x>0?-.054:.054,-.012,.042],[.028,.045,.035]);mesh(lower,'cylinder',style.cuffColor??0x745139,[0,-.15,.007],[.077,.1,.077]);}
  return {upper,lower,end};
}
function makeTool(slot) {
  const g=new THREE.Group();g.name=['bow','axe','pickaxe','sphere','berries'][slot];
  if(slot===0){
    mesh(g,curvedTube([[0,-.57,-.12],[0,-.38,.03],[0,-.12,.10],[0,.12,.10],[0,.38,.03],[0,.57,-.12]],[.02,.027,.031,.031,.027,.02],7,28),0x946131);
    mesh(g,'cylinder',0x4b3b31,[0,0,.1],[.035,.19,.035]);
    const stringGeometry=new THREE.BufferGeometry();stringGeometry.setAttribute('position',new THREE.Float32BufferAttribute([0,-.57,-.12,0,0,-.12,0,.57,-.12],3));
    const string=new THREE.Line(stringGeometry,new THREE.LineBasicMaterial({color:0xe6ddbd}));g.add(string);g.userData.string=string;
    const arrow=new THREE.Group();mesh(arrow,'cylinder',0xd4b480,[0,0,.25],[.012,.94,.012],[Math.PI/2,0,0]);mesh(arrow,'cone4',0x9baeb1,[0,0,.75],[.045,.12,.035],[Math.PI/2,Math.PI/4,0]);
    mesh(arrow,'cube',0xd5d1b8,[0,0,-.15],[.07,.012,.15]);mesh(arrow,'cube',0xd5d1b8,[0,0,-.15],[.012,.07,.15]);g.add(arrow);g.userData.arrow=arrow;
  }else if(slot===1||slot===2){
    g.rotation.x=Math.PI;
    mesh(g,'cylinder',0x92643a,[0,.12,0],[.035,.88,.035]);mesh(g,'cylinder',0x4f3d2b,[0,-.19,0],[.039,.19,.039]);
    if(slot===1){
      const shape=new THREE.Shape();shape.moveTo(-.08,.36);shape.lineTo(.12,.35);shape.quadraticCurveTo(.3,.25,.42,.27);shape.quadraticCurveTo(.46,.45,.39,.62);shape.quadraticCurveTo(.23,.58,.12,.49);shape.lineTo(-.08,.49);shape.closePath();
      const geom=new THREE.ExtrudeGeometry(shape,{depth:.085,bevelEnabled:true,bevelSize:.018,bevelThickness:.018,bevelSegments:2,steps:1,curveSegments:6});geom.translate(0,0,-.0425);
      mesh(g,geom,mat(0xa6b9ba,{metalness:.55,roughness:.35}));mesh(g,'cube',0x5b7079,[0,.42,0],[.13,.22,.13]);
    }else{
      mesh(g,curvedTube([[-.49,.3,0],[-.32,.48,0],[0,.53,0],[.3,.48,0],[.47,.31,0]],[.006,.035,.052,.035,.005],7,22),mat(0x8ea6ad,{metalness:.6,roughness:.37}));
      mesh(g,'cube',0x59717c,[0,.48,0],[.16,.14,.11]);
    }
  }else if(slot===3){const orb=createSphere();orb.scale.setScalar(.84);orb.position.set(0,-.025,.075);g.add(orb);}
  else{
    for(const p of [[-.055,-.01,.04],[.045,.015,.06],[0,-.07,.09]])mesh(g,'sphere',0xdf6650,p,[.07,.075,.07], [0,0,0],{roughness:.4});
    mesh(g,leafShape(.055,.13,.02),0x83b757,[0,.045,.07],[1,1,1],[0,0,-.6]);
  }
  return g;
}

function clothPanel(points,color,g,z=.17){
  const sh=new THREE.Shape();points.forEach(([x,y],i)=>i?sh.lineTo(x,y):sh.moveTo(x,y));sh.closePath();
  const geo=new THREE.ExtrudeGeometry(sh,{depth:.018,bevelEnabled:true,bevelSize:.009,bevelThickness:.006,bevelSegments:1,steps:1});return mesh(g,geo,color,[0,0,z]);
}
export function createPlayer() {
  const root=new THREE.Group();root.name='palworld-survivor';const motion=pivot(root),body=pivot(motion,0,1.03,0),legs=[],arms=[],knees=[],elbows=[],hands=[];
  const skin=0xe3ad90,navy=0x283e62,cloth=0xd9d0af;
  mesh(body,'sphere',navy,[0,.28,0],[.225,.325,.155]);
  mesh(body,'sphere',cloth,[.025,.28,.055],[.215,.315,.13]);
  clothPanel([[-.23,.04],[-.22,.25],[.12,.60],[.22,.54],[.23,.04]],0xe0d7b8,body,.145);
  clothPanel([[-.21,.08],[-.13,.055],[.20,.52],[.14,.56]],0xc5b992,body,.178);
  for(let i=0;i<6;i++){
    const x=-.14+i*.054,y=.13+i*.073;mesh(body,'cube',0xf1e7ca,[x,y,.201],[.038,.011,.009],[0,0,-.63]);
    mesh(body,'cube',0xbfb18a,[x+.015,y+.026,.199],[.034,.009,.009],[0,0,.68]);
  }
  mesh(body,'cube',navy,[0,-.04,0],[.42,.19,.28]);
  clothPanel([[-.22,.03],[-.015,.03],[-.045,-.34],[-.25,-.28]],0xcac6ab,body,.16);
  clothPanel([[.01,.03],[.23,.03],[.27,-.31],[.065,-.35]],0xded5b6,body,.17);
  for(let i=0;i<4;i++){
    mesh(body,'cube',0xb5ae8c,[-.15,-.055-i*.065,.192],[.09,.012,.009],[0,0,.5]);
    mesh(body,'cube',0xb5ae8c,[.15,-.055-i*.065,.198],[.09,.012,.009],[0,0,-.5]);
  }
  mesh(body,'cylinder',navy,[0,.065,0],[.242,.10,.165]);
  mesh(body,'cube',0x78503b,[0,.025,.045],[.45,.043,.29]);mesh(body,'cube',0xd9ba7b,[.035,.025,.204],[.073,.06,.025]);
  const pouch=pivot(body,.205,-.025,.14);mesh(pouch,'sphere',0x80533b,[0,0,.065],[.105,.105,.075]);mesh(pouch,'sphere',0xa2724b,[0,.055,.08],[.11,.055,.075]);mesh(pouch,'sphere',0xe0d6b1,[0,.015,.15],[.023,.021,.01]);
  for(const side of [-1,1]){
    const leg=humanoidLimb(motion,side*.13,.94,0,skin,'leg',{lowerColor:skin});legs.push(leg.upper);knees.push(leg.lower);
    if(side<0){mesh(leg.lower,'cylinder',0xb4b6ad,[0,-.15,.008],[.092,.30,.098]);for(let i=0;i<4;i++)mesh(leg.lower,'ring',0x969d96,[0,-.025-i*.074,.008],[.092,.026,.098],[Math.PI/2,.1,0]);}
    const arm=humanoidLimb(body,side*.27,.52,0,side>0?navy:skin,'arm',{lowerColor:navy,cuffColor:0x35466a});arms.push(arm.upper);elbows.push(arm.lower);hands.push(arm.end);
    if(side<0){mesh(arm.upper,'cylinder',0xbcb18e,[0,-.15,0],[.088,.14,.091]);for(let i=0;i<3;i++)mesh(arm.upper,'cube',0x8a846b,[.0,-.10-i*.035,.09],[.10,.012,.008],[0,0,i%2?.3:-.3]);}
  }
  mesh(body,'cylinder',skin,[0,.66,.005],[.074,.15,.074]);
  mesh(body,'ring',0x354d7c,[0,.648,0],[.092,.07,.092],[Math.PI/2,0,0]);
  const collarL=pivot(body,-.065,.61,.115);mesh(collarL,'cube',0x354d7c,[0,0,0],[.07,.11,.025],[0,0,-.3]);
  const collarR=pivot(body,.065,.61,.115);mesh(collarR,'cube',0x354d7c,[0,0,0],[.07,.11,.025],[0,0,.3]);
  const head=pivot(body,0,.82,.01);
  mesh(head,'sphere',skin,[0,0,0],[.177,.216,.166]);
  mesh(head,'sphere',0xb34635,[0,.091,-.051],[.191,.169,.158]);
  mesh(head,'sphere',0xa43b31,[0,-.04,-.11],[.187,.215,.105]);
  for(const side of [-1,1]){
    mesh(head,'sphere',skin,[side*.174,-.012,-.005],[.033,.052,.035]);
    mesh(head,curvedTube([[side*.13,.125,-.02],[side*.181,.02,.025],[side*.184,-.17,.035],[side*.151,-.235,.015]],[.061,.064,.056,.015],9,18),side<0?0xc14b35:0xaf3c31);
    mesh(head,'sphere',0xf8ecd8,[side*.067,.014,.158],[.035,.046,.018],[0,0,0],{roughness:.25});
    mesh(head,'sphere',0x407f70,[side*.067,.013,.175],[.021,.036,.009],[0,0,0],{roughness:.25});
    mesh(head,'sphere',0x253f43,[side*.067,.014,.184],[.009,.028,.006],[0,0,0],{roughness:.25});
    mesh(head,'sphere',0xffffff,[side*.075,.032,.19],[.008,.012,.004],[0,0,0],{roughness:.25});
    mesh(head,'sphere',0x70322a,[side*.068,.072,.143],[.049,.011,.013],[0,0,-side*.08]);
  }
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.065;mesh(head,curvedTube([[x,.17,.065],[x-.015,.11,.147],[x-.005,.071+Math.abs(x)*.2,.15]],[.036,.032,.006],7,10),i%2?0xbc4431:0xc35137);
  }
  mesh(head,'sphere',0xd39c7d,[0,-.035,.167],[.027,.036,.032]);mesh(head,'sphere',0xb26f63,[0,-.092,.142],[.038,.01,.009]);
  const scarf=pivot(body,-.19,.07,-.045);mesh(scarf,'cube',0x334b73,[-.04,-.23,-.02],[.085,.43,.025],[.12,0,-.16]);
  mesh(body,'cube',0x714c38,[-.10,.28,-.164],[.045,.65,.026],[0,0,.36]);
  const quiver=pivot(body,.19,.29,-.18);quiver.rotation.z=-.2;mesh(quiver,'cylinder',0x77563d,[0,.035,0],[.062,.47,.062]);
  for(let i=0;i<4;i++){mesh(quiver,'cylinder',0xd3c5a0,[(i-1.5)*.024,.39,0],[.006,.34,.006]);mesh(quiver,'cube',0xd8dfd2,[(i-1.5)*.024,.52,0],[.042,.075,.012]);}
  const spherePouch=createSphere();spherePouch.scale.setScalar(.38);spherePouch.position.set(-.22,-.015,.19);body.add(spherePouch);
  const tools=[];
  for(let i=0;i<5;i++){const tool=makeTool(i);const hand=i===0?hands[0]:hands[1];hand.add(tool);tool.position.set(0,-.005,.065);tools.push(tool);}
  const rangedSocket=new THREE.Object3D();rangedSocket.position.set(0,0,.72);tools[0].add(rangedSocket);
  const throwSocket=new THREE.Object3D();throwSocket.position.set(0,-.02,.12);hands[1].add(throwSocket);
  const rig={motion,body,head,legs,knees,arms,elbows,hands,scarf,tools,weapon:tools[0],slot:0,sockets:{ranged:rangedSocket,throw:throwSocket}};
  mergeDirect(root);rememberPose(rig,root);root.userData.rig=rig;root.userData.animationVersion=3;setPlayerTool(root,0);return root;
}

export function setPlayerTool(group,slot=0) {
  const r=group.userData.rig;if(!r?.tools)return;
  r.slot=Math.max(0,Math.min(4,Math.floor(slot)));r.tools.forEach((tool,i)=>tool.visible=i===r.slot);r.weapon=r.tools[r.slot];
}

export function animatePlayer(group,t,speed=0,attacking=false,action={}) {
  const r=group.userData.rig;if(!r)return;restorePose(r);
  const {phase,active}=advanceRig(r,t,speed,attacking,action,r.slot===0?.58:.72),w=r.weight,gait=r.gait,sprint=Math.abs(speed)>5.2;
  const stride=Math.sin(gait),rise=Math.max(0,Math.sin(gait*2)),aiming=!!action.aiming||active&&r.slot===0;
  r.body.position.y+=rise*(sprint?.047:.025)*w;r.body.rotation.x-=w*(sprint?.12:.035);r.body.rotation.y+=Math.sin(gait)*.045*w;
  r.legs.forEach((leg,i)=>{const c=gait+i*Math.PI;leg.rotation.x+=Math.sin(c)*(sprint?.79:.58)*w;r.knees[i].rotation.x+=Math.max(0,-Math.sin(c))*(sprint?.95:.65)*w;});
  r.arms.forEach((arm,i)=>{arm.rotation.x+=Math.sin(gait+(i+1)*Math.PI)*.40*w;arm.rotation.z+=(i?1:-1)*.045;r.elbows[i].rotation.x-=.16+(sprint?.4:.05)*w;});
  r.scarf.rotation.x-=.1+w*.35+Math.sin(gait-.7)*.07*w;
  if(aiming){
    const draw=active?ease(0,.28,phase)*(1-ease(.44,.67,phase)):1,raise=active?ease(0,.18,phase)*(1-ease(.68,1,phase)):1;
    r.body.rotation.y-=.24*raise;r.body.rotation.z-=.025*raise;r.head.rotation.y+=.24*raise;
    r.arms[0].rotation.set(-1.48*raise,0,-.14*raise);r.elbows[0].rotation.x=-.08*raise;
    r.arms[1].rotation.set(-1.30*raise,-.42*raise,.42*raise);r.elbows[1].rotation.x=-1.28*draw;
    r.tools[0].rotation.x=1.48*raise;r.tools[0].rotation.y=.24*raise;r.tools[0].rotation.z=.1*raise;
    const string=r.tools[0].userData.string;if(string){string.geometry.attributes.position.setZ(1,-.12-draw*.20);string.geometry.attributes.position.needsUpdate=true;}
    const arrow=r.tools[0].userData.arrow;if(arrow){arrow.visible=!active||phase<.46;arrow.position.z=-draw*.19;}
  }else{
    const string=r.tools[0].userData.string;if(string){string.geometry.attributes.position.setZ(1,-.12);string.geometry.attributes.position.needsUpdate=true;}
    if(r.tools[0].userData.arrow)r.tools[0].userData.arrow.visible=false;
  }
  if(active&&r.slot!==0){
    const anticipate=ease(0,.22,phase),strike=ease(.22,.43,phase),recover=ease(.5,1,phase),ready=anticipate*(1-strike),follow=strike*(1-recover);
    const kind=action.attackKind||(r.slot===3?'throw':r.slot===4?'eat':'gather');
    if(kind==='throw'){
      r.body.rotation.y+=.36*ready-.28*follow;r.body.rotation.x+=.08*ready-.12*follow;
      r.arms[1].rotation.x=-2.6*ready-1.45*follow;r.arms[1].rotation.z=.35*ready;r.elbows[1].rotation.x=-.7*ready;
      r.arms[0].rotation.x=-.45*follow;r.tools[3].visible=phase<.42||phase>.84;
    }else if(kind==='eat'){
      const reach=ease(0,.3,phase)*(1-ease(.65,1,phase));r.arms[1].rotation.x=-1.55*reach;r.arms[1].rotation.y=-.65*reach;r.elbows[1].rotation.x=-1.3*reach;r.head.rotation.x=.08*reach;
    }else if(kind==='gather'&&r.slot===4){
      r.body.rotation.x+=follow*.23;r.body.position.y-=follow*.035;r.arms[1].rotation.x=-.85*follow;r.elbows[1].rotation.x=-.2*follow;r.tools[4].visible=phase>=.43;
    }else{
      r.body.position.y-=.07*follow;r.body.rotation.y+=.2*ready-.23*follow;r.body.rotation.x-=.06*ready;r.body.rotation.x+=.18*follow;
      r.arms[1].rotation.x=-2.65*ready-1.1*follow;r.elbows[1].rotation.x=-.5*ready-.18*follow;r.arms[1].rotation.z=.15*ready-.17*follow;
      r.arms[0].rotation.x=-.8*ready-.6*follow;r.elbows[0].rotation.x=-.7*ready;
    }
  }
  const jumping=typeof action.jumping==='number'?action.jumping:action.jumping?1:0;
  if(jumping||action.grounded===false){r.body.rotation.x-=.1;r.legs[0].rotation.x-=.28;r.legs[1].rotation.x+=.32;r.knees[0].rotation.x+=.65;r.knees[1].rotation.x+=.45;r.arms.forEach(a=>a.rotation.x-=.25);}
  const dodge=typeof action.dodging==='number'?clamp01(action.dodging):action.dodging?1:0;
  if(dodge){r.motion.rotation.x=-Math.PI*2*dodge;r.body.position.y-=.28*Math.sin(dodge*Math.PI);r.knees.forEach(k=>k.rotation.x+=.8*Math.sin(dodge*Math.PI));r.arms.forEach(a=>a.rotation.x-=.8*Math.sin(dodge*Math.PI));}
  const landing=typeof action.landing==='number'?clamp01(action.landing):action.landing?1:0;
  if(landing){r.body.position.y-=landing*.10;r.knees.forEach(k=>k.rotation.x+=landing*.24);}
  if(r.slot===3&&!active)r.tools[3].visible=true;
  if(r.slot===4&&!active)r.tools[4].visible=true;
}

export function createResource(type,seed=0) {
  const g=new THREE.Group();g.name=`resource-${type}`;g.userData.type=type;
  const rand=(n)=>{const a=Math.sin(seed*17.71+n*63.17)*4257.36;return a-Math.floor(a);};
  if(type==='wood') {
    const height=2.7+rand(1)*.7;
    mesh(g,'taper',0x765c42,[0,height*.42,0],[.21,height*.84,.21]);
    for(const side of [-1,1])mesh(g,'taper',0x806348,[side*.26,height*.7,0],[.1,1.1,.1],[0,0,-side*.6]);
    mesh(g,'ico',0x427e58,[0,height+.15,0],[1.35,1.22,1.16]);
    mesh(g,'ico',0x59925a,[-.7,height-.2,.3],[.85,.8,.85]);
    mesh(g,'ico',0x65a367,[.72,height+.12,.04],[.9,.88,.94]);
    mesh(g,'ico',0x76aa69,[.1,height+.91,.03],[.94,.65,.84]);
    for(let i=0;i<3;i++)mesh(g,'taper',0x6c573e,[Math.sin(i*2.1)*.2,.12,Math.cos(i*2.1)*.2],[.12,.4,.12],[.6*Math.cos(i*2.1),0,.6*Math.sin(i*2.1)]);
  } else if(type==='stone') {
    const colors=[0x7f9295,0x9aa8a6,0x6e858a];
    for(let i=0;i<4;i++)mesh(g,'ico',colors[i%3],[(rand(i+1)-.5)*1.2,.26+rand(i+11)*.28,(rand(i+21)-.5)*.8],[.45+rand(i+31)*.42,.44+rand(i+41)*.35,.38+rand(i+51)*.3],[rand(i)*.6,rand(i+2)*3,rand(i+4)*.5]);
    mesh(g,'cube',0xcad5c3,[.12,.77,.1],[.17,.025,.33],[.3,0,.3]);
  } else if(type==='berry') {
    for(let i=0;i<4;i++)mesh(g,'ico',[0x4c7c44,0x679346,0x6d9b50][i%3],[(i%2-.5)*.56,.48+(i>1?.2:0),(Math.floor(i/2)-.5)*.42],[.49,.47,.45]);
    for(let i=0;i<11;i++){const a=i*2.4;mesh(g,'sphere',i%3?0xd66f5e:0xf18a6c,[Math.sin(a)*.55,.38+rand(i+4)*.56,Math.cos(a)*.45],[.085,.095,.085]);}
  } else {
    const crystalMat=mat(0x6dd8d5,{emissive:0x2d858c,emissiveIntensity:.3,roughness:.36});
    mesh(g,'ico',0x5f7d88,[0,.19,0],[.9,.3,.7]);
    // Flatten crystal shard geometry into root so mergeDirect batches all 5 shards into 1 draw call (6 -> 2 draws/node!)
    const shardObj=new THREE.Object3D(),childObj=new THREE.Object3D(),combinedMat=new THREE.Matrix4(),tmpGeos=[];
    for(let i=0;i<5;i++) {
      const x=(rand(i+3)-.5)*.9,z=(rand(i+8)-.5)*.7,h=.7+rand(i+4)*.9;
      shardObj.position.set(x,.15,z);shardObj.rotation.set((rand(i+15)-.5)*.3,0,(rand(i+10)-.5)*.55);shardObj.scale.set(1,1,1);shardObj.updateMatrix();
      for(const [shape,py,sy] of [['cylinder',h*.35,h*.7],['cone',h*.84,h*.3]]) {
        childObj.position.set(0,py,0);childObj.rotation.set(0,0,0);childObj.scale.set(.16,sy,.16);childObj.updateMatrix();
        combinedMat.multiplyMatrices(shardObj.matrix,childObj.matrix);
        const sg=geo[shape].clone();sg.applyMatrix4(combinedMat);tmpGeos.push(sg);
        const sm=new THREE.Mesh(sg,crystalMat);sm.castShadow=true;sm.receiveShadow=false;g.add(sm);
      }
    }
    mergeDirect(g);
    for(const sg of tmpGeos)sg.dispose();
    g.traverse(o=>{if(o.isMesh)o.receiveShadow=false;});
    return g;
  }
  mergeDirect(g);
  if(type==='berry')g.traverse(o=>{if(o.isMesh)o.receiveShadow=false;});
  return g;
}

function post(g,x,z,h=1,color=C.wood) {mesh(g,'cube',color,[x,h*.5,z],[.15,h,.15]);}
function board(g,p,s,r=[0,0,0],color=C.woodLight) {return mesh(g,'cube',color,p,s,r);}
export function createBuilding(type) {
  const g=new THREE.Group();g.name=`building-${type}`;g.userData.type=type;
  if(type==='palbox') {
    mesh(g,'cylinder',0x53747a,[0,.12,0],[1.05,.24,1.05]);
    mesh(g,'cylinder',0x789397,[0,.25,0],[.87,.07,.87]);
    mesh(g,'cube',0x344c59,[0,.77,0],[1.08,.98,.63]);
    mesh(g,'cube',0x79959b,[0,1.3,0],[1.18,.12,.76]);
    mesh(g,'cube',0x20363f,[0,.92,.337],[.88,.52,.035]);
    const glow=mat(0x76e9e2,{emissive:0x36bbbe,emissiveIntensity:.85,roughness:.3});
    mesh(g,'cube',glow,[0,.96,.364],[.69,.31,.02]);
    mesh(g,'cube',0x2a889a,[0,.96,.38],[.025,.28,.01]);
    mesh(g,'cube',0x2a889a,[0,.96,.382],[.65,.025,.01]);
    mesh(g,'sphere',glow,[.39,.64,.355],[.045,.045,.025]);
    mesh(g,'ring',glow,[0,1.63,0],[.47,.47,.47],[Math.PI/2,0,0]);
    mesh(g,'ring',glow,[0,2.11,0],[.26,.26,.26],[Math.PI/2,0,0]);
    mesh(g,'low',mat(0x80f1e4,{emissive:0x42b6c4,emissiveIntensity:.7,transparent:true,opacity:.7}),[0,1.89,0],[.27,.31,.27]);
    mesh(g,'cylinder',mat(0x68dbde,{transparent:true,opacity:.1,emissive:0x45b4c2,emissiveIntensity:.3}),[0,1.74,0],[.4,.85,.4]);
  } else if(type==='workbench') {
    for(const x of [-.87,.87])for(const z of [-.37,.37])post(g,x,z,.97);
    board(g,[0,1.02,0],[2.2,.16,1.1]);board(g,[0,.28,0],[1.85,.1,.84],[0,0,0],C.wood);
    board(g,[0,1.45,-.5],[2.04,.58,.1],[0,0,0],0x9c7146);
    board(g,[-.48,1.13,.06],[.54,.025,.42],[0,-.2,0],0x83c9c2);
    mesh(g,'cube',0x405762,[.58,1.19,.14],[.26,.2,.32]);mesh(g,'cube',0xa6b4b4,[.58,1.33,.14],[.35,.08,.32]);
    board(g,[.12,1.13,.09],[.06,.05,.44],[0,.4,0],0x6b4c35);mesh(g,'cube',0x637a7d,[.2,1.16,-.11],[.25,.1,.1]);
    mesh(g,'ring',0xd8c188,[-.5,1.58,-.418],[.12,.12,.12]);
  } else if(type==='campfire') {
    for(let i=0;i<9;i++){const a=i*Math.PI*2/9;mesh(g,'ico',0x899494,[Math.sin(a)*.66,.13,Math.cos(a)*.66],[.24,.17,.21]);}
    for(let i=0;i<3;i++)mesh(g,'cylinder',0x795038,[0,.16,0],[.13,1.1,.13],[Math.PI/2,0,i*Math.PI/3]);
    const f1=mesh(g,'cone',mat(0xf89a39,{emissive:0xe75120,emissiveIntensity:.7}),[0,.56,0],[.39,.93,.35]);
    const f2=mesh(g,'cone',mat(0xffda76,{emissive:0xffb02a,emissiveIntensity:1}),[0,.44,.1],[.21,.57,.19]);
    g.userData.flames=[f1,f2];
    const light=new THREE.PointLight(0xffb75f,2.5,5,2);light.position.y=.8;g.add(light);
  } else if(type==='farm') {
    board(g,[0,.08,0],[2.4,.16,2.4],[0,0,0],0x725a3e);
    for(const x of [-1.26,1.26])board(g,[x,.18,0],[.12,.24,2.65]);
    for(const z of [-1.26,1.26])board(g,[0,.18,z],[2.65,.24,.12]);
    for(let z=-1;z<=1;z++){
      board(g,[0,.18,z*.65],[2.2,.13,.32],[0,0,0],0x866b42);
      for(let x=-1;x<=1;x++) {
        mesh(g,'cylinder',0x668e42,[x*.65,.4,z*.65],[.035,.44,.035]);
        for(const side of [-1,1])leaf(g,side===1?0x7db34b:0x5c963f,[x*.65+side*.14,.43,z*.65],[.21,.06,.1],[0,.3,side*.4]);
        mesh(g,'sphere',0xe8a754,[x*.65,.58,z*.65],[.12,.12,.1]);
      }
    }
  } else if(type==='lumber') {
    board(g,[0,.06,0],[2.5,.12,2],[0,0,0],0x786347);
    for(let i=0;i<5;i++) {
      const x=(i%3-1)*.48,y=.3+Math.floor(i/3)*.4;
      mesh(g,'cylinder',0x79533b,[x,y,.2],[.23,1.5,.23],[Math.PI/2,0,0]);
      mesh(g,'cylinder',0xc69d67,[x,y,.963],[.2,.025,.2],[Math.PI/2,0,0]);
      mesh(g,'ring',0xa57c4b,[x,y,.98],[.13,.13,.13]);
    }
    post(g,-1.05,-.75,1.65);post(g,1.05,-.75,1.65);board(g,[0,1.6,-.75],[2.25,.16,.18]);
    mesh(g,'cube',0x9daaa3,[0,1.22,-.75],[1.6,.23,.035]);
  } else if(type==='stonepit') {
    board(g,[0,.05,0],[2.5,.1,2.5],[0,0,0],0x807a62);
    for(const z of [-1.2,1.2])board(g,[0,.2,z],[2.6,.28,.15]);
    for(const x of [-1.2,1.2])board(g,[x,.2,0],[.15,.28,2.5]);
    for(let i=0;i<7;i++){const a=i*2.3;mesh(g,'ico',[0x91a5a6,0x789092,0xa8b2aa][i%3],[Math.sin(a)*.65,.3+(i%3)*.12,Math.cos(a)*.65],[.43,.38,.4],[i*.2,i*.7,0]);}
    board(g,[.83,.96,-.55],[.07,1.1,.07],[0,0,-.35],0xb38a55);mesh(g,'cube',0xa3b6b8,[.98,1.42,-.55],[.65,.12,.15],[0,0,-.35]);
  }
  if(type!=='campfire')mergeDirect(g);return g;
}

let _cachedSphereTemplate=null;
export function createSphere() {
  if(!_cachedSphereTemplate){
    const g=new THREE.Group();g.name='pal-sphere';
    const shell=mat(0x2b9ee0,{roughness:.20,metalness:.24,emissive:0x0c406e,emissiveIntensity:.18}),gold=mat(0xcba653,{metalness:.7,roughness:.32});
    mesh(g,'sphere',shell,[0,0,0],[.19,.19,.19]);
    for(const side of [-1,1]){
      mesh(g,'cylinder',gold,[0,side*.183,0],[.066,.038,.066]);
      mesh(g,'cone',gold,[0,side*.224,0],[.06,.066,.06],[0,0,side>0?0:Math.PI]);
      mesh(g,'ring',gold,[0,side*.166,0],[.092,.092,.092],[Math.PI/2,0,0]);
    }
    const band=[];for(let i=0;i<=28;i++){const a=i/28*Math.PI*2,y=Math.sin(a*3)*.035,r=Math.sqrt(.193*.193-y*y);band.push([Math.cos(a)*r,y,Math.sin(a)*r]);}
    mesh(g,curvedTube(band,Array(band.length).fill(.009),5,32),gold);
    for(let panel=0;panel<4;panel++){
      const phi=panel*Math.PI/2,points=[];
      for(let i=0;i<=12;i++){
        const t=i/12,u=(t-.5)*.27,v=Math.sin(t*Math.PI*2)*.075,z=Math.sqrt(Math.max(.004,.195*.195-u*u-v*v));
        points.push([Math.cos(phi)*u+Math.sin(phi)*z,v,Math.cos(phi)*z-Math.sin(phi)*u]);
      }
      mesh(g,curvedTube(points,Array(points.length).fill(.012),5,16),gold);
      for(const side of [-1,1]){
        const az=phi+side*.24,p=[[Math.sin(az)*.12,side*.145,Math.cos(az)*.12],[Math.sin(az+.16)*.168,side*.083,Math.cos(az+.16)*.168],[Math.sin(az+.34)*.188,side*.027,Math.cos(az+.34)*.188]];
        mesh(g,curvedTube(p,[.013,.013,.007],5,8),gold);
      }
    }
    mergeDirect(g);
    g.traverse(o=>{if(o.isMesh&&o.geometry)o.geometry.userData.shared=true;});
    _cachedSphereTemplate=g;
  }
  return _cachedSphereTemplate.clone(true);
}

/** Release one creature/player instance without disposing shared primitive caches. */
export function disposePal(model){
  if(!model||model.userData.disposed)return;
  const geometries=new Set(),materials=new Set();
  model.traverse(object=>{if(object.geometry&&!object.geometry.userData.shared)geometries.add(object.geometry);for(const material of (Array.isArray(object.material)?object.material:object.material?[object.material]:[]))if(material.userData.instanceOwned)materials.add(material);});
  for(const geometry of geometries)geometry.dispose();for(const material of materials)material.dispose();
  model.removeFromParent();model.userData.disposed=true;
}
