shader_type canvas_item;

// Ported from ONI Hidden/ColorCorrection3DLut (sharedassets2:85)
// and Klei/PostFX/LightBufferCompositor screen-space framing pass.
// Placed as the FIRST child of _ui_root (before HUD panels), so hint_screen_texture
// grades ONLY the 2D game world using real Klei cc_day_desat (256x16) & cc_night (256x16)
// unwrapped 16x16x16 3D LUTs blended by day/night cycle, leaving HUD text razor sharp.

uniform float time_sec : hint_range(0.0, 100000.0) = 0.0;
uniform int overlay_mode = 0; // 0=normal, 1=gas, 2=temp, 3=pipe, 4=germ, 5=rad, 6=other
uniform float avg_oxygen : hint_range(0.0, 3.0) = 1.0;
uniform float night_blend : hint_range(0.0, 1.0) = 0.0;
uniform float lut_strength : hint_range(0.0, 1.0) = 0.34;

uniform sampler2D screen_tex : hint_screen_texture, filter_linear;
uniform sampler2D lut_day_tex : repeat_disable, filter_linear, hint_default_white;
uniform sampler2D lut_night_tex : repeat_disable, filter_linear, hint_default_white;

vec3 sample_klei_lut(sampler2D lut, vec3 c) {
	vec3 cl = clamp(c, vec3(0.0), vec3(1.0));
	float b_scaled = cl.b * 15.0;
	float b0 = floor(b_scaled);
	float b1 = min(b0 + 1.0, 15.0);
	float bf = b_scaled - b0;
	float u_in = (cl.r * 15.0 + 0.5) / 256.0;
	float v = (cl.g * 15.0 + 0.5) / 16.0;
	vec3 s0 = texture(lut, vec2(b0 / 16.0 + u_in, v)).rgb;
	vec3 s1 = texture(lut, vec2(b1 / 16.0 + u_in, v)).rgb;
	return mix(s0, s1, bf);
}

void fragment() {
	vec2 uv = UV;
	vec3 scene = texture(screen_tex, SCREEN_UV).rgb;

	// 1) Hidden/ColorCorrection3DLut: blend cc_day_desat & cc_night by _TimeOfDay
	vec3 day_c = sample_klei_lut(lut_day_tex, scene);
	vec3 night_c = sample_klei_lut(lut_night_tex, scene);
	vec3 graded = mix(day_c, night_c, clamp(night_blend, 0.0, 1.0));
	// Apply subtle LUT grading in normal view (reduced during analytical overlays so heatmap colors stay exact)
	float eff_lut = overlay_mode == 0 ? lut_strength : (lut_strength * 0.25);
	vec3 out_col = mix(scene, graded, eff_lut);

	// 2) Subterranean framing vignette & overlay-specific edge accent
	vec2 centered = uv - vec2(0.5);
	float dist = length(centered);
	float vig = smoothstep(0.46, 0.94, dist);

	vec3 vig_tint = vec3(0.03, 0.05, 0.09);
	float vig_alpha = vig * 0.22;

	if (overlay_mode == 1) {
		vig_tint = vec3(0.04, 0.14, 0.22);
		vig_alpha = vig * 0.18;
	} else if (overlay_mode == 2) {
		float wave = sin(uv.y * 110.0 - time_sec * 2.8) * 0.5 + 0.5;
		vig_tint = mix(vec3(0.18, 0.08, 0.05), vec3(0.95, 0.58, 0.22), wave * 0.25);
		vig_alpha = vig * 0.15 + wave * 0.018;
	} else if (overlay_mode == 3) {
		vig_tint = vec3(0.04, 0.10, 0.18);
		vig_alpha = vig * 0.22;
	} else if (overlay_mode == 4) {
		vig_tint = vec3(0.06, 0.22, 0.08);
		vig_alpha = vig * 0.20;
	} else if (overlay_mode == 5) {
		float scan = sin(uv.y * 95.0 + time_sec * 3.4) * 0.5 + 0.5;
		vig_tint = mix(vec3(0.05, 0.22, 0.06), vec3(0.42, 0.96, 0.24), scan * 0.20);
		vig_alpha = vig * 0.20 + scan * 0.016;
	} else if (overlay_mode == 0 && avg_oxygen < 0.35) {
		// Subtle low-oxygen pulse at extreme edges
		float pulse = 0.5 + 0.5 * sin(time_sec * 3.0);
		vig_tint = mix(vig_tint, vec3(0.32, 0.06, 0.08), (0.35 - avg_oxygen) * 1.8 * pulse);
	}

	out_col = mix(out_col, vig_tint, clamp(vig_alpha, 0.0, 0.32));
	COLOR = vec4(out_col, 1.0);
}
