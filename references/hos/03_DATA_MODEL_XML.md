# Phase 2: Storm Data XML 카탈로그 아키텍처 (`Forge-Games-HoS`)

작성일: 2026-11-29  
대상 빌드: `Heroes of the Storm 2.57.1.98785` (`B98785`)  
추출 스크립트: [extract_phase2.py](scripts/extract_phase2.py)  
원본 근거: `mods/heroesdata.stormmod/base.stormdata/gamedata/*.xml` (92개), `mods/heromods/guldan.stormmod/base.stormdata/gamedata/guldandata.xml`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (카탈로그 규모 · 상속 · 매크로 · 스케일링 · 특성 스키마)

### 1.1 전역 로스터 및 기본 카탈로그 규모
- `configdata.xml`의 `<HeroArray>` 등록 영웅 수: **91종** (`Abathur` ~ `Zuljin`, `Cho`/`Gall` 개별 등록 포함)
- `mods/heroesdata.stormmod/base.stormdata/gamedata/*.xml` (92개 파일) 집계:
  - 총 `<C*>` 카탈로그 엔트리: **17,086개**
  - 프로토타입 상속(`parent="..."`) 사용 엔트리: **9,359개** (54.8%)
  - 추상 기본 템플릿(`default="1"`) 엔트리: **753개**
- 주요 게임플레이/연출 카탈로그 태그 분포:
  - 상태/버프: `CBehaviorBuff` (656)
  - 조건 검증기: `CValidatorCombine` (502), `CValidatorUnitCompareBehaviorCount` (497), `CValidatorUnitType` (176), `CValidatorUnitFilters` (133), `CValidatorUnitCompareVital` (120)
  - 유닛/지형: `CUnit` (369), `CFootprint` (115)
  - 효과 트리: `CEffectSet` (310), `CEffectApplyBehavior` (235), `CEffectDamage` (132), `CEffectCreatePersistent` (122)
  - UI/버튼/점수: `CScoreValueCustom` (183), `CButton` (144)
  - 연출/사운드: `CSound` (1,902), `CActorDoodad` (707), `CActorSound` (486), `CActorModel` (389), `CActorUnit` (285)

### 1.2 컴파일 타임 S-식 매크로 상수 (`<const>`)
`guldandata.xml` 등에서 확인된 `<const>` 선언은 프리픽스(S-expression) 수식을 지원한다:
```xml
<const id="$GuldanUnitRadius" value="0.8125" />
<const id="$GuldanDrainLifeRange" value="7" />
<const id="$GuldanDrainLifeRangeSlop" value="3.5" />
<const id="$GuldanDrainLifeActiveActorRange"
       value="-(-(+($GuldanDrainLifeRange $GuldanDrainLifeRangeSlop) $GuldanUnitRadius) 0.4375)"
       evaluateAsExpression="1" />
```
- 사거리(`$GuldanDrainLifeRange`), 유효 판정 여유(`RangeSlop`), 사거리 인디케이터 스케일(`ActiveActorRange`)이 단일 상수에서 파생되어 사거리 변경 시 판정·비주얼 불일치를 원천 차단한다.

### 1.3 `<CHero>` 기반 데이터 드리븐 4% 스케일링 (`<LevelScalingArray>`)
`guldandata.xml`의 `<CHero id="Guldan">`에서 확인된 스케일링 정의:
```xml
<LevelScalingArray>
  <Modifications>
    <Catalog value="Unit" />
    <Entry value="HeroGuldan" />
    <Field value="LifeMax" />
    <Value value="0.040000" />
    <AffectedByOverdrive value="1" />
  </Modifications>
  <Modifications>
    <Catalog value="Effect" />
    <Entry value="GuldanWeaponDamage" />
    <Field value="Amount" />
    <Value value="0.040000" />
    <AffectedByOverdrive value="1" />
  </Modifications>
</LevelScalingArray>
```
- 레벨당 복리 `0.04`(+4%) 스케일링이 엔진 하드코딩이 아니라 `(Catalog, Entry, Field, Value)` 수정 목록으로 선언된다.
- 기술 위력(`AffectedByAbilityPower`) 및 오버드라이브(`AffectedByOverdrive`) 적용 여부도 필드 단위로 제어된다.

### 1.4 `<CTalent>` 런타임 카탈로그 패치 및 퀘스트 바인딩
`guldandata.xml`의 `<CTalent id="GuldanChaoticEnergy">`에서 확인된 특성 구조:
- `AbilityModificationArray`: 특성 선택 시 특정 카탈로그 필드를 런타임에 패치(`FlatModification`, `MultiplyLevelModification`)한다. 예: `Effect/RegenGlobePickupPercentModifyCreateHealer/RechargeVitalFraction *= 1.5`, `Abil/GuldanDrainLife/Range[0] += $GuldanChaoticEnergyRangeIncrease`, `Actor/GuldanDrainLifeRangeSplat/Scale += ...`.
- `QuestData`: `<QuestData StackBehavior="GuldanChaoticEnergyQuestToken" TargetCount="20" />`로 토큰 버프 스택을 퀘스트 진행도 UI에 직접 바인딩한다.
- `Active="1"`: 액티브 특성(예: `GuldanConsumeSoul`, `GuldanDemonicCircle`)은 플레이어 액티브 인벤토리 슬롯(최대 6칸)에 `Abil`을 등록한다.

