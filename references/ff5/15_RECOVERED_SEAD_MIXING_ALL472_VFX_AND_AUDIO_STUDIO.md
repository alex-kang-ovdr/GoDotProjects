# FINAL FANTASY V Pixel Remaster — Phase 15 비주얼 이펙트·연출 사운드 전수 복원 & SEAD 원작 믹싱 마스터링

> 대상: `FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk` (Unity 2019.4 / Square Enix SEAD `sabf`·`mabf` / CRI HCA v2.0 / 472종 `ef_*.bundle`)
> 작성일: 2026-11-30 · 브랜치: `Forge-Games-FF5`

---

## 1. 확인된 사실 (Verified Facts — APK 바이너리·CSV 실측)

### 1.1 Square Enix SEAD `sabf` / `mabf` 원작 믹싱 볼륨 오프셋 규명
APK 내 모든 `.sab` (536개) 및 `.mab` (68개) 컨테이너를 전수 스캔하여 Square Enix SEAD 엔진이 런타임에 적용하는 원작 믹싱 게인을 확인했다.

| 컨테이너 | 청크 및 오프셋 | 타입 | 실측 범위 | 역할 |
|---|---|---|---|---|
| `.sab` (`sabf`) | `snd ` 청크 `+ 0x6C` (108바이트) | `float32 LE` | `0.0000 ~ 1.0000` (536/536 정상, 332개 ≠ 1.0) | 개별 SE 원작 믹싱 게인 (`sead_vol`) |
| `.sab` (`sabf`) | `snd ` 청크 `+ 0x84` (132바이트) | `float32 LE` | `0.09s ~ 23.1s` (디코딩 길이와 0.001s 이내 일치) | SE 재생 길이 메타데이터 |
| `.mab` (`mabf`) | `mtrl` 청크 `+ 0x58` (88바이트) | `float32 LE` | `0.5000 ~ 0.7000` (12곡 전수 확인) | BGM 트랙별 SE 대비 믹싱 밸런스 (`mabf_vol`) |

- CRI HCA v2.0 부동소수점 디코딩 출력은 원작에서 `sead_vol` 적용을 전제로 마스터링되어 있어, `gain = 1.0`으로 바로 PCM16 클램핑할 경우 **536개 중 276개 SE**에서 하드 클리핑이 발생했다(`Blizzaga raw_peak = 1.6350`, `Titan 1.544`, `Graviga 1.518`, `Holy 1.509`).
- `sabf_vol` 적용 후 잔여 초과 64종에 비례 피크 리미터(`0.985 / raw_peak`)를 결합한 결과, **536/536 SE 전체에서 하드 클리핑 0건(`se_clipped_count = 0`)**, `60,813/60,813` 프레임 CRC-16 100%, `bit_overruns = 0`을 달성했다.

