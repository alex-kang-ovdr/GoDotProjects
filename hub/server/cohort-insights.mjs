// 신규 유저 첫 24시간 참여(TS) × 리텐션 주간 코호트와 AI 인사이트 알림 규칙.
// 스펙: docs/discovery/NEW_USER_ENGAGEMENT_RETENTION_SPEC.md
// 순수 함수(buildNewUserCohorts, detectInsights)와 DB 로더(loadCohortInputs)를 분리해 재현 가능하게 유지한다.

const DAY = 86400000;
const HOUR = 3600000;
const KST_OFFSET = 9 * HOUR;
const LONG_SESSION_MS = 3 * HOUR;
const ACTIVE_DAY_MS = 10000;

export const COHORT_INSIGHTS_VERSION = 'cohort-insights.v1';
export const RETENTION_DAYS = Object.freeze([1, 3, 7]);
export const DEFAULT_THRESHOLDS = Object.freeze({
  minCohort: 30,           // 주간 코호트 최소 인원. 미만이면 판정에서 제외
  baselineWeeks: 4,        // 비교 기준 구간(주)
  recentWeeks: 4,          // 최근 구간(주)
  tsRiseRatio: 0.10,       // TS 평균 상승 판정(상대 +10%)
  retentionDropPp: 0.03,   // 리텐션 하락 판정(절대 −3%p)
  shareShiftPp: 0.05,      // 비중 변화 판정(절대 ±5%p)
  loggingShiftRatio: 0.20, // 하트비트 밀도 변화(상대 ±20%) → 로깅 변화 의심
  mixShiftPp: 0.10         // 유입 구성 변화(절대 ±10%p) → 구성 효과 의심
});

// PlayHub 원천에 존재하지 않아 판정할 수 없는 항목. 응답과 화면에 항상 그대로 노출한다.
export const UNVERIFIABLE = Object.freeze([
  { key: 'app_build', label: '가입·복귀 앱 빌드(예: 37~43, 42.0.0/42.2.0)별 비교', reason: 'Hub 이벤트에 앱 빌드 버전 필드가 없음(게임 build_id만 존재)' },
  { key: 'device_tier', label: '기기 등급별 비교', reason: '기기 사양·등급을 수집하지 않음' },
  { key: 'crash_anr', label: '크래시/ANR', reason: '네이티브 크래시 수집 없음. runtime_error(웹 런타임 오류)만 대체 지표로 제공' },
  { key: 'reconnect', label: '재연결', reason: '재연결 이벤트 미수집' },
  { key: 'hotfix', label: '핫픽스 전후 비교', reason: '배포 이력과 이벤트를 잇는 키 없음. 변곡 주차와 배포 기록을 수동 대조해야 함' },
  { key: 'shard_economy', label: '샤드 수령→소비', reason: '재화 수령·소비 이벤트가 분석 이벤트에 없음(billing 원장과 미연결)' },
  { key: 'campaign_detail', label: '캠페인 세부(소재·채널 단위)', reason: 'ad_attributions의 캠페인/오가닉 구분만 사용' }
]);

export const kstDate = value => new Date(Number(value) + KST_OFFSET).toISOString().slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const dayStart = day => Date.parse(`${day}T00:00:00+09:00`);
// 대상 날짜(KST)가 끝난 뒤 24시간이 지나야 확정. liveMetrics의 maturity와 같은 규칙.
const maturity = (day, n) => dayStart(addDays(day, n + 2));
const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export function weekStart(day) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0=일
  return addDays(day, -((weekday + 6) % 7));                // 월요일 시작(KST 달력)
}

const round1 = value => value == null || !Number.isFinite(value) ? null : Math.round(value * 10) / 10;
const round4 = value => value == null || !Number.isFinite(value) ? null : Math.round(value * 10000) / 10000;
const ratio = (num, den) => den ? num / den : null;
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * p, lo = Math.floor(idx), hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function unionMs(spans) {
  let total = 0, current = null;
  for (const span of [...spans].sort((a, b) => a[0] - b[0])) {
    if (!current) current = [...span];
    else if (span[0] <= current[1]) current[1] = Math.max(current[1], span[1]);
    else { total += current[1] - current[0]; current = [...span]; }
  }
  return total + (current ? current[1] - current[0] : 0);
}

function clip(span, lo, hi) {
  const a = Math.max(span[0], lo), b = Math.min(span[1], hi);
  return b > a ? [a, b] : null;
}

const parseProps = value => {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(value || '{}'); } catch { return {}; }
};

function resolver(links) {
  const map = links instanceof Map ? links : new Map((links || []).map(r => [r.source_subject, r.target_subject]));
  return id => { const seen = new Set(); while (map.has(id) && !seen.has(id)) { seen.add(id); id = map.get(id); } return id; };
}

/**
 * 원천 행으로 주간 신규 코호트를 만든다.
 * @param {{events:any[], plays:any[], links?:any[], acquisition?:Map<string,string>}} input
 * @param {number} asOf epoch ms
 * @param {{from?:string,to?:string}} filters 코호트(첫 접촉 KST 날짜) 기준 기간
 */
