import * as THREE from './vendor/three.module.js';

const TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ringGeo=new THREE.RingGeometry(.88,1,48),sphereGeo=new THREE.SphereGeometry(1,10,7),shardGeo=new THREE.OctahedronGeometry(1,0);
const lineGeo=new THREE.CylinderGeometry(1,1,1,6),arcGeo=new THREE.RingGeometry(.86,1,32,1,0,Math.PI*1.35);
const UP=new THREE.Vector3(0,1,0),FORWARD=new THREE.Vector3(0,0,1);
const PALETTE={air:0xeaf4e5,fire:0xff9438,water:0x65dffb,leaf:0xa5ed6b,ice:0xa7eaff,poison:0xb982e8,electric:0xffe167,ground:0xcba575,dark:0xbf80f6,dragon:0xf389dd};

function glowTexture(){
  const size=32,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const d=Math.hypot((x+.5-size/2)/(size/2),(y+.5-size/2)/(size/2)),i=(y*size+x)*4;data[i]=data[i+1]=data[i+2]=255;data[i+3]=Math.round(Math.max(0,1-d)**2.6*255);}
  const t=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);t.needsUpdate=true;return t;
}

/** Bounded particle buffers + reusable accent meshes + 1 pooled impact light. The caller's limit is shared by particles and accent meshes. */
export function createEffects(scene,{limit=260,quality='balanced'}={}){
  limit=Math.max(1,Math.floor(Number(limit)||260));
  const group=new THREE.Group();group.name='Combat and capture FX';scene.add(group);
  // Dynamic 3D impact light sits directly on scene (outside `group`) to preserve the 2-Points / <=74-child pool invariant.
  const impactLight=new THREE.PointLight(0xffe7a0,0,13,1.75);
  impactLight.name='FX dynamic impact light';
  scene.add(impactLight);
  let lightAge=0,lightLife=0,lightPeak=0;

  const texture=glowTexture(),items=[],freeMeshes=[],freeSprites=[],allMeshes=[],statusTicks=new Map();
  const P=new Float32Array(limit*3),C=new Float32Array(limit*3),V=new Float32Array(limit*3),S=new Float32Array(limit),A=new Float32Array(limit),K=new Float32Array(limit),R=new Float32Array(limit),B=new Float32Array(limit);
  const age=new Float32Array(limit),life=new Float32Array(limit),size=new Float32Array(limit),growth=new Float32Array(limit),gravity=new Float32Array(limit),opacity=new Float32Array(limit),spin=new Float32Array(limit);
  const active=new Int32Array(limit),free=new Int32Array(limit);for(let i=0;i<limit;i++)free[i]=limit-1-i;
  let activeCount=0,freeCount=limit,time=0,colorsDirty=false,lastSwirl=-10,lastSwirlRing=-10,lastBreath=-10,lastBossAura=-10;
  const colorValue=new THREE.Color(),tmp=new THREE.Vector3(),tmp2=new THREE.Vector3(),delta=new THREE.Vector3(),mid=new THREE.Vector3(),q=new THREE.Quaternion();
  const boltStart=new THREE.Vector3(),boltEnd=new THREE.Vector3(),burstEnd=new THREE.Vector3();
  const viewport={value:900},geometry=new THREE.BufferGeometry();
  const attributes={position:new THREE.BufferAttribute(P,3),aColor:new THREE.BufferAttribute(C,3),aSize:new THREE.BufferAttribute(S,1),aAlpha:new THREE.BufferAttribute(A,1),aKind:new THREE.BufferAttribute(K,1),aRotation:new THREE.BufferAttribute(R,1),aBlend:new THREE.BufferAttribute(B,1)};
  for(const[name,attribute]of Object.entries(attributes)){attribute.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute(name,attribute);}
  const pointMaterials=[];
  for(const layer of[0,1]){
    const material=new THREE.ShaderMaterial({uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uViewportHeight:viewport,uLayer:{value:layer}},fog:true,transparent:true,depthWrite:false,toneMapped:false,blending:layer?THREE.AdditiveBlending:THREE.NormalBlending,
      vertexShader:`attribute vec3 aColor;attribute float aSize;attribute float aAlpha;attribute float aKind;attribute float aRotation;attribute float aBlend;uniform float uViewportHeight;
        varying vec3 vColor;varying float vAlpha;varying float vKind;varying float vRotation;varying float vBlend;
        #include <fog_pars_vertex>
        void main(){vColor=aColor;vAlpha=aAlpha;vKind=aKind;vRotation=aRotation;vBlend=aBlend;vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;gl_PointSize=clamp(aSize*uViewportHeight*.5*projectionMatrix[1][1]/max(1.,-mvPosition.z),1.,112.);
        #include <fog_vertex>
        }`,
      fragmentShader:`varying vec3 vColor;varying float vAlpha;varying float vKind;varying float vRotation;varying float vBlend;uniform float uLayer;
        #include <fog_pars_fragment>
        void main(){if(vAlpha<.002||abs(vBlend-uLayer)>.1)discard;vec2 p=gl_PointCoord*2.-1.;float co=cos(vRotation),si=sin(vRotation);p=mat2(co,-si,si,co)*p;
        float r=length(p),mask=pow(max(0.,1.-r),2.5);vec3 col=vColor;
        if(vKind>6.5){float zig=(fract((p.y+1.)*1.6)-.5)*.60;mask=(1.-smoothstep(.035,.12,abs(p.x-zig)))*(1.-smoothstep(.72,1.,abs(p.y)));col=mix(col,vec3(1.),.35);}
        else if(vKind>5.5){mask=(1.-smoothstep(.65,1.,r))*.55;}
        else if(vKind>4.5){float star=pow(abs(p.x),.55)+pow(abs(p.y),.55);mask=1.-smoothstep(.78,1.05,star);col=mix(col,vec3(1.),.35);}
        else if(vKind>3.5){float diamond=abs(p.x)*1.55+abs(p.y)*.80;mask=1.-smoothstep(.84,1.,diamond);col=mix(col,vec3(1.),(1.-smoothstep(.03,.12,abs(p.x)))*.55);}
        else if(vKind>2.5){float leaf=length(vec2(p.x*.72,p.y*1.55));mask=(1.-smoothstep(.75,.96,leaf))*(1.-smoothstep(.55,1.,abs(p.x)));col*=.75+abs(p.y)*.35;}
        else if(vKind>1.5){mask=(.23+smoothstep(.60,.90,r)*.7)*(1.-smoothstep(.88,1.,r));col=mix(col,vec3(1.),pow(max(0.,1.-length(p-vec2(-.27,-.28))*4.),3.)*.85);}
        else if(vKind>.5){mask=1.-smoothstep(.42,1.,abs(p.x)*1.4+abs(p.y)*.80);}
        if(mask<.004)discard;gl_FragColor=vec4(col,mask*vAlpha);
        #include <colorspace_fragment>
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogFactor=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
          #else
            float fogFactor=smoothstep(fogNear,fogFar,vFogDepth);
          #endif
          gl_FragColor.a*=1.-fogFactor;
        #endif
        }`,
    });
    pointMaterials.push(material);const points=new THREE.Points(geometry,material);points.frustumCulled=false;points.renderOrder=layer?3:2;points.name=layer?'Element glow particle buffer':'Element surface particle buffer';group.add(points);
  }

  function pulseLight(pos,color,intensity=3.0,distance=12,duration=.28){
    if(quality==='low')intensity*=.65;
    impactLight.position.set(pos.x,pos.y+.35,pos.z);
    impactLight.color.set(color);
    impactLight.distance=distance;
    impactLight.intensity=intensity;
    lightPeak=intensity;lightAge=0;lightLife=Math.max(.06,duration);
  }

  function emit(pos,color,duration,initialSize,vx=0,vy=0,vz=0,g=0,expand=0,kind=0,blend=1,alpha=1,rotationSpeed=0){
    if(activeCount+items.length>=limit||freeCount===0)return -1;
    const i=free[--freeCount],j=i*3;active[activeCount++]=i;
    P[j]=pos.x;P[j+1]=pos.y;P[j+2]=pos.z;V[j]=vx;V[j+1]=vy;V[j+2]=vz;
    colorValue.set(color);C[j]=colorValue.r;C[j+1]=colorValue.g;C[j+2]=colorValue.b;
    age[i]=0;life[i]=Math.max(.025,duration);size[i]=initialSize;S[i]=initialSize;A[i]=alpha;opacity[i]=alpha;growth[i]=expand;gravity[i]=g;K[i]=kind;B[i]=blend;R[i]=Math.random()*TAU;spin[i]=rotationSpeed;colorsDirty=true;return i;
  }
  function spawn(shape,pos,color,duration,opts={}){
    if(activeCount+items.length>=limit)return null;
    const sprites=shape==='glow',pool=sprites?freeSprites:freeMeshes;let e=pool.pop();
    if(!e){
      let replacement=-1;
      if(allMeshes.length>=Math.min(limit,72)){
        const old=(sprites?freeMeshes:freeSprites).pop();if(!old)return null;
        replacement=allMeshes.indexOf(old);group.remove(old.mesh);old.mesh.material.dispose();
      }
      const material=sprites?new THREE.SpriteMaterial({map:texture,color,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}):new THREE.MeshBasicMaterial({color,transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,toneMapped:false});
      const object=sprites?new THREE.Sprite(material):new THREE.Mesh(sphereGeo,material);object.visible=false;group.add(object);
      e={mesh:object,velocity:new THREE.Vector3(),aspect:new THREE.Vector3(),sprite:sprites};if(replacement<0)allMeshes.push(e);else allMeshes[replacement]=e;
    }
    const m=e.mesh;if(!sprites)m.geometry=shape==='ring'?ringGeo:shape==='arc'?arcGeo:shape==='shard'?shardGeo:shape==='line'?lineGeo:sphereGeo;
    m.material.color.set(color);m.material.blending=opts.blend===false?THREE.NormalBlending:THREE.AdditiveBlending;m.material.opacity=opts.opacity??1;m.visible=true;m.position.copy(pos);m.quaternion.identity();m.renderOrder=sprites?3:2;
    e.shape=shape;e.age=0;e.life=Math.max(.025,duration);e.size=opts.size??1;e.growth=opts.growth??0;e.opacity=opts.opacity??1;e.gravity=opts.gravity??0;e.spin=opts.spin??0;e.billboard=!!opts.billboard;e.floor=opts.floor??-100;e.telegraph=false;e.beamLength=0;e.width=0;e.aspect.set(1,1,1);
    if(opts.aspect)e.aspect.set(...opts.aspect);if(opts.velocity)e.velocity.copy(opts.velocity);else e.velocity.set(0,0,0);
    if(opts.rotation)m.rotation.set(...opts.rotation);if(opts.quaternion)m.quaternion.copy(opts.quaternion);
    m.scale.copy(e.aspect).multiplyScalar(e.size);items.push(e);return e;
  }
  function ring(pos,color=0x5bdfff,radius=1,duration=.5,ground=true){return spawn('ring',pos,color,duration,{size:radius*.30,growth:radius*1.25,opacity:.72,rotation:ground?[-Math.PI/2,0,0]:[0,0,0],billboard:!ground});}
  function flash(pos,color=0xffe7a0,size=1.1,duration=.16){return spawn('glow',pos,color,duration,{size,growth:size*.35,opacity:1});}
  function beam(from,to,color=0x58e9ff,duration=.3,width=.025){
    delta.subVectors(to,from);const length=delta.length();if(length<.001)return null;mid.copy(from).lerp(to,.5);q.setFromUnitVectors(UP,delta.multiplyScalar(1/length));
    const e=spawn('line',mid,color,duration,{size:1,opacity:.62,quaternion:q});if(e){e.beamLength=length;e.width=width;e.mesh.scale.set(width,length,width);}return e;
  }
  /** Short pooled segments; caller vectors are never changed and no geometry is allocated. */
  function lightning(from,to,color=PALETTE.electric,duration=.14,width=.022){
    const x=from.x,y=from.y,z=from.z,dx=to.x-x,dy=to.y-y,dz=to.z-z,length=Math.hypot(dx,dy,dz);
    if(length<.001)return;const bend=Math.min(.24,length*.15);boltStart.set(x,y,z);
    for(let i=1;i<=4;i++){
      const t=i/4,jitter=i===4?0:(i%2?1:-1)*bend;
      boltEnd.set(x+dx*t+jitter,y+dy*t-jitter*.45,z+dz*t+jitter*.55);
      beam(boltStart,boltEnd,color,duration,width);boltStart.copy(boltEnd);
    }
    pulseLight(to,color,3.2,11,.16);
  }
  function slash(pos,angle,color=0xffe8c0,radius=1.4){return spawn('arc',pos,color,.22,{size:radius,growth:.28,opacity:.80,rotation:[-Math.PI/2+.35,0,-angle],spin:2.1});}
  function frost(pos,radius=1.2,duration=.7){
    const x=pos.x,y=pos.y,z=pos.z;
    const e=ring(pos,0xbdefff,radius,duration,true);if(e){e.opacity=.40;e.growth=radius*.75;}
    for(let i=0;i<(quality==='low'?3:6);i++){const a=i*TAU/6;tmp.set(x+Math.cos(a)*radius*.5,y+.07,z+Math.sin(a)*radius*.5);emit(tmp,0xc8f4ff,duration,.30,0,.08,0,0,-.1,4,1,.70,.6);}
  }
  function burst(kind,pos,color=0xffdc9e,scale=1){
    scale=clamp(scale,.2,2);const elemental=PALETTE[kind];if(elemental&&color===0xffdc9e)color=elemental;
    const count=Math.max(4,Math.round((quality==='low'?7:14)*scale));
    if(kind==='success'){
      pulseLight(pos,0xffe7a8,5.2*scale,17,.58);
      flash(pos,0xfff6d4,3.8*scale,.24);
      ring(pos,0xffd777,1.5*scale,.58,false);
      ring(pos,0x67e8ff,2.1*scale,.74,false);
      tmp.set(pos.x,pos.y-.9,pos.z);ring(tmp,0x9ef9ff,1.9*scale,.68,true);
      tmp2.set(pos.x,pos.y+3.2*scale,pos.z);beam(tmp,tmp2,0xfff0b2,.44,.075*scale);
      for(let i=0;i<count+10;i++){
        const a=i/(count+10)*TAU,v=1.6+Math.random()*2.8;
        emit(pos,i%3===0?0x7df3ff:i%3===1?0xffe48c:0xf8ffff,.62+Math.random()*.45,.30*scale,Math.cos(a)*v,Math.sin(a)*v*.7+1.4,Math.sin(a*1.7)*1.6,1.1,-.12,5,1,1,1.6);
      }
      return;
    }
    if(kind==='capture'){
      pulseLight(pos,0x6aeaff,4.2*scale,14,.38);
      flash(pos,0xb2fbff,2.7*scale,.26);
      ring(pos,0xf4cc65,1.6*scale,.58,false);
      ring(pos,0x57d7fb,2.0*scale,.52,true);
      for(let i=0;i<count+2;i++){
        const a=i/(count+2)*TAU;
        tmp.set(pos.x+Math.cos(a)*1.25*scale,pos.y+Math.sin(a*2)*.6,pos.z+Math.sin(a)*1.25*scale);
        emit(tmp,i%3?0x55d7ff:0xffdc81,.46,.30,-Math.cos(a)*2.2,.2,-Math.sin(a)*2.2,0,-.15,i%3?0:5,1,.94,2.2);
      }
      return;
    }
    if(kind==='air'){flash(pos,0xe9f7ec,1.7*scale,.16);for(let i=0;i<2;i++){const e=ring(pos,i?0xbde3d7:color,(1.1+i*.38)*scale,.30+i*.08,false);if(e)e.opacity=.48;}}
    else if(kind==='leaf'){flash(pos,0xbdf78c,1.25*scale,.18);slash(pos,Math.random()*TAU,color,1.1*scale);pulseLight(pos,0x9cf070,1.9*scale,9,.22);}
    else if(kind==='ice'){flash(pos,0xe4fbff,1.9*scale,.20);ring(pos,color,1.25*scale,.44,false);ring(pos,0x7cd8ff,1.5*scale,.48,true);pulseLight(pos,0x99eeff,3.4*scale,12,.30);}
    else if(kind==='fire'){flash(pos,0xffe494,2.3*scale,.22);ring(pos,0xffa43b,.95*scale,.32,false);ring(pos,0xff6e2b,1.25*scale,.38,true);pulseLight(pos,0xff8b2e,4.0*scale,13,.30);}
    else if(kind==='water'){flash(pos,0xb4f6ff,1.6*scale,.22);ring(pos,color,1.4*scale,.44,true);pulseLight(pos,0x5ad8ff,2.6*scale,10,.26);}
    else if(kind==='poison'){flash(pos,0xc47de8,1.5*scale,.28);ring(pos,0x9c55c9,1.1*scale,.42,true);pulseLight(pos,0xb06ae0,2.4*scale,10,.28);}
    else if(kind==='electric'){
      flash(pos,0xfffbe0,2.1*scale,.15);ring(pos,color,1.25*scale,.28,false);
      for(let i=0;i<(quality==='low'?2:4);i++){const a=i*TAU/4+time;burstEnd.set(pos.x+Math.cos(a)*1.25*scale,pos.y+Math.sin(a*2)*.7*scale,pos.z+Math.sin(a)*1.25*scale);lightning(pos,burstEnd,color,.15,.021*scale);}
      pulseLight(pos,0xffe875,4.4*scale,14,.22);
    }else if(kind==='ground'){
      const e=ring(pos,0xc2a17b,1.35*scale,.45,true);if(e){e.mesh.material.blending=THREE.NormalBlending;e.opacity=.44;}
      for(let i=0;i<3;i++)emit(pos,0x9b846b,.68,.58*scale,(Math.random()-.5)*1.6,.35,(Math.random()-.5)*1.6,-.08,.85,6,0,.32);
    }else if(kind==='dark'){
      flash(pos,color,1.9*scale,.24);ring(pos,0xd7a1ff,1.15*scale,.40,false);
      emit(pos,0x281536,.44,.95*scale,0,.14,0,0,.55,0,0,.78);pulseLight(pos,0xa855f7,3.2*scale,12,.30);
    }else if(kind==='dragon'){
      flash(pos,0xffd6fa,2.3*scale,.20);ring(pos,color,1.3*scale,.38,false);ring(pos,0xa5f1ff,1.6*scale,.46,true);pulseLight(pos,0xf078e0,4.2*scale,14,.32);
    }
    else if(['hit','release','summon','build'].includes(kind)){
      flash(pos,color,kind==='hit'?1.35:2.3,.22);ring(pos,color,kind==='hit'?.78:1.65,.46,kind!=='hit');
      if(kind==='summon'||kind==='build'||kind==='release')pulseLight(pos,color,3.2*scale,12,.30);
      else pulseLight(pos,color,1.6*scale,8,.14);
    }
    for(let i=0;i<count;i++){
      const a=Math.random()*TAU,v=.75+Math.random()*3.4,up=.7+Math.random()*3.7,duration=.35+Math.random()*.5;
      let particleKind=1,particleSize=.10+Math.random()*.12,blend=1,g=4.2,vy=up,expand=-.04,alpha=.92;
      if(kind==='wood'||kind==='stone'){particleKind=4;particleSize=.13+Math.random()*.16;blend=0;}
      else if(kind==='dust'){particleKind=6;particleSize=.5;blend=0;g=-.12;vy=.25;expand=.8;alpha=.22;}
      else if(kind==='water'){particleKind=2;particleSize=.20+Math.random()*.26;expand=-.05;g=3.7;}
      else if(kind==='leaf'){particleKind=3;particleSize=.25+Math.random()*.18;g=1.25;vy=up*.55;blend=0;}
      else if(kind==='ice'){particleKind=i%4?4:5;particleSize=.26+Math.random()*.20;g=3.4;}
      else if(kind==='air'){particleKind=0;particleSize=.35;vy=(Math.random()-.5)*1.4;g=0;expand=.25;alpha=.44;}
      else if(kind==='poison'){particleKind=0;particleSize=.45;vy=.2+Math.random()*.7;g=-.1;expand=.45;alpha=.42;}
      else if(kind==='fire'){particleKind=i%3?1:0;particleSize=i%3?.14:.58;vy=up*.75;g=-.28;expand=i%3?-.05:.36;}
      else if(kind==='electric'){particleKind=i%3?7:5;particleSize=.25+Math.random()*.25;vy=(Math.random()-.2)*2;g=0;expand=-.12;}
      else if(kind==='ground'){particleKind=4;particleSize=.16+Math.random()*.22;blend=0;g=5.8;vy=up*.75;alpha=1;}
      else if(kind==='dark'){particleKind=i%3?0:1;particleSize=.25+Math.random()*.30;vy=(Math.random()-.5)*1.2;g=-.12;expand=.22;alpha=.62;}
      else if(kind==='dragon'){particleKind=i%3?1:5;particleSize=.19+Math.random()*.23;vy=(Math.random()-.3)*2.4;g=.25;expand=-.08;}
      emit(pos,kind==='fire'&&i%3===0?0xffd75e:kind==='ice'&&i%3===0?0xe9fcff:color,duration,particleSize*scale,Math.cos(a)*v,vy,Math.sin(a)*v,g,expand,particleKind,blend,alpha,(Math.random()-.5)*6);
    }
    if(kind==='fire')for(let i=0;i<3;i++)emit(pos,0x6e6263,.65,.45,(Math.random()-.5)*.5,1+i*.2,(Math.random()-.5)*.5,-.1,.7,6,0,.20);
  }
  function trail(pos,color=0xffd18e,size=.12){emit(pos,color,.22,size*3,0,0,0,0,-size,0,1,.68);}
  function projectile(style,pos,direction=FORWARD,color=PALETTE[style]||0xeef7ff,scale=1){
    delta.copy(direction);if(delta.lengthSq()<.0001)delta.copy(FORWARD);delta.normalize();
    if(style==='air'){
      q.setFromUnitVectors(FORWARD,delta);spawn('arc',pos,color,.12,{size:.32*scale,growth:.30*scale,opacity:.32,quaternion:q,spin:8});
      emit(pos,0xedfff9,.17,.35*scale,-delta.x,-delta.y,-delta.z,0,.15,0,1,.38);
    }else if(style==='leaf'){
      emit(pos,color,.24,.65*scale,-delta.x*1.5,.1-delta.y,-delta.z*1.5,.2,-.25,3,1,.82,12);
      emit(pos,0xd1ffa3,.18,.22*scale,-delta.x*2,0,-delta.z*2,0,-.1,1,1,.72);
    }else if(style==='ice'){
      emit(pos,0xdff9ff,.22,.42*scale,-delta.x*2,-delta.y*2,-delta.z*2,0,-.22,4,1,.92,1);
      emit(pos,color,.22,.32*scale,-delta.x,-delta.y,-delta.z,0,.1,0,1,.48);
    }else if(style==='water'){
      emit(pos,color,.26,.46*scale,-delta.x,-delta.y,-delta.z,.7,.05,2,1,.82,1);
      tmp.set(pos.x+(Math.random()-.5)*.25,pos.y+(Math.random()-.5)*.25,pos.z+(Math.random()-.5)*.25);emit(tmp,0xc1f4ff,.20,.17*scale,-delta.x*.7,.25,-delta.z*.7,.8,-.08,2,1,.72);
    }else if(style==='fire'||style==='breath'){
      emit(pos,0xffa42f,.26,.55*scale,-delta.x*2,.5-delta.y*2,-delta.z*2,-.3,.3,0,1,.78);
      emit(pos,0xffe1a1,.14,.28*scale,-delta.x,.2-delta.y,-delta.z,0,-.12,0,1,.92);
    }else if(style==='electric'){
      emit(pos,0xfff6b4,.15,.42*scale,-delta.x*2,-delta.y*2,-delta.z*2,0,-.20,7,1,.95,3);
      emit(pos,color,.18,.35*scale,-delta.x,-delta.y,-delta.z,0,-.08,0,1,.68);
    }else if(style==='ground'){
      emit(pos,0xa78358,.26,.33*scale,-delta.x*1.8,.2-delta.y,-delta.z*1.8,3.2,-.12,4,0,.95,4);
      emit(pos,color,.30,.40*scale,-delta.x,-delta.y,-delta.z,.4,.25,6,0,.28);
    }else if(style==='dark'||style==='poison'){
      emit(pos,style==='dark'?0x25162f:0x70458b,.26,.55*scale,-delta.x*.8,.12-delta.y,-delta.z*.8,-.2,.18,0,0,.58);
      const a=time*16;tmp.set(pos.x+Math.cos(a)*.22*scale,pos.y+Math.sin(a)*.22*scale,pos.z);
      emit(tmp,color,.22,.30*scale,-delta.x,-delta.y,-delta.z,0,-.12,0,1,.88);
    }else if(style==='dragon'){
      const a=time*19,r=.20*scale;tmp.set(pos.x+Math.cos(a)*r,pos.y+Math.sin(a)*r,pos.z);
      emit(tmp,color,.24,.35*scale,-delta.x*1.8,-delta.y*1.8,-delta.z*1.8,0,-.18,1,1,.94,2);
      emit(pos,0xc8f2ff,.16,.28*scale,-delta.x,-delta.y,-delta.z,0,.05,0,1,.82);
    }else trail(pos,color,.12*scale);
  }
  function breath(from,to,color=0xff963c,width=.8){
    if(time-lastBreath<1/32)return;lastBreath=time;delta.subVectors(to,from);const distance=Math.min(9,delta.length());if(distance<.01)return;delta.normalize();
    colorValue.set(color);const warm=colorValue.r>colorValue.b*1.3,core=warm?0xffdf7e:0xd7edff;
    const count=quality==='low'?4:6;
    for(let i=0;i<count;i++){
      const t=(i+.3)/count,r=width*t,a=Math.random()*TAU;tmp.copy(from).addScaledVector(delta,distance*t);
      tmp.x-=delta.z*Math.cos(a)*r*.4;tmp.z+=delta.x*Math.cos(a)*r*.4;tmp.y+=Math.sin(a)*r*.4;
      emit(tmp,i%3?color:core,.22+t*.17,.35+width*t,delta.x*(5+t*3),delta.y*(5+t*3)+.4,delta.z*(5+t*3),-.4,.22,0,1,.68);
      if(i%2===0)emit(tmp,warm?0xffce63:core,.3,.12,delta.x*6+(Math.random()-.5),delta.y*6+.8,delta.z*6+(Math.random()-.5),0,-.05,1,1,.88,2);
    }
    tmp.copy(from).addScaledVector(delta,distance*.45);pulseLight(tmp,color,2.2,9,.14);
  }
  function captureSwirl(pos,progress=0){
    if(time-lastSwirl<1/32)return;lastSwirl=time;const p=clamp(progress,0,1),radius=1.1*(1-p)+.20;
    for(let i=0;i<4;i++){const a=time*10+i*TAU/4;tmp.set(pos.x+Math.cos(a)*radius,pos.y+Math.sin(a*1.4)*radius*.42,pos.z+Math.sin(a)*radius);emit(tmp,i%2===0?0x67e4ff:0xffde84,.34,.27,0,0,0,0,-.16,i%2===0?0:5,1,.92,2.5);}
    if(time-lastSwirlRing>.20){lastSwirlRing=time;const e=spawn('arc',pos,0x7ceaff,.34,{size:radius*.95,growth:-radius*.28,opacity:.58,rotation:[.45,time*2.2,.4],spin:3.4});if(e)e.billboard=false;}
  }
  /** Palworld-style holographic capture absorption helix pulling Pal essence into the levitating Sphere. */
  function captureVortex(from,to,progress=0){
    captureSwirl(to,progress);
    if(from&&to){
      beam(from,to,0x7ef2ff,.18,.045*(1-progress*.5));
      const p=clamp(progress,0,1);
      for(let i=0;i<3;i++){
        const f=(i+1)/4;
        tmp.set(from.x+(to.x-from.x)*f,from.y+(to.y-from.y)*f,from.z+(to.z-from.z)*f);
        const a=time*14+i*2.1,r=(.48*(1-p)+.08);
        tmp.x+=Math.cos(a)*r;tmp.z+=Math.sin(a)*r;
        emit(tmp,i===1?0xffe084:0x6de8ff,.24,.24,(to.x-tmp.x)*3.5,(to.y-tmp.y)*3.5,(to.z-tmp.z)*3.5,0,-.12,5,1,.9,3);
      }
      pulseLight(to,0x63e8ff,2.6+p*1.6,12,.16);
    }
  }
  /** Escalating Pal Sphere wobble pulse (stage 0 -> cyan-gold, stage 1 -> bright gold lock). */
  function capturePulse(pos,stage=0){
    const s=stage>0?1.22:1;
    const primary=stage>0?0xffdc72:0x6be8ff,secondary=stage>0?0x92f8ff:0xffcf6e;
    flash(pos,primary,1.65*s,.18);
    ring(pos,primary,1.05*s,.46,false);
    ring(pos,secondary,1.4*s,.52,true);
    pulseLight(pos,primary,3.0*s,12,.26);
    const n=quality==='low'?5:10;
    for(let i=0;i<n;i++){
      const a=i/n*TAU;
      emit(pos,i%2?primary:secondary,.44,.22*s,Math.cos(a)*1.8*s,1.1+Math.random()*1.2,Math.sin(a)*1.8*s,1.4,-.1,5,1,.95,2.4);
    }
  }
  function captureSuccess(pos,scale=1){
    burst('success',pos,0x91fff2,scale);
  }
  /** Pal Summon holographic beam + ground sigil + ascending light motes. */
  function summonBeam(from,to,color=0x70f7ff){
    const col=color||0x70f7ff;
    if(from&&to)beam(from,to,col,.36,.042);
    const target=to||from;if(!target)return;
    tmp.set(target.x,target.y+.08,target.z);
    tmp2.set(target.x,target.y+2.6,target.z);
    beam(tmp,tmp2,col,.44,.065);
    flash(target,0xe2fcff,2.4,.22);
    ring(tmp,col,1.45,.52,true);
    ring(target,0xfff2c2,1.1,.42,false);
    pulseLight(target,col,3.8,13,.38);
    const n=quality==='low'?6:12;
    for(let i=0;i<n;i++){
      const a=i/n*TAU,r=.45+Math.random()*.45;
      tmp.set(target.x+Math.cos(a)*r,target.y+.15,target.z+Math.sin(a)*r);
      emit(tmp,i%3===0?0xfff1b8:col,.58,.24,Math.cos(a)*.4,2.2+Math.random()*1.4,Math.sin(a)*.4,0,-.12,5,1,.95,2);
    }
  }
  /** Explorer level-up golden rising spiral & twin rings. */
  function levelUp(pos){
    tmp.set(pos.x,pos.y+.12,pos.z);
    tmp2.set(pos.x,pos.y+3.8,pos.z);
    beam(tmp,tmp2,0xffe488,.62,.10);
    flash(tmp2,0xfff4c2,2.6,.30);
    ring(tmp,0xffd76b,1.9,.65,true);
    tmp.set(pos.x,pos.y+1.2,pos.z);
    ring(tmp,0x8ef7ff,1.5,.58,true);
    pulseLight(tmp,0xffdb73,4.8,16,.55);
    const n=quality==='low'?10:20;
    for(let i=0;i<n;i++){
      const a=i/n*TAU*2,r=.75;
      tmp.set(pos.x+Math.cos(a)*r,pos.y+.15+(i/n)*1.6,pos.z+Math.sin(a)*r);
      emit(tmp,i%3===0?0x94f6ff:0xffe280,.78,.28,Math.cos(a)*.5,1.8+Math.random()*1.1,Math.sin(a)*.5,0,-.12,5,1,1,2.6);
    }
  }
  /** Alpha Boss ambient frost-violet sanctum aura (rate-limited). */
  function bossAura(pos,radius=2.6){
    if(time-lastBossAura<.16)return;lastBossAura=time;
    const n=quality==='low'?2:4;
    for(let i=0;i<n;i++){
      const a=Math.random()*TAU,r=radius*(.55+Math.random()*.55);
      tmp.set(pos.x+Math.cos(a)*r,pos.y+.12,pos.z+Math.sin(a)*r);
      emit(tmp,i%2===0?0xa6e8ff:0xcfa0ff,.85,.34,(Math.random()-.5)*.25,.75+Math.random()*.55,(Math.random()-.5)*.25,-.1,-.08,i%2===0?4:5,1,.65,1.4);
    }
  }
  /** Dodge roll wind slipstream rings & dust kick. */
  function dodgeStreak(pos,dir=FORWARD){
    delta.copy(dir);if(delta.lengthSq()<.0001)delta.copy(FORWARD);delta.normalize();
    tmp.set(pos.x,pos.y+.65,pos.z);
    q.setFromUnitVectors(FORWARD,delta);
    spawn('ring',tmp,0xd8f8ff,.24,{size:.35,growth:.75,opacity:.55,quaternion:q});
    for(let i=0;i<5;i++){
      tmp.set(pos.x+(Math.random()-.5)*.6,pos.y+.25+Math.random()*.6,pos.z+(Math.random()-.5)*.6);
      emit(tmp,0xe9fbff,.30,.24,-delta.x*2.4,.2,-delta.z*2.4,0,-.1,0,1,.55);
    }
    dust(pos,1.3);
  }
  /** Work station task-colored sparks (watering, planting, gathering, lumbering, mining, kindling, transport). */
  function workSpark(pos,task='work'){
    const map={
      watering:{col:0x6ae2ff,k:2,g:3.0},
      planting:{col:0x96eb68,k:3,g:1.2},
      gathering:{col:0xffdc7d,k:5,g:.8},
      lumbering:{col:0xc89a64,k:4,g:4.0},
      mining:{col:0x8ce8ff,k:4,g:3.6},
      kindling:{col:0xff9c38,k:1,g:-.4},
      transport:{col:0x8cf4c8,k:5,g:.4},
    };
    const cfg=map[task]||{col:0x9ef0df,k:5,g:.8};
    const n=quality==='low'?3:6;
    for(let i=0;i<n;i++){
      const a=Math.random()*TAU,v=.6+Math.random()*1.4;
      emit(pos,cfg.col,.42,.20,Math.cos(a)*v,1.0+Math.random()*1.1,Math.sin(a)*v,cfg.g,-.08,cfg.k,1,.88,2.5);
    }
  }
  /** Super-effective weakpoint critical hit star-burst. */
  function critSpark(pos,color=0xffc857){
    flash(pos,0xfff3c4,2.2,.18);
    ring(pos,color,1.35,.34,false);
    pulseLight(pos,color,3.5,11,.20);
    const n=quality==='low'?5:10;
    for(let i=0;i<n;i++){
      const a=i/n*TAU,v=2.2+Math.random()*2.0;
      emit(pos,i%2?0xfff6cf:color,.38,.26,Math.cos(a)*v,Math.sin(a)*v*.7+.8,Math.sin(a*1.3)*1.8,1.5,-.12,5,1,1,3);
    }
  }

  function telegraph(pos,radius=2.5,duration=.7){const e=spawn('ring',pos,0x87d9ff,duration,{size:radius,opacity:.55,rotation:[-Math.PI/2,0,0]});if(e)e.telegraph=true;return e;}
  function dust(pos,strength=1){for(let i=0;i<3;i++)emit(pos,0xc6bca0,.42,.42*strength,(Math.random()-.5)*.8,.25,(Math.random()-.5)*.8,-.1,.6,6,0,.18);}
  /** pos is the actor's foot position; actorHeight optionally aligns FX to its head. */
  function status(pos,type,now=time,actorHeight=1.05){
    const height=clamp(Number(actorHeight)||1.05,.25,6),bodyScale=height/1.05,spread=clamp(Math.sqrt(bodyScale),.6,1.65);
    const key=`${type}:${Math.floor(pos.x*1.4)}:${Math.floor(pos.z*1.4)}`,interval=type==='freeze'||type==='slow'?.30:type==='shock'?.18:.10;
    if(now-(statusTicks.get(key)??-1e9)<interval)return;statusTicks.set(key,now);if(statusTicks.size>64){for(const[k,t]of statusTicks)if(now-t>1)statusTicks.delete(k);if(statusTicks.size>96)statusTicks.clear();}
    if(type==='freeze'){
      tmp.set(pos.x,pos.y+.05,pos.z);frost(tmp,.80*spread,.5);
      for(let i=0;i<3;i++){const a=now*2+i*TAU/3;tmp.set(pos.x+Math.cos(a)*.42*spread,pos.y+(.35+i*.27)*bodyScale,pos.z+Math.sin(a)*.42*spread);emit(tmp,0xb7f0ff,.44,.38*spread,0,.05,0,0,-.15,4,1,.6,.3);}
    }else if(type==='burn'){
      for(let i=0;i<3;i++){tmp.set(pos.x+(Math.random()-.5)*.6*spread,pos.y+(.25+Math.random()*.55)*bodyScale,pos.z+(Math.random()-.5)*.6*spread);emit(tmp,i?0xff9b3d:0xffd37b,.38,.32*spread,0,(.7+Math.random()*.6)*spread,0,-.3,.18,0,1,.67);}
    }else if(type==='poison'){
      tmp.set(pos.x+(Math.random()-.5)*.5*spread,pos.y+.5*bodyScale,pos.z+(Math.random()-.5)*.5*spread);emit(tmp,0xac75cf,.52,.45*spread,0,.45,0,-.15,.25,0,1,.35);
    }else if(type==='wet'||type==='water'){
      tmp.set(pos.x+(Math.random()-.5)*.5*spread,pos.y+.9*bodyScale,pos.z+(Math.random()-.5)*.5*spread);emit(tmp,0x84dcff,.4,.15*spread,0,-.6,0,2,-.04,2,1,.65);
    }else if(type==='shock'||type==='electrify'){
      for(let i=0;i<3;i++){const a=now*11+i*TAU/3;tmp.set(pos.x+Math.cos(a)*.35*spread,pos.y+(.32+i*.25)*bodyScale,pos.z+Math.sin(a)*.35*spread);emit(tmp,i?0xffe567:0xfffbda,.18,.45*spread,0,.08,0,0,-.15,7,1,.9,2);}
    }else if(type==='slow'||type==='muddy'){
      tmp.set(pos.x,pos.y+.04,pos.z);const e=ring(tmp,0x927555,.64*spread,.42,true);if(e){e.mesh.material.blending=THREE.NormalBlending;e.opacity=.26;e.growth=.12;}
      for(let i=0;i<2;i++){const a=now*2+i*Math.PI;tmp.set(pos.x+Math.cos(a)*.3*spread,pos.y+.1,pos.z+Math.sin(a)*.3*spread);emit(tmp,0xb69b74,.42,.25*spread,0,.04,0,.5,.15,6,0,.3);}
    }else if(type==='blind'||type==='darkness'){
      const a=now*5;tmp.set(pos.x+Math.cos(a)*.3*spread,pos.y+height,pos.z+Math.sin(a)*.3*spread);
      emit(tmp,0x24172e,.38,.42*spread,0,.02,0,0,.12,0,0,.7);emit(tmp,0xa46cd5,.3,.13*spread,0,.12,0,0,-.05,1,1,.65);
    }
  }
  function update(dt,camera){
    dt=Math.max(0,Math.min(Number(dt)||0,.12));time+=dt;
    if(typeof window!=='undefined')viewport.value=Math.max(1,window.innerHeight*Math.min(window.devicePixelRatio||1,2));
    if(lightLife>0){
      lightAge+=dt;
      if(lightAge>=lightLife){impactLight.intensity=0;lightLife=0;lightPeak=0;}
      else impactLight.intensity=lightPeak*Math.pow(1-lightAge/lightLife,1.8);
    }
    for(let n=activeCount-1;n>=0;n--){const i=active[n],j=i*3;age[i]+=dt;const t=age[i]/life[i];
      if(t>=1){A[i]=0;S[i]=0;free[freeCount++]=i;active[n]=active[--activeCount];continue;}
      V[j+1]-=gravity[i]*dt;P[j]+=V[j]*dt;P[j+1]+=V[j+1]*dt;P[j+2]+=V[j+2]*dt;S[i]=Math.max(.001,size[i]+growth[i]*t);A[i]=opacity[i]*Math.pow(1-t,.72);R[i]+=spin[i]*dt;
    }
    for(const name of['position','aSize','aAlpha','aRotation'])attributes[name].needsUpdate=true;
    if(colorsDirty){for(const name of['aColor','aKind','aBlend'])attributes[name].needsUpdate=true;colorsDirty=false;}
    for(let i=items.length-1;i>=0;i--){const e=items[i];e.age+=dt;const t=clamp(e.age/e.life,0,1);
      if(t>=1){e.mesh.visible=false;(e.sprite?freeSprites:freeMeshes).push(e);items[i]=items[items.length-1];items.pop();continue;}
      e.velocity.y-=e.gravity*dt;e.mesh.position.addScaledVector(e.velocity,dt);e.mesh.position.y=Math.max(e.floor,e.mesh.position.y);
      e.mesh.material.opacity=e.opacity*(e.telegraph?.35+.65*Math.abs(Math.sin(t*Math.PI*5)):Math.pow(1-t,.7));
      if(e.beamLength)e.mesh.scale.set(e.width*(1-t*.75),e.beamLength,e.width*(1-t*.75));else e.mesh.scale.copy(e.aspect).multiplyScalar(Math.max(.001,e.size+e.growth*t));
      if(e.billboard&&camera)e.mesh.quaternion.copy(camera.quaternion);else e.mesh.rotation.z+=e.spin*dt;
    }
  }
  function clear(){
    for(const e of items){e.mesh.visible=false;(e.sprite?freeSprites:freeMeshes).push(e);}items.length=0;
    for(let n=0;n<activeCount;n++){const i=active[n];A[i]=0;S[i]=0;free[freeCount++]=i;}activeCount=0;attributes.aAlpha.needsUpdate=true;attributes.aSize.needsUpdate=true;statusTicks.clear();lastSwirl=lastSwirlRing=lastBreath=lastBossAura=-10;
    impactLight.intensity=0;lightAge=lightLife=lightPeak=0;
  }
  return{
    burst,flash,ring,trail,slash,beam,lightning,captureSwirl,captureVortex,capturePulse,captureSuccess,
    summonBeam,levelUp,bossAura,dodgeStreak,workSpark,critSpark,telegraph,dust,projectile,breath,status,frost,
    pulseLight,update,clear,setQuality:q=>{quality=q;},
    get count(){return activeCount+items.length;},
    get capacity(){return limit;},
    get lightIntensity(){return impactLight.intensity;},
  };
}
