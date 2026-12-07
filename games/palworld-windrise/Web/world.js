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

// Four-phase stylized Palworld atmospheric keyframes across worldTime [0, 1)
const SKY_KEYS = [
  { t: 0.00, zenith: 0x0b1630, horizon: 0x1c3456, fog: 0x1e3552, sun: 0x8bb6ff, ambSky: 0x5c7cb5, ambGround: 0x202d3b, rim: 0x76b8ff, cloud: 0x546887, sunInt: 0.52, ambInt: 0.85, rimInt: 0.55, night: 1.0 },
  { t: 0.21, zenith: 0x182b54, horizon: 0x5d5776, fog: 0x4f5672, sun: 0xffb37d, ambSky: 0x8f88a8, ambGround: 0x353c44, rim: 0xcaa4d8, cloud: 0x9988a1, sunInt: 0.85, ambInt: 1.0, rimInt: 0.62, night: 0.65 },
  { t: 0.27, zenith: 0x3772b8, horizon: 0xf6b992, fog: 0xe6bfaa, sun: 0xffd29f, ambSky: 0xdccbd6, ambGround: 0x626b54, rim: 0xffcc98, cloud: 0xffe4cf, sunInt: 1.85, ambInt: 1.38, rimInt: 0.72, night: 0.08 },
  { t: 0.37, zenith: 0x2a86d8, horizon: 0xa4e2f5, fog: 0xb4dff0, sun: 0xfff4dd, ambSky: 0xd2ebff, ambGround: 0x587547, rim: 0xa6ecff, cloud: 0xf7f8f0, sunInt: 2.55, ambInt: 1.78, rimInt: 0.68, night: 0.0 },
  { t: 0.58, zenith: 0x2680d4, horizon: 0xa6e1f2, fog: 0xb2dce9, sun: 0xfff2d6, ambSky: 0xcfe8ff, ambGround: 0x567346, rim: 0xb2e8ff, cloud: 0xf8f6ec, sunInt: 2.60, ambInt: 1.80, rimInt: 0.66, night: 0.0 },
  { t: 0.72, zenith: 0x385796, horizon: 0xf2a16b, fog: 0xde9d78, sun: 0xffab5e, ambSky: 0xe8b594, ambGround: 0x575248, rim: 0xffbd78, cloud: 0xffd5b0, sunInt: 2.10, ambInt: 1.42, rimInt: 0.84, night: 0.06 },
  { t: 0.79, zenith: 0x2e3168, horizon: 0xe87c5a, fog: 0xa86c6c, sun: 0xff7e4a, ambSky: 0xc28588, ambGround: 0x413845, rim: 0xff9878, cloud: 0xd48e82, sunInt: 1.25, ambInt: 1.08, rimInt: 0.78, night: 0.45 },
  { t: 0.87, zenith: 0x101d3c, horizon: 0x263a5f, fog: 0x243857, sun: 0x8cb8ff, ambSky: 0x627fb5, ambGround: 0x222f3d, rim: 0x7abaff, cloud: 0x5e7291, sunInt: 0.58, ambInt: 0.88, rimInt: 0.58, night: 0.96 },
  { t: 1.00, zenith: 0x0b1630, horizon: 0x1c3456, fog: 0x1e3552, sun: 0x8bb6ff, ambSky: 0x5c7cb5, ambGround: 0x202d3b, rim: 0x76b8ff, cloud: 0x546887, sunInt: 0.52, ambInt: 0.85, rimInt: 0.55, night: 1.0 },
];

