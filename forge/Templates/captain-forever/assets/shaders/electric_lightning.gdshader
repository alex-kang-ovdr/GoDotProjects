shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shaders:
//   - Data/shots/disruptor_bolt/particles/particle_lightning.shader
//   - Data/shots/missile_emp/particles/sprite_lightning.shader
//   - Data/shots/disruptor_bolt/particles/drain.shader
//   - Data/shots/ion_beam/particles/ion_storm.shader
// Verified via morluto/rea against Cosmoteer.Simulation.MediaEffects.ParticleRenderers.ParticleLightningRenderer.

uniform vec4 center_color : source_color = vec4(0.96, 1.0, 0.82, 1.0);
uniform vec4 outer_color : source_color = vec4(0.84, 1.0, 0.14, 1.0);
uniform vec4 bloom_color : source_color = vec4(0.32, 0.88, 1.0, 1.0);
uniform float arc_progress : hint_range(0.0, 1.0) = 0.5;
uniform float intensity : hint_range(0.0, 2.0) = 1.0;
uniform float seed_offset = 0.0;

float hash11(float p) {
	p = fract(p * 0.1031);
	p *= p + 33.33;
	p *= p + p;
	return fract(p);
}

float jagged_path(float x, float t_step, float s) {
	float seg = floor(x * 11.0);
	float f = fract(x * 11.0);
	float a = hash11(seg + t_step * 17.0 + s) * 2.0 - 1.0;
	float b = hash11(seg + 1.0 + t_step * 17.0 + s) * 2.0 - 1.0;
	float coarse = mix(a, b, f);
	float fine = sin(x * 47.0 + t_step * 9.0 + s) * 0.25;
	float pinch = sin(clamp(x, 0.0, 1.0) * 3.14159265);
	return (coarse * 0.24 + fine * 0.08) * pinch;
}

void fragment() {
	float t_step = floor(TIME * 22.0 + seed_offset * 3.0);
	float prog = fract(arc_progress + TIME * 1.45 + seed_offset * 0.17);
	float x = UV.x;
	float y = UV.y - 0.5;

	// Cosmoteer particle_lightning.shader forward/backward sawtooth arc progression
	float forwards = clamp(x - clamp(1.0 - (prog * 2.0), 0.0, 1.0), 0.0, 1.0);
	float backwards = clamp((1.0 - x) - clamp((prog - 0.5) * 2.0, 0.0, 1.0), 0.0, 1.0);
	float arc = min(forwards, backwards);
	float saw = abs(prog * 2.0 - 1.0);

	float p1 = jagged_path(x, t_step, seed_offset);
	float p2 = jagged_path(x, t_step + 5.0, seed_offset + 11.3) * 0.72;
	float d1 = abs(y - p1);
	float d2 = abs(y - p2);

	float bolt1 = exp(-d1 * 28.0);
	float bolt2 = exp(-d2 * 22.0) * 0.65;
	float halo = exp(-min(d1, d2) * 7.5);
	float end_pinch = smoothstep(0.0, 0.05, x) * smoothstep(1.0, 0.95, x);

	float inner_shape = clamp((bolt1 + bolt2) * (0.45 + 0.55 * clamp(arc * 4.0, 0.0, 1.0)), 0.0, 1.0) * end_pinch;
	float highlight = pow(bolt1, 2.2) * (1.0 - saw * 0.45) * end_pinch;
	float bloom = halo * (1.0 - saw * 0.35) * 0.65 * end_pinch;

	vec3 base_col = mix(center_color.rgb, outer_color.rgb, clamp(arc * 2.2, 0.0, 1.0));
	vec3 col = base_col * inner_shape * 1.35 + center_color.rgb * highlight * 1.4 + bloom_color.rgb * bloom;
	float alpha = clamp((inner_shape + highlight + bloom * 0.85) * intensity, 0.0, 1.0);
	COLOR = vec4(col * intensity, alpha);
}
