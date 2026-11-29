# Final Fantasy VI Pixel Remaster 전투·ATB·공식 및 FF6 고유 메카닉 분석

작성일: 2026-11-29  
근거 원본:
- `assets/bin/Data/Managed/Metadata/global-metadata.dat` (IL2CPP v24.2 심볼·필드·메서드 덤프)
- `assets/assetpack/master_assets_all_159cb96e89e23e924e3e0fc0ec6bce68.bundle` (96종 CSV)
- `assets/assetpack/battleextradata_assets_all_db685e7131b6401522b647bfe8a89760.bundle` (`battle_extra_data.json`)
- `assets/assetpack/misc_assets_all_43ed904c7bf9f81d28b2588384b2ed7f.bundle` (`serial_misc_assets.json`)

> 본 문서는 IL2CPP 메타데이터와 추출 JSON/CSV의 **확인된 사실**과 **해석(전투 파이프라인 구조)**을 구분해 기록한다.

---

## 1. 확인된 사실: 전투 오케스트레이션 및 플러그인 아키텍처

`Last.Battle`은 `BattlePlugManager`(필드 35개)를 중심으로 전투 하위 규칙을 플러그인(Plug)과 전략(Strategy)으로 분리한다.

### A. 전투 플러그인 (`Battle*Plug` / `CounterModule`)
- `BattlePopPlug`: 인카운트 진형 결정(`Calculation`, `GetWeight`, `IsForceSideAttack`) — 통상 `68%`, 백어택 `13%`, 선제 `13%`, 협공 `3%`, 사이드어택 `3%`
- `BattleProgressATB` → `BattleProgressATBFF6`:
  - 핵심 메서드: `InitATBGauge`, `ATBCalc`, `GetChantingTime`, `UpdateGauge`, `AddExtraGaugeStatus`, `UpdateExtraGaugeIncrease`
  - **빈사 필살기(Desperation Attack)**: `UpdateDyingSpecialAbilityCurrentTime`, `CheckAndChangeDyingSpecialAbility` (HP 빈사 상태에서 경과 시간 조건 충족 시 일반 공격이 캐릭터 고유 빈사 필살기로 치환)
  - `BattleUtility` 타이머 계수 필드: `ProgressCycleBaseCoefficient`, `ProgressCycleHeistCoefficient`(헤이스트), `ProgressCycleSlowCoefficient`(슬로우), `ProgressCycleVitalityCorrectionValue`
- `BattleATBOrderUiStack`: 복수 캐릭터의 ATB가 동시에 찼을 때 입력 대기열 관리(`Add`, `Remove`, `Swap`)
- `CounterModule`: `InitCounterAI`, `SetCounter`, `SetRecevieAbility`, `SetFinalAttack`, `SetRecoveryCounter`, `ExecuteCounter` — 몬스터 AI의 반격·파이널 어택 훅
- `BattleAddExpPlug`: 경험치(`GetExp`), 마법 습득치(`GetAp`), 길(`GetGil`) 집계
- `BattleItemDropPlug` / `BattleStealItemPlug`: 드랍·훔치기 추첨(`88%` 일반 / `12%` 레어)

### B. 행동 선택 전략 패턴 (`ActSelect*`)
전투 유닛의 행동 선택기는 `ActSelectBaseController`를 상속하는 전략 객체로 교체된다.

| 클래스 | 역할 (FF6 대응 메카닉) |
|---|---|
| `ActSelectPlayer` / `ActSelectAuto` | 수동 커맨드 입력 / 자동 전투 |
| `ActSelectEnemy` / `ActSelectEnemyController` | 몬스터 AI 스크립트(`SyncAI`·`Counter`·`FinalAttack`·`FirstAttack`) 연동 |
| `ActSelectAutoCayenne` | **카이엔 필살검(Bushido)** 게이지 자동/선택 실행 |
| `ActSelectDance` | **모그 춤(Dance)** 지형 4기술 랜덤 반복 |
| `ActSelectRampage` | **가우 날뛰기(Rage)** 몬스터 행동 패턴(`like_a_monster_fight_attack_params` `384`건 + `rage_ability_random_group_id`) |
| `ActSelectSketch` / `ActSelectManipulate` | **릴름 스케치** / **조종하기** (`not_manipulate_monster_list` `153`종 면역) |
| `ActSelectUmalo` | **우마로** AI 전용 자동 행동(장비 액세서리에 따라 몸통박치기/아군 던지기) |
| `ActSelectWildFang` | **섀도 인터셉터** 반격(`CheckInterceptorCounterOccurrence`) |
| `ActSelectColosseum` | **용의 목 콜로세움** 자동 전투(`IsUsableCommand`, `GetAutoSelectAbility`) |
| `ActSelectQuick` | **퀵(Quick)** 2연속 행동(`IsNotCountAct`) |
| `ActSelectBersak` / `ActSelectZombie` | 버서크·좀비 상태 강제 행동 |
| `FF6ActSelectConfusion` | 혼란 상태 행동 + **광신자의 탑 전용 규칙(`SetMemberActDataInTowerOfZealots`)** |

