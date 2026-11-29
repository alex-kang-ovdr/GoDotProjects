# PlayForge / Godot 4.7.2 기반 FF6 스타일 데이터 드리븐 2D JRPG 템플릿 설계안

작성일: 2026-11-29  
브랜치: `Forge-Games-FF6`  
근거 분석 문서: [01_APK_ARCHITECTURE_ANALYSIS.md](01_APK_ARCHITECTURE_ANALYSIS.md) ~ [06_UI_AUDIO_AND_OPERA.md](06_UI_AUDIO_AND_OPERA.md)

> 본 문서는 **자체 기획(Godot 4.7.2 아키텍처 설계안)**이며, FF6 Pixel Remaster 원본의 저작권 에셋을 복제하지 않고 **검증된 데이터·VM·전투 아키텍처 패턴**만 재구현하는 클린룸 RPG 템플릿 설계를 목표로 한다.

---

## 1. 설계 원칙 (FF6 PR 분석에서 도출한 핵심 교훈)

1. **데이터-코드 완전 분리**: FF6 PR이 `content_id` 통합 허브 + 96종 마스터 테이블 + JSON 스크립트 VM으로 40시간 규모 RPG를 구동하듯, 템플릿도 모든 스킬·장비·몬스터·마석(성장 보너스)·맵·보스 AI를 코드 수정 없이 JSON/CSV 데이터로 정의한다.
2. **공통 RPG 코어 + 타이틀 훅(Provider) 분리**: `Last.*`(공통 ATB·맵·스크립트·세이브)와 `Serial.FF6.*`(특수 공식 훅 `ProcessProg`, 마석, 고유 커맨드 전략)의 2계층 구조를 그대로 Godot 애드온/모듈 경계로 채용한다.
3. **저사양 PC·모바일·웹(SingleThreaded) 친화**:
   - PlayHub 웹/모바일 배포 환경을 고려해 16×16 픽셀 타일 + 경량 `TileMapLayer` + 단일 통합 UI(게임패드/키보드/터치 겸용)로 구성한다.
   - `SubViewport` 기반 3D Mode-7 월드맵은 옵션으로 2D 평면 폴백을 제공해 저사양 기기에서도 60fps를 유지한다.

---

## 2. 제안 디렉터리 및 Godot 씬 아키텍처 (`forge/Templates/ff6/`)

```text
forge/Templates/ff6/
├── project.godot
├── data/                         # 데이터 드리븐 마스터 테이블 (JSON/CSV)
│   ├── constants.json            # ATB 총량(550), 스탯 상한, 인카운트/드랍 비율
│   ├── content_registry.json     # 통합 ID 허브 (item/weapon/armor/ability/magicite/command)
│   ├── characters.json           # 파티원 초기 스탯, 커맨드 슬롯, 성장 곡선
│   ├── abilities.json            # 어빌리티(위력, MP, 속성, 범위, function_type, process_prog)
│   ├── equipment.json            # 무기/방어구/액세서리 (스탯, 내성, 패시브 function_group)
│   ├── magicites.json            # 마석(소환 기술, 마법 습득 배율, 레벨업 스탯 보너스)
│   ├── conditions.json           # 상태이상/버프(지속·해제 규칙, 타깃팅 제약)
│   ├── monsters.json             # 몬스터 스탯, 내성, 드랍/훔치기, AI 스크립트 ID
│   ├── formations.json           # 몬스터 파티 배치(최대 9슬롯, 진형, AP, 배틀 스크립트)
│   ├── scripts/
│   │   ├── monster_ai/*.json     # 경량 AI 바이트코드 (StartTable/Act/CounterAct/FinalAttack)
│   │   ├── battle/*.json         # 보스전 컷신·증원·ModeSet 연동 스크립트
│   │   └── events/*.json         # 필드 이벤트·멀티 파티·대화 스크립트
│   ├── maps/*.json               # Tiled 호환 JSON (tilemap/collision/entity/triggers)
│   └── locales/{ko,en,ja}.tsv    # 키 기반 다국어 텍스트 + 인라인 아이콘 태그
├── src/
│   ├── autoload/
│   │   ├── MasterDB.gd           # 마스터 테이블 로더·인덱싱·FK 조회
│   │   ├── GameState.gd          # 세이브/로드(파티, 멀티 편성 Corps, 인벤토리, 스토리 플래그)
│   │   ├── AudioManager.gd       # BGM 인트로+심리스 루프, 동굴 리버브 버스, SE 풀
│   │   └── SceneRouter.gd        # Field ↔ WorldMap ↔ Battle ↔ Menu 씬 전환 & 페이드
│   ├── battle/
│   │   ├── BattleManager.gd      # 전투 루프 오케스트레이터 (BattlePlugManager 대응)
│   │   ├── AtbScheduler.gd       # ATB 게이지(550), Active/Wait 모드, Haste/Slow, 빈사 필살기
│   │   ├── FormulaEngine.gd      # 물리/마법/회복/상태이상 계산 + ProcessProg 훅 레지스트리
│   │   ├── ActSelector.gd        # 전략 패턴 베이스 (Player/Auto/EnemyAI/Rage/Dance/Blitz/Bushido)
│   │   ├── CounterModule.gd      # 반격·파이널 어택·인터셉터 큐
│   │   └── BattleAIVM.gd         # 몬스터 AI JSON 인터프리터 (핵심 30~40옵코드)
│   ├── field/
│   │   ├── FieldMapController.gd # Tiled JSON → TileMapLayer(Ground/Upper) 로더 + 인카운트 스텝
│   │   ├── BirdViewWorld.gd      # SubViewport(256x256 토러스) → 3D 평면 투영 + 비공정 고도/FOV
│   │   └── EventScriptVM.gd      # 메인/퍼펫 코루틴 VM (대화, 이동, 플래그, 워프, 멀티 파티)
│   └── ui/
│       ├── BattleHUD.gd          # ATB 바, 커맨드 메뉴, 타깃 커서, 데미지 팝업
│       ├── CampMenu.gd           # 아이템/마법/장비/마석/스테이터스/파티편성/세이브
│       ├── MessageBox.gd         # 타자기 출력 + 선택지 + 인라인 아이콘 렌더링
│       └── TouchPadOverlay.gd    # 모바일 터치 가상 패드 (키보드/게임패드 입력 시 자동 숨김)
└── scenes/
    ├── Main.tscn                 # 루트 컨테이너 (WorldSlot + BattleSlot + UISlot + FadeLayer)
    ├── FieldScene.tscn
    ├── WorldBirdViewScene.tscn
    ├── BattleScene.tscn
    └── MenuScene.tscn
```

