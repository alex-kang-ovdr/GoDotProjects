# ReleaseGate · JavaScript / Forge / APK 출시 검수

기본 정책 기준일 2026-12-11 · Billing 정책 확인일 2026-12-12 · 규칙 버전 2026.12.12-1 · TC 136개

## AI가 빠르게 호출하기 · Agent API 1.1.0

[빠른 시작](AGENT-QUICKSTART.md)의 CLI와 MCP를 사용하세요. CLI는 `releasegate/` 폴더의 `node releasegate.mjs --help`로 시작하며 Node.js 20+ 외에 실행 의존성이 없습니다. 기본 stdout은 요약 JSON, 자세한 결과는 `--full`, 명시한 `--reports-dir`에는 자동화 TC와 AI 리포트가 따로 생성됩니다. 기존 `runner.mjs`도 유지합니다.

호스팅 MCP는 ReleaseGate 사이트의 플러그인을 통해 프로필 생성, TC 조회, 규격 검수, AI 요청 생성, AI/CI 증거 반영, 이미지 바이트 구조 검사를 제공합니다. 프로필·증거·응답은 서버에 저장하지 않으며 브라우저 작업 공간에 자동 접근하지 않습니다. 모델은 연결된 에이전트에서 실행됩니다.

실제 APK·ZIP은 로컬 CLI나 `node mcp-server.mjs --root /absolute/review-directory`를 사용하세요. `--root`를 지정한 로컬 MCP에만 파일 분석 도구가 추가되며, 해당 폴더 밖의 파일과 외부 심볼릭 링크는 읽지 않습니다. 앱 코드·기기 실행을 포함하지 않습니다. 이미지 API의 처리 한도는 4 MiB이며 PNG/JPEG 구조·해시 검사만 수행합니다. 픽셀 디코딩과 시각 검수는 별도 증거가 필요합니다. 프로필에 저장된 이미지 측정값만으로 새 이미지 검수를 통과시키지 않습니다.

## 웹에서 사용하기

1. **파일 · APK 시험**을 열고 MyTubeplayer / JavaScript 앱 / Forge 게임 / Android APK 프리셋을 선택합니다.
2. 실제 출시 파일을 선택합니다. APK 또는 ZIP은 128 MB 이하입니다.
3. 파일 분석 결과의 해시·범위·수정 필요 항목을 읽습니다.
4. **현재 빌드에 연결**을 누릅니다. APK의 versionName/versionCode는 빈 프로필에 반영하며, 기존 입력과 다르면 연결을 거부합니다. 웹/Forge 번들은 실제 버전과 빌드 식별자를 먼저 입력합니다.
5. Android 서명/기기 검사를 진행하려면 파일 분석 JSON과 현재 프로필을 내려받습니다. 로컬 도구로 생성한 증거 JSON을 **실행 증거 가져오기**에서 연결합니다.

파일 분석은 브라우저에서 수행합니다. 외부 모델·스토어 콘솔·폰은 웹사이트에 자동 연결되지 않습니다. 데이터는 이 브라우저에 저장되며 기기 간 자동 공유되지 않습니다.

## 자동화 키트

Node.js 20+가 필요합니다. 별도 npm 패키지는 필요하지 않습니다. 아래 명령은 키트의 releasegate/ 디렉터리에서 실행합니다.

### 실제 APK를 분석하고 프로필에 연결

```bash
node runner.mjs --profile mytubeplayer-profile.json --artifact MyTubeplayer.apk --artifact-kind apk --profile-out mytube-bound.json --analysis-out apk-analysis.json --out release-report.json --reports-dir reports --junit release-report.xml
```

첫 결과는 필수 증거 미확보로 종료 코드 1이 정상일 수 있습니다. 보고서·프로필은 생성됩니다. APK의 패키지 ID와 프로필 ID는 별개입니다. APK 버전/빌드를 직접 입력할 때는 versionName/versionCode와 정확히 맞춰야 합니다.

### JavaScript·Forge 파일만 분석

```bash
node artifact-runner.mjs --input web-release.zip --kind javascript --out web-analysis.json
node artifact-runner.mjs --input forge-export.zip --kind forge --out forge-analysis.json
```

프로필과 함께 평가하려면 runner.mjs에 --artifact와 해당 --artifact-kind를 사용합니다. 웹/Forge 소스에는 명시한 출시 버전·빌드가 필요합니다. 파일명이나 package.json만으로 출시 빌드를 추정하지 않습니다.

### Android 서명·패키징 검사

