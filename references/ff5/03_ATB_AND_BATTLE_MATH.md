# Final Fantasy V ATB·전투 공식·상태이상 실측 분석 (`03_ATB_AND_BATTLE_MATH`)

작성일: 2026-11-29  
데이터 출처: `master_assets_all_*.bundle` (`game_constant_int.csv`, `ability.csv`, `command.csv`, `condition.csv`, `weapon.csv`, `armor.csv`, `function.csv`) + `global-metadata.dat` (IL2CPP v24)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (IL2CPP 전투 엔진 아키텍처)

`global-metadata.dat`에서 확인된 전투/ATB 핵심 클래스 및 모듈 계층:

- **ATB 진행 엔진**:
  - `BattleProgressATB` / `BattleProgressATBFF0` / `BattleProgressATBFF6`
  - `ATBCalc`, `ATBCalcCoefficient`, `ATBCalcEnemyCoefficient`, `ATBCalcBossEnemyCoefficient`, `ATBGaugeMax`, `ATBSpeed`, `ATBTotalAmount`, `ATBTotalCoefficient`, `CalcATBProgressCycleForVital`, `ChangeATBGaugeByUnitData`
  - UI 연동: `BattleATBGauge`, `BattleATBOrderUiStack`, `BattleATBView`, `ATBBattleType` (Active / Wait 전환)
- **전투 계산 및 FF5 특화 오버라이드 (`Serial.FF5.Calc` / `Last.Battle.Function`)**:
  - 공통 실행기: `BattleDamageCalculation`, `BattleCalculationInstanceManager`, `ActFunctionBase`, `ActFunctionProvider`, `BattleConditionFunctionManagement`
  - FF5 전용 오버라이드: `BattleActExectionFF5`, `ClacExecuteFF5`, `FightActFunctionFF5`, `AimFF5`, `DanceActFunctionFF5`, `ThrowFF5ActFunction`, `AddConditionFunctionFF5`, `JumpConditionFunctionFF5`, `DoomConditionFunctionFF5`, `MineralizationConditionFunctionFF5`, `ReflexConditionFunctionFF5`, `ShellDyingConditionFunctionFF5`, `StopFF5*`, `FF5ActSelectConfusion`, `BattleFunction20FF5`, `BattleFunction52FF5`

---

## 2. 직접 관찰 (마스터 테이블 실측 수치)

### 2.1 ATB 및 전투 전역 상수 (`game_constant_int.csv`)
| 상수 키 | `value1` | `value2` | 의미 (관찰/해석) |
|---|---:|---:|---|
| `ACCUMULATION_ATB_NORMAL` | 0 | 50 | 일반 전투 시작 시 아군 초기 ATB 게이지 랜덤 범위 (0~50%) |
| `ACCUMULATION_ATB_BACK_ATTACK` | 0 | 25 | 백어택 시 아군 초기 ATB 범위 (0~25%) |
| `ACCUMULATION_ATB_PREEMPTIVE_ATTACK` | 100 | 100 | 선제공격 시 아군 초기 ATB 100% 즉시 충전 |
| `ENEMY_ACCUMULATION_ATB_NORMAL` | 0 | 50 | 일반 전투 시작 시 적군 초기 ATB 범위 (0~50%) |
| `ENEMY_ACCUMULATION_ATB_BACK_ATTACK` | 75 | 100 | 백어택 시 적군 초기 ATB 범위 (75~100%) |
| `ENEMY_ACCUMULATION_ATB_PREEMPTIVE_ATTACK` | 0 | 25 | 선제공격 시 적군 초기 ATB 범위 (0~25%) |
| `BATTLE_BOSS_ATB_RATE` | 60 | 60 | 보스 개체 ATB 진행 속도 계수 (`ATBCalcBossEnemyCoefficient` 연계) |
| `BATTLE_WAITING_TIME_RATE` | 2 | 0 | 전투 대기(Wait/영창) 시간 배율 |
| `BATTLE_ESCAPE_COOL_TIME` | 340 | 0 | 도주 판정 쿨타임 틱 |
| `ENEMY_CONTINUOUS_ACT_TIMES_LIMIT_1..9` | 1..6 | 0 | 적 개체 수(1~9마리)별 연속 행동 제한 상한 (1마리=1, 2=2, 3=3, 4~5=4, 6~7=5, 8~9=6) |
| `MAX_HIT_VALUE` | 9999 | 0 | 단일 히트 최대 데미지 캡 |
| `MAX_ATTACK` / `MAX_DEFENSE` | 255 | 0 | 물리·마법 공/방 상한 |
| `MAX_EVASION_RATE` / `MAX_CRITICAL_RATE` | 100 | 0 | 회피/마법회피/치명타 상한 (%) |
| `MAX_ACCURACY_RATE` | 99 | 0 | 명중률 상한 |

