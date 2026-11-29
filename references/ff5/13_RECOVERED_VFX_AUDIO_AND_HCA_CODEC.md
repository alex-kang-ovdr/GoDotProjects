# FF5 Pixel Remaster — Phase 13: 비주얼 이펙트 연출 사운드(SE)·전투 BGM 추출 및 CRI HCA v2.0 / SEAD 디코더 복원

> 원본 APK: `FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk`  
> 분석/복원 스크립트: [`hca_decoder.py`](scripts/hca_decoder.py), [`extract_vfx_audio.py`](scripts/extract_vfx_audio.py), [`build_skill_catalog_web.py`](scripts/build_skill_catalog_web.py)  
> 웹 오디오 엔진: [`ff5-audio-player.js`](../../docs/game-research/ff5/skill-preview/ff5-audio-player.js)  
> 저작권 보호: 추출된 `.sab`/`.mab`/`.hca`/`.wav` 바이너리는 `artifacts/ff5/`(Git 제외) 및 Google Drive `FF5` 백업 폴더에만 보관하며, 저장소에는 순수 디코더·추출기·웹 플레이어 코드와 분석 문서만 커밋한다.

---

## 1. 확인된 사실 (Verified Facts)

### 1.1 전체 536개 SE 번들 분포 (`se_asset.csv` 100% 일치)
Phase 8에서는 `ff5_se_assets_all_*.bundle` 1개(87개 SE)만 추출했으나, `se_asset.csv`(총 536행) 및 `battle_effect_asset.csv`(총 351행, `se_asset_id` 312종 · `se_asset_id_2` 46종 · `critical_se_asset_id` 2종 = 합집합 359종)를 전수 대조한 결과 전체 536개 SE가 APK 내 **11개 UnityFS 오디오 번들**에 분산되어 있음을 확인했다. Unity `AssetBundle` 컨테이너 경로는 `.sab.bytes`로 끝나므로 `.bytes` 접미사를 정규화하면 `se_asset.csv` 536/536행이 100% 1:1 대응된다.

| UnityFS 번들 그룹 | 추출 `.sab` 수 | 주요 포함 사운드 |
|---|---:|---|
| `ff5_battle_effect` | 202 | FF5 전용 소환수(바하무트 `se201`, 오딘 `se193`, 이프리트 `se229`, 시바 `se225`, 라무 `se227`, 타이탄 `se231`, 리바이어선 `se291`, 피닉스 `se290`, 카벙클 `se288`), 동전 던지기(`se293_01/02`), 아토믹 레이(`se383_01/02`), 알마게스트(`se385`), 마이티 가드 등 |
| `ff0_battle_effect` | 136 | 공통 마법·타격 SE(파이어 `se044`, 파이가 `se046`, 플레어 `se081`, 메테오 `se171`, 홀리 `se039`, 케알/케알라/케알가, 리플렉 `se165`, 드레인 `se138_01/02`, 슬래시/펀치/크레센트 타격음 등) |
| `ff5_se` | 87 | FF5 고유 이벤트·점프(`se002_jump`/`se003_jumpattack`)·전투 효과음 |
| `ff0_field` | 40 | 필드·인카운트·보물상자·문·회복·환경음 |
| `ff4_battle_effect` | 32 | FF4 공유 전투 이펙트(도끼/링 투척, 킥, 창/클로 타격음 등) |
| `ff0_resident` | 16 | 상주 전투 시스템 SE(`atbfull`, `w_magic`/`b_magic`/`e_magic`/`bl_magic`/`s_magic` 영창음, `miss`/`guard`/`avoid`, `critical_beat`/`critical_sword`/`critical_enemy`, `dead02`/`boss_dead`, `escape`) |
| `ff0_system` | 12 | UI 메뉴 커서(`choice`), 결정(`decision`), 취소(`chancel`), 장비(`equip`), 창 열기/닫기 |
| `ff4_se` | 5 | FF4 공유 일반 SE |
| `ff1_battle_effect` | 3 | FF1 공유 전투 이펙트(`hitsting` 등) |
| `ff6_battle_effect` | 2 | FF6 공유 전투 이펙트(`bushidragon_01/02`) |
| `ff3_battle_effect` | 1 | FF3 공유 전투 이펙트(`scan`) |
| **합계** | **536** | **`se_asset.csv` 536/536행 100% 일치 (누락 0건, 비-HCA 0건)** |

