# MyTubePlayer · AI 기반 검수

> 이번 회고에서는 기존 동일 APK의 AI 관찰 기록을 새 판정 계약으로 재평가했습니다. 신규 AI 모델 호출·새 실기기 실행을 수행한 결과가 아닙니다. 원래 증거 시각과 참조를 보존하며 자동화 실행 수와 합산하지 않습니다.

- 버전 / 빌드: 1.9.137 / 149
- 대상 플랫폼: android
- 산출물 SHA-256: 8d506d7df54635b91b0bc91f4087a14b7b8ba9d38aa57a157342781a73342a8b
- 보고서 시각: 2026-12-12T03:22:44.936Z
- 번들 정책 기준일 / 규칙: 2026-12-11 / 2026.12.12-1 (이번 검수의 공식 정책 재확인일과 별도)
- 선택 범위: app
- 이 검수 채널 상태: pending
- 선택 범위 종합 게이트: pending
- 전체 제출 게이트: pending

앱 범위만 표시합니다. 전체 제출 판정은 overallGate를 확인하세요.

AI가 제공한 코드·정책·스토어 콘텐츠 분석 의견만 표시합니다. 이 화면이나 CLI가 AI 모델을 호출하지는 않습니다. AI 의견은 자동화 TC의 실행·통과 수에 포함되지 않습니다.

## 분석 집계

기록 17개 · 실패 의견 0개 · 보류 17개 · 해당 없음 0개. 자동화 실행 수는 0개입니다.

| TC | 제목 | 결과 | 판정 사유 코드 | 분석 상태 |
| --- | --- | --- | --- | --- |
| PRIV-002 | 처리방침과 실제 데이터 흐름 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| PRIV-006 | 민감 권한의 필요성과 고지 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| APK-003 | 외부 진입점·exported 보안 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| APK-004 | 16 KB 메모리 페이지 종합 호환성 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| APK-006 | APK 네트워크 설정·실제 통신 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| APK-007 | AAB·소스·배포 인증서 대응 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| JS-001 | JavaScript 출시 번들·진입점 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| JS-002 | JavaScript·호스트 브리지 신뢰 경계 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| JS-004 | 실제 호스트에서 생명주기·조작 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| MEDIA-001 | YouTube WebView 식별·오류 153 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| MEDIA-002 | YouTube 플레이어 표시·자동 재생 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| MEDIA-003 | YouTube 비표시 백그라운드 재생 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| MEDIA-004 | YouTube 다운로드·광고·시청 조건 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| MEDIA-005 | 미디어 권리·브랜드·독립 가치 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| MEDIA-006 | YouTube 약관·개인정보·데이터 처리 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| MYT-AUTO-004 | 같은 미디어의 억제 상태 조회가 예외 없이 true 반환 | 보류 | AI_ANALYSIS_ONLY | reviewed |
| MYT-AUTO-005 | 광고 자동 처리에서 일반 Pause 버튼을 누르지 않음 | 보류 | AI_ANALYSIS_ONLY | reviewed |

### PRIV-002 · 처리방침과 실제 데이터 흐름

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: 검수 입력에는 현재 개인정보처리방침/스토어 Data safety가 제공되지 않았다. Manifest의 RECORD_AUDIO 및 mediaProjection 관련 service 권한, capture.js의 미디어/메타데이터 전달 경로와 실제 수집·공유·삭제를 대조해야 한다. 방침이 앱에 없다고 단정한 결과는 아니다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: mytube/apk-analysis.json#metadata.android.permissions; assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :475-520; https://support.google.com/googleplay/android-developer/answer/10144311?hl=en
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 방침이 공개되어 있고 실제 데이터 처리와 일치함 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 방침이 공개되어 있고 실제 데이터 처리와 일치함 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 처리방침과 실제 데이터 흐름 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 처리방침과 실제 데이터 흐름 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developer.apple.com/app-store/review/guidelines/, https://support.google.com/googleplay/android-developer/answer/10144311?hl=en

