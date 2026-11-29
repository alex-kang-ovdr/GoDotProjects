# PlayForge / Godot 4.7.2 기반 FF5 스타일 ATB·잡 시스템 RPG 아키텍처 설계 (`06_GODOT_PORT_ARCHITECTURE`)

작성일: 2026-11-29  
대상 엔진: Godot `4.7.2` (PlayForge 커스텀 포크 / 웹 SingleThreaded + 모바일/데스크톱 타깃)  
설계 기준: `01`~`05`, `07` 실측 분석 결과 기반 오리지널 데이터 드리븐 RPG 템플릿 (`forge/Templates/ff5/` 예정)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**(선행 분석 근거)을 토대로 **자체 기획(Godot 포팅·템플릿 아키텍처)**을 정리한다.

---

## 1. 핵심 설계 원칙 (FF5 실측 아키텍처 → Godot 4.7.2 매핑)

| FF5 Pixel Remaster (Unity) | PlayForge / Godot 4.7.2 대응 설계 | 설계 의도 |
|---|---|---|
| `master_assets_all` (92개 CSV) | `res://data/master/*.json` 또는 `Resource` (`JobDef`, `AbilityDef`, `MonsterDef`, `ConditionDef`) | 코드 수정 없이 직업·어빌리티·몬스터·밸런스 확장 |
| `content.csv` 단일 ID 공간 | `ContentRegistry` Autoload (`item`/`weapon`/`armor`/`ability`/`command` 통합 조회) | 드롭·상점·보물상자·습득 트리에서 단일 참조 ID 유지 |
| `BattleProgressATB` + `Serial.FF5.Calc` | `AtbScheduler` + `BattleActionPipeline` (GDScript 순수 시뮬레이션 코어, UI 분리) | 헤드리스 단위 테스트(`--headless`) 100% 결정론적 검증 |
| `common_master.json` 4-컨텍스트 VM (`main`/`puppet`/`battle`/`monsterai`) | `ScriptVmRunner` (경량 JSON Mnemonic 코루틴 인터프리터) | 보스 카운터/페이즈 전환·필드 컷신·NPC 대화를 단일 VM으로 실행 |
| Tiled JSON (`tilemap`, `collision`, `attribute`, `hidden_passage`, `transportation`) | `TileMapLayer` 4계층 + `WorldGridData` (지형/인카운터/탈것 비트마스크) | 16×16 픽셀 그리드, 숨겨진 통로, 토러스 루프 월드맵, 7종 탈것 통합 |
| `key_*` / `touch_*` UI 번들 분리 | `InputProfileRouter` + 반응형 `BattleHud` / `CampMenu` (키보드·패드·터치 공용) | PlayHub 웹/모바일/데스크톱 크로스플레이 UX 지원 |
| `libsead.so` (`mabf`/`sabf`) | `AudioStreamOggVorbis`(루프 포인트) / `AudioStreamInteractive` + `AudioBus` | Godot 네이티브 경량 오디오, 웹 브라우저 호환성 확보 |

---

## 2. 모듈 및 디렉터리 아키텍처 (자체 기획)

```text
forge/Templates/ff5/
├── project.godot
├── data/                         # 오리지널 샘플 마스터 데이터 (FF5 스키마 호환, 저작권 무관 오리지널 콘텐츠)
│   ├── constants.json            # ATB 초기치, 보스 배율, 스탯 캡, 연속 행동 제한
│   ├── jobs.json                 # 직업 스탯, 기본 커맨드, ABP 테이블, 습득 어빌리티
│   ├── abilities.json            # 액티브/마법/패시브/조합/청마법 정의
│   ├── conditions.json           # 상태이상/버프 4계열(디버프/버프/시간/특수) + 해제 규칙
│   ├── equipment.json            # 무기/방어구/소비 아이템 + 장비 가능 직업 비트마스크
│   ├── monsters.json             # 몬스터 스탯, 내성, 드롭/훔치기, AI 스크립트 참조
│   ├── encounters.json           # 맵/지형별 monster_set → monster_party(좌표, ABP 보상)
│   └── scripts/                  # ai_*.json, ev_*.json (JSON Mnemonic VM 스크립트)
├── src/
│   ├── core/                     # 순수 로직 (SceneTree 비의존 → 헤드리스/단위 테스트 가능)
│   │   ├── data_registry.gd      # 마스터 데이터 로드 및 교차 인덱스
│   │   ├── party_state.gd        # 파티 4인, 직업 레벨/ABP, 마스터 스탯 계승 계산기
│   │   ├── atb_scheduler.gd      # Active/Wait ATB 틱, 선제/백어택, 보스 배율, 적 연속행동 캡
│   │   ├── battle_resolver.gd    # 데미지/명중/속성/상태이상/리플렉/감싸기/이도류·난사 훅 체인
│   │   ├── script_vm.gd          # 통합 JSON Mnemonic VM (SyncAI, StartTable, Act, CounterAct, Msg, Move)
│   │   └── save_serializer.gd    # 세이브/로드 + 스토리 플래그 저장소
│   ├── field/
│   │   ├── field_scene.gd        # 16×16 타일 이동, 숨겨진 통로 감지, 스텝 인카운터 카운터
│   │   ├── world_vehicle.gd      # 탈것 상태머신(도보/배/초코보/비공정) + 착륙 마스크
│   │   └── event_director.gd     # Main/Puppet 병렬 세그먼트 실행기
│   ├── battle/
│   │   ├── battle_scene.gd       # 최대 아군 4 vs 적 9 배치, 연출 큐, 데미지 팝업
│   │   └── battle_camera.gd      # 전투 배경, 히트 스톱, 이펙트 레이어
│   └── ui/
│       ├── battle_menu.gd        # 커맨드 4슬롯(기본 + 어빌리티 장착 슬롯), Wait 정지 연동
│       ├── job_camp_menu.gd      # 잡 체인지, 어빌리티 슬롯 세팅, ABP 진행도 UI
│       └── touch_pad_overlay.gd  # 모바일 터치 오버레이 (웹/AOS/iOS 자동 전환)
└── tests/
    └── headless_sim_test.gd      # ATB·잡 계승·전투 공식·AI VM 결정론 자동 테스트
```

