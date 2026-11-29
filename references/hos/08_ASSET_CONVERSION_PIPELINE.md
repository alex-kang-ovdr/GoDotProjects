# Phase 7: 오프라인 `.m3` / `.dds` → Godot 4.7.2 `.glb` / `.png` 에셋 변환 파이프라인 (`Forge-Games-HoS`)

작성일: 2026-11-30  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`)  
변환 스크립트: [convert_m3_dds.py](scripts/convert_m3_dds.py) (표준 Python 3.13 전용, 외부 라이브러리 불필요)  
로컬 출력 경로 (`.gitignore` 격리): `artifacts/hos-godot-assets/{models,icons}/`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.  
> **저작권·저장소 위생 원칙**: 원본 Blizzard 바이너리(`.m3`, `.dds`)와 변환 산출물(`.glb`, `.png`)은 Git에 커밋하지 않고 `.gitignore` 대상인 `artifacts/`에만 격리 보관하며, PlayForge 템플릿(`forge/Templates/hos/`)은 순수 텍스트·자체 절차적 3D 메시를 유지한다.

---

## 1. 확인된 사실 (바이너리 규격 및 실측 변환·Godot 4.7.2 로드 검증)

### 1.1 `.m3` (`MD34` v11 / `MODL` v29 / `DIV_` v2 / `REGN` v5) 구조
- 파일 헤더: `magic = b'43DM'` (`MD34`), `idx_off` (`u32`), `idx_cnt` (`u32`) — 인덱스 엔트리당 16바이트 `(tag_rev[4], off, cnt, ver)`.
- 메시 계층: `MODL` → `vFlags` + `vertices (U8__)` + `divisions (DIV_)` → `faces (U16_)` + `regions (REGN)` + `batches (BAT_)`.
- 버텍스 스트라이드 (실측 `32B` / `36B` 자동 판별 = `len(U8__) // total_verts`):
  - `offset 0..11`: `POSITION` (`3 × f32`, Blizzard Z-up → glTF Y-up `(x, z, -y)`, 회전 행렬식 `+1`로 삼각형 와인딩 유지)
  - `offset 12..15`: `BONE_WEIGHTS` (`4 × u8`)
  - `offset 16..19`: `BONE_INDICES` (`4 × u8`)
  - `offset 20..23`: `NORMAL` (`4 × u8`, `(b / 127.5) - 1.0` 정규화)
  - `offset 24..27`: `TEXCOORD_0` (`vFlags & 0x01000000` 시 `u16 / 65535.0`, 그 외 `i16 / 2048.0`)

### 1.2 `.dds` 포맷 실측
- UI 아이콘 및 텍스처에서 `DXT1` (`BC1`), `DXT3` (`BC2`), `DXT5` (`BC3`), 비압축 `BGRA32` (`pf_flags = 0x41`, `bitcnt = 32`) 확인.
- 순수 Python 블록 디코더 + `zlib` PNG 인코더로 외부 의존성(Pillow 등) 없이 `.png` 변환 완료.

### 1.3 Godot 4.7.2 헤드리스 실제 로드 검증 결과
`Godot_v4.7.2-stable_win64_console.exe --headless`에서 `GLTFDocument.append_from_file()` + `generate_scene()` 및 `Image.load_from_file()`로 전수 검증 완료 (`GODOT_ASSET_VERIFY_OK glb=5 png=12 total_verts=33559 total_tris=49079`, 오류·경고 **0건**):

| 변환 모델 (`.m3` → `.glb`) | 버텍스 | 삼각형 | 스트라이드 | GLB 크기 | Godot 4.7.2 로드 |
|---|---:|---:|---:|---:|---|
| `storm_hero_guldan_base.glb` | 9,088 | 13,434 | 32 B | 453,252 B | `GODOT_GLB_OK` |
| `storm_hero_arthas_base_v15.glb` | 10,727 | 14,633 | 32 B | 520,100 B | `GODOT_GLB_OK` |
| `storm_luxcrypt_minionmega_base.glb` | 8,424 | 12,458 | 36 B | 420,312 B | `GODOT_GLB_OK` |
| `storm_building_arenadocks_fortifiedtower.glb` | 4,246 | 7,058 | 32 B | 221,836 B | `GODOT_GLB_OK` |
| `storm_effect_regenglobe.glb` | 1,074 | 1,496 | 36 B | 53,544 B | `GODOT_GLB_OK` |
| **UI 아이콘 12종 (`.dds` → `.png`)** | — | — | `DXT1` / `BGRA32` | 12~18 KB/개 | `Image.load_from_file` 12/12 OK |

---

## 2. 직접 관찰 및 해석/추정

- 단일 영웅 모델의 폴리곤 수가 약 **13,000~15,000 tris**, 포탑이 **~7,000 tris** 수준으로, Godot 4.7.2 WebGL2 단일 스레드 환경에서도 5v5 영웅 10기(~140k tris) + 건물 + MultiMesh 돌격병을 충분히 60 FPS로 소화할 수 있는 실측 기하 예산이 확인되었다.
- 향후 스켈레탈 애니메이션(`.m3a`)과 머티리얼 텍스처 매핑(`MAT_`/`LAYR` → `diffuse.dds`)까지 확장하면 로컬 R&D 용도의 풀 리깅 프리뷰도 가능하다.

---

## 3. 자체 기획 (CLI 사용법)

```powershell
# 대표 5종 모델 + 12종 UI 아이콘 일괄 변환 (artifacts/hos-godot-assets/)
py references/hos/scripts/convert_m3_dds.py --sample-pack

# 단일 .m3 -> .glb 변환
py references/hos/scripts/convert_m3_dds.py --m3 <input.m3> --out <output.glb>

# 단일 .dds -> .png 변환
py references/hos/scripts/convert_m3_dds.py --dds <input.dds> --out <output.png>
```
