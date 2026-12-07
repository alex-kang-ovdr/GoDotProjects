import * as THREE from './vendor/three.module.js';

// Original inhabitants of Windrise. Every mesh is generated locally.
export const PAL_SPECIES = [
  { id:'wool', name:'몽실이', english:'Cloudwool', element:'무속성', color:0xf3e4ba, hp:60, speed:1.7, work:'운반', description:'구름처럼 부드러운 초원의 친구. 느긋하지만 맡은 일은 끝까지 해낸다.' },
  { id:'fox', name:'불꼬리', english:'Emberfox', element:'화염', color:0xf59b48, hp:85, speed:2.7, work:'불 피우기', description:'꼬리에 따뜻한 불씨를 품고 다닌다. 모닥불과 전투에서 든든한 친구.' },
  { id:'sprout', name:'잎토리', english:'Sproutbun', element:'풀', color:0x8bbd59, hp:70, speed:2.3, work:'농사', description:'긴 잎사귀 귀로 햇빛을 모은다. 작은 씨앗도 풍성한 밭으로 키워낸다.' },
  { id:'water', name:'물방울', english:'Ripplefin', element:'물', color:0x59bace, hp:80, speed:2.1, work:'관수', description:'반짝이는 물을 좋아하는 호기심 많은 친구. 농장에 생기를 더한다.' },
  { id:'dragon', name:'창공룡', english:'Azurewing', element:'용', color:0x8a83d6, hp:550, speed:2.6, work:'채굴', description:'오래된 유적을 지키는 군도의 수호자. 강한 상대를 만나면 날개를 펼친다.' },
];

