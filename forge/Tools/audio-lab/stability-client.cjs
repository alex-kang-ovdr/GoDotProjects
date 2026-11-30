'use strict';

// Stability AI — Stable Audio 3.0 REST API Client (Zero-Dependency Node 24)
// Endpoints:
//   POST /v2beta/audio/stable-audio/text-to-audio   (multipart/form-data -> 202 { id })
//   POST /v2beta/audio/stable-audio/audio-to-audio  (multipart/form-data -> 202 { id })
//   POST /v2beta/audio/stable-audio/inpaint         (multipart/form-data -> 202 { id })
//   GET  /v2beta/audio/results/{id}                 (202 in-progress -> 200 audio bytes or JSON base64)
//   GET  /v1/user/balance                           (200 { credits })

const DEFAULT_STABILITY_BASE_URL = 'https://api.stability.ai';
const DEFAULT_STABILITY_MODEL = 'stable-audio-3';

function maskApiKey(key) {
  const s = String(key || '').trim();
  if (!s) return '';
  if (s.length <= 10) return `${s.slice(0, 2)}••••${s.slice(-2)}`;
  return `${s.slice(0, 5)}••••${s.slice(-4)}`;
}

function isPrivateOrLoopbackHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '0.0.0.0') return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  if (/^(fc|fd|fe80:)/i.test(h)) return true;
  return false;
}

function normalizeStabilityBaseUrl(rawUrl, options = {}) {
  const allowLoopbackMock = Boolean(options.allowLoopbackMock);
  const value = String(rawUrl || DEFAULT_STABILITY_BASE_URL).trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw Object.assign(new Error('Invalid Stability API base URL'), { status: 400, code: 'INVALID_BASE_URL' });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error('Stability API base URL must not contain credentials'), { status: 400, code: 'INVALID_BASE_URL' });
  }
  if (parsed.protocol !== 'https:') {
    const isLoopbackHttp = allowLoopbackMock && parsed.protocol === 'http:' &&
      ['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ''));
    if (!isLoopbackHttp) {
      throw Object.assign(new Error('Stability API base URL must use HTTPS'), { status: 400, code: 'SSRF_BLOCKED' });
    }
  } else if (!allowLoopbackMock && isPrivateOrLoopbackHost(parsed.hostname)) {
    throw Object.assign(new Error('Private/loopback Stability API hosts are blocked'), { status: 400, code: 'SSRF_BLOCKED' });
  }
  return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function parseErrorBody(res) {
  try {
    const text = await res.text();
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed.errors) && parsed.errors.length) return parsed.errors.join('; ');
      return parsed.message || parsed.error || parsed.name || text.slice(0, 300);
    } catch {
      return text.slice(0, 300);
    }
  } catch {
    return `HTTP ${res.status}`;
  }
}

async function extractAudioResponse(res, fallbackFormat = 'mp3') {
  const ct = String(res.headers.get('content-type') || '').toLowerCase();
  const seedHeader = res.headers.get('seed');
  const finishHeader = res.headers.get('finish-reason');

  if (ct.includes('application/json')) {
    const data = await res.json();
    if (!data || typeof data.audio !== 'string' || !data.audio.length) {
      throw Object.assign(new Error('Stability API JSON response did not include base64 audio'), {
        status: 502,
        code: 'STABILITY_EMPTY_AUDIO',
      });
    }
    return {
      buffer: Buffer.from(data.audio, 'base64'),
      format: fallbackFormat === 'wav' ? 'wav' : 'mp3',
      seed: data.seed ?? (seedHeader ? Number(seedHeader) : null),
      finishReason: data.finish_reason || finishHeader || 'SUCCESS',
    };
  }

  const arrayBuf = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuf);
  const format = ct.includes('wav') ? 'wav' : (ct.includes('mpeg') || ct.includes('mp3') ? 'mp3' : fallbackFormat);
  return {
    buffer,
    format,
    seed: seedHeader ? Number(seedHeader) : null,
    finishReason: finishHeader || 'SUCCESS',
  };
}

