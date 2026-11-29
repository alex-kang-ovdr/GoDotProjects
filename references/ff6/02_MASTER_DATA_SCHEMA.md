# Final Fantasy VI Pixel Remaster 마스터 데이터 스키마 분석 (96종 CSV)

작성일: 2026-11-29  
원본 번들: `assets/assetpack/master_assets_all_159cb96e89e23e924e3e0fc0ec6bce68.bundle` (`329.5 KB`, UnityFS LZ4)  
다국어 참조: `assets/assetpack/message_assets_all_dcc6de1f50674446e5a3f5665661c812.bundle` (`system_ko`, `etc_text_ko` 등 48개 TSV)

> 본 문서는 번들에서 직접 추출한 **96개 CSV 원본**을 기준으로 **확인된 사실(실측 행/컬럼/값)**과 **해석(관계 모델·Godot 이식 시사점)**을 구분해 기록한다.

---

## 1. 확인된 사실: 핵심 아키텍처 — `content` 통합 레지스트리

FF6 Pixel Remaster의 모든 게임 내 오브젝트(아이템·무기·방어구/액세서리·어빌리티·길·커맨드·마석)는 **`content.csv` (`1,719`행)**의 통합 `content_id`를 통해 참조된다. 상점(`product`), 드랍/훔치기(`monster`), 습득(`learning`), 보물상자(`treasure_box`)가 모두 `content_id` 하나로 통일되어 있다.

| `content.type_id` | 행 수 | 대응 마스터 테이블 | 한국어 샘플 (`system_ko`) |
|---:|---:|---|---|
| `1` | `50` | `item.csv` | 포션, 하이 포션, 엑스 포션, 에테르, 에테르 터보 |
| `2` | `91` | `weapon.csv` | 맨손, 대거, 미스릴 나이프, 맹고쉬, 에어 나이프 |
| `3` | `132` | `armor.csv` (방패·투구·갑옷·액세서리 통합) | 없음(슬롯 기본값 4종), 버클러 등 |
| `4` | `1,385` | `ability.csv` (마법·특기·몬스터 기술) | 공격, 방어, 열 변경, 파이어, 알테마 등 |
| `5` | `1` | 길(통화) | 길 |
| `7` | `33` | `command.csv` (기본/고유 전투 커맨드) | 공격, 방어, 아이템, 마법, 트랜스, 필살검 등 |
| `9` | `27` | 마석 / 에스퍼 (`27`종 전원) | 라무, 기린, 세이렌, 캐트시, 이프리트 등 |

---

## 2. 확인된 사실: 도메인별 96종 마스터 테이블 카탈로그

### A. 전투·어빌리티·상태이상 (17종)
| 테이블 | 행 수 | 컬럼 수 | 핵심 컬럼 / 역할 |
|---|---:|---:|---|
| `ability` | `1,530` | `38` | `id`, `ability_group_id`, `type_id`, `attribute_id`, `use_value`(MP), `standard_value`(위력), `accuracy_rate`, `battle_renge_id`, `invalid_reflection`, `invalid_boss`, `battle_function_group_id`, `process_prog`, `data_a/b/c` |
| `ability_group` | `9` | `3` | 커맨드별 어빌리티 목록 분류 (`1`=마법, `3`=필살검, `4`=필살기, `5`=습득한 기술, `6`=춤, `7`=마도, `8`=날뛰기) |
| `ability_random_group` | `2,620` | `5` | `group_id`, `ability_id`, `invocation_rate`, `condition_group_id` (날뛰기·춤·스케치·슬롯 확률 풀) |
| `command` | `694` | `23` | 31개 기본/고유 커맨드 + 서브 커맨드(`command_type`, `execution_type`, `list_type`, `ability_group_id`, `command_wait`) |
| `command_group` | `1,032` | `3` | `group_type`, `command_id` (몬스터 조종하기 등) |
| `sub_command` | `3` | `3` | 보조 커맨드 매핑 |
| `condition` | `100` | `29` | 상태이상/버프 100종 (`condition_type`, `system_type`, `until_type/value`, `rate_type1/2`, `erase_condition_group_id`, `game_over_target`) |
| `condition_group` | `3,935` | `5` | `group_id`, `condition_id`, `type_id`, `invocation_rate` |
| `erase_condition_group` | `80` | `5` | 피격/턴경과/사망 시 해제되는 상태이상 그룹 |
| `attribute` / `attribute_group` | `8` / `421` | `1` / `5` | 8대 속성(화/빙/뇌/독/풍/성/지/수) 및 약점/반감/무효/흡수 그룹 |
| `function` / `function_group` | `72` / `434` | `3` / `13` | `function1..3_id` + `value1..3` 조합 효과 디스패치(장비 패시브·액세서리·스킬 특수효과) |
| `action` | `9` | `2` | 기본 액션 정의 |
| `battle_flag_group` | `67` | `3` | 전투 규칙 플래그(도주 불가, 게임오버 면제, 백어택 금지 등) |
| `chanting` | `78` | `4` | 영창 이펙트 매핑 |
| `species_group` | `4` | `3` | 종족 특효 그룹(언데드·인간 등) |

