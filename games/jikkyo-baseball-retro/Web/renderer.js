/* Native 256×224 renderer. Original-reference palette and masked sprites;
 * reconstructed live scene/animation. See pixel94.js for asset provenance. */
import {Raster,PixelFont,SPRITES,rgb} from './pixel94.js';
import {quantizeFrame} from './palette94.js';
import {MOTION_SPRITES,MOTION_CEL_COUNTS,spriteForActor} from './motion-sprites.js';
import {SIM_HZ,MOTION_TIMING,CLIPS,sampleClip,FIELD_BASES,FIELD_POSITIONS} from './timing.js';
import {PRESENTATION_SPRITES,PRESENTATION_TIMING,BATTING_GEOMETRY,pitchPoint,contactPoint,getPresentationInfo} from './presentation94.js';
const W=256,H=224;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*(3-2*t);
const PITCH={changeup:'チェンジアップ',fastball:'ストレート',slider:'スライダー',curve:'カーブ',fork:'フォーク'};
const RESULT={single:'ヒット',double:'ツーベース',triple:'スリーベース',home_run:'ホームラン',fly_out:'アウト',ground_out:'アウト',foul:'ファウル',strike:'ストライク',ball:'ボール',strikeout:'三振',walk:'フォアボール'};
const POSITION={'중견수':'センター','유격수':'ショート','우익수':'ライト','1루수':'ファースト','3루수':'サード','좌익수':'レフト','2루수':'セカンド','포수':'キャッチャー','투수':'ピッチャー'};
const C={white:'#f8f8f8',sand:'#f0e8b8',sand2:'#d8c898',blue:'#1800b8',darkBlue:'#000078',lightBlue:'#4848f8',grass:'#90b048',field:'#689028',soil:'#704828',black:'#000000'};
function shade(n){return clamp(Math.round(n/8)*8,0,248)}
function packed(r,g,b){return (0xff000000|(shade(b)<<16)|(shade(g)<<8)|shade(r))>>>0}
function hash(x,y){return ((Math.imul(x+73,374761393)^Math.imul(y+19,668265263))>>>0)%13}

