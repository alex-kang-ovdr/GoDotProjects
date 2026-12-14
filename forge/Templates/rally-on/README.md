# 랠리온 | Rally On (PlayForge Godot 템플릿)

Google Drive 이관 폴더(`16KZXZPSP9_PvbwNvbaT13UzAhtxkJeEm`, `RallyOn-Web.zip`)에서 추출·복원한 3D 단식 테니스 Godot 프로젝트입니다.

## 디렉터리 구성

- `scenes/main.tscn` — PlayForge 표준 진입 씬 (`examples/tennis/web/match.gd`)
- `examples/tennis/` — 경기 진행(`main.gd`), 단식 규칙·튜닝 연동(`singles.gd`), 샷 계획(`shot_plan.gd`), 코트·3D 콜라이더·카메라(`court.gd`), 선수 제어(`player.gd`), HUD(`hud.gd`), 규칙 자가 점검(`checks.gd`), 웹 브리지(`web/match.gd`, `web/highlight.gd`)
- `runtime/` — 캐릭터 컨트롤러, 로코모션, 모션 그래프, 포즈 모디파이어, 물리 리그, 씬 에셋 로더
- `addons/motion_studio/` — `RallyPlayer.json` 모션 이력 로더 및 캐릭터 빌더
- `addons/ball_simulator/` — OVERDARE Sandbox `Master-Mono` (`ParticleSolver` + `BallSimulatorComponent` + `LuaSimulationBall`) 1:1 C++ GDExtension(`BallSimulatorComponent3D`) · WebAssembly(`web/ball_simulator.wasm`, `web/ball_simulator_wasm_bridge.js`) · GDScript 퍼사드(`simulation_ball.gd`, `ball_sim_params.gd`, `ball_snapshot.gd`, `ball_bounce.gd`, `ball_sim_target_result.gd`). 게임 데모 코드 0%.
- `Maps/History/RallyPlayer.json` — 75단계 캐릭터·동작 그래프 구성 이력
- `.local-assets/RallyPlayer/` — `Stadium.scn`, `visual_assets.json`, 15개 `.tracks` 모션 클립, 캐릭터 텍스처 5종, 효과음 `.ogg` 9종
- `web/` — 웹 테스트 패널 원본(`index.html`, `page.js`, `style.css`, `serve.py`, `Start.cmd`, `LICENSE.txt`)
- `tests/rally_on_verify.gd` — Godot 헤드리스 자동 검증 스크립트 (`BallSimulatorComponent3D`, `PhysicsDirectSpaceState3D`, 6개 규칙 검사, A/B 솔버 비교, 4개 드릴, 하이라이트)

## 네이티브 빌드 (Windows GDExtension / WebAssembly)

```powershell
# Windows GDExtension (addons/ball_simulator/bin/ball_simulator.windows.template_debug.x86_64.dll)
cd forge\Templates\rally-on\addons\ball_simulator\native
py -3 -m SCons platform=windows target=template_debug

# WebAssembly (addons/ball_simulator/web/ball_simulator.wasm)
clang++ --target=wasm32 -std=c++17 -O3 -fno-exceptions -fno-rtti -DBALL_SIMULATOR_NO_STDLIB -nostdlib `
  -Wl,--no-entry -Wl,--export-dynamic -Wl,--allow-undefined -Wl,-z,stack-size=65536 `
  -I include src/core/particle_solver.cpp src/core/ball_simulator_core.cpp src/wasm/wasm_bridge.cpp `
  -o ../web/ball_simulator.wasm
```

## 헤드리스 검증

```powershell
& "D:\Github\GoDotProjects\Godot_v4.7.2-stable_win64_console.exe" --headless --path "forge\Templates\rally-on" --script "res://tests/rally_on_verify.gd"
```

## 참고 및 출처

- 원본 아키텍처 문서: [examples/tennis/ARCHITECTURE.md](examples/tennis/ARCHITECTURE.md) 및 [references/rally-on/ARCHITECTURE.md](../../../references/rally-on/ARCHITECTURE.md)
- 이관 메타데이터 및 체크섬: [references/rally-on/README.md](../../../references/rally-on/README.md)
- 실행 가능한 PlayHub 웹 빌드(Godot 4.7.2 + 순수 `ball_simulator.wasm` 포함): [games/forge-rally-on/Web/index.html](../../../games/forge-rally-on/Web/index.html)
