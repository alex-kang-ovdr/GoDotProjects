# Phase 5: UI/HUD · 카메라 · 컨트롤 · 미니맵 핑 · AI 행동 트리 (`Forge-Games-HoS`)

작성일: 2026-11-29  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`)  
추출 스크립트: [extract_phase5.py](scripts/extract_phase5.py)  
원본 근거: `core.stormmod/base.stormdata/gamedata/cameradata.xml`, `core.stormmod/base.stormdata/ui/layout/ui/*.stormlayout`, `heroesdata.stormmod/base.stormdata/gamedata/goaldata.xml`, `heroesdata.stormmod/base.stormdata/triggerlibs/ailib{_h,}.galaxy`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (카메라 기하 · `.StormLayout` HUD · AI 시스템 실측)

### 1.1 카메라 투영 기하 (`core.stormmod/base.stormdata/gamedata/cameradata.xml`)
기본 게임플레이 `<CCamera>` 파라미터 실측값:
- **시야각 (`FieldOfView`)**: **`27.8°`** (`27.799999`) — 왜곡을 최소화하는 준망원(Telephoto) 탑다운 시점
- **카메라 거리 (`Distance`)**: **`34.0`**
- **피치 (`Pitch`)**: **`56.0°`** (수평 대비 56도 하향 조감)
- **요 (`Yaw`)**: **`180.0°`** (고정 방위각, 좌우 대칭 횡형 전장 기준)
- **클리핑 (`NearClip` / `FarClip` / `ShadowClip`)**: `0.1` / `600.0` / `75.0`
- **피사계 심도 기본값**: `FocalDepth = 8.0`, `FalloffEnd = 8.0`

### 1.2 `.StormLayout` 선언형 HUD 아키텍처 (총 667개 파일)
- **모듈별 분포**: `core.stormmod` (**413**), `heromods` (83), `heroesbrawlmods` (72), `heroesdata.stormmod` (47), `heroesmapmods` (34), `gameplaymods` (13), `heroes.stormmod` (4), `testmods` (1)
- **핵심 인게임 HUD / 관전자 레이아웃 (`core.stormmod/base.stormdata/ui/layout/ui/`)**:
  | 레이아웃 파일 | 크기 | 역할 및 핵심 프레임 |
  |---|---:|---|
  | `partyframe.stormlayout` | 481,215 B | 상단 5v5 팀 프레임(팀 레벨·XP 게이지·궁극기 쿨다운·생존/부활 타이머·체력/마나) |
  | `talentsoverviewpanel.stormlayout` | 115,653 B | Tab 스코어보드 내 양 팀 7티어 특성 빌드 비교 |
  | `gameui.stormlayout` | 77,599 B | 루트 HUD 컨테이너 (`GameUI`, `WorldPanel`, `UnitStatusPanel`, 팀 컬러 템플릿 6종, `CinematicFloatingCombatElement`) |
  | `talentspanel.stormlayout` | 51,356 B | 좌하단 특성 선택 팝업 및 `herotalenttreeselectionpanel` (32 KB) |
  | `commandpanel.stormlayout` | 49,161 B | 하단 스킬 커맨드 카드 (`Q`/`W`/`E`/`R`/`D`/`F` + `ActiveValidatorElement*` + `AttentionValidatorElement*`) |
  | `stormobserverpanel.stormlayout` | 45,032 B | 리플레이·e스포츠 관전자 전용 오버레이 |
  | `deathrecap.stormlayout` | 30,763 B | 최근 `9.9초` / 최대 30개 이펙트 기반 죽음 요약 패널 |
  | `targetinfopanel.stormlayout` | 18,103 B | 선택 대상 스탯·방어력·버프 아이콘 표시 |
  | `pingpanel.stormlayout` | 14,124 B | 커서 기준 5방향 방사형 핑 휠 (`CursorAnchorFrame`, `Selection0`~`Selection4`) |
  | `minimapunitstatus.stormlayout` | 11,970 B | 미니맵 유닛·영웅·오브젝트 마커 오버레이 |
- **엔진 특화 데이터 바인딩 위젯**:
  - 일반 위젯(`Image` 8,202, `Frame` 4,247, `Label` 3,381, `Button` 1,313) 외에 **`UnitStatusValidatorAnimElement` (196)**, **`UnitStatusShieldedHealthBar` (180)**, **`PlayerScoreValueFrame` (200)**, **`BehaviorIcon` (147)**, **`UnitStatusBehaviorIcon` (124)** 등 게임플레이 Validator/Behavior를 UI 애니메이션에 직접 바인딩하는 전용 노드를 사용한다.

### 1.3 3계층 AI 아키텍처 (`ailib_h.galaxy`, `ailib.galaxy` 3,502줄, `goaldata.xml`)
1. **돌격병 AI (`libAIAI_gf_MinionAI*`)**: 공격로 웨이포인트 추종 + 근접 적 탐지 교전.
2. **용병 수비 AI (`libAIAI_gf_DefenderAI*`)**:
   - 상태 머신(`Idle` → `Fighting` → `Leashing`), 최대 200개 수비 그룹 × 그룹당 20기 (`defenderAIMaxNumberOfDefenderAI = 200`)
   - 리쉬 상수: `FarFromLeashPosition = 2.5`, `MaxLeashCount = 3`, `MinAgroTime = 1.0s`, `NoTargetsExtraAgroTime = 0.25s`, `MinLeashTime = 1.0s`, `LeashReAnnounceTime = 4.0s`, `MinTimeBeforeCasting = 3.0s`
3. **영웅 AI 및 전략 목표(Goal) 시스템 (`goaldata.xml` + `ailib.galaxy`)**:
   - **13단계 난이도 (`libAIAI_ge_HeroAIDifficulty_*`)**: Tutorial(1~4), TryMe(5~6), VeryEasy(7~8), Easy(9~10), Medium(11), VeryHard(12), Elite(13)
   - **10대 전략 목표 카탈로그 (`goaldata.xml`)**: `CGoalMercenaryCamp` (12), `CGoalInteract` (3), `CGoalBeacon` (2), `CGoalCollect`, `CGoalEscort`, `CGoalGank`, `CGoalAttackTarget`, `CGoalLaneStaging`, `CGoalHealingWell`, `CGoalDoLane`
   - **팀 토큰 배분 (`aITeamDelegateHeroTokenValueDefault_C = 10`)**: 팀 AI 델리게이트가 각 영웅의 토큰 예산(기본 10)을 라인·갱킹·용병·오브젝트 목표에 동적 배분한다.
   - **이탈 플레이어 AI 대행 규칙**: 순수 AI 봇은 `1.0초` 간격으로 `TalentAIBuildsArray`(최대 10개 빌드)에 따라 특성을 선택하지만, 인간 플레이어가 이탈한 경우 재접속 대기 시간 **`300.0초`**(`aIHeroChooseTalentDelayInCaseOfRejoin`) 동안 특성 자동 선택을 유예한다.

---

## 2. 직접 관찰 (입력 반응성 · 시각 가독성 설계)

- **`FOV 27.8°` + `Distance 34.0` + `Pitch 56°`** 조합은 화면 가장자리에서도 원근 왜곡이 거의 없어, 논타겟 스킬샷 궤적과 원형 장판(Indicator Splat)의 판정 경계가 실제 충돌 반경과 일치해 보인다.
- `commandpanel.stormlayout`에 `ActiveValidatorElementQ/W/E/R/D/F`와 `AttentionValidatorElementQ/W/E/R/D`가 별도 선언되어 있어, 특성 퀘스트 완료·강화 스택·조건부 시전 가능 여부를 C++ 하드코딩 없이 XML Validator 결과만으로 스킬 버튼 글로우/펄스에 즉시 반영한다.
- `pingpanel.stormlayout`은 `CursorAnchorFrame` 중심 5분할 방사형 메뉴(`Selection0` 중앙 기본 핑 + `Selection1~4` 상하좌우 방향 핑)로 1클릭 드래그로 0.2초 내 팀 커뮤니케이션을 완결한다.

---

## 3. 해석/추정

- **스마트 캐스팅(Quick Cast: Off / On Release / On)**은 스킬별 개별 지정이 가능한데, 이는 논타겟 투사체(`CAbilEffectTarget`)와 즉발기(`CAbilEffectInstant`), 벡터 지정기(알라라크/굴단 등)마다 사거리 인디케이터 확인 수요가 다르기 때문으로 해석된다.
- **이탈 플레이어 300초 특성 선택 유예**는 일시적 네트워크 끊김 후 복귀한 유저가 원치 않는 특성 빌드로 고정되는 좌절을 방지하는 세심한 UX 규칙이다.

---

## 4. 자체 기획 (Godot/PlayForge 프로토타입 HUD · 카메라 · AI 반영)

1. **카메라 프리셋**: Godot `Camera3D`에 `fov = 27.8`, `rotation_degrees.x = -56.0`, `distance = 34.0` (1 unit = 1m)을 그대로 적용하고, Spacebar(내 영웅 중심 고정)·L(카메라 잠금 토글)·화면 가장자리/미니맵 드래그 스크롤을 지원한다.
2. **필수 HUD 6대 모듈**: ① 상단 5v5 `PartyFrame`(팀 레벨/XP/부활 타이머/궁극기), ② 하단 `CommandCard`(Q/W/E/R/D/Z/B + 1~6 액티브), ③ 좌하단 `TalentPicker`(Lv 1/4/7/10/13/16/20), ④ 우하단 `Minimap` + 5방향 방사형 `PingWheel`, ⑤ `WorldUnitStatus`(분할 체력바·보호막·방어력 배지·CC 바), ⑥ `DeathRecap`(최근 10초 피해 원인 상위 3개).
3. **경량 봇 AI (Utility + Goal Allocation)**: `goaldata.xml`의 10대 목표 중 핵심 6개(`DoLane`, `AttackTarget`, `HealingWell`, `MercenaryCamp`, `Beacon/Objective`, `Retreat`)만 유틸리티 점수제로 구현해도 5v5 AI 대전을 완성할 수 있다.
