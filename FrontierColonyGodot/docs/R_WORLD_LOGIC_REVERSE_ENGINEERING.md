# R_world (RimWorld Core / Verse) 전체 로직 역공학 분석 및 Godot 4 재현 사양서

- 작성일: 2026-11-27
- 분석 대상:
  - `C:/Temp/R_world/RimWorldWin64_Data/Managed/Assembly-CSharp.dll` (**11,524** 타입, **398** 열거형, **39,402** 필드, **7,435** 상수, **48,876** 메서드, **30** 네임스페이스)
  - `C:/Temp/R_world/Source/RWorld/` (18 `.cs`, 5,241줄) & `C:/Temp/R_world/Source/Verse/` (25 `.cs`, 6,744줄)
  - `C:/Temp/R_world/Defs.zip` (550 XML, 6,394 Def 노드) & `ModUpdating.txt`
- 기계 가독 산출물:
  - [assembly_summary.json](../data/logic_analysis/assembly_summary.json) / [assembly_enums.json](../data/logic_analysis/assembly_enums.json) / [assembly_types.json](../data/logic_analysis/assembly_types.json)
  - [subsystem_taxonomy.json](../data/logic_analysis/subsystem_taxonomy.json) (11,524개 타입 전수 18개 도메인 분류, 누락 0건)
  - [subsystems_spec.json](../data/logic_analysis/subsystems_spec.json) (검증된 핵심 공식·상수·곡선 JSON)
  - [gap_matrix.json](../data/logic_analysis/gap_matrix.json) (기존 v4 JS 엔진 vs 신규 Godot GDScript `rworld_sim` 1:1 재현 현황)

---

## 1. 전체 아키텍처 개요 (18개 도메인 전수 맵)

```mermaid
flowchart TD
    Tick["01. TickManager / GenDate (60t/s, Normal/Rare/Long)"] --> Map["03. Map / Grid / Region / PathFinder / Roof / Glow"]
    Tick --> Env["04. Room / RoomTempTracker / PowerNet / Refuel"]
    Tick --> Eco["12. Plant / Weather / Fire / CompRottable"]
    Tick --> Pawn["06-09. Pawn (Needs / Mood / Skills / Mental / Body / Hediffs / Combat)"]
    Tick --> AI["10. ThinkTree -> WorkGiver -> Reservation -> JobDriver/Toil"]
    Tick --> Story["13-14. Storyteller / Wealth / Incidents / Raids / Factions / Trade / World"]
    Defs["02. DefsDatabase (6,394 Defs + 29 i18n)"] --> Stats["05. StatWorker / Stuff / Quality"]
    Stats --> Pawn
    Stats --> Prod["11. Bills / Recipes / Construction / Research"]
    Stats --> Combat["09. ShotReport / Cover / ArmorUtility / Damage"]
    AI --> Prod
    AI --> Pawn
    Env --> Eco
    Env --> Pawn
```

모든 로직은 `Defs` 데이터 주도 구조(`ThingDef`, `StatDef`, `RecipeDef`, `ResearchProjectDef`, `HediffDef`, `ThoughtDef`, `MentalBreakDef`, `IncidentDef`, `BiomeDef`, `TerrainDef`, `WeatherDef`, `WorkTypeDef`, `WorkGiverDef`, `JobDef`, `ThinkTreeDef`, `BodyDef`, `FactionDef`, `TraderKindDef`) 위에 컴포넌트 조합(`ThingComp` 218종)과 상태 기계(`JobDriver` 233종, `LordToil` 66종)로 동작합니다.

---

## 2. 서브시스템별 검증된 역공학 공식·규칙

### 2.1 시간·달력·틱 스케줄 (`Verse.TickManager`, `RimWorld.GenDate`)
- **기본 틱률**: `1× = 60 ticks/sec` (`1 / (60 * TickRateMultiplier)`), 배속 `0× / 1× / 3× / 6×`
- **틱 주기 계층**: `TickerType.Normal = 1 tick`, `Rare = 250 ticks (4.167s)`, `Long = 2000 ticks (33.33s)`
- **달력 상수**: `TicksPerHour = 2,500`, `HoursPerDay = 24`, `TicksPerDay = 60,000`, `DaysPerQuadrum = 15 (900,000 ticks)`, `DaysPerYear = 60 (3,600,000 ticks)`, 시작 시각 `06:00`, 시작 연도 `5500`

