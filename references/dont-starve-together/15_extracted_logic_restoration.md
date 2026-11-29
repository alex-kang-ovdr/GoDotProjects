# 15. 원본 Lua 게임 로직 역공학 자동 추출 및 Godot 4.7.2 복원 보고서

> 상위 문서: [00. 목차](00_index.md) | 추출기: `forge/Templates/dont-starve-together/tools/extract_dst_logic.py` | 런타임 엔진: `forge/Templates/dont-starve-together/scripts/dst_logic_engine.gd` | 추출 산출물: `forge/Templates/dont-starve-together/data/dst_logic_extracted.json` (`57.43 KB`)

---

## 1. 역공학 추출 범위 및 자동 파싱 결과 (`scripts.zip`, v763928)

수작업 요약본 대신 로컬 설치본 `scripts.zip`에서 추출된 원본 Lua 소스를 Python 재귀 하강 파서 및 상수 해석기로 직접 역공학해, Godot 4.7.2 런타임에서 **수정 없이 그대로 실행 가능한 로직 데이터(`dst_logic_extracted.json`)** 로 컴파일했다.

| 로직 영역 | 원본 Lua 소스 | 추출·컴파일 결과 | 파싱 실패 |
| :--- | :--- | :--- | :---: |
| **튜닝 상수 해석기** | `scripts/tuning.lua` | **5,784개** 수치 상수 자동 해석 (`SEG_TIME`, `day_time`/`night_time`, `multiplayer_armor_*`, `HEALING_*`, `CALORIES_*`, `SANITY_*`, `PERISH_*`, 보스/방어구/농사/길들이기 상수) | 0 |
| **요리 재료 & 별칭** | `scripts/cooking.lua` | `AddIngredientValues` 기반 **137종** 원물·구이(`_cooked`)·건조(`_dried`) 재료 태그 및 `aliases` 전수 추출 | 0 |
| **요리 냄비 79종 AST** | `scripts/preparedfoods.lua` (68) + `preparedfoods_warly.lua` (11) | **79/79종** `test = function(cooker, names, tags) return ... end` 술어를 휴대용 JSON AST로 100% 컴파일 | **0** |
| **14종 작물 3영양분·계절** | `scripts/prefabs/farm_plant_defs.lua` | **14종** 작물의 `[N, P, K]` 소비/복원량(`S=2, M=4, L=8`), 선호 계절, 수분 소비율, 무게 범위 전수 추출 | 0 |
| **30Hz StateGraph 타임라인** | `scripts/stategraphs/SG*.lua` (9종) | `TimeEvent(N*FRAMES)` + `FrameEvent(N)` 전수 파싱 → 30 FPS 기준 공격 선딜/히트프레임/후딜 산출 | 0 |
| **Brain AI 우선순위 트리** | `scripts/brains/*brain.lua` (7종) | 추격/리쉬 상수 및 `PriorityNode` 행동 노드 순서 추출 | 0 |
| **하운드 웨이브 에스컬레이션** | `scripts/components/hounded.lua` | 5단계 일수 티어(`intro`/`light`/`med`/`heavy`/`crazy`), 경고 시간, 마릿수, 계절 변종(`icehound`/`firehound`), `warglet` 업그레이드 확률 추출 | 0 |
| **19인 캐릭터 스탯** | `scripts/tuning.lua` | 19인 전 생존자 HP/허기/정신력 원작 상수 추출 | 0 |
| **950+ 제작 레시피 & TechTree** | `scripts/recipes.lua` | **950종** `Recipe2` (재료·64종 `TECH.*`·`builder_tag`·`builder_skill`·`numtogive`) + **150종** `DeconstructRecipe` 전수 추출 | 0 |
| **12인 스킬트리 방향성 그래프** | `scripts/prefabs/skilltree_*.lua` (12파일) | **12인 / 359노드**(`root`, `connects`, `parents`, `locks`, `group`, `tags`) 선행 의존 그래프 전수 추출 | 0 |
| **WX-78 23종 회로 모듈** | `scripts/wx78_moduledefs.lua` | **23종** 회로(`slots`, `bar`, 생물 스캔 출처) + 6슬롯 전력 예산 규칙 전수 추출 | 0 |
| **화재 전파 & 단열 열관성** | `components/propagator.lua`, `temperature.lua` | `flashpoint=100`, `prop_range=3.0`, 봄 `0.67×` 사거리 보정, `delta * SEG_TIME / (SEG_TIME + insulation)` 원작 공식 직접 검증 | 0 |
| **전리품 드랍 테이블** | `scripts/prefabs/*.lua` (`SetSharedLootTable`) | **229종** 확률 드랍 테이블 전수 추출 (`deerclops` 눈알+고기8, `krampus` 1% 가방 등) | 0 |
| **월드젠 룸 & 바이옴 가중치** | `scripts/map/rooms/**/*.lua` (`AddRoom`) | **222종** 지상·동굴·달섬 룸 타일 및 `distributeprefabs` 가중치 테이블 전수 추출 | 0 |
| **양념(316조합)·빙결·계절보간** | `spicedfoods.lua`, `freezable.lua`, `seasons.lua` | 왈리 4종 양념(`spice_chili`/`garlic`/`sugar`/`salt`), 3상태 빙결 파쇄(`NORMAL→FROZEN→THAWING`), `0.5 - sin(PI*p)*0.5` 16세그 계절 시계 보간 공식 검증 | 0 |
| **전투·다중방어구·평면압축** | `components/inventory.lua`, `planarentity.lua`, `combat.lua` | `(sqrt(damage*4+64)-8)*4` 평면 개체 물리 피해 압축, 다중 방어구 최대 흡수·비례 내구도 분산, 평면 방어구 균등 분할 차감 공식 추출·복원 | 0 |
| **부패·신선도 희석·식용 감쇠** | `components/perishable.lua`, `edible.lua` | 냉장고(`0.5×`)/얼음(`0.0×`)/소금상자(`0.25×`)/바닥(`1.5×`)/습기(`1.3×`)/겨울(`0.75×`)/여름(`1.25×`) 배수, 스택 희석 공식, 위커바텀 엄격 상함 감쇠 복원 | 0 |
| **습기 이징·이중 정신력·유령 저항** | `components/moisture.lua`, `sanity.lua`, `easing.lua` | Penner `inSine`/`inExpo` 강수·건조 공식, 광기/계몽 모드별 주야간 드레인, `min(G,3)*(1-r²)` 유령 군집 저항 공식 복원 | 0 |
| **비팔로 길들이기·수면 점감 저항** | `components/domesticatable.lua`, `sleeper.lua`, `nightmareclock.lua` | 순종도/성향 감쇠·`domestication_latch`·3대 성향(`ORNERY`/`RIDER`/`PUDGY`), 수면 점감 저항(`max(0.2, 1-0.1*r)`), 악몽 시계 세그먼트 검증 | 0 |
| **해양 어종(18종)·월드젠 태스크(140종)** | `prefabs/oceanfishdef.lua`, `map/tasks/**/*.lua`, `map/tasksets/*.lua` | **18종** 해양 물고기 무게·스태미나·낚시 AI 및 **140종** 월드젠 태스크(`CaveExitTask1..10` 동적 루프 포함) + 지상(`default` 15/15)/동굴(`cave_default` 33/33) 태스크셋 100% 추출 | 0 |
| **17종 비료 N/P/K & 크람푸스(22종)** | `fertilizer_nutrient_defs.lua`, `constants.lua`, `kramped.lua` | **17종** 비료 `[N, P, K]` 수치 전수 추출 및 **22종** `NAUGHTY_VALUE`(글로머=50)·경고 3단계·일수별 크람푸스 증원 공식 복원 | 0 |
| **위그프리드 노래(10)·위커바텀 책(18)** | `prefabs/battlesongdefs.lua`, `prefabs/books.lua` | **10종** 전투 노래(즉발 비용·스킬 게이트) 및 **18종** 마법서(`uses`·`read_sanity`) 전수 추출 | 0 |
| **볼프강·완다·그림자 스포너·보트 선체** | `mightiness.lua`, `oldager.lua`, `shadowcreaturespawner.lua`, `hullhealth.lua` | 근력 5단계 허기 배수(`0.5×~8×`), 완다 노화 지연 피해(`0.4×`·치유 상쇄), 공포부리 `<0.1` 임계치, 보트 선체 `cos75°` 스침 무시·누수(`0.5/1.0 DPS`) 공식 복원 | 0 |
| **새총 탄약(17)·장신구(37)·조류(13타일)** | `slingshotammo.lua`, `tuning.lua`, `birdspawner.lua` | 월터 **17종** 탄약(물리·평면 피해·특수효과), **37종** 장신구 돼지왕 금화 교환표, **13종** 육지·해양 타일별 계절 조류 스포너 전수 추출 | 0 |
| **들불·균열·연료 연소·그로기** | `wildfires.lua`, `riftspawner.lua`, `fueled.lua`, `grogginess.lua` | 여름 낮 `>80°C` 자연발화(`0.2`), 달/그림자 균열 상한(`1`), 비 캠프파이어 연소 가속(`1+2.5p`), 그로기 `0.4×` 감속·`10s` 기절 머신 복원 | 0 |
| **유령 비약(9)·워톡스·우디·맥스웰** | `ghostly_elixirs.lua`, `wortox_soul_common.lua`, `wereness.lua`, `tuning.lua` | 웬디 **9종** 비약, 워톡스 영혼 치유(`max(5, 20-2*(n-1))`·완다 제외)·20과부하, 우디 3변신(`6.6`/`5.4`/`8.4`), 맥스웰 그림자 분신 정신력 예산 복원 | 0 |
| **폭풍·개미사자·도구/무기 내구도(97종)** | `stormwatcher.lua`, `antlion.lua`, `tuning.lua` | 모래/달폭풍 7단계 양자화·`0.4×` 감속·고글 면역, 개미사자 4.2일 분노 타이머(`0.8×` 단축), **97종** 전수 도구/무기 내구도(`GOLDENTOOLFACTOR=4×` 포함) 자동 추출 | 0 |
| **선호음식(18)·왈리기억·건조대(20)** | `prefabs/*.lua`, `foodmemory.lua`, `meats.lua` | **18인** 선호 음식 `+15` 허기 보너스, 왈리 2일 음식 기억 감쇠(`0.9~0.3`), **20종** 건조대 아이템·비 일시정지 규칙 전수 추출 | 0 |
| **보온석·웜우드개화·어인왕·보스/장비(41/35/15)** | `heatrock.lua`, `bloomness.lua`, `wurt.lua`, `tuning.lua` | 보온석 5단계 상대온도(`-30/-10/10/30`)·`1/8` 내구도, 웜우드 봄 만개 유지, 어인왕 3종 버프, **41종** 보스·몬스터 및 **35종** 방어구/**15종** 무기 마스터 스탯 전수 추출 | 0 |

---

## 2. 핵심 역공학 복원 엔진 (`DSTLogicEngine`)

### 2.4 추가 복원 엔진 (Pass 2 ~ Pass 8)
- **950종 `Recipe2` & TechTree 검증기 (`can_craft_recipe2`)**: 64종 원작 `TECH.*` 티어, 캐릭터 전용 `builder_tag`(예: 윌로우 `pyromaniac` → `lighter`), 스킬 해금 조건(`builder_skill`), 정확한 재료 수량 검증
- **12인 360노드 방향성 스킬트리 그래프 (`can_unlock_tree_node`)**: `root` 노드 선행 해금 후 `parents` 연결 노드만 해금 가능한 원작 DAG 위상 검증(예: `wilson_alchemy_1` → `wilson_alchemy_2` → `wilson_alchemy_5`)
- **WX-78 23종 회로 6슬롯 전력 예산 엔진 (`wx78_can_plug_module`, `wx78_calc_circuit_bonuses`)**: 6칸 초과 차단 및 `maxhealth2`/`movespeed2`/`nightvision`/`heat`/`cold` 스탯 합산
- **열관성 단열 & 화재 열 전파 (`calc_insulated_temp_delta`, `step_fire_propagators`)**: `DSTWorldSim` 체온 루프에 원작 `30 / (30 + insulation)` 공식을 직접 적용하고(윌슨 수염 겨울 단열 `135`), 봄철 화재 사거리 `0.67×` 축소 및 `flashpoint=100` 점화 전파를 복원
- **229종 확률 루트 & 222종 월드젠 룸 & 140종 태스크셋 (`roll_shared_loot`, `sample_worldgen_room_prefabs`, `get_worldgen_taskset_plan`)**: 원작 `SetSharedLootTable` 확률 드랍 롤러, `AddRoom` 프리팹 샘플러, 지상/동굴 `AddTaskSet` 청사진 빌더 복원
- **계절 16세그 사인 보간 & 왈리 4양념 & 3상태 빙결 파쇄 (`calc_interpolated_season_segs`, `apply_spice_to_food`, `step_freezable`)**: `DSTWorldSim.get_season_segs()`에 원작 일별 사인 보간 직접 적용
- **전투/평면압축/다중방어구 & 부패/식용 감쇠 (`resolve_combat_hit`, `calc_perish_rate_mult`, `dilute_perish_stack`, `eval_edible_with_spoilage`)**: `DSTWorldSim.eat_food()`에 원작 신선/눅눅/상함 및 위커바텀 감쇠 엔진 직접 연동
- **습기 이징·이중 정신력·비팔로 길들이기·수면 점감·해양 낚시 (`step_moisture`, `calc_sanity_rate`, `step_beefalo_domestication`, `step_sleeper_diminishing`, `step_ocean_fish_reel`)**: 18종 해양 어종 스태미나 낚시 루프 및 생존/상태이상 원작 공식 런타임 복원
- **17종 비료·크람푸스·전투노래·마법서·볼프강/완다/그림자/보트선체 (`apply_fertilizer_to_soil`, `step_krampus_naughtiness`, `can_cast_battlesong`, `can_read_book`, `step_wolfgang_mightiness`, `step_wanda_oldager`, `calc_shadow_spawner_target`, `resolve_boat_hull_collision`)**: 캐릭터 고유 자원 및 월드 이벤트·항해 물리 원작 공식 런타임 복원
- **새총(17)·장신구(37)·조류·들불·균열·연료·그로기 (`resolve_slingshot_shot`, `get_pigking_gold_payout`, `pick_seasonal_bird`, `check_wildfire_ignition`, `step_rift_spawner`, `step_fueled_burn`, `step_grogginess`)**: 원거리 평면 탄약·돼지왕 경제·계절 생태·엔드게임 균열·연료/상태이상 원작 공식 런타임 복원 (`DSTWorldSim` 모닥불 비 가속·전투 다중방어구/평면 판정 직접 연동)
- **웬디 비약(9)·워톡스·우디·맥스웰·폭풍·개미사자·도구 내구도 (`eval_ghostly_elixir`, `eval_wortox_soul_heal`, `step_wortox_souls`, `step_woodie_wereness`, `calc_maxwell_puppet_budget`, `calc_storm_speed_mult`, `step_antlion_rage`, `step_tool_durability`)**: 생존자 고유 메커니즘·환경 폭풍·계절 보스 공물·도구 내구도 원작 공식 런타임 복원
- **선호 음식(18)·왈리 기억·건조대(20)·보온석·웜우드 개화·어인왕 (`eval_favorite_food_bonus`, `step_warly_food_memory`, `step_drying_rack`, `eval_heatrock_state`, `step_wormwood_bloomness`, `eval_mermking_buffs`)**: `DSTWorldSim.eat_food()` 선호 음식 `+15` 보너스 직접 연동 및 보온석/건조대/개화/어인왕 런타임 복원

---

## 3. 자동화 회귀 검증 결과
- Python 추출기 크로스체크: **12/12** 원작 레시피 조합 PASS (`ast_failures == 0`)
- Godot 4.7.2 헤드리스 회귀 테스트 (`tests/dst_restore_tests.gd`): **174개 체크 전체 PASS**
  - 79종 AST 요리, 14종 작물 N/P/K·7스트레스, 외눈사슴 31f 카이팅 회피, `hounded.lua` 웨이브 에스컬레이션
  - 950종 `Recipe2` 윌로우 `pyromaniac` 태그 게이트, 12인 360노드 스킬트리 부모 선행 차단/해금, WX-78 23종 회로 6슬롯 상한, 단열 열관성 `-10 * 30/150 = -2.0`, 봄철 화재 전파 사거리(`0.67×`) 분리 검증
  - 229종 루트 테이블(`deerclops` 눈알+고기 8), 222종 월드젠 룸(`Forest` 샘플링), 16세그 계절 보간, 왈리 4양념(`perogies+salt=50HP`, `chili=1.2×`, `garlic=0.67×`), 3상태 빙결 파쇄 검증
  - 평면 개체 물리 압축(`54.16`), 다중 방어구 비례 내구도·평면방어 균등 분할(`46` 마모), 부패 다중 배수·스택 희석(`80.0`)·위커바텀 상함 감쇠, `inSine`/`inExpo` 습기·건조, 광기/계몽 유령 군집 저항(`1.5×`), 비팔로 길들이기 래치(`RIDER`), 수면 점감 하한(`0.2×`), 18종 해양 어종 낚시 스태미나 및 140종 지상/동굴 월드젠 태스크셋(15/15 · 33/33) 검증
  - 17종 비료(`compostwrap` +[24,32,24]), 크람푸스 글로머(50) 즉발 3마리 소환, 10종 전투노래 스킬 게이트, 18종 위커바텀 마법서(`book_tentacles` -50 정신력), 볼프강 기아 8× 감쇠, 완다 노화 지연피해(7yr/s) 및 치유 상쇄, 그림자 스포너 공포부리 `<0.1` 분기, 보트 선체 `cos75°` 스침 무시 및 `med_leak` 1.0 DPS 검증
  - 17종 월터 새총 평면 탄약(`lunarplanthusk`=68), 37종 장신구 돼지왕 금화(`trinket_26`=9G), 계절 조류(`robin_winter`/`puffin`/`canary`), 여름 들불 `>80°C`, 균열 상한(1), 비 연료 3.5× 가속, 그로기 `0.4×` 감속·`10s` 기절 검증
  - 9종 웬디 유령 비약(`fastregen`=600HP), 워톡스 영혼 치유(완다 제외 18HP)·20과부하(-20정신력), 우디 보름달 비버/거위(`8.4`), 맥스웰 분신 예산(`90%`), 모래폭풍 `0.4×`·고글 면역, 개미사자 분노(`1612.8s`), 97종 도구 내구도(`goldenaxe`=400) 검증
  - 18인 선호 음식(`baconeggs` +15), 왈리 기억 감쇠(`1.0→0.9→0.8`), 20종 건조대 비 일시정지, 보온석 5단계(`HOT`/`60°C`/`0.875`), 웜우드 봄 만개(`1.2×`), 어인왕 3버프, 35+ 보스·몬스터 및 20+ 방어구 마스터 검증

## 10. 이펙트 셰이더 70종(`.ksh`→`.glsl`) 역공학 추출 및 Godot 4.7.2 복원
- **추출 도구**: `forge/Templates/dont-starve-together/tools/extract_dst_shaders.py` → `data/dst_shaders_extracted.txt`
  - 원작 `extracted_assets/shaders/`의 **70종 전체** `.glsl` (Vertex + Fragment 2스테이지)에서 유니폼·`#define` 매크로·상수·색상 벡터를 자동 파싱하고 핵심 이펙트 셰이더 **43종**을 **9개 Godot 4.7.2 GL Compatibility/WebGL2 런타임 셰이더 포트**(`scripts/dst_shaders.gd`)로 매핑·복원
- **9종 Godot 4.7.2 런타임 셰이더 포트 (`DSTShaders`)**:
  1. `postprocess_master` (`canvas_item`, `hint_screen_texture`): `postprocess_colourcube` + `postprocess_distort`(`RANGE=0.00625`, `TIME_SCALE=50.0`) + `postprocess_lunacy`(`Overlay`) + `postprocess_moonpulse`(`vec3(0.64,0.90,0.98)`) + `moonstorm`(`CENTER_COLOR/CORNER_COLOR/DUST_COLOR`, `7Hz` 스토브) + `overheat`(`sin(freq*y - t*vel)*amp` 열기 아지랑이) + `postprocess_zoomblur`(8-tap 방사형 줌블러) + 겨울 서리·밤/동굴 어둠·악몽 야생 붉은 맥동
  2. `ground_ocean_snow` (`spatial`): `ground` + `ground_overlay`(3중 겨울 적설) + `ocean_combined`(3중 카우스틱 `sin(n0+n1+n2)*0.5+0.5`) + `waves`(해안선 포말 파도) + `lighting`(모닥불 지면 방사형 플리커 조명)
  3. `entity_ghost_bloom` (`spatial`): `anim_bloom_ghost`(`BLOOM_STRENGTH=0.4` 영혼 발광 림 + `sin(wx+wz+t*3)` 부유 파동 → 아비게일/플레이어 유령)
  4. `entity_haunted_plasma` (`spatial`): `anim_haunted`/`anim_bloom_haunted`(원작 4파동 플라즈마 간섭 `0.5+0.5*sin(PI*(...)/4)` + RGB 펄스 → 그림자 생물/연료직공)
  5. `entity_holo_planar` (`spatial`): `anim_holo`(`filmSkipRand()` 12스텝 글리치 + 스캔라인 + 10fps 그레인 → 천상의 대변자/변이 외눈사슴/달 수정)
  6. `entity_anim_fx` (`spatial`): `anim`/`anim_bloom`/`anim_fade`(모닥불/발광꽃/용파리 열기 발광 플리커 + 피격 플래시 + 동결 서리 틴트)
  7. `vfx_particle_add` (`spatial`, `blend_add`): `vfx_particle_add`/`vfx_particle`(모닥불 불티, 타격 스파크, 빙결 파편, 평면/그림자 위습)
  8. `vfx_particle_reveal` (`spatial`, `blend_add`): `vfx_particle_reveal`(수명 기반 방사형 충격파 리빌 링)
  9. `boss_telegraph_ring` (`spatial`): `splat`(보스 AoE 경고 진행도 스윕 링 + 완료 시 충격파·파티클·줌블러 연동)

## 11. 원작 KAnim 다중 프레임 클립(59종) 추출·재생 및 6인 고유 스킬(`R`) 복원
- **다중 프레임 KAnim 클립 추출기**: `forge/Templates/dont-starve-together/tools/extract_dst_kanim_clips.py` → `data/dst_kanim_sprites_extracted.txt`
  - 원작 `BILD v6 + ANIM v4` 아핀 행렬 조립에 클립 통합 바운딩박스 하단 고정(`oy = (out_size - pad) - max_y * scale`)을 적용해 **발 떨림 0**의 4프레임 가로 스프라이트시트 **59종** 추출 (정적 폴백 33종 포함 총 `977 KB`):
    - 플레이어블 6인(`wilson`, `willow`, `wolfgang`, `wendy`, `wathgrithr`, `wx78`): `idle_loop` / `run_loop` / `atk` 각 4프레임
    - 아비게일(`ghost_abigail_build` + `ghost_abigail` 붉은 꽃 원작 외형 4프레임) & 플레이어 유령(`ghost`)
    - 모닥불(`campfire.zip` 장작 받침 + `campfire_fire.zip` `level3` 4프레임 타오르는 불꽃 합성) & 요리 냄비(`cooking_loop`)
    - 지면 식생 흔들림(`evergreen`, `sapling`, `grass_tuft`, `berrybush`)
    - 11종 몬스터 및 거인/최종 보스(`spider`, `hound`, `crawlinghorror`, `terrorbeak`, `deerclops`, `mutated_deerclops`, `bearger`, `dragonfly`, `moose`, `fuelweaver`, `celestial_champion`): `idle` / `run`(`walk_loop`) / `atk` 각 4프레임
- **셰이더 & 렌더러 연동**: 4종 엔티티 셰이더(`entity_ghost_bloom`, `entity_haunted_plasma`, `entity_holo_planar`, `entity_anim_fx`)에 `hframes`/`frame_idx` 셀 UV 슬라이싱을 추가하고, `DSTRenderer._apply_kanim_clip()`에서 이동·추격·공격·연료 상태에 따라 클립과 프레임을 실시간 전환
  - 캐릭터 고유 능력 (`[R]` / `고유스킬(R)`) 및 HUD 개선:
    - 윌슨(연금술 변환), 윌로우(베르니 광역 화염 방출·건조·체온 회복), 볼프강(15초 `MIGHTY 2.0×` 포효), 웬디(망자의 비약 회복·아비게일 광역 영혼 폭발), 위그프리드(전사의 투쟁가 회복·공격 버프), WX-78(과충전 광역 낙뢰·가속) 구현 및 전용 3D VFX 링/파티클 연동
    - 좌상단 플랫폼 오버레이와 겹치지 않도록 제작 사이드바 위치 조정(`y = 52`)

## 12. 생태계·연금술 엔진(Lv2)·육포 건조·돼지왕 교역·비팔로 기승·늑대돼지 라이브 복원 (`v1.7.0`)
- **추가 KAnim 다중 프레임 클립 및 원작 아이콘 추출 (`extract_dst_kanim_clips.py`)**:
  - **73종** 4프레임 KAnim 스프라이트시트 + **41종** 정적 스프라이트(`data/dst_kanim_sprites_extracted.txt`, `1.11 MB`) 및 **62종** 인벤토리·제작 아이콘(`data/dst_textures_extracted.txt`) 추출 완료
  - 신규 추출 엔티티/아이템: `beefalo`(`idle`/`run`/`atk`), `pigman`(`idle`/`run`/`atk`), `werepig`(`idle`/`run`/`atk`), `pigking`, `spiderden`, `researchlab2`(연금술 엔진), `meatrack`(건조대), `icebox`(냉장고), `heatrock`(보온석), `hambat`(햄 방망이), `meat_dried`/`monstermeat_dried`(육포), `minerhat`(광부 모자), `beefalohat`(비팔로 모자), `silk`, `beefalowool`, `trinket_4`
- **월드 시뮬레이션·렌더러·HUD 통합 복원 (`dst_world_sim.gd`, `dst_renderer.gd`, `dst_hud.gd`, `main.gd`)**:
  - **숲 돼지왕(`pigking`) 경제 루프**: `DSTLogicEngine.get_pigking_gold_payout()` 연동 장신구(`trinket_*`) 및 육류·계란·생선 공물 → `goldnugget` 즉시 하사 및 정신력 회복
  - **사바나 비팔로(`beefalo`) 무리 생태·길들이기·기승**: 평화 배회, 피격 시 반경 `15m` 무리 협공(Herd Mentality), 풀/잔가지 먹이주기(`DSTLogicEngine.step_beefalo_domestication` 순종도 상승) 후 `Space`/클릭 기승(`8.4` 고속 질주 및 탑승 고도 동기화)
  - **숲 돼지인간(`pigman`) ↔ 보름달 늑대돼지(`werepig`) 변신**: 보름달 밤(`moon_phase == "full"`) 적대적 늑대돼지 변신 및 낮(`day`) 자동 복귀, 렌더러 실시간 KAnim 클립 교체
  - **거미집(`spiderden`) 및 연금술 엔진(`researchlab2`, Tech Lv 2) 테크 루프**: `hambat`(`59.5` 공격력), `minerhat`(양손 자유 머리 광원·야간 찰리 면역), `beefalohat`(`+240` 겨울 단열), `heatrock`(`DSTLogicEngine.eval_heatrock_state` 5단계 화로 축열·발광), `meatrack`(`db.logic.step_drying_rack` 강우 시 일시정지·맑은 날 `meat_dried` 육포 완성), `icebox`(`0.5×` 식량 부패율 감속) 복원

## 13. 마법 조작기(Lv3)·원소 지팡이·양봉·새장·천막·부활 제단·체스터·크람푸스 라이브 복원 (`v1.8.0`)
- **추가 KAnim 다중 프레임 클립(94종) 및 아이콘(82종) 확장 추출 (`extract_dst_kanim_clips.py`)**:
  - **94종** 4프레임 KAnim 스프라이트시트 + **53종** 정적 스프라이트(`data/dst_kanim_sprites_extracted.txt`, `1.33 MB`) 및 **82종** 원작 인벤토리·제작 아이콘(`data/dst_textures_extracted.txt`) 추출 완료
  - 신규 추출 엔티티/아이템: `researchlab4`(요술모자 장치), `researchlab3`(그림자 조작기), `beebox`(양봉장), `birdcage`(새장+까마귀), `tent`(천막), `resurrectionstone`(부활 제단), `beehive`(야생 벌집), `chester`(체스터 동반자 `idle`/`run`), `tallbird`/`koalefant`/`walrus`/`krampus`(`idle`/`run`/`atk` 각 4프레임), `icestaff`, `firestaff`, `cane`, `goldenaxe`, `goldenpickaxe`, `oceanfishingrod`, `eyebrellahat`, `walrushat`, `chester_eyebone`, `bluegem`/`redgem`/`purplegem`, `krampus_sack`, `tallbirdegg`, `honeycomb`
- **월드 시뮬레이션·렌더러·HUD 통합 복원 (`dst_world_sim.gd`, `dst_renderer.gd`, `dst_hud.gd`)**:
  - **마법 프로토타이퍼(`researchlab4` / `researchlab3`) 및 원소 지팡이**: 지상에서 `researchlab3` 건설 시 Tech Lv 3 해금, `icestaff` 원거리 사격(`8.5m`)으로 `DSTLogicEngine.step_freezable` 빙결 상태이상 및 서리 틴트 적용, `firestaff` 화염구 점화(`burn_timer` 지속 화염 피해 및 해동), `step_tool_durability` 유한 내구도 차감
  - **거점 자급자족 & 숙면 & 해양 낚시**: `beebox`(낮 시간 자동 꿀 숙성·수확), `birdcage`(괴물고기/고기 → 신선한 `egg` 변환), `tent`(야간 허기 `-20` 소모 → 체력 `+40`·정신력 `+50` 회복), `oceanfishingrod`(`step_ocean_fish_reel` 해안/보트 생선 어획)
  - **체스터 동반자·크람푸스 악행·부활 제단·명품 장비**: `chester_eyebone` 보유 시 체스터 실시간 점프 추종, 무고한 생물(`koalefant`/`beefalo`/`pigman`/`tallbird`) 살생 시 `step_krampus_naughtiness` 악행 누적 및 `krampus` 소환(`krampus_sack` 드랍), `resurrectionstone` 유령 상태 최대 체력 페널티 `0%` 완전 부활, `cane`(`+25%` 이동속도), `eyebrellahat`(`100%` 완전 방수·`+240` 여름 단열), `walrushat`(정신력 오라·겨울 단열) 복원

## 14. 생존자 12인 로스터 확장·하운드리우스 포탑·눈싸개·판 플루트 수면·생명 부적 복원 (`v1.9.0`)
- **추가 KAnim 다중 프레임 클립(128종)·초상화(12종)·아이콘(93종) 전수 무결점 추출 (`extract_dst_kanim_clips.py`)**:
  - 플레이어블 코어 생존자 **12인 전원**(`wilson`, `willow`, `wolfgang`, `wendy`, `wathgrithr`, `wx78`, `woodie`+`werebeaver`, `waxwell`, `wickerbottom`, `webber`, `winona`, `wes`)의 원작 4프레임 `idle`/`run`/`atk` KAnim 스프라이트시트 및 원작 `bigportraits` 초상화 12종 추출 완료
  - 신규 구조물·생물 KAnim 및 아이콘: `firesuppressor`(눈싸개 기계), `eyeturret`(하운드리우스 포탑 `idle`/`atk`), `pighouse`(돼지 집), `frog`(개구리 `froglegs`), `knight`(태엽장치 나이트 `gears`), `tentacle`(늪지 촉수), `panflute`, `amulet`, `frogglebunwich`
- **신규 6인 고유 기믹·거점 자동 방어·판 플루트 수면·생명 부적 연동 (`dst_world_sim.gd`, `dst_renderer.gd`, `dst_hud.gd`, `main.gd`)**:
  - **우디(`woodie`)**: `step_woodie_wereness` 보름달 및 `[R]` 비버인간(`werebeaver`) 실시간 외형·스탯 변신 및 상록수 1타 즉발 벌목
  - **맥스웰(`waxwell`) / 위커바텀(`wickerbottom`) / 웨버(`webber`) / 위노나(`winona`) / 웨스(`wes`)**: 그림자 분신 소환·정신력 오라, 내장 과학 Lv 1·마법서 작물 즉시 만개 및 촉수 낙뢰, 거미 비선공 동족 친화·괴물고기 페널티 면역, 투석기 광역 포격·화로 완충, 마임 풍선 기절 연쇄 폭발
  - **거점 자동 방어 & 마법 아티팩트**: `eyeturret`(반경 `12.5m` 적 자동 레이저 요격), `firesuppressor`(주변 농장 자동 수분 공급 및 과열 냉각), `panflute`(`step_sleeper_diminishing` 반경 `12.5m` 광역 수면 `💤`), `amulet`(치명타 사망 시 유령화 없이 즉시 부활) 복원

## 15. 5대 레이드 보스(여왕벌·클라우스·개미사자·독꺼비·말바트로스)·글로머·소금 상자·순간이동 복원 (`v1.10.0`)
- **추가 KAnim 클립(151종)·정적 스프라이트(76종)·아이콘(104종) 무결점 추출 (`extract_dst_kanim_clips.py`)**:
  - **5종 대형 레이드 보스**(`beequeen`, `klaus`, `antlion`, `toadstool`, `malbatross`) 및 늪지 어인(`merm` / `mermhouse`), 글로머(`glommer` / `statueglommer`), 소금 상자(`saltbox`)의 원작 4프레임 KAnim 스프라이트시트 추출 완료
  - 신규 전설 보상 및 고대 아티팩트 원작 아이콘: `hivehat`(여왕벌 왕관), `royal_jelly`·`jellybean`, `deserthat`(사막 고글), `townportaltalisman`(사막석), `glommerflower`·`glommerwings`, `saltbox`·`saltrock`, `orangestaff`(게으른 탐험가), `yellowamulet`(마기루미네선스)
- **레이드 보스 기믹·사막 개미사자 공물·글로머·소금 상자·고대 유물 연동 (`dst_world_sim.gd`, `dst_renderer.gd`, `dst_hud.gd`, `main.gd`)**:
  - **클라우스(`klaus`) 2페이즈 사슬 해방 부활**: 1페이즈(`10,000 HP`) 격파 시 족쇄 해방과 함께 `5,000 HP` 고속 폭주 2페이즈로 부활하며, 최종 처치 시 `krampus_sack`·`amulet`·보석 드랍
  - **개미사자(`antlion`) 평화 공물 & 사막 모래폭풍(`stormwatcher.lua`)**: 평화 상태 개미사자에게 장신구·보온석·돌 헌납 시 분노 타이머 연장(`step_antlion_rage`) 및 `townportaltalisman`·`deserthat`(여름 사막 모래폭풍 `0.4×` 감속 `100%` 면역) 지급, 선공 시 `sand_spike` 보스전 전환
  - **여왕벌(`beequeen`) · 독꺼비버섯(`toadstool`) · 말바트로스(`malbatross`)**: 끈적한 꿀 감속 장판(`honey_snare`) 및 `hivehat`(정신력 감소 오라 → 회복 오라 역전), 독성 포자 폭발(`spore_bomb`), 해일 급강하(`tidal_swoop`) 구현
  - **글로머 조각상(`statueglommer`) · 소금 상자(`saltbox`) · 게으른 탐험가(`orangestaff`) · 마기루미네선스(`yellowamulet`)**: 글로머의 꽃 채집 시 비행 글로머 추종 및 정신력 회복 오라(보름달 재개화), 소금 상자 식량 부패율 `0.25×`(신선도 4배 연장), 게으른 탐험가(`H`/재클릭) 전방 `7.5m` 순간이동(`Blink`), 마기루미네선스 몸통 광원 및 `+20%` 가속 복원
