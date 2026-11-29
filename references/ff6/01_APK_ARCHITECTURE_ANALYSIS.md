# Final Fantasy VI Pixel Remaster APK 구조 및 아키텍처 분석 (`v1.0.1`)

작성일: 2026-11-29  
대상 파일: `d:\games\FINAL-FANTASY-VI-PIXEL-REMASTER-APK-1.0.1.apk` (`1,083,549,416 bytes`, `1,033.35 MB`)  
분석 방법: Python 표준 라이브러리(`zipfile`, `json`, `struct`) 기반 정적 바이너리/메타데이터 분석

> 본 문서는 **확인된 사실 / 직접 관찰**과 **해석/추정**을 구분해 기술한다.

---

## 1. 확인된 사실: APK 기본 메타데이터 및 런타임 스택

| 항목 | 확인된 값 | 근거 파일 |
|---|---|---|
| APK 전체 크기 / 엔트리 수 | `1,033.35 MB` (`1,083,549,416 bytes`) / `2,513`개 | ZIP Central Directory |
| 게임 엔진 | **Unity `2019.4.19f1`** (`unity default resources`: `2019.4.11f1`) | `assets/bin/Data/globalgamemanagers` |
| 스크립팅 백엔드 | **IL2CPP** (`global-metadata.dat` v24, magic `0xFAB11BAF`, `9.82 MB`) | `assets/bin/Data/Managed/Metadata/global-metadata.dat` |
| 에셋 관리 | **Unity Addressables `1.16.10`** + Google Play Asset Delivery (`Khepri.AssetDelivery`) | `assets/aa/settings.json`, `global-metadata.dat` |
| 오디오 미들웨어 | **SEAD (Square Enix Audio Driver)** (`libsead.so`) | `lib/arm64-v8a/libsead.so` (`1.24 MB`), `lib/armeabi-v7a/libsead.so` (`0.99 MB`) |
| 지원 ABI | `arm64-v8a` (`66.69 MB`), `armeabi-v7a` (`51.32 MB`) | `lib/` |
| 빌드 리비전 | `68d3c81bf2c470824ccbe52cf0398f06e011b1e0` / `33860` / `* build_ff6_22_02_17_21_00` | `assets/revision.dat` |

### 네이티브 라이브러리 (`lib/`)
- `lib/arm64-v8a/libil2cpp.so`: `48.66 MB` (`armeabi-v7a`: `37.57 MB`) — 컴파일된 C# 게임 로직
- `lib/arm64-v8a/libunity.so`: `16.78 MB` (`armeabi-v7a`: `12.74 MB`) — Unity 2019.4 런타임
- `lib/arm64-v8a/libsead.so`: `1.24 MB` (`armeabi-v7a`: `0.99 MB`) — Square Enix 사운드 드라이버
- `lib/arm64-v8a/libmain.so`: `0.01 MB` (`armeabi-v7a`: `0.02 MB`) — Android 진입점

### 암호화·난독화 상태 (직접 관찰)
- **비암호화(즉시 파싱 가능)**:
  - `assets/aa/catalog.json` (`10.26 MB`) — 평문 JSON
  - `assets/bin/Data/Managed/Metadata/global-metadata.dat` (`9.82 MB`) — 표준 IL2CPP v24 (`0xFAB11BAF`)
  - `assets/assetpack/*.bundle` (`2,348`개, `933.73 MB`) — 표준 `UnityFS` (`5.x.x` / `2019.4.19f1`) 헤더 확인
  - `assets/aa/Android/*.bundle` (`2`개) — 표준 `UnityFS` 헤더 확인
- **암호화/난독화**:
  - `assets/font_*.bundle` (`12`개 언어 폰트 번들, `font_ja.bundle` `5.33 MB` 등) — `UnityFS` 시그니처가 아닌 바이너리 헤더(`b'f3\xad\x9b...'`)로 암호화되어 있음

---

## 2. 직접 관찰: APK 용량 및 AssetPack 번들 구조

전체 `1,033.35 MB` 중 **`933.73 MB` (90.4%)**가 `assets/assetpack/` 아래 **2,348개 `.bundle` 파일**로 구성되어 있다.

### 상위 카테고리별 번들 분포 (용량순)

