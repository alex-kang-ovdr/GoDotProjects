import {analyzeArtifact} from './artifact-analyzer.mjs';
import {activeAnalysis,bindAnalysis,validateAnalysis} from './artifact-binding.mjs';

export function createArtifactPanel(ctx) {
  const {esc,icon,button,badge,header}=ctx;
  let busy=false, error='', inputKind='auto';
  const names={apk:'Android APK',javascript:'JavaScript 앱',forge:'Forge 게임'};
  const bytes=n=>`${(Number(n||0)/1024/1024).toFixed(2)} MB`;
  const text=v=>v===null||v===undefined?'미확인':String(v);
  function reportView(a) {
    const p=ctx.current(), d=a.metadata?.android, bound=activeAnalysis(p);
    const linked=!p.artifactDraft && bound?.file.sha256===a.file.sha256;
    const scope=a.coverage||{}, findings=a.findings||[],inputError=a.metadata?.inputError;
    return `<section class="panel section-gap artifact-result"><div class="panel-head"><div><h2>${esc(a.file.name)}</h2><p>${esc(names[a.kind]||a.kind)} · ${bytes(a.file.size)} · ${linked?'현재 빌드에 연결됨':'분석 완료 · 빌드 연결 전'}</p></div>${badge('review','정적 분석')}</div>
      <div class="artifact-result-body">${inputError?`<div class="notice warning"><p><strong>파일 분석 보류 · TOOL_ERROR</strong><br>${esc(inputError.code)}: ${esc(inputError.message)}<br>분석 도구의 입력/처리 오류입니다. 앱 정책 위반으로 확정하지 않습니다. 원본을 유지하고 도구를 수정하거나 지원 형식으로 다시 검사하세요.</p></div>`:''}<dl class="artifact-meta"><div><dt>SHA-256</dt><dd class="artifact-hash">${esc(a.file.sha256)}</dd></div>${d?[['패키지 ID',d.packageId],['버전 · 빌드',`${text(d.versionName)} · ${text(d.versionCode)}`],['target / min SDK',`${text(d.targetSdk)} / ${text(d.minSdk)}`],['debuggable',d.debuggable]].map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(text(v))}</dd></div>`).join(''):''}</dl>
      <div class="notice ${linked?'':'warning'}">${icon(linked?'link':'info',16)}<p>${linked?'현재 버전·빌드·파일 해시에 연결됐습니다. 기기 실행 TC에는 별도의 시험 증거가 필요합니다.':'분석 결과를 검수에 사용하려면 현재 빌드에 연결하세요. APK의 버전·빌드는 파일에서 읽은 값과 일치해야 합니다.'}</p></div>
      <div class="actions">${inputError?'':button('artifact-bind',linked?'이 자료로 재검수':'현재 빌드에 연결','link','primary')}${button('artifact-download','파일 분석 JSON','download')}${button('profile-export','현재 프로필','download')}</div>
      <div class="section-label">확인한 사실과 검토 후보 · ${findings.length}개</div><div class="artifact-findings">${findings.slice(0,100).map(f=>`<div class="artifact-finding"><div class="artifact-finding-top"><strong>${esc(f.title||f.id)}</strong>${badge(f.status)}</div><p>${esc(f.detail||'')}</p><small>${esc(f.id)} · ${esc(f.category||'정적 분석')}${f.evidence?' · '+esc(typeof f.evidence==='string'?f.evidence:JSON.stringify(f.evidence)):''}</small></div>`).join('')||'<p class="subtle">상세 범위와 제한을 확인하세요.</p>'}</div>
      ${findings.length>100?'<p class="subtle">화면에는 처음 100개를 표시합니다. 전체 결과는 JSON에서 확인하세요.</p>':''}
      <details class="artifact-details"><summary>검사 범위와 제한</summary><ul>${(a.limitations||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ul><pre class="code-block">${esc(JSON.stringify({coverage:scope,files:a.files},null,2))}</pre></details></div></section>`;
  }
  function render() {
    const p=ctx.current(), a=p.artifactDraft||p.artifactAnalysis;
    return `${header('파일 · APK 시험','파일 분석부터 실제 기기 증거까지, 출시 빌드에 연결하세요.',button('evidence','실행 증거 가져오기','upload'))}${ctx.appSelector()}
      <div class="artifact-presets"><span>검수 프로젝트 빠른 시작</span>${[['mytube','MyTubeplayer'],['javascript','JavaScript 앱'],['forge','Forge 게임'],['apk','Android APK']].map(([v,label])=>button('artifact-preset',label,'plus','small',`data-value="${v}"`)).join('')}</div>
      <div class="grid-three artifact-types"><div class="panel artifact-type">${icon('code',23)}<h3>JavaScript 앱</h3><p>웹 번들·소스 ZIP과 개별 텍스트 파일. 실행 설정, 브리지·결제·미디어 관련 검토 후보를 찾습니다.</p><span>ZIP · JS · HTML · JSON</span></div><div class="panel artifact-type">${icon('layers',23)}<h3>Forge 게임</h3><p>프로젝트·웹 내보내기 ZIP. Godot 설정, Lua·GDScript, 게임 리소스 구성을 식별합니다.</p><span>ZIP · project.godot · export_presets.cfg</span></div><div class="panel artifact-type">${icon('android',23)}<h3>Android APK</h3><p>바이너리 Manifest, 권한, 패키지 정보와 네이티브 라이브러리 정렬을 읽습니다.</p><span>APK · 최대 128 MB</span></div></div>
      <section class="panel section-gap"><div class="panel-head"><div><h2>검수할 파일 선택</h2><p>분석은 이 브라우저에서 수행합니다. 업로드한 코드나 APK를 실행하지 않습니다.</p></div></div><div class="artifact-upload-body"><div class="field"><label for="artifact-kind">입력 유형</label><select id="artifact-kind" ${busy?'disabled':''}>${[['auto','파일 구성으로 자동 감지'],['javascript','JavaScript 앱'],['forge','Forge 게임'],['apk','Android APK']].map(([v,label])=>`<option value="${v}" ${v===inputKind?'selected':''}>${label}</option>`).join('')}</select></div>
      <label class="artifact-drop ${busy?'busy':''}">${icon(busy?'clock':'upload',30)}<strong>${busy?'파일을 분석하고 있습니다…':'APK · ZIP · 소스 파일 선택'}</strong><span>개별 파일 128 MB 이하 · 분석 결과와 SHA-256 저장</span><input type="file" id="artifact-package" ${busy?'disabled':''} accept=".apk,.zip,.js,.mjs,.cjs,.jsx,.ts,.tsx,.html,.json,.css,.gd,.lua,.godot,.cfg,.xml" aria-label="검수 패키지 선택"></label>
      <p class="subtle">AAB·IPA 직접 분석, DEX 역컴파일, 암호화된 PCK 내부 분석은 지원 범위 밖입니다. 분석하지 못한 파일은 결과에 표시됩니다.</p><div class="inline-error" role="alert">${esc(error)}</div>
      <details class="artifact-details"><summary>로컬에서 생성한 파일 분석 JSON 가져오기</summary><p class="subtle">자동화 키트의 artifact-runner.mjs 결과를 선택하세요. 아직 현재 빌드의 증거로 연결되지는 않습니다.</p><input type="file" id="artifact-analysis-json" accept=".json" aria-label="파일 분석 JSON 선택"></details></div></section>
      ${a?reportView(a):`<div class="notice section-gap">${icon('info',16)}<p>${esc(p.name)}의 실제 파일 분석을 기다리고 있습니다. 샘플 UI나 도구 자체 시험 결과는 이 앱의 출시 증거로 계산하지 않습니다.</p></div>`}
      <section class="panel section-gap"><div class="panel-head"><div><h2>Android 서명 · 설치 · 첫 실행</h2><p>Android SDK가 있는 로컬 PC에서 실행하고, 생성된 증거 JSON을 가져오세요.</p></div>${button('download-kit','자동화 키트','download')}</div><div class="artifact-upload-body"><pre class="code-block">node artifact-runner.mjs --input MyTubeplayer.apk --kind apk --out apk-analysis.json
node android-check.mjs --apk MyTubeplayer.apk --profile mytubeplayer-profile.json \
  --analysis apk-analysis.json --out android-evidence.json</pre><p>서명 검증에는 <code>apksigner</code>를 사용합니다. 설치·시작 시험은 <code>--serial 기기ID --install-and-launch</code>를 추가해 선택한 시험 기기에서 실행합니다.</p><p class="provenance">기기가 연결되지 않았거나 도구가 없으면 미실행으로 남습니다. 설치·시작 성공은 게임 플레이, 결제, YouTube 재생이나 스토어 승인을 의미하지 않습니다.</p></div></section>`;
  }
  async function handleInput(target) {
    if (target.id==='artifact-kind') {inputKind=target.value; return true;}
    if (!['artifact-package','artifact-analysis-json'].includes(target.id)) return false;
    const file=target.files?.[0]; if (!file || busy) return true;
    const p=ctx.current(); const isJSON=target.id==='artifact-analysis-json';
    busy=true; error=''; ctx.render();
    try {
      if (file.size>(isJSON?10:128)*1024*1024) throw new Error(isJSON?'분석 JSON은 10 MB 이하로 선택하세요.':'128 MB 이하의 파일을 선택하세요.');
      const result=isJSON?validateAnalysis(JSON.parse(await file.text())):await analyzeArtifact(new Uint8Array(await file.arrayBuffer()),{filename:file.name,kind:inputKind});
      p.artifactDraft=structuredClone(result); await ctx.save(); ctx.toast(result.metadata?.inputError?'파일 분석이 보류되었습니다. 입력/도구 오류와 해제 방법을 확인하세요.':`${p.name} 파일 분석 완료. 빌드에 연결해 검수를 진행하세요.`);
    } catch(e) {error=e.message || '파일을 분석하지 못했습니다.';}
    finally {busy=false;ctx.render();}
    return true;
  }
  async function handleAction(action,value) {
    if (action==='artifact-preset') {ctx.newPreset(value);error='';return true;}
    if (action==='artifact-download') {const a=ctx.current().artifactDraft||ctx.current().artifactAnalysis;if(a)ctx.download('artifact-analysis.json',JSON.stringify(a,null,2));return true;}
    if (action!=='artifact-bind') return false;
    try {const p=ctx.current();bindAnalysis(p,p.artifactDraft||p.artifactAnalysis);await ctx.save();ctx.toast('파일을 현재 빌드에 연결했습니다.');await ctx.runReview();}
    catch(e) {error=e.message;ctx.render();ctx.toast(error,true);}
    return true;
  }
  return {render,handleInput,handleAction};
}
