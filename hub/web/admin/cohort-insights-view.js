// 신규 유저 첫 24시간 TS × 리텐션 주간 코호트 표와 AI 인사이트 알림 렌더러.
// 데이터: GET /api/admin/hub/cohort-insights (hub/server/cohort-insights.mjs)

const SEVERITY = {
  critical: { label: '긴급', pill: 'danger' },
  warning: { label: '주의', pill: 'warn' },
  info: { label: '참고', pill: 'info' }
};
const SEGMENT_LABELS = { campaign: '캠페인', organic: '오가닉', unknown: '미식별(게스트)', none: '플레이 없음' };
const DIMENSION_LABELS = { acquisition: '유입', firstGame: '첫 게임' };

function el(tag, value, className) {
  const e = document.createElement(tag);
  if (value != null) e.textContent = value;
  if (className) e.className = className;
  return e;
}
const pct = v => v == null ? '—' : `${(v * 100).toFixed(1)}%`;
const min = v => v == null ? '—' : `${Number(v).toFixed(1)}분`;
const fmt = (v, unit) => unit === 'ratio' ? pct(v) : unit === 'min' ? min(v) : v == null ? '—' : String(v);
const segmentLabel = key => SEGMENT_LABELS[key] || key;

function insightCard(insight, { compact = false } = {}) {
  const meta = SEVERITY[insight.severity] || SEVERITY.info;
  const card = el('article', null, `insight-card ${insight.severity}`);
  card.dataset.rule = insight.rule;
  const head = el('div', null, 'insight-head');
  head.append(el('span', meta.label, `pill ${meta.pill}`), el('strong', insight.title));
  card.append(head, el('p', insight.summary, 'insight-summary'));
  if (!compact && insight.evidence?.length) {
    const table = el('table', null, 'insight-evidence');
    const thead = el('thead'); const hr = el('tr');
    for (const h of ['근거', '변곡 전', '변곡 후', '표본(전/후)']) hr.append(el('th', h));
    thead.append(hr);
    const tbody = el('tbody');
    for (const ev of insight.evidence) {
      const tr = el('tr');
      tr.append(el('td', ev.label), el('td', fmt(ev.before, ev.unit)), el('td', fmt(ev.after, ev.unit)), el('td', ev.n ? ev.n.map(x => Number(x).toLocaleString()).join(' / ') : '—'));
      tbody.append(tr);
    }
    table.append(thead, tbody);
    card.append(table);
  }
  if (!compact && insight.segments?.length) {
    const list = el('ul', null, 'insight-segments');
    for (const s of insight.segments) {
      list.append(el('li', `${DIMENSION_LABELS[s.dim] || s.dim} ${segmentLabel(s.key)}: TS ${min(s.tsBefore)} → ${min(s.tsAfter)}, D1 ${pct(s.d1Before)} → ${pct(s.d1After)} (n ${s.nBefore}/${s.nAfter})${s.diverging ? ' · 엇갈림' : ''}`));
    }
    card.append(list);
  }
  const w = insight.window;
  if (w) card.append(el('p', `비교: ${w.baseline[0]}~${w.baseline.at(-1)} 주(${w.nBaseline.toLocaleString()}명) vs ${w.recent[0]}~${w.recent.at(-1)} 주(${w.nRecent.toLocaleString()}명) · ${w.mode === 'inflection' ? '변곡점 기준' : '최근 N주 기준'} · 직접 계산`, 'insight-foot muted'));
  return card;
}

export function renderInsightAlerts(root, data, { onOpen } = {}) {
  root.replaceChildren();
  const heading = el('div', null, 'section-heading');
  const title = el('div');
  title.append(el('p', 'AI INSIGHT', 'eyebrow'), el('h2', '인사이트 알림'));
  heading.append(title, el('span', data ? `${data.dataset === 'demo' ? '가상 데이터 · ' : ''}신규 첫 24시간 코호트 · ${data.version}` : '', 'muted'));
  root.append(heading);
  if (!data) { root.append(el('p', '인사이트를 불러오지 못했습니다.', 'muted')); return; }
  const insights = data.insights || [];
  if (!insights.length) {
    root.append(el('p', data.skipped ? `판정 보류: ${data.skipped}` : '감지된 엇갈림이 없습니다.', 'muted'));
  } else {
    const list = el('div', null, 'insight-list compact');
    for (const insight of insights.slice(0, 3)) list.append(insightCard(insight, { compact: true }));
    root.append(list);
  }
  if (onOpen) {
    const button = el('button', '코호트 분석 열기', 'secondary');
    button.type = 'button';
    button.addEventListener('click', onOpen);
    root.append(button);
  }
}

