import * as THREE from './vendor/three.module.js';
import { createResource } from './models.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const shoreRadius = a => 61 + Math.sin(a * 3 + .3) * 5 + Math.cos(a * 5 - .8) * 3 + Math.sin(a * 2) * 2;

export function isInland(x, z, margin = 0) {
  return Math.hypot(x, z) < shoreRadius(Math.atan2(z, x)) - 2.2 - margin;
}

export function terrainHeight(x, z) {
  const r = Math.hypot(x, z), edge = shoreRadius(Math.atan2(z, x));
  let h = .7 + Math.sin(x * .061) * Math.cos(z * .059) * 1.05 + Math.sin(x * .13 + z * .052) * .34;
  h += Math.exp(-((x + 31) ** 2 + (z + 20) ** 2) / 390) * 3.1;
  h += Math.exp(-((x - 30) ** 2 + (z - 3) ** 2) / 250) * 1.55;
  h = THREE.MathUtils.lerp(.68, h, smooth(5, 14, Math.hypot(x, z - 12)));
  h = THREE.MathUtils.lerp(1.4, h, smooth(5, 13, Math.hypot(x - 28, z + 33)));
  h = THREE.MathUtils.lerp(h, -.85, smooth(edge - 9, edge + .5, r));
  return h;
}

function rng(seed) { let s = seed >>> 0; return () => { s = (1664525 * s + 1013904223) >>> 0; return s / 4294967296; }; }
function mesh(geo, material, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m; }
const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .94, flatShading: true, ...extra });

function createGround() {
  const positions = [], colors = [], normals = [];
  const sectors = 144, rings = 53;
  const grass = new THREE.Color(), sand = new THREE.Color(0xf5d6a0);
  const point = (ring, sector) => {
    const a = sector / sectors * TAU, r = shoreRadius(a) * ring / rings;
    return [Math.cos(a) * r, terrainHeight(Math.cos(a) * r, Math.sin(a) * r), Math.sin(a) * r];
  };
  const tri = (a, b, c, seed) => {
    const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
    const r = Math.hypot(cx, cz), edge = shoreRadius(Math.atan2(cz, cx));
    const v = Math.sin(cx * 8.59 + cz * 4.17 + seed) * .5 + .5;
    grass.setHSL(.228 + Math.sin(cx * .05) * .012, .44 + v * .10, .43 + v * .075);
    grass.lerp(sand, smooth(edge - 7.6, edge - 4.7, r));
    if (r > edge - 1.5) grass.multiplyScalar(.90);
    for (const p of [a, b, c]) { positions.push(...p); colors.push(grass.r, grass.g, grass.b); }
  };
  for (let r = 0; r < rings; r++) for (let s = 0; s < sectors; s++) {
    const a = point(r, s), b = point(r + 1, s), c = point(r + 1, s + 1), d = point(r, s + 1);
    tri(a, c, b, r * sectors + s); if (r) tri(a, d, c, r * sectors + s + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  ground.receiveShadow = true;
  ground.name = 'Windrise terrain';
  return ground;
}

function createPath() {
  const positions = [], path = [];
  for (let i = 0; i <= 100; i++) {
    const z = 23 - i * .53, x = Math.sin((z - 12) * .09) * 3.1 - smooth(-5, -29, z) * 2;
    path.push({ x, z, w: 1.35 + Math.sin(i * .19) * .24 });
  }
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    const p = (x, z) => [x, terrainHeight(x, z) + .025, z];
    const al = p(a.x - a.w, a.z), ar = p(a.x + a.w, a.z), bl = p(b.x - b.w, b.z), br = p(b.x + b.w, b.z);
    positions.push(...al, ...bl, ...ar, ...ar, ...bl, ...br);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.computeVertexNormals();
  const road = new THREE.Mesh(geo, material(0xd9c48d, { side: THREE.DoubleSide })); road.receiveShadow = true;
  return road;
}

function createWater() {
  const uniforms = { uTime: { value: 0 }, uFog: { value: new THREE.Color(0xa7dfe2) } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 vWorld; uniform float uTime;
      void main(){vec3 p=position; p.z+=sin(p.x*.08+uTime*.65)*.085+cos(p.y*.10+uTime*.48)*.055;
      vec4 wp=modelMatrix*vec4(p,1.);vWorld=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}`,
    fragmentShader: `varying vec3 vWorld;uniform float uTime;uniform vec3 uFog;
      void main(){float d=length(vWorld.xz);float ripple=sin(vWorld.x*.83+sin(vWorld.z*.29+uTime*.4)*2.+uTime*.65)*sin(vWorld.z*.74-uTime*.45);
      vec3 col=mix(vec3(.12,.69,.71),vec3(.085,.44,.60),smoothstep(67.,190.,d));
      col+=vec3(.035,.08,.07)*pow(max(0.,ripple),10.);
      float f=1.-exp(-pow(length(vWorld-cameraPosition)*.0036,2.));col=mix(col,uFog,clamp(f,0.,.92));
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 36, 36), mat);
  water.rotation.x = -Math.PI / 2; water.position.y = -.41; water.name = 'Sea';
  return { water, uniforms };
}

function createFoam() {
  const positions = [], count = 240;
  for (let i = 0; i < count; i++) {
    if (i % 11 > 7) continue;
    const a = i / count * TAU, b = (i + .82) / count * TAU;
    const r1 = shoreRadius(a) - .7, r2 = shoreRadius(b) - .7;
    const pt = (q, r) => [Math.cos(q) * r, -.24, Math.sin(q) * r];
    const a1 = pt(a, r1), a2 = pt(a, r1 + .25), b1 = pt(b, r2), b2 = pt(b, r2 + .25);
    positions.push(...a1, ...b1, ...a2, ...a2, ...b1, ...b2);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xdffff3, transparent: true, opacity: .65, side: THREE.DoubleSide, depthWrite: false }));
}

