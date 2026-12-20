const message = document.getElementById('message');

async function loadRecords() {
  const response = await fetch(new URL('./benchmark-records.json', import.meta.url));
  if (!response.ok) {
    throw new Error(`재생 데이터를 불러올 수 없습니다 (HTTP ${response.status}).`);
  }
  return response.json();
}

try {
  const records = await loadRecords();
  const $=id=>document.getElementById(id),view=$('view'),gl=view.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true});
  let model,points,parts=[],frame=138,mix=false,playing=false,angle=-.4,tilt=.05,center=.78,last=0,acc=0,errors=[],gen=0,dirty=true;
  const fail=e=>{$('message').hidden=false;$('message').textContent='재생 오류 · '+e.message;playing=false};
  window.onerror=(m,u,l,c,e)=>fail(e||Error(m));window.onunhandledrejection=e=>fail(e.reason);
  function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
  function init(){
   if(!gl)throw Error('WebGL을 지원하는 브라우저에서 열어 주세요.');
   const prog=gl.createProgram();
   gl.attachShader(prog,shader(gl.VERTEX_SHADER,`attribute vec3 pos;attribute vec2 uv;varying vec2 v;uniform vec4 cam;uniform vec2 scale;uniform float center;
   void main(){float x=cam.x*pos.x+cam.y*pos.z;float z=-cam.y*pos.x+cam.x*pos.z;float y=pos.y-center;gl_Position=vec4(x*scale.x,(y*cam.z-z*cam.w)*scale.y,-(z*cam.z+y*cam.w)*.32,1.);v=uv;}`));
   gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,`precision mediump float;uniform sampler2D tex;uniform vec4 tint;uniform float opacity;varying vec2 v;void main(){vec4 c=texture2D(tex,v);if(c.a<.32)discard;gl_FragColor=vec4(mix(c.rgb,tint.rgb,tint.a),opacity);}`));
   gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
   gl.useProgram(prog);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   const u=n=>gl.getUniformLocation(prog,n);
   return {pos:gl.getAttribLocation(prog,'pos'),uv:gl.getAttribLocation(prog,'uv'),center:u('center'),cam:u('cam'),scale:u('scale'),tint:u('tint'),opacity:u('opacity')}
  }
  const loc=init(),texCache=new Map();
  function buffer(arr,index=false){let b=gl.createBuffer(),t=index?gl.ELEMENT_ARRAY_BUFFER:gl.ARRAY_BUFFER;gl.bindBuffer(t,b);gl.bufferData(t,arr,gl.STATIC_DRAW);return b}
  function texture(name){
   if(texCache.has(name))return texCache.get(name);
   const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([184,196,212,255]));
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
   for(const a of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,a,gl.CLAMP_TO_EDGE);
   if(records.textures[name]){const img=new Image();img.onload=()=>{gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);dirty=true};img.src='data:image/png;base64,'+records.textures[name]}
   texCache.set(name,t);return t
  }
  function size(c){const d=Math.min(devicePixelRatio||1,2),w=Math.round(c.clientWidth*d),h=Math.round(c.clientHeight*d);if(c.width!==w||c.height!==h){c.width=w;c.height=h}return [w,h]}
  async function load(){
   const token=++gen,m=records.chars[$('preset').selectedIndex];playing=false;$('play').textContent='재생';$('message').hidden=false;$('message').textContent='재생 데이터 준비 중';points=null;
   const bin=atob(m.data),bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
   const packed=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
   if(token!==gen)return;
   const data=new Int16Array(packed.length/2);
   for(let i=0;i<data.length;i++)data[i]=packed[i]|(packed[i+data.length]<<8);
   const stride=m.parts.reduce((n,p)=>n+p.ids.length*3,0);
   const count=m.summary.length+(m.pose?1:0);if(data.length!==stride*660*count)throw Error('프레임 크기 불일치');
   for(let i=2*660*stride;i<count*660*stride;i++)data[i]+=data[660*stride+i%(660*stride)];
   for(let j=0;j<count;j++)for(let i=(j*660+1)*stride;i<(j+1)*660*stride;i++)data[i]+=data[i-stride];
   for(const p of parts)for(const b of [p.pb,p.ib,p.ub,p.lines])gl.deleteBuffer(b);
   let offset=0;parts=m.parts.map(p=>{
    let edges=[];for(let i=0;i<p.ix.length;i+=3){const [a,b,c]=p.ix.slice(i,i+3);edges.push(a,b,b,c,c,a)}
    const o={...p,offset,base:new Float32Array(p.p),xyz:new Float32Array(p.p),pb:buffer(new Float32Array(p.p)),ub:buffer(new Float32Array(p.uv)),ib:buffer(new Uint16Array(p.ix),true),lines:buffer(new Uint16Array(edges),true),tex:texture(p.tex)};offset+=p.ids.length*3;return o
   });
   model=m;model.stride=stride;points=data;
   for(const key of ['a','b']){const s=$(key),old=s.selectedIndex;s.replaceChildren(...m.summary.map((v,i)=>new Option(i?'Ez · '+v.name:v.name,i)));s.selectedIndex=old<0?(key==='a'?0:Math.min(1,m.summary.length-1)):Math.min(old,m.summary.length-1)}
   $('message').hidden=true;compare();draw()
  }
  function draw(){
   if(!points)return;
   const [w,h]=size(view),half=mix?w:Math.floor(w/2),a=+$('a').value,b=+$('b').value;
   const scale=Math.min(h/(model.pose||$('follow').checked?1.84:2.58),half/(model.pose||$('follow').checked?1.12:1.92))*$('zoom').value/100;
   gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.uniform1f(loc.center,model.pose||$('follow').checked?center:1.04);gl.uniform4f(loc.cam,Math.cos(angle),Math.sin(angle),Math.cos(tilt),Math.sin(tilt));gl.uniform2f(loc.scale,2*scale/half,2*scale/h);
   const R=records.poses?.[frame],follow=$('follow').checked;
   const joints=model.pose?.[frame]?.map(([a,b,c,x,y,z,w])=>[
    1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),a,
    2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),b,
    2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y),c]);
   if(joints)$('which').textContent=frame<240?'달리기':frame<480?'킥':'점프';
   function attrib(t,n,dim){gl.bindBuffer(gl.ARRAY_BUFFER,t);gl.enableVertexAttribArray(n);gl.vertexAttribPointer(n,dim,gl.FLOAT,false,0,0)}
   for(let j=0;j<2;j++){
    const slot=clipIndex(j?b:a),base=(slot*660+frame)*model.stride;
    gl.viewport(mix?0:j*half,0,half,h);
    if(j&&mix){gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.BLEND)}else gl.disable(gl.BLEND);
    for(let pass=mix&&j?0:1;pass<=1;pass++){
    gl.colorMask(!!pass,!!pass,!!pass,!!pass);
    for(const part of parts){
     const active=part.ids.length>0;if(pass&&mix&&j&&!active)continue;
     const p=part.base,out=part.xyz;
     if(joints){
      for(let i=0,t=0;i<p.length;i+=3,t+=4){
       const x=p[i],y=p[i+1],z=p[i+2];let X=0,Y=0,Z=0,W=0;
       for(let k=t;k<t+4;k++){
        const u=part.w[k];if(!u)continue;const m=joints[part.j[k]];W+=u;
        X+=u*(m[0]*x+m[1]*y+m[2]*z+m[3]);Y+=u*(m[4]*x+m[5]*y+m[6]*z+m[7]);Z+=u*(m[8]*x+m[9]*y+m[10]*z+m[11]);
       }
       out[i]=W?X/W:x;out[i+1]=W?Y/W:y;out[i+2]=W?Z/W:z;
      }
     }else if(follow)out.set(p);else for(let i=0;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2];for(let c=0;c<3;c++)out[i+c]=R[c*3]*x+R[c*3+1]*y+R[c*3+2]*z+R[9+c]
     }
     let n=base+part.offset;for(const id of part.ids){
      const x=points[n++]*.0001,y=points[n++]*.0001,z=points[n++]*.0001,i=id*3;
      if(joints){out[i]=x;out[i+1]=y;out[i+2]=z}
      else if(follow){for(let k=0;k<3;k++)out[i+k]+=x*R[k]+y*R[k+3]+z*R[k+6]}
      else{out[i]+=x;out[i+1]+=y;out[i+2]+=z}
     }
     attrib(part.pb,loc.pos,3);gl.bufferSubData(gl.ARRAY_BUFFER,0,out);attrib(part.ub,loc.uv,2);
     gl.bindTexture(gl.TEXTURE_2D,part.tex);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,part.ib);
     const color=j?[1,.51,.13]:[.05,.87,1],weight=+$('blend').value/100;
     gl.uniform4f(loc.tint,...color,active?(mix?.69:.08):0);gl.uniform1f(loc.opacity,mix&&j?weight:1);
     gl.drawElements(gl.TRIANGLES,part.ix.length,gl.UNSIGNED_SHORT,0);
     if(pass&&active&&$('wire').checked){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,part.lines);gl.uniform4f(loc.tint,...color,1);gl.drawElements(gl.LINES,part.ix.length*2,gl.UNSIGNED_SHORT,0)}
    }
   }}
   $('ta').textContent='A · '+model.times[a][frame].toFixed(3)+' ms';$('tb').textContent='B · '+model.times[b][frame].toFixed(3)+' ms';
   $('frame').textContent=String(frame+1).padStart(3,'0')+' / 660 · '+((frame+1)/60).toFixed(2)+' s';$('slider').value=frame+1;
   $('err').textContent=errors[frame].toFixed(2)+' cm';plot();dirty=false
  }
  function plot(){
   const el=$('trace'),ctx=el.getContext('2d'),[w,h]=size(el);ctx.clearRect(0,0,w,h);
   const peak=Math.max(.01,...errors);ctx.fillStyle='#273544';ctx.fillRect(0,0,w*60/660,h);
   for(const n of model.pose?[240,480]:[101,251,401,551]){ctx.fillStyle='#2b3b48';ctx.fillRect(n*w/660,0,(model.pose?2:34)*w/660,h)}
   ctx.strokeStyle='#64d9dd';ctx.lineWidth=1.6;ctx.beginPath();errors.forEach((e,i)=>ctx.lineTo(i*w/659,h-3-(h-7)*e/peak));ctx.stroke();
   ctx.fillStyle='#ffb363';ctx.fillRect(frame*w/659-1,0,2,h)
  }
  function clipIndex(i){return model.pose && i===0 && $('follow').checked ? model.summary.length : i}
  function compare(){
   if(!points)return;
   const a=+$('a').value,b=+$('b').value,s=model.stride;
   errors=Array.from({length:660},(_,f)=>{
    let sum=0;const at=(clipIndex(a)*660+f)*s,bt=(clipIndex(b)*660+f)*s;
    for(const id of model.uniq){let k=id*3;for(let i=k;i<k+3;i++)sum+=(points[at+i]-points[bt+i])**2}
    return .01*Math.sqrt(sum/model.uniq.length)
   });
   $('stats').innerHTML=model.summary.map((x,i)=>'<tr class="'+(i===a?'a':i===b?'b':'')+'"><td>'+x.name+'</td><td>'+x.mean.toFixed(4)+'</td><td>'+x.p95.toFixed(4)+'</td><td>'+(model.pose&&$('follow').checked?(x.disp||0):x.rms).toFixed(2)+'</td></tr>').join('');
   const ms=model.summary,delta=ms[b].mean-ms[a].mean;
   $('hint').textContent='B와 A의 평균 시간 차이 '+(delta>0?'+':'')+delta.toFixed(4)+' ms ('+(delta>0?'+':'')+(100*delta/ms[a].mean).toFixed(1)+'%) · 공통 정점 '+model.uniq.length+'개';
   $('tuned').hidden=ms.length<8;$('trial').innerHTML=model.cases.map((c,i)=>'<tr class="'+(i===model.pick?'b':i===0?'a':'')+'"><td>#'+i+' '+model.labels[i]+'</td><td>'+c.mean.toFixed(3)+'</td><td>'+c.p95.toFixed(3)+'</td><td>'+c.run.toFixed(2)+'</td><td>'+c.kick.toFixed(2)+'</td><td>'+c.jump.toFixed(2)+'</td><td>'+(c.stretch*100).toFixed(1)+'%</td><td>'+c.depth.toFixed(3)+'</td></tr>').join('');
   $('tune').textContent=model.fit||'';dirty=true
  }
  function mode(v){mix=v;$('stage').classList.toggle('mix',v);$('blendbox').style.display=v?'flex':'none';$('side').setAttribute('aria-pressed',!v);$('over').setAttribute('aria-pressed',v);dirty=true}
  function go(n){playing=false;frame=Math.min(659,Math.max(0,Math.round(n)));$('play').textContent='재생';dirty=true}
  function pair(a,b){if(!points)return;$('a').value=a;$('b').value=b;compare()}
  $('side').onclick=()=>mode(false);$('over').onclick=()=>mode(true);$('preset').onchange=load;
  $('a').onchange=$('b').onchange=compare;$('swap').onclick=()=>pair($('b').value,$('a').value);
  $('prev').onclick=()=>pair(2,5);$('hk').onclick=()=>pair(0,5);$('tuned').onclick=()=>pair(0,7);
  $('play').onclick=()=>{playing=!playing;last=performance.now();acc=0;$('play').textContent=playing?'정지':'재생'};
  $('slider').oninput=e=>go(e.target.value-1);$('back').onclick=()=>go(frame-1);$('next').onclick=()=>go(frame+1);
  $('max').onclick=()=>go(errors.indexOf(Math.max(...errors.slice(60)),60));
  function seek(e){const r=$('trace').getBoundingClientRect();go((e.clientX-r.left)/r.width*659)}
  $('trace').onpointerdown=e=>{e.target.setPointerCapture(e.pointerId);seek(e)};$('trace').onpointermove=e=>{if(e.buttons)seek(e)};
  $('zoom').oninput=$('blend').oninput=$('follow').onchange=$('wire').onchange=()=>dirty=true;
  function face(v){angle=v;tilt=0;dirty=true}
  $('front').onclick=()=>face(0);$('rear').onclick=()=>face(Math.PI);$('profile').onclick=()=>face(Math.PI/2);
  $('hair').onclick=()=>{center=1.34;$('zoom').value=245;if(!model.pose)$('follow').checked=true;face(2.55)};
  $('reset').onclick=()=>{center=.78;face(-.4);$('zoom').value=100;$('blend').value=50;$('follow').checked=true;$('wire').checked=false;compare();go(138)};
  let drag;
  view.onpointerdown=e=>{view.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,angle,tilt]};
  view.onpointermove=e=>{if(drag){angle=drag[2]+(e.clientX-drag[0])*.012;tilt=Math.max(-1.3,Math.min(1.3,drag[3]+(e.clientY-drag[1])*.009));dirty=true}};
  view.onlostpointercapture=()=>drag=null;view.onwheel=e=>{e.preventDefault();$('zoom').value=+$('zoom').value-Math.sign(e.deltaY)*10;dirty=true};
  window.onresize=()=>dirty=true;document.onkeydown=e=>{if(['INPUT','SELECT','BUTTON'].includes(e.target.tagName))return;if(e.code==='Space'){$('play').click();e.preventDefault()}if(e.code==='ArrowLeft')go(frame-1);if(e.code==='ArrowRight')go(frame+1)};
  function tick(t){if(playing&&points){acc+=Math.min(t-last,100)*.06*+$('speed').value;if(acc>=1){frame=(frame+Math.floor(acc))%660;acc%=1;dirty=true}}last=t;if(dirty)draw();requestAnimationFrame(tick)}
  if(records.chars[0].pose){
   frame=305;

   $('prev').textContent='기본 · 후보 비교';$('prev').onclick=()=>pair(1,2);$('hk').onclick=()=>pair(0,1);
   $('motion').hidden=false;$('motion').style.display='flex';
   $('run').onclick=()=>go(60);$('kick').onclick=()=>go(240);$('jump').onclick=()=>go(480);
   $('follow').parentElement.lastChild.textContent='스키닝 기준 맞춤';$('follow').onchange=compare;
   $('notes').innerHTML='<summary>측정 조건과 조작 방법</summary><p>ODA 달리기 240, 킥 240, 점프 180프레임입니다. Studio에서 얻은 17개 관절의 기준 포즈 대비 변환을 TEN 68개 본에 매핑했습니다. 헤어와 의상은 공통 가동 정점의 절대 위치를 비교합니다. 중복 위치는 한 번만 셉니다.</p><p>60Hz 단일 스레드, Havok 3회, EzCloth 조건당 3회, 각 600프레임 집계입니다. Havok은 월드 step, EzCloth는 Advance 시작부터 CPU 위치·법선 생성까지입니다. 둘 다 메시 업로드와 파일 기록을 제외합니다. 원작과 내부 제약 조건 및 반복 수가 다릅니다. 기준 맞춤을 켜면 Havok의 시뮬레이션 변위만 EzCloth 스키닝 표면에 더해 순수 변위 차이를 봅니다. 끄면 양쪽의 원래 위치를 비교합니다. 그래프는 첫 회, 0.1mm 단위입니다.</p><p>드래그로 회전, 휠로 확대합니다. 스페이스로 재생하고 방향키로 프레임을 이동합니다.</p>';
  }
  load().catch(fail);requestAnimationFrame(tick)
} catch (error) {
  message.hidden = false;
  message.textContent = `재생 오류 · ${error.message}`;
}
