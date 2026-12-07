import {MOTION_CLIPS} from './motion-clips.js';
import {SIM_HZ} from './motion-state.js';

const $=id=>document.getElementById(id);
const clips=Array.isArray(MOTION_CLIPS)?MOTION_CLIPS:Object.entries(MOTION_CLIPS).map(([name,clip])=>({name,...clip}));
const hasContact=clip=>clip.contactFrame!=null&&clip.contactFrame>=0&&!(clip.loop&&clip.contactFrame===0);
const phaseLabel=(clip,frame)=>!hasContact(clip)?(clip.loop?'루프':'동작'):frame<clip.contactFrame?'준비':frame===clip.contactFrame?'접촉':'후속 동작';

export function createMotionInspector({game,view,teams,onEnter,onExit}) {
  const state=view.inspection={enabled:false,motion:'run',frame:0,angle:35,zoom:1,team:game.teams[0]};
  let playing=true;
  for(const clip of clips){const option=document.createElement('option');option.value=clip.name;option.textContent=clip.label||clip.name;$('motion-select').append(option);}
  if(!clips.some(c=>c.name===state.motion))state.motion=clips[0]?.name||'idle';
  $('motion-select').value=state.motion;
  for(const team of teams){const option=document.createElement('option');option.value=team.id;option.textContent=`${team.name} · ${team.short}`;$('model-team').append(option);}
  $('model-team').value=state.team.id;
  function clip(){return clips.find(c=>c.name===state.motion)||clips[0]||{frames:60,contactFrame:null};}
  function total(){return clip().frames||clip().total||60;}
  function refresh(){
    const c=clip(),frame=Math.floor(state.frame);
    $('motion-frame').max=total()-1;$('motion-frame').value=frame;
    $('motion-counter').textContent=`${frame+1} / ${total()} F`;
    $('motion-phase').textContent=phaseLabel(c,frame);
    $('motion-contact').textContent=hasContact(c)?`접촉 ${c.contactFrame+1} F`:'접촉 이벤트 없음';
    $('motion-contact-btn').disabled=!hasContact(c);
    $('motion-play').textContent=playing?'정지':'재생';$('motion-play').setAttribute('aria-pressed',String(playing));
    $('motion-angle-value').textContent=`${Math.round(state.angle)}°`;
    $('motion-zoom-value').textContent=`${state.zoom.toFixed(2)}×`;
    $('motion-current').textContent=c.label||c.name||state.motion;
  }
  function setActive(enabled){
    if(state.enabled===enabled)return;
    state.enabled=enabled;document.querySelector('.app').classList.toggle('inspection-mode',enabled);
    if(enabled){state.frame=0;onEnter?.();}else onExit?.();
    refresh();
  }
  function step(amount=1){playing=false;state.frame=(Math.floor(state.frame)+amount+total())%total();refresh();}
  function toggle(){playing=!playing;refresh();}
  $('motion-select').addEventListener('change',e=>{state.motion=e.target.value;state.frame=0;refresh();});
  $('model-team').addEventListener('change',e=>{state.team=teams.find(t=>t.id===e.target.value)||teams[0];});
  $('motion-play').addEventListener('click',toggle);
  $('motion-prev').addEventListener('click',()=>step(-1));$('motion-next').addEventListener('click',()=>step(1));
  $('motion-reset').addEventListener('click',()=>{state.frame=0;refresh();});
  $('motion-frame').addEventListener('input',e=>{playing=false;state.frame=Number(e.target.value);refresh();});
  $('motion-angle').addEventListener('input',e=>{state.angle=Number(e.target.value);refresh();});
  $('motion-zoom').addEventListener('input',e=>{state.zoom=Number(e.target.value);refresh();});
  $('motion-contact-btn').addEventListener('click',()=>{playing=false;state.frame=Math.max(0,clip().contactFrame||0);refresh();});
  for(const b of document.querySelectorAll('[data-model-angle]'))b.addEventListener('click',()=>{state.angle=Number(b.dataset.modelAngle);$('motion-angle').value=state.angle;refresh();});
  function update(dt,speed=1){if(state.enabled&&playing)state.frame=(state.frame+dt*SIM_HZ*speed)%total();}
  refresh();
  return {state,setActive,step,toggle,update,refresh,get playing(){return playing;},get clip(){return clip();}};
}