### PRIV-006 · 민감 권한의 필요성과 고지

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: RECORD_AUDIO·FOREGROUND_SERVICE_MEDIA_PROJECTION·FOREGROUND_SERVICE_MEDIA_PLAYBACK이 선언되어 있다. 녹음/화면 캡처의 명확한 사용자 시작과 시스템 동의, 알림, 거절/철회 후 종료·데이터 폐기까지 실제 기기에서 확인해야 한다. 권한 선언만으로 필요성·동의 흐름이 검증되지 않는다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: mytube/apk-analysis.json#metadata.android.permissions
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 각 권한의 필요성과 적용 정책 충족 근거가 있음 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 각 권한의 필요성과 적용 정책 충족 근거가 있음 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 민감 권한의 필요성과 고지 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 민감 권한의 필요성과 고지 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://support.google.com/googleplay/android-developer/answer/16558241?hl=en, https://developer.apple.com/app-store/review/guidelines/

### APK-003 · 외부 진입점·exported 보안

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: Manifest상 BrowserActivity는 exported launcher, 앱 playback/recording service와 recording FileProvider는 exported=false이다. Google RevocationBoundService는 전용 permission이 지정되어 있다. 이는 선언 범위 확인이며 외부 Intent/URI·provider 접근과 runtime WebView 신뢰 경계는 미검증이다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: mytube/apk-analysis.json#metadata.android.components
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 대상 API의 명시적 선언 요구를 충족하고 외부 입력이 검증됨. 정상 런처의 exported=true는 위반이 아님 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 대상 API의 명시적 선언 요구를 충족하고 외부 입력이 검증됨. 정상 런처의 exported=true는 위반이 아님 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 외부 진입점·exported 보안 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 외부 진입점·exported 보안 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developer.android.com/about/versions/12/behavior-changes-12, https://developer.android.com/privacy-and-security/risks/unsafe-uri-loading, https://support.google.com/googleplay/android-developer/answer/16559646?hl=en

### APK-004 · 16 KB 메모리 페이지 종합 호환성

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: 검사된 arm64/x86_64 ELF 4개의 LOAD 정렬 조건과 저장된 .so ZIP 오프셋은 16KB 정렬이다. 32비트 ELF 관측은 64비트 판정에서 제외했다. GNU_RELRO 처리·전체 패키징·실제 16KB 설치/재생은 미검증이고 zipalign 도구가 없다. 공식 문서의 업데이트 배포 차단일 2027-02-01을 확인했지만 신규/업데이트와 Play Console 상태는 미제공이다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: mytube/apk-analysis.json#metadata.nativeLibraries; mytube/execution.json; https://developer.android.com/guide/practices/page-sizes
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 해당 빌드의 ELF·APK 패키징·16 KB 실행 근거를 확보함. 정렬 검사 하나로 전체 호환성을 단정하지 않음 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 해당 빌드의 ELF·APK 패키징·16 KB 실행 근거를 확보함. 정렬 검사 하나로 전체 호환성을 단정하지 않음 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 16 KB 메모리 페이지 종합 호환성 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 16 KB 메모리 페이지 종합 호환성 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developer.android.com/guide/practices/page-sizes, https://developer.android.com/google/play/requirements/64-bit

### APK-006 · APK 네트워크 설정·실제 통신

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: usesCleartextTraffic=true이고 networkSecurityConfig는 Manifest에서 확인되지 않았다. 허용 설정은 확인되지만 민감정보가 HTTP로 실제 전송되었다는 증거는 없다. 범용 웹 탐색과 native pipe가 연결되는 신뢰 도메인 범위를 구분하고 실제 요청·TLS 오류 처리·민감 데이터 전송을 시험해야 한다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: mytube/apk-analysis.json#metadata.android; https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 전송 데이터와 도메인별 설정이 보안·고지 요구에 맞음. cleartext 허용 플래그 또는 HTTP 문자열만으로 위반을 확정하지 않음 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 전송 데이터와 도메인별 설정이 보안·고지 요구에 맞음. cleartext 허용 플래그 또는 HTTP 문자열만으로 위반을 확정하지 않음 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 APK 네트워크 설정·실제 통신 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 APK 네트워크 설정·실제 통신 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developer.android.com/privacy-and-security/security-config, https://support.google.com/googleplay/android-developer/answer/10144311?hl=en, https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges

### APK-007 · AAB·소스·배포 인증서 대응

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: 현재 APK 버전은 1.9.137/149이고 Drive 아카이브의 최신 소스 ZIP 이름은 1.9.4이다. 이 오래된 소스를 현재 APK 코드로 재사용하지 않았다. 현재 소스 commit, 최종 AAB, expected release certificate/Play App Signing 대응은 제공되지 않았으며 apksigner도 없어 서명 검증 대기다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: mytube/drive-metadata.json; mytube/execution.json; https://drive.google.com/drive/folders/1X9u_iNsxbasZCTCYoDsONZKOJwmsHEMp
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 소스·제출 패키지·시험 APK·해당 배포 인증서의 대응 근거가 있음. 서명 자체 유효성만으로 통과하지 않음 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 소스·제출 패키지·시험 APK·해당 배포 인증서의 대응 근거가 있음. 서명 자체 유효성만으로 통과하지 않음 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 AAB·소스·배포 인증서 대응 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 AAB·소스·배포 인증서 대응 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developer.android.com/guide/app-bundle, https://developer.android.com/tools/apksigner

### JS-001 · JavaScript 출시 번들·진입점

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: 실제 APK의 capture.js·queue-search.js·song-search-results.js 3개를 읽고 구문 검사 결과를 확인했다. APK 내 파일 존재와 구문 파싱은 확인되지만 Android의 스크립트 주입·페이지 진입·native pipe 연결 동작은 아직 실행하지 않았다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: automation/results/javascript-syntax.json; mytube/apk-analysis.json
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 선택한 출시 번들에서 진입점과 필요한 리소스가 로드됨. 소스 검사와 실제 실행 결과를 구분함 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 선택한 출시 번들에서 진입점과 필요한 리소스가 로드됨. 소스 검사와 실제 실행 결과를 구분함 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 JavaScript 출시 번들·진입점 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 JavaScript 출시 번들·진입점 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://support.google.com/googleplay/android-developer/answer/9898783?hl=en, https://developer.apple.com/app-store/review/guidelines/

### JS-002 · JavaScript·호스트 브리지 신뢰 경계

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: capture.js는 globalThis.streamCachePipe에 JSON 명령·녹음 데이터를 전송하고 pipe.onmessage에서 상태·녹음·광고 자동 조작 명령을 수신한다. 실제 Java/Kotlin 호스트의 frame origin·등록 대상·호출자·메시지 크기·session 검증은 DEX 제어흐름 및 기기에서 확인해야 한다. JS의 문서 식별자만으로 보안 통과 판정할 수 없다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :3-8,486-520,572-625
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 승인된 호출만 필요한 권한으로 처리되고 외부 입력이 거절됨. 브리지가 없으면 그 구조와 적용 제외 근거를 기록함 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 승인된 호출만 필요한 권한으로 처리되고 외부 입력이 거절됨. 브리지가 없으면 그 구조와 적용 제외 근거를 기록함 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 JavaScript·호스트 브리지 신뢰 경계 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 JavaScript·호스트 브리지 신뢰 경계 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges, https://developer.android.com/privacy-and-security/risks/unsafe-uri-loading, https://support.google.com/googleplay/android-developer/answer/16559646?hl=en, https://developer.apple.com/app-store/review/guidelines/

