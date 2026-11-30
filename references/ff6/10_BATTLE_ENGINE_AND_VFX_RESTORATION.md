# Final Fantasy VI Pixel Remaster 전투 로직·VFX 프리팹·AI VM 원작 복원 리포트

작성일: 2026-11-29  
근거 원본:
- `d:\games\FINAL-FANTASY-VI-PIXEL-REMASTER-APK-1.0.1.apk` (`781`개 `ef_*` VFX AssetBundle + `effects_textures_assets_all`)
- `artifacts/ff6-extracted/logic/il2cpp/global-metadata.dat` (`StringLiteral [1519..1820]` Square Enix 디버그 수식 로그 원문)
- `artifacts/ff6-extracted/logic/il2cpp/disasm_ff6_core_annotated.asm` (`CalcExecuteFF6`, `CalcExecuteCorrection`, `BattleProgressATBFF6`)
- `artifacts/ff6-extracted/logic/scripts/script_editor/common_master.json` (`95`종 Monster AI VM 오퍼코드 정식 스펙)

---

## 1. 추가 데이터·에셋 추출 성과 (실측, 오류 `0`건)

| 항목 | 산출 경로 (`artifacts/ff6-extracted/`) | 수량 | 세부 내용 |
|---|---|---:|---|
| **Unity VFX 프리팹 JSON (v6 스키마)** | `assets/effects_prefabs/*.json` | **`781`개** | 정본 `EffectPrefab` + 동적 서브 프리팹(`CreatePrefab(21)`/`Curve(11)`/`Follow(23)`) + **`TrailRenderer(96)` 30건**(8색 무기 베기 궤적·스트라고스 `Traveler`·`Silence` — 빈 무기 프리팹 `0`건!) + **`ParticleSystem.SubModule` 953링크**(`Birth`/`Death`/`Collision` 서브 이미터) + **`VelocityModule` `Orbital`/`Radial` 208건** + **풀 6-튜플 `UVModule` 멀티사이클 플립북** → **`6,638` 이미터 + `115` SpriteRenderer + `30` TrailRenderer** + 연출 리액션 `2,112`건(`DAMAGE_CALC` 32종·`MoveCharaMulti`·`MoveCharaV2Target`·`Dissolve`·`MovePosition`·`CameraShakeStop`) + 공식 `sound_delay_list` 동기화 SE 큐(`464`종) |
| **전투 VFX 통합 DB (v6 스키마)** | `data/compiled/battle_vfx_db.json` | **`690`종 (`7,410 KB`)** | `battle_effect_asset.csv` 691개 중 690개 매핑(`99.86%`) + `ef_ff6_trailslash01*` 8색·`ef_ff6_white`/`black`/`summon`/`dance`/`startaction*` 포함, `Effects/Textures/`·`Sprites/` **`1,013/1,015` 매칭**, `se_asset.csv` **`649/649` (`100.0%`) WAV 복호화 완료** (`1,377` WAV 인덱싱) |
| **전투 엔진 통합 DB (v6)** | `data/compiled/battle_engine_db.json` | **`1,228 KB`** | 14인 영웅(`Chara/Face/FA_FF6_P001..P014` 초상화 포함)·`growth_curve`·**`exp_table.csv` 99레벨 정본 경험치표**·91 무기(`weapon_attack_sound_ids` 투척/적중 8종 SE + 25% 추가마법)·**128종 실측 방어구/액세서리(`armor.csv`: 방패 15·투구 27·갑옷 31·액세서리 55, 8속성 내성·자동버프·상태면역·15종 고유 특수 플래그)**·50 아이템·28 에스퍼·1,538 어빌리티(`danceGroups` 8종 + `rageGroups` 252종)·508 몬스터·1,062 포메이션·58 배경·51건 AI 대사·25건 보스 스크립트 |
| **웹 카탈로그 VFX·SE·OST 연동** | `data/compiled/skills_web_catalog.json` | **`798/805` (`99.1%`)** | VFX **`798/805`**, SE **`797/805`** 연동 완료 + **`sound_player_list.csv` 공식 61곡 로컬라이즈 OST 제목**(`티나의 테마`, `결전`, `요성난무` 등) 반영 |

---

## 2. IL2CPP `global-metadata.dat` `[1519..1820]` 실측 수식 1:1 복원 (`ff6-formulas.js`)

Square Enix 바이너리 내 `CalcExecuteFF6.Log()` 문자열과 ARM64 명령어에서 직접 검증한 원작 공식을 [ff6-formulas.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-formulas.js)에 복원했다.

1. **물리 공격 (`CalcExecuteFF6.PhysicalExecution`)**:
   - **플레이어 기본식 (`[1658..1671]`)**: `vigor2 = min(255, str * 2)`, `ATK = weaponAtk + vigor2`, `base = weaponAtk + floor((Lv² × ATK / 256) × 1.5) % 65536`
   - **적 기본식 (`[1663, 1675]`)**: `enemyVigor = rand(56..63)`, `base = floor(Lv² × (atk × 4 + enemyVigor) / 256)`
   - **보정 순서**: 후열 공격(`/2`) → 겐지의 장갑(`×0.75`) / 개전의 증표(`×0.5`) / 거인의 장갑(`×1.25`) / 양손 건틀릿(`×2`) → 점프(`×1.5`, 창 `×2`) → 트랜스(`×2`, 알테마 웨폰 제외) / 버서크(`×1.5`) → 크리티컬(`×2`) → 난수(`224..255 / 256`) → 프로테스(`×170/256`) → 방어력 감쇄(`floor(dmg × (255 - def) / 256) + 1`) → 대상 후열/방어 커맨드(`/2`) → 백어택(`×1.5`) → 알테마 웨폰 HP 비율 / 배리언트 나이프 감소HP(`×1.2`) → 속성 내성 → 골렘 물리 방벽 → 상한 `9999`
   - **다이스/이카사마 다이스 (`[1529..1543]`)**: 필중·방어무시, 동일 눈(`ゾロ目`) 시 `2 × Lv × d^n`, 비동일 시 `2 × Lv × Πd`
2. **마법·회복 (`CalcExecuteFF6.MagicExecution` / `RecoveryExection`)**:
   - **기본식**: `power × 4 + floor(Lv × effMag × power / 32)` (적 시전 시 `effMag = floor(mag × 1.5)`)
   - **투명 필중 (`[1519]`)**: 대상이 `투명(Vanish)`이면 마법·상태이상 필중 (`対象が透明 かつ 魔法使用 のため必中`)
   - **보정**: 전체화(`/2`) → 이어링/히어로링(`1 + 0.25 × 장착수`) → 트랜스(`×2` 가해 / `/2` 피격) → 난수(`224..255 / 256`) → 마법 방어(`floor(dmg × (255 - mdef) / 256) + 1`) → 셸(`×170/256`) → 속성 내성(약점 `×2`, 반감 `/2`, 무효 `0`, 흡수 `×-1`) → 언데드 회복 반전
3. **상태이상 (`AddConditionExection`, `[1544..1556]`)**: `hitVal = floor((256 - meva × 2) × acc / 256)`, `rand(0..99) < hitVal`
4. **훔치기 (`StealExecution`, `[1781..1797]`)**: `prob = ((50 + lvA - lvB) / 99) × 100` (도적의 팔찌 `×2`), 성공 시 일반 `88%` / 레어 `12%`
5. **던지기 (`ThrowExecution`, `[1798..1802]`)**: `(weaponAtk × Lv) + rand`, 속성 내성 적용
6. **ATB · 영창 · 빈사 필살기 (`BattleProgressATBFF6`)**:
   - `ATB_TOTAL = 550`, 아군 계수 `21` / 적 계수 `12`, 인카운트별 초기 ATB(`normal 50~80%`, `preemptive 100/0%`, `back 0/100%`, `side 100/0%`, `pincer 20~50%/50~80%`)
   - `25.6s` 경과 + `HP ≤ 12.5%` + 일반 공격 시 메인 12인 고유 빈사 필살기(`228..239`) `1/16` 확률 발동

---

## 3. 모듈형 원작 전투 엔진 및 시뮬레이터 구성 (`games/forge-ff6/`)

