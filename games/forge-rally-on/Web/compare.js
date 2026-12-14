/* Side-by-Side Physics Comparison & Gameplay Port Compatibility Lab
 * Mode 1 (default): Gameplay Port Compatibility Mode — identical RallyOn game intent (start, target, ticks, spin, serve);
 *                   Left uses pure OVERDARE BallSimulator (ball_simulator.wasm) with ONLY game-side BallSimParams tuning
 *                   & black-box SimulationBall.simulate() bounce feedback (zero addon core modification).
 *                   Right uses 1:1 Legacy RallyOn singles.gd 9-iter Flight solver & hardcoded net/floor.
 * Mode 2:           Same Raw Input Mode — identical raw (speed, pitch, yaw, spin) diagnostics to inspect raw engine math.
 */
(function () {
  'use strict';

  const HZ = 60.0;
  const DT = 1.0 / HZ;
  const BALL_R = 0.033; // m (3.3 cm)
  const BALL_MASS = 0.058; // kg
  const COURT_LINE = 4.115;
  const COURT_BASE = 11.89;
  const COURT_SERVICE = 6.4;
  const KMH_TO_CMS = 100000.0 / 3600.0;
  const CMS_TO_KMH = 3600.0 / 100000.0;
  const RPM_TO_RAD = 0.1047197551;
  const RAD_TO_RPM = 9.54929659;

  const COLLIDER_GROUND = 1;
  const COLLIDER_NET_TAPE = 2;
  const COLLIDER_NET = 3;
  const COLLIDER_NET_POSTS = 4;

  const COLLIDER_NAMES = {
    [COLLIDER_GROUND]: 'CourtGround',
    [COLLIDER_NET_TAPE]: 'TennisNetTape',
    [COLLIDER_NET]: 'TennisNet',
    [COLLIDER_NET_POSTS]: 'TennisNetPosts',
  };

  // Calibrated RallyOn game-side BallSimParams tuning (matches examples/tennis/singles.gd & court.gd 1:1)
  const DEFAULT_TUNING = {
    dampCoeff: 0.048,
    dampMin: 0.38,
    dampMax: 0.98,
    dampingAngular: 0.45,
    magnusWeight: 0.00022,
    restitution: 0.86,
    friction: 0.22,
    rollingFriction: 0.10,
    gravity: 980.0,
    steps: 260,
    minSpinRpm: 95.49297,
    minSpeedKmh: 36.0,
    maxSpeedKmh: 220.0,
  };

  // Calibrated 3D Beveled TennisNetTape collider geometry (matches examples/tennis/court.gd 1:1)
  const NET_TAPE_CROWN_OFFSET = -0.048;
  const NET_TAPE_RIDGE_PITCH_RAD = (1.8 * Math.PI) / 180;
  const NET_TAPE_RIDGE_DEPTH = 0.14;
  const NET_TAPE_RIDGE_THICK = 0.010;
  const NET_TAPE_BOUNCE = 0.0;
  const NET_TAPE_FRICTION = 0.72;
  const NET_MESH_TOP_DROP = 0.095;

  // Mode 1: 50 RallyOn gameplay compatibility TCs across 9 categories (TC-01 ~ TC-50)
  // Includes dedicated Net-Cord Trickle-Over (rally WINNER) & Serve LET verification TCs
  const COMPAT_PRESETS = [
    // 1. 드라이브 (8)
    { id: 'tc01', tc: 'TC-01', cat: '드라이브', featured: true, name: '포핸드 기본 드라이브', desc: 'RallyOn 기본 포핸드 탑스핀 드라이브(70틱, +820 RPM). BallSimParams 튜닝 + 블랙박스 바운스 보정으로 레거시와 착지·타이밍·리턴 타점을 호환합니다.', serve: false, box: 1, intent: { startX: 0.8, startY: 1.15, startZ: 10.7, targetX: -2.5, targetZ: -9.15, ticks: 70, spinRpm: 820 }, cam: 'side' },
    { id: 'tc02', tc: 'TC-02', cat: '드라이브', featured: true, name: '파워샷 (풀차지)', desc: '풀차지 고속 포핸드(62틱, +820 RPM). 속도 비례 선형 감쇠 튜닝으로 고속 탄도와 리턴 타점 리듬을 호환합니다.', serve: false, box: 1, intent: { startX: 0.0, startY: 1.15, startZ: 10.3, targetX: -2.54, targetZ: -8.95, ticks: 62, spinRpm: 820 }, cam: 'side' },
    { id: 'tc03', tc: 'TC-03', cat: '드라이브', name: '포핸드 크로스 코트', desc: '우측 코트에서 반대편 대각선으로 강하게 넘기는 크로스 드라이브(68틱).', serve: false, box: 1, intent: { startX: 2.6, startY: 1.12, startZ: 10.8, targetX: -3.1, targetZ: -8.4, ticks: 68, spinRpm: 820 }, cam: 'court3d' },
    { id: 'tc04', tc: 'TC-04', cat: '드라이브', name: '포핸드 다운더라인', desc: '우측 사이드라인을 따라 깊게 찌르는 직선 드라이브(66틱).', serve: false, box: 1, intent: { startX: 3.1, startY: 1.15, startZ: 11.2, targetX: 3.3, targetZ: -10.2, ticks: 66, spinRpm: 820 }, cam: 'court3d' },
    { id: 'tc05', tc: 'TC-05', cat: '드라이브', name: '백핸드 크로스 드라이브', desc: '좌측 백핸드 대각선 리턴 드라이브(72틱).', serve: false, box: 1, intent: { startX: -2.5, startY: 1.08, startZ: 10.6, targetX: 2.9, targetZ: -8.8, ticks: 72, spinRpm: 820 }, cam: 'court3d' },
    { id: 'tc06', tc: 'TC-06', cat: '드라이브', name: '소프트 랠리 드라이브', desc: '저파워 안전 랠리 드라이브(84틱, +620 RPM).', serve: false, box: 1, intent: { startX: 0.4, startY: 1.10, startZ: 10.5, targetX: -1.0, targetZ: -8.2, ticks: 84, spinRpm: 620 }, cam: 'side' },
    { id: 'tc07', tc: 'TC-07', cat: '드라이브', name: '헤비 탑스핀 딥 샷', desc: '고회전 탑스핀(+1350 RPM) 깊은 베이스라인 드라이브(74틱).', serve: false, box: 1, intent: { startX: 1.2, startY: 1.15, startZ: 11.4, targetX: -2.2, targetZ: -10.4, ticks: 74, spinRpm: 1350 }, cam: 'side' },
    { id: 'tc08', tc: 'TC-08', cat: '드라이브', name: '플랫 라이징 드라이브', desc: '전진 타점 고속 저회전 드라이브(58틱, +180 RPM).', serve: false, box: 1, intent: { startX: -0.6, startY: 1.20, startZ: 9.2, targetX: 2.4, targetZ: -9.6, ticks: 58, spinRpm: 180 }, cam: 'side' },

    // 2. 슬라이스 (6)
    { id: 'tc09', tc: 'TC-09', cat: '슬라이스', featured: true, name: '백핸드 기본 슬라이스', desc: '백핸드 백스핀 슬라이스(82틱, -650 RPM). 목표 착지·82틱 타이밍·리턴 타점을 정확히 호환합니다.', serve: false, box: 1, intent: { startX: -1.2, startY: 1.05, startZ: 10.6, targetX: 2.2, targetZ: -8.8, ticks: 82, spinRpm: -650 }, cam: 'court3d' },
    { id: 'tc10', tc: 'TC-10', cat: '슬라이스', name: '포핸드 수비 슬라이스', desc: '코너 수비 상황 포핸드 백스핀 슬라이스(88틱, -650 RPM).', serve: false, box: 1, intent: { startX: 2.8, startY: 0.98, startZ: 11.3, targetX: -1.8, targetZ: -9.5, ticks: 88, spinRpm: -650 }, cam: 'side' },
    { id: 'tc11', tc: 'TC-11', cat: '슬라이스', name: '딥 플로팅 슬라이스', desc: '긴 체공시간(92틱) 베이스라인 깊은 백스핀 슬라이스(-750 RPM).', serve: false, box: 1, intent: { startX: -0.8, startY: 1.02, startZ: 11.1, targetX: 0.9, targetZ: -10.6, ticks: 92, spinRpm: -750 }, cam: 'side' },
    { id: 'tc12', tc: 'TC-12', cat: '슬라이스', name: '어프로치 미드 슬라이스', desc: '미드코트 전진 어프로치 슬라이스(74틱, -650 RPM).', serve: false, box: 1, intent: { startX: -1.4, startY: 1.00, startZ: 6.4, targetX: 2.8, targetZ: -9.2, ticks: 74, spinRpm: -650 }, cam: 'side' },
    { id: 'tc13', tc: 'TC-13', cat: '슬라이스', name: '헤비 백스핀 스키드', desc: '강한 백스핀(-1150 RPM) 스키드 슬라이스(80틱).', serve: false, box: 1, intent: { startX: -2.2, startY: 1.06, startZ: 10.2, targetX: 1.6, targetZ: -8.0, ticks: 80, spinRpm: -1150 }, cam: 'side' },
    { id: 'tc14', tc: 'TC-14', cat: '슬라이스', name: '쇼트 드롭 슬라이스', desc: '네트 바로 너머 서비스 박스 앞에 떨어지는 드롭 샷(72틱, -850 RPM).', serve: false, box: 1, intent: { startX: 1.0, startY: 0.95, startZ: 7.4, targetX: -2.0, targetZ: -4.2, ticks: 72, spinRpm: -850 }, cam: 'side' },

    // 3. 서브 (8)
    { id: 'tc15', tc: 'TC-15', cat: '서브', featured: true, name: '듀스 퍼스트 서브 (IN)', desc: '듀스 코트 퍼스트 서브(50틱, +180 RPM, 타점 2.66m). 서브 박스 안착 및 리시브 타점 호환 검증.', serve: true, box: 1, intent: { startX: 1.5, startY: 2.66, startZ: 11.9, targetX: -2.1, targetZ: -5.4, ticks: 50, spinRpm: 180 }, cam: 'court3d' },
    { id: 'tc16', tc: 'TC-16', cat: '서브', name: '듀스 T존 에이스 서브', desc: '센터 T라인 고속 퍼스트 서브(46틱, 듀스 박스 IN).', serve: true, box: 1, intent: { startX: 1.3, startY: 2.68, startZ: 11.9, targetX: -0.45, targetZ: -5.6, ticks: 46, spinRpm: 180 }, cam: 'court3d' },
    { id: 'tc17', tc: 'TC-17', cat: '서브', name: '듀스 와이드 서브', desc: '듀스 박스 외곽으로 크게 꺾는 와이드 서브(54틱, IN).', serve: true, box: 1, intent: { startX: 1.6, startY: 2.64, startZ: 11.9, targetX: -3.5, targetZ: -4.8, ticks: 54, spinRpm: 260 }, cam: 'top' },
    { id: 'tc18', tc: 'TC-18', cat: '서브', name: '애드 코트 퍼스트 서브', desc: '애드 코트(box=-1) 대각선 퍼스트 서브(50틱, IN).', serve: true, box: -1, intent: { startX: -1.8, startY: 2.66, startZ: 11.9, targetX: 2.2, targetZ: -5.3, ticks: 50, spinRpm: 180 }, cam: 'court3d' },
    { id: 'tc19', tc: 'TC-19', cat: '서브', name: '애드 T존 고속 서브', desc: '애드 코트 센터 T라인 고속 서브(46틱, IN).', serve: true, box: -1, intent: { startX: -1.4, startY: 2.68, startZ: 11.9, targetX: 0.45, targetZ: -5.7, ticks: 46, spinRpm: 180 }, cam: 'side' },
    { id: 'tc20', tc: 'TC-20', cat: '서브', name: '세컨드 스핀 서브 (안전)', desc: '회전을 높인 세컨드 서브(60틱, +450 RPM, IN).', serve: true, box: 1, intent: { startX: 1.5, startY: 2.62, startZ: 12.0, targetX: -1.9, targetZ: -4.9, ticks: 60, spinRpm: 450 }, cam: 'side' },
    { id: 'tc21', tc: 'TC-21', cat: '서브', name: '서브 폴트 · 반대박스 (checks)', desc: 'checks.gd 공식 서브 구역 검증 샷(잘못된 서비스 박스 X=+2.0m → OUT).', serve: true, box: 1, intent: { startX: 1.5, startY: 2.6, startZ: 12.5, targetX: 2.0, targetZ: -5.6, ticks: 58, spinRpm: 120 }, cam: 'top' },
    { id: 'tc22', tc: 'TC-22', cat: '서브', name: '서브 폴트 · 서비스라인 롱', desc: '서비스 라인(6.4m)을 넘어 Z=-7.1m에 떨어지는 롱 폴트(OUT).', serve: true, box: 1, intent: { startX: 1.5, startY: 2.66, startZ: 11.9, targetX: -2.0, targetZ: -7.1, ticks: 54, spinRpm: 180 }, cam: 'side' },

    // 4. 로브 (5)
    { id: 'tc23', tc: 'TC-23', cat: '로브', featured: true, name: '센터 하이 로브', desc: '수비 고각 로브(126틱, +820 RPM). 정점 ~5.85m, 베이스라인 안착 오차 <1cm 호환 검증.', serve: false, box: 1, intent: { startX: 0.2, startY: 1.1, startZ: 10.5, targetX: -1.2, targetZ: -9.2, ticks: 126, spinRpm: 820 }, cam: 'side' },
    { id: 'tc24', tc: 'TC-24', cat: '로브', name: '크로스 오펜시브 로브', desc: '공격형 대각선 딥 로브(118틱, +820 RPM).', serve: false, box: 1, intent: { startX: 2.4, startY: 1.05, startZ: 10.2, targetX: -2.8, targetZ: -10.4, ticks: 118, spinRpm: 820 }, cam: 'court3d' },
    { id: 'tc25', tc: 'TC-25', cat: '로브', name: '수비 문볼 로브 (134틱)', desc: '초고각 문볼 로브(134틱, 정점 >6.5m).', serve: false, box: 1, intent: { startX: -2.8, startY: 0.95, startZ: 11.6, targetX: 1.4, targetZ: -9.8, ticks: 134, spinRpm: 700 }, cam: 'side' },
    { id: 'tc26', tc: 'TC-26', cat: '로브', name: '백스핀 수비 로브', desc: '역회전(-450 RPM)을 건 수비형 로브(122틱).', serve: false, box: 1, intent: { startX: 1.8, startY: 1.00, startZ: 11.0, targetX: -0.8, targetZ: -9.6, ticks: 122, spinRpm: -450 }, cam: 'side' },
    { id: 'tc27', tc: 'TC-27', cat: '로브', name: '베이스라인 코너 로브', desc: '상대 코너(3.3, -10.9)를 노리는 정밀 로브(126틱).', serve: false, box: 1, intent: { startX: -1.6, startY: 1.12, startZ: 10.8, targetX: 3.3, targetZ: -10.9, ticks: 126, spinRpm: 820 }, cam: 'court3d' },

    // 5. 스매시 (5)
    { id: 'tc28', tc: 'TC-28', cat: '스매시', featured: true, name: '오버헤드 스매시 기본', desc: '높은 타점(2.65m)에서 내리꽂는 스매시(42틱). 정확한 42틱 착지 및 바운스 높이 호환 검증.', serve: false, box: 1, intent: { startX: 0.5, startY: 2.65, startZ: 4.5, targetX: -2.8, targetZ: -9.5, ticks: 42, spinRpm: 820 }, cam: 'side' },
    { id: 'tc29', tc: 'TC-29', cat: '스매시', name: '샤프 크로스 스매시', desc: '네트 근처 급각도 대각선 스매시(40틱).', serve: false, box: 1, intent: { startX: 1.6, startY: 2.70, startZ: 3.6, targetX: -3.5, targetZ: -6.8, ticks: 40, spinRpm: 600 }, cam: 'court3d' },
    { id: 'tc30', tc: 'TC-30', cat: '스매시', name: '딥 코트 스매시', desc: '서비스라인 뒤 깊은 위치에서 치는 스매시(48틱).', serve: false, box: 1, intent: { startX: -0.8, startY: 2.62, startZ: 6.2, targetX: 2.6, targetZ: -10.2, ticks: 48, spinRpm: 820 }, cam: 'side' },
    { id: 'tc31', tc: 'TC-31', cat: '스매시', name: '네트 앞 풋어웨이 스매시', desc: '네트 2.4m 전방 초근접 결정타 스매시(34틱).', serve: false, box: 1, intent: { startX: 0.2, startY: 2.75, startZ: 2.4, targetX: 2.9, targetZ: -6.2, ticks: 34, spinRpm: 500 }, cam: 'side' },
    { id: 'tc32', tc: 'TC-32', cat: '스매시', name: '네트 발리 펀치', desc: '네트 전방 3.4m 언더스핀(-250 RPM) 펀치 발리(44틱).', serve: false, box: 1, intent: { startX: 1.0, startY: 1.65, startZ: 3.4, targetX: -2.6, targetZ: -8.2, ticks: 44, spinRpm: -250 }, cam: 'side' },

    // 6. 네트 충돌 (4)
    { id: 'tc33', tc: 'TC-33', cat: '네트', featured: true, name: '네트 정면 충돌 (checks)', desc: 'checks.gd 공식 네트 충돌 검증 샷(높이 0.43m, 30틱). 실제 3D OBB TennisNet 콜라이더로 NET 판정.', serve: false, box: 1, intent: { startX: 0.0, startY: 0.43, startZ: 11.0, targetX: 0.0, targetZ: -11.0, ticks: 30, spinRpm: 200 }, cam: 'net' },
    { id: 'tc34', tc: 'TC-34', cat: '네트', name: '저고도 플랫 네트 걸림', desc: '낮은 타점(0.50m) 고속 플랫 샷의 네트 하단 충돌(NET).', serve: false, box: 1, intent: { startX: 1.2, startY: 0.50, startZ: 10.6, targetX: -1.2, targetZ: -10.0, ticks: 34, spinRpm: 300 }, cam: 'net' },
    { id: 'tc35', tc: 'TC-35', cat: '네트', name: '와이드 경사 네트 충돌', desc: '포스트 쪽 높아지는 경사 네트 구간(X=3.5m) 충돌 검증(NET).', serve: false, box: 1, intent: { startX: 3.5, startY: 0.56, startZ: 10.4, targetX: 3.4, targetZ: -9.8, ticks: 36, spinRpm: 250 }, cam: 'net' },
    { id: 'tc36', tc: 'TC-36', cat: '네트', name: '근거리 하단 네트 충돌', desc: '전위(Z=4.8m) 낮은 발리의 네트 충돌 검증(NET).', serve: false, box: 1, intent: { startX: -0.6, startY: 0.45, startZ: 4.8, targetX: 0.6, targetZ: -6.0, ticks: 26, spinRpm: 200 }, cam: 'net' },

    // 7. 네트 상단/렛 — 베벨 3D TennisNetTape 걸려서 살짝 넘어감 + 서브 LET (6)
    { id: 'tc37', tc: 'TC-37', cat: '네트 상단/렛', featured: true, name: '네트 상단 넘김 · 센터 랠리', desc: '네트 중앙 상단(y≈0.903m)을 스쳐 감속·소폭 상승(vy≈1.08m/s) 후 상대 코트로 떨어지는 네트 코드 드롭(WINNER, 착지 Δ≈15cm, Δ0틱).', serve: false, box: 1, intent: { startX: 0.0, startY: 0.85, startZ: 5.5, targetX: 0.0, targetZ: -4.5, ticks: 39, spinRpm: 240 }, cam: 'net' },
    { id: 'tc38', tc: 'TC-38', cat: '네트 상단/렛', name: '네트 상단 넘김 · 베이스라인 강타', desc: '베이스라인(Z=9.5m) 저고도 강타가 네트 상단 테이프에 걸려 살짝 넘어가며 상대 코트(-7.1m)에 안착(WINNER).', serve: false, box: 1, intent: { startX: 0.0, startY: 1.05, startZ: 9.5, targetX: 0.0, targetZ: -4.5, ticks: 43, spinRpm: 240 }, cam: 'net' },
    { id: 'tc39', tc: 'TC-39', cat: '네트 상단/렛', name: '네트 상단 넘김 · 와이드 경사 테이프', desc: '외곽 포스트 방향으로 높아지는 경사 테이프(X≈2.9m, 높이 0.985m)에 걸려 넘어가는 다운더라인 샷(WINNER, Δ0틱).', serve: false, box: 1, intent: { startX: 3.0, startY: 0.95, startZ: 8.0, targetX: 2.8, targetZ: -5.0, ticks: 43, spinRpm: 260 }, cam: 'net' },
    { id: 'tc40', tc: 'TC-40', cat: '네트 상단/렛', name: '네트 상단 넘김 · 크로스 코트', desc: '대각선 크로스 궤적으로 네트 테이프를 스친 뒤 상대 서비스라인 부근에 떨어지는 랠리(WINNER).', serve: false, box: 1, intent: { startX: 2.2, startY: 1.05, startZ: 5.5, targetX: -2.2, targetZ: -5.0, ticks: 35, spinRpm: 260 }, cam: 'net' },
    { id: 'tc41', tc: 'TC-41', cat: '네트 상단/렛', featured: true, name: '듀스 서브 네트 상단 렛 (LET)', desc: '타점 2.60m 듀스 퍼스트 서브가 3D 베벨 TennisNetTape를 스쳐 서비스 박스(-6.16m) 안으로 안착 → 양쪽 모두 LET 판정(Δ6cm).', serve: true, box: 1, intent: { startX: 1.5, startY: 2.60, startZ: 11.9, targetX: -1.8, targetZ: -2.55, ticks: 46, spinRpm: 180 }, cam: 'net' },
    { id: 'tc42', tc: 'TC-42', cat: '네트 상단/렛', name: '애드 서브 네트 상단 렛 (LET)', desc: '타점 2.64m 애드(box=-1) 퍼스트 서브가 네트 상단 테이프에 걸린 뒤 애드 서비스 박스(-6.09m) 안착 → 양쪽 모두 LET 판정(Δ6cm).', serve: true, box: -1, intent: { startX: -1.8, startY: 2.64, startZ: 11.9, targetX: 1.9, targetZ: -2.50, ticks: 46, spinRpm: 180 }, cam: 'net' },

    // 8. 라인·아웃 경계 (4)
    { id: 'tc43', tc: 'TC-43', cat: '라인/아웃', featured: true, name: '좌측 사이드 아웃', desc: '단식 사이드라인(4.115m) 바깥 X=-4.6m 아웃 판정 검증(OUT).', serve: false, box: 1, intent: { startX: 1.0, startY: 1.15, startZ: 10.5, targetX: -4.6, targetZ: -8.5, ticks: 72, spinRpm: 820 }, cam: 'top' },
    { id: 'tc44', tc: 'TC-44', cat: '라인/아웃', name: '우측 사이드 아웃', desc: '우측 사이드라인 바깥 X=+4.55m 아웃 판정 검증(OUT).', serve: false, box: 1, intent: { startX: -1.2, startY: 1.12, startZ: 10.8, targetX: 4.55, targetZ: -9.2, ticks: 74, spinRpm: 820 }, cam: 'top' },
    { id: 'tc45', tc: 'TC-45', cat: '라인/아웃', name: '베이스라인 롱 아웃', desc: '베이스라인(11.89m) 뒤 Z=-12.55m 롱 아웃 검증(OUT).', serve: false, box: 1, intent: { startX: 0.3, startY: 1.18, startZ: 10.4, targetX: -1.5, targetZ: -12.55, ticks: 76, spinRpm: 820 }, cam: 'side' },
    { id: 'tc46', tc: 'TC-46', cat: '라인/아웃', name: '코너 라인 안쪽 페인트 (IN)', desc: '사이드·베이스라인 경계 바로 안쪽(3.85, -11.45) 정밀 IN 판정 검증.', serve: false, box: 1, intent: { startX: -0.8, startY: 1.15, startZ: 10.6, targetX: 3.85, targetZ: -11.45, ticks: 74, spinRpm: 820 }, cam: 'top' },

    // 9. CPU 양방향 대칭 (4)
    { id: 'tc47', tc: 'TC-47', cat: 'CPU 양방향', featured: true, name: 'CPU 포핸드 리턴 드라이브', desc: 'CPU 진영(Z=-10.7m) → 플레이어 코트(Z=+9.0m) 양방향 대칭 랠리 검증.', serve: false, box: 1, intent: { startX: -1.5, startY: 1.15, startZ: -10.7, targetX: 2.0, targetZ: 9.0, ticks: 74, spinRpm: 820 }, cam: 'side' },
    { id: 'tc48', tc: 'TC-48', cat: 'CPU 양방향', name: 'CPU 백핸드 슬라이스', desc: 'CPU 진영 백핸드 슬라이스(-650 RPM, 82틱) 대칭 검증.', serve: false, box: 1, intent: { startX: 2.0, startY: 1.04, startZ: -10.5, targetX: -2.4, targetZ: 8.6, ticks: 82, spinRpm: -650 }, cam: 'court3d' },
    { id: 'tc49', tc: 'TC-49', cat: 'CPU 양방향', name: 'CPU 듀스 퍼스트 서브 (IN)', desc: 'CPU 진영(-11.9m) 듀스 서브 박스(+5.3m) 대칭 서브 검증.', serve: true, box: 1, intent: { startX: -1.5, startY: 2.66, startZ: -11.9, targetX: 2.1, targetZ: 5.3, ticks: 50, spinRpm: 180 }, cam: 'court3d' },
    { id: 'tc50', tc: 'TC-50', cat: 'CPU 양방향', name: 'CPU 네트 상단 걸림 역방향 넘김', desc: 'CPU 진영(-5.5m) → 플레이어 코트(+4.5m) 대칭 반대면 베벨 테이프 넘김 검증(WINNER, Δ0틱).', serve: false, box: 1, intent: { startX: 0.0, startY: 0.85, startZ: -5.5, targetX: 0.0, targetZ: 4.5, ticks: 39, spinRpm: 240 }, cam: 'net' },
  ];

  // Mode 2: 7 Raw engine diagnostics (identical raw speed/pitch/yaw/spin to expose raw equation differences)
  const RAW_PRESETS = [
    { id: 'raw_topspin', tc: 'RAW-01', cat: '드라이브', featured: true, name: 'Raw 탑스핀 드라이브', desc: '동일 Raw 발사(84 km/h, 10.5°, 1800 RPM 탑스핀). 튜닝 보정 없이 동일 속도로 쏘면 선형 감쇠 vs 2차 항력, 정식 ω×v vs 레거시 rpm×drag 수식 차이가 그대로 드러납니다.', serve: false, box: 1, launch: { startX: 0.0, startY: 1.15, startZ: 11.0, speedKmh: 84, pitchDeg: 10.5, yawDeg: 0.0, spinRpm: 1800, spinType: 'topspin' }, cam: 'side' },
    { id: 'raw_backspin', tc: 'RAW-02', cat: '슬라이스', featured: true, name: 'Raw 백스핀 슬라이스', desc: '동일 Raw 발사(78 km/h, 11°, 1400 RPM 백스핀). BallSimulator는 부양(WINNER)하지만 레거시는 반대 방향 수직 마그누스로 네트에 걸립니다(NET).', serve: false, box: 1, launch: { startX: -1.4, startY: 1.05, startZ: 10.5, speedKmh: 78, pitchDeg: 11.0, yawDeg: -5.5, spinRpm: 1400, spinType: 'backspin' }, cam: 'side' },
    { id: 'raw_serve', tc: 'RAW-03', cat: '서브', featured: true, name: 'Raw 고속 서브 (165km/h)', desc: '동일 Raw 고속 서브(165 km/h). 레거시의 2차 항력(-0.045·v²)이 고속 구간에서 과도한 급감속을 유발하는 현상을 직접 확인합니다.', serve: true, box: 1, launch: { startX: 1.5, startY: 2.66, startZ: 12.2, speedKmh: 165, pitchDeg: -4.5, yawDeg: 9.0, spinRpm: 300, spinType: 'topspin' }, cam: 'side' },
    { id: 'raw_sidespin', tc: 'RAW-04', cat: '커브', featured: true, name: 'Raw 사이드스핀 커브', desc: '동일 Raw 사이드스핀(92 km/h, 2000 RPM). 공중 횡커브 방향과 바운스 훅 차이를 확인합니다.', serve: false, box: 1, launch: { startX: 2.6, startY: 1.15, startZ: 10.8, speedKmh: 92, pitchDeg: 10.5, yawDeg: 6.0, spinRpm: 2000, spinType: 'sidespin_l' }, cam: 'court3d' },
    { id: 'raw_lob', tc: 'RAW-05', cat: '로브', featured: true, name: 'Raw 하이 로브', desc: '동일 Raw 고각 로브(58 km/h, 46°). 장시간 체공 구간의 정점과 착지 거리 차이를 대조합니다.', serve: false, box: 1, launch: { startX: 0.0, startY: 1.10, startZ: 10.2, speedKmh: 58, pitchDeg: 46.0, yawDeg: 0.0, spinRpm: 600, spinType: 'topspin' }, cam: 'side' },
    { id: 'raw_net', tc: 'RAW-06', cat: '네트', featured: true, name: 'Raw 네트 충돌', desc: '동일 Raw 저고도 네트 샷(88 km/h, 4.3°). 실제 3D OBB 네트 콜라이더 반발 vs 레거시 하드코딩 네트 정지를 비교합니다.', serve: false, box: 1, launch: { startX: 0.0, startY: 0.72, startZ: 10.5, speedKmh: 88, pitchDeg: 4.3, yawDeg: 0.0, spinRpm: 500, spinType: 'topspin' }, cam: 'net' },
    { id: 'raw_rolling', tc: 'RAW-07', cat: '구름/슬립', featured: true, name: 'Raw 저속 구름 · 슬립', desc: '동일 Raw 저속 드롭(22 km/h). BallSimulator의 구름 마찰(Crr)·정지 슬립 vs 레거시 2바운스 강제 종료 차이를 확인합니다.', serve: false, box: 1, launch: { startX: 0.0, startY: 0.55, startZ: 6.0, speedKmh: 22, pitchDeg: 5.0, yawDeg: 0.0, spinRpm: 200, spinType: 'topspin' }, cam: 'side' },
  ];

  const state = {
    wasmReady: false,
    mode: 'compat', // 'compat' | 'raw'
    presetId: COMPAT_PRESETS[0].id,
    solverMode: 0, // 0 = ApplyFrictionSolver, 1 = ApplyParticleFrictionSolver
    serve: false,
    box: 1,
    intent: { ...COMPAT_PRESETS[0].intent },
    launch: { ...RAW_PRESETS[0].launch },
    tuning: { ...DEFAULT_TUNING },
    bsResult: null,
    legResult: null,
    metrics: null,
    batchResults: [],
    batchStats: null,
    origStats: null,
    activeCategory: 'ALL',
    onlyFailed: false,
    playing: true,
    rate: 0.5,
    playhead: 0,
    showGhost: true,
    showNormals: true,
    cameraPreset: 'side',
    cam: { yaw: 0.0, pitch: 0.10, dist: 27.0, target: [0, 1.35, 0.5] },
    dragging: false,
    dragStart: null,
    lastFrameTs: 0,
  };

  const el = (id) => document.getElementById(id);

  function v3(x, y, z) { return { x, y, z }; }
  function v3Add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }; }
  function v3Sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function v3Scale(a, s) { return { x: a.x * s, y: a.y * s, z: a.z * s }; }
  function v3Len(a) { return Math.hypot(a.x, a.y, a.z); }
  function v3Norm(a) { const l = v3Len(a); return l > 1e-8 ? v3Scale(a, 1 / l) : v3(0, 0, -1); }
  function v3Dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function v3Cross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x,
    };
  }
  function v3Dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }

  function spinAxisLocal(spinType) {
    switch (spinType) {
      case 'topspin': return v3(-1, 0, 0);
      case 'backspin': return v3(1, 0, 0);
      case 'sidespin_l': return v3(0, 1, 0);
      case 'sidespin_r': return v3(0, -1, 0);
      default: return v3(0, 0, 0);
    }
  }

  function rawLaunchVectors(launch) {
    const yawRad = (launch.yawDeg * Math.PI) / 180;
    const pitchRad = (launch.pitchDeg * Math.PI) / 180;
    const cp = Math.cos(pitchRad), sp = Math.sin(pitchRad);
    const sy = Math.sin(yawRad), cy = Math.cos(yawRad);
    const dir = v3Norm(v3(-sy * cp, sp, -cy * cp));
    const speedMps = launch.speedKmh / 3.6;
    const vel = v3Scale(dir, speedMps);
    const start = v3(launch.startX, launch.startY, launch.startZ);
    const localAxis = spinAxisLocal(launch.spinType);
    const c = Math.cos(yawRad), s = Math.sin(yawRad);
    const axisWs = v3Norm(v3(
      localAxis.x * c + localAxis.z * s,
      localAxis.y,
      -localAxis.x * s + localAxis.z * c
    ));
    const spinRpm = launch.spinType === 'flat' ? 0 : launch.spinRpm;
    return { start, dir, vel, speedMps, localAxis, axisWs, spinRpm };
  }

  // Register exact RallyOn 3D StaticBody3D colliders into pure BallSimulatorWasm (1:1 match with court.gd)
  function syncCourtCollidersToWasm(groundBounce, groundFriction) {
    const W = window.BallSimulatorWasm;
    if (!W || !W.ready) return;
    W.resetWorld();
    W.addPlane(COLLIDER_GROUND, 0, 1, 0, 0, 0, 0, 1, 0, true, groundBounce, groundFriction);
    const cp = Math.cos(NET_TAPE_RIDGE_PITCH_RAD);
    const sp = Math.sin(NET_TAPE_RIDGE_PITCH_RAD);
    const netH = 1.04;
    const netCenterY = (0.992 - NET_MESH_TOP_DROP) - netH * 0.5;
    for (const signX of [-1, 1]) {
      const rz = 0.02465 * signX;
      const cz = Math.cos(rz), sz = Math.sin(rz);
      // Symmetric 1.8 deg beveled 3D TennisNetTape strips (low bounce, high friction -> genuine trickle-over & LET)
      for (const faceZ of [-1, 1]) {
        const ax = [cz, sz, 0];
        const ay = [-sz * cp, cz * cp, faceZ * sp];
        const az = [sz * faceZ * sp, -cz * faceZ * sp, cp];
        const zCenter = faceZ * (NET_TAPE_RIDGE_DEPTH * 0.5 * cp);
        const yCenter = (0.992 + NET_TAPE_CROWN_OFFSET) - (NET_TAPE_RIDGE_DEPTH * 0.5 * sp) - (NET_TAPE_RIDGE_THICK * 0.5 * cp);
        W.addBox(
          COLLIDER_NET_TAPE, 0, 1,
          signX * 3.16, yCenter, zCenter,
          ax[0], ax[1], ax[2], ay[0], ay[1], ay[2], az[0], az[1], az[2],
          6.33 * 0.5, NET_TAPE_RIDGE_THICK * 0.5, NET_TAPE_RIDGE_DEPTH * 0.5,
          true, NET_TAPE_BOUNCE, NET_TAPE_FRICTION
        );
      }
      W.addBox(
        COLLIDER_NET, 0, 1,
        signX * 3.16, netCenterY, 0.0,
        cz, sz, 0, -sz, cz, 0, 0, 0, 1,
        6.33 * 0.5, netH * 0.5, 0.022,
        true, 0.12, 0.70
      );
      W.addBox(
        COLLIDER_NET_POSTS, 0, 1,
        6.325 * signX, 0.55, 0.0,
        1, 0, 0, 0, 1, 0, 0, 0, 1,
        0.105 * 0.5, 1.12 * 0.5, 0.105 * 0.5,
        true, 0.55, 0.35
      );
    }
  }

  function isInsideCourt(p, direction, serve, box = 1) {
    if (p.z * direction <= 0 || Math.abs(p.x) > COURT_LINE + 2 * BALL_R) return false;
    if (serve) return Math.abs(p.z) <= COURT_SERVICE + 2 * BALL_R && p.x * direction * box >= -2 * BALL_R;
    return Math.abs(p.z) <= COURT_BASE + 2 * BALL_R;
  }

  function applyWasmConfig(tuning, solverMode, dampLinear) {
    const W = window.BallSimulatorWasm;
    syncCourtCollidersToWasm(tuning.restitution, tuning.friction);
    const minSpeedCms = tuning.minSpeedKmh * KMH_TO_CMS;
    const maxSpeedCms = Math.max(tuning.maxSpeedKmh * KMH_TO_CMS, minSpeedCms + 0.01);
    const cfg = [
      1.0,
      tuning.magnusWeight,
      tuning.minSpinRpm * RPM_TO_RAD,
      minSpeedCms,
      maxSpeedCms,
      dampLinear,
      tuning.dampingAngular,
      tuning.rollingFriction,
      0.02, 0.02, 0.9,
      tuning.restitution,
      tuning.friction,
      1.0, 1.0, 1.0,
      0.95, 0.99, 1000.0,
      solverMode === 1 ? 1.0 : 0.0,
      0.0, 2.5, 0.01, 0.5, 1.0, 0.3, 10.0, 5.0,
      Math.cos((15 * Math.PI) / 180),
      1.0, 1.0, 1.2, 1.0, 30.0, 0.1,
      1.909859 * RPM_TO_RAD, 10000.0, 1800.0,
      tuning.gravity, 0.0, 200.0, 200.0, 1000.0,
      0xffffffff,
    ];
    W.applyConfigJson(JSON.stringify(cfg));
  }

  function runWasmOnce(start, dir, speedKmh, spinAxisLocalVec, spinRpm, steps) {
    const W = window.BallSimulatorWasm;
    const simParams = [
      BALL_MASS,
      BALL_R * 100.0,
      start.x, start.y, start.z,
      0, 0, 0, 1,
      dir.x, dir.y, dir.z,
      speedKmh * KMH_TO_CMS,
      spinAxisLocalVec.x, spinAxisLocalVec.y, spinAxisLocalVec.z,
      1.0, // forward_space_spin_axis
      spinRpm * RPM_TO_RAD,
      steps,
      DT,
      0xffffffff,
    ];
    W.simulateJson(JSON.stringify(simParams));

    const sBytes = W.readSnapshotsBytes();
    const sF = new Float32Array(sBytes.buffer, sBytes.byteOffset, sBytes.byteLength / 4);
    const snapshots = [];
    for (let i = 0; i + 18 <= sF.length; i += 18) {
      const packedHr = Math.round(sF[i + 17]);
      snapshots.push({
        index: Math.round(sF[i]),
        t: sF[i + 1],
        pos: v3(sF[i + 2], sF[i + 3], sF[i + 4]),
        rot: { x: sF[i + 5], y: sF[i + 6], z: sF[i + 7], w: sF[i + 8] },
        dir: v3(sF[i + 9], sF[i + 10], sF[i + 11]),
        speedKmh: sF[i + 12] * CMS_TO_KMH,
        spinAxis: v3(sF[i + 13], sF[i + 14], sF[i + 15]),
        spinRpm: sF[i + 16] * RAD_TO_RPM,
        hitCount: packedHr % 1000,
        restingFrames: Math.floor(packedHr / 1000),
      });
    }

    const bBytes = W.readBouncesBytes();
    const bF = new Float32Array(bBytes.buffer, bBytes.byteOffset, bBytes.byteLength / 4);
    const bounces = [];
    for (let i = 0; i + 24 <= bF.length; i += 24) {
      const flags = Math.round(bF[i + 22]);
      const cid = Math.round(bF[i + 23]);
      bounces.push({
        snapIdx: Math.round(bF[i]),
        t: bF[i + 1],
        pos: v3(bF[i + 4], bF[i + 5], bF[i + 6]),
        impactPoint: v3(bF[i + 7], bF[i + 8], bF[i + 9]),
        normal: v3(bF[i + 10], bF[i + 11], bF[i + 12]),
        preSpeedKmh: bF[i + 16] * CMS_TO_KMH,
        postDir: v3(bF[i + 17], bF[i + 18], bF[i + 19]),
        postSpeedKmh: bF[i + 20] * CMS_TO_KMH,
        postSpinRpm: bF[i + 21] * RAD_TO_RPM,
        isBounced: (flags & 1) !== 0,
        isSliding: (flags & 2) !== 0,
        colliderId: cid,
        colliderName: COLLIDER_NAMES[cid] || `Collider#${cid}`,
      });
    }
    return { snapshots, bounces };
  }

  function evaluateBallSimTennis(snapshots, bounces, direction, serve, box, launchSpeedKmh, appliedDampLin, truncateTennis) {
    let verdict = 'WINNER';
    let firstGroundBounce = null;
    let tapeHit = false;
    let netHit = false;
    let firstColliderName = '없음';
    let truncateAt = snapshots.length;

    for (const b of bounces) {
      if (firstColliderName === '없음') firstColliderName = b.colliderName;
      const sIdx = Math.max(1, Math.min(snapshots.length - 1, b.snapIdx));
      if (b.colliderId === COLLIDER_NET || b.colliderId === COLLIDER_NET_POSTS) {
        if (!firstGroundBounce) {
          netHit = true;
          verdict = 'NET';
          truncateAt = Math.min(sIdx + 12, snapshots.length);
          break;
        }
      } else if (b.colliderId === COLLIDER_NET_TAPE) {
        if (!firstGroundBounce) {
          tapeHit = true;
          if (b.postDir.z * direction <= 0) {
            netHit = true;
            verdict = 'NET';
            truncateAt = Math.min(sIdx + 12, snapshots.length);
            break;
          }
        }
      } else if (b.colliderId === COLLIDER_GROUND) {
        if (!firstGroundBounce) {
          firstGroundBounce = b;
          if (b.pos.z * direction <= 0) {
            verdict = (netHit || tapeHit) ? 'NET' : 'OUT';
            truncateAt = Math.min(sIdx + 1, snapshots.length);
            break;
          } else if (!isInsideCourt(b.pos, direction, serve, box)) {
            verdict = 'OUT';
            truncateAt = Math.min(sIdx + 1, snapshots.length);
            break;
          } else if (serve && tapeHit) {
            verdict = 'LET';
            truncateAt = Math.min(sIdx + 1, snapshots.length);
            break;
          }
        } else if (truncateTennis && sIdx > firstGroundBounce.snapIdx + 2) {
          truncateAt = Math.min(sIdx + 1, snapshots.length);
          break;
        }
      }
    }

    const usedSnaps = truncateTennis ? snapshots.slice(0, Math.max(2, truncateAt)) : snapshots;
    const usedBounces = truncateTennis ? bounces.filter((b) => b.snapIdx < usedSnaps.length) : bounces;
    if (!firstGroundBounce && verdict === 'WINNER') {
      verdict = (netHit || tapeHit) ? 'NET' : 'OUT';
    }
    return analyzeTrajectory('BallSimulator', usedSnaps, usedBounces, firstGroundBounce, verdict, firstColliderName, direction, launchSpeedKmh, appliedDampLin, tapeHit);
  }

  // Ported RallyOn singles.gd game logic calling pure BallSimulatorWasm strictly via BallSimParams API
  function runBallSimCompat(intent, tuning, solverMode, serve, box) {
    const start = v3(intent.startX, intent.startY, intent.startZ);
    const target = v3(intent.targetX, BALL_R, intent.targetZ);
    const direction = start.z < 0 ? 1 : -1;
    const t = Math.max(intent.ticks / HZ, 0.2);
    const delta = v3Sub(target, start);
    const avgV = v3Len(delta) / t;
    const dampLin = tuning.dampCoeff > 1e-5
      ? Math.max(tuning.dampMin, Math.min(tuning.dampMax, tuning.dampCoeff * avgV))
      : 0.0;
    const gM = tuning.gravity * 0.01;
    const eT = dampLin > 1e-4 ? (1 - Math.exp(-dampLin * t)) / dampLin : t;

    const vx0 = delta.x / eT;
    const vz0 = delta.z / eT;
    const vy0 = dampLin > 1e-4
      ? ((delta.y + (gM / dampLin) * t) / eT) - (gM / dampLin)
      : (delta.y + 0.5 * gM * t * t) / t;
    let launchVel = v3(vx0, vy0, vz0);

    const spinAxisLocalVec = intent.spinRpm >= 0 ? v3(-1, 0, 0) : v3(1, 0, 0);
    const absSpin = Math.abs(intent.spinRpm);

    applyWasmConfig(tuning, solverMode, dampLin);
    let sim = runWasmOnce(start, v3Norm(launchVel), v3Len(launchVel) * 3.6, spinAxisLocalVec, absSpin, tuning.steps);

    // Closed-loop game-side aim calibration calling SimulationBall.simulate() strictly as a black box
    for (let iter = 0; iter < 5; iter++) {
      let hitNet = false;
      let groundB = null;
      for (const b of sim.bounces) {
        if (b.colliderId === COLLIDER_NET || b.colliderId === COLLIDER_NET_TAPE || b.colliderId === COLLIDER_NET_POSTS) {
          hitNet = true;
          break;
        }
        if (b.colliderId === COLLIDER_GROUND) {
          groundB = b;
          break;
        }
      }
      if (hitNet || !groundB) break;
      const errX = target.x - groundB.pos.x;
      const errZ = target.z - groundB.pos.z;
      const errT = t - groundB.t;
      if (Math.hypot(errX, errZ) < 0.025 && Math.abs(errT) < 0.012) break;
      const tCur = Math.max(0.15, groundB.t);
      const eCur = dampLin > 1e-4 ? (1 - Math.exp(-dampLin * tCur)) / dampLin : tCur;
      launchVel.x += (errX / eCur) * 0.85;
      launchVel.z += (errZ / eCur) * 0.85;
      launchVel.y += (gM * 0.65) * errT;
      sim = runWasmOnce(start, v3Norm(launchVel), v3Len(launchVel) * 3.6, spinAxisLocalVec, absSpin, tuning.steps);
    }

    return evaluateBallSimTennis(sim.snapshots, sim.bounces, direction, serve, box, v3Len(launchVel) * 3.6, dampLin, true);
  }

  // Raw engine comparison runner for BallSimulator
  function runBallSimRaw(launch, tuning, solverMode, serve, box) {
    const lv = rawLaunchVectors(launch);
    const direction = lv.start.z < 0 ? 1 : -1;
    const dampLin = tuning.dampCoeff > 1e-5
      ? Math.max(tuning.dampMin, Math.min(tuning.dampMax, tuning.dampCoeff * lv.speedMps * 0.72))
      : 0.0;
    applyWasmConfig(tuning, solverMode, dampLin);
    const sim = runWasmOnce(lv.start, lv.dir, launch.speedKmh, lv.localAxis, lv.spinRpm, tuning.steps);
    return evaluateBallSimTennis(sim.snapshots, sim.bounces, direction, serve, box, launch.speedKmh, dampLin, false);
  }

  // Shared 1:1 Legacy RallyOn Flight step
  function stepLegacyFlight(p, v, rpm) {
    const vLen = v3Len(v);
    const drag = v3Scale(v, -vLen);
    const nv = v3(
      v.x + (drag.x * 0.045) / HZ,
      v.y + (drag.y * 0.045 - 9.8) / HZ,
      v.z + (drag.z * 0.045) / HZ
    );
    let nRpm = { ...rpm };
    if (v3Dot(rpm, rpm) > 10000) {
      const mag = v3Cross(rpm, drag);
      nv.x += mag.x * (0.00001 / HZ);
      nv.y += mag.y * (0.00001 / HZ);
      nv.z += mag.z * (0.00001 / HZ);
      nRpm = v3Scale(rpm, 0.98);
    }
    const np = v3(p.x + nv.x / HZ, p.y + nv.y / HZ, p.z + nv.z / HZ);
    return { p: np, v: nv, rpm: nRpm };
  }

  function simulateLegacyFromVelocity(start, initVel, initRpmVec, steps, serve, box) {
    const direction = start.z < 0 ? 1 : -1;
    let p = { ...start };
    let v = { ...initVel };
    let rpm = { ...initRpmVec };
    const launchSpeedKmh = v3Len(initVel) * 3.6;

    const snapshots = [{
      index: 0,
      t: 0,
      pos: { ...p },
      rot: { x: 0, y: 0, z: 0, w: 1 },
      dir: v3Norm(v),
      speedKmh: launchSpeedKmh,
      spinAxis: v3Len(rpm) > 1e-4 ? v3Norm(rpm) : v3(0, 0, 0),
      spinRpm: v3Len(rpm),
      hitCount: 0,
      restingFrames: 0,
    }];

    const bounces = [];
    let bounced = false;
    let tapeHit = false;
    let netHit = false;
    let firstGroundBounce = null;
    let firstColliderName = '없음';
    let verdict = 'WINNER';

    for (let frame = 1; frame < steps; frame++) {
      const old = { ...p };
      const preSpeedKmh = v3Len(v) * 3.6;
      const stepped = stepLegacyFlight(p, v, rpm);
      p = stepped.p;
      v = stepped.v;
      rpm = stepped.rpm;

      if (old.z * direction < 0 && p.z * direction >= 0 && p.z !== old.z) {
        const alpha = -old.z / (p.z - old.z);
        const atNet = v3(old.x + (p.x - old.x) * alpha, old.y + (p.y - old.y) * alpha, 0);
        const netHeight = 0.914 + 0.156 * Math.abs(atNet.x) / 6.325;
        if (Math.abs(atNet.x) <= 6.325 + BALL_R) {
          if (atNet.y < netHeight - BALL_R) {
            netHit = true;
            verdict = 'NET';
            if (firstColliderName === '없음') firstColliderName = 'HardcodedNet';
            bounces.push({
              snapIdx: frame, t: (frame - 1 + alpha) * DT, pos: atNet, impactPoint: atNet,
              normal: v3(0, 0, -direction), preSpeedKmh, postDir: v3(0, 0, 0), postSpeedKmh: 0,
              postSpinRpm: v3Len(rpm), isBounced: true, isSliding: false,
              colliderId: COLLIDER_NET, colliderName: 'HardcodedNet',
            });
            snapshots.push({
              index: frame, t: frame * DT, pos: atNet, rot: { x: 0, y: 0, z: 0, w: 1 },
              dir: v3(0, 0, 0), speedKmh: 0, spinAxis: v3(0, 0, 0), spinRpm: v3Len(rpm),
              hitCount: 1, restingFrames: 0,
            });
            break;
          }
          if (atNet.y <= netHeight + BALL_R) {
            tapeHit = true;
            if (firstColliderName === '없음') firstColliderName = 'HardcodedTape';
            v = v3Scale(v, 0.82);
            v.y = 1.1;
            bounces.push({
              snapIdx: frame, t: (frame - 1 + alpha) * DT, pos: atNet, impactPoint: atNet,
              normal: v3(0, 1, 0), preSpeedKmh, postDir: v3Norm(v), postSpeedKmh: v3Len(v) * 3.6,
              postSpinRpm: v3Len(rpm), isBounced: true, isSliding: false,
              colliderId: COLLIDER_NET_TAPE, colliderName: 'HardcodedTape',
            });
          }
        }
      }

      let hitCount = 0;
      if (p.y <= BALL_R + 0.0002 && v.y < 0) {
        const alpha = Math.max(0, Math.min(1, (old.y - BALL_R) / Math.max(1e-6, old.y - p.y)));
        p = v3(old.x + (p.x - old.x) * alpha, BALL_R, old.z + (p.z - old.z) * alpha);
        hitCount = 1;
        if (!bounced) {
          const up = v3(0, 1, 0);
          const transfer = v3Scale(v3Cross(v, up), 100 * 1.2 * 0.8 * 0.85);
          const slip = v3Cross(up, v3Sub(rpm, transfer));
          v.y = -v.y;
          v.y -= v.y * 0.015;
          v = v3Scale(v, 1 - 0.15);
          v = v3Add(v, v3Scale(slip, 0.8 * 0.29 * 0.01));
          rpm = v3Add(v3Scale(rpm, 0.2), transfer);
          const gb = {
            snapIdx: frame, t: (frame - 1 + alpha) * DT, pos: { ...p }, impactPoint: v3(p.x, 0, p.z),
            normal: v3(0, 1, 0), preSpeedKmh, postDir: v3Norm(v), postSpeedKmh: v3Len(v) * 3.6,
            postSpinRpm: v3Len(rpm), isBounced: true, isSliding: false,
            colliderId: COLLIDER_GROUND, colliderName: 'FlatFloor(y=0)',
          };
          bounces.push(gb);
          firstGroundBounce = gb;
          if (firstColliderName === '없음') firstColliderName = 'FlatFloor(y=0)';
          if (p.z * direction <= 0) {
            verdict = (netHit || tapeHit) ? 'NET' : 'OUT';
          } else if (!isInsideCourt(p, direction, serve, box)) {
            verdict = 'OUT';
          } else if (serve && tapeHit) {
            verdict = 'LET';
          }
          bounced = true;
          snapshots.push({
            index: frame, t: frame * DT, pos: { ...p }, rot: { x: 0, y: 0, z: 0, w: 1 },
            dir: v3Norm(v), speedKmh: v3Len(v) * 3.6,
            spinAxis: v3Len(rpm) > 1e-4 ? v3Norm(rpm) : v3(0, 0, 0), spinRpm: v3Len(rpm),
            hitCount: 1, restingFrames: 0,
          });
          if (verdict !== 'WINNER') break;
          continue;
        } else {
          bounces.push({
            snapIdx: frame, t: (frame - 1 + alpha) * DT, pos: { ...p }, impactPoint: v3(p.x, 0, p.z),
            normal: v3(0, 1, 0), preSpeedKmh, postDir: v3Norm(v), postSpeedKmh: v3Len(v) * 3.6,
            postSpinRpm: v3Len(rpm), isBounced: true, isSliding: false,
            colliderId: COLLIDER_GROUND, colliderName: 'FlatFloor(2nd-Stop)',
          });
          snapshots.push({
            index: frame, t: frame * DT, pos: { ...p }, rot: { x: 0, y: 0, z: 0, w: 1 },
            dir: v3Norm(v), speedKmh: v3Len(v) * 3.6,
            spinAxis: v3Len(rpm) > 1e-4 ? v3Norm(rpm) : v3(0, 0, 0), spinRpm: v3Len(rpm),
            hitCount: 1, restingFrames: 0,
          });
          break;
        }
      }

      snapshots.push({
        index: frame, t: frame * DT, pos: { ...p }, rot: { x: 0, y: 0, z: 0, w: 1 },
        dir: v3Norm(v), speedKmh: v3Len(v) * 3.6,
        spinAxis: v3Len(rpm) > 1e-4 ? v3Norm(rpm) : v3(0, 0, 0), spinRpm: v3Len(rpm),
        hitCount, restingFrames: 0,
      });
    }

    if (!firstGroundBounce && verdict === 'WINNER') {
      verdict = (netHit || tapeHit) ? 'NET' : 'OUT';
    }
    return analyzeTrajectory('LegacyFlight', snapshots, bounces, firstGroundBounce, verdict, firstColliderName, direction, launchSpeedKmh, null, tapeHit);
  }

  // Exact Legacy RallyOn singles.gd shoot(start, target, ticks, spin, serve) with 9-iter Flight solver
  function runLegacyCompat(intent, tuning, serve, box) {
    const start = v3(intent.startX, intent.startY, intent.startZ);
    const target = v3(intent.targetX, BALL_R, intent.targetZ);
    const direction = start.z < 0 ? 1 : -1;
    const t = intent.ticks / HZ;
    let speed = v3Add(v3Scale(v3Sub(target, start), 1.6 / t), v3(0, 4.9 * t, 0));
    const axis = v3(direction * intent.spinRpm, 0, 0);
    for (let i = 0; i < 9; i++) {
      let f = { p: { ...start }, v: { ...speed }, rpm: { ...axis } };
      for (let j = 0; j < intent.ticks; j++) f = stepLegacyFlight(f.p, f.v, f.rpm);
      speed = v3Add(speed, v3Scale(v3Sub(target, f.p), 1.55 / t));
    }
    return simulateLegacyFromVelocity(start, speed, axis, tuning.steps, serve, box);
  }

  function runLegacyRaw(launch, tuning, serve, box) {
    const lv = rawLaunchVectors(launch);
    return simulateLegacyFromVelocity(lv.start, lv.vel, v3Scale(lv.axisWs, lv.spinRpm), tuning.steps, serve, box);
  }

  function analyzeTrajectory(engineName, snapshots, bounces, firstGroundBounce, verdict, firstColliderName, direction, launchSpeedKmh, appliedDampLin, tapeHit = false) {
    let apexY = 0;
    let postBounceApex = 0;
    let netClearY = null;
    let maxRestFrames = 0;
    let contactFrame = -1;
    const landFrame = firstGroundBounce ? firstGroundBounce.snapIdx : -1;

    for (let i = 0; i < snapshots.length; i++) {
      const s = snapshots[i];
      if (s.pos.y > apexY) apexY = s.pos.y;
      if (s.restingFrames > maxRestFrames) maxRestFrames = s.restingFrames;
      if (i > 0 && netClearY === null) {
        const a = snapshots[i - 1].pos;
        const b = s.pos;
        if (a.z * direction < 0 && b.z * direction >= 0 && b.z !== a.z) {
          const frac = -a.z / (b.z - a.z);
          netClearY = a.y + (b.y - a.y) * frac;
        }
      }
      if (landFrame > 0 && i > landFrame) {
        if (s.pos.y > postBounceApex) postBounceApex = s.pos.y;
        if (verdict === 'WINNER' && contactFrame < 0 && i >= landFrame + 8) {
          const prev = snapshots[i - 1].pos;
          if (s.pos.y >= 0.76 || s.pos.y <= prev.y || Math.abs(s.pos.z) > 12.6) {
            contactFrame = i;
          }
        }
      }
    }
    return {
      engineName,
      snapshots,
      bounces,
      firstGroundBounce,
      landFrame,
      contactFrame,
      verdict,
      tapeHit,
      firstColliderName,
      apexY,
      postBounceApex,
      netClearY,
      launchSpeedKmh,
      appliedDampLin,
      maxRestFrames,
      slept: maxRestFrames >= 30,
    };
  }

  function computeComparisonMetrics(bs, leg) {
    const overlap = Math.min(bs.snapshots.length, leg.snapshots.length);
    const diffCmSeries = [];
    let maxDiffCm = 0;
    let maxDiffTick = 0;
    for (let i = 0; i < overlap; i++) {
      const dCm = v3Dist(bs.snapshots[i].pos, leg.snapshots[i].pos) * 100.0;
      diffCmSeries.push(dCm);
      if (dCm > maxDiffCm) {
        maxDiffCm = dCm;
        maxDiffTick = i;
      }
    }
    const landDeltaCm = (bs.firstGroundBounce && leg.firstGroundBounce)
      ? v3Dist(bs.firstGroundBounce.pos, leg.firstGroundBounce.pos) * 100.0
      : null;
    const landTickDelta = (bs.landFrame > 0 && leg.landFrame > 0)
      ? Math.abs(bs.landFrame - leg.landFrame)
      : null;
    const contactTickDelta = (bs.contactFrame > 0 && leg.contactFrame > 0)
      ? Math.abs(bs.contactFrame - leg.contactFrame)
      : null;
    const verdictMatch = bs.verdict === leg.verdict;
    const tapeMatch = bs.tapeHit === leg.tapeHit;
    const bothTape = bs.tapeHit && leg.tapeHit;
    const compatPass = bothTape
      ? (verdictMatch && (landDeltaCm === null || landDeltaCm <= 30.0) && (landTickDelta === null || landTickDelta <= 15))
      : (verdictMatch && tapeMatch
          && (landDeltaCm === null || landDeltaCm <= 10.0)
          && (landTickDelta === null || landTickDelta <= 2)
          && (contactTickDelta === null || contactTickDelta <= 8));

    return {
      overlap,
      diffCmSeries,
      maxDiffCm,
      maxDiffTick,
      maxDiffTime: maxDiffTick * DT,
      landDeltaCm,
      landTickDelta,
      contactTickDelta,
      verdictMatch,
      tapeMatch,
      bothTape,
      compatPass,
    };
  }

  function recomputeCurrent(resetPlayhead = false) {
    if (!state.wasmReady) return;
    if (state.mode === 'compat') {
      state.bsResult = runBallSimCompat(state.intent, state.tuning, state.solverMode, state.serve, state.box);
      state.legResult = runLegacyCompat(state.intent, state.tuning, state.serve, state.box);
    } else {
      state.bsResult = runBallSimRaw(state.launch, state.tuning, state.solverMode, state.serve, state.box);
      state.legResult = runLegacyRaw(state.launch, state.tuning, state.serve, state.box);
    }
    state.metrics = computeComparisonMetrics(state.bsResult, state.legResult);

    const maxTick = Math.max(state.bsResult.snapshots.length, state.legResult.snapshots.length) - 1;
    el('scrubber').max = String(Math.max(1, maxTick));
    if (resetPlayhead || state.playhead > maxTick) state.playhead = 0;

    updateKpis();
    renderAllCharts();
    renderViewports();
  }

  function updateKpis() {
    const bs = state.bsResult;
    const leg = state.legResult;
    const m = state.metrics;
    if (!bs || !leg || !m) return;

    el('kpiLandDelta').textContent = m.landDeltaCm !== null ? `${m.landDeltaCm.toFixed(1)} cm` : '네트 차단';
    el('kpiLandSub').innerHTML =
      `<span class="c-bs">BS Z=${bs.firstGroundBounce ? bs.firstGroundBounce.pos.z.toFixed(2) + 'm' : '—'}</span> / ` +
      `<span class="c-leg">Leg Z=${leg.firstGroundBounce ? leg.firstGroundBounce.pos.z.toFixed(2) + 'm' : '—'}</span>`;

    if (state.mode === 'compat') {
      el('kpiTimingLabel').textContent = '착지 · 리턴 타점 타이밍 차';
      const lt = m.landTickDelta !== null ? `Δ${m.landTickDelta}틱` : '—';
      const ct = m.contactTickDelta !== null ? `타점 Δ${m.contactTickDelta}틱` : '타점 없음';
      el('kpiMaxDelta').textContent = `${lt} · ${ct}`;
      el('kpiMaxSub').textContent =
        `착지 ${bs.landFrame}/${leg.landFrame}틱 · 타점 ${bs.contactFrame}/${leg.contactFrame}틱 (최대 3D Δ ${m.maxDiffCm.toFixed(1)}cm)`;
    } else {
      el('kpiTimingLabel').textContent = '최대 3D 궤적 이격 (Max Δ)';
      el('kpiMaxDelta').textContent = `${m.maxDiffCm.toFixed(1)} cm`;
      el('kpiMaxSub').textContent = `t = ${m.maxDiffTime.toFixed(2)}s (틱 #${m.maxDiffTick})`;
    }

    el('kpiApex').innerHTML =
      `<span class="c-bs">${bs.apexY.toFixed(2)}m</span> / <span class="c-leg">${leg.apexY.toFixed(2)}m</span>`;
    el('kpiApexSub').textContent =
      `바운스 후 정점: BS ${bs.postBounceApex.toFixed(2)}m / Leg ${leg.postBounceApex.toFixed(2)}m`;

    const bsNet = bs.netClearY !== null ? `${bs.netClearY.toFixed(2)}m` : '미도달';
    const legNet = leg.netClearY !== null ? `${leg.netClearY.toFixed(2)}m` : '미도달';
    el('kpiNetClear').innerHTML = `<span class="c-bs">${bsNet}</span> / <span class="c-leg">${legNet}</span>`;
    el('kpiNetSub').textContent = `네트 중앙 0.914m · BS 첫충돌: ${bs.firstColliderName}`;

    el('kpiPostBounce').innerHTML =
      `<span class="c-bs">${bs.launchSpeedKmh.toFixed(0)}</span> / <span class="c-leg">${leg.launchSpeedKmh.toFixed(0)} km/h</span>`;
    el('kpiPostBounceSub').textContent =
      `BS 튜닝 항력 k=${bs.appliedDampLin !== null ? bs.appliedDampLin.toFixed(2) : '—'} · 반발 ${state.tuning.restitution.toFixed(2)}`;

    const badge = state.mode === 'compat'
      ? (m.compatPass ? '<span class="badge ok">호환 PASS</span>' : '<span class="badge warn">튜닝 필요</span>')
      : (m.verdictMatch ? '<span class="badge ok">판정 일치</span>' : '<span class="badge warn">수식 분기</span>');
    const tapeSub = (bs.tapeHit || leg.tapeHit)
      ? ` · 네트 테이프 ${bs.tapeHit ? 'BS✓' : 'BS—'}/${leg.tapeHit ? 'Leg✓' : 'Leg—'}`
      : '';
    el('kpiVerdict').innerHTML =
      `<span class="res-tag res-${bs.verdict}">${bs.verdict}</span> vs <span class="res-tag res-${leg.verdict}">${leg.verdict}</span>`;
    el('kpiVerdictSub').innerHTML = `${badge} · ${m.verdictMatch ? '코트 판정 일치' : '판정 불일치'}${tapeSub}`;

    el('footBs').textContent = `스냅샷 ${bs.snapshots.length} · 바운스 ${bs.bounces.length} · k=${bs.appliedDampLin.toFixed(2)}`;
    el('footLeg').textContent = `스냅샷 ${leg.snapshots.length} · 바운스 ${leg.bounces.length}`;
  }

  // ---- Synchronized 3D Software Projection Renderer ----
  function getCameraBasis(cam) {
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const eye = v3(
      cam.target[0] + cam.dist * cp * cy,
      cam.target[1] + cam.dist * sp,
      cam.target[2] + cam.dist * cp * sy
    );
    const fwd = v3Norm(v3Sub(v3(cam.target[0], cam.target[1], cam.target[2]), eye));
    let right = v3Cross(fwd, v3(0, 1, 0));
    right = v3Len(right) < 1e-4 ? v3(1, 0, 0) : v3Norm(right);
    const up = v3Cross(right, fwd);
    return { eye, fwd, right, up };
  }

  function projectPoint(pt, basis, w, h) {
    const rel = v3Sub(pt, basis.eye);
    const z = v3Dot(rel, basis.fwd);
    if (z < 0.25) return null;
    const x = v3Dot(rel, basis.right);
    const y = v3Dot(rel, basis.up);
    const focal = h * 1.18;
    return { sx: w * 0.5 + (x / z) * focal, sy: h * 0.5 - (y / z) * focal, depth: z, scale: focal / z };
  }

  function drawLine3D(ctx, a, b, basis, w, h, color, width = 1, dash = null) {
    const pa = projectPoint(a, basis, w, h);
    const pb = projectPoint(b, basis, w, h);
    if (!pa || !pb) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(pa.sx, pa.sy);
    ctx.lineTo(pb.sx, pb.sy);
    ctx.stroke();
    ctx.restore();
  }

  function drawPoly3D(ctx, pts, basis, w, h, fillStyle, strokeStyle = null, lineWidth = 1) {
    const proj = [];
    for (const p of pts) {
      const pp = projectPoint(p, basis, w, h);
      if (!pp) return;
      proj.push(pp);
    }
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(proj[0].sx, proj[0].sy);
    for (let i = 1; i < proj.length; i++) ctx.lineTo(proj[i].sx, proj[i].sy);
    ctx.closePath();
    if (fillStyle) { ctx.fillStyle = fillStyle; ctx.fill(); }
    if (strokeStyle) { ctx.strokeStyle = strokeStyle; ctx.lineWidth = lineWidth; ctx.stroke(); }
    ctx.restore();
  }

  function drawTargetRing3D(ctx, cx, cz, basis, w, h) {
    const segs = 24;
    const rad = 0.42;
    ctx.save();
    ctx.strokeStyle = '#ccf958';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const pp = projectPoint(v3(cx + Math.cos(a) * rad, 0.015, cz + Math.sin(a) * rad), basis, w, h);
      if (!pp) { started = false; continue; }
      if (!started) { ctx.moveTo(pp.sx, pp.sy); started = true; }
      else ctx.lineTo(pp.sx, pp.sy);
    }
    ctx.stroke();
    const center = projectPoint(v3(cx, 0.02, cz), basis, w, h);
    if (center) {
      ctx.fillStyle = '#ccf958';
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.fillText('TARGET', Math.max(8, Math.min(w - 44, center.sx - 18)), Math.min(h - 8, center.sy + 15));
    }
    ctx.restore();
  }

  function drawCourt3D(ctx, basis, w, h, accentColor) {
    drawPoly3D(ctx, [
      v3(-8.5, 0, -15.5), v3(8.5, 0, -15.5), v3(8.5, 0, 15.5), v3(-8.5, 0, 15.5),
    ], basis, w, h, '#10261f', '#1e3e33', 1);
    drawPoly3D(ctx, [
      v3(-COURT_LINE, 0.002, -COURT_BASE), v3(COURT_LINE, 0.002, -COURT_BASE),
      v3(COURT_LINE, 0.002, COURT_BASE), v3(-COURT_LINE, 0.002, COURT_BASE),
    ], basis, w, h, '#173b2d', 'rgba(255,255,255,0.75)', 1.5);
    for (let z = -12; z <= 12; z += 2) {
      drawLine3D(ctx, v3(-COURT_LINE, 0.004, z), v3(COURT_LINE, 0.004, z), basis, w, h, 'rgba(255,255,255,0.08)', 1);
    }
    drawLine3D(ctx, v3(-COURT_LINE, 0.005, -COURT_SERVICE), v3(COURT_LINE, 0.005, -COURT_SERVICE), basis, w, h, 'rgba(255,255,255,0.72)', 1.3);
    drawLine3D(ctx, v3(-COURT_LINE, 0.005, COURT_SERVICE), v3(COURT_LINE, 0.005, COURT_SERVICE), basis, w, h, 'rgba(255,255,255,0.72)', 1.3);
    drawLine3D(ctx, v3(0, 0.005, -COURT_SERVICE), v3(0, 0.005, COURT_SERVICE), basis, w, h, 'rgba(255,255,255,0.72)', 1.3);

    drawPoly3D(ctx, [v3(-6.325, 0, 0), v3(0, 0, 0), v3(0, 0.914, 0), v3(-6.325, 1.07, 0)], basis, w, h, 'rgba(20, 42, 66, 0.42)', 'rgba(180, 215, 240, 0.45)', 1);
    drawPoly3D(ctx, [v3(0, 0, 0), v3(6.325, 0, 0), v3(6.325, 1.07, 0), v3(0, 0.914, 0)], basis, w, h, 'rgba(20, 42, 66, 0.42)', 'rgba(180, 215, 240, 0.45)', 1);
    for (let x = -6; x <= 6; x += 1) {
      const nh = 0.914 + 0.156 * (Math.abs(x) / 6.325);
      drawLine3D(ctx, v3(x, 0, 0), v3(x, nh, 0), basis, w, h, 'rgba(200, 224, 245, 0.2)', 1);
    }
    drawLine3D(ctx, v3(-6.325, 1.07, 0), v3(0, 0.914, 0), basis, w, h, '#f6fbff', 2.4);
    drawLine3D(ctx, v3(0, 0.914, 0), v3(6.325, 1.07, 0), basis, w, h, '#f6fbff', 2.4);
    drawLine3D(ctx, v3(-6.325, 0, 0), v3(-6.325, 1.12, 0), basis, w, h, '#9bb4ca', 3);
    drawLine3D(ctx, v3(6.325, 0, 0), v3(6.325, 1.12, 0), basis, w, h, '#9bb4ca', 3);
    drawLine3D(ctx, v3(0, 0, 0), v3(0, 0.914, 0), basis, w, h, '#ffffff', 1.6);

    if (state.mode === 'compat') {
      drawTargetRing3D(ctx, state.intent.targetX, state.intent.targetZ, basis, w, h);
    }

    for (let hy = 1; hy <= 3; hy++) {
      const pt = projectPoint(v3(0, hy, 0), basis, w, h);
      if (pt) {
        ctx.fillStyle = 'rgba(200,220,240,0.45)';
        ctx.font = '10px Consolas, monospace';
        ctx.fillText(`${hy}m`, pt.sx + 5, pt.sy + 3);
      }
    }
    for (const [label, zPos] of [['+11.89m', COURT_BASE], ['0m NET', 0], ['-11.89m', -COURT_BASE]]) {
      const pt = projectPoint(v3(COURT_LINE + 0.35, 0.02, zPos), basis, w, h);
      if (pt) {
        ctx.fillStyle = zPos === 0 ? accentColor : 'rgba(210, 226, 240, 0.55)';
        ctx.font = '10px Consolas, monospace';
        ctx.fillText(label, pt.sx + 4, pt.sy + 3);
      }
    }
  }

  function drawTrajectoryPath(ctx, snaps, basis, w, h, color, lineWidth, dashed, maxIdx) {
    if (!snaps || snaps.length < 2) return;
    const limit = Math.min(snaps.length - 1, maxIdx);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    if (dashed) ctx.setLineDash([5, 5]);
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= limit; i++) {
      const pp = projectPoint(snaps[i].pos, basis, w, h);
      if (!pp) { started = false; continue; }
      if (!started) { ctx.moveTo(pp.sx, pp.sy); started = true; }
      else ctx.lineTo(pp.sx, pp.sy);
    }
    ctx.stroke();
    ctx.restore();
  }

  function sampleSnapshot(snaps, playhead) {
    if (!snaps || snaps.length === 0) return null;
    if (playhead >= snaps.length - 1) return { ...snaps[snaps.length - 1], ended: playhead > snaps.length - 1 };
    const i0 = Math.max(0, Math.floor(playhead));
    const i1 = Math.min(snaps.length - 1, i0 + 1);
    const f = playhead - i0;
    const a = snaps[i0], b = snaps[i1];
    return {
      index: i0,
      t: a.t + (b.t - a.t) * f,
      pos: v3(a.pos.x + (b.pos.x - a.pos.x) * f, a.pos.y + (b.pos.y - a.pos.y) * f, a.pos.z + (b.pos.z - a.pos.z) * f),
      dir: v3Norm(v3(a.dir.x + (b.dir.x - a.dir.x) * f, a.dir.y + (b.dir.y - a.dir.y) * f, a.dir.z + (b.dir.z - a.dir.z) * f)),
      speedKmh: a.speedKmh + (b.speedKmh - a.speedKmh) * f,
      spinRpm: a.spinRpm + (b.spinRpm - a.spinRpm) * f,
      restingFrames: a.restingFrames,
      ended: false,
    };
  }

  function renderOneViewport(canvasId, hudId, primary, ghost, primaryColor, ghostColor) {
    const canvas = el(canvasId);
    if (!canvas || !primary) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(320, Math.round(rect.width * dpr));
    const ch = Math.max(200, Math.round(rect.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    const w = cw / dpr, h = ch / dpr;
    ctx.clearRect(0, 0, w, h);
    const basis = getCameraBasis(state.cam);

    drawCourt3D(ctx, basis, w, h, primaryColor);

    if (state.showGhost && ghost) {
      drawTrajectoryPath(ctx, ghost.snapshots, basis, w, h, ghostColor, 1.6, true, ghost.snapshots.length - 1);
    }
    drawTrajectoryPath(ctx, primary.snapshots, basis, w, h, `${primaryColor}40`, 1.4, false, primary.snapshots.length - 1);
    const activeIdx = Math.min(primary.snapshots.length - 1, Math.ceil(state.playhead));
    drawTrajectoryPath(ctx, primary.snapshots, basis, w, h, primaryColor, 2.8, false, activeIdx);

    // Shadow trail
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    let sStart = false;
    for (let i = 0; i <= activeIdx; i++) {
      const sp = primary.snapshots[i].pos;
      const pp = projectPoint(v3(sp.x, 0.01, sp.z), basis, w, h);
      if (!pp) { sStart = false; continue; }
      if (!sStart) { ctx.moveTo(pp.sx, pp.sy); sStart = true; }
      else ctx.lineTo(pp.sx, pp.sy);
    }
    ctx.stroke();
    ctx.restore();

    if (state.showNormals) {
      for (let bi = 0; bi < primary.bounces.length; bi++) {
        const b = primary.bounces[bi];
        if (bi > 3) break;
        const bp = projectPoint(b.pos, basis, w, h);
        if (!bp) continue;
        const isTape = b.colliderId === COLLIDER_NET_TAPE;
        const isNet = b.colliderId === COLLIDER_NET || b.colliderId === COLLIDER_NET_POSTS;
        const mCol = isTape ? '#ffe26a' : (isNet ? '#ff7c7c' : '#ccf958');
        ctx.save();
        ctx.strokeStyle = mCol;
        ctx.fillStyle = `${mCol}33`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(bp.sx, bp.sy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (bi < 2 || isNet) {
          const lbl = `B${bi + 1} ${b.colliderName}`;
          ctx.font = 'bold 10.5px Consolas, monospace';
          const tw = ctx.measureText(lbl).width;
          const lx = Math.max(8, Math.min(w - tw - 8, bp.sx + (bp.sx > w * 0.72 ? -tw - 9 : 8)));
          const ly = Math.max(16, bp.sy - 8 - bi * 14);
          ctx.fillStyle = 'rgba(9, 15, 22, 0.78)';
          ctx.fillRect(lx - 3, ly - 10, tw + 6, 13);
          ctx.fillStyle = mCol;
          ctx.fillText(lbl, lx, ly);
        }
        ctx.restore();
        drawLine3D(ctx, b.pos, v3Add(b.pos, v3Scale(b.normal, 0.65)), basis, w, h, mCol, 1.7);
      }
      // Return contact marker (in compat mode)
      if (primary.contactFrame > 0 && primary.contactFrame < primary.snapshots.length) {
        const cp = projectPoint(primary.snapshots[primary.contactFrame].pos, basis, w, h);
        if (cp) {
          ctx.save();
          ctx.strokeStyle = '#57ffad';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cp.sx, cp.sy, 7, 0, Math.PI * 2);
          ctx.stroke();
          const lbl = `타점 T${primary.contactFrame}`;
          ctx.font = 'bold 10px Consolas, monospace';
          const tw = ctx.measureText(lbl).width;
          const lx = Math.max(8, Math.min(w - tw - 8, cp.sx - tw * 0.5));
          const ly = Math.max(18, cp.sy - 12);
          ctx.fillStyle = 'rgba(9, 15, 22, 0.78)';
          ctx.fillRect(lx - 3, ly - 10, tw + 6, 13);
          ctx.fillStyle = '#57ffad';
          ctx.fillText(lbl, lx, ly);
          ctx.restore();
        }
      }
    }

    const cur = sampleSnapshot(primary.snapshots, state.playhead);
    if (cur) {
      const sh = projectPoint(v3(cur.pos.x, 0.015, cur.pos.z), basis, w, h);
      const bp = projectPoint(cur.pos, basis, w, h);
      if (sh && bp) {
        drawLine3D(ctx, cur.pos, v3(cur.pos.x, 0.015, cur.pos.z), basis, w, h, 'rgba(255,255,255,0.22)', 1, [3, 3]);
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.beginPath();
        ctx.ellipse(sh.sx, sh.sy, Math.max(4, sh.scale * 0.14), Math.max(2, sh.scale * 0.055), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (cur.speedKmh > 1) {
        const velTip = v3Add(cur.pos, v3Scale(cur.dir, Math.min(2.2, cur.speedKmh / 45.0)));
        drawLine3D(ctx, cur.pos, velTip, basis, w, h, '#ccf958', 2.0);
      }
      if (bp) {
        const rad = Math.max(5.5, Math.min(16, bp.scale * 0.14));
        ctx.save();
        const grad = ctx.createRadialGradient(bp.sx - rad * 0.3, bp.sy - rad * 0.3, rad * 0.1, bp.sx, bp.sy, rad);
        grad.addColorStop(0, '#f3ff8c');
        grad.addColorStop(0.7, '#d3f832');
        grad.addColorStop(1, '#759112');
        ctx.fillStyle = grad;
        ctx.strokeStyle = '#0c1824';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(bp.sx, bp.sy, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const spinPhase = cur.t * cur.spinRpm * RPM_TO_RAD * 0.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(bp.sx, bp.sy, rad * 0.85, Math.abs(Math.cos(spinPhase)) * rad * 0.65, spinPhase * 0.25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      el(hudId).innerHTML =
        `판정 <span class="res-tag res-${primary.verdict}">${primary.verdict}</span>` +
        `${primary.tapeHit ? ' <span class="badge tape" style="padding:0 5px;font-size:10px">TAPE</span>' : ''}` +
        `${cur.ended ? ' <span style="color:#ff9c7a">(종료)</span>' : ''}<br>` +
        `위치: <b>${cur.pos.x.toFixed(2)}, ${cur.pos.y.toFixed(2)}, ${cur.pos.z.toFixed(2)} m</b><br>` +
        `구속: <b>${cur.speedKmh.toFixed(1)} km/h</b> · 스핀: <b>${cur.spinRpm.toFixed(0)} RPM</b><br>` +
        `착지: ${primary.landFrame > 0 ? 'T' + primary.landFrame : '—'} · 타점: ${primary.contactFrame > 0 ? 'T' + primary.contactFrame : '—'} · ${primary.firstColliderName}`;
    }
    ctx.restore();
  }

  function renderViewports() {
    if (!state.bsResult || !state.legResult) return;
    renderOneViewport('canvasBs', 'hudBs', state.bsResult, state.legResult, '#57dbff', 'rgba(255, 190, 85, 0.56)');
    renderOneViewport('canvasLeg', 'hudLeg', state.legResult, state.bsResult, '#ffbe55', 'rgba(87, 219, 255, 0.56)');
    const tickInt = Math.round(state.playhead);
    el('scrubber').value = String(tickInt);
    el('tickReadout').textContent = `T ${String(tickInt).padStart(3, '0')} (${(state.playhead * DT).toFixed(3)}s)`;
  }

  // ---- Telemetry Charts ----
  function setupChartCanvas(canvasId) {
    const canvas = el(canvasId);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(300, Math.round(rect.width * dpr));
    const ch = Math.max(130, Math.round(rect.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    const w = cw / dpr, h = ch / dpr;
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function drawChartAxes(ctx, w, h, pad, maxT, minY, maxY, yUnit, rightAxis = null) {
    ctx.strokeStyle = '#24303e';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = pad.t + ((h - pad.t - pad.b) * g) / 4;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      const val = maxY - ((maxY - minY) * g) / 4;
      ctx.fillStyle = '#8b9db0';
      ctx.font = '10.5px Consolas, monospace';
      ctx.fillText(`${val.toFixed(maxY < 10 ? 1 : 0)}${yUnit}`, 4, y + 3);
      if (rightAxis) {
        const rv = rightAxis.max - ((rightAxis.max - rightAxis.min) * g) / 4;
        ctx.fillStyle = '#a795db';
        ctx.fillText(`${rv.toFixed(0)}${rightAxis.unit}`, w - pad.r + 5, y + 3);
      }
    }
    for (let g = 0; g <= 5; g++) {
      const x = pad.l + ((w - pad.l - pad.r) * g) / 5;
      ctx.fillStyle = '#7e90a3';
      ctx.font = '10.5px Consolas, monospace';
      ctx.fillText(`${((maxT * g) / 5).toFixed(2)}s`, x - 12, h - 5);
    }
    const curT = state.playhead * DT;
    const px = pad.l + (Math.min(curT, maxT) / Math.max(0.01, maxT)) * (w - pad.l - pad.r);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(px, pad.t); ctx.lineTo(px, h - pad.b); ctx.stroke();
    ctx.setLineDash([]);
  }

  function plotSeries(ctx, points, pad, w, h, maxT, minY, maxY, color, width = 2, dashed = false) {
    if (!points || points.length < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dashed) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    const pw = w - pad.l - pad.r, ph = h - pad.t - pad.b;
    for (let i = 0; i < points.length; i++) {
      const x = pad.l + (points[i].t / Math.max(0.01, maxT)) * pw;
      const y = pad.t + (1 - (points[i].v - minY) / Math.max(1e-5, maxY - minY)) * ph;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function renderAllCharts() {
    const bs = state.bsResult, leg = state.legResult, m = state.metrics;
    if (!bs || !leg || !m) return;
    const maxT = Math.max(bs.snapshots[bs.snapshots.length - 1]?.t || 1, leg.snapshots[leg.snapshots.length - 1]?.t || 1, 0.5);

    {
      const { ctx, w, h } = setupChartCanvas('chartHeight');
      const pad = { l: 44, r: 16, t: 10, b: 20 };
      let maxVal = Math.max(2.0, bs.apexY * 1.12, leg.apexY * 1.12);
      let minVal = 0;
      for (const s of [...bs.snapshots, ...leg.snapshots]) {
        if (s.pos.x < minVal) minVal = s.pos.x;
        if (s.pos.x > maxVal) maxVal = s.pos.x;
      }
      minVal = Math.floor(minVal * 2) / 2;
      maxVal = Math.ceil(maxVal * 2) / 2;
      drawChartAxes(ctx, w, h, pad, maxT, minVal, maxVal, 'm');
      plotSeries(ctx, bs.snapshots.map((s) => ({ t: s.t, v: s.pos.x })), pad, w, h, maxT, minVal, maxVal, 'rgba(140,238,255,0.55)', 1.3, true);
      plotSeries(ctx, leg.snapshots.map((s) => ({ t: s.t, v: s.pos.x })), pad, w, h, maxT, minVal, maxVal, 'rgba(255,224,158,0.55)', 1.3, true);
      plotSeries(ctx, bs.snapshots.map((s) => ({ t: s.t, v: s.pos.y })), pad, w, h, maxT, minVal, maxVal, '#57dbff', 2.2, false);
      plotSeries(ctx, leg.snapshots.map((s) => ({ t: s.t, v: s.pos.y })), pad, w, h, maxT, minVal, maxVal, '#ffbe55', 2.2, false);
      ctx.restore();
    }

    {
      const { ctx, w, h } = setupChartCanvas('chartSpeed');
      const pad = { l: 48, r: 58, t: 10, b: 20 };
      let maxSpd = Math.max(40, bs.launchSpeedKmh * 1.1, leg.launchSpeedKmh * 1.1);
      let maxSpin = 600;
      for (const s of [...bs.snapshots, ...leg.snapshots]) {
        if (s.speedKmh > maxSpd) maxSpd = s.speedKmh * 1.05;
        if (s.spinRpm > maxSpin) maxSpin = s.spinRpm * 1.05;
      }
      drawChartAxes(ctx, w, h, pad, maxT, 0, maxSpd, '', { min: 0, max: maxSpin, unit: 'r' });
      plotSeries(ctx, bs.snapshots.map((s) => ({ t: s.t, v: s.spinRpm })), pad, w, h, maxT, 0, maxSpin, 'rgba(165,140,255,0.75)', 1.5, true);
      plotSeries(ctx, leg.snapshots.map((s) => ({ t: s.t, v: s.spinRpm })), pad, w, h, maxT, 0, maxSpin, 'rgba(255,140,168,0.75)', 1.5, true);
      plotSeries(ctx, bs.snapshots.map((s) => ({ t: s.t, v: s.speedKmh })), pad, w, h, maxT, 0, maxSpd, '#57dbff', 2.2, false);
      plotSeries(ctx, leg.snapshots.map((s) => ({ t: s.t, v: s.speedKmh })), pad, w, h, maxT, 0, maxSpd, '#ffbe55', 2.2, false);
      ctx.restore();
    }

    {
      const { ctx, w, h } = setupChartCanvas('chartDiff');
      const pad = { l: 50, r: 16, t: 10, b: 20 };
      const maxD = Math.max(10, m.maxDiffCm * 1.15);
      drawChartAxes(ctx, w, h, pad, maxT, 0, maxD, 'cm');
      plotSeries(ctx, m.diffCmSeries.map((d, i) => ({ t: i * DT, v: d })), pad, w, h, maxT, 0, maxD, '#ccf958', 2.2, false);
      ctx.restore();
    }
  }

  // ---- Automated Batch Verification Runner (50 Compat TCs / 7 Raw TCs) ----
  function runAllScenarios() {
    if (!state.wasmReady) return [];
    const list = state.mode === 'compat' ? COMPAT_PRESETS : RAW_PRESETS;
    const results = [];
    let passCount = 0;
    let verdictMatches = 0;
    const lands = [], ticks = [], contacts = [];
    const byCategory = new Map();

    for (const p of list) {
      const bs = state.mode === 'compat'
        ? runBallSimCompat(p.intent, state.tuning, state.solverMode, p.serve, p.box)
        : runBallSimRaw(p.launch, state.tuning, state.solverMode, p.serve, p.box);
      const leg = state.mode === 'compat'
        ? runLegacyCompat(p.intent, state.tuning, p.serve, p.box)
        : runLegacyRaw(p.launch, state.tuning, p.serve, p.box);
      const m = computeComparisonMetrics(bs, leg);
      if (m.verdictMatch) verdictMatches++;
      if (m.compatPass) passCount++;
      if (m.landDeltaCm !== null) lands.push(m.landDeltaCm);
      if (m.landTickDelta !== null) ticks.push(m.landTickDelta);
      if (m.contactTickDelta !== null) contacts.push(m.contactTickDelta);

      const catEntry = byCategory.get(p.cat) || { total: 0, pass: 0, verdict: 0 };
      catEntry.total += 1;
      if (m.compatPass) catEntry.pass += 1;
      if (m.verdictMatch) catEntry.verdict += 1;
      byCategory.set(p.cat, catEntry);

      results.push({
        id: p.id,
        tc: p.tc,
        cat: p.cat,
        name: p.name,
        inputSummary: state.mode === 'compat'
          ? `목표(${p.intent.targetX.toFixed(1)},${p.intent.targetZ.toFixed(1)}) · ${p.intent.ticks}틱 · ${p.intent.spinRpm >= 0 ? '+' : ''}${p.intent.spinRpm}rpm`
          : `${p.launch.speedKmh}km/h · ${p.launch.pitchDeg}° · ${p.launch.spinRpm}rpm`,
        bsVerdict: bs.verdict,
        bsTape: bs.tapeHit,
        bsCollider: bs.firstColliderName,
        legVerdict: leg.verdict,
        legTape: leg.tapeHit,
        landDeltaCm: m.landDeltaCm,
        maxDiffCm: m.maxDiffCm,
        bsLand: bs.landFrame,
        legLand: leg.landFrame,
        bsContact: bs.contactFrame,
        legContact: leg.contactFrame,
        bsPostY: bs.postBounceApex,
        legPostY: leg.postBounceApex,
        verdictMatch: m.verdictMatch,
        bothTape: m.bothTape,
        compatPass: m.compatPass,
      });
    }

    const sortedLands = [...lands].sort((a, b) => a - b);
    const avg = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
    const p95 = (a) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * 0.95))] : 0;
    state.batchResults = results;
    state.batchStats = {
      total: list.length,
      passCount,
      verdictMatches,
      avgLandCm: avg(lands),
      p95LandCm: p95(sortedLands),
      maxLandCm: sortedLands.length ? sortedLands[sortedLands.length - 1] : 0,
      avgTick: avg(ticks),
      maxTick: ticks.length ? Math.max(...ticks) : 0,
      avgContact: avg(contacts),
      maxContact: contacts.length ? Math.max(...contacts) : 0,
      byCategory,
    };
    renderFilterBar();
    renderBatchTable();
    return results;
  }

  function renderFilterBar() {
    const st = state.batchStats;
    if (!st) return;
    const catBox = el('catStats');
    catBox.innerHTML = [...st.byCategory.entries()].map(([cat, info]) => {
      const ok = state.mode === 'compat' ? info.pass === info.total : info.verdict === info.total;
      const num = state.mode === 'compat' ? `${info.pass}/${info.total}` : `${info.verdict}/${info.total}`;
      return `<span class="cat-chip ${ok ? '' : 'warn'}">${cat} <b>${num}</b></span>`;
    }).join('') +
      `<span class="cat-chip">P95 착지 <b>${st.p95LandCm.toFixed(2)} cm</b> · 최대 <b>${st.maxLandCm.toFixed(2)} cm</b></span>` +
      `<span class="cat-chip">최대 착지틱 Δ<b>${st.maxTick}</b> · 최대 타점틱 Δ<b>${st.maxContact}</b></span>`;

    const bar = el('filterBar');
    const pills = [
      `<button class="filter-pill ${state.activeCategory === 'ALL' && !state.onlyFailed ? 'active' : ''}" data-cat="ALL">전체 (${st.total})</button>`,
      ...[...st.byCategory.entries()].map(([cat, info]) =>
        `<button class="filter-pill ${state.activeCategory === cat && !state.onlyFailed ? 'active' : ''}" data-cat="${cat}">${cat} (${info.total})</button>`
      ),
      `<button class="filter-pill ${state.onlyFailed ? 'active' : ''}" data-cat="__FAIL__">불일치/실패만 (${st.total - (state.mode === 'compat' ? st.passCount : st.verdictMatches)})</button>`,
    ];
    bar.innerHTML = pills.join('');
    for (const b of bar.querySelectorAll('button')) {
      b.onclick = () => {
        if (b.dataset.cat === '__FAIL__') {
          state.onlyFailed = !state.onlyFailed;
          if (state.onlyFailed) state.activeCategory = 'ALL';
        } else {
          state.onlyFailed = false;
          state.activeCategory = b.dataset.cat;
        }
        renderFilterBar();
        renderBatchTable();
      };
    }
  }

  function renderBatchTable() {
    const st = state.batchStats;
    if (!st) return;
    const solverLabel = state.solverMode === 1 ? '3D 입자 솔버' : '2D 기본 마찰';
    if (state.mode === 'compat') {
      el('batchTitle').textContent = `자동화 ${st.total} TC RallyOn 게임성 호환성 검증 매트릭스`;
      el('batchSummary').textContent = `호환 ${st.passCount}/${st.total} PASS · 판정 ${st.verdictMatches}/${st.total} 일치 (${solverLabel})`;
      el('btnRunBatch').textContent = `전체 ${st.total} TC 일괄 검증`;
      const badge = el('compatBadge');
      badge.className = `compat-score ${st.passCount === st.total ? 'pass' : 'warn'}`;
      badge.textContent = `게임성 호환성 ${st.passCount} / ${st.total} ${st.passCount === st.total ? 'PASS' : 'CHECK'}`;
      el('compatStats').textContent =
        `판정 ${Math.round((st.verdictMatches / st.total) * 100)}% 일치 · 평균 착지 ${st.avgLandCm.toFixed(2)} cm (P95 ${st.p95LandCm.toFixed(2)} · 최대 ${st.maxLandCm.toFixed(2)}) · 착지 Δ${st.avgTick.toFixed(2)}틱 · 타점 Δ${st.avgContact.toFixed(2)}틱`;
    } else {
      el('batchTitle').textContent = `자동화 ${st.total} TC 동일 Raw 입력 수식 대조표`;
      el('batchSummary').textContent = `Raw 대조 ${st.total}/${st.total} 완료 · 판정 ${st.verdictMatches}/${st.total} 일치 (${solverLabel})`;
      el('btnRunBatch').textContent = `전체 ${st.total} TC 일괄 검증`;
      const badge = el('compatBadge');
      badge.className = 'compat-score warn';
      badge.textContent = `Raw 엔진 대조 (튜닝 보정 미적용)`;
      el('compatStats').textContent =
        `동일 Raw 입력 시 평균 착지 차 ${st.avgLandCm.toFixed(1)} cm (최대 ${st.maxLandCm.toFixed(1)} cm) → 게임성 호환 모드로 50 TC 보정 결과 확인`;
    }

    const filtered = state.batchResults.filter((r) => {
      if (state.onlyFailed) return state.mode === 'compat' ? !r.compatPass : !r.verdictMatch;
      if (state.activeCategory !== 'ALL') return r.cat === state.activeCategory;
      return true;
    });

    const tbody = el('batchBody');
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="11" style="text-align:center;color:var(--ok);padding:18px;font-weight:700">불일치/실패 항목 없음 (전원 PASS)</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map((r) => `
      <tr class="clickable ${r.id === state.presetId ? 'selected-row' : ''}" data-preset="${r.id}">
        <td style="font-family:Consolas,monospace;font-weight:700;color:var(--bs)">${r.tc}</td>
        <td><span class="badge bs" style="font-weight:600">${r.cat}</span></td>
        <td><strong>${r.name}</strong></td>
        <td style="font-family:Consolas,monospace;font-size:12px">${r.inputSummary}</td>
        <td><span class="res-tag res-${r.bsVerdict}">${r.bsVerdict}</span> ${r.bsTape ? '<span class="badge tape" style="padding:1px 5px;font-size:10px">TAPE</span> ' : ''}<span style="color:#8da1b5;font-size:11.5px">${r.bsCollider}</span></td>
        <td><span class="res-tag res-${r.legVerdict}">${r.legVerdict}</span>${r.legTape ? ' <span class="badge tape" style="padding:1px 5px;font-size:10px">TAPE</span>' : ''}</td>
        <td class="num" style="color:${r.landDeltaCm !== null && (r.bothTape ? r.landDeltaCm <= 30 : r.landDeltaCm <= 10) ? 'var(--ok)' : 'var(--lime)'}">${r.landDeltaCm !== null ? r.landDeltaCm.toFixed(1) : '—'}</td>
        <td class="num">${r.bsLand > 0 ? r.bsLand : '—'} / ${r.legLand > 0 ? r.legLand : '—'}</td>
        <td class="num">${r.bsContact > 0 ? r.bsContact : '—'} / ${r.legContact > 0 ? r.legContact : '—'}</td>
        <td class="num"><span class="c-bs">${r.bsPostY.toFixed(2)}</span> / <span class="c-leg">${r.legPostY.toFixed(2)}</span>m</td>
        <td>${state.mode === 'compat'
          ? (r.compatPass ? '<span class="badge ok">✓ 호환 PASS</span>' : '<span class="badge fail">× 튜닝 필요</span>')
          : (r.verdictMatch ? '<span class="badge ok">판정 일치</span>' : '<span class="badge warn">수식 분기</span>')}</td>
      </tr>
    `).join('');

    for (const tr of tbody.querySelectorAll('tr[data-preset]')) {
      tr.onclick = () => {
        selectPreset(tr.dataset.preset);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    }
  }

  // ---- Original RallyOn Code Statistical Gameplay Reproduction (1,000 shots + Net-Cord Height Band Sweep) ----
  function runNetCordBandSweep() {
    const rows = [];
    const startZ = 6.0, speedKmh = 75.0, pitchDeg = 2.5, spinRpm = 200;
    const pRad = (pitchDeg * Math.PI) / 180;
    const speedMps = speedKmh / 3.6;
    const dampLin = Math.max(state.tuning.dampMin, Math.min(state.tuning.dampMax, state.tuning.dampCoeff * speedMps * 0.85));
    applyWasmConfig(state.tuning, state.solverMode, dampLin);

    for (const sy of [1.10, 1.11, 1.12, 1.13, 1.14, 1.15, 1.16, 1.17, 1.18, 1.20]) {
      const start = v3(0, sy, startZ);
      const initVel = v3(0, Math.sin(pRad) * speedMps, -Math.cos(pRad) * speedMps);
      const leg = simulateLegacyFromVelocity(start, initVel, v3(-spinRpm, 0, 0), 220, false, 1);
      const sim = runWasmOnce(start, v3Norm(initVel), speedKmh, v3(-1, 0, 0), spinRpm, 220);
      const bs = evaluateBallSimTennis(sim.snapshots, sim.bounces, -1, false, 1, speedKmh, dampLin, true);

      const bsTapeEv = bs.bounces.find((b) => b.colliderId === COLLIDER_NET_TAPE);
      const legTapeEv = leg.bounces.find((b) => b.colliderId === COLLIDER_NET_TAPE);
      const bsPostVy = bsTapeEv ? (bsTapeEv.postDir.y * (bsTapeEv.postSpeedKmh / 3.6)) : null;
      const legPostVy = legTapeEv ? (legTapeEv.postDir.y * (legTapeEv.postSpeedKmh / 3.6)) : null;
      const dLand = (bs.firstGroundBounce && leg.firstGroundBounce)
        ? v3Dist(bs.firstGroundBounce.pos, leg.firstGroundBounce.pos) * 100.0
        : null;
      const netY = leg.netClearY !== null ? leg.netClearY : (bs.netClearY !== null ? bs.netClearY : (sy - 0.232));
      const bandLabel = netY < 0.914 - BALL_R
        ? '하단 네트 차단 (NET)'
        : (netY <= 0.914 + BALL_R ? '네트 상단 걸림 넘김 (TAPE)' : '클린 통과 (CLEAR)');

      rows.push({
        startY: sy,
        netY,
        deltaNetCm: (netY - 0.914) * 100,
        bandLabel,
        bsVerdict: bs.verdict,
        bsTape: bs.tapeHit,
        bsCollider: bs.firstColliderName,
        legVerdict: leg.verdict,
        legTape: leg.tapeHit,
        bsPostVy,
        legPostVy,
        bsPostSpd: bsTapeEv ? bsTapeEv.postSpeedKmh : null,
        legPostSpd: legTapeEv ? legTapeEv.postSpeedKmh : null,
        bsLandZ: bs.firstGroundBounce ? bs.firstGroundBounce.pos.z : null,
        legLandZ: leg.firstGroundBounce ? leg.firstGroundBounce.pos.z : null,
        landDeltaCm: dLand,
      });
    }
    return rows;
  }

  function runOriginalStats1000() {
    if (!state.wasmReady) return null;
    const t0 = performance.now();
    let seed = 20261214;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    const famMeta = [
      { key: 'serve', label: '서브 (Serve · 2.66m · +180 RPM)' },
      { key: 'drive', label: '드라이브 (Drive · +820 RPM)' },
      { key: 'slice', label: '슬라이스 (Slice · -650 RPM)' },
      { key: 'lob', label: '로브 (Lob · 126틱 · +820 RPM)' },
      { key: 'smash', label: '스매시 (Smash · 2.55~2.90m)' },
    ];
    const stats = {};
    for (const f of famMeta) {
      stats[f.key] = {
        key: f.key, label: f.label, n: 0, verdictMatch: 0, landSum: 0, landCount: 0, maxLand: 0,
        tickDiffSum: 0, contactDiffSum: 0, contactCount: 0,
        leg: { W: 0, O: 0, N: 0, L: 0, spd: 0, ticks: 0, netY: 0, netCnt: 0, postY: 0, postCnt: 0 },
        bs: { W: 0, O: 0, N: 0, L: 0, spd: 0, ticks: 0, netY: 0, netCnt: 0, postY: 0, postCnt: 0 },
      };
    }

    for (let i = 0; i < 1000; i++) {
      const fam = famMeta[i % 5].key;
      const side = (i % 2 === 0) ? 1 : -1;
      const box = (i % 4 < 2) ? 1 : -1;
      const isCpu = side === -1;

      let steerX, steerY, power;
      if (fam === 'serve') {
        steerX = isCpu ? (rand() * 1.8 - 0.9) : (rand() * 2.0 - 1.0);
        steerY = isCpu ? (rand() * 0.95 - 0.45) : (rand() * 2.0 - 1.0);
        power = isCpu ? (0.32 + rand() * 0.53) : (0.12 + rand() * 0.88);
      } else {
        const rally = Math.floor(rand() * 10);
        const spread = isCpu ? (0.06 + Math.min(0.35, rally * 0.023) + 0.04 * rand() * 3.0) : 0.0;
        steerX = (rand() * 1.82 - 0.91) + (rand() * 2 - 1) * spread;
        steerY = (rand() * 1.65 - 0.75) + (rand() * 2 - 1) * spread;
        power = isCpu ? (0.25 + rand() * 0.69) : (0.12 + rand() * 0.88);
      }

      let start, target, ticks, spin, serve = false;
      if (fam === 'serve') {
        serve = true;
        const px = side * (box === 1 ? 1.5 : -2.0);
        start = v3(px + 0.34 * side, 2.66, side * (12.5 - 0.61));
        target = v3(-box * side * (2.16 - steerX * box * 1.96), BALL_R, -side * (5.45 - steerY * 1.1));
        ticks = Math.round(60 - 15 * power);
        spin = 180;
      } else if (fam === 'drive') {
        start = v3((rand() * 2 - 1) * 3.4, 0.78 + rand() * 0.52, side * (9.2 + rand() * 2.6));
        target = v3(steerX * 3.79, BALL_R, -side * (9.15 - steerY * 2.45));
        ticks = Math.max(56, Math.round(81 - 19 * power + (Math.abs(start.z - target.z) - 20) * 1.45));
        spin = 820;
      } else if (fam === 'slice') {
        start = v3((rand() * 2 - 1) * 3.4, 0.74 + rand() * 0.44, side * (9.2 + rand() * 2.6));
        target = v3(steerX * 3.79, BALL_R, -side * (9.15 - steerY * 2.45));
        ticks = Math.max(56, Math.round(81 - 19 * power + 11 + (Math.abs(start.z - target.z) - 20) * 1.45));
        spin = -650;
      } else if (fam === 'lob') {
        start = v3((rand() * 2 - 1) * 3.4, 0.76 + rand() * 0.44, side * (9.2 + rand() * 2.6));
        target = v3(steerX * 3.79, BALL_R, -side * (9.15 - steerY * 2.45));
        ticks = 126;
        spin = 820;
      } else {
        start = v3((rand() * 2 - 1) * 2.4, 2.55 + rand() * 0.35, side * (2.4 + rand() * 4.8));
        target = v3(steerX * 3.79, BALL_R, -side * (9.15 - steerY * 2.45));
        ticks = Math.max(41, Math.round(81 - 19 * power + (Math.abs(start.z - target.z) - 20) * 1.45) - 14);
        spin = 820;
      }

      const intent = { startX: start.x, startY: start.y, startZ: start.z, targetX: target.x, targetZ: target.z, ticks, spinRpm: spin };
      const bs = runBallSimCompat(intent, state.tuning, state.solverMode, serve, box);
      const leg = runLegacyCompat(intent, state.tuning, serve, box);
      const s = stats[fam];
      s.n++;
      if (bs.verdict === leg.verdict) s.verdictMatch++;
      if (bs.firstGroundBounce && leg.firstGroundBounce) {
        const d = v3Dist(bs.firstGroundBounce.pos, leg.firstGroundBounce.pos) * 100.0;
        s.landSum += d; s.landCount++;
        if (d > s.maxLand) s.maxLand = d;
        if (bs.landFrame > 0 && leg.landFrame > 0) s.tickDiffSum += Math.abs(bs.landFrame - leg.landFrame);
      }
      if (bs.contactFrame > 0 && leg.contactFrame > 0) {
        s.contactDiffSum += Math.abs(bs.contactFrame - leg.contactFrame);
        s.contactCount++;
      }
      const acc = (dst, r) => {
        dst[r.verdict[0]] = (dst[r.verdict[0]] || 0) + 1;
        dst.spd += r.launchSpeedKmh;
        dst.ticks += (r.landFrame > 0 ? r.landFrame : ticks);
        if (r.netClearY !== null) { dst.netY += r.netClearY; dst.netCnt++; }
        if (r.postBounceApex > 0) { dst.postY += r.postBounceApex; dst.postCnt++; }
      };
      acc(s.bs, bs);
      acc(s.leg, leg);
    }

    const families = famMeta.map((f) => {
      const s = stats[f.key];
      return {
        key: s.key,
        label: s.label,
        n: s.n,
        verdictMatch: s.verdictMatch,
        verdictPct: (100 * s.verdictMatch) / s.n,
        avgLandCm: s.landCount ? s.landSum / s.landCount : 0,
        maxLandCm: s.maxLand,
        avgTickDiff: s.landCount ? s.tickDiffSum / s.landCount : 0,
        avgContactDiff: s.contactCount ? s.contactDiffSum / s.contactCount : 0,
        bs: {
          W: s.bs.W, O: s.bs.O, N: s.bs.N, L: s.bs.L,
          avgSpd: s.bs.spd / s.n,
          avgTicks: s.bs.ticks / s.n,
          avgNetY: s.bs.netCnt ? s.bs.netY / s.bs.netCnt : 0,
          avgPostY: s.bs.postCnt ? s.bs.postY / s.bs.postCnt : 0,
        },
        leg: {
          W: s.leg.W, O: s.leg.O, N: s.leg.N, L: s.leg.L,
          avgSpd: s.leg.spd / s.n,
          avgTicks: s.leg.ticks / s.n,
          avgNetY: s.leg.netCnt ? s.leg.netY / s.leg.netCnt : 0,
          avgPostY: s.leg.postCnt ? s.leg.postY / s.leg.postCnt : 0,
        },
      };
    });

    const totalMatch = families.reduce((a, f) => a + f.verdictMatch, 0);
    const avgLandAll = families.reduce((a, f) => a + f.avgLandCm, 0) / families.length;
    const maxLandAll = Math.max(...families.map((f) => f.maxLandCm));
    const netSweep = runNetCordBandSweep();
    const elapsedMs = Math.round(performance.now() - t0);

    state.origStats = {
      totalShots: 1000,
      verdictMatch: totalMatch,
      verdictPct: (totalMatch / 1000) * 100,
      avgLandCm: avgLandAll,
      maxLandCm: maxLandAll,
      elapsedMs,
      families,
      netSweep,
    };
    renderOriginalStats();
    return state.origStats;
  }

  function renderOriginalStats() {
    const st = state.origStats;
    if (!st) return;
    el('origStatsSummary').className = `badge ${st.verdictPct >= 99 ? 'ok' : 'warn'}`;
    el('origStatsSummary').textContent = `1,000샷 판정 ${st.verdictMatch}/1,000 (${st.verdictPct.toFixed(1)}%) · 평균 착지 ${st.avgLandCm.toFixed(2)} cm (${st.elapsedMs}ms)`;

    el('origStatsChips').innerHTML = [
      `<span class="cat-chip">원작 분포 총 샘플 <b>1,000샷 (5패밀리×200)</b></span>`,
      `<span class="cat-chip">코트 판정 일치 <b>${st.verdictMatch}/1,000 (${st.verdictPct.toFixed(1)}%)</b></span>`,
      `<span class="cat-chip">평균 착지 오차 <b>${st.avgLandCm.toFixed(2)} cm</b> (최대 <b>${st.maxLandCm.toFixed(2)} cm</b>)</span>`,
      `<span class="cat-chip">Wasm 실측 연산시간 <b>${st.elapsedMs} ms</b> · 애드온 코어 수정 <b>0건</b></span>`,
    ].join('');

    el('origStatsBody').innerHTML = st.families.map((f) => `
      <tr>
        <td><strong>${f.label}</strong></td>
        <td class="num">${f.n}</td>
        <td class="num" style="color:var(--ok);font-weight:700">${f.verdictMatch}/${f.n} (${f.verdictPct.toFixed(1)}%)</td>
        <td class="num" style="color:var(--lime)">${f.avgLandCm.toFixed(2)} <span style="color:#8ea2b5;font-size:11px">(max ${f.maxLandCm.toFixed(1)})</span></td>
        <td class="num"><span class="c-bs">${f.bs.avgSpd.toFixed(1)}</span> / <span class="c-leg">${f.leg.avgSpd.toFixed(1)}</span></td>
        <td class="num"><span class="c-bs">${f.bs.avgTicks.toFixed(1)}</span> / <span class="c-leg">${f.leg.avgTicks.toFixed(1)}</span></td>
        <td class="num"><span class="c-bs">${f.bs.avgNetY.toFixed(2)}</span> / <span class="c-leg">${f.leg.avgNetY.toFixed(2)}</span>m</td>
        <td class="num"><span class="c-bs">${f.bs.avgPostY.toFixed(2)}</span> / <span class="c-leg">${f.leg.avgPostY.toFixed(2)}</span>m</td>
        <td style="font-family:Consolas,monospace;font-size:12px">
          <span class="c-bs">W:${f.bs.W} O:${f.bs.O}</span> vs <span class="c-leg">W:${f.leg.W} O:${f.leg.O}</span>
        </td>
      </tr>
    `).join('');

    el('netSweepBody').innerHTML = st.netSweep.map((r) => {
      const isBand = r.bsTape && r.legTape;
      return `
        <tr style="${isBand ? 'background:rgba(255,223,87,0.06)' : ''}">
          <td class="num" style="font-weight:700">${r.netY.toFixed(3)} m</td>
          <td class="num">${r.deltaNetCm >= 0 ? '+' : ''}${r.deltaNetCm.toFixed(1)} cm</td>
          <td>${isBand ? '<span class="badge tape">네트 상단 넘김</span>' : `<span style="color:#a7b8c9">${r.bandLabel}</span>`}</td>
          <td><span class="res-tag res-${r.bsVerdict}">${r.bsVerdict}</span> ${r.bsTape ? '<span class="badge tape" style="padding:1px 5px;font-size:10px">TAPE</span> ' : ''}<span style="color:#8da1b5;font-size:11px">${r.bsCollider}</span></td>
          <td><span class="res-tag res-${r.legVerdict}">${r.legVerdict}</span>${r.legTape ? ' <span class="badge tape" style="padding:1px 5px;font-size:10px">TAPE</span>' : ''}</td>
          <td class="num">${r.bsPostVy !== null || r.legPostVy !== null ? `<span class="c-bs">${r.bsPostVy !== null ? r.bsPostVy.toFixed(2) : '—'}</span> / <span class="c-leg">${r.legPostVy !== null ? r.legPostVy.toFixed(2) : '—'}</span> m/s` : '—'}</td>
          <td class="num">${r.bsPostSpd !== null || r.legPostSpd !== null ? `<span class="c-bs">${r.bsPostSpd !== null ? r.bsPostSpd.toFixed(0) : '—'}</span> / <span class="c-leg">${r.legPostSpd !== null ? r.legPostSpd.toFixed(0) : '—'}</span> km/h` : '—'}</td>
          <td class="num">${r.bsLandZ !== null || r.legLandZ !== null ? `<span class="c-bs">${r.bsLandZ !== null ? r.bsLandZ.toFixed(2) : '—'}</span> / <span class="c-leg">${r.legLandZ !== null ? r.legLandZ.toFixed(2) : '—'}</span>m` : '네트 정지'}</td>
          <td class="num" style="color:${r.landDeltaCm !== null && r.landDeltaCm <= 20 ? 'var(--ok)' : '#b8cade'}">${r.landDeltaCm !== null ? r.landDeltaCm.toFixed(1) + ' cm' : '—'}</td>
        </tr>
      `;
    }).join('');
  }

  // ---- Camera Presets & Orbit ----
  function applyCameraPreset(camId) {
    state.cameraPreset = camId;
    switch (camId) {
      case 'side': state.cam = { yaw: 0.0, pitch: 0.10, dist: 27.0, target: [0, 1.35, 0.5] }; break;
      case 'court3d': state.cam = { yaw: 0.92, pitch: 0.36, dist: 24.5, target: [0, 0.6, -1.0] }; break;
      case 'top': state.cam = { yaw: 0.001, pitch: 1.48, dist: 28.5, target: [0, 0, 0] }; break;
      case 'net': state.cam = { yaw: 0.32, pitch: 0.14, dist: 10.5, target: [0, 0.95, 0] }; break;
    }
    for (const b of el('camSeg').querySelectorAll('button')) b.classList.toggle('active', b.dataset.cam === camId);
    renderViewports();
  }

  function bindOrbitControls(wrapId) {
    const wrap = el(wrapId);
    wrap.addEventListener('pointerdown', (e) => {
      state.dragging = true;
      state.dragStart = { x: e.clientX, y: e.clientY, yaw: state.cam.yaw, pitch: state.cam.pitch };
      wrap.setPointerCapture(e.pointerId);
    });
    wrap.addEventListener('pointermove', (e) => {
      if (!state.dragging || !state.dragStart) return;
      state.cam.yaw = state.dragStart.yaw + (e.clientX - state.dragStart.x) * 0.008;
      state.cam.pitch = Math.max(0.03, Math.min(1.52, state.dragStart.pitch + (e.clientY - state.dragStart.y) * 0.006));
      renderViewports();
    });
    const endDrag = () => { state.dragging = false; state.dragStart = null; };
    wrap.addEventListener('pointerup', endDrag);
    wrap.addEventListener('pointercancel', endDrag);
    wrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      state.cam.dist = Math.max(5.5, Math.min(48, state.cam.dist + e.deltaY * 0.015));
      renderViewports();
    }, { passive: false });
  }

  // ---- UI Sync ----
  function syncInputsFromState() {
    const I = state.intent;
    el('inTgtX').value = I.targetX; el('valTgtX').textContent = `${I.targetX.toFixed(2)} m`;
    el('inTgtZ').value = I.targetZ; el('valTgtZ').textContent = `${I.targetZ.toFixed(2)} m`;
    el('inTicks').value = I.ticks; el('valTicks').textContent = `${I.ticks} ticks`;
    el('inGameSpin').value = I.spinRpm; el('valGameSpin').textContent = `${I.spinRpm >= 0 ? '+' : ''}${I.spinRpm} RPM`;
    el('inCStartX').value = I.startX; el('valCStartX').textContent = `${I.startX.toFixed(2)} m`;
    el('inCStartY').value = I.startY; el('valCStartY').textContent = `${I.startY.toFixed(2)} m`;
    el('inCStartZ').value = I.startZ; el('valCStartZ').textContent = `${I.startZ.toFixed(2)} m`;

    const L = state.launch;
    el('inSpeed').value = L.speedKmh; el('valSpeed').textContent = `${L.speedKmh} km/h`;
    el('inPitch').value = L.pitchDeg; el('valPitch').textContent = `${L.pitchDeg.toFixed(1)}°`;
    el('inYaw').value = L.yawDeg; el('valYaw').textContent = `${L.yawDeg.toFixed(1)}°`;
    el('inSpin').value = L.spinRpm; el('valSpin').textContent = `${L.spinRpm} RPM`;
    el('inSpinType').value = L.spinType;
    el('inStartY').value = L.startY; el('valStartY').textContent = `${L.startY.toFixed(2)} m`;
    el('inStartX').value = L.startX; el('valStartX').textContent = `${L.startX.toFixed(2)} m`;
    el('inStartZ').value = L.startZ; el('valStartZ').textContent = `${L.startZ.toFixed(2)} m`;

    const T = state.tuning;
    el('inDampCoeff').value = T.dampCoeff; el('valDampCoeff').textContent = T.dampCoeff.toFixed(3);
    el('inDampAng').value = T.dampingAngular; el('valDampAng').textContent = T.dampingAngular.toFixed(2);
    el('inMagnus').value = T.magnusWeight; el('valMagnus').textContent = T.magnusWeight.toFixed(5);
    el('inRest').value = T.restitution; el('valRest').textContent = T.restitution.toFixed(2);
    el('inFric').value = T.friction; el('valFric').textContent = T.friction.toFixed(2);
    el('inRoll').value = T.rollingFriction; el('valRoll').textContent = T.rollingFriction.toFixed(2);
    el('inGrav').value = T.gravity; el('valGrav').textContent = `${Math.round(T.gravity)}`;
    el('inSteps').value = T.steps; el('valSteps').textContent = `${Math.round(T.steps)}`;
  }

  function renderPresetButtons() {
    const list = (state.mode === 'compat' ? COMPAT_PRESETS : RAW_PRESETS).filter((p) => p.featured);
    el('presetLabel').textContent = state.mode === 'compat' ? '대표 샷 프리셋 (하단 50 TC 전체 선택 가능)' : 'Raw 수식 프리셋';
    const box = el('presetButtons');
    box.innerHTML = list.map((p) => `<button class="preset-btn" data-preset="${p.id}">${p.tc} · ${p.name}</button>`).join('');
    for (const b of box.querySelectorAll('button')) {
      b.onclick = () => selectPreset(b.dataset.preset);
    }
  }

  function switchMode(mode) {
    state.mode = mode;
    state.activeCategory = 'ALL';
    state.onlyFailed = false;
    el('btnModeCompat').classList.toggle('primary', mode === 'compat');
    el('btnModeRaw').classList.toggle('primary', mode === 'raw');
    el('compatInputs').hidden = mode !== 'compat';
    el('rawInputs').hidden = mode !== 'raw';
    el('ctrlHeading').textContent = mode === 'compat'
      ? '게임 의도 (shot_plan 입력) & 물리량 튜닝'
      : '동일 Raw 발사 입력 & BallSimParams 튜닝';
    el('legModeBadge').textContent = mode === 'compat' ? '원본 9-iter 타깃 솔버' : '튜닝 API 없음 (고정 상수)';
    renderPresetButtons();
    const list = mode === 'compat' ? COMPAT_PRESETS : RAW_PRESETS;
    selectPreset(list[0].id);
    runAllScenarios();
  }

  function selectPreset(id) {
    const list = state.mode === 'compat' ? COMPAT_PRESETS : RAW_PRESETS;
    const p = list.find((x) => x.id === id) || list[0];
    state.presetId = p.id;
    state.serve = p.serve;
    state.box = p.box || 1;
    if (state.mode === 'compat') state.intent = { ...p.intent };
    else state.launch = { ...p.launch };
    el('presetDesc').textContent = `[${p.tc} · ${p.cat}] ${p.name} — ${p.desc}`;
    for (const b of el('presetButtons').querySelectorAll('button')) {
      b.classList.toggle('active', b.dataset.preset === p.id);
    }
    syncInputsFromState();
    recomputeCurrent(true);
    applyCameraPreset(p.cam || 'side');
    if (state.batchResults.length) {
      for (const tr of el('batchBody').querySelectorAll('tr[data-preset]')) {
        tr.classList.toggle('selected-row', tr.dataset.preset === p.id);
      }
    }
  }

  function bindControls() {
    el('btnModeCompat').onclick = () => switchMode('compat');
    el('btnModeRaw').onclick = () => switchMode('raw');

    for (const btn of [el('btnSolver2d'), el('btnSolver3d')]) {
      btn.onclick = () => {
        state.solverMode = Number(btn.dataset.solver);
        el('btnSolver2d').classList.toggle('bs-active', state.solverMode === 0);
        el('btnSolver3d').classList.toggle('bs-active', state.solverMode === 1);
        recomputeCurrent(false);
        runAllScenarios();
      };
    }

    el('btnPlay').onclick = () => {
      state.playing = !state.playing;
      el('btnPlay').textContent = state.playing ? '일시 정지' : '재생';
    };
    el('btnReplay').onclick = () => {
      state.playhead = 0;
      state.playing = true;
      el('btnPlay').textContent = '일시 정지';
      renderViewports();
      renderAllCharts();
    };
    el('btnStepPrev').onclick = () => {
      state.playing = false; el('btnPlay').textContent = '재생';
      state.playhead = Math.max(0, Math.round(state.playhead) - 1);
      renderViewports(); renderAllCharts();
    };
    el('btnStepNext').onclick = () => {
      state.playing = false; el('btnPlay').textContent = '재생';
      state.playhead = Math.min(Number(el('scrubber').max) || 1, Math.round(state.playhead) + 1);
      renderViewports(); renderAllCharts();
    };
    el('scrubber').oninput = () => {
      state.playing = false; el('btnPlay').textContent = '재생';
      state.playhead = Number(el('scrubber').value);
      renderViewports(); renderAllCharts();
    };

    for (const b of el('rateSeg').querySelectorAll('button')) {
      b.onclick = () => {
        state.rate = Number(b.dataset.rate);
        for (const o of el('rateSeg').querySelectorAll('button')) o.classList.toggle('active', o === b);
      };
    }
    for (const b of el('camSeg').querySelectorAll('button')) {
      b.onclick = () => applyCameraPreset(b.dataset.cam);
    }

    el('btnGhost').onclick = () => {
      state.showGhost = !state.showGhost;
      el('btnGhost').setAttribute('aria-pressed', String(state.showGhost));
      renderViewports();
    };
    el('btnNormals').onclick = () => {
      state.showNormals = !state.showNormals;
      el('btnNormals').setAttribute('aria-pressed', String(state.showNormals));
      renderViewports();
    };
    el('btnResetParams').onclick = () => {
      state.tuning = { ...DEFAULT_TUNING };
      selectPreset(state.presetId);
      runAllScenarios();
    };
    el('btnRunBatch').onclick = () => runAllScenarios();
    el('btnRunOrigStats').onclick = () => {
      runOriginalStats1000();
      el('origStatsPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    el('btnExportJson').onclick = () => {
      const st = state.batchStats;
      const payload = {
        generatedAt: new Date().toISOString(),
        mode: state.mode,
        solverMode: state.solverMode === 1 ? 'ApplyParticleFrictionSolver' : 'ApplyFrictionSolver',
        activePreset: state.presetId,
        tuning: state.tuning,
        summary: st ? {
          total: st.total,
          passCount: st.passCount,
          verdictMatches: st.verdictMatches,
          avgLandCm: Number(st.avgLandCm.toFixed(3)),
          p95LandCm: Number(st.p95LandCm.toFixed(3)),
          maxLandCm: Number(st.maxLandCm.toFixed(3)),
          avgTick: Number(st.avgTick.toFixed(3)),
          maxTick: st.maxTick,
          avgContact: Number(st.avgContact.toFixed(3)),
          maxContact: st.maxContact,
        } : null,
        batchResults: state.batchResults,
        origStats1000: state.origStats,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ballsimulator-compat-${state.mode}-${state.presetId}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const bindRange = (id, setter, rerunBatch = false) => {
      el(id).oninput = () => {
        setter(Number(el(id).value));
        syncInputsFromState();
        recomputeCurrent(false);
        if (rerunBatch) runAllScenarios();
      };
    };

    // Compat mode inputs
    bindRange('inTgtX', (v) => { state.intent.targetX = v; });
    bindRange('inTgtZ', (v) => { state.intent.targetZ = v; });
    bindRange('inTicks', (v) => { state.intent.ticks = Math.round(v); });
    bindRange('inGameSpin', (v) => { state.intent.spinRpm = v; });
    bindRange('inCStartX', (v) => { state.intent.startX = v; });
    bindRange('inCStartY', (v) => { state.intent.startY = v; });
    bindRange('inCStartZ', (v) => { state.intent.startZ = v; });

    // Raw mode inputs
    bindRange('inSpeed', (v) => { state.launch.speedKmh = v; });
    bindRange('inPitch', (v) => { state.launch.pitchDeg = v; });
    bindRange('inYaw', (v) => { state.launch.yawDeg = v; });
    bindRange('inSpin', (v) => { state.launch.spinRpm = v; });
    bindRange('inStartY', (v) => { state.launch.startY = v; });
    bindRange('inStartX', (v) => { state.launch.startX = v; });
    bindRange('inStartZ', (v) => { state.launch.startZ = v; });
    el('inSpinType').onchange = () => { state.launch.spinType = el('inSpinType').value; recomputeCurrent(false); };

    // BallSimParams tuning sliders (live re-evaluate batch compatibility score!)
    bindRange('inDampCoeff', (v) => { state.tuning.dampCoeff = v; }, true);
    bindRange('inDampAng', (v) => { state.tuning.dampingAngular = v; }, true);
    bindRange('inMagnus', (v) => { state.tuning.magnusWeight = v; }, true);
    bindRange('inRest', (v) => { state.tuning.restitution = v; }, true);
    bindRange('inFric', (v) => { state.tuning.friction = v; }, true);
    bindRange('inRoll', (v) => { state.tuning.rollingFriction = v; }, true);
    bindRange('inGrav', (v) => { state.tuning.gravity = v; }, true);
    bindRange('inSteps', (v) => { state.tuning.steps = Math.round(v); }, true);

    bindOrbitControls('wrapBs');
    bindOrbitControls('wrapLeg');
    window.addEventListener('resize', () => { renderViewports(); renderAllCharts(); });
  }

  function animate(ts) {
    if (!state.lastFrameTs) state.lastFrameTs = ts;
    const dtSec = Math.min(0.05, (ts - state.lastFrameTs) / 1000);
    state.lastFrameTs = ts;
    if (state.playing && state.bsResult && state.legResult) {
      const maxTick = Math.max(state.bsResult.snapshots.length, state.legResult.snapshots.length) - 1;
      state.playhead += dtSec * HZ * state.rate;
      if (state.playhead > maxTick + 24) state.playhead = 0;
      renderViewports();
      renderAllCharts();
    }
    requestAnimationFrame(animate);
  }

  async function init() {
    bindControls();
    const status = el('wasmStatus');
    try {
      const ok = window.BallSimulatorWasm && await window.BallSimulatorWasm.init('ball_simulator.wasm');
      if (!ok) throw new Error('BallSimulatorWasm 초기화 실패');
      state.wasmReady = true;
      status.className = 'status-pill ready';
      status.lastElementChild.textContent = 'BallSimulatorWasm 준비 완료 (78.9 KB · 코어 무수정)';
      el('btnRunBatch').disabled = false;
      el('btnRunOrigStats').disabled = false;
      el('btnExportJson').disabled = false;
      switchMode('compat');
      runOriginalStats1000();
      requestAnimationFrame(animate);
    } catch (err) {
      status.className = 'status-pill error';
      status.lastElementChild.textContent = `Wasm 로드 오류: ${err.message || err}`;
      console.error('[CompareLab]', err);
    }
  }

  window.BallPhysicsCompareLab = {
    COMPAT_PRESETS,
    RAW_PRESETS,
    switchMode,
    selectPreset,
    runAllScenarios,
    runOriginalStats1000,
    getState: () => ({
      wasmReady: state.wasmReady,
      mode: state.mode,
      presetId: state.presetId,
      solverMode: state.solverMode,
      metrics: state.metrics,
      batchResults: state.batchResults,
      origStats: state.origStats,
    }),
  };

  init();
})();