### B. 캐릭터·성장·장비·마석 습득 (21종)
| 테이블 | 행 수 | 컬럼 수 | 핵심 컬럼 / 역할 |
|---|---:|---:|---|
| `character_status` | `34` | `49` | 플레이어블 14명 + 게스트/NPC 20명 초기 스탯·커맨드 6슬롯·초기 장비 6슬롯 |
| `character_default_name` | `14` | `4` | 메인 파티 14명 기본 이름 태그 |
| `job` / `job_group` | `22` / `69` | `13` / `23` | 캐릭터별 직업/장비 가능 비트마스크(`job1_accept`..`job22_accept`) |
| `exp_table` | `99` | `5` | Lv 1~99 누적 경험치 (`Lv2=32`, `Lv3=96`, `Lv4=208`, `Lv5=400`, `Lv10=2,976` ...) |
| `growth_curve` | `99` | `27` | Lv 1~99 기본 HP/MP 상승 곡선 (`intermediate_growth_curve` `33`행과 연동) |
| `learning` | `211` | `6` | 4가지 습득 경로 통합 테이블 (`type_id` `1`=레벨업 `60`건, `2`=마석 `92`건, `3`=모그 춤 지형 `50`건, `4`=장비 습득 `9`건) |
| `weapon` / `weapon_group` | `91` / `21` | `41` / `3` | 공격력·명중·양손/후열/투척/추가발동(`trigger_ability_id`)·스탯 보정·`process_prog` |
| `armor` | `132` | `35` | 방어/마법방어/회피/마법회피/속성·상태 내성/장착 패시브(`wear_function_group_id`) |
| `parts_group` | `5` | `7` | 6개 장착 부위(`equip1_possible`..`equip6_possible`: 오른손/왼손/머리/몸/액세서리1/2) |
| `item` | `50` | `26` | 소비 아이템(`throw_flag`, `machine_flag`, `menu/battle_function_group_id`, `buy/sell`) |
| `initialize_data` | `12` | `4` | 새 게임 시작 시 초기 설정값 |
| `parameter` | `25` | `3` | 파라미터 표시 정의 (`parameter_correction/group/set`, `initialize_name`, `player_lines`는 FF6에서 0행 미사용) |

### C. 몬스터·인카운트·도감 (14종)
| 테이블 | 행 수 | 컬럼 수 | 핵심 컬럼 / 역할 |
|---|---:|---:|---|
| `monster` | `508` | `68` | HP/MP/스탯/속성·상태내성/경험치/길/드랍8슬롯/훔치기4슬롯/`script_id`(AI) + FF6 전용(`p_use_ability_random_group_id`=스케치, `command_group_type`=조종, `rage_ability_random_group_id`=날뛰기) |
| `monster_ai_script` | `474` | `2` | 몬스터 AI 스크립트 이름 매핑 |
| `monster_party` | `1,062` | `51` | 최대 9체 배치(`monster1..9` + `x/y/group`), 전투 배경/BGM, 이벤트 `script_name`, `get_ap`(마법 습득치!), `battle_pattern1..6`, `not_escape` |
| `monster_set` | `361` | `33` | 구역별 `monster_party` 출현 테이블 및 가중치(최대 16슬롯) |
| `encount_area` / `encount_area_grid` | `188` / `3` | `34` / `6` | 월드맵 격자별·지형(`foot01..foot32`)별 `monster_set` 매핑 |
| `monster_asset` / `monster_flag_group` | `365` / `12` | `7` / `3` | 스프라이트/얼굴·입 좌표, 보스·언데드 등 플래그 |
| `picture_book` / `picture_book_group` | `357` / `357` | `7` / `4` | 몬스터 도감 357종 및 AR 배틀/서식지 연결 (`habitat_*` 3종 포함) |

