# Phase 17 — Unity Shuriken 고급 모듈 5종·Dissolve·무기 전용 VFX·12포즈/개구리·미니멈 스프라이트·보스 소멸 연출 및 프레임 스크러버 복원

- **작업 브랜치**: `Forge-Games-FF5`
- **분석 대상 원본**: `FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk` (Unity 2019.4, `ef_*.bundle` 472종, `weapon.csv` 108종, `bc_ff5_*` 전투 캐릭터 스프라이트)
- **스키마 버전**: `ff5_vfx_choreography_v4` (`artifacts/ff5/vfx/vfx_catalog.json`, `artifacts/ff5/skill-preview/data/vfx.json`)

---

## 1. 확인된 사실 (APK 바이너리·CSV·번들 실측)

### 1.1 Shuriken 고급 모듈 5종 및 `DISSOLVE_ON` 셰이더 전수 추출 (`472/472 ef_*.bundle`)
`references/ff5/scripts/extract_vfx.py`(v4)로 APK 내 전체 472종 `ef_*.bundle`(전투 339종 + 이벤트/필드 133종)을 전수 디코딩하고, `build_skill_catalog_web.py`로 웹 런타임용 `data/vfx.json`(4.95 MB)을 패키징해 실측한 결과는 다음과 같다.

| Unity Shuriken / Shader 기능 | v4 JSON 키 | 전투 339종 실측 (`vfx_catalog.json`) | 전체 472종 웹 번들 (`data/vfx.json`) | 대표 적용 VFX 실측 예시 |
|---|---:|---:|---:|---|
| `ClampVelocityModule` (속도 감쇠·상한) | `cv` (`dampen`, `drag`, `limit`) | **513** | **719** | `ef_ff0_holy`(19), `ef_ff0_blizzaga`(8), `ef_ff0_meteor`(7), `ef_ff0_firaga`(6), `ef_ff5_bahamut`(3), `ef_ff5_ifrit`(3) |
| `NoiseModule` (유기적 난류 변위) | `ns` (`str`, `freq`, `spd`, `pos`) | **163** | **299** | `ef_ff0_firaga`(4), `ef_ff5_ifrit`(2) |
| `TrailModule` (파티클 개별 리본 궤적) | `ptl` (`ratio`, `life`, `w`, `inherit`, `col`) | **65** | **203** | `ef_ff0_holy`(1), `ef_ff0_firaga`(1) |
| `ForceModule` (외력 가속 커브) | `frc` (`x`, `y` MinMaxCurve) | **34** | **36** | 바람·수류·낙하형 연출 레이어 |
| `SubModule` 부모 트리거 (Birth/Death) | `subs` (`nid`, `type`, `prob`) | **219** | **298** | `ef_ff0_holy`(2), `ef_ff5_bahamut`(1), `ef_ff0_flare`(1), `ef_ff0_meteor`(1), `ef_ff0_firaga`(1) |
| `SubModule` 자식 타깃 레이어 | `subt: 1` | — | **727** (참조 누락 **0건**) | `ef_ff0_holy`(10), `ef_ff0_meteor`(8), `ef_ff0_flare`(4), `ef_ff0_firaga`(4), `ef_ff5_bahamut`(3) |
| `LastEffectMaster` `DISSOLVE_ON` | `m.dis: 1` | **508** | **753** | `ef_ff5_phoenix`(16), `ef_ff5_leviathan`(6), `ef_ff0_firaga`(4), `ef_ff0_holy`(2), `ef_ff0_flare`(2) |

- `SubModule` 대상 `ParticleSystem`의 `m_PathID`를 씬 그래프 `nid`로 해석해 `sub_emitters`(`subs`)와 `is_sub_target`(`subt: 1`)로 양방향 연결하였다.
- 초기 `m_IsActive == 0`인 서브이미터 자식 레이어가 웹 번들러의 비활성 프루닝에서 탈락하지 않도록 `_is_layer_reachable()`에 `layer.get("is_sub_target", False)` 보존 규칙을 추가하여 472종 전수 기준 **깨진 `subs.nid` 참조 0건**을 달성하였다.

