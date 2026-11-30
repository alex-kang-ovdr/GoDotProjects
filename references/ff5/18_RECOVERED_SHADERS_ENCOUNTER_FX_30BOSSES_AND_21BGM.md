# Phase 18 — LastEffectMaster 셰이더 6종 완전 복원·원작 인카운터 전환·몬스터 등장/소멸 4종·무기 모션 3종·30종 보스전 및 21곡 BGM 확장

- **작업 브랜치**: `Forge-Games-FF5`
- **분석 대상 원본**: `FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk` (Unity 2019.4, `ef_*.bundle` 472종, `encount_effect.csv`, `monster.csv`, `battle_equipment_asset.csv`, `bgm_asset.csv` 68곡 / `SWAV_BGM_FF5_*.adr.mab`)
- **스키마 버전**: `ff5_vfx_choreography_v5` (`artifacts/ff5/vfx/vfx_catalog.json`, `artifacts/ff5/skill-preview/data/vfx.json`)

---

## 1. 확인된 사실 (APK 바이너리·CSV·번들 실측)

### 1.1 `LastEffectMaster.shader` 키워드 및 고급 셰이더 속성 전수 추출 (`472/472 ef_*.bundle`)
`references/ff5/scripts/extract_vfx.py`(v5)로 472종 `ef_*.bundle`의 모든 `Material` 객체(`m_ShaderKeywords`, `m_SavedProperties.m_Floats`, `m_TexEnvs`, `m_Colors`)를 정밀 대조한 결과는 다음과 같다.

| `LastEffectMaster` 셰이더 기능 | Unity 키워드 / Float 판별 | v5 JSON 키 | 전투 339종 (`vfx_catalog.json`) | 전체 472종 (`data/vfx.json`) |
|---|---|---|---:|---:|
| 알파/루마 마스크 합성 | `MASK_ON` / `_UseMask >= 0.5` + `_MaskTex` | `mt`, `msc` | **330** | **791** (고유 PNG 71종, 누락 **0건**) |
| 알파 경계 발광 림 | `ALPHA_EDGE_ON` / `_AlphaEdge >= 0.5` + `_AlphaEdgeColor` | `ae`, `aew` | **286** | **492** |
| 픽셀 컷오프 실루엣 | `CUTOFF_ON` | `co: 1` | **274** | **455** |
| 레트로 픽셀화 블록 | `PIXELATE_ON` | `px: 1` | **117** | **132** |
| 팔레트 감색 | `COLOR_REDUCTION_ON` | `cr: 1` | — | **61** |
| UV 타일 반복 (`_TileX`/`_TileY`) | `tile != [1, 1]` | `tl` | **58** | **159** |
| 활성 UV 스크롤 교정 | `SCROLL_ON` / `_BaseScroll >= 0.5` | `sc` | **65** (비활성 잔여 스크롤 제거) | **322** |

- **유령 UV 스크롤 교정**: `_BaseScrollX/Y`에 과거 작업값이 남아있으나 `_BaseScroll == 0`이고 `SCROLL_ON`이 꺼져 있는 머티리얼의 오동작 스크롤을 차단하여 전투 339종 기준 286 → 실제 활성 **65**레이어(전체 472종 **322**레이어)로 교정하였다.

### 1.2 원작 전투 인카운터 전환(`encount_effect.csv`) · 몬스터 등장/소멸 4종(`monster.csv`) · 무기 모션 3종(`battle_equipment_asset.csv`)
- `encount_effect.csv`: 6종 전투 돌입 연출(`encount_screenscale`, `encount_boss`, `encount_dungeon`, `encount_white`, `encount_bossec`, `encount_edblack`) 중 5종이 `se_asset_id=13`(`SWAV_ff0_se022_encount.wav`, 2.2102s, `sead_vol=0.52`, CRC-16 `96/96`)을 사용함을 확인했다.
- `monster.csv` (407종) 실측 분포:
  - `disappear_type_id`: `1`(일반 소멸, 332종), `2`(보스 적홍 분해, 69종 — 오메가·이프리트·리퀴드 플레임·트윈타니아 등), `3`(최종보스 고유 소멸, **1종** = `388: 네오 엑스데스`), `4`(특수 퇴장/워프, **5종** = `50~53: 32/64/128/256페이지`, `373: 길가메시`).
  - `in_type_id`: `2`(일반, 289종), `6`(보스 등장, 94종), `5`(슬라이드 등장, 16종), `7`(책/워프 등장, 8종 — 비블로스·이프리트·아판다·길가메시 등).
