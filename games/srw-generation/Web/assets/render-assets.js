// Raster assets restored from the official SRW V character site.
// Original PNG/JPEG files are kept byte-for-byte. Crops, mirroring and effects
// happen only while rendering. Huckebein is explicitly a reconstructed asset.
import {MOTION_SPRITES,selectMotionFrame} from './motion-data.js';
import {ROSTER_RASTER_ASSETS,ROSTER_MECH_SPRITES,ROSTER_MAP_SPRITES,ROSTER_PILOT_ART} from './roster-art-data.js';
import {COMBAT_RASTER_ASSETS,COMBAT_PILOT_CUTINS,COMBAT_SOCKET_OVERRIDES} from './combat-art-data.js';
import {ROSTER_UNITS} from '../roster-data.js';
export {MOTION_SPRITES,MOTION_TRACKS,motionFamily} from './motion-data.js';

export const RASTER_ASSETS = Object.freeze({
  nu: { file:'official-nu.png', role:'mecha', provenance:'official', source:'https://srw-v.suparobo.jp/images/character/05/chara.png' },
  mazinger: { file:'official-mazinger.png', role:'mecha', provenance:'official', source:'https://srw-v.suparobo.jp/images/character/14/chara.png' },
  getter: { file:'official-getter.png', role:'mecha', provenance:'official', source:'https://srw-v.suparobo.jp/images/character/13/chara.png' },
  huckebein: { file:'reconstructed-huckebein.png', role:'mecha', provenance:'reconstructed', source:'Built-in ImageGen reconstruction using the official Huckebein design and Super Robot Wars V battle reference; not an extracted original animation frame.' },
  amuro: { file:'official-amuro-battle.jpg', role:'pilot', provenance:'official', source:'https://srw-v.suparobo.jp/images/character/05/ss/ss01_01.jpg' },
  koji: { file:'official-koji-battle.jpg', role:'pilot', provenance:'official', source:'https://srw-v.suparobo.jp/images/character/14/ss/ss01_01.jpg' },
  ryoma: { file:'official-ryoma-battle.jpg', role:'pilot', provenance:'official', source:'https://srw-v.suparobo.jp/images/character/13/ss/ss01_01.jpg' },
  velt: { file:'official-velt-battle.jpg', role:'pilot', provenance:'official', source:'https://blog.ja.playstation.com/tachyon/sites/7/2016/11/20161110-srwv-16-thum.jpg' },
  ryomaCutin: { file:'official-ryoma-cutin.jpg', role:'cutin', provenance:'official', source:'https://srw-v.suparobo.jp/images/character/13/ss/ss02_01.jpg' },
  bonusCharacters: { file:'official-bonus-characters.png', role:'pilot', provenance:'official', source:'https://srw-v.suparobo.jp/images/special/01/img_02.png' },
  motion_nu: {file:'motion-nu-v3.png',role:'motion',provenance:'reconstructed',source:'Six whole-sprite reconstructed poses using the official Nu Gundam artwork and battle reference.'},
  motion_getter: {file:'motion-getter-v3.png',role:'motion',provenance:'reconstructed',source:'Six whole-sprite reconstructed Shin Getter 1 poses; original lower-abdomen beam mechanism preserved.'},
  motion_mazinger: {file:'motion-mazinger-v3.png',role:'motion',provenance:'reconstructed',source:'Six whole-sprite reconstructed Mazinger Z poses using official character art.'},
  motion_huckebein: {file:'motion-huckebein-v3.png',role:'motion',provenance:'reconstructed',source:'Six whole-sprite reconstructed blue Huckebein poses using the existing reconstruction and official design references.'},
  enemyAtlas: {file:'reconstructed-enemies.png',role:'mecha',provenance:'reconstructed',source:'Raster reconstruction of the three existing project enemy designs; not extracted original game artwork.'},
  battlefields: {file:'reconstructed-battlefields.png',role:'background',provenance:'reconstructed',source:'Two painted battlefield reconstructions using official landscape references; not extracted original backgrounds.'},
  ...ROSTER_RASTER_ASSETS,
  ...COMBAT_RASTER_ASSETS,
});

