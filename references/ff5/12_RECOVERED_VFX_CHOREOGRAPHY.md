# Final Fantasy V Pixel Remaster 비주얼 이펙트(VFX) 연출·파티클·텍스처 추출 및 복원 (`Phase 12`)

작성일: 2026-11-29  
대상: `d:\games\FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk` (Unity `2019.4.19f1` / `assets/assetpack/ef_*.bundle` / `effects_textures` / `shaders`)

> 본 문서는 `AGENTS.md` 6절에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (실측 및 추출 산출물)

### 1.1 마스터 테이블·번들 매핑 (`battle_effect_asset.csv` 100% 매칭)

- 마스터 테이블 `artifacts/ff5/data/master/battle_effect_asset.csv`: 총 **351행** (고유 `asset_name` **339종**).
  - 스키마: `id`, `asset_name`, `position_type`, `display_type`, `se_asset_id`, `se_asset_id_2`, `critical_se_asset_id`
- APK 내 전체 `assets/assetpack/ef_*.bundle` 472개 중 `battle_effect_asset.csv`의 **339/339종(100.0%, 누락 0)**이 UnityFS v7(LZ4) 번들로 정확히 매칭되었다.
- `ability.csv` 997행 중 **707행**이 `battle_effect_asset_id != 0`으로 이펙트를 직접 참조한다. 소환마법 메뉴 항목(`id 162~176`)은 실제 발동기(`summon_act`, `id 177~194`, 예: 메가플레어·참철검·지옥의 화염)의 `battle_effect_asset_id`를 통해 소환 연출 번들(`ef_ff5_bahamut`, `ef_ff5_odin`, `ef_ff5_ifrit` 등)을 호출한다.

### 1.2 외부 공유 CAB 의존성 구조

339개 전투 이펙트 번들이 참조하는 외부 `SerializedFile`(`m_Externals`)은 다음 6개 번들로 완전 해소되었다.

| 외부 CAB ID | 소유 번들 (APK) | 참조 수 | 주요 내장 에셋 |
|---|---|---:|---|
| `CAB-1180b6d28410a84dc0d22a4a2fc349b7` | `shaders_assets_all_7ba70c50...bundle` | 315 | 커스텀 셰이더 24종 (`LastEffectMaster.shader`, `LastSpriteMaster.shader`, `FilterScreenEffectShader.shader` 등) |
| `CAB-3af328a2c7ebb852b1a0a142517395d0` | `effects_textures_assets_all_cfafcb71...bundle` | 315 | `Texture2D` **987종** + `Sprite` **496종** (파티클 텍스처 + 소환수·특수기 픽셀 스프라이트 `MN_FF5_*` / `EF_FF5_*`) |
| `CAB-54a19281dc85e6bc947b08b441c371cf` | `effects_meshes_assets_all_e57c0e91...bundle` | 129 | 파티클/이펙트 메시 179종 (`EF_Circle00_RT.FBX` 등) |
| `CAB-d883946bac1dfd6908f4962fabd7a9b6` | `defaultlocalgroup_unitybuiltinshaders_...bundle` | 3 | Unity 빌트인 셰이더 5종 |
| `CAB-bb4dafb1851772e90592fad48057874c` | `ef_ff0_cavein_assets_all_...bundle` | 1 | 공용 머티리얼 참조 |
| `CAB-3aac86886fb2ecd7a5d195a494aa8148` | `ef_ff0_hitorange_assets_all_...bundle` | 1 | 공용 머티리얼 참조 |

### 1.3 KTX1 압축 이펙트 텍스처 순수 Python 디코딩 (`etc2_decoder.py`)

`effects_textures_assets_all` 내 987개 `Texture2D` 포맷 분포:

| Unity `TextureFormat` | OpenGL KTX1 `glInternalFormat` | 수량 | 처리 결과 |
|---|---|---:|---|
| `4` (`RGBA32`) | 비압축 | 426 | PNG 복사 완료 |
| `3` (`RGB24`) | 비압축 | 151 | PNG 복사 완료 |
| `47` (`ETC2_RGBA8`) | `0x9278` (`GL_COMPRESSED_RGBA8_ETC2_EAC`) | 292 | `etc2_decoder.py` 순수 Python 디코딩 성공 (292/292) |
| `34` (`ETC_RGB4`) | `0x8d64` (`GL_ETC1_RGB8_OES`) | 116 | `etc2_decoder.py` 순수 Python 디코딩 성공 (116/116) |
| `64` (`ETC_RGB4Crunched`) | Crunch (`Hx`) | 2 | 미지원 (`EF_Wind01_SA`, `EF_Wind14_MS` — 전체의 0.2%) |

