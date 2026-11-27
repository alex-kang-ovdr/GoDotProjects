shader_type canvas_item;

// Ported from ONI Klei/Liquid (sharedassets0:2772, mat Water) & Klei/Bubbles (sharedassets0:2808).
// World-space 48x32 GPU liquid volume shader using exact Klei Water material constants:
//   TEXTURE (FILTER_NEAREST): RGB = liquid base color, A = cell fill height (0..1)
//   liquid_meta_tex (FILTER_NEAREST): R = boil (0..1), G = freeze (0..1),
//                                     B = type (0=translucent, 0.5=oil/petrol, 1.0=magma),
//                                     A = has_liquid_above (0 or 1)
//   liquid_bubbles_tex: real Klei 'bubbles' texture (2-layer rising air/boil bubbles)
//   normal_noise_tex: real Klei 'normal_metal' distortion normal map

uniform float time_sec = 0.0;
uniform float overlay_alpha : hint_range(0.0, 1.0) = 1.0;

uniform sampler2D liquid_meta_tex : repeat_disable, filter_nearest, hint_default_black;
uniform sampler2D liquid_bubbles_tex : repeat_enable, filter_linear, hint_default_black;
uniform sampler2D normal_noise_tex : repeat_enable, filter_linear, hint_default_white;

// Exact Klei Water material constants (sharedassets2.assets)
const float CAUSTIC_COUNT = 4.0;
const float CAUSTIC_FREQ = 1.17;
const float CAUSTIC_SCALE = 1.2;
const float CAUSTIC_SPEED = 1.21;
const float WAVE_COUNT = 5.0;
const float WAVE_SPEED = 2.0;
const float DISTORT_STRENGTH = 0.018;
const float BOIL_DISTORT_STRENGTH = 0.048;
const float BUB1_OPACITY = 0.147;
const float BUB1_SIZE = 0.83333;
const float BUB1_SPEED = 1.36;
const float BUB2_OPACITY = 0.298;
const float BUB2_SIZE = 1.25;
const float BUB2_SPEED = 2.54;
const float FREEZE_OPACITY_STR = 0.6;
const float FREEZE_SOLID_STR = 0.4;
const float HEAT_FREQ = 0.45;
const float HEAT_SPEED = 3.8;
const float WATER_OPACITY = 0.77;
const float OPAQUE_OPACITY = 0.95;
const vec3 MOLTEN_COLOR = vec3(1.0, 1.0, 0.3);

