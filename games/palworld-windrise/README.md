# 팰월드 웹 · 바람의 군도 (`palworld-windrise`)

- 버전: `v1.3.0` (Game & Resource Optimization · Remastered BGM Integration · PlayHub Live Deploy)
- 브랜치: `PlayHub-JavaGames-PalWorld`
- 분류: 싱글플레이 (`deployMode: singleplay`) / 아케이드 (`tags: arcade, singleplayer, adventure, survival`)
- 출처: Google Drive `Palworld` 아카이브 3종 (`palworld-windrise-archive.zip`, `palworld-windrise-update-20261207.zip`, `palworld-sfx-polish-20261207.zip`) → [`Archive/ARCHIVE_MANIFEST.md`](Archive/ARCHIVE_MANIFEST.md)
- 통합 방식: `native-sdk` (`playhub-bridge.js` + `/shared/sdk.js`)
- 요약: 3D 오픈 필드에서 300종 팰을 조우·포획하고 거점을 건설하며 알파 보스에 도전하는 싱글플레이 웹 어드벤처.

## v1.3.0 게임·리소스 최적화 및 최신 리마스터 BGM 통합
- **렌더링·GPU·CPU 최적화 (`Web/world.js`, `Web/models.js`, `Web/main.js`, `Web/studio-store.js`)**:
  - 원경 산맥 8개 단일 정적 메쉬 병합(`-7` 드로우콜), 크리스탈 광석 5분할 지오메트리 평탄화 병합(노드당 `6 → 2` 드로우콜), 공유 구/원기둥 세그먼트 최적화(`maxModelTriangles 20,976 → 12,638`), 팰 스피어 템플릿 캐싱
  - 지형·해양·포말·구름·초원 풀잎(품질별 `low/balanced/high` 동적 인스턴스 수 조절) 폴리곤 대폭 경량화
  - 34m 그림자 절두체 밖 야생 팰 그림자 컬링 + 28m 이상 대기 팰 애니메이션 LOD 스로틀링 + 78m 원거리 컬링 + 동적 그림자맵 해상도(`1024/2048`)
  - 미니맵 정적 섬 윤곽 오프스크린 캔버스 사전 렌더링(초당 25,000+ 삼각함수 연산 제거), `studio-store.js` 메모리 캐시(초당 1,500+ `localStorage`/`JSON.parse` 제거), `world.update()` 대기 스냅샷 캐시 및 제로-할당 카메라/투영 스크래치 벡터, DOM 더티 체크
  - PlayHub `sandbox allow-scripts` iframe 안전 스토리지(`safeStorage`) 적용
- **리소스·오디오 최적화 (`Web/audio.js`, `Web/assets/`, `game.manifest.json`)**:
  - Karplus-Strong 발현 현악(`createPluckBuffer`) 컨텍스트별 LRU 버퍼 캐시(최대 72개) 적용으로 BGM 재생 중 GC·CPU 부하 절감
  - 커버 이미지 `cover.png`(484.5KB) → `cover.webp`(73.7KB, `-85.1%`) 변환, 미사용 구형 포트레이트 정리 및 `provenance.json` 경량화로 배포 ZIP `2,415.4KB → 1,950.2KB` (`-19.3%`) 감축
- **본편 최신 리마스터 BGM 연동 (`Web/main.js`, `Web/game-data.js`)**:
  - 게임 시작 시 `sound-editor.html` / `⭐ 기본값으로 저장` 설정(3곡·16악기·2.9s 콘서트홀 리버브·5밴드 EQ)을 즉시 반영하고 첫 악구를 바로 재생하며, 크로스탭 `storage` 이벤트로 편집기 저장 시 실시간 동기화
  - 게임 내 설정 모달에 **BGM 리마스터 곡 선택**, **BGM 홀 잔향감 슬라이더**, 재생 중 악구 표시 및 **🔊 사운드 편집기** 바로가기 추가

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
  - 카메라 기준 3D 스테레오 패닝(`playAt`), 거리 감쇠(44m), 쿨다운/동시 보이스 캡(64), 해안 파도·바람 환경음 및 **멀티트랙 프로 사운드 디렉터 리마스터 BGM**(기존 3곡 100% 보존: `최신 젤다풍 BotW/TotK` · `바람의 군도 오케스트라 v3.0` · `바람의 군도 오리지널 v1/v2` + 낮 새소리/밤 귀뚜라미 토글, SFX 웨이브셰이퍼 분리 클린 오케스트라 버스, 전용 2.9s 스테레오 콘서트홀 리버브+프리딜레이+디퓨즈 호라이즌 에코+Mid/Side 스테레오 폭+3.1kHz 피로 완화 스무딩+벨벳 글루 컴프레서) + **7종 악기 레이어 스템 믹서 & 16종 실시간 악기 바꾸기**(멜로디 12종·타악 4종) + **5밴드 실시간 이퀄라이저** + **잔향감·공간 깊이·스테레오 폭·편안함 조절**
- **이펙트 (`Web/effects.js`)**:
  - 풀링된 동적 3D 임팩트 포인트 라이트(`impactLight`) 및 10속성 버스트 강화
  - 신규 연출 FX: `captureVortex`, `capturePulse`, `captureSuccess`, `summonBeam`, `levelUp`, `bossAura`, `dodgeStreak`, `workSpark`, `critSpark`

## 스튜디오 웹 도구 (`Web/`)
- **3D 팰 편집기** (`Web/pal-editor.html`): 300종 팰 로스터 검색·체형 패밀리·4채널 컬러 팔레트·10종 해부학 파츠·비율 슬라이더·능력치/속성/12종 작업 적성·스킬 FX+SFX 실시간 3D 편집, JSON 내보내기/가져오기 및 게임 실시간 반영(`?spawn=<id>`)
- **사운드 편집기 v3.0 · Acoustic Remaster** (`Web/sound-editor.html`): 전체 47종 리마스터 `PalSFX` 어쿠스틱 사운드보드, 실시간 파형·FFT 스펙트럼, 2D 스테레오 패닝·거리 감쇠 패드, 개별 큐 튜닝(항목별 `↺` 개별 초기화), 3단계 포획 흔들림·300종 팰 울음 미리듣기, 4레이어 어쿠스틱·폴리 커스텀 신스(Tone1 길이·Tone2 지연·LPF 컷오프·폴리 뱅크·Karplus-Strong 하프 + 레이어별 `↺`), 3곡 보존 멀티트랙 BGM·7스템 16악기 바꾸기·공간감/잔향·5밴드 EQ(항목별 `↺` 개별 리셋), **⭐ 기본값으로 저장**(사용자 기준점 저장 및 섹션별 개별 초기화 + 공장 기본값 복원), 팰월드 원작풍 연출 시퀀서, 44.1kHz 스테레오 `.wav` 내보내기 및 게임 실시간 연동

## 검증 명령
```bash
node games/palworld-windrise/Source/tests.mjs
node games/palworld-windrise/Source/tests-catalog.mjs
node games/palworld-windrise/Source/tests-integration.mjs
node games/palworld-windrise/Source/tests-integration.mjs --mobile
node games/palworld-windrise/Source/tests-polish.mjs
```