| 파일 | 역할 |
|---|---|
| [ff6-formulas.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-formulas.js) | IL2CPP 1:1 복원 전투 수식·ATB·영창·상태이상·훔치기·던지기·특수기 엔진 (Browser + CommonJS 겸용) |
| [ff6-ai-vm.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-ai-vm.js) | `logic/scripts/monster_ai/sc_ai_*.json` 430종 몬스터 AI 바이트코드 실행 VM (`Act`, `LoopAct`, `FirstAttackAct`, `FinalAttackAct`, `CounterAct*`, `IsCheckHp`, `IsMyCondition`, `IsOnlyAlive`, `DamagedJump`, `ModeSet`/`ValueCalc` 등) |
| [ff6-audio-engine.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-audio-engine.js) | Web Audio API 기반 저지연 다채널 사운드·BGM 연출 엔진 (`AudioBuffer` 캐시·샘플 정밀 지연 스케줄링·27종 시스템/전투 상주 SE(`SYS_SE`)·시전음→주 효과음→적중/크리음 큐 타임라인) |
| [ff6-vfx-player.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-vfx-player.js) | Unity `ef_ff6_*` ParticleSystem(이미터·버스트·그라데이션·사이즈 커브·UV 플립북·가산 블렌드·루마 알파) + 에스퍼 SpriteRenderer + 픽셀 데미지 숫자(`Battle_Common_DamageNumber_0..9.png` / `Miss_1.png`) + 상태이상 비주얼 오버레이(`Poison`/`Blind`/`Sleep`/`Confuse`/`Stop`/`Protect`/`Shell`/`Regen`/`Doom`/`Image`) + 무기 스윙 + 보스 적색 디졸브 렌더러 |
| [ff6-minigames.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-minigames.js) | FF6 고유 커맨드 3종 원작 미니게임: 카이엔 **필살검 1~8 실시간 차징 게이지**, 매슈 **필살기 8방향 커맨드 입력 패드**, 세쳐 **슬롯 3릴 회전 머신** |
| [battle-sim.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/skill-catalog/battle-sim.js) | 스킬 일람표 `⚔ 미리보기` 팝업(Unity VFX 업그레이드) + **풀 플레이 가능 원작 FF6 ATB 전투 시뮬레이터**(18종 대표 보스/희귀 프리셋 + 1,062 포메이션 검색 + 25종 보스 배틀 스크립트(`sc_b_*`) 오프닝 대사 + 14인 파티/91 무기/악세 편성 + WAIT/ACTIVE ATB + 풀 키보드 조작(`↑↓/Z/X/Tab/Shift`) + 28 에스퍼 소환 + 마봉검/리플렉/무기 추가마법 + 실시간 IL2CPP·AI VM 트레이스 콘솔) |
| [server.py](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/skill-catalog/server.py) | `/api/battle-db.json`, `/api/vfx/<name>.json`, `/api/ai/<script>.json`, `/battle-engine/*.js` 온디맨드 서빙 확장 |

---

## 4. Unity 전투 좌표계·유닛 스케일 1:1 점검 및 VFX 복원 (v2)

`scene_title_scenes_all`, `effect_prefabs_assets`, `effects_meshes_assets_all`, `sprites_metadata.json`, `ef_ff6_*` TypeTree 전수 감사로 확인한 FF6 Pixel Remaster 원작 좌표계와 기존 크기 불일치의 8대 원인을 모두 수정·복원했다.

### 4.1 확인된 원작 Unity 좌표계 사양 (사실 근거: APK 바이너리 직접 실측)
- **공통 기준**: 모든 전투 스프라이트·배경·이펙트는 **`PPU = 1.0` (`1 Unity World Unit = 1 Original Pixel`)** 을 사용한다.
  - 전투 배경(`BG_FF6_01..58`): `512 × 256` 유닛 (`FxQuad0..3` 동일)
  - 영웅 배틀 스프라이트(`BC_FF6_P001..P014`) & 무기(`WP_FF6_*`): `32 × 32` 유닛 (`pivot = [0.5, 0.0]`)
  - 몬스터(`MN_FF6_001` `32×48`, `MN_FF6_010` `48×56`, `MN_FF6_068` `46×38` 등): 실측 원본 픽셀 1:1
  - 데미지 숫자(`Battle_Common_DamageNumber_0..9.png`): **`8 × 10` 유닛** / `Miss_1.png`: **`18 × 10` 유닛**
- **Unity 직교 카메라 (`scene_title_scenes_all` 실측)**:
  - **`CameraBattle`**: `orthographicSize = 108.0` (16:9 뷰포트 `384 × 216` 유닛) → 640×360 캔버스 기준 **`BATTLE_SCALE = 360 / 216 = 5/3 ≈ 1.6667 px/u`** (영웅 `53×53 px`, 마도아머 `80×93 px`, 데미지 숫자 `13×17 px`)
  - **`CameraBattlebackGround` & `CameraEffect1..4`**: `orthographicSize = 128.0` (수직 `256` 유닛) → 640×360 캔버스 기준 **`VFX_SCALE = 360 / 256 = 1.40625 px/u`**, 월드 원점 `WORLD_ORIGIN = (320, 136)`
  - 카메라 레이어 순서: `camType=3` (유닛 뒤 바닥 마법진·후면 돔 `drawBack`) → 몬스터/아군 → `camType=0/2` (전면 화염·번개·빔 `drawFront`) → `camType=4` (소환수 전경 스프라이트: 이프리트·바하무트·시바·오딘)

### 4.2 해결한 8대 크기·정렬 결함
1. **가짜 `16× / 7.5×` 스케일 및 `145px` 강제 클램프 제거**: `VFX_SCALE = 1.40625` 1:1 변환으로 교체하고 `640 × 272` 무대 클리핑(`ctx.clip()`)을 적용해 파이어 불꽃(`38~76px`)·스파크(`5px`)·케알 별빛(`33px`)·알테마 돔(`600×400u` 전체화면)이 원작 비율로 출력되도록 복원.
2. **`EffectPrefab` 마스터 루트 단일 순회 & 더미 컨트롤러 필터**: 서브 프리팹 중복 추출(2배 과잉 생성), `ParticleSystemRenderer.m_Enabled == 0`, `renderMode == 5 (None)` 노드를 제거(`11,789 → 5,272` 정본 이미터).
3. **`scalingMode (0=Hierarchy, 1=Local, 2=Shape)` & `simSpace (0=Local, 1=World)` 1:1 구현**: `Thunder00`(`scalingMode=1`, `45×300u` 비정방형 번개), `Cure`(`simSpace=1` 월드 나선 궤적), `Ultima` `Scale_Root`(`simSpace=0` 실시간 팽창 돔) 정확 재현.
4. **3D 회전(`Rx(-90°)`) 분해 오류·`startRotation` 시계 방향 부호·`ParticleSystemRenderer.m_Pivot` 복원**: 3D 행렬식(`det3`) 및 3D 투영 `emitAxis`/`vel`을 적용해 `Fire` 화염·`Glow`(`pivot=[0, 0.5]`)가 발밑에서 위로 솟고, `Thunder` 번개(`rotZ=+65°/+25°`)가 우상단 하늘에서 적 몸통으로 직격하도록 수정.
5. **181종 공용 메시 `m_LocalAABB` 크기·피벗 오프셋 반영 (`effects_meshes_assets_all`)**: 바하무트 메가플레어 `beam`/`beamFire`(`EF_Plane04_SA`, `center=(-0.5, 0)`)이 바하무트 입(`x=+102u`)에서 좌측 적군 방향으로 정확히 발사되도록 복원.
6. **`AnimationClip` `m_StreamedClip` + `pptrCurveMapping` 바이너리 디코더**: 이프리트 `Ifrit _main` 4프레임 플립북·등장(`t=2.14s, Y=25u`)·상승(`Y=175u`), 바하무트 비행(`(-20,-195)→(103,10)`), 알테마 `Scale_Root` 활성화(`t=1.17s`) 및 `Screen` 플래시(`t=2.87s`) 완벽 복원.
7. **`Effects/Textures/Sprites/` 하위 321종 PNG 경로 인덱싱**: 기존 404였던 에스퍼/특수 스프라이트(`MN_FF6_187_C00.png` 등) 1,013/1,015 매칭 및 `Sprite.m_Rect` 하단 기준 Y-flip 크롭 적용.
8. **전투 무대 배경·유닛·데미지 숫자 스케일 통일**: `BG_FF6_*` 비왜곡 균일 스케일, 영웅/몬스터 `BATTLE_SCALE = 5/3` 통일, 데미지 숫자(`8×10`) `0.52× → 1.67×`(`13×17px`, 크리 `2.0×`) 복원.

### 4.3 자동화 + 시각 실측 검증 결과
- **HTTP 200 점검**: v2 VFX JSON 및 `Effects/Textures/Sprites/MN_FF6_{187,171,109}_C00.png` 포함 10/10 통과.
- **Headless Chrome V8 단위 테스트**: **12/12 PASS** (Unity 카메라 상수·유닛 비율·`ef_ff6_fire` 크기/피벗·`ef_ff6_thunder` 비정방형/Local 스케일·`ef_ff6_cure` 나선 반경·`ef_ff6_ultima` `m_StreamedClip` 팽창·`ef_ff6_esphellfire` 4프레임 플립북·회귀 4종).
- **Headless Chrome 6종 절정 프레임 스크린샷 시각 검수 (콘솔 오류 0건)**: `파이어`, `케알`, `선더`, `알테마`, `이프리트`, `바하무트` 모두 원작 비율·위치·레이어 정렬 확인 완료.

---

## 5. 비주얼 이펙트 연출(`EffectReactionInspector`·셰이더) 및 사운드 100% 추출·복원 (v3)

