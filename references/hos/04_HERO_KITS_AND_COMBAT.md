# Phase 3: 91종 영웅 역할군 · 기본 스탯 분포 · 전투 및 상태이상 규칙 (`Forge-Games-HoS`)

작성일: 2026-11-29  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`)  
추출 스크립트: [extract_phase3.py](scripts/extract_phase3.py)  
구조화 출력(로컬): `artifacts/hos-extracted/heroes_summary_91.json`  
원본 근거: `core.stormmod/base.stormdata/gamedata/{gamedata,unitdata}.xml`, `heroesdata.stormmod/base.stormdata/gamedata/{configdata,unitdata,abildata,behaviordata,effectdata,armordata}.xml`, `heroes/*data/*.xml`, `heromods/*.stormmod/base.stormdata/gamedata/*.xml`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (91종 영웅 로스터 · 스탯 · 전투 규칙 실측)

### 1.1 영웅 공통 기본 스탯 (`core.stormmod` · `StormHero`)
- 기본 이동 속도(`$HeroBaseMovementSpeed`, `core.stormmod/gamedata/unitdata.xml`): **`4.8398`** units/s
- 기본 시야(`StormHero.Sight`): **`12`**
- 기본 마나 풀(`StormHero.EnergyMax` / `EnergyRegenRate`): **`500`** / **`3.0`/s** (고유 자원 영웅은 개별 오버라이드)
- 탈것(`Mount` / `Mounted`):
  - 시전 시간(`CastIntroTime`): **`1.0`초**
  - 재사용 대기시간(`Cooldown.TimeUse`): **`4.0`초**
  - 이동 속도 증가(`UnifiedMoveSpeedFactor`): **`+0.30` (+30%)** → 기본 탑승 이동 속도 **`6.29174`** units/s
- 귀환석(`Hearthstone`):
  - 시전 시간(`CastIntroTime`): **`6.0`초**

### 1.2 91종 영웅 `ExpandedRole` 분포 및 Lv 0 기본 체력·사거리 실측
`configdata.xml`의 `<HeroArray>` 91종 기준:

| `ExpandedRole` | 영웅 수 | Lv 0 체력 최소 | Lv 0 체력 중앙값 | Lv 0 체력 최대 | 기본 사거리 중앙값 |
|---|---:|---:|---:|---:|---:|
| **RangedAssassin** (원거리 암살자) | 31 | 1,140 (`Fenix`, 보호막 보유) | **1,496** | 2,464 (`Azmodan`) | **5.50** |
| **Bruiser** (투사) | 17 | 1,109 (`DVa`, 로봇/파일럿 분리) | **2,375** | 2,750 (`Deathwing`) | **1.50** |
| **Healer** (치유사) | 16 | 1,400 (`Whitemane`) | **1,632** | 2,080 (`Monk`/카라짐) | **5.50** |
| **Tank** (전사) | 13 | 2,060 (`Garrosh`, 패시브 방어력) | **2,625** | 3,020 (`Stitches`) | **1.50** |
| **MeleeAssassin** (근접 암살자) | 10 | 730 (`Murky`, 0.25 킬 가치) | **1,857** | 2,154 (`Butcher`) | **1.50** |
| **Support** (지원가) | 4 | 685 (`Abathur`) | **1,470** | 2,292 (`Zarya`) | **4.50** |
| **합계** | **91** | — | — | — | — |

- **세계관(`Universe`) 분포**: `Warcraft` **44**, `Diablo` **18**, `Starcraft` **17** (`CHero` 기본값 상속), `Overwatch` **9**, `Retro/Nexus` **3** (`Orphea`, `Qhira`, `LostVikings` 등)

### 1.3 비표준(≠4%) 레벨 스케일링 예외 (`LevelScalingArray`, 총 74개 필드 확인)
대부분의 영웅 스탯·스킬이 레벨당 **+4.00%** 복리 스케일링을 따르지만, 밸런스 보정을 위해 명시적으로 다른 비율을 지정한 대표 사례:
- **4.50%**: 도살자(`HeroButcher.LifeMax`), 그레이메인(`HeroGreymane.LifeMax`), 초갈(`HeroCho.LifeMax`, `ChoHeroWeaponDamage`), 굴단(`GuldanFelFlameDamage`, `GuldanCorruptionDoTDamage`)
- **4.75%**: 폴스타트(`HinterlandBlastDamage`)
- **5.00%**: 갈(`GallShadowflameDamage`, `GallDreadOrbImpactDamage`, `GallTwistingNetherDamage`), 캘타스(`KaelthasPyroblastDamage`), 가즈로(`TinkerRockItTurret.LifeMax`)
- **2.50%**: 켈투자드(`KelThuzadDeathAndDecayDamage` — 기본 퀘스트 완료 시 기술 위력 +75% 보상을 전제로 낮은 레벨 스케일링 적용)

### 1.4 방어력 · 재생 구슬 · 상태이상(CC) 분류 체계
- **방어력 상·하한 (`core.stormmod/gamedata/gamedata.xml`)**:
  - `MinArmorCap = -75` (최대 피해 증폭 +75%)
  - `MaxArmorCap = +75` (최대 피해 경감 -75%)
  - `armordata.xml`의 `ArmorSet`은 공격자 유형(`Hero`, `Merc`, `Monster`, `Summon`, `Structure`, `Minion`)별로 물리(`Basic`)와 기술(`Ability`) 방어력을 독립 계산.
- **재생 구슬 (`effectdata.xml` → `RegenGlobePickup*`)**:
  - 체력 회복: 틱당 고정 **`15`** (`RegenGlobePickupFlatModifyCreateHealer`) + 최대 체력 **`1.8%`** (`RegenGlobePickupPercentModifyCreateHealer`)
  - 마나 회복: 틱당 고정 **`4`** (`RegenGlobePickupManaFlatModify`) + 최대 마나 **`1.4%`** (`RegenGlobePickupManaPercentModify`)
- **42개 공식 `BehaviorCategories` 상태·CC 태그 (`behaviordata.xml`)**:
  - **하드 CC (행동 불가)**: `Stun`, `Sleeping`, `Taunt`, `Fear`, `Polymorph`, `PushOrPull`, `DebuffStasis`, `TimeStop`
  - **소프트 CC / 디버프**: `DebuffRoot`, `DebuffSilence`, `DebuffBlind`, `Slow`, `PreventsMovement`, `HealReduction`, `DebuffAbilityPower`, `DebuffAutoattackDPS`, `DebuffVulnerable`, `DamageOverTime`
  - **면역 / 방어 상태**: `BuffUnstoppable` (저지 불가), `Invulnerable` (무적), `Protected` (보호), `Evasion` (회피), `BuffResistant`, `BuffTempMaxHealth`
  - **은신 / 시야**: `PersistentCloak`, `TemporaryCloak`, `UnrevealableCloak`, `Reveal`
  - **메타 태그**: `Cleansable`, `Fast`, `Mount`, `Quest`, `SpecialDeathState`, `StackingComboMarker`

---

## 2. 직접 관찰 (전투 반응성 및 역할군 설계 패턴)

- `Tank`(중앙값 2,625) → `Bruiser`(2,375) → `MeleeAssassin`(1,857) → `Healer`(1,632) → `RangedAssassin`(1,496) 순으로 체력 계층이 매우 뚜렷하게 계단화되어 있으며, 원거리 영웅(원거리 암살자·치유사)의 표준 평타 사거리는 **`5.50`**, 근접 영웅(전사·투사·근접 암살자)은 **`1.50`**으로 통일되어 있다.
- 모든 이동속도 증감 효과(`LucioWallride`, `DehakaBurrow`, `DVaMechBoosters`, `ArthasPathofFrost`, `StitchesShamblingHorror` 등)가 절댓값이 아니라 `$HeroBaseMovementSpeed`(`4.8398`)에 대한 S-식 비율 곱으로 정의되어 있어 전역 이동속도 패치(예: 2019년 기본 이동속도 10% 상향) 시 전 영웅 스킬이 일괄 동기화된다.
- `StormStasis`와 `TimeStop`, `Invulnerable`, `Protected`, `BuffUnstoppable`이 명확히 다른 `StateFlags` 및 `BehaviorCategories` 조합으로 분리되어 있어, "저지 불가(CC 면역·피해 허용)" vs "보호(피해 0·CC 허용)" vs "정지(무적·행동 불가·쿨다운 진행)" vs "시간 정지(정지 + 쿨다운 정지)"의 4단계 방어 계층을 데이터로만 구현한다.

---

## 3. 해석/추정

- **탈것(`+30%`, 시전 1초, 쿨다운 4초)**은 아이템(장화)이 없는 HotS에서 맵 로테이션과 오브젝트 합류 템포를 결정하는 핵심 장치다. 피해를 받으면 즉시 하마(Dismount)되므로 시야 확보와 포지셔닝이 곧 기동력으로 직결된다.
- **`-75` ~ `+75` 방어력 캡 + `MaxArmor` 비스택(가장 높은 방어력/가장 낮은 방어력 우선 합산)** 정책은 아군 치유사·지원가의 방어력 중첩으로 무적에 가까운 탱커가 탄생하는 것을 막으면서도 취약(Vulnerable) 포커싱의 전략적 가치를 보존한다.

---

## 4. 자체 기획 (Godot/PlayForge 프로토타입 영웅·전투 시스템 설계)

1. **초기 6인 스타터 로스터 (6개 `ExpandedRole` 각 1명)**:
   - `Tank`(체력 ~2,600, 사거리 1.5, 기절/방어력), `Bruiser`(체력 ~2,350, 자힐/광역), `MeleeAssassin`(체력 ~1,850, 돌진/폭딜), `RangedAssassin`(체력 ~1,500, 사거리 5.5, 카이팅), `Healer`(체력 ~1,630, 사거리 5.5, 치유/정화), `Support`(체력 ~1,500, 보호막/유틸) 6종만으로 전 역할군 교전 밸런스를 검증한다.
2. **전투 상태 머신 비트마스크**: `CCFlags` (`STUN | ROOT | SILENCE | BLIND | SLOW | STASIS | TIMESTOP`) + `DefenseFlags` (`UNSTOPPABLE | PROTECTED | INVULNERABLE | EVASION`) + `ArmorClamp(-75, +75)` 3종 조합으로 HotS 전투 규칙의 95%를 간결하게 재현한다.
3. **이동속도 단일 기준 상수**: `HERO_BASE_SPEED = 4.84` (Godot 1 unit = 1m 기준 그대로 사용 가능), `MOUNT_BONUS = +0.30`, `MOUNT_CAST = 1.0s`, `MOUNT_CD = 4.0s`, `HEARTHSTONE_CAST = 6.0s`.
