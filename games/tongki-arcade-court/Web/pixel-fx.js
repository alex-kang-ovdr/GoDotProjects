import {NATIVE_PALETTE} from './native-art.js';

/**
 * Palette-indexed effect frames for the 320×224 recreation.
 * Only BALL_ROWS[0] preserves pixels from the native school capture, with
 * neighbouring court/skin pixels masked. Remaining frames are new pixel art.
 * Official manual p14 and gameplay captures establish the white charge ball,
 * flattened dash ball and compact white/yellow/orange/red fire ball, but not
 * their complete frame timing. These discrete clips are reconstruction data,
 * not an extracted ROM atlas. No vector antialiasing, alpha fades or runtime
 * rotation/scaling is used. Every animation clock comes from active engine ticks.
 */
const P={'.':0,K:6,k:33,b:32,o:34,y:35,w:11,r:19,R:20,c:28,B:18,d:29,D:30,s:31,a:22};
const RGB=NATIVE_PALETTE.map(c=>c==='transparent'?null:[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)]);
const freezeClip=(type,label,layer,timings)=>{
 let tick=0;const frames=timings.map(([ticks,phase],frame)=>({frame,ticks,phase}));
 const markers=frames.map(f=>{const m={tick,phase:f.phase};tick+=f.ticks;return m;});
 return Object.freeze({type,label,layer,frames:Object.freeze(frames.map(Object.freeze)),totalTicks:tick,markers:Object.freeze(markers.map(Object.freeze)),loop:false,provenance:'authored'});
};
export const FX_CLIPS=Object.freeze(Object.fromEntries([
 ['launch','슛 릴리스','above',[[2,'release'],[2,'swish'],[3,'follow'],[3,'clear']]],
 ['pass','패스 릴리스','above',[[2,'release'],[3,'swish'],[3,'clear']]],
 ['catch','캐치','above',[[2,'clamp'],[3,'flash'],[3,'settle'],[4,'clear']]],
 ['receive','패스 받기','above',[[2,'clamp'],[3,'settle'],[3,'clear']]],
 ['hit','피격','above',[[2,'contact'],[2,'burst'],[3,'split'],[3,'scatter'],[4,'clear']]],
 ['guard','가드','above',[[2,'contact'],[2,'deflect'],[3,'split'],[4,'clear']]],
 ['ko','아웃','above',[[4,'contact'],[5,'stars'],[6,'stars'],[7,'scatter'],[8,'settle'],[8,'clear']]],
 ['jump','점프','ground',[[2,'push'],[3,'spread'],[4,'settle'],[4,'clear']]],
 ['land','착지','ground',[[2,'contact'],[3,'spread'],[4,'settle'],[5,'clear']]],
 ['dash','대시','ground',[[2,'push'],[3,'spread'],[3,'settle'],[3,'clear']]],
 ['bounce','공 바운드','ground',[[2,'contact'],[2,'spread'],[3,'settle'],[3,'clear']]],
 ['charge','필살 준비','above',[[2,'white'],[2,'white'],[2,'ready'],[2,'ready']]],
 ['counter','반격 준비','above',[[2,'white'],[3,'ready'],[3,'ready'],[4,'ready']]],
 ['formation','포메이션','above',[[2,'release'],[2,'swish'],[3,'follow'],[4,'clear']]],
 ['entry','내야 진입','ground',[[2,'push'],[3,'spread'],[4,'settle'],[4,'clear']]],
 ['result','라운드 종료','above',[[4,'stars'],[5,'stars'],[6,'scatter'],[7,'clear']]]
].map(a=>[a[0],freezeClip(...a)])));
const ALIASES={dust:'land',flash:'charge',special:'launch',spark:'hit',impact:'hit'};
export const fxType=type=>FX_CLIPS[type]?type:(ALIASES[type]||'hit');
export function sampleFx(type,tick=0){
 const clip=FX_CLIPS[fxType(type)],elapsed=Math.max(0,Math.floor(tick)||0);
 const localTick=Math.min(clip.totalTicks-1,elapsed);let at=0,descriptor=clip.frames[clip.frames.length-1];
 for(const f of clip.frames){if(localTick<at+f.ticks){descriptor=f;break;}at+=f.ticks;}
 return {frame:descriptor.frame,phase:descriptor.phase,localTick,frameTick:localTick-at,totalTicks:clip.totalTicks,done:elapsed>=clip.totalTicks};
}

