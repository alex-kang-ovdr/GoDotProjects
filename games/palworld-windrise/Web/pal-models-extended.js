import * as THREE from './vendor/three.module.js';
import { getPalModelProfile } from './pal-model-profiles.js';
import { buildSpecialFamily } from './pal-model-family-special.js';
import { buildBipedFamily } from './pal-model-family-biped.js';

// Compact, shared smooth primitives. Moving anatomical groups are kept separate;
// the host batches their static details into vertex-colored geometry afterwards.
const leafPath=new THREE.Shape();
leafPath.moveTo(0,0);leafPath.bezierCurveTo(-.36,.12,-.48,.62,0,1);leafPath.bezierCurveTo(.48,.62,.36,.12,0,0);
const leafGeometry=new THREE.ExtrudeGeometry(leafPath,{depth:.05,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:1,steps:1,curveSegments:5});leafGeometry.translate(0,0,-.025);
const G={sphere:new THREE.SphereGeometry(1,14,10),ico:new THREE.IcosahedronGeometry(1,1),cube:new THREE.BoxGeometry(1,1,1),cylinder:new THREE.CylinderGeometry(1,1,1,10),cone:new THREE.ConeGeometry(1,1,10),taper:new THREE.CylinderGeometry(.66,1,1,10),ring:new THREE.TorusGeometry(1,.10,5,18),leaf:leafGeometry};
for(const geometry of Object.values(G))geometry.userData.shared=true;
const V=new THREE.Vector3();
const lerp=(a,b,t)=>a+(b-a)*t;

