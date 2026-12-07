import * as THREE from './vendor/three.module.js';
import { createResource } from './models.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const shoreRadius = a => 61 + Math.sin(a * 3 + .3) * 5 + Math.cos(a * 5 - .8) * 3 + Math.sin(a * 2) * 2;
const pathCenter = z => Math.sin((z - 12) * .09) * 3.1 - smooth(-5, -29, z) * 2;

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
  return THREE.MathUtils.lerp(h, -.85, smooth(edge - 9, edge + .5, r));
}

function rng(seed) { let s = seed >>> 0; return () => { s = (1664525 * s + 1013904223) >>> 0; return s / 4294967296; }; }
const hash = (x, z) => { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123; return n - Math.floor(n); };
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(hash(ix, iz), hash(ix + 1, iz), u), THREE.MathUtils.lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v);
}
function groundNormal(x, z) {
  const e = .14;
  return new THREE.Vector3(-(terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e), 1, -(terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e)).normalize();
}
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .94, flatShading: false, ...extra });
const NOISE_GLSL = `
float envHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float envNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(envHash(i),envHash(i+vec2(1.,0.)),f.x),mix(envHash(i+vec2(0.,1.)),envHash(i+1.),f.x),f.y);}
`;

// Continuous world-space detail replaces the previous triangle-by-triangle colors.
function surfaceDetail(mat, kind) {
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEnvWorld;\nvarying vec2 vEnvUv;');
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 envPosition=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        envPosition=instanceMatrix*envPosition;
      #endif
      vEnvWorld=(modelMatrix*envPosition).xyz;vEnvUv=uv;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEnvWorld;\nvarying vec2 vEnvUv;\n' + NOISE_GLSL);
    const detail = kind === 'ground' ? `
      float turf=envNoise(vEnvWorld.xz*3.4)*.66+envNoise(vEnvWorld.xz*14.8)*.34;
      diffuseColor.rgb*=.91+turf*.15;`
      : kind === 'path' ? `
      float grit=envNoise(vEnvWorld.xz*7.6),grain=envNoise(vEnvWorld.xz*33.);
      diffuseColor.rgb*=.87+grit*.17+grain*.055;
      float edgeNoise=envNoise(vEnvWorld.xz*3.1)*.065;
      diffuseColor.a*=smoothstep(0.,.19+edgeNoise,vEnvUv.x)*smoothstep(0.,.19+edgeNoise,1.-vEnvUv.x);`
      : kind === 'bark' ? `
      float bark=envNoise(vec2(vEnvUv.x*47.,vEnvUv.y*3.4));
      float fissure=pow(1.-abs(sin(vEnvUv.x*108.+envNoise(vEnvUv*vec2(18.,4.))*3.)),9.);
      diffuseColor.rgb*=(.83+bark*.23)*(1.-fissure*.18);`
      : `
      float stoneGrain=envNoise(vEnvWorld.xz*8.2+vEnvWorld.y*.37);
      float weather=envNoise(vEnvWorld.xz*1.5+vEnvWorld.y*.22);
      diffuseColor.rgb*=.90+stoneGrain*.105+weather*.075;`;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + detail);
  };
  mat.customProgramCacheKey = () => `windrise-surface-v2-${kind}`;
  return mat;
}

function windMaterial(mat, timeUniform, kind) {
  mat.onBeforeCompile = shader => {
    shader.uniforms.uEnvTime = timeUniform;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uEnvTime;\nvarying float vEnvTip;');
    const movement = kind === 'grass' ? `
      float bend=clamp(position.y/.66,0.,1.);vEnvTip=bend;
      float gust=sin(envAnchor.x*.31+envAnchor.z*.21+uEnvTime*1.45)+.38*sin(envAnchor.z*.61-uEnvTime*2.1);
      transformed.x+=gust*bend*bend*.105;transformed.z+=sin(envAnchor.x*.25+uEnvTime*1.25)*bend*bend*.07;`
      : kind === 'cloud' ? `
      vEnvTip=position.y*.5+.5;
      transformed.x+=sin(uEnvTime*.008+envAnchor.z*.003)*.72;`
      : `
      vEnvTip=position.y*.5+.5;
      float sway=sin(envAnchor.x*.12+envAnchor.z*.09+uEnvTime*.72);
      transformed.x+=sway*(position.y*.5+.7)*.035;
      transformed.z+=sin(envAnchor.z*.17+uEnvTime*.55)*.023;`;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 envAnchor=vec3(0.);
      #ifdef USE_INSTANCING
        envAnchor=instanceMatrix[3].xyz;
      #endif
      ${movement}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEnvTip;');
    const shading = kind === 'grass' ? 'diffuseColor.rgb*=mix(.63,1.14,clamp(vEnvTip,0.,1.));'
      : kind === 'cloud' ? 'diffuseColor.rgb*=mix(.84,1.04,clamp(vEnvTip,0.,1.));'
      : 'diffuseColor.rgb*=mix(.88,1.06,clamp(vEnvTip,0.,1.));';
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + shading);
  };
  mat.customProgramCacheKey = () => `windrise-wind-v2-${kind}`;
  return mat;
}

