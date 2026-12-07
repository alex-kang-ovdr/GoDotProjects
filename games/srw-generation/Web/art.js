import {drawRasterMech,drawRasterPilot,drawRasterBattleBackground} from './assets/render-assets.js';
export {artReady,preloadArtAssets,preloadUnitArt,getArtAssetStatus,getMechSocket,getMechFrameInfo,getMotionCatalog,setArtCanvasFactory,drawPilotCutin,MECH_SPRITES,RASTER_ASSETS,MOTION_SPRITES,MOTION_TRACKS} from './assets/render-assets.js';
// Official/reconstructed raster artwork is rendered first. Authored canvas
// geometry remains the loading fallback and supplies the tactical terrain.
// Mecha anchor: bottom center. size is total visual height, facing=1 faces right.
const INK = '#111b30';
const palettes = {
  nu: {armor:'#e5edf1',light:'#ffffff',shade:'#8197ad',dark:'#26384d',accent:'#f4ca56',red:'#e94b5f',eye:'#6affcd'},
  mazinger: {armor:'#96b2c5',light:'#dcebf0',shade:'#496579',dark:'#172338',accent:'#ed3c50',red:'#eb4355',eye:'#ffe777'},
  getter: {armor:'#cf3548',light:'#ff6b6d',shade:'#761e39',dark:'#23404b',accent:'#73ddba',red:'#ed334e',eye:'#b3ff80'},
  huckebein: {armor:'#424d9b',light:'#969ce5',shade:'#252e63',dark:'#18263d',accent:'#70c5ff',red:'#ea4c6d',eye:'#89ffe5'},
  zaku: {armor:'#74886a',light:'#afbc8c',shade:'#405446',dark:'#273b37',accent:'#e9bb66',red:'#ed83c9',eye:'#ff85d1'},
  artillery: {armor:'#907571',light:'#c3a499',shade:'#4c4651',dark:'#273140',accent:'#e8a765',red:'#ff6f53',eye:'#ffd16d'},
  boss: {armor:'#9f304b',light:'#f16471',shade:'#4e213b',dark:'#241f38',accent:'#f6ca7a',red:'#ff475b',eye:'#ffdab0'},
};

function poly(c, points, fill, stroke=INK, width=2.4) {
  c.beginPath(); c.moveTo(points[0][0],points[0][1]);
  for(let i=1;i<points.length;i++) c.lineTo(points[i][0],points[i][1]);
  c.closePath(); if(fill){c.fillStyle=fill;c.fill();} if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
}
function path(c,points,color=INK,width=2){c.beginPath();c.moveTo(...points[0]);for(let i=1;i<points.length;i++)c.lineTo(...points[i]);c.strokeStyle=color;c.lineWidth=width;c.stroke();}
function oval(c,x,y,rx,ry,fill,stroke=INK,width=2){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}}
function box(c,x,y,w,h,fill,stroke=INK,width=2){c.fillStyle=fill;c.fillRect(x,y,w,h);if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.strokeRect(x,y,w,h);}}
function vent(c,x,y,w,h,color='#182334',horizontal=false){box(c,x,y,w,h,color);c.strokeStyle='#60798a';c.lineWidth=1;for(let n=3;n<(horizontal?h:w);n+=4){c.beginPath();if(horizontal){c.moveTo(x+1,y+n);c.lineTo(x+w-1,y+n);}else{c.moveTo(x+n,y+1);c.lineTo(x+n,y+h-1);}c.stroke();}}
function glow(c,x,y,r,color){c.save();c.globalCompositeOperation='screen';const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.restore();}
function joint(c,x,y,r=8){oval(c,x,y,r,r,'#273449',INK,2);oval(c,x,y,r*.48,r*.48,'#637488',INK,1);}
function rivet(c,x,y){oval(c,x,y,1.5,1.5,'#dae9ef',null);}
function panel(c,pts,p){poly(c,pts,p.armor);path(c,[pts[0],pts[1],pts[2]],p.light,1.6);}

function legs(c,p,kind,time,pose) {
  const stride=pose==='attack'?5:0;
  // Internal frame, articulated knees and layered greaves.
  for(const side of [-1,1]){
    const x=side*20+(side===1?stride:0);
    joint(c,x,-63,11);
    poly(c,[[x-12,-64],[x+11,-65],[x+15,-40],[x+7,-30],[x-11,-33],[x-16,-44]],p.dark);
    poly(c,[[x-14,-63],[x+8,-66],[x+12,-42],[x+3,-35],[x-15,-43]],p.armor);
    path(c,[[x-11,-59],[x+4,-60],[x+8,-45]],p.light,2);
    joint(c,x+1,-34,9);
    poly(c,[[x-14,-36],[x+11,-38],[x+17,-13],[x+8,-5],[x-18,-8],[x-20,-19]],p.armor);
    poly(c,[[x+7,-36],[x+12,-35],[x+17,-13],[x+8,-6],[x+5,-22]],p.shade);
    poly(c,[[x-13,-33],[x+6,-35],[x+9,-24],[x-13,-20]],kind==='mazinger'?p.dark:p.light);
    path(c,[[x-12,-16],[x+4,-18]],p.shade,2);
    const footColor=kind==='nu'?p.red:kind==='getter'?p.dark:p.dark;
    poly(c,[[x-17,-12],[x+9,-13],[x+22,-5],[x+22,0],[x-18,0],[x-23,-5]],footColor);
    path(c,[[x-15,-8],[x+7,-9],[x+17,-4]],kind==='nu'?'#ff98a2':p.light,1.5);
    box(c,x-16,-1,37,2,'#0b1526',null);
  }
}

function pelvis(c,p,kind){
  poly(c,[[-28,-84],[25,-85],[30,-67],[13,-60],[-15,-60],[-32,-69]],p.dark);
  poly(c,[[-26,-83],[-3,-82],[-4,-62],[-28,-60],[-33,-67]],p.armor);
  poly(c,[[2,-82],[23,-85],[32,-66],[10,-60],[3,-66]],p.armor);
  poly(c,[[-9,-84],[9,-85],[12,-71],[-8,-69]],kind==='nu'?p.red:p.accent);
  path(c,[[-26,-77],[-8,-76]],p.light,1.7);path(c,[[8,-77],[24,-78]],p.light,1.7);
  if(kind==='nu'){box(c,-22,-73,8,5,p.accent);box(c,15,-74,8,5,p.accent);}
}

