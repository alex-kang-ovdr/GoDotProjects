# Final Fantasy V Pixel Remaster — 무기·조합·보스 AI·특수 공식 완전 복원 (Phase 10)

작성일: 2026-11-29  
브랜치 / 워크트리: `Forge-Games-FF5` (`d:\Github\GoDotProjects-worktrees\Forge-Games-FF5`)  
근거 소스:
- `artifacts/ff5/logic/libil2cpp.so` (ARM64 `llvm-objdump` 역어셈블리: `disasm/calc_formulas/*.asm`, `Serial.FF5.Calc.FunctionProvider`, `Last.Battle.Calc.ClacExecuteFF5`)
- `artifacts/ff5/data/battle_extra/battle_extra_data.json` (`battleextradata_assets_all_21a6973b8f10d214abeb7f4ff5ab940b.bundle`, 161,825 bytes)
- `artifacts/ff5/data/master/monster_ai_script.csv` (384행) + `artifacts/ff5/data/monster_ai/sc_ai_*.json` (381종) + `artifacts/ff5/data/message/*_ko.txt`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실(ARM64/JSON 실측)**, **직접 관찰(바이너리·데이터 대조)**, **해석/추정**, **자체 기획(웹/Godot 적용 범위)**을 구분해 기록한다.

---

## 1. 확인된 사실 — 숨겨진 핵심 데이터 `battle_extra_data.json` (14개 마스터 테이블)

`master_assets_all_*.bundle`의 92개 CSV 외에, FF5 전용 무기 판정·추가 발동·속성 강화·약사 조합(Mix)·도주 확률은 별도 번들 `battleextradata_assets_all_21a6973b8f10d214abeb7f4ff5ab940b.bundle` 내부의 **`Assets/GameAssets/Serial/Data/BattleExtraData/battle_extra_data.json`** (161.8 KB, 11,267줄)에 평문 JSON으로 보관되어 있다. (`references/ff5/scripts/extract_data.py`에 공식 추출 타깃으로 통합 완료.)

| 키 | 엔트리 수 | 역할 |
|---|---:|---|
| `weapon_prog_list` | 107 | 무기별 계산식 프로그(`weapon_prog`), 약점 종족(`weak_category`), `data_a/b/c` |
| `item_prog_list` | 48 | 소비 아이템별 계산식 프로그(`HEALING_POTION` 등) |
| `ability_prog_list` | 1,046 | 어빌리티별 `weak_category` 특효 매핑 |
| `monster_prog_list` | 408 | 몬스터별 종족·특효 카테고리 배열 |
| `change_ability_by_weapon` | 7 | 공격 시 일정 확률로 다른 어빌리티로 치환되는 무기 |
| `add_ability_weapon` | 11 | 공격 명중 후 추가 마법/어빌리티가 발동되는 무기 |
| `add_condition_weapon` | 10 | 공격 시 일정 확률로 상태이상을 부여하는 무기 |
| `use_destory_item_by_weapon` | 5 | 전투 중 도구로 사용 시 파괴되며 마법을 발동하는 로드 5종 |
| `attribute_enhancement_weapon` | 12 | 장비 시 특정 속성 마법 위력 +50% 강화 장비 |
| `formulation_combination` | 78 | **약사 '조합(Mix)' 전체 78개 레시피** (`itemId_1 + itemId_2 -> ability_id`) |
| `not_manipulate_monster_list` | 143 | 조종하기(Control) 면역 몬스터 목록 |
| `not_catch_monster_list` | 151 | 잡기(Catch) 면역 몬스터 목록 |
| `getaway_probability_list` | 654 | `monster_party_id`별 정확한 도주 확률(`escape_rate`) |
| `weapon_animation_table` | 1 | 채찍류 등 다단 모션(`shake_type_id`, `view_second=0.15s`) 타이밍 |

### 1.1 무기 공식 프로그(`weapon_prog_list`) 주요 분류

