# Final Fantasy VI Pixel Remaster UI·SEAD 오디오·폰트 및 HD-2D 오페라 분석

작성일: 2026-11-29  
근거 원본:
- `assets/aa/catalog.json`, `assets/assetpack/ff6_se_*.bundle`, `assets/assetpack/ff0_system_*.bundle`
- `assets/font_*.manifest` / `assets/font_*.bundle`
- `assets/bin/Data/Managed/Metadata/global-metadata.dat` (`SEAD.*`, `Last.UI.*`, `Serial.FF6.UI.*`, `Last.FF6.Opera.*`, `Systems.Encryption.*`)

> 본 문서는 바이너리/카탈로그/메타데이터 실측 기반의 **확인된 사실**과 **해석**을 구분해 기록한다.

---

## 1. 확인된 사실: 이원 UI 아키텍처 (Touch vs KeyInput)

APK 전체 용량의 약 `27.5%`(`284.35 MB`)가 입력 방식별 분리 UI 번들에 할당되어 있다.

- **번들 분리**:
  - `touch_*` (`31`개 번들, `182.29 MB`): 모바일 터치 조작 전용 레이아웃·가상 패드·큰 버튼(`touch_common`, `touch_battle`, `touch_menu`, `touch_shop`, `touch_colosseum`, `touch_opera` 등)
  - `key_*` (`19`개 번들, `102.06 MB`): 키보드·게임패드 포커스 커서 기반 레이아웃(`key_field_ui`, `key_library`, `key_colosseum`, `key_party_setting`, `key_opera` 등)
- **코드 계층 (MVC + 공통 베이스)**:
  - 공통 로직/데이터 모델: `Last.UI` (`146`타입), `Serial.FF6.UI` (`5`타입 — `MagicStoneListControllerBase`, `MagicStoneDetailsControllerBase` 등)
  - 입력별 View/Controller 구현: `Last.UI.Touch` (`371`) ↔ `Last.UI.KeyInput` (`334`), `Serial.FF6.UI.Touch` (`49`) ↔ `Serial.FF6.UI.KeyInput` (`49`)
  - 런타임 전환 가이드: `Last.UI.Touch.Map.OperationSwitchGuideController` (터치↔게임패드 전환 안내)
- **씬 모듈화**: `MainGame`, `FieldMap`, `WorldMap`, `Battle`, `BattleMenu`, `CampMenu`, `SecondMenu`, `ShopMenu`, `GameUi`, `MessageWindow`, `MiniGame` 등 기능별 Additive 씬으로 분리되어 메모리 점유를 최소화한다.

---

## 2. 확인된 사실: SEAD (`libsead.so`) 오디오 시스템

Square Enix 사내 사운드 엔진 **SEAD (Square Enix Audio Driver)**가 `libsead.so` (`arm64-v8a` `1.24 MB`, `armeabi-v7a` `0.99 MB`) 네이티브 플러그인 + C# 바인딩(`SEAD.API`, `SeadCategoryController`, `SeadEffectController`, `SeadSpectrumAnalyzer`)으로 동작한다.

### 오디오 자산 규모 (`catalog.json` 및 `master` CSV)
- **BGM (`105`곡, `ff6_bgm` `319.51 MB`)**: `Assets/GameAssets/Serial/Res/Audio/ff6_bgm/SWAV_BGM_FF6_*.adr.mab.bytes` (오페라 다국어 보컬/변주 및 최종전 4악장 `01a`/`01b`/`01c`/`01ab_Last`, `60a`/`60a1`/`60a2`/`60b` 등 세그먼트 분리)
- **SE / 전투 이펙트음 (`1,164`개 `.sab.bytes`)**: `ff6_battle_effect` (`463`), `ff6_se` (`100`) + FF0~FF5 공용 효과음 재사용(`se_asset.csv` 총 `649`행)

### 바이너리 컨테이너 구조 (직접 관찰: `SWAV_ff6_se001_footstep_magearmor.sab`, `se007_aura_loop.sab`)
| 오프셋 | 시그니처 / 필드 | 확인된 값 |
|---|---|---|
| `0x00` | Magic | `b'sabf'` (Sound Archive Binary Format; BGM은 `.mab` = `mabf`) |
| `0x04`~`0x0F` | Header | Version `0x02`, Flags `0x01`, HeaderSize `0x0010`, SectionCount `4` |
| `0x10`~`0x1F` | Bank Name | `Se_Original_FF6` / `Se_Common_System` (ASCII) |
| `0x20` | Section 0 | `snd ` (사운드 메타/우선순위/볼륨/카테고리) |
| `0x30` | Section 1 | `seq ` (시퀀스/루프 제어) |
| `0x40` | Section 2 | `trk ` (트랙 매핑) |
| `0x50` | Section 3 | `mtrl` (오디오 머티리얼 헤더) |
| **`0x240`** | **Embedded Audio Codec** | **`b'HCA\x00'` (CRIWARE High Compression Audio — 비암호화 표준 HCA 스트림)** |

- `SeadEffectController` / `SeadEffectPresetList`를 통해 동굴·실내 맵의 `map.csv` `reverb_flag`에 따라 실시간 리버브 이펙트 프리셋을 적용한다.

---

