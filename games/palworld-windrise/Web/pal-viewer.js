import * as THREE from './vendor/three.module.js';
import {createPal,animatePal,disposePal} from './models.js';
import {createEffects} from './effects.js';
import {getPalSkill} from './pal-skills.js';

// One reusable preview context; only the selected model is resident here.
export function createPalViewer(Renderer=THREE.WebGLRenderer){
  let renderer;
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(38,1,.05,120);
  const ambient=new THREE.HemisphereLight(0xe0f7ff,0x34494a,2.3),key=new THREE.DirectionalLight(0xfff0da,3.2),rim=new THREE.DirectionalLight(0x85dcff,1.6);
  key.position.set(-3,6,5);rim.position.set(4,3,-3);scene.add(ambient,key,rim);
  const ground=new THREE.Mesh(new THREE.CircleGeometry(2.2,64),new THREE.MeshStandardMaterial({color:0x233e4d,roughness:.98}));ground.rotation.x=-Math.PI/2;ground.position.y=-.018;scene.add(ground);
  const fx=createEffects(scene,{limit:80,quality:'balanced'});
  let model=null,pal=null,container=null,time=0,motion='idle',auto=true,rotation=.44,lastCast=-1,radius=1;
  function resize(){if(!renderer||!container)return;const width=container.clientWidth||340,height=container.clientHeight||340;renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();}
  const observer=new ResizeObserver(resize);
  function clear(){if(model)disposePal(model);model=null;pal=null;container=null;observer.disconnect();fx.clear();}
  function show(element,species){
    clear();container=element;pal=species;time=0;motion='idle';lastCast=-1;auto=true;rotation=.44;
    try{
      if(!renderer){renderer=new Renderer({antialias:true,alpha:true,powerPreference:'low-power'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.setClearColor?.(0,0);renderer.domElement.setAttribute('aria-label','선택한 팰의 3D 모션');}
      container.innerHTML='';container.appendChild(renderer.domElement);model=createPal(pal.id);scene.add(model);animatePal(model,0,0,false,{});model.updateMatrixWorld(true);
      const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3());radius=Math.max(size.x,size.y,size.z,.6)*.55;
      model.position.y+=Math.max(0,-bounds.min.y);const centerY=bounds.min.y+model.position.y+size.y*.5;camera.position.set(radius*1.15,centerY+radius*.4,radius*3.6);camera.lookAt(0,centerY,0);ground.scale.setScalar(Math.max(.7,radius*.8));
      resize();observer.observe(container);return api;
    }catch(error){container.innerHTML='<div class="pal-preview-unavailable">3D 미리보기에 WebGL이 필요합니다.</div>';return api;}
  }
  function update(dt){
    if(!container||!model||!renderer)return;time+=Math.min(dt,.05);if(auto)rotation+=dt*.35;
    model.rotation.y=rotation;const cycle=Math.floor(time/1.65),phase=time/1.65%1;
    animatePal(model,time,motion==='walk'?2.2:0,motion==='attack',{attackPhase:motion==='attack'?phase:undefined,hit:motion==='hit'?Math.max(0,1-(time%1.2)/.22):0,carry:motion==='carry'});
    if(motion==='attack'&&phase>=.38&&cycle!==lastCast){lastCast=cycle;const skill=getPalSkill(pal.id),from=model.position.clone().add(new THREE.Vector3(Math.sin(rotation)*radius*.2,model.userData.aimHeight||radius,Math.cos(rotation)*radius*.2)),direction=new THREE.Vector3(Math.sin(rotation),0,Math.cos(rotation));if(skill.style==='breath')fx.breath(from,from.clone().addScaledVector(direction,Math.min(2.2,radius*2)),skill.color,.65);else{fx.burst(skill.style,from,skill.color,.65);fx.projectile(skill.style,from.clone().addScaledVector(direction,.5),direction,skill.color,.8);}}
    fx.update(dt,camera);renderer.render(scene,camera);
  }
  const api={show,update,clear,setMotion(value){motion=value;time=0;lastCast=-1;},setRotation(degrees){rotation=degrees*Math.PI/180;auto=false;},setAutoRotate(value){auto=value;}};
  return api;
}
