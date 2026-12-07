import * as THREE from './vendor/three.module.js';

// Individually shaped non-vertebrate Pal studies, based on the public reference
// portraits. Local geometry only; the host supplies batching and the common rig.
const TAU=Math.PI*2;
const jewel=new THREE.OctahedronGeometry(1,0);jewel.userData.shared=true;
const dome=new THREE.SphereGeometry(1,18,10,0,TAU,0,Math.PI/2);dome.userData.shared=true;
const SPECIAL=new Set(['slime','eye','sword','chest','monolith','jellyfish','squid','octopus','snail','cactus','kite']);
function poly(points,depth=.16,bevel=.018){
  const shape=new THREE.Shape();points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();
  const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1,curveSegments:5,steps:1});g.translate(0,0,-depth/2);return g;
}
function finish(r,p,y,d,headDims=d){
  r.head ||= r.body;r.headDims=headDims;r.metrics={bodyY:y,bodyR:d,headDims};
  r.handledProps ||= new Set();for(const name of (p.prop||'').split(',').filter(Boolean))r.handledProps.add(name);
}
function dot(h,parent,color,x,y,z,w=.025,ht=w){h.M(parent,'sphere',color,[x,y,z],[w,ht,.017]);}
function flower(h,parent,pos,color=0xe45d59,scale=1){
  for(let i=0;i<5;i++){const a=i*TAU/5;h.M(parent,'sphere',color,[pos[0]+Math.sin(a)*.105*scale,pos[1]+Math.cos(a)*.07*scale,pos[2]],[.115*scale,.09*scale,.035*scale],[0,0,-a]);}
  h.M(parent,'sphere',0xf4ca55,[pos[0],pos[1],pos[2]+.035*scale],[.05*scale,.05*scale,.027*scale]);
}

function slime(h,root,r,p){
  const {M,P,T,L}=h,[a,b,c,ink]=p.palette,body=r.body,bulk=p.bulk||1;
  if(p.baseId==='gumoss'){
    M(body,'sphere',a,[0,.41,0],[.48,.40,.40]);
    M(body,'sphere',b,[0,.22,.21],[.39,.20,.25]);
    const head=P(body,0,.58,.02);r.head=head;
    M(head,dome,c,[0,.24,-.01],[.49,.32,.43]);
    M(head,'cylinder',c,[0,.225,-.01],[.49,.085,.43]);
    M(head,'ring',ink,[0,.215,-.01],[.48,.035,.42],[Math.PI/2,0,0]);
    for(const side of [-1,1]){
      h.eye(head,r,side*.15,.055,.36,.022,.026,ink,{dot:true});
      M(body,'sphere',b,[side*.43,.43,.22],[.14,.095,.10]);
      L(head,0x6eab3b,[side*.015,.50,-.01],[.14,.39,.04],[.12,0,-side*.37]);
      T(head,[[side*.01,.53,.018],[side*.07,.69,.025],[side*.13,.84,.025]],[.008,.007,.002],0xb1d164,4,6);
    }
    M(head,'sphere',ink,[0,-.065,.382],[.13,.065,.018]);
    M(head,'sphere',0xe7a583,[0,-.155,.39],[.12,.14,.035]);
    T(head,[[-.07,-.22,.424],[0,-.24,.43],[.07,-.22,.424]],[.006,.006,.006],0xba735b,4,6);
    if(p.id==='gumoss-flower'){
      T(head,[[.04,.49,-.015],[.075,.71,.005],[.06,.85,.015]],[.024,.020,.013],0x688e38,6,10);
      flower(h,head,[.06,.83,.055],0xe8584b,1.25);
    }
    body.scale.setScalar(bulk);finish(r,p,.42,[.48,.42,.4],[.48,.35,.38]);return;
  }
  const points=[[0,0],[.38,0],[.57,.025],[.64,.13],[.64,.25],[.56,.43],[.39,.57],[.15,.63],[0,.64]].map(([x,y])=>new THREE.Vector2(x,y));
  const g=new THREE.LatheGeometry(points,24);g.computeVertexNormals();
  if(p.rainbow){
    const color=new THREE.Color(),pos=g.attributes.position,colors=[];
    for(let i=0;i<pos.count;i++){const hue=(.52+pos.getY(i)*.95+pos.getX(i)*.16+pos.getZ(i)*.12)%1;color.setHSL(hue,.63,.64);colors.push(color.r,color.g,color.b);}
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    M(body,g,0xffffff,[0,0,0],[bulk,bulk,bulk],[0,0,0],{vertexColors:true,roughness:.25,metalness:.02});
  }else M(body,g,a,[0,0,0],[bulk,bulk,bulk],[0,0,0],{roughness:.19,metalness:.02,emissive:p.glow?a:0x000000,emissiveIntensity:p.glow?.17:0});
  M(body,'sphere',b,[-.17*bulk,.42*bulk,.41*bulk],[.073*bulk,.04*bulk,.012],[0,0,-.38],{roughness:.2});
  M(body,'sphere',c,[.13*bulk,.21*bulk,.59*bulk],[.044*bulk,.028*bulk,.011],[0,0,.2],{roughness:.2});
  r.head=body;finish(r,p,.30*bulk,[.64*bulk,.33*bulk,.64*bulk]);
}

