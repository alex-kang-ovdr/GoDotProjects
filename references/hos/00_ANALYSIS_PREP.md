# Heroes of the Storm 게임 분석 준비서 (`Forge-Games-HoS`)

작성일: 2026-11-29  
브랜치 / 워크트리: `Forge-Games-HoS` (`d:\Github\GoDotProjects-worktrees\Forge-Games-HoS`)  
베이스 커밋: `PlayHub-Platform` (`cd0477328e`)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획(분석 계획)**을 구분해 기록한다.

---

## 1. 확인된 사실 (설치 환경·빌드 정보 및 분석 도구)

- 로컬 설치 경로: `d:\games\Heroes of the Storm`
- `.build.info`:
  - `Branch = kr`, `Active = 1`, `Version = 2.57.1.98785`
  - `Build Key = 4e1fa2fae363e4c561fa8b038970389b`
  - `CDN Key = c34b1c630a1834ea835e6401212eebed`
  - `Tags`: `Windows`, `KR`, `koKR speech`, `koKR text`
- CASC Build Configuration (`HeroesData/config/4e/1f/4e1fa2fae363e4c561fa8b038970389b`):
  - `build-product = Hero`
  - `build-uid = hero`
  - `build-name = B98785`
  - `build-release-name = Heroes.57`
  - `build-t1-manifest-version = 2`
  - `root = 3df8639047d04a9cdb8b3afdae20a3d8`
  - `encoding = 822af1bf28969cde07a18fbc3af5ba5e 1c3cabe499dab78ce16280a427fc5743` (92,622,371 / 92,552,746 bytes)
  - `build-fixed-hash = e0d6414352e6fdade2b29834d524a6e8`
  - `build-replay-hash = 417671b923a5ca0bad0f5bec63c2a68e`
- 실행 파일:
  - `Heroes of the Storm.exe` (5,080,440 bytes)
  - `Support64/HeroesSwitcher_x64.exe` (773,840 bytes)
  - `Versions/Base98785/HeroesOfTheStorm_x64.exe` (53,571,792 bytes)
- 워크트리 및 소유권(`tools/worktree-ownership/owners.json`):
  - `references/hos/**`, `docs/game-research/hos/**`, `forge/Templates/hos/**`, `forge/Tests/hos*.test.cjs`, `games/forge-hos/**`
- 로컬 분석 도구 환경:
  - Python `3.13.5` (`py` / `C:\Users\taru0\AppData\Local\Programs\Python\Python313\python.exe`)
  - `llvm-objdump` (`C:\Program Files\LLVM\bin\llvm-objdump.exe`)
  - `git` (`2.51.0.windows.2`)

## 2. 직접 관찰 (디스크 용량 및 CASC 상태)

- `d:\games\Heroes of the Storm` 전체 디렉터리 크기: **14.50 GB**
- `HeroesData/data/data.*`: **15개 파일**, 합계 **14.075 GB**
- `HeroesData/indices/`: 다수의 `*.index` 파일 존재
- 루트에 `Mods/`, `Maps/` 풀린 폴더는 없으며 게임 데이터는 CASC 아카이브(`HeroesData/`) 내부에 패키징되어 있음.

## 3. 해석/추정

- `HeroesData/data`가 14.075 GB(15개 아카이브)이고 `encoding` 테이블이 ~92.6 MB로 완비되어 있어, 전체 클라이언트가 정상 설치된 상태로 판단된다.
- StarCraft II 엔진 계보의 CASC/BLTE 스토리지와 `.StormMod` / `GameData/*.xml` 구조를 공유하므로, Python 기반 CASC/BLTE 언패커로 `mods/heroesdata.stormmod`, `mods/heromods/*.stormmod`, `mods/heroesmapmods/*.stormmod` 내 XML/스크립트/로컬라이징 테이블을 직접 추출해 Phase 0부터 바로 진행할 수 있다.

## 4. 자체 기획 (단계별 분석 로드맵)

분석 산출물은 본 디렉터리(`references/hos/`)에 주제별 `.md`로 누적한다.

| 단계 | 산출물(예정) | 핵심 분석 범위 |
|---|---|---|
| Phase 0 | `01_DATA_EXTRACTION.md` | CASC 인덱스·BLTE 복호화·`heroesdata.stormmod` / `heromods` / `heroesmapmods` XML 구조 확인 및 추출 파이프라인(Python) |
| Phase 1 | `02_CORE_LOOP_AND_SIM.md` | 16Hz 결정론적 락스텝 시뮬레이션 루프, 팀 공유 경험치(XP)·레벨 스케일링(기본 4%/Lv), 특성 티어(1/4/7/10/13/16/20) 구조 |
| Phase 2 | `03_DATA_MODEL_XML.md` | Storm Data 카탈로그 구조(`Unit`, `Hero`, `Talent`, `Weapon`, `Effect`, `Behavior`, `Abil`, `Validator`, `Mover`, `Actor`) |
| Phase 3 | `04_HERO_KITS_AND_COMBAT.md` | 영웅 역할군(전사/투사/원거리·근접 암살자/치유사/지원가), 스킬(Q/W/E/R/D/Z/B), 방어력·CC·저지 불가·보호막 전투 규칙 |
| Phase 4 | `05_BATTLEGROUNDS_AND_OBJECTIVES.md` | 전장별 고유 오브젝트 타이머·보상 루프, 공격로 미니언·용병 캠프·성채/요새/포탑/치유의 샘/핵(Core) 구조 |
| Phase 5 | `06_UI_HUD_AND_CONTROLS.md` | 스마트 캐스팅·어택땅·이동 반응성, 팀 레벨/특성/죽음 타이머 HUD, 미니맵 핑, Observer UI(`.StormInterface`) 분석 |
| Phase 6 | `07_GODOT_PORT_ARCHITECTURE.md` | PlayForge / Godot 4.7.2 기반 MOBA 프로토타입 아키텍처(네트워크 동기화, 스킬/버프 데이터 드리븐 런타임, AI 봇) 설계 |
