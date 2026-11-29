# Phase 0: CASC/BLTE 데이터 추출 및 카탈로그 구조 확인 (`Forge-Games-HoS`)

작성일: 2026-11-29  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`, `Heroes.57`, `Branch = kr`)  
추출 스크립트: [casc_extract.py](scripts/casc_extract.py) (읽기 전용, 표준 라이브러리만 사용)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (CASC v2 / BLTE / MNDX 바이너리 구조)

로컬 `d:\games\Heroes of the Storm\HeroesData`를 직접 파싱해 확인한 저장소 규격:

1. **로컬 인덱스 (`HeroesData/data/*.idx`)**
   - 16개 버킷(`00`~`0f`, 각 버킷 최고 버전 `.idx` 기준)에서 총 **206,889개** EKey 엔트리 로드 확인.
   - 헤더 8+16바이트 이후 **16바이트 정렬(`0x20`)** 경계에서 `entries_size`/`entries_hash`와 18바이트 엔트리(`ekey[9] + offset[5, BE, bit30=archive] + size[4, LE]`)가 시작됨.
2. **아카이브 및 BLTE (`HeroesData/data/data.000`~`data.014`)**
   - 각 아카이브 오프셋에 30바이트 로컬 헤더가 선행하며 직후 `BLTE` 프레임(`N` 비압축 / `Z` zlib)이 위치.
3. **인코딩 테이블 (`encoding`, EKey `1c3cabe499dab78ce16280a427fc5743`)**
   - 매직 `EN`, 4,096바이트 페이지 **13,534개** (`CKey -> EKey` 이진 탐색 정상 동작).
4. **루트 매니페스트 (`root`, CKey `3df8639047d04a9cdb8b3afdae20a3d8`)**
   - BLTE 복원 크기 **36,565,480 bytes**, 매직 `MNDX` v2 (`format_version = 2`, `build = 98785`).
   - 3개의 `MAR\x00` LOUDS+Fragment 트라이와 `file_table`(**1,209,418개** × 24바이트 엔트리)로 구성:
     - **MAR 0**: 패키지/컨테이너 경로 **1,556개** (`mods/heroesdata.stormmod`, `mods/heromods/*.stormmod`, `mods/heroesmapmods/...` 등)
     - **MAR 1**: 패키지 내부 상대 경로 **236,629개** (`base.stormdata/gamedata/herodata.xml` 등)
     - **MAR 2**: 전체 경로 역트라이 **1,208,974개** (최대 4단계 중첩 `MarTrie`)
   - **정확한 파일 매핑 규칙**: `file_table`은 `MAR 1`의 **236,629개 그룹**과 1:1 대응하며, 각 그룹은 `(flags & 0x80000000)` 비트가 켜진 엔트리로 종료된다. 각 엔트리의 `(flags & 0x00FFFFFF)`가 `MAR 0` 패키지 인덱스이며, `MAR 0[pkg_idx] + "/" + MAR 1[group_idx]`가 해당 `ckey`의 정확한 가상 경로다.

---

## 2. 직접 관찰 (전체 카탈로그 통계 및 추출 검증)

`py references/hos/scripts/casc_extract.py --stats` 실행 결과:

### 2.1 전체 파일 분포 (`1,209,418` 엔트리)
- 상위 확장자: `.ogg` (704,492), `.fxe` (328,868), `.wav` (47,308), `.dds` (40,765), `.lvl0` (23,932), `.m3` (18,567), `.pak` (11,172), `.txt` (10,041), `.xml` (5,785), `.strings` (5,544)
- 핵심 분석 대상 수량:
  - **GameData XML (`*/gamedata/*.xml`)**: **5,636개**
  - **Galaxy 트리거 스크립트 (`.galaxy`)**: **219개**
  - **UI 레이아웃 (`.StormLayout`)**: **679개**

### 2.2 `mods/*` 최상위 모듈 구성
| 모듈 버킷 | MNDX 엔트리 수 | 주요 역할 |
|---|---:|---|
| `mods/heroes.stormmod` | 1,164,299 | 대용량 에셋·음성·맵 기본 데이터 |
| `mods/heroesdata.stormmod` | 5,118 | **공통 GameData XML(92개), 초기 영웅 47종+common, 핵심 Galaxy 라이브러리 18개, koKR 문자열** |
| `mods/heromods` | 4,580 | **후속 영웅 개별 `.stormmod` 44종** (`alarak`, `alexstrasza`, `deathwing`, `dva`, `garrosh`, `guldan`, `kelthuzad`, `lucio`, `orphea` 등) |
| `mods/core.stormmod` | 3,815 | 엔진 공통 코어 정의 |
| `mods/heroesmapmods` | 2,116 | **전장 모듈 (`battlegroundmapmods/*.stormmod`) 30개** (`alteracpass`, `battlefieldofeternity`, `blackheartsbay`, `braxisholdout`, `cursedhollow`, `dragonshire`, `gardenofterror`, `hanamura`, `hauntedmines`, `infernalshrines`, `skytemple`, `tombofthespiderqueen`, `towersofdoom`, `volskaya`, `warheadjunction` 등) |
| `mods/heroesbrawlmods` | 1,648 | 난투·아레나·단일 공격로(`onelanemapshared`) 모드 |
| `mods/gameplaymods` | 154 | 전리품 상자·진행도 등 게임플레이 보조 모듈 |
| `mods/testmods` | 86 | 테스트 전용 모듈 |

### 2.3 핵심 XML / Galaxy / 로컬라이징 실측 추출 검증
- **XML 파싱 검증 (`xml.etree.ElementTree.fromstring` 전부 성공)**:
  - `gamedata.xml` (`23,770 B`, `<Catalog>` children=1)
  - `herodata.xml` (`15,256 B`, children=20)
  - `unitdata.xml` (`188,555 B`, children=369)
  - `abildata.xml` (`55,071 B`, children=104)
  - `effectdata.xml` (`331,401 B`, children=1,318)
  - `behaviordata.xml` (`496,334 B`, children=751)
  - `talentdata.xml` (`12,814 B`, children=45)
- **핵심 Galaxy 트리거 라이브러리 (`mods/heroesdata.stormmod/base.stormdata/triggerlibs/`, 총 18개)**:
  - `gamelib.galaxy` (`1,179,642 B`) / `gamelib_h.galaxy` (`113,140 B`)
  - `gamedatahelperlib.galaxy` (`1,381,072 B`) / `gamedatahelperlib_h.galaxy` (`59,508 B`)
  - `supportlib.galaxy` (`444,910 B`)
  - `mapmechanicslib.galaxy` (`428,149 B`) / `mapmechanicslib_h.galaxy` (`31,285 B`)
  - `startingexperiencelib.galaxy` (`280,841 B`)
  - `heroeslib.galaxy` (`268,519 B`) / `heroeslib_h.galaxy` (`50,094 B`)
  - `ailib.galaxy` (`163,461 B`) / `ailib_h.galaxy` (`14,924 B`)
  - `soundlib.galaxy` (`76,457 B`)
- **한국어 로컬라이징 테이블**:
  - `mods/heroesdata.stormmod/kokr.stormdata/localizeddata/gamestrings.txt` (`2,871,640 B`, **28,697줄**, UTF-8 BOM 정상 디코딩 확인)

---

## 3. 해석/추정

- 영웅 데이터가 `heroesdata.stormmod/base.stormdata/gamedata/heroes/`(초기 47종 + `common`)와 `mods/heromods/*.stormmod`(후속 44종) 두 곳으로 나뉘어 있으므로, 전체 영웅 로스터 집계·밸런스 분석 시 두 경로를 병합해 스캔해야 한다.
- `gamelib.galaxy`(1.18 MB)와 `mapmechanicslib.galaxy`(428 KB), `ailib.galaxy`(163 KB)가 난독화 없이 평문 소스로 복원되므로, **Phase 1(코어 루프·경험치·스케일링)**과 **Phase 4(전장 오브젝트·용병·포탑)**의 정확한 공식과 타이머를 추측 없이 원본 스크립트와 XML에서 직접 검증할 수 있다.

---

## 4. 자체 기획 (추출 파이프라인 사용법 및 다음 단계)

### 재사용 CLI (`references/hos/scripts/casc_extract.py`)
```powershell
# 전체 CASC/MNDX 구조 점검
py references/hos/scripts/casc_extract.py --inspect

# 전체 카탈로그 통계
py references/hos/scripts/casc_extract.py --stats

# 정규식 경로 검색
py references/hos/scripts/casc_extract.py --list "triggerlibs/.*\.galaxy$" --limit 30

# 단일 파일 추출 (표준출력 또는 --out 저장)
py references/hos/scripts/casc_extract.py --extract "mods/heroesdata.stormmod/base.stormdata/gamedata/gamedata.xml"
```

### 다음 단계 (Phase 1 준비 완료)
- **Phase 1 (`02_CORE_LOOP_AND_SIM.md`)**: `gamedata.xml` + `gamelib.galaxy` + `behaviordata.xml`을 직접 읽어 16Hz 고정 틱 규칙, 팀 공유 경험치(XP) 테이블(Lv 1~30), 4% 레벨 스케일링, 부활 타이머, 특성 티어(1/4/7/10/13/16/20) 및 퀘스트/특성 해금 로직을 정밀 분석한다.

---

## 5. 일괄 추출 결과 (로직 · 데이터 · UI · 로컬라이징 · 에셋 전체 전개)

일괄 추출기 [extract_all.py](scripts/extract_all.py)로 `.gitignore` 대상 로컬 경로 `artifacts/hos-extracted/`에 **전체 전개 완료** (총 **152,948개 파일**, 약 **25.70 GB**, CKey 중복 경로 **30,772건**은 `asset_aliases.json`으로 매핑 보존).

### 5.1 로컬 디스크 추출 완료 현황 (`artifacts/hos-extracted/`)
| 분류 | 하위 경로 | 추출 파일 수 | 용량 | 누락/오류 | 무결성 검증 |
|---|---|---:|---:|---:|---|
| **로직** (`.galaxy`) | `artifacts/hos-extracted/logic/` | **215** | 13.96 MB | 0 | 평문 `include "TriggerLibs/..."` 확인 |
| **데이터** (`GameData/*.xml`) | `artifacts/hos-extracted/data/` | **5,518** | 75.60 MB | 0 | XML ElementTree 파싱 확인 |
| **UI 레이아웃** (`.StormLayout`) | `artifacts/hos-extracted/ui/` | **667** | 12.18 MB | 4 (미보유) | XML 레이아웃 추출 확인 |
| **한국어 문자열** (`koKR *.txt`) | `artifacts/hos-extracted/l10n/` | **187** | 8.42 MB | 0 | UTF-8 BOM 디코딩 확인 |
| **전체 바이너리 에셋** (`--assets-all`) | `artifacts/hos-extracted/assets/` | **146,361** | **25.59 GB** | **0** | `.m3`(`43DM`), `.dds`(`DDS `) 헤더 확인, 긴 경로 60건 `\\?\` 확장 경로로 100% 복구 |
| **메타데이터** | `asset_manifest.json`, `asset_aliases.json`, `assets_all_summary.json` | 3 | — | 0 | CKey 중복 제거·별칭 매핑 기록 |

### 5.2 전체 전개된 바이너리 에셋 확장자별 내역 (146,361개 / 25.59 GB)
| 확장자 | 용도 | 추출 파일 수 | 비압축 용량 |
|---|---|---:|---:|
| `.dds` | 월드·영웅·UI 텍스처 및 아이콘 | 38,364 | 16.83 GB |
| `.m3` | 3D 모델 (영웅·돌격병·건물·전장 프롭) | 18,509 | 3.36 GB |
| `.ogg` | 효과음·음악·`koKR` 음성 | 60,345 | 2.71 GB |
| `.wav` | 효과음·음성 | 26,380 | 1.77 GB |
| `.m3a` | 스켈레탈 애니메이션 | 674 | 0.85 GB |
| `.stormcutscene` | 컷신 시퀀스 | 2,074 | 37.84 MB |
| `.ttf` / `.otf` | UI 폰트 | 15 | 33.62 MB |
| **합계** | | **146,361** | **25.59 GB** |

> 재추출·부분 선별 CLI:
> ```powershell
> py references/hos/scripts/extract_all.py --logic --data --assets-all --workers 8
> py references/hos/scripts/extract_all.py --assets-filter "hero_guldan.*\.(m3|m3a|dds)$"
> ```

---

## 6. Google Drive (`HoS`) 원격 아카이브 보관 완료

아카이브 스크립트 [archive_to_gdrive.py](scripts/archive_to_gdrive.py)로 전체 전개본(**152,948개 원본 파일 / ~25.70 GB**)을 15개 분류별 ZIP 번들(압축 합계 **~14.2 GB**) + 체크섬 인덱스(`README_ARCHIVE_INDEX.md`)로 업로드 완료.

- **Google Drive 폴더**: https://drive.google.com/drive/folders/12BN6m8b0-Fm5HLK9Covr6Cg53UhzFup_ (`HoS`, ID: `12BN6m8b0-Fm5HLK9Covr6Cg53UhzFup_`)
- **인덱스 문서 (SHA-256 포함)**: `README_ARCHIVE_INDEX.md` (ID: `1uc8cAP05BeAsUsDPj3gcofM208NCbr13`)

| 번들 파일명 | 내용 | ZIP 용량 | Drive ID |
|---|---|---:|---|
| `HoS_2.57.1.98785_00_metadata_and_docs.zip` | 매니페스트·별칭 JSON·추출기·분석 문서 | 248.2 KB | `1bEy0CBZ_pF_NSKaZUtH5EaVBcr6xdjoQ` |
| `HoS_2.57.1.98785_01_logic_galaxy.zip` | Galaxy 스크립트 전체 (215개) | 1.7 MB | `1iw3APMo-wKXNCAxOxXRb0ZqFqLQ8Cf_Y` |
| `HoS_2.57.1.98785_02_data_gamedata_xml.zip` | GameData XML 전체 (5,518개) | 9.9 MB | `1Mytqr5BXz9rtHgig8oooNguq4UOzGoah` |
| `HoS_2.57.1.98785_03_ui_l10n_koKR.zip` | UI 레이아웃(667) + `koKR` 문자열(187) | 3.2 MB | `1eCjY0AmUV51TH4tKwTDk5mhnhnNgmZob` |
| `HoS_2.57.1.98785_04_assets_models_m3.zip` | 3D 모델 `.m3` 전체 (18,509개) | 1.6 GB | `10R1ctd81EYNOvm22WcJgcO7oSS1domqT` |
| `HoS_2.57.1.98785_05_assets_anim_cutscene_fonts.zip` | `.m3a` · `.stormcutscene` · `.ttf`/`.otf` (2,763개) | 467.2 MB | `1_y4r3yjYZhEqh4RWfPcvvOnJyQ6H6Cgt` |
| `HoS_2.57.1.98785_06_assets_audio_ogg.zip` | `.ogg` 오디오/음성 전체 (60,345개) | 2.7 GB | `1smEzzCcD3KnVGkvGVSYLhoqLzAzAuPwI` |
| `HoS_2.57.1.98785_07_assets_audio_wav.zip` | `.wav` 효과음/음성 전체 (26,380개) | 1.4 GB | `1vWfz388x62PaHVCykFqdyNtMb75ki3-O` |
| `HoS_2.57.1.98785_08_assets_textures_ui_dds.zip` | UI/영웅 아이콘 `.dds` 전체 (9,863개) | 684.9 MB | `1G7kInbbigscygv5N6vhf6ZkG0Tj2wFs2` |
| `HoS_2.57.1.98785_09_assets_textures_world_dds_part01.zip` | 월드/캐릭터 `.dds` 파트 01 (7,378개) | 1.1 GB | `1QAj92IlvbYH2nGPo4GlR24nDxN5rc3Vb` |
| `HoS_2.57.1.98785_09_assets_textures_world_dds_part02.zip` | 월드/캐릭터 `.dds` 파트 02 (5,154개) | 1.2 GB | `1s3rY6G0ULv7v9mvr5jCF5IIhh_xYuzX9` |
| `HoS_2.57.1.98785_09_assets_textures_world_dds_part03.zip` | 월드/캐릭터 `.dds` 파트 03 (2,825개) | 1.3 GB | `1QLwz8NMz3qDnhdUinAz9s5N2aTduLSGh` |
| `HoS_2.57.1.98785_09_assets_textures_world_dds_part04.zip` | 월드/캐릭터 `.dds` 파트 04 (2,792개) | 1.2 GB | `1E24mk9jGky3vsgm8B_DteDWDDDT2n025` |
| `HoS_2.57.1.98785_09_assets_textures_world_dds_part05.zip` | 월드/캐릭터 `.dds` 파트 05 (4,111개) | 1.1 GB | `1a3J4Baa4F_Rpkl3SQwMFcOlfs41tX3eo` |
| `HoS_2.57.1.98785_09_assets_textures_world_dds_part06.zip` | 월드/캐릭터 `.dds` 파트 06 (6,241개) | 1.1 GB | `1eULUioeqL_9KLvIDHGAHPDcofrzUmPgs` |