### 5.1 미복호화 오디오 전수 추출 및 사운드 매핑 100% 달성
- 기존 미복호화 2종 댄스 효과음(`SWAV_ff6_se750_dancewombat_01.sab`, `SWAV_ff6_se764_dancemeercat_01.sab`)을 `vgmstream`으로 WAV 변환 완료 → **`se_asset.csv` 649/649 (`100.0%`)** 및 APK 오디오 `1,377` WAV 전수 확보.
- [ff6-audio-engine.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-audio-engine.js) 신설: HTML5 `<audio>` 지연을 Web Audio API `AudioContext` + `AudioBuffer` 캐시·다채널 스케줄러로 전환하고, `battle_engine_db.json`(`audioSys` 32키) 및 `skills_web_catalog.json`(`cast_se_wav`/`se_wav`/`se_wav2`/`crit_se_wav`)에 27종 시스템·전투 상주 SE를 전면 연동:
  - UI/흐름: 커서(`choice`)·결정(`decision`)·취소(`chancel`)·경고(`beep`)·ATB 만충(`se046_atbfull`)·도주(`escape`)·일반/보스 격파(`dead02`/`boss_dead`)·케프카 보스 인트로 웃음(`se015_laughter_kefka`)·트랜스(`se034_trance`)
  - 시전/적중: 백/흑/간접/청/소환/빈사필살기 6종 고유 시전음(`se040..045`) → `VfxInstance` 타임라인 동기화 `se1`/`se2`(`DamageColor`/`Cutting`/`NegativePositive` 딜레이 기준 `se2At`) → 크리티컬(`critical_sword`/`critical_enemy`)·미스(`miss`)·가드/마봉검(`guard`)

### 5.2 Square Enix 셰이더 & `EffectReactionInspector` (`ReactitonType`) 연출 복원
- **커스텀 셰이더 2톤 그라데이션 & UV 스크롤**: `_GradientBlackColor → _GradientWhiteColor` 휘도 팔레트 램프(`알테마` 17종 청백 돔·`이프리트` 10종 용암 화염·`파이어` 오렌지-백열 불꽃) 및 `_BaseScrollX/Y`·`_TileX/Y` 실시간 UV 스크롤링, `RotationModule` 각속도(`vrot`)·`NoiseModule` 난류 흔들림 복원.
- **`EffectReactionInspector` 8종 핵심 연출 실시간 구동 (`getReactionState`)**:
  - `type=0 CameraShake`: `shakerType 1..5` 카메라 진동 (`알테마`, `퀘이크`, `이프리트`)
  - `type=2 DamageColor`: `DamageColor1 ↔ DamageColor2` 고속 피격 색조 플래시 (`파이어`, `알테마`, `이프리트`)
  - `type=3/4/13 Multiplication/Additional/OverrideColor`: 배경 적화(`메테오` 혈적 하늘)·배경 암전(`파이가`/`데스`/`스톱`)·유닛 발광/투명화(`헤이스트`/`배니시`)
  - `type=5 NegativePositive`: SNES 네가포지 색 반전 (`스톱`, `필살검 호`)
  - `type=9 Raster`: SNES 수평 스캔라인 래스터 파동 왜곡 (`이프리트 지옥의 화염`, `필살기 몽환투무`, `필살검`)
  - `type=10 Cutting`: 오딘 `참철검` 수평 2등분 절단 + 광섬 궤적(`drawCutMonster`)
  - `type=22 ChangeBackGround`: 모그 8종 춤 실시간 전투 지형 배경 전환(`BG_FF6_19` 설원 등)

### 5.3 v3 검증 결과
- **HTTP 200 점검**: `14/14` 통과 (`ff6-audio-engine.js`, 신규 복호화 댄스 WAV 2종, 상주 SE, v3 VFX JSON).
- **Headless Chrome V8 단위 테스트**: **`16/16 PASS`** (카메라·좌표·셰이더 그라데이션/스크롤/회전·6종 리액션·Web Audio 엔진·SE 큐 콜백·기존 수식/AI/미니게임 회귀).
- **Headless Chrome 연출 스크린샷 시각 검수 (콘솔 오류 0건)**: `알테마`(2톤 청백 돔+시안 피격 플래시), `메테오`(배경 적화+성운 회전), `이프리트`(2톤 용암 화염+래스터 왜곡+진동), `오딘`(수평 절단), `스톱`(네가포지 반전+적군 타겟) 확인 완료.

---

## 6. 캐릭터 모션 코레오그래피·Unity 시전 오라·`_MaskTex`·모그 8종 춤·승리 연출 복원 (v4)

### 6.1 `EffectReactionInspector` 캐릭터/타겟 모션 코레오그래피 7종 추출 및 실시간 재생
- `extract_all_effect_prefabs.py` 스키마를 **v4**로 고도화해 `781/781` 번들(오류 `0`건)에서 캐릭터·타겟 모션/포즈 리액션 **`2,071`건**을 전수 추출하고 `ff6-vfx-player.js`·`battle-sim.js`(모드 1 스킬 미리보기 + 모드 2 풀 ATB 전투 공통)에 1:1 복원했다:
  - `type=24 MoveCharaV2`: 순차적 캐릭터 이동·포물선 도약(`parabolaValue`)·복귀(`startTargetType`/`endTargetType` 0=MyUnit, 1=Target, 2=Direct, 3=InitPosition + `endInjectionPosition` + X/Y `AnimationCurve`).
  - `type=28 TargetMove`: 적 타겟 공중 투척·내리꽂기 (`메테오 스트라이크(Suplex)` 적 `+250u` 공중 투척 `cy: 0→1→0`).
  - `type=32 CharaReverse`: 타겟 스프라이트 **180° 상하 반전** (`메테오 스트라이크` 적을 거꾸로 뒤집어 지면에 내리꽂는 원작 연출).
  - `type=33 CharaVoltex`: 타겟 주위 고속 볼텍스 회전 궤적 (`매슈 몽환투무(Phantom Rush)` `spinCount=-1.34`, `vortexMoveTime=3.0s`).
  - `type=34 MoveCharaRandom`: 다각도 고속 연속 난무 대시.
  - `type=26 Afterimage`: 가산 발광 시안-화이트 고속 잔상 링버퍼(`drawAfterimageTrail`, `몽환투무` 등).
  - `type=16 Sprite`: IL2CPP `enum MotionType` 1:1 실측 테이블(`MOTION_TO_FRAME`: `Ready_00`, `HandsUp_00`, `HandsUpB_00`, `Dying_00`, `LeftAttack_00`, `WinR_00` 등) 실시간 포즈 키프레임 전환 + `type=29 WhiteOut` 전화면 화이트아웃 + `type=40 ShakeEntity`.

### 6.2 실제 Unity 시전 오라·`_MaskTex` 셰이더 마스킹·모그의 춤 8종·스프라이트 및 승리 연출 보강
- **실제 Unity 시전 오라 프리팹 연동 (`getCastAuraVfxName`)**: 기존 절차적 타원(`ctx.ellipse`)을 제거하고 APK 정본 `ef_ff6_white`(백마법 5이미터)·`ef_ff6_black`(흑/간접/청마법 5이미터 루비 구체)·`ef_ff6_summon`(소환 15이미터 마석 링)을 영창 단계에 실시간 재생.
- **`_MaskTex` 셰이더 알파 마스킹**: `getTintedCanvas()`에서 머티리얼의 `maskTex` 휘도 채널을 픽셀 알파에 곱해 빔·오라·돔의 사각 경계 제거(`알테마` 11이미터 등).
- **모드 1 더미 몬스터 스프라이트 실측 정정**: `제국군 병사`→`MN_FF6_002`, `마도 아머`→`MN_FF6_064`, `베히모스`→`MN_FF6_030` 정본 경로 적용.
- **모그 8종 춤(`164..171`) 지형 변화 + 가중치 랜덤 풀 복원**: `ef_ff6_dancewindrhapsody`..`ef_ff6_dancesnowmanrondo` VFX 및 춤 SE(`se_asset=643`)를 카탈로그·전투 DB에 직결하고, `ability_random_group.csv` 8지형×4기술(`37/37/19/7%`) `danceGroups`를 연동해 전투 중 지형 배경 영구 전환 + 랜덤 춤 기술 자동 연쇄 실행 구현.
- **승리 축하 포즈 및 레벨업 성장 UI**: 승리 후 생존 아군 `Win_00`/`Idle_00` 축하 바운스 애니메이션 유지, 인당 EXP 분배 및 `growth_curve.csv` 실측 HP/MP 성장치 기반 `LEVEL UP!` 팝업·결과 카드 표시.

