# Final Fantasy V 필드 맵·월드맵·탈것·이벤트 스크립트 실측 분석 (`05_FIELD_MAP_AND_EVENT_SCRIPT`)

작성일: 2026-11-29  
데이터 출처: `master_assets_all_*.bundle` (`map.csv`, `area.csv`, `map_script.csv`, `script.csv`, `mapobject.csv`, `resident_mapobject.csv`, `foot_information.csv`, `landing_group.csv`, `transportation.csv`, `transportation_group.csv`, `gps.csv`, `gps_point.csv`, `treasure_box.csv`, `product.csv`, `product_group.csv`, `tile_damage.csv`), `map_10010_assets_all_*.bundle`, `map_20011_assets_all_*.bundle`, `map_script_assets_all_*.bundle`

> 본 문서는 `AGENTS.md` 6절 규칙에 따라 **확인된 사실**, **직접 관찰**, **해석/추정**, **자체 기획**을 구분해 기록한다.

---

## 1. 확인된 사실 (맵 번들 및 Tiled JSON 포맷)

APK 내 `assets/assetpack/map_*.bundle`은 총 **237개**이며, 마스터 `map.csv`의 **641개 맵**이 이 번들들에 구역 단위로 묶여 있다. 실제 번들(`map_10010`, `map_20011`)을 LZ4 해제해 확인한 결과, **모든 맵 타일·충돌·오브젝트 데이터는 표준 Tiled Map Editor JSON 포맷(`16×16` 타일)**으로 구성되어 있다.

### 1.1 월드맵 번들 구조 (`Map_10010` ~ `Map_10050`, 5개 번들)
`Assets/GameAssets/Serial/Res/Map/Map_10010/` 실측 파일 구성 (총 8개 파일, 해제 시 `3.92 MB`):
- `package.json`: 맵 텍스처(`wmap_chip_001.png`)와 서브 레이어 JSON 경로를 연결하는 매니페스트
- `tilemap.json` (`522 KB`): `256×256` 타일, `tilewidth=16`, `tileheight=16`, `infinite=false`, `FarBGLayer`(수면 셰이더/원경) 포함 다중 레이어
- `collision.json`: `256×256` 통행 충돌 그리드
- `attribute.json` (`189 KB`): `256×256` 타일별 지형 속성 ID → `foot_information.csv` (30종)와 조인해 스텝 차감량(`subtract_steps`) 및 전투 배경(`battle_background_asset_id`) 결정
- `encount_grid.json` (`393 KB`): `256×256` 타일별 인카운터 존 ID 문자열(`"100"`, `"101"` 등) → `encount_area.csv` 조인
- `transportation.json` (`918 KB`): `TransportationGroup` 내 `Transportation01`..`07` 타일 레이어 → 탈것별 통행 가능 타일 마스크
- `entity_default.json` (`100 KB`): `GroundObject` 오브젝트 레이어(마을·던전 진입 트리거, 지형 이벤트 영역 등)

### 1.2 필드/마을/던전 맵 번들 구조 (`Map_20011` 실측 예시: 92개 파일, 해제 시 `10.67 MB`)
하나의 구역 번들 안에 층/실내별 서브맵 폴더(`Map_20011_1`, `Map_20011_2`, `Map_20011_3` ...)가 포함된다.
- 공통 파일: `tilemap.json`, `collision.json`, `entity_default.json`, `hidden_passage.json`
  - `hidden_passage.json`: 숨겨진 통로 타일 마스크(`0`/`1`) — 도적 패시브 **`비밀 통로(Find Passages)`** 장착 시 시각화 및 통행 연동
  - `entity_default.json`: `GroundObject` 레이어에 상자(`에테르` 등), NPC(`해적` 등), 트리거(`OpenTrigger`), 방향(`accept_action_direction`, `direction`), `action_id`, `entity_id`를 Tiled `properties` 배열로 저장
- 스토리/이벤트 오버레이: `ev_e_0020.json`, `ev_e_0022.json`, `ev_e_0023.json`, `ev_e_0024.json` — 스토리 플래그에 따라 동적으로 로드되는 이벤트 전용 엔티티 레이어
- 로컬 스크립트: `sc_map_*.json`(맵 진입 초기화), `sc_npc_*.json`(NPC 대화), `sc_t_*.json` / `sc_t_*_after.json`(보물상자 개봉 전/후)

---

## 2. 직접 관찰 (월드맵·탈것·상점·보물상자 실측 테이블)

### 2.1 월드맵 및 루프 맵 (`map.csv` × `gps.csv`)
- `gps.csv` (`39`행) + `gps_point.csv` (`108`개 랜드마크 핀): `world1`~`world4` (`256×256`) 미니맵/월드맵 UI 오버레이 좌표계 정의
- 주요 월드맵 (`loop_type = 3`, 상하좌우 토러스 루프, `steps=(125, 175)`, `save=1`):
  - `Map_10010` (`ID=1`, 제1세계), `Map_10020` (`ID=12`, 제2세계), `Map_10030` (`ID=18`, 제2세계 변형), `Map_10040` (`ID=19`, 제3세계), `Map_10050` (`ID=29`, 해저/특수 월드맵)
- 추가 토러스 루프 맵: `Map_40017`, `Map_40024`, `Map_40035` 및 컷신/공용 월드 `Map_00000_1..N`

