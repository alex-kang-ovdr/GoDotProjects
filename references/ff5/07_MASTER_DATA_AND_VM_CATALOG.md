# Final Fantasy V 전체 마스터 데이터·통합 스크립트 VM·오디오/에셋 카탈로그 (`07_MASTER_DATA_AND_VM_CATALOG`)

작성일: 2026-11-29  
데이터 출처: `master_assets_all_*.bundle` (92개 CSV 전수), `script_editor_common_assets_all_*.bundle` (`common_master.json`), `monster_ai_assets_all_*.bundle` (397개 `sc_ai_*.json`), `ff5_se_assets_all_*.bundle`, `ff5_bgm_assets_all_*.bundle`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (마스터 CSV 92종 전수 분류)

`Assets/GameAssets/Serial/Data/Master/*.csv` 전체 **92개 테이블**(비압축 합계 `806 KB` 번들 내 저장)을 도메인별로 분류한 전수 카탈로그다.

| 도메인 | 테이블 목록 (실측 행 수) |
|---|---|
| **직업·캐릭터·성장 (9)** | `job`(22), `job_group`(30), `character_status`(6), `character_default_name`(2), `exp_table`(199), `growth_curve`(99), `intermediate_growth_curve`(132), `learning`(100), `parameter_set`(0) |
| **전투·어빌리티·상태 (16)** | `ability`(997), `ability_group`(32), `ability_random_group`(261), `action`(9), `command`(236), `command_group`(545), `sub_command`(3), `condition`(102), `condition_group`(2,032), `erase_condition_group`(122), `function`(60), `function_group`(341), `attribute_group`(419), `species_group`(23), `battle_flag_group`(28), `chanting`(45) |
| **아이템·장비·상점 (13)** | `content`(1,471), `content_type`(6), `content_flag_group`(3), `item`(47), `weapon`(108), `weapon_group`(65), `wepon_group`(21), `armor`(83), `parts_group`(5), `product`(341), `product_group`(57), `shop_sign`(83), `name_sort`(471) |
| **스탯·보정·상수 (5)** | `game_constant_int`(128), `initialize_data`(11), `parameter`(25), `parameter_correction`(66), `parameter_group`(13) |
| **몬스터·AI·인카운터 (9)** | `monster`(407), `monster_ai_script`(384), `monster_flag_group`(21), `monster_party`(651), `monster_set`(255), `encount_area`(287), `encount_area_grid`(3), `encount_effect`(6), `foot_information`(30) |
| **필드·맵·탈것·보물 (11)** | `map`(641), `area`(86), `map_script`(650), `script`(2,076), `mapobject`(379), `resident_mapobject`(5), `transportation`(19), `transportation_group`(7), `landing_group`(8), `treasure_box`(282), `tile_damage`(2) |
| **GPS·도감·갤러리·업적 (10)** | `gps`(39), `gps_point`(108), `gps_point_group`(5), `picture_book`(370), `picture_book_group`(370), `habitat_asset`(21), `habitat_point`(590), `habitat_point_group`(440), `gallery_list`(178), `achievement`(195) |
| **에셋·오디오·UI·로컬라이징 (19)** | `bgm_asset`(68), `se_asset`(536), `sound_player_list`(56), `sound_npc_list`(117), `sound_pc_list`(5), `battle_background_asset`(37), `battle_effect_asset`(351), `battle_equipment_asset`(70), `character_asset`(132), `character_asset_posture`(84), `equipment_asset_posture`(32), `field_character_asset`(38), `monster_asset`(300), `speaker_asset`(6), `icon`(42), `lang`(7), `message_conclusion`(507), `initialize_name`(0), `player_lines`(0) |

---

## 2. 직접 관찰 (`content.csv` / `ability.type_id` 계통표 및 통합 VM 명세)

### 2.1 `content.csv` 통합 ID 공간 (`1,471`행)
FF5의 모든 획득·장비·습득·판매 대상은 `content.csv`의 단일 `content_id`로 통합 참조된다.
- `type_id = 1`: 소비 아이템 (`47`개 → `item.csv`)
- `type_id = 2`: 무기 (`108`개 → `weapon.csv`)
- `type_id = 3`: 방어구 (`83`개 → `armor.csv`)
- `type_id = 4`: 어빌리티/마법/패시브 (`996`개 → `ability.csv`)
- `type_id = 5`: 통화 길 (`1`개)
- `type_id = 7`: 전투 커맨드 (`236`개 → `command.csv`)