function floatingEye(h,root,r,p){
  const {M,P,T}=h,[a,b,c,ink]=p.palette,body=r.body,s=(p.bulk||1)*.87;
  const head=P(body,0,.59*s,0);r.head=head;
  M(head,'sphere',a,[0,0,0],[.48*s,.48*s,.48*s],[0,0,0],{roughness:.43});
  const iris=P(head,0,0,.441*s);r.eyes.push(iris);
  M(iris,'sphere',0x5157ab,[0,0,0],[.318*s,.318*s,.04*s]);
  M(iris,'sphere',c,[0,0,.026*s],[.282*s,.282*s,.03*s]);
  for(let i=0;i<18;i++){
    const an=i*TAU/18;T(iris,[[Math.sin(an)*.16*s,Math.cos(an)*.16*s,.052*s],[Math.sin(an)*.27*s,Math.cos(an)*.27*s,.043*s]],[.007*s,.004*s],i%2?0x8bd5ee:ink,4,4);
  }
  M(iris,'sphere',0x7edbd2,[0,0,.055*s],[.18*s,.18*s,.015*s]);
  M(iris,'sphere',0x142a35,[0,0,.069*s],[.145*s,.155*s,.019*s]);
  M(iris,'sphere',0xf3ffff,[-.075*s,.11*s,.089*s],[.045*s,.033*s,.009*s]);
  const surface=(x,y)=>Math.sqrt(Math.max(.003,.48*.48-x*x-y*y))+.009;
  for(let i=0;i<9;i++){
    const an=i*TAU/9+.14,pts=[];
    for(let k=0;k<4;k++){const rad=.31+k*.047,a2=an+Math.sin(k*2+i)*.11,x=Math.sin(a2)*rad,y=Math.cos(a2)*rad;pts.push([x*s,y*s,surface(x,y)*s]);}
    T(head,pts,[.009*s,.008*s,.007*s,.002*s],0xda797e,5,9);
    const q=pts[1];T(head,[q,[q[0]+Math.cos(an)*.05*s,q[1]-Math.sin(an)*.06*s,q[2]-.027*s]],[.006*s,.001*s],0xd96e76,4,4);
  }
  const nerve=P(head,0,0,-.42*s);r.tail=nerve;
  for(let i=0;i<4;i++)T(nerve,[[Math.sin(i)*.10*s,Math.cos(i)*.09*s,0],[Math.sin(i+1)*.17*s,Math.cos(i+1)*.14*s,-.27*s],[Math.sin(i+2)*.14*s,Math.cos(i+2)*.19*s,-.43*s],[Math.sin(i+3)*.2*s,Math.cos(i+3)*.14*s,-.54*s]],[.032*s,.025*s,.017*s,.004*s],i%2?0xbd465d:0x8d3045,6,14);
  r.hoverHeight=.16;finish(r,p,.59*s,[.48*s,.48*s,.48*s]);
}