---

## 3. 핵심 서브시스템 매핑표 (FF6 PR → Godot 4.7.2)

| 서브시스템 | FF6 Pixel Remaster 원본 구조 | Godot 4.7.2 템플릿 대응 구현 |
|---|---|---|
| **마스터 데이터** | 96종 CSV + `content_id` 통합 레지스트리 | `MasterDB` Autoload가 핵심 12개 JSON/CSV 로드 후 Dictionary 인덱스 캐싱 |
| **ATB 전투** | `BattleProgressATBFF6` (`550`, 아군 `21`/적 `12`, Wait/Active) | `AtbScheduler.gd` 결정론적 고정 틱(`_physics_process` 60Hz) 누적 + 입력 대기열 스택 |
| **스킬/장비 공식** | `FunctionType`(77) + `ProcessProgName`(44) + `CalcExecuteFF6` | `FormulaEngine.gd` 기본 10종 파이프라인 + `Dictionary<String, Callable>` 특수 훅 등록 |
| **고유 커맨드** | `ActSelect*` 전략 패턴 + `SpecialAbilityCommandId`(8방향 입력) | `ActSelector` 서브클래스(`BlitzInputBuffer`, `BushidoGauge`, `RunicAbsorb`, `MagiciteSummon`) |
| **보스 AI & 컷신** | `monster_ai` (69옵코드) + `battle_script` (`GetEnemyMode`) | `BattleAIVM.gd` + `EventScriptVM.gd` 공유 `ScriptContext`(로컬 변수 + `mode` 공유) |
| **필드 맵** | Tiled JSON (`tilemap`, `Ground/UpperCollision`, `objectgroup`) | `FieldMapController.gd`가 Tiled JSON 파싱 → `TileMapLayer` 3계층 + `Area2D` 워프/이벤트 동적 생성 |
| **3D 월드맵** | `BirdViewMesh` + `world_skybox` 3레이어 + 토러스 `256×256` | `SubViewport`(2D 타일맵 UV 래핑 셰이더) → `MeshInstance3D` + `Camera3D` 고도/피치 보간 |
| **UI / 다국어** | `Touch`/`KeyInput` 이중 번들 + 12언어 TSV | 단일 `Control` 씬 + `TranslationServer`/TSV 로더 + `TouchPadOverlay` 자동 토글 |
| **오디오** | `libsead.so` (`sabf`/`mabf` + `HCA`) + 리버브 프리셋 | `AudioStreamOggVorbis`(`loop_offset`) + `AudioServer` `FieldReverb` 버스 토글 |

---

## 4. 단계별 프로토타입 구현 로드맵 (Vertical Slice)

| 마일스톤 | 목표 범위 | 검증 방법 (자동화 테스트 우선) |
|---|---|---|
| **M1. 데이터 & 전투 코어 (Headless)** | `MasterDB`, `AtbScheduler`, `FormulaEngine`, `BattleAIVM` 순수 GDScript 코어 구현 | Godot 헤드리스 시뮬레이션 테스트(`forge/Tests/ff6-battle-sim.test.cjs`): ATB 속도·속성 약점·카운터·파이널 어택·마석 AP 습득 결정론 검증 |
| **M2. ATB 전투 씬 (Playable)** | 4인 파티 vs 몬스터 파티 1~6체 전투 UI, ATB 바, 데미지 팝업, 4종 고유 커맨드(마법·마봉검·필살기 커맨드 입력·마석 소환) | 데모 전투 씬 브라우저/헤드리스 스모크 테스트 + GamerQA 검증 |
| **M3. Tiled 필드 & 이벤트 VM** | 2개 샘플 필드(마을 + 던전), `Ground`/`Upper` 입체 충돌, 보물상자, 워프, NPC 대화·컷신(`EventScriptVM`), 랜덤 인카운트 | Tiled JSON 파서 단위 테스트 + 워프/플래그/세이브 왕복 회귀 테스트 |
| **M4. BirdView 월드맵 & 비공정** | `256×256` 토러스 월드맵 + 도보/비공정 이착륙 + 지형별 인카운트 테이블 + 캠프 메뉴(장비·마석·파티편성) | 프레임타임 프로파일링(저사양 PC / Web SingleThreaded 60fps 확인) |
| **M5. PlayForge 템플릿 패키징** | `showcase.json` 등록, 오리지널 픽셀/사운드 플레이스홀더 적용, 모바일 터치·게임패드 동시 지원, `npm run gate` 통과 | `tools/qa/test-catalog.json` 등록 + Fast/Integration QA 게이트 통과 |