### 2.2 맵 그리드·리전·경로탐색·문·지붕·조도 (`Verse.PathFinder`, `Verse.AI.PathGrid`, `RimWorld.Building_Door`, `Verse.RoofGrid`, `Verse.GlowGrid`)
- **이동 비용 (A*)**: 직교 기본 `13`틱 (`DefaultMoveTicksCardinal`), 대각 `18`틱 (`13 × 1.41421`), 지형 `TerrainDef.pathCost` + 구조물 `pathCost` 합산, 불가통행(`Impassable`) 차단, 대각 코너 끼임 방지
- **문 개폐 시간**:
  - `TicksToOpenNow = round((45 / DoorOpenSpeed) * (powered ? 0.25 * poweredFactor : unpoweredFactor))`
  - 자동 닫힘 지연: `120`틱 (`FriendlyTouchedRecently`)
- **지붕·조도**: 밀폐 방 자동 얇은 지붕(`RoofConstructed`), 천공광(`CurSkyGlow`: 06:00~18:00 사인/곡선) + 실내 전등(`CompGlower`)의 `max` 합성

### 2.3 방·열역학·전력망·연료·고장 (`Verse.RoomTempTracker`, `Verse.GenTemperature`, `RimWorld.Building_Cooler/Heater/Vent`, `RimWorld.PowerNet`, `RimWorld.CompPowerBattery`, `RimWorld.CompPowerPlantSolar`)
- **야외 온도**: `baseTileTemp + cos(2π * (yearPct - winterMid)) * (-seasonAmp) + cos(2π * (dayPct + 0.32)) * 7.0`
- **방 열평형 (RoomTempTracker)**:
  - 벽체 열교환: 인접 벽 외측 `20%` 셀 샘플링, 계수 `0.00017`
  - 지붕 열교환: 얇은 지붕 `5e-5`, 지붕 없음 `0.0007`, 암반 지붕(지하 평형 `15°C`) `5e-5`
- **냉각기 (`Building_Cooler`, `TickRare` 250틱마다)**:
  - 온도차 `diff = max(hotTemp - coldTemp, hotTemp - 40)`
  - 효율 `eff = max(0, 1 - diff / 130)`
  - 열에너지 `E = energyPerSecond * eff * (250/60)`, 냉각측 온도 제어 + 배기측 `(-E) * 1.25` 발열, 목표 도달 시 `lowPowerConsumptionFactor` 절전 모드
- **난방기 (`Building_Heater`, `TickRare`)**:
  - `T < 20°C` 효율 `1.0`, `20~120°C` 선형 감쇠(`100°C` 스팬), `T > 120°C` 효율 `0`
- **전력망 (`PowerNet`, `CompPowerBattery`, `CompPowerPlantSolar`)**:
  - 에너지 단위: `WattsToWattDaysPerTick = 1 / 60000`
  - 축전지: 충전 시 `× efficiency` (기본 `0.5`), 자가방전 `5 W`, 재가동 최소 잔량 `5 Wd`
  - 태양광: `lerp(0, -basePowerConsumption, curSkyGlow) * roofedFactor`
  - 연료 발전기(`CompRefuelable`): 가동 시 연료 소비, 소진 시 전력 차단
  - 고장(`CompBreakdownable`) 및 단락(`ShortCircuitUtility`): 비가 오는 실외 노출 축전지/배선 방전·화재

### 2.4 스탯 파이프라인·재질(Stuff)·품질 (`RimWorld.StatWorker`, `RimWorld.QualityUtility`)
- **StatWorker 평가 체인**: `baseValue` → 재질(`stuffProps.statFactors` / `statOffsets`) → 품질 배율(`Awful..Legendary`) → 기술/능력치(`skillNeedFactors`, `capacityFactors`) → 장비/특성/Hediff 오프셋·배율 → `minValue..maxValue` 클램프
- **품질 생성 (`QualityUtility.GenerateQualityCreatedByPawn`)**:
  - 제작자 기술 레벨 `0..20` 기반 평균 중심값 + 비대칭 가우시안(`σ_left = 0.6`, `σ_right = 0.8`), 영감(`Inspired_Creativity`) 시 +2단계 (최대 `Legendary`)