### 6.3 v4 자동화 + 시각 실측 검증 결과
- **HTTP 200 점검**: `20/20` 통과 (정본 몬스터 `MN_FF6_002/064/030`, `BG_FF6_19`, 영웅 모션 포즈 PNG, Cast Aura 3종, v4 모션 프리팹).
- **Headless Chrome V8 단위 테스트**: **`22/22 PASS`** (v4 `MoveCharaV2`/`TargetMove`/`CharaReverse`/`CharaVoltex`/`Afterimage`/`Sprite`, Cast Aura 3종 라우터, `_MaskTex`, 모그 8종 춤 및 8×4 가중치 합 100%, v2/v3 전체 회귀).
- **Headless Chrome 6종 쇼케이스 스크린샷 시각 검수 (콘솔 오류 0건)**:
  - `메테오 스트라이크`(공중 투척+180° 반전 / 지면 반전 내리꽂기+카메라 진동+`1548` 데미지)
  - `몽환투무`(볼텍스 고속 궤적+가산 발광 시안 잔상 궤적)
  - `눈사람 론도`(실시간 `BG_FF6_19` 설원 지형 전환 + 실측 3종 몬스터 스프라이트)
  - `파이어` 영창(`ef_ff6_black` 실제 Unity 루비 시전 구체) / `이프리트` 영창(`ef_ff6_summon` 실제 Unity 3중 마석 링)

---

## 7. 동적 서브 프리팹(457건)·`MultiSprite`/`Dice`·파티클 물리/트레일·99.1% VFX/사운드 완전 복원 (v5)

### 7.1 동적 서브 프리팹(`CreatePrefab`/`Curve`/`Follow`) 및 추가 파티클 모듈 추출·복원
- 기존 `EffectPrefab` 루트 순회에서 누락되던 동일 번들 내 동적 생성 형제 루트 **`457`건**(`CreatePrefab(21)` 169건 · `Curve(11)` 149건 · `Follow(23)` 139건)을 전수 해결해 **+1,249개 실측 ParticleSystem 이미터(`5,272 → 6,521`) 및 +27개 SpriteRenderer(`88 → 115`)** 를 추가 복원했다 (`781/781` 번들, 오류 `0`건):
  - **`CreatePrefab (21)`**: 지연 시점(`spawnDelay`)에 서브 프리팹 자동 기동 — 매슈 `몽환투무` `H00_0` 7종 타격/섬광/파동 이미터(`delay=0.69s`), `봉황의 춤` `W02_4`/`W03_2` 3단 화염 파동(21이미터), `아쿠아 브레스`, `필살검 아`, `회전톱`(6이미터), `필살검 공`(12이미터).
  - **`Curve (11)`**: 시전자→타겟 곡선 투사체 비행(`_evalFlightAnchor`) — `바늘 천 개(1000 Needles)`, `냄새나는 숨결`, `블래스터`, `진공파`.
  - **`Follow (23)`**: 시전자·타겟 실시간 `casterMove`/`targetMove` 위치 추적 — 매슈 `오라 캐논` 40이미터 기공포 빔/차지 구체가 도약한 매슈의 손에서 직접 발사되도록 완벽 정렬.
  - **`MultiSprite (8)` & `Dice (37)`**: `헤이스가`(`EF_Clock00_NY.png` 적금색 시계 타일 스크롤)·`슬로우가`·`리제네`·`스타 프리즘`의 스크롤 오버레이(`drawMultiSpriteOverlay`)와 세쳐 `다이스`/`이카사마 다이스`의 실제 6면 주사위 스프라이트 회전 연출(`drawDiceOverlay`) 복원.
  - **`ClampVelocityModule`(861) · `TrailModule`(98) · `ForceModule`(11)**: 폭발 감속 저항(`dampen`)·외력 가속 및 `레이즈` 등의 가산 발광 리본 궤적(`trailPts`) 구현.

### 7.2 공식 사운드 타이밍·무기 투척음·카탈로그 99.1% VFX/SE 통합 & 사운드 큐 오디션 바
- **`battle_extra_data.json` 공식 사운드 테이블 100% 적용**:
  - `battle_effect_asset_sound_delay_list` 10종 공식 `se1At`/`se2At` 딜레이(`필살검 무` `0.5s`, `필살검 람` `0.5s`, 연속 베기 `0.3s`, `소닉 붐` `se2=0.5s`) 및 `CreatePrefab` 타격 시점 자동 동기화(`몽환투무` `se2At=0.69s`).
  - `weapon_attack_sound_ids` 8종 투척/특수 무기(`부메랑`/`수리검`/`다트`/`카드`/`다이스` 등) `throwSe` + `hitSe`를 `battle_engine_db.json` 및 모드 2 공격/던지기에 연동.
- **미연동 스킬 전수 해소 (`542 → 798/805 = 99.1%` VFX, `797/805 = 99.0%` SE)**:
  - 에드거 `회전톱(9033)`→`ef_ff6_toolchainsaw`(`se729`/`se730`), 카이엔 `필살검 '공'(125)`→`ef_ff6_bushisky`(`se719_01`/`02`), 세쳐 `슬롯(14)`→`ef_ff6_slotprismflash`.
  - **가우 `날뛰기(Rage)` 252종(`800..1051`)**: `monster.csv`(`rage_ability_random_group_id`) → `ability_random_group.csv` 252개 랜덤 풀(`rageGroups`) 전수 매핑으로 252종 전부 원작 몬스터 고유 VFX·SE 연동 및 모드 2 실전 랜덤 발동 구현.
- **미리보기 모달 실시간 사운드 큐 오디션 바 (`#simAudioCueBar`)**: 시전음·주 효과음·적중/절정음·크리티컬음 개별 재생 버튼 및 실시간 발화 하이라이트 추가 + `헤이스가` 아군 버프 타겟 교정.

### 7.3 v5 자동화 + 시각 실측 검증 결과
- **HTTP 200 점검**: `24/24` 통과 (`회전톱`/`필살검 공`/`오라 캐논`/`봉황의 춤`/`바늘 천 개`/`헤이스가`/`다이스`/`레이즈` 프리팹·WAV).
- **Headless Chrome V8 단위 테스트**: **`30/30 PASS`** (`CreatePrefab`/`Curve`/`Follow`/`MultiSprite`/`Dice`/`TrailModule`/`ClampVelocityModule`, 공식 `sound_delay_list`, `weapon_attack_sound_ids`, 카탈로그 `798/805` VFX & `797/805` SE, 가우 `252/252` 날뛰기 풀, v2/v3/v4 전체 회귀).
- **Headless Chrome 6종 v5 쇼케이스 스크린샷 시각 검수 (콘솔 오류 0건)**: `몽환투무`(`H00_0` 7이미터+시안 잔상+사운드 큐 바), `오라 캐논`(매슈 손에서 직발사되는 40이미터 기공포 빔), `봉황의 춤`(21이미터 화염 파동), `바늘 천 개`(`Curve` 비행 바늘+3큐 사운드 바), `헤이스가`(`EF_Clock00_NY` 스크롤 시계 오버레이+아군 타겟), `회전톱`(6이미터+이중 톱/제이슨 SE 바) 확인 완료.

---

## 8. 128종 실측 방어구/액세서리·13종 Unity 상태이상 VFX·14인 초상화·`exp_table`·61곡 공식 OST 복원 (v6)

### 8.1 원작 데이터 추가 추출·컴파일 및 속성 테이블 1:1 교정
- **`armor.csv` 128종 실측 방어구·액세서리 전수 추출** (`parts_group_id` 실측 검증: `2=방패(15)`, `3=갑옷(31)`, `4=투구(27)`, `5=액세서리(55)`):
  - `defense`, `ability_defense`, `evasion_rate`, `ability_evasion_rate`, `str/vit/agi/mag`, `max_hp_up`(`머슬 벨트` +50%), `max_mp_up`(`크리스탈 구슬` +50%), 속성 내성(`weak`/`half`/`null`/`absorb`), 착용 자동 버프(`wear_condition_group_id` 별칭 `92→24` 등 정규화), 상태이상 내성(`resistance_condition`) 및 FF6 핵심 액세서리 15종 특수 플래그 컴파일.
- **`attribute_group.csv` × `system_ko.txt`(`MSG_SYSTEM_022..029`) 8속성 ID 1:1 검증 및 `ATTR_NAMES` 교정**:
  - 실측 확인: `1=화염, 2=얼음, 3=번개, 4=대지, 5=물, 6=독, 7=신성, 8=바람` (`플레임 실드`: 화염 흡수·얼음 무효·물 약점 / `아이스 실드`: 얼음 흡수·화염 무효·바람 약점 / `뇌신의 방패`: 번개 흡수·바람 무효·화염/얼음 반감).
- **`exp_table.csv` Lv.1..99 정본 경험치 임계표(`db.expTable`)**: `Lv.1=0`, `Lv.2=32`, `Lv.50=343,248`, `Lv.99=2,637,112`를 승리 화면 레벨업 계산에 직접 연동.
- **14인 영웅 실측 페이스 초상화(`Chara/Face/FA_FF6_P001..P014/Default_00.png`)** 및 **`sound_player_list.csv` 공식 61곡 로컬라이즈 OST 제목**(`티나의 테마`, `결전`, `요성난무` 등)을 전투 DB와 웹 카탈로그에 통합.

