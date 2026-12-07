// Native-resolution arcade drawing. All colours are baked into pixels, never a screen tint.
const TAU=Math.PI*2;
const ramps={
  p38:['#263cc8','#556bff','#8ebdff','#d9f5ff'],
  f5u:['#0038b5','#086cff','#43c7ff','#e3ffff'],
  ta152:['#006d0a','#00bb2f','#0aff9a','#b9fff1'],
  ki84:['#a84b00','#ff9b00','#fff543','#ffffdb'],
  j7w:['#4d00ce','#8d37ff','#c585ff','#f1dcff'],
  mosquito:['#005c23','#00b84a','#36ffb5','#dffff0'],
};

const glyphs={
 '0':['01110','11011','11011','11011','11011','11011','01110'],
 '1':['00110','01110','00110','00110','00110','00110','01111'],
 '2':['01110','11011','00011','00110','01100','11000','11111'],
 '3':['11110','00011','00011','01110','00011','00011','11110'],
 '4':['00011','00111','01111','11011','11111','00011','00011'],
 '5':['11111','11000','11000','11110','00011','11011','01110'],
 '6':['00110','01100','11000','11110','11011','11011','01110'],
 '7':['11111','00011','00110','00110','01100','01100','01100'],
 '8':['01110','11011','11011','01110','11011','11011','01110'],
 '9':['01110','11011','11011','01111','00011','00110','01100'],
 A:['01110','11011','11011','11111','11011','11011','11011'],
 B:['11110','11011','11011','11110','11011','11011','11110'],
 C:['01111','11000','11000','11000','11000','11000','01111'],
 D:['11110','11011','11011','11011','11011','11011','11110'],
 E:['11111','11000','11000','11110','11000','11000','11111'],
 F:['11111','11000','11000','11110','11000','11000','11000'],
 G:['01111','11000','11000','11011','11011','11011','01111'],
 H:['11011','11011','11011','11111','11011','11011','11011'],
 I:['11111','00110','00110','00110','00110','00110','11111'],
 J:['00111','00011','00011','00011','11011','11011','01110'],
 K:['11011','11011','11110','11100','11110','11011','11011'],
 L:['11000','11000','11000','11000','11000','11000','11111'],
 M:['10001','11011','11111','10101','10101','10101','10101'],
 N:['10011','11011','11011','11111','11011','11011','11001'],
 O:['01110','11011','11011','11011','11011','11011','01110'],
 P:['11110','11011','11011','11110','11000','11000','11000'],
 Q:['01110','11011','11011','11011','11111','01110','00011'],
 R:['11110','11011','11011','11110','11100','11011','11011'],
 S:['01111','11000','11000','01110','00011','00011','11110'],
 T:['11111','00110','00110','00110','00110','00110','00110'],
 U:['11011','11011','11011','11011','11011','11011','01110'],
 V:['11011','11011','11011','11011','11011','01110','00100'],
 W:['10101','10101','10101','10101','11111','11011','10001'],
 X:['11011','11011','01110','00100','01110','11011','11011'],
 Y:['11011','11011','11011','01110','00110','00110','00110'],
 Z:['11111','00011','00110','01100','11000','11000','11111'],
 ':':['00000','00110','00110','00000','00110','00110','00000'],
 '.':['00000','00000','00000','00000','00000','00110','00110'],
 '-':['00000','00000','00000','11111','00000','00000','00000'],
 '+':['00000','00100','00100','11111','00100','00100','00000'],
 '!':['00110','00110','00110','00110','00110','00000','00110'],
 '/':['00011','00011','00110','00100','01100','11000','11000'],
 ' ':['00000','00000','00000','00000','00000','00000','00000'],
};

