# SoulWorker-ToonStudio (Godot 4.7.2 MotionStudio-Based NPR Viewer)

Havok Vision Engine(`SoulWorker`) 에셋을 좌표·법선·쿼터니언·셰이더·파티클·컷씬까지 무결성 손실 없이 Godot 4.7.2로 포팅하고 실시간으로 튜닝하는 뷰어 프로젝트입니다.

## 빠른 실행

```powershell
# 1) 원본 Vision 에셋 일괄 포팅 (.model/.anim/FX XML/ShaderSets/DDS)
D:\Github\GoDotProjects\artifacts\local-runtime\node24\node.exe tools\vision-port.mjs

# 2) Godot 4.7.2 MotionStudio 기반 NPR 뷰어 실행
D:\Github\GoDot-Engine\Godot_v4.7.2-stable_win64.exe --path .

# 3) E:\HavokSDK\Vision-2014.2 네이티브 뷰어 / vDumpStream / Godot 자동 브리지
D:\Github\GoDotProjects\artifacts\local-runtime\node24\node.exe tools\vision-bridge.mjs --probe
D:\Github\GoDotProjects\artifacts\local-runtime\node24\node.exe tools\vision-bridge.mjs --dump-stream "h:\내 드라이브\SoulWorker\Camera\PC_A_CAM.model"
D:\Github\GoDotProjects\artifacts\local-runtime\node24\node.exe tools\vision-bridge.mjs --launch-godot --asset "h:\내 드라이브\SoulWorker\Camera\PC_A_CAM.model"
D:\Github\GoDotProjects\artifacts\local-runtime\node24\node.exe tools\vision-bridge.mjs --launch-vision --viewer vModelViewer
D:\Github\GoDotProjects\artifacts\local-runtime\node24\node.exe tools\vision-bridge.mjs --launch-vision --viewer vForge
D:\Github\GoDotProjects\artifacts\local-runtime\node24\node.exe tools\vision-bridge.mjs --launch-vision --viewer hat

# 4) 헤드리스 포팅 무결성 검증
D:\Github\GoDot-Engine\Godot_v4.7.2-stable_win64_console.exe --headless --path . --script res://tests/smoke_porting.gd
```

## 4개 실시간 튜닝 탭

- **모션**: `PC_A`~`PC_F` 캐릭터 · 클립 5종 · 재생 속도 · 조명 방위/고도 · 스켈레톤 오버레이 · 변환된 `.swanim.json` 확인 · `Skeleton3D` 자동 바인딩
- **파티클**: `effect01.xml` + Vision 2014.2 SDK 템플릿 5종(`Fireball`, `ExplosionRingwave`, `ElectricPlasma`, `MagicHeal`, `FlameTrail`) → `GPUParticles3D` + SoulWorker `FXs/PC_A~E.xml` 본 부착 스킬 FX 타임라인 · 방출량/크기/속도/중력/시간 배율 · Additive/Alpha 블렌드 · 컬러 틴트 · Burst 재생
- **컷씬**: 실제 `PC_A_CAM.anim` 원본 트랙(`B_Skill_Gist_02_Cam`, `B_Skill_Rain`) + 디렉터 연출 3종 · FOV 오버라이드 · 레터박스 · 쉐이크 · 히트스톱 슬로모션
- **재질·NPR**: 5개 독립 슬롯(`face`/`hair`/`body`/`costume`/`weapon`) · `ShaderSets.xml` 27종 프리셋 · Toon LUT · `Inflate` 외곽선 · `ShadowColor` · `WrappedBias` · `DiffuseHue` · `Rim` · `Specular` · 무기 이중 플로우 글로우 · 피격 히트 플래시

## Vision 2014.2 SDK 검증 항목

- `Base/Graphics/Shader/VShaderDefines.hpp`: `VERTEXDESC_FORMAT_MASK` / `VERTEXDESC_OFFSET_MASK` 전체 포맷 디코더
- `Base/Graphics/Shader/vShaderConstants.hpp`: `VIS_TransparencyType` 정확한 블렌드 매핑 (`4 = ALPHATEST`)
- `Engine/Animation/VisApiSkeletalBone.hpp`: `SKEL` 청크 `invBind` → `local` 직렬화 순서 교정 및 `THGW` 가변 본 스키닝(`u16 boneIdx + u16 weight/65535`) → glTF 2.0 `JOINTS_0`/`WEIGHTS_0`/`inverseBindMatrices`