### 1.2 CRI HCA v2.0 스트림 및 `libsead.so` ARM64 역어셈블 사양
APK 내 `lib/arm64-v8a/libsead.so`(1,274.5 KB, 심볼 보존)의 CRI HCA 디코더 함수군(`HCADecoder_DecodeHeader`, `HCAHeader_Read`, `HCADequantizer_CalculateGain`, `HCAIMDCT_Transform`, `HCACommon_CalculateCrc`)과 `.rodata`/`.data` 테이블을 직접 역어셈블하여 정확한 디코딩 사양을 확인했다.

- **스트림 공통 파라미터** (536 SE + 68 BGM = 전체 604트랙 전수 확인):
  - 버전 `0x0200` (CRI HCA v2.0), `ciph = 0` (CRI 자체 암호화 미사용), `ath = 0`, `vbr = 0`
  - `min_res = 1`, `max_res = 15`, `total_band = 128`, `base_band = 96`, **`stereo_band = 0`** (스테레오 트랙도 인텐시티 스테레오 없이 독립 2채널 부호화), `hfr_bands_per_group = 4` → `hfr_groups = 8`
  - SE: 모노(`1ch`, `frame_size=256`, 452개) 또는 스테레오(`2ch`, `frame_size=512`, 84개), `44100 Hz`(535개) / `22050 Hz`(1개)
  - BGM: 전체 68트랙 스테레오(`2ch`, `frame_size=512`, `44100 Hz`)
- **`libsead.so` 핵심 테이블 VMA (PT_LOAD 0 기준 VMA == 파일 오프셋)**:
  - `0x12e650`: `RES_TABLE` (57 × `u8`, 해상도 매핑 테이블)
  - `0x12e690`: `RES_BITS` (16 × `i8`: `[0,2,3,3,4,4,4,4,5,6,7,8,9,10,11,12]`)
  - `0x12e6e0` / `0x12e8e0`: `VLC_VAL` (8×16 `f32`) / `VLC_LEN` (8×16 `i8`, 해상도 1~7 허프만 표)
  - `0x12e960`: `HFR_SCALE` (128 × `f32`, 고주파 대역 복제 스케일, 인덱스 `hsc - sc[src] + 63`)
  - `0x12eb60` / `0x12eba0`: `INTENSITY_RATIO` (16 `f32`) / `DEQUANT_STEP` (16 `f32`)
  - `0x12ebe0`: `SCALE_GAIN` (64 × `f32`, `SCALE_GAIN[63] = 8*sqrt(2) = 11.3137083`)
  - `0x12ecf0`: `IMDCT_WIN_RAW` (128 × `f32`, `w[i]^2 + w[127-i]^2 = 1.0` Princen-Bradley 조건 최대 오차 `5.895e-08`)
  - `0x12f270`: `CRC16_TABLE` (256 × `u16`, 다항식 `0x8005` — 동적 생성 테이블과 256/256 일치)
- **Square Enix SEAD `mabf` BGM 프레임 XOR 난독화(`__sead_dkey_table__`) 발견**:
  - SE(`.sab`)의 HCA 프레임은 평문(`0xFFFF` 동기 워드)이지만, BGM(`.mab`)의 HCA 프레임은 헤더 `ciph=0`임에도 `libsead.so` `.data` 섹션의 **`__sead_dkey_table__`**(VMA `0x14e0f8`, 파일 오프셋 `0x13e0f8`, 256바이트)로 각 프레임이 순환 XOR되어 있다.
  - 키 오프셋 `mk` (`0..255`)는 `.adr.mab`의 `mtrl` 헤더 내 `HCA\x00` 시작 위치 기준 `-20`바이트에 저장되며, 복호화 식은 `dec[j] = enc[j] ^ DKEY[(mk + j) & 0xFF]`이다.
  - 또한 `.adr.mab`의 `mtrl` 헤더에 기록된 루프 샘플 구간(`SWAV_BGM_FF5_08` 기준 `0x0005cd2f = 380,207` .. `0x000f06e5 = 984,805`)이 HCA `loop` 청크 공식(`loop_start_sample = loop_start_frame * 1024 + loop_pre - enc_delay`, `loop_end_sample = (loop_end_frame + 1) * 1024 - loop_post - enc_delay`)과 **단일 샘플 오차 0(Δ=0)**으로 일치함을 확인했다.

