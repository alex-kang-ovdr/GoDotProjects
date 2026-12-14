import { buildListingZip } from './listing-package.mjs';

export const AUTOMATION_KIT_MODULES = Object.freeze([
  'decision-contract.mjs',
  'acceptance-checks.mjs',
  'retrospective-rules.mjs',
  'runner.mjs',
  'engine.mjs',
  'rules.mjs',
  'extended-rules.mjs',
  'artifact-analyzer.mjs',
  'artifact-runner.mjs',
  'artifact-binding.mjs',
  'android-check.mjs',
  'report-channels.mjs',
  'store-listing.mjs',
  'listing-image.mjs',
  'listing-package.mjs',
  'releasegate.mjs',
  'agent-api.mjs',
  'agent-local.mjs',
  'mcp-protocol.mjs',
  'mcp-server.mjs',
  'playhub-profile.json',
  'mytubeplayer-profile.json',
  'javascript-profile.json',
  'forge-profile.json',
  'evidence-template.json',
]);

export const AUTOMATION_KIT_EXTRAS = Object.freeze([
  { src: './automation-readme.md', zipPath: 'README.md' },
  { src: './AGENT-QUICKSTART.md', zipPath: 'AGENT-QUICKSTART.md' },
  { src: './releasegate-workflow.txt', zipPath: 'github-workflow/releasegate.yml' },
]);

export async function buildAutomationKitZip({ fetchImpl = globalThis.fetch } = {}) {
  const specs = [
    ...AUTOMATION_KIT_MODULES.map(file => ({ src: `./${file}`, zipPath: `releasegate/${file}` })),
    ...AUTOMATION_KIT_EXTRAS,
  ];
  const entries = await Promise.all(
    specs.map(async spec => {
      const res = await fetchImpl(spec.src, { cache: 'no-cache' });
      if (!res.ok) {
        throw new Error(`자동화 키트 파일 로드 실패 (${res.status}): ${spec.src}`);
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      return { path: spec.zipPath, bytes };
    })
  );
  return buildListingZip(entries);
}

export async function downloadAutomationKit({ toast } = {}) {
  toast?.('CLI · MCP 자동화 키트 ZIP을 구성하고 있습니다…');
  const zipBytes = await buildAutomationKitZip();
  const blob = new Blob([zipBytes], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'automation-kit.zip';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast?.(`automation-kit.zip (${(zipBytes.byteLength / 1024).toFixed(1)} KB)을 다운로드했습니다.`);
  return zipBytes;
}
