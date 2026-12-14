# ReleaseGate 회고 · 실패와 보류를 구분하는 출시 검수 TC

작성일: 2026-12-12 · 규칙: `2026.12.12-1` · API: `1.1.0` · APK 분석기: `1.0.2` · 판정 계약: `1.0.0`

## 1. 완료한 변경과 현재 출시 판정

실제 MyTubePlayer와 PlayHub APK 검수 과정에서 드러난 오판 가능성을 수정하고, **기본 TC 126개를 136개로 확장**했다. 기본 카탈로그는 앱 검수 97개, 스토어 등록 자료 검수 39개다. 각 TC에 통과·실패·보류·해당 없음 조건, 필수 증거와 보류 해제 방법을 제공한다. 웹, CLI, MCP, 내보낸 보고서가 같은 판정 계약을 사용한다.

이번 대상 두 APK의 앱 범위와 전체 제출 게이트는 모두 **보류(`pending`)**다. 확인된 실패는 0개지만, 필수 동작과 제출 자료의 증거가 부족하므로 출시 준비 완료로 전환하지 않았다. 새 기준은 실패를 만들기 위한 분류가 아니다. 확인한 반례는 실패로, 아직 확인할 수 없는 항목은 구체적인 보류로 남긴다.

서비스: https://releasegate-app-review-ak.taru00.chatgpt.site

- 배포 확인: `succeeded · MCP 제공 확인`
- 저장 버전: `9`
- 소스 커밋: `ff89d48583004538264d7e35d87012ba8ca68185`
- 배포 ID: `appgdep_6b1cbe445df08191a8dd397c17bf3a13`

앱 APK와 게임 소스는 변경하지 않았다. 검수 시스템 수정과 같은 원본에 대한 재검수 결과를 구분한다.

## 2. 판정 계약

| 판정 | 필요한 조건 | 결과에 남기는 내용 |
| --- | --- | --- |
| 통과 `pass` | 현재 빌드·자료에 결합된 증거가 TC의 기대 결과와 필요한 플랫폼·시험 범위를 충족 | 검사 방법, 실행 범위, 원본/빌드 식별자, 근거 |
| 실패 `fail` | 적용 조건이 확정된 현재 대상에서 기준 미달이나 구체적 반례 확인 | 실패 사유 코드, 기대값, 관측값, 반례 참조, 수정 방향 |
| 보류 `hold` | 입력·적용 조건·실행·도구·정책 확인·증거 범위 중 필요한 부분 미확인 | 보류 사유 코드, 해제에 필요한 자료/시험, 다음 조치 |
| 해당 없음 `not_applicable` | 현재 대상이 명시적인 제외 조건에 해당함을 확인 | 제외 조건과 적용 범위. 미확인은 제외로 처리하지 않음 |

기존 저장 형식의 `review`는 새 표시에서 `hold`, `na`는 `not_applicable`로 연결한다. 결과마다 `decisionStatus`, `reasonCode`, `decisionCriteria`, `holdRelease`, `nextAction`을 제공한다. 문자열 설명을 읽어 결과를 추측하지 않고 구조화된 상태와 사유 코드를 사용한다.

**실행 범위도 판정 조건이다.** 구문 검사 성공으로 설치·런처·게임 플레이 TC를 통과시킬 수 없다. 실기기 필수 TC는 기기 실행 증거가 있어야 한다. iOS에서 얻은 증거만으로 Android TC를 실패시키거나 통과시키지 않는다. 빌드·해시·플랫폼이 맞지 않는 자료는 현재 앱의 실패 증거가 아니라 증거 결합 보류다.

AI 실패 의견에는 `failureEvidence.basis`, `expected`, `observed`, `reference`가 필요하다. 기반은 소스에서 확인한 반례, 실행 로그 또는 정책 문서이며 각 참조는 실제 확인한 자료여야 한다. 위험 문자열이나 추정만 있으면 `STATIC_SIGNAL_ONLY` 보류다. AI 의견은 별도 채널에 보존하고 자동화 TC 실행 수에 포함하지 않는다.

### 주요 사유와 보류 해제 조건