function toolkit(K){
  const M=(parent,shape,color,pos=[0,0,0],scale=[1,1,1],rot=[0,0,0],opts={})=>K.mesh(parent,typeof shape==='string'?G[shape]:shape,color,pos,scale,rot,opts);
  const P=K.pivot;
  const T=(parent,points,radii,color,radial=7,segments=18)=>M(parent,K.curvedTube(points,radii,radial,segments),color);
  const L=(parent,color,pos=[0,0,0],scale=[.2,.5,.05],rot=[0,0,0])=>M(parent,G.leaf,color,pos,[scale[0]*2,scale[1],scale[2]/.05],rot);
  const emissive=(color,strength=.35)=>K.mat(color,{emissive:color,emissiveIntensity:strength,roughness:.5});
  function eye(parent,rig,x,y,z,w,h,color,opts={}){
    const g=P(parent,x,y,z);g.rotation.z=opts.slant||0;rig.eyes.push(g);
    if(opts.dot){M(g,'sphere',color,[0,0,0],[w,h,.023]);M(g,'sphere',0xffffff,[-w*.25,h*.3,.025],[w*.22,h*.22,.007]);return g;}
    M(g,'sphere',opts.outer||0xfff6df,[0,0,0],[w,h,.025],[0,0,0],{roughness:.31});
    M(g,'sphere',color,[0,-h*.05,.022],[w*.59,h*.82,.012],[0,0,0],{roughness:.31});
    M(g,'sphere',opts.pupil||0x243340,[0,-h*.03,.036],[w*.25,h*.61,.008],[0,0,0],{roughness:.31});
    M(g,'sphere',0xffffff,[-w*.23,h*.32,.045],[w*.24,h*.23,.006],[0,0,0],{roughness:.31});
    if(opts.sleepy)M(g,'sphere',opts.lid,[0,h*.61,.033],[w*1.04,h*.53,.018]);
    return g;
  }
  function face(head,rig,p,d){
    const [a,b,c,ink]=p.palette,[rx,ry,rz]=d,type=p.face||'cute';
    if(type==='none')return;
    const faceZ=rz*.87,ey=ry*.16,ex=rx*.46,ew=rx*.16,eh=ry*.29;
    if(p.faceTint)M(head,'sphere',p.faceTint,[0,-ry*.04,rz*.76],[rx*.77,ry*.79,.072]);
    if(type==='eye'){eye(head,rig,0,0,rz*.94,rx*.51,ry*.55,c);return;}
    if(type==='cyclops'){M(head,'sphere',b,[0,0,faceZ],[rx*.65,ry*.8,.12]);eye(head,rig,0,.02,rz*1.07,rx*.31,ry*.5,c);return;}
    if(type==='heart'){
      M(head,'sphere',b,[-rx*.24,ry*.14,faceZ],[rx*.44,ry*.60,.06],[0,0,.23]);
      M(head,'sphere',b,[rx*.24,ry*.14,faceZ],[rx*.44,ry*.60,.06],[0,0,-.23]);
      M(head,'cone',b,[0,-ry*.36,faceZ],[rx*.43,ry*.60,.07],[0,0,Math.PI]);
    }
    if(type==='owl'||type==='panda'||type==='mask')for(const side of [-1,1])M(head,'sphere',type==='panda'?ink:b,[side*ex,ey,faceZ-.012],[ew*1.85,eh*1.4,.045],[0,0,-side*.16]);
    const slanted=['angry','canine','long','cat','shark','bug'].includes(type),dots=['dot','frog','snout','trunk','tongue'].includes(type);
    for(const side of [-1,1]){
      if(type==='whiteeyes'){eye(head,rig,side*ex,ey,faceZ,ew,eh,0xf4f7f5,{dot:true});continue;}
      eye(head,rig,side*ex,ey,faceZ,ew*(dots?.7:1),eh*(dots?.66:1),dots?ink:(p.iris||c),{dot:dots,slant:slanted?-side*.17:0,sleepy:p.eyes==='sleepy',lid:a,pupil:ink});
      if(type==='angry'||type==='owl')M(head,'sphere',type==='owl'?b:a,[side*ex,ey+eh*.77,faceZ+.02],[ew*1.45,eh*.2,.045],[0,0,-side*.22]);
    }
    if(['beak','duck','toucan','plague'].includes(type)){
      const wide=type==='duck'?1.28:type==='toucan'?.75:.66,len=type==='toucan'?1.18:type==='plague'?1.42:.76;
      M(head,'sphere',c,[0,-ry*.30,rz*.91],[rx*wide,ry*.24,rz*len]);
      M(head,'sphere',p.palette[3],[0,-ry*.34,rz*(.99+len*.70)],[rx*.64*wide,.012,rz*.19]);
      if(type==='plague')M(head,'cone',b,[0,-ry*.34,rz*1.8],[rx*.3,rz*1.3,ry*.2],[Math.PI/2,0,0]);
      if(type==='toucan')M(head,'sphere',b,[0,-ry*.28,rz*1.64],[rx*.58,ry*.23,rz*.24]);
    }else if(type==='trunk'){
      T(head,[[0,-.02,rz*.7],[0,-ry*.8,rz*1.3],[0,-ry*1.8,rz*1.65],[0,-ry*2.0,rz*2.0]],[rx*.25,rx*.24,rx*.17,rx*.11],a,9,20);
      M(head,'sphere',ink,[0,-ry*2.0,rz*2.08],[rx*.09,rx*.06,.024]);
    }else if(type==='long'||type==='canine'||type==='snout'||type==='shark'){
      const muzzleColor=p.muzzleColor??(type==='long'?a:b),depth=type==='long'?rz*.8:type==='snout'?rz*.45:rz*.47;
      M(head,'sphere',muzzleColor,[0,-ry*.29,rz*.72],[rx*.56,ry*.35,depth]);
      M(head,'sphere',ink,[0,-ry*.12,rz*.74+depth],[rx*.18,ry*.12,.04]);
      if(type==='snout')for(const side of [-1,1])M(head,'sphere',ink,[side*rx*.16,-ry*.29,rz*.76+depth],[rx*.07,ry*.09,.014]);
      if(type==='shark')for(const side of [-1,1])for(let i=0;i<3;i++)M(head,'cone',0xfff7e7,[side*rx*(.12+i*.14),-ry*.52,rz*1.04],[rx*.09,ry*.24,.035],[0,0,Math.PI]);
    }else if(type==='cat'||type==='cute'||type==='flat'||type==='panda'||type==='dot'){
      if(type==='cat')for(const side of [-1,1])M(head,'sphere',b,[side*rx*.16,-ry*.32,faceZ],[rx*.23,ry*.2,.06]);
      M(head,'sphere',ink,[0,-ry*.24,faceZ+.04],[rx*.075,ry*.06,.025]);
      T(head,[[-rx*.13,-ry*.42,faceZ],[0,-ry*.46,faceZ+.02],[rx*.13,-ry*.42,faceZ]],[.007,.009,.007],ink,5,7);
    }else if(['toothy','grin','tongue','skull','bug'].includes(type)){
      M(head,'sphere',ink,[0,-ry*.37,faceZ],[rx*.50,ry*.25,.052]);
      if(type==='tongue')M(head,'sphere',0xeaa39b,[0,-ry*.66,rz*.98],[rx*.19,ry*.45,.045]);
      else if(type==='grin'){
        M(head,'sphere',b,[0,-ry*.38,faceZ+.05],[rx*.49,ry*.20,.016]);
        for(let i=-3;i<=3;i++)M(head,'cube',ink,[i*rx*.115,-ry*.38,faceZ+.069],[.011,ry*.34,.007],[0,0,-i*.03]);
      }else for(const side of [-1,1])for(let i=0;i<2;i++)M(head,'cone',b,[side*rx*(.18+i*.18),-ry*.40,faceZ+.06],[rx*.09,ry*.22,.028],[0,0,Math.PI]);
    }
  }
  function ears(head,rig,p,d){
    const type=p.ears;if(!type||type==='none')return;
    const [a,b,c,ink]=p.palette,[rx,ry,rz]=d;
    for(const side of [-1,1]){
      const e=P(head,side*rx*.73,ry*.64,-rz*.15);rig.ears.push(e);e.rotation.z=-side*.17;
      if(['round','fan'].includes(type)){
        const s=type==='fan'?2.0:1;M(e,'sphere',a,[side*.07,.05,0],[rx*.43*s,ry*.43*s,.08]);M(e,'sphere',type==='fan'?b:c,[side*.075,.055,.067],[rx*.27*s,ry*.28*s,.027]);
      }else if(type==='antenna'){
        T(e,[[0,0,0],[side*.12,.34,-.04],[side*.18,.55,.04]],[.025,.022,.012],ink,6,10);M(e,'sphere',c,[side*.18,.55,.04],[.055,.055,.055]);
      }else if(type==='drop'){
        L(e,a,[side*.08,0,0],[rx*.43,ry*1.8,.09],[0,0,side*2.4]);L(e,b,[side*.08,-.05,.06],[rx*.25,ry*1.45,.02],[0,0,side*2.4]);
      }else if(type==='fin'){
        L(e,c,[0,0,0],[rx*.53,ry*1.43,.045],[.13,0,-side*.5]);L(e,b,[0,.06,.024],[rx*.22,ry*1.1,.018],[.13,0,-side*.5]);
      }else{
        const long=['rabbit','long','jackal'].includes(type),leaf=type==='leaf';const len=ry*(long?2.25:type==='small'?.8:type==='bat'?1.62:1.48),width=rx*(type==='bat'?.69:long?.42:.54);
        L(e,leaf?c:a,[0,0,0],[width,len,.075],[0,0,-side*(type==='bat'?.29:.06)]);
        L(e,leaf?b:type==='jackal'?ink:b,[0,.06,.061],[width*.55,len*.75,.016],[0,0,-side*(type==='bat'?.29:.06)]);
      }
    }
  }
  function horns(head,rig,p,d){
    const type=p.horns;if(!type)return;const [a,b,c,ink]=p.palette,[rx,ry,rz]=d;
    if(type==='antenna'){ears(head,rig,{...p,ears:'antenna'},d);return;}
    if(['single','crystal','bolt'].includes(type)){
      const color=type==='single'?c:b;M(head,'cone',color,[0,ry*1.8,rz*.0],[rx*.20,ry*1.8,rx*.16],[.1,0,0]);
      if(type==='bolt')L(head,c,[0,ry*.7,.06],[rx*.32,ry*1.6,.055],[0,0,-.15]);return;
    }
    for(const side of [-1,1]){
      if(type==='ram'){
        T(head,[[side*rx*.74,ry*.48,0],[side*rx*1.35,ry*.52,-.1],[side*rx*1.53,ry*.1,.05],[side*rx*1.31,-ry*.26,.17],[side*rx*.98,-ry*.12,.2]],[rx*.24,rx*.25,rx*.21,rx*.13,.012],c,8,20);
        for(let j=0;j<3;j++)M(head,'ring',ink,[side*rx*(1.1+j*.14),ry*(.48-j*.11),0],[rx*.24,rx*.24,.04],[0,.45*side,0]);
      }else if(type==='antler'||type==='iceantler'){
        const col=type==='iceantler'?c:c;T(head,[[side*rx*.56,ry*.6,-.08],[side*rx*.85,ry*1.5,-.14],[side*rx*1.2,ry*2.4,-.16],[side*rx*1.7,ry*3.05,-.2]],[.085,.075,.045,.007],col,7,20);
        for(let i=0;i<3;i++)T(head,[[side*rx*(.8+i*.26),ry*(1.4+i*.6),-.14],[side*rx*(1.5+i*.3),ry*(1.7+i*.65),-.04],[side*rx*(1.7+i*.35),ry*(2.1+i*.65),.04]],[.047,.026,.003],col,6,12);
      }else if(type==='tusk'){
        T(head,[[side*rx*.59,-ry*.35,rz*.55],[side*rx*.8,-ry*.6,rz*1.1],[side*rx*.98,-ry*.33,rz*1.55],[side*rx*.9,ry*.08,rz*1.65]],[rx*.14,rx*.13,rx*.07,.003],b,7,16);
      }else if(type==='beetle'){
        T(head,[[side*rx*.56,ry*.36,0],[side*rx*.9,ry*1.35,.05],[side*rx*.65,ry*2.3,.2]],[rx*.17,rx*.13,.005],c,7,16);
        L(head,ink,[side*rx*.7,ry*.83,.03],[rx*.3,ry*.8,.09],[0,0,-side*.9]);
      }else if(type==='crescent'){
        T(head,[[side*rx*.57,ry*.3,-.03],[side*rx*1.2,ry*1.05,0],[side*rx*1.37,ry*1.85,.08],[side*rx*1.12,ry*2.25,.16]],[.10,.12,.065,.003],c,8,20);
      }else{
        const long=['long','curved','blade','rock'].includes(type),len=ry*(long?2.1:1.1),spread=type==='blade'?.45:.16;
        if(type==='blade'||type==='rock')L(head,type==='rock'?ink:c,[side*rx*.52,ry*.62,-.03],[rx*.30,len,.12],[.15,0,-side*spread]);
        else T(head,[[side*rx*.57,ry*.55,-.03],[side*rx*.78,ry*.55+len*.55,-.12],[side*rx*(type==='curved'?1.13:.85),ry*.55+len,-.03]],[rx*.16,rx*.12,.003],c,8,16);
      }
    }
  }
  function crest(head,rig,p,d){
    const type=p.crest;if(!type)return;const [a,b,c,ink]=p.palette,[rx,ry,rz]=d;
    if(type==='small'){M(head,'cone',c,[0,ry*1.18,-.02],[.06,.18,.06]);return;}
    if(type==='horn'){M(head,'cone',c,[0,ry*1.22,-.02],[rx*.24,ry*.67,rx*.24]);return;}
    if(type==='fin'){L(head,c,[0,ry*.72,-rz*.18],[rx*.36,ry*1.25,.055],[.12,0,-.08]);return;}
    if(type==='comb'){for(let i=0;i<3;i++)M(head,'sphere',c,[0,ry+.07+i*.025,(i-1)*.13],[.07,.14,.12]);M(head,'sphere',c,[0,-ry*.53,rz*.92],[.14,.15,.055]);return;}
    if(type==='clover'){for(let i=0;i<4;i++){const an=i*Math.PI/2;L(head,i%2?c:a,[0,ry*.7,-.02],[rx*.65,ry*1.5,.06],[0,0,an]);}return;}
    if(type==='loop'||type==='swirl'){
      T(head,[[0,ry*.7,0],[-rx*.35,ry*1.5,0],[rx*.13,ry*1.8,.03],[rx*.4,ry*1.35,.06],[0,ry*1.15,.07]],[.09,.10,.08,.05,.008],c,8,20);return;
    }
    if(type==='cloud'){for(let i=-2;i<=2;i++)M(head,'sphere',b,[i*rx*.30,ry*.86+Math.cos(i*.7)*.1,-.02],[rx*.38,ry*.38,.13]);return;}
    if(type==='water'){M(head,'sphere',c,[0,ry*1.32,-.02],[rx*.26,ry*.55,.10]);M(head,'cone',c,[0,ry*1.8,0],[rx*.2,ry*.48,.085]);return;}
    const count=['spikes','bristle','rock','crystal'].includes(type)?5:['fan','icefan','palm','petals'].includes(type)?7:3;
    for(let i=0;i<count;i++){
      const k=i-(count-1)/2,spread=type==='palm'?.5:type==='fan'||type==='icefan'?.27:.2;
      const length=ry*(type==='palm'?2.5:type==='ribbon'?2.4:1.6)*(1-Math.abs(k)*.07),x=k*rx*.19;
      if(type==='flame')T(head,[[x,ry*.72,-.06],[x+k*.04,ry*1.35,-.09],[x+k*.025,ry*.72+length,-.02]],[rx*.16,rx*.18,.002],emissive(c),6,12);
      else L(head,type==='bristle'?ink:type==='leaf'||type==='palm'?c:i%2?c:b,[x,ry*.72,-.04],[rx*(type==='palm'?.34:.23),length,.06],[type==='palm'?.25:0,0,-k*spread]);
    }
  }
  function makeHead(parent,rig,p,pos,d){
    const head=P(parent,...pos);rig.head=head;rig.headDims=d.slice();
    const headProfile=p.headColor?{...p,palette:[p.headColor,...p.palette.slice(1)]}:p;
    M(head,'sphere',headProfile.palette[0],[0,0,0],d);face(head,rig,headProfile,d);ears(head,rig,headProfile,d);horns(head,rig,headProfile,d);crest(head,rig,headProfile,d);
    return head;
  }
  function leg(parent,rig,p,x,y,z,length,side=1,front=1,thickness=.12){
    const g=P(parent,x,y,z);g.userData={side,front,length};rig.legs.push(g);const [a,b,c,ink]=p.palette;
    M(g,'sphere',a,[0,-length*.40,0],[thickness,length*.51,thickness*1.03]);
    M(g,'sphere',p.family==='horse'||p.family==='hoof'||p.family==='goat'||p.family==='cow'?ink:a,[0,-length,.05],[thickness*1.08,.09,thickness*1.45]);
    if(p.claws)for(let i=-1;i<=1;i++)M(g,'cone',b,[i*thickness*.58,-length-.01,thickness*1.37],[thickness*.23,p.claws==='long'?.16:.09,thickness*.21],[Math.PI/2,0,0]);
    return g;
  }
  function arm(parent,rig,p,x,y,z,length,side=1,thickness=.12){
    const g=P(parent,x,y,z);g.userData={side,length};rig.arms.push(g);
    M(g,'sphere',p.palette[0],[side*.025,-length*.43,0],[thickness,length*.52,thickness]);
    M(g,'sphere',p.palette[1],[side*.03,-length,.03],[thickness*1.1,thickness*.95,thickness*1.15]);
    if(p.claws)for(let i=-1;i<=1;i++)M(g,'cone',p.palette[3],[side*.03+i*thickness*.52,-length-.08,.08],[thickness*.2,.12,thickness*.21],[.2,0,Math.PI]);return g;
  }
  function mane(parent,p,pos=[0,1,0],size=1){
    const type=p.mane;if(!type)return;const [a,b,c,ink]=p.palette;
    if(type==='halo'){
      M(parent,'ring',emissive(c,.4),[pos[0],pos[1],pos[2]-.1],[size*.66,size*.70,.13]);
      for(let i=0;i<9;i++){const an=i*Math.PI*2/9;L(parent,emissive(c,.3),[Math.sin(an)*size*.55+pos[0],Math.cos(an)*size*.55+pos[1],pos[2]-.1],[.12*size,.36*size,.04],[0,0,-an]);}return;
    }
    for(let i=0;i<9;i++){
      const an=i*Math.PI*2/9,x=pos[0]+Math.sin(an)*size*.39,y=pos[1]+Math.cos(an)*size*.40,z=pos[2]-.08;
      if(type==='cloud')M(parent,'sphere',b,[x,y,z],[size*.21,size*.21,size*.20]);
      else if(type==='flame')L(parent,emissive(c,.3),[x,y,z],[size*.16,size*.51,.07],[0,0,-an]);
      else if(type==='ribbon')T(parent,[[x,y,z],[x*1.1,y-.35*size,z-.12],[x*.9,y-.8*size,z+.02]],[.12*size,.13*size,.01],b,7,14);
      else L(parent,type==='leaves'?c:type==='rock'?ink:type==='bolt'?c:b,[x,y,z],[size*.20,size*.49,.12],[0,0,-an]);
    }
  }
  function tail(parent,rig,p,pos=[0,.65,-.5],size=1){
    const type=p.tail;if(!type||type==='none')return;const [a,b,c,ink]=p.palette,g=P(parent,...pos);rig.tail=g;
    const tube=(points,radii,col=a)=>T(g,points.map(v=>v.map(n=>n*size)),radii.map(r=>r*size),col,8,22);
    if(['fan','fin','petal'].includes(type)){
      tube([[0,0,0],[0,.03,-.4]],[.15,.09]);
      for(const side of [-1,1])L(g,type==='petal'?c:a,[0,.04,-.35*size],[.28*size,.70*size,.04],[Math.PI/2,0,-side*.7]);
      if(type==='fan')for(let i=-1;i<=1;i++)L(g,c,[0,.04,-.26*size],[.17*size,.80*size,.045],[Math.PI/2,0,i*.33]);
    }else if(['fox','wolf','bushy','plush','cloud','smoke','plume'].includes(type)){
      const big=type==='plush'||type==='bushy',points=[[0,0,0],[0,.15,-.35],[0,.55,-.70],[0,.86,-.62]];
      tube(points,[.13,big?.27:.20,big?.38:.28,.035]);tube([[0,.43,-.64],[0,.70,-.69],[0,.90,-.58]],[big?.30:.23,.19,.008],type==='smoke'?ink:b);
      if(type==='cloud'||type==='smoke')for(let i=0;i<4;i++)M(g,'sphere',type==='smoke'?ink:b,[Math.sin(i*2)*.08,.27+i*.17,-.45-i*.07],[.21,.23,.21]);
    }else if(type==='triple'){
      for(let i=-1;i<=1;i++)tube([[0,0,0],[i*.18,.15,-.4],[i*.48,.55,-.68],[i*.52,.95,-.60]],[.11,.19,.21,.012],i===0?b:a);
    }else if(type==='curled'){
      tube([[0,0,0],[0,.25,-.35],[0,.68,-.4],[0,.94,-.1],[0,.74,.10],[0,.53,-.03]],[.13,.18,.19,.14,.10,.02]);
    }else if(type==='lightning'){
      const sh=new THREE.Shape();sh.moveTo(-.10,0);sh.lineTo(.05,.32);sh.lineTo(-.12,.49);sh.lineTo(.15,.87);sh.lineTo(.40,.87);sh.lineTo(.13,.55);sh.lineTo(.31,.37);sh.lineTo(.05,0);sh.closePath();
      M(g,new THREE.ExtrudeGeometry(sh,{depth:.10,bevelEnabled:false}),c,[0,0,-.1],[size,size,size],[0,.1,0]);
    }else if(type==='leaf'){
      tube([[0,0,0],[0,.12,-.35]],[.08,.05],c);for(let i=-1;i<=1;i++)L(g,c,[0,.12,-.28*size],[.20*size,.66*size,.055],[1.0,0,i*.5]);
    }else if(type==='heart'){
      tube([[0,0,0],[0,.3,-.4],[0,.6,-.42]],[.09,.10,.075]);
      for(const side of [-1,1])M(g,'sphere',c,[side*.13*size,.76*size,-.42*size],[.18*size,.19*size,.12*size]);
      M(g,'cone',c,[0,.57*size,-.42*size],[.25*size,.32*size,.12*size],[0,0,Math.PI]);
    }else if(type==='ribbons'||type==='ribbon'){
      for(let i=-1;i<=1;i++)tube([[0,0,0],[i*.13,.13,-.45],[i*.21,-.1,-1.0],[i*.35,.03,-1.4]],[.08,.1,.08,.006],i===0?b:c);
    }else if(type==='dragon'||type==='shark'||type==='lizard'||type==='armored'){
      tube([[0,0,0],[0,-.07,-.42],[0,-.10,-.95],[.12,.08,-1.5]],[.26,.24,.14,.008]);
      if(type==='shark')for(const side of [-1,1])L(g,c,[.1,.06,-1.3*size],[.18*size,.54*size,.04],[Math.PI/2,0,side*.95]);
      else for(let i=0;i<4;i++)M(g,type==='armored'?'ring':'cone',c,[0,(type==='armored'?0:.1)-i*.015,-(.23+i*.24)*size],type==='armored'?[.20-i*.027,.18-i*.02,.055]:[.10-i*.013,.23-i*.03,.11]);
    }else if(type==='flame'){
      tube([[0,0,0],[0,.10,-.35],[0,.42,-.58],[0,.80,-.48]],[.14,.22,.22,.008],c);
      for(let i=-1;i<=1;i++)T(g,[[i*.10,.30,-.43],[i*.13,.65,-.49],[i*.10,.98+Math.abs(i)*.06,-.40]],[.12,.13,.002],emissive(i===0?b:c,.5),7,14);
    }else{
      const len=type==='short'?.45:type==='stinger'?1.35:1.15;
      tube([[0,0,0],[0,.07,-len*.35],[.10,.38,-len*.72],[.02,.52,-len]],[type==='short'?.14:.085,.09,.07,.012]);
      if(type==='spade'||type==='blade')L(g,c,[.02,.43,-len*size],[.17,.38,.05],[.5,0,0]);
      if(type==='striped')for(let i=0;i<4;i++)M(g,'sphere',i%2?b:ink,[0,.1+i*.08,-.25-i*.18],[.10,.10,.12]);
    }
    return g;
  }
  function wings(parent,rig,p,pos=[0,1.1,0],size=1){
    const type=p.wings;if(!type||type==='none')return;const [a,b,c,ink]=p.palette;
    for(const side of [-1,1]){
      const w=P(parent,pos[0]+side*.26*size,pos[1],pos[2]);w.userData.side=side;rig.wings.push(w);
      if(['flipper','fin','leaf'].includes(type)){
        L(w,type==='leaf'?c:a,[0,0,0],[.23*size,.70*size,.10],[0,0,-side*1.97]);
        if(type==='fin')L(w,b,[side*.04,-.03,.04],[.12*size,.51*size,.025],[0,0,-side*1.97]);
      }else if(type==='feather'||type==='ribbons'){
        T(w,[[0,0,0],[side*.40*size,.13*size,0],[side*.96*size,.10*size,-.03]],[.13*size,.10*size,.035],a,7,14);
        for(let i=0;i<7;i++)L(w,i<3?a:b,[side*(.15+i*.135)*size,(.10-i*.025)*size,-.035],[.16*size,(.64+i*.035)*size,.065],[0,0,-side*(1.6+i*.105)]);
        for(let i=0;i<4;i++)L(w,c,[side*(.13+i*.16)*size,.08*size,.045],[.11*size,.36*size,.05],[0,0,-side*1.85]);
      }else if(type==='insect'||type==='butterfly'){
        const large=type==='butterfly';
        for(const upper of [1,-1]){
          const wing=M(w,'sphere',upper>0?b:c,[side*.52*size,upper*(large?.32:.18)*size,-.03],[large?.54*size:.56*size,large?.53*size:.25*size,.035],[0,0,side*(upper>0?.37:-.5)],{roughness:.36});
          if(large){M(w,'sphere',a,[side*.62*size,upper*.33*size,.012],[.25*size,.27*size,.015]);M(w,'sphere',ink,[side*.75*size,upper*.42*size,.031],[.12*size,.13*size,.01]);}
        }
      }else if(type==='ray'){
        L(w,a,[0,.02,0],[.52*size,1.35*size,.11],[.08,0,-side*Math.PI/2]);
        L(w,b,[0,-.01,.055],[.36*size,1.13*size,.025],[.08,0,-side*Math.PI/2]);
      }else if(type==='jet'){
        const s=new THREE.Shape();s.moveTo(0,0);s.lineTo(side*.95*size,.28*size);s.lineTo(side*1.48*size,-.26*size);s.lineTo(side*.48*size,-.18*size);s.closePath();
        M(w,new THREE.ExtrudeGeometry(s,{depth:.08,bevelEnabled:true,bevelSize:.025,bevelThickness:.025,bevelSegments:1}),b);
        L(w,c,[side*.12,.02,.09],[.18*size,1.03*size,.04],[0,0,-side*1.70]);
        M(w,'sphere',ink,[side*.37*size,-.12,-.12],[.22*size,.20*size,.50*size]);M(w,'sphere',emissive(c,.55),[side*.37*size,-.12,-.62*size],[.12*size,.12*size,.05]);
      }else{
        const s=new THREE.Shape(),coords=[[0,0],[side*.28,.34],[side*.88,.59],[side*1.34,.21],[side*1.08,-.04],[side*.89,-.30],[side*.66,-.15],[side*.39,-.38],[side*.12,-.16]];
        coords.forEach(([x,y],i)=>i?s.lineTo(x*size,y*size):s.moveTo(x*size,y*size));s.closePath();
        M(w,new THREE.ExtrudeGeometry(s,{depth:.035,bevelEnabled:false}),type==='armor'||type==='rock'?ink:c);
        T(w,coords.slice(0,4).map(([x,y])=>[x*size,y*size,.015]),[.10*size,.08*size,.06*size,.008],a,7,15);
        for(const [x,y] of [[.89,-.30],[.39,-.38]])T(w,[[side*.28*size,.34*size,.03],[side*x*size,y*size,.03]],[.04,.01],a,6,8);
        if(type==='armor'||type==='rock'||type==='blade')for(let i=0;i<3;i++)L(w,b,[side*(.32+i*.29)*size,.18*size,.05],[.13*size,.45*size,.06],[0,0,-side*1.7]);
      }
    }
  }
  return {M,P,T,L,eye,face,makeHead,ears,horns,crest,leg,arm,mane,tail,wings,emissive,material:K.mat,THREE};
}

