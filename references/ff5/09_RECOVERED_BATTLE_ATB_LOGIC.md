# Final Fantasy V Pixel Remaster 전투·ATB·데미지·AI VM 로직 복원 명세 (`09_RECOVERED_BATTLE_ATB_LOGIC`)

작성일: 2026-11-29  
근거 바이너리/데이터: `artifacts/ff5/logic/libil2cpp.so` (`arm64-v8a`), `global-metadata.dat` (IL2CPP v24.2), `artifacts/ff5/logic/disasm/*.asm`, `artifacts/ff5/logic/disasm/calc_formulas/*.asm`, `master/{game_constant_int,ability,monster,attribute_group}.csv`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **ARM64 역어셈블리에서 직접 검증한 실측 사실**과 이를 복원한 **원작 호환 구현 로직(`ff5-battle-engine.js`)**을 기록한다.

---

## 1. 확인된 사실 — ATB(Active Time Battle) 진행 공식 복원

### 1.1 실측 상수 (`game_constant_int.csv` × IL2CPP String Literals `[1314..1325]`)
| 키 이름 | 실측값 (`v1`, `v2`) | 용도 |
|---|---:|---|
| `ATP_COEFFICIENT` (`ID 326`) | `64`, `0` | ATB 기본 속도 분모 ($C_{\text{atb}}$) |
| `ENEMY_ATP_COEFFICIENT` (`ID 327`) | `100`, `0` | 일반 적 ATB 속도 계수 (100% = ×1.00) |
| `ENEMY_ATP_COEFFICIENT_BOSS` (`ID 401`) | `90`, `0` | 보스 적 ATB 속도 계수 (90% = ×0.90) |
| `BATTLE_BOSS_ATB_RATE` (`ID 340`) | `60`, `60` | 보스 개시/보정 ATB 비율 |
| `BATTLE_WAITING_TIME_RATE` (`ID 305`) | `2`, `0` | 영창/대기 시간 배율 |
| `BATTLE_ESCAPE_COOL_TIME` (`ID 362`) | `340`, `0` | 도주 판정 쿨타임 |
| `ACCUMULATION_ATB_NORMAL` (`ID 328`) | `0`, `50` | 일반전 아군 초기 ATB 랜덤 범위 (%) |
| `ACCUMULATION_ATB_PREEMPTIVE_ATTACK` (`ID 332`) | `100`, `100` | 선제공격 시 아군 초기 ATB 100% |
| `ACCUMULATION_ATB_BACK_ATTACK` (`ID 329`) | `0`, `25` | 백어택 시 아군 초기 ATB 0~25% |
| `ENEMY_ACCUMULATION_ATB_BACK_ATTACK` (`ID 335`) | `75`, `100` | 백어택 시 적 초기 ATB 75~100% |
| `ENEMY_CONTINUOUS_ACT_TIMES_LIMIT_1..9` | `1..6`, `0` | 생존 적 수별 적 연속 행동 캡 (`ActLimitEnemey @ 0xeea874`) |

### 1.2 ARM64 역어셈블리 실측 공식 (`Last.Battle.BattleProgressATBFF0.ATBCalc @ 0x10cf13c`)
`0x10cf19c`~`0x10cf6ec` 명령어 시퀀스(`sub`, `scvtf`, `fdiv`, `fadd 1.0`, `Monster.IsBoss`, `fmul 0.01f @0x223972c`, `fmov 30.0`, `fdiv 100.0 @0x222f5f0`)에서 복원한 정확한 프레임당 ATB 증가량(만충 `100.0`):

```js
// Last.Battle.BattleProgressATBFF0.ATBCalc (0x10cf13c) 원작 복원식
const effSpeed = unit.agility - unit.weight;
let s9 = effSpeed / 64.0 + 1.0; // ATP_COEFFICIENT = 64
if (unit.isEnemy) {
  const coeff = unit.isBoss ? 90 : 100; // ENEMY_ATP_COEFFICIENT(_BOSS)
  s9 *= coeff * 0.01;                   // .rodata @ 0x223972c = 0.01f
}
// s8 = IATBSpeedDiameter.GetSpeedDiameter() (Haste=2.0, Normal=1.0, Slow=0.5, Stop=0.0)
const deltaAtb = s9 * (statusSpeedMult * 30.0) * deltaTime * (battleSpeedSetting / 100.0);
```