### 1.2 무기별 원작 피격 VFX (`weapon.csv`)
- `weapon.csv` 108종 전부에 `battle_effect_asset_id`가 존재하며, 전투 시뮬레이터 22종 대표 무기에 대해 100%(`22/22`) `vfx_name` 매핑 및 `data/vfx.json` 실존 검증을 완료하였다.
- 확인된 고유 무기 VFX 번들 12종:
  `ef_ff0_arrow`, `ef_ff0_hitcrescentlyellow`, `ef_ff0_hitcrescentsblue`, `ef_ff0_hitsblue`, `ef_ff0_hitslashdownblue`, `ef_ff0_hitslashlblue`, `ef_ff0_hitslashllwhite`, `ef_ff0_hitslashlwhite`, `ef_ff0_hitsred`, `ef_ff0_hitwhite`, `ef_ff4_hitsoundorange`, `ef_ff5_throwaxewhite`.

### 1.3 전 캐릭터 12포즈 및 개구리/미니멈 특수 상태 스프라이트 (`bc_ff5_*`)
- 기존 9포즈에서 누락되어 있던 **3개 전투 포즈**(`Dying_00` 빈사 무릎 꿇기, `RightAttack_00` / `RightAttack_01` 이도류 오른손 휘두르기)를 추가해 5인 주인공(`p001` 바츠~`p005` 쿠루루) × 22직업 전수 **12포즈 = 1,320개 PNG**(`job_sprites` 264 + `party_job_sprites` 1,056)를 번들링·실존 검증하였다.
- 원작 변신 상태 폴더 `bc_ff5_p001_t..p005_t`(개구리/Toad) 및 `bc_ff5_p001_m..p005_m`(미니멈/Mini)에서 각 5포즈(`Default_00`, `Damage_00`, `Down_00`, `LeftAttack_00`, `Win_00`) **총 50개 PNG**를 `battle_sim.party_status_sprites`로 추출·번들링하였다.

---

## 2. 직접 관찰 및 검증 결과

| 검증 스위트 | 결과 | 핵심 확인 항목 |
|---|---|---|
| `verify_ff5_phase17.py` | **0 failures (ALL PASS)** | `v4` 스키마·472종 `vfx.json`(4.95 MB)·5종 Shuriken 모듈 & `DISSOLVE_ON` 카운트·`SubModule` 참조 누락 0건·1,320개 12포즈 PNG·50개 Toad/Mini PNG·22/22 무기 VFX·5개 JS 구문/괄호 균형 0에러·69개 DOM ID 정합성·로컬/Cloudflare Tunnel HTTP 200·`owners.json` 위반 0건 |
| `verify_ff5_phase16.py` | **0 failures (ALL PASS)** | 158 `AnimationClip`·764 키프레임 트랙·41 `TrailRenderer`·오딘 원점 교정·바하무트/리바이어선 비활성 애니메이션 레이어 보존·홀리 8리본·애로우 투사체·드레인 역방향 회귀 통과 |
| `verify_ff5_phase15.py` | **0 failures (ALL PASS)** | 536 SE 무클리핑(`0/536`)·CRC-16 `60,813/60,813`·12곡 BGM·7종 실음 영창 SE·404 텍스처 무결성 회귀 통과 |

- **생략된 검증**: 현재 셸 환경에 Node.js 24 바이너리가 설치되어 있지 않아 `npm run gate` / `node --check`는 미실행하였으며, Python 기반 JS 렉서/괄호 균형 검사 + DOM ID 대조 + `owners.json` 검증 + 로컬/외부 HTTPS 엔드포인트 HTTP 200 검증으로 대체 확인하였다.

---

## 3. 해석·추정 및 런타임 근사 (Canvas 2D 구현 설계)

