# FINAL FANTASY V Pixel Remaster — Phase 16 Unity `AnimationClip`·`TrailRenderer`·셰이더·화면 왜곡 VFX 연출 완전 복원

> 대상: `FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk` (`assets/assetpack/ef_*.bundle` 472/472 전수)
> 작성일: 2026-11-30 · 브랜치: `Forge-Games-FF5`

---

## 1. 확인된 사실 (Verified Facts — APK 472종 번들 전수 포렌식 실측)

### 1.1 APK 472종 `ef_*.bundle` 전체 컴포넌트 실측 분포
APK 내 모든 `ef_*.bundle` 472개를 TypeTree 역직렬화로 전수 스캔한 결과는 다음과 같다.

| Unity ClassID | 컴포넌트 | 총 오브젝트 수 | 포함 번들 수 | Phase 16 복원 상태 |
|---|---|---|---|---|
| 1 / 4 | `GameObject` / `Transform` | 11,261 | 472 / 472 | 계층 Scene Graph (`nodes`) 및 `m_IsActive` 부모 전파 복원 |
| 198 / 199 | `ParticleSystem` / `Renderer` | 8,342 (중복제거 후 전투 2,801) | 448 / 472 | `StartSize3D`(582), `StretchedBillboard`(254), `None`(194 억제), `sorting_order` 통합 정렬 |
| 21 | `Material` (`LastEffectMaster`) | 2,494 | 449 / 472 | UV 스크롤(605 레이어), 2점 그라데이션, `BASE_TO_ALPHA`, `_EmisColor`, `PreMultiplyAlpha` |
| 74 / 91 / 95 | `AnimationClip` / `Controller` / `Animator` | 157 클립 (인스턴스 158) / 310 Animator | 134 / 472 | **`m_StreamedClip`·`m_DenseClip`·`m_ConstantClip`·`pptrCurveMapping` 764개 키프레임 트랙 완전 디코딩** |
| 212 | `SpriteRenderer` | 152 (중복제거 후 전투 71) | 33 / 472 | `AnimationClip` 좌표·스케일·회전·RGBA·FlipX·PPtr 스프라이트 스왑 구동 |
| 96 | `TrailRenderer` | 82 (중복제거 후 41) | 22 / 472 | **리본 궤적·폭 커브·컬러 그라데이션 렌더링 완전 복원** (`ef_ff0_holy` 8기, `ef_ff0_arrow`, 투척기 등) |
| 114 | `EffectPrefab` (`mb_nc=26`) & `EffectProperty` | 1,601 | 336 / 472 | **`usageType`(1/2/3/4)·`delayViewTime`(128건) 및 27종 `ReactitonType` 복원** |

### 1.2 Unity 2019.4 `AnimationClip` 바이너리 포맷 및 `customType=22` 규명
- 전체 157개 `AnimationClip` 중 156개가 `m_MuscleClip.m_Clip.data.m_StreamedClip`에 패킹되어 있으며(26개 `m_ConstantClip`, 9개 `pptrCurveMapping` 스프라이트 스왑 포함), 308/310개의 `Animator`가 로컬 `AnimatorController.m_AnimationClips`에 직접 연결되어 있다.
- `m_StreamedClip.data`의 `uint32` 워드 스트림은 `(time: f32, count: u32, [curveIndex: u32, c0..c3: f32] * count)` 구조로, 각 키프레임 시작 시점(`dt = 0`)의 값은 상수항 `c3`이다.
- `genericBindings[].path`는 `Animator` 부착 Transform을 루트로 한 상대 경로의 `CRC32`이며, `customType == 22` (`kBindMaterialProperty`)는 하위 28비트가 `CRC32(shaderPropertyName) & 0x0FFFFFFF`, 상위 4비트가 채널(`4=.r, 5=.g, 6=.b, 7=.a, 8=float`, 예: `_BaseOffsetX`, `_MOffsetX`, `_Color`)임을 검증했다.
- 대표 소환수·마법의 실측 디코딩 키프레임 사례:
  - **오딘 (`ef_ff5_odin`, 41트랙)**: `t=0.5~1.167s` 후퇴 준비(`x:+110→+125`) → `t=1.167~1.600s` 고속 돌진(`x:+125→-130`) + 잔상 4기(`summon_trail01..04`, `+50/+90/+130/+150`) → `t=1.833~2.333s` 검섬광(`sword_shine`) → `t=3.000~3.167s` 참철검 `slash`(`scaleY: 5→1`)·`spark`(`x:+300→-500`) 활성화 및 수평 `Cutting` 절단.
  - **바하무트 (`ef_ff5_bahamut`, 16트랙)**: `t=1.333s` 본체 반동(`x:+130→+115`)과 동시에 `beam_main`(`m_IsActive: 0→1`, `scaleY: 20→100→50`)·`effects_root` 점화, `t=3.0~3.667s` 오라 방출률 감쇠(`12→0`).
  - **이프리트 (`ef_ff5_ifrit`, 25트랙)**: `ifrit_main` 지중 솟구침(`y:-200→+20`, `0~0.333s`) → 황금빛 `ifrit_add` 점멸 → `root/fire_line1..4` 4기 화염 기둥 3D 나선 공전(`x=±80`) → 상공 퇴장(`y:+20→+200`) + `Raster` 열기 왜곡.
  - **리바이어선 (`ef_ff5_leviathan`, 18트랙)**: `wave01`(`1.0s`), `wave02`(`1.5s`), `wave03`(`2.167s`), `foam_general`(`1.733s`) 순차 활성화 후 전장 횡단(`x:+330→-450`).
  - **홀리 (`ef_ff0_holy`, 11트랙 + `TrailRenderer` 8기)**: `EF_FF5_Holy_root`가 `y:+60→0` 하강하며 `localEulerAnglesRaw.z: 0°→600°` 고속 회전, 자식 8기(`EF_FF5_Holy_a..h`)가 반경 `35→12`로 수렴하며 `0.5s` 리본 궤적을 그림.