export function buildNewUserCohorts(input, asOf, filters = {}) {
  const from = isDate(filters.from) ? filters.from : null, to = isDate(filters.to) ? filters.to : null;
  const resolve = resolver(input.links);
  const linkedSources = new Set((input.links || []).map(r => r.source_subject));
  const acquisition = input.acquisition || new Map();
  const users = new Map();
  const user = (subject) => {
    if (!users.has(subject)) users.set(subject, { subject, anchor: Infinity, linked: false, days: new Set(), plays: [], heartbeats: [], dayStages: new Map() });
    return users.get(subject);
  };
  const stage = (u, date) => {
    if (!u.dayStages.has(date)) u.dayStages.set(date, { visited: false, started: false, ready: false, activeMs: [] });
    return u.dayStages.get(date);
  };

  const playsById = new Map();
  for (const p of input.plays || []) {
    if (p.started_at > asOf) continue;
    const subject = resolve(p.subject_id), u = user(subject);
    if (linkedSources.has(p.subject_id)) u.linked = true;
    const play = { id: p.id, gameId: p.game_id, startedAt: p.started_at, readyAt: p.ready_at ?? null, activeMs: p.active_ms || 0, principalId: p.principal_id || null };
    u.plays.push(play);
    playsById.set(p.id, { play, subject });
    u.anchor = Math.min(u.anchor, p.started_at);
    const date = kstDate(p.started_at);
    u.days.add(date);
    const s = stage(u, date);
    s.visited = true; s.started = true;
    if (play.readyAt != null) stage(u, kstDate(play.readyAt)).ready = true;
  }
  for (const e of input.events || []) {
    if (e.received_at > asOf) continue;
    const subject = resolve(e.subject_id), u = user(subject);
    if (linkedSources.has(e.subject_id)) u.linked = true;
    u.anchor = Math.min(u.anchor, e.received_at);
    const date = kstDate(e.received_at);
    u.days.add(date);
    stage(u, date).visited = true;
    if (e.name === 'game_ready') stage(u, date).ready = true;
    if (e.name !== 'play_heartbeat') continue;
    const ms = parseProps(e.properties).accepted_active_ms;
    if (!(ms > 0)) continue;
    const span = [e.received_at - ms, e.received_at];
    u.heartbeats.push({ span, sessionId: e.play_session_id || null, ready: playsById.get(e.play_session_id)?.play.readyAt != null });
    for (let cursor = span[0]; cursor < span[1];) {
      const d = kstDate(cursor), until = Math.min(dayStart(d) + DAY, span[1]);
      stage(u, d).activeMs.push([cursor, until]);
      cursor = until;
    }
  }

  const members = [];
  for (const u of users.values()) {
    if (!Number.isFinite(u.anchor)) continue;
    const anchorDate = kstDate(u.anchor);
    if ((from && anchorDate < from) || (to && anchorDate > to)) continue;
    const windowEnd = u.anchor + DAY;
    const firstPlay = [...u.plays].sort((a, b) => a.startedAt - b.startedAt)[0] || null;
    const all = [], first = [], followup = [];
    let heartbeatsInWindow = 0, heartbeatsNoReady = 0, heartbeatsNoSession = 0;
    for (const hb of u.heartbeats) {
      const part = clip(hb.span, u.anchor, windowEnd);
      if (!part) continue;
      heartbeatsInWindow++;
      if (!hb.sessionId) heartbeatsNoSession++;
      else if (!hb.ready) heartbeatsNoReady++;
      all.push(part);
      (firstPlay && hb.sessionId === firstPlay.id ? first : followup).push(part);
    }
    const sessions24h = u.plays.filter(p => p.startedAt >= u.anchor && p.startedAt < windowEnd);
    const retained = {};
    for (const n of RETENTION_DAYS) retained[n] = asOf >= maturity(anchorDate, n) ? u.days.has(addDays(anchorDate, n)) : null;
    const d1 = u.dayStages.get(addDays(anchorDate, 1));
    members.push({
      subject: u.subject,
      anchorDate,
      week: weekStart(anchorDate),
      tsMs: unionMs(all),
      firstSessionMs: unionMs(first),
      followupMs: unionMs(followup),
      sessions24h: sessions24h.length,
      firstGame: firstPlay?.gameId || 'none',
      acquisition: acquisition.get(u.subject) || (u.plays.some(p => p.principalId) ? 'organic' : 'unknown'),
      linked: u.linked,
      longSession: sessions24h.some(p => p.activeMs > LONG_SESSION_MS),
      heartbeatsInWindow, heartbeatsNoReady, heartbeatsNoSession,
      retained,
      d1Funnel: {
        mature: asOf >= maturity(anchorDate, 1),
        returned: Boolean(d1?.visited),
        started: Boolean(d1?.started),
        ready: Boolean(d1?.ready),
        played: d1 ? unionMs(d1.activeMs) >= ACTIVE_DAY_MS : false
      }
    });
  }
  return members;
}

