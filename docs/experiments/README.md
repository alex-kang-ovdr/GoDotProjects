# PlayHub Dev `/Experiments` 관리 가이드 (`Hub-Experiments`)

`https://playhub-dev-2611.web.app/Experiments` 경로 아래에 실험 중인 웹 페이지, 프로토타입, 벤치마크 리포트 등을 하위 폴더 단위로 구분해 올리고 관리하기 위한 규약과 도구 문서이다.

## 1. 브랜치 및 소유 경로

- **관리 브랜치**: `Hub-Experiments` (워크트리: `D:\Github\GoDotProjects-worktrees\Hub-Experiments`)
- **소유 경로 (`tools/worktree-ownership/owners.json`)**:
  - `hub/web/user/Experiments/**`
  - `hub/tools/experiments.mjs`
  - `hub/tests/contract.experiments*.test.mjs`
  - `docs/experiments/**`

## 2. 하위 폴더 추가 방법

### 방법 A — CLI로 빠르게 생성 (권장)

```powershell
npm run experiments:new -- my-report --category report --title "내 벤치마크 리포트" --summary "성능 측정 결과" --tags perf,physics
```

생성 결과:
- `hub/web/user/Experiments/my-report/experiment.json`
- `hub/web/user/Experiments/my-report/index.html` (`<base href="/Experiments/my-report/" />` 포함)
- `hub/web/user/Experiments/manifest.json` 자동 갱신

### 방법 B — 정적 폴더 직접 배치 (Zero-Config)

1. `hub/web/user/Experiments/<slug>/` 폴더를 만들고 `index.html` 및 자산(CSS/JS/JSON/PNG/WEBP/SVG 등)을 넣는다.
2. 선택적으로 `experiment.json`을 추가해 제목·요약·카테고리(`report|prototype|demo|tool|experiment`)·상태(`active|wip|archived`)·태그·작성자·순서(`order`)·썸네일(`thumbnail`)을 지정한다.
   - `experiment.json`을 생략해도 `index.html`의 `<title>`과 `<meta name="description">`, 폴더 내 `thumbnail.*`/`cover.*` 이미지를 자동 추출한다.
   - `_` 또는 `.`로 시작하는 폴더(`_draft` 등)와 `"hidden": true` 폴더는 `/Experiments/` 인덱스에서 제외된다.
3. 인덱스 갱신 및 검증:

```powershell
npm run experiments:sync
npm run experiments:validate
npm run experiments:list
```

## 3. 페이지 단독 배포 (Hub 재배포 · 트렁크 머지 불필요)

Cloud Run(`deploy/cloudrun/hub/entrypoint.mjs`)은 Dev 환경에서 `/Experiments/*` 요청을 **GCS 오버레이(`gs://playhub-dev-deploy-2611/experiments/`)**에서 우선 서빙하고, 없는 파일만 컨테이너 내장 정적 파일로 폴백한다. 따라서 **실험 페이지만 단독으로 5~15초 만에 게시**할 수 있다.

### 방법 1 — `Hub-Experiments` 브랜치 푸시 자동 동기화 (권장, ~15초)

```powershell
git push origin Hub-Experiments
```

- `.github/workflows/deploy-experiments.yml`이 Docker 빌드 없이 `experiments.mjs sync/validate` → `gcloud storage rsync`만 실행해 `https://playhub-dev-2611.web.app/Experiments/<slug>/`에 즉시 반영한다.
- GitHub Actions 수동 실행(`workflow_dispatch`)에서 `slug`를 지정하면 특정 하위 폴더 1개만 업로드할 수도 있다.

### 방법 2 — 로컬 CLI로 특정 폴더만 즉시 업로드 (~3~5초)

```powershell
# 특정 하위 폴더 + manifest.json만 즉시 업로드
npm run experiments:publish -- AnimationTool

# /Experiments 전체 동기화
npm run experiments:publish

# 업로드 명령 미리보기 (실제 업로드 없음)
npm run experiments:publish -- AnimationTool --dry-run
```

## 4. 관리자 게시물 삭제

- `/Experiments/` 포털은 `/api/session`의 `isAdmin === true`인 관리자 계정으로 로그인한 경우에만 각 카드에 **삭제** 버튼을 표시합니다.
- 상단 `Google 로그인` 버튼으로 `PLAYHUB_ADMIN_EMAILS`에 등록된 Google 계정(`openid email profile` + `email_verified: true`) 로그인 시 관리자로 인식됩니다. 미검증 `builtin_google` 폴백 세션에는 관리자 권한을 부여하지 않습니다.
- 삭제 확인 시 `DELETE /api/experiments/<slug>` API(`X-CSRF-Token` 및 허용 `Origin` 필수)를 호출합니다.
  - **로컬 파일 모드**: `hub/web/user/Experiments/<slug>/` 폴더를 제거하고 `manifest.json`을 갱신합니다.
  - **Cloud Run GCS 오버레이 모드**: `experiments/_deleted.json` 톰스톤 기록, `experiments/manifest.json` 갱신, `experiments/<slug>/` 하위 객체 삭제를 수행해 컨테이너 내장 정적 파일로 폴백되지 않도록 차단합니다.
- 모든 삭제 작업은 `audit` 테이블에 `experiment_deleted`로 기록됩니다.

## 5. 지원 확장자 및 빌드 연동

- `hub/tools/build.mjs` 실행 시 `hub/web/user/Experiments/**`가 `hub/dist/user/Experiments/**`로 복사되며 `manifest.json`도 최신 상태로 자동 재생성된다(GCS 장애 시 폴백).
- `robots.txt`에는 `Disallow: /Experiments/`가 포함되어 검색엔진 인덱싱을 차단한다.
- Cloud Run(`deploy/cloudrun/hub/entrypoint.mjs`) 정적/GCS 오버레이 지원 확장자:
  `.html`, `.js`, `.mjs`, `.css`, `.json`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.ico`, `.xml`, `.txt`, `.md`, `.csv`, `.pdf`, `.woff`, `.woff2`, `.ttf`, `.mp3`, `.ogg`, `.mp4`, `.webm`, `.glb`, `.gltf`, `.wasm`, `.pck`