function sword(h,root,r,p){
  const {M,P,T}=h,[a,b,gold,ink]=p.palette,body=r.body;
  const blade=poly([[-.18,.71],[-.18,1.64],[-.11,1.89],[0,2.10],[.11,1.89],[.18,1.64],[.18,.71],[0,.63]],.095,.012);
  M(body,blade,gold);
  for(const side of [-1,1]){
    M(body,poly([[-.115,.80],[-.115,1.65],[0,1.97],[.115,1.65],[.115,.80],[0,.72]],.008,.003),a,[0,0,side*.067]);
    M(body,'cube',b,[side*.018,1.36,side*.079],[.018,.99,.007]);
  }
  M(body,jewel,0xce334b,[0,.76,.08],[.14,.20,.055]);
  for(const side of [-1,1]){
    M(body,poly([[0,.66],[side*.25,.66],[side*.42,.83],[side*.39,.57],[side*.23,.49],[0,.56]],.13,.016),gold);
    M(body,poly([[side*.12,.61],[side*.28,.64],[side*.36,.72],[side*.31,.57]],.02,.005),b,[0,0,.09]);
  }
  M(body,'cylinder',ink,[0,.32,0],[.055,.47,.055]);
  for(let i=0;i<7;i++)M(body,'cylinder',i%2?b:gold,[0,.14+i*.055,0],[.062,.018,.062]);
  M(body,'sphere',gold,[0,.065,0],[.09,.06,.09]);M(body,jewel,b,[0,.015,0],[.075,.08,.075]);
  M(body,jewel,0xe34f61,[0,1.91,.09],[.06,.09,.025]);
  r.head=body;r.hoverHeight=.15;finish(r,p,1.02,[.42,1.04,.13]);
}

function chest(h,root,r,p){
  const {M,P,T,L}=h,[a,gold,cyan,ink]=p.palette,body=r.body;
  M(body,poly([[-.42,.13],[-.45,.45],[-.40,.55],[.40,.55],[.45,.45],[.42,.13]],.62,.045),ink);
  M(body,'cube',a,[0,.32,0],[.83,.30,.64]);
  for(const side of [-1,1]){
    M(body,'cube',gold,[side*.40,.33,.01],[.075,.44,.68]);
    M(body,'sphere',a,[side*.31,.09,.15],[.13,.085,.14]);
    T(body,[[side*.39,.26,.342],[side*.25,.30,.35],[side*.22,.42,.35]],[.012,.011,.008],cyan,5,8);
  }
  M(body,'cube',gold,[0,.15,.33],[.85,.065,.08]);
  const head=P(body,0,.64,-.015);r.head=head;
  M(head,dome,ink,[0,.02,0],[.49,.39,.34]);
  M(head,'sphere',0x0d2630,[0,-.01,.294],[.42,.30,.045]);
  T(head,[[-.47,-.12,.34],[-.44,.15,.34],[-.25,.33,.34],[0,.39,.34],[.25,.33,.34],[.44,.15,.34],[.47,-.12,.34]],[.045,.045,.043,.044,.043,.045,.045],gold,7,26);
  for(const side of [-1,1]){
    L(head,gold,[side*.32,.24,0],[.115,.35,.08],[0,0,-side*.16]);
    L(head,ink,[side*.32,.28,.055],[.065,.23,.015],[0,0,-side*.16]);
    T(head,[[side*.32,.29,.081],[side*.37,.22,.12],[side*.41,.12,.18]],[.012,.012,.008],cyan,5,8);
    h.eye(head,r,side*.15,.09,.352,.058,.061,cyan,{dot:true});
  }
  const jaw=P(body,0,.49,.35);r.jaw=jaw;
  M(jaw,'sphere',0xd97b64,[0,-.12,.04],[.15,.25,.064]);
  T(jaw,[[0,.02,.105],[0,-.13,.109],[0,-.30,.08]],[.006,.007,.003],0xb45f56,4,8);
  finish(r,p,.49,[.49,.49,.35],[.49,.39,.35]);
}