// Anchors sit beneath the body's feet instead of at the picture's midpoint.
// This matters for Nu's rifle and Getter's wide axe silhouette.
export const MECH_SPRITES = Object.freeze({
  nu: {asset:'nu',crop:[0,0,676,654],anchor:[410,650],facing:-1,
    sockets:{muzzle:[18,492],chest:[361,374],abdomen:[365,430],hand:[267,412],head:[342,280],weapon:[18,492],backpack:[513,141],orb:[267,412],feet:[410,650]}},
  mazinger: {asset:'mazinger',crop:[0,0,814,485],anchor:[330,480],facing:-1,
    sockets:{muzzle:[319,244],chest:[319,244],abdomen:[324,298],hand:[405,67],head:[326,146],weapon:[405,67],backpack:[492,215],orb:[405,67],feet:[330,480]}},
  getter: {asset:'getter',crop:[0,0,866,536],anchor:[568,530],facing:-1,
    sockets:{muzzle:[476,309],chest:[489,275],abdomen:[476,309],hand:[426,84],head:[477,228],weapon:[26,119],backpack:[733,170],orb:[430,60],feet:[568,530]}},
  huckebein: {asset:'huckebein',crop:[61,14,1157,1170],anchor:[816,1183],facing:-1,
    sockets:{muzzle:[73,695],chest:[756,534],abdomen:[780,713],hand:[487,668],head:[744,376],weapon:[73,695],backpack:[1068,234],orb:[487,668],feet:[816,1183]}},
  zaku:{asset:'enemyAtlas',crop:[37,50,524,558],anchor:[365,607],facing:-1,
    sockets:{muzzle:[43,423],head:[315,186],chest:[338,292],abdomen:[342,371],hand:[225,422],weapon:[43,423],backpack:[445,269],orb:[225,422],feet:[365,607]}},
  artillery:{asset:'enemyAtlas',crop:[662,20,531,587],anchor:[995,606],facing:-1,
    sockets:{muzzle:[671,426],head:[945,197],chest:[963,294],abdomen:[970,373],hand:[860,424],weapon:[671,426],shoulderLeft:[813,49],shoulderRight:[1128,44],backpack:[1110,257],orb:[860,424],feet:[995,606]}},
  boss:{asset:'enemyAtlas',crop:[32,652,577,580],anchor:[365,1231],facing:-1,
    sockets:{muzzle:[39,1047],head:[312,789],chest:[322,902],abdomen:[343,1000],hand:[218,1045],weapon:[39,1047],backpack:[491,876],orb:[322,902],feet:[365,1231]}},
  ...ROSTER_MECH_SPRITES,
});

export const PILOT_SPRITES = Object.freeze({
  nu:{asset:'amuro',crop:[38,399,83,98]},
  mazinger:{asset:'koji',crop:[38,399,83,98]},
  getter:{asset:'ryoma',crop:[38,399,83,98]},
  huckebein:{asset:'velt',crop:[18,187,39,46]},
  ...Object.fromEntries(Object.entries(ROSTER_PILOT_ART).filter(([,a])=>a.asset).map(([id,a])=>[id,{asset:a.asset,crop:a.crop}])),
  ...Object.fromEntries(ROSTER_UNITS.filter(u=>ROSTER_PILOT_ART[u.mainPilotId]?.asset).map(u=>[u.id,{asset:ROSTER_PILOT_ART[u.mainPilotId].asset,crop:ROSTER_PILOT_ART[u.mainPilotId].crop}])),
});

