# FF5 Pixel Remaster — Phase 14: 원작 장비(무기 108·방어구 83)·영창/상태 VFX·풍수사 지형(36배경)/춤/동물·쿠루루·25종 보스전 복원

> 원본 APK: `FINAL-FANTASY-V-PIXEL-REMASTER-APK-1.0.2.apk`  
> 추출/빌드 스크립트: [`extract_battle_systems.py`](scripts/extract_battle_systems.py), [`build_skill_catalog_web.py`](scripts/build_skill_catalog_web.py)  
> 웹 전투 엔진/UI: [`ff5-battle-engine.js`](../../docs/game-research/ff5/skill-preview/ff5-battle-engine.js), [`battle-sim.js`](../../docs/game-research/ff5/skill-preview/battle-sim.js)

---

## 1. 확인된 사실 (Verified Facts)

### 1.1 무기 108종(`weapon.csv`) 및 방어구·장신구 83종(`armor.csv`)
`weapon.csv`(108행)와 `armor.csv`(83행)를 `content.csv`, `attribute_group.csv`, `condition_group.csv`, `species_group.csv`, `battle_extra_data.json`과 전수 교차 해석하여 다음 원작 메커니즘을 확인했다.

- **무기 특수 속성 (`weapon.csv`)**:
  - `effective_species` (`species_group.csv`): 종족 특효 2배 배율(예: `맨 이터` id=12 → 인간족 `species=1`, `비룡의 창` id=47 → 용족 `species=5`, `현자의 지팡이` id=82 → 언데드 `species=6`).
  - `back_flag = 1`: 후열 0.5배 물리 감쇄 무시(활·채찍·하프·로드·지팡이·플레일·토르의 해머 등).
  - `trigger_ability_id`: 무기 사용/추가 발동 어빌리티(`디펜더` 913 프로테스, `마사무네` 921 헤이스트, `화염/얼음/번개/포이즌 로드` 917~920, `원더 완드` 155, `현자의 지팡이` 115 등).
  - `id=79 치유의 지팡이`: 물리 공격 대신 대상 HP 회복.
- **방어구·장신구 내성 및 자동 상태이상 (`armor.csv` × `attribute_group.csv` × `condition_group.csv`)**:
  - **속성 내성 (`resistance_attribute`)**: `화염의 반지`(id=82, `resA=108`: 화염 흡수·냉기 무효·수 약점), `산호 반지`(id=83, `resA=109`: 수 흡수·화염 무효·번개 약점), `플레임 실드`(id=12, `resA=102`: 화염 흡수), `아이스 실드`(id=13, `resA=103`: 냉기 흡수), `본 메일`(id=52, `resA=107`: 독 흡수·냉기 반감·화염/성 약점 + 언데드), `천사의 흰 옷`(id=41, `resA=105`: 독 무효).
  - **상태이상 면역 (`resistance_condition`)**: `리본`(id=30, `resC=104`: 독·석화·전투불능·침묵·버서크·혼란·개구리·미니 등 핵심 상태이상 11종 면역), `이지스의 방패`(id=10, `resC=101`: 석화 면역 + 회피 33%), `헤르메스의 신발`(id=79, `resC=113`: 마비·수면·슬로우·스톱 면역), `천사의 반지`(id=81, `resC=114`: 좀비·노화 면역).
  - **장착 시 자동 부여 상태 (`wear_condition_group_id` `151..156`)**:
    - `151` (`가시 면류관` id=39): `출혈(Slip)`
    - `152` (`미라주 베스트` id=42): **`블링크(Blink)`**
    - `153` (`헤르메스의 신발` id=79): **`헤이스트(Haste)`**
    - `154` (`리플렉트 링` id=84): **`리플렉(Reflect)`**
    - `155` (`수호의 반지` id=85): **`리제네(Regen)`**
    - `156` (`저주의 반지` id=86): `죽음의 선고(Doom)`
  - **특수 패시브 장비**: `빨간 구두`(id=80)·`레인보우 드레스`(id=43)·`라미아의 티아라`(id=25) 검무 확률 50% 강화, `도적의 팔 보호대`(id=70) 훔치기 성공률 강화, `엘프의 망토`(id=89) 1/3 물리 회피.

### 1.2 영창 VFX(`chanting.csv`), 상태이상 VFX(`condition.csv`) 및 랜덤 테이블(`ability_random_group.csv`)
- **8대 학파 영창 VFX (`chanting.csv` 45행)**:
  - `white` → `ef_ff0_white`, `black` → `ef_ff0_black`, `summon` → `ef_ff5_summon`, `blue` → `ef_ff5_blue`, `song` → `ef_ff4_sing`, `time` → `ef_ff5_acttimespace`, `spellblade` → `ef_ff5_spellblade`, `dance` → `ef_ff5_dance`.
- **13종 상태이상 시각 오버레이 (`condition.csv`)**:
  - `silence`(`ef_ff0_statsilence`), `sleep`(`ef_ff0_statsleep`), `paralyze`(`ef_ff0_statparalyze`), `blind`(`ef_ff0_statblind`), `poison`(`ef_ff0_statpoison`), `petrify`(`ef_ff0_statmineralization`), `confuse`(`ef_ff0_statconfuse`), `haste`(`ef_ff0_stathaste`), `shell`(`ef_ff0_statshell`), `protect`(`ef_ff0_statproteus`), `reflect`(`ef_ff0_reflect`), `slow`(`ef_ff0_statslow`), `stop`(`ef_ff0_statstop`).