| 사유 코드 | 해석 | 다음에 필요한 증거 |
| --- | --- | --- |
| `RELEASE_IDENTITY_MISMATCH` | 승인된 정식 출시 식별값과 실제 APK 불일치: 실패 | 원래 빌드 과정에서 수정한 산출물과 재검사 |
| `BILLING_VERSION_UNSUPPORTED` | 적용 대상·제출일·실제 SDK가 확인되고 허용 기한 종료: 실패 | 지원 SDK를 포함한 새 산출물 및 의존성 연결 |
| `ENV_TOOL_MISSING` | 검증 도구나 시험 환경 부재: 보류 | 같은 APK에 대한 도구 실행과 원본 로그 |
| `TOOL_ERROR` | 검수 도구 오류: 보류 | 도구 오류 해결 후 같은 원본의 재검사 |
| `NOT_RUN` / `NOT_REQUESTED` | 시험 미실행 또는 시험 기기·환경 미지정: 보류 | 대상 환경을 정하고 실제 절차 수행 |
| `APPLICABILITY_UNKNOWN` | 기능·런타임·제출 목적 등 적용 여부 미확인: 보류 | 실제 제공 기능과 적용/제외 근거 |
| `STATIC_SIGNAL_ONLY` | 위험 후보 문자열·호출만 확인: 보류 | 도달 가능성, 기대값, 실제 반례 또는 정상 동작 근거 |
| `EVIDENCE_STALE` | 다른 빌드·해시·등록 자료의 증거: 보류 | 현재 APK 또는 `listingSnapshot`에 결합된 증거 |
| `EVIDENCE_SCOPE_INCOMPLETE` | 플랫폼·기기·시나리오 범위 부족: 보류 | 빠진 범위의 실행 결과 |
| `NATIVE_COVERAGE_INCOMPLETE` | 네이티브 라이브러리 분석 일부 누락: 보류 | 누락 ELF 검사 및 별도의 패키징·실기기 결과 |
| `AI_ANALYSIS_ONLY` | AI 분석은 있으나 필요한 시험 증거 부족: 보류 | AI가 요청한 파일·서버·기기·콘솔 검증 |
| `POLICY_SCOPE_UNCONFIRMED` / `POLICY_REFRESH_REQUIRED` | 정책 적용 범위 또는 최신 기준 미확정: 보류 | 공식 출처·시행일·지역·제출 유형·예외 확인 |

전체 사유 코드 24개와 해제 지침은 동봉 JSON 카탈로그에 포함했다.

## 3. 추가한 TC 10개

아래는 핵심 판정 조건의 요약이다. 실행 절차·모든 보류 조건·필수 증거·수정 가이드는 CSV/JSON 카탈로그에 수록했다. 제품 인수 기준과 보안 시험을 스토어가 동일한 이름으로 요구하는 필수 조항으로 표현하지 않았다.