function createVegetation(scene, random) {
  const dummy = new THREE.Object3D();
  const bladeGeo = new THREE.BufferGeometry();
  bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute([-.07,0,0,.07,0,0,.02,.42,.03, 0,0,-.07,0,0,.07,-.025,.34,0],3));
  bladeGeo.computeVertexNormals();
  const grass = new THREE.InstancedMesh(bladeGeo, material(0x5c9e47, { side: THREE.DoubleSide }), 2300);
  const flowerStem = new THREE.InstancedMesh(new THREE.CylinderGeometry(.018,.026,.32,3), material(0x477744), 220);
  const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.11,0), material(0xffffff), 220);
  const flowerColors = [0xffe58a, 0xfff5db, 0xbac2ff, 0xf8acb8];
  let g = 0, f = 0;
  for (let i = 0; i < 4200 && g < 2300; i++) {
    const x = (random()-.5)*132, z = (random()-.5)*132;
    if (!isInland(x,z,7) || Math.hypot(x,z-12)<5.8 || (Math.abs(x-Math.sin((z-12)*.09)*3.1)<2 && z<25 && z>-30)) continue;
    const y = terrainHeight(x,z);
    dummy.position.set(x,y+.015,z); dummy.rotation.set(0,random()*TAU,0); const s=.6+random()*.9; dummy.scale.set(s,s,s);
    dummy.updateMatrix(); grass.setMatrixAt(g++,dummy.matrix);
    if (f<220 && random()<.20) {
      dummy.position.set(x,y+.17,z); dummy.scale.set(1,1,1); dummy.rotation.set(0,0,0);dummy.updateMatrix();flowerStem.setMatrixAt(f,dummy.matrix);
      dummy.position.y=y+.34;dummy.scale.set(1.2,.55,1.2);dummy.updateMatrix(); flowers.setMatrixAt(f,dummy.matrix);flowers.setColorAt(f,new THREE.Color(flowerColors[f%flowerColors.length])); f++;
    }
  }
  grass.count=g; flowers.count=f; flowerStem.count=f;
  grass.receiveShadow=true;scene.add(grass,flowerStem,flowers);

  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.20,.32,3.2,6),material(0x775640),62);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),material(0x49855a),186);
  let n=0;
  for(let i=0;i<600 && n<62;i++) {
    const a=random()*TAU,r=30+random()*25,x=Math.cos(a)*r,z=Math.sin(a)*r;
    if(!isInland(x,z,8)||Math.hypot(x-28,z+33)<10||Math.abs(x)<9)continue;
    const scale=.8+random()*.9,y=terrainHeight(x,z);
    dummy.position.set(x,y+1.6*scale,z);dummy.scale.set(scale,scale,scale);dummy.rotation.set(0,random()*TAU,0);dummy.updateMatrix();trunk.setMatrixAt(n,dummy.matrix);
    for(let k=0;k<3;k++){
      dummy.position.set(x+(k-1)*.65*scale,y+(3.9+(k===1?.7:0))*scale,z+(k===1?.1:.2)*scale);
      dummy.scale.set((1.65-k*.05)*scale,(1.55-k*.15)*scale,(1.55+k*.02)*scale);dummy.rotation.set(.05*k,k*1.4,0);dummy.updateMatrix();crown.setMatrixAt(n*3+k,dummy.matrix);
      crown.setColorAt(n*3+k,new THREE.Color().setHSL(.32+random()*.035,.33+random()*.1,.32+random()*.10));
    }n++;
  }
  trunk.count=n;crown.count=n*3;trunk.castShadow=true;trunk.receiveShadow=true;crown.castShadow=true;scene.add(trunk,crown);

  const pebbles=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),material(0xa5b1a3),95);let p=0;
  for(let i=0;i<150&&p<95;i++){
    const a=random()*TAU,r=48+random()*13,x=Math.cos(a)*r,z=Math.sin(a)*r;if(!isInland(x,z,1))continue;
    const s=.12+random()*.34;dummy.position.set(x,terrainHeight(x,z)+s*.3,z);dummy.scale.set(s*1.4,s*.7,s);dummy.rotation.set(random(),random()*TAU,random());dummy.updateMatrix();pebbles.setMatrixAt(p++,dummy.matrix);
  }pebbles.count=p;pebbles.receiveShadow=true;scene.add(pebbles);
}

