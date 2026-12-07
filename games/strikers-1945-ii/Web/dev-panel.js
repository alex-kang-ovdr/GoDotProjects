import { DevTools } from './devtools.js';

const $=id=>document.getElementById(id);
const ACTIVE_MODES=['playing','paused','clear'];
const CHECKS=[
  ['godMode','god',true],['unlimitedBombs','unlimitedBombs',true],
  ['infiniteGauge','infiniteGauge',true],['powerLock','powerLock',true],
  ['freezeSpawns','freezeSpawns',true],['freezeEnemies','freezeEnemies',true],
  ['freezeBullets','freezeBullets',true],['hitboxMode','hitbox',false],['crtMode','crt',false],
];

export function mountDevPanel({game,beforeAction=()=>{},afterAction=()=>{},readMetrics=()=>({}),resetMetrics=()=>{}}){
  const dev=new DevTools(game);
  let selectedTab='control',lastStatus='테스트 준비';
  const time=value=>`${Math.floor(value/60)}:${String(Math.floor(value%60)).padStart(2,'0')}`;
  const formatMs=value=>Number.isFinite(value)?value.toFixed(2)+' ms':'—';
  const put=(id,text)=>{if($(id))$(id).textContent=String(text);};
  const active=()=>ACTIVE_MODES.includes(game.mode);
  function note(text,ok=true){lastStatus=text;put('devStatus',text);$('devStatus').dataset.status=ok?'ok':'error';}

  function syncForms({session=false,resources=true}={}){
    for(const[id,key]of CHECKS)$(id).checked=Boolean(game.settings[key]);
    $('speedSelect').value=String(game.settings.speed);
    if(resources){
      $('resourceLives').value=game.player.lives;$('resourceBombs').value=game.player.bombs;
      $('resourcePower').value=game.player.power;$('resourceGauge').value=Number(game.player.gauge.toFixed(2));
    }
    if(session){$('devPlane').value=game.selected;$('devDifficulty').value=game.difficulty;$('stageSelect').value=String(game.stageId??game.stageIndex);$('seedInput').value=game.initialSeed;}
    if(game.boss){$('bossHP').value=Math.max(1,Math.round(game.boss.hp/game.boss.maxHp*100));$('bossPhaseSelect').value=String(game.boss.phase);}
    put('bossHPValue',$('bossHP').value+'%');
  }
  function selectTab(name){
    selectedTab=name;
    document.querySelectorAll('[data-dev-tab]').forEach(button=>{
      const chosen=button.dataset.devTab===name;button.setAttribute('aria-selected',String(chosen));button.classList.toggle('active',chosen);button.tabIndex=chosen?0:-1;
    });
    document.querySelectorAll('[data-dev-page]').forEach(page=>{page.hidden=page.dataset.devPage!==name;});
    refresh();
  }
  function toggle(force){
    const visible=force??$('devPanel').hidden;
    $('devPanel').hidden=!visible;$('devBtn').setAttribute('aria-expanded',String(visible));$('devBtn').querySelector('span').textContent=visible?'−':'+';
    document.body.classList.toggle('dev-open',visible);
    if(visible){syncForms({session:true});refresh();}
    afterAction('panelToggle',{ok:true},dev);
  }
  function run(action,payload={}){
    const focused=document.activeElement;
    beforeAction(action);
    const result=dev.dispatch(action,payload);
    note(result.message,result.ok);
    if(result.ok){
      syncForms({session:['startPractice','warpStage','checkpointLoad'].includes(action)});
      afterAction(action,result,dev);
    }
    refresh();
    if(focused instanceof HTMLElement&&$('devPanel').contains(focused)&&!focused.hasAttribute('disabled'))focused.focus({preventScroll:true});
    return result;
  }
  function bind(id,action,payload=()=>({})){$(id).addEventListener('click',()=>run(action,payload()));}

  $('devBtn').addEventListener('click',()=>toggle());
  document.querySelectorAll('[data-dev-tab]').forEach(button=>{
    button.addEventListener('click',()=>selectTab(button.dataset.devTab));
    button.addEventListener('keydown',event=>{
      const tabs=['control','spawn','inspect'],index=tabs.indexOf(selectedTab);
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();
      const next=event.key==='Home'?0:event.key==='End'?2:(index+(event.key==='ArrowRight'?1:2))%3;
      selectTab(tabs[next]);document.querySelector(`[data-dev-tab="${tabs[next]}"]`).focus();
    });
  });
  for(const[id,key,cheat]of CHECKS)$(id).addEventListener('change',()=>{
    const value=$(id).checked;if(value===game.settings[key])return;
    game.settings[key]=value;
    if(cheat&&value&&active())game.setPractice();
    game.applyLocks();
    dev.history.push({action:'setting',payload:{[key]:value},frame:game.frame});if(dev.history.length>40)dev.history.shift();
    note($(id).closest('label').textContent.trim()+' '+(value?'ON':'OFF'));
    refresh();
  });
  $('speedSelect').addEventListener('change',()=>{
    const speed=Number($('speedSelect').value);
    if(![.25,.5,1,1.5,2].includes(speed)||game.settings.speed===speed)return;
    game.settings.speed=speed;if(speed!==1&&active())game.setPractice();note('속도 '+speed+'×');refresh();
  });
  $('bossHP').addEventListener('input',()=>put('bossHPValue',$('bossHP').value+'%'));
  bind('devPauseBtn','togglePause');bind('stepBtn','step',()=>({frames:1}));bind('step10Btn','step',()=>({frames:10}));
  bind('practiceStartBtn','startPractice',()=>({plane:$('devPlane').value,difficulty:$('devDifficulty').value,stage:$('stageSelect').value,seed:$('seedInput').value}));
  bind('warpBtn','warpStage',()=>({stage:$('stageSelect').value}));
  bind('bossBtn','bossSpawn');bind('bossApplyBtn','bossHP',()=>({percent:$('bossHP').value}));
  bind('bossPhaseBtn','bossPhase',()=>({phase:$('bossPhaseSelect').value}));bind('bossKillBtn','bossKill');
  bind('resourcesApplyBtn','resources',()=>({lives:$('resourceLives').value,bombs:$('resourceBombs').value,power:$('resourcePower').value,gauge:$('resourceGauge').value}));
  const resources=patch=>({lives:game.player.lives,bombs:game.player.bombs,power:game.player.power,gauge:game.player.gauge,...patch});
  bind('powerBtn','resources',()=>resources({power:4}));bind('gaugeBtn','resources',()=>resources({gauge:3}));
  bind('healBtn','resources',()=>resources({lives:5,bombs:5}));bind('fullEquipBtn','equipFull');bind('playerHitBtn','playerHit');bind('resetCheatsBtn','resetCheats');
  bind('spawnEnemyBtn','spawnEnemy',()=>({type:$('spawnEnemyType').value,count:$('spawnEnemyCount').value,x:$('spawnPosition').value}));
  bind('spawnItemBtn','spawnItem',()=>({type:$('spawnItemType').value,count:$('spawnItemCount').value}));
  bind('patternBtn','spawnPattern',()=>({pattern:$('patternSelect').value}));
  for(const[id,action]of [['clearBulletsBtn','clearBullets'],['clearEnemiesBtn','clearEnemies'],['clearItemsBtn','clearItems'],['clearEffectsBtn','clearEffects'],['checkpointSaveBtn','checkpointSave'],['checkpointLoadBtn','checkpointLoad']])bind(id,action);
  $('metricsResetBtn').addEventListener('click',()=>{resetMetrics();note('측정 초기화');refresh();});
  $('reportBtn').addEventListener('click',()=>{
    const report={...dev.report(),build:'1.4.0',capturedAt:new Date().toISOString(),performance:readMetrics(),viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},runtime:{visibility:document.visibilityState}};
    const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='strikers-diagnostics-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';link.hidden=true;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);note('진단 JSON 저장');
  });

  function refresh(){
    const s=game.snapshot(),isActive=active(),isCombat=s.mode==='playing'||(s.mode==='paused'&&s.previousMode==='playing');
    const modeText={hangar:'대기',playing:'실행',paused:'일시정지',clear:'클리어',gameover:'게임오버',victory:'완료'}[s.mode];
    put('devMode',modeText+(s.practice?' · PRACTICE':''));put('devPauseBtn',s.mode==='paused'?'재개':'정지');
    $('devPauseBtn').disabled=!isActive;$('stepBtn').disabled=!isActive;$('step10Btn').disabled=!isActive;$('warpBtn').disabled=false;
    for(const id of ['bossBtn','resourcesApplyBtn','powerBtn','gaugeBtn','healBtn','fullEquipBtn','playerHitBtn','spawnEnemyBtn','spawnItemBtn','patternBtn'])$(id).disabled=!isCombat;
    for(const id of ['bossApplyBtn','bossPhaseBtn','bossKillBtn'])$(id).disabled=!isCombat||!game.boss;
    for(const id of ['clearBulletsBtn','clearEnemiesBtn','clearItemsBtn','clearEffectsBtn','checkpointSaveBtn'])$(id).disabled=!isActive;
    $('checkpointLoadBtn').disabled=!dev.checkpoint;
    put('checkpointStatus',dev.checkpoint?'저장됨 · 복원 시 일시정지':'저장 상태 없음');
    for(const[id,key]of CHECKS)$(id).checked=Boolean(game.settings[key]);
    $('speedSelect').value=String(game.settings.speed);
    put('statStage',(s.loop||1)+'-'+String(s.stage).padStart(2,'0')+' / 08');put('statTime',time(s.seconds)+' · '+s.frame+'F');
    put('statEnemies',s.enemies);put('statBullets',s.bullets);put('statPower',s.power+' / 4');put('statCharge',s.gauge.toFixed(2)+' / 3');
    put('statPlayerShots',s.playerShots);put('statParticles',s.particles+' / '+(s.effects+(s.impacts||0)));put('statSeed',s.initialSeed);
    put('statBossHP',s.bossHP!==null?s.bossHP+' / '+s.bossMaxHP+' · P'+(s.bossPhase+1):'—');
    const charge=s.chargeReady?'READY LV.'+s.chargeLevel:s.chargeProgress>0?Math.round(s.chargeProgress*100)+'%':'대기';
    const order=Array.isArray(s.stageOrder)?s.stageOrder.map(index=>index+1).join('·'):'—';
    put('motionDiagnostics','차지 '+charge+' · 보스 동작 '+(s.bossAction||'—')+' · 지원 '+(s.supportCount||0)+' · 전장 순서 '+order);
    if(!$('devPanel').hidden){
      const m=readMetrics();put('statUpdateMs',formatMs(m.updateMeanMs));put('statRenderMs',formatMs(m.renderMeanMs));put('statFrameP95',formatMs(m.frameP95Ms));put('statDrawFps',Number.isFinite(m.fps)?m.fps.toFixed(1)+' FPS':'—');
      put('diagnosticHint',m.samples?m.samples+'프레임 · 화면 간격과 처리 시간 분리':'출격 후 측정 시작');
    }
  }
  syncForms({session:true});selectTab('control');note(lastStatus);
  return {dev,refresh,syncForms,toggle,run};
}
