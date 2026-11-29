# Phase 8: 이펙트 데이터 · 비주얼 연출(`PAR_ v24` / `CActor*` / 3D VFX) · 셰이더(84 `.fx` / 6 `.gdshader`) · 사운드 추출 복원 및 무간섭 웹 카탈로그 (`Forge-Games-HoS`)

작성일: 2026-11-30  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`, `koKR`)  
빌드 스크립트: [build_hos_web_catalog.py](scripts/build_hos_web_catalog.py)  
웹 카탈로그 프론트엔드 소스(외부 CDN 무의존): [web_catalog_template/](web_catalog_template/) (`index.html`, `style.css`, `gltf-viewer.js`, `effect-sandbox.js`, `shader-lab.js`, `app.js`)  
로컬 출력 경로 (`.gitignore` 격리): `artifacts/hos-web-catalog/`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.  
> **저작권·저장소 위생 원칙**: 원본 Blizzard 셰이더(`.fx`)·바이너리(`.m3`/`.m3a`/`.dds`/`.wav`/`.ogg`)와 변환 산출물(`.glb`/`.png`/PCM `.wav`/`catalog-data.json`)은 모두 `.gitignore` 대상인 `artifacts/`에만 격리 보관하며 Git에는 추출·변환 스크립트와 순수 뷰어 UI 소스만 추적한다.

---

## 1. 확인된 사실 (실측 추출·복원 결과)

### 1.1 원본 Blizzard HLSL 셰이더 84종 (`.fx`) 추출 및 Godot 4.7 `.gdshader` 6종 복원
- CASC(`mods/core.stormmod/base.stormdata/shaders/`)에서 **평문 HLSL `.fx` 셰이더 84종(총 585,364 B)**을 전수 추출(`artifacts/hos-extracted/shaders/`).
- 핵심 셰이더 아키텍처 실측 확인:
  - `materialdefines.fx`: 8개 셰이딩 모드(`SHADINGMODE_STANDARD=0`, `DISPLACEMENT=1`, `VECTORUI=2`, `TERRAIN=3`, `VOLUME=4`, `MODEL_TRIANGLE_ID=5`, `REFLECTION=6`, `CLOAKING=7`) 및 `UVMAP_PARTICLE_FLIPBOOK=6` 등 UV 매핑.
  - `model.fx` / `psmainshading.fx` / `psmateriallayercolor.fx`: 영웅 디퓨즈 알파 채널 기반 팀 컬러 마스크 합성, DXT5nm 노멀맵, 프레넬·이미시브 HDR.
  - `particle.fx` (28.8 KB) / `ribbon.fx` (26.0 KB) / `ribbonparticlecommon.fx`: GPU 빌보드 파티클·스플라인 리본 궤적·플립북 애니메이션.
  - `splat.fx` / `pshalo.fx`: 바닥 범위 예고(Splat) 프로젝터 및 스트로브 경계선(`GetHaloColor`).
  - `pscloaking.fx` (5.9 KB): 은신 영웅 스크린 굴절 왜곡(`CLOAKINGMODE_CLOAKTRANSPARENT=1`).
  - `psdisplacement.fx` (5.5 KB): `DIS_ v4` 충격파·열기 화면 변위(`PASS_SINGLEPASS_DISPLACE=0`).
  - `psfow.fx` (2.6 KB): `FOWMODE_STORM_SMOOTH` 3단계 가중치(`dot(saturate(2*sample), p_vFOWLevels)`) 전장의 안개.
- 이를 기반으로 Godot 4.7 호환 셰이더 **6종(`.gdshader`)**을 복원 생성하고 `Godot_v4.7.2-stable_win64_console.exe --headless`에서 6/6 파싱 통과 확인(`GODOT_SHADER_OK`).

### 1.2 이펙트 데이터(`CEffect*`) · 비주얼 연출(`CActor*`) · 사운드(`CSound`) 전수 추출
`core.stormmod`, `heroesdata.stormmod`, `heromods` 전체 게임플레이·사운드 XML 스캔 결과:
- **이펙트 정의 (`CEffect*`)**: **22,276개** (`CEffectSet`, `CEffectCreatePersistent`, `CEffectApplyBehavior`, `CEffectDamage`, `CEffectEnumArea`, `CEffectLaunchMissile`, `CEffectCreateHealer`, `CEffectModifyUnit` 등) — 스킬별 `CAbil` → `CEffect*` 실행 DAG 복원.
- **비주얼·오디오 연출 액터 (`CActor*`)**: **16,554개** (`CActorModel`, `CActorSound`, `CActorSplat`, `CActorAction`, `CActorBeamSimple`, `CActorMissile`, `CActorForce*`, `CActorRange` 등) — `On Terms="..." Send="..."` 이벤트 트리거, `HostSiteOps`, 연결 `CModel` `.m3` 경로 및 `CSound` ID 매핑.
- **사운드 이벤트 (`CSound`)**: **13,946개** (`_FX_Hero_Spell_Launch`, `_FX_Hero_Spell_Impact`, `_FX_Hero_Spell_Warning` 등 사운드 버스 분류) + 영웅 스킬 SFX·UI·전장 앰비언스 **42곡** 복원(IMA-ADPCM `0x0011` `.wav` → PCM16 `.wav` + `.ogg`).
- **UI 아이콘 (`.dds` → `.png`)**: **58종** 변환 완료.

### 1.3 Blizzard M3 `PAR_ v24` 파티클 이미터 바이너리 구조 실측 복원
`inspect_m3_vfx_chunks()`에서 M3 `PAR_ v24` 청크(`stride = 1496 B`)의 핵심 이미터 파라미터를 직접 파싱해 총 **34개 파티클 이미터**(16개 연출 블루프린트 기준)를 `catalog-data.json`에 복원했다:

| 오프셋 (`PAR_ v24`, stride `1496 B`) | 타입 | 복원 필드 | 실측 예시 |
|---:|---|---|---|
| `+0` / `+4` | `uint32` × 2 | `bone` / `matm` | 부착 본 인덱스, 연결 `MATM` 머티리얼 |
| `+20` / `+40` | `float32` × 2 | `speed[0..1]` | 방출 속도 하한/상한 |
| `+140` / `+160` | `float32` × 2 | `lifespan[0..1]` | 파티클 수명(초) 하한/상한 |
| `+300` / `+320` / `+340` | `uint8[4]` BGRA × 3 | `color_start` / `color_mid` / `color_end` | 굴단 생명력 흡수 `#d1ff14`, 아서스 한파 `#3c90ee`, 노바 정밀 타격 `#00ffff`, 캘타스 불기둥 `#ffbf20` |
| `+412` | `float32` | `rate` | 초당 방출률 |
| `+508` / `+528` | `float32` × 2 | `size[0..1]` | 시작/중간 파티클 크기 |

