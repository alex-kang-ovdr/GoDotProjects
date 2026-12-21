import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { resolveCatalog, WORKTREES_ROOT } from '../launchpad/launchpad/catalog.mjs';
import {
  buildLaunchPlan,
  buildWindowLaunchSpec,
  needsClassCacheImport,
  sanitizeCmdTitle,
} from '../launchpad/launchpad/server.mjs';

test('sanitizeCmdTitle strips/replaces CMD metacharacters and newlines while preserving readable Korean text', () => {
  assert.equal(
    sanitizeCmdTitle('랠리온 | Rally On & <Test> ^100% !boom! "quoted"\r\nNext'),
    '랠리온 - Rally On Test 100 boom quoted Next',
  );
  assert.equal(sanitizeCmdTitle('   | & !   '), 'Godot Demo');
  assert.equal(sanitizeCmdTitle(''), 'Godot Demo');
});

test('buildLaunchPlan for gamedev-rallyon emits safe title line executable in cmd.exe', () => {
  const plan = buildLaunchPlan({ demoId: 'gamedev-rallyon', modeId: 'play' });
  const lines = plan.batContent.split(/\r?\n/);
  const titleLine = lines.find((line) => line.startsWith('title '));
  assert.ok(titleLine, 'batch content must include a title line');
  assert.doesNotMatch(titleLine, /[|&<>^%!"]/);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'launchpad-cmd-test-'));
  try {
    const tmpCmd = path.join(tmpDir, 'title_check.cmd');
    const header = lines.slice(0, lines.indexOf(titleLine) + 1);
    fs.writeFileSync(tmpCmd, [...header, 'echo OK', 'exit /b 0'].join('\r\n') + '\r\n', 'utf8');
    const res = spawnSync('cmd.exe', ['/d', '/c', tmpCmd], { encoding: 'utf8', windowsHide: true });
    assert.equal(res.status, 0, res.stderr);
    assert.match(res.stdout, /\bOK\b/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('buildWindowLaunchSpec always quotes window title, sets windowsVerbatimArguments, and quotes batch path with spaces', () => {
  const spec = buildWindowLaunchSpec(
    { demo: { name: 'SingleWord' }, mode: { label: 'Play' }, cwd: 'C:\\demo' },
    'C:\\path with spaces\\run demo.cmd',
  );
  assert.equal(spec.command, 'cmd.exe');
  assert.equal(spec.options.windowsVerbatimArguments, true);
  assert.equal(spec.args[0], '/d');
  assert.equal(spec.args[1], '/c');
  assert.equal(spec.args[2], 'start');
  assert.equal(spec.args[3], '"SingleWord (Play)"');
  assert.equal(spec.args[4], 'cmd.exe');
  assert.equal(spec.args[5], '/k');
  assert.equal(spec.args[6], '"C:\\path with spaces\\run demo.cmd"');

  const noSpaceTitle = buildWindowLaunchSpec(
    { demo: { name: 'Demo' }, mode: { label: 'Run|Now%' }, cwd: 'C:\\demo' },
    'C:\\demo\\run.cmd',
  );
  assert.equal(noSpaceTitle.args[3], '"Demo (Run - Now)"');
  assert.doesNotMatch(noSpaceTitle.args[3], /[|&<>^%!]/);
});

test('needsClassCacheImport detects missing global_script_class_cache.cfg for projects declaring class_name', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'launchpad-cache-test-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'project.godot'), 'config_version=5\n', 'utf8');
    fs.mkdirSync(path.join(tmpDir, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'scripts', 'foo.gd'), 'extends Node\nclass_name Foo\n', 'utf8');

    assert.equal(needsClassCacheImport(tmpDir), true);

    fs.mkdirSync(path.join(tmpDir, '.godot'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, '.godot', 'global_script_class_cache.cfg'), 'list=[]\n', 'utf8');
    assert.equal(needsClassCacheImport(tmpDir), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveCatalog resolves material-lab with existing project.godot and screenshots when MaterialLab worktree exists', () => {
  const expectedDir = path.join(WORKTREES_ROOT, 'Godot-Refactoring-MaterialLab', 'playforge', 'material_lab');
  if (!fs.existsSync(path.join(expectedDir, 'project.godot'))) {
    return;
  }
  const tmpCaps = fs.mkdtempSync(path.join(os.tmpdir(), 'launchpad-caps-test-'));
  try {
    const { demos } = resolveCatalog(tmpCaps);
    const mat = demos.find((d) => d.id === 'material-lab');
    assert.ok(mat, 'material-lab must exist in catalog');
    assert.equal(mat.projectExists, true);
    assert.ok(mat.screenshots.length >= 1, 'material-lab must resolve at least one screenshot');
  } finally {
    fs.rmSync(tmpCaps, { recursive: true, force: true });
  }
});