function createGround() {
  const positions = [], colors = [], normals = [], uvs = [], indices = [];
  const sectors = 192, rings = 80;
  const deepGrass = new THREE.Color(0x467544), lightGrass = new THREE.Color(0x72934b), dryGrass = new THREE.Color(0x8b9861);
  const sand = new THREE.Color(0xd7c9a7), wetSand = new THREE.Color(0x9fae9d), col = new THREE.Color();
  const add = (x, z) => {
    const r = Math.hypot(x, z), edge = shoreRadius(Math.atan2(z, x)), n = noise(x * .075 + 11, z * .075 + 23);
    positions.push(x, terrainHeight(x, z), z); normals.push(...groundNormal(x, z).toArray()); uvs.push(x / 8, z / 8);
    col.copy(deepGrass).lerp(lightGrass, .2 + n * .66);
    col.lerp(dryGrass, smooth(.62, .9, noise(x * .13 - 5, z * .13 + 7)) * .28);
    col.lerp(sand, smooth(edge - 8.1, edge - 4.8, r));
    col.lerp(wetSand, smooth(edge - 3.9, edge - .7, r) * .76);
    colors.push(col.r, col.g, col.b);
  };
  add(0, 0);
  for (let r = 1; r <= rings; r++) for (let s = 0; s <= sectors; s++) {
    const a = s / sectors * TAU, radius = shoreRadius(a) * r / rings; add(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  const index = (r, s) => 1 + (r - 1) * (sectors + 1) + s;
  for (let s = 0; s < sectors; s++) indices.push(0, index(1, s + 1), index(1, s));
  for (let r = 1; r < rings; r++) for (let s = 0; s < sectors; s++) {
    const a = index(r, s), b = index(r + 1, s), c = index(r + 1, s + 1), d = index(r, s + 1); indices.push(a, c, b, a, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setIndex(indices);
  const ground = new THREE.Mesh(geo, surfaceDetail(material(0xffffff, { vertexColors: true, roughness: 1 }), 'ground'));
  ground.receiveShadow = true; ground.name = 'Continuous meadow and sand'; return ground;
}

function createPath() {
  const positions = [], normals = [], uvs = [], colors = [], indices = [];
  const steps = 160, lanes = 8, soil = new THREE.Color(0xb6ad86), edgeSoil = new THREE.Color(0x979878), col = new THREE.Color();
  for (let i = 0; i <= steps; i++) {
    const z = 23 - i / steps * 53, w = 1.65 + Math.sin(i * .12) * .17;
    for (let j = 0; j <= lanes; j++) {
      const u = j / lanes, x = pathCenter(z) + (u * 2 - 1) * w;
      positions.push(x, terrainHeight(x, z) + .035, z); normals.push(...groundNormal(x, z).toArray()); uvs.push(u, i / steps);
      col.copy(soil).lerp(edgeSoil, Math.abs(u * 2 - 1) ** 3 * .65); colors.push(col.r, col.g, col.b);
    }
  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < lanes; j++) {
    const a = i * (lanes + 1) + j, b = a + lanes + 1; indices.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.setIndex(indices);
  const road = new THREE.Mesh(geo, surfaceDetail(material(0xffffff, { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 'path'));
  road.receiveShadow = true; road.renderOrder = 1; road.name = 'Worn earthen trail'; return road;
}

function createWater(timeUniform) {
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: timeUniform, uFog: { value: new THREE.Color(0xb4d9e5) }, uDay: { value: 1 },
    uShallow: { value: new THREE.Color(0x41bdbe) }, uDeep: { value: new THREE.Color(0x217ca2) },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, fog: true,
    vertexShader: `varying vec3 vWorld;uniform float uTime;
      #include <fog_pars_vertex>
      void main(){vec3 p=position;p.z+=sin(p.x*.11+uTime*.62)*.055+cos(p.y*.14+uTime*.47)*.043;
      vec4 wp=modelMatrix*vec4(p,1.);vWorld=wp.xyz;vec4 mvPosition=viewMatrix*wp;gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 vWorld;uniform float uTime;uniform float uDay;uniform vec3 uFog;uniform vec3 uShallow;uniform vec3 uDeep;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      void main(){
        vec2 p=vWorld.xz;float angle=atan(p.y,p.x);float edge=61.+sin(angle*3.+.3)*5.+cos(angle*5.-.8)*3.+sin(angle*2.)*2.;
        float coast=length(p)-edge;float shallow=1.-smoothstep(-2.,26.,coast);
        float n1=sin(p.x*.72+p.y*.32+uTime*.85),n2=cos(p.x*.29-p.y*.91-uTime*.57);
        vec3 n=normalize(vec3(n1*.085,1.,n2*.075));vec3 viewDir=normalize(cameraPosition-vWorld);
        float fresnel=pow(1.-max(dot(n,viewDir),0.),3.);
        vec3 col=mix(uDeep,uShallow,shallow*.9)*(.43+uDay*.62);
        float warped=sin(p.x*1.64+sin(p.y*.76+uTime*.27)*1.5)*sin(p.y*1.37+sin(p.x*.63-uTime*.22)*1.3);
        float caustic=pow(1.-abs(warped),21.);float distanceToEye=distance(vWorld,cameraPosition);
        col+=uShallow*caustic*.10*shallow*exp(-distanceToEye*.009);
        col=mix(col,uFog*.72,fresnel*.43);
        vec3 halfDir=normalize(viewDir+normalize(vec3(-.44,.79,.50)));
        float spec=pow(max(dot(n,halfDir),0.),145.)*.48*uDay;
        col+=vec3(1.,.94,.79)*spec;
        float line=pow(max(0.,sin(p.x*1.17+p.y*.74+uTime*.48)),23.);
        col+=vec3(.018,.031,.030)*line*(.5+shallow*.5)*exp(-distanceToEye*.008);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(800, 800, 112, 112), mat); water.rotation.x = -Math.PI / 2; water.position.y = -.41; water.name = 'Coastal water';
  return { water, uniforms };
}

function createFoam(timeUniform) {
  const positions = [], uvs = [], indices = [], sectors = 320, bands = 5;
  for (let s = 0; s <= sectors; s++) {
    const a = s / sectors * TAU; let lo = shoreRadius(a) - 9, hi = shoreRadius(a);
    for (let n = 0; n < 12; n++) { const r = (lo + hi) / 2; if (terrainHeight(Math.cos(a) * r, Math.sin(a) * r) > -.41) lo = r; else hi = r; }
    const coast = (lo + hi) / 2;
    for (let j = 0; j <= bands; j++) { const v = j / bands, r = coast + v * 1.85; positions.push(Math.cos(a) * r, -.305, Math.sin(a) * r); uvs.push(s / sectors, v); }
  }
  for (let s = 0; s < sectors; s++) for (let j = 0; j < bands; j++) { const a = s * (bands + 1) + j, b = a + bands + 1; indices.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geo.setIndex(indices);
  const mat = new THREE.ShaderMaterial({ uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: timeUniform }, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vFoamUV;varying vec2 vFoamWorld;uniform float uTime;
      #include <fog_pars_vertex>
      void main(){vFoamUV=uv;vFoamWorld=position.xz;vec3 p=position;p.y+=sin(uv.x*151.+uTime*.8)*.018;vec4 mvPosition=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec2 vFoamUV;varying vec2 vFoamWorld;uniform float uTime;
      #include <fog_pars_fragment>
      ${NOISE_GLSL}
      void main(){float n=envNoise(vFoamWorld*1.8+uTime*.07);float breakup=smoothstep(.22,.65,n);
      float band=pow(max(0.,sin(vFoamUV.y*12.-uTime*.83+n*2.)),5.);
      float edge=pow(1.-vFoamUV.y,1.6);float alpha=edge*(.16+band*.30)*breakup;
      gl_FragColor=vec4(.78,.94,.88,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      }`,
  });
  const foam = new THREE.Mesh(geo, mat); foam.name = 'Lapping surf'; return foam;
}

function grassGeometry() {
  const p = [], n = [], random = rng(9173);
  for (let b = 0; b < 6; b++) {
    const angle = b / 6 * TAU + random() * .8, h = .31 + random() * .34, width = .044 + random() * .027;
    const ox = Math.cos(angle) * (.10 + random() * .22), oz = Math.sin(angle) * (.10 + random() * .22), bend = .13 + random() * .13;
    const point = (t, side) => { const w = width * (1 - t) * side; return [ox + Math.cos(angle) * bend * t * t + Math.sin(angle) * w, h * t, oz + Math.sin(angle) * bend * t * t - Math.cos(angle) * w]; };
    for (let s = 0; s < 3; s++) {
      const t0 = s / 3, t1 = (s + 1) / 3, a = point(t0, -1), c = point(t1, 1), b0 = point(t0, 1), d = point(t1, -1);
      p.push(...a, ...b0, ...c, ...a, ...c, ...d);
      for (let i = 0; i < 6; i++) n.push(Math.sin(angle) * .25, .94, Math.cos(angle) * .25);
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return geo;
}

function mergedGeometry(parts) {
  const positions = [], normals = [], colors = [], uvs = [], matrix = new THREE.Matrix4(), object = new THREE.Object3D(), color = new THREE.Color();
  for (const part of parts) {
    const geo = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    object.position.fromArray(part.position || [0, 0, 0]); object.rotation.set(...(part.rotation || [0, 0, 0])); object.scale.fromArray(part.scale || [1, 1, 1]); object.updateMatrix(); matrix.copy(object.matrix);
    geo.applyMatrix4(matrix); const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv; color.set(part.color ?? 0xffffff);
    for (let i = 0; i < p.count; i++) { positions.push(p.getX(i), p.getY(i), p.getZ(i)); normals.push(n?.getX(i) ?? 0, n?.getY(i) ?? 1, n?.getZ(i) ?? 0); colors.push(color.r, color.g, color.b); uvs.push(uv?.getX(i) ?? 0, uv?.getY(i) ?? 0); }
    geo.dispose();
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); return geo;
}

function roundedBox(w, h, d, bevel = .08) {
  const geo = new THREE.BoxGeometry(w, h, d, 3, 3, 3), p = geo.attributes.position, n = geo.attributes.normal;
  const point = new THREE.Vector3(), inner = new THREE.Vector3(), normal = new THREE.Vector3(), b = Math.min(bevel, w * .24, h * .24, d * .24);
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p, i); inner.set(clamp(point.x, -w / 2 + b, w / 2 - b), clamp(point.y, -h / 2 + b, h / 2 - b), clamp(point.z, -d / 2 + b, d / 2 - b));
    normal.copy(point).sub(inner).normalize(); point.copy(inner).addScaledVector(normal, b); p.setXYZ(i, point.x, point.y, point.z); n.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geo;
}

function createVegetation(scene, random, timeUniform, resources) {
  const dummy = new THREE.Object3D(), color = new THREE.Color(), darkGrass = new THREE.Color(0x4a8042), lightGrass = new THREE.Color(0x739846);
  const grass = new THREE.InstancedMesh(grassGeometry(), windMaterial(material(0xffffff, { side: THREE.DoubleSide }), timeUniform, 'grass'), 4200);
  let g = 0;
  for (let i = 0; i < 12500 && g < 4200; i++) {
    const local = i % 3 === 0, x = (random() - .5) * (local ? 64 : 130), z = (random() - .5) * (local ? 70 : 130) + (local ? 3 : 0);
    if (!isInland(x, z, 7) || Math.hypot(x, z - 12) < 4.8 || (Math.abs(x - pathCenter(z)) < 1.65 && z < 25 && z > -31) || Math.hypot(x - 28, z + 33) < 4.5) continue;
    if (resources.some(r => Math.hypot(r.x - x, r.z - z) < (r.type === 'wood' ? .7 : .95))) continue;
    const scale = .62 + random() * .70; dummy.position.set(x, terrainHeight(x, z) + .012, z); dummy.rotation.set(0, random() * TAU, 0); dummy.scale.set(scale, scale * (.66 + random() * .44), scale); dummy.updateMatrix();
    grass.setMatrixAt(g, dummy.matrix); color.copy(darkGrass).lerp(lightGrass, .2 + noise(x * .13, z * .13) * .68); grass.setColorAt(g++, color);
  }
  grass.count = g; grass.receiveShadow = true; grass.name = 'Wind-swept meadow tufts'; scene.add(grass);

  const petals = [], petalGeo = new THREE.SphereGeometry(.074, 5, 3);
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; petals.push({ geo: petalGeo, position: [Math.cos(a) * .066, 0, Math.sin(a) * .066], scale: [1, .28, 1] }); }
  petals.push({ geo: new THREE.SphereGeometry(.042, 5, 3), position: [0, .016, 0], scale: [1, .5, 1], color: 0xf3c762 });
  const flowers = new THREE.InstancedMesh(mergedGeometry(petals), material(0xffffff, { vertexColors: true }), 250);
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(.012, .019, .29, 4), material(0x4c7946), 250);
  const flowerColors = [0xffefd3, 0xe9edf6, 0xb4b9e0, 0xe9adc1]; let f = 0;
  for (let i = 0; i < 1500 && f < 250; i++) {
    const x = (random() - .5) * 106, z = (random() - .5) * 100 + 3;
    if (!isInland(x, z, 10) || Math.hypot(x, z - 12) < 5 || (Math.abs(x - pathCenter(z)) < 2 && z > -30 && z < 25)) continue;
    dummy.position.set(x, terrainHeight(x, z) + .16, z); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); stems.setMatrixAt(f, dummy.matrix);
    dummy.position.y += .15; dummy.rotation.set(.08, random() * TAU, .06); dummy.scale.setScalar(.75 + random() * .65); dummy.updateMatrix(); flowers.setMatrixAt(f, dummy.matrix); flowers.setColorAt(f, color.set(flowerColors[f % 4])); f++;
  }
  flowers.count = f; stems.count = f; scene.add(stems, flowers);

  const trunkMaterial = surfaceDetail(material(0x786049), 'bark');
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.19, .35, 1, 9, 3), trunkMaterial, 62);
  const branches = new THREE.InstancedMesh(new THREE.CylinderGeometry(.07, .13, 1, 7), trunkMaterial, 124);
  const crownGeo = new THREE.IcosahedronGeometry(1, 1), crownMat = windMaterial(material(0xffffff), timeUniform, 'leaves');
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 280);
  const pineProfile = [new THREE.Vector2(.24, 0), new THREE.Vector2(1.55, .45), new THREE.Vector2(.74, 1.1), new THREE.Vector2(1.2, 1.22), new THREE.Vector2(.43, 1.95), new THREE.Vector2(.87, 2.08), new THREE.Vector2(.08, 3.55), new THREE.Vector2(0, 3.7)];
  const pines = new THREE.InstancedMesh(new THREE.LatheGeometry(pineProfile, 11), crownMat, 18);
  let t = 0, c = 0, pine = 0, branch = 0;
  for (let i = 0; i < 1200 && t < 62; i++) {
    const a = random() * TAU, r = 29 + random() * 27, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!isInland(x, z, 7) || Math.hypot(x - 28, z + 33) < 10 || Math.abs(x) < 10 || resources.some(node => Math.hypot(node.x - x, node.z - z) < 3.1)) continue;
    const s = .75 + random() * .80, y = terrainHeight(x, z), conifer = t % 4 === 0 && pine < 18, height = (conifer ? 3.2 : 4.1) * s, rotation = random() * TAU;
    dummy.position.set(x, y + height / 2, z); dummy.rotation.set(.025 * Math.sin(a), rotation, .028 * Math.cos(a)); dummy.scale.set(s, height, s); dummy.updateMatrix(); trunks.setMatrixAt(t, dummy.matrix);
    if (conifer) {
      dummy.position.set(x, y + height * .47, z); dummy.rotation.set(0, rotation, 0); dummy.scale.set(s, s * 1.14, s); dummy.updateMatrix(); pines.setMatrixAt(pine, dummy.matrix); pines.setColorAt(pine++, color.set(0x3b7353).lerp(new THREE.Color(0x5b8860), random() * .6));
    } else {
      for (let k = 0; k < 5; k++) {
        const a0 = rotation + k / 5 * TAU, spread = k === 4 ? .25 : .88 * s;
        dummy.position.set(x + Math.sin(a0) * spread, y + height + (k === 4 ? 1.1 : .3 + k % 2 * .35) * s, z + Math.cos(a0) * spread);
        dummy.rotation.set(.12 * Math.sin(a0), a0, .07 * Math.cos(a0)); dummy.scale.set((1.35 + k % 2 * .2) * s, (1.14 + (k === 4 ? .3 : 0)) * s, (1.35 + k % 3 * .08) * s); dummy.updateMatrix(); crowns.setMatrixAt(c, dummy.matrix);
        crowns.setColorAt(c++, color.set(0x42774c).lerp(new THREE.Color(0x699356), .2 + random() * .65));
      }
      for (let k = 0; k < 2; k++) {
        const ba = rotation + k * Math.PI; dummy.position.set(x + Math.sin(ba) * s * .4, y + height * .76, z + Math.cos(ba) * s * .4);
        dummy.rotation.set(Math.cos(ba) * .68, 0, -Math.sin(ba) * .68); dummy.scale.set(s, 1.6 * s, s); dummy.updateMatrix(); branches.setMatrixAt(branch++, dummy.matrix);
      }
    }
    t++;
  }
  trunks.count = t; branches.count = branch; crowns.count = c; pines.count = pine;
  for (const part of [trunks, branches, crowns, pines]) { part.castShadow = true; part.receiveShadow = true; scene.add(part); }
  trunks.name = 'Barked forest trunks'; crowns.name = 'Layered broadleaf canopy'; pines.name = 'Young conifers';

  const pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), surfaceDetail(material(0xffffff), 'stone'), 150); let p = 0;
  for (let i = 0; i < 600 && p < 150; i++) {
    const a = random() * TAU, r = 46 + random() * 18, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!isInland(x, z, .7)) continue;
    const s = .10 + random() ** 2 * .65; dummy.position.set(x, terrainHeight(x, z) + s * .24, z); dummy.scale.set(s * 1.4, s * .68, s); dummy.rotation.set(random() * .4, random() * TAU, random() * .3); dummy.updateMatrix(); pebbles.setMatrixAt(p, dummy.matrix);
    pebbles.setColorAt(p++, color.set(0x87968b).lerp(new THREE.Color(0xb9b9a5), random() * .75));
  }
  pebbles.count = p; pebbles.receiveShadow = true; scene.add(pebbles);
}

