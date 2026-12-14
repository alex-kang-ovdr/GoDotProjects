// Bind a static inspection to an explicit release profile. No app execution.
export function validateAnalysis(a) {
  if (!a || a.schemaVersion !== 1 || !['javascript','forge','apk'].includes(a.kind) ||
      !a.file || typeof a.file.name !== 'string' || !/^[a-f0-9]{64}$/i.test(a.file.sha256 || '') ||
      !Number.isSafeInteger(a.file.size) || a.file.size < 1 || !Array.isArray(a.findings) ||
      !a.metadata || typeof a.metadata !== 'object') throw new Error('지원하는 파일 분석 JSON과 SHA-256이 필요합니다.');
  return a;
}
export function activeAnalysis(p) {
  const a=p.artifactAnalysis, b=a?.binding;
  if (!b || b.appId!==p.id || b.version!==p.version || b.build!==p.build || !p.version || !p.build) return null;
  try { return validateAnalysis(a); } catch { return null; }
}
export function artifactHash(p) {
  const a=p.artifactAnalysis;
  return a?.binding && /^[a-f0-9]{64}$/i.test(a.file?.sha256 || '') ? a.file.sha256.toLowerCase() : '';
}
export function bindAnalysis(p, input) {
  const a=structuredClone(validateAnalysis(input));
  if (a.metadata.inputError) throw new Error('분석이 중단된 파일은 출시 빌드에 연결할 수 없습니다. 입력 파일을 확인하세요.');
  const android=a.kind==='apk' ? a.metadata.android : null;
  // Do not partly update a profile if identity validation fails.
  let version=p.version || '', build=p.build || '';
  if (a.kind==='apk') {
    if (!p.platforms?.includes('android')) throw new Error('APK를 연결하려면 출시 대상에 Google Play를 선택하세요.');
    if (!android?.packageId || !android.versionName || android.versionCode===null || android.versionCode===undefined)
      throw new Error('APK에서 패키지·versionName·versionCode를 확인하지 못했습니다. 분석 범위를 확인하세요.');
    if (android.format!=='binary-xml' || String(android.versionName).startsWith('@') || !/^\d+$/.test(String(android.versionCode)))
      throw new Error('최종 APK의 컴파일된 Manifest와 해석 가능한 버전 정보가 필요합니다. 소스 XML이나 미해결 리소스 값으로 연결하지 않습니다.');
    const av=String(android.versionName), ab=String(android.versionCode);
    if ((version && version!==av) || (build && build!==ab))
      throw new Error(`현재 프로필과 APK 버전이 다릅니다. 앱 정보를 APK 버전 ${av} · 빌드 ${ab}에 맞추거나 새 프로젝트를 만드세요.`);
    if (p.artifacts?.packageId && p.artifacts.packageId!==android.packageId)
      throw new Error('현재 프로젝트와 APK 패키지 ID가 다릅니다. 해당 앱의 새 프로젝트에서 검사하세요.');
    version=av; build=ab;
  }
  if (!version || !build) throw new Error('소스·웹 번들을 연결하려면 앱 정보에 출시 버전과 빌드 식별자를 입력하세요.');
  p.version=version; p.build=build; p.artifacts??={};
  if (p.artifacts.androidSourceHash) {
    delete p.artifacts.targetSdk; delete p.artifacts.debuggable; delete p.artifacts.androidSourceHash;
  }
  if (android) {
    p.artifacts.packageId=android.packageId;
    if (Number.isInteger(android.targetSdk)) p.artifacts.targetSdk=android.targetSdk;
    if (typeof android.debuggable==='boolean') p.artifacts.debuggable=android.debuggable;
    p.artifacts.androidSourceHash=a.file.sha256;
  }
  a.binding={appId:p.id,version,build,platforms:[...p.platforms],at:new Date().toISOString()};
  p.artifactAnalysis=a;
  delete p.artifactDraft;
  p.updatedAt=new Date().toISOString();
  return p;
}
