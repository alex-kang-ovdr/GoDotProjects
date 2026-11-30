# Phase 19: FF5 Pixel Remaster VFX v6 심층 추출·렌더링 복원 (`NOISE_ON`/`POLAR_ON` · 179 3D 메쉬 · 6종 실제 `encount_*` · 877 애니메이션 트랙 · 상태이상 PNG)

작성일: 2026-11-30  
브랜치 / 워크트리: `Forge-Games-FF5` (`d:\Github\GoDotProjects-worktrees\Forge-Games-FF5`)  
원본 패키지: `FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk` (Unity 2019.4.19f1 / IL2CPP)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 명확히 구분해 기록한다.

---

## 1. 확인된 사실 (바이너리·번들·스키마 실측)

### 1.1 APK 내 Unity VFX 번들 478종 전수 및 상태이상 스프라이트 추출
- 기존 `ef_*.bundle` 472종(전투 339종 + 이벤트/필드 133종) 외에 APK `assets/assetpack/`에 존재하는 **실제 전투 인카운터 VFX 번들 6종(`encount_*.bundle`)**을 모두 추출·복원하여 총 **478/478종(`missing=0`)** Unity VFX 번들을 `ff5_vfx_choreography_v6` 스키마로 통합했다.
  - `encount_bossec`: ParticleSystem 13레이어 + SpriteRenderer 2레이어 + `AnimationClip` 1종 + 내장 텍스처(`EF_Flash12_YN.png`, `EF_Flash13_YN.png`, `EF_bossGradation00_NY.png` 등)
  - `encount_dungeon`: ParticleSystem 8레이어(7종 파쇄 3D 메쉬 포함) + SpriteRenderer 3레이어 + `AnimationClip` 1종 (`EF_white_NY.png`)
  - `encount_boss` (`solid.png`), `encount_edblack` (`EF_Gradation08_NY.png`), `encount_white` (`EF_white_NY.png`), `encount_screenscale`
- 순수 Python Khronos **ETC1 (`TextureFormat = 34`, `ETC_RGB4`)** 블록 디코더(`_decode_etc1_rgb4`)를 `unityfs_core.py`에 추가하여 인카운터 번들 내장 ETC1 텍스처(`EF_white_NY_01.png` 64×64 등)를 외부 바이너리 없이 PNG로 복원했다.
- `condition_effect_assets_all_*.bundle`에서 FF5 상태이상 전용 RGBA32 스프라이트 **3종**을 추출·웹 배포했다:
  - `Common_Conditon_Effect_Blind.png` (32×10, 암흑 선글라스)
  - `Common_Conditon_Effect_Poison.png` (32×32, 독 거품)
  - `Common_Conditon_Effect_Venom.png` (32×32, 맹독 거품)

### 1.2 Unity `AnimationClip` 미해독 해시 11종 전수 해독 (+113 트랙)
- Unity `customType=22` 머티리얼 프로퍼티 CRC-32 해시 9종과 `customType=27` `ParticleSystem` 프로퍼티 해시 2종을 역산 해독했다:
  - `0x4daf8b71` / `0x5daf8b71` / `0x6daf8b71` / `0x7daf8b71` → `_Color.r` / `_Color.g` / `_Color.b` / `_Color.a`
  - `0x87f7950a` → `_BaseOffsetX`
  - `0x8a934582` → `_MOffsetX` (마스크 X 오프셋)
  - `0x8c7dfa70` → `_MTileX`
  - `0x8e0a433c` → `_AEmission` (발광 강도 애니메이션, PS/Trail/Sprite 전반 33트랙)
  - `0x8ecb53bf` → `_DissolveOffset` (디졸브 임계값 애니메이션)
  - `ParticleSystem` `1451932078` → `simulationSpeed` (`sim_spd`), `925582877` → `looping`
- 결과: 전투/이벤트/인카운터 전체에서 디코딩된 `AnimationClip`은 **158클립 / 764트랙 → 165클립 / 877트랙(+113트랙)**으로 확장되었다.

### 1.3 3D 이펙트 메쉬 179종 · `LastEffectMaster` 잔여 셰이더 5종 · Shuriken 공간/형상 · `RasterStatus`
- `effects_meshes_assets_all_*.bundle`에서 **179종 3D 이펙트 메쉬**의 `path_id → mesh_name` 인덱스를 구축하고, `render_mode == 4` (Mesh Particle) 레이어 **466개(전투 334개)**를 10개 실루엣 아키타입(`chain`, `cylinder`, `dome`, `plane`, `ring`, `rock`, `slash`, `spike`, `spiral`, `wave`)으로 매핑했다.
- `LastEffectMaster.shader` 잔여 키워드 5종을 번들 전수 추출 및 `vfx.json`에 패킹했다:
  - `NOISE_ON` (`m.nt`, `m.nsc`, `m.nscr`): **592레이어** (고유 노이즈 텍스처 14종, 누락 0건)
  - `POLAR_ON` (`m.pol`): **25레이어** (`ef_ff5_gravity`, `ef_ff5_graviga`, 크리스탈/이벤트 소용돌이 등)
  - `ALPHA_REDUCTION_ON` (`m.ar`): **60레이어**
  - `SCALE_WITH_ALPHA_ON` (`m.swa`): **117레이어**
  - `MASK_SCROLL_ON` (`m.msc`): **128레이어**
- Shuriken `ShapeModule` 및 `SimulationSpace` 실측:
  - 빈 링 방출(`radiusThickness < 1.0`): **1,157레이어**(전투 875)
  - 부채꼴 부분 호 방출(`0 < arc < 360°`): **242레이어**(전투 124)
  - `SimulationSpace` World(`moveWithTransform == 1`, `wsp: 1`): **210레이어**(전투 145) vs Local 부착 방출
