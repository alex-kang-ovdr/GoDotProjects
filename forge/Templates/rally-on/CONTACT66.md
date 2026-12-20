# Rally On · Contact66

Godot 4.7.2에서 이 폴더의 project.godot를 열고 F5로 단식 경기를 시작한다. 프로젝트 → 도구 → MotionStudio Tennis에서 경기 또는 GrayChan, Kano, ODA의 모션 미리보기를 선택할 수 있다. 미리보기는 같은 저장소의 forge/Projects/Godot-MotionStudio를 별도 실행한다.

- 서브 준비 중 1 / 2 / 3으로 GrayChan / Kano / ODA를 선택한다. 상대와 같은 캐릭터를 선택하면 두 선수가 교대한다.
- Space를 누르고 있다가 놓으면 타격한다. 60Hz 기준 36틱이 목표 타이밍이다. 방향키 또는 드래그로 조준한다. Shift는 슬라이스, Ctrl은 로브다. 특수 샷은 SP 25를 사용한다.
- M으로 자동 이동을 전환하고 WASD로 움직인다. T는 자동 타격, H는 최근 6초 리플레이, Esc는 리플레이 복귀, P는 일시 정지, R은 재시작이다.
- 체력은 연두색, SP는 하늘색 막대다. 발리·하프발리·다이빙·스매시는 공의 궤적과 도달 가능 거리에 따라 선택된다.

## 재구성

원본은 sandbox-game 0a4b0bb4의 MotionGraphs와 Lua, 라켓이 포함된 Contact66이다. 프로젝트 루트에서 다음 순서로 실행한다. Windows 네이티브 확장 빌드는 README.md를 참조한다. godot는 Godot 4.7.2 실행 파일을 가리킨다.

~~~powershell
py -3 tools/import_contact.py <RallyOn 압축 해제 폴더> <Contact66 압축 해제 폴더>
godot --headless --path . --script res://tools/export_studio.gd
godot --headless --editor --path . --quit
godot --headless --path . --script res://tests/contact66.gd
godot --headless --path . --script res://tests/rally_on_verify.gd
~~~

Maps/Contact66.json은 캐릭터별 상태, 이벤트, 전환 시간을 담는다. .local-assets/Contact66의 모델과 동작 데이터, 변환한 프리뷰 JSON 및 Windows DLL은 로컬 전용이다. 원본 데이터가 없는 체크아웃은 기존 RallyPlayer로 실행된다. 테스트 중 rally_on_verify는 네이티브 DLL이 필요하다.

경기는 기존 Godot 코트에서 Contact66의 15관절 메시와 라켓을 재생한다. 프리뷰는 SK_PC_ODA v1 형식의 관절 미리보기이며 루트를 추가해 16개 본을 사용한다. 원본 UE 맵과 네트워크 대전은 포함하지 않는다.

## TEN 실시간 EzCloth

Windows x64의 기본 대진은 TEN_02와 TEN_03이다. 준비 중 4 또는 5로 선택한다. 기존 세 캐릭터는 1~3에 유지한다. TEN 데이터와 확장이 없으면 기존 캐릭터로 시작한다.

Godot-MotionStudio-EzCloth의 dab5563a17 기준 TEN 솔버와 물리 메시를 사용한다. GrayChan의 66개 클립을 각 TEN 리그의 17개 관절에 맞추고 오른손에 라켓을 연결한다. 몸은 GPU 스키닝으로 표시하고, 헤어와 치마는 현재 관절과 코트 이동에 맞춰 60Hz로 계산한다. 프리뷰의 기존 3종 클립 목록은 그대로 유지한다. TEN은 경기에서 확인한다.

재구성 시 EzCloth 스튜디오의 C++ 원본과 local/ten_0*.json, 일치하는 Phase M 모델 및 텍스처가 필요하다. 게임과 에디터를 닫은 후 프로젝트 루트에서 실행한다. import_ten.py는 복사한 런타임에 실시간 자세 입력을 추가하고 원본 데모 녹화 입력을 제외한다. 생성한 모델, 텍스처 및 DLL은 Git에 포함되지 않는다.

