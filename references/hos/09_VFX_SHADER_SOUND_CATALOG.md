# Phase 8: 91영웅 이펙트 비주얼 연출(3D VFX / `SD2V`·`SDR3` 애니메이션 / `PAR_ v24` 플립북 / 멀티페이즈 / Godot `.tscn` 프리팹) · 셰이더 · 사운드 추출 복원 (`Forge-Games-HoS`)

작성일: 2026-11-30  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`, `koKR`)  
추출·복원 스크립트: [convert_m3_dds.py](scripts/convert_m3_dds.py), [build_hos_web_catalog.py](scripts/build_hos_web_catalog.py), [export_hos_vfx_godot_scenes.py](scripts/export_hos_vfx_godot_scenes.py)  
웹 카탈로그 프론트엔드 소스(외부 CDN 무의존): [web_catalog_template/](web_catalog_template/) (`index.html`, `style.css`, `gltf-viewer.js`, `effect-sandbox.js`, `shader-lab.js`, `app.js`)  
로컬 출력 경로 (`.gitignore` 격리): `artifacts/hos-web-catalog/`, `artifacts/hos-godot-vfx/`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.  
> **저작권·저장소 위생 원칙**: 원본 Blizzard 셰이더(`.fx`)·바이너리(`.m3`/`.m3a`/`.dds`/`.wav`/`.ogg`)와 변환 산출물(`.glb`/`.png`/PCM `.wav`/`catalog-data.json`/`.tscn` 프리팹)은 모두 `.gitignore` 대상인 `artifacts/`에만 격리 보관하며 Git에는 추출·복원 스크립트와 순수 뷰어 UI 소스만 추적한다.

---

## 1. 확인된 사실 (실측 추출·복원 결과)

### 1.1 원본 Blizzard HLSL 셰이더 84종 (`.fx`) 및 Godot 4.7 `.gdshader` 6종
- CASC(`mods/core.stormmod/base.stormdata/shaders/`)에서 **평문 HLSL `.fx` 셰이더 84종(585,364 B)** 전수 추출(`artifacts/hos-extracted/shaders/`).
- Godot 4.7 호환 `.gdshader` **6종** 복원 및 `Godot_v4.7.2-stable_win64_console.exe --headless` 6/6 컴파일 통과(`GODOT_SHADER_OK`).

### 1.2 전역 이펙트(`CEffect*`) · 액터(`CActor*`) · 사운드(`CSound`) 전수 추출
- **이펙트 정의 (`CEffect*`)**: **22,276개**, **연출 액터 (`CActor*`)**: **16,554개**, **사운드 이벤트 (`CSound`)**: **13,946개**.

### 1.3 Blizzard M3 VFX 바이너리 청크 및 `SD2V`/`SDR3` 애니메이션 트랙 실측 오프셋
로컬 추출된 7,056개 VFX `.m3` 및 38,364개 `.dds`를 대상으로 실제 바이너리 레이아웃과 `STC_` 키프레임 트랙을 검증·복원했다:

| 청크 (버전 / Stride) | 오프셋 | 타입 | 복원 항목 및 실측 근거 |
|---|---|---|---|
| `MAT_ v19` (`stride=340 B`) | `+16` / `+20` | `u32` × 2 | `flags` / `blendMode` (`0=Opaque`, `1=AlphaBlend`, `2=Add`, `3=AlphaAdd`, `4=Mod`, `5=Mod2x`) |
| `MAT_ v19` (`stride=340 B`) | `+52/+100/+148/+160/+172` | `Ref(LAYR)` | `diffuse`, `emissive`, `alphaMask1`, `alphaMask2`, `normal` (`LAYR v26 +8` → `.dds` `CHAR`) |
| **`LAYR v26`** (`stride=464 B`) | **`+52`** | `u32` (`animId` → `SDR3`) | **HDR 밝기 / 불투명도 페이드 키프레임 커브** (예: 굴단 지옥 불길 `4.0→4.0→1.0`, 알파 `1.0→1.0→0.0`) |
| **`LAYR v26`** (`stride=464 B`) | **`+192`** | `u32` (`animId` → `SD2V`) | **실시간 UV 오프셋 스크롤 키프레임** (예: 굴단 지옥 불길 `(0.0, 0.5) → (0.0, -1.5)` / 1000ms) |
| `PAR_ v24` (`stride=1496 B`) | `+0/+4`, `+20/+40`, `+140/+160`, `+300/+320/+340`, `+412`, `+508/+528` | `u32`/`f32`/`BGRA` | `bone`, `matm`, 방출 속도, 수명, BGRA 시작/중간/끝 색상·알파, 기본 방출률, 크기 |
| **`PAR_ v24`** (`stride=1496 B`) | **`+408` / `+404`** | `u32` (`animId` → `SDR3`) | **버스트 방출률 키프레임 커브 (`rate_curve`)** — 기본 `rate=0` 폭발 이미터의 정확한 밀리초 방출 곡선 복원 (예: `0→60→0/s`, `0→170→0/s`) |
| **`PAR_ v24`** (`stride=1496 B`) | **`+728`** | `u16` × 2 | **플립북 시트 `(cols, rows)`** (`4×4`, `8×8`, `3×3`, `2×2` 등 **311종 실측**) |
| `RIB_ v9` (`stride=760 B`) | `+0` / `+4` | `u32` × 2 | `bone`, `matm` → 리본 궤적 `.dds` (`Storm_EnergyTile01_GreenD.dds` 등) |
| `PROJ v5` | `+0` / `+4` / `+8` | `u32` × 3 | `type`, `bone`, `matm` → 바닥 스플랫 데칼 `.dds` (`Storm_FrostSplat01.dds`, `Storm_GroundCrackL.dds` 등) |
| `LITE v7` (`stride=224 B`) | `+0/+2`, **`+24..+36`** | `u16`×2, `f32`×3 | `type`, `bone`, 동적 광원 RGB (굴단 흡수 `(0.85, 1.0, 0.29)`, 노바 정밀 타격 `(0.11, 0.61, 0.96)`) |

### 1.4 88영웅 185스킬 멀티페이즈 추출·복원 및 Godot 4.7 프리팹 전수 검증 결과
- **자동 발견 + 대표 블루프린트 통합**: **88영웅 / 185스킬** (`33` 대표 스킬 + `152` 91영웅 자동 발견), 이 중 **91개 스킬은 멀티페이즈(`Cast/Reticle` → `Missile/Main` → `Impact`) `.m3` 체인 복원**.
- **추출·변환 자산 총계** (`catalog-data.json` 4,041,785 B):
  - **`.glb` 모델**: 카탈로그 **238종 (491 애니메이션)**, 멀티페이즈 포함 총 **301개 `.glb`** (`alphaMode: "BLEND"`, `hos_blend`, `hos_emissive_only`, `hos_uv_anim`, `hos_bright_anim`, `hos_alpha_anim` 내장).
  - **VFX 청크·애니메이션**: `PAR_ v24` 이미터 **639개** (플립북 **311개**, `SDR3` `rate_curve` **309개**), `PROJ` 데칼 **67개**, `RIB_` 리본 **59개**, `LITE` 광원 **63개**, `SD2V` UV 트랙 **438개**, `SDR3` 커브 **1,292개**.
  - **알파 합성 VFX `.png` 스프라이트/스플랫/리본**: **1,062종** (`assets/vfx_tex/`).
  - **복원 사운드**: **252곡** (IMA-ADPCM→PCM16 `.wav` + `.ogg`, 172/185 스킬 연동).
  - **UI 아이콘 (`.png`)**: **237종**.
- **Godot 4.7 VFX 프리팹 (`.tscn`) 전수 생성·검증** ([export_hos_vfx_godot_scenes.py](scripts/export_hos_vfx_godot_scenes.py)):
  - 185개 스킬 전체를 `artifacts/hos-godot-vfx/prefabs/*.tscn` (`Node3D` + `.glb` 로더 + `PAR_` `GPUParticles3D` + `PROJ` `Decal` + `LITE` `OmniLight3D` + `reset_vfx()`)으로 생성.
  - Godot 4.7.2 헤드리스 전수 검증 통과: `GODOT_VFX_PREFAB_VERIFY_OK prefabs=185 glbs_loaded=155 gpu_particles=584 decals=64 lights=63` (오류 **0건**, 전 프리팹 `reset_vfx()` 후 잔여 메시 0 확인).
- **자산·HTTP 무결성 검증**: `catalog-data.json` 참조 **1,778개 고유 에셋 파일 전부 존재 (`MISSING_OR_EMPTY=0`)**, HTTP 샘플 60건 및 `cloudflared` HTTPS 터널 `200 OK`, `app.js` DOM ID **84/84** 일치.

---

## 2. 직접 관찰 및 해석/추정

- **직접 관찰**: HoS의 다수 스킬 VFX `.m3`는 `rate=0` 정적 값으로 저장되어 있으며 `STC_`의 `SDR3` 트랙(`PAR_ +408/+404`)이 폭발 시점에만 방출률을 스파이크시키고, `LAYR +192`(`SD2V`)가 화염·에너지 텍스처를 UV 스크롤하며, `LAYR +52`(`SDR3`)가 HDR 밝기와 페이드아웃을 제어한다.
- **직접 관찰**: `JainaBlizzard`(`Y=14.6~15.95m`)나 `NovaPrecisionStrike`(`Y=0~32m`), `TyraelSanctification`(`Y=0~17.3m`)처럼 공중 낙하·수직 기둥 VFX는 바인드 포즈 중심만 바라보면 바닥 `PROJ` 스플랫과 분리되므로, 지면 기준 카메라 앵커와 `Build → Birth → Stand → Death` 시퀀스 재생이 필수적이다.
- **해석/추정**: 미검출된 3영웅(88/91)은 특수 변신/소환 유닛 기반(`CActorUnit` 중심) 스킬 비중이 높은 경우이며, 추후 `CUnit`→`CActorUnit` 링크까지 확장하면 91/91 전 영웅 100% 커버가 가능하다.

---

## 3. 자체 기획 (실시간 3D 멀티페이즈 VFX 뷰어 · 8계층 무간섭 초기화)

- **WebGL2 3D VFX 엔진 v4 (`gltf-viewer.js`)**:
  - 2-Pass 렌더링(Opaque PBR → `Add`/`AlphaAdd`/`AlphaBlend` + `hos_emissive_only` 가산 발광).
  - 매 프레임 `SD2V` UV 오프셋(`uUvOffset`), `SDR3` 불투명도(`uAlphaMult`)·HDR 밝기(`uBrightMult`), `PAR_ v24` `rate_curve` 버스트, `Build→Birth→Stand→Death` 시퀀스, 지면 기준 스마트 카메라 프레이밍 구동.
  - 5개 레이어 토글(`3D 메시`/`PAR_`/`PROJ`/`RIB_`/`LITE`) + 멀티페이즈 `.m3` 전환 바(`Phase 1 시전/예고` / `Phase 2 투사·메인` / `Phase 3 임팩트`).
- **8계층 무간섭 완전 초기화 (`effect-sandbox.js` + `gltf-viewer.js`)**: 항목·페이즈·탭 전환 및 수동 정지 시 `sessionId++`/`_loadToken++`, `AbortController.abort()`, RAF/타이머/오디오/세션 이미지/2D·3D 파티클/WebGL2 VAO·VBO·IBO·텍스처 전체를 동기 해제.

```powershell
# 1) 91영웅 멀티페이즈 웹 카탈로그 전체 빌드 (artifacts/hos-web-catalog/)
py references/hos/scripts/build_hos_web_catalog.py

# 2) 185종 Godot 4.7 VFX 프리팹(.tscn) 일괄 생성 (artifacts/hos-godot-vfx/)
py references/hos/scripts/export_hos_vfx_godot_scenes.py
```