- 실행 결과 (`py references/ff5/scripts/etc2_decoder.py`): **408/408 KTX1 디코딩 완료 (4.61초, 오류 0건)** → 총 **985개 RGBA8 PNG**가 `artifacts/ff5/assets/effects/effects_textures_png/`에 통합 생성되었다.
- 디코딩 결과물 중 ETC2_RGBA8_EAC(`EF_Explosion01_SA.png`, `EF_Thunder08_SA.png`) 및 ETC1_RGB8(`EF_Star08_SA.png`, `EF_Sphere00_AK.png`)을 직접 시각 검수하여 알파 채널·색상·상하 반전(`flip_y=True`) 무결성을 확인했다.

### 1.4 Unity 2019.4 TypeTree 기반 전체 VFX 연출 추출 (`extract_vfx.py`)

모든 `ef_*.bundle`은 `enableTypeTree = 1`(Unity 2019.4 format 21 내장 TypeTree)을 포함한다. 순수 Python 재귀 TypeTree 역직렬화기(`references/ff5/scripts/extract_vfx.py`)로 모든 오브젝트를 바이트 오차 `Δ = 0`으로 파싱하고, `EffectPrefab.prefab` 루트 Transform 서브트리 기준으로 중복 서브프리팹을 제거해 추출했다.

- 실행 결과 (`py references/ff5/scripts/extract_vfx.py`, 소요 **12.48초**):
  - 추출 이펙트 수: **339/339종** (`battle_effect_asset.csv` 351행, 누락 0)
  - 출력 경로: `artifacts/ff5/vfx/vfx_catalog.json` + `artifacts/ff5/vfx/effects/<asset_name>.json`
  - **Shuriken `ParticleSystem` 레이어**: **2,801개** (중복 제거 전 5,600개에서 정확히 50% 정규화)
    - 블렌드 모드(`LastEffectMaster` `_Src`/`_Dst`/`_Subtract`): `additive` **1,517** (54.2%), `alpha` **1,262** (45.1%), `subtract` **22** (0.8%)
    - 셰이더 기능 플래그: `GRDIENT_ON` **1,477**, `BASE_TO_ALPHA_ON` **914**, `UVModule` 플립북 **490**, `m_Bursts` 총 **2,369**
  - **`SpriteRenderer` 소환수·오브젝트 레이어**: **71개** (30개 이펙트, 15종 FF5 소환수 전원 + 사냥꾼 동물·마법 해머 포함)
  - **`EffectReactionInspector` / `EffectProperty` 화면·카메라 연출 컨트롤러**: **371개**
  - **`AnimationClip` (`A_EF_*`)**: **112개**
  - **참조 고유 PNG 텍스처**: **357종** (985개 PNG 중 356종 존재, 총 **9.11 MB**, `EF_Wind01_SA.png` 1종만 Crunch 포맷)

---

## 2. 직접 관찰 (Square Enix Pixel Remaster VFX 엔진 구조)

### 2.1 `LastEffectMaster.shader` 그라데이션·루마 알파 파이프라인

원본 Material(`classID 21`) 실측을 통해 Square Enix가 단일 마스터 셰이더 `LastEffectMaster.shader`로 모든 픽셀 리마스터 이펙트를 렌더링하는 방식이 확인되었다.

- **블렌드 결정**: Unity 표준 `_SrcBlend`/`_DstBlend`가 아니라 커스텀 float **`_Src`**, **`_Dst`**를 사용한다.
  - `_Src = 5 (SrcAlpha)`, `_Dst = 1 (One)` → 가산 합성(`additive`)
  - `_Src = 1 (One)`, `_Dst = 10 (OneMinusSrcAlpha)` + `PREMULTIPLYALPHA_ON` → 프리멀티플라이드 알파(`alpha`)
  - `SUBTRACT_ON` (`_Subtract = 1`) → 감산/어둠 연기 합성(`subtract`)
- **그레이스케일 텍스처 채색(`GRDIENT_ON` + `BASE_TO_ALPHA_ON`)**:
  - `EF_Sphere00_AK`(ETC1 무알파 그레이스케일 구체) 같은 공용 텍스처에 **`_GradientBlackColor`**(어두운 외곽색)와 **`_GradientWhiteColor`**(밝은 중심색) 2점 그라데이션 램프를 적용한다.
  - 실측 예시(`EF_FF0_Fire01`): `_GradientBlackColor = [1.0, 0.01, 0.0, 1.0]`(적색) → `_GradientWhiteColor = [1.0, 0.57, 0.06, 1.0]`(황금 주황색), `BASE_TO_ALPHA_ON`으로 픽셀 휘도(luma)를 알파로 변환한다.

