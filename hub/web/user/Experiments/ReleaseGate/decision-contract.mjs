// Shared by browser, CLI, MCP and exported reports. No status is inferred from prose.
export const DECISION_CONTRACT_VERSION='1.0.0';
export const REASON_CODES=Object.freeze({
 CRITERIA_MET:{category:'evidence',label:'명시한 범위의 기준 충족'},
 REQUIREMENT_NOT_MET:{category:'app',label:'확인된 값이 기준 미달'},
 OBSERVED_FAILURE:{category:'app',label:'실행 또는 정적 반례 확인'},
 AI_CONFIRMED_FINDING:{category:'app',label:'AI 분석의 명시적 반례 근거'},
 REVIEWER_DECLARED_FAILURE:{category:'app',label:'검토자가 확인한 미충족'},
 RELEASE_IDENTITY_MISMATCH:{category:'app',label:'승인된 출시 식별자 불일치'},
 BILLING_VERSION_UNSUPPORTED:{category:'app',label:'적용 기한을 넘긴 결제 SDK'},
 NOT_APPLICABLE:{category:'applicability',label:'명시적 적용 제외'},
 INPUT_MISSING:{category:'input',label:'필수 입력 미확인',clear:'이 TC의 필수 입력과 제출 대상·조건을 제공하세요.'},
 NOT_RUN:{category:'evidence',label:'시험 미실행',clear:'명시된 절차를 현재 빌드에서 실행하고 명령·로그·관측 결과를 연결하세요.'},
 APPLICABILITY_UNKNOWN:{category:'applicability',label:'적용 여부 미확인',clear:'실제 기능·런타임·대상 스토어를 확인하고 적용 또는 제외 근거를 기록하세요.'},
 ENV_TOOL_MISSING:{category:'environment',label:'검증 도구·환경 부재',clear:'필요한 도구·선택한 시험 기기를 준비한 환경에서 같은 산출물을 검증하세요.'},
 TOOL_ERROR:{category:'tool',label:'검수 도구 오류',clear:'도구 오류를 해결한 뒤 원본 SHA-256을 유지한 채 재검사하고 오류 로그를 보존하세요.'},
 ORIGINAL_BYTES_MISSING:{category:'input',label:'원본 파일 검사 미완료',clear:'현재 자료의 실제 원본 바이트를 제공하고 해시·파일 구조·디코딩을 다시 확인하세요.'},
 STATIC_SIGNAL_ONLY:{category:'evidence',label:'정적 위험 후보만 확인',clear:'후보 경로의 도달 가능성·입력·기대값·관측 반례 또는 정상 실행 증거를 확보하세요.'},
 REMOTE_ASSET_UNINSPECTED:{category:'input',label:'원격 콘텐츠 검사 미완료',clear:'정상·변조·비승인 콘텐츠와 실제 대상 플랫폼의 로드·거부 로그를 확보하세요.'},
 POLICY_SCOPE_UNCONFIRMED:{category:'policy',label:'정책 적용 범위 미확정',clear:'공식 출처의 대상 지역·제출 종류·기준일·예외와 이 빌드의 적용 조건을 대조하세요.'},
 POLICY_REFRESH_REQUIRED:{category:'policy',label:'정책 재확인 필요',clear:'현재 공식 정책과 시행일을 확인하고 갱신된 기준으로 이 TC를 다시 평가하세요.'},
 EVIDENCE_STALE:{category:'evidence',label:'다른 빌드·자료의 증거',clear:'현재 APK·버전·빌드 또는 listingSnapshot에 정확히 일치하는 증거를 제출하세요.'},
 EVIDENCE_SCOPE_INCOMPLETE:{category:'evidence',label:'검증 범위 부족',clear:'누락된 플랫폼·기기·시나리오를 같은 빌드에서 시험하고 범위별 결과를 추가하세요.'},
 INVALID_EVIDENCE:{category:'evidence',label:'증거 계약 불충족',clear:'판정·방법·실행 상태·기대값·관측값·참조를 증거 계약에 맞게 기록하세요.'},
 AI_ANALYSIS_ONLY:{category:'evidence',label:'AI 분석만 기록',clear:'AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.'},
 NOT_REQUESTED:{category:'environment',label:'대상 시험 미지정',clear:'시험할 빌드와 기기·환경을 지정한 다음 해당 절차를 실행하세요.'},
 NATIVE_COVERAGE_INCOMPLETE:{category:'tool',label:'네이티브 검사 범위 부족',clear:'누락된 라이브러리를 제한이 명시된 ELF 도구로 검사하고 패키징·실기기 결과도 별도로 확보하세요.'}
});
const holdCodes=new Set(Object.entries(REASON_CODES).filter(([,v])=>v.clear).map(([k])=>k));
const failCodes=new Set(['REQUIREMENT_NOT_MET','OBSERVED_FAILURE','AI_CONFIRMED_FINDING','REVIEWER_DECLARED_FAILURE','RELEASE_IDENTITY_MISMATCH','BILLING_VERSION_UNSUPPORTED']);
export function isReasonCompatible(status,code){return !code||status==='review'?(!code||holdCodes.has(code)):status==='pass'?code==='CRITERIA_MET':status==='fail'?failCodes.has(code):status==='na'&&code==='NOT_APPLICABLE';}
export function validFailureEvidence(v){return !!v&&typeof v==='object'&&!Array.isArray(v)&&['source-proof','runtime-log','policy-document'].includes(v.basis)&&['expected','observed'].every(k=>typeof v[k]==='string'&&v[k].trim().length>=5&&v[k].length<=6000)&&typeof v.reference==='string'&&!!v.reference.trim()&&v.reference.length<=2048;}

