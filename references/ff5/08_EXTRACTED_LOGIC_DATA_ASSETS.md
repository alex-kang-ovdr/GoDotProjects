# Final Fantasy V Pixel Remaster 로직·데이터·에셋 추출 리포트 (`08_EXTRACTED_LOGIC_DATA_ASSETS`)

작성일: 2026-11-29  
원본 APK: `d:\games\FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk` (`744.08 MB`)  
로컬 추출 경로(`.gitignore` 제외 대상): `artifacts/ff5/{logic,data,assets}/`  
재현 가능한 추출 스크립트(Python 3.13 stdlib 전용, 외부 패키지 불필요): `references/ff5/scripts/`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**(실제 추출 산출물·실측 파일 수/용량·ARM64 역어셈블리), **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (추출기 구성 및 CLI 재현 방법)

외부 라이브러리(`UnityPy`, `Pillow`, `lz4`) 없이 순수 Python 3.13 표준 라이브러리(`zipfile`, `struct`, `zlib`, `json`, `csv`)와 로컬 `llvm-objdump`만으로 3개 영역을 독립 추출할 수 있는 모듈을 구축·실행했다.

| 스크립트 | 역할 | 실행 명령 |
|---|---|---|
| `references/ff5/scripts/unityfs_core.py` | 순수 Python UnityFS v7(LZ4) 해제, Unity 2019.4 SerializedFile(`classID 142/49/28`) 파서, PNG 인코더(Y-flip) | 공통 코어 모듈 |
| `references/ff5/scripts/extract_data.py` | 마스터 CSV 92종, 다국어 메시지, 몬스터 AI, 이벤트 스크립트, VM 명세, 188개 맵 번들 Tiled JSON 추출 | `py references/ff5/scripts/extract_data.py` |
| `references/ff5/scripts/extract_logic.py` | IL2CPP v24.2 메타데이터 덤퍼 + ELF64 `Il2CppCodeGenModule` ARM64 RVA 매퍼 + `llvm-objdump` 심볼 주석 역어셈블러 | `py references/ff5/scripts/extract_logic.py` |
| `references/ff5/scripts/extract_assets.py` | 비압축 Texture2D → `.png`, GPU 압축(ETC2/ASTC) → `.ktx`(KTX1), SEAD 오디오 `.sab`/`.mab` 추출 | `py references/ff5/scripts/extract_assets.py` |

---

## 2. 직접 관찰 (3대 영역 실측 추출 결과)

### 2.1 로직 추출 (`artifacts/ff5/logic/`, 실행 시간 `10.76s`)
- 추출 바이너리: `libil2cpp.so` (`arm64-v8a`, `45.88 MB`), `global-metadata.dat` (`8.74 MB`, IL2CPP v24.2)
- **`il2cpp_assembly_csharp_dump.cs`**:
  - `Assembly-CSharp.dll` 전체 **`6,073`개 C# 클래스**, **`47,047`개 메서드** 덤프
  - ELF64 `.rela.dyn` (`R_AARCH64_RELATIVE`)에서 `Il2CppCodeGenModule` (`target_va=0x2a769b8`, `methodPointerCount=47,047`)을 자동 복원해 **`45,300`개 메서드(96.3%)의 실제 ARM64 RVA** 1:1 매핑 완료