function createRuins(scene) {
  const stoneParts = [], mossParts = [], glowParts = [];
  const stone = surfaceDetail(material(0xffffff, { vertexColors: true, roughness: .91 }), 'stone'), moss = material(0xffffff, { vertexColors: true });
  const glow = material(0x68d6e4, { emissive: 0x169ebf, emissiveIntensity: 1.15, roughness: .35 });
  const group = new THREE.Group(); group.position.set(-3, terrainHeight(-3, -25), -25);
  const add = (parts, geo, color, position, rotation, scale) => parts.push({ geo, color, position, rotation, scale });
  const blockGeo = roundedBox(1.78, 1.12, 1.7, .11), trimGeo = roundedBox(2.08, .30, 2.0, .055);
  for (const side of [-1, 1]) {
    add(stoneParts, roundedBox(2.45, .43, 2.25, .12), 0xaeb7a5, [side * 5, .21, 0]);
    for (let j = 0; j < 5; j++) add(stoneParts, blockGeo, [0x9ca99c, 0x8b9b90, 0xa5afa0][j % 3], [side * 5 + Math.sin(j * 2.2) * .04, 1.02 + j * 1.12, 0], [0, side * (j % 2 ? .012 : -.014), 0]);
    for (const y of [.62, 3.83, 6.33]) add(stoneParts, trimGeo, 0xb8bfae, [side * 5, y, 0]);
    add(stoneParts, roundedBox(2.25, .45, 2.12, .08), 0xc0c6b3, [side * 5, 6.65, 0]);
    add(glowParts, new THREE.BoxGeometry(.065, 3.25, .025), 0xffffff, [side * 5, 3.45, .863]);
    for (let k = 0; k < 6; k++) {
      add(mossParts, new THREE.IcosahedronGeometry(1, 1), k % 2 ? 0x52794d : 0x62834c, [side * 5 + Math.sin(k * 1.7) * .7, 6.90, Math.cos(k * 2.4) * .63], [0, k, 0], [.45, .065, .32]);
      add(mossParts, new THREE.IcosahedronGeometry(1, 0), 0x4e714b, [side * 5 + side * .83, 5.9 - k * .24, .62], [0, k, .7], [.14, .27, .08]);
    }
  }
  for (let i = 0; i < 13; i++) {
    const a0 = i / 13 * Math.PI + .012, a1 = (i + 1) / 13 * Math.PI - .012, shape = new THREE.Shape();
    shape.moveTo(Math.cos(a0) * 4.55, 6.18 + Math.sin(a0) * 2.45); shape.lineTo(Math.cos(a1) * 4.55, 6.18 + Math.sin(a1) * 2.45);
    shape.lineTo(Math.cos(a1) * 5.55, 6.18 + Math.sin(a1) * 3.40); shape.lineTo(Math.cos(a0) * 5.55, 6.18 + Math.sin(a0) * 3.40); shape.closePath();
    add(stoneParts, new THREE.ExtrudeGeometry(shape, { depth: 1.6, bevelEnabled: true, bevelThickness: .06, bevelSize: .06, bevelSegments: 1, steps: 1 }), i % 3 === 0 ? 0xb2bcaa : 0x96a598, [0, 0, -.8]);
  }
  add(stoneParts, new THREE.CylinderGeometry(3.55, 3.8, .23, 32), 0x84998e, [0, .045, 0]);
  add(glowParts, new THREE.TorusGeometry(2.8, .025, 5, 56), 0xffffff, [0, .178, 0], [-Math.PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) add(stoneParts, roundedBox(1.55, .25, .9, .07), i % 2 ? 0x9fae9f : 0xb4baa7, [(i % 2 ? 1 : -1) * (.5 + i * .49), .08, 4.4 + i * .65], [0, i * .71, .025]);
  group.add(mesh(mergedGeometry(stoneParts), stone), mesh(mergedGeometry(mossParts), moss), mesh(mergedGeometry(glowParts), glow));
  const crystal = new THREE.Group(); crystal.position.set(0, 6.05, 0);
  const core = mesh(new THREE.OctahedronGeometry(.58), glow); core.scale.y = 1.9; crystal.add(core);
  const collar = mesh(new THREE.TorusGeometry(.82, .025, 5, 28), glow); collar.rotation.x = Math.PI / 2.7; crystal.add(collar); group.add(crystal); scene.add(group);

  const tower = new THREE.Group(), towerParts = [], towerMoss = []; tower.position.set(-31, terrainHeight(-31, -29), -29);
  add(towerParts, new THREE.CylinderGeometry(2.35, 3.4, 3.6, 9), 0x758c83, [0, 1.6, 0]);
  for (let j = 0; j < 7; j++) add(towerParts, new THREE.CylinderGeometry(1.70 - j * .025, 1.91 - j * .025, 1.04, 9), j % 2 ? 0x9fae9e : 0x8b9d93, [0, 3.8 + j, 0], [0, j % 2 * .08, 0]);
  add(towerParts, new THREE.CylinderGeometry(2.35, 2.15, .49, 10), 0xb7c1ae, [0, 10.65, 0]);
  for (let k = 0; k < 9; k++) { const a = k / 9 * TAU; add(towerMoss, new THREE.IcosahedronGeometry(1, 1), 0x56784d, [Math.cos(a) * 2, 3.58, Math.sin(a) * 2], [0, a, 0], [.55, .12, .42]); }
  tower.add(mesh(mergedGeometry(towerParts), stone), mesh(mergedGeometry(towerMoss), moss));
  const top = mesh(new THREE.OctahedronGeometry(.9), glow, 0, 12.3, 0); top.scale.y = 1.65; tower.add(top);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.055, .65, 11, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x84d8ee, transparent: true, opacity: .065, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 18.3; tower.add(beam); scene.add(tower);

  const boss = new THREE.Group(), bossStone = [], bossGlow = []; boss.position.set(28, terrainHeight(28, -33), -33);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, h = 2.35 + i % 3 * .34, x = Math.sin(a) * 7, z = Math.cos(a) * 7;
    add(bossStone, roundedBox(.85, h, .92, .095), i % 2 ? 0x7f9689 : 0x98a796, [x, h / 2, z], [0, a, Math.sin(a) * .075]);
    add(bossGlow, new THREE.BoxGeometry(.055, 1.05, .025), 0xffffff, [x + Math.sin(a) * .48, h * .55, z + Math.cos(a) * .48], [0, a, 0]);
  }
  boss.add(mesh(mergedGeometry(bossStone), stone), mesh(mergedGeometry(bossGlow), glow)); scene.add(boss);
  return { crystal, top, group, beam };
}