function animal(h,root,r,p){
  const {M,P,T,makeHead,leg,tail,mane}=h,[a,b,c,ink]=p.palette,body=r.body,f=p.family;
  const tall=['horse','hoof','goat','cow','llama'].includes(f),rodent=['rodent','rabbit','mole','hedgehog','armadillo'].includes(f),lion=f==='lion',boar=f==='boar';
  const legLength=p.leg*(tall?1:rodent?.57:.76),bodyY=legLength+.29,bulk=p.bulk;
  const bodyR=[(rodent?.39:lion?.47:tall?.40:.39)*bulk,(rodent?.35:tall?.43:.36)*bulk,(rodent?.45:.65)*p.length*bulk];
  M(body,'sphere',a,[0,bodyY,0],bodyR);M(body,'sphere',b,[0,bodyY-.12,bodyR[2]*.4],[bodyR[0]*.69,bodyR[1]*.76,bodyR[2]*.64]);
  const neckLength=(f==='llama'?.73:tall?.47:rodent?.11:.25)*p.neck,neck=P(body,0,bodyY+.15,bodyR[2]*.61);r.neck=neck;
  M(neck,'sphere',a,[0,neckLength*.35,.03],[bodyR[0]*.70,neckLength*.69+.10,bodyR[0]*.74],[.18,0,0]);
  const headDims=[(rodent?.34:boar?.37:tall?.29:.33)*p.head,(rodent?.29:boar?.31:tall?.33:.30)*p.head,(rodent?.31:tall?.37:.34)*p.head];
  makeHead(neck,r,p,[0,neckLength,.08],headDims);
  if(p.mane)mane(neck,p,[0,neckLength*.55,.02],bodyR[0]*1.56);
  for(const side of [-1,1])for(const front of [1,-1])leg(root,r,p,side*bodyR[0]*.70,legLength+.15,front*bodyR[2]*.66,legLength,side,front,(tall?.105:rodent?.10:.13)*Math.sqrt(bulk));
  tail(body,r,p,[0,bodyY+.06,-bodyR[2]*.82],rodent?.80:1);
  if(p.wings)h.wings(body,r,p,[0,bodyY+.24,-.04],p.baseId==='frostallion'?1.20:.95);
  if(f==='mole')r.legs.slice(0,2).forEach(g=>g.scale.x=1.35);
  if(f==='hedgehog')for(let ring=0;ring<3;ring++)for(let i=0;i<7;i++){
    const an=(i/7)*Math.PI*1.65+Math.PI*.17,x=Math.cos(an)*bodyR[0]*.79,z=-.06-ring*.14,y=bodyY+.12+Math.sin(an)*bodyR[1]*.58;
    M(body,'cone',c,[x,y,z],[.13,.45,.13],[0,0,-Math.cos(an)*.6]);
  }
  if(f==='armadillo')for(let i=0;i<6;i++)M(body,'ring',c,[0,bodyY,-.36+i*.14],[bodyR[0]*1.04,bodyR[1]*1.08,.12]);
  if(f==='cow')for(const side of [-1,1])for(let i=0;i<3;i++)M(body,'sphere',ink,[side*bodyR[0]*.91,bodyY+.1-i*.06,(i-1)*.29],[.04,.18,.20]);
  if(boar)for(let i=0;i<7;i++)M(body,'cone',ink,[0,bodyY+bodyR[1]*.86,-.50+i*.15],[.09,.23,.10],[-.35,0,0]);
  if(rodent&&f==='rabbit'){for(const side of [-1,1])M(body,'sphere',a,[side*.3,bodyY-.12,-.23],[.20,.25,.27]);}
  r.metrics={bodyY,bodyR,headDims};return true;
}

