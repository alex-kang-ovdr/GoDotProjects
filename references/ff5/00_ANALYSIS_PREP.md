# Final Fantasy V Pixel Remaster 게임 분석 준비서 (`Forge-Games-FF5`)

작성일: 2026-11-29  
브랜치 / 워크트리: `Forge-Games-FF5` (`d:\Github\GoDotProjects-worktrees\Forge-Games-FF5`)  
베이스 커밋: `PlayHub-Platform` (`80f9e53da4`)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획(분석 계획)**을 구분해 기록한다.

---

## 1. 확인된 사실 (워크트리·소유권 및 분석 도구 환경)

- 워크트리 및 브랜치:
  - 브랜치: `Forge-Games-FF5` (`PlayHub-Platform` `80f9e53da4`에서 분기)
  - 워크트리 경로: `d:\Github\GoDotProjects-worktrees\Forge-Games-FF5`
- `tools/worktree-ownership/owners.json` 등록 소유 경로(`owns`):
  - `references/ff5/**`
  - `docs/game-research/ff5/**`
  - `forge/Templates/ff5/**`
  - `forge/Tests/ff5*.test.cjs`
  - `games/forge-ff5/**`
- 분석 대상 원본 패키지:
  - 경로: `d:\games\FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk`
  - 크기: `780,224,371` bytes (`744.08 MB`)
- 로컬 분석 도구 환경:
  - Python `3.13` (`py`) — 표준 라이브러리(`zipfile`, `struct`, `csv`, `json`) + 순수 Python LZ4 디코더로 비암호화 UnityFS 번들 직접 파싱 검증 완료
  - Node.js 24 (`artifacts/local-runtime/node24/node.exe`)

---

## 2. 직접 관찰 (1차 스캔 요약)

상세 실측 결과는 [01_APK_ARCHITECTURE_AND_DATA.md](01_APK_ARCHITECTURE_AND_DATA.md)에 기록했다.

- 패키지 ID / 버전: `com.square_enix.android_googleplay.FFPR5` / `1.0.2`
- 빌드 리비전(`assets/revision.dat`): `build_ff5_21_11_11_16_41` (`develop-5`, commit `560d6a49...`, rev `32570`)
- 엔진 / 런타임: **Unity `2019.4.19f1`** + **IL2CPP** (`arm64-v8a`, `armeabi-v7a`) + **Square Enix Audio Driver (`libsead.so`)**
- 에셋 배포 구조: **Unity Addressables `1.16.10`** (`assets/aa/catalog.json`, 25,094개 내부 ID, `assets/assetpack/*.bundle` 2,401개 UnityFS v7 LZ4 번들)
- 보호 수준:
  - `global-metadata.dat` (`9.17 MB`): **비암호화** 표준 IL2CPP v24 (`magic=0xFAB11BAF`, 메타데이터 문자열 71,381개)
  - `master_assets_all_*.bundle` (`230 KB` 압축 / `806 KB` 해제): **비암호화** UnityFS v7(LZ4) — 80여 종 마스터 CSV 테이블 전체가 평문 TextAsset으로 포함됨
  - `message_assets_all_*.bundle` (`1.79 MB`): **비암호화** — 한국어(`system_ko`, 2,218개 엔트리) 포함 12개 언어 텍스트 포함

---

## 3. 해석/추정

- Pixel Remaster 시리즈(FF1~FF6)는 공통 프레임워크(`Last.*`, `Serial.Template.*`) 위에 타이틀별 파생 모듈(`Serial.FF5.*`, `*FF5` 전투 함수)을 얹는 데이터 드리븐 아키텍처로 구현되어 있다.
- 마스터 CSV(`job.csv`, `ability.csv`, `monster.csv`, `learning.csv`, `exp_table.csv`, `game_constant_int.csv`, `map.csv`, `encount_area.csv` 등)와 스크립트 번들(`battle_script`, `map_script`), IL2CPP 메타데이터가 모두 비암호화 상태이므로, 별도 APK 디컴파일 없이도 Python 추출 파이프라인만으로 **정확한 FF5 수치·전투/ATB/잡-ABP·맵/인카운터 스펙**을 정량적으로 역설계할 수 있다.