export function arcadeText(c,text,x,y,color='#ffffff',scale=1,align='left'){
  text=String(text).toUpperCase();const width=(text.length*6-1)*scale;
  if(align==='center')x-=width/2;else if(align==='right')x-=width;
  x=Math.round(x);y=Math.round(y);
  for(const [ox,oy]of [[-1,0],[1,0],[0,-1],[0,1],[1,2]]){
    c.fillStyle='#030304';
    for(let i=0;i<text.length;i++){const g=glyphs[text[i]]||glyphs[' '];for(let yy=0;yy<7;yy++)for(let xx=0;xx<5;xx++)if(g[yy][xx]==='1')c.fillRect(x+(i*6+xx)*scale+ox,y+yy*scale+oy,scale,scale);}
  }
  for(let i=0;i<text.length;i++){const g=glyphs[text[i]]||glyphs[' '];for(let yy=0;yy<7;yy++){
    c.fillStyle=color==='#ffffff'?(yy<3?'#ffffff':yy<5?'#dce5ec':'#aeb9c9'):color;
    for(let xx=0;xx<5;xx++)if(g[yy][xx]==='1')c.fillRect(x+(i*6+xx)*scale,y+yy*scale,scale,scale);
  }}
}

const rect=(c,color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));};
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
function disk(c,color,x,y,rx,ry=rx){
  rx=Math.max(.5,rx);ry=Math.max(.5,ry);c.fillStyle=color;
  for(let yy=-Math.floor(ry);yy<=Math.floor(ry);yy++){
    const xx=Math.floor(rx*Math.sqrt(Math.max(0,1-yy*yy/(ry*ry))));
    c.fillRect(Math.round(x)-xx,Math.round(y)+yy,xx*2+1,1);
  }
}
function line(c,color,x0,y0,x1,y1,width=1){
  x0=Math.round(x0);y0=Math.round(y0);x1=Math.round(x1);y1=Math.round(y1);
  const dx=Math.abs(x1-x0),sx=x0<x1?1:-1,dy=-Math.abs(y1-y0),sy=y0<y1?1:-1;
  let error=dx+dy;const w=Math.max(1,Math.round(width)),offset=Math.floor(w/2);c.fillStyle=color;
  for(;;){c.fillRect(x0-offset,y0-offset,w,w);if(x0===x1&&y0===y1)break;const twice=error*2;if(twice>=dy){error+=dy;x0+=sx;}if(twice<=dx){error+=dx;y0+=sy;}}
}
function surface(size){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  return canvas;
}
function cachedSprite(cache,key,size,paint){
  if(cache.has(key))return cache.get(key);
  const canvas=surface(size);if(!canvas)return null;
  const c=canvas.getContext('2d');c.imageSmoothingEnabled=false;paint(c,size/2,size/2);
  if(cache.size>=192)cache.delete(cache.keys().next().value);
  cache.set(key,canvas);return canvas;
}

export function drawMainShot(c,plane,power=1){
  const p=ramps[plane]||ramps.p38,level=clamp(Math.floor(power),0,4),len=[13,16,19,21,24][level];
  if(plane==='f5u'){
    // Official F5U captures show thin lavender rods, distinct from its blue
    // search lasers and from Shinden's broad pointed violet shot.
    rect(c,'#434ba9',0,-len-2,1,len+8);
    rect(c,'#6876d7',-1,-len,3,len+3);
    rect(c,'#aab9fa',0,-len+2,1,len-3);
    if(level>=2)rect(c,'#c4d1ff',-1,-len+4,1,len-7);
    return;
  }
  // A bright spindle and a one-pixel tail retain the individual feathers in a salvo.
  // Mosquito's green shot and the violet Shinden shot are visible in the official captures.
  for(let y=-len;y<6;y++){
    const distance=y+len;
    const half=distance<2?0:distance<5?1:y<-5?(level>=2?2:1):y<0?1:0;
    rect(c,p[0],-half,y,half*2+1,1);
    if(half>0)rect(c,p[1],-half+1,y,Math.max(1,half*2-1),1);
    if(distance>2&&y<-2)rect(c,p[2],0,y,1,1);
    if(distance>5&&y<-8)rect(c,p[3],0,y,1,1);
    if(half===2&&y<-7)rect(c,p[2],-1,y,1,1);
  }
  if(level>=3){rect(c,p[1],-3,-len+7,1,5);rect(c,p[2],3,-len+7,1,4);}
  if(level===4){rect(c,p[2],-2,-4,1,4);rect(c,p[1],2,-4,1,4);}
}

