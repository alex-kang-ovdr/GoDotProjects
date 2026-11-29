# Final Fantasy V 몬스터·AI 스크립트·인카운터 실측 분석 (`04_MONSTER_AI_AND_ENCOUNTERS`)

작성일: 2026-11-29  
데이터 출처: `master_assets_all_*.bundle` (`monster.csv`, `monster_ai_script.csv`, `monster_party.csv`, `monster_set.csv`, `encount_area.csv`, `map.csv`) + `monster_ai_assets_all_*.bundle` (`sc_ai_*.json`)

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (인카운터 및 몬스터 데이터 체인)

FF5 Pixel Remaster의 필드 인카운터부터 몬스터 AI 실행까지의 데이터 흐름은 다음과 같이 연결된다.

```
map.csv (641개 맵: required_steps_min/max, encount_area_grid_id, monster_set_id)
   └── encount_area.csv (287개 존 × foot01..foot32 지형별 monster_set 매핑)
          └── monster_set.csv (255개 세트 × 최대 16개 파티 + 확률 monster_set1..16_rate)
                 └── monster_party.csv (651개 전투 파티: get_ap[ABP], battle_pattern1..6, monster1..9 배치)
                        └── monster.csv (407종 몬스터: 스탯, 내성, 드롭 8슬롯, 훔치기 4슬롯, script_id)
                               └── monster_ai_script.csv (384매핑) → monster_ai_assets_all_*.bundle (397개 sc_ai_*.json)
```

---

## 2. 직접 관찰 (실측 데이터)

### 2.1 몬스터 마스터 (`monster.csv`, 407종)
- **핵심 스탯/보상 컬럼**: `lv`, `hp`, `mp`, `exp`, `gill`, `attack_count`, `strength`, `vitality`, `agility`, `magic`, `attack`, `ability_attack`, `defense`, `ability_defense`, `evasion_rate`, `magic_evasion_rate`, `weight`, `boss`
- **특수 상호작용 컬럼**:
  - `drop_rate`, `drop_content_id1..8` (드롭 테이블 8슬롯)
  - `steal_content_id1..4` (도적 훔치기 4슬롯 — 일반/레어)
  - `p_use_ability_random_group_id` (마수 조련사 **조종하기** 커맨드 목록)
  - `release_ability_random_group_id` (마수 조련사 **풀어놓기** 발동 기술)
- **고HP 주요 보스/히든 보스 실측 (HP 10,000 이상 78개 엔트리 중 상위)**:

| ID | 몬스터명 (한/영) | Lv | HP | MP | EXP | GIL | 비고 |
|---:|---|---:|---:|---:|---:|---:|---|
| 12 | 매직 포트 (Magic Pot) | 91 | 65,255 | 50,000 | 10,000 | 10,000 | 엘릭서 요구 특수 몬스터 |
| 334 | 길가메시 (Gilgamesh) | 67 | 60,000 | 9,000 | 0 | 0 | 빅 브릿지/차원의 틈 등 다수 바리에이션 |
| 390 | 네오 엑스데스 (Neo Exdeath) | 86 | 60,000 | 65,000 | 0 | 0 | 최종 보스 4부위 중 1부위 (`358/359/387/388/389/390/511`) |
| 254 | 오메가 (Omega) | **119** | 55,530 | 60,700 | 0 | 50,000 | 슈퍼보스 (Lv 119) |
| 385 | 신룡 (Shinryu) | 97 | 55,500 | 51,000 | 0 | 0 | 슈퍼보스 |
| 284 | 트윈타니아 (Twintania) | 30 | 50,000 | 10,000 | 0 | 0 | 기가플레어 형태 변화(`370` Lv39 별도) |
| 357 | 엑스데스 (Exdeath) | 63 | 50,000 | 65,000 | 0 | 0 | 최종전 1페이즈 |
| 353 | 흉내쟁이 고고 (Famed Mimic Gogo) | 77 | 47,714 | 60,000 | 0 | 0 | 무행동 기믹 보스 |
| 369 | 네크로포비아 (Necrophobe) | 66 | 44,044 | 10,000 | 0 | 0 | 배리어 4체 동반 보스 |

> 참고: ABP 보상은 개별 `monster.csv`가 아니라 전투 편성 단위인 `monster_party.csv`의 `get_ap` 컬럼에 저장된다.