---

## 4. 자체 기획 (단계별 분석 로드맵)

분석 산출물은 `references/ff5/` 아래 주제별 `.md`로 누적한다.

| 단계 | 산출물 | 핵심 분석 범위 | 상태 |
|---|---|---|---|
| Phase 0 | `00_ANALYSIS_PREP.md` | 워크트리·소유권·분석 환경 및 로드맵 수립 | 완료 |
| Phase 1 | `01_APK_ARCHITECTURE_AND_DATA.md` | APK 구조, Unity/IL2CPP/Addressables/SEAD 구성, 마스터 CSV 스키마, 22개 직업·핵심 상수 실측 | 완료 |
| Phase 2 | `02_JOB_ABP_AND_ABILITY_SYSTEM.md` | 22개 직업 스탯·성장 곡선·장비 가능 그룹·ABP(`exp_table` type 101)·`learning.csv` 습득 트리·자유직/흉내쟁이 계승 규칙 | 완료 |
| Phase 3 | `03_ATB_AND_BATTLE_MATH.md` | ATB 게이지/속도/웨이트/보스 배율, `ability.csv`·`command.csv`·`condition.csv` 구조, `*FF5` 데미지/명중/상태이상 공식 | 완료 |
| Phase 4 | `04_MONSTER_AI_AND_ENCOUNTERS.md` | `monster.csv`(407종), `monster_ai_script.csv`, `monster_party`/`monster_set`, `encount_area` 그리드·스텝 카운터 | 완료 |
| Phase 5 | `05_FIELD_MAP_AND_EVENT_SCRIPT.md` | `map.csv`(641맵), 맵 타일/오브젝트/이벤트 스크립트(`map_script_assets`), 월드맵/탈것(초코보·비공정·잠수정) 전환 구조 | 완료 |
| Phase 6 | `06_GODOT_PORT_ARCHITECTURE.md` | PlayForge / Godot 4.7.2 기반 ATB·잡 시스템 RPG 템플릿 아키텍처(데이터 드리븐 CSV/JSON 로더, 전투 상태머신, UI/터치·키 입력 분리) 설계 | 완료 |
| Phase 7 | `07_MASTER_DATA_AND_VM_CATALOG.md` | 92개 마스터 CSV 전수 카탈로그, 통합 스크립트 VM 242명령어(`common_master.json`), 378개 AI 통계·슈퍼보스 해부, SEAD(`sabf`/`mabf`) 실측 | 완료 |
| Phase 8 | `08_EXTRACTED_LOGIC_DATA_ASSETS.md` | 순수 Python 추출 파이프라인(`scripts/`) 구축 및 `artifacts/ff5/` 로직(6,073타입·45,300 RVA·18클래스 역어셈블리)·데이터(6,129파일)·에셋(6,353 PNG·583 KTX·155 SEAD) 전수 추출 | 완료 |
| Phase 9 | `09_RECOVERED_BATTLE_ATB_LOGIC.md` | ARM64 역어셈블리 기반 ATB(`BattleProgressATBFF0.ATBCalc`)·원작 데미지(`ClacExecuteFF5`·`CalcStatusGet*`·`AddCalc*` 24클래스)·`sc_ai_*.json` AI VM 로직 완전 복원 및 JS 원작 전투 시뮬레이터(`ff5-battle-engine.js`) 반영 | 완료 |
| Phase 10 | `10_RECOVERED_WEAPONS_AI_AND_COMBOS.md` | `battle_extra_data.json`(14개 마스터 테이블·무기 프로그 107종·약사 조합 78레시피·속성 강화 12종) 추출, `AddCalc*`/명중·회피/`CheckDisorderlyShoot`·`IsTwinAttackAct`·마법검 상태이상 ARM64 복원, `monster_ai_script.csv` 기반 보스 AI·한국어 전투 대사·14개 아이코닉 인카운터·4인 22전직 콤보 시뮬레이터 완성 | 완료 |
| Phase 11 | `11_RECOVERED_SYSTEMS_MIX_STEAL_QUICK_AUDIO.md` | SEAD `.mab`/`.sab` → 비암호화 표준 CRI HCA 155트랙(BGM 68·SE 87·루프 구간) 순수 Python 추출기(`extract_sead_hca.py`), `Quick`(ATB 정지 2연속 행동)·`Steal`(93%/7%)·`Capture`(1/8·1/2)·`GrowthPotion`(HP 2배)·`Leviteto`(부유)·자유직/흉내쟁이 마스터 계승 ARM64 복원, 78레시피 조합기·풀 마법/아이템/훔치기/흉내내기 서랍·16비트 BGM 시퀀서 웹 시뮬레이터 통합 | 완료 |
| Phase 12 | `12_RECOVERED_VFX_CHOREOGRAPHY.md` | 순수 Python Khronos KTX1 ETC1/ETC2_RGBA8_EAC 디코더(`etc2_decoder.py`, 408/408 KTX→985 PNG) 및 Unity 2019.4 TypeTree VFX 추출기(`extract_vfx.py`, 339/339 전투 이펙트·2,801 파티클 레이어·71 소환수 스프라이트·371 `EffectProperty`·112 `AnimationClip`), `LastEffectMaster` 2점 그라데이션/`BASE_TO_ALPHA` 및 `ReactitonType` 원작 연출 복원 + 웹 전투 시뮬레이터 멀티레이어 VFX 플레이어(`ff5-vfx-player.js`) 통합 | 완료 |
| Phase 13 | `13_RECOVERED_VFX_AUDIO_AND_HCA_CODEC.md` | `libsead.so` ARM64 역어셈블 기반 순수 Python CRI HCA v2.0 + SEAD `__sead_dkey_table__` 디코더(`hca_decoder.py`) 및 VFX 사운드·BGM 추출기(`extract_vfx_audio.py`, 11개 번들 전체 536/536 SE 60,813/60,813 프레임 CRC-16 100% + 대표 전투 BGM 6곡 샘플 정확 루프 복원 + 339 VFX `EffectPrefab` SE 타임라인 매핑) + 웹 전투 시뮬레이터 원작 사운드·무봉제 루프 BGM 플레이어(`ff5-audio-player.js`) 통합 | 완료 |
| Phase 14 | `14_RECOVERED_EQUIPMENT_CHANT_TERRAIN_AND_BOSSES.md` | 무기 108종·방어구/장신구 83종(`armor.csv` 리본 전면역·헤르메스 상시헤이스트·리플렉트링·화염/산호반지 흡수·엘프망토 1/3회피·도적팔보호대·빨간구두 검무 50%·종족특효 ×2), 영창 VFX 8학파(`chanting.csv`), 상태이상 VFX 13종(`condition.csv`), `ability_random_group.csv` 풍수사 지형(전체 36배경 연동)·춤·동물·불러내기, 5번째 주인공 쿠루루(`bc_ff5_p005` 22전직) 교체 및 25종 아이코닉 보스전 확장 복원 | 완료 |
| Phase 15 | `15_RECOVERED_SEAD_MIXING_ALL472_VFX_AND_AUDIO_STUDIO.md` | SEAD `sabf` `snd+0x6C` / `mabf` `mtrl+0x58` 원작 믹싱 게인 복원으로 536/536 SE 클리핑 0건 재디코딩 + 48-bar 파형 추출, 무음 더미 영창 SE(#935~#939)→실제 가청 영창 SE 7종(#201/#202/#292/#293/#453/#560/#578) 교정, APK 전체 472/472 `ef_*.bundle`(전투 339+이벤트/필드 133) 및 17종 소환/어빌리티 매핑 완료, 대표 BGM 12곡 확장 + 자동 오디오 잠금해제 & 웹 `🎬🔊 VFX·사운드 스튜디오` 통합 | 완료 |
| Phase 16 | `16_RECOVERED_ANIMATIONCLIPS_TRAILS_SHADERS_AND_VFX_ENGINE.md` | Unity 2019.4 472종 `ef_*.bundle` 전수 `AnimationClip` 158클립·764 키프레임 트랙(`StreamedClip`/`DenseClip`/`ConstantClip`/`pptrCurveMapping`/`customType=22`)·41 `TrailRenderer`·`EffectPrefab` `usageType`(Whole/Return/Shot/Hit)·`delayViewTime`·서브프리팹 에디터 오프셋(`y=-800/-1620`) 원점 교정·`StartSize3D`(582)·`StretchedBillboard`(254)·UV 스크롤(605) 추출 복원 + 웹 2D Scene Graph/AnimationClip 엔진·실시간 주사선 `Raster`/오딘 `Cutting` 분할/`Mosaic` & `🎛 VFX 레이어·애니` 솔로/뮤트/슬로우모션 인스펙터 통합 | 완료 |
| Phase 17 | `17_RECOVERED_SHURIKEN_MODULES_WEAPON_VFX_AND_BATTLE_POLISH.md` | Shuriken 고급 모듈 5종(`ClampVelocity` 719·`Noise` 299·`TrailModule` 203·`Force` 36·`SubModule` 298부모/727타깃 참조누락 0건)·`DISSOLVE_ON`(753) v4 추출/렌더링 + `weapon.csv` 무기별 전용 VFX(22/22) + 5인×22직업 전수 12포즈(`Dying_00`·`RightAttack_00/01` 1,320 PNG) & 개구리/미니멈 50 PNG·상태이상 시각 연출 + 적/보스·네오 엑스데스 주사선 소멸 VFX + `🎛 VFX 레이어·애니` 인터랙티브 프레임 스크러버 & ±1f 스텝 분석기 통합 | 완료 |
| Phase 18 | `18_RECOVERED_SHADERS_ENCOUNTER_FX_30BOSSES_AND_21BGM.md` | `LastEffectMaster` 고급 셰이더 6종(`MASK_ON` 791·`ALPHA_EDGE_ON` 492·`CUTOFF_ON` 455·`PIXELATE_ON` 132·`COLOR_REDUCTION_ON` 61·`Tile` 159 + `SCROLL_ON` 유령 스크롤 교정) v5 추출·오프스크린 베이커 통합 + `encount_effect.csv` 전투 전환·SE #13(`SWAV_ff0_se022_encount`) + `monster.csv` 등장/소멸 4종(`ef_ff5_lastbossend`·`ef_ff5_gilgameshjump`)·실시간 `change_bg_id` + `battle_equipment_asset.csv` 무기 모션 3종 + 30종 보스전(이프리트·칼로피스테리·카타스트로피·할리카르나소스·길가메시) + 21곡 BGM(레퀴엠 게임오버 등 9곡 추가, CRC-16 100%) | 완료 |
| Phase 19 | `19_RECOVERED_VFX_V6_NOISE_POLAR_MESHES_ENCOUNT_AND_ANIM_TRACKS.md` | VFX v6 전수 478종(전투 339+이벤트 133+실제 `encount_*` 6번들)·순수 Python Khronos ETC1(`fmt=34`) 디코더·`condition_effect` 상태이상 PNG 3종(`Blind`/`Poison`/`Venom`) + 미해독 `AnimationClip` 11속성 해독(`764→877` 트랙·`165` 클립: `_AEmission`·`_MOffsetX/Y`·`_DissolveOffset`·`_Color.rgb`·`startColor.rgb`·`simulationSpeed`) + `effects_meshes` 179종 인덱싱(466 메쉬 파티클) + `NOISE_ON`(592)·`POLAR_ON`(25)·`ALPHA_REDUCTION_ON`(60)·`SCALE_WITH_ALPHA_ON`(117)·`MASK_SCROLL_ON`(128) + `ShapeModule` 빈 링(1,157)/부분 호(242)·Local/World `SimulationSpace`(210)·실측 `RasterStatus`(16) 통합 | 완료 |