function summarizeTs(group) {
  const minutes = group.map(m => m.tsMs / 60000);
  const players = minutes.filter(v => v > 0);
  const totalMs = group.reduce((a, m) => a + m.tsMs, 0);
  const firstMs = group.reduce((a, m) => a + m.firstSessionMs, 0);
  const followMs = group.reduce((a, m) => a + m.followupMs, 0);
  return {
    meanMin: round1(mean(minutes)),
    medianMin: round1(percentile(minutes, 0.5)),
    p90Min: round1(percentile(minutes, 0.9)),
    zeroShare: round4(ratio(group.length - players.length, group.length)),
    playerCount: players.length,
    playerMeanMin: round1(mean(players)),
    firstSessionMeanMin: round1(ratio(firstMs, group.length) / 60000),
    followupMeanMin: round1(ratio(followMs, group.length) / 60000),
    followupShare: round4(ratio(followMs, firstMs + followMs)),
    totalMin: round1(totalMs / 60000)
  };
}

function summarizeRetention(group) {
  const out = {};
  for (const n of RETENTION_DAYS) {
    const eligible = group.filter(m => m.retained[n] !== null);
    const complete = group.length > 0 && eligible.length === group.length; // 주 전체가 성숙해야 확정
    const kept = eligible.filter(m => m.retained[n]).length;
    out[`d${n}`] = { complete, eligible: eligible.length, retained: complete ? kept : null, rate: complete ? round4(kept / group.length) : null };
  }
  return out;
}

function summarizeWeek(week, group, filters) {
  const weekEnd = addDays(week, 6);
  const funnelBase = group.filter(m => m.d1Funnel.mature);
  const count = key => funnelBase.filter(m => m.d1Funnel[key]).length;
  const hbTotal = group.reduce((a, m) => a + m.heartbeatsInWindow, 0);
  const tsMin = group.reduce((a, m) => a + m.tsMs, 0) / 60000;
  const segments = {};
  for (const dim of ['acquisition', 'firstGame']) {
    const buckets = new Map();
    for (const m of group) { if (!buckets.has(m[dim])) buckets.set(m[dim], []); buckets.get(m[dim]).push(m); }
    segments[dim] = [...buckets].map(([key, g]) => ({ key, n: g.length, tsMeanMin: round1(mean(g.map(m => m.tsMs / 60000))), ...summarizeRetention(g) }))
      .sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
  }
  return {
    week, weekEnd,
    partial: Boolean((filters.from && week < filters.from) || (filters.to && weekEnd > filters.to)),
    n: group.length,
    ts: summarizeTs(group),
    secondSessionRate: round4(ratio(group.filter(m => m.sessions24h >= 2).length, group.length)),
    retention: summarizeRetention(group),
    d1ReturnFunnel: {
      base: funnelBase.length,
      returned: count('returned'), started: count('started'), ready: count('ready'), played: count('played')
    },
    quality: {
      linkedShare: round4(ratio(group.filter(m => m.linked).length, group.length)),
      longSessionShare: round4(ratio(group.filter(m => m.longSession).length, group.length)),
      heartbeatsPerActiveMin: round1(ratio(hbTotal, tsMin)),
      heartbeatNoReadyShare: round4(ratio(group.reduce((a, m) => a + m.heartbeatsNoReady, 0), hbTotal)),
      heartbeatNoSession: group.reduce((a, m) => a + m.heartbeatsNoSession, 0)
    },
    segments
  };
}

export function weeklyCohorts(members, filters = {}) {
  const byWeek = new Map();
  for (const m of members) { if (!byWeek.has(m.week)) byWeek.set(m.week, []); byWeek.get(m.week).push(m); }
  return [...byWeek].sort(([a], [b]) => a.localeCompare(b)).map(([week, group]) => summarizeWeek(week, group, filters));
}

// 수준 이동 변곡점: 시계열을 두 구간으로 나눴을 때 인원 가중 평균 차이의 분리도
// (nA·nB/n · Δ²)가 가장 큰 분할 주차. 인접 주차 비교보다 주간 노이즈에 강하다.
function levelShift(rows, get, minSide) {
  const series = rows.map(w => ({ week: w.week, n: w.n, v: get(w) })).filter(r => r.v != null);
  let best = null;
  for (let k = minSide; k <= series.length - minSide; k++) {
    const a = series.slice(0, k), b = series.slice(k);
    const na = a.reduce((s, r) => s + r.n, 0), nb = b.reduce((s, r) => s + r.n, 0);
    const ma = a.reduce((s, r) => s + r.v * r.n, 0) / na, mb = b.reduce((s, r) => s + r.v * r.n, 0) / nb;
    const score = (na * nb) / (na + nb) * (mb - ma) ** 2;
    if (!best || score > best.score) best = { week: series[k].week, previousWeek: series[k - 1].week, before: ma, after: mb, delta: mb - ma, score, weeksBefore: k, weeksAfter: series.length - k };
  }
  return best && { ...best, before: round4(best.before), after: round4(best.after), delta: round4(best.delta), score: round1(best.score) };
}