function mountainGeometry(seed) {
  const positions = [], colors = [], indices = [], sectors = 26, rings = 15, random = rng(seed), phases = [random() * TAU, random() * TAU];
  const rock = new THREE.Color(0x6d8585), meadow = new THREE.Color(0x759887), topColor = new THREE.Color(0xa1b5a5), col = new THREE.Color();
  for (let j = 0; j <= rings; j++) {
    const v = j / rings, radius = Math.pow(1 - v, .78) * .72;
    for (let i = 0; i <= sectors; i++) {
      const a = i / sectors * TAU, ridge = 1 + Math.sin(a * 5 + phases[0]) * .13 + Math.sin(a * 9 + v * 7 + phases[1]) * .055;
      positions.push(Math.cos(a) * radius * ridge + v * .12, v * (1 + Math.sin(a * 3 + phases[1]) * .018), Math.sin(a) * radius * ridge);
      col.copy(rock).lerp(meadow, smooth(.2, .75, v) * .64 + Math.sin(a * 2 + 1) * .10); col.lerp(topColor, smooth(.78, 1, v) * .45); colors.push(col.r, col.g, col.b);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < sectors; i++) { const a = j * (sectors + 1) + i, b = a + sectors + 1; indices.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.setIndex(indices); geo.computeVertexNormals(); return geo;
}

function createBackdrop(scene, random, timeUniform) {
  const mountains = material(0xffffff, { vertexColors: true, roughness: 1 });
  const positions = [[-92, -110, 22], [-65, -143, 31], [42, -155, 45], [86, -119, 27], [137, -61, 37], [-140, -25, 25], [145, 78, 20], [-115, 95, 18]];
  positions.forEach(([x, z, h], i) => {
    const m = new THREE.Mesh(mountainGeometry(619 + i * 63), mountains); m.position.set(x, -2.1, z); m.scale.set(h * 1.1, h, h * .95); m.rotation.y = random() * TAU; m.name = 'Distant mountain island'; scene.add(m);
  });
  const cloudMat = windMaterial(material(0xf6f7ef, { roughness: 1 }), timeUniform, 'cloud');
  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), cloudMat, 84), dummy = new THREE.Object3D(); let c = 0;
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * TAU + .25, r = 126 + random() * 82, cx = Math.sin(a) * r, cz = Math.cos(a) * r, cy = 29 + random() * 25;
    for (let k = 0; k < 6; k++) {
      const wisp = k === 0 || k === 5;
      dummy.position.set(cx + (k - 2.5) * 3.6, cy + (k === 2 ? 1.6 : k === 3 ? 1 : 0) - (wisp ? .65 : 0), cz + k % 2 * .9);
      dummy.rotation.set(.03, a, 0); dummy.scale.set(wisp ? 7.0 : 4.7 + random() * 2.6, wisp ? .54 : 1.7 + random() * 1.0, wisp ? 2.1 : 3.3 + random() * 1.8); dummy.updateMatrix(); clouds.setMatrixAt(c++, dummy.matrix);
    }
  }
  clouds.name = 'High drifting clouds'; clouds.frustumCulled = false; scene.add(clouds); return { clouds };
}

