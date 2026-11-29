# Phase 1: 코어 시뮬레이션 루프 · 팀 공유 XP · 스케일링 · 부활 타이머 · 특성 티어 (`Forge-Games-HoS`)

작성일: 2026-11-29  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`)  
원본 근거: `mods/heroesdata.stormmod/base.stormdata/` (`gamedata/gamedata.xml`, `gamedata/behaviordata.xml`, `gamedata/herodata.xml`, `gamedata/armordata.xml`, `triggerlibs/heroeslib_h.galaxy`, `triggerlibs/heroeslib.galaxy`, `triggerlibs/gamelib_h.galaxy`, `triggerlibs/gamelib.galaxy`)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (원본 XML · Galaxy 스크립트 실측 상수 및 공식)

### 1.1 매치 기본 구성 및 타임라인 (`heroeslib_h.galaxy`, `heroeslib.galaxy`, `gamelib.galaxy`)
- 팀/플레이어 상한:
  - `libCore_gv_bALMaxTeams = 2`
  - `libCore_gv_bALMaxPlayersOnATeam = 5` (`libCore_gv_bALMaxPlayers = 10`, 관전자 포함 `libCore_gv_bALMaxGamePlayers = 12`, 엔진 슬롯 `15`)
  - 영웅 최대 레벨: `libCore_gv_bALMaxLevel = 30`
  - 플레이어 액티브 인벤토리 슬롯: `6` (`libCore_gv_bALPlayerActiveInventorySlots = 6`)
- 매치 시작 및 주기 타이머:
  - 관문 개방 지연(`libCore_gv_bALOpenTheGatesDelay`): **35.0초** (난투 Brawl: **20.0초**)
  - 패시브 XP 유입 시작 지연(`libCore_gv_bALXPTrickleStartDelay`): **35.0초**
  - 감시탑 활성화 지연(`libCore_gv_bALJungleWatchTowerActivationDelay`): **5.0초**
  - 돌격병(Minion) 웨이브 생성 주기(`libCore_gv_bALMinionWaveInterval`): **30.0초**
  - 투석기(Catapult) 상한 및 주기(`gamelib_h.galaxy`): 팀당 최대 **15기**(`libGame_gv_minion_CatapultCap_C = 15`), 요새 파괴 후 주기적 투석기 생성 주기 **매 3웨이브**(`libGame_gv_minion_PeriodicCatapultsWavePeriod_C = 3`)
  - 전장/돌격병/용병/핵 스케일링 틱 주기(`libGame_gv_bALScalingTimerDuration`, `libCore_gv_bALMinionScalingTimerDuration`): **60.0초** (최대 **60틱** = 60분, `libCore_gv_dataScalingMaxScalingTicks = 60`)

### 1.2 팀 공유 경험치(XP) 테이블 (`behaviordata.xml` → `CBehaviorVeterancy id="HeroXPCurve"`)
`HeroXPCurve`는 Lv 1~30의 30단계 구간별 필요 경험치(`MinVeterancyXP`)를 정의한다.

| 레벨 구간 | 레벨당 필요 XP (`MinVeterancyXP`) | 비고 |
|---|---:|---|
| Lv 1 → 2 | 2,010 | 초반 1레벨 구간 |
| Lv 2 → 3 ~ Lv 5 → 6 | 2,154 | 4구간 동일 |
| Lv 6 → 7 ~ Lv 10 → 11 | 3,303 | 5구간 동일 (Lv 7·10 특성 포함) |
| Lv 11 → 12 ~ Lv 15 → 16 | 4,452 | 5구간 동일 (Lv 13·16 특성 포함) |
| Lv 16 → 17 ~ Lv 19 → 20 | 5,600 | 4구간 동일 (Lv 20 폭풍 특성 도달) |
| Lv 20 → 21 | 9,000 | 20레벨 이후 급격히 증가 |
| Lv 21 → 22 | 10,000 | |
| Lv 22 → 23 | 11,500 | |
| Lv 23 → 24 | 13,000 | |
| Lv 24 → 25 | 15,000 | |
| Lv 25 → 26 | 17,000 | |
| Lv 26 → 27 | 19,500 | |
| Lv 27 → 28 | 22,000 | |
| Lv 28 → 29 | 25,000 | |
| Lv 29 → 30 | 28,000 | 최대 레벨 |

### 1.3 XP 획득 원천 및 공식 (`gamelib.galaxy`, `heroeslib.galaxy`)
- **XP 원천 열거형 (`libGame_ge_XPSources_*`)**: `Trickle(1)`, `Minion(2)`, `Creep(3)`, `Hero(4)`, `Structure(5)`, `RegenGlobe(6)` (단 `RegenGlobePickup_C = 0.0`)
- **패시브 XP (`libGame_gt_XPTrickle_Func`)**:
  - 주기: `1.0초` (`libCore_gv_data_XP_TricklePeriod_C = 1.0`)
  - 기본량: `23.0 XP/초` (`libCore_gv_data_XP_TrickleAmount_C = 23.0`)
  - 건물(요새/성채) 파괴 보너스: 적 요새/성채 1채 파괴당 `+20%` 누적 (`libCore_gv_data_XP_TrickleTownHallMod_C = 0.2`)
  - 적용 공식: `23.0 * (xPTrickleModifier[team] + TrickleTotalTownHallMod[team])`
- **영웅 처치 XP (`libCore_gf_DataXPXPForHero`)**:
  - 기본 처치 XP: `BaseXP = 50.0 * (DeadHeroLevel + 5)` (`HeroValuePerLevel_C = 50.0`, `HeroLevelModifier_C = 5`)
    - 예: Lv 1 처치 = `300 XP`, Lv 10 = `750 XP`, Lv 20 = `1,250 XP`, Lv 30 = `1,750 XP`
  - 영웅 가치 계수 (`libCore_gf_DataXPGetValueCoefficientForUnit`):
    - 일반 영웅: `1.0`
    - `OneQuarterValueHero` (머키, 길 잃은 바이킹 등): `0.25`
    - `HalfValueHero` (D.Va 로봇, 미샤, `MurkyRespawnEgg` 등): `0.50`
    - `ThreeQuarterValueHero`: `0.75`
  - **역전(Catch-up) 보정 (`libCore_gf_DataXPGetMoreGranularBountyXPModifier`)**:
    - 단순 정수 레벨 차가 아니라 두 팀 영웅의 `현재 정수 레벨 + 다음 레벨까지 진행률(0~1)`을 실수(`fixed`)로 계산해 세밀한 레벨 격차 배율을 곱한다 (`CatchUpXPBonusScaler = 1.0`, `CatchUpXPPunishmentScaler = 1.0`).
  - 처치 XP 획득 반경: `20.0` (`libCore_gv_bALHeroKillXPRadius = 20.0`)
- **경험치 구슬 (XP Globe, `gamelib.galaxy`)**:
  - `ExperienceGlobeSpawn` 버프를 가진 돌격병 사망 시 생성되며, 막타(`ExperienceGlobeDummyImpactSetLastHit`) 시 즉시 지급, 시간 경과 후 소형화(`ExperienceGlobeDummyImpactSetReducedXP`) 시 감소된 XP 지급.

### 1.4 부활 타이머 곡선 (`heroeslib.galaxy` → `libCore_gv_bALDeathTimes[1..30]`)
- **일반 대전 (`DataDeathTimes`)**:
  - Lv 1~6: `15, 16, 17, 18, 19, 20`초
  - Lv 7~12: `22, 24, 25, 27, 29, 31`초
  - Lv 13~18: `34, 36, 39, 41, 44, 48`초
  - Lv 19~22: `51, 54, 59, 65`초
  - Lv 23~30: **70.0초 상한**
- **보조 곡선 (난투/단축 모드용)**: Lv 1~5 `5초` → Lv 10 `14초` → Lv 15 `25초` → Lv 20~30 `40초` 상한
- **영웅별 예외 상수 (`heroeslib_h.galaxy`)**:
  - 디아블로 검은 영혼석 부활: `5.0초` (`libCore_gv_bALDiabloSoulstoneDeathTime`)
  - 머키 알 보유 시 부활: `8.0초` (`libCore_gv_bALMurkyWithEggDeathTime`), 대어 특성 적용 시 `16.0초`
  - 티리엘 패시브 부활 감소: `10.0초` (`libCore_gv_bALTyraelPassiveDeathTimeReduction`)
- **전투 기록 및 멀티킬 창 (`gamelib_h.galaxy`)**:
  - 최근 피해 초기화 시간: `5.0초` (`libCore_gv_bALRecentDamageResetTime`)
  - 멀티킬 유지 창: `10.0초` (`libGame_gv_heroDeathMultikillTimeoutDuration`)
  - 죽음 요약(Death Recap) 추적 창: 최대 `9.9초`, 최대 30개 이펙트 이력 (`libGame_gv_deathRecap_MaxTimeElapsed_C = 9.9`)

### 1.5 특성 티어 및 전투 전역 규칙 (`herodata.xml`, `gamedata.xml`, `armordata.xml`)
- **특성 해금 레벨 (`herodata.xml` → `TalentTierArray`)**:
  - Tier 1: **Lv 1**, Tier 2: **Lv 4**, Tier 3: **Lv 7**, Tier 4: **Lv 10** (`ContainsHeroic="1"`, 궁극기), Tier 5: **Lv 13**, Tier 6: **Lv 16**, Tier 7: **Lv 20**
- **최대 체력 비례 피해(%HP) 상한 (`gamedata.xml`)**:
  - `MaxVitalForFractionalDamage (Life) = 3651` — 보스/핵 등 초대형 체력 유닛에 대한 %HP 피해 폭주를 막기 위해 기준 최대 체력을 3,651로 캡.
- **방어력(`armordata.xml`)**:
  - `ArmorSet`은 공격자 분류(`Hero`, `Merc`, `Monster`, `Summon`, `Structure`, `Minion`)별로 `Basic`(물리)과 `Ability`(기술) 경감률을 분리 지정하는 매트릭스 구조(예: 아눕아락 `Ability=20`, 우서 `Basic=10 / Ability=10`).

---

## 2. 직접 관찰 (엔진 시뮬레이션 구조)

- `gamelib.galaxy`의 모든 타이머는 `c_timeGame`(게임 시뮬레이션 시간)을 사용하며, 트리거/타이머/버프가 전부 결정론적 게임 루프에 종속된다.
- 영웅 레벨업과 스케일링은 `CBehaviorVeterancy`(`HeroXPCurve`, `HeroDummyVeterancy`)가 관리하고, 전장 구조물·돌격병·용병·핵은 별도의 60초 주기 `libGame_gt_ScalingTimerExpiration_Func` 트리거가 매 분마다 `libGame_gv_scalingTicks`를 증가시키며 `JungleScaling` / `CoreScaling` / `TownScaling`을 동기화한다.
- 팀 공유 XP 구조로 인해 개별 골드/아이템 상점 로직이 존재하지 않으며, 모든 성장 분기는 `TalentTierArray`의 7단계 특성 선택(`libGame_gf_TalentsChooseTalentForPlayer`)으로 수렴한다.

---

## 3. 해석/추정

- **20분 내외 매치 템포 설계**: Lv 1~20 구간 필요 XP가 완만히 증가(`2,010 → 5,600`)하다 Lv 21부터 `9,000 → 28,000`으로 급증하고, 부활 타이머도 Lv 10(`27s`) → Lv 20(`54s`) → Lv 23+(`70s`)로 가팔라지는 구조는 **Lv 20(폭풍 특성) 전후 한타 승패로 경기를 종결**시키려는 명확한 페이싱 설계다.
- **요새 파괴 → 패시브 XP +20% + 3웨이브당 투석기**: 요새 파괴가 즉발 대규모 골드 대신 지속 패시브 XP(+20%)와 주기적 투석기 압박으로 전환되어, 초반 스노우볼을 과도하게 키우지 않으면서도 운영 우위를 유지하도록 균형을 맞춘 것으로 해석된다.
- **SC2 엔진 16Hz 결정론적 락스텝 계승**: `gamelib.galaxy`의 `c_timeGame`과 `fixed`(고정소수점) 연산, `KillStingerQueueTimerDuration = 0.125`(2틱) 등은 StarCraft II 엔진의 16Hz(1틱 = 0.0625초) 고정 틱 시뮬레이션을 그대로 사용한다.

---

## 4. 자체 기획 (Godot/PlayForge MOBA 프로토타입 반영 포인트)

1. **고정 틱 시뮬레이션**: Godot `_physics_process`를 16Hz~20Hz(또는 30Hz 논리 틱) 고정 스텝으로 분리하고, 모든 타이머(웨이브 30s, 스케일링 60s, 부활 곡선, 패시브 XP 1s)를 단일 `MatchClock`에서 구동한다.
2. **데이터 드리븐 경제/성장 테이블**: 골드·상점 없이 `xp_curve.json`(Lv 1~30), `death_timers.json`(Lv 1~30), `talent_tiers = [1, 4, 7, 10, 13, 16, 20]` 3개 테이블만으로 팀 공유 성장 루프를 즉시 재현할 수 있다.
3. **역전 보정 공식 내장**: `BaseKillXP = 50 * (DeadLv + 5)` + 연속(실수) 레벨 격차 보정 함수를 기본 포함해 테스트 매치에서 스노우볼/역전 밸런스를 검증한다.