function monolith(h,root,r,p){
  const {M,P,T,L}=h,[a,b,c,ink]=p.palette,body=r.body;
  const sh=new THREE.Shape();[[-.40,.25],[-.51,1.20],[-.25,1.40],[.0,1.56],[.25,1.40],[.51,1.20],[.40,.25]].forEach(([x,y],i)=>i?sh.lineTo(x,y):sh.moveTo(x,y));sh.closePath();
  const cut=new THREE.Path();cut.moveTo(-.23,.49);cut.lineTo(.23,.49);cut.lineTo(.27,.93);cut.lineTo(0,1.10);cut.lineTo(-.27,.93);cut.closePath();sh.holes.push(cut);
  const g=new THREE.ExtrudeGeometry(sh,{depth:.31,bevelEnabled:true,bevelSize:.025,bevelThickness:.025,bevelSegments:1});g.translate(0,0,-.155);M(body,g,a);
  for(const side of [-1,1]){
    const arm=P(body,side*.46,1.02,0);arm.userData.side=side;r.arms.push(arm);
    M(arm,poly([[0,-.37],[side*.32,-.29],[side*.43,.22],[side*.10,.46],[0,.19]],.30,.025),a);
    T(arm,[[side*.11,.33,.18],[side*.20,.13,.18],[side*.10,-.12,.18]],[.009,.010,.006],b,4,8);
    M(body,poly([[side*.07,.16],[side*.34,.15],[side*.32,.40],[side*.04,.44]],.26,.018),ink);
  }
  const head=P(body,0,1.47,0);r.head=head;
  M(head,'ico',a,[0,.08,0],[.18,.31,.18]);M(head,jewel,ink,[0,.09,.18],[.11,.18,.035]);
  M(head,'sphere',h.emissive(c,.42),[0,.11,.213],[.065,.08,.025]);M(body,'cube',h.emissive(c,.35),[0,1.23,.183],[.06,.20,.025]);
  const spirit=P(body,0,.73,.12);r.tailSegments.push(spirit);
  M(spirit,'sphere',c,[0,0,0],[.20,.19,.12]);
  for(const side of [-1,1]){
    M(spirit,'sphere',c,[side*.14,-.08,0],[.10,.10,.09]);
    h.eye(spirit,r,side*.07,.015,.112,.027,.040,0xe8efbe,{dot:true});
  }
  L(spirit,c,[-.04,-.10,0],[.12,.21,.04],[0,0,Math.PI+.23]);
  T(spirit,[[0,.14,0],[0,.26,-.01],[-.05,.29,-.01]],[.018,.013,.003],c,5,9);
  T(body,[[-.36,1.15,.18],[-.22,1.08,.18],[-.15,1.19,.18],[-.08,1.11,.18]],[.011,.01,.01,.005],ink,4,10);
  T(body,[[.30,.67,.18],[.39,.56,.18],[.33,.45,.18]],[.009,.01,.004],b,4,8);
  r.hoverHeight=.12;finish(r,p,.93,[.86,.80,.19],[.18,.31,.18]);
}

function tentacle(h,parent,r,angle,length,color,{radius=.26,y=.78,width=.065,curl=.13,tipColor=null,phase=0}={}){
  const g=h.P(parent,Math.sin(angle)*radius,y,Math.cos(angle)*radius);g.userData.side=Math.sin(angle)>=0?1:-1;r.tailSegments.push(g);
  const x=Math.sin(angle),z=Math.cos(angle),points=[[0,0,0],[x*.13,-length*.36,z*.10],[x*.24+Math.sin(phase)*.045,-length*.77,z*.21],[x*(.25+curl),-length,z*(.25+curl)],[x*(.31+curl),-length+.06,z*(.26+curl)]];
  h.T(g,points,[width,width*.92,width*.69,width*.39,.006],color,7,17);
  if(tipColor)h.T(g,points.slice(2),[width*.71,width*.40,.006],tipColor,7,9);
  return g;
}