- **`ff5_domain_symbols.json`**: `Serial.FF5.*`, `Serial.Template.Battle.*`, `Last.Battle.*`, `Last.Data.Master.*`, `Last.Data.User.*`, `Last.Map.*` 핵심 도메인 **`1,109`개 클래스**의 필드·메서드·파라미터·RVA 인덱스
- **`disasm/*.asm` (18개 핵심 클래스 자동 역어셈블리 + `bl` 호출 대상 C# 심볼 자동 주석)**:
  - `Last.Battle.BattleProgressATB` (40메서드), `BattleProgressATBFF0` (2), `BattleProgressATBFF6` (4)
  - `Last.Battle.BattleDamageCalculation` (9), `Last.Battle.Calc.ClacExecuteFF5` (8), `Serial.Template.Battle.BattleActExectionFF5` (2)
  - `Serial.FF5.Calc.FunctionProvider` (9), `Serial.FF5.Calc.UniqueUpdateParameterProvider` (18)
  - `Last.Battle.FightActFunctionFF5` (11), `DanceActFunctionFF5` (14), `JumpConditionFunctionFF5` (6), `ThrowFF5ActFunction` (4), `ShellDyingConditionFunctionFF5` (1)
  - `Last.Data.User.OwnedCharacterData` (19), `OwnedJobData` (1)
  - `BattleAI` (3), `Last.Interpreter.BattleAICore` (3), `Last.Interpreter.Instructions.BattleAI` (40)

#### 역어셈블리에서 실측 확인된 핵심 전투·ATB·잡 로직
1. **실측 ATB 틱 속도식 (`Last.Battle.BattleProgressATBFF0.ATBCalc @ 0x10cf13c`)**:
   - `Init @ 0x10cf084`에서 `GameConstantIntUtility.GetValue1ByKey` 3회 호출로 분모 계수(`[x19+#0x64]`), 일반 적 계수(`[x19+#0x68]` = `ENEMY_ATP_COEFFICIENT=100`), 보스 계수(`[x19+#0x6c]` = `ENEMY_ATP_COEFFICIENT_BOSS=90`)를 로드
   - `ATBCalc` 본문(`0x10cf19c`~`0x10cf240`):
     - `effective_speed = Agility - Weight` (`sub w11, w22, w0`)
     - `base = (float)(Agility - Weight) / C_atb + 1.0f` (`scvtf` → `fdiv` → `fadd 1.0`)
     - 적 개체(`BattleEnemyData`) 판별 시 `Monster.IsBoss()` 분기 후 `base *= float(enemy_or_boss_coeff) * 0.01f` (`.rodata @ 0x223972c` 실측 `0.009999999776482582`)
2. **FF5 데미지 계산 파이프라인 (`Last.Battle.Calc.ClacExecuteFF5`)**:
   - `MainExecution @ 0x1320708` (`18,888 B`): `(user, target, ability, characterData, targetCharaData, mainWeapon, userSlot1, userSlot2, targetSlot, targetMine, item, WeakMonsterCate, targetAll, userCorpsId, targetCorpsId)`
   - `SpCalc @ 0x13255e0` (28개 파라미터): `accuracy`, `avoidance`, `attack`, `defense`, `multiply`, `avoidance_shield`, `weaponProg`, `weakCate`, `WeakMonsterCate`, `damageMagnification`, `isWeaponProg`, `isMustHit` — FF5 원작 `(Attack - Defense) × M` 다단 계산 구조 그대로 유지
   - 핵심 플래그 필드: `MustHitAccuracy`, `NotHalvedForAllAbilityId`, `SpCalcTypeValue`, `IsSpecies`, `IsProgCritical`, `IsDefend`, `IsNotReverseUndeadDamage`
3. **캐릭터/잡/어빌리티 상태 구조 (`Last.Data.User.OwnedCharacterData`)**:
   - 핵심 상태 필드: `OwnedJobDataList`, `OwnedAbilityList`, `OwnedAbilitySlotDataList`, `EquipmentData`, `CommandList`, `LearningAbilitys`, `SkillLevelTargets`
   - `SetBaseParameter @ 0xf61040` / `UpdateEquipParameter @ 0xf61a94`: `CharacterStatus` 기본 스탯 로드 후 `ParameterUtility.SetEquipValue` 및 `Weapon/Armor.get_WearConditionGroupId` → `GroupMasterUtility.GetConditionMasters`로 장비 상시 상태효과(예: 리본·에르메스의 신발 등) 적용

---

### 2.2 데이터 추출 (`artifacts/ff5/data/`, 실행 시간 `17.38s`)
| 디렉터리 | 추출 파일 수 | 용량 | 내용 |
|---|---:|---:|---|
| `meta/` | 4 | 9.40 MB | `catalog.json`, `settings.json`, `link.xml`, `revision.dat` |
| `master/` | 92 | 0.75 MB | 마스터 CSV 92종 전수 (`job.csv`, `ability.csv`, `monster.csv`, `map.csv` 등) |
| `message/` | 48 | 5.67 MB | 12개 언어 메시지 (`system_ko.txt`, `story_*_ko.txt`, `etc_text_ko.txt` 등) |
| `monster_ai/` | 381 | 1.07 MB | 몬스터 AI JSON 바이트코드 (`sc_ai_001_Goblin.json` ~ `sc_ai_390_NeoExdeath.json`) |
| `battle_script/` | 37 | 0.46 MB | 전투 이벤트 연출 JSON (`sc_b_*.json`) |
| `common_battle_script/` | 1 | <0.01 MB | 통상 전투 메인 스크립트 템플릿 |
| `map_script/` | 17 | 0.16 MB | 공용 맵 이벤트 스크립트 |
| `vm/` | 1 | 0.37 MB | 통합 스크립트 VM 242명령어 명세 (`common_master.json`) |
| `maps/` | 5,548 | 81.32 MB | 188개 맵 번들의 Tiled JSON(`tilemap`, `collision`, `attribute`, `hidden_passage`, `encount_grid`, `transportation`, `entity_default`, `ev_e_*`, `sc_*`) 원본 디렉터리 트리 복원 |
| **합계** | **6,129** | **99.20 MB** | — |

---

### 2.3 에셋 추출 (`artifacts/ff5/assets/`, 실행 시간 `52.48s`)
| 디렉터리 | 번들 수 | PNG | KTX | 부가 텍스트 / 오디오 | 용량 | 무결성 검증 샘플 |
|---|---:|---:|---:|---|---:|---|
| `sprites/battle_char/` | 337 | 4,044 | 0 | — | 1.71 MB | `Damage_00.png` (`32×32`, RGBA8) |
| `sprites/monster/` | 289 | 289 | 0 | — | 0.83 MB | `mt_ff5_001_c00_Thumbnail.png` (`226×226`, RGBA8) |
| `sprites/field_obj/` | 229 | 229 | 0 | `anim_info` 229개 | 1.21 MB | `64×32` 아틀라스 RGBA8 + 애니메이션 메타 |
| `sprites/weapon/` | 76 | 124 | 0 | — | 0.02 MB | `Default_00.png` (`16×16`, RGBA8) |
| `battle_bg/` | 36 | 43 | 0 | — | 3.59 MB | `BG_FF5_01.png` (`512×256`, RGB8) |
| `map_tilesets/` | 235 | 616 | 0 | — | 71.91 MB | `wmap_chip_000.png` (`512×512`, RGBA8) |
| `minimap/` | 165 | 427 | 0 | — | 0.57 MB | `MN_FF5_001_C00.png` (`32×40`, RGBA8) |
| `effects/` | 288 | 578 | 408 | skip 2 | 35.45 MB | PNG + ETC2/ASTC KTX1 |
| `gallery/` | 178 | 3 | 175 | — | 284.19 MB | `gallery_001.ktx` (`1728×972`, ETC2_RGBA8 KTX1) |
| `audio/se/` | 1 | — | — | `.sab` 87개 | 6.38 MB | `SWAV_ff5_se001_dead01.sab` (`sabf`) |
| `audio/bgm/` | 1 | — | — | `.mab` 68개 | 151.52 MB | `SWAV_BGM_FF5_01.adr.mab` (`mabf`) |
| **합계** | **1,835** | **6,353** | **583** | **384 (txt 229 + audio 155)** | **557.39 MB** | 전체 헤더 시그니처 검증 PASS |

---

## 3. 해석/추정 및 주의 사항

- **저작권·Git 경계 준수**: `artifacts/ff5/` 아래 추출된 13,500+개의 원본 추출물(`~700 MB`)은 `.gitignore`의 `/artifacts/` 규칙으로 Git 추적에서 완전히 제외된다. 저장소에는 재현용 Python 추출기(`references/ff5/scripts/`)와 분석 문서(`references/ff5/*.md`)만 보관한다.
- **SEAD 오디오 재생/변환**: 추출된 `.sab`(`sabf`) / `.mab`(`mabf`) 컨테이너는 Square Enix 전용 오디오 포맷이므로, 청취나 WAV/OGG 디코딩이 필요할 경우 별도 `vgmstream-cli` 도구로 즉시 변환 가능하다.
- **KTX1 텍스처(갤러리 175장·이펙트 408장)**: 게임 본편 픽셀 아트(전투 캐릭터·몬스터·필드·무기·전투 배경·맵 타일셋·미니맵 총 5,772장)는 100% 표준 `.png`로 무손실 추출되었으며, ETC2/ASTC 압축 텍스처(갤러리·일부 이펙트)는 표준 KTX1 헤더를 씌운 `.ktx`로 보관해 Godot/PVRTexTool/RenderDoc에서 바로 열 수 있다.

---

## 4. 자체 기획 (다음 활용 단계)

1. `artifacts/ff5/logic/disasm/Last_Battle_Calc_ClacExecuteFF5.asm`와 `Serial_FF5_Calc_FunctionProvider.asm`을 기반으로 무기 카테고리별 데미지 공식(도끼/활/칼/단검/지팡이/맨손/이도류/난사)을 정밀 역설계할 수 있다.
2. `references/ff5/06_GODOT_PORT_ARCHITECTURE.md`의 **M1(Godot 4.7.2 헤드리스 ATB·잡·AI VM 코어 프로토타입)** 구현 시 실측 ATB 공식과 CSV 스키마를 1:1 기준으로 즉시 검증할 수 있다.
