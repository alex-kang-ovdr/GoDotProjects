/** A fixed, radial thumbstick. Its pointer is independent of action buttons. */
export class Thumbstick {
  constructor(element,{onStart=()=>{},onChange=()=>{},deadZone=.15}={}){
    this.element=element;this.onStart=onStart;this.onChange=onChange;
    this.deadZone=deadZone;this.pointerId=null;this.x=0;this.y=0;
    this.centerX=0;this.centerY=0;this.radius=1;
    element.addEventListener('pointerdown',event=>this.begin(event));
    element.addEventListener('pointermove',event=>this.move(event));
    for(const name of ['pointerup','pointercancel','lostpointercapture'])
      element.addEventListener(name,event=>{if(event.pointerId===this.pointerId)this.reset();});
    element.addEventListener('contextmenu',event=>event.preventDefault());
  }
  begin(event){
    if(this.pointerId!==null||(event.pointerType==='mouse'&&event.button!==0))return;
    event.preventDefault();this.onStart();
    const rect=this.element.getBoundingClientRect();
    const knob=this.element.querySelector('.thumbstick-knob').getBoundingClientRect();
    this.centerX=rect.left+rect.width/2;this.centerY=rect.top+rect.height/2;
    this.radius=Math.max(1,(Math.min(rect.width,rect.height)-Math.max(knob.width,knob.height))/2-6);
    this.pointerId=event.pointerId;this.element.setPointerCapture(event.pointerId);
    this.element.classList.add('active');this.move(event);
  }
  move(event){
    if(event.pointerId!==this.pointerId)return;
    event.preventDefault();
    const dx=event.clientX-this.centerX,dy=event.clientY-this.centerY;
    const distance=Math.hypot(dx,dy),unit=distance?1/distance:0;
    const travel=Math.min(distance,this.radius),raw=travel/this.radius;
    const amount=Math.max(0,(raw-this.deadZone)/(1-this.deadZone));
    this.x=dx*unit*amount;this.y=dy*unit*amount;
    this.element.style.setProperty('--stick-x',`${(dx*unit*travel).toFixed(2)}px`);
    this.element.style.setProperty('--stick-y',`${(dy*unit*travel).toFixed(2)}px`);
    this.onChange();
  }
  reset(){
    const id=this.pointerId;this.pointerId=null;this.x=0;this.y=0;
    this.element.classList.remove('active');
    this.element.style.setProperty('--stick-x','0px');this.element.style.setProperty('--stick-y','0px');
    if(id!==null&&this.element.hasPointerCapture(id))this.element.releasePointerCapture(id);
    this.onChange();
  }
}
