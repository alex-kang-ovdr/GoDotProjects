# Phase 6: Godot 4.7.2 / PlayForge 기반 MOBA 프로토타입 아키텍처 설계 (`Forge-Games-HoS`)

작성일: 2026-11-29  
대상 엔진: PlayForge 커스텀 Godot **4.7.2** (`tools/engine/engine-ssot.json` → `playforge-4.7.2-0c65b1f3`, 웹 SingleThreaded + 모바일/웹 Jolt 핫 5파일 `-O3`)  
대상 소유 경로 (`owners.json`): `forge/Templates/hos/**`, `forge/Tests/hos*.test.cjs`, `games/forge-hos/**`, `docs/game-research/hos/**`, `references/hos/**`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (PlayForge 플랫폼 자산 및 제약 조건)

1. **커스텀 Godot 4.7.2 포크 (`tools/engine/engine-ssot.json`)**:
   - 기반: Godot `4.7.2-stable`, 커스텀 포크 커밋 `0c65b1f3b64cc40ffe8793b870a910a23e2850bf` (`module_playforge_core_enabled`).
   - 웹/모바일/데스크톱 크로스 타겟 지원 (웹은 SingleThreaded WASM 환경 고려 필요).
2. **기존 PlayForge 멀티플레이·진단 애드온 (`forge/Godot/addons/`)**:
   - `playforge_netframework`: 서버 권한 데디케이티드 서버(DS) 기반 복제·예측·관심영역(AOI) 프레임워크 (`fg_iris_native.gdextension`, `fg_movement_sim.gd`, `fg_predicted_character.gd`, `fg_remote_interpolator.gd`, `fg_interest_filter.gd`, `fg_net_schema.gd`, `fg_replication_bridge.gd`).
   - `playforge_trace`: 프레임·틱 진단 및 성능 프로파일링.
   - `playforge_blender` / `playforge_avatar`: 3D 파이프라인 및 모듈형 캐릭터 연동.
3. **기존 템플릿 규격 (`forge/Templates/brawllabs/` 등)**:
   - 필수 파일: `project.godot`, `metadata.json`, `showcase.json` (schemaVersion 3), `scenes/`, `scripts/`, `assets/`, `tests/*_smoke.gd`.
   - QA 게이트 규칙(`AGENTS.md` 3절): 모든 `*.test.{mjs,cjs,js}`는 `tools/qa/test-catalog.json`에 등록해야 하며 Fast 게이트(`npm run gate`)는 무브라우저·무Godot 순수 Node 계약 테스트로 통과해야 한다.
4. **Phase 0~5에서 확보한 HoS 원본 자산 및 정본 수치**:
   - 로컬 `artifacts/hos-extracted/` 및 Google Drive `HoS` (`12BN6m8b0-Fm5HLK9Covr6Cg53UhzFup_`)에 로직 215개, XML 5,518개, UI 667개, `koKR` 187개, 에셋 146,361개 보관 완료.
   - 핵심 수치 정본: 16Hz 틱, `HeroXPCurve`(Lv 1~30), 23 XP/s 패시브(+요새당 20%), `50*(Lv+5)` 처치 XP, 부활 곡선(15s~70s), 7티어 특성(1/4/7/10/13/16/20), `$HeroBaseMovementSpeed=4.8398`, 탈것(`+30%`), 방어력 캡(`-75`~`+75`), 치유의 샘(`120s CD`, 39% HP / 31.2% MP), `FOV 27.8° / Distance 34 / Pitch 56°`.

---

## 2. 직접 관찰 (원본 SC2/HoS 엔진 vs Godot 4.7.2 구조 차이)