export function drawSecondaryShot(c,s,frame=0){
  const phase=Math.floor(frame/2)%3;
  if(s.kind==='laser'){
    const p=s.weapon==='ki84'?['#9e5211','#f7a31f','#fff58a','#fffde5']:ramps.f5u;
    rect(c,p[0],-2,-20,5,26);rect(c,p[1],-1,-22,3,29);
    rect(c,p[2],-1,-20,2,25);rect(c,p[3],0,-18,1,20);
    rect(c,p[2],0,-23,1,4);rect(c,p[1],0,6,1,3+phase);
  }else if(s.kind==='option'){
    // Shusui: short swept wings, narrow canopy, separate hot rocket exhaust.
    rect(c,'#102a1a',-1,-8,3,16);rect(c,'#142817',-6,-2,13,4);
    rect(c,'#4a774b',-5,-2,11,2);rect(c,'#9bb28a',-5,-2,5,1);
    rect(c,'#224428',-4,0,9,3);rect(c,'#416f49',-2,-5,5,10);
    rect(c,'#abc4ab',-1,-7,2,12);rect(c,'#e0ead0',-1,-6,1,7);
    rect(c,'#0e2b3e',0,-4,2,4);rect(c,'#57989f',0,-4,1,2);
    rect(c,'#163b22',-3,5,7,2);rect(c,'#cd4018',0,8,2,3+phase);
    rect(c,'#ffb834',0,7,2,3);rect(c,'#fff1be',0,7,1,2);
  }else{
    const heavy=s.weapon==='ta152',heat=s.weapon==='j7w',r=heavy?2:1;
    const nose=heavy?-12:-9,tail=heavy?8:5;
    rect(c,'#171a22',-r-1,nose+2,r*2+3,tail-nose);
    rect(c,'#737d87',-r,nose+1,r*2+1,tail-nose-1);
    rect(c,'#cdd8dc',-r,nose+2,1,tail-nose-2);
    rect(c,'#f5f4df',-r,nose+4,1,4);
    rect(c,heat?'#cc713c':'#b3291d',-r,nose+3,r*2+1,2);
    rect(c,'#e6d8bf',0,nose,1,2);
    rect(c,'#424d61',-r-3,tail-5,r*2+7,4);
    rect(c,'#c9d1d2',-r-3,tail-5,r+2,1);rect(c,'#8999a5',r+1,tail-4,3,1);
    rect(c,'#c8d7d9',-r,tail-6,1,5);rect(c,'#464a5c',0,tail-3,1,4);
    const exhaust=s.weapon==='p38'?['#0752ba','#159bf4','#6ce6ff','#e6ffff']:['#ba1e06','#f86509','#ffe440','#ffffdf'];
    rect(c,exhaust[0],-r,tail+1,r*2+1,6+phase*2);
    rect(c,exhaust[1],-r,tail+1,r*2+1,4+phase);
    rect(c,exhaust[2],0,tail,1,5+phase);rect(c,exhaust[3],0,tail,1,3);
    if(heavy){rect(c,'#353b48',-4,-5,9,2);rect(c,'#c1c9bd',-3,-5,6,1);rect(c,'#ddad55',-1,-8,3,2);}
    else if(heat){rect(c,'#6e321b',-2,-6,5,3);rect(c,'#ffa34d',-1,-6,2,2);rect(c,'#fff1b9',0,-8,1,2);}
    else if(s.weapon==='p38'){rect(c,'#1c4578',-1,-3,3,2);rect(c,'#7ac8dc',-1,-3,1,1);}
    else if(s.weapon==='mosquito'){rect(c,'#6d5c36',-2,-5,5,2);rect(c,'#e7d7a6',-1,-5,2,1);}
  }
}

