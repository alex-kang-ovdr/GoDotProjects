#!/usr/bin/env node
/**
 * 범용 CI 가드 설정 로더 (Node 24, 외부 의존성 0).
 * .github/ci-guards.json이 있으면 로드하고, 없는 일반 SW 프로젝트에서도
 * 안전한 표준 기본값(Conventional Commits, main/master, 충돌 마커·시크릿·BOM·C++ 규칙 등)으로 동작한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_CONFIG_REL = '.github/ci-guards.json';

export const UNIVERSAL_DEFAULTS = Object.freeze({
  schemaVersion: 1,
  project: 'generic-software-repo',
  branches: {
    defaultBase: ['main', 'origin/main', 'master', 'origin/master', 'HEAD~1'],
    trunk: 'main',
    blockedBase: [],
    allowBlockedLabel: 'allow-protected-target',
  },
  prTitle: {
    pattern:
      '^(?:(?:feat|fix|docs|refactor|chore|ci|test|perf|build|style|revert)(?:\\([a-zA-Z0-9_./-]+\\))?!?|\\[(?:[A-Z]{2,10}-[0-9]+|[A-Za-z][A-Za-z0-9_-]{1,20})\\](?:\\s*(?:\\[[A-Za-z0-9_-]+\\]))*(?:\\s+(?:feat|fix|docs|refactor|chore|ci|test|perf|build):)?):?\\s+\\S+',
    hint: 'Conventional Commits (`feat(scope): 요약`, `fix: 요약`) 또는 `[태그]/[티켓-123] 요약` 형식',
  },
  contextDocs: {
    approvers: [],
    protectedPaths: [
      'AGENTS.md',
      '**/AGENTS.md',
      'CLAUDE.md',
      '**/CLAUDE.md',
      'GEMINI.md',
      '**/GEMINI.md',
      '.agents/skills/**',
      '.claude/skills/**',
      '.claude/rules/**',
      '.github/ci-guards.json',
      '.github/workflows/**',
    ],
    ssotPointers: [],
    optionalVerifyCommands: [],
  },
  codeRules: {
    skipDirs: ['node_modules/', 'dist/', 'build/', 'vendor/', 'third_party/', '.venv/', 'artifacts/', 'references/'],
    localhostCheckGlobs: [],
    pairedFiles: [],
  },
  commitSplit: {
    groups: [],
  },
  autoLabel: {
    domains: [],
    roles: [
      {
        label: 'role:devops',
        color: '0052cc',
        description: 'DevOps · CI/CD · 배포 설정',
        include: ['.github/**', 'tools/ci/**', 'deploy/**', '**/Dockerfile*'],
      },
      {
        label: 'role:qa',
        color: 'c2e0c6',
        description: '자동화 테스트 · QA',
        include: ['**/*.test.mjs', '**/*.test.cjs', '**/*.test.js', '**/*.test.ts', '**/*.spec.ts', 'tests/**'],
      },
      {
        label: 'role:context-docs',
        color: 'e99695',
        description: '에이전트 규칙 · 컨텍스트 문서',
        include: ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.agents/skills/**', '.claude/skills/**'],
      },
    ],
    sizes: [
      { label: 'size/XS', max: 20, color: 'c2e0c6' },
      { label: 'size/S', max: 100, color: '70d6ff' },
      { label: 'size/M', max: 400, color: 'fbca04' },
      { label: 'size/L', max: 1200, color: 'f97316' },
      { label: 'size/XL', max: null, color: 'd93f0b' },
    ],
  },
});

export function normalizePath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * 경량 glob('*', '**', '?')을 정규식으로 컴파일한다.
 */
export function globToRegExp(pattern) {
  const norm = normalizePath(pattern);
  const special = /[.+^${}()|[\]\\]/g;
  const escaped = norm
    .replace(special, (c) => `\\${c}`)
    .replace(/\*\*\//g, '\u0001')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/\u0001/g, '(?:.*/)?')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${escaped}$`);
}

export function matchesAnyGlob(filePath, patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return false;
  const norm = normalizePath(filePath);
  return patterns.some((g) => globToRegExp(g).test(norm));
}

export function matchesRule(filePath, rule) {
  if (!rule) return false;
  const inc = rule.include || [];
  const exc = rule.exclude || [];
  return matchesAnyGlob(filePath, inc) && !matchesAnyGlob(filePath, exc);
}

function deepMerge(base, override) {
  if (!override || typeof override !== 'object' || Array.isArray(override)) {
    return override === undefined ? base : override;
  }
  const out = { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = deepMerge(base[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function loadCiGuardsConfig({ repoRoot = REPO_ROOT, configPath = null } = {}) {
  const abs = configPath
    ? path.resolve(repoRoot, configPath)
    : path.join(repoRoot, DEFAULT_CONFIG_REL);

  if (!fs.existsSync(abs)) {
    return { config: structuredClone(UNIVERSAL_DEFAULTS), configPath: null, usingDefaults: true };
  }
  const raw = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  const parsed = JSON.parse(raw);
  return {
    config: deepMerge(structuredClone(UNIVERSAL_DEFAULTS), parsed),
    configPath: abs,
    usingDefaults: false,
  };
}
