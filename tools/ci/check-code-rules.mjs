#!/usr/bin/env node
/**
 * 범용 diff 기반 정적 코드 규칙 검사기 (Node 24, 외부 의존성 0).
 * diff에서 '새로 추가된 줄'만 검사해 기존 레거시 코드를 건드리지 않고 신규 규칙 위반만 차단한다.
 * 프로젝트 고유 경로·짝파일 규칙은 .github/ci-guards.json에서 로드하며,
 * 설정 파일이 없는 일반 SW 저장소에서도 범용 규칙(CR001·CR002·CR003·CR005·CR006)으로 즉시 동작한다.
 *
 * 사용법:
 *   node tools/ci/check-code-rules.mjs --base HEAD^1 --head HEAD [--config .github/ci-guards.json] [--format text|github|json]
 *   node tools/ci/check-code-rules.mjs --branch [--base <ref>] [--format text|github|json]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  REPO_ROOT,
  loadCiGuardsConfig,
  matchesAnyGlob,
  normalizePath,
} from './ci-guards-config.mjs';

const TEST_OR_DOC_RE = /(?:^docs\/|\/tests?\/|\/Tests\/|\/fixtures\/|\.test\.(?:mjs|cjs|js|ts)$|\.spec\.(?:mjs|cjs|js|ts)$|\.md$)/i;
const CPP_SOURCE_RE = /\.(?:cpp|cc|cxx|mm)$/i;
const BOM_FORBIDDEN_RE = /\.(?:mjs|cjs|js|ts|tsx|jsx|json|yml|yaml|sh|py|gd|rs|go|java|kt|swift)$/i;

const CONFLICT_START = '<'.repeat(7) + ' ';
const CONFLICT_END = '>'.repeat(7) + ' ';
const CONFLICT_MID = '='.repeat(7);

const SECRET_PATTERNS = [
  { name: 'Private Key Block', re: new RegExp('-----BEGIN ' + '(?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----') },
  { name: 'GitHub Classic PAT', re: new RegExp('\\b' + 'ghp' + '_[A-Za-z0-9]{36}\\b') },
  { name: 'GitHub Fine-Grained PAT', re: new RegExp('\\b' + 'github_pat' + '_[A-Za-z0-9_]{20,}\\b') },
  { name: 'Slack Token', re: new RegExp('\\b' + 'xox[baprs]' + '-[A-Za-z0-9-]{10,}\\b') },
  { name: 'AWS Access Key ID', re: new RegExp('\\b' + 'AKIA' + '[0-9A-Z]{16}\\b') },
  { name: 'Google API Key', re: new RegExp('\\b' + 'AIza' + 'Sy[0-9A-Za-z_-]{33}\\b') },
];

function shouldSkipPath(filePath, skipDirs) {
  const rel = normalizePath(filePath);
  return (skipDirs || []).some((pfx) => {
    const normPfx = normalizePath(pfx);
    return rel === normPfx || rel.startsWith(normPfx);
  });
}

/**
 * unified=0 git diff 출력을 파일별 추가 줄 목록 [{ file, added: [{ line, text }] }]로 파싱한다.
 */
export function parseUnifiedDiff(diffText) {
  const files = [];
  let curFile = null;
  let curLine = 0;

  for (const rawLine of String(diffText || '').split(/\r?\n/)) {
    if (rawLine.startsWith('+++ b/')) {
      const file = normalizePath(rawLine.slice(6));
      curFile = { file, added: [] };
      files.push(curFile);
      continue;
    }
    if (rawLine.startsWith('+++ /dev/null')) {
      curFile = null;
      continue;
    }
    if (!curFile) continue;

    const hunk = rawLine.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      curLine = Number(hunk[1]);
      continue;
    }
    if (rawLine.startsWith('+') && !rawLine.startsWith('+++')) {
      curFile.added.push({ line: curLine, text: rawLine.slice(1) });
      curLine += 1;
    } else if (!rawLine.startsWith('-') && !rawLine.startsWith('\\')) {
      curLine += 1;
    }
  }
  return files;
}

/**
 * 단일 파일의 추가된 줄들에 대해 CR001~CR006 규칙을 검사한다.
 */
