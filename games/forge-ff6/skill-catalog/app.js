(() => {
  const CAT_ORDER = [
    ['all', '전체'],
    ['white_magic', '백마법'],
    ['black_magic', '흑마법'],
    ['effect_magic', '간접마법'],
    ['esper', '소환 (마석)'],
    ['bushido', '필살검'],
    ['blitz', '필살기'],
    ['lore', '청마법'],
    ['dance', '춤'],
    ['tools', '기계'],
    ['magitek', '마도'],
    ['desperation', '빈사 필살기'],
    ['slot', '슬롯'],
    ['command', '고유 커맨드'],
    ['rage', '날뛰기'],
    ['monster_skill', '몬스터 기술'],
  ];

  const PLAYER_CATS = new Set([
    'white_magic', 'black_magic', 'effect_magic', 'esper', 'bushido',
    'blitz', 'lore', 'dance', 'tools', 'magitek', 'desperation', 'slot', 'command'
  ]);

  let catalog = null;
  let state = {
    cat: 'all',
    lang: 'ko',
    query: '',
    attr: 'all',
    sort: 'id',
    onlyAudio: false,
    onlyPlayer: true,
    pageSize: 90,
  };

  const els = {
    statsPill: document.getElementById('statsPill'),
    bgmSelect: document.getElementById('bgmSelect'),
    bgmPlayBtn: document.getElementById('bgmPlayBtn'),
    bgmStopBtn: document.getElementById('bgmStopBtn'),
    bgmStatus: document.getElementById('bgmStatus'),
    bgmPlayer: document.getElementById('bgmPlayer'),
    sePlayer: document.getElementById('sePlayer'),
    catTabs: document.getElementById('catTabs'),
    searchInput: document.getElementById('searchInput'),
    attrFilter: document.getElementById('attrFilter'),
    sortSelect: document.getElementById('sortSelect'),
    onlyAudioChk: document.getElementById('onlyAudioChk'),
    onlyPlayerChk: document.getElementById('onlyPlayerChk'),
    resultCount: document.getElementById('resultCount'),
    skillGrid: document.getElementById('skillGrid'),
    loadMoreWrap: document.getElementById('loadMoreWrap'),
    loadMoreBtn: document.getElementById('loadMoreBtn'),
    modalBackdrop: document.getElementById('modalBackdrop'),
    modalBody: document.getElementById('modalBody'),
    modalClose: document.getElementById('modalClose'),
  };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function displayName(sk) {
    if (state.lang === 'en') return sk.name_en || sk.name_ko || sk.name_ja;
    if (state.lang === 'ja') return sk.name_ja || sk.name_ko || sk.name_en;
    return sk.name_ko || sk.name_en || sk.name_ja;
  }
  function displayDesc(sk) {
    if (state.lang === 'en') return sk.desc_en || sk.desc_ko || '';
    return sk.desc_ko || sk.desc_en || '';
  }

  function dotHtml(sk) {
    if (sk.cat === 'white_magic' || sk.icon === '<IC_WMGC>') return '<span class="magic-dot dot-white" title="백마법"></span>';
    if (sk.cat === 'black_magic' || sk.icon === '<IC_BMGC>') return '<span class="magic-dot dot-black" title="흑마법"></span>';
    if (sk.cat === 'effect_magic' || sk.icon === '<IC_IMGC>') return '<span class="magic-dot dot-effect" title="간접마법"></span>';
    if (sk.cat === 'lore' || sk.icon === '<IC_LMGC>') return '<span class="magic-dot dot-lore" title="청마법"></span>';
    if (sk.cat === 'esper') return '<span class="magic-dot dot-esper" title="소환마석"></span>';
    return '';
  }

  let activeSeBtn = null;
  function playSe(wavRel, btnEl) {
    if (!wavRel) return;
    if (activeSeBtn) activeSeBtn.classList.remove('playing');
    els.sePlayer.src = '/media/audio/' + encodeURI(wavRel);
    els.sePlayer.currentTime = 0;
    els.sePlayer.play().catch(() => {});
    if (btnEl) {
      btnEl.classList.add('playing');
      activeSeBtn = btnEl;
    }
  }
  els.sePlayer.addEventListener('ended', () => {
    if (activeSeBtn) activeSeBtn.classList.remove('playing');
    activeSeBtn = null;
  });

  function renderTabs() {
    const counts = catalog.meta.category_counts || {};
    const total = catalog.skills.length;
    els.catTabs.innerHTML = CAT_ORDER.map(([id, label]) => {
      const cnt = id === 'all' ? total : (counts[id] || 0);
      if (id !== 'all' && cnt === 0) return '';
      return `<button class="cat-tab ${state.cat === id ? 'active' : ''}" data-cat="${id}">${esc(label)} <span class="cnt">${cnt}</span></button>`;
    }).join('');
  }

  function getFiltered() {
    const q = state.query.trim().toLowerCase();
    let list = catalog.skills.filter((sk) => {
      if (state.cat !== 'all' && sk.cat !== state.cat) return false;
      if (state.cat === 'all' && state.onlyPlayer && !PLAYER_CATS.has(sk.cat)) return false;
      if (state.attr !== 'all' && String(sk.attr_id) !== state.attr) return false;
      if (state.onlyAudio && !sk.se_wav) return false;
      if (q) {
        const hay = [
          sk.name_ko, sk.name_en, sk.name_ja, sk.desc_ko, sk.desc_en,
          sk.subcat, sk.attr_ko, sk.process_prog, ...(sk.conditions || []), ...(sk.learn || [])
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (state.sort) {
        case 'power_desc': return b.power - a.power || a.id - b.id;
        case 'mp_desc': return b.mp - a.mp || a.id - b.id;
        case 'mp_asc': return a.mp - b.mp || a.id - b.id;
        case 'acc_desc': return b.accuracy - a.accuracy || a.id - b.id;
        case 'name': return displayName(a).localeCompare(displayName(b), state.lang);
        default: return a.id - b.id;
      }
    });
    return list;
  }

  function renderGrid() {
    const filtered = getFiltered();
    const shown = filtered.slice(0, state.pageSize);
    els.resultCount.textContent = `총 ${filtered.length.toLocaleString()}개 표시 (${shown.length}개 렌더링)`;

    els.skillGrid.innerHTML = shown.map((sk) => {
      const name = displayName(sk);
      const subName = state.lang === 'ko' ? [sk.name_en, sk.name_ja].filter(Boolean).join(' · ') : [sk.name_ko, sk.name_ja].filter(Boolean).join(' · ');
      const desc = displayDesc(sk) || (sk.esper ? sk.esper.summon_desc_ko : '');
      const attrStyle = `color:${sk.attr_color};border-color:${sk.attr_color}55`;
      const flags = [
        sk.reflectable ? '리플렉 가능' : '리플렉 무시',
        sk.boss_immune ? '보스 면역' : null,
        ...(sk.conditions || []).slice(0, 2)
      ].filter(Boolean).join(' · ');

      const esperHtml = sk.esper && sk.esper.spells && sk.esper.spells.length
        ? `<div class="esper-spells">${sk.esper.spells.map((sp) => `<span class="esper-spell-tag">${esc(sp.name_ko)} ×${sp.rate}</span>`).join('')}</div>`
        : '';

      const blitzHtml = sk.blitz_input ? `<div class="blitz-box">커맨드: ${esc(sk.blitz_input)}</div>` : '';

      return `
      <article class="skill-card" data-id="${sk.id}">
        <div class="card-top">
          <div class="card-title-wrap">
            <div class="card-title">${dotHtml(sk)}<span>${esc(name)}</span></div>
            <div class="card-sub">#${sk.id} · ${esc(sk.subcat)}${subName ? ' · ' + esc(subName) : ''}</div>
          </div>
          <div class="badges">
            ${sk.mp > 0 ? `<span class="pill pill-mp">MP ${sk.mp}</span>` : ''}
            <span class="pill" style="${attrStyle}">${esc(sk.attr_ko)}</span>
          </div>
        </div>
        ${desc ? `<p class="card-desc">${esc(desc)}</p>` : ''}
        ${blitzHtml}
        ${esperHtml}
        <div class="metrics-row">
          <div class="metric"><span>위력</span><strong>${sk.power || '-'}</strong></div>
          <div class="metric"><span>명중</span><strong>${sk.accuracy ? sk.accuracy + '%' : '-'}</strong></div>
          <div class="metric"><span>범위</span><strong>${esc(sk.range_ko)}</strong></div>
          <div class="metric"><span>대기</span><strong>${sk.wait || 0}</strong></div>
        </div>
        <div class="card-footer">
          <span class="flags-text" title="${esc(flags)}">${esc(flags || sk.sys_ko)}</span>
          <div class="card-actions">
            <button class="preview-btn" data-id="${sk.id}" type="button">⚔ 미리보기</button>
            ${sk.se_wav ? `<button class="se-btn" data-wav="${esc(sk.se_wav)}" type="button">▶ 효과음</button>` : '<span class="se-none">무음</span>'}
          </div>
        </div>
      </article>`;
    }).join('');

    if (filtered.length > shown.length) {
      els.loadMoreWrap.hidden = false;
      els.loadMoreBtn.textContent = `더 보기 (${shown.length} / ${filtered.length})`;
    } else {
      els.loadMoreWrap.hidden = true;
    }
  }

  function openModal(sk) {
    const isMagic = ['white_magic', 'black_magic', 'effect_magic', 'esper', 'lore', 'magitek', 'dance'].includes(sk.cat);
    const learnHtml = sk.learn && sk.learn.length
      ? sk.learn.map((l) => `<span class="pill pill-cat">${esc(l)}</span>`).join(' ')
      : '<span style="color:var(--muted)">기본 보유 / 이벤트 / 몬스터 전용</span>';
    const condHtml = sk.conditions && sk.conditions.length
      ? sk.conditions.map((c) => `<span class="pill">${esc(c)}</span>`).join(' ')
      : '<span style="color:var(--muted)">없음</span>';

    const esperSection = sk.esper ? `
      <div class="modal-section">
        <h3>마석 습득 마법 목록</h3>
        <div class="esper-spells">
          ${sk.esper.spells.map((sp) => `<span class="esper-spell-tag">${esc(sp.name_ko)} (${esc(sp.name_en)}) — AP ×${sp.rate}</span>`).join('')}
        </div>
      </div>` : '';

    els.modalBody.innerHTML = `
      <div class="card-top" style="padding-right:36px">
        <div>
          <span class="badge-ff">${esc(sk.subcat)} · ID #${sk.id}</span>
          <h2 id="modalTitle" style="font-size:21px;margin-top:4px">${dotHtml(sk)} ${esc(sk.name_ko)}</h2>
          <p class="card-sub">${esc(sk.name_en)} / ${esc(sk.name_ja)}</p>
        </div>
        <div class="badges">
          ${sk.mp > 0 ? `<span class="pill pill-mp">MP ${sk.mp}</span>` : ''}
          <span class="pill" style="color:${sk.attr_color};border-color:${sk.attr_color}66">${esc(sk.attr_ko)}</span>
          ${sk.process_prog ? `<span class="pill pill-prog">${esc(sk.process_prog)}</span>` : ''}
        </div>
      </div>

      ${(sk.desc_ko || (sk.esper && sk.esper.summon_desc_ko)) ? `<p style="margin-top:10px;color:#dbe7ff">${esc(sk.desc_ko || sk.esper.summon_desc_ko)}</p>` : ''}
      ${sk.blitz_input ? `<div class="blitz-box" style="margin-top:10px">필살기 입력 커맨드: ${esc(sk.blitz_input)}</div>` : ''}

      <div class="metrics-row" style="margin-top:12px">
        <div class="metric"><span>표준 위력</span><strong>${sk.power}</strong></div>
        <div class="metric"><span>명중률</span><strong>${sk.accuracy}%</strong></div>
        <div class="metric"><span>대상 범위</span><strong>${esc(sk.range_ko)}</strong></div>
        <div class="metric"><span>영창 대기</span><strong>${sk.wait}</strong></div>
      </div>

      <div class="modal-section">
        <h3>전투 미리보기 &amp; 오디오 자산</h3>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <button class="preview-btn" id="mPreviewBtn" type="button">⚔ 전투 시뮬레이션 미리보기</button>
          ${sk.se_wav ? `<button class="se-btn" id="mSe1" data-wav="${esc(sk.se_wav)}">▶ 메인 효과음 재생</button>` : '<span style="color:var(--muted);font-size:12px">연결된 효과음 없음</span>'}
          ${sk.se_wav2 ? `<button class="se-btn" id="mSe2" data-wav="${esc(sk.se_wav2)}">▶ 보조 효과음 재생</button>` : ''}
          ${sk.effect_name ? `<span class="pill pill-prog">Effect: ${esc(sk.effect_name)}</span>` : ''}
          <span class="pill">${sk.reflectable ? '리플렉 반사됨' : '리플렉 무시'}</span>
          ${sk.boss_immune ? '<span class="pill">보스 면역</span>' : ''}
        </div>
      </div>

      ${esperSection}

      <div class="modal-section">
        <h3>습득 경로 &amp; 부여 상태이상</h3>
        <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px">${learnHtml}</div>
        <div style="display:flex;flex-wrap:wrap;gap:5px">${condHtml}</div>
      </div>

      <div class="modal-section">
        <h3>IL2CPP 실측 수식 시뮬레이터 (FF6 PR ARM64)</h3>
        <div class="sim-grid">
          <label class="sim-field">시전자 레벨<input id="simLv" type="number" value="40" min="1" max="99" /></label>
          <label class="sim-field">${isMagic ? '마력 (Magic)' : '힘 (Strength)'}<input id="simStat" type="number" value="45" min="1" max="128" /></label>
          <label class="sim-field">민첩 (Agility)<input id="simAgi" type="number" value="35" min="1" max="128" /></label>
          <label class="sim-field">대상 방어력<input id="simDef" type="number" value="80" min="0" max="255" /></label>
          <label class="sim-field">속성 배율<select id="simAttr">
            <option value="1">보통 (1.0x)</option>
            <option value="2">약점 (2.0x)</option>
            <option value="0.5">반감 (0.5x)</option>
            <option value="0">무효 (0x)</option>
          </select></label>
          <label class="sim-field">상태/범위 보정<select id="simMod">
            <option value="1">단일 통상 (1.0x)</option>
            <option value="0.5">전체화 / 셸 (0.5x)</option>
            <option value="1.5">트랜스 / 크리티컬 (1.5x)</option>
          </select></label>
        </div>
        <div class="sim-output" id="simOutput"></div>
      </div>
    `;

    function recalcSim() {
      const lv = Math.max(1, Number(document.getElementById('simLv').value) || 1);
      const stat = Math.max(1, Number(document.getElementById('simStat').value) || 1);
      const agi = Math.max(1, Number(document.getElementById('simAgi').value) || 1);
      const def = Math.min(255, Math.max(0, Number(document.getElementById('simDef').value) || 0));
      const attrM = Number(document.getElementById('simAttr').value);
      const modM = Number(document.getElementById('simMod').value);

      // FF6 PR verified constants: defense attenuation (255 - def) / 256.0, chanting = (wait*20)/((agi*0.5)+20)
      let rawBase = sk.power > 0
        ? (isMagic ? (sk.power * 4 + (lv * stat * sk.power) / 32) : (sk.power + ((lv * lv * (sk.power + stat * 2)) / 256) * 1.5))
        : 0;
      const afterDef = rawBase * ((255 - def) / 256.0);
      const finalDmg = Math.min(9999, Math.round(afterDef * attrM * modM));
      const chantSec = sk.wait > 0 ? ((sk.wait * 20.0) / ((agi * 0.5) + 20.0)).toFixed(2) : '0.00';
      const atbTick = ((21 / 100) * ((agi / 20 + 1.0) * 30.0)).toFixed(1);
      document.getElementById('simOutput').innerHTML = `
        <div>예상 데미지(캡 9999): <strong>${finalDmg.toLocaleString()}</strong></div>
        <div>영창 시간(통상): <strong>${chantSec}s</strong></div>
        <div>아군 ATB 계수(550 만충): <strong>${atbTick}/tick</strong></div>
      `;
    }

    ['simLv', 'simStat', 'simAgi', 'simDef', 'simAttr', 'simMod'].forEach((id) => {
      document.getElementById(id).addEventListener('input', recalcSim);
    });
    recalcSim();

    const mp = document.getElementById('mPreviewBtn');
    if (mp) mp.addEventListener('click', () => {
      els.modalBackdrop.hidden = true;
      window.FF6BattleSim.open(sk);
    });
    const s1 = document.getElementById('mSe1');
    const s2 = document.getElementById('mSe2');
    if (s1) s1.addEventListener('click', () => playSe(s1.dataset.wav, s1));
    if (s2) s2.addEventListener('click', () => playSe(s2.dataset.wav, s2));

    els.modalBackdrop.hidden = false;
  }

  function bindEvents() {
    els.catTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.cat-tab');
      if (!btn) return;
      state.cat = btn.dataset.cat;
      state.pageSize = 90;
      renderTabs();
      renderGrid();
    });

    document.querySelectorAll('.lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.lang-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.lang = btn.dataset.lang;
        populateBgm();
        renderGrid();
      });
    });

    els.searchInput.addEventListener('input', (e) => { state.query = e.target.value; state.pageSize = 90; renderGrid(); });
    els.attrFilter.addEventListener('change', (e) => { state.attr = e.target.value; state.pageSize = 90; renderGrid(); });
    els.sortSelect.addEventListener('change', (e) => { state.sort = e.target.value; renderGrid(); });
    els.onlyAudioChk.addEventListener('change', (e) => { state.onlyAudio = e.target.checked; state.pageSize = 90; renderGrid(); });
    els.onlyPlayerChk.addEventListener('change', (e) => { state.onlyPlayer = e.target.checked; state.pageSize = 90; renderGrid(); });
    els.loadMoreBtn.addEventListener('click', () => { state.pageSize += 120; renderGrid(); });

    els.skillGrid.addEventListener('click', (e) => {
      const prevBtn = e.target.closest('.preview-btn');
      if (prevBtn) {
        e.stopPropagation();
        const sk = catalog.skills.find((x) => x.id === Number(prevBtn.dataset.id));
        if (sk && window.FF6BattleSim) window.FF6BattleSim.open(sk);
        return;
      }
      const seBtn = e.target.closest('.se-btn');
      if (seBtn) {
        e.stopPropagation();
        playSe(seBtn.dataset.wav, seBtn);
        return;
      }
      const card = e.target.closest('.skill-card');
      if (!card) return;
      const id = Number(card.dataset.id);
      const sk = catalog.skills.find((x) => x.id === id);
      if (sk) openModal(sk);
    });

    els.modalClose.addEventListener('click', () => { els.modalBackdrop.hidden = true; });
    els.modalBackdrop.addEventListener('click', (e) => { if (e.target === els.modalBackdrop) els.modalBackdrop.hidden = true; });
    const openFullBtn = document.getElementById('openFullBattleBtn');
    if (openFullBtn) {
      openFullBtn.addEventListener('click', () => {
        if (window.FF6BattleSim) window.FF6BattleSim.openFullBattle();
      });
    }
    const simClose = document.getElementById('battleSimClose');
    const simBackdrop = document.getElementById('battleSimBackdrop');
    if (simClose) simClose.addEventListener('click', () => window.FF6BattleSim.close());
    if (simBackdrop) simBackdrop.addEventListener('click', (e) => { if (e.target === simBackdrop) window.FF6BattleSim.close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        els.modalBackdrop.hidden = true;
        if (window.FF6BattleSim) window.FF6BattleSim.close();
      }
    });

    els.bgmPlayBtn.addEventListener('click', () => {
      const wav = els.bgmSelect.value;
      if (!wav) return;
      els.bgmPlayer.src = '/media/audio/' + encodeURI(wav);
      els.bgmPlayer.play().then(() => {
        els.bgmStatus.textContent = '재생 중: ' + els.bgmSelect.options[els.bgmSelect.selectedIndex].text;
      }).catch((err) => {
        els.bgmStatus.textContent = '재생 실패: ' + err.message;
      });
    });
    els.bgmStopBtn.addEventListener('click', () => {
      els.bgmPlayer.pause();
      els.bgmPlayer.currentTime = 0;
      els.bgmStatus.textContent = '정지됨';
    });
  }

  function populateBgm() {
    const prev = els.bgmSelect.value;
    els.bgmSelect.innerHTML = (catalog.bgm || []).map((b) => {
      const title = state.lang === 'en' ? (b.title_en || b.title_ko) : b.title_ko;
      return `<option value="${esc(b.wav)}">${String(b.id).padStart(2, '0')}. ${esc(title)}</option>`;
    }).join('');
    if (prev) els.bgmSelect.value = prev;
  }

  async function init() {
    try {
      const res = await fetch('/api/catalog.json');
      catalog = await res.json();
      const seCnt = catalog.skills.filter((s) => s.se_wav).length;
      els.statsPill.textContent = `스킬 ${catalog.skills.length} · 효과음 ${seCnt} · OST ${catalog.bgm.length}`;
      populateBgm();
      renderTabs();
      renderGrid();
      bindEvents();
      const qp = new URLSearchParams(location.search);
      const previewParam = qp.get('preview');
      if (previewParam && window.FF6BattleSim) {
        const low = previewParam.toLowerCase();
        let sk = catalog.skills.find((s) =>
          String(s.id) === previewParam ||
          (s.vfx_name && s.vfx_name.toLowerCase() === low) ||
          (s.name_en && s.name_en.toLowerCase() === low)
        );
        // v11: Direct preview fallback for ALL 781 Unity ef_* prefabs (including Boss/Weapon/Event VFX like ef_ff6_southerncross, ef_ff6_lastbossend, ef_ff6_hitslashultima!)
        if (!sk && /^ef_[a-z0-9_]+$/i.test(low)) {
          try {
            const pRes = await fetch(`/api/vfx/${encodeURIComponent(low)}.json`);
            if (pRes.ok) {
              const pf = await pRes.json();
              const rawName = low.replace(/^ef_ff[06]_/i, '');
              const prettyEn = rawName.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
              const isSelfOrHeal = /reraise|transform|runic|protect|shell|haste|regen|cure|stat|startaction/i.test(low);
              const isWeapon = /hitslash|hitstab|hitkatana|hitbrush|hitclaw|trailslash|hitassassin/i.test(low);
              sk = {
                id: 0,
                name_ko: prettyEn,
                name_en: low,
                cat: isWeapon ? 'weapon_vfx' : (/esp/i.test(low) ? 'esper' : (/dsp/i.test(low) ? 'desperation' : 'vfx_direct')),
                cat_ko: isWeapon ? '무기 타격 VFX' : 'Unity VFX 직접 미리보기',
                attr_ko: '무속성',
                attr_id: 0,
                power: 88,
                mp: 0,
                range_ko: isSelfOrHeal ? '아군 단일' : (pf.usageType === 1 ? '적 전체' : '적 단일'),
                sys_ko: isSelfOrHeal ? '보조' : '공격',
                vfx_name: low,
                effect_name: low,
                se_wav: (pf.audio && pf.audio.se1) || '',
                se_wav2: (pf.audio && pf.audio.se2) || '',
              };
            }
          } catch (_) {}
        }
        const simt = Number(qp.get('simt')) || 0;
        if (sk) window.FF6BattleSim.open(sk, simt > 0 ? { jumpToSec: simt } : undefined);
      } else if (location.hash === '#battle' || qp.get('mode') === 'battle') {
        const fid = Number(qp.get('formation')) || 0;
        const openDrawer = qp.get('drawer') === '1';
        if (window.FF6BattleSim) window.FF6BattleSim.openFullBattle({ formationId: fid || undefined, openDrawer });
      }
    } catch (err) {
      els.statsPill.textContent = '데이터 로드 오류';
      els.skillGrid.innerHTML = `<p style="color:#fca5a5">카탈로그 로드 실패: ${esc(err.message)}</p>`;
    }
  }

  init();
})();
