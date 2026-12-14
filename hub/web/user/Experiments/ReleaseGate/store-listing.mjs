/** Store listing input checks. These checks neither submit to a store nor run an AI model. */
export const LISTING_POLICY_DATE = '2026-12-11';
export const LISTING_SOURCES = {
  listingAppleInfo: {label:'Apple · 앱 및 규정 준수 정보',url:'https://developer.apple.com/help/app-store-connect/reference/app-information/app-and-compliance-information/',kind:'공식 등록 규격'},
  listingAppleVersion: {label:'Apple · 플랫폼 버전 정보',url:'https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/',kind:'공식 등록 규격'},
  listingApplePage: {label:'Apple · 제품 페이지',url:'https://developer.apple.com/app-store/product-page/',kind:'공식 가이드 · 키워드 단위 대조'},
  listingAppleScreens: {label:'Apple · 스크린샷 규격',url:'https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/',kind:'공식 등록 규격'},
  listingAppleIcon: {label:'Apple · 빌드에 앱 아이콘 추가',url:'https://developer.apple.com/help/app-store-connect/manage-app-information/add-an-app-icon/',kind:'공식 빌드 가이드'},
  listingAppleIconDesign: {label:'Apple · App icons',url:'https://developer.apple.com/design/human-interface-guidelines/app-icons/',kind:'공식 디자인 가이드'},
  listingAppleCreative: {label:'Apple · Creative assets 규격',url:'https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications',kind:'공식 선택형 자료 규격'},
  listingAppleReview: {label:'Apple · 정확한 메타데이터 2.3',url:'https://developer.apple.com/app-store/review/guidelines/#accurate-metadata',kind:'공식 정책'},
  listingGoogleFields: {label:'Google Play · 앱 및 스토어 등록정보',url:'https://support.google.com/googleplay/android-developer/answer/9859152?hl=en',kind:'공식 등록 규격'},
  listingGoogleAssets: {label:'Google Play · 미리보기 자료',url:'https://support.google.com/googleplay/android-developer/answer/9866151?hl=en',kind:'공식 등록 규격 · 권장 사항 구분'},
  listingGoogleIcon: {label:'Google Play · 아이콘 규격',url:'https://developer.android.com/distribute/google-play/resources/icon-design-specifications',kind:'공식 등록 규격'},
  listingGoogleTags: {label:'Google Play · 카테고리와 태그',url:'https://support.google.com/googleplay/android-developer/answer/9859673',kind:'공식 등록 규격'},
  listingGoogleMetadata: {label:'Google Play · Metadata',url:'https://support.google.com/googleplay/android-developer/answer/9898842?hl=en',kind:'공식 정책'},
  listingGooglePrivacy: {label:'Google Play · 개인정보처리방침',url:'https://support.google.com/googleplay/android-developer/answer/10144311?hl=en',kind:'공식 정책'}
};

