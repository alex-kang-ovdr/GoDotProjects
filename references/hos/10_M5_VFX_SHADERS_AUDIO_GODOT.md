# M5 — Godot 4.7.2 플레이어블 5v5 MOBA 비주얼 셰이더 · 3D VFX 연출 · 프로시저럴 사운드 · Zero-Bleed 영웅 전환 리포트

- **대상 프로젝트**: `forge/Templates/hos/` → WebGL2 배포본 `games/forge-hos/Web/` (`v1.1.0`)
- **작성일**: 2026-11-30
- **저작권·위생 원칙**: Git 추적 경로(`forge/Templates/hos/`, `games/forge-hos/`)에는 블리자드 원본 바이너리/텍스처/사운드를 단 1바이트도 포함하지 않으며, 100% 자체 작성한 Godot 4.7 `.gdshader`, GDScript, 순수 코드 기반 프로시저럴 16-bit PCM 오디오만 포함한다.

---

## 1. 확인된 사실 (엔진/빌드/실측 검증 근거)

1. **Godot 4.7.2 GL Compatibility WebGL2 렌더러 제약**
   - `forge/Templates/hos/project.godot`은 `renderer/rendering_method="gl_compatibility"`, `variant/thread_support=false` 단일 스레드 WebGL2 모드로 구성되어 있다.
   - 추가된 4종의 `.gdshader`는 Forward+ 전용 기능이나 외부 텍스처 의존 없이 순수 프로시저럴 GLSL 수학으로 작성되어 `--headless --import`, `--script res://tests/hos_sim_smoke.gd`, `--export-release "Web"` 전 단계를 경고 0건으로 통과했다.
2. **Godot 4.7.2 헤드리스 통합 스모크 실측 결과**
   - 실행 명령: `Godot_v4.7.2-stable_win64_console.exe --headless --path forge/Templates/hos --script res://tests/hos_sim_smoke.gd`
   - 출력: `HOS_SIM_SMOKE_OK ticks=2071 waves=3 order_lv=2 chaos_lv=2 rejoin_bytes=4283 shaders=4 sfx=11 heroes_isolated=6 casts=18 session=7` (종료 코드 `0`, ObjectDB 누수 `0`건).
3. **WebGL2 `v1.1.0` 내보내기 및 라이브 서빙 실측**
   - `games/forge-hos/Web/index.pck`: `115,504` bytes(`v1.0.0`) → `151,760` bytes(`v1.1.0`).
   - `export_presets.cfg`의 `html/head_include`에 `<script src="playhub-godot-shell.js"></script>`를 영구 등록해 재내보내기 시에도 PlayHub 셸 브리지가 유지됨을 확인했다.
   - 로컬 HTTP(`http://127.0.0.1:18136/`) 및 `cloudflared` HTTPS 터널(`https://colour-terrace-hierarchy-need.trycloudflare.com/index.html`) 모두 HTTP `200 OK` 응답 확인.

---

## 2. 직접 관찰 (아키텍처·오류 분석 및 수정 사항)

1. **`HosMatchSim._init_heroes()`의 6번째 영웅(`aegis`) 슬롯 배정 결함 수정**
   - 기존 코드에서 기본 Order 로스터(`vanguard`, `ravager`, `shadowblade`, `arcanist`, `luminary`)에 포함되지 않은 `aegis`를 `player_hero_id`로 지정하면 `order_roster[3]`에 배치되어 플레이어 슬롯(`slot == 0`)에 바인딩되지 않던 결함을 발견했다.
   - `order_roster[0] = player_hero_id`로 수정하고, 6영웅 전체(`F1`~`F6`) 순회 스모크 테스트에서 `sim.heroes[0]["hero_id"] == hid` 계약으로 회귀를 봉쇄했다.
