#!/usr/bin/env node
/**
 * 범용 격리 경로 커밋 분리 검사기 (Node 24, 외부 의존성 0).
 * .github/ci-guards.json의 commitSplit.groups에 정의된 격리 영역(예: 게임 엔진 서브모듈, DB 마이그레이션,
 * 인프라/Terraform, 서드파티 벤더 등)이 일반 앱/플랫폼 코드와 한 커밋에 섞이지 않도록 검증한다.
 * groups가 비어 있으면(일반 단일 앱 저장소) 즉시 통과한다.
 *
 * 사용법:
 *   node tools/ci/check-commit-split.mjs --base <ref> --head <ref> [--config .github/ci-guards.json] [--format text|github|json]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  REPO_ROOT,
  loadCiGuardsConfig,
  matchesAnyGlob,
} from './ci-guards-config.mjs';

/**
 * 커밋 목록 [{ sha, title, parentsCount, files }]을 groups 설정 기준으로 평가한다.
 */
export function evaluateCommitSplit(commits, groups = []) {
  const errors = [];
  const warnings = [];
  const touchedGroups = new Set();
  let checked = 0;

  if (!Array.isArray(groups) || groups.length === 0) {
    return { ok: true, checked: 0, touchedGroups: [], errors: [], warnings: [] };
  }

  for (const c of commits) {
    if (c.parentsCount !== undefined && c.parentsCount !== 1) continue;
    checked += 1;

    const shortSha = String(c.sha || '').slice(0, 10);
    const title = String(c.title || '').split(/\r?\n/)[0];
    const files = c.files || [];

    for (const g of groups) {
      const isoPatterns = g.isolatedPaths || [];
      const compPatterns = g.companionPaths || [];
      let isolatedCount = 0;
      let otherCount = 0;
      const otherSamples = [];

      for (const f of files) {
        if (matchesAnyGlob(f, isoPatterns)) {
          isolatedCount += 1;
        } else if (!matchesAnyGlob(f, compPatterns)) {
          otherCount += 1;
          if (otherSamples.length < 5) otherSamples.push(f);
        }
      }

      if (isolatedCount > 0) {
        touchedGroups.add(g.name);
        if (otherCount > 0) {
          errors.push({
            group: g.name,
            sha: shortSha,
            title,
            otherCount,
            otherSamples,
            message: `[${g.name}] ${shortSha} ${title} — 격리 경로(${g.name})와 일반 파일(${otherCount}개: ${otherSamples.join(', ')})이 한 커밋에 섞여 있습니다. 별도 커밋으로 분리하세요.`,
          });
        } else if (g.recommendedTag && !title.toLowerCase().includes(g.recommendedTag.toLowerCase())) {
          warnings.push({
            group: g.name,
            sha: shortSha,
            title,
            message: `[${g.name}] ${shortSha} ${title} — 커밋 제목에 권장 태그 '${g.recommendedTag}'가 없습니다.`,
          });
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    checked,
    touchedGroups: [...touchedGroups],
    errors,
    warnings,
  };
}

function tryGit(args, cwd = REPO_ROOT) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return null;
  }
}

export function runCommitSplit({
  repoRoot = REPO_ROOT,
  configPath = null,
  base = null,
  head = 'HEAD',
} = {}) {
  const { config } = loadCiGuardsConfig({ repoRoot, configPath });
  const groups = config.commitSplit?.groups || [];
  if (groups.length === 0) {
    return { ok: true, checked: 0, touchedGroups: [], verifyCommands: [], errors: [], warnings: [], skipped: 'no-groups-configured' };
  }
  if (base && /^0+$/.test(base)) {
    return { ok: true, checked: 0, touchedGroups: [], verifyCommands: [], errors: [], warnings: [], skipped: 'new-branch-zero-sha' };
  }

  const baseCandidates = config.branches?.defaultBase || ['main', 'origin/main', 'master', 'origin/master', 'HEAD~10'];
  const baseRef = base || baseCandidates.find((r) => tryGit(['rev-parse', '--verify', '--quiet', r], repoRoot) !== null);
  if (!baseRef) {
    return { ok: true, checked: 0, touchedGroups: [], verifyCommands: [], errors: [], warnings: [], skipped: 'no-base-ref' };
  }

  const logRaw = tryGit(['log', '--no-merges', '--format=%H\t%P\t%s', `${baseRef}..${head}`], repoRoot);
  if (logRaw === null) {
    return { ok: true, checked: 0, touchedGroups: [], verifyCommands: [], errors: [], warnings: [], skipped: `range-unavailable:${baseRef}..${head}` };
  }
  if (!logRaw) {
    return { ok: true, checked: 0, touchedGroups: [], verifyCommands: [], errors: [], warnings: [] };
  }

  const commits = [];
  for (const line of logRaw.split(/\r?\n/).filter(Boolean)) {
    const [sha, parentsStr, ...titleParts] = line.split('\t');
    const parentsCount = parentsStr ? parentsStr.trim().split(/\s+/).filter(Boolean).length : 0;
    const filesRaw = tryGit(['diff-tree', '--no-commit-id', '--name-only', '-r', '--root', sha], repoRoot) || '';
    const files = filesRaw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    commits.push({ sha, parentsCount, title: titleParts.join('\t'), files });
  }

  const evalRes = evaluateCommitSplit(commits, groups);
  const touchedSet = new Set(evalRes.touchedGroups);
  const verifyCommands = [];
  for (const g of groups) {
    if (!touchedSet.has(g.name) || !g.optionalVerifyCommand) continue;
    const { whenExists, command } = g.optionalVerifyCommand;
    if (!command) continue;
    if (!whenExists || fs.existsSync(path.join(repoRoot, whenExists))) {
      verifyCommands.push({ group: g.name, command });
    }
  }

  return { ...evalRes, verifyCommands };
}

function parseArgs(argv) {
  const opts = { base: null, head: 'HEAD', configPath: null, format: 'text' };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--base') opts.base = argv[++i];
    else if (a === '--head') opts.head = argv[++i] || 'HEAD';
    else if (a === '--config') opts.configPath = argv[++i];
    else if (a === '--format') opts.format = argv[++i] || 'text';
  }
  return opts;
}

const isCli = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isCli) {
  const opts = parseArgs(process.argv.slice(2));
  const res = runCommitSplit(opts);
  if (opts.format === 'json') {
    console.log(JSON.stringify(res, null, 2));
  } else if (opts.format === 'github') {
    for (const w of res.warnings) console.log(`::warning::${w.message}`);
    for (const e of res.errors) console.log(`::error::${e.message}`);
    console.log(
      `[commit-split] ${res.ok ? 'PASS' : 'FAIL'} (checked=${res.checked} commits, touched=${res.touchedGroups.join(',') || 'none'}, errors=${res.errors.length}, warnings=${res.warnings.length})`
    );
  } else {
    for (const w of res.warnings) console.log(`WARN  ${w.message}`);
    for (const e of res.errors) console.error(`FAIL  ${e.message}`);
    console.log(
      `[commit-split] ${res.ok ? 'PASS' : 'FAIL'} (checked=${res.checked} commits, touched=${res.touchedGroups.join(',') || 'none'}, errors=${res.errors.length}, warnings=${res.warnings.length})`
    );
  }
  process.exit(res.ok ? 0 : 1);
}
