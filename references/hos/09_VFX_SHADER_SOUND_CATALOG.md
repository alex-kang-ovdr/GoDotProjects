# Phase 8: 이펙트 데이터 · 비주얼 연출(3D VFX / `PAR_ v24` 플립북 / `RIB_` / `PROJ` / `LITE`) · 셰이더(84 `.fx` / 6 `.gdshader`) · 사운드 추출 복원 및 무간섭 웹 카탈로그 (`Forge-Games-HoS`)

작성일: 2026-11-30  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`, `koKR`)  
변환기 / 빌더: [convert_m3_dds.py](scripts/convert_m3_dds.py), [build_hos_web_catalog.py](scripts/build_hos_web_catalog.py)  
웹 카탈로그 프론트엔드 소스(외부 CDN 무의존): [web_catalog_template/](web_catalog_template/) (`index.html`, `style.css`, `gltf-viewer.js`, `effect-sandbox.js`, `shader-lab.js`, `app.js`)  
로컬 출력 경로 (`.gitignore` 격리): `artifacts/hos-web-catalog/`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.  
> **저작권·저장소 위생 원칙**: 원본 Blizzard 셰이더(`.fx`)·바이너리(`.m3`/`.m3a`/`.dds`/`.wav`/`.ogg`)와 변환 산출물(`.glb`/`.png`/PCM `.wav`/`catalog-data.json`)은 모두 `.gitignore` 대상인 `artifacts/`에만 격리 보관하며 Git에는 추출·변환 스크립트와 순수 뷰어 UI 소스만 추적한다.

---

## 1. 확인된 사실 (실측 추출·복원 결과)

### 1.1 원본 Blizzard HLSL 셰이더 84종 (`.fx`) 및 Godot 4.7 `.gdshader` 6종
- CASC(`mods/core.stormmod/base.stormdata/shaders/`)에서 **평문 HLSL `.fx` 셰이더 84종(585,364 B)** 전수 추출(`artifacts/hos-extracted/shaders/`).
- 핵심 셰이더 구조 실측 확인: `materialdefines.fx` (8개 셰이딩 모드, `UVMAP_PARTICLE_FLIPBOOK=6`), `model.fx`/`psmateriallayercolor.fx` (디퓨즈 알파 팀 컬러 마스크), `particle.fx`/`ribbon.fx`, `splat.fx`/`pshalo.fx`, `pscloaking.fx`, `psdisplacement.fx`, `psfow.fx`.
- Godot 4.7 호환 `.gdshader` **6종**을 생성하고 `Godot_v4.7.2-stable_win64_console.exe --headless`에서 6/6 컴파일 통과(`GODOT_SHADER_OK`).

### 1.2 이펙트 데이터(`CEffect*`) · 비주얼 연출(`CActor*`) · 사운드(`CSound`) 전수 추출
- **이펙트 정의 (`CEffect*`)**: **22,276개** (`CEffectSet`, `CEffectCreatePersistent`, `CEffectDamage`, `CEffectEnumArea`, `CEffectLaunchMissile`, `CEffectApplyBehavior`, `CEffectCreateHealer` 등).
- **비주얼·오디오 액터 (`CActor*`)**: **16,554개** (`CActorModel`, `CActorSound`, `CActorSplat`, `CActorAction`, `CActorBeamSimple`, `CActorMissile` 등 `On Terms → Send` 이벤트 트리거).
- **사운드 이벤트 (`CSound`)**: **13,946개** + 실제 영웅 스킬 SFX·UI·앰비언스 **63곡** 복원(IMA-ADPCM `0x0011` `.wav` → PCM16 `.wav` + `.ogg`).
- **UI 아이콘 (`.dds` → `.png`)**: 18영웅 **90종** 변환 완료.

### 1.3 Blizzard M3 VFX 바이너리 청크(`MAT_ v19` / `PAR_ v24` / `RIB_ v9` / `PROJ v5` / `LITE v7`) 실측 오프셋
로컬 추출된 7,056개 VFX `.m3` 및 38,364개 `.dds`를 대상으로 실제 바이너리 레이아웃을 검증하고 파싱·복원했다:

| 청크 (버전 / Stride) | 오프셋 | 타입 | 복원 항목 및 실측 근거 |
|---|---|---|---|
| `MAT_ v19` (`stride=340 B`) | `+16` / `+20` | `u32` × 2 | `flags` / `blendMode` (`0=Opaque`, `1=AlphaBlend`, `2=Add`, `3=AlphaAdd`, `4=Mod`, `5=Mod2x`) |
| `MAT_ v19` (`stride=340 B`) | `+52` / `+100` / `+148` / `+160` / `+172` | `Ref(LAYR)` | `diffuse`, `emissive`, **`alphaMask1`**, `alphaMask2`, `normal` (`LAYR v26 +8` → `.dds` `CHAR`) |
| `PAR_ v24` (`stride=1496 B`) | `+0` / `+4` | `u32` × 2 | 부착 `bone`, 연결 `MATM` 인덱스 → 실제 `.dds` 스프라이트 + 블렌드 모드 |
| `PAR_ v24` (`stride=1496 B`) | `+20/+40`, `+140/+160`, `+412`, `+508/+528` | `f32` | 방출 속도, 수명(초), 방출률(`/s`), 크기 |
| `PAR_ v24` (`stride=1496 B`) | `+300` / `+320` / `+340` | `u8[4]` BGRA × 3 | 시작/중간/끝 색상 및 알파 램프 |
| `PAR_ v24` (`stride=1496 B`) | **`+728`** | **`u16` × 2** | **플립북 시트 `(cols, rows)`** 실측 확인: 굴단 지옥 불길 `Storm_FB_Fire_05_HQ.dds` (`4×4`), 제이나 눈보라 `Storm_SnowFlake01_Diff.dds` (`4×4`) / `Storm_FB_WhispyExplosion01.dds` (`8×8`) / `CrystalSculpted_Diffuse.dds` (`3×3`) |
| `RIB_ v9` (`stride=760 B`) | `+0` / `+4` | `u32` × 2 | 부착 `bone`, 연결 `MATM` → 실제 리본 궤적 `.dds` (`Storm_EnergyTile01_GreenD.dds` 등) |
| `PROJ v5` | `+0` / `+4` / `+8` | `u32` × 3 | `type`, 부착 `bone`, 연결 `MATM` → 바닥 스플랫 데칼 `.dds` (`Storm_FrostSplat01.dds`, `Storm_GroundCrackL.dds` 등) |
| `LITE v7` (`stride=224 B`) | `+0/+2`, **`+24..+36`** | `u16`×2, **`f32`×3** | `type`, `bone`, **동적 광원 RGB** 실측 확인: 굴단 생명력 흡수 `(0.85, 1.0, 0.29)`, 노바 정밀 타격 `(0.11, 0.61, 0.96)` |

### 1.4 알파 합성 VFX `.glb` 36종(165 애니메이션) · 18영웅 33스킬 연출 · 178종 VFX `.png` 복원 및 전수 검증
- `convert_m3_dds.py`의 `compose_vfx_rgba_png()`가 Blizzard 컬러 `.dds`와 `alphaMask1`/`alphaMask2` `.dds`를 알파 합성하고(가산 블렌드 텍스처의 검은 배경은 휘도 알파 변환), 영웅 불투명 머티리얼(`blend == 0`, 무마스크)은 팀 컬러 알파를 보존하며 VFX 반투명/가산 머티리얼에는 `alphaMode: "BLEND"`, `doubleSided: true`, `extras.hos_blend`를 기록한다.
- **확장된 18영웅 33스킬 비주얼 연출 블루프린트**:
  - 굴단(Q/W/E/R1), 아서스(Q/W/R2 신드라고사), 무라딘(Q/E), 말퓨리온(W/E/R1 평온), 제이나(Q/W/E/R1 서리 고리), 캘타스(Q), 디아블로(R1 종말/R2 번개 숨결), 노바(Q 저격/R2 정밀 타격), 발라(Q/W 다발 사격), 일리단(R1 탈태), 스랄(Q 연쇄 번개), 케리건(R1 혼돈의 폭풍), 리밍(W 비전 보주/R1 파열), 아즈모단(E 모두 불타리라), 제라툴(R2 공허의 감옥), 폴스타트(Q 부메랑 망치), 티리엘(R2 축성), 우서(R2 천상의 폭풍).
  - 총합 실측: **36 `.glb` (165 애니메이션, 30/33 스킬 3D 메시 + 3종 순수 파티클/프로젝터 3D 렌더링)**, **`PAR_ v24` 이미터 135개(플립북 59개)**, **`PROJ` 스플랫 22개**, **`RIB_` 리본 14개**, **`LITE` 광원 16개**, **실제 알파 합성 VFX `.png` 178종**, **33/33 스킬 복원 SFX 연동**.
- **Godot 4.7.2 헤드리스 전수 검증**: `GODOT_WEB_CATALOG_VERIFY_OK shaders=6 glbs=36 total_anims=165 audio=71` (오류 **0건**).
- **HTTP·자산 무결성 검증**: `catalog-data.json` (1,375,032 B) 내 **361개 고유 에셋 URL 전부 `HTTP 200 OK` (`BROKEN=0`)**, `app.js` DOM ID **81/81** `index.html` 일치.

---

## 2. 직접 관찰 및 해석/추정

- **직접 관찰**: 기존 불투명 디퓨즈 변환에서는 화염/빙결/번개 VFX 메시가 검은 사각 평면으로 보였으나, `MAT_ v19` `blendMode` + `alphaMask1 @+148` 알파 합성과 WebGL2 2-Pass(`Opaque` → `Add`/`AlphaBlend`, `depthMask=false`) 렌더링을 적용하면 실제 블리자드 화염·얼음 결정·균열 데칼·에너지 리본 형태가 그대로 드러난다.
- **직접 관찰**: `storm_effect_malfurion_base_tranquility.m3`, `storm_effect_muradin_base_dwarftoss.m3`, `storm_effect_nova_base_snipe_cast.m3`처럼 메시(`REGN`) 없이 순수 `PAR_`/`PROJ`/`LITE`/`DIS_`로만 구성된 VFX 파일도 다수 존재한다.
- **해석/추정**: Godot 4.7 포팅 시 단일 `.m3` VFX를 `.glb` 메시(알파/가산 머티리얼 포함) + `PAR_ v24` 플립북 `GPUParticles3D` + `PROJ` `Decal` + `RIB_` 트레일 + `LITE` `OmniLight3D` 프리팹 씬(`PackedScene`)으로 조립하면 HoS 원본 연출에 가장 근접한 재현이 가능하다.

---

## 3. 자체 기획 (실시간 3D/2D 텍스트화 VFX 렌더러 및 무간섭 초기화 샌드박스)

### 3.1 2-Pass WebGL2 3D VFX 렌더러 (`gltf-viewer.js v3`)
- **Pass 1 (Opaque PBR)** → **Pass 2 (VFX Blending: `Add`/`AlphaAdd`는 `SRC_ALPHA, ONE`, `AlphaBlend`는 `SRC_ALPHA, ONE_MINUS_SRC_ALPHA`, 양면·`depthMask=false`)**.
- **실시간 3D `PAR_ v24` 플립북 파티클**: 애니메이션 중인 `.glb` 본 월드 좌표에서 실제 추출 `.png` 플립북 프레임(`uGrid = cols×rows`)을 수명 비율(`age / maxLife`)에 따라 순차 재생하고 BGRA `start → mid → end` 색상을 보간.
- **실시간 3D `PROJ` 바닥 스플랫 데칼 · `RIB_` UV 스크롤 리본 · `LITE` 동적 바닥 광원** 동시 렌더링 + **5개 레이어 토글(`3D 메시` / `PAR_` / `PROJ` / `RIB_` / `LITE`)**.

### 3.2 8계층 무간섭 완전 초기화 (`EffectPreviewSandbox` + `GlbWebGL2Viewer.disposeModel()`)
항목 선택·재재생·수동 정지·탭 이탈 시 동기식 `reset()`이 ① `sessionId++`/`_loadToken++` ② `AbortController.abort()` ③ `cancelAnimationFrame` ④ 예약 `setTimeout` 전수 해제 ⑤ `stopAllAudio()` 오디오 정지·소스 분리 ⑥ 세션 스프라이트 이미지 캐시 해제 ⑦ 2D/3D 파티클·쉐이크·Canvas 2D 상태 리셋 ⑧ 추적된 모든 WebGL2 VAO/VBO/IBO/텍스처 삭제 및 파이프라인 플래그 복원을 수행한다. 상단 `🧪 무간섭 초기화 검증` 버튼으로 6종 연속 빠른 전환 후 잔여 상태 0을 실시간 검증한다.

```powershell
# 웹 카탈로그 전체 추출·복원·빌드 (artifacts/hos-web-catalog/)
py references/hos/scripts/build_hos_web_catalog.py
```
