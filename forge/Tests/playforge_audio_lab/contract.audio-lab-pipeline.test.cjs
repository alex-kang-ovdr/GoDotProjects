'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { CATEGORIES, PRESETS, MIXER_SLOTS, buildEnhancedPrompt } = require('../../Tools/audio-lab/audio-presets.cjs');
const { validateAudioBuffer, synthesizeDemoAudio, wrapPcmAsWav } = require('../../Tools/audio-lab/audio-codec.cjs');
const { createStabilityClient, normalizeStabilityBaseUrl, maskApiKey } = require('../../Tools/audio-lab/stability-client.cjs');
const { createElevenLabsClient, normalizeElevenLabsBaseUrl } = require('../../Tools/audio-lab/elevenlabs-client.cjs');
const { createMockAudioProvidersServer } = require('../../Tools/audio-lab/audio-lab-manager.cjs');
const { createStandaloneAudioLabServer } = require('../../Tools/audio-lab/standalone-server.cjs');
const { createServer } = require('../../server.cjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function rawHttpRequest(urlStr, options = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: options.method || 'GET',
      headers: options.headers || {},
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

test('AudioLab presets cover exploration/building/combat BGM & ambience (Stable) and short game SFX (ElevenLabs)', () => {
  assert.equal(CATEGORIES.length, 4);
  for (const cat of ['exploration', 'building', 'combat']) {
    assert.ok(PRESETS.some(p => p.provider === 'stability' && p.kind === 'bgm' && p.category === cat), `missing ${cat} BGM`);
    assert.ok(PRESETS.some(p => p.provider === 'stability' && p.kind === 'ambience' && p.category === cat), `missing ${cat} ambience`);
    assert.ok(PRESETS.some(p => p.provider === 'elevenlabs' && p.kind === 'sfx' && p.category === cat), `missing ${cat} SFX`);
  }
  assert.ok(PRESETS.some(p => p.provider === 'elevenlabs' && p.category === 'ui'), 'missing UI SFX preset');
  assert.ok(MIXER_SLOTS.length >= 15, 'expected 6 state slots + 9 SFX pads');

  const enhancedBgm = buildEnhancedPrompt({
    provider: 'stability',
    kind: 'bgm',
    prompt: 'Epic boss fight orchestral percussion',
    bpm: 148,
    musicalKey: 'C Minor',
    loopFriendly: true,
  });
  assert.match(enhancedBgm, /148 BPM/);
  assert.match(enhancedBgm, /C Minor/);
  assert.match(enhancedBgm, /loop/i);

  const longSfx = 'A'.repeat(448);
  const enhancedSfx = buildEnhancedPrompt({ provider: 'elevenlabs', kind: 'sfx', prompt: longSfx, dryMix: true });
  assert.ok(enhancedSfx.length <= 450, 'ElevenLabs SFX prompt must stay <= 450 chars');
});

test('AudioLab codec validates WAV/MP3, wraps raw PCM to RIFF WAV, and synthesizes distinct playable demo WAVs', () => {
  const rawPcm = Buffer.alloc(4410 * 2); // 0.1s 44.1kHz mono 16-bit
  for (let i = 0; i < 4410; i++) {
    rawPcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / 44100) * 16000), i * 2);
  }
  const wrapped = wrapPcmAsWav(rawPcm, { sampleRate: 44100, channels: 1, bitsPerSample: 16 });
  const wrappedMeta = validateAudioBuffer(wrapped);
  assert.equal(wrappedMeta.format, 'wav');
  assert.equal(wrappedMeta.sampleRate, 44100);
  assert.equal(wrappedMeta.channels, 1);
  assert.ok(Math.abs(wrappedMeta.durationSec - 0.1) < 0.01);

  for (const spec of [
    { provider: 'stability', kind: 'bgm', category: 'exploration', prompt: 'Ancient forest', bpm: 92, duration: 5 },
    { provider: 'stability', kind: 'bgm', category: 'building', prompt: 'Cozy workshop', bpm: 110, duration: 5 },
    { provider: 'stability', kind: 'bgm', category: 'combat', prompt: 'Boss fight', bpm: 145, duration: 5 },
    { provider: 'stability', kind: 'ambience', category: 'exploration', prompt: 'Cave droplets', duration: 4 },
    { provider: 'elevenlabs', kind: 'sfx', category: 'combat', prompt: 'Steel sword whoosh', duration: 0.7 },
    { provider: 'elevenlabs', kind: 'sfx', category: 'combat', prompt: 'Metallic shield parry clang', duration: 0.9 },
    { provider: 'elevenlabs', kind: 'sfx', category: 'building', prompt: 'Block placement thud', duration: 0.8 },
  ]) {
    const wav = synthesizeDemoAudio(spec);
    const info = validateAudioBuffer(wav);
    assert.equal(info.format, 'wav');
    assert.equal(info.sampleRate, 44100);
    assert.equal(info.channels, 2);
    assert.ok(info.durationSec >= 0.5, `expected positive duration for ${spec.prompt}`);
    assert.match(info.sha256, /^[a-f0-9]{64}$/);
  }

  assert.throws(() => validateAudioBuffer(Buffer.from('tiny')), { code: 'AUDIO_TOO_SMALL' });
  assert.throws(() => validateAudioBuffer(Buffer.alloc(256, 0x20)), { code: 'UNSUPPORTED_AUDIO_HEADER' });
});

