shader_type canvas_item;
render_mode blend_add, unshaded;
uniform bool use_engine_time = true;
uniform float time_seconds = 0.0;
float phase_time() { return use_engine_time ? TIME : time_seconds; }
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2(vec2 p) { vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash21(i),hash21(i+vec2(1.0,0.0)),f.x),mix(hash21(i+vec2(0.0,1.0)),hash21(i+vec2(1.0)),f.x),f.y); }
float disk(vec2 p, float radius, float softness) { return 1.0-smoothstep(radius-softness,radius,length(p)); }
float ring_mask(float distance_value,float radius,float width) { return 1.0-smoothstep(width*.25,width,abs(distance_value-radius)); }
float line_mask(vec2 p,vec2 a,vec2 b,float width) { vec2 pa=p-a;vec2 ba=b-a;float k=clamp(dot(pa,ba)/max(dot(ba,ba),0.0001),0.0,1.0);return exp(-dot(pa-ba*k,pa-ba*k)/max(width*width,0.000001)); }

uniform vec4 energy_color : source_color = vec4(.2,.9,1.0,1.0);
uniform vec4 core_color : source_color = vec4(.95,1.0,1.0,1.0);
uniform float charge_progress : hint_range(0.0,1.0) = .5;
uniform float overcharge : hint_range(0.0,1.0) = 0.0;
void fragment(){vec2 p=UV-.5;float ystep=floor((1.0-UV.y)*6.0);float active=step(ystep/6.0,charge_progress);float band=exp(-pow(fract(UV.y*6.0)-.5,2.0)*100.0);float width=exp(-p.x*p.x*80.0);float pulse=1.0+overcharge*.3*sin(phase_time()*16.0);float a=band*width*active*charge_progress*pulse;COLOR=vec4(mix(energy_color.rgb,core_color.rgb,a*.6),a);}
