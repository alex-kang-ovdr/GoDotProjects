# Final Fantasy VI Pixel Remaster 전투 로직·VFX 프리팹·AI VM 원작 복원 리포트

작성일: 2026-11-29  
근거 원본:
- `d:\games\FINAL-FANTASY-VI-PIXEL-REMASTER-APK-1.0.1.apk` (`781`개 `ef_*` VFX AssetBundle + `effects_textures_assets_all`)
- `artifacts/ff6-extracted/logic/il2cpp/global-metadata.dat` (`StringLiteral [1519..1820]` Square Enix 디버그 수식 로그 원문)
- `artifacts/ff6-extracted/logic/il2cpp/disasm_ff6_core_annotated.asm` (`CalcExecuteFF6`, `CalcExecuteCorrection`, `BattleProgressATBFF6`)
- `artifacts/ff6-extracted/logic/scripts/script_editor/common_master.json` (`95`종 Monster AI VM 오퍼코드 정식 스펙)

---

## 1. 추가 데이터·에셋 추출 성과 (실측, 오류 `0`건)

| 항목 | 산출 경로 (`artifacts/ff6-extracted/`) | 수량 | 세부 내용 |
|---|---|---:|---|
| **Unity VFX 프리팹 JSON** | `assets/effects_prefabs/*.json` | **`781`개** | APK 내 전체 `ef_*` 번들(마법·필살검·필살기·청마법·기계·**27종 에스퍼 소환**) TypeTree 파싱 완료 (`11,789` ParticleSystem 이미터 + `193` SpriteRenderer) |
| **전투 VFX 통합 DB** | `data/compiled/battle_vfx_db.json` | **`690`종** | `battle_effect_asset.csv` 691개 중 690개 매핑(`99.86%`), `CAB-3011fe2a...` PathID → `Effects/Textures/*.png` (`1,015` 텍스처 + `542` 스프라이트) 1:1 해석 |
| **전투 엔진 통합 DB** | `data/compiled/battle_engine_db.json` | **`1,108 KB`** | 14인 플레이어블 캐릭터·`growth_curve`·91 무기(25% 추가마법 포함)·50 아이템·28 에스퍼·1,538 어빌리티·508 몬스터(속성 약점/반감/무효/흡수 & AI 매핑)·1,062 포메이션·58 배경·정확한 OST BGM 매핑(`bgm_asset.csv` `id=6→05 Battle`, `7→06 Victory`, `25→24 Decisive`, `54→48 Fierce`, `70→59e Dancing Mad`)·51건 한국어 AI 대사 |
| **웹 카탈로그 VFX 연동** | `data/compiled/skills_web_catalog.json` | **`534`스킬** | `vfx_name` / `vfx_pos_type` / `cond_ids` / `prog` 필드 추가 |

---

## 2. IL2CPP `global-metadata.dat` `[1519..1820]` 실측 수식 1:1 복원 (`ff6-formulas.js`)

Square Enix 바이너리 내 `CalcExecuteFF6.Log()` 문자열과 ARM64 명령어에서 직접 검증한 원작 공식을 [ff6-formulas.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-formulas.js)에 복원했다.

1. **물리 공격 (`CalcExecuteFF6.PhysicalExecution`)**:
   - **플레이어 기본식 (`[1658..1671]`)**: `vigor2 = min(255, str * 2)`, `ATK = weaponAtk + vigor2`, `base = weaponAtk + floor((Lv² × ATK / 256) × 1.5) % 65536`
   - **적 기본식 (`[1663, 1675]`)**: `enemyVigor = rand(56..63)`, `base = floor(Lv² × (atk × 4 + enemyVigor) / 256)`
   - **보정 순서**: 후열 공격(`/2`) → 겐지의 장갑(`×0.75`) / 개전의 증표(`×0.5`) / 거인의 장갑(`×1.25`) / 양손 건틀릿(`×2`) → 점프(`×1.5`, 창 `×2`) → 트랜스(`×2`, 알테마 웨폰 제외) / 버서크(`×1.5`) → 크리티컬(`×2`) → 난수(`224..255 / 256`) → 프로테스(`×170/256`) → 방어력 감쇄(`floor(dmg × (255 - def) / 256) + 1`) → 대상 후열/방어 커맨드(`/2`) → 백어택(`×1.5`) → 알테마 웨폰 HP 비율 / 배리언트 나이프 감소HP(`×1.2`) → 속성 내성 → 골렘 물리 방벽 → 상한 `9999`
   - **다이스/이카사마 다이스 (`[1529..1543]`)**: 필중·방어무시, 동일 눈(`ゾロ目`) 시 `2 × Lv × d^n`, 비동일 시 `2 × Lv × Πd`