const CATEGORY='스토어 제출 자료';
function rule(id,platforms,check,title,policy,source,expected,extra={}) {
  return {id,title,category:CATEGORY,platforms,priority:'P1',gate:true,type:'storeListing',listingCheck:check,scope:'listing',policy,source,
    scenario:`제출 자료의 ${title} 항목이 누락되거나 등록 규격에 맞지 않는 경우`,
    steps:['선택한 앱·빌드·지원 기기와 각 지역화의 제출 자료를 확인합니다.','입력값 또는 업로드 파일의 측정값을 확인일 기준 공식 규격과 대조합니다.','실제 화면·권리·공개 접근·콘솔 처리 결과는 별도 증거로 확인합니다.'],
    expected,fix:'표시된 지역화·파일·입력 항목을 보완하고 다시 검사하세요. 규격 통과는 스토어 승인이나 실제 앱 동작 통과를 뜻하지 않습니다.',policyVerifiedAt:LISTING_POLICY_DATE,...extra};
}
const ios=(n,check,title,expected,source=['listingAppleVersion'],extra={})=>rule(`LIST-IOS-${String(n).padStart(3,'0')}`,['ios'],check,title,'App Store Connect · 등록 자료',source,expected,extra);
const and=(n,check,title,expected,source=['listingGoogleFields'],extra={})=>rule(`LIST-AND-${String(n).padStart(3,'0')}`,['android'],check,title,'Google Play · 등록 자료',source,expected,extra);
function evidence(id,platform,title,policy,source,expected,extra={}) {
  return rule(id,[platform],null,title,policy,source,expected,{type:'evidence',scope:'listing',kind:'제출 자료 내용 검토',
    steps:['현재 제출 자료와 실제 제출 빌드의 증거를 함께 수집합니다.','표시 내용·권리·적용 조건을 공식 정책과 대조합니다.','AI 분석과 실제 실행·사람 확인 근거를 각각 기록하고 제출 자료 연결값을 유지합니다.'],...extra});
}
export const LISTING_RULES=[
  rule('LIST-001',['ios','android'],'locales','기본 언어·지역화 구성','스토어 등록정보 · 지역화',['listingAppleInfo','listingGoogleFields'],'기본 언어가 지역화 목록에 있고 각 지역화가 중복 없이 구분됨'),
  ios(1,'ios-name','App Store 앱 이름','지역화별 필수 이름 2~30자',['listingAppleInfo']),
  ios(2,'ios-subtitle','App Store 부제','선택형 부제 최대 30자',['listingAppleInfo']),
  ios(3,'ios-promotionalText','App Store 홍보 문구','선택형 홍보 문구 최대 170자'),
  ios(4,'ios-description','App Store 설명','지역화별 필수 설명 최대 4,000자; 일반 텍스트'),
  ios(5,'ios-keywords','App Store 키워드','문자·UTF-8 바이트를 함께 확인; 공식 문서 간 단위 차이는 콘솔에서 확인',['listingAppleVersion','listingApplePage']),
  ios(6,'ios-whatsNew','App Store 업데이트 내용','후속 버전은 필수, 최대 4,000자; 첫 버전은 적용 제외'),
  ios(7,'ios-urls','App Store 지원·개인정보·마케팅 URL','지원·개인정보 URL 필수; 마케팅 URL 선택; 공개 접근 여부는 별도 확인',['listingAppleVersion','listingAppleInfo']),
  ios(8,'ios-details','App Store 카테고리·저작권','기본 카테고리와 권리 취득 연도·권리 보유자 입력',['listingAppleInfo','listingAppleVersion']),
  ios(9,'ios-devices','App Store 지원 기기 선언','iPhone·iPad 지원 여부를 확인하고 필요한 기기별 자료 선택',['listingAppleScreens']),
  ios(10,'ios-icon','Apple 아이콘 원본 선택 사전검사','제공 시 1024×1024 PNG 원본 확인; 별도 원본 업로드는 선택이며 빌드 포함 여부는 필수 증거로 따로 검사',['listingAppleIcon','listingAppleIconDesign']),
  ios(11,'ios-phone-medium','iPhone 필수 스크린샷','iPhone 지원 시 Dynamic Island medium 크기 1~10장',['listingAppleScreens']),
  ios(12,'ios-phone-other','iPhone 추가 크기 스크린샷','제공한 large·Face ID large 그룹 각각 최대 10장과 공식 해상도 충족',['listingAppleScreens']),
  ios(13,'ios-ipad','iPad 필수 스크린샷','iPad 지원 시 13인치 크기 1~10장; 지원 미확인은 검토 대기',['listingAppleScreens']),
  ios(14,'ios-creative','Apple 선택형 제품 페이지 헤더','제공 시 PNG 3840×1646, alpha 없음; 미제공은 적용 제외',['listingAppleCreative']),
  ios(15,'ios-copy-candidates','Apple 문구 검토 후보','과장·임시 문구 후보를 표시하며 문자열 탐지로 정책 위반을 확정하지 않음',['listingAppleReview'],{priority:'P2',gate:false,kind:'휴리스틱 참고'}),
  and(1,'android-name','Google Play 앱 이름','지역화별 필수 이름 최대 30자'),
  and(2,'android-shortDescription','Google Play 짧은 설명','지역화별 필수 짧은 설명 최대 80자'),
  and(3,'android-fullDescription','Google Play 전체 설명','지역화별 필수 전체 설명 최대 4,000자'),
  and(4,'android-contact','Google Play 연락처','지원 이메일 필수; 웹사이트와 전화번호 선택'),
  and(5,'android-privacy','Google Play 개인정보처리방침 URL','모든 앱에 공개 개인정보처리방침 URL 필요; PDF 제외',['listingGooglePrivacy']),
  and(6,'android-details','Google Play 앱 유형·카테고리·태그','앱/게임 유형과 카테고리 입력; 선택형 태그 최대 5개',['listingGoogleFields','listingGoogleTags']),
  and(7,'android-icon','Google Play 스토어 아이콘','512×512 PNG RGBA 8비트/채널, 최대 1024KB',['listingGoogleAssets','listingGoogleIcon']),
  and(8,'android-feature','Google Play 그래픽 이미지','1024×500 JPEG 또는 RGB24 PNG, alpha 없음',['listingGoogleAssets']),
  and(9,'android-count','Google Play 스크린샷 수','휴대기기용 스크린샷 합계 2장 이상, 기기 그룹별 최대 8장',['listingGoogleAssets']),
  and(10,'android-phone','Google Play 전화 스크린샷 규격','제공한 파일은 JPEG/RGB24 PNG, alpha 없음, 각 변 320~3840px, 장단비 최대 2.3, 장당 8MB 이하',['listingGoogleAssets']),
  and(11,'android-tablets','Google Play 태블릿 스크린샷 규격','제공한 7·10인치 자료의 규격 확인; 대화면 지침과 일반 상한 충돌 시 콘솔 확인',['listingGoogleAssets']),
  and(12,'android-video','Google Play 미리보기 영상 URL','선택형 단일 YouTube 영상 URL; 공개·광고·임베드 설정은 별도 증거 필요',['listingGoogleAssets']),
  and(13,'android-recommendations','Google Play 추천 노출 자료','기본 게시 요건과 구분하여 앱 4장·게임 3장의 고해상도 화면 및 대체텍스트 권장 확인',['listingGoogleAssets'],{priority:'P2',gate:false,kind:'추천 노출·접근성 권장'}),
  and(14,'android-copy-candidates','Google Play 문구 검토 후보','랭킹·가격·CTA·임시 문구 후보의 맥락을 검토; 자동 검색은 AI 검수와 별개',['listingGoogleMetadata','listingGoogleAssets'],{priority:'P2',gate:false,kind:'휴리스틱 참고'}),
  evidence('LIST-IOS-AI-001','ios','Apple 스크린샷·소개와 실제 기능','Apple 2.3.1~2.3.4',['listingAppleReview'],'현재 빌드에서 화면·기능을 재현하고 추가 구매 필요성을 정확히 고지함'),
  evidence('LIST-IOS-AI-002','ios','Apple 소재 권리·개인정보·과장 표현','Apple 2.3.7 · 2.3.9 · 2.3.10',['listingAppleReview'],'소재 사용권·실사용자 정보 노출·경쟁 상표·타 플랫폼 표현을 확인함'),
  evidence('LIST-IOS-AI-003','ios','Apple 지역화·연령 적합성·업데이트 설명','Apple 2.3.8 · 2.3.12 · 2.3.14',['listingAppleReview'],'자료가 전체 관람 수준에 적합하고 언어·중요 변경·선택형 creative의 설명이 일치함'),
  evidence('LIST-IOS-AI-004','ios','Apple 기기별 화면 대응·공개 URL','App Store Connect · 기기별 scaling / 지원 페이지',['listingAppleScreens','listingAppleVersion'],'지원 기기별 이미지 대응과 콘솔 자동 축소, 지원·방침 URL의 공개 접근·연락 수단을 확인함'),
  evidence('LIST-IOS-BUILD-001','ios','Apple 빌드 아이콘 포함·원본 일치','Xcode · App Store Connect 아이콘',['listingAppleIcon','listingAppleIconDesign'],'정확한 제출 빌드의 아이콘·appearance·설치 표시가 제출 원본과 일치함',{kind:'빌드·콘솔 확인'}),
  evidence('LIST-AND-AI-001','android','Google Play 스크린샷·소개와 실제 기능','Metadata · Preview assets',['listingGoogleMetadata','listingGoogleAssets'],'스크린샷·문구가 현재 앱의 핵심 기능·실제 화면과 일치함'),
  evidence('LIST-AND-AI-002','android','Google Play 소재 권리·오인 문구','Metadata · Icon design',['listingGoogleMetadata','listingGoogleIcon'],'랭킹·가격·Google 프로그램 암시·타인 소재·사용자 개인정보를 검토함'),
  evidence('LIST-AND-AI-003','android','Google Play 일반 관람·지역화·접근성','Metadata · Preview assets',['listingGoogleMetadata','listingGoogleAssets'],'이미지·문구의 일반 관람 적합성, 지역화 및 읽기 쉬운 레이아웃을 확인함'),
  evidence('LIST-AND-AI-004','android','Google Play 영상·공개 링크 확인','Preview assets · User Data',['listingGoogleAssets','listingGooglePrivacy'],'선택한 영상은 광고 없음·공개/미등록·연령제한 없음·임베드 허용, 지원·방침 링크는 공개 접근 가능함')
];