### 2.5 욕구·기분·생각·기술·특성·정신붕괴 (`RimWorld.Need_*`, `RimWorld.ThoughtHandler`, `RimWorld.SkillRecord`, `Verse.AI.MentalBreaker`)
- **욕구 갱신 주기**: `150`틱 (`NeedInterval`)
- **허기 (`Need_Food`)**: 기본 감소 `2.6666667e-5 / tick` (`1.6 / day`), `Hungry < 0.8 * WantEat`, `UrgentlyHungry < 0.4 * WantEat`, 기아 시 영양실조 `Malnutrition` `+0.453 / day` (`+0.0011325 / interval`)
- **휴식 (`Need_Rest`)**: 수면 회복 `3.809524e-5 / tick * BedRestEffectiveness` (10.5시간 완충), 피로 감소 `1.5833333e-5 / tick` (`Tired < 0.28` ×0.7, `VeryTired < 0.14` ×0.3, `Exhausted` ×0.6)
- **여가 (`Need_Joy`)**: 종류별 내성(`JoyToleranceSet`) 누적 및 일일 회복, 기대치(`ExpectationDef`) 연동
- **기분 & 생각 (`Need_Mood`, `ThoughtHandler`)**: 기본 기분 + 상황 생각(`Situational`) + 시간 만료 기억(`Memory`, `durationDays`) + 중복 감쇠(`stackedEffectMultiplier`) → 목표 기분으로 서서히 수렴
- **기술 (`SkillRecord`)**: `0~20`레벨, 레벨업 XP `1000 * (level + 1)`(고레벨 가속), 열정 학습배율(`None 0.35`, `Minor 1.0`, `Major 1.5`), 일일 포화 `4,000 XP` 초과 시 ×0.2, 레벨 `10~20` 구간 `200`틱마다 `[-0.1 .. -12.0]` 감쇠(`GreatMemory` ×0.5)
- **정신붕괴 (`MentalBreaker`)**: 임계값 `Minor = T`, `Major = T * (4/7)`, `Extreme = T * (1/7)` (기본 `T = 0.35`, 특성으로 증감)

### 2.6 신체부위·Hediff·면역·능력치·의료 (`Verse.Pawn_HealthTracker`, `Verse.HediffSet`, `Verse.PawnCapacitiesHandler`, `Verse.ImmunityRecord`, `RimWorld.TendUtility`)
- **신체 계층 (`BodyDef`)**: 부위별 최대 HP(`coverage`, `hitPoints * baseHealthScale`), 부위 파괴 시 하위 부위 동반 상실, 치명 부위(`Brain`, `Heart`, `Torso`, `Head`, `Neck`) 파괴 시 즉시 사망
- **출혈·통증·능력치 (`PawnCapacityDef`)**: 출혈 합산 → `BloodLoss` 진행, 통증 합산 `>= 0.8` 또는 `Consciousness <= 0.3` / `Moving <= 0.15` 시 쓰러짐(`Downed`), `Consciousness <= 0` 시 사망
- **질병·면역 경주 (`ImmunityRecord`)**: `immunityGainPerTick = (immunityPerDaySick * ImmunityGainSpeed * seededRand(0.8..1.2)) / 60000`, `immunity >= 1.0` 먼저 도달 시 치유, `severity >= 1.0` 먼저 도달 시 사망
- **치료 품질 (`TendUtility.CalculateBaseTendQuality`)**:
  - `quality = clamp((doctorTendQuality * medicinePotency + bedOffset) * (selfTend ? 0.7 : 1.0), 0, medicineQualityMax)`
  - 무약품 기본: `potency = 0.3`, `qualityMax = 0.7`, 자가치료 `×0.7`