const images=new Map();
const loadedOnce=new Set();
const pendingImages=new Map();
// The large legacy motion sheets load on first battle, not on page entry.
const initialKeys=[...new Set(['enemyAtlas','battlefields',...['nu','mazinger','getter','huckebein'].flatMap(kind=>[MECH_SPRITES[kind]?.asset,ROSTER_MAP_SPRITES[kind]?.asset,PILOT_SPRITES[kind]?.asset]).filter(Boolean)])];
const pinnedImages=new Set(initialKeys);
const RASTER_PIXEL_LIMIT=24*1024*1024;
let decodedPixels=0,activeLoader=null,notifyTimer=null;
function imagePixels(img){return (img.naturalWidth||img.width||0)*(img.naturalHeight||img.height||0);}
function getImage(key){const img=images.get(key);if(img){images.delete(key);images.set(key,img);}return img;}
function rememberImage(key,img){
 if(images.has(key))decodedPixels-=imagePixels(images.get(key));
 images.set(key,img);decodedPixels+=imagePixels(img);loadedOnce.add(key);
 if(activeLoader===browserLoader){
  for(const [id,image] of images){if(decodedPixels<=RASTER_PIXEL_LIMIT)break;if(id===key||pinnedImages.has(id))continue;decodedPixels-=imagePixels(image);images.delete(id);}
 }
}
function notifyReady(){
 if(typeof window==='undefined'||typeof CustomEvent==='undefined'||notifyTimer)return;
 notifyTimer=setTimeout(()=>{notifyTimer=null;window.dispatchEvent(new CustomEvent('srw-art-ready',{detail:getArtAssetStatus()}));},80);
}
function requestImage(key){
 if(!key||!RASTER_ASSETS[key])return Promise.resolve(null);
 if(images.has(key))return Promise.resolve(getImage(key));
 if(failed.has(key))return Promise.resolve(null);
 if(pendingImages.has(key))return pendingImages.get(key);
 if(!activeLoader){if(typeof Image==='undefined')return Promise.resolve(null);activeLoader=browserLoader;}
 const promise=Promise.resolve().then(()=>activeLoader(new URL(RASTER_ASSETS[key].file,import.meta.url).href)).then(img=>{rememberImage(key,img);return img;}).catch(()=>{failed.add(key);return null;}).finally(()=>{pendingImages.delete(key);notifyReady();});
 pendingImages.set(key,promise);return promise;
}

const failed=new Set();
let loadingPromise=null;
const pixelCache=new Map();
let customCanvasFactory=null;
const CACHE_LIMIT=128;
// Camera zoom produces many differently sized samples. Limit decoded pixels as
// well as entry count so a close-up cannot retain hundreds of MB of canvases.
const CACHE_PIXEL_LIMIT=6*1024*1024;
let cachedPixels=0;

function browserLoader(url){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.decoding='async';
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(new Error('Image could not be loaded: '+url));
    img.src=url;
  });
}

/** A custom image loader is optional, useful for offline canvas validation. */
export function preloadArtAssets(loader=null){
 if(loader){activeLoader=loader;return Promise.all(Object.keys(RASTER_ASSETS).map(requestImage)).then(getArtAssetStatus);}
 if(loadingPromise)return loadingPromise;
 if(typeof Image==='undefined')return Promise.resolve(getArtAssetStatus());
 activeLoader=browserLoader;
 loadingPromise=Promise.all(initialKeys.map(requestImage)).then(getArtAssetStatus);
 return loadingPromise;
}

/** Load only the selected units before a battle, without decoding the full archive. */
export function preloadUnitArt(kinds,{pilots=[]}={}){
 const keys=kinds.flatMap(kind=>[MECH_SPRITES[kind]?.asset,ROSTER_MAP_SPRITES[kind]?.asset,PILOT_SPRITES[kind]?.asset,kind==='getter'?'ryomaCutin':null,...(MOTION_SPRITES[kind]||[]).map(frame=>frame.asset)]);
 keys.push(...pilots.map(id=>ROSTER_PILOT_ART[id]?.asset));
 for(const pilotId of new Set([...pilots,...kinds.map(kind=>ROSTER_UNITS.find(u=>u.id===kind)?.mainPilotId)].filter(Boolean))){const cutin=COMBAT_PILOT_CUTINS[pilotId];if(cutin)keys.push(cutin.asset,...(cutin.battleFrames||[]).map(frame=>frame.asset));}
 return Promise.all([...new Set(keys.filter(Boolean))].map(requestImage)).then(getArtAssetStatus);
}
export function getArtAssetStatus(){
 return {ready:initialKeys.every(key=>loadedOnce.has(key)||failed.has(key)),loaded:loadedOnce.size,cached:images.size,total:Object.keys(RASTER_ASSETS).length,pending:pendingImages.size,decodedPixels,failed:[...failed]};
}