| 접두어 카테고리 | 번들 수 | 총 용량 | 주요 내용 |
|---|---:|---:|---|
| `ff6_*` | 7 | `409.21 MB` | `ff6_bgm` (`319.51 MB`), `ff6_opera_stage_event` (`37.94 MB`), `ff6_opera_opera_event` (`20.62 MB`), `ff6_battle_effect` (`16.67 MB`), `ff6_opera_dance_stage` (`8.54 MB`), `ff6_se` (`4.91 MB`) |
| `touch_*` | 31 | `182.29 MB` | 모바일 터치 전용 UI 프리팹/아틀라스 (`touch_common`, `touch_menu`, `touch_battle`, `touch_shop`, `touch_colosseum`, `touch_opera` 등) |
| `key_*` | 19 | `102.06 MB` | 키보드/게임패드 전용 UI 프리팹/아틀라스 (`key_field_ui`, `key_library`, `key_colosseum`, `key_gallery`, `key_opera` 등) |
| `map_*` | 257 | `73.95 MB` | 개별 필드/던전/마을 맵(`map_30031` 등), 원경(`map_far_*` 29개), 근경(`map_near`), `map_ui`, `map_world`, `map_script` |
| `gl_*` | 158 | `31.20 MB` | 갤러리 일러스트 (`gl_ff6_*`) |
| `ef_*` | 781 | `28.71 MB` | 전투/마법/소환수/필드 이펙트 (`ef_ff6_*` 728개 + `ef_ff0/1/4/5` 공용 이펙트) |
| `scene_*` | 8 | `17.23 MB` | Unity 씬 번들 (`scene_tools_scenes_all` `7.13 MB` 포함) |
| `effects_*` | 2 | `17.10 MB` | 공용 이펙트 텍스처(`16.56 MB`) 및 메시(`0.54 MB`) |
| `common_*` | 9 | `11.17 MB` | 공용 리소스/배틀 스크립트/메시지 |
| `bg_*` | 58 | `8.90 MB` | 전투 배경 (`bg_ff6_*`) |
| `mo_*` / `mt_*` / `mn_*` | 827 | `7.72 MB` | 캐릭터/NPC/몬스터 스프라이트 (`mo_ff6_*` 306개, `mt_ff6_*` 332개, `mn_ff6_*` 189개) |
| `ff0`~`ff5` 공용 오디오 | 12 | `26.34 MB` | Pixel Remaster 시리즈 공용 SE/이펙트 오디오 |
| `message_*` | 1 | `2.37 MB` | 12개 언어 텍스트 (`message_assets_all_dcc6de1f50674446e5a3f5665661c812.bundle`) |
| `world1`/`world2`/`world_skybox` | 3 | `1.36 MB` | 붕괴 전(`world1`)·붕괴 후(`world2`) 월드맵 및 스카이박스 |
| `master_*` | 1 | `0.32 MB` | **96종 게임 마스터 CSV 테이블** (`master_assets_all_159cb96e89e23e924e3e0fc0ec6bce68.bundle`) |

### 핵심 데이터 번들 목록 (Phase 1~4 최우선 추출 대상)
- **마스터 데이터 (96 CSV)**: `assets/assetpack/master_assets_all_159cb96e89e23e924e3e0fc0ec6bce68.bundle` (`329.5 KB`)
- **다국어 메시지 (48 TXT)**: `assets/assetpack/message_assets_all_dcc6de1f50674446e5a3f5665661c812.bundle` (`2,429.0 KB`)
- **몬스터 AI (430 JSON)**: `assets/assetpack/monster_ai_assets_all_61c618374484b449982aa1e940fbfb35.bundle` (`83.9 KB`)
- **배틀 스크립트**: `assets/assetpack/battle_script_assets_all_a01bc6a52cecbb0ce651beff884f77d8.bundle` (`39.4 KB`)
- **맵 공용 스크립트**: `assets/assetpack/map_script_assets_all_73c520c406ecc8344da4a39a386ece78.bundle` (`4.4 KB`)
- **월드맵 (WoB / WoR)**: `world1_assets_all_*.bundle` (`537.7 KB`), `world2_assets_all_*.bundle` (`151.8 KB`), `map_world_assets_all_*.bundle` (`22.3 KB`)

---

## 3. 직접 관찰: Addressables 카탈로그 (`catalog.json`) 자산 구조

`assets/aa/catalog.json`에는 총 **`26,679`개**의 `m_InternalIds`가 등록되어 있다.

### 자산 확장자 분포
- `.png`: `8,001` | `.json`: `6,951` | `.mat`: `3,666` | `.prefab`: `2,639` | `.bytes` (SEAD 오디오): `1,269`
- `.anim`: `453` | `.controller`: `383` | `.spriteatlas`: `310` | `.txt`: `252` | `.fbx`: `159` | `.csv`: `96` | `.shader`: `53` | `.unity`: `37` | `.playable` (Timeline): `32`

