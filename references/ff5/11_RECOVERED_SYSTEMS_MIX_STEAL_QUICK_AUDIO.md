# Final Fantasy V Pixel Remaster — 퀵·훔치기·잡기·조합·자유직 계승·SEAD HCA 오디오 완전 복원 (Phase 11)

작성일: 2026-11-29  
브랜치 / 워크트리: `Forge-Games-FF5` (`d:\Github\GoDotProjects-worktrees\Forge-Games-FF5`)  
근거 소스:
- `artifacts/ff5/logic/libil2cpp.so` (`disasm/phase11/*.asm`: `ActSelectQuick`, `QuickConditionFunction`, `BattleStealItemPlug`, `AddCalcGrowthPotion`, `AddCalcTailScrew`, `AddCalcLeviteto`, `AddCalcCapture`, `Serial.FF5.Management.JobInfomationData`, `PassiveAbilityData`, `EquipmentAbilityData`, `BlueMagicData`, `UniqueUpdateParameterProvider`)
- `artifacts/ff5/data/master/game_constant_int.csv` (128개 전투/시스템 전역 상수), `monster.csv` (steal/drop), `bgm_asset.csv`
- `artifacts/ff5/data/battle_extra/battle_extra_data.json` (`formulation_combination` 78개 조합 레시피)
- `artifacts/ff5/assets/audio_hca/audio_hca_manifest.json` (`references/ff5/scripts/extract_sead_hca.py` 전수 추출 실측)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 — SEAD(`.mab`/`.sab`) → 비암호화 표준 CRI HCA 155트랙 전수 추출

- 순수 Python 추출기 [extract_sead_hca.py](scripts/extract_sead_hca.py)로 `artifacts/ff5/assets/audio/` 내 모든 SEAD 파일에서 `mabf`/`sabf` 컨테이너 헤더를 분리해 표준 `.hca` 스트림과 루프 메타데이터를 전수 추출했다.
- **전수 실측 결과**:
  - BGM: **68/68 트랙** (`bgm/SWAV_BGM_FF5_*.hca`)
  - SE: **87/87 트랙** (`se/SWAV_ff5_se*.hca`)
  - 합계: **155/155 스트림 (`157.81 MB`)**, **암호화 여부 `ciph.cipher_type = 0` (100% 비암호화)**, 소요 `1.61s`.
- 주요 전투 BGM HCA 실측 스펙 (`44,100 Hz`, 2ch Stereo, `block_size=512`, 1블록=1024샘플):

| `bgm_id` | 파일 | 용도 (`game_constant_int.csv` / `monster_party.csv`) | 전체 길이 | 루프 구간 (`start_sec` ~ `end_sec`) |
|---:|---|---|---:|---|
| 6 | `SWAV_BGM_FF5_07.hca` | 일반 전투 (Battle 1) | 78.576s | `19.110s` ~ `78.576s` (`blk 823..3383`) |
| 7 | `SWAV_BGM_FF5_08.hca` | 전투 승리 팡파레 (`BGM_BATTLE_WIN=7`) | 22.430s | `8.707s` ~ `22.430s` (`blk 375..965`) |
| 8 | `SWAV_BGM_FF5_09.hca` | 전투 패배 (`BGM_BATTLE_LOSE=8`) | 29.025s | 비루프 (`loop=null`) |
| 37 | `SWAV_BGM_FF5_37.hca` | 빅 브리지의 사투 (길가메시 테마) | 118.816s | `66.572s` ~ `118.816s` (`blk 2867..5116`) |

---

## 2. 확인된 사실 — ARM64 역어셈블리 시스템 로직 복원

### 2.1 시공마법 `퀵(Quick)` — 전체 ATB 정지 2연속 행동
- **`Last.Battle.QuickConditionFunction.Start()` (`0x11617e4`)** & **`ActSelectQuick` (`0x107022c`)**:
  - 발동 시 `BattleProgressATB.SetNotUpdateATBGaugeUnit(unit)`으로 **시전자 외 전장 모든 아군·적의 ATB 게이지 갱신을 정지**시키고, 시전자에게 즉시 **2연속 행동 슬롯**을 부여한다.
  - 2회 행동 종료 시 `QuickConditionFunction.Remove()` (`0x116189c`)가 `BattleUnitData.SetStartQuick(false)` 및 `RemoveNotUpdateATBGaugeUnit()`을 호출해 시간 정지를 해제한다.