const bulletCache=new Map();
const bulletRamps=[
  ['#a81202','#f13902','#ff9f10','#ffe84a','#ffffef'],
  ['#454c68','#8793af','#c1cede','#f5f5da','#ffffff'],
  ['#712761','#bf468f','#f9a5b8','#ffe4d6','#ffffff'],
];
function paintBullet(c,x,y,color,big,direction,phase){
  const ramp=bulletRamps[color],angle=direction*TAU/16,co=Math.cos(angle),si=Math.sin(angle);
  const across=big?3.5:2.7,along=big?5:color===1?4.2:3.1;
  for(let yy=-6;yy<=6;yy++)for(let xx=-6;xx<=6;xx++){
    const forward=xx*co+yy*si,side=-xx*si+yy*co;
    const d=forward*forward/(along*along)+side*side/(across*across);
    if(d>1)continue;
    let tone=d>.71?0:d>.45?1:d>.19?2:3;
    if(d<.3&&side<.65&&forward>-along*.45)tone=4;
    if(phase&&d<.5&&side<-.7&&forward<0)tone=Math.min(4,tone+1);
    rect(c,ramp[tone],x+xx,y+yy,1,1);
  }
}
export function drawEnemyBullet(c,b){
  const x=Math.round(b.x),y=Math.round(b.y),big=b.r>2.5;
  const color=typeof b.color==='number'?((Math.floor(b.color)%3)+3)%3:0;
  const direction=(Math.round(Math.atan2(b.vy||0,b.vx||0)/TAU*16)+16)%16;
  const phase=Math.floor((b.age||0)*12)%2,key=`${color}:${Number(big)}:${direction}:${phase}`;
  const sprite=cachedSprite(bulletCache,key,16,(ctx,xx,yy)=>paintBullet(ctx,xx,yy,color,big,direction,phase));
  if(sprite)c.drawImage(sprite,x-8,y-8);else paintBullet(c,x,y,color,big,direction,phase);
}

const blastCache=new Map();
function hash(x,y){let a=Math.imul(x+71,374761393)^Math.imul(y+39,668265263);a=(a^(a>>>13));return((Math.imul(a,1274126177)^(a>>>16))>>>0)/4294967295;}
const blastTimes=[0,.04,.085,.14,.20,.27,.35,.44,.53,.62,.70,.77,.83,.89,.94,.98];
function blastFrames(size){
  if(blastCache.has(size))return blastCache.get(size);
  if(typeof document==='undefined')return null;
  const frames=[];
  // Separate lobes bloom, roll and cool: the hot core is not a shrinking orange disc.
  for(let f=0;f<16;f++){
    const t=f/15,canvas=surface(size),ctx=canvas.getContext('2d'),data=ctx.createImageData(size,size);
    const spread=size*(.055+Math.min(.25,t*.47));
    const growth=[.13,.23,.39,.58,.75,.89,.97,1,1.02,1.02,1,.98,.94,.9,.84,.76][f];
    const lobes=[];
    for(let i=0;i<9;i++){
      const a=i*TAU/9+(i%2)*.15;
      const reach=spread*(.67+hash(i,91)*.32);
      lobes.push({x:size/2+Math.cos(a)*reach,y:size/2+Math.sin(a)*reach-t*size*.08,
        r:size*.24*growth*(.74+hash(i,11)*.30),heat:hash(i,24)*.12});
    }
    lobes.push({x:size/2,y:size/2-t*size*.055,r:size*.3*growth,heat:.14});
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      let field=-10,light=0;
      for(const l of lobes){
        const dx=(x-l.x)/(l.r||1),dy=(y-l.y)/(l.r||1);
        const q=1-Math.sqrt(dx*dx+dy*dy);
        if(q>field){field=q;light=(-dx*.08-dy*.15)+l.heat;}
      }
      const coarse=hash(Math.floor(x/3)+f,Math.floor(y/3)),grain=hash(x+f*2,y);
      if(field+coarse*.09<0)continue;
      if(f>12&&grain<(f-12)*.12)continue;
      const heat=field*.75+light+coarse*.14+grain*.05-Math.max(0,t-.31)*1.55;
      let rgb;
      if(f<2)rgb=field>.12?[255,255,230]:field>.015?[255,229,104]:[239,113,7];
      else if(heat>.71)rgb=[255,255,226];
      else if(heat>.53)rgb=[255,246,155];
      else if(heat>.35)rgb=[255,211,61];
      else if(heat>.18)rgb=[255,153,17];
      else if(heat>.035)rgb=[238,81,7];
      else if(heat>-.10&&f<10)rgb=[178,38,10];
      else{
        const shade=field*.29+light*.7+coarse*.17;
        rgb=shade>.34?[142,137,119]:shade>.22?[104,101,91]:shade>.10?[72,70,65]:[40,40,38];
      }
      const idx=(y*size+x)*4;data.data[idx]=rgb[0];data.data[idx+1]=rgb[1];data.data[idx+2]=rgb[2];
      data.data[idx+3]=f<12?255:Math.round((16-f)/4*255);
    }
    ctx.putImageData(data,0,0);
    if(f<2){const r=Math.max(2,Math.round(size*(.18+f*.08)));line(ctx,'#fffce0',size/2-r,size/2,size/2+r,size/2,1);line(ctx,'#fffce0',size/2,size/2-r,size/2,size/2+r,1);}
    frames.push(canvas);
  }
  blastCache.set(size,frames);return frames;
}
export function drawExplosion(c,e){
  const size=e.size<11?24:e.size<19?40:e.size<28?56:80;
  const frames=blastFrames(size),progress=clamp(e.age/Math.max(.001,e.total||.4),0,1);
  let frame=0;while(frame<15&&progress>=blastTimes[frame+1])frame++;
  if(frames)c.drawImage(frames[frame],Math.round(e.x-size/2),Math.round(e.y-size/2));
  else {disk(c,progress<.15?'#fff7c4':progress<.6?'#ff9b12':'#68665c',e.x,e.y,e.size);}
}

