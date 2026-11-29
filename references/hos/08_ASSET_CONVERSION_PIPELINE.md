# Phase 7: 오프라인 `.m3`/`.m3a`·`.dds`·`.wav`/`.ogg` 및 91영웅 데이터 추출·복원 파이프라인 (`Forge-Games-HoS`)

작성일: 2026-11-30  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`, `koKR`)  
에셋 변환 스크립트: [convert_m3_dds.py](scripts/convert_m3_dds.py) (v3, 표준 Python 3.13 전용, 외부 라이브러리 불필요)  
데이터 복원 스크립트: [restore_hos_data.py](scripts/restore_hos_data.py) (91영웅 XML + `koKR` 로컬라이제이션 + 에셋 그래프 통합 복원)  
로컬 출력 경로 (`.gitignore` 격리): `artifacts/hos-godot-assets/{models,icons,audio}/`, `artifacts/hos-extracted/hos_restored_catalog_91.json`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.  
> **저작권·저장소 위생 원칙**: 원본 Blizzard 바이너리(`.m3`, `.m3a`, `.dds`, `.ogg`, `.wav`)와 변환 산출물(`.glb`, `.png`, PCM `.wav`, 복원 JSON)은 Git에 커밋하지 않고 `.gitignore` 대상인 `artifacts/`에만 격리 보관하며, PlayForge 템플릿(`forge/Templates/hos/`)은 순수 텍스트·자체 절차적 3D 메시를 유지한다.

---

## 1. 확인된 사실 (바이너리 규격 및 실측 복원·Godot 4.7.2 검증)

### 1.1 `.m3` / `.m3a` (`MD34` v11 / `MODL` v29) 메시·스켈레톤·애니메이션 구조
- 파일 헤더: `magic = b'43DM'` (`MD34`), `idx_off` (`u32`), `idx_cnt` (`u32`) — 인덱스 엔트리당 16바이트 `(tag_rev[4], off, cnt, ver)`. 외부 애니메이션 패키지(`.m3a`)도 동일한 `MD34` 컨테이너를 사용한다.
- 메시 계층: `MODL` → `vFlags` + `vertices (U8__)` + `divisions (DIV_)` → `faces (U16_)` + `regions (REGN)` + `batches (BAT_)` + `boneLookup (U16_)`.
- 버텍스 스트라이드 (실측 `32B` / `36B` 자동 판별 = `len(U8__) // total_verts`):
  - `offset 0..11`: `POSITION` (`3 × f32`, Blizzard Z-up → glTF Y-up `R_x(-90°): (x, z, -y)`, 행렬식 `+1`로 삼각형 와인딩 유지)
  - `offset 12..15`: `BONE_WEIGHTS` (`4 × u8`, 합 `1.0` 정규화 → glTF `WEIGHTS_0` `FLOAT VEC4`)
  - `offset 16..19`: `BONE_INDICES` (`4 × u8`, `REGN.firstBoneLookupIndex + bi[k]` → `boneLookup (U16_)` → 전역 `BONE` 인덱스 → glTF `JOINTS_0` `UNSIGNED_SHORT VEC4`; 5종 33,559정점 전수 검사 OOB·0-가중치 **0건**)
  - `offset 20..23`: `NORMAL` (`4 × u8`, `(b / 127.5) - 1.0` 정규화)
  - `offset 24..27`: `TEXCOORD_0` (`vFlags & 0x01000000` 시 `u16 / 65535.0`, 그 외 `i16 / 2048.0`)

### 1.2 스켈레탈 리깅(`BONE` v1 + `IREF`) 및 애니메이션 복원(`SEQS`/`STG_`/`STC_`/`SD3V`/`SD4Q`)
- `BONE v1` (160 B/본 실측 레이아웃):
  - `+8`: `name` (`CHAR` ref), `+16`: `flags` (`0x800` = skinned), `+20`: `parent` (`i16`)
  - `+24..59` (36 B): `location` (`+28`: `loc_animId`, `+32`: `init VEC3`)
  - `+60..103` (44 B): `rotation` (`+64`: `rot_animId`, `+68`: `init QUAT`)
  - `+104..139` (36 B): `scale` (`+108`: `scl_animId`, `+112`: `init VEC3`)
- `IREF v0` (64 B/본): 4×4 역바인드 행렬. Z-up → Y-up 회전 `C = R_x(-90°)` 일관 적용:
  - 루트 본(`parent < 0`): `t' = (tx, tz, -ty)`, `q' = q_C * q`, `s' = s`; 자식 본은 로컬 TRS 유지.
  - 역바인드 행렬: `IBM_gltf = IREF_m3 * C^{-1}` (열 재정렬 `(c0, c2, -c1, c3)`).
  - 굴단 116본 실측 검증 시 스키닝 본 전수(`Bone_*` 112/116)가 `|W * IREF - I| < 0.01`을 만족.
