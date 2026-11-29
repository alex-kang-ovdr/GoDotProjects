# Phase 7: 오프라인 `.m3` / `.dds` → Godot 4.7.2 `.glb` / `.png` 에셋 변환 파이프라인 (`Forge-Games-HoS`)

작성일: 2026-11-30  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`)  
변환 스크립트: [convert_m3_dds.py](scripts/convert_m3_dds.py) (v2, 표준 Python 3.13 전용, 외부 라이브러리 불필요)  
로컬 출력 경로 (`.gitignore` 격리): `artifacts/hos-godot-assets/{models,icons}/`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.  
> **저작권·저장소 위생 원칙**: 원본 Blizzard 바이너리(`.m3`, `.dds`)와 변환 산출물(`.glb`, `.png`)은 Git에 커밋하지 않고 `.gitignore` 대상인 `artifacts/`에만 격리 보관하며, PlayForge 템플릿(`forge/Templates/hos/`)은 순수 텍스트·자체 절차적 3D 메시를 유지한다.

---

## 1. 확인된 사실 (바이너리 규격 및 실측 변환·Godot 4.7.2 로드 검증)

### 1.1 `.m3` (`MD34` v11 / `MODL` v29 / `BONE` v1 / `IREF` / `DIV_` v2 / `REGN` v5 / `BAT_` v1 / `MAT_` v19 / `LAYR` v26) 구조
- 파일 헤더: `magic = b'43DM'` (`MD34`), `idx_off` (`u32`), `idx_cnt` (`u32`) — 인덱스 엔트리당 16바이트 `(tag_rev[4], off, cnt, ver)`.
- 메시 계층: `MODL` → `vFlags` + `vertices (U8__)` + `divisions (DIV_)` → `faces (U16_)` + `regions (REGN)` + `batches (BAT_)` + `boneLookup (U16_)`.
- 버텍스 스트라이드 (실측 `32B` / `36B` 자동 판별 = `len(U8__) // total_verts`):
  - `offset 0..11`: `POSITION` (`3 × f32`, Blizzard Z-up → glTF Y-up `R_x(-90°): (x, z, -y)`, 행렬식 `+1`로 삼각형 와인딩 유지)
  - `offset 12..15`: `BONE_WEIGHTS` (`4 × u8`, 합이 `1.0`이 되도록 정규화해 glTF `WEIGHTS_0` `FLOAT VEC4`로 기록)
  - `offset 16..19`: `BONE_INDICES` (`4 × u8`, 각 `REGN`의 `firstBoneLookupIndex` + `bi[k]`를 `boneLookup (U16_)`로 전역 `BONE` 인덱스에 매핑해 glTF `JOINTS_0` `UNSIGNED_SHORT VEC4`로 기록; 5종 33,559개 정점 전수 검사 시 OOB·0-가중치 **0건**)
  - `offset 20..23`: `NORMAL` (`4 × u8`, `(b / 127.5) - 1.0` 정규화)
  - `offset 24..27`: `TEXCOORD_0` (`vFlags & 0x01000000` 시 `u16 / 65535.0`, 그 외 `i16 / 2048.0`)

### 1.2 스켈레탈 리깅 (`BONE` v1 + `IREF`) 좌표계 정합성
- `BONE v1` (160 B/본): `name` (`CHAR` ref `@+8`), `flags` (`@+16`, `0x800` = skinned), `parent` (`i16 @+20`), 초기 TRS `pos (@+32)`, `rot (@+68)`, `scale (@+116)`.
- `IREF v0` (64 B/본): 4×4 역바인드 행렬 (row-vector row-major 메모리 배치가 glTF column-vector column-major와 동일).
- Z-up → Y-up 회전 `C = R_x(-90°)` 일관 적용:
  - 루트 본(`parent < 0`): `t' = (tx, tz, -ty)`, `q' = q_C * q`, `s' = s`; 자식 본은 로컬 TRS 유지.
  - 역바인드 행렬: `IBM_gltf = IREF_m3 * C^{-1}` (열 재정렬 `(c0, c2, -c1, c3)`).
  - 굴단(`storm_hero_guldan_base.m3`) 116본 실측 검증 시 스키닝 본 전수(`Bone_*` 112/116, 나머지 4개는 비스키닝 `HitTestFuzzy`/`Vol_*` 볼륨 본)가 `|W * IREF - I| < 0.01`을 만족.

### 1.3 PBR 머티리얼 및 텍스처 임베딩 (`BAT_` → `MATM` → `MAT_` v19 → `LAYR` v26 → `.dds`)
- `BAT_ v1` (14 B/항목): `regionIndex (@+4)` → `materialReferenceIndex (@+10)` (`MATM` 인덱스).
- `MATM v0` (8 B/항목): `(materialType, materialIndex)` — `type == 1`이 표준 PBR 머티리얼 `MAT_`.
- `MAT_ v19` (340 B/항목): `LAYR v26` (464 B, `CHAR` 경로 `@+4`) 참조 오프셋:
  - `+52`: Diffuse (`*_Diff.dds` → glTF `pbrMetallicRoughness.baseColorTexture`; HoS 영웅 디퓨즈 알파 채널은 팀 컬러 마스크 용도이므로 `OPAQUE` 강제 적용해 투명 구멍 방지)
  - `+100`: Emissive (`*_Emis.dds` → glTF `emissiveTexture`, 디퓨즈 부재 VFX 메시에서는 `baseColorTexture` 폴백 겸용)
  - `+172`: Normal (`*_Norm.dds` → Blizzard `DXT5nm` 실측 확인: `R=255, B=0, A=X, G=Y` → DirectX→OpenGL/glTF 접선공간 변환 `R=A, G=255-G, B=sqrt(1-nx²-ny²)` 후 `normalTexture` 임베딩)