### 2.2 `훔치기(Steal)` & `드롭(Drop)` 확률 상수
- `game_constant_int.csv` 및 `BattleStealItemPlug.GetStealContentIds` (`0x10d9678`) 실측:
  - **일반 훔치기(`steal_content_id1`)**: `MONSTER_STEAL_RATE_1 = 93` (**93%**)
  - **레어 훔치기(`steal_content_id2`)**: `MONSTER_STEAL_RATE_2 = 7` (**7%**)
  - **드롭 확률**: `MONSTER_DROP_RATE_1 = 7` (레어 7%), `MONSTER_DROP_RATE_2 = 93` (일반 93%)
- 대표 보스 원작 훔치기/드롭 테이블 (`monster.csv` 실측):
  - **길가메시 (엑스칼리퍼 4차전 `id=334`)**: 훔치기 `겐지의 투구` / 드롭 `엑스칼리퍼`
  - **길가메시 (빅 브리지 `id=315`)**: 훔치기 `영웅의 약` · `트라이던트`
  - **네오 엑스데스 4파츠 (`387~390`)**: 훔치기 `비룡의 창`(387), `풍마의 수리검`(388), `아메노무라쿠모`(389), `라그나로크`(390)
  - **신룡 (`id=385`)**: 훔치기 `용 엄니` · `용의 수염` / 드롭 `용 문장`
  - **오메가 (`id=254`)**: 드롭 `오메가 훈장`
  - **네크로포비아 (`id=369`)**: 훔치기 `엘릭서` · `도적의 팔 보호대` / 배리어(`386`) 훔치기 `하이 포션` · `리플렉트 링`
  - **발 성 석상 (`id=170`)**: 훔치기 `하이 포션` · `트윈 랜서` / 드롭 `금침`

