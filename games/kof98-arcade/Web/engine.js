import {Arena,ROSTER,COMMAND_LIST,SIM_HZ} from './core.js';
import {Renderer} from './renderer.js';
import {AudioSystem} from './audio.js';
import {FxSystem} from './fx-runtime.js';
export {ROSTER,COMMAND_LIST};

const KEYMAP={
  KeyA:['left',0],ArrowLeft:['left',0],KeyD:['right',0],ArrowRight:['right',0],KeyW:['up',0],ArrowUp:['up',0],KeyS:['down',0],ArrowDown:['down',0],
  KeyJ:['lp',0],KeyK:['lk',0],KeyU:['hp',0],KeyI:['hk',0],KeyL:['special',0],KeyH:['specialBack',0],KeyY:['upper',0],KeyO:['super',0],KeyN:['superAlt',0],KeyM:['max',0],ShiftLeft:['roll',0],ShiftRight:['roll',0],Space:['guard',0],
  Numpad4:['left',1],Numpad6:['right',1],Numpad8:['up',1],Numpad5:['down',1],Numpad1:['lp',1],Numpad2:['lk',1],Numpad7:['hp',1],Numpad9:['hk',1],Numpad0:['special',1],NumpadDecimal:['super',1],NumpadAdd:['roll',1],NumpadEnter:['guard',1]
};