- **Wait 모드(`BattleProgressATB.Update @ 0xee7380`)**: 플레이어가 커맨드 서브메뉴(마법·아이템·타깃 선택) 열람 중이거나 연출/행동 실행 중에는 ATB 적산을 정지한다.

---

## 2. 확인된 사실 — FF5 원작 데미지·회복·특수 공식 복원 (`Last.Battle.Calc.*`)

`Last.Battle.Calc` 네임스페이스 **90개 클래스** 중 핵심 24개 클래스를 `llvm-objdump`로 역어셈블리한 결과, SNES 원작 FF5의 비트 시프트 기반 정수 공식이 그대로 이식되어 있음을 실증했다.

### 2.1 공격력 (`CalcStatusGetAttack*`), 배율 (`CalcStatusGetMultiply*`), 방어력 (`CalcStatusGetDefense*`)
| 클래스 (ARM64 실측 연산) | 복원 공식 | 대표 적용 대상 |
|---|---|---|
| `CalcStatusGetAttack1` (`add #7; asr #3; add`) | $\text{Atk} = B + \text{rand}(0, \lfloor B/8 \rfloor)$ | 검·창·칼·지팡이 및 표준 마법(`ELEMENT_DAMAGE`) |
| `CalcStatusGetAttack9` (`asr #2; lsl #1`) | $\text{Atk} = 2\cdot\text{Lv} + B + \text{rand}(0, \lfloor B/4 \rfloor)$ | 격투/맨손 공격 |
| `CalcStatusGetAttack10` (`add #0xa`) | $\text{Atk} = \text{Lv} + 10$ | 사무라이 `동전 던지기(Zeninage)` |
| `CalcStatusGetAttack11` (`sub; asr #1`) | $\text{Atk} = \lfloor (\text{MaxHP} - \text{HP})/2 \rfloor$ | 빈사 비례 공격 |
| `CalcStatusGetMultiply5` (`mul; asr #8; add #4`) | $M = \lfloor (\text{Lv} \times \text{MAG}) / 256 \rfloor + 4$ | **표준 마법·회복 배율** |
| `CalcStatusGetMultiply10` (`mul; asr #7; add #2`) | $M = \lfloor (\text{Lv} \times \text{STR}) / 128 \rfloor + 2$ | **표준 물리 무기 배율** (검·창·도끼·칼) |
| `CalcStatusGetMultiply4 / 7 / 14` (`mul; asr #7; add #2`) | $M = \lfloor \text{Lv}\cdot\text{STR}/128 \rfloor + \lfloor \text{Lv}\cdot\text{AGI}/128 \rfloor + 2$ | 단검·활·닌자도·채찍 (힘+민첩 이중 스케일) |
| `CalcStatusGetMultiply11` (`asr #3; add #2`) | $M = \lfloor \text{Lv}/8 \rfloor + 2$ | 고정 레벨 스케일 기술 |
| `CalcStatusGetDefense3` (`asr #2`) | $\text{Def}_{\text{eff}} = \lfloor \text{Def} / 4 \rfloor$ | 도끼·망치 방어력 1/4 관통 |
| `CalcStatusGetMagicDefense2` (`asr #5`) | $\text{MDef}_{\text{eff}} = \lfloor \text{MDef} / 32 \rfloor$ | **플레어(`FLARE`) 마법방어 1/32 관통** |