### JS-004 · 실제 호스트에서 생명주기·조작

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: pagehide/flush에서 pageSuspended와 녹음 종료를 처리하고 pageshow에서 복귀하는 구현을 확인했다. Android 홈/화면 잠금/오디오 포커스/프로세스 재생성은 페이지 이벤트와 다르므로 실제 호스트 생명주기 시험이 필요하다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :600-625,651-661
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 실제로 제출할 호스트에서 핵심 흐름이 유지됨. 일반 브라우저 성공은 네이티브 호스트 실행의 대체 증거가 아님 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 실제로 제출할 호스트에서 핵심 흐름이 유지됨. 일반 브라우저 성공은 네이티브 호스트 실행의 대체 증거가 아님 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 실제 호스트에서 생명주기·조작 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 실제 호스트에서 생명주기·조작 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://support.google.com/googleplay/android-developer/answer/9898783?hl=en, https://developer.apple.com/app-store/review/guidelines/

### MEDIA-001 · YouTube WebView 식별·오류 153

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: YouTube 도메인·watch/embed/shorts/live 경로를 처리하는 코드가 있다. 현재 JS는 YouTube 페이지 DOM 경로이며 공식 IFrame API 사용 여부, WebView 로딩의 Referer/동등한 앱 식별, error153 처리와 실제 재생은 검증하지 않았다. 네이티브 로딩과 API/일반 웹 탐색 범위를 먼저 분리하고 실제 앱 신원을 시험해야 한다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :44-54,106-146; https://developers.google.com/youtube/terms/required-minimum-functionality
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 지원 환경의 클라이언트 식별 요구를 충족하고 재생 오류가 처리됨. 일반 브라우저 성공만으로 WebView를 통과시키지 않음 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 지원 환경의 클라이언트 식별 요구를 충족하고 재생 오류가 처리됨. 일반 브라우저 성공만으로 WebView를 통과시키지 않음 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 YouTube WebView 식별·오류 153 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 YouTube WebView 식별·오류 153 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developers.google.com/youtube/terms/required-minimum-functionality, https://developers.google.com/youtube/iframe_api_reference

### MEDIA-002 · YouTube 플레이어 표시·자동 재생

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: YouTube main video 선택과 getClientRects/style 기반 버튼 가시성 판단은 보이나 실제 플레이어의 크기·가림·자동재생 조건은 이 코드 검사로 증명되지 않는다. 실기기의 세로·가로·분할화면에서 실제 API 임베드 경로가 있다면 최소 viewport와 가시성 조건을 확인해야 한다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :129-146,178-182; https://developers.google.com/youtube/terms/required-minimum-functionality
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 공식 플레이어 UI·표시·자동 재생 요구를 충족하고 오류에 대응함. 화면 밖 숨김 플레이어로 재생하지 않음 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 공식 플레이어 UI·표시·자동 재생 요구를 충족하고 오류에 대응함. 화면 밖 숨김 플레이어로 재생하지 않음 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 YouTube 플레이어 표시·자동 재생 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 YouTube 플레이어 표시·자동 재생 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developers.google.com/youtube/terms/required-minimum-functionality, https://developers.google.com/youtube/iframe_api_reference

### MEDIA-003 · YouTube 비표시 백그라운드 재생

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: Manifest에 BrowserPlaybackService·LocalPlaybackService 및 mediaPlayback foreground service 권한이 있다. capture.js의 pagehide 처리만으로 YouTube 비표시 재생 방지나 native 서비스의 실행 조건을 확정할 수 없다. 로컬/허가된 파일 재생과 YouTube 경로를 분리해 화면 잠금·탭 전환·홈 복귀를 검수해야 한다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: mytube/apk-analysis.json#metadata.android; assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :651-661; https://developers.google.com/youtube/terms/developer-policies
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 정책이 금지하는 비표시 백그라운드 플레이어 기능이 없음. 로컬·허가된 별도 미디어 기능과 YouTube 경로를 구분함 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 정책이 금지하는 비표시 백그라운드 플레이어 기능이 없음. 로컬·허가된 별도 미디어 기능과 YouTube 경로를 구분함 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 YouTube 비표시 백그라운드 재생 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 YouTube 비표시 백그라운드 재생 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developers.google.com/youtube/terms/developer-policies, https://developers.google.com/youtube/terms/developer-policies-guide