---

## 3. 핵심 런타임 파이프라인 상세

### 3.1 직업·ABP·스탯 계승 계산기 (`party_state.gd`)
1. 캐릭터 최종 기본 스탯:
   - 일반 직업: `job_stat + character_bonus + equip_bonus + passive_bonus`
   - 자유직(`Freelancer`) / 흉내쟁이(`Mime`): `max(base_job_stat, max_over_mastered_jobs(stat)) + character_bonus + ...`
2. 패시브 계승: 마스터한 직업의 고유 패시브(`이도류`, `격투`, `감싸기`, `잡아 막기`, `경계`, `비밀 통로`, `대시` 등)를 자유직/흉내쟁이에 자동 활성화.
3. 전투 종료 정산: `monster_party.get_ap`를 생존 파티원 전체의 현재 장착 직업에 가산 → `exp_table(type=101)` 임계치 돌파 시 `learning` 어빌리티 즉시 해금 및 팝업 이벤트 발행.

### 3.2 ATB 및 전투 해결 파이프라인 (`atb_scheduler.gd` + `battle_resolver.gd`)
1. **전투 개시 초기화**: `NORMAL`(0~50%), `PREEMPTIVE`(아군 100% / 적 0~25%), `BACK_ATTACK`(아군 0~25% / 적 75~100%)
2. **틱 진행**:
   - `Wait` 모드에서 플레이어가 서브메뉴(마법/아이템/타겟) 열람 중이면 전체 ATB 동결
   - 개별 유닛 속도 = `base_speed(AGI, weight) * haste_slow_mult * boss_rate(0.6 if boss)`
   - 적 행동 큐 실행 시 `ENEMY_CONTINUOUS_ACT_TIMES_LIMIT[alive_enemies]` 초과 시 아군 턴 우선권 양보
3. **4단계 액션 훅 체인**:
   - `PreActionHook` (침묵/마비/혼란/버서크/점프 체공 체크, MP/아이템 소비)
   - `TargetRedirectHook` (감싸기 `Cover`, 리플렉 `Reflect` 반사, 분신 `Blink` / 잡아막기 `Shirahadori`)
   - `EffectApplyHook` (이도류 2회 / 난사 4회 × 0.5배 방어무시 / 연속마법 2회 / 속성 약점·흡수·무효 / `9999` 데미지 캡)
   - `PostActionReactionHook` (카운터 `Counter`, 몬스터 AI `DamagedCounterAct` / `CounterActByAbility`, 청마법 `Learn` 습득 판정, `FinalAttackJump` 사망 유언 발동)

### 3.3 경량 통합 스크립트 VM (`script_vm.gd`)
실측된 `common_master.json`의 242개 명령어 중 **핵심 30개 코어 Opcode**만으로 FF5 스타일 RPG의 90% 이상(일반/보스 AI, 컷신, NPC, 상자)을 구동할 수 있다:
- **AI 코어 (14개)**: `Nop`, `SyncAI`, `StartTable`, `EndTable`, `Act`, `JumpBattleAI`, `IsMyCondition`, `IsUnitAlive`, `IsParameterValue`, `IsModeSelecting`, `IsRecevieAbility`, `CounterAct`, `DamagedCounterAct`, `FinalAttackJump`
- **필드/컷신 코어 (16개)**: `Msg`, `MsgClose`, `SetFlag`, `ResetFlag`, `Branch`, `Jump`, `Wait`, `SetPos`, `MoveTo`, `PlayAnim`, `LookAt`, `Show`, `Hide`, `PlayBGM`, `PlaySE`, `BattleStart`

---

## 4. 단계별 프로토타입 구현 로드맵 (자체 기획)

| 마일스톤 | 목표 범위 | 검증 기준 (자동화) |
|---|---|---|
| **M1: 헤드리스 전투·잡 코어** | `data_registry`, `party_state`, `atb_scheduler`, `battle_resolver`, `script_vm`(AI 14 Opcode) | 순수 Godot 헤드리스 테스트로 4인 파티 vs 보스(카운터+페이즈 전환) 100회 결정론 시뮬레이션 통과 |
| **M2: ATB 전투 씬 + 잡 체인지 UI** | 2D 사이드뷰 전투 씬, ATB 게이지, Active/Wait 전환, 6종 샘플 직업(자유직·나이트·몽크·흑마·백마·닌자) + ABP 해금 + 커맨드 슬롯 장착 | 웹/데스크톱 플레이어블 빌드, 이도류/연속마법/카운터 연출 및 터치·키보드 듀얼 입력 검증 |
| **M3: 필드 16×16 맵 + 인카운터 + 보스 이벤트** | Tiled JSON 맵 2종(마을 + 던전 1층 + 숨겨진 통로), 스텝 인카운터, 상점/여관, 보물상자, `Main`/`Puppet` 컷신 이벤트 | 풀 루프(탐험 → 인카운터 → ABP 성장 → 잡 체인지 → 보스 클리어 → 세이브/로드) E2E 검증 |
