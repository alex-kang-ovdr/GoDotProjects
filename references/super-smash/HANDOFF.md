# SuperSmash (Over Smash 4888 v14) 이관 기록 및 검수 기준

## 1. 원본 및 아카이브 출처

- **원본 작업 스레드**: [Motion Studio 기반 Over Smash 리마스터 샘플](t3-thread://v2/b06387cd-9c81-4245-8bb1-828902b8f24d/36e2f48b-5092-4161-9747-1afb788b291f) (Place 4888 v14 · `OVER SMASH! ⚡ KATANA NOVA`)
- **아카이브 위임 스레드**: [Over Smash 4888 v14 전체 이관용 Google Drive 아카이브](t3-thread://v2/b06387cd-9c81-4245-8bb1-828902b8f24d/mcp:launch:85f62181caf7a07553912a9f0858e5f9909d1e31f7e22fd37bc9b4e9544a8935)
- **Google Drive 비공개 폴더**: [Forge-GameDev-SuperSmash-OverSmash-2026-12-20](https://drive.google.com/drive/folders/1pMfZgrotFziuc5iS_pgwSqK-s_bKAUiS) (소유자 전용, 공유 권한 변경 없음)
- **로컬 스테이징 경로** (Git 제외): `D:\Github\output\MotionStudio\incoming\super-smash\`
- **대상 제외 확인**: `D:\OVDRTest\OVERDRIVE_20261218` (`4528_main` / `4864` FPSOverdrive)는 사용자 확인에 따라 이관·포팅 대상에서 제외.

## 2. SHA-256 무결성 검증 결과

| 파일 | 크기 (B) | SHA-256 | 검증 |
|---|---:|---|---|
| [source-latest.zip](https://drive.google.com/file/d/1b9d3hGY7cldgsJwGga76VDd4uyG_jzsH/view) | 2,855,647 | `28EC8A52C05934B217C5B6A141444A24B3A6444BDECDA84BA259E50F5AD90454` | 원격·로컬 일치 |
| [assets-archive.zip](https://drive.google.com/file/d/1167t3DaNvddZJ9L8v79tHnxluYxQhRkB/view) | 29,532,049 | `11A1A7D0FAC558B351D203788D6B6A9C0E88A64343AD7DFB7379F17EFA465C0B` | 원격·로컬 일치 |
| [manifest.csv](https://drive.google.com/file/d/1sRI2CjJ5thmBqzlCO3Gt6_M4b7Jg4uJY/view) | 206 | `CF1FACCE5F53F148044E526BA54D3F493E897B5DFA1C42FEC63D3CB6794BDE97` | 원격·로컬 일치 |

## 3. 아카이브 구성 및 누락 자료

- **source-latest.zip (32파일)**: 최신 Lua 8종(`ActionGameServer.lua`, `SideScrollAction_6.lua`, `WeaponMoves.lua`, `WeaponModels.lua`, `WeaponVisuals.lua`, `BrawlElements.lua`, `BrawlFx.lua`, `BrawlSfx.lua`), MotionGraph 2종(`DuelImpact` 6파일, `KatanaEcho` 5파일), `Over_Fight.ovdrjm`, `ChangeHistory/CHANGELOG.md` 및 패치 11종.
- **assets-archive.zip (747엔트리)**: 로컬 캐시 패키지 743개(`.uasset` 710, 확장자 없는 UE 패키지 36, Hero ODA 클립 3) + `asset-manifest.json`. 명시적으로 참조된 숫자 `ovdrassetid://` 526개 중 클라우드 전용 누락 **0건**.
- **Git 비포함 원칙**: 원본 `.uasset`, `.umap`, `.hkt`, `.mp4` 및 대용량 패키지는 `D:\Github\output\MotionStudio\incoming\super-smash\`에만 보관하고, Godot 템플릿에는 `tools/extract_oversmash_data.py`로 추출한 JSON 데이터(`data/*.json`, `data/motion_graphs/**/*.json`)만 커밋 대상으로 포함.
- **원격 PC 미보유 개발 보조자료**: `OVDR-0-action-poc` 문서, `gen_weapon_models.py`, `gen_weapon_moves.py`, `anim_measure.json`, `tip_hits.json`.

## 4. 포팅 패리티 매트릭스 (`forge/Templates/super-smash/`)

| 영역 | 원본 Over Smash 4888 v14 기준 | Godot 4.7.2 구현 |
|---|---|---|
| 무기 13종 | `WeaponMoves.lua` / `WeaponModels.lua` | `data/weapons.json` 전수 추출(콤보 3~7타, 타이밍, 사거리, 파츠), 절차 3D 조립 |
| 가드/패리 | `GUARD_CHIP=0.08`, `GUARD_MAX=40`, `GUARD_HEAVY=2`, `GUARD_REGEN=12`, `GUARD_BREAK=2`, 정면 한정 | `scripts/combat_sim.gd` 동일 상수 + `0.16s` 저스트 패리 + 후방 가드 무시 |
| 넉백/슬라이드 | 일반 `0.36m/0.24s`, 가드 브레이크 `0.925m/0.52s`, 감속 곡선 `t*(2-t)`, `KNOCK_GROWTH=0.95` | `scripts/combat_sim.gd` 결정론적 적분 |
| 궁극기 | `Ult=100`, `ULT_HIT=0.9`, `ULT_TAKEN=0.5`, `ULT_TIME=2.5s` 슈퍼아머+가드 관통, 빗나감 `30` 환급 | 전 무기 구현 + 멀티 히트 피니셔 |
| 원소/상태이상 | `Frost`/`Burn`/`Shock` (`BrawlElements.lua` / `ActionGameServer.lua`) | 픽업 소환, 빙결 감속·면역, 화상 도트, 감전 연쇄 번개 VFX |
| 무대 | 메인 데크 `5000cm`, 부유 발판 3개, 외곽 섬 4개, `FALL_Y=-1500cm` | `data/stage.json` + `scripts/stage_builder.gd` (`0.004` 컴팩트 아레나 스케일) |
| MotionStudio 통합 | `DuelImpact`·`KatanaEcho` + `MotionStudioNM` | `motion_studio_core` + `motion_studio_nm`(16강체·120Hz 발 디딤·접촉 링) + `motion_studio_kawaii`(본 체인) + `motion_studio_ezcloth`(Phase P 폴백 솔버) |
| 권위 분리 | 판정/밀림/피해는 시각 반응과 독립 | `verify_supersmash.gd`에서 NM ON/OFF 비트 동일성 검증 |
