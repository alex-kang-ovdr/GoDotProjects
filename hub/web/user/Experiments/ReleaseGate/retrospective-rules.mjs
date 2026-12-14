// Criteria added after exact-artifact reviews. Product criteria are not store verdicts.
// The Billing timeline below was checked on 2026-12-12; other policy scope stays explicit.
export const RETRO_SOURCES = {
  retroAndroidVariants: {
    label: 'Android · 출시 build type·product flavor',
    url: 'https://developer.android.com/build/build-variants',
    kind: '공식 구현 문서 · 출시 식별 계약은 제품 기준'
  },
  retroBillingVersions: {
    label: 'Google Play · Billing Library 지원 기한',
    url: 'https://developer.android.com/google/play/billing/deprecation-faq',
    kind: '공식 제출 요구사항', policyVerifiedAt: '2026-12-12'
  },
  retroGodotResourcePacks: {
    label: 'Godot · load_resource_pack 리소스 교체 동작',
    url: 'https://docs.godotengine.org/en/stable/classes/class_projectsettings.html#class-projectsettings-method-load-resource-pack',
    kind: '공식 엔진 문서 · 신뢰 경계 시험은 제품 보안 기준'
  },
  retroGodotDeserialize: {
    label: 'Godot · bytes_to_var_with_objects 신뢰 경고',
    url: 'https://docs.godotengine.org/en/stable/classes/class_@globalscope.html#class-globalscope-method-bytes-to-var-with-objects',
    kind: '공식 엔진 보안 설명 · IPC 시험은 제품 보안 기준'
  },
  retroAndroidZipalign: {
    label: 'Android · zipalign APK 엔트리 정렬 검증',
    url: 'https://developer.android.com/tools/zipalign',
    kind: '공식 도구 문서 · ZIP 정렬 범위 한정'
  }
};

const all = ['ios', 'android', 'toss'];
const stores = ['ios', 'android'];
const engineKinds = ['engine'];
const hostedEngineKinds = ['engine', 'forge'];
function rule(id, title, category, platforms, policy, source, scenario, steps, expected, fix, decisionCriteria, extra = {}) {
  return { id, title, category, platforms, priority: 'P1', type: 'evidence', gate: true,
    policy, source, scenario, steps, expected, fix, decisionCriteria, scope: 'app', ...extra };
}