// Each stamp is an explicit integer bitmap. Composite frames below only place
// these fixed pixels; fragments never interpolate or use a render-time clock.
const S={
 point:['w'],
 spark:['..w..','..w..','wwwww','..w..','..w..'],
 star:['...y...','...y...','..yyy..','yywwwyy','.ywwwy.','..y.y..','.y...y.'],
 tinyStar:['..y..','yywyy','.www.','.y.y.','y...y'],
 chip:['yw','yy'],
 warmChip:['oy','oo'],
 dustSmall:['.ss.','saaa','dsss'],
 dust:['...ss..','.ssaass','saaasss','ssssddd','.ddddd.'],
 dustWide:['..sss....','.saaass..','saaasssss','ssssssddd','.ddddddd.'],
 swish0:['.....ww.','...ww.w.','..w...w.','.w....w.','w.....w.','w....w..','w...w...','.www....'],
 swish1:['......ww.','....ww.w.','...w...w.','..w....w.','.w.....w.','w......w.','w.....w..','w....w...','.w.ww....','..w......'],
 swish2:['.......w','.....ww.','...ww...','..w.....','.w......','w.......','w.......'],
 dashLine:['yyyyyyyyy','..wwwww..'],
 jumpLine:['..wwwww','wwww...'],
 clamp0:['ww....ww','w......w','........','........','w......w','ww....ww'],
 clamp1:['wwww........wwww','w..............w','w..............w','................','................','................','................','w..............w','w..............w','wwww........wwww'],
 clamp2:['www............www','w................w','..................','..................','..................','..................','..................','..................','w................w','www............www'],
 guard0:['...cwwc...','..cw..wc..','.cw....wc.','cw......wc','cw......wc','.cw....wc.','..cw..wc..','...cwwc...'],
 guard1:['...ccwwcc...','..cw....wc..','.cw......wc.','cw........wc','cw........wc','cw........wc','.cw......wc.','..cw....wc..','...ccwwcc...'],
 guard2:['..cww......','cw.........','w..........','...........','...........','...........','..........w','.........wc','......wwc..'],
 contact:['....w....','...www...','.w.www.w.','..wwwww..','wwwwwwwww','..wwwww..','.w.www.w.','...www...','....w....'],
 burst:[
 '..........y..........','...o.....ywy.....o...','....oy..yywyy..yo....','....oyyywwwwwyyyo....','.....yywwwwwwwyy.....','..o..yywwwwwwwyy..o..','...oyywwwwwwwwwyyo...','....ywwwwwwwwwwwy....','..oywwwwwwwwwwwwwyo..','oyyywwwwwwwwwwwwwyyyo','..oywwwwwwwwwwwwwyo..','....ywwwwwwwwwwwy....','...oyywwwwwwwwwyyo...','..o..yywwwwwwwyy..o..','.....yywwwwwwwyy.....','....oyyywwwwwyyyo....','....oy..yywyy..yo....','...o.....ywy.....o...','..........y..........'],
 split:[
 '.........yy.........','...o....ywy....o....','....oy..ywyy..yo....','....oyyw..wyyyyo....','.....yw....wwyy.....','..o.yw......ww.y.o..','...yw........ww.y...','..yw..........wwy...','oyy............wyyyo','..yw..........wwy...','...yw........ww.y...','..o.yw......ww.y.o..','.....yw....wwyy.....','....oyyw..wyyyyo....','....oy..ywyy..yo....','...o....ywy....o....','.........yy.........'],
 fire0:[
 '......rrrrrr......','....rroooooorr....','...rooyyyyyoorr...','..rooyyyyyyyyor...','.rooyyywwwyyyyor..','rrooyywwwwwyyyorr.','rooyywwwwwwwyyyor.','royywwwwwwwwyyyorr','royywwwwwwwwyyyorr','rooyywwwwwwwyyyor.','rrooyywwwwwyyyorr.','.rooyyywwwyyyyor..','..rooyyyyyyyyor...','...rooyyyyyoorr...','....rroooooorr....','......rrrrrr......'],
 fire1:[
 '.......rrrr.......','.....rroooorr.....','...rrooyyyyyoor...','..rooyyyyyyyyorr..','.rooyyyywwyyyyorr.','.royyywwwwwwyyyor.','rroyywwwwwwwwyyor.','royywwwwwwwwwyyorr','royywwwwwwwwwyyorr','rroyywwwwwwwwyyor.','.royyywwwwwwyyyor.','.rooyyyywwyyyyorr.','..rooyyyyyyyyorr..','...rrooyyyyyoor...','.....rroooorr.....','.......rrrr.......'],
 white:[
 '....wwwwww....','..wwwwwwwwww..','.wwwwwwwwwwww.','wwwwwwwwwwwwww','wwwwwwwwwwwwww','wwwwwwwwwwwwww','wwwwwwwwwwwwww','wwwwwwwwwwwwww','wwwwwwwwwwwwww','wwwwwwwwwwwwww','.wwwwwwwwwwww.','..wwwwwwwwww..','....wwwwww....'],
 dashBall0:[
 '.....bbbbbbbb.....','...bboooooooobb...','..booyybYYWYYoob..','.booyybYYWWWYYoob.','booyybYYYYWYYYYoob','booybYYYYYYYYYYoob','.boybYYYYYYbYYoob.','..booyYYYYbYYoob..','...bboYYbYYoobb...','.....bbbbbbbb.....'],
 dashBall1:[
 '.....bbbbbbbb.....','...bboooooooobb...','..booYYWYYbYYoob..','.booYYWWWYYbYYoob.','booYYYYWYYYYbYYoob','booYYYYYYYYYYbYoob','.booYYbYYYYYYboob.','..booYYbYYYYYoob..','...bboYYbYYoobb...','.....bbbbbbbb.....']
};
// Uppercase Y/W are accepted aliases so the source ball's seam layout stays
// visually readable alongside its original colour names.
P.Y=P.y;P.W=P.w;
const BALL_ROWS=[
 ['.....bbbb.....','..kbbooobbbb..','.koooYWbYYoob.','koooYWbYYWYoob','kooYWbYYWWWobb','oooYbYYYYWYboo','bbbbYYYYYYbYoo','ooYWbYYYYbYWoo','booYbYYYbYYWoo','kooYWbYbYYYYob','kbooYWbYYYYob.','.kbooYYboook..','..kkbooobbk...'],
 ['.....bbbb.....','..kbbooobbbb..','.koobYWYYYbob.','koooYbYYYbYoob','kooYWYbYbWWobb','oooYYYYbYWYboo','ooooYYbYbYYYoo','ooYWYbYYYbYWoo','booYbYYYYYbWoo','kooYWYYYYYYbob','kbooYWYYYYYbb.','.kbooYYbooOk..','..kkbooobbk...'],
 ['.....bbbb.....','..kbbooobbbb..','.koooYWbYYoob.','koooYbYYbWYoob','kooYbYYYWWbobb','ooobYYYYWYYboo','bbYYYYYYYYYYbb','ooYWYYYYYYYWoo','booYYYYYYYbWoo','kooYWYYYbYYob','kbooYWbYYYYob.','.kbooYYboook..','..kkbooobbk...'],
 ['.....bbbb.....','..kbbooobbbb..','.koooYWYYYbob.','koobYWYYYbYoob','kobYWYYYbWWobb','oooYYYYbYWYboo','ooooYYbYYYYYoo','ooYWYbYYYYYWoo','booYbYYYYYYWoo','kooYWbYYYYYob','kbooYWbYYYYob.','.kbooYYboook..','..kkbooobbk...']
];
// Normalize only a hand-authored orange marker; no colours outside the palette.
P.O=P.o;
const DIRECTIONS=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
const grid=(w=48,h=48)=>({w,h,p:new Uint8Array(w*h)});
const put=(g,x,y,value)=>{x=Math.round(x);y=Math.round(y);if(x>=0&&y>=0&&x<g.w&&y<g.h)g.p[y*g.w+x]=value;};
function stamp(g,rows,x,y,mirror=false,map=null){const w=Math.max(...rows.map(r=>r.length));for(let yy=0;yy<rows.length;yy++)for(let xx=0;xx<rows[yy].length;xx++){const ch=rows[yy][xx],idx=(map&&map[ch])??P[ch];if(idx)put(g,x+(mirror?w-1-xx:xx),y+yy,idx);}}
function at(g,name,x,y,mirror=false,map=null){stamp(g,S[name],24+x,24+y,mirror,map);}
function canvasFor(g,mirror=false){
 const canvas=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(g.w,g.h):document.createElement('canvas');canvas.width=g.w;canvas.height=g.h;
 const c=canvas.getContext('2d'),image=c.createImageData(g.w,g.h);
 for(let y=0;y<g.h;y++)for(let x=0;x<g.w;x++){const col=RGB[g.p[y*g.w+x]];if(!col)continue;const i=(y*g.w+(mirror?g.w-1-x:x))*4;image.data[i]=col[0];image.data[i+1]=col[1];image.data[i+2]=col[2];image.data[i+3]=255;}
 c.putImageData(image,0,0);return canvas;
}
function dustFrame(g,type,f){
 const sets={
 jump:[[['dustSmall',-6,-2],['dustSmall',3,-2]],[['dust',-10,-4],['dust',4,-4]],[['dustSmall',-12,-3],['dustSmall',9,-3]],[['dustSmall',-14,-2],['point',11,-1]]],
 land:[[['dust',-7,-3],['dust',2,-3]],[['dustWide',-13,-4],['dustWide',5,-4]],[['dust',-16,-3],['dust',10,-3]],[['dustSmall',-17,-2],['dustSmall',14,-2]]],
 dash:[[['dustSmall',-7,-2]],[['dust',-12,-4],['dustSmall',-5,-1]],[['dust',-17,-3],['dustSmall',-10,-2]],[['dustSmall',-19,-2],['point',-12,-1]]],
 bounce:[[['dustSmall',-2,-2]],[['dustSmall',-6,-3],['dustSmall',3,-3]],[['dustSmall',-8,-2],['dustSmall',6,-2]],[['point',-8,-1],['point',9,-1]]]
 };
 for(const[name,x,y]of sets[type][f])at(g,name,x,y,false,name==='point'?{w:P.s}:null);
}
function effectFrame(type,f){
 const g=grid();
 if(['jump','land','dash','bounce','entry'].includes(type)){dustFrame(g,type==='entry'?'dash':type,f);return g;}
 if(type==='launch'||type==='pass'||type==='formation'){
  const parts=[['swish0',-11,-8],['swish1',-13,-9],['swish2',-15,-8],['swish2',-17,-7]][f];
  if(parts)at(g,...parts,false,type==='formation'?{w:P.y}:null);
  if(type==='formation'&&f<3)at(g,'swish2',-7,-11,false,{w:P.w});return g;
 }
 if(type==='charge'||type==='counter'){
  // The verified ready cue is a pure-white ball. Only two small peripheral
  // pixels mark its rising transition; the held aura supplies the white ball.
  if(f===0){at(g,'point',-9,-5);at(g,'point',8,4);}
  if(f===1&&type==='counter'){at(g,'point',-10,3);at(g,'point',9,-4);}return g;
 }
 if(type==='catch'||type==='receive'){
  if(f===0)at(g,'clamp0',-4,-3);
  if(f===1)at(g,'clamp1',-8,-5);
  if(f===2)at(g,'clamp2',-9,-5);
  if(f===3){at(g,'point',-10,-4);at(g,'point',10,4);}return g;
 }
 if(type==='guard'){
  if(f<3)at(g,`guard${f}`,-(f===1?6:5),-4);
  else{at(g,'point',-8,-6,false,{w:P.c});at(g,'point',8,6);}return g;
 }
 if(type==='hit'){
  if(f===0)at(g,'contact',-4,-4);
  if(f===1)at(g,'burst',-10,-9);
  if(f===2)at(g,'split',-10,-8);
  if(f===3){at(g,'chip',-11,-10);at(g,'warmChip',9,-8);at(g,'chip',11,7);at(g,'warmChip',-10,8);}
  if(f===4){at(g,'point',-13,-11,false,{w:P.o});at(g,'point',12,9,false,{w:P.y});}return g;
 }
 if(type==='ko'||type==='result'){
  const k=type==='result'?f+1:f;
  if(k===0)at(g,'contact',-4,-9);
  const positions=[[],[[-11,-23],[5,-18]],[[-13,-18],[8,-23]],[[-9,-23],[9,-15]],[[-7,-19],[6,-23]],[[-5,-21],[7,-18]]];
  for(const[x,y]of positions[Math.min(5,k)]||[])at(g,k>=4?'tinyStar':'star',x,y);
  // KO is anchored at the feet. A separate low dust row never covers the face.
  if(type==='ko'&&f<4)dustFrame(g,'land',f);return g;
 }
 return g;
}
function octant(vx=0,vy=0){if(!vx&&!vy)return 0;return (Math.round(Math.atan2(vy,vx)/(Math.PI/4))+8)%8;}
function directionalStroke(g,dir,back,side,length,color){
 // Eight precomputed integer directions: all pixels are cached once per
 // frame. Ball seam bitmaps are never rotated, interpolated or rescaled.
 const [dx,dy]=DIRECTIONS[dir],nx=-dy,ny=dx;
 for(let i=0;i<length;i++)put(g,24-dx*(back+i)+nx*side,24-dy*(back+i)+ny*side,color);
}
function ballFrame(kind,f,dir){
 const g=grid();
 if(kind==='fire')at(g,f%2?'fire1':'fire0',-9,-8);
 else if(kind==='special')at(g,'white',-7,-6);
 else if(kind==='dash'){
  // The manual's dash shot is visibly flattened. Vertical/diagonal motion
  // keeps the round ball; short eight-direction stroke bitmaps indicate speed.
  if(dir===0||dir===4)at(g,f%2?'dashBall1':'dashBall0',-9,-5,dir===4);
  else stamp(g,BALL_ROWS[f%4],17,18);
  directionalStroke(g,dir,12,-3,5,P.y);directionalStroke(g,dir,11,3,4,P.w);
 }else{
  if(kind==='jump'){directionalStroke(g,dir,11,-4,4,P.w);directionalStroke(g,dir,12,3,3,P.y);}
  if(kind==='formation'){directionalStroke(g,dir,12,-5,5,P.y);directionalStroke(g,dir,10,0,7,P.w);directionalStroke(g,dir,12,5,5,P.y);}
  stamp(g,BALL_ROWS[f%4],17,18);
 }
 return g;
}
export class PixelFX{
 constructor(){this.cache=new Map();this.provenance={palette:'Native school capture RGB palette',captured:['Masked normal-ball frame 0'],authored:'Spin, dash, fire and effect frame bitmaps; timings are reconstructed',reference:'Official Mega Drive Mini 2 manual p14, direct original gameplay captures'};}
 getEffectFrame(type,frame=0,dir=1){type=fxType(type);frame=Math.max(0,Math.min(FX_CLIPS[type].frames.length-1,Math.floor(frame)||0));const mirror=dir<0,key=`fx:${type}:${frame}:${mirror}`;if(!this.cache.has(key))this.cache.set(key,canvasFor(effectFrame(type,frame),mirror));return this.cache.get(key);}
 getBallFrame(kind='normal',frame=0,dir=0){if(!['normal','dash','jump','fire','formation','special'].includes(kind))kind='normal';frame=(Math.floor(frame)||0)%4;dir=((Math.floor(dir)||0)%8+8)%8;const key=`ball:${kind}:${frame}:${dir}`;if(!this.cache.has(key))this.cache.set(key,canvasFor(ballFrame(kind,frame,dir)));return this.cache.get(key);}
 drawEffect(ctx,e,cam=0){
  const type=fxType(e.type),tick=Number.isFinite(e.ageFrame)?e.ageFrame:Math.floor((e.t||0)*60+1e-6),sample=sampleFx(type,tick);
  // Honour engine expiry; clips hold their authored final bitmap until then.
  // This tolerates a game rule selecting a longer event duration than the art.
  if(Number.isFinite(e.ttlFrames)&&tick>=e.ttlFrames)return;
  const frame=this.getEffectFrame(type,sample.frame,e.dir??1);ctx.imageSmoothingEnabled=false;
  const x=Math.round(e.x-cam),y=Math.round(e.y-(e.z||0));
  ctx.drawImage(frame,x-24+(e.dir<0?1:0),y-24);return sample;
 }
 drawBall(ctx,b,cam=0){
  if(!b||b.mode==='hidden')return;
  const tick=Number.isFinite(b.fxFrame)?b.fxFrame:Math.floor((b.age||0)*60+1e-6);
  let kind=b.mode==='shot'?(b.shotKind|| (b.special?'special':'normal')):'normal';
  if(kind==='counter')kind=b.attackType==='fire'?'fire':'special';
  const frameIndex=b.mode==='held'?0:Math.floor(tick/(b.mode==='pass'?4:2))%4;
  const direction=octant(b.vx||0,b.vy||0),frame=this.getBallFrame(kind,frameIndex,direction);
  ctx.imageSmoothingEnabled=false;ctx.drawImage(frame,Math.round(b.x-cam)-24,Math.round(b.y-(b.z||0))-24);
 }
 drawHeldAura(ctx,p,b,cam=0){
  if(!p||!b||b.mode!=='held'||b.holder!==p.id)return;
  // The white cue has no decorative expanding rings: the source ball itself
  // becomes solid white only for the engine's exact charge/counter interval.
  if(!p.whiteReadyKind)return;
  const frame=this.getBallFrame('special',0,0);ctx.drawImage(frame,Math.round(b.x-cam)-24,Math.round(b.y-(b.z||0))-24);
 }
}
