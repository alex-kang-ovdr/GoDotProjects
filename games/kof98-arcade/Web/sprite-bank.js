import {MotionSource,sampleAction} from './motion-runtime.js';
import {StageBank} from './stage-bank.js';
import {sampleProjectile} from './projectile-source.js';
import {samplePalFx,transformPalFxPixels} from './palette-runtime.js';
import {ROSTER} from './roster.js';
const CHARACTERS=Object.fromEntries(ROSTER.map(character=>[character.id,character]));
const ROOT=new URL('./assets/restored/',import.meta.url);
async function getJSON(path){const r=await fetch(new URL(path,ROOT));if(!r.ok)throw new Error(`Resource ${path}: ${r.status}`);return r.json();}
function loadImage(path){return new Promise((resolve,reject)=>{const img=new Image();img.decoding='async';img.onload=()=>resolve(img);img.onerror=()=>reject(new Error(`Image ${path}`));img.src=new URL(path,ROOT).href;});}
function subtractImage(ctx,image,sx,sy,sw,sh,dx,dy,dw,dh){
  const m=ctx.getTransform(),points=[[dx,dy],[dx+dw,dy],[dx,dy+dh],[dx+dw,dy+dh]].map(([x,y])=>[m.a*x+m.c*y+m.e,m.b*x+m.d*y+m.f]);
  const left=Math.max(0,Math.floor(Math.min(...points.map(p=>p[0])))),top=Math.max(0,Math.floor(Math.min(...points.map(p=>p[1]))));
  const width=Math.min(ctx.canvas.width,Math.ceil(Math.max(...points.map(p=>p[0]))))-left,height=Math.min(ctx.canvas.height,Math.ceil(Math.max(...points.map(p=>p[1]))))-top;
  if(width<=0||height<=0)return;
  const layer=document.createElement('canvas');layer.width=width;layer.height=height;const c=layer.getContext('2d');c.imageSmoothingEnabled=false;c.setTransform(m.a,m.b,m.c,m.d,m.e-left,m.f-top);c.drawImage(image,sx,sy,sw,sh,dx,dy,dw,dh);
  const src=c.getImageData(0,0,width,height).data,dest=ctx.getImageData(left,top,width,height),pixels=dest.data;
  for(let i=0;i<pixels.length;i+=4){const alpha=src[i+3]/255*ctx.globalAlpha;if(!alpha)continue;for(let n=0;n<3;n++)pixels[i+n]=Math.max(0,pixels[i+n]-src[i+n]*alpha);}
  ctx.putImageData(dest,left,top);
}