test('AudioLab enforces SSRF URL blocking and API key masking', () => {
  assert.equal(maskApiKey('sk-stability-secret-123456'), 'sk-st••••3456');
  assert.equal(maskApiKey(''), '');

  assert.throws(() => normalizeStabilityBaseUrl('http://api.stability.ai'), { code: 'SSRF_BLOCKED' });
  assert.throws(() => normalizeStabilityBaseUrl('https://169.254.169.254/latest'), { code: 'SSRF_BLOCKED' });
  assert.throws(() => normalizeStabilityBaseUrl('https://127.0.0.1:8443'), { code: 'SSRF_BLOCKED' });
  assert.throws(() => normalizeElevenLabsBaseUrl('http://127.0.0.1:8080'), { code: 'SSRF_BLOCKED' });
  assert.throws(() => normalizeElevenLabsBaseUrl('https://10.0.0.1'), { code: 'SSRF_BLOCKED' });

  assert.equal(normalizeStabilityBaseUrl('https://api.stability.ai/'), 'https://api.stability.ai');
  assert.equal(
    normalizeStabilityBaseUrl('http://127.0.0.1:9999/', { allowLoopbackMock: true }),
    'http://127.0.0.1:9999'
  );
});

test('Live wire protocol: Stable Audio 3.0 async 202 polling (text/audio-to-audio/inpaint) & ElevenLabs SFX v3/v2 + PCM WAV wrap', async () => {
  const mock = createMockAudioProvidersServer({
    stabilityKey: 'sk-stab-live-9999',
    elevenlabsKey: 'sk_el_live_8888',
    pollPendingCount: 1,
  });
  const { baseUrl } = await mock.listen();

  try {
    const stClient = createStabilityClient({
      apiKey: 'sk-stab-live-9999',
      baseUrl,
      allowLoopbackMock: true,
      pollIntervalMs: 15,
    });
    const elClient = createElevenLabsClient({
      apiKey: 'sk_el_live_8888',
      baseUrl,
      allowLoopbackMock: true,
    });

    // 1. Stability balance + text-to-audio 202 -> 202 -> 200
    const balance = await stClient.getBalance();
    assert.equal(balance.credits, 420.5);

    const stRes = await stClient.textToAudio({
      prompt: 'Lush ancient forest exploration BGM, 92 BPM',
      duration: 30,
      outputFormat: 'wav',
      seed: 42,
    });
    assert.equal(stRes.format, 'wav');
    assert.equal(stRes.seed, 12345);
    assert.equal(validateAudioBuffer(stRes.buffer).format, 'wav');
    assert.ok(stRes.trace.length >= 3, 'expected POST 202 + GET 202 + GET 200 trace entries');
    assert.equal(stRes.trace[0].status, 202);
    assert.equal(stRes.trace.at(-1).status, 200);
    assert.ok(!JSON.stringify(stRes.trace).includes('sk-stab-live-9999'), 'Stability API key must never appear raw in trace');

    // 2. Stability audio-to-audio & inpaint with source WAV
    const a2a = await stClient.audioToAudio({
      prompt: 'Transform into intense combat orchestral remix',
      audioBuffer: stRes.buffer,
      audioFileName: 'forest.wav',
      strength: 0.7,
      outputFormat: 'wav',
    });
    assert.equal(validateAudioBuffer(a2a.buffer).format, 'wav');

    const inp = await stClient.inpaint({
      prompt: 'Add triumphant brass bridge',
      audioBuffer: stRes.buffer,
      audioFileName: 'forest.wav',
      maskStart: 2,
      maskEnd: 4,
      outputFormat: 'wav',
    });
    assert.equal(validateAudioBuffer(inp.buffer).format, 'wav');

    // 3. ElevenLabs subscription + SFX v3 MP3 + PCM WAV auto-wrap + Loop auto-v2
    const sub = await elClient.getSubscription();
    assert.equal(sub.tier, 'creator');
    assert.equal(sub.remainingCharacters, 87500);

    const mp3Sfx = await elClient.generateSoundEffect({
      text: 'Sharp steel sword slash whoosh',
      modelId: 'eleven_text_to_sound_v3',
      durationSeconds: 0.7,
      promptInfluence: 0.5,
      outputFormat: 'mp3_44100_128',
    });
    assert.equal(mp3Sfx.format, 'mp3');
    assert.equal(mp3Sfx.modelId, 'eleven_text_to_sound_v3');
    assert.equal(validateAudioBuffer(mp3Sfx.buffer).format, 'mp3');
    assert.ok(!JSON.stringify(mp3Sfx.trace).includes('sk_el_live_8888'), 'ElevenLabs API key must never appear raw in trace');

    const pcmSfx = await elClient.generateSoundEffect({
      text: 'Heavy stone block placement thud',
      modelId: 'eleven_text_to_sound_v3',
      durationSeconds: 0.8,
      outputFormat: 'pcm_44100',
      loop: true,
    });
    assert.equal(pcmSfx.format, 'wav', 'pcm_44100 must be auto-wrapped into RIFF WAV');
    assert.equal(pcmSfx.modelId, 'eleven_text_to_sound_v2', 'loop: true should auto-select v2 loop model');
    const pcmMeta = validateAudioBuffer(pcmSfx.buffer);
    assert.equal(pcmMeta.format, 'wav');
    assert.equal(pcmMeta.sampleRate, 44100);
  } finally {
    await mock.close();
  }
});