function jellyfish(h,root,r,p){
  const {M,P,T,L}=h,[a,b,c,ink]=p.palette,body=r.body;
  if(p.id==='dandilord'){
    const head=P(body,0,1.04,0);r.head=head;
    M(head,'sphere',a,[0,0,0],[.53,.38,.50]);
    for(let i=0;i<8;i++){
      const an=i*TAU/8,x=Math.sin(an),z=Math.cos(an);M(head,'sphere',i%2?c:b,[x*.43,-.14,z*.41],[.21,.25,.13],[0,an,0]);
      L(head,c,[x*.40,-.17,z*.38],[.16,.47,.05],[0,an,Math.PI+.35]);
      if(i%2===0)T(head,[[x*.21,.22,z*.21],[x*.34,.60,z*.27],[x*.25,.85,z*.18]],[.055,.038,.003],ink,6,14);
    }
    T(head,[[0,.28,0],[0,.68,0],[.02,.94,.04]],[.075,.055,.002],ink,7,15);
    for(const side of [-1,1]){
      const tail=P(body,side*.20,.72,0);r.tailSegments.push(tail);T(tail,[[0,0,0],[side*.20,-.22,.03],[side*.05,-.52,.12],[-side*.14,-.58,.11]],[.065,.06,.035,.003],ink,7,17);
      L(tail,c,[side*.14,-.27,.09],[.15,.33,.035],[0,0,side*2.3]);
    }
    r.hoverHeight=.16;finish(r,p,1.0,[.60,.63,.57],[.53,.38,.50]);return;
  }
  const royal=p.id==='jellroy',amione=p.id==='amione',width=royal?.48:amione?.51:.61,accent=amione?0xdf9875:c;
  const head=P(body,0,1.09,0);r.head=head;const hd=[.27,.27,.25];r.headDims=hd;
  M(head,'sphere',b,[0,-.015,0],hd);
  h.face(head,r,{...p,face:'flat',iris:royal?ink:accent,eyes:royal?'sleepy':'normal',palette:[b,b,accent,ink]},hd);
  M(head,dome,a,[0,.26,-.025],[width,.25,width*.70]);
  M(head,'cylinder',b,[0,.25,-.025],[width,.07,width*.70]);
  M(head,'ring',accent,[0,.218,-.025],[width,.045,width*.70],[Math.PI/2,0,0]);
  for(let i=0;i<8;i++){
    const an=i*TAU/8;M(head,'sphere',b,[Math.sin(an)*width*.85,.175,Math.cos(an)*width*.59-.025],[.13,.075,.10]);
    tentacle(h,body,r,an,royal?.51:.64,b,{radius:.23,y:.82,width:royal?.085:.06,curl:.04,tipColor:accent,phase:i});
  }
  M(body,'sphere',b,[0,.79,0],[.24,.21,.22]);
  for(const side of [-1,1]){
    L(head,b,[side*.22,.14,.02],[.14,.56,.055],[0,0,side*2.99]);
    if(royal)M(head,'sphere',b,[side*.105,-.17,.25],[.14,.10,.07],[0,0,-side*.3]);
    else M(body,'sphere',accent,[side*.15,.79,.25],[.16,.105,.045],[0,0,-side*.35]);
  }
  if(!royal)M(body,'sphere',accent,[0,.79,.295],[.07,.07,.04]);
  if(amione)flower(h,head,[.27,.40,.14],0xd59164,.90);
  else for(const side of [-1,1])L(head,accent,[0,.47,-.02],[.08,.24,.025],[0,0,-side*.6]);
  r.hoverHeight=.12;finish(r,p,.83,[width,.69,width*.7],hd);
}

function squid(h,root,r,p){
  const {M,P,T,L}=h,[a,b,c,ink]=p.palette,body=r.body,primo=p.id==='killamari-primo',head=P(body,0,1.04,0);r.head=head;
  M(head,'sphere',a,[0,0,0],[.33,.35,.29]);
  for(let i=0;i<6;i++){const an=i*TAU/6;L(head,a,[Math.sin(an)*.23,-.08,Math.cos(an)*.22],[.13,.35,.045],[0,an,Math.PI]);}
  M(head,'sphere',c,[0,.31,-.02],[.40,.12,.33]);M(head,'ring',c,[0,.30,-.02],[.36,.07,.29],[Math.PI/2,0,0]);
  for(const side of [-1,1]){
    const eye=h.eye(head,r,side*.15,.02,.277,.079,.091,primo?0x40c6df:0x8b60a8,{outer:b,pupil:ink});
    M(head,'sphere',b,[side*.25,.38,-.02],[.12,.075,.12],[0,0,-side*.2]);
  }
  for(let i=0;i<6;i++)tentacle(h,body,r,i*TAU/6,.66,a,{radius:.19,y:.83,width:.052,curl:.02,tipColor:b,phase:i});
  r.hoverHeight=.10;finish(r,p,.83,[.4,.69,.35],[.33,.35,.29]);
}