### 2.2 어빌리티 테이블 (`ability.csv`, 997행)
- **주요 컬럼**: `type_id`, `attribute_id`, `system_id`, `use_value`(MP/소모치), `standard_value`(기본 위력), `attack_count`, `accuracy_rate`, `invalid_reflection`(리플렉 관통), `invalid_boss`(보스 면역), `ability_wait`(영창 대기), `battle_function_group_id`, `process_prog`, `data_a/b/c`
- **`system_id` 분포 (4계열)**: `3` (428개), `2` (317개), `5` (201개), `1` (51개) — 물리/마법/특수/아이템·기타 분류
- **`attribute_id` 분포 (8대 속성 + 무속성)**: 무속성 `0`(856개), 속성 `1`~`8`(총 141개: 화염·냉기·번개·독·성·대지·바람·수)
- **`type_id` 상위 분포**: `13`(192개, 적 전용 기술 등), `35`(185개), `3`(168개), `2`(75개), `9`(68개), `504`(63개), `505`(60개), `1`(60개)

### 2.3 상태이상·버프 테이블 (`condition.csv`, 102행)
- **`system_type` 분포**: `4`(52개, 특수/내부 상태·출혈 등), `2`(25개, 버프: 헤이스트·프로테스·셸·리플렉·리제네·블링크·버서크·약사 조합 버프), `1`(19개, 주요 디버프: 전투 불능·침묵·수면·마비·혼란·노화·좀비·뮤트), `3`(6개, 시간/ATB 제어 디버프: 슬로우·스톱·죽음의 선고)
- **해제 조건(`until_type`)**: 총 14종 (`2`: 56건 전투 종료 시 해제, `3`: 17건 전투 후 유지, `8`: 7건 물리 피격 시 해제 — 수면/혼란/블링크, `22`: 4건 시간 경과 — 스톱, `23`: 리플렉, `25`: 마비, `26`: 출혈, `28`: 침묵 등)
- **특수 플래그**: `recovery_invalid`, `attack_target`, `game_over_target`(전멸 판정 포함 여부), `state_cover_unavailable`(감싸기 불가 여부)

### 2.4 무기(`weapon.csv`, 108종) 및 방어구(`armor.csv`, 83종)
- 무기 카테고리(`category_type`): 총 16종 (검·기사검·단검·창·도끼·칼·로드·지팡이·활·하프·채찍·방울·투척 등)
- 최고 공격력 무기: `브레이브 블레이드` (`ID=37`, `ATK=150`, `WT=0`, `ACC=100`) — 도주 횟수에 따른 공격력 감소 특수 로직과 연동

---

## 3. 해석/추정

1. **FF5 특유 메카닉의 코드-데이터 경계**:
   - 일반 공격/마법/회복의 90% 이상은 `ability.csv`의 `standard_value`, `battle_function_group_id`, `condition_group_id` 조합으로 데이터 드리븐 처리된다.
   - 반면 FF5 고유의 예외 규칙(`점프` 중 무적/착지, `춤추기` 랜덤 4종, `죽음의 선고` 카운트다운, `노화` 스탯 지속 감소, `리플렉` 반사, `빈사 시 셸(마법 배리어)`, `스톱` 레벨/안전 체크, `던지기`)은 `Serial.FF5.Calc` 및 `*FF5` 전용 함수 클래스로 오버라이드되어 있다.
2. **적 연속 행동 제한(`ENEMY_CONTINUOUS_ACT_TIMES_LIMIT_1..9`)**: 적이 다수(최대 9마리)일 때 ATB가 동시에 가득 차 플레이어가 일방적으로 9연타를 맞는 현상을 완화하기 위해, 살아있는 적 수에 따라 연속 행동 횟수 캡(1~6회)을 두는 Pixel Remaster의 보정 메커니즘으로 해석된다.

---

## 4. 자체 기획 (Godot 포팅 설계 시 반영 포인트)

- **ATB 스케줄러**: 단위 시간 `dt`에 대해 `gauge += speed_coeff * (haste/slow) * dt`로 진행하되, **Wait 모드**에서는 서브메뉴(마법/아이템/타겟 선택) 진입 시 게이지 적산을 일시 정지하는 상태 플래그를 둔다.
- **액션 파이프라인**: `Command` → `Ability` → `FunctionGroup(데미지/회복/상태부여)` → `ConditionHooks(리플렉·감싸기·카운터·잡아막기)`의 4단계 이벤트 훅 체인으로 구성하면 FF5 특유의 콤보(마법검+이도류+난사, 연속마법, 흉내내기)를 깔끔하게 재현할 수 있다.