### MEDIA-004 · YouTube 다운로드·광고·시청 조건

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: 가장 높은 정책 확인 우선순위: 현재 JS가 YouTube main video를 captureStream/MediaRecorder로 녹음하고 audio-only track을 선택하며 videoId·pageUrl을 host로 전달하는 경로를 포함한다. autoSkipAds가 켜지면 YouTube skip control을 자동 클릭한다. 이전 Pause 오클릭은 수정되었지만 기능의 정책 적합성은 별도다. 실제 host 허용 범위·사용자 기능 노출·서비스 약관/콘텐츠 권한·서면 허가를 확인할 때까지 출시 판단을 보류한다. 실제 녹음·저장·광고 클릭은 실행하지 않았다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :141-146,215-246,429-523,533-539,605-625; https://developers.google.com/youtube/terms/developer-policies; https://support.google.com/googleplay/android-developer/answer/16559646?hl=en
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 정책상 금지 동작이 없고 필요한 별도 승인은 근거가 있음. 문자열 후보만으로 활성 동작이나 위반을 확정하지 않음 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 정책상 금지 동작이 없고 필요한 별도 승인은 근거가 있음. 문자열 후보만으로 활성 동작이나 위반을 확정하지 않음 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 YouTube 다운로드·광고·시청 조건 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 YouTube 다운로드·광고·시청 조건 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developers.google.com/youtube/terms/developer-policies, https://developers.google.com/youtube/terms/developer-policies-guide

### MEDIA-005 · 미디어 권리·브랜드·독립 가치

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: APK에 song catalog 및 다수 catalog-cover 이미지가 포함되어 있다. 콘텐츠/앨범 이미지의 이용권·출처·상표/스토어 소개 원본은 제공되지 않아 권리 적합성을 판단할 수 없다. 검색·로컬 라이브러리 등의 독립 가치도 실제 화면과 제출 소개를 비교해야 한다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: mytube/apk-analysis.json#files; APK assets/song-catalog.tsv,assets/catalog-covers; https://developers.google.com/youtube/terms/developer-policies
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 서비스·콘텐츠·브랜드 사용 근거와 앱의 유용성이 확인됨. WebView 사용이나 앱 이름만으로 실패하지 않음 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 서비스·콘텐츠·브랜드 사용 근거와 앱의 유용성이 확인됨. WebView 사용이나 앱 이름만으로 실패하지 않음 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 미디어 권리·브랜드·독립 가치 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 미디어 권리·브랜드·독립 가치 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developer.apple.com/app-store/review/guidelines/, https://support.google.com/googleplay/android-developer/answer/9888072?hl=en, https://support.google.com/googleplay/android-developer/answer/9899034?hl=en, https://developers.google.com/youtube/terms/developer-policies-guide

### MEDIA-006 · YouTube 약관·개인정보·데이터 처리

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: 녹음 begin/end 메시지에 YouTube videoId, 페이지 URL, 제목·저자·원래 제목을 포함하는 경로를 확인했다. native 저장·Drive 공유·서버 전달·보관/삭제 여부는 조사 범위 밖이다. 실제 데이터 흐름과 YouTube/Google 개인정보·약관 고지, 사용자 동의, 앱 Data safety를 대조해야 한다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :475-520; https://developers.google.com/youtube/terms/developer-policies
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 현재 서비스 정책의 고지·동의·데이터 처리 요구가 앱과 문서에 반영됨. API를 사용하지 않는 경로는 근거에 따라 구분함 / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 현재 서비스 정책의 고지·동의·데이터 처리 요구가 앱과 문서에 반영됨. API를 사용하지 않는 경로는 근거에 따라 구분함 / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 YouTube 약관·개인정보·데이터 처리 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 YouTube 약관·개인정보·데이터 처리 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.
- 정책·기준: https://developers.google.com/youtube/terms/developer-policies, https://support.google.com/googleplay/android-developer/answer/10144311?hl=en, https://developer.apple.com/app-store/review/guidelines/

