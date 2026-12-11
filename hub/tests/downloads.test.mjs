import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDownloads, resolvePlatformDownloads } from '../server/downloads.mjs';
import '../web/user/downloads.js';

const downloadsUi = globalThis.PlayHubDownloads;

test('resolvePlatformDownloads exposes only Android Hub app and Windows/macOS Forge Editor items', () => {
  const items = resolvePlatformDownloads({
    publicBaseUrl: 'https://playhub-hub-88778617121.us-west1.run.app',
    env: {},
  });
  assert.deepEqual(
    items.map((x) => x.id),
    ['android-hub', 'windows-forge', 'macos-forge']
  );
  assert.deepEqual(
    items.map((x) => x.title),
    [
      '안드로이드 플레이 허브 앱',
      '윈도우용 포지 에디터',
      '맥용 포지 에디터',
    ]
  );
  for (const item of items) {
    assert.equal(item.available, true);
    assert.equal(item.downloadUrl, `/api/downloads/${item.id}`);
  }
});

test('detectCurrentPlatform and orderDownloadsForPlatform prioritize current OS at top with badge flag', () => {
  assert.equal(downloadsUi.detectCurrentPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' }), 'windows');
  assert.equal(downloadsUi.detectCurrentPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)', platform: 'MacIntel', maxTouchPoints: 0 }), 'macos');
  assert.equal(downloadsUi.detectCurrentPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-F711N)', platform: 'Linux armv8l' }), 'android');
  assert.equal(downloadsUi.detectCurrentPlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', platform: 'iPhone' }), 'ios');
  assert.equal(downloadsUi.detectCurrentPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', platform: 'MacIntel', maxTouchPoints: 5 }), 'ios');

  const winOrder = downloadsUi.orderDownloadsForPlatform(downloadsUi.DEFAULT_ITEMS, 'windows');
  assert.deepEqual(winOrder.recommended.map((x) => x.id), ['windows-forge']);
  assert.ok(winOrder.recommended.every((x) => x.isCurrentPlatform === true));
  assert.equal(winOrder.others.length, 2);
  assert.ok(winOrder.others.every((x) => x.isCurrentPlatform === false));

  const macOrder = downloadsUi.orderDownloadsForPlatform(downloadsUi.DEFAULT_ITEMS, 'macos');
  assert.deepEqual(macOrder.recommended.map((x) => x.id), ['macos-forge']);

  const aosOrder = downloadsUi.orderDownloadsForPlatform(downloadsUi.DEFAULT_ITEMS, 'android');
  assert.deepEqual(aosOrder.recommended.map((x) => x.id), ['android-hub']);

  const iosOrder = downloadsUi.orderDownloadsForPlatform(downloadsUi.DEFAULT_ITEMS, 'ios');
  assert.deepEqual(iosOrder.recommended.map((x) => x.id), []);
  assert.equal(iosOrder.others.length, 3);
});

test('GET /api/downloads and /api/downloads/:id serve only the 3 items and redirect when external URL configured', async (t) => {
  const dl = createDownloads({
    config: { publicBaseUrl: 'https://playhub-hub-88778617121.us-west1.run.app' },
    platformRoot: process.cwd(),
    env: { PLAYHUB_DOWNLOAD_MAC_FORGE_URL: 'https://releases.example.com/PlayForge-Editor-4.7.2-macos-universal.dmg' },
  });
  const srv = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const handled = await dl.publicRoute(req, res, url);
      if (!handled) {
        res.writeHead(404);
        res.end('not found');
      }
    } catch (err) {
      res.writeHead(err?.status || 500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: err?.code || 'ERROR' } }));
    }
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  t.after(() => new Promise((resolve) => { srv.close(resolve); srv.closeAllConnections?.(); }));

  const listRes = await fetch(`http://127.0.0.1:${port}/api/downloads`);
  assert.equal(listRes.status, 200);
  const { items } = await listRes.json();
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((x) => x.id), ['android-hub', 'windows-forge', 'macos-forge']);

  const winForgeRes = await fetch(`http://127.0.0.1:${port}/api/downloads/windows-forge`, { method: 'HEAD', redirect: 'manual' });
  assert.ok([200, 302].includes(winForgeRes.status), 'windows-forge should stream local binary or redirect to GitHub Release EXE');
  if (winForgeRes.status === 302) {
    assert.match(String(winForgeRes.headers.get('location')), /PlayForge-Editor-4\.7\.2-win64\.exe$/);
  } else {
    assert.match(String(winForgeRes.headers.get('content-disposition')), /attachment; filename=/);
  }

  const androidRes = await fetch(`http://127.0.0.1:${port}/api/downloads/android-hub`, { method: 'HEAD', redirect: 'manual' });
  assert.ok([200, 302].includes(androidRes.status), 'android-hub should stream local APK or redirect to GitHub Release APK');
  if (androidRes.status === 302) {
    assert.match(String(androidRes.headers.get('location')), /PlayHub-Android-arm64\.apk$/);
  }

  const macForgeRes = await fetch(`http://127.0.0.1:${port}/api/downloads/macos-forge`, { redirect: 'manual' });
  assert.equal(macForgeRes.status, 302);
  assert.equal(macForgeRes.headers.get('location'), 'https://releases.example.com/PlayForge-Editor-4.7.2-macos-universal.dmg');

  for (const removedId of ['windows-hub', 'macos-hub', 'ios-hub']) {
    const removedRes = await fetch(`http://127.0.0.1:${port}/api/downloads/${removedId}`, { method: 'HEAD' });
    assert.notEqual(removedRes.status, 200, `${removedId} should no longer be exposed`);
  }
});