### 2.7 전투·명중·엄폐·방어구·피해·폭발 (`Verse.ShotReport`, `Verse.CoverUtility`, `Verse.ArmorUtility`, `Verse.DamageWorker_AddInjury`, `Verse.Explosion`)
- **원거리 명중 (`ShotReport`)**:
  - 사수 계수 `max(pow(ShootingAccuracyPawn, dist) * rangeFactor, 0.0201)`
  - 조준 확률 `max(shooter * weaponAcc(dist) * weather * gas + darknessOffset, 0.0201) * targetSize * posture`
  - 최종 명중 `clamp01(aimChance * (1 - coverBlockChance))`
- **방어구 판정 (`ArmorUtility.ApplyArmor`)**:
  - 착용 방어구 내구도 소모: `round(damage * 0.25)`
  - 유효 방어력 `eff = max(armorRating - armorPenetration, 0)`
  - 난수 `u ∈ [0, 1)`: `u < 0.5 * eff` → **완전 방어(0 피해)**; `u < eff` → **피해 절반 + 날카로움(Sharp)→둔기(Blunt) 전환**; 그 외 관통

### 2.8 AI ThinkTree·WorkGiver·예약·JobDriver/Toil (`Verse.AI.Pawn_JobTracker`, `Verse.AI.ReservationManager`, `RimWorld.JobGiver_Work`)
- **의사결정 계층**: 다운/정신상태 → 징집 명령(`Drafted`) → 생존 긴급(식사·수면·화재회피) → 24시간 일정(`Timetable`: Sleep/Joy/Work/Anything) → `WorkTypeDef` 우선순위 `1..4` 순회 `WorkGiver` 스캔(거리 가중) → 배회/여가
- **예약 불변조건**: 타겟(타일/물품/건물/환자)에 대한 `ReservationManager` 배타/수량 예약, 작업 중단·징집·사망 시 예약·운반물·작업대 자재 원자적 반환
- **JobDriver/Toil 파이프라인**: `Reserve → Goto → Pickup/Fetch → Carry/Deliver → WaitWithProgress(Work) → Complete`

### 2.9 생산 Bill·건설·연구 (`RimWorld.Bill_Production`, `Verse.GenRecipe`, `RimWorld.Frame`, `RimWorld.ResearchManager`)
- **Bill 반복 모드**: `DoXTimes`, `DoUntilYouHaveX` (창고+바닥+운반+장착 계상), `Forever` + 재료 필터·최소 기술·중지 토글
- **건설 (`Blueprint` → `Frame` → `Building`)**: `costList` 및 `costStuffCount`(Stuff 재질) 실물 운반 완료 후 `WorkToBuild` 시공
- **연구 (`ResearchManager.ResearchPerformed`)**: `progress += amount * 0.00825 * difficulty.researchSpeedFactor / proj.CostFactor(factionTechLevel)`

### 2.10 생태·식물·화재·부패·날씨 (`RimWorld.Plant`, `RimWorld.Fire`, `RimWorld.CompRottable`, `RimWorld.WeatherManager`)
- **식물 성장**: `GrowthRate = FertilityFactor * TempFactor * LightFactor`
  - `FertilityFactor = cellFertility * sensitivity + (1 - sensitivity)`
  - `LightFactor = inverseLerp(growMinGlow, growOptimalGlow, glow)`
  - `TempFactor`: 최적 구간 `1.0`, 한계 온도까지 선형 감쇠
  - 야간 휴면(일정 시각/광량 이하 성장 정지)
- **부패 (`CompRottable` / `RotRateAtTemperature`)**: `T < 0°C` 동결(`0.0`), `0 ≤ T < 10°C` 냉장(`T / 10`), `T ≥ 10°C` 상온(`1.0`)
- **화재 (`Fire`)**: 크기 `0.1 ~ 1.75`, 틱당 성장 `0.00055`, `size >= 1.0` 시 불티 점프(`interval = max(75, 150 - 40*size)`), 150틱마다 `160 * size` 열 방출, 우천 실외 `4%` 확률 10 피해 소화

### 2.11 스토리텔러·자산·사건·습격·팩션·교역·월드 (`RimWorld.StorytellerUtility`, `RimWorld.WealthWatcher`, `RimWorld.Faction`, `RimWorld.Tradeable`, `RimWorld.Planet.Caravan`)
- **자산 (`WealthWatcher`)**: 아이템 시가 합 + 건물 시가 × `0.5` (`BuildingWealthFactor`) + 폰 가치
- **위협 점수 (`StorytellerUtility.DefaultThreatPointsNow`)**:
  - `PointsPerWealthCurve`: `(0→0, 14k→0, 400k→2400, 700k→3600, 1M→4200)`
  - `PointsPerColonistByWealthCurve`: `(0→15, 10k→15, 400k→140, 1M→200)`
  - 최종 `clamp((wealthPts + colonistPts) * difficultyThreatScale * adaptationFactor, 35, 10000)`