| TC | 구분 | 통과 조건 | 실패 조건 | 보류 조건 |
| --- | --- | --- | --- | --- |
| `BUILD-005` 제출 목적·승인 빌드 일치 | 제품 출시 계약 | 정식 제출 목적과 승인 package/version/build가 실제 APK와 일치 | 정식 제출 목적·승인값이 확정됐는데 실제 값 불일치 | 목적·승인값 미상. `.test` 접미사만으로 실패하지 않음 |
| `PAY-005` 실제 Billing SDK·지원 기한 | 스토어 제출 요구사항 | 실제 산출물에 결합된 SDK가 적용 제출일에 지원됨 | 적용과 실제 버전이 확정됐고 유효한 연장 없이 기한 종료 | 문자열만 존재, 실제 의존성·적용·제출일 미확인 |
| `APK-008` APK ZIP 엔트리 정렬 | 패키징 기준 | 원본에 실행한 zipalign의 명시적 검증 성공 | 정상 검사에서 실제 정렬 불일치 확인 | 도구 없음, 도구 오류, 검증 결과 불명확 |
| `ENGINE-001` 실제 엔진·export 대응 | 제품 export 기준 | 엔진·템플릿·플러그인·ABI·빌드 대응 확인 | 확정된 미지원 조합 또는 해당 export 실패 | 라이브러리 이름만 알거나 최종 빌드 대응 부족 |
| `ENGINE-002` 게임 언어·코드 배포 경계 | 정책·배포 구조 | 실제 코드 경로와 대상 정책·예외 및 동작 일치 | 관측 경로가 확정된 금지 조건에 해당하고 허용 예외 없음 | PCK/스크립트/다운로드 문자열만 확인하거나 적용 정책 미확정 |
| `ENGINE-003` 최종 게임 리소스 로드 | 제품 리소스 기준 | 실제 플랫폼에서 필수 리소스 로드와 오류 복구 성공 | 필수 리소스 누락 또는 실제 로드/복구 실패 | PCK·원격 게임 미확보, 구문 검사·에디터 결과만 존재 |
| `ENGINE-004` 렌더링·입력·복귀 | 제품 실행 기준 | 지원 기기에서 정의된 게임 흐름·입력·중단 복구 성공 | 현재 빌드에서 필수 화면 누락·입력 고착·크래시·상태 유실 재현 | 기기 미실행 또는 런처 시작만 확인 |
| `PH-011` 게임 팩 신뢰·호스트 보호 | PlayHub 제품 보안 | 승인 팩 성공, 변조·비승인·보호 경로 충돌 팩 거부 | 비승인 팩 실행 또는 보호 리소스 교체 재현 | 로드 API·해시 문자열만 있고 실제 팩/신뢰 계약/거부 시험 없음 |
| `PH-012` 역직렬화·로컬 IPC | PlayHub 제품 보안 | 정상 입력 처리, 비인가 타입·세션·재전송·크기 입력 거부 | 신뢰 경계 밖 입력이 비인가 상태 변경이나 실행에 도달 | API 호출·localhost 바인딩만 확인, 계약·도달성·시험 미확인 |
| `PH-013` 시작 모드·초기 상태 | PlayHub 제품 초기화 | 초기 파일·브리지·모드 조합이 정의된 상태/복구로 귀결 | 잘못된 모드 진입·필수 복구 미호출·이전 세션 상태 재사용 재현 | 기본값 코드만 있고 우선순위·fallback 계약·실행 증거 없음 |

`BUILD-005`에서 목적이 명시적으로 `test`이면 정식 제출 식별 계약만 제외한다. 설치·보안·기능 시험을 함께 제외하거나 전체 출시를 승인하지 않는다. `APK-008`의 정렬 성공도 종합 16 KB 메모리 페이지 호환성(`APK-004`)이나 서명 검증(`APK-002`)을 대신하지 않는다.

## 4. 실행 과정에서 확인한 문제와 개선

| 관찰한 문제 | 구현한 개선 | 남는 검증 범위 |
| --- | --- | --- |
| PlayHub 원본 APK의 ZIP local extra 패딩을 입력 오류로 거부 | 무압축 엔트리에서 실제 데이터가 4바이트 정렬이고 꼬리가 1~3개의 0바이트인 경우에 한해 허용 | 비정상 필드·압축 꼬리·CRC·경로·중첩·크기 보호는 유지 |
| 파서가 읽지 못한 파일까지 검사 완료로 오해할 가능성 | 네이티브 라이브러리 총수·검사·누락·제한·사유 제공 | PlayHub의 큰 Godot ELF는 기본 분석기에서 누락으로 표시 |
| app/listing 선택과 내보낸 파일의 TC 범위가 달라질 가능성 | JSON·Markdown·CSV·JUnit이 같은 선택 범위를 사용 | 선택 범위와 전체 제출 게이트는 각각 보존 |
| 입력 검증이나 AI 의견이 실제 실행 수처럼 보일 가능성 | 입력 검증·정적 산출물·구문·격리 함수·기기·콘솔·네트워크를 별도 집계 | 이번 실제 기기 실행 0개 |
| 구문 검사로 기기 TC 통과 또는 다른 플랫폼 증거로 실패할 가능성 | 실행 종류와 플랫폼 범위 검사, 부족하면 보류 | 누락 범위를 실제 같은 빌드에서 추가 실행해야 함 |
| 런타임 미상·잘못된 불리언·제출 유형 미확인으로 오판할 가능성 | 미상 적용은 보류, 잘못된 입력은 증거 오류, 제출 범위 확인 후 정책 판정 | 입력값을 사실로 확인하는 자료 필요 |
| APK 결합 후 프로필 package를 바꾸면 기존 증거 재사용 가능성 | 현재 Manifest와 프로필 식별자 재대조, 불일치 시 `EVIDENCE_STALE` | 새 산출물은 새 해시와 새 증거로 검수 |