### 8.2 풀 6슬롯 장비·핵심 액세서리 전투 메커니즘 & 13종 Unity 상태이상 VFX 복원
- **6슬롯 장비 시스템 & FF6 상징 액세서리 전투 규칙 (`ff6-formulas.js`, `battle-sim.js`)**:
  - 무기 + 방패 + 투구 + 갑옷 + 액세서리 1 + 액세서리 2 6슬롯 스탯·속성·면역·자동버프 합산(`calcHeroStatsAtLevel`, 기존 호출 하위호환 유지).
  - **스리 스타즈(`Celestriad`)** 전 마법 MP=1 및 **금 머리 장식(`Gold Hairpin`)** MP 소비 ½(`calcEffectiveMpCost`)을 마법·소환 메뉴 표시와 실제 MP 차감에 반영.
  - **소울 오브 사마사(`Soul of Thamasa`)** 연속마법(Dualcast), **겐지의 팔 보호대(`Genji Glove`)** 이도류 2연타, **전수의 증표(`Master's Scroll`)** 무작위 4연타, **블랙 벨트(`Black Belt`)** 물리 피격 즉시 반격, **그로우 에그(`Growth Egg`)** EXP ×2, **리본(`Ribbon`)** 10종 상태이상 면역, **미라클 슈즈(`Miracle Shoes`)** 자동 리제네/헤이스트/셸/프로테스, **헤르메스의 신발(`Hermes Sandals`)** 자동 헤이스트 구현.
  - 파티 편성 드로어(`?mode=battle&formation=440&drawer=1`)·활성 턴 커맨드 헤더·승리 결과 화면에 실제 `FA_FF6_P*` 픽셀 초상화 출력.
- **13종 정본 Unity 상태이상 VFX 프리팹 실시간 구동 (`STATUS_VFX_MAP`, `preloadStatusVfx`, `drawStatusOverlays`)**:
  - 파티클/스프라이트형: `ef_ff6_statpoison`(머리 위 녹색 독거품 `CenterTop`), `ef_ff6_statblind`(눈 위 선글라스), `ef_ff6_statconfuse`(Trail 전용 2톤 궤도 혼란 고리 + `em.loop` 루프 버스트 랩), `ef_ff6_statsleep`(보라색 `Zz`), `ef_ff6_statsilence`(`...` 말풍선), `ef_ff0_statparalyze`.
  - `OverrideColor(13)` / `DamageColor(2)` 광륜형: `ef_ff0_stathaste`(적색)·`ef_ff0_statproteus`(금색)·`ef_ff0_statshell`(청록색)·`ef_ff0_statreflex`·`ef_ff0_statslow`·`ef_ff0_statstop`·`ef_ff0_statmineralization` 다중 버프 겹침 시 동심원 오프셋으로 선명하게 분리 렌더.

### 8.3 v6 자동화 + 시각 실측 검증 결과
- **HTTP 200 점검**: **`33/33` 통과** (`FA_FF6_P001..P014` 초상화 14종, `ef_ff6_stat*`/`ef_ff0_stat*` 상태이상 프리팹 13종, `battle-db.json`/`catalog.json`/엔진 스크립트).
- **Headless Chrome V8 단위 테스트**: **`40/40 PASS`** (128종 방어구 슬롯 분포, 플레임/아이스/뇌신 방패 속성 흡수·무효·약점, `ATTR_NAMES` 8속성 교정, 미라클 슈즈·헤르메스 신발 자동 버프, 리본 상태면역, 머슬 벨트/크리스탈 구슬 HP·MP +50%, 스리 스타즈 MP=1 / 금 머리 장식 MP½, 소울 오브 사마사/겐지/전수/블랙벨트/그로우에그/브레이브링 플래그, `exp_table.csv` Lv.1..99, 14인 초상화, 61곡 공식 OST, Unity 상태이상 `CenterTop`·`OverrideColor` 렌더, v2~v5 전체 회귀).
- **Headless Chrome 3종 시각 검수 (콘솔 오류 0건)**:
  - `v6_battle_drawer.png` (`?mode=battle&formation=440&drawer=1`): 이프리트&시바 보스전 위 4인 실측 초상화 + 6슬롯 장비/액세서리 드로어(`플레임 실드`, `아이스 실드`, `버닝 너클`, `소울 오브 사마사`, `블랙 벨트`, `리본`, `미라클 슈즈`) 확인.
  - `v6_battle_kefka.png` (`?mode=battle&formation=515`): 최종 보스 케프카 `sc_b_2022` 오프닝 대사 배너(`생명... 꿈... 희망....`) + 로크/셀리스 Unity `Haste`/`Protect`/`Shell` 광륜 확인.
  - `v6_status_showcase.png`: 독 거품·암흑 선글라스·혼란 궤도 고리·수면 `Zz`·침묵 말풍선·미라클 슈즈 3중 동심원 광륜 정상 렌더 확인.

---

## 9. `TrailRenderer(96)`·`SubModule`(953링크)·`Orbital/Radial`·멀티사이클 `UVModule`·잔여 연출 리액션 6종 복원 (v7)

### 9.1 APK 781종 번들 전수 감사 기반 v6 스키마 추출 (`781/781` 오류 `0`건, 빈 프리팹 `9 → 1`건)
- **Unity `TrailRenderer (cid=96)` 30건 추출 (`trails: [...]`)**:
  - 기존 빈 프리팹이었던 8색 무기 베기 궤적(`ef_ff6_trailslash01{red,blue,yellow,green,lblue,orange,dyellow,gray}`) 전수 복원 (`빈 프리팹 9건 → ef_ff0_noeffect 1건만 남음`) 및 스트라고스 `걸음 수 대미지(ef_ff6_traveler)` 8중 에너지 리본·`사일런스(ef_ff6_silence)`·`ef_ff6_e_026..028` 궤적 복원.
  - 모드 2 일반 공격 시 무기 속성에 맞는 8색 정본 Unity `TrailSlash` 초승달 검기를 실시간 재생(`battle-sim.js`).
- **Unity `ParticleSystem.SubModule` 953링크 추출 (`subs`, `subOnly`, `invisible`)**:
  - `renderMode=5` 비가시 캐리어 이미터(`ef_ff6_fire` `Root` 횡이동 화염벽, `ef_ff6_net` `EF_FF6_Net_H00_0` 거미줄 전개 등)를 `invisible: true`로 보존하고, 부모 파티클의 **Birth(`0`) / Death(`2`)** 시점에 자식 서브 이미터(`subOnly: true`)를 부모의 실시간 좌표에 동적 스폰(`_triggerSubEmitters`)하도록 구현 (`ef_ff6_fire`, `ef_ff6_net`, `ef_ff6_raise` 등).
- **Unity `VelocityModule` `Orbital`/`Radial` 208건 & `ShapeModule` 완전 기하(`1,011`건) & 6-튜플 `UVModule` 플립북**:
  - `orbitalX/Y/Z`(`orb`) 소용돌이 회전과 `radial`(`radVel`) 방사형 팽창/흡입(`ef_ff6_cyclonic` 암석 토네이도 등) 및 `speedModifier` 추출·적용.
  - `ShapeType=10`(Circle `815`건 링 둘레 방사), `17`(Donut), `2`(Hemisphere `115`건 반구 아크), `6`/`18`(Mesh/Rectangle `186`건) 기하 분리 구현.
  - `UVModule`을 `[tilesX, tilesY, cycles, startFrame, animType, rowIndex]` 6-튜플로 확장해 `마도 레이저(ef_ff6_magiteklaser)` `7.75`사이클·`레이즈` `5.0`사이클 고속 스프라이트시트 재생 및 `SingleRow` 행 고정을 정확 복원.
- **잔여 `EffectReactionInspector` 핵심 연출 6종 복원**:
  - `type=18 Unique ('DAMAGE_CALC')`: 32종 스킬(`ef_ff6_bushiflurry` `0.9s` 등)의 Square Enix 공식 대미지 판정 시점(`dmgCalcAt`)을 모드 1·모드 2 적중 타이밍에 직접 연동.
  - `type=31 MoveCharaMulti`: 마석 `케찰리(ef_ff6_espsonicdive)` 소환 시 **아군 4인 전원 동시 도약**(`partyMoves`, `전원 동시 도약` 배지) 구현.
  - `type=35 MoveCharaV2Target`: `흡입(ef_ff6_inhale)` 타겟을 시전자 입(`posType=11`) 방향으로 끌어당기는 흡입 이동 구현.
  - `type=36 Dissolve` · `type=14 MovePosition` · `type=1 CameraShakeStop`: 최종 보스 케프카 격파 연출(`ef_ff6_lastbossend`, 28초)의 격렬 떨림(`entityShudder`)·카메라 진동 정지·23초 소멸 디졸브(`entityDissolve`) 곡선 복원.