test('PlayForge server mounts /api/audio-lab/*, enforces loopback-only config, generates BGM/Ambience/SFX, streams Range 206, and exports pack.json', async () => {
  const storageDir = makeTempDir('playforge-audiolab-test-');
  const workspaceDir = makeTempDir('playforge-audiolab-ws-');
  const mock = createMockAudioProvidersServer({
    stabilityKey: 'sk-stab-srv-1111',
    elevenlabsKey: 'sk_el_srv_2222',
    pollPendingCount: 0,
  });
  const { baseUrl: mockBaseUrl } = await mock.listen();

  const server = createServer({
    audioLabStorageDir: storageDir,
    platformWorkspace: workspaceDir,
    audioLabAllowLoopbackMock: true,
    audioLabPersistCredentials: false,
    audioLabLoadSavedCredentials: false,
    audioLabLoadDotEnv: false,
    stabilityMode: 'simulation',
    elevenlabsMode: 'simulation',
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. /audio-lab shortcut redirect + static UI HTML
    const redir = await rawHttpRequest(`${base}/audio-lab`);
    assert.equal(redir.status, 302);
    assert.equal(redir.headers.location, '/OfficialGodot/audio-lab.html');

    const page = await rawHttpRequest(`${base}/OfficialGodot/audio-lab.html`);
    assert.equal(page.status, 200);
    assert.match(page.body.toString('utf8'), /PlayForge AudioLab/);

    // 2. Status & Presets
    const statusRes = await fetch(`${base}/api/audio-lab/status`).then(r => r.json());
    assert.equal(statusRes.ok, true);
    assert.equal(statusRes.providers.stability.mode, 'simulation');
    assert.equal(statusRes.providers.elevenlabs.mode, 'simulation');

    // 3. Security: X-Forwarded-For must be blocked with 403 on POST /config
    const proxyBlocked = await rawHttpRequest(`${base}/api/audio-lab/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.10' },
      body: JSON.stringify({ stabilityApiKey: 'sk-evil' }),
    });
    assert.equal(proxyBlocked.status, 403);
    assert.equal(JSON.parse(proxyBlocked.body.toString('utf8')).code, 'LOCALHOST_ONLY');

    // 4. Simulation generation: Exploration BGM + Combat Ambience + ElevenLabs 3x SFX variations
    const bgmJob = await fetch(`${base}/api/audio-lab/jobs?sync=1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'stability',
        kind: 'bgm',
        category: 'exploration',
        title: '고대 숲 탐험 BGM',
        prompt: 'Ancient glowing forest exploration BGM',
        duration: 8,
        bpm: 92,
        assignSlot: 'exploration_bgm',
      }),
    }).then(r => r.json());
    assert.equal(bgmJob.ok, true);
    assert.equal(bgmJob.job.status, 'succeeded');
    assert.equal(bgmJob.job.assets.length, 1);
    const bgmAsset = bgmJob.job.assets[0];
    assert.equal(bgmAsset.mixerSlot, 'exploration_bgm');

    const sfxBatch = await fetch(`${base}/api/audio-lab/jobs?sync=1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'elevenlabs',
        kind: 'sfx',
        category: 'combat',
        title: '강철 검격',
        prompt: 'Sharp steel sword slash whoosh',
        duration: 0.7,
        variations: 3,
        assignSlot: 'sfx_pad_7',
      }),
    }).then(r => r.json());
    assert.equal(sfxBatch.ok, true);
    assert.equal(sfxBatch.job.assets.length, 3);
    assert.equal(sfxBatch.job.assets[0].mixerSlot, 'sfx_pad_7');

    // 5. HTTP Range (206 Partial Content) streaming on generated audio
    const rangeRes = await rawHttpRequest(`${base}${bgmAsset.audioUrl}`, {
      headers: { Range: 'bytes=0-127' },
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.body.length, 128);
    assert.equal(rangeRes.body.toString('ascii', 0, 4), 'RIFF');

    // 6. Direct loopback config switches both providers to Live against mock server
    const cfgOk = await fetch(`${base}/api/audio-lab/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stabilityApiKey: 'sk-stab-srv-1111',
        stabilityBaseUrl: mockBaseUrl,
        stabilityMode: 'live',
        elevenlabsApiKey: 'sk_el_srv_2222',
        elevenlabsBaseUrl: mockBaseUrl,
        elevenlabsMode: 'live',
      }),
    }).then(r => r.json());
    assert.equal(cfgOk.ok, true);
    assert.equal(cfgOk.providers.stability.mode, 'live');
    assert.equal(cfgOk.providers.elevenlabs.mode, 'live');

    const liveAccounts = await fetch(`${base}/api/audio-lab/accounts`).then(r => r.json());
    assert.equal(liveAccounts.stability.credits, 420.5);
    assert.equal(liveAccounts.elevenlabs.remainingCharacters, 87500);

    const liveStableJob = await fetch(`${base}/api/audio-lab/jobs?sync=1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'stability',
        kind: 'bgm',
        category: 'building',
        title: '라이브 거점 건설 BGM',
        prompt: 'Cozy base building marimba acoustic guitar',
        duration: 15,
        outputFormat: 'wav',
        assignSlot: 'building_bgm',
      }),
    }).then(r => r.json());
    assert.equal(liveStableJob.ok, true);
    assert.equal(liveStableJob.job.mode, 'live');

    const liveSfxJob = await fetch(`${base}/api/audio-lab/jobs?sync=1`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'elevenlabs',
        kind: 'sfx',
        category: 'building',
        title: '라이브 블록 배치',
        prompt: 'Heavy wooden building block placement thud',
        duration: 0.9,
        outputFormat: 'pcm_44100',
        assignSlot: 'sfx_pad_4',
      }),
    }).then(r => r.json());
    assert.equal(liveSfxJob.ok, true);
    assert.equal(liveSfxJob.job.mode, 'live');
    assert.equal(liveSfxJob.job.assets[0].format, 'wav');

    // 7. Pack JSON export & PATCH / DELETE asset
    const pack = await fetch(`${base}/api/audio-lab/pack.json`).then(r => r.json());
    assert.equal(pack.states.exploration.bgm.id, bgmAsset.id);
    assert.equal(pack.states.building.bgm.id, liveStableJob.job.assets[0].id);

    const patchRes = await fetch(`${base}/api/audio-lab/assets/${bgmAsset.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '수정된 탐험 BGM', mixerSlot: 'combat_bgm' }),
    }).then(r => r.json());
    assert.equal(patchRes.ok, true);
    assert.equal(patchRes.asset.mixerSlot, 'combat_bgm');

    const delRes = await fetch(`${base}/api/audio-lab/assets/${bgmAsset.id}`, { method: 'DELETE' }).then(r => r.json());
    assert.equal(delRes.ok, true);
  } finally {
    server.shutdown();
    await mock.close();
    fs.rmSync(storageDir, { recursive: true, force: true });
    fs.rmSync(workspaceDir, { recursive: true, force: true });
  }
});

test('Standalone AudioLab server boots cleanly and serves UI + API', async () => {
  const storageDir = makeTempDir('playforge-audiolab-standalone-');
  const { server } = createStandaloneAudioLabServer({
    storageDir,
    persistCredentials: false,
    loadSavedCredentials: false,
    loadDotEnv: false,
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const health = await fetch(`http://127.0.0.1:${port}/api/health`).then(r => r.json());
    assert.equal(health.ok, true);
    const rootRes = await rawHttpRequest(`http://127.0.0.1:${port}/`);
    assert.equal(rootRes.status, 302);
    assert.equal(rootRes.headers.location, '/OfficialGodot/audio-lab.html');
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(storageDir, { recursive: true, force: true });
  }
});