2. **마법·회복 (`CalcExecuteFF6.MagicExecution` / `RecoveryExection`)**:
   - **기본식**: `power × 4 + floor(Lv × effMag × power / 32)` (적 시전 시 `effMag = floor(mag × 1.5)`)
   - **투명 필중 (`[1519]`)**: 대상이 `투명(Vanish)`이면 마법·상태이상 필중 (`対象が透明 かつ 魔法使用 のため必中`)
   - **보정**: 전체화(`/2`) → 이어링/히어로링(`1 + 0.25 × 장착수`) → 트랜스(`×2` 가해 / `/2` 피격) → 난수(`224..255 / 256`) → 마법 방어(`floor(dmg × (255 - mdef) / 256) + 1`) → 셸(`×170/256`) → 속성 내성(약점 `×2`, 반감 `/2`, 무효 `0`, 흡수 `×-1`) → 언데드 회복 반전
3. **상태이상 (`AddConditionExection`, `[1544..1556]`)**: `hitVal = floor((256 - meva × 2) × acc / 256)`, `rand(0..99) < hitVal`
4. **훔치기 (`StealExecution`, `[1781..1797]`)**: `prob = ((50 + lvA - lvB) / 99) × 100` (도적의 팔찌 `×2`), 성공 시 일반 `88%` / 레어 `12%`
5. **던지기 (`ThrowExecution`, `[1798..1802]`)**: `(weaponAtk × Lv) + rand`, 속성 내성 적용
6. **ATB · 영창 · 빈사 필살기 (`BattleProgressATBFF6`)**:
   - `ATB_TOTAL = 550`, 아군 계수 `21` / 적 계수 `12`, 인카운트별 초기 ATB(`normal 50~80%`, `preemptive 100/0%`, `back 0/100%`, `side 100/0%`, `pincer 20~50%/50~80%`)
   - `25.6s` 경과 + `HP ≤ 12.5%` + 일반 공격 시 메인 12인 고유 빈사 필살기(`228..239`) `1/16` 확률 발동

---

## 3. 모듈형 원작 전투 엔진 및 시뮬레이터 구성 (`games/forge-ff6/`)

| 파일 | 역할 |
|---|---|
| [ff6-formulas.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-formulas.js) | IL2CPP 1:1 복원 전투 수식·ATB·영창·상태이상·훔치기·던지기·특수기 엔진 (Browser + CommonJS 겸용) |
| [ff6-ai-vm.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-ai-vm.js) | `logic/scripts/monster_ai/sc_ai_*.json` 430종 몬스터 AI 바이트코드 실행 VM (`Act`, `LoopAct`, `FirstAttackAct`, `FinalAttackAct`, `CounterAct*`, `IsCheckHp`, `IsMyCondition`, `IsOnlyAlive`, `DamagedJump`, `ModeSet`/`ValueCalc` 등) |
| [ff6-vfx-player.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-vfx-player.js) | Unity `ef_ff6_*` ParticleSystem(이미터·버스트·그라데이션·사이즈 커브·UV 플립북·가산 블렌드·루마 알파) + 에스퍼 SpriteRenderer + 픽셀 데미지 숫자(`Battle_Common_DamageNumber_0..9.png` / `Miss_1.png`) + 상태이상 비주얼 오버레이(`Poison`/`Blind`/`Sleep`/`Confuse`/`Stop`/`Protect`/`Shell`/`Regen`/`Doom`/`Image`) + 무기 스윙 + 보스 적색 디졸브 렌더러 |
| [ff6-minigames.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/battle-engine/ff6-minigames.js) | FF6 고유 커맨드 3종 원작 미니게임: 카이엔 **필살검 1~8 실시간 차징 게이지**, 매슈 **필살기 8방향 커맨드 입력 패드**, 세쳐 **슬롯 3릴 회전 머신** |
| [battle-sim.js](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/skill-catalog/battle-sim.js) | 스킬 일람표 `⚔ 미리보기` 팝업(Unity VFX 업그레이드) + **풀 플레이 가능 원작 FF6 ATB 전투 시뮬레이터**(18종 대표 보스/희귀 프리셋 + 1,062 포메이션 검색 + 25종 보스 배틀 스크립트(`sc_b_*`) 오프닝 대사 + 14인 파티/91 무기/악세 편성 + WAIT/ACTIVE ATB + 풀 키보드 조작(`↑↓/Z/X/Tab/Shift`) + 28 에스퍼 소환 + 마봉검/리플렉/무기 추가마법 + 실시간 IL2CPP·AI VM 트레이스 콘솔) |
| [server.py](file:///d:/Github/GoDotProjects-worktrees/Forge-Games-FF6/games/forge-ff6/skill-catalog/server.py) | `/api/battle-db.json`, `/api/vfx/<name>.json`, `/api/ai/<script>.json`, `/battle-engine/*.js` 온디맨드 서빙 확장 |