### D. 맵·이동수단·상점·보물·연출·시스템 (44종)
- **맵/스크립트**: `map` (`649`행 — `required_steps_min/max`, `monster_set_id`, `save_availability`, `bgm_id`), `area` (`77`), `map_script` (`626`), `script` (`1,526`), `mapobject` (`406`), `resident_mapobject` (`1`), `npc` (`3`), `foot_information` (`32`), `tile_damage` (`2`)
- **이동수단/GPS**: `transportation` (`8`행 — 도보/초코보/비공정 블랙잭·팔콘/마도아머 등), `transportation_group` (`7`), `landing_group` (`6`), `gps` (`10`), `gps_point` (`97`), `gps_point_group` (`2`)
- **경제/수집**: `product` (`633`), `product_group` (`92`개 상점), `shop_sign` (`71`), `treasure_box` (`271`), `achievement` (`185`), `gallery_list` (`158`)
- **에셋/사운드/UI**: `bgm_asset` (`105`), `se_asset` (`649`), `battle_background_asset` (`58`), `battle_effect_asset` (`720`), `battle_equipment_asset` (`113`), `character_asset` (`2,380`), `character_asset_posture` (`756`), `field_character_asset` (`47`), `sound_player_list` (`61`), `sound_npc_list` (`191`), `sound_pc_list` (`16`), `speaker_asset` (`15`), `icon` (`44`), `message_conclusion` (`520`), `name` (`532`), `name_sort` (`546`), `game_constant_int` (`125`), `lang` (`7`)

---

## 3. 확인된 사실: 핵심 수치 상수 (`game_constant_int.csv`)

### 스탯·전투 상한
- `MAX_LV = 99`, `MAX_EXP = 15,000,000`, `MAX_HP = 9,999`, `MAX_MP = 999`, `MAX_HIT_VALUE = 9,999`
- 기본 4스탯 상한: `MAX_STRNGTH = 128`, `MAX_VITALITY = 128`, `MAX_AGILITY = 128`, `MAX_MAGIC = 128`
- 전투 파생 스탯 상한: `MAX_ATTACK = 255`, `MAX_DEFENSE = 255`, `MAX_ABILITY_DEFENSE = 255`, `MAX_ABILITY_ATTACK = 128`, `MAX_ACCURACY_RATE = 255`, `MAX_EVASION_RATE = 255`, `MAX_ABILITY_EVASION_RATE = 255`
- 경제/수집: `MAX_GIL = 9,999,999`, `MAX_ITEM = 99`, `TOTAL_CHEST_COUNT = 214`, `ALL_HIDDENITEM = 50`

### ATB(Active Time Battle) 및 인카운트 상수
- **ATB 게이지 총량**: `ATB_TOTAL_AMOUNT = 550`
- **ATB 가속 계수**: 아군 `ATP_COEFFICIENT = 21`, 적 `ENEMY_ATP_COEFFICIENT = 12`
- **전투 개시 초기 ATB (`value1`~`value2` 범위)**:
  - 통상전: 아군 `50~80`, 적 `50~80`
  - 선제공격(`PREEMPTIVE`) / 사이드 어택(`SIDE_ATTACK`): 아군 `100`, 적 `0`
  - 백어택(`BACK_ATTACK`): 아군 `0`, 적 `100`
  - 협공(`CROSS_FIRE`): 아군 `20~50`, 적 `50~80`
- **인카운트 진형 확률**: 통상 `68%`, 백어택 `13%`, 선제공격 `13%`, 협공 `3%`, 사이드어택 `3%`
- **도주 쿨타임**: `BATTLE_ESCAPE_COOL_TIME = 340`
- **드랍 / 훔치기 확률**: 1슬롯(일반) `88%`, 2슬롯(레어) `12%` (원작 FF6의 7/8, 1/8 비율)
- **적 타깃팅 기본 가중치**: 4인 파티 균등 `25 / 25 / 25 / 25`

---

## 4. 확인된 사실: 메인 14인 + 게스트 캐릭터 및 31종 커맨드