~~~powershell
$studio = 'D:/Github/GoDotProjects-worktrees/ezCloth/forge/Projects/Godot-MotionStudio'
$source = 'D:/Github/output/MotionStudio/incoming/TEN-Havok-Bench/FemaleCharacterStudio'
py -3 tools/build_ten.py $studio D:/Github/output/MotionStudio/incoming/cloth --emsdk D:/SDK/emsdk
py -3 tools/import_ten.py $studio
py -3 tools/ten_materials.py $source "$studio/local"
godot --headless --editor --path . --quit
godot --headless --path . --script res://tests/ten_rally.gd
~~~

## Godot Web

Windows에서 모델 변환 후 프로젝트 루트에서 아래 명령으로 웹 실행본을 만든다. 출력은 프로젝트 바깥의 전용 폴더를 사용한다.

~~~powershell
$godot = 'D:/Github/GoDot-Engine/Godot_v4.7.2-stable_win64_console.exe'
$out = 'D:/Github/output/MotionStudio/incoming/tennis/Web'
py -3 tools/build_web.py $godot $out
py -3 "$out/serve.py"
~~~

http://127.0.0.1:8741/ 에서 실행한다. WebGL 2, WebAssembly SIMD 및 Godot 4.7.2의 web_dlink_nothreads_release.zip 템플릿이 필요하다. 재실행은 출력 폴더의 Start.cmd를 사용한다.

- 치트 탭에서 선수, 자동 이동·타격, 재생 속도, 점수, 서브, 드릴, 하이라이트를 제어한다.
- 디버그 탭에서 실시간 선수 상태와 공 위치, 카메라, 궤적, 규칙 테스트, BallSimulator WebAssembly의 두 마찰 모델을 확인한다.
- 프로파일 탭에서 FPS, 프레임 시간, 드로우 콜, 프리미티브, 의상 활성 상태와 최근 15초의 그래프를 확인한다. 프레임 시간은 게임 속도 배율을 제거한 렌더링 간격의 지수 이동 평균이다.

## EzCloth 구현과 검증

TEN의 물리 계산 정본은 Godot-MotionStudio-EzCloth 작업트리의 forge/Projects/Godot-MotionStudio/addons/motion_studio_ezcloth/native 디렉터리다. ten_solver.hpp와 ten_profile.hpp를 포함한 같은 소스에서 ezcloth_sheet.dll과 ezcloth_sheet.wasm을 빌드한다. 두 환경 모두 ten_cloth.gd에서 EzClothTen을 생성한다. 브라우저의 프로파일 탭에 C++ / WASM이 표시된다.

tools/build_ten.py는 원본 build.py에 지정한 godot-cpp 커밋, 소스 ZIP과 Phase P 패치를 사용한다. Windows x64와 wasm32는 생성 헤더의 포인터 크기가 다르므로 각각 별도 폴더에서 빌드한다. Visual Studio C++ 도구, SCons, 활성화한 Emscripten SDK가 필요하다. 웹 빌드는 SIMD128을 사용한다. 빌드 결과는 addons/motion_studio_ezcloth/bin/build.json에 SHA-256으로 기록하며 tools/build_web.py가 두 산출물의 일치 여부를 검사한다.

실행 중인 로컬 웹 서버와 Chrome, Python Playwright가 있으면 다음 명령으로 양쪽 결과를 비교한다. 임시 웹 테스트 팩으로 각 캐릭터의 서브·오른쪽 다이빙·포핸드를 60프레임씩 실행한다. 헤어·치마 네 부위의 물리 정점 위치를 비교하며 최대 차이가 0.1mm를 넘으면 실패한다. 이 기준은 해당 회귀 테스트에만 적용한다.

~~~powershell
py -3 tools/check_ten_parity.py $godot http://127.0.0.1:8741/
~~~