- 애니메이션 복원(`.m3` 내장 및 외부 `*_requiredanims.m3a` 동시 지원):
  - `SEQS v2` (92 B/클립: `name`, `start_ms`, `end_ms`) → `STG_ v0` (24 B/그룹: 상·하체 분할된 복수 `STC_` 인덱스 결합, 예: `Walk A` = `Walk A_LowerBody` 20본 + `Walk A_full` 40본) → `STC_ v4` (204 B: `+20` `animIds`, `+32` `animRefs(index, type)`, `+72` `SD3V` 슬롯 2, `+84` `SD4Q` 슬롯 3) → `SD3V`/`SD4Q` (32 B: `I32_` ms 타임스탬프 + `VEC3`/`QUAT` 키).
  - `BONE`의 `animId` 직접 매칭과 함께 이종 스킨 `.m3a`를 위한 `BONE` 이름 기반 폴백 리타게팅을 지원하며, 루트 본 키프레임에만 `C = R_x(-90°)`를 적용하고 동일 타임스탬프 배열은 공용 `input` 액세서로 중복 제거한다.

### 1.3 PBR 머티리얼 텍스처 임베딩 및 오디오 복원(`.dds`, `.ogg`, IMA-ADPCM `.wav`)
- `BAT_ v1` (14 B) → `MATM v0` (8 B) → `MAT_ v19` (340 B) → `LAYR v26` (464 B, `CHAR` 경로 `@+4`):
  - `+52`: Diffuse (`baseColorTexture`, 영웅 디퓨즈 알파는 팀 컬러 마스크이므로 `OPAQUE` 처리)
  - `+100`: Emissive (`emissiveTexture`, VFX 메시 디퓨즈 부재 시 `baseColorTexture` 폴백)
  - `+172`: Normal (`DXT5nm`: `R=255, B=0, A=X, G=Y` 실측 → DirectX→OpenGL/glTF G반전 및 Z복원 후 `normalTexture` 임베딩)
- 오디오 실측 및 복원 (`assets/sounds/` 내 `.ogg` 2,488개 + `.wav` 24,511개):
  - `.ogg`는 Godot `AudioStreamOggVorbis`에서 바로 로드 가능.
  - `.wav`는 RIFF `wFormatTag = 0x0011` (**Microsoft IMA-ADPCM 4-bit**, `blockAlign=256`, `44100 Hz`)로 압축되어 있어 Godot `AudioStreamWAV`가 직접 로드하지 못함을 실측으로 확인 → 순수 Python IMA-ADPCM → 16-bit PCM (`0x0001`) 디코더(`convert_wav_to_pcm16`)를 구현해 100% 네이티브 로드 복원.

### 1.4 Godot 4.7.2 헤드리스 v3 (메시 + PBR 텍스처 + 스키닝 + 애니메이션 모션 + 오디오) 검증 결과
`Godot_v4.7.2-stable_win64_console.exe --headless --path forge/Templates/hos`에서 `GLTFDocument` + `AnimationPlayer.seek(0)` vs `seek(dur/2)` 실측 본 포즈 변위(`delta`) 및 `AudioStreamOggVorbis`/`AudioStreamWAV` 전수 검증 완료 (`GODOT_ASSET_V3_VERIFY_OK glb=5 total_bones=334 total_anims=109 audio=6`, 오류 **0건**):

> **관찰된 Godot 4.7.2 주의사항**: 임베디드 PNG가 포함된 `.glb`를 `GLTFDocument`로 로드할 때는 반드시 `--path <project_dir>` 프로젝트 컨텍스트와 함께 실행해야 한다(단독 `--script` 호출 시 헤드리스 이미지 로더 미초기화로 SIGSEGV 발생).

