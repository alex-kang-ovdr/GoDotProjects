# Final Fantasy VI Pixel Remaster 몬스터 AI 및 이벤트 스크립트 VM 분석

작성일: 2026-11-29  
원본 번들:
- `assets/assetpack/monster_ai_assets_all_61c618374484b449982aa1e940fbfb35.bundle` (`83.9 KB`, **430개 JSON**)
- `assets/assetpack/battle_script_assets_all_a01bc6a52cecbb0ce651beff884f77d8.bundle` (`39.4 KB`, **52개 JSON**)
- `assets/assetpack/map_script_assets_all_73c520c406ecc8344da4a39a386ece78.bundle` (`4.4 KB`, **10개 JSON**)

> 본 문서는 번들에서 추출한 **492개 스크립트 JSON 원본**의 정적 분석 결과로, 확인된 사실(구조·옵코드 빈도·샘플)과 해석(VM 실행 모델)을 구분해 기록한다.

---

## 1. 확인된 사실: 통합 스크립트 JSON 바이트코드 포맷 (`Last.Interpreter`)

몬스터 AI, 배틀 이벤트, 맵 상주 스크립트가 모두 **동일한 JSON 기반 어셈블리형 IR(Intermediate Representation)**을 사용한다.

```json
{
  "SystemFlag": {
    "SkipInitialize": 0,
    "KeepPlayerPuppet": 0,
    "KeepBadStatusVisual": 0,
    "RidingVehicle": 0
  },
  "Segments": [{ "Label": "Main", "EntryPoint": 0, "Count": 14 }],
  "ScriptLocal": ["BattleAIFlag", "BattleEventStep"],
  "ScriptLocalValue": [0, 0],
  "Mnemonics": [
    {
      "label": "Main",
      "mnemonic": "Nop",
      "operands": { "iValues": [], "rValues": [], "sValues": [] },
      "type": 1,
      "comment": ""
    }
  ],
  "Animations": [],
  "Name": "...",
  "Title": "..."
}
```

- **명령어 오퍼랜드 규격**: 모든 명령어는 정수 배열(`iValues`), 실수 배열(`rValues`), 문자열 배열(`sValues`) 3종 슬롯을 가진다.
- **세그먼트 & 로컬 변수**: `Segments`로 진입점(`EntryPoint`)과 명령 수(`Count`)를 정의하고, `ScriptLocal` / `ScriptLocalValue`로 스크립트 내부 상태 변수를 선언한다.

---

## 2. 확인된 사실: 몬스터 AI 스크립트 (`monster_ai`, 430개 / 69종 옵코드)

### 실제 샘플 해독: `sc_ai_000_Guard` (제국병)
1. `Main: Nop` → `SyncAI` (자신의 ATB 턴 도달 대기)
2. `IsMyCondition(iValues=[12, 7])` — 상태이상 ID `12`(혼란)이면 명령어 인덱스 `7`(`label: "混乱"`)로 분기
3. `StartTable` → `Act(iValues=[1, 377], rValues=[65, 35])` → `EndTable` — `65%` 확률로 어빌리티 `1`(공격), `35%` 확률로 어빌리티 `377` 실행
4. `JumpBattleAI(0)` — `Main` 루프로 복귀

### 69종 몬스터 AI 옵코드 기능별 분류 (총 출현 횟수 기준)

| 분류 | 주요 옵코드 (출현 횟수) | 역할 |
|---|---|---|
| **흐름 제어 & 테이블** | `Nop`(1778), `JumpBattleAI`(1295), `EndTable`(1282), `StartTable`(1231), `SyncAI`(470), `Exit`(430), `Blank`(46) | 턴 대기(`SyncAI`), 확률 테이블 블록(`StartTable`~`EndTable`), 상태 루프 분기 |
| **기본/반복/타깃 행동** | `Act`(1598), `LoopAct`(97), `FirstAttackAct`(15), `ActForTarget`(14), `IsConditionAct`(10), `MonsterActRemove`(6), `FirstLoopAttackAct`(2) | 가중치 랜덤 행동(`iValues`=어빌리티 ID, `rValues`=가중치), 연속 행동, 선제 행동, 특정 대상 행동 |
| **반격(Counter) 트리거** | `CounterAct`(233), `CounterActReceiveCommand`(39), `CounterActByAbility`(18), `CounterActAttribute`(14), `CounterActAll`(10), `CounterPlayerAct`(7), `CounterActAttributeMultiAbility`(5), `CounterActByHit`(5), `DamagedCounterAct`(4), `CounterActByForAiTypeId`(4), `CounterActRandom`(1) | 피격·특정 커맨드·특정 속성·특정 마법 피격 시 즉각 반격 발동 (FF6 보스 패턴의 핵심) |
| **사망/타이머 트리거** | `FinalAttackAct`(54), `TimerAttackAct`(33), `IsTimerJump`(22), `FinalLoopAttackAct`(8), `TimerAddValiable`(5) | 사망 직전 최후의 일격(파이널 어택), 경과 시간 기반 기믹 |
| **조건 검사 (상태/HP/생존)** | `IsMyCondition`(369), `IsOnlyAlive`(79), `IsCheckHp`(56), `IsCheckUnitStatus`(26), `IsUnitAliveCount`(23), `IsWeakCheck`(16), `IsUnitAlive`(10), `IsCondition`(7), `IsNotCondition`(3), `IsLevelCheck`(3), `IsCheckPlayerId`(3), `IsGroupAlive`(2), `IsCheckMp`(1) | 혼란/침묵/버서크 분기, HP 임계값 페이즈 전환, 아군/적 생존 수 검사 |
| **피격/커맨드 감지** | `IsCheckReceiveCommand`(177), `IsRecevieItem`(40), `DamagedJump`(40), `IsRecevieAbility`(25), `IsReverseAttribute`(19), `IsEnemyAttackJump`(11), `IsReceiveCommand`(9), `IsRecevieAttackByHit`(9) | 특정 커맨드/아이템/스킬을 맞았을 때 상태 전이 |
| **변수/모드 상태머신** | `IsVariableComparison`(218), `VariableAssign`(104), `ValueCalc`(20), `ModeCount`(15), `ModeSet`(14) | 턴 카운터, 보스 페이즈/모드(`ModeSet` → `battle_script`의 `GetEnemyMode`와 연동!) |
| **연출/메시지** | `ExecMsg`(25), `DeleteExecMsg`(4), `AttackAfterMes`(2), `MsgClose`(1) | 전투 중 보스 대사/경고 메시지 출력 |