---

## 2. 확인된 사실: 데미지 계산 파이프라인 및 Provider 주입

`Last.Management.BattleCalculationInstanceManager`가 `IBattleCalculationProvider` 구현체(`CalcExecuteFF6`)를 주입한다.

### 핵심 계산 클래스
- **`CalcExecuteFF6`**:
  - `PhysicalExecution` (물리), `MagicExecution` (마법), `RecoveryExection` (회복), `AddConditionExection` (상태이상 부여), `UniqueExection` (특수 공식), `ThrowExecution` (던지기), `StealExecution` (훔치기), `AdditionalAttack` (추가타), `DamageAppliedResistanceAttribute` (속성 약점/반감/무효/흡수 적용)
- **`CalcExecuteCorrection`** (장비/액세서리/특수 무기 보정):
  - `GetAccessoryPhysicalCorrectionValue`, `GetAccessoryMagicCorrectionValue`
  - `IsUseMpCriticalOccurrence` (MP 소비 확정 크리티컬 무기)
  - `IsIgnoreDefenceItem` (방어 무시 무기/장비)
  - `IsDiceWeapon` (다이스·이카사마 다이스 고정 공식)
  - `GetHawkEyeCorrectionValue` (호크아이 비행 특효)
  - `IsNomarlAttackHealWeapon` (치유의 지팡이 등 회복 무기)
  - `IsIgnoreRearguardAttackAbility` (후열 감쇄 무시)
  - `IsEquipBloodSword` (블러드 소드 흡수), `IsEquipNonDmageWeapon`
- **`Serial.FF6.Calc.FunctionProvider`** & **`UniqueUpdateParameterProvider`**:
  - `IsMagicSealSwordTargetAct` (**셀리스 마봉검** 흡수 대상 판정)
  - `CheckAndChangeStealAttackAbility` (**약탈** = 공격 + 훔치기)
  - `CreateAlwaysCriticalFightActData` (갓파 확정 크리티컬 등)
  - `CreateJumpDownActFunction` (용기사의 신발 점프 착지)
- **`Serial.FF6.Battle.*`** (FF6 전용 오버라이드):
  - `AddConditionFunctionSerial.CheckOverrideUnnableFightToUndead` / `RecoveryFunctionSerial.CheckHealToUndead` (언데드 즉사·회복 반전)
  - `BattleActExectionSerial.CheckAndSetLearningAbility` (스트라고스 청마법 `습득한 기술` 피격 학습)
  - `RecoveryConditionFunctionFF6.RestoreEquipmentCondition` (`equipment_recovery_conditions` 기반 리본 등 장비 상태이상 자동 복구)
- **`Last.Battle.Damage.*`** (14개 클래스): 개발팀의 사내 데미지 시뮬레이터(`DamageCalcExecuteController`, `CountTrialsController`)가 바이너리에 그대로 포함되어 있다.

---

## 3. 확인된 사실: `Serial.FF6.ProcessProgName` (44종 특수 공식 훅)

`ability.csv`(40종)와 `weapon.csv`(8종)의 `process_prog` 컬럼은 `Serial.FF6.ProcessProgName` 상수(`44`개)와 1:1 매핑되어 데이터에서 특수 공식을 호출한다.