export function checkFileAddedLines(filePath, addedLines, ruleConfig = {}) {
  const file = normalizePath(filePath);
  const errors = [];
  if (shouldSkipPath(file, ruleConfig.skipDirs)) return errors;

  const isTestOrDoc = TEST_OR_DOC_RE.test(file);
  const isXcconfig = /\.xcconfig$/i.test(file);
  const isCppSrc = CPP_SOURCE_RE.test(file);
  const isBomChecked = BOM_FORBIDDEN_RE.test(file);
  const checkLocalhost = matchesAnyGlob(file, ruleConfig.localhostCheckGlobs || []);

  for (const { line, text } of addedLines) {
    // CR006: UTF-8 BOM on line 1 of code/config/YAML/JSON
    if (line === 1 && isBomChecked && text.startsWith('\uFEFF')) {
      errors.push({
        rule: 'CR006',
        severity: 'error',
        file,
        line,
        message: 'UTF-8 BOM(\\uFEFF)이 파일 첫 바이트에 포함되었습니다. UTF-8(BOM 없음)으로 저장하세요.',
      });
    }

    // CR001: Git merge conflict markers
    if (!isTestOrDoc) {
      if (
        text.startsWith(CONFLICT_START) ||
        text.startsWith(CONFLICT_END) ||
        (!/\.md$/i.test(file) && text.trim() === CONFLICT_MID)
      ) {
        errors.push({
          rule: 'CR001',
          severity: 'error',
          file,
          line,
          message: 'Git 머지 충돌 마커가 남아 있습니다. 충돌을 완전히 해소한 뒤 커밋하세요.',
        });
      }
    }

    // CR002: Hardcoded secrets / tokens / private keys
    if (!isTestOrDoc) {
      for (const pat of SECRET_PATTERNS) {
        if (pat.re.test(text)) {
          errors.push({
            rule: 'CR002',
            severity: 'error',
            file,
            line,
            message: `민감 정보(${pat.name})가 코드에 직접 포함되었습니다. 환경변수/시크릿 저장소를 사용하세요.`,
          });
        }
      }
    }

    // CR003: Xcode .xcconfig unescaped URL scheme ('//' starts a comment in xcconfig)
    if (isXcconfig) {
      const trimmed = text.trim();
      if (trimmed && !trimmed.startsWith('//') && !trimmed.startsWith('#include')) {
        const eqIdx = text.indexOf('=');
        if (eqIdx >= 0) {
          const val = text.slice(eqIdx + 1);
          const m = val.match(/\b(?:https?|wss?):\/\//i);
          if (m) {
            errors.push({
              rule: 'CR003',
              severity: 'error',
              file,
              line,
              message: `Xcode .xcconfig에서 '${m[0]}'는 주석으로 잘립니다. 'https:/$()/' 형태로 이스케이프하세요.`,
            });
          }
        }
      }
    }

    // CR004: Hardcoded localhost URLs inside configured deployable web/client bundles
    if (checkLocalhost && !/^\s*(?:\/\/|\/\*|\*)/.test(text)) {
      if (/https?:\/\/(?:127\.0\.0\.1|localhost):\d+/i.test(text)) {
        errors.push({
          rule: 'CR004',
          severity: 'error',
          file,
          line,
          message: '배포 번들 경로에 로컬호스트 절대 URL이 하드코딩되었습니다. 상대 경로 또는 런타임 설정을 사용하세요.',
        });
      }
    }

    // CR005: '#pragma once' inside C/C++/ObjC++ implementation files (Clang error)
    if (isCppSrc && /^\s*#\s*pragma\s+once\b/.test(text)) {
      errors.push({
        rule: 'CR005',
        severity: 'error',
        file,
        line,
        message: 'C/C++ 소스 파일(.cpp/.cc/.cxx/.mm)의 #pragma once는 Clang 빌드에서 오류를 유발합니다. 제거하세요.',
      });
    }
  }

  return errors;
}

/**
 * 설정된 pairedFiles 목록에 대해 짝파일 동시 갱신 경고(CW001)를 검사한다.
 */
export function checkCrossFileWarnings(changedFiles, ruleConfig = {}) {
  const set = new Set(changedFiles.map(normalizePath));
  const warnings = [];
  for (const pair of ruleConfig.pairedFiles || []) {
    const group = (pair.files || []).map(normalizePath);
    if (group.length < 2) continue;
    const touched = group.filter((f) => set.has(f));
    const missing = group.filter((f) => !set.has(f));
    if (touched.length > 0 && missing.length > 0) {
      warnings.push({
        rule: 'CW001',
        severity: 'warning',
        file: touched[0],
        line: 1,
        message: `${touched.join(', ')} 변경 시 짝파일(${missing.join(', ')}) 미변경 — ${pair.reason || '함께 갱신 여부를 확인하세요.'}`,
      });
    }
  }
  return warnings;
}

function tryGit(args, cwd = REPO_ROOT) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return null;
  }
}

