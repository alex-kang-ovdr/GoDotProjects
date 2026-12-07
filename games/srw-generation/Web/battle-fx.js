/** Deterministic, held 2D effect drawings reconstructed from public V screens. */
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const noise=n=>{const v=Math.sin(n*91.73+17.19)*43758.5453;return v-Math.floor(v);};
const mix=(a,b,t)=>a+(b-a)*t;
function shape(c,points,fill){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=fill;c.fill();}
function stroke(c,points,color,width){c.beginPath();c.moveTo(...points[0]);for(let i=1;i<points.length-1;i++){const p=points[i],n=points[i+1];c.quadraticCurveTo(p[0],p[1],(p[0]+n[0])/2,(p[1]+n[1])/2);}c.lineTo(...points.at(-1));c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function flowShape(c,points,fill){c.beginPath();const last=points.at(-1),first=points[0];c.moveTo((last[0]+first[0])/2,(last[1]+first[1])/2);for(let i=0;i<points.length;i++){const p=points[i],n=points[(i+1)%points.length];c.quadraticCurveTo(p[0],p[1],(p[0]+n[0])/2,(p[1]+n[1])/2);}c.closePath();c.fillStyle=fill;c.fill();}

/** A widening energy stream with irregular silhouette and flowing filaments. */
export function drawEnergyStream(c,origin,end,frame,{width=76,color='#ff15dd',hot=false}={}){
 const dx=end.x-origin.x,dy=end.y-origin.y,length=Math.hypot(dx,dy);if(length<2)return;
 const tick=Math.floor(frame/2),wave=t=>(Math.sin(t*13-tick*.63)+Math.sin(t*29+tick*.41)*.33)*Math.sin(t*Math.PI),edge=t=>width*(.09+.91*Math.pow(t,.65))*(1+.11*Math.sin(t*22+tick*.8));
 c.save();c.translate(Math.round(origin.x),Math.round(origin.y));c.rotate(Math.atan2(dy,dx));c.globalCompositeOperation='screen';c.lineJoin='round';
 for(const [factor,alpha,fill] of [[1.7,.16,color],[1.18,.35,color],[1,.94,color],[.68,.45,hot?'#ffba37':'#ff46f3']]){
  const top=[],bottom=[];for(let i=0;i<=32;i++){const t=i/32,x=t*length,y=wave(t)*width*.16,w=edge(t)*factor;top.push([x,y-w]);bottom.unshift([x,y+w]);}
  c.globalCompositeOperation=factor===1?'source-over':'screen';c.globalAlpha=alpha;flowShape(c,[...top,...bottom],fill);
 }
 c.globalCompositeOperation='screen';c.globalAlpha=.95;
 for(let ribbon=0;ribbon<4;ribbon++){
  const points=[];for(let i=0;i<=34;i++){const t=i/34,phase=t*7+tick*.27+ribbon*1.8,y=wave(t)*width*.1+Math.sin(phase)*width*.56*Math.sin(t*Math.PI);points.push([t*length,y]);}
  stroke(c,points,hot?'#fff0a1':'#ff8bee',ribbon%2?3:6);stroke(c,points,'#fffaff',ribbon%2?1:2.5);
 }
 const glow=c.createRadialGradient(0,0,0,0,0,width*1.3);glow.addColorStop(0,'#ffffff');glow.addColorStop(.22,hot?'#fff6bf':'#ffe8fd');glow.addColorStop(.53,color+'ba');glow.addColorStop(1,color+'00');c.fillStyle=glow;c.fillRect(-width*1.3,-width*1.3,width*2.6,width*2.6);
 c.restore();
}

/** Curled ribbons converge into the abdomen; no geometric orbit rings. */
export function drawEnergyCharge(c,origin,frame,start,end,color='#ff24d9'){
 if(frame<start||frame>end+5)return;const t=clamp((frame-start)/(end-start)),tick=Math.floor(frame/2),fade=frame>end?1-(frame-end)/5:1;
 c.save();c.translate(Math.round(origin.x),Math.round(origin.y));c.globalCompositeOperation='screen';c.globalAlpha=fade;
 for(let ribbon=0;ribbon<5;ribbon++){
  const points=[];for(let i=0;i<=24;i++){const p=i/24,angle=ribbon*1.257+tick*.06+p*3.6,r=(1-p)*(130+70*t);points.push([Math.cos(angle)*r,Math.sin(angle)*r*.65]);}
  stroke(c,points,color+'77',5+7*t);stroke(c,points,ribbon%2?'#fff3fd':color,1.5+3*t);
 }
 const radius=12+35*t,g=c.createRadialGradient(0,0,0,0,0,radius);g.addColorStop(0,'#fffaff');g.addColorStop(.3,'#ffb5f5');g.addColorStop(.55,color+'d0');g.addColorStop(1,color+'00');c.fillStyle=g;c.fillRect(-radius,-radius,radius*2,radius*2);c.restore();
}

/** A tapered exhaust ribbon follows each funnel's actual path, with depth. */
export function drawFunnelTrail(c,points,width=10,frame=0){
 if(points.length<2)return;const tick=Math.floor(frame/2),left=[],right=[];
 for(let i=0;i<points.length;i++){const p=points[i],a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,w=width*(1-i/(points.length-1))*(.7+noise(tick+i)*.6);left.push([p.x-dy/d*w,p.y+dx/d*w]);right.unshift([p.x+dy/d*w,p.y-dx/d*w]);}
 c.save();c.globalCompositeOperation='screen';c.globalAlpha=.32;stroke(c,points.map(p=>[p.x,p.y]),'#ffe54a',width*3);c.globalAlpha=1;shape(c,[...left,...right],'#fff264');stroke(c,points.slice(0,Math.ceil(points.length*.65)).map(p=>[p.x,p.y]),'#ffffd2',2);c.restore();
}

function cloud(c,x,y,r,seed,color){
 const points=[];for(let i=0;i<18;i++){const a=i*Math.PI/9,rr=r*(.83+noise(i+seed)*.28);points.push([x+Math.cos(a)*rr,y+Math.sin(a)*rr*.86]);}
 c.beginPath();const p=points.at(-1);c.moveTo((p[0]+points[0][0])/2,(p[1]+points[0][1])/2);
 for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];c.quadraticCurveTo(a[0],a[1],(a[0]+b[0])/2,(a[1]+b[1])/2);}
 c.closePath();c.fillStyle=color;c.fill();
}