function gundamHead(c,p,kind) {
  const huck=kind==='huckebein';
  poly(c,[[-24,-148],[-26,-170],[-16,-187],[5,-192],[25,-182],[31,-162],[23,-146],[3,-137],[-16,-141]],p.armor);
  poly(c,[[5,-191],[22,-182],[28,-162],[21,-148],[11,-144],[14,-168]],p.shade);
  poly(c,[[-23,-169],[-15,-184],[0,-187],[0,-172],[-13,-164]],p.light);
  poly(c,[[-17,-165],[22,-168],[22,-154],[4,-149],[-15,-153]],p.dark);
  poly(c,[[-16,-163],[-1,-161],[-2,-157],[-14,-158]],p.eye,null);
  poly(c,[[4,-161],[21,-164],[18,-158],[6,-156]],p.eye,null);
  poly(c,[[-8,-154],[8,-155],[16,-146],[6,-140],[-4,-140],[-11,-146]],p.light);
  poly(c,[[-2,-157],[5,-158],[9,-150],[2,-147]],p.red);
  path(c,[[-6,-147],[8,-148]],p.shade,1.3);path(c,[[-4,-144],[6,-145]],p.shade,1.3);
  poly(c,[[0,-140],[7,-140],[8,-133],[0,-133]],p.red);
  // V fin silhouette and central sensor.
  poly(c,[[-4,-178],[-35,-193],[-23,-170],[-2,-171]],p.accent,INK,1.7);
  poly(c,[[3,-178],[36,-198],[22,-173],[4,-170]],p.accent,INK,1.7);
  poly(c,[[-6,-183],[4,-185],[10,-175],[1,-169],[-7,-173]],huck?p.red:p.light);
  box(c,-3,-181,5,7,p.eye,null);
  poly(c,[[-26,-164],[-19,-164],[-19,-147],[-26,-149]],p.armor);
  path(c,[[-23,-162],[-23,-151]],p.shade,1.5);
  if(huck){poly(c,[[22,-180],[39,-183],[31,-161],[26,-158]],p.dark);poly(c,[[-24,-177],[-37,-181],[-30,-159],[-26,-158]],p.dark);}
}

function nuBackpack(c,p){
  poly(c,[[-36,-131],[-22,-143],[13,-136],[19,-91],[-31,-91]],p.dark);
  for(let i=0;i<6;i++){
    const xx=-73+i*7, yy=-184+i*7;
    poly(c,[[xx,yy],[xx+8,yy-4],[xx+21,yy+75],[xx+13,yy+83]],i%2?'#afbdc7':'#e4eaeb',INK,1.6);
    poly(c,[[xx+2,yy+5],[xx+7,yy+3],[xx+11,yy+30],[xx+6,yy+32]],p.dark,INK,1);
    path(c,[[xx+8,yy+36],[xx+15,yy+66]],p.accent,3);
    path(c,[[xx+3,yy+10],[xx+8,yy+29]],'#fff',1);
  }
}

function gundamBody(c,p,kind,pose,t){
  const atk=pose==='attack';
  if(kind==='nu')nuBackpack(c,p);
  else {
    poly(c,[[-37,-145],[-19,-152],[-6,-130],[-19,-88],[-45,-109]],p.dark);
    poly(c,[[22,-148],[46,-154],[38,-100],[20,-98]],p.dark);
    poly(c,[[-42,-144],[-28,-148],[-23,-117],[-36,-115]],p.armor);
    poly(c,[[25,-142],[39,-147],[34,-115],[24,-111]],p.armor);
  }
  legs(c,p,kind,t,pose);pelvis(c,p,kind);
  // Left (rear) arm and shoulder armor.
  joint(c,-35,-121,10);
  poly(c,[[-48,-125],[-30,-126],[-28,-96],[-34,-82],[-51,-89],[-55,-109]],p.armor);
  poly(c,[[-51,-110],[-36,-110],[-36,-88],[-48,-88]],p.shade);
  joint(c,-42,-85,7);
  poly(c,[[-53,-89],[-35,-91],[-29,-62],[-39,-54],[-54,-64]],p.armor);
  // Long shield on rear forearm.
  if(kind==='nu'){
    poly(c,[[-61,-118],[-42,-123],[-30,-108],[-31,-65],[-44,-48],[-61,-61],[-67,-101]],p.light);
    poly(c,[[-57,-114],[-45,-117],[-37,-105],[-38,-70],[-46,-57],[-56,-67]],p.dark);
    poly(c,[[-53,-93],[-42,-95],[-41,-85],[-51,-83]],p.red);
    path(c,[[-61,-105],[-57,-68],[-46,-55]],p.shade,2);
  }
  // Torso, chest vents, abdominal block.
  poly(c,[[-28,-134],[-12,-143],[18,-141],[34,-127],[27,-99],[14,-85],[-17,-86],[-32,-104]],p.dark);
  poly(c,[[-28,-133],[-11,-140],[-8,-121],[-29,-115]],p.armor);
  poly(c,[[6,-141],[20,-139],[33,-126],[28,-116],[7,-121]],p.armor);
  poly(c,[[-9,-137],[5,-139],[8,-119],[-8,-117]],kind==='nu'?p.dark:p.red);
  vent(c,-24,-123,11,9,p.accent);vent(c,11,-125,13,9,p.accent);
  poly(c,[[-21,-112],[19,-113],[17,-94],[-15,-92]],kind==='nu'?p.dark:p.armor);
  path(c,[[-18,-106],[15,-107]],p.shade,2);path(c,[[-14,-100],[13,-101]],p.shade,2);
  poly(c,[[-14,-91],[14,-92],[14,-83],[-15,-82]],p.red);
  // Large shoulder plates separate silhouette from torso.
  poly(c,[[-49,-143],[-31,-148],[-21,-133],[-25,-119],[-46,-119],[-56,-129]],p.armor);
  poly(c,[[-49,-143],[-33,-147],[-28,-137],[-49,-132]],p.light);
  path(c,[[-49,-126],[-30,-128]],p.shade,2);
  poly(c,[[28,-145],[47,-141],[59,-126],[54,-114],[34,-118],[24,-130]],p.armor);
  poly(c,[[29,-142],[44,-139],[52,-129],[33,-130]],p.light);
  poly(c,[[47,-136],[57,-126],[53,-116],[43,-122]],p.shade);
  // Weapon arm rotates as one rigid piece around shoulder.
  c.save();c.translate(38,-117);if(atk)c.rotate(-.38);
  poly(c,[[-3,-5],[13,-3],[18,19],[10,32],[-6,24]],p.armor);joint(c,7,29,7);
  poly(c,[[-2,27],[15,25],[21,46],[11,55],[-3,48]],p.armor);
  poly(c,[[12,27],[17,31],[21,46],[12,49]],p.shade);
  poly(c,[[2,48],[17,45],[23,54],[18,64],[4,65],[-1,57]],p.dark);
  // Beam rifle: long angular barrel with mechanical sights and stock.
  poly(c,[[9,47],[25,40],[54,42],[64,47],[63,55],[37,58],[34,67],[22,67],[22,57],[8,60]],p.dark);
  poly(c,[[28,41],[57,42],[64,47],[30,49]],'#51657b');
  box(c,55,46,28,7,'#33455a');box(c,79,44,8,11,'#647c8d');
  box(c,37,34,12,8,p.dark);box(c,41,34,6,3,p.eye,null);
  path(c,[[32,53],[57,51]],p.light,1.3);
  if(atk){glow(c,88,49,18,p.eye);poly(c,[[87,45],[112,40],[103,49],[118,54],[87,54]],p.eye,null);}
  c.restore();
  gundamHead(c,p,kind);
}

