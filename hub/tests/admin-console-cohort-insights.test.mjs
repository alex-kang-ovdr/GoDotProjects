import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { createApp } from '../server/app.mjs';
import {
  buildNewUserCohorts, weeklyCohorts, detectInsights, findInflections, cohortInsightsReport,
  demoCohortInputs, weekStart, UNVERIFIABLE
} from '../server/cohort-insights.mjs';

const H = 3600000;
const kst = iso => Date.parse(`${iso}+09:00`);
const hb = (subject, session, endIso, minutes) => ({ subject_id: subject, name: 'play_heartbeat', play_session_id: session, game_id: 'g1', received_at: kst(endIso), properties: JSON.stringify({ accepted_active_ms: minutes * 60000 }) });
const visit = (subject, iso) => ({ subject_id: subject, name: 'game_impression', play_session_id: null, game_id: null, received_at: kst(iso), properties: '{}' });
const play = (id, subject, iso, extra = {}) => ({ id, subject_id: subject, principal_id: null, game_id: 'g1', started_at: kst(iso), ready_at: kst(iso) + 3000, active_ms: 0, ...extra });

test('weekStart uses KST Monday', () => {
  assert.equal(weekStart('2026-08-31'), '2026-08-31'); // 월
  assert.equal(weekStart('2026-09-06'), '2026-08-31'); // 일
  assert.equal(weekStart('2026-09-07'), '2026-09-07');
});

test('first-24h TS clips to exactly 24h from anchor, unions overlap, includes zero-minute users, and splits first vs follow-up sessions', () => {
  const asOf = kst('2026-10-01T00:00:00');
  const input = {
    events: [
      visit('u1', '2026-09-01T10:00:00'),                 // anchor
      hb('u1', 'p1', '2026-09-01T10:30:00', 20),          // 첫 세션 20분
      hb('u1', 'p1', '2026-09-01T10:35:00', 10),          // 10:25~10:35, 5분 겹침 → 합집합으로 추가 5분만
      hb('u1', 'p2', '2026-09-02T09:50:00', 15),          // 후속 세션 15분(24h 안)
      hb('u1', 'p2', '2026-09-02T10:20:00', 30),          // 10:00 이후 20분은 창 밖 → 10분만
      visit('u2', '2026-09-01T12:00:00')                  // 0분 신규
    ],
    plays: [play('p1', 'u1', '2026-09-01T10:05:00'), play('p2', 'u1', '2026-09-02T09:35:00')]
  };
  const members = buildNewUserCohorts(input, asOf);
  const u1 = members.find(m => m.subject === 'u1'), u2 = members.find(m => m.subject === 'u2');
  assert.equal(u1.firstSessionMs, 25 * 60000);
  assert.equal(u1.followupMs, 25 * 60000);
  assert.equal(u1.tsMs, 50 * 60000);
  assert.equal(u1.sessions24h, 2);
  assert.equal(u2.tsMs, 0);
  const [week] = weeklyCohorts(members);
  assert.equal(week.n, 2);
  assert.equal(week.ts.zeroShare, 0.5);
  assert.equal(week.ts.meanMin, 25);
  assert.equal(week.ts.playerMeanMin, 50);
  assert.equal(week.ts.followupShare, 0.5);
});

test('D1/D3/D7 are exact KST days and immature weeks stay empty', () => {
  const input = {
    events: [visit('a', '2026-09-01T23:30:00'), visit('a', '2026-09-03T08:00:00'), // D2 방문은 D1이 아님
      visit('b', '2026-09-01T09:00:00'), visit('b', '2026-09-02T00:10:00')],     // KST 자정 직후 → D1
    plays: []
  };
  const mature = weeklyCohorts(buildNewUserCohorts(input, kst('2026-09-20T00:00:00')));
  assert.equal(mature[0].retention.d1.rate, 0.5);
  assert.equal(mature[0].retention.d3.rate, 0);
  // D1(9/2) 종료 + 24시간 = 9/4 00:00 KST부터 확정
  const tooEarly = weeklyCohorts(buildNewUserCohorts(input, kst('2026-09-03T23:59:00')));
  assert.equal(tooEarly[0].retention.d1.complete, false);
  assert.equal(tooEarly[0].retention.d1.rate, null);
  const ready = weeklyCohorts(buildNewUserCohorts(input, kst('2026-09-04T00:00:00')));
  assert.equal(ready[0].retention.d1.complete, true);
  assert.equal(ready[0].retention.d7.complete, false);
});