export const RETRO_RULES = [
  rule('BUILD-005', '제출 목적·승인 출시 빌드 일치', '안정성·빌드', ['android'],
    '제품 출시 계약 · 승인된 package/version/build와 실제 APK 대조',
    ['retroAndroidVariants', 'extApkAnalyzer', 'extAndroidBundle'],
    '테스트 산출물과 정식 제출 산출물을 혼동하거나 파일명만으로 출시 적합성을 판정하는 경우',
    ['제출 목적을 production 또는 test로 명시하고 승인된 package ID·versionName·versionCode를 기록합니다.',
      '현재 APK SHA-256과 최종 바이너리 Manifest의 실제 값을 수집합니다.',
      '정식 제출 목적에서 승인값과 실제 값을 항목별로 비교합니다. 인증서·AAB 대응은 APK-007에서 별도로 검사합니다.'],
    '정식 제출 목적에서는 승인된 식별 계약과 실제 APK가 일치함. 테스트 목적은 이 정식 제출 계약의 적용 제외이며 앱 전체 출시 준비 완료를 의미하지 않음',
    '승인된 정식 빌드의 산출물을 다시 지정하거나 출시 계약을 담당자가 명시적으로 확정하세요. APK의 파일명·패키지 suffix를 바꾸어 결함을 숨기지 마세요.',
    {
      pass: ['production 목적·승인 package/version/build·해당 APK의 실제 Manifest와 SHA-256이 모두 확인되고 각 식별값이 일치한다.'],
      fail: ['production 목적과 승인된 기대값이 확정되어 있으며, 동일 SHA-256 APK에서 읽은 package ID·versionName·versionCode 중 하나 이상이 기대값과 다르다.'],
      hold: ['출시 목적 또는 승인된 기대값이 없거나 현재 APK의 Manifest를 해석하지 못했다.',
        '파일명, .test 패키지 접미사, -test 버전 접미사만 확인되어 실제 출시 계약을 확정할 수 없다.',
        '다른 빌드·해시의 Manifest 또는 출처 불명의 자기신고 값만 있다.'],
      evidenceRequired: ['명시적인 production/test 목적과 승인 package ID·versionName·versionCode를 포함한 출시 계약',
        '현재 APK SHA-256 및 바이너리 Manifest에서 읽은 실제 package/version/build와 분석기 기록'],
      notApplicable: '제출 목적이 명시적으로 test인 경우 정식 제출 식별 계약만 적용 제외한다. 목적 미상은 보류하며 설치·보안·기능 TC는 계속 적용한다.'
    }, { type: 'releaseContract', kind: '제품 출시 계약' }),

  rule('PAY-005', '실제 Billing SDK·제출일 지원 기한', '결제·광고', ['android'],
    'Google Play Billing Library 지원 기한 · 2026-12-12 공식 표 확인',
    ['retroBillingVersions', 'googlePay'],
    '출시본에 포함된 Billing SDK 지원 기간이 끝났거나 설명 문자열을 실제 의존성 버전으로 오인하는 경우',
    ['디지털 상품 판매 여부, Google Play 제출 유형·날짜·국가 및 결제 프로그램 적용 범위를 확정합니다.',
      '해당 APK/AAB 해시에 대응하는 resolved dependency 또는 Manifest의 billingclient.version과 빌드 대응 근거를 수집합니다.',
      '공식 지원 표와 제출일을 비교하고 연장 적용을 주장하면 해당 앱의 Console 승인 근거를 확인합니다.',
      'SDK 지원 판정과 구매·취소·서버 지급 동작 시험을 구분합니다. 실제 결제 동작은 PAY-003 대상입니다.'],
    '정확한 제출 산출물의 Billing 버전과 적용 범위가 확인되고 제출일의 지원 기간 또는 입증된 연장 기간 안에 있음',
    '해당 제출에 지원되는 Billing SDK로 갱신한 최종 빌드를 만들고 의존성·Manifest·AAB 대응을 다시 확인하세요.',
    {
      pass: ['디지털 판매 및 Play Billing SDK 기한 적용이 확인되고, 현재 산출물에 결합된 실제 버전이 제출일에 지원되거나 앱별 승인 연장 기간 안에 있다.'],
      fail: ['디지털 판매·Play 제출·적용 날짜가 확정되고, 현재 APK/AAB의 실제 Billing 버전이 확인되며, 해당 제출의 허용 기한이 종료되고 유효한 연장도 없다.'],
      hold: ['Billing v7, M2, SSV 등의 문자열·TODO만 있고 실제 포함 의존성 버전과 현재 산출물의 대응 근거가 없다.',
        'BILLING 권한의 존재 또는 부재만 확인했거나 디지털 판매·제출일·신규/업데이트·국가/프로그램 적용이 미확정이다.',
        '일반 기한 이후 연장 기간 안이지만 해당 앱의 연장 승인 여부를 확인하지 못했다.',
        '공식 표가 갱신되었거나 조회에 실패해 해당 제출일의 기준을 확인하지 못했다.'],
      evidenceRequired: ['현재 APK/AAB SHA-256에 대응하는 dependency report 또는 billingclient.version 및 빌드 연결 기록',
        '디지털 판매 적용, Play 제출 유형·날짜·국가/프로그램 범위',
        '공식 지원 표의 확인 날짜·URL과 필요한 경우 앱별 Console 연장 승인 기록'],
      notApplicable: '디지털 상품 판매를 제공하지 않음이 확인되거나 해당 배포 경로에 Play Billing SDK 지원 기한이 적용되지 않음이 문서로 입증된 경우만 제외한다. 문자열 부재는 제외 근거가 아니다.'
    }, {
      type: 'billingSdk', feature: 'digital', kind: '스토어 제출 요구사항', policyVerifiedAt: '2026-12-12',
      billingDeadlines: {
        7: { submissionDeadline: '2026-08-31', extensionDeadline: '2026-11-01' },
        8: { submissionDeadline: '2027-08-31', extensionDeadline: '2027-11-01' },
        9: { submissionDeadline: '2028-08-31', extensionDeadline: '2028-11-01' }
      }
    }),

  rule('APK-008', 'APK ZIP 엔트리 정렬 검증', 'APK 분석', ['android'],
    'Android zipalign · ZIP 엔트리 정렬 한정, 종합 16 KB 호환성은 APK-004',
    ['retroAndroidZipalign', 'extAndroidPageSize'],
    '실제 APK의 ZIP 엔트리 정렬 오류 또는 도구 미실행을 종합 16 KB 호환성 결과와 혼동하는 경우',
    ['현재 APK의 SHA-256을 기록하고 사용할 zipalign 도구 버전 및 파일 경로를 확인합니다.',
      '원본 파일을 수정하지 않는 zipalign -c -P 16 -v 4 명령을 현재 APK에 실행합니다.',
      '실제 명령·종료 상태·Verification 결과와 로그를 기록하고 실행 전후 해시를 확인합니다.'],
    '현재 APK에 대한 zipalign 검사 성공이 명시적으로 확인됨. 압축된 .so의 ELF·RELRO·실제 16 KB 실행 또는 서명 유효성은 이 결과로 통과시키지 않음',
    '확인된 엔트리 정렬 오류를 원래 빌드·패키징 과정에서 수정하고 다시 생성된 APK로 재검사하세요. 검수 도중 서명된 APK 바이트를 변경하지 마세요.',
    {
      pass: ['현재 APK에 zipalign -c -P 16 -v 4가 실제 실행되었고 종료 성공 및 명시적인 검증 성공 출력이 함께 확인되며 실행 전후 SHA-256이 같다.'],
      fail: ['현재 APK를 정상적으로 읽은 zipalign 검사가 명시적인 Verification FAILED 또는 확인 가능한 엔트리 정렬 불일치를 출력했다.'],
      hold: ['zipalign이 설치되지 않았거나 해당 옵션을 지원하지 않아 검사가 실행되지 않았다.',
        '실행 종료 코드만 있고 정렬 결과가 없거나 도구 오류·시간 초과·파일 읽기 실패로 결과가 불확정하다.',
        '다른 APK 또는 수정된 파일의 로그만 있거나 실행 전후 해시가 일치하지 않는다.'],
      evidenceRequired: ['현재 APK SHA-256과 실제 zipalign 도구/버전·명령·종료 상태',
        '명시적인 검증 결과를 포함한 원본 로그 및 실행 전후 동일 파일 확인'],
      notApplicable: 'Android APK가 대상이 아닌 경우만 제외한다. AAB만 제출되었거나 도구가 없는 경우는 현재 APK 검증을 보류한다.'
    }, { kind: '제품 패키징 기준', evidenceScope: 'apk-zip-entry-alignment-only' }),

  rule('ENGINE-001', '실제 게임 엔진·export 구성 대응', '엔진 게임', all,
    '제품 export 기준 · 실제 엔진과 대상 플랫폼 구성',
    ['extAndroidBundle', 'extAndroid64Bit', 'extAndroidPageSize'],
    'runtime=engine인 앱에 관련 검사가 빠지거나 서로 다른 엔진·export 템플릿·플러그인의 결과를 혼용하는 경우',
    ['현재 소스와 산출물에서 실제 엔진 종류·버전·커밋을 확인합니다. engine이라는 분류만으로 Forge 또는 Godot를 추정하지 않습니다.',
      '실제 사용 엔진의 export 템플릿·SDK·플러그인·ABI와 승인된 호환 구성을 기록합니다.',
      '최종 제출 빌드의 export 로그·해시와 대상 플랫폼 구성을 대조합니다.'],
    '실제 엔진·export 템플릿·플러그인과 최종 제출 산출물의 대응 및 지원 조합이 확인됨',
    '실제 엔진이 지원하는 템플릿·플러그인·SDK 조합으로 다시 export하고 같은 산출물로 관련 기능을 재검사하세요.',
    {
      pass: ['현재 엔진·템플릿·플러그인·ABI 조합이 확인되고 제품이 승인한 호환 구성 및 최종 산출물·빌드 기록과 일치한다.'],
      fail: ['현재 제출 빌드가 명시적으로 지원하지 않는 엔진/템플릿/플러그인 조합을 사용함이 확인되거나 그 조합으로 인한 export 실패가 재현된다.'],
      hold: ['엔진 라이브러리 이름만 있거나 소스 커밋·export 템플릿·플러그인 또는 호환 규칙이 미확정이다.',
        '에디터·Windows·일반 웹 빌드 결과만 있고 대상 제출 산출물과의 대응이 없다.'],
      evidenceRequired: ['현재 산출물 SHA-256, 실제 엔진·템플릿·SDK·플러그인 버전과 빌드 로그',
        '대상 플랫폼·ABI 및 지원 조합 기준과 대조 결과'],
      notApplicable: 'runtime이 실제로 engine 계열이 아님이 확인된 경우 적용 제외한다. Forge는 별도의 FORGE TC를 사용하고 런타임 미상은 보류한다.'
    }, { runtimeKinds: engineKinds, kind: '제품 export 기준' }),

  rule('ENGINE-002', '게임 언어·원격 코드·배포 경계', '엔진 게임', all,
    '정책 적용 검토 · Google Device and Network Abuse / Apple 2.5.2·4.7',
    ['extGoogleCode', 'extAppleReview'],
    '실제 게임 언어와 원격 콘텐츠·호스트 코드의 경계를 잘못 분류해 정책 판정이나 시험 범위를 누락하는 경우',
    ['현재 빌드의 실제 게임 언어와 런타임을 확인합니다. JavaScript·Lua·GDScript 사용 여부를 명칭으로 추정하지 않습니다.',
      '내장 데이터·해석 스크립트·PCK/기타 게임 팩·원격 네이티브 코드·호스트 업데이트 경로를 분리해 기록합니다.',
      '대표 정상/거부 로드와 심사·일반 계정의 공개 기능을 관찰하고 대상 스토어·국가·배포 경로의 조건을 대조합니다.'],
    '실제 언어·코드 경로·공개 기능과 플랫폼별 적용 조건이 증거로 연결됨. 원격 로드 또는 해석 언어라는 사실만으로 실패하지 않음',
    '확인된 배포 경로와 권한 경계를 해당 플랫폼 조건에 맞추고 동일 기능을 심사 자료에 정확히 공개하세요.',
    {
      pass: ['실제 언어·내장/원격 코드 목록과 배포 경로가 확인되고, 선택 플랫폼의 현재 적용 조건·예외와 실행 관찰이 해당 범위에서 일치한다.'],
      fail: ['현재 빌드에서 관찰된 코드 배포 또는 숨긴 기능 경로가 확정된 적용 정책의 금지 조건에 해당하며 해당 경로를 허용하는 예외가 없다는 근거가 있다.'],
      hold: ['eval, PCK, GDScript, Lua, JavaScript 또는 다운로드 관련 문자열만 확인했다.',
        '원격 파일·카탈로그·검수 계정이 없거나 네이티브 코드와 해석 콘텐츠의 실제 경계를 확인하지 못했다.',
        '플랫폼·국가·프로그램의 적용 조건 또는 예외가 미확정이다.'],
      evidenceRequired: ['현재 산출물의 언어·코드 유형 목록 및 원격 콘텐츠 해시·URL/카탈로그 식별자',
        '해당 빌드의 실제 로드·거부·계정별 동작 기록과 공식 정책 조항·확인일·적용 범위'],
      notApplicable: '실제 runtime이 engine이 아닌 경우 해당 런타임 TC로 분기한다. 원격 코드를 제공하지 않는 엔진 앱도 그 부재 근거와 내장 코드 경계를 확인한다.'
    }, { runtimeKinds: engineKinds, kind: '스토어 정책·배포 구조 기준' }),

  rule('ENGINE-003', '최종 게임 리소스·패키지 로드', '엔진 게임', all,
    '제품 리소스 완전성 기준 · 실제 제출 패키지',
    ['extGoogleQuality', 'extAppleReview'],
    '편집기에서만 존재하는 씬·텍스처·스크립트·게임 패키지가 실제 출시 환경에서 로드되지 않는 경우',
    ['실제 사용한 게임 패키지 형식·해시와 필수 시작/지연 로딩 리소스 목록을 기록합니다.',
      '최종 제출 플랫폼에서 시작 및 대표 지연 로딩 씬·리소스를 엽니다.',
      '필수 리소스 누락·경로 대소문자·다운로드 중단·손상 패키지의 처리와 복구를 확인합니다.'],
    '현재 빌드의 필수 게임 패키지·리소스가 대상 플랫폼에서 로드되고 오류 입력은 정의된 복구 경로를 제공함',
    'export 포함 규칙·경로·플랫폼 포맷·다운로드 무결성·복구를 수정하고 같은 패키지 해시로 다시 시험하세요.',
    {
      pass: ['현재 빌드와 지정 게임 패키지의 필수 리소스 목록이 확인되고 정상 로드 및 정의된 오류 복구가 실제 대상 플랫폼에서 성공했다.'],
      fail: ['필수로 선언한 리소스가 최종 패키지에서 누락됨이 확인되거나 현재 빌드에서 해당 리소스 로드·오류 복구 실패가 재현된다.'],
      hold: ['PCK/기타 게임 패키지 또는 원격 콘텐츠를 확보하지 못했거나 암호화 내부를 검사하지 못했다.',
        '문법 검사·파일 존재·에디터 실행만 있고 최종 플랫폼의 실제 로드 근거가 없다.'],
      evidenceRequired: ['현재 앱·게임 패키지 SHA-256과 필수 리소스/진입 씬 목록',
        '대상 플랫폼의 정상 로드·누락/손상/중단 복구 로그와 실행 환경'],
      notApplicable: '게임 엔진 런타임을 사용하지 않음이 확인된 경우 제외한다. 최종 게임 패키지를 아직 받지 못한 경우는 보류다.'
    }, { runtimeKinds: engineKinds, kind: '제품 리소스 기준' }),

  rule('ENGINE-004', '게임 렌더링·입력·복귀 상태', '엔진 게임', all,
    '제품 게임 실행 기준 · 기능 안정성',
    ['extGoogleQuality', 'extAppleReview'],
    '설치는 성공하지만 대상 기기에서 게임 화면·입력·오디오·복귀 상태가 실패하는 경우',
    ['현재 앱·게임 빌드와 실제 기기의 OS·GPU·렌더러를 기록합니다.',
      '게임 시작·진행·종료/로비 복귀 및 실제 터치·지원 입력을 시험합니다.',
      '홈·잠금·복귀·오디오 중단·네트워크 단절 전후의 화면·입력 해제·진행 상태를 대조합니다.'],
    '지원 기기에서 정의된 게임 흐름·렌더링·입력 해제·상태 복구가 동작함. 런처 시작만으로 통과하지 않음',
    '재현된 렌더러·셰이더·입력·생명주기 결함을 수정하고 같은 빌드와 기기 조건에서 다시 실행하세요.',
    {
      pass: ['정의된 지원 기기에서 현재 앱·게임 빌드의 시작/진행/종료와 입력·중단·복귀 시나리오가 모두 기대 상태로 완료되었다.'],
      fail: ['현재 빌드의 지원 기기에서 필수 게임 화면 누락, 입력 고착, 크래시, 정의된 복귀/진행 상태 유실 중 하나가 재현되었다.'],
      hold: ['기기·대표 게임·성능/상태 계약이 없거나 설치·런처 시작·문법 검사 결과만 있다.',
        '다른 플랫폼 또는 이전 빌드의 화면·로그만 있다.'],
      evidenceRequired: ['현재 앱·게임 해시, 지원 기기 OS/GPU/렌더러 및 실행 시각',
        '정상 게임 흐름·입력 해제·중단/복귀별 기대/관찰 결과와 영상 또는 실행 로그'],
      notApplicable: '게임 엔진 런타임을 사용하지 않는 경우 제외한다. 일반 브라우저 시험은 네이티브 엔진 실행의 적용 제외 근거가 아니다.'
    }, { runtimeKinds: engineKinds, kind: '제품 게임 실행 기준' }),

  rule('PH-011', '게임 팩 신뢰·무결성·호스트 리소스 보호', 'PlayHub 전용', stores,
    'PlayHub 제품 보안 인수 기준 · 외부 게임 팩 신뢰 경계',
    ['retroGodotResourcePacks', 'extGoogleCode', 'extAndroidBridge'],
    '비승인·변조 게임 팩 또는 허용하지 않은 리소스 충돌이 호스트 기능·다른 게임을 바꾸는 경우',
    ['승인 카탈로그·게임/제작자/버전·해시/서명 검증 방식과 보호할 호스트 리소스 경로를 정의합니다.',
      '현재 앱에서 정상 팩, 변조 팩, 다른 게임/버전 팩, 검증 오류·네트워크 실패를 안전한 시험 환경에서 로드합니다.',
      '허용하지 않은 호스트 경로·대소문자 충돌 팩을 시험하고 거부 이후 호스트 및 다른 게임의 상태를 확인합니다.'],
    '승인된 팩만 정해진 범위에서 로드되고 검증 실패·비승인 교체가 차단됨. load_resource_pack(path, true) 존재만으로 실패하지 않음',
    '카탈로그 신뢰·게임/버전 결합·검증 실패 시 차단·호스트 리소스 보호를 구현하고 정상/부정 팩을 동일 빌드에서 재시험하세요.',
    {
      pass: ['현재 앱과 실제 게임 팩에 결합된 정상 시험은 성공하고 변조·비승인 소유자/버전·검증 오류·보호 경로 충돌 시험이 상태 변경 전에 거부된다.'],
      fail: ['정의된 신뢰 경계를 위반한 테스트 팩이 현재 빌드에서 실행되거나 보호한 호스트/다른 게임 리소스의 비승인 교체가 재현된다.'],
      hold: ['load_resource_pack(..., true), 해시 불일치 오류 또는 서명 관련 문자열만 확인했다.',
        '실제 원격 팩·승인 카탈로그·신뢰 루트·보호 경로 계약 또는 대상 플랫폼의 부정 시험이 없다.'],
      evidenceRequired: ['현재 APK와 정상/부정 테스트 팩의 SHA-256, 카탈로그·게임/제작자/버전 및 검증 방식',
        '보호할 호스트 경로 계약, 정상/변조/잘못된 소유자·버전/경로 충돌/검증 오류의 실제 거부 로그와 상태 비교'],
      notApplicable: '외부 게임 팩 로드·리소스 교체 경로가 없다는 현재 빌드 구조가 확인된 경우만 제외한다. PCK 파일이 APK 안에 없다는 사실만으로 제외하지 않는다.'
    }, { product: 'playhub', runtimeKinds: hostedEngineKinds, kind: '제품 보안 기준' }),

  rule('PH-012', '객체 역직렬화·로컬 IPC 세션 검증', 'PlayHub 전용', stores,
    'PlayHub 제품 보안 인수 기준 · 입력 타입·세션·권한 경계',
    ['retroGodotDeserialize', 'extAndroidBridge'],
    '비신뢰 객체나 다른 세션의 로컬 메시지가 사용자·게임 상태를 변경하는 경우',
    ['메시지 송수신 경로·허용 타입/명령·크기·세션·사용자/게임 결합 및 신뢰 경계를 정의합니다.',
      '필요한 정상 입력과 허용된 객체를 시험한 뒤 다른 세션·재전송·잘못된 타입·과대 메시지를 안전하게 주입합니다.',
      '허용하지 않은 객체 역직렬화 또는 로컬 IPC가 장비/사용자 데이터에 영향을 주지 않는 시험 환경에서 거부·상태 불변을 확인합니다.'],
    '명세상 허용된 입력만 현재 세션·권한으로 처리되고 비신뢰 객체·비인가 메시지가 상태 변경 전에 거부됨',
    '비신뢰 객체 역직렬화를 제거하거나 명확한 신뢰 검증을 적용하고, 로컬 메시지의 세션·명령·크기·권한을 검증하세요.',
    {
      pass: ['현재 빌드에서 정상 입력 호환성이 유지되고 허용하지 않은 객체·타입·세션·재전송·크기 입력이 거부되며 사용자/게임 상태가 변하지 않는다.'],
      fail: ['정의된 신뢰/권한 경계 밖의 메시지 또는 객체가 현재 빌드에서 비인가 상태 변경이나 코드 경로 실행에 도달함을 재현했다.'],
      hold: ['bytes_to_var_with_objects 호출이나 127.0.0.1 UDP 바인딩만 확인하여 실제 신뢰 경계·도달 가능성·인증을 확정하지 못했다.',
        '호스트 계약·세션 식별·정상 입력 호환 시험 또는 안전한 부정 입력 실행 로그가 없다.',
        '로컬 바인딩을 인터넷 공개로 오인했거나 다른 빌드의 코드/실행 결과만 있다.'],
      evidenceRequired: ['현재 앱 해시와 메시지 계약, 송수신 주체·허용 객체/타입·세션/게임/사용자 결합 규칙',
        '정상 입력 및 비인가 객체/세션/재전송/과대 메시지의 실행 로그·거부 결과·상태 전후 비교'],
      notApplicable: '객체 역직렬화와 로컬 IPC 입력 경로가 모두 없다는 현재 빌드 근거가 있는 경우 제외한다. 두 경로 중 하나만 없으면 남은 경로를 검사한다.'
    }, { product: 'playhub', runtimeKinds: hostedEngineKinds, kind: '제품 보안 기준' }),

  rule('PH-013', '호스트 시작 모드·초기 상태 fallback', 'PlayHub 전용', stores,
    'PlayHub 제품 초기화 인수 기준 · 시작 모드 우선순위·복구',
    ['extGoogleQuality'],
    '초기 파일 누락·오래된 상태 또는 기본값 때문에 호스트가 요청한 게임/아바타 모드와 다른 화면이 열리는 경우',
    ['호스트가 지원하는 시작 모드·초기 파일·브리지 인자·기본값의 우선순위와 fallback 계약을 정의합니다.',
      '현재 앱에서 초기 파일 정상/없음/빈 값/손상/오래된 세션과 브리지 game/avatar 등 실제 지원 모드를 조합해 시험합니다.',
      '호스트 요청과 실제 열린 모드·초기 상태·오류 안내를 비교하고 종료 후 다음 실행에 상태가 남지 않는지 확인합니다.'],
    '정의된 우선순위대로 지원 모드가 열리고 초기 입력 누락·손상은 합의한 fallback 또는 안전한 오류로 처리됨',
    '기본값으로 누락 여부를 가리지 않도록 초기화 순서를 수정하고 모드별 fallback·세션 정리를 명시적인 상태로 구현하세요.',
    {
      pass: ['현재 빌드에서 명세에 포함된 초기 파일·브리지·모드 조합이 모두 기대 모드/상태 또는 정의된 오류 복구로 귀결된다.'],
      fail: ['정의된 초기 입력·모드 조합을 현재 빌드에서 실행했을 때 잘못된 모드 진입, 필수 fallback 미호출 또는 이전 세션 상태 재사용이 재현된다.'],
      hold: ['기본 launch_mode="game" 또는 빈 값 비교 소스만 있고 브리지/파일 우선순위와 기대 동작이 미확정이다.',
        '파일 누락과 avatar/game 요청 조합 등을 실행하지 않았거나 소스 버전과 현재 APK가 다르다.'],
      evidenceRequired: ['현재 앱 해시와 실제 지원 시작 모드·초기 상태·우선순위/fallback 계약',
        '초기 파일 정상/없음/빈 값/손상/이전 세션 × 지원 모드의 실제 실행 로그 및 요청/관찰 결과'],
      notApplicable: '호스트가 게임 엔진 시작 모드나 외부 초기 상태를 전달하는 구조가 없다는 현재 빌드 근거가 있는 경우만 제외한다.'
    }, { product: 'playhub', runtimeKinds: hostedEngineKinds, kind: '제품 초기화 기준' })
];