---

## 3. 확인된 사실: 배틀 이벤트 스크립트 (`battle_script`, 52개 / 40종 옵코드)

스토리 보스전·튜토리얼 전투·특수 이벤트 전투(`sc_b_0011` 등 52종)를 제어한다.

- **전투 루프/AI 동기화**: `WaitToBattleStart`(52), `ExecBattleAI`(52), `SyncBattleAI`(52), `BattlePause`(101), `BattleInteractive`(81), `BattleEndEnabled`(19), `BattleForceExit`(10), `BattleForceExitOnSave`(22)
- **전투 연출/행동 주입**: `PlayBattleEffect`(143), `SyncBattleEffect`(41), `BattleAction`(63), `BattleSyncAction`(16), `BattleAnim`(17), `BattleCondition`(15), `BattleAddEnemy`(25), `BattleSleepEnemy`(5), `BattleAddFellow`(2)
- **보스 AI 연동**: `GetEnemyMode`(14) — 몬스터 AI의 `ModeSet` 값을 읽어 페이즈 전환 컷신/증원/대사를 실행
- **범용 VM 제어/UI/사운드**: `SysCall`(278), `Msg`(211), `MsgClose`(10), `Branch`(170), `Wait`(159), `Call`(54), `Return`(102), `Jump`(45), `Calc`(42), `SetFlag`/`ResetFlag`, `PlayBGM`/`StopBGM`/`PlaySE`/`FadeOut`

---

## 4. 확인된 사실: 맵 상주 스크립트 (`map_script`, 10개 / 34종 옵코드)

`package` 매니페스트(`Map_Script/Resident`)에 9개 공용 맵 스크립트가 등록되어 있다:
- `sc_party` (멀티 파티 편성/전환: `OrganizePartySlot`, `ChangePartySlot`), `sc_tlp` (텔레포: `CastTelepo`), `sc_tnt` (텐트/침낭 회복: `RecoveryHP`, `RecoveryMP`, `RemoveCondition`), `sc_secede_shadow` (섀도 이탈 판정), `sc_reset_rubble_tower` (와해의 탑 리셋), `sc_sht_corps` / `sc_sht_corps_after` (파티 분기), `sc_rnc`, `sc_e_0638`
- **필드 퍼펫/카메라/씬 제어 옵코드**: `SetPuppet`(14), `ExecPuppet`(13), `CueAnim`(11), `PlayAnim`(2), `LookAt`(2), `SetPos`(2), `Hide`(3), `ChangeMap`(2), `FadeIn`(4), `FadeOut`(2), `AutoSave`(1)

---

## 5. 해석: Godot/PlayForge RPG 템플릿 설계 시사점

1. **선언적 AI + 이벤트 스크립트의 이중 구조**:
   - 일반 몬스터는 `StartTable`/`Act`/`CounterAct`/`FinalAttackAct`만으로 완벽히 표현되는 경량 바이트코드 상태머신(`monster_ai`)으로 구동된다.
   - 보스전 컷신·증원·BGM 변경은 `battle_script`가 `ExecBattleAI` + `GetEnemyMode`로 AI와 비동기 협동 실행하는 구조다.
2. **에디터 친화성**:
   - 실제 APK 안에 `Assets/Scenes/UnityScene/Tools/ScriptEditor.unity`와 `common_master.json`이 남아있듯, JSON `Mnemonics` 배열 포맷은 개발 툴에서 노드/테이블 형태로 편집·직렬화하기 위해 설계되었다.
   - PlayForge/Godot에서 `BattleAIVM`과 `EventScriptVM`을 각각 약 40~70개 옵코드 핸들러로 구현하면 FF6급 JRPG의 거의 모든 보스 기믹(카운터, 페이즈 전환, 파이널 어택, 타이머, 멀티 파티 이벤트)을 코드 하드코딩 없이 데이터만으로 재현할 수 있다.