function roundBiped(h,root,r,p){
  const {M,P,T,makeHead,leg,arm,tail,mane,wings}=h,[a,b,c,ink]=p.palette,f=p.family,bulk=p.bulk,body=r.body;
  const puff=f==='puff',round=f==='round',bird=f==='roundbird',penguin=f==='penguin',duck=f==='duck',seal=f==='seal';
  const bodyY=puff?.55:round?.64:penguin?.85:seal?.62:.76,bodyR=[(puff?.52:round?.49:penguin?.51:seal?.41:.37)*bulk,(puff?.54:round?.56:penguin?.65:seal?.54:.47)*bulk,(puff?.44:round?.43:penguin?.43:seal?.49:.34)*bulk];
  M(body,'sphere',a,[0,bodyY,0],bodyR);M(body,'sphere',b,[0,bodyY-.07,bodyR[2]*.80],[bodyR[0]*.72,bodyR[1]*.82,.10]);
  const dims=[(puff?.38:round?.38:penguin?.40:.36)*p.head,(puff?.29:round?.31:penguin?.35:.31)*p.head,(penguin?.34:.31)*p.head];
  const headY=puff?bodyY+.17:round?bodyY+.29:penguin?1.47:seal?bodyY+.49:1.24;
  makeHead(body,r,p,[0,headY,bodyR[2]*.28],dims);
  if(puff||p.prop?.includes('fleece'))for(let i=0;i<12;i++){const angle=i*Math.PI*2/12;M(body,'sphere',i%3?a:b,[Math.cos(angle)*bodyR[0]*.78,bodyY+Math.sin(angle)*bodyR[1]*.78,-.10],[.21,.21,.20]);}
  if(!seal){for(const side of [-1,1])leg(root,r,p,side*bodyR[0]*.53,puff?.17:round?.23:penguin?.24:.45,0,puff?.07:round?.13:penguin?.13:.34,side,1,penguin?.14:.105);}
  else {for(const side of [-1,1]){const foot=P(root,side*.31,.11,.16);foot.userData.side=side;M(foot,'sphere',a,[side*.08,0,.10],[.20,.08,.28]);r.legs.push(foot);}}
  if(p.wings)wings(body,r,p,[0,bodyY+.17,0],penguin?1.0:.77);
  else if(!puff){for(const side of [-1,1])arm(body,r,p,side*bodyR[0]*.89,bodyY+.22,.03,.37,side,.105);}
  if(p.mane)mane(body,p,[0,bodyY+.33,-.03],bodyR[0]*1.4);tail(body,r,p,[0,bodyY*.77,-bodyR[2]*.83],.75);
  r.metrics={bodyY,bodyR,headDims:dims};return true;
}

function birdFamily(h,root,r,p){
  const {M,P,T,makeHead,leg,wings,tail,mane}=h,[a,b,c,ink]=p.palette,f=p.family,body=r.body,ostrich=f==='ostrich',owl=f==='owl',phoenix=f==='phoenix',bat=f==='bat',floatingcat=f==='floatingcat';
  const bodyY=ostrich?1.05:owl?.71:bat?.96:1.0,bodyR=[(owl?.46:bat?.29:.42)*p.bulk,(owl?.54:bat?.40:.55)*p.bulk,(owl?.40:bat?.30:.39)*p.bulk];
  M(body,'sphere',a,[0,bodyY,0],bodyR);M(body,'sphere',b,[0,bodyY-.08,bodyR[2]*.77],[bodyR[0]*.76,bodyR[1]*.79,.10]);
  const neck=P(body,0,bodyY+.35,.11);r.neck=neck;
  const neckLength=ostrich?.55*p.neck:phoenix?.27:.12;
  if(ostrich)M(neck,'sphere',a,[0,neckLength*.38,0],[.17,neckLength*.77,.19]);
  const dims=[(bat?.34:owl?.37:.30)*p.head,(bat?.29:owl?.34:.29)*p.head,(bat?.28:.29)*p.head];
  makeHead(neck,r,p,[0,neckLength+.13,.08],dims);
  if(!bat&&!floatingcat){const length=ostrich?p.leg*.59:owl?.24:.56;for(const side of [-1,1]){
    const l=leg(root,r,p,side*.23,length+.15,.03,length,side,1,.085);for(let i=-1;i<=1;i++)M(l,'sphere',c,[i*.075,-length+.015,.12],[.048,.045,.18]);
  }}
  wings(body,r,p,[0,bodyY+.24,-.03],ostrich?.9:owl?.82:phoenix?1.30:bat?1.02:1.12);
  tail(body,r,p,[0,bodyY-.22,-bodyR[2]*.78],phoenix?1.27:.83);if(p.mane)mane(neck,p,[0,.1,0],.65);
  r.flight=bat||phoenix||p.float||f==='raptor';r.hoverHeight=r.flight?.16:0;r.metrics={bodyY,bodyR,headDims:dims};return true;
}

function frog(h,root,r,p){
  const {M,P,makeHead,leg}=h,[a,b,c]=p.palette,body=r.body;
  M(body,'sphere',a,[0,.52,0],[.58*p.bulk,.42,.48]);M(body,'sphere',b,[0,.42,.34],[.47,.28,.13]);
  makeHead(body,r,p,[0,.83,.23],[.57,.23,.38]);
  for(const side of [-1,1]){
    M(body,'sphere',c,[side*.46,.31,-.25],[.27,.22,.31]);
    leg(root,r,p,side*.43,.32,-.20,.20,side,-1,.15);leg(root,r,p,side*.33,.40,.34,.26,side,1,.085);
  }
  r.metrics={bodyY:.52,bodyR:[.6,.4,.5],headDims:[.57,.23,.38]};return true;
}

function elephant(h,root,r,p){
  const {M,P,T,makeHead,leg,tail}=h,[a,b,c]=p.palette,body=r.body,big=p.family==='mammoth',bulk=p.bulk;
  const by=big?1.20:.56,br=big?[.85*bulk,.89*bulk,1.05*bulk]:[.35*bulk,.38*bulk,.45*bulk];
  M(body,'sphere',a,[0,by,-.10],br);M(body,'sphere',b,[0,by-.11,br[2]*.59],[br[0]*.75,br[1]*.71,br[2]*.36]);
  makeHead(body,r,p,[0,by+br[1]*.37,br[2]*.61],big?[.60,.56,.55]:[.30,.31,.30]);
  for(const side of [-1,1])for(const front of [-1,1])leg(root,r,p,side*br[0]*.68,big?.94:.38,front*br[2]*.64,big?.80:.26,side,front,big?.24:.10);
  tail(body,r,p,[0,by,-br[2]],big?1:.55);r.metrics={bodyY:by,bodyR:br,headDims:big?[.6,.56,.55]:[.3,.31,.3]};return true;
}

function turtle(h,root,r,p){
  const {M,P,makeHead,leg,tail}=h,[a,b,c,ink]=p.palette,body=r.body,bulk=p.bulk;
  M(body,'sphere',a,[0,.59,0],[.58*bulk,.40,.69*bulk]);M(body,'sphere',b,[0,.42,.08],[.52*bulk,.25,.60*bulk]);
  const shell=p.shell||'plates';M(body,'sphere',shell==='helmet'?c:ink,[0,.80,-.12],[.65*bulk,.50,.79*bulk]);
  for(let i=0;i<7;i++){const an=i*Math.PI*2/7;M(body,'ico',shell==='helmet'?a:c,[Math.cos(an)*.46*bulk,.82+Math.sin(an)*.08,Math.sin(an)*.53*bulk-.12],[.28,.18,.31]);}
  if(shell==='spikes'||shell==='volcano')for(let i=0;i<7;i++){const an=i*Math.PI*2/7;M(body,'cone',b,[Math.cos(an)*.43*bulk,1.12,Math.sin(an)*.46*bulk-.12],[.14,.47,.14],[Math.sin(an)*.25,0,-Math.cos(an)*.25]);}
  if(shell==='volcano'){M(body,'cone',c,[0,1.29,-.19],[.37,.45,.37]);M(body,'sphere',h.emissive(c,.8),[0,1.49,-.19],[.24,.065,.24]);}
  makeHead(body,r,p,[0,.72,.65*bulk],[.31*p.head,.30*p.head,.35*p.head]);
  for(const side of [-1,1])for(const front of [-1,1])leg(root,r,p,side*.44*bulk,.42,front*.49*bulk,.28,side,front,.15);
  tail(body,r,p,[0,.5,-.68*bulk],.75);r.metrics={bodyY:.6,bodyR:[.6*bulk,.5,.7*bulk],headDims:[.31,.3,.35]};return true;
}