- 텍스처 경로 해석: 모델 상위 `*.stormassets` → `heroes/core/heroesdata.stormmod` → `assets/textures` 파일명 인덱스 → `asset_aliases.json` 순으로 해석 후 순수 Python DDS 디코더(`RGB565` LUT + `zlib` PNG)로 `.glb` BIN 청크에 직접 임베딩(중복 텍스처 캐시 제거).

### 1.4 `.dds` 포맷 실측
- UI 아이콘 및 3D 모델 텍스처에서 `DXT1` (`BC1`), `DXT3` (`BC2`), `DXT5` (`BC3`), `DXT5nm`, 비압축 `BGRA32` (`pf_flags = 0x41`, `bitcnt = 32`) 확인.

### 1.5 Godot 4.7.2 헤드리스 v2 (텍스처 + 스키닝) 실제 로드 검증 결과
`Godot_v4.7.2-stable_win64_console.exe --headless --path forge/Templates/hos`에서 `GLTFDocument.append_from_file()` + `generate_scene()`로 전수 검증 완료 (`GODOT_ASSET_V2_VERIFY_OK glb=5 total_bones=334 albedo_surfs=8 norm_surfs=5 emis_surfs=7`, 오류·경고 **0건**):

> **관찰된 Godot 4.7.2 주의사항**: 임베디드 PNG가 포함된 `.glb`를 `GLTFDocument`로 로드할 때는 반드시 `--path <project_dir>` 프로젝트 컨텍스트와 함께 실행해야 한다(프로젝트 컨텍스트 없이 단독 `--script` 호출 시 헤드리스 이미지 로더 초기화 누락으로 SIGSEGV 발생).

| 변환 모델 (`.m3` → `.glb`) | 버텍스 | 삼각형 | 본 (`Skeleton3D`/`Skin`) | 서피스 / 임베드 텍스처 | GLB 크기 | Godot 4.7.2 검증 |
|---|---:|---:|---:|---|---:|---|
| `storm_hero_guldan_base.glb` | 9,088 | 13,434 | 116 / 116 | 1 surf (`Diff` 1024² + `Emis` 1024² + `Norm` 1024² DXT5nm) | 2,614,052 B | `GODOT_SKIN_TEX_OK` |
| `storm_hero_arthas_base_v15.glb` | 10,727 | 14,633 | 155 / 155 | 3 surfs (`Diff`/`Emis`/`Norm` 1024² + `flare1_blue` 256²) | 3,091,992 B | `GODOT_SKIN_TEX_OK` |
| `storm_luxcrypt_minionmega_base.glb` | 8,424 | 12,458 | 46 / 46 | 1 surf (`Diff`/`Emis`/`Norm` 1024²) | 2,555,232 B | `GODOT_SKIN_TEX_OK` |
| `storm_building_arenadocks_fortifiedtower.glb` | 4,246 | 7,058 | 10 / 10 | 1 surf (`Diff`/`Norm` 1024²) | 2,479,308 B | `GODOT_SKIN_TEX_OK` |
| `storm_effect_regenglobe.glb` | 1,074 | 1,496 | 7 / 7 | 4 surfs (`RegenHeart_Emm1` 256² + `EnergyPlane3`/`Ring` Green) | 311,956 B | `GODOT_SKIN_TEX_OK` |
| **UI 아이콘 12종 (`.dds` → `.png`)** | — | — | — | `DXT1` / `BGRA32` (76×76, 128×128) | 12~18 KB/개 | `Image.load_from_file` 12/12 OK |

---

## 2. 직접 관찰 및 해석/추정

- 단일 영웅 모델의 폴리곤 수가 약 **13,000~15,000 tris**, 본 수 **116~155개**, 텍스처 1024×1024 3장(Diff/Emis/Norm) 수준으로, 임베드 PNG 기준 2.5~3.1 MB/영웅(WebGL2 배포 시 WebP/BasisU 재압축 시 ~400~700 KB/영웅 추정)이다.
- 향후 `.m3a` / `STG_` / `STC_` 애니메이션 트랙(`SD3V`/`SD4Q` 키프레임)을 glTF `animations` 채널로 연결하면 `AnimationPlayer` 기반 풀 애니메이션 프리뷰로 자연스럽게 확장할 수 있다(이미 Y-up 기저 변환이 루트 본과 `IBM`에만 적용되어 자식 본 키프레임을 그대로 재사용 가능).

---

## 3. 자체 기획 (CLI 사용법)

```powershell
# 대표 5종 모델(PBR 텍스처 + 스켈레탈 스키닝) + 12종 UI 아이콘 일괄 변환
py references/hos/scripts/convert_m3_dds.py --sample-pack

# 단일 .m3 -> .glb 변환 (선택 옵션: --no-textures, --no-skin)
py references/hos/scripts/convert_m3_dds.py --m3 <input.m3> --out <output.glb>

# 단일 .dds -> .png 변환
py references/hos/scripts/convert_m3_dds.py --dds <input.dds> --out <output.png>
```