- **교역 (`Tradeable`)**: 기준 매입 `×1.4`, 매각 `×0.6`, 협상가 `TradePriceImprovement`·품목 `SellPriceFactor` 반영, 팩션 우호도 `-100..+100` (`≤ -75` 적대, `≥ +75` 동맹)

---

## 3. Godot 4 네이티브 GDScript 재현 구조 (`res://scripts/rworld_sim/`)

기존 웹 v4 호환 런타임(`ColonyRuntime` / `engine/*.js`)을 전혀 깨지 않으면서, 역공학 분석한 전체 로직을 **순수 Godot 4 GDScript + `DefsDatabase` 직접 연동** 모듈군으로 100% 재현합니다.

| 모듈 | 담당 도메인 | 핵심 클래스 |
| --- | --- | --- |
| [rworld_clock.gd](../scripts/rworld_sim/rworld_clock.gd) | 01, 18 | `RWorldClock` (60t/s, Normal/Rare/Long, 사계절 달력, 결정론적 xorshift32 RNG) |
| [rworld_stats.gd](../scripts/rworld_sim/rworld_stats.gd) | 05 | `RWorldStats` (StatWorker 파이프라인, Stuff 배율/오프셋, 7단계 비대칭 가우시안 품질) |
| [rworld_map_path.gd](../scripts/rworld_sim/rworld_map_path.gd) | 03 | `RWorldMap` (TerrainDef, Edifice/Roof/Glow/Region, 8방향 A* 13/18틱, 문 개폐틱) |
| [rworld_env_power.gd](../scripts/rworld_sim/rworld_env_power.gd) | 04 | `RWorldEnvPower` (방 분할, 열평형, 냉각기/난방기/환기구, 전력망/축전지/태양광/연료/고장) |
| [rworld_mind.gd](../scripts/rworld_sim/rworld_mind.gd) | 06 | `RWorldMind` (Food/Rest/Joy/Mood, 영양실조, ThoughtDef 메모리, 0~20 기술/열정/감쇠, 3단계 정신붕괴) |
| [rworld_health_combat.gd](../scripts/rworld_sim/rworld_health_combat.gd) | 08, 09 | `RWorldHealthCombat` (BodyDef 부위, Hediff/출혈/면역 경주, Capacity 8종, TendUtility, ShotReport, Cover, ArmorUtility, 폭발) |
| [rworld_ecology.gd](../scripts/rworld_sim/rworld_ecology.gd) | 12 | `RWorldEcology` (Plant 성장곡선, RotRateAtTemperature, Fire 성장/불티/열/우천, WeatherDef) |
| [rworld_production.gd](../scripts/rworld_sim/rworld_production.gd) | 11 | `RWorldProduction` (Bills DoX/DoUntilX/Forever, RecipeDef+recipeMaker, Blueprint/Frame 건설, ResearchManager) |
| [rworld_ai_jobs.gd](../scripts/rworld_sim/rworld_ai_jobs.gd) | 10 | `RWorldAI` (ThinkTree 우선순위, WorkType 1~4 WorkGiver 스캐너, ReservationManager, JobDriver/Toil 상태기계) |
| [rworld_world_story.gd](../scripts/rworld_sim/rworld_world_story.gd) | 07, 13, 14 | `RWorldStoryEconomy` (WealthWatcher, 위협점수 곡선, Storyteller 사건/습격, Faction 우호도/사회관계, Tradeable 가격/교역, 상단/월드) |
| [rworld_simulation.gd](../scripts/rworld_sim/rworld_simulation.gd) | 02, 15, 16, 17, 18 | `RWorldSimulation` (통합 오케스트레이터, `DefsDatabase` 100% 연동, 결정론적 JSON 직렬화/복원, 에셋/번역 조회) |
