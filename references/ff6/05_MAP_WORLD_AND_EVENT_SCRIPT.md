# Final Fantasy VI Pixel Remaster 맵·월드맵(BirdView)·이벤트 스크립트 분석

작성일: 2026-11-29  
근거 원본:
- `assets/assetpack/map_10010_*.bundle` (붕괴 전 월드맵, `79` TextAssets), `map_20010_*.bundle` (나르셰, `78` TextAssets), `map_30031_*.bundle` (피가로 동굴, `23` TextAssets)
- `assets/assetpack/master_assets_all_*.bundle` (`map.csv` 649행, `area.csv` 77행, `transportation.csv` 8행, `encount_area.csv` 188행)
- `assets/assetpack/script_editor_common_*.bundle` (`common_master`, `385.9 KB`, 243개 명령어 스펙)
- `assets/assetpack/misc_assets_all_*.bundle` (`serial_misc_assets.json`)

> 본 문서는 번들에서 직접 추출한 Tiled JSON·스크립트 스펙·IL2CPP 심볼의 **확인된 사실**과 **해석**을 구분해 기록한다.

---

## 1. 확인된 사실: Tiled 기반 맵 데이터 파이프라인

FF6 Pixel Remaster의 모든 필드·마을·던전·월드맵은 **Tiled Map Editor JSON 포맷**(`"editorsettings": {"export": {"format": "json"}}`)으로 제작되어 6개 레이어 파일로 분할 패키징된다.

### 맵 번들 내부 구성 (`package` 매니페스트 기준)
```json
{
  "name": "Map_30031",
  "asset_group_name": "map_30031",
  "texture": [{"name": "map053", "asset": "map053"}, ...],
  "map": [
    {
      "name": "Map_30031_1",
      "tilemap": "Map_30031_1/tilemap",
      "collision": "Map_30031_1/collision",
      "entity_default": "Map_30031_1/entity_default",
      "entity": [{"name": "ev_e_0039", "asset": "Map_30031_1/ev_e_0039"}, ...],
      "script": [{"name": "sc_e_0039", "asset": "Map_30031_1/sc_e_0039"}, ...],
      "route_instruction": []
    }
  ]
}
```

| 파일 | Tiled 타입 | 구조 및 역할 (실측 확인) |
|---|---|---|
| `tilemap` | `map` (`tilelayer` + `imagelayer`) | 시각 타일 레이어 + 원경 패럴랙스(`FarBGLayer1`: `auto_scroll`, `h_manual_speed_scale` 등 커스텀 프로퍼티) |
| `collision` | `group` / `tilelayer` | 다층 충돌 레이어(`GroundCollision`, `UpperCollision` — 브리지/고저차 입체 교차 지원) |
| `attribute` | `tilelayer` | 월드맵용 지형 속성 레이어(`BottomAttribute`, `256×256` 정수 배열 — `foot_information.csv` 32종 지형·인카운트·착륙 가능 여부 판정) |
| `entity_default` | `objectgroup` | 기본 상주 오브젝트(`GroundObject`, `BottomObject`, `MinimapObject` — `PointIn` 스폰 지점, 마을/던전 출입구 워프, 보물상자, NPC) |
| `ev_e_*` | `objectgroup` | 스토리 플래그 조건부 이벤트 배치 레이어(예: 피가로 동굴 회복의 샘 `ev_e_0039`, 나르셰 하강 이벤트 `ev_e_0001`) |
| `sc_e_*` | `Last.Interpreter` JSON | 해당 이벤트 트리거 시 실행되는 스크립트(`Mnemonics` 배열) |

### 엔티티 커스텀 프로퍼티 규격 (직접 관찰)
- **워프 / 출입구 (`entity_default`, 예: `Map_10010` 탄광도시 나르셰)**:
  - `gid: 996`, `width: 16`, `height: 16`, `object_type: 3`, `action_id: 3`, `map_id: 3`, `point_id: 1`, `direction: 0`
- **스폰 포인트 (`PointIn`, 예: `Map_30031`)**:
  - `gid: 997`, `object_type: 0`, `entity_id: 4`, `direction: 1`, `title_id: "MSG_ARA_NAME_13"`, `title_type: 4`
- **이벤트 퍼펫 (`ev_e_0001`, 티나)**:
  - `asset_id: 120`, `birdview_puppet: true`, `accept_action_direction: 15`(4방향 비트마스크), `affected: false`

---

## 2. 확인된 사실: `map.csv` (649개 룸) 및 월드맵 (WoB / WoR)

- 전체 `649`개 논리 맵이 `211`개 `Map_*` 번들에 그룹화되어 있다(예: `Map_20011` 하나에 나르셰 실내 14개 룸 `Map_20011_1`~`Map_20011_14` 포함).
- **월드맵 구성**:
  - `Map_10010` (id `1`, `575`): **세계 붕괴 전 (World of Balance)** — `256×256` 타일, `loop_type = 3`(XY 토러스 루프), `encount_area_grid_id = 1`, `required_steps = 2625..4375`, `save_availability = 1`
  - `Map_10020` (id `2`): **세계 붕괴 후 (World of Ruin)** — `256×256` 타일, `loop_type = 3`, `encount_area_grid_id = 2`
  - `Map_40040`~`40042` (id `598`~`600`): 특수 월드맵(엔딩/비공정 컷신 등)
  - 텍스처 번들 분리: `world1_assets_all_*.bundle` (`537.7 KB`)과 `world2_assets_all_*.bundle` (`151.8 KB`)이 월드맵 타일셋/머티리얼을 담당하고, `map_10010`/`map_10020` 번들이 Tiled JSON·충돌·이벤트를 담당한다.