const materials = new Map();
function mat(color,opts={}) {
  const key = `${color}-${JSON.stringify(opts)}`;
  if (!materials.has(key)) materials.set(key,new THREE.MeshStandardMaterial({color,roughness:.88,flatShading:true,...opts}));
  return materials.get(key);
}
const geo = {
  sphere:new THREE.SphereGeometry(1,14,10),
  ico:new THREE.IcosahedronGeometry(1,1),
  low:new THREE.IcosahedronGeometry(1,0),
  cube:new THREE.BoxGeometry(1,1,1),
  cylinder:new THREE.CylinderGeometry(1,1,1,10),
  cone:new THREE.ConeGeometry(1,1,8),
  cone4:new THREE.ConeGeometry(1,1,4),
  taper:new THREE.CylinderGeometry(.65,1,1,8),
  ring:new THREE.TorusGeometry(1,.1,6,20),
  half:new THREE.SphereGeometry(1,14,8,0,Math.PI*2,Math.PI/2,Math.PI/2),
};
const C={ink:0x24383e,white:0xfff7df,pink:0xefafa0,wood:0x81543c,woodLight:0xba8451,metal:0x344e59,cyan:0x71e3dd};
function mesh(g,shape,color,p=[0,0,0],s=[1,1,1],r=[0,0,0],opts={}) {
  const m=new THREE.Mesh(typeof shape==='string'?geo[shape]:shape,typeof color==='number'?mat(color,opts):color);
  m.position.set(...p);m.scale.set(...s);m.rotation.set(...r);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
}
function pivot(g,x=0,y=0,z=0) {const p=new THREE.Group();p.position.set(x,y,z);g.add(p);return p;}
function eye(g,x,y,z,size=.07,color=C.ink) {
  mesh(g,'sphere',color,[x,y,z],[size,size*1.28,size*.55]);
  mesh(g,'sphere',0xffffff,[x-size*.25,y+size*.38,z+size*.47],[size*.3,size*.3,size*.2]);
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
function mergeDirect(group) {
  const sets=new Map();
  for(const child of [...group.children]) {
    if(child.isGroup) mergeDirect(child);
    if(!child.isMesh || Array.isArray(child.material) || child.material.transparent) continue;
    const key=child.material.uuid;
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
    const positions=new Float32Array(count*3),normals=new Float32Array(count*3);let offset=0;
    for(const p of parts) {positions.set(p.attributes.position.array,offset);normals.set(p.attributes.normal.array,offset);offset+=p.attributes.position.array.length;p.dispose();}
    const combined=new THREE.BufferGeometry();combined.setAttribute('position',new THREE.BufferAttribute(positions,3));combined.setAttribute('normal',new THREE.BufferAttribute(normals,3));combined.computeBoundingSphere();
    const m=new THREE.Mesh(combined,list[0].material);m.castShadow=true;m.receiveShadow=true;
    for(const old of list) group.remove(old);group.add(m);
  }
}

function wool(root,rig) {
  const b=rig.body;
  mesh(b,'sphere',0xf5e7c7,[0,.72,0],[.59,.57,.52]);
  const bumps=[[-.42,.81,.2],[.42,.81,.2],[-.3,1.13,0],[.29,1.13,0],[0,1.19,-.12],[-.35,.63,-.32],[.35,.63,-.32],[0,.56,-.45]];
  for(const p of bumps) mesh(b,'sphere',0xf7edda,p,[.27,.27,.27]);
  const h=pivot(b,0,1.01,.31);rig.head=h;
  mesh(h,'sphere',0xd4b792,[0,0,.14],[.31,.29,.22]);
  mesh(h,'sphere',0xfff1d6,[0,.26,.01],[.32,.18,.23]);
  mesh(h,'sphere',0xfff1d6,[-.19,.23,.11],[.16,.16,.16]);
  mesh(h,'sphere',0xfff1d6,[.17,.23,.11],[.17,.16,.16]);
  for(const side of [-1,1]) {
    const e=pivot(h,side*.32,.1,0);e.rotation.z=side*.38;rig.ears.push(e);
    mesh(e,'sphere',0xd7bb94,[side*.1,0,0],[.22,.12,.1]);
    mesh(e,'sphere',0xf2bda9,[side*.12,0,.075],[.12,.06,.035]);
    rig.legs.push(feet(root,side*.25,.17,.24,0x68574f,.135),feet(root,side*.25,.17,-.23,0x68574f,.135));
  }
  face(h,.04,.345,.125,.061);
  mesh(h,'sphere',C.pink,[-.21,-.055,.3],[.06,.032,.025]);mesh(h,'sphere',C.pink,[.21,-.055,.3],[.06,.032,.025]);
  const tail=pivot(b,0,.7,-.5);mesh(tail,'sphere',0xfff0d3,[0,0,-.1],[.2,.2,.21]);rig.tail=tail;
}

function fox(root,rig) {
  const b=rig.body;
  mesh(b,'sphere',0xe9843d,[0,.56,0],[.4,.43,.48]);
  mesh(b,'sphere',0xffe7b0,[0,.58,.39],[.27,.32,.13]);
  const h=pivot(b,0,1,.19);rig.head=h;
  mesh(h,'sphere',0xf49a48,[0,.02,0],[.43,.37,.36]);
  mesh(h,'sphere',0xffe8b9,[0,-.1,.31],[.28,.16,.2]);
  mesh(h,'sphere',0xffe8b9,[-.31,-.08,.13],[.17,.15,.17],[0,0,-.3]);
  mesh(h,'sphere',0xffe8b9,[.31,-.08,.13],[.17,.15,.17],[0,0,.3]);
  for(const side of [-1,1]) {
    const e=pivot(h,side*.27,.3,-.015);e.rotation.z=-side*.19;rig.ears.push(e);
    mesh(e,'cone',0xdf6e33,[0,.14,0],[.17,.46,.14]);
    mesh(e,'cone',0x593b42,[0,.15,.095],[.105,.32,.034]);
    rig.legs.push(feet(root,side*.23,.14,.25,0x704539,.125),feet(root,side*.23,.14,-.23,0x704539,.125));
  }
  eye(h,-.17,.055,.324,.069);eye(h,.17,.055,.324,.069);
  mesh(h,'sphere',C.ink,[0,-.025,.49],[.066,.045,.041]);
  const tail=pivot(b,0,.54,-.35);tail.rotation.x=-.4;
  mesh(tail,'sphere',0xe56d32,[0,.14,-.27],[.21,.3,.4],[-.5,0,0]);
  mesh(tail,'sphere',0xf5a83e,[0,.43,-.5],[.29,.36,.29],[-.2,0,0]);
  mesh(tail,'cone',0xffe2a0,[0,.77,-.57],[.24,.45,.2],[-.28,0,0]);rig.tail=tail;
}

function sprout(root,rig) {
  const b=rig.body;
  mesh(b,'sphere',0x79ac55,[0,.56,0],[.37,.44,.32]);
  mesh(b,'sphere',0xd9eaa3,[0,.55,.28],[.25,.29,.1]);
  const h=pivot(b,0,1,.07);rig.head=h;
  mesh(h,'sphere',0x9ec968,[0,.02,0],[.42,.35,.32]);
  mesh(h,'sphere',0xe4eec1,[0,-.14,.25],[.27,.15,.11]);
  for(const side of [-1,1]) {
    const ear=pivot(h,side*.2,.28,-.04);ear.rotation.z=-side*.17;rig.ears.push(ear);
    leaf(ear,0x77af52,[0,.27,0],[.14,.42,.09]);
    leaf(ear,0xc4e698,[0,.29,.071],[.07,.3,.027]);
    const arm=pivot(b,side*.34,.64,.04);mesh(arm,'sphere',0x82b45c,[side*.03,-.08,.02],[.13,.23,.14]);rig.arms.push(arm);
    rig.legs.push(feet(root,side*.22,.11,.12,0xb4d38a,.17));
  }
  face(h,.03,.301,.165,.067);
  mesh(h,'sphere',0xe3a48c,[-.27,-.065,.24],[.065,.031,.028]);mesh(h,'sphere',0xe3a48c,[.27,-.065,.24],[.065,.031,.028]);
  leaf(h,0x46764d,[-.1,.34,.12],[.09,.22,.035],[0,0,-.65]);leaf(h,0x4d8951,[.09,.32,.13],[.08,.2,.04],[0,0,.65]);
  const tail=pivot(b,0,.46,-.31);mesh(tail,'sphere',0xe7edc5,[0,0,-.055],[.16,.16,.16]);rig.tail=tail;
}

function water(root,rig) {
  const b=rig.body;
  mesh(b,'sphere',0x52aec5,[0,.65,0],[.46,.57,.37]);
  mesh(b,'sphere',0xe5f4ed,[0,.63,.31],[.34,.43,.12]);
  const h=pivot(b,0,1.12,.045);rig.head=h;
  mesh(h,'sphere',0x4ba8c5,[0,.015,0],[.38,.33,.31]);
  mesh(h,'sphere',0xe4f4ee,[-.17,-.02,.255],[.16,.18,.09]);mesh(h,'sphere',0xe4f4ee,[.17,-.02,.255],[.16,.18,.09]);
  eye(h,-.15,.055,.329,.067);eye(h,.15,.055,.329,.067);
  mesh(h,'cone4',0xf5bb58,[0,-.065,.39],[.105,.21,.075],[Math.PI/2,Math.PI/4,0]);
  for(const side of [-1,1]) {
    const a=pivot(b,side*.4,.8,-.015);a.rotation.z=side*.25;mesh(a,'sphere',0x348da7,[side*.03,-.17,.01],[.12,.35,.21]);rig.arms.push(a);
    rig.legs.push(feet(root,side*.23,.1,.12,0xe5ad52,.18));
  }
  for(let i=0;i<3;i++) mesh(h,'cone',0x2b8aa9,[(i-1)*.105,.36,-.06],[.09,.26+(i===1?.1:0),.1],[.2,0,(i-1)*-.2]);
  const tail=pivot(b,0,.4,-.34);mesh(tail,'cone',0x348da7,[0,0,-.11],[.14,.3,.12],[-Math.PI/2,0,0]);rig.tail=tail;
}

function wingGeometry(side) {
  const p=new Float32Array([
    0,0,0, side*.7,.75,-.05, side*1.45,.45,-.1,
    0,0,0, side*1.45,.45,-.1, side*1.1,-.12,.02,
    0,0,0, side*1.1,-.12,.02, side*.72,-.25,.06,
    0,0,0, side*.72,-.25,.06, side*.3,-.4,.08,
  ]);
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.computeVertexNormals();return g;
}
function dragon(root,rig,boss) {
  const b=rig.body;
  mesh(b,'sphere',0x7278ba,[0,1.15,0],[.69,.79,.53]);
  mesh(b,'sphere',0xbbccdf,[0,1.11,.46],[.44,.57,.13]);
  for(let i=0;i<3;i++)mesh(b,'cube',0xa9c3d8,[0,.88+i*.2,.577],[.48-i*.035,.027,.023]);
  const h=pivot(b,0,2.02,.05);rig.head=h;
  mesh(h,'sphere',0x8383cb,[0,0,0],[.54,.48,.46]);
  mesh(h,'sphere',0x9b9ad5,[0,-.14,.38],[.4,.24,.34]);
  mesh(h,'sphere',0xc9d4e4,[0,-.285,.38],[.35,.08,.28]);
  for(const side of [-1,1]) {
    mesh(h,'cone',0xe5e3cf,[side*.38,.58,-.1],[.14,.66,.14],[0,0,-side*.25]);
    mesh(h,'sphere',0x4d5088,[side*.34,.165,.31],[.19,.085,.12],[0,0,-side*.2]);
    eye(h,side*.25,.055,.435,.095,0xf2d480);
    mesh(h,'sphere',C.ink,[side*.25,.06,.484],[.029,.078,.025]);
    mesh(h,'sphere',0x65659b,[side*.17,-.12,.674],[.04,.024,.023]);
    mesh(h,'cone',0xe5e3cf,[side*.27,-.24,.59],[.043,.13,.045],[0,0,Math.PI]);
    const a=pivot(b,side*.63,1.45,.05);a.rotation.z=side*.18;
    mesh(a,'sphere',0x646ba9,[0,-.32,0],[.22,.47,.24]);mesh(a,'sphere',0x797ab8,[0,-.62,.075],[.24,.2,.23]);
    for(let j=-1;j<=1;j++)mesh(a,'cone',0xe4e3d5,[j*.12,-.64,.255],[.055,.17,.05],[Math.PI/2,0,0]);rig.arms.push(a);
    const leg=pivot(root,side*.4,.34,.05);mesh(leg,'sphere',0x646ba9,[0,.1,0],[.28,.4,.29]);mesh(leg,'sphere',0x8485bf,[0,-.16,.18],[.3,.18,.4]);
    for(let j=-1;j<=1;j++)mesh(leg,'cone',0xe3e3d6,[j*.16,-.19,.51],[.065,.2,.06],[Math.PI/2,0,0]);rig.legs.push(leg);
    const w=pivot(b,side*.44,1.8,-.27);mesh(w,wingGeometry(side),mat(0xa396cc,{side:THREE.DoubleSide}),[0,0,0]);
    mesh(w,'sphere',0x686ca6,[side*.36,.35,-.055],[.49,.065,.075],[0,0,side*.77]);
    mesh(w,'sphere',0x686ca6,[side*1.07,.6,-.075],[.43,.055,.06],[0,0,-side*.36]);rig.wings.push(w);
  }
  const tail=pivot(b,0,.76,-.42);
  mesh(tail,'sphere',0x646ba9,[0,-.02,-.38],[.25,.28,.55],[-.16,0,0]);
  mesh(tail,'sphere',0x7478b7,[0,.17,-.98],[.16,.2,.4],[.45,0,0]);
  mesh(tail,'cone',0xb2a5de,[0,.43,-1.2],[.22,.46,.2],[-.3,0,0]);rig.tail=tail;
  for(let i=0;i<4;i++)mesh(b,'cone',0xa2a3d9,[0,1.05+i*.3,-.48],[.12,.29,.11],[-.5,0,0]);
  mesh(b,'low',mat(0x83e8ef,{emissive:0x358c99,emissiveIntensity:.6}),[0,1.58,.475],[.14,.2,.08]);
  root.scale.setScalar(boss?1.17:.82);
}

export function createPal(speciesId,{boss=false}={}) {
  const root=new THREE.Group();root.name=`pal-${speciesId}`;
  const rig={body:pivot(root),head:null,legs:[],arms:[],ears:[],wings:[],tail:null,boss,phase:0};
  const factory={wool,fox,sprout,water,dragon}[speciesId]||wool;
  factory(root,rig,boss);mergeDirect(root);
  rig.ears.forEach(p=>p.userData.restZ=p.rotation.z);rig.arms.forEach(p=>p.userData.restZ=p.rotation.z);
  root.userData={...root.userData,rig,species:speciesId,boss};return root;
}

export function animatePal(group,t,speed=0,attacking=false) {
  const r=group.userData.rig;if(!r)return;
  const moving=Math.min(1,Math.abs(speed)/2),cycle=t*(moving>0.1?9:2);
  r.body.position.y=Math.sin(cycle*2)*.035*moving+Math.sin(t*2.3)*.015;
  r.body.rotation.z=Math.sin(cycle)*.045*moving;
  r.body.rotation.x=attacking?-.14:0;
  if(r.head){r.head.rotation.y=Math.sin(t*.9)*.045*(1-moving);r.head.rotation.x=attacking?-.15:Math.sin(t*1.4)*.018;}
  r.legs.forEach((leg,i)=>{leg.rotation.x=Math.sin(cycle+(i%2)*Math.PI)*.55*moving;});
  r.arms.forEach((arm,i)=>{arm.rotation.x=(attacking?-.7:Math.sin(cycle+(i%2)*Math.PI)*.35*moving);arm.rotation.z=(arm.userData.restZ||0)+Math.sin(t*2+i)*.025;});
  r.ears.forEach((ear,i)=>ear.rotation.z=(ear.userData.restZ||0)+Math.sin(t*2.7+i)*.04);
  if(r.tail)r.tail.rotation.y=Math.sin(t*3.1)*.22;
  r.wings.forEach((wing,i)=>{wing.rotation.y=(i===0?-1:1)*(Math.sin(t*2.5)*.13+(attacking?.28:0));});
}

export function createPlayer() {
  const root=new THREE.Group();root.name='explorer';const body=pivot(root),legs=[],arms=[];
  mesh(body,'sphere',0x39787e,[0,1.1,0],[.29,.35,.19]);
  mesh(body,'cube',0xb08c5b,[0,.97,-.015],[.59,.36,.36]);
  mesh(body,'cube',0x2c5b61,[0,1.16,.176],[.3,.3,.04]);
  mesh(body,'cube',0x5e4633,[0,.81,0],[.59,.09,.37]);
  mesh(body,'cube',0xe4c686,[.04,.81,.21],[.1,.075,.035]);
  mesh(body,'sphere',0x2f4850,[0,.72,0],[.3,.17,.19]);
  for(const side of [-1,1]) {
    const leg=pivot(root,side*.155,.74,0);
    mesh(leg,'cylinder',0x3d5557,[0,-.24,0],[.115,.45,.115]);
    mesh(leg,'cube',0x9f875a,[0,-.22,.113],[.16,.13,.035]);
    mesh(leg,'sphere',0x4b3c33,[0,-.58,.065],[.13,.16,.21]);
    mesh(leg,'cylinder',0x65503b,[0,-.43,0],[.135,.13,.135]);legs.push(leg);
    const a=pivot(body,side*.35,1.33,0);a.rotation.z=side*.05;
    mesh(a,'sphere',0xae8d5e,[0,-.14,0],[.135,.22,.14]);
    mesh(a,'cylinder',0xd5a57c,[0,-.37,.015],[.085,.24,.085]);
    mesh(a,'cylinder',0x614a37,[0,-.4,.015],[.096,.13,.096]);
    mesh(a,'sphere',0xd7a47c,[0,-.53,.035],[.09,.105,.095]);arms.push(a);
  }
  mesh(body,'cylinder',0xd5a47c,[0,1.43,0],[.105,.15,.105]);
  const head=pivot(body,0,1.64,0);
  mesh(head,'sphere',0xd8ac84,[0,0,.01],[.22,.265,.215]);
  mesh(head,'sphere',0x4c392d,[0,.11,-.055],[.232,.19,.2]);
  for(const side of [-1,1]) {mesh(head,'sphere',0xd8ac84,[side*.215,-.005,0],[.045,.07,.045]);eye(head,side*.075,.025,.208,.024);mesh(head,'cube',0x4c392d,[side*.075,.077,.203],[.065,.017,.02]);}
  mesh(head,'sphere',0xc58d66,[0,-.035,.214],[.038,.048,.04]);
  mesh(head,'cube',0x87533b,[0,-.108,.196],[.065,.015,.02]);
  mesh(head,'cylinder',0xc5ab75,[0,.19,-.025],[.32,.04,.3]);
  mesh(head,'taper',0xd4ba85,[0,.27,-.025],[.22,.16,.205]);
  mesh(head,'cylinder',0x6d5941,[0,.214,-.025],[.223,.05,.208]);
  mesh(body,'ring',0x47c6ba,[0,1.41,0],[.15,.12,.15],[Math.PI/2,0,0]);
  mesh(body,'sphere',0x51ccbd,[.06,1.32,.21],[.14,.15,.05]);
  const scarf=pivot(body,-.11,1.4,-.11);mesh(scarf,'cube',0x3cb5ae,[-.07,-.24,-.055],[.15,.46,.045],[.2,0,-.15]);
  mesh(body,'cube',0x75583a,[0,1.13,-.25],[.42,.48,.22]);
  mesh(body,'cube',0x90734c,[0,1.32,-.25],[.44,.14,.24]);
  mesh(body,'cube',0xc6af79,[0,1.14,-.373],[.055,.38,.026]);
  for(const side of [-1,1]) mesh(body,'cube',0x7c6242,[side*.185,1.17,.185],[.045,.36,.035],[0,0,-side*.14]);
  mesh(body,'cylinder',0x80a99b,[0,1.44,-.25],[.105,.48,.105],[0,0,Math.PI/2]);
  // Small explorer crossbow, carried in the right hand.
  const weapon=pivot(arms[1],0,-.49,.15);
  mesh(weapon,'cube',0x664b31,[0,0,.1],[.065,.085,.4]);
  mesh(weapon,'cube',0xabb9b2,[0,.02,.18],[.5,.045,.04]);
  mesh(weapon,'cube',0xdad4b6,[0,.05,.2],[.022,.025,.45]);
  mesh(weapon,'cone4',0xbac8c5,[0,.05,.45],[.04,.1,.035],[Math.PI/2,Math.PI/4,0]);
  mergeDirect(root);root.userData.rig={body,head,legs,arms,scarf,weapon};return root;
}

export function animatePlayer(group,t,speed=0,attacking=false) {
  const r=group.userData.rig;if(!r)return;
  const moving=Math.min(1,Math.abs(speed)/3),sprint=Math.abs(speed)>5,cycle=t*(sprint?12:9.2);
  r.body.position.y=Math.abs(Math.sin(cycle))*.055*moving;
  r.body.rotation.x=-(sprint?.11:.04)*moving;
  r.body.rotation.z=Math.sin(cycle)*.025*moving;
  r.legs.forEach((leg,i)=>leg.rotation.x=Math.sin(cycle+i*Math.PI)*.65*moving);
  r.arms.forEach((arm,i)=>{arm.rotation.x=attacking?(i===1?-1.32:-.65):Math.sin(cycle+(i+1)*Math.PI)*.48*moving;arm.rotation.z=(i===0?-.05:.05);});
  r.head.rotation.x=attacking?-.08:0;
  r.scarf.rotation.x=-.15-moving*.45+Math.sin(t*7)*.1*moving;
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
    for(let i=0;i<5;i++) {
      const x=(rand(i+3)-.5)*.9,z=(rand(i+8)-.5)*.7,h=.7+rand(i+4)*.9;
      const c=pivot(g,x,.15,z);c.rotation.z=(rand(i+10)-.5)*.55;c.rotation.x=(rand(i+15)-.5)*.3;
      mesh(c,'cylinder',crystalMat,[0,h*.35,0],[.16,h*.7,.16]);mesh(c,'cone',crystalMat,[0,h*.84,0],[.16,h*.3,.16]);
    }
  }
  mergeDirect(g);return g;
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

export function createSphere() {
  const g=new THREE.Group();g.name='capture-sphere';
  mesh(g,'sphere',mat(0x52a5cf,{roughness:.32,metalness:.22}),[0,0,0],[.19,.19,.19]);
  mesh(g,'half',mat(0xdbe6dc,{roughness:.4,metalness:.15}),[0,0,0],[.192,.192,.192]);
  mesh(g,'ring',0xe5bb68,[0,0,0],[.19,.19,.19],[Math.PI/2,0,0]);
  mesh(g,'sphere',0x5b644f,[0,0,.18],[.072,.072,.032]);
  mesh(g,'sphere',mat(0x8eede1,{emissive:0x3aa8a7,emissiveIntensity:.8}),[0,0,.211],[.044,.044,.016]);
  mergeDirect(g);return g;
}