export const artReady=preloadArtAssets();

/** Optional canvas factory for offline native-canvas validation. */
export function setArtCanvasFactory(factory){customCanvasFactory=factory;pixelCache.clear();cachedPixels=0;}

function canonicalKind(kind){return ({gundam:'nu',mazingerZ:'mazinger',shinGetter:'getter',huck:'huckebein',heavy:'artillery',grunt:'zaku'})[kind]||kind;}

function baseFrame(kind){
  let def=MECH_SPRITES[kind];if(!def)return null;
  const registered=COMBAT_SOCKET_OVERRIDES[kind];
  if(registered&&registered.asset===def.asset)def={...def,sockets:{...def.sockets,...registered.sockets},socketProvenance:registered.provenance,socketNotes:registered.notes,registeredSockets:Object.keys(registered.sockets)};
  const provenance=RASTER_ASSETS[def.asset].provenance;
  return {...def,kind,frameId:kind+'.idle',id:'idle',index:-1,frameName:['official','game-original'].includes(provenance)?'원본 대기':'재구성 대기',label:['official','game-original'].includes(provenance)?(def.kind==='game-map'?'원본 맵 아이콘':'원본 대기'):'재구성 대기',provenance,holdTicks:60,referenceHeight:def.referenceHeight||def.crop[3]};
}

function resolvedFrame(kind,opts={},loadedOnly=false){
  kind=canonicalKind(kind);
  const mapDef=opts.map&&ROSTER_MAP_SPRITES[kind];
  let def=mapDef?{...mapDef,kind,frameId:kind+'.map',id:'map',index:-1,frameName:'원본 맵 아이콘',label:'원본 맵 아이콘',provenance:RASTER_ASSETS[mapDef.asset].provenance,referenceHeight:mapDef.referenceHeight||mapDef.crop[3]}:(opts.motion===false?null:selectMotionFrame(kind,opts))||baseFrame(kind);
  if(loadedOnly&&def&&!images.has(def.asset)&&!mapDef&&MOTION_SPRITES[kind]?.some(frame=>frame.asset===def.asset)){requestImage(def.asset);def=baseFrame(kind);}
  return def;
}

/** Stable metadata for the held source frame. opts.frame is a global timeline, never an atlas index. */
export function getMechFrameInfo(kind,opts={}){
  const def=resolvedFrame(kind,opts);if(!def)return null;
  return {...def,pose:opts.pose||'idle',source:RASTER_ASSETS[def.asset].file,ready:images.has(def.asset)};
}

export function getMotionCatalog(kind){return [baseFrame(canonicalKind(kind)),...(MOTION_SPRITES[canonicalKind(kind)]||[])].filter(Boolean);}

function makeCanvas(w,h){
  if(customCanvasFactory)return customCanvasFactory(w,h);
  if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h);
  if(typeof document!=='undefined'){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;}
  return null;
}

function spriteTransform(def,x,y,size,opts){
  const pixel=opts.pixel!==false&&opts.sampling!=='smooth';
  const ratio=Math.max(.5,Math.min(3,Number(opts.pixelRatio)||1));
  const reference=def.referenceHeight||def.crop[3];
  const scale=pixel?Math.round(size*ratio)/(ratio*reference):size/reference;
  const offsetX=(def.crop[0]-def.anchor[0])*scale,offsetY=(def.crop[1]-def.anchor[1])*scale;
  // These are the actual destination dimensions, including the rounding used
  // by the sampled raster. Socket positions must use these same dimensions.
  const width=pixel?Math.max(1,Math.round(def.crop[2]*scale*ratio))/ratio:def.crop[2]*scale;
  const height=pixel?Math.max(1,Math.round(def.crop[3]*scale*ratio))/ratio:def.crop[3]*scale;
  return {x:pixel?Math.round(x):x,y:pixel?Math.round(y):y,scale,pixel,ratio,
    width,height,
    offsetX:pixel?Math.round(offsetX*ratio)/ratio:offsetX,
    offsetY:pixel?Math.round(offsetY*ratio)/ratio:offsetY,
    flip:(opts.facing===-1?-1:1)*def.facing};
}