Android SDK Build Tools의 apksigner와 zipalign이 설치되어 있어야 합니다. PATH 또는 ANDROID_HOME / ANDROID_SDK_ROOT를 사용합니다.

```bash
node android-check.mjs --apk MyTubeplayer.apk --profile mytube-bound.json --analysis apk-analysis.json --out review-run/android-evidence.json
```

이 명령은 기본적으로 APK 읽기·서명 검증·ZIP 정렬 확인만 수행합니다. 실제 APK 해시가 분석 결과와 다른 경우 실행을 중단합니다. 도구가 없으면 미실행으로 기록하며 해당 TC 통과 증거를 만들지 않습니다.

### 선택한 시험 기기에 설치·첫 실행

```bash
node android-check.mjs --apk MyTubeplayer.apk --profile mytube-bound.json --analysis apk-analysis.json --serial DEVICE_SERIAL --install-and-launch --out review-run/android-evidence.json
```

두 옵션 --serial, --install-and-launch를 함께 지정해야 기기를 사용합니다. adb install -r, 설치 버전 확인, 런처 Activity 시작, 프로세스·설치 버전 재확인을 수행합니다. APK-005는 이 범위만 검증합니다. 게임 플레이·YouTube 재생·결제·권한·지속 안정성은 별도 TC입니다. 사용자 데이터가 있는 앱을 임의 삭제하지 않습니다.

### 실행 증거를 출시 게이트에 반영

```bash
node runner.mjs --profile mytube-bound.json --evidence review-run/android-evidence.json --out release-report.json --reports-dir reports --junit release-report.xml
```

## 판정과 증거

| 실행 도구 | 종료 0 | 종료 1 | 종료 2 |
| --- | --- | --- | --- |
| artifact-runner.mjs | 제한된 정적 분석에서 실패 없음; 런타임은 pending | 확인된 정적 실패 | 입력·도구 오류 |
| android-check.mjs | 요청한 로컬 검증만 통과; 전체 게이트는 pending | 실패 또는 미검증 | 입력·빌드 불일치 |
| runner.mjs | 필수 TC의 제공된 증거 확인 완료 | 필수 TC 실패 또는 미검증 | 입력·도구 오류 |

어느 도구의 성공도 스토어 승인을 뜻하지 않습니다. 증거 JSON은 schemaVersion:1, appId, version, build, artifactSha256, checks[]를 사용합니다. 실제 실행만 method:ci, AI 분석은 method:ai로 기록합니다. AI만의 pass는 review가 됩니다. 버전이 같아도 파일 해시가 바뀌면 기존 실행·수동 증거를 재사용하지 않습니다.

정적 분석의 pass는 제목에 명시한 좁은 사실을 뜻합니다. 전체 기능·안전성 검사가 아닙니다. 64비트 ELF 정렬 불충족처럼 확인된 반례는 관련 제품 TC를 실패로 만들지만, 정렬 성공만으로 16 KB 전체 호환성을 통과시키지는 않습니다.

## 범위

- JavaScript: package.json, 스크립트/의존성 이름, 출시 진입점 후보, 브리지·결제·미디어 문자열 후보. 스크립트 실행은 포함하지 않습니다.
- Forge: project.godot/export_presets.cfg, 실제 Lua/GDScript/PCK/WASM 구성. 사용자 프로젝트의 게임 언어는 유지합니다.
- APK: 바이너리 Manifest, package/version/SDK, 권한, debuggable, exported, ABI, ELF LOAD·RELRO 관측, 해시.
- 로컬 Android: 실제 apksigner 검증, zipalign 확인, 선택 기기 설치/런처 시작. 인증서 소유·AAB/소스 대응은 별도 APK-007입니다.
- YouTube: API/embed 사용이 확인되면 MEDIA-001~006을 적용합니다. Referer/오류153, 플레이어 표시, 백그라운드 재생, 다운로드/광고/시청 조건, 권리·독립 가치, 약관/개인정보를 확인합니다.

AAB·IPA 직접 분석, DEX 역컴파일, PCK/WASM 내부 실행은 지원하지 않습니다. ZIP64·암호화 ZIP·경로 충돌·CRC 오류는 입력 문제로 거부합니다. 입력 최대128 MiB, 선언 확장512 MiB, 실제 검사64 MiB, 텍스트500개/2 MiB씩, 네이티브80개/32 MiB씩으로 제한하며 생략 범위를 기록합니다.

## AI 검수와 자동화 TC 리포트 분리

