import {MotionSource,sampleAction} from './motion-runtime.js';
const IDS=['kyo','iori','terry','mai','leona','ryo'];
const ROOT=new URL('./assets/restored/',import.meta.url);
async function getJSON(path){const r=await fetch(new URL(path,ROOT));if(!r.ok)throw new Error(`Resource ${path}: ${r.status}`);return r.json();}
function loadImage(path){return new Promise((resolve,reject)=>{const img=new Image();img.decoding='async';img.onload=()=>resolve(img);img.onerror=()=>reject(new Error(`Image ${path}`));img.src=new URL(path,ROOT).href;});}

export class SpriteBank {
  constructor(){
    this.data={};this.pages=new Map();this.pending=new Map();this.portraits={};this.smallPortraits={};this.stages={};this.stageDefs={};this.maps={};this.progress=0;this.loaded=false;
    this.motionSource=new MotionSource(this.data,this.maps);
    this.ready=this.load();
  }
  async load(){
    const [maps,stages]=await Promise.all([getJSON('motion-map.json'),getJSON('stages.json')]);
    this.maps=maps.characters||maps;this.motionSource.maps=this.maps;this.stageDefs=stages.stages||stages;
    await Promise.all(IDS.map(async id=>{
      const [data,portrait,small]=await Promise.all([getJSON(`${id}.json`),loadImage(`${id}-portrait.png`),loadImage(`${id}-portrait-small.png`)]);
      this.data[id]=data;this.portraits[id]=portrait;this.smallPortraits[id]=small;this.progress++;
    }));
    await Promise.all(Object.entries(this.stageDefs).map(async([id,s])=>{this.stages[id]=await loadImage(s.image);}));
    await this.ensureFighters(['kyo','iori']);this.loaded=true;return this;
  }
  async ensureFighter(id){
    if(this.pages.has(id))return;
    if(this.pending.has(id))return this.pending.get(id);
    const data=this.data[id];if(!data)throw new Error(`Missing fighter ${id}`);
    const promise=Promise.all(data.atlases.map(file=>loadImage(file))).then(imgs=>{this.pages.set(id,imgs);this.pending.delete(id);}).catch(e=>{this.pending.delete(id);throw e;});
    this.pending.set(id,promise);return promise;
  }
  async ensureFighters(ids){
    const active=[...new Set(ids)];this.activeIds=new Set(active);await Promise.all(active.map(id=>this.ensureFighter(id)));
    // Only two combatants need full decoded texture pages. Portraits stay resident.
    for(const id of this.pages.keys())if(!this.activeIds.has(id))this.pages.delete(id);
  }
  drawCel(ctx,id,frame,footX,footY,facing=1,alpha=1){
    if(frame.blank)return true;
    if(frame.layers)for(const layer of frame.layers)this.drawCel(ctx,id,layer,footX,footY,facing,alpha);
    const sprite=this.data[id]?.sprites?.[frame.sprite],atlas=sprite&&this.pages.get(id)?.[sprite.page];
    if(!atlas||!sprite)return false;
    const flip=frame.flip||'';
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.globalAlpha*=alpha;
    ctx.translate(Math.round(footX),Math.round(footY));ctx.scale(facing===-1?-1:1,1);
    ctx.translate(Math.round(frame.x||0),Math.round(frame.y||0));
    if(flip.includes('H'))ctx.scale(-1,1);if(flip.includes('V'))ctx.scale(1,-1);
    if(frame.blend&&String(frame.blend).toLowerCase().startsWith('a'))ctx.globalCompositeOperation='lighter';
    ctx.drawImage(atlas,sprite.x,sprite.y,sprite.w,sprite.h,-sprite.ax,-sprite.ay,sprite.w,sprite.h);ctx.restore();return true;
  }
  drawFighter(ctx,f,footX,footY){
    const sample=this.motionSource.choose(f);
    if(!sample)return false;
    if(sample.frame.blank||!sample.sprite)return true;
    if(!this.pages.has(f.id))return true; // Loading overlay covers transitions; never swap back to surrogate art.
    if(f.maxMode&&f.state!=='ko'&&Math.floor((f.animationTick||0)/4)%2===0){
      ctx.save();ctx.globalAlpha=.22;this.drawCel(ctx,f.id,sample.frame,footX-f.facing*3,footY,f.facing);ctx.restore();
    }
    return this.drawCel(ctx,f.id,sample.frame,footX,footY,f.facing);
  }
  portrait(id,target){
    const img=this.portraits[id];if(!img)return false;
    const c=target.getContext('2d'),w=target.width,h=target.height;c.imageSmoothingEnabled=false;c.clearRect(0,0,w,h);c.fillStyle='#071631';c.fillRect(0,0,w,h);
    const scale=Math.min(w/img.width,h/img.height),dw=Math.round(img.width*scale),dh=Math.round(img.height*scale);
    c.drawImage(img,Math.floor((w-dw)/2),h-dh,dw,dh);return true;
  }
  drawHudPortrait(ctx,id,x,y,flip=false){
    const img=this.smallPortraits[id];if(!img)return false;
    const sw=Math.min(32,img.width),sh=Math.min(28,img.height);ctx.save();ctx.imageSmoothingEnabled=false;
    if(flip){ctx.translate(Math.round(x)+32,Math.round(y));ctx.scale(-1,1);x=0;y=0;}
    ctx.drawImage(img,0,0,sw,sh,Math.round(x)+(32-sw),Math.round(y)+(28-sh),sw,sh);ctx.restore();return true;
  }
  drawStage(ctx,id,tick){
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
  drawProjectile(ctx,p,tick){
    const m=this.motionSource.map(p.id),action=this.data[p.id]?.actions?.[String(m.projectile)],s=sampleAction(action,p.age||0,true);
    return s?this.drawCel(ctx,p.id,s.frame,p.x/2,187-p.y/2,p.face||1):false;
  }
}
