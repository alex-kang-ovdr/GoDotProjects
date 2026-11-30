'use strict';

// PlayForge AudioLab — Job Manager, Asset Vault & REST API Handler (/api/audio-lab/*)
// Supports dual execution modes per provider:
//   - Stability AI Stable Audio 3.0 (BGM & Ambience: Exploration / Building / Combat)
//   - ElevenLabs Sound Effects API v1 (Short Game SFX: Exploration / Building / Combat / UI)
// Both providers work in Live Mode (with API keys) OR Zero-Credit Simulation Mode (real synthesized WAV).

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const { CATEGORIES, KINDS, PRESETS, MIXER_SLOTS, VALID_SLOT_IDS, buildEnhancedPrompt } = require('./audio-presets.cjs');
const { validateAudioBuffer, synthesizeDemoAudio, wrapPcmAsWav } = require('./audio-codec.cjs');
const { createStabilityClient, DEFAULT_STABILITY_BASE_URL, DEFAULT_STABILITY_MODEL, maskApiKey } = require('./stability-client.cjs');
const { createElevenLabsClient, DEFAULT_ELEVENLABS_BASE_URL, DEFAULT_ELEVENLABS_MODEL } = require('./elevenlabs-client.cjs');

const JOB_ID_RE = /^aljob_[a-f0-9]{16}$/;
const ASSET_ID_RE = /^alasset_[a-f0-9]{16}$/;
const UPLOAD_ID_RE = /^alup_[a-f0-9]{16}$/;
const MAX_JOBS = 80;
const MAX_ASSETS = 240;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function parseDotEnvFile(filePath) {
  const out = {};
  try {
    if (!fs.existsSync(filePath)) return out;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      out[key] = val;
    }
  } catch {}
  return out;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 36 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', chunk => {
      if (failed) return;
      size += chunk.length;
      if (size > maxBytes) {
        failed = true;
        chunks.length = 0;
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.once('end', () => {
      if (failed) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { status: 400 }));
      }
    });
    req.once('error', reject);
  });
}

function isDirectLoopbackRequest(req) {
  if (req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || req.headers.forwarded || req.headers['x-real-ip']) {
    return false;
  }
  const addr = String(req.socket?.remoteAddress || '').toLowerCase();
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function streamAudioWithRange(req, res, filePath, contentType, downloadName = null) {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (downloadName) {
    const safeName = String(downloadName).replace(/[^A-Za-z0-9._-]/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  }

  const range = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
  if (range) {
    const m = range.match(/^bytes=(\d*)-(\d*)$/);
    if (!m || (!m[1] && !m[2])) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      return res.end();
    }
    const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
    const end = m[1] ? (m[2] ? Math.min(total - 1, Number(m[2])) : total - 1) : total - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= total || end < start) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      return res.end();
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': end - start + 1,
    });
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
    return;
  }

  res.writeHead(200, { 'Content-Length': total });
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