| 복원 에셋 | 기하 / 본 (`Skeleton3D`) | 복원 애니메이션 (`AnimationPlayer`) | 대표 클립 실측 모션 (`seek` delta) | 임베드 텍스처 / 코덱 | GLB/파일 크기 | Godot 4.7.2 검증 |
|---|---:|---:|---|---|---:|---|
| `storm_hero_guldan_base.glb` | 9,088v / 13,434t / 116본 | **52** (`requiredanims.m3a`) | `Stand` (3.00s, 63트랙, Δ=0.1866) | Diff/Emis/Norm 1024² (3장) | 6,244,844 B | `GODOT_V3_OK` |
| `storm_hero_arthas_base_v15.glb` | 10,727v / 14,633t / 155본 | **51** (`requiredanims_v15.m3a`) | `Stand` (2.67s, 68트랙, Δ=0.8637) | Diff/Emis/Norm 1024² + flare (4장) | 8,025,584 B | `GODOT_V3_OK` |
| `storm_luxcrypt_minionmega_base.glb` | 8,424v / 12,458t / 46본 | **1** (`requiredanims.m3a`) | `Attack` (4.00s, 28트랙, Δ=0.9581) | Diff/Emis/Norm 1024² (3장) | 2,614,160 B | `GODOT_V3_OK` |
| `storm_building_arenadocks_fortifiedtower.glb` | 4,246v / 7,058t / 10본 | **1** (내장) | `Attack` (1.00s, 2트랙, Δ=0.1853) | Diff/Norm 1024² (2장) | 2,480,932 B | `GODOT_V3_OK` |
| `storm_effect_regenglobe.glb` | 1,074v / 1,496t / 7본 | **4** (내장) | `GLstand` (4.00s, 1트랙, Δ=3.1416 rad) | Emis/Energy 256²~512² (3장) | 322,196 B | `GODOT_V3_OK` |
| UI 아이콘 12종 (`.dds` → `.png`) | — | — | — | `DXT1` / `BGRA32` | 12~18 KB/개 | `Image.load_from_file` 12/12 OK |
| 오디오 6종 (`.ogg` 3 + `.wav` 3) | — | — | 0.52s ~ 96.99s | `OGG_VORBIS` + `IMA-ADPCM→PCM16` | 45 KB ~ 3.85 MB | `GODOT_AUDIO_OK` 6/6 |

### 1.5 전체 91영웅 XML + `koKR` L10N + 에셋 그래프 복원 (`restore_hos_data.py`)
`py references/hos/scripts/restore_hos_data.py` 실행 결과(`artifacts/hos-extracted/hos_restored_catalog_91.json`, 842,097 B):
- **로컬라이징 (`koKR` 106개 `gamestrings.txt`)**: 영웅 한국어 이름 **91/91 (100%)**, 영웅 스킬 **582개**, 7티어 특성 **1,941개** 한국어 명칭·아이콘 `.dds` 경로 복원.
- **전투 수치 (`DisplayEffect` + `CEffect*`/`AreaArray`/`CBehaviorBuff` 재귀 추적)**:
  - `hp`: **89/91**, `weapon_dmg`: **89/91**, `aa_dps`: **85/91**, `model_m3`: **91/91 (100%)**, `required_anims_m3a`: **89/91**.
  - 미매칭 2종은 구조상 단독 바디/평타가 없는 `Gall`(초갈 2P)과 3유닛 분할 `LostVikings`이며, 단일 바디 영웅 89종 기준 HP·평타 피해·모델·애니메이션 링크 **100% 복원**.

---

## 2. 직접 관찰 및 해석/추정

- 단일 영웅에 51~52개 애니메이션 클립 + 1024×1024 PBR 텍스처 3~4장 + 116~155본 스켈레톤을 모두 포함한 무손실 PNG 임베드 `.glb`가 약 **6.2~8.0 MB**이다(WebGL2 배포 시 WebP/BasisU + 키프레임 간소화 적용 시 1.5~2.5 MB 수준으로 경량화 가능 추정).
- Blizzard HoS의 `.wav` SFX 24,511개가 표준 IMA-ADPCM(`0x0011`)으로 통일되어 있으므로, 오프라인 PCM16/OGG 일괄 변환 파이프라인으로 사운드 에셋 전체를 무의존으로 Godot에 이식할 수 있다.

---

## 3. 자체 기획 (CLI 사용법)

```powershell
# 1) 대표 5종 모델(PBR 텍스처 + 스키닝 + M3/M3A 애니메이션 109종) + 12종 UI 아이콘 + 6종 오디오 일괄 복원
py references/hos/scripts/convert_m3_dds.py --sample-pack

# 2) 단일 .m3 + .m3a -> .glb 변환 (선택 옵션: --no-textures, --no-skin, --no-anims, --max-anims N)
py references/hos/scripts/convert_m3_dds.py --m3 <input.m3> --m3a <requiredanims.m3a> --out <output.glb>

# 3) 단일 .dds -> .png / IMA-ADPCM .wav -> PCM16 .wav 변환
py references/hos/scripts/convert_m3_dds.py --dds <input.dds> --out <output.png>
py references/hos/scripts/convert_m3_dds.py --wav <input.wav> --out <output_pcm16.wav>

# 4) 전체 91영웅 XML + koKR L10N + 스킬/특성/에셋 그래프 통합 JSON 복원
py references/hos/scripts/restore_hos_data.py
```
