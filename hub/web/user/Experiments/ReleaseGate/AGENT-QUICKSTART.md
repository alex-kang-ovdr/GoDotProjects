# ReleaseGate · AI용 CLI / MCP 빠른 시작

웹과 같은 검수 엔진을 사용합니다. CLI는 Node.js 20 이상에서 추가 패키지 설치 없이 실행됩니다. 자동화 키트를 풀고 `releasegate/`에서 실행하세요. 자동화 TC와 AI 검수는 별도 보고서로 유지됩니다.

## 1. APK를 바로 검수

```bash
node releasegate.mjs init --preset mytubeplayer --id mytubeplayer --out profile.json
node releasegate.mjs review --profile profile.json --artifact MyTubePlayer.apk --kind apk --profile-out bound-profile.json --reports-dir review-run
```

APK의 실제 SHA-256, package ID, versionName/versionCode를 읽고 프로필에 연결합니다. 프로필에 버전·빌드가 이미 있다면 APK와 일치해야 합니다. 소스·웹·Forge ZIP은 `init --version ... --build ...`로 실제 출시 식별자를 먼저 지정하고 `--kind javascript` 또는 `--kind forge`를 사용합니다.

`review-run/`에 다음 파일이 생성됩니다.

- `release-report.json`: 종합 보고서
- `automated-tc.json`, `automated-tc.md`: 자동화 TC 보고서
- `ai-review.json`, `ai-review.md`: AI 의견 보고서
- `automated-tc.xml`: 자동화 TC만 포함한 JUnit

기기 시험 등 필수 증거가 없으면 보고서를 생성하고 **종료 코드 1**을 반환합니다. 명령 실패와 구분하세요. 실제 기기 설치·실행은 기존 `android-check.mjs`의 명시적 옵션으로 별도 수행합니다.

## 2. AI가 필요한 검토만 찾고 결과 반영

```bash
node releasegate.mjs cases --platform android --scope listing --limit 10
node releasegate.mjs ai-template --profile bound-profile.json --scope listing --out ai-request.json
```

`ai-request.json`의 검수 지시·TC·원본 참조를 읽고, 실제 이미지·소스와 최신 공식 정책을 확인하세요. `evidenceTemplate`의 정확한 앱/빌드/해시/`listingSnapshot`을 유지하여 AI 결과 JSON을 만듭니다. 분석 결과는 `method: "ai"`로 작성합니다. 실제 시험을 하지 않은 항목을 CI로 기록하지 마세요.

`ai-template --out`은 전체 요청을 파일에 저장하고 stdout에는 경로·TC 수·이미지 수·빌드 연결 여부만 요약해 반환합니다. 전체 요청을 stdout으로도 받으려면 `--full`을 추가하세요. `--out`을 생략하면 전체 요청을 stdout으로 반환합니다.

```bash
node releasegate.mjs apply-evidence --profile bound-profile.json --evidence ai-evidence.json --channel ai --out reviewed-profile.json
node releasegate.mjs review --profile reviewed-profile.json --reports-dir review-run-after-ai
```

스토어 문구·이미지 정보는 웹에서 내보낸 프로필의 `storeListing`으로 전달할 수 있습니다. 원본 파일이 없는 이미지 측정값은 API에서 새로 검증한 것으로 간주하지 않습니다. `inspect-image --input FILE`은 실제 파일 구조·해시를 읽지만 픽셀 디코딩이나 시각 분석을 수행하지 않습니다. AI가 이미지 내용을 검토하려면 원본을 직접 열어야 합니다.

## 3. AI 도구 호출

CLI 출력은 기본 JSON이며 진단 메시지는 stderr입니다. `review`는 기본적으로 요약과 필요한 확인 항목만 반환합니다. `--full`이면 전체 보고서가 포함됩니다.

```bash
node releasegate.mjs tools
node releasegate.mjs tools --full
node releasegate.mjs call releasegate_review --input request.json
```

`request.json`에는 해당 MCP 도구와 같은 인수 객체를 넣습니다. `call`에서 `--input`을 생략하거나 `--input -`를 사용하면 stdin으로 JSON을 받습니다. HTTP 도구에는 로컬 파일 경로를 전달하지 마세요. APK 원본은 로컬 CLI 또는 아래 로컬 MCP에서 읽습니다.

## 4. MCP 연결

ChatGPT에서는 연결된 **ReleaseGate 플러그인**의 도구를 바로 사용합니다. 별도의 OAuth 주소 입력이나 `codex mcp add` 설정은 필요하지 않습니다. 아래 설정은 로컬 출시 파일을 읽는 별도의 stdio MCP 클라이언트를 사용할 때만 적용합니다.

stdio MCP 클라이언트 설정 예시입니다. 경로 두 곳을 실제 절대 경로로 바꾸세요.

```json
{
  "mcpServers": {
    "releasegate": {
      "command": "node",
      "args": [
        "/absolute/releasegate/mcp-server.mjs",
        "--root",
        "/absolute/app-release"
      ]
    }
  }
}
```

MCP는 같은 검수·TC 조회·AI 증거 준비/반영 도구를 노출합니다. 로컬 APK 분석은 명시한 `--root` 내부 파일만 읽습니다. 연결된 ReleaseGate 웹 MCP에서는 로컬 디스크와 브라우저 저장소에 접근하지 않으므로 프로필 JSON이나 이미 생성한 분석 JSON을 도구 인수로 전달합니다.

## 반환 규칙

| 종료 코드 | 의미 |
| --- | --- |
| 0 | 도구 실행 완료 또는 필수 조건 확인 완료. 스토어 승인을 의미하지 않음 |
| 1 | 유효한 검수에서 필수 실패/미검증, 또는 확인된 정적·파일 실패 |
| 2 | 잘못된 입력, 파일/버전/해시 불일치, 도구 오류 |

명시한 출력 경로는 입력 파일과 같을 수 없습니다. 심볼릭 링크·하드링크를 통한 입력 덮어쓰기도 거부합니다. CLI/MCP는 모델 호출, 앱 코드 실행, 스토어 제출, 메시지 전송을 자동 수행하지 않습니다. 제공된 CI 증거와 이번 도구가 직접 수행한 검사를 보고서에서 구분합니다.


## Explicit hold and failure decisions (API 1.1.0)

Read each case's decisionCriteria before collecting evidence. `review` is the compatible stored form of `hold`. Every result includes decisionStatus, reasonCode, holdRelease and nextAction. Missing tools, unrun behavior, ambiguous policy and stale hashes are holds. A confirmed failed criterion is a failure. Preserve tool errors separately from app outcomes.

Use `--scope app` for an app-only report and `--scope listing` for store materials. All exported formats use that scope; overallGate and releaseReady preserve the full submission decision. The CLI returns exit 1 while the full submission has failures or required holds, even if a selected slice is ready.

Input validation is separate from executed static/CI tests; AI remains recorded analysis. Tag CI with executionKind and executionState. A syntax-only check cannot pass a device-required TC. An AI failure needs failureEvidence with a basis, expected behavior, observed counterexample and reference. Preserve actual references and never fill these fields to force a verdict.