| 분류 | `ProcessProgName` 심볼 (CSV 확인) | FF6 대응 메카닉 |
|---|---|---|
| **특수 무기 (`weapon.csv`)** | `ADD_MAGIC`(19건), `ASSASIN_WEAPON`(4), `HAWK_EYE`(2), `THIEFS_KNIFE`(1), `SWORD_THAT_CUTS_IRON`(1), `DICE`(1), `CHEAT_DICE`(1), `UltimaWeapon`, `AlwaysCriticalForKappa` | 속성 검 추가 마법 발동, 어쌔신 대거 즉사, 호크아이, 도적의 나이프, 참철검, 다이스/이카사마 다이스, 알테마 웨폰 |
| **레벨·스탯·고정 공식** | `Level`, `Level5`, `LevelRandomHoly`, `SameLevel`, `FixedDamage`, `WalkCount`, `FlareStar`, `Dischord`, `Chakra`, `GilThrow`, `Multiply`(146건) | 레벨 5 데스·레벨 4 플레어·레벨 3 컨퓨·레벨? 홀리, 바늘 천 개, 보수 데미지, 플레어 스타, 불협화음, 차크라, 동전 던지기 |
| **소환·마법·특기** | `Golem`, `ForceField`, `BarrierChange`, `Sketch`, `SmEraser`, `SmRagnarok`, `SmRagnarokItem`, `StealAttack`, `ThrowPlayer`, `Move`, `GastSmoke`, `ATBChange`, `DRAGON`, `CHADSWITCH` | 골렘 물리 배리어, 포스 필드(속성 무효화), 배리어 체인지, 스케치, 데존/스니즈 제외, 라그나로크(아이템 변화), 약탈, 우마로 아군 던지기, 차다누크 폼 전환 |
| **보스전 변수 연동** | `ADD_VARIABLE_CALC`(69), `SET_VARIABLE_CALC`(28), `ADD_VARIABLE_CALC_TWO_DIMENTIONAL`(6), `CRANE_BATTLE_VARIABLE_CALC`(9), `VARGAS_BATTLE_VARIABLE_CALC`(3), `IFRIT_SHIVA_BATTLE_VARIABLE_CALC`(2), `ALIVE_PLAYER_TO_USE_TAKOASHI`(3), `UseHamonTargetHeistPlayer`, `BattleForce`, `BattleForceOnSave`, `NoselectRemove` | 크레인, 바르가스(폭렬권 튜토리얼), 이프리트&시바, 오르트로스 문어발 등 보스 기믹 상태 변수 갱신 |

---

## 4. 확인된 사실: 핵심 Enum 체계 및 FF6 고유 데이터 테이블

### A. 마스터 CSV 해석용 핵심 Enum (`Last.Defaine.*`)
- **`AttributeTypeFF6` (9)**: `Non`, `Flame`(화), `Cold`(빙), `Thunder`(뇌), `Earth`(지), `Water`(수), `Poison`(독), `Holy`(성), `Wind`(풍)
- **`ResistanceAttributeType` (10)**: `Normal`, `Weak`, `Half`, `Invalid`, `Absorption`, `Special`, `Active`, `DoubleWeak`, `DoubleHalf`, `AbsorptionWeakPhysics`
- **`AbilityRangeType` (20)**: `SingleMember`, `AllMember`, `SingleEnemy`, `AllEnemy`, `Self`, `OneSide`, `OneSideSingle`, `OneSideAll`, `All`, `AllOtherSelf`, `RandomEnemy`, `EnemySide`, `RouletteOfDeath`, `AllEnemyBySide`, `TargetFemaleOnly`, `TargetMaleOnly`, `OneSideStartAll`, `EnemySideStartAll` 등
- **`ConditionType` (162)** & **`ConditionUntilType` (19)**: `Defend`, `Dying`, `UnableFight`, `Silence`, `Sleep`, `Paralysis`, `Blind`, `Poison`, `Mineralization`(석화), `Confusion`, `Transparent`(투명), `Blink`(분신), `Heist`, `Slow`, `Stop`, `Proteus`, `Regeneration`, `Leviteto`, `Kappa`(갓파), `Bersak`, `Zombie`, `Reraise`, `Freeze`, `MagicSealSword`, `Trance`, `AirAnchor`, `TowerOfZealots` 등. 해제 조건은 19종(`NextTurn`, `Time`, `HitCountForPhysical`, `HitCountForMagic`, `HpRaito`, `Turn`, `TargetedUnitDead`, `NextAct` 등).
- **`FunctionType` (77)** & **`Last.Battle.Function` (110클래스)**: `Recovery`, `Physical`, `Magic`, `PersistenceParameterFixed/Range`, `AddCondition/Multi`, `RecoveryCondition/Multi`, `Absorption`, `MagicDuplation`, `Dispel`, `ChangeMonsterMaster`, `LearningAbility`, `ThrowItem`, `StealItem`, `Terrain`, `CommandChange`, `MagicAbsorption`, `PhysicsAbsorption`, `PowerDependentMagic` 등.
- **`SpecialAbilityCommandId` (11)**: 매슈 필살기(Blitz) 8방향 커맨드 입력(`LeftArrow` ~ `LeftDownArrow`, `ActionKey`, `SwitchLeft`, `SwitchRight`).