export function computeAtmosphereState(worldTime = 0.36) {
  const t = ((Number(worldTime) || 0) % 1 + 1) % 1;
  let a = SKY_KEYS[0], b = SKY_KEYS[SKY_KEYS.length - 1];
  for (let i = 0; i < SKY_KEYS.length - 1; i++) {
    if (t >= SKY_KEYS[i].t && t <= SKY_KEYS[i + 1].t) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
  }
  const span = Math.max(0.0001, b.t - a.t);
  const f = smooth(0, 1, (t - a.t) / span);
  const lerpHex = (c1, c2) => new THREE.Color(c1).lerp(new THREE.Color(c2), f);
  const angle = (t - 0.25) * TAU;
  const sunDir = new THREE.Vector3(-Math.cos(angle) * 0.78, Math.sin(angle) * 0.86, 0.38).normalize();
  const moonDir = sunDir.clone().negate();
  if (moonDir.y < 0.14) moonDir.y = 0.28;
  moonDir.normalize();
  const night = THREE.MathUtils.lerp(a.night, b.night, f);
  const phase = night > 0.65 ? 'night' : (t > 0.68 && t < 0.84) ? 'sunset' : (t > 0.19 && t < 0.31) ? 'dawn' : 'day';
  return {
    phase,
    night,
    daylight: clamp(1 - night * 0.82, 0.18, 1),
    zenith: lerpHex(a.zenith, b.zenith),
    horizon: lerpHex(a.horizon, b.horizon),
    fog: lerpHex(a.fog, b.fog),
    sunColor: lerpHex(a.sun, b.sun),
    ambSky: lerpHex(a.ambSky, b.ambSky),
    ambGround: lerpHex(a.ambGround, b.ambGround),
    rimColor: lerpHex(a.rim, b.rim),
    cloudColor: lerpHex(a.cloud, b.cloud),
    sunIntensity: THREE.MathUtils.lerp(a.sunInt, b.sunInt, f),
    ambientIntensity: THREE.MathUtils.lerp(a.ambInt, b.ambInt, f),
    rimIntensity: THREE.MathUtils.lerp(a.rimInt, b.rimInt, f),
    sunDir,
    moonDir,
  };
}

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
    const shading = kind === 'grass' ? 'diffuseColor.rgb*=mix(.84,1.20,clamp(vEnvTip,0.,1.));'
      : kind === 'cloud' ? 'diffuseColor.rgb*=mix(.88,1.06,clamp(vEnvTip,0.,1.));'
      : 'diffuseColor.rgb*=mix(.90,1.08,clamp(vEnvTip,0.,1.));';
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + shading);
  };
  mat.customProgramCacheKey = () => `windrise-wind-v2-${kind}`;
  return mat;
}