function sampledSprite(def,img,t){
  const [sx,sy,sw,sh]=def.crop,w=Math.max(1,Math.round(t.width*t.ratio)),h=Math.max(1,Math.round(t.height*t.ratio));
  const key=def.frameId+':'+w+'x'+h;
  let result=pixelCache.get(key);
  if(result){pixelCache.delete(key);pixelCache.set(key,result);return result;}
  const canvas=makeCanvas(w,h);if(!canvas)return null;
  const c=canvas.getContext('2d');c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.drawImage(img,sx,sy,sw,sh,0,0,w,h);
  // Alpha test only in the runtime sampling cache. Source files/colors stay unchanged.
  if(def.provenance==='reconstructed'&&typeof c.getImageData==='function'){
    const data=c.getImageData(0,0,w,h);for(let i=3;i<data.data.length;i+=4)if(data.data[i]<8)data.data[i]=0;c.putImageData(data,0,0);
  }
  // Cache physical pixels, never logical dimensions from a previous caller.
  // 200 world pixels at ratio 1 and 100 at ratio 2 deliberately share a sample.
  result={canvas,pixels:w*h};pixelCache.set(key,result);cachedPixels+=result.pixels;
  while(pixelCache.size>CACHE_LIMIT||cachedPixels>CACHE_PIXEL_LIMIT){
    const oldest=pixelCache.keys().next().value;
    cachedPixels-=pixelCache.get(oldest).pixels;pixelCache.delete(oldest);
  }
  return result;
}

/** Returns false only while a raster has not loaded or for a vector-only unit. */
export function drawRasterMech(ctx,kind,x,y,size,opts={}){
  const def=resolvedFrame(kind,opts,true);
  if(!def)return false;
  const img=getImage(def.asset);
  if(!img){requestImage(def.asset);return false;}
  const t=spriteTransform(def,x,y,size,opts),[sx,sy,sw,sh]=def.crop;
  ctx.save();
  ctx.globalAlpha*=opts.alpha??1;
  if(opts.shadow!==false){
    ctx.fillStyle='#06111b48';ctx.beginPath();ctx.ellipse(x,y+size*.006,size*.19,size*.03,0,0,Math.PI*2);ctx.fill();
  }
  ctx.translate(t.x,t.y);ctx.scale(t.flip,1);
  ctx.imageSmoothingEnabled=!t.pixel;ctx.imageSmoothingQuality='high';
  if(opts.flash)ctx.filter='brightness('+Math.min(3,1+Number(opts.flash)*2)+') saturate(.65)';
  const sampled=t.pixel&&sampledSprite(def,img,t);
  if(sampled)ctx.drawImage(sampled.canvas,t.offsetX,t.offsetY,t.width,t.height);
  else ctx.drawImage(img,sx,sy,sw,sh,t.offsetX,t.offsetY,t.width,t.height);
  ctx.restore();
  return true;
}

/** Positions effects on the visible muzzle, chest, hand, head, weapon or feet. */
export function getMechSocket(kind,socket,x,y,size,opts={}){
  const def=resolvedFrame(kind,opts,true);
  if(!def){
    const a={muzzle:[.56,-.26],chest:[0,-.56],abdomen:[0,-.42],orb:[.2,-1],backpack:[-.17,-.75],hand:[.24,-.33],head:[.02,-.81],weapon:[.56,-.26],feet:[0,0]}[socket]||[0,-.5];
    return{x:x+a[0]*size*(opts.facing===-1?-1:1),y:y+a[1]*size};
  }
  const fallback=({thruster:'backpack',muzzle2:'muzzle',muzzle3:'muzzle',head2:'head',waveGun:'muzzle',torpedo:'muzzle',hangar:'backpack'})[socket];
  const t=spriteTransform(def,x,y,size,opts),point=def.sockets?.[socket]||def.sockets?.[fallback]||def.sockets?.chest||[def.crop[0]+def.crop[2]*.5,def.crop[1]+def.crop[3]*.45];
  const xx=((point[0]-def.crop[0])*t.width/def.crop[2]+t.offsetX)*t.flip;
  const yy=(point[1]-def.crop[1])*t.height/def.crop[3]+t.offsetY;
  return{x:t.pixel?Math.round(t.x+xx):t.x+xx,y:t.pixel?Math.round(t.y+yy):t.y+yy};
}

