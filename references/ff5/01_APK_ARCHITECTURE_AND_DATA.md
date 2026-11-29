# Final Fantasy V Pixel Remaster APK 구조 및 마스터 데이터 실측 분석 (`01_APK_ARCHITECTURE_AND_DATA`)

작성일: 2026-11-29  
대상 파일: `d:\games\FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (패키지·엔진·바이너리 구성)

### 1.1 APK 메타데이터 및 크기
- 파일 크기: `780,224,371` bytes (`744.08 MB`), ZIP 엔트리 총 `2,561`개
- 패키지명 (`AndroidManifest.xml`): `com.square_enix.android_googleplay.FFPR5`
- 버전: `1.0.2`
- 엔트리 액티비티: `com.unity3d.player.UnityPlayerActivity`
- 권한: `INTERNET`, `ACCESS_NETWORK_STATE`, `CAMERA` (AR Battle 도감 기능용), `FOREGROUND_SERVICE`
- 빌드 리비전 (`assets/revision.dat`):
  - Commit: `560d6a49d7559826b8fef6f59b54470699c2c37e`
  - Revision: `32570`
  - Branch: `build_ff5_21_11_11_16_41` / `develop-5`

### 1.2 최상위 디렉터리 및 네이티브 라이브러리
| 디렉터리 | 파일 수 | 비압축 용량 | 비고 |
|---|---:|---:|---|
| `assets/` | 2,462 | 723.11 MB | Addressables 번들 2,401개 + Unity 메타데이터/카탈로그 |
| `lib/` | 8 | 112.03 MB | `arm64-v8a` + `armeabi-v7a` 듀얼 ABI |
| `(root)` | 12 | 3.69 MB | `classes.dex`, `AndroidManifest.xml`, `resources.arsc` 등 |
| `META-INF/` | 3 | 0.75 MB | APK 서명 |
| `res/` | 76 | 0.11 MB | Android 리소스 |

네이티브 바이너리 (`lib/arm64-v8a` / `lib/armeabi-v7a`):
- `libil2cpp.so`: `45.88 MB` (arm64) / `35.21 MB` (armv7) — C# 게임 로직 IL2CPP AOT 컴파일 바이너리
- `libunity.so`: `16.28 MB` (arm64) / `12.41 MB` (armv7) — **Unity `2019.4.19f1`** 런타임
- `libsead.so`: `1.24 MB` (arm64) / `0.99 MB` (armv7) — **Square Enix Audio Driver (SEAD)** 오디오 미들웨어
- `libmain.so`: `6.4 KB` / `18.5 KB` — Unity 진입점

### 1.3 IL2CPP 메타데이터 (`global-metadata.dat`)
- 경로: `assets/bin/Data/Managed/Metadata/global-metadata.dat` (`9,168,116` bytes)
- 헤더 실측: `magic = 0xFAB11BAF` (비암호화 표준 헤더), `version = 24`, 메타데이터 문자열 총 `71,381`개
- 확인된 핵심 네임스페이스 계층:
  - 공통 프레임워크 `Last.*` (264개 네임스페이스/인터페이스):
    - `Last.Battle`, `Last.Battle.AI`, `Last.Battle.Calc`, `Last.Battle.Damage`, `Last.Battle.Effect`, `Last.Battle.Function`
    - `Last.Data.Master`, `Last.Data.Parameters`, `Last.Data.User`, `Last.Data.PictureBooks`
    - `Last.AssetDelivery`, `Last.Camera`, `Last.Defaine.*`
  - 타이틀 계층 `Serial.*` (22개 네임스페이스):
    - 공통 템플릿: `Serial.Template.Battle`, `Serial.Template.Map`, `Serial.Template.Management`, `Serial.Template.UI.{Common,KeyInput,Map,Touch}`
    - FF5 전용: `Serial.FF5.Calc`, `Serial.FF5.Management`, `Serial.FF5.Map`, `Serial.FF5.ExtraLibrary`, `Serial.FF5.UI.{Common,KeyInput,Touch}`
  - FF5 전용 전투/조건 심볼(일부): `BattleActExectionFF5`, `ClacExecuteFF5`, `FightActFunctionFF5`, `AimFF5`, `DanceActFunctionFF5`, `ThrowFF5ActFunction`, `JumpConditionFunctionFF5`, `DoomConditionFunctionFF5`, `MineralizationConditionFunctionFF5`, `ReflexConditionFunctionFF5`, `ShellDyingConditionFunctionFF5`, `StopFF5*`, `FF5ActSelectConfusion`

---

## 2. 직접 관찰 (Addressables 에셋 구조 및 마스터 데이터 실측)

### 2.1 Addressables 카탈로그 (`assets/aa/catalog.json`)
- Addressables 버전: `1.16.10` (`assets/aa/settings.json`)
- `m_InternalIds` 총 `25,094`개:
  - `Assets/GameAssets/Serial/Res/**`: `15,571`개 (맵, 캐릭터/몬스터 스프라이트, 이펙트, BGM/SE)
  - `Assets/GameAssets/Common/Res/**`: `6,219`개 (공용 리소스, 셰이더 `LastSpriteMaster.shader` / `LastEffectMaster.shader`)
  - 번들 URL (`assets/assetpack/*.bundle`): `2,387`개 등록 (실제 APK 내 `.bundle` 총 `2,401`개)
  - `Assets/GameAssets/Common/UI/**`: `731`개 (키 입력 `key_*` UI와 터치 `touch_*` UI가 쌍으로 분리됨)
  - `Assets/GameAssets/Serial/Data/**`: `142`개 (마스터 CSV + 12개 언어 메시지 + `battle_extra_data.json`)
  - Unity 씬 (`.unity`): `37`개 — `MainGame` (`MainGame`, `FieldMap`, `WorldMap`, `Battle`, `BattleMenu`, `CampMenu`, `ShopMenu`, `MessageWindow`, `MiniGame`, `GameUi`, `SecondMenu`), `ExtraLibrary` (`ArBattle*`, `Library*`), `ExtraGallery`, `ExtraSound`, `Title`, `Splash`

### 2.2 주요 번들 카테고리 (`assets/assetpack/*.bundle`)
| 접두사 / 번들명 | 번들 수 | 비압축 용량 | 추정/확인 용도 |
|---|---:|---:|---|
| `ff5_bgm_assets_all_*.bundle` | 1 | 151.42 MB | FF5 BGM 트랙 전체 (`Audio/ff5_bgm`, 68개 에셋) |
| `ff5_se_assets_all_*.bundle` | 1 | 6.18 MB | FF5 효과음 |
| `gl_ff5_*` | 178 | 33.44 MB | 갤러리 일러스트 에셋 |
| `ef_ff5_*` / `ef_ff0_*` / `ef_ff4_*` | 454 | 18.51 MB | 전투/필드 이펙트 (`effects_textures` 16.56 MB 별도) |
| `touch_*` / `key_*` UI 번들 | 다수 | ~160 MB+ | 터치/키패드 UI 프리팹·아틀라스 (`touch_common` 17.85 MB 등) |
| `bg_ff5_*` | 36 | 5.49 MB | 전투 배경 |
| `bc_ff5_*` | 337 | 2.71 MB | 전투 캐릭터/직업별 스프라이트 시트 |
| `mt_ff5_*` | 289 | 2.18 MB | 몬스터 스프라이트 |
| `mo_ff5_*` / `mo_ff4_*` | 472 | 3.19 MB | 필드 캐릭터/NPC/탈것 스프라이트 (`p001`, `n*`, `b*`, `v*`) |
| `mn_ff5_*` | 165 | 1.39 MB | 미니맵/맵 네비게이션 에셋 |
| `wp_ff5_*` | 76 | 0.32 MB | 무기 스윙 스프라이트 (`sw`, `ax`, `kn`, `sh`, `ha`, `be`, `th` 등) |
| `master_assets_all_*.bundle` | 1 | 0.23 MB | **마스터 CSV 전체** (해제 시 `806,572` bytes, UnityFS v7 LZ4) |
| `message_assets_all_*.bundle` | 1 | 1.79 MB | 12개 언어 메시지 (`system_ko` 2,218줄 등) |
| `battle_script_assets_all_*.bundle` | 1 | 13.5 KB | 전투 이벤트 스크립트 |
| `map_script_assets_all_*.bundle` | 1 | 9.4 KB | 맵 이벤트 스크립트 |

### 2.3 마스터 CSV 테이블 실측 (`master_assets_all_*.bundle` 직접 해제)
UnityFS v7(LZ4) 번들을 직접 해제해 핵심 CSV 테이블의 레코드 수와 스키마를 확인했다.

| 테이블명 | 행 수 | 크기(bytes) | 핵심 역할 및 확인 컬럼 |
|---|---:|---:|---|
| `job.csv` | 22 | 1,475 | 오리지널 22개 직업 정의 (`strength`, `vitality`, `agility`, `magic`, `change_command_1..5`) |
| `character_status.csv` | 6 | 1,324 | 플레이어블 5인(바츠·레나·가라프·파리스·쿠루루) + 예비 1슬롯 초기 상태 및 성장 그룹 |
| `ability.csv` | 997 | 95,680 | 마법·어빌리티·적 기술 전체 (`type_id`, `attribute_id`, `use_value`, `standard_value`, `attack_count`, `accuracy`) |
| `command.csv` | 236 | 20,984 | 전투 커맨드(`싸우기`, `아이템`, 잡 고유 커맨드 등) 및 어빌리티 그룹 매핑 |
| `condition.csv` | 102 | 8,106 | 상태이상/버프/지속조건(`until_type`, `resistance_decision`, `parameter_group_id`) |
| `learning.csv` | 100 | 1,689 | 직업 레벨(`job_id`)별 어빌리티(`content_id`) 습득 매핑 |
| `exp_table.csv` | 199 | 3,486 | `type_id=1`(캐릭터 Lv 1~99, 99행) + `type_id=101`(직업 ID 2~22 잡 레벨별 필요 ABP, 100행) |
| `growth_curve.csv` | 99 | 6,341 | 레벨 1~99 기본 HP/MP 성장 곡선 |
| `monster.csv` | 407 | 74,677 | 몬스터 407종 스탯·경험치·길·속성/상태이상 내성·드롭/훔치기 |
| `weapon.csv` | 108 | 11,506 | 무기 108종 (`attack`, `weight`, `accuracy_rate`, `equip_job_group_id`, `parts_group_id`) |
| `armor.csv` | 83 | 7,393 | 방어구 83종 (`defense`, `ability_defense`, `weight`, `evasion_rate`) |
| `item.csv` | 47 | 3,306 | 소비 아이템 47종 (`throw_flag`, 조합/투척 플래그 포함) |
| `map.csv` | 641 | 49,819 | 맵 641개 메타데이터 (`required_steps_min/max`, `encount_area_grid_id`, `bgm_id`, `script_id`) |
| `encount_area.csv` | 287 | 30,216 | 지형(`foot01`~`foot32`)별 인카운터 몬스터 세트 매핑 |
| `game_constant_int.csv` | 128 | 4,132 | 게임 전역 정수 상수(스탯 캡, ATB 초기치, 선제/백어택 확률, 도주 쿨타임 등) |

### 2.4 실측된 22개 직업 (`job.csv` × `system_en`/`system_ko`)
| ID | 영문명 | 한국어명 | STR | VIT | AGI | MAG | 잡 레벨 수 (`exp_table` type 101) |
|---:|---|---|---:|---:|---:|---:|---:|
| 1 | Freelancer | 자유직 | 24 | 24 | 24 | 24 | 0 (마스터 직업 스탯/어빌리티 계승) |
| 2 | Thief | 도적 | 25 | 26 | 40 | 18 | 7 |
| 3 | Monk | 몽크 | 50 | 50 | 25 | 1 | 7 |
| 4 | Red Mage | 적마도사 | 32 | 18 | 29 | 32 | 4 |
| 5 | White Mage | 백마도사 | 17 | 24 | 25 | 49 | 7 |
| 6 | Black Mage | 흑마도사 | 15 | 22 | 24 | 55 | 7 |
| 7 | Knight | 나이트 | 47 | 44 | 25 | 10 | 6 |
| 8 | Ninja | 닌자 | 39 | 27 | 38 | 14 | 5 |
| 9 | Ranger | 사냥꾼 | 40 | 25 | 36 | 19 | 4 |
| 10 | Geomancer | 풍수사 | 28 | 28 | 26 | 48 | 3 |
| 11 | Dragoon | 용기사 | 42 | 39 | 29 | 12 | 3 |
| 12 | Bard | 음유시인 | 16 | 15 | 32 | 35 | 3 |
| 13 | Summoner | 소환사 | 14 | 23 | 23 | 57 | 6 |
| 14 | Berserker | 버서커 | 45 | 49 | 15 | 1 | 2 |
| 15 | Samurai | 사무라이 | 43 | 43 | 26 | 12 | 5 |
| 16 | Time Mage | 시마도사 | 19 | 21 | 26 | 48 | 7 |
| 17 | Chemist | 약사 | 26 | 30 | 27 | 20 | 5 |
| 18 | Dancer | 무희 | 29 | 14 | 29 | 19 | 3 |
| 19 | Blue Mage | 청마도사 | 16 | 27 | 25 | 47 | 4 |
| 20 | Mystic Knight | 마법검사 | 38 | 38 | 38 | 25 | 7 |
| 21 | Beastmaster | 마수 조련사 | 37 | 32 | 25 | 21 | 4 |
| 22 | Mime | 흉내쟁이 | 24 | 24 | 24 | 24 | 1 |

### 2.5 실측된 핵심 게임 상수 (`game_constant_int.csv`)
- **스탯/리소스 상한**: `MAX_LV=99`, `MAX_HP=9999`, `MAX_MP=999`, `MAX_MP_ENEMY=65000`, `MAX_GIL=9999999`, `MAX_EXP=9999999`, `MAX_ITEM=99`, `MAX_HIT_VALUE=9999`, `ALL_JOB_MASTER=22`
- **능력치 상한**: 기본 능력치(`STR/VIT/AGI/INT/SPI/MAG/LUCK`) `99`, 공/방/마공/마방 `255`, 회피/크리티컬 `100`, 명중 `99`
- **ATB 초기 게이지 및 보정**:
  - 일반 전투: 아군 `0~50%` (`ACCUMULATION_ATB_NORMAL`), 적군 `0~50%`
  - 선제공격(Preemptive): 아군 `100%`, 적군 `0~25%`
  - 백어택(Back Attack): 아군 `0~25%`, 적군 `75~100%`
  - 보스 ATB 배율: `BATTLE_BOSS_ATB_RATE = 60`
  - 웨이트 배율: `BATTLE_WAITING_TIME_RATE = 2`, 도주 쿨타임: `BATTLE_ESCAPE_COOL_TIME = 340`
- **이동 모드별 인카운터 선제/백어택 확률**:
  - 걷기(High): 선제 `20%` / 백어택 `3%` (`LOW`: 선제 `10%` / 백어택 `5%`)
  - 대시(High): 선제 `10%` / 백어택 `5%` (`LOW`: 선제 `5%` / 백어택 `5%`)

---

## 3. 해석/추정

1. **오리지널(SFC) 충실 계승 범위**: `job.csv`가 22개(`ALL_JOB_MASTER=22`)인 점에서 GBA판 추가 4직업(검투사·포격사·예언사·네크로맨서)과 추가 던전은 포함되지 않은 SFC 원작 기반 리마스터임을 데이터로 확인했다.
2. **프레임워크 재사용 흔적**: `mo_ff4_*`(243번들), `ef_ff4_*`(25번들), `ef_ff1_*`(10번들), `ef_ff3_*`(7번들), `Last.Battle.Animation.FF6`, `Serial.FF1.MiniGame` 등이 공존하는 것으로 보아, FF1~FF6 Pixel Remaster가 단일 Unity 프로젝트/공통 코어 코드베이스에서 타이틀별 빌드 분기(`develop-5`)로 제작되었음을 알 수 있다.
3. **UI 아키텍처 분리**: 모든 주요 화면이 `key_*` (게임패드/키보드)와 `touch_*` (모바일 터치) 번들로 완전 분리되어 있어, 추후 Godot 포팅 시 PC/모바일 듀얼 UX 설계 레퍼런스로 참고 가치가 크다.

---

## 4. 자체 기획 (다음 분석 액션)

1. `references/ff5/` 하위 후속 문서(`02_JOB_ABP_AND_ABILITY_SYSTEM.md` 등) 작성을 위해 재사용 가능한 로컬 추출 스크립트(필요 시 `docs/game-research/ff5/` 또는 `tools/`가 아닌 임시/분석 전용 스크립트)로 `job.csv`, `learning.csv`, `exp_table.csv`, `ability.csv`, `monster.csv`, `monster_ai_script.csv`를 교차 조인해 정밀 스펙표 생성.
2. IL2CPP 바이너리(`libil2cpp.so`) + `global-metadata.dat`에서 `*FF5` 전투 공식(`BattleActExectionFF5`, `ClacExecuteFF5`, ATB 틱 계산)의 핵심 로직을 역추적해 `03_ATB_AND_BATTLE_MATH.md`에 정리.
