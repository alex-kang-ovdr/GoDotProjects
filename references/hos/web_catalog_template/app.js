/* HoS 2.57.1.98785 Restored Web Catalog Controller (Zero External Dependencies) */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtBytes = (n) => n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : (n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B');

  let DATA = null;
  let glbViewer = null;
  let shaderLab = null;
  let currentModel = null;
  let currentChoreo = null;
  let audioCtx = null;
  let analyser = null;
  let stageAnim = null;

  // ---------------------------------------------------------------------------
  // Tab Navigation
  // ---------------------------------------------------------------------------
  function switchTab(tabId) {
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
  // TAB 1: Overview Dashboard
  // ---------------------------------------------------------------------------
  function renderOverview() {
    const s = DATA.meta.summary;
    $('build-meta').textContent = `Build ${DATA.meta.sourceBuild} · 100% Offline WebGL2 & WebAudio Preview`;
    const kpis = [
      { lbl: '복원 영웅 (koKR)', val: s.heroes, sub: '582 스킬 · 1,941 특성' },
      { lbl: '이펙트 정의 (CEffect*)', val: s.effects.toLocaleString(), sub: 'DAG 실행 그래프' },
      { lbl: '비주얼 연출 (CActor*)', val: s.actors.toLocaleString(), sub: 'On Terms -> Send 트리거' },
      { lbl: '원본 셰이더 (.fx)', val: s.shaders_fx, sub: `+ Godot .gdshader ${s.shaders_godot}종` },
      { lbl: '3D · VFX 모델 (.glb)', val: s.models_glb, sub: `스켈레탈 애니메이션 ${s.animations_glb}종` },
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
      { tab: 'models', action: () => loadModelById('storm_hero_guldan_base'), title: '🧊 굴단 3D 모델 (52종 애니메이션)', desc: '116본 리깅 · 1024² PBR 텍스처 · Stand/Walk/Attack/Spell 실시간 재생' },
      { tab: 'models', action: () => loadModelById('storm_fx_guldan_base_drainlife_beam'), title: '✨ 굴단 생명력 흡수 VFX (.m3)', desc: '32본 · 6 리본 · 2 파티클 · DIS_ 굴절 · CMP_ 복합 · 동적 라이트' },
      { tab: 'choreography', action: () => selectChoreography('GuldanFelFlame'), title: '⚡ 굴단 Q 지옥 불길 연출 그래프', desc: 'Effect DAG + Actor 트리거 + 실제 복원 WAV 사운드 동시 재생' },
      { tab: 'choreography', action: () => selectChoreography('ArthasHowlingBlast'), title: '❄️ 아서스 W 울부짖는 한파 연출', desc: '바닥 Splat 프로젝터(PROJ) + 4파티클 + 빙결 SFX 싱크' },
      { tab: 'shaders', action: () => { switchTab('shaders'); selectGodotShader('hos_cloaking_stealth'); }, title: '🎨 은신(Cloak) · 충격파 셰이더 랩', desc: '원본 84종 Blizzard .fx + 실시간 WebGL2 & Godot 4.7 .gdshader' },
      { tab: 'sounds', action: () => { switchTab('sounds'); if (DATA.audio_bank[0]) playAudio(DATA.audio_bank[0]); }, title: '🔊 IMA-ADPCM 복원 사운드 뱅크', desc: '29곡 영웅 스킬·UI·전장 오디오 + Web Audio FFT 스펙트럼' },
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
  // TAB 2: 3D / VFX / Animations Viewer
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
    $('viewer-overlay').textContent = `로딩 중... (${fmtBytes(m.glb_bytes)})`;
    $('viewer-overlay').classList.remove('hidden');

    try {
      const anims = await glbViewer.loadGlb(m.glb_url);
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
      $('viewer-overlay').textContent = 'GLB 로드 오류: ' + e.message;
    }
  }

  // ---------------------------------------------------------------------------
  // TAB 3: Effects & Visual Choreography
  // ---------------------------------------------------------------------------
  function renderChoreoList() {
    $('choreo-list').innerHTML = DATA.choreographies.map(c => `
      <button class="list-item ${currentChoreo && currentChoreo.id === c.id ? 'active' : ''}" data-id="${esc(c.id)}">
        <div class="t"><span>${esc(c.hero_ko)} · ${esc(c.name_ko)}</span><span class="pill fel">${esc(c.slot)}</span></div>
        <div class="s">DAG ${c.effect_dag.nodes.length}노드 · 연출 액터 ${c.actors.length}개</div>
      </button>`).join('');
    $('choreo-list').querySelectorAll('.list-item').forEach(b => {
      b.addEventListener('click', () => selectChoreography(b.dataset.id));
    });
  }

  function selectChoreography(id) {
    const c = DATA.choreographies.find(x => x.id === id) || DATA.choreographies[0];
    if (!c) return;
    currentChoreo = c;
    renderChoreoList();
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

    playStagingChoreography(c, false);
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

  // Interactive 2D Visual Staging Canvas + Synchronized Real HoS SFX
  function playStagingChoreography(c, withSound) {
    if (stageAnim) cancelAnimationFrame(stageAnim);
    const canvas = $('staging-canvas');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const [c1, c2, cBg] = c.palette;
    const startTs = performance.now();
    const dur = 2.6;
    let impactSoundPlayed = false;

    if (withSound && c.sfx_launch) {
      const a1 = new Audio(c.sfx_launch);
      a1.volume = 0.75;
      a1.play().catch(() => {});
    }

    const particles = [];
    const spawnBurst = (x, y, count, speed, col) => {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.3 + Math.random() * 0.9) * speed;
        particles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1.0, r: 2 + Math.random() * 5, col });
      }
    };

    const caster = { x: 170, y: H * 0.56 };
    const target = { x: W - 190, y: H * 0.56 };
    let lastT = 0;
    let burstDone = [false, false, false];

    const step = (now) => {
      const t = (now - startTs) / 1000;
      const dt = Math.min(0.05, t - lastT);
      lastT = t;

      // Background Nexus arena strip
      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(56,189,248,0.12)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < W; gx += 45) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
      for (let gy = 0; gy < H; gy += 45) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }

      // Screen shake on impact
      let shakeX = 0, shakeY = 0;
      if (t > 0.72 && t < 1.05) {
        const m = (1.05 - t) * 14;
        shakeX = (Math.random() - 0.5) * m; shakeY = (Math.random() - 0.5) * m;
      }
      ctx.save();
      ctx.translate(shakeX, shakeY);

      // Phase label
      let phaseText = '';
      if (t < 0.35) phaseText = '[Phase 1: CastStart / Telegraph Splat] Abil.SourceCastStart -> CActorSplat + CastFX';
      else if (t < 0.85) phaseText = '[Phase 2: Launch / Active VFX] CEffectCreatePersistent / LaunchMissile -> Particle & Ribbon';
      else if (t < 1.7) phaseText = '[Phase 3: Impact Burst + CC/SFX] CEffectDamage -> ImpactFX + CameraShake + CSound';
      else phaseText = '[Phase 4: Aftermath / Decay] Behavior Buff/DoT Fade -> Actor Destroy';
      $('stage-phase').textContent = `${phaseText}  (t=${Math.min(t, dur).toFixed(2)}s)`;

      // Play impact SFX at impact beat
      if (withSound && !impactSoundPlayed && t >= 0.75 && c.sfx_impact) {
        impactSoundPlayed = true;
        const a2 = new Audio(c.sfx_impact);
        a2.volume = 0.8;
        a2.play().catch(() => {});
      }

      // Draw Caster & Target units
      const drawUnit = (u, color, lbl) => {
        ctx.beginPath(); ctx.arc(u.x, u.y, 26, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = '#e2e8f0'; ctx.stroke();
        ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(lbl, u.x, u.y + 44);
      };
      drawUnit(caster, '#1d4ed8', c.hero_ko + ' (시전자)');
      drawUnit(target, '#991b1b', '적 영웅 (대상)');

      // Archetype-specific visual choreography
      ctx.globalCompositeOperation = 'lighter';
      if (c.visual_archetype === 'cone_wave') {
        const prog = Math.min(1, Math.max(0, (t - 0.15) / 0.75));
        const r = 35 + prog * 490;
        ctx.beginPath(); ctx.moveTo(caster.x, caster.y);
        ctx.arc(caster.x, caster.y, r, -0.34, 0.34); ctx.closePath();
        const grad = ctx.createRadialGradient(caster.x, caster.y, 20, caster.x, caster.y, r);
        grad.addColorStop(0, cBg); grad.addColorStop(0.65, c1 + '99'); grad.addColorStop(1, c2 + 'dd');
        ctx.fillStyle = grad;
        if (t < 1.35) ctx.fill();
        if (prog > 0.75 && !burstDone[0]) { burstDone[0] = true; spawnBurst(target.x, target.y, 40, 170, c1); }
      } else if (c.visual_archetype === 'channel_beam') {
        if (t > 0.18 && t < 2.15) {
          for (let k = 0; k < 4; k++) {
            ctx.beginPath(); ctx.moveTo(caster.x, caster.y);
            for (let s = 1; s <= 18; s++) {
              const u = s / 18;
              const bx = caster.x + (target.x - caster.x) * u;
              const by = caster.y + Math.sin(u * 12 - t * 14 + k * 1.5) * (10 + k * 5) * Math.sin(u * Math.PI);
              ctx.lineTo(bx, by);
            }
            ctx.strokeStyle = k % 2 === 0 ? c1 : c2;
            ctx.lineWidth = 6 - k; ctx.stroke();
          }
          if (Math.random() < 0.45) spawnBurst(target.x, target.y, 2, 70, c1);
        }
      } else if (c.visual_archetype === 'triple_blast') {
        for (let b = 0; b < 3; b++) {
          const bx = caster.x + 190 + b * 170;
          const bt = t - (0.25 + b * 0.38);
          if (bt > -0.25 && bt < 0.9) {
            ctx.beginPath(); ctx.arc(bx, caster.y, 68, 0, Math.PI * 2);
            ctx.strokeStyle = c1; ctx.lineWidth = 2.5; ctx.stroke();
            if (bt > 0) {
              const rad = Math.min(72, bt * 260);
              ctx.beginPath(); ctx.arc(bx, caster.y, rad, 0, Math.PI * 2);
              ctx.fillStyle = c1 + '77'; ctx.fill();
              if (!burstDone[b]) { burstDone[b] = true; spawnBurst(bx, caster.y, 28, 150, b % 2 ? c2 : c1); }
            }
          }
        }
      } else if (c.visual_archetype === 'aoe_fear_ring' || c.visual_archetype === 'frost_root_splat' || c.visual_archetype === 'orbital_strike') {
        // Splat telegraph then detonation ring
        const detT = 0.72;
        if (t < detT) {
          const p = t / detT;
          ctx.beginPath(); ctx.arc(target.x, target.y, 115, 0, Math.PI * 2);
          ctx.strokeStyle = c1; ctx.lineWidth = 3; ctx.stroke();
          ctx.beginPath(); ctx.arc(target.x, target.y, 115 * p, 0, Math.PI * 2);
          ctx.fillStyle = c1 + '44'; ctx.fill();
        } else if (t < 1.85) {
          const ep = (t - detT) / 1.13;
          ctx.beginPath(); ctx.arc(target.x, target.y, 40 + ep * 135, 0, Math.PI * 2);
          ctx.strokeStyle = c2; ctx.lineWidth = Math.max(1, (1 - ep) * 14); ctx.stroke();
          if (!burstDone[0]) { burstDone[0] = true; spawnBurst(target.x, target.y, 55, 220, c1); spawnBurst(target.x, target.y, 25, 130, c2); }
        }
      } else {
        // Homing or linear missile
        const fly = Math.min(1, Math.max(0, (t - 0.15) / 0.6));
        if (t >= 0.15 && fly < 1) {
          const mx = caster.x + (target.x - caster.x) * fly;
          const my = caster.y - Math.sin(fly * Math.PI) * (c.visual_archetype === 'homing_missile' ? 52 : 0);
          ctx.beginPath(); ctx.arc(mx, my, 18, 0, Math.PI * 2);
          ctx.fillStyle = c1; ctx.fill();
          ctx.beginPath(); ctx.arc(mx, my, 9, 0, Math.PI * 2);
          ctx.fillStyle = c2; ctx.fill();
          spawnBurst(mx, my, 2, 45, c1);
        } else if (fly >= 1 && !burstDone[0]) {
          burstDone[0] = true;
          spawnBurst(target.x, target.y, 45, 200, c2);
        }
      }

      // Update & draw particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= 0.96; p.vy *= 0.96;
        p.life -= dt * 1.15;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
        ctx.fillStyle = p.col; ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();

      if (t < dur) stageAnim = requestAnimationFrame(step);
    };
    stageAnim = requestAnimationFrame(step);
  }

  function bindDataExplorers() {
    const renderEff = (q = '') => {
      const ql = q.toLowerCase();
      const rows = DATA.effects_table.filter(e => !ql || e.id.toLowerCase().includes(ql) || e.type.toLowerCase().includes(ql)).slice(0, 120);
      $('eff-table-body').innerHTML = rows.map(e => `
        <tr>
          <td class="mono">${esc(e.id)}</td>
          <td><span class="pill">${esc(e.type)}</span></td>
          <td class="mono muted">${esc(Object.entries(e.params || {}).map(([k, v]) => `${k}:${v}`).join(' '))} ${e.links.length ? '→ ' + esc(e.links.slice(0, 3).join(', ')) : ''}</td>
        </tr>`).join('');
    };
    const renderAct = (q = '') => {
      const ql = q.toLowerCase();
      const rows = DATA.actors_table.filter(a => !ql || a.id.toLowerCase().includes(ql) || a.type.toLowerCase().includes(ql)).slice(0, 120);
      $('act-table-body').innerHTML = rows.map(a => `
        <tr>
          <td class="mono">${esc(a.id)}</td>
          <td><span class="pill purple">${esc(a.type)}</span></td>
          <td class="mono muted">${a.events.slice(0, 2).map(ev => `${esc(ev.terms)} → ${esc(ev.send)}`).join('<br>')}</td>
        </tr>`).join('');
    };
    renderEff(); renderAct();
    $('eff-search').addEventListener('input', e => renderEff(e.target.value));
    $('act-search').addEventListener('input', e => renderAct(e.target.value));
    $('btn-play-staging').addEventListener('click', () => { if (currentChoreo) playStagingChoreography(currentChoreo, true); });
  }

  // ---------------------------------------------------------------------------
  // TAB 4: Shader Lab (6 Godot .gdshader + 84 Blizzard .fx)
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
  // TAB 5: Sound Bank + Web Audio FFT/Waveform Visualizer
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
      // Spectrum bars
      const bw = W / freq.length;
      for (let i = 0; i < freq.length; i++) {
        const h = (freq[i] / 255) * H * 0.85;
        ctx.fillStyle = `hsl(${190 + (i / freq.length) * 90}, 85%, 55%)`;
        ctx.fillRect(i * bw, H - h, Math.max(2, bw - 2), h);
      }
      // Waveform overlay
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
  // TAB 6: 91 Heroes & Icons Catalog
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
    renderOverview();
    renderModelList();
    renderChoreoList();
    bindDataExplorers();
    selectChoreography(DATA.choreographies[0]?.id);
    renderShadersTab();
    renderSoundsTab();
    renderHeroesTab();
  }

  boot().catch(err => {
    document.body.insertAdjacentHTML('afterbegin', `<div style="background:#7f1d1d;color:#fff;padding:14px;font-weight:700">카탈로그 로드 오류: ${esc(err.message)}</div>`);
  });
})();