export function runCodeRules({
  repoRoot = REPO_ROOT,
  configPath = null,
  base = null,
  head = null,
  branchMode = false,
} = {}) {
  const { config } = loadCiGuardsConfig({ repoRoot, configPath });
  const ruleCfg = config.codeRules || {};
  const baseCandidates = config.branches?.defaultBase || ['main', 'origin/main', 'master', 'origin/master', 'HEAD~1'];

  let diffText = '';
  let resolvedBase = base;
  const resolvedHead = head || 'HEAD';

  if (branchMode || (!base && !head)) {
    const baseRef =
      base ||
      baseCandidates.find((r) => tryGit(['rev-parse', '--verify', '--quiet', r], repoRoot) !== null);
    const mb = baseRef ? (tryGit(['merge-base', baseRef, 'HEAD'], repoRoot) || '').trim() : '';
    resolvedBase = mb || baseRef || 'HEAD';
    diffText = tryGit(['diff', '--unified=0', '--no-color', resolvedBase], repoRoot) || '';

    const untrackedRaw = tryGit(['ls-files', '--others', '--exclude-standard'], repoRoot) || '';
    const parsed = parseUnifiedDiff(diffText);
    for (const relRaw of untrackedRaw.split(/\r?\n/).filter(Boolean)) {
      const rel = normalizePath(relRaw);
      if (shouldSkipPath(rel, ruleCfg.skipDirs)) continue;
      const abs = path.join(repoRoot, rel);
      try {
        const st = fs.statSync(abs);
        if (!st.isFile() || st.size > 2 * 1024 * 1024) continue;
        const buf = fs.readFileSync(abs);
        if (buf.includes(0)) continue;
        const lines = buf.toString('utf8').split(/\r?\n/).map((text, idx) => ({ line: idx + 1, text }));
        parsed.push({ file: rel, added: lines });
      } catch {
        // skip unreadable
      }
    }
    const errors = parsed.flatMap((f) => checkFileAddedLines(f.file, f.added, ruleCfg));
    const warnings = checkCrossFileWarnings(parsed.map((f) => f.file), ruleCfg);
    return {
      ok: errors.length === 0,
      mode: 'branch',
      base: resolvedBase,
      head: 'WORKTREE',
      filesChecked: parsed.length,
      errors,
      warnings,
    };
  }

  const mb = (tryGit(['merge-base', resolvedBase, resolvedHead], repoRoot) || '').trim();
  const rangeStart = mb || resolvedBase;
  diffText = tryGit(['diff', '--unified=0', '--no-color', `${rangeStart}..${resolvedHead}`], repoRoot);
  if (diffText === null) {
    throw new Error(`git diff failed for range ${rangeStart}..${resolvedHead}`);
  }
  const parsed = parseUnifiedDiff(diffText);
  const errors = parsed.flatMap((f) => checkFileAddedLines(f.file, f.added, ruleCfg));
  const warnings = checkCrossFileWarnings(parsed.map((f) => f.file), ruleCfg);
  return {
    ok: errors.length === 0,
    mode: 'range',
    base: rangeStart,
    head: resolvedHead,
    filesChecked: parsed.length,
    errors,
    warnings,
  };
}

function parseArgs(argv) {
  const opts = { base: null, head: null, configPath: null, branchMode: false, format: 'text' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--base') opts.base = argv[++i];
    else if (a === '--head') opts.head = argv[++i];
    else if (a === '--config') opts.configPath = argv[++i];
    else if (a === '--branch') opts.branchMode = true;
    else if (a === '--format') opts.format = argv[++i] || 'text';
  }
  return opts;
}

const isCli = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isCli) {
  const opts = parseArgs(process.argv.slice(2));
  const res = runCodeRules(opts);
  if (opts.format === 'json') {
    console.log(JSON.stringify(res, null, 2));
  } else if (opts.format === 'github') {
    for (const w of res.warnings) {
      console.log(`::warning file=${w.file},line=${w.line}::[${w.rule}] ${w.message}`);
    }
    for (const e of res.errors) {
      console.log(`::error file=${e.file},line=${e.line}::[${e.rule}] ${e.message}`);
    }
    console.log(
      `[code-rules] ${res.ok ? 'PASS' : 'FAIL'} (checked=${res.filesChecked} files, errors=${res.errors.length}, warnings=${res.warnings.length})`
    );
  } else {
    for (const w of res.warnings) {
      console.log(`WARN  ${w.file}:${w.line} [${w.rule}] ${w.message}`);
    }
    for (const e of res.errors) {
      console.error(`FAIL  ${e.file}:${e.line} [${e.rule}] ${e.message}`);
    }
    console.log(
      `[code-rules] ${res.ok ? 'PASS' : 'FAIL'} (mode=${res.mode}, checked=${res.filesChecked} files, errors=${res.errors.length}, warnings=${res.warnings.length})`
    );
  }
  process.exit(res.ok ? 0 : 1);
}
