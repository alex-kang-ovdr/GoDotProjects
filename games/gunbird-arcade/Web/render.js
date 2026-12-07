/* Gunbird · native 224×320 renderer.
 * All game art is drawn from the unchanged source PNGs, at 1:1 native pixels.
 * Animation clocks belong to the simulation: render() never advances a clip.
 * Marion, particles and enemy clips below reproduce the frame lists/increments
 * of EdgyPoint/Gunbird @ 53b72d2e1c617050895c192569ee79ed6f780660.
 * That repository is a public recreation, not the original arcade ROM source.
 * The other four characters use original sheet poses with reconstructed holds;
 * their exact PCB frame durations have not been established by these sources.
 */
import { RULES, WEAPONS } from './game-data.js';
const WIDTH=224,HEIGHT=320,ROOT='assets/gunbird/';
const FILES=[
 'marion-atlas.png','enemies-atlas.png','particles-atlas.png','hud-atlas.png',
 'font-white.png','font-yellow.png','title-game.png','select-portraits.png',
 'char-ash.png','char-valnus.png','char-yuan.png','char-tetsu-idle.png',
 'char-tetsu-left.png','char-tetsu-right.png','charshot-tetsu.png',
 'charshot-valnus.png','charbomb-tetsu.png','charbomb-valnus.png',
 'background-village.png','background-village-upper.png','background-village-train.png','train.png',
 'background-mine.png','background-mine-upper.png','background-castle.png','background-castle-upper.png'
];
const images=Object.create(null);let loading;
function loadAssets(){
 if(!loading)loading=Promise.all(FILES.map(file=>new Promise((resolve,reject)=>{
  const path=ROOT+file,image=new Image();
  image.onload=()=>{images[file]=image;resolve(image);};
  image.onerror=()=>reject(new Error('원작 이미지 로드 실패: '+file));
  image.src=globalThis.__GUNBIRD_EMBEDDED_ASSETS__?.[path]||path;
 })));
 return loading;
}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const tick=n=>Number.isFinite(n)?Math.max(0,Math.floor(n)):0;
const age=e=>tick(e.ageTicks??e.elapsedTicks??e.animTick??e.motion?.frameTick??((e.t??0)*60));
const row=(x,y,w,h,n,stride=w)=>Array.from({length:n},(_,i)=>[x+i*stride,y,w,h]);
const grid=(x,y,w,h,n,columns,dx,dy)=>Array.from({length:n},(_,i)=>[x+i%columns*dx,y+Math.floor(i/columns)*dy,w,h]);
function frame(frames,t,rate=.1,loop=true){
 if(!frames?.length)return null;
 const i=Math.floor(tick(t)*rate+1e-7);
 return frames[loop?i%frames.length:Math.min(i,frames.length-1)];
}
function source(group,name,t,loop=true){
 const a=NATIVE[group],f=a?.frames[name];
 return frame(f,t,a?.rates[name]??a?.rates[name.replace(/_(hit|damaged)$/,'')]??1,loop);
}
function blit(ctx,file,r,x,y){
 const image=images[file];if(!image||!r||r[2]<=0||r[3]<=0)return;
 let [sx,sy,w,h]=r;let dx=Math.round(x),dy=Math.round(y);
 // Clip at the atlas edge without rescaling or changing the sprite's anchor.
 if(sx<0){dx-=sx;w+=sx;sx=0;}if(sy<0){dy-=sy;h+=sy;sy=0;}
 w=Math.min(w,image.width-sx);h=Math.min(h,image.height-sy);
 if(w<=0||h<=0||dx+w<0||dy+h<0||dx>=WIDTH||dy>=HEIGHT)return;
 ctx.drawImage(image,sx,sy,w,h,dx,dy,w,h);
}
function centered(ctx,file,r,x,y,anchor){if(r)blit(ctx,file,r,x-(anchor?.[0]??r[2]/2),y-(anchor?.[1]??r[3]/2));}
// Generated once from the checked-in native-atlas-map.json; no runtime fetch.
const NATIVE={"player":{"frames":{"idle":[[0,64,32,32],[32,64,32,32],[64,64,32,32],[96,64,32,32]],"tleft":[[0,32,32,32],[32,32,32,32],[64,32,32,32],[96,32,32,32]],"left":[[0,0,32,32],[32,0,32,32],[64,0,32,32],[96,0,32,32]],"tright":[[0,128,32,32],[32,128,32,32],[64,128,32,32],[96,128,32,32]],"right":[[0,96,32,32],[32,96,32,32],[64,96,32,32],[96,96,32,32]],"dying":[[129,0,30,30]],"tilting":[[0,64,32,32],[0,32,32,32],[0,0,32,32],[0,32,32,32],[0,64,32,32],[0,128,32,32],[0,96,32,32],[0,128,32,32]],"completingcharge":[[0,160,32,37],[32,160,32,37],[32,160,32,37],[32,160,32,37],[32,160,32,37],[64,160,32,37],[64,160,32,37],[64,160,32,37],[64,160,32,37],[96,160,32,37],[96,160,32,37],[96,160,32,37],[96,160,32,37]],"shotcharged":[[0,197,32,37],[32,197,32,37]],"startbutton":[[0,320,68,13],[0,333,68,13]]},"rates":{"idle":0.1,"tleft":0.1,"left":0.1,"tright":0.1,"right":0.1,"tilting":0.5,"completingcharge":0.5,"shotcharged":0.25,"startbutton":0.03}},"parts":{"frames":{"marionbeam_lv1[0].anim":[[163,60,5,28]],"marionbeam_lv1[1].anim":[[162,90,6,29]],"marionbeam_lv1[2].anim":[[162,120,6,29]],"marionbeam_lv2[0].anim":[[188,60,15,28]],"marionbeam_lv2[1].anim":[[189,90,13,29]],"marionbeam_lv2[2].anim":[[188,120,15,29]],"marionbeamleft_lv1[0].anim":[[222,60,5,29]],"marionbeamleft_lv1[1].anim":[[221,90,6,29]],"marionbeamleft_lv1[2].anim":[[221,120,6,29]],"marionbeamleft_lv2[0].anim":[[278,60,14,30]],"marionbeamleft_lv2[1].anim":[[277,90,16,30]],"marionbeamleft_lv2[2].anim":[[280,120,12,30]],"marionbeamright_lv1[0].anim":[[253,60,5,29]],"marionbeamright_lv1[1].anim":[[253,90,6,29]],"marionbeamright_lv1[2].anim":[[253,120,6,29]],"marionbeamright_lv2[0].anim":[[308,60,14,30]],"marionbeamright_lv2[1].anim":[[307,90,16,30]],"marionbeamright_lv2[2].anim":[[308,120,12,30]],"chargedbeam.anim":[[264,202,32,64],[328,202,32,64],[392,202,32,64],[456,202,32,64],[520,202,32,64]],"smallshot.anim":[[31,425,6,6],[47,425,6,6],[79,425,6,6],[111,425,6,6],[143,425,6,6],[191,425,6,6],[15,441,6,6],[47,441,6,6]],"presmallshot.anim":[[0,424,8,8],[8,424,8,8]],"prebigshot.anim":[[23,388,16,16],[47,387,19,19]],"bigshot.anim":[[74,391,12,12],[96,391,12,12],[118,391,12,12]],"bombshot_up.anim":[[683,92,46,46],[683,46,46,46],[683,0,46,46]],"bombshot_upleft.anim":[[637,92,46,46],[637,46,46,46],[637,0,46,46],[625,226,44,44],[669,226,44,44],[713,182,44,44],[669,182,44,44],[625,182,44,44],[581,182,44,44],[713,138,44,44],[669,138,44,44],[625,138,44,44],[581,138,44,44],[361,138,44,44],[405,138,44,44],[449,138,44,44],[493,138,44,44],[537,138,44,44],[581,226,44,44],[625,226,44,44]],"bombshot_left.anim":[[591,92,46,46],[591,46,46,46],[591,0,46,46]],"bombshot_downleft.anim":[[545,92,46,46],[545,46,46,46],[545,0,46,46],[625,182,44,44],[669,182,44,44],[713,182,44,44],[669,226,44,44],[625,226,44,44],[581,226,44,44],[537,138,44,44],[493,138,44,44],[449,138,44,44],[405,138,44,44],[361,138,44,44],[581,138,44,44],[625,138,44,44],[669,138,44,44],[713,138,44,44],[581,182,44,44],[625,182,44,44]],"bombshot_down.anim":[[499,92,46,46],[499,46,46,46],[499,0,46,46]],"bombshot_downright.anim":[[453,92,46,46],[453,46,46,46],[453,0,46,46],[625,138,44,44],[625,138,44,44],[581,138,44,44],[361,138,44,44],[405,138,44,44],[449,138,44,44],[493,138,44,44],[537,138,44,44],[581,226,44,44],[625,226,44,44],[669,226,44,44],[713,182,44,44],[669,182,44,44],[625,182,44,44],[581,182,44,44],[713,138,44,44],[669,138,44,44],[625,138,44,44]],"bombshot_right.anim":[[407,92,46,46],[407,46,46,46],[407,0,46,46]],"bombshot_upright.anim":[[361,92,46,46],[361,46,46,46],[361,0,46,46],[449,138,44,44],[405,138,44,44],[361,138,44,44],[581,138,44,44],[625,138,44,44],[669,138,44,44],[713,138,44,44],[581,182,44,44],[625,182,44,44],[669,182,44,44],[713,182,44,44],[669,226,44,44],[625,226,44,44],[581,226,44,44],[537,138,44,44],[493,138,44,44],[449,138,44,44]],"coin.anim":[[234,362,16,16],[256,362,16,16],[282,362,16,16],[310,362,16,16],[234,388,16,16],[256,388,16,16],[282,388,16,16],[310,388,16,16]],"bomb.anim":[[235,439,23,12],[259,439,23,12],[283,439,23,12],[307,439,23,12],[331,439,23,12],[355,439,23,12],[379,439,23,12],[403,439,23,12]],"powerup.anim":[[235,423,22,13],[259,423,22,13],[282,423,22,13],[305,423,22,13],[328,423,22,13],[351,423,22,13],[374,423,22,13],[397,423,22,13]],"impact.anim":[[448,768,16,42],[464,768,16,42],[480,768,16,42],[496,768,16,42],[512,768,16,42],[528,768,16,42],[544,768,16,42],[560,768,16,42],[576,768,16,42],[592,768,16,42],[608,768,16,42],[448,810,16,42],[464,810,16,42],[480,810,16,42],[496,810,16,42],[512,810,16,42],[528,810,16,42],[544,810,16,42],[560,810,16,42],[576,810,16,42],[592,810,16,42]],"small_explosion.anim":[[0,768,56,64],[56,768,56,64],[112,768,56,64],[168,768,56,64],[224,768,56,64],[280,768,56,64],[336,768,56,64],[392,768,56,64],[0,832,56,64],[56,832,56,64],[112,832,56,64],[168,832,56,64],[224,832,56,64],[280,832,56,64],[336,832,56,64]],"medium_explosion.anim":[[0,477,106,106],[636,477,106,106],[106,477,106,106],[636,477,106,106],[212,477,106,106],[636,477,106,106],[318,477,106,106],[636,477,106,106],[424,477,106,106],[636,477,106,106],[530,477,106,106],[636,477,106,106],[0,593,106,106],[636,477,106,106],[106,593,106,106],[636,477,106,106],[212,593,106,106],[636,477,106,106],[318,593,106,106],[636,477,106,106],[424,593,106,106],[636,477,106,106],[530,593,106,106],[636,477,106,106]],"playercollision.anim":[[0,896,31,31],[31,896,31,31],[62,896,31,31],[93,896,31,31],[124,896,31,31],[155,896,31,31],[186,896,31,31],[217,896,31,31],[248,896,31,31]],"playerstunned.anim":[[279,896,28,20],[307,896,28,20],[335,896,28,20],[363,896,28,20],[391,896,28,20],[419,896,28,20],[447,896,28,20]],"magicspark[0].anim":[[168,0,11,11],[183,0,11,11],[198,0,11,11],[213,0,11,11],[228,0,11,11],[243,0,11,11],[258,0,11,11],[273,0,11,11]],"magicspark[1].anim":[[168,15,11,11],[183,15,11,11],[198,15,11,11],[213,15,11,11],[228,15,11,11],[243,15,11,11],[258,15,11,11],[273,15,11,11]],"magicspark[2].anim":[[168,30,11,11],[183,30,11,11],[198,30,11,11],[213,30,11,11],[228,30,11,11],[243,30,11,11],[258,30,11,11],[273,30,11,11]],"magicspark[3].anim":[[168,45,11,11],[183,45,11,11],[198,45,11,11],[213,45,11,11],[228,45,11,11],[243,45,11,11],[258,45,11,11],[273,45,11,11]],"powerupscore.anim":[[44,0,15,7],[44,7,15,7]],"star.anim":[[128,67,15,15]]},"rates":{"marionbeam_lv1[0].anim":0.3,"marionbeam_lv1[1].anim":0.3,"marionbeam_lv1[2].anim":0.3,"marionbeam_lv2[0].anim":0.3,"marionbeam_lv2[1].anim":0.3,"marionbeam_lv2[2].anim":0.3,"marionbeamleft_lv1[0].anim":0.3,"marionbeamleft_lv1[1].anim":0.3,"marionbeamleft_lv1[2].anim":0.3,"marionbeamleft_lv2[0].anim":0.3,"marionbeamleft_lv2[1].anim":0.3,"marionbeamleft_lv2[2].anim":0.3,"marionbeamright_lv1[0].anim":0.3,"marionbeamright_lv1[1].anim":0.3,"marionbeamright_lv1[2].anim":0.3,"marionbeamright_lv2[0].anim":0.3,"marionbeamright_lv2[1].anim":0.3,"marionbeamright_lv2[2].anim":0.3,"chargedbeam.anim":0.5,"smallshot.anim":0.3,"presmallshot.anim":0.3,"prebigshot.anim":1,"bigshot.anim":0.55,"bombshot_up.anim":0.2,"bombshot_upleft.anim":0.4,"bombshot_left.anim":0.2,"bombshot_downleft.anim":0.4,"bombshot_down.anim":0.2,"bombshot_downright.anim":0.4,"bombshot_right.anim":0.2,"bombshot_upright.anim":0.4,"particle_clearer.anim":1,"coin.anim":0.25,"bomb.anim":0.3,"powerup.anim":0.3,"impact.anim":0.5,"small_explosion.anim":0.5,"medium_explosion.anim":0.5,"playercollision.anim":0.5,"playerstunned.anim":0.5,"magicspark[0].anim":0.33,"magicspark[1].anim":0.33,"magicspark[2].anim":0.33,"magicspark[3].anim":0.33,"powerupscore.anim":0.1}},"fighter":{"frames":{"fly":[[0,58,32,35],[32,58,32,35],[66,58,32,35],[0,93,32,35],[32,93,32,35],[66,93,32,35]]},"rates":{"fly":0.2}},"zeppelin":{"frames":{"fly":[[0,0,53,53],[53,0,53,53],[106,0,53,53],[159,0,53,53],[212,0,53,53]],"fly2":[[265,0,53,53]],"fly3":[[0,0,53,53],[53,0,53,53],[106,0,53,53],[159,0,53,53],[212,0,53,53],[318,0,53,53]]},"rates":{"fly":0.45,"fly2":0.45,"fly3":0.45}},"bat":{"frames":{"fly":[[100,58,28,32],[128,58,28,32],[156,58,28,32],[184,58,28,32],[100,90,28,32],[128,90,28,32],[156,90,28,32],[184,90,28,32]]},"rates":{"fly":0.3}},"flyingGunner":{"frames":{"nothing":[[866,328,32,33]],"arriving_left":[[836,380,32,36],[836,422,32,36],[836,338,32,36]],"arriving_left1":[[874,338,32,36],[874,422,32,36],[732,380,32,36],[764,338,32,36],[764,380,32,36]],"arriving_left2":[[798,338,32,36],[798,380,32,36],[798,422,32,36]],"arriving_left3":[[764,380,32,36],[764,422,32,36],[764,338,32,36],[764,465,32,36]],"staying":[[732,380,32,36],[732,422,32,36],[732,338,32,36]],"arriving_right":[[798,380,32,36],[798,422,32,36],[798,338,32,36]],"arriving_right1":[[764,380,32,36],[764,338,32,36],[732,422,32,36],[874,338,32,36]],"arriving_right2":[[836,338,32,36],[836,380,32,36],[836,422,32,36]],"arriving_right3":[[874,338,32,36],[874,380,32,36],[874,422,32,36],[874,465,32,36]]},"rates":{"arriving_left":0.5,"arriving_left1":0.5,"arriving_left2":0.5,"arriving_left3":0.1,"staying":0.5,"arriving_right1":0.3,"arriving_right2":0.3,"arriving_right3":0.3}},"greenRobot":{"frames":{"dead":[[1292,76,76,76]],"stand":[[912,0,76,76]],"stand_hit":[[912,152,76,76]],"stand_damaged":[[912,304,76,76]],"walk_backward":[[912,0,76,76],[988,0,76,76],[1064,0,76,76],[1140,0,76,76],[1216,0,76,76],[912,76,76,76],[988,76,76,76],[1064,76,76,76],[1140,76,76,76],[1216,76,76,76]],"walk_backward_hit":[[912,152,76,76],[988,152,76,76],[1064,152,76,76],[1140,152,76,76],[1216,152,76,76],[912,228,76,76],[988,228,76,76],[1064,228,76,76],[1140,228,76,76],[1216,228,76,76]],"walk_backward_damaged":[[912,304,76,76],[988,304,76,76],[1064,304,76,76],[1140,304,76,76],[1216,304,76,76],[912,380,76,76],[988,380,76,76],[1064,380,76,76],[1140,380,76,76],[1216,380,76,76]],"down":[[920,460,20,20]],"down_hit":[[920,480,20,20]],"down_damaged":[[920,500,20,20]],"downr1":[[940,460,20,20]],"downr1_hit":[[940,480,20,20]],"downr1_damaged":[[940,500,20,20]],"downr2":[[960,460,20,20]],"downr2_hit":[[960,480,20,20]],"downr2_damaged":[[960,500,20,20]],"downr3":[[980,460,20,20]],"downr3_hit":[[980,480,20,20]],"downr3_damaged":[[980,500,20,20]],"right":[[1000,460,20,20]],"right_hit":[[1000,480,20,20]],"right_damaged":[[1000,500,20,20]],"rightu1":[[1020,460,20,20]],"rightu1_hit":[[1020,480,20,20]],"rightu1_damaged":[[1020,500,20,20]],"rightu2":[[1040,460,20,20]],"rightu2_hit":[[1040,480,20,20]],"rightu2_damaged":[[1040,500,20,20]],"rightu3":[[1060,460,20,20]],"rightu3_hit":[[1060,480,20,20]],"rightu3_damaged":[[1060,500,20,20]],"up":[[1080,460,20,20]],"up_hit":[[1080,480,20,20]],"up_damaged":[[1080,500,20,20]],"upl1":[[1100,460,20,20]],"upl1_hit":[[1100,480,20,20]],"upl1_damaged":[[1100,500,20,20]],"upl2":[[1120,460,20,20]],"upl2_hit":[[1120,480,20,20]],"upl2_damaged":[[1120,500,20,20]],"upl3":[[1140,460,20,20]],"upl3_hit":[[1140,480,20,20]],"upl3_damaged":[[1140,500,20,20]],"left":[[1160,460,20,20]],"left_hit":[[1160,480,20,20]],"left_damaged":[[1160,500,20,20]],"leftd1":[[1180,460,20,20]],"leftd1_hit":[[1180,480,20,20]],"leftd1_damaged":[[1180,500,20,20]],"leftd2":[[1200,460,20,20]],"leftd2_hit":[[1200,480,20,20]],"leftd2_damaged":[[1200,500,20,20]],"leftd3":[[1220,460,20,20]],"leftd3_hit":[[1220,480,20,20]],"leftd3_damaged":[[1120,500,20,20]]},"rates":{"walk_backward":0.3,"walk_backward_hit":0.3,"walk_backward_damaged":0.3}},"trumpFirst":{"frames":{"stand":[[1392,0,60,60]],"stand_hit":[[1572,0,60,60]],"stand_damaged":[[1752,0,60,60]],"attacking":[[1392,0,60,60],[1452,0,60,60],[1512,0,60,60]],"attacking_hit":[[1572,0,60,60],[1632,0,60,60],[1692,0,60,60]],"attacking_damaged":[[1752,0,60,60],[1812,0,60,60],[1872,0,60,60]]},"rates":{"attacking":0.1,"attacking_hit":0.1,"attacking_damaged":0.1}},"trumpSecond":{"frames":{"stand":[[1392,120,60,60]],"stand_hit":[[1572,120,60,60]],"stand_damaged":[[1752,120,60,60]],"attacking":[[1392,120,60,60],[1452,120,60,60],[1512,120,60,60]],"attacking_hit":[[1572,120,60,60],[1632,120,60,60],[1692,120,60,60]],"attacking_damaged":[[1752,120,60,60],[1812,120,60,60],[1872,120,60,60]]},"rates":{"attacking":0.1}},"trumpThird":{"frames":{"stand":[[1392,240,60,60]],"stand_hit":[[1572,240,60,60]],"stand_damaged":[[1752,240,60,60]],"attacking":[[1392,240,60,60],[1452,240,60,60],[1512,240,60,60]],"attacking_hit":[[1572,240,60,60],[1632,240,60,60],[1692,240,60,60]],"attacking_damaged":[[1752,240,60,60],[1812,240,60,60],[1872,240,60,60]]},"rates":{"attacking":0.1,"attacking_hit":0.1,"attacking_damaged":0.1}},"rotatingTurret":{"frames":{"normal_base_anim":[[506,250,28,35],[536,249,28,36],[566,250,28,35],[596,249,28,36],[626,250,28,35],[656,250,28,35]],"hit_base_anim":[[506,311,28,35],[536,310,28,36],[566,311,28,35],[596,310,28,36],[626,311,28,35],[656,311,28,35]],"damaged_base_anim":[[506,250,28,35],[536,249,28,36],[566,250,28,35],[596,249,28,36],[626,250,28,35],[656,250,28,35]],"down":[[484,384,27,32]],"down_hit":[[484,512,27,32]],"down_damaged":[[484,640,27,32]],"downr1":[[511,384,27,32]],"downr1_hit":[[511,512,27,32]],"downr1_damaged":[[511,640,27,32]],"downr2":[[538,384,27,32]],"downr2_hit":[[538,512,27,32]],"downr2_damaged":[[538,640,27,32]],"downr3":[[565,384,27,32]],"downr3_hit":[[565,512,27,32]],"downr3_damaged":[[565,640,27,32]],"downr4":[[592,384,27,32]],"downr4_hit":[[592,512,27,32]],"downr4_damaged":[[592,640,27,32]],"downr5":[[619,384,27,32]],"downr5_hit":[[619,512,27,32]],"downr5_damaged":[[619,640,27,32]],"downr6":[[647,384,27,32]],"downr6_hit":[[647,512,27,32]],"downr6_damaged":[[647,640,27,32]],"downr7":[[673,384,27,32]],"downr7_hit":[[673,512,27,32]],"downr7_damaged":[[673,640,27,32]],"right":[[700,384,27,32]],"right_hit":[[700,512,27,32]],"right_damaged":[[700,640,27,32]],"rightu1":[[484,416,27,32]],"rightu1_hit":[[484,544,27,32]],"rightu1_damaged":[[484,672,27,32]],"rightu2":[[511,416,27,32]],"rightu2_hit":[[511,544,27,32]],"rightu2_damaged":[[511,672,27,32]],"rightu3":[[538,416,27,32]],"rightu3_hit":[[538,544,27,32]],"rightu3_damaged":[[538,672,27,32]],"rightu4":[[565,416,27,32]],"rightu4_hit":[[565,544,27,32]],"rightu4_damaged":[[565,672,27,32]],"rightu5":[[592,416,27,32]],"rightu5_hit":[[592,544,27,32]],"rightu5_damaged":[[592,672,27,32]],"up":[[619,416,27,32]],"up_hit":[[619,544,27,32]],"up_damaged":[[619,672,27,32]],"upl1":[[647,416,27,32]],"upl1_hit":[[647,544,27,32]],"upl1_damaged":[[647,672,27,32]],"upl2":[[673,416,27,32]],"upl2_hit":[[673,544,27,32]],"upl2_damaged":[[673,672,27,32]],"upl3":[[700,416,27,32]],"upl3_hit":[[700,544,27,32]],"upl3_damaged":[[700,672,27,32]],"upl4":[[484,448,27,32]],"upl4_hit":[[484,576,27,32]],"upl4_damaged":[[484,704,27,32]],"upl5":[[511,448,27,32]],"upl5_hit":[[511,576,27,32]],"upl5_damaged":[[511,704,27,32]],"upl6":[[538,448,27,32]],"upl6_hit":[[538,576,27,32]],"upl6_damaged":[[538,704,27,32]],"left":[[565,448,27,32]],"left_hit":[[565,576,27,32]],"left_damaged":[[565,704,27,32]],"leftd1":[[592,448,27,32]],"leftd1_hit":[[592,576,27,32]],"leftd1_damaged":[[592,704,27,32]],"leftd2":[[619,448,27,32]],"leftd2_hit":[[619,576,27,32]],"leftd2_damaged":[[619,704,27,32]],"leftd3":[[647,448,27,32]],"leftd3_hit":[[647,576,27,32]],"leftd3_damaged":[[647,704,27,32]],"leftd4":[[673,448,27,32]],"leftd4_hit":[[673,576,27,32]],"leftd4_damaged":[[673,704,27,32]],"leftd5":[[700,448,27,32]],"leftd5_hit":[[700,576,27,32]],"leftd5_damaged":[[700,704,27,32]],"leftd6":[[484,480,27,32]],"leftd6_hit":[[484,608,27,32]],"leftd6_damaged":[[484,736,27,32]],"dead":[[426,428,32,33]]},"rates":{"normal_base_anim":0.2,"hit_base_anim":0.2,"damaged_base_anim":0.2}},"twoCannon":{"frames":{"closed":[[239,429,30,42]],"closed_hit":[[239,597,30,42]],"closed_damaged":[[239,513,30,42]],"attacking":[[269,429,30,42],[299,429,30,42],[329,429,30,42],[359,429,30,42],[239,471,30,42],[269,471,30,42],[299,471,30,42],[329,471,30,42],[299,471,30,42],[269,471,30,42],[269,471,30,42],[299,471,30,42],[329,471,30,42],[299,471,30,42],[269,471,30,42],[269,471,30,42],[299,471,30,42],[329,471,30,42],[299,471,30,42],[269,471,30,42],[239,471,30,42],[359,429,30,42],[329,429,30,42],[299,429,30,42],[269,429,30,42]],"attacking_hit":[[269,597,30,42],[299,597,30,42],[329,597,30,42],[359,597,30,42],[239,639,30,42],[269,639,30,42],[299,639,30,42],[329,639,30,42],[299,639,30,42],[269,639,30,42],[269,639,30,42],[299,639,30,42],[329,639,30,42],[299,639,30,42],[269,639,30,42],[269,639,30,42],[299,639,30,42],[329,639,30,42],[299,639,30,42],[269,639,30,42],[239,639,30,42],[359,597,30,42],[329,597,30,42],[299,597,30,42],[269,597,30,42]],"attacking_damaged":[[269,513,30,42],[299,513,30,42],[329,513,30,42],[359,513,30,42],[239,555,30,42],[269,555,30,42],[299,555,30,42],[329,555,30,42],[299,555,30,42],[269,555,30,42],[269,555,30,42],[299,555,30,42],[329,555,30,42],[299,555,30,42],[269,555,30,42],[269,555,30,42],[299,555,30,42],[329,555,30,42],[299,555,30,42],[269,555,30,42],[239,555,30,42],[359,513,30,42],[329,513,30,42],[299,513,30,42],[269,513,30,42]]},"rates":{"attacking":0.155,"attacking_hit":0.155,"attacking_damaged":0.155}},"fourCannon":{"frames":{"closed":[[0,681,30,42]],"closed_hit":[[150,681,30,42]],"closed_damaged":[[300,681,30,42]],"attacking":[[30,681,30,42],[60,681,30,42],[90,681,30,42],[120,681,30,42],[0,723,30,42],[30,723,30,42],[60,723,30,42],[90,723,30,42],[120,723,30,42],[0,765,30,42],[30,765,30,42],[60,765,30,42],[90,765,30,42],[120,765,30,42],[0,807,30,42],[30,807,30,42],[60,807,30,42],[90,807,30,42],[120,807,30,42],[0,849,30,42],[30,849,30,42],[60,849,30,42],[90,849,30,42],[120,849,30,42],[0,891,30,42],[30,891,30,42],[60,891,30,42],[90,891,30,42]],"attacking_hit":[[180,681,30,42],[210,681,30,42],[240,681,30,42],[270,681,30,42],[150,723,30,42],[180,723,30,42],[210,723,30,42],[240,723,30,42],[270,723,30,42],[150,765,30,42],[180,765,30,42],[210,765,30,42],[240,765,30,42],[270,765,30,42],[150,807,30,42],[180,807,30,42],[210,807,30,42],[240,807,30,42],[270,807,30,42],[150,849,30,42],[180,849,30,42],[210,849,30,42],[240,849,30,42],[270,849,30,42],[150,891,30,42],[170,891,30,42],[210,891,30,42],[240,891,30,42]],"attacking_damaged":[[330,681,30,42],[360,681,30,42],[390,681,30,42],[420,681,30,42],[300,723,30,42],[330,723,30,42],[360,723,30,42],[390,723,30,42],[420,723,30,42],[300,765,30,42],[330,765,30,42],[360,765,30,42],[390,765,30,42],[420,765,30,42],[300,807,30,42],[330,807,30,42],[360,807,30,42],[390,807,30,42],[420,807,30,42],[300,849,30,42],[330,849,30,42],[360,849,30,42],[390,849,30,42],[420,849,30,42],[300,891,30,42],[330,891,30,42],[360,891,30,42],[390,891,30,42]]},"rates":{"attacking":0.2,"attacking_hit":0.2,"attacking_damaged":0.2}}};
const PORTRAITS={ash:[8,8,96,96],marion:[8,112,96,96],valnus:[8,216,96,96],yuan:[8,320,96,96],tetsu:[256,8,96,96]};
NATIVE.windowGun={frames:{},rates:{opening:2,closing:2,shooting:.1}};
for(const [suffix,y] of [['',291],['_hit',314],['_damaged',337]]){
 NATIVE.windowGun.frames['closed'+suffix]=[[0,y,22,23]];
 NATIVE.windowGun.frames['opening'+suffix]=row(22,y,22,23,3);
 NATIVE.windowGun.frames['closing'+suffix]=row(22,y,22,23,3).reverse();
 NATIVE.windowGun.frames['shooting'+suffix]=row(88,y,22,23,3);
}
const CHARACTER={
 ash:{file:'char-ash.png',foot:17,rate:.125,
  idle:[[14,13,19,32],[43,13,19,32]],
  leftEnter:[[16,55,17,32],[43,55,17,32]],left:[[70,55,14,32],[94,55,14,32]],
  rightEnter:[[63,97,17,32],[90,97,17,32]],right:[[15,97,14,32],[39,97,14,32]],
  charge:[[14,139,19,32],[39,139,27,32],[71,139,25,32],[101,139,25,32]],
  ready:[[14,181,25,32],[49,181,25,32]],death:[[86,185,31,26]],
  release:[[49,181,25,32],[14,181,25,32],[101,139,25,32],[71,139,25,32],[39,139,27,32],[14,139,19,32]]},
 valnus:{file:'char-valnus.png',foot:16,rate:.125,
  idle:[[0,0,31,30],[38,0,31,30]],
  leftEnter:[[0,38,26,30],[38,38,26,30]],left:[[76,38,21,30],[114,38,21,30]],
  rightEnter:[[0,76,26,30],[38,76,26,30]],right:[[76,76,21,30],[114,76,21,30]],
  charge:[[188,0,39,30],[232,0,49,30],[286,0,47,32],[338,0,31,32]],
  ready:[[374,0,31,30],[410,0,31,30],[446,0,31,30]],death:[[76,0,32,38]],
  release:[[152,122,41,37],[200,102,37,57],[246,70,37,89],[293,54,37,105],[342,38,37,121],[393,38,37,121],[434,38,39,121],
   [152,184,35,120],[192,202,31,102],[228,218,31,86],[264,250,31,54],[300,266,31,38],[336,275,31,29],[372,276,31,28],
   [152,314,31,32],[188,316,47,30],[240,317,49,29],[294,316,39,30]]},
 yuan:{file:'char-yuan.png',foot:29,rate:.1,
  idle:[[9,5,27,50],[53,5,27,50],[107,5,27,50],[159,5,27,50]],
  leftEnter:[[14,95,27,50],[61,96,27,50]],left:[[15,171,26,50],[70,171,26,50],[119,171,26,50],[168,171,26,50]],
  rightEnter:[[112,95,27,50],[163,96,27,50]],right:[[20,245,27,50],[79,246,27,50],[121,245,27,50],[171,246,27,50]],
  charge:[[18,348,23,50],[73,348,23,50],[120,348,23,50],[170,348,23,50]],
  ready:[[18,415,24,50],[73,415,24,50],[122,415,24,50],[170,415,24,50]],death:[[277,241,49,40]],
  release:[[441,364,28,46],[498,364,23,46],[541,367,22,46],[616,381,21,80],[685,374,21,112],
   [275,434,21,110],[338,419,21,131],[406,415,21,129],[453,435,21,46],[497,438,21,46],[493,502,19,46],[547,506,20,46]]},
 tetsu:{file:'char-tetsu-idle.png',foot:20,rate:.3,
  idle:grid(30,16,32,40,24,5,40,47),
  leftEnter:grid(150,24,32,40,10,5,40,47),left:grid(146,447,36,40,5,5,40,47),
  rightEnter:grid(150,23,32,45,10,5,40,47),right:grid(150,305,32,40,5,5,40,47)}
};
// Clean sprite cells only: screenshot-background regions of the raw sheets are excluded.
const EXTRA={
 ashOrb:[[292,14,40,48],[337,11,42,53],[383,10,42,52],[429,10,42,52],[292,71,40,48],[337,70,42,53],[383,70,42,52]],
 ashShard:[[398,128,10,15],[418,129,10,15],[432,137,13,13],[445,150,15,10],[451,165,13,10],[342,165,15,10],[346,147,15,10],[361,134,13,13],[380,130,10,15]],
 ashRing:[[16,251,22,24],[89,250,26,25],[168,249,32,26],[254,249,32,26],[341,249,32,26]],
 yuanClone:[[331,28,23,50],[401,26,23,50],[468,26,26,50],[539,28,26,50],[327,96,28,50],[397,96,28,50],[475,95,25,50],[546,94,23,50]],
 rocket:[[171,200,4,24],[180,200,4,24],[189,200,4,24],[198,200,5,24],[208,200,4,24],[217,200,4,24],[226,200,5,24],[236,200,4,24]],
 barrel:[[168,57,12,15],[181,57,12,15],[196,57,12,15],[210,57,12,15],[240,56,12,15],[255,56,12,15],[269,56,12,15],[284,56,12,15],[298,56,12,15],[312,56,12,15],[326,56,12,15],[341,56,12,15],[357,56,12,15],[374,56,12,15],[388,56,12,15]],
 // The source flame grows from a barrel, persists, then dissipates. Native size varies.
 flameGrow:[[44,102,25,43],[79,102,25,43],[115,102,25,43],[154,102,25,43],[194,98,26,47],[261,98,26,47],[293,98,26,47],[324,91,27,54],[358,91,27,54],[394,91,27,54],[428,91,27,54]],
 flameHold:[[263,156,30,64],[299,156,30,64],[335,160,28,61],[369,160,28,61],[402,160,28,60],[435,160,28,60],[44,224,28,60],[79,224,28,60],[117,224,28,60],[154,224,28,60]],
  flameEnd:[[44,224,28,60],[79,224,28,60],[117,224,28,60],[154,224,28,60],[44,285,25,57],[84,285,25,57],[122,285,25,57],[159,285,25,57],[44,363,24,45],[84,363,24,45],[124,363,24,45],[159,363,24,45],[46,438,18,21],[86,436,18,21],[126,436,18,21],[161,436,18,21]],
 valnusCross:[[0,255,66,66],[71,244,88,88],[165,227,118,122],[283,159,248,258],[536,0,576,576]],
 valnusCore:[[0,0,41,39],[46,0,41,39],[92,0,43,39],[140,0,41,39]],
 valnusArcLeft:[[0,263,16,20],[47,244,25,39],[116,238,29,45],[191,170,36,113],[278,44,42,239],[374,0,53,283]],
 valnusArcRight:[[27,263,18,20],[87,240,28,43],[160,238,31,45],[241,170,36,113],[336,44,42,239],[440,0,53,283]],
 trainFront:[[3,241,88,296],[116,241,88,296],[219,241,88,296],[338,241,88,296],[460,241,88,296],[614,241,88,296],[730,241,88,296],[865,241,88,296]],
 trainMid:[[4,553,87,245],[111,553,87,245]],trainBack:[[9,801,75,187],[116,801,75,187]]
};
const BOMB_DIRECTIONS=['up','upright','right','downright','down','downleft','left','upleft'];
// Ash's dedicated bomb sheet is unavailable. Keep its substitute explosion
// visible for the engine's damage lifetime, using native shared explosion cells.
const ASH_BLAST_FRAMES=NATIVE.parts.frames['medium_explosion.anim'].filter((_,i)=>i%2===0);
const ROBOT_DIRECTIONS=['down','downr1','downr2','downr3','right','rightu1','rightu2','rightu3','up','upl1','upl2','upl3','left','leftd1','leftd2','leftd3'];
const TURRET_DIRECTIONS=['down','downr1','downr2','downr3','downr4','downr5','downr6','downr7','right','rightu1','rightu2','rightu3','rightu4','rightu5','up','upl1','upl2','upl3','upl4','upl5','upl6','left','leftd1','leftd2','leftd3','leftd4','leftd5','leftd6'];
const TURRET_AIM_BOUNDS=[7.5,22.5,37.5,52.5,67.5,82.5,96.43,109.29,122.15,135.01,147.87,160.73,173.59,186.43,199.29,212.15,225.01,237.87,250.73,263.59,275.625,286.875,298.125,309.375,320.625,331.875,343.125,354.375,360];
const TURRET_AIM_NAMES=['right','rightu1','rightu2','rightu3','rightu4','rightu5','up','upl1','upl2','upl3','upl4','upl5','upl6','left','leftd1','leftd2','leftd3','leftd4','leftd5','leftd6','down','downr1','downr2','downr3','downr4','downr5','downr6','downr7','right'];
function turretFacing(x,y,target){
 const degrees=(Math.atan2(y-target.y,target.x-x)*180/Math.PI+360)%360;
 return TURRET_AIM_NAMES[TURRET_AIM_BOUNDS.findIndex(bound=>degrees<=bound)];
}
const FX_NAMES={smallExplosion:'small_explosion.anim',explosion:'small_explosion.anim',enemyDeath:'small_explosion.anim',mediumExplosion:'medium_explosion.anim',largeExplosion:'medium_explosion.anim',bossExplosion:'medium_explosion.anim',impact:'impact.anim',shotImpact:'impact.anim',playerCollision:'playercollision.anim',playerDeath:'playercollision.anim',playerStunned:'playerstunned.anim',stun:'playerstunned.anim',muzzle:'presmallshot.anim',mortarMuzzle:'prebigshot.anim'};
export function drawPortrait(target,id='marion',selected=false){
 if(!target?.getContext)return;
 const ctx=target.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,target.width,target.height);
 const image=images['select-portraits.png'];if(!image)return;
 const r=PORTRAITS[id]||PORTRAITS.marion,fit=Math.min(target.width/r[2],target.height/r[3]);
 const w=Math.round(r[2]*fit),h=Math.round(r[3]*fit);
 ctx.drawImage(image,...r,Math.floor((target.width-w)/2),Math.floor((target.height-h)/2),w,h);
}
export class Renderer{
 constructor(target){
  this.canvas=target;target.width=WIDTH;target.height=HEIGHT;
  this.ctx=target.getContext('2d',{alpha:false});this.ctx.imageSmoothingEnabled=false;
  this.loaded=false;this.assetError=null;
  this.ready=loadAssets().then(()=>{this.loaded=true;return this;}).catch(error=>{this.assetError=error.message;throw error;});
 }
 drawPortrait(target,id,selected){drawPortrait(target,id,selected);}
 background(state,upper=false){
  const ctx=this.ctx,stage=clamp(state.stage??0,0,2),sc=state.scroll;
  const t=state.mode==='attract'?(state.totalTime??0)%36:(state.stageTime??0);
  let x=0,y=0,file;
  if(!upper){ctx.fillStyle='#000';ctx.fillRect(0,0,WIDTH,HEIGHT);}
  if(stage===0){
   y=sc?.y??Math.max(0,5312-Math.floor(t*24));
   x=sc?.x??(y>=4350?320:y>=4200?320-(4350-y)*191/150:y>=3850?129-(4200-y)*69/350:60);
   if(String(sc?.phase??'').includes('train')||sc?.background==='train'){
    if(upper)return;
    const image=images['background-village-train.png'];const sy=((Math.floor(sc?.trainY??y)%image.height)+image.height)%image.height;
    const h=Math.min(HEIGHT,image.height-sy);
    blit(ctx,'background-village-train.png',[Math.round(clamp(x,0,320)),sy,WIDTH,h],0,0);
    if(h<HEIGHT)blit(ctx,'background-village-train.png',[Math.round(clamp(x,0,320)),0,WIDTH,HEIGHT-h],0,h);
    return;
   }
   file=upper?'background-village-upper.png':'background-village.png';
  }else if(stage===1){
   y=sc?.y??Math.max(0,3215-Math.floor(t*24));x=sc?.x??0;
   if(!upper)y=sc?.lowerY??Math.floor(y*.75);
   file=upper?'background-mine-upper.png':'background-mine.png';
  }else{y=sc?.y??Math.max(0,1357-Math.floor(t*33));x=sc?.x??0;file=upper?'background-castle-upper.png':'background-castle.png';}
  blit(ctx,file,[Math.round(x),Math.round(y),WIDTH,HEIGHT],0,0);
 }
 train(state){
  const tr=state.train;if(!tr||tr.active===false)return;
  const a=age(tr),x=tr.x??68,front=tr.frontY??tr.front_y??tr.y??-730;
  blit(this.ctx,'train.png',frame(EXTRA.trainFront,a,.5),x,front);
  blit(this.ctx,'train.png',frame(EXTRA.trainMid,a,.5),x,tr.midY??tr.middleY??front+261);
  blit(this.ctx,'train.png',frame(EXTRA.trainBack,a,.5),x+5,tr.backY??front+488);
 }
 player(state){
  const p=state.player;if(!p)return;
  const m=p.motion||{},name=m.name||'idle',t=tick(m.frameTick),lifeTick=tick(m.lifeTick);
  // The source blink cycle is local to respawn/invulnerability, not wall time.
  const blinkTick=name==='respawn'?lifeTick:tick(p.invincibleTick??m.invincibleTick??lifeTick);
  if(name!=='death'&&(name==='respawn'||p.invincible>0)&&blinkTick%6<4)return;
  const id=state.character||'marion';
  if(id==='marion'){
   const names={idle:'idle','left-enter':'tleft',left:'left','right-enter':'tright',right:'right','charge-finish':'completingcharge','charge-ready':'shotcharged',death:'dying',stun:'tilting',respawn:'idle',exit:'idle'};
   const key=names[name]||'idle',charge=key==='completingcharge'||key==='shotcharged';
   centered(this.ctx,'marion-atlas.png',source('player',key,t,key!=='completingcharge'&&key!=='dying'),p.x,p.y,charge?[14,18]:[14,13]);
   return;
  }
  const c=CHARACTER[id]||CHARACTER.ash,weapon=WEAPONS[id]||WEAPONS.ash;
  let frames=c.idle,file=c.file,rate=c.rate,loop=true,local=t;
  const release=Number.isFinite(m.releaseTick)?m.releaseTick:-1;
  if(name==='death'){frames=c.death||[c.idle[0]];loop=false;}
  else if(name==='charge-finish'){frames=c.charge||c.idle;rate=frames.length/weapon.finishTicks;loop=false;}
  else if(name==='charge-ready'){frames=c.ready||c.idle;rate=.25;}
  else if(c.release&&release>=0&&release<weapon.releaseTicks){
   frames=c.release;local=release;rate=frames.length/weapon.releaseTicks;loop=false;
  }else if(id==='tetsu'&&release>=0&&release<weapon.releaseTicks){
   frames=c.idle;local=release;rate=c.rate;
  }else if(name==='stun'){
   const side=Math.floor(t/4)%4;frames=side===1?(c.leftEnter||c.idle):side===3?(c.rightEnter||c.idle):c.idle;
   if(id==='tetsu'&&(side===1||side===3))file='char-tetsu-'+(side===1?'left':'right')+'.png';
  }else if(name.startsWith('left')||name.startsWith('right')){
   const side=name.startsWith('left')?'left':'right';frames=c[side+(name.endsWith('enter')?'Enter':'')]||c.idle;
   if(id==='tetsu'){file='char-tetsu-'+side+'.png';rate=name.endsWith('enter')?1:.3;loop=!name.endsWith('enter');}
  }
  const r=frame(frames,local,rate,loop);centered(this.ctx,file,r,p.x,p.y,[r[2]/2,r[3]-c.foot]);
 }
 enemy(e,state){
  if(e.dead&&!e.renderDead)return;
  const ctx=this.ctx,m=e.motion||{},t=tick(m.frameTick??e.ageTicks??(e.t??0)*60);
  const key=e.spriteKey||e.variant||e.type,damaged=e.damagedHp!=null?e.hp<=e.damagedHp:e.maxHp&&e.hp/e.maxHp<.3;
  const suffix=e.hit>0?'_hit':damaged&&age(e)%20===0?'_damaged':'';
  const target=state.player||{x:112,y:280};
  const aim=(x,y,n)=>((Math.round(Math.atan2(target.x-x,target.y-y)/(2*Math.PI)*n)%n)+n)%n;
  if(key==='greenRobot'||key==='robot'||(e.type==='boss'&&state.stage===0&&!String(key).startsWith('trump'))){
   const body=e.dead?'dead':/walk|retreat|move|enter/.test(m.name||'')?'walk_backward':'stand';
   const bodyKey=body+(!e.dead?suffix:''),bodyFrames=NATIVE.greenRobot.frames[bodyKey]||NATIVE.greenRobot.frames[body];
   const r=frame(bodyFrames,t,body==='walk_backward'?(m.name==='walk-backward'?.15:.3):.1);
   centered(ctx,'enemies-atlas.png',r,e.x,e.y);
   if(!e.dead){
    for(let i=0;i<2;i++){const x=e.x+(i?18:-18),y=e.y-15;
     const index=Array.isArray(m.angleIndex)?m.angleIndex[i]:(i===1?m.angleIndex2:m.angleIndex);
     const dir=ROBOT_DIRECTIONS[((index??aim(x,y,16))%16+16)%16];
     centered(ctx,'enemies-atlas.png',source('greenRobot',dir+suffix,t)||source('greenRobot',dir,t),x,y);
    }
   }
  }else if(String(key).startsWith('trump')||e.type==='boss'){
   const group=NATIVE[key]?key:['trumpFirst','trumpSecond','trumpThird'][clamp(state.stage??0,0,2)];
   const moving=/attack|open|fire|shoot/.test(m.name||'')||e.telegraph>0;
   const clip=(moving?'attacking':'stand')+suffix;
   centered(ctx,'enemies-atlas.png',source(group,clip,t)||source(group,'stand',t),e.x,e.y);
  }else if(key==='windowGun'){
   const name=m.name==='closing'?'closing':/open/.test(m.name||'')?'opening':/shoot|attack|fire/.test(m.name||'')?'shooting':'closed';
   centered(ctx,'enemies-atlas.png',source('windowGun',name+suffix,t,name==='shooting'),e.x,e.y);
  }else if(key==='twoCannon'||key==='fourCannon'||key==='2CannonTurret'||key==='4CannonTurret'){
   const group=key.startsWith('4')?'fourCannon':key.startsWith('2')?'twoCannon':key;
   const clip=(/attack|open|fire/.test(m.name||'')?'attacking':'closed')+suffix;
   centered(ctx,'enemies-atlas.png',source(group,clip,t,false),e.x,e.y);
  }else if(e.type==='turret'||key==='rotatingTurret'){
   const base=suffix==='_hit'?'hit_base_anim':suffix==='_damaged'?'damaged_base_anim':'normal_base_anim';
   centered(ctx,'enemies-atlas.png',source('rotatingTurret',base,t),e.x,e.y+3);
   // The turret sheet has 28 unequal angle bins; the robot uses 16. Do not
   // index these frames with the engine's generic 16-direction aim index.
   const dir=turretFacing(e.x,e.y,target);
   centered(ctx,'enemies-atlas.png',source('rotatingTurret',dir+suffix,t),e.x,e.y-8);
  }else{
   const group=NATIVE[key]?key:NATIVE[e.type]?e.type:'fighter';
   const motion=m.name;let clip=group==='flyingGunner'?'staying':group==='zeppelin'&&e.hp<e.maxHp*.4?'fly2':'fly',local=t;
   if(group==='flyingGunner'&&e.pathIndex!=null){
    const side=[1,2,4].includes(e.option)?'left':'right',phase=e.pathIndex;
    clip=phase===5?'staying':'arriving_'+side+({2:'1',3:'2',4:'3',6:'3',7:'2'}[phase]??'');
    local=tick(e.pathAge??t);
   }
   if(NATIVE[group].frames[motion])clip=motion;
   centered(ctx,'enemies-atlas.png',source(group,clip,local,clip!=='arriving_left1'),e.x,e.y);
  }
  if(e.telegraph>0){
   const big=e.type==='boss',a=tick(m.telegraphAgeTicks??(m.telegraphTick!=null?6-m.telegraphTick:m.phaseTick??t));
   centered(ctx,'particles-atlas.png',source('parts',big?'prebigshot.anim':'presmallshot.anim',a,false),e.x,e.y+(big?22:12));
  }
 }
 shot(s,state){
  const ctx=this.ctx,id=s.character||state.character||'marion',type=s.spriteKey||s.type||'',t=age(s);
  if(type==='bombWave'||s.type==='bombWave'){
   const i=((s.direction??0)%8+8)%8,key='bombshot_'+BOMB_DIRECTIONS[i]+'.anim';
   // Cardinal waves settle; diagonal frames carry their authored rotation.
   const loop=i===1||i===3||i===5;
   centered(ctx,'particles-atlas.png',source('parts',key,s.animTick??t,loop),s.x,s.y);return;
  }
  if(type==='rabbit'||type==='fireRabbit'||type==='marionCharge'){centered(ctx,'particles-atlas.png',source('parts','chargedbeam.anim',t),s.x,s.y);return;}
  if(type==='yuanClone'||type==='clone'){centered(ctx,'char-yuan.png',frame(EXTRA.yuanClone,t,.25),s.x,s.y);return;}
  if(type==='tetsuBarrel'||type==='barrel'){centered(ctx,'charbomb-tetsu.png',frame(EXTRA.barrel,t,.5),s.x,s.y);return;}
  if(type==='tetsuFlame'||type==='napalm'||type==='flame'){this.flame(s);return;}
  if(type==='valnusCross'||type==='crossLaser'){if(s.axis!=='horizontal')this.cross(s);return;}
  if(type==='ashBomb'){centered(ctx,'char-ash.png',frame(EXTRA.ashOrb,t,.15),s.x,s.y);return;}
  if(type==='ashBlast'){centered(ctx,'particles-atlas.png',frame(ASH_BLAST_FRAMES,t,ASH_BLAST_FRAMES.length/(s.lifeTicks??90),false),s.x,s.y);return;}
  if(type==='ashCharge'||type==='energyBall'||(id==='ash'&&(type==='beam'||type==='charge'))){centered(ctx,'char-ash.png',frame(EXTRA.ashOrb,t,.25),s.x,s.y);return;}
  if(type==='ashShard'||type==='energyShard'){
   const direction=clamp(Math.round(Math.atan2(Math.abs(s.vx??0),Math.abs(s.vy??1))*8/Math.PI),0,4);
   const index=(s.vx??0)<0?[0,8,7,6,5][direction]:direction,r=EXTRA.ashShard[index];
   if(s.vy>0){ctx.save();ctx.translate(Math.round(s.x),Math.round(s.y));ctx.scale(1,-1);centered(ctx,'char-ash.png',r,0,0);ctx.restore();}
   else centered(ctx,'char-ash.png',r,s.x,s.y);return;
  }
  if(type==='valnusArc'||type==='waveArc'||type==='valnusLaser'){
   const left=s.side==='left'||s.side===-1||s.lane==='left'||s.direction<0||s.vx<0;
   const frames=left?EXTRA.valnusArcLeft:EXTRA.valnusArcRight,r=frame(frames,t,.25,false);
   centered(ctx,'charshot-valnus.png',r,s.x,s.y,[r[2]/2,r[3]-140]);return;
  }
  // Rocket fists and the staff are already included in the anchored player pose.
  if(type==='rocketFist'||type==='fist'||type==='yuanStaff'||type==='staff'||(id==='yuan'&&type==='beam'))return;
  if(id==='marion'){
   if(type==='orb'||type==='star'||type==='marionStar'){centered(ctx,'particles-atlas.png',NATIVE.parts.frames['star.anim'][0],s.x,s.y);return;}
   const level=type==='marionWide'||s.power===2||s.power===4?'lv2':'lv1';
   const side=s.lane==='left'||s.vx<-8?'left':s.lane==='right'||s.vx>8?'right':'';
   const fi=((s.burstFrame??s.frameIndex??0)%3+3)%3;
   centered(ctx,'particles-atlas.png',NATIVE.parts.frames['marionbeam'+side+'_'+level+'['+fi+'].anim'][0],s.x,s.y);return;
  }
  if(id==='ash'){
   if(type==='sub'||type==='ring'||type==='ashRing'){centered(ctx,'char-ash.png',frame(EXTRA.ashRing,t,.2,false),s.x,s.y);return;}
   centered(ctx,'char-ash.png',[175,29,3,29],s.x,s.y);return;
  }
  if(id==='valnus'){centered(ctx,'char-valnus.png',[67,114,3,24],s.x,s.y);return;}
  if(id==='yuan'){
   if(type==='sub'||type==='sword'||type==='yuanSword')centered(ctx,'char-yuan.png',frame([[360,225,11,30],[384,225,11,30],[412,225,11,30],[439,225,11,30],[465,225,11,30]],t,.25),s.x,s.y);
   else centered(ctx,'char-yuan.png',[638,32,3,25],s.x,s.y);return;
  }
  centered(ctx,'charshot-tetsu.png',type==='chargeRocket'||type==='rocket'||type==='tetsuRocket'?frame(EXTRA.rocket,t,.5):[80,3,7,41],s.x,s.y);
 }
 bullet(b){centered(this.ctx,'particles-atlas.png',source('parts',(b.type==='mortar'||b.spriteKey==='bigshot'||(b.r??2)>3)?'bigshot.anim':'smallshot.anim',age(b)),b.x,b.y);}
 item(i){const key=i.type==='power'?'powerup.anim':i.type==='bomb'?'bomb.anim':'coin.anim';centered(this.ctx,'particles-atlas.png',source('parts',key,age(i)),i.x,i.y);}
 flame(e){
  const t=age(e),duration=e.durationTicks??e.lifeTicks??180;let frames,local;
  if(e.phase==='end'||t>duration-52){frames=EXTRA.flameEnd;local=e.phase==='end'?(e.phaseTick??t):t-(duration-52);}
  else if(t<22){frames=EXTRA.flameGrow;local=t;}else{frames=EXTRA.flameHold;local=t-22;}
  const r=frame(frames,local,.5,frames===EXTRA.flameHold);
  centered(this.ctx,'charbomb-tetsu.png',r,e.x,e.y,[r[2]/2,r[3]-8]);
 }
 cross(e){
  const t=age(e),duration=e.durationTicks??e.lifeTicks??150;
  if(t<20){centered(this.ctx,'charbomb-valnus.png',frame(EXTRA.valnusCross,t,.25,false),e.x,e.y);return;}
  // The clean native 576px cross is clipped by the 224×320 viewport, never shrunk.
  if(t<duration-16||t%4<2)centered(this.ctx,'charbomb-valnus.png',EXTRA.valnusCross[4],e.x,e.y);
  centered(this.ctx,'charbomb-valnus.png',frame(EXTRA.valnusCore,t-20,.25),e.x,e.y);
 }
 effect(e){
  const type=e.type||'',t=age(e);if(e.durationTicks!=null&&t>=e.durationTicks)return;
  if(type==='ashBlast'){centered(this.ctx,'particles-atlas.png',frame(ASH_BLAST_FRAMES,t,ASH_BLAST_FRAMES.length/(e.durationTicks??90),false),e.x,e.y);return;}
  if(type==='ashBomb'||type==='tetsuBarrel'||type==='bombWave'){this.shot(e,{character:e.character});return;}
  if(type==='valnusCross'||type==='crossLaser'){this.cross(e);return;}
  if(type==='tetsuFlame'||type==='napalm'){this.flame(e);return;}
  if(type==='yuanClone'||type==='clone'){centered(this.ctx,'char-yuan.png',frame(EXTRA.yuanClone,t,.25),e.x,e.y);return;}
  if(type==='magicSpark'||type==='spark'){
   const variation=((e.variant??e.direction??0)%4+4)%4;
   centered(this.ctx,'particles-atlas.png',source('parts','magicspark['+variation+'].anim',t,false),e.x,e.y);return;
  }
  const key=FX_NAMES[type]||(/death|explosion|Explosion/.test(type)?(e.scale>1.5?'medium_explosion.anim':'small_explosion.anim'):null);
  if(key)centered(this.ctx,'particles-atlas.png',source('parts',key,t,false),e.x,e.y);
 }
 digits(value,x,y,yellow=false,width=7){
  const text=String(Math.max(0,Math.floor(value||0))).padStart(width,' '),file=yellow?'font-yellow.png':'font-white.png',h=yellow?11:12;
  for(let i=0;i<text.length;i++){const k=' 1234567890'.indexOf(text[i]);if(k>=0)blit(this.ctx,file,[k*8,0,8,h],x+i*8,y);}
 }
 hud(state){
  blit(this.ctx,'hud-atlas.png',[0,0,15,12],5,6);this.digits(state.score,20,6);
  for(let i=0;i<Math.min(Math.max(0,(state.lives??0)-1),7);i++)blit(this.ctx,'hud-atlas.png',[15,0,13,13],5+i*16,21);
  for(let i=0;i<Math.min(state.bombs??0,8);i++)blit(this.ctx,'hud-atlas.png',[15,15,12,13],6+i*16,300);
  blit(this.ctx,'title-game.png',source('player','startbutton',state.tick??(state.totalTime??0)*60),117,6);
 }
 render(state={},options={}){
  const ctx=this.ctx;ctx.imageSmoothingEnabled=false;
  if(!this.loaded){ctx.fillStyle='#000';ctx.fillRect(0,0,WIDTH,HEIGHT);return;}
  const ground=e=>e.type==='turret'||e.spriteKey==='greenRobot'||e.variant==='greenRobot';
  this.background(state);
  for(const e of state.enemies||[])if(ground(e))this.enemy(e,state);
  this.background(state,true);this.train(state);
  for(const e of state.enemies||[])if(!ground(e))this.enemy(e,state);
  for(const i of state.items||[])this.item(i);
  for(const s of state.shots||[])this.shot(s,state);
  this.player(state);
  for(const b of state.bullets||[])this.bullet(b);
  // Events are created and aged in the fixed-step simulation, including off-screen frames.
  for(const e of state.effects||[])this.effect(e);
  if(state.mode!=='attract')this.hud(state);
  if(options.hitboxes){ctx.strokeStyle='#00ff00';ctx.lineWidth=1;
   for(const e of state.enemies||[]){
    if(e.hitW&&e.hitH)ctx.strokeRect(Math.round(e.x-e.hitW/2),Math.round(e.y-e.hitH/2),e.hitW,e.hitH);
    else{ctx.beginPath();ctx.arc(Math.round(e.x),Math.round(e.y),e.r||8,0,Math.PI*2);ctx.stroke();}}
   if(state.player&&state.player.lifeState!=='death'){
    const p=state.player,w=p.hitW??RULES.playerHitbox,h=p.hitH??RULES.playerHitbox;
    ctx.strokeStyle='#fff';ctx.strokeRect(Math.round(p.x-w/2),Math.round(p.y-h/2),w,h);}}
  if(options.scanlines===true){ctx.fillStyle='rgba(0,0,0,.09)';for(let y=0;y<HEIGHT;y+=2)ctx.fillRect(0,y,WIDTH,1);}
 }
}