function createContactShadows(scene, resources) {
  const mat = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog), fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vShadowUv;
      #include <fog_pars_vertex>
      void main(){vShadowUv=uv;vec4 mvPosition=vec4(position,1.);
      #ifdef USE_INSTANCING
        mvPosition=instanceMatrix*mvPosition;
      #endif
      mvPosition=modelViewMatrix*mvPosition;gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec2 vShadowUv;
      #include <fog_pars_fragment>
      void main(){float r=length((vShadowUv-.5)*2.);float a=pow(max(0.,1.-r),2.)*.24;gl_FragColor=vec4(.025,.045,.030,a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
      }`,
  });
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, resources.length), dummy = new THREE.Object3D(), visible = [];
  const update = force => {
    let dirty = false;
    resources.forEach((r, i) => {
      const showing = r.remaining > 0 && r.mesh.visible; if (!force && visible[i] === showing) return; visible[i] = showing;
      const size = r.type === 'wood' ? 4.3 : r.type === 'stone' ? 2.55 : r.type === 'crystal' ? 1.9 : 1.9;
      dummy.position.set(r.x + .18, terrainHeight(r.x + .18, r.z - .16) + .046, r.z - .16); dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.set(showing ? size : 0, showing ? size * .84 : 0, 1); dummy.updateMatrix(); shadows.setMatrixAt(i, dummy.matrix); dirty = true;
    });
    if (dirty) shadows.instanceMatrix.needsUpdate = true;
  };
  update(true); shadows.name = 'Resource contact shade'; shadows.renderOrder = 2; scene.add(shadows); return update;
}

export function createWorld(scene) {
  // Preserve resource IDs and positions independently from decorative generation.
  // This is the original scenery RNG state immediately before resource zero.
  const random = rng(1163788076), sceneryRandom = rng(28371), timeUniform = { value: 0 };
  scene.background = new THREE.Color(0x9dcde6); scene.fog = new THREE.FogExp2(0xb4d9e5, .0043);
  scene.add(createGround(), createPath());
  const { water, uniforms } = createWater(timeUniform); scene.add(water, createFoam(timeUniform));
  const resources = [], occupied = [];
  const addResource = (type, x, z, seed) => {
    const model = createResource(type, seed); model.position.set(x, terrainHeight(x, z), z); model.rotation.y = random() * TAU;
    const maxHp = { wood: 3, stone: 4, berry: 1, crystal: 4 }[type]; model.name = `resource-${resources.length}-${type}`; scene.add(model);
    resources.push({ id: `resource-${resources.length}`, type, mesh: model, x, z, hp: maxHp, maxHp, remaining: 1, respawnAt: 0 }); occupied.push({ x, z });
  };
  [['wood', -7, 9], ['wood', 8, 7], ['stone', -6, 16], ['stone', 8, 16], ['berry', 5, 4], ['berry', -5, 3], ['crystal', -12, -2], ['stone', 11, -2]].forEach(([t, x, z], i) => addResource(t, x, z, i));
  const types = ['wood', 'wood', 'stone', 'berry', 'wood', 'stone', 'crystal'];
  for (let i = 0; resources.length < 49 && i < 500; i++) {
    const x = (random() - .5) * 105, z = (random() - .5) * 105;
    if (!isInland(x, z, 8) || Math.hypot(x, z - 12) < 8 || Math.hypot(x + 3, z + 25) < 9 || Math.hypot(x - 28, z + 33) < 9 || occupied.some(p => Math.hypot(p.x - x, p.z - z) < 4.2)) continue;
    if (Math.abs(x - Math.sin((z - 12) * .09) * 3.1) < 3.2 && z < 25 && z > -30) continue;
    addResource(types[resources.length % types.length], x, z, resources.length + 91);
  }
  createVegetation(scene, sceneryRandom, timeUniform, resources); const ruins = createRuins(scene); createBackdrop(scene, sceneryRandom, timeUniform);
  const updateShadows = createContactShadows(scene, resources), sunlight = scene.children.find(o => o.isDirectionalLight);
  const baseVertices = [];
  for (let i = 0; i < 72; i++) for (const a of [i / 72 * TAU, (i + .65) / 72 * TAU]) { const x = Math.cos(a) * 6.6, z = 12 + Math.sin(a) * 6.6; baseVertices.push(x, terrainHeight(x, z) + .035, z); }
  const baseGeo = new THREE.BufferGeometry(); baseGeo.setAttribute('position', new THREE.Float32BufferAttribute(baseVertices, 3));
  scene.add(new THREE.LineSegments(baseGeo, new THREE.LineBasicMaterial({ color: 0xc6e7b8, transparent: true, opacity: .24 })));
  let shadowTick = 0;
  return {
    resources, basePosition: { x: 0, z: 12 }, bossPosition: { x: 28, z: -33 }, bounds: { radius: 70, minX: -70, maxX: 70, minZ: -70, maxZ: 70 },
    update(time, dt = .016) {
      timeUniform.value = time;
      uniforms.uFog.value.copy(scene.fog?.color || scene.background);
      uniforms.uDay.value = sunlight ? clamp(sunlight.intensity / 3.2, .23, 1.1) : 1;
      ruins.crystal.rotation.y = time * .25; ruins.crystal.position.y = 6.05 + Math.sin(time * 1.05) * .12;
      ruins.top.rotation.y = -time * .17; ruins.top.position.y = 12.3 + Math.sin(time * .8) * .13;
      ruins.beam.material.opacity = .055 + Math.sin(time * .7) * .012;
      shadowTick += dt; if (shadowTick > .2) { shadowTick = 0; updateShadows(false); }
    },
  };
}
