# SuperSmash | Over Smash × MotionStudio (Godot 4.7.2)

OVERDARE **OVER SMASH! ⚡ KATANA NOVA** (Place 4888 v14)를 Godot 4.7.2 + 최신 MotionStudio 애드온 스택으로 포팅한 2.5D 액션 대난투 템플릿입니다.

## 통합된 MotionStudio 애드온

| 애드온 | 역할 | 토글 |
|---|---|---|
| `addons/motion_studio_core/` | ODA v1 모션 디코더, `DuelImpact`·`KatanaEcho` 그래프 로더, 크로스페이드 상태 머신 | `G` 인스펙터 |
| `addons/motion_studio_nm/` | 16강체 + 15 PinJoint3D PD 반응, 120Hz 발 디딤 레이캐스트 균형, 발 접촉 2cm/4cm 히스테리시스 | `N` |
| `addons/motion_studio_kawaii/` | 헤어밴드/스카프/카타나 태슬 감쇠 스프링 본 체인 및 구체 충돌 | `B` |
| `addons/motion_studio_ezcloth/` | Phase P Verlet(`StandardLink`/`BendLink`/`StretchLink`/`DistanceLink`) 망토/새시 천 시뮬레이션 (GDExtension + GDScript 폴백) | `C` |

## 실행 및 검증

```powershell
$godot = 'D:\Github\GoDot-Engine\Godot_v4.7.2-stable_win64_console.exe'
$proj  = 'forge/Templates/super-smash'
& $godot --path $proj
& $godot --headless --fixed-fps 60 --path $proj --script res://tests/verify_supersmash.gd
```

## 조작법

- **이동/점프**: `A`/`D` 이동 · `W`/`Space` 2단 점프 · `S` 발판 하강
- **공격**: `J` / 좌클릭 지상 콤보(`Combo1..N`) · `K` / 우클릭 강공격(`Heavy`) · `O` 띄우기(`Float`) · 공중 `J` 공중 콤보 · `S+K` 내려찍기(`Plunge`)
- **방어/기동**: `L` / `Shift` 회피(무적 + `DodgeAttack`) · `U` / `E` 가드(앞쪽 8% 칩 · `0.16s` 저스트 패리) · `I` / `F` 궁극기(`Ult=100`, 슈퍼아머 + 가드 관통)
- **무기/모드**: `Tab` / `Q` 무기 순환(13종) · `1`~`9` 빠른 교체 · `F1` 모드 전환(`Duel` / `Brawl 4P` / `NM Impact Lab`) · `R` 재경기
- **MotionStudio**: `G` 라이브 인스펙터 · `N` NM · `B` Kawaii · `C` ezCloth