주요 `ability.type_id` 실측 분류 (`content.type_id = 4` 조인):
| `ability.type_id` | 항목 수 | 계통 | 실측 샘플 |
|---:|---:|---|---|
| `1` | 60 | 백마법 | 케알(MP4), 라이브라(MP1), 포이즈나(MP2), 사일레스(MP2), 프로테스(MP3) |
| `2` | 75 | 흑마법 | 파이어(MP4), 블리자드(MP4), 선더(MP4), 포이즌(MP2), 슬리플(MP3) |
| `9` | 68 | 소환마법 | 초코보(MP4), 실프(MP8), 레모라(MP2), 시바(MP10), 라무(MP12) |
| `11` | 9 | 음유시인 노래 | 힘의 노래, 민첩의 노래, 체력의 노래, 마력의 노래, 영웅의 노래 |
| `501` | 39 | 시공마법 | 스피드(MP1), 슬로우(MP3), 리제네(MP3), 뮤트(MP3), 헤이스트(MP5) |
| `502` | 19 | 마법검 | 마법검 파이어(MP2), 블리자드(MP2), 선더(MP2), 포이즌(MP1), 사일레스(MP1) |
| `504` | 63 | 청마법 | 죽음의 선고(MP10), 죽음의 룰렛(MP1), 아쿠아 브레스(MP38), 레벨 5 데스(MP22), 레벨 4 그라비가(MP9) |
| `505` | 60 | 약사 조합 | 조합, 포션, 생명수, 엑스 포션, 엘릭서 등 조합 결과물 |
| `514` | 6 | 무희 춤추기 | 춤추기, 미스터리 왈츠, 둘만의 지르박, 매혹의 탱고, 검무 |
| `3` / `13` / `35` | 545 | 직업 특기·적 전용기 | 동전 던지기, 발도술, 차크라, 용검, 분신, 적 몬스터 전용기 등 |

### 2.2 통합 스크립트 VM 명령어 사전 (`common_master.json`, 378 KB)
`script_editor_common_assets_all_*.bundle` 내부 `common_master.json`에서 **총 242개 VM 명령어 디스크립터** (`Inspectors: 242`, `Aliases: 12`, `Lists: 66`)를 실측했다.

| 실행 컨텍스트 | 허용 명령어 수 | 대표 명령어 |
|---|---:|---|
| `main` (필드 메인 이벤트) | 110 | `Msg`, `MsgClose`, `SetFlag`, `ResetFlag`, `Branch`, `Calc`, `Call`, `Jump`, `Wait`, `PlayBGM/SE` |
| `puppet` (NPC/캐릭터 연출) | 44 | `SetPos`, `Move`, `MoveTo`, `MoveBirdView`, `Route`, `Lerp`, `PlayAnim`, `CueAnim`, `LookAt`, `Orient`, `Show/Hide` |
| `battle` (전투 연출 이벤트) | 64 | `BattleAction`, `BattleAnim`, `PlayBattleEffect`, `ATBGaugeMax`, `BattleCondition`, `BattleAddFellow`, `BattleAddEnemy` |
| `monsterai` (몬스터 AI) | 97 | `SyncAI`, `StartTable`, `EndTable`, `Act`, `CounterAct*`, `DamagedCounterAct*`, `FinalAttackJump`, `IsUnitAlive`, `IsModeSelecting`, `ChangeStatus` |

### 2.3 397개 몬스터 AI 전수 파싱 통계 및 슈퍼보스 AI 해부
`monster_ai_assets_all_*.bundle` 내 397개 `sc_ai_*.json` 중 유효 JSON 378개(**총 8,500개 명령어**)를 전수 집계했다.

- **실사용 최빈 Opcode Top 15**:
  `Act`(1,592) > `Nop`(1,408) > `JumpBattleAI`(1,009) > `EndTable`(909) > `StartTable`(908) > `IsRecevieAbility`(533) > `SyncAI`(380) > `Exit`(378) > `IsMyCondition`(330) > `CounterActByAbility`(134) > `CounterAct`(114) > `IsCheckReceiveCommand`(90) > `IsModeSelecting`(77) > `IsRecevieItem`(74) > `ExecMsg`(59)
