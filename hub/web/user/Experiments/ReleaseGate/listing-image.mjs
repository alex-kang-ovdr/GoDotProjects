/**
 * Bounded store-listing image inventory. Reads actual bytes, never filenames or MIME.
 * `valid` means the supported binary structure passed these checks. It does NOT
 * mean pixels decoded successfully, an ICC profile was verified, or a store will
 * accept the image. The caller must decode with its image implementation before
 * claiming an upload is usable. No pixels or compressed streams are inflated here.
 * PNG chunk rules: https://www.w3.org/TR/png-3/
 */
export const LISTING_IMAGE_INSPECTOR_VERSION = '1.0.0';
export const LISTING_IMAGE_LIMITS = Object.freeze({bytes:20*1024*1024,pixels:100_000_000,chunks:10_000,segments:50_000});
const PNG_SIGNATURE = Uint8Array.of(137,80,78,71,13,10,26,10);
const CRC_TABLE = Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
const u32=(b,o)=>(b[o]*0x1000000+(b[o+1]<<16)+(b[o+2]<<8)+b[o+3])>>>0;
const u16=(b,o)=>(b[o]<<8)|b[o+1];
const ascii=(b,o,n)=>String.fromCharCode(...b.subarray(o,o+n));
function crc32(bytes,start,end){let c=0xffffffff;for(let i=start;i<end;i++)c=CRC_TABLE[(c^bytes[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function error(report,message){if(report.errors.length<32&&!report.errors.includes(message))report.errors.push(message);}
function dimensions(report,width,height){
 report.width=width;report.height=height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)error(report,'이미지 너비·높이는 1 이상의 정수여야 합니다.');
 if(width>0x7fffffff||height>0x7fffffff||width*height>LISTING_IMAGE_LIMITS.pixels)error(report,`이미지 픽셀이 검사 한도 ${LISTING_IMAGE_LIMITS.pixels.toLocaleString('en-US')}개를 넘습니다.`);
}
function inspectPng(b,r){
 r.format='png';r.mime='image/png';
 if(b.length<8||PNG_SIGNATURE.some((v,i)=>b[i]!==v)){error(r,'PNG 시그니처가 없거나 손상되었습니다.');return;}
 let offset=8,count=0,ihdr=false,ended=false,idat=false,idatClosed=false,idatBytes=0,plte=false,paletteEntries=0,trns=false,actl=false;
 while(offset<b.length){
  if(++count>LISTING_IMAGE_LIMITS.chunks){error(r,'PNG 청크 수가 검사 한도를 넘습니다.');break;}
  if(b.length-offset<12){error(r,'PNG 청크 헤더 또는 CRC가 잘렸습니다.');break;}
  const size=u32(b,offset),type=ascii(b,offset+4,4),start=offset+8,end=start+size;
  if(size>0x7fffffff||size>b.length-offset-12){error(r,`PNG ${type} 청크 길이가 파일 범위를 벗어납니다.`);break;}
  if(!/^[A-Za-z]{4}$/.test(type)||!(b[offset+6]>=65&&b[offset+6]<=90))error(r,'PNG 청크 유형 또는 예약 비트가 올바르지 않습니다.');
  if(crc32(b,offset+4,end)!==u32(b,end))error(r,`PNG ${type} 청크 CRC가 일치하지 않습니다.`);
  if(!ihdr&&type!=='IHDR'){error(r,'PNG 첫 청크는 IHDR이어야 합니다.');break;}
  if(idat&&type!=='IDAT')idatClosed=true;
  if(type==='IHDR'){
   if(ihdr||count!==1)error(r,'PNG IHDR이 중복되었거나 첫 청크가 아닙니다.');
   ihdr=true;
   if(size!==13){error(r,'PNG IHDR 길이는 13바이트여야 합니다.');break;}
   dimensions(r,u32(b,start),u32(b,start+4));r.bitDepth=b[start+8];r.colorType=b[start+9];
   const colors={0:{depths:[1,2,4,8,16],channels:1,model:'grayscale'},2:{depths:[8,16],channels:3,model:'rgb'},3:{depths:[1,2,4,8],channels:1,model:'indexed'},4:{depths:[8,16],channels:2,model:'grayscale-alpha'},6:{depths:[8,16],channels:4,model:'rgba'}};
   const color=colors[r.colorType];
   if(!color||!color.depths.includes(r.bitDepth))error(r,'PNG 색상 유형·비트 깊이 조합이 올바르지 않습니다.');
   if(color){r.channels=color.channels;r.colorModel=color.model;r.hasAlpha=[4,6].includes(r.colorType);}
   r.interlaced=b[start+12]===1;
   if(b[start+10]!==0||b[start+11]!==0||b[start+12]>1)error(r,'PNG 압축·필터·인터레이스 방식이 올바르지 않습니다.');
  }else if(type==='PLTE'){
   if(plte||idat)error(r,'PNG PLTE가 중복되었거나 IDAT 뒤에 있습니다.');
   plte=true;paletteEntries=size/3;
   if(size<3||size>768||size%3||[0,4].includes(r.colorType)||(r.colorType===3&&paletteEntries>2**r.bitDepth))error(r,'PNG 팔레트 길이 또는 색상 유형이 올바르지 않습니다.');
  }else if(type==='tRNS'){
   if(trns||idat)error(r,'PNG tRNS가 중복되었거나 IDAT 뒤에 있습니다.');
   trns=true;r.hasAlpha=true;
   if((r.colorType===0&&size!==2)||(r.colorType===2&&size!==6)||(r.colorType===3&&(!plte||size<1||size>paletteEntries))||![0,2,3].includes(r.colorType))error(r,'PNG tRNS 투명도 정보가 색상 유형·팔레트와 맞지 않습니다.');
  }else if(type==='IDAT'){
   if(idatClosed)error(r,'PNG IDAT 청크가 연속하지 않습니다.');
   if(r.colorType===3&&!plte)error(r,'인덱스 색상 PNG에 팔레트가 없습니다.');
   idat=true;idatBytes+=size;
  }else if(type==='IEND'){
   if(size!==0)error(r,'PNG IEND는 빈 청크여야 합니다.');
   ended=true;offset=end+4;
   if(offset!==b.length)error(r,'PNG IEND 뒤에 추가 데이터가 있습니다.');
   break;
  }else if(type==='acTL'){
   r.animated=true;
   if(actl||idat||size!==8)error(r,'APNG acTL 위치·길이·중복 여부가 올바르지 않습니다.');
   actl=true;
   if(size===8){r.frames=u32(b,start);if(r.frames<1)error(r,'APNG 프레임 수가 0입니다.');}
  }else if(type==='fcTL'||type==='fdAT'){
   r.animated=true;
   if(!actl||(type==='fcTL'&&size!==26)||(type==='fdAT'&&size<4))error(r,'APNG 프레임 청크 구조가 올바르지 않습니다.');
  }else if(b[offset+4]>=65&&b[offset+4]<=90){
   error(r,`지원되지 않는 PNG 필수 청크: ${type}`);
  }
  offset=end+4;
 }
 if(!ihdr)error(r,'PNG IHDR이 없습니다.');
 if(!idat||idatBytes===0)error(r,'PNG 이미지 데이터가 없습니다.');
 if(!ended)error(r,'PNG IEND가 없거나 파일이 잘렸습니다.');
}
const SOF=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
function inspectJpeg(b,r){
 r.format='jpeg';r.mime='image/jpeg';r.hasAlpha=false;
 let offset=2,count=0,frame=false,scan=false,ended=false,inScan=false,adobeTransform=null,componentIds=new Set();
 while(offset<b.length){
  if(++count>LISTING_IMAGE_LIMITS.segments){error(r,'JPEG 세그먼트 수가 검사 한도를 넘습니다.');break;}
  // Skip entropy bytes while honoring byte stuffing and restart markers. This
  // locates marker boundaries only; it does not decode/validate coefficient data.
  if(inScan){
   let found=false;
   while(offset<b.length){
    if(b[offset++]!==0xff)continue;
    const markerStart=offset-1;
    while(offset<b.length&&b[offset]===0xff)offset++;
    if(offset>=b.length)break;
    const m=b[offset];
    if(m===0x00||(m>=0xd0&&m<=0xd7)){offset++;continue;}
    offset=markerStart;inScan=false;found=true;break;
   }
   if(!found){error(r,'JPEG 스캔 데이터 끝의 마커가 없거나 잘렸습니다.');break;}
  }
  if(offset>=b.length||b[offset++]!==0xff){error(r,'JPEG 세그먼트 마커가 올바르지 않습니다.');break;}
  while(offset<b.length&&b[offset]===0xff)offset++;
  if(offset>=b.length){error(r,'JPEG 마커가 잘렸습니다.');break;}
  const marker=b[offset++];
  if(marker===0xd9){ended=true;if(offset!==b.length)error(r,'JPEG EOI 뒤에 추가 데이터가 있습니다.');break;}
  if(marker===0xd8){error(r,'JPEG SOI가 중복되었습니다.');break;}
  if(marker===0x00||(marker>=0xd0&&marker<=0xd7)){error(r,'JPEG 스캔 바깥에 잘못된 stuffing/restart 마커가 있습니다.');break;}
  if(marker===0x01)continue;
  if(offset+2>b.length){error(r,'JPEG 세그먼트 길이가 잘렸습니다.');break;}
  const size=u16(b,offset),start=offset+2,end=offset+size;
  if(size<2||end>b.length){error(r,'JPEG 세그먼트 길이가 파일 범위를 벗어납니다.');break;}
  if(SOF.has(marker)){
   if(frame){error(r,'여러 JPEG 프레임 헤더는 이 검사기에서 지원하지 않습니다.');break;}
   frame=true;
   if(size<8){error(r,'JPEG SOF 헤더가 너무 짧습니다.');break;}
   r.bitDepth=b[start];dimensions(r,u16(b,start+3),u16(b,start+1));r.channels=b[start+5];r.progressive=[0xc2,0xc6,0xca,0xce].includes(marker);
   if(![1,3,4].includes(r.channels)||size!==8+3*r.channels)error(r,'JPEG 프레임 구성요소 수 또는 헤더 길이가 올바르지 않습니다.');
   if(![8,12,16].includes(r.bitDepth)||(marker===0xc0&&r.bitDepth!==8))error(r,'JPEG 표본 비트 깊이가 올바르지 않습니다.');
   r.colorModel=r.channels===1?'grayscale':r.channels===3?'rgb-or-ycbcr':r.channels===4?'cmyk-or-ycck':'unknown';
   for(let i=0;i<r.channels&&start+8+i*3<end;i++){
    const component=b[start+6+i*3],sampling=b[start+7+i*3];
    if(componentIds.has(component)||(sampling>>4)<1||(sampling>>4)>4||(sampling&15)<1||(sampling&15)>4)error(r,'JPEG 구성요소 ID 또는 샘플링 비율이 올바르지 않습니다.');
    componentIds.add(component);
   }
  }else if(marker===0xda){
   if(!frame)error(r,'JPEG 스캔 앞에 프레임 헤더가 없습니다.');
   if(size<6){error(r,'JPEG SOS 헤더가 너무 짧습니다.');break;}
   const n=b[start];
   if(n<1||n>4||n>r.channels||size!==6+2*n)error(r,'JPEG 스캔 구성요소 수 또는 헤더 길이가 올바르지 않습니다.');
   const seen=new Set();
   for(let i=0;i<n&&start+1+i*2<end;i++){const id=b[start+1+i*2];if(!componentIds.has(id)||seen.has(id))error(r,'JPEG 스캔 구성요소가 프레임과 맞지 않습니다.');seen.add(id);}
   scan=true;inScan=true;
  }else if(marker===0xee&&size>=14&&ascii(b,start,5)==='Adobe'){
   adobeTransform=b[start+11];
  }
  offset=end;
 }
 if(!frame)error(r,'JPEG 프레임 헤더가 없습니다.');
 if(!scan)error(r,'JPEG 스캔 데이터가 없습니다.');
 if(!ended)error(r,'JPEG EOI가 없거나 파일이 잘렸습니다.');
 if(r.channels===3&&adobeTransform===0)r.colorModel='rgb';
 if(r.channels===3&&adobeTransform===1)r.colorModel='ycbcr';
 if(r.channels===4&&adobeTransform===0)r.colorModel='cmyk';
 if(r.channels===4&&adobeTransform===2)r.colorModel='ycck';
}
async function hashBytes(bytes){
 if(globalThis.crypto?.subtle){const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');}
 // Node fallback is reached only when WebCrypto is absent; browsers never load it.
 if(typeof process!=='undefined'&&process.versions?.node){const {createHash}=await import('node:crypto');return createHash('sha256').update(bytes).digest('hex');}
 throw new Error('SHA-256을 계산할 수 있는 보안 실행 환경이 필요합니다.');
}
export async function inspectListingImage(input,{name='',maxBytes=LISTING_IMAGE_LIMITS.bytes}={}){
 if(!(input instanceof Uint8Array)&&!(input instanceof ArrayBuffer))throw new TypeError('이미지 원본 Uint8Array 또는 ArrayBuffer가 필요합니다.');
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>128*1024*1024)throw new RangeError('파일 검사 한도는 1~134217728바이트여야 합니다.');
 const raw=input instanceof Uint8Array?input:new Uint8Array(input);
 if(raw.byteLength>maxBytes)throw new RangeError(`이미지 파일이 검사 한도 ${maxBytes}바이트를 넘습니다.`);
 // Snapshot once so hashing and parsing cannot observe caller mutations across await.
 const b=new Uint8Array(raw),r={schemaVersion:1,name:String(name).slice(0,512),sha256:await hashBytes(b),bytes:b.length,format:'unknown',mime:'application/octet-stream',width:null,height:null,bitDepth:null,channels:null,hasAlpha:null,colorModel:'unknown',animated:false,valid:false,errors:[],inspectedAt:new Date().toISOString(),inspectorVersion:LISTING_IMAGE_INSPECTOR_VERSION,scope:'binary-structure; pixel-decode-and-color-profile-not-validated'};
 if(b.length>=4&&b[0]===137&&ascii(b,1,3)==='PNG')inspectPng(b,r);
 else if(b.length>=2&&b[0]===0xff&&b[1]===0xd8)inspectJpeg(b,r);
 else error(r,'지원하는 PNG 또는 JPEG 원본 시그니처가 없습니다.');
 r.valid=r.errors.length===0;
 return r;
}
