#!/usr/bin/env node
// AI-friendly CLI: one JSON result on stdout, diagnostics on stderr.
import path from 'node:path';
import { AGENT_API_VERSION, TOOL_DEFINITIONS, callAgentTool } from './agent-api.mjs';
import { channelReport, channelMarkdown, automatedJunit } from './report-channels.mjs';
import { readRegularFile, readJsonFile, analyzeLocalArtifact, writeOutputs, LOCAL_JSON_BYTES } from './agent-local.mjs';

const HELP = `ReleaseGate agent CLI ${AGENT_API_VERSION}

Node.js 20+, no additional packages. Commands return JSON on stdout.

  node releasegate.mjs init --preset playhub|mytubeplayer|javascript|forge
    [--id APP_ID --name NAME --version VERSION --build BUILD --platforms android,ios --locale ko-KR]
    [--out profile.json]
  node releasegate.mjs cases [--platform android|ios|toss] [--scope all|listing|app]
    [--limit 20 --offset 0 --ids TC-ID,TC-ID --detail]
  node releasegate.mjs review --profile profile.json
    [--artifact app.apk --kind auto|apk|javascript|forge | --analysis analysis.json]
    [--ai-evidence ai-evidence.json] [--ci-evidence ci-evidence.json]
    [--scope all|listing|app --limit 20 --offset 0]
    [--reports-dir reports] [--profile-out bound-profile.json]
    [--analysis-out analysis.json] [--out release-report.json] [--full]
  node releasegate.mjs ai-template --profile profile.json [--scope all|listing|app]
    [--out ai-request.json] [--full]
  node releasegate.mjs apply-evidence --profile profile.json --evidence evidence.json
    --channel ai|ci [--out updated-profile.json] [--full]
  node releasegate.mjs inspect-image --input icon.png [--out image-inspection.json]
  node releasegate.mjs analyze --input app.apk [--kind auto|apk|javascript|forge]
    [--out analysis.json]
  node releasegate.mjs tools [--full]
  node releasegate.mjs call TOOL [--input request.json|-] [--out response.json]

call reads an argument JSON object from stdin when --input is omitted or '-'.
init --out and apply-evidence --out write profile JSON; ai-template --out writes
the complete AI request including evidenceTemplate and prints compact metadata.
For the full request on stdout, omit --out or add --full.
review --out writes the full report.
--reports-dir writes separate automated/AI JSON+Markdown and automated-only JUnit.
No AI model, device, store submission or app code is invoked. Image inspection is
binary metadata only; pixel decode and visual review remain unverified.
Input files are never overwritten, even through symlinks or hardlinks.
Exit 0: operation completed (not store approval); 1: valid review pending/blocked
or observed static/file failure; 2: invalid input or tool error.
`;

const OPTIONS = {
  init: ['preset', 'id', 'name', 'version', 'build', 'platforms', 'locale', 'out'],
  cases: ['platform', 'scope', 'limit', 'offset', 'ids', 'detail', 'out'],
  review: ['profile', 'artifact', 'kind', 'analysis', 'ai-evidence', 'ci-evidence', 'scope', 'limit', 'offset', 'reports-dir', 'profile-out', 'analysis-out', 'out', 'full'],
  'ai-template': ['profile', 'scope', 'out', 'full'],
  'apply-evidence': ['profile', 'evidence', 'channel', 'out', 'full'],
  'inspect-image': ['input', 'out'],
  analyze: ['input', 'kind', 'out'],
  tools: ['full', 'out'],
  call: ['input', 'out']
};
const jsonText = value => JSON.stringify(value, null, 2) + '\n';