검수 CLI의 입력·도구 오류는 앱 정책 위반과 분리한다. 유효한 보고서에 필수 실패/보류가 있으면 종료 코드 1, 입력/도구 오류는 2다. 부분 범위가 준비되어도 전체 제출이 보류이면 릴리즈 준비 완료로 반환하지 않는다.

### 기존 AI 기록의 이력 정정

PlayHub의 기존 AI `APK-007` 근거에는 당시 표준 파서가 ZIP local extra 패딩에서 중단되었다는 설명이 남아 있다. **이것은 과거 관찰이며 현재 도구 차단 사유가 아니다.** 분석기 `1.0.2`는 동일 원본 SHA-256 APK의 ZIP과 Manifest를 정상 해석했으며 입력 오류는 없다. 근거는 [현재 PlayHub 분석 기록](sandbox:/workspace/scratch/68e2f9aa707f/retro-20261212/parser/playhub-analysis-1.0.2.json)과 [파서 변경·재검사 요약](sandbox:/workspace/scratch/68e2f9aa707f/retro-20261212/parser/parser-change-summary.json)이다.

`APK-007`의 현재 보류 해제에는 **출시용 AAB, source commit, 배포 인증서와 Play App Signing의 정확한 대응 증거**가 필요하다. 파서 성공만으로 이 대응이 확인되지는 않는다. 원래 AI 19개 기록·증거 시각·참조는 이력으로 보존하고 이 정정을 덧붙였다. 새로운 AI 관찰이나 모델 실행을 추가한 것은 아니다.

## 5. 실제 APK 재검수 결과

### 대상 식별

| 앱 | 실제 package | version / build | SHA-256 |
| --- | --- | --- | --- |
| MyTubePlayer | `com.streamcache.browser` | `1.9.137 / 149` | `8d506d7df54635b91b0bc91f4087a14b7b8ba9d38aa57a157342781a73342a8b` |
| PlayHub | `com.playhub.gamedev.test` | `0.1.1-test / 2` | `6dad920435f43291a22b6ab84b32d3d762857c85856f852b91b12aeec7a99b5d` |

### 앱 범위 집계

| 항목 | MyTubePlayer | PlayHub |
| --- | ---: | ---: |
| 기본 앱 TC + 전용 TC | 97 + 5 = 102 | 97 + 3 = 100 |
| 적용 TC | 54 | 76 |
| 통과 / 실패 / 보류 / 해당 없음 | 9 / 0 / 45 / 48 | 7 / 0 / 69 / 24 |
| 입력 검증 통과 | 1 | 1 |
| 실제 파일·CI 검사 통과 | 8 | 6 |
| 실제 기기 시험 | 0 | 0 |
| 기존 AI 관찰 기록 / 보류 | 17 / 17 | 19 / 19 |
| 앱 범위 / 전체 제출 게이트 | 보류 / 보류 | 보류 / 보류 |

통과 9개와 7개에는 각각 입력 검증 1개가 들어 있으므로 실제 실행 수는 8개와 6개다. AI 관찰은 같은 TC에 연결된 별도 의견으로 겹칠 수 있으므로 자동화 수와 합산하지 않는다. AI 17개·19개는 기존 동일 APK의 관찰을 새 규칙으로 재평가한 기록이며, 이번 회고에서 AI 모델을 새로 실행해 만든 관찰이 아니다.

MyTubePlayer의 실제 8개는 공통 정적 산출물 3개와 전용 시험 5개다. 전용 시험은 ZIP CRC, DEX 체크섬, JavaScript 3개 파일의 구문 검사, `isSuppressed` 6개 단언, `autoSkipVisibleAd` 12개 단언이다. 마지막 두 항목의 18개 단언은 TC 2개에 포함된다. 실제 광고 클릭, 네트워크 또는 기기 재생 시험으로 계산하지 않았다.