function mazingerHead(c,p){
  // Crown, horns and the red Hover Pilder atop the helmet.
  poly(c,[[-22,-157],[-24,-177],[-13,-188],[13,-190],[29,-177],[29,-155],[17,-143],[-9,-143]],p.light);
  poly(c,[[14,-187],[28,-176],[28,-155],[17,-147],[13,-170]],p.shade);
  poly(c,[[-25,-175],[-40,-190],[-35,-166],[-24,-158]],'#d4e1e3');
  poly(c,[[26,-178],[41,-193],[38,-168],[29,-159]],'#d4e1e3');
  poly(c,[[-16,-172],[19,-173],[24,-164],[15,-154],[-12,-155],[-21,-163]],'#182233');
  poly(c,[[-15,-168],[-2,-166],[-4,-161],[-15,-162]],p.eye,null);
  poly(c,[[4,-166],[20,-170],[18,-163],[5,-161]],p.eye,null);
  poly(c,[[-11,-156],[16,-158],[18,-147],[3,-139],[-12,-145]],'#bbcbd2');
  path(c,[[-7,-152],[14,-153]],'#34485a',2);path(c,[[-6,-148],[11,-149]],'#34485a',2);path(c,[[-2,-144],[7,-145]],'#34485a',2);
  poly(c,[[-16,-184],[-9,-195],[11,-196],[23,-187],[11,-180],[-7,-180]],p.red);
  poly(c,[[-6,-191],[8,-192],[14,-187],[2,-184],[-8,-185]],'#72e7e8');
  path(c,[[-3,-195],[0,-186]],p.light,1.5);
}

function mazingerBody(c,p,pose,t){
  // Jet Scrander wings.
  poly(c,[[-10,-137],[-32,-150],[-81,-168],[-68,-140],[-39,-109],[-16,-101]],p.red);
  poly(c,[[11,-140],[39,-155],[82,-165],[66,-138],[35,-111],[17,-108]],p.red);
  path(c,[[-71,-158],[-35,-137],[-21,-115]],'#ff8a80',2);path(c,[[70,-155],[40,-139],[27,-119]],'#ff8a80',2);
  legs(c,p,'mazinger',t,pose);pelvis(c,p,'mazinger');
  // Tubular super-robot torso.
  poly(c,[[-26,-138],[-10,-145],[17,-142],[34,-126],[28,-96],[14,-84],[-18,-86],[-31,-107]],p.dark);
  poly(c,[[-29,-135],[-11,-142],[-10,-129],[-25,-121]],p.shade);
  poly(c,[[-23,-113],[21,-116],[20,-91],[12,-84],[-15,-86]],p.dark);
  path(c,[[-15,-108],[-16,-92]],'#5f7994',3);
  // Twin red breast fins.
  poly(c,[[-3,-130],[-28,-140],[-42,-135],[-34,-117],[-4,-118]],p.red);
  poly(c,[[1,-130],[29,-140],[43,-135],[33,-118],[3,-117]],p.red);
  path(c,[[-35,-133],[-9,-125]],'#ff9b88',2);path(c,[[8,-125],[35,-135]],'#ff9b88',2);
  for(const side of [-1,1]){
    const x=side*39;
    joint(c,x,-124,12);
    oval(c,x,-126,16,16,p.armor);
    poly(c,[[x-13,-120],[x+12,-120],[x+14,-94],[x+7,-84],[x-10,-86],[x-17,-103]],p.light);
    path(c,[[x+7,-115],[x+9,-95]],p.shade,3);
    joint(c,x,-85,8);
    c.save();c.translate(x,-86);if(pose==='attack'&&side===1)c.rotate(-1.12);
    poly(c,[[-13,-2],[12,-3],[18,21],[11,31],[-9,32],[-18,19]],p.dark);
    path(c,[[-10,2],[-13,16],[-7,25]],'#536986',2.2);
    poly(c,[[-11,29],[10,28],[17,37],[11,45],[-8,45],[-15,38]],p.armor);
    path(c,[[-7,34],[9,33]],p.light,1.5);
    for(let n=-6;n<12;n+=5)path(c,[[n,36],[n,42]],p.shade,1);
    if(pose==='attack'&&side===1){glow(c,0,3,22,'#54cfff');poly(c,[[-9,0],[0,-28],[9,0]],'#6ae8ff',null);}
    c.restore();
  }
  mazingerHead(c,p);
}

function getterBody(c,p,pose,t){
  // Angular dark batlike wings with red leading edges.
  poly(c,[[-22,-141],[-61,-182],[-88,-174],[-76,-132],[-58,-145],[-44,-112],[-29,-121]],p.dark);
  poly(c,[[20,-140],[59,-184],[87,-177],[80,-133],[61,-147],[46,-112],[30,-121]],p.dark);
  path(c,[[-22,-141],[-61,-182],[-88,-174]],p.red,5);path(c,[[20,-140],[59,-184],[87,-177]],p.red,5);
  path(c,[[-61,-178],[-58,-147]],'#5d8e7c',2);path(c,[[59,-179],[61,-148]],'#5d8e7c',2);
  legs(c,p,'getter',t,pose);pelvis(c,p,'getter');
  poly(c,[[-30,-139],[-13,-145],[17,-143],[34,-127],[29,-98],[13,-83],[-19,-85],[-34,-110]],p.armor);
  poly(c,[[-27,-134],[-11,-139],[-7,-118],[-28,-111]],p.light);
  poly(c,[[17,-139],[33,-126],[27,-102],[17,-110]],p.shade);
  poly(c,[[-16,-124],[16,-126],[23,-114],[10,-105],[-10,-105],[-23,-115]],p.dark);
  oval(c,0,-117,10,12,p.accent);oval(c,1,-119,5,7,'#d9ffaf',null);
  path(c,[[-18,-100],[17,-101]],p.shade,2);path(c,[[-15,-93],[13,-94]],p.shade,2);
  for(const side of [-1,1]){
    const x=side*40;
    poly(c,[[x-15,-139],[x+8,-144],[x+20,-128],[x+15,-112],[x-11,-114],[x-20,-126]],p.armor);
    poly(c,[[x-14,-136],[x+6,-140],[x+13,-130],[x-12,-126]],p.light);
    joint(c,x,-107,8);
    poly(c,[[x-11,-115],[x+12,-115],[x+15,-89],[x+4,-81],[x-13,-87]],p.dark);
    joint(c,x,-83,7);
    c.save();c.translate(x,-83);if(pose==='attack'&&side===1)c.rotate(-.8);
    poly(c,[[-13,-4],[11,-5],[17,23],[7,32],[-13,28],[-18,11]],p.armor);
    poly(c,[[8,-2],[17,23],[8,29],[4,12]],p.shade);
    // Arm blades.
    poly(c,[[-13,1],[-26,9],[-17,15]],'#e3ece1');poly(c,[[-16,14],[-29,23],[-15,25]],'#e3ece1');
    poly(c,[[-10,27],[8,29],[14,40],[7,46],[-8,43],[-15,35]],p.dark);
    if(side===1){
      path(c,[[5,36],[28,-23]],'#82969b',7);path(c,[[5,36],[28,-23]],'#d3e5d9',2);
      poly(c,[[19,-13],[27,-32],[53,-39],[66,-22],[44,-8],[30,-8]],'#ccddd5');
      poly(c,[[28,-28],[51,-34],[60,-22],[42,-13],[33,-12]],'#7faeac');
      path(c,[[53,-39],[66,-22],[44,-8]],'#f0fff5',3);
    }
    c.restore();
  }
  // Get machine head, elongated white cheek guards and twin ears.
  poly(c,[[-23,-155],[-23,-177],[-11,-190],[10,-190],[27,-177],[28,-157],[13,-143],[-10,-144]],p.armor);
  poly(c,[[-22,-176],[-41,-195],[-31,-166],[-22,-158]],'#ecf0dc');
  poly(c,[[23,-177],[44,-197],[34,-168],[28,-156]],'#ecf0dc');
  poly(c,[[-18,-173],[17,-175],[22,-164],[15,-155],[-15,-155],[-22,-164]],p.dark);
  poly(c,[[-17,-168],[-3,-165],[-5,-159],[-16,-161]],p.eye,null);
  poly(c,[[3,-165],[19,-170],[16,-161],[5,-159]],p.eye,null);
  poly(c,[[-19,-157],[-9,-159],[-2,-148],[-8,-139],[-17,-145]],'#e1ecdf');
  poly(c,[[14,-159],[25,-160],[20,-145],[6,-138],[0,-148]],'#e1ecdf');
  poly(c,[[-5,-158],[6,-159],[10,-147],[3,-141],[-4,-146]],p.armor);
  poly(c,[[-7,-187],[4,-191],[12,-181],[5,-174],[-5,-177]],p.accent);
  path(c,[[-8,-181],[-14,-175]],p.light,1.5);
  if(pose==='attack')glow(c,0,-117,25,'#8aff91');
}