const smokeCache=new Map();
function paintSmoke(c,x,y,size,phase){
  disk(c,'#27292a',x,y,size,size*.76);
  disk(c,'#454747',x-size*.23,y-size*.18,size*.8,size*.72);
  disk(c,'#646764',x-size*.22,y-size*.28,size*.54,size*.51);
  disk(c,'#858780',x-size*.34,y-size*.36,size*.29,size*.25);
  disk(c,'#393d3e',x+size*.49,y+size*.12,size*.45,size*.37);
  disk(c,'#5a5c57',x+size*.21,y-size*.4,size*.43,size*.3);
  for(let i=0;i<size*2;i++){
    const xx=Math.floor(hash(i,phase)*size*1.5-size*.75),yy=Math.floor(hash(i+41,phase)*size-size*.5);
    if(hash(i,23)>.5)rect(c,'#4d514f',x+xx,y+yy,1,1);
  }
}
export function drawParticle(c,a){
  const x=Math.round(a.x),y=Math.round(a.y),size=clamp(Math.ceil(a.size*(a.smoke?1+a.age*.65:1)),1,16);
  const incomingAlpha=c.globalAlpha;
  if(a.smoke&&a.weapon){
    // Propellant smoke is smaller and lighter than destruction smoke. Hot
    // rocket cores cool into detached exhaust pixels rather than a dark cloud.
    const age=a.age||0,p=a.weapon==='j7w'?['#623c38','#b97758','#ffb757']:a.weapon==='ta152'?['#6e7163','#afb39a','#fff4ad']:a.weapon==='p38'?['#415a85','#71b6d7','#b9f1ff']:['#6d7980','#b7c8c5','#eef0d8'];
    c.globalAlpha=incomingAlpha*clamp(a.ttl*2.8,0,.78);
    disk(c,p[0],x,y,size,size*.65);disk(c,p[1],x-1,y-1,Math.max(1,size*.65),Math.max(1,size*.5));
    if(age<.07){rect(c,a.hot?'#ffe7a6':p[2],x,y-1,1,2);}
    if(a.weapon==='j7w'&&age<.12){rect(c,'#ffaf4c',x+(Math.floor(age*40)%2?2:-2),y+2,1,1);}
  }else if(a.smoke){
    c.globalAlpha=incomingAlpha*clamp(a.ttl*1.8,0,.72);
    const phase=Math.floor((a.age||0)*6)%3,key=`${size}:${phase}`;
    const sprite=cachedSprite(smokeCache,key,40,(ctx,xx,yy)=>paintSmoke(ctx,xx,yy,size,phase));
    if(sprite)c.drawImage(sprite,x-20,y-20);else paintSmoke(c,x,y,size,phase);
  }else{
    c.globalAlpha=incomingAlpha*clamp(a.ttl*4,0,1);
    const speed=Math.hypot(a.vx||0,a.vy||0),stretch=clamp(speed*.045,1,5),angle=Math.atan2(a.vy||0,a.vx||0);
    const color=a.age<.09?'#ffffdf':a.age<.24?'#ffd34c':'#e86819';
    line(c,color,x,y,x-Math.cos(angle)*stretch,y-Math.sin(angle)*stretch,1);
    if(size>2&&a.age<.16){rect(c,'#fffbe5',x,y,2,1);rect(c,'#e9861d',x-1,y+1,2,1);}
  }
  c.globalAlpha=incomingAlpha;
}

