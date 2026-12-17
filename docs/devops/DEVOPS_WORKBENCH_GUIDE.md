# PlayHub 워크벤치

최종 배포 도구와 실행 기준은 `PlayHub-Platform`이다. `PlayHub-DevOps`에서 도구를 개발하고 검증한 뒤 Platform에 통합한다. 게임 패키지는 `PlayHub-GameDeploy`에서 준비한다. 다른 워크트리의 서버 파일을 패치할 필요가 없다.

## 시작

Windows에서 Node.js 24를 준비하고 저장소 루트의 `Run_PlayHubWorkbench.cmd`를 실행한다.
런처는 `PLAYHUB_NODE24`, `artifacts/local-runtime/node24/node.exe`, PATH의 node 순으로 찾는다.
기본 실행은 백그라운드로 동작하며 이미 실행 중이면 같은 서버를 사용한다.
T3 Code 프로젝트 스크립트에는 Platform의 해당 파일 절대 경로와 `--attached`를 지정하고 비동기 실행과 미리보기 자동 열기를 켠다.

| 화면 | 로컬 주소 |
| --- | --- |
| 통합 화면 및 공통 설정 | http://127.0.0.1:18490/ |
| Godot 데모 | http://127.0.0.1:18490/godot |
| PlayHub 웹 및 Android 실행 | http://127.0.0.1:18495/ |
| 빌드·쿡·배포와 작업 이력 | http://127.0.0.1:18360/ |

탭을 선택하면 해당 서버가 시작된다. 배포 화면만 실행하려면 `tools\devops\Run_DevOps.bat workbench`를 사용한다.
데모와 엔진은 별도 설치 자산이다. 기본 폴더 배치가 다르면 `GODOT_WORKTREES_ROOT`, `GODOT_PROJECTS_ROOT`, `HUB_AOS_ROOT`로 위치를 지정한다.
공통 설정은 `tools/devops/launchpad/suite/settings.json`에 로컬로 저장한다.

## 게임만 배포

1. `artifacts/game-deploy/<게임 ID>/`에 `game.manifest.json`과 `Web/`을 준비한다.
2. 배포 탭의 게임만 배포 패널에서 패키지 버전과 현재 Google Dev 릴리스를 확인한다.
3. 스테이지 검증을 완료하고 같은 패키지의 릴리스 ID를 확인한 뒤 라이브로 전환한다. 이 버튼은 상단 Dry Run 설정과 무관하게 실제 Google Dev에 반영된다. gcloud 인증 및 배포 권한이 필요하다.
4. 하단 작업 큐·히스토리에서 개별 실행과 파이프라인을 확인한다. 게임 배포도 개별 작업으로 표시된다.

이력과 로그는 실행한 저장소의 `artifacts/daily-builds/workbench-state/`에 저장한다. 보관 한도는 작업 120건, 파이프라인 50건이다.
실행과 배포 권한이 있는 로컬 서버를 외부 터널에 연결하지 않는다.

## 검증

UI 원본을 수정하면 `node tools/devops/workbench/build-ui.mjs`로 대시보드를 갱신한다.

```bat
node tools/devops/workbench/build-ui.mjs --check
node --test tools/devops/tests/*.test.mjs hub/tests/contract.game-deploy.test.mjs
npm run gate
```