### 9.2 v7 자동화 + 시각 실측 검증 결과
- **HTTP 200 점검**: **`20/20` 통과** (`ef_ff6_trailslash01*` 8색 전체, `ef_ff6_traveler`, `ef_ff6_cyclonic`, `ef_ff6_net`, `ef_ff6_espsonicdive`, `ef_ff6_lastbossend`, `ef_ff6_inhale`, `ef_ff6_bushiflurry`, `ef_ff6_magiteklaser`, `ef_ff6_raise`, `ef_ff6_silence`).
- **Headless Chrome V8 단위 테스트**: **`47/47 PASS`** (v7 신규 12종: `TrailRenderer` 8색 베기·`Traveler` 8리본, `SubModule` `ef_ff6_net`/`ef_ff6_raise`/`ef_ff6_fire`, `Orbital`/`Radial` `ef_ff6_cyclonic`, `ShapeType=10` 링 둘레 스폰, `UVModule` 7.75사이클, `DAMAGE_CALC=0.9s`, `MoveCharaMulti` 4인 도약, `Inhale` 흡입 + `LastBossEnd` 디졸브/떨림/진동정지, 풀 캔버스 렌더 패스 + v2~v6 전체 35종 회귀).
- **Headless Chrome 5종 시각 검수 (콘솔 오류 0건)**:
  - `v7_traveler.png`: 스트라고스 4마법구 + 발밑 대각선 청색 `TrailRenderer` 광선(`이미터 35 · 트레일 8`).
  - `v7_sonicdive.png`: 케찰리 소환 스프라이트 + 아군 4인 전원 공중 동시 도약(`전원 동시 도약`).
  - `v7_cyclonic.png`: `VelocityModule` 오비탈/래디얼 회오리 암석 토네이도.
  - `v7_magiteklaser.png`: 7.75사이클 멀티플립북 마도 레이저 링 발사.
  - `v7_trailslash_and_net.png`: 적/청/황/녹 4색 Unity `TrailSlash` 초승달 검기 + `ef_ff6_net` 서브 이미터 거미줄 전개 + 케프카 `Dissolve(36)` 소멸 화염 확인 완료.

---

## 10. 영웅 고유 액션 VFX 전수 연동·인터셉터/스케치/마봉검/트랜스 변신·머티리얼 셰이더 토글 정제 (v8)

### 10.1 Unity 머티리얼 셰이더 토글 게이트 정제 (`781`종 번들 / `3,401`개 머티리얼 전수 감사)
- Unity Custom Effect 셰이더(`m_ShaderKeywords` × `m_SavedProperties.m_Floats`) 전수 분석 결과, 인스펙터에서 비활성화된 토글 뒤에 이전 프리셋 값이 잔류하는 사례 `1,345`건을 확인·제거:
  - `_UseGradient > 0.5` / `GRDIENT_ON` (`1,849`건 100% 일치, 불일치 `0`건): 비활성 상태의 잔류 `_GradientBlackColor`/`_GradientWhiteColor` **`594`건** 제거 → `EF_FF6_SlotChokobo04` 등 컬러 스프라이트 파티클의 오탐 갈색 틴트를 완전 해소하고 원작 황금빛 초코보 색상 복원.
  - `_BaseScroll > 0.5` / `SCROLL_ON`: 비활성 잔류 `_BaseScrollX/Y` **`487`건** 제거.
  - `_UseMask > 0.5` / `MASK_ON`: 비활성 잔류 `_MaskTex` **`264`건** 제거.

### 10.2 영웅 핵심 고유 메커니즘·12인 시작 오라·최종 보스 격파 피날레·정본 바닥 그림자 복원
- **티나 환수 변신 (`ef_ff6_transform` / `ef_ff6_transformrevert` + `ReactionType 12 morphSwap`)**:
  - `ff6-vfx-player.js`에 `ReactionType 12`(`morphSwap: true`, `t >= 0.4s`) 추가, 모드 1 미리보기·모드 2 실전 전투 모두 불꽃 한가운데서 실시간으로 분홍빛 환수 티나(`BC_FF6_P001_TR`) 스프라이트로 교체되고 트랜스 종료 시 `ef_ff6_transformrevert` 재생.
- **셀리스 마봉검 (`ef_ff6_runic` + `SWAV_ff6_se838_runic.wav`)**:
  - 마봉검 자세 발동 시점과 적 마법을 MP로 흡수하는 순간 모두 정본 Unity `ef_ff6_runic` 검기 오라와 전용 효과음을 재생.
- **섀도우 충견 인터셉터 (`calcInterceptorProc` + `ef_ff6_istakedown` / `ef_ff6_iswildfang`)**:
  - 섀도우 물리 피격 시 50% 확률로 인터셉터가 공격을 완전 방어(`GUARD`)하고 `226 하운드 태클(ef_ff6_istakedown)` 또는 `227 와일드 팽(ef_ff6_iswildfang)`(실제 5프레임 `EF_FF6_Interceptor00.png` 스프라이트 포함)으로 즉시 반격.
- **릴름 스케치 실전 AI 스킬 발동 (`ef_ff6_sketch`)**:
  - `ef_ff6_sketch` 프리팹(`Dissolve(36)` 포함) 재생 후 대상 몬스터의 실제 `aiVM.script.ops`에서 고유 공격 스킬을 추출·실행.
- **12인 영웅 고유 커맨드 시작 오라 (`HERO_START_VFX` / `getHeroStartVfxName`) & 모그 춤 (`ef_ff6_dance`)**:
  - 로크·에드거·매슈·섀도우·카이엔·가우·셀리스·세쳐·모그·스트라고스·릴름·고고 전원의 `ef_ff6_startaction*` 및 모그 춤(`ef_ff6_dance`)을 커맨드 발동 스텝인 연출로 연동.
- **세쳐 슬롯 보강 (`112 메가 플레어`, `210 미시디아 토끼`, `215 조커 데스`) & 최종 보스 케프카 격파 피날레 (`ef_ff6_lastbossend`)**:
  - `조커 데스(215/216)`(일반몹 즉사/보스 `9999`), `미시디아 토끼(210)`(파티 전체 회복 + 상태이상 일괄 치료 `cureStatus`), `용 3개(112 메가 플레어)` 실전 연동.
  - 최종 보스 케프카(`monsterId === 299` / 편성 `515`) 격파 시 28초 정본 `ef_ff6_lastbossend`(`Dissolve(36)` + `MovePosition(14)` + `CameraShakeStop(1)`) 피날레 연출을 4.2초 홀드와 함께 재생.
- **원작 바닥 그림자 스프라이트 (`Chara/Battle/shadow_bt.png`, `drawGroundShadow`)**:
  - 모드 1·모드 2 영웅 발밑의 단색 타원을 APK 추출 정본 `shadow_bt.png` 스프라이트로 교체.

### 10.3 v8 자동화 + 시각 실측 검증 결과
- **HTTP 200 점검**: **`29/29` 통과** (`ef_ff6_transform`/`transformrevert`/`runic`/`iswildfang`/`istakedown`/`sketch`/`startaction*` 12종/`dance`/`slotchokobo`/`slotdivebomb`/`slotprismflash`/`slotmysidianrabbit`, `Chara/Battle/shadow_bt.png`, `EF_FF6_Interceptor00.png`, `BC_FF6_P001_TR`, `SWAV_ff6_se838_runic.wav`).
- **Headless Chrome V8 단위 테스트**: **`56/56 PASS`** (v8 신규 11종: `HERO_START_VFX` 12인+모그 라우터, `ef_ff6_transform` `t=0.4s morphSwap`, `ef_ff6_runic`+SE, `calcInterceptorProc` 방어/반격, `ef_ff6_iswildfang`/`istakedown` 5프레임 인터셉터, `ef_ff6_sketch`+`Dissolve(36)`, 세쳐 슬롯 4종 프리팹 및 조커 데스/미시디아 토끼 판정, 머티리얼 셰이더 토글 게이트 황금 초코보 무오염 검증, `drawGroundShadow`, 풀 캔버스 렌더 패스 + v2~v7 전체 45종 회귀).
- **Headless Chrome 5종 시각 검수 (콘솔 오류 0건)**:
  - `v8_transform.png`: 불꽃 속 분홍 환수 티나(`BC_FF6_P001_TR`) 실시간 변신 + `트랜스 변신` 배지 + 정본 `shadow_bt.png` 그림자.
  - `v8_wildfang.png`: 섀도우 스텝인 + `EF_FF6_Interceptor00.png` 인터셉터 돌격 스프라이트.
  - `v8_runic.png`: 셀리스 `ef_ff6_runic` 검기 오라.
  - `v8_slotchokobo.png`: 셰이더 토글 정제 후 선명한 원작 황금빛 초코보 떼 돌진 + `타겟 공중 투척` 확인 완료.
  - `v8_slotdivebomb.png`: 칠흑 배경 전환 + 거대 화염구 전체 폭격(`세븐스 플래시`/`다이브 봄`).

---

## 11. 스키마 v7 셰이더(`ALPHA_EDGE_ON`·`SUBTRACT_ON`·5모드 `startColor`)·전설 무기·12인 빈사 필살기 복원 (v9)