const DEVICE_KEYS=['iphone','ipad','androidPhone','androidTablet7','androidTablet10'];
const SETTING_KEYS=[...DEVICE_KEYS,'iosIconDelivery','iosCategory','iosSecondaryCategory','copyright','androidAppType','androidCategory','androidTags','developerName','contactEmail','contactPhone','website','contentRightsNotes','reviewNotes'];
const IOS_KEYS=['name','subtitle','promotionalText','description','keywords','whatsNew','supportUrl','marketingUrl','privacyUrl'];
const ANDROID_KEYS=['name','shortDescription','fullDescription','privacyUrl','videoUrl'];
const ASSET_KEYS=['id','platform','slot','name','sha256','bytes','format','mime','width','height','bitDepth','channels','hasAlpha','colorModel','animated','valid','errors','decoded','inspectorVersion','alt','sourceScreen','sourceBuild','sourceDevice','notes'];
const SLOTS={ios:['icon','iphone-medium','iphone-large','iphone-faceid-large','ipad13','creative-header'],android:['icon','feature','phone','tablet7','tablet10']};
const isPlain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const isLocale=s=>typeof s==='string'&&/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(s)&&s.length<=40;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const count=s=>[...s].length;
const utf8=s=>new TextEncoder().encode(s).length;
const text=(v)=>typeof v==='string'?v:'';
const trim=v=>text(v).trim();
const clone=v=>JSON.parse(JSON.stringify(v));

export function createStoreListing(profile={}) {
  if(profile.storeListing!==undefined&&profile.storeListing!==null) {validateStoreListing(profile.storeListing);return clone(profile.storeListing);}
  const m=isPlain(profile.metadata)?profile.metadata:{};
  const locale=isLocale(m.locale)?m.locale:'ko-KR';
  const settings={iphone:'yes',ipad:'unknown',androidPhone:'yes',androidTablet7:'unknown',androidTablet10:'unknown',iosIconDelivery:'unknown',iosCategory:'',iosSecondaryCategory:'',copyright:'',androidAppType:'unknown',androidCategory:'',androidTags:'',developerName:'',contactEmail:'',contactPhone:'',website:'',contentRightsNotes:'',reviewNotes:''};
  const i=Object.fromEntries(IOS_KEYS.map(k=>[k,''])),a=Object.fromEntries(ANDROID_KEYS.map(k=>[k,'']));
  i.name=a.name=text(m.title);i.description=text(m.description);a.fullDescription=text(m.description);
  i.supportUrl=text(m.supportUrl);i.privacyUrl=a.privacyUrl=text(m.privacyUrl);
  return {schemaVersion:1,primaryLocale:locale,activeLocale:locale,settings,localizations:[{locale,ios:i,android:a,assets:[]}]};
}