export function findInflections(weeks, thresholds = DEFAULT_THRESHOLDS) {
  const t = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const usable = weeks.filter(w => w.n >= t.minCohort && !w.partial);
  const minSide = Math.max(2, Math.min(t.baselineWeeks, t.recentWeeks) - 1);
  return {
    method: 'level_shift_max_separation',
    tsMean: levelShift(usable, w => w.ts.meanMin, minSide),
    d1: levelShift(usable.filter(w => w.retention.d1.complete), w => w.retention.d1.rate, minSide),
    d7: levelShift(usable.filter(w => w.retention.d7.complete), w => w.retention.d7.rate, minSide)
  };
}

function pooled(weeks) {
  const n = weeks.reduce((a, w) => a + w.n, 0);
  const wavg = get => { let num = 0, den = 0; for (const w of weeks) { const v = get(w); if (v != null) { num += v * w.n; den += w.n; } } return den ? num / den : null; };
  const rate = key => {
    const done = weeks.filter(w => w.retention[key].complete);
    const den = done.reduce((a, w) => a + w.n, 0);
    return { rate: den ? done.reduce((a, w) => a + w.retention[key].retained, 0) / den : null, n: den };
  };
  const funnel = weeks.reduce((acc, w) => { for (const k of Object.keys(acc)) acc[k] += w.d1ReturnFunnel[k]; return acc; }, { base: 0, returned: 0, started: 0, ready: 0, played: 0 });
  const segmentShare = key => ratio(weeks.reduce((a, w) => a + (w.segments.acquisition.find(s => s.key === key)?.n || 0), 0), n);
  return {
    weeks: weeks.map(w => w.week), n,
    tsMean: wavg(w => w.ts.meanMin), tsMedian: wavg(w => w.ts.medianMin), tsP90: wavg(w => w.ts.p90Min),
    zeroShare: wavg(w => w.ts.zeroShare), followupShare: wavg(w => w.ts.followupShare), secondSessionRate: wavg(w => w.secondSessionRate),
    d1: rate('d1'), d3: rate('d3'), d7: rate('d7'),
    funnel,
    campaignShare: segmentShare('campaign'),
    linkedShare: wavg(w => w.quality.linkedShare), longSessionShare: wavg(w => w.quality.longSessionShare),
    heartbeatsPerActiveMin: wavg(w => w.quality.heartbeatsPerActiveMin)
  };
}

const SEGMENT_LABELS = { campaign: '캠페인', organic: '오가닉', unknown: '미식별(게스트)', none: '플레이 없음' };
const segmentLabel = key => SEGMENT_LABELS[key] || key;
const CAVEAT_LABELS = { logging_change: '로깅 밀도 변화', afk_suspect: 'AFK 의심 세션 증가', identity_merge_shift: '계정 병합 비중 변화', mix_shift: '유입 구성 변화' };
const pct = v => v == null ? '—' : `${(v * 100).toFixed(1)}%`;
const pp = v => v == null ? '—' : `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%p`;
const mins = v => v == null ? '—' : `${v.toFixed(1)}분`;
const rel = (a, b) => a ? (b - a) / a : null;

function segmentDirections(baseWeeks, recentWeeks, dim, thresholds) {
  const keys = new Set([...baseWeeks, ...recentWeeks].flatMap(w => w.segments[dim].map(s => s.key)));
  const rows = [];
  for (const key of keys) {
    const collect = weeks => weeks.map(w => w.segments[dim].find(s => s.key === key)).filter(Boolean);
    const a = collect(baseWeeks), b = collect(recentWeeks);
    const n = list => list.reduce((s, x) => s + x.n, 0);
    if (n(a) < thresholds.minCohort || n(b) < thresholds.minCohort) continue;
    const ts = list => { const t = n(list); return t ? list.reduce((s, x) => s + (x.tsMeanMin || 0) * x.n, 0) / t : null; };
    const d1 = list => { const done = list.filter(x => x.d1.complete); const t = n(done); return t ? done.reduce((s, x) => s + x.d1.retained, 0) / t : null; };
    const tsA = ts(a), tsB = ts(b), d1A = d1(a), d1B = d1(b);
    if (d1A == null || d1B == null) continue;
    rows.push({ key, nBefore: n(a), nAfter: n(b), tsBefore: round1(tsA), tsAfter: round1(tsB), d1Before: round4(d1A), d1After: round4(d1B),
      diverging: (rel(tsA, tsB) ?? 0) >= thresholds.tsRiseRatio && (d1A - d1B) >= thresholds.retentionDropPp });
  }
  return rows;
}

/**
 * 주간 코호트에서 알림 후보를 판정한다. 규칙 기반(결정적)이며 같은 입력이면 같은 결과를 낸다.
 * 서술문은 템플릿으로 생성하고 외부 LLM을 호출하지 않는다(원천 데이터 외부 전송 금지).
 */