const typeCriteria={
 name:{pass:['선택 스토어의 최소·최대 문자 수 안에 최종 이름이 들어감.'],fail:['제공된 최종 이름의 문자 수가 선택 스토어의 허용 범위를 벗어남.'],hold:['이름 미제공 또는 스토어의 복합 문자 계수 확인이 필요함.'],evidenceRequired:['최종 앱 이름·스토어·문자 계수 방법']},
 placeholder:{pass:['검사한 설명에서 지정된 임시 문구 패턴이 검출되지 않음. 내용 전체의 승인 판정은 아님.'],fail:['문자열 검출만으로 자동 실패하지 않음. 실제 제출 화면·설명에 미완성 임시 콘텐츠가 남아 있음을 문맥과 원본 위치로 확인한 경우 별도 증거로 실패를 기록함.'],hold:['문자열 후보가 있으나 실제 미완성 콘텐츠인지 문맥·화면 대조가 필요함.'],evidenceRequired:['최종 설명 원문과 후보 문맥·실제 화면']},
 launcher:{pass:['비교한 런처 이름과 스토어 이름이 정규화 후 같음.'],fail:['이름 차이만으로 자동 실패하지 않음. 같은 언어·대상 빌드에서 다른 앱으로 오인하게 하는 불일치를 확인하고 허용된 축약·현지화가 아님을 입증한 경우 별도 증거로 실패를 기록함.'],hold:['값 누락 또는 언어·축약에 따른 이름 차이의 적절성 미확인.'],evidenceRequired:['같은 언어의 설치 런처 이름과 최종 스토어 이름']},
 url:{pass:['제공된 URL이 공개 HTTPS 웹 URL 문법을 만족함. 도달성·내용은 별도.'],fail:['제공된 값의 URL 문법이 유효하지 않거나 자격증명이 포함됨.'],hold:['주소 누락, HTTP 또는 공개 접근을 확인할 수 없는 주소.'],evidenceRequired:['최종 공개 URL 원문']},
 targetSdk:{pass:['대상 제출·기기 유형 기준 이상의 targetSdk가 확인됨.'],fail:['대상 조건이 확정되고 확인된 targetSdk가 기준보다 낮음.'],hold:['기기·제출 범위 또는 현재 산출물의 targetSdk 미확인.'],evidenceRequired:['최종 Manifest·APK 해시, 기기 유형, 제출 종류 및 공식 적용 기준']},
 appleSdk:{pass:['제출 archive의 Xcode·iOS SDK 주요 버전이 각각 기준 이상임.'],fail:['확인된 빌드 도구 또는 SDK 버전이 적용 기준에 미달함.'],hold:['빌드 버전·제출 범위 또는 적용 정책 미확인.'],evidenceRequired:['제출 archive의 빌드 로그·Xcode·SDK 버전']},
 debuggable:{pass:['현재 APK의 최종 Manifest에서 debuggable=false 확인.'],fail:['현재 release Manifest에서 debuggable=true 확인.'],hold:['현재 빌드의 최종 Manifest 값이 없거나 오래된 값임.'],evidenceRequired:['최종 Manifest 또는 동일 SHA APK 분석']},
 testAds:{pass:['실제로 검사한 출시 텍스트 범위에서 지정된 테스트 광고 ID가 0건임.'],fail:['현재 출시 번들 검사 범위에서 지정된 테스트 광고 ID가 검출됨.'],hold:['빌드·파일 수·검사 범위가 없거나 다른 빌드의 검사임.'],evidenceRequired:['현재 출시 파일·해시·검색 패턴·범위·검출 위치']},
 purpose:{pass:['신고한 보호 자원 모두에 비어 있지 않은 목적 문자열이 있음.'],fail:['실제 사용한다고 확인한 자원에 필수 목적 문자열이 없거나 비어 있음.'],hold:['사용 자원 목록·최종 Info.plist 미확인.'],evidenceRequired:['현재 Info.plist와 실제 보호 자원 목록']},
 startup:{pass:['대상 빌드·기기·네트워크 조건이 기록된 최초 화면 측정이 0~10000ms임.'],fail:['확인된 같은 조건의 최초 화면 측정이 10000ms를 초과함.'],hold:['측정·단위·실행 조건이 없거나 유효하지 않음.'],evidenceRequired:['실행 빌드·기기·네트워크·시각·최초 화면 도달 측정 로그']},
 analytics:{pass:['같은 ID·구간·지연 처리 조건의 유효 표본에서 전송 수와 수신 수가 같음.'],fail:['집계 차이만으로 자동 실패하지 않음. 동일 이벤트 ID의 누락·중복이 합의된 수집 완료 시점 이후에도 재현되고 지연·재시도·필터 영향을 제외한 로그가 있으면 별도 증거로 실패를 기록함.'],hold:['표본·범위 누락, 전송 0건 또는 차이가 있으나 지연·중복 영향 미확인.'],evidenceRequired:['같은 이벤트 ID·시간 구간의 클라이언트 전송 및 서버 수신 로그']},
 artifactIdentity:{pass:['동일 SHA APK의 packageId·versionName·versionCode가 현재 프로필에 결합됨.'],fail:['이 TC는 입력 결합 검증이므로 결합 오류를 앱 실패로 확정하지 않음. 승인된 production 식별자와 실제 APK의 불일치 여부는 BUILD-005에서 별도로 실패 판정함.'],hold:['원본 바이트·Manifest·정확한 빌드 결합이 없음. 입력 결합 오류는 앱 실패가 아님.'],evidenceRequired:['불변 원본 APK·SHA-256·최종 Manifest']},
 storeListing:{pass:['현재 listingSnapshot의 실제 입력·검사 원본이 이 TC에 명시된 규격을 만족함.'],fail:['제공된 최종 값 또는 검증한 원본 이미지가 이 TC의 규격에 명백하게 어긋남.'],hold:['최종 자료·원본·디코딩·지원 기기·적용 조건이 누락되거나 의미 검토만 남음.'],evidenceRequired:['선택 스토어·locale·지원 기기·최종 문구·이미지 SHA-256·검사/디코딩 결과']}
};
export function decisionCriteriaFor(rule){
 const expected=rule.expected||rule.title||rule.id;
 const common={
  pass:[`기대 결과 충족: ${expected}`,'동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.'],
  fail:[`적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: ${expected}`,'실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.'],
  hold:['기능·런타임·지역·정책 적용 여부가 미확인임.','현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.'],
  evidenceRequired:[`현재 대상의 ${rule.title||rule.id} 절차별 기대값·관측값·로그 또는 파일 위치`, '앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위'],
  notApplicable:'스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.'
 };
 const merged={...common,...(typeCriteria[rule.type]||{}),...(rule.decisionCriteria||{})};
 for(const key of ['pass','fail','hold','evidenceRequired'])if(!Array.isArray(merged[key])||merged[key].some(v=>typeof v!=='string'))merged[key]=common[key];
 return merged;
}
export function withCriteria(rule){return {...rule,decisionCriteria:decisionCriteriaFor(rule)};}
export function withDecision(rule,value,profile={}){
 const row={...rule,...value},criteria=decisionCriteriaFor(rule);
 let code=row.evidenceBinding==='stale'||row.analysisState==='stale'?'EVIDENCE_STALE':row.analysisState==='invalid'?'INVALID_EVIDENCE':row.analysisState==='applicability-pending'?'APPLICABILITY_UNKNOWN':row.reasonCode;
 if(!isReasonCompatible(row.status,code))code=undefined;
 if(!code){
  if(row.status==='na')code='NOT_APPLICABLE';
  else if(row.status==='pass')code='CRITERIA_MET';
  else if(row.status==='fail')code=row.origin==='ai'?'AI_CONFIRMED_FINDING':row.origin==='manual'?'REVIEWER_DECLARED_FAILURE':row.origin==='ci'||row.method==='정적 파일 반례'?'OBSERVED_FAILURE':'REQUIREMENT_NOT_MET';
  else if(row.evidenceBinding==='stale'||row.analysisState==='stale')code='EVIDENCE_STALE';
  else if(row.analysisState==='invalid')code='INVALID_EVIDENCE';
  else if(row.analysisState==='applicability-pending')code='APPLICABILITY_UNKNOWN';
  else if(row.origin==='ai')code='AI_ANALYSIS_ONLY';
  else if(row.origin==='deterministic'&&row.executionScope==='input-validation')code='INPUT_MISSING';
  else code='NOT_RUN';
 }
 const holdRelease=row.status==='review'?[...new Set([REASON_CODES[code]?.clear,...criteria.evidenceRequired].filter(Boolean))]:[];
 return {...row,decisionContractVersion:DECISION_CONTRACT_VERSION,decisionStatus:{pass:'pass',fail:'fail',review:'hold',na:'not_applicable'}[row.status],reasonCode:code,reasonCategory:REASON_CODES[code]?.category||'evidence',reasonLabel:REASON_CODES[code]?.label||code,decisionCriteria:criteria,holdRelease,nextAction:row.status==='review'?holdRelease[0]:row.status==='fail'?rule.fix||'확인된 반례를 수정한 뒤 같은 조건으로 재검증하세요.':row.status==='na'?'적용 범위가 변경되면 다시 평가하세요.':'이 증거의 빌드·범위가 바뀌면 재검증하세요.'};
}