### 1.4 VFX `.m3` 청크 분석 및 17종 `.glb` (122 애니메이션) 복원 · Godot 4.7.2 전수 검증
대표 영웅·유닛·구조물 5종 + 실제 스킬 VFX `.m3` 12종(총 **17종, 122개 애니메이션**)을 변환하고 Godot 4.7.2 헤드리스로 전수 검증 완료(`GODOT_WEB_CATALOG_VERIFY_OK shaders=6 glbs=17 total_anims=122 audio=42`, 오류 **0건**):

| 카테고리 | 모델 / VFX | 정점 / 삼각형 | 본 / 애니 | `PAR_` | 내부 VFX · 셰이더 청크 |
|---|---|---:|---:|---:|---|
| Hero | 굴단 (`storm_hero_guldan_base`) | 9,088 / 13,434 | 116 / **52** | 0 | `REGN:3`, `MAT_:1` |
| Hero | 아서스 (`storm_hero_arthas_base_v15`) | 10,727 / 14,633 | 155 / **51** | 6 | `REGN:7`, `MAT_:7`, `DIS_:1`, `CMP_:1`, `PAR_:6` |
| Minion | 룩소리아 메가 돌격병 | 8,424 / 12,458 | 46 / 1 | 0 | `REGN:1`, `MAT_:1` |
| Structure | 강화 포탑 (`fortifiedtower`) | 4,246 / 7,058 | 10 / 1 | 0 | `SEQS:2`, `REGN:1`, `MAT_:1` |
| Pickup/VFX | 재생의 구슬 (`regenglobe`) | 1,074 / 1,496 | 7 / **4** | 1 | `SEQS:4`, `REGN:4`, `MAT_:5`, `PAR_:1` |
| VFX | 굴단 Q · 지옥 불길 (`felflame`) | 122 / 152 | 8 / 1 | 3 | `REGN:3`, `MAT_:6`, `PAR_:3` |
| VFX | 굴단 W · 생명력 흡수 빔 (`drainlife_beam`) | 1,153 / 1,920 | 32 / 1 | 2 | `SEQS:9`, `LITE:1`, `MAT_:11`, `DIS_:1`, `CMP_:1`, `PAR_:2`, **`RIB_:6`** |
| VFX | 굴단 E · 부패 (`corruption`) | 1,458 / 2,256 | 9 / 1 | 2 | `REGN:7`, `MAT_:9`, `PAR_:2` |
| VFX | 굴단 R1 · 공포 (`horrify`) | 5,471 / 9,398 | 28 / 1 | 2 | `REGN:5`, `MAT_:8`, `CMP_:1`, `PAR_:2` |
| VFX | 굴단 20 · 악마의 마법진 (`demoniccircle`) | 1,073 / 1,800 | 7 / 0 | 2 | `SEQS:4`, `REGN:4`, `MAT_:6`, `PAR_:2` |
| VFX | 아서스 Q · 죽음의 고리 투사체 (`deathcoil_missile`) | 2,906 / 2,338 | 5 / **2** | 1 | `REGN:3`, `MAT_:3`, `PAR_:1` |
| VFX | 아서스 W · 울부짖는 한파 (`howlingblast`) | 4,423 / 2,679 | 21 / **2** | 4 | `REGN:2`, `LITE:1`, `MAT_:6`, `PAR_:4`, **`PROJ:1`** |
| VFX | 제이나 W · 눈보라 (`jaina_base_blizzard`) | 104 / 148 | 11 / 1 | **5** | `SEQS:7`, `REGN:2`, `MAT_:6`, `PAR_:5`, `PROJ:1` |
| VFX | 제이나 E · 냉기 돌풍 (`jaina_base_coneofcold`) | 1,386 / 1,968 | 26 / 1 | 1 | `REGN:3`, `MAT_:4`, `PAR_:1`, `PROJ:1` |
| VFX | 캘타스 Q · 불기둥 (`kaelthas_base_flamestrike_ground`) | 1,286 / 1,312 | 6 / 1 | 2 | `REGN:2`, `LITE:1`, `MAT_:4`, `PAR_:2` |
| VFX | 디아블로 R1 · 종말 (`diablo_base_apocalypse`) | 232 / 168 | 12 / 0 | **6** | `SEQS:3`, `REGN:3`, `MAT_:12`, `PAR_:6`, **`PROJ:3`** |
| VFX | 노바 R2 · 정밀 타격 (`nova_base_orbitalbombardment`) | 1,576 / 1,928 | 43 / **2** | 3 | `REGN:11`, `LITE:1`, `MAT_:16`, **`DIS_:2`**, `CMP_:1`, `PAR_:3`, **`RIB_:2`**, **`PROJ:10`** |