### 2.2 `ability.csv` `process_prog` (80종) 및 `AddCalc*` 특수 공식
| `process_prog` / 클래스 | ARM64 실측 핵심 연산 | 원작 처리 규칙 |
|---|---|---|
| `ELEMENT_DAMAGE` / `AddCalcElement` | `mul; add #0xf; asr #4` (`/16`) | $(\text{Atk} - \text{MDef}) \times M$, 속성 약점 `×2`·강화 `×1.5`·반감 `×0.5`·무효 `0`·흡수 `-dmg`, 전체화 시 위력 50%(예외 `NotHalvedForAllAbilityId`) |
| `FLARE` | `CalcStatusGetMagicDefense2` (`asr #5`) | 마법방어 $\lfloor \text{MDef}/32 \rfloor$ 적용, 리플렉/셸 체크 후 초고화력 |
| `HEAL` / `AddCalcHeal` | `CalcStatusGetMultiply5` | $\text{Heal} = \text{Atk}_1 \times M_5$ (전체 시 50%, 언데드 대상 시 피해 역전 — `IsNotReverseUndeadDamage`로 예외 제어) |
| `GRAVITON` / `AddCalcHpRatio` | `mul; add #0xf; asr #4` | $\text{Dmg} = \lfloor \text{TargetHP} \times \text{Ratio} / 16 \rfloor$ (`그라비데=8/16`, `그라비가=14/16`, 보스 면역) |
| `AddCalcLevel` | `sdiv w10, w0, w8` | `TargetLv % N == 0` (레벨 5 데스, 레벨 4 그라비가, 레벨 3 플레어, 레벨 2 올드) |
| `DRAIN` / `ASPIL` | HP/MP 흡수 | 대상에게 피해를 주고 동일량 시전자 HP/MP 회복 (언데드 역전) |
| `DESION` | `A=accuracy` 즉사 판정 | 발도술·데존·참철검 (`invalid_boss=1`이면 보스 면역) |
| `MAGIC_SWORD1/2/3` | 무기 속성/상태 부여 | 검 공격에 속성·상태이상(드레인·바이오·플레어·브레이크 등) 중첩 |
| `HASTE_SLOW` / `SET_STATUS_A/B/C` | 상태이상 부여 | 프로테스(물리 방어/경감), 셸(마법 피해 반감), 리플렉(비관통 마법 반사), 헤이스트(`×2` ATB), 슬로우(`×0.5` ATB), 스톱(`×0` ATB) |

### 2.3 속성 내성 테이블 실측 (`attribute_group.csv`)
- `type_id = 1`: **약점** (×2.0, 예: 오메가 `res_attr=496` → 속성 `3` 번개)
- `type_id = 2`: **반감** (×0.5)
- `type_id = 3`: **무효** (0)
- `type_id = 4`: **흡수** (HP 회복, 예: 오메가 나머지 7속성 전부 `4`, 신룡 `res_attr=415` → 속성 `7` 성 `4`)

---

## 3. 확인된 사실 — 몬스터 AI VM 실행 모델 (`Last.Interpreter.BattleAICore`)

`monster_ai/*.json` (381개)의 실행 엔진은 코루틴 포인터(`pc`) 기반 상태 머신으로 동작한다.
- **턴 대기 (`SyncAI`)**: 몬스터 ATB가 `100`에 도달할 때까지 대기.
- **행동 테이블 (`StartTable` ~ `EndTable`)**: 내부의 `Act` 명령을 턴 순서대로 또는 `rValues` 가중치 확률로 실행 (`iValues` = `ability.csv` ID 목록).
- **모드·조건 분기 (`IsModeSelecting`, `IsMyCondition`, `IsUnitAlive`, `IsRecevieAbility`)**: 조건 만족 시 대상 라벨로 `JumpBattleAI`.
- **인터럽트 반격 (`CounterAct`, `DamagedCounterAct`, `CounterActByAbility`, `FinalAttackAct`)**: 피격 직후 또는 특정 어빌리티 수신 직후 즉시 반격 큐에 삽입(예: 오메가 피격 반격, 신룡 개막 타이달 웨이브 후 모드 1 전환).

---

## 4. 자체 기획 — 웹 전투 시뮬레이터 원작 엔진 적용

위 실측 공식을 외부 의존성 없는 순수 ES6 모듈 [ff5-battle-engine.js](file:///D:/Github/GoDotProjects-worktrees/Forge-Games-FF5/docs/game-research/ff5/skill-preview/ff5-battle-engine.js)로 그대로 구현하고, [battle-sim.js](file:///D:/Github/GoDotProjects-worktrees/Forge-Games-FF5/docs/game-research/ff5/skill-preview/battle-sim.js)에 탑재했다:
- **즉시 미리보기 모드** + **원작 실전 ATB 전투 모드(Active/Wait, 4인 커맨드 입력, 전열/후열, 원작 `sc_ai_*.json` 몬스터 AI VM 실행, 실제 FF5 이펙트 PNG Additive 블렌딩, 실시간 `ClacExecuteFF5` 수식 트레이스)**를 하나의 팝업에서 즉시 전환해 검증할 수 있다.
