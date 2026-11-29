# Hub-ChangeRequest PoC 구현 리포트

- 브랜치 / 워크트리: `Hub-ChangeRequest` (`PlayHub-Platform` 최신 `6a02a6b755` 기준 분기)
- 원본 이관 기준: `PlayHub_ChangeIntent_AI_Handoff_20261123.zip` (게시 v3, 커밋 `2c99ccaf4cffcb9868b319740dbf9a7eaa5b2a18`)
- 범위: **PlayHub Dev 빌드 전용 화면 마킹 · 변경 의도 기록 · 로컬 AI 프롬프트 생성 PoC** (중앙 서버·인증·외부 AI 자동 실행 미포함)

## 1. 대상 프로젝트 구조와 통합 위치

- PlayHub 웹 포털은 `hub/web/user/`에서 작성되고 `hub/tools/build.mjs`가 `hub/dist/user/`로 빌드하며, `PLAYHUB_BUILD_MODE` (`dev|development|debug|test`)일 때만 `<!-- playhub-dev-demo:start --> ... <!-- playhub-dev-demo:end -->` 블록과 Dev 전용 파일을 포함한다.
- `Hub-ChangeRequest` PoC는 샘플 페이지를 자체 렌더링하는 원본 `app.mjs`를 그대로 삽입하지 않고, **순수 데이터 모델 + 호스트 독립 마운트/언마운트 오버레이 + PlayHub Dev 부트스트랩**으로 분리해 실제 PlayHub 웹 화면 위에 올렸다.

## 2. 변경한 파일과 이관한 기능

| 파일 | 역할 |
|---|---|
| `hub/web/user/change-request/model.mjs` | 순수 ESM 모델 (`validateImportedSession`, `applyBoxGeometry`, `boxChangeMeaning`, `generatePrompt`, 8색 팔레트, 구형 `emoji`→`pin` 마이그레이션, PlayHub 실제 라우트 `pageLabels` 및 선택적 `siteId`/`route` 메타데이터) |
| `hub/web/user/change-request/overlay.mjs` | 호스트 독립 `mountChangeRequest()` / `destroy()` 컨트롤러 (탐색·핀·Start→End 화살표·최초/변경 박스·8색 작성창 팔레트·되돌리기·댓글·JSON 가져오기/내보내기·4종 프롬프트 생성) |
| `hub/web/user/change-request/overlay.css` | `#playhub-cr-root` / `.cr-*` 범위로 격리된 플로팅 툴바·슬라이드 드로어·다이얼로그·반응형 스타일 |
| `hub/web/user/change-request/bootstrap.mjs` | `PLAYHUB_CONFIG.includeDevDemoUi` / `buildMode` 런타임 게이트, PlayHub SPA 라우터(`pushState`/`replaceState`/`popstate`) 및 720px 뷰포트 전환 추적 |
| `hub/web/user/index.html` | `playhub-dev-demo` 블록 내 오버레이 로드 추가 및 주요 랜드마크 `data-review-id` 부여 |
| `hub/tools/build.mjs` | `prod`/`release` 빌드 시 `change-request` 디렉터리 전체 제외 |
| `hub/tests/contract.change-request-model.test.mjs` | 원본 모델 회귀 테스트 22건 + PlayHub 라우트·메타데이터·4종 프롬프트 계약 테스트 |
| `hub/tests/smoke.change-request-build.test.mjs` | Dev 빌드 포함 / Prod 빌드 완전 제외 검증 테스트 |
| `tools/worktree-ownership/owners.json`, `tools/qa/test-catalog.json` | 브랜치 소유권 및 QA 테스트 카탈로그 등록 |

## 3. 원본 PoC 대비 변경 사항 및 이유

1. **샘플 페이지(`renderDemo`, `GAMES`) 제거**: 실제 PlayHub 화면(`document.body`) 위에서 동작하도록 분리.
2. **좌표계 및 입력 경계 분리**: SVG 오버레이를 `surfaceRoot`(`document.body`) 절대 좌표로 배치해 스크롤과 완전 동기화하고, 그리기 모드에서만 투명 캡처 실드(`.cr-draw-shield`)를 활성화해 탐색 모드와 도구 비활성화 상태에서 기존 클릭·키보드·스크롤 흐름을 100% 유지.
3. **PlayHub 실제 라우트 확장**: 기존 `home/games/billing`에 더해 `library`, `detail`, `shorts`, `wishlist`, `avatar`, `social`, `create`, `agent`, `wallet`, `redeem`, `direct`, `account`를 `pageLabels`에 추가하고, 선택적 `siteId`·`route` 필드를 allow-list 검증에 추가(미포함 v1 JSON과 100% 하위 호환).
4. **호스트별 저장소 분리**: `playhub-change-request:v1:${location.host}` 키 사용.

## 4. 미구현 후속 범위

- 중앙 취합 서버 API, 팀 협업 충돌 해결, 검토자 인증/권한, 스크린샷/콘솔 자동 첨부, 외부 AI Runner/PR 자동 생성 (`docs/MULTISITE_PIPELINE_PLAN.md` 후속 단계).
