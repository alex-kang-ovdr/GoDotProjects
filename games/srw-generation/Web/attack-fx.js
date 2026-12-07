/**
 * SRW V-inspired weapon effect drawings for the web presentation.
 * These are deterministic reconstructed 2D cels, not extracted original V FX.
 * Geometry is held for two or three frames; whole-unit motion belongs to combat.js.
 * All timing is supplied by the presentation track, never by a real-time clock.
 */
import {drawCelExplosion} from './battle-fx.js';

export const ATTACK_EFFECT_STYLES=Object.freeze([
  'wave-cannon','beam-stream','naval-salvo','barrage','missile-salvo',
  'slash-combo','drill-charge','rocket-punch','breast-flame','black-hole',
  'remote-beams','fin-funnels','dragoon-swarm','leaf-slasher',
  'cross-slash','iron-cutter','signal-beam','magnum-beam',
  'fighter-squadron','shield-funnels','distortion-charge'
]);
const styles=new Set(ATTACK_EFFECT_STYLES);
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
const out=t=>1-(1-clamp(t))**3;
const noise=n=>{const v=Math.sin(n*127.1+41.73)*43758.5453;return v-Math.floor(v);};
const point=(a,b,t)=>({x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t)});
const length=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
const quadratic=(a,b,c,t)=>({x:(1-t)**2*a.x+2*(1-t)*t*b.x+t*t*c.x,y:(1-t)**2*a.y+2*(1-t)*t*b.y+t*t*c.y});
const seedNumber=value=>{if(Number.isFinite(value))return value;let n=0;for(const c of String(value||''))n=(n*31+c.charCodeAt(0))>>>0;return n;};
function rgba(color,alpha){
 const value=String(color||'#8beaff').replace('#','');
 const full=value.length===3?value.split('').map(c=>c+c).join(''):value.slice(0,6);
 const number=/^[0-9a-f]{6}$/i.test(full)?parseInt(full,16):0x8beaff;
 return `rgba(${number>>>16},${number>>8&255},${number&255},${clamp(alpha)})`;
}
function poly(c,points,fill,stroke=null,width=1){
 if(points.length<3)return;c.beginPath();points.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath();
 if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
}
function line(c,points,color,width=1){
 if(points.length<2)return;c.beginPath();points.forEach((p,i)=>i?c.lineTo(p.x??p[0],p.y??p[1]):c.moveTo(p.x??p[0],p.y??p[1]));c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function curve(c,points,color,width=1){
 if(points.length<2)return;c.beginPath();c.moveTo(points[0].x,points[0].y);
 for(let i=1;i<points.length-1;i++){const p=points[i],n=points[i+1];c.quadraticCurveTo(p.x,p.y,(p.x+n.x)/2,(p.y+n.y)/2);}
 c.lineTo(points.at(-1).x,points.at(-1).y);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function glow(c,p,r,color,alpha=1){
 if(r<.1||alpha<=0)return;c.save();c.globalCompositeOperation='screen';c.globalAlpha=clamp(alpha);
 const g=c.createRadialGradient(p.x,p.y,0,p.x,p.y,r);g.addColorStop(0,'#fffef0');g.addColorStop(.18,rgba(color,.95));g.addColorStop(.5,rgba(color,.33));g.addColorStop(1,rgba(color,0));c.fillStyle=g;c.fillRect(p.x-r,p.y-r,r*2,r*2);c.restore();
}
function ring(c,p,rx,ry,color,width=2,angle=0){
 if(rx<=0||ry<=0)return;c.beginPath();c.ellipse(p.x,p.y,rx,ry,angle,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function flash(c,p,age,color,scale=1,seed=0,span=22){
 if(age<0||age>span)return;const tick=Math.floor(age/2),t=clamp(age/span),r=(13+62*out(age/9))*scale;
 c.save();c.translate(Math.round(p.x),Math.round(p.y));c.globalAlpha=(1-t)**.7;c.globalCompositeOperation='screen';
 for(const [k,fill] of [[1.35,rgba(color,.32)],[1,color],[.53,'#fffdf0']]){
  const points=[];for(let i=0;i<24;i++){const a=i*Math.PI/12+seed*.1,rr=r*k*(i%2?.12+.16*noise(seed+i+tick):.68+.36*noise(seed+i*5+tick*7));points.push([Math.cos(a)*rr,Math.sin(a)*rr*.78]);}poly(c,points,fill);
 }
 c.restore();
}
function shards(c,p,age,color,scale=1,seed=0){
 if(age<0||age>35)return;const t=age/35,tick=Math.floor(age/2),a0=seed*.2;
 c.save();c.globalAlpha=1-t;c.globalCompositeOperation='screen';
 for(let i=0;i<12;i++){const a=a0+i*2.399,d=(16+tick*11)*(0.6+noise(i+seed)) *scale,tail=(10+noise(i+seed+40)*29)*(1-t)*scale;line(c,[[p.x+Math.cos(a)*d,p.y+Math.sin(a)*d*.7],[p.x+Math.cos(a)*(d+tail),p.y+Math.sin(a)*(d+tail)*.7]],i%3?color:'#fffef2',i%2?2:3);}
 c.restore();
}
function smokePuff(c,p,r,seed,alpha=.65){
 if(r<.2||alpha<=0)return;const points=[];
 for(let i=0;i<15;i++){const a=i*Math.PI*2/15,rr=r*(.77+noise(seed+i)*.33);points.push([p.x+Math.cos(a)*rr,p.y+Math.sin(a)*rr*.74]);}
 c.save();c.globalAlpha=clamp(alpha);poly(c,points,'#3e3b45');poly(c,points.map(([x,y])=>[p.x+(x-p.x)*.72-r*.1,p.y+(y-p.y)*.72-r*.1]),'#8f8584');c.restore();
}
function muzzle(c,p,age,color,dir=1,scale=1){
 if(age<0||age>11)return;const t=1-age/11,tick=Math.floor(age/2),r=(17+noise(tick+3)*13)*scale;
 c.save();c.translate(Math.round(p.x),Math.round(p.y));c.scale(dir,1);c.globalCompositeOperation='screen';c.globalAlpha=t;
 poly(c,[[0,0],[r*.65,-r*.7],[r*.72,-r*.24],[r*2.4,-r*.14],[r*3,0],[r*2.4,r*.15],[r*.76,r*.24],[r*.6,r*.74]],color);
 poly(c,[[0,0],[r*.75,-r*.16],[r*2.5,0],[r*.8,r*.18]],'#fffdf0');c.restore();
}
function convergence(c,p,f,start,end,color,scale=1,large=false){
 if(f<start||f>end+6)return;const t=clamp((f-start)/Math.max(1,end-start)),tick=Math.floor(f/3),fade=f>end?1-(f-end)/6:1,r=(large?150:90)*scale;
 c.save();c.globalAlpha=fade;c.globalCompositeOperation='screen';
 for(let i=0;i<(large?13:8);i++){
  const a=i*2.399+tick*.018,travel=(tick*.077+i*.129)%1,rr=r*(1-travel),p1={x:p.x+Math.cos(a)*rr,y:p.y+Math.sin(a)*rr*.55},p2={x:p.x+Math.cos(a+.06)*Math.max(0,rr-20*scale),y:p.y+Math.sin(a+.06)*Math.max(0,rr-20*scale)*.55};
  line(c,[p1,p2],i%4?rgba(color,.75):'#e9ffff',(1+2*t)*scale);
 }
 for(let i=0;i<3;i++){const points=[];for(let j=0;j<=18;j++){const u=j/18,a=i*2.09+u*2.4+tick*.055,rr=(1-u)*r*(.45+t*.45);points.push({x:p.x+Math.cos(a)*rr,y:p.y+Math.sin(a)*rr*.6});}curve(c,points,rgba(color,.32),5*scale);curve(c,points,i%2?color:'#e8ffff',1.5*scale);}
 glow(c,p,(11+29*t)*scale,color,.7);ring(c,p,(8+17*t)*scale,(11+27*t)*scale,rgba(color,.8),2*scale);c.restore();
}
/** A deliberately drawn, held-edge beam, rather than one blurred thick line. */
function beamCel(c,a,b,f,{width=30,color='#7ddcff',core='#f4ffff',widen=.45,scale=1,alpha=1,roundHead=false}={}){
 const d=length(a,b);if(d<2||alpha<=0)return;const tick=Math.floor(f/2),n=24,w=width*scale;
 c.save();c.translate(Math.round(a.x),Math.round(a.y));c.rotate(Math.atan2(b.y-a.y,b.x-a.x));c.globalAlpha=clamp(alpha);
 for(const [factor,fill,opacity,blend] of [[1.75,color,.16,'screen'],[1.18,color,.55,'screen'],[1,color,.86,'source-over'],[.57,core,.92,'screen']]){
  const top=[],bottom=[],cap=[],depth=roundHead?Math.min(d*.38,w*(.65+factor*.4)):0,body=d-depth;
  for(let i=0;i<=n;i++){const t=i/n,spread=w*(.24+(widen+.65)*t),ripple=(Math.sin(i*1.6-tick*.8)*.07+noise(i*11+tick*7)*.08)*w*Math.sin(t*Math.PI),half=spread*factor;top.push([t*body,ripple-half]);bottom.unshift([t*body,ripple+half]);}
  if(roundHead)for(let i=1;i<18;i++){const angle=-Math.PI/2+i*Math.PI/18;cap.push([body+Math.cos(angle)*depth,Math.sin(angle)*w*(widen+.89)*factor]);}
  c.globalAlpha=alpha*opacity;c.globalCompositeOperation=blend;poly(c,[...top,...cap,...bottom],fill);
 }
 c.globalCompositeOperation='screen';c.globalAlpha=alpha;
 for(let j=0;j<4;j++){const points=[];for(let i=0;i<=n;i++){const t=i/n;points.push({x:t*d,y:Math.sin(t*12+tick*.36+j*1.7)*w*.34*Math.sin(t*Math.PI)});}curve(c,points,j%2?core:'#ffffff',(j%2?1.5:3)*scale);}
 c.restore();
}
function hitFlashes(c,o,{scale=1,color=o.color,burst=false}={}){
 if(!o.hit)return;
 for(let i=0;i<o.hits.length;i++){const age=o.frame-o.hits[i];if(age<0||age>50)continue;const p={x:o.target.x+(noise(i+o.seed)-.5)*25*o.scale,y:o.target.y+(noise(i+o.seed+31)-.5)*38*o.scale};flash(c,p,age,color,scale*o.scale,i+o.seed);shards(c,p,age,color,.7*scale*o.scale,i+o.seed);if(burst&&age<42)drawCelExplosion(c,p.x,p.y,age*1.8,{size:.25*scale*o.scale,pink:false});}
}
function advancingEnd(o,lead=0){
 const t=clamp((o.frame-o.fire)/Math.max(1,o.hits[0]-o.fire));
 const end=o.hit?o.target:point(o.origin,o.target,1.5);
 return point(o.origin,end,clamp(t+lead));
}
function drawWave(c,o){
 const f=o.frame,first=o.hits[0],last=o.hits.at(-1),start=Math.max(0,o.fire-92);
 convergence(c,o.origin,f,start,o.fire,o.color,o.scale,true);
 if(f<o.fire||f>last+32)return;
 const attack=clamp((f-o.fire)/9),fade=1-clamp((f-last-10)/22),head=advancingEnd(o);
 beamCel(c,o.origin,head,f,{width:74*attack,color:o.color,core:o.coreColor||'#edffff',widen:.85,scale:o.scale,alpha:fade,roundHead:true});
 for(let i=0;i<3;i++){const age=f-o.fire-i*7;if(age<0||age>28)continue;const p=point(o.origin,head,.08+i*.12);c.save();c.globalAlpha=(1-age/28)*.7;ring(c,p,(8+age*2.8)*o.scale,(22+age*6)*o.scale,rgba(o.color,.8),4*o.scale,Math.atan2(o.target.y-o.origin.y,o.target.x-o.origin.x));c.restore();}
 glow(c,o.origin,(40+attack*53)*o.scale,o.color,fade*.8);
 if(o.hit&&f>=first){const age=f-first,rad=(34+Math.min(age,25)*7)*o.scale;c.save();c.globalCompositeOperation='screen';c.globalAlpha=(1-clamp(age/44))*.8;ring(c,o.target,rad*.38,rad,o.coreColor||'#dfffff',6*o.scale);c.restore();}
 hitFlashes(c,o,{scale:1.75,color:o.color});
}
function drawBeam(c,o){
 const f=o.frame,last=o.hits.at(-1);convergence(c,o.origin,f,Math.max(0,o.fire-32),o.fire,o.color,o.scale*.65);
 if(f<o.fire||f>last+24)return;const fade=1-clamp((f-last-5)/19),attack=clamp((f-o.fire)/5),origins=o.origins.length?o.origins:[o.origin];
 const paired=o.style==='signal-beam',emitters=paired&&origins.length===1?[{x:origins[0].x,y:origins[0].y-6*o.scale},{x:origins[0].x,y:origins[0].y+6*o.scale}]:origins;
 for(let i=0;i<Math.min(emitters.length,4);i++){
  const a=emitters[i],end=point(a,o.hit?o.target:point(a,o.target,1.35),clamp((f-o.fire)/Math.max(1,o.hits[0]-o.fire))),color=paired?(i%2?'#ff49d9':'#63edff'):o.color;
  beamCel(c,a,end,f+i*3,{width:(emitters.length>1?11:26)*attack,color,core:o.coreColor||'#fffff5',widen:.25,scale:o.scale,alpha:fade});muzzle(c,a,f-o.fire,color,o.dir,o.scale*.75);
  if(paired){const points=[],d=length(a,end),angle=Math.atan2(end.y-a.y,end.x-a.x),tick=Math.floor(f/2);for(let j=0;j<=28;j++){const t=j/28,w=Math.sin(t*16-tick*.35+i*Math.PI)*10*o.scale*Math.sin(t*Math.PI);points.push({x:a.x+Math.cos(angle)*d*t-Math.sin(angle)*w,y:a.y+Math.sin(angle)*d*t+Math.cos(angle)*w});}curve(c,points,color,4*o.scale);}
  if(o.style==='magnum-beam'){
   const tick=Math.floor(f/2),angle=Math.atan2(end.y-a.y,end.x-a.x),d=length(a,end);c.save();c.globalAlpha=fade;c.globalCompositeOperation='screen';
   for(let k=0;k<4;k++){const points=[];for(let j=0;j<=14;j++){const t=j/14,w=((k%2?-1:1)*(18+noise(j+tick*17+k*71)*18))*o.scale*Math.sin(t*Math.PI);points.push({x:a.x+Math.cos(angle)*d*t-Math.sin(angle)*w,y:a.y+Math.sin(angle)*d*t+Math.cos(angle)*w});}line(c,points,k%2?'#d9ffff':'#75dfff',(k%2?1:2.5)*o.scale);}c.restore();
  }
 }
 hitFlashes(c,o,{scale:.9,color:o.color});
}
function drawSalvo(c,o,bullets=false){
 const origins=o.origins.length?o.origins:[o.origin],shots=bullets?Math.max(o.hits.length,Math.min(24,o.count||o.hits.length*3)):Math.min(36,Math.max(o.hits.length,o.count||o.hits.length*Math.min(origins.length,3))),s=o.scale;
 for(let i=0;i<shots;i++){
  const group=Math.min(o.hits.length-1,Math.floor(i*o.hits.length/shots)),arrival=o.hits[group],travel=Math.max(1,o.hits[0]-o.fire),launch=Math.max(o.fire,arrival-travel),age=o.frame-launch;
  if(age<0||age>travel+12)continue;
  const a=origins[i%origins.length],scatter=(noise(o.seed+i*13)-.5)*(bullets?26:18)*s,hit={x:o.target.x,y:o.target.y+scatter},t=age/travel,p=point(a,hit,o.hit?Math.min(t,1):t);
  const theta=Math.atan2(hit.y-a.y,hit.x-a.x),trail=(bullets?25:86)*s;
  muzzle(c,a,age,o.color,o.dir,s*(bullets?.42:.8));
  if(age<travel||!o.hit){c.save();c.translate(p.x,p.y);c.rotate(theta);c.globalCompositeOperation='screen';
   if(bullets)poly(c,[[-trail,-1.5*s],[5*s,-2.2*s],[11*s,0],[5*s,2.2*s],[-trail,1.5*s]],o.color);
   else {c.beginPath();c.moveTo(-trail,-4*s);c.lineTo(3*s,-6*s);c.quadraticCurveTo(12*s,-6*s,12*s,0);c.quadraticCurveTo(12*s,6*s,3*s,6*s);c.lineTo(-trail,4*s);c.closePath();c.fillStyle=o.color;c.fill();}
   line(c,[[-trail*.8,0],[8*s,0]],o.coreColor||'#ffffe5',(bullets?1:3)*s);c.restore();}
  if(!bullets&&o.hit&&o.frame>=arrival&&o.frame<arrival+35)drawCelExplosion(c,hit.x,hit.y,(o.frame-arrival)*2,{size:.32*s});
 }
 hitFlashes(c,o,{scale:bullets?.55:.92,color:bullets?o.color:'#ffd58c'});
}
function missileBody(c,p,a,frame,scale,color){
 c.save();c.translate(Math.round(p.x),Math.round(p.y));c.rotate(a);c.scale(scale,scale);
 const flame=17+noise(Math.floor(frame/2)+13)*12;
 poly(c,[[-25,-4],[-25-flame,0],[-25,4]],'#ff9a37');poly(c,[[-25,-2],[-25-flame*.7,0],[-25,2]],'#fff4a2');
 poly(c,[[-22,-5],[12,-5],[22,0],[12,5],[-22,5]],'#dae0dd','#253040',1.6);poly(c,[[8,-5],[17,-3],[22,0],[17,3],[8,5]],color);poly(c,[[-17,-5],[-25,-12],[-28,-12],[-25,-2]],'#7b8b93','#253040',1);poly(c,[[-17,5],[-25,12],[-28,12],[-25,2]],'#7b8b93','#253040',1);line(c,[[-18,-2],[9,-2]],'#ffffff',1.2);c.restore();
}
function missilePath(o,i,launch,arrival,f){
 const a=o.origins.length?o.origins[i%o.origins.length]:o.origin,u=(f-launch)/Math.max(1,arrival-launch),s=o.scale;
 const end=o.hit?o.target:point(a,o.target,1.4),bend=(i%2?-1:1)*(72+noise(i+o.seed)*105)*s,control={x:lerp(a.x,end.x,.48)+o.dir*(noise(i+o.seed+3)-.5)*80*s,y:lerp(a.y,end.y,.5)+bend};
 return quadratic(a,control,end,clamp(u,0,o.hit?1:1.3));
}
function drawMissiles(c,o){
 const amount=Math.min(18,Math.max(o.hits.length,o.count||o.hits.length*2)),s=o.scale;
 for(let i=0;i<amount;i++){
  const arrival=o.hits[Math.min(o.hits.length-1,Math.floor(i*o.hits.length/amount))],flight=Math.min(Math.max(1,o.hits[0]-o.fire)+i%3*6,Math.max(1,arrival-o.fire)),launch=arrival-flight,age=o.frame-launch;
  if(age<0||age>flight+26)continue;
  const current=missilePath(o,i,launch,arrival,o.frame),previous=missilePath(o,i,launch,arrival,o.frame-2);
  if(o.frame<arrival||!o.hit){
   const trail=[];for(let j=0;j<8;j++){const t=o.frame-j*2;if(t>=launch)trail.push(missilePath(o,i,launch,arrival,t));}
   for(let j=trail.length-1;j>=0;j--)smokePuff(c,trail[j],(3+j*.75)*s,i*13+Math.floor(o.frame/3)+j,(1-j/9)*.5);
   curve(c,trail,rgba(o.color,.35),4*s);missileBody(c,current,Math.atan2(current.y-previous.y,current.x-previous.x),o.frame+i,s*.7,o.color);
  }else if(o.frame-arrival<38){const p={x:o.target.x+(noise(i*11+o.seed)-.5)*70*s,y:o.target.y+(noise(i*13+o.seed)-.5)*75*s};drawCelExplosion(c,p.x,p.y,(o.frame-arrival)*2.2,{size:.26*s});}
 }
 hitFlashes(c,o,{scale:.7,color:'#ffe2a1'});
}
function slashCel(c,p,angle,age,color,scale=1,dir=1){
 if(age<-9||age>18)return;const cell=Math.floor((age+9)/3),t=clamp((age+9)/13),fade=1-clamp((age-3)/15),r=(105+33*t)*scale;
 c.save();c.translate(Math.round(p.x),Math.round(p.y));c.rotate(angle);c.scale(dir,1);c.globalAlpha=fade;c.globalCompositeOperation='screen';
 for(const [s,fill] of [[1.28,rgba(color,.25)],[1,color],[.48,'#fffefa']]){
  const top=[],bottom=[];for(let i=0;i<=18;i++){const u=i/18,x=lerp(-r,r,u),y=-Math.sin(u*Math.PI)*r*.33+(cell%2?2:-2)*scale,w=Math.sin(u*Math.PI)*(9+11*t)*scale*s;top.push([x,y-w]);bottom.unshift([x,y+w]);}poly(c,[...top,...bottom],fill);
 }
 line(c,[[-r*.8,12*scale],[r*.85,-24*scale]],'#fffefa',2*scale);c.restore();
}
function drawSlashes(c,o){
 const angles=[-.72,.82,-.08,-1.08,.62];
 for(let i=0;i<o.hits.length;i++){const age=o.frame-o.hits[i];if(age<-9||age>28)continue;const p={x:o.target.x,y:o.target.y+(noise(o.seed+i)-.5)*38*o.scale};
  slashCel(c,p,angles[i%angles.length]*o.dir,age,o.color,o.scale,o.dir);
  if(o.style==='cross-slash'&&i===o.hits.length-1)slashCel(c,p,-angles[i%angles.length]*o.dir,age,o.coreColor||'#fffdf3',o.scale*1.12,o.dir);
  if(age>=0&&o.hit){flash(c,p,age,o.color,1.15*o.scale,i+o.seed);shards(c,p,age,o.color,o.scale,i+o.seed);}
 }
}
function drawDrill(c,o){
 const f=o.frame,last=o.hits.at(-1),s=o.scale;if(f<o.fire-15||f>last+22)return;
 const direction=Math.atan2(o.target.y-o.origin.y,o.target.x-o.origin.x),intensity=clamp((f-o.fire+15)/16),tick=Math.floor(f/2),len=(85+16*Math.sin(tick*.7))*s,fade=1-clamp((f-last-3)/19);
 c.save();c.translate(o.origin.x,o.origin.y);c.rotate(direction);c.globalAlpha=intensity*fade;c.globalCompositeOperation='screen';
 for(let band=0;band<3;band++){
  const points=[];for(let j=0;j<=25;j++){const t=j/25,angle=t*10-tick*.7+band*2.094,r=(1-t)*(31+band*3)*s;points.push({x:t*len,y:Math.sin(angle)*r});}curve(c,points,band===1?'#ffffeb':o.color,(band===1?3:5)*s);
 }
 poly(c,[[0,-26*s],[len,0],[0,26*s],[17*s,0]],rgba(o.color,.14));line(c,[[-57*s,-18*s],[10*s,-10*s]],rgba(o.color,.55),3*s);line(c,[[-70*s,17*s],[6*s,10*s]],rgba(o.color,.55),3*s);c.restore();
 hitFlashes(c,o,{scale:1.2,color:'#fff3b2'});
 if(o.hit)for(const h of o.hits){const age=f-h;if(age<0||age>22)continue;for(let i=0;i<8;i++){const a=i*2.4,d=age*(4+noise(i+o.seed)*3)*s,p={x:o.target.x+Math.cos(a)*d,y:o.target.y+Math.sin(a)*d*.7+age*age*.04},r=(3+noise(i+9)*5)*s;poly(c,[[p.x-r,p.y-r],[p.x+r,p.y],[p.x+r*.5,p.y+r], [p.x-r*.7,p.y+r*.4]],'#343e4c','#8b8e89',1);}}
}
function fist(c,p,angle,f,s,color,cutter=false){
 c.save();c.translate(Math.round(p.x),Math.round(p.y));c.rotate(angle);c.scale(s,s);const tick=Math.floor(f/3),flame=45+noise(tick)*18;
 poly(c,[[-32,-12],[-32-flame,0],[-32,12]],cutter?'#ffb447':color);poly(c,[[-32,-5],[-32-flame*.75,0],[-32,5]],'#fff7c8');
 if(cutter)for(const side of [-1,1]){
  const blade=[[2,side*14],[-8,side*36],[-3,side*59],[14,side*76],[34,side*85],[24,side*59],[28,side*35],[38,side*16],[26,side*5]];
  poly(c,blade,'#dde3e8','#273a50',2.2);poly(c,[[11,side*18],[5,side*40],[11,side*58],[28,side*77],[20,side*57],[23,side*35],[32,side*18]],'#ffffff');line(c,[[4,side*32],[2,side*51],[18,side*71]],'#839baa',2);
 }
 poly(c,[[-36,-21],[-10,-26],[14,-25],[30,-13],[30,16],[13,25],[-18,24],[-36,15]],'#172c47','#0a1423',2.5);
 poly(c,[[-35,-18],[-13,-22],[-6,17],[-33,14]],'#b5cad6','#243c50',1.5);
 for(let i=0;i<4;i++){const x=-8+i*9;poly(c,[[x,-23],[x+8,-23],[x+10,3],[x+4,8],[x,3]],i%2?'#294764':'#466787','#101d2b',1.3);line(c,[[x+2,-19],[x+6,-18]],'#8298ab',1.2);}
 poly(c,[[6,8],[26,4],[30,17],[13,25],[-4,19]],'#284966','#0a1525',1.7);line(c,[[-29,-16],[-14,-18]],'#f1f6f4',2);c.restore();
}
function drawPunch(c,o){
 const count=Math.min(2,Math.max(1,o.count||1)),s=o.scale;
 for(let i=0;i<count;i++){
  const a=o.origins.length?o.origins[i%o.origins.length]:o.origin,h=o.hits[Math.min(i,o.hits.length-1)],launch=Math.max(o.fire,h-Math.max(1,o.hits[0]-o.fire)),ret=h+14,finish=Math.max(ret+10,o.finish),f=o.frame;
  if(f<launch||f>finish)continue;let p,from;
  if(f<h){const t=out((f-launch)/Math.max(1,h-launch));p=point(a,o.hit?o.target:point(a,o.target,1.4),t);from=a;}
  else if(f<ret){if(!o.hit)continue;p=o.target;from=a;}
  else {if(!o.hit)continue;const t=smooth((f-ret)/Math.max(1,finish-ret)),control={x:(o.target.x+a.x)/2,y:Math.min(o.target.y,a.y)-95*s};p=quadratic(o.target,control,a,t);from=quadratic(o.target,control,a,Math.max(0,t-.03));}
  fist(c,p,Math.atan2(p.y-from.y,p.x-from.x),f,s*.88,o.color,o.style==='iron-cutter');
 }
 if(o.style==='iron-cutter'&&o.hit)for(const h of o.hits)slashCel(c,o.target,-.7*o.dir,o.frame-h,'#ffd6ed',s*.95,o.dir);
 hitFlashes(c,o,{scale:1.5,color:o.style==='iron-cutter'?'#ffd9ef':'#ffd185',burst:true});
}
function fireTongue(c,a,b,f,width,color,scale,coreColor){
 const d=length(a,b);if(d<2)return;const tick=Math.floor(f/3);c.save();c.translate(a.x,a.y);c.rotate(Math.atan2(b.y-a.y,b.x-a.x));
 for(const [factor,fill] of [[1.14,rgba('#ff2f32',.75)],[.86,color],[.55,coreColor||'#ffdc55'],[.24,'#fffef5']]){
  const top=[],bottom=[];for(let i=0;i<=24;i++){const t=i/24,r=width*scale*(.1+t*.88)*factor,wobble=Math.sin(i*1.1+tick*.9)*r*.2,teeth=(i%3===0?1.13:.85)+noise(tick+i)*.15;top.push([t*d,wobble-r*teeth]);bottom.unshift([t*d,wobble+r*teeth]);}poly(c,[...top,...bottom],fill);
 }
 for(let i=0;i<7;i++){const t=(tick*.067+i*.143)%1,x=t*d,w=width*scale*(.1+t*.8),y=(noise(i+tick*3)-.5)*w;poly(c,[[x-20*scale,y],[x+42*scale,y-w*.13],[x+70*scale,y],[x+25*scale,y+w*.1]],i%2?(coreColor||'#ffe780'):'#fffdf5');}c.restore();
}
function drawBreast(c,o){
 const f=o.frame,last=o.hits.at(-1),s=o.scale;convergence(c,o.origin,f,Math.max(0,o.fire-46),o.fire,o.color,s*.8);
 if(f>=o.fire-40&&f<o.fire+9){const charge=clamp((f-o.fire+40)/40),fade=1-clamp((f-o.fire)/9);c.save();c.globalAlpha=fade;c.globalCompositeOperation='screen';line(c,[[o.origin.x-35*s,o.origin.y-15*s],[o.origin.x,o.origin.y+10*s],[o.origin.x+35*s,o.origin.y-15*s]],'#ff2939',(5+charge*8)*s);line(c,[[o.origin.x-30*s,o.origin.y-12*s],[o.origin.x,o.origin.y+8*s],[o.origin.x+30*s,o.origin.y-12*s]],o.coreColor||'#fff9bf',(2+charge*4)*s);c.restore();}
 if(f<o.fire||f>last+25)return;const fade=1-clamp((f-last-5)/20),a=o.origins.length?o.origins[0]:o.origin,b=advancingEnd({...o,origin:a});
 c.save();c.globalAlpha=fade;fireTongue(c,a,b,f,78,o.color,s,o.coreColor);glow(c,a,50*s,o.color,.7);c.restore();
 if(o.hit)for(let i=0;i<o.hits.length;i++){const age=f-o.hits[i];if(age<0||age>50)continue;const p={x:o.target.x+(noise(i+o.seed)-.5)*45*s,y:o.target.y+(noise(i+5+o.seed)-.5)*56*s};drawCelExplosion(c,p.x,p.y,age*1.5,{size:.42*s});}
 hitFlashes(c,o,{scale:1,color:'#ffdb84'});
}
function singularity(c,p,r,f,color,scale=1,alpha=1){
 if(r<.2||alpha<=0)return;const tick=Math.floor(f/2);c.save();c.translate(p.x,p.y);c.globalAlpha=alpha;
 const halo=c.createRadialGradient(0,0,r*.7,0,0,r*1.5);halo.addColorStop(0,rgba(color,.8));halo.addColorStop(.68,rgba(color,.12));halo.addColorStop(1,rgba(color,0));c.fillStyle=halo;c.fillRect(-r*1.5,-r*1.5,r*3,r*3);
 c.fillStyle='#050210';c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();
 for(let i=0;i<4;i++){const angle=(i-1.5)*.27+Math.sin(tick*.05)*.1;ring(c,{x:0,y:0},r*(1.05+i*.09),r*(.23+i*.07),i%2?color:'#e6d5ff',(i===0?4:2)*scale,angle);}
 ring(c,{x:0,y:0},r*.99,r*.99,'#d4c4ff',1.5*scale);c.globalCompositeOperation='screen';
 for(let i=0;i<11;i++){const points=[];for(let j=0;j<=14;j++){const t=j/14,a=i*2.399+t*2+tick*.06,rr=r*(1.1+(1-t)*1.25);points.push({x:Math.cos(a)*rr,y:Math.sin(a)*rr*.64});}curve(c,points,rgba(color,i%2?.3:.5),(i%2?1:2)*scale);}
 c.restore();
}
function drawBlackHole(c,o){
 const f=o.frame,first=o.hits[0],last=o.hits.at(-1),s=o.scale,start=Math.max(0,o.fire-96);
 if(f>=start&&f<o.fire){const t=smooth((f-start)/Math.max(1,o.fire-start));singularity(c,o.origin,(5+t*32)*s,f,o.color,s);convergence(c,o.origin,f,start,o.fire,o.color,s,true);}
 if(f>=o.fire&&f<first){const t=smooth((f-o.fire)/Math.max(1,first-o.fire)),p=point(o.origin,o.hit?o.target:point(o.origin,o.target,1.5),t);singularity(c,p,36*s,f,o.color,s);line(c,[point(o.origin,p,.45),p],rgba(o.color,.24),18*s);}
 if(!o.hit||f<first||f>o.finish)return;
 const swell=out((f-first)/25),collapse=1-smooth((f-last-5)/Math.max(1,o.finish-last-5)),r=(35+92*swell)*s*collapse;
 singularity(c,o.target,r,f,o.color,s,Math.min(1,collapse*3));
 for(let i=0;i<o.hits.length;i++){const age=f-o.hits[i];if(age<0||age>20)continue;const rr=(15+age*7)*s;c.save();c.globalAlpha=(1-age/20)*.65;ring(c,o.target,rr,rr*.3,'#e7dcff',3*s,-.18);c.restore();}
 if(f>=last+5)flash(c,o.target,f-last-5,'#e7d4ff',o.kill?2:1.5,o.seed,28);
}
function bit(c,p,angle,scale,color,variant){
 c.save();c.translate(Math.round(p.x),Math.round(p.y));c.rotate(angle);c.scale(scale,scale);
 if(variant==='fin-funnels'){
  poly(c,[[-25,-7],[13,-7],[24,0],[13,7],[-25,7]],'#d9dddf','#233143',1.8);poly(c,[[-25,7],[13,7],[11,11],[-25,10]],'#6e8095','#233143',1.4);poly(c,[[-5,-5],[9,-5],[9,5],[-5,5]],'#d9ad4d');line(c,[[-22,-4],[-8,-4]],'#ffffff',1.5);
 }else if(variant==='dragoon-swarm'){
  poly(c,[[-23,-5],[6,-8],[27,0],[6,8],[-23,5],[-31,0]],'#e1e4e5','#182f51',1.8);poly(c,[[-21,-5],[-2,-7],[14,0],[-2,7],[-21,5],[-9,0]],'#224d8a');line(c,[[-3,-4],[16,0]],'#a0d9ff',1.5);
 }else if(variant==='shield-funnels'){
  // Detached shields are complete little cels, never slices of the unit sprite.
  c.rotate(-angle+.12*Math.sin(p.x*.02));
  poly(c,[[-19,-40],[17,-40],[27,-16],[22,20],[0,51],[-24,18],[-27,-17]],'#e8edef','#273747',2.5);
  poly(c,[[-13,-32],[12,-32],[18,-12],[13,14],[0,34],[-15,12],[-18,-12]],'#bd2745','#591b32',1.8);
  poly(c,[[-4,-33],[4,-33],[5,15],[0,30],[-5,15]],'#92f4d5');
  line(c,[[-21,-16],[-19,14],[-5,34]],'#bcffdf',2);line(c,[[20,-16],[17,14],[4,34]],'#bcffdf',2);
  poly(c,[[-16,-38],[-10,-38],[-10,-28],[-16,-28]],'#ffffff');
 }else{
  poly(c,[[-18,-6],[5,-9],[23,0],[5,9],[-18,6],[-25,0]],'#9daebf','#1d2c44',1.8);poly(c,[[-11,-4],[5,-5],[15,0],[5,5],[-11,4]],'#dce3e6');
 }
 glow(c,{x:-24,y:0},10,variant==='fin-funnels'?'#ffe777':color,.7);c.restore();
}
function remotePosition(o,i,arrival,f,count){
 const a=o.origin,angle=-Math.PI*.9+i/count*Math.PI*1.65,home={x:o.target.x+Math.cos(angle)*205*o.scale,y:o.target.y-50*o.scale+Math.sin(angle)*180*o.scale},end=arrival-17,begin=o.fire+i*3,t=smooth((f-begin)/Math.max(1,end-begin));
 const control={x:lerp(a.x,home.x,.5)-o.dir*(70+i*8)*o.scale,y:Math.min(a.y,home.y)-(70+noise(i+o.seed)*85)*o.scale};return quadratic(a,control,home,t);
}
function drawRemote(c,o){
 const count=o.style==='shield-funnels'?3:Math.min(12,Math.max(o.hits.length,o.count||6)),last=o.hits.at(-1),s=o.scale,trailColor=o.style==='fin-funnels'?'#ffe765':o.color;
 for(let i=0;i<count;i++){
  const arrival=o.hits[Math.min(o.hits.length-1,Math.floor(i*o.hits.length/count))],begin=o.fire+i*3;
  if(o.frame<begin||o.frame>last+35)continue;const p=remotePosition(o,i,arrival,o.frame,count),previous=remotePosition(o,i,arrival,o.frame-2,count),settled=o.frame>=arrival-17;
  const trail=[];for(let j=0;j<8;j++)if(o.frame-j*3>=begin)trail.push(remotePosition(o,i,arrival,o.frame-j*3,count));
  if(trail.length>1){c.save();c.globalAlpha=.65;curve(c,trail,rgba(trailColor,.24),7*s);curve(c,trail,rgba(trailColor,.85),2*s);c.restore();}
  const angle=settled?Math.atan2(o.target.y-p.y,o.target.x-p.x):Math.atan2(p.y-previous.y,p.x-previous.x),shot=o.frame-(arrival-13);
  bit(c,p,angle,s*(.7+(i%3)*.12),o.color,o.style);
  if(shot>=0&&shot<29){const target=o.hit?o.target:point(p,o.target,1.55),end=point(p,target,clamp(shot/13));beamCel(c,p,end,o.frame+i*7,{width:5,color:o.color,core:o.coreColor||'#fff1d8',widen:.04,scale:s,alpha:1-clamp((shot-18)/11)});muzzle(c,p,shot,o.color,Math.sign(o.target.x-p.x)||o.dir,s*.35);}
 }
 if(o.style==='fin-funnels'&&o.hit)for(const h of o.hits){const age=o.frame-h;if(age>=0&&age<43)drawCelExplosion(c,o.target.x,o.target.y,age*1.8,{size:.3*s,pink:true});}
 hitFlashes(c,o,{scale:.95,color:o.color});
}
function leafPath(o,f){
 const first=o.hits[0],last=o.hits.at(-1),s=o.scale;
 if(f<first){const t=clamp((f-o.fire)/Math.max(1,first-o.fire));return quadratic(o.origin,{x:lerp(o.origin.x,o.target.x,.48),y:Math.min(o.origin.y,o.target.y)-74*s},o.hit?o.target:point(o.origin,o.target,1.5),t);}
 if(!o.hit)return point(o.origin,o.target,1+(f-first)/36);
 const next=o.hits.find(h=>h>f),previous=o.hits.filter(h=>h<=f).at(-1);
 if(next!==undefined){const t=(f-previous)/(next-previous),a=t*Math.PI*2;return {x:o.target.x+Math.sin(a)*94*s*o.dir,y:o.target.y-(1-Math.cos(a))*42*s};}
 const t=smooth((f-last)/Math.max(1,o.finish-last));return quadratic(o.target,{x:lerp(o.origin.x,o.target.x,.46),y:Math.max(o.origin.y,o.target.y)+70*s},o.origin,t);
}
function leafDisc(c,p,f,color,scale){
 const cell=Math.floor(f/2);c.save();c.translate(Math.round(p.x),Math.round(p.y));c.rotate(cell*.66);c.scale(scale,scale);c.globalCompositeOperation='screen';
 ring(c,{x:0,y:0},43,18,rgba(color,.4),7,-cell*.05);
 for(let i=0;i<3;i++){c.save();c.rotate(i*Math.PI*2/3);poly(c,[[5,-6],[24,-17],[57,-7],[26,1],[11,14],[-4,8]],color);poly(c,[[10,-5],[25,-10],[47,-6],[25,-1],[11,8]],'#d5ffd9');c.restore();}
 c.globalCompositeOperation='source-over';c.fillStyle='#1b4340';c.beginPath();c.arc(0,0,10,0,Math.PI*2);c.fill();c.fillStyle='#b9f5b6';c.beginPath();c.arc(0,0,5,0,Math.PI*2);c.fill();c.restore();
}
function drawLeaf(c,o){
 if(o.frame<o.fire||o.frame>o.finish)return;const p=leafPath(o,o.frame),s=o.scale,trail=[];
 for(let i=0;i<9;i++)if(o.frame-i*2>=o.fire)trail.push(leafPath(o,o.frame-i*2));
 c.save();c.globalAlpha=.48;curve(c,trail,rgba(o.color,.27),19*s);curve(c,trail,o.color,4*s);c.restore();leafDisc(c,p,o.frame,o.color,s*.85);hitFlashes(c,o,{scale:.85,color:o.color});
}

function fighter(c,p,angle,f,scale){
 c.save();c.translate(Math.round(p.x),Math.round(p.y));c.rotate(angle);c.scale(scale,scale);
 const tick=Math.floor(f/3),tail=20+noise(tick+19)*13;
 poly(c,[[-27,-7],[-27-tail,-3],[-30,0],[-27-tail,3],[-27,7]],'#4ad5ff');
 poly(c,[[-27,-3],[-26-tail*.75,0],[-27,3]],'#e3ffff');
 // A small web-drawn fighter silhouette; it is not extracted Cosmo Falcon art.
 poly(c,[[-19,-4],[-28,-21],[-13,-23],[12,-8],[32,-2],[36,0],[32,2],[12,8],[-13,23],[-28,21],[-19,4]],'#52748c','#172b42',1.8);
 poly(c,[[-25,-20],[-13,-20],[12,-6],[1,-5]],'#9eb6c1');poly(c,[[-25,20],[-13,20],[12,6],[1,5]],'#304d67');
 poly(c,[[-28,-6],[14,-5],[35,0],[14,5],[-28,6],[-20,0]],'#c9d3d6','#1e3145',1.5);
 poly(c,[[3,-4],[14,-3],[21,0],[14,3],[3,4]],'#e2b660');line(c,[[5,-2],[13,-2]],'#fff3b1',1.2);
 poly(c,[[-25,-5],[-32,-12],[-20,-12],[-12,-5]],'#243c59');poly(c,[[-25,5],[-32,12],[-20,12],[-12,5]],'#243c59');
 c.restore();
}
function fighterPosition(o,i,f,arrival){
 const s=o.scale,begin=o.fire+i*6,stop=arrival-20,t=smooth((f-begin)/Math.max(1,stop-begin));
 const a={x:o.origin.x-o.dir*(48+i*30)*s,y:o.origin.y+(i-1)*28*s},b={x:o.target.x-o.dir*(220+i*30)*s,y:o.target.y+(i-1)*104*s-35*s},control={x:lerp(a.x,b.x,.43),y:Math.min(a.y,b.y)-(40+i*20)*s};
 if(f<=stop)return quadratic(a,control,b,t);
 const pass=clamp((f-stop)/Math.max(1,o.hits.at(-1)+50-stop)),end={x:o.target.x+o.dir*480*s,y:b.y+(i-1)*140*s-30*s};return quadratic(b,{x:o.target.x+o.dir*80*s,y:b.y-(80+i*24)*s},end,pass);
}
function drawSquadron(c,o){
 const s=o.scale,last=o.hits.at(-1);
 for(let i=0;i<3;i++){
  const firstArrival=o.hits[Math.min(o.hits.length-1,i)],arrivals=o.hits.length>=3?o.hits.filter((_,n)=>n%3===i):[o.hits[i%o.hits.length]],begin=o.fire+i*6;if(o.frame<begin||o.frame>last+60)continue;
  const p=fighterPosition(o,i,o.frame,firstArrival),old=fighterPosition(o,i,o.frame-2,firstArrival),trail=[];
  for(let j=0;j<6;j++)if(o.frame-j*3>=begin)trail.push(fighterPosition(o,i,o.frame-j*3,firstArrival));
  c.save();c.globalAlpha=.45;curve(c,trail,rgba('#9ac9df',.38),5*s);curve(c,trail,rgba('#d9eff1',.7),1.4*s);c.restore();
  fighter(c,p,Math.atan2(p.y-old.y,p.x-old.x)||Math.atan2(o.target.y-p.y,o.target.x-p.x),o.frame,s*.86);
  for(const arrival of arrivals){for(let shot=0;shot<3;shot++){
   const launch=Math.max(begin,arrival-19-shot*3),age=o.frame-launch,flight=Math.max(1,arrival-launch);if(age<0||age>flight+8)continue;
   const a=fighterPosition(o,i,launch,firstArrival),end={x:o.target.x,y:o.target.y+(shot-1)*12*s},b=point(a,o.hit?end:point(a,end,1.45),age/flight);
   muzzle(c,a,age,'#ffe889',o.dir,s*.25);
   if(age<flight||!o.hit){const tail=point(b,a,Math.min(1,22*s/Math.max(1,length(a,b))));line(c,[tail,b],'#fdbf53',3*s);line(c,[tail,b],'#fff7c1',1.2*s);}
  }
  for(let missile=0;missile<2;missile++){
   const launch=Math.max(begin,arrival-35+missile*6),flight=Math.max(1,arrival-launch),age=o.frame-launch;if(age>=0&&(age<flight||(!o.hit&&age<flight+10))){
    const a=fighterPosition(o,i,launch,firstArrival),end=o.hit?o.target:point(a,o.target,1.35),bend={x:lerp(a.x,end.x,.55),y:Math.max(a.y,end.y)+(missile?64:-64)*s},at=age/flight,before=Math.max(0,(age-1)/flight),m=quadratic(a,bend,end,at),prev=quadratic(a,bend,end,before),trail=[];
    for(let j=0;j<6;j++)trail.push(quadratic(a,bend,end,Math.max(0,(age-j*2)/flight)));curve(c,trail,rgba('#e2d4c6',.6),3*s);missileBody(c,m,Math.atan2(m.y-prev.y,m.x-prev.x),o.frame,s*.44,'#b9bec1');
   }
  }}
 }
 hitFlashes(c,o,{scale:.75,color:'#ffe3a0',burst:true});
}
function drawDistortion(c,o){
 const f=o.frame,last=o.hits.at(-1),s=o.scale;if(f<o.fire-24||f>last+27)return;
 const build=out((f-o.fire+24)/24),fade=1-clamp((f-last-4)/23),tick=Math.floor(f/3),p={x:o.origin.x-o.dir*25*s,y:o.origin.y},rx=86*s*build,ry=112*s*build;
 if(rx<1)return;
 c.save();c.globalAlpha=fade;c.globalCompositeOperation='screen';
 const g=c.createRadialGradient(p.x-o.dir*10*s,p.y,10*s,p.x,p.y,Math.max(rx,ry));g.addColorStop(0,'rgba(116,224,255,0)');g.addColorStop(.68,'rgba(104,227,255,.025)');g.addColorStop(.9,'rgba(155,239,255,.23)');g.addColorStop(1,'rgba(207,251,255,.4)');
 c.fillStyle=g;c.beginPath();c.ellipse(p.x,p.y,rx,ry,0,0,Math.PI*2);c.fill();ring(c,p,rx,ry,'#ffb766',2.5*s);ring(c,p,rx*.94,ry*.96,'#bdffff',2*s);
 const front=o.dir>0?0:Math.PI;
 for(let k=0;k<3;k++){c.beginPath();c.ellipse(p.x,p.y,rx*(.94-k*.025),ry*(.96-k*.02),0,front-1.12,front+1.12);c.lineWidth=(8-k*2)*s;c.strokeStyle=k%2?'#ffffff':'#74e8ff';c.stroke();}
 for(let k=0;k<7;k++){
  const base=front-1.1+k*.34,points=[];for(let j=0;j<7;j++){const angle=base+j*.055,rr=(.96+noise(k*17+j+tick*13)*.13);points.push({x:p.x+Math.cos(angle)*rx*rr,y:p.y+Math.sin(angle)*ry*rr});}line(c,points,k%2?'#c9ffff':'#5fceff',(k%2?1.2:2.5)*s);
 }
 for(let k=0;k<4;k++){const yy=p.y+(k-1.5)*38*s;line(c,[[p.x-o.dir*rx*.65,yy],[p.x-o.dir*(rx+80+noise(tick+k)*50*s),yy+(k-1.5)*10*s]],rgba('#99eaff',.24),2*s);}
 c.restore();
 hitFlashes(c,o,{scale:1.3,color:'#c5f9ff'});
 if(o.hit)for(const h of o.hits){const age=f-h;if(age<0||age>30)continue;c.save();c.globalAlpha=1-age/30;for(let i=0;i<10;i++){const a=i*2.399,d=(18+age*(4+noise(i+o.seed)*3))*s,x=o.target.x+Math.cos(a)*d,y=o.target.y+Math.sin(a)*d*.8,r=(3+noise(i+17)*5)*s;poly(c,[[x-r,y-r],[x+r,y-r*.3],[x+r*.4,y+r],[x-r*.8,y+r*.2]],'#121a24','#52768b',1);}c.restore();}
}

/**
 * Draw one weapon's independent FX using world coordinates.
 * `true` means a recognized style (even before its first visible frame);
 * `false` allows the caller to use its existing fallback effect renderer.
 * Includes weapon impact cels, but never HP changes, camera moves or the final
 * generic kill explosion. `hit:false` suppresses target impact/damage cels.
 */
export function drawAttackEffect(c,options={}){
 if(!styles.has(options.style)||!validPoint(options.origin)||!validPoint(options.target))return false;
 const fire=Number.isFinite(options.fire)?options.fire:100,provided=Array.isArray(options.hits)?options.hits.filter(Number.isFinite):[],hits=provided.length?[...provided].sort((a,b)=>a-b):[fire+40];
 const o={...options,frame:Number.isFinite(options.frame)?options.frame:0,fire,hits,finish:Math.max(hits.at(-1)+8,Number.isFinite(options.finish)?options.finish:hits.at(-1)+58),origins:(Array.isArray(options.origins)?options.origins:[]).filter(validPoint),dir:Math.sign(options.dir)||Math.sign(options.target.x-options.origin.x)||1,color:options.color||'#8de8ff',seed:seedNumber(options.seed),scale:clamp(Number.isFinite(options.scale)?options.scale:1,.15,4),hit:options.hit!==false,kill:options.kill===true};
 if(o.frame<0||o.frame>o.finish+40)return true;
 c.save();c.lineCap='round';c.lineJoin='round';
 try{
  if(o.style==='wave-cannon')drawWave(c,o);
  else if(['beam-stream','signal-beam','magnum-beam'].includes(o.style))drawBeam(c,o);
  else if(o.style==='naval-salvo')drawSalvo(c,o,false);
  else if(o.style==='barrage')drawSalvo(c,o,true);
  else if(o.style==='missile-salvo')drawMissiles(c,o);
  else if(['slash-combo','cross-slash'].includes(o.style))drawSlashes(c,o);
  else if(o.style==='drill-charge')drawDrill(c,o);
  else if(['rocket-punch','iron-cutter'].includes(o.style))drawPunch(c,o);
  else if(o.style==='breast-flame')drawBreast(c,o);
  else if(o.style==='black-hole')drawBlackHole(c,o);
  else if(['remote-beams','fin-funnels','dragoon-swarm','shield-funnels'].includes(o.style))drawRemote(c,o);
  else if(o.style==='leaf-slasher')drawLeaf(c,o);
  else if(o.style==='fighter-squadron')drawSquadron(c,o);
  else if(o.style==='distortion-charge')drawDistortion(c,o);
 }finally{c.restore();}
 return true;
}