- **대표 보스 AI 패턴 실측**:
  - **오메가 (`sc_ai_254_Omega`, 23명령어)**: 1턴 `[455, 420, 431]` → 2턴 `[474]` → 3턴 `[455, 442, 399]` → 4턴 `[474]` 고정 턴 루프 + `IsRecevieAbility(691)` 유인 분기 + `DamagedCounterAct`(2) / `CounterAct`(2) 반격 구조
  - **신룡 (`sc_ai_385_Shinryu`, 32명령어)**: 초기 `IsModeSelecting(1)` 체크 → 1턴 `[608]` → 2턴 `[632]` → `CounterActByAbility(632, 462)`(타이달 웨이브 유발) + `CounterActByAbility(632, 1012)`(내부 모드 1 전환)로 개막 광역기 + 패턴 전환 구현
  - **엑스데스 (`sc_ai_357_Exdeath`, 56명령어)**: `SpeackerSideRight`로 7개 전투 대사 키 바인딩, `IsModeSelecting` 5개 분기(6개 행동 테이블), `AllActForCounterOne`(3) / `CounterActByAbility`(3) / `TargetedHitAllCounterActOne`(2)
  - **네오 엑스데스 (`sc_ai_390_NeoExdeath`, 44명령어)**: 매 턴 `IsUnitAlive`로 타 부위(중앙 부위 index 5, 우하 HP 담당 부위 index 2 등)의 생존 여부를 실시간 검사해 잔여 부위 수에 따라 행동 테이블을 동적 전환

### 2.4 오디오 및 스프라이트 포맷 실측
- **오디오 (`libsead.so`)**:
  - `ff5_se_assets_all_*.bundle` (`6.48 MB` → `6.70 MB` 해제): SEAD **`sabf`** (Sound Archive Binary Format) 컨테이너 87개 (`se_asset.csv` 536개 SE 엔트리 매핑)
  - `ff5_bgm_assets_all_*.bundle` (`151.42 MB`): SEAD **`mabf`** (Music Archive Binary Format) 컨테이너 (`bgm_asset.csv` 68개 BGM 트랙, `sound_player_list.csv` 56개 사운드 플레이어 수록곡)
- **스프라이트·셰이더**:
  - 캐릭터 전투 스프라이트 `bc_ff5_*` (337번들, `character_asset.csv` 132행 = 6캐릭 × 22직업), 몬스터 `mt_ff5_*` (289번들, `monster_asset.csv` 300행), 무기 `wp_ff5_*` (76번들, `Sprite` + `.resS`), 공용 셰이더 `LastSpriteMaster.shader` / `LastEffectMaster.shader`

---

## 3. 해석/추정

- **SEAD (`sabf`/`mabf`) 채택 이유**: Pixel Remaster 전작 공통으로 심리스 BGM 루프 포인트·인트로/루프 분리·전투 중 페이드/피치 제어(`PitchBGM`, `SyncBGM`, `ReplayBgm`)를 Unity 표준 `AudioClip` 대신 자사 미들웨어 `libsead.so`로 통일했다.
- **`monster_ai`의 오타 보존(`IsRecevieAbility`, `CounterActRecevieAbility`, `wepon_group.csv`, `ClacExecuteFF5`)**: 원본 툴체인·CSV 스키마의 오타까지 런타임과 데이터가 일관되게 공유하고 있어, Pixel Remaster 6부작 전체가 매우 타이트한 단일 스키마/툴 파이프라인으로 단기간에 양산되었음을 보여준다.

---

## 4. 자체 기획 (추출 도구화 가이드)

- 로컬 분석 시에는 본 분석에서 검증한 **순수 Python UnityFS v7(LZ4) + TextAsset 파서**만으로 외부 의존성 없이 92개 CSV·397개 AI JSON·237개 맵 Tiled JSON·`common_master.json`을 즉시 쿼리할 수 있다.
- 단, 원본 저작권 보호를 위해 추출된 CSV/JSON/스프라이트/오디오 원본 에셋 파일은 Git 저장소에 커밋하지 않고, 본 `references/ff5/` 문서군의 스키마·수치 분석 및 오리지널 Godot 템플릿 구현용 참고 자료로만 활용한다.