### 2.2 `EffectReactionInspector` & `ReactitonType` 화면/타겟 연출 (371개)

IL2CPP 메타데이터(`Global.ReactitonType`, Token `0x0200173e` — 원작 코드 철자 그대로)와 339개 번들의 `EffectProperty`(759개 TypeTree 노드) 실측 분포:

| `ReactitonType` (값) | 출현 수 | 원작 연출 동작 및 대표 이펙트 |
|---|---:|---|
| `DamageColor` (`2`) | 99 | 피격 대상 스프라이트를 `DamageColor1`↔`DamageColor2`로 점멸 (`ef_ff0_fire`, `ef_ff5_bahamut`, `ef_ff5_ifrit`) |
| `MultiplicationColor` (`3`) | 52 | 배경/대상 승산 암전·틴트 (`ef_ff0_flare`, `ef_ff5_carbuncle`, `ef_ff5_odin`, `ef_ff5_titan`) |
| `Curve` (`11`) | 49 | 시전자→대상 베지어 궤적 투사체 이동 (`ef_ff5_zeninage`, `ef_ff5_atomicray`) |
| `AdditionalColor` (`4`) | 41 | 가산 섬광 플래시 (`ef_ff5_mightyguard` 등) |
| `Preset` (`12`) / `Sprite` (`16`) | 40 | 프리셋·스프라이트 교체 연출 (`ef_ff5_catoblepas`) |
| `Raster` (`9`) | 16 | **SNES 라스터 수평 파형 왜곡** (`ef_ff5_ifrit`, `ef_ff5_phoenix` 열기 아지랑이!) |
| `CameraShake` (`0`) | 16 | 카메라 진동 `Shaker.shakerType` (`ef_ff5_titan` type=5, `ef_ff5_bahamut` type=4, `ef_ff5_golem` type=2, `ef_ff5_leviathan` type=1) |
| `NegativePositive` (`5`) | 13 | 화면 색반전(네가포지) 플래시 |
| `Cutting` (`10`) | 1 | **오딘 참철검(`ef_ff5_odin`, `delay=3.5s, play=1.5s`) 적 스프라이트 수평 절단!** |
| `Dissolve` (`36`) / `Mosaic` (`7`) | 2 | 디졸브 소멸·모자이크 픽셀화 |

### 2.3 FF5 15대 소환수 스프라이트·연출 매핑 (15/15 확인)

| 소환수 | 번들명 | 길이 | 파티클 레이어 | 소환수 `SpriteRenderer` 텍스처 | 주요 `EffectProperty` |
|---|---|---:|---:|---|---|
| 초코보 | `ef_ff5_chocobo` | 3.25s | 4 | `MN_FF5_165_C00.png` (×2) | `CameraShake` |
| 실프 | `ef_ff5_sylph` | 3.80s | 15 | `EF_FF5_Sylph00.png` (×4) | `Curve` + `DamageColor` |
| 레모라 | `ef_ff5_remora` | 3.43s | 3 | `EF_FF5_Remora00.png` (×8) | `DamageColor` |
| 시바 | `ef_ff5_shiva` | 4.05s | 25 | `MN_FF5_119_C00.png` (×2) | `DamageColor` |
| 라무 | `ef_ff5_ramuh` | 5.50s | 16 | `MN_FF5_037_C00.png` (×2) | `DamageColor` |
| 이프리트 | `ef_ff5_ifrit` | 6.00s | 24 | `MN_FF5_046_C00.png` (×2) | **`Raster`(열기 파형)** + `DamageColor` |
| 타이탄 | `ef_ff5_titan` | 4.45s | 17 | `MN_FF5_096_C01.png` (×1) | **`CameraShake(5)`** + `MultiplicationColor` |
| 골렘 | `ef_ff5_golem` | 5.30s | 26 | `MN_FF5_076_C00.png` (×1) | `CameraShake(2)` |
| 카토블레파스 | `ef_ff5_catoblepas` | 3.50s | 13 | `MN_FF5_082_C00.png` (×2) | `Preset` |
| 카벙클 | `ef_ff5_carbuncle` | 3.70s | 11 | `EF_FF5_Carbuncle01.png` (×2) | `MultiplicationColor` |
| 실드라 | `ef_ff5_syldra` | 5.00s | 10 | `EF_FF5_Syldra00.png` (×2) | `DamageColor` |
| 오딘 | `ef_ff5_odin` | 5.00s | 8 | `MN_FF5_149_C00.png` (×6 잔상 포함) | **`Cutting`(참철검 절단)** + `MultiplicationColor` |
| 피닉스 | `ef_ff5_phoenix` | 4.50s | 32 | `EF_FF5_Phoenix00.png` (×1) | **`Raster`** + `DamageColor` |
| 리바이어선 | `ef_ff5_leviathan` | 4.00s | 18 | `MN_FF5_152_C00.png` (×1) | `CameraShake(1)` + `DamageColor` |
| 바하무트 | `ef_ff5_bahamut` | 5.00s | 15 | `MN_FF5_155_C00.png` (×2) | **`CameraShake(4)`** + `DamageColor` |