### 2.3 특수 `AddCalc*` 4종 ARM64 실측
| 클래스 · RVA | ARM64 명령어 실측 | 복원 공식 |
|---|---|---|
| `AddCalcGrowthPotion` (`0x1674c28`) | `lsl w1, w8, #1` → `set_CurrentHP` | **거인의 약(Giant's Drink)**: 전투 중 대상의 **최대 HP와 현재 HP를 2배**(`<< 1`, 상한 9999) |
| `AddCalcCapture` (`0x16719e8`) | `fmov s0, #0.125`, `fmov s1, #0.500`, `fdiv s1, s1, s2`, `fcmp s1, s0` | **잡기(Catch)**: 기본 `CurrentHP / MaxHP <= 0.125 (1/8)`, 코르나고의 항아리 장비 시 `<= 0.50 (1/2)`; `not_catch_monster_list`(151종) 면역 |
| `AddCalcTailScrew` (`0x1676684`) | `GetRandPlus(100)`, `cmp cond, #0x66`, `GetRandPlus(8)` | **테일 스크류**: 명중 시 대상 잔여 HP를 1~9(빈사)로 절감 |
| `AddCalcLeviteto` (`0x1675d44`) | `mov w8, #0xd` (Evade/NoEffect) | **부유(Float)**: 대지 속성(지진 등) 공격 완전 회피(`resultType=13`) |

### 2.4 자유직(`job_id=1`) · 흉내쟁이(`job_id=22`) 마스터 계승 및 패시브 배율
- **`Serial.FF5.Management.JobInfomationData.AddPassive()` (`0x1024870`)**:
  - `cmp w8, #0x1` (자유직) / `cmp w8, #0x16` (흉내쟁이) 분기에서 마스터한 모든 직업의 고유 패시브를 자동 계승한다.
  - 단, `cmp w0, #0xe` (**14 = 버서커**)는 명시적으로 제외되어 마스터해도 영구 버서크가 계승되지 않는다.
- **`JobInfomationData.ChangeParameter()` (`0x102525c`) & `UpdateAbilityParameter()` (`0x1026008`)**:
  - `GetCommandParameterCorrection(commandId)` 및 `GetContentParameterCorrection(contentId)`를 통해 장착한 어빌리티·마스터한 직업 중 최고 스탯(힘/체력/민첩/마력) 보정을 반영한다.
- **`PassiveAbilityData.GetHPValue()` (`0xfbf85c`) / `GetMPValue()` (`0xfbf978`)**:
  - `328 (0x148)` HP+10% (`×1.1`), `329 (0x149)` HP+20% (`×1.2`), `330 (0x14a)` HP+30% (`×1.3`)
  - `331 (0x14b)` MP+10% (`×1.1`), `332 (0x14c)` MP+30% (`×1.3`)
- **전투 시작 ATB 및 빈사/감싸기 상수 (`game_constant_int.csv`)**:
  - 일반 조우 아군 초기 ATB `0~50`, 백어택 `0~25`(적 `75~100`), 선제공격 `100`(적 `0~25`).
  - 빈사(Near Death) 판정 기준 `RATE_HAVE_NEAR_DEATH = 8` (**HP ≤ MaxHP / 8 = 12.5%** — 나이트 `감싸기(Cover)` 자동 발동 기준).

---

## 3. 직접 관찰 — 약사 `조합(Mix)` 전체 78레시피 구조 (`battle_extra_data.json`)

- 재료 아이템은 정확히 **12종**(`포션, 하이 포션, 피닉스의 깃털, 에테르, 해독제, 안약, 아가씨의 키스, 성수, 엘릭서, 거북이 등딱지, 용 엄니, 암흑 물질`)으로 구성되며, 조합 순서를 무시한 2개 조합으로 **58종의 전용 Mix 어빌리티**를 생성한다.
- 핵심 원작 조합 예시:
  - `포션 + 용 엄니` → **드래곤 파워** (아군 레벨 +20 상승!)
  - `포션 + 거인의 약 재료(하이포션+용엄니 등)` → **거인의 약** (`AddCalcGrowthPotion`: MaxHP/HP ×2!)
  - `피닉스의 깃털 + 아가씨의 키스` → **생명의 키스** (헤이스트 + 버서크 + 분신 동시 부여!)
  - `안약 + 용 엄니` → **암흑의 숨결** / `안약 + 암흑 물질` → **암흑의 가스**
  - `포션 + 에테르` → **엑스 포션** / `포션 + 엘릭서` → **엘릭서**

---

## 4. 해석/추정 및 자체 기획 (웹 전투 시뮬레이터 Phase 11 반영)

- **해석/추정**: SEAD `.hca`는 100% 비암호화 표준 CRI HCA v2.0이므로 데스크톱/Godot 파이프라인에서는 `vgmstream` 또는 GDExtension 디코더로 무손실 루프 재생이 가능하다. 웹 브라우저에는 네이티브 HCA 디코더가 없으므로, 추출된 `.hca` 155트랙은 로컬/Google Drive에 아카이브하고 웹 시뮬레이터에서는 인카운터별 원작 모티프(일반 전투 / 보스전 / 빅 브리지 / 최종결전 / 승리 팡파레)를 Web Audio 16비트 시퀀서 BGM으로 재생한다.
- **자체 기획 (웹 전투 시뮬레이터 확장 범위)**:
  1. **원작 2단 전투 커맨드 서랍**: `⚔ 공격` / `★ 대표스킬` / `🔮 마법·어빌리티 서랍`(백·흑·시공·소환·청·마법검·노래·춤 전체 선택, **퀵 2연속 턴**·**리턴 전투 리셋**·**부유**·**라이브라** 포함) / `🧪 약사 조합(78레시피 인터랙티브 2재료 선택기!)` / `🎒 아이템(포션·하이포션·에테르·엘릭서·피닉스의 깃털 소생·금침 석상 즉사·풍마의 수리검)` / `🖐 훔치기(실제 monster.csv 93%/7% 확률!)` / `🪞 흉내내기(0 MP 직전 행동 복제)` / `🛡 방어` / `⇄ 열 변경`.
  2. **자동 나이트 감싸기(`Cover`)**: 파티원 중 HP ≤ 12.5%(`1/8`) 빈사 상태가 되면 나이트(`job_id=7`)가 물리 공격을 자동 대신 맞아 방어.
  3. **자유직/흉내쟁이 마스터 계승 토글**(`⭐ 마스터 계승 ON`): 자유직(`1`)/흉내쟁이(`22`) 선택 시 전 직업 최고 스탯(STR 50 / VIT 50 / AGI 40 / MAG 57) + 패시브 자동 계승.
  4. **인카운터별 16비트 Web Audio BGM 시퀀서** (`🎵 BGM ON/OFF`) + **실제 훔친 아이템·드롭·승리 ABP 획득 로그**.
