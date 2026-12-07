const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ELEMENTS={neutral:'무속성',fire:'화염',water:'물',electric:'번개',grass:'풀',ground:'땅',ice:'얼음',dragon:'용',dark:'어둠'};
const WORKS={kindling:'불 피우기',watering:'물 주기',planting:'파종',electricity:'발전',handiwork:'수작업',gathering:'채집',lumbering:'벌목',mining:'채광',medicine:'제약',cooling:'냉각',transport:'운반',ranch:'목장'};

export const createDeckState=()=>({tab:'all',query:'',element:'all',work:'all',group:'all',page:0,selected:null,ownedPage:0,scrollTop:0});
export function filterPals(pals,filters){
  const query=String(filters.query||'').trim().toLocaleLowerCase().replace(/^#/,''),numeric=/^\d+[a-z]?$/i.test(query);
  return pals.filter(p=>{
    const dex=String(p.dex??p.number??'').replace(/^#/,'');
    const text=`${p.name} ${p.english} ${p.id}`.toLocaleLowerCase();
    return (!query||(numeric?dex.toLowerCase().replace(/^0+(?=\d)/,'')===query.replace(/^0+(?=\d)/,''):text.includes(query)))
      &&(filters.element==='all'||(p.elements||[]).includes(filters.element))
      &&(filters.work==='all'||(p.workTypes||[]).includes(filters.work))
      &&(filters.group==='all'||filters.group==='base'&&!p.variantOf&&!p.collab&&!p.cosmetic||filters.group==='variant'&&!!p.variantOf&&!p.cosmetic||filters.group==='collab'&&!!p.collab||filters.group==='cosmetic'&&!!p.cosmetic);
  });
}
export function mountPalDeck(container,options){
  const {pals,state,ui,art,getSkill,onRole,onSpawn,onCompanion,onPreview,stopPreview,workStatus,hasBase}=options;
  const byId=new Map(pals.map(p=>[p.id,p]));
  const PAGE_SIZE=options.pageSize||(window.innerWidth<650?12:24);
  const dexLabel=p=>p.collab?'COLLAB':p.dex!=null?`No. ${p.dex}`:'';
  const types=p=>(p.elements?.length?p.elements.map(e=>`<span class="element-chip element-${esc(e)}">${ELEMENTS[e]||esc(e)}</span>`).join(''):'<span class="element-chip">속성 미기록</span>');
  const ownedFor=id=>state.pals.filter(p=>p.species===id);
  let disposed=false;
  container.innerHTML=`<div class="paldeck-toolbar"><div class="paldeck-tabs" role="tablist" aria-label="팰 목록"><button role="tab" data-deck-tab="all">전체 ${pals.length}</button><button role="tab" data-deck-tab="owned">내 팰 ${state.pals.length}</button></div><span class="paldeck-count" id="paldeck-count" aria-live="polite"></span></div><div class="paldeck-search" id="paldeck-search"><input id="pal-search" type="search" placeholder="이름 · English · 도감 번호" aria-label="팰 검색" autocomplete="off" value="${esc(ui.query)}"><select id="pal-element-filter" aria-label="속성 필터"><option value="all">모든 속성</option>${Object.entries(ELEMENTS).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select><select id="pal-work-filter" aria-label="작업 적성 필터"><option value="all">모든 적성</option>${Object.entries(WORKS).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select><select id="pal-group-filter" aria-label="원종 아종 구분"><option value="all">전체 유형</option><option value="base">원종</option><option value="variant">아종</option><option value="collab">콜라보</option><option value="cosmetic">장식형</option></select></div><div id="paldeck-results"></div><div class="paldeck-pager" id="paldeck-pager"></div><div id="paldeck-detail" hidden></div>`;
  const $=id=>container.querySelector('#'+id);
  for(const [id,key]of[['pal-element-filter','element'],['pal-work-filter','work'],['pal-group-filter','group']]){$(id).value=ui[key];$(id).addEventListener('change',e=>{ui[key]=e.target.value;ui.page=0;render(true);});}
  $('pal-search').addEventListener('input',e=>{ui.query=e.target.value;ui.page=0;render(true);});
  container.querySelectorAll('[data-deck-tab]').forEach(button=>button.addEventListener('click',()=>{ui.tab=button.dataset.deckTab;ui.page=0;ui.selected=null;render(true);}));
  $('paldeck-results').addEventListener('scroll',()=>{ui.scrollTop=$('paldeck-results').scrollTop;});
  function render(resetScroll=false){
    if(disposed)return;
    if(resetScroll)ui.scrollTop=0;
    stopPreview?.();
    container.querySelectorAll('[data-deck-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.deckTab===ui.tab);b.setAttribute('aria-selected',String(b.dataset.deckTab===ui.tab));});
    const detail=byId.get(ui.selected);
    for(const id of['paldeck-search','paldeck-results','paldeck-pager'])$(id).hidden=!!detail;
    $('paldeck-detail').hidden=!detail;
    if(detail){renderDetail(detail);return;}
    const pool=ui.tab==='owned'?pals.filter(p=>ownedFor(p.id).length):pals;
    const filtered=filterPals(pool,ui),pages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));ui.page=Math.max(0,Math.min(pages-1,ui.page));
    $('paldeck-count').textContent=`${filtered.length} / ${pool.length}`;
    $('paldeck-results').innerHTML=filtered.length?`<div class="paldeck-grid">${filtered.slice(ui.page*PAGE_SIZE,(ui.page+1)*PAGE_SIZE).map(p=>{const owned=ownedFor(p.id);return `<button class="paldeck-card" data-inspect="${esc(p.id)}" aria-label="${esc(p.name)} 상세 보기"><div class="paldeck-art">${art(p.id)}<small>${esc(dexLabel(p))}${p.cosmetic?' · 꽃장식':''}</small>${owned.length?`<b class="pal-owned-count">${owned.length}</b>`:''}</div><div class="paldeck-card-text"><strong>${esc(p.name)}</strong><small>${esc(p.english)}</small><div class="element-chips">${types(p)}</div></div></button>`;}).join('')}</div>`:'<div class="paldeck-empty"><strong>조건에 맞는 팰이 없습니다.</strong><span>검색어나 필터를 바꿔 보세요.</span><button id="pal-filter-reset">필터 초기화</button></div>';
    $('paldeck-results').querySelectorAll('[data-inspect]').forEach(b=>b.onclick=()=>{ui.selected=b.dataset.inspect;ui.ownedPage=0;render();});
    $('paldeck-results').scrollTop=ui.scrollTop||0;
    $('pal-filter-reset')?.addEventListener('click',()=>{ui.query='';ui.element=ui.work=ui.group='all';ui.page=0;$('pal-search').value='';for(const id of['pal-element-filter','pal-work-filter','pal-group-filter'])$(id).value='all';render(true);});
    $('paldeck-pager').innerHTML=`<button id="pal-prev" ${ui.page===0?'disabled':''}>이전</button><span>${ui.page+1} / ${pages}</span><button id="pal-next" ${ui.page>=pages-1?'disabled':''}>다음</button>`;
    $('pal-prev').onclick=()=>{ui.page--;render(true);};$('pal-next').onclick=()=>{ui.page++;render(true);};
  }
  function renderDetail(p){
    $('paldeck-count').textContent=dexLabel(p);
    const skill=getSkill(p.id),records=ownedFor(p.id),parent=p.variantOf&&byId.get(p.variantOf);
    const ownedPages=Math.max(1,Math.ceil(records.length/16));ui.ownedPage=Math.max(0,Math.min(ownedPages-1,ui.ownedPage||0));
    const partner=typeof p.partnerSkill==='string'?p.partnerSkill:p.partnerSkill?.name;
    $('paldeck-detail').innerHTML=`<button class="paldeck-back" id="pal-detail-back">목록으로</button><div class="pal-inspector"><section class="pal-model-panel"><div class="pal-model-stage" id="pal-model-stage" aria-label="${esc(p.name)} 3D 모델"></div><div class="pal-motion-tabs" role="group" aria-label="모션"><button class="active" data-motion="idle">대기</button><button data-motion="walk">걷기</button><button data-motion="attack">공격</button><button data-motion="hit">피격</button><button data-motion="carry">운반</button></div><div class="pal-rotation"><label for="pal-rotation">회전</label><input id="pal-rotation" type="range" min="0" max="360" step="1" value="25"><button id="pal-auto-rotate" aria-pressed="true">자동</button></div></section><section class="pal-detail-info"><div class="pal-detail-title">${art(p.id)}<div><span class="small-eyebrow">${esc(dexLabel(p))}${p.cosmetic?' · 꽃장식':p.variantOf?' · 아종':''}</span><h3>${esc(p.name)}</h3><p>${esc(p.english)}</p></div></div><div class="element-chips">${types(p)}</div>${parent?`<p class="pal-relative">원종 <button data-relative="${esc(parent.id)}">${esc(parent.name)}</button></p>`:''}<dl class="pal-data"><div><dt>작업 적성</dt><dd>${esc(p.work||'원본 자료 미기록')}</dd></div><div><dt>대표 기술</dt><dd>${esc(skill.name)}${skill.selection==='elemental-default'?'<small class="skill-fallback">웹 기본 기술</small>':''}</dd></div>${partner?`<div><dt>파트너 스킬</dt><dd>${esc(partner)}</dd></div>`:''}</dl><p class="pal-detail-note">설치된 건설물에 맞는 적성이 있으면 작업합니다. 파트너 스킬은 도감 정보입니다.</p><div class="pal-spawn-actions"><button class="primary" id="pal-spawn">필드 소환</button><button id="pal-companion">동료 소환</button></div><span class="pal-test-note">개발 테스트 · 동료 소환은 진행 상황에 저장됩니다.</span>${records.length?`<div class="pal-owned-list"><h4>보유 ${records.length}</h4>${records.slice(ui.ownedPage*16,(ui.ownedPage+1)*16).map(r=>`<div><span>Lv. ${esc(r.level)} · ${r.role==='follow'?'동행':r.role==='work'?esc(workStatus?.(r.id)||'작업'):'보관'}</span><div class="pal-actions">${['follow','work','box'].map((role,i)=>`<button data-role="${role}" data-pal="${esc(r.id)}" class="${r.role===role?'active':''}" ${role==='work'&&(!hasBase()||!p.workTypes?.length)?'disabled':''}>${['동행','작업','보관'][i]}</button>`).join('')}</div></div>`).join('')}</div>`:''}</section></div>`;
    if(ownedPages>1){const pager=document.createElement('div');pager.className='pal-owned-pager';pager.innerHTML=`<button id="pal-owned-prev" ${ui.ownedPage===0?'disabled':''}>이전 개체</button><span>${ui.ownedPage+1} / ${ownedPages}</span><button id="pal-owned-next" ${ui.ownedPage>=ownedPages-1?'disabled':''}>다음 개체</button>`;$('paldeck-detail').querySelector('.pal-owned-list').appendChild(pager);$('pal-owned-prev').onclick=()=>{ui.ownedPage--;render();};$('pal-owned-next').onclick=()=>{ui.ownedPage++;render();};}
    $('pal-detail-back').onclick=()=>{ui.selected=null;render();};
    $('pal-spawn').onclick=()=>onSpawn(p.id);$('pal-companion').onclick=()=>onCompanion(p.id);
    $('paldeck-detail').querySelectorAll('[data-role]').forEach(b=>b.onclick=()=>onRole(b.dataset.pal,b.dataset.role));
    $('paldeck-detail').querySelectorAll('[data-relative]').forEach(b=>b.onclick=()=>{ui.selected=b.dataset.relative;ui.ownedPage=0;render();});
    const viewer=onPreview($('pal-model-stage'),p);
    $('paldeck-detail').querySelectorAll('[data-motion]').forEach(b=>b.onclick=()=>{viewer?.setMotion(b.dataset.motion);$('paldeck-detail').querySelectorAll('[data-motion]').forEach(x=>x.classList.toggle('active',x===b));});
    $('pal-rotation').addEventListener('input',e=>{viewer?.setRotation(+e.target.value);$('pal-auto-rotate').setAttribute('aria-pressed','false');});
    $('pal-auto-rotate').onclick=()=>{const active=$('pal-auto-rotate').getAttribute('aria-pressed')!=='true';$('pal-auto-rotate').setAttribute('aria-pressed',String(active));viewer?.setAutoRotate(active);};
  }
  render();
  return {dispose(){disposed=true;stopPreview?.();}};
}