export function detectInsights(weeks, thresholds = DEFAULT_THRESHOLDS) {
  const t = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const usable = weeks.filter(w => w.n >= t.minCohort && !w.partial);
  const matured = usable.filter(w => w.retention.d1.complete);
  const insights = [];
  const minSide = Math.max(2, Math.min(t.baselineWeeks, t.recentWeeks) - 1);
  if (matured.length < 2 * minSide) {
    return { insights, comparison: null, skipped: `D1 확정·표본 ${t.minCohort}명 이상 주차가 ${matured.length}개로 비교에 필요한 ${2 * minSide}개보다 적음` };
  }
  // 비교 구간: TS 수준 이동 변곡점(없으면 D1 변곡점) 전/후. 변곡점이 없으면 최근 N주 vs 직전 N주.
  const inflections = findInflections(weeks, t);
  const split = inflections.tsMean?.week || inflections.d1?.week || null;
  let baseWeeks = split ? matured.filter(w => w.week < split) : [];
  let recentWeeks = split ? matured.filter(w => w.week >= split) : [];
  let splitMode = 'inflection';
  if (baseWeeks.length < minSide || recentWeeks.length < minSide) {
    recentWeeks = matured.slice(-t.recentWeeks);
    baseWeeks = matured.slice(-(t.recentWeeks + t.baselineWeeks), -t.recentWeeks);
    splitMode = 'rolling';
  }
  const A = pooled(baseWeeks), B = pooled(recentWeeks);
  const windowInfo = { mode: splitMode, split: splitMode === 'inflection' ? split : B.weeks[0], baseline: A.weeks, recent: B.weeks, nBaseline: A.n, nRecent: B.n };
  const caveats = [];

  const loggingShift = rel(A.heartbeatsPerActiveMin, B.heartbeatsPerActiveMin);
  if (loggingShift != null && Math.abs(loggingShift) >= t.loggingShiftRatio) {
    caveats.push('logging_change');
    insights.push({ rule: 'logging_change', severity: 'warning', title: '로깅 밀도 변화 감지',
      summary: `활성 1분당 하트비트 수가 ${A.heartbeatsPerActiveMin?.toFixed(1)} → ${B.heartbeatsPerActiveMin?.toFixed(1)}로 ${pct(Math.abs(loggingShift))} 변했습니다. TS 변화가 실제 행동이 아니라 SDK·하트비트 주기 변경일 수 있으니 먼저 배포 이력을 대조하세요.`,
      evidence: [{ label: '하트비트/활성분', before: round1(A.heartbeatsPerActiveMin), after: round1(B.heartbeatsPerActiveMin), unit: '건' }] });
  }
  if (B.longSessionShare != null && A.longSessionShare != null && B.longSessionShare - A.longSessionShare >= t.shareShiftPp) {
    caveats.push('afk_suspect');
    insights.push({ rule: 'afk_suspect', severity: 'warning', title: '장시간(3시간 초과) 세션 비중 증가',
      summary: `첫 24시간 안에 3시간을 넘는 세션을 가진 신규 비중이 ${pct(A.longSessionShare)} → ${pct(B.longSessionShare)}입니다. AFK·자동 플레이가 TS를 부풀렸을 가능성을 확인하세요.`,
      evidence: [{ label: '장시간 세션 보유 비중', before: round4(A.longSessionShare), after: round4(B.longSessionShare), unit: 'ratio' }] });
  }
  if (A.linkedShare != null && B.linkedShare != null && Math.abs(B.linkedShare - A.linkedShare) >= t.shareShiftPp) {
    caveats.push('identity_merge_shift');
    insights.push({ rule: 'identity_merge_shift', severity: 'info', title: '계정 병합(analytics_links) 비중 변화',
      summary: `게스트→로그인 병합으로 묶인 신규 비중이 ${pct(A.linkedShare)} → ${pct(B.linkedShare)}입니다. 병합 전 ID가 별도 신규로 잡히면 리텐션이 낮게 보일 수 있습니다.`,
      evidence: [{ label: '병합 계정 비중', before: round4(A.linkedShare), after: round4(B.linkedShare), unit: 'ratio' }] });
  }
  if (A.campaignShare != null && B.campaignShare != null && Math.abs(B.campaignShare - A.campaignShare) >= t.mixShiftPp) {
    caveats.push('mix_shift');
  }

  const tsRise = rel(A.tsMean, B.tsMean);
  const d1Drop = A.d1.rate != null && B.d1.rate != null ? A.d1.rate - B.d1.rate : null;
  const d7Drop = A.d7.rate != null && B.d7.rate != null ? A.d7.rate - B.d7.rate : null;
  const diverging = tsRise != null && tsRise >= t.tsRiseRatio && ((d1Drop ?? 0) >= t.retentionDropPp || (d7Drop ?? 0) >= t.retentionDropPp);
  if (diverging) {
    const strong = tsRise >= 2 * t.tsRiseRatio && (d1Drop ?? 0) >= 2 * t.retentionDropPp;
    const segRows = [...segmentDirections(baseWeeks, recentWeeks, 'acquisition', t).map(r => ({ dim: 'acquisition', ...r })),
      ...segmentDirections(baseWeeks, recentWeeks, 'firstGame', t).map(r => ({ dim: 'firstGame', ...r }))];
    const within = segRows.filter(r => r.diverging);
    insights.push({ rule: 'engagement_retention_divergence', severity: strong && !caveats.includes('logging_change') ? 'critical' : 'warning',
      title: '신규 첫 24시간 TS↑ · 리텐션↓ 엇갈림',
      summary: `${B.weeks[0]} 주부터 ${B.weeks.length}주간 신규 ${B.n.toLocaleString()}명의 첫 24시간 평균 TS가 ${mins(A.tsMean)} → ${mins(B.tsMean)}(${pct(tsRise)}) 올랐지만 D1 ${pct(A.d1.rate)} → ${pct(B.d1.rate)}(${pp(-(d1Drop ?? 0))}), D7 ${pct(A.d7.rate)} → ${pct(B.d7.rate)}로 내려갔습니다.`
        + (within.length ? ` 같은 집단 안에서도 엇갈림: ${within.map(r => `${r.dim === 'acquisition' ? '유입' : '첫 게임'} ${segmentLabel(r.key)}`).join(', ')}.` : segRows.length ? ' 세그먼트 안에서는 엇갈림이 약해 구성 변화(믹스) 영향을 먼저 의심하세요.' : '')
        + (caveats.length ? ` 해석 전 확인: ${caveats.map(c => CAVEAT_LABELS[c] || c).join(', ')}.` : ''),
      evidence: [
        { label: '첫 24h TS 평균(0분 포함)', before: round1(A.tsMean), after: round1(B.tsMean), unit: 'min', n: [A.n, B.n] },
        { label: '첫 24h TS 중앙값', before: round1(A.tsMedian), after: round1(B.tsMedian), unit: 'min' },
        { label: '첫 24h TS P90', before: round1(A.tsP90), after: round1(B.tsP90), unit: 'min' },
        { label: 'D1', before: round4(A.d1.rate), after: round4(B.d1.rate), unit: 'ratio', n: [A.d1.n, B.d1.n] },
        { label: 'D3', before: round4(A.d3.rate), after: round4(B.d3.rate), unit: 'ratio', n: [A.d3.n, B.d3.n] },
        { label: 'D7', before: round4(A.d7.rate), after: round4(B.d7.rate), unit: 'ratio', n: [A.d7.n, B.d7.n] }
      ],
      segments: segRows });
  }

  const medianShift = rel(A.tsMedian, B.tsMedian), p90Shift = rel(A.tsP90, B.tsP90);
  const zeroDrop = A.zeroShare != null && B.zeroShare != null ? A.zeroShare - B.zeroShare : null;
  if (tsRise != null && tsRise >= t.tsRiseRatio && ((p90Shift ?? 0) >= 2 * t.tsRiseRatio && Math.abs(medianShift ?? 0) < t.tsRiseRatio / 2 || (zeroDrop ?? 0) >= t.shareShiftPp)) {
    insights.push({ rule: 'ts_shift_concentrated', severity: 'info', title: 'TS 상승이 일부 구간에 집중',
      summary: (zeroDrop ?? 0) >= t.shareShiftPp
        ? `0분(플레이 없음) 신규 비중이 ${pct(A.zeroShare)} → ${pct(B.zeroShare)}로 줄어 평균이 올랐습니다. 플레이 진입은 늘었지만 재방문으로 이어지지 않는지 확인하세요.`
        : `중앙값은 ${mins(A.tsMedian)} → ${mins(B.tsMedian)}로 거의 그대로인데 P90이 ${mins(A.tsP90)} → ${mins(B.tsP90)}로 올랐습니다. 소수 장시간 이용자가 평균을 끌어올렸습니다.`,
      evidence: [
        { label: '0분 비중', before: round4(A.zeroShare), after: round4(B.zeroShare), unit: 'ratio' },
        { label: '중앙값', before: round1(A.tsMedian), after: round1(B.tsMedian), unit: 'min' },
        { label: 'P90', before: round1(A.tsP90), after: round1(B.tsP90), unit: 'min' }
      ] });
  }

  const followDrop = A.followupShare != null && B.followupShare != null ? A.followupShare - B.followupShare : null;
  const secondDrop = A.secondSessionRate != null && B.secondSessionRate != null ? A.secondSessionRate - B.secondSessionRate : null;
  if ((followDrop ?? 0) >= t.shareShiftPp || (secondDrop ?? 0) >= t.retentionDropPp) {
    insights.push({ rule: 'first_session_concentration', severity: 'warning', title: '첫 세션 몰입 → 자발적 2회차 약화',
      summary: `첫 24시간 TS 중 후속 세션 비중이 ${pct(A.followupShare)} → ${pct(B.followupShare)}, 24시간 내 2회 이상 플레이 비율이 ${pct(A.secondSessionRate)} → ${pct(B.secondSessionRate)}입니다. 첫 세션은 길어졌지만 다시 들어오는 동기가 약해졌을 수 있습니다.`,
      evidence: [
        { label: '후속 세션 TS 비중', before: round4(A.followupShare), after: round4(B.followupShare), unit: 'ratio' },
        { label: '24h 내 2회차 비율', before: round4(A.secondSessionRate), after: round4(B.secondSessionRate), unit: 'ratio' }
      ] });
  }

  const stageRates = f => ({ returned: ratio(f.returned, f.base), started: ratio(f.started, f.returned), ready: ratio(f.ready, f.started), played: ratio(f.played, f.ready) });
  const fa = stageRates(A.funnel), fb = stageRates(B.funnel);
  const labels = { returned: '복귀(D1 Hub 방문)', started: '복귀→게임 시작', ready: '시작→로드 완료', played: '로드 완료→10초 플레이' };
  let worst = null;
  for (const key of Object.keys(labels)) {
    if (fa[key] == null || fb[key] == null) continue;
    const drop = fa[key] - fb[key];
    if (drop >= t.retentionDropPp && (!worst || drop > worst.drop)) worst = { key, drop };
  }
  if (worst) {
    insights.push({ rule: 'return_funnel_break', severity: worst.key === 'returned' ? 'info' : 'warning', title: `D1 복귀 퍼널 약화: ${labels[worst.key]}`,
      summary: `D1 복귀 퍼널에서 가장 크게 떨어진 단계는 ${labels[worst.key]}(${pct(fa[worst.key])} → ${pct(fb[worst.key])})입니다.`
        + (worst.key === 'ready' ? ' 로딩 실패·지연(runtime_error, 로드 시간)을 함께 보세요.' : worst.key === 'returned' ? ' 앱 진입 이후 단계는 유지되고 있어 복귀 동기(알림·보상) 쪽 문제일 가능성이 큽니다.' : ''),
      evidence: Object.keys(labels).map(key => ({ label: labels[key], before: round4(fa[key]), after: round4(fb[key]), unit: 'ratio' })) });
  }

  if (caveats.includes('mix_shift')) {
    insights.push({ rule: 'mix_shift', severity: 'info', title: '유입 구성 변화(캠페인 비중)',
      summary: `캠페인 유입 비중이 ${pct(A.campaignShare)} → ${pct(B.campaignShare)}로 바뀌었습니다. 전체 평균의 변화가 집단 구성 변화에서 왔을 수 있으니 세그먼트별 값을 우선 보세요.`,
      evidence: [{ label: '캠페인 유입 비중', before: round4(A.campaignShare), after: round4(B.campaignShare), unit: 'ratio' }] });
  }

  const order = { critical: 0, warning: 1, info: 2 };
  insights.sort((a, b) => order[a.severity] - order[b.severity]);
  return { insights: insights.map((x, i) => ({ id: `${x.rule}:${B.weeks.at(-1)}`, rank: i + 1, provenance: 'computed', window: windowInfo, caveats: x.rule === 'engagement_retention_divergence' ? caveats : [], ...x })), comparison: { baseline: A, recent: B } };
}

