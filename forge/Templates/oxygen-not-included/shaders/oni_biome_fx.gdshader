shader_type canvas_item;

// Ported from ONI Klei/PostFX/LightBufferCompositor (sharedassets0:2756):
//   - 3-Layer Spaced Out Radiation Haze (_RadHaze1/2/3Tex + inverted smoothstep noise)
//   - Boiling steam plumes (_BoilingBubblesTex)
//   - 3-Layer Hot Ember Parallax (_HotBG/MG/FG + _EmberTex)
//   - 3-Layer Cold Frost Parallax (_ColdBG/MG/FG + _FrostTex)
// Samples a 48x32 world-space FX field Sprite2D TEXTURE:
//   R = Radiation haze intensity (Spaced Out green radioactive mist)
//   G = Boiling liquid steam & rising bubble wisps
//   B = Volcanic heat-haze & rising embers (>70C / Magma)
//   A = Crystalline frost parallax shimmer (<2C Frozen biome)

uniform float time_sec = 0.0;
uniform float fx_opacity : hint_range(0.0, 1.0) = 1.0;
uniform vec2 camera_world_pos = vec2(768.0, 496.0);

uniform sampler2D bubbles_tex : repeat_enable, filter_linear, hint_default_black;
uniform sampler2D gas_detail_tex : repeat_enable, filter_linear, hint_default_white;
uniform sampler2D normal_noise_tex : repeat_enable, filter_linear, hint_default_white;

void fragment() {
	vec4 field = texture(TEXTURE, UV);
	if (field.r + field.g + field.b + field.a < 0.03) {
		discard;
	}
	vec2 wp = UV * vec2(48.0, 32.0);
	vec2 cam_p = (camera_world_pos / 32.0) * 0.04;
	vec3 col = vec3(0.0);
	float alpha = 0.0;

	// 1) Klei/PostFX/LightBufferCompositor 3-Layer Spaced Out Radiation Haze
	// Exact Klei mask: 1.0 - smoothstep(0.3, 0.6, noise(wp + vec2(t, sin(2t))))
	if (field.r > 0.04) {
		vec2 n_uv = wp * 0.14 + vec2(time_sec * 0.08, sin(time_sec * 1.4) * 0.06);
		float n_val = texture(gas_detail_tex, n_uv).r;
		float rad_mask = 1.0 - smoothstep(0.30, 0.68, n_val);
		float h1 = texture(gas_detail_tex, wp * 0.22 + vec2(time_sec * 0.05, -time_sec * 0.04)).r;
		float h2 = texture(gas_detail_tex, wp * 0.36 + vec2(-time_sec * 0.07, time_sec * 0.06) + cam_p * 0.5).r;
		float h3 = texture(bubbles_tex, wp * 0.48 + vec2(0.0, time_sec * 0.18)).a;
		float ra = field.r * ((h1 * 0.45 + h2 * 0.35) * rad_mask * 0.34 + h3 * 0.22);
		col += vec3(0.42, 0.98, 0.28) * ra;
		alpha += ra;
	}

	// 2) Boiling steam & rising bubble wisps (_BoilingBubblesTex)
	if (field.g > 0.04) {
		vec2 s1 = wp * 0.58 + vec2(sin(time_sec * 1.6 + wp.y) * 0.08, time_sec * 0.42);
		float bub = texture(bubbles_tex, s1).a;
		float steam = texture(gas_detail_tex, wp * 0.32 + vec2(0.0, time_sec * 0.26)).r;
		float ba = field.g * (bub * 0.48 + steam * 0.18);
		col += vec3(0.92, 0.97, 1.0) * ba;
		alpha += ba;
	}

	// 3) 3-Layer Hot Ember Parallax (_HotBG / _HotMG / _HotFG)
	if (field.b > 0.04) {
		vec2 e_bg = wp * 0.34 + cam_p * 0.3 + vec2(sin(time_sec + wp.y * 0.4) * 0.06, time_sec * 0.24);
		vec2 e_mg = wp * 0.56 + cam_p * 0.6 + vec2(cos(time_sec * 1.4 + wp.x * 0.3) * 0.08, time_sec * 0.38);
		vec2 e_fg = wp * 0.84 + cam_p * 1.0 + vec2(sin(time_sec * 2.1 + wp.y * 0.8) * 0.05, time_sec * 0.55);
		float sp_bg = smoothstep(0.65, 0.95, texture(bubbles_tex, e_bg).a);
		float sp_mg = smoothstep(0.58, 0.92, texture(bubbles_tex, e_mg).a);
		float sp_fg = smoothstep(0.70, 0.96, texture(normal_noise_tex, e_fg).r);
		float haze = 0.5 + 0.5 * sin(wp.y * 8.5 - time_sec * 4.2 + wp.x * 2.1);
		float spark = clamp(sp_bg * 0.45 + sp_mg * 0.55 + sp_fg * 0.35, 0.0, 1.0);
		float ea = field.b * (spark * 0.52 + haze * 0.09);
		col += mix(vec3(1.0, 0.36, 0.06), vec3(1.0, 0.88, 0.34), spark) * ea;
		alpha += ea;
	}

	// 4) 3-Layer Cold Frost Parallax (_ColdBG / _ColdMG / _ColdFG)
	if (field.a > 0.04) {
		float f_bg = texture(normal_noise_tex, wp * 0.25 + cam_p * 0.25).b;
		float f_mg = texture(normal_noise_tex, wp * 0.52 + cam_p * 0.55 + vec2(time_sec * 0.015, -time_sec * 0.01)).g;
		float f_fg = texture(gas_detail_tex, wp * 0.38 + cam_p * 0.9 + vec2(-time_sec * 0.012, time_sec * 0.018)).r;
		float crystal = smoothstep(0.56, 0.92, f_bg * 0.35 + f_mg * 0.40 + f_fg * 0.25);
		float fa = field.a * (crystal * 0.28 + 0.045);
		col += vec3(0.74, 0.95, 1.0) * fa;
		alpha += fa;
	}

	alpha = clamp(alpha * fx_opacity, 0.0, 0.68);
	COLOR = vec4(alpha > 0.001 ? col / max(alpha, 0.001) : vec3(0.0), alpha);
}