| `weapon_prog` | 개수 | 대표 무기 | 비고 (`data_a/b/c`) |
|---|---:|---|---|
| `SWORD` | 13 | 브로드소드, 엑스칼리버, 라그나로크, 브레이브 블레이드 | `Multiply10`: `floor(Lv*STR/128)+2` |
| `DAGGER` | 13 | 나이프, 미스릴 나이프, 어새신 대거 | `Multiply4/7/14`: `STR+AGI` 이중 배율 |
| `LANCE` | 9 | 스피어, 홀리 랜스 | 점프 시 2배 (`SP_LANCE`: 비룡의 창, 맨 이터) |
| `AXE` | 8 | 배틀 액스, 오거 킬러, 거인의 도끼 | `Defense3`: 적 방어력 `floor(DEF/4)` (1/4 무시) |
| `BLADE` | 8 | 아수라, 코테츠, 마사무네, 아메노무라쿠모 | 크리티컬 특화 카타나 계열 |
| `WHIP` | 7 | 채찍, 번개 채찍, 파이어 뷰트, 하야테의 활 | 후열 무감쇄 + 마비(50%) / 추가 마법 |
| `BOW1` / `BOW2` / `SP_BOW` | 13 | 은 활, 엘핀 보우, 요이치의 활, 아르테미스의 활 | `Avoidance5`: 적 회피율 절반 적용 |
| `ROD` / `FRAIL` | 11 | 화염/얼음/번개 로드, 토르의 해머, 모닝 스타 | 후열 무감쇄 / 속성 강화·파괴 사용 |
| `RUNE_AXE` | 3 | 룬 블레이드(`data_b=20, c=8`), 룬 액스(`10, 5`), 룬의 종(`10, 5`) | MP 소모 확정 크리티컬 + 마력 배율 |
| `UNFAIR_KNIFE` | 1 | **치킨 나이프** (`weapon_id=14`, `data_b=25, c=10`) | 도주 횟수/2 비례 공격력 + 25% `줄행랑` 발동 |
| `GRAVITON` / `AQ_BREATH` / `ELEMENT_DAMAGE` | 7 | 은/꿈/라미아/아폴론 하프, 현자/빛/심판의 지팡이 | 비율 피해·속성 피해·종족 특효 |
| `PUNCH` / `NO_ACT` | 3 | 맨손(`data_a=8`), 치유의 지팡이, 힘의 지팡이 | 맨손 몽크 보정 / 치유의 지팡이는 100% `케알라` 치환 |

### 1.2 무기 특수 발동·속성 강화 실측 테이블

- **공격 치환 (`change_ability_by_weapon`, 7종)**:
  - `댄싱 대거` → 50% `춤추기(42)` / `도적의 나이프` → 33% `약탈(12)` / `치킨 나이프` → 25% `줄행랑(10)` / `하야테의 활` → 25% `난사(1089)` / `대지의 해머·대지의 종` → 25% `지진(283)` / `바람을 가르는 칼` → 12% `칼날 바람(284)`
- **추가 발동 (`add_ability_weapon`, 11종)**:
  - `메이지 매셔` 33% 사일레스(674), `어새신 대거` 25% 데스(682), `고대의 검` 33% 올드(684), `수면의 검` 50% 슬리플(680), `데스 시클` 33% 데스(682), `포이즌 액스` 67% 포이즌(679), `릴리스의 로드` 25% 아스필(683), `치유의 지팡이` 100% 케알라(676), `힘의 지팡이` 99% 버서크(677), `번개 채찍` 33% 선더(678), `파이어 뷰트` 33% 파이가(681)
- **상태이상 부여 (`add_condition_weapon`, 10종)**:
  - `채찍/사슬 채찍/비스트 킬러/용의 수염` 50% 마비(8), `꿈의 하프` 99% 수면(7), `라미아의 하프` 99% 혼란(12), `실명의 활` 66% 암흑(9), `봉마의 활` 33% 침묵(6), `킬러 보우` 8% 즉사(5)
- **속성 위력 강화 (`attribute_enhancement_weapon`, 12종)**:
  - `위저드 로드`: 6속성(`[1,2,3,4,6,8]` 화·빙·뇌·지·독·풍) 동시 강화 / `룬의 종`: 7속성(`[1,2,3,4,6,7,8]`) / `현자의 지팡이`: 성(`[7]`) / `에어 나이프·바람을 가르는 칼`: 풍(`[8]`) / `대지의 해머·대지의 종·대지의 옷`: 지(`[4]`) / `화염·얼음·번개·포이즌 로드`: 각 단일 속성

---