function createStabilityClient(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const allowLoopbackMock = Boolean(options.allowLoopbackMock);
  const pollIntervalMs = Number(options.pollIntervalMs) > 0 ? Number(options.pollIntervalMs) : 2000;
  const maxPollMs = Number(options.maxPollMs) > 0 ? Number(options.maxPollMs) : 180000;

  let apiKey = String(options.apiKey || '').trim();
  let baseUrl = normalizeStabilityBaseUrl(options.baseUrl || DEFAULT_STABILITY_BASE_URL, { allowLoopbackMock });

  function configure(next = {}) {
    if (next.apiKey !== undefined) apiKey = String(next.apiKey || '').trim();
    if (next.baseUrl !== undefined && String(next.baseUrl || '').trim()) {
      baseUrl = normalizeStabilityBaseUrl(next.baseUrl, { allowLoopbackMock });
    }
  }

  function getConfig() {
    return {
      hasApiKey: Boolean(apiKey),
      maskedApiKey: maskApiKey(apiKey),
      baseUrl,
      defaultModel: DEFAULT_STABILITY_MODEL,
    };
  }

  function requireKey() {
    if (!apiKey) {
      throw Object.assign(new Error('STABILITY_API_KEY가 설정되지 않았습니다.'), {
        status: 400,
        code: 'STABILITY_KEY_MISSING',
      });
    }
    return apiKey;
  }

  async function getBalance({ signal } = {}) {
    const key = requireKey();
    const url = `${baseUrl}/v1/user/balance`;
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal,
    });
    if (!res.ok) {
      const msg = await parseErrorBody(res);
      throw Object.assign(new Error(`Stability balance failed (${res.status}): ${msg}`), {
        status: res.status,
        code: 'STABILITY_BALANCE_FAILED',
      });
    }
    const data = await res.json();
    return {
      credits: typeof data.credits === 'number' ? data.credits : null,
      raw: data,
    };
  }

  async function pollResult(generationId, { outputFormat = 'mp3', trace = [], onProgress, signal } = {}) {
    const key = requireKey();
    const pollUrl = `${baseUrl}/v2beta/audio/results/${encodeURIComponent(generationId)}`;
    const startedAt = Date.now();
    let attempt = 0;

    while (Date.now() - startedAt < maxPollMs) {
      attempt += 1;
      const res = await fetchImpl(pollUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: 'audio/*',
        },
        signal,
      });

      trace.push({
        ts: new Date().toISOString(),
        method: 'GET',
        url: pollUrl,
        status: res.status,
        attempt,
        headers: { Authorization: `Bearer ${maskApiKey(key)}`, Accept: 'audio/*' },
      });

      if (res.status === 202) {
        if (typeof onProgress === 'function') {
          const pct = Math.min(92, 22 + attempt * 10);
          onProgress(pct, `Stable Audio 3.0 렌더링 대기 중… (폴링 #${attempt})`);
        }
        await delay(pollIntervalMs, signal);
        continue;
      }

      if (res.status === 200) {
        if (typeof onProgress === 'function') {
          onProgress(96, '오디오 스트림 수신 및 무결성 검증 중…');
        }
        const extracted = await extractAudioResponse(res, outputFormat);
        return { ...extracted, generationId, trace };
      }

      const errMsg = await parseErrorBody(res);
      throw Object.assign(new Error(`Stability poll failed (${res.status}): ${errMsg}`), {
        status: res.status,
        code: 'STABILITY_POLL_FAILED',
        trace,
      });
    }

    throw Object.assign(new Error(`Stability generation timed out after ${maxPollMs}ms`), {
      status: 504,
      code: 'STABILITY_TIMEOUT',
      trace,
    });
  }

  async function submitAudioJob(operation, params = {}, hooks = {}) {
    const key = requireKey();
    const validOps = {
      'text-to-audio': '/v2beta/audio/stable-audio/text-to-audio',
      'audio-to-audio': '/v2beta/audio/stable-audio/audio-to-audio',
      inpaint: '/v2beta/audio/stable-audio/inpaint',
    };
    const endpointPath = validOps[operation];
    if (!endpointPath) {
      throw Object.assign(new Error(`Unsupported Stability audio operation: ${operation}`), {
        status: 400,
        code: 'INVALID_OPERATION',
      });
    }

    const prompt = String(params.prompt || '').trim();
    if (!prompt || prompt.length > 10000) {
      throw Object.assign(new Error('prompt is required (1~10000 chars)'), { status: 400, code: 'INVALID_PROMPT' });
    }

    const outputFormat = params.outputFormat === 'wav' ? 'wav' : 'mp3';
    const model = String(params.model || DEFAULT_STABILITY_MODEL).trim() || DEFAULT_STABILITY_MODEL;

    const form = new FormData();
    form.append('prompt', prompt);
    form.append('model', model);
    form.append('output_format', outputFormat);

    const requestSummary = { prompt, model, output_format: outputFormat };

    if (operation === 'text-to-audio') {
      const duration = Number(params.duration);
      if (Number.isFinite(duration) && duration > 0) {
        const clamped = Math.min(380, Math.max(1, duration));
        form.append('duration', String(clamped));
        requestSummary.duration = clamped;
      }
    }

    if (operation === 'audio-to-audio' || operation === 'inpaint') {
      if (!Buffer.isBuffer(params.audioBuffer) || params.audioBuffer.length < 64) {
        throw Object.assign(new Error(`${operation} requires a source audio file (MP3 or WAV)`), {
          status: 400,
          code: 'SOURCE_AUDIO_REQUIRED',
        });
      }
      const mimeType = params.audioMime || (params.audioFileName?.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg');
      const fileName = params.audioFileName || (mimeType === 'audio/wav' ? 'source.wav' : 'source.mp3');
      form.append('audio', new Blob([params.audioBuffer], { type: mimeType }), fileName);
      requestSummary.audio = `${fileName} (${params.audioBuffer.length} bytes)`;
    }

    if (operation === 'audio-to-audio' && params.strength !== undefined && params.strength !== null && params.strength !== '') {
      const strength = Math.min(1, Math.max(0, Number(params.strength)));
      if (Number.isFinite(strength)) {
        form.append('strength', String(strength));
        requestSummary.strength = strength;
      }
    }

    if (operation === 'inpaint') {
      if (params.maskStart !== undefined && params.maskStart !== null && params.maskStart !== '') {
        const ms = Math.max(0, Number(params.maskStart));
        if (Number.isFinite(ms)) {
          form.append('mask_start', String(ms));
          requestSummary.mask_start = ms;
        }
      }
      if (params.maskEnd !== undefined && params.maskEnd !== null && params.maskEnd !== '') {
        const me = Math.min(380, Math.max(1, Number(params.maskEnd)));
        if (Number.isFinite(me)) {
          form.append('mask_end', String(me));
          requestSummary.mask_end = me;
        }
      }
    }

    if (params.seed !== undefined && params.seed !== null && params.seed !== '') {
      const seed = Math.floor(Number(params.seed));
      if (Number.isInteger(seed) && seed >= 0 && seed <= 4294967294) {
        form.append('seed', String(seed));
        requestSummary.seed = seed;
      }
    }

    if (params.steps !== undefined && params.steps !== null && params.steps !== '') {
      const steps = Math.floor(Number(params.steps));
      if (Number.isInteger(steps) && steps >= 4 && steps <= 150) {
        form.append('steps', String(steps));
        requestSummary.steps = steps;
      }
    }

    if (params.cfgScale !== undefined && params.cfgScale !== null && params.cfgScale !== '') {
      const cfg = Number(params.cfgScale);
      if (Number.isFinite(cfg) && cfg >= 1 && cfg <= 25) {
        form.append('cfg_scale', String(cfg));
        requestSummary.cfg_scale = cfg;
      }
    }

    if (params.promptUpscaling === true) {
      form.append('prompt_upscaling', 'true');
      requestSummary.prompt_upscaling = true;
    }

    const url = `${baseUrl}${endpointPath}`;
    const trace = [];
    if (typeof hooks.onProgress === 'function') {
      hooks.onProgress(12, `Stable Audio 3.0 (${operation}) 요청 전송 중…`);
    }

    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'audio/*',
      },
      body: form,
      signal: hooks.signal,
    });

    trace.push({
      ts: new Date().toISOString(),
      method: 'POST',
      url,
      status: res.status,
      headers: { Authorization: `Bearer ${maskApiKey(key)}`, Accept: 'audio/*' },
      requestSummary,
    });

    // Async 202 Accepted -> poll /v2beta/audio/results/{id}
    if (res.status === 202) {
      const body = await res.json();
      const generationId = String(body?.id || '').trim();
      if (!generationId) {
        throw Object.assign(new Error('Stability 202 response missing generation id'), {
          status: 502,
          code: 'STABILITY_MISSING_ID',
          trace,
        });
      }
      if (typeof hooks.onProgress === 'function') {
        hooks.onProgress(20, `생성 작업 접수됨 (ID: ${generationId.slice(0, 12)}…)`);
      }
      return await pollResult(generationId, {
        outputFormat,
        trace,
        onProgress: hooks.onProgress,
        signal: hooks.signal,
      });
    }

    // Immediate 200 OK (some endpoints/proxies return direct audio)
    if (res.status === 200) {
      const extracted = await extractAudioResponse(res, outputFormat);
      return { ...extracted, generationId: null, trace };
    }

    const errMsg = await parseErrorBody(res);
    throw Object.assign(new Error(`Stability API error (${res.status}): ${errMsg}`), {
      status: res.status,
      code: 'STABILITY_API_ERROR',
      trace,
    });
  }

  return {
    configure,
    getConfig,
    getBalance,
    textToAudio: (params, hooks) => submitAudioJob('text-to-audio', params, hooks),
    audioToAudio: (params, hooks) => submitAudioJob('audio-to-audio', params, hooks),
    inpaint: (params, hooks) => submitAudioJob('inpaint', params, hooks),
    submitAudioJob,
  };
}

module.exports = {
  DEFAULT_STABILITY_BASE_URL,
  DEFAULT_STABILITY_MODEL,
  maskApiKey,
  normalizeStabilityBaseUrl,
  createStabilityClient,
};