- `battle_equipment_asset.csv` (70종): `motion_type`은 `1`(참격 스윙, 45종), `2`(창/지팡이 찌르기, 20종), `3`(활/하프/투척, 5종)의 3가지로 분류되며 시뮬레이터 대표 무기 22종 전부에 실측 매핑하였다.
- `EffectProperty.change_bg_id`: `ef_ff5_lastchange2`가 `change_bg_id=31`(`BG_FF5_31` 무의 세계) 실시간 배경 전환을 트리거하며, `ef_ff5_lastbossend`가 `ReactitonType=Dissolve`를 보유함을 확인했다.

### 1.3 FF5 오리지널 BGM 주크박스 12곡 → 21곡 확장 (9곡 추가 복호화)
`artifacts/ff5/assets/audio/bgm/*.adr.mab`(총 68곡 보관) 중 대표 9곡을 `libsead.so` `__sead_dkey_table__` + `hca_decoder.py`로 추가 복호화해 **21/21곡 전원 CRC-16 100%, bit_overruns=0, 클리핑 0건**으로 번들링하였다.

| 키 | 파일명 | 곡명 | 길이 | 루프 구간 | SEAD `mabf_vol` | CRC-16 |
|---|---|---|---:|---|---:|---:|
| `gameover` | `SWAV_BGM_FF5_09.wav` | 레퀴엠 (Requiem · 게임 오버) | 29.01s | 단발(비루프) | 0.65 | 1,250 / 1,250 |
| `evil_exdeath` | `SWAV_BGM_FF5_34.wav` | 사악한 자 엑스데스 (The Evil Lord Exdeath) | 68.83s | 11.41s ~ 68.83s | 0.60 | 2,969 / 2,969 |
| `void` | `SWAV_BGM_FF5_48.wav` | 무의 서곡 (Prelude to the Void) | 202.40s | 36.68s ~ 202.40s | 0.55 | 8,720 / 8,720 |
| `crisis` | `SWAV_BGM_FF5_18.wav` | 위기일발 (Close Call) | 57.82s | 3.82s ~ 57.82s | 0.65 | 2,493 / 2,493 |
| `opening` | `SWAV_BGM_FF5_02.wav` | 오프닝 테마 (Opening Theme) | 272.06s | 단발(비루프) | 0.60 | 11,717 / 11,717 |
| `dawn_warriors` | `SWAV_BGM_FF5_36.wav` | 새벽의 전사들 (The Dawn Warriors) | 147.46s | 29.08s ~ 147.46s | 0.55 | 6,354 / 6,354 |
| `hiryu` | `SWAV_BGM_FF5_20.wav` | 비룡의 테마 (Spreading Grand Wings) | 114.71s | 18.71s ~ 114.71s | 0.67 | 4,942 / 4,942 |
| `airship` | `SWAV_BGM_FF5_33.wav` | 비공정 (The Airship) | 74.54s | 21.21s ~ 74.54s | 0.65 | 3,212 / 3,212 |
| `dear_friends` | `SWAV_BGM_FF5_53.wav` | 친애하는 친구여 (Dear Friends) | 258.06s | 135.55s ~ 258.06s | 0.70 | 11,116 / 11,116 |

---

## 2. 직접 관찰 및 검증 결과

| 검증 스위트 | 결과 | 핵심 확인 항목 |
|---|---|---|
| `verify_ff5_phase18.py` | **0 failures (65/65 PASS)** | `v5` 스키마·472종 `vfx.json`(4.98 MB)·`MASK_ON`(791, PNG 71/71 누락 0건)·`ALPHA_EDGE_ON`(492)·`CUTOFF_ON`(455)·`PIXELATE_ON`(132)·`COLOR_REDUCTION_ON`(61)·`Tile`(159)·`SCROLL_ON` 교정(322)·21/21 BGM CRC-16 100%·`encount` SE #13·30종 보스 인카운터·`disappear_type` `{1,2,3,4}`·`in_type` `{2,6,7}`·22/22 무기 `motion_type` `{1,2,3}`·5개 JS 구문/동기화·69개 DOM ID·로컬/외부 HTTP 200·`owners.json` 위반 0건 |
| `verify_ff5_phase17.py` | **0 failures (ALL PASS)** | Shuriken 고급 모듈 5종·`SubModule` 참조 누락 0건·12포즈 1,320 PNG·개구리/미니멈 50 PNG·22/22 무기 VFX 회귀 통과 |