/** Painted two-scene background atlas. The fortress uses the city-outskirts scene. */
export function drawRasterBattleBackground(ctx,w,h,environment='city'){
  const img=getImage('battlefields');if(!img)return false;
  const space=/space|orbit|우주|궤도/.test(String(environment));
  const sw=1254,sh=627,sy=space?627:0;
  const sourceHeight=Math.min(sh,sw*h/w),sourceY=sy+(sh-sourceHeight)*.5;
  ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,0,sourceY,sw,sourceHeight,0,0,w,h);ctx.restore();return true;
}

/** Original in-game face crop; optional width/height preserve its 83:98 ratio. */
export function drawRasterPilot(ctx,kind,x,y,size,opts={}){
  const def=opts.pilotId?ROSTER_PILOT_ART[opts.pilotId]:PILOT_SPRITES[kind],img=def&&getImage(def.asset);
  if(!img){if(def)requestImage(def.asset);return false;}
  const w=opts.width??size,h=opts.height??size,[sx,sy,sw,sh]=def.crop;
  ctx.save();ctx.globalAlpha*=opts.alpha??1;ctx.fillStyle='#101515';ctx.fillRect(x,y,w,h);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,sx,sy,sw,sh,x,y,w,h);
  ctx.restore();return true;
}

/** Original busts are composited into a reconstructed cut-in. Actual screenshot
 * crops are used only for the recorded pilot and matching weapon. */
export function drawPilotCutin(ctx,kind,x,y,w,h,opts={}){
  const pilotId=opts.pilotId||ROSTER_UNITS.find(u=>u.id===kind)?.mainPilotId;
  const entry=COMBAT_PILOT_CUTINS[pilotId];
  const matches=def=>!def.weaponIds?.length||def.weaponIds.includes(opts.weaponId);
  let def=opts.originalScene?entry?.battleFrames?.find(matches):null;
  if(!def&&entry&&matches(entry)&&(!opts.sceneOnly||entry.kind==='official-battle-crop'))def=entry;
  // Preserve the already verified Getter beam cut-in, without borrowing Ryoma
  // when the selected character is someone else.
  if(opts.originalScene&&kind==='getter'&&(!pilotId||['ryoma','ryo-getter-robo'].includes(pilotId))&&opts.weaponId==='getterbeam'){
   const img=getImage('ryomaCutin');if(img){ctx.save();ctx.globalAlpha*=opts.alpha??1;ctx.imageSmoothingEnabled=true;ctx.drawImage(img,2,2,884,398,x,y,w,h);ctx.restore();return true;}
  }
  if(!def)return false;
  const img=getImage(def.asset);if(!img){requestImage(def.asset);return false;}
  const [sx,sy,sw,sh]=def.crop||[0,0,img.naturalWidth||img.width,img.naturalHeight||img.height];
  ctx.save();ctx.globalAlpha*=opts.alpha??1;ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  let scale=Math.min(w/sw,h/sh),dx=x+(w-sw*scale)/2,dy=y+(h-sh*scale)/2;
  if(opts.portrait&&def.kind==='game-bust'){
   scale=Math.max(w/sw,h/sh);const focus=def.focus||[sx+sw*.5,sy+sh*.22];
   dx=x+w*.5-(focus[0]-sx)*scale;dy=y+h*.29-(focus[1]-sy)*scale;
  }
  ctx.drawImage(img,sx,sy,sw,sh,dx,dy,sw*scale,sh*scale);ctx.restore();return true;
}

