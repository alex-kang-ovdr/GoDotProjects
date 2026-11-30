shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shaders:
//   - Data/common_effects/particles/particle_distort.shader
//   - Data/common_effects/particles/base_particle.shader
//   - Data/common_effects/particles/particle_lit.shader
//   - Data/common_effects/particles/particle_lit_additive.shader
// Verified via morluto/rea against Cosmoteer.Simulation.MediaEffects.ParticleRenderers.TwoColorParticleQuadRenderer.

uniform vec4 color1 : source_color = vec4(1.0, 0.36, 0.08, 1.0);
uniform vec4 color2 : source_color = vec4(1.0, 0.96, 0.72, 1.0);
uniform vec2 noise_scale = vec2(3.6, 3.6);
uniform float distort_multiplier : hint_range(0.0, 1.2) = 0.28;
uniform float erode_multiplier : hint_range(0.0, 6.0) = 2.6;
uniform vec2 scroll_speed = vec2(0.85, -1.25);
uniform float progress : hint_range(0.0, 1.0) = 0.25;
uniform float intensity : hint_range(0.0, 2.5) = 1.35;

float hash21(vec2 p) {
	p = fract(p * vec2(127.1, 311.7));
	p += dot(p, p + 34.23);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
		mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

float fbm(vec2 p) {
	float v = 0.0;
	float a = 0.55;
	for (int i = 0; i < 3; i++) {
		v += a * vnoise(p);
		p = p * 2.07 + vec2(11.3, 5.7);
		a *= 0.48;
	}
	return v;
}

void fragment() {
	float distortion = 0.35 + 0.65 * progress;
	float erosion = progress;
	vec2 noise_uv = (noise_scale * UV) + (scroll_speed * TIME);
	float n = fbm(noise_uv);

	vec2 main_uv = UV + vec2(0.0, (n - 0.5) * distortion * distort_multiplier);
	vec2 centered = (main_uv - vec2(0.5)) * 2.0;
	float r = length(centered);
	float base_r = clamp(1.0 - smoothstep(0.12, 0.98, r), 0.0, 1.0);
	base_r = pow(base_r, 1.15);

	// TwoColorParticleQuadRenderer lerp(_color1, _color2, tex.r) + noise erosion mask
	vec3 col = mix(color1.rgb, color2.rgb, clamp(base_r * 1.15, 0.0, 1.0));
	float mask = pow(clamp(n, 0.001, 1.0), 1.0 + erosion * erode_multiplier);
	float alpha_env = (1.0 - smoothstep(0.55, 1.0, progress)) * smoothstep(0.0, 0.08, 1.0 - r);
	float out_a = clamp(mix(0.0, base_r, mask) * alpha_env * 2.2 * intensity, 0.0, 1.0);
	if (out_a <= 0.002) {
		discard;
	}
	COLOR = vec4(col * out_a * 1.25, out_a);
}