- **생략된 검증**: 현재 셸 환경에 Node.js 24 바이너리가 설치되어 있지 않아 `npm run gate` / `node --check`는 미실행하였으며, Python JS 렉서/괄호 균형 검증 + 바이트 단위 배포 동기화 검사 + DOM ID 대조 + `owners.json` 검사 + 로컬/외부 HTTP 200 검증으로 대체하였다.

---

## 3. 해석·추정 및 런타임 근사 (Canvas 2D 구현 설계)

- **오프스크린 `LastEffectMaster` 셰이더 베이커 v5** (`ff5-vfx-player.js`):
  - `MASK_ON`: `_MaskTex` 이미지가 로드되면 주 텍스처 해상도로 리샘플링해 픽셀 알파에 `max(R,G,B) * A`를 곱해 합성한다(로딩 중에는 캐시를 건너뛰어 로드 완료 직후 프레임에 정확한 마스크 버전을 베이킹).
  - `ALPHA_EDGE_ON`: 반투명 경계 대역(`12 < alpha < 185`)에 `_AlphaEdgeColor`를 사인 벨 가중치로 블렌딩해 바하무트 메가플레어 청색 빔 테두리·플레어 화염 코로나를 표현한다.
  - `CUTOFF_ON` / `COLOR_REDUCTION_ON` / `PIXELATE_ON`: 하드 알파 임계값(`alpha < 76 -> 0`), 4비트 채널 양자화(`32` 스텝), 오프스크린 근접 이웃(nearest-neighbor) 축소-확대 블록화로 원작 16비트 픽셀 리마스터 질감을 재현한다.
  - `Tile`: `tileX/Y > 1`인 머티리얼은 UV 스크롤과 결합해 반복 셀 그리드로 그린다.

---

## 4. 자체 기획 및 시뮬레이터 UI 확장

- **5종 신규 상징 보스 인카운터 추가 (`25 → 30` 인카운터, AI 어빌리티 `385`종, 한국어 대사 `91`줄)**:
  1. `ifrit_library` (이프리트 · 고대 도서관 책 속 마수, `in=7`, `dis=2`)
  2. `calofisteri` (칼로피스테리 · 차원의 틈 숲, BGM *Prelude to the Void*)
  3. `catastrophe` (카타스트로피 · 100G/어스셰이커, BGM *Prelude to the Void*)
  4. `halicarnassus` (할리카르나소스 · 쿠루루루! 개구리 변신 보스, Phase 17 개구리 스프라이트 실전 연동)
  5. `gilgamesh_void` (길가메시 · 차원의 틈 최후의 재회, `dis=4` 특수 워프 퇴장)
- **원작 전투 돌입 전환 & 4종 등장/소멸 & 무기 3종 모션 & 게임오버 레퀴엠** (`battle-sim.js`, `ff5-audio-player.js`):
  - 인카운터 전환·실전 ATB 진입 시 `encount_effect.csv` 타입(`screenscale` / `boss` / `bossec`)별 방사형 와류 트랜지션 + `SWAV_ff0_se022_encount.wav` 재생.
  - `disappearType=3`(네오 엑스데스) 격파 시 원작 `ef_ff5_lastbossend` 호출, `disappearType=4`(길가메시) 격파 시 `ef_ff5_gilgameshjump` + 회전 상승 퇴장.
  - `ef_ff5_lastchange2` 등 `change_bg_id > 0` VFX 재생 시 전투 배경이 `BG_FF5_31` 등으로 실시간 전환된다.
  - 파티 전멸 시 `SWAV_BGM_FF5_09.wav`(레퀴엠) 단발 재생.
  - `🎛 VFX 레이어·애니` 탭에 v5 셰이더 배지(`마스크`, `엣지발광`, `컷오프`, `픽셀화`, `감색`, `타일`)를 표시한다.
