# Final Fantasy VI Pixel Remaster IL2CPP ARM64 정밀 수식 추출 분석

작성일: 2026-11-29  
근거 원본:
- `artifacts/ff6-extracted/logic/il2cpp/libil2cpp.so` (`arm64-v8a`, `Assembly-CSharp.dll` `Il2CppCodeGenModule @ 0x2D14C38`)
- `artifacts/ff6-extracted/logic/il2cpp/disasm_ff6_core_annotated.asm` (`146`개 메서드 `llvm-objdump` 디스어셈블 + 호출 대상/부동소수점 상수 자동 주석)
- `artifacts/ff6-extracted/data/compiled/constants.json` (`game_constant_int.csv`)

> 본 문서는 ARM64 기계어 명령어(`fmul`/`fdiv`/`fadd`/`fcmp`/`bl`)와 `.rodata` 리터럴 상수에서 직접 확인한 **실측 사실**을 기록한다.

---

## 1. ATB 게이지 증가 공식 (`Last.Battle.BattleProgressATBFF6.ATBCalc`, RVA `0x100E0CC`)

### 확인된 상수 및 어셈블리 연산 (`0x100e168` ~ `0x100e660`)
- 마스터 상수 (`game_constant_int.csv`):
  - `ATB_TOTAL_AMOUNT = 550` (행동 가능 만충치)
  - `ATP_COEFFICIENT = 21` (아군 기본 계수), `ENEMY_ATP_COEFFICIENT = 12` (적 기본 계수)
- 리터럴 상수: `1.0`, `10.0`, `30.0`, `100.0` (`@0x23030DC`)
- 핵심 연산 흐름:
  1. 속도 비율(`s9`): `((agility / baseCoeff) + 1.0) / (battleSpeedOption / 10.0)`
  2. 프레임당 ATB 증분(`s0`):
     $$\Delta\text{ATB} = \frac{\text{atpCoeff}}{100.0} \times \left(s_9 \times (\text{statusMult} \times 30.0) \times \text{speedDiameter}\right) \times \text{timeSpeedCorrection}$$
     - `statusMult`: 통상 `1.0`, 헤이스트(`ProgressCycleHeistCoefficient`) 가속, 슬로우(`ProgressCycleSlowCoefficient`) 감속.

---

## 2. 영창/대기 시간 공식 (`BattleProgressATBFF6.GetChantingTime`, RVA `0x100E6B8`)

### 확인된 어셈블리 연산 (`0x100ea2c` ~ `0x100ea54`)
- 입력값: `abilityWait` (`Ability.get_AbilityWait()`), `agility`, 상태이상 배율 `statusMult` (헤이스트 `2.0`, 슬로우 `0.5`, 통상 `1.0`), 전투 속도 스케일 `battleSpeedScale`
- 예외 분기: `KillingSwordProvider.IsKillingSwordCommand(command)` (카이엔 필살검 대기 게이지 별도 처리)
- 최종 공식:
  $$T_{\text{chant}} = \frac{\text{abilityWait} \times 20.0}{((\text{agility} \times 0.5) + 20.0) \times \text{statusMult} \times \text{battleSpeedScale}}$$

---

## 3. 빈사 필살기 발동 조건 (`BattleProgressATBFF6.CheckAndChangeDyingSpecialAbility`, RVA `0x100D484`)

### 확인된 분기 및 리터럴 상수 (`0x100d57c` ~ `0x100d700`)
1. **최소 경과 시간**: `dyingSpecialAbilityCurrentTime >= 25.6`초 (`.rodata @0x24584DC` = `25.6f`, 원작 FF6 25.6초 규칙 그대로 이식)
2. **행동 조건**: 선택 어빌리티 `Ability.Id == 1` (일반 `공격`) 및 금지 상태이상(`CantUseDyingSpecialAbilityConditions`) 미보유
3. **캐릭터 제한**: `characterStatusId <= 12` (`cmp w23, #0xc` — 메인 12인만 보유, 고고·우마로 제외)
4. **빈사 HP 비율**: `currentHP / maxHP <= 1.0 / RATE_HAVE_NEAR_DEATH` (`RATE_HAVE_NEAR_DEATH = 8` → **HP 12.5% 이하**)
5. **확률 판정**: `CommonUtility.GetRand(max)` 난수 판정 통과 시 일반 공격을 캐릭터 고유 빈사 필살기(`AbilityType.DyingSpAttack`)로 치환

---

## 4. 물리·마법 데미지 파이프라인 (`CalcExecuteFF6`)

### A. 물리 데미지 (`CalcExecuteFF6.PhysicalExecution`, RVA `0x1721DCC`, 22개 파라미터)
- 확인된 파라미터 시그니처:
  `user, target, userCharacterData, targetCharacterData, calcInfo, ability, item, mikiriBracelet, isEquipmentUltimaWeapon, isValiantKnife, userCorpsId, targetCorpsId, isUserLeader, isTargetLeader, isJumpAbility, abilityTypeId, isIgnoreCorps, contentFlagGroupId, attackPointCorrection, ignoreDefence, targetCount, isNotCorrectionAllAttackDamage`
- 확인된 주요 상수·호출:
  - **`0.00390625` (`1 / 256`, `@0x24589D4`)**: 원작 FF6 방어 감쇄 공식 $\text{damage} \times (255 - \text{def}) / 256$ 계수
  - **`1.5`**: 크리티컬 / 점프 / 특효 / 후열 등 1.5배 보정 계수
  - **`65536` (`@0x245B398`)**: 알테마 웨폰·고정소수점 스케일링 상수
  - 특수 무기/장비 분기: `mikiriBracelet`(간파의 팔찌), `isEquipmentUltimaWeapon`(알테마 웨폰), `isValiantKnife`(배리언트 나이프), `CalcExecuteCorrection.IsDiceWeapon`, `GetHawkEyeCorrectionValue`

### B. 마법 데미지 (`CalcExecuteFF6.MagicExecution`, RVA `0x1728D3C`, 25개 파라미터)
- 확인된 파라미터 시그니처:
  `user, target, userCharacterData, targetCharacterData, standardValue, calcInfo, accuracyRate, attributeArray, typeId, attackCount, isUserLeader, isTargetLeader, isItemAbility, isEquipAbility, numCount, fixType, baseHitRate, contentFlagGroupId, isScrollItem, ignoreDefence, isRecover, forceApplyDefenseCorrection, isCorpsCorrection, isNotCorrectionAllMagicDamage, damageFactor`
- 확인된 보정:
  - `CalcExecuteCorrection.GetAccessoryMagicCorrectionValue` (이어링·히어로 링 등 마법 배율 액세서리)
  - `1.5` (트랜스/속성 보정), `0.5` (전체화 분산·셸·반감 내성)
  - 속성 내성 처리: `CalcExecuteFF6.DamageAppliedResistanceAttribute` (RVA `0x1728510`)

---

## 5. Godot 4.7.2 (`AtbScheduler.gd` / `FormulaEngine.gd`) 직접 반영 포인트

- `AtbScheduler.gd`: 위 `ATBCalc` + `GetChantingTime` + `25.6s / 12.5% HP` 빈사 필살기 공식을 그대로 GDScript 상수·함수로 옮기면 FF6 원작과 동일한 전투 템포가 재현된다.
- `FormulaEngine.gd`: 물리 방어 감쇄 `(255 - def) / 256.0`, 전체화 `0.5x`, 크리티컬/트랜스 `1.5x`, 특수 무기 플래그(`ignore_defense`, `ultima_hp_scale`, `valiant_missing_hp`, `dice_fixed`)를 데이터 플래그로 분리해 구현한다.
