import {MOTIONS,sampleMotion,getHandAnchor} from './motions.js';
import {characterProfile} from './characters.js';
import {CHARACTER_HEADS} from './character-heads.js';
import {NATIVE_PALETTE} from './native-art.js';
/**
 * Native-pixel sprite atlas for the browser recreation.
 * Reference pixels: publicly displayed 320×224 Dodge Danpei school capture,
 * Libretro thumbnails. Six isolated poses are encoded below; missing animation
 * poses are newly authored, using the same indexed palette and a reference
 * head. They are NOT a recovered original animation sheet.
 * Runtime animation selects whole cached bitmaps: no limb interpolation,
 * rotations, sprite scaling, filters, or antialiased raster operations.
 */
const ALPHABET='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const NATIVE={"tongki":{"width":41,"height":39,"palette":[null,"#000000","#00fc00","#206c00","#480000","#484848","#680000","#902420","#909090","#b00000","#f89068","#f8b468","#f8fcf8"],"rows":["00000000000000000000000000000000000000000","00000000000000000000000000000000000000000","00000000000444440000440000000000000000000","00000000099999994444044000000000000000000","00000000999999999944444400000000000000000","00000009044444999999444440000000000000000","000000000449999C99C9444440000000000000000","000000004999999CCCC9944444000000000000000","0000000499999CCC9999944444000000000000000","000000499449C9999999944444000000000000000","000000944099C99999CCC88444000000000000000","000009409999999CCC1CA87440000000000000000","00000009999999CCC1AAA4A740000000000000000","00000094444991CCA117A7A740000000000000000","000000000999981AA1AAAAA417700000000000000","0000000094499711AAC81A777AA70000000000000","00000000940447AAAC111777AAA70000000000000","0000000000400077A11775111AA70000000000000","0000000000000177777551116671C000000000000","000000000001161AAA715116667CC300000000000","0000000000077661AAA71716611C3230000000000","00BBB0B0007AA71111117AAA11C3223300BBB0B00","00000000007AA7110007AAA713322227000000000","00000000000771000007AA733222327A700011000","000000000000000000007713222337AAA71111100","0000000000000000000000137AA317AAAA1151100","000000000000000000000017AAA7017AA71155100","000000000000000000000017AAA70011111155810","000000000000000000000011AA61000000115C810","00BBB0B000BBB0B000BBB0B1166610B000B188100","00000000000000000000000111661100000011000","00000000000000000000000011666110000000000","00000000000000000000000001166151000000000","00000000000000000000000000111551100000000","000000000000000000000000001CC511000000000","000000000000000000000000018CC110000000000","00000000000000000000000000111100000000000","00000000000000000000000000000000000000000","00000000000000000000000000000000000000000"]},"greenStep":{"width":27,"height":37,"palette":[null,"#000000","#00fc00","#202420","#206c00","#484848","#680000","#902420","#909090","#f89068","#f8fcf8"],"rows":["000000000000000030000000000","000000000000000330300000000","000000000000333333300000000","000000000033333333333000000","000000000333333333333000000","000000000333333333333300000","007700003333333333333300000","779970003333399933393300000","619970003338AA1AAAAA1800000","61970000338AA19199911800000","111000000388991119719700000","10000000033397AA19779700000","000000000797999991997000000","000000000077799177997000000","000000000011779999970000000","000000000179717777700000000","000000001799711771100000000","000000001799755511770007700","000000017661115551997779970","000000011661AA1119916619970","000000001166177A17916619700","AA0000001111799700111111000","000000001411799700011100000","000000014441777000000000000","000000014222114000000000000","000000014422244400000000000","000000001442228400000000000","000000000144AA9710000000000","000000000018999910000000000","000000000001799971000000000","000000000000779991000000000","000000000000119991000000000","000000000000116611000000000","000000000000116611000000000","000000000101166110000000000","000010333331161333300000000","000133333333113333330000000"]},"greenRun":{"width":26,"height":43,"palette":[null,"#000000","#00fc00","#202420","#206c00","#484848","#680000","#902420","#909090","#f89068","#f8fcf8"],"rows":["00000000000000116610000000","00000000000000116610000000","00000000000101166110000000","00000010333331161330000000","00000133333333113330000000","00000133333333311333330000","00000133333333331333330000","00000133331338383333330000","00000133317113383371330000","00000013379971811971300000","00000013371AAAAAAA31300000","00000011AA9119999117000000","00000007197AA1991A70000000","000000097978A1991870000000","00000007999999979970000000","00000000779997199770000000","00000011117799997700000000","00000179717177770000000000","00001799711771100000000000","00001799755511770007700000","00017661115551997779970000","00011661AA1119916619970000","00001166177A17916619700000","00001111799744111111000000","00000011799744411100000000","00000011777244200000000000","00000014112A77400000000000","0000000142A799700000000000","00000001187999970000000000","00011117111799997000000000","00111177711179997000000000","00111177771117961000000000","00111177710011161000000000","00111117100001166100000000","00188811000001166100000000","00188101011011166551000000","00188101010101165518100000","00111010101010111181100000","00010101010101111811000000","00001010101010118110000000","00000001010100011100000000","00000000000000000000000000","00000000000000000000000000"]},"greenIdle":{"width":32,"height":43,"palette":[null,"#000000","#00fc00","#202420","#206c00","#484848","#680000","#902420","#909090","#f89068","#f8b468","#f8fcf8"],"rows":["00000000000000000000000000000000","00000000000000000000000000000000","00000000000000000000000000000000","00000001333333333300000000000000","00000001333333333330000000000000","00000001999399993331000000000000","00000001BBBB3BBBB331B00000000000","000000081BBBB11BB881100000000000","00000003919911999887BB0000000000","000000079999999993971B0000000000","00000007997779999797B00000000000","00000000799999997171111000000000","00000000079999771755179000000000","00000000007777177551799000000000","00000000011771791551799000000000","00000000771111115555179000000000","00000007771111555555117700000000","000000117711155551111B1179000000","0007776617711511111BBB1666700000","00797976177111111BB7716661110000","00799771111001BBBB79966611100000","007979711000001BBB79971111000000","0007771000000041BB79971110000000","00000000000004444447744841000000","00000000000044422222222481000000","00000000000482222222224B81000000","0000000000799BB22242222484100000","000000000799999B24442BBB84100000","00000000099999778444879771000000","00000000009977100000799997000000","00000000066661100000799997000000","00000000016661110000079997100000","00000000001666110000079997100000","00000000001661110000001116100000","00000000881111110000001166610000","00000008BB8111011101101166660000","00000008B88811001101010116661000","00000AA11111100010101A1885551110","00000000000000000101018BBBB81110","00000000000000000010108BBBBB8110","00000000000000000001011111111100","00000000000000000000000000000000","00000000000000000000000000000000"]},"yellowRun":{"width":30,"height":48,"palette":[null,"#000000","#202420","#902420","#909090","#b06c00","#f89068","#f8d800","#f8fcf8"],"rows":["000000000000000000000000000000","000000000000000000000000000000","000000000000000000000000000000","000000000000000000000000000000","000000000000000000000000000000","000000002222110000000000000000","000000222222221000000000000000","000002222222222100000000000000","000022222222222100000000000000","000022222222222210000000000000","000022622222222210000000000000","000026888446662210000000000000","000022888842462210000000000000","000026266626884210000000000000","000032266222644412000000000000","000032836288261332200000000000","000036636666661632222000000000","000003662266633352222000000000","000003666666331771322200000000","000000366633313753666310000000","000000133333137753666631000000","000003311555577771366663100000","000033315557777775133666310000","000553315577775551111366310000","333775331575551111157773310000","636375331151111133577755100000","663355110011111366777551000000","636311000001111366355110000000","333100000005111366351100000000","000000000055555533554510000000","000000000555777777775410000000","000000005477777777758410000000","000000036688777577775451000000","000000366666875557888451000000","000003666663345554363310000000","000003666331000003666631000000","000005777751000003666631000000","000000577755100000366631000000","000000057775100000366635100000","000000057755100000055575510000","000004455555100000055777510000","000048845555511011015777751000","000048444555511010105577751000","000011111111110101014477755100","000000000010101010148888455100","000000000001010101048888845100","000000000000001010111111111000","000000000000000000000000000000"]},"yellowBack":{"width":26,"height":39,"palette":[null,"#000000","#202420","#902420","#909090","#b06c00","#f89068","#f8b468","#f8d800","#f8fcf8"],"rows":["00000000000000000000000000","00000000000000000000000000","00000000000000000000000000","00000000000000000000000000","00000000000001222000000000","00000000000122222220000000","00000000122222224422000000","00000001222422229442200000","00000001224499949222220000","00000012242222222222220000","00000012222222222222220000","00000012222222222222220000","00000012222222224944220000","00000012442224999942200000","00000001999999943262000000","00000000149994226263000000","00000000012222223663000000","00000000011222222630000000","00000000111222226300000000","00000001558312331000000000","00000015588883666300000000","00000111111553666650000000","00000111111111366885000000","00001111111111335886300000","00001588555119031556300000","00715888859555930113707700","70015888888999663307000070","00015558888596666500000000","00001555555436688500000000","00001115555333588500000000","00011111101101588500000000","00015558841011588500000000","00144455881101588500000000","00011111111015958880000000","00000101010114955889000000","00000000101011111111000000","00000000000000000000000000","00000000000000000000000000","00000000000000000000000000"]}};
const C={outline:'#000000',dark:'#202420',skin:'#f89068',light:'#f8b468',shade:'#902420',deep:'#680000',white:'#f8fcf8',grey:'#909090',red:'#b00000',bright:'#b00000',green:'#00fc00',greenShade:'#206c00',yellow:'#f8d800',yellowShade:'#b06c00',blue:'#0048d8'};
const FRAMES=Object.fromEntries(Object.entries(MOTIONS).map(([pose,clip])=>[pose,1+Math.max(...clip.frames.map(f=>f.frame))]));
function raster(w=40,h=44){return {w,h,p:new Array(w*h).fill(null)};}
function pixel(g,x,y,c){x=Math.round(x);y=Math.round(y);if(x>=0&&x<g.w&&y>=0&&y<g.h)g.p[y*g.w+x]=c;}
function rect(g,x,y,w,h,c){for(let j=0;j<h;j++)for(let i=0;i<w;i++)pixel(g,x+i,y+j,c);}
function polygon(g,pts,c){let minx=Math.floor(Math.min(...pts.map(p=>p[0]))),maxx=Math.ceil(Math.max(...pts.map(p=>p[0]))),miny=Math.floor(Math.min(...pts.map(p=>p[1]))),maxy=Math.ceil(Math.max(...pts.map(p=>p[1])));for(let y=miny;y<=maxy;y++)for(let x=minx;x<=maxx;x++){let yes=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){let a=pts[i],b=pts[j];if((a[1]>y+.5)!==(b[1]>y+.5)&&(x+.5)<(b[0]-a[0])*(y+.5-a[1])/(b[1]-a[1])+a[0])yes=!yes;}if(yes)pixel(g,x,y,c);}}
function shape(g,pts,c){const q=raster(g.w,g.h);polygon(q,pts,c);for(let y=0;y<q.h;y++)for(let x=0;x<q.w;x++)if(q.p[y*q.w+x])for(const [dx,dy]of[[0,-1],[0,1],[-1,0],[1,0]])pixel(g,x+dx,y+dy,C.outline);for(let y=0;y<q.h;y++)for(let x=0;x<q.w;x++)if(q.p[y*q.w+x])pixel(g,x,y,c);}
function paintHead(g,x,y,kind,team,pose){
 const profile=characterProfile(team,kind),head=CHARACTER_HEADS[profile.headKey]||CHARACTER_HEADS.danpei;
 // Character heads meet the same collar/chin attachment, not the same top
 // edge. Their actual width and hair height remain integer source pixels.
 const left=Math.round(x+8-head.anchor[0]),top=Math.round(y+20-head.anchor[1]);
 head.rows.forEach((row,yy)=>[...row].forEach((value,xx)=>{if(value==='0')return;const col=NATIVE_PALETTE[ALPHABET.indexOf(value)];if(col&&col!=='transparent')pixel(g,left+xx,top+yy,col);}));
}
function uniform(team){return team===0?{shirt:C.white,shade:C.grey,shorts:C.green,shortShade:C.greenShade,shoe:C.red}:{shirt:C.yellow,shade:C.yellowShade,shorts:C.yellow,shortShade:C.yellowShade,shoe:C.blue};}
function makeDownFrame(team,kind,f){
 if(f===0)return makeFrame(team,kind,'hurt',0);
 if(f===1)return makeFrame(team,kind,'duck',1);
 const profile=characterProfile(team,kind),g=raster(48,48),u=uniform(team),hair=profile.headKey==='danpei'?C.red:profile.headKey==='taiga'?'#906c00':profile.headKey==='chinnen'?C.grey:C.dark;
 // A separate prone drawing, not a rotated upright sprite.
 shape(g,[[17,35],[30,35],[34,40],[29,45],[17,45],[13,41]],u.shirt);
 rect(g,18,39,12,4,u.shade);shape(g,[[28,38],[37,38],[38,45],[28,45]],u.shorts);
 shape(g,[[36,40],[43,39],[46,41],[44,44],[36,44]],C.skin);rect(g,42,40,5,3,u.shoe);
 shape(g,[[17,39],[23,41],[23,44],[13,45],[10,42]],C.skin);
 shape(g,[[4,32],[13,31],[19,35],[18,42],[12,46],[5,44],[3,38]],C.skin);
 polygon(g,[[3,33],[8,30],[14,31],[18,34],[13,36],[10,34],[5,37],[3,40]],hair);
 rect(g,5,35,9,2,C.white);rect(g,7,39,4,1,C.outline);rect(g,13,38,3,1,C.outline);rect(g,11,43,4,1,C.shade);
 if(['kazami','hayami','mikasa','hishikata'].includes(profile.headKey)){rect(g,6,38,5,3,C.outline);rect(g,12,37,4,3,C.outline);rect(g,7,38,2,1,C.white);rect(g,13,37,2,1,C.white);}
 if(profile.headKey==='taiga'){rect(g,7,32,5,2,C.yellow);rect(g,5,34,4,1,C.yellowShade);}
 return g;
}
function makeFrame(team,kind,pose,f,variant='ground'){
 if(pose==='down')return makeDownFrame(team,kind,f);
 const g=raster(),u=uniform(team);let hx=11,hy=4,bx=19,by=24;
 const airRelease=variant==='airRelease'&&((pose==='throw'&&f>=2)||(pose==='pass'&&f>=1));
 const moving=['walk','run','dash','entry'].includes(pose),fast=pose==='dash';
 if(moving){const stride=f%6;hx=[10,12,13,12,10,9][stride]+(fast?1:0);hy=[4,3,4,5,4,3][stride];bx=[18,20,21,20,18,17][stride];by=[24,23,24,25,24,23][stride];}
 if(pose==='jump'||pose==='fall'){hx=f===3?11:12;hy=f===3?5:3;bx=20;by=f===3?25:23;}
 if(pose==='jumpStart'){hx=12;hy=f===0?9:f===1?6:3;bx=19;by=f===0?29:f===1?26:23;}
 if(pose==='land'){hx=12;hy=f===0?10:5;bx=20;by=f===0?30:25;}
 if(pose==='throw'){hx=[8,8,13,14,11][f];hy=[3,2,5,6,4][f];bx=[17,17,21,22,19][f];by=[24,23,24,25,24][f];}
 if(pose==='pass'){hx=[10,13,11][f];hy=[5,6,4][f];bx=[18,21,19][f];by=[25,25,24][f];}
 if(pose==='duck'){hx=13;hy=[9,15,8][f];bx=20;by=[28,33,27][f];}
 if(pose==='pickup'){hx=13;hy=[11,16,16,8][f];bx=20;by=[30,34,34,28][f];}
 if(pose==='hurt'){hx=[7,6,10][f];hy=[4,8,7][f];bx=[16,15,18][f];by=[25,28,27][f];}
 if(pose==='charge'){hx=10;hy=f?4:3;bx=18;by=24;}
 if(pose==='catchHold'){hx=10;hy=f?6:4;bx=18;by=f?26:24;}
 // The official airborne release capture has a forward torso and trailing
 // bent legs. These are separately authored whole-frame silhouettes, only
 // after release; the held wind-up keeps its existing hand socket unchanged.
 if(airRelease){const recovery=pose==='throw'&&f===4;hx=recovery?13:16;hy=recovery?5:8;bx=recovery?18:16;by=recovery?25:27;}
 // Six individually authored stepping silhouettes. The complete bitmap is
 // cached once; runtime only selects a held frame, never moving joints.
 const runLegs=[[-6,0,4,-5],[-10,-4,8,-8],[-12,-6,11,-2],[-4,-5,6,0],[5,-8,-10,-4],[10,-2,-12,-6]];
 const walkLegs=[[-4,0,4,0],[-6,-1,5,-4],[-7,-3,6,0],[4,0,-4,0],[5,-4,-6,-1],[6,0,-7,-3]];
 let legs=moving?(pose==='walk'||pose==='entry'?walkLegs[f%6]:runLegs[f%6]):pose==='jump'||pose==='fall'?(f===3?[-5,-3,6,0]:f===2?[-11,-9,10,-7]:[-9,-8,8,-6]):['duck','pickup','land'].includes(pose)?[-9,0,8,0]:pose==='throw'&&f<4?[-9,0,9,0]:[-4,0,5,0];
 if(airRelease)legs=pose==='throw'&&f===4?[-8,-8,1,-2]:f===3?[-11,-12,-6,-5]:[-13,-14,-5,-7];
 for(let i=0;i<2;i++){
  const sx=bx+(i?3:-4),dx=legs[i*2],dy=legs[i*2+1],footY=42+dy;
  shape(g,[[sx,by+7],[sx+4,by+7],[bx+dx+4,footY-6],[bx+dx+3,footY-2],[bx+dx-1,footY-2],[bx+dx,footY-7]],i?C.skin:C.shade);
  shape(g,[[bx+dx-1,footY-6],[bx+dx+3,footY-6],[bx+dx+3,footY-2],[bx+dx-2,footY-2]],C.white);
  shape(g,[[bx+dx-3,footY-2],[bx+dx+3,footY-3],[bx+dx+6,footY],[bx+dx+5,footY+1],[bx+dx-3,footY+1]],u.shoe);rect(g,bx+dx-1,footY,5,1,C.white);
 }
 if((pose==='throw'&&f<2)||pose==='charge')shape(g,[[bx-6,by-5],[bx-12,by-8],[bx-13,by-16],[bx-9,by-17],[bx-8,by-10],[bx-3,by-8]],C.shade);
 else if(moving){const back=[0,-3,-5,0,3,5][f%6];shape(g,[[bx-6,by-5],[bx-12,by+back-3],[bx-11,by+back+2],[bx-6,by+2],[bx-4,by-2]],C.shade);}
 else shape(g,[[bx-6,by-5],[bx-11,by],[bx-8,by+5],[bx-4,by+4],[bx-5,by+1],[bx-1,by-2]],C.shade);
 shape(g,airRelease?[[bx-6,by+2],[bx+2,by-8],[bx+11,by-7],[bx+10,by-1],[bx+4,by+6],[bx-5,by+7]]:[[bx-6,by-8],[bx+4,by-8],[bx+7,by-2],[bx+5,by+4],[bx-6,by+4],[bx-8,by-1]],u.shirt);
 polygon(g,airRelease?[[bx-5,by+2],[bx+1,by-5],[bx+4,by-4],[bx-1,by+6],[bx-5,by+7]]:[[bx-6,by-5],[bx-2,by-3],[bx-2,by+4],[bx-6,by+4]],u.shade);
 rect(g,bx+2,by-5,2,4,team===0?C.greenShade:C.red);
 shape(g,[[bx-6,by+3],[bx+6,by+3],[bx+7,by+9],[bx+1,by+11],[bx-1,by+7],[bx-6,by+10],[bx-8,by+7]],u.shorts);
 polygon(g,[[bx-6,by+5],[bx-2,by+7],[bx-5,by+9],[bx-7,by+7]],u.shortShade);
 // Static per-frame hand positions match the gameplay attachment/release socket.
 const descriptors=MOTIONS[pose]?.frames||MOTIONS.idle.frames;
 const descriptor=descriptors.find(d=>d.frame===f)||descriptors[0];
 const hand=descriptor.anchor||[10,-18],handX=20+hand[0],handY=43+hand[1];
 const raised=handY<by-10,low=handY>by;
 const elbowX=raised?bx+9:low?bx+8:bx+11,elbowY=raised?by-10:low?by+2:by-2;
 shape(g,[[bx+3,by-6],[bx+7,by-6],[elbowX+2,elbowY-1],[handX+1,handY-2],[handX+3,handY],[handX+1,handY+2],[elbowX-1,elbowY+3],[bx+3,by-1]],C.skin);
 rect(g,handX-1,handY-1,3,2,C.light);
 paintHead(g,hx,hy,kind,team,pose);
 // The palm is drawn over the head for the high wind-up and charge silhouettes.
 if(raised){rect(g,handX-2,handY-2,4,4,C.outline);rect(g,handX-1,handY-1,3,3,C.skin);rect(g,handX-1,handY-1,2,1,C.light);}
 return g;
}
const RGB_MAP={'#eeeeee':'#f8fcf8','#ee8866':'#f89068','#eeaa66':'#f8b468','#aa6644':'#902420','#662222':'#680000','#222222':'#202420','#888888':'#909090','#666666':'#686c68','#aaaaaa':'#909090','#aa0000':'#b00000','#ee0000':'#b00000','#882222':'#902420','#006600':'#206c00','#00ee00':'#00fc00','#eecc00':'#f8d800','#aa6600':'#b06c00','#0044cc':'#0048d8','#884422':'#904820'};
function nativeFrame(team,kind,pose,f){
 const name=characterProfile(team,kind).nativeIdleKey;
 if(!name)return makeFrame(team,kind,pose,f);
 const a=NATIVE[name],g=raster(48,48),raw=raster(a.width,a.height);
 a.rows.forEach((r,y)=>[...r].forEach((n,x)=>raw.p[y*raw.w+x]=a.palette[ALPHABET.indexOf(n)]||null));
 // The static capture contains neighbouring players immediately above/below
 // these two crops. Cut those rows before connected-component isolation so
 // the neighbouring boot/head cannot become part of this player's silhouette.
 for(let y=0;y<raw.h;y++)for(let x=0;x<raw.w;x++){
  const col=raw.p[y*raw.w+x];
  if(name==='greenRun'&&y<=4)raw.p[y*raw.w+x]=null;
  if(name==='greenStep'&&y>=35)raw.p[y*raw.w+x]=null;
  if(name==='tongki'&&col==='#f8b468'&&((y>=20&&y<=22&&(x<13||x>27))||(y>=28&&y<=30&&(x<18||x>29))))raw.p[y*raw.w+x]=null;
  if(name==='yellowBack'&&col==='#f8b468'&&y>=24&&y<=26&&(x<5||x>19))raw.p[y*raw.w+x]=null;
 }

 // Retain the largest connected sprite; isolated court stipple/line remnants
 // and neighbouring fragments are outside the isolated original silhouette.
 let visited=new Set(),best=[];
 for(let start=0;start<raw.p.length;start++){if(!raw.p[start]||visited.has(start))continue;let group=[],queue=[start];visited.add(start);while(queue.length){let n=queue.pop(),x=n%raw.w,y=Math.floor(n/raw.w);group.push(n);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){let xx=x+dx,yy=y+dy,k=yy*raw.w+xx;if(xx>=0&&xx<raw.w&&yy>=0&&yy<raw.h&&raw.p[k]&&!visited.has(k)){visited.add(k);queue.push(k);}}}if(group.length>best.length)best=group;}
 const visible=new Set(best),ox=Math.floor((48-raw.w)/2),oy=47-raw.h;
 const bob=pose==='run'?[0,0,-1,-1,0,0][f]:0;
 const sourceFacesLeft=name==='greenIdle'||name==='yellowRun'||name==='yellowBack';
 for(let y=0;y<raw.h;y++)for(let x=0;x<raw.w;x++){let k=y*raw.w+x;if(!visible.has(k))continue;if(name==='tongki'&&((x<11&&y>18)||(x>29&&y<23)))continue;pixel(g,sourceFacesLeft?47-x-ox:x+ox,y+oy+bob,raw.p[k]);}
 return g;
}
function canvasFor(g,mirror,flash=false){const c=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(g.w,g.h):document.createElement('canvas');c.width=g.w;c.height=g.h;const ctx=c.getContext('2d'),image=ctx.createImageData(g.w,g.h);for(let y=0;y<g.h;y++)for(let x=0;x<g.w;x++){const original=g.p[y*g.w+x];let col=RGB_MAP[original]||original;if(!col)continue;if(flash&&col!=='#000000'&&col!=='#200000')col=C.white;let index=(y*g.w+(mirror?g.w-1-x:x))*4;image.data[index]=parseInt(col.slice(1,3),16);image.data[index+1]=parseInt(col.slice(3,5),16);image.data[index+2]=parseInt(col.slice(5,7),16);image.data[index+3]=255;}ctx.putImageData(image,0,0);return c;}
export class PixelSprites{
 constructor(){this.cache=new Map();this.provenance={source:'Libretro school capture, OpenRetro native original-game captures and original roster menu',capturedFrames:['tongki','greenStep','greenRun','greenIdle','yellowRun','yellowBack'],characters:'Per-character head silhouettes, with Taiga from a separate native capture; missing home reserve heads reconstructed from roster portraits. Unidentified away reserves remain generic.',animation:'Captured idle silhouettes and newly authored whole-frame movement/actions, driven by discrete action-local 60 Hz timelines. Full original animation sheets are not available.',palette:'Exact school capture RGB palette'};}
 get(team,kind,pose,index,facing,variant='ground',flash=false){
  if(!MOTIONS[pose])pose='idle';index=Math.max(0,Math.min(FRAMES[pose]-1,Math.floor(index)||0));
  const key=`${team}:${kind}:${pose}:${index}:${facing}:${variant}:${flash}`;if(this.cache.has(key))return this.cache.get(key);
  const grid=pose==='idle'?nativeFrame(team,kind,pose,index):makeFrame(team,kind,pose,index,variant);
  const image=canvasFor(grid,facing<0,flash);this.cache.set(key,image);return image;
 }
 draw(ctx,p,time,screenX,groundY){
  let pose=MOTIONS[p.pose]?p.pose:'idle';const tick=Math.max(0,Math.floor(p.motionTick||0)),sample=sampleMotion(pose,tick);
  if(p.alive===false&&(pose!=='down'||sample.done))return {width:40,height:44,visible:false};
  const kind=Number.isFinite(p.kind)?p.kind%7:((p.number||1)-1)%7;
  const facing=(p.facing||(p.team===0?1:-1))<0?-1:1;
  const frame=Number.isFinite(p.motionFrame)?p.motionFrame:sample.frame;
  const variant=(p.z||0)>0&&((pose==='throw'&&frame>=2)||(pose==='pass'&&frame>=1))?'airRelease':'ground';
  const flash=(p.impactFlashFrames||0)>0&&(p.impactFlashFrames>=5||p.impactFlashFrames<=2);
  const sprite=this.get(p.team||0,kind,pose,frame,facing,variant,flash);ctx.imageSmoothingEnabled=false;
  if(pose==='down'&&sample.phase==='out'&&tick%4<2)return {width:sprite.width,height:sprite.height,visible:false};
  ctx.drawImage(sprite,Math.round(screenX-sprite.width/2+(facing<0?1:0)),Math.round(groundY-(p.z||0)-sprite.height+1));
  return {width:sprite.width,height:sprite.height,visible:true,frame,phase:sample.phase};
 }
}
export const createPlayerAtlas=()=>new PixelSprites();