function weeklyTable(weeks) {
  const wrap = el('div', null, 'table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('aria-label', '주간 신규 코호트 표');
  const table = el('table', null, 'cohort-week-table');
  const thead = el('thead'), hr = el('tr');
  for (const h of ['가입 주(KST 월)', '신규', 'TS 평균', '중앙값', 'P90', '0분 비중', '플레이자 평균', '첫 세션', '후속 세션', '2회차', 'D1', 'D3', 'D7']) hr.append(el('th', h));
  thead.append(hr);
  const tbody = el('tbody');
  for (const w of weeks) {
    const tr = el('tr');
    if (w.partial) tr.className = 'partial';
    const r = w.retention;
    for (const v of [w.week + (w.partial ? ' (부분)' : ''), w.n.toLocaleString(), min(w.ts.meanMin), min(w.ts.medianMin), min(w.ts.p90Min), pct(w.ts.zeroShare), min(w.ts.playerMeanMin),
      min(w.ts.firstSessionMeanMin), min(w.ts.followupMeanMin), pct(w.secondSessionRate),
      r.d1.complete ? pct(r.d1.rate) : '미성숙', r.d3.complete ? pct(r.d3.rate) : '미성숙', r.d7.complete ? pct(r.d7.rate) : '미성숙']) tr.append(el('td', v));
    tbody.append(tr);
  }
  if (!weeks.length) { const tr = el('tr'), td = el('td', '기간 안에 신규 코호트가 없습니다.', 'empty'); td.colSpan = 13; tr.append(td); tbody.append(tr); }
  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

function detailsTable(summary, headers, rows) {
  const details = el('details');
  details.append(el('summary', summary));
  const wrap = el('div', null, 'table-wrap');
  const table = el('table'), thead = el('thead'), hr = el('tr');
  for (const h of headers) hr.append(el('th', h));
  thead.append(hr);
  const tbody = el('tbody');
  for (const row of rows) { const tr = el('tr'); for (const v of row) tr.append(el('td', v)); tbody.append(tr); }
  table.append(thead, tbody);
  wrap.append(table);
  details.append(wrap);
  return details;
}

function inflectionText(name, x, unit) {
  if (!x) return `${name}: 변곡 없음`;
  return `${name}: ${x.week} 주 (${fmt(x.before, unit)} → ${fmt(x.after, unit)}, 전 ${x.weeksBefore}주 · 후 ${x.weeksAfter}주)`;
}

export function renderCohortInsights(root, data) {
  const body = root.querySelector('[data-cohort-body]');
  const scope = root.querySelector('[data-cohort-scope]');
  body.replaceChildren();
  if (!data) { scope.textContent = '조회 실패 · 이전 결과는 표시하지 않습니다.'; return; }
  const period = `${data.filters.from || '최초 기록'} – ${data.filters.to || '현재'}`;
  scope.textContent = `${data.dataset === 'demo' ? data.label : data.dataset === 'qa' ? 'QA 데이터' : '실제 이용(live)'} · 첫 접촉 ${period} (KST) · 신규 ${Number(data.newUsers).toLocaleString()}명 · ${data.version}`;

  const inf = data.inflections || {};
  const infBox = el('div', null, 'inflection-strip');
  for (const [name, x, unit] of [['TS 평균', inf.tsMean, 'min'], ['D1', inf.d1, 'ratio'], ['D7', inf.d7, 'ratio']]) infBox.append(el('span', inflectionText(name, x, unit), 'inflection-chip'));
  body.append(el('h3', '가장 큰 변곡점 (수준 이동)'), infBox);

  body.append(el('h3', 'AI 인사이트 알림'));
  if (data.insights?.length) {
    const list = el('div', null, 'insight-list');
    for (const insight of data.insights) list.append(insightCard(insight));
    body.append(list);
  } else {
    body.append(el('p', data.skipped ? `판정 보류: ${data.skipped}` : '감지된 엇갈림이 없습니다.', 'muted'));
  }

  body.append(el('h3', '주간 신규 코호트'), weeklyTable(data.weeks || []));

  const weeks = data.weeks || [];
  body.append(detailsTable('D1 복귀 퍼널 (복귀 → 게임 시작 → 로드 완료 → 10초 플레이)', ['주', 'D1 확정 신규', '복귀', '게임 시작', '로드 완료', '10초 플레이'],
    weeks.map(w => { const f = w.d1ReturnFunnel; return [w.week, f.base, f.returned, f.started, f.ready, f.played].map(String); })));
  const segRows = [];
  for (const w of weeks) for (const dim of ['acquisition', 'firstGame']) for (const s of w.segments[dim]) {
    segRows.push([w.week, DIMENSION_LABELS[dim], segmentLabel(s.key), String(s.n), min(s.tsMeanMin), s.d1.complete ? pct(s.d1.rate) : '미성숙', s.d7.complete ? pct(s.d7.rate) : '미성숙']);
  }
  body.append(detailsTable('세그먼트별 (유입 · 첫 게임)', ['주', '구분', '값', '신규', 'TS 평균', 'D1', 'D7'], segRows));
  body.append(detailsTable('데이터 품질 점검 (로깅 변화 · AFK · 계정 병합)', ['주', '병합 계정 비중', '3시간 초과 세션 비중', '하트비트/활성분', 'ready 없는 하트비트 비중', '세션 없는 하트비트'],
    weeks.map(w => { const q = w.quality; return [w.week, pct(q.linkedShare), pct(q.longSessionShare), q.heartbeatsPerActiveMin ?? '—', pct(q.heartbeatNoReadyShare), String(q.heartbeatNoSession)].map(String); })));

  const defs = el('details');
  defs.append(el('summary', '정의 · 원천 · 분모'));
  const dl = el('dl', null, 'cohort-definitions');
  const names = { anchor: '기준 시각', ts: '첫 24시간 TS', tsSplit: '세션 분해', retention: 'D1/D3/D7', maturity: '미성숙 제외', denominator: '분모', d1Funnel: 'D1 복귀 퍼널', source: '원천', week: '주 기준' };
  for (const [key, value] of Object.entries(data.definitions || {})) dl.append(el('dt', names[key] || key), el('dd', value));
  defs.append(dl);
  body.append(defs);

  const unv = el('details');
  unv.append(el('summary', `확인 불가 항목 (${(data.unverifiable || []).length})`));
  const ul = el('ul', null, 'cohort-unverifiable');
  for (const u of data.unverifiable || []) ul.append(el('li', `${u.label} — ${u.reason}`));
  unv.append(ul);
  body.append(unv);
}
