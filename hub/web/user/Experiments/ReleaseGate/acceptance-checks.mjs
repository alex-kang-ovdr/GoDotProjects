import {activeAnalysis} from './artifact-binding.mjs';
const result=(status,detail,reasonCode,method='입력값 검사')=>({status,detail,reasonCode,method});
const hold=(detail,reasonCode='INPUT_MISSING')=>result('review',detail,reasonCode,'증거 필요');
const isoDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
export const BILLING_SUPPORT={verifiedAt:'2026-12-12',source:'https://developer.android.com/google/play/billing/deprecation-faq',versions:{5:{deadline:'2024-08-31',extension:'2024-11-01'},6:{deadline:'2025-08-31',extension:'2025-11-01'},7:{deadline:'2026-08-31',extension:'2026-11-01'},8:{deadline:'2027-08-31',extension:'2027-11-01'},9:{deadline:'2028-08-31',extension:'2028-11-01'}}};
export function evaluateAcceptanceRule(rule,p){
 if(rule.type==='releaseContract'){
  const c=p.artifacts?.releaseContract;
  if(!c||!['production','test'].includes(c.intent))return hold('출시 목적(production/test)과 승인된 packageId·versionName·versionCode를 입력하세요. 파일명의 test 문자열만으로 의도를 추정하지 않습니다.','APPLICABILITY_UNKNOWN');
  if(c.intent==='test')return result('na','명시한 목적은 내부 시험입니다. production 제출 식별자 일치 TC는 적용 제외하며 실제 출시 전 production 계약으로 다시 평가해야 합니다.','NOT_APPLICABLE','적용 조건');
  if(['packageId','versionName','versionCode'].some(k=>typeof c[k]!=='string'||!c[k].trim()))return hold('production 제출이지만 승인된 packageId·versionName·versionCode 중 누락된 값이 있습니다.');
  const a=activeAnalysis(p),d=a?.kind==='apk'?a.metadata.android:null;
  if(!d?.packageId||d.versionName===undefined||d.versionCode===undefined)return hold('승인된 출시 식별자와 비교할 현재 APK 원본 분석이 필요합니다.','ORIGINAL_BYTES_MISSING');
  const mismatch=['packageId','versionName','versionCode'].filter(k=>String(d[k])!==c[k]);
  const detail=mismatch.length?mismatch.map(k=>`${k}: 승인 ${c[k]} / APK ${d[k]}`).join(' · '):`${d.packageId} · ${d.versionName} (${d.versionCode})가 승인된 production 식별자와 일치합니다. 인증서·서버 환경·스토어 승인 여부는 별도입니다.`;
  return result(mismatch.length?'fail':'pass',detail,mismatch.length?'RELEASE_IDENTITY_MISMATCH':'CRITERIA_MET','APK 파일 분석');
 }
 if(rule.type==='billingSdk'){
  if(!['new','update'].includes(p.submission))return hold('신규·업데이트 제출용 Billing Library 지원 기간 TC입니다. 기존 배포 유지 등 다른 범위는 공식 적용 조건을 확인하세요.','POLICY_SCOPE_UNCONFIRMED');
  const b=p.artifacts?.billing;
  if(b?.applicability==='not-applicable'&&typeof b.applicabilityRef==='string'&&b.applicabilityRef.trim())return result('na','해당 배포 경로의 Play Billing SDK 지원 기한 적용 제외 근거: '+b.applicabilityRef,'NOT_APPLICABLE','적용 조건');
  if(b?.applicability!=='applies'||typeof b.applicabilityRef!=='string'||!b.applicabilityRef.trim())return hold('디지털 상품·제출 스토어·국가/프로그램을 대조한 Play Billing SDK 기한 적용 여부와 근거를 명시하세요.','POLICY_SCOPE_UNCONFIRMED');
  if(!b||typeof b.version!=='string'||!/^\d+\.\d+(?:\.\d+)?$/.test(b.version)||!['apk-manifest','build-dependency','sbom'].includes(b.detectedBy)||typeof b.evidenceRef!=='string'||!b.evidenceRef.trim())return hold('실제 포함된 Billing Library 버전·확인 방식·의존성/Manifest 참조가 필요합니다. DEX의 v7 또는 TODO 문구로 버전을 확정하지 않습니다.','INPUT_MISSING');
  const a=activeAnalysis(p);
  if(!a||a.kind!=='apk'||b.artifactSha256!==a.file.sha256)return hold('Billing 의존성 근거를 동일 SHA-256의 제출 APK/AAB 빌드 경로에 연결하세요.','EVIDENCE_STALE');
  if(!isoDate(b.submissionDate))return hold('제출 예정일 YYYY-MM-DD를 입력해 실제 지원 기한과 대조하세요.');
  if(!isoDate(b.policyVerifiedAt)||b.policyVerifiedAt<BILLING_SUPPORT.verifiedAt)return hold(`Billing 공식 지원 표 ${BILLING_SUPPORT.verifiedAt} 기준을 이번 제출 조건에 확인한 날짜/근거가 필요합니다.`,'POLICY_REFRESH_REQUIRED');
  const major=Number(b.version.split('.')[0]),known=BILLING_SUPPORT.versions[major];
  if(!known)return hold(`Billing ${b.version}은 내장 지원 표에 없습니다. 최신 공식 문서에서 지원 여부를 확인하세요.`,'POLICY_REFRESH_REQUIRED');
  let deadline=known.deadline;
  if(b.submissionDate>known.deadline&&b.submissionDate<=known.extension){
   if(b.extensionApproved===true&&typeof b.extensionEvidenceRef==='string'&&b.extensionEvidenceRef.trim())deadline=known.extension;
   else if(b.extensionApproved!==false)return hold('기본 지원 기간이 지났고 연장 구간입니다. 해당 앱의 Play Console 연장 승인 또는 미승인을 확인하세요.','POLICY_SCOPE_UNCONFIRMED');
  }
  const supported=b.submissionDate<=deadline;
  return result(supported?'pass':'fail',`확인된 Billing ${b.version} · ${p.submission} 제출 ${b.submissionDate} · 해당 허용 기한 ${deadline} · 근거 ${b.evidenceRef}. 의존성·기한 대조 범위이며 실제 구매/서버 지급 통과는 아닙니다.`,supported?'CRITERIA_MET':'BILLING_VERSION_UNSUPPORTED');
 }
 return null;
}