// A latched heat missile burns along the contact surface; it does not restart
// a whole explosion on each render frame. Its phase begins at attachment.
export function drawHeatContact(c,s){
  const x=Math.round(s.x),y=Math.round(s.y),age=s.attachAge||0,phase=Math.floor(age*30)%6;
  const fade=clamp((s.ttl||.7)/.15,0,1),alpha=c.globalAlpha;c.globalAlpha=alpha*fade;
  disk(c,'#6b2e1f',x,y+1,5,3);disk(c,'#df5914',x,y,4,2);
  for(let i=0;i<5;i++){
    const xx=x+(i-2)*2,len=4+(phase+i*3)%5;
    line(c,'#cf3711',xx,y+1,xx+(i%2?1:-1),y-len,2);
    line(c,'#ffad25',xx,y,xx,y-len+2,1);
  }
  rect(c,'#fff1a5',x-2,y-3,5,2);rect(c,'#ffffe6',x-1,y-2,2,2);
  for(let i=0;i<2;i++)rect(c,'#ffd457',x-4+i*7,y-7-(phase+i*2)%6,1,2);
  c.globalAlpha=alpha;
}

const napalmCache=new Map();
function paintNapalm(c,x,y,r,phase){
  const t=phase/12,grow=Math.min(1,.44+t*3.8),cool=clamp((t-.65)/.35,0,1);
  const width=r*grow,bodyY=y-t*5;
  disk(c,cool>.6?'#534a3c':'#82330e',x,y+3,width,Math.max(2,width*.34));
  for(let i=0;i<7;i++){
    const seed=hash(i,phase%4),xx=x+(i-3)*width*.28;
    const reach=(8+hash(i,43)*r*.7)*(1-t*.55),yy=bodyY-reach*.3;
    disk(c,cool>.3?'#796d54':'#c34b0b',xx,yy,width*.31,reach*.65);
    if(cool<.75){
      disk(c,'#f9850b',xx-1,yy+1,width*.25,reach*.5);
      disk(c,'#ffd84c',xx-1,yy+reach*.13,width*.16,reach*.29);
      if(t<.55)disk(c,'#fff5c1',xx-1,yy+reach*.23,Math.max(1,width*.09),reach*.15);
    }
    if(t>.18&&i%2===0)rect(c,cool>.4?'#9e8a61':'#ffbf43',xx+(seed-.5)*6,yy-reach*.7-t*8,1,2);
  }
  if(t>.42){
    for(let i=0;i<3;i++)disk(c,i%2?'#71644b':'#504b3e',x+(i-1)*r*.5,y-r*.7-t*10,3+t*4,3+t*3);
  }
}
export function drawNapalm(c,f){
  const r=clamp(Math.round(f.radius||16),8,24),phase=clamp(Math.floor((f.age||0)/.52*13),0,12),key=`${r}:${phase}`;
  const sprite=cachedSprite(napalmCache,key,80,(ctx,x,y)=>paintNapalm(ctx,x,y,r,phase));
  const alpha=c.globalAlpha;c.globalAlpha=alpha*clamp((.52-(f.age||0))/.1,0,1);
  if(sprite)c.drawImage(sprite,Math.round(f.x)-40,Math.round(f.y)-40);else paintNapalm(c,f.x,f.y,r,phase);
  c.globalAlpha=alpha;
}

