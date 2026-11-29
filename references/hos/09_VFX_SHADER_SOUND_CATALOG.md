# Phase 8: 이펙트 데이터 · 비주얼 연출(Actor/VFX) · 셰이더(84 `.fx` / 6 `.gdshader`) · 사운드 추출 복원 및 인터랙티브 웹 카탈로그 (`Forge-Games-HoS`)

작성일: 2026-11-30  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`, `koKR`)  
빌드 스크립트: [build_hos_web_catalog.py](scripts/build_hos_web_catalog.py)  
웹 카탈로그 프론트엔드 소스(외부 CDN 무의존): [web_catalog_template/](web_catalog_template/) (`index.html`, `style.css`, `gltf-viewer.js`, `shader-lab.js`, `app.js`)  
로컬 출력 경로 (`.gitignore` 격리): `artifacts/hos-web-catalog/`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.  
> **저작권·저장소 위생 원칙**: 원본 Blizzard 셰이더(`.fx`)·바이너리(`.m3`/`.m3a`/`.dds`/`.wav`/`.ogg`)와 변환 산출물(`.glb`/`.png`/PCM `.wav`/`catalog-data.json`)은 모두 `.gitignore` 대상인 `artifacts/`에만 격리 보관하며 Git에는 추출·변환 스크립트와 순수 뷰어 UI 소스만 추적한다.

---

## 1. 확인된 사실 (실측 추출·복원 결과)

### 1.1 원본 Blizzard HLSL 셰이더 84종 (`.fx`) 추출
- CASC(`mods/core.stormmod/base.stormdata/shaders/`)에서 **평문 HLSL `.fx` 셰이더 84종(총 585,364 B)**을 전수 추출(`artifacts/hos-extracted/shaders/`).
- 핵심 셰이더 아키텍처 실측 확인:
  - `materialdefines.fx`: 8개 셰이딩 모드(`SHADINGMODE_STANDARD=0`, `DISPLACEMENT=1`, `VECTORUI=2`, `TERRAIN=3`, `VOLUME=4`, `MODEL_TRIANGLE_ID=5`, `REFLECTION=6`, `CLOAKING=7`) 및 10종 이상 UV 매핑(`UVMAP_PARTICLE_FLIPBOOK=6`, 트라이플래너 등).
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
- **사운드 이벤트 (`CSound`)**: **13,946개** (`_FX_Hero_Spell_Launch`, `_FX_Hero_Spell_Impact`, `_FX_Hero_Spell_Warning` 등 사운드 버스 분류) + 영웅 스킬 SFX·UI·전장 앰비언스 **29곡** 복원(IMA-ADPCM `0x0011` `.wav` → PCM16 `.wav` + `.ogg`).

### 1.3 VFX `.m3` 청크 분석 및 12종 `.glb` 복원 · Godot 4.7.2 검증
대표 영웅·유닛·구조물 5종 + 실제 스킬 VFX `.m3` 7종(총 **12종, 117개 애니메이션**)을 변환하고 Godot 4.7.2 헤드리스로 전수 검증 완료(`GODOT_WEB_CATALOG_VERIFY_OK shaders=6 glbs=12 total_anims=117 audio=29`, 오류 **0건**):

| 카테고리 | 모델 / VFX | 정점 / 삼각형 | 본 / 애니 | 내부 VFX · 셰이더 청크 |
|---|---|---:|---:|---|
| Hero | 굴단 (`storm_hero_guldan_base`) | 9,088 / 13,434 | 116 / **52** | `REGN:3`, `MAT_:1` |
| Hero | 아서스 (`storm_hero_arthas_base_v15`) | 10,727 / 14,633 | 155 / **51** | `REGN:7`, `MAT_:7`, `DIS_:1`, `CMP_:1`, `PAR_:6` |
| Minion | 룩소리아 메가 돌격병 | 8,424 / 12,458 | 46 / 1 | `REGN:1`, `MAT_:1` |
| Structure | 강화 포탑 (`fortifiedtower`) | 4,246 / 7,058 | 10 / 1 | `SEQS:2`, `REGN:1`, `MAT_:1` |
| Pickup/VFX | 재생의 구슬 (`regenglobe`) | 1,074 / 1,496 | 7 / **4** | `SEQS:4`, `REGN:4`, `MAT_:5`, `PAR_:1` |
| VFX | 굴단 Q · 지옥 불길 (`felflame`) | 122 / 152 | 8 / 1 | `REGN:3`, `MAT_:6`, `PAR_:3` |
| VFX | 굴단 W · 생명력 흡수 빔 (`drainlife_beam`) | 1,153 / 1,920 | 32 / 1 | `SEQS:9`, `LITE:1`, `MAT_:11`, `DIS_:1`, `CMP_:1`, `PAR_:2`, **`RIB_:6`** |
| VFX | 굴단 E · 부패 (`corruption`) | 1,458 / 2,256 | 9 / 1 | `REGN:7`, `MAT_:9`, `PAR_:2` |
| VFX | 굴단 R1 · 공포 (`horrify`) | 5,471 / 9,398 | 28 / 1 | `REGN:5`, `MAT_:8`, `CMP_:1`, `PAR_:2` |
| VFX | 굴단 20 · 악마의 마법진 (`demoniccircle`) | 1,073 / 1,800 | 7 / 0 | `SEQS:4`, `REGN:4`, `MAT_:6`, `PAR_:2` |
| VFX | 아서스 Q · 죽음의 고리 투사체 (`deathcoil_missile`) | 2,906 / 2,338 | 5 / **2** | `REGN:3`, `MAT_:3`, `PAR_:1` |
| VFX | 아서스 W · 울부짖는 한파 (`howlingblast`) | 4,423 / 2,679 | 21 / **2** | `REGN:2`, `LITE:1`, `MAT_:6`, `PAR_:4`, **`PROJ:1`** |

---

## 2. 직접 관찰 및 해석/추정

- HoS의 비주얼 연출은 게임 로직(`CEffect*` 트리)과 시각/청각 표현(`CActor*` 이벤트 구독)이 완전히 분리된 **선언적 이벤트 버스 구조**이다. 예를 들어 굴단 Q(`GuldanFelFlame`)는 `Abil.GuldanFelFlame.SourceCastStart` → 시전 손 이펙트, `Effect.GuldanFelFlameCreateSearchPersistent.Start` → 화염 부채꼴 메시, `Effect.GuldanFelFlameSearchImpactSet.Start; At Target` → 피격 임팩트 FX 및 사운드가 독립 `CActor*`로 결합된다.
- 단일 VFX `.m3` 안에 메시(`REGN`), 파티클(`PAR_`), 리본(`RIB_`), 동적 광원(`LITE`), 지면 데칼 프로젝터(`PROJ`), 화면 굴절(`DIS_`), 복합 머티리얼(`CMP_`)이 통합 패키징되므로, Godot 포팅 시 `.glb` 메시/애니메이션 + `GPUParticles3D` + `Decal` + `OmniLight3D` + `.gdshader` 프리팹 씬(`PackedScene`)으로 1:1 매핑하는 구조가 가장 자연스럽다.

---

## 3. 자체 기획 (인터랙티브 웹 카탈로그 구성 및 실행법)

외부 CDN 없이 브라우저 기본 WebGL2 + Web Audio API만으로 동작하는 6탭 웹 카탈로그(`artifacts/hos-web-catalog/`):
1. **통합 대시보드**: 91영웅·22,276 이펙트·16,554 액터·84 `.fx`·12 `.glb`·29 오디오 통계 및 타입 분포 차트.
2. **3D · VFX · 애니메이션**: 순수 WebGL2 glTF 2.0 GPU 스키닝(`RGBA32F` 본 텍스처) 뷰어 — 12종 모델 회전/줌, 52종 굴단/51종 아서스 애니메이션 실시간 재생·스크럽·와이어프레임·내부 VFX 청크 인스펙터.
3. **이펙트 · 비주얼 연출**: 8종 대표 스킬의 **Effect DAG SVG 그래프**, **`CActor*` On→Send 테이블**, 그리고 **실제 복원 `.wav` 사운드와 싱크된 실시간 2D 연출 스테이지** + 전역 `CEffect*`/`CActor*` 탐색기.
4. **셰이더 랩**: 6종 복원 셰이더의 **실시간 WebGL2 GLSL 인터랙티브 프리뷰**(파라미터 슬라이더·컬러 피커·마우스 시야 추적) + Godot 4.7 `.gdshader` 원클릭 복사 + **원본 84종 `.fx` 셰이더 검색·코드 뷰어**.
5. **사운드 뱅크**: 29곡 복원 오디오 즉시 재생 + **Web Audio API 실시간 파형/FFT 스펙트럼 애널라이저** + `CSound` XML 이벤트 탐색기.
6. **91영웅 · 아이콘 도감**: 역할군/세계관 필터, 한국어명·스탯·582스킬·1,941특성 상세 패널, 42종 PNG UI 아이콘 갤러리.

```powershell
# 웹 카탈로그 일괄 빌드 (artifacts/hos-web-catalog/)
py references/hos/scripts/build_hos_web_catalog.py
```
