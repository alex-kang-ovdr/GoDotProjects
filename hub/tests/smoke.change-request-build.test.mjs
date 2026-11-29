import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, projectRoot } from '../tools/build.mjs';

function makeFixtureRoot(tmpBase) {
  const root = path.join(tmpBase, 'hub-fixture');
  fs.mkdirSync(path.join(root, 'catalog'), { recursive: true });
  fs.mkdirSync(path.join(root, 'games/demo-game'), { recursive: true });
  fs.cpSync(path.join(projectRoot, 'web/user'), path.join(root, 'web/user'), { recursive: true });
  fs.cpSync(path.join(projectRoot, 'web/admin'), path.join(root, 'web/admin'), { recursive: true });
  fs.writeFileSync(path.join(root, 'catalog/games.json'), JSON.stringify({
    schemaVersion: 1,
    entries: [{ id: 'demo-game', path: 'games/demo-game', enabled: true }]
  }));
  fs.writeFileSync(path.join(root, 'games/demo-game/index.html'), '<!doctype html><html><body>demo</body></html>');
  fs.writeFileSync(path.join(root, 'games/demo-game/cover.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  fs.writeFileSync(path.join(root, 'games/demo-game/game.manifest.json'), JSON.stringify({
    id: 'demo-game',
    slug: 'demo-game',
    entry: 'index.html',
    title: { ko: '데모 게임', en: 'Demo Game' },
    summary: { ko: '요약', en: 'Summary' },
    instructions: { ko: '설명', en: 'Instructions' },
    capabilities: { workers: false, externalNetwork: [] },
    media: { cover: 'cover.svg', screenshots: [] },
    seo: { title: { ko: '데모 게임' }, description: { ko: '요약' }, indexable: false }
  }));
  return root;
}

test('ChangeRequest Dev-only overlay is included in dev build and completely excluded from prod/release builds', () => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'playhub-cr-build-'));
  try {
    const fixtureRoot = makeFixtureRoot(tmpBase);
    const devOut = path.join(tmpBase, 'dist-dev');
    const prodOut = path.join(tmpBase, 'dist-prod');

    const devReport = build({ root: fixtureRoot, buildMode: 'dev', outputDir: devOut });
    assert.equal(devReport.includeDevDemoUi, true);
    assert.equal(fs.existsSync(path.join(devOut, 'user/change-request/model.mjs')), true);
    assert.equal(fs.existsSync(path.join(devOut, 'user/change-request/overlay.mjs')), true);
    assert.equal(fs.existsSync(path.join(devOut, 'user/change-request/bootstrap.mjs')), true);
    assert.equal(fs.existsSync(path.join(devOut, 'user/change-request/overlay.css')), true);
    const devHtml = fs.readFileSync(path.join(devOut, 'user/index.html'), 'utf8');
    assert.ok(devHtml.includes('/change-request/bootstrap.mjs'));
    assert.ok(devHtml.includes('/change-request/overlay.css'));

    const prodReport = build({ root: fixtureRoot, buildMode: 'prod', outputDir: prodOut });
    assert.equal(prodReport.includeDevDemoUi, false);
    assert.equal(fs.existsSync(path.join(prodOut, 'user/change-request')), false);
    assert.equal(fs.existsSync(path.join(prodOut, 'user/dev-demo-ui.js')), false);
    const prodHtml = fs.readFileSync(path.join(prodOut, 'user/index.html'), 'utf8');
    assert.ok(!prodHtml.includes('/change-request/bootstrap.mjs'));
    assert.ok(!prodHtml.includes('/change-request/overlay.css'));
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});