PlayHub의 실제 6개는 공통 정적 산출물 3개와 전용 시험 3개다. 전용 시험은 ZIP CRC, DEX 체크섬, Godot 4.7.2로 수행한 GDScript 3개 파일의 파싱이다. 실제 앱은 Godot 기반 `engine`으로 분류했다. Forge 또는 JavaScript 게임 실행으로 바꾸어 집계하지 않았다. 원격 게임 PCK와 실제 기기 게임 흐름은 미검증이다.

앱뿐 아니라 등록 자료까지 포함한 전체 제출 집계는 MyTubePlayer 141개 중 통과 12·실패 0·보류 58·해당 없음 71, PlayHub 139개 중 통과 10·실패 0·보류 82·해당 없음 47이다. 전체 수가 136보다 큰 이유는 앱별 전용 TC 5개·3개를 더했기 때문이다.

### 현재 보류를 해제할 작업

1. **출시 목적과 승인 식별값 확정:** 정식 제출용인지 테스트 검수용인지, 승인 package/version/build를 기록한다. PlayHub의 `.test` 문자열 자체는 실패 근거로 사용하지 않는다.
2. **서명·정렬 검증:** `apksigner`, `zipalign`을 제공한 환경에서 같은 APK에 검사를 실행하고 도구 버전·명령·종료 상태·명시적 결과를 기록한다. 이번 환경의 두 검사는 `ENV_TOOL_MISSING`이다.
3. **실제 기기 검증:** 설치·시작·게임 또는 재생·입력·백그라운드 복귀와 필요한 16 KB 환경을 같은 APK에서 시험한다. 현재 설치·시작은 `NOT_REQUESTED` 보류다.
4. **PlayHub 원격 게임·호스트 경계:** 실제 팩과 카탈로그, 소유자/버전/해시 검증, PCK 정상·거부 로드, IPC·모드 초기화 계약 및 실행 로그를 연결한다.
5. **결제 적용과 실제 의존성:** 디지털 판매 여부, 제출일·배포 조건, 해당 APK/AAB에 연결된 Billing 버전과 필요한 연장 근거를 확인한다. 문자열만으로 SDK 버전을 확정하지 않는다.
6. **최종 등록 자료:** 설명·아이콘·스크린샷·지원 URL·정책·연령·데이터 고지 자료를 실제 최종본으로 제공한다. 앱 범위 검사가 일부 통과해도 등록 자료 보류는 전체 게이트에 남는다.

PlayHub의 기본 분석기는 네이티브 라이브러리 2개 중 1개만 검사했다. `libgodot_android.so`의 해제 크기 71,114,944바이트가 개별 검사 제한 33,554,432바이트를 넘었다. 이 한계를 숨기지 않고 분석 커버리지에 남겼다. 기존 AI 기록에 별도 정적 ELF 관찰이 있더라도 이번 기본 분석기의 전체 검사나 기기 호환성 통과로 바꾸지 않는다.

## 6. 시스템 검증 결과

**ReleaseGate 전체 회귀 시험 199개가 모두 통과했다. 실패 0개, 건너뛴 시험 0개다.** 이 수치는 검수 시스템의 동작을 검증한 시험 수이며 두 앱의 출시 적합성을 입증한 실기기 시험 수가 아니다.

독립 검토에서 확인한 실행 종류·플랫폼 범위·런타임·불리언 입력·제출 범위·APK 식별 결합의 6개 문제를 수정했다. 관련 집중 시험 18개도 통과했고, 이 18개는 전체 199개에 포함되므로 별도로 더하지 않는다. ZIP 분석 회귀와 스코프·보고서·API·CLI·Android 어댑터 시험도 전체 시험에서 검증했다.

설치된 `playhub-release-review` 스킬을 독립적으로 사용한 PlayHub 검수에서도 전체·선택 게이트 보류, 실제 검사 6개, 기기 실행 0개, 기존 AI 기록 19개와 동일한 사유 코드가 재현되었다. 이 과정에서 기본 agent CLI에 이전 runner 전용 `--custom-cases` 옵션을 안내하던 문서를 수정했다. 기본 `releasegate.mjs`는 프로필의 `reviewCases`를 읽고, `runner.mjs`만 해당 별도 옵션을 사용한다. 이 사용성 시험은 199개 시스템 회귀 시험 수에 더하지 않는다.