export class Game extends Arena {
  constructor(canvas,{onUpdate=()=>{},onEvent=()=>{}}={}){
    super();this.canvas=canvas;this.renderer=new Renderer(canvas);this.audio=new AudioSystem();
    this.externalUpdate=onUpdate;this.externalEvent=onEvent;this.onEvent=e=>this.handleEvent(e);
    this.assetsReady=false;this.assetsLoading=true;this.assetError='';this._loadToken=0;
    this.inputSources=[new Map(),new Map()];this.keys=new Set();this.fps=60;this._last=0;this._accum=0;this._updates=0;this._fpsTime=0;this._fpsCount=0;
    this._keyDown=e=>this.key(e,true);this._keyUp=e=>this.key(e,false);
    window.addEventListener('keydown',this._keyDown);window.addEventListener('keyup',this._keyUp);
    window.addEventListener('blur',()=>{this.releaseAll();if(this.phase==='fight'||this.phase==='intro')this.pause(true);});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){this.releaseAll();if(this.phase==='fight'||this.phase==='intro')this.pause(true);}this._last=0;});
    this.ready=this.renderer.ready.then(()=>{
      this.motionData=this.renderer.spriteBank.motionSource;this.fxData=new FxSystem(this.motionData);this.assetsReady=true;this.assetsLoading=false;this.publishState();return true;
    }).catch(error=>{
      this.assetError='픽셀 리소스를 불러오지 못했습니다. 새로고침해 주세요.';this.assetsLoading=false;console.error('Sprite loading failed',error);this.publishState();return false;
    });
    this._loop=this.loop.bind(this);requestAnimationFrame(this._loop);
  }
  key(e,down){
    const m=KEYMAP[e.code];if(!m)return;if(m[1]===1&&this.mode!=='versus')return;
    // Key-up must always clear the held key, even if a settings control gained focus.
    if(down&&e.target instanceof HTMLElement&&e.target.closest('input,select,textarea,[contenteditable="true"],dialog[open]'))return;
    const nativeButtonActivation=['Space','NumpadEnter'].includes(e.code)&&e.target instanceof HTMLElement&&e.target.closest('button');
    if(down&&nativeButtonActivation)return;
    if(this.phase==='select'||this.assetsLoading)return;
    if(!nativeButtonActivation)e.preventDefault();if(down)this.unlockAudio();
    if(down)this.keys.add(e.code);else this.keys.delete(e.code);
    const actions=new Set();for(const k of this.keys){const mapped=KEYMAP[k];if(mapped&&mapped[1]===m[1])actions.add(mapped[0]);}
    this.replaceSource('keyboard',actions,m[1]);
  }
  replaceSource(name,actions,player){
    this.inputSources[player].set(name,actions);
    const all=new Set();for(const s of this.inputSources[player].values())for(const a of s)all.add(a);
    const previous=[...this.inputs[player].held];for(const a of previous)if(!all.has(a))super.setInput(a,false,player);
    for(const a of all)super.setInput(a,true,player);
  }
  setInput(action,held,player=0){
    if(!this.inputSources){super.setInput(action,held,player);return;}
    const source=new Set(this.inputSources[player].get('touch')||[]);if(held)source.add(action);else source.delete(action);
    this.replaceSource('touch',source,player);if(held)this.unlockAudio();
  }
  releaseAll(){this.keys.clear();this.inputSources.forEach(s=>s.clear());super.clearInputs();}
  clearInputs(){this.keys?.clear();this.inputSources?.forEach(s=>s.clear());super.clearInputs();}
  async start(config){
    const token=++this._loadToken;this.releaseAll();this.unlockAudio();this.assetsLoading=true;this.assetError='';this.publishState();
    try{
      if(!await this.ready)throw new Error('Pixel resources unavailable');
      if(token!==this._loadToken)return false;
      this.assetsLoading=true;super.start(config);this.publishState();
      await this.renderer.spriteBank.ensureFighters(this.fighters.map(f=>f.id));
      if(token!==this._loadToken)return false;
      this.assetsLoading=false;this._last=0;this._accum=0;this.audio.setScene('fight');this.publishState();return true;
    }catch(error){
      if(token!==this._loadToken)return false;
      this.assetsLoading=false;this.assetError='캐릭터 리소스를 불러오지 못했습니다. 새로고침해 주세요.';console.error('Match loading failed',error);this.publishState();return false;
    }
  }
  nextRound(){
    super.nextRound();if(this.phase!=='intro')return;
    const token=++this._loadToken;this.assetsLoading=true;this.releaseAll();this.publishState();
    this.renderer.spriteBank.ensureFighters(this.fighters.map(f=>f.id)).then(()=>{
      if(token!==this._loadToken)return;this.assetsLoading=false;this._accum=0;this._last=0;this.publishState();
    }).catch(error=>{
      if(token!==this._loadToken)return;this.assetsLoading=false;this.assetError='다음 캐릭터를 불러오지 못했습니다. 새로고침해 주세요.';console.error('Round loading failed',error);this.publishState();
    });
  }
  pause(force){super.pause(force);this.releaseAll();this.audio.setScene(this.paused?'pause':this.phase==='select'?'select':'fight');this.publishState();}
  toSelect(){this._loadToken++;this.assetsLoading=!this.assetsReady&&!this.assetError;this.releaseAll();super.toSelect();this.audio.setScene('select');this.publishState();}
  setOption(k,v){super.setOption(k,v);this.publishState();}
  command(name){if(this.assetsLoading||this.assetError)return;super.command(name);if(name==='step'){this.releaseAll();this.audio.setScene('pause');}this.publishState();}
  techniqueStatus(player,id){
    if(!this.assetsReady||this.assetsLoading)return {allowed:false,reason:'동작 준비 중',queued:false};
    if(this.assetError)return {allowed:false,reason:'리소스 로딩 실패',queued:false};
    if(player===1&&this.mode!=='versus')return {allowed:false,reason:'로컬 2P에서 사용',queued:false};
    return super.techniqueStatus(player,id);
  }
  requestTechnique(player,id){
    const status=this.techniqueStatus(player,id);
    if(!status.allowed)return {accepted:false,reason:status.reason,queued:false};
    const result=super.requestTechnique(player,id);
    if(result.accepted)this.unlockAudio();
    this.publishState();return result;
  }
  async unlockAudio(){try{await this.audio.unlock();}catch{/* Sound is optional on browsers without AudioContext. */}}
  setMuted(value){this.audio.setMuted(value);if(!value)this.unlockAudio();this.publishState();}
  handleEvent(e){
    const cue={select:'select',start:'start',fight:'start',light:'light',heavy:'heavy',block:'block',jump:'jump',fire:'fire',super:'super',ko:'ko',win:'win',roll:'light'}[e.type];
    if(cue)this.audio.play(cue);
    if(e.type==='hit')this.audio.play(e.heavy?'heavy':'light');
    this.externalEvent(e);
  }
  gamepads(){
    if(!navigator.getGamepads||this.phase==='select'||this.assetsLoading)return;
    const pads=navigator.getGamepads();
    for(let p=0;p<2;p++){
      if(p===1&&this.mode!=='versus')continue;
      const pad=pads[p];const actions=new Set();
      if(pad){
        if(pad.axes[0]<-.3||pad.buttons[14]?.pressed)actions.add('left');
        if(pad.axes[0]>.3||pad.buttons[15]?.pressed)actions.add('right');
        if(pad.axes[1]<-.45||pad.buttons[12]?.pressed)actions.add('up');
        if(pad.axes[1]>.4||pad.buttons[13]?.pressed)actions.add('down');
        const map={0:'lp',1:'lk',2:'hk',3:'hp',4:'roll',5:'special',6:'guard',7:'super'};
        for(const [b,a]of Object.entries(map))if(pad.buttons[b]?.pressed)actions.add(a);
      }
      if(pad||this.inputSources[p].has('gamepad'))this.replaceSource('gamepad',actions,p);
    }
  }
  loop(now){
    if(!this._last)this._last=now;
    const elapsed=Math.min(100,now-this._last);this._last=now;
    this._fpsTime+=elapsed;this._fpsCount++;
    if(this._fpsTime>=500){this.fps=Math.round(this._fpsCount*1000/this._fpsTime);this._fpsTime=0;this._fpsCount=0;}
    this.gamepads();
    if(!this.paused&&!this.assetsLoading&&!this.assetError){this._accum+=elapsed*this.settings.speed;let catchup=0;while(!this.assetsLoading&&this._accum>=1000/SIM_HZ&&catchup<6){super.step();this._accum-=1000/SIM_HZ;catchup++;}}
    else this._accum=0;
    this.renderer.draw(this,elapsed/1000);
    this._updates+=elapsed;if(this._updates>=80){this._updates=0;this.publishState();}
    requestAnimationFrame(this._loop);
  }
  getState(){return {...super.getState(),fps:this.fps??60,muted:this.audio?.muted??true,assetsReady:this.assetsReady??false,assetsLoading:this.assetsLoading??true,assetError:this.assetError||'',motions:this.fighters.map(f=>this.motionData?.describe(f)||null),fx:this.fxData?.describe()||{count:0,actions:[]}};}
  publishState(){if(this.externalUpdate)this.externalUpdate(this.getState());}
}