function aquatic(h,root,r,p){
  const {M,P,T,makeHead,wings,tail}=h,[a,b,c]=p.palette,f=p.family,body=r.body,whale=f==='whale',ray=f==='ray',shark=f==='shark';
  const br=ray?[.35*p.bulk,.20,.61*p.length]:whale?[.62*p.bulk,.61*p.bulk,1.05*p.length]:[.39*p.bulk,.42*p.bulk,.71*p.length];
  const by=whale?.87:ray?.9:.73;M(body,'sphere',a,[0,by,0],br);M(body,'sphere',b,[0,by-br[1]*.56,.13],[br[0]*.85,br[1]*.49,br[2]*.84]);
  if(ray){const head=P(body,0,by,.34);r.head=head;r.headDims=[.28,.17,.30];h.face(head,r,p,[.28,.17,.30]);h.ears(head,r,p,[.28,.17,.30]);h.horns(head,r,p,[.28,.17,.30]);}
  else makeHead(body,r,p,[0,by+.08,br[2]*.64],[br[0]*.95,br[1]*.83,.37]);
  wings(body,r,{...p,wings:p.wings||'fin'},[0,by-.02,0],ray?1.1:whale?.95:.79);tail(body,r,p,[0,by,-br[2]*.79],whale?1.12:.92);
  if(!ray)LateralFin();
  function LateralFin(){h.L(body,c,[0,by+br[1]*.65,-.15],[.25,whale?.45:.59,.06],[0,Math.PI/2,0]);}
  r.flight=true;r.aquatic=true;r.hoverHeight=.08;r.metrics={bodyY:by,bodyR:br,headDims:r.headDims};return true;
}

function serpent(h,root,r,p){
  const {M,P,T,makeHead,wings}=h,[a,b,c,ink]=p.palette,body=r.body,eel=p.family==='eel',size=p.bulk,len=p.length;
  const pelvis=P(body,0,.43,-.10);r.tail=pelvis;
  T(pelvis,[[0,0,0],[0,-.07,-.46*len],[.28,-.11,-.94*len],[.50,.02,-1.34*len],[.32,.14,-1.73*len]],[.33*size,.29*size,.22*size,.13*size,.005],a,10,28);
  for(let i=0;i<4;i++)M(pelvis,'sphere',b,[.02+i*.05,-.13,-.16-i*.22],[.25-i*.03,.13,.18]);
  const neck=P(body,0,.47,.03);r.neck=neck;
  T(neck,[[0,0,0],[0,.31,.10],[0,.73,.05],[0,1.15,.17]],[.32*size,.29*size,.22*size,.22*size],a,10,26);
  T(neck,[[0,.04,.21],[0,.40,.31],[0,.78,.25],[0,1.15,.36]],[.17,.17,.13,.13],b,8,22);
  makeHead(neck,r,p,[0,1.26,.24],[.32*p.head*size,.28*p.head*size,.38*p.head*size]);
  for(let i=0;i<5;i++)h.L(neck,c,[0,.16+i*.20,-.21],[.17,.35,.04],[0,Math.PI/2,0]);
  if(p.wings)wings(neck,r,p,[0,.72,-.02],.66);
  const tip=P(pelvis,.32,.14,-1.68*len);r.tailSegments.push(tip);for(const side of [-1,1])h.L(tip,c,[0,0,0],[.18,.6,.05],[.6,0,-side*.85]);
  r.slither=true;r.flight=!!p.float;r.metrics={bodyY:.8,bodyR:[.42,.8,1.5*len],headDims:r.headDims};return true;
}

function longDragon(h,root,r,p){
  const {M,P,T,makeHead,leg,arm,tail,wings,mane}=h,[a,b,c,ink]=p.palette,body=r.body,f=p.family,kaiju=f==='kaiju',sauropod=f==='sauropod',wyvern=f==='wyvern',gryphon=f==='gryphon',jet=f==='jetdragon';
  const bulk=p.bulk,by=kaiju?.94:sauropod?.92:jet?1.02:.94,br=[(kaiju?.61:sauropod?.56:.48)*bulk,(kaiju?.69:sauropod?.52:.52)*bulk,(kaiju?.46:sauropod?.82:jet?.82:.65)*p.length];
  M(body,'sphere',a,[0,by,0],br);M(body,'sphere',b,[0,by-.08,br[2]*.66],[br[0]*.71,br[1]*.89,br[2]*.37]);
  const ny=by+br[1]*.36,nz=br[2]*.50,neck=P(body,0,ny,nz);r.neck=neck;
  const nl=(sauropod?.82:kaiju?.53:gryphon?.24:jet?.28:.5)*p.neck;
  M(neck,'sphere',a,[0,nl*.38,.04],[br[0]*.63,nl*.72+.10,br[0]*.61],[.15,0,0]);
  M(neck,'sphere',b,[0,nl*.35,br[0]*.50],[br[0]*.45,nl*.58,.065]);
  makeHead(neck,r,p,[0,nl+.1,.17],[(jet?.34:kaiju?.40:.36)*p.head,(jet?.25:kaiju?.36:.32)*p.head,(jet?.56:.40)*p.head]);
  if(p.mane)mane(neck,p,[0,nl*.5,0],.67);
  if(kaiju){for(const side of [-1,1]){leg(root,r,p,side*.40*bulk,.55,-.08,.41,side,-1,.21);arm(body,r,p,side*.52*bulk,1.17,.22,.36,side,.13);}}
  else for(const side of [-1,1])for(const front of [-1,1])leg(root,r,p,side*br[0]*.74,.69,front*br[2]*.63,.55,side,front,(sauropod?.19:.14)*Math.sqrt(bulk));
  tail(body,r,p,[0,by-.10,-br[2]*.80],sauropod?1.14:jet?1.21:1.06);
  if(p.wings)wings(body,r,p,[0,by+.33,-.05],jet?1.27:gryphon?1.16:1.11);
  if(jet){for(const side of [-1,1]){M(body,'sphere',c,[side*.41,by+.15,-.29],[.25,.33,.42]);M(body,'sphere',h.emissive(c,.45),[side*.41,by+.15,-.63],[.14,.18,.06]);}}
  r.flight=wyvern||jet||p.float||gryphon;r.hoverHeight=r.flight?.10:0;r.metrics={bodyY:by,bodyR:br,headDims:r.headDims};return true;
}

function monkey(h,root,r,p){
  const {M,P,makeHead,leg,arm,tail}=h,[a,b,c]=p.palette,body=r.body;
  M(body,'sphere',a,[0,.67,0],[.31*p.bulk,.41,.29]);M(body,'sphere',b,[0,.63,.22],[.23,.30,.08]);
  makeHead(body,r,p,[0,1.16,.10],[.35*p.head,.31*p.head,.30]);
  for(const side of [-1,1]){leg(root,r,p,side*.19,.44,0,.33,side,1,.09);arm(body,r,p,side*.31,.94,0,.51,side,.10);}
  tail(body,r,p,[0,.65,-.28],1.0);r.metrics={bodyY:.67,bodyR:[.31,.41,.29],headDims:r.headDims};return true;
}

function ghost(h,root,r,p){
  const {M,P,T,makeHead,arm,tail}=h,[a,b,c,ink]=p.palette,body=r.body;
  const by=.88,br=[.34*p.bulk,.42,.29];M(body,'sphere',a,[0,by,0],br);
  T(body,[[0,.76,0],[0,.49,-.05],[.10,.24,-.10],[.20,.30,-.12]],[.29,.22,.08,.002],a,10,23);
  makeHead(body,r,p,[0,1.36,.07],[.39*p.head,.35*p.head,.32*p.head]);
  for(const side of [-1,1])arm(body,r,p,side*.32,1.0,.01,.35,side,.10);
  tail(body,r,p,[0,.56,-.19],.62);r.flight=true;r.hoverHeight=.12;r.metrics={bodyY:by,bodyR:br,headDims:r.headDims};return true;
}