| 영역 | 원본 Heroes of the Storm (SC2 엔진) | PlayForge / Godot 4.7.2 대응 전략 |
|---|---|---|
| **네트워크 모델** | 16Hz 결정론적 락스텝 (`fixed` 고정소수점, 전체 입력 브로드캐스트) | **`playforge_netframework` 서버 권한(Authoritative DS)** + 클라이언트 이동 예측(`fg_predicted_character`) + 원격 보간(`fg_remote_interpolator`) + AOI(`fg_interest_filter`) |
| **데이터 모델** | 5,636개 XML + `parent` 상속 + S-식 `<const>` + `<LevelScalingArray>` | 경량 JSON 카탈로그(`heroes.json`, `abilities.json`, `effects.json`, `buffs.json`, `talents.json`, `battleground.json`) + 런타임 4% 스케일링·특성 패치 엔진 |
| **전투/물리 판정** | 2D 원형 충돌 반경(`Radius`) + 풋프린트(`CFootprint`) + 그리드 길찾기 | **2D XZ 평면 원형/선분/부채꼴 수학 판정** (3D PhysicsBody 과부하 회피) + `NavigationServer3D` (NavMesh) + 경량 분리(Separation) 스티어링 |
| **표현 레이어** | `CActor*` 이벤트 구독 (시뮬레이션과 완전 분리) | 시뮬레이션 `EventBus` 시그널 → `HeroView` / `MinionMultiMesh` / `VFXPool` / `AudioPool` 단방향 바인딩 |
| **에셋 포맷** | `.m3` / `.m3a` / `.dds` (146,361개, 25.59 GB) | 프로토타입은 경량 플레이스홀더/저폴리 `.glb` + `MultiMesh` 우선, 필요 시 오프라인 변환 파이프라인(`.m3` → Blender/Python → `.glb`, `.dds` → WebP/KTX2/PNG)로 참고 에셋 검증 |

---

## 3. 해석/추정

- **락스텝 대신 서버 권한(DS) 선택의 이점**: Godot/GDScript/WASM 환경에서 IEEE-754 부동소수점 교차 플랫폼 100% 결정론 락스텝을 강제하는 것은 유지보수 리스크가 매우 크다. 반면 PlayForge에는 이미 `playforge_netframework`(Iris 스타일 AOI·예측·보간)가 준비되어 있으므로, **20Hz(50ms) 고정 논리 틱 서버 권한 시뮬레이션**을 채택하면 ① 재접속(Rejoin) 즉시 동기화(원본 HoS의 최대 약점이었던 리플레이 빨리감기 재접속 문제 해소), ② 치트 방지(전장의 안개 `fg_interest_filter`로 적 위치 미전송), ③ 웹(WASM)·모바일·데스크톱 크로스플레이를 동시에 달성할 수 있다.
- **저사양 PC / 웹(SingleThreaded WASM) 최적화**: 5v5 영웅(10) + 3라인 돌격병(~42) + 용병/투사체/장판을 60 FPS로 유지하려면, 3D 물리 콜라이더를 유닛마다 붙이지 말고 **순수 XZ 공간 해시 그리드(Spatial Hash Grid)**로 사거리 탐색·충돌 분리·스킬샷 히트를 계산하고, 돌격병·체력바·투사체는 `MultiMeshInstance3D`로 배칭하는 것이 가장 안전하다.

---

## 4. 자체 기획 (Godot 4.7.2 MOBA 프로토타입 설계 및 마일스톤)

### 4.1 디렉터리 및 모듈 아키텍처 (`forge/Templates/hos/`)
```text
forge/Templates/hos/
├── project.godot
├── metadata.json
├── showcase.json
├── data/                         # Phase 1~4 실측 기반 데이터 드리븐 JSON
│   ├── match_rules.json          # XP 테이블(Lv1~30), 부활 타이머, 웨이브/스케일링 주기
│   ├── heroes.json               # 6역할군 스타터 영웅 6종 (스탯·4% 스케일링·7티어 특성)
│   ├── abilities_effects.json    # Q/W/E/R/D/Z/B 스킬 + Damage/Heal/Buff/Projectile/Area 트리
│   └── battleground_v1.json      # 2라인 MVP 전장(요새·성채·핵·치유의 샘·용병 2종·중앙 오브젝트)
├── sim/                          # 순수 시뮬레이션 코어 (헤드리스/DS 실행 가능, Node3D 비의존)
│   ├── match_sim.gd              # 20Hz 고정 틱, MatchClock(35s 관문, 30s 웨이브, 60s 스케일링)
│   ├── xp_talent_system.gd       # 팀 공유 XP, 23 XP/s 패시브, 50*(Lv+5) 역전 보정, 특성 런타임 패치
│   ├── combat_resolver.gd        # 방어력 클램프(-75~+75), %HP 캡(3651), CC/면역 비트마스크
│   ├── effect_runner.gd          # Effect 트리 실행기 (Set / Damage / Heal / Buff / Missile / Area)
│   ├── spatial_grid.gd           # XZ 원형 충돌·분리·사거리 탐색 (O(1) 셀 조회)
│   ├── lane_and_objective.gd     # 돌격병 3/1/3+투석기, 치유의 샘, 용병 캠프, 30s 예고 오브젝트
│   └── bot_ai.gd                 # 6대 목표(DoLane/Attack/HealingWell/Merc/Objective/Retreat) 유틸리티 AI
├── net/                          # playforge_netframework 연동 어댑터
│   ├── hos_net_adapter.gd        # 입력 RPC + 스냅샷 복제(fg_replication_bridge) + 전장의 안개 AOI
│   └── hos_local_loopback.gd     # 싱글/5v5 AI 대전용 제로-오버헤드 로컬 브리지
├── view/                         # 순수 표현 레이어 (sim EventBus 구독)
│   ├── camera_rig.gd             # FOV 27.8°, Distance 34, Pitch 56°, Space/L 잠금, 에지 스크롤
│   ├── hero_view.gd              # 영웅 3D 모델·스킬 인디케이터 스플랫·월드 체력바
│   ├── minion_multimesh.gd       # 돌격병/투사체 MultiMesh 배칭
│   └── hud/                      # PartyFrame, CommandCard, TalentPicker, Minimap+PingWheel, DeathRecap
└── tests/
    └── hos_sim_smoke.gd          # 헤드리스 60초 시뮬레이션 결정성·XP·전투·오브젝트 자동 검증
```

