shader_type canvas_item;

// Ported from ONI Klei/Substance (sharedassets0:2758),
// Klei/TiledBlock (sharedassets0:2787), and
// Klei/BatchedAnimation _BuildingDamagedTex (sharedassets0:2806).
// World-space 48x32 GPU mining fracture, structural damage, loose sediment & sunlight rim pass:
//   TEXTURE (48x32, FILTER_NEAREST):
//     R = _SolidDigAmount (0..1 mining fracture progression)
//     G = _BuildingDamagedTex (0..1 structural / burst pipe damage ratio)
//     B = _FallingSolidParameters (0..1 unstable falling solid Sand/Regolith/Snow)
//     A = _ExposedToSunlightTex (0..1 direct surface solar irradiance rim)

uniform float time_sec = 0.0;
uniform float fx_opacity : hint_range(0.0, 1.0) = 1.0;
uniform sampler2D normal_noise_tex : repeat_enable, filter_linear, hint_default_white;

void fragment() {
	vec4 dm = texture(TEXTURE, UV);
	if (dm.r + dm.g + dm.b + dm.a < 0.02) {
		discard;
	}
	vec2 wp = UV * vec2(48.0, 32.0);
	vec2 cf = fract(wp);
	vec2 centered = cf - vec2(0.5);

	vec3 out_col = vec3(0.0);
	float out_a = 0.0;

	// 1) Klei/Substance _SolidDigAmount 4-stage branching rock fracture cracks
	if (dm.r > 0.02) {
		float n1 = texture(normal_noise_tex, wp * 0.42).r;
		float n2 = texture(normal_noise_tex, wp * 0.85 + vec2(0.37, 0.61)).g;
		float d_diag1 = abs((centered.x * 0.86 + centered.y * 0.52) + (n1 - 0.5) * 0.28);
		float d_diag2 = abs((centered.x * -0.64 + centered.y * 0.76) + (n2 - 0.5) * 0.26);
		float d_branch = abs((centered.x * 0.25 - centered.y * 0.92) + (n1 - n2) * 0.22);
		float reach = smoothstep(0.55, 0.02, length(centered) / max(0.18, dm.r * 0.82));
		float w_crack = 0.025 + dm.r * 0.045;
		float c1 = (1.0 - smoothstep(0.0, w_crack, d_diag1)) * reach;
		float c2 = dm.r > 0.28 ? (1.0 - smoothstep(0.0, w_crack * 0.9, d_diag2)) * reach : 0.0;
		float c3 = dm.r > 0.58 ? (1.0 - smoothstep(0.0, w_crack * 0.8, d_branch)) * reach : 0.0;
		float crack = clamp(max(c1, max(c2, c3)), 0.0, 1.0);
		vec3 fissure_col = mix(vec3(0.04, 0.03, 0.02), vec3(1.0, 0.72, 0.24), dm.r * 0.42);
		float ca = crack * (0.62 + 0.34 * dm.r);
		out_col = mix(out_col, fissure_col, ca);
		out_a = max(out_a, ca);
	}

	// 2) Klei/BatchedAnimation _BuildingDamagedTex structural scorch cracks & warning rim
	if (dm.g > 0.03) {
		float nd = texture(normal_noise_tex, wp * 0.65 + vec2(0.19, 0.44)).b;
		float sc_line = abs((centered.x - centered.y * 0.8) + (nd - 0.5) * 0.32);
		float scorch = (1.0 - smoothstep(0.0, 0.055, sc_line)) * step(length(centered), 0.44);
		float pulse = 0.60 + 0.40 * sin(time_sec * 7.5 + wp.x);
		float edge = 1.0 - smoothstep(0.0, 0.09, min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y)));
		float da = clamp(scorch * 0.65 + edge * dm.g * 0.48 * pulse, 0.0, 0.82);
		vec3 dmg_col = mix(vec3(0.16, 0.05, 0.04), vec3(1.0, 0.28, 0.18), edge * pulse);
		out_col = mix(out_col, dmg_col, da);
		out_a = max(out_a, da);
	}

	// 3) Klei/Substance _FallingSolidParameters granular shimmer on unstable Sand/Regolith/Snow
	if (dm.b > 0.05) {
		float grain = texture(normal_noise_tex, vec2(wp.x * 0.5, wp.y * 0.5 - time_sec * 0.35)).r;
		float speck = smoothstep(0.68, 0.92, grain) * dm.b * 0.30;
		out_col += vec3(1.0, 0.88, 0.58) * speck;
		out_a = max(out_a, speck);
	}

	// 4) Klei/TiledBlock _ExposedToSunlightTex warm golden-white top surface irradiance
	if (dm.a > 0.04 && cf.y < 0.28) {
		float sun_band = (1.0 - smoothstep(0.0, 0.28, cf.y)) * dm.a * 0.34;
		out_col += vec3(1.0, 0.96, 0.78) * sun_band;
		out_a = max(out_a, sun_band);
	}

	COLOR = vec4(out_col, clamp(out_a * fx_opacity, 0.0, 0.88));
}
