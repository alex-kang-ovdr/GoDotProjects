(() => {
  const CATEGORY_DEFS = [
    { id: "all", label: "전체" },
    { id: "white", label: "백마법" },
    { id: "black", label: "흑마법" },
    { id: "time", label: "시공마법" },
    { id: "summon", label: "소환마법" },
    { id: "summon_act", label: "소환 발동기" },
    { id: "spellblade", label: "마법검" },
    { id: "blue", label: "청마법" },
    { id: "job_ability", label: "직업 어빌리티" },
    { id: "song", label: "노래" },
    { id: "dance", label: "춤추기" },
    { id: "mix", label: "약사 조합" },
    { id: "enemy", label: "적·특수 기술" },
  ];

  const state = {
    catalog: null,
    jobsById: new Map(),
    lang: "ko",
    view: "cards",
    category: "all",
    jobId: 0,
    attrId: -1,
    query: "",
    sort: "default",
    flagReflect: false,
    flagBossOk: false,
    flagPassive: false,
    flagHasMonsters: false,
    animTimer: null,
    battleSim: null,
  };

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function displayName(item) {
    if (state.lang === "en") return item.en || item.ko;
    return item.ko || item.en;
  }

  function displaySubName(item) {
    if (state.lang === "both") return item.en && item.en !== item.ko ? item.en : "";
    if (state.lang === "en") return item.ko && item.ko !== item.en ? item.ko : "";
    return "";
  }

  function displayDesc(item) {
    if (state.lang === "en") return item.desc_en || item.desc_ko || "—";
    if (state.lang === "both") {
      if (item.desc_ko && item.desc_en && item.desc_ko !== item.desc_en) {
        return `${item.desc_ko} / ${item.desc_en}`;
      }
      return item.desc_ko || item.desc_en || "—";
    }
    return item.desc_ko || item.desc_en || "—";
  }

  function jobLabel(jobId) {
    const j = state.jobsById.get(jobId);
    if (!j) return "";
    return state.lang === "en" ? j.en : j.ko;
  }

  function jobSprite(jobId, pose = "Default_00") {
    const j = state.jobsById.get(jobId);
    if (!j || !j.sprites) return "";
    return j.sprites[pose] || j.sprites.Default_00 || "";
  }

  function renderJobsRail() {
    const rail = $("jobsRail");
    rail.innerHTML = state.catalog.jobs
      .map((j) => {
        const sp = j.sprites?.Default_00 || "";
        const active = state.jobId === j.id ? "active" : "";
        return `
          <button class="job-tile ${active}" data-job="${j.id}" title="${esc(j.ko)} (${esc(j.en)}) · STR ${j.str} / VIT ${j.vit} / AGI ${j.agi} / MAG ${j.mag}">
            ${sp ? `<img class="job-sprite" src="${esc(sp)}" alt="${esc(j.ko)}" loading="lazy" />` : ""}
            <span class="job-name">${esc(state.lang === "en" ? j.en : j.ko)}</span>
            <span class="job-abp">${j.max_abp > 0 ? `ABP ${j.max_abp}` : "계승직"}</span>
          </button>`;
      })
      .join("");

    rail.querySelectorAll(".job-tile").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.dataset.job);
        state.jobId = state.jobId === id ? 0 : id;
        $("clearJobBtn").classList.toggle("hidden", state.jobId === 0);
        renderJobsRail();
        renderResults();
      });
    });
  }

  function renderTabs() {
    const counts = state.catalog.meta.category_counts || {};
    const total = state.catalog.entries.length;
    const bar = $("categoryTabs");
    bar.innerHTML = CATEGORY_DEFS.map((c) => {
      const cnt = c.id === "all" ? total : counts[c.id] || 0;
      const active = state.category === c.id ? "active" : "";
      return `<button class="tab-btn ${active}" role="tab" data-cat="${c.id}">
        <span>${c.label}</span><span class="cnt">${cnt}</span>
      </button>`;
    }).join("");

    bar.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.dataset.cat;
        renderTabs();
        renderResults();
      });
    });
  }

  function renderAttrChips() {
    const wrap = $("attrChips");
    const attrs = [{ id: -1, ko: "전체 속성", code: "all" }, ...state.catalog.attributes];
    wrap.innerHTML = attrs
      .map((a) => {
        const active = state.attrId === a.id ? "active" : "";
        return `<button class="attr-btn ${active} ${a.code !== "all" ? `attr-${a.code}` : ""}" data-attr="${a.id}">${esc(a.ko)}</button>`;
      })
      .join("");

    wrap.querySelectorAll(".attr-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.attrId = Number(btn.dataset.attr);
        renderAttrChips();
        renderResults();
      });
    });
  }

  function getFilteredEntries() {
    const q = state.query.trim().toLowerCase();
    let list = state.catalog.entries.filter((e) => {
      if (state.category !== "all" && e.category !== state.category) return false;
      if (state.jobId !== 0 && e.job_id !== state.jobId) return false;
      if (state.attrId !== -1 && (e.attr?.id ?? 0) !== state.attrId) return false;
      if (state.flagReflect && !e.pierce_reflect) return false;
      if (state.flagBossOk && e.boss_immune) return false;
      if (state.flagPassive && !e.is_passive) return false;
      if (state.flagHasMonsters && (!e.monsters || e.monsters.length === 0)) return false;
      if (q) {
        const monText = (e.monsters || []).map((m) => `${m.ko} ${m.en}`).join(" ");
        const jobText = jobLabel(e.job_id);
        const hay = `${e.id} ${e.ko} ${e.en} ${e.desc_ko} ${e.desc_en} ${e.category_ko} ${jobText} ${monText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const cmp = {
      default: (a, b) => a.id - b.id,
      lv_asc: (a, b) => (a.lv || 99) - (b.lv || 99) || a.id - b.id,
      mp_desc: (a, b) => b.mp - a.mp || a.id - b.id,
      mp_asc: (a, b) => a.mp - b.mp || a.id - b.id,
      power_desc: (a, b) => b.power - a.power || a.id - b.id,
      abp_desc: (a, b) => b.abp - a.abp || b.abp_total - a.abp_total || a.id - b.id,
      name_asc: (a, b) => displayName(a).localeCompare(displayName(b), "ko"),
    }[state.sort];

    return list.slice().sort(cmp || ((a, b) => a.id - b.id));
  }

  function renderResults() {
    const list = getFilteredEntries();
    $("statFiltered").textContent = `${list.length}건`;
    $("emptyState").classList.toggle("hidden", list.length > 0);
    $("cardsGrid").classList.toggle("hidden", state.view !== "cards" || list.length === 0);
    $("tableWrap").classList.toggle("hidden", state.view !== "table" || list.length === 0);

    if (state.view === "cards") {
      $("cardsGrid").innerHTML = list
        .map((e) => {
          const sp = jobSprite(e.job_id);
          const sub = displaySubName(e);
          const jlbl = jobLabel(e.job_id);
          const attrCode = e.attr?.code || "none";
          return `
            <article class="skill-card" data-uid="${esc(e.uid)}">
              <div class="card-top">
                <div class="card-title-wrap">
                  ${sp ? `<img class="card-job-icon" src="${esc(sp)}" alt="" loading="lazy" />` : ""}
                  <div>
                    <div class="card-name">${esc(displayName(e))}</div>
                    ${sub ? `<div class="card-subname">${esc(sub)}</div>` : `<div class="card-subname">#${e.id}${jlbl ? ` · ${esc(jlbl)}` : ""}${e.lv ? ` Lv.${e.lv}` : ""}</div>`}
                  </div>
                </div>
                <span class="cat-badge cat-${esc(e.category)}">${esc(e.category_ko)}</span>
              </div>
              <p class="card-desc">${esc(displayDesc(e))}</p>
              <div class="meta-badges">
                ${e.mp > 0 ? `<span class="m-chip mp">MP ${e.mp}</span>` : ""}
                ${e.power > 0 ? `<span class="m-chip pwr">위력 ${e.power}</span>` : ""}
                ${e.abp > 0 ? `<span class="m-chip abp">ABP +${e.abp} (누적 ${e.abp_total})</span>` : ""}
                ${attrCode !== "none" ? `<span class="m-chip attr-${esc(attrCode)}">${esc(e.attr.ko)}</span>` : ""}
                <span class="m-chip">${esc(e.range_ko)}</span>
                ${e.pierce_reflect ? `<span class="m-chip ok">리플렉 관통</span>` : ""}
                ${e.boss_immune ? `<span class="m-chip warn">보스 면역</span>` : ""}
                ${e.monsters && e.monsters.length ? `<span class="m-chip">몬스터 ${e.monsters.length}종</span>` : ""}
              </div>
              <div class="card-footer-actions">
                <button type="button" class="sim-launch-btn" data-sim="${esc(e.uid)}">▶ 전투 미리보기</button>
                <button type="button" class="detail-hint-btn" data-detail="${esc(e.uid)}">상세 수치</button>
              </div>
            </article>`;
        })
        .join("");

      $("cardsGrid").querySelectorAll(".sim-launch-btn").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          openBattleSim(btn.dataset.sim);
        });
      });
      $("cardsGrid").querySelectorAll(".skill-card").forEach((el) => {
        el.addEventListener("click", () => openModal(el.dataset.uid));
      });
    } else {
      $("tableBody").innerHTML = list
        .map((e) => {
          const jlbl = jobLabel(e.job_id);
          const attrCode = e.attr?.code || "none";
          return `
            <tr data-uid="${esc(e.uid)}">
              <td><button type="button" class="sim-launch-btn compact" data-sim="${esc(e.uid)}">▶ 시뮬</button></td>
              <td>${e.id}</td>
              <td><span class="cat-badge cat-${esc(e.category)}">${esc(e.category_ko)}</span></td>
              <td><strong>${esc(displayName(e))}</strong>${displaySubName(e) ? `<div class="card-subname">${esc(displaySubName(e))}</div>` : ""}</td>
              <td>${jlbl ? esc(jlbl) : "—"}${e.lv ? ` Lv.${e.lv}` : ""}</td>
              <td><span class="m-chip attr-${esc(attrCode)}">${esc(e.attr?.ko || "무속성")}</span></td>
              <td>${e.mp > 0 ? `<span style="color:var(--mp)">${e.mp}</span>` : "0"}</td>
              <td>${e.power || "—"}</td>
              <td>${e.accuracy || "—"}</td>
              <td>${e.abp > 0 ? `+${e.abp}/${e.abp_total}` : "—"}</td>
              <td>${esc(e.range_ko)}${e.pierce_reflect ? " · 반사관통" : ""}${e.boss_immune ? " · 보스면역" : ""}</td>
              <td>${esc(displayDesc(e))}</td>
            </tr>`;
        })
        .join("");

      $("tableBody").querySelectorAll(".sim-launch-btn").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          openBattleSim(btn.dataset.sim);
        });
      });
      $("tableBody").querySelectorAll("tr").forEach((tr) => {
        tr.addEventListener("click", () => openModal(tr.dataset.uid));
      });
    }
  }

  function openBattleSim(uid) {
    const e = state.catalog.entries.find((x) => x.uid === uid);
    if (!e || !state.battleSim) return;
    closeModal();
    state.battleSim.open(e);
  }

  function openModal(uid) {
    const e = state.catalog.entries.find((x) => x.uid === uid);
    if (!e) return;
    clearInterval(state.animTimer);

    const j = state.jobsById.get(e.job_id);
    const frame0 = jobSprite(e.job_id, "SkillReady_00") || jobSprite(1, "SkillReady_00");
    const frame1 = jobSprite(e.job_id, "SkillReady_01") || frame0;

    $("modalBody").innerHTML = `
      <div class="modal-head">
        <div class="modal-sprite-stage">
          ${frame0 ? `<img id="modalSprite" src="${esc(frame0)}" alt="sprite" />` : "◆"}
        </div>
        <div>
          <span class="cat-badge cat-${esc(e.category)}">${esc(e.category_ko)}</span>
          <h2 id="modalTitle" style="margin:6px 0 2px;font-size:1.2rem;">${esc(e.ko)} <span style="font-size:0.85rem;color:var(--text-sub);font-weight:500;">${esc(e.en)}</span></h2>
          <div style="font-size:0.8rem;color:var(--text-sub);">ID #${e.id} ${j ? `· ${esc(j.ko)} (${esc(j.en)})` : ""} ${e.lv ? `· Lv.${e.lv}` : ""}</div>
          <div style="margin-top:8px;"><button type="button" id="modalOpenSimBtn" class="sim-launch-btn">▶ 전투 시뮬레이션 팝업으로 보기</button></div>
        </div>
      </div>

      <div style="background:rgba(7,11,24,0.72);border:1px solid var(--border-dim);border-radius:8px;padding:10px 12px;margin-bottom:10px;">
        <div style="font-size:0.88rem;color:#fff;">${esc(e.desc_ko || "설명 없음")}</div>
        ${e.desc_en ? `<div style="font-size:0.78rem;color:var(--text-sub);margin-top:4px;">${esc(e.desc_en)}</div>` : ""}
      </div>

      <div class="detail-grid">
        <div class="detail-kv"><span>MP / 소모치</span><strong style="color:var(--mp)">${e.mp}</strong></div>
        <div class="detail-kv"><span>기본 위력 (standard)</span><strong style="color:var(--gold)">${e.power}</strong></div>
        <div class="detail-kv"><span>명중률 (accuracy)</span><strong>${e.accuracy}%</strong></div>
        <div class="detail-kv"><span>속성</span><strong class="attr-${esc(e.attr?.code || "none")}">${esc(e.attr?.ko || "무속성")} (${esc(e.attr?.en || "None")})</strong></div>
        <div class="detail-kv"><span>대상 범위</span><strong>${esc(e.range_ko)}</strong></div>
        <div class="detail-kv"><span>공격 횟수 / 대기</span><strong>${e.hits}회 / wait ${e.wait}</strong></div>
        <div class="detail-kv"><span>리플렉 판정</span><strong style="color:${e.pierce_reflect ? "var(--ok)" : "var(--text-sub)"}">${e.pierce_reflect ? "리플렉 관통" : "반사 가능"}</strong></div>
        <div class="detail-kv"><span>보스 내성</span><strong style="color:${e.boss_immune ? "var(--danger)" : "var(--ok)"}">${e.boss_immune ? "보스 면역" : "보스 유효"}</strong></div>
        ${e.abp > 0 ? `<div class="detail-kv"><span>습득 ABP</span><strong style="color:var(--abp)">+${e.abp} (누적 ${e.abp_total})</strong></div>` : ""}
        ${e.buy > 0 ? `<div class="detail-kv"><span>상점 구매가</span><strong>${e.buy.toLocaleString()} Gil</strong></div>` : ""}
        <div class="detail-kv"><span>CSV 메타</span><strong>type=${e.type_id} / sys=${e.system_id}</strong></div>
      </div>

      ${
        e.conditions && e.conditions.length
          ? `<div style="margin-top:12px;">
               <div style="font-size:0.78rem;color:var(--text-sub);font-weight:700;">연동 상태이상 / 버프 (condition_group)</div>
               <div class="tag-list">${e.conditions.map((c) => `<span class="tag-item">${esc(c.ko)} (${esc(c.en)})</span>`).join("")}</div>
             </div>`
          : ""
      }

      ${
        e.monsters && e.monsters.length
          ? `<div style="margin-top:12px;">
               <div style="font-size:0.78rem;color:var(--text-sub);font-weight:700;">AI 스크립트 실측 시전 몬스터 (monster_ai 교차 조인)</div>
               <div class="tag-list">${e.monsters.map((m) => `<span class="tag-item">${esc(m.ko)} (${esc(m.en)})</span>`).join("")}</div>
             </div>`
          : ""
      }
    `;

    $("detailBackdrop").classList.remove("hidden");
    const simBtn = $("modalOpenSimBtn");
    if (simBtn) simBtn.addEventListener("click", () => openBattleSim(e.uid));
    if (frame0 && frame1 && frame0 !== frame1) {
      let toggle = false;
      state.animTimer = setInterval(() => {
        const img = $("modalSprite");
        if (!img) return;
        toggle = !toggle;
        img.src = toggle ? frame1 : frame0;
      }, 260);
    }
  }

  function closeModal() {
    clearInterval(state.animTimer);
    $("detailBackdrop").classList.add("hidden");
  }

  async function init() {
    const res = await fetch("data/catalog.json");
    state.catalog = await res.json();
    state.catalog.jobs.forEach((j) => state.jobsById.set(j.id, j));
    if (window.FF5BattleSimulator) {
      state.battleSim = new window.FF5BattleSimulator(state.catalog, state.jobsById);
    }

    const cc = state.catalog.meta.category_counts || {};
    $("statTotal").textContent = `${state.catalog.meta.total_entries}종`;
    $("statMagic").textContent = `${(cc.white || 0) + (cc.black || 0) + (cc.time || 0) + (cc.summon || 0) + (cc.spellblade || 0) + (cc.blue || 0)}종`;
    $("statJobAbil").textContent = `${cc.job_ability || 0}종`;
    $("statSpec").textContent = `${(cc.mix || 0) + (cc.song || 0) + (cc.dance || 0)}종`;

    renderJobsRail();
    renderTabs();
    renderAttrChips();
    renderResults();

    $("langToggle").querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        state.lang = b.dataset.lang;
        $("langToggle").querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b));
        renderJobsRail();
        renderResults();
      });
    });

    $("viewToggle").querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        state.view = b.dataset.view;
        $("viewToggle").querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b));
        renderResults();
      });
    });

    $("searchInput").addEventListener("input", (ev) => {
      state.query = ev.target.value;
      renderResults();
    });
    $("sortSelect").addEventListener("change", (ev) => {
      state.sort = ev.target.value;
      renderResults();
    });
    $("clearJobBtn").addEventListener("click", () => {
      state.jobId = 0;
      $("clearJobBtn").classList.add("hidden");
      renderJobsRail();
      renderResults();
    });
    ["flagReflect", "flagBossOk", "flagPassive", "flagHasMonsters"].forEach((fid) => {
      $(fid).addEventListener("change", (ev) => {
        state[fid] = ev.target.checked;
        renderResults();
      });
    });

    $("modalClose").addEventListener("click", closeModal);
    const studioHeroBtn = $("openStudioBtn");
    if (studioHeroBtn) {
      studioHeroBtn.addEventListener("click", () => {
        if (!state.battleSim) return;
        const featured =
          state.catalog.entries.find((x) => x.id === 176) ||
          state.catalog.entries.find((x) => x.vfx_name === "ef_ff5_bahamut") ||
          state.catalog.entries[0];
        if (featured) {
          closeModal();
          state.battleSim.open(featured, { openStudio: true });
        }
      });
    }
    $("detailBackdrop").addEventListener("click", (ev) => {
      if (ev.target === $("detailBackdrop")) closeModal();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeModal();
    });
  }

  init().catch((err) => {
    $("emptyState").classList.remove("hidden");
    $("emptyState").textContent = `데이터 로드 실패: ${err.message}`;
  });
})();