- 메시 없이 순수 파티클/리본/프로젝터만 포함하는 VFX `.m3` (`MalfurionEntanglingRoots`, `MuradinDwarfToss` 및 `pure_vfx_chunks` 4종)는 `.glb` 변환을 안전하게 생략하고 `PAR_ v24` 이미터·청크 메타데이터를 그대로 유지한다.

### 1.5 확장된 16종 영웅 스킬 비주얼 연출 블루프린트 (9영웅)
- 굴단(Q/W/E/R1), 아서스(Q/W), 무라딘(Q/E), 말퓨리온(W/E), 제이나(W/E), 캘타스(Q), 디아블로(R1), 노바(R2), 발라(Q) 총 **16종** — 16/16 복원 SFX 연동, 11/16 연결 3D VFX `.glb` 동시 프리뷰, 총 34개 `PAR_ v24` 이미터 실측 적용.
- HTTP 무결성 검증 결과: `catalog-data.json`이 참조하는 **117개 에셋 URL(17 `.glb` + 42 오디오 + 58 `.png`) 전부 `HTTP 200 OK`, 깨진 링크 0건**, `app.js`가 참조하는 DOM ID **79/79** `index.html` 일치.

---

## 2. 직접 관찰 및 해석/추정

- **직접 관찰**: HoS의 비주얼 연출은 게임 로직(`CEffect*` 트리)과 시각/청각 표현(`CActor*` 이벤트 구독)이 완전히 분리된 선언적 이벤트 버스 구조이다. 예: 굴단 Q(`GuldanFelFlame`)는 `Abil.GuldanFelFlame.SourceCastStart` → 시전 손 이펙트, `Effect.GuldanFelFlameCreateSearchPersistent.Start` → 화염 부채꼴 메시, `Effect.GuldanFelFlameSearchImpactSet.Start; At Target` → 피격 임팩트 FX·사운드가 독립 `CActor*`로 결합된다.
- **직접 관찰**: 노바 `orbitalbombardment` 같은 대형 궁극기 VFX `.m3`는 단일 파일에 `REGN:11`, `MAT_:16`, `PROJ:10`, `PAR_:3`, `RIB_:2`, `DIS_:2`, `LITE:1`, `CMP_:1`까지 복합 패킹되어 있다.
- **해석/추정**: Godot 4.7 포팅 시 `.glb` 메시/애니메이션 + `PAR_ v24` 기반 `GPUParticles3D` + `Decal`(`PROJ`) + `OmniLight3D`(`LITE`) + `.gdshader` 프리팹 씬(`PackedScene`)으로 1:1 매핑하는 구조가 가장 유지보수성과 재현도가 높다. 또한 `PAR_ v24`의 나머지 고급 필드(중력·항력·방출 형태·플립북 프레임 등)는 추후 `particle.fx` 대조 분석을 통해 점진 보강 가능하다.

---

