import {channelReport,channelMarkdown,channelCsv} from './report-channels.mjs';

// View transforms never overwrite stored report snapshots or re-run old inputs.
export function createReportPanel(api){
 const {esc,icon,button,header,badge,fmtDate,selectedReport,selectedStoredReport,appSelector,download,safeFilename,toast,getScope}=api;
 let kind='automated';
 const kinds=[['automated','자동화 TC','terminal'],['ai','AI 검수','spark'],['manual','검토자 확인','checkcircle']];
 const scopes=[['app','앱 검수'],['listing','스토어 출시 자료'],['all','전체 출시']];
 const scopeLabel={'input-validation':'입력 검증','static-artifact':'정적 파일 검사','listing-image':'이미지 규격 검사','ci-evidence':'CI 실행 증거','not-run':'미실행','ai-analysis':'AI 코드·정책 분석','manual-review':'검토자 확인','javascript-syntax':'JavaScript 구문 검사','gdscript-syntax':'GDScript 구문 검사','isolated-function':'격리 함수 시험'};
 const stateLabel={'executed':'실행','not-run':'미실행','not-applicable':'해당 없음','recorded':'분석 기록','stale':'이전 빌드','reviewed':'분석 기록','applicability-pending':'적용 조건 미확인','declaration':'사용자 선언','invalid':'증거 확인 필요'};
 const statusOf=r=>r.decisionStatus||({review:'hold',na:'not_applicable'}[r.status]||r.status);
 const statusText=r=>({pass:'통과',fail:'실패',hold:'보류',not_applicable:'해당 없음'}[statusOf(r)]||r.status||'미확인');
 const gateText=g=>({ready:'통과',blocked:'실패',pending:'보류','invalid-input':'보류 · 입력 분석 오류',pass:'통과',fail:'실패',hold:'보류'}[g]||'미확인');
 const gateBadge=g=>badge(g==='ready'||g==='pass'?'pass':g==='blocked'||g==='fail'?'fail':'review',gateText(g));
 const labelOfScope=s=>scopes.find(x=>x[0]===s)?.[1]||'전체 출시';
 const hasChannels=r=>['automated','ai','manual'].every(key=>Array.isArray(r?.channels?.[key]?.results));
 const metric=(s,key)=>Number.isFinite(s?.[key])?s[key]:'미분리';
 const lines=v=>(Array.isArray(v)?v:typeof v==='string'?[v]:[]).filter(x=>typeof x==='string'&&x.trim());
 const list=v=>lines(v).length?`<ul>${lines(v).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p class="subtle">당시 보고서에 세부 조건이 기록되지 않았습니다.</p>';
 function legend(){return `<div class="decision-legend" aria-label="판정 기준 안내"><span>${badge('fail')} 확인된 기준 미달</span><span>${badge('review')} 판정에 필요한 근거 부족</span><span>${badge('pass')} 필요한 근거로 기준 충족</span><p>도구 오류·환경 제약·미실행은 앱 결함과 구분합니다. AI 분석 기록은 자동화 실행 건수에 포함하지 않습니다.</p></div>`;}
 function scopeControls(r,overall=selectedStoredReport?.()){
  const scope=r?.selectionScope||getScope?.()||'all',overallGate=r?.overallGate??overall?.gate??r?.gate;
  return `<section class="panel review-scope"><div class="scope-heading"><div><h2>검수 범위</h2><p>선택한 범위를 화면과 리포트 내보내기에 함께 적용합니다.</p></div><div class="scope-options" role="group" aria-label="검수 범위 선택">${scopes.map(([key,label])=>`<button class="btn small ${key===scope?'soft':''}" data-action="report-scope" data-value="${key}" aria-pressed="${key===scope}">${label}</button>`).join('')}</div></div>${r?`<div class="scope-gates"><span>선택 범위 · ${labelOfScope(scope)} ${gateBadge(r.gate)}</span><span>전체 출시 게이트 ${gateBadge(overallGate)}</span></div>`:''}<p class="scope-note">범위 선택은 저장된 이력을 변경하지 않습니다. 앱 검수 통과만으로 스토어 출시 자료까지 검증된 것은 아닙니다.</p></section>`;
 }
 function decisionDetails(r,{compact=false}={}){
  const state=statusOf(r),criteria=r.decisionCriteria,clearance=lines(r.holdRelease),reason=r.reasonCode||'LEGACY_REASON_NOT_RECORDED';
  const next=r.nextAction||(state==='hold'?'현재 빌드로 재검수하여 필요한 증거와 보류 해제 조건을 확인하세요.':'');
  return `<section class="decision-detail ${compact?'compact':''}" aria-label="TC 판정 기준"><div class="decision-reason"><strong>판정 사유</strong><code>${esc(reason)}</code>${r.reasonCategory?`<span>${esc(r.reasonCategory)}</span>`:''}</div>${next?`<div class="decision-next"><strong>다음 조치</strong><p>${esc(next)}</p></div>`:''}${state==='hold'?`<div class="decision-clearance"><h4>보류 해제에 필요한 증거</h4>${clearance.length?list(clearance):'<p>당시 보고서에 해제 증거가 기록되지 않았습니다. 현재 자료로 새 검수를 실행하세요.</p>'}</div>`:''}${compact?'<details class="criteria-disclosure"><summary>통과 · 실패 · 보류 기준 보기</summary>':''}${criteria?`<div class="decision-criteria"><div><h4>${badge('pass')} 통과 조건</h4>${list(criteria.pass)}</div><div><h4>${badge('fail')} 실패 조건</h4>${list(criteria.fail)}</div><div><h4>${badge('review')} 보류 조건</h4>${list(criteria.hold)}</div></div><div class="criteria-evidence"><h4>필요한 증거</h4>${list(criteria.evidenceRequired)}</div>${criteria.notApplicable?`<p class="criteria-na"><strong>해당 없음 조건:</strong> ${esc(criteria.notApplicable)}</p>`:''}`:'<p class="subtle criteria-missing">이 보고서에는 판정 기준 상세가 없습니다. 과거 판정을 새 기준으로 덮어쓰지 않으며, 현재 자료로 재검수하면 기준이 함께 저장됩니다.</p>'}${compact?'</details>':''}</section>`;
 }
 function summaryMetrics(s,channel='automated',rows=[]){
  if(channel!=='automated')return `<span>기록 <strong>${s.recorded??rows.length}</strong></span><span>실패 <strong>${s.fail??0}</strong></span><span>보류 <strong>${s.hold??s.review??0}</strong></span>${channel==='ai'?'<span>자동화 실행에 합산하지 않음</span>':`<span>통과 <strong>${s.pass??0}</strong></span>`}`;
  return `<span>평가 완료 <strong>${metric(s,'evaluated')}</strong></span><span>입력 검증 <strong>${metric(s,'inputValidation')}</strong></span><span>자동화 실행 <strong>${metric(s,'executed')}</strong></span><span>정적 파일 <strong>${metric(s,'staticArtifact')}</strong></span><span>이미지 규격 <strong>${metric(s,'listingImage')}</strong></span><span>CI 실행 증거 <strong>${metric(s,'ciExecuted')}</strong></span><span>미실행 <strong>${s.notRun??0}</strong></span><span>실패 <strong>${s.fail??0}</strong></span><span>보류 <strong>${s.hold??s.review??0}</strong></span><span>통과 <strong>${s.pass??0}</strong></span>`;
 }
 function cards(r){
  if(!hasChannels(r))return '';
  return `<div class="report-channel-cards">${kinds.map(([key,title,ico])=>{const c=r.channels[key];if(!c)return '';const s=c.summary;return `<button class="panel channel-card ${key}" data-action="report-channel" data-value="${key}"><div class="channel-card-heading">${icon(ico,20)}<h3>${title}</h3></div><strong>${key==='automated'?metric(s,'executed'):s.recorded??c.results.length}<small>${key==='automated'?'개 자동화 실행':'건 기록'}</small></strong><p>${key==='automated'?`입력 검증 ${metric(s,'inputValidation')} · 평가 완료 ${metric(s,'evaluated')}`:`실패 ${s.fail??0} · 보류 ${s.hold??s.review??0}`}</p>${key==='automated'?`<p>실패 ${s.fail??0} · 보류 ${s.hold??s.review??0}</p>`:''}<span>${key==='automated'?'정적 파일·CI 증거 기준입니다. 기기 실행 여부는 각 TC 범위를 확인하세요.':key==='ai'?'AI 판단과 근거를 별도로 보관하며 자동화 실행에 합산하지 않습니다.':'사람이 남긴 검토 증거를 보관합니다.'}</span></button>`;}).join('')}</div>`;
 }
 function exports(r){
  if(!hasChannels(r))return `<div class="notice warning"><p>이전 형식의 리포트입니다. 당시 결과를 임의로 재분류하지 않습니다. 현재 자료로 재검수하면 분리 리포트가 생성됩니다.</p></div>`;
  return `${scopeControls(r)}<div class="split-export-grid">${kinds.map(([key,title,ico])=>`<section class="split-export"><h3>${icon(ico,18)}${title}</h3><p>${key==='automated'?'실행 범위·입력 검증·판정·보류 사유':key==='ai'?'분석 근거·판정 기준·추가 증거':'검토자 판단·증거·시각'}</p><div class="actions">${['md','json','csv'].map(f=>button('download-channel',f==='md'?'Markdown':f.toUpperCase(),'download','small',`data-kind="${key}" data-value="${f}"`)).join('')}</div></section>`).join('')}</div>`;
 }
 function render(){
  const r=selectedReport();let content;
  if(!r)content=`<div class="panel empty">${icon('file',30)}<h3>아직 검수 리포트가 없습니다</h3><p>검수를 실행하면 자동화 TC와 AI 분석을 분리해 기록합니다.</p>${button('run','현재 자료로 검수','play','primary')}</div>`;
  else if(!hasChannels(r))content=`${scopeControls(r)}<div class="panel empty"><h3>이전 형식의 검수 이력입니다</h3><p>저장된 과거 결과를 현재 데이터로 바꾸지 않습니다. 새 검수를 실행하면 분리 리포트가 생성됩니다.</p>${button('run','분리 리포트 생성','refresh','primary')}</div>`;
  else{
   const c=r.channels[kind],s=c.summary,rows=c.results;
   content=`${r.demo?'<div class="notice warning"><p>도구 사용을 위한 샘플 데이터입니다. 실제 앱의 검수 결과가 아닙니다.</p></div>':''}<div class="notice"><p>${fmtDate(r.createdAt)} · ${esc(r.version||'버전 미입력')} / ${esc(r.build||'빌드 미입력')} · 규칙 ${esc(r.ruleset)}<br>선택 범위의 자동화 실행과 AI 분석을 나누어 확인하세요.</p></div>${scopeControls(r)}${legend()}${cards(r)}<section class="panel"><div class="panel-tabs report-tabs" role="tablist" aria-label="검수 리포트 종류">${kinds.map(([key,title,ico])=>`<button role="tab" aria-selected="${key===kind}" class="${key===kind?'active':''}" data-action="report-channel" data-value="${key}">${icon(ico,16)}${title}</button>`).join('')}</div><div class="panel-head"><div><h2>${kinds.find(x=>x[0]===kind)[1]} 리포트</h2><p>${esc(c.notice||'검수 방법과 실제 범위를 확인하세요.')}</p></div><div class="actions">${button('download-channel','Markdown','download','small',`data-kind="${kind}" data-value="md"`)}${button('download-channel','JSON','code','small',`data-kind="${kind}" data-value="json"`)}${button('download-channel','CSV','list','small',`data-kind="${kind}" data-value="csv"`)}${button('print-channel','인쇄 · PDF','file','small',`data-value="${kind}"`)}</div></div><div class="channel-stats">${summaryMetrics(s,kind,rows)}</div>${kind==='automated'?'<p class="channel-metric-note">입력 검증은 자동화 실행과 별도입니다. 정적 파일·이미지·CI 실행 증거의 세부 수는 검사 범위를 설명하며, 일반 CI 기록만으로 기기 실행을 의미하지 않습니다.</p>':''}${rows.length?`<div class="table-wrap"><table class="table channel-table"><thead><tr><th>테스트 케이스</th><th>상태 · 범위</th><th>판정</th><th>관측 근거 · 다음 조치</th></tr></thead><tbody>${rows.map(x=>`<tr><td><div class="cell-id">${esc(x.id)}</div><button class="text-btn tc-detail-link" data-action="case-detail" data-id="${esc(x.id)}" data-kind="${kind}">${esc(x.title)}</button><div class="cell-meta">${esc(x.policy||'')}</div></td><td><div>${esc(stateLabel[kind==='automated'?x.executionState:x.analysisState]||(kind==='automated'?x.executionState:'분석 기록'))}</div><div class="cell-meta">${esc(scopeLabel[x.executionScope]||x.executionScope||x.method)}</div>${x.declaredScope?`<div class="cell-meta">${esc(scopeLabel[x.declaredScope]||x.declaredScope)}</div>`:''}</td><td>${badge(statusOf(x))}</td><td><p>${esc(x.detail)}</p>${decisionDetails(x,{compact:true})}${x.evidenceAt?`<div class="cell-meta">${esc(x.evidenceAt)}</div>`:''}${x.evidenceRef?`<div class="cell-meta evidence-reference">${esc(x.evidenceRef)}</div>`:''}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty">${icon(kind==='ai'?'spark':'file',28)}<h3>${kind==='ai'?'이 범위의 AI 검수 기록이 없습니다':'이 범위의 검토 기록이 없습니다'}</h3><p>기록이 없다는 것은 문제가 없다는 뜻이 아닙니다. 현재 빌드의 증거를 가져오세요.</p>${button('evidence','증거 JSON 가져오기','upload','soft')}</div>`}</section>`;
  }
  return `${header('검수 리포트','AI 분석과 자동화 TC 실행 결과의 판정·근거·보류 해제 조건을 확인합니다.',button('export','리포트 내보내기','download'))}${appSelector()}${content}`;
 }
 function exportChannel(format,key=kind){
  const r=selectedReport();if(!hasChannels(r)){toast('현재 자료로 재검수하면 분리 리포트가 생성됩니다.',true);return;}
  if(!kinds.some(x=>x[0]===key))return;
  const basename=`${safeFilename(r.name)}-${safeFilename(r.build)}-${r.selectionScope||getScope?.()||'all'}-${key==='ai'?'ai-review':key==='automated'?'automated-tc':'manual-review'}`;
  if(format==='json')download(`${basename}.json`,JSON.stringify(channelReport(r,key),null,2));
  else if(format==='md')download(`${basename}.md`,channelMarkdown(r,key),'text/markdown;charset=utf-8');
  else if(format==='csv')download(`${basename}.csv`,channelCsv(r,key),'text/csv;charset=utf-8');
  toast(`${labelOfScope(r.selectionScope||getScope?.())} · ${kinds.find(x=>x[0]===key)[1]} 리포트를 내보냈습니다.`);
 }
 function printChannel(key=kind){
  const r=selectedReport();if(!hasChannels(r))return;const c=r.channels[key];if(!c)return;
  document.querySelector('#print-report').innerHTML=`<div class="print-head"><h1>${esc(r.name)} · ${esc(c.title)}</h1><p>${esc(r.version)} / ${esc(r.build)} · ${fmtDate(r.createdAt)} KST</p><p>${esc(c.notice)}</p><p>범위: ${labelOfScope(r.selectionScope||getScope?.())} · 선택 범위 게이트: ${gateText(r.gate)} · 전체 출시 게이트: ${gateText(r.overallGate??selectedStoredReport?.()?.gate??r.gate)}</p></div><div class="print-summary channel-stats">${summaryMetrics(c.summary,key,c.results)}</div><table class="print-table"><thead><tr><th>TC</th><th>판정 · 범위</th><th>근거 · 기준 · 해제 증거</th></tr></thead><tbody>${c.results.map(x=>`<tr><td>${esc(x.id)}<br>${esc(x.title)}</td><td>${statusText(x)}<br>${esc(x.executionScope||x.method)}</td><td>${esc(x.detail)}${decisionDetails(x)}</td></tr>`).join('')}</tbody></table>`;
  window.print();
 }
 return {render,cards,exports,exportChannel,printChannel,scopeControls,legend,decisionDetails,summaryMetrics,gateText,labelOfScope,statusText,setKind:key=>{if(kinds.some(x=>x[0]===key))kind=key;}};
}
