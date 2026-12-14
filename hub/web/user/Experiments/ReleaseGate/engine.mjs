import {evaluateListingRule,validateStoreListing,listingSnapshot,listingBinding} from './store-listing.mjs';
import {RULES,RULESET_VERSION,POLICY_DATE} from './rules.mjs';
import {activeAnalysis,artifactHash} from './artifact-binding.mjs';
import {summarizeResults,makeChannel} from './report-channels.mjs';
import {withDecision,withCriteria,isReasonCompatible,validFailureEvidence} from './decision-contract.mjs';
import {evaluateAcceptanceRule} from './acceptance-checks.mjs';
export {RULES,RULESET_VERSION,POLICY_DATE};
export function buildKey(p){ const hash=artifactHash(p); return `${p.id||''}|${p.version||''}|${p.build||''}${hash?'|'+hash:''}`; }
export function profileSignature(p){const {updatedAt,artifactDraft,storeListing,...rest}=p; return JSON.stringify({...rest,...(storeListing?{storeListing:listingSnapshot(p)}:{})});}
export function httpsUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&Boolean(u.hostname)&&!u.username&&!u.password&&!['localhost','127.0.0.1','0.0.0.0','::1'].includes(u.hostname);}catch{return false;}}
export function applicablePlatforms(r,p){return r.platforms.filter(s=>(p.platforms||[]).includes(s)).filter(s=>r.scope!=='hostSafety'||(s==='ios'?p.features?.miniApps!=='no'||p.features?.ugc!=='no':p.features?.ugc!=='no'));}
function urlCheck(value){try{const u=new URL(value);if(!['http:','https:'].includes(u.protocol)||!u.hostname||u.username||u.password)return out('fail','웹 URL 형식이 아닙니다. 인증 정보가 들어간 URL은 사용하지 마세요.');const h=u.hostname.toLowerCase();if(h==='localhost'||h.endsWith('.local')||/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)||/^172\.(1[6-9]|2\d|3[01])\./.test(h)||h.includes(':'))return pending('사설·로컬 주소인지 확인하세요. 실제 공개 접근을 별도로 검증해야 합니다.');if(u.protocol==='http:')return out('review','HTTP 주소입니다. 공개 접근성과 전송 보안을 검토하고 가능하면 HTTPS를 사용하세요.','입력값 검사','POLICY_SCOPE_UNCONFIRMED');return out('pass','HTTPS URL 문법 확인. 실제 접근·내용은 별도 TC에서 확인합니다.');}catch{return out('fail','유효한 웹 URL을 입력하세요.');}}
const out=(status,detail,method='입력값 검사',reasonCode)=>({status,detail,method,...(reasonCode?{reasonCode}:{})});
const pending=(detail='현재 빌드의 검증 결과와 증거가 필요합니다.',reasonCode='INPUT_MISSING')=>out('review',detail,'증거 필요',reasonCode);
function evidence(r,p){
 const inspected=activeAnalysis(p);
 if(inspected){
  const found=id=>inspected.findings.find(f=>f.id===id&&f.status==='fail');
  const exported=r.id==='APK-003'&&inspected.kind==='apk'?found('ART-APK-EXPORTED'):null;
  const badPackage=r.id==='JS-001'?found('ART-JS-PACKAGE-JSON'):null;
  const bad64=r.id==='APK-004'&&inspected.kind==='apk'?(inspected.metadata.nativeLibraries||[]).filter(l=>l.inspected&&l.bits===64&&l.loadAlignment16k===false):[];
  if(exported||badPackage)return out('fail',`${(exported||badPackage).detail} · 현재 파일 SHA-256 ${inspected.file.sha256}. 실행 시험은 별도입니다.`,'정적 파일 반례');
  if(bad64.length)return out('fail',`검사한 64비트 ELF ${bad64.length}개가 16 KB LOAD 정렬 조건을 충족하지 않습니다: ${bad64.slice(0,5).map(l=>l.path).join(', ')}. 제품 호환성 게이트의 실패이며 시행일과 실제 기기 시험은 별도 확인합니다.`,'정적 파일 반례');
 }
 const v=p.checks?.[r.id]?.method==='ci'?p.checks[r.id]:null;
 if(v&&r.scope==='listing'&&v.listingBinding!==listingBinding(p))return {...pending('스토어 문구·이미지 또는 대상 자료가 변경됐습니다. 현재 자료로 다시 검토하세요.'),origin:'ci',executionState:'not-run',executionScope:'not-run',evidenceBinding:'stale',evidenceRef:v.ref||'',submittedEvidence:v.evidence};
 if(v && v.buildKey===buildKey(p) && ['pass','fail','review'].includes(v.status) && typeof v.evidence==='string' && v.evidence.trim().length>=5){
  if(v.executionState==='not-run'&&v.status!=='review')return {...pending('미실행으로 표시된 CI 기록은 통과·실패 실행 결과로 사용할 수 없습니다.','INVALID_EVIDENCE'),origin:'ci',executionState:'not-run',executionScope:'not-run',evidenceRef:v.ref||'',evidenceAt:v.at};
  const required=applicablePlatforms(r,p);
  const missing=required.filter(s=>!v.platforms?.includes(s));
  if(!required.some(s=>v.platforms?.includes(s)))return {...pending('이 TC가 적용되는 플랫폼의 증거가 아닙니다. 현재 대상 플랫폼에서 검증하세요.','EVIDENCE_SCOPE_INCOMPLETE'),origin:'ci',executionState:'not-run',executionScope:'not-run',evidenceRef:v.ref||'',submittedEvidence:v.evidence};
  const kindMissing=v.status==='pass'&&r.requiredExecutionKinds&&!r.requiredExecutionKinds.includes(v.executionKind);
  const detail=v.evidence+(kindMissing?` · 필요한 실행 종류: ${r.requiredExecutionKinds.join(', ')}; 제출: ${v.executionKind||'미확인'}`:'')+(missing.length?` · 추가 플랫폼 증거 필요: ${missing.join(', ')}`:'');
  return {...out(v.status==='pass'&&(missing.length||kindMissing)?'review':v.status,detail,'CI 제출 증거'),origin:'ci',executionState:v.executionState||(v.status==='review'?'not-run':'executed'),executionScope:'ci-evidence',declaredScope:v.declaredScope||'',evidenceAt:v.at,evidenceRef:v.ref||'',evidencePlatforms:v.platforms||[],reasonCode:(missing.length||kindMissing)&&v.status==='pass'?'EVIDENCE_SCOPE_INCOMPLETE':v.reasonCode,executionKind:v.executionKind};
 }
 if(v && v.buildKey!==buildKey(p)) return {...pending('이전 버전·빌드의 증거입니다. 현재 빌드에서 다시 검증하세요.'),origin:'ci',executionState:'not-run',executionScope:'not-run',evidenceBinding:'stale',evidenceAt:v.at,evidenceRef:v.ref||'',evidencePlatforms:v.platforms||[],submittedEvidence:v.evidence,submittedStatus:v.status,evidenceBuildKey:v.buildKey};
 if(r.id==='APK-004'&&inspected?.coverage?.nativeLibraries?.complete===false)return pending('일부 네이티브 라이브러리의 ELF 검사 범위가 부족합니다. 누락된 파일 검사와 패키징·16 KB 실기기 증거가 필요합니다.','NATIVE_COVERAGE_INCOMPLETE');
 return pending(undefined,'NOT_RUN');
}
function compareNumber(value,minimum,label){
 if(value===undefined||value===null||value==='')return pending(`${label} 값이 없습니다.`);
 const n=Number(value); if(!Number.isInteger(n)||n<0)return pending(`${label} 값이 유효하지 않아 적용 기준과 비교할 수 없습니다.`,'INVALID_EVIDENCE');
 return out(n>=minimum?'pass':'fail',`${label} ${n} · 기준 ${minimum} 이상`);
}
function applicability(r,p){
 if(!applicablePlatforms(r,p).length) return out('na','선택한 스토어·기능에 적용되지 않습니다.','적용 조건');
 if(r.product && r.product!==p.product) return out('na','PlayHub 전용 제품 TC입니다.','적용 조건');
 if(r.runtimeKinds){if(!p.runtime||p.runtime==='unconfirmed'||!['web','webview','hybrid','forge','native','engine'].includes(p.runtime))return pending('실제 실행 구조를 앱 정보에서 먼저 확인하세요.','APPLICABILITY_UNKNOWN');if(!r.runtimeKinds.includes(p.runtime))return out('na','선택한 실행 구조에 적용되지 않습니다.','적용 조건');}
 if(r.feature){const f=p.features?.[r.feature];if(f==='no')return out('na','이 기능을 사용하지 않는 것으로 설정했습니다.','적용 조건');if(f!=='yes')return pending('기능 사용 여부가 미확인입니다. 앱 프로필에서 적용 조건을 먼저 지정하세요.','APPLICABILITY_UNKNOWN');}
 if(r.scope==='hostSafety'&&applicablePlatforms(r,p).some(s=>s==='ios'?![p.features?.miniApps,p.features?.ugc].includes('yes'):p.features?.ugc!=='yes'))return pending('미니게임·UGC 제공 여부를 먼저 확인하세요. Apple 4.7 대상은 직접 제작 게임도 포함합니다.','APPLICABILITY_UNKNOWN');
 return null;
}
function evaluateAutomaticRule(r,p){
 const condition=applicability(r,p);if(condition)return condition;
 const accepted=evaluateAcceptanceRule(r,p);if(accepted)return accepted;
 const m=p.metadata||{},a=p.artifacts||{};
 const inspected=activeAnalysis(p);
 if(['targetSdk','debuggable'].includes(r.type)&&p.artifacts?.androidSourceHash&&(!inspected||inspected.kind!=='apk'||inspected.file.sha256!==p.artifacts.androidSourceHash))return pending('이전 빌드 APK에서 읽은 값입니다. 현재 빌드의 APK를 다시 연결하세요.','EVIDENCE_STALE');
 switch(r.type){
  case 'storeListing':return evaluateListingRule(r,p);
  case 'artifactIdentity':{if(!inspected||inspected.kind!=='apk')return pending('현재 버전·빌드에 연결된 실제 APK 분석과 SHA-256이 필요합니다.');const d=inspected.metadata.android;if(!d?.packageId||p.artifacts?.packageId!==d.packageId||String(d.versionName)!==p.version||String(d.versionCode)!==p.build)return pending('APK Manifest와 프로필의 패키지·버전·빌드 식별을 대조하세요.','EVIDENCE_STALE');return out('pass',`${d.packageId} · ${d.versionName} (${d.versionCode}) · SHA-256 ${inspected.file.sha256}. 파일 식별 범위이며 서명·기기 동작은 별도입니다.`,'APK 파일 분석');}
  case 'name':{const value=m.title||p.name||'';if(!value.trim())return pending('스토어 앱 이름을 입력하세요.');const n=[...value].length;const min=p.platforms.includes('ios')?2:1;return out(n>=min&&n<=30?'pass':'fail',`입력된 이름 ${n}자 · 허용 ${min}–30자 (Unicode code point 기준)`);}
  case 'placeholder':{if(!m.description)return pending('스토어 설명을 입력하세요.');const terms=m.description.match(/lorem ipsum|\bTODO\b|coming soon|여기에 입력|임시 설명|테스트용 앱/gi)||[];return terms.length?out('review',`검토 후보: ${[...new Set(terms)].join(', ')}. 문맥을 확인하세요.`,'문자열 검사','STATIC_SIGNAL_ONLY'):out('pass','입력된 설명에서 설정된 임시 문구 패턴을 찾지 못했습니다.','문자열 검사');}
  case 'launcher':{if(!m.launcherName||!m.title)return pending('기본 언어 런처 이름과 스토어 이름이 필요합니다.');const norm=s=>s.trim().toLowerCase().replace(/\s+/g,' ');return norm(m.launcherName)===norm(m.title)?out('pass',`런처·스토어 이름 일치: ${m.title}`):out('review',`런처 “${m.launcherName}” / 스토어 “${m.title}”. 언어·축약 차이를 확인하세요.`);}
  case 'url':{const v=m[r.field];return !v?pending('URL을 입력하세요.'):urlCheck(v);}
  case 'urlEvidence':{const v=m[r.field];if(!v)return pending('URL과 실제 접근·동작 증거가 필요합니다.');const u=urlCheck(v);if(u.status!=='pass')return u;return evidence(r,p);}
  case 'targetSdk':{if(!['new','update','existing'].includes(p.submission))return pending('신규·업데이트·기존 배포 중 실제 제출 범위를 확인하세요.','POLICY_SCOPE_UNCONFIRMED');if(p.submission==='existing')return out('review','이 규칙은 신규·업데이트 제출 기준입니다. 기존 앱 노출 유지 요건은 별도 검토하세요.','정책 범위','POLICY_SCOPE_UNCONFIRMED');const min={mobile:36,wear:35,automotive:35,tv:34,xr:34}[p.formFactor];if(!min)return pending('Android 기기 유형을 선택하세요.');return compareNumber(inspected?.kind==='apk'?inspected.metadata.android?.targetSdk:a.targetSdk,min,'targetSdk');}
  case 'appleSdk':{const major=v=>(v===undefined||v===null||v==='')?'':/^\d+(\.\d+){0,3}$/.test(String(v))?Number(String(v).split('.')[0]):NaN;const x=compareNumber(major(a.xcode),26,'Xcode 주요 버전'),s=compareNumber(major(a.iosSdk),26,'iOS SDK 주요 버전');return out([x.status,s.status].includes('fail')?'fail':[x.status,s.status].includes('review')?'review':'pass',`${x.detail} / ${s.detail}`);}
  case 'debuggable':{const debug=inspected?.kind==='apk'?inspected.metadata.android?.debuggable:a.debuggable;if(debug===undefined||debug===null)return pending('최종 release Manifest의 debuggable 정보가 없습니다.');if(typeof debug!=='boolean')return pending('debuggable은 현재 Manifest에서 확인한 true/false 불리언이어야 합니다.','INVALID_EVIDENCE');return out(debug===false?'pass':'fail',debug===false?'제공된 release Manifest: debuggable=false':'제공된 release Manifest: debuggable=true','파일·빌드 정보');}
  case 'testAds':{if(!a.releaseScan || a.releaseScan.buildKey!==buildKey(p)||!Number.isInteger(a.releaseScan.fileCount)||a.releaseScan.fileCount<1||!Array.isArray(a.releaseScan.testIds))return pending('현재 빌드의 출시용 JS·HTML·JSON 텍스트 파일을 검사하세요.');const s=a.releaseScan;return out(s.testIds.length?'fail':'pass',s.testIds.length?`검사한 ${s.fileCount}개 파일에서 ${s.testIds.join(', ')} 검출`:`검사한 ${s.fileCount}개 텍스트 파일에서 테스트 광고 ID 0건. 업로드하지 않은 파일은 검사 범위 밖입니다.`,'파일 분석');}
  case 'purpose':{const used=a.usedResources;if(!Array.isArray(used)||!used.length)return pending('실제로 사용하는 보호 자원과 Info.plist를 제공하세요.');const keys={camera:['NSCameraUsageDescription'],microphone:['NSMicrophoneUsageDescription'],photos:['NSPhotoLibraryUsageDescription'],photosAdd:['NSPhotoLibraryAddUsageDescription'],location:['NSLocationWhenInUseUsageDescription'],locationAlways:['NSLocationWhenInUseUsageDescription','NSLocationAlwaysAndWhenInUseUsageDescription']};const missing=used.filter(v=>!keys[v]||keys[v].some(k=>!String(a.purposeStrings?.[k]||'').trim()));return out(missing.length?'fail':'pass',missing.length?`목적 설명 누락: ${missing.join(', ')}`:'선택한 보호 자원의 목적 문자열 존재 확인. 설명의 명확성·실제 사용 자원의 완전성은 별도 검토하세요.','파일·입력값 검사');}
  case 'startup':{if(a.startupMs===undefined||a.startupMs===null||a.startupMs==='')return pending('토스 앱에서 측정한 최초 화면 도달 시간과 조건이 필요합니다.');if(!String(a.startupEvidence||'').trim())return pending('측정 기기·네트워크·빌드 조건을 입력하세요.');const n=Number(a.startupMs);if(!Number.isFinite(n)||n<0)return pending('유효한 비음수 지연 측정값이 필요합니다.','INVALID_EVIDENCE');return out(n<=10000?'pass':'fail',`최초 화면 ${n}ms · ${a.startupEvidence}`,'측정값 평가');}
  case 'analytics':{const s=a.eventsSent,q=a.eventsReceived;if(s===undefined||q===undefined||s===''||q==='')return pending('같은 event ID·시간 구간의 전송·수신 수가 필요합니다.');if(!a.eventsScope)return pending('집계 시간·이벤트와 수집 지연 처리 조건을 입력하세요.');const sent=Number(s),received=Number(q);if(!Number.isInteger(sent)||!Number.isInteger(received)||sent<1||received<0)return out('review','전송 1건 이상의 유효한 정수 표본이 필요합니다.','측정값 평가');return out(sent===received?'pass':'review',`전송 ${sent} / 수신 ${received} · ${a.eventsScope}. 집계 지연·중복·표본의 적절성을 확인하세요.`,'측정값 평가');}
  default:return evidence(r,p);
 }
}
function automaticResult(r,p){
 const value=evaluateAutomaticRule(r,p);
 if(value.status==='na')return {...value,origin:'applicability',executionState:'not-applicable',executionScope:'not-run'};
 if(value.origin==='ci')return {...value,evidenceRecorded:true};
 if(['증거 필요','정책 범위','적용 조건'].includes(value.method))return {...value,origin:'pending',executionState:'not-run',executionScope:'not-run'};
 const inspected=activeAnalysis(p),artifact=!!inspected&&(['artifactIdentity','debuggable','targetSdk','releaseContract'].includes(r.type)||value.method==='정적 파일 반례');
 const file=artifact||r.type==='testAds';
 return {...value,origin:'deterministic',executionState:'executed',executionScope:value.method==='이미지 파일 검사'?'listing-image':file?'static-artifact':'input-validation'};
}
function recordedEvidence(p,id,kind){
 const legacy=p.checks?.[id];
 if(kind==='ai')return p.aiChecks?.[id]||(legacy?.method==='ai'?legacy:null);
 return p.manualChecks?.[id]||(legacy&&legacy.method!=='ci'&&legacy.method!=='ai'?legacy:null);
}
function recordedResult(r,p,kind){
 if(!['evidence','urlEvidence'].includes(r.type))return null;
 const v=recordedEvidence(p,r.id,kind),answer=kind==='manual'?p.answers?.[r.id]:null;
 if(!v&&!['yes','no'].includes(answer))return null;
 const base={origin:kind,executionState:'not-run',executionScope:kind==='ai'?'ai-analysis':'manual-review',evidenceRecorded:true,evidenceAt:v?.at,evidenceRef:v?.ref||'',evidencePlatforms:v?.platforms||[],evidenceBuildKey:v?.buildKey,submittedEvidence:v?.evidence,submittedStatus:v?.claimedStatus||v?.status,analysisState:'recorded'};
 const condition=applicability(r,p);
 if(condition)return {...condition,...base,detail:[typeof v?.evidence==='string'?v.evidence:'',condition.detail].filter(Boolean).join(' · '),analysisState:condition.status==='na'?'not-applicable':'applicability-pending'};
 if(!v)return {...out(answer==='no'?'fail':'review',answer==='no'?'구현·준비되지 않았다고 입력했습니다.':'구현됨으로 입력했습니다. 실제 동작 검증 결과를 추가하세요.','사용자 선언'),...base,analysisState:'declaration'};
 if(kind==='manual'&&['ai','ci'].includes(v.method)||kind==='ai'&&v.method&&v.method!=='ai')return {...pending('저장된 증거의 검수 방식이 이 채널과 다릅니다. 올바른 채널로 다시 가져오세요.'),...base,analysisState:'invalid'};
 if(r.scope==='listing'&&v.listingBinding!==listingBinding(p))return {...pending('스토어 문구·이미지·화면 설명이 변경되어 이전 콘텐츠 검토를 현재 자료에 적용하지 않습니다.'),...base,analysisState:'stale'};
 if(v.buildKey!==buildKey(p))return {...pending('이전 버전·빌드 또는 다른 파일의 증거입니다. 현재 빌드에서 다시 검증하세요.'),...base,analysisState:'stale'};
 if(!['pass','fail','review'].includes(v.status)||typeof v.evidence!=='string'||v.evidence.trim().length<5)return {...pending('유효한 상태와 5자 이상의 검증 근거가 필요합니다.'),...base,analysisState:'invalid'};
 const required=applicablePlatforms(r,p),missing=required.filter(s=>!v.platforms?.includes(s));
 if(!required.some(s=>v.platforms?.includes(s)))return {...pending('기록의 플랫폼이 이 TC의 대상과 겹치지 않습니다. 적용 플랫폼의 근거가 필요합니다.','EVIDENCE_SCOPE_INCOMPLETE'),...base,analysisState:'scope-incomplete'};
 const unconfirmedFailure=kind==='ai'&&v.status==='fail'&&!validFailureEvidence(v.failureEvidence);
 const status=unconfirmedFailure||kind==='ai'&&v.status==='pass'||v.status==='pass'&&missing.length?'review':v.status;
 let detail=v.evidence;
 if(v.claimedStatus==='fail')detail+=' · 이전 실패 의견에는 명시적 반례 구조가 없어 보류로 유지합니다.';
 if(unconfirmedFailure)detail+=' · 실패 조건·기대값·관측 반례·참조가 없어 보류합니다. 위험 후보를 확정 실패로 사용하지 않습니다.';
 if(kind==='ai'&&v.status==='pass')detail+=' · AI 코드·정책 검토는 실제 동작 통과 증거로 사용하지 않습니다.';
 if(missing.length)detail+=` · 추가 플랫폼 증거 필요: ${missing.join(', ')}`;
 return {...out(status,detail,kind==='ai'?'AI 코드·정책 검토':v.method==='file'?'검토자 파일 확인':'검토자 확인'),...base,analysisState:'reviewed',declaredScope:v.declaredScope||'',failureEvidence:v.failureEvidence,reasonCode:unconfirmedFailure?'STATIC_SIGNAL_ONLY':missing.length&&v.status==='pass'?'EVIDENCE_SCOPE_INCOMPLETE':v.reasonCode};
}
function combineResults(r,p,automatic,ai,manual){
 if(automatic.status==='na')return automatic;
 const condition=applicability(r,p);if(condition)return automatic;
 const failure=[automatic,ai,manual].find(v=>v?.status==='fail');if(failure)return failure;
 if(automatic.status==='pass')return automatic;
 if(manual?.status==='pass'&&(!['urlEvidence'].includes(r.type)||urlCheck(p.metadata?.[r.field]).status==='pass'))return manual;
 return ai||manual||automatic;
}
export function evaluateRule(r,p){return withDecision(r,combineResults(r,p,automaticResult(r,p),recordedResult(r,p,'ai'),recordedResult(r,p,'manual')),p);}
export function review(profile,customCases=[]){
 const rules=[...RULES,...customCases].map(withCriteria),automatic=[],ai=[],manual=[],results=[];
 for(const rule of rules){
  const a=automaticResult(rule,profile),i=recordedResult(rule,profile,'ai'),m=recordedResult(rule,profile,'manual');
  automatic.push(withDecision(rule,a,profile));if(i)ai.push(withDecision(rule,i,profile));if(m)manual.push(withDecision(rule,m,profile));
  results.push(withDecision(rule,combineResults(rule,profile,a,i,m),profile));
 }
 const summary=summarizeResults(results),analysis=activeAnalysis(profile);
 return {reportSchemaVersion:2,id:`run-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,appId:profile.id,name:profile.name,version:profile.version||'',build:profile.build||'',buildKey:buildKey(profile),signature:profileSignature(profile),ruleset:RULESET_VERSION,policyDate:POLICY_DATE,createdAt:new Date().toISOString(),demo:!!profile.demo,platforms:[...profile.platforms],artifactSha256:analysis?.file?.sha256||null,artifactAnalysis:analysis?structuredClone(analysis):null,listingSnapshot:profile.storeListing?listingSnapshot(profile):null,results,summary,gate:summary.blockers?'blocked':summary.missing||!profile.version?.trim()||!profile.build?.trim()?'pending':'ready',channels:{automated:makeChannel('automated',automatic),ai:makeChannel('ai',ai),manual:makeChannel('manual',manual)}};
}
export function scanReleaseTexts(files,profile){
 const testIds=new Set();let bytes=0;
 for(const f of files){bytes+=f.text.length;for(const id of f.text.match(/ait-ad-test-[A-Za-z0-9_-]+/g)||[])testIds.add(id);}
 return {buildKey:buildKey(profile),fileCount:files.length,files:files.map(f=>f.name),bytes,testIds:[...testIds],at:new Date().toISOString()};
}
export function validateProfile(p){
 if(!p||typeof p!=='object'||Array.isArray(p))throw new Error('프로필 JSON 객체가 필요합니다.');
 if(typeof p.id!=='string'||!p.id.trim()||typeof p.name!=='string'||!p.name.trim())throw new Error('id와 name 문자열이 필요합니다.');
 if(!Array.isArray(p.platforms)||!p.platforms.length||p.platforms.some(s=>!['ios','android','toss'].includes(s)))throw new Error('platforms에는 ios, android, toss 중 하나 이상을 지정하세요.');
 for(const key of ['metadata','artifacts','features','answers','checks','aiChecks','manualChecks'])if(p[key]!==undefined&&(!p[key]||typeof p[key]!=='object'||Array.isArray(p[key])))throw new Error(`${key}는 객체여야 합니다.`);
 if(p.runtime!==undefined&&!['web','webview','hybrid','forge','native','engine','unconfirmed'].includes(p.runtime))throw new Error('runtime은 web, webview, hybrid, forge, native, engine 또는 unconfirmed이어야 합니다.');
 if(p.storeListing!==undefined)validateStoreListing(p.storeListing);
 if(p.reviewCases!==undefined){
  if(!Array.isArray(p.reviewCases))throw new Error('reviewCases는 TC 배열이어야 합니다.');
  const ids=new Set(RULES.map(r=>r.id));
  for(const c of p.reviewCases){
   if(!c||typeof c.id!=='string'||!c.id.trim()||ids.has(c.id)||c.type!=='evidence'||!Array.isArray(c.platforms)||!c.platforms.length||c.platforms.some(s=>!['ios','android','toss'].includes(s))||!['P0','P1','P2'].includes(c.priority)||!Array.isArray(c.steps)||!c.steps.length||c.steps.some(s=>typeof s!=='string'||!s.trim())||typeof c.title!=='string'||!c.title.trim()||typeof c.expected!=='string'||!c.expected.trim())throw new Error('reviewCases의 TC는 고유 ID, evidence 유형, 플랫폼, 우선순위, 제목, 절차, 기대 결과가 필요합니다.');
   ids.add(c.id);
  }
  p.reviewCases=p.reviewCases.map(c=>withCriteria({...c,gate:c.priority!=='P2'}));
 }
 return p;
}
export function importEvidence(p,data,customCases=[]){
 if(!data||data.schemaVersion!==1||!Array.isArray(data.checks))throw new Error('schemaVersion: 1 및 checks 배열이 필요합니다.');
 if(data.appId!==p.id||data.version!==(p.version||'')||data.build!==(p.build||''))throw new Error('앱 ID·버전·빌드가 현재 프로젝트와 다릅니다. 일치하는 프로젝트에서 가져오세요.');
 if(!p.version||!p.build)throw new Error('CI 증거를 연결하려면 버전과 빌드 식별자를 먼저 입력하세요.');
 if(artifactHash(p)&&!activeAnalysis(p))throw new Error('연결된 파일 분석이 현재 앱·버전·빌드와 일치하지 않습니다. 현재 산출물을 다시 연결한 뒤 증거를 가져오세요.');
 if(artifactHash(p)&&data.artifactSha256!==artifactHash(p))throw new Error('증거의 artifactSha256이 현재 연결된 파일과 다릅니다. 같은 버전이라도 파일이 바뀌면 재검수하세요.');
 const ruleMap=new Map([...RULES,...customCases].map(r=>[r.id,r]));
 const stable=value=>JSON.stringify((function sort(v){return Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;})(value));
 const ids=new Set([...RULES,...customCases].filter(r=>r.type==='evidence'||r.type==='urlEvidence').map(r=>r.id));
 const seen=new Set(),next={},nextAi={...(p.aiChecks||{})},nextManual={...(p.manualChecks||{})};
 for(const [id,v] of Object.entries(p.checks||{})){
  if(v?.method==='ai'){if(!Object.hasOwn(nextAi,id))nextAi[id]=v;}
  else if(v?.method==='ci')next[id]=v;
  else if(!Object.hasOwn(nextManual,id))nextManual[id]=v;
 }
 for(const c of data.checks){
  if(!c||!ids.has(c.id)||!['pass','fail','review'].includes(c.status)||typeof c.evidence!=='string'||c.evidence.trim().length<5||!Array.isArray(c.platforms)||!c.platforms.length||c.platforms.some(s=>!p.platforms.includes(s)))throw new Error('증거에는 지원 TC ID, 상태, platforms 배열, 5자 이상의 근거가 필요합니다. 자동 규칙 결과는 덮어쓸 수 없습니다.');
  if(!['ai','ci'].includes(c.method))throw new Error('가져오는 증거에 method: ai 또는 ci를 명시하세요.');
  if(c.reasonCode!==undefined&&(typeof c.reasonCode!=='string'||!isReasonCompatible(c.method==='ai'&&c.status==='pass'?'review':c.status,c.reasonCode)))throw new Error('reasonCode가 판정 상태와 맞지 않거나 지원되지 않습니다.');
  if(c.failureEvidence!==undefined&&!validFailureEvidence(c.failureEvidence))throw new Error('failureEvidence에는 basis·expected·observed·reference의 구체적 반례가 필요합니다.');
  if(c.executionKind!==undefined&&!['static-artifact','syntax','isolated-function','device','console','network','automated-unspecified'].includes(c.executionKind))throw new Error('지원되는 executionKind를 지정하세요.');
  if(!applicablePlatforms(ruleMap.get(c.id),p).some(s=>c.platforms.includes(s)))throw new Error('증거 플랫폼이 이 TC의 적용 플랫폼과 겹치지 않습니다.');
  if(ruleMap.get(c.id)?.scope==='listing'&&(!p.storeListing||!data.listingSnapshot||stable(data.listingSnapshot)!==stable(listingSnapshot(p))))throw new Error('스토어 콘텐츠 검토의 listingSnapshot이 현재 문구·이미지와 다릅니다. 현재 자료 패키지로 다시 검토하세요.');
  const key=`${c.method}:${c.id}`;if(seen.has(key))throw new Error('같은 검수 방식 안에 중복된 TC ID가 있습니다. AI와 CI는 같은 TC를 각각 기록할 수 있습니다.');
  if(c.executionState!==undefined&&!['executed','not-run'].includes(c.executionState))throw new Error('executionState는 executed 또는 not-run이어야 합니다.');
  if(c.method==='ci'&&c.executionState==='not-run'&&c.status!=='review')throw new Error('미실행 CI 결과는 review로 기록하세요.');
  const method=c.method,unconfirmedFailure=method==='ai'&&c.status==='fail'&&!validFailureEvidence(c.failureEvidence),status=unconfirmedFailure||method==='ai'&&c.status==='pass'?'review':c.status;
  const item={status,evidence:c.evidence.slice(0,6000),platforms:[...new Set(c.platforms)],method,ref:typeof c.ref==='string'?c.ref.slice(0,2048):'',at:typeof c.at==='string'?c.at.slice(0,80):new Date().toISOString(),buildKey:buildKey(p),executionState:method==='ai'?'not-run':c.executionState||(status==='review'?'not-run':'executed'),declaredScope:typeof c.declaredScope==='string'?c.declaredScope.slice(0,1000):typeof c.executionScope==='string'?c.executionScope.slice(0,1000):''};
  if(c.reasonCode&&isReasonCompatible(status,c.reasonCode))item.reasonCode=c.reasonCode;
  if(unconfirmedFailure){item.reasonCode='STATIC_SIGNAL_ONLY';item.claimedStatus='fail';}
  if(c.failureEvidence)item.failureEvidence=structuredClone(c.failureEvidence);
  if(c.executionKind)item.executionKind=c.executionKind;
  if(ruleMap.get(c.id)?.scope==='listing')item.listingBinding=listingBinding(p);
  seen.add(key);if(method==='ai')nextAi[c.id]=item;else next[c.id]=item;
 }
 p.checks=next;p.aiChecks=nextAi;p.manualChecks=nextManual;return seen.size;
}