function createSkyDome(scene, timeUniform) {
  const uniforms = {
    uZenith: { value: new THREE.Color(0x2a86d8) },
    uHorizon: { value: new THREE.Color(0xa4e2f5) },
    uGround: { value: new THREE.Color(0x5288a4) },
    uSunDir: { value: new THREE.Vector3(-0.44, 0.79, 0.42).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4dd) },
    uMoonDir: { value: new THREE.Vector3(0.44, 0.55, -0.42).normalize() },
    uNight: { value: 0 },
    uTime: timeUniform,
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `varying vec3 vSkyDir;
      void main(){
        vSkyDir=normalize(position);
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
      }`,
    fragmentShader: `varying vec3 vSkyDir;
      uniform vec3 uZenith;uniform vec3 uHorizon;uniform vec3 uGround;
      uniform vec3 uSunDir;uniform vec3 uSunColor;uniform vec3 uMoonDir;
      uniform float uNight;uniform float uTime;
      float skyHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
      void main(){
        vec3 d=normalize(vSkyDir);
        float h=clamp(d.y,0.,1.);
        vec3 sky=mix(uHorizon,uZenith,pow(h,.54));
        if(d.y<0.) sky=mix(uHorizon,uGround,smoothstep(0.,-.35,d.y));
        // Warm horizon atmospheric Mie scattering around sun azimuth
        float sunDot=dot(d,normalize(uSunDir));
        float dayVis=smoothstep(-.18,.08,uSunDir.y);
        float horizonGlow=pow(max(0.,sunDot),4.)*(1.-smoothstep(0.,.55,abs(d.y)))*.48*dayVis;
        sky+=uSunColor*horizonGlow;
        // Sun corona & disc
        float corona=pow(max(0.,sunDot),42.)*.55*dayVis;
        float sunDisc=smoothstep(.9962,.9990,sunDot)*dayVis;
        sky+=uSunColor*(corona+sunDisc*1.35);
        // Moon glow & disc
        float moonDot=dot(d,normalize(uMoonDir));
        float moonVis=uNight*smoothstep(-.05,.18,uMoonDir.y);
        float moonHalo=pow(max(0.,moonDot),56.)*.34*moonVis;
        float moonDisc=smoothstep(.9974,.9993,moonDot)*moonVis;
        sky+=vec3(.78,.89,1.)*(moonHalo+moonDisc*1.15);
        // Crisp twinkling stars at twilight/night
        if(uNight>.08&&d.y>.04){
          vec2 uv=vec2(atan(d.z,d.x)*22.,asin(clamp(d.y,-1.,1.))*28.);
          vec2 cell=floor(uv);
          vec2 f=fract(uv)-.5;
          float rnd=skyHash(cell);
          if(rnd>.92){
            vec2 offset=(vec2(skyHash(cell+11.3),skyHash(cell+27.9))-.5)*.55;
            float starDist=length(f-offset);
            float twinkle=.65+.35*sin(uTime*(1.6+rnd*3.2)+rnd*62.8);
            float star=smoothstep(.16,.02,starDist)*twinkle*smoothstep(.04,.24,d.y)*uNight;
            sky+=mix(vec3(.80,.90,1.),vec3(1.,.95,.82),fract(rnd*17.))*star*.95;
          }
        }
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(285, 32, 20), mat);
  dome.name = 'Atmospheric sky dome';
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);
  return { dome, uniforms };
}

function createAtmosphere(scene, random, timeUniform) {
  // 220 GPU-wrapped ambient motes: sunlit drifting pollen by day -> glowing emerald-gold fireflies at night
  const count = 220;
  const basePos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    basePos[i * 3] = (random() - .5) * 64;
    basePos[i * 3 + 1] = .45 + random() * 6.5;
    basePos[i * 3 + 2] = (random() - .5) * 64;
    seed[i] = random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const moteUniforms = {
    uTime: timeUniform,
    uAnchor: { value: new THREE.Vector3(0, 0, 12) },
    uNight: { value: 0 },
    uViewportHeight: { value: 800 },
  };
  const moteMat = new THREE.ShaderMaterial({
    uniforms: moteUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `attribute float aSeed;uniform float uTime;uniform vec3 uAnchor;uniform float uNight;uniform float uViewportHeight;
      varying float vAlpha;varying vec3 vCol;
      void main(){
        float driftX=uTime*(.55+aSeed*.45)*(1.-uNight*.65);
        float driftZ=uTime*(.22+sin(aSeed*19.)*.18);
        vec3 p=position;
        p.x=mod(p.x+driftX-uAnchor.x+32.,64.)-32.+uAnchor.x;
        p.z=mod(p.z+driftZ-uAnchor.z+32.,64.)-32.+uAnchor.z;
        p.y+=sin(uTime*(.9+aSeed*1.4)+aSeed*25.)*(.32+uNight*.28)+uAnchor.y*.25;
        vec4 mvPosition=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mvPosition;
        float pulse=.45+.55*sin(uTime*(2.0+aSeed*3.1)+aSeed*41.);
        float distFade=1.-smoothstep(18.,32.,length(p.xz-uAnchor.xz));
        vAlpha=distFade*mix(.34+.22*pulse,.42+.55*pulse,uNight);
        vec3 dayCol=mix(vec3(1.,.96,.78),vec3(.88,1.,.90),aSeed);
        vec3 nightCol=mix(vec3(.55,1.,.76),vec3(1.,.92,.52),fract(aSeed*3.7));
        vCol=mix(dayCol,nightCol,uNight);
        float sz=mix(.14+aSeed*.12,.22+aSeed*.16,uNight);
        gl_PointSize=clamp(sz*uViewportHeight*.42*projectionMatrix[1][1]/max(1.,-mvPosition.z),1.5,24.);
      }`,
    fragmentShader: `varying float vAlpha;varying vec3 vCol;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;float r=length(p);
        float mask=pow(max(0.,1.-r),2.2);
        if(mask<.01)discard;
        gl_FragColor=vec4(vCol,mask*vAlpha);
        #include <colorspace_fragment>
      }`,
  });
  const motes = new THREE.Points(geo, moteMat);
  motes.name = 'Windrise atmospheric motes';
  motes.frustumCulled = false;
  motes.renderOrder = 3;
  scene.add(motes);

  // 4 graceful translucent wind stream ribbons gliding over the meadow
  const ribbonsGroup = new THREE.Group();
  ribbonsGroup.name = 'Meadow wind ribbons';
  const ribbonMat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeUniform, uColor: { value: new THREE.Color(0xeefbff) } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv;uniform float uTime;
      void main(){
        vUv=uv;vec3 p=position;
        p.y+=sin(uv.x*6.28318-uTime*2.1)*.26;
        p.z+=cos(uv.x*4.2-uTime*1.5)*.35;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec2 vUv;uniform float uTime;uniform vec3 uColor;
      void main(){
        float head=fract(vUv.x-uTime*.22);
        float streak=smoothstep(.0,.28,head)*(1.-smoothstep(.55,.95,head));
        float edge=sin(vUv.y*3.14159);
        float ends=sin(vUv.x*3.14159);
        float a=streak*edge*ends*.24;
        if(a<.004)discard;
        gl_FragColor=vec4(uColor,a);
      }`,
  });
  const ribbonGeo = new THREE.PlaneGeometry(14, .22, 12, 1);
  const ribbons = [];
  for (let i = 0; i < 4; i++) {
    const r = new THREE.Mesh(ribbonGeo, ribbonMat);
    const angle = i * 1.55 + 0.4;
    const dist = 10 + i * 8;
    r.position.set(Math.cos(angle) * dist, 3.6 + i * 1.1, Math.sin(angle) * dist - 4);
    r.rotation.y = 0.55 + i * 0.32;
    r.userData = { baseX: r.position.x, baseY: r.position.y, baseZ: r.position.z, phase: i * 1.7 };
    ribbonsGroup.add(r);
    ribbons.push(r);
  }
  scene.add(ribbonsGroup);

  return { motes, moteCount: count, moteUniforms, ribbonsGroup, ribbons, ribbonMat };
}