function createRuins(scene) {
  const group=new THREE.Group(),stone=material(0x9bada1),lightStone=material(0xc2ccbc),dark=material(0x6e8b81),moss=material(0x679859);
  const glow=material(0x7be7d6,{emissive:0x1cc8bc,emissiveIntensity:.5});
  const x=-3,z=-25,y=terrainHeight(x,z);group.position.set(x,y,z);
  for(const side of [-1,1]){
    const base=mesh(new THREE.CylinderGeometry(1.25,1.5,.5,6),lightStone,side*5,.25,0);group.add(base);
    group.add(mesh(new THREE.CylinderGeometry(.83,1.05,5.8,5),stone,side*5,3.35,0));
    for(let j=0;j<4;j++)group.add(mesh(new THREE.BoxGeometry(1.9,.2,1.7),dark,side*5,1+j*1.4,0));
    group.add(mesh(new THREE.BoxGeometry(2.1,.55,2),lightStone,side*5,6.55,0));
    group.add(mesh(new THREE.BoxGeometry(.12,3.2,.03),glow,side*5,3.6,.91));
    group.add(mesh(new THREE.BoxGeometry(1.8,.16,1.8),moss,side*5,6.9,0));
  }
  for(let i=0;i<11;i++){
    const a=(i+.5)/11*Math.PI;
    const b=mesh(new THREE.BoxGeometry(1.56,1.16,1.85),i%3===0?lightStone:stone,Math.cos(a)*5,6.25+Math.sin(a)*2.6,0);
    b.rotation.z=-Math.cos(a)*.44;group.add(b);
  }
  const crystal=mesh(new THREE.OctahedronGeometry(.65),glow,0,6.2,0);crystal.scale.y=1.8;group.add(crystal);
  const platform=mesh(new THREE.CylinderGeometry(3.6,3.9,.23,12),dark,0,.05,0);platform.receiveShadow=true;group.add(platform);
  const ring=mesh(new THREE.TorusGeometry(2.8,.045,4,42),glow,0,.18,0);ring.rotation.x=-Math.PI/2;group.add(ring);
  for(let i=0;i<7;i++){
    const block=mesh(new THREE.BoxGeometry(1.8,.38,1.1),i%2?stone:lightStone,(i%2?1:-1)*(.7+i*.6),.15,4.8+i*.7);block.rotation.y=i*.8;group.add(block);
  }
  scene.add(group);

  // A weathered sentinel on the western ridge gives the island a readable landmark.
  const tower=new THREE.Group(),tx=-31,tz=-29,ty=terrainHeight(tx,tz);tower.position.set(tx,ty,tz);
  tower.add(mesh(new THREE.CylinderGeometry(2.3,3.9,6.8,5),dark,0,3.1,0));
  tower.add(mesh(new THREE.CylinderGeometry(1.6,2.2,4.8,5),stone,.1,8.2,0));
  tower.add(mesh(new THREE.CylinderGeometry(2.5,2.1,.55,6),lightStone,0,10.6,0));
  const top=mesh(new THREE.OctahedronGeometry(1.1),glow,0,12.4,0);top.scale.y=1.5;tower.add(top);scene.add(tower);

  const bossGround=new THREE.Group(),bx=28,bz=-33,by=terrainHeight(bx,bz);bossGround.position.set(bx,by,bz);
  for(let i=0;i<8;i++){
    const a=i/8*TAU;const p=mesh(new THREE.BoxGeometry(.65,2.3+i%3*.4,.8),dark,Math.sin(a)*7,1.15,Math.cos(a)*7);p.rotation.z=Math.sin(a)*.13;p.rotation.y=a;bossGround.add(p);
    const rune=mesh(new THREE.BoxGeometry(.12,1.1,.04),glow,0,0,.43);p.add(rune);
  }
  scene.add(bossGround);
  return {crystal,top,group};
}

