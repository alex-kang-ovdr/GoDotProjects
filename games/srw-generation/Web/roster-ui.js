import * as E from './engine.js';
import {ROSTER_UNITS, ROSTER_PILOTS, ROSTER_SERIES, ROSTER_SCOPE} from './roster-data.js';
import {ROSTER_ART, ROSTER_PILOT_ART, ROSTER_ART_STATS} from './assets/roster-art-data.js';
import {drawMech, drawPilot, getMechFrameInfo, artReady} from './art.js';

const values = value => Array.isArray(value) ? value : Object.values(value || {});
const units = values(ROSTER_UNITS), pilots = values(ROSTER_PILOTS), series = values(ROSTER_SERIES);
const unitById = new Map(units.map(u => [u.id, u]));
const pilotById = new Map(pilots.map(p => [p.id, p]));
const seriesById = new Map(series.map(s => [s.id, s]));
const esc = text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize = text => String(text || '').normalize('NFKC').toLowerCase().replace(/[\s·・\-–_]/g, '');
const roleName = role => ({real:'리얼계',super:'슈퍼계',battleship:'전함',ship:'전함',support:'지원기',fighter:'전투기',enemy:'적 기체',boss:'보스',mobileArmor:'모빌아머',ma:'모빌아머'})[role] || role || '기체';
const seriesName = id => {const s = seriesById.get(id);return s?.name || s?.label || s?.nameKo || id || '기타';};
const canDeploy = unit => E.ALLY_KINDS.includes(unit.id);
const getCrew = unit => [...new Set([unit.mainPilotId,...(unit.pilotIds || []),...(unit.subPilotIds || []),...(unit.selectablePilotIds || []),...(unit.alternatePilotIds || [])].filter(Boolean))].map(id => pilotById.get(id)).filter(Boolean);
const isForm = unit => !!unit.parentId || !!unit.form && !['base','normal','기본'].includes(unit.form);
const affiliation = unit => canDeploy(unit) ? unit.availability?.temporary ? '일시 참전' : unit.availability?.secret ? '숨겨진 기체' : unit.availability?.kind === 'bonus' ? '특전 기체' : '아군' : unit.availability?.kind === 'boss' || unit.role === 'boss' ? '보스' : '적·기타';

export function rosterArtLabel(kind) {
  const frame = getMechFrameInfo(kind, {pose:'idle'}), art = ROSTER_ART[kind];
  if(art?.sharedBaseArt || /shared/i.test(art?.artStatus||'')) return '기본형 원본';
  if(art?.kind === 'game-map' || frame?.kind === 'game-map') return '원본 맵 아이콘';
  if(frame?.provenance === 'game-original' || art?.provenance === 'game-original') return '게임 원본';
  if(frame?.provenance === 'official') return '공식 공개';
  if(frame) return '재구성';
  return art?.kind?.includes('illustration') ? '설정화' : '이미지 미확보';
}

function fitCanvas(canvas, painter) {
  const rect = canvas.getBoundingClientRect(), w = rect.width || 160, h = rect.height || 112;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
  const context = canvas.getContext('2d'); context.scale(ratio, ratio);
  painter(context,w,h,ratio);
}

function drawUnit(canvas, unit) {
  fitCanvas(canvas,(c,w,h,ratio) => {
    const info = getMechFrameInfo(unit.id,{pose:'idle'});
    if(info) {
      const [sx,sy,sw,sh] = info.crop, reference = info.referenceHeight || sh;
      const size = Math.min(h * .88 * reference / sh, w * .88 * reference / sw), scale = size / reference;
      drawMech(c,unit.id,(w - sw * scale)/2 + (info.anchor[0]-sx)*scale,(h-sh*scale)/2+(info.anchor[1]-sy)*scale,size,{pose:'idle',facing:info.facing,pixelRatio:ratio,shadow:false});
    } else {
      c.strokeStyle = '#49647a';c.lineWidth=1;c.strokeRect(w*.28,h*.23,w*.44,h*.52);
      c.fillStyle='#748ca2';c.font=`500 ${Math.min(w*.085,14)}px sans-serif`;c.textAlign='center';c.fillText('NO IMAGE',w/2,h*.52);
    }
  });
}

