'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { chromium } = require('@playwright/test');
const { createServer } = require('../server.cjs');

const root = path.resolve(__dirname, '..');
const evidenceDirectory = path.join(root, 'Saved', 'Tests', 'cosmoteer-web');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function jsonRequest(base, route, method = 'GET', body) {
  const response = await fetch(base + route, {
    method,
    ...(body === undefined ? {} : {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { response, data };
}

async function buildProject(base, project) {
  const queued = await jsonRequest(base, `/api/platform-builds/${project.project.id}`, 'POST', { revision: project.revision });
  assert.equal(queued.response.status, 202, `cosmoteer build enqueue failed: ${JSON.stringify(queued.data)}`);
  const buildId = queued.data.build.id;
  const deadline = Date.now() + 360000;
  let build = queued.data.build;
  while (Date.now() < deadline) {
    const result = await jsonRequest(base, `/api/builds/${buildId}`);
    assert.equal(result.response.status, 200, `cosmoteer build status failed: ${JSON.stringify(result.data)}`);
    build = result.data.build;
    if (build.status === 'succeeded' || build.status === 'failed') break;
    await wait(1000);
  }
  assert.equal(build.status, 'succeeded', `cosmoteer Godot Web build failed: ${build.error || build.log || JSON.stringify(build)}`);
  return build;
}

test('Cosmoteer template exports to Godot Web (WASM) and runs interactively in headless Chrome', { timeout: 600000 }, async t => {
  fs.mkdirSync(evidenceDirectory, { recursive: true });
  const runDirectory = fs.mkdtempSync(path.join(evidenceDirectory, 'run-'));
  const server = createServer({
    workspace: path.join(runDirectory, 'workspace'),
    platformWorkspace: path.join(runDirectory, 'platform'),
    buildDirectory: path.join(runDirectory, 'builds'),
  });
  let externalAssetRequests = 0;
  server.on('request', req => {
    if (req.url && req.url.startsWith('/cosmoteer-assets/')) externalAssetRequests += 1;
  });
  let browser;
  let passed = false;
  const closeServer = () => new Promise(resolve => {
    if (!server.listening) return resolve();
    server.once('close', resolve);
    server.shutdown();
  });
  t.after(async () => {
    await browser?.close();
    await closeServer();
    if (passed) fs.rmSync(runDirectory, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader'] });

  const created = await jsonRequest(base, '/api/platform/projects', 'POST', {
    name: 'Cosmoteer Web E2E',
    template: 'cosmoteer',
  });
  assert.equal(created.response.status, 201, `could not create cosmoteer project: ${JSON.stringify(created.data)}`);
  const project = created.data;
  assert.equal(project.project.template, 'cosmoteer');

  const build = await buildProject(base, project);
  fs.writeFileSync(path.join(evidenceDirectory, 'cosmoteer-build.log'), build.log || '');
  assert.ok(build.previewUrl, 'cosmoteer build has no web previewUrl');

  const page = await browser.newPage({ viewport: { width: 1240, height: 800 } });
  const pageErrors = [];
  const runtimeErrors = [];
  const consoleLog = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => {
    const line = `${message.type()}: ${message.text()}`;
    consoleLog.push(line);
    if (/PlayForgeAvatarCatalog:|PlayForgeAvatarRig:/.test(message.text())) return;
    if (/SCRIPT ERROR:|ERROR:|Parse Error|Failed loading resource/i.test(message.text())) runtimeErrors.push(line);
  });
  page.on('requestfailed', request => {
    const failure = request.failure()?.errorText;
    if (failure && failure !== 'net::ERR_ABORTED') pageErrors.push(`requestfailed ${request.url()}: ${failure}`);
  });

  try {
    await page.goto(base + build.previewUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const canvas = page.locator('canvas').first();
    await canvas.waitFor({ state: 'visible', timeout: 90000 });
    await page.locator('#status').waitFor({ state: 'hidden', timeout: 90000 }).catch(() => {});
    await wait(2500);

    const shipyardPng = await canvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-shipyard.png') });
    assert.ok(shipyardPng.length > 15000, `shipyard screenshot unexpectedly small (${shipyardPng.length} bytes)`);

    // Click "무기 목록표" header tab (x ~77.1%, y ~5.1% in 1240x800) to verify live weapon demo & sliders on WebGL2.
    const bounds = await canvas.boundingBox();
    assert.ok(bounds && bounds.width > 100 && bounds.height > 100, 'canvas has valid bounding box');
    await canvas.click({ position: { x: bounds.width * 0.771, y: bounds.height * 0.051 } });
    await wait(1400);
    // Select Ion Beam Emitter (4th row in weapon list, x ~14%, y ~34%) so live GPU beam + shield shaders render.
    await canvas.click({ position: { x: bounds.width * 0.14, y: bounds.height * 0.34 } });
    await wait(1100);
    const weaponsPng = await canvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-weapons.png') });
    assert.ok(weaponsPng.length > 15000, `weapons screenshot unexpectedly small (${weaponsPng.length} bytes)`);
    assert.ok(!shipyardPng.equals(weaponsPng), 'Opening Weapon Showcase tab should visibly update the Web Godot canvas');

    // Return to "조선소 · 전투" tab (x ~68.5%, y ~5.1%) and click "전투 출격 →" button (x ~93%, y ~14.5%).
    await canvas.click({ position: { x: bounds.width * 0.685, y: bounds.height * 0.051 } });
    await wait(500);
    await canvas.click({ position: { x: bounds.width * 0.93, y: bounds.height * 0.145 } });
    await canvas.focus();
    await wait(1400);
    await page.keyboard.down('KeyW');
    await wait(900);
    await page.keyboard.up('KeyW');
    await wait(1200);

    const battlePng = await canvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-battle.png') });
    assert.ok(battlePng.length > 15000, `battle screenshot unexpectedly small (${battlePng.length} bytes)`);
    assert.ok(!shipyardPng.equals(battlePng), 'Launching battle and flying should visibly update the Web Godot canvas');

    // Verify Landscape Lock in a Mobile Portrait viewport (390x844): auto-rotates 90° CW into full-width landscape
    const portraitPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
    portraitPage.on('pageerror', error => pageErrors.push('portrait: ' + error.message));
    portraitPage.on('console', message => {
      if (/PlayForgeAvatarCatalog:|PlayForgeAvatarRig:/.test(message.text())) return;
      if (/SCRIPT ERROR:|ERROR:|Parse Error|Failed loading resource/i.test(message.text())) {
        runtimeErrors.push(`portrait ${message.type()}: ${message.text()}`);
      }
    });
    let portraitBytes = 0;
    try {
      await portraitPage.goto(base + build.previewUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const pCanvas = portraitPage.locator('canvas').first();
      await pCanvas.waitFor({ state: 'visible', timeout: 90000 });
      await portraitPage.locator('#status').waitFor({ state: 'hidden', timeout: 90000 }).catch(() => {});
      await wait(2400);
      const portraitBeforePng = await pCanvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-portrait-shipyard.png') });
      assert.ok(portraitBeforePng.length > 12000, `portrait screenshot unexpectedly small (${portraitBeforePng.length} bytes)`);
      // Click rotated "무기 목록표" header tab in 390x844 screen coords (x ~370, y ~586)
      await pCanvas.click({ position: { x: 370, y: 586 } });
      await wait(1400);
      const portraitWeaponsPng = await pCanvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-portrait-landscape-lock.png') });
      portraitBytes = portraitWeaponsPng.length;
      assert.ok(portraitWeaponsPng.length > 12000, `portrait weapons screenshot unexpectedly small (${portraitWeaponsPng.length} bytes)`);
      assert.ok(!portraitBeforePng.equals(portraitWeaponsPng), 'Clicking rotated Weapon Showcase tab in 390x844 portrait should update the canvas');
      const orientMeta = await portraitPage.evaluate(() => document.querySelector('meta[name="screen-orientation"]')?.content || '');
      assert.equal(orientMeta, 'landscape', 'Web page should install screen-orientation=landscape meta tag');
    } finally {
      await portraitPage.close();
    }

    assert.deepEqual(pageErrors, [], `browser page errors:\n${pageErrors.join('\n')}`);
    assert.deepEqual(runtimeErrors, [], `Godot WASM runtime errors:\n${runtimeErrors.join('\n')}`);
    assert.equal(externalAssetRequests, 0, 'Web Godot runtime should load internalized res://assets/bundled/ with zero /cosmoteer-assets/ HTTP fetches');

    fs.writeFileSync(path.join(evidenceDirectory, 'cosmoteer-runtime.json'), JSON.stringify({
      passed: true,
      template: 'cosmoteer',
      projectId: project.project.id,
      buildId: build.id,
      previewUrl: build.previewUrl,
      shipyardBytes: shipyardPng.length,
      weaponsBytes: weaponsPng.length,
      battleBytes: battlePng.length,
      portraitLandscapeLockBytes: portraitBytes,
      consoleLines: consoleLog.length,
    }, null, 2) + '\n');
  } finally {
    fs.writeFileSync(path.join(evidenceDirectory, 'cosmoteer-browser.log'), consoleLog.join('\n') + '\n');
    await page.close();
  }
  passed = true;
});