- `EffectProperty` `RasterStatus` 실측 파라미터(`[frequency, amplitude_x, amplitude_y, speed]`): **16개 `Raster` 컨트롤러** 전원 추출(예: 이프리트/피닉스 `[0.1, 3.0, 1.0, 2.0]`, `[0.5, 3.0, 0.0, 6.0]`).

---

## 2. 직접 관찰 (자동화 전수 검증 결과)

- `extract_vfx.py` 실행 결과 (`ff5_vfx_choreography_v6`, `14.8s`):
  - `339 battle + 133 event + 6 encount = 478/478 (missing=0)`
  - `indexed_effect_meshes = 179`, `total_anim_clips = 165`, `total_anim_tracks = 877`
  - `condition_effect_pngs = 3` (`Blind` 32×10, `Poison` 32×32, `Venom` 32×32)
- `build_skill_catalog_web.py` 재번들링 결과:
  - `vfx_total_bundled = 478` (`339` battle + `139` extra/encount), `vfx_pngs = 447`, `web_se_wavs = 527`, `web_bgm_wavs = 21`
  - 참조된 439종 VFX/마스크/노이즈/인카운터 텍스처 전수 배포 확인(`missing = []`, 유일한 Crunched 텍스처 `EF_Wind01_SA.png`는 기존대로 런타임 `EF_Wind03_SA.png` 폴백).
- `verify_ff5_phase19.py`: **77/77 PASS (0 failures)**
  - `ff5-vfx-player.js`(1,943줄), `battle-sim.js`(3,911줄) 등 5개 JS 파일 구문/괄호 밸런스 0오류, `docs/` ↔ `artifacts/` 바이트 단위 100% 동기화, DOM ID 누락 0건.
  - 로컬 서버(`http://127.0.0.1:18550/`) 및 외부 Cloudflare 터널(`https://courage-marina-findlaw-badge.trycloudflare.com/`) HTTP 200 확인(신규 인카운터·상태 PNG 포함).
  - `owners.json` `Forge-Games-FF5` 소유권 위반 0건.
- `verify_ff5_phase18.py` 회귀 검증: **65/65 PASS (0 failures)**.
- 미실행 검증: 본 셸 환경에 Node.js 24 바이너리가 없어 `npm run gate` / `node --check`는 미실행(대신 Python JS 파서·DOM 무결성·`owners.json` 정적 검사로 대체 검증).

---

## 3. 해석/추정

- Canvas 2D 오프스크린 베이커에서 `POLAR_ON`(직교→극좌표 UV 재매핑)과 `NOISE_ON`(`_NoiseTex` R/G 채널 기반 픽셀 UV 변위)을 정적 텍스처 베이킹 단계에 통합하고, `nscr`(노이즈 스크롤)은 렌더링 시 위상 오프셋으로 근사했다. Unity GPU 프래그먼트 셰이더의 프레임 단위 동적 노이즈 UV 변위와 완전히 동일한 픽셀은 아니지만, 모바일/저사양 Canvas 2D 60fps 제약을 지키면서도 그라비가/크리스탈 소용돌이 및 불꽃/수면 일렁임의 시각적 인상을 충실히 재현한다.
- 3D `Mesh` 파티클(466레이어)은 2D Canvas 환경에서 3D 정점 투영 대신 10종 아키타입별 종횡비·회전 스케일(`cylinder`/`chain` 세로 1.85×, `wave`/`slash` 가로 1.38~1.55×, `spike` 1.6× 등)로 근사 렌더링했다. 향후 Godot 4.7.2 이식 시에는 `effects_meshes_assets_all`의 실제 정점/UV를 직접 로드해 3D MeshInstance/GPUParticles3D로 대체할 수 있다.
- Local vs World `SimulationSpace`는 프레임 간 에미터의 월드 좌표 변화량 `(dxW, dyW)`을 Local 파티클 및 트레일 버퍼에 누적 이동시키는 방식으로 구현했으며, 서브이미터 타깃(`subt === 1`)은 부모 사망 위치에 독립 생성되므로 이동 추적에서 제외했다.

---

## 4. 자체 기획 (웹 프리뷰·스튜디오 통합 및 후속 과제)

- **웹 전투 시뮬레이터(`battle-sim.js`) 실전 통합**:
  - 전투 진입(`startBattle(true)`) 시 기존 전환 연출과 함께 추출된 실제 `encount_${encountType}` Unity VFX(`encount_bossec` 등)를 동시 재생하도록 연동했다.
  - 파티 캐릭터의 암흑(`blind`)·독(`poison`)·맹독(`venom`) 상태이상 렌더링에 실제 `condition_effect_assets_all` PNG 스프라이트(눈 위 선글라스 / 떠오르는 독 거품)를 적용했다.
  - 대표 쇼케이스 드롭다운에 `ef_ff5_graviga`(극좌표 소용돌이), `ef_ff5_lastbossend`(네오 엑스데스 소멸), `encount_bossec`, `encount_dungeon` 4종을 추가하고, `🎛 VFX 레이어·애니` 인스펙터에 `노이즈왜곡`·`극좌표`·`마스크스크롤`·`감알파`·`알파스케일`·`메쉬:<타입>`·`월드`·`링`·`호:<각도>°` 및 `raster` 실측 배지를 표시했다.
- **후속 과제(Godot 4.7.2 이식 단계)**:
  - `effects_meshes_assets_all` 179종 메쉬 정점/법선/UV 추출 및 `LastEffectMaster.gdshader` 포팅을 통해 PlayForge / Godot 4.7.2 템플릿(`forge/Templates/ff5/`)으로 이식.
