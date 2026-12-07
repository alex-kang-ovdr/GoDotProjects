import { createPlayerSprite, createPlayerPose, PLAYER_FLIP_LIFT, createEnemySprite, createBossSprite } from './arcade-sprites.js';
import { createTerrain, createCloudLayer } from './arcade-terrain.js';
import { drawBossMechanisms, drawEnemyTurret } from './arcade-boss-art.js';

const TILE=960;
export const PLANE_COLORS={p38:'#a9ccff',f5u:'#3798f8',ta152:'#a0b93e',ki84:'#e2e6df',j7w:'#12b894',mosquito:'#dcbf8d'};
const themes=['ocean','harbor','alpine','desert','fleet','sky','fortress','core'];
const rect=(c,color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));};
function disk(c,color,x,y,rx,ry=rx){c.fillStyle=color;for(let yy=-Math.floor(ry);yy<=Math.floor(ry);yy++){const xx=Math.floor(rx*Math.sqrt(Math.max(0,1-yy*yy/(ry*ry))));c.fillRect(Math.round(x)-xx,Math.round(y)+yy,xx*2+1,1);}}
function silhouette(source,color){const s=document.createElement('canvas');s.width=source.width;s.height=source.height;const c=s.getContext('2d');c.drawImage(source,0,0);c.globalCompositeOperation='source-in';c.fillStyle=color;c.fillRect(0,0,s.width,s.height);return s;}
function asset(sprite){return {sprite,shadow:silhouette(sprite,'#010502'),flash:silhouette(sprite,'#ffffff')};}
function cacheAsset(cache,key,value,limit){
  // Debug size/pose changes must not retain unbounded Canvas backing stores.
  if(cache.size>=limit&&!cache.has(key))cache.delete(cache.keys().next().value);
  cache.set(key,value);
}
function scaledSprite(source,size){
  const s=document.createElement('canvas');s.width=size;s.height=size;
  const c=s.getContext('2d');c.imageSmoothingEnabled=false;c.drawImage(source,0,0,size,size);return s;
}
function rotatedSprite(source,step){
  if(step===0)return source;
  const angle=step*Math.PI/32,co=Math.cos(angle),si=Math.sin(angle),w=source.width,h=source.height;
  const s=document.createElement('canvas');s.width=Math.ceil(Math.abs(w*co)+Math.abs(h*si))+2;s.height=Math.ceil(Math.abs(w*si)+Math.abs(h*co))+2;
  const c=s.getContext('2d'),src=source.getContext('2d').getImageData(0,0,w,h).data,out=c.createImageData(s.width,s.height),a=out.data;
  for(let y=0;y<s.height;y++)for(let x=0;x<s.width;x++){
    const dx=x+.5-s.width/2,dy=y+.5-s.height/2,sx=Math.floor(dx*co+dy*si+w/2),sy=Math.floor(-dx*si+dy*co+h/2);
    if(sx<0||sy<0||sx>=w||sy>=h)continue;
    const q=(sy*w+sx)*4,k=(y*s.width+x)*4;if(!src[q+3])continue;
    a[k]=src[q];a[k+1]=src[q+1];a[k+2]=src[q+2];a[k+3]=src[q+3];
  }
  c.putImageData(out,0,0);return s;
}