function createGround() {
  const positions = [], colors = [], normals = [], uvs = [], indices = [];
  const sectors = 128, rings = 56;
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
    uSunDir: { value: new THREE.Vector3(-0.44, 0.79, 0.50).normalize() },
    uSunColor: { value: new THREE.Color(0xfff1ca) },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, fog: true,
    vertexShader: `varying vec3 vWorld;uniform float uTime;
      #include <fog_pars_vertex>
      void main(){vec3 p=position;p.z+=sin(p.x*.11+uTime*.62)*.055+cos(p.y*.14+uTime*.47)*.043;
      vec4 wp=modelMatrix*vec4(p,1.);vWorld=wp.xyz;vec4 mvPosition=viewMatrix*wp;gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `varying vec3 vWorld;uniform float uTime;uniform float uDay;uniform vec3 uFog;uniform vec3 uShallow;uniform vec3 uDeep;uniform vec3 uSunDir;uniform vec3 uSunColor;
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
        col+=uShallow*caustic*.12*shallow*exp(-distanceToEye*.009);
        col=mix(col,uFog*.74,fresnel*.45);
        vec3 lightDir=normalize(vec3(uSunDir.x,max(.18,abs(uSunDir.y)),uSunDir.z));
        vec3 halfDir=normalize(viewDir+lightDir);
        float spec=pow(max(dot(n,halfDir),0.),130.)*(.38+.22*uDay);
        col+=uSunColor*spec;
        float line=pow(max(0.,sin(p.x*1.17+p.y*.74+uTime*.48)),23.);
        col+=vec3(.020,.034,.033)*line*(.5+shallow*.5)*exp(-distanceToEye*.008);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(800, 800, 64, 64), mat); water.rotation.x = -Math.PI / 2; water.position.y = -.41; water.name = 'Coastal water';
  return { water, uniforms };
}

