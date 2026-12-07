export class ArcadeAudio {
  constructor() { this.enabled=false; this.context=null; }
  async enable(value) {
    this.enabled=value;
    if(value) {
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio){this.enabled=false;return false;}
      this.context ||= new Audio();
      if(this.context.state==='suspended')await this.context.resume();
      this.tone(520,.065,'sine',.12);
    }
    return this.enabled;
  }
  tone(frequency,duration,type='sine',volume=.12,delay=0,endFrequency) {
    if(!this.enabled||!this.context)return;
    const c=this.context,t=c.currentTime+delay,osc=c.createOscillator(),gain=c.createGain();
    osc.type=type;osc.frequency.setValueAtTime(frequency,t);
    if(endFrequency)osc.frequency.exponentialRampToValueAtTime(endFrequency,t+duration);
    gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(volume,t+.008);gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(gain);gain.connect(c.destination);osc.start(t);osc.stop(t+duration+.02);
  }
  event(event) {
    if(event.type==='shot'){this.tone(170,.12,'triangle',.22,0,43);if(event.text.includes('스페셜'))this.tone(330,.24,'sawtooth',.045,0,800);}
    else if(event.type==='pass')this.tone(145,.08,'triangle',.14,0,55);
    else if(event.type==='tackle')this.tone(95,.09,'square',.035,0,36);
    else if(event.type==='save')this.tone(190,.1,'triangle',.12,0,60);
    else if(event.type==='special'){this.tone(260,.12,'sawtooth',.04,0,650);this.tone(650,.18,'triangle',.1,.1,980);}
    else if(event.type==='goal'){[523,659,784,1047].forEach((f,i)=>this.tone(f,.32,'square',.035,i*.13));this.tone(1568,.5,'sine',.05,.48);}
    else if(event.type==='kickoff'||event.type==='restart'){this.tone(1860,.15,'sine',.07);this.tone(1720,.22,'sine',.05,.19);}
    else if(event.type==='finish'||event.type==='finished'){[0,.3,.6].forEach(d=>this.tone(1680,.2,'sine',.06,d));}
  }
}