function createBackdrop(scene,random) {
  const rock=material(0x72978f),high=material(0x91b8a9),grass=material(0x648e77);
  const positions=[[-92,-110,22],[-65,-143,31],[42,-155,45],[86,-119,27],[137,-61,37],[-140,-25,25],[145,78,20],[-115,95,18]];
  for(const [x,z,h] of positions){
    const g=new THREE.Group();g.position.set(x,-1.8,z);
    const m=mesh(new THREE.ConeGeometry(h*.63,h,5),rock,0,h*.4,0);m.rotation.y=random()*TAU;g.add(m);
    const hill=mesh(new THREE.IcosahedronGeometry(1,0),high,h*.12,h*.30,0);hill.scale.set(h*.56,h*.23,h*.49);g.add(hill);
    const cap=mesh(new THREE.IcosahedronGeometry(1,0),grass,h*.12,h*.48,0);cap.scale.set(h*.39,h*.13,h*.35);g.add(cap);
    g.traverse(o=>{if(o.isMesh)o.castShadow=false;});scene.add(g);
  }
  // Clouds are a single instanced draw call, with flattened luminous bottoms.
  const clouds=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,2),new THREE.MeshStandardMaterial({color:0xfffaf0,roughness:1,flatShading:false}),70);
  const dummy=new THREE.Object3D(),cloudData=[];let c=0;
  for(let i=0;i<14;i++){
    const a=i/14*TAU+.25,r=120+random()*80,cx=Math.sin(a)*r,cz=Math.cos(a)*r,cy=28+random()*23;
    for(let k=0;k<5;k++){
      const d={x:cx+(k-2)*3.5,y:cy+(k===2?2.5:0),z:cz+(k%2)*1.1,sx:5+random()*3,sy:2.1+random()*1.3,sz:3+random()*2};cloudData.push(d);
      dummy.position.set(d.x,d.y,d.z);dummy.scale.set(d.sx,d.sy,d.sz);dummy.updateMatrix();clouds.setMatrixAt(c++,dummy.matrix);
    }
  }clouds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);clouds.frustumCulled=false;scene.add(clouds);
  return {clouds,cloudData,dummy};
}