웹의 **검수 리포트** 메뉴에서 **자동화 TC / AI 검수 / 검토자 확인**을 각각 확인합니다. 각 보고서는 JSON·CSV·Markdown·인쇄/PDF로 따로 내보낼 수 있습니다. 기존 종합 리포트도 검수 방식별 섹션을 보존합니다.

자동화는 입력값·정적 파일·실행 증거의 실제 범위와 실행/미실행을 표시합니다. AI는 코드·정책 해석과 추가 확인 사항을 기록하며 자동화의 실행·통과 수에 포함되지 않습니다. AI 기록이 없으면 미검수로 표시합니다. 같은 TC의 AI와 CI 증거를 함께 보관하고, 사람의 확인은 별도로 저장합니다.

```bash
node runner.mjs --profile bound-profile.json --evidence automated-evidence.json --ai-evidence ai-evidence.json --out release-report.json --reports-dir reports --junit automated-tc.xml
```

`reports/ai-review.json`, `reports/ai-review.md`, `reports/automated-tc.json`, `reports/automated-tc.md`가 생성됩니다. JUnit에는 자동화 TC만 포함됩니다. `--ai-out`, `--tc-out`으로 개별 JSON 경로를 지정할 수도 있습니다.

증거의 `declaredScope`에 실제 검사 범위를 기록하세요. `platforms: [android]`라도 모의 DOM의 JavaScript 함수 시험이면 `isolated-javascript-unit`이며 실기기 시험이 아닙니다. 실행했지만 결론이 불충분하면 `review / executionState: executed`, 미실행이면 `review / not-run`으로 기록합니다.

앱별 추가 TC를 담은 프로필은 `reviewCases` 배열을 함께 가져올 수 있습니다. CLI에서는 동일한 TC 파일을 `--custom-cases`로 지정합니다. APK와 소스 ZIP 버전이 다르면 과거 소스 분석을 현재 APK에 연결하지 않습니다.

## AI 검수 스킬과 CI

설치된 **PlayHub 출시 AI 검수** 스킬 또는 웹의 AI 요청 복사를 사용합니다. 현재 앱 소스·출시 파일·공식 정책을 확인하고 실제 실행 가능한 검사와 미실행 항목을 분리합니다. UI 시안과 도구 자체의 합성 시험을 실제 앱 검수 결과로 쓰지 않습니다.

github-workflow/releasegate.yml은 연결용 예시입니다. 해당 저장소의 빌드·기기 시험·증거 생성 단계를 연결한 후 사용하세요. 예시 YAML 자체는 기기 시험을 실행하지 않습니다.

## 공식 근거

각 TC에 공식 링크·조건·재현 절차·기대 결과·수정 가이드를 포함합니다. 검수 시점의 정책을 다시 확인하세요.

- Android target API: https://support.google.com/googleplay/android-developer/answer/11926878?hl=en
- 16 KB: https://developer.android.com/guide/practices/page-sizes
- APK signing: https://developer.android.com/tools/apksigner
- WebView bridge: https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges
- Godot export: https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_android.html
- YouTube policies: https://developers.google.com/youtube/terms/developer-policies
- YouTube minimum functionality: https://developers.google.com/youtube/terms/required-minimum-functionality
- Apple review: https://developer.apple.com/app-store/review/guidelines/


## 스토어 출시 자료

**스토어 출시 자료**에서 App Store / Google Play를 선택하고 언어별 소개 문구, 연락 URL, 지원 기기, 카테고리, 아이콘·대표 이미지·스크린샷을 입력합니다. 필수·선택·추천 조건을 구분하며 글자 수, 실제 이미지 파일 크기/형식/픽셀/alpha/장수를 검사합니다. 원본 검사에는 SHA-256과 브라우저 픽셀 디코딩 결과가 함께 저장됩니다.

추가된 39개 TC는 자동 규격 30개와 별도 증거 9개입니다. 자동화 TC 리포트에는 규격·입력값 검사, AI 리포트에는 실제 이미지와 문구에 대한 분석이 들어갑니다. 브라우저는 AI 모델을 호출하지 않습니다. **자료 패키지**를 내려받아 PlayHub 출시 AI 검수 스킬에 전달하고 **AI 결과 가져오기**로 분석을 연결하세요. 패키지는 원본 이미지, 프로필, 해시 manifest, AI 요청·증거 템플릿, 자동화 TC 리포트를 포함합니다.