### BirdView (Mode-7 스타일 3D 투영 월드맵 & 비공정)
IL2CPP 심볼(`Last.Map.BirdView*`, `Serial.FF6.Map.BirdViewParameterConvertor`)과 `serial_misc_assets.json`에서 확인된 구조:
- **렌더링**: `BirdViewMapRenderer.CreateMapMeshes` + `BirdViewMesh`(`UpdateRenderTexture`, `RotateMeshes`, `UpdateFogRatio`, `SetFogTexture`)가 2D 월드맵을 RenderTexture로 구워 3D 평면 메시에 투영하고 지평선 안개·스카이박스를 합성한다.
- **스카이박스 (`world_skybox` 번들 + `serial_misc_assets.skybox`)**: 월드별 3레이어 스프라이트(`skybox`, `skyfog`, `fogtex`) + `rotate: true`, `heightMargin: 51.0`.
- **카메라/고도 보간**: `Serial.FF6.Map.BirdViewParameterConvertor` (`ConvertFovRange`, `ConvertFlightAltitudeRange`, `GetCameraRotateAngle`, `GetBirdViewPuppetEasingFunction`).
- **이동수단 (`transportation.csv` 8종 + `transportation_unique_speed_scale_list`)**:
  - 도보(`id=1`), 초코보(`id=3`, BGM 29, 인카운트 OFF), **블랙잭(`id=4`, 속도 배율 `6.4x`, BGM 46)**, **팔콘(`id=5`, 속도 배율 `8.0x`, BGM 58)**, 마도아머 등.
  - `airship_auto_move_data_list` (`9`개 자동 비행 경로) + `BirdViewSmoothTrail` (스플라인 곡선 비행 컷신).

---

## 3. 확인된 사실: `ScriptEditor/common_master` 통합 VM 스펙 (243종)

개발용 번들 `script_editor_common_assets_all_*.bundle`에서 추출한 `common_master` (`385.9 KB`)는 `Last.Interpreter` VM의 **4개 스코프 전체 명령어 규격(총 243개 Inspector)**을 담고 있다.

| 스코프 | 명령어 수 | 주요 기능 카테고리 (직접 확인) |
|---|---:|---|
| **`main` (맵 이벤트)** | `111` | `Call`(퍼펫 실행), `Msg` / `Select`(FF6 선택지), `GetItem`/`UseItem`/`RemoveItem`, `ChangeMap`, `Encount`/`EncountBoss`, `SetVehicle`/`OnTheVehicle`/`RideVehicleNPC`, `ChangeView`(일반↔버드뷰), `CastTelepo`/`AddTelepoCache`, `FadeOut`/`FadeIn`, `SetFlag`/`ResetFlag`/`Branch`/`Calc`, `OrganizePartySlot`/`ChangePartySlot`(멀티 파티), `AutoSave` |
| **`puppet` (캐릭터 연출)** | `46` | `SetPos`, `Move`, `MoveTo`(좌표/대상/화면端), `MoveBirdView`, `Route`, `Lerp`, `LookAt`, `Orient`, `PlayAnim`, `CueAnim`, `Show`/`Hide`, `Border`, `SetTranslucentAtEntityBody`, `SetAnimOnlyJockey`, `PlayBGM`/`PlaySE`/`PauseBGM` |
| **`battle` (배틀 이벤트)** | `64` | `BattleAction`, `BattleAnim`, `PlayBattleEffect`, `ATBGaugeMax`, `BattleCondition`, `BattleAddFellow`, `BattleAddEnemy`, `BattlePause`, `BattleInteractive`, `GetEnemyMode`, `BattleForceExit`, `MsgFunfare`, `SetFlag`/`Branch`/`Calc` |
| **`monsterai` (몬스터 AI)** | `95` | `SyncAI`, `StartTable`/`EndTable`, `Act`, `FirstAttackAct`, `TimerAttackAct`, `ActForTarget`, `CounterAct*`(11종 변형), `FinalAttackAct`, `DamagedJump`, `ModeSet`/`ModeCount`, `IsCheckHp`/`IsMyCondition`/`IsVariableComparison` |

---

## 4. 해석: Godot/PlayForge 이식 시사점

1. **Tiled → Godot 4.7.2 직결 파이프라인**: FF6 PR 맵이 표준 Tiled JSON(`16×16` 그리드, `Ground/Upper` 다층 충돌, `objectgroup` 커스텀 프로퍼티)이므로, Godot `TileMapLayer` 2~3계층 + `Area2D`/`Marker2D` 스폰 로더로 변환하는 임포터를 만들면 원본과 동일한 데이터 구동 맵 제작 워크플로를 그대로 구현할 수 있다.
2. **BirdView 월드맵 구현**: Godot 4의 `SubViewport`(2D `256×256` 토러스 월드맵 렌더링) → `MeshInstance3D` 평면 텍스처 투영 + `Camera3D` FOV/피치 보간 + `Environment` 안개/스카이박스로 `BirdViewMesh`와 완전히 동일한 Mode-7 효과를 저사양 PC/웹에서도 60fps로 재현 가능하다.
3. **퍼펫 코루틴 분리**: 맵 이벤트(`main`)가 캐릭터별 이동·애니메이션(`puppet`)을 `Call`/`ExecPuppet`으로 병렬 스폰하는 구조는 Godot의 `await` 기반 경량 코루틴 VM으로 깔끔하게 옮길 수 있다.