function enemyBody(c,p,kind,pose,t){
  const boss=kind==='boss', artillery=kind==='artillery';
  if(boss){
    for(const side of [-1,1]){
      poly(c,[[side*20,-140],[side*55,-180],[side*83,-195],[side*75,-146],[side*56,-153],[side*63,-111],[side*37,-122]],p.dark);
      path(c,[[side*25,-143],[side*57,-177],[side*78,-190]],p.accent,3);
      poly(c,[[side*53,-167],[side*70,-181],[side*65,-156]],p.armor);
    }
  }
  if(artillery){
    for(const side of [-1,1]){
      c.save();c.translate(side*36,-124);c.rotate(side*.28);
      poly(c,[[-9,10],[10,10],[11,-85],[-8,-88]],p.dark);
      box(c,-10,-90,23,14,p.armor);box(c,-6,-90,15,4,'#0c1623');
      path(c,[[5,-73],[5,-4]],p.light,2);
      box(c,-12,-19,25,15,p.shade);path(c,[[-7,-14],[8,-14]],p.accent,2);
      c.restore();
    }
  }
  legs(c,p,kind,t,pose);pelvis(c,p,kind);
  poly(c,[[-29,-135],[-13,-143],[21,-142],[35,-125],[30,-94],[16,-81],[-18,-83],[-34,-107]],p.armor);
  poly(c,[[-25,-131],[-10,-137],[15,-136],[25,-123],[22,-111],[-19,-109],[-30,-120]],p.light);
  poly(c,[[21,-135],[32,-124],[26,-102],[14,-110]],p.shade);
  poly(c,[[-19,-111],[20,-114],[21,-94],[12,-86],[-16,-90]],p.dark);
  if(boss){poly(c,[[-17,-123],[2,-129],[23,-121],[5,-106]],p.accent);oval(c,4,-118,7,7,p.red);glow(c,4,-118,14,p.red);}
  else {vent(c,-21,-125,12,10);vent(c,10,-128,13,10);box(c,-5,-129,9,9,p.accent);}
  // Segmented power piping around the waist.
  for(let n=-25;n<=25;n+=6)oval(c,n,-88-Math.abs(n)*.1,3,4,p.shade,INK,1);
  for(const side of [-1,1]){
    const x=side*43;
    oval(c,x,-123,16,18,p.armor);
    poly(c,[[x-13,-115],[x+11,-116],[x+15,-91],[x+5,-80],[x-14,-86]],p.shade);
    joint(c,x,-84,8);
    c.save();c.translate(x,-85);if(pose==='attack'&&side===1)c.rotate(-.65);
    poly(c,[[-13,-4],[12,-5],[18,22],[10,33],[-10,31],[-18,15]],p.armor);
    path(c,[[-9,1],[-13,15],[-8,24]],p.light,2);
    poly(c,[[-10,28],[9,29],[16,40],[7,48],[-10,44],[-15,35]],p.dark);
    if(side===1){
      poly(c,[[3,35],[17,27],[44,27],[52,33],[49,43],[16,46],[10,55],[1,54]],p.dark);
      box(c,43,31,boss?38:28,8,p.shade);box(c,boss?77:67,29,8,12,p.dark);
      oval(c,28,43,10,10,p.shade);oval(c,28,43,5,5,p.dark);
      if(pose==='attack'){poly(c,[[76,31],[99,24],[89,34],[105,40],[77,40]],p.accent,null);glow(c,84,35,18,p.accent);}
    }
    c.restore();
    if(boss||side===-1){
      poly(c,[[x-17,-134],[x-12,-145],[x+9,-149],[x+20,-137],[x+19,-120],[x-14,-119]],p.armor);
      for(let n=-1;n<=1;n++)poly(c,[[x+n*11-4,-139],[x+n*12,-158-(n===0?7:0)],[x+n*11+5,-140]],p.accent,INK,1.6);
    } else {
      poly(c,[[x-14,-141],[x+17,-141],[x+20,-107],[x-12,-104]],p.armor);
      path(c,[[x-10,-134],[x+12,-135],[x+15,-112]],p.light,2);
    }
  }
  // Rounded mono-eye helmet, brow and ribbed breathing hose.
  poly(c,[[-25,-151],[-29,-169],[-21,-185],[-6,-192],[14,-190],[29,-178],[32,-161],[22,-145],[-8,-142]],p.armor);
  poly(c,[[-23,-175],[-16,-185],[-3,-189],[8,-184],[-9,-178]],p.light);
  poly(c,[[13,-188],[27,-177],[29,-162],[20,-150],[14,-160]],p.shade);
  poly(c,[[-26,-169],[-10,-174],[29,-171],[30,-161],[9,-156],[-24,-158]],p.dark);
  oval(c,8,-165,boss?7:5,5,p.eye,INK,1);glow(c,8,-165,10,p.eye);
  poly(c,[[-11,-154],[10,-157],[20,-146],[12,-138],[-9,-140],[-17,-146]],p.shade);
  vent(c,-8,-151,18,9,p.dark,true);
  for(let n=0;n<5;n++)oval(c,-20+n*4,-153+n*2,3.2,4,p.light,INK,1.1);
  if(boss){poly(c,[[-17,-183],[-29,-204],[-4,-187]],p.accent);poly(c,[[17,-185],[37,-209],[29,-175]],p.accent);}
  else poly(c,[[0,-189],[5,-207],[9,-189]],p.armor);
}