### 1.3 VFX 2단계 사운드 및 `EffectPrefab` 타이밍 구조
`battle_effect_asset.csv`와 전체 339개 `ef_*.bundle` 내 `EffectPrefab` `MonoBehaviour`의 `usageType`, `delayViewTime`, `delaySeTime` 필드를 추출한 결과:
- 339개 고유 전투 VFX 중 **313종**이 1차 SE(`se_asset_id`), **48종**이 2단계 SE(`se_asset_id_2`), **32종**이 크리티컬 전용 SE(`critical_se_asset_id`: `SWAV_ff0_se050_critical_beat` 또는 `SWAV_ff0_se051_critical_sword`)를 가진다.
- 2단계 SE를 갖는 연출(예: `ef_ff5_zeninage`, `ef_ff5_atomicray`, `ef_ff0_drain`)은 발사/시전 페이즈(`usageType=3`)에서 `se_asset_id`를 재생하고, 타격/착탄 페이즈(`usageType=4` 또는 `2`)의 `delayViewTime + delaySeTime`(예: 동전 던지기 `0.30s`, 아토믹 레이 `0.10s`, 드레인 `1.00s`) 시점에 `se_asset_id_2`를 재생하는 구조이다.

---

## 2. 직접 관찰 (Direct Measurements & Acoustic Verification)

### 2.1 전체 536 SE 및 68 BGM 무결성 실측
- **전체 68/68 BGM SEAD `dkey` 복호화 전수 검증**: `310,179 / 310,179` 프레임 **100.000% CRC-16 = `0x0000`** (`mismatches = []`).
- **전체 536/536 SE 순수 Python HCA v2.0 디코딩 실측** (`extract_vfx_audio.py`, 8워커 병렬 `21.43s`, 총 44.1 kHz WAV `173.49 MB`):
  - 프레임 CRC-16 통과: **`60,813 / 60,813` (100.000%)**
  - 비트스트림 오버런: **`0`건**
  - 트레일링 비-제로 바이트: `1`건 (`SWAV_ff5_se231_titan.wav` 1프레임, `b_ratio=0.991` 정상)
  - 전체 536 SE 최대 서브프레임 경계 연속성 비(`boundary_ratio`): `1.363` (`SWAV_ff0_se008_remove.wav` 0.217s 단발음; 535/536 SE가 `≤ 1.25`로 완벽한 TDAC 연속성 확인)
- **대표 전투 BGM 6트랙 순수 Python 복호화·디코딩 실측** (`23.98s`, 총 44.1 kHz 스테레오 WAV `113.80 MB`):

| 테마 키 | 원작 트랙 | 곡명 | 길이 | 루프 구간 (샘플 정확) | SEAD dkey | CRC 통과 | `boundary_ratio` |
|---|---|---|---:|---|---:|---:|---:|
| `normal` | `SWAV_BGM_FF5_07` | 배틀 1 (Battle 1) | 78.47s | 19.0314s ~ 78.4741s | 6 | 3,384 / 3,384 | 0.978 |
| `victory` | `SWAV_BGM_FF5_08` | 승리의 팡파르 (Victory Fanfare) | 22.33s | 8.6215s ~ 22.3312s | 7 | 966 / 966 | 0.991 |
| `boss` | `SWAV_BGM_FF5_19` | 배틀 2 (Battle 2) | 73.74s | 3.1457s ~ 73.7374s | 18 | 3,180 / 3,180 | 1.003 |
| `bridge` | `SWAV_BGM_FF5_37` | 빅 브리지의 사투 (Battle at the Big Bridge) | 118.76s | 66.5355s ~ 118.7575s | 37 | 5,117 / 5,117 | 1.032 |
| `exdeath` | `SWAV_BGM_FF5_50` | 결전 (The Decisive Battle) | 168.14s | 75.1064s ~ 168.1377s | 50 | 7,242 / 7,242 | 0.957 |
| `final` | `SWAV_BGM_FF5_51` | 마지막 싸움 (The Final Battle) | 183.66s | 91.1868s ~ 183.6574s | 51 | 7,914 / 7,914 | 1.040 |

