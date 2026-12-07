import {getTechniques,TECHNIQUE_CATEGORIES as categories} from './technique-catalog.js';
import {ROSTER} from './roster.js';

const fighters=Object.fromEntries(ROSTER.map(f=>[f.id,f]));
const labelFor=id=>fighters[id]?.koreanName||fighters[id]?.name||id;
const setText=(node,text)=>{if(node.textContent!==text)node.textContent=text;};

// The panel never writes held inputs. A single click requests one technique;
// Arena owns preparation, stock requirements and its short fixed-tick buffer.
export class TechniquePanel {
  constructor(root,game){
    this.root=root;this.game=game;this.side=0;this.filter='all';this.query='';
    this.fighterId=null;this.items=[];this.buttons=new Map();this.state=null;this.builtSource=null;this.pendingId=null;
    this.list=root.querySelector('#technique-list');this.search=root.querySelector('#technique-search');
    this.body=root.querySelector('#technique-body');this.feedback=root.querySelector('#technique-feedback');
    root.querySelector('#technique-toggle').addEventListener('click',event=>{
      const button=event.currentTarget;this.body.hidden=!this.body.hidden;
      button.setAttribute('aria-expanded',String(!this.body.hidden));button.textContent=this.body.hidden?'펼치기':'접기';
    });
    root.querySelectorAll('[data-technique-side]').forEach(button=>button.addEventListener('click',()=>{
      const side=Number(button.dataset.techniqueSide);
      if(side===1&&this.state?.mode!=='versus')return;
      this.side=side;this.query='';this.search.value='';this.refresh(true);
    }));
    root.querySelectorAll('[data-technique-filter]').forEach(button=>button.addEventListener('click',()=>{
      this.filter=button.dataset.techniqueFilter;this.render();this.syncAvailability();
    }));
    this.search.addEventListener('input',()=>{this.query=this.search.value.trim().toLocaleLowerCase();this.render();this.syncAvailability();});
    this.list.addEventListener('click',event=>{
      const button=event.target.closest('button[data-technique]');
      if(!button||!this.list.contains(button)||button.disabled)return;
      const item=this.items.find(t=>t.id===button.dataset.technique);
      if(!item||button.dataset.fighter!==this.game.fighters[this.side]?.id)return;
      const result=this.game.requestTechnique(this.side,item.id);
      this.pendingId=result.accepted&&result.queued?item.id:null;
      setText(this.feedback,result.accepted?`${item.label}${item.strength?' · '+item.strength:''}${result.queued?' · 입력 대기':''}`:result.reason||'지금은 사용할 수 없습니다.');
      this.syncAvailability();
    });
    this.list.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
      const current=event.target.closest('button[data-technique]');if(!current)return;
      const visible=[...this.list.querySelectorAll('button[data-technique]:not(:disabled)')];
      const at=visible.indexOf(current);if(at<0)return;
      event.preventDefault();event.stopPropagation();
      const bounds=current.getBoundingClientRect();
      const columns=Math.max(1,Math.round(current.parentElement.getBoundingClientRect().width/Math.max(1,bounds.width)));
      const next=event.key==='Home'?0:event.key==='End'?visible.length-1:at+({ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[event.key]);
      visible[Math.max(0,Math.min(visible.length-1,next))]?.focus({preventScroll:false});
    });
  }
  update(state){
    this.state=state;this.root.hidden=state.phase==='select';
    if(this.pendingId&&!this.game.techniqueRequests?.[this.side]){
      this.pendingId=null;setText(this.feedback,'입력 대기가 취소되었습니다.');
    }
    if(state.mode!=='versus')this.side=0;
    const second=this.root.querySelector('[data-technique-side="1"]');second.hidden=state.mode!=='versus';
    if(!this.root.hidden)this.refresh();
  }
  handleEvent(event){
    if(event?.type!=='technique'||event.player!==this.side)return;
    const item=this.items.find(move=>move.id===event.id);
    if(!item||this.fighterId!==this.game.fighters[this.side]?.id)return;
    if(event.status==='queued')this.pendingId=event.id;
    else if(this.pendingId===event.id)this.pendingId=null;
    const status=event.status==='queued'?'입력 대기':event.status==='started'?'사용':event.reason||'입력이 취소되었습니다.';
    setText(this.feedback,`${item.label}${item.strength?' · '+item.strength:''} · ${status}`);
  }
  refresh(force=false){
    if(!this.state)return;
    const id=this.state.fighters?.[this.side]?.id,source=this.game.motionData;
    if(!id)return;
    this.root.querySelectorAll('[data-technique-side]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.techniqueSide)===this.side)));
    setText(this.root.querySelector('#technique-fighter'),`${this.side+1}P · ${labelFor(id)}`);
    if(force||id!==this.fighterId||source!==this.builtSource){
      this.fighterId=id;this.builtSource=source;this.items=getTechniques(id,source);
      this.pendingId=null;setText(this.feedback,'');this.render();
    }
    this.syncAvailability();
  }
  render(){
    this.list.replaceChildren();this.buttons.clear();
    this.root.querySelectorAll('[data-technique-filter]').forEach(button=>{
      const key=button.dataset.techniqueFilter;
      button.setAttribute('aria-pressed',String(key===this.filter));
      const count=key==='all'?this.items.length:this.items.filter(t=>t.category===key).length;
      button.querySelector('span').textContent=count;
    });
    const items=this.items.filter(item=>(this.filter==='all'||item.category===this.filter)&&(!this.query||[item.label,item.strength,item.command,categories[item.category],item.air?'공중 점프':'',item.near?'근접':''].join(' ').toLocaleLowerCase().includes(this.query)));
    setText(this.root.querySelector('#technique-count'),`${items.length} / ${this.items.length}`);
    for(const [category,label]of Object.entries(categories)){
      const group=items.filter(item=>item.category===category);if(!group.length)continue;
      const section=document.createElement('section');section.className='technique-group';
      const heading=document.createElement('h3');heading.textContent=label;
      const grid=document.createElement('div');grid.className='technique-grid';
      for(const item of group){
        const button=document.createElement('button');button.type='button';button.className='technique-button';
        button.dataset.technique=item.id;button.dataset.fighter=this.fighterId;button.dataset.category=category;
        const name=document.createElement('strong');name.className='technique-name';name.textContent=item.label;
        const badges=document.createElement('span');badges.className='technique-badges';
        for(const text of [item.strength,item.air?'공중':item.near?'근접':'',item.cost?`파워 ${item.cost/100}칸`:''].filter(Boolean)){
          const badge=document.createElement('span');badge.textContent=text;badges.append(badge);
        }
        const input=document.createElement('span');input.className='technique-input';input.textContent=item.command||'';
        const availability=document.createElement('span');availability.className='technique-availability';
        button.append(name,badges,input,availability);
        button.setAttribute('aria-label',[item.label,item.strength,item.air?'공중':'',item.cost?`파워 ${item.cost/100}칸`:''].filter(Boolean).join(' · '));
        grid.append(button);this.buttons.set(item.id,{button,availability,item});
      }
      section.append(heading,grid);this.list.append(section);
    }
    this.root.querySelector('#technique-empty').hidden=items.length!==0;
  }
  syncAvailability(){
    for(const {button,availability,item}of this.buttons.values()){
      const status=this.game.techniqueStatus(this.side,item.id);
      if(button.disabled===status.allowed)button.disabled=!status.allowed;
      const message=status.allowed?(status.queued?'입력 대기 중':item.air&&this.state?.fighters?.[this.side]?.y===0?'점프 후 사용':''):status.reason||'사용 불가';
      setText(availability,message);button.title=[item.label,item.command,message].filter(Boolean).join(' · ');
    }
  }
}
