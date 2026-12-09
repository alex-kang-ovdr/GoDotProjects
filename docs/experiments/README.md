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

## 3. 빌드 및 Dev 배포 흐름

- `hub/tools/build.mjs` 실행 시 `hub/web/user/Experiments/**`가 `hub/dist/user/Experiments/**`로 복사되며 `manifest.json`도 최신 상태로 자동 재생성된다.
- `robots.txt`에는 `Disallow: /Experiments/`가 포함되어 검색엔진 인덱싱을 차단한다.
- Cloud Run(`deploy/cloudrun/hub/entrypoint.mjs`)의 정적 서빙은 아래 확장자를 지원한다:
  `.html`, `.js`, `.mjs`, `.css`, `.json`, `.svg`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.ico`, `.xml`, `.txt`, `.woff2`, `.mp3`, `.ogg`, `.wasm`, `.pck`
- `Hub-Experiments` 브랜치에서 커밋·검증 후 트렁크(`PlayHub-Platform`)에 머지·푸시하면 `.github/workflows/cloudrun-pipeline.yml`이 `playhub-hub`를 빌드·배포하여 `https://playhub-dev-2611.web.app/Experiments/<slug>/`로 게시된다.