### 메인 플레이어블 14인 (`character_status.csv` id `1`~`14`)
| ID | 캐릭터 | 초기 Lv | HP | MP | 힘 | 체력 | 민첩 | 마력 | 기본 커맨드 슬롯 (1~4) |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 티나 (`??????`) | 3 | 63 | 27 | 31 | 28 | 33 | 39 | 공격(1), 마도(26), 돌아가기(9), 마법(7) |
| 2 | 로크 | 1 | 48 | 7 | 37 | 31 | 40 | 28 | 공격(1), 마도(26), 훔치기(10), 아이템(3) |
| 3 | 카이엔 | 1 | 53 | 5 | 40 | 33 | 28 | 25 | 공격(1), 마도(26), 필살검(12), 아이템(3) |
| 4 | 섀도 | 1 | 51 | 6 | 39 | 30 | 38 | 33 | 공격(1), 마도(26), 던지기(13), 아이템(3) |
| 5 | 에드거 | 1 | 49 | 6 | 39 | 34 | 30 | 29 | 공격(1), 마도(26), 기계(14), 아이템(3) |
| 6 | 매슈 | 1 | 58 | 3 | 47 | 39 | 37 | 28 | 공격(1), 마도(26), 필살기(15), 아이템(3) |
| 7 | 셀리스 | 1 | 44 | 15 | 34 | 31 | 34 | 36 | 공격(1), 마도(26), 마봉검(16), 마법(7) |
| 8 | 스트라고스 | 1 | 35 | 13 | 28 | 19 | 25 | 34 | 공격(1), 마도(26), 습득한 기술(17), 아이템(3) |
| 9 | 릴름 | 1 | 37 | 18 | 26 | 22 | 34 | 44 | 공격(1), 마도(26), 스케치(18), 아이템(3) |
| 10 | 세쳐 | 1 | 46 | 9 | 36 | 32 | 32 | 29 | 공격(1), 마도(26), 슬롯(20), 아이템(3) |
| 11 | 모그 | 1 | 39 | 16 | 29 | 26 | 36 | 35 | 공격(1), 마도(26), 춤(22), 아이템(3) |
| 12 | 가우 | 1 | 45 | 10 | 44 | 36 | 38 | 34 | 마도(26), 날뛰기(23), 뛰어들기(24), 아이템(3) |
| 13 | 고고 | 1 | 36 | 12 | 25 | 20 | 30 | 26 | 마도(26), 흉내내기(25) (+ 커스텀 3슬롯) |
| 14 | 우마로 | 1 | 60 | 0 | 57 | 46 | 33 | 37 | 마도(26) (전투 중 AI 자동 행동) |

> 게스트/이벤트 캐릭터(`id 15`~`34`): 바넌(기도하기), 레오(쇼크), 유령 2종(씌기), 나르셰 모그리 10마리(모그린~즈모모그), 마딘, 웨지, 빅스, 케프카 등.

---

## 5. 해석: 데이터 관계도 및 Godot 템플릿 설계 시사점

```mermaid
flowchart LR
    Map["map (649)"] --> EncGrid["encount_area / monster_set"]
    EncGrid --> MParty["monster_party (1,062)"]
    MParty --> Monster["monster (508)"]
    Monster --> AI["monster_ai_script (474)"]
    Monster --> Content["content 통합 ID (1,719)"]
    Char["character_status (34)"] --> Cmd["command (694)"]
    Cmd --> Abil["ability (1,530)"]
    Abil --> Func["function_group (434)"]
    Abil --> Cond["condition / condition_group"]
    Learn["learning (211: Lv/마석/춤/장비)"] --> Content
    Product["product (633) / treasure_box (271)"] --> Content
```

- **Godot/PlayForge 이식 강점**: 96개 테이블이 `content_id` / `function_group_id` / `condition_group_id` 3개의 축으로 정규화되어 있어, Godot의 `Resource` 또는 JSON/SQLite 마스터 DB로 1:1 매핑하기에 매우 깔끔하다.
- **FF6 고유 확장 포인트**: `ability.process_prog` / `weapon.process_prog` / `armor.process_prog` 컬럼이 `Serial.FF6.ProcessProgName` 열거형과 연결되어 특수 공식(예: 알테마 웨폰 HP 비례 공격력, 다이스 고정 데미지, 마봉검 흡수 등)을 데이터에서 훅(hook)하는 구조로 추정된다(Phase 2에서 IL2CPP 심볼과 교차 검증 예정).
