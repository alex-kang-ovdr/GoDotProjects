# 팰월드 웹 · 바람의 군도 (`palworld-windrise`)

- 버전: `v1.2.0` (Visual · Staging · PalSFX Spatial Audio · VFX Polish)
- 브랜치: `PlayHub-JavaGames-PalWorld`
- 분류: 싱글플레이 (`deployMode: singleplay`) / 아케이드 (`tags: arcade, singleplayer, adventure, survival`)
- 출처: Google Drive `Palworld` 아카이브 3종 (`palworld-windrise-archive.zip`, `palworld-windrise-update-20261207.zip`, `palworld-sfx-polish-20261207.zip`) → [`Archive/ARCHIVE_MANIFEST.md`](Archive/ARCHIVE_MANIFEST.md)
- 통합 방식: `native-sdk` (`playhub-bridge.js` + `/shared/sdk.js`)
- 요약: 3D 오픈 필드에서 300종 팰을 조우·포획하고 거점을 건설하며 알파 보스에 도전하는 싱글플레이 웹 어드벤처.

## v1.2.0 원작 재현 폴리싱 내역
- **비주얼 & 대기 (`Web/world.js`)**:
  - 4단계 낮/노을/밤/새벽 대기 스카이 돔 셰이더(태양 코로나, 달, 밤하늘 반짝이는 별자리)
  - 220개 GPU 래핑 대기 파티클(낮 꽃가루 → 밤 에메랄드·골드 반딧불) 및 4줄기 바람 리본
  - 태양·달 방향 연동 해양 스페큘러 반사, 구름 색조 변화, 야간 유적·알파 성소 룬 발광 강화, 림 라이트
- **연출 & HUD (`Web/main.js`, `Web/index.html`, `Web/styles.css`)**:
  - 타이틀 시네마틱 카메라 오빗 및 포획 시 스피어 줌 포커스 연출
  - 팰월드 스타일 홀로그램 원형 포획률 링 + 팰 초상화 + 흔들림 2단계 인디케이터 + 포획 축하 배너
  - 알파 베비뇽 보스 전용 상단 HP 바 + 성소 룬 서클 + 최초 조우 배너 + 구역명 자동 전환
  - 활 100% 풀차지 골드 글로우, 상성 크리티컬(`!`) / 저항 플로팅 데미지, 팰박스 홀로그램 회전·비콘·모닥불 불티
- **사운드 (`Web/audio.js` — v3.0 Acoustic Remaster)**:
  - 레트로/8-bit 로우 오실레이터(Square파·무필터 Sawtooth·화이트 노이즈 비프) 완전 제거 및 전체 **47종** `PalSFX` 팰월드 원작풍 어쿠스틱·폴리·시네마틱 리마스터
  - 사전 합성 5종 유기적 노이즈 뱅크(Pink `-3dB/oct`, DC-차단 Brown `-6dB/oct`, Crackle 불티/플라즈마, Gravel 자갈/목편, Impulse 타격 여기자)
  - 물리 모달 공명(목재 벌목·강철 곡괭이 채광·팔디움 수정 파쇄·티타늄 글래스 팰 스피어), Karplus-Strong 어쿠스틱 하프/활 시위, 24dB/oct 2단 필터 오케스트라 스트링/브라스, 2중 포르만트+호흡 성도 모델링(300종 팰 체형·성격별 울음), 미나르트 물리 물방울
  - 스튜디오 마스터링 체인(아날로그 tanh 소프트 새추레이션 + 틸트 EQ + 컴프레서 + 소프트 리미터 + 초기 반사음/공기흡수 감쇠 스테레오 콘서트홀 리버브) 및 47종 전체 `OfflineAudioContext` PCM 검증(클리핑 0건, 47/47 스테레오 분리)
  - 카메라 기준 3D 스테레오 패닝(`playAt`), 거리 감쇠(44m), 쿨다운/동시 보이스 캡(64), 해안 파도·바람 환경음 및 **최신 젤다(BotW/TotK)풍 5장면 적응형 피아노·오케스트라 BGM**(`낮 초원`·`황금 노을`·`별빛 야간`·`하늘 섬/고대 유적`·`알파 보스전`) + **7종 악기별 레이어 스템 믹서**(펠트 피아노·쳄버 현악·목관 플루트·콘서트 하프·유리 공명·솔로 바이올린·타이코 ON/MUTE/SOLO/볼륨) + **5밴드 실시간 BGM 이퀄라이저**(80Hz·280Hz·1.0kHz·3.2kHz·9.0kHz 주파수 응답 그래프 및 프리셋, `OfflineAudioContext` 레이어 분리·EQ Δ13.6dB 검증 및 WAV 저장 지원)
- **이펙트 (`Web/effects.js`)**:
  - 풀링된 동적 3D 임팩트 포인트 라이트(`impactLight`) 및 10속성 버스트 강화
  - 신규 연출 FX: `captureVortex`, `capturePulse`, `captureSuccess`, `summonBeam`, `levelUp`, `bossAura`, `dodgeStreak`, `workSpark`, `critSpark`

## 스튜디오 웹 도구 (`Web/`)
- **3D 팰 편집기** (`Web/pal-editor.html`): 300종 팰 로스터 검색·체형 패밀리·4채널 컬러 팔레트·10종 해부학 파츠·비율 슬라이더·능력치/속성/12종 작업 적성·스킬 FX+SFX 실시간 3D 편집, JSON 내보내기/가져오기 및 게임 실시간 반영(`?spawn=<id>`)
- **사운드 편집기 v3.0 · Acoustic Remaster** (`Web/sound-editor.html`): 전체 47종 리마스터 `PalSFX` 어쿠스틱 사운드보드, 실시간 파형·FFT 스펙트럼, 2D 스테레오 패닝·거리 감쇠 패드, 개별 큐 튜닝(게인/피치/감쇠/HP·LP/리버브), 3단계 포획 흔들림·300종 팰 울음 미리듣기, 4레이어 어쿠스틱·폴리 커스텀 신스(LPF 컷오프·폴리 뱅크·Karplus-Strong 하프), 팰월드 원작풍 연출 시퀀서, 44.1kHz 스테레오 `.wav` 내보내기 및 게임 실시간 연동

## 검증 명령
```bash
node games/palworld-windrise/Source/tests.mjs
node games/palworld-windrise/Source/tests-catalog.mjs
node games/palworld-windrise/Source/tests-integration.mjs
node games/palworld-windrise/Source/tests-integration.mjs --mobile
node games/palworld-windrise/Source/tests-polish.mjs
```