function slugifyName(input, fallback = 'audio') {
  const cleaned = String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9가-힣_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

function createAudioLabHandler(forgeRoot, options = {}) {
  const repoRoot = path.resolve(forgeRoot, '..');
  const dotEnv = options.loadDotEnv === false
    ? {}
    : {
        ...parseDotEnvFile(path.join(repoRoot, '.env')),
        ...parseDotEnvFile(path.join(forgeRoot, '.env')),
        ...parseDotEnvFile(path.join(__dirname, '.env')),
      };
  const env = { ...dotEnv, ...(options.env || process.env) };

  const storageDir = options.storageDir
    ? path.resolve(options.storageDir)
    : path.join(forgeRoot, 'Saved', 'AudioLab');
  const assetsDir = path.join(storageDir, 'assets');
  const uploadsDir = path.join(storageDir, 'uploads');
  const credentialsPath = path.join(storageDir, '.credentials.json');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });

  // Load persisted local credentials (gitignored, 0600)
  let savedCreds = {};
  if (options.loadSavedCredentials !== false) {
    try {
      if (fs.existsSync(credentialsPath)) {
        savedCreds = JSON.parse(fs.readFileSync(credentialsPath, 'utf8')) || {};
      }
    } catch {
      savedCreds = {};
    }
  }

  const allowLoopbackMock = Boolean(options.allowLoopbackMock);
  const stabilityApiKey = String(
    options.stabilityApiKey ?? env.STABILITY_API_KEY ?? env.PLAYFORGE_STABILITY_API_KEY ?? savedCreds.stabilityApiKey ?? ''
  ).trim();
  const elevenlabsApiKey = String(
    options.elevenlabsApiKey ?? env.ELEVENLABS_API_KEY ?? env.PLAYFORGE_ELEVENLABS_API_KEY ?? savedCreds.elevenlabsApiKey ?? ''
  ).trim();

  const stabilityBaseUrl = options.stabilityBaseUrl ?? env.STABILITY_API_BASE_URL ?? savedCreds.stabilityBaseUrl ?? DEFAULT_STABILITY_BASE_URL;
  const elevenlabsBaseUrl = options.elevenlabsBaseUrl ?? env.ELEVENLABS_API_BASE_URL ?? savedCreds.elevenlabsBaseUrl ?? DEFAULT_ELEVENLABS_BASE_URL;

  const stabilityClient = createStabilityClient({
    apiKey: stabilityApiKey,
    baseUrl: stabilityBaseUrl,
    allowLoopbackMock,
    pollIntervalMs: options.stabilityPollIntervalMs ?? (allowLoopbackMock ? 40 : 2000),
    maxPollMs: options.stabilityMaxPollMs ?? 180000,
    fetchImpl: options.fetchImpl,
  });

  const elevenlabsClient = createElevenLabsClient({
    apiKey: elevenlabsApiKey,
    baseUrl: elevenlabsBaseUrl,
    allowLoopbackMock,
    fetchImpl: options.fetchImpl,
  });

  const rawStabilityMode = String(options.stabilityMode ?? env.AUDIO_LAB_STABILITY_MODE ?? savedCreds.stabilityMode ?? '').trim().toLowerCase();
  const rawElevenMode = String(options.elevenlabsMode ?? env.AUDIO_LAB_ELEVENLABS_MODE ?? savedCreds.elevenlabsMode ?? '').trim().toLowerCase();

  let stabilityMode = rawStabilityMode === 'live' && stabilityApiKey ? 'live'
    : (rawStabilityMode === 'simulation' ? 'simulation' : (stabilityApiKey ? 'live' : 'simulation'));
  let elevenlabsMode = rawElevenMode === 'live' && elevenlabsApiKey ? 'live'
    : (rawElevenMode === 'simulation' ? 'simulation' : (elevenlabsApiKey ? 'live' : 'simulation'));

  const jobs = new Map();
  const activeControllers = new Map();
  const assets = new Map();
  const uploads = new Map();

  // Reload persisted assets on startup
  function loadExistingAssets() {
    try {
      const dirs = fs.readdirSync(assetsDir, { withFileTypes: true });
      const loaded = [];
      for (const entry of dirs) {
        if (!entry.isDirectory() || !ASSET_ID_RE.test(entry.name)) continue;
        const manifestPath = path.join(assetsDir, entry.name, 'manifest.json');
        if (!fs.existsSync(manifestPath)) continue;
        try {
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          const audioFile = path.join(assetsDir, entry.name, manifest.fileName || `audio.${manifest.format || 'wav'}`);
          if (fs.existsSync(audioFile)) {
            loaded.push({ ...manifest, _audioPath: audioFile });
          }
        } catch {}
      }
      loaded.sort((a, b) => Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0));
      for (const item of loaded) assets.set(item.id, item);
    } catch {}
  }
  loadExistingAssets();

  function persistCredentials(next = {}) {
    const current = {};
    try {
      if (fs.existsSync(credentialsPath)) {
        Object.assign(current, JSON.parse(fs.readFileSync(credentialsPath, 'utf8')) || {});
      }
    } catch {}
    const merged = { ...current, ...next, updatedAt: new Date().toISOString() };
    fs.mkdirSync(storageDir, { recursive: true });
    fs.writeFileSync(credentialsPath, JSON.stringify(merged, null, 2), { mode: 0o600 });
    try { fs.chmodSync(credentialsPath, 0o600); } catch {}
  }

  function publicAssetView(item) {
    const { _audioPath, ...pub } = item;
    return {
      ...pub,
      audioUrl: `/api/audio-lab/assets/${item.id}/audio`,
      downloadUrl: `/api/audio-lab/assets/${item.id}/audio?download=1`,
      manifestUrl: `/api/audio-lab/assets/${item.id}/manifest.json`,
    };
  }

  function publicJobView(job) {
    return {
      id: job.id,
      projectId: job.projectId || null,
      provider: job.provider,
      mode: job.mode,
      operation: job.operation,
      kind: job.kind,
      category: job.category,
      title: job.title,
      prompt: job.prompt,
      enhancedPrompt: job.enhancedPrompt,
      model: job.model,
      variations: job.variations,
      status: job.status,
      progress: job.progress,
      stageLabel: job.stageLabel,
      errorCode: job.errorCode || null,
      errorMessage: job.errorMessage || null,
      assetIds: job.assetIds || [],
      assets: (job.assetIds || []).map(id => assets.get(id)).filter(Boolean).map(publicAssetView),
      trace: job.trace || [],
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  function saveAssetManifest(item) {
    const dir = path.join(assetsDir, item.id);
    const { _audioPath, ...serializable } = item;
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(serializable, null, 2), 'utf8');
  }

  function trimOldAssets() {
    while (assets.size > MAX_ASSETS) {
      const oldestKey = assets.keys().next().value;
      if (!oldestKey) break;
      assets.delete(oldestKey);
      try { fs.rmSync(path.join(assetsDir, oldestKey), { recursive: true, force: true }); } catch {}
    }
  }

  function trimOldJobs() {
    while (jobs.size > MAX_JOBS) {
      const oldestKey = jobs.keys().next().value;
      if (!oldestKey) break;
      jobs.delete(oldestKey);
    }
  }

  function assignExclusiveSlot(assetId, slotId) {
    if (!slotId) return;
    for (const item of assets.values()) {
      if (item.id !== assetId && item.mixerSlot === slotId) {
        item.mixerSlot = null;
        item.updatedAt = new Date().toISOString();
        saveAssetManifest(item);
      }
    }
  }

  function storeGeneratedAsset(buffer, meta) {
    const validated = validateAudioBuffer(buffer, { durationHint: meta.durationHint });
    const id = `alasset_${crypto.randomBytes(8).toString('hex')}`;
    const ext = validated.format || meta.format || 'wav';
    const fileName = `audio.${ext}`;
    const dir = path.join(assetsDir, id);
    fs.mkdirSync(dir, { recursive: true });
    const audioPath = path.join(dir, fileName);
    fs.writeFileSync(audioPath, buffer);

    const slug = slugifyName(meta.title || `${meta.category}-${meta.kind}`, `${meta.category}-${meta.kind}`);
    const downloadFileName = `${slug}_${id.slice(-6)}.${ext}`;
    const now = new Date().toISOString();

    const mixerSlot = meta.mixerSlot && VALID_SLOT_IDS.has(meta.mixerSlot) ? meta.mixerSlot : null;
    if (mixerSlot) assignExclusiveSlot(id, mixerSlot);

    const record = {
      id,
      jobId: meta.jobId,
      projectId: meta.projectId || null,
      provider: meta.provider,
      mode: meta.mode,
      operation: meta.operation,
      model: meta.model,
      kind: meta.kind,
      category: meta.category,
      title: meta.title || `${meta.category.toUpperCase()} ${meta.kind.toUpperCase()}`,
      prompt: meta.prompt,
      enhancedPrompt: meta.enhancedPrompt,
      variationIndex: meta.variationIndex || 0,
      variationCount: meta.variationCount || 1,
      bpm: meta.bpm || null,
      musicalKey: meta.musicalKey || null,
      seed: meta.seed ?? null,
      loopRecommended: Boolean(meta.loopRecommended),
      mixerSlot,
      favorite: false,
      fileName,
      downloadFileName,
      format: ext,
      mimeType: validated.mimeType,
      bytes: validated.bytes,
      durationSec: validated.durationSec,
      sampleRate: validated.sampleRate,
      channels: validated.channels,
      bitsPerSample: validated.bitsPerSample || null,
      bitrateKbps: validated.bitrateKbps || null,
      peakDb: validated.peakDb ?? null,
      sha256: validated.sha256,
      generationId: meta.generationId || null,
      requestId: meta.requestId || null,
      characterCost: meta.characterCost ?? null,
      createdAt: now,
      updatedAt: now,
      _audioPath: audioPath,
    };

    saveAssetManifest(record);
    assets.set(id, record);
    trimOldAssets();
    return record;
  }

  async function executeJob(job, payload, controller) {
    const onProgress = (pct, label) => {
      job.status = 'running';
      job.progress = pct;
      job.stageLabel = label;
      job.updatedAt = new Date().toISOString();
    };

    try {
      job.status = 'running';
      job.progress = 8;
      job.stageLabel = job.mode === 'live'
        ? `${job.provider === 'stability' ? 'Stable Audio 3.0' : 'ElevenLabs SFX'} 라이브 API 연결 중…`
        : `${job.provider === 'stability' ? 'Stable Audio 3.0' : 'ElevenLabs SFX'} 시뮬레이션 오디오 합성 중…`;
      job.updatedAt = new Date().toISOString();

      let sourceUpload = null;
      if (job.provider === 'stability' && (job.operation === 'audio-to-audio' || job.operation === 'inpaint')) {
        const upId = String(payload.sourceUploadId || '').trim();
        const assetSrcId = String(payload.sourceAssetId || '').trim();
        if (upId && uploads.has(upId)) {
          sourceUpload = uploads.get(upId);
        } else if (assetSrcId && assets.has(assetSrcId)) {
          const a = assets.get(assetSrcId);
          sourceUpload = {
            path: a._audioPath,
            fileName: a.downloadFileName || a.fileName,
            mimeType: a.mimeType,
          };
        } else {
          throw Object.assign(new Error(`${job.operation}에는 소스 오디오(업로드 또는 기존 에셋)가 필요합니다.`), {
            status: 400,
            code: 'SOURCE_AUDIO_REQUIRED',
          });
        }
      }

      const sourceBuffer = sourceUpload ? fs.readFileSync(sourceUpload.path) : null;
      const baseSeed = payload.seed !== undefined && payload.seed !== null && payload.seed !== ''
        ? Math.floor(Number(payload.seed))
        : null;

      for (let v = 0; v < job.variations; v++) {
        if (controller.signal.aborted) {
          throw Object.assign(new Error('사용자가 작업을 취소했습니다.'), { name: 'AbortError', code: 'CANCELLED' });
        }

        const varSeed = baseSeed !== null ? ((baseSeed + v) % 4294967294) : null;
        const varLabel = job.variations > 1 ? ` (${v + 1}/${job.variations})` : '';
        const varBasePct = Math.round((v / job.variations) * 85);
        const varSpanPct = Math.max(10, Math.round(85 / job.variations));
        const subProgress = (pct, label) => {
          onProgress(Math.min(96, varBasePct + Math.round((pct / 100) * varSpanPct)), `${label}${varLabel}`);
        };

        let result;
        if (job.mode === 'live') {
          if (job.provider === 'stability') {
            result = await stabilityClient.submitAudioJob(job.operation, {
              prompt: job.enhancedPrompt,
              model: job.model,
              duration: payload.duration,
              outputFormat: payload.outputFormat === 'wav' ? 'wav' : 'mp3',
              seed: varSeed,
              steps: payload.steps,
              cfgScale: payload.cfgScale,
              promptUpscaling: Boolean(payload.promptUpscaling),
              audioBuffer: sourceBuffer,
              audioFileName: sourceUpload?.fileName,
              audioMime: sourceUpload?.mimeType,
              strength: payload.strength,
              maskStart: payload.maskStart,
              maskEnd: payload.maskEnd,
            }, { onProgress: subProgress, signal: controller.signal });
          } else {
            result = await elevenlabsClient.generateSoundEffect({
              text: job.enhancedPrompt,
              modelId: job.model,
              durationSeconds: payload.duration,
              promptInfluence: payload.promptInfluence,
              loop: Boolean(payload.loop),
              autoLoopV2: payload.autoLoopV2 !== false,
              outputFormat: payload.outputFormat || 'mp3_44100_128',
            }, { onProgress: subProgress, signal: controller.signal });
          }
          if (Array.isArray(result.trace)) job.trace.push(...result.trace);
        } else {
          // Zero-credit local Simulation Mode: produce authentic, playable 44.1kHz stereo WAV!
          subProgress(35, `시뮬레이션 신시사이저 렌더링 중`);
          const synthDuration = payload.duration === 'auto' || !payload.duration
            ? (job.kind === 'sfx' ? 1.4 : (job.kind === 'ambience' ? 12 : 12))
            : Number(payload.duration);
          const wavBuffer = synthesizeDemoAudio({
            provider: job.provider,
            kind: job.kind,
            category: job.category,
            prompt: job.enhancedPrompt,
            bpm: payload.bpm,
            duration: synthDuration,
            seed: varSeed ?? undefined,
            variationIndex: v,
          });
          const simEndpoint = job.provider === 'stability'
            ? `${stabilityClient.getConfig().baseUrl}/v2beta/audio/stable-audio/${job.operation}`
            : `${elevenlabsClient.getConfig().baseUrl}/v1/sound-generation?output_format=${payload.outputFormat || 'mp3_44100_128'}`;
          job.trace.push({
            ts: new Date().toISOString(),
            mode: 'simulation',
            method: 'POST',
            url: simEndpoint,
            status: 200,
            note: 'Zero-credit local WAV synthesizer (set API key to switch to Live API)',
            requestSummary: job.provider === 'stability'
              ? {
                  prompt: job.enhancedPrompt,
                  model: job.model,
                  duration: synthDuration,
                  output_format: payload.outputFormat || 'mp3',
                  seed: varSeed,
                }
              : {
                  text: job.enhancedPrompt,
                  model_id: job.model,
                  duration_seconds: payload.duration === 'auto' ? null : Number(payload.duration || 1.5),
                  prompt_influence: Number(payload.promptInfluence ?? 0.3),
                  loop: Boolean(payload.loop),
                },
          });
          result = {
            buffer: wavBuffer,
            format: 'wav',
            modelId: job.model,
            seed: varSeed,
            generationId: `sim_${crypto.randomBytes(6).toString('hex')}`,
            requestId: null,
            characterCost: 0,
          };
          subProgress(92, 'WAV 무결성 검증 및 저장 중');
        }

        const assetTitle = job.variations > 1 ? `${job.title} #${v + 1}` : job.title;
        const autoSlot = (v === 0 && payload.assignSlot && VALID_SLOT_IDS.has(payload.assignSlot))
          ? payload.assignSlot
          : null;

        const savedAsset = storeGeneratedAsset(result.buffer, {
          jobId: job.id,
          projectId: job.projectId,
          provider: job.provider,
          mode: job.mode,
          operation: job.operation,
          model: result.modelId || job.model,
          kind: job.kind,
          category: job.category,
          title: assetTitle,
          prompt: job.prompt,
          enhancedPrompt: job.enhancedPrompt,
          variationIndex: v,
          variationCount: job.variations,
          bpm: payload.bpm ? Number(payload.bpm) : null,
          musicalKey: payload.musicalKey || null,
          seed: result.seed ?? varSeed,
          loopRecommended: job.kind !== 'sfx' || Boolean(payload.loop),
          mixerSlot: autoSlot,
          durationHint: Number(payload.duration) || 0,
          generationId: result.generationId || null,
          requestId: result.requestId || null,
          characterCost: result.characterCost ?? null,
        });
        job.assetIds.push(savedAsset.id);
      }

      job.status = 'succeeded';
      job.progress = 100;
      job.stageLabel = `완료 (${job.assetIds.length}개 오디오 에셋 생성)`;
      job.updatedAt = new Date().toISOString();
    } catch (err) {
      if (err?.name === 'AbortError' || err?.code === 'CANCELLED') {
        job.status = 'cancelled';
        job.errorCode = 'CANCELLED';
        job.errorMessage = '작업이 취소되었습니다.';
        job.stageLabel = '취소됨';
      } else {
        job.status = 'failed';
        job.errorCode = err?.code || 'GENERATION_FAILED';
        job.errorMessage = err?.message || '오디오 생성 중 오류가 발생했습니다.';
        job.stageLabel = '실패';
        if (Array.isArray(err?.trace)) job.trace.push(...err.trace);
      }
      job.updatedAt = new Date().toISOString();
    } finally {
      activeControllers.delete(job.id);
    }
  }

  function buildStatusPayload(req) {
    const stCfg = stabilityClient.getConfig();
    const elCfg = elevenlabsClient.getConfig();
    const activeJobs = [...jobs.values()].filter(j => j.status === 'queued' || j.status === 'running').length;
    return {
      ok: true,
      service: 'playforge-audio-lab',
      isLocalClient: isDirectLoopbackRequest(req),
      activeJobs,
      assetCount: assets.size,
      providers: {
        stability: {
          id: 'stability',
          displayName: 'Stable Audio 3.0',
          role: '탐험 · 건설 · 전투 BGM & 환경음',
          mode: stabilityMode,
          hasApiKey: stCfg.hasApiKey,
          maskedApiKey: stCfg.maskedApiKey,
          baseUrl: stCfg.baseUrl,
          defaultModel: stCfg.defaultModel,
          operations: ['text-to-audio', 'audio-to-audio', 'inpaint'],
          maxDurationSec: 380,
          formats: ['mp3', 'wav'],
        },
        elevenlabs: {
          id: 'elevenlabs',
          displayName: 'ElevenLabs SFX',
          role: '짧은 게임 효과음 (원샷 · 멀티 베리에이션)',
          mode: elevenlabsMode,
          hasApiKey: elCfg.hasApiKey,
          maskedApiKey: elCfg.maskedApiKey,
          baseUrl: elCfg.baseUrl,
          defaultModel: elCfg.defaultModel,
          models: [
            { id: 'eleven_text_to_sound_v3', label: 'SFX v3 (최신 · 복합 프롬프트 강화)' },
            { id: 'eleven_text_to_sound_v2', label: 'SFX v2 (심리스 루프 최적화)' },
          ],
          maxDurationSec: 30,
          maxPromptChars: 450,
          formats: ['mp3_44100_128', 'mp3_44100_192', 'pcm_44100', 'pcm_24000'],
        },
      },
      mixerSlots: MIXER_SLOTS,
    };
  }

  async function handler(req, res, parsedUrl) {
    const pathname = parsedUrl.pathname;
    if (pathname !== '/api/audio-lab' && !pathname.startsWith('/api/audio-lab/')) return false;

    try {
      // GET /api/audio-lab/status
      if (pathname === '/api/audio-lab/status' && req.method === 'GET') {
        sendJson(res, 200, buildStatusPayload(req));
        return true;
      }

      // GET /api/audio-lab/presets
      if (pathname === '/api/audio-lab/presets' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          categories: CATEGORIES,
          kinds: KINDS,
          mixerSlots: MIXER_SLOTS,
          presets: PRESETS,
        });
        return true;
      }

      // GET /api/audio-lab/accounts
      if (pathname === '/api/audio-lab/accounts' && req.method === 'GET') {
        const result = { ok: true, stability: null, elevenlabs: null };
        if (stabilityMode === 'live' && stabilityClient.getConfig().hasApiKey) {
          try {
            result.stability = { ok: true, mode: 'live', ...(await stabilityClient.getBalance()) };
          } catch (err) {
            result.stability = { ok: false, mode: 'live', error: err.message };
          }
        } else {
          result.stability = { ok: true, mode: 'simulation', credits: null, note: '시뮬레이션 모드 (크레딧 미소모)' };
        }

        if (elevenlabsMode === 'live' && elevenlabsClient.getConfig().hasApiKey) {
          try {
            result.elevenlabs = { ok: true, mode: 'live', ...(await elevenlabsClient.getSubscription()) };
          } catch (err) {
            result.elevenlabs = { ok: false, mode: 'live', error: err.message };
          }
        } else {
          result.elevenlabs = { ok: true, mode: 'simulation', remainingCharacters: null, note: '시뮬레이션 모드 (크레딧 미소모)' };
        }

        sendJson(res, 200, result);
        return true;
      }

      // POST /api/audio-lab/config  (strict loopback-only)
      if (pathname === '/api/audio-lab/config' && req.method === 'POST') {
        if (!isDirectLoopbackRequest(req)) {
          sendJson(res, 403, {
            ok: false,
            code: 'LOCALHOST_ONLY',
            error: 'API 키 및 모드 설정은 로컬(127.0.0.1) 직접 접속에서만 변경할 수 있습니다.',
          });
          return true;
        }
        const body = await readJsonBody(req, 64 * 1024);
        const toPersist = {};

        if (typeof body.stabilityBaseUrl === 'string' && body.stabilityBaseUrl.trim()) {
          stabilityClient.configure({ baseUrl: body.stabilityBaseUrl.trim() });
          toPersist.stabilityBaseUrl = stabilityClient.getConfig().baseUrl;
        }
        if (typeof body.elevenlabsBaseUrl === 'string' && body.elevenlabsBaseUrl.trim()) {
          elevenlabsClient.configure({ baseUrl: body.elevenlabsBaseUrl.trim() });
          toPersist.elevenlabsBaseUrl = elevenlabsClient.getConfig().baseUrl;
        }

        if (body.clearStabilityKey === true) {
          stabilityClient.configure({ apiKey: '' });
          stabilityMode = 'simulation';
          toPersist.stabilityApiKey = '';
          toPersist.stabilityMode = 'simulation';
        } else if (typeof body.stabilityApiKey === 'string' && body.stabilityApiKey.trim()) {
          const clean = body.stabilityApiKey.trim();
          stabilityClient.configure({ apiKey: clean });
          toPersist.stabilityApiKey = clean;
          if (!body.stabilityMode) stabilityMode = 'live';
        }

        if (body.clearElevenlabsKey === true) {
          elevenlabsClient.configure({ apiKey: '' });
          elevenlabsMode = 'simulation';
          toPersist.elevenlabsApiKey = '';
          toPersist.elevenlabsMode = 'simulation';
        } else if (typeof body.elevenlabsApiKey === 'string' && body.elevenlabsApiKey.trim()) {
          const clean = body.elevenlabsApiKey.trim();
          elevenlabsClient.configure({ apiKey: clean });
          toPersist.elevenlabsApiKey = clean;
          if (!body.elevenlabsMode) elevenlabsMode = 'live';
        }

        if (body.stabilityMode === 'live' || body.stabilityMode === 'simulation') {
          if (body.stabilityMode === 'live' && !stabilityClient.getConfig().hasApiKey) {
            sendJson(res, 400, { ok: false, code: 'STABILITY_KEY_MISSING', error: 'Stable Audio Live 모드는 STABILITY_API_KEY가 필요합니다.' });
            return true;
          }
          stabilityMode = body.stabilityMode;
          toPersist.stabilityMode = stabilityMode;
        }

        if (body.elevenlabsMode === 'live' || body.elevenlabsMode === 'simulation') {
          if (body.elevenlabsMode === 'live' && !elevenlabsClient.getConfig().hasApiKey) {
            sendJson(res, 400, { ok: false, code: 'ELEVENLABS_KEY_MISSING', error: 'ElevenLabs Live 모드는 ELEVENLABS_API_KEY가 필요합니다.' });
            return true;
          }
          elevenlabsMode = body.elevenlabsMode;
          toPersist.elevenlabsMode = elevenlabsMode;
        }

        if (options.persistCredentials !== false && Object.keys(toPersist).length > 0) {
          persistCredentials(toPersist);
        }

        sendJson(res, 200, buildStatusPayload(req));
        return true;
      }

      // POST /api/audio-lab/uploads  (source MP3/WAV for Stable Audio-to-Audio / Inpaint)
      if (pathname === '/api/audio-lab/uploads' && req.method === 'POST') {
        const body = await readJsonBody(req, Math.ceil(MAX_UPLOAD_BYTES * 1.4));
        const rawB64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
        if (!rawB64) {
          sendJson(res, 400, { ok: false, error: 'dataBase64 is required' });
          return true;
        }
        const buf = Buffer.from(rawB64, 'base64');
        if (buf.length > MAX_UPLOAD_BYTES) {
          sendJson(res, 413, { ok: false, error: `Source audio exceeds ${MAX_UPLOAD_BYTES} bytes` });
          return true;
        }
        const validated = validateAudioBuffer(buf);
        if (validated.format !== 'mp3' && validated.format !== 'wav') {
          sendJson(res, 400, { ok: false, error: 'Stable Audio 3.0 소스 파일은 MP3 또는 WAV만 지원합니다.' });
          return true;
        }
        const uploadId = `alup_${crypto.randomBytes(8).toString('hex')}`;
        const safeName = `${slugifyName(body.fileName || 'source', 'source')}.${validated.format}`;
        const upPath = path.join(uploadsDir, `${uploadId}_${safeName}`);
        fs.writeFileSync(upPath, buf);
        const rec = {
          id: uploadId,
          fileName: safeName,
          format: validated.format,
          mimeType: validated.mimeType,
          bytes: validated.bytes,
          durationSec: validated.durationSec,
          sampleRate: validated.sampleRate,
          sha256: validated.sha256,
          path: upPath,
          createdAt: new Date().toISOString(),
        };
        uploads.set(uploadId, rec);
        const { path: _ignored, ...pub } = rec;
        sendJson(res, 201, { ok: true, upload: pub });
        return true;
      }

      // POST /api/audio-lab/jobs
      if (pathname === '/api/audio-lab/jobs' && req.method === 'POST') {
        const body = await readJsonBody(req, 512 * 1024);
        const provider = body.provider === 'elevenlabs' ? 'elevenlabs' : 'stability';
        const kind = ['bgm', 'ambience', 'sfx'].includes(body.kind)
          ? body.kind
          : (provider === 'elevenlabs' ? 'sfx' : 'bgm');
        const category = ['exploration', 'building', 'combat', 'ui'].includes(body.category)
          ? body.category
          : 'exploration';

        const operation = provider === 'elevenlabs'
          ? 'sound-generation'
          : (['text-to-audio', 'audio-to-audio', 'inpaint'].includes(body.operation) ? body.operation : 'text-to-audio');

        const prompt = String(body.prompt || body.text || '').trim();
        if (!prompt) {
          sendJson(res, 400, { ok: false, code: 'INVALID_PROMPT', error: '오디오 프롬프트를 입력해 주세요.' });
          return true;
        }
        if (provider === 'elevenlabs' && prompt.length > 450) {
          sendJson(res, 400, { ok: false, code: 'PROMPT_TOO_LONG', error: 'ElevenLabs SFX 프롬프트는 최대 450자까지 입력할 수 있습니다.' });
          return true;
        }
        if (provider === 'stability' && prompt.length > 10000) {
          sendJson(res, 400, { ok: false, code: 'PROMPT_TOO_LONG', error: 'Stable Audio 프롬프트는 최대 10,000자까지 입력할 수 있습니다.' });
          return true;
        }

        const requestedMode = body.mode === 'live' || body.mode === 'simulation'
          ? body.mode
          : (provider === 'stability' ? stabilityMode : elevenlabsMode);
        if (requestedMode === 'live') {
          const hasKey = provider === 'stability'
            ? stabilityClient.getConfig().hasApiKey
            : elevenlabsClient.getConfig().hasApiKey;
          if (!hasKey) {
            sendJson(res, 400, {
              ok: false,
              code: provider === 'stability' ? 'STABILITY_KEY_MISSING' : 'ELEVENLABS_KEY_MISSING',
              error: `${provider === 'stability' ? 'STABILITY_API_KEY' : 'ELEVENLABS_API_KEY'}가 설정되지 않았습니다. 시뮬레이션 모드로 실행하거나 API 키를 먼저 설정해 주세요.`,
            });
            return true;
          }
        }

        const variations = Math.min(4, Math.max(1, Math.floor(Number(body.variations) || 1)));
        const enhancedPrompt = body.enhancePrompt === false
          ? prompt
          : buildEnhancedPrompt({
              prompt,
              provider,
              kind,
              bpm: body.bpm,
              musicalKey: body.musicalKey,
              loopFriendly: body.loopFriendly !== false,
              instrumentalOnly: body.instrumentalOnly !== false,
              dryMix: Boolean(body.dryMix),
            });

        const model = provider === 'stability'
          ? (String(body.model || DEFAULT_STABILITY_MODEL).trim() || DEFAULT_STABILITY_MODEL)
          : (String(body.modelId || body.model || DEFAULT_ELEVENLABS_MODEL).trim() || DEFAULT_ELEVENLABS_MODEL);

        const jobId = `aljob_${crypto.randomBytes(8).toString('hex')}`;
        const now = new Date().toISOString();
        const job = {
          id: jobId,
          projectId: typeof body.projectId === 'string' ? body.projectId.slice(0, 64) : null,
          provider,
          mode: requestedMode,
          operation,
          kind,
          category,
          title: String(body.title || '').trim().slice(0, 80) || `${category} ${kind}`,
          prompt,
          enhancedPrompt,
          model,
          variations,
          status: 'queued',
          progress: 0,
          stageLabel: '대기 중…',
          errorCode: null,
          errorMessage: null,
          assetIds: [],
          trace: [],
          createdAt: now,
          updatedAt: now,
        };
        jobs.set(jobId, job);
        trimOldJobs();

        const controller = new AbortController();
        activeControllers.set(jobId, controller);
        const runPromise = executeJob(job, body, controller);

        const sync = parsedUrl.searchParams.get('sync') === '1' || body.sync === true;
        if (sync) {
          await runPromise;
          const status = job.status === 'succeeded' ? 200 : (job.status === 'cancelled' ? 499 : 502);
          sendJson(res, status, { ok: job.status === 'succeeded', job: publicJobView(job) });
          return true;
        }

        sendJson(res, 202, { ok: true, job: publicJobView(job) });
        return true;
      }

      // GET /api/audio-lab/jobs
      if (pathname === '/api/audio-lab/jobs' && req.method === 'GET') {
        const list = [...jobs.values()].reverse().map(publicJobView);
        sendJson(res, 200, { ok: true, jobs: list });
        return true;
      }

      // GET /api/audio-lab/jobs/:jobId
      const jobMatch = pathname.match(/^\/api\/audio-lab\/jobs\/([^/]+)$/);
      if (jobMatch && req.method === 'GET') {
        const jobId = jobMatch[1];
        if (!JOB_ID_RE.test(jobId) || !jobs.has(jobId)) {
          sendJson(res, 404, { ok: false, error: 'Job not found' });
          return true;
        }
        sendJson(res, 200, { ok: true, job: publicJobView(jobs.get(jobId)) });
        return true;
      }

      // POST /api/audio-lab/jobs/:jobId/cancel
      const cancelMatch = pathname.match(/^\/api\/audio-lab\/jobs\/([^/]+)\/cancel$/);
      if (cancelMatch && req.method === 'POST') {
        const jobId = cancelMatch[1];
        if (!JOB_ID_RE.test(jobId) || !jobs.has(jobId)) {
          sendJson(res, 404, { ok: false, error: 'Job not found' });
          return true;
        }
        const ctrl = activeControllers.get(jobId);
        if (ctrl) ctrl.abort();
        sendJson(res, 200, { ok: true, job: publicJobView(jobs.get(jobId)) });
        return true;
      }

      // GET /api/audio-lab/assets
      if (pathname === '/api/audio-lab/assets' && req.method === 'GET') {
        const filterProvider = parsedUrl.searchParams.get('provider');
        const filterKind = parsedUrl.searchParams.get('kind');
        const filterCategory = parsedUrl.searchParams.get('category');
        const list = [...assets.values()]
          .reverse()
          .filter(a => (!filterProvider || a.provider === filterProvider) &&
                       (!filterKind || a.kind === filterKind) &&
                       (!filterCategory || a.category === filterCategory))
          .map(publicAssetView);
        sendJson(res, 200, { ok: true, assets: list });
        return true;
      }

      // GET /api/audio-lab/pack.json (Game Audio Pack Manifest)
      if (pathname === '/api/audio-lab/pack.json' && req.method === 'GET') {
        const slots = {};
        for (const s of MIXER_SLOTS) slots[s.id] = null;
        for (const item of assets.values()) {
          if (item.mixerSlot && Object.prototype.hasOwnProperty.call(slots, item.mixerSlot)) {
            slots[item.mixerSlot] = publicAssetView(item);
          }
        }
        const pack = {
          schemaVersion: 1,
          generator: 'PlayForge AudioLab (Stable Audio 3.0 + ElevenLabs SFX)',
          exportedAt: new Date().toISOString(),
          states: {
            exploration: { bgm: slots.exploration_bgm, ambience: slots.exploration_ambience },
            building: { bgm: slots.building_bgm, ambience: slots.building_ambience },
            combat: { bgm: slots.combat_bgm, ambience: slots.combat_ambience },
          },
          sfxPads: MIXER_SLOTS.filter(s => s.layer === 'sfx').map(s => ({
            slot: s.id,
            shortcut: s.shortcut,
            asset: slots[s.id],
          })),
          allAssets: [...assets.values()].reverse().map(publicAssetView),
        };
        sendJson(res, 200, pack);
        return true;
      }

      // GET|HEAD /api/audio-lab/assets/:assetId/audio
      const audioMatch = pathname.match(/^\/api\/audio-lab\/assets\/([^/]+)\/audio$/);
      if (audioMatch && (req.method === 'GET' || req.method === 'HEAD')) {
        const assetId = audioMatch[1];
        if (!ASSET_ID_RE.test(assetId) || !assets.has(assetId)) {
          sendJson(res, 404, { ok: false, error: 'Asset not found' });
          return true;
        }
        const item = assets.get(assetId);
        if (!fs.existsSync(item._audioPath)) {
          sendJson(res, 404, { ok: false, error: 'Audio file missing on disk' });
          return true;
        }
        const download = parsedUrl.searchParams.get('download') === '1' ? item.downloadFileName : null;
        streamAudioWithRange(req, res, item._audioPath, item.mimeType || 'audio/wav', download);
        return true;
      }

      // GET /api/audio-lab/assets/:assetId/manifest.json
      const manifestMatch = pathname.match(/^\/api\/audio-lab\/assets\/([^/]+)\/manifest\.json$/);
      if (manifestMatch && req.method === 'GET') {
        const assetId = manifestMatch[1];
        if (!ASSET_ID_RE.test(assetId) || !assets.has(assetId)) {
          sendJson(res, 404, { ok: false, error: 'Asset not found' });
          return true;
        }
        sendJson(res, 200, { ok: true, asset: publicAssetView(assets.get(assetId)) });
        return true;
      }

      // PATCH /api/audio-lab/assets/:assetId (rename, favorite, mixerSlot)
      const assetItemMatch = pathname.match(/^\/api\/audio-lab\/assets\/([^/]+)$/);
      if (assetItemMatch && req.method === 'PATCH') {
        const assetId = assetItemMatch[1];
        if (!ASSET_ID_RE.test(assetId) || !assets.has(assetId)) {
          sendJson(res, 404, { ok: false, error: 'Asset not found' });
          return true;
        }
        const body = await readJsonBody(req, 32 * 1024);
        const item = assets.get(assetId);
        if (typeof body.title === 'string' && body.title.trim()) {
          item.title = body.title.trim().slice(0, 80);
        }
        if (typeof body.favorite === 'boolean') {
          item.favorite = body.favorite;
        }
        if (body.category && ['exploration', 'building', 'combat', 'ui'].includes(body.category)) {
          item.category = body.category;
        }
        if (body.mixerSlot !== undefined) {
          if (body.mixerSlot === null || body.mixerSlot === '') {
            item.mixerSlot = null;
          } else if (VALID_SLOT_IDS.has(body.mixerSlot)) {
            assignExclusiveSlot(assetId, body.mixerSlot);
            item.mixerSlot = body.mixerSlot;
          } else {
            sendJson(res, 400, { ok: false, error: `Invalid mixerSlot: ${body.mixerSlot}` });
            return true;
          }
        }
        item.updatedAt = new Date().toISOString();
        saveAssetManifest(item);
        sendJson(res, 200, { ok: true, asset: publicAssetView(item) });
        return true;
      }

      // DELETE /api/audio-lab/assets/:assetId
      if (assetItemMatch && req.method === 'DELETE') {
        const assetId = assetItemMatch[1];
        if (!ASSET_ID_RE.test(assetId) || !assets.has(assetId)) {
          sendJson(res, 404, { ok: false, error: 'Asset not found' });
          return true;
        }
        assets.delete(assetId);
        try { fs.rmSync(path.join(assetsDir, assetId), { recursive: true, force: true }); } catch {}
        sendJson(res, 200, { ok: true, deletedId: assetId });
        return true;
      }

      sendJson(res, 404, { ok: false, error: `Unknown AudioLab endpoint: ${req.method} ${pathname}` });
      return true;
    } catch (err) {
      sendJson(res, err?.status || 500, {
        ok: false,
        code: err?.code || 'INTERNAL_ERROR',
        error: err?.message || 'Unexpected AudioLab error',
      });
      return true;
    }
  }

  handler.close = () => {
    for (const ctrl of activeControllers.values()) {
      try { ctrl.abort(); } catch {}
    }
    activeControllers.clear();
  };

  return handler;
}

