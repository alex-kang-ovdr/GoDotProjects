#!/usr/bin/env node
/**
 * PlayHub DevOps Workbench — Deterministic Zero-CDN UI Bundler
 *
 * Concatenates modular HTML/CSS/JS parts listed in `ui/manifest.json`
 * into `dashboard.html` (supports `--check` for CI drift detection).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.join(HERE, 'ui');
const MANIFEST_PATH = path.join(UI_DIR, 'manifest.json');
const OUT_PATH = path.join(HERE, 'dashboard.html');

// A Windows checkout may convert the bundle and its individual parts independently.
const readText = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

export function buildDashboardHtml() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const readPart = (rel) => readText(path.join(UI_DIR, rel));

  const head = readPart(manifest.head);
  const styles = (manifest.styles || []).map((rel) => `/* === ${rel} === */\n${readPart(rel)}`).join('\n\n');
  const panels = (manifest.panels || []).map((rel) => `<!-- === ${rel} === -->\n${readPart(rel)}`).join('\n\n');
  const scripts = (manifest.scripts || []).map((rel) => `// === ${rel} ===\n${readPart(rel)}`).join('\n\n');

  return [
    '<!doctype html>',
    '<html lang="ko" data-theme="claude-light">',
    '<head>',
    head.trim(),
    '<style>',
    styles.trim(),
    '</style>',
    '</head>',
    '<body>',
    '<div class="app-shell">',
    panels.trim(),
    '</div>',
    '<script>',
    scripts.trim(),
    '</script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

export function runBuild({ check = false } = {}) {
  const rendered = buildDashboardHtml();
  if (check) {
    if (!fs.existsSync(OUT_PATH)) {
      throw new Error(`dashboard.html is missing: ${OUT_PATH}`);
    }
    const existing = readText(OUT_PATH);
    if (existing !== rendered) {
      throw new Error('dashboard.html is out of sync with ui/ sources. Run: node tools/devops/workbench/build-ui.mjs');
    }
    return { ok: true, bytes: Buffer.byteLength(rendered, 'utf8'), outPath: OUT_PATH };
  }
  fs.writeFileSync(OUT_PATH, rendered, 'utf8');
  return { ok: true, bytes: Buffer.byteLength(rendered, 'utf8'), outPath: OUT_PATH };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  try {
    const res = runBuild({ check });
    console.log(`${check ? 'UI bundle check PASS' : 'Built dashboard.html'} (${res.bytes} bytes) -> ${res.outPath}`);
  } catch (err) {
    console.error(`UI bundle error: ${err.message}`);
    process.exitCode = 1;
  }
}