## 2. 확인된 사실 — ARM64 역어셈블리 추가 복원 공식 (13개 클래스 + 콤보)

### 2.1 `Last.Battle.Calc.AddCalc*` 특수 공식 (실측 명령어 검증)

| 클래스 · 메서드 | RVA | ARM64 핵심 명령어 / `.rodata` | 복원 공식 |
|---|---|---|---|
| `AddCalcBreath.execute()` | `0x16713f4` | `ldr s2, [0x221ea0c]` (`0.0625f = 1/16`), `fmul`, `asr #1`, `lsl #1` | `dmg = floor(casterHP * param / 16)`; 속성 약점 ×2, 내성 ÷2, 면역 `(3,0)`, 흡수 치유(`0xe`) |
| `AddCalcGolem.execute()` | `0x1674524` | `mul w8, w22, w23; add w8, w8, #0x3e8`; `BattleFieldConditionController.Add(1, data)` | **골렘 물리 방벽(FieldCondition type=1)**: `shieldHP = Lv * param + 1000` (기존 골렘 제거 후 재등록) |
| `AddCalcGrandCross.execute()` | `0x1674730` | `CommonUtility.GetRand(count)`, `ConditionGroup.get_ConditionId()`, `cmp w0, #4` | 대상마다 상태이상 풀에서 무작위 1종 선택; `ConditionType==4`이면 `GetOneDigitDamageResult`(빈사), 그 외 해당 상태이상 부여 |
| `AddCalcMargin.execute()` | `0x1675f44` | `vtable[+0x180](MaxHP) - [x8+0x14](HP)` | **복수 / Minus Strike**: `dmg = MaxHP - CurrentHP` |
| `AddCalcDying.execute()` | `0x1673198` | `cmp HP, #10 / #2`, `GetRandPlus(0, 8)`, `mvn w9, w22; add w8, w8, w9` | **미일스트롬 / 빈사기**: `HP < 2` → Miss; `2..9` → `HP - 1`(잔여 1); `HP >= 10` → `HP - (rand(0..8) + 1)` (**잔여 HP 1~9**) |
| `AddCalcElixir.execute()` | `0x1673ac0` | 4분기 점프 테이블 (`0x2247ee0`), `IsUndead()` + `IsBoss()` | 1:HP전회복 / 2:HP·MP 50%(`asr #1`) / 3:MP전회복 / 4:엘릭서(HP·MP 전회복; **비보스 언데드에게는 `GetOneDigitDamageResult`로 잔여 1~9 HP 피해**) |
| `AddCalcFusion.execute()` | `0x1673ec4` | `IsUndead()`, `SetRandomOneDigitDamage()` | 아군 HP/MP 완전 회복(시전자 희생); 비보스 언데드는 1~9 HP 빈사, 보스 언데드는 MP 피해(`type=6`) |
| `AddCalcUndead.execute()` | `0x1676864` | `IsUndead()` (`vtable+0x380`) → `mov w8, #9` | 대상이 언데드이면 결과 타입을 `9`(회복/소생 반전 피해)로 전환 |
| `AddCalcRequiem.execute()` | `0x1676300` | 기본 `type=3`(Miss), `IsUndead()` → `type=2`(Damage) | **레퀴엠**: 언데드 종족에만 명중, 비언데드 무조건 Miss |

### 2.2 명중·회피 및 디스패처 (`CalcMaster`)

- **`CalcStatusGetAccuracy4.Calculation()` (`0x1682058`)**: `add w8, w19, w20; sub w0, w8, w0` → **`BaseHit + AttackerLv - TargetLv`** (원작 FF5 마법·상태이상 명중률 공식).
- **`CalcStatusGetAccuracy7.Calculation()` (`0x16820bc`)**: `ldr w0, [x8, #0x18]` → **`BaseHit` 고정 반환** (레벨 보정 없는 고정 명중률).
- **`CalcStatusGetAvoidance5.Calculation()` (`0x1682ba4`)**: `asr w0, w8, #1` → **`floor(TargetEvasion / 2)`** (활·특수공격 회피율 반감).
- **`CalcMaster.GetProgList(str)` (`0x1676f00`)**: 프로그 문자열 배열에서 앞 5슬롯(`[0..4]`)을 기본 공식(`Attack/Multiply/Defense/Accuracy/Avoidance`)으로, 6번째 이후(`[5..N-1]`)를 `AddCalc*` 후처리 파이프라인으로 조합.