---

## 3. 해석/추정

- **단일 픽셀 좌표계 통합**: Unity 미터 스케일(`ppu=100`, 예: `ef_ff0_fire`의 `startSize=1.0~1.7`)로 제작된 공용 이펙트도 `EffectPrefab` 루트 하위의 누적 `Transform.localScale`(`17.056`, `42.64` 등)을 곱하면, 픽셀 단위(`ppu=1.0`, 예: `ef_ff5_bahamut`의 `startSize=50~600`)로 제작된 FF5 전용 소환수 이펙트와 동일한 픽셀 공간(약 480×270~640×360 기준)으로 정합된다.
- **노이즈/마스크 셰이더의 Canvas 2D 근사 한계**: `LastEffectMaster.shader`의 실시간 UV 노이즈 스크롤(`NOISE_ON`)·알파 디졸브(`DISSOLVE_ON`)·3D 메시 파티클(`m_RenderMode=4`, `effects_meshes`)은 WebGL 프래그먼트 셰이더 없이 Canvas 2D에서 100% 동일 픽셀로 구현할 수 없으므로, 웹 Canvas 2D 플레이어에서는 **`_GradientBlackColor`→`_GradientWhiteColor` 오프스크린 2점 그라데이션 LUT + `BASE_TO_ALPHA_ON` 휘도 알파 변환 + UV 플립북 슬라이싱 + Shuriken 모듈(지연·버스트·수명·크기곡선·색상그라데이션·회전·중력) + `SpriteRenderer` 소환수 + `EffectProperty`(진동·암전·색반전·라스터·참철검 절단)** 조합으로 충실히 근사 복원한다.

---

## 4. 자체 기획 (웹 전투 시뮬레이터 VFX 플레이어 통합 설계)

1. **지연 로딩 VFX 번들 (`data/vfx.json` + `sprites/vfx/*.png`)**:
   - 초기 일람표 로딩 속도를 유지하기 위해 전체 339종 중 전투 시뮬레이터가 참조하는 모든 이펙트(플레이어 전 마법·특기·소환수·청마법·조합 + 15개 인카운터 보스/적 기술 + 대표 연출 프리셋)의 컴팩트 연출 JSON을 별도 `data/vfx.json`으로 분리 출력하고, 참조 PNG(`sprites/vfx/`)를 번들한다.
2. **멀티레이어 원작 VFX 플레이어 (`docs/game-research/ff5/skill-preview/ff5-vfx-player.js`)**:
   - `LastEffectMaster` 2점 그라데이션 + `BASE_TO_ALPHA` 오프스크린 텍스처 캐시.
   - Unity Shuriken 다중 레이어 파티클 시뮬레이터(`delay`, `bursts`, `rateOverTime`, `startSize`/`sizeOverLife`, `startColor`/`colorOverLife`, `UVModule` `tilesX×tilesY` 플립북, `additive`/`alpha`/`subtract`).
   - `SpriteRenderer` 소환수 등장·잔상·발광 애니메이션 및 `EffectProperty` 화면 연출(`CameraShake`, `MultiplicationColor` 암전, `AdditionalColor` 섬광, `NegativePositive` 반전, `Raster` 열기 파형, `Cutting` 참철검 수평 절단, `DamageColor` 피격 점멸).
3. **VFX 디렉터 리플레이 도구**:
   - 전투 시뮬레이터 팝업 상단/하단에 **원작 VFX 직접 재생 선택기(`✨ 원작 VFX 연출 테스트`)**와 실시간 **VFX 레이어 HUD**(재생 중인 `ef_ff*` 번들명, 활성 파티클·스프라이트 레이어 수, 사용 텍스처, `ReactitonType` 표시)를 제공한다.