/** Draw a complete 2D mecha sprite; use authored geometry while its raster loads. */
export function drawMech(ctx,kind,x,y,size,opts={}){
  kind = ({gundam:'nu',mazingerZ:'mazinger',shinGetter:'getter',huck:'huckebein',heavy:'artillery',grunt:'zaku'})[kind]||kind;
  if(drawRasterMech(ctx,kind,x,y,size,opts))return;
  if(!palettes[kind]){
    // Unavailable/loading artwork uses a neutral marker, never another robot.
    ctx.save();ctx.globalAlpha*=opts.alpha??1;ctx.strokeStyle='#7a9bb1';ctx.fillStyle='#14283a';ctx.lineWidth=1.5;
    const half=size*.23;ctx.beginPath();ctx.moveTo(x,y-size*.8);ctx.lineTo(x+half,y-size*.55);ctx.lineTo(x+half,y-size*.2);ctx.lineTo(x,y);ctx.lineTo(x-half,y-size*.2);ctx.lineTo(x-half,y-size*.55);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle='#90b4c7';ctx.font=`600 ${Math.max(9,size*.07)}px sans-serif`;ctx.textAlign='center';ctx.fillText('UNIT',x,y-size*.36);ctx.restore();return;
  }
  // Loading/failure fallback is a single held drawing. Do not briefly switch
  // to procedural limb rotation or sine motion before the raster is ready.
  const p=palettes[kind], time=0, pose='idle';
  const s=size/210;
  ctx.save();ctx.translate(x,y);ctx.scale(s*(opts.facing===-1?-1:1),s);ctx.globalAlpha*=opts.alpha??1;
  ctx.lineJoin='round';ctx.lineCap='round';
  if(opts.shadow!==false)oval(ctx,0,1,48,9,'#050b1c70',null);
  if(kind==='nu'||kind==='huckebein')gundamBody(ctx,p,kind,pose,time);
  else if(kind==='mazinger')mazingerBody(ctx,p,pose,time);
  else if(kind==='getter')getterBody(ctx,p,pose,time);
  else enemyBody(ctx,p,kind,pose,time);
  ctx.restore();
}

const terrainColors={plain:'#727d5a',grass:'#697b50',road:'#85898b',city:'#959a9c',building:'#959a9c',forest:'#566747',water:'#4d808d',mountain:'#74736c',base:'#92999b',space:'#0c1528',asteroid:'#1b2436',crater:'#686d6f',ruins:'#7b8081'};
const hash=(x,y)=>{let n=(Math.floor(x)*374761393+Math.floor(y)*668265263)>>>0;n=(n^(n>>>13))*1274126177;return((n^(n>>>16))>>>0)/4294967295;};

/** Detailed top-down terrain tile; no grid border, so the map owns grid rendering. */
export function drawTerrainFlat(c,terrain,x,y,w,h,opts={}){
  const type=typeof terrain==='string'?terrain:terrain?.type||'plain';
  const id=opts.index??Math.floor(x/w)+Math.floor(y/h)*23, q=hash(id,17);
  c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.translate(x,y);
  c.fillStyle=terrainColors[type]||terrainColors.plain;c.fillRect(0,0,w,h);
  const xx=w,yy=h;
  // Tile grain uses stable geometry, never random per frame.
  for(let i=0;i<7;i++){const a=hash(id,i+2),b=hash(id+7,i+3);c.fillStyle=i%2?'#a2b9bd08':'#0717251c';c.fillRect(a*w,b*h,Math.max(1,w*.08),Math.max(1,h*.035));}
  if(type==='road'){
    c.fillStyle='#5b727826';c.fillRect(0,h*.06,w,h*.035);c.fillRect(0,h*.9,w,h*.035);
    c.fillStyle='#c7c68e66';c.fillRect(w*.08,h*.48,w*.23,h*.035);c.fillRect(w*.58,h*.48,w*.24,h*.035);
    path(c,[[w*.12,h*.78],[w*.31,h*.72],[w*.37,h*.79]],'#141e2c',Math.max(.6,w*.015));
  } else if(type==='water'){
    for(let i=0;i<5;i++){const a=hash(id,i+44);path(c,[[w*(a*.4),h*(.15+i*.18)],[w*(a*.4+.24),h*(.13+i*.18)],[w*(a*.4+.39),h*(.15+i*.18)]],i%2?'#3c8a993d':'#6aa6b62a',Math.max(1,w*.025));}
  } else if(type==='forest'){
    for(let i=0;i<6;i++){
      const a=(.14+hash(id,i+22)*.72)*w,b=(.24+hash(id+5,i+6)*.65)*h,r=w*(.13+hash(id,i)*.06);
      oval(c,a+2,b+3,r,r*.75,'#112c30',null);
      poly(c,[[a-r,b],[a-r*.6,b-r*.7],[a-r*.35,b-r*.7],[a,b-r*1.6],[a+r*.4,b-r*.7],[a+r,b],[a,b+r*.2]],i%2?'#345e51':'#3c6a56','#173a39',Math.max(.6,w*.015));
      path(c,[[a,b-r*1.3],[a-r*.3,b-r*.45],[a-r*.7,b-r*.2]],'#5e8c684f',Math.max(.6,w*.02));
    }
  } else if(['city','building','base','ruins'].includes(type)){
    const bw=w*(type==='base'?.76:.52+q*.18), bh=h*.58, bx=(w-bw)/2,by=h*.24,depth=h*.14;
    c.fillStyle='#0c1e2e66';c.fillRect(bx+depth,by+depth,bw,bh);
    poly(c,[[bx,by+depth],[bx+bw,by+depth],[bx+bw,by+bh],[bx,by+bh]],'#253747','#1b2c3a',Math.max(.7,w*.02));
    poly(c,[[bx+bw,by],[bx+bw+depth*.65,by+depth],[bx+bw+depth*.65,by+bh+depth],[bx+bw,by+bh]],'#263d4a','#1b2c3a',Math.max(.7,w*.02));
    poly(c,[[bx,by],[bx+bw,by],[bx+bw,by+bh],[bx,by+bh]],type==='base'?'#627b86':'#506675','#263b49',Math.max(.8,w*.025));
    c.strokeStyle='#8ca2a66b';c.lineWidth=Math.max(.6,w*.015);c.strokeRect(bx+w*.05,by+h*.05,bw-w*.1,bh-h*.1);
    if(type==='base'){
      oval(c,bx+bw/2,by+bh/2,w*.16,h*.15,'#263e50','#b9ccac',Math.max(.7,w*.015));
      path(c,[[bx+bw/2-w*.05,by+bh*.35],[bx+bw/2-w*.05,by+bh*.65]],'#b9ccac',Math.max(1,w*.035));
      path(c,[[bx+bw/2+w*.05,by+bh*.35],[bx+bw/2+w*.05,by+bh*.65]],'#b9ccac',Math.max(1,w*.035));
      path(c,[[bx+bw/2-w*.05,by+bh*.5],[bx+bw/2+w*.05,by+bh*.5]],'#b9ccac',Math.max(1,w*.035));
    } else {
      box(c,bx+bw*.22,by+bh*.25,bw*.4,bh*.25,'#2b424e','#71929c',Math.max(.5,w*.01));
      for(let i=0;i<3;i++)box(c,bx+bw*.18+i*bw*.24,by+bh+h*.02,bw*.1,h*.055,i%2?'#c1cfa475':'#70adb178',null);
    }
    if(type==='ruins'){
      poly(c,[[bx,by],[bx+bw*.4,by+bh*.4],[bx+bw*.8,by],[bx+bw,by+bh*.7],[bx+bw*.6,by+bh],[bx+bw*.2,by+bh*.5]],'#1e2a36',null);
      for(let i=0;i<4;i++){const rx=hash(id,i+9)*w,ry=hash(id,i+7)*h;box(c,rx,ry,w*.1,h*.07,'#677170','#2d3b43',.6);}
    }
  } else if(['mountain','asteroid','crater'].includes(type)){
    const pts=[[w*.09,h*.6],[w*.18,h*.32],[w*.36,h*.18],[w*.65,h*.21],[w*.87,h*.49],[w*.75,h*.79],[w*.46,h*.88],[w*.21,h*.79]];
    poly(c,pts,type==='asteroid'?'#5a5861':'#62696d','#2c3945',Math.max(.8,w*.02));
    poly(c,[[w*.18,h*.32],[w*.36,h*.18],[w*.62,h*.22],[w*.45,h*.43],[w*.23,h*.55]],'#8b8c876a',null);
    poly(c,[[w*.45,h*.43],[w*.62,h*.22],[w*.87,h*.49],[w*.75,h*.79],[w*.53,h*.72]],'#353d4b88',null);
    oval(c,w*.44,h*.58,w*.14,h*.11,'#343b47','#73787b',Math.max(.6,w*.01));
    path(c,[[w*.35,h*.25],[w*.32,h*.44],[w*.46,h*.6]],'#a2a09635',Math.max(.6,w*.015));
  } else if(type==='space'){
    for(let i=0;i<4;i++){const a=hash(id,i+3)*w,b=hash(id+7,i+8)*h;c.fillStyle=i%2?'#acbfd36b':'#d1edffad';c.fillRect(a,b,i===0?1.4:.7,i===0?1.4:.7);}
  } else {
    for(let i=0;i<3;i++){const a=hash(id,i+45)*w,b=hash(id+3,i+29)*h;path(c,[[a,b],[a+w*.05,b-h*.06],[a+w*.1,b]],'#6395753b',Math.max(.6,w*.013));}
  }
  c.restore();
}