### 2.3 FF5 대표 콤보 로직 (`Serial.FF5.Calc.FunctionProvider` & `ClacExecuteFF5`)

1. **난사 (`FunctionProvider.CheckDisorderlyShoot` @ `0x101a2cc`)**:
   - `Ability.get_TypeId() == 0x12f (303)` 감지 시 대상 지정 타입(`3` 또는 `5`)을 검증한 뒤 `BattleActData`를 복제해 생존한 적들 중 무작위 타깃으로 **4연타** 생성.
2. **이도류 (`FunctionProvider.IsTwinAttackAct` @ `0x101a7a0`)**:
   - `TypeId == 0x201 (513, 기본 공격)` / `0x4` / **`0x12f (303, 난사)`** 에 대해 `true` 반환 → **이도류 + 난사 = 오른손 4타 + 왼손 4타 = 총 8연타**가 코드 수준에서 보장됨.
   - 추가로 `TypeId == 0x1b (27, 노리기)` 및 `0x200 / 0x202 / 0x203` 계열 특수 타격(`AbilityId 821, 556`)도 이도류 적용 대상.
3. **마법검 상태이상 (`ClacExecuteFF5.CheckMagicSwordForAddCondition` @ `0x132a91c`)**:
   - 마법검 어빌리티 범위(`0x56..0x64`) 중 상태이상 부여 4종을 명시 매핑:
     - `93` (`포이즌검`) → `Condition 10` (독)
     - `94` (`사일레스검`) → `Condition 112 (0x70)` (침묵)
     - `95` (`슬리플검`) → `Condition 7` (수면)
     - `100` (`브레이크검`) → `Condition 11` (석화 — 비면역 적 일격사)
4. **전체화 반감 제외 (`ClacExecuteFF5..cctor` @ `0x132ab98`)**:
   - `NotHalvedForAllAbilityId = [7, 20]` — **`7` 발차기(Kick)**와 **`20` 발도술(Iainuki)**은 전체 공격 시에도 1/2 감쇄를 적용하지 않음.

---

## 3. 직접 관찰 — 보스 AI VM 매핑 정정 및 실제 한국어 전투 대사

### 3.1 `monster.script_id` 매핑 정본 확인
- `monster.csv`의 `script_id`는 `script.csv`(이벤트 스크립트 2,076행)가 아니라 **`monster_ai_script.csv` (384행)**의 `id`를 참조해 `monster_ai/<script_name>.json`과 1:1 연결된다.
- 예: `monster_id=385 (신룡)`의 `script_id=363` → `monster_ai_script.csv[363] = sc_ai_385_Shinryu.json`, `monster_id=387..390, 511 (네오 엑스데스 5파츠)` → `sc_ai_387..390_NeoExdeath.json`, `sc_ai_406_NeoExdeath.json`.

### 3.2 주요 보스 AI 구조 및 원작 한국어 전투 대사 (`*_ko.txt`)