void fragment() {
	vec4 liq = texture(TEXTURE, UV);
	float fill_h = liq.a;
	if (fill_h <= 0.02) {
		discard;
	}

	vec4 meta = texture(liquid_meta_tex, UV);
	float boil = meta.r;
	float freeze = meta.g;
	float liq_kind = meta.b;
	float has_above = meta.a;

	vec2 wp = UV * vec2(48.0, 32.0);
	vec2 cell_uv = fract(wp);

	// 1) Animated surface meniscus wave (_WaveCount = 5.0, _WaveSpeed = 2.0)
	float wave_amp = mix(0.036, 0.068, boil) * (1.0 - freeze * 0.85) * (1.0 - has_above);
	float wave = sin(wp.x * WAVE_COUNT + time_sec * WAVE_SPEED) * wave_amp
		+ cos(wp.x * (WAVE_COUNT * 1.65) - time_sec * (WAVE_SPEED * 1.35)) * (wave_amp * 0.55);
	float surface_y = clamp(1.0 - fill_h + wave, 0.0, 0.96);
	if (has_above < 0.5 && cell_uv.y < surface_y) {
		discard;
	}

	// 2) Normal-map refraction warp (_DistortionStrength=0.018 -> _BoilOverride=0.048)
	float d_str = mix(DISTORT_STRENGTH, BOIL_DISTORT_STRENGTH, boil) * (1.0 - freeze);
	vec2 n_uv = wp * 0.28 + vec2(time_sec * 0.14, -time_sec * 0.18);
	vec2 n_vec = (texture(normal_noise_tex, n_uv).rg - 0.5) * 2.0;
	vec2 dist_wp = wp + n_vec * (d_str * 18.0);

	// Depth darkening (surface cells brighter than submerged cells)
	float depth_t = has_above > 0.5 ? (0.55 + cell_uv.y * 0.35) : clamp((cell_uv.y - surface_y) / max(fill_h, 0.15), 0.0, 1.0);
	vec3 base_col = mix(liq.rgb * 1.18, liq.rgb * 0.72, depth_t);

	// 3) Klei/Liquid underwater caustics (_CausticCount=4, Freq=1.17, Scale=1.2, Speed=1.21)
	float is_magma = step(0.75, liq_kind);
	float is_opaque = step(0.35, liq_kind);
	float c_sum = 0.0;
	for (int k = 0; k < 4; k++) {
		float fk = float(k) + 1.0;
		float ang = dist_wp.x * CAUSTIC_FREQ * CAUSTIC_SCALE * (0.8 + fk * 0.28)
			+ dist_wp.y * (CAUSTIC_FREQ * 0.9) * (1.1 - fk * 0.15)
			+ time_sec * CAUSTIC_SPEED * (0.75 + fk * 0.22) * (mod(fk, 2.0) < 0.5 ? -1.0 : 1.0);
		c_sum += sin(ang) * cos(ang * 0.73 + fk * 1.7);
	}
	float caustic = smoothstep(0.45, 0.98, c_sum * 0.25 + 0.5);
	vec3 caustic_tint = mix(vec3(0.62, 0.95, 1.0), vec3(0.45, 0.36, 0.52), is_opaque);
	base_col += caustic_tint * caustic * (1.0 - is_magma) * mix(0.28, 0.10, is_opaque) * (1.0 - freeze * 0.65);

	// 4) Klei/Liquid 2-layer rising bubbles (_AirBubbles_Sample1 & _AirBubbles_Sample2)
	vec2 b_uv1 = dist_wp * (0.42 * BUB1_SIZE) + vec2(sin(time_sec + wp.y * 0.6) * 0.05, time_sec * 0.22 * BUB1_SPEED);
	vec2 b_uv2 = dist_wp * (0.42 * BUB2_SIZE) + vec2(cos(time_sec * 1.3 + wp.x * 0.5) * 0.06, time_sec * 0.22 * BUB2_SPEED);
	vec4 bub1 = texture(liquid_bubbles_tex, b_uv1);
	vec4 bub2 = texture(liquid_bubbles_tex, b_uv2);
	float bub_boost = mix(0.65, 2.35, boil);
	float bub_a = (bub1.a * BUB1_OPACITY + bub2.a * BUB2_OPACITY) * bub_boost * (1.0 - freeze);
	// Klei/Bubbles specular highlight (alpha > 0.7 -> white rim)
	vec3 bub_col = mix(bub1.rgb + bub2.rgb, vec3(1.0), step(0.7, max(bub1.a, bub2.a)));
	base_col = mix(base_col, bub_col, clamp(bub_a, 0.0, 0.72));

	// 5) Molten magma convection (_HeatFrequency=0.45, _HeatSpeed=3.8, _MoltenMetalColor)
	if (is_magma > 0.5) {
		float m1 = sin(dist_wp.x * HEAT_FREQ * 4.5 + time_sec * HEAT_SPEED * 0.65 + n_vec.x * 2.5);
		float m2 = cos(dist_wp.y * HEAT_FREQ * 5.2 - time_sec * HEAT_SPEED * 0.48 + n_vec.y * 2.5);
		float crust = smoothstep(0.15, 0.85, (m1 * m2) * 0.5 + 0.5);
		base_col = mix(vec3(0.86, 0.22, 0.03), MOLTEN_COLOR, crust * 0.82);
	}

	// 6) Freezing crystallization override (_FreezeOverride_SolidColorStrength=0.4)
	if (freeze > 0.05) {
		float ice_grain = smoothstep(0.45, 0.92, texture(normal_noise_tex, wp * 0.55).b);
		base_col = mix(base_col, vec3(0.76, 0.94, 1.0), freeze * FREEZE_SOLID_STR * (0.65 + 0.35 * ice_grain));
	}

	// 7) Crisp Klei surface meniscus highlight + specular foam ribbon
	if (has_above < 0.5) {
		float d_surf = cell_uv.y - surface_y;
		float foam = 1.0 - smoothstep(0.0, 0.11, d_surf);
		float sub_rim = 1.0 - smoothstep(0.08, 0.24, d_surf);
		vec3 foam_col = is_magma > 0.5 ? vec3(1.0, 0.94, 0.58) : mix(liq.rgb * 1.55 + vec3(0.32, 0.42, 0.46), vec3(0.95, 0.99, 1.0), 0.58);
		base_col = mix(base_col, foam_col, foam * 0.92 + sub_rim * 0.22);
	}

	float final_a = mix(WATER_OPACITY, OPAQUE_OPACITY, is_opaque);
	final_a = clamp(final_a + freeze * FREEZE_OPACITY_STR * 0.2 + boil * 0.08, 0.0, 0.96) * overlay_alpha;
	COLOR = vec4(base_col, final_a);
}