### 게임 데이터 디렉터리 구조 (`Assets/GameAssets/`)
- `Serial/Data/Master/` (**96개 `.csv`**):
  - **전투/스킬/상태**: `ability`, `ability_group`, `ability_random_group`, `action`, `attribute`, `attribute_group`, `battle_flag_group`, `chanting`, `command`, `command_group`, `sub_command`, `condition`, `condition_group`, `erase_condition_group`, `function`, `function_group`, `species_group`
  - **캐릭터/성장/장비**: `character_status`, `character_default_name`, `exp_table`, `growth_curve`, `intermediate_growth_curve`, `job`, `job_group`, `learning`, `parameter`, `parameter_correction`, `parameter_group`, `parameter_set`, `parts_group`, `weapon`, `weapon_group`, `armor`, `item`, `initialize_data`, `initialize_name`
  - **몬스터/인카운트**: `monster`, `monster_ai_script`, `monster_asset`, `monster_flag_group`, `monster_party`, `monster_set`, `encount_area`, `encount_area_grid`, `encount_effect`, `habitat_asset`, `habitat_point`, `habitat_point_group`, `picture_book`, `picture_book_group`
  - **맵/월드/오브젝트/상점**: `area`, `map`, `map_script`, `mapobject`, `resident_mapobject`, `npc`, `script`, `tile_damage`, `foot_information`, `landing_group`, `transportation`, `transportation_group`, `treasure_box`, `product`, `product_group`, `shop_sign`, `gps`, `gps_point`, `gps_point_group`
  - **연출/오디오/시스템**: `battle_background_asset`, `battle_bgm_asset`, `battle_effect_asset`, `battle_equipment_asset`, `battle_weapon_asset`, `bgm_asset`, `se_asset`, `character_asset`, `character_asset_posture`, `equipment_asset_posture`, `field_character_asset`, `speaker_asset`, `sound_npc_list`, `sound_pc_list`, `sound_player_list`, `content`, `content_flag_group`, `content_type`, `game_constant_int`, `achievement`, `gallery_list`, `icon`, `lang`, `message_conclusion`, `name`, `name_sort`, `player_lines`
- `Serial/Data/Message/` (**48개 `.txt`**):
  - 12개 언어(`de`, `en`, `es`, `fr`, `it`, `ja`, `ko`, `pt`, `ru`, `th`, `zhc`, `zht`) × 4개 세트(`etc_text`, `story_cha`, `story_mes`, `system`)
- `Serial/Data/BattleExtraData/battle_extra_data.json` (`1`개)
- `Serial/Res/Map/` (**211개 `Map_*` 폴더**) + `Serial/Res/Battle/BattleScript/` + `Serial/Res/Battle/MonsterAI/` (`430`개) + `Serial/Res/Opera/` (`StageEvent` 373, `OperaEvent` 252, `DanceStageEvent` 118)
- `Common/Data/Sandbox/` & `Common/Data/Tools/ScriptEditor/`: 개발용 스크립트 에디터 마스터(`common_master.json`, `script_sandbox.json`) 포함

### Unity 씬 구성 (총 37개 `.unity`)
- **MainGame (11)**: `MainGame`, `FieldMap`, `WorldMap`, `Battle`, `BattleMenu`, `CampMenu`, `SecondMenu`, `ShopMenu`, `GameUi`, `MessageWindow`, `MiniGame`
- **Title / Splash (5)**: `Splash`, `Title`, `TitleScreen`, `NewGame`, `CloudSave`
- **Extra (16)**: `ExtraLibrary` (도감 + `ArBattle` 몬스터 시뮬레이션 전투 11개), `ExtraGallery` (3개), `ExtraSound` (2개)
- **Tools / Mock (5)**: `SaveDataEditor`, `ScriptEditor`, `FieldMockScene`, `SceneFieldMockMain`, `Mock/Battle`

---

## 4. 직접 관찰: IL2CPP C# 코드 아키텍처 (`global-metadata.dat`)

`global-metadata.dat`에는 총 **45개 어셈블리**가 등록되어 있으며, 게임 본체 코드는 **`Assembly-CSharp.dll` (`6,430`개 타입)**에 집중되어 있다.

### 계층 구조: 공통 엔진(`Last.*`) + FF6 확장(`Serial.FF6.*`)

