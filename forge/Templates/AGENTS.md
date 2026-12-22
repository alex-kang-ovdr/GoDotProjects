# GameDev / Forge Godot 게임 제작 규칙

이 문서는 `Forge-GameDev-*`, `Forge-Games-*` 브랜치와 `forge/Templates/<게임>/` 하위 Godot 4 게임 제작·이식·수정·검증에 공통 적용되는 하위 규칙이다. 루트 규칙([AGENTS.md](../../AGENTS.md))을 기본으로 따르며 아래 게임 제작 기준을 함께 적용한다.

## 1. 필수 연계 스킬

- **구현·모바일/웹 대응·자동 검증**: [godot-mobile-game-dev](../../.agents/skills/godot-mobile-game-dev/SKILL.md)
  - 모바일 안전 영역 계산 헬퍼: [safe_area.gd](../../.agents/skills/godot-mobile-game-dev/templates/safe_area.gd)
- **기획·코어 루프·밸런스·저사양 설계**: [game-designer](../../.agents/skills/game-designer/SKILL.md)

## 2. GameDev 제작 핵심 기준

1. **순수 로직 분리**: 규칙·수치표·확률·세이브 보정(`fix`)은 `SceneTree` 의존 없는 `RefCounted`(`*_logic.gd`)로 분리해 `godot --headless` CLI 테스트·봇 시뮬레이션·멀티플레이 서버에서 동일 코드를 실행한다. 시드 고정 `RandomNumberGenerator`와 `dt` 누적 시간만 사용한다.
2. **모바일 안전 영역·터치 UX**: 화면비·OS 추정 대신 `DisplayServer.get_display_safe_area()` 실측값으로 이중 차감 없이 여백을 계산한다(`safe_area.gd` 참고). 마지막 입력 기반 터치/키보드 자동 전환, 멀티터치 `event.index` 소유권 정리, 투명 오버레이 `MOUSE_FILTER_IGNORE`를 적용한다.
3. **사운드·폰트·다국어**: `AudioServer` 버스 분리, `max_polyphony`·재발음 쿨다운·모노 합산 대응·사운드 단서의 시각 대안을 갖춘다. 상업 허용 폰트·라이선스를 유지하고 번역 특수기호/글리프 누락과 최장 문구 폭을 점검한다.
4. **3단계 검증 및 정직 보고**:
   - **Headless CLI**: 로직·서버 거절·시드/밸런스·세이브 `fix`·다해상도/노치 `Control.get_global_rect()` 겹침 검사·변형 검사.
   - **렌더/웹 캡처(헤드리스·음소거)**: 데스크톱(`1280×720`) + 모바일(`844×390` 또는 목표 세로) 캡처, 콘솔 오류 `0`.
   - **최종 사본/실기기 E2E**: 콜드 스타트~저장·재접속, 최중량 씬 FPS/메모리. 모의·웹 렌더·실기기 결과와 미검증 범위를 구분해 보고한다.
5. **웹 배포 연동**: 웹 실행본 반영과 카탈로그 동기화는 [games/AGENTS.md](../../games/AGENTS.md)를 따르며, 게임 배포 요청 시 해당 게임만 단독 배포한다.