function drawPortrait(canvas, pilot) {
  fitCanvas(canvas,(c,w,h) => {
    const art = ROSTER_PILOT_ART[pilot.id];
    if(art) {
      const crop=art.crop || [0,0,100,100], scale=Math.min(w/crop[2],h/crop[3]);
      drawPilot(c,pilot.id,(w-crop[2]*scale)/2,(h-crop[3]*scale)/2,h,{width:crop[2]*scale,height:crop[3]*scale,pilotId:pilot.id});
    } else {
      c.fillStyle='#24384a';c.fillRect(w*.2,h*.12,w*.6,h*.78);c.fillStyle='#9db2c3';c.font=`500 ${Math.min(h*.25,28)}px sans-serif`;c.textAlign='center';c.fillText(pilot.name?.slice(0,2)||'—',w/2,h*.59);
    }
  });
}

export function rosterUnitOptions(selected, includeEnemies=false) {
  return series.map(s => {
    const rows=units.filter(u=>u.seriesId===s.id && (includeEnemies || canDeploy(u)));
    return rows.length ? `<optgroup label="${esc(seriesName(s.id))}">${rows.map(u=>`<option value="${esc(u.id)}" ${selected===u.id?'selected':''}>${esc(u.name)}${canDeploy(u)?'':' · 적/기타'}</option>`).join('')}</optgroup>` : '';
  }).join('');
}

