# Phase 4: 전장 오브젝트 · 돌격병 · 용병 캠프 · 건물 및 핵(Core) 구조 (`Forge-Games-HoS`)

작성일: 2026-11-29  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`)  
추출 스크립트: [extract_phase4.py](scripts/extract_phase4.py)  
원본 근거: `heroesdata.stormmod/base.stormdata/gamedata/{unitdata,weapondata,behaviordata,effectdata,abildata}.xml`, `triggerlibs/{gamelib,heroeslib,mapmechanicslib}.galaxy`, `heroesmapmods/battlegroundmapmods/*.stormmod/**/*.galaxy`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (돌격병 · 건물 · 치유의 샘 · 핵 · 용병 · 전장 스크립트 실측)

### 1.1 돌격병(Minion) 웨이브 구성 및 기본 스탯 (`heroeslib.galaxy`, `unitdata.xml`)
- **웨이브 생성 주기**: **30.0초** (`libCore_gv_bALMinionWaveInterval = 30.0`)
- **표준 웨이브 편성** (`libCore_gv_dataMinionWaveCompositions`): **근접 3 + 마법사 1 + 원거리 3 = 7기** (적 요새 파괴 시 매 3웨이브마다 투석기 1기 추가, 성채 파괴 시 매 웨이브 투석기 1기 추가, 팀당 투석기 최대 **15기**)

| 유닛 ID | 역할 | 기본 체력 (`LifeMax`) | 반경 (`Radius`) | 공격 주기 (`Period`) | 사거리 (`Range`) | 기본 피해 / 특이사항 |
|---|---|---:|---:|---:|---:|---|
| `FootmanMinion` | 근접 돌격병 (3) | 990 | 0.6875 | 1.5s | 0.875 | `20` |
| `WizardMinion` | 마법사 (1) | 495 | 0.5625 | 1.5s | 3.0 | 처치 시 재생 구슬 드롭 |
| `RangedMinion` | 원거리 궁수 (3) | 660 | 0.6875 | 1.5s | 원거리 투사체 | `RangedMinionWeaponLaunchMissile` |
| `CatapultMinion` | 투석기 (조건부 1) | 550 | 1.125 | 3.0s | **11.0** (`Sight=13`) | 포탑(`7.75`)·요새/성채/핵(`8.0`) 사거리 밖에서 공성 가능 |

### 1.2 공격로 방어선 건물 및 핵 (`unitdata.xml`, `behaviordata.xml`, `effectdata.xml`)
| 구조물 계층 | 유닛 ID | 기본 체력 (`LifeMax`) | 보호막 (`ShieldsMax`) | 반경 | 사거리 | 처치 XP / 핵심 규칙 |
|---|---|---:|---:|---:|---:|---|
| **요새 관문** | `TownGateL2` | 6,000 | — | 0.75 | — | 아군 통과·적군 차단 |
| **성채 관문** | `TownGateL3` | 7,000 | — | 0.75 | — | 아군 통과·적군 차단 |
| **요새 포탑** | `TownCannonTowerL2` | 4,850 | — | 1.0 | 7.75 | `KillXP = 125`, `Sight = 10` |
| **성채 포탑** | `TownCannonTowerL3` | 6,000 | — | 1.0 | 7.75 | `KillXP = 400`, `Sight = 10` |
| **요새 (Fort)** | `TownTownHallL2` | **17,380** | — | 2.5 | 8.0 | 파괴 시 패시브 XP **+20%** + 3웨이브당 투석기 |
| **성채 (Keep)** | `TownTownHallL3` | **22,550** | — | 3.0 | 8.0 | 파괴 시 패시브 XP **+20%** + 매 웨이브 투석기 |
| **치유의 샘** | `TownMoonwellL2` / `L3` | 550 / 700 | 분당 스케일링(`+16.25/+32.5`) | 1.5 | — | 아래 1.3절 참조 |
| **핵 (Core)** | `KingsCore` | **14,000** | **7,000** (`Regen 100/s`, 지연 `8s`) | 4.0 | 8.0 | 기본 유효 체력 **21,000**, `Sight = 11` |

### 1.3 치유의 샘 (`HealingFountain` / `TownMoonwell`) 회복 및 쿨다운 공식
- **재사용 대기시간**: **`120.0`초** (`HealingFountainCooldown Duration="120"`)
- **지속 회복**: **`20`초 동안 `1.0`초 주기 20틱**
  - 체력 회복(`MoonwellDrinkL2ModifyHealthCreateHealer`): 틱당 최대 체력 **`1.95%`** × 20틱 = **총 `39.0%`**
  - 마나 회복(`FountainModifyEnergyCreateHealer`): 틱당 최대 마나 **`1.56%`** × 20틱 = **총 `31.2%`**
- 요새/성채 파괴 시 연결된 치유의 샘도 함께 연동 처리(`libGame_gt_TownTownHallKilledMoonwellSearch`).

### 1.4 용병 캠프 (`mapmechanicslib.galaxy`, `unitdata.xml`)
- **최초 생성 지연** (관문 개방 기준):
  - 일반 용병 캠프(`genericMercCampInitialSpawnDelay_C`): **`30.0`초**
  - 정찰 캠프(`reconCampInitialSpawnDelay_C`): **`30.0`초**
  - 우두머리(Boss) 캠프(`genericMercBossCampInitialSpawnDelay_C`): **`300.0`초** (5분)
- **캠프 재성성 주기 (`lv_respawnTime`)**: 공성 **`150.0`초** / 투사 **`180.0`~`240.0`초** / 우두머리 **`300.0`초**
- **캠프별 수비(Defender) → 공격로 합류(Laner) 스탯**:
  - **공성 거인 (`SiegeGiants`, 2기)**: Defender `3,000 HP` (`KillXP = 140` × 2) → Laner `1,800 HP`, `Period = 2.0s`
  - **투사 캠프 (`Bruiser`, 근접 기사 3 + 마법사 1)**: Defender 기사 `3,000 HP` (`KillXP = 100`), 마법사 `1,500 HP` (`KillXP = 150`) → Laner 기사 `3,300 HP` (`Damage = 60`, `Period = 1.25s`), 마법사 `1,500 HP`
  - **우두머리 (`JungleGraveGolem`, 1기)**: Defender `16,000 HP` (`KillXP = 750`, `Period = 1.0s`) → Laner `19,000 HP`, **`Damage = 400`**, `Period = 1.0s`

### 1.5 전장 모듈 및 오브젝트 스크립트 실측 (`heroesmapmods/battlegroundmapmods/`)
추출된 30개 전장 모듈 중 핵심 오브젝트 트리거 스크립트에서 확인된 공통 패턴 및 전장별 고유 메커니즘:
- **공통 예고 시간(`ObjectivePreviewDelay_C`)**: **`30.0`초** (`Battlefield of Eternity`, `Hanamura`, `Infernal Shrines`, `Sky Temple`, `Towers of Doom`, `Volskaya`, `Warhead Junction` 전부 30초 예고 후 활성화)
- **전장별 스크립트 규모 및 고유 메커니즘**:
  - `alteracpass` (`libmmap.galaxy`, 172 KB): 포로 구출 점령 → 3라인 기병대 소환 및 아군 강화
  - `battlefieldofeternity` (`libmlbd.galaxy`, 172 KB): 중앙 불멸자 1:1 결투 (`DuelPreviewDelay = 30s`) → 승자 불멸자가 잔여 체력 비율 보호막을 두르고 공격로 압박
  - `blackheartsbay` (`libbbay.galaxy`, 123 KB): 금화 수집·납품 → 포격으로 건물 직접 타격
  - `braxisholdout` (`libscho.galaxy`, 274 KB): 2개 신호기 점령 게이지 → 저그 웨이브(`zerglingsPerDropPod = 3`, `hydralisksPerDropPod = 1`) 대규모 푸시
  - `cursedhollow`: 공물 3회 수집 → 적 돌격병 체력 1 및 적 포탑·요새·성채 무력화(저주)
  - `dragonshire`: 상·하단 신단 동시 점령 → 중앙 용기사 탑승
  - `gardenofterror` (`libgrdn.galaxy`, 78 KB / `classic` 162 KB): 씨앗 3회 수집 → 3개 공격로 동시 정원 공포 소환
  - `hanamura` (`libmhmu.galaxy`, 106 KB + `libnpld.galaxy`, 60 KB): 화물 운송 → 적 구조물 자동 포격 (`WarningTimer = 30s`)
  - `hauntedmines` (`libmhtm.galaxy`, 144 KB): 지하 광산 해골 수집 → 양 팀 무덤 골렘 동시 소환
  - `infernalshrines` (`libmshe.galaxy`, 138 KB): 신단 수호자 처치 경쟁 (`ShrineTimerWarning = 15s`, `PreviewDelay = 30s`, `AffixTimer = 60s`) → 속성 응징자 소환
  - `skytemple` (`libmlcp.galaxy`, 179 KB): 사원 점령 (`PreviewDelay = 30s`) → 적 건물 레이저 포격
  - `tombofthespiderqueen` (`libmsoc.galaxy`, 168 KB): 보석 수집·납품 → 3라인 거미 시종 소환 (`SandGolemInitial = 174s`, `DeathTimer = 290s`)
  - `towersofdoom` (`libmtod.galaxy`, 215 KB): 제단 점령(`PreviewDelay = 30s`, 6요새 전점령 시 `SixCapDelay = 2s`) → 핵 직접 공격 불가, 제단/요새 사격으로 핵 체력(40) 차감
  - `volskayamechanics` (`libvlsk.galaxy`, 124 KB + `libvolv.galaxy`, 41 KB): 거점 점령(`DecayDelay = 5s`, `PreviewDelay = 30s`) → 2인 탑승 트리글라브 수호자(`vehicleStartingDuration = 50s`, 회차당 `+3s`)
  - `warheadjunction` (`libmsc2.galaxy`, 149 KB): 핵탄두 수집(`PreviewDelay = 30s`, `PickupReminder = 20s`) → 플레이어 액티브 핵 투하

---

## 2. 직접 관찰 (오브젝트 중심 매크로 구조)

- 용병 캠프와 전장 오브젝트가 모두 `mapmechanicslib.galaxy`의 공통 프레임워크(`libMapM_gv_jungleCreepCamps`, `lv_mercOrderMercCampPathing`, `lv_aIGoalLink`) 위에 구축되어 있으며, 각 전장은 이 프레임워크를 상속해 오브젝트 생성·점령·보상 로직만 `libM*.galaxy`로 얹는 모듈형 아키텍처를 취한다.
- 공격로의 투석기 사거리(`11.0`)가 포탑(`7.75`)과 요새/성채/핵(`8.0`)보다 길게 설계되어 있어, 성채가 1개라도 파괴되면 방치된 공격로가 자동으로 핵에 지속 압박을 가하는 "소프트 타임리밋" 역할을 수행한다.

---

## 3. 해석/추정

- **30초 공통 예고 타이머 + 60초 분당 스케일링 + 치유의 샘 120초 쿨다운**: 오브젝트 예고 30초 전에 치유의 샘을 미리 마셔 두거나 용병 캠프(공성 30초 최초 생성 / 150초 리스폰)를 타이밍 맞춰 점령해 오브젝트 교전 중 상대 라인을 압박하는 "매크로 타이밍 게임"이 이 고정 타이머들의 조합에서 자연스럽게 탄생한다.
- **5대 전장 아키타입**: 15개 전장이 외형은 달라도 내부적으로는 **① 푸셔 소환형, ② 직접 포격형, ③ 전역 저주형, ④ 탑승 병기형, ⑤ 소모품 획득형**의 5개 템플릿으로 환원된다.

---

## 4. 자체 기획 (Godot/PlayForge MOBA 전장 프로토타입 설계)

1. **MVP 1번 전장 (2라인 또는 3라인 표준 아레나 — 푸셔 소환형)**:
   - 돌격병 30초 주기(근접 3 / 마법사 1[구슬] / 원거리 3), 요새(`17,380`) → 성채(`22,550`) → 핵(`14,000 + 보호막 7,000`), 치유의 샘(`120s CD`, 20초간 HP 39% / MP 31.2%), 용병 2종(공성 2기, 투사 4기)을 기본 뼈대로 구현.
   - 첫 전장 오브젝트는 **30초 예고 → 중앙 거점 점령 → 승자 라인 푸셔(불멸자/응징자형 보스) 소환** 구조로 구현하면 `mapmechanicslib`의 핵심 재미 루프를 가장 적은 리소스로 검증할 수 있다.
2. **모듈형 `BattlegroundMechanic` 인터페이스**: Godot 씬에서 `on_match_tick(sec)`, `spawn_objective_preview()`, `on_objective_captured(team)` 훅만 교체하면 5대 전장 아키타입을 모두 플러그인처럼 확장할 수 있다.