## 7. CLI·MCP 사용

자동화 키트의 `releasegate/` 폴더에서 실행한다. 로컬 파일 입력은 CLI 또는 명시한 루트 내부를 읽는 로컬 stdio MCP에서 처리한다. 연결된 웹 MCP에는 프로필 JSON과 이미 생성한 분석 JSON을 전달한다.

```bash
# 실제 APK를 읽고 정확한 빌드에 연결하여 앱 범위 보고서를 생성
node releasegate.mjs review --profile profile.json --artifact PlayHub.apk --kind apk --scope app --profile-out bound-profile.json --reports-dir app-review

# 등록 자료 TC와 기준을 확인
node releasegate.mjs cases --platform android --scope listing --limit 10

# AI 검수 요청을 만들고, 실제 검토 후 작성한 증거만 반영
node releasegate.mjs ai-template --profile bound-profile.json --scope app --out ai-request.json
node releasegate.mjs apply-evidence --profile bound-profile.json --evidence ai-evidence.json --channel ai --out reviewed-profile.json
node releasegate.mjs review --profile reviewed-profile.json --scope app --reports-dir reviewed-app
```

`automated-tc.json/.md/.xml`과 `ai-review.json/.md`를 분리한다. 선택 보고서의 `scopedGate`와 전체 제출의 `overallGate`, 최종 `releaseReady`를 구별한다. `ai-template`은 AI 모델을 호출하는 기능이 아니라 실제 AI 검토에 필요한 증거 요청과 빈 템플릿을 만드는 기능이다.

## 8. 정책 기준과 파일 구성

번들 정책 기준일은 **2026-12-11**이다. 이번 변경에서 Billing 지원 표를 **2026-12-12**에 다시 확인했다. 규칙 버전이 12월 12일이라고 모든 정책을 같은 날 일괄 재검증했다고 해석하면 안 된다. 제출 시점의 적용 지역·배포 경로·예외·시행일은 해당 TC에서 다시 확인한다.

공식 근거:

- [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [Google Play Billing Library 지원 기한](https://developer.android.com/google/play/billing/deprecation-faq)
- [Android build variants](https://developer.android.com/build/build-variants)
- [Android zipalign](https://developer.android.com/tools/zipalign)
- [Android 16 KB page sizes](https://developer.android.com/guide/practices/page-sizes)
- [Godot load_resource_pack](https://docs.godotengine.org/en/stable/classes/class_projectsettings.html#class-projectsettings-method-load-resource-pack)
- [Godot bytes_to_var_with_objects](https://docs.godotengine.org/en/stable/classes/class_@globalscope.html#class-globalscope-method-bytes-to-var-with-objects)

제공 파일:

- `ReleaseGate-TC-Decision-Catalog-20261212.csv`: 전체 136개 TC의 판정 조건·실행 절차·필수 증거·공식 URL. UTF-8 BOM 포함.
- `ReleaseGate-TC-Decision-Catalog-20261212.json`: 같은 전체 카탈로그와 적용 조건, 소스 메타데이터, 24개 사유 코드, 버전 정보.
- `ReleaseGate-App-Results-20261212.json`: 두 앱의 실제 집계·해시·선택/전체 게이트·주요 보류 조건.
- `ReleaseGate-Evidence-20261212.zip`: 원본 실행 로그·현재 프로필·분석 JSON·회귀 시험·배포 확인과 각 파일의 SHA-256 목록. APK 원본은 별도 아카이브를 사용한다.
- `MyTubePlayer-Automated-TC-20261212.md`, `MyTubePlayer-AI-Review-20261212.md`: 자동화 결과와 기존 AI 관찰의 분리 보고서.
- `PlayHub-Automated-TC-20261212.md`, `PlayHub-AI-Review-20261212.md`: 자동화 결과와 기존 AI 관찰의 분리 보고서.

각 앱 보고서에는 해당 TC의 조건과 사유, 보류 해제 자료가 함께 들어 있다. 수정 사항을 적용한 다음에는 새 빌드·해시로 다시 증거를 수집하고, 이전 빌드의 통과를 새 출시본에 그대로 승계하지 않는다.