/** Isometric tile. x,y is diamond bounding-box top-left; structures rise above it. */
export function drawTerrain(c,terrain,x,y,w,h,opts={}){
  let type=typeof terrain==='string'?terrain:terrain?.type||'plain';
  type=({urban:'city',rock:'mountain',station:'base',void:'space',debris:'asteroid'})[type]||type;
  const id=opts.index??Math.floor(x/w)+Math.floor(y/h)*23;
  const iso=(u,v,z=0)=>[w*.5+(u-v)*w*.5,(u+v)*h*.5-z];
  const urban=/city|fortress|base/.test(String(opts.environment||'city'));
  c.save();c.translate(x,y);
  const ground=type==='plain'&&urban?'#8b9293':terrainColors[type]||terrainColors.plain;
  poly(c,[[w*.5,0],[w,h*.5],[w*.5,h],[0,h*.5]],ground,null);
  // Subtle facets and erosion on the ground surface.
  poly(c,[iso(.03,.04),iso(.92,.04),iso(.85,.31),iso(.25,.47)],'#9daeb509',null);
  for(let i=0;i<3;i++){
    const u=.1+hash(id,i+2)*.75,v=.1+hash(id,i+7)*.75;
    path(c,[iso(u,v),iso(Math.min(.95,u+.1),v)],'#0c213827',Math.max(.5,w*.012));
  }
  if(urban&&['plain','city','building','base'].includes(type)){
    for(const a of [.02,.49,.98]){
      path(c,[iso(a,0),iso(a,1)],'#626c7138',Math.max(.4,w*.009));
      path(c,[iso(0,a),iso(1,a)],'#d5d9d52e',Math.max(.4,w*.009));
    }
    if(type==='plain'){
      // Expansion joints, drainage grate and concrete wear.
      if(id%4===0){for(let a=.64;a<.88;a+=.06)path(c,[iso(a,.8),iso(a,.94)],'#4b55598c',Math.max(.6,w*.015));}
      path(c,[iso(.12,.21),iso(.3,.22),iso(.35,.3)],'#d8dcda32',Math.max(.5,w*.01));
    }
  }
  if(type==='road'){
    poly(c,[iso(0,.15),iso(1,.15),iso(1,.85),iso(0,.85)],'#555b5e',null);
    path(c,[iso(0,.15),iso(1,.15)],'#d0d4d2ae',Math.max(.7,w*.018));
    path(c,[iso(0,.85),iso(1,.85)],'#333d43',Math.max(.7,w*.018));
    for(const lane of [.34,.65]){
      path(c,[iso(.12,lane),iso(.34,lane)],'#d4d8d4a8',Math.max(.5,w*.012));
      path(c,[iso(.62,lane),iso(.84,lane)],'#d4d8d4a8',Math.max(.5,w*.012));
    }
    path(c,[iso(0,.5),iso(1,.5)],'#969b956b',Math.max(.5,w*.01));
    for(const a of [.06,.27,.48,.69,.9])path(c,[iso(a,.02),iso(a,.11)],'#667276',Math.max(.6,w*.013));
  }else if(type==='water'){
    for(let i=0;i<4;i++){
      const u=.12+hash(id,i+3)*.55,v=.1+i*.2;
      path(c,[iso(u,v),iso(u+.2,v),iso(u+.25,v+.025)],i%2?'#67b9cb40':'#3d849d55',Math.max(.6,w*.014));
    }
  }else if(type==='space'){
    for(let i=0;i<5;i++){
      const p=iso(.1+hash(id,i+31)*.8,.1+hash(id,i+72)*.8);c.fillStyle=i%2?'#96c4e07d':'#c9e7ffad';c.fillRect(p[0],p[1],i===0?1.2:.7,i===0?1.2:.7);
    }
  } else if(type==='forest'){
    let tree=0;
    for(const [u,v,ht] of [[.28,.3,.23],[.7,.34,.28],[.46,.72,.25],[.76,.76,.19]]){
      const [tx,ty]=iso(u,v),th=w*ht,tw=w*.14;
      oval(c,tx+1,ty+1,tw*1.2,tw*.43,'#15231570',null);
      box(c,tx-w*.012,ty-th*.35,w*.025,th*.35,'#5b5c46',null);
      const crown=[];
      for(let i=0;i<14;i++){const angle=i/14*Math.PI*2,rad=tw*(.74+hash(id+tree,i+10)*.3);crown.push([tx+Math.cos(angle)*rad,ty-th*.7+Math.sin(angle)*rad*.8]);}
      poly(c,crown,'#344c31','#2b422c',Math.max(.4,w*.009));
      for(let i=0;i<9;i++){
        const ang=i/9*Math.PI*2,r=tw*(.15+hash(id,i+tree)*.52),cx=tx+Math.cos(ang)*r,cy=ty-th*.7+Math.sin(ang)*r*.7;
        oval(c,cx,cy,tw*.3,tw*.24,i%3===0?'#7e8f5969':i%3===1?'#536d438e':'#65814e7a',null);
      }
      tree++;
    }
  }else if(['city','building','base','ruins'].includes(type)){
    const isBase=type==='base';
    const z=isBase?w*.17:w*(.29+hash(id,6)*.26),lo=isBase?.1:.2,hi=isBase?.9:.81;
    const a=iso(lo,lo,z),b=iso(hi,lo,z),d=iso(lo,hi,z),e=iso(hi,hi,z),b0=iso(hi,lo),d0=iso(lo,hi),e0=iso(hi,hi);
    // The roof and both visible walls are distinct materials.
    poly(c,[d,e,e0,d0],isBase?'#8a9698':'#889399','#56646c',Math.max(.5,w*.012));
    poly(c,[b,e,e0,b0],isBase?'#5e747d':'#536a79','#4d5b64',Math.max(.5,w*.012));
    poly(c,[a,b,e,d],isBase?'#acc7c4':'#9ca9a9','#697d80',Math.max(.7,w*.016));
    path(c,[a,b,e,d,a],'#d2dcda',Math.max(.7,w*.022));
    path(c,[iso(lo+.04,lo+.04,z),iso(hi-.04,lo+.04,z),iso(hi-.04,hi-.04,z),iso(lo+.04,hi-.04,z),iso(lo+.04,lo+.04,z)],'#697b7b',Math.max(.6,w*.012));
    // Rooftop service box.
    if(!isBase){
      const sz=z+w*.05;
      poly(c,[iso(.32,.32,sz),iso(.52,.32,sz),iso(.52,.52,sz),iso(.32,.52,sz)],'#aeb8b5','#657577',Math.max(.5,w*.009));
      poly(c,[iso(.32,.52,sz),iso(.52,.52,sz),iso(.52,.52,z),iso(.32,.52,z)],'#7a8586',null);
      for(const aa of [.35,.41,.47])path(c,[iso(aa,.36,sz+.3),iso(aa,.48,sz+.3)],'#566a6c',Math.max(.6,w*.013));
      poly(c,[iso(.58,.49,z+.6),iso(.71,.49,z+.6),iso(.71,.67,z+.6),iso(.58,.67,z+.6)],'#596e75','#c0cbc8',Math.max(.5,w*.009));
      for(let row=0;row<Math.max(2,Math.floor(z/(w*.065)));row++){
        for(let col=0;col<4;col++){
          const zz=w*.04+row*w*.062,u=.255+col*.13;
          path(c,[iso(u,hi,zz),iso(u+.073,hi,zz)],hash(id+row,col)>.5?'#2c4650d9':'#3f5c66d9',Math.max(1,w*.035));
          path(c,[iso(hi,u,zz),iso(hi,u+.073,zz)],'#263f50dc',Math.max(1,w*.035));
        }
      }
    }else{
      const circ=[];for(let i=0;i<30;i++){const an=i/30*Math.PI*2;circ.push(iso(.5+Math.cos(an)*.23,.5+Math.sin(an)*.23,z+.5));}
      poly(c,circ,'#8baaa9','#e5e7d4',Math.max(.7,w*.018));
      path(c,[iso(.42,.37,z+1),iso(.42,.63,z+1)],'#e5e7d4',Math.max(1,w*.033));
      path(c,[iso(.58,.37,z+1),iso(.58,.63,z+1)],'#e5e7d4',Math.max(1,w*.033));
      path(c,[iso(.42,.5,z+1),iso(.58,.5,z+1)],'#e5e7d4',Math.max(1,w*.033));
      for(const u of [.15,.85]){const pp=iso(u,.85,z);oval(c,pp[0],pp[1],w*.025,w*.018,'#d2ebca',null);}
    }
    if(type==='ruins'){
      poly(c,[iso(.22,.22,z),iso(.5,.32,z),iso(.4,.5,z*.4),iso(.7,.4,z*.6),iso(.8,.8,z),iso(.55,.7,z*.3),iso(.3,.8,z)],'#1a2c39',null);
    }
  }else if(['mountain','asteroid','crater'].includes(type)){
    const [cx,cy]=iso(.5,.5),rock=type==='asteroid',height=w*(rock?.26:.38),rw=w*.31;
    poly(c,[[cx-rw,cy],[cx-rw*.65,cy-height*.52],[cx-rw*.13,cy-height],[cx+rw*.5,cy-height*.72],[cx+rw,cy],[cx+rw*.2,cy+h*.22]],rock?'#65616a':'#6b7474','#303e49',Math.max(.7,w*.017));
    poly(c,[[cx-rw*.13,cy-height],[cx+rw*.5,cy-height*.72],[cx+rw,cy],[cx+rw*.2,cy+h*.22],[cx+rw*.18,cy-height*.38]],rock?'#454552':'#47575e',null);
    poly(c,[[cx-rw*.65,cy-height*.52],[cx-rw*.13,cy-height],[cx+rw*.18,cy-height*.38],[cx-rw*.4,cy-height*.3]],'#acada542',null);
    if(rock)oval(c,cx-rw*.15,cy-height*.4,rw*.21,height*.14,'#3c3c4c','#818089',Math.max(.5,w*.01));
  }else if(!(urban&&type==='plain')){
    for(let i=0;i<3;i++){
      const p=iso(.15+hash(id,i+24)*.6,.15+hash(id+5,i+32)*.6);
      path(c,[[p[0]-w*.025,p[1]],[p[0],p[1]-w*.04],[p[0]+w*.025,p[1]]],'#64867355',Math.max(.5,w*.01));
    }
  }
  c.restore();
}

