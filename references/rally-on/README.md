# 랠리온 | Rally On — Google Drive 이관 기록

- **이관 일시**: 2026-12-14 (KST)
- **원본 Google Drive 폴더**: [게임 (`16KZXZPSP9_PvbwNvbaT13UzAhtxkJeEm`)](https://drive.google.com/drive/u/2/folders/16KZXZPSP9_PvbwNvbaT13UzAhtxkJeEm)
- **대상 브랜치**: `Forge-GameDev-RallyOn` (기준 트렁크: `PlayHub-Platform`)

## 1. 원본 수령 파일 목록 (총 8개)

| 파일명 | 크기 (Bytes) | SHA-256 | 반영 위치 |
|---|---:|---|---|
| `ARCHITECTURE.md` | 9,041 | `2173FB1DE0DEF5C7F9E689D2B02836F088007BF07C5ECD46A90B6F68D09871DC` | `references/rally-on/ARCHITECTURE.md`, `forge/Templates/rally-on/examples/tennis/ARCHITECTURE.md` |
| `rally-pkg-ab.log` | 202 | `B63E29E8097AE51DEFAEE4F16089410269E0BB715A40C4ACB75BD265EB76DCF0` | `references/rally-on/logs/rally-pkg-ab.log` |
| `rally-pkg-match.log` | 844 | `66810BD9E7AFD93079FED19D1909DA2BBEBA48B64CA152578E223E95DDABF296` | `references/rally-on/logs/rally-pkg-match.log` |
| `rally-pkg-tests.log` | 879 | `EE63CCA00E60115D3E4D250186328DE77F734E9A308F2FAEE487E5A2032449AC` | `references/rally-on/logs/rally-pkg-tests.log` |
| `rally-rally.png` | 2,477,236 | `10618A78DBF8269639FC9CDAEACF04EFBDD14BB59AC641D0B187C8E69C0CA64C` | `references/rally-on/screenshots/rally-rally.png`, `games/forge-rally-on/Web/assets/cover.png` |
| `rally-serve.png` | 2,483,646 | `40605EE3AFC952FF0BFD1EF44D6DE4721758B62CD9888B9A128C80896DF8F8EA` | `references/rally-on/screenshots/rally-serve.png`, `games/forge-rally-on/Web/assets/rally-serve.png` |
| `rally-toss.png` | 2,503,387 | `4790C6F154F8FDCC5E7F2527D850A02FD3DF78670631910CE7378EE19B146AAE` | `references/rally-on/screenshots/rally-toss.png`, `games/forge-rally-on/Web/assets/rally-toss.png` |
| `RallyOn-Web.zip` | 12,541,374 | `D7827659D78B2AAB36023800A0384AA848F89783277538721522FBEFE72FCDB6` | 압축 해제 → `games/forge-rally-on/Web/` 및 `godot.pck` 56개 소스 추출 → `forge/Templates/rally-on/` |

## 2. `RallyOn-Web.zip` 및 `godot.pck` 분석 요약

- **웹 런타임**: Godot Engine `4.8.0` WebAssembly (`godot.js`, `godot.wasm`, `godot.pck`, `ball_simulator.wasm`, `godot.audio*.worklet.js`)
- **`godot.pck` 내부 구성 (총 56개 파일, PCK v4)**:
  - 게임 로직 GDScript 10종 (`examples/tennis/*.gd`, `examples/tennis/web/*.gd`)
  - 런타임 프레임워크 GDScript 7종 (`runtime/*.gd`)
  - 애드온 GDScript 4종 (`addons/ball_simulator/ball_simulator.gd`, `addons/motion_studio/*.gd`)
  - 씬·설정·모션 이력 4종 (`project.godot`, `examples/tennis/main.tscn`, `examples/tennis/web/web.tscn`, `Maps/History/RallyPlayer.json`)
  - 로컬 에셋 30종 (`.local-assets/RallyPlayer/`: `Stadium.scn`, `visual_assets.json`, `.tracks` 15종, `.png` 5종, `audio/*.ogg` 9종)
  - Godot 캐시 1종 (`.godot/global_script_class_cache.cfg` — `.gitignore` 대상이므로 제외, 엔진 import 시 자동 재생성)

## 3. 확인된 사실 vs 미포함 항목

- **확인된 사실**:
  - `games/forge-rally-on/Web/`는 원본 Godot 4.8 + `ball_simulator.wasm` 웹 빌드를 그대로 유지하며, `playhub-godot-shell.js` 브리지를 비파괴적으로 연결했습니다.
  - `forge/Templates/rally-on/`은 `godot.pck`에서 추출한 전체 GDScript·에셋과 PlayForge 표준 `scenes/main.tscn`·`metadata.json`을 구성했으며, 로컬 Godot 4.7.2 헤드리스에서도 `Stadium.scn`, 15개 모션 상태, 규칙 6종 점검이 정상 통과합니다.
- **원본 `게임` 폴더에 미포함된 데스크톱 개발 파일** (`ARCHITECTURE.md`에 언급되나 `게임` 폴더에는 없음):
  - `addons/ball_simulator/ball_simulator.cpp`, `addons/ball_simulator/build.cmd`, Windows `.gdextension` / `.dll` 바이너리
  - `addons/motion_history/` 에디터 플러그인 (`plugin.gd`, `motion_tab.gd`) 및 `Studio.bat`
  - 원본 `tests/tennis.gd`, `tests/ball_simulator.gd`, `tests/rally_tools.gd` 및 `tools/rally_player.gd`, `tools/rally_stadium.gd`, `tools/ue_motion_export.py`
  - 참고: Google Drive 상위 폴더에는 형제 폴더 `모션 스튜디오`가 존재하며, 본 작업에서는 요청된 `게임` 폴더(`16KZXZPSP9_PvbwNvbaT13UzAhtxkJeEm`)만 이관했습니다.