export class SpriteBank {
  constructor(){
    this.data={};this.profiles={};this.assetData=new Map();this.assetPages=new Map();this.runtimeData=new Map();this.runtimePending=new Map();this.pages=new Map();this.pending=new Map();this.portraitPending=new Map();this.portraits={};this.smallPortraits={};this.stages={};this.stageDefs={};this.maps={};this.progress=0;this.loaded=false;this.blendMasks=new Map();this.paletteCels=new Map();this.stageBank=new StageBank();
    this.motionSource=new MotionSource(this.data,this.maps);
    this.ready=this.load();
  }
  async load(){
    const [maps,stages,combat]=await Promise.all([getJSON('motion-map.json'),getJSON('stages.json'),getJSON('roster-combat.json')]);
    this.maps=maps.characters||maps;this.motionSource.maps=this.maps;this.stageDefs=stages.stages||stages;
    this.profiles=combat.characters||combat;
    for(const character of ROSTER)this.data[character.id]={id:character.id,combat:this.profiles[character.id]};
    const portraitIds=[...new Set(ROSTER.map(character=>character.portraitId||character.assetId||character.id))];
    const images=await Promise.all(portraitIds.map(async id=>[id,await loadImage(`${id}-portrait-small.png`)]));
    const portraits=Object.fromEntries(images);
    for(const character of ROSTER){this.smallPortraits[character.id]=portraits[character.portraitId||character.assetId||character.id];this.progress++;}
    await this.stageBank.ready;
    this.loaded=true;return this;
  }
  async ensureFighter(id){
    if(this.pages.has(id))return;
    const character=CHARACTERS[id];if(!character)throw new Error(`Unknown fighter ${id}`);
    const assetId=character.assetId||id,profile=this.profiles[id];
    if(profile?.runtimeFile&&!this.runtimeData.has(id)&&!this.runtimePending.has(id)){
      this.runtimePending.set(id,getJSON(profile.runtimeFile).then(runtime=>{if(!this.activeIds||this.activeIds.has(id))this.runtimeData.set(id,runtime);}).finally(()=>this.runtimePending.delete(id)));
    }
    if(!this.assetData.has(assetId)||!this.assetPages.has(assetId)){
      if(!this.pending.has(assetId)){
        const promise=(async()=>{
          const data=await getJSON(`${assetId}.json`);
          const pages=await Promise.all(data.atlases.map(file=>loadImage(file)));
          if(!this.activeIds||[...this.activeIds].some(activeId=>(CHARACTERS[activeId]?.assetId||activeId)===assetId)){this.assetData.set(assetId,data);this.assetPages.set(assetId,pages);}
        })().finally(()=>this.pending.delete(assetId));
        this.pending.set(assetId,promise);
      }
    }
    await Promise.all([this.pending.get(assetId),this.runtimePending.get(id)]);
    if(this.activeIds&&!this.activeIds.has(id)){this.releaseInactive();return;}
    // Forms can share their source pixels without sharing move definitions.
    this.data[id]={...this.assetData.get(assetId),id,assetId,combat:profile?{...profile,...this.runtimeData.get(id)}:undefined};
    this.pages.set(id,this.assetPages.get(assetId));
  }
  async ensureFighters(ids){
    const active=[...new Set(ids)];this.activeIds=new Set(active);this.releaseInactive();
    try{await Promise.all(active.map(id=>this.ensureFighter(id)));}finally{this.releaseInactive();}
  }
  releaseInactive(){
    // Retain only the current pair's AIR data and decoded atlases; small portraits
    // and compact physics/command profiles remain ready for team transitions.
    const activeAssets=new Set([...this.activeIds].map(id=>CHARACTERS[id]?.assetId||id));
    for(const id of this.pages.keys())if(!this.activeIds.has(id)){
      this.pages.delete(id);this.data[id]={id,combat:this.profiles[id]};
      for(const cache of [this.blendMasks,this.paletteCels])for(const key of cache.keys())if(key.startsWith(id+':'))cache.delete(key);
    }
    for(const assetId of this.assetPages.keys())if(!activeAssets.has(assetId)){this.assetPages.delete(assetId);this.assetData.delete(assetId);}
    for(const id of this.runtimeData.keys())if(!this.activeIds.has(id))this.runtimeData.delete(id);
  }
  async ensurePortrait(id){
    if(this.portraits[id])return this.portraits[id];
    const character=CHARACTERS[id];if(!character)return null;
    const portraitId=character.portraitId||character.assetId||id;
    if(!this.portraitPending.has(portraitId))this.portraitPending.set(portraitId,loadImage(`${portraitId}-portrait.png`));
    const image=await this.portraitPending.get(portraitId);this.portraits[id]=image;return image;
  }
  afterimageCel(id,frame,sprite,atlas,rule,index){
    const key=`${id}:${frame.sprite}:${index}:${JSON.stringify(rule)}`;
    if(this.paletteCels.has(key))return this.paletteCels.get(key);
    const cel=document.createElement('canvas');cel.width=sprite.w;cel.height=sprite.h;
    const ctx=cel.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.drawImage(atlas,sprite.x,sprite.y,sprite.w,sprite.h,0,0,sprite.w,sprite.h);
    const image=ctx.getImageData(0,0,sprite.w,sprite.h),pixels=image.data;
    const add=[...(rule.palBright??[30,30,30])],mul=[...(rule.palContrast??[120,120,220])],color=(rule.palColor??256)/256;
    for(let n=0;n<index;n++)for(let c=0;c<3;c++){add[c]+=(rule.palAdd??[10,10,25])[c];mul[c]=Math.trunc(mul[c]*(rule.palMul??[.65,.65,.75])[c]);}
    for(let p=0;p<pixels.length;p+=4){
      if(!pixels[p+3])continue;
      const gray=(pixels[p]+pixels[p+1]+pixels[p+2])/3;
      for(let c=0;c<3;c++){let value=gray*(1-color)+pixels[p+c]*color;if(rule.palInvert)value=255-value;pixels[p+c]=(value+add[c])*mul[c]/256+(rule.palPostBright?.[c]||0);}
    }
    ctx.putImageData(image,0,0);this.paletteCels.set(key,cel);while(this.paletteCels.size>384)this.paletteCels.delete(this.paletteCels.keys().next().value);return cel;
  }
  hitPaletteCel(id,frame,sprite,atlas,sample){
    const key=`${id}:hit:${frame.sprite}:${sample.key}`;
    if(this.paletteCels.has(key))return this.paletteCels.get(key);
    const cel=document.createElement('canvas');cel.width=sprite.w;cel.height=sprite.h;
    const ctx=cel.getContext('2d');ctx.imageSmoothingEnabled=false;
    ctx.drawImage(atlas,sprite.x,sprite.y,sprite.w,sprite.h,0,0,sprite.w,sprite.h);
    const image=ctx.getImageData(0,0,sprite.w,sprite.h);
    transformPalFxPixels(image.data,sample);ctx.putImageData(image,0,0);
    this.paletteCels.set(key,cel);
    while(this.paletteCels.size>384)this.paletteCels.delete(this.paletteCels.keys().next().value);
    return cel;
  }
  drawCel(ctx,id,frame,footX,footY,facing=1,alpha=1,options={}){
    if(frame.blank)return true;
    if(frame.layers)for(const layer of frame.layers)this.drawCel(ctx,id,layer,footX,footY,facing,alpha,options);
    const sprite=this.data[id]?.sprites?.[frame.sprite],atlas=sprite&&this.pages.get(id)?.[sprite.page];
    if(!atlas||!sprite)return false;
    const flip=frame.flip||'';
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.globalAlpha*=alpha;
    ctx.translate(Math.round(footX),Math.round(footY));ctx.scale(facing===-1?-1:1,1);
    if(options.scale){const scale=options.scale;ctx.scale(Array.isArray(scale)?scale[0]:scale,Array.isArray(scale)?scale[1]:scale);}
    ctx.translate(Math.round(frame.x||0),Math.round(frame.y||0));
    if(flip.includes('H'))ctx.scale(-1,1);if(flip.includes('V'))ctx.scale(1,-1);
    const blend=String(options.blend??frame.blend??'').toUpperCase();
    if(blend.startsWith('A')){
      const explicit=/^AS(\d+)D(\d+)$/.exec(blend);
      const source=explicit?Math.min(256,Number(explicit[1]))/256:1,dest=explicit?Math.min(256,Number(explicit[2]))/256:blend==='A1'?.5:1;
      if(dest<1){
        const key=`${id}:${frame.sprite}`;let mask=this.blendMasks.get(key);
        if(!mask){mask=document.createElement('canvas');mask.width=sprite.w;mask.height=sprite.h;const m=mask.getContext('2d');m.imageSmoothingEnabled=false;m.drawImage(atlas,sprite.x,sprite.y,sprite.w,sprite.h,0,0,sprite.w,sprite.h);m.globalCompositeOperation='source-in';m.fillStyle='#000';m.fillRect(0,0,sprite.w,sprite.h);this.blendMasks.set(key,mask);}
        const a=ctx.globalAlpha;ctx.globalAlpha=a*(1-dest);ctx.globalCompositeOperation='source-over';ctx.drawImage(mask,-sprite.ax,-sprite.ay);ctx.globalAlpha=a;
      }
      ctx.globalCompositeOperation='lighter';ctx.globalAlpha*=source;
    }
    let cel=null;
    if(options.hitPalette)cel=this.hitPaletteCel(id,frame,sprite,atlas,options.hitPalette);
    else if(options.palette)cel=this.afterimageCel(id,frame,sprite,atlas,options.palette,options.paletteIndex||0);
    if(blend==='S')subtractImage(ctx,cel||atlas,cel?0:sprite.x,cel?0:sprite.y,sprite.w,sprite.h,-sprite.ax,-sprite.ay,sprite.w,sprite.h);
    else if(cel)ctx.drawImage(cel,-sprite.ax,-sprite.ay);
    else ctx.drawImage(atlas,sprite.x,sprite.y,sprite.w,sprite.h,-sprite.ax,-sprite.ay,sprite.w,sprite.h);
    ctx.restore();return true;
  }
  drawFighter(ctx,f,footX,footY,effects=true){
    const sample=this.motionSource.choose(f);
    if(!sample)return false;
    if(sample.frame.blank||!sample.sprite)return true;
    if(!this.pages.has(f.id))return true; // Loading overlay covers transitions; never swap back to surrogate art.
    const hitPalette=effects&&f.palFx&&!f.palFx.delay?samplePalFx(f.palFx.profile,f.palFx.age):null;
    return this.drawCel(ctx,f.id,sample.frame,footX,footY,f.facing,1,{hitPalette});
  }
  portrait(id,target,{small=false}={}){
    const img=small?this.smallPortraits[id]:this.portraits[id]||this.smallPortraits[id];if(!img)return false;
    const c=target.getContext('2d'),w=target.width,h=target.height;c.imageSmoothingEnabled=false;c.clearRect(0,0,w,h);c.fillStyle='#071631';c.fillRect(0,0,w,h);
    const fit=Math.min(w/img.width,h/img.height),scale=fit>=1?Math.max(1,Math.floor(fit)):fit,dw=Math.round(img.width*scale),dh=Math.round(img.height*scale);
    c.drawImage(img,Math.floor((w-dw)/2),h-dh,dw,dh);return true;
  }
  drawHudPortrait(ctx,id,x,y,flip=false){
    const img=this.smallPortraits[id];if(!img)return false;
    const sw=Math.min(32,img.width),sh=Math.min(28,img.height);ctx.save();ctx.imageSmoothingEnabled=false;
    if(flip){ctx.translate(Math.round(x)+32,Math.round(y));ctx.scale(-1,1);x=0;y=0;}
    ctx.drawImage(img,0,0,sw,sh,Math.round(x)+(32-sw),Math.round(y)+(28-sh),sw,sh);ctx.restore();return true;
  }
  drawStage(ctx,id,tick,options={}){
    if(this.stageBank.draw(ctx,id,tick,options))return true;
    if(options.foreground)return false;
    const image=this.stages[id],def=this.stageDefs[id];if(!image||!def)return false;
    ctx.imageSmoothingEnabled=false;ctx.fillStyle=def.clear||'#101c26';ctx.fillRect(0,0,320,224);
    const x=Math.round(def.x??(320-image.width)/2),y=Math.round(187-(def.ground??220));
    ctx.drawImage(image,x,y);return true;
  }
  drawEffect(ctx,type,ownerId,x,y,tick,face=1){
    const map=this.motionSource.map(ownerId),key=type==='block'?map.guardSpark:map.hitSpark;
    const action=this.data[ownerId]?.actions?.[String(key)],sample=sampleAction(action,tick,false);
    return sample?this.drawCel(ctx,ownerId,sample.frame,x,y,face):false;
  }
  drawFx(ctx,arena,layer='front'){
    const fx=arena.fxData;if(!fx||arena.settings?.effects===false)return;
    for(const e of fx.active){
      if(e.layer!==layer)continue;
      const sample=fx.sample(e,arena);if(!sample)continue;
      const palette=e.sourceExplodId!==undefined&&!e.sourceOwnPal?arena.fighters[e.owner]?.palFx:null;
      const hitPalette=palette&&!palette.delay?samplePalFx(palette.profile,palette.age):null;
      if(e.kind==='screen')this.drawCel(ctx,e.id,sample.frame,0,0,1,1,{blend:e.blend,scale:e.scale,hitPalette});
      else this.drawCel(ctx,e.id,sample.frame,Math.round(sample.x/2),Math.round(187-sample.y/2),e.face,e.alpha??1,{blend:e.blend,scale:e.scale,hitPalette});
    }
  }
  drawAfterimages(ctx,arena){
    if(!arena.fxData||arena.settings?.effects===false)return;
    for(let side=0;side<2;side++)for(const ghost of arena.fxData.afterimages(side))
      this.drawCel(ctx,ghost.id,ghost.frame,Math.round(ghost.x/2),Math.round(187-ghost.y/2),ghost.face,1,{palette:ghost.rule,paletteIndex:ghost.paletteIndex,blend:ghost.rule.blend});
  }
  drawProjectile(ctx,p,tick){
    if(p.sourceFlight){const s=sampleProjectile(p,this.motionSource);if(s)this.drawCel(ctx,p.id,s.frame,p.x/2,187-p.y/2,p.face||1,1,{scale:s.scale});return true;}
    const m=this.motionSource.map(p.id),action=this.data[p.id]?.actions?.[String(m.projectile)],s=sampleAction(action,p.age||0,true);
    return s?this.drawCel(ctx,p.id,s.frame,p.x/2,187-p.y/2,p.face||1):false;
  }
}