### 4.2 데이터 드리븐 시뮬레이션 파이프라인
```mermaid
flowchart LR
  Input["플레이어 입력 / Bot AI\n(Move, Attack, Q/W/E/R/D/Z/B, Talent)"] --> Sim["MatchSim (20Hz 고정 틱)"]
  JSON["JSON 카탈로그\n(Hero/Abil/Effect/Buff/Talent/Map)"] --> Sim
  Sim --> Combat["CombatResolver\n(Armor -75~+75, CC/면역, %HP Cap)"]
  Sim --> XP["XpTalentSystem\n(공유 XP, 4% 스케일링, 특성 패치)"]
  Sim --> Map["Lane & Objective\n(30s 웨이브, 60s 스케일링, 30s 예고)"]
  Sim --> Net["playforge_netframework\n(DS 복제 · AOI · 예측/보간)"]
  Sim --> Bus["EventBus Signals"]
  Bus --> View["View & HUD\n(FOV 27.8° Camera, MultiMesh, PartyFrame)"]
```

### 4.3 저사양 PC · 웹(WASM) 성능 예산
- **로직 틱 예산**: 20Hz(50ms 주기) 기준 시뮬레이션 CPU 점유 `< 4ms/tick` (Spatial Hash Grid + 0 PhysicsBody per minion).
- **드로우 콜 예산**: 전체 씬 `< 120 draw calls` (돌격병·투사체 `MultiMeshInstance3D`, 지형 1~2 메시, 영웅 10기).
- **메모리 예산 (웹 WASM)**: 총 로드 `< 250 MB` (텍스처 512~1024px WebP/KTX2, 오디오 스트리밍 OGG, 영웅당 경량 GLB `< 2 MB`).

### 4.4 단계별 구현 로드맵 (MVP → 멀티플레이 확장)
| 마일스톤 | 목표 범위 | 완료 검증 기준 |
|---|---|---|
| **M1: 헤드리스 코어 심** | `sim/` 6개 모듈 + `match_rules.json` + 6역할군 영웅 JSON | `hos_sim_smoke.gd` + Node 계약 테스트(`npm run gate` 통과): 35s 관문→30s 웨이브→XP 레벨업→특성 패치→처치/부활→핵 파괴 자동 완주 |
| **M2: 플레이어블 5v5 AI MVP** | `camera_rig` (`27.8°/34/56°`) + 2라인 전장 + `hud/` 6대 모듈 + `bot_ai` | 1인 플레이어 + 9 AI 봇 5v5 완주, 중앙 거점(30s 예고)→푸셔 소환→핵 파괴까지 60 FPS 유지 |
| **M3: 네트워크 멀티플레이** | `playforge_netframework` DS 연동 + 전장의 안개 AOI + 클라이언트 예측 | 2~10클라이언트 동시 접속, 100ms RTT 환경 이동 예측·스킬 판정 동기화 및 재접속 즉시 복구 검증 |
| **M4: PlayForge 템플릿 & Hub 통합** | `showcase.json` + `games/forge-hos/` 웹 익스포트 + `tools/qa/test-catalog.json` 등록 | PlayForge 런처 생성·웹 실행·`npm run gate` 및 브라우저 스모크 통과 |
