/** Integer-only drawing. Never uses browser font rasterization or vector antialiasing. */
export const box=(c,x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));};
export function line(c,points,color,width=1){
 c.fillStyle=color;const r=Math.floor(width/2);
 for(let i=1;i<points.length;i++){let[x0,y0]=points[i-1].map(Math.round),[x1,y1]=points[i].map(Math.round);let dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1,err=dx+dy;
 while(true){c.fillRect(x0-r,y0-r,width,width);if(x0===x1&&y0===y1)break;const e=err*2;if(e>=dy){err+=dy;x0+=sx;}if(e<=dx){err+=dx;y0+=sy;}}
 }
}
export function poly(c,points,color){
 const p=points.map(([x,y])=>[Math.round(x),Math.round(y)]),lo=Math.min(...p.map(p=>p[1])),hi=Math.max(...p.map(p=>p[1]));c.fillStyle=color;
 for(let y=lo;y<=hi;y++){const hits=[];for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[j],b=p[i];if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y))hits.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]));}hits.sort((a,b)=>a-b);for(let i=0;i<hits.length;i+=2){const x=Math.ceil(hits[i]),r=Math.floor(hits[i+1]);c.fillRect(x,y,r-x+1,1);}}
}
const F={
 A:['01110','10001','10001','11111','10001','10001','10001'],B:['11110','10001','10001','11110','10001','10001','11110'],C:['01111','10000','10000','10000','10000','10000','01111'],D:['11110','10001','10001','10001','10001','10001','11110'],E:['11111','10000','10000','11110','10000','10000','11111'],F:['11111','10000','10000','11110','10000','10000','10000'],G:['01111','10000','10000','10111','10001','10001','01111'],H:['10001','10001','10001','11111','10001','10001','10001'],I:['111','010','010','010','010','010','111'],J:['00111','00010','00010','00010','10010','10010','01100'],K:['10001','10010','10100','11000','10100','10010','10001'],L:['10000','10000','10000','10000','10000','10000','11111'],M:['10001','11011','10101','10101','10001','10001','10001'],N:['10001','11001','10101','10011','10001','10001','10001'],O:['01110','10001','10001','10001','10001','10001','01110'],P:['11110','10001','10001','11110','10000','10000','10000'],Q:['01110','10001','10001','10001','10101','10010','01101'],R:['11110','10001','10001','11110','10100','10010','10001'],S:['01111','10000','10000','01110','00001','00001','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],U:['10001','10001','10001','10001','10001','10001','01110'],V:['10001','10001','10001','10001','10001','01010','00100'],W:['10001','10001','10001','10101','10101','10101','01010'],X:['10001','10001','01010','00100','01010','10001','10001'],Y:['10001','10001','01010','00100','00100','00100','00100'],Z:['11111','00001','00010','00100','01000','10000','11111'],
 '0':['01110','10001','10011','10101','11001','10001','01110'],'1':['010','110','010','010','010','010','111'],'2':['01110','10001','00001','00010','00100','01000','11111'],'3':['11110','00001','00001','01110','00001','00001','11110'],'4':['00010','00110','01010','10010','11111','00010','00010'],'5':['11111','10000','10000','11110','00001','00001','11110'],'6':['01110','10000','10000','11110','10001','10001','01110'],'7':['11111','10001','00010','00010','00100','00100','00100'],'8':['01110','10001','10001','01110','10001','10001','01110'],'9':['01110','10001','10001','01111','00001','00001','01110'],
 '-':['000','000','000','111','000','000','000'],':':['0','1','0','0','1','0','0'],'!':['1','1','1','1','1','0','1'],'.':['0','0','0','0','0','0','1'],'?':['01110','10001','00001','00010','00100','00000','00100'],'/':['00001','00010','00010','00100','01000','01000','10000'],' ':['000','000','000','000','000','000','000']
};
export function pixelText(c,text,x,y,scale=1,color='#f8fcf8',align='center',outline='#000000'){
 const chars=[...String(text).toUpperCase()].map(ch=>F[ch]||F[' ']);const width=chars.reduce((w,g)=>w+g[0].length+1,0)*scale-scale;x=Math.round(x-(align==='center'?width/2:align==='right'?width:0));y=Math.round(y);
 const pixels=[];for(const g of chars){for(let yy=0;yy<7;yy++)for(let xx=0;xx<g[yy].length;xx++)if(g[yy][xx]==='1')pixels.push([x+xx*scale,y+yy*scale]);x+=(g[0].length+1)*scale;}
 if(outline){c.fillStyle=outline;for(const[px,py]of pixels)c.fillRect(px-1,py-1,scale+2,scale+2);}c.fillStyle=color;for(const[px,py]of pixels)c.fillRect(px,py,scale,scale);return width;
}
export function scoreDigit(c,digit,x,y){
 const g=F[String(digit)]||F['0'];const ox=Math.round(x),oy=Math.round(y);const pix=[];for(let row=0;row<7;row++)for(let col=0;col<g[row].length;col++)if(g[row][col]==='1')pix.push([ox+col*2,oy+row*2,row]);
 c.fillStyle='#000000';for(const[px,py]of pix)c.fillRect(px-1,py-1,4,4);
 for(const[px,py,row]of pix)box(c,px,py,2,2,row<1?'#0048d8':row<2?'#6890f8':row<5?'#f8fcf8':'#6890f8');
}
