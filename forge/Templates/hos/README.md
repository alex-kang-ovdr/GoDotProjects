# HoS MOBA Prototype (`forge/Templates/hos`)

Heroes of the Storm (`2.57.1.98785`) 실측 데이터 분석(`references/hos/00~07`)을 기반으로 구현한 PlayForge / Godot 4.7.2 5v5 MOBA 프로토타입입니다.

## 핵심 구현 항목 (M1 + M2 Foundation)
- **20Hz 헤드리스 코어 시뮬레이션 (`scripts/sim/`)**: Node3D 비의존 순수 시뮬레이션 (`hos_catalog.gd`, `hos_combat.gd`, `hos_match_sim.gd`).
- **실측 정본 밸런스 (`data/match_rules.json`)**: 관문 35초 개방, 30초 돌격병 웨이브(3/1/3+투석기), `HeroXPCurve`(Lv 1~30), 패시브 XP `23 XP/s`(요새 파괴당 `+20%`), 처치 XP `50*(Lv+5)` + 연속 레벨 격차 역전 보정, 부활 타이머 `15s~70s`, 방어력 `-75~+75` 캡, `%HP` 피해 상한 `3651`, 치유의 샘 `120s` 쿨다운(`39% HP / 31.2% MP`).
- **6개 역할군 스타터 영웅 (`data/heroes.json`)**: Tank / Bruiser / MeleeAssassin / RangedAssassin / Healer / Support 각 1종, 레벨당 4%(예외 4.5%) 복리 스케일링 및 7티어 특성(런타임 필드 패치 + 퀘스트 토큰).
- **2라인 전장 (`data/battleground_v1.json`)**: 관문·포탑·요새(`17,380`)·성채(`22,550`)·핵(`14,000 + 보호막 7,000`), 용병 캠프 4곳, 30초 예고 중앙 신단 오브젝트 → 우두머리 푸셔(`19,000 HP`) 소환.
- **카메라 & HUD (`scripts/view/`)**: `FOV 27.8°`, `Distance 34.0`, `Pitch 56.0°`, 상단 5v5 팀 프레임, 하단 Q/W/E/R/Z/B 커맨드 카드, 특성 선택 패널, 미니맵, 5v5 유틸리티 봇 AI.

## 조작법
- **우클릭**: 이동 / 적 지정 공격 / 치유의 샘 사용
- **Q / W / E / R**: 마우스 커서 방향·위치로 스킬 시전
- **Z**: 탈것 탑승 (`+30%` 이속, 시전 1초, 쿨다운 4초) / **B**: 귀환 (시전 6초)
- **1 / 2 / 3**: 해금된 특성 티어 선택
- **Space**: 내 영웅 중심 카메라 / **L**: 카메라 잠금 토글 / **방향키**: 자유 스크롤