### 11.1 APK 781종 번들 전수 감사 기반 스키마 v7 추출 (`781/781` 오류 `0`건, 빈 프리팹 `1`건)
- **Unity Custom Effect 셰이더 핵심 키워드 3종 추가 추출 (`3,401`개 머티리얼 전수 분석)**:
  - **`ALPHA_EDGE_ON` (`2,007`개 활성 이미터 / 전체의 30.2%)**: `_AlphaEdgeColor`, `_AlphaEdgeMin`, `_AlphaEdgeMax`를 `alphaEdge: [r, g, b, min, max]`로 추출해 `getTintedCanvas()`에서 GLSL/HLSL `smoothstep(aeMin, aeMax, aNorm)` 기반 외곽 발광 림 컬러링을 복원 (`ef_ff6_runic` 사파이어 블루 오라, `ef_ff6_hitslashultima` 백색 코어+시안 광선검, `ef_ff6_raise` 황금/청색 천사광, `ef_ff6_dspriotblade` 에메랄드 성광, `ef_ff6_dspstarprism` 황금 별빛).
  - **`SUBTRACT_ON` (`133`개 활성 이미터)**: 가산 백화 대신 어두운 감산 그림자 패스(`subtract: true`)로 분리해 `ef_ff6_raise`, `ef_ff6_bushitigerr`, `ef_ff6_impsong` 등의 암흑/음영 대비를 복원.
  - **`MASK_SCROLL_ON` (`181`개 머티리얼)** 및 **`SpriteRenderer` 커스텀 셰이더 (`27`개 활성 스프라이트)**: `SpriteRenderer`에도 `gradBlack`/`gradWhite`/`alphaEdge`/`baseToAlpha`/`subtract` 셰이더 파이프라인을 연결하고 `TrailRenderer` 외곽 색상에 `alphaEdge` 폴백을 연동.
- **Unity `InitialModule.startColor` 5모드 전수 복원 (`877`개 활성 이미터) & 물리 모듈 3종**:
  - 단일색(`0`) 외 `Gradient(1)`, `RandomBetweenTwoColors(2)`, `TwoGradients(3)`, `RandomColor(4)`를 `colorMin`/`startColorMode`/`startColorGrad`/`startColorGradMin`으로 추출·샘플링 (`ef_ff6_cyclonic`, `ef_ff6_espearthenwall` 등 백색 고정 해소).
  - `InheritVelocityModule`(`inheritVel`), `RotationBySpeedModule`(`rotBySpd`), `CollisionModule`(`bounce` 지면 탄성 바운스) 추출·구동 (`49`개 활성 이미터).

### 11.2 전설 무기 `weapon.csv` 실측 ID 교정·특수 프로크 & 12인 빈사 필살기 연출 보강
- **`ff6-formulas.js` 전설 무기 실측 ID 교정 및 특수 `process_prog` 복원**:
  - **알테마 웨폰(`id=30`)** HP 비율 방어무시 판정(`weapon.id === 30`) 및 **밸리언트 나이프(`id=11`)** 감소 HP 보너스·방어무시 판정 교정.
  - **블러드 소드(`id=20`)** HP 흡수(`drainHp`), **힐 로드(`id=53`)** 대상 회복, **참철검(`id=27`, `SWORD_THAT_CUTS_IRON`)**·**암살 무기(`ASSASIN_WEAPON`: `7`/`43`/`78`/`82`)** 비보스 25% 즉사(`instantKill`), **도적의 나이프(`id=6`, `THIEFS_KNIFE`)** 50% 자동 훔치기(`autoSteal`)를 `calcPhysicalDamage()`와 모드 2 전투(`battle-sim.js`)에 연동.
- **12인 빈사 필살기(`ef_ff6_dsp*`) 시전자 라우팅 및 포즈 폴백 (`battle-sim.js`)**:
  - `DSP_CASTER_MAP`으로 12종 빈사 필살기 전원을 각 고유 영웅(티나·로크·카이엔·섀도우·에드거·매슈·셀리스·스트라고스·릴름·세쳐·모그·가우)과 정확히 매핑.
  - 모드 1·모드 2 영웅 스프라이트 프리로드에 `WalkL_02`, `RightAttack_00`, `FingerUp_00/01`, `IdleR_00` 등 `MOTION_TO_FRAME` 포즈를 추가하고 미로드 프레임에 `Idle_00` 폴백을 적용해 `ReactionType 16` 모션 키프레임 전환 시 영웅 깜빡임을 완전 제거.

### 11.3 v9 자동화 + 시각 실측 검증 결과
- **HTTP 200 점검**: **`27/27` 통과** (12종 `ef_ff6_dsp*` 빈사 필살기 전원, `ef_ff6_runic`, `ef_ff6_hitslashultima`, `ef_ff6_raise`, `ef_ff6_hitassassin`, `ef_ff6_cyclonic`, `ef_ff6_espearthenwall` 등).
- **Headless Chrome V8 단위 테스트**: **`36/36 PASS`** (v9 신규 10종: 스키마 v7 `ALPHA_EDGE_ON`/`SUBTRACT_ON` 추출, 픽셀 실측 검증 `plainRGB=255,255,255 → runicRGB=39,113,176 / subRGB=6,14,32`, 5모드 `startColor`, 12인 빈사 필살기 프리팹, 알테마 웨폰 `fullHP=7087 / lowHP=708`, 밸리언트 나이프 `fullHP=5250 / lowHP=9570`, 블러드 소드 흡수/힐 로드 회복, 참철검·암살 무기 보스 면역 즉사/도적의 나이프 자동 훔치기, `CollisionModule` 바운스 + `RotationBySpeedModule`, 풀 캔버스 렌더 패스 + v2~v8 전체 26종 회귀).
- **Headless Chrome 5종 시각 검수 (콘솔 오류 0건)**:
  - `v9_runic_sapphire.png`: 셀리스 마봉검(`ef_ff6_runic`) `ALPHA_EDGE_ON` 사파이어-아이스블루 검기 오라 실측 확인.
  - `v9_dspriotblade.png`: 티나 빈사 필살기 `라이엇 소드` 에메랄드 성광 폭발 확인.
  - `v9_dspredcard.png`: 세쳐(`BC_FF6_P010`) 스텝인 포즈 유지 + `블러디 카드` 연속 카드 타격 확인.
  - `v9_dspstarprism.png`: 릴름(`BC_FF6_P009`) 시전 + `스타 프리즘` 황금 `ALPHA_EDGE_ON` 별빛·스크롤·래스터 파동 확인.
  - `v9_raise_alphaedge.png`: 셀리스 `레이즈` 황금/청색 `ALPHA_EDGE_ON` 천사광 + `SUBTRACT_ON` 대비 확인.

---

## 12. 스키마 v8 풀 커스텀 셰이더(`POLAR`·`CUTOFF`·`DISSOLVE`·`PIXELATE`·HDR)·`AnimationClip` 머티리얼 커브·100% 연출 리액션 복원 (v10)

### 12.1 APK 781종 번들 스키마 v8 전수 추출 (`781/781` 오류 `0`건, 빈 프리팹 `1`건)
- **Unity Custom Effect 셰이더 7종 풀 파이프라인 추출 및 `getTintedCanvas()` 실시간 구동**:
  - **`POLAR_ON` (`132`개 활성 이미터)**: 직교 UV를 극좌표 `(각도×tileX + scrollX·t, 반지름×tileY - scrollY·t)`로 실시간 워프·원형 페더링(8단계 위상 캐시) → `그랜드 트라인(ef_ff6_granddelta)` 5분할 방사 빛줄기, `프로테스(ef_ff6_protect)` 원형 황금 보호막, `헤이스트(ef_ff6_haste)` 20갈래 성광, `세븐스 플래시(ef_ff6_slotprismflash)` 무지개 와류, `서던 크로스`·`메테오` 충격파 링을 원작 원형 기하로 복원.
  - **`HDR _Emission / _AEmission` (`3,016`개 활성 이미터 / 전체의 45.4%)**: 코어 및 `ALPHA_EDGE_ON` 외곽 발광 강도를 HDR 게인으로 증폭.
  - **`CUTOFF_ON` (`676`개 활성 이미터)**: `_CutOffThreshold` 기준 저알파 잔광 제거 및 선명한 픽셀아트 실루엣 복원(`ef_ff6_death`, `ef_ff6_meteor`, `ef_ff6_transform`, `ef_ff6_dspriotblade`).
  - **`DISSOLVE_ON` (`463`개 활성 이미터)**: `_NoiseTex` 기반 수명 진행 침식 + 발광 연소 림(6단계 위상 캐시).
  - **`PIXELATE_ON` (`138`개 활성 이미터)** · **`ALPHA/COLOR_REDUCTION_ON` (`130`개 활성 이미터)** · **`MASK_SCROLL_ON` (`181`개 머티리얼)**: SNES 레트로 픽셀 블록 양자화·단계적 팔레트 밴딩·마스크 스크롤 오프셋 적용.