| 보스 / 인카운터 | `monster_party_id` | 핵심 AI 명령어 실측 | 원작 한국어 대사 (`story_mes_ko.txt` / `etc_text_ko.txt`) |
|---|---:|---|---|
| **길가메시 (빅 브리지)** (`id=315`) | 465 | `IsParameterValue([0,315,2,2500,12])` + `DamagedCounterActOne` 5연속 버프(`899/900/901/909/898`) + `HP<=2` 도주(`415`) | `"내가 잘못했다…."` → `"네 명이 한꺼번에 덤비면…"` → `"당해 낼 수 없다고…."` → `"…거짓말이지만!"` / 도주: `"앗! 급한 용무가 생겼다!"` |
| **길가메시 (엑스칼리퍼)** (`id=334`) | 605 | `CounterActByAbility([632, 908/608/715])` | `"이런?!"` / `"마, 말도 안 돼!"` / `"최강의 검이라며!"` |
| **오메가** (`id=254`) | 510 | 9턴 확정 테이블(`455/420/431/474/442/399/691/426`) + 피격 시 `DamagedCounterAct([451,452/479], r=[65,35])` | (대사 없음 — 모든 피격에 65% 로켓 펀치 / 35% 머스터드 봄·서클 반격) |
| **신룡** (`id=385`) | 438 | `Mode 0` 개막 `632`(타이드 웨이브) 후 `Mode 1` 전환 + `IsRecevieAbility([633/634])` 반격 루프 | (개막 타이드 웨이브 → 마이티 가드·원자선·눈보라·악마의 눈동자·번개) |
| **네오 엑스데스 4파츠** (`387~390, 511`) | 608 | `IsUnitAlive([2, slot, jump, state])`로 4파츠 연동, `HP<=30000 / 15000` 페이즈 전환 + `Act([608], s=['M182_01'])` → `419`(그랜드 크로스) | `"우주의 법칙이 흐트러진다."` (`M182_01`) |
| **네크로포비아 + 배리어×4** (`369 + 386×4`) | 502 | `IsUnitAlive([2, 1/3/7/9, 19])`로 배리어 4기 생존 체크 → 전멸 시 `Mode 1` 개방 + 반격 대사 | `"이 네 개의 배리어에 의해… 나는 무적의 신체를 손에 넣었다!"` / `"무, 무적의 배리어가…. 어쩔 수 없지!"` |
| **리퀴드 플레임** (`290/291/292`) | 445 | 3형태(`Mode 0/1/2` 인간·손·회오리) `DamagedCounterAct` 피격 폼 체인지 | (인간/손/회오리 3종 스프라이트 `MN_FF5_128~130_C00.png` 전환) |
| **매직 포트** (`id=12`) | 512 | `ExecMsg` + 엘릭서 요구 분기 | `"엘릭서 주세요!"` / `"와! 신난다!"` |

---

## 4. 해석/추정 및 자체 기획 (웹 전투 시뮬레이터 확장 적용)

- **해석/추정**:
  - `네오 엑스데스`(`party_id=608`)는 실제 스프라이트(`MN_FF5_158_C00.png`)를 1개 슬롯(`388`)에 렌더링하고 나머지 파츠(`387/389/390/511`)에는 투명 더미 스프라이트(`MN_FF5_999_C00.png`)와 좌표 오프셋(`monster_x/y_position`)을 배치해 단일 거대 보스의 4부위 개별 타격·개별 AI를 구현한 구조로 확인된다.
  - `p003`(갈루프)은 스토리상 제3세계 흉내쟁이 획득 전에 이탈하므로 `j31`(흉내쟁이) 스프라이트가 없고 `character_asset.csv`에서 `bc_ff5_p003_j00`으로 폴백하며, 대신 `p005`(쿠루루)가 22전직을 모두 보유한다.
- **자체 기획 (웹 시뮬레이터 반영 계획)**:
  1. `build_skill_catalog_web.py`에서 4인 파티(바츠/레나/파리스/쿠루루 또는 갈루프) × 22전직 배틀 스프라이트, 12종 대표 무기 스프라이트·`battle_extra_data.json` 무기 프로그·속성 강화, **14개 아이코닉 보스 인카운터**(네오 엑스데스 4파츠·네크로포비아+배리어×4·길가메시 빅 브리지·오메가·신룡·석상×5·리퀴드 플레임·아토모스·고고·트윈타니아·비블로스·매직포트·엑스데스·고블린×3), 실제 한국어 보스 대사 사전(`boss_messages`)을 번들링한다.
  2. `ff5-battle-engine.js` & `battle-sim.js`에 **풀스펙 `MonsterAiVm`**(`IsModeSelecting`, `IsParameterValue`, `IsUnitAlive`, `IsRecevieAbility`, `DamagedCounterAct`/`DamagedCounterActOne`, `CounterActByAbility`, `FinalAttackAct`, `ExecMsg` 대사 배너), **4인 22전직 & 서브 어빌리티 빌더**(이도류·난사·연속마법·마법검·청마법·점프·동전 던지기), **원작 콤보**(마법검+이도류+난사 8연타, 연속마법 2연타, 고블린 펀치 동레벨 8배 방무, 점프 체공 무적+2배 낙하), **상태이상 엔진**(헤이스트/슬로우/스톱/프로테스/쉘/리플렉트/분신/리제네/독/슬립/침묵/혼란/버서크/골렘 물리방벽), **캔버스 클릭 타깃팅**을 구현한다.