- **Shuriken 5종 모듈 Canvas 2D 물리 모델** (`docs/game-research/ff5/skill-preview/ff5-vfx-player.js` v4):
  - `ClampVelocityModule`: Unity `dampen`과 `drag`를 지수 감쇠 `Math.pow(1 - damp, simDt * 18)`로 환산하고 `limit` 속력 상한을 2D 스테이지 픽셀 스케일로 클램핑한다.
  - `NoiseModule`: 3D Simplex/Perlin GPU 노이즈 대신 파티클별 고정 시드 기반 2D 삼각 컬(curl) 난류 변위로 근사해 60fps Canvas 2D에서 프레임 드롭 없이 유기적 흔들림을 재현한다.
  - `TrailModule`: 선택된 파티클(`ratio`)에 최대 10점 링 버퍼를 유지하며 파티클 색상 상속(`inherit`) 및 폭 테이퍼링(`w`)으로 꼬리 리본을 렌더링한다.
  - `SubModule`: `subt === 1` 자식 레이어의 시간 기반 자율 방출을 억제해 `t=0` 중복 폭발을 차단하고, 부모 파티클 생성(`type === 0`)·소멸(`type === 2`) 좌표에서 자식 버스트를 스폰한다(재귀 깊이 상한 2).
  - `DISSOLVE_ON`: 셰이더 텍스처 알파 컷오프 대신 수명 후반(`frac > 0.52`) 2차 감쇠 페이드 및 미세 축소(`0.84~1.0`)로 경계 용해를 표현한다.

---

## 4. 자체 기획 및 시뮬레이터 UI 확장

- **무기별 원작 물리 공격 VFX 연동** (`battle-sim.js`): `resolveSkillVfxName(skill, profile, caster)`가 물리 공격 시 장착 무기의 `weapon.vfx_name`(활→화살 투사체, 엑스칼리버→푸른 대참격, 아폴로의 하프→음파 충격 등)을 우선 재생하도록 연결하였다.
- **12포즈·변신·상태이상 시각 연출** (`battle-sim.js`):
  - HP 25% 이하 빈사 시 `Dying_00` 무릎 꿇기 자동 전환, 이도류 연타 시 홀수/짝수 타격마다 `LeftAttack` ↔ `RightAttack` 양손 교차 스윙 적용.
  - `toad`/`mini` 상태 시 원작 `bc_ff5_p00*_t/m` 스프라이트 즉시 교체 + `float`(부유), `petrify`(석화 그레이스케일), `poison`(보라 오라 점멸), `sleep`(`Zzz`), `confuse`(공전 별) 시각 오버레이 추가.
- **원작 스타일 적·보스 격파 주사선 소멸 연출** (`_drawDisintegratingSprite`): 일반 적(1.15s)·보스/네오 엑스데스 대형 백드롭(2.5~2.6s) 격파 시 즉시 사라지지 않고, 2px 수평 주사선 스트립이 적홍·주황 섬광 및 상승 불티 파티클과 함께 상단부터 분해되며 `SWAV_ff0_se039_boss_dead.wav` / `SWAV_ff0_se038_dead02.wav`와 동기화된다.
- **인터랙티브 프레임 스크러버 & ±1f 스텝 분석기** (`index.html`, `styles.css`, `battle-sim.js`, `ff5-vfx-player.js`):
  - `🎛 VFX 레이어·애니` 탭에 타임라인 슬라이더(`#studioVfxScrub`), `⏮ -1f` / `⏭ +1f` 30fps 단위 스텝 버튼, 실시간 타임스탬프(`#studioScrubTime`)를 추가하고, `seekPrimaryTo()`가 `t=0`부터 고정 스텝(`1/30s`)으로 결정론적 재시뮬레이션하여 임의 시점의 파티클·서브이미터·트레일·AnimationClip 프레임을 정밀 관찰할 수 있게 했다.
  - 각 PS 레이어 행에 v4 모듈 배지(`드래그`, `노이즈`, `파티클트레일`, `외력`, `서브이미터`, `서브타깃`, `디졸브`)를 표시한다.