test('analytics_links merge guest and signed-in IDs into one new user', () => {
  const input = {
    events: [visit('guest-1', '2026-09-01T10:00:00'), visit('user-1', '2026-09-02T10:00:00')],
    plays: [],
    links: [{ source_subject: 'guest-1', target_subject: 'user-1' }]
  };
  const members = buildNewUserCohorts(input, kst('2026-09-20T00:00:00'));
  assert.equal(members.length, 1);
  assert.equal(members[0].linked, true);
  assert.equal(members[0].retained[1], true);
});

test('demo case reproduces the late-August TS-up / retention-down divergence deterministically', () => {
  const asOf = kst('2026-12-17T00:00:00');
  const r1 = cohortInsightsReport(demoCohortInputs(), asOf, { from: '2026-07-06', to: '2026-11-29' });
  const r2 = cohortInsightsReport(demoCohortInputs(), asOf, { from: '2026-07-06', to: '2026-11-29' });
  assert.deepEqual(r1.insights, r2.insights);
  assert.equal(r1.inflections.tsMean.week, '2026-08-31');
  assert.equal(r1.inflections.d1.week, '2026-08-31');
  const top = r1.insights[0];
  assert.equal(top.rule, 'engagement_retention_divergence');
  assert.equal(top.severity, 'critical');
  assert.equal(top.window.mode, 'inflection');
  assert.equal(top.provenance, 'computed');
  const rules = r1.insights.map(i => i.rule);
  assert.ok(rules.includes('first_session_concentration'));
  assert.ok(rules.includes('ts_shift_concentrated'));
  assert.deepEqual(r1.unverifiable.map(u => u.key), UNVERIFIABLE.map(u => u.key));
  for (const key of ['anchor', 'ts', 'retention', 'maturity', 'denominator', 'source']) assert.ok(r1.definitions[key]);
});

test('logging-density change is raised as a caveat and downgrades the divergence alert', () => {
  const asOf = kst('2026-12-17T00:00:00');
  const weeks = weeklyCohorts(buildNewUserCohorts(demoCohortInputs(), asOf, { from: '2026-07-06', to: '2026-11-29' }), { from: '2026-07-06', to: '2026-11-29' });
  for (const w of weeks) if (w.week >= '2026-08-31') w.quality.heartbeatsPerActiveMin *= 2;
  const { insights } = detectInsights(weeks);
  const divergence = insights.find(i => i.rule === 'engagement_retention_divergence');
  assert.ok(insights.some(i => i.rule === 'logging_change'));
  assert.ok(divergence.caveats.includes('logging_change'));
  assert.equal(divergence.severity, 'warning');
});

test('too few mature weeks yields no alert with an explicit skip reason', () => {
  const weeks = weeklyCohorts(buildNewUserCohorts(demoCohortInputs({ weeks: 2 }), kst('2026-12-17T00:00:00')));
  const result = detectInsights(weeks);
  assert.equal(result.insights.length, 0);
  assert.match(result.skipped, /주차가 \d+개/);
  assert.equal(findInflections(weeks).tsMean, null);
});