export class BaseballRenderer {
 static metrics={nativeWidth:W,nativeHeight:H,displayAspect:4/3};
 constructor(canvas){this.canvas=canvas;canvas.width=W;canvas.height=H;this.ctx=canvas.getContext('2d',{alpha:false});this.ctx.imageSmoothingEnabled=false;this.r=new Raster(W,H);this.font=new PixelFont();this.image=this.ctx.createImageData(W,H);this.imagePixels=new Uint32Array(this.image.data.buffer);this._stillKey=null;this._lastLeft=false;this.zone={x:114,y:185,w:22,h:14};this.background=this._background();this.fieldBackground=this._fieldBackground();this.metrics={...BaseballRenderer.metrics};}
 getMetrics(){return {...this.metrics,motionCels:{...MOTION_CEL_COUNTS},nativeCallout:{width:54,height:20,colors:2},presentationTiming:{...PRESENTATION_TIMING}}}
 getPresentationInfo(s,options={}){return getPresentationInfo(s,options)}
 getMotionInfo(s){
  const frame=s.frame??Math.floor((s.time||0)*SIM_HZ),phaseFrame=s.phaseFrame??Math.floor((s.windup||0)*MOTION_TIMING.pitchRelease);
  const pitchFrame=s.phase==='windup'?phaseFrame:MOTION_TIMING.pitchRelease+(s.pitch?.frame??Math.floor((s.pitch?.progress||0)*(s.pitch?.duration||1)*SIM_HZ));
  const pitcher=s.motion?.pitcher||(s.pitch&&['windup','pitch','contact'].includes(s.phase)?sampleClip('pitch',pitchFrame):sampleClip('ready',frame));
  const batter=s.motion?.batter||(s.swing?sampleClip(s.swing.bunt?'bunt':'swing',s.swing.frame??Math.floor((s.swing.progress||0)*CLIPS.swing.durationFrames)):sampleClip('ready',frame));
  const catcher=s.motion?.catcher||sampleClip(s.phase==='result'&&!s.fieldPlay&&s.lastPitch?'catch':'ready',phaseFrame);
  const fielder=s.motion?.fielder||sampleClip('ready',frame);
  return {frame,phase:s.phase,phaseFrame,pitcher,batter,catcher,fielder,stage:s.fieldPlay?.stage||s.phase,celCounts:{...MOTION_CEL_COUNTS}};
 }
 _cel(asset,x,y,flip=false){if(asset)this.r.blit(asset,Math.round(x)-(flip?asset.w-1-asset.anchorX:asset.anchorX),Math.round(y)-asset.anchorY,{flip})}
 screenToAim(clientX,clientY){const b=this.canvas.getBoundingClientRect(),x=(clientX-b.left)*W/b.width,y=(clientY-b.top)*H/b.height,z=this.zone;return{x:clamp((x-z.x)/(z.w/2),-1.65,1.65),y:clamp((y-z.y)/(z.h/2),-1.65,1.65)}}
 render(s,options={}){
  if(!s)return;
  this.motion=this.getMotionInfo(s);
  this.presentation=this.getPresentationInfo(s,options);this.renderOptions=options;
  const left=s.batter?.hand==='L';this._lastLeft=left;this.zone={x:left?142:114,y:185,w:22,h:14};
  if(s.paused||!s.running||s.phase==='ended'){const key=JSON.stringify([s.phase,s.running,s.paused,s.time,s.frame,s.phaseFrame,s.motion,s.inning,s.half,s.innings,s.score,s.lines,s.balls,s.strikes,s.outs,s.bases,s.batter,s.pitcher,s.aim,s.power,s.pitchCharging,s.pitchCharge,s.pitchType,s.pitch,s.windup,s.swing,s.fieldPlay,s.message,s.lastResult,s.lastPitch,s.userBatting,s.userPitching,s.teams?.map(t=>t.short),options]);if(this._stillKey===key)return;this._stillKey=key}else this._stillKey=null;
  if(s.phase==='change')this._change(s,options);else if(s.phase==='ended')this._end(s);else{
   if(s.fieldPlay&&['field','result'].includes(s.phase))this._field(s,options);else this._batting(s,options);
   if(this.presentation.callout)this._result(s,options);
  }
  quantizeFrame(this.r.pixels);
  if(options.crt){for(let y=1;y<H;y+=2)for(let x=0;x<W;x++){const i=y*W+x,v=this.r.pixels[i];this.r.pixels[i]=packed((v&255)*.875,((v>>>8)&255)*.875,((v>>>16)&255)*.875)}}
  this.imagePixels.set(this.r.pixels);this.ctx.putImageData(this.image,0,0);
 }
 _text(text,x,y,size=11,extra={}){return this.font.draw(this.r,text,x,y,{size,...extra})}
 _team(s,i){return s.teams?.[i]||{name:'TEAM',short:i?'WAV':'COM'}}
 _mark(s,i){return this._team(s,i).short.slice(0,1)}
 _texture(r,x0,y0,w,h,kind='soil',depth=0){for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++){const n=hash(x,y),v=n<2?-8:n>10?8:0;if(kind==='grass'){r.dot(x,y,n<3?'#78b048':n<5?'#88a838':'#90b048')}else{const t=clamp((y+depth-78)/146,0,1);r.dot(x,y,packed(mix(128,72,t)+v,mix(88,40,t)+v*.65,mix(48,16,t)+v*.45))}}}
 _background(){
  const r=new Raster(W,H);this._texture(r,0,0,256,224);this._texture(r,0,64,256,14,'grass');
  // Top three-camera strip: exact native divider rows and panel boundaries.
  this._texture(r,0,0,80,14,'grass');this._texture(r,176,0,80,14,'grass');this._texture(r,0,14,80,48,'soil',66);this._texture(r,176,14,80,48,'soil',66);
  r.rect(81,0,94,14,'#005828');r.rect(81,0,94,3,'#185808');for(let x=83;x<175;x+=37)r.rect(x,0,1,18,'#004820');
  for(let y=13;y<28;y++)for(let x=81;x<175;x++)r.dot(x,y,(x+y)%4===0?'#287838':y<20?'#588828':'#88a838');
  this._texture(r,81,28,94,34,'soil',56);
  r.line(0,32,61,62,C.sand,1);r.line(0,34,58,62,C.sand2,1);r.line(255,32,194,62,C.sand,1);r.line(255,34,197,62,C.sand2,1);
  r.ellipse(23,39,8,2,C.sand2);r.polygon([[18,37],[26,36],[32,39],[23,41]],C.sand);r.ellipse(233,39,8,2,C.sand2);r.polygon([[225,39],[231,36],[239,37],[234,41]],C.sand);
  for(const pts of [[[85,48],[112,48],[111,59],[82,59],[85,48]],[[144,48],[169,48],[173,59],[145,59],[144,48]]])for(let i=1;i<pts.length;i++)r.line(...pts[i-1],...pts[i],C.sand,1);
  r.polygon([[122,52],[134,52],[137,54],[127,56],[119,54]],C.sand);
  r.rect(79,0,1,62,'#b0b0f8');r.rect(80,0,1,62,'#4880f8');r.rect(174,0,1,62,'#b0b0f8');r.rect(175,0,1,62,'#4880f8');r.rect(0,62,256,1,'#b0b0f8');r.rect(0,63,256,1,'#4880f8');
  // Entire main camera is dirt below the narrow grass band, as in the original.
  r.ellipse(128,112,43,10,'#684020');r.ellipse(128,110,36,7,'#785028');r.ellipse(128,109,28,5,'#885830');
  for(let y=104;y<118;y++)for(let x=94;x<163;x++)if(((x-128)/36)**2+((y-110)/8)**2<1&&hash(x,y)>10)r.dot(x,y,'#805028');
  r.polygon([[119,108],[134,108],[137,110],[118,111]],'#f0e8b8');
  r.line(0,176,127,205,C.sand2,2);r.line(255,176,128,205,C.sand2,2);r.line(0,175,127,204,C.sand,1);r.line(255,175,128,204,C.sand,1);
  for(const pts of [[[32,194],[101,194],[101,221],[19,221],[32,194]],[[153,194],[220,194],[237,221],[152,221],[153,194]]])for(let i=1;i<pts.length;i++)r.line(...pts[i-1],...pts[i],C.sand,2);
  r.polygon([[114,204],[139,204],[141,207],[126,211],[112,208]],C.sand2);r.polygon([[115,203],[137,203],[140,206],[126,209],[113,207]],'#f0f0f0');
  return r;
 }
 _fieldBackground(){
  const r=new Raster(512,448);r.clear(C.field);
  for(let y=0;y<448;y++)for(let x=0;x<512;x++){const fair=y<380+.675*(x-320)&&y<380-.675*(x-320),dirt=((x-322)/230)**2+((y-288)/190)**2<1&&y<380+.675*(x-320)+14&&y<380-.675*(x-320)+14;const n=hash(x,y);r.dot(x,y,dirt?(n===0?'#885030':C.soil):fair?(n===0?'#709828':C.field):'#307828')}
  r.line(0,164,320,380,C.sand,1);r.line(320,380,511,251,C.sand,1);
  r.ellipse(323,292,32,21,'#785030');r.ellipse(323,291,25,15,'#805830');r.ellipse(323,291,18,10,'#886038');r.rect(316,291,10,2,C.sand);
  for(const [x,y] of [[190,291],[325,202],[452,291]]){r.ellipse(x,y+1,9,4,'#a08050');r.polygon([[x,y-4],[x+7,y],[x,y+4],[x-7,y]],C.sand)}
  r.polygon([[314,377],[326,377],[327,380],[320,384],[313,380]],C.white);
  for(const pts of [[[304,376],[311,372],[319,380],[312,385],[304,376]],[[327,372],[336,377],[329,385],[321,380],[327,372]]])for(let i=1;i<pts.length;i++)r.line(...pts[i-1],...pts[i],C.sand,1);
  // Deep outfield fence and seats are visible only as the camera follows long hits.
  for(let x=0;x<512;x++){const y=Math.round(36+((x-300)/22)**2);r.line(x,y,x,y+8,'#004820');r.dot(x,y,'#000000');r.dot(x,y+9,'#080808');if(x%7===0)r.line(x,y+2,x,y+9,'#107030');for(let k=1;k<4;k++){const yy=y-k*7;if(yy>=0){r.rect(x,yy,2,3,(x+k)%3?'#b0b0a0':'#e8c840')}}}
  return r;
 }
 _panel(x,y,w,h,color,amount=.22){const r=this.r,v=rgb(color);for(let yy=Math.max(0,y);yy<Math.min(H,y+h);yy++)for(let xx=Math.max(0,x);xx<Math.min(W,x+w);xx++){const i=yy*W+xx,p=r.pixels[i];r.pixels[i]=packed(mix(p&255,v&255,amount),mix((p>>>8)&255,(v>>>8)&255,amount),mix((p>>>16)&255,(v>>>16)&255,amount))}}
 _insets(s){
  const r=this.r,left=this._lastLeft,pose=this.motion.batter.pose,bunt=s.swing?.bunt;
  r.blit(SPRITES.umpire,118,6);
  const catchPose=['catch','gather','receive','reach'].includes(this.motion.catcher.pose)?'receive':'ready';
  this._cel(spriteForActor('catcher',catchPose),128,54);
  this._cel(spriteForActor('batterSmall',pose,0,{bunt}),left?99:157,58,!left);
  if(s.bases?.[2])r.blit(SPRITES.batterSmall,19,10,{flip:true,scaleX:.8,scaleY:.8});
  if(s.bases?.[0])r.blit(SPRITES.batterSmall,214,10,{scaleX:.8,scaleY:.8});
  if(s.bases?.[1]){r.rect(157,31,4,2,'#f8f800');r.line(159,29,159,34,'#f8f800')}
  const aim=s.pitch?.released?s.pitch.target:s.userPitching?s.aim:(s.pitch?.target||s.aim||{x:0,y:0});
  const mx=Math.round(128+(aim?.x||0)*4),my=Math.round(45+(aim?.y||0)*3)+(catchPose==='receive'?1:0);
  r.blit(MOTION_SPRITES.catcherMitt,mx-8,my-6);
 }
 _pitcher(s){const pose=this.motion.pitcher.pose;this._cel(spriteForActor('pitcher',pose),128,111);if((s.pitcher?.stamina??100)<60){const t=Math.floor((s.frame||0)/6)%6;if(t<4){const x=143,y=84+t*2;this.r.dot(x,y,'#78d8d8');this.r.dot(x,y+1,'#c8e0f8');if(s.pitcher.stamina<35)this.r.dot(113,86+t*2,'#78d8d8')}}if(this.renderOptions.dust!==false&&pose==='stride')this._dust(114,112,this.motion.pitcher.poseFrame,-1)}
 _batter(s){const track=this.motion.batter,point=contactPoint(s,this.zone),aimX=(point.x-(this._lastLeft?142:113))*(this._lastLeft?1:-1),aimY=point.y-185;this._cel(spriteForActor('batter',track.pose,track.frame,{bunt:!!s.swing?.bunt,aimX,aimY}),this._lastLeft?210:45,210,!this._lastLeft)}
 _batting(s,options){this.r.copy(this.background);this._insets(s);this._pitcher(s);this._swingEffect(s,options);this._batter(s);this._zone(s,options);this._pitch(s,options);this._contact(s,options);this._hud(s)}
 _zone(s,options){
  if(['change','ended'].includes(s.phase))return;const r=this.r,z=this.zone;
  if(options.showZone!==false){const color='#c03828',x=z.x-z.w/2,y=z.y-z.h/2;r.line(x,y,x+z.w,y,color);r.line(x,y+z.h,x+z.w,y+z.h,color);r.line(x,y,x,y+z.h,color);r.line(x+z.w,y,x+z.w,y+z.h,color);for(let i=1;i<3;i++)r.line(x,y+z.h*i/3,x+z.w,y+z.h*i/3,'#a03828')}
  const x=Math.round(z.x+(s.aim?.x||0)*z.w/2),y=Math.round(z.y+(s.aim?.y||0)*z.h/2);
  if(s.userPitching){r.line(x-4,y,x+4,y,'#f0e8b8');r.line(x,y-3,x,y+3,'#f0e8b8');r.dot(x,y,C.white)}else{const w=s.power?2:5,h=2;r.line(x-w,y-h,x+w,y-h,'#f8d848');r.line(x-w,y+h,x+w,y+h,'#f8d848');r.line(x-w,y-h,x-w,y+h,'#f8d848');r.line(x+w,y-h,x+w,y+h,'#f8d848');r.line(x-1,y-1,x+1,y+1,'#f8f890');r.line(x+1,y-1,x-1,y+1,'#f8f890')}
 }
 _pitchPoint(p,t){return pitchPoint(p,t,this.zone)}
 _pitch(s,options){if(!s.pitch||s.phase!=='pitch')return;const r=this.r,p=s.pitch,t=p.progress||0,b=this._pitchPoint(p,t);if(options.showTrail&&t>.16){for(let i=2;i>0;i--){const o=this._pitchPoint(p,Math.max(0,t-.018*i));r.dot(o.x,o.y,i===1?'#d8c898':'#a08858')}}r.ellipse(b.x,b.groundY,t>.68?2:1,1,'#482810');r.ellipse(b.x,b.y,b.radius,b.radius,'#f0e8b8');r.dot(b.x,b.y-1,'#f8f8f8');if(t>.72)r.dot(b.x+1,b.y,'#d08850')}
 _swingEffect(s,options){if(options.effects===false||s.swing?.bunt||this.motion.batter.pose!=='accelerate')return;const p=contactPoint(s,this.zone),d=this._lastLeft?-1:1;this.r.line(p.x-d*21,p.y-11,p.x-d*15,p.y-7,'#d8c898');this.r.line(p.x-d*16,p.y-15,p.x-d*12,p.y-11,'#c0a878')}
 _contact(s,options){
  if(s.phase!=='contact'||!s.swing?.contact)return;
  const r=this.r,t=s.phaseFrame||0,p=contactPoint(s,this.zone),x=p.x,y=p.y;
  if(t<3){r.dot(x,y,'#f8f8f8');if(options.effects!==false){r.line(x-3-t,y,x-2,y,'#f8f880');r.line(x+2,y,x+3+t,y,'#f8f880');r.line(x,y-3-t,x,y-2,'#f8f880');if(t===1){r.dot(x-3,y+3,'#f0c038');r.dot(x+3,y-3,'#f0c038')}}}
  else{const launch=s.swing.launch,angle=launch?.angle??0,age=t-2,dx=Math.round(Math.sin(angle)*age*3),dy=Math.round(age*(s.swing.bunt?1:2+(launch?.height??20)/22));r.ellipse(x+dx,y-dy,1,1,C.white);r.dot(x+dx,y+Math.round(age*.5),'#482810')}
 }
 _mood(x,y,stamina=100){const r=this.r,color=stamina<35?'#80b8d8':stamina<60?'#e8a050':'#e8e880';r.ellipse(x,y,6,6,color);r.dot(x-2,y-1,'#585028');r.dot(x+2,y-1,'#585028');r.line(x-2,y+3,x+2,y+3,'#787030');r.dot(x-3,y-4,'#f8f8b0')}
 _hud(s){
  const r=this.r,left=this._lastLeft;
  this._panel(7,65,75,37,'#686848',.5);this._panel(6,103,31,29,'#686848',.55);
  this._text(`${s.inning||1}回${s.half==='bottom'?'裏':'表'}`,32,66,12);
  this._text(`${this._mark(s,0)} ${s.score?.[0]||0}-${s.score?.[1]||0} ${this._mark(s,1)}`,9,83,13);
  r.rect((s.battingTeam??0)===0?9:64,99,10,1,'#f0d0a0');
  const countGlyphs={S:['0111','1000','0110','0001','1110'],B:['1110','1001','1110','1001','1110'],O:['0110','1001','1001','1001','0110']};
  for(const [i,name,count,total,color] of [[0,'S',s.strikes||0,2,'#f0a030'],[1,'B',s.balls||0,3,'#c8d080'],[2,'O',s.outs||0,2,'#e06028']]){const glyph=countGlyphs[name],yy=104+i*8;for(let y=0;y<5;y++)for(let x=0;x<4;x++)if(glyph[y][x]==='1')r.rect(7+x,yy+y-1,3,3,C.black);for(let y=0;y<5;y++)for(let x=0;x<4;x++)if(glyph[y][x]==='1')r.dot(8+x,yy+y,C.white);for(let n=0;n<total;n++){const x=20+n*7,y=107+i*8;r.ellipse(x,y,2,2,count>n?color:'#101010');r.dot(x-1,y-1,count>n?'#f8e8a0':'#c8c8c8')}}
  r.polygon([[227,65],[234,70],[231,75],[225,73],[225,70],[222,70]],'#0000e8');r.line(227,66,231,70,'#60c0f8');this._text('2',227,68,7,{edge:null});
  this._panel(182,80,74,35,'#787048',.44);r.rect(183,81,73,14,'#b8b0c0');this._text(s.pitcher?.name||'投 手',185,83,12);this._mood(248,88,s.pitcher?.stamina??100);
  this._text(`${s.pitcher?.pitchCount||0}球 K ${s.pitcher?.strikeouts||0}`,184,99,11);
  const bx=left?7:176;this._panel(bx,144,79,50,'#787858',.5);r.rect(bx,145,66,14,'#c8c878');
  this._text(`${(s.battingIndex?.[s.battingTeam??0]||0)+1}${s.batter?.name||'打 者'}`,bx+1,146,12);this._mood(bx+65,151,100);
  const avg=typeof s.batter?.avg==='number'?s.batter.avg.toFixed(3).slice(2):'300';this._text(`率.${avg} ${s.batter?.hr||0}本`,bx+1,163,10);this._text(POSITION[s.batter?.position]||'センター',bx+7,179,11);
  if(s.userPitching){this._text(PITCH[s.pitchType]||'ストレート',128,214,9,{align:'center'})}
  if(s.power&&s.userBatting)this._text('強振',this.zone.x,198,8,{align:'center',color:'#f8e878'});
  if(s.lastPitch&&s.phase==='result'&&!s.fieldPlay)this._text(`${Math.round(s.lastPitch.speed||145)} km/h`,128,126,12,{align:'center'});
 }
 _world(distance,angle){return{x:320+Math.sin(angle)*distance*2.85,y:380-Math.cos(angle)*distance*2.75}}
 _dust(x,y,age,dir=1){if(age<0||age>=8)return;const step=Math.floor(age/3),r=this.r;r.dot(x-dir*(1+step),y-step,'#c0a878');if(age>1)r.rect(x-dir*(4+step*2),y-1-step,2,1,step<2?'#d8c898':'#988058');if(age>3)r.dot(x-dir*(7+step),y+1,'#988058')}
 _offscreenFielders(s,camX,camY){
  const r=this.r,p=s.fieldPlay;
  for(const [index,label]of [[6,'L'],[7,'C'],[8,'R']]){const f=p.fielders?.[index];if(!f)continue;const sx=f.x-camX,sy=f.y-camY;if(sx>=8&&sx<=248&&sy>=24&&sy<=216)continue;
   const dx=sx-128,dy=sy-112,scale=Math.min(116/Math.max(1,Math.abs(dx)),102/Math.max(1,Math.abs(dy))),x=Math.round(clamp(128+dx*scale,9,246)),y=Math.round(clamp(112+dy*scale,8,210)),selected=p.selected===index;
   if(selected&&Math.floor((s.frame||0)/8)%2===1)continue;
   const a=Math.atan2(dy,dx),ax=Math.round(Math.cos(a)),ay=Math.round(Math.sin(a)),color=selected?'#0000f8':'#f80000';
   r.line(x-ax*3,y-ay*3,x+ax*3,y+ay*3,color,2);r.line(x+ax*3,y+ay*3,x-ax+ay*2,y-ay-ax*2,color,2);r.line(x+ax*3,y+ay*3,x-ax-ay*2,y-ay+ax*2,color,2);
   this._text(label,x-2+(ax<0?7:ax>0?-7:0),y+(ay<0?6:ay>0?-10:-2),5,{edge:null});
  }
 }
 _fieldCatchEffect(s,camX,camY,options){
  if(options.effects===false)return;const p=s.fieldPlay,e=p.lastFieldEvent;let age=p.stage==='receive'?p.stageFrame||0:e?p.frame-e.frame+(s.phase==='result'?s.phaseFrame||0:0):p.stageFrame||0;
  if(age<0||age>=PRESENTATION_TIMING.catchFlash)return;if(!e&&!['catch','gather','receive'].includes(p.stage))return;
  const f=p.fielders?.[e?.fielder??p.possession];if(!f)return;const dir=f.action?.dir?.x<0?-1:1,x=Math.round(f.x-camX+(f.pose==='dive'?dir*12:5)),y=Math.round(f.y-camY-(f.lift||0)-(f.pose==='jump'?27:8));
  this.r.dot(x-3-age,y-2,'#f8f8f8');this.r.dot(x+3+age,y,'#f0e8b8');if(age<2)this.r.dot(x,y-4,'#f8f8f8');
 }
 _field(s,options){
  const r=this.r,p=s.fieldPlay;if(!p)return;
  // Engine positions and possession are authoritative: one ball, one runner set.
  const ball=p.ball||{...this._world((p.distance||40)*(p.progress||0),p.angle||0),z:0,visible:true,owner:null};
  const elapsed=p.frame??Math.floor((p.progress||0)*(p.duration||2)*SIM_HZ),camera=this.presentation.camera,camX=camera.x,camY=camera.y;
  r.crop(this.fieldBackground,camX,camY);
  const selected=p.selected??p.fielder?.index??0,fielders=p.fielders||FIELD_POSITIONS.map((a,index)=>({...a,index,pose:'ready',frame:0}));
  const actors=fielders.map(a=>({...a,type:'fielder'}));
  for(const runner of p.runners||[])if(!runner.scored&&!runner.out)actors.push({...runner,type:'runner'});
  actors.sort((a,b)=>a.y-b.y||(a.type==='runner'?1:-1));
  for(const a of actors){
   let pose=a.pose||'ready',frame=a.frame||0,target=p.landing||ball,back=false,flip=false;
   if(a.type==='runner'){
    const route=a.route??a.from??0,next=Math.min(4,Math.floor(route)+1),retreat=!!a.returning||p.runnerCommand==='retreat';
    target=FIELD_BASES[retreat?Math.max(0,Math.ceil(route)-1):next];
    pose=a.arrived||p.runnerCommand==='hold'?'ready':'run';frame=(s.frame||elapsed)+(a.id||0)*3;
   }else if(pose==='throw'){target=p.throw?.to||ball;pose=p.stage==='throw'?sampleClip('throw',frame).pose:'release';}
   else if(pose==='receive'){pose=sampleClip('receive',frame).pose;target=p.throw?.from||ball;}
   else if(pose==='gather'||pose==='catch'){pose=sampleClip(pose==='catch'?'catch':'gather',frame).pose;}
   if(a.action?.type==='dive')target={x:a.x+a.action.dir.x*20,y:a.y+a.action.dir.y*20};
   back=target.y<a.y-3;flip=target.x<a.x;
   if(pose==='follow')pose='release';if(pose==='reach')pose='receive';if(pose.startsWith('run'))pose='run';
   const x=Math.round(a.x-camX),y=Math.round(a.y-camY),lift=a.lift||0;
   if(lift>0||pose==='dive')r.ellipse(x,y,pose==='dive'?7:4,1,'#482810');
   const dirt=((a.x-322)/230)**2+((a.y-288)/190)**2<1;
   if(options.dust!==false&&dirt){if(pose==='run')this._dust(x-(flip?-1:1)*4,y+1,frame%12,flip?-1:1);else if(pose==='dive'||pose==='recover')this._dust(x-(flip?-1:1)*7,y+1,pose==='recover'?Math.max(0,frame-(a.action?.activeFrames||16)):frame,flip?-1:1)}
   this._cel(spriteForActor('fielder',pose,frame,{back}),x,y-lift,flip);
   if(a.type==='fielder'&&a.index===selected){r.polygon([[x-3,y-27-lift],[x+3,y-27-lift],[x,y-23-lift]],'#f0c038')}
  }
  // A held ball is represented by the glove cel, never floating above its owner.
  if(ball.visible!==false&&ball.owner===null){const x=Math.round(ball.x-camX),y=Math.round(ball.y-camY);r.ellipse(x,y,(ball.z||0)>12?2:1,1,'#482810');r.ellipse(x,y-Math.round(ball.z||0),1,1,C.sand);r.dot(x,y-Math.round(ball.z||0)-1,C.white)}
  this._fieldCatchEffect(s,camX,camY,options);this._offscreenFielders(s,camX,camY);
  this._text('OUT',17,25,7,{edge:null});for(let n=0;n<2;n++){r.ellipse(44+n*8,28,3,3,n<(s.outs||0)?'#e85830':'#b8c868');r.dot(43+n*8,27,C.sand)}
  r.polygon([[231,17],[234,22],[231,28],[228,22]],'#0018e8');this._text('2',229,19,7,{edge:null});
  this._text(s.teams?.[1-(s.battingTeam??0)]?.players?.[selected]?.name||'外野手',16,196,12);
  this._diamond(s,208,192,35,22,p);
  // Home-run/out banners begin with the rules result, never before the event.
 }
 _diamond(s,x,y,w,h,play=null){const r=this.r,points=[[x,y+h],[x+w,y],[x,y-h],[x-w,y],[x,y+h]];for(let i=0;i<4;i++)r.line(...points[i],...points[i+1],C.white);for(let base=1;base<=3;base++){const[bx,by]=points[base],occupied=play?(play.runners||[]).some(v=>!v.out&&!v.scored&&v.arrived&&Math.abs((v.route||0)-base)<.01):s.bases?.[base-1];r.rect(bx-1,by-1,3,3,occupied?'#f8e850':'#f8f8f8')}r.rect(x-1,y+h-1,3,3,C.white);if(play)for(const a of play.runners||[]){if(a.out||a.scored)continue;const route=clamp(a.route??a.from??0,0,4),seg=Math.min(3,Math.floor(route)),f=route>=4?1:route-seg,px=mix(points[seg][0],points[seg+1][0],f),py=mix(points[seg][1],points[seg+1][1],f);r.rect(px-1,py-1,3,3,'#f8d848')}}
 _result(s,options={}){const call=this.presentation.callout;if(options.callouts===false||!call?.visible)return;if(call.native){this.r.blit(PRESENTATION_SPRITES.out,97,99);return}const text=RESULT[call.kind]||s.message?.title||'';if(!text)return;this._text(text,128,99,text.length>8?16:call.kind==='home_run'?20:18,{align:'center',color:'#f88860',edge:'#c84020'});}
 _scoreboard(s,x=17,y=169,w=215){const r=this.r;const columns=Math.max(9,Math.min(12,s.inning||1)),first=22,cw=(w-first-16)/columns;r.rect(x-2,y-2,w+4,49,'#a0e890');r.rect(x,y,w,46,'#7060c0');r.rect(x,y,first,46,'#6860a8');for(let row=0;row<3;row++)r.line(x,y+row*15,x+w,y+row*15,'#c0b0f0');for(let i=0;i<columns;i++)this._text(i+1,x+first+Math.round(i*cw)+3,y+1,10);this._text('計',x+w-14,y+1,11,{color:'#f8d838'});for(let team=0;team<2;team++){this._text(this._mark(s,team),x+3,y+16+team*15,11);for(let i=0;i<columns;i++){const val=s.lines?.[team]?.[i];if(val!==null&&val!==undefined)this._text(val,x+first+Math.round(i*cw)+4,y+16+team*15,10)}this._text(s.score?.[team]||0,x+w-12,y+16+team*15,11)}}
 _change(s){
  const r=this.r;r.clear('#58e080');
  if(!this.changeBackdrop){
   const m=new Raster(164,146);m.clear('#307828');
   for(let y=0;y<66;y++)for(let x=0;x<90;x++)if(y<64-x*.75)m.dot(x,y,hash(x,y)===0?'#885030':'#704828');
   m.line(0,52,70,0,C.sand);m.line(0,47,63,0,C.sand);m.line(84,0,83,5,C.white);m.line(83,5,95,12,C.white);m.line(0,124,6,131,C.white);m.line(0,131,4,127,C.white);
   for(let x=97;x<164;x++){const y=246-x;m.line(x,y,x,145,'#000000');m.line(x,y,x,y+4,'#005028');m.dot(x,y+5,'#107030');if(x%5===0)m.line(x,y+6,x,145,'#707070');for(let yy=y+9;yy<146;yy+=8)m.rect(x,yy,2,2,(x+yy)%3?'#f0c038':'#b0b0a0');}
   m.ellipse(22,102,8,4,C.white);m.ellipse(22,102,7,3,'#307828');this.changeBackdrop=m;
   const badge=new Raster(62,54);badge.ellipse(31,27,25,17,C.white);this.font.draw(badge,'チェンジ',31,22,{size:10,align:'center',color:'#0000f8',edge:'#f8c000'});const tilted=new Raster(62,54),a=-.55,c=Math.cos(a),sn=Math.sin(a);for(let y=0;y<54;y++)for(let x=0;x<62;x++){const dx=x-31,dy=y-27,sx=Math.round(c*dx+sn*dy+31),sy=Math.round(-sn*dx+c*dy+27);if(sx>=0&&sx<62&&sy>=0&&sy<54)tilted.pixels[y*62+x]=badge.pixels[sy*62+sx];}this.changeBadge=tilted;
  }
  r.rect(79,7,169,151,'#28c060');r.blit(this.changeBackdrop,82,10);
  const t=clamp((s.phaseFrame||0)/90,0,1),step=s.frame||s.phaseFrame||0;
  this._cel(spriteForActor('fielder','run',step),130-Math.round(t*13),59+Math.round(t*17));this._cel(spriteForActor('fielder','run',step+6,{back:true}),150-Math.round(t*10),111+Math.round(t*18));r.blit(this.changeBadge,136,52);
  r.blit(PRESENTATION_SPRITES.logo,16,8);r.blit(PRESENTATION_SPRITES.next,8,56);r.rect(8,78,64,53,'#7060c0');const team=s.teams?.[s.battingTeam??0];for(let i=0;i<3;i++){const n=((s.battingIndex?.[s.battingTeam??0]||0)+i)%9;this._text(`${n+1}${team?.players?.[n]?.name||'打者'}`,8,81+i*16,12)}this._scoreboard(s);
 }
 _end(s){this._change(s);this.r.rect(81,8,166,149,'#408830');this._text('ゲームセット',164,37,17,{align:'center',color:'#f8e8a0'});const a=s.score?.[0]||0,b=s.score?.[1]||0;this._text(`${a} - ${b}`,164,72,22,{align:'center'});this._text(a===b?'DRAW':this._team(s,a>b?0:1).short+' WIN',164,111,13,{align:'center',color:'#f8e878'})}
}
