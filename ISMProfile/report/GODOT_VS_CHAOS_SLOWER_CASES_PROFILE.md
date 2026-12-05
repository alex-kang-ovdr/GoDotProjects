# Godot-Forge(Jolt) vs UE 5.6.1 Chaos Engine-Opt 열위 케이스 정밀 프로파일 (ISMProfile 이관본)

> **정본(SSOT) 엔진 이관 문서 및 원시 CSV/로그**:
> [`Godot-Refactoring-Physics/playforge/physics/docs/GODOT_VS_CHAOS_SLOWER_CASES_PROFILE.md`](../../../Godot-Refactoring-Physics/playforge/physics/docs/GODOT_VS_CHAOS_SLOWER_CASES_PROFILE.md)
> (`profiles/godot-vs-chaos-20261205/summary_comparison.csv`, `jolt_vel_decomposition.csv`, `raw_logs/`)

- **작성일**: 2026-12-05
- **비교 기준**: UE 5.6.1 Chaos Engine-Opt (`chaos-ism-perf-opt`, `82a9d03b5505` / `0dc7d3f0`) vs UE Havok Opt vs Godot-Forge `v7-13` / `v7-18` (`ec122a4e7c2`)
- **측정 조건**: Intel i9-13900HX (P-Core `0xFFFF`), RTX 4070 Laptop, `1280×800`, NoVSync, `Seed=1337`, `5.0s`, Fixed 60 Hz, Size `24(629)` / `64(4,149)` / `144(21,319)`

---

## 1. Godot-Forge가 Chaos Engine-Opt보다 느린 5가지 케이스 요약

| # | 열위 케이스 / 지표 | UE Chaos Engine-Opt | Godot-Forge (`v7-13` / `v7-18` 무계측) | 열위 배수 | 주 책임 영역 |
|---|---|---:|---:|---:|---|
| **1** | **1T Size 144 Drop / Blast (`p50 / mean / p95`)** | Drop: **80.24 / 85.97 / 90.70 ms**<br/>Blast OFF: **81.64 / 100.55 / 128.45 ms** | `v7-18` Drop: **118.06 / 153.15 / 273.94 ms**<br/>`v7-13` Blast OFF: **128.66 / 171.35 / 314.64 ms** | **1.47–1.58× p50**<br/>**2.45–3.25× p95** | 하네스(`max_physics_steps_per_frame=4` 4× 스파이럴) + Jolt 1T `find`(**59–69%**) |
| **2** | **16T Size 144 Blast Sleep OFF 테일 (`p95 / hitches`)** | `p95` **70.17 ms**, `40 hitches` | `v7-13`: **`p95 85.99 ms`**, `38 hitches`<br/>`v7-18`: `p99 83.28 ms`, **`41 hitches`** (`step p50 18.80 / p95 22.04 ms`) | **+22.5% p95** | Jolt `vel` 16T 확장성 `2.0–2.2×` (반복 0회 직렬 고정비 **~10.0 ms = 69%**: `SortContacts` + `SplitIsland` 직렬화) |
| **3** | **월드 빌드 (`build_submit_ms`, Size 24/64/144)** | `1.1` / `3.8` / **17.8–21.0 ms** | `1.4` / `8.2` / **36.9–49.6 ms** (콜드 `76 ms`) | **2.0–2.5× 느림** | `main.gd:538-561` 191,871회 GDScript 개별 호출 + 단건 `CreateBody()` |
| **4** | **시각 동기화 (`visual_sync_p50` / `total`, Size 144)** | `~0.22 ms` / **~26 ms 누적** | **`0.702–0.802 ms` / `1,671–2,251 ms 누적`** | **3.5× p50**<br/>**64–86× 누적** | `main.gd:762` 매 프레임(3,262회) 중복 동기화 + `batch_fill_multimesh_buffer` 21,319개 전수 순회 |
| **5** | **솔버 스텝 임계 절벽 (`active_rb = 12,000`)** | 일정(`4/1/0`) | `6/2` ↔ `10/2` 급변 (`vel 6.15 → 7.67 ms` 역전) | 스파이크 | `jolt_space_3d.cpp:323` 히스테리시스 부재 |

---

## 2. `vel` 선형 분해 핵심 근거 (`v7-18`, 16T Size 144 Blast Sleep OFF, `tick=150..180`)

