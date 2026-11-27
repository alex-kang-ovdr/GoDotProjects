shader_type canvas_item;

// Ported from ONI Klei/Stipple (sharedassets0:2800),
// Klei/PostFX/ScannerNetwork (sharedassets0:2764), and
// Klei/PostFX/SkyVisibility (sharedassets0:2773).
// World-space 48x32 GPU analytical overlay FX sprite:
//   overlay_kind:
//     0 = off (or SkyVisibility cone when scanner/telescope selected -> R=clear, G=occluded)
//     1 = Germ Stipple Cloud (R=FoodPoisoning, G=SlimeLung density -> Klei/Stipple organic dots)
//     2 = Radiation Cherenkov Waves (R=rad density -> pulsing nuclear green concentric ripples)

uniform float time_sec = 0.0;
uniform int overlay_kind = 0;

uniform sampler2D stipple_tex : repeat_enable, filter_linear, hint_default_white;
uniform sampler2D detail_tex : repeat_enable, filter_linear, hint_default_white;

void fragment() {
	vec4 f = texture(TEXTURE, UV);
	vec2 wp = UV * vec2(48.0, 32.0);
	vec2 cell_f = fract(wp);

	if (overlay_kind == 0) {
		// Klei/PostFX/ScannerNetwork & SkyVisibility diagonal hatch + dashed border
		// R = clear sky column, G = occluded column
		float clear_v = f.r;
		float occ_v = f.g;
		if (clear_v + occ_v < 0.05) {
			discard;
		}
		// Exact Klei diagonal stripe: fract(wp.x + wp.y - 0.9) < 0.2
		float hatch = step(fract(wp.x + wp.y - 0.9 - time_sec * 0.35), 0.22);
		// Exact Klei dashed cell edge: min(|f - 0.25|, |f - 0.75|) < 0.125
		float dash_x = step(min(abs(cell_f.x - 0.25), abs(cell_f.x - 0.75)), 0.125);
		float dash_y = step(min(abs(cell_f.y - 0.25), abs(cell_f.y - 0.75)), 0.125);
		float border = max(
			step(min(cell_f.x, 1.0 - cell_f.x), 0.06) * dash_y,
			step(min(cell_f.y, 1.0 - cell_f.y), 0.06) * dash_x
		);
		vec3 col_ok = vec3(0.24, 0.98, 0.66);
		vec3 col_blk = vec3(1.0, 0.28, 0.26);
		vec3 col = occ_v > clear_v ? col_blk : col_ok;
		float mask = max(clear_v, occ_v);
		float a = mask * (0.14 + hatch * 0.20 + border * 0.34);
		COLOR = vec4(col, clamp(a, 0.0, 0.62));
	} else if (overlay_kind == 1) {
		// Klei/Stipple Germ Cloud: organic swirling spore stipple cutoff
		float fp = f.r;
		float sl = f.g;
		float dens = max(fp, sl);
		if (dens < 0.03) {
			discard;
		}
		vec2 s_uv1 = wp * 0.52 + vec2(sin(time_sec * 0.7 + wp.y * 0.4) * 0.18, -time_sec * 0.16);
		vec2 s_uv2 = wp * 0.88 + vec2(time_sec * 0.14, cos(time_sec * 0.9 + wp.x * 0.4) * 0.15);
		float st_a = texture(stipple_tex, s_uv1).a;
		float dt_r = texture(detail_tex, s_uv2).r;
		// Exact Klei/Stipple cutoff formula: stipple - (1.0 - src_a)
		float cut = clamp(st_a * 0.65 + dt_r * 0.55 - (1.0 - dens), 0.0, 1.0);
		float dots = smoothstep(0.08, 0.55, cut);
		vec3 gcol = mix(vec3(0.28, 0.96, 0.42), vec3(0.84, 0.98, 0.22), sl / max(fp + sl, 0.001));
		COLOR = vec4(gcol * (0.85 + 0.35 * dots), clamp(dens * 0.24 + dots * 0.62, 0.0, 0.84));
	} else {
		// Spaced Out Radiation Cherenkov Overlay
		float rv = f.r;
		if (rv < 0.03) {
			discard;
		}
		float wave = sin(wp.x * 1.4 + wp.y * 1.4 - time_sec * 3.6) * 0.5 + 0.5;
		float grain = texture(detail_tex, wp * 0.36 + vec2(time_sec * 0.12, -time_sec * 0.09)).r;
		float pulse = 0.72 + 0.28 * sin(time_sec * 4.2 + wp.x * 0.6 - wp.y * 0.6);
		vec3 low_c = vec3(0.18, 0.90, 0.36);
		vec3 high_c = vec3(0.82, 1.0, 0.24);
		vec3 rcol = mix(low_c, high_c, smoothstep(0.2, 0.85, rv));
		float scan = smoothstep(0.65, 0.98, wave * 0.6 + grain * 0.4);
		COLOR = vec4(rcol * (0.88 + 0.28 * scan), clamp(rv * 0.52 * pulse + scan * rv * 0.22, 0.0, 0.78));
	}
}
