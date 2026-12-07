/** Painted, reconstructed battle backdrops. No game-extracted background data. */
let plate=null,loading=null;
export function preloadBattlefieldPlate(loader){
 if(loading)return loading;
 if(!loader&&typeof Image==='undefined')return Promise.resolve(false);
 const load=loader||(url=>new Promise((resolve,reject)=>{const i=new Image();i.decoding='async';i.onload=()=>resolve(i);i.onerror=reject;i.src=url;}));
 loading=load(new URL('./assets/reconstructed-battlefields.png',import.meta.url).href).then(img=>{plate=img;return true;}).catch(()=>false);
 return loading;
}
export const battlefieldReady=preloadBattlefieldPlate();
export function drawBattlefieldPlate(c,w,h,environment='city',frame=0,camera={x:640,zoom:1}){
 if(!plate)return false;
 const space=environment==='space',sw=plate.width,sh=Math.floor(plate.height/2),sy=space?sh:0;
 const parallax=(camera.x-640)*.16,scale=Math.max(w/sw,h/sh)*(1.12+(camera.zoom-1)*.18),dw=sw*scale,dh=sh*scale;
 const x=Math.round((w-dw)/2-parallax),y=Math.round((h-dh)*.55);
 c.save();c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
 c.drawImage(plate,0,sy,sw,sh,x,y,dw,dh);
 if(environment==='fortress'){c.fillStyle='#28101c38';c.fillRect(0,0,w,h);}
 const shade=c.createLinearGradient(0,0,0,h);shade.addColorStop(0,'#02051150');shade.addColorStop(.5,'#00000000');shade.addColorStop(1,'#05050c55');c.fillStyle=shade;c.fillRect(0,0,w,h);
 if(space){c.globalAlpha=.5;for(let i=0;i<19;i++){const xx=((i*151+frame*.16)%1400)-60,yy=120+(i*97)%360;c.fillStyle=i%3?'#656a7c':'#adb3bd';c.beginPath();c.moveTo(xx,yy-3);c.lineTo(xx+5,yy);c.lineTo(xx+2,yy+5);c.lineTo(xx-4,yy+2);c.closePath();c.fill();}}
 c.restore();return true;
}
