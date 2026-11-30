# Forge-AudioLab 설계 및 환경 세팅 가이드

- **작업 브랜치 / 워크트리**: `Forge-AudioLab` (`D:\Github\GoDotProjects-worktrees\Forge-AudioLab`, 기준 `PlayHub-Platform`)
- **목적**: JavaScript 웹 기반으로 **Stability AI Stable Audio 3.0**과 **ElevenLabs Sound Effects API**를 통합해, 게임용 **탐험·건설·전투 BGM 및 환경음**과 **짧은 게임 효과음(SFX)**을 한 곳에서 생성·편집·루프 가공·인게임 믹싱 테스트·내보내기하는 스튜디오(`PlayForge AudioLab`)를 구축한다.

---

## 1. 역할 분담 아키텍처 (Dual-Engine)

| 엔진 | 역할 | 공식 API 엔드포인트 | 핵심 파라미터 |
|---|---|---|---|
| **Stable Audio 3.0** (`stable-audio-3`) | **탐험 · 건설 · 전투 BGM & 환경음(Ambience)** (장시간·가변 길이 최대 380초) | `POST https://api.stability.ai/v2beta/audio/stable-audio/text-to-audio`<br>`POST .../audio-to-audio` / `POST .../inpaint`<br>`GET https://api.stability.ai/v2beta/audio/results/{id}` (`202` 비동기 폴링)<br>`GET https://api.stability.ai/v1/user/balance` | `prompt`, `model=stable-audio-3`, `duration`, `output_format` (`wav`/`mp3`), `seed`, `steps`, `cfg_scale`, `strength`, `mask_start`/`mask_end` (`multipart/form-data`) |
| **ElevenLabs SFX** (`eleven_text_to_sound_v3` / `v2`) | **짧은 게임 효과음(SFX)** — 발소리·상자·건설 배치·채집·검격·패링·화염구·UI (0.1~30초, 1~4x 베리에이션) | `POST https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128`<br>`GET https://api.elevenlabs.io/v1/user/subscription` | `text` (최대 450자), `model_id`, `duration_seconds` (`null`=Auto 또는 `0.1~30`), `prompt_influence` (`0.0~1.0`), `loop` (`v2` 루프 최적화), `output_format` (`mp3_44100_128`/`192`, `pcm_44100`→WAV 자동 래핑) |

---

## 2. 실행 및 API 키 환경 세팅

### 2.1 실행 방법 (Zero-Dependency Node.js 24+)

```powershell
# 방법 A: PlayForge 전체 서버와 함께 실행 (Web Godot 에디터 '오디오 랩' 드로어 포함)
node forge/server.cjs
# → http://127.0.0.1:4173/OfficialGodot/audio-lab.html (또는 /audio-lab)

# 방법 B: AudioLab 단독 경량 웹 서버 실행
npm --prefix forge run audiolab
# → http://127.0.0.1:4185/OfficialGodot/audio-lab.html
```

### 2.2 API 키 설정 (3가지 방법 중 택1)

1. **웹 UI 로컬 설정 모달 (권장)**: `http://127.0.0.1`에서 접속 → 우측 상단 **`🔑 API 키 / 모드 설정`** 클릭 → `STABILITY_API_KEY`, `ELEVENLABS_API_KEY` 입력 및 저장 (`forge/Saved/AudioLab/.credentials.json`, 권한 `0600`, Git 무시).
2. **`.env` 파일**: `forge/Tools/audio-lab/env.example`을 복사해 `forge/Tools/audio-lab/.env` (또는 `forge/.env` / 저장소 루트 `.env`) 생성 후 키 기입.
3. **시스템 환경 변수**:
   - `STABILITY_API_KEY` (선택: `AUDIO_LAB_STABILITY_MODE=live|simulation`)
   - `ELEVENLABS_API_KEY` (선택: `AUDIO_LAB_ELEVENLABS_MODE=live|simulation`)

### 2.3 듀얼 실행 모드 (Live vs Simulation)

- 공급자별로 **독립적으로 `Live` / `Simulation` 모드**를 전환할 수 있다.
- API 키가 미설정된 공급자는 자동으로 **Simulation 모드(크레딧 0 소모)**로 동작하며, `audio-codec.cjs`의 순수 JS 신시사이저가 탐험·건설·전투 BGM, 환경음, 게임 SFX의 실제 재생 가능한 **44.1kHz 스테레오 16-bit WAV**를 생성한다.
- 키를 입력하면 즉시 공식 REST API(`Live`)로 전환된다.

---

## 3. 웹 스튜디오 핵심 기능 (`audio-lab.{html,css,js}`)