export function createWorld(scene) {
  const random=rng(28371);
  scene.background=new THREE.Color(0xa7dfe2);
  scene.fog=new THREE.FogExp2(0xa7dfe2,.0048);
  scene.add(createGround(),createPath());
  const {water,uniforms}=createWater();scene.add(water);
  const foam=createFoam();scene.add(foam);
  createVegetation(scene,random);
  const ruins=createRuins(scene),backdrop=createBackdrop(scene,random);

  const resources=[],occupied=[];
  const addResource=(type,x,z,seed)=>{
    const model=createResource(type,seed);model.position.set(x,terrainHeight(x,z),z);model.rotation.y=random()*TAU;
    const maxHp={wood:3,stone:4,berry:1,crystal:4}[type];
    model.name=`resource-${resources.length}-${type}`;scene.add(model);
    resources.push({id:`resource-${resources.length}`,type,mesh:model,x,z,hp:maxHp,maxHp,remaining:1,respawnAt:0});occupied.push({x,z});
  };
  [['wood',-7,9],['wood',8,7],['stone',-6,16],['stone',8,16],['berry',5,4],['berry',-5,3],['crystal',-12,-2],['stone',11,-2]].forEach(([t,x,z],i)=>addResource(t,x,z,i));
  const types=['wood','wood','stone','berry','wood','stone','crystal'];
  for(let i=0;resources.length<49&&i<500;i++){
    const x=(random()-.5)*105,z=(random()-.5)*105;
    if(!isInland(x,z,8)||Math.hypot(x,z-12)<8||Math.hypot(x+3,z+25)<9||Math.hypot(x-28,z+33)<9||occupied.some(p=>Math.hypot(p.x-x,p.z-z)<4.2))continue;
    if(Math.abs(x-Math.sin((z-12)*.09)*3.1)<3.2&&z<25&&z>-30)continue;
    addResource(types[resources.length%types.length],x,z,resources.length+91);
  }

  // The camp edge is a subtle in-world guide rather than a screen overlay.
  const baseVertices=[];
  for(let i=0;i<72;i++){
    const a=i/72*TAU,b=(i+.65)/72*TAU;
    for(const q of[a,b]){const x=Math.cos(q)*6.6,z=12+Math.sin(q)*6.6;baseVertices.push(x,terrainHeight(x,z)+.035,z);}
  }
  const baseGeo=new THREE.BufferGeometry();baseGeo.setAttribute('position',new THREE.Float32BufferAttribute(baseVertices,3));
  const baseRing=new THREE.LineSegments(baseGeo,new THREE.LineBasicMaterial({color:0xc6e7b8,transparent:true,opacity:.36}));scene.add(baseRing);

  let cloudTick=0;
  return {
    resources,
    basePosition:{x:0,z:12},
    bossPosition:{x:28,z:-33},
    bounds:{radius:70,minX:-70,maxX:70,minZ:-70,maxZ:70},
    update(time,dt=0.016){
      uniforms.uTime.value=time;
      foam.material.opacity=.48+Math.sin(time*.6)*.15;
      ruins.crystal.rotation.y=time*.3;ruins.crystal.position.y=6.2+Math.sin(time*1.2)*.18;
      ruins.top.rotation.y=-time*.2;ruins.top.position.y=12.4+Math.sin(time*.8)*.15;
      cloudTick+=dt;
      if(cloudTick>.3){
        cloudTick=0;
        backdrop.cloudData.forEach((d,i)=>{backdrop.dummy.position.set(d.x+Math.sin(time*.008+i*.1)*6,d.y,d.z);backdrop.dummy.scale.set(d.sx,d.sy,d.sz);backdrop.dummy.updateMatrix();backdrop.clouds.setMatrixAt(i,backdrop.dummy.matrix);});
        backdrop.clouds.instanceMatrix.needsUpdate=true;
      }
    },
  };
}