// A few silhouettes depend on large costume masses rather than on anatomy.
// Keep these explicit so the legendary units remain recognizable at game scale.
function signatureStudy(h,root,r,p){
  const {M,T,L}=h,[a,b,c,ink]=p.palette,body=r.body,head=r.head,d=r.headDims||[.33,.32,.30],m=r.metrics||{bodyY:.8,bodyR:[.4,.5,.4]},br=m.bodyR,by=m.bodyY;
  r.handledProps??=new Set();
  if(p.baseId==='mammorest'){
    r.handledProps.add('leafcape');
    M(body,'sphere',c,[0,by+br[1]*.49,-br[2]*.13],[br[0]*1.04,br[1]*.60,br[2]*.98]);
    for(let row=0;row<2;row++)for(let i=0;i<10;i++){
      const an=i*Math.PI/5+(row?.17:0),x=Math.sin(an)*br[0]*(row?.97:.83),z=Math.cos(an)*br[2]*(row?.89:.70)-.08;
      L(body,c,[x,by+br[1]*(row?.66:.94),z],[br[0]*(row?.28:.35),br[1]*(row?1.0:.85),.085],[.09,an,Math.PI]);
    }
    for(let i=-2;i<=2;i++)L(head,c,[i*d[0]*.30,d[1]*.86,-.08],[d[0]*.30,d[1]*1.12,.06],[.22,0,Math.PI-i*.10]);
  }
  if(p.baseId==='selyne'||p.baseId==='bellanoir'){
    const bell=p.baseId==='bellanoir',dark=bell?0x283141:0x424a60;
    // The torso and gown are dark; hands and the expressive face stay pale.
    for(const child of body.children)if(child.isMesh&&child.material.color){
      const col=child.material.color.getHex();if(col===a||col===b)child.material=h.material(dark);
    }
    r.handledProps.add('robe');
    const skirtTop=bell?.23:.22,skirtBottom=bell?.70:.43,skirtHeight=bell?1.15:.92,cy=by-.40;
    M(body,new THREE.CylinderGeometry(skirtTop,skirtBottom,skirtHeight,18),dark,[0,cy,0]);
    for(let i=0;i<10;i++){
      const an=i*Math.PI/5,x=Math.sin(an)*skirtBottom*.74,z=Math.cos(an)*skirtBottom*.74;
      L(body,i%2?dark:ink,[x,cy+.08,z],[bell?.24:.16,skirtHeight*.62,.04],[0,an,Math.PI]);
      if(bell)L(body,c,[Math.sin(an)*skirtBottom*.98,cy-skirtHeight*.43,Math.cos(an)*skirtBottom*.98],[.15,.22,.025],[0,an,Math.PI]);
    }
    if(!bell){
      r.handledProps.add('moon');
      const sh=new THREE.Shape();sh.moveTo(-.61,.65);sh.bezierCurveTo(-.65,-.14,-.35,-.39,0,-.42);sh.bezierCurveTo(.35,-.39,.65,-.14,.61,.65);sh.bezierCurveTo(.46,.18,.25,.02,0,.02);sh.bezierCurveTo(-.25,.02,-.46,.18,-.61,.65);sh.closePath();
      M(head,new THREE.ExtrudeGeometry(sh,{depth:.075,bevelEnabled:true,bevelSize:.015,bevelThickness:.014,bevelSegments:1}),c,[0,.35,-.05]);
      for(const side of[-1,1])L(head,dark,[side*d[0]*.64,d[1]*.42,-.09],[.16,.52,.075],[0,0,-side*.20]);
      M(head,'sphere',0xa8d3e7,[0,d[1]*.80,-.07],[.23,.18,.16]);
    }else{
      M(head,'sphere',b,[.04,-.03,d[2]*.82],[d[0]*.72,d[1]*.82,.038]);
      // One eye is partly hidden under the swept hair, as in the portrait.
      if(r.eyes[0])r.eyes[0].visible=false;
      M(head,'sphere',c,[-d[0]*.49,.10,d[2]*.48],[d[0]*.73,d[1]*.98,.12],[0,0,-.23]);
      for(let i=0;i<4;i++)L(head,i%2?c:b,[.01+i*.05,d[1]*.65,-.02],[.11,.65-i*.07,.045],[0,0,-.62-i*.12]);
      for(const side of[-1,1])L(head,dark,[side*d[0]*.75,.10,-.08],[.11,.61,.06],[0,0,-side*.52]);
      T(head,[[-.17,-.17,.24],[-.11,-.31,.21],[-.02,-.27,.16]],[.07,.09,.01],c,7,12);
    }
  }
}