### B. 마석(에스퍼) 27종 및 성장 보너스 (`Serial.FF6.Management.MagicStoneData`)
- `content.csv`(`type_id=9`)에 원작 27종 마석 전원(라무~알테마 웨폰/바하무트/크루세이더/라이딘)이 등록되어 있으며, `learning.csv`(`type_id=2`, `92`행)가 각 마석별 마법 습득 배율(`×1`~`×20`)을 정의한다.
- 레벨업 시 마석 스탯 보너스(`HP+10%/30%/50%`, `힘+1/+2`, `마력+1/+2`, `민첩+1/+2` 등)는 `Serial.FF6.Management.MagicStoneData` (`ParamterTypeList`, `ParameterValueList`, `GetBonusBaseValue`)가 관리한다.

### C. `battle_extra_data.json` & `serial_misc_assets.json` FF6 전용 테이블
| 키 | 파일 | 건수 | 용도 |
|---|---|---:|---|
| `add_ability_weapon` | `battle_extra_data` | `19` | 공격 시 확률(`ability_per=25%` 등)로 추가 마법 발동하는 무기 목록 |
| `shield_change_ability` | `battle_extra_data` | `22` | 배리어 체인지 / 속성 방패 색상 RGB 및 대응 어빌리티 매핑 |
| `monster_exchange_item` / `weight` | `battle_extra_data` | `272` / `7` | 라그나로크 아이템 변화(Metamorphosis) 4슬롯 결과 테이블 및 성공 가중치 |
| `not_manipulate_monster_list` | `battle_extra_data` | `153` | 조종하기 면역 몬스터 ID 목록 |
| `side_attack_offset` | `battle_extra_data` | `277` | 사이드어택 시 몬스터 파티별 X 좌표 보정 |
| `beast_field_encount_table` | `serial_misc_assets` | `55` | 야수원(Veldt) 55개 조우 그룹 순환 테이블 |
| `like_a_monster_fight_attack_params` | `serial_misc_assets` | `384` | 가우 날뛰기(`Rage`) 시 몬스터별 물리 공격 무기/모션 매핑 |
| `equipment_recovery_conditions` | `serial_misc_assets` | `6` | 리본 등 상태이상 방지/회복 장비 매핑 |
| `not_counter_ability_id` | `serial_misc_assets` | `3` | 반격 트리거를 유발하지 않는 예외 어빌리티 ID (`696, 1140, 1262`) |

---

## 5. 해석: Godot/PlayForge 전투 엔진 이식 설계 핵심

1. **ATB 루프 분리**: `BattleProgressATB`처럼 게이지 축적(`550` 만충, `Speed`·`Haste`·`Slow` 계수 적용)과 행동 실행 큐를 분리하고, 입력 대기 중 ATB 정지(Wait 모드) vs 진행(Active 모드)을 단일 플래그로 제어한다.
2. **데이터 + 소수 훅 패턴**: `1,530`개 어빌리티를 전부 개별 코드로 짜는 대신 `FunctionType` 기본 실행기 + `ProcessProgName` 같은 소수(약 20~40개) 특수 훅 딕셔너리 + `ActSelect` 전략 패턴으로 조합하면 유지보수와 밸런싱이 압도적으로 쉬워진다.