/** Layered explosion cels; geometry changes every three frames, not a soft orb. */
export function drawCelExplosion(c,x,y,age,{size=1,pink=false}={}){
 if(age<0||age>92)return;const tick=Math.floor(age/3),t=age/92,growth=1-(1-clamp(age/30))**3,fade=1-clamp((age-62)/30);
 const edge=pink?'#ff497c':'#ec5727',middle=pink?'#ff9eae':'#ffb557',core=pink?'#ffedce':'#fff1bc';
 c.save();c.globalAlpha=fade;
 for(let i=0;i<8;i++){
  const angle=i*2.4,spread=(24+age*1.5)*size,xx=x+Math.cos(angle)*spread,yy=y+Math.sin(angle)*spread*.68-age*.32*size,r=(40+noise(i+26)*57)*size*growth;
  if(t>.45)cloud(c,xx,yy,r*1.12,i+tick,'#3c3347');
  cloud(c,xx,yy,r,i+tick,edge);cloud(c,xx-r*.07,yy-r*.1,r*.88,i+tick,middle);if(t<.72)cloud(c,xx-r*.06,yy-r*.15,r*.74,i+tick,core);
 }
 for(let i=0;i<13;i++){const angle=i*2.399,d=(60+age*8)*(1+noise(i)*.3)*size,xx=x+Math.cos(angle)*d,yy=y+Math.sin(angle)*d*.6+age*age*.012,rr=(2+noise(i+8)*4)*size;shape(c,[[xx-rr,yy-rr*.5],[xx+rr*1.7,yy-rr*.2],[xx+rr,yy+rr],[xx-rr*.4,yy+rr*.3]],'#151820');}
 c.restore();
}
