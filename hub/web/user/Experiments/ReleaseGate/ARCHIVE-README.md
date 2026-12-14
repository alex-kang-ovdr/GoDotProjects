# ReleaseGate 아카이브 — 2026-12-14

- 아카이브 기준일: 2026-12-14 (Asia/Seoul)
- 보관한 검수 결과 기준일: 2026-12-12
- 배포 버전: 9
- 소스 커밋: ff89d48583004538264d7e35d87012ba8ca68185
- 서비스: https://releasegate-app-review-ak.taru00.chatgpt.site
- Agent API: 1.1.0 / 규칙: 2026.12.12-1 / 기본 TC: 136개

## 포함 내용

1. source/: 배포 버전 9의 추적된 웹·판정 엔진·CLI·MCP 소스, 빌드 설정, 자동화 안내와 시스템 회귀 시험. Git 이력과 설치된 의존성은 포함하지 않습니다.
2. source/dist/automation-kit.zip: CLI·로컬 MCP·증거 템플릿·CI 연결용 키트.
3. reports/: 전체 TC CSV·JSON, 회고, 두 앱의 결과 요약, 앱별 자동화 TC 보고서와 AI 보고서.
4. reports/ReleaseGate-Evidence-20261212.zip: 원본 실행 로그·분석 JSON·프로필·199개 회귀 시험 기록·독립 AI 스킬 사용 시험·배포 확인.
5. archive-manifest.json 및 SHA256SUMS.txt: 파일별 크기·SHA-256과 소스/버전 식별.

## 결과 해석

이 아카이브는 기존 검수 결과를 보관한 것으로, 2026-12-14에 새 APK 시험이나 스토어 정책 전수 재검증을 수행했다는 의미가 아닙니다. 원래 검수 시각과 증거를 유지했습니다.

- MyTubePlayer: 1.9.137 / 149, 실제 파일·CI 검사 8개 및 입력 검증 통과 1개, 앱 범위 보류 45개, 기존 AI 기록 17개.
- PlayHub: 0.1.1-test / 2, 실제 파일·CI 검사 6개 및 입력 검증 통과 1개, 앱 범위 보류 69개, 기존 AI 기록 19개.
- 두 앱 모두 확정 실패 0개, 실기기 시험 0개, 전체 출시 게이트 보류.
- 번들 일반 정책 기준일 2026-12-11, Billing 지원 표 확인일 2026-12-12.
- 원본 APK 바이너리는 이 ZIP에 포함하지 않습니다. 검수 대상의 SHA-256은 결과 JSON 및 증거 ZIP에 기록되어 있습니다.

## 로컬 사용

Node.js 20 이상에서 소스의 dist/releasegate.mjs를 사용할 수 있습니다.

```bash
cd source
node dist/releasegate.mjs --help
node dist/releasegate.mjs cases --ids BUILD-005,PAY-005,APK-008 --detail
```

빌드와 시스템 시험은 다음 순서입니다.

```bash
npm ci
npm run build
npm test
```

APK 재검수에는 실제 원본과 해당 프로필이 필요합니다. 실행 방식은 source/automation/AGENT-QUICKSTART.md를 참고하세요. 자동화 TC와 AI 의견은 별도 보고서와 별도 집계를 유지합니다.