// Additional details are attached directly to a static parent, so they batch with
// its anatomy. Only wings, limbs, head, ears, eyes and tail allocate draw groups.
function adorn(h,root,r,p){
  const {M,P,T,L}=h,[a,b,c,ink]=p.palette,head=r.head||r.body,d=r.headDims||r.metrics?.headDims||[.34,.31,.30],body=r.body,m=r.metrics||{bodyY:.8,bodyR:[.4,.5,.4]},br=m.bodyR||[.4,.5,.4],by=m.bodyY||.8;
  const props=(p.prop||'').split(',').filter(Boolean),handled=r.handledProps||new Set();
  const mark=(color,pos,size)=>M(body,'sphere',color,pos,size);
  for(const prop of props){if(handled.has(prop))continue;
    if(['ruff','beard','mustache'].includes(prop)){
      const beard=prop==='beard';for(let i=-2;i<=2;i++){const x=i*d[0]*.29,y=beard?-d[1]*.62:-d[1]*.35,z=d[2]*(prop==='ruff'?.35:1.0);M(head,'sphere',b,[x,y-Math.cos(i*.6)*(beard?.16:.04),z],[d[0]*.31,beard?d[1]*.63:d[1]*.23,.10]);}
      if(prop==='mustache')for(const side of [-1,1])T(head,[[0,-d[1]*.3,d[2]],[side*d[0]*.45,-d[1]*.43,d[2]*1.06],[side*d[0]*.85,-d[1]*.10,d[2]*.95]],[.06,.07,.003],b,7,12);
    }else if(['collar','goldcollar','beads','bamboo'].includes(prop)){
      if(prop==='bamboo'){M(head,'cylinder',c,[0,-d[1]*.46,d[2]*1.14],[.04,d[0]*2.3,.04],[0,0,Math.PI/2]);for(let i=-2;i<=2;i++)M(head,'cylinder',ink,[i*d[0]*.36,-d[1]*.46,d[2]*1.14],[.045,.018,.045],[0,0,Math.PI/2]);}
      else if(prop==='beads')for(let i=-3;i<=3;i++)M(head,'sphere',b,[i*d[0]*.23,-d[1]*.83,d[2]*.15],[.09,.09,.09]);
      else M(head,'ring',prop==='goldcollar'?c:b,[0,-d[1]*.78,0],[d[0]*1.05,.11,d[2]*1.05],[Math.PI/2,0,0]);
    }else if(['witch','hat','widehat','strawhat','samurai','naval','chef','cap','leafhat','hood'].includes(prop)){
      if(prop==='hood'){M(head,'sphere',ink,[0,.06,-.05],[d[0]*1.15,d[1]*1.14,d[2]*.87]);L(head,c,[0,d[1]*.57,-.04],[d[0]*.75,d[1]*1.6,.07]);}
      else if(prop==='chef'){for(let i=-1;i<=1;i++)M(head,'sphere',b,[i*d[0]*.50,d[1]*1.43,-.03],[d[0]*.57,d[1]*.55,d[2]*.79]);M(head,'cylinder',b,[0,d[1]*.97,0],[d[0]*.79,d[1]*.46,d[2]*.80]);}
      else if(prop==='naval'){
        const sh=new THREE.Shape();[[-.65,.04],[-.48,.53],[-.34,.62],[0,.25],[.34,.62],[.48,.53],[.65,.04]].forEach(([x,y],i)=>i?sh.lineTo(x,y):sh.moveTo(x,y));sh.closePath();M(head,new THREE.ExtrudeGeometry(sh,{depth:.16,bevelEnabled:true,bevelSize:.025,bevelThickness:.02,bevelSegments:1}),a,[0,d[1]*.40,-.06]);T(head,[[-.60,.08,.12],[-.45,.50,.12],[-.34,.56,.12],[0,.20,.12],[.34,.56,.12],[.45,.5,.12],[.6,.08,.12]],[.025,.025,.025,.025,.025,.025,.025],c,6,20).position.y=d[1]*.40;
      }else{
        const wide=prop==='widehat'?2.5:prop==='samurai'?2.4:prop==='strawhat'?2.1:prop==='cap'?1.2:1.75,col=prop==='strawhat'||prop==='samurai'?c:prop==='leafhat'?c:ink;
        M(head,'cylinder',col,[0,d[1]*.83,0],[d[0]*wide,.065,d[2]*wide]);
        if(prop==='witch'){M(head,'cone',a,[-.05,d[1]*1.93,-.03],[d[0]*1.1,d[1]*2.25,d[2]*1.02],[0,0,.15]);L(head,c,[.12,d[1]*1.2,.05],[.15,.37,.04],[0,0,-.9]);}
        else M(head,'cone',prop==='widehat'?b:col,[0,d[1]*1.19,0],[d[0]*wide*.84,d[1]*.65,d[2]*wide*.84]);
        if(prop==='samurai'||prop==='strawhat')for(let i=0;i<10;i++){const an=i*Math.PI/5;T(head,[[0,d[1]*1.5,0],[Math.sin(an)*d[0]*wide,d[1]*.85,Math.cos(an)*d[2]*wide]],[.008,.009],b,4,5);}
      }
    }else if(['longhair','coat','robe','skirt','leafskirt'].includes(prop)){
      if(prop==='longhair')for(const side of [-1,1])for(let i=0;i<3;i++)T(head,[[side*d[0]*(.6+i*.1),d[1]*.62,-.08-i*.08],[side*d[0]*1.04,-d[1]*.40,-.09-i*.05],[side*d[0]*(.9+i*.08),-d[1]*1.65,.02-i*.04]],[d[0]*.24,d[0]*.26,.02],i%2?a:c,7,19);
      else if(prop==='leafskirt')for(let i=0;i<8;i++){const an=i*Math.PI/4;L(body,i%2?c:a,[Math.sin(an)*br[0]*.68,by-.08,Math.cos(an)*br[2]*.66],[.23,.68,.055],[0,an,Math.PI]);}
      else {M(body,'taper',prop==='robe'?a:prop==='coat'?ink:c,[0,by-.22,0],[br[0]*1.15,.67,br[2]*1.18]);if(prop==='robe')for(let i=0;i<5;i++)L(body,b,[(i-2)*br[0]*.27,by-.12,br[2]*.90],[.075,.52,.024],[0,0,Math.PI]);}
    }else if(['flower','flowers','rose','bud','clover','petals'].includes(prop)){
      if(prop==='bud'){M(head,'sphere',c,[0,.09,-.05],[d[0]*1.22,d[1]*1.31,d[2]*.89]);L(head,a,[0,d[1]*1.05,-.08],[d[0]*.68,d[1]*1.8,.05],[0,0,.35]);}
      else {
        const two=prop==='flowers',big=prop==='rose',positions=two?[[-d[0]*.77,d[1]*.47,d[2]*.14],[d[0]*.77,d[1]*.47,d[2]*.14]]:[[0,d[1]*.97,-.04]];
        for(const pos of positions){for(let i=0;i<6;i++){const an=i*Math.PI/3;M(head,'sphere',i%2?c:big?c:b,[pos[0]+Math.sin(an)*(big?.28:.18),pos[1]+Math.cos(an)*(big?.19:.12),pos[2]],[big?.29:.15,big?.25:.13,.11],[0,0,-an]);}M(head,'sphere',big?a:c,[pos[0],pos[1],pos[2]+.08],[big?.18:.11,big?.17:.10,.07]);}
      }
    }else if(prop==='mushroom'){
      M(head,'sphere',c,[0,d[1]*.95,-.02],[d[0]*2.1,d[1]*.48,d[2]*1.9]);M(head,'cylinder',b,[0,d[1]*.82,-.02],[d[0]*1.93,.07,d[2]*1.74]);
      for(let i=0;i<6;i++){const an=i*Math.PI/3;M(head,'sphere',b,[Math.sin(an)*d[0]*1.32,d[1]*1.26,Math.cos(an)*d[2]*1.15],[.13,.03,.11]);}
    }else if(prop==='swirl'){
      T(head,[[0,d[1]*.72,0],[-d[0]*.35,d[1]*1.26,.03],[-d[0]*.10,d[1]*1.65,.04],[d[0]*.35,d[1]*1.48,.07],[d[0]*.28,d[1]*1.08,.10],[0,d[1]*1.12,.12]],[.10,.12,.12,.10,.07,.006],b,8,22);
    }else if(prop==='volcano'){
      M(body,'cone',ink,[0,by+br[1]*.72,-br[2]*.35],[br[0]*.64,.56,br[0]*.59]);
      M(body,'ring',a,[0,by+br[1]*.72+.21,-br[2]*.35],[br[0]*.27,br[0]*.27,.13],[Math.PI/2,0,0]);
      M(body,'sphere',h.emissive(c,.6),[0,by+br[1]*.72+.22,-br[2]*.35],[br[0]*.25,.045,br[0]*.23]);
      for(let i=-1;i<=1;i++)T(body,[[i*.06,by+br[1]*.72+.24,-br[2]*.35],[i*.09,by+br[1]*.72+.48,-br[2]*.38],[i*.10,by+br[1]*.72+.70,-br[2]*.30]],[.065,.08,.002],h.emissive(c,.4),6,12);
    }else if(prop==='crown'){
      M(head,'ring',c,[0,d[1]*1.02,0],[d[0]*.72,.07,d[2]*.7],[Math.PI/2,0,0]);for(let i=-1;i<=1;i++)M(head,'cone',c,[i*d[0]*.61,d[1]*1.62,.06],[.055,d[1]*1.24,.055]);
    }else if(prop==='gem'){
      M(head,new THREE.OctahedronGeometry(1),c,[0,d[1]*.57,d[2]*.88],[.10,.14,.045]);
    }else if(prop==='headdress'){
      for(const side of [-1,1]){L(head,ink,[side*d[0]*.67,d[1]*.63,-.02],[d[0]*.50,d[1]*2.0,.10],[0,0,side*.4]);for(let i=0;i<4;i++)M(head,'cube',c,[side*d[0]*1.01,d[1]*.25-i*.13,.03],[.16,.04,.09]);}M(head,'ring',c,[0,d[1]*.48,0],[d[0]*1.05,.06,d[2]*1.04],[Math.PI/2,0,0]);
    }else if(prop==='bush'||prop==='leafcape'){
      for(let i=0;i<9;i++){const an=i*Math.PI*2/9;const x=Math.sin(an)*br[0]*.70,z=Math.cos(an)*br[2]*.77;L(body,c,[x,by+br[1]*.74,z],[br[0]*.48,br[1]*1.22,.075],[Math.cos(an)*.6,an,Math.PI*.84]);}
    }else if(prop==='berries'){
      for(let i=0;i<7;i++){const an=i*Math.PI*2/7;M(body,'sphere',0xd55a6b,[Math.sin(an)*br[0]*.86,by+br[1]*.68,Math.cos(an)*br[2]*.78],[.10,.10,.10]);}
    }else if(prop==='scarf'||prop==='ribbon'){
      M(head,'ring',c,[0,-d[1]*.74,0],[d[0]*1.02,.12,d[2]*1.02],[Math.PI/2,0,0]);for(const side of [-1,1])L(body,c,[side*.12,by+.19,-br[2]*.49],[.13,.7,.04],[.45,0,side*.35]);
    }else if(prop==='bow'){
      for(const side of [-1,1])M(head,'sphere',c,[side*.13,d[1]*.84,d[2]*.30],[.19,.12,.08],[0,0,-side*.4]);M(head,'sphere',c,[0,d[1]*.83,d[2]*.39],[.07,.08,.06]);
    }else if(prop==='heart'){
      for(const side of [-1,1])M(body,'sphere',c,[side*.10,by+.15,br[2]*.91],[.14,.14,.04]);M(body,'cone',c,[0,by-.02,br[2]*.91],[.22,.25,.04],[0,0,Math.PI]);
    }else if(prop==='armor'||prop==='helmet'||prop==='mask'){
      if(prop==='armor'){M(body,'ico',ink,[0,by+.13,br[2]*.75],[br[0]*.83,br[1]*.68,.18]);for(const side of [-1,1]){M(body,'ico',c,[side*br[0]*.97,by+br[1]*.42,0],[br[0]*.40,.21,.27]);L(body,b,[side*br[0]*.72,by+.15,br[2]*.88],[.11,.35,.035],[0,0,side*.55]);}}
      else if(prop==='helmet'){M(head,'sphere',ink,[0,d[1]*.33,-.07],[d[0]*1.09,d[1]*.91,d[2]*.94]);L(head,c,[0,d[1]*.50,d[2]*.78],[d[0]*.45,d[1]*1.3,.06],[0,0,0]);}
      else for(const side of [-1,1])L(head,c,[side*d[0]*.11,-d[1]*.06,d[2]*.92],[d[0]*.45,d[1]*.83,.035],[0,0,-side*.67]);
    }else if(['sword','spear','scythe','axe','shield'].includes(prop)){
      const host=r.arms[0]||body,x=host===body?-br[0]-.16:-.02,y=host===body?by-.2:-(host.userData.length||.5),z=.16;
      if(prop==='shield'){M(host,'ico',c,[x,y+.12,z+.10],[.32,.45,.10]);M(host,'ico',ink,[x,y+.12,z+.21],[.25,.36,.025]);}
      else {
        M(host,'cylinder',ink,[x,y+.26,z],[.026,1.05,.026]);
        if(prop==='spear'){M(host,'cone',c,[x,y+.96,z],[.12,.40,.05]);M(host,'sphere',c,[x,y+.64,z],[.06,.08,.06]);}
        else if(prop==='axe'){M(host,'cube',c,[x+.12,y+.68,z],[.42,.35,.09],[0,0,-.18]);M(host,'cone',b,[x+.36,y+.69,z],[.19,.36,.06],[0,0,-Math.PI/2]);}
        else if(prop==='scythe'){T(host,[[x,y+.78,z],[x+.30,y+.92,z],[x+.64,y+.80,z],[x+.80,y+.48,z]],[.10,.12,.08,.002],c,7,17);}
        else{M(host,'cube',b,[x,y+.66,z],[.06,.86,.025]);M(host,'cone',b,[x,y+1.15,z],[.03,.16,.015]);M(host,'cube',c,[x,y+.24,z],[.27,.04,.06]);}
      }
    }else if(prop==='moon'||prop==='halo'){
      if(prop==='halo')M(body,'ring',c,[0,by+.20,-br[2]*.64],[br[0]*1.6,br[1]*1.65,.06]);
      else T(head,[[-d[0]*1.12,d[1]*1.6,0],[-d[0]*.85,d[1]*.70,.05],[0,d[1]*.37,.07],[d[0]*.85,d[1]*.7,.05],[d[0]*1.12,d[1]*1.6,0]],[.008,.12,.16,.12,.008],c,8,26);
    }else if(prop==='nebula'){
      M(head,'sphere',c,[0,.20,-.03],[d[0]*1.25,d[1]*1.03,d[2]*.87]);for(let i=0;i<12;i++)M(head,'sphere',b,[Math.sin(i*2.4)*d[0]*.94,.17+Math.cos(i*1.7)*d[1]*.64,d[2]*.72],[.012,.012,.009]);
    }else if(prop==='whiskers'){
      for(const side of [-1,1])T(head,[[side*d[0]*.32,-.07,d[2]],[side*d[0]*1.2,.05,d[2]*1.3],[side*d[0]*1.75,.45,d[2]*.95]],[.025,.020,.002],b,6,16);
    }else if(prop==='lure'){
      T(head,[[0,d[1]*.7,-.02],[0,d[1]*1.8,.12],[0,d[1]*1.9,.45],[0,d[1]*1.45,.57]],[.035,.032,.025,.018],ink,7,17);M(head,'sphere',h.emissive(c,.6),[0,d[1]*1.45,.57],[.10,.10,.10]);
    }else if(prop==='star'){
      for(let i=0;i<5;i++)L(body,c,[0,by+.04,br[2]*.97],[.12,.33,.04],[0,0,i*Math.PI*2/5]);
    }else if(prop==='stitches'){
      for(let i=-2;i<=2;i++)M(body,'cube',ink,[i*.12,by-.15,br[2]*.9],[.07,.015,.015],[0,0,i%2?.6:-.6]);
    }else if(prop==='flame'){
      for(let i=-1;i<=1;i++)T(head,[[i*.12,d[1]*.6,-.03],[i*.15,d[1]*1.2,-.08],[i*.07,d[1]*1.9,.05]],[.10,.12,.001],h.emissive(c,.4),7,14);
    }
  }
  if(p.pattern){
    const type=p.pattern;
    if(type==='stripes'||type==='bands')for(const side of [-1,1])for(let i=0;i<3;i++)M(body,'sphere',ink,[side*br[0]*.94,by+.12,(i-1)*br[2]*.55],[.025,br[1]*.47,.06],[.1,0,side*.12]);
    else if(type==='spots'||type==='stars')for(let i=0;i<8;i++){const an=i*2.4;mark(c,[Math.sin(an)*br[0]*.91,by+Math.cos(i*1.9)*br[1]*.52,Math.cos(an)*br[2]*.78],[.05,.065,.04]);}
    else if(type==='chevron'||type==='zigzag'||type==='lightning')for(const side of [-1,1])for(let i=0;i<2;i++)L(body,type==='lightning'?ink:c,[side*.04,by+.22-i*.24,br[2]*.92],[br[0]*.18,br[0]*.64,.02],[0,0,-side*.73]);
    else if(type==='glow'||type==='lava')for(let i=0;i<5;i++){const an=i*Math.PI*2/5;T(body,[[Math.sin(an)*br[0]*.85,by+.24,Math.cos(an)*br[2]*.85],[Math.sin(an+.1)*br[0]*.96,by,Math.cos(an+.1)*br[2]*.91],[Math.sin(an)*br[0]*.80,by-.21,Math.cos(an)*br[2]*.85]],[.017,.025,.010],h.emissive(c,.35),5,9);}
    else if(type==='mask')for(const side of [-1,1])L(head,ink,[side*.05,-d[1]*.02,d[2]*.91],[d[0]*.5,d[1]*.8,.02],[0,0,-side*.71]);
  }
}

const quadrupeds=new Set(['canine','feline','hoof','horse','goat','cow','rodent','rabbit','mole','hedgehog','armadillo','lion','boar','llama']);
const rounded=new Set(['biped','round','puff','roundbird','duck','penguin','seal']);
const birds=new Set(['bird','raptor','owl','ostrich','phoenix','bat','floatingcat']);
const dragons=new Set(['dragon','kaiju','sauropod','wyvern','jetdragon','gryphon']);