---

## 2. 직접 관찰 (단일 영웅 모듈의 계층 분리 및 스킬 실행 체인)

### 2.1 게임플레이 vs 스킨/사운드 완전 분리 (`guldan.stormmod`, 총 33개 XML)
- **게임플레이 단일 정본**: `guldandata.xml` 1개 파일(464개 엔트리: `CActorModel` 40, `CButton` 37, `CEffectSet` 35, `CBehaviorBuff` 25, `CTalent` 24, `CEffectCreatePersistent` 20, `CValidatorPlayerTalent` 20, `CEffectApplyBehavior` 19, `CEffectEnumArea` 11, `CEffectDamage` 11 등)
- **스킨/색상 변형**: `guldanskindata/*` 23개 파일(`CModel`, `CTexture`, `CSkin`, `CActorEventMacroRunnable`, `CRewardSkin`) — 게임플레이 수치와 완전히 분리됨.
- **사운드/음성**: `guldansounddata/*` 4개 파일(`CSound`, `CVoiceLine`, `CVoiceOver`).

### 2.2 스킬 실행 데이터 파이프라인 (실측 체인)
`guldandata.xml`에서 확인된 전형적인 스킬 실행 그래프:
1. **`CHero`** (`HeroAbilArray` 7개 + `TalentTreeArray` 21개, `ExpandedRole="RangedAssassin"`)
2. **`CAbilEffectTarget`** (예: `GuldanFelFlame`, `Range=500`, `Effect="GuldanFelFlameInitialPersistent"`)
3. **`CEffectCreatePersistent` / `CEffectSet` / `CEffectEnumArea` / `CEffectLaunchMissile`** (다단 투사체·범위 판정·지속 채널링 분기)
4. **`CEffectDamage`** (`parent="StormSpell"` 또는 `parent="StormWeapon"` 상속 — 기본 피해량 예: `GuldanWeaponDamage=60`, `GuldanFelFlameDamage=210`, `GuldanDrainLifeDamage=33`)
5. **`CBehaviorBuff` + `CValidator*`** (상태이상·도트·퀘스트 토큰 스택·특성 보유 여부 분기 `CValidatorPlayerTalent`)
6. **`CActorModel` / `CActorSound`** (이펙트·버프 이벤트에 반응하는 순수 표현 레이어 — 시뮬레이션 결과에 영향을 주지 않음)

---

## 3. 해석/추정

- **데이터 드리븐 패치 효율성**: 영웅 밸런스 패치·리워크·신규 영웅 추가의 대부분이 C++ 엔진 수정 없이 단일 `<hero>data.xml` 파일 수정만으로 완결되는 구조다. `StormSpell` / `StormWeapon` 같은 `default="1"` 부모 템플릿이 공통 전투 규칙(방어력 적용, 흡혈, 기술 위력, 죽음 요약 기록 등)을 일괄 제공하기 때문이다.
- **시뮬레이션과 표현의 철저한 분리**: `CEffect*` / `CBehavior*` / `CValidator*`가 결정론적 시뮬레이션 그래프를 구성하고, `CActor*`는 이 그래프가 발생시키는 이벤트를 구독해 모델·파티클·사운드만 재생한다. 이는 16Hz 결정론적 락스텝과 리플레이 재현성(`.StormReplay`)을 유지하는 핵심 아키텍처다.

---

## 4. 자체 기획 (Godot/PlayForge 데이터 드리븐 MOBA 설계 반영)

Godot 4.7.2 프로토타입에서 Storm Data의 핵심 장점을 경량 JSON/Resource 스키마로 축약 적용한다:
1. **5종 핵심 데이터 테이블로 단순화**: `HeroDef` (기본 스탯·스킬 슬롯·7티어 특성표·4% 스케일링 대상), `AbilityDef` (사거리·쿨다운·코스트·진입 Effect ID), `EffectDef` (`Damage` / `Heal` / `ApplyBuff` / `LaunchProjectile` / `AreaSearch` / `Set` / `Persistent` 합성 트리), `BuffDef` (스탯 수정·CC 플래그·주기 틱·스택/퀘스트 토큰), `TalentDef` (런타임 필드 패치 `Catalog/Entry/Field` + 퀘스트 바인딩).
2. **표현(Actor) 분리**: Godot `Node3D`/`VFX`/`Audio`는 시뮬레이션 이벤트 버스(`effect_triggered`, `buff_applied`, `projectile_spawned`)만 구독해 헤드리스 서버/결정론적 테스트와 100% 분리한다.
