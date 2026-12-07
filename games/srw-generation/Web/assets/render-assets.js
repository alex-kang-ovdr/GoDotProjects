// Raster assets restored from the official SRW V character site.
// Original PNG/JPEG files are kept byte-for-byte. Crops, mirroring and effects
// happen only while rendering. Huckebein is explicitly a reconstructed asset.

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
});

// Anchors sit beneath the body's feet instead of at the picture's midpoint.
// This matters for Nu's rifle and Getter's wide axe silhouette.
export const MECH_SPRITES = Object.freeze({
  nu: {asset:'nu',crop:[0,0,676,654],anchor:[410,650],facing:-1,
    sockets:{muzzle:[18,492],chest:[361,374],hand:[267,412],head:[342,280],weapon:[18,492],feet:[410,650]}},
  mazinger: {asset:'mazinger',crop:[0,0,814,485],anchor:[330,480],facing:-1,
    sockets:{muzzle:[319,244],chest:[319,244],hand:[405,67],head:[336,169],weapon:[405,67],feet:[330,480]}},
  getter: {asset:'getter',crop:[0,0,866,536],anchor:[568,530],facing:-1,
    sockets:{muzzle:[489,275],chest:[489,275],hand:[426,84],head:[477,228],weapon:[26,119],feet:[568,530]}},
  huckebein: {asset:'huckebein',crop:[61,14,1157,1170],anchor:[816,1183],facing:-1,
    sockets:{muzzle:[73,695],chest:[756,534],hand:[487,668],head:[744,376],weapon:[73,695],feet:[816,1183]}},
});

export const PILOT_SPRITES = Object.freeze({
  nu:{asset:'amuro',crop:[38,399,83,98]},
  mazinger:{asset:'koji',crop:[38,399,83,98]},
  getter:{asset:'ryoma',crop:[38,399,83,98]},
  huckebein:{asset:'velt',crop:[18,187,39,46]},
});

const images=new Map();
const failed=new Set();
let loadingPromise=null;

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
  if(loadingPromise)return loadingPromise;
  if(!loader&&typeof Image==='undefined')return Promise.resolve(getArtAssetStatus());
  const load=loader||browserLoader;
  loadingPromise=Promise.all(Object.entries(RASTER_ASSETS).map(async([key,asset])=>{
    try{
      const image=await load(new URL(asset.file,import.meta.url).href);
      images.set(key,image);
    }catch{failed.add(key);}
  })).then(()=>{
    const status=getArtAssetStatus();
    if(typeof window!=='undefined'&&typeof CustomEvent!=='undefined')window.dispatchEvent(new CustomEvent('srw-art-ready',{detail:status}));
    return status;
  });
  return loadingPromise;
}

export function getArtAssetStatus(){
  return {ready:images.size+failed.size===Object.keys(RASTER_ASSETS).length,loaded:images.size,total:Object.keys(RASTER_ASSETS).length,failed:[...failed]};
}

export const artReady=preloadArtAssets();

function spriteTransform(def,x,y,size,opts){
  const time=Number(opts.time)||0,pose=opts.pose||'idle',facing=opts.facing===-1?-1:1;
  const scale=size/def.crop[3];
  let dx=0,dy=0,rotation=0;
  if(pose==='idle')dy=Math.sin(time*2)*size*.003;
  if(pose==='move')dy=Math.sin(time*8)*size*.006;
  if(pose==='hurt'){
    dx=Math.sin(time*34)*size*.009;
    rotation=-facing*.035;
  }
  if(pose==='attack'&&Number.isFinite(opts.attackProgress)){
    const impulse=Math.sin(Math.max(0,Math.min(1,opts.attackProgress))*Math.PI);
    dx=-facing*impulse*size*.012;
    rotation=facing*impulse*.012;
  }
  return {x:x+dx,y:y+dy,scale,flip:facing*def.facing,rotation};
}

/** Returns false only while a raster has not loaded or for a vector-only unit. */
export function drawRasterMech(ctx,kind,x,y,size,opts={}){
  const def=MECH_SPRITES[kind];
  if(!def)return false;
  const img=images.get(def.asset);
  if(!img)return false;
  const t=spriteTransform(def,x,y,size,opts),[sx,sy,sw,sh]=def.crop;
  ctx.save();
  ctx.globalAlpha*=opts.alpha??1;
  if(opts.shadow!==false){
    ctx.fillStyle='#06111b48';ctx.beginPath();ctx.ellipse(x,y+size*.006,size*.19,size*.03,0,0,Math.PI*2);ctx.fill();
  }
  ctx.translate(t.x,t.y);ctx.rotate(t.rotation);ctx.scale(t.flip,1);
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality='high';
  if(opts.flash)ctx.filter='brightness('+Math.min(3,1+Number(opts.flash)*2)+') saturate(.65)';
  ctx.drawImage(img,sx,sy,sw,sh,(sx-def.anchor[0])*t.scale,(sy-def.anchor[1])*t.scale,sw*t.scale,sh*t.scale);
  ctx.restore();
  return true;
}

/** Positions effects on the visible muzzle, chest, hand, head, weapon or feet. */
export function getMechSocket(kind,socket,x,y,size,opts={}){
  const def=MECH_SPRITES[kind];
  if(!def){
    const a={muzzle:[.56,-.26],chest:[0,-.56],hand:[.24,-.33],head:[.02,-.81],weapon:[.56,-.26],feet:[0,0]}[socket]||[0,-.5];
    return{x:x+a[0]*size*(opts.facing===-1?-1:1),y:y+a[1]*size};
  }
  const t=spriteTransform(def,x,y,size,opts),point=def.sockets[socket]||def.sockets.chest;
  const xx=(point[0]-def.anchor[0])*t.scale*t.flip, yy=(point[1]-def.anchor[1])*t.scale;
  const cos=Math.cos(t.rotation),sin=Math.sin(t.rotation);
  return{x:t.x+xx*cos-yy*sin,y:t.y+xx*sin+yy*cos};
}

/** Original in-game face crop; optional width/height preserve its 83:98 ratio. */
export function drawRasterPilot(ctx,kind,x,y,size,opts={}){
  const def=PILOT_SPRITES[kind],img=def&&images.get(def.asset);
  if(!img)return false;
  const w=opts.width??size,h=opts.height??size,[sx,sy,sw,sh]=def.crop;
  ctx.save();ctx.globalAlpha*=opts.alpha??1;ctx.fillStyle='#101515';ctx.fillRect(x,y,w,h);
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,sx,sy,sw,sh,x,y,w,h);
  ctx.restore();return true;
}

/** Real Ryoma cut-in is used intact above the original dialog boundary. */
export function drawPilotCutin(ctx,kind,x,y,w,h,opts={}){
  const img=kind==='getter'&&images.get('ryomaCutin');
  if(img){
    ctx.save();ctx.globalAlpha*=opts.alpha??1;
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,2,2,884,398,x,y,w,h);ctx.restore();return true;
  }
  return false;
}