- **`AnimationClip` 미해독 CRC32 해시 12종 해독 및 `95`개 실시간 셰이더 커브 복원**:
  - `SpriteRenderer` `m_Color.r/g/b`(`2526845255`/`4215373228`/`2334886179`, `65`개 스프라이트, 타이탄 `ef_ff6_espearthenwall` 등) → `anim.rgb` 실시간 색조 변조.
  - `ParticleSystemRenderer` `material._GradientWhiteColor.r/g/b`(`0x4..0x6|0xf2ee8da`, `ef_ff6_slotprismflash` 무지개 색순환) → `anim.gw` 실시간 그라디언트 화이트 변조.
  - `material._BaseOffsetX/Y`(`2281149706`/`2163254684`, `ef_ff6_hitkatanayellow` 등 `62`개 검기 와이프) → `anim.uvOff` 실시간 UV 스크롤.
- **`EffectReactionInspector` 잔여 타입 전수 복원 (`29/29 = 100%` 커버리지 달성)**:
  - `type=15`(`ef_ff6_gravija` 중력 압착/부양 `maxPos`), `type=42`(`ef_ff6_swichchadarnook1` 등 24종 보스 폼 전환 플래시), `type=43`(`ef_ff6_dspmiragedive` 로크 미라지 다이브) 추출·렌더 완료.

### 12.2 v10 자동화 + 시각 실측 검증 결과
- **HTTP 200 점검**: **`24/24` 통과** (`ef_ff6_protect`/`haste`/`granddelta`/`southerncross`/`meteor`/`death`/`quake`/`slotprismflash`/`hitkatanayellow`/`espearthenwall`/`gravija`/`swichchadarnook1`/`dspmiragedive` 등).
- **Headless Chrome V8 단위 테스트**: **`15/15 PASS`** (v10 신규 8종 픽셀 실측 검증: `POLAR_ON` 모서리 투명`(0,0)`·내부 `2,304px`, `CUTOFF_ON` 저알파 헤이즈 `8,296 → 3,351px`, `DISSOLVE_ON` 수명 침식 `2,724 → 530px`, HDR `_Emission` 휘도 `21.6 → 29.1` + `PIXELATE_ON(96)` + `ALPHA_REDUCTION(32)`, 해독된 `AnimationClip` `sprRgb`/`prismGw`/`katanaUvOff`, `ReactionType 15/42/43`, 9종 스펠 풀 캔버스 렌더 0오류 + v2~v9 전체 7개 통합 회귀).
- **Headless Chrome 5종 시각 검수 (콘솔 오류 0건)**:
  - `v10_granddelta.png`: 스트라고스 `그랜드 트라인` 중앙 흑색 삼각형 + `POLAR_ON` 5분할 청백 방사광 확인.
  - `v10_protect_polar.png`: 셀리스 `프로테스` `POLAR_ON` 원형 황금 보호막 + `ALPHA_REDUCTION_ON` + HDR 발광 확인.
  - `v10_haste_polar.png`: 셀리스 `헤이스트` `POLAR_ON` 20갈래 적금 성광 + `유닛 발광` 확인.
  - `v10_slotprismflash.png`: 세쳐 `세븐스 플래시` `POLAR_ON` + 애니메이션 `_GradientWhiteColor` 무지개 와류 확인.
  - `v10_death_cutoff.png`: 티나 `데스` `CUTOFF_ON` + `PIXELATE_ON` 선명한 심청 보이드 소용돌이 확인.

---

## 13. 스키마 v9 `NOISE_ON` 실시간 UV 왜곡·몬스터 정본 바닥 그림자·781종 전체 VFX 직접 미리보기·리레이즈/선고/인카운터 전환 복원 (v11)

### 13.1 APK 781종 번들 스키마 v9 및 몬스터 그림자·인카운터 사운드 추출
- **`NOISE_ON` 실시간 UV 플라즈마/열기 왜곡 (`1,317`개 활성 이미터 / 전체의 19.8%)**:
  - `_NoiseScale`, `_NoiseScrollX/Y`, `_NTileX/Y`, `_NoiseTex`를 `noiseFx`로 추출하고 `getTintedCanvas()`에서 6단계 위상 캐시 기반 UV 변위 패스를 구동 → `파이어`, `이프리트 지옥의 화염`, `블리자가`, `알테마`, `서던 크로스`, `데스`, `세븐스 플래시` 등의 화염·냉기·플라즈마가 원작처럼 유기적으로 일렁이도록 복원.
- **`SCALE_WITH_ALPHA_ON` (`103`개 활성 이미터)** & **`_FlipX`** 추출·적용.
- **몬스터 정본 바닥 그림자 스프라이트 (`MN_FF6_XXX_Shadow.png`, `315/508`종 매칭)**:
  - `compile_battle_engine_db.py`에서 디스크에 존재하는 `83`종 고유 `MN_FF6_*_Shadow.png`를 팔레트 변형 포함 `315`종 몬스터(`shadowTex`)에 404 없이 자동 매핑.
  - 본체 스프라이트와 동일한 캔버스 크기·피벗(`30×48` 등)으로 발밑 정밀 정렬(`drawMonsterShadow`)하고, 매슈 메테오 스트라이크(수플렉스) 공중 투척 시 지면에 고정된 채 고도에 비례해 축소되도록 구현.
- **공식 인카운터 전환 SE (`encount_effect.csv` `se_asset_id=13` → `SWAV_ff0_se022_encount.wav`)**:
  - `battle_engine_db.json`(`audioSys.seEncounter`)에 추가하고 모드 2 전투 시작 시 `0.55초` 방사형 줌-스월 전환 커튼(`drawEncounterIntro`, 보스전 적백 플래시 구분)과 동기화 재생.

### 13.2 781종 전체 Unity VFX 직접 URL 미리보기 & 모드 2 리레이즈·죽음의 선고 복원
- **781종 전수 직접 미리보기 (`app.js` `/?preview=ef_*`)**:
  - 카탈로그 스킬 카드에 직접 연결되지 않은 보스기(`ef_ff6_southerncross`, `ef_ff6_lastbossend`, `ef_ff6_swichchadarnook1`)·무기 타격기(`ef_ff6_hitslashultima`, `ef_ff6_trailslash01*`)·보조기(`ef_ff6_reraise`) 등 **781종 Unity 프리팹 전부**를 `/?preview=<프리팹명>`으로 즉시 시뮬레이션·사운드 오디션 가능하도록 확장.
- **모드 2 `ef_ff6_reraise` 부활 연출 & `COND.DOOM`(죽음의 선고) 카운트다운 (`battle-sim.js`)**:
  - 리레이즈 발동 시 정본 `ef_ff6_reraise`(26이미터·황금 천사 스프라이트·`SWAV_ff6_se777_reraise`) 실시간 재생.
  - `COND.DOOM` 적용 유닛 머리 위 `10 → 0` 실시간 카운트다운 숫자 렌더 및 `0` 도달 시 `ef_ff6_death` 처형 발동.

### 13.3 v11 자동화 + 시각 실측 검증 결과
- **HTTP 200 점검**: **`20/20` 통과** (`ef_ff6_southerncross`/`hitslashultima`/`reraise`/`lastbossend`/`esphellfire`/`blizzaga`, `MN_FF6_001/002_Shadow.png`, `SWAV_ff0_se022_encount.wav` 등).
- **Headless Chrome V8 단위 테스트**: **`14/14 PASS`** (v11 신규 7종: 스키마 v9 `NOISE_ON`/`SCALE_WITH_ALPHA_ON` 추출, 픽셀 실측 `NOISE_ON` 위상 0 vs 0.5 변위 **`47,451px`**, 몬스터 정본 그림자 **`315/508`종** + 수플렉스 리프트 축소, `drawEncounterIntro` + `se022_encount`, `ef_ff6_reraise` 26이미터 활성, `ef_ff6_southerncross`/`ef_ff6_hitslashultima` 직접 프리팹 검증, 풀 캔버스 렌더 0오류 + v2~v10 전체 7개 통합 회귀).
- **Headless Chrome 5종 시각 검수 (콘솔 오류 0건)**:
  - `v11_southerncross_direct.png`: `/?preview=ef_ff6_southerncross` 직접 열기 + 109이미터 십자 태양광·`POLAR_ON`·`NOISE_ON` 확인.
  - `v11_hitslashultima_direct.png`: `/?preview=ef_ff6_hitslashultima` 알테마 웨폰 직접 미리보기·`SWAV_ff6_se874_hitslashultima` 확인.
  - `v11_reraise_direct.png`: 셀리스 머리 위 `ef_ff6_reraise` 황금 천사 + `SWAV_ff6_se777_reraise` 확인.
  - `v11_esphellfire_noise.png`: 이프리트 지옥의 화염 `NOISE_ON` 열기 왜곡 화염구 + 래스터 파동 확인.
  - `v11_battle_shadows.png`: 제국군 병사×2 발밑 정밀 정렬 `MN_FF6_002_Shadow.png` 그림자 + 방사형 인카운터 전환 연출 확인.










