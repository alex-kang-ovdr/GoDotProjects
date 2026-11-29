# Final Fantasy VI (Pixel Remaster) 게임 분석 준비서 (`Forge-Games-FF6`)

작성일: 2026-11-29  
브랜치 / 워크트리: `Forge-Games-FF6` (`d:\Github\GoDotProjects-worktrees\Forge-Games-FF6`)  
베이스 커밋: `PlayHub-Platform` (`80f9e53da4`)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획(분석 로드맵)**을 구분해 기록한다.

---

## 1. 확인된 사실 (워크트리·소유권 및 분석 환경)

- 워크트리 및 브랜치:
  - 브랜치: `Forge-Games-FF6` (`PlayHub-Platform` `80f9e53da4`에서 분기)
  - 워크트리 경로: `d:\Github\GoDotProjects-worktrees\Forge-Games-FF6`
- `tools/worktree-ownership/owners.json` 등록 소유 경로(`owns`):
  - `references/ff6/**`
  - `docs/game-research/ff6/**`
  - `forge/Templates/ff6/**`
  - `forge/Tests/ff6*.test.cjs`
  - `games/forge-ff6/**`
- 분석 대상 원본 파일:
  - `d:\games\FINAL-FANTASY-VI-PIXEL-REMASTER-APK-1.0.1.apk` (`1,083,549,416 bytes`, `1,033.35 MB`)
- 로컬 분석 도구 환경:
  - Python `py` (표준 라이브러리 `zipfile`, `json`, `struct`로 APK·Addressables·IL2CPP v24 메타데이터 직접 파싱 확인)
  - 참고: `UnityPy`, `lz4`, `PIL` 등 서드파티 Python 패키지는 현재 미설치 상태(향후 AssetBundle 내부 TextAsset/Sprite 추출 시 설치 또는 경량 UnityFS LZ4 파서 작성 필요)

## 2. 직접 관찰 (초기 APK 스캔 요약)

상세 분석 결과는 [01_APK_ARCHITECTURE_ANALYSIS.md](01_APK_ARCHITECTURE_ANALYSIS.md)에 기록했다.

- 엔진: **Unity `2019.4.19f1` (IL2CPP)** + **Addressables `1.16.10`** + **Square Enix Audio Driver (`libsead.so`)**
- 빌드 리비전(`assets/revision.dat`): `68d3c81bf2c470824ccbe52cf0398f06e011b1e0` / `33860` / `* build_ff6_22_02_17_21_00`
- 암호화 여부:
  - `assets/assetpack/*.bundle` (2,348개, `933.73 MB`): **비암호화 표준 `UnityFS` AssetBundle**
  - `assets/aa/catalog.json` (`10.26 MB`): **비암호화 평문 JSON** (총 `26,679`개 InternalId)
  - `assets/bin/Data/Managed/Metadata/global-metadata.dat` (`9.82 MB`): **비암호화 표준 IL2CPP v24 (`0xFAB11BAF`)**
  - `assets/font_*.bundle` (12개 언어 폰트 번들): **난독화/암호화 헤더 확인** (표준 `UnityFS` 시그니처 없음)
- 핵심 데이터 자산 규모:
  - Master CSV 테이블 **96종** (`master_assets_all_*.bundle`, `329.5 KB`)
  - 다국어 메시지 **48개** (한국어 `ko` 포함 12개 언어, `message_assets_all_*.bundle`, `2.43 MB`)
  - 몬스터 AI 스크립트 **430종** (`monster_ai_assets_all_*.bundle`, `83.9 KB`)
  - 배틀 스크립트 (`battle_script_assets_all_*.bundle`, `39.4 KB`) 및 맵 스크립트 (`map_script_assets_all_*.bundle`, `4.4 KB`)
  - 맵 리소스 폴더 **211개** (`Map_00000` ~ `Map_40042`, `world1` 붕괴 전 / `world2` 붕괴 후 월드맵 포함)
  - C# 게임 로직(`Assembly-CSharp.dll`): 총 **6,430개 타입** (공통 Pixel Remaster 프레임워크 `Last.*` + FF6 전용 확장 `Serial.FF6.*`)

## 3. 해석/추정

- `master_assets_all_*.bundle`, `monster_ai_assets_all_*.bundle`, `battle_script_assets_all_*.bundle`, `message_assets_all_*.bundle`이 모두 비암호화 표준 `UnityFS` 번들이므로, `UnityPy` 또는 LZ4 블록 해제 파서만으로 96종 마스터 CSV·몬스터 AI·배틀/맵 이벤트 JSON·다국어 텍스트를 원본 그대로 추출할 수 있을 것으로 판단된다.
- `Assembly-CSharp.dll`이 FF1~FF6 공통 엔진(`Last.*`) 위에 FF6 고유 로직(`Serial.FF6.*`, `Last.FF6.*`)을 얹는 구조이므로, 공통 RPG 코어(ATB 전투·맵·스크립트 인터프리터·세이브·UI)와 FF6 고유 메카닉(마석/에스퍼 성장, 필살기/검기/청마법/날뛰기/스케치/춤/슬롯/마봉검, 멀티 파티, 오페라 이벤트)을 깔끔하게 분리해 역설계할 수 있다.

## 4. 자체 기획 (단계별 분석 로드맵)

분석 산출물은 `references/ff6/` 아래 주제별 `.md`로 누적한다.

| 단계 | 산출물 | 핵심 분석 범위 |
|---|---|---|
| Phase 0 | `01_APK_ARCHITECTURE_ANALYSIS.md` (완료) | APK 패키징, Unity/Addressables 구조, 번들 분류, IL2CPP 네임스페이스·씬 아키텍처 |
| Phase 1 | `02_MASTER_DATA_SCHEMA.md`, `03_AI_AND_SCRIPT_SYSTEM.md` (완료) | 순수 Python UnityFS/LZ4 추출기 구축, 96종 Master CSV 스키마·상수·캐릭터/커맨드, 430종 Monster AI + 배틀/맵 스크립트 VM 분석 |
| Phase 2 | `04_BATTLE_ATB_AND_FORMULAS.md` (완료) | `BattleProgressATBFF6`, `CalcExecuteFF6`, `ProcessProgName`(44종), `Last.Defaine.*` Enum, 27마석, `battle_extra_data`·`serial_misc_assets` 분석 |
| Phase 3 | `05_MAP_WORLD_AND_EVENT_SCRIPT.md` (완료) | Tiled JSON 6레이어 파이프라인, 649개 맵, WoB/WoR `256×256` 월드맵 & BirdView 3D 투영, `ScriptEditor/common_master`(243옵코드) 분석 |
| Phase 4 | `06_UI_AUDIO_AND_OPERA.md` (완료) | Touch/KeyInput 이원 UI 아키텍처, `libsead.so` (`sabf`/`mabf` + `HCA`), 폰트 AES 암호화, HD-2D 오페라 시퀀스(`ff6_opera_*`) 분석 |
| Phase 5 | `07_GODOT_PORT_ARCHITECTURE.md` (완료) | PlayForge / Godot 4.7.2 기반 데이터 드리븐 2D JRPG 템플릿 아키텍처 및 M1~M5 구현 로드맵 설계 |
