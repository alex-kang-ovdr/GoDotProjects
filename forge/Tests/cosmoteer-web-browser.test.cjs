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

    // Verify drag & flick scrolling on Shipyard parts list (right column x ~1070, y ~540 -> drag up to y ~320)
    const bounds = await canvas.boundingBox();
    assert.ok(bounds && bounds.width > 100 && bounds.height > 100, 'canvas has valid bounding box');
    await page.mouse.move(bounds.x + bounds.width * 0.86, bounds.y + bounds.height * 0.68);
    await page.mouse.down();
    for (let s = 1; s <= 6; s++) {
      await page.mouse.move(bounds.x + bounds.width * 0.86, bounds.y + bounds.height * (0.68 - 0.045 * s));
      await wait(16);
    }
    await page.mouse.up();
    await wait(650);
    const dragScrollPng = await canvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-drag-scroll.png') });
    assert.ok(!shipyardPng.equals(dragScrollPng), 'Dragging & flicking parts_list without scrollbar should visibly scroll items');

    // Click "무기 목록표" header tab (x ~77.1%, y ~5.1% in 1240x800) to verify live weapon demo & sliders on WebGL2.
    await canvas.click({ position: { x: bounds.width * 0.771, y: bounds.height * 0.051 } });
    await wait(1400);
    // Select Ion Beam Emitter (4th row in weapon list, x ~14%, y ~34%) so live GPU beam + shield shaders render.
    await canvas.click({ position: { x: bounds.width * 0.14, y: bounds.height * 0.34 } });
    await wait(1100);
    const weaponsPng = await canvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-weapons.png') });
    assert.ok(weaponsPng.length > 15000, `weapons screenshot unexpectedly small (${weaponsPng.length} bytes)`);
    assert.ok(!shipyardPng.equals(weaponsPng), 'Opening Weapon Showcase tab should visibly update the Web Godot canvas');

    // Select Large Cannon (7th row, y ~46%) and toggle Wave 10 Meltdown Overclock (KeyO -> "오버클럭 켬") for 20-shrapnel cone demo.
    await canvas.click({ position: { x: bounds.width * 0.14, y: bounds.height * 0.46 } });
    await canvas.focus();
    await page.keyboard.press('KeyO');
    await wait(1500);
    const weaponsOcPng = await canvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-weapons-overclock.png') });
    assert.ok(weaponsOcPng.length > 15000, `weapons overclock screenshot unexpectedly small (${weaponsOcPng.length} bytes)`);
    assert.ok(!weaponsPng.equals(weaponsOcPng), 'Enabling Meltdown Overclock on Large Cannon should visibly update the demo arena');

    // Click "추출 데이터" tab (rightmost header button, x ~93.5%, y ~5.1%) and select "복원 수치" (dll_mechanics v11).
    await canvas.click({ position: { x: bounds.width * 0.935, y: bounds.height * 0.051 } });
    await wait(600);
    await canvas.click({ position: { x: bounds.width * 0.08, y: bounds.height * 0.205 } });
    await wait(350);
    await canvas.click({ position: { x: bounds.width * 0.08, y: bounds.height * 0.36 } });
    await wait(500);
    const catalogPng = await canvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-catalog-v11.png') });
    assert.ok(catalogPng.length > 15000, `catalog v11 screenshot unexpectedly small (${catalogPng.length} bytes)`);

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

    // Verify Full-Width Non-Rotating Landscape across Mobile Landscape (844x390) & Mobile Portrait (390x844)
    const widePage = await browser.newPage({ viewport: { width: 844, height: 390 } });
    widePage.on('pageerror', error => pageErrors.push('wide: ' + error.message));
    widePage.on('console', message => {
      if (/PlayForgeAvatarCatalog:|PlayForgeAvatarRig:/.test(message.text())) return;
      if (/SCRIPT ERROR:|ERROR:|Parse Error|Failed loading resource/i.test(message.text())) {
        runtimeErrors.push(`wide ${message.type()}: ${message.text()}`);
      }
    });
    let wideBytes = 0;
    try {
      await widePage.goto(base + build.previewUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const wCanvas = widePage.locator('canvas').first();
      await wCanvas.waitFor({ state: 'visible', timeout: 90000 });
      await widePage.locator('#status').waitFor({ state: 'hidden', timeout: 90000 }).catch(() => {});
      await wait(2400);
      const wBounds = await wCanvas.boundingBox();
      assert.ok(wBounds && Math.abs(wBounds.width - 844) <= 2 && Math.abs(wBounds.height - 390) <= 2,
        `mobile landscape canvas should fill full 844x390 viewport (got ${JSON.stringify(wBounds)})`);
      const wideShipyardPng = await wCanvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-mobile-landscape-wide.png') });
      assert.ok(wideShipyardPng.length > 12000, `wide mobile landscape screenshot unexpectedly small (${wideShipyardPng.length} bytes)`);
      // Click "무기 목록표" tab on expanded 844x390 widescreen header (right-aligned: 3rd button from right)
      await wCanvas.click({ position: { x: 844 - 140, y: 20 } });
      await wait(1400);
      const wideWeaponsPng = await wCanvas.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-mobile-landscape-weapons.png') });
      wideBytes = wideWeaponsPng.length;
      assert.ok(wideWeaponsPng.length > 12000, `wide weapons screenshot unexpectedly small (${wideWeaponsPng.length} bytes)`);
      assert.ok(!wideShipyardPng.equals(wideWeaponsPng), 'Clicking Weapon Showcase tab on 844x390 mobile landscape should update canvas');
      const orientMeta = await widePage.evaluate(() => document.querySelector('meta[name="screen-orientation"]')?.content || '');
      assert.equal(orientMeta, 'landscape', 'Web page should install screen-orientation=landscape meta tag');
    } finally {
      await widePage.close();
    }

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
      await wait(2200);
      const pBounds = await pCanvas.boundingBox();
      assert.ok(pBounds && Math.abs(pBounds.width - 390) <= 2, `portrait canvas should fill 100% horizontal width (got ${JSON.stringify(pBounds)})`);
      // Verify real DOM landscape-lock gate (#cosmoteer-landscape-gate) activates in portrait mode
      const gateDisplay = await portraitPage.evaluate(() => {
        const el = document.getElementById('cosmoteer-landscape-gate');
        return el ? getComputedStyle(el).display : 'missing';
      });
      assert.equal(gateDisplay, 'flex', 'Portrait mobile browser should display #cosmoteer-landscape-gate for one-tap OS Fullscreen Landscape Lock');
      const portraitPng = await portraitPage.screenshot({ path: path.join(evidenceDirectory, 'cosmoteer-portrait-landscape-gate.png') });
      portraitBytes = portraitPng.length;
      assert.ok(portraitPng.length > 8000, `portrait gate screenshot unexpectedly small (${portraitPng.length} bytes)`);
      // Click the DOM button (real user gesture invoking requestFullscreen + screen.orientation.lock('landscape'))
      await portraitPage.locator('#cosmoteer-landscape-btn').click();
      await wait(400);
      // Simulate device transitioning to native landscape (844x390) -> gate hides automatically, full-width canvas active
      await portraitPage.setViewportSize({ width: 844, height: 390 });
      await wait(600);
      const gateAfterLandscape = await portraitPage.evaluate(() => {
        const el = document.getElementById('cosmoteer-landscape-gate');
        return el ? getComputedStyle(el).display : 'missing';
      });
      assert.equal(gateAfterLandscape, 'none', 'Landscape viewport should automatically hide #cosmoteer-landscape-gate');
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
      mobileLandscapeWideBytes: wideBytes,
      portraitFullwidthBytes: portraitBytes,
      consoleLines: consoleLog.length,
    }, null, 2) + '\n');
  } finally {
    fs.writeFileSync(path.join(evidenceDirectory, 'cosmoteer-browser.log'), consoleLog.join('\n') + '\n');
    await page.close();
  }
  passed = true;
});
