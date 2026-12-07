// Anatomical families for the full Paldeck. All colors and distinguishing props
// come from the explicit species profiles; geometry is built locally.
const FAMILIES=new Set(['giant','ape','golem','plant','humanoid','mage','centaur','bee','beetle','butterfly','spider','scorpion']);
const PI=Math.PI;

export function buildBipedFamily(h,root,rig,p){
  if(!FAMILIES.has(p.family))return false;
  const b=rig.body||h.P(root),[body,belly,accent,dark]=p.palette;
  const bulk=p.bulk||1,height=p.height||1,head=p.head||1,length=p.length||1;
  rig.body=b;rig.legs??=[];rig.arms??=[];rig.wings??=[];rig.tailSegments??=[];
  const M=(shape,color,pos,scale,rot,opts)=>h.M(b,shape,color,pos,scale,rot,opts);
  const metrics=(y,r)=>{rig.metrics={bodyY:y,bodyR:r,headDims:[.34,.35,.30]};};
  const makeHead=(position,dims)=>{const node=h.makeHead(b,rig,p,position,dims);if(node)rig.head=node;rig.metrics.headDims=dims;return rig.head;};
  const claws=(parent,x,y,z,side,size=.1)=>{
    for(let i=0;i<3;i++)h.M(parent,'cone',belly,[x+(i-1)*size*.75,y,z],[size*.24,size*1.8,size*.24],[PI/2,0,side*.12]);
  };
  const limb=(kind,x,y,z,len,side,front=1,thickness=.12)=>{
    const before=rig[kind==='leg'?'legs':'arms'].length;
    const result=kind==='leg'?h.leg(b,rig,p,x,y,z,len,side,front,thickness):h.arm(b,rig,p,x,y,z,len,side,thickness);
    return result||rig[kind==='leg'?'legs':'arms'][before];
  };
  const tail=(position,size=1,profile=p)=>h.tail?.(b,rig,profile,position,size);
  const insectLeg=(side,index,total,y,reach=.83,thickness=.055)=>{
    const front=1-index/(total-1)*2,z=.38-index/(total-1)*.73;
    const leg=h.P(b,side*.22*bulk,y,z*length);leg.userData={...leg.userData,side,front:front>=0?1:-1,length:reach,phase:index*.7};
    const outward=side*reach*bulk;
    h.T(leg,[[0,0,0],[outward*.40,.16,front*.19],[outward*.78,.07,front*.30],[outward,-y+.075,front*.40]],
      [thickness,thickness*1.22,thickness*.83,thickness*.28],body,7,14);
    h.M(leg,'sphere',accent,[outward*.78,.07,front*.30],[thickness*1.25,thickness*1.25,thickness*1.25]);
    rig.legs.push(leg);return leg;
  };

  if(p.family==='giant'){
    const legLen=(p.leg||.55)*height,hip=legLen+.16,cy=hip+.47*height;
    metrics(cy,[.49*bulk,.66*height,.37*bulk]);
    M('sphere',body,[0,cy,0],[.49*bulk,.66*height,.37*bulk]);
    M('sphere',belly,[0,cy-.08,.27*bulk],[.34*bulk,.46*height,.15*bulk]);
    M('sphere',body,[0,hip-.04,-.025],[.42*bulk,.26,.32*bulk]);
    for(const side of[-1,1]){
      limb('leg',side*.26*bulk,hip,0,legLen,side,1,.17*bulk);
      const arm=limb('arm',side*.45*bulk,cy+.35*height,0,.73*height,side,1,.17*bulk);
      if(arm){h.M(arm,'sphere',body,[0,-.72*height,.06],[.22*bulk,.19*bulk,.20*bulk]);if(p.claws)claws(arm,0,-.75*height,.24*bulk,side,.12);}
      M('sphere',body,[side*.43*bulk,cy+.28,-.015],[.25*bulk,.31,.27*bulk]);
    }
    makeHead([0,cy+.65*height,.08],[.36*head,.36*head,.32*head]);
    if(p.mane)h.mane?.(b,p,[0,cy+.42,0],.67*bulk);
    if(p.pattern==='lightning'){
      for(const side of[-1,1])h.T(b,[[side*.07,cy+.18,.40*bulk],[side*.22,cy+.02,.405*bulk],[side*.12,cy-.08,.405*bulk],[side*.25,cy-.25,.37*bulk]],[.045,.045,.045,.025],dark,6,10);
    }
    tail([0,hip+.15,-.31*bulk],.65);
  }else if(p.family==='ape'){
    const legLen=(p.leg||.47)*height,hip=legLen+.13,cy=hip+.40;
    metrics(cy,[.43*bulk,.53,.34*bulk]);
    M('sphere',body,[0,cy,-.06],[.43*bulk,.53,.34*bulk]);
    M('sphere',belly,[0,cy+.05,.24*bulk],[.34*bulk,.34,.12]);
    M('sphere',body,[0,cy+.31,-.08],[.52*bulk,.28,.35*bulk]);
    for(const side of[-1,1]){
      limb('leg',side*.24*bulk,hip,0,legLen,side,1,.17*bulk);
      const arm=limb('arm',side*.48*bulk,cy+.24,0,.79*height,side,1,.18*bulk);
      if(arm){h.M(arm,'sphere',dark,[0,-.77*height,.08],[.23*bulk,.18,.22]);for(let i=0;i<3;i++)h.M(arm,'sphere',body,[(i-1)*.105,-.74*height,.24],[.07,.09,.09]);}
    }
    makeHead([0,cy+.52,.12],[.33*head,.33*head,.31*head]);
    if(p.mane)h.mane?.(b,p,[0,cy+.38,0],.59*bulk);
    tail([0,hip+.08,-.32*bulk],.55);
  }else if(p.family==='golem'){
    const hip=.63*height,cy=hip+.58*height;
    metrics(cy,[.46*bulk,.57*height,.30*bulk]);
    M('cube',body,[0,cy,0],[.78*bulk,1.01*height,.58*bulk],[0,0,.025]);
    M('taper',belly,[0,cy+.10,.30*bulk],[.33*bulk,.55,.055],[PI/2,0,0]);
    M('cube',accent,[0,cy-.40,.02],[.67*bulk,.16,.56*bulk]);
    for(const side of[-1,1]){
      const leg=h.P(b,side*.26*bulk,hip,0);leg.userData={...leg.userData,side,front:1,length:hip-.12};rig.legs.push(leg);
      h.M(leg,'cube',body,[0,-.22,0],[.30*bulk,.47,.32]);h.M(leg,'cube',dark,[0,-.48,.08],[.34*bulk,.20,.48]);
      const arm=h.P(b,side*.52*bulk,cy+.33,0);arm.userData={...arm.userData,side,length:.80};rig.arms.push(arm);
      h.M(arm,'cube',belly,[0,-.10,0],[.34*bulk,.37,.35],[0,0,side*.08]);
      h.M(arm,'cube',body,[0,-.44,.02],[.30*bulk,.43,.32]);h.M(arm,'cube',accent,[0,-.70,.10],[.34*bulk,.25,.34]);
      for(let i=0;i<3;i++)h.M(arm,'cube',dark,[(i-1)*.11*bulk,-.73,.26],[.08*bulk,.17,.10]);
    }
    makeHead([0,cy+.69,.02],[.31*head,.29*head,.28*head]);
  }else if(p.family==='plant'){
    const legLen=.35*height,hip=legLen+.12,cy=.88*height;
    metrics(cy,[.25*bulk,.40*height,.23*bulk]);
    M('sphere',body,[0,cy,0],[.25*bulk,.40*height,.23*bulk]);
    M('sphere',belly,[0,cy+.04,.17],[.20*bulk,.32,.09]);
    for(const side of[-1,1]){
      limb('leg',side*.14*bulk,hip,0,legLen,side,1,.072);
      const arm=limb('arm',side*.27*bulk,cy+.18,0,.43*height,side,1,.066);
      if(arm)h.L(arm,body,[0,-.08,.015],[.17,.42,.035],[0,0,side*.20+PI]);
      h.L(b,accent,[side*.08,cy+.20,.01],[.19,.34,.035],[0,0,-side*1.13]);
      h.L(b,body,[side*.17,hip+.05,-.05],[.23,.43,.045],[.1,0,-side*2.25]);
    }
    makeHead([0,cy+.48*height,.035],[.33*head,.32*head,.29*head]);
    tail([0,hip+.08,-.21],.5);
  }else if(p.family==='humanoid'){
    const legLen=(p.leg||.85)*height,hip=p.float?.65:legLen+.12,cy=hip+.40*height;
    metrics(cy,[.29*bulk,.40*height,.22*bulk]);
    M('sphere',body,[0,cy,0],[.29*bulk,.40*height,.22*bulk]);
    M('sphere',belly,[0,cy+.04,.17*bulk],[.21*bulk,.27*height,.085]);
    M('sphere',body,[0,hip-.015,0],[.27*bulk,.23,.23]);
    if(p.float)M('taper',body,[0,.49,0],[.32*bulk,.70,.24*bulk]);
    for(const side of[-1,1]){
      if(!p.float)limb('leg',side*.17*bulk,hip,0,legLen,side,1,.095*bulk);
      const arm=limb('arm',side*.31*bulk,cy+.22,0,.56*height,side,1,.082*bulk);
      if(arm&&p.claws)claws(arm,0,-.55*height,.12,side,.075);
    }
    makeHead([0,cy+.51*height,.03],[.29*head,.33*head,.26*head]);
    if(p.mane)h.mane?.(b,p,[0,cy+.27,0],.47);
    if(p.wings)h.wings?.(b,rig,p,[0,cy+.12,-.15],.65);
    tail([0,hip-.02,-.2],.75);
  }else if(p.family==='mage'){
    const cy=.92*height,robe=.55*bulk;
    metrics(cy,[.31*bulk,.48*height,.26*bulk]);
    M('taper',body,[0,.65*height,0],[robe,1.12*height,.42*bulk]);
    M('sphere',belly,[0,.75*height,.29*bulk],[.23*bulk,.44*height,.065]);
    M('sphere',body,[0,1.12*height,0],[.30*bulk,.26,.24*bulk]);
    for(const side of[-1,1]){
      limb('leg',side*.14,.26,0,.14,side,1,.07);
      const arm=limb('arm',side*.28*bulk,1.10*height,0,.44*height,side,1,.075);
      if(arm)h.M(arm,'taper',body,[0,-.23,.0],[.16,.40,.15],[0,0,-side*.08]);
      h.M(b,'sphere',dark,[side*robe*.55,.14,.15],[.19,.055,.12]);
    }
    makeHead([0,1.48*height,.025],[.31*head,.31*head,.27*head]);
    tail([0,.56,-.30*bulk],.65);
  }else if(p.family==='centaur'){
    const legLen=.64*(p.leg||.95),hip=legLen+.13,cy=hip+.24;
    metrics(cy+.42,[.35*bulk,.40,.62*length]);
    M('sphere',body,[0,cy,-.17],[.38*bulk,.32,.65*length]);
    M('sphere',belly,[0,cy-.05,.13],[.30*bulk,.21,.45*length]);
    for(const side of[-1,1])for(const front of[-1,1])limb('leg',side*.27*bulk,hip,front*.43*length-.15,legLen,side,front,.12);
    M('sphere',body,[0,cy+.48,.40*length],[.34*bulk,.45,.27]);
    M('sphere',belly,[0,cy+.49,.61*length],[.27*bulk,.29,.10]);
    for(const side of[-1,1])limb('arm',side*.37*bulk,cy+.72,.39*length,.58,side,1,.105);
    makeHead([0,cy+1.04,.41*length],[.31*head,.33*head,.29*head]);
    tail([0,cy+.07,-.76*length],.75,{...p,tail:p.tail||'thin'});
  }else if(p.family==='bee'){
    const cy=.82*height;
    metrics(cy,[.25*bulk,.40*height,.24]);
    M('sphere',body,[0,.53*height,-.04],[.28*bulk,.37*height,.27]);
    for(const y of[.37,.58])M('sphere',dark,[0,y*height,-.04],[.275*bulk,.055,.26]);
    M('cone',dark,[0,.15*height,-.06],[.075,.27,.075],[PI,0,0]);
    M('sphere',body,[0,.93*height,0],[.24*bulk,.29,.23]);
    M('sphere',belly,[0,.94*height,.18],[.18,.20,.065]);
    for(const side of[-1,1]){limb('leg',side*.12,.34*height,.02,.24*height,side,1,.05);limb('arm',side*.25,.99*height,0,.43*height,side,1,.058);}
    h.wings?.(b,rig,p,[0,.99*height,-.13],.70*height);
    makeHead([0,1.30*height,.05],[.29*head,.29*head,.26*head]);
  }else if(p.family==='beetle'){
    const cy=1.02*height;
    metrics(cy,[.45*bulk,.53,.33*bulk]);
    M('sphere',dark,[0,cy,0],[.43*bulk,.54,.33*bulk]);
    M('sphere',belly,[0,cy+.10,.28*bulk],[.32*bulk,.36,.12]);
    for(const side of[-1,1]){
      limb('leg',side*.28*bulk,.66,0,.53,side,1,.16);
      const arm=limb('arm',side*.48*bulk,cy+.30,.01,.65,side,1,.16);
      if(arm){h.M(arm,'sphere',body,[0,-.43,0],[.19,.26,.19]);claws(arm,0,-.66,.20,side,.12);}
      const shell=h.P(b,side*.22*bulk,cy+.12,-.20*bulk);shell.userData.side=side;
      h.M(shell,'sphere',body,[side*.10*bulk,0,-.12*bulk],[.33*bulk,.57,.26*bulk],[0,side*.16,side*.06]);
      h.M(shell,'taper',accent,[side*.11*bulk,.10,-.34*bulk],[.16*bulk,.55,.055],[0,0,side*.10]);rig.wings.push(shell);
    }
    makeHead([0,cy+.56,.10],[.31*head,.28*head,.28*head]);
    tail([0,.71,-.32*bulk],.4);
  }else if(p.family==='butterfly'){
    const cy=.83*height;
    metrics(cy,[.22*bulk,.36,.23]);
    M('sphere',body,[0,cy,0],[.22*bulk,.37,.23]);M('sphere',belly,[0,cy,.18],[.17,.28,.07]);
    M('sphere',accent,[0,cy-.26,-.04],[.18,.23,.20]);
    for(const side of[-1,1]){
      const wing=h.P(b,side*.12,cy+.06,-.09);wing.userData.side=side;rig.wings.push(wing);
      h.L(wing,accent,[0,0,0],[.53,1.13,.045],[0,0,-side*.86]);
      h.L(wing,body,[0,-.04,.015],[.44,.87,.04],[0,0,-side*2.13]);
      h.M(wing,'sphere',belly,[side*.50,.42,.025],[.17,.22,.035],[0,0,-side*.50]);
      h.M(wing,'sphere',dark,[side*.53,-.28,.035],[.10,.12,.03]);
      limb('leg',side*.1,.40,0,.25,side,1,.045);
      limb('arm',side*.17,cy+.08,.09,.23,side,1,.04);
    }
    makeHead([0,cy+.44,.05],[.29*head,.27*head,.25*head]);
  }else if(p.family==='spider'){
    const cy=.59*height;
    metrics(cy,[.38*bulk,.28,.57*length]);
    M('sphere',body,[0,cy,-.32*length],[.43*bulk,.32,.44*length]);
    M('sphere',belly,[0,cy+.01,-.49*length],[.31*bulk,.24,.28]);
    M('sphere',body,[0,cy,.24],[.28*bulk,.25,.29]);
    for(const side of[-1,1])for(let i=0;i<4;i++)insectLeg(side,i,4,cy,.85,.052*bulk);
    makeHead([0,cy+.12,.43],[.29*head,.23*head,.24*head]);
    tail([0,cy+.05,-.68*length],.44);
  }else if(p.family==='scorpion'){
    const cy=.54*height;
    metrics(cy,[.41*bulk,.23,.62*length]);
    M('sphere',body,[0,cy,-.13],[.40*bulk,.24,.56*length]);
    for(let i=0;i<3;i++)M('sphere',i%2?body:accent,[0,cy+.10,-.28-i*.14],[.31*bulk,.12,.16]);
    for(const side of[-1,1]){
      for(let i=0;i<3;i++)insectLeg(side,i,3,cy,.72,.052*bulk);
      const arm=h.P(b,side*.37*bulk,cy,.27);arm.userData={...arm.userData,side,length:.62};rig.arms.push(arm);
      h.T(arm,[[0,0,0],[side*.21,.04,.25],[side*.38,-.02,.48]],[.10,.11,.12],body,8,12);
      h.M(arm,'sphere',accent,[side*.38,-.02,.49],[.19,.12,.17]);
      for(const jaw of[-1,1])h.T(arm,[[side*.38+jaw*.09,-.02,.52],[side*.38+jaw*.18,.01,.70],[side*.38+jaw*.06,.02,.84]],[.075,.065,.018],body,7,12);
    }
    makeHead([0,cy+.10,.42],[.28*head,.20*head,.24*head]);
    const points=[[0,cy,-.53*length],[0,cy+.24,-.82*length],[0,cy+.67,-.91*length],[0,cy+1.02,-.57*length],[0,cy+.84,-.13*length]];
    let parent=b,previous=[0,0,0];
    for(let i=0;i<points.length-1;i++){
      const a=points[i],c=points[i+1],segment=h.P(parent,a[0]-previous[0],a[1]-previous[1],a[2]-previous[2]),dx=c[0]-a[0],dy=c[1]-a[1],dz=c[2]-a[2],r=.135-i*.017;
      h.T(segment,[[0,0,0],[dx*.5,dy*.5,dz*.5],[dx,dy,dz]],[r,r*.94,r*.75],i%2?body:accent,8,10);
      segment.userData.segment=i;rig.tailSegments.push(segment);if(i===0)rig.tail=segment;
      if(i===points.length-2){h.M(segment,'sphere',accent,[dx,dy,dz],[.14,.12,.16]);h.M(segment,'cone',dark,[dx,dy-.06,dz+.15],[.08,.31,.08],[PI/2+.25,0,0]);}
      parent=segment;previous=a;
    }
  }
  return true;
}