### MYT-AUTO-004 · 같은 미디어의 억제 상태 조회가 예외 없이 true 반환

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: 현재 isSuppressed에서 이전 잘못된 control 참조가 제거되고 동일 source 억제 상태에서 true를 반환하도록 변경되었다. exact-APK isolated CI 6조건 통과를 확인했다. 이 AI 기록은 별도 분석이며 네이티브 실행 또는 추가 자동 PASS로 집계하지 않는다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :165-176; automation/results/isolated-functions.json#MYT-AUTO-004
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 같은 소스 억제 상태에서 true를 예외 없이 반환하고 다른 소스로 변경되면 억제가 해제된다. / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 같은 소스 억제 상태에서 true를 예외 없이 반환하고 다른 소스로 변경되면 억제가 해제된다. / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 같은 미디어의 억제 상태 조회가 예외 없이 true 반환 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 같은 미디어의 억제 상태 조회가 예외 없이 true 반환 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.

### MYT-AUTO-005 · 광고 자동 처리에서 일반 Pause 버튼을 누르지 않음

- 결과: 보류
- 판정 사유: AI_ANALYSIS_ONLY (evidence)
- 방법: AI 코드·정책 검토
- 근거: 현재 skip selector·label 필터로 일반 Pause 버튼을 제외한다. exact-APK isolated CI 12조건에서 일반 Pause 클릭0회를 확인했다. 광고 자동 클릭 기능의 정책 적합성이나 실제 YouTube DOM 동작은 이 회귀 PASS와 별개다.
- 제출자가 명시한 검사 범위: static-code-and-policy-review
- 증거 시각: 2026-12-12T02:51:52.134959+00:00
- 증거 참조: assets/capture.js SHA256 61c1d09caa1ee9b615e6ad8fff301f8bdb35799de36a8d6e587892201dfcade3 :125-127,195-246; automation/results/isolated-functions.json#MYT-AUTO-005
- 증거 플랫폼: android
- 통과 조건: 기대 결과 충족: 일반 Pause 등 비대상 버튼 클릭0회이며 부정 조건의 버튼을 조작하지 않는다. 정책 적합성과 실제 DOM 동작은 별도다. / 동일한 빌드·파일·제출 자료와 필요한 플랫폼 범위의 근거가 연결됨.
- 실패 조건: 적용 조건이 확정된 현재 대상에서 기대 결과를 위반하는 구체적 반례가 확인됨: 일반 Pause 등 비대상 버튼 클릭0회이며 부정 조건의 버튼을 조작하지 않는다. 정책 적합성과 실제 DOM 동작은 별도다. / 실패 지점·기대값·관측값·참조를 기록함. 위험 문자열·자료 부족·도구 오류만으로 실패하지 않음.
- 보류 조건: 기능·런타임·지역·정책 적용 여부가 미확인임. / 현재 대상의 필수 입력·원본·실행·반례 근거가 부족하거나 이전 빌드의 증거임.
- 필요 증거: 현재 대상의 광고 자동 처리에서 일반 Pause 버튼을 누르지 않음 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 해당 없음 조건: 스토어·제품·런타임·기능의 명시적 제외 조건이 확인됨. 미확인을 해당 없음으로 바꾸지 않음.
- 보류 해제에 필요한 증거: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요. / 현재 대상의 광고 자동 처리에서 일반 Pause 버튼을 누르지 않음 절차별 기대값·관측값·로그 또는 파일 위치 / 앱 ID·버전·빌드·파일 해시·플랫폼·검수 방법·실제 실행 범위
- 다음 조치: AI 분석이 요청한 실제 파일·기기·서버·콘솔 검증을 수행하고 별도 증거를 연결하세요.

이 보고서는 명시한 범위의 사전 검수 기록이며 스토어 승인을 의미하지 않습니다.
