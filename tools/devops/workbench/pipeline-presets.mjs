/**
 * PlayHub DevOps Workbench — Built-in & Custom Pipeline Presets Store
 *
 * Mirrors OVDR Workbench's preset model:
 * - Built-in presets shipped in code (p01..p08)
 * - Edits to a built-in are saved to `overrides`
 * - Deleting a built-in adds its ID to `hiddenBuiltins`
 * - `resetBuiltins()` restores all built-ins cleanly
 */

export const BUILTIN_PRESETS = [
  {
    id: 'p01_dev_deploy_and_smoke',
    name: '[P01] Dev 풀 배포 + 라이브 스모크 검증',
    description: '로컬 Gate 사전 검증 후 Cloud Run Dev(Hub+Forge) 배포 및 라이브 HTTP 스모크를 순차 실행합니다.',
    failFast: true,
    builtin: true,
    stages: [
      {
        id: 'st1',
        mode: 'parallel',
        jobs: [
          {
            id: 'n1',
            label: '로컬 Gate 사전 검증',
            kind: 'preflight_gate',
            params: { branch: 'PlayHub-Platform', includeFastQa: true },
            enabled: true,
          },
        ],
      },
      {
        id: 'st2',
        mode: 'sequential',
        jobs: [
          {
            id: 'n2',
            label: 'Cloud Run Dev 빌드 · 배포 (Hub + Forge)',
            kind: 'cloudrun_deploy_dev',
            params: { ref: 'PlayHub-Platform', target: 'both', update_policy: 'optional', force_targets: '', waitForCompletion: false },
            enabled: true,
          },
        ],
      },
      {
        id: 'st3',
        mode: 'parallel',
        jobs: [
          {
            id: 'n3',
            label: 'Dev 메인 라이브 스모크',
            kind: 'live_smoke_verify',
            params: { envName: 'dev', baseUrl: 'https://playhub-hub-88778617121.us-west1.run.app' },
            enabled: true,
          },
          {
            id: 'n4',
            label: 'Stage 슬롯 라이브 스모크',
            kind: 'live_smoke_verify',
            params: { envName: 'stage', baseUrl: 'https://stage---playhub-hub-88778617121.us-west1.run.app' },
            enabled: true,
          },
        ],
      },
    ],
  },
  {
    id: 'p02_daily_ci_and_mobile',
    name: '[P02] 데일리 CI + 모바일(AOS·iOS) 병렬 클라우드 빌드',
    description: 'Daily CI, Android APK(App Tester), iOS IPA(macos-15), Linux DS를 병렬 트리거하고 아카이브를 정리합니다.',
    failFast: false,
    builtin: true,
    stages: [
      {
        id: 'st1',
        mode: 'parallel',
        jobs: [
          {
            id: 'n1',
            label: 'GHA 데일리 CI + GCS 아카이브',
            kind: 'gha_daily_ci',
            params: { ref: 'PlayHub-Platform', upload_gcs: true, skip_stages: '', waitForCompletion: false },
            enabled: true,
          },
          {
            id: 'n2',
            label: 'Android APK + App Tester 배포',
            kind: 'gha_aos_build',
            params: { ref: 'PlayHub-Platform', config: 'test', distribute_app_tester: true, tester_groups: 'internal-qa', release_notes: '', waitForCompletion: false },
            enabled: true,
          },
          {
            id: 'n3',
            label: 'iOS IPA 빌드 (macos-15)',
            kind: 'gha_ios_build',
            params: { ref: 'PlayHub-Platform', waitForCompletion: false },
            enabled: true,
          },
          {
            id: 'n4',
            label: 'Linux DS ELF · NetFramework CI',
            kind: 'gha_linux_ds',
            params: { ref: 'PlayHub-Platform', waitForCompletion: false },
            enabled: true,
          },
        ],
      },
      {
        id: 'st2',
        mode: 'sequential',
        jobs: [
          {
            id: 'n5',
            label: '데일리 리포트 · 아카이브 · 보존 GC',
            kind: 'local_nightly_archive',
            params: { fallbackLocalDeterministic: false, skipArchive: false, prune: true },
            enabled: true,
          },
        ],
      },
    ],
  },
  {
    id: 'p03_qa_to_live_canary',
    name: '[P03] Release 스테이지 배포 → 라이브 카나리(10%) → 100% 전환',
    description: '동일 불변 이미지 태그를 playhub-release-2611 스테이지 슬롯(0%) 배포 → 카나리 10% → 100%로 단계 전환합니다.',
    failFast: true,
    builtin: true,
    stages: [
      {
        id: 'st1',
        mode: 'sequential',
        jobs: [
          {
            id: 'n1',
            label: 'Release 스테이지 배포 (0% 슬롯)',
            kind: 'cloudrun_deploy_release_stage',
            params: { ref: 'PlayHub-Platform', target: 'both', image_tag: 'sha-80d898b', update_policy: 'optional', force_targets: '', waitForCompletion: false },
            enabled: true,
          },
          {
            id: 'n2',
            label: 'Release 스테이징 → 라이브 10% 카나리 전환',
            kind: 'cloudrun_publish_release_stage',
            params: { ref: 'PlayHub-Platform', target: 'both', canary_percent: '10', waitForCompletion: false },
            enabled: true,
          },
          {
            id: 'n3',
            label: 'Release 스테이징 → 라이브 100% 전체 전환',
            kind: 'cloudrun_publish_release_stage',
            params: { ref: 'PlayHub-Platform', target: 'both', canary_percent: '100', waitForCompletion: false },
            enabled: false,
          },
        ],
      },
      {
        id: 'st2',
        mode: 'parallel',
        jobs: [
          {
            id: 'n4',
            label: '배포 후 라이브 HTTP 스모크',
            kind: 'live_smoke_verify',
            params: { envName: 'dev', baseUrl: 'https://playhub-hub-88778617121.us-west1.run.app' },
            enabled: true,
          },
        ],
      },
    ],
  },
  {
    id: 'p04_android_app_tester',
    name: '[P04] Android App Tester 영구 서명 APK 배포',
    description: 'Gate 검증 후 Android APK 빌드·5-Gate 검증 및 Firebase App Distribution(internal-qa) 자동 배포를 실행합니다.',
    failFast: true,
    builtin: true,
    stages: [
      {
        id: 'st1',
        mode: 'parallel',
        jobs: [
          {
            id: 'n1',
            label: 'GHA PR Fast Gate',
            kind: 'gha_fast_gate',
            params: { ref: 'PlayHub-Platform', waitForCompletion: false },
            enabled: true,
          },
        ],
      },
      {
        id: 'st2',
        mode: 'sequential',
        jobs: [
          {
            id: 'n2',
            label: 'Android APK 빌드 + App Tester 업로드',
            kind: 'gha_aos_build',
            params: { ref: 'PlayHub-Platform', config: 'test', distribute_app_tester: true, tester_groups: 'internal-qa', release_notes: 'Automated QA build from PlayHub DevOps Workbench', waitForCompletion: false },
            enabled: true,
          },
        ],
      },
    ],
  },
  {
    id: 'p05_stage_publish_and_prune',
    name: '[P05] Stage 무중단 트래픽 전환 + AR 이미지 정리',
    description: 'Dev Stage 슬롯을 메인 트래픽 100%로 전환하고 라이브 스모크 + Artifact Registry 정리를 병렬 수행합니다.',
    failFast: true,
    builtin: true,
    stages: [
      {
        id: 'st1',
        mode: 'sequential',
        jobs: [
          {
            id: 'n1',
            label: 'Stage → Dev 메인 100% 무중단 전환',
            kind: 'cloudrun_publish_stage',
            params: { ref: 'PlayHub-Platform', target: 'both', canary_percent: '100', waitForCompletion: false },
            enabled: true,
          },
        ],
      },
      {
        id: 'st2',
        mode: 'parallel',
        jobs: [
          {
            id: 'n2',
            label: 'Dev 라이브 스모크 검증',
            kind: 'live_smoke_verify',
            params: { envName: 'dev', baseUrl: 'https://playhub-hub-88778617121.us-west1.run.app' },
            enabled: true,
          },
          {
            id: 'n3',
            label: 'Artifact Registry 오래된 태그 정리',
            kind: 'cloudrun_prune_ar',
            params: { ref: 'PlayHub-Platform', waitForCompletion: false },
            enabled: true,
          },
        ],
      },
    ],
  },
  {
    id: 'p06_local_ci_and_preview',
    name: '[P06] 로컬 결정론적 CI + 격리 프리뷰 기동',
    description: '로컬 환경에서 결정론적 CI를 검증한 뒤 detached 워크트리(포트 18280) 프리뷰를 띄웁니다.',
    failFast: true,
    builtin: true,
    stages: [
      {
        id: 'st1',
        mode: 'sequential',
        jobs: [
          {
            id: 'n1',
            label: '로컬 결정론적 CI 검증',
            kind: 'deterministic_ci',
            params: { mode: 'local', skipStages: '', withBrowser: false },
            enabled: true,
          },
          {
            id: 'n2',
            label: '로컬 격리 프리뷰 시작 (:18280)',
            kind: 'local_preview_start',
            params: { ref: 'HEAD', basePort: 18280, useDetachedWorktree: true },
            enabled: true,
          },
        ],
      },
    ],
  },
  {
    id: 'p07_emergency_rollback',
    name: '[P07] 긴급 1초 롤백 + 라이브 헬스 복구 확인',
    description: '지정 Cloud Run 리비전으로 즉시 트래픽을 복구하고 라이브 엔드포인트를 즉시 검증합니다.',
    failFast: true,
    builtin: true,
    stages: [
      {
        id: 'st1',
        mode: 'sequential',
        jobs: [
          {
            id: 'n1',
            label: 'Hub 1초 즉시 롤백',
            kind: 'cloudrun_rollback',
            params: { rollback_env: 'dev', target: 'hub', rollback_revision: 'playhub-hub-00001-rev', waitForCompletion: false },
            enabled: true,
          },
          {
            id: 'n2',
            label: '롤백 후 라이브 스모크 확인',
            kind: 'live_smoke_verify',
            params: { envName: 'dev', baseUrl: 'https://playhub-hub-88778617121.us-west1.run.app' },
            enabled: true,
          },
        ],
      },
    ],
  },
  {
    id: 'p08_workbench_dag_smoke',
    name: '[P08] 워크벤치 DAG 스모크 (병렬·순차 즉시 테스트)',
    description: '외부 클라우드 변경 없이 3-Stage DAG 병렬/순차 스케줄링, SSE 로그, 작업 큐 히스토리를 2초 안에 검증합니다.',
    failFast: true,
    builtin: true,
    stages: [
      {
        id: 'st1',
        mode: 'parallel',
        jobs: [
          {
            id: 'n1',
            label: '사전 점검 스모크 A',
            kind: 'pipeline_smoke',
            params: { durationMs: 450, simulateFail: false, message: 'Stage 1-A preflight checks OK' },
            enabled: true,
          },
          {
            id: 'n2',
            label: '사전 점검 스모크 B',
            kind: 'pipeline_smoke',
            params: { durationMs: 650, simulateFail: false, message: 'Stage 1-B artifact cache check OK' },
            enabled: true,
          },
        ],
      },
      {
        id: 'st2',
        mode: 'sequential',
        jobs: [
          {
            id: 'n3',
            label: '빌드 · 배포 시뮬레이션 스모크',
            kind: 'pipeline_smoke',
            params: { durationMs: 550, simulateFail: false, message: 'Stage 2 build & deploy rollout OK' },
            enabled: true,
          },
        ],
      },
      {
        id: 'st3',
        mode: 'parallel',
        jobs: [
          {
            id: 'n4',
            label: '최종 헬스 체크 스모크',
            kind: 'pipeline_smoke',
            params: { durationMs: 350, simulateFail: false, message: 'Stage 3 post-deploy verification PASS' },
            enabled: true,
          },
        ],
      },
    ],
  },
];