1. **공통 Pixel Remaster 프레임워크 (`Last.*`)**
   - `Last.Battle` (`337`개), `Last.Battle.Function` (`110`개), `Last.Battle.Effect` (`80`개), `Last.Battle.Damage` (`14`개), `Last.Battle.AI` (`2`개)
     - 행동 선택기 예: `ActSelectPlayer`, `ActSelectEnemy`, `ActSelectAutoCayenne` (카이엔 검기), `ActSelectColosseum` (콜로세움), `ActSelectDance` (모그 춤), `ActSelectManipulate` (조종), `ActSelectQuick` (퀵), `ActSelectRampage` (가우 날뛰기), `ActSelectSketch` (릴름 스케치), `ActSelectUmalo` (우마로)
   - `Last.Systems` (`56`개) — `IBattleCalculationProvider`, `CalcControllerProvider`, `GrowthCurveUtility`, `EquipUtility`, `ConditionUtility`, `ExpUtility`, `GameConstantIntUtility`
   - `Last.Data.Master` (`101`개) — 96종 Master CSV에 대응하는 ORM/모델 클래스
   - `Last.Data.User` (`19`개) — `UserSaveData`, `OwnedCharacterData`, `OwnedAbility`, `OwnedItemData`, `OwnedTransportationData`, `Corps` (멀티 파티 편성)
   - `Last.Map` (`181`개) + `Last.Entity.Field` (`44`개) — `BirdView` / `BirdViewAirShipAutoMoveController` (3D 투영 월드맵·비공정), `EncountGridData` / `EncounterLot`, `DamageFloor`, `EventActionScript`
   - `Last.Interpreter` (`13`개) + `Last.Interpreter.Instructions` (`9`개) + `SystemCall` (`4`개) — JSON 기반 이벤트/배틀 스크립트 인터프리터 VM
   - `Last.Management` (`147`개) + `Last.Management.Audio` (`12`개) + `Last.Management.Cloud` (`18`개)
   - `Last.UI` (`146`개) + `Last.UI.Touch` (`371`개) + `Last.UI.KeyInput` (`334`개) — 입력 장치별 MVC(`Controller` + `View`) 완전 분리 구조
   - `Last.FF6.Demo` (`4`개), `Last.FF6.Opera` (`2`개), `Last.Battle.Animation.FF6` (`2`개)

2. **FF6 전용 구현 (`Serial.FF6.*`)**
   - `Serial.FF6.Battle` (`7`개): `BattleActExectionSerial`, `BattleWeaponSerial`, `AddConditionFunctionSerial`, `RecoveryConditionFunctionFF6`, `RecoveryFunctionSerial` 등
   - `Serial.FF6.Calc` (`3`개): `FunctionProvider`, `BattleConditionFunctionProvider`, `UniqueUpdateParameterProvider`
   - `Serial.FF6.Management` (`42`개): `AbilitySerialDataFF6`, `BlockMagicSwordData` (마봉검), `ColosseumInfomationData`, `BattleCursorData` 등
   - `Serial.FF6.Map` (`13`개): `AsyncMapManager`, `BirdViewParameterConvertor`, `TelepoCacheLogic`, `PlayerControllerSwitchLogic` (멀티 파티 전환), `Transportation` / `TransportationEvent`
   - `Serial.FF6.UI` (`5`개): `MagicStoneAbilityData`, `MagicStoneListControllerBase`, `MagicStoneDetailsControllerBase` (마석/에스퍼 장착 및 마법 습득 UI)
   - `Serial.FF6.UI.Touch` (`49`개) / `Serial.FF6.UI.KeyInput` (`49`개): FF6 전용 어빌리티·마석·장비·엔딩 UI

---

## 5. 해석/추정 및 다음 분석 단계

### 아키텍처 핵심 인사이트 (해석)
1. **완전한 데이터 드리븐 RPG 구조**: 96개 Master CSV + 430개 Monster AI JSON + 배틀/맵 스크립트 JSON + `Last.Interpreter` VM으로 게임 콘텐츠의 대부분이 코드와 분리되어 있다. PlayForge/Godot 템플릿으로 이식할 때 이 스키마 자체가 매우 훌륭한 설계 레퍼런스가 된다.
2. **모바일/PC 이원 UI 설계**: `Touch`와 `KeyInput`이 별도 번들과 별도 Controller/View 네임스페이스로 분리되어 있으며, 공통 베이스(`ControllerBase`)가 데이터 바인딩을 담당한다.
3. **공통 코어 + 타이틀별 Provider 주입**: `IBattleCalculationProvider`, `UniqueUpdateParameterProvider` 같은 인터페이스로 FF6 고유 공식과 특수 커맨드(검기·날뛰기·춤·스케치·콜로세움·마봉검·마석 성장)를 주입한다.

### 바로 진행 가능한 다음 작업 (Phase 1)
1. `UnityPy` 설치(또는 경량 Python UnityFS LZ4 언패커 작성) 후 `master_assets_all_*.bundle`에서 **96종 CSV** 추출
2. `monster_ai_assets_all_*.bundle`, `battle_script_assets_all_*.bundle`, `map_script_assets_all_*.bundle`에서 **JSON 스크립트 샘플** 추출 및 명령어/조건 스키마 분석
3. `global-metadata.dat`에서 `Last.Battle.Function` 110종 및 `Serial.FF6.*` 메서드 시그니처 덤프 → 전투 공식 문서화
