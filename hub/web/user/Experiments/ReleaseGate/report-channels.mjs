// Shared browser/CLI reporting. AI opinions are never automation executions.
import {SOURCES} from './rules.mjs';

export const CHANNEL_LABELS={automated:'자동화 TC 검수',ai:'AI 기반 검수',manual:'검토자 확인'};
const NOTICES={
 automated:'입력 검증과 실제 파일·CI 검사를 별도로 집계합니다. 실행 수에는 정적 산출물·원본 이미지 검사와 제출된 CI 실행 증거만 포함합니다. AI 분석·검토자 확인·입력 검증은 실행 수에서 제외합니다. 정적 검사 통과는 기기 기능 시험 통과를 뜻하지 않습니다.',
 ai:'AI가 제공한 코드·정책·스토어 콘텐츠 분석 의견만 표시합니다. 이 화면이나 CLI가 AI 모델을 호출하지는 않습니다. AI 의견은 자동화 TC의 실행·통과 수에 포함되지 않습니다.',
 manual:'검토자가 기록한 확인과 사용자 선언을 표시합니다. 자동화 TC 실행 수에 포함되지 않습니다.'
};
export function summarizeResults(results){
 const count=status=>results.filter(r=>r.status===status).length;
 const na=count('na'),applicable=results.length-na,pass=count('pass'),fail=count('fail'),review=count('review');
 const blockers=results.filter(r=>r.gate&&r.status==='fail').length,missing=results.filter(r=>r.gate&&r.status==='review').length;
 const evaluated=results.filter(r=>r.executionState==='executed'&&!['ai','manual'].includes(r.origin));
 const input=evaluated.filter(r=>r.executionScope==='input-validation');
 const executed=evaluated.filter(r=>['static-artifact','listing-image','ci-evidence'].includes(r.executionScope));
 const executionKinds=Object.fromEntries(['static-artifact','listing-image','syntax','isolated-function','device','console','network','automated-unspecified'].map(k=>[k,0]));
 for(const row of executed){const kind=row.executionScope==='ci-evidence'&&Object.hasOwn(executionKinds,row.executionKind)?row.executionKind:['static-artifact','listing-image'].includes(row.executionScope)?row.executionScope:'automated-unspecified';executionKinds[kind]++;}
 return {total:results.length,applicable,pass,fail,review,hold:review,na,blockers,missing,coverage:applicable?Math.round((pass+fail)/applicable*100):0,passRate:applicable?Math.round(pass/applicable*100):0,evaluated:evaluated.length,inputValidation:input.length,inputPass:input.filter(r=>r.status==='pass').length,inputFail:input.filter(r=>r.status==='fail').length,executed:executed.length,executedPass:executed.filter(r=>r.status==='pass').length,executedFail:executed.filter(r=>r.status==='fail').length,executedHold:executed.filter(r=>r.status==='review').length,staticArtifact:executed.filter(r=>r.executionScope==='static-artifact').length,listingImage:executed.filter(r=>r.executionScope==='listing-image').length,ciExecuted:executed.filter(r=>r.executionScope==='ci-evidence').length,executionKinds,unclassifiedEvaluated:evaluated.length-input.length-executed.length,notRun:results.filter(r=>r.executionState==='not-run').length,recorded:results.filter(r=>r.evidenceRecorded).length};
}
export function makeChannel(kind,results){
 if(!Object.hasOwn(CHANNEL_LABELS,kind))throw new Error('Unknown review channel');
 const summary=summarizeResults(results);
 return {kind,title:CHANNEL_LABELS[kind],results,summary,gate:summary.blockers?'blocked':kind==='ai'||!summary.applicable||summary.missing?'pending':'ready',notice:NOTICES[kind]};
}
export const inReportScope=(rule,scope='all')=>scope==='all'||(scope==='listing'?rule.scope==='listing':rule.scope!=='listing');
/** Apply one scope to all rows and channels; preserve full-release state separately. */
export function selectReportScope(report,scope='all'){
 if(!['all','app','listing'].includes(scope))throw new Error('Unknown report scope');
 const previous=report.scope||'all';
 if(previous!=='all'&&previous!==scope)throw new Error('A scoped report cannot recover omitted rows. Evaluate the full profile again.');
 const results=report.results.filter(r=>inReportScope(r,scope)),summary=summarizeResults(results);
 const channels=Object.fromEntries(Object.entries(report.channels||{}).map(([kind,channel])=>[kind,{...channel,...makeChannel(kind,channel.results.filter(r=>inReportScope(r,scope)))}]));
 const identityComplete=report.execution?.identityComplete??Boolean(String(report.version||'').trim()&&String(report.build||'').trim());
 const storedOverallGate=report.overallGate||report.gate,overallGate=storedOverallGate==='ready'&&!identityComplete?'pending':storedOverallGate,overallSummary=report.overallSummary||report.summary;
 const overallChannels=report.overallChannels||Object.fromEntries(Object.entries(report.channels||{}).map(([kind,channel])=>[kind,{...channel.summary,gate:channel.gate}]));
 const gate=summary.blockers?'blocked':summary.missing||!summary.applicable||!identityComplete?'pending':scope==='all'?report.gate:'ready';
 return {...report,scope,selectionScope:scope,results,channels,summary,gate,scopedGate:gate,overallGate,overallSummary,overallChannels,scopeReady:gate==='ready',releaseReady:overallGate==='ready'&&identityComplete,scopeNotice:scope==='all'?'전체 제출 범위의 결과입니다.':`${scope==='app'?'앱':'스토어 자료'} 범위만 표시합니다. 전체 제출 판정은 overallGate를 확인하세요.`};
}
export function channelReport(report,kind){
 if(!Object.hasOwn(CHANNEL_LABELS,kind))throw new Error('Unknown review channel');
 const stored=report.channels?.[kind];
 const channel=stored||{...makeChannel(kind,[]),notice:'검수 방식 분리 기능 이전에 저장된 이력입니다. 이 결과의 실행 여부를 추정하지 않습니다. 현재 빌드에서 새 검수를 생성하세요.',legacy:true};
 return {schemaVersion:1,reportType:kind==='automated'?'automated-tc':kind==='ai'?'ai-review':'manual-review',reviewId:report.id,appId:report.appId,name:report.name,version:report.version,build:report.build,buildKey:report.buildKey,artifactSha256:report.artifactSha256||report.artifactAnalysis?.file?.sha256||null,listingSnapshot:report.listingSnapshot?structuredClone(report.listingSnapshot):null,platforms:report.platforms,ruleset:report.ruleset,policyDate:report.policyDate,createdAt:report.createdAt,demo:!!report.demo,scope:report.scope||'all',scopeNotice:report.scopeNotice||'전체 제출 범위의 결과입니다.',combinedGate:report.gate,overallGate:report.overallGate||report.gate,overallSummary:report.overallSummary||report.summary,releaseReady:report.releaseReady??report.gate==='ready',countDefinitions:{evaluated:'입력 검증을 포함한 자동 규칙/제출 CI 평가',inputValidation:'입력 텍스트·수치 규칙 평가; 앱 실행 아님',executed:'정적 산출물·원본 이미지 검사와 실제 실행으로 제출된 CI 증거; 입력 검증·AI·검토자 제외',pass:'이 채널의 전체 통과 수; inputPass와 executedPass를 별도 확인',recorded:'이 채널에 증거가 기록된 TC 수'},runnerExecution:report.execution||null,...structuredClone(channel)};
}
const md=s=>String(s??'').replace(/\|/g,'\\|').replace(/\r?\n/g,' ');
const status={pass:'통과',fail:'실패',review:'보류',na:'해당 없음'};
const execution={executed:'실행됨','not-run':'미실행','not-applicable':'대상 아님'};
export function channelMarkdown(report,kind){
 const r=channelReport(report,kind),s=r.summary;
 const heading=`# ${r.name} · ${r.title}\n\n- 버전 / 빌드: ${r.version||'미확인'} / ${r.build||'미확인'}\n- 대상 플랫폼: ${(r.platforms||[]).join(', ')}\n- 산출물 SHA-256: ${r.artifactSha256||'미연결'}\n- 보고서 시각: ${r.createdAt}\n- 번들 정책 기준일 / 규칙: ${r.policyDate} / ${r.ruleset} (이번 검수의 공식 정책 재확인일과 별도)\n- 선택 범위: ${r.scope}\n- 이 검수 채널 상태: ${r.gate}\n- 선택 범위 종합 게이트: ${r.combinedGate}\n- 전체 제출 게이트: ${r.overallGate}\n\n${r.scopeNotice}\n\n${r.demo?'**샘플 데이터입니다. 실제 사용자 앱 검수 결과가 아닙니다.**\n\n':''}${r.notice}\n\n`;
 const kinds=s.executionKinds||{};
 const summary=kind==='automated'?`## 평가·실행 집계\n\n계획 TC ${s.total}개 · 평가 ${s.evaluated}개 · 미실행 ${s.notRun}개 · 해당 없음 ${s.na}개\n\n| 구분 | 평가/실행 | 통과 | 실패 |\n| --- | ---: | ---: | ---: |\n| 입력 검증 | ${s.inputValidation} | ${s.inputPass} | ${s.inputFail} |\n| 실제 파일·CI 검사 | ${s.executed} | ${s.executedPass} | ${s.executedFail} |\n\n실제 파일·CI 검사: 분석기 정적 산출물 ${s.staticArtifact}개 · 원본 이미지 ${s.listingImage}개 · 제출 CI ${s.ciExecuted}개. 실행했으나 판정이 보류된 TC는 ${s.executedHold}개입니다. 분류되지 않은 과거 평가 ${s.unclassifiedEvaluated}개는 실행 수에서 제외합니다.\n\n| 실제 검사 종류 (구조화된 executionKind 기준) | TC 수 |\n| --- | ---: |\n| 정적 산출물 | ${kinds['static-artifact']??'미분리'} |\n| 원본 이미지 | ${kinds['listing-image']??'미분리'} |\n| 구문 검사 | ${kinds.syntax??'미분리'} |\n| 격리 함수 시험 | ${kinds['isolated-function']??'미분리'} |\n| 기기 시험 | ${kinds.device??'미분리'} |\n| 콘솔 확인 | ${kinds.console??'미분리'} |\n| 네트워크 시험 | ${kinds.network??'미분리'} |\n| 실행 종류 미분류 | ${kinds['automated-unspecified']??'미분리'} |\n\n전체 판정: 통과 ${s.pass}개 · 실패 ${s.fail}개 · 보류 ${s.review}개. 각 행의 검사 범위를 확인하세요.\n\n`:`## 분석 집계\n\n기록 ${s.recorded}개 · 실패 의견 ${s.fail}개 · 보류 ${s.review}개 · 해당 없음 ${s.na}개. 자동화 실행 수는 0개입니다.\n\n`;
 if(!r.results.length)return heading+summary+(kind==='ai'?'아직 AI 분석 결과가 기록되지 않았습니다. 분석 완료나 문제 없음으로 판단하지 않습니다.\n':'이 채널에 기록된 결과가 없습니다.\n');
 const table=`| TC | 제목 | 결과 | 판정 사유 코드 | ${kind==='automated'?'실행 상태 / 범위':'분석 상태'} |\n| --- | --- | --- | --- | --- |\n`+r.results.map(c=>`| ${md(c.id)} | ${md(c.title)} | ${status[c.status]||md(c.status)} | ${md(c.reasonCode||'과거 기록: 사유 코드 없음')} | ${kind==='automated'?`${execution[c.executionState]||c.executionState} / ${md(c.executionScope)}`:md(c.analysisState||c.origin)} |`).join('\n')+'\n\n';
 const details=r.results.map(c=>{
  const sources=(c.source||[]).map(k=>SOURCES[k]?.url).filter(Boolean);if(c.customSource)sources.push(c.customSource);
  const criteria=c.decisionCriteria;
  const list=value=>Array.isArray(value)?value.join(' / '):value||'';
  return `### ${c.id} · ${c.title}\n\n- 결과: ${status[c.status]||c.status}\n${c.reasonCode?`- 판정 사유: ${c.reasonCode}${c.reasonCategory?` (${c.reasonCategory})`:''}\n`:''}- 방법: ${c.method}\n- 근거: ${c.detail}\n${c.executionKind?`- 검사 종류: ${c.executionKind}\n`:''}${c.declaredScope?`- 제출자가 명시한 검사 범위: ${c.declaredScope}\n`:''}${c.evidenceAt?`- 증거 시각: ${c.evidenceAt}\n`:''}${c.evidenceRef?`- 증거 참조: ${c.evidenceRef}\n`:''}${c.evidencePlatforms?.length?`- 증거 플랫폼: ${c.evidencePlatforms.join(', ')}\n`:''}${criteria?`- 통과 조건: ${list(criteria.pass)}\n- 실패 조건: ${list(criteria.fail)}\n- 보류 조건: ${list(criteria.hold)}\n- 필요 증거: ${list(criteria.evidenceRequired)}\n- 해당 없음 조건: ${list(criteria.notApplicable)}\n`:''}${c.holdRelease?.length?`- 보류 해제에 필요한 증거: ${list(c.holdRelease)}\n`:''}${c.nextAction?`- 다음 조치: ${c.nextAction}\n`:c.fix?`- 조치: ${c.fix}\n`:''}${sources.length?`- 정책·기준: ${sources.join(', ')}\n`:''}`;
 }).join('\n');
 return heading+summary+table+details+'\n이 보고서는 명시한 범위의 사전 검수 기록이며 스토어 승인을 의미하지 않습니다.\n';
}
const csvCell=value=>{let s=String(value??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export function channelCsv(report,kind){
 const r=channelReport(report,kind);
 const rows=[['검수 구분','선택 범위','전체 제출 게이트','앱 ID','버전','빌드','산출물 SHA-256','TC ID','제목','결과','판정','사유 코드','사유 구분','실행 상태','실행 범위','검사 종류','분석 상태','판정 방식','근거','보류 해제 증거','다음 조치','증거 시각','증거 참조','증거 플랫폼'],...r.results.map(c=>[r.title,r.scope,r.overallGate,r.appId,r.version,r.build,r.artifactSha256,c.id,c.title,c.status,c.decisionStatus,c.reasonCode,c.reasonCategory,c.executionState,c.executionScope,c.executionKind,c.analysisState,c.method,c.detail,(c.holdRelease||[]).join(' | '),c.nextAction,c.evidenceAt,c.evidenceRef,(c.evidencePlatforms||[]).join('|')])];
 return '\ufeff'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
const xml=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]));
export function automatedJunit(report){
 const r=channelReport(report,'automated'),failed=r.results.filter(c=>c.executionState==='executed'&&c.status==='fail').length,skipped=r.results.filter(c=>c.executionState!=='executed'||!['pass','fail'].includes(c.status)).length;
 return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites><testsuite name="ReleaseGate automated TC" tests="${r.results.length}" failures="${failed}" skipped="${skipped}"><properties><property name="report.channel" value="automated TC only; excludes AI and manual review"/><property name="report.scope" value="${xml(r.scope)}"/><property name="gate.selectedScope" value="${xml(r.combinedGate)}"/><property name="gate.overall" value="${xml(r.overallGate)}"/><property name="count.inputValidation" value="${r.summary.inputValidation}"/><property name="count.executed" value="${r.summary.executed}"/><property name="count.device" value="${r.summary.executionKinds?.device??0}"/><property name="artifact.sha256" value="${xml(r.artifactSha256)}"/></properties>${r.results.map(c=>`<testcase classname="${xml(c.category)}" name="${xml(c.id+' '+c.title)}">${c.executionState==='executed'&&c.status==='fail'?`<failure message="${xml(c.detail)}"/>`:c.executionState!=='executed'||c.status!=='pass'?`<skipped message="${xml(c.detail)}"/>`:''}<system-out>${xml(c.executionState+' / '+c.executionScope+' / '+(c.executionKind||'unspecified')+' / '+c.method+': '+c.detail+(c.reasonCode?' / reasonCode='+c.reasonCode:'')+(c.holdRelease?.length?' / holdRelease='+c.holdRelease.join('; '):''))}</system-out></testcase>`).join('')}</testsuite></testsuites>\n`;
}