### 1.3 근본 결함 2건 발견 및 수정 (Sub-Prefab 에디터 오프셋 & 초기 비활성 레이어 삭제 버그)
1. **Unity 프리팹 에디터 스테이징 오프셋 (`y = -800 / -1620`)**:
   - Square Enix 아티스트가 `EffectPrefab` 하위 서브 프리팹(`mb_nc == 26`, 예: `EF_FF5_Odin_W00_4`, `EF_FF5_Odin_W01_0`)을 Unity 씬 뷰에서 겹치지 않게 `y = -800`, `-1620`에 배치해 두었으며, 런타임에는 각 서브 프리팹을 원점 `(0, 0, 0)`에 독립 인스턴스화한다.
   - 기존 `extract_vfx.py`는 이 에디터 오프셋을 자식 좌표에 누적하여 다수의 소환수·이펙트가 하단으로 치우쳤으나, `is_sub_prefab_root` 판별 시 로컬/월드 원점을 `(0, 0, 0)`으로 초기화하여 오딘(`y=15.0`) 등 전체 472종 좌표를 원작과 동일하게 복원했다.
2. **`AnimationClip`으로 활성화되는 초기 `m_IsActive=0` 레이어 누락 수정**:
   - 기존 `build_skill_catalog_web.py`가 `active == False` 레이어를 일괄 제외하여 `ef_ff5_bahamut` 등 애니메이션 타임라인 도중 켜지는 핵심 레이어가 제외되는 문제가 있었다. `_is_layer_reachable()`에서 본인 또는 조상 노드에 `active` 애니메이션 트랙이 존재하는 레이어를 모두 보존하고, 사용되지 않는 아티스트 초안 노드(`ef_ff5_leviathan`의 `wave04`/`wave05`)만 정확히 제거하도록 수정했다.
3. **Sub-Prefab `usageType` (1=Whole / 2=Return / 3=Shot / 4=Hit) & `delayViewTime` (128건)**:
   - `ef_ff0_arrow`(Shot `u=3` + Trail → Hit `u=4, dv=0.36s`), `ef_ff0_drain`/`ef_ff0_osmose`(Target→Caster 흡수 귀환 `u=2, dv=1.0s`), `ef_ff0_aeroga`(`dv=1.3s`) 등의 단계별 비행 궤적과 지연 타이밍을 100% 복원했다.

---

## 2. 직접 관찰 (Direct Observations — 자동 검증 실측)