function createFoam(timeUniform) {
  const positions = [], uvs = [], indices = [], sectors = 180, bands = 3;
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
  for (let b = 0; b < 5; b++) {
    const angle = b / 5 * TAU + random() * .8, h = .32 + random() * .34, width = .048 + random() * .028;
    const ox = Math.cos(angle) * (.10 + random() * .22), oz = Math.sin(angle) * (.10 + random() * .22), bend = .13 + random() * .13;
    const point = (t, side) => { const w = width * (1 - t) * side; return [ox + Math.cos(angle) * bend * t * t + Math.sin(angle) * w, h * t, oz + Math.sin(angle) * bend * t * t - Math.cos(angle) * w]; };
    for (let s = 0; s < 2; s++) {
      const t0 = s / 2, t1 = (s + 1) / 2, a = point(t0, -1), c = point(t1, 1), b0 = point(t0, 1), d = point(t1, -1);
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
  const maxGrass = 3400;
  const grass = new THREE.InstancedMesh(grassGeometry(), windMaterial(material(0xffffff, { side: THREE.DoubleSide, emissive: 0x1c3818, emissiveIntensity: .34, roughness: .88 }), timeUniform, 'grass'), maxGrass);
  let g = 0;
  for (let i = 0; i < 11000 && g < maxGrass; i++) {
    const local = i % 2 === 0, x = (random() - .5) * (local ? 62 : 128), z = (random() - .5) * (local ? 68 : 128) + (local ? 3 : 0);
    if (!isInland(x, z, 7) || Math.hypot(x, z - 12) < 4.8 || (Math.abs(x - pathCenter(z)) < 1.65 && z < 25 && z > -31) || Math.hypot(x - 28, z + 33) < 4.5) continue;
    if (resources.some(r => Math.hypot(r.x - x, r.z - z) < (r.type === 'wood' ? .7 : .95))) continue;
    const scale = .66 + random() * .72; dummy.position.set(x, terrainHeight(x, z) + .012, z); dummy.rotation.set(0, random() * TAU, 0); dummy.scale.set(scale, scale * (.68 + random() * .44), scale); dummy.updateMatrix();
    grass.setMatrixAt(g, dummy.matrix); color.copy(darkGrass).lerp(lightGrass, .2 + noise(x * .13, z * .13) * .68); grass.setColorAt(g++, color);
  }
  grass.count = g; grass.receiveShadow = true; grass.name = 'Wind-swept meadow tufts'; scene.add(grass);

  const petals = [], petalGeo = new THREE.SphereGeometry(.074, 5, 3);
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; petals.push({ geo: petalGeo, position: [Math.cos(a) * .066, 0, Math.sin(a) * .066], scale: [1, .28, 1] }); }
  petals.push({ geo: new THREE.SphereGeometry(.042, 5, 3), position: [0, .016, 0], scale: [1, .5, 1], color: 0xf3c762 });
  const flowers = new THREE.InstancedMesh(mergedGeometry(petals), material(0xffffff, { vertexColors: true }), 220);
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(.012, .019, .29, 4), material(0x4c7946), 220);
  const flowerColors = [0xffefd3, 0xe9edf6, 0xb4b9e0, 0xe9adc1]; let f = 0;
  for (let i = 0; i < 1400 && f < 220; i++) {
    const x = (random() - .5) * 106, z = (random() - .5) * 100 + 3;
    if (!isInland(x, z, 10) || Math.hypot(x, z - 12) < 5 || (Math.abs(x - pathCenter(z)) < 2 && z > -30 && z < 25)) continue;
    dummy.position.set(x, terrainHeight(x, z) + .16, z); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); stems.setMatrixAt(f, dummy.matrix);
    dummy.position.y += .15; dummy.rotation.set(.08, random() * TAU, .06); dummy.scale.setScalar(.75 + random() * .65); dummy.updateMatrix(); flowers.setMatrixAt(f, dummy.matrix); flowers.setColorAt(f, color.set(flowerColors[f % 4])); f++;
  }
  flowers.count = f; stems.count = f; scene.add(stems, flowers);

  const trunkMaterial = surfaceDetail(material(0x786049), 'bark');
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.19, .35, 1, 8, 2), trunkMaterial, 62);
  const branches = new THREE.InstancedMesh(new THREE.CylinderGeometry(.07, .13, 1, 6), trunkMaterial, 124);
  const crownGeo = new THREE.IcosahedronGeometry(1, 1), crownMat = windMaterial(material(0xffffff), timeUniform, 'leaves');
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 280);
  const pineProfile = [new THREE.Vector2(.24, 0), new THREE.Vector2(1.55, .45), new THREE.Vector2(.74, 1.1), new THREE.Vector2(1.2, 1.22), new THREE.Vector2(.43, 1.95), new THREE.Vector2(.87, 2.08), new THREE.Vector2(.08, 3.55), new THREE.Vector2(0, 3.7)];
  const pines = new THREE.InstancedMesh(new THREE.LatheGeometry(pineProfile, 9), crownMat, 18);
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
  for (const part of [trunks, crowns, pines]) { part.castShadow = true; part.receiveShadow = true; scene.add(part); }
  branches.castShadow = false; branches.receiveShadow = true; scene.add(branches);
  trunks.name = 'Barked forest trunks'; crowns.name = 'Layered broadleaf canopy'; pines.name = 'Young conifers';

  const pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), surfaceDetail(material(0xffffff), 'stone'), 130); let p = 0;
  for (let i = 0; i < 540 && p < 130; i++) {
    const a = random() * TAU, r = 46 + random() * 18, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!isInland(x, z, .7)) continue;
    const s = .10 + random() ** 2 * .65; dummy.position.set(x, terrainHeight(x, z) + s * .24, z); dummy.scale.set(s * 1.4, s * .68, s); dummy.rotation.set(random() * .4, random() * TAU, random() * .3); dummy.updateMatrix(); pebbles.setMatrixAt(p, dummy.matrix);
    pebbles.setColorAt(p++, color.set(0x87968b).lerp(new THREE.Color(0xb9b9a5), random() * .75));
  }
  pebbles.count = p; pebbles.receiveShadow = false; scene.add(pebbles);
  return { grass, maxGrass: g, flowers, stems, maxFlowers: f, pebbles, maxPebbles: p };
}

