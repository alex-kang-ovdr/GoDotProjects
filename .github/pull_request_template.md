## ✅ Checklist
- [ ] PR 제목 규칙(`[도메인/역할태그] 요약`, `[티켓-123] 요약`, 또는 Conventional Commits `feat(scope): 요약`)을 준수했나요?
- [ ] 타깃 브랜치가 통합 트렁크(`PlayHub-Platform`)로 설정되어 있나요?
- [ ] `npm run gate`, `npm run check:code-rules`, `npm run check:commit-split`을 통과했나요?
- [ ] 게임 변경 시 해당 게임 단독 배포 범위를 준수하고 `games/catalog.json`·`manifest.json` 동기화를 확인했나요?
- [ ] 머지 전 보류가 필요하면 `do not merge` 라벨을 부착했나요?

## 🏷️ 변경 영역 (도메인 · 역할)
<!-- 경로 기반 자동 라벨(domain:* / role:*)이 부착되며, 필요 시 아래에 주 영역을 체크합니다 -->
- 도메인: [ ] 허브 플랫폼 (`domain:hub`) · [ ] 포지 플랫폼 (`domain:forge`) · [ ] 고도 엔진 (`domain:godot-engine`) · [ ] 웹 게임 (`domain:web-game`) · [ ] 고도 게임 (`domain:godot-game`)
- 역할: [ ] DevOps (`role:devops`) · [ ] ServerOps (`role:serverops`) · [ ] AI 생성 도구 (`role:ai-tools`) · [ ] QA (`role:qa`) · [ ] 규칙·문서 (`role:context-docs`)

## ⚠️ Backward Compatibility
- [ ] 기존 서버·클라이언트·게임 데이터와 하위 호환 유지
- [ ] ServerOps: DB 스키마/스냅샷 변경 포함 (`restore-data.mjs` · `sanitize-snapshot.mjs` 동시 갱신)
- [ ] 엔진/런타임: `godot-engine` 서브모듈 또는 `tools/engine/engine-ssot.json` 갱신 필요
- [ ] 클라이언트: 모바일(Android/iOS) 또는 데스크톱 포터블 재빌드 필요

<br>

## 🚀 Objectives
- 변경 배경과 목표를 간결히 작성합니다.

## 💡 Key Changes

#### AS-IS
- 기존 동작 또는 문제점

#### TO-BE
- 변경된 동작 및 해결 방식

#### 리뷰어가 주로 봐야 하는 파일/모듈
- 

## 💪 Key Results
- 실행한 검증:
- 생략한 검증:

<br>

## 📌 Dependency
<!--
  이 PR 머지 전에 반드시 먼저 병합되어야 할 PR URL을 기재합니다 (없으면 '없음').
-->
- 없음

## 📑 References
- 관련 문서 / 이슈 / 리포트 링크:
