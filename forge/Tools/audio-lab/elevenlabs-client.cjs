'use strict';

// ElevenLabs — Sound Effects API Client (Zero-Dependency Node 24)
// Endpoints:
//   POST /v1/sound-generation?output_format=mp3_44100_128
//   GET  /v1/user/subscription
// Models:
//   eleven_text_to_sound_v3 (default — enhanced multi-part SFX prompt adherence)
//   eleven_text_to_sound_v2 (legacy / optimized seamless loop: true)

const { wrapPcmAsWav } = require('./audio-codec.cjs');
const { maskApiKey } = require('./stability-client.cjs');

const DEFAULT_ELEVENLABS_BASE_URL = 'https://api.elevenlabs.io';
const DEFAULT_ELEVENLABS_MODEL = 'eleven_text_to_sound_v3';
const ALLOWED_ELEVENLABS_MODELS = new Set(['eleven_text_to_sound_v3', 'eleven_text_to_sound_v2']);
const OUTPUT_FORMAT_MAP = {
  mp3_44100_128: { api: 'mp3_44100_128', ext: 'mp3', mime: 'audio/mpeg', pcmSampleRate: 0 },
  mp3_44100_192: { api: 'mp3_44100_192', ext: 'mp3', mime: 'audio/mpeg', pcmSampleRate: 0 },
  pcm_44100: { api: 'pcm_44100', ext: 'wav', mime: 'audio/wav', pcmSampleRate: 44100 },
  pcm_24000: { api: 'pcm_24000', ext: 'wav', mime: 'audio/wav', pcmSampleRate: 24000 },
};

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

function normalizeElevenLabsBaseUrl(rawUrl, options = {}) {
  const allowLoopbackMock = Boolean(options.allowLoopbackMock);
  const value = String(rawUrl || DEFAULT_ELEVENLABS_BASE_URL).trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw Object.assign(new Error('Invalid ElevenLabs API base URL'), { status: 400, code: 'INVALID_BASE_URL' });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error('ElevenLabs API base URL must not contain credentials'), { status: 400, code: 'INVALID_BASE_URL' });
  }
  if (parsed.protocol !== 'https:') {
    const isLoopbackHttp = allowLoopbackMock && parsed.protocol === 'http:' &&
      ['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ''));
    if (!isLoopbackHttp) {
      throw Object.assign(new Error('ElevenLabs API base URL must use HTTPS'), { status: 400, code: 'SSRF_BLOCKED' });
    }
  } else if (!allowLoopbackMock && isPrivateOrLoopbackHost(parsed.hostname)) {
    throw Object.assign(new Error('Private/loopback ElevenLabs API hosts are blocked'), { status: 400, code: 'SSRF_BLOCKED' });
  }
  return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
}

async function parseElevenError(res) {
  try {
    const text = await res.text();
    try {
      const parsed = JSON.parse(text);
      if (parsed.detail && typeof parsed.detail === 'object') {
        return parsed.detail.message || parsed.detail.status || JSON.stringify(parsed.detail).slice(0, 260);
      }
      if (typeof parsed.detail === 'string') return parsed.detail;
      return parsed.message || parsed.error || text.slice(0, 260);
    } catch {
      return text.slice(0, 260);
    }
  } catch {
    return `HTTP ${res.status}`;
  }
}