export function cohortInsightsReport(input, asOf, filters = {}, thresholds = DEFAULT_THRESHOLDS) {
  const normalized = { from: isDate(filters.from) ? filters.from : null, to: isDate(filters.to) ? filters.to : null };
  const members = buildNewUserCohorts(input, asOf, normalized);
  const weeks = weeklyCohorts(members, normalized);
  const { insights, comparison, skipped } = detectInsights(weeks, thresholds);
  return {
    version: COHORT_INSIGHTS_VERSION,
    asOf: new Date(asOf).toISOString(),
    timezone: 'Asia/Seoul',
    filters: normalized,
    thresholds: { ...DEFAULT_THRESHOLDS, ...thresholds },
    definitions: {
      anchor: '첫 접촉 시각 = 해당 analytics subject(병합 후)의 첫 Hub 이벤트 또는 첫 play_session 시작 중 이른 시각. 가입(users.created_at)이 아니라 게스트 포함 첫 관측',
      ts: '첫 접촉 시각부터 정확히 24시간 안의 서버 검증 활성 시간(play_heartbeat.accepted_active_ms 구간 합집합, 게임 간 중복 제거). 0분 신규 포함',
      tsSplit: '첫 세션 = 해당 subject의 가장 이른 play_session, 후속 = 나머지. 각각 합집합',
      retention: 'D1/D3/D7 = 첫 접촉 KST 날짜 + N일 당일에 Hub 이벤트 또는 play_session이 1건 이상(정확일)',
      maturity: '대상 날짜 종료 후 24시간이 지나야 확정. 주차 내 전원이 확정되지 않은 주는 리텐션을 비움(미성숙 제외)',
      denominator: '주간 코호트 = 첫 접촉 KST 날짜가 해당 주(월~일)에 속한 subject 전원',
      d1Funnel: 'D1 확정 신규 중 D1 당일 Hub 방문 → 게임 시작 → game_ready → 활성 10초 이상',
      source: 'platform.sqlite events, play_sessions, analytics_links, ad_attributions(있을 때)',
      week: 'KST 월요일 시작 주'
    },
    weekCount: weeks.length,
    newUsers: members.length,
    weeks,
    inflections: findInflections(weeks, thresholds),
    insights,
    comparison,
    skipped: skipped || null,
    unverifiable: UNVERIFIABLE
  };
}