function createRuins(scene) {
  const stoneParts = [], mossParts = [], glowParts = [];
  const stone = surfaceDetail(material(0xffffff, { vertexColors: true, roughness: .91 }), 'stone'), moss = material(0xffffff, { vertexColors: true });
  const glow = material(0x68d6e4, { emissive: 0x169ebf, emissiveIntensity: 1.25, roughness: .32 });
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
  const collar = mesh(new THREE.TorusGeometry(.82, .025, 5, 28), glow); collar.rotation.x = Math.PI / 2.7; crystal.add(collar);
  const outerCollar = mesh(new THREE.TorusGeometry(1.18, .018, 5, 36), glow); outerCollar.rotation.y = Math.PI / 3; outerCollar.rotation.x = -Math.PI / 3.4; crystal.add(outerCollar);
  const archLight = new THREE.PointLight(0x5aeaff, 1.4, 18, 1.6); archLight.position.set(0, 5.4, 0); group.add(archLight);
  group.add(crystal); scene.add(group);

  const tower = new THREE.Group(), towerParts = [], towerMoss = []; tower.position.set(-31, terrainHeight(-31, -29), -29);
  add(towerParts, new THREE.CylinderGeometry(2.35, 3.4, 3.6, 9), 0x758c83, [0, 1.6, 0]);
  for (let j = 0; j < 7; j++) add(towerParts, new THREE.CylinderGeometry(1.70 - j * .025, 1.91 - j * .025, 1.04, 9), j % 2 ? 0x9fae9e : 0x8b9d93, [0, 3.8 + j, 0], [0, j % 2 * .08, 0]);
  add(towerParts, new THREE.CylinderGeometry(2.35, 2.15, .49, 10), 0xb7c1ae, [0, 10.65, 0]);
  for (let k = 0; k < 9; k++) { const a = k / 9 * TAU; add(towerMoss, new THREE.IcosahedronGeometry(1, 1), 0x56784d, [Math.cos(a) * 2, 3.58, Math.sin(a) * 2], [0, a, 0], [.55, .12, .42]); }
  tower.add(mesh(mergedGeometry(towerParts), stone), mesh(mergedGeometry(towerMoss), moss));
  const top = mesh(new THREE.OctahedronGeometry(.9), glow, 0, 12.3, 0); top.scale.y = 1.65; tower.add(top);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.06, .72, 15, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x84e4ff, transparent: true, opacity: .075, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 20.2; tower.add(beam); scene.add(tower);

  const boss = new THREE.Group(), bossStone = [], bossGlow = []; boss.position.set(28, terrainHeight(28, -33), -33);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, h = 2.35 + i % 3 * .34, x = Math.sin(a) * 7, z = Math.cos(a) * 7;
    add(bossStone, roundedBox(.85, h, .92, .095), i % 2 ? 0x7f9689 : 0x98a796, [x, h / 2, z], [0, a, Math.sin(a) * .075]);
    add(bossGlow, new THREE.BoxGeometry(.06, 1.15, .028), 0xffffff, [x + Math.sin(a) * .48, h * .55, z + Math.cos(a) * .48], [0, a, 0]);
  }
  boss.add(mesh(mergedGeometry(bossStone), stone), mesh(mergedGeometry(bossGlow), glow));
  // Mythic frost-violet Alpha Boss Sanctum sigil rings
  const bossSigilMat = new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const bossOuterRing = new THREE.Mesh(new THREE.TorusGeometry(6.3, .055, 6, 64), bossSigilMat);
  bossOuterRing.rotation.x = -Math.PI / 2; bossOuterRing.position.y = .10;
  const bossInnerRing = new THREE.Mesh(new THREE.TorusGeometry(3.8, .038, 6, 48), new THREE.MeshBasicMaterial({ color: 0xd0a2ff, transparent: true, opacity: .24, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  bossInnerRing.rotation.x = -Math.PI / 2; bossInnerRing.position.y = .12;
  const bossLight = new THREE.PointLight(0x9be2ff, 1.8, 22, 1.5); bossLight.position.set(0, 2.8, 0);
  boss.add(bossOuterRing, bossInnerRing, bossLight);
  scene.add(boss);
  return { crystal, outerCollar, top, group, beam, glow, archLight, bossOuterRing, bossInnerRing, bossLight };
}

function mountainGeometry(seed) {
  const positions = [], colors = [], indices = [], sectors = 18, rings = 10, random = rng(seed), phases = [random() * TAU, random() * TAU];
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
  // Batch all 8 distant mountain islands into 1 single static draw call (-7 draw calls)
  const mPos = [], mNorm = [], mCol = [], mObj = new THREE.Object3D(), mMat = new THREE.Matrix4();
  positions.forEach(([x, z, h], i) => {
    const g = mountainGeometry(619 + i * 63);
    const nonIdx = g.toNonIndexed();
    g.dispose();
    mObj.position.set(x, -2.1, z); mObj.scale.set(h * 1.1, h, h * .95); mObj.rotation.set(0, random() * TAU, 0); mObj.updateMatrix();
    mMat.copy(mObj.matrix);
    nonIdx.applyMatrix4(mMat);
    const p = nonIdx.attributes.position, n = nonIdx.attributes.normal, c = nonIdx.attributes.color;
    for (let k = 0; k < p.count; k++) {
      mPos.push(p.getX(k), p.getY(k), p.getZ(k));
      mNorm.push(n.getX(k), n.getY(k), n.getZ(k));
      mCol.push(c.getX(k), c.getY(k), c.getZ(k));
    }
    nonIdx.dispose();
  });
  const mergedMountains = new THREE.BufferGeometry();
  mergedMountains.setAttribute('position', new THREE.Float32BufferAttribute(mPos, 3));
  mergedMountains.setAttribute('normal', new THREE.Float32BufferAttribute(mNorm, 3));
  mergedMountains.setAttribute('color', new THREE.Float32BufferAttribute(mCol, 3));
  mergedMountains.computeBoundingSphere();
  const mountainMesh = new THREE.Mesh(mergedMountains, mountains);
  mountainMesh.name = 'Distant mountain islands';
  scene.add(mountainMesh);

  const cloudMat = windMaterial(material(0xf6f7ef, { roughness: 1 }), timeUniform, 'cloud');
  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), cloudMat, 84), dummy = new THREE.Object3D(); let c = 0;
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * TAU + .25, r = 126 + random() * 82, cx = Math.sin(a) * r, cz = Math.cos(a) * r, cy = 29 + random() * 25;
    for (let k = 0; k < 6; k++) {
      const wisp = k === 0 || k === 5;
      dummy.position.set(cx + (k - 2.5) * 3.6, cy + (k === 2 ? 1.6 : k === 3 ? 1 : 0) - (wisp ? .65 : 0), cz + k % 2 * .9);
      dummy.rotation.set(.03, a, 0); dummy.scale.set(wisp ? 7.0 : 4.7 + random() * 2.6, wisp ? .54 : 1.7 + random() * 1.0, wisp ? 2.1 : 3.3 + random() * 1.8); dummy.updateMatrix(); clouds.setMatrixAt(c++, dummy.matrix);
    }
  }
  clouds.name = 'High drifting clouds'; clouds.frustumCulled = false; scene.add(clouds); return { clouds, cloudMat };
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
  const sky = createSkyDome(scene, timeUniform);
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
  const vegetation = createVegetation(scene, sceneryRandom, timeUniform, resources);
  const ruins = createRuins(scene);
  const backdrop = createBackdrop(scene, sceneryRandom, timeUniform);
  const atmosphere = createAtmosphere(scene, sceneryRandom, timeUniform);
  const updateShadows = createContactShadows(scene, resources), sunlight = scene.children.find(o => o.isDirectionalLight);
  const baseVertices = [];
  for (let i = 0; i < 72; i++) for (const a of [i / 72 * TAU, (i + .65) / 72 * TAU]) { const x = Math.cos(a) * 6.6, z = 12 + Math.sin(a) * 6.6; baseVertices.push(x, terrainHeight(x, z) + .035, z); }
  const baseGeo = new THREE.BufferGeometry(); baseGeo.setAttribute('position', new THREE.Float32BufferAttribute(baseVertices, 3));
  scene.add(new THREE.LineSegments(baseGeo, new THREE.LineBasicMaterial({ color: 0xc6e7b8, transparent: true, opacity: .24 })));
  let shadowTick = 0;
  let lastAtmosphere = computeAtmosphereState(0.36);
  let lastAtmoWorldTime = -999;
  const _ribbonDay = new THREE.Color(0xeefbff);
  const _ribbonSunset = new THREE.Color(0xffe1b5);
  const _ribbonNight = new THREE.Color(0x8deaff);

  function setQuality(q = 'balanced') {
    const grassRatio = q === 'low' ? 0.36 : q === 'high' ? 1.0 : 0.68;
    const flowerRatio = q === 'low' ? 0.45 : q === 'high' ? 1.0 : 0.78;
    const moteRatio = q === 'low' ? 0.42 : q === 'high' ? 1.0 : 0.72;
    vegetation.grass.count = Math.max(1, Math.round(vegetation.maxGrass * grassRatio));
    const fc = Math.max(1, Math.round(vegetation.maxFlowers * flowerRatio));
    vegetation.flowers.count = fc;
    vegetation.stems.count = fc;
    vegetation.pebbles.count = Math.max(1, Math.round(vegetation.maxPebbles * flowerRatio));
    atmosphere.motes.geometry.setDrawRange(0, Math.max(1, Math.round(atmosphere.moteCount * moteRatio)));
  }

  return {
    resources, basePosition: { x: 0, z: 12 }, bossPosition: { x: 28, z: -33 }, bounds: { radius: 70, minX: -70, maxX: 70, minZ: -70, maxZ: 70 },
    sky, atmosphere, setQuality,
    update(time, dt = .016, env = {}) {
      timeUniform.value = time;
      if (Number.isFinite(env.worldTime)) {
        const wt = ((Number(env.worldTime) || 0) % 1 + 1) % 1;
        if (Math.abs(wt - lastAtmoWorldTime) >= 0.00025) {
          lastAtmoWorldTime = wt;
          const st = computeAtmosphereState(wt);
          lastAtmosphere = st;
          sky.uniforms.uZenith.value.copy(st.zenith);
          sky.uniforms.uHorizon.value.copy(st.horizon);
          sky.uniforms.uGround.value.copy(st.fog).multiplyScalar(0.65);
          sky.uniforms.uSunDir.value.copy(st.sunDir);
          sky.uniforms.uSunColor.value.copy(st.sunColor);
          sky.uniforms.uMoonDir.value.copy(st.moonDir);
          sky.uniforms.uNight.value = st.night;
          scene.background?.copy(st.horizon);
          scene.fog?.color.copy(st.fog);
          backdrop.cloudMat.color.copy(st.cloudColor);
          uniforms.uSunDir.value.copy(st.sunDir);
          uniforms.uSunColor.value.copy(st.sunColor);
          uniforms.uDay.value = st.daylight;
          atmosphere.moteUniforms.uNight.value = st.night;
          atmosphere.ribbonMat.uniforms.uColor.value.copy(st.night > 0.4 ? _ribbonNight : st.phase === 'sunset' ? _ribbonSunset : _ribbonDay);
          if (env.sunlight) {
            env.sunlight.color.copy(st.sunColor);
            env.sunlight.intensity = st.sunIntensity;
          }
          if (env.ambient) {
            env.ambient.color.copy(st.ambSky);
            env.ambient.groundColor.copy(st.ambGround);
            env.ambient.intensity = st.ambientIntensity;
          }
          if (env.rimLight) {
            env.rimLight.color.copy(st.rimColor);
            env.rimLight.intensity = st.rimIntensity;
          }
          const nightGlow = 1.0 + st.night * 1.45;
          ruins.glow.emissiveIntensity = 1.15 * nightGlow;
          ruins.archLight.intensity = 1.2 + st.night * 2.4;
          ruins.bossLight.intensity = 1.5 + st.night * 2.2;
        }
        ruins.beam.material.opacity = (.06 + Math.sin(time * .85) * .014) * (1 + lastAtmosphere.night * 1.65);
      } else {
        uniforms.uDay.value = sunlight ? clamp(sunlight.intensity / 3.2, .23, 1.1) : 1;
        ruins.beam.material.opacity = .055 + Math.sin(time * .7) * .012;
      }

      if (env.playerPos) {
        sky.dome.position.set(env.playerPos.x, 0, env.playerPos.z);
        atmosphere.moteUniforms.uAnchor.value.copy(env.playerPos);
      }
      if (typeof window !== 'undefined') {
        atmosphere.moteUniforms.uViewportHeight.value = Math.max(1, window.innerHeight * Math.min(window.devicePixelRatio || 1, 2));
      }
      const showAtmo = env.atmosphereEnabled !== false;
      atmosphere.motes.visible = showAtmo;
      atmosphere.ribbonsGroup.visible = showAtmo;
      if (showAtmo) {
        for (const r of atmosphere.ribbons) {
          r.position.y = r.userData.baseY + Math.sin(time * .6 + r.userData.phase) * .55;
        }
      }

      uniforms.uFog.value.copy(scene.fog?.color || scene.background);
      ruins.crystal.rotation.y = time * .28; ruins.crystal.position.y = 6.05 + Math.sin(time * 1.05) * .14;
      ruins.outerCollar.rotation.z = -time * .42;
      ruins.top.rotation.y = -time * .19; ruins.top.position.y = 12.3 + Math.sin(time * .8) * .14;
      ruins.bossOuterRing.rotation.z = time * .12;
      ruins.bossInnerRing.rotation.z = -time * .24;
      ruins.bossOuterRing.material.opacity = (.22 + Math.sin(time * 1.6) * .06) * (1 + lastAtmosphere.night * .7);
      ruins.bossInnerRing.material.opacity = (.20 + Math.cos(time * 2.1) * .06) * (1 + lastAtmosphere.night * .7);
      shadowTick += dt; if (shadowTick > .2) { shadowTick = 0; updateShadows(false); }
    },
    getAtmosphere: () => lastAtmosphere,
  };
}
