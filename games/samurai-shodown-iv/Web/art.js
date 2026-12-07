// Original, procedurally painted pixel sprites. All motion uses held pose frames.
export const CHARS = [
 {id:'haohmaru',name:'HAOHMARU',ko:'하오마루',color:'#efe4c3',accent:'#ce403e',tagline:'호쾌한 일격 · 균형'},
 {id:'ukyo',name:'UKYO',ko:'우쿄',color:'#569fca',accent:'#9ed8db',tagline:'섬광의 발도 · 속도'},
 {id:'nakoruru',name:'NAKORURU',ko:'나코루루',color:'#f2e2c8',accent:'#d95469',tagline:'자연의 수호자 · 기동'},
 {id:'genjuro',name:'GENJURO',ko:'겐쥬로',color:'#9e2e3e',accent:'#f18351',tagline:'붉은 검귀 · 위력'}
];
export const STAGES = [
 {id:'shrine',name:'MOONLIT SHRINE',ko:'달빛 신사'},
 {id:'castle',name:'BURNING CASTLE',ko:'불타는 성'},
 {id:'bamboo',name:'BAMBOO GROVE',ko:'대나무 숲'}
];
const W=320,H=224,FLOOR=194;
const INK='#181222';
function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));}
function poly(c,pts,color,edge=null){c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(Math.round(x),Math.round(y)):c.moveTo(Math.round(x),Math.round(y)));c.closePath();c.fillStyle=color;c.fill();if(edge){c.strokeStyle=edge;c.lineWidth=1;c.lineJoin='miter';c.stroke();}}
function line(c,a,b,color,width=1){c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(Math.round(a[0]),Math.round(a[1]));c.lineTo(Math.round(b[0]),Math.round(b[1]));c.stroke();}
function ellipse(c,x,y,rx,ry,color){c.fillStyle=color;c.beginPath();c.ellipse(Math.round(x),Math.round(y),rx,ry,0,0,Math.PI*2);c.fill();}
function rng(seed){return()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
function canvas(w,h){const a=document.createElement('canvas');a.width=w;a.height=h;return a;}
function clean(c,w,h){const im=c.getImageData(0,0,w,h);for(let i=3;i<im.data.length;i+=4)im.data[i]=im.data[i]>100?255:0;c.putImageData(im,0,0);}
function band(c,a,b,wa,wb,col,shade,edge=INK){const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l;poly(c,[[a[0]+nx*wa,a[1]+ny*wa],[b[0]+nx*wb,b[1]+ny*wb],[b[0]-nx*wb,b[1]-ny*wb],[a[0]-nx*wa,a[1]-ny*wa]],col,edge);if(shade)poly(c,[[a[0]-nx*wa,a[1]-ny*wa],[b[0]-nx*wb,b[1]-ny*wb],[b[0]-nx*wb*.45,b[1]-ny*wb*.45],[a[0]-nx*wa*.45,a[1]-ny*wa*.45]],shade);}
function tileRoof(c,x,y,w,color,shade){poly(c,[[x-6,y+7],[x+3,y+2],[x+w/2,y-7],[x+w-3,y+2],[x+w+6,y+7],[x+w,y+10],[x,y+10]],color);poly(c,[[x-6,y+7],[x+w/2,y-3],[x+w+6,y+7],[x+w,y+10],[x,y+10]],shade);for(let i=3;i<w;i+=7)line(c,[x+w/2,y-3],[x+i,y+9],color);rect(c,x-4,y+9,w+8,2,color);}
function cloud(c,x,y,width,col){poly(c,[[x,y+5],[x+width*.1,y+1],[x+width*.32,y+1],[x+width*.4,y-2],[x+width*.62,y-2],[x+width*.69,y+2],[x+width*.93,y+2],[x+width,y+6],[x+width*.78,y+7],[x+width*.75,y+10],[x+width*.2,y+10]],col);}
function lantern(c,x,y,lit='#f9c772'){line(c,[x,y-10],[x,y],'#33303b');rect(c,x-4,y,9,2,'#291c2d');rect(c,x-5,y+2,11,9,'#a74c4a');rect(c,x-3,y+2,7,9,lit);rect(c,x-4,y+11,9,2,'#352337');rect(c,x,y+13,1,4,'#b77d60');rect(c,x-2,y+3,1,7,'#fff1c2');}
function tree(c,x,y,flip=1,palette=['#3e293f','#713846','#b45661','#dc8590']){c.save();c.translate(x,y);c.scale(flip,1);poly(c,[[-9,0],[-6,-45],[-14,-72],[-11,-104],[-5,-112],[-7,-76],[3,-47],[9,-21],[8,0]],palette[0]);poly(c,[[-5,-62],[8,-88],[30,-101],[59,-101],[38,-96],[16,-80],[4,-55]],palette[0]);poly(c,[[-9,-82],[-28,-100],[-65,-109],[-58,-114],[-26,-109],[-12,-96]],palette[0]);line(c,[-4,-7],[-2,-47],palette[1],2);const rand=rng(244);for(let i=0;i<115;i++){const px=rand()*120-64,py=-104+rand()*27-Math.abs(px)*.13;const sz=3+rand()*7;rect(c,px,py,sz,2+rand()*5,palette[1+(i%3)]);}c.restore();}
function courtyard(c,palette){const [top,dark,mid,light]=palette;rect(c,0,171,W,13,top);rect(c,0,184,W,3,light);rect(c,0,187,W,37,mid);rect(c,0,191,W,2,dark);rect(c,0,194,W,3,light);rect(c,0,204,W,2,dark);rect(c,0,221,W,3,dark);for(let x=-30;x<W;x+=44){line(c,[x,194],[x-12,204],dark);line(c,[x-12,206],[x-28,224],dark);line(c,[x+1,194],[x-11,204],top);}for(let x=0;x<W;x+=38){line(c,[x,177],[x+8,184],dark);line(c,[x,178],[x+4,180],light);}const r=rng(7623);for(let i=0;i<250;i++){const x=r()*W,y=195+r()*28;rect(c,x,y,1+r()*3,1,i%3?top:dark);}}
function shrine(c){
 rect(c,0,0,W,H,'#211b38');
 const sky=['#34223f','#4c2b4a','#67364f','#824353','#a35b59','#c28162'];sky.forEach((co,i)=>rect(c,0,33+i*17,W,18,co));
 ellipse(c,248,72,35,35,'#d69679');ellipse(c,248,72,31,31,'#f5ce98');ellipse(c,244,68,28,29,'#ffe0ac');
 poly(c,[[228,52],[236,48],[241,49],[237,56],[229,59]],'#ebbd91');poly(c,[[253,79],[264,75],[272,80],[264,88],[250,87]],'#edbf90');rect(c,241,92,12,2,'#f6d49c');
 cloud(c,150,48,84,'#542d49');cloud(c,217,89,101,'#8d4b58');cloud(c,-10,58,110,'#442640');cloud(c,90,97,87,'#ac6761');
 poly(c,[[0,137],[20,117],[37,127],[65,91],[89,117],[110,102],[134,121],[152,98],[192,137],[225,117],[250,140],[286,104],[320,125],[320,175],[0,175]],'#54425c');
 poly(c,[[0,144],[28,133],[47,142],[77,121],[104,144],[131,132],[163,148],[192,124],[222,142],[256,129],[280,144],[320,137],[320,180],[0,180]],'#38384e');
 poly(c,[[54,108],[65,91],[76,106],[67,103],[63,108],[61,104]],'#a28b95');
 // Distant pagoda.
 rect(c,191,132,46,36,'#4e3643');rect(c,197,125,34,11,'#493547');rect(c,205,117,20,9,'#443347');tileRoof(c,201,116,28,'#99706d','#383047');tileRoof(c,191,129,48,'#a7756b','#392c42');tileRoof(c,183,146,65,'#b78170','#3e2c3b');
 rect(c,200,151,4,17,'#b6775d');rect(c,228,151,4,17,'#b6775d');rect(c,211,150,10,13,'#e0ab6d');rect(c,214,150,2,13,'#704046');rect(c,209,164,15,3,'#422d3d');
 // Giant vermilion torii, offset to leave the middle fighting space clear.
 poly(c,[[35,87],[43,86],[42,172],[30,172]],'#642e42');poly(c,[[93,88],[101,87],[107,172],[96,172]],'#602d3d');poly(c,[[34,90],[39,89],[36,171],[31,171]],'#d66b52');poly(c,[[95,89],[98,88],[103,171],[98,171]],'#bb503f');
 poly(c,[[17,77],[25,82],[113,82],[122,76],[118,87],[22,88]],'#211e2f');poly(c,[[22,86],[118,85],[115,93],[26,94]],'#b24b46');rect(c,26,88,88,2,'#ec916a');rect(c,26,107,89,6,'#722f3c');rect(c,25,106,91,3,'#cb5d4a');rect(c,63,92,12,15,'#292131');rect(c,65,94,8,10,'#bc8655');rect(c,68,95,2,7,'#51333b');
 // Rope, streamers, railings, stone lanterns.
 for(let i=0;i<63;i++){const x=37+i,y=113+Math.sin(i/62*Math.PI)*4;rect(c,x,y,2,1,'#e2b780');}for(const x of[46,62,80,94])poly(c,[[x,116],[x+3,118],[x+1,122],[x+4,124],[x,127],[x-2,123],[x,121],[x-2,118]],'#efe2bc');
 for(let x=0;x<320;x+=21){rect(c,x,154,3,20,'#443044');rect(c,x-2,153,7,2,'#8f5b58');}rect(c,0,161,320,3,'#6c434a');rect(c,0,165,320,2,'#a46657');
 for(const x of[124,278]){rect(c,x-5,164,10,10,'#514654');rect(c,x-8,174,16,3,'#82717a');poly(c,[[x-8,151],[x,145],[x+8,151]],'#b99583');rect(c,x-5,152,10,10,'#6b565e');rect(c,x-2,153,4,6,'#f9ce80');rect(c,x-6,161,12,3,'#9e7a73');}
 courtyard(c,['#6b5260','#312836','#493b4b','#99736d']);
 tree(c,1,178,1);tree(c,325,180,-1,['#302436','#5b2f43','#8d3e54','#c56273']);
 const r=rng(79);for(let i=0;i<60;i++)rect(c,r()*320,174+r()*44,2,1,i%3?'#9a5968':'#d0918b');
 lantern(c,38,122);lantern(c,101,123);
}
function fire(c,x,y,size,frame){const flick=[0,2,-1,1][Math.floor(frame/5)%4];poly(c,[[x-size*.5,y],[x-size*.65,y-size*.5],[x-size*.22,y-size*.9],[x-size*.1,y-size*1.4-flick],[x+size*.1,y-size*.6],[x+size*.32,y-size*1.05+flick],[x+size*.55,y-size*.4],[x+size*.5,y]],'#b93d28');poly(c,[[x-size*.34,y],[x-size*.26,y-size*.5],[x,y-size*.92+flick],[x+size*.08,y-size*.38],[x+size*.28,y-size*.63],[x+size*.34,y]],'#ec7635');poly(c,[[x-size*.15,y],[x,y-size*.55],[x+size*.18,y]],'#ffd477');}
function castle(c){rect(c,0,0,W,H,'#201625');const bands=['#38202d','#58272e','#76312f','#9b3b31','#c35333','#ed7840'];bands.forEach((v,i)=>rect(c,0,25+i*23,W,24,v));ellipse(c,241,75,34,34,'#ac4634');ellipse(c,241,75,30,30,'#db6239');cloud(c,-20,30,135,'#1c1726');cloud(c,124,43,170,'#2b1a28');cloud(c,58,77,134,'#4e252a');cloud(c,214,114,145,'#652b28');
 // Monumental layered fortress.
 poly(c,[[84,174],[103,143],[221,143],[245,174]],'#342735');for(let y=148;y<174;y+=6)for(let x=90;x<242;x+=16){rect(c,x+(y%12?8:0),y,14,4,'#493242');rect(c,x+(y%12?8:0),y,14,1,'#684149');}
 rect(c,111,107,100,39,'#823e36');rect(c,120,82,81,29,'#a4513d');rect(c,135,59,50,26,'#a3543e');rect(c,144,43,32,20,'#bf7049');
 for(const [x,y,w,n] of[[115,118,88,8],[124,89,73,7],[140,67,40,4],[149,48,23,2]])for(let i=0;i<n;i++){rect(c,x+i*(w/n),y,5,13,'#322635');rect(c,x+1+i*(w/n),y+2,3,8,'#e8934f');}
 tileRoof(c,134,42,53,'#ba7952','#2d2430');tileRoof(c,124,62,74,'#bd734b','#2c2430');tileRoof(c,108,86,105,'#d28251','#332531');tileRoof(c,94,113,132,'#d28657','#302430');tileRoof(c,83,143,155,'#be7047','#302430');
 poly(c,[[153,39],[157,28],[160,38],[164,28],[167,40]],'#dc985b');
 for(let x=-16;x<340;x+=27){rect(c,x,145,13,32,'#392736');poly(c,[[x-5,146],[x+6,137],[x+18,146]],'#542e35');rect(c,x+2,149,3,25,'#774036');}rect(c,0,162,W,6,'#432834');rect(c,0,169,W,3,'#804536');
 courtyard(c,['#654337','#261e2b','#3a2930','#a56948']);
 // Ruined foreground beams.
 poly(c,[[0,175],[8,119],[13,124],[9,177]],'#231e29');poly(c,[[3,141],[28,135],[34,139],[6,147]],'#30202b');poly(c,[[307,178],[312,127],[318,128],[318,180]],'#211d29');poly(c,[[301,146],[319,142],[320,148],[303,151]],'#2f2029');
}
function bamboo(c){rect(c,0,0,W,H,'#152d37');const bands=['#1b3941','#23464b','#2d5454','#38625c','#52786b'];bands.forEach((v,i)=>rect(c,0,40+i*25,W,26,v));ellipse(c,92,70,27,27,'#84a293');ellipse(c,90,68,24,24,'#b7c8a5');cloud(c,44,82,129,'#2c5255');cloud(c,186,63,110,'#27454d');
 const r=rng(7134);for(let layer=0;layer<3;layer++){const colors=['#315856','#244d4c','#183a40'];for(let i=0;i<14;i++){const x=r()*W,w=2+layer*2;rect(c,x,0,w,180,colors[layer]);rect(c,x+1,0,1,180,layer===2?'#39635b':'#517669');for(let y=-10+r()*20;y<180;y+=20+layer*5){rect(c,x-1,y,w+2,2,layer===2?'#5c8169':'#668979');for(let j=0;j<3;j++){const lx=x+(j-1)*10,ly=y+8+j*2;poly(c,[[x,y+3],[lx-12,ly-8],[lx-4,ly+1]],colors[layer]);poly(c,[[x,y+2],[lx+16,ly-10],[lx+8,ly]],colors[layer]);}}}}
 for(let i=0;i<75;i++){const x=r()*W,y=150+r()*30;poly(c,[[x,y+13],[x-5,y-1],[x+1,y+4],[x+4,y-7],[x+4,y+8],[x+11,y-1],[x+6,y+13]],i%2?'#1b3c3d':'#31594c');}
 courtyard(c,['#3c5750','#162e33','#263e3e','#648071']);
 for(let i=0;i<18;i++){const x=r()*W,y=176+r()*46;poly(c,[[x,y],[x+4,y-2],[x+8,y],[x+5,y+3],[x,y+2]],'#62776b');rect(c,x+1,y,3,1,'#96a18a');}
 for(const x of[14,297]){rect(c,x-2,0,10,187,'#122b34');rect(c,x,0,3,187,'#2c554c');rect(c,x+3,0,2,187,'#45694f');for(let y=10;y<185;y+=31){rect(c,x-3,y,13,3,'#77926a');rect(c,x-3,y+3,13,2,'#172f35');}}
 for(let i=0;i<22;i++){const x=r()*W;poly(c,[[x,17],[x-17,5],[x-5,17],[x-27,13],[x-11,25],[x-3,22],[x+4,36],[x+8,20],[x+19,27],[x+12,15],[x+28,8]],'#122b34');}
}
const PALETTES={
 haohmaru:{cloth:'#f2e8ca',lit:'#fff7da',shade:'#b7b1a4',deep:'#7f8190',skin:'#d49a69',skinLight:'#f2c18b',skinShade:'#9c5d45',hair:'#1d1b29',hairHi:'#414055',belt:'#a72839',beltHi:'#f36c55',shoe:'#4e3333'},
 ukyo:{cloth:'#548eb8',lit:'#9bc8d6',shade:'#335576',deep:'#23384e',skin:'#e2b48f',skinLight:'#f7d4ac',skinShade:'#aa7d75',hair:'#252b43',hairHi:'#4c6284',belt:'#d8c6a2',beltHi:'#f3e6bb',shoe:'#d6b998'},
 nakoruru:{cloth:'#f4e7d2',lit:'#fff6e3',shade:'#afa8b0',deep:'#77758e',skin:'#e8ad86',skinLight:'#ffd1a4',skinShade:'#a96561',hair:'#202338',hairHi:'#46506a',belt:'#a92448',beltHi:'#ec6070',shoe:'#a63248'},
 genjuro:{cloth:'#8e283d',lit:'#d55b56',shade:'#581e35',deep:'#342030',skin:'#cc875b',skinLight:'#eeb479',skinShade:'#8f493b',hair:'#a42d31',hairHi:'#e46645',belt:'#e1d4ac',beltHi:'#fff0c2',shoe:'#422a30'}
};
function pose(state,f,id){let bob=(Math.floor(f/13)%4===2)?1:0;let p={hip:[0,-29],body:[0,-49],head:[1,-67],backShoulder:[-8,-51],frontShoulder:[9,-51],backElbow:[-12,-36],frontElbow:[19,-39],backHand:[0,-30],frontHand:[25,-33],backKnee:[-13,-15],frontKnee:[15,-14],backFoot:[-19,-1],frontFoot:[22,-1],sword:-.28,bob,skirt:0};
 if(id==='nakoruru'){p.head[1]+=6;p.body[1]+=3;p.backShoulder[1]+=3;p.frontShoulder[1]+=3;p.hip[1]+=2;p.frontHand=[20,-30];}
 if(id==='ukyo'){p.body=[-2,-50];p.head=[1,-67];p.frontElbow=[11,-40];p.frontHand=[13,-29];p.backHand=[-3,-28];p.sword=.17;}
 const a=Math.floor(f/5)%4;
 if(state==='walk'){const steps=[-4,0,5,0];p.backFoot[0]+=steps[a];p.frontFoot[0]-=steps[a];p.backKnee[0]+=steps[a];p.frontKnee[0]-=steps[a];p.bob=a%2?1:0;}
 if(state==='crouch'){p.hip=[-3,-18];p.body=[-4,-35];p.head=[-2,-53];p.backKnee=[-20,-10];p.frontKnee=[20,-13];p.frontFoot=[27,-1];p.backFoot=[-24,-1];p.backShoulder=[-12,-38];p.frontShoulder=[5,-38];p.frontElbow=[17,-29];p.frontHand=[25,-24];p.backElbow=[-10,-24];p.backHand=[2,-24];p.sword=-.12;}
 if(state==='jump'){p.backKnee=[-17,-21];p.frontKnee=[16,-26];p.backFoot=[-6,-13];p.frontFoot=[23,-9];p.backHand=[-11,-36];p.frontElbow=[14,-51];p.frontHand=[21,-51];p.sword=-.75;p.skirt=3;p.bob=0;}
 if(['light','medium','heavy','special','super','throw'].includes(state)){
  const prep=f<(state==='heavy'?12:state==='super'?15:5),recover=f>(state==='heavy'?26:state==='super'?28:15);
  if(prep){p.body=[-5,-49];p.head=[-3,-67];p.frontShoulder=[4,-52];p.frontElbow=[4,-67];p.frontHand=[15,-74];p.backElbow=[-3,-51];p.backHand=[8,-67];p.sword=-2.12;p.frontKnee=[11,-15];}
  else if(recover){p.body=[4,-47];p.head=[6,-64];p.frontShoulder=[12,-49];p.frontElbow=[25,-40];p.frontHand=[32,-31];p.backElbow=[0,-38];p.backHand=[17,-33];p.sword=.37;}
  else{p.hip=[4,-27];p.body=[9,-46];p.head=[14,-64];p.frontShoulder=[18,-49];p.frontElbow=[31,-47];p.frontHand=[44,-47];p.backShoulder=[1,-49];p.backElbow=[12,-40];p.backHand=[30,-43];p.frontKnee=[24,-16];p.frontFoot=[35,-1];p.backFoot=[-22,-1];p.sword=state==='light'?-.05:state==='medium'?.25:state==='heavy'?.55:state==='super'?-.24:-.1;p.skirt=2;}
 }
 if(state==='kick'){const active=f>6&&f<20;p.body=[-6,-49];p.head=[-7,-66];p.hip=[-3,-31];p.frontKnee=active?[19,-36]:[14,-22];p.frontFoot=active?[42,-32]:[14,-10];p.backFoot=[-11,-1];p.backKnee=[-13,-16];p.frontHand=[11,-48];p.frontElbow=[7,-40];p.sword=-1.15;}
 if(state==='guard'){p.body=[-5,-47];p.head=[-7,-64];p.frontShoulder=[3,-49];p.frontElbow=[12,-44];p.frontHand=[18,-55];p.backHand=[15,-47];p.backElbow=[0,-36];p.sword=-1.29;p.frontFoot=[24,-1];p.backFoot=[-21,-1];}
 if(state==='hit'){p.body=[-8,-48];p.head=[-13,-66];p.frontShoulder=[1,-51];p.backShoulder=[-15,-51];p.frontElbow=[14,-39];p.frontHand=[20,-35];p.backElbow=[-24,-42];p.backHand=[-19,-29];p.sword=.85;}
 if(state==='win'){p.body=[0,-52];p.head=[1,-70];p.frontShoulder=[9,-54];p.frontElbow=[15,-68];p.frontHand=[12,-83];p.backElbow=[-14,-39];p.backHand=[-7,-28];p.sword=-.93;p.frontFoot=[15,-1];p.backFoot=[-13,-1];}
 return p;
}
function foot(c,k,f,p,back=false,id=''){band(c,k,[f[0]-2,f[1]-4],id==='nakoruru'?4:6,4,back?p.shade:p.cloth,p.deep);poly(c,[[f[0]-6,f[1]-5],[f[0]+3,f[1]-5],[f[0]+8,f[1]-2],[f[0]+8,f[1]+1],[f[0]-7,f[1]+1]],p.shoe,INK);rect(c,f[0]-3,f[1]-5,5,2,p.skinLight);rect(c,f[0]-5,f[1]-2,12,1,id==='nakoruru'?p.beltHi:p.belt);}
function sword(c,hand,angle,id){const len=id==='nakoruru'?25:id==='ukyo'?53:id==='genjuro'?51:48;const dx=Math.cos(angle),dy=Math.sin(angle),nx=-dy,ny=dx;const pt=(d,n=0)=>[hand[0]+dx*d+nx*n,hand[1]+dy*d+ny*n];poly(c,[pt(-9,-2),pt(3,-2),pt(3,2),pt(-9,2)],'#3b3544',INK);for(let k=-7;k<3;k+=3)line(c,pt(k,-2),pt(k+1,2),id==='ukyo'?'#af9e8b':'#e9d6a2');line(c,pt(4,-5),pt(4,5),'#c39755',2);poly(c,[pt(6,-1),pt(len,-1),pt(len+5,-5),pt(len+3,1),pt(6,2)],'#879bab',INK);poly(c,[pt(7,-1),pt(len,-1),pt(len+4,-4),pt(len+1,0),pt(7,0)],'#eff6e3');line(c,pt(9,1),pt(len-2,1),'#b8d6df');}
function face(c,h,p,id){const [x,y]=h;poly(c,[[x-7,y-7],[x+4,y-8],[x+8,y-3],[x+8,y+3],[x+5,y+9],[x,y+11],[x-6,y+7],[x-8,y+1]],p.skin,INK);poly(c,[[x+1,y-5],[x+6,y-3],[x+6,y+2],[x+9,y+4],[x+5,y+5],[x+4,y+9],[x,y+9],[x-2,y+5]],p.skinLight);rect(c,x-6,y+1,3,4,p.skinShade);rect(c,x+2,y,5,1,INK);rect(c,x+5,y+1,1,2,INK);rect(c,x+5,y+7,3,1,p.skinShade);if(id==='haohmaru'||id==='genjuro')rect(c,x-1,y+5,1,3,p.skinShade);}
function hairBack(c,p,h,id,frame){const [x,y]=h;const swing=[0,1,0,-1][Math.floor(frame/9)%4];if(id==='haohmaru'){poly(c,[[x-6,y-9],[x-15,y-18],[x-14,y-9],[x-23,y-13],[x-20,y-3],[x-32,y-6],[x-25,y+4],[x-34,y+8],[x-25,y+11],[x-34,y+18],[x-23,y+17],[x-31,y+28],[x-18,y+24],[x-23,y+34],[x-11,y+27],[x-8,y+12]],p.hair,INK);poly(c,[[x-14,y-9],[x-21,y-4],[x-17,y+4],[x-24,y+11],[x-19,y+13],[x-25,y+23],[x-15,y+18],[x-13,y+6]],p.hairHi);}
 else if(id==='ukyo'){poly(c,[[x-6,y-8],[x-13,y-5],[x-16,y+9],[x-22-swing,y+22],[x-34-swing,y+31],[x-16,y+26],[x-8,y+13]],p.hair,INK);poly(c,[[x-12,y+3],[x-17,y+19],[x-28,y+27],[x-17,y+22],[x-10,y+12]],p.hairHi);rect(c,x-14,y+3,5,3,'#d9b2a0');}
 else if(id==='nakoruru'){poly(c,[[x-8,y-9],[x-14,y-1],[x-15,y+33],[x-21-swing,y+43],[x-12,y+39],[x-9,y+46],[x-3,y+35],[x+2,y+40],[x+8,y+31],[x+8,y-1]],p.hair,INK);poly(c,[[x-10,y-3],[x-12,y+32],[x-15,y+38],[x-9,y+34],[x-6,y+14]],p.hairHi);}
 else{poly(c,[[x-8,y-7],[x-17,y-15],[x-15,y-6],[x-24,y-9],[x-20,y],[x-28,y+1],[x-22,y+9],[x-31,y+15],[x-22,y+17],[x-29,y+27],[x-16,y+23],[x-22,y+34],[x-10,y+27],[x-6,y+10]],p.hair,INK);poly(c,[[x-15,y-5],[x-20,y+3],[x-16,y+9],[x-22,y+18],[x-16,y+17],[x-18,y+25],[x-11,y+19]],p.hairHi);}}
function hairFront(c,h,p,id){const[x,y]=h;if(id==='haohmaru'){poly(c,[[x-9,y+1],[x-9,y-10],[x-4,y-17],[x-3,y-12],[x+4,y-16],[x+3,y-11],[x+11,y-9],[x+8,y-5],[x+9,y-1],[x+2,y-4],[x-2,y-7],[x-4,y+3],[x-7,y+5]],p.hair,INK);line(c,[x-5,y-10],[x+2,y-10],p.hairHi,2);rect(c,x-6,y-4,13,2,'#ece2c4');rect(c,x-7,y-2,3,6,'#c8b99c');}
 else if(id==='ukyo'){poly(c,[[x-9,y+2],[x-10,y-7],[x-7,y-13],[x+4,y-13],[x+10,y-7],[x+11,y-1],[x+4,y-4],[x+1,y-8],[x-4,y-2],[x-4,y+7],[x-7,y+4]],p.hair,INK);line(c,[x-6,y-9],[x+4,y-10],p.hairHi,2);rect(c,x-7,y-2,2,7,p.hairHi);}
 else if(id==='nakoruru'){poly(c,[[x-9,y+5],[x-10,y-7],[x-6,y-13],[x+3,y-13],[x+9,y-8],[x+10,y+4],[x+7,y+10],[x+5,y+8],[x+6,y-3],[x+3,y-6],[x+1,y-2],[x-1,y-6],[x-4,y-3],[x-5,y+11],[x-8,y+8]],p.hair,INK);line(c,[x-6,y-9],[x+4,y-10],p.hairHi,2);poly(c,[[x-9,y-9],[x-16,y-15],[x-17,y-7],[x-10,y-5],[x-7,y-8],[x-9,y-15],[x-4,y-15],[x-4,y-9]],p.belt,p.beltHi);}
 else{poly(c,[[x-10,y+1],[x-10,y-10],[x-5,y-15],[x-4,y-11],[x+1,y-19],[x+4,y-12],[x+8,y-17],[x+8,y-10],[x+13,y-8],[x+8,y-3],[x+2,y-6],[x-3,y-9],[x-5,y+4]],p.hair,INK);poly(c,[[x-6,y-10],[x-2,y-13],[x+4,y-10],[x+6,y-8],[x-2,y-9]],p.hairHi);rect(c,x-4,y-1,11,1,'#5b282b');}}
function renderSprite(c,id,state,f,weapon=true){const col=PALETTES[id]||PALETTES.haohmaru,p=pose(state,f,id);c.translate(82,140+p.bob);const nak=id==='nakoruru',ukyo=id==='ukyo',gen=id==='genjuro';const hip=p.hip,body=p.body;
 hairBack(c,col,p.head,id,f);
 // Scabbard sits behind the sash, with a gold throat and lacquer glints.
 if(ukyo||gen){band(c,[hip[0]-5,hip[1]-2],[hip[0]-38,hip[1]+9],2,1,'#242433','#121723');line(c,[hip[0]-31,hip[1]+5],[hip[0]-10,hip[1]-1],ukyo?'#8b8b9b':'#b23f4b');rect(c,hip[0]-12,hip[1]-3,3,5,'#bb9a66');}
 // Rear arm and sleeve.
 const sleeveW=nak?9:ukyo?7:6;
 band(c,p.backShoulder,p.backElbow,sleeveW,6,col.shade,col.deep);band(c,p.backElbow,p.backHand,4,3,col.skin,col.skinShade);ellipse(c,p.backHand[0],p.backHand[1],3,3,col.skinLight);
 // Wide trouser silhouettes; the inner folds differ from the outer contour.
 band(c,[hip[0]-7,hip[1]],p.backKnee,nak?6:ukyo?9:9,nak?5:8,col.shade,col.deep);
 foot(c,p.backKnee,p.backFoot,col,true,id);
 band(c,[hip[0]+7,hip[1]],p.frontKnee,nak?6:ukyo?10:10,nak?5:8,col.cloth,col.shade);
 foot(c,p.frontKnee,p.frontFoot,col,false,id);
 line(c,[hip[0]+5,hip[1]+3],[p.frontKnee[0]+3,p.frontKnee[1]-3],col.lit,2);line(c,[hip[0]-7,hip[1]+3],[p.backKnee[0]-1,p.backKnee[1]-2],col.deep,1);
 if(ukyo){poly(c,[[body[0]-10,body[1]+17],[body[0]+11,body[1]+16],[p.frontKnee[0]+10,p.frontKnee[1]+6],[hip[0]+1,hip[1]+18],[p.backKnee[0]-9,p.backKnee[1]+7]],col.cloth,INK);for(let i=-2;i<=2;i++)line(c,[hip[0]+i*3,hip[1]+2],[hip[0]+i*6,hip[1]+20],i%2?col.shade:col.lit);}
 if(nak){poly(c,[[hip[0]-12,hip[1]-2],[hip[0]+12,hip[1]-2],[hip[0]+18+p.skirt,hip[1]+16],[hip[0]+6,hip[1]+18],[hip[0],hip[1]+14],[hip[0]-9,hip[1]+18],[hip[0]-17,hip[1]+14]],col.cloth,INK);line(c,[hip[0]-15,hip[1]+13],[hip[0]-8,hip[1]+16],col.belt,3);line(c,[hip[0]+7,hip[1]+15],[hip[0]+15,hip[1]+13],col.belt,3);line(c,[hip[0]+1,hip[1]+2],[hip[0]+3,hip[1]+13],col.shade,2);}
 // Torso: crossed collar and substantial fabric, with exposed musculature on the two ronin.
 poly(c,[[p.backShoulder[0]-4,p.backShoulder[1]-4],[body[0]-4,body[1]-8],[body[0]+7,body[1]-8],[p.frontShoulder[0]+5,p.frontShoulder[1]-3],[hip[0]+12,hip[1]+1],[hip[0]-12,hip[1]+1]],col.cloth,INK);
 poly(c,[[p.backShoulder[0]-3,p.backShoulder[1]-2],[body[0]-5,body[1]],[hip[0]-5,hip[1]-2],[hip[0]-12,hip[1]+1]],col.shade);
 if(!nak&&!ukyo){poly(c,[[body[0]-4,body[1]-8],[body[0]+6,body[1]-8],[body[0]+11,body[1]+6],[hip[0]+5,hip[1]-1],[hip[0]-2,hip[1]-1],[body[0]-7,body[1]+5]],col.skin);poly(c,[[body[0]+2,body[1]-7],[body[0]+7,body[1]-3],[body[0]+6,body[1]+8],[hip[0]+1,hip[1]-1],[body[0]-2,body[1]+2]],col.skinLight);line(c,[body[0]-5,body[1]+3],[body[0],body[1]+5],col.skinShade);line(c,[body[0]+2,body[1]+5],[body[0]+8,body[1]+3],col.skinShade);line(c,[body[0]+1,body[1]+7],[hip[0]+1,hip[1]-3],col.skinShade);}
 else{poly(c,[[body[0]-5,body[1]-8],[body[0]+4,body[1]-7],[body[0]+6,body[1]-1],[body[0]-1,body[1]+8],[body[0]-7,body[1]-2]],col.skin);poly(c,[[body[0]-8,body[1]-7],[body[0]+3,body[1]+7],[hip[0]+9,hip[1]-1],[body[0]+6,body[1]+12],[body[0]-12,body[1]-1]],nak?col.belt:col.lit);line(c,[body[0]-5,body[1]-7],[body[0]+6,body[1]+10],nak?col.lit:col.deep);}
 if(gen){poly(c,[[body[0]-10,body[1]-6],[body[0]-5,body[1]-8],[body[0]-7,body[1]+5],[body[0]-12,body[1]+10]],'#e0cca6');poly(c,[[body[0]+6,body[1]-8],[body[0]+12,body[1]-3],[body[0]+10,body[1]+13],[body[0]+7,body[1]+7]],'#e0cca6');}
 // Belt and fluttering sash ends.
 band(c,[hip[0]-12,hip[1]],[hip[0]+13,hip[1]],3,3,col.belt,col.skinShade);line(c,[hip[0]-9,hip[1]-1],[hip[0]+11,hip[1]-1],col.beltHi);
 const tail=(Math.floor(f/9)%3)-1;poly(c,[[hip[0]-1,hip[1]-2],[hip[0]-5,hip[1]+5],[hip[0]-11-tail,hip[1]+15],[hip[0]-4,hip[1]+12],[hip[0]+4,hip[1]+2]],col.belt,INK);line(c,[hip[0],hip[1]+4],[hip[0]-5,hip[1]+11],col.beltHi);
 // Neck, expressive compact face, and individual hair silhouette.
 band(c,[body[0]+1,body[1]-5],[p.head[0],p.head[1]+8],4,4,col.skin,col.skinShade);face(c,p.head,col,id);hairFront(c,p.head,col,id);
 // Forward sleeve, upper arm and wrist. White cuffs frame the Nakoruru silhouette.
 band(c,p.frontShoulder,p.frontElbow,nak?9:ukyo?8:gen?7:6,nak?8:5,col.cloth,col.shade);
 if(nak){band(c,[p.frontElbow[0]-1,p.frontElbow[1]],p.frontHand,7,5,col.cloth,col.shade);band(c,[p.frontHand[0]-3,p.frontHand[1]-1],p.frontHand,6,6,col.belt,col.beltHi);}
 else{band(c,p.frontElbow,p.frontHand,4,3,col.skin,col.skinShade);line(c,[p.frontElbow[0]+1,p.frontElbow[1]-2],[p.frontHand[0]-2,p.frontHand[1]-2],col.skinLight,2);}
 if(!nak&&!ukyo)rect(c,p.frontHand[0]-4,p.frontHand[1]-4,4,8,gen?'#5d263b':'#e5d5b3');
 if(weapon) sword(c,p.frontHand,p.sword,id);
 ellipse(c,p.frontHand[0],p.frontHand[1],3,3,col.skinLight);rect(c,p.frontHand[0]+1,p.frontHand[1]-2,2,3,col.skinShade);
 // Cloth linework kept within the body rather than drawn as skeletal joints.
 line(c,[p.frontShoulder[0]+2,p.frontShoulder[1]+1],[p.frontElbow[0]-2,p.frontElbow[1]-2],col.lit,2);
 if(nak){rect(c,body[0]-10,body[1]+8,3,2,col.belt);rect(c,body[0]+7,body[1]+11,3,2,col.belt);}
}
export class ArcadeArt{
 constructor(){this.backgrounds=new Map();this.sprites=new Map();this.portraits=new Map();for(const s of STAGES){const a=canvas(W,H),c=a.getContext('2d');({shrine,castle,bamboo}[s.id])(c);this.backgrounds.set(s.id,a);}}
 drawStage(ctx,stageId='shrine',frame=0,opts={}){const id=this.backgrounds.has(stageId)?stageId:'shrine';ctx.imageSmoothingEnabled=false;ctx.drawImage(this.backgrounds.get(id),0,0);const r=rng(id==='shrine'?41:id==='castle'?82:66);if(id==='shrine'){for(let i=0;i<18;i++){const speed=.17+r()*.24,x=((r()*W+frame*speed)%(W+18))-9,y=((r()*H+frame*.19)%(H+20))-10;rect(ctx,x+Math.sin(frame*.02+i)*3,y,2+(i%2),1,i%3?'#d9939b':'#f2bfaf');if(i%3===0)rect(ctx,x+1,y+1,1,1,'#8b4c66');}}else if(id==='castle'){for(let i=0;i<14;i++){const x=3+i*24,y=174-(i%3)*5;fire(ctx,x,y,10+(i%4)*5,frame+i*13);}for(let i=0;i<22;i++){const x=(r()*W+Math.sin(frame*.007+i)*12)%W,y=180-((frame*(.2+r()*.4)+r()*200)%180);rect(ctx,x,y,1,2,i%3?'#e59a4d':'#ffd79a');}}else{for(let i=0;i<14;i++){const x=(r()*W+frame*.08)%W,y=r()*160+Math.sin(frame*.025+i)*3;rect(ctx,x,y,1,1,(Math.floor(frame/25)+i)%4===0?'#d5e3a6':'#6d9977');}for(let i=0;i<6;i++){const x=(i*61+frame*.23)%W,y=(i*39+frame*.13)%190;line(ctx,[x,y],[x+4,y-2],'#72916a');}}}
 getSprite(id,state,frame,weapon=true){const charId=PALETTES[id]?id:'haohmaru';const fr=Math.max(0,Math.floor(frame||0));const q=['idle','walk','jump','crouch','guard','hit','win'].includes(state)?Math.floor(fr/5)%12:Math.min(12,Math.floor(fr/3));const normalized=['light','medium','heavy','special','super','throw'].includes(state)?q*3:q*5;const key=`${charId}:${state}:${q}:${weapon}`;if(!this.sprites.has(key)){const a=canvas(188,160),c=a.getContext('2d');renderSprite(c,charId,state,normalized,weapon);clean(c,188,160);this.sprites.set(key,a);}return this.sprites.get(key);}
 drawFighter(ctx,fighter,frame=0){const f=fighter;const x=Math.round(f.x??90),jump=Math.round(f.y??0),face=f.facing<0?-1:1,state=f.state||'idle';ctx.save();ctx.imageSmoothingEnabled=false;ellipse(ctx,x,FLOOR+2,Math.max(9,22-jump*.12),3,'rgba(9,8,20,.48)');ctx.translate(x,FLOOR-jump);ctx.scale(face,1);if(state==='knockdown'){ctx.translate(-5,-10);ctx.rotate(-Math.PI/2);ctx.drawImage(this.getSprite(f.id,'hit',f.stateFrame||frame,f.weapon!==false),-82,-140);}else{const sprite=this.getSprite(f.id,state,f.stateFrame??frame,f.weapon!==false);ctx.drawImage(sprite,-82,-140);if(f.flash>0&&Math.floor(frame/2)%2===0){if(!sprite._flash){const light=canvas(188,160),lc=light.getContext('2d');lc.drawImage(sprite,0,0);lc.globalCompositeOperation='source-in';lc.fillStyle='#fff6d9';lc.fillRect(0,0,188,160);sprite._flash=light;}ctx.globalAlpha=.6;ctx.drawImage(sprite._flash,-82,-140);ctx.globalAlpha=1;}}
 if(f.rage>=100||f.rageActive){const pulses=[0,1,3,1][Math.floor(frame/4)%4];for(let i=0;i<5;i++){const px=-23+i*12,py=-4-((frame*1.7+i*19)%70);rect(ctx,px,py,1,4+pulses,'#f3a25d');}}
 ctx.restore();}
 drawPortrait(ctx,id,x,y,size,facing=1){const key=`${id}`;if(!this.portraits.has(key)){const a=canvas(96,96),c=a.getContext('2d'),co=PALETTES[id]||PALETTES.haohmaru;rect(c,0,0,96,96,co.deep);poly(c,[[0,70],[96,16],[96,96],[0,96]],'#211d2c');for(let i=0;i<96;i+=7)line(c,[i,0],[0,i],co.shade);c.save();c.translate(48,153);c.scale(1.8,1.8);c.drawImage(this.getSprite(id,'idle',0),-82,-140);c.restore();clean(c,96,96);this.portraits.set(key,a);}ctx.save();ctx.imageSmoothingEnabled=false;if(facing<0){ctx.translate(x+size,y);ctx.scale(-1,1);ctx.drawImage(this.portraits.get(key),0,0,size,size);}else ctx.drawImage(this.portraits.get(key),x,y,size,size);ctx.restore();}
}
