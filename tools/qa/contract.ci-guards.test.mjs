import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  UNIVERSAL_DEFAULTS,
  loadCiGuardsConfig,
  matchesRule,
} from '../ci/ci-guards-config.mjs';
import {
  checkCrossFileWarnings,
  checkFileAddedLines,
  parseUnifiedDiff,
} from '../ci/check-code-rules.mjs';
import { evaluateCommitSplit } from '../ci/check-commit-split.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const WORKFLOWS_DIR = path.join(REPO_ROOT, '.github', 'workflows');

const GENERIC_WORKFLOWS = [
  'do-not-merge.yml',
  'pr-hygiene.yml',
  'commit-split.yml',
  'context-docs-guard.yml',
  'code-rules.yml',
  'pr-auto-label.yml',
];

const GENERIC_SCRIPTS = [
  'tools/ci/ci-guards-config.mjs',
  'tools/ci/check-code-rules.mjs',
  'tools/ci/check-commit-split.mjs',
];

test('TC-CI-1: Generic workflows & tools/ci scripts are project-agnostic, use ubuntu-latest, and isolate project rules in .github/ci-guards.json', () => {
  assert.ok(fs.existsSync(path.join(REPO_ROOT, '.github', 'ci-guards.json')));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, '.github', 'pull_request_template.md')));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, '.github', 'CODEOWNERS')));

  const forbiddenProjectCoupling =
    /alex-kang|devops-tiny-scale-set|devops-plain-scale-set|github\.krafton\.com|DEVOPS_GITHUB_TOKEN|OVDR_UE_BOT_SLACK_TOKEN|restore-data\.mjs|sanitize-snapshot\.mjs|sync-skills\.mjs|engine-ssot\.mjs|owners\.json|godot-engine|(?:^|[\s'"`])(?:hub|forge|games)\//m;

  for (const wf of GENERIC_WORKFLOWS) {
    const full = path.join(WORKFLOWS_DIR, wf);
    assert.ok(fs.existsSync(full), `Missing workflow: .github/workflows/${wf}`);
    const content = fs.readFileSync(full, 'utf8');
    assert.ok(!content.startsWith('\uFEFF'), `${wf} must not have UTF-8 BOM`);
    assert.match(content, /^name:\s+\S+/m, `${wf} must define name`);
    assert.match(content, /^permissions:/m, `${wf} must define explicit permissions`);
    assert.match(content, /runs-on:\s+ubuntu-latest/, `${wf} must run on ubuntu-latest`);
    assert.doesNotMatch(content, forbiddenProjectCoupling, `${wf} must stay project-neutral (put project rules in .github/ci-guards.json)`);
  }

  for (const rel of GENERIC_SCRIPTS) {
    const full = path.join(REPO_ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing script: ${rel}`);
    const content = fs.readFileSync(full, 'utf8');
    assert.ok(!content.startsWith('\uFEFF'), `${rel} must not have UTF-8 BOM`);
    assert.doesNotMatch(content, forbiddenProjectCoupling, `${rel} must stay project-neutral`);
  }
});

test('TC-CI-2: Universal fallback mode works without .github/ci-guards.json for any standard SW repository', () => {
  const { config, usingDefaults } = loadCiGuardsConfig({
    repoRoot: REPO_ROOT,
    configPath: '.github/nonexistent-ci-guards.json',
  });
  assert.equal(usingDefaults, true);
  assert.deepEqual(config.branches.blockedBase, []);
  assert.equal(config.branches.trunk, 'main');
  assert.deepEqual(config.commitSplit.groups, []);

  // Conventional Commits & standard ticket/tag titles both pass default title regex
  const titleRe = new RegExp(UNIVERSAL_DEFAULTS.prTitle.pattern);
  assert.equal(titleRe.test('feat(auth): add OAuth2 PKCE login'), true);
  assert.equal(titleRe.test('fix!: handle null response body'), true);
  assert.equal(titleRe.test('[PROJ-42] fix: resolve race condition'), true);
  assert.equal(titleRe.test('random untagged title'), false);

  // Generic commit split passes cleanly when no groups are configured
  const splitRes = evaluateCommitSplit(
    [{ sha: 'abc1234567', parentsCount: 1, title: 'feat: initial commit', files: ['src/index.ts'] }],
    config.commitSplit.groups
  );
  assert.equal(splitRes.ok, true);
});

test('TC-CI-3: GoDotProjects .github/ci-guards.json accurately classifies 5 product domains and 5 cross-cutting roles', () => {
  const { config, usingDefaults } = loadCiGuardsConfig({ repoRoot: REPO_ROOT });
  assert.equal(usingDefaults, false);

  const domains = config.autoLabel.domains;
  const roles = config.autoLabel.roles;
  const domainLabels = domains.map((d) => d.label);
  const roleLabels = roles.map((r) => r.label);

  assert.deepEqual(domainLabels, [
    'domain:hub',
    'domain:forge',
    'domain:godot-engine',
    'domain:web-game',
    'domain:godot-game',
  ]);
  assert.deepEqual(roleLabels, [
    'role:devops',
    'role:serverops',
    'role:ai-tools',
    'role:qa',
    'role:context-docs',
  ]);

  const classify = (file) => ({
    domains: domains.filter((r) => matchesRule(file, r)).map((r) => r.label),
    roles: roles.filter((r) => matchesRule(file, r)).map((r) => r.label),
  });

  // 1. Hub platform + ServerOps
  assert.deepEqual(classify('hub/tools/restore-data.mjs'), {
    domains: ['domain:hub'],
    roles: ['role:serverops'],
  });
  // 2. Forge platform (non-template) + AI tools
  assert.deepEqual(classify('forge/Tools/tripo-pipeline/worker.cjs'), {
    domains: ['domain:forge'],
    roles: ['role:ai-tools'],
  });
  // 3. Godot Engine submodule
  assert.deepEqual(classify('godot-engine'), {
    domains: ['domain:godot-engine'],
    roles: [],
  });
  // 4. Web-based game (NOT Godot-exported forge-*)
  assert.deepEqual(classify('games/brawl-stars/Web/main.js'), {
    domains: ['domain:web-game'],
    roles: [],
  });
  // 5. Godot-based game (Forge template & forge-* exported game must classify as godot-game, NOT web-game or forge)
  assert.deepEqual(classify('forge/Templates/ftl/project.godot'), {
    domains: ['domain:godot-game'],
    roles: [],
  });
  assert.deepEqual(classify('games/forge-ftl/Web/index.html'), {
    domains: ['domain:godot-game'],
    roles: [],
  });
  // 6. DevOps + ServerOps (Cloud Run deployment)
  assert.deepEqual(classify('deploy/cloudrun/hub/Dockerfile'), {
    domains: [],
    roles: ['role:devops', 'role:serverops'],
  });
  // 7. AI Tools + Context Docs
  assert.deepEqual(classify('.agents/skills/write-commit/SKILL.md'), {
    domains: [],
    roles: ['role:ai-tools', 'role:context-docs'],
  });
});

test('TC-CI-4: check-code-rules detects CR001-CR006 & configured CW001 paired files cleanly', () => {
  const { config } = loadCiGuardsConfig({ repoRoot: REPO_ROOT });
  const ruleCfg = config.codeRules;

  // CR001: conflict markers
  const cr1 = checkFileAddedLines('src/demo.mjs', [
    { line: 10, text: '<'.repeat(7) + ' HEAD' },
    { line: 11, text: '='.repeat(7) },
    { line: 12, text: '>'.repeat(7) + ' feature' },
  ], ruleCfg);
  assert.equal(cr1.filter((e) => e.rule === 'CR001').length, 3);

  // CR002: hardcoded secrets (dynamically constructed to avoid self-match)
  const fakePat = 'ghp' + '_' + 'A'.repeat(36);
  const fakePem = '-----BEGIN ' + 'PRIVATE KEY-----';
  const cr2 = checkFileAddedLines('src/auth.mjs', [
    { line: 3, text: `const token = "${fakePat}";` },
    { line: 4, text: fakePem },
  ], ruleCfg);
  assert.equal(cr2.filter((e) => e.rule === 'CR002').length, 2);
  assert.equal(checkFileAddedLines('src/auth.test.mjs', [{ line: 3, text: fakePat }], ruleCfg).length, 0);

  // CR003: Xcode xcconfig unescaped URL
  assert.equal(
    checkFileAddedLines('ios/Config/Prod.xcconfig', [{ line: 5, text: 'API_URL = https://api.example.com' }], ruleCfg)
      .filter((e) => e.rule === 'CR003').length,
    1
  );
  assert.equal(
    checkFileAddedLines('ios/Config/Prod.xcconfig', [{ line: 5, text: 'API_URL = https:/$()/api.example.com' }], ruleCfg).length,
    0
  );

  // CR004: configured localhostCheckGlobs catches hardcoded localhost in web bundles
  assert.equal(
    checkFileAddedLines('games/demo-game/Web/app.js', [{ line: 12, text: 'fetch("http://127.0.0.1:18130/api");' }], ruleCfg)
      .filter((e) => e.rule === 'CR004').length,
    1
  );
  // Without localhostCheckGlobs configured (generic default), CR004 stays silent
  assert.equal(
    checkFileAddedLines('games/demo-game/Web/app.js', [{ line: 12, text: 'fetch("http://127.0.0.1:18130/api");' }], {}).length,
    0
  );

  // CR005: #pragma once in C++ implementation file
  assert.equal(
    checkFileAddedLines('native/src/demo.cpp', [{ line: 1, text: '#pragma once' }], ruleCfg)
      .filter((e) => e.rule === 'CR005').length,
    1
  );
  assert.equal(checkFileAddedLines('native/src/demo.h', [{ line: 1, text: '#pragma once' }], ruleCfg).length, 0);

  // CR006: UTF-8 BOM
  assert.equal(
    checkFileAddedLines('.github/workflows/sample.yml', [{ line: 1, text: '\uFEFFname: sample' }], ruleCfg)
      .filter((e) => e.rule === 'CR006').length,
    1
  );

  // CW001: configured pairedFiles warnings
  assert.equal(checkCrossFileWarnings(['hub/tools/restore-data.mjs'], ruleCfg).length, 1);
  assert.equal(checkCrossFileWarnings(['hub/tools/restore-data.mjs', 'hub/tools/sanitize-snapshot.mjs'], ruleCfg).length, 0);
  assert.equal(checkCrossFileWarnings(['games/catalog.json'], ruleCfg).length, 1);
  assert.equal(checkCrossFileWarnings(['games/catalog.json', 'games/manifest.json'], ruleCfg).length, 0);

  // parseUnifiedDiff
  const parsed = parseUnifiedDiff(
    ['diff --git a/src/a.mjs b/src/a.mjs', '--- a/src/a.mjs', '+++ b/src/a.mjs', '@@ -4,0 +5,2 @@', '+const x = 1;', '+const y = 2;'].join('\n')
  );
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0].added, [{ line: 5, text: 'const x = 1;' }, { line: 6, text: 'const y = 2;' }]);
});

test('TC-CI-5: evaluateCommitSplit works both for GoDotProjects godot-engine and generic SW monorepo groups', () => {
  const { config } = loadCiGuardsConfig({ repoRoot: REPO_ROOT });
  const groups = config.commitSplit.groups;

  // GoDotProjects: clean godot-engine + SSOT companion passes
  const clean = evaluateCommitSplit(
    [
      {
        sha: '1111111111',
        parentsCount: 1,
        title: '[GD-Core] chore: godot-engine 서브모듈 포인터 갱신',
        files: ['godot-engine', 'tools/engine/engine-ssot.json', 'tools/aos/godot-android.lock.json'],
      },
      {
        sha: '2222222222',
        parentsCount: 2,
        title: 'Merge branch feature into PlayHub-Platform',
        files: ['godot-engine', 'hub/server/app.mjs'],
      },
    ],
    groups
  );
  assert.equal(clean.ok, true);
  assert.deepEqual(clean.touchedGroups, ['godot-engine']);
  assert.equal(clean.warnings.length, 0);

  // GoDotProjects: mixed godot-engine + hub fails
  const mixed = evaluateCommitSplit(
    [
      {
        sha: '3333333333',
        parentsCount: 1,
        title: '[GD-Core][Hub] chore: 엔진과 허브 동시 수정',
        files: ['godot-engine', 'hub/server/app.mjs'],
      },
    ],
    groups
  );
  assert.equal(mixed.ok, false);
  assert.equal(mixed.errors.length, 1);

  // Generic SW monorepo example (infra/terraform separated from app code)
  const genericGroups = [
    {
      name: 'infra',
      isolatedPaths: ['infra/**'],
      companionPaths: ['docs/infra/**'],
      recommendedTag: 'infra',
    },
  ];
  const genericMixed = evaluateCommitSplit(
    [
      {
        sha: '4444444444',
        parentsCount: 1,
        title: 'chore(infra): update VPC and app route',
        files: ['infra/main.tf', 'src/server.ts'],
      },
    ],
    genericGroups
  );
  assert.equal(genericMixed.ok, false);
  assert.equal(genericMixed.errors[0].group, 'infra');
});