function parse(args) {
  if (!args.length || args.includes('--help') || args.includes('-h')) return { help: true };
  const command = args.shift();
  if (!Object.hasOwn(OPTIONS, command)) throw new Error(`Unknown command: ${command}. Use --help.`);
  const config = { command };
  if (command === 'call') {
    config.tool = args.shift();
    if (!config.tool || config.tool.startsWith('-')) throw new Error('call requires a tool name.');
  }
  for (let i = 0; i < args.length; i++) {
    const raw = args[i], key = raw.slice(2);
    if (!raw.startsWith('--') || !OPTIONS[command].includes(key)) throw new Error(`Unknown option for ${command}: ${raw}`);
    if (Object.hasOwn(config, key)) throw new Error(`Duplicate option: ${raw}`);
    if (key === 'full' || key === 'detail') { config[key] = true; continue; }
    if (args[i + 1] === undefined || args[i + 1].startsWith('--')) throw new Error(`Missing value: ${raw}`);
    config[key] = args[++i];
  }
  return config;
}

function required(config, key) {
  if (typeof config[key] !== 'string' || !config[key].trim()) throw new Error(`--${key} is required.`);
  return config[key];
}
function integer(value, name) {
  if (!/^(0|[1-9]\d*)$/.test(value || '')) throw new Error(`--${name} must be a non-negative integer.`);
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new Error(`--${name} is too large.`);
  return n;
}
function selections(c) {
  return { ...(c.scope ? { scope: c.scope } : {}), ...(c.limit !== undefined ? { limit: integer(c.limit, 'limit') } : {}), ...(c.offset !== undefined ? { offset: integer(c.offset, 'offset') } : {}) };
}
function compact(value) {
  const { report, reports, profile, ...rest } = value;
  return rest;
}
async function stdinJson() {
  const chunks = []; let total = 0;
  for await (const chunk of process.stdin) {
    total += chunk.length;
    if (total > LOCAL_JSON_BYTES) throw new Error('stdin JSON exceeds 8 MiB.');
    chunks.push(chunk);
  }
  if (!total) throw new Error('call requires JSON arguments on stdin or --input FILE.');
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); }
  catch { throw new Error('stdin does not contain valid JSON.'); }
}