const plasmaCache=new Map();
function paintPlasma(c,x,y,r,phase){
  const points=[],paths=[];
  for(let i=0;i<44;i++){
    const a=i*TAU/44,rr=r*(.89+.07*Math.sin(a*7+phase*.65)+.045*Math.cos(a*11-phase));
    points.push([x+Math.cos(a)*rr,y+Math.sin(a)*rr]);
  }
  paths.push(points);
  // Interwoven uneven loops leave open holes in the mine, as in the official
  // rail-stage capture. Avoid a symmetric wheel of spokes or solid glow disc.
  for(let i=0;i<5;i++){
    const a=i*2.37+phase*.035,reach=r*(.25+hash(i,5)*.22),cx=x+Math.cos(a)*reach,cy=y+Math.sin(a)*reach;
    const rx=r*(.23+hash(i,8)*.14),ry=r*(.2+hash(i,12)*.14),loop=[];
    for(let j=0;j<28;j++){
      const t=j*TAU/28,warp=1+.15*Math.sin(t*3+phase*.45+i)+.09*Math.cos(t*5-phase*.3);
      loop.push([cx+Math.cos(t)*rx*warp,cy+Math.sin(t)*ry*warp]);
    }
    paths.push(loop);
  }
  for(const [color,width]of [['#4b1d8d',7],['#9752da',5],['#d6a5f5',3],['#fff0ff',1]])
    for(const path of paths)for(let i=0;i<path.length;i++){const p=path[i],q=path[(i+1)%path.length];line(c,color,p[0],p[1],q[0],q[1],width);}
  const center=[];
  for(let i=0;i<20;i++){const a=i*TAU/20;center.push([x+Math.cos(a)*4,y+Math.sin(a)*4]);}
  for(let i=0;i<center.length;i++){const p=center[i],q=center[(i+1)%center.length];line(c,'#fff5ff',p[0],p[1],q[0],q[1],1);}
}
export function drawPlasma(c,e){
  const r=Math.round(e.radius||(25+e.level*7)),phase=Math.floor(e.age*18)%12,size=r*2+16,key=`${r}:${phase}`;
  const sprite=cachedSprite(plasmaCache,key,size,(ctx,x,y)=>paintPlasma(ctx,x,y,r,phase));
  if(sprite)c.drawImage(sprite,Math.round(e.x-size/2),Math.round(e.y-size/2));else paintPlasma(c,e.x,e.y,r,phase);
}