- [extract_vfx.py](file:///D:/Github/GoDotProjects-worktrees/Forge-Games-FF5/references/ff5/scripts/extract_vfx.py) v3 실행 (`18.99s`): `472/472` 번들, `158` 클립, `764` 키프레임 트랙, `41` `TrailRenderer`, `404` 전투 `size3D`, `286` 전투 UV 스크롤, `missing = 0`.
- [build_skill_catalog_web.py](file:///D:/Github/GoDotProjects-worktrees/Forge-Games-FF5/references/ff5/scripts/build_skill_catalog_web.py) 실행: `data/vfx.json` `4.81 MB` (전체 472종: `StartSize3D` 582레이어, `StretchedBillboard` 254레이어, UV 스크롤 605레이어, 텍스처 PNG 435종).
- [verify_ff5_phase16.py](file:///C:/Users/taru0/.gemini/antigravity/brain/9b20927b-df9b-4ae6-9738-6ea5814c6ff8/scratch/verify_ff5_phase16.py) 및 [verify_ff5_phase15.py](file:///C:/Users/taru0/.gemini/antigravity/brain/9b20927b-df9b-4ae6-9738-6ea5814c6ff8/scratch/verify_ff5_phase15.py) **전 항목 PASS (0 failures)**:
  - 오딘(`41`트랙·`y=15.0`), 바하무트(`16`트랙·비활성 활성 레이어 보존), 리바이어선(`18`트랙·`wave01~03+foam` 4개 활성 트랙), 이프리트(`25`트랙+`Raster`), 홀리(`8` 트레일+`600°` 회전), 화살(`Shot`+`Trail`+`0.36s` 지연 `Hit`), 드레인(`Return` `1.0s`) 전부 정합 확인.
  - JS 5개 파일 구문 밸런스 오류 0건, DOM ID 불일치 0건, 로컬(`18550`)·Cloudflare Tunnel HTTP 200, `owners.json` 위반 0건.

---

## 3. 해석·추정 (Interpretations & Rendering Notes)

- Unity Pixel Remaster 2D 전투 카메라 좌표계(`±330 × ±200` 픽셀 단위, `PPU = 1.0`)는 `STAGE_SCALE = 0.66`을 적용할 때 `512 × 200` 웹 전투 스테이지의 화면 진입/이탈 경계와 정확히 일치한다.
- `ef_ff0_blizzard`/`ef_ff0_blizzara` 2개 번들에만 포함된 `MeshRenderer`(10개)는 3D 얼음 메쉬 대신 동일 번들의 `ParticleSystem`·`AnimationClip` 레이어가 2D 캔버스에서 주요 비주얼을 담당하므로 별도 WebGL 파이프라인 없이 2D로 깔끔히 재현된다.

---

## 4. 자체 기획 및 구현 (Web VFX Engine v3 & 레이어·애니메이션 인스펙터)

- **[ff5-vfx-player.js](file:///D:/Github/GoDotProjects-worktrees/Forge-Games-FF5/docs/game-research/ff5/skill-preview/ff5-vfx-player.js) v3**:
  - 60fps 계층 Scene Graph + `AnimationClip` 커브 평가기 (`pos`, `scale`, `rot_z`, `active` 스텝홀드, `col_r/g/b/a`, `flip_x`, `rate`, `p_alpha`, `uv_ox/oy`, `sprite` PPtr 스왑)
  - `SpriteRenderer` + `TrailRenderer` + `ParticleSystem` 통합 `sorting_order` 인터리빙 렌더링
  - `StretchedBillboard`(속도 벡터 정렬 + 길이/속도 스트레치), `StartSize3D`(비균일 W×H), `render_mode=5`(`None`) 억제, 타일드 UV 스크롤(`_BaseScrollX/_BaseScrollY`), `_EmisColor` 글로우 베이커
  - 오프스크린 캔버스 기반 **실제 픽셀 변위 `ReactitonType` 화면 연출**: SNES 수평 주사선 `Raster` 열기/수면 왜곡, 오딘 참철검 실시간 화면 수평 절단(`Cutting`), `Mosaic` 픽셀화, `OverrideColor`/`HollowColor`, `ShakeEntity`/`MoveEntity`/`MoveCharaV2` 타깃 진동
- **스튜디오 4번째 탭 `🎛 VFX 레이어·애니` ([index.html](file:///D:/Github/GoDotProjects-worktrees/Forge-Games-FF5/docs/game-research/ff5/skill-preview/index.html), [styles.css](file:///D:/Github/GoDotProjects-worktrees/Forge-Games-FF5/docs/game-research/ff5/skill-preview/styles.css), [battle-sim.js](file:///D:/Github/GoDotProjects-worktrees/Forge-Games-FF5/docs/game-research/ff5/skill-preview/battle-sim.js))**:
  - `1.0x / 0.5x / 0.25x` 슬로우모션 배속, `⏸ 일시정지 / ▶ 재개`, 개별 레이어 `[👁 숨김]` / `[S 솔로]` 토글, 실시간 텍스처 썸네일, 셰이더·서브프리팹 플래그(`3D크기`, `UV스크롤`, `스트레치`, `투사체(S)`, `흡수(R)`, `애니활성`) 및 `AnimationClip` 트랙 요약 제공.