/**
 * Local Mock HTTP Server implementing BOTH:
 *   - Stability AI Stable Audio 3.0 Async API (/v2beta/audio/stable-audio/* + /v2beta/audio/results/:id + /v1/user/balance)
 *   - ElevenLabs Sound Effects API (/v1/sound-generation + /v1/user/subscription)
 * Used in automated tests to verify real HTTP multipart, polling, headers, PCM-to-WAV wrapping, and auth checks.
 */
function createMockAudioProvidersServer(options = {}) {
  const expectedStabilityKey = options.stabilityKey || 'sk-stability-test-key-9999';
  const expectedElevenKey = options.elevenlabsKey || 'sk_eleven_test_key_8888';
  const pollPendingCount = Number.isInteger(options.pollPendingCount) ? options.pollPendingCount : 1;
  const generations = new Map();
  const requests = [];

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const bodyBuf = Buffer.concat(chunks);
      requests.push({ method: req.method, path: url.pathname + url.search, headers: req.headers, bytes: bodyBuf.length });

      // Stability AI: Balance
      if (url.pathname === '/v1/user/balance' && req.method === 'GET') {
        if (req.headers.authorization !== `Bearer ${expectedStabilityKey}`) {
          return sendJson(res, 401, { name: 'unauthorized', errors: ['Invalid API key'] });
        }
        return sendJson(res, 200, { credits: 420.5 });
      }

      // Stability AI: Stable Audio 3.0 Async Submit
      if (/^\/v2beta\/audio\/stable-audio\/(text-to-audio|audio-to-audio|inpaint)$/.test(url.pathname) && req.method === 'POST') {
        if (req.headers.authorization !== `Bearer ${expectedStabilityKey}`) {
          return sendJson(res, 401, { name: 'unauthorized', errors: ['Invalid Stability API key'] });
        }
        const ct = String(req.headers['content-type'] || '');
        if (!ct.includes('multipart/form-data')) {
          return sendJson(res, 400, { errors: ['Expected multipart/form-data'] });
        }
        const rawStr = bodyBuf.toString('utf8');
        const promptMatch = rawStr.match(/name="prompt"\r\n\r\n([\s\S]*?)\r\n--/);
        const prompt = promptMatch ? promptMatch[1] : 'mock stability audio';
        const fmtMatch = rawStr.match(/name="output_format"\r\n\r\n([^\r\n]+)/);
        const outputFormat = fmtMatch ? fmtMatch[1].trim() : 'wav';
        const id = crypto.randomBytes(16).toString('hex');
        const wav = synthesizeDemoAudio({ provider: 'stability', kind: 'bgm', category: 'exploration', prompt, duration: 4 });
        generations.set(id, { pollsLeft: pollPendingCount, wav, outputFormat, prompt });
        return sendJson(res, 202, { id });
      }

      // Stability AI: Result Polling
      const resMatch = url.pathname.match(/^\/v2beta\/audio\/results\/([a-f0-9]+)$/);
      if (resMatch && req.method === 'GET') {
        if (req.headers.authorization !== `Bearer ${expectedStabilityKey}`) {
          return sendJson(res, 401, { name: 'unauthorized', errors: ['Invalid Stability API key'] });
        }
        const entry = generations.get(resMatch[1]);
        if (!entry) return sendJson(res, 404, { errors: ['Generation ID not found'] });
        if (entry.pollsLeft > 0) {
          entry.pollsLeft -= 1;
          return sendJson(res, 202, { status: 'in-progress' });
        }
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Content-Length': entry.wav.length,
          seed: '12345',
          'finish-reason': 'SUCCESS',
        });
        return res.end(entry.wav);
      }

      // ElevenLabs: Subscription
      if (url.pathname === '/v1/user/subscription' && req.method === 'GET') {
        if (req.headers['xi-api-key'] !== expectedElevenKey) {
          return sendJson(res, 401, { detail: { status: 'invalid_api_key', message: 'Invalid ElevenLabs key' } });
        }
        return sendJson(res, 200, { tier: 'creator', status: 'active', character_count: 12500, character_limit: 100000 });
      }

      // ElevenLabs: Sound Generation
      if (url.pathname === '/v1/sound-generation' && req.method === 'POST') {
        if (req.headers['xi-api-key'] !== expectedElevenKey) {
          return sendJson(res, 401, { detail: { status: 'invalid_api_key', message: 'Invalid ElevenLabs key' } });
        }
        let payload;
        try { payload = JSON.parse(bodyBuf.toString('utf8')); } catch { return sendJson(res, 400, { detail: 'Bad JSON' }); }
        if (!payload.text) return sendJson(res, 422, { detail: 'text is required' });
        const outFmt = url.searchParams.get('output_format') || 'mp3_44100_128';
        const wav = synthesizeDemoAudio({
          provider: 'elevenlabs',
          kind: 'sfx',
          category: 'combat',
          prompt: payload.text,
          duration: payload.duration_seconds || 0.8,
        });

        if (outFmt.startsWith('pcm_')) {
          // Strip 44-byte WAV header and return mono raw 16-bit LE PCM to test client WAV-wrapping
          const stereoPcm = wav.subarray(44);
          const monoSamples = Math.floor(stereoPcm.length / 4);
          const monoPcm = Buffer.allocUnsafe(monoSamples * 2);
          for (let i = 0; i < monoSamples; i++) {
            monoPcm.writeInt16LE(stereoPcm.readInt16LE(i * 4), i * 2);
          }
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': monoPcm.length,
            'request-id': 'el_req_pcm_001',
            'character-cost': '40',
          });
          return res.end(monoPcm);
        }

        // Return WAV or synthetic valid MP3 frame payload (WAV passes audio-codec validator cleanly; also test real MP3 sync header)
        const fakeMp3Frame = Buffer.alloc(2048);
        // Valid ID3v2 header + MPEG1 Layer3 128kbps 44.1kHz stereo frame sync
        fakeMp3Frame.write('ID3', 0, 'ascii');
        fakeMp3Frame[3] = 3; // ID3v2.3
        fakeMp3Frame[10] = 0xff;
        fakeMp3Frame[11] = 0xfb;
        fakeMp3Frame[12] = 0x90;
        fakeMp3Frame[13] = 0x00;
        res.writeHead(200, {
          'Content-Type': 'audio/mpeg',
          'Content-Length': fakeMp3Frame.length,
          'request-id': 'el_req_mp3_001',
          'character-cost': '40',
        });
        return res.end(fakeMp3Frame);
      }

      sendJson(res, 404, { error: `Mock route not found: ${req.method} ${url.pathname}` });
    });
  });

  return {
    server,
    requests,
    async listen() {
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      return { port, baseUrl: `http://127.0.0.1:${port}` };
    },
    async close() {
      await new Promise(resolve => server.close(resolve));
    },
  };
}

module.exports = {
  createAudioLabHandler,
  createMockAudioProvidersServer,
  isDirectLoopbackRequest,
  parseDotEnvFile,
  maskApiKey,
  wrapPcmAsWav,
};