export function buildExtendedPal(root,rig,species,K,profileOverride=null){
  const p=profileOverride||getPalModelProfile(species),h=toolkit(K);rig.family=p.family;rig.profile=p;rig.extended=true;rig.tailSegments=[];rig.headDims=null;rig.metrics=null;
  let handled=false;
  if(quadrupeds.has(p.family))handled=animal(h,root,rig,p);
  else if(rounded.has(p.family))handled=roundBiped(h,root,rig,p);
  else if(birds.has(p.family))handled=birdFamily(h,root,rig,p);
  else if(dragons.has(p.family))handled=longDragon(h,root,rig,p);
  else if(['fish','shark','whale','ray'].includes(p.family))handled=aquatic(h,root,rig,p);
  else if(['serpent','eel'].includes(p.family))handled=serpent(h,root,rig,p);
  else if(['elephant','mammoth'].includes(p.family))handled=elephant(h,root,rig,p);
  else if(p.family==='turtle')handled=turtle(h,root,rig,p);
  else if(p.family==='frog')handled=frog(h,root,rig,p);
  else if(p.family==='monkey')handled=monkey(h,root,rig,p);
  else if(p.family==='ghost')handled=ghost(h,root,rig,p);
  else handled=buildSpecialFamily(h,root,rig,p)||buildBipedFamily(h,root,rig,p);
  if(!handled)throw new Error(`Unimplemented anatomical family ${p.family} (${species.id})`);
  if(!rig.head)rig.head=rig.body;
  if(p.family==='bee'||p.family==='butterfly'){rig.flight=true;rig.hoverHeight=.15;}
  signatureStudy(h,root,rig,p);adorn(h,root,rig,p);return p;
}

export function animateExtendedPal(group,t,speed,attacking,action,K){
  const r=group.userData.rig;if(!r)return;K.restorePose(r);
  const {phase,active}=K.advanceRig(r,t,speed,attacking,action,.72),p=r.profile,f=r.family,w=r.weight*(action.carry?.78:1),g=r.gait,stride=Math.sin(g),double=Math.cos(g*2),breathe=Math.sin(t*1.7)*.009;
  r.body.position.y+=breathe;r.body.scale.y*=1+breathe*.35;
  const quad=quadrupeds.has(f)||['turtle','mammoth','elephant','sauropod','dragon','gryphon','jetdragon','centaur'].includes(f),hopper=['rabbit','rodent','mole','frog','slime','cactus'].includes(f),arthropod=['spider','scorpion','beetle','bee'].includes(f);
  if(r.slither||f==='snail'||f==='eel'){
    r.body.rotation.y+=Math.sin(g*.65)*.10*w;r.body.position.x+=Math.sin(g*.65)*.025*w;
    if(r.neck){r.neck.rotation.z+=Math.sin(g*.65-.8)*.045*w;r.neck.rotation.y+=Math.sin(t*.9)*.025;}
    if(r.tail){r.tail.rotation.y+=Math.sin(g*.65-1.0)*.18*w+Math.sin(t*1.2)*.025;}
  }else if(hopper){
    const hop=Math.pow(Math.max(0,Math.sin(g)),1.7);r.body.position.y+=hop*.13*w;r.body.rotation.x-=stride*.065*w;
    r.body.scale.y*=1-Math.max(0,-stride)*.035*w;r.body.scale.x*=1+Math.max(0,-stride)*.018*w;
    r.legs.forEach((l,i)=>{l.rotation.x+=Math.sin(g+(l.userData.front<0?.45:0))*.36*w;l.position.y+=hop*.055*w;});
    if(r.tail)r.tail.rotation.x+=Math.sin(g-.7)*.11*w;
  }else if(quad){
    r.body.position.y+=Math.abs(stride)*.035*w;r.body.rotation.z+=Math.sin(g)*.025*w;
    r.legs.forEach((l,i)=>{const side=l.userData.side||(i%2?1:-1),front=l.userData.front||1,c=g+(side*front>0?0:Math.PI);l.rotation.x+=Math.sin(c)*.48*w;l.position.y+=Math.max(0,-Math.sin(c))*.075*w;});
    if(r.neck)r.neck.rotation.x-=Math.sin(g*2-.35)*.024*w;
    if(r.tail)r.tail.rotation.y+=Math.sin(g-.8)*.075*w+Math.sin(t*.9)*.025;
  }else if(arthropod){
    r.legs.forEach((l,i)=>{const ph=g+(i%2)*Math.PI+(i%3)*.45;l.rotation.z+=Math.sin(ph)*.16*w;l.rotation.y+=Math.cos(ph)*.10*w;l.position.y+=Math.max(0,-Math.sin(ph))*.04*w;});
    r.body.rotation.z+=stride*.023*w;r.body.position.y+=Math.abs(stride)*.025*w;
    if(r.tail)r.tail.rotation.y+=Math.sin(g-.8)*.07*w;
  }else{
    const heavy=['giant','golem','ape','monolith'].includes(f),waddle=['penguin','roundbird','duck','puff','seal'].includes(f);
    r.body.position.y+=(1-double)*.025*w;r.body.rotation.z+=stride*(waddle?.085:heavy?.055:.025)*w;r.body.rotation.y+=stride*(heavy?.028:.045)*w;
    r.legs.forEach((l,i)=>{const ph=g+i*Math.PI;l.rotation.x+=Math.sin(ph)*(heavy?.3:.46)*w;l.position.y+=Math.max(0,-Math.sin(ph))*.047*w;});
    r.arms.forEach((a,i)=>a.rotation.x+=Math.sin(g+(i+1)*Math.PI)*(heavy?.28:.32)*w);
    if(r.tail)r.tail.rotation.y+=Math.sin(g-.7)*.09*w+Math.sin(t*1.1)*.025;
  }
  if(r.flight||p.float){
    r.motion.position.y+=(r.hoverHeight||.09)+Math.sin(t*2.1)*.045;r.body.rotation.x+=w*.065;
    if(!r.aquatic)r.legs.forEach(l=>l.rotation.x-=.22);
  }
  r.wings.forEach((wing,i)=>{
    const side=wing.userData.side||(i?1:-1),fin=['fin','flipper','ray'].includes(p.wings),insect=['insect','butterfly'].includes(p.wings),rate=insect?8.0:r.flight?4.1:1.7;
    wing.rotation.z+=side*(fin?Math.sin(t*2.4)*.10:insect?Math.sin(t*rate)*.28:r.flight?Math.sin(t*rate)*.32:.07+Math.sin(t*rate)*.045);
    wing.rotation.y+=side*Math.sin(t*rate-.3)*(fin?.08:.07);
  });
  r.tailSegments?.forEach((segment,i)=>{segment.rotation.x+=Math.sin(t*1.9-i*.55)*.035;segment.rotation.y+=Math.sin(g*.7-i*.65)*.10*w;});
  if(r.head!==r.body){r.head.rotation.y+=Math.sin(t*.61)*.045*(1-w);r.head.rotation.z-=stride*.025*w;}
  r.ears.forEach((ear,i)=>{ear.rotation.z+=Math.sin(g-.4+i*.6)*.024*w;ear.rotation.x-=Math.abs(stride)*.025*w;});
  const bt=((t%5.3)+5.3)%5.3,blink=K.ease(4.17,4.23,bt)*(1-K.ease(4.26,4.38,bt));r.eyes.forEach(e=>e.scale.y*=1-blink*.94);
  if(active||action.work){
    const ph=action.work?(t%1.4)/1.4:phase,prep=K.ease(0,.22,ph)*(1-K.ease(.22,.38,ph)),strike=K.ease(.20,.38,ph)*(1-K.ease(.43,.88,ph)),settle=K.ease(.45,.70,ph)*(1-K.ease(.7,1,ph));
    r.body.position.z+=strike*.18-prep*.07;r.body.position.y-=prep*.06;r.body.rotation.x+=prep*.13-strike*.18+settle*.028;
    if(r.head!==r.body)r.head.rotation.x+=prep*.12-strike*.16;
    if(r.neck){r.neck.rotation.x-=prep*.1-strike*.13;r.neck.position.z+=strike*.055;}
    r.arms.forEach((arm,i)=>{arm.rotation.x+=f==='scorpion'?prep*.10-strike*.06:prep*.3-strike*(f==='humanoid'||f==='ape'?1.1:.65);arm.rotation.z+=(i?1:-1)*strike*.11;});
    r.wings.forEach((wing,i)=>wing.rotation.z+=(wing.userData.side||(i?1:-1))*(prep*.23-strike*.34));
    if(r.tail)r.tail.rotation.x-=prep*.11-strike*.065;
    if(r.jaw)r.jaw.rotation.x+=strike*.32;
    if(f==='slime'){r.body.scale.y*=1-prep*.20+strike*.16;r.body.scale.x*=1+prep*.11-strike*.06;}
    if(f==='sword'){r.motion.rotation.x+=prep*.32-strike*.85;r.motion.position.z+=strike*.2;}
    if(f==='scorpion'&&r.tail)r.tail.rotation.x+=prep*.3-strike*.55;
  }
  if(action.carry&&!active){r.body.rotation.x-=.04;r.arms.forEach((arm,i)=>{const side=arm.userData.side||(i?1:-1);arm.rotation.x=f==='scorpion'?.14:-.98;arm.rotation.z=side*.18;if(f==='scorpion')arm.rotation.y=-side*.10;});}
  const hit=typeof action.hit==='number'?K.clamp01(action.hit):action.hit?1:0;
  if(hit){r.body.rotation.x-=hit*.18;r.body.position.z-=hit*.09;if(r.head!==r.body)r.head.rotation.x+=hit*.13;r.eyes.forEach(e=>e.scale.y*=1-hit*.68);}
  const dead=typeof action.dead==='number'?K.clamp01(action.dead):action.dead?1:0;
  if(dead){r.motion.rotation.z=dead*1.48;r.motion.position.y+=dead*(r.metrics?.bodyR?.[0]||.38);r.eyes.forEach(e=>e.scale.y*=1-dead*.98);r.wings.forEach((wing,i)=>wing.rotation.z+=(wing.userData.side||(i?1:-1))*dead*.3);}
  const capture=typeof action.capture==='number'?K.clamp01(action.capture):action.capture?1:0;
  if(capture){r.motion.scale.setScalar(1-capture*.94);r.motion.position.y+=capture*.58;}
}