- **가중 랜덤 테이블 (`ability_random_group.csv` 261행)**:
  - **풍수사 `지형(Gaia)`** (`grp=18..38`, 어빌리티 `282..305` 23종): `battle_background_asset.csv`의 **전체 36개 전투 배경** 각각이 `ability_random_group_id`를 통해 4개 가중 지형 기술과 1:1 매핑된다(예: `BG_FF5_01` 초원 → 돌풍/지진/칼날바람/회오리, `BG_FF5_02` 숲 → 브랜치애로/나뭇잎난무/브랜치스피어/덩굴지옥, `BG_FF5_03` 사막 → 모래먼지/유사/데저트스톰/열사, `BG_FF5_05` 동굴 → 쓰나미/푄팬텀/소용돌이/대쓰나미).
  - **무용수 `춤(Dance)`**: 일반 `grp=39`(`미스터리 왈츠` 25% / `둘만의 지르박` 25% / `매혹의 탱고` 25% / `검무` 25%) vs 무용 장비 착용 시 `grp=57`(`미스터리 왈츠` 25% / `둘만의 지르박` 25% / **`검무` 50%**).
  - **사냥꾼 `동물(Animals)`** (`grp=17`): `미시디아 토끼`, `다람쥐`, `벌떼`, `나이팅게일`, `하늘다람쥐`, `매`, `스컹크`, `멧돼지`, `유니콘` 9종.
  - **소환사 `불러내기(Call)`** (`grp=1`): 0 MP로 15종 소환수(`640..654`) 랜덤 호출.
  - **소환 변형**: 초코보 `grp=2`(94% 초코보 킥 / 6% 뚱보 초코보), 오딘 `grp=13`(50% 참철검 / 50% 궁니르).

### 1.3 5번째 주인공 쿠루루(`bc_ff5_p005`) 및 37개 보스 전투 스크립트(`battle_script`)
- `character_asset.csv`의 `character_id=5`(`bc_ff5_p005_j00`~`j22`) **22개 전직 스프라이트 세트**가 `artifacts/ff5/assets/sprites/battle_char/`에 전량 추출되어 있음을 확인했다.
- `artifacts/ff5/data/battle_script/`의 37개 `sc_b_*.json` 파일이 보스전 컷신/스크립트 이벤트(`sc_b_0074.json`, `sc_b_30601.json` 등 한국어 대사 포함)를 담당한다.

---

## 2. 직접 관찰 (Direct Observations & Verification)

- `extract_battle_systems.py` 실행 결과(`artifacts/ff5/data/battle_extra/battle_systems_phase14.json`):
  - `weapons_count = 108`, `armors_count = 83`, `chanting_schools = 8`, `status_vfx_count = 13`, `battle_bg_gaia_count = 36`, `battle_scripts_count = 37`, `krile_job_sprite_sets = 22`.
- `build_skill_catalog_web.py` 재빌드 결과:
  - 5명 주인공(`p001` 바츠, `p002` 레나, `p003` 가라프, `p004` 파리스 + `p005` 쿠루루) × 22전직 = 110 스프라이트 세트 번들링 완료.
  - 전체 **35개 원작 전투 배경 PNG**(`BG_FF5_01..BG_FF5_36`, 미존재 `BG_FF5_31` 제외) 및 지형 힌트 라벨 번들링 완료.
  - 대표 무기 **22종**, 대표 방어구/장신구 **27종**, 아이코닉 보스/전투 인카운터 **25종**(신규 10종: 윙 랩터, 세이렌 언데드 변신, 아르키오에이비스, 퓨로볼로스 ×4, 길가메시 & 엔키두, 모든 것을 아는 자, 미노타우로스, 오딘, 리바이어선, 바하무트) 번들링 완료.

---

## 3. 해석 및 추정 (Analysis & Inference)

- `armor.csv`에서 `빨간 구두(80)`, `레인보우 드레스(43)`, `라미아의 티아라(25)`의 검무 50% 확률 승격(`grp=39` → `grp=57`)과 `엘프의 망토(89)`의 1/3 물리 회피, `도적의 팔 보호대(70)`의 훔치기 확률 강화는 CSV의 `process_prog`가 아닌 IL2CPP 코드 상수 ID 분기로 구현되어 있으며, FF5 원작 규격에 맞춰 `extract_battle_systems.py`와 `ff5-battle-engine.js`에 명시 플래그로 매핑했다.
- `BG_FF5_31`은 `battle_background_asset.csv`에는 행이 존재하나 APK `battle_bg` 번들 내 PNG가 없는 더미 슬롯으로 확인되어 웹 배경 번들에서 안전하게 제외했다.

---

## 4. 자체 기획 (Web Battle Simulator Integration)

- **실시간 4인 파티 장비·쿠루루 편성**: 파티 패널에서 직업·무기(22종)·방어구(15종)·장신구(12종)·서브 어빌리티(13종)를 실시간 변경할 수 있으며, 슬롯 3에서 **가라프 ↔ 쿠루루(`p005` 22전직)**를 원클릭 교체할 수 있다.
- **영창·상태이상 원작 VFX 연동**: 마법·소환·청마법·마법검·노래·춤 시전 시 시전자에게 `chanting.csv`의 학파별 영창 VFX가 먼저 재생되며, 버프·디버프 적용 시 대상에게 `condition.csv`의 상태이상 VFX가 중첩 재생된다.
- **실전 ATB 커맨드 확장**: 서브 어빌리티로 `🌿 지형(현재 36배경 실시간 연동)`, `💃 춤(빨간구두 검무 50%)`, `🐾 동물(9종)`, `🌀 불러내기(0MP 15소환수)`를 즉시 실행할 수 있다.
