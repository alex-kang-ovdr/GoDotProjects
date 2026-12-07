import {SpriteBank} from './sprite-bank.js';
/* Native 320 × 224 renderer. Original atlas pixels never pass through smoothing. */
const W = 320, H = 224, FLOOR = 187;
const TAU = Math.PI * 2;
const CHAR = {
  kyo:{name:'KYO KUSANAGI',short:'KYO',color:'#f4b13d',skin:['#f8d0a0','#d99367','#96523f'],cloth:['#e9edf2','#a3afc3','#566481'],pants:['#30394f','#192236','#0d1424'],hair:['#322b31','#161c2a','#71504a'],accent:'#efb64c',glove:'#242d43'},
  iori:{name:'IORI YAGAMI',short:'IORI',color:'#b484ff',skin:['#f5c6aa','#d08e7b','#8c4f59'],cloth:['#22243c','#15182c','#0b0e1e'],pants:['#b83a4c','#792d45','#461f38'],hair:['#e95456','#a62942','#61253d'],accent:'#f1e7db',glove:'#edc4a2'},
  terry:{name:'TERRY BOGARD',short:'TERRY',color:'#f36655',skin:['#f4ca95','#c78c5c','#86503e'],cloth:['#ec4d48','#aa303d','#662438'],pants:['#568bb7','#345b87','#223c60'],hair:['#f3d275','#c3994c','#89643a'],accent:'#f7eee3',glove:'#e14f42'},
  mai:{name:'MAI SHIRANUI',short:'MAI',color:'#fb7eab',skin:['#ffd4b0','#d8957c','#975965'],cloth:['#ef4a5d','#b52b4d','#6f203f'],pants:['#f8d1ae','#d59176','#985465'],hair:['#6d3d3c','#3f2635','#a36750'],accent:'#fff0e0',glove:'#fff1df'},
  leona:{name:'LEONA HEIDERN',short:'LEONA',color:'#6dd6cd',skin:['#f4c5a3','#c58d78','#825366'],cloth:['#8ba778','#526f62','#344653'],pants:['#9ba47e','#687b62','#3c5350'],hair:['#65a1db','#3a61a1','#25366c'],accent:'#e3d7b0',glove:'#38414d'},
  ryo:{name:'RYO SAKAZAKI',short:'RYO',color:'#f6ae48',skin:['#f4c58e','#c38357','#844b3c'],cloth:['#f6b53d','#d07626','#86442b'],pants:['#e6a332','#ad6826','#6c3b2b'],hair:['#b67736','#74472b','#e1a354'],accent:'#26263b',glove:'#80472f'}
};
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function poly(c,points,fill,stroke=null,width=1){c.beginPath();c.moveTo(Math.round(points[0][0]),Math.round(points[0][1]));for(let i=1;i<points.length;i++)c.lineTo(Math.round(points[i][0]),Math.round(points[i][1]));c.closePath();if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.lineJoin='miter';c.stroke();}}
function line(c,points,col,width=1){c.beginPath();c.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)c.lineTo(points[i][0],points[i][1]);c.strokeStyle=col;c.lineWidth=width;c.stroke();}
function rect(c,x,y,w,h,col){c.fillStyle=col;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function seeded(seed){return()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
function text(c,value,x,y,size=7,color='#fff0cf',align='left',shadow=true){c.font=`900 ${size}px monospace`;c.textAlign=align;c.textBaseline='alphabetic';if(shadow){c.fillStyle='#111429';c.fillText(value,Math.round(x)+1,Math.round(y)+1);}c.fillStyle=color;c.fillText(value,Math.round(x),Math.round(y));}
// Integer-only arcade lettering prevents browser-font antialiasing on the HUD.
const PIXEL_FONT={
 A:['01110','11011','11011','11111','11011','11011','11011'],B:['11110','11011','11011','11110','11011','11011','11110'],C:['01111','11000','11000','11000','11000','11000','01111'],D:['11110','11011','11011','11011','11011','11011','11110'],E:['11111','11000','11000','11110','11000','11000','11111'],F:['11111','11000','11000','11110','11000','11000','11000'],G:['01111','11000','11000','11011','11011','11011','01111'],H:['11011','11011','11011','11111','11011','11011','11011'],I:['11111','00100','00100','00100','00100','00100','11111'],J:['00111','00011','00011','00011','11011','11011','01110'],K:['11011','11011','11110','11100','11110','11011','11011'],L:['11000','11000','11000','11000','11000','11000','11111'],M:['10001','11011','11111','10101','10101','10101','10101'],N:['11001','11001','11101','11111','11011','11011','11001'],O:['01110','11011','11011','11011','11011','11011','01110'],P:['11110','11011','11011','11110','11000','11000','11000'],Q:['01110','11011','11011','11011','11111','01110','00011'],R:['11110','11011','11011','11110','11100','11010','11011'],S:['01111','11000','11000','01110','00011','00011','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],U:['11011','11011','11011','11011','11011','11011','01110'],V:['11011','11011','11011','11011','11011','01110','00100'],W:['10101','10101','10101','10101','11111','11011','10001'],X:['11011','11011','01110','00100','01110','11011','11011'],Y:['11011','11011','11011','01110','00100','00100','00100'],Z:['11111','00011','00110','00100','01100','11000','11111'],
 '0':['01110','11011','11011','11011','11011','11011','01110'],'1':['00110','01110','00110','00110','00110','00110','11111'],'2':['11110','00011','00011','01110','11000','11000','11111'],'3':['11110','00011','00011','01110','00011','00011','11110'],'4':['11011','11011','11011','11111','00011','00011','00011'],'5':['11111','11000','11000','11110','00011','00011','11110'],'6':['01111','11000','11000','11110','11011','11011','01110'],'7':['11111','00011','00011','00110','00110','01100','01100'],'8':['01110','11011','11011','01110','11011','11011','01110'],'9':['01110','11011','11011','01111','00011','00011','11110'],'!':['00100','00100','00100','00100','00100','00000','00100'],'.':['00000','00000','00000','00000','00000','00110','00110'],'-':['00000','00000','00000','11111','00000','00000','00000'],' ':['00000','00000','00000','00000','00000','00000','00000']
};
function pixelText(c,value,x,y,{scale=1,align='left',color='#ffffff',outline='#111111',gradient=null,slant=0}={}){
 const s=String(value).toUpperCase(),width=Math.max(0,s.length*6-1)*scale;
 x=Math.round(x-(align==='center'?width/2:align==='right'?width:0));y=Math.round(y);
 const pixels=[];let cursor=x;
 for(const ch of s){const glyph=PIXEL_FONT[ch]||PIXEL_FONT[' '];for(let row=0;row<7;row++)for(let col=0;col<5;col++)if(glyph[row][col]==='1')pixels.push([cursor+col*scale+Math.floor((6-row)*slant),y+row*scale,row]);cursor+=6*scale;}
 if(outline){c.fillStyle=outline;for(const [px,py]of pixels)c.fillRect(px-1,py-1,scale+2,scale+2);}
 for(const [px,py,row]of pixels){c.fillStyle=gradient?.[Math.min(gradient.length-1,Math.floor(row*gradient.length/7))]||color;c.fillRect(px,py,scale,scale);}
 return width;
}
function limb(c,a,b,end,r1,r2,cols,outline='#101325'){
  const v=[b[0]-a[0],b[1]-a[1]],l=Math.hypot(...v)||1,n=[-v[1]/l,v[0]/l];
  const v2=[end[0]-b[0],end[1]-b[1]],l2=Math.hypot(...v2)||1,n2=[-v2[1]/l2,v2[0]/l2];
  const points=[[a[0]+n[0]*r1,a[1]+n[1]*r1],[b[0]+n[0]*r2,b[1]+n[1]*r2],[end[0]+n2[0]*(r2-1),end[1]+n2[1]*(r2-1)],[end[0]-n2[0]*(r2-1),end[1]-n2[1]*(r2-1)],[b[0]-n[0]*r2,b[1]-n[1]*r2],[a[0]-n[0]*r1,a[1]-n[1]*r1]];
  poly(c,points,cols[1],outline,2);
  poly(c,[[a[0]+n[0]*(r1-1),a[1]+n[1]*(r1-1)],[b[0]+n[0]*(r2-1),b[1]+n[1]*(r2-1)],[end[0]+n2[0]*(r2-2),end[1]+n2[1]*(r2-2)],[end[0]-1,end[1]],[b[0]-1,b[1]],[a[0]-1,a[1]]],cols[0]);
  line(c,[[b[0]-n[0]*r2,b[1]-n[1]*r2],[end[0]-n2[0]*(r2-1),end[1]-n2[1]*(r2-1)]],cols[2],2);
}
function boot(c,p,dir,color,light){poly(c,[[p[0]-4,p[1]-3],[p[0]+3,p[1]-3],[p[0]+3+dir*6,p[1]+2],[p[0]+3+dir*7,p[1]+5],[p[0]-5,p[1]+5]],color,'#121526');rect(c,p[0]-4,p[1]+4,dir>0?15:10,2,'#0c1527');rect(c,p[0]-2,p[1]-1,5,2,light);}
function fist(c,p,cols,glove,bare){poly(c,[[p[0]-3,p[1]-4],[p[0]+2,p[1]-4],[p[0]+5,p[1]-1],[p[0]+4,p[1]+4],[p[0]-2,p[1]+4],[p[0]-4,p[1]+1]],bare?cols[1]:glove,'#141a2a');rect(c,p[0]-2,p[1]-3,5,3,bare?cols[0]:'#d3c9c6');rect(c,p[0]+2,p[1],2,2,cols[0]);}

function poseFor(id,state,frame,attack,stance=''){
 const p={head:[50,28],neck:[50,41],hip:[48,77],shoulder:[46,46],backArm:[[43,47],[32,58],[43,56]],frontArm:[[55,47],[65,56],[66,43]],backLeg:[[44,76],[34,93],[32,111]],frontLeg:[[53,77],[61,94],[69,111]],bodyLean:0};
 if(id==='iori'){p.head=[53,32];p.neck=[50,44];p.frontArm=[[56,49],[68,63],[73,68]];p.backArm=[[43,49],[31,61],[37,70]];p.backLeg=[[44,76],[30,93],[25,111]];p.frontLeg=[[53,77],[64,94],[74,111]];}
 if(id==='mai'){p.head=[50,29];p.hip=[49,77];p.frontArm=[[55,47],[66,53],[67,40]];p.backArm=[[44,46],[34,57],[29,51]];p.backLeg=[[46,78],[43,95],[35,111]];p.frontLeg=[[54,78],[63,93],[65,111]];}
 if(id==='leona'){p.head=[51,30];p.frontArm=[[56,48],[65,57],[63,44]];p.backArm=[[43,48],[36,58],[48,53]];}
 if(id==='ryo'){p.head=[49,27];p.frontArm=[[56,47],[64,56],[65,43]];p.backArm=[[42,46],[33,59],[45,62]];p.frontLeg=[[54,76],[64,94],[72,111]];}
 const move=(point,x,y)=>[point[0]+x,point[1]+y];
 const shift=(x,y,legs=true)=>{p.head=move(p.head,x,y);p.neck=move(p.neck,x,y);p.hip=move(p.hip,x,y);p.shoulder=move(p.shoulder,x,y);p.backArm=p.backArm.map(a=>move(a,x,y));p.frontArm=p.frontArm.map(a=>move(a,x,y));if(legs){p.backLeg=p.backLeg.map(a=>move(a,x,y));p.frontLeg=p.frontLeg.map(a=>move(a,x,y));}};
 if(state==='idle'||state==='win'){let bob=[0,1,0,-1][frame%4];shift(0,bob,false);p.backLeg[0]=move(p.backLeg[0],0,bob);p.frontLeg[0]=move(p.frontLeg[0],0,bob);if(state==='win'){p.frontArm=[[55,47],[64,31],[62,14]];p.head=[51,27];}}
 if(state==='walk'){
   const n=frame%6;shift([0,0,1,1,0,0][n],[-1,0,1,0,-1,0][n],false);
   const back=[[35,111],[43,111],[57,109],[68,111],[57,111],[43,109]][n];
   const front=[[66,111],[58,111],[43,109],[32,111],[42,111],[56,108]][n];
   p.backLeg=[[44,76],[(44+back[0])/2,94],back];p.frontLeg=[[53,77],[(53+front[0])/2,94],front];
 }
 if(state==='crouch'){
   shift(3,37,false);p.hip=[48,97];p.backLeg=[[44,95],[31,105],[29,111]];p.frontLeg=[[53,95],[69,95],[72,111]];p.backArm=[[45,83],[35,91],[47,89]];p.frontArm=[[57,83],[69,87],[68,73]];
 }
 if(state==='jump'){
   shift(0,3,false);p.backLeg=[[44,79],[35,95],[49,98]];p.frontLeg=[[54,80],[68,90],[67,104]];p.frontArm=[[56,50],[64,45],[65,31]];p.backArm=[[44,50],[33,58],[30,46]];
 }
 if(state==='block'){
   shift(-2,3,false);p.head=[46,32];p.frontArm=[[53,49],[64,49],[60,32]];p.backArm=[[41,49],[52,51],[57,37]];p.frontLeg=[[51,79],[64,95],[72,111]];
 }
 if(state==='hit'){
   shift(-8,-1,false);p.head=[40,25];p.backArm=[[35,46],[25,41],[21,27]];p.frontArm=[[48,48],[61,50],[68,43]];p.backLeg=[[36,76],[28,94],[29,111]];p.frontLeg=[[45,77],[60,94],[68,111]];
 }
 if(state==='roll'){
   shift(5,40,false);p.head=[61,69];p.hip=[43,96];p.backLeg=[[41,94],[30,103],[39,113]];p.frontLeg=[[49,94],[62,102],[52,113]];p.frontArm=[[62,83],[70,94],[65,102]];p.backArm=[[49,84],[40,93],[47,105]];
 }
 if(state==='attack'){
  const active=frame===1||frame===2;
  if(attack==='throw'){
    if(frame===1){p.head=[55,32];p.hip=[53,79];p.frontArm=[[60,48],[78,54],[89,59]];p.backArm=[[46,49],[63,61],[84,65]];p.frontLeg=[[58,80],[70,95],[77,111]];p.backLeg=[[47,79],[35,96],[28,111]];}
    else if(frame===2){p.head=[59,43];p.hip=[49,83];p.frontArm=[[63,58],[77,77],[86,91]];p.backArm=[[48,57],[60,76],[80,95]];p.frontLeg=[[55,84],[71,96],[79,111]];p.backLeg=[[44,82],[34,97],[29,111]];}
    else {p.head=[49,32];p.frontArm=[[55,49],[65,57],[65,48]];p.backArm=[[43,48],[37,59],[49,58]];}
  }else if(attack==='blowback'){
    if(active){p.head=[59,31];p.hip=[54,80];p.frontArm=[[64,49],[85,48],[81,61]];p.backArm=[[50,49],[41,64],[56,69]];p.frontLeg=[[59,80],[73,95],[82,111]];p.backLeg=[[48,79],[34,97],[25,111]];}
    else {p.head=[47,34];p.hip=[45,80];p.frontArm=[[53,51],[60,63],[49,59]];p.backArm=[[41,50],[32,62],[43,67]];p.frontLeg=[[51,80],[62,96],[70,111]];}
  }else if(attack==='lp'||attack==='hp'){
    if(active){shift(attack==='hp'?8:4,-1,false);p.frontArm=[[60,46],[79,43],[100,43]];p.backArm=[[48,46],[40,58],[51,57]];p.head=[55,28];p.frontLeg=[[57,77],[70,93],[79,111]];p.backLeg=[[47,76],[35,95],[28,111]];}
    else {p.frontArm=[[55,47],[61,56],[55,48]];p.head=[48,29];}
  } else if(attack==='lk'||attack==='hk'){
    if(active){shift(-4,-2,false);p.head=[45,28];p.hip=[48,75];p.frontLeg=[[51,75],[73,attack==='hk'?59:82],[102,attack==='hk'?55:83]];p.backLeg=[[43,75],[35,94],[36,111]];p.frontArm=[[52,46],[64,52],[66,40]];p.backArm=[[39,46],[28,62],[25,70]];}
    else{p.frontLeg=[[53,77],[66,81],[61,98]];p.backLeg=[[44,76],[37,94],[37,111]];}
  } else if(attack==='upper'){
    if(active){shift(1,-4,false);p.head=[51,24];p.frontArm=[[56,43],[66,27],[66,8]];p.backArm=[[43,43],[34,56],[46,61]];p.frontLeg=[[54,73],[66,79],[63,96]];p.backLeg=[[44,72],[37,91],[34,107]];}
    else{shift(-1,13,false);p.frontArm=[[54,60],[58,70],[52,68]];p.hip=[47,87];p.backLeg=[[43,87],[30,98],[30,111]];p.frontLeg=[[52,87],[67,92],[72,111]];}
  } else if(attack==='special'||attack==='super'){
    if(active){shift(6,1,false);p.head=[54,29];p.frontArm=[[60,48],[77,49],[91,47]];p.backArm=[[49,47],[66,59],[86,53]];p.frontLeg=[[58,78],[73,96],[79,111]];p.backLeg=[[48,77],[34,96],[27,111]];if(id==='iori'){p.frontArm=[[60,50],[74,68],[91,87]];p.backArm=[[48,49],[39,61],[46,73]];}}
    else{p.frontArm=[[55,47],[66,60],[53,62]];p.backArm=[[43,47],[35,62],[48,65]];p.head=[48,31];}
  }
 }
 if(state==='attack'&&stance==='crouch'){
   shift(0,36,false);p.hip=[49,98];p.backLeg=[[44,97],[31,105],[29,111]];p.frontLeg=[[54,97],[69,98],[72,111]];
   if((attack==='lk'||attack==='hk')&&(frame===1||frame===2)){p.frontLeg=[[54,98],[78,105],[105,110]];p.frontArm=[[54,83],[66,89],[65,76]];}
 }
 if(state==='attack'&&stance==='air'){
   p.head=[52,32];p.backLeg=[[44,78],[34,91],[46,97]];p.frontLeg=[[54,78],[68,85],[67,100]];
   if(frame===1||frame===2){
     if(attack==='lp'||attack==='hp'){p.frontArm=[[56,49],[75,61],[95,79]];p.backArm=[[43,48],[35,61],[47,64]];}
     else if(attack==='lk'||attack==='hk'){p.frontLeg=[[53,78],[74,90],[96,106]];p.frontArm=[[55,48],[64,53],[63,41]];}
   }
 }
 return p;
}

function drawHead(c,p,a,id){
 const [x,y]=p.head;
 if(id==='mai'){poly(c,[[x-7,y-5],[x-13,y-1],[x-17,y+17],[x-11,y+29],[x-15,y+40],[x-5,y+28],[x-8,y+11],[x-3,y+2]],a.hair[1],'#151727');line(c,[[x-10,y+1],[x-13,y+17],[x-8,y+27]],a.hair[0],3);rect(c,x-10,y,6,4,'#f5d9c3');}
 if(id==='leona'){poly(c,[[x-7,y-4],[x-14,y-1],[x-17,y+13],[x-13,y+27],[x-18,y+36],[x-7,y+26],[x-10,y+14],[x-5,y+2]],a.hair[1],'#12162a');line(c,[[x-12,y+2],[x-14,y+12],[x-10,y+24]],a.hair[0],2);}
 if(id==='terry'){poly(c,[[x-6,y-1],[x-10,y+9],[x-14,y+18],[x-7,y+14],[x-4,y+5]],a.hair[0],'#342635');}
 poly(c,[[x-3,y+6],[x+3,y+6],[x+4,y+15],[x-4,y+15]],a.skin[1],'#222032');
 poly(c,[[x-6,y-7],[x+3,y-8],[x+7,y-3],[x+7,y+2],[x+9,y+5],[x+6,y+7],[x+5,y+11],[x-1,y+12],[x-6,y+7],[x-7,y]],a.skin[1],'#161725');
 poly(c,[[x-2,y-5],[x+4,y-4],[x+5,y+1],[x+7,y+5],[x+4,y+6],[x+3,y+9],[x-1,y+8],[x-4,y+4]],a.skin[0]);
 rect(c,x+2,y+1,4,1,'#292238');rect(c,x+4,y+2,1,2,'#182135');rect(c,x+4,y+7,3,1,a.skin[2]);rect(c,x-5,y+2,2,4,a.skin[0]);
 if(id==='terry'){
   poly(c,[[x-8,y-5],[x-6,y-10],[x+2,y-11],[x+7,y-7],[x+7,y-3],[x+13,y-2],[x+13,y],[x-8,y-1]],'#d93a44','#1b1a2a');rect(c,x-3,y-8,6,5,'#fff1dc');rect(c,x-1,y-7,3,3,'#ce4c47');line(c,[[x-7,y-1],[x+7,y-2],[x+12,y-1]],'#ff6a55');rect(c,x-7,y,2,6,a.hair[0]);
 } else if(id==='iori'){
   poly(c,[[x-8,y+4],[x-10,y-6],[x-5,y-12],[x+2,y-12],[x+9,y-7],[x+9,y+1],[x+5,y+7],[x+3,y],[x-1,y+5],[x-2,y-2],[x-5,y+2]],a.hair[1],'#1c172d');poly(c,[[x-7,y-7],[x-3,y-11],[x+2,y-10],[x+6,y-6],[x+7,y],[x+3,y-4],[x+1,y+1],[x-1,y-6],[x-4,y-2]],a.hair[0]);
 } else {
   poly(c,[[x-8,y+2],[x-9,y-6],[x-6,y-8],[x-7,y-11],[x-2,y-9],[x+1,y-12],[x+3,y-9],[x+6,y-10],[x+8,y-5],[x+6,y-1],[x+3,y-3],[x+1,y+1],[x-2,y-3],[x-5,y+2],[x-5,y+7]],a.hair[1],'#151726');
   poly(c,[[x-7,y-6],[x-3,y-8],[x,y-8],[x+5,y-6],[x+1,y-5],[x-2,y-2],[x-4,y-5]],a.hair[0]);
   if(id==='kyo'){poly(c,[[x-8,y-2],[x-4,y-3],[x+6,y-2],[x+6,y],[x-6,y+1]],'#f4e8df');rect(c,x-9,y,3,7,'#bbd0d9');}
 }
}
function drawSprite(id,state,frame,attack,stance=''){
 const a=CHAR[id]||CHAR.kyo,cvs=canvas(128,128),c=cvs.getContext('2d');c.imageSmoothingEnabled=false;
 let p=poseFor(id,state,frame,attack,stance); const [hx,hy]=p.hip;
 if(state==='ko'){c.translate(108,111);c.rotate(-Math.PI/2);c.translate(-50,-111);p=poseFor(id,'hit',0,null);}
 // Trailing cloth and silhouette remain part of each discrete raster pose.
 if(id==='iori'){poly(c,[[hx-11,hy-6],[hx+8,hy-4],[hx+7,hy+15],[hx-5,hy+12],[hx-14,hy+3]],'#eee1d5','#15182b');poly(c,[[hx-10,hy-2],[hx-8,hy+10],[hx+5,hy+13],[hx+3,hy]],'#b3b2c1');}
 if(id==='mai'){
  poly(c,[[hx-4,hy-2],[hx-8,hy+1],[hx-17,hy+19],[hx-31,hy+31],[hx-24,hy+34],[hx-5,hy+22],[hx+5,hy+7]],a.cloth[1],'#24192d');line(c,[[hx-5,hy+2],[hx-12,hy+21],[hx-26,hy+31]],'#fc7180',2);
  poly(c,[[hx+5,hy-2],[hx+12,hy+1],[hx+17,hy+16],[hx+30,hy+27],[hx+23,hy+29],[hx+10,hy+18]],a.cloth[0],'#24192d');
 }
 const legWidth=id==='mai'?4.3:id==='ryo'?7.5:6.3;
 limb(c,...p.backLeg,legWidth,legWidth-1,[a.pants[1],a.pants[2],a.pants[2]]);
 boot(c,p.backLeg[2],1,id==='mai'?'#f2dacf':id==='terry'?'#c64745':'#1b2235',id==='terry'?'#fae6d0':id==='ryo'?'#cd8b59':'#5d6881');
 // Back arm.
 const sleeveless=['terry','mai','leona','ryo'].includes(id);
 limb(c,...p.backArm,sleeveless?4.2:5,3.6,sleeveless?[a.skin[1],a.skin[2],a.skin[2]]:[a.cloth[1],a.cloth[2],a.cloth[2]]);
 fist(c,p.backArm[2],a.skin,a.glove,id==='iori'||id==='ryo');
 limb(c,...p.frontLeg,legWidth,legWidth-1,a.pants);
 const k=p.frontLeg[1];line(c,[[k[0]-3,k[1]-3],[k[0]+3,k[1]],[k[0]-1,k[1]+3]],a.pants[2]);
 if(id==='leona'){rect(c,k[0]-3,k[1]-7,6,6,'#4b6254');rect(c,k[0]-2,k[1]-6,4,1,'#aeb591');rect(c,p.backLeg[1][0]-4,p.backLeg[1][1]-5,5,5,'#405a4d');}
 boot(c,p.frontLeg[2],1,id==='mai'?'#f8e5d1':id==='terry'?'#e6544f':id==='ryo'?'#bd7d4f':'#20283d',id==='terry'?'#fff2df':id==='ryo'?'#f3c28a':'#64718a');
 const shoulderX=(p.backArm[0][0]+p.frontArm[0][0])/2,sy=(p.backArm[0][1]+p.frontArm[0][1])/2;
 const torso=[[shoulderX-8,sy-4],[shoulderX+6,sy-4],[shoulderX+11,sy+6],[hx+8,hy-6],[hx+7,hy+2],[hx-9,hy+2],[hx-12,hy-8],[shoulderX-11,sy+6]];
 poly(c,torso,a.cloth[1],'#11192b',2);
 poly(c,[[shoulderX-6,sy-3],[shoulderX+4,sy-3],[shoulderX+7,sy+7],[hx+3,hy-4],[hx-6,hy-1],[hx-8,hy-12]],a.cloth[0]);
 poly(c,[[shoulderX+7,sy+7],[hx+8,hy-5],[hx+7,hy],[hx+2,hy-3]],a.cloth[2]);
 if(id==='kyo'){
  poly(c,[[shoulderX-4,sy-4],[shoulderX+2,sy-2],[shoulderX+5,sy+12],[hx+3,hy-7],[hx-4,hy-7],[shoulderX-5,sy+8]],'#202c42');
  poly(c,[[shoulderX-8,sy-3],[shoulderX-4,sy-4],[shoulderX-1,sy+5],[shoulderX-3,sy+11]],'#fff7ed');poly(c,[[shoulderX+2,sy-3],[shoulderX+6,sy-1],[shoulderX+6,sy+11],[shoulderX+2,sy+5]],'#e7eaf0');
  rect(c,hx-9,hy-2,16,3,'#432f2b');rect(c,hx-1,hy-2,4,3,'#e8c36d');line(c,[[hx-7,hy-7],[hx-2,hy-10]],'#faf5e9');
 } else if(id==='iori'){
   poly(c,[[shoulderX-4,sy-4],[shoulderX+2,sy-4],[shoulderX+6,sy+6],[shoulderX,sy+12]],'#eee5de');poly(c,[[shoulderX-7,sy-3],[shoulderX-1,sy+9],[hx-5,hy-1],[hx-11,hy-5]],'#353a54');
   rect(c,hx-10,hy,18,3,'#f0e7df');line(c,[[p.backLeg[1][0],p.backLeg[1][1]+1],[p.frontLeg[1][0],p.frontLeg[1][1]+3]],'#ab536a',2);
 } else if(id==='terry'){
   poly(c,[[shoulderX-3,sy-3],[shoulderX+4,sy-3],[shoulderX+6,sy+8],[hx+5,hy-1],[hx-4,hy-1],[shoulderX-4,sy+8]],'#f0ece1');poly(c,[[shoulderX-4,sy+11],[hx-4,hy-1],[hx+5,hy-1],[hx+4,hy-7]],'#aaaebe');line(c,[[shoulderX-6,sy],[hx-7,hy-2]],'#ff7863',2);rect(c,hx-9,hy+1,18,3,'#604c3e');rect(c,hx-1,hy+1,4,3,'#dccdb1');
 } else if(id==='mai'){
   poly(c,[[shoulderX-5,sy-4],[shoulderX+4,sy-4],[shoulderX+6,sy+1],[shoulderX,sy+13]],a.skin[0]);
   line(c,[[shoulderX-6,sy-3],[shoulderX,sy+14],[hx-4,hy-2]],'#fff0df',3);line(c,[[shoulderX+5,sy-2],[shoulderX,sy+14],[hx+5,hy-2]],'#fff0df',3);
   rect(c,hx-10,hy-2,19,4,'#f3e3cf');rect(c,hx-2,hy-2,5,6,'#ffffff');
 } else if(id==='leona'){
   poly(c,[[shoulderX-5,sy-4],[shoulderX+3,sy-4],[shoulderX+4,sy+2],[shoulderX-1,sy+6]],a.skin[0]);
   poly(c,[[hx-8,hy-10],[hx+7,hy-10],[hx+6,hy-1],[hx-8,hy-1]],a.skin[1]);rect(c,hx-6,hy-9,10,5,a.skin[0]);rect(c,hx-10,hy,19,4,'#293e42');rect(c,hx-1,hy,4,4,'#d1d2b0');rect(c,shoulderX+2,sy+10,4,2,'#dfd9b8');
 } else if(id==='ryo'){
   poly(c,[[shoulderX-5,sy-4],[shoulderX+4,sy-4],[shoulderX+5,sy+4],[shoulderX-1,sy+17]],a.skin[1]);poly(c,[[shoulderX-3,sy-3],[shoulderX+3,sy-3],[shoulderX+2,sy+7],[shoulderX-1,sy+12]],a.skin[0]);
   line(c,[[shoulderX-6,sy-3],[shoulderX-1,sy+17],[hx+5,hy-4]],'#ffcc59',3);line(c,[[shoulderX+5,sy-3],[shoulderX-1,sy+17],[hx-6,hy-3]],'#f9c24d',3);
   rect(c,hx-10,hy-1,19,4,'#252238');poly(c,[[hx-1,hy+1],[hx+3,hy+1],[hx+7,hy+18],[hx+3,hy+18]],'#292638');
 }
 const armCols=sleeveless?a.skin:a.cloth;
 limb(c,...p.frontArm,sleeveless?4.8:5,4,armCols);
 if(id==='kyo'){const el=p.frontArm[1];line(c,[[el[0]-2,el[1]-3],[el[0]+2,el[1]-1]],'#f9f7e9',2);}
 if(id==='leona'){const sh=p.frontArm[0];rect(c,sh[0]+1,sh[1]+1,4,4,'#28545a');}
 fist(c,p.frontArm[2],a.skin,a.glove,id==='iori'||id==='ryo');
 if(id==='mai'){
   const [fx,fy]=p.frontArm[2];poly(c,[[fx,fy+1],[fx+3,fy-14],[fx+10,fy-14],[fx+16,fy-8],[fx+17,fy-1]],'#fff0dc','#54273b');poly(c,[[fx+3,fy-14],[fx+10,fy-14],[fx+16,fy-8],[fx+14,fy-6],[fx+8,fy-10],[fx+3,fy-10]],'#e94e69');line(c,[[fx,fy+1],[fx+7,fy-12]],'#cbaa9c');line(c,[[fx,fy+1],[fx+13,fy-7]],'#cbaa9c');
 }
 drawHead(c,p,a,id);
 // Small hand-authored fabric creases distinguish broad shapes from flat polygons.
 if(id!=='mai'){line(c,[[p.backLeg[1][0]-3,p.backLeg[1][1]-5],[p.backLeg[1][0]+1,p.backLeg[1][1]-2]],a.pants[0]);line(c,[[hx+1,hy+7],[hx+5,hy+12]],a.pants[2]);}
 if(state==='attack'&&(attack==='special'||attack==='super'||attack==='upper')&&(frame===1||frame===2)){
   const f=p.frontArm[2],col=id==='iori'?'#c58aff':id==='leona'?'#93ecf5':'#ffc360';
   poly(c,[[f[0]-5,f[1]+5],[f[0]-9,f[1]-1],[f[0]-6,f[1]-13],[f[0]-2,f[1]-7],[f[0]+3,f[1]-19],[f[0]+6,f[1]-7],[f[0]+11,f[1]-11],[f[0]+9,f[1]+3],[f[0]+4,f[1]+7]],col);poly(c,[[f[0]-3,f[1]+3],[f[0]-2,f[1]-8],[f[0]+2,f[1]-3],[f[0]+5,f[1]-10],[f[0]+5,f[1]+3]],'#fff7d9');
 }
 return cvs;
}

function drawCity(c,stage){
 const r=seeded(stage==='harbor'?78:stage==='temple'?23:98);
 const palettes={osaka:['#2a2648','#735271','#c18289','#deaba1'],harbor:['#101d3b','#264766','#46718a','#7d9eaa'],temple:['#251b42','#654a6a','#b9757d','#dfa18d']};
 const p=palettes[stage]||palettes.osaka;
 const g=c.createLinearGradient(0,0,0,155);p.forEach((co,i)=>g.addColorStop(i/3,co));c.fillStyle=g;c.fillRect(0,0,W,H);
 c.fillStyle=stage==='harbor'?'#bfc8b5':'#e7aa95';c.beginPath();c.arc(235,67,24,0,TAU);c.fill();
 rect(c,210,65,52,2,p[2]);rect(c,210,73,52,3,p[2]);rect(c,210,81,52,4,p[2]);
 // Distant skyline with roof equipment and uneven lit windows.
 for(let i=0;i<31;i++){
  const x=i*12-8,h=14+Math.floor(r()*55),y=126-h,w=8+Math.floor(r()*13);
  rect(c,x,y,w,h,'#51415d');rect(c,x+1,y+1,Math.max(1,w-3),h,'#614e6a');
  if(r()>.45){rect(c,x+3,y-4,4,4,'#51415d');rect(c,x+5,y-13,1,13,'#57465f');}
  for(let yy=y+6;yy<125;yy+=6)for(let xx=x+3;xx<x+w-2;xx+=5)if(r()>.45)rect(c,xx,yy,2,2,r()>.5?'#c4978c':'#9b8797');
 }
 for(let i=0;i<12;i++){
  const x=i*29-11,w=19+Math.floor(r()*17),h=24+Math.floor(r()*40),y=143-h;
  rect(c,x,y,w,h,'#2f3049');rect(c,x+2,y+3,w-5,h-3,'#3a3c53');rect(c,x-1,y,w+2,2,'#51475e');
  for(let yy=y+7;yy<141;yy+=7)for(let xx=x+4;xx<x+w-3;xx+=6)if(r()>.35)rect(c,xx,yy,3,3,r()>.45?'#d5a67b':'#648696');
 }
 // River, waterfront, and rippling reflected city light.
 rect(c,0,139,320,28,'#394858');
 for(let i=0;i<180;i++){let x=Math.floor(r()*320),y=141+Math.floor(r()*26);rect(c,x,y,2+r()*14,1,['#5e6371','#8a7380','#b58b80','#506373'][i%4]);}
 // An arched bridge establishes distance.
 line(c,[[52,146],[78,132],[110,125],[139,132],[162,145]],'#292f46',3);line(c,[[54,146],[78,135],[110,128],[137,135],[160,146]],'#ac8583');
 for(let x=66;x<158;x+=14)line(c,[[x,138-Math.sin((x-52)/110*Math.PI)*10],[x,149]],'#272f45',2);
 rect(c,45,146,126,3,'#282c42');rect(c,45,145,126,1,'#b08b86');
 // Foreground left arcade facade.
 rect(c,0,56,48,111,'#282b43');poly(c,[[0,54],[44,54],[53,63],[0,63]],'#51445c');rect(c,0,64,44,2,'#a2747f');
 rect(c,3,70,35,35,'#202d42');rect(c,5,72,30,29,'#596a74');rect(c,7,74,26,25,'#182d43');
 for(let yy=75;yy<98;yy+=6){rect(c,8,yy,24,1,'#708a8d');}rect(c,18,72,2,29,'#a2a194');
 rect(c,0,111,48,43,'#353247');rect(c,4,115,17,35,'#212b3b');rect(c,25,114,17,32,'#715757');rect(c,28,119,11,23,'#192d40');
 rect(c,0,106,50,8,'#bd4b5a');rect(c,2,107,45,2,'#e48378');for(let x=0;x<50;x+=9)rect(c,x,110,4,6,'#662e49');
 rect(c,5,121,12,18,'#688379');text(c,'OPEN',5,134,5,'#efc888');
 // Vertical lit sign.
 rect(c,42,69,13,57,'#131f36');rect(c,43,70,11,54,'#d57e63');rect(c,45,72,7,49,'#e9b680');
 text(c,'N',48,81,7,'#a13e4b','center',false);text(c,'E',48,92,7,'#a13e4b','center',false);text(c,'O',48,103,7,'#a13e4b','center',false);text(c,'G',48,114,7,'#a13e4b','center',false);
 // Warm hanging lanterns and cables.
 line(c,[[0,73],[65,98],[103,94]],'#333047');
 for(const [x,y] of [[12,83],[31,91],[66,96]]){rect(c,x-3,y-1,7,10,'#ec9a6e');rect(c,x-2,y,5,8,'#f7bf86');rect(c,x-2,y-2,5,1,'#734454');rect(c,x,y+2,1,4,'#bf565a');}
 // Right-side warehouse and luminous billboard.
 poly(c,[[272,74],[320,63],[320,166],[272,166]],'#242b42');rect(c,276,76,44,5,'#51556b');
 rect(c,281,88,39,52,'#26374d');for(let yy=92;yy<138;yy+=5)rect(c,283,yy,37,1,'#47566a');rect(c,307,91,2,46,'#64727c');
 rect(c,262,98,58,23,'#141f36');rect(c,264,100,55,19,'#c88d7a');rect(c,266,102,51,15,'#242b43');text(c,'NEO GEO',291,112,8,'#f4c48f','center');
 rect(c,271,123,42,22,'#35374c');rect(c,273,125,38,18,'#557470');text(c,'ARCADE',292,137,7,'#d6c9a2','center');
 // Central event banner; kept below fighting HUD.
 rect(c,127,95,65,27,'#1d2941');rect(c,129,97,61,22,'#643850');rect(c,130,98,59,2,'#d77373');text(c,'THE KING OF',159,107,5,'#eadcc3','center');text(c,'FIGHTERS',159,116,9,'#f1c07f','center');
 line(c,[[133,122],[133,156]],'#33344b',2);line(c,[[186,122],[186,156]],'#33344b',2);
 // Railing and near-stage sidewalk.
 rect(c,0,161,320,3,'#1c2c40');rect(c,0,160,320,1,'#8b8a91');rect(c,0,172,320,2,'#243244');
 for(let x=6;x<320;x+=23){rect(c,x,162,3,12,'#243246');rect(c,x,162,1,12,'#6c7581');}
 for(let i=0;i<12;i++){const x=73+i*15,y=155+(i%3);rect(c,x-2,y-8,5,7,['#b99e8a','#bd9b88','#a59489'][i%3]);rect(c,x-4,y-1,8,13,['#596877','#8e656c','#737b78','#b9957b'][i%4]);rect(c,x-4,y-10,5,3,'#29344a');rect(c,x-4,y+11,3,7,'#2c3b4b');rect(c,x+1,y+11,3,7,'#2c3b4b');}
 // Layered wet stone floor.
 rect(c,0,175,320,49,'#626276');rect(c,0,175,320,2,'#a69a9b');rect(c,0,177,320,5,'#4a4d65');rect(c,0,182,320,1,'#858190');
 for(let yy=187;yy<224;yy+=11){rect(c,0,yy,320,1,'#41485f');rect(c,0,yy+1,320,1,'#7e7b8b');const row=(yy-187)/11;for(let xx=-30+(row%2)*24;xx<320;xx+=49){line(c,[[xx,yy],[xx-4,yy+11]],'#41485e');}}
 for(let i=0;i<160;i++){const x=r()*320,y=184+r()*40;rect(c,x,y,2+r()*6,1,['#787486','#51586c','#91909a','#5c687b'][i%4]);}
 for(let i=0;i<30;i++){const x=5+r()*46,y=185+r()*37;rect(c,x,y,2+r()*9,1,'#b67e7b');const xr=270+r()*45;rect(c,xr,y,2+r()*8,1,'#b7a187');}
 rect(c,0,219,320,5,'#172739');rect(c,0,219,320,1,'#8d8790');
 if(stage==='harbor'){
  // Crane and cargo silhouette.
  line(c,[[216,143],[216,73],[183,89],[255,89]],'#2e3d52',3);line(c,[[194,89],[216,74],[241,89]],'#829195');line(c,[[246,89],[246,124]],'#34495d');line(c,[[241,124],[246,128],[250,124]],'#273d53',2);
  rect(c,70,133,38,25,'#586f7b');rect(c,72,135,34,2,'#92a3a0');for(let x=75;x<106;x+=6)rect(c,x,138,2,17,'#354e64');text(c,'N.G. 98',88,149,6,'#e9c498','center');
 }
 if(stage==='temple'){
  // A large torii and roof, integrated as the foreground location.
  rect(c,67,99,6,67,'#7a3e4d');rect(c,246,99,6,67,'#7a3e4d');rect(c,68,99,2,64,'#c66d63');rect(c,247,99,2,64,'#c66d63');
  poly(c,[[57,91],[159,98],[261,91],[258,99],[159,105],[60,99]],'#372a43','#b07c76');rect(c,64,109,191,5,'#9b5259');rect(c,64,109,191,1,'#d48b77');
  poly(c,[[20,71],[27,56],[49,48],[72,56],[79,71],[72,68],[27,68]],'#373248','#9a6a73');rect(c,27,70,45,32,'#654052');
 }
 return c.canvas;
}

export class Renderer {
 constructor(target){this.spriteBank=new SpriteBank();this.ready=this.spriteBank.ready;this.healthTrail=[1000,1000];this.canvas=target;this.ctx=target.getContext('2d');this.native=canvas(W,H);this.c=this.native.getContext('2d');this.c.imageSmoothingEnabled=false;this.ctx.imageSmoothingEnabled=false;this.stages={};this.sprites=new Map();this.portraits=new Map();this.tick=0;}
 sprite(f){
  let state=f.state||'idle',frame=0,attack=typeof f.attack==='string'?f.attack:f.attack?.id||f.attack?.name||'lp';
  if(state==='backstep')state='jump';else if(state==='down')state='ko';else if(state==='max')state='win';
  if(attack==='specialBack')attack='special';else if(attack==='superAlt')attack='super';
  if(state==='attack'){const t=f.stateFrame||0,m=f.move||{startup:5,active:8,recovery:12};frame=t<m.startup?0:t<m.startup+m.active?(t-m.startup<m.active/2?1:2):3;}
  else if(state==='walk')frame=Math.floor((f.animTick??f.stateFrame??this.tick)/5)%6;
  else frame=Math.floor((f.animTick??this.tick)/9)%4;
  const stance=state==='attack'?(f.airAttack||f.y>0?'air':f.crouching?'crouch':''):'';
  const key=`${f.id}:${state}:${frame}:${state==='attack'?attack:''}:${stance}`;
  if(!this.sprites.has(key))this.sprites.set(key,drawSprite(f.id,state,frame,attack,stance));return this.sprites.get(key);
 }
 drawFighter(f,c=this.c){
  const x=Math.round(f.x/2),y=FLOOR-Math.round((f.y||0)/2);
  if(this.spriteBank.drawFighter(c,f,x,y))return;
  c.save();c.translate(x,y);c.scale(f.facing===-1?-1:1,1);c.drawImage(this.sprite(f),-50,-116);c.restore();
 }
 portrait(id,target){
  if(this.spriteBank.portrait(id,target))return;
  const c=target.getContext('2d'),a=CHAR[id]||CHAR.kyo,w=target.width,h=target.height;c.imageSmoothingEnabled=false;
  if(!this.portraits.has(id)){
   const pic=canvas(90,125),p=pic.getContext('2d');p.imageSmoothingEnabled=false;
   const g=p.createLinearGradient(0,0,90,125);g.addColorStop(0,'#29374c');g.addColorStop(.6,a.color+'88');g.addColorStop(1,'#152033');p.fillStyle=g;p.fillRect(0,0,90,125);
   for(let i=-125;i<130;i+=13)poly(p,[[i,0],[i+4,0],[i+129,125],[i+125,125]],'#ffffff0d');
   const s=drawSprite(id,'idle',0);p.drawImage(s,24,12,54,75,0,0,90,125);
   rect(p,0,122,90,3,a.color);this.portraits.set(id,pic);
  }
  c.clearRect(0,0,w,h);c.drawImage(this.portraits.get(id),0,0,w,h);
 }
 hud(g){
  const c=this.c,fs=g.fighters||[],indices=g.teamIndex||[0,0];
  const teams=g.teams||[['kyo','terry','mai'],['iori','leona','ryo']];
  // Measured against SNK's original KOF '98 screenshots, not the UM overlay.
  for(let side=0;side<2;side++){
   const f=fs[side]||{id:side?'iori':'kyo',hp:1000,maxHp:1000,power:0},right=side===1;
   const portraitX=right?288:0,edge=right?'#ed3425':'#102ce9';
   poly(c,right?[[288,2],[317,2],[319,5],[319,33],[272,33],[267,27],[288,27]]:[[2,2],[30,2],[32,5],[32,27],[53,27],[48,33],[0,33],[0,5]],edge,'#ffffff',1);
   if(!this.spriteBank.drawHudPortrait(c,f.id,portraitX,3,right)){
    c.save();c.beginPath();c.rect(portraitX+1,3,30,28);c.clip();
    const sprite=this.sprite({...f,state:'idle',animTick:0});
    if(right){c.translate(portraitX+32,3);c.scale(-1,1);c.drawImage(sprite,38,13,28,28,0,0,32,28);}
    else c.drawImage(sprite,38,13,28,28,portraitX,3,32,28);c.restore();
   }
   const bx=right?175:32,by=12,bw=113,hp=Math.max(0,Math.min(1,(f.hp||0)/(f.maxHp||1000)));
   if(this.healthTrail[side]<f.hp||g.phase==='intro')this.healthTrail[side]=f.hp;
   else this.healthTrail[side]=Math.max(f.hp,this.healthTrail[side]-6);
   rect(c,bx-1,by-1,bw+2,13,'#101014');rect(c,bx,by,bw,11,'#f4f6ee');rect(c,bx+1,by+1,bw-2,9,'#29424b');
   for(let yy=by+1;yy<by+10;yy++)for(let xx=bx+1;xx<bx+bw-1;xx++)if((xx+yy)%2===0)rect(c,xx,yy,1,1,'#91a9a8');
   const lifeW=Math.round((bw-2)*hp),trailW=Math.round((bw-2)*this.healthTrail[side]/(f.maxHp||1000)),lifeX=bx+1+(right?bw-2-lifeW:0),trailX=bx+1+(right?bw-2-trailW:0);
   rect(c,trailX,by+1,trailW,9,'#dd2918');rect(c,lifeX,by+1,lifeW,9,hp<.2?'#e64816':'#63dc00');rect(c,lifeX,by+1,lifeW,1,hp<.2?'#ffc53c':'#a9ff59');rect(c,lifeX,by+9,lifeW,1,hp<.2?'#9c2200':'#2c9300');
   const short=CHAR[f.id]?.short||f.id;
   pixelText(c,short,right?270:50,27,{align:right?'right':'left',color:right?'#ffc0a0':'#bdd9ff',outline:'#111723',slant:.2});
   const reserve=teams[side].filter((_,n)=>n>indices[side]);
   reserve.forEach((id,n)=>pixelText(c,CHAR[id]?.short||id,right?304:17,38+n*8,{align:right?'right':'left',color:'#b3c2d6',outline:'#182431'}));
  }
  pixelText(c,'1P',34,1,{color:'#9ed7ff',outline:'#1a244d'});
  pixelText(c,String((g.stats?.damage||0)*10).padStart(6,'0'),135,1,{align:'right',color:'#bce3ff',outline:'#132a45'});
  pixelText(c,g.mode==='versus'?'2P':g.mode==='training'?'PRACTICE':'PRESS START',279,1,{align:'right',gradient:['#ff8c00','#ffd42c','#ffffae'],outline:'#402200'});
  // Large orange timer with black outline is the native 1998 composition.
  const timer=g.settings?.infiniteTime||g.mode==='training'?'--':String(Math.max(0,Math.ceil(g.timeLeft??60))).padStart(2,'0');
  pixelText(c,timer,160,6,{scale:3,align:'center',gradient:['#ffad13','#ffd53a','#fff6a2'],outline:'#080800'});
  for(let side=0;side<2;side++){
   const f=fs[side]||{},cap=Math.max(3,Math.min(5,Math.round((f.maxPower||300)/100))),pow=Math.max(0,Math.min(f.maxPower||300,f.power||0)),stock=Math.min(cap,Math.floor(pow/100));
   const fill=stock===cap?1:(pow%100)/100,right=side===1,x=right?194:6,stockX=right?311:9;
   pixelText(c,String(stock),stockX,185,{scale:3,align:right?'right':'left',color:'#91bcff',outline:'#ffffff'});
   const tagX=right?262:29;
   poly(c,[[tagX,190],[tagX+32,190],[tagX+30,203],[tagX-2,203]],'#080909','#ffffff');
   pixelText(c,f.maxMode>0?'MAX':'ADV',tagX+15,193,{align:'center',color:'#ff4c05',outline:'#251000',slant:.15});
   rect(c,x-1,208,119,12,'#080b09');rect(c,x,208,117,11,'#ffffff');rect(c,x+1,209,115,9,'#424847');
   const slotsW=cap*8,gaugeX=right?x+slotsW+4:x+8,gaugeW=107-slotsW;
   for(let yy=210;yy<217;yy++)for(let xx=gaugeX;xx<gaugeX+gaugeW;xx++)rect(c,xx,yy,1,1,(xx+yy)%2?'#b5ac85':'#25291b');
   const maxRatio=f.maxMode?Math.min(1,(f.maxFrames??f.maxDuration??600)/(f.maxDuration||600)):fill;
   rect(c,gaugeX,210,Math.round(gaugeW*maxRatio),7,f.maxMode>0?'#ff8c00':'#f54d07');rect(c,gaugeX,210,Math.round(gaugeW*maxRatio),1,'#ffab6c');rect(c,gaugeX,216,Math.round(gaugeW*maxRatio),1,'#ae2800');
   const slotsX=right?x+2:gaugeX+gaugeW+1;
   for(let j=0;j<cap;j++){const sx=slotsX+j*8;rect(c,sx,210,7,7,j<stock?'#42d400':'#101a14');if(j<stock){rect(c,sx+2,211,3,5,'#6bf900');rect(c,sx+1,213,5,2,'#6bf900');}}
   const ax=right?x+112:x+3;poly(c,right?[[ax+3,210],[ax,213],[ax+3,217]]:[[ax,210],[ax+3,213],[ax,217]],'#72ff00');
  }
 }

 draw(g){
  const c=this.c;this.tick=g.tick||this.tick+1;const stage=g.stage||'osaka';if(!this.stages[stage])this.stages[stage]=drawCity(canvas(W,H).getContext('2d'),stage);
  c.save();c.clearRect(0,0,W,H);const shake=g.shake||0;if(shake)c.translate(Math.round(Math.sin(this.tick*3.7)*Math.min(3,shake)),Math.round(Math.cos(this.tick*2.2)*Math.min(2,shake*.5)));
  const originalStage=this.spriteBank.drawStage(c,stage,this.tick);
  if(!originalStage)c.drawImage(this.stages[stage],0,0);
  // Only the fallback stage receives procedural atmosphere.
  for(let i=0;!originalStage&&i<7;i++){const x=(i*57+this.tick*.08)%340-10,y=70+(i*17%67);rect(c,x,y,2,1,'#eec8a44a');}
  for(let i=0;!originalStage&&i<6;i++){const x=79+i*30,y=161;rect(c,x+Math.floor(Math.sin(this.tick/18+i)*2),y-2,2,3,'#b3a194');}
  const fs=g.fighters||[];
  if(g.settings?.shadows!==false){for(const f of fs){const x=Math.round(f.x/2),y=FLOOR+1,shrink=Math.max(.4,1-(f.y||0)/320);for(let row=0;row<5;row++){const half=Math.round([12,21,25,21,12][row]*shrink);rect(c,x-half,y+row-2,half*2,1,'#00000080');}}}
  if((g.effects||[]).some(e=>e.type==='super'&&e.life>e.maxLife-16)){rect(c,0,35,320,173,Math.floor(this.tick/3)%2?'#542d7b66':'#172a6066');}
  for(const f of fs){
   if(f.state==='roll'){c.globalAlpha=.22;c.save();c.translate(-f.facing*6,0);this.drawFighter(f);c.restore();c.globalAlpha=1;}
   this.drawFighter(f);
  }
  for(const p of g.projectiles||[]){
   if(this.spriteBank.drawProjectile(c,p,this.tick))continue;
   const x=p.x/2,y=FLOOR-(p.y??p.height??40)/2,face=p.facing??p.face??(p.owner===0?1:-1),purple=p.id==='iori'||fs[p.owner]?.id==='iori',blue=fs[p.owner]?.id==='leona';const outer=purple?'#8e57d6':blue?'#5aa9df':'#ed6544',mid=purple?'#d18cf5':blue?'#9be8f2':'#ffb45c',inner='#fff2c1',size=p.super?1.6:1;
   c.save();c.translate(Math.round(x),Math.round(y));c.scale(face*size,size);const t=Math.floor(this.tick/3)%3;
   if(p.id==='mai'){
    c.rotate(Math.floor(this.tick/4)*Math.PI/4);
    poly(c,[[0,7],[-11,-2],[-7,-9],[0,-12],[8,-9],[12,-2]],'#fff1da','#8a4654');
    poly(c,[[-11,-2],[-7,-9],[0,-12],[8,-9],[12,-2],[9,-3],[6,-7],[0,-9],[-5,-6],[-8,-1]],'#ed566c');
    for(const v of [[-8,-3],[-5,-7],[0,-9],[6,-7],[9,-3]])line(c,[[0,7],v],'#c6a78e');
    rect(c,-1,4,2,5,'#edc991');
   }else if(p.id==='terry'){
    poly(c,[[-23,14],[-18,6],[-16,-8],[-10,-2],[-8,-21-t*2],[-2,-10],[5,-25],[8,-11],[13,-14],[13,-2],[19,3],[21,14]],'#d95a40');
    poly(c,[[-16,14],[-11,5],[-8,-9],[-4,-3],[1,-15],[5,-5],[10,-8],[10,4],[16,14]],'#ffb454');
    poly(c,[[-9,14],[-5,5],[-2,-5],[2,3],[5,-3],[8,9],[11,14]],'#fff2ba');
    rect(c,-27,13,8,2,'#ef9e57');rect(c,-20-t*2,7,5,2,'#ffd18a');
   }else{
    poly(c,[[-24-t*2,2],[-16,-5],[-21,-13],[-9,-10],[-7,-21],[2,-14],[9,-17],[15,-7],[20,0],[12,10],[3,15],[-5,11],[-18,14],[-12,6]],outer);
    poly(c,[[-16,2],[-10,-5],[-12,-10],[-3,-7],[1,-15],[6,-8],[12,-6],[15,0],[8,8],[1,11],[-5,6],[-12,8]],mid);poly(c,[[-7,0],[-2,-6],[4,-5],[9,0],[3,5],[-4,5]],inner);
    rect(c,-26-t*3,-3,6,2,mid);rect(c,-22-t*4,9,5,1,outer);
   }c.restore();
  }
  for(const e of g.effects||[]){
   const x=Math.round(e.x/2),y=Math.round(FLOOR-e.y/2),life=e.life??10,max=e.maxLife||20,t=1-life/max;
   if((e.type==='hit'||e.type==='block')&&this.spriteBank.drawEffect(c,e.type,e.spriteId||fs[e.owner??0]?.id||'kyo',x,y,Math.max(0,max-life),e.facing??e.face??fs[e.owner??0]?.facing??1))continue;
   if(e.type==='block'){
    c.strokeStyle='#9de9f0';c.lineWidth=2;c.beginPath();c.arc(x,y,8+t*10,-1.4,1.4);c.stroke();c.strokeStyle='#ebfbef';c.lineWidth=1;c.beginPath();c.arc(x+2,y,6+t*8,-1.1,1.1);c.stroke();
   }else{
    const col=e.color||'#ffc864',s=(e.type==='super'?24:13)*(1-t*.4);c.save();c.translate(x,y);c.globalAlpha=Math.min(1,life/5);poly(c,[[0,-s], [3,-5],[s*.8,-s*.6],[6,0],[s,4],[5,5],[1,s],[-3,5],[-s*.9,s*.6],[-6,0],[-s,-5],[-4,-5]],col);poly(c,[[0,-s*.6],[3,-3],[s*.5,1],[3,3],[0,s*.6],[-3,3],[-s*.5,-1],[-3,-3]],'#fffbea');
    for(let j=0;j<5;j++){const an=j*TAU/5+this.tick*.08;rect(c,Math.cos(an)*(8+t*28),Math.sin(an)*(8+t*22),2,2,col);}c.restore();
   }
  }
  if(g.settings?.hitboxes){
   for(const f of fs){const hurts=g.getHurtboxes?.(f)??[g.getHurtbox?.(f)],hits=g.getHitboxes?.(f)??[g.getHitbox?.(f)];for(const [boxes,col]of [[hurts,'#75edb5'],[hits,'#ff557d']])for(const box of boxes)if(box){c.strokeStyle=col;c.fillStyle=col+'15';c.lineWidth=1;const x=box.x/2,y=FLOOR-(box.y+box.h)/2;c.fillRect(x,y,box.w/2,box.h/2);c.strokeRect(Math.round(x)+.5,Math.round(y)+.5,Math.round(box.w/2),Math.round(box.h/2));}}for(const p of g.projectiles||[]){c.strokeStyle='#ffbd63';c.strokeRect((p.x-p.radius)/2,FLOOR-(p.y+p.radius)/2,p.radius,p.radius);}
  }
  for(let side=0;side<2;side++){const combo=Array.isArray(g.combo)?g.combo[side]:0;if(combo>=2){const x=side?304:15;pixelText(c,`RUSH ${combo} HITS`,x,60,{align:side?'right':'left',color:'#ffffff',outline:'#123ac0'});}}
  c.restore();this.hud(g);
  const phase=g.phase||'fight',pt=g.phaseTick||0;
  if(phase==='intro'){
   const label=g.message||((pt<65)?`ROUND ${g.round||1}`:'FIGHT!');this.banner(label,phase==='intro'&&pt>=65?'#ffd08c':'#f7e5cd',phase==='intro'&&pt>=65?25:20);
  }else if(phase==='roundEnd')this.banner(g.message||'K.O.','#ffd699',30);
  else if(phase==='matchEnd'){
   rect(c,0,77,320,67,'#10182bd9');text(c,g.message||(g.winner===0?'YOU WIN!':g.winner===-1?'DRAW GAME':'GAME OVER'),160,107,(g.message||'').length>12?19:24,g.winner===0?'#ffd18a':g.winner===-1?'#d2c9e8':'#f29a9d','center');text(c,'THE KING OF FIGHTERS',160,125,7,'#b6b8cc','center');
  }
  if(g.settings?.scanlines){c.fillStyle='#07102422';for(let y=1;y<H;y+=2)c.fillRect(0,y,W,1);}
  this.ctx.imageSmoothingEnabled=false;this.ctx.clearRect(0,0,this.canvas.width,this.canvas.height);this.ctx.drawImage(this.native,0,0,this.canvas.width,this.canvas.height);
 }
 banner(label,color,size){const c=this.c;const scale=label.length>10?2:3;pixelText(c,label,160,94,{align:'center',scale,gradient:['#ff8a00','#ffcf25','#ffffaf'],outline:'#1d0b00',slant:.3});}
}
export {CHAR};