// Brief surface sparks, bullet interception and debris use their own lifetimes;
// they do not become miniature full-size death explosions.
export function drawImpact(c,e){
  const kind=e.kind||'hit',t=clamp((e.age||0)/Math.max(.001,e.total||.16),0,1);
  if(t>=1)return;
  const x=Math.round(e.x),y=Math.round(e.y),angle=e.angle??-Math.PI/2;
  const incomingAlpha=c.globalAlpha;c.globalAlpha=incomingAlpha*(1-t*.8);
  if(kind==='cancel'){
    const r=2+Math.floor(t*7),color=t<.35?'#fffce3':e.color||'#adcbe4';
    for(let i=0;i<4;i++){const a=i*TAU/4+Math.PI/4;line(c,color,x+Math.cos(a)*r,y+Math.sin(a)*r,x+Math.cos(a)*(r+2),y+Math.sin(a)*(r+2),1);}
    if(t<.25){rect(c,'#ffffff',x-1,y,3,1);rect(c,'#ffffff',x,y-1,1,3);}
  }else if(kind==='muzzle'){
    const reach=(2+Math.sin(t*Math.PI)*7)*(1-t*.4),spread=2.5*(1-t*.65);
    for(const side of [-1,0,1]){
      const a=angle+side*.3;
      line(c,e.color||'#ffce66',x,y,x+Math.cos(a)*reach,y+Math.sin(a)*reach,side?1:Math.max(1,Math.round(spread)));
    }
    if(t<.55)line(c,'#ffffe9',x,y,x+Math.cos(angle)*reach*.7,y+Math.sin(angle)*reach*.7,1);
  }else if(kind==='release'){
    const r=3+t*15;
    for(let i=0;i<8;i++){
      const a=i*TAU/8,near=r-2,far=r+2*(1-t);
      line(c,t<.22?'#fffce5':e.color||'#b9dfff',x+Math.cos(a)*near,y+Math.sin(a)*near*.7,x+Math.cos(a)*far,y+Math.sin(a)*far*.7,1);
    }
    if(t<.32){rect(c,'#ffffff',x-3,y-1,7,2);rect(c,'#ffffff',x,y-4,1,8);}
  }else if(kind==='beam'){
    const width=3+t*10;
    line(c,'#188ec9',x-width,y+1,x+width,y+1,3);
    line(c,e.color||'#abffff',x-width,y,x+width,y,1);
    for(const side of [-1,1])line(c,'#eaffff',x+side*width*.4,y,x+side*width,y-2-t*8,1);
    if(t<.4)rect(c,'#ffffff',x-2,y-2,5,3);
  }else if(kind==='heat'){
    const reach=2+t*9;
    for(let i=0;i<4;i++){
      const a=angle+(i-1.5)*.55;
      line(c,i%2?e.color||'#ffbc4c':'#ff6a16',x+Math.cos(a)*reach*.2,y+Math.sin(a)*reach*.2,x+Math.cos(a)*reach,y+Math.sin(a)*reach-t*2,1);
    }
    if(t<.45)disk(c,'#fff0a0',x,y,2,1);
  }else if(kind==='debris'){
    const r=3+t*12;
    for(let i=0;i<5;i++){
      const a=i*TAU/5+angle,xx=x+Math.cos(a)*r,yy=y+Math.sin(a)*r+t*t*9;
      rect(c,i%2?'#3b4246':'#a0a69d',xx,yy,2,2);rect(c,'#d2d4b7',xx,yy,1,1);
    }
  }else{
    const reach=2+t*11;
    for(let i=0;i<5;i++){
      const a=angle+(i-2)*.65,near=reach*(.35+(i%2)*.15);
      line(c,i%2?e.color||'#ffaf27':'#fff3c5',x+Math.cos(a)*near,y+Math.sin(a)*near,x+Math.cos(a)*(reach+2),y+Math.sin(a)*(reach+2),1);
    }
    if(t<.4){rect(c,'#fffefa',x-2,y-1,5,2);rect(c,'#ffe569',x-1,y-3,2,6);rect(c,'#ffffff',x,y-1,1,2);}
  }
  c.globalAlpha=incomingAlpha;
}

export function drawCharge(c,p,{time=0,level=1,ready=false,progress=0,color='#8ebdff'}={}){
  const phase=Math.floor(time*30),full=ready&&level>0,r=full?14:19-clamp(progress,0,1)*5;
  const count=full?8:5;
  for(let i=0;i<count;i++){
    const a=i*TAU/count+phase*(full?.12:-.11),rr=r+(i%2?0:1);
    const x=Math.round(p.x+Math.cos(a)*rr),y=Math.round(p.y+Math.sin(a)*rr);
    rect(c,'#172338',x-1,y-1,3,3);rect(c,full?color:'#979f9b',x,y,1,1);
    if(full){line(c,color,x,y,x-Math.cos(a+.65)*3,y-Math.sin(a+.65)*3,1);rect(c,'#fffce0',x,y,1,1);}
  }
  if(full&&phase%6<3){rect(c,'#fffad5',p.x-1,p.y-12,3,2);rect(c,color,p.x,p.y-15,1,3);}
}

export function drawBombIcon(c,x,y){
  disk(c,'#0013b4',x,y,5,7);disk(c,'#070913',x,y,4,6);disk(c,'#6e737a',x,y-1,3,5);rect(c,'#dddfe3',x-1,y-4,1,7);rect(c,'#9ba3b0',x,y-4,1,7);rect(c,'#121526',x-3,y+4,7,2);rect(c,'#5b69ff',x-3,y+6,7,1);
}