/** Validate structure and bounded input, not policy conformity. Extra UI fields are ignored by snapshots. */
export function validateStoreListing(listing) {
  if(!isPlain(listing)||listing.schemaVersion!==1)throw new Error('출시 자료 schemaVersion은 1이어야 합니다.');
  let nodes=0;
  function safe(v,depth=0) {
    if(++nodes>35000||depth>8)throw new Error('출시 자료 구조가 너무 큽니다.');
    if(typeof v==='number'&&!Number.isFinite(v))throw new Error('출시 자료에 유효하지 않은 숫자가 있습니다.');
    if(typeof v==='string'&&v.length>4*1024*1024)throw new Error('출시 자료 필드가 너무 큽니다.');
    if(v!==null&&typeof v==='object') {
      if(!Array.isArray(v)&&!isPlain(v))throw new Error('출시 자료에는 일반 JSON 객체만 사용할 수 있습니다.');
      for(const k of Object.keys(v)) {if(['__proto__','prototype','constructor'].includes(k))throw new Error('출시 자료에 허용하지 않는 키가 있습니다.');safe(v[k],depth+1);}
    } else if(!['string','number','boolean','undefined'].includes(typeof v)&&v!==null)throw new Error('출시 자료에 JSON이 아닌 값이 있습니다.');
  }
  safe(listing);
  if(!isLocale(listing.primaryLocale))throw new Error('기본 언어는 ko-KR 같은 언어 코드여야 합니다.');
  if(listing.activeLocale!==undefined&&!isLocale(listing.activeLocale))throw new Error('선택 언어 코드가 잘못되었습니다.');
  if(!isPlain(listing.settings))throw new Error('출시 자료 settings가 필요합니다.');
  for(const k of SETTING_KEYS) if(own(listing.settings,k)&&(typeof listing.settings[k]!=='string'||listing.settings[k].length>20000))throw new Error(`설정 ${k}는 제한된 길이의 문자열이어야 합니다.`);
  for(const k of DEVICE_KEYS)if(own(listing.settings,k)&&!['yes','no','unknown'].includes(listing.settings[k]))throw new Error(`${k} 지원 여부가 잘못되었습니다.`);
  if(own(listing.settings,'iosIconDelivery')&&!['unknown','asset-catalog','icon-composer'].includes(listing.settings.iosIconDelivery))throw new Error('Apple 아이콘 제공 방식이 잘못되었습니다.');
  if(own(listing.settings,'androidAppType')&&!['unknown','app','game'].includes(listing.settings.androidAppType))throw new Error('Google Play 앱 유형이 잘못되었습니다.');
  if(!Array.isArray(listing.localizations)||listing.localizations.length<1||listing.localizations.length>100)throw new Error('지역화 목록은 1~100개의 배열이어야 합니다.');
  const locales=new Set(),ids=new Set();let assetCount=0;
  for(const l of listing.localizations) {
    if(!isPlain(l)||!isLocale(l.locale))throw new Error('지역화 언어 코드가 잘못되었습니다.');
    const key=l.locale.toLowerCase();if(locales.has(key))throw new Error(`지역화 ${l.locale}가 중복됩니다.`);locales.add(key);
    for(const [platform,keys]of [['ios',IOS_KEYS],['android',ANDROID_KEYS]]) {
      if(!isPlain(l[platform]))throw new Error(`${l.locale} ${platform} 자료 객체가 필요합니다.`);
      for(const k of keys)if(own(l[platform],k)&&(typeof l[platform][k]!=='string'||l[platform][k].length>20000))throw new Error(`${l.locale} ${platform}.${k}는 문자열이어야 합니다.`);
    }
    if(!Array.isArray(l.assets)||l.assets.length>120||(assetCount+=l.assets.length)>1000)throw new Error('이미지 목록이 없거나 지원하는 자료 수를 넘었습니다.');
    for(const a of l.assets) {
      if(!isPlain(a))throw new Error('이미지 측정값은 객체여야 합니다.');
      if(typeof a.id!=='string'||!a.id||a.id.length>150||ids.has(a.id))throw new Error('이미지 ID가 없거나 중복됩니다.');ids.add(a.id);
      if(!SLOTS[a.platform]?.includes(a.slot))throw new Error(`지원하지 않는 이미지 슬롯: ${String(a.platform)}/${String(a.slot)}`);
      for(const k of ['name','sha256','mime','colorModel','inspectorVersion','inspectedAt','alt','sourceScreen','sourceBuild','sourceDevice','notes'])if(own(a,k)&&(typeof a[k]!=='string'||a[k].length>(k==='notes'?20000:2000)))throw new Error(`이미지 ${k}가 잘못되었습니다.`);
      for(const k of ['bytes','width','height','bitDepth','channels'])if(own(a,k)&&a[k]!==null&&(!Number.isSafeInteger(a[k])||a[k]<0))throw new Error(`이미지 ${k}는 음수가 아닌 정수 또는 미확인 null이어야 합니다.`);
      if(own(a,'format')&&!['png','jpeg','unknown'].includes(a.format))throw new Error('이미지 형식이 잘못되었습니다.');
      for(const k of ['valid','hasAlpha','animated','decoded'])if(own(a,k)&&a[k]!==null&&typeof a[k]!=='boolean')throw new Error(`이미지 ${k}는 true/false/null이어야 합니다.`);
      if(own(a,'errors')&&(!Array.isArray(a.errors)||a.errors.length>100||a.errors.some(x=>typeof x!=='string'||x.length>2000)))throw new Error('이미지 errors가 잘못되었습니다.');
    }
  }
  return listing;
}

function pick(obj,keys) {const out={};for(const key of keys)if(own(obj,key)&&obj[key]!==undefined)out[key]=clone(obj[key]);return out;}
/** Stable, exportable content binding; it includes image ordering but no previews or view state. */
export function listingSnapshot(profile={}) {
  if(profile.storeListing===undefined||profile.storeListing===null)return null;
  const l=validateStoreListing(profile.storeListing);
  const target={submission:text(profile.submission),formFactor:text(profile.formFactor),region:text(profile.region),platforms:[...new Set((Array.isArray(profile.platforms)?profile.platforms:[]).filter(x=>typeof x==='string'))].sort()};
  return {schemaVersion:1,target,primaryLocale:l.primaryLocale,settings:pick(l.settings,SETTING_KEYS),localizations:[...l.localizations].sort((a,b)=>a.locale<b.locale?-1:a.locale>b.locale?1:0).map(v=>({locale:v.locale,ios:pick(v.ios,IOS_KEYS),android:pick(v.android,ANDROID_KEYS),assets:v.assets.map(a=>pick(a,ASSET_KEYS))}))};
}
export function listingBinding(profile={}) {return JSON.stringify(listingSnapshot(profile));}