### 1.2 APK 내 무음 더미 SE 9종 vs 실제 가청 영창 SE 7종 규명
- `se_asset.csv`의 536행 중 **9개**는 APK 원본 `.sab` 내부 자체가 27프레임 전체 `0x00` 무음(`peak = 0.0, rms = 0.0`)인 더미 플레이스홀더임이 실측되었다:
  - 상태이상 더미 5종: `SWAV_ff0_se114_statconfuse`, `se116_statsilence`, `se117_statsleep`, `se118_statpoison`, `se121_statblind`
  - 영창 더미 4종: `SWAV_ff0_se040_w_magic` (#935), `se041_b_magic` (#936), `se043_bl_magic` (#938), `se044_s_magic` (#939)
- 실제 전투에서 재생되는 가청 영창 SE는 `battle_effect_asset.csv`의 영창 이펙트(`ef_ff0_white` 등)에 매핑된 아래 **7종**임을 확인하여 `UI_BATTLE_SE_IDS`를 교정했다:

| 영창 계통 | 기존(무음 더미) | 교정된 실제 SE ID & 파일 | 길이 | `sead_vol` | `peak` | `rms` |
|---|---|---|---|---|---|---|
| 백마법 (`cast_white`) | #935 (`rms=0`) | `#201` `SWAV_ff0_se001_white.wav` | 1.511s | 0.7606 | 0.8310 | 0.1400 |
| 흑마법 (`cast_black`) | #936 (`rms=0`) | `#202` `SWAV_ff0_se003_black.wav` | 1.463s | 0.8451 | 0.8669 | 0.1716 |
| 소환마법 (`cast_summon`) | #939 (`rms=0`) | `#292` `SWAV_ff5_se006_summon.wav` | 2.687s | 0.7606 | 0.9425 | 0.1728 |
| 청마법 (`cast_blue`) | #938 (`rms=0`) | `#293` `SWAV_ff5_se007_blue.wav` | 2.413s | 1.0000 | 0.9851 | 0.1618 |
| 마법검 (`cast_spellblade`) | 미매핑 | `#453` `SWAV_ff5_se179_spellblade.wav` | 1.869s | 0.5915 | 0.6228 | 0.1216 |
| 노래·춤 (`cast_song`/`dance`) | 미매핑 | `#560` `SWAV_ff4_se010_sing.wav` | 1.951s | 0.8169 | 0.7677 | 0.1513 |
| 시공마법 (`cast_time`) | 미매핑 | `#578` `SWAV_ff5_se_617_acttimespace.wav` | 1.400s | 0.9000 | 0.8038 | 0.1296 |

### 1.3 APK 전체 `ef_*.bundle` 472/472 (100%) 추출 및 17종 미매핑 소환/어빌리티 보완
- APK `assets/assetpack/` 내 `ef_*.bundle` 전체 **472개**를 100% 추출 완료:
  - 전투 이펙트 (`battle_effect_asset.csv` 351행 → 고유 339종): `artifacts/ff5/vfx/effects/`
  - 이벤트·필드 이펙트 (**133종**: `ef_ff5_e_*` 101종 + `ef_ff0/1/3/4_*` 32종): `artifacts/ff5/vfx/effects_extra/`
- `ability.csv`에서 `battle_effect_asset_id = 0`이던 대표 스킬 **17종**의 VFX·SE 매핑을 `build_skill_catalog_web.py`에 추가했다:
  - `#189` 윤회의 불꽃 (`ef_ff5_phoenix`), `#640~#654` 불러내기 15소환수 전체 (`ef_ff5_chocobo`..`ef_ff5_bahamut`), `#1088` 아레이즈 (`ef_ff0_arise`).
- 전체 472종 VFX가 참조하는 404종 텍스처 중 **403종(99.75%)**이 손실 없는 RGBA8 PNG로 복원되었으며, 유일한 1종 `EF_Wind01_SA` (128×128, 3,606B)는 `effects_textures` 번들 내 Unity `ETC_RGB4Crunched` (포맷 64, 매직 `0x4878`)로 압축되어 있음을 확인했다.

### 1.4 대표 BGM 12곡 SEAD 복호화 및 무결성 실측
Phase 13의 6곡 전투 BGM에 6곡(필드·던전·대표 테마)을 추가하여 **총 12곡**을 SEAD `__sead_dkey_table__` + CRI HCA v2.0으로 복호화·디코딩했다(전 곡 CRC-16 100%, `bit_overruns = 0`).

| 테마 키 | 원작 파일 | 제목 | 길이 | 루프 구간 | `dkey` | `mabf_vol` | 프레임 CRC |
|---|---|---|---|---|---|---|---|
| `normal` | `SWAV_BGM_FF5_07` | 배틀 1 (Battle 1) | 78.47s | 19.03s~78.47s | 6 | 0.55 | 3,384/3,384 |
| `victory` | `SWAV_BGM_FF5_08` | 승리의 팡파르 | 22.33s | 8.62s~22.33s | 7 | 0.60 | 966/966 |
| `boss` | `SWAV_BGM_FF5_19` | 배틀 2 (Battle 2) | 73.74s | 3.15s~73.74s | 18 | 0.65 | 3,180/3,180 |
| `bridge` | `SWAV_BGM_FF5_37` | 빅 브리지의 사투 | 118.76s | 66.54s~118.76s | 37 | 0.60 | 5,117/5,117 |
| `exdeath` | `SWAV_BGM_FF5_50` | 결전 (The Decisive Battle) | 168.14s | 75.11s~168.14s | 50 | 0.60 | 7,242/7,242 |
| `final` | `SWAV_BGM_FF5_51` | 마지막 싸움 (The Final Battle) | 183.66s | 91.19s~183.66s | 51 | 0.63 | 7,914/7,914 |
| `main_theme` | `SWAV_BGM_FF5_01` | 메인 테마 (Main Theme of FF5) | 91.10s | 22.53s~91.10s | 0 | 0.60 | 3,925/3,925 |
| `four_hearts` | `SWAV_BGM_FF5_03` | 4개의 마음 (Four Hearts) | 111.54s | 22.87s~111.54s | 2 | 0.60 | 4,806/4,806 |
| `library` | `SWAV_BGM_FF5_25` | 고대 도서관 (Library of Ancients) | 76.59s | 7.11s~76.59s | 25 | 0.60 | 3,300/3,300 |
| `mambo` | `SWAV_BGM_FF5_30` | 맘보 데 초코보 (Mambo de Chocobo) | 66.04s | 13.33s~66.04s | 30 | 0.50 | 2,846/2,846 |
| `exdeath_castle` | `SWAV_BGM_FF5_35` | 엑스데스 성 (Exdeath's Castle) | 168.05s | 44.51s~168.05s | 35 | 0.60 | 7,240/7,240 |
| `prelude` | `SWAV_BGM_FF5_56` | 프렐류드 (The Prelude) | 191.46s | 104.19s~191.46s | 56 | 0.70 | 8,250/8,250 |

---

## 2. 직접 관찰 (Direct Observations — 실측 검증 및 청취)

- `SWAV_ff0_se001_white.wav` (백마법 영창) 및 `SWAV_ff0_se056_blizzaga.wav` (기존 peak 1.635 → 0.9850) 직접 청취 결과, 클리핑 왜곡이 완전히 제거되고 선명한 고역·다이나믹 레인지가 유지됨을 확인.
- 자동 검증 스크립트 `verify_ff5_phase15.py` 실행 결과 **전 항목 PASS (0 failures)**:
  - `472/472` VFX 번들 추출 및 `vfx.json` 번들링 확인
  - `536/536` SE 중 가청 `527`종 전부 `0 < peak <= 0.99`, 48-bar 파형 보유, 웹 22.05kHz WAV 527종 실존 확인
  - `12/12` BGM WAV + `mabf_vol` + 루프 포인트 + 48-bar 파형 확인
  - `17/17` 신규 매핑 스킬의 `vfx_name` → `vfx.json` 정합성 확인
  - JS 5개 파일 구문 밸런스 오류 0건, `index.html` DOM ID 불일치 0건, 로컬(`18550`) 및 Cloudflare Tunnel HTTP 200 확인

---

## 3. 해석·추정 (Interpretations & Technical Notes)

- `sabf` 내 `sead_vol`은 원작에서 동시 발음 시 마스터 버스 포화를 방지하기 위해 대형 소환수·광역 마법일수록 낮게(`Titan 0.3944`, `Blizzaga 0.6293`, `Holy 0.6338`, `Bahamut 0.7465`) 설계된 것으로 해석된다.
- 9개의 27프레임 무음 `.sab` 파일은 Pixel Remaster 6작품 공용 `se_asset` 테이블 ID 슬롯을 유지하기 위해 빈 플레이스홀더로 남겨둔 것으로 추정된다.
- 웹 런타임에서 `EF_Wind01_SA.png` 1종은 브라우저 HTTP 404 콘솔 오류와 바람 레이어 누락을 막기 위해 `ff5-vfx-player.js`에서 동급 128×128 바람 텍스처(`EF_Wind03_SA.png`)로 안전 폴백 처리했으며, 원본 추출 JSON에는 `EF_Wind01_SA.png` 원명을 그대로 보존했다.

---

## 4. 자체 기획 및 구현 (Web VFX·사운드 스튜디오 & 오디오 잠금해제)

- **브라우저 Autoplay `AudioContext` 자동 잠금해제 (`ff5-audio-player.js`, `battle-sim.js`)**:
  - 전역 `pointerdown`/`keydown` 캡처 1회 잠금해제 + `battleSim.open()` 진입 직후 동기 `ensureContext()` + 해당 스킬 VFX SE 즉시 프리페치 + 비동기 디코드 허용 창 `1.5s → 4.0s` 확장으로 모바일(LTE/iOS/Android) 첫 타격 무음 문제를 해소.
- **인터랙티브 `🎬🔊 VFX·사운드 스튜디오` (`index.html`, `styles.css`, `battle-sim.js`, `app.js`)**:
  - 상단 히어로 바로가기 버튼 및 시뮬레이터 내 스튜디오 패널 토글 제공
  - **믹서 바**: Master / SE / BGM 실시간 게인 슬라이더 + 일괄 정지
  - **탭 1 — ✨ VFX+SE 연출 타임라인 (472종)**: VFX 지속시간·화면연출(`Vibration`/`Flash`/`Raster`/`Cutting`) + Stage 1/2 SE 큐(`delayViewTime + delaySeTime`) + 크리티컬 SE 바에 **실측 48-bar 파형**과 실시간 이동 플레이헤드 표시, 단독/동시/반복 재생 지원
  - **탭 2 — 🔊 전체 536 SE 라이브러리 브라우저**: 11개 번들 그룹 필터 + 검색 + 미니 파형 + 원탭 청취 (무음 더미 9종 명시)
  - **탭 3 — 🎵 원작 BGM 12곡 주크박스 + 133 이벤트 VFX**: 각 트랙 48-bar 파형·루프 구간 하이라이트(`intro` vs `loop`)·`mabf_vol`·실시간 플레이헤드 및 133종 이벤트·필드 VFX 원클릭 캔버스 미리보기

---

## 5. 변경 파일 및 산출물

- 추출·번들러 스크립트:
  - `references/ff5/scripts/hca_decoder.py` (`extract_sead_metadata`, `compute_waveform_peaks`, zero-clip peak limiting)
  - `references/ff5/scripts/extract_vfx.py` (339 전투 + 133 이벤트/필드 = 472/472 전체 `ef_*.bundle`)
  - `references/ff5/scripts/extract_vfx_audio.py` (SEAD `sabf_vol` / `mabf_vol`, 실제 영창 SE 7종, 12곡 BGM, 48-bar 파형)
  - `references/ff5/scripts/build_skill_catalog_web.py` (472 VFX + 527 가청 SE + 12 BGM + `audio_catalog.json` + 17종 소환/어빌리티 매핑)
- 웹 프론트엔드:
  - `docs/game-research/ff5/skill-preview/ff5-audio-player.js`
  - `docs/game-research/ff5/skill-preview/ff5-vfx-player.js`
  - `docs/game-research/ff5/skill-preview/battle-sim.js`
  - `docs/game-research/ff5/skill-preview/index.html`
  - `docs/game-research/ff5/skill-preview/styles.css`
  - `docs/game-research/ff5/skill-preview/app.js`