### 2.2 탈것 시스템 (`transportation.csv` 19행 × `transportation_group.csv` 7행 × `landing_group.csv` 8행)
| ID | 그룹 | 착륙 그룹 | Type | 인카운터 | BGM ID | 해금 플래그 | 이름 (한/영) |
|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 1 | 0 | 1 | O (1) | 0 | 900 | 도보 (None) |
| 2 | 2 | 1 | 2 | O (1) | 0 | 901 | 해적선 (Pirate Ship) |
| 3 | 3 | 8 | 11 | X (0) | 0 | 902 | 보코 (Boko) |
| 4 | 4 | 3 | 7 | X (0) | 19 | 903 | 비룡 (Wind Drake) |
| 5 | 5 | 4 | 10 | X (0) | 30 | 904 | 검은 초코보 (Black Chocobo) |
| 6, 11, 20 | 6 | 5 | 8 | X (0) | 33 | 905/910/919 | 비공정 (Airship — 비행 모드) |
| 7, 19 | 6 | 6 | 3/8 | X (0) | 45/0 | 906/918 | 비공정 (Airship — 수상/특수 모드) |
| 8, 13 | 7 | 7 | 6 | X (0) | 41 | 907/912 | 잠수정 (Submarine) |
| 9 | 3 | 2 | 9 | X (0) | 44 | 908 | 보코 (Boko — 월드맵/이벤트) |
| 10 | 2 | 1 | 2 | O (1) | 21 | 909 | 화력선 (Fire-Powered Ship) |
| 12 | 2 | 1 | 2 | X (0) | 27 | 911 | 비공정 (선박 모드) |
| 14, 15, 17, 18 | 2 | 1 | 2 | O (1) | 0 | 913~917 | 배 (Ship — 스토리/시나리오 변형) |

- 착륙 규칙 (`landing_group.csv`, 8개 그룹 × 32지형 플래그): 예를 들어 `landing_group=4`(검은 초코보)는 숲 계열 지형(`type7~9`)에만 착륙 가능(`1`)하고 평지에는 불가(`0`)로 설정되어 원작 규칙을 정확히 데이터화했다.
- 탑승/하차 전환 시 `up_script`, `down_script`, `start_takeoff`, `end_landing`, `transition_inboard`(비공정 갑판 내부 맵 진입) 컬럼이 이벤트 스크립트와 직접 연동된다.

### 2.3 필드 오브젝트·보물상자·상점·데미지 바닥
- `mapobject.csv` (`379`종) & `resident_mapobject.csv` (`5`종): NPC·파티·탈것 필드 스프라이트(`mo_ff5_*`) 및 그림자 유형
- `treasure_box.csv` (`282`행): 전 세계 보물상자 플래그, `gps_area_id`, 보물 타입, 카운트 (미니맵 남은 보물상자 카운터 기능과 직결)
- `product_group.csv` (`57`개 상점) & `product.csv` (`341`개 진열 품목) & `shop_sign.csv` (`83`개 간판): 상점별 판매 `content_id`, 가격 계수(`coefficient`), 구매 제한(`purchase_limit`)
- `tile_damage.csv` (`2`행): 데미지 바닥(용암/가시 등)의 대미지, 상태이상(`condition_id`), 효과음 — 풍수사 **`바닥 위험 회피(Light Step)`** 패시브 연동

### 2.4 필드/전투 이벤트 스크립트 구조 (`map_script.csv` 650행 · `script.csv` 2,076행)
`sc_map_20011_1.json` 및 `map_script_assets_all` 실측 스키마:
```json
{
  "SystemFlag": {
    "SkipInitialize": 0,
    "KeepPlayerPuppet": 0,
    "KeepBadStatusVisual": 0,
    "RidingVehicle": 0
  },
  "Segments": [
    { "Label": "Main", "EntryPoint": 0, "Count": 7 },
    { "Label": "Puppet_0000", "EntryPoint": 13, "Count": 9 }
  ],
  "ScriptLocal": [],
  "ScriptLocalValue": [],
  "Mnemonics": [ ... ]
}
```
- `Main` 세그먼트가 이벤트 진행(플래그 체크, 대사 `Msg`, 카메라, BGM, 전투 호출)을 주도하고, 동시 다발적인 캐릭터 이동·애니메이션은 `Puppet_*` 세그먼트(`Move`, `MoveTo`, `Route`, `PlayAnim`, `LookAt`)를 병렬 코루틴으로 스폰해 실행한다.

---

## 3. 해석/추정

1. **Tiled JSON 표준 채택의 이점**: FF Pixel Remaster는 맵 제작 도구로 Tiled Map Editor 파이프라인을 그대로 채택하고, 충돌·지형 속성·숨겨진 통로·인카운터 존·탈것 통행 마스크·스토리 이벤트 레이어를 별도 JSON 파일로 분리해 협업과 패치를 용이하게 했다.
2. **스토리 분기 레이어링**: `entity_default.json` 위에 `ev_e_XXXX.json`을 스토리 진행 플래그 조건부로 중첩 배치하는 구조 덕분에, 동일한 마을/던전 타일맵을 복제하지 않고도 세계 붕괴 전후·시나리오별 NPC/이벤트 배치를 깔끔하게 처리한다.

---

## 4. 자체 기획 (Godot 포팅 적용 방향)

- Godot 4.7.2의 `TileMapLayer`를 사용해 `tilemap.json` / `collision.json` / `hidden_passage.json` / `attribute.json` / `transportation.json`을 직접 파싱하는 **데이터 드리븐 Tiled-JSON 맵 로더**를 구축한다.
- 탈것 상태 머신은 `transportation.csv`와 동일한 **32비트 지형 비트마스크(통행 가능 마스크 + 착륙 가능 마스크 + 인카운터 활성 여부 + BGM 오버라이드)**로 구현하면 도보·선박·초코보·비룡·비공정·잠수정 전체를 단 하나의 이동 컴포넌트로 처리할 수 있다.