const inputMethod='입력값 검사',imageMethod='이미지 파일 검사';
const result=(status,detail,method=inputMethod)=>({status,detail,method});
const pass=(s,m)=>result('pass',s,m),fail=(s,m)=>result('fail',s,m),pending=(s,m)=>result('review',s,m),na=s=>result('na',s,'적용 조건');
function combine(items,empty='검사할 선택형 자료가 없습니다.') {
  if(!items.length)return na(empty);
  const status=items.some(x=>x.status==='fail')?'fail':items.some(x=>x.status==='review')?'review':items.some(x=>x.status==='pass')?'pass':'na';
  return result(status,items.map(x=>x.detail).join(' · '),items.some(x=>x.method===imageMethod)?imageMethod:status==='na'?'적용 조건':inputMethod);
}
function localized(listing,fn){return combine(listing.localizations.map(l=>{const r=fn(l);return {...r,detail:`[${l.locale}] ${r.detail}`};}),'지역화 자료가 없습니다.');}
function lengthCheck(value,label,max,{required=true,min=1}={}) {
  const s=text(value),n=count(s);
  if(!s.trim())return required?pending(`${label} 누락`):na(`${label} 선택 항목 미입력`);
  if(n<min||n>max)return fail(`${label} ${n}자; 허용 ${min}~${max}자`);
  if(n!==s.length)return pending(`${label} Unicode 코드 포인트 ${n}자 / UTF-16 ${s.length}단위; 복합 문자 계수는 스토어 콘솔 확인 필요`);
  return pass(`${label} ${n}/${max}자 (Unicode 코드 포인트)`);
}
function urlCheck(value,label,{required=true,noPdf=false}={}) {
  const s=trim(value);if(!s)return required?pending(`${label} 누락`):na(`${label} 선택 항목 미입력`);
  if(/[\u0000-\u001f\u007f]/.test(s))return fail(`${label}에 줄바꿈·제어 문자가 있습니다.`);
  let u;try{u=new URL(s);}catch{return fail(`${label} 완전한 URL 형식이 아닙니다.`);}
  if(!['https:','http:'].includes(u.protocol)||!u.hostname||u.username||u.password)return fail(`${label} http(s) URL만 사용하며 자격증명을 포함할 수 없습니다.`);
  if(noPdf&&/\.pdf$/i.test(u.pathname))return fail(`${label}는 PDF가 아닌 공개 웹페이지여야 합니다.`);
  if(u.protocol!=='https:')return pending(`${label} HTTP 주소: HTTPS 권장 및 공개 접근 확인 필요`);
  if(/(^|\.)localhost$|\.local$|(^|\.)(example\.com|example\.org|example\.net)$|\.invalid$|\.test$/i.test(u.hostname)||/^127\.|^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(u.hostname))return pending(`${label}는 로컬·예시 주소입니다. 실제 공개 주소 확인 필요`);
  return pass(`${label} URL 형식 확인; 도달성·내용·지역 제한 미확인`);
}
const assets=(l,p,slots)=>l.assets.filter(a=>a.platform===p&&slots.includes(a.slot));
const selectedAndroidAssets=(l,s,slots)=>assets(l,'android',slots).filter(a=>s[{phone:'androidPhone',tablet7:'androidTablet7',tablet10:'androidTablet10'}[a.slot]]!=='no');
function baseImage(a) {
  const label=a.name||a.id;
  if(a.valid===false)return fail(`${label}: 파일 구조 오류 ${Array.isArray(a.errors)?a.errors.slice(0,2).join(', '):''}`,imageMethod);
  if(a.decoded===false)return fail(`${label}: 실제 이미지 디코딩 실패`,imageMethod);
  if(a.valid!==true||a.decoded!==true||!/^[a-f0-9]{64}$/i.test(a.sha256||'')||!a.inspectorVersion||!Number.isSafeInteger(a.bytes)||a.bytes<1||!Number.isSafeInteger(a.width)||a.width<1||!Number.isSafeInteger(a.height)||a.height<1)return pending(`${label}: 파일 SHA-256·구조·브라우저 디코딩 측정 근거가 부족합니다.`,imageMethod);
  if(Array.isArray(a.errors)&&a.errors.length)return fail(`${label}: 검사 오류가 남아 있습니다.`,imageMethod);
  if(a.animated===true)return fail(`${label}: 정적 이미지 슬롯에 애니메이션 파일이 있습니다.`,imageMethod);
  if(!['png','jpeg'].includes(a.format)||!Number.isSafeInteger(a.bitDepth)||a.bitDepth<1||!Number.isSafeInteger(a.channels)||a.channels<1||typeof a.hasAlpha!=='boolean'||typeof a.animated!=='boolean'||!a.colorModel||a.colorModel==='unknown')return pending(`${label}: 이미지 형식·색상·채널 측정값이 미확인입니다.`,imageMethod);
  return null;
}
function imageCheck(a,{sizes,format,noAlpha=false,rgb24=false,maxBytes,min,max,ratio}={}) {
  const base=baseImage(a);if(base)return base;
  const label=a.name||a.id,problems=[];
  if(format&&a.format!==format)problems.push(`${format.toUpperCase()} 필요`);
  if(sizes&&!sizes.some(([w,h])=>a.width===w&&a.height===h))problems.push(`크기 ${a.width}×${a.height} 불일치`);
  if(noAlpha&&a.hasAlpha===true)problems.push('alpha 채널/투명도 정보 불가');
  if(noAlpha&&a.hasAlpha!==true&&a.hasAlpha!==false)return pending(`${label}: alpha 채널 검사 정보 부족`,imageMethod);
  if(rgb24&&a.format==='png'&&(a.bitDepth!==8||a.channels!==3||a.colorModel!=='rgb'))problems.push('RGB 24-bit PNG(8비트×3채널) 필요');
  if(maxBytes&&a.bytes>maxBytes)problems.push(`파일 ${a.bytes}bytes; 한도 ${maxBytes}bytes 초과`);
  if(min&&(a.width<min||a.height<min))problems.push(`각 변 최소 ${min}px`);
  if(max&&(a.width>max||a.height>max))problems.push(`각 변 최대 ${max}px`);
  if(ratio&&Math.max(a.width,a.height)>Math.min(a.width,a.height)*ratio)problems.push(`장단비 최대 ${ratio}`);
  if(problems.length)return fail(`${label}: ${problems.join(', ')}`,imageMethod);
  return pass(`${label}: ${a.width}×${a.height} ${a.format.toUpperCase()}, ${a.bytes}bytes; 업로드 이미지 측정값 범위`,imageMethod);
}
const orientations=s=>s.flatMap(([w,h])=>[[w,h],[h,w]]);
const APPLE_SIZES={
  'iphone-medium':orientations([[1179,2556],[1206,2622]]),
  'iphone-large':orientations([[1260,2736],[1290,2796],[1320,2868]]),
  'iphone-faceid-large':orientations([[1284,2778],[1242,2688]]),
  ipad13:orientations([[2064,2752],[2048,2732]])
};
function appleScreens(l,slot,required) {
  const aa=assets(l,'ios',[slot]);
  if(!aa.length)return required===true?pending(`${slot}: 최소 1장 필요`,imageMethod):required==='unknown'?pending(`${slot}: 기기 지원 여부 확인 필요`):na(`${slot}: 선택형 또는 미지원 기기 자료 없음`);
  const checks=[];if(aa.length>10)checks.push(fail(`${slot}: ${aa.length}장; 최대 10장`,imageMethod));
  for(const a of aa)checks.push(imageCheck(a,{sizes:APPLE_SIZES[slot],noAlpha:true}));
  if(required==='unknown')checks.push(pending(`${slot}: 제공했으나 해당 기기 지원 여부 미확인`));
  if(required==='disabled')checks.push(pending(`${slot}: 지원 안 함으로 선택한 기기의 자료입니다.`));
  return combine(checks);
}
const BYTE_1MB=1024*1024;
function candidateCheck(l,platform) {
  const values=Object.values(l[platform]).filter(v=>typeof v==='string').join('\n');
  const candidates=[];
  if(/\b(?:TODO|FIXME|lorem\s+ipsum|coming\s+soon)\b|출시\s*예정|임시\s*문구/i.test(values))candidates.push('임시·미제공 기능 문구');
  if(/#\s*1|\b(?:best|million\s+downloads|editor[’']?s\s+choice)\b|(?:국내|세계|업계)?\s*1\s*위|최고|다운로드\s*1?0?0?만/i.test(values))candidates.push('랭킹·과장·추천 표현');
  if(platform==='android'&&/\b(?:download\s+now|install\s+now|play\s+now|try\s+now|sale|discount)\b|지금\s*(?:설치|다운로드)|할인/i.test(values))candidates.push('CTA·가격·프로모션 표현');
  if(/<\/?(?:html|body|div|script|p|br|a|b|strong)(?:\s|>|\/)/i.test(values))candidates.push('HTML 형태 문구');
  return candidates.length?pending(`자동 문자열 후보: ${[...new Set(candidates)].join(', ')}. 문맥 확인 필요; AI 검수 결과가 아닙니다.`):pass('자동 문자열 후보 없음. 의미·권리·허위성·이미지 내 텍스트는 검사하지 않았습니다.');
}

export function evaluateListingRule(rule,profile={}) {
  if(rule.type!=='storeListing')return pending('현재 제출 자료와 일치하는 AI·실행·검토 증거가 필요합니다.','증거 필요');
  if(Array.isArray(profile.platforms)&&!rule.platforms.some(p=>profile.platforms.includes(p)))return na('선택하지 않은 스토어입니다.');
  if(profile.formFactor&&profile.formFactor!=='mobile')return pending('이 자료 검사는 iPhone/iPad·Android 휴대기기 범위입니다. 선택한 다른 폼팩터의 공식 자료 규격 확인 필요','적용 조건');
  if(!profile.storeListing)return pending('스토어 제출 자료 입력이 필요합니다.');
  let l;try{l=validateStoreListing(profile.storeListing);}catch(e){return fail(`출시 자료 구조 오류: ${e.message}`);}
  if(!l.localizations.length)return pending('지역화 자료가 없습니다.');
  const s=l.settings,check=rule.listingCheck;
  if(check==='locales')return l.localizations.some(x=>x.locale.toLowerCase()===l.primaryLocale.toLowerCase())?pass(`기본 ${l.primaryLocale}, ${l.localizations.length}개 지역화; 언어별 저장 구조 확인`):pending(`기본 언어 ${l.primaryLocale}의 자료가 없습니다.`);
  if(check==='ios-name')return localized(l,x=>lengthCheck(x.ios.name,'이름',30,{min:2}));
  if(check==='ios-subtitle')return localized(l,x=>lengthCheck(x.ios.subtitle,'부제',30,{required:false}));
  if(check==='ios-promotionalText')return localized(l,x=>lengthCheck(x.ios.promotionalText,'홍보 문구',170,{required:false}));
  if(check==='ios-description')return localized(l,x=>{const r=lengthCheck(x.ios.description,'설명',4000);if(r.status==='pass'&&/<\/?[a-z][^>]*>/i.test(x.ios.description))return pending('설명에 HTML 형태가 있습니다. 일반 텍스트로 입력했는지 확인하세요.');return r;});
  if(check==='ios-keywords')return localized(l,x=>{const value=text(x.ios.keywords),r=lengthCheck(value,'키워드',100);if(r.status==='fail'||!trim(value))return r;const bytes=utf8(value);return bytes>100?pending(`키워드 ${count(value)}자 / UTF-8 ${bytes}bytes: 공식 reference 100bytes와 안내 100characters가 달라 콘솔 확인 필요`):r.status==='review'?r:pass(`키워드 ${count(value)}자 / UTF-8 ${bytes}bytes (두 한도 이내)`);});
  if(check==='ios-whatsNew') {
    if(profile.submission==='new')return na('첫 버전에는 업데이트 내용을 요구하지 않습니다.');
    if(!['update','existing'].includes(profile.submission))return pending('신규/후속 버전 여부를 먼저 확인하세요.');
    return localized(l,x=>lengthCheck(x.ios.whatsNew,'업데이트 내용',4000));
  }
  if(check==='ios-urls')return localized(l,x=>combine([urlCheck(x.ios.supportUrl,'지원 URL'),urlCheck(x.ios.privacyUrl,'개인정보 URL'),urlCheck(x.ios.marketingUrl,'마케팅 URL',{required:false})]));
  if(check==='ios-details') {
    const r=[];r.push(trim(s.iosCategory)?pass(`기본 카테고리: ${s.iosCategory}; 내용 적합성은 별도 검토`):pending('기본 카테고리 누락'));
    if(trim(s.iosCategory)&&trim(s.iosSecondaryCategory)===trim(s.iosCategory))r.push(pending('기본·보조 카테고리가 같습니다. 콘솔 선택 확인 필요'));
    r.push(!trim(s.copyright)?pending('저작권 연도·보유자 누락'):/(?:19|20)\d{2}/.test(s.copyright)&&s.copyright.replace(/(?:19|20)\d{2}|[\s©()\-–—]/g,'').length>0?pass('저작권 연도·보유자 형식 입력됨; 실제 권리 미확인'):pending('저작권에 권리 취득 연도와 보유자를 함께 입력하세요.'));
    return combine(r);
  }
  if(check==='ios-devices') {
    if(s.iphone==='no'&&s.ipad==='no')return fail('iOS를 선택했지만 iPhone·iPad 모두 미지원으로 설정되었습니다.');
    return [s.iphone,s.ipad].every(v=>['yes','no'].includes(v))?pass(`iPhone ${s.iphone}, iPad ${s.ipad}; 선언값 범위`):pending('iPhone·iPad 지원 여부에 미확인 값이 있습니다.');
  }
  if(check==='ios-icon')return localized(l,x=>{
    const aa=assets(x,'ios',['icon']),r=[];
    if(aa.length>1)r.push(fail(`아이콘 원본 ${aa.length}개; 이 슬롯에는 대표 원본 1개만 넣으세요.`,imageMethod));
    if(!aa.length) {
      return na('Apple 아이콘 원본은 선택형 사전검사 자료입니다. 실제 아이콘은 LIST-IOS-BUILD-001에서 빌드 증거로 확인합니다.');
    }
    for(const a of aa)r.push(imageCheck(a,{sizes:[[1024,1024]],format:'png'}));
    if(!['asset-catalog','icon-composer'].includes(s.iosIconDelivery))r.push(pending('Xcode asset catalog / Icon Composer 제공 방식 미확인'));
    const out=combine(r);out.detail+=' · 원본 규격만 확인하며 alpha를 일괄 금지하지 않습니다. 실제 appearance·빌드 포함은 LIST-IOS-BUILD-001 대상';return out;
  });
  if(check==='ios-phone-medium')return localized(l,x=>appleScreens(x,'iphone-medium',s.iphone==='yes'?true:s.iphone==='no'?'disabled':'unknown'));
  if(check==='ios-phone-other')return localized(l,x=>combine(['iphone-large','iphone-faceid-large'].map(slot=>appleScreens(x,slot,s.iphone==='no'?'disabled':false))));
  if(check==='ios-ipad')return localized(l,x=>appleScreens(x,'ipad13',s.ipad==='yes'?true:s.ipad==='no'?'disabled':'unknown'));
  if(check==='ios-creative')return localized(l,x=>{const aa=assets(x,'ios',['creative-header']);return combine([...(aa.length>1?[fail('제품 페이지 헤더는 이 슬롯에 1개만 넣으세요.',imageMethod)]:[]),...aa.map(a=>imageCheck(a,{sizes:[[3840,1646]],format:'png',noAlpha:true}))],'선택형 제품 페이지 헤더 미제공. 출시 필수 항목이 아닙니다.');});
  if(check==='ios-copy-candidates')return localized(l,x=>candidateCheck(x,'ios'));
  if(check==='android-name')return localized(l,x=>lengthCheck(x.android.name,'이름',30));
  if(check==='android-shortDescription')return localized(l,x=>lengthCheck(x.android.shortDescription,'짧은 설명',80));
  if(check==='android-fullDescription')return localized(l,x=>lengthCheck(x.android.fullDescription,'전체 설명',4000));
  if(check==='android-contact')return combine([
    !trim(s.contactEmail)?pending('지원 이메일 누락'):/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.contactEmail)&&!/[<>\r\n]/.test(s.contactEmail)?pass('지원 이메일 형식 확인; 실제 수신 여부 미확인'):fail('지원 이메일 형식이 잘못되었습니다.'),
    urlCheck(s.website,'지원 웹사이트',{required:false})
  ]);
  if(check==='android-privacy')return localized(l,x=>urlCheck(x.android.privacyUrl,'개인정보처리방침 URL',{noPdf:true}));
  if(check==='android-details') {
    const tags=text(s.androidTags).split(',').map(x=>x.trim()).filter(Boolean),r=[];
    r.push(['app','game'].includes(s.androidAppType)?pass(`유형 ${s.androidAppType}`):pending('앱/게임 유형 미확인'));
    r.push(trim(s.androidCategory)?pass(`카테고리 ${s.androidCategory}; 내용 적합성은 별도 검토`):pending('카테고리 누락'));
    r.push(tags.length>5?fail(`태그 ${tags.length}개; 최대 5개`):pass(`선택 태그 ${tags.length}/5개`));
    if(new Set(tags.map(x=>x.toLowerCase())).size!==tags.length)r.push(pending('중복 태그가 있습니다. 실제 콘솔의 관련 태그를 선택하세요.'));
    return combine(r);
  }
  if(check==='android-icon')return localized(l,x=>{
    const aa=assets(x,'android',['icon']);if(!aa.length)return pending('필수 Google Play 아이콘 누락',imageMethod);
    const r=aa.length>1?[fail(`아이콘 ${aa.length}개; 지역화별 대표 아이콘은 1개`,imageMethod)]:[];
    for(const a of aa){let c=imageCheck(a,{sizes:[[512,512]],format:'png',maxBytes:BYTE_1MB});if(c.status==='pass'&&(a.bitDepth!==8||a.channels!==4||a.colorModel!=='rgba'||a.hasAlpha!==true))c=fail(`${a.name||a.id}: PNG RGBA32(8비트×4채널) 필요; 투명 픽셀 존재는 요구하지 않음`,imageMethod);r.push(c);}return combine(r);
  });
  if(check==='android-feature')return localized(l,x=>{const aa=assets(x,'android',['feature']);if(!aa.length)return pending('필수 그래픽 이미지 누락',imageMethod);return combine([...(aa.length>1?[fail('그래픽 이미지는 지역화별 1개만 제공하세요.',imageMethod)]:[]),...aa.map(a=>imageCheck(a,{sizes:[[1024,500]],noAlpha:true,rgb24:true}))]);});
  if(check==='android-count')return localized(l,x=>{
    const aa=selectedAndroidAssets(x,s,['phone','tablet7','tablet10']),r=[];
    r.push(aa.length>=2?pass(`전화·태블릿 스크린샷 합계 ${aa.length}장; 기본 게시 최소 2장`):pending(`전화·태블릿 스크린샷 ${aa.length}장; 합계 최소 2장 필요`,imageMethod));
    for(const slot of ['phone','tablet7','tablet10']){const n=aa.filter(a=>a.slot===slot).length;if(n>8)r.push(fail(`${slot}: ${n}장; 그룹별 최대 8장`,imageMethod));}
    if(s.androidPhone==='yes'&&aa.length>=2&&aa.filter(a=>a.slot==='phone').length<2)r.push(pending('전체 합계 2장 기준은 충족했지만 앱 설정 문서는 전화 스크린샷 2~8장을 안내합니다. 전화 지원 앱은 콘솔에서 실제 필수 슬롯을 확인하세요.',imageMethod));
    if(s.androidPhone==='no'&&s.androidTablet7==='no'&&s.androidTablet10==='no')r.push(fail('Android를 선택했지만 모든 휴대기기 그룹이 미지원으로 설정되었습니다.'));
    return combine(r);
  });
  if(check==='android-phone')return localized(l,x=>combine(selectedAndroidAssets(x,s,['phone']).map(a=>imageCheck(a,{noAlpha:true,rgb24:true,min:320,max:3840,ratio:2.3,maxBytes:8*BYTE_1MB})),'전화 스크린샷 미제공. 전체 기기 합계는 별도 수량 TC에서 확인합니다.'));
  if(check==='android-tablets')return localized(l,x=>combine(selectedAndroidAssets(x,s,['tablet7','tablet10']).map(a=>{
    const r=imageCheck(a,{noAlpha:true,rgb24:true,min:320,max:7680,ratio:2.3,maxBytes:8*BYTE_1MB});
    return r.status==='pass'&&Math.max(a.width,a.height)>3840?pending(`${a.name||a.id}: 대화면 안내(최대7680)와 일반 요건(최대3840)이 달라 콘솔 확인 필요`,imageMethod):r;
  })));
  if(check==='android-video')return localized(l,x=>{
    const v=trim(x.android.videoUrl);if(!v)return na('선택형 미리보기 영상 미제공');
    let u;try{u=new URL(v);}catch{return fail('미리보기 영상 URL이 잘못되었습니다.');}
    if(u.protocol!=='https:'||u.username||u.password)return fail('미리보기 영상은 자격증명 없는 HTTPS YouTube URL이어야 합니다.');
    const yt=['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname),short=['youtu.be','www.youtu.be'].includes(u.hostname);
    const id=yt&&u.pathname==='/watch'?u.searchParams.get('v'):short?u.pathname.slice(1):null;
    if(!id||!/^[a-zA-Z0-9_-]{11}$/.test(id))return fail('재생목록·채널 대신 단일 YouTube 영상 URL을 입력하세요.');
    if(u.hash||[...u.searchParams.keys()].some(k=>!(yt&&k==='v'))||[...u.searchParams.keys()].filter(k=>k==='v').length>1)return fail('영상 URL의 시간·추적·재생목록 등 추가 매개변수를 제거하세요.');
    return pass('단일 YouTube 영상 URL 형식 확인. 광고 OFF·공개/미등록·연령제한·임베드 설정은 LIST-AND-AI-004에서 확인합니다.');
  });
  if(check==='android-recommendations')return localized(l,x=>{
    const aa=selectedAndroidAssets(x,s,['phone','tablet7','tablet10']),required=s.androidAppType==='app'?4:s.androidAppType==='game'?3:null;
    if(required===null)return pending('추천 노출 안내를 위해 앱/게임 유형을 선택하세요. (출시 필수와 별개)');
    const good=aa.filter(a=>a.valid===true&&a.decoded===true&&((a.width>=1080&&a.height>=1920&&a.width*16===a.height*9)||(a.width>=1920&&a.height>=1080&&a.width*9===a.height*16)));
    const r=[good.length>=required?pass(`추천 노출 해상도·비율 ${good.length}장 / 권장 ${required}장`):pending(`추천 노출용 1080×1920/1920×1080 이상 9:16/16:9 화면 ${good.length}/${required}장. 기본 게시 요건과 별개`)]
    for(const slot of ['tablet7','tablet10']){const n=aa.filter(a=>a.slot===slot).length;if(n>0&&n<4)r.push(pending(`${slot}: ${n}장, 대화면 경험 안내는 4장 이상 권장`));}
    const shortPhone=aa.filter(a=>a.slot==='phone').length;if(shortPhone<2&&s.androidPhone==='yes')r.push(pending(`전화 전용 설정 안내는 2~8장; 현재 ${shortPhone}장. 게시 최소 합계와 구분`));
    const missing=x.assets.filter(a=>a.platform==='android'&&a.slot!=='icon'&&!trim(a.alt)).length;
    const long=x.assets.filter(a=>a.platform==='android'&&count(text(a.alt))>140).length;
    if(missing)r.push(pending(`이미지 ${missing}개 대체텍스트 미입력 (권장)`));if(long)r.push(pending(`대체텍스트 ${long}개가 권장 140자를 초과`));return combine(r);
  });
  if(check==='android-copy-candidates')return localized(l,x=>candidateCheck(x,'android'));
  return pending(`지원하지 않는 제출 자료 검사: ${String(check)}`);
}
