// FF6 Pixel Remaster — Authentic Signature Command Mini-Games
// 1. Cyan Bushido (KillingSwordProvider) Real-time 1..8 Charge Gauge
// 2. Sabin Blitz 8-Direction Command Input Pad + Keyboard Combo Matcher
// 3. Setzer Slot 3-Reel Spinning Slot Machine
window.FF6MiniGames = (() => {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  // =========================================================================
  // 1. CYAN BUSHIDO CHARGE GAUGE (Lv.1 Fang .. Lv.8 Oblivion)
  // =========================================================================
  function mountBushido(container, abilities, onConfirm, playTick) {
    let level = 1;
    let progress = 0; // 0..8 continuous
    let running = true;
    let raf = null;
    let lastTs = performance.now();

    const names = abilities.slice(0, 8);
    container.innerHTML = `
      <div class="mg-box">
        <div class="mg-title">⚔ 필살검 게이지 (원작 차징 · Space/클릭으로 발동)</div>
        <div class="mg-bushido-bar">
          <div class="mg-bushido-fill" id="mgBushFill"></div>
          <div class="mg-bushido-ticks">${names.map((_, i) => `<span>${i + 1}</span>`).join('')}</div>
        </div>
        <div class="mg-bushido-now">
          <span>현재 단계: <strong id="mgBushName">Lv.1 ${esc(names[0]?.ko || '아')}</strong></span>
          <button id="mgBushFire" class="btn-battle-launch" type="button">⚡ 지금 발동!</button>
        </div>
        <div class="mg-quick-label">또는 즉시 선택:</div>
        <div class="fb-sub-grid">
          ${names.map((ab, i) => `
            <button class="fb-sub-btn" data-bidx="${i}" type="button">
              <span>Lv.${i + 1} ${esc(ab.ko)}</span>
              <small>위력 ${ab.power || '-'}${ab.vfx ? ' ✨' : ''}</small>
            </button>
          `).join('')}
        </div>
      </div>
    `;

    const fillEl = container.querySelector('#mgBushFill');
    const nameEl = container.querySelector('#mgBushName');

    function cleanup() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    }

    function fire(idx) {
      cleanup();
      const chosen = names[Math.max(0, Math.min(names.length - 1, idx))];
      if (chosen) onConfirm(chosen);
    }

    container.querySelector('#mgBushFire').addEventListener('click', () => fire(level - 1));
    container.querySelectorAll('[data-bidx]').forEach((btn) => {
      btn.addEventListener('click', () => fire(Number(btn.dataset.bidx)));
    });

    function tick(now) {
      if (!running) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      // Authentic FF6 Bushido gauge speed: ~0.95s per level (total ~7.6s to Lv.8)
      progress = Math.min(names.length, progress + dt * 1.15);
      const newLv = Math.max(1, Math.min(names.length, Math.floor(progress) + 1));
      if (newLv !== level) {
        level = newLv;
        if (playTick) playTick();
        const cur = names[level - 1];
        if (nameEl && cur) nameEl.textContent = `Lv.${level} ${cur.ko}`;
      }
      if (fillEl) fillEl.style.width = `${Math.min(100, (progress / names.length) * 100).toFixed(1)}%`;
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);

    return {
      cleanup,
      onActionKey: () => fire(level - 1),
    };
  }

  // =========================================================================
  // 2. SABIN BLITZ 8-DIRECTION COMBO INPUT PAD
  // =========================================================================
  const BLITZ_COMBOS = [
    { id: 132, seq: ['←', '→', '←'], label: '← → ←' },
    { id: 133, seq: ['↓', '↙', '←'], label: '↓ ↙ ←' },
    { id: 134, seq: ['↑', '↓', '↑'], label: '↑ ↓ ↑ (X Y ↓ ↑)' },
    { id: 135, seq: ['←', '↙', '↓', '↘', '→'], label: '← ↙ ↓ ↘ →' },
    { id: 136, seq: ['↑', '→', '↓', '←'], label: '↑ → ↓ ←' },
    { id: 137, seq: ['↑', '↗', '→', '↘', '↓', '↙', '←'], label: '↑ ↗ → ↘ ↓ ↙ ←' },
    { id: 138, seq: ['→', '←', '→', '←'], label: '→ ← → ←' },
    { id: 139, seq: ['←', '↖', '↑', '↗', '→', '↘', '↓', '↙', '←'], label: '← ↖ ↑ ↗ → ↘ ↓ ↙ ←' },
  ];

  const DPAD_KEYS = ['↖', '↑', '↗', '←', '●', '→', '↙', '↓', '↘'];

  function mountBlitz(container, abilities, onConfirm, playTick) {
    const abMap = new Map(abilities.map((a) => [a.id, a]));
    let buffer = [];

    container.innerHTML = `
      <div class="mg-box">
        <div class="mg-title">🥋 필살기 커맨드 입력 (8방향 패드 또는 즉시 선택)</div>
        <div class="mg-blitz-top">
          <div class="mg-dpad">
            ${DPAD_KEYS.map((k) => k === '●'
              ? `<button class="mg-dpad-btn mg-dpad-exec" data-dir="EXEC" type="button">발동</button>`
              : `<button class="mg-dpad-btn" data-dir="${k}" type="button">${k}</button>`
            ).join('')}
          </div>
          <div class="mg-blitz-readout">
            <div class="mg-blitz-buf" id="mgBlitzBuf">입력 대기 중...</div>
            <div class="mg-blitz-match" id="mgBlitzMatch">방향을 입력하고 [발동] 또는 Enter를 누르세요.</div>
            <div style="display:flex;gap:4px;margin-top:4px">
              <button id="mgBlitzClear" class="btn-audio-ghost" type="button" style="padding:3px 7px;font-size:11px">초기화</button>
              <button id="mgBlitzRun" class="btn-battle-launch" type="button" style="padding:3px 9px;font-size:11px">⚡ 커맨드 발동</button>
            </div>
          </div>
        </div>
        <div class="fb-sub-grid" style="margin-top:6px">
          ${abilities.map((ab) => {
            const cb = BLITZ_COMBOS.find((c) => c.id === ab.id);
            return `<button class="fb-sub-btn" data-blid="${ab.id}" type="button">
              <span>${esc(ab.ko)}${ab.vfx ? ' ✨' : ''}</span>
              <small>${esc(ab.blitz || (cb ? cb.label : ''))}</small>
            </button>`;
          }).join('')}
        </div>
      </div>
    `;

    const bufEl = container.querySelector('#mgBlitzBuf');
    const matchEl = container.querySelector('#mgBlitzMatch');

    function findExactMatch() {
      const s = buffer.join('');
      for (const c of BLITZ_COMBOS) {
        if (c.seq.join('') === s && abMap.has(c.id)) return abMap.get(c.id);
      }
      return null;
    }

    function updateReadout() {
      bufEl.textContent = buffer.length ? buffer.join(' ') : '입력 대기 중...';
      const exact = findExactMatch();
      if (exact) {
        matchEl.innerHTML = `<span style="color:#4ade80;font-weight:800">✔ 일치: ${esc(exact.ko)}! [발동]을 누르세요</span>`;
      } else if (buffer.length > 0) {
        const prefix = buffer.join('');
        const cands = BLITZ_COMBOS.filter((c) => c.seq.join('').startsWith(prefix) && abMap.has(c.id))
          .map((c) => abMap.get(c.id).ko);
        matchEl.textContent = cands.length ? `후보: ${cands.join(', ')}` : '일치하는 커맨드 없음 (폭렬권으로 발동 가능)';
      } else {
        matchEl.textContent = '예: ← → ← (폭렬권), ↓ ↙ ← (오라 캐논)';
      }
    }

    function pushDir(d) {
      if (buffer.length >= 10) buffer.shift();
      buffer.push(d);
      if (playTick) playTick();
      updateReadout();
    }

    function executeBuffer() {
      const exact = findExactMatch();
      if (exact) {
        onConfirm(exact);
      } else if (abilities.length) {
        onConfirm(abilities[0]); // fallback Raging Fist if mistyped
      }
    }

    container.querySelectorAll('.mg-dpad-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.dir;
        if (d === 'EXEC') executeBuffer();
        else pushDir(d);
      });
    });
    container.querySelector('#mgBlitzClear').addEventListener('click', () => { buffer = []; updateReadout(); });
    container.querySelector('#mgBlitzRun').addEventListener('click', executeBuffer);
    container.querySelectorAll('[data-blid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ab = abMap.get(Number(btn.dataset.blid));
        if (ab) onConfirm(ab);
      });
    });

    return {
      cleanup: () => {},
      onActionKey: executeBuffer,
      onArrowKey: (key) => {
        const map = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
        if (map[key]) { pushDir(map[key]); return true; }
        return false;
      },
    };
  }

  // =========================================================================
  // 3. SETZER SLOT 3-REEL SPINNING MACHINE
  // =========================================================================
  const SLOT_SYMS = [
    { icon: '💎', key: 'dia',  label: '다이아', abilityId: 210, ko: '미시디아 토끼' },
    { icon: '🐥', key: 'cho',  label: '초코보', abilityId: 211, ko: '초코보 러시' },
    { icon: '✈',  key: 'air',  label: '비공정', abilityId: 212, ko: '다이빙 봄' },
    { icon: '7️⃣', key: 'sev',  label: '세븐',   abilityId: 213, ko: '세븐 플래시' },
    { icon: '🐉', key: 'bah',  label: '용',     abilityId: 112, ko: '메가 플레어(바하무트)' },
    { icon: '☠️', key: 'bar',  label: 'BAR',    abilityId: 215, ko: '조커 데스' },
  ];

  function mountSlot(container, abilities, onConfirm, playTick) {
    const abMap = new Map(abilities.map((a) => [a.id, a]));
    const reelIdx = [0, 2, 4];
    const stopped = [false, false, false];
    let stopCursor = 0;
    let running = true;
    let timer = null;

    container.innerHTML = `
      <div class="mg-box">
        <div class="mg-title">🎰 세쳐 슬롯 머신 (Space/버튼으로 릴 3개 정지)</div>
        <div class="mg-slot-reels">
          <div class="mg-reel" id="mgReel0">💎</div>
          <div class="mg-reel" id="mgReel1">🐥</div>
          <div class="mg-reel" id="mgReel2">✈</div>
        </div>
        <div class="mg-slot-foot">
          <span id="mgSlotHint">릴 1 회전 중...</span>
          <button id="mgSlotStop" class="btn-battle-launch" type="button">⏹ 릴 정지 (1/3)</button>
        </div>
      </div>
    `;

    const reelEls = [0, 1, 2].map((i) => container.querySelector(`#mgReel${i}`));
    const hintEl = container.querySelector('#mgSlotHint');
    const btnEl = container.querySelector('#mgSlotStop');

    function cleanup() {
      running = false;
      if (timer) clearInterval(timer);
      timer = null;
    }

    timer = setInterval(() => {
      if (!running) return;
      for (let i = 0; i < 3; i++) {
        if (!stopped[i]) {
          reelIdx[i] = (reelIdx[i] + 1) % SLOT_SYMS.length;
          if (reelEls[i]) reelEls[i].textContent = SLOT_SYMS[reelIdx[i]].icon;
        }
      }
    }, 110);

    function stopNextReel() {
      if (!running || stopCursor >= 3) return;
      stopped[stopCursor] = true;
      reelEls[stopCursor].classList.add('stopped');
      if (playTick) playTick();
      stopCursor++;
      if (stopCursor < 3) {
        btnEl.textContent = `⏹ 릴 정지 (${stopCursor + 1}/3)`;
        hintEl.textContent = `릴 ${stopCursor + 1} 회전 중...`;
      } else {
        cleanup();
        const syms = reelIdx.map((idx) => SLOT_SYMS[idx]);
        // Authentic FF6 Slot payout: 3-of-a-kind hits jackpot; 2-of-a-kind hits that symbol; miss -> Mysidian Rabbit / Chocobo Stampede!
        let chosen = syms[0];
        if (syms[0].key === syms[1].key && syms[1].key === syms[2].key) {
          chosen = syms[0];
          hintEl.textContent = `★ 잭팟! [${chosen.ko}] 발동!`;
        } else if (syms[0].key === syms[1].key || syms[0].key === syms[2].key) {
          chosen = syms[0];
          hintEl.textContent = `2개 일치 → [${chosen.ko}] 발동!`;
        } else if (syms[1].key === syms[2].key) {
          chosen = syms[1];
          hintEl.textContent = `2개 일치 → [${chosen.ko}] 발동!`;
        } else {
          chosen = SLOT_SYMS[0]; // Mysidian Rabbit consolation
          hintEl.textContent = `불일치 → [${chosen.ko}] 발동!`;
        }
        const ab = abMap.get(chosen.abilityId) || { id: chosen.abilityId, ko: chosen.ko, en: chosen.key } || abilities[0];
        setTimeout(() => { if (ab) onConfirm(ab); }, 420);
      }
    }

    btnEl.addEventListener('click', stopNextReel);
    return {
      cleanup,
      onActionKey: stopNextReel,
    };
  }

  return { mountBushido, mountBlitz, mountSlot };
})();