export function loadCohortInputs(db, { dataset = 'live', asOf }) {
  const events = db.prepare("SELECT subject_id,name,play_session_id,game_id,received_at,properties FROM events WHERE traffic_type=? AND received_at<=?").all(dataset, asOf);
  const plays = db.prepare('SELECT id,subject_id,principal_id,game_id,started_at,ready_at,active_ms FROM play_sessions WHERE traffic_type=? AND started_at<=?').all(dataset, asOf);
  const links = db.prepare('SELECT source_subject,target_subject FROM analytics_links').all();
  const acquisition = new Map();
  try {
    const byUser = new Map(db.prepare('SELECT user_id,campaign_id FROM ad_attributions').all().map(r => [r.user_id, r.campaign_id ? 'campaign' : 'organic']));
    const resolve = resolver(links);
    for (const p of plays) if (p.principal_id && byUser.has(p.principal_id)) acquisition.set(resolve(p.subject_id), byUser.get(p.principal_id));
    for (const p of plays) { const s = resolve(p.subject_id); if (p.principal_id && !acquisition.has(s)) acquisition.set(s, 'organic'); }
  } catch { /* adgame 스키마가 없으면 유입 구분은 principal 유무로만 판정 */ }
  return { events, plays, links, acquisition };
}

// 데모: 8월 말 이후 첫 24시간 TS는 오르고 D1/D7은 떨어지는 사례를 원천 행으로 합성해 같은 파이프라인으로 계산한다.
export function demoCohortInputs({ start = '2026-07-06', weeks = 21, perDay = 12, inflectionWeek = 8, seed = 20261125 } = {}) {
  let state = seed >>> 0;
  const rand = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
  const events = [], plays = [];
  const games = ['puzzle-pop', 'tower-run', 'farm-days'];
  let seq = 0;
  const heartbeat = (subject, playId, gameId, startMs, minutes) => {
    for (let at = 0; at < minutes; at += 5) {
      const len = Math.min(5, minutes - at) * 60000;
      events.push({ subject_id: subject, name: 'play_heartbeat', play_session_id: playId, game_id: gameId, received_at: startMs + at * 60000 + len, properties: JSON.stringify({ accepted_active_ms: len }) });
    }
  };
  const session = (subject, principal, gameId, startMs, minutes) => {
    const id = `demo-play-${++seq}`;
    plays.push({ id, subject_id: subject, principal_id: principal, game_id: gameId, started_at: startMs, ready_at: startMs + 4000, active_ms: minutes * 60000 });
    events.push({ subject_id: subject, name: 'game_ready', play_session_id: id, game_id: gameId, received_at: startMs + 4000, properties: '{}' });
    if (minutes > 0) heartbeat(subject, id, gameId, startMs, minutes);
  };
  for (let d = 0; d < weeks * 7; d++) {
    const day = addDays(start, d);
    const after = d >= inflectionWeek * 7;
    for (let i = 0; i < perDay; i++) {
      const subject = `demo-${day}-${i}`, principal = rand() < 0.6 ? `u-${subject}` : null;
      const anchor = dayStart(day) + Math.floor(rand() * 20) * HOUR;
      events.push({ subject_id: subject, name: 'game_impression', play_session_id: null, game_id: null, received_at: anchor, properties: '{}' });
      if (rand() < (after ? 0.12 : 0.22)) continue; // 0분 신규
      const gameId = games[Math.floor(rand() * games.length)];
      const firstMinutes = Math.round((after ? 22 : 12) * (0.4 + rand() * 1.4));
      session(subject, principal, gameId, anchor + 60000, firstMinutes);
      if (rand() < (after ? 0.22 : 0.42)) session(subject, principal, gameId, anchor + 6 * HOUR, Math.round(6 + rand() * 8));
      const returns = { 1: after ? 0.20 : 0.34, 3: after ? 0.12 : 0.20, 7: after ? 0.07 : 0.13 };
      for (const [n, p] of Object.entries(returns)) {
        if (rand() >= p) continue;
        const at = dayStart(addDays(day, Number(n))) + 10 * HOUR;
        events.push({ subject_id: subject, name: 'game_impression', play_session_id: null, game_id: null, received_at: at, properties: '{}' });
        if (rand() < 0.8) session(subject, principal, gameId, at + 60000, Math.round(5 + rand() * 10));
      }
    }
  }
  return { events, plays, links: [], acquisition: new Map() };
}