## 3. 자체 기획 (선택 즉시 미리보기 · 무간섭 초기화 샌드박스 설계)

### 3.1 7계층 무간섭 완전 초기화 (`EffectPreviewSandbox` + `GlbWebGL2Viewer.disposeModel()`)
이전 이펙트 미리보기의 파티클·사운드·타이머·Canvas 상태·GPU 버퍼가 다음 이펙트 미리보기에 일절 영향을 주지 않도록 [effect-sandbox.js](web_catalog_template/effect-sandbox.js)와 [gltf-viewer.js](web_catalog_template/gltf-viewer.js)에 동기식 `reset()` 경계를 구현했다:

1. **단조 증가 세션 토큰 (`sessionId++`)**: 이전 프레임 콜백·지연 타이머·비동기 GLB 로드 완료 시 `mySession !== this.sessionId` 또는 `myToken !== this._loadToken`이면 즉시 폐기.
2. **애니메이션 루프 취소**: 활성 `requestAnimationFrame` 핸들을 `cancelAnimationFrame()`으로 즉시 중단.
3. **예약 타이머 전수 해제**: 임팩트 사운드 등 모든 `setTimeout` 핸들을 `_timers` Set으로 추적해 `clearTimeout()` + `clear()`.
4. **오디오 인스턴스 완전 분리 (`stopAllAudio()`)**: 재생 중인 모든 `HTMLAudioElement`의 `onended`/`onerror` 해제 → `pause()` → `currentTime = 0` → `removeAttribute('src')` → `load()`로 중첩 잔향 0 보장.
5. **시뮬레이션 엔티티 소거**: `_particles`, `_flashes`, `_triggered`, `_shake`, `_currentSpec` 즉시 초기화.
6. **Canvas 2D 파이프라인 상태 복원**: `setTransform(1,0,0,1,0,0)`, `globalAlpha = 1`, `globalCompositeOperation = 'source-over'`, `shadowBlur = 0`, `setLineDash([])`, `filter = 'none'`, 배경 클리어.
7. **WebGL2 3D VFX GPU 리소스 해제 (`disposeModel()`)**: `AbortController.abort()`로 진행 중 `fetch` 취소, 추적된 모든 VAO/VBO/IBO/Texture `delete*()` 해제, `boneTex`를 1-본 항등 행렬로 복원, `BLEND`/`DEPTH_TEST`/`colorMask` 리셋 및 프레임버퍼 클리어.
8. **자동 자가 검증 (`🧪 무간섭 초기화 검증`)**: UI 버튼 클릭 시 6개 스킬을 연속 빠른 전환하며 모든 `reset()` 경계에서 잔여 파티클·플래시·오디오·타이머·RAF·Canvas2D·GPU 버퍼가 모두 `0` / 항등 상태인지 실시간 어서션(`runIsolationSelfTest()`).

### 3.2 6탭 인터랙티브 웹 카탈로그 구성 (`artifacts/hos-web-catalog/`)
1. **이펙트 · 비주얼 연출 (기본 활성 탭)**: 영웅 필터 칩 + 16종 연출 카드(클릭 즉시 초기화·재생) + 좌우 병렬 **2D `PAR_ v24` 연출 스테이지 / 격리 3D VFX `.glb` 뷰포트** + 실시간 클린 샌드박스 텔레메트리 바 + `PAR_ v24` 색상 스와치 스트립 + Effect DAG SVG + `CActor*` 테이블 + 클릭 즉시 미리보기 가능한 `CEffect*`(250) / `CActor*`(250) 탐색기. (타 탭 이동 시 자동 `reset('tab-leave')`)
2. **3D · VFX · 애니메이션**: 순수 WebGL2 glTF 2.0 GPU 스키닝(`RGBA32F` 본 텍스처) 뷰어 — 17종 모델(122 애니메이션) 회전/줌·스크럽·와이어프레임·내부 VFX 청크 인스펙터.
3. **셰이더 랩**: 6종 복원 셰이더 실시간 WebGL2 인터랙티브 프리뷰 + Godot 4.7 `.gdshader` 원클릭 복사 + 원본 84종 `.fx` 검색·뷰어.
4. **사운드 뱅크**: 42곡 복원 오디오 즉시 재생 + Web Audio API 실시간 파형/FFT 애널라이저 + `CSound` XML 탐색기.
5. **91영웅 · 아이콘 도감**: 역할군/세계관 필터, 한국어명·전투 스탯·582스킬·1,941특성 상세 패널, 58종 PNG UI 아이콘 갤러리.
6. **통합 대시보드**: 전체 추출 KPI 및 `CEffect*`/`CActor*` 분포 차트·빠른 미리보기 바로가기.

```powershell
# 웹 카탈로그 일괄 빌드 (artifacts/hos-web-catalog/)
py references/hos/scripts/build_hos_web_catalog.py
```