function octopus(h,root,r,p){
  const {M,P,T,L}=h,[a,b,c,ink]=p.palette,body=r.body,head=P(body,0,1.10,.025);r.head=head;
  M(head,'sphere',a,[0,0,0],[.29,.34,.26]);
  h.face(head,r,{...p,face:'angry',iris:0xcb655a,palette:[a,b,c,ink]},[.27,.27,.27]);
  for(let k=0;k<3;k++){
    M(head,dome,b,[0,.14+k*.19,-.06],[.44-k*.085,.20,.34-k*.06]);
    if(k<2)for(const side of [-1,1])M(head,'sphere',c,[side*(.26-k*.07),.29+k*.17,.16-k*.04],[.055,.025,.035]);
  }
  for(const side of [-1,1]){
    T(head,[[side*.28,.19,.05],[side*.42,-.04,.13],[side*.41,-.33,.27],[side*.21,-.41,.38],[side*.12,-.28,.40]],[.09,.08,.065,.04,.005],b,8,21);
    L(head,a,[side*.25,.07,-.07],[.16,.30,.04],[0,0,-side*1.2]);
  }
  M(body,'sphere',a,[0,.84,-.04],[.32,.27,.29]);
  for(let i=0;i<8;i++)tentacle(h,body,r,i*TAU/8,.72,a,{radius:.24,y:.79,width:.085,curl:.18,tipColor:b,phase:i});
  r.hoverHeight=.08;finish(r,p,.90,[.65,.83,.65],[.29,.34,.26]);
}

function snail(h,root,r,p){
  const {M,P,T,L}=h,[a,b,c,ink]=p.palette,body=r.body,terra=p.id==='snock-terra',glow=terra?0xf8d36b:0x77dce0;
  M(body,'sphere',a,[0,.20,-.14],[.38,.19,.79]);
  M(body,'sphere',a,[0,.57,.40],[.28,.43,.30]);
  M(body,'sphere',b,[0,.56,.665],[.19,.36,.047]);
  const shell=P(body,0,.83,-.29);M(shell,'sphere',0x28303b,[0,0,0],[.51,.62,.56]);
  for(const side of [-1,1]){
    const spiral=[];for(let j=0;j<=34;j++){const t=j/34,an=t*TAU*1.53,rr=.50*(1-t)+.05;spiral.push([side*(.45+Math.sin(t*Math.PI)*.045),Math.cos(an)*rr,Math.sin(an)*rr]);}
    T(shell,spiral,[.025,.020,.015,.01],glow,6,34);
    for(let i=0;i<3;i++){
      const an=i*TAU/3+.3,x=side*.42;T(shell,[[x,Math.cos(an)*.50,Math.sin(an)*.50],[side*.50,Math.cos(an+.2)*.27,Math.sin(an+.2)*.27],[side*.49,Math.cos(an-.3)*.11,Math.sin(an-.3)*.11]],[.019,.015,.005],glow,5,10);
    }
  }
  for(let i=0;i<7;i++){const an=i*TAU/7;M(shell,'cone',c,[0,Math.cos(an)*.62,Math.sin(an)*.56],[.10,.22,.10],[an,0,0]);}
  const head=P(body,0,.95,.43);r.head=head;
  M(head,'sphere',a,[0,0,0],[.27,.27,.25]);
  for(const side of [-1,1]){
    h.eye(head,r,side*.13,.01,.224,.073,.055,ink,{sleepy:true,lid:a,outer:0xf3eddb,pupil:ink});
    const antenna=P(head,side*.15,.19,-.03);r.ears.push(antenna);
    T(antenna,[[0,0,0],[side*.09,.24,.02],[side*.08,.38,.07]],[.036,.031,.011],a,6,12);M(antenna,'sphere',c,[side*.08,.38,.07],[.046,.055,.036]);
  }
  T(head,[[-.065,-.12,.223],[0,-.135,.24],[.065,-.12,.223]],[.007,.008,.007],ink,4,6);
  const tail=P(body,0,.15,-.62);r.tail=tail;T(tail,[[0,0,0],[0,-.03,-.25],[.05,-.08,-.52]],[.22,.15,.006],a,8,16);
  r.slither=true;finish(r,p,.72,[.52,.71,.92],[.27,.27,.25]);
}

