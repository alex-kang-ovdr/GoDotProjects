# 16. REA (`morluto/rea`) 네이티브 바이너리·셰이더·VFX·게임 로직 역공학 추출 및 복원 보고서 (`v1.11.0`)

## 1. 분석 도구 및 대상 바이너리
- **역공학 도구**: [morluto/rea](https://github.com/morluto/rea) (`rea-agents@7.0.0`, Node.js `v24.22.1` + `llvm-objdump`)
- **대상 설치 경로**: `C:\Program Files (x86)\Steam\steamapps\common\Don't Starve Together` (AppID `322330`, Build `26797476`)
- **대상 네이티브 바이너리**: `bin64/dontstarve_steam_x64.exe`
  - **SHA-256**: `0f2dd692cfa432245a2c1d96f4ba3573985992c59783105eaaf7d7c3a7280be8`
  - **크기 / 포맷**: `7,183,360` bytes / `PE32+ (amd64)`, ImageBase `0x140000000`
  - **`.pdata` x64 함수 언와인드 범위 (`inspect-pe-unwind-ranges`)**: 총 **`24,407`** 엔트리 (`14,381` primary + `10,026` chained, `0` unknown)
  - **임포트 DLL (`inspect-pe-imports`)**: 23개 DLL (`fmodex64.dll` 24함수, `fmod_event64.dll` 26함수, `steam_api64.dll` 14함수, `XINPUT1_3.dll` 5함수 등)

## 2. REA 실행 커맨드 및 Evidence 요약
```powershell
node rea.mjs inspect-desktop-application "<DST_DIR>" --json
node rea.mjs inspect-pe-imports "<DST_DIR>\bin64\dontstarve_steam_x64.exe" --json
node rea.mjs inspect-binary-hardening "<DST_DIR>\bin64\dontstarve_steam_x64.exe" --json
node rea.mjs inspect-pe-resources "<DST_DIR>\bin64\dontstarve_steam_x64.exe" --json
node rea.mjs inspect-pe-unwind-ranges "<DST_DIR>\bin64\dontstarve_steam_x64.exe" --limit 25 --json
node rea.mjs inspect-pe-load-config "<DST_DIR>\bin64\dontstarve_steam_x64.exe" --json
node rea.mjs inspect-byte-entropy "<DST_DIR>\bin64\dontstarve_steam_x64.exe" --json
node rea.mjs audit-release-exposure "<DST_DIR>\bin64\dontstarve_steam_x64.exe" --json
node rea.mjs inspect-with-objdump "<DST_DIR>\bin64\dontstarve_steam_x64.exe" --objdump llvm-objdump.exe --args "-h" --json
node rea.mjs inspect-artifact "<DST_DIR>\data\databundles\shaders.zip" --detail summary --json
node rea.mjs inspect-artifact "<DST_DIR>\data\databundles\scripts.zip" --detail summary --json
node rea.mjs inspect-native-exports "<DST_DIR>\bin64\fmodex64.dll" --json
```

## 3. PE `.rdata` 네이티브 C++ 엔진 바인딩 역공학 결과
REA 섹션 레이아웃(`.rdata`: `FileOff=0x004b9200`, `RawSize=0x000f0200`) 분석으로 추출한 Klei C++ 코어 서브시스템:
- **`PostProcessor` (`..\source\game\render\PostProcessor.cpp`)**: `SetColourCubeSamplerEffect`, `SetBloomSamplerParams`, `AddPostProcessEffect`, `AddUniformVariable`, `SetUniformVariable`, `SetOverlayTexture`, `SetOverlayColor0/1/2`, `SetOverlayLerp`, `UseColourCube`
- **`VFXEffect` & `EnvelopeManager`**: `AddColourEnvelope`, `AddVector2Envelope`, `AddFloatEnvelope`, `SetColourEnvelope`, `SetScaleEnvelope`, `SetDragCoefficient`, `SetAcceleration`, `SetRotationStatus`, `SetUVFrameSize`, `EnableBloomPass`
- **`GroundCreep` (`..\source\game\components\GroundCreep.cpp`)**: `GroundCreep`, `OnCreep`, `TriggerCreepSpawners`, `GetTriggeredCreepSpawners`, `creepactivate`, `shaders/creep.ksh`
- **`Physics`**: `SetCapsule`, `SetCylinder`, `SetSphere`, `SetMass`, `SetDamping`, `SetFriction`, `SetRestitution`, `SetCollisionGroup`, `SetCollisionMask`, `CollidesWith`, `SetMotorVel`
- **`Light`**: `SetRadius`, `SetFalloff`, `SetIntensity`, `SetColour`, `EnableClientModulation`, `SetColourCubeSamplerEffect`
- **`AnimState` & `SoundEmitter`**: 18종 애니메이션·침식·블룸·하운트 바인딩 + 36종 하드코딩 `.ksh` 셰이더 핸들 + FMOD 50개 임포트

## 4. Godot 4.7.2 복원 내역 (`v1.11.0`)
| 영역 | 원작 추출 출처 | 복원 산출물 / 코드 |
| --- | --- | --- |
| **데이터** | `dontstarve_steam_x64.exe`, `data/images/colour_cubes/*.tex` (19종 32×32×32 RGB8 KTEX) | `tools/extract_dst_rea.py`, `data/dst_rea_extracted.json`, `data/dst_rea_colourcubes.txt`, `assets/colour_cubes/*.png` (`identity_colourcube` 역변환 최대 오차 `0.0176`) |
| **셰이더 (10포트)** | `shaders/postprocess_colourcube.ksh`, `shaders/creep.ksh` | `scripts/dst_shaders.gd` (`postprocess_master` 실제 32×32×32 ColourCube 3D LUT 트라이리니어 보간 + 10번 셰이더 포트 `ground_creep`) |
| **연출·이펙트** | `scripts/camerashake.lua` (`Shank2/Ninja CameraShake.cpp`), `EnvelopeManager` (`torchfire`, `frostbreath`, `pollen`, `lunar_goop`, `miasma_spore`, `ember`, `shadow_wisp`), `ambientlighting.lua`, `Light` 프로필 | `scripts/dst_camera.gd` (`FULL/SIDE/VERTICAL` 셰이크), `scripts/dst_renderer.gd` (멀티 키프레임 RGBA+스케일+드래그 파티클·거미줄 크립 오버레이·동적 광원), `scripts/main.gd` (히트스톱 + 셰이크 소비) |
| **게임 로직** | `Physics:SetCapsule`, `GroundCreep.cpp`, `colourcube.lua` | `scripts/dst_world_sim.gd` (`resolve_capsule_collisions`, `is_on_ground_creep` 40% 둔화 및 웨버 면역 + 거미 경보, `get_active_colourcube_spec`, `push_camera_shake`, `get_rea_engine_state`) |
