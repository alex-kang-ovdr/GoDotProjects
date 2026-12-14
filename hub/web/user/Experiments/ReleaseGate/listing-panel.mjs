import {createStoreListing,LISTING_RULES,LISTING_SOURCES,LISTING_POLICY_DATE,listingSnapshot} from './store-listing.mjs';
import {inspectListingImage} from './listing-image.mjs';
import {putListingAsset,getListingAsset,getListingAssetBytes} from './listing-storage.mjs';
import {createListingPackage} from './listing-package.mjs';
import {channelReport} from './report-channels.mjs';
import {artifactHash} from './artifact-binding.mjs';

const MiB=1024*1024;
const PLATFORM={ios:'App Store',android:'Google Play'};
const COUNTS={name:30,subtitle:30,promotionalText:170,description:4000,keywords:100,whatsNew:4000,shortDescription:80,fullDescription:4000};
const SLOTS={
 ios:[
  ['icon','앱 아이콘 원본','1024 × 1024 PNG · 빌드 포함 여부는 별도 검토','선택 · 사전 점검'],
  ['iphone-medium','iPhone · Dynamic Island medium','1179 × 2556 또는 1206 × 2622 · 가로 방향도 허용 · PNG/JPEG, alpha 없음 · 1–10장','iPhone 지원 시 필수'],
  ['iphone-large','iPhone · Dynamic Island large','1260 × 2736 / 1290 × 2796 / 1320 × 2868 · 가로 허용 · 1–10장','대체·확대 화면'],
  ['iphone-faceid-large','iPhone · Face ID large','1242 × 2688 또는 1284 × 2778 · 가로 허용 · 1–10장','기기별 대체 화면'],
  ['ipad13','iPad · 13인치','2064 × 2752 또는 2048 × 2732 · 가로 허용 · PNG/JPEG, alpha 없음 · 1–10장','iPad 지원 시 필수'],
  ['creative-header','제품 페이지 대표 이미지','3840 × 1646 PNG · alpha 없음 · Creative assets','선택']
 ],
 android:[
  ['icon','스토어 아이콘','512 × 512 · 32-bit PNG · 1,024 KB 이하','필수'],
  ['feature','대표 이미지 · Feature graphic','1024 × 500 · JPEG 또는 24-bit PNG · alpha 없음','필수'],
  ['phone','휴대전화 스크린샷','320–3840px · 장단비 최대 2.3 · JPEG/24-bit PNG, alpha 없음 · 장당 8 MB · 최대 8장','기본 합계 2장 · 전화 안내 2–8장'],
  ['tablet7','7인치 태블릿 스크린샷','최대 8장 · 태블릿의 추가 고해상도·노출 요건은 별도 확인','지원 기기 자료'],
  ['tablet10','10인치 태블릿 스크린샷','최대 8장 · 태블릿의 추가 고해상도·노출 요건은 별도 확인','지원 기기 자료']
 ]
};
const LANGUAGES=[['ko-KR','한국어 · ko-KR'],['en-US','영어 (미국) · en-US'],['en-GB','영어 (영국) · en-GB'],['ja-JP','일본어 · ja-JP'],['zh-Hans','중국어 간체 · zh-Hans'],['zh-Hant','중국어 번체 · zh-Hant'],['fr-FR','프랑스어 · fr-FR'],['fr-CA','프랑스어 (캐나다) · fr-CA'],['de-DE','독일어 · de-DE'],['es-ES','스페인어 · es-ES']];
const COPY={
 ios:[['name','앱 이름',true,'input'],['subtitle','부제',false,'input'],['promotionalText','홍보 문구',false,'textarea'],['description','앱 설명',true,'textarea'],['keywords','검색 키워드',true,'input'],['whatsNew','이번 버전의 업데이트 내용','update','textarea'],['supportUrl','지원 URL',true,'url'],['privacyUrl','개인정보처리방침 URL',true,'url'],['marketingUrl','마케팅 URL',false,'url']],
 android:[['name','앱 이름',true,'input'],['shortDescription','짧은 설명',true,'textarea'],['fullDescription','전체 설명',true,'textarea'],['privacyUrl','개인정보처리방침 URL',true,'url'],['videoUrl','미리보기 영상 · YouTube URL',false,'url']]
};