1. **듀얼 생성 워크벤치**:
   - **Stable Audio 3.0 탭**: `BGM` / `환경음` × `탐험` / `건설` / `전투` 프리셋, `Text→Audio` / `Audio→Audio` / `Inpaint` 전환, BPM·조성·심리스 루프 프롬프트 빌더.
   - **ElevenLabs SFX 탭**: `탐험` / `건설` / `전투` / `UI` 게임 효과음 프리셋, 450자 카운터, `Auto` 또는 정밀 길이(`0.1~30s`), `1x~4x` 다중 베리에이션 일괄 생성, `PCM → RIFF WAV` 자동 래핑.
2. **브라우저 Web Audio API 파형 & 후처리 데크**:
   - Canvas 스테레오 파형 시각화 + 클릭 스크러빙 + 실시간 VU 미터.
   - **무음 자동 트림(`-42 dBFS`)**, **시작/끝 정밀 트림**, **Equal-Power 심리스 루프 크로스페이드**, **`-1 dBFS` 피크 노멀라이즈** 후 순수 JS로 **16-bit WAV 내보내기**.
3. **인게임 상황 전환 믹서 (`탐험 ↔ 건설 ↔ 전투 + SFX 패드 1~9`)**:
   - 상태 카드 클릭으로 각 상태의 BGM + 환경음 레이어를 부드럽게 크로스페이드(`0.3~4.0s`) 전환.
   - 키보드 `1`~`9` 또는 패드 클릭으로 ElevenLabs 효과음을 랜덤 피치(`±6%`)와 함께 즉시 중첩 트리거.
   - **`⚡ 기본 팩 일괄 생성`**: 탐험·건설·전투 BGM/환경음 6종 + 대표 SFX 3종을 한 번에 생성·배정해 즉시 시뮬레이션 가능(Live 모드에서는 실수 과금 방지 확인 창 표시).
4. **오디오 보관함 · 팩 JSON · Wire Inspector**:
   - 영구 로컬 캐시(`forge/Saved/AudioLab/assets/`), HTTP `Range(206)` 스트리밍, `/api/audio-lab/pack.json` 매니페스트, JS Web Audio / Godot GDScript 통합 스니펫, API 요청 Wire Inspector(키 마스킹).

---

## 4. REST API (`/api/audio-lab/*`) 및 보안 정책

| 메서드 | 경로 | 설명 |
|---|---|---|
| `GET` | `/api/audio-lab/status` | 공급자별 실행 모드(`live`/`simulation`), 마스킹된 키 상태, 활성 작업/에셋 수 |
| `GET` | `/api/audio-lab/presets` | 탐험·건설·전투 BGM/환경음 & 게임 SFX 프리셋 카탈로그 |
| `GET` | `/api/audio-lab/accounts` | Stability 크레딧 잔액 / ElevenLabs 구독 잔여 문자량 조회 |
| `POST` | `/api/audio-lab/config` | **로컬(127.0.0.1) 직접 접속 전용** API 키·모드 설정 (`X-Forwarded-For` 등 프록시 헤더 차단) |
| `POST` | `/api/audio-lab/uploads` | Stable Audio-to-Audio / Inpaint용 MP3/WAV 업로드(매직 바이트 검증, 최대 25MB) |
| `POST` | `/api/audio-lab/jobs` | 오디오 생성 작업 제출 (`202 Accepted` 비동기 또는 `?sync=1`) |
| `GET` | `/api/audio-lab/jobs/:id` | 작업 진행률·결과 에셋·Wire Trace 조회 (`POST .../cancel` 중단) |
| `GET` | `/api/audio-lab/assets` | 생성된 오디오 목록 조회 (필터 지원) |
| `GET` | `/api/audio-lab/assets/:id/audio` | 오디오 스트리밍 (`Accept-Ranges: bytes` / `206 Partial Content`, `?download=1`) |
| `PATCH` / `DELETE` | `/api/audio-lab/assets/:id` | 이름·즐겨찾기·믹서 슬롯 배정 변경 / 삭제 |
| `GET` | `/api/audio-lab/pack.json` | 믹서 슬롯 기반 게임 오디오 팩 매니페스트 내보내기 |

- **SSRF 방어**: 외부 API Base URL은 HTTPS만 허용하고 사설/루프백/메타데이터 IP를 차단한다(테스트용 `allowLoopbackMock` 명시 시 예외).
- **키 보호**: API 키는 서버 메모리 및 `0600` 로컬 파일에만 저장하며 모든 응답·로그에서 마스킹(`sk-ab••••1234`) 처리한다.
