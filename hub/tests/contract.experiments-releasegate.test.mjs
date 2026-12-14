import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_EXPERIMENTS_DIR, scanExperiments } from '../tools/experiments.mjs';
import { serveStatic } from '../../deploy/cloudrun/hub/entrypoint.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HUB_WEB_USER_DIR = path.resolve(__dirname, '..', 'web', 'user');
const RELEASEGATE_DIR = path.join(DEFAULT_EXPERIMENTS_DIR, 'ReleaseGate');

test('ReleaseGate experiment folder validates cleanly with zero warnings and is in manifest.json', () => {
  assert.ok(fs.existsSync(RELEASEGATE_DIR), 'ReleaseGate experiment directory must exist');
  const scan = scanExperiments({ experimentsDir: DEFAULT_EXPERIMENTS_DIR });
  assert.equal(scan.ok, true, `Experiments validation errors: ${scan.errors.join('; ')}`);

  const entry = scan.manifest.items.find(item => item.slug === 'ReleaseGate');
  assert.ok(entry, 'ReleaseGate must appear in scanned manifest');
  assert.equal(entry.url, '/Experiments/ReleaseGate/');
  assert.equal(entry.devUrl, 'https://playhub-dev-2611.web.app/Experiments/ReleaseGate/');
  assert.equal(entry.category, 'tool');
  assert.equal(entry.status, 'active');
  assert.deepEqual(entry.warnings, [], `Unexpected ReleaseGate warnings: ${entry.warnings.join('; ')}`);
  assert.ok(entry.pages.some(p => p.path === 'index.html'));
  assert.ok(entry.pages.some(p => p.path === 'reports.html'));

  const indexHtml = fs.readFileSync(path.join(RELEASEGATE_DIR, 'index.html'), 'utf8');
  assert.match(indexHtml, /<base href="\/Experiments\/ReleaseGate\/">/);
  const reportsHtml = fs.readFileSync(path.join(RELEASEGATE_DIR, 'reports.html'), 'utf8');
  assert.match(reportsHtml, /<base href="\/Experiments\/ReleaseGate\/">/);
});

test('ReleaseGate engine, MCP protocol, automation-kit assembly, and archived 2026-12-12 reports work cleanly', async () => {
  const { RULES, RULESET_VERSION } = await import('../web/user/Experiments/ReleaseGate/rules.mjs');
  const { review } = await import('../web/user/Experiments/ReleaseGate/engine.mjs');
  const { handleMcpMessage } = await import('../web/user/Experiments/ReleaseGate/mcp-protocol.mjs');
  const { AUTOMATION_KIT_MODULES, AUTOMATION_KIT_EXTRAS, buildAutomationKitZip } = await import('../web/user/Experiments/ReleaseGate/kit-download.mjs');

  assert.equal(RULESET_VERSION, '2026.12.12-1');
  assert.equal(RULES.length, 136, 'Expected 136 base ReleaseGate test cases');

  const profile = JSON.parse(fs.readFileSync(path.join(RELEASEGATE_DIR, 'playhub-profile.json'), 'utf8'));
  const report = review(profile);
  assert.equal(report.results.length, RULES.length);

  const discover = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: {} });
  const tools = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  assert.ok(Array.isArray(discover.result?.supportedVersions) && discover.result.supportedVersions.length >= 1);
  assert.ok(Array.isArray(tools.result?.tools) && tools.result.tools.length >= 1);

  const zipBytes = await buildAutomationKitZip({
    fetchImpl: async rel => {
      const target = path.join(RELEASEGATE_DIR, rel.replace(/^\.\//, ''));
      const buf = fs.readFileSync(target);
      return { ok: true, status: 200, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    },
  });
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.ok(zipBytes.byteLength > 100_000, 'Expected assembled automation-kit.zip to contain all kit modules');
  assert.equal(AUTOMATION_KIT_MODULES.length + AUTOMATION_KIT_EXTRAS.length, 28);

  const appResults = JSON.parse(
    fs.readFileSync(path.join(RELEASEGATE_DIR, 'archive', 'ReleaseGate-App-Results-20261212.json'), 'utf8')
  );
  assert.equal(appResults.apps.length, 2);
  assert.ok(appResults.apps.some(a => a.appId === 'mytubeplayer'));
  assert.ok(appResults.apps.some(a => a.appId === 'playhub'));
});

test('Cloud Run serveStatic serves /Experiments/ReleaseGate routes and archived reports with HTTP 200', async t => {
  const staticRoot = fs.realpathSync(HUB_WEB_USER_DIR);
  const server = http.createServer((req, res) => {
    serveStatic(req, res, staticRoot, {
      publicOrigin: 'https://playhub-dev-2611.web.app',
      searchIndexingEnabled: false,
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(() => new Promise(resolve => server.close(resolve)));

  const base = `http://127.0.0.1:${port}`;
  for (const route of [
    '/Experiments/ReleaseGate',
    '/Experiments/ReleaseGate/',
    '/Experiments/ReleaseGate/reports.html',
    '/Experiments/ReleaseGate/styles.css',
    '/Experiments/ReleaseGate/listing.css',
    '/Experiments/ReleaseGate/app.mjs',
    '/Experiments/ReleaseGate/kit-download.mjs',
    '/Experiments/ReleaseGate/agent-manifest.json',
    '/Experiments/ReleaseGate/archive/ReleaseGate-App-Results-20261212.json',
  ]) {
    const res = await fetch(`${base}${route}`);
    assert.equal(res.status, 200, `Expected 200 for ${route}, got ${res.status}`);
  }
});
