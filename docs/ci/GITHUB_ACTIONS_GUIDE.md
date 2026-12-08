# 범용 GitHub Actions 가드 가이드 (Config-Driven · GoDotProjects 적용본)

`sbx/client-monorepo` (`Master-Mono`)에서 실전 검증된 PR 가드·정적 코드 규칙·격리 커밋 분리·컨텍스트 보호 워크플로우를 **100% 프로젝트 중립 엔진 + 단일 설정 파일(`.github/ci-guards.json`)** 구조로 분리해 구현했습니다.

> - **일반 SW 프로젝트 재사용**: `.github/workflows/*.yml` 6종과 `tools/ci/*.mjs` 3종을 그대로 복사하면 **설정 파일 없이도** 범용 기본값(Conventional Commits, `main`/`master`, 충돌 마커·시크릿·BOM·C++ 규칙, `size/*`, `do-not-merge`, GitHub.com & GHE 호환)으로 즉시 동작합니다.
> - **프로젝트 맞춤화**: `.github/ci-guards.json` 1개 파일만 수정해 도메인·역할 분류, 트렁크 정책, 짝파일 경고, 격리 커밋 그룹을 선언합니다.

---

## 1. GoDotProjects 2축 저장소 분류 (`.github/ci-guards.json`)

### 축 A — 5대 제품/도메인 (`domain:*`)
| 라벨 | 도메인 | 주요 경로 |
|---|---|---|
| `domain:hub` | 게임 플레이용 허브 플랫폼 | `hub/**`, `store/**`, `android/**`, `ios/**`, `contracts/**`, `native/**`, `tools/{aos,ios,desktop}/**` |
| `domain:forge` | 게임 제작용 포지 플랫폼 | `forge/**` (`forge/Templates/**` 제외), `godot-sdk/**`, `tools/forge/**`, `tools/ugc-shared/**` |
| `domain:godot-engine` | 고도 게임 엔진 | `godot-engine`, `.gitmodules`, `tools/engine/**`, `tools/{forge,aos,desktop}/custom/web_*.py`, `godot-*.lock.json`, `ISMProfile/**` |
| `domain:web-game` | 웹 기반 게임 | `games/**` (`games/forge-*/**` 제외), `tools/local-games/**` |
| `domain:godot-game` | 고도 기반 게임 | `forge/Templates/**`, `games/forge-*/**`, `**/project.godot`, `**/*.tscn`, `**/*.tres` |

### 축 B — 횡단 역할/기능 (`role:*`)
| 라벨 | 역할 | 주요 경로 |
|---|---|---|
| `role:devops` | DevOps · CI/CD · 워크트리·빌드·배포 | `.github/**`, `tools/ci/**`, `tools/devops/**`, `tools/build*/**`, `tools/worktree-ownership/**`, `deploy/**` |
| `role:serverops` | ServerOps · 서버 운영·스냅샷·데디·클라우드 | `hub/tools/{restore-data,sanitize-snapshot}.mjs`, `hub/server/{admin-console,runtime-config,version-compat}.mjs`, `forge/Tools/dedicated-server/**`, `deploy/{cloudrun,vm,cloudflare}/**` |
| `role:ai-tools` | AI 생성 도구 · 에이전트 · 컨버터 · GamerQA | `tools/Gamer/**`, `tools/{Unity,Roblox}Converter/**`, `tools/agent-skills/**`, `.agents/**`, `.claude/**`, `forge/Tools/{tripo,shorts}-pipeline/**` |
| `role:qa` | QA 자동화 · 테스트 카탈로그 | `tools/qa/**`, `**/*.test.{mjs,cjs,js}` |
| `role:context-docs` | 에이전트 규칙·스킬·컨텍스트 SSOT | `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.agents/skills/**`, `.claude/skills/**` |

---

## 2. 워크플로우 구성 (전부 무료 `ubuntu-latest` + `GITHUB_TOKEN`)

| 워크플로우 | 역할 | 설정 키 (`.github/ci-guards.json`) |
|---|---|---|
| `.github/workflows/do-not-merge.yml` | `do not merge`/`wip` 라벨·`[WIP]`/`[DNM]` 제목 시 머지 차단 (`workflow_dispatch` 전수 갱신) | 불필요 (100% 무설정 범용) |
| `.github/workflows/pr-hygiene.yml` | PR 제목 규칙, 트렁크 타깃 보호, `Backward Compatibility` 체크, 선행 `Dependency` PR 병합 검증 (GitHub.com·GHE 자동 대응) | `prTitle`, `branches` |
| `.github/workflows/commit-split.yml` | 격리 영역(엔진 서브모듈·인프라·마이그레이션 등) 커밋 분리 검증 + 해당 그룹 변경 시 선택 검증 명령 실행 | `commitSplit.groups` |
| `.github/workflows/context-docs-guard.yml` | 보호 규칙·스킬·CI 문서 변경 시 승인자(`approvers` + `vars.CONTEXT_DOCS_APPROVERS`) 게이트 + 선택 SSOT 무결성 검증 | `contextDocs` |
| `.github/workflows/code-rules.yml` | diff **추가된 줄만** 정적 검사 (`CR001` 충돌 마커, `CR002` 시크릿, `CR003` `.xcconfig` URL, `CR004` 번들 localhost, `CR005` C++ `#pragma once`, `CR006` UTF-8 BOM, `CW001` 짝파일 경고) | `codeRules` |
| `.github/workflows/pr-auto-label.yml` | 5대 도메인(`domain:*`) + 횡단 역할(`role:*`) + 크기(`size/XS~XL`) 자동 라벨링 및 `qa required`↔`qa passed` 게이트 | `autoLabel` |

---

## 3. 로컬 실행 명령 & Ruleset 권장 필수 체크

```powershell
npm run check:code-rules      # 현재 브랜치 변경분 정적 코드 규칙 검사
npm run check:commit-split    # 격리 경로 커밋 분리 검사 (check:engine-split 별칭 지원)
npm run check:ownership       # 워크트리 소유권 검사
npm run gate                  # 소유권 + 스킬 동기화 + Fast QA (contract.ci-guards.test.mjs 포함)
```

`Settings → Rules → Rulesets` 권장 Required status checks:
`fast-gate`, `do-not-merge`, `pr-title-check`, `base-branch-guard`, `compat-and-dependency-check`, `commit-split`, `context-docs-guard`, `code-rules`, `pr-label-guard`