function cactus(h,root,r,p){
  const {M,P,T,L}=h,[a,b,c,ink]=p.palette,body=r.body,noct=p.id==='needoll-noct';
  M(body,'sphere',a,[0,.52,0],[.34,.39,.25]);
  const head=P(body,0,.98,0);r.head=head;M(head,'sphere',a,[0,0,0],[.34,.29,.26]);
  M(head,'sphere',0x29352b,[0,.045,.244],[.255,.128,.04]);
  for(const side of [-1,1]){
    h.eye(head,r,side*.115,.045,.282,.034,.043,noct?0xa1e762:0xf5e584,{dot:true});
    const arm=P(body,side*.29,.72,0);arm.userData.side=side;r.arms.push(arm);
    M(arm,'cone',a,[side*.20,0,0],[.16,.45,.14],[0,0,-side*Math.PI/2]);
    M(arm,'cone',b,[side*.41,.0,0],[.068,.12,.065],[0,0,-side*Math.PI/2]);
    const leg=P(root,side*.16,.20,.015);leg.userData.side=side;leg.userData.front=1;r.legs.push(leg);M(leg,'sphere',a,[0,-.09,.035],[.15,.14,.17]);
  }
  L(head,a,[-.13,.18,-.025],[.17,.47,.10],[0,0,.35]);L(head,ink,[-.17,.49,.02],[.12,.15,.03],[0,0,.35]);
  L(head,a,[.23,.15,-.01],[.16,.33,.07],[0,0,-1.05]);
  for(let i=0;i<4;i++){M(head,'sphere',noct?0xcfc981:0xcc4859,[-.01+i*.062,.29+Math.sin(i*.8)*.035,.11],[.064,.052,.045]);}
  M(body,'sphere',0x95742e,[0,.57,.254],[.065,.065,.037]);
  T(body,[[0,.16,.20],[0,.30,.25],[0,.43,.265]],[.006,.006,.005],ink,4,8);
  for(let i=0;i<4;i++){const y=.22+i*.065;T(body,[[-.025,y-.014,.252],[.025,y+.014,.255]],[.004,.004],ink,4,4);}
  for(const side of [-1,1]){T(head,[[side*.12,-.16,.223],[side*.24,-.09,.22]],[.005,.005],ink,4,5);}
  finish(r,p,.64,[.68,.65,.27],[.34,.29,.26]);
}

function kite(h,root,r,p){
  const {M,P,T,L}=h,[a,b,c,ink]=p.palette,body=r.body,head=P(body,0,.97,0);r.head=head;
  M(head,'sphere',b,[0,0,0],[.28,.28,.23]);
  for(const side of [-1,1]){
    h.eye(head,r,side*.085,.045,.218,.022,.029,ink,{dot:true});
    M(head,'sphere',c,[side*.23,-.02,.14],[.072,.088,.035]);
    const arm=P(body,side*.24,.94,-.015);arm.userData.side=side;r.arms.push(arm);
    const points=[[0,0,0],[side*.35,-.11,0],[side*.68,-.37,.02],[side*.95,-.68,.04]];
    const m=T(arm,points,[.12,.11,.085,.013],b,8,19);m.scale.z=.38;
    const band=T(arm,[[side*.35,-.11,0],[side*.47,-.19,.008]],[.113,.102],a,8,7);band.scale.z=.4;
    const tip=T(arm,[[side*.76,-.46,.027],[side*.89,-.61,.038],[side*.95,-.68,.04]],[.069,.042,.005],ink,8,8);tip.scale.z=.40;
    const foot=P(body,side*.10,.73,.03);r.legs.push(foot);M(foot,'sphere',a,[0,-.045,0],[.047,.075,.055]);
  }
  T(head,[[-.065,-.048,.232],[0,-.069,.245],[.065,-.048,.232]],[.005,.006,.005],ink,4,6);
  M(head,'sphere',0xe9cd60,[.022,-.022,.249],[.022,.021,.012]);
  T(head,[[0,.23,-.02],[.01,.46,-.03],[-.06,.61,-.04],[.05,.76,-.04],[.13,.83,0]],[.105,.12,.095,.066,.003],ink,8,24);
  M(head,'sphere',a,[-.01,.40,.04],[.08,.13,.035]);
  r.hoverHeight=.18;finish(r,p,.98,[1.21,.61,.25],[.28,.28,.23]);
}

export function buildSpecialFamily(h,root,rig,p){
  if(!SPECIAL.has(p.family))return false;
  const builders={slime,eye:floatingEye,sword,chest,monolith,jellyfish,squid,octopus,snail,cactus,kite};
  builders[p.family](h,root,rig,p);return true;
}
