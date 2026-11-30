/* HoS 2.57.1.98785 Restored Web Catalog Controller (v2: Isolated Effect Preview Sandbox) */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtBytes = (n) => n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : (n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B');

  let DATA = null;
  let glbViewer = null;
  let choreo3dViewer = null;
  let effectSandbox = null;
  let shaderLab = null;
  let currentModel = null;
  let currentChoreo = null;
  let activeChoreoHero = 'ALL';
  let audioCtx = null;
  let analyser = null;

  // ---------------------------------------------------------------------------
  // Tab Navigation (Cleanly resets active preview/audio on tab leave)
  // ---------------------------------------------------------------------------
  function switchTab(tabId) {
    if (tabId !== 'choreography' && effectSandbox) {
      effectSandbox.reset('tab-leave:' + tabId);
    }
    if (tabId !== 'sounds') {
      const ma = $('main-audio');
      if (ma && !ma.paused) { ma.pause(); ma.currentTime = 0; }
    }
    document.querySelectorAll('#main-tabs .tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + tabId));
    if (tabId === 'models' && !glbViewer) {
      initModelViewer();
    }
    if (tabId === 'shaders' && !shaderLab) {
      shaderLab = new window.ShaderLab($('shader-canvas'), $('shader-controls'));
      selectGodotShader(DATA.godot_shaders[0].id);
    }
  }

  document.querySelectorAll('#main-tabs .tab').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // ---------------------------------------------------------------------------
  // TAB: Overview Dashboard
  // ---------------------------------------------------------------------------
  function renderOverview() {
    const s = DATA.meta.summary;
    $('build-meta').textContent = `Build ${DATA.meta.sourceBuild} · 100% Offline WebGL2 & Isolated Effect Sandbox`;
    const kpis = [
      { lbl: '복원 영웅 (koKR)', val: s.heroes, sub: '582 스킬 · 1,941 특성' },
      { lbl: '이펙트 정의 (CEffect*)', val: s.effects.toLocaleString(), sub: `연출 블루프린트 ${DATA.choreographies.length}종` },
      { lbl: '비주얼 연출 (CActor*)', val: s.actors.toLocaleString(), sub: 'On Terms -> Send 트리거' },
      { lbl: '원본 셰이더 (.fx)', val: s.shaders_fx, sub: `+ Godot .gdshader ${s.shaders_godot}종` },
      { lbl: '3D · VFX 모델 (.glb)', val: s.models_glb, sub: `스켈레탈 애니메이션 ${s.animations_glb}종` },
      { lbl: 'VFX 스프라이트/스플랫 (.png)', val: s.vfx_textures_png || 0, sub: 'PAR_ 플립북 · PROJ · RIB_ 알파 합성' },
      { lbl: '사운드 이벤트 (CSound)', val: s.sounds_xml.toLocaleString(), sub: `즉시 재생 ${s.audio_playable}곡 (PCM16/OGG)` },
      { lbl: '변환 UI 아이콘 (.png)', val: s.icons_png, sub: 'DXT1/BGRA32 -> PNG' },
    ];
    $('kpi-grid').innerHTML = kpis.map(k => `
      <div class="kpi">
        <div class="lbl">${esc(k.lbl)}</div>
        <div class="val">${esc(k.val)}</div>
        <div class="sub">${esc(k.sub)}</div>
      </div>`).join('');

    $('eff-total-pill').textContent = `총 ${s.effects.toLocaleString()}개`;
    $('act-total-pill').textContent = `총 ${s.actors.toLocaleString()}개`;

    const renderBars = (el, mapObj) => {
      const entries = Object.entries(mapObj).slice(0, 12);
      const maxV = Math.max(1, ...entries.map(([, v]) => v));
      el.innerHTML = entries.map(([k, v]) => `
        <div class="bar-row">
          <div class="name" title="${esc(k)}">${esc(k)}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${(v / maxV * 100).toFixed(1)}%"></div></div>
          <div class="cnt">${v.toLocaleString()}</div>
        </div>`).join('');
    };
    renderBars($('chart-effects'), DATA.effect_type_counts);
    renderBars($('chart-actors'), DATA.actor_type_counts);

    const quicks = [
      { tab: 'choreography', action: () => selectChoreography('GuldanFelFlame', true), title: '⚡ 굴단 Q 지옥 불길 연출 (PAR_×3)', desc: '선택 즉시 이전 연출 완전 초기화 · Effect DAG + 3D VFX + WAV 싱크' },
      { tab: 'choreography', action: () => selectChoreography('DiabloApocalypse', true), title: '🔥 디아블로 R1 종말 연출 (PAR_×6)', desc: '전장 다중 룬 텔레그래프 -> 화염 기둥 동시 폭발 + 3D VFX' },
      { tab: 'choreography', action: () => selectChoreography('NovaPrecisionStrike', true), title: '🎯 노바 R2 정밀 타격 (43본 3D VFX)', desc: '궤도 레이저 조준 스플랫 -> 수직 빔 폭발 + 3D 애니메이션' },
      { tab: 'choreography', action: () => selectChoreography('JainaBlizzard', true), title: '❄️ 제이나 W 눈보라 (PAR_×5)', desc: '3연속 빙결 파동 낙하 + 실제 추출 BGRA 파티클 이미터' },
      { tab: 'models', action: () => loadModelById('storm_hero_guldan_base'), title: '🧊 굴단 3D 모델 (52종 애니메이션)', desc: '116본 리깅 · 1024² PBR 텍스처 · Stand/Walk/Attack/Spell' },
      { tab: 'shaders', action: () => { switchTab('shaders'); selectGodotShader('hos_cloaking_stealth'); }, title: '🎨 은신(Cloak) · 충격파 셰이더 랩', desc: '원본 84종 Blizzard .fx + 실시간 WebGL2 & Godot 4.7 .gdshader' },
    ];
    $('quick-grid').innerHTML = quicks.map((q, i) => `
      <button class="quick-card" data-qi="${i}">
        <strong>${esc(q.title)}</strong>
        <span class="muted">${esc(q.desc)}</span>
      </button>`).join('');
    $('quick-grid').querySelectorAll('.quick-card').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = quicks[Number(btn.dataset.qi)];
        switchTab(q.tab);
        setTimeout(() => q.action(), 40);
      });
    });
  }

  // ---------------------------------------------------------------------------
  // TAB: 3D / VFX / Animations Viewer (Full GPU Disposal on Switch)
  // ---------------------------------------------------------------------------
  let activeModelFilter = 'ALL';

  function initModelViewer() {
    try {
      glbViewer = new window.GlbWebGL2Viewer($('glb-canvas'));
    } catch (e) {
      $('viewer-overlay').textContent = 'WebGL2 초기화 실패: ' + e.message;
      return;
    }
    glbViewer.onTimeUpdate = (t, dur) => {
      $('anim-time').textContent = `${t.toFixed(2)}s / ${dur.toFixed(2)}s`;
      if (dur > 0) $('anim-scrub').value = Math.round((t / dur) * 1000);
    };

    $('anim-select').addEventListener('change', () => glbViewer.setAnimation(Number($('anim-select').value)));
    $('btn-play').addEventListener('click', () => {
      glbViewer.playing = !glbViewer.playing;
      $('btn-play').textContent = glbViewer.playing ? '일시정지' : '재생';
    });
    $('anim-speed').addEventListener('input', () => {
      glbViewer.speed = parseFloat($('anim-speed').value);
      $('anim-speed-val').textContent = glbViewer.speed.toFixed(1) + 'x';
    });
    $('anim-scrub').addEventListener('input', () => {
      glbViewer.playing = false;
      $('btn-play').textContent = '재생';
      glbViewer.scrub(Number($('anim-scrub').value) / 1000);
    });
    $('btn-wire').addEventListener('click', () => {
      glbViewer.wireframe = !glbViewer.wireframe;
      $('btn-wire').classList.toggle('active', glbViewer.wireframe);
    });
    $('btn-spin').addEventListener('click', () => {
      glbViewer.autoSpin = !glbViewer.autoSpin;
      $('btn-spin').classList.toggle('active', glbViewer.autoSpin);
    });
    $('btn-reset-cam').addEventListener('click', () => glbViewer.resetCamera());

    if (DATA.models.length && !currentModel) {
      loadModelById(DATA.models[0].id);
    }
  }

  function renderModelList() {
    const cats = ['ALL', ...new Set(DATA.models.map(m => m.category))];
    $('model-count').textContent = DATA.models.length;
    $('model-filters').innerHTML = cats.map(c => `<button class="chip ${c === activeModelFilter ? 'active' : ''}" data-c="${esc(c)}">${c === 'ALL' ? '전체' : esc(c)}</button>`).join('');
    $('model-filters').querySelectorAll('.chip').forEach(b => {
      b.addEventListener('click', () => { activeModelFilter = b.dataset.c; renderModelList(); });
    });

    const filtered = activeModelFilter === 'ALL' ? DATA.models : DATA.models.filter(m => m.category === activeModelFilter);
    $('model-list').innerHTML = filtered.map(m => `
      <button class="list-item ${currentModel && currentModel.id === m.id ? 'active' : ''}" data-id="${esc(m.id)}">
        <div class="t"><span>${esc(m.label)}</span><span class="pill ${m.category === 'VFX' ? 'purple' : 'fel'}">${esc(m.category)}</span></div>
        <div class="s">${m.triangles.toLocaleString()} tris · ${m.bones}본 · ${m.animations}애니 · ${fmtBytes(m.glb_bytes)}</div>
      </button>`).join('');
    $('model-list').querySelectorAll('.list-item').forEach(b => {
      b.addEventListener('click', () => loadModelById(b.dataset.id));
    });

    $('pure-vfx-list').innerHTML = (DATA.pure_vfx_chunks || []).map(v => `
      <div class="list-item">
        <div class="t"><span class="mono">${esc(v.src)}</span></div>
        <div class="s">청크: ${esc(Object.entries(v.chunks).map(([k, n]) => `${k}:${n}`).join(' · '))}</div>
        <div class="s">텍스처: ${esc(v.textures.slice(0, 3).map(t => t.split('/').pop()).join(', '))}</div>
      </div>`).join('');
  }

  async function loadModelById(id) {
    const m = DATA.models.find(x => x.id === id);
    if (!m) return;
    currentModel = m;
    renderModelList();
    if (!glbViewer) initModelViewer();
    if (!glbViewer) return;

    $('viewer-title').textContent = m.label;
    $('viewer-sub').textContent = `${m.src}${m.m3a.length ? ' + ' + m.m3a.join(', ') : ''} (${fmtBytes(m.glb_bytes)})`;
    $('viewer-overlay').textContent = `이전 GPU 버퍼 초기화 및 로딩 중... (${fmtBytes(m.glb_bytes)})`;
    $('viewer-overlay').classList.remove('hidden');

    try {
      const vfxBundle = (m.par_emitters?.length || m.proj_decals?.length || m.rib_emitters?.length || m.lights?.length)
        ? { par_emitters: m.par_emitters || [], proj_decals: m.proj_decals || [], rib_emitters: m.rib_emitters || [], lights: m.lights || [] }
        : null;
      const anims = await glbViewer.loadVfxScene(m.glb_url, vfxBundle);
      if (anims === null) return; // Superseded cleanly by newer selection
      $('viewer-overlay').classList.add('hidden');
      const sel = $('anim-select');
      if (anims.length) {
        sel.disabled = false;
        sel.innerHTML = anims.map((a, i) => `<option value="${i}">${esc(a.name)} (${a.duration.toFixed(2)}s)</option>`).join('');
        sel.value = String(glbViewer.animIndex);
      } else {
        sel.disabled = true;
        sel.innerHTML = '<option>정적 포즈 (애니메이션 없음)</option>';
      }
      const chunksHtml = Object.entries(m.vfx_chunks || {}).map(([k, v]) => `<span class="pill purple">${esc(k)}: ${v}</span>`).join('');
      const matHtml = (m.vfx_materials || []).slice(0, 5).map(mt => `<span class="pill amber">${esc(mt.name)} (${esc(mt.blend)})</span>`).join('');
      const texHtml = (m.textures_embedded || []).map(t => `<span class="pill fel">${esc(t)}</span>`).join('');
      $('model-meta').innerHTML = `
        <span class="pill">Verts: ${m.vertices.toLocaleString()}</span>
        <span class="pill">Tris: ${m.triangles.toLocaleString()}</span>
        <span class="pill">Bones: ${m.bones}</span>
        <span class="pill">Anims: ${m.animations}</span>
        ${chunksHtml}${matHtml}${texHtml}`;
    } catch (e) {
      if (e.name === 'AbortError') return;
      $('viewer-overlay').textContent = 'GLB 로드 오류: ' + e.message;
    }
  }

  // ---------------------------------------------------------------------------
  // TAB: Isolated Effect & Visual Choreography Studio
  // ---------------------------------------------------------------------------
  function initChoreographySandbox() {
    try {
      choreo3dViewer = new window.GlbWebGL2Viewer($('choreo-3d-canvas'));
      choreo3dViewer.autoSpin = true;
    } catch (_) {
      choreo3dViewer = null;
    }

    effectSandbox = new window.EffectPreviewSandbox($('staging-canvas'), {
      vfx3dViewer: choreo3dViewer,
      onPhase: (txt) => { $('stage-phase').textContent = txt; },
      onReset: (rep) => {
        const cl = rep.cleared;
        const ps = rep.postState;
        $('isolation-text').textContent =
          `Session #${rep.sessionId} (${rep.reason}) · 이전 정리: P=${cl.particles}, Audio=${cl.audios}, Timer=${cl.timers}, GPU=${cl.gpuFreed} -> 초기화 후 잔여: P=${ps.particles} | Audio=${ps.activeAudios} | Timer=${ps.activeTimers} | RAF=${ps.rafActive ? 'ON' : 'OFF'}`;
      },
    });

    $('vfx-layer-toggles').querySelectorAll('.chip').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!choreo3dViewer) return;
        const layer = btn.dataset.layer;
        choreo3dViewer.layers[layer] = !choreo3dViewer.layers[layer];
        btn.classList.toggle('active', choreo3dViewer.layers[layer]);
      });
    });

    $('btn-play-staging').addEventListener('click', () => {
      if (currentChoreo) previewChoreographySpec(currentChoreo, true);
    });
    $('btn-reset-staging').addEventListener('click', () => {
      effectSandbox.reset('manual-stop');
      $('choreo-3d-overlay').textContent = '완전 초기화됨 (GPU 리소스 해제)';
      $('choreo-3d-overlay').classList.remove('hidden');
      $('stage-3d-badge').textContent = 'DISPOSED';
    });
    $('btn-toggle-sfx').addEventListener('click', () => {
      effectSandbox.soundEnabled = !effectSandbox.soundEnabled;
      $('btn-toggle-sfx').classList.toggle('active', effectSandbox.soundEnabled);
      $('btn-toggle-sfx').textContent = effectSandbox.soundEnabled ? '🔊 사운드 ON' : '🔇 사운드 OFF';
      if (!effectSandbox.soundEnabled) {
        effectSandbox.stopAllAudio();
      }
    });
    $('btn-selftest-isolation').addEventListener('click', async () => {
      const btn = $('btn-selftest-isolation');
      btn.disabled = true;
      btn.textContent = '🧪 검증 실행 중...';
      const res = await effectSandbox.runIsolationSelfTest(DATA.choreographies);
      btn.disabled = false;
      btn.textContent = res.allPassed ? `✅ 무간섭 통과 (${res.passed}/${res.total})` : `❌ 실패 (${res.passed}/${res.total})`;
      $('choreo-3d-overlay').textContent = res.allPassed ? '격리 검증 완료 (GPU 버퍼 0 · 완전 초기화)' : '격리 검증 실패';
      $('choreo-3d-overlay').classList.remove('hidden');
      $('stage-3d-badge').textContent = res.allPassed ? 'VERIFIED 0' : 'FAIL';
      $('isolation-text').textContent =
        `자동 격리 검증 ${res.allPassed ? 'PASS' : 'FAIL'} (${res.passed}/${res.total} 연속 전환 · 모든 reset 경계에서 파티클 0 / 오디오 0 / 타이머 0 / RAF OFF / Canvas2D 항등 / GPU 버퍼 0 확인)`;
    });
  }

  let choreoSearchQuery = '';
  let choreoControlsBound = false;

  function renderChoreoList() {
    const allHeroes = [...new Set(DATA.choreographies.map(c => c.hero_ko))].sort((a, b) => a.localeCompare(b, 'ko'));
    const popularHeroes = ['ALL', '굴단', '아서스', '제이나', '디아블로', '노바', '리밍', '제라툴', '티리엘', '일리단', '케리건', '우서'].filter(
      h => h === 'ALL' || allHeroes.includes(h)
    );

    if (!choreoControlsBound) {
      choreoControlsBound = true;
      $('choreo-hero-select').innerHTML =
        `<option value="ALL">전체 영웅 (${allHeroes.length}영웅 · ${DATA.choreographies.length}스킬)</option>` +
        allHeroes.map(h => {
          const cnt = DATA.choreographies.filter(c => c.hero_ko === h).length;
          return `<option value="${esc(h)}">${esc(h)} (${cnt})</option>`;
        }).join('');
      $('choreo-hero-select').addEventListener('change', e => {
        activeChoreoHero = e.target.value;
        renderChoreoList();
      });
      $('choreo-search').addEventListener('input', e => {
        choreoSearchQuery = e.target.value.trim().toLowerCase();
        renderChoreoList();
      });
    }
    $('choreo-hero-select').value = activeChoreoHero;

    $('choreo-hero-chips').innerHTML = popularHeroes.map(h => `<button class="chip ${h === activeChoreoHero ? 'active' : ''}" data-h="${esc(h)}">${h === 'ALL' ? '전체' : esc(h)}</button>`).join('');
    $('choreo-hero-chips').querySelectorAll('.chip').forEach(b => {
      b.addEventListener('click', () => { activeChoreoHero = b.dataset.h; renderChoreoList(); });
    });

    const filtered = DATA.choreographies.filter(c => {
      if (activeChoreoHero !== 'ALL' && c.hero_ko !== activeChoreoHero) return false;
      if (!choreoSearchQuery) return true;
      return (
        c.hero_ko.toLowerCase().includes(choreoSearchQuery) ||
        c.hero_id.toLowerCase().includes(choreoSearchQuery) ||
        c.name_ko.toLowerCase().includes(choreoSearchQuery) ||
        c.id.toLowerCase().includes(choreoSearchQuery)
      );
    });
    $('choreo-count').textContent = `${filtered.length}/${DATA.choreographies.length}`;

    $('choreo-list').innerHTML = filtered.map(c => {
      const tags = [
        `PAR_ ${(c.par_emitters || []).length}`,
        (c.proj_decals || []).length ? `PROJ ${c.proj_decals.length}` : '',
        (c.rib_emitters || []).length ? `RIB_ ${c.rib_emitters.length}` : '',
        (c.phases || []).length > 1 ? `${c.phases.length}단계` : '',
        c.vfx_glb ? '3D' : '',
      ].filter(Boolean).join(' · ');
      return `
      <button class="list-item ${currentChoreo && currentChoreo.id === c.id ? 'active' : ''}" data-id="${esc(c.id)}">
        <div class="t"><span>${esc(c.hero_ko)} · ${esc(c.name_ko)}</span><span class="pill fel">${esc(c.slot)}</span></div>
        <div class="s">${esc(tags)}</div>
      </button>`;
    }).join('');
    $('choreo-list').querySelectorAll('.list-item').forEach(b => {
      b.addEventListener('click', () => selectChoreography(b.dataset.id, true));
    });
  }

  function renderPhaseBar(c, activePhaseIdx = -1) {
    const phases = c.phases || [];
    const bar = $('choreo-phase-bar');
    if (phases.length <= 1) {
      bar.innerHTML = '';
      return;
    }
    const defIdx = activePhaseIdx >= 0 ? activePhaseIdx : Math.max(0, phases.findIndex(p => p.phase === 'main'));
    bar.innerHTML = `<span class="muted mono" style="margin-right:4px">멀티페이즈 M3:</span>` +
      phases.map((ph, i) => `
        <button class="chip ${i === defIdx ? 'active' : ''}" data-pi="${i}" title="${esc(ph.m3)}">
          ${esc(ph.label)} (${esc(ph.m3.replace('.m3', '').split('_').slice(-1)[0])})
        </button>`).join('');
    bar.querySelectorAll('.chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const pi = Number(btn.dataset.pi);
        const ph = phases[pi];
        if (!ph) return;
        const phaseSpec = {
          ...c,
          id: `${c.id}__${ph.phase}`,
          vfx_glb: ph.glb_url || '',
          par_emitters: ph.par_emitters || [],
          rib_emitters: ph.rib_emitters || [],
          proj_decals: ph.proj_decals || [],
          lights: ph.lights || [],
          vfx_textures: ph.vfx_textures || [],
          vfx_chunks: ph.vfx_chunks || {},
        };
        renderPhaseBar(c, pi);
        renderParEmitters(phaseSpec);
        previewChoreographySpec(phaseSpec, true);
      });
    });
  }

  async function previewChoreographySpec(c, withSound) {
    currentChoreo = c;
    // 1. Synchronous clean reset + immediate 2D PAR_ v24 visual + audio playback
    const sess = effectSandbox.play(c, { withSound });

    // 2. Paired isolated 3D VFX (.glb + PAR_ v24 flipbook + PROJ splats + RIB_ + LITE) viewport
    if (choreo3dViewer) {
      const hasVfx = Boolean(c.vfx_glb || c.par_emitters?.length || c.proj_decals?.length || c.rib_emitters?.length || c.lights?.length);
      if (hasVfx) {
        const badge = c.vfx_glb
          ? c.vfx_glb.split('/').pop()
          : `3D PAR_×${(c.par_emitters || []).length} / PROJ×${(c.proj_decals || []).length}`;
        $('stage-3d-badge').textContent = badge;
        $('choreo-3d-overlay').textContent = '3D VFX + 텍스처 로딩 중...';
        $('choreo-3d-overlay').classList.remove('hidden');
        try {
          const bundle = {
            par_emitters: c.par_emitters || [],
            rib_emitters: c.rib_emitters || [],
            proj_decals: c.proj_decals || [],
            lights: c.lights || [],
            palette: c.palette || ['#38bdf8', '#a5f3fc', '#0c253a'],
          };
          const anims = await choreo3dViewer.loadVfxScene(c.vfx_glb || '', bundle);
          if (anims === null || sess !== effectSandbox.sessionId) return;
          $('choreo-3d-overlay').classList.add('hidden');
        } catch (e) {
          if (e.name === 'AbortError') return;
          $('choreo-3d-overlay').textContent = '3D 로드 실패: ' + e.message;
        }
      } else {
        choreo3dViewer.disposeModel();
        $('stage-3d-badge').textContent = 'XML SYNTH';
        $('choreo-3d-overlay').textContent = 'XML 기반 합성 미리보기 (이전 3D GPU 버퍼 초기화 완료)';
        $('choreo-3d-overlay').classList.remove('hidden');
      }
    }
  }

  function renderParEmitters(c) {
    const texList = c.vfx_textures || [];
    if (texList.length) {
      $('vfx-tex-strip').innerHTML = texList.map(tx => {
        const fb = (tx.flipbook && (tx.flipbook[0] > 1 || tx.flipbook[1] > 1)) ? ` · ${tx.flipbook[0]}x${tx.flipbook[1]} FB` : '';
        return `
          <div class="vfx-tex-card mono">
            <img class="vfx-tex-thumb" src="${esc(tx.url)}" alt="${esc(tx.src_dds)}" loading="lazy" />
            <div class="vfx-tex-info">
              <div><span class="pill ${tx.role === 'PAR_' ? 'fel' : (tx.role === 'PROJ' ? 'purple' : 'amber')}">${esc(tx.role)}</span> <span class="pill">${esc(tx.blend)}${esc(fb)}</span></div>
              <div class="fn" title="${esc(tx.src_dds)}">${esc(tx.src_dds)}</div>
              <div class="muted">${tx.width}x${tx.height}${tx.alpha_dds ? ' + mask' : ''}</div>
            </div>
          </div>`;
      }).join('');
    } else {
      $('vfx-tex-strip').innerHTML = '<div class="muted">추출된 별도 VFX 텍스처 없음 (XML 합성 미리보기)</div>';
    }

    const list = c.par_emitters || [];
    const ribs = c.rib_emitters || [];
    const projs = c.proj_decals || [];
    const lights = c.lights || [];
    const chunks = Object.entries(c.vfx_chunks || {}).map(([k, v]) => `<span class="pill purple">${esc(k)}: ${v}</span>`).join('');
    if (!list.length && !ribs.length && !projs.length && !lights.length) {
      $('par-emitter-strip').innerHTML = `<div class="muted">합성/스크립트 연출 (${chunks || 'XML CEffect/CActor 기반'})</div>`;
      return;
    }
    const parHtml = list.map(em => {
      const fbStr = (em.flipbook && (em.flipbook[0] > 1 || em.flipbook[1] > 1)) ? ` · FB ${em.flipbook[0]}x${em.flipbook[1]}` : '';
      const rateStr = em.rate_curve ? `peak ${em.peak_rate}/s (SDR3)` : `${em.rate}/s`;
      return `
        <div class="par-card mono">
          <div><strong>PAR_[${em.index}]</strong> bone=${em.bone} · ${esc(em.blend || 'Alpha')}${esc(fbStr)}
            <span class="swatch-row">
              <span class="swatch" style="background:${esc(em.color_start)}" title="Start ${esc(em.color_start)}"></span>→
              <span class="swatch" style="background:${esc(em.color_mid)}" title="Mid ${esc(em.color_mid)}"></span>→
              <span class="swatch" style="background:${esc(em.color_end)}" title="End ${esc(em.color_end)}"></span>
            </span>
          </div>
          <div class="muted">rate=${esc(rateStr)} · life=${em.lifespan[0]}~${em.lifespan[1]}s · spd=${em.speed[0]}~${em.speed[1]}</div>
        </div>`;
    }).join('');
    const liteHtml = lights.map(lt => `
      <div class="par-card mono">
        <div><strong>LITE[${lt.index}]</strong> bone=${lt.bone}
          <span class="swatch-row"><span class="swatch" style="background:${esc(lt.color)}" title="RGB ${esc(lt.color)}"></span> ${esc(lt.color)}</span>
        </div>
        <div class="muted">RGB=(${lt.rgb.join(', ')})</div>
      </div>`).join('');
    const projHtml = projs.slice(0, 3).map(pr => `
      <div class="par-card mono">
        <div><strong>PROJ[${pr.index}]</strong> bone=${pr.bone} · <span class="pill purple">${esc(pr.blend)}</span></div>
        <div class="muted">${esc(pr.src_dds || pr.mat_name)}</div>
      </div>`).join('');
    const ribHtml = ribs.slice(0, 3).map(rb => `
      <div class="par-card mono">
        <div><strong>RIB_[${rb.index}]</strong> bone=${rb.bone} · <span class="pill amber">${esc(rb.blend)}</span></div>
        <div class="muted">${esc(rb.src_dds || rb.mat_name)}</div>
      </div>`).join('');

    $('par-emitter-strip').innerHTML = chunks + parHtml + projHtml + ribHtml + liteHtml;
  }

  function selectChoreography(id, withSound = true) {
    const c = DATA.choreographies.find(x => x.id === id) || DATA.choreographies[0];
    if (!c) return;
    currentChoreo = c;
    renderChoreoList();
    document.querySelectorAll('.data-table tbody tr.selected-row').forEach(r => r.classList.remove('selected-row'));

    $('choreo-title').textContent = `${c.hero_ko} — ${c.name_ko} (${c.id})`;
    $('choreo-summary').textContent = c.summary_ko;
    const iconEl = $('choreo-icon');
    if (c.icon_png) { iconEl.src = c.icon_png; iconEl.style.display = 'block'; } else { iconEl.style.display = 'none'; }

    const vfxBtn = $('btn-open-vfx-3d');
    if (c.vfx_glb) {
      vfxBtn.style.display = 'inline-block';
      vfxBtn.onclick = () => {
        const stem = c.vfx_glb.split('/').pop().replace('.glb', '');
        switchTab('models');
        setTimeout(() => loadModelById(stem), 40);
      };
    } else {
      vfxBtn.style.display = 'none';
    }

    renderPhaseBar(c);
    renderParEmitters(c);
    renderEffectDagSvg(c.effect_dag);
    $('dag-stats').textContent = `노드 ${c.effect_dag.nodes.length}개 · 연결 ${c.effect_dag.edges.length}개`;
    $('actor-count-pill').textContent = `연결 액터 ${c.actors.length}개`;
    $('choreo-actors-body').innerHTML = c.actors.map(a => `
      <tr>
        <td class="mono"><strong>${esc(a.id)}</strong></td>
        <td><span class="pill ${a.type === 'CActorSound' ? 'amber' : (a.type === 'CActorSplat' ? 'purple' : '')}">${esc(a.type)}</span></td>
        <td class="mono">${a.events.map(e => `<div><span style="color:#38bdf8">${esc(e.terms)}</span> → <span style="color:#34d399">${esc(e.send)}</span></div>`).join('') || '<span class="muted">(부모 상속)</span>'}</td>
        <td class="mono">
          ${a.model_m3 ? `<div>🧊 ${esc(a.model_m3.split('/').pop())}</div>` : (a.model ? `<div>🧊 ${esc(a.model)}</div>` : '')}
          ${a.site_ops ? `<div class="muted">SOp: ${esc(a.site_ops)}</div>` : ''}
          ${a.sound ? `<div>🔊 ${esc(a.sound)}</div>` : ''}
        </td>
      </tr>`).join('') || '<tr><td colspan="4" class="muted">매칭된 액터 없음</td></tr>';

    // Immediately clean-reset previous effect and preview the selected one!
    previewChoreographySpec(c, withSound);
  }

  // Synthesize instant clean preview when clicking ANY row in CEffect* or CActor* table
  function previewDynamicXmlRow(kind, row) {
    const idLow = row.id.toLowerCase();
    const typeLow = (row.type || '').toLowerCase();
    let arch = 'aoe_fear_ring';
    let palette = ['#38bdf8', '#a5f3fc', '#0c253a'];
    if (typeLow.includes('missile') || idLow.includes('missile') || idLow.includes('bolt') || idLow.includes('arrow')) {
      arch = 'homing_missile'; palette = ['#fbbf24', '#fef08a', '#2c1e08'];
    } else if (typeLow.includes('beam') || idLow.includes('beam') || idLow.includes('drain')) {
      arch = 'channel_beam'; palette = ['#34d399', '#a7f3d0', '#0a2b1d'];
    } else if (typeLow.includes('healer') || idLow.includes('heal') || idLow.includes('regen')) {
      arch = 'expanding_roots'; palette = ['#4ade80', '#bbf7d0', '#0e2b18'];
    } else if (typeLow.includes('enumarea') || idLow.includes('cone') || idLow.includes('flame')) {
      arch = 'cone_wave'; palette = ['#f97316', '#fde047', '#351405'];
    } else if (typeLow.includes('persistent') || idLow.includes('corruption')) {
      arch = 'triple_blast'; palette = ['#a855f7', '#e9d5ff', '#240f3b'];
    } else if (typeLow.includes('splat') || idLow.includes('apoc') || idLow.includes('orbital')) {
      arch = 'orbital_strike'; palette = ['#f43f5e', '#fecdd3', '#350a14'];
    }

    const nodes = [{ id: row.id, type: row.type, depth: 0, params: row.params || {} }];
    const edges = [];
    for (const lnk of (row.links || []).slice(0, 6)) {
      nodes.push({ id: lnk, type: 'CEffectLink', depth: 1, params: {} });
      edges.push({ from: row.id, to: lnk });
    }

    // Match against any restored choreography VFX bundle when XML row belongs to a restored skill
    const matchedChoreo = DATA.choreographies.find(c =>
      idLow.includes(c.id.toLowerCase()) ||
      (row.model && row.model.toLowerCase().includes(c.id.toLowerCase()))
    );

    const spec = {
      id: row.id,
      hero_ko: kind === 'effect' ? 'CEffect' : 'CActor',
      name_ko: `${row.type} · ${row.id}`,
      slot: kind === 'effect' ? 'EFF' : 'ACT',
      visual_archetype: matchedChoreo ? matchedChoreo.visual_archetype : arch,
      palette: matchedChoreo ? matchedChoreo.palette : palette,
      vfx_glb: matchedChoreo ? matchedChoreo.vfx_glb : '',
      sfx_launch: matchedChoreo ? matchedChoreo.sfx_launch : '',
      sfx_impact: matchedChoreo ? matchedChoreo.sfx_impact : '',
      icon_png: matchedChoreo ? matchedChoreo.icon_png : '',
      summary_ko: kind === 'effect'
        ? `[XML 즉시 미리보기] ${row.type} (${row.mod}) · 파라미터: ${JSON.stringify(row.params || {})}`
        : `[XML 즉시 미리보기] ${row.type} (${row.mod}) · 모델: ${row.model || '-'} · 사운드: ${row.sound || '-'}`,
      effect_dag: { nodes, edges },
      actors: kind === 'actor' ? [row] : [],
      par_emitters: matchedChoreo ? (matchedChoreo.par_emitters || []) : [],
      rib_emitters: matchedChoreo ? (matchedChoreo.rib_emitters || []) : [],
      proj_decals: matchedChoreo ? (matchedChoreo.proj_decals || []) : [],
      lights: matchedChoreo ? (matchedChoreo.lights || []) : [],
      vfx_textures: matchedChoreo ? (matchedChoreo.vfx_textures || []) : [],
      vfx_chunks: matchedChoreo ? (matchedChoreo.vfx_chunks || {}) : {},
    };

    document.querySelectorAll('#choreo-list .list-item.active').forEach(el => el.classList.remove('active'));
    $('choreo-title').textContent = `${spec.name_ko}`;
    $('choreo-summary').textContent = spec.summary_ko;
    $('choreo-icon').style.display = 'none';
    $('btn-open-vfx-3d').style.display = 'none';
    $('choreo-phase-bar').innerHTML = '';
    renderParEmitters(spec);
    renderEffectDagSvg(spec.effect_dag);
    $('dag-stats').textContent = `노드 ${nodes.length}개 · 연결 ${edges.length}개`;
    $('actor-count-pill').textContent = kind === 'actor' ? '선택 액터 1개' : '선택 CEffect 단독 미리보기';
    $('choreo-actors-body').innerHTML = kind === 'actor'
      ? `<tr>
          <td class="mono"><strong>${esc(row.id)}</strong></td>
          <td><span class="pill purple">${esc(row.type)}</span></td>
          <td class="mono">${(row.events || []).map(e => `<div><span style="color:#38bdf8">${esc(e.terms)}</span> → <span style="color:#34d399">${esc(e.send)}</span></div>`).join('') || '<span class="muted">(부모 상속)</span>'}</td>
          <td class="mono">
            ${row.model ? `<div>🧊 ${esc(row.model)}</div>` : ''}
            ${row.site_ops ? `<div class="muted">SOp: ${esc(row.site_ops)}</div>` : ''}
            ${row.sound ? `<div>🔊 ${esc(row.sound)}</div>` : ''}
          </td>
        </tr>`
      : '<tr><td colspan="4" class="muted">선택한 CEffect XML 노드의 합성 미리보기입니다 (이전 연출의 액터 테이블 초기화 완료).</td></tr>';
    $('staging-canvas').scrollIntoView({ behavior: 'smooth', block: 'center' });
    previewChoreographySpec(spec, false);
  }

  function renderEffectDagSvg(dag) {
    const cols = {};
    for (const n of dag.nodes) {
      const d = n.depth || 0;
      if (!cols[d]) cols[d] = [];
      cols[d].push(n);
    }
    const maxCol = Math.max(0, ...Object.keys(cols).map(Number));
    const maxRows = Math.max(1, ...Object.values(cols).map(a => a.length));
    const colW = 240, rowH = 68, padX = 20, padY = 20;
    const svgW = Math.max(760, (maxCol + 1) * colW + padX * 2);
    const svgH = Math.max(170, maxRows * rowH + padY * 2);

    const pos = {};
    for (const [dStr, list] of Object.entries(cols)) {
      const d = Number(dStr);
      const yStep = (svgH - padY * 2) / Math.max(1, list.length);
      list.forEach((n, idx) => {
        pos[n.id] = { x: padX + d * colW, y: padY + idx * yStep + yStep * 0.5 - 24 };
      });
    }

    const typeColor = (t) => {
      if (t.startsWith('CAbil')) return '#0ea5e9';
      if (t.includes('Damage')) return '#f87171';
      if (t.includes('Healer')) return '#34d399';
      if (t.includes('Behavior')) return '#c084fc';
      if (t.includes('Persistent') || t.includes('Missile')) return '#fbbf24';
      return '#64748b';
    };

    const edgeSvg = dag.edges.map(e => {
      const a = pos[e.from], b = pos[e.to];
      if (!a || !b) return '';
      const x1 = a.x + 204, y1 = a.y + 24, x2 = b.x, y2 = b.y + 24;
      const mx = (x1 + x2) * 0.5;
      return `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="#334155" stroke-width="2" />`;
    }).join('');

    const nodeSvg = dag.nodes.map(n => {
      const p = pos[n.id];
      const stroke = typeColor(n.type);
      const pStr = Object.entries(n.params || {}).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(' ').slice(0, 32);
      return `
        <g transform="translate(${p.x},${p.y})">
          <rect width="204" height="48" rx="8" fill="#0d1629" stroke="${stroke}" stroke-width="1.5" />
          <text x="10" y="17" fill="${stroke}" font-size="10" font-family="monospace" font-weight="700">${esc(n.type)}</text>
          <text x="10" y="32" fill="#e2e8f0" font-size="11" font-family="monospace">${esc(n.id.slice(0, 26))}</text>
          ${pStr ? `<text x="10" y="43" fill="#94a3b8" font-size="9.5" font-family="monospace">${esc(pStr)}</text>` : ''}
        </g>`;
    }).join('');

    $('dag-svg-wrap').innerHTML = `<svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">${edgeSvg}${nodeSvg}</svg>`;
  }

  function bindDataExplorers() {
    const renderEff = (q = '') => {
      const ql = q.toLowerCase();
      const rows = DATA.effects_table.filter(e => !ql || e.id.toLowerCase().includes(ql) || e.type.toLowerCase().includes(ql)).slice(0, 120);
      $('eff-table-body').innerHTML = rows.map((e, idx) => `
        <tr class="clickable" data-idx="${idx}" title="클릭 시 이전 이펙트 초기화 후 즉시 미리보기">
          <td class="mono">${esc(e.id)}</td>
          <td><span class="pill">${esc(e.type)}</span></td>
          <td class="mono muted">${esc(Object.entries(e.params || {}).map(([k, v]) => `${k}:${v}`).join(' '))} ${e.links.length ? '→ ' + esc(e.links.slice(0, 3).join(', ')) : ''}</td>
        </tr>`).join('');
      $('eff-table-body').querySelectorAll('tr.clickable').forEach(tr => {
        tr.addEventListener('click', () => {
          document.querySelectorAll('.data-table tbody tr.selected-row').forEach(r => r.classList.remove('selected-row'));
          tr.classList.add('selected-row');
          previewDynamicXmlRow('effect', rows[Number(tr.dataset.idx)]);
        });
      });
    };
    const renderAct = (q = '') => {
      const ql = q.toLowerCase();
      const rows = DATA.actors_table.filter(a => !ql || a.id.toLowerCase().includes(ql) || a.type.toLowerCase().includes(ql)).slice(0, 120);
      $('act-table-body').innerHTML = rows.map((a, idx) => `
        <tr class="clickable" data-idx="${idx}" title="클릭 시 이전 이펙트 초기화 후 즉시 미리보기">
          <td class="mono">${esc(a.id)}</td>
          <td><span class="pill purple">${esc(a.type)}</span></td>
          <td class="mono muted">${a.events.slice(0, 2).map(ev => `${esc(ev.terms)} → ${esc(ev.send)}`).join('<br>')}</td>
        </tr>`).join('');
      $('act-table-body').querySelectorAll('tr.clickable').forEach(tr => {
        tr.addEventListener('click', () => {
          document.querySelectorAll('.data-table tbody tr.selected-row').forEach(r => r.classList.remove('selected-row'));
          tr.classList.add('selected-row');
          previewDynamicXmlRow('actor', rows[Number(tr.dataset.idx)]);
        });
      });
    };
    renderEff(); renderAct();
    $('eff-search').addEventListener('input', e => renderEff(e.target.value));
    $('act-search').addEventListener('input', e => renderAct(e.target.value));
  }

  // ---------------------------------------------------------------------------
  // TAB: Shader Lab (6 Godot .gdshader + 84 Blizzard .fx)
  // ---------------------------------------------------------------------------
  let activeFxCat = 'ALL';

  function selectGodotShader(id) {
    const gs = DATA.godot_shaders.find(x => x.id === id) || DATA.godot_shaders[0];
    if (!gs) return;
    $('godot-shader-select').value = gs.id;
    $('godot-shader-desc').textContent = `${gs.title} — ${gs.summary}`;
    $('godot-shader-refs').textContent = `Blizzard 참조: ${gs.blizzard_refs.join(', ')} · ${gs.shading_mode}`;
    $('godot-shader-code').textContent = gs.code;
    if (shaderLab) shaderLab.selectShader(gs.id);
  }

  function renderShadersTab() {
    $('godot-shader-select').innerHTML = DATA.godot_shaders.map(g => `<option value="${esc(g.id)}">${esc(g.filename)} — ${esc(g.title)}</option>`).join('');
    $('godot-shader-select').addEventListener('change', e => selectGodotShader(e.target.value));
    $('btn-copy-gdshader').addEventListener('click', () => {
      navigator.clipboard?.writeText($('godot-shader-code').textContent);
      $('btn-copy-gdshader').textContent = '복사 완료!';
      setTimeout(() => { $('btn-copy-gdshader').textContent = 'Godot .gdshader 복사'; }, 1400);
    });

    const cats = ['ALL', ...new Set(DATA.blizzard_shaders.map(s => s.category))];
    const renderFxList = () => {
      const q = $('fx-search').value.toLowerCase();
      $('fx-cat-chips').innerHTML = cats.map(c => `<button class="chip ${c === activeFxCat ? 'active' : ''}" data-c="${esc(c)}">${c === 'ALL' ? `전체 (${DATA.blizzard_shaders.length})` : esc(c)}</button>`).join('');
      $('fx-cat-chips').querySelectorAll('.chip').forEach(b => b.addEventListener('click', () => { activeFxCat = b.dataset.c; renderFxList(); }));

      const list = DATA.blizzard_shaders.filter(s =>
        (activeFxCat === 'ALL' || s.category === activeFxCat) &&
        (!q || s.name.toLowerCase().includes(q) || s.defines.join(' ').toLowerCase().includes(q) || s.functions.join(' ').toLowerCase().includes(q))
      );
      $('fx-list').innerHTML = list.map(s => `
        <button class="list-item" data-name="${esc(s.name)}">
          <div class="t"><span class="mono">${esc(s.name)}</span><span class="muted">${s.lines}L</span></div>
          <div class="s">${esc(s.category)} · ${fmtBytes(s.bytes)}</div>
        </button>`).join('');
      $('fx-list').querySelectorAll('.list-item').forEach(b => b.addEventListener('click', () => showFxDetail(b.dataset.name)));
      if (list.length) showFxDetail(list[0].name);
    };

    const showFxDetail = (name) => {
      const s = DATA.blizzard_shaders.find(x => x.name === name);
      if (!s) return;
      $('fx-detail-name').textContent = `${s.name} (${s.lines} lines · ${fmtBytes(s.bytes)})`;
      $('fx-detail-meta').innerHTML = [
        `<span class="pill">${esc(s.category)}</span>`,
        ...s.samplers.slice(0, 6).map(sm => `<span class="pill fel">tex: ${esc(sm)}</span>`),
        ...s.defines.slice(0, 6).map(df => `<span class="pill purple">${esc(df)}</span>`),
      ].join('');
      $('fx-detail-code').textContent = `// Source: ${s.path}\n// Includes: ${s.includes.join(', ') || 'none'}\n// Functions: ${s.functions.join(', ') || 'none'}\n\n${s.excerpt}`;
    };

    $('fx-search').addEventListener('input', renderFxList);
    renderFxList();
  }

  // ---------------------------------------------------------------------------
  // TAB: Sound Bank + Web Audio FFT/Waveform Visualizer
  // ---------------------------------------------------------------------------
  let activeAudioCat = 'ALL';

  function ensureAudioVisualizer() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = new AC();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    const src = audioCtx.createMediaElementSource($('main-audio'));
    src.connect(analyser);
    analyser.connect(audioCtx.destination);

    const canvas = $('audio-viz-canvas');
    const ctx = canvas.getContext('2d');
    const freq = new Uint8Array(analyser.frequencyBinCount);
    const wave = new Uint8Array(analyser.fftSize);
    const draw = () => {
      analyser.getByteFrequencyData(freq);
      analyser.getByteTimeDomainData(wave);
      const W = canvas.width, H = canvas.height;
      ctx.fillStyle = '#060a12';
      ctx.fillRect(0, 0, W, H);
      const bw = W / freq.length;
      for (let i = 0; i < freq.length; i++) {
        const h = (freq[i] / 255) * H * 0.85;
        ctx.fillStyle = `hsl(${190 + (i / freq.length) * 90}, 85%, 55%)`;
        ctx.fillRect(i * bw, H - h, Math.max(2, bw - 2), h);
      }
      ctx.beginPath();
      ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2;
      for (let i = 0; i < wave.length; i++) {
        const x = (i / wave.length) * W;
        const y = (wave[i] / 255) * H;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  function playAudio(item) {
    ensureAudioVisualizer();
    const audio = $('main-audio');
    audio.pause();
    audio.currentTime = 0;
    audio.src = item.url;
    audio.play().catch(() => {});
    $('now-playing').textContent = `▶ ${item.label} (${item.codec} · ${fmtBytes(item.bytes)})`;
    document.querySelectorAll('.audio-card').forEach(el => el.classList.toggle('playing', el.dataset.id === item.id));
  }

  function renderSoundsTab() {
    $('audio-count').textContent = DATA.audio_bank.length;
    const cats = ['ALL', ...new Set(DATA.audio_bank.map(a => a.category))];

    const drawGrid = () => {
      const q = $('audio-search').value.toLowerCase();
      $('audio-cat-chips').innerHTML = cats.map(c => `<button class="chip ${c === activeAudioCat ? 'active' : ''}" data-c="${esc(c)}">${c === 'ALL' ? '전체' : esc(c)}</button>`).join('');
      $('audio-cat-chips').querySelectorAll('.chip').forEach(b => b.addEventListener('click', () => { activeAudioCat = b.dataset.c; drawGrid(); }));
      const items = DATA.audio_bank.filter(a =>
        (activeAudioCat === 'ALL' || a.category === activeAudioCat) &&
        (!q || a.label.toLowerCase().includes(q) || a.filename.toLowerCase().includes(q) || a.hero.toLowerCase().includes(q))
      );
      $('audio-grid').innerHTML = items.map(a => `
        <button class="audio-card" data-id="${esc(a.id)}">
          <div style="font-weight:700;font-size:12.5px">▶ ${esc(a.label)}</div>
          <div class="muted mono" style="margin-top:3px">${esc(a.filename)}</div>
          <div class="meta-strip" style="margin-top:6px">
            <span class="pill fel">${esc(a.codec)}</span>
            <span class="pill">${fmtBytes(a.bytes)}</span>
            ${a.csound_parent ? `<span class="pill amber">${esc(a.csound_parent)}</span>` : ''}
          </div>
        </button>`).join('');
      $('audio-grid').querySelectorAll('.audio-card').forEach(b => {
        b.addEventListener('click', () => {
          const item = DATA.audio_bank.find(x => x.id === b.dataset.id);
          if (item) playAudio(item);
        });
      });
    };

    const drawCsound = (q = '') => {
      const ql = q.toLowerCase();
      const rows = DATA.sounds_table.filter(s => !ql || s.id.toLowerCase().includes(ql) || s.parent.toLowerCase().includes(ql) || s.files.join(' ').toLowerCase().includes(ql)).slice(0, 150);
      $('csound-table-body').innerHTML = rows.map(s => `
        <tr>
          <td class="mono">${esc(s.id)}</td>
          <td><span class="pill amber">${esc(s.parent)}</span></td>
          <td class="mono muted">${esc(s.files.slice(0, 2).map(f => f.split('/').pop()).join(', '))}</td>
        </tr>`).join('');
    };

    $('audio-search').addEventListener('input', drawGrid);
    $('csound-search').addEventListener('input', e => drawCsound(e.target.value));
    drawGrid(); drawCsound();
  }

  // ---------------------------------------------------------------------------
  // TAB: 91 Heroes & Icons Catalog
  // ---------------------------------------------------------------------------
  let activeRole = 'ALL';

  function renderHeroesTab() {
    const roles = ['ALL', ...new Set(DATA.heroes_91.map(h => h.role))];
    const drawHeroes = () => {
      const q = $('hero-search').value.toLowerCase();
      $('hero-role-chips').innerHTML = roles.map(r => `<button class="chip ${r === activeRole ? 'active' : ''}" data-r="${esc(r)}">${r === 'ALL' ? `전체 (${DATA.heroes_91.length})` : esc(r)}</button>`).join('');
      $('hero-role-chips').querySelectorAll('.chip').forEach(b => b.addEventListener('click', () => { activeRole = b.dataset.r; drawHeroes(); }));

      const list = DATA.heroes_91.filter(h =>
        (activeRole === 'ALL' || h.role === activeRole) &&
        (!q || h.id.toLowerCase().includes(q) || h.name_ko.toLowerCase().includes(q) || h.role.toLowerCase().includes(q))
      );
      $('hero-grid').innerHTML = list.map(h => `
        <button class="hero-card" data-id="${esc(h.id)}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
            <strong>${esc(h.name_ko)}</strong>
            <span class="pill">${esc(h.role)}</span>
          </div>
          <div class="muted">${esc(h.id)} · ${esc(h.universe)}</div>
          <div class="mono" style="margin-top:4px;color:#34d399">HP ${h.stats.hp ?? '-'} · DPS ${h.weapon.aa_dps ?? '-'}</div>
          <div class="muted">스킬 ${h.abilities.length} · 특성 ${h.talents.length}</div>
        </button>`).join('');
      $('hero-grid').querySelectorAll('.hero-card').forEach(b => b.addEventListener('click', () => showHeroDetail(b.dataset.id)));
    };

    const showHeroDetail = (id) => {
      const h = DATA.heroes_91.find(x => x.id === id);
      if (!h) return;
      document.querySelectorAll('.hero-card').forEach(el => el.classList.toggle('active', el.dataset.id === id));
      $('hero-detail').innerHTML = `
        <h3 style="margin:0 0 4px">${esc(h.name_ko)} <span class="muted">(${esc(h.id)})</span></h3>
        <div class="muted">${esc(h.title_ko || '')} · ${esc(h.role)} · ${esc(h.universe)}</div>
        <div class="meta-strip">
          <span class="pill fel">HP ${h.stats.hp ?? '-'}</span>
          <span class="pill">AA ${h.weapon.damage ?? '-'}/${h.weapon.period ?? '-'}s (DPS ${h.weapon.aa_dps ?? '-'})</span>
          <span class="pill">사거리 ${h.weapon.range ?? '-'}</span>
          <span class="pill">이속 ${h.stats.speed ?? '-'}</span>
        </div>
        <div class="sub-head">스킬 (${h.abilities.length})</div>
        <div style="display:flex;flex-direction:column;gap:5px">
          ${h.abilities.map(a => `
            <div class="list-item" style="cursor:default">
              <div class="t"><span>${esc(a.name_ko)}</span><span class="pill ${a.slot_kind === 'Heroic' ? 'purple' : (a.slot_kind === 'Trait' ? 'amber' : '')}">${esc(a.slot_kind)}</span></div>
              <div class="s mono">CD:${a.cooldown ?? '-'}s · Mana:${a.energy_cost ?? '-'} · Dmg:${a.damage ?? '-'}</div>
            </div>`).join('')}
        </div>
        <div class="sub-head">7티어 특성 (${h.talents.length})</div>
        <div style="display:flex;flex-direction:column;gap:4px">
          ${h.talents.map(t => `<div class="mono" style="font-size:11px"><span class="pill">Lv.${t.level}</span> ${esc(t.name_ko)}</div>`).join('')}
        </div>
        <div class="sub-head">3D 에셋 경로</div>
        <div class="mono muted">${esc(h.assets.model_m3 || '-')}</div>
        <div class="mono muted">${esc((h.assets.required_anims_m3a || []).join(', ') || '-')}</div>`;
    };

    $('hero-search').addEventListener('input', drawHeroes);
    drawHeroes();
    showHeroDetail('Guldan');

    $('icon-count-pill').textContent = `${DATA.icons.length}종 PNG`;
    $('icon-gallery').innerHTML = DATA.icons.map(ic => `
      <div class="icon-tile">
        <img src="${esc(ic.url)}" alt="${esc(ic.id)}" loading="lazy" />
        <div class="cap">${esc(ic.group)} · ${ic.width}x${ic.height}</div>
      </div>`).join('');
  }

  // ---------------------------------------------------------------------------
  // Bootstrap
  // ---------------------------------------------------------------------------
  async function boot() {
    const resp = await fetch('catalog-data.json');
    if (!resp.ok) throw new Error('catalog-data.json 로드 실패: HTTP ' + resp.status);
    DATA = await resp.json();
    initChoreographySandbox();
    renderOverview();
    renderModelList();
    renderChoreoList();
    bindDataExplorers();
    renderShadersTab();
    renderSoundsTab();
    renderHeroesTab();
    // Auto-preview first choreography silently on initial load (browser autoplay policy);
    // every user click plays with full synced audio after clean reset!
    if (DATA.choreographies.length) {
      selectChoreography(DATA.choreographies[0].id, false);
    }
  }

  boot().catch(err => {
    document.body.insertAdjacentHTML('afterbegin', `<div style="background:#7f1d1d;color:#fff;padding:14px;font-weight:700">카탈로그 로드 오류: ${esc(err.message)}</div>`);
  });
})();
