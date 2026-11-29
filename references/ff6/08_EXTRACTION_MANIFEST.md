# Final Fantasy VI Pixel Remaster 로직·데이터·에셋 전체 추출 매니페스트

작성일: 2026-11-29  
원본 APK: `d:\games\FINAL-FANTASY-VI-PIXEL-REMASTER-APK-1.0.1.apk` (`1,033.35 MB`, `2,350`개 AssetBundle)  
추출 로컬 경로: `d:\Github\GoDotProjects-worktrees\Forge-Games-FF6\artifacts\ff6-extracted\` (`.gitignore`의 `/artifacts/` 규칙에 따라 Git 미추적)

> 저작권 보호 대상 원본 바이너리·데이터·에셋은 Git 저장소에 커밋하지 않으며, 로컬 분석 전용 디렉터리(`artifacts/ff6-extracted/`)에만 보관한다.

---

## 1. 추출 총괄 결과 (실측 검증 완료, 오류 `0`건)

| 대분류 | 경로 (`artifacts/ff6-extracted/`) | 파일 수 | 용량 | 비고 |
|---|---|---:|---:|---|
| **로직 (`logic/`)** | `logic/il2cpp/`, `logic/scripts/` | **`3,319`** | `101.00 MB` | IL2CPP 전체 덤프 + 호출/상수 주석 ARM64 디스어셈블 + 게임 내 전체 스크립트 |
| **데이터 (`data/`)** | `data/{master,message,maps,compiled,extra,bundle_configs}/` | **`4,014`** | `78.73 MB` | 96 CSV + 48 TSV + 3,334 Tiled JSON + **14종 조인 JSON DB(`battle_engine_db.json`·`battle_vfx_db.json`·`skills_web_catalog.json` 포함)** |
| **에셋 (`assets/`)** | `assets/{textures,sprites_sliced,meshes,effects_prefabs,audio}/` + 메타 JSON | **`14,109`** | `4,107.60 MB` | **5,466 PNG (ETC2 859건 포함 100% 변환)** + 3,002 개별 스프라이트 + 185 OBJ 메시 + **781 Unity VFX 프리팹 JSON(`11,789` ParticleSystem 이미터 + `193` SpriteRenderer)** + 1,269 SEAD / 1,271 HCA / **1,271 디코딩 WAV** |
| **합계** | `artifacts/ff6-extracted/` | **`21,442`** | **`4,287.33 MB`** | **2,350개 번들 + 781개 `ef_*` VFX 프리팹 100% 처리, 1,271/1,271 오디오 WAV 디코딩 완료, 오류 `0`건** |

---

## 2. 세부 디렉터리 구조 및 내용

### A. 로직 (`logic/` — `3,319`개, `101.00 MB`)
- `logic/il2cpp/` (`6`개, `69.60 MB`):
  - `dump_assembly_csharp.cs` (`5.62 MB`): `Assembly-CSharp.dll` 전체 `6,430`개 타입, 필드·Enum 상수값, **`51,097`개 메서드(`49,246`개 실측 ARM64 RVA 매핑)** C# 선언 덤프 (`Il2CppCodeGenModule @ 0x2D14C38`, `methodPointers @ 0x2FE0148`)
  - `types_index.json` (`3,896`개 비컴파일러 생성 타입 JSON 인덱스)
  - `disasm_ff6_core.asm` (`1,031.0 KB`) & **`disasm_ff6_core_annotated.asm` (`1,074.8 KB`)**: `llvm-objdump` 디스어셈블 **`146`개 핵심 전투/ATB/공식 메서드** + `BL` 호출 대상 메서드명·`.rodata` 부동소수점 상수 자동 주석 (상세 수식 분석은 [09_IL2CPP_EXACT_FORMULAS.md](09_IL2CPP_EXACT_FORMULAS.md))
  - `libil2cpp.so` (`48.66 MB`, `arm64-v8a`), `global-metadata.dat` (`9.37 MB`, IL2CPP v24.2)
- `logic/scripts/` (`3,313`개, `31.41 MB`):
  - `map_events/`: `2,819`개 (`257`개 `map_*` 번들 전체 `sc_e_*` 스토리·필드 이벤트 JSON)
  - `monster_ai/`: `430`개 (전체 몬스터 AI 바이트코드 JSON)
  - `battle_script/`: `53`개 (스토리 보스전 배틀 스크립트 + `sc_b_none`)
  - `map_script/`: `10`개 (상주 공용 맵 스크립트 `sc_party`, `sc_tlp`, `sc_tnt` 등)
  - `script_editor/`: `1`개 (`common_master.json`, 243종 VM 명령어 스펙)

### B. 데이터 (`data/` — `4,011`개, `69.72 MB`)
- `data/master/`: **`96`개 CSV** (`1.12 MB`) — 전체 마스터 테이블 원본
- `data/message/`: **`48`개 TSV** (`6.96 MB`) — `ko`, `ja`, `en` 포함 12개 언어 × 4세트
- `data/maps/`: **`3,334`개 Tiled JSON** (`42.89 MB`) — `257`개 `map_*` 번들 전체(`package`, `tilemap`, `collision`, `attribute`, `entity_default`, `ev_e_*`), `AssetBundle.m_Container` 원본 계층 경로 보존
- `data/compiled/`: **`11`개 조인 JSON DB** (`2.78 MB`) — 한국어/영어/일본어 텍스트·외래키를 즉시 조인해 둔 개발용 통합 JSON (`constants`, `characters`, `abilities`, `espers`, `weapons`, `armors`, `items`, `monsters`, `formations`, `maps`, `shops`)
- `data/extra/`: **`7`개** (`12.55 MB`) — `catalog.json`, `AssetsPath.json`, `battle_extra_data.json`, `serial_misc_assets.json`, `settings.json`, `link.xml`, `revision.dat`
- `data/bundle_configs/`: **`515`개** (`3.42 MB`) — 캐릭터·이펙트·UI 번들 내 부가 JSON/텍스트 설정

### C. 에셋 (`assets/` — `12,056`개, `1,916.54 MB`)
- `assets/textures/` (`6,327`개, `1,171.52 MB`):
  - **`.png` (`5,466`개)**:
    - 비압축 `RGBA32`/`RGB24`/`ARGB32`/`Alpha8`/`RGB565`/`RGBA4444` **`4,607`개** 무손실 PNG 디코딩
    - 압축 `ETC2_RGBA8`/`ETC2_RGB`/`ETC2_RGBA1` **`859`개** 자체 C OpenGL ES 3.0 ETC2+EAC 디코더(`clang -O3`)로 **100% PNG 변환 완료** (갤러리 일러스트·이펙트·월드 GPS 오버레이 포함)
  - **`.ktx` (`859`개)**: ETC2 원본 KTX v1 컨테이너 병행 보관
  - **`.raw_fmt64` (`2`개)**: 비표준 포맷 2건 원본 보존
- `assets/sprites_sliced/` (`3,002`개 `.png`, `2.24 MB`): `307`개 `SpriteAtlas`(`mo_ff6_*` 필드 캐릭터/NPC 아틀라스 등)에서 `SpriteAtlas.m_RenderDataMap` 좌표로 개별 프레임 PNG 정밀 슬라이싱 완료
- `assets/sprites_metadata.json` (`1.66 MB`): **`7,483`개** Unity `Sprite` 객체의 `rect`, `border`, `ppu`, `pivot` 메타데이터
- `assets/meshes/` (`185`개 `.obj`, `1.98 MB`): `effects_meshes` 및 `ff6_opera_*` 3D 무대 메시를 TypeTree 파서로 Wavefront `.obj`(정점·UV·삼각형) 변환
- `assets/audio/` (`3,812`개, `2,920.45 MB`):
  - `assets/audio/sead/` (`1,269`개): 전체 SEAD `.sab`/`.mab` 뱅크 (`ff6_bgm` 105곡, `ff6_se` 100종, `ff6_battle_effect` 463종, 공용 `ff0`~`ff5` SE)
  - `assets/audio/hca/` (`1,271`개): 바이트 단위 정밀 추출 CRI `.hca` 스트림 + `assets/audio_metadata.json` (`0.20 MB`)
  - **`assets/audio/wav/` (`1,271`개, `2,181.51 MB`)**: 전체 재생 가능 PCM `.wav` 디코딩 완료 — SE/전투 효과음 `1,166`건(`VGAudio 2.2.1`) + OST BGM `105`곡(`vgmstream-cli`) + `assets/audio/wav_manifest.json`

---

## 3. 추출 품질 검증 (실행 완료)

- **비압축 PNG 시각 검수**: `Battle/Monster/MN_FF6_001/MN_FF6_001_C00.png` (`RGBA32`) 및 `Battle/Background/BG_FF6_01/BG_FF6_01.png` (`RGB24`) 직접 열람 — 정상 방향·투명도·색상 확인.
- **ETC2→PNG 시각 검수**: `Gallery/gl_ff6_c001_c00/gallery_000.png` 및 `Gallery/gl_ff6_c003_c00/gallery_002.png` (`1728×972`, `ETC2_RGBA8`) 직접 열람 — Planar/T/H 비트시프트 수정 후 아티팩트 0건 확인.
- **SpriteAtlas 슬라이스 시각 검수**: `sprites_sliced/Chara/Map/MO_FF6_P001/Default_00.png` (티나 필드 스프라이트) 직접 열람 — 크롭·방향 정상 확인.
- **오디오 경계 검수**: `SWAV_ff6_se007_aura_loop.sab` 내부 CRI `HCA\x00` 잔여 바이트 `0 B` 정합 확인.
- **IL2CPP RVA & 수식 검수**: `ATBCalc` (`0x100E0CC`), `GetChantingTime` (`0x100E6B8`), `CheckAndChangeDyingSpecialAbility` (`0x100D484`), `PhysicalExecution` (`0x1721DCC`), `MagicExecution` (`0x1728D3C`) 프롤로그 및 리터럴 상수(`25.6`, `1/256`, `1.5`, `0.5`) 일치 확인.
- **제외 항목**: `assets/font_*.bundle` 12개는 상용 폰트 AES(`RijndaelUtil`) 암호화 번들이므로 추출 대상에서 제외.