/** Layered wide side-view battlefield. scenarioType: city/space/base. */
export function drawBattleBackground(c,w,h,scenarioType='city',time=0){
  if(drawRasterBattleBackground(c,w,h,scenarioType))return;
  const space=/space|orbit|우주|궤도/.test(String(scenarioType));
  const base=/base|fortress|final|기지|최종/.test(String(scenarioType));
  c.save();
  const sky=c.createLinearGradient(0,0,0,h);sky.addColorStop(0,space?'#080d25':base?'#191e38':'#173045');sky.addColorStop(.6,space?'#1b2850':base?'#524050':'#698a8e');sky.addColorStop(1,space?'#19294c':base?'#242d42':'#b1b3a2');c.fillStyle=sky;c.fillRect(0,0,w,h);
  if(space){
    for(let i=0;i<100;i++){const x=hash(i,11)*w,y=hash(i,19)*h;const a=.3+hash(i,4)*.7;c.fillStyle=`rgba(205,224,255,${a})`;c.fillRect(x,y,i%7===0?2:1,i%7===0?2:1);}
    const px=w*.78,py=h*.62,r=h*.62;
    const pg=c.createRadialGradient(px-r*.3,py-r*.4,r*.02,px,py,r);pg.addColorStop(0,'#779dba');pg.addColorStop(.35,'#4c7696');pg.addColorStop(.8,'#244362');pg.addColorStop(.97,'#132b4d');pg.addColorStop(1,'#6ab2d2');
    oval(c,px,py,r,r,pg,null);c.save();c.beginPath();c.arc(px,py,r,0,Math.PI*2);c.clip();
    for(let i=0;i<9;i++){c.strokeStyle=`rgba(180,213,221,${.07+hash(i,2)*.12})`;c.lineWidth=h*.04; c.beginPath();c.ellipse(px-r*.05,py-r*.66+i*r*.19,r*.95,r*.16,-.25,0,Math.PI*2);c.stroke();}
    c.restore();glow(c,px-r*.73,py-r*.6,h*.16,'#8ae5ef33');
    for(let i=0;i<8;i++){const x=hash(i,51)*w,y=hash(i,4)*h*.8,rs=h*(.016+hash(i,8)*.035);poly(c,[[x-rs,y],[x-rs*.5,y-rs*.7],[x+rs*.6,y-rs],[x+rs,y+rs*.4],[x,y+rs]],'#272e43','#41495c',1);}
  } else {
    // Diffuse clouds.
    for(let i=0;i<8;i++){const x=hash(i,30)*w,y=hash(i,31)*h*.42;const g=c.createRadialGradient(x,y,0,x,y,w*.2);g.addColorStop(0,base?'#a48b9a14':'#c1d3ce24');g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(x-w*.2,y-w*.2,w*.4,w*.4);}
    // Mountains and city in four atmospheric perspective layers.
    for(let layer=0;layer<3;layer++){
      const y=h*(.48+layer*.09),depth=h*(.1+layer*.06),bw=w*(.045+layer*.012);
      const col=base?['#3a344a','#303045','#252e40'][layer]:['#637c80','#49636c','#314d5a'][layer];
      for(let i=-1;i<w/bw+1;i++){
        const hh=depth*(.25+hash(i+30,layer+66));
        c.fillStyle=col;c.fillRect(i*bw,y-hh,bw*.86,h-y+hh);
        if(layer>0){c.fillStyle=base?'#f2ad6b35':'#acc9c732';for(let wi=0;wi<3;wi++)for(let hi=0;hi<Math.floor(hh/(h*.025));hi++){if(hash(i*7+wi,hi+layer)>.35)c.fillRect(i*bw+bw*(.12+wi*.23),y-hh+h*.012+hi*h*.025,bw*.09,h*.009);}}
        if(i%3===0){path(c,[[i*bw+bw*.3,y-hh],[i*bw+bw*.3,y-hh-h*.035]],col,2);}
      }
    }
    const ground=c.createLinearGradient(0,h*.71,0,h);ground.addColorStop(0,base?'#333542':'#42535d');ground.addColorStop(1,'#121f32');c.fillStyle=ground;c.fillRect(0,h*.71,w,h*.29);
    path(c,[[0,h*.71],[w,h*.71]],base?'#926f6a':'#98b6b27a',2);
    // Road panel lines converge toward a high vanishing point.
    for(let i=-4;i<13;i++)path(c,[[w*.5+(i-4)*w*.035,h*.72],[(i-2)*w*.16,h]],'#8c9f9b19',1);
    for(let i=0;i<4;i++){const y=h*.74+(i*i)*h*.025;path(c,[[0,y],[w,y]],'#9ea9a21c',1);}
    if(base){
      for(let i=0;i<5;i++){const x=(.08+i*.21)*w;const ph=(time*.25+i)%1;glow(c,x,h*.7-ph*h*.2,h*.07,'#ff8d3918');}
    }
  }
  // Atmospheric foreground vignette keeps white armor readable.
  const vg=c.createRadialGradient(w*.5,h*.46,h*.1,w*.5,h*.5,w*.7);vg.addColorStop(0,'transparent');vg.addColorStop(1,'#030919a3');c.fillStyle=vg;c.fillRect(0,0,w,h);
  c.restore();
}

