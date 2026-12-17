#!/usr/bin/env node
// PlayHub Dev /Experiments 하위 폴더 자동 스캔, manifest.json 생성, 검증 및 스캐폴딩 CLI.
// 사용법:
//   node hub/tools/experiments.mjs sync [--check]
//   node hub/tools/experiments.mjs new <slug> [--title "..."] [--summary "..."] [--category report|prototype|demo|tool|experiment] [--status active|wip|archived] [--tags a,b] [--author "..."]
//   node hub/tools/experiments.mjs list
//   node hub/tools/experiments.mjs validate
//   node hub/tools/experiments.mjs publish [slug] [--bucket playhub-dev-deploy-2611] [--prefix experiments] [--dry-run]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const HUB_ROOT = path.resolve(__dirname, '..');
export const DEFAULT_EXPERIMENTS_DIR = path.join(HUB_ROOT, 'web', 'user', 'Experiments');
export const EXPERIMENTS_BASE_PATH = '/Experiments';
export const DEV_EXPERIMENTS_URL = 'https://playhub-dev-2611.web.app/Experiments';
export const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
export const VALID_CATEGORIES = new Set(['report', 'prototype', 'demo', 'tool', 'experiment']);
export const VALID_STATUSES = new Set(['active', 'wip', 'archived']);
export const DEFAULT_GCS_BUCKET = 'playhub-dev-deploy-2611';
export const DEFAULT_GCS_PREFIX = 'experiments';
// deploy/cloudrun/hub/entrypoint.mjs MIME 화이트리스트와 동기화
export const CLOUDRUN_SUPPORTED_EXTS = new Set([
  '.html', '.js', '.mjs', '.css', '.json', '.svg', '.png', '.jpg', '.jpeg',
  '.webp', '.gif', '.ico', '.xml', '.txt', '.md', '.csv', '.pdf',
  '.woff', '.woff2', '.ttf', '.mp3', '.ogg', '.mp4', '.webm',
  '.glb', '.gltf', '.wasm', '.pck',
]);
const THUMBNAIL_CANDIDATES = [
  'thumbnail.png', 'thumbnail.webp', 'thumbnail.jpg', 'thumbnail.jpeg', 'thumbnail.svg',
  'cover.png', 'cover.webp', 'cover.jpg', 'cover.jpeg', 'cover.svg',
];
const MAX_SCAN_DEPTH = 8;

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function decodeHtmlEntities(text) {
  return String(text ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function titleFromSlug(slug) {
  return String(slug)
    .split(/[-_]+/)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function normalizeRelativeFile(rawPath) {
  const cleaned = String(rawPath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!cleaned || cleaned.includes('\0')) return null;
  const parts = cleaned.split('/');
  if (parts.some(p => !p || p === '.' || p === '..' || p.startsWith('.'))) return null;
  return cleaned;
}

function extractHtmlMeta(filePath) {
  let html = '';
  try {
    html = fs.readFileSync(filePath, 'utf8');
  } catch {
    return { title: '', description: '' };
  }
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';
  const descMatch =
    html.match(/<meta\s+[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i) ||
    html.match(/<meta\s+[^>]*content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i);
  const description = descMatch ? decodeHtmlEntities(descMatch[1]) : '';
  return { title, description };
}

function walkExperimentDir(rootDir, currentRel = '', depth = 0, out = { files: [], symlinks: [], latestMtimeMs: 0 }) {
  if (depth > MAX_SCAN_DEPTH) return out;
  const fullDir = currentRel ? path.join(rootDir, currentRel) : rootDir;
  const entries = fs.readdirSync(fullDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const rel = currentRel ? `${currentRel}/${entry.name}` : entry.name;
    const full = path.join(rootDir, rel);
    const lstat = fs.lstatSync(full);
    if (lstat.isSymbolicLink()) {
      out.symlinks.push(rel);
      continue;
    }
    if (lstat.isDirectory()) {
      walkExperimentDir(rootDir, rel, depth + 1, out);
    } else if (lstat.isFile()) {
      out.files.push({ rel, full, size: lstat.size, mtimeMs: lstat.mtimeMs });
      if (lstat.mtimeMs > out.latestMtimeMs) out.latestMtimeMs = lstat.mtimeMs;
    }
  }
  return out;
}

function buildEntryUrl(basePath, slug, entryRel) {
  const encodedSlug = encodeURIComponent(slug);
  if (!entryRel || entryRel === 'index.html') {
    return `${basePath}/${encodedSlug}/`;
  }
  const encodedRel = entryRel.split('/').map(encodeURIComponent).join('/');
  return `${basePath}/${encodedSlug}/${encodedRel}`;
}

function formatDateIso(mtimeMs) {
  if (!Number.isFinite(mtimeMs) || mtimeMs <= 0) return '';
  return new Date(mtimeMs).toISOString().slice(0, 10);
}

export function scanExperiments({
  experimentsDir = DEFAULT_EXPERIMENTS_DIR,
  basePath = EXPERIMENTS_BASE_PATH,
  devBaseUrl = DEV_EXPERIMENTS_URL,
  branch = 'Hub-Experiments',
} = {}) {
  const normalizedBase = String(basePath || EXPERIMENTS_BASE_PATH).replace(/\/+$/, '');
  const normalizedDevBase = String(devBaseUrl || DEV_EXPERIMENTS_URL).replace(/\/+$/, '');
  const errors = [];
  const warnings = [];
  const items = [];

  if (!fs.existsSync(experimentsDir)) {
    return {
      ok: true,
      manifest: {
        schemaVersion: 1,
        basePath: normalizedBase,
        devBaseUrl: normalizedDevBase,
        branch,
        count: 0,
        items: [],
      },
      errors,
      warnings,
    };
  }

  const dirEntries = fs.readdirSync(experimentsDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const dirent of dirEntries) {
    if (dirent.name.startsWith('.') || dirent.name.startsWith('_') || dirent.name === 'node_modules') {
      continue;
    }
    const fullPath = path.join(experimentsDir, dirent.name);
    const lstat = fs.lstatSync(fullPath);
    if (lstat.isSymbolicLink()) {
      errors.push(`${dirent.name}: 심볼릭 링크는 허용되지 않습니다.`);
      continue;
    }
    if (!lstat.isDirectory()) continue;

    const slug = dirent.name;
    if (!SLUG_RE.test(slug)) {
      errors.push(`${slug}: 폴더 이름은 영문/숫자/하이픈/언더스코어만 사용할 수 있습니다 (${SLUG_RE}).`);
      continue;
    }

    const walked = walkExperimentDir(fullPath);
    const itemWarnings = [];
    if (walked.symlinks.length > 0) {
      errors.push(`${slug}: 내부 심볼릭 링크 금지 (${walked.symlinks.join(', ')})`);
    }

    let meta = {};
    let hasMetadata = false;
    const metaFile = path.join(fullPath, 'experiment.json');
    if (fs.existsSync(metaFile) && fs.lstatSync(metaFile).isFile()) {
      hasMetadata = true;
      try {
        const parsed = JSON.parse(fs.readFileSync(metaFile, 'utf8').replace(/^\uFEFF/, ''));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          errors.push(`${slug}/experiment.json: 최상위 값은 JSON 객체여야 합니다.`);
        } else {
          meta = parsed;
        }
      } catch (err) {
        errors.push(`${slug}/experiment.json: JSON 파싱 실패 (${err.message})`);
      }
    }

    if (meta.hidden === true) continue;

    const htmlFiles = walked.files.filter(f => f.rel.toLowerCase().endsWith('.html'));
    const topLevelHtml = htmlFiles.filter(f => !f.rel.includes('/'));

    let entryRel = null;
    if (typeof meta.entry === 'string' && meta.entry.trim()) {
      const norm = normalizeRelativeFile(meta.entry);
      if (!norm) {
        errors.push(`${slug}: 잘못된 entry 경로 (${meta.entry})`);
      } else if (!walked.files.some(f => f.rel === norm)) {
        errors.push(`${slug}: 지정된 entry 파일이 존재하지 않습니다 (${norm})`);
      } else {
        entryRel = norm;
      }
    } else if (walked.files.some(f => f.rel === 'index.html')) {
      entryRel = 'index.html';
    } else if (topLevelHtml.length > 0) {
      entryRel = topLevelHtml[0].rel;
    } else if (htmlFiles.length > 0) {
      entryRel = htmlFiles[0].rel;
    } else {
      errors.push(`${slug}: 진입점 HTML 파일(예: index.html)이 없습니다.`);
      continue;
    }

    if (!entryRel) continue;

    const entryMeta = extractHtmlMeta(path.join(fullPath, entryRel));
    const title = (typeof meta.title === 'string' && meta.title.trim())
      ? meta.title.trim()
      : (entryMeta.title || titleFromSlug(slug));
    const summary = (typeof meta.summary === 'string' && meta.summary.trim())
      ? meta.summary.trim()
      : (entryMeta.description || '');

    let category = typeof meta.category === 'string' && meta.category.trim()
      ? meta.category.trim().toLowerCase()
      : 'experiment';
    if (!VALID_CATEGORIES.has(category)) {
      itemWarnings.push(`알 수 없는 category "${category}" → "experiment"로 대체`);
      category = 'experiment';
    }

    let status = typeof meta.status === 'string' && meta.status.trim()
      ? meta.status.trim().toLowerCase()
      : 'active';
    if (!VALID_STATUSES.has(status)) {
      itemWarnings.push(`알 수 없는 status "${status}" → "active"로 대체`);
      status = 'active';
    }

    const tags = Array.isArray(meta.tags)
      ? [...new Set(meta.tags.map(t => String(t || '').trim()).filter(Boolean))].slice(0, 12)
      : [];

    const author = typeof meta.author === 'string' && meta.author.trim()
      ? meta.author.trim()
      : '';

    const updatedAt = typeof meta.updatedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(meta.updatedAt.trim())
      ? meta.updatedAt.trim()
      : formatDateIso(walked.latestMtimeMs);

    const order = Number.isFinite(Number(meta.order)) ? Number(meta.order) : 1000;

    let thumbnail = null;
    if (typeof meta.thumbnail === 'string' && meta.thumbnail.trim()) {
      const normThumb = normalizeRelativeFile(meta.thumbnail);
      if (!normThumb || !walked.files.some(f => f.rel === normThumb)) {
        itemWarnings.push(`thumbnail 파일 누락: ${meta.thumbnail}`);
      } else {
        thumbnail = buildEntryUrl(normalizedBase, slug, normThumb);
      }
    } else {
      const autoThumb = THUMBNAIL_CANDIDATES.find(name => walked.files.some(f => f.rel === name));
      if (autoThumb) thumbnail = buildEntryUrl(normalizedBase, slug, autoThumb);
    }

    const unsupportedExts = new Set();
    let totalBytes = 0;
    for (const file of walked.files) {
      const ext = path.extname(file.rel).toLowerCase();
      // Manifest sizes describe the LF checkout published by Linux CI.
      if (/^\.(?:html?|css|m?js|json|md|txt|csv|svg)$/.test(ext)) {
        const data = fs.readFileSync(file.full);
        totalBytes += data.length;
        for (let i = 1; i < data.length; i++) {
          if (data[i] === 10 && data[i - 1] === 13) totalBytes--;
        }
      } else totalBytes += file.size;
      if (file.rel === 'experiment.json') continue;
      if (!CLOUDRUN_SUPPORTED_EXTS.has(ext)) {
        unsupportedExts.add(ext || '(no-ext)');
      }
    }
    if (unsupportedExts.size > 0) {
      itemWarnings.push(
        `Cloud Run 정적 서빙 MIME 미등록 확장자 포함 (${[...unsupportedExts].sort().join(', ')}) — HTML/JS/CSS/JSON/SVG/PNG/JPG/WEBP/WASM 사용 권장`
      );
    }

    const pages = htmlFiles
      .map(file => {
        const parsed = extractHtmlMeta(file.full);
        const isRootIndex = file.rel === 'index.html';
        const pageUrl = isRootIndex
          ? `${normalizedBase}/${encodeURIComponent(slug)}/`
          : buildEntryUrl(normalizedBase, slug, file.rel);
        return {
          path: file.rel,
          title: parsed.title || (isRootIndex ? title : file.rel),
          url: pageUrl,
        };
      })
      .sort((a, b) => {
        if (a.path === entryRel) return -1;
        if (b.path === entryRel) return 1;
        return a.path.localeCompare(b.path);
      });

    for (const w of itemWarnings) warnings.push(`${slug}: ${w}`);

    const url = buildEntryUrl(normalizedBase, slug, entryRel);
    const devUrl = buildEntryUrl(normalizedDevBase, slug, entryRel);

    items.push({
      slug,
      title,
      summary,
      category,
      status,
      tags,
      author,
      updatedAt,
      order,
      entry: entryRel,
      url,
      devUrl,
      thumbnail,
      pages,
      fileCount: walked.files.length,
      totalBytes,
      hasMetadata,
      warnings: itemWarnings,
    });
  }

  items.sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    if (a.updatedAt !== b.updatedAt) return b.updatedAt.localeCompare(a.updatedAt);
    return a.slug.localeCompare(b.slug);
  });

  const manifest = {
    schemaVersion: 1,
    basePath: normalizedBase,
    devBaseUrl: normalizedDevBase,
    branch,
    count: items.length,
    items,
  };

  return {
    ok: errors.length === 0,
    manifest,
    errors,
    warnings,
  };
}

export function writeExperimentsManifest({
  experimentsDir = DEFAULT_EXPERIMENTS_DIR,
  outputPath = null,
  basePath = EXPERIMENTS_BASE_PATH,
  devBaseUrl = DEV_EXPERIMENTS_URL,
  branch = 'Hub-Experiments',
} = {}) {
  const result = scanExperiments({ experimentsDir, basePath, devBaseUrl, branch });
  if (!result.ok) {
    const err = new Error(`Experiments validation failed:\n- ${result.errors.join('\n- ')}`);
    err.validationErrors = result.errors;
    throw err;
  }
  const dest = outputPath ? path.resolve(outputPath) : path.join(experimentsDir, 'manifest.json');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const serialized = JSON.stringify(result.manifest, null, 2) + '\n';
  fs.writeFileSync(dest, serialized, 'utf8');
  return { ...result, outputPath: dest, serialized };
}

export function scaffoldExperiment({
  experimentsDir = DEFAULT_EXPERIMENTS_DIR,
  slug,
  title = '',
  summary = '',
  category = 'experiment',
  status = 'wip',
  tags = [],
  author = 'Hub-Experiments',
  updatedAt = new Date().toISOString().slice(0, 10),
  force = false,
} = {}) {
  if (!slug || !SLUG_RE.test(slug)) {
    throw new Error(`유효하지 않은 실험 폴더 이름입니다: "${slug}" (허용: ${SLUG_RE})`);
  }
  const normalizedCategory = VALID_CATEGORIES.has(String(category).toLowerCase())
    ? String(category).toLowerCase()
    : 'experiment';
  const normalizedStatus = VALID_STATUSES.has(String(status).toLowerCase())
    ? String(status).toLowerCase()
    : 'wip';
  const targetDir = path.join(experimentsDir, slug);
  if (fs.existsSync(targetDir) && !force) {
    throw new Error(`이미 존재하는 실험 폴더입니다: ${targetDir}`);
  }
  fs.mkdirSync(targetDir, { recursive: true });

  const finalTitle = title.trim() || titleFromSlug(slug);
  const finalSummary = summary.trim() || `${finalTitle} 실험 웹 페이지 / 리포트`;
  const cleanTags = Array.isArray(tags)
    ? tags.map(t => String(t).trim()).filter(Boolean)
    : String(tags || '').split(',').map(t => t.trim()).filter(Boolean);

  const meta = {
    title: finalTitle,
    summary: finalSummary,
    category: normalizedCategory,
    status: normalizedStatus,
    tags: cleanTags.length ? cleanTags : [normalizedCategory],
    author: author.trim() || 'Hub-Experiments',
    updatedAt,
    entry: 'index.html',
  };
  fs.writeFileSync(path.join(targetDir, 'experiment.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');

  const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="description" content="${escapeHtml(finalSummary)}" />
  <base href="/Experiments/${encodeURIComponent(slug)}/" />
  <title>${escapeHtml(finalTitle)} — PlayHub Experiments</title>
  <style>
    :root {
      --bg: #0b101b; --panel: #131c2e; --card: #172338; --border: #263654;
      --text: #e6edf7; --muted: #94a3b8; --accent: #38bdf8; --green: #22c55e;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Pretendard", "Malgun Gothic", sans-serif;
      background: var(--bg); color: var(--text); line-height: 1.6;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .topbar {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
      padding: 14px 20px; background: var(--panel); border-bottom: 1px solid var(--border);
    }
    .wrap { max-width: 1120px; margin: 0 auto; padding: 28px 20px 64px; }
    .hero {
      background: linear-gradient(135deg, #101b30 0%, #162642 65%, #0f1c2e 100%);
      border: 1px solid var(--border); border-radius: 16px; padding: 26px; margin-bottom: 22px;
    }
    .hero h1 { margin: 0 0 8px; font-size: 26px; color: #fff; }
    .hero p { margin: 0; color: var(--muted); }
    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 20px; margin-bottom: 16px;
    }
    .pill {
      display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
      background: rgba(56,189,248,0.14); color: #7dd3fc; border: 1px solid rgba(56,189,248,0.32); margin-right: 6px;
    }
    code { background: #0d1524; padding: 2px 6px; border-radius: 5px; font-size: 0.92em; }
  </style>
</head>
<body>
  <header class="topbar">
    <strong>PlayHub Experiments · <code>${escapeHtml(slug)}</code></strong>
    <nav><a href="/Experiments/">← Experiments 목록으로</a></nav>
  </header>
  <main class="wrap">
    <section class="hero">
      <div style="margin-bottom:10px;">
        <span class="pill">${escapeHtml(normalizedCategory)}</span>
        <span class="pill">${escapeHtml(normalizedStatus)}</span>
        <span class="pill">${escapeHtml(updatedAt)}</span>
      </div>
      <h1>${escapeHtml(finalTitle)}</h1>
      <p>${escapeHtml(finalSummary)}</p>
    </section>
    <section class="card">
      <h2>시작하기</h2>
      <p>이 폴더(<code>hub/web/user/Experiments/${escapeHtml(slug)}/</code>)에 HTML, CSS, JS, JSON, PNG/WEBP/SVG 등 정적 자산을 자유롭게 배치하면 <code>${escapeHtml(DEV_EXPERIMENTS_URL)}/${escapeHtml(slug)}/</code> 경로로 서빙됩니다.</p>
      <p>파일을 추가·수정한 뒤 <code>npm run experiments:sync</code>를 실행하면 <code>/Experiments/</code> 인덱스가 자동 갱신됩니다.</p>
    </section>
  </main>
</body>
</html>
`;
  fs.writeFileSync(path.join(targetDir, 'index.html'), html, 'utf8');
  const syncResult = writeExperimentsManifest({ experimentsDir });
  return {
    slug,
    dir: targetDir,
    url: `${EXPERIMENTS_BASE_PATH}/${encodeURIComponent(slug)}/`,
    devUrl: `${DEV_EXPERIMENTS_URL}/${encodeURIComponent(slug)}/`,
    manifestCount: syncResult.manifest.count,
  };
}

export function buildPublishPlan({
  experimentsDir = DEFAULT_EXPERIMENTS_DIR,
  slug = '',
  bucket = DEFAULT_GCS_BUCKET,
  prefix = DEFAULT_GCS_PREFIX,
} = {}) {
  const cleanBucket = String(bucket || DEFAULT_GCS_BUCKET).trim();
  if (!/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/.test(cleanBucket)) {
    throw new Error(`유효하지 않은 GCS 버킷 이름입니다: "${cleanBucket}"`);
  }
  const cleanPrefix = String(prefix || DEFAULT_GCS_PREFIX).replace(/^\/+|\/+$/g, '');
  const baseUri = cleanPrefix ? `gs://${cleanBucket}/${cleanPrefix}` : `gs://${cleanBucket}`;
  const cleanSlug = String(slug || '').trim();
  const commands = [];

  if (cleanSlug) {
    if (!SLUG_RE.test(cleanSlug)) {
      throw new Error(`유효하지 않은 실험 폴더 이름입니다: "${cleanSlug}"`);
    }
    const srcDir = path.join(experimentsDir, cleanSlug);
    if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) {
      throw new Error(`실험 폴더가 존재하지 않습니다: ${srcDir}`);
    }
    commands.push(['storage', 'rsync', '-r', '--delete-unmatched-destination-objects', srcDir, `${baseUri}/${cleanSlug}`]);
    commands.push(['storage', 'cp', path.join(experimentsDir, 'manifest.json'), `${baseUri}/manifest.json`]);
  } else {
    commands.push(['storage', 'rsync', '-r', '--delete-unmatched-destination-objects', experimentsDir, baseUri]);
  }

  return {
    bucket: cleanBucket,
    prefix: cleanPrefix,
    slug: cleanSlug || null,
    targetUri: cleanSlug ? `${baseUri}/${cleanSlug}` : baseUri,
    liveUrl: cleanSlug ? `${DEV_EXPERIMENTS_URL}/${encodeURIComponent(cleanSlug)}/` : `${DEV_EXPERIMENTS_URL}/`,
    commands,
  };
}

export function publishExperiments({
  experimentsDir = DEFAULT_EXPERIMENTS_DIR,
  slug = '',
  bucket = DEFAULT_GCS_BUCKET,
  prefix = DEFAULT_GCS_PREFIX,
  dryRun = false,
} = {}) {
  writeExperimentsManifest({ experimentsDir });
  const plan = buildPublishPlan({ experimentsDir, slug, bucket, prefix });
  if (dryRun) {
    return { ok: true, dryRun: true, ...plan };
  }
  const gcloudBin = process.platform === 'win32' ? 'gcloud.cmd' : 'gcloud';
  for (const args of plan.commands) {
    const res = spawnSync(gcloudBin, args, { stdio: 'inherit', shell: process.platform === 'win32' });
    if (res.error) {
      throw new Error(`gcloud 실행 실패 (${res.error.message}). Google Cloud SDK 설치 및 로그인(gcloud auth login)을 확인하세요.`);
    }
    if (res.status !== 0) {
      throw new Error(`gcloud ${args.join(' ')} 실패 (exit ${res.status})`);
    }
  }
  return { ok: true, dryRun: false, ...plan };
}

function parseCliArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq >= 0) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function runCli(argv = process.argv.slice(2)) {
  const { positionals, flags } = parseCliArgs(argv);
  const cmd = positionals[0] || 'list';
  const experimentsDir = flags.dir ? path.resolve(String(flags.dir)) : DEFAULT_EXPERIMENTS_DIR;

  if (cmd === 'sync') {
    const result = scanExperiments({ experimentsDir });
    if (result.warnings.length > 0) {
      for (const w of result.warnings) console.warn(`[experiments] WARN: ${w}`);
    }
    if (!result.ok) {
      for (const e of result.errors) console.error(`[experiments] ERROR: ${e}`);
      process.exitCode = 1;
      return;
    }
    const manifestPath = path.join(experimentsDir, 'manifest.json');
    const serialized = JSON.stringify(result.manifest, null, 2) + '\n';
    if (flags.check) {
      const existing = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : '';
      if (existing !== serialized) {
        console.error('[experiments] manifest.json이 최신 상태가 아닙니다. `npm run experiments:sync`를 실행하세요.');
        process.exitCode = 1;
        return;
      }
      console.log(`[experiments] OK (${result.manifest.count}건 최신 상태)`);
      return;
    }
    fs.mkdirSync(experimentsDir, { recursive: true });
    fs.writeFileSync(manifestPath, serialized, 'utf8');
    console.log(`[experiments] manifest.json 갱신 완료 (${result.manifest.count}건) -> ${manifestPath}`);
    return;
  }

  if (cmd === 'validate') {
    const result = scanExperiments({ experimentsDir });
    for (const w of result.warnings) console.warn(`[experiments] WARN: ${w}`);
    if (!result.ok) {
      for (const e of result.errors) console.error(`[experiments] ERROR: ${e}`);
      process.exitCode = 1;
      return;
    }
    console.log(`[experiments] VALID (${result.manifest.count}건, 경고 ${result.warnings.length}건)`);
    return;
  }

  if (cmd === 'new') {
    const slug = positionals[1];
    if (!slug) {
      console.error('사용법: node hub/tools/experiments.mjs new <slug> [--title "..."] [--summary "..."] [--category report|prototype|demo|tool|experiment] [--status wip|active|archived] [--tags a,b]');
      process.exitCode = 1;
      return;
    }
    const created = scaffoldExperiment({
      experimentsDir,
      slug,
      title: typeof flags.title === 'string' ? flags.title : '',
      summary: typeof flags.summary === 'string' ? flags.summary : '',
      category: typeof flags.category === 'string' ? flags.category : 'experiment',
      status: typeof flags.status === 'string' ? flags.status : 'wip',
      tags: typeof flags.tags === 'string' ? flags.tags : '',
      author: typeof flags.author === 'string' ? flags.author : 'Hub-Experiments',
      force: flags.force === true,
    });
    console.log(JSON.stringify(created, null, 2));
    return;
  }

  if (cmd === 'list') {
    const result = scanExperiments({ experimentsDir });
    if (!result.ok) {
      for (const e of result.errors) console.error(`[experiments] ERROR: ${e}`);
      process.exitCode = 1;
      return;
    }
    if (flags.json) {
      console.log(JSON.stringify(result.manifest, null, 2));
      return;
    }
    console.log(`PlayHub Experiments (${result.manifest.count}건) — ${result.manifest.devBaseUrl}`);
    for (const item of result.manifest.items) {
      console.log(`- [${item.category}/${item.status}] ${item.slug}: ${item.title} -> ${item.devUrl}`);
    }
    return;
  }

  if (cmd === 'publish') {
    const slug = positionals[1] || '';
    const out = publishExperiments({
      experimentsDir,
      slug,
      bucket: typeof flags.bucket === 'string' ? flags.bucket : (process.env.PLAYHUB_EXPERIMENTS_BUCKET || DEFAULT_GCS_BUCKET),
      prefix: typeof flags.prefix === 'string' ? flags.prefix : (process.env.PLAYHUB_EXPERIMENTS_PREFIX || DEFAULT_GCS_PREFIX),
      dryRun: flags['dry-run'] === true,
    });
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  console.error(`알 수 없는 명령입니다: ${cmd} (지원: sync, new, list, validate, publish)`);
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli();
}