export class ArcadeArt {
  constructor(){
    this.planes={};this.enemies={};this.terrain={};this.clouds=createCloudLayer();this.planeFrames=new Map();this.enemyFrames=new Map();this.mechanismLayers=new Map();
    for(const id of Object.keys(PLANE_COLORS))this.planes[id]=asset(createPlayerSprite(id));
    for(const id of ['scout','fighter','heavy','carrier','tank','boat'])this.enemies[id]=asset(createEnemySprite(id,{dynamicTurret:true}));
    for(let i=0;i<8;i++){this.enemies['boss'+i]=asset(createBossSprite(i));this.enemies['boss'+i+'damaged']=asset(createBossSprite(i,1));}
  }
  background(ctx,theme='ocean',scroll=0,time=0){
    if(!themes.includes(theme))theme='ocean';
    if(!this.terrain[theme])this.terrain[theme]=createTerrain(theme,themes.indexOf(theme));
    const sy=((Math.floor(scroll)%TILE)+TILE)%TILE;ctx.imageSmoothingEnabled=false;
    ctx.drawImage(this.terrain[theme],0,sy-TILE);ctx.drawImage(this.terrain[theme],0,sy);
    if(theme==='sky'||theme==='alpine'){
      const cy=((Math.floor(scroll*.68+time*1.5)%640)+640)%640;
      ctx.globalAlpha=theme==='sky'?.8:.15;ctx.drawImage(this.clouds,0,cy-640);ctx.drawImage(this.clouds,0,cy);ctx.globalAlpha=1;
    }
  }
  plane(ctx,id,x,y,{scale=1,bank=0,shadow=true,time=0,flip=null}={}){
    if(!this.planes[id])id='p38';
    const size=Math.max(1,Math.round(42*scale)),pose=Math.abs(bank)<.13?0:Math.sign(bank)*(Math.abs(bank)>.58?2:1);
    const phase=((Math.floor(time*30)%4)+4)%4,flipFrame=flip===null?-1:Math.max(0,Math.min(11,Math.floor(flip*12)));
    const key=`${id}:${size}:${pose}:${phase}:${flipFrame}`;
    if(!this.planeFrames.has(key)){
      const sprite=createPlayerPose(this.planes[id].sprite,id,pose,phase,flipFrame);
      cacheAsset(this.planeFrames,key,asset(scaledSprite(sprite,size)),384);
    }
    const a=this.planeFrames.get(key),left=Math.round(x)-Math.floor(size/2),top=Math.round(y+(flipFrame<0?0:PLAYER_FLIP_LIFT[flipFrame]))-Math.floor(size/2);
    ctx.save();ctx.imageSmoothingEnabled=false;
    if(shadow){ctx.save();ctx.globalAlpha*=.68;ctx.drawImage(a.shadow,left+Math.round(7*scale),top+Math.round(12*scale));ctx.restore();}
    ctx.drawImage(a.sprite,left,top);ctx.restore();
  }
  enemy(ctx,type,x,y,{angle=0,phase=0,time=0,flash=0,turrets,transition=0,wreck=false,turretAngle=Math.PI/2,turretRecoil=0,turretFlash=0,recoil=0,muzzle=0}={}){
    const boss=type.startsWith('boss'),kind=boss&&phase>0?type+'damaged':type,step=((Math.round(angle/(Math.PI/32))%64)+64)%64,key=`${kind}:${step}`;
    if(!this.enemyFrames.has(key))cacheAsset(this.enemyFrames,key,asset(rotatedSprite((this.enemies[kind]||this.enemies.fighter).sprite,step)),256);
    const a=this.enemyFrames.get(key),s=a.sprite,dx=-Math.floor(s.width/2),dy=-Math.floor(s.height/2);
    ctx.save();ctx.translate(Math.round(x),Math.round(y));ctx.imageSmoothingEnabled=false;
    if(type!=='tank'){ctx.save();ctx.globalAlpha*=boss?.8:.7;ctx.drawImage(a.shadow,dx+7,dy+11);ctx.restore();}
    ctx.drawImage(s,dx,dy);
    if(flash>0&&Math.floor(time*60)%3===0){ctx.save();ctx.globalAlpha*=.82;ctx.drawImage(a.flash,dx,dy);ctx.restore();}
    if(boss||type==='tank'||type==='boat'){
      // Guns use the same world aim as their emitted bullets. The mechanisms
      // share the body's nearest-pixel rotation, preserving binary alpha even
      // when a boat turns or the flying boss banks.
      const rotation=step*Math.PI/32,drawMechanisms=c=>boss?
        drawBossMechanisms(c,Number(type.slice(4)),{time,phase,transition,wreck,turrets:turrets?.map(t=>({...t,angle:(t.angle??Math.PI/2)-rotation}))}):
        drawEnemyTurret(c,type,{angle:turretAngle-rotation,recoil:turretRecoil||recoil,flash:turretFlash||muzzle});
      if(step===0)drawMechanisms(ctx);
      else{
        let layer=this.mechanismLayers.get(type);
        if(!layer){const source=(this.enemies[kind]||this.enemies.fighter).sprite;layer=document.createElement('canvas');layer.width=source.width;layer.height=source.height;this.mechanismLayers.set(type,layer);}
        const lc=layer.getContext('2d');lc.setTransform(1,0,0,1,0,0);lc.clearRect(0,0,layer.width,layer.height);lc.translate(layer.width/2,layer.height/2);drawMechanisms(lc);
        const rotated=rotatedSprite(layer,step);ctx.drawImage(rotated,-Math.floor(rotated.width/2),-Math.floor(rotated.height/2));
      }
    }
    ctx.restore();
  }
}