export function createListingPanel(ctx){
 const {esc,icon,button,badge,header,current,save,render,toast,appSelector,runReview,liveResults,openEvidence}=ctx;
 let platform='ios',busy=false,saveTimer,hydration=0;
 const urls=new Map(),missing=new Set();
 const ensure=p=>{if(!p.storeListing)p.storeListing=createStoreListing(p);return p.storeListing;};
 const localeOf=l=>l.localizations.find(x=>x.locale===l.activeLocale)||l.localizations.find(x=>x.locale===l.primaryLocale)||l.localizations[0];
 const activePlatform=p=>p.platforms.includes(platform)?platform:p.platforms.find(x=>PLATFORM[x])||'ios';
 const size=n=>n>=MiB?`${(n/MiB).toFixed(2)} MB`:`${Math.ceil((n||0)/1024)} KB`;
 const options=(items,value)=>items.map(([k,label])=>`<option value="${esc(k)}" ${k===value?'selected':''}>${esc(label)}</option>`).join('');
 function persist(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>save(),250);}
 function field(key,label,value,{area=false,required=false,max,type='text',hint='',setting=false}={}){
  const id=`listing-${setting?'setting':platform}-${key}`,n=[...String(value||'')].length;
  const attrs=`id="${id}" data-listing-field="${key}" ${setting?'data-listing-setting="true"':`data-listing-platform="${platform}"`} ${max?`data-listing-limit="${max}"`:''}`;
  return `<div class="field listing-field ${area?'listing-wide':''}"><div class="listing-field-title"><label for="${id}">${esc(label)}${required?'<span class="listing-required">필수</span>':'<span class="listing-optional">선택</span>'}</label>${max?`<span data-counter-for="${id}" class="listing-counter ${n>max?'over':''}">${n.toLocaleString()} / ${max.toLocaleString()}자</span>`:''}</div>${area?`<textarea ${attrs} rows="${max>=4000?7:3}">${esc(value)}</textarea>`:`<input ${attrs} type="${type}" value="${esc(value)}" autocomplete="off">`}${hint?`<small>${esc(hint)}</small>`:''}${key==='keywords'?`<small data-byte-counter="${id}">UTF-8 ${new TextEncoder().encode(value||'').length} bytes · 공식 문서의 100자/100bytes 표기가 달라 한글은 콘솔 확인이 필요할 수 있습니다.</small>`:''}</div>`;
 }
 function settingSelect(key,label,items,value,hint=''){
  return `<div class="field"><label for="listing-setting-${key}">${label}</label><select id="listing-setting-${key}" data-listing-setting="true" data-listing-field="${key}">${options(items,value)}</select>${hint?`<small>${esc(hint)}</small>`:''}</div>`;
 }
 function settings(p,l){
  const s=l.settings,yesno=[['unknown','확인 필요'],['yes','지원함'],['no','지원하지 않음']];
  return `<details class="listing-settings panel" open><summary><span>${icon('target',18)}스토어 · 지원 기기 설정</span><small>실제 제출 범위를 선택하세요</small></summary><div class="listing-section-body form-grid">${platform==='ios'?
   settingSelect('iphone','iPhone 지원',yesno,s.iphone)+settingSelect('ipad','iPad 지원',yesno,s.ipad)+settingSelect('iosIconDelivery','아이콘 빌드 방식',[['unknown','확인 필요'],['asset-catalog','Asset Catalog'],['icon-composer','Icon Composer']],s.iosIconDelivery,'아이콘 원본 검사와 실제 빌드 포함 검증은 구분합니다.')+field('iosCategory','기본 카테고리',s.iosCategory,{setting:true,required:true,hint:'App Store Connect에서 선택할 공식 카테고리 이름'})+field('iosSecondaryCategory','보조 카테고리',s.iosSecondaryCategory,{setting:true})+field('copyright','저작권',s.copyright,{setting:true,required:true,hint:'예: 2026 회사명 · 실제 권리자를 기재하세요.'})
   :settingSelect('androidPhone','휴대전화 지원',yesno,s.androidPhone)+settingSelect('androidTablet7','7인치 태블릿 지원',yesno,s.androidTablet7)+settingSelect('androidTablet10','10인치 태블릿 지원',yesno,s.androidTablet10)+settingSelect('androidAppType','앱 또는 게임',[['unknown','선택하세요'],['app','앱'],['game','게임']],s.androidAppType)+field('androidCategory','카테고리',s.androidCategory,{setting:true,required:true,hint:'Play Console에서 선택할 공식 카테고리 이름'})+field('androidTags','태그',s.androidTags,{setting:true,hint:'공식 태그를 쉼표로 구분 · 최대 5개'})+field('developerName','개발자 표시 이름',s.developerName,{setting:true,hint:'공개되는 개발자명 · 랭킹·가격 오인 문구도 내용 검토 대상'})+field('contactEmail','지원 이메일',s.contactEmail,{setting:true,required:true,type:'email'})+field('contactPhone','지원 전화번호',s.contactPhone,{setting:true,type:'tel'})+field('website','지원 웹사이트',s.website,{setting:true,type:'url',hint:'권장 · 공개 접근과 연락 기능은 별도 확인'})}
   ${field('contentRightsNotes','이미지 · 상표 · 콘텐츠 권리 근거',s.contentRightsNotes,{setting:true,area:true,hint:'직접 제작, 라이선스, 허가 근거를 기록하면 AI 내용 검토에 함께 전달합니다.'})}${field('reviewNotes','심사 참고 사항',s.reviewNotes,{setting:true,area:true,hint:'유료 기능, 지원 국가, 로그인 필요 화면 등. 비밀번호·API 키를 입력하지 마세요.'})}</div></details>`;
 }
 function copySection(p,loc){
  return `<section class="panel listing-copy"><div class="panel-head"><div><h2>${icon('edit',18)}소개 문구</h2><p>${esc(loc.locale)} · 현재 스토어에 제출할 실제 문구를 입력하세요.</p></div></div><div class="listing-section-body form-grid">${COPY[platform].map(([k,label,req,type])=>field(k,label,loc[platform]?.[k]||'',{area:type==='textarea',type:type==='url'?'url':'text',max:COUNTS[k],required:req===true||req==='update'&&p.submission==='update',hint:k==='whatsNew'?(p.submission==='new'?'신규 최초 버전에서는 제출하지 않습니다.':'후속 버전 제출 시 필수 · 실제 변경 사항을 적으세요.'):k==='videoUrl'?'선택 · 단일 YouTube 영상 URL. 공개 상태·광고 OFF·연령 제한·임베드는 별도 확인합니다.':k==='description'?'일반 텍스트 · HTML 형식은 지원하지 않습니다.':''})).join('')}</div></section>`;
 }
 function assetCard(a,all){
  const same=all.filter(x=>x.platform===a.platform&&x.slot===a.slot),i=same.findIndex(x=>x.id===a.id),url=urls.get(a.sha256),missingOriginal=missing.has(a.sha256);
  const status=!a.valid||a.decoded===false?'fail':a.decoded===true?'pass':'review';
  return `<article class="listing-asset" data-asset-card="${esc(a.id)}"><div class="listing-asset-image">${url?`<img src="${esc(url)}" alt="${esc(a.alt||a.name)}" loading="lazy">`:`<div class="listing-image-empty">${icon('file',25)}<span>${missingOriginal?'원본 다시 연결':'미리보기 준비 중'}</span></div>`}<span class="listing-order">${i+1}</span></div><div class="listing-asset-body"><strong title="${esc(a.name)}">${esc(a.name)}</strong><p>${a.width||'?'} × ${a.height||'?'} · ${esc(a.format?.toUpperCase()||'?')} · ${size(a.bytes)}</p><p>${a.bitDepth&&a.channels?`${a.bitDepth*a.channels}-bit · `:''}alpha ${a.hasAlpha===true?'있음':a.hasAlpha===false?'없음':'미확인'}</p>${badge(status,status==='pass'?'원본 읽기 완료':status==='fail'?'파일 오류':'원본 확인 필요')}<small class="listing-image-scope">스토어 규격 판정은 오른쪽 TC 결과에 표시</small>${a.errors?.length?`<div class="listing-file-error">${esc(a.errors.slice(0,3).join(' · '))}</div>`:''}<details class="listing-asset-notes"><summary>화면 · 권리 근거 입력</summary>${[['alt','이미지 설명 · 대체텍스트'],['sourceScreen','실제 앱의 화면 · 진입 경로'],['sourceBuild','촬영한 빌드 번호'],['sourceDevice','촬영 기기 · OS'],['notes','추가 구매 · 권리 · 참고 사항']].map(([k,label])=>`<label for="asset-${esc(a.id)}-${k}">${label}</label><input id="asset-${esc(a.id)}-${k}" data-listing-asset="${esc(a.id)}" data-listing-asset-field="${k}" value="${esc(a[k]||'')}" ${k==='alt'?'placeholder="권장 140자 이내"':''}>`).join('')}<p class="listing-hash">SHA-256 ${esc(a.sha256)}</p></details><div class="listing-asset-actions"><button class="btn small" data-action="listing-move" data-id="${esc(a.id)}" data-value="-1" ${i===0?'disabled':''} aria-label="${esc(a.name)} 순서를 앞으로">앞으로</button><button class="btn small" data-action="listing-move" data-id="${esc(a.id)}" data-value="1" ${i===same.length-1?'disabled':''} aria-label="${esc(a.name)} 순서를 뒤로">뒤로</button><button class="btn small danger" data-action="listing-remove" data-id="${esc(a.id)}" aria-label="${esc(a.name)} 자료에서 제거">제거</button></div></div></article>`;
 }
 function assetSection(l,loc){
  const s=l.settings,slots=SLOTS[platform].filter(([slot])=>platform==='ios'?!((slot.startsWith('iphone')&&s.iphone==='no')||(slot==='ipad13'&&s.ipad==='no')):!((slot==='phone'&&s.androidPhone==='no')||(slot==='tablet7'&&s.androidTablet7==='no')||(slot==='tablet10'&&s.androidTablet10==='no')));
  return `<section class="panel listing-assets"><div class="panel-head"><div><h2>${icon('folder',18)}아이콘 · 소개 이미지 · 스크린샷</h2><p>원본의 픽셀·형식·용량·투명도·장수를 검사합니다. 실제 앱 화면과의 일치는 별도 내용 검토입니다.</p></div></div><div class="listing-section-body">${platform==='ios'?'<div class="listing-rule-note">Apple은 스크린샷을 기기 크기별로 받습니다. 현재 문서의 필수 슬롯과 자동 축소·대체 화면 설명을 함께 확인하며, 실제 콘솔의 기기별 충족 상태는 별도 검토합니다.</div>':'<div class="listing-rule-note">Google Play의 기본 게시 조건과 추천 노출 조건은 분리합니다. 아래 이미지를 실제 스토어로 전송하지 않으며 이 브라우저에 저장합니다.</div>'}${slots.map(([slot,title,spec,required])=>{
   const assets=loc.assets.filter(a=>a.platform===platform&&a.slot===slot),single=['icon','feature','creative-header'].includes(slot),id=`listing-upload-${platform}-${slot}`;
   return `<div class="listing-slot"><div class="listing-slot-head"><div><div class="listing-slot-title"><h3>${title}</h3><span class="tiny-tag">${required}</span><span class="listing-slot-count">${assets.length}${single?'':' / '+(platform==='ios'?10:8)}장</span></div><p>${spec}</p></div><label class="btn ${assets.length?'':'soft'} listing-upload" for="${id}">${icon('upload',16)}${single&&assets.length?'이미지 교체':'이미지 추가'}<input id="${id}" type="file" data-listing-upload="${slot}" data-listing-platform="${platform}" accept="image/png,image/jpeg,.png,.jpg,.jpeg" ${single?'':'multiple'} ${busy?'disabled':''}></label></div>${assets.length?`<div class="listing-asset-grid">${assets.map(a=>assetCard(a,loc.assets)).join('')}</div>`:`<div class="listing-slot-empty">${icon('file',20)}<span>${required==='선택'||required.startsWith('선택')?'필요할 때 이미지를 추가하세요.':'이 슬롯에 사용할 실제 이미지를 추가하세요.'}</span></div>`}</div>`;
  }).join('')}<p class="listing-limit-note">파일 읽기 한도: 장당 20 MB, 프로젝트 전체 200 MB. 이는 이 도구의 처리 한도입니다. 스토어별 제출 규격은 별도 적용합니다. Apple 동영상 App Preview 업로드·인코딩 검사는 지원 범위 밖이며, Google 영상은 URL과 확인 TC를 받습니다.</p></div></section>`;
 }
 function preview(p,l){
  const loc=localeOf(l),m=loc[platform]||{},assets=loc.assets.filter(a=>a.platform===platform),ico=assets.find(a=>a.slot==='icon'),feature=assets.find(a=>a.slot===(platform==='ios'?'creative-header':'feature'));
  const pictures=assets.filter(a=>platform==='ios'?a.slot.startsWith('iphone')||a.slot==='ipad13':['phone','tablet7','tablet10'].includes(a.slot));
  return `<div class="panel listing-preview"><div class="panel-head"><div><h2>등록 자료 미리보기</h2><p>${PLATFORM[platform]} · ${esc(loc.locale)}</p></div></div><div class="listing-preview-body">${feature&&urls.has(feature.sha256)?`<img class="listing-preview-feature" src="${esc(urls.get(feature.sha256))}" alt="대표 이미지">`:''}<div class="listing-preview-top">${ico&&urls.has(ico.sha256)?`<img class="listing-preview-icon" src="${esc(urls.get(ico.sha256))}" alt="앱 아이콘">`:`<div class="listing-preview-icon empty">${icon('layers',28)}</div>`}<div><h3>${esc(m.name||'앱 이름을 입력하세요')}</h3><p>${esc(platform==='ios'?m.subtitle||'부제':m.shortDescription||'짧은 설명')}</p></div></div><div class="listing-preview-shots">${pictures.length?pictures.map(a=>urls.has(a.sha256)?`<img src="${esc(urls.get(a.sha256))}" alt="${esc(a.alt||a.name)}">`:`<div class="listing-preview-placeholder">원본 이미지 필요</div>`).join(''):'<div class="listing-preview-placeholder">등록한 스크린샷이 순서대로 표시됩니다.</div>'}</div><p class="listing-preview-description">${esc((platform==='ios'?m.promotionalText||m.description:m.fullDescription)||'소개 문구를 입력하면 여기에서 함께 확인할 수 있습니다.')}</p><small>입력 자료의 구성 예시입니다. 실제 스토어 화면·노출을 재현하거나 보장하지 않습니다.</small></div></div>`;
 }
 function results(){
  const all=liveResults(),automatic=all.channels.automated.results.filter(r=>r.type==='storeListing'&&r.platforms.includes(platform)&&r.status!=='na'),ai=all.channels.ai.results.filter(r=>r.scope==='listing'&&r.platforms.includes(platform)),planned=LISTING_RULES.filter(r=>r.type==='evidence'&&r.scope==='listing'&&r.platforms.includes(platform));
  const fail=automatic.filter(r=>r.status==='fail').length,pending=automatic.filter(r=>r.status==='review').length,pass=automatic.filter(r=>r.status==='pass').length;
  return `<div class="panel listing-checks"><div class="panel-head"><div><h2>${icon('bolt',17)}자동화 TC · 제출 자료</h2><p>입력값·이미지 규격의 현재 평가</p></div></div><div class="listing-status-strip"><span class="positive">통과 ${pass}</span><span>수정 ${fail}</span><span>확인 ${pending}</span></div><div class="listing-check-list">${automatic.map(r=>`<button class="listing-check-row" data-action="case-detail" data-id="${esc(r.id)}"><span><strong>${esc(r.title)}</strong><small>${esc(r.id)} · ${r.gate?'필수':'권장·선택'}</small></span>${badge(r.status)}</button>`).join('')}</div><div class="listing-check-foot">문서의 필수 조건 위반만 출시 차단에 반영합니다. 추천 노출과 콘텐츠 판단은 구분합니다.</div></div><div class="panel listing-ai"><div class="panel-head"><div><h2>${icon('spark',18)}AI · 콘텐츠 검토</h2><p>자동화 실행 수와 별도로 기록</p></div>${badge('review',`${ai.length}건 기록`)}</div><div class="listing-section-body"><p>${ai.length?'현재 자료에 연결된 분석의 상태를 확인하세요.':'아직 이 자료의 AI 분석이 기록되지 않았습니다.'}</p><ul>${planned.map(r=>`<li>${esc(r.title)}</li>`).join('')}</ul>${ai.length?`<div>${ai.map(r=>`<button class="listing-check-row" data-action="case-detail" data-id="${esc(r.id)}"><span>${esc(r.title)}<small>${r.analysisState==='stale'?'자료 변경 · 재검토 필요':esc(r.analysisState)}</small></span>${badge(r.status)}</button>`).join('')}</div>`:''}<div class="actions">${button('listing-package','AI 검수 자료 받기','download','soft')}${button('listing-evidence','AI 결과 가져오기','upload')}</div><small>원본 이미지·문구를 AI 검수 스킬에 전달하고 결과를 가져옵니다. 웹페이지가 AI 모델을 자동 호출하지는 않습니다.</small></div></div>`;
 }
 function renderPage(){
  const p=current(),l=ensure(p);platform=activePlatform(p);const loc=localeOf(l),unsupported=p.formFactor&&p.formFactor!=='mobile';
  return `${header('스토어 출시 자료','실제 스토어 등록 항목에 맞춰 문구와 이미지를 준비하고, 제출 전에 점검하세요.',button('listing-package','자료 패키지','download')+button('listing-review','자료 검수 실행','play','primary'))}${appSelector()}<div class="listing-workspace">${!p.platforms.some(x=>PLATFORM[x])?'<div class="notice warning">이 입력 화면은 App Store와 Google Play용입니다. 앱 정보에서 대상 스토어를 선택하세요.</div>':''}${unsupported?'<div class="notice warning">현재 폼은 iPhone·iPad와 Android 휴대전화·태블릿용입니다. Wear·TV·자동차·XR의 전용 이미지 규격은 확인 필요로 남습니다.</div>':''}<div class="listing-toolbar panel"><div class="listing-store-tabs" role="group" aria-label="출시 자료 스토어">${Object.entries(PLATFORM).filter(([k])=>p.platforms.includes(k)).map(([k,label])=>`<button class="${platform===k?'active':''}" data-action="listing-platform" data-value="${k}">${icon(k,17)}${label}</button>`).join('')}</div><div class="listing-locale-controls"><label for="listing-locale">언어</label><select id="listing-locale">${options(l.localizations.map(x=>[x.locale,`${x.locale}${x.locale===l.primaryLocale?' · 기본 언어':''}`]),loc.locale)}</select>${loc.locale!==l.primaryLocale?button('listing-primary','기본 언어로','check','small')+button('listing-reuse-images','기본 언어 이미지 사용','copy','small'):''}<select id="listing-add-locale" aria-label="추가할 언어"><option value="">언어 추가</option>${options(LANGUAGES.filter(([k])=>!l.localizations.some(x=>x.locale===k)),'')}</select>${button('listing-add-language','추가','plus','small')}</div></div><div class="listing-intro"><div><strong>공식 기준 ${LISTING_POLICY_DATE}</strong><span>필수 · 조건부 필수 · 선택 · 권장을 구분합니다.</span></div><div class="actions"><label class="text-btn listing-upload" for="listing-reattach">${icon('folder',15)}원본 다시 연결<input id="listing-reattach" type="file" multiple accept="image/png,image/jpeg,.png,.jpg,.jpeg"></label><span id="listing-save-state" role="status">이 브라우저에 자동 저장</span></div></div><div id="listing-busy" class="notice" ${busy?'':'hidden'}>${icon('refresh',16)}<span>${busy?'원본 파일을 검사하는 중입니다.':''}</span></div><div class="listing-layout"><div class="listing-editor">${settings(p,l)}${copySection(p,loc)}${assetSection(l,loc)}<div class="listing-sources panel"><h2>적용한 공식 문서</h2><div>${Object.entries(LISTING_SOURCES).filter(([,v])=>platform==='ios'?v.url.includes('apple.com'):v.url.includes('google.')||v.url.includes('android.com')).map(([,v])=>`<a href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">${esc(v.label)} ${icon('external',12)}</a>`).join('')}</div></div></div><aside class="listing-aside"><div id="listing-preview-container">${preview(p,l)}</div><div id="listing-results-container">${results()}</div></aside></div></div>`;
 }
 function refreshParts(){const p=current(),l=ensure(p),previewNode=document.querySelector('#listing-preview-container'),resultNode=document.querySelector('#listing-results-container');if(previewNode)previewNode.innerHTML=preview(p,l);if(resultNode)resultNode.innerHTML=results();}
 function releasePreviews(){hydration++;for(const url of urls.values())URL.revokeObjectURL(url);urls.clear();missing.clear();}
 async function hydrate(){
  const token=++hydration,p=current(),l=ensure(p),assets=localeOf(l).assets.filter(a=>a.platform===platform);let changed=false;
  for(const a of assets){if(token!==hydration)return;if(urls.has(a.sha256))continue;const blob=await getListingAsset(a.sha256);if(token!==hydration)return;if(blob&&a.valid&&a.decoded===true){urls.set(a.sha256,URL.createObjectURL(blob));missing.delete(a.sha256);changed=true;}else if(!blob){missing.add(a.sha256);if(a.decoded!==null){a.decoded=null;persist();}changed=true;}}
  if(changed&&token===hydration&&document.querySelector('.listing-workspace')){for(const a of assets){const node=document.querySelector(`[data-asset-card="${CSS.escape(a.id)}"] .listing-asset-image`);if(node){const url=urls.get(a.sha256);if(url){let img=node.querySelector('img');if(!img){img=document.createElement('img');img.alt=a.alt||a.name;node.querySelector('.listing-image-empty')?.remove();node.prepend(img);}img.src=url;}else{const span=node.querySelector('.listing-image-empty span');if(span)span.textContent='원본 다시 연결';}}}refreshParts();}
 }
 async function decode(bytes,meta){
  if(!meta.valid||!['png','jpeg'].includes(meta.format))return false;
  const blob=new Blob([bytes],{type:meta.mime});
  try{if(typeof createImageBitmap==='function'){const bitmap=await createImageBitmap(blob,{imageOrientation:'none'});const match=bitmap.width===meta.width&&bitmap.height===meta.height;bitmap.close();return match;}
   const u=URL.createObjectURL(blob);try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=u;});return img.naturalWidth===meta.width&&img.naturalHeight===meta.height;}finally{URL.revokeObjectURL(u);}
  }catch{return false;}
 }
 function setBusy(value,message=''){busy=value;const n=document.querySelector('#listing-busy');if(n){n.hidden=!value;const t=n.querySelector('span');if(t)t.textContent=message;}document.querySelectorAll('[data-listing-upload],#listing-reattach').forEach(n=>n.disabled=value);}
 async function upload(files,slot,plat,reattach=false){
  if(busy)throw new Error('현재 파일 검사가 끝난 후 다시 선택하세요.');
  const p=current(),l=ensure(p),loc=localeOf(l);if(!files.length)return;
  const total=l.localizations.flatMap(x=>x.assets).reduce((s,a)=>s+a.bytes,0)+files.reduce((s,f)=>s+f.size,0);
  if(files.length>40||files.some(f=>f.size>20*MiB)||(!reattach&&total>200*MiB))throw new Error('한 번에 40개, 파일당 20 MB, 프로젝트 전체 200 MB 이내로 선택하세요.');
  setBusy(true,`${files.length}개 이미지의 실제 바이트와 픽셀을 확인하고 있습니다.`);
  const additions=[],notes=[];let persisted=true;
  try{
   for(const file of files){const bytes=new Uint8Array(await file.arrayBuffer()),meta=await inspectListingImage(bytes,{name:file.name}),decoded=await decode(bytes,meta);
    if(meta.valid&&!decoded)meta.errors.push('브라우저에서 실제 픽셀을 읽지 못했거나 이미지 방향·크기가 일치하지 않습니다.');
    const matches=reattach?l.localizations.flatMap(x=>x.assets).filter(a=>a.sha256===meta.sha256):[];
    if(reattach&&!matches.length){notes.push(`${file.name}: 현재 자료와 해시가 달라 연결하지 않았습니다.`);continue;}
    const stored=await putListingAsset(meta.sha256,new Blob([bytes],{type:meta.mime||'application/octet-stream'}));persisted&&=stored.persistent;
    if(reattach){for(const a of matches)Object.assign(a,meta,{name:a.name,decoded});notes.push(`${file.name}: 원본 연결`);continue;}
    if(!['icon','feature','creative-header'].includes(slot)&&loc.assets.some(a=>a.platform===plat&&a.slot===slot&&a.sha256===meta.sha256)){notes.push(`${file.name}: 동일 슬롯에 이미 있어 중복 제외`);continue;}
    additions.push({...meta,decoded,id:`asset-${crypto.randomUUID()}`,platform:plat,slot,alt:'',sourceScreen:'',sourceBuild:'',sourceDevice:'',notes:''});
   }
   if(!reattach&&additions.length){if(['icon','feature','creative-header'].includes(slot))loc.assets=loc.assets.filter(a=>a.platform!==plat||a.slot!==slot);loc.assets.push(...additions);}
   if(!persisted)toast('이미지 원본이 임시 메모리에만 있습니다. 창을 닫기 전에 자료 패키지를 다운로드하세요.',true);
   await save();releasePreviews();render();toast(reattach?`원본 연결 확인 완료${notes.length?' · '+notes.join(' / '):''}`:`이미지 ${additions.length}개를 읽었습니다. ${notes.join(' / ')}`);
  }finally{setBusy(false);}
 }
 async function verifyAssets(p){
  if(!p.storeListing)return;let absent=0;
  for(const loc of p.storeListing.localizations)for(const a of loc.assets){const bytes=await getListingAssetBytes(a);if(!bytes){a.decoded=null;absent++;continue;}const meta=await inspectListingImage(bytes,{name:a.name});if(meta.sha256!==a.sha256){a.decoded=false;a.errors=['저장된 원본의 SHA-256이 제출 자료와 다릅니다.'];continue;}const decoded=await decode(bytes,meta);Object.assign(a,meta,{decoded});}
  if(absent)toast(`${absent}개 이미지 원본을 이 브라우저에서 찾을 수 없습니다. 원본 다시 연결 후 재검수하세요.`,true);
 }
 function handleTyping(t){
  if(!t.dataset.listingField&&!t.dataset.listingAsset)return false;
  const p=current(),l=ensure(p),loc=localeOf(l);
  if(t.dataset.listingAsset){const a=loc.assets.find(x=>x.id===t.dataset.listingAsset);if(a&&['alt','sourceScreen','sourceBuild','sourceDevice','notes'].includes(t.dataset.listingAssetField))a[t.dataset.listingAssetField]=t.value;}
  else{const key=t.dataset.listingField;if(t.dataset.listingSetting)l.settings[key]=t.value;else{const plat=t.dataset.listingPlatform;loc[plat]??={};loc[plat][key]=t.value;if(loc.locale===l.primaryLocale){const common={name:'title',description:'description',fullDescription:'description',privacyUrl:'privacyUrl',supportUrl:'supportUrl'}[key];if(common){p.metadata??={};p.metadata[common]=t.value;}}}}
  const counter=document.querySelector(`[data-counter-for="${CSS.escape(t.id)}"]`);if(counter){const n=[...t.value].length;counter.textContent=`${n.toLocaleString()} / ${Number(t.dataset.listingLimit).toLocaleString()}자`;counter.classList.toggle('over',n>Number(t.dataset.listingLimit));}
  const byteCounter=document.querySelector(`[data-byte-counter="${CSS.escape(t.id)}"]`);if(byteCounter)byteCounter.textContent=`UTF-8 ${new TextEncoder().encode(t.value).length} bytes · 공식 문서의 100자/100bytes 단위 차이는 콘솔 확인`;
  persist();refreshParts();return true;
 }
 async function handleInput(t){
  try{
   if(t.dataset.listingUpload){await upload([...t.files],t.dataset.listingUpload,t.dataset.listingPlatform);return true;}
   if(t.id==='listing-reattach'){await upload([...t.files],'',platform,true);return true;}
   if(t.id==='listing-locale'){ensure(current()).activeLocale=t.value;releasePreviews();await save();render();return true;}
   if(t.dataset.listingField||t.dataset.listingAsset){handleTyping(t);if(t.tagName==='SELECT')render();return true;}
  }catch(error){toast(error.message,true);return true;}finally{if(t.type==='file'&&(t.dataset.listingUpload||t.id==='listing-reattach'))t.value='';}return false;
 }
 function evidenceTemplate(p){return {schemaVersion:1,appId:p.id,version:p.version||'',build:p.build||'',artifactSha256:artifactHash(p)||undefined,listingSnapshot:listingSnapshot(p),checks:LISTING_RULES.filter(r=>r.type==='evidence'&&r.scope==='listing'&&r.platforms.some(x=>p.platforms.includes(x))).map(r=>({id:r.id,status:'review',platforms:r.platforms.filter(x=>p.platforms.includes(x)),method:'ai',evidence:'아직 분석하지 않았습니다. 현재 자료의 원본·문구·앱 화면 근거를 확인한 뒤 실제 관측으로 교체하세요.',ref:'',at:new Date().toISOString()}))};}
 function request(p){return `@playhub-release-review\n\n${p.name} · ${p.version||'버전 미입력'} (${p.build||'빌드 미입력'})의 스토어 출시 자료를 검토해 주세요.\n\n1. profile.json과 listing-manifest.json을 읽고 assets/의 각 실제 이미지를 열어 확인하세요. 캡션이나 파일명만으로 이미지 내용을 추측하지 마세요.\n2. 제출할 App Store·Google Play, 언어, 지원 기기, 현재 공식 문서의 적용 조건을 확인하세요.\n3. 문구의 과장·가격/순위·권리·유료 기능 고지·연령 적절성, 실제 앱 화면과 이미지 일치, 언어별 일관성을 검토하세요. 실기기 증거가 없으면 화면 진실성을 확정하지 마세요.\n4. 자동화 TC는 이미지 원본의 규격·글자 수·필수 항목 검사 결과로 독립 보고하고, AI 내용 검토는 별도 보고하세요. 미실행·미확인을 통과로 만들지 마세요.\n5. ai-evidence-template.json의 listingSnapshot, appId/version/build/artifactSha256을 보존하여 현재 자료에 바인딩하세요. checks의 method는 ai로 기록하고 실제 분석 위치·원본 경로·정책 근거를 남기세요. status:pass는 이 엔진에서 review로 유지됩니다. 확정 반례만 fail로 표시하세요.\n6. AI 리포트와 자동화 TC 리포트를 각각 생성하고 종합 준비 상태를 설명하세요. 스토어 승인이나 콘솔 제출을 수행한 것으로 표시하지 마세요.\n`;}
 async function packageDownload(){
  if(busy)throw new Error('파일 검사가 끝난 후 다시 시도하세요.');const p=current();ensure(p);setBusy(true,'원본 이미지와 검수 자료를 패키지로 준비하고 있습니다.');
  try{await verifyAssets(p);await save();const result=await createListingPackage(p,{getAssetBytes:getListingAssetBytes,requestText:request(p),evidenceTemplate:evidenceTemplate(p),report:channelReport(liveResults(),'automated')});const url=URL.createObjectURL(new Blob([result.bytes],{type:'application/zip'})),a=document.createElement('a');a.href=url;a.download=`${p.name.replace(/[^\p{L}\p{N}._-]/gu,'_')}-store-listing.zip`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);toast(`이미지 ${result.assetCount}개와 AI 검수 요청·자동화 결과를 내보냈습니다.`);}finally{setBusy(false);}
 }
 async function handleAction(action,value,element){
  if(!action.startsWith('listing-'))return false;const p=current(),l=ensure(p),loc=localeOf(l);
  try{switch(action){
   case 'listing-platform':platform=value;releasePreviews();render();break;
   case 'listing-review':await runReview();break;
   case 'listing-evidence':openEvidence('ci');break;
   case 'listing-primary':l.primaryLocale=loc.locale;await save();render();break;
   case 'listing-add-language':{const selected=document.querySelector('#listing-add-locale')?.value;if(!selected){toast('추가할 언어를 선택하세요.',true);break;}if(l.localizations.length>=10)throw new Error('한 프로젝트에서 최대 10개 언어를 관리합니다.');const fresh=createStoreListing({...p,metadata:{},name:p.name}),empty=fresh.localizations[0];empty.locale=selected;empty.ios=Object.fromEntries(Object.keys(empty.ios).map(k=>[k,'']));empty.android=Object.fromEntries(Object.keys(empty.android).map(k=>[k,'']));empty.assets=[];l.localizations.push(empty);l.activeLocale=selected;releasePreviews();await save();render();break;}
   case 'listing-reuse-images':{const primary=l.localizations.find(x=>x.locale===l.primaryLocale);if(primary){for(const a of primary.assets.filter(x=>x.platform===platform))if(!loc.assets.some(x=>x.platform===a.platform&&x.slot===a.slot&&x.sha256===a.sha256))loc.assets.push({...structuredClone(a),id:`asset-${crypto.randomUUID()}`});await save();render();toast('기본 언어의 이미지를 연결했습니다. 이미지 안의 언어는 내용 검토에서 확인하세요.');}break;}
   case 'listing-remove':loc.assets=loc.assets.filter(a=>a.id!==element.dataset.id);await save();render();break;
   case 'listing-move':{const a=loc.assets.find(x=>x.id===element.dataset.id);if(!a)break;const same=loc.assets.filter(x=>x.platform===a.platform&&x.slot===a.slot),i=same.indexOf(a),other=same[i+Number(value)];if(other){const from=loc.assets.indexOf(a),to=loc.assets.indexOf(other);[loc.assets[from],loc.assets[to]]=[loc.assets[to],loc.assets[from]];await save();render();}break;}
   case 'listing-package':await packageDownload();break;
  }}catch(error){toast(error.message,true);}return true;
 }
 return {render:renderPage,hydrate,releasePreviews,verifyAssets,handleTyping,handleInput,handleAction};
}