async function main() {
  const c = parse(process.argv.slice(2));
  if (c.help) { process.stdout.write(HELP); return; }
  const outputs = [], inputs = [];
  const load = async file => { inputs.push(file); return readJsonFile(file); };
  const save = (file, value) => { if (file) outputs.push({ path: file, text: jsonText(value) }); };
  let result, code = 0;
  const context = { transport: 'cli' };
  switch (c.command) {
    case 'init': {
      const args = {};
      for (const k of ['preset', 'id', 'name', 'version', 'build', 'locale']) if (c[k] !== undefined) args[k] = c[k];
      if (c.platforms) args.platforms = c.platforms.split(',');
      result = await callAgentTool('releasegate_create_profile', args, context);
      save(c.out, result.profile);
      if (c.out) result = { apiVersion: result.apiVersion, profilePath: path.resolve(c.out), ready: false, next: result.next };
      break;
    }
    case 'cases': {
      result = await callAgentTool('releasegate_list_cases', { ...selections(c), ...(c.platform ? { platform: c.platform } : {}), ...(c.ids ? { ids: c.ids.split(',') } : {}), ...(c.detail ? { detail: true } : {}) }, context);
      save(c.out, result); break;
    }
    case 'review': {
      if (c.artifact && c.analysis) throw new Error('Choose --artifact or --analysis, not both.');
      if (c.kind && !c.artifact) throw new Error('--kind requires --artifact.');
      if (c['analysis-out'] && !c.artifact && !c.analysis) throw new Error('--analysis-out requires --artifact or --analysis.');
      const args = { profile: await load(required(c, 'profile')), format: 'full', includeProfile: true, ...selections(c) };
      if (c.artifact) { inputs.push(c.artifact); args.analysis = await analyzeLocalArtifact(c.artifact, c.kind || 'auto'); context.artifactInspection = 'local-bytes'; }
      else if (c.analysis) { args.analysis = await load(c.analysis); context.artifactInspection = 'submitted-analysis'; }
      if (c['ai-evidence']) args.aiEvidence = await load(c['ai-evidence']);
      if (c['ci-evidence']) args.ciEvidence = await load(c['ci-evidence']);
      result = await callAgentTool('releasegate_review', args, context);
      if (!result.report || !result.profile) throw new Error('Review API did not return the requested full report/profile.');
      save(c.out, result.report); save(c['profile-out'], result.profile);
      save(c['analysis-out'], result.profile.artifactAnalysis || args.analysis);
      if (c['reports-dir']) {
        const folder = c['reports-dir'];
        save(path.join(folder, 'release-report.json'), result.report);
        for (const [kind, name] of [['automated', 'automated-tc'], ['ai', 'ai-review']]) {
          save(path.join(folder, name + '.json'), channelReport(result.report, kind));
          outputs.push({ path: path.join(folder, name + '.md'), text: channelMarkdown(result.report, kind) });
        }
        outputs.push({ path: path.join(folder, 'automated-tc.xml'), text: automatedJunit(result.report) });
      }
      code = (result.overallGate || result.gate) === 'ready' ? 0 : 1;
      if (!c.full) result = compact(result);
      break;
    }
    case 'ai-template': {
      result = await callAgentTool('releasegate_prepare_ai_review', { profile: await load(required(c, 'profile')), ...(c.scope ? { scope: c.scope } : {}) }, context);
      save(c.out, result);
      if (c.out && !c.full) result = {
        apiVersion: result.apiVersion, scope: result.scope,
        bindingComplete: result.bindingComplete,
        caseCount: result.cases.length, imageCount: result.images.length,
        output: path.resolve(c.out),
        next: 'Read the saved AI request, inspect actual originals and current policy, then fill evidenceTemplate with observed findings.'
      };
      break;
    }
    case 'apply-evidence': {
      result = await callAgentTool('releasegate_apply_evidence', { profile: await load(required(c, 'profile')), evidence: await load(required(c, 'evidence')), channel: required(c, 'channel') }, context);
      save(c.out, result.profile);
      if (!c.full && c.out) result = { ...compact(result), profilePath: path.resolve(c.out) };
      break;
    }
    case 'inspect-image': {
      const file = required(c, 'input'); inputs.push(file);
      const bytes = await readRegularFile(file, { maxBytes: 4 * 1024 * 1024 });
      result = await callAgentTool('releasegate_inspect_image', { dataBase64: bytes.toString('base64'), filename: path.basename(file) }, context);
      save(c.out, result);
      code = result.inspection?.valid === false || result.image?.valid === false || result.valid === false ? 1 : 0;
      break;
    }
    case 'analyze': {
      const file = required(c, 'input'); inputs.push(file);
      result = await analyzeLocalArtifact(file, c.kind || 'auto');
      save(c.out, result);
      code = result.metadata?.inputError ? 2 : result.summary?.fail ? 1 : 0;
      if (c.out) result = { apiVersion: AGENT_API_VERSION, file: result.file, kind: result.kind, summary: result.summary, output: path.resolve(c.out), execution: result.execution };
      break;
    }
    case 'tools': {
      result = { apiVersion: AGENT_API_VERSION, tools: c.full ? TOOL_DEFINITIONS : TOOL_DEFINITIONS.map(t => ({ name: t.name, description: t.description })) };
      save(c.out, result); break;
    }
    case 'call': {
      const args = c.input && c.input !== '-' ? await load(c.input) : await stdinJson();
      result = await callAgentTool(c.tool, args, context);
      save(c.out, result);
      if (c.tool === 'releasegate_review') code = (result.overallGate || result.gate) === 'ready' ? 0 : 1;
      break;
    }
  }
  const written = await writeOutputs(outputs, inputs);
  if (written.length) result = { ...result, written };
  process.stdout.write(jsonText(result));
  process.exitCode = code;
}

main().catch(error => {
  process.stderr.write(JSON.stringify({ toolRun: { status: 'error', reasonCode: 'TOOL_ERROR', domain: 'input-or-tool' }, appDecision: 'hold', appPolicyViolationConfirmed: false, nextAction: 'Correct the input or tool error, then rerun against the unchanged original artifact.', error: { code: error.code || 'INPUT_OR_TOOL_ERROR', message: String(error.message || error) } }) + '\n');
  process.exitCode = 2;
});