/** Small hand-drawn pilot avatar, used as a cut-in/portrait fallback. */
export function drawPilot(c,kind,x,y,size,opts={}){
  if(drawRasterPilot(c,kind,x,y,size,opts))return;
  const colors={nu:['#a07755','#dad8c9'],mazinger:['#182d48','#e7e7df'],getter:['#202c39','#c83843'],huckebein:['#b7b5c1','#34476b'],zaku:['#354554','#768773'],artillery:['#352f36','#a38976'],boss:['#f2d2b6','#5c2c42']};
  if(opts.pilotId||!colors[kind]){c.save();const w=opts.width||size,h=opts.height||size;c.fillStyle='#152a3a';c.fillRect(x,y,w,h);c.strokeStyle='#486276';c.strokeRect(x+1,y+1,w-2,h-2);c.fillStyle='#7a97ab';c.textAlign='center';c.font=`500 ${Math.max(9,h*.12)}px sans-serif`;c.fillText('PILOT',x+w/2,y+h*.56);c.restore();return;}
  const [hair,suit]=colors[kind];
  c.save();c.translate(x,y);c.scale(size/100,size/100);c.beginPath();c.rect(0,0,100,100);c.clip();
  const bg=c.createLinearGradient(0,0,100,100);bg.addColorStop(0,'#18334d');bg.addColorStop(1,'#0c172b');c.fillStyle=bg;c.fillRect(0,0,100,100);
  for(let i=0;i<5;i++)path(c,[[i*30-30,100],[i*30+40,0]],'#7ab7ca15',5);
  poly(c,[[10,100],[21,77],[39,70],[61,70],[83,80],[94,100]],suit);
  poly(c,[[39,65],[59,65],[63,78],[51,86],[37,77]],'#cc9b7e');
  poly(c,[[29,32],[39,19],[61,20],[74,34],[69,58],[60,71],[47,76],[33,66],[27,48]],'#e7bd9b');
  poly(c,[[62,28],[72,35],[67,57],[58,69],[48,72],[62,60]],'#c58f76',null);
  poly(c,[[25,49],[23,31],[31,18],[48,12],[66,17],[78,30],[74,48],[68,43],[66,31],[58,39],[51,28],[43,37],[37,29],[31,43],[29,51]],hair);
  path(c,[[35,46],[45,44]],'#352d32',2);path(c,[[54,44],[64,46]],'#352d32',2);
  poly(c,[[34,49],[44,48],[43,52],[36,52]],'#f7e9db',null);poly(c,[[54,48],[64,49],[61,53],[55,52]],'#f7e9db',null);
  box(c,40,48,3,5,'#273d4c',null);box(c,56,48,3,5,'#273d4c',null);
  path(c,[[50,49],[48,58],[52,59]],'#a96e5c',1.2);path(c,[[43,64],[55,63]],'#7c4f48',1.4);
  poly(c,[[34,74],[48,85],[39,98],[27,80]],'#f2eee3');poly(c,[[62,74],[51,85],[61,98],[73,80]],'#f2eee3');
  if(opts.speaking){poly(c,[[45,63],[55,63],[51,68],[46,67]],'#7c3643',null);}
  c.restore();
}

export const MECH_COLORS=Object.fromEntries(Object.entries(palettes).map(([k,v])=>[k,v.accent]));