async function call(handler, route, { method = 'GET', cookie = '', csrf = '', body } = {}) {
  const req = new PassThrough();
  req.method = method; req.url = route; req.socket = { remoteAddress: '127.0.0.1' };
  req.headers = { host: '127.0.0.1:8091', origin: 'http://127.0.0.1:8081', ...(cookie ? { cookie } : {}), ...(csrf ? { 'x-csrf-token': csrf } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) };
  const headers = {}; let raw = '';
  const res = {
    statusCode: 200, headersSent: false,
    setHeader(n, v) { headers[n.toLowerCase()] = v; }, getHeader(n) { return headers[n.toLowerCase()]; }, removeHeader(n) { delete headers[n.toLowerCase()]; },
    writeHead(code, map = {}) { this.statusCode = code; for (const [k, v] of Object.entries(map)) headers[k.toLowerCase()] = v; this.headersSent = true; },
    end(chunk) { if (chunk) raw += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk); this.headersSent = true; }
  };
  const done = handler(req, res);
  if (body !== undefined) req.end(JSON.stringify(body)); else req.end();
  await done;
  const set = headers['set-cookie'] ? [].concat(headers['set-cookie']) : [];
  return { status: res.statusCode, cookie: set.map(c => c.split(';')[0]).join('; ') || cookie, data: raw ? JSON.parse(raw) : null };
}

test('GET /api/admin/hub/cohort-insights requires admin auth, validates input, and serves demo/live reports', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-cohort-insights-'));
  const salt = randomBytes(16).toString('hex');
  const app = createApp({
    dataDir: path.join(dir, 'data'), publicPort: 0, adminPort: 0,
    userBaseUrl: 'http://localhost:8080', adminBaseUrl: 'http://127.0.0.1:8081',
    userOrigins: ['http://localhost:8080'], adminOrigins: ['http://127.0.0.1:8081'],
    forge: { enabled: false, directory: path.join(dir, 'forge') },
    admin: { username: 'admin', passwordHash: scryptSync('CohortPass!2026', salt, 64).toString('hex'), salt, localAutoLogin: false }
  });
  t.after(async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  assert.equal((await call(app.adminHandler, '/api/admin/hub/cohort-insights')).status, 401);
  const init = await call(app.adminHandler, '/api/admin/session');
  const login = await call(app.adminHandler, '/api/admin/login', { method: 'POST', cookie: init.cookie, csrf: init.data.csrfToken, body: { username: 'admin', password: 'CohortPass!2026' } });
  assert.equal(login.status, 200);
  const auth = { cookie: login.cookie };

  assert.equal((await call(app.adminHandler, '/api/admin/hub/cohort-insights?dataset=prod', auth)).status, 422);
  assert.equal((await call(app.adminHandler, '/api/admin/hub/cohort-insights?from=2026-13-40', auth)).status, 422);
  assert.equal((await call(app.adminHandler, '/api/admin/hub/cohort-insights?from=2026-10-01&to=2026-09-01', auth)).status, 422);

  const demo = await call(app.adminHandler, '/api/admin/hub/cohort-insights?dataset=demo', auth);
  assert.equal(demo.status, 200);
  assert.equal(demo.data.dataset, 'demo');
  assert.equal(demo.data.insights[0].rule, 'engagement_retention_divergence');

  const stamp = Date.now() - 2 * H;
  app.db.prepare("INSERT INTO events(id,fingerprint,name,subject_id,visit_id,play_session_id,game_id,impression_id,occurred_at,received_at,properties,source,traffic_type,qa_run_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run('e1', 'f', 'game_impression', 'live-subject', 'v', null, null, null, stamp, stamp, '{}', 'portal', 'live', null);
  const live = await call(app.adminHandler, '/api/admin/hub/cohort-insights?dataset=live', auth);
  assert.equal(live.status, 200);
  assert.equal(live.data.newUsers, 1);
  assert.equal(live.data.insights.length, 0);
  assert.ok(live.data.skipped);
  assert.equal(JSON.stringify(live.data).includes('live-subject'), false); // subject ID는 응답에 노출하지 않음
});