| `vel/pos` | `contacts` | `find` (16T) | **`vel` (16T)** | `total` (16T) | 해석 |
|---|---:|---:|---:|---:|---|
| `2/1` | `72,576` | `8.73 ms` | **`11.47 ms`** | `22.14 ms` | 반복 2회에도 `vel = 11.47 ms` |
| `4/1` | `68,704` | `7.33 ms` | **`13.04 ms`** | `22.14 ms` | `+1.57 ms` (`0.79 ms/iter`) |
| `6/1` | `67,528` | `7.29 ms` | **`14.45 ms`** | `23.56 ms` | `+2.98 ms` (`0.75 ms/iter`) |
| `10/2` | `65,104` | `6.76 ms` | **`13.78 ms`** | `22.21 ms` | 접촉 감소 + 조기종료 |

- **결론**: `T_iter ≈ 0.75 ms/iter`, **반복 0회 직렬 고정비 `T_fixed ≈ 10.0 ms` (69%)**. `PhysicsSystem.cpp:3008-3024`에서 `SortContacts()`와 `LargeIslandSplitter::SplitIsland()`가 단일 스레드로 실행되는 동안 15개 워커 코어가 유휴 대기하며, 스플릿당 배리어와 `WarmStart` 패킹이 겹쳐 `phys_step`이 `16.67 ms`를 초과합니다.

---

## 3. 워크트리별 변경 성격 분류 및 이관 액션

> - **`[엔진 추가]`**: **없음 (0건)**

| 구분 | 워크트리 | 파일 / 클래스 | 핵심 조치 |
|---|---|---|---|
| **`[엔진 수정]`** | `Godot-Refactoring-Physics` | `modules/jolt_physics/jolt_physics_server_3d.{h,cpp}` (`JoltPhysicsServer3D`), `spaces/jolt_space_3d.{h,cpp}` (`JoltSpace3D`), `modules/playforge_core/playforge_physics_batch.{h,cpp}` (`PlayForgePhysicsBatch`) | `step_count` 변경 시에만 MultiMesh 동기화 + `IsActive()` 바디만 갱신 (`vis_sync_total 2,251 → <150 ms`), `create_box_bodies_batch` / `apply_radial_velocity_batch` 배치 API 추가, `active_rb=12k` 히스테리시스 |
| **`[엔진 수정]`** | `Godot-Refactoring-Physics` | `thirdparty/jolt_physics/Jolt/Physics/PhysicsSystem.cpp`, `LargeIslandSplitter.{h,cpp}`, `ContactConstraintManager.cpp`, `PhysicsSettings.h` | `SortContacts` / `SplitIsland` 16T 병렬화 및 `wait_spins` 튜닝 (`vel` 고정비 `10 ms → 3–4 ms`), `g_playforge_find_breakdown` 로그 출력 및 1T `find` 경량화 |
| **`[확장 수정]`** | `Forge-ISM-profile` | `ISMProfile/godot/project.godot`, `ISMProfile/godot/main.gd` | `--max-physics-steps=<N>` CLI 추가(UE `MaxSubsteps=1` 동등 비교 지원: 1T `frame_p50 118 → ~30 ms`), `_sync_dynamic_multimesh()` 물리 틱 가드, C++ 배치 생성/폭파 호출 연동 |
| **`[확장 추가]`** | `Forge-ISM-profile` | `ISMProfile/report/GODOT_VS_CHAOS_SLOWER_CASES_PROFILE.md`, `ISMProfile/tools/profile_godot_slower_cases.ps1` | 이관 프로파일 리포트 및 원클릭 재현 스크립트 추가 완료 |

---

## 4. 이 워크트리에서 바로 재현하기

```powershell
# 빠른 재현 (~20초: 1T Drop + 16T Blast OFF 무계측/계측)
powershell -NoProfile -ExecutionPolicy Bypass -File .\ISMProfile\tools\profile_godot_slower_cases.ps1 -Mode Quick

# vel 선형 분해 재현 (~35초: vel_steps = 2/4/6/10 × 16T/1T)
powershell -NoProfile -ExecutionPolicy Bypass -File .\ISMProfile\tools\profile_godot_slower_cases.ps1 -Mode Decomp

# 전체 8케이스 재현 (~50초)
powershell -NoProfile -ExecutionPolicy Bypass -File .\ISMProfile\tools\profile_godot_slower_cases.ps1 -Mode Full
```
