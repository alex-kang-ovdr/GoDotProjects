shader_type canvas_item;
render_mode blend_add;

// Ported from ONI Klei/ConduitBall (sharedassets0:2798),
// Klei/PostFX/SimDebugViewCompositor (sharedassets0:2804), and
// Klei/PostFX/Range (sharedassets0:2782).
// World-space 48x32 GPU utility conduit & circuit energy flow pulse pass:
//   TEXTURE (48x32, FILTER_NEAREST):
//     R = Liquid conduit flow (0..1; >0.75 = hot/hydrocarbon tint)
//     G = Gas conduit flow (0..1; >0.75 = hydrogen/methane tint)
//     B = Power wire load (0.05..0.75 energized pulse, >0.82 overloaded arc-fault)
//     A = Logic wire signal (0.35 = standby RED, 0.90 = active GREEN)

uniform float time_sec = 0.0;
uniform float fx_intensity : hint_range(0.0, 1.2) = 0.22;

void fragment() {
	vec4 fl = texture(TEXTURE, UV);
	if (fl.r + fl.g + fl.b + fl.a < 0.03) {
		discard;
	}
	vec2 wp = UV * vec2(48.0, 32.0);
	vec2 cf = fract(wp);
	float center_d = length(cf - vec2(0.5));
	float core_mask = 1.0 - smoothstep(0.06, 0.42, center_d);

	vec3 col = vec3(0.0);

	// 1) Liquid conduit directional travelling wave
	if (fl.r > 0.04) {
		float l_wave = pow(0.5 + 0.5 * sin((wp.x + wp.y) * 3.14159 - time_sec * 4.2), 3.0);
		vec3 l_col = fl.r > 0.72 ? vec3(1.0, 0.66, 0.22) : vec3(0.28, 0.82, 1.0);
		col += l_col * core_mask * l_wave * min(fl.r, 1.0) * 0.65;
	}

	// 2) Gas conduit directional travelling wave
	if (fl.g > 0.04) {
		float g_wave = pow(0.5 + 0.5 * sin((wp.x - wp.y) * 3.14159 - time_sec * 5.0), 3.0);
		vec3 g_col = fl.g > 0.72 ? vec3(0.94, 0.52, 0.96) : vec3(0.42, 0.98, 0.84);
		col += g_col * core_mask * g_wave * min(fl.g, 1.0) * 0.62;
	}

	// 3) Power wire electron surge / overload arc-fault shimmer
	if (fl.b > 0.04) {
		if (fl.b > 0.82) {
			float arc = 0.55 + 0.45 * sin(time_sec * 18.0 + wp.x * 5.0);
			col += vec3(1.0, 0.22, 0.18) * core_mask * arc * 0.95;
		} else {
			float p_wave = pow(0.5 + 0.5 * sin((wp.x + wp.y * 0.5) * 4.0 - time_sec * 6.5), 4.0);
			col += vec3(1.0, 0.88, 0.34) * core_mask * p_wave * (0.35 + fl.b * 0.65);
		}
	}

	// 4) Automation logic ribbon signal pulse
	if (fl.a > 0.15) {
		float sig_pulse = 0.72 + 0.28 * sin(time_sec * 5.5 - wp.x * 1.8);
		vec3 sig_col = fl.a > 0.65 ? vec3(0.24, 1.0, 0.52) : vec3(1.0, 0.24, 0.30);
		col += sig_col * core_mask * sig_pulse * 0.48;
	}

	COLOR = vec4(col * fx_intensity, 1.0);
}