문구·이미지·순서·화면 설명·출시 국가·지원 폼팩터가 바뀌면 이전 AI/CI/검토자 증거는 재검토 대상입니다. JSON만 다른 브라우저에 가져오면 이미지 원본이 없으므로 **원본 다시 연결**로 같은 파일을 선택하세요. 이 도구는 원본이 없는 패키지를 완성된 것으로 내보내지 않습니다. 원본은 브라우저에 저장되며 서버·다른 기기와 자동 동기화하지 않습니다.

웹 처리 한도는 파일당 20 MB, 프로젝트당 200 MB입니다. 스토어 공식 파일 한도와 다르며 화면에 각각 안내합니다. 기본 지원은 iPhone/iPad와 Android 휴대전화/태블릿입니다. Apple App Preview 영상 업로드/인코딩, 스토어 콘솔 제출, 심사 승인은 수행하지 않습니다. Google 미리보기 영상은 URL 형식과 후속 확인 TC로 처리합니다.

Google의 일반 이미지 안내는 기기 합계 2장 이상, 앱 설정 안내는 전화 스크린샷 2~8장으로 기재되어 있습니다. 전화 지원 앱에서 합계 2장을 충족해도 전화 이미지가 2장 미만이면 콘솔 확인 대상으로 남깁니다. 미지원으로 지정한 기기의 이미지는 수량·기기별 규격 판정에서 제외합니다.

예시 CLI:

```bash
node runner.mjs --profile profile.json --ai-evidence ai-evidence.json --out release-report.json --reports-dir reports
```

listing 증거 JSON은 기존 appId/version/build/artifactSha256에 더해 패키지의 **listingSnapshot**을 그대로 포함해야 합니다. 자동 규격 TC를 AI 증거로 덮어쓸 수 없습니다.


## 실패·보류 판정 계약

각 TC에는 `decisionCriteria.pass/fail/hold/evidenceRequired/notApplicable`가 있습니다. 각 결과 행은 저장 호환 상태 `pass/fail/review/na`와 함께 `decisionStatus: pass/fail/hold/not_applicable`, `reasonCode`, `reasonCategory`, `holdRelease`, `nextAction`을 반환합니다.

- 실패: 현재 적용 대상의 확인된 반례 또는 명백한 기준 미달.
- 보류: 입력·적용 범위·원본·환경·실행·정책·증거가 부족하거나 만료됨.
- 도구 오류: 도구 실행 실패를 보존하고 앱은 보류합니다. CLI exit 2는 앱 정책 위반 확정이 아닙니다.
- AI 실패: `failureEvidence: {basis: source-proof|runtime-log|policy-document, expected, observed, reference}`가 필요합니다. 구조가 없는 실패 의견은 보류되며 자동화 실행으로 집계하지 않습니다.
- CI 범위: `executionKind`를 static-artifact/syntax/isolated-function/device/console/network 중 실제 범위로 명시하세요. APK-005·RUN-001·ENGINE-004·FORGE-004는 device 실행 범위가 필요하며 구문 검사로 통과하지 않습니다.

`--scope app|listing|all`은 화면·JSON·Markdown·CSV·JUnit에 같은 TC 집합을 적용합니다. `gate`는 선택 범위, `overallGate`는 전체 제출 범위이며 CLI 종료 코드는 전체 제출 게이트를 따릅니다. `evaluated`는 입력을 포함한 평가 수, `inputValidation`은 입력 규칙 수, `executed`는 실제 파일/CI 검사 수입니다. `executionKinds.device`를 확인해야 기기 시험 수를 알 수 있습니다.

Android adapter는 APK-002(서명), APK-008(ZIP 정렬), APK-005(선택 기기 설치/시작)의 미실행을 `review/not-run`으로 명시합니다. 도구가 없으면 ENV_TOOL_MISSING, 기기를 지정하지 않았으면 NOT_REQUESTED이며 실행 수는 0입니다. APK-008 통과는 APK-004 전체16KB호환 통과가 아닙니다.

BUILD-005는 artifacts.releaseContract의 intent(production/test/unknown), packageId, versionName, versionCode를 비교합니다. 승인값 미제공은 보류, 명시한 production 승인값과 실제 APK 불일치는 실패입니다.

PAY-005는 artifacts.billing의 applicability/applicabilityRef, 실제 version/detectedBy/evidenceRef/artifactSha256, submissionDate/policyVerifiedAt를 요구합니다. 적용값은 applies/not-applicable/unknown이며 승인 연장은 extensionApproved/extensionEvidenceRef로 기록합니다. DEX 설명 문자열을 SDK 버전 증거로 사용하지 마세요.
