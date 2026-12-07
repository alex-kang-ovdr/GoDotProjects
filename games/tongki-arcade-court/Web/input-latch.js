/** Preserve short keyboard/touch taps until the next simulation step. */
export const ACTION_BUTTONS=Object.freeze(['throw','pass','jump','special','catch','switch']);
export class InputLatch{
 constructor(){this.held={};this.pressed={};this.released={};for(const key of ACTION_BUTTONS)this.held[key]=false;}
 update(input){for(const key of ACTION_BUTTONS){const on=!!input[key];if(on&&!this.held[key])this.pressed[key]=true;if(!on&&this.held[key])this.released[key]=true;this.held[key]=on;}return input;}
 take(input){this.update(input);const frame={...input,pressed:{...this.pressed},released:{...this.released}};this.pressed={};this.released={};return frame;}
 pulse(action){if(ACTION_BUTTONS.includes(action)){this.pressed[action]=true;this.released[action]=true;}}
 cancel(action){if(action){delete this.pressed[action];delete this.released[action];this.held[action]=false;}else{this.pressed={};this.released={};for(const key of ACTION_BUTTONS)this.held[key]=false;}}
}