export function mergePresets(storeState) {
  const custom = Array.isArray(storeState?.custom) ? storeState.custom : [];
  const overrides = storeState?.overrides && typeof storeState.overrides === 'object' ? storeState.overrides : {};
  const hidden = new Set(Array.isArray(storeState?.hiddenBuiltins) ? storeState.hiddenBuiltins : []);

  const merged = [];
  for (const bp of BUILTIN_PRESETS) {
    if (hidden.has(bp.id)) continue;
    if (overrides[bp.id]) {
      merged.push({ ...overrides[bp.id], id: bp.id, builtin: true, overridden: true });
    } else {
      merged.push({ ...bp, builtin: true, overridden: false });
    }
  }
  for (const cp of custom) {
    if (cp && cp.id) merged.push({ ...cp, builtin: false, overridden: false });
  }
  return merged;
}

export function savePresetInState(storeState, payload) {
  const next = {
    version: 1,
    custom: Array.isArray(storeState?.custom) ? [...storeState.custom] : [],
    overrides: storeState?.overrides && typeof storeState.overrides === 'object' ? { ...storeState.overrides } : {},
    hiddenBuiltins: Array.isArray(storeState?.hiddenBuiltins) ? [...storeState.hiddenBuiltins] : [],
  };

  const name = String(payload?.name || '').trim();
  if (!name) throw new Error('프리셋 이름을 입력하세요.');
  const stages = Array.isArray(payload?.stages) ? payload.stages : [];
  if (!stages.length) throw new Error('저장할 파이프라인 스테이지가 비어 있습니다.');

  const now = new Date().toISOString();
  const builtinIds = new Set(BUILTIN_PRESETS.map((b) => b.id));
  let presetId = payload.id ? String(payload.id).trim() : '';

  // Match by name if no explicit ID provided
  if (!presetId) {
    const existingBuiltin = BUILTIN_PRESETS.find((b) => b.name === name);
    if (existingBuiltin) presetId = existingBuiltin.id;
    else {
      const existingCustom = next.custom.find((c) => c.name === name);
      if (existingCustom) presetId = existingCustom.id;
    }
  }

  const record = {
    id: presetId || `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    description: String(payload.description || '').trim(),
    failFast: payload.failFast !== false,
    updatedAt: now,
    stages,
  };

  if (builtinIds.has(record.id)) {
    next.overrides[record.id] = record;
    next.hiddenBuiltins = next.hiddenBuiltins.filter((id) => id !== record.id);
  } else {
    const idx = next.custom.findIndex((c) => c.id === record.id);
    if (idx >= 0) next.custom[idx] = record;
    else next.custom.push(record);
  }

  return { state: next, saved: record };
}

export function deletePresetInState(storeState, { presetId = null, resetBuiltins = false } = {}) {
  const next = {
    version: 1,
    custom: Array.isArray(storeState?.custom) ? [...storeState.custom] : [],
    overrides: storeState?.overrides && typeof storeState.overrides === 'object' ? { ...storeState.overrides } : {},
    hiddenBuiltins: Array.isArray(storeState?.hiddenBuiltins) ? [...storeState.hiddenBuiltins] : [],
  };

  if (resetBuiltins) {
    next.overrides = {};
    next.hiddenBuiltins = [];
    return { state: next, reset: true };
  }

  const id = String(presetId || '').trim();
  if (!id) throw new Error('삭제할 presetId가 필요합니다.');

  const builtinIds = new Set(BUILTIN_PRESETS.map((b) => b.id));
  if (builtinIds.has(id)) {
    delete next.overrides[id];
    if (!next.hiddenBuiltins.includes(id)) next.hiddenBuiltins.push(id);
  } else {
    next.custom = next.custom.filter((c) => c.id !== id);
  }
  return { state: next, deletedId: id };
}