### 2.2 몬스터 AI 스크립트 VM (`monster_ai_assets_all_*.bundle`)
- 번들 크기: 압축 `101.5 KB` → LZ4 해제 시 `1,180,792` bytes (`1.18 MB`), 총 **397개** `sc_ai_*.json` 포함 (`sc_ai_001_Goblin` ~ `sc_ai_254_Omega`, `sc_ai_357_Exdeath` 등)
- **실측 포맷 (`sc_ai_001_Goblin.json` 발췌)**:
  ```json
  {
    "Name": "BattleAI-monster-template",
    "Title": { "main": "ゴブリンAIスクリプト" },
    "EntryPoint": 0,
    "Count": 1,
    "Mnemonics": [
      { "label": "0000", "mnemonic": "Nop", "comment": "ジャンプ先" },
      { "label": "0001", "mnemonic": "SyncAI", "operands": { "iValues": [12] } },
      { "label": "0002", "mnemonic": "IsMyCondition", "operands": { "iValues": [12, 7] } },
      { "label": "0003", "mnemonic": "StartTable", "operands": { "iValues": [0] } },
      { "label": "0004", "mnemonic": "Act", "operands": { "iValues": [381, 400], "rValues": [65, 35] } },
      { "label": "0005", "mnemonic": "EndTable" },
      { "label": "0006", "mnemonic": "JumpBattleAI", "operands": { "iValues": [0] } }
    ]
  }
  ```
- **관찰된 실행 구조**:
  - `SyncAI`에서 ATB 턴 준비까지 코루틴 대기 → 상태 분기(`IsMyCondition`, 혼란 등) → 행동 테이블(`StartTable` ~ `EndTable`)에서 `Act`(`iValues`=어빌리티 ID 목록, `rValues`=가중치 확률, 예: 고블린은 일반 공격 `381` 65% + 고블린 펀치 `400` 35%) 선택 → `JumpBattleAI`로 루프.
  - `Last.Battle.IActSelectEnemy` 인터페이스(1차 분석 실측)의 `IsReadyActCounter`, `IsReadyActFinalAttack`, `IsReadyActFirstAttack`, `SetActAbilityLoopAttack`, `SetActAbilityTimerAttack`과 결합해 **카운터·파이널 어택·선제 행동·턴 루프 패턴**을 구현한다.

### 2.3 인카운터 스텝 및 파티 편성 (`map.csv` × `monster_set.csv` × `monster_party.csv`)
- `map.csv` 641개 맵 중 인카운터 활성 맵의 스텝 카운터 범위 분포:
  - `(100, 150)`: 142개 맵
  - `(105, 150)`: 114개 맵
  - `(120, 200)`: 12개 맵
  - `(125, 175)`: 5개 맵 (월드맵 등)
  - `(90, 125)`: 1개 맵
- `monster_party.csv` (651개 전투 편성): 최대 **9마리** 동시 배치(`monster1..9`, 각 X/Y 화면 좌표 및 그룹 ID), 전투 패턴 6종(`battle_pattern1..6`: 통상/선제/백어택/포위 등), `not_escape`(도주 불가 플래그), `get_ap`(전투 승리 시 지급 ABP).

---

## 3. 해석/추정

1. **JSON 바이트코드 기반 AI VM의 장점**: Square Enix는 원작 SFC의 바이트코드 AI 스크립트(조건 분기 + 3슬롯 행동 테이블 + 카운터 인터럽트)를 Unity C#으로 하드코딩하지 않고, **JSON Mnemonic 배열**로 1:1 이식했다. 덕분에 397종 몬스터의 기믹(오메가 카운터, 신룡 타이달 웨이브 선제, 고고 무행동 판정, 네오 엑스데스 4부위 독립 AI)을 단일 인터프리터로 실행할 수 있다.
2. **ABP의 파티 단위 지급**: `get_ap`가 `monster_party.csv`에 위치하므로, 같은 몬스터라도 어느 조합/장소에서 만났는지에 따라 ABP 보상을 정밀하게 제어할 수 있다(예: 발 성 지하 석상 5마리 = 고ABP 파밍존).

---

## 4. 자체 기획 (Godot 포팅 설계 시 반영 포인트)

- **GDScript AI VM**: `Mnemonics` 배열 기반의 경량 코루틴 인터프리터(약 150~200줄 GDScript)를 구현하면 `sc_ai_*.json`과 동일한 데이터 구조로 일반 몹부터 다페이즈·카운터·파이널 어택 보스까지 코드 수정 없이 제작 가능하다.
- **인카운터 시스템**: 맵별 `(min_steps, max_steps)` + 지형 타일 ID(`foot01..32`) → `monster_set` 가중치 추첨 → `monster_party` 스폰(좌표·배경·BGM·ABP·도주불가 포함) 파이프라인을 그대로 채택한다.