export function createRosterUI({getGame, openDialog, onStudio, onHangar, onSaveFormation, onRedeploy, onPilotChange, isBusy, toast}) {
  const dialog=document.getElementById('dialog');
  const state={tab:'units',query:'',series:'all',filter:'all',selected:'nu',pilot:null,formation:[],slot:0};
  const el=id=>document.getElementById(id);
  const isOpen=()=>dialog.open && dialog.dataset.view==='roster';
  const belongs=(p,id)=>p.seriesId===id || units.some(u=>u.seriesId===id && getCrew(u).some(member=>member.id===p.id));
  const pilotUnits=pilot=>units.filter(u=>getCrew(u).some(p=>p.id===pilot.id));
  const searchUnit=u=>normalize([u.name,u.nameJa,u.nameEn,seriesName(u.seriesId),...getCrew(u).flatMap(p=>[p.name,p.nameJa,p.nameEn])].join(' ')).includes(normalize(state.query));
  const matchesUnit=u=> (state.series==='all' || u.seriesId===state.series) && searchUnit(u) && (
    state.filter==='all' || state.filter==='ally' && canDeploy(u) || state.filter==='enemy' && !canDeploy(u) ||
    state.filter==='secret' && u.availability?.secret || state.filter==='form' && isForm(u) || state.filter==='ship' && ['ship','battleship'].includes(u.role) ||
    state.filter==='original' && ['게임 원본','공식 공개'].includes(rosterArtLabel(u.id)));
  const matchesPilot=p=> (state.series==='all' || belongs(p,state.series)) && normalize([p.name,p.nameJa,p.nameEn,...pilotUnits(p).map(u=>u.name)].join(' ')).includes(normalize(state.query)) && (
    state.filter==='all' || state.filter==='ally' && pilotUnits(p).some(canDeploy) || state.filter==='enemy' && !pilotUnits(p).some(canDeploy) || state.filter==='sub' && ['sub','subpilot','support','crew'].includes(p.role));

  let drawQueued=false;
  function queueDraw(){if(drawQueued)return;drawQueued=true;requestAnimationFrame(()=>{drawQueued=false;draw();});}
  function visible(canvas){
    const r=canvas.getBoundingClientRect(),clip=canvas.closest('.roster-grid,.roster-detail')?.getBoundingClientRect(),bounds=dialog.getBoundingClientRect();
    return r.width>0&&r.bottom>Math.max(0,bounds.top,clip?.top||0)&&r.top<Math.min(window.innerHeight,bounds.bottom,clip?.bottom||Infinity);
  }
  function draw() {
    if(!isOpen()) return;
    dialog.querySelectorAll('canvas[data-roster-unit]').forEach(c=>{if(!visible(c))return;const unit=unitById.get(c.dataset.rosterUnit);if(unit)drawUnit(c,unit);});
    dialog.querySelectorAll('canvas[data-roster-pilot]').forEach(c=>{if(!visible(c))return;const pilot=pilotById.get(c.dataset.rosterPilot);if(pilot)drawPortrait(c,pilot);});
  }
  function renderList() {
    const list=state.tab==='units'?units.filter(matchesUnit):pilots.filter(matchesPilot);
    el('rosterResultCount').textContent=`${list.length} / ${state.tab==='units'?units.length:pilots.length}`;
    el('rosterGrid').classList.toggle('pilot-grid',state.tab==='pilots');
    el('rosterGrid').innerHTML=list.map(item=>state.tab==='units' ?
      `<button class="roster-card ${state.selected===item.id?'selected':''}" data-roster-select="${esc(item.id)}" aria-pressed="${state.selected===item.id}"><span class="roster-card-top"><small>${esc(affiliation(item))}</small><small>${esc(item.size || '—')}</small></span><canvas data-roster-unit="${esc(item.id)}" aria-hidden="true"></canvas><strong>${esc(item.name)}</strong><span>${esc(E.effectivePilot(item.id,getGame().campaign)?.name || '파일럿 미배정')}</span><small class="roster-art-tag">${esc(rosterArtLabel(item.id))}${isForm(item)?' · 변형':''}</small>${state.formation.includes(item.id)?`<b class="roster-slot-badge">${state.formation.indexOf(item.id)+1}</b>`:''}</button>` :
      `<button class="roster-card pilot-card ${state.pilot===item.id?'selected':''}" data-pilot-select="${esc(item.id)}" aria-pressed="${state.pilot===item.id}"><canvas data-roster-pilot="${esc(item.id)}" aria-hidden="true"></canvas><strong>${esc(item.name)}</strong><span>${esc(['sub','subpilot','support','crew'].includes(item.role)?'서브파일럿·승무원':pilotUnits(item).some(canDeploy)?'아군 파일럿':'캐릭터')}</span></button>`).join('') || '<div class="roster-empty">검색 결과가 없습니다.<br>검색어나 작품 필터를 바꿔 보세요.</div>';
    draw();
  }
  function renderDetail() {
    if(state.tab==='pilots') {
      const p=pilotById.get(state.pilot) || pilots[0];if(!p)return;state.pilot=p.id;
      const linked=units.filter(u=>u.id===p.id || getCrew(u).some(crew=>crew.id===p.id)), art=ROSTER_PILOT_ART[p.id];
      el('rosterDetail').innerHTML=`<div class="roster-detail-eyebrow">CHARACTER FILE</div><canvas class="roster-detail-portrait" data-roster-pilot="${esc(p.id)}" aria-hidden="true"></canvas><h3>${esc(p.name)}</h3><p class="roster-original-name">${esc(p.nameJa||p.nameEn||'')}</p><div class="roster-detail-tags"><span>${esc(['sub','subpilot','support','crew'].includes(p.role)?'서브파일럿·승무원':'파일럿·캐릭터')}</span><span>${art?'원본 초상':'초상 미확보'}</span></div><h4>관련 기체 <small>${linked.length}</small></h4><div class="roster-linked">${linked.map(u=>`<button data-roster-select="${esc(u.id)}">${esc(u.name)}<span>↗</span></button>`).join('')||'<p>전투 기체에 배속되지 않은 캐릭터입니다.</p>'}</div>${p.notes?`<p class="roster-detail-note">${esc(p.notes)}</p>`:''}`;
      draw();return;
    }
    const u=unitById.get(state.selected)||units[0];if(!u)return;state.selected=u.id;
    const t=E.UNIT_TEMPLATES[u.id], crew=getCrew(u), art=ROSTER_ART[u.id],pilotChoices=E.getSelectablePilots(u.id),activePilot=E.effectivePilot(u.id,getGame().campaign);
    const related=units.filter(v=>v.id!==u.id&&(v.parentId===u.id||u.parentId===v.id||u.parentId&&v.parentId===u.parentId));
    el('rosterDetail').innerHTML=`<div class="roster-detail-eyebrow">${esc(seriesName(u.seriesId))}</div><canvas class="roster-detail-mech" data-roster-unit="${esc(u.id)}" aria-hidden="true"></canvas><h3>${esc(u.name)}</h3><p class="roster-original-name">${esc(u.nameJa||u.nameEn||'')}</p><div class="roster-detail-tags"><span>${esc(affiliation(u))}</span><span>${esc(roleName(u.role))}</span><span>${esc(u.size||'—')}</span><span>${esc(rosterArtLabel(u.id))}</span></div>${pilotChoices.length>1?`<label class="roster-pilot-choice">출격 파일럿<select id="rosterPilotChoice" data-kind="${esc(u.id)}" aria-label="출격 파일럿">${!activePilot?'<option value="">파일럿 선택</option>':''}${pilotChoices.map(id=>`<option value="${esc(id)}" ${activePilot?.id===id?'selected':''}>${esc(pilotById.get(id)?.name||id)}</option>`).join('')}</select><small>선택은 다음 출격부터 적용됩니다.</small></label>`:''}<h4>파일럿 · 승무원</h4><div class="roster-crew">${crew.map(p=>`<button data-pilot-select="${esc(p.id)}"><canvas data-roster-pilot="${esc(p.id)}" aria-hidden="true"></canvas><span>${esc(p.name)}<small>${(u.subPilotIds||[]).includes(p.id)?'서브파일럿':p.id===activePilot?.id?'출격 파일럿':'탑승 가능'}</small></span></button>`).join('')||'<p>파일럿 정보 미확인</p>'}</div>${t?`<h4>무장 <small>${u.weapons?.length||t.weapons.length}</small></h4><div class="roster-weapons">${(u.weapons?.length?u.weapons:t.weapons).map(w=>`<span>${esc(w.name)}${w.map?' · MAP':''}</span>`).join('')}</div>${t.omittedMapWeaponCount?'<p class="roster-detail-note">MAP 병기는 자료에 수록하며 현재 전투에서는 제외됩니다.</p>':''}`:''}${related.length?`<h4>변형 · 관련 기체</h4><div class="roster-linked">${related.map(v=>`<button data-roster-select="${esc(v.id)}">${esc(v.name)}<span>↗</span></button>`).join('')}</div>`:''}${u.availability?.notes?`<p class="roster-detail-note">${esc(u.availability.notes)}</p>`:''}<div class="roster-detail-actions">${canDeploy(u)?`<button class="primary" data-roster-assign="${esc(u.id)}">${state.slot+1}번 슬롯에 편성</button>`:'<p class="roster-detail-note">도감·연출실에서 확인할 수 있는 기체입니다.</p>'}${t?`<button data-roster-studio="${esc(u.id)}">전투 연출 보기</button>`:''}${canDeploy(u)?`<button data-roster-upgrade="${esc(u.id)}">기체 개조</button>`:''}</div>${art?.sourcePage||u.sourceUrls?.[0]?`<a class="roster-source" href="${esc(art?.sourcePage||u.sourceUrls[0])}" target="_blank" rel="noopener">기체 자료 ↗</a>`:''}`;
    draw();
  }
  function renderFormation() {
    el('rosterFormation').innerHTML=state.formation.map((id,i)=>{const u=unitById.get(id);return `<button class="formation-slot ${state.slot===i?'active':''}" data-formation-slot="${i}" aria-pressed="${state.slot===i}"><b>${String(i+1).padStart(2,'0')}</b><canvas data-roster-unit="${esc(id)}" aria-hidden="true"></canvas><span>${esc(u?.name||id)}<small>${esc(E.effectivePilot(id,getGame().campaign)?.name||'파일럿 미배정')}</small></span></button>`;}).join('');
    const saved=JSON.stringify(E.normalizeFormation(getGame().campaign.formation,getGame().campaign))===JSON.stringify(state.formation);
    el('rosterFormationNote').textContent=saved?'저장된 출격 편성 · 슬롯을 고른 뒤 기체를 배정하세요.':'변경된 편성 · 저장하거나 이 편성으로 재출격하세요.';
    el('rosterSaveFormation').disabled=saved;
    draw();
  }
  function renderFilters() {
    el('rosterFilter').innerHTML=(state.tab==='units' ? [['all','모든 기체'],['ally','출격 가능'],['enemy','적·보스·기타'],['secret','숨겨진 기체'],['form','변형·강화형'],['ship','전함'],['original','원본 이미지']] : [['all','모든 캐릭터'],['ally','아군 파일럿'],['enemy','적·기타'],['sub','서브파일럿·승무원']]).map(([id,label])=>`<option value="${id}">${label}</option>`).join('');
    if(![...el('rosterFilter').options].some(o=>o.value===state.filter))state.filter='all';el('rosterFilter').value=state.filter;
    dialog.querySelectorAll('[data-roster-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.rosterTab===state.tab);b.setAttribute('aria-pressed',String(b.dataset.rosterTab===state.tab));});
  }
  function open(kind=null) {
    if(isBusy())return;
    if(kind && unitById.has(kind)){state.selected=kind;state.tab='units';}
    state.formation=E.normalizeFormation(getGame().campaign.formation,getGame().campaign);
    const originalCount=ROSTER_ART_STATS.unitFiles;
    openDialog('유닛 · 캐릭터 도감',`<div class="roster-intro"><div><span class="roster-kicker">SUPER ROBOT WARS V / ARCHIVE</span><p>참전 기체를 찾고, 나만의 소대를 편성하세요.</p></div><div class="roster-totals"><span><b>${units.length}</b>기체·형태</span><span><b>${pilots.length}</b>캐릭터</span><span><b>${originalCount}</b>원본 전신 이미지</span></div></div><div class="roster-tabs"><button data-roster-tab="units" class="${state.tab==='units'?'active':''}" aria-pressed="${state.tab==='units'}">기체 <small>${units.length}</small></button><button data-roster-tab="pilots" class="${state.tab==='pilots'?'active':''}" aria-pressed="${state.tab==='pilots'}">파일럿·캐릭터 <small>${pilots.length}</small></button></div><div class="roster-controls"><label class="roster-search"><span>검색</span><input id="rosterSearch" type="search" value="${esc(state.query)}" placeholder="기체 · 파일럿 · 작품명" autocomplete="off"></label><select id="rosterSeries" aria-label="작품 필터"><option value="all">모든 작품</option>${series.map(s=>`<option value="${esc(s.id)}" ${state.series===s.id?'selected':''}>${esc(seriesName(s.id))}</option>`).join('')}</select><select id="rosterFilter" aria-label="기체·캐릭터 종류"></select><output id="rosterResultCount" aria-live="polite"></output></div><div class="roster-browser"><div class="roster-grid" id="rosterGrid"></div><aside class="roster-detail" id="rosterDetail" aria-label="선택 항목 상세"></aside></div><section class="roster-formation-panel"><div class="roster-formation-heading"><b>출격 편성</b><small id="rosterFormationNote"></small></div><div class="roster-formation" id="rosterFormation"></div><div class="roster-formation-actions"><span>재출격하면 현재 작전이 처음부터 시작됩니다.</span><button id="rosterSaveFormation">편성 저장</button><button id="rosterDeploy" class="primary">이 편성으로 재출격</button></div></section><details class="roster-scope"><summary>수록 범위 · 자료 출처</summary><p>기체·변형·적과 아군을 각각 등록합니다. 출격 편성은 아군 4기이며, 같은 대표 파일럿이나 같은 기체의 다른 형태를 동시에 출격시킬 수 없습니다. 전체 목록을 자유롭게 열람하고 아군 기체를 편성할 수 있습니다.</p><p>원본 기체·초상은 게임 이미지 자료와 공식 공개 자료를 사용합니다. 전투 능력치·무기별 타이밍·이펙트·미션은 웹용 구현입니다. 이미지 출처와 무장 수록 범위는 기체별로 다를 수 있습니다.</p>${(ROSTER_SCOPE.exclusions||[]).length?`<p>${esc(ROSTER_SCOPE.exclusions.join(' · '))}</p>`:''}<div>${(ROSTER_SCOPE.sources||[]).map(s=>`<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title||s.id||'자료')} ↗</a>`).join('')}</div></details>`);
    dialog.classList.add('roster-dialog');dialog.dataset.view='roster';
    renderFilters();renderList();renderFormation();renderDetail();
  }
  dialog.addEventListener('scroll',queueDraw,true);
  dialog.addEventListener('input',e=>{if(!isOpen()||e.target.id!=='rosterSearch')return;state.query=e.target.value;renderList();});
  dialog.addEventListener('change',e=>{if(!isOpen())return;if(e.target.id==='rosterSeries'){state.series=e.target.value;renderList();}if(e.target.id==='rosterFilter'){state.filter=e.target.value;renderList();}if(e.target.id==='rosterPilotChoice'){const id=e.target.dataset.kind,pilotId=e.target.value;if(!pilotId)return;const preview=structuredClone(getGame());preview.campaign.formation=[...state.formation];const check=E.setPilotAssignment(preview,id,pilotId);if(!check.ok){toast(check.error);renderDetail();return;}const result=onPilotChange(id,pilotId);if(result?.ok){renderList();renderFormation();}renderDetail();}});
  dialog.addEventListener('click',e=>{
    if(!isOpen())return;
    const tab=e.target.closest('[data-roster-tab]'),u=e.target.closest('[data-roster-select]'),p=e.target.closest('[data-pilot-select]'),slot=e.target.closest('[data-formation-slot]'),assign=e.target.closest('[data-roster-assign]'),studio=e.target.closest('[data-roster-studio]'),upgrade=e.target.closest('[data-roster-upgrade]');
    if(tab){state.tab=tab.dataset.rosterTab;state.filter='all';renderFilters();renderList();renderDetail();}
    if(u){state.selected=u.dataset.rosterSelect;state.tab='units';renderFilters();renderList();renderDetail();}
    if(p){state.pilot=p.dataset.pilotSelect;state.tab='pilots';renderFilters();renderList();renderDetail();}
    if(slot){state.slot=Number(slot.dataset.formationSlot);renderFormation();renderDetail();}
    if(assign){const next=[...state.formation],id=assign.dataset.rosterAssign,old=next.indexOf(id);if(old>=0&&old!==state.slot)[next[old],next[state.slot]]=[next[state.slot],next[old]];else next[state.slot]=id;const check=E.formationStatus(next,getGame().campaign);if(!check.ok){toast(check.error);return;}state.formation=check.formation;renderFormation();renderList();renderDetail();}
    if(studio)onStudio(studio.dataset.rosterStudio);
    if(upgrade)onHangar(upgrade.dataset.rosterUpgrade);
    if(e.target.closest('#rosterSaveFormation')){const result=onSaveFormation(state.formation);if(result?.ok){renderFormation();toast('다음 출격 편성을 저장했습니다.');}}
    if(e.target.closest('#rosterDeploy')){const result=onSaveFormation(state.formation);if(result?.ok){dialog.close();onRedeploy();toast('새 편성으로 작전을 시작합니다.');}}
  });
  artReady.then(draw);
  return {open,draw,isOpen};
}