## 3. 확인된 사실: 폰트 번들 암호화 및 다국어 텍스트 파이프라인

- **다국어 텍스트 (`message_assets_all_*.bundle`, `2.37 MB`)**:
  - 12개 언어(`de`, `en`, `es`, `fr`, `it`, `ja`, `ko`, `pt`, `ru`, `th`, `zhc`, `zht`) × 4종(`etc_text`, `story_cha`, `story_mes`, `system`) = `48`개 평문 UTF-8 TSV (`KEY\tTEXT`).
  - 인라인 태그 규격: `<IC_BMGC>`, `<IC_WMGC>`, `<IC_IMGC>`, `<IC_LMGC>`, `<IC_DRAG>`, `<IC_NIF>`, `<IC_SHIELD>` (`icon.csv` `44`행과 매핑) + `ContentReplaceText` 치환 토큰.
- **폰트 번들 (`assets/font_*.bundle`, 12개)**:
  - `assets/font_*.manifest`에 Unity `ClassTypes`: `21`(Material), `28`(Texture2D), `48`(Shader), `128`(Font)이 기록되어 있어 원본은 표준 Unity AssetBundle이다.
  - 그러나 `.bundle` 파일 자체는 `UnityFS` 시그니처 대신 바이너리 암호문으로 저장되어 있으며, IL2CPP에 `Last.Management.FontLoader.LoadAssetBundle`, `Last.Management.FontManager`, `Systems.Encryption.RijndaelUtil`(`Encrypt`/`Decrypt`)이 존재한다.
  - **해석**: 상용 폰트(Fontworks 등) 라이선스 보호를 위해 폰트 AssetBundle만 AES/Rijndael 암호화 후 런타임 메모리에서 복호화해 `AssetBundle.LoadFromMemory`로 로드하는 구조로 판단된다(게임 로직·데이터·스프라이트·오디오 번들은 비암호화).

---

## 4. 확인된 사실: HD-2D 오페라 시퀀스 (`ff6_opera_*`, `67.11 MB`)

FF6 Pixel Remaster의 대표 리메이크 연출인 마리아와 드라코 오페라 장면은 일반 2D 타일맵이 아닌 **전용 3D HD-2D 스테이지 + Unity Timeline 연출 파이프라인**으로 제작되었다.

- **번들 구성 (`764`개 카탈로그 항목, 총 `67.11 MB`)**:
  - `ff6_opera_stage_event` (`37.94 MB`, `373` 항목): 무대 본편 컷신(`Timeline_C01`~`C10`, `ALL_ROOT_01`~`08Timeline`)
  - `ff6_opera_opera_event` (`20.62 MB`, `252` 항목): 마리아 오페라 가창(`ALL_ROOT06/07_Timeline`, `chr_maria_opera.png`)
  - `ff6_opera_dance_stage` (`8.54 MB`, `118` 항목): 무도회 댄스 시퀀스(`DS_ROOT_00`~`AllTimeline`)
  - UI 번들: `touch_opera` (`2.86 MB`) / `key_opera` (`2.86 MB`)
- **에셋 구성**: `.png` `385`, `.mat` `184`, `.prefab` `57`, `.anim` `55`, `.controller` `34`, **`.playable` (Unity Timeline) `32`**, **`.fbx` (3D 무대/배경 메시) `7`**
- **런타임 제어 클래스**:
  - `Last.FF6.Opera.OperaController` (`LoadPrefab`, `Play`, `PauseBgm`, `PlayBgm`, `IsSuccess`)
  - `Last.FF6.Opera.OperaPostProcess` (`SetRenderTexture`, `SetOffsetYatScreenIsWider16vs9`, `CrossFade` — 16:9 초과 울트라와이드 화면 대응 레터박스/오프셋 및 피사계심도·크로스페이드 후처리)
  - `Last.Management.OperaMessageSelectClient` & `OperaMessageWindowClient` (가사 타이밍 동기화 자막 + 3지선다 가사 선택 UI)

---

## 5. 해석: Godot/PlayForge 이식 시사점

1. **단일 UI 씬 + 입력 어댑터**: FF6 PR처럼 `touch_*`와 `key_*` 에셋을 284MB씩 중복 패키징할 필요 없이, Godot 4의 `Control` 테마·앵커·포커스 내비게이션(`grab_focus`)을 공유하고 가상 조이패드/터치 오버레이만 조건부 표시하면 용량과 유지보수 비용을 크게 줄일 수 있다.
2. **오디오 심리스 루프**: SEAD `mab`/`sab` + `HCA` 대신 Godot 기본 `AudioStreamOggVorbis` / `AudioStreamWAV`의 `loop_offset`(인트로→루프 구간 지정)과 `AudioServer` 리버브 버스(`AudioEffectReverb`)로 동일한 BGM 루프·동굴 리버브를 외부 네이티브 라이브러리 없이 웹/모바일/PC 공통 구현할 수 있다.
3. **HD-2D 오페라형 연출**: Godot 4의 `Node3D` 무대 + `Sprite3D`(픽셀 빌보드) + `AnimationPlayer` 타임라인 + `WorldEnvironment`(DOF/Glow)로 동일한 HD-2D 컷신을 경량 재현할 수 있다.
