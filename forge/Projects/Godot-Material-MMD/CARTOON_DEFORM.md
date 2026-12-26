# Cartoon Lab과 PlayForge Material Deform

공용 원본은 엔진 저장소의 Godot-Material-Deform 브랜치에 있는
`playforge/rendering/addons/playforge_material_deform`입니다.
데스크톱은 같은 상위 폴더의 워크트리를 정션으로 연결합니다.
웹 빌드는 해당 원본에서 필요한 파일을 스테이지에 복사합니다.

```powershell
./tools/link_deform_addon.ps1
./tools/build_cartoon_lab_web.ps1 -PublicOnly
```

다른 위치의 애드온이나 압축을 푼 Deform 패키지를 쓰는 경우 두 명령에
`-DeformAddon`으로 애드온 디렉터리를 지정하거나 `PLAYFORGE_MATERIAL_DEFORM_DIR`을 설정합니다.
`-OutputRoot`로 별도 출력 폴더를 선택하면 서버도 같은 경로를 `CARTOON_OUTPUT_ROOT`로 지정합니다.
공개 테스트에서는 서버에 `CARTOON_PUBLIC_ONLY=1`을 설정합니다.

* `cartoon_lab_cloth_tools.gd`가 Deform 바인더로 절단, 복구, 당김, 누르기, 젖음 상태를 전달합니다.
* `cartoon_deform.gdshaderinc`에서 본체와 외곽선의 절단 경계를 함께 계산합니다. 배열 크기, 노이즈와 선분 투영은 공용 모듈을 따릅니다.
* 카툰 전용 반경과 감쇠, 원통형 투영, 수분 마스크는 이 프로젝트에서 조정합니다. 불투명 재질은 절단을 적용하지 않고 알파 데칼은 변형 대상에서 제외합니다.