function createElevenLabsClient(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const allowLoopbackMock = Boolean(options.allowLoopbackMock);

  let apiKey = String(options.apiKey || '').trim();
  let baseUrl = normalizeElevenLabsBaseUrl(options.baseUrl || DEFAULT_ELEVENLABS_BASE_URL, { allowLoopbackMock });

  function configure(next = {}) {
    if (next.apiKey !== undefined) apiKey = String(next.apiKey || '').trim();
    if (next.baseUrl !== undefined && String(next.baseUrl || '').trim()) {
      baseUrl = normalizeElevenLabsBaseUrl(next.baseUrl, { allowLoopbackMock });
    }
  }

  function getConfig() {
    return {
      hasApiKey: Boolean(apiKey),
      maskedApiKey: maskApiKey(apiKey),
      baseUrl,
      defaultModel: DEFAULT_ELEVENLABS_MODEL,
    };
  }

  function requireKey() {
    if (!apiKey) {
      throw Object.assign(new Error('ELEVENLABS_API_KEY가 설정되지 않았습니다.'), {
        status: 400,
        code: 'ELEVENLABS_KEY_MISSING',
      });
    }
    return apiKey;
  }

  async function getSubscription({ signal } = {}) {
    const key = requireKey();
    const url = `${baseUrl}/v1/user/subscription`;
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: {
        'xi-api-key': key,
        Accept: 'application/json',
      },
      signal,
    });
    if (!res.ok) {
      const msg = await parseElevenError(res);
      throw Object.assign(new Error(`ElevenLabs subscription failed (${res.status}): ${msg}`), {
        status: res.status,
        code: 'ELEVENLABS_SUBSCRIPTION_FAILED',
      });
    }
    const data = await res.json();
    const count = Number(data.character_count);
    const limit = Number(data.character_limit);
    return {
      tier: data.tier || 'unknown',
      status: data.status || 'active',
      characterCount: Number.isFinite(count) ? count : null,
      characterLimit: Number.isFinite(limit) ? limit : null,
      remainingCharacters: Number.isFinite(count) && Number.isFinite(limit) ? Math.max(0, limit - count) : null,
    };
  }

  async function generateSoundEffect(params = {}, hooks = {}) {
    const key = requireKey();
    const text = String(params.text || params.prompt || '').trim();
    if (!text || text.length > 450) {
      throw Object.assign(new Error('ElevenLabs SFX text must be 1~450 characters'), {
        status: 400,
        code: 'INVALID_PROMPT',
      });
    }

    const requestedModel = String(params.modelId || DEFAULT_ELEVENLABS_MODEL).trim();
    const modelId = ALLOWED_ELEVENLABS_MODELS.has(requestedModel) ? requestedModel : DEFAULT_ELEVENLABS_MODEL;
    const loop = Boolean(params.loop);
    // ElevenLabs seamless loop flag is specifically optimized on v2; keep user choice or respect autoLoopV2
    const effectiveModelId = loop && params.autoLoopV2 !== false ? 'eleven_text_to_sound_v2' : modelId;

    const fmtSpec = OUTPUT_FORMAT_MAP[params.outputFormat] || OUTPUT_FORMAT_MAP.mp3_44100_128;

    const payload = {
      text,
      model_id: effectiveModelId,
      prompt_influence: 0.3,
    };

    if (params.promptInfluence !== undefined && params.promptInfluence !== null && params.promptInfluence !== '') {
      const pi = Number(params.promptInfluence);
      if (Number.isFinite(pi)) {
        payload.prompt_influence = Number(Math.min(1, Math.max(0, pi)).toFixed(2));
      }
    }

    if (params.durationSeconds !== undefined && params.durationSeconds !== null && params.durationSeconds !== '' && params.durationSeconds !== 'auto') {
      const dur = Number(params.durationSeconds);
      if (Number.isFinite(dur) && dur > 0) {
        const minDur = effectiveModelId === 'eleven_text_to_sound_v3' ? 0.1 : 0.5;
        payload.duration_seconds = Number(Math.min(30, Math.max(minDur, dur)).toFixed(2));
      }
    }

    if (loop) {
      payload.loop = true;
    }

    const url = `${baseUrl}/v1/sound-generation?output_format=${encodeURIComponent(fmtSpec.api)}`;
    const trace = [];
    if (typeof hooks.onProgress === 'function') {
      hooks.onProgress(20, `ElevenLabs SFX (${effectiveModelId}) 생성 요청 중…`);
    }

    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'xi-api-key': key,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg, application/octet-stream, */*',
      },
      body: JSON.stringify(payload),
      signal: hooks.signal,
    });

    trace.push({
      ts: new Date().toISOString(),
      method: 'POST',
      url,
      status: res.status,
      headers: { 'xi-api-key': maskApiKey(key), 'Content-Type': 'application/json' },
      requestSummary: payload,
    });

    if (!res.ok) {
      const errMsg = await parseElevenError(res);
      throw Object.assign(new Error(`ElevenLabs SFX error (${res.status}): ${errMsg}`), {
        status: res.status,
        code: 'ELEVENLABS_API_ERROR',
        trace,
      });
    }

    const rawBuffer = Buffer.from(await res.arrayBuffer());
    if (rawBuffer.length < 64) {
      throw Object.assign(new Error('ElevenLabs SFX returned an empty audio stream'), {
        status: 502,
        code: 'ELEVENLABS_EMPTY_AUDIO',
        trace,
      });
    }

    let finalBuffer = rawBuffer;
    let format = fmtSpec.ext;
    // Wrap raw PCM responses from ElevenLabs into a standard RIFF WAV container so browsers & Godot play them directly
    if (fmtSpec.pcmSampleRate > 0) {
      const alreadyWav = rawBuffer.length >= 12 && rawBuffer.toString('ascii', 0, 4) === 'RIFF';
      finalBuffer = alreadyWav
        ? rawBuffer
        : wrapPcmAsWav(rawBuffer, { sampleRate: fmtSpec.pcmSampleRate, channels: 1, bitsPerSample: 16 });
      format = 'wav';
    }

    if (typeof hooks.onProgress === 'function') {
      hooks.onProgress(95, 'SFX 오디오 수신 및 검증 완료');
    }

    return {
      buffer: finalBuffer,
      format,
      modelId: effectiveModelId,
      apiOutputFormat: fmtSpec.api,
      requestId: res.headers.get('request-id') || null,
      characterCost: res.headers.get('character-cost') ? Number(res.headers.get('character-cost')) : null,
      trace,
    };
  }

  return {
    configure,
    getConfig,
    getSubscription,
    generateSoundEffect,
  };
}

module.exports = {
  DEFAULT_ELEVENLABS_BASE_URL,
  DEFAULT_ELEVENLABS_MODEL,
  OUTPUT_FORMAT_MAP,
  normalizeElevenLabsBaseUrl,
  createElevenLabsClient,
};