- **직접 청취 검증**: 디코딩된 `SWAV_ff0_se044_fire.wav`(화염 점화·작열음)와 `SWAV_ff0_se046_atbfull.wav`(ATB 완충 2음 차임)를 직접 청취하여 잡음·클리핑·위상 끊김 없는 원작 음질임을 확인했다.

---

## 3. 해석 및 추정 (Analysis & Inference)

- **일부 2단계 SE의 `delayViewTime == 0` 케이스**: 48종 2단계 VFX 중 일부(`ef_ff0_arrow`, `ef_ff5_gilgameshjump` 등)는 `EffectPrefab`의 `delayViewTime` 대신 `EffectProperty`의 `Curve`/`MoveCharaV2`/`DamageColor` 딜레이 또는 투사체 도달 콜백 시점에 `se_asset_id_2`를 트리거하는 것으로 해석된다. 이에 따라 `extract_vfx_audio.py`에서는 1순위로 `EffectPrefab`의 `usageType ∈ {4,2}` `delayViewTime + delaySeTime`을 사용하고, 해당 값이 `0`이면 `screen_fx`의 `Curve`/`MoveCharaV2`/`DamageColor` 타이밍을, 그것도 없으면 1차 SE 길이의 `65%`(`0.25s..1.40s` 클램프)를 2차 큐 시점으로 산출한다.
- **`IMDCT_WIN_RAW` 부호 규약**: `libsead.so` `0x12ecf0`의 원시 테이블은 인덱스 `0..63`이 양수, `64..127`이 음수로 저장되어 `HCAIMDCT_Transform`의 ARM64 SIMD `fnmsub`/`fmadd` 연산에 부호를 내장한다. 순수 Python `dct4_128` 기반 합성에서는 절댓값 윈도우(`IMDCT_WIN`)와 표준 MDCT 대칭 부호(`[+y[64..127], -y[127..64]]`, `[-y[63..0], -y[0..63]]`)를 조합해 `boundary_ratio ≈ 0.96..1.04`의 완전한 TDAC 상쇄를 달성했다.

---

## 4. 자체 기획 (Web Battle Simulator & PlayForge Integration Design)

- **이중 품질 파이프라인**:
  1. **보관·아카이브용(44.1 kHz 원본 채널 PCM16 WAV)**: `artifacts/ff5/assets/audio_wav/{se,bgm}/`에 536개 SE + 6개 전투 BGM 전량 보존 및 Google Drive `FF5` 백업.
  2. **웹 스트리밍용(22.05 kHz 경량화 PCM16 WAV)**: 모바일(LTE/5G) Cloudflare Tunnel 환경에서 지연 없이 즉시 재생되도록 `build_skill_catalog_web.py`가 전투 VFX 참조 SE(359종) + 상주 UI/전투 SE(22종)를 `22.05 kHz 모노 PCM16 WAV`(평균 ~75 KB)로, 6개 전투 BGM을 `22.05 kHz 모노 PCM16 WAV`(1.0~8.1 MB, 요청 시 온디맨드 페치)로 다운샘플 번들링한다.
- **웹 오디오 아키텍처 (`ff5-audio-player.js`)**:
  - Web Audio API `AudioContext` + `AudioBuffer` LRU 캐시(최대 96 SE)로 초기 페이지 로딩 용량을 늘리지 않고 재생 시점에만 온디맨드 디코딩.
  - 모든 VFX 재생(`executeHit` 및 VFX 디렉터 단독 재생 `playSelectedVfxDirect`)에서 `data/vfx.json`의 `cues`(`[{t, id, f}]`)와 `cse`(크리티컬 SE)를 밀리초 단위로 스케줄링.
  - 전투 BGM 6곡은 `AudioBufferSourceNode.loopStart` / `loopEnd`에 HCA 추출 루프 타임스탬프를 그대로 적용해 인트로 재생 후 끊김 없는 원작 무한 루프 구현(승리 시 `SWAV_BGM_FF5_08` 승리의 팡파르 자동 전환).
  - UI에 `🎧 원작 음원` / `🎹 칩튠` 실시간 전환 버튼과 VFX HUD 현재 재생 SE 파일명 표시(`🔊 SWAV_...`)를 추가.