2. **Godot 헤드리스 `Dummy` 오디오 드라이버 ObjectDB 누수 방지**
   - `--headless --verbose` 실행 시 `AudioStreamPlayer.play()`가 `Dummy` 드라이버에서 믹서 스레드 부재로 `AudioStreamPlaybackWAV` 21건을 미회수하는 현상을 관찰했다.
   - `HosSfxSynth`에 `_exit_tree()` 정리와 `AudioServer.get_driver_name() != "Dummy"` 가드(호출 계수 `play_count`는 모든 환경에서 기록)를 적용해 실제 브라우저/데스크톱 WebAudio 재생은 유지하면서 헤드리스 CI 종료 시 누수 `0`건을 달성했다.

---

## 3. 해석 및 추정 (HoS M3 VFX 분석 → 자체 구현 매핑)

- `references/hos/`의 M3 바이너리 분석에서 도출한 핵심 시각 구조(Splat 지상 텔레그래프, 가산 블렌드 UV 스크롤 에너지 셰이더, `PAR_` 3-스톱 컬러 램프 `c1 → c2 → c3`, 팀 컬러 림 라이트 및 상태 글로우, 전환 시 잔류 이펙트/오디오/셰이크 완전 초기화)를 자체 프로토타입에 맞게 경량화해 매핑했다.
- 저사양 PC 및 모바일 브라우저(WebGL2 단일 스레드) 환경에서 드로우콜 폭증을 막기 위해 파티클 256개를 단일 `MultiMeshInstance3D`로 배칭(`MAX_PARTICLES = 256`)하고, 동시 활성 3D 셰이더 이펙트 노드를 40개 상한(`MAX_ACTIVE_EFFECTS = 40`)으로 제한했다.

---

## 4. 자체 기획 및 구현 명세 (M5 신규·개선 구성요소)

| 구분 | 파일 | 핵심 기능 |
|---|---|---|
| 커스텀 셰이더 4종 | `forge/Templates/hos/shaders/hos_splat_telegraph.gdshader` | 원형 지상 AoE·신단 점령 텔레그래프(`progress`, 외곽 틱, 스트로브, `life_fade`) |
| 커스텀 셰이더 4종 | `forge/Templates/hos/shaders/hos_vfx_additive_energy.gdshader` | 이중 하모닉 UV 스크롤 + 프레넬 림 가산 에너지 셰이더(돔/필러/대시 트레일) |
| 커스텀 셰이더 4종 | `forge/Templates/hos/shaders/hos_hero_teamcolor.gdshader` | 영웅 팀컬러 트림, 프레넬 림, 피격 `hit_flash`, 저지 불가/보호 `unstoppable_glow`, 회피 `stealth_alpha` |
| 커스텀 셰이더 4종 | `forge/Templates/hos/shaders/hos_fow_ground.gdshader` | 전장 격자 + 중앙 신단 헤일로 + 플레이어 영웅 좌표 기반 실시간 안개(FoW) 음영 |
| 프로시저럴 사운드 | `forge/Templates/hos/scripts/view/hos_sfx_synth.gd` | 외부 오디오 0개, 22,050Hz 16-bit 모노 PCM `AudioStreamWAV` 11종 큐 합성 + 8보이스 풀 + `stop_all()` |
| 3D VFX 디렉터 | `forge/Templates/hos/scripts/view/hos_vfx_director.gd` | 6영웅 × 4스킬(24종) 3-스톱 팔레트·연출 매핑, 5방향 핑/피격/킬/샘 연출, 결정론적 Zero-Bleed `reset_all()` |
| 아레나·카메라·HUD 통합 | `hos_arena_main.gd`, `hos_camera_rig.gd`, `hos_hud.gd`, `hos_match_sim.gd` | `F1`~`F6` 6영웅 즉시 전환, `F9` 클린 리셋, `M` 오디오 토글, 카메라 셰이크, HUD 실시간 VFX 텔레메트리(`S#N \| FX \| P \| A`) |
| 회귀 테스트 | `forge/Templates/hos/tests/hos_sim_smoke.gd` | M1~M3 전체 계약 + M5 셰이더 4종·오디오 11종·6영웅 18회 스킬 시전 및 전환 Zero-Bleed 전수 검증 |
