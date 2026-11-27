shader_type canvas_item;

// Ported from ONI Klei/GasTest (sharedassets0:2765, mat GasTest),
// Klei/Flow (sharedassets0:2803), and Klei/PostFX/GridCompositor (sharedassets0:2770).
// Binds real Klei gasSteam01 (_GasDetailTex) & skullgas (_BadGasTex) textures plus a
// 48x32 unbreathable danger mask, sqrt(pressure) density, dual-scale 17/25 cloud parallax,
// and cursor-attenuated GridCompositor borders in analytical overlays.

uniform float time_sec = 0.0;
uniform int mode = 0; // 0=normal gas wisps, 1=gas overlay, 2=temp overlay, 3=blueprint dim
uniform vec2 cursor_cell = vec2(24.0, 16.0);

uniform sampler2D gas_detail_tex : repeat_enable, filter_linear, hint_default_white;
uniform sampler2D bad_gas_tex : repeat_enable, filter_linear, hint_default_black;
uniform sampler2D danger_tex : repeat_disable, filter_linear, hint_default_black;

// Exact Klei GasTest material constants (sharedassets2.assets)
const float GAS_ALPHA = 0.5;
const float BG_UV_SCALE = 17.0;
const float FG_UV_SCALE = 25.0;

void fragment() {
	vec2 uv = UV;
	vec2 wp = uv * vec2(48.0, 32.0);

	// Dual-scale scrolling Klei gasSteam01 detail layers (17.0 BG / 25.0 FG ratio)
	vec2 uv_bg = wp / BG_UV_SCALE * 3.8 + vec2(time_sec * 0.042, -time_sec * 0.031);
	vec2 uv_fg = wp / FG_UV_SCALE * 4.8 + vec2(-time_sec * 0.028, time_sec * 0.038);
	float det_bg = texture(gas_detail_tex, uv_bg).r;
	float det_fg = texture(gas_detail_tex, uv_fg).r;

	// Klei/GasTest triangular crossfade & squared contrast (detail * detail)
	float phase = fract(time_sec * 0.09);
	float tri = abs(0.5 - phase) * 2.0;
	float detail = mix(det_bg, det_fg, 0.35 + 0.30 * tri);
	float detail_sq = detail * detail;

	// Soft organic advection warp (Klei/Flow)
	vec2 warp = (vec2(det_bg, det_fg) - 0.5) * vec2(0.0046, 0.0064);
	vec2 warped_uv = clamp(uv + warp, vec2(0.002), vec2(0.998));
	vec4 sample_c = texture(TEXTURE, warped_uv);

	// Unbreathable gas skull-cloud mask (CO2, Chlorine, PollutedO2, Hydrogen, NatGas)
	// Note: Klei skullgas stores its skull pattern in the ALPHA channel.
	float danger = texture(danger_tex, warped_uv).r;
	vec2 bad_uv = wp * 0.34 + vec2(sin(time_sec * 0.35 + wp.y * 0.25) * 0.14, time_sec * 0.085);
	float skull = texture(bad_gas_tex, bad_uv).a;

	// Klei/PostFX/GridCompositor crisp cell borders attenuated by distance from cursor
	vec2 cell_f = fract(wp);
	float edge_x = 1.0 - smoothstep(0.0, 0.045, min(cell_f.x, 1.0 - cell_f.x));
	float edge_y = 1.0 - smoothstep(0.0, 0.045, min(cell_f.y, 1.0 - cell_f.y));
	float grid_edge = max(edge_x, edge_y);
	float cur_dist = length(wp - cursor_cell);
	float cursor_boost = 0.42 + 0.58 * clamp(1.0 - cur_dist / 10.5, 0.0, 1.0);

	if (mode == 0) {
		// Exact Klei/GasTest sqrt(pressure) density curve
		float p_sqrt = sqrt(clamp(sample_c.a, 0.0, 1.0));
		float density = smoothstep(0.06, 0.96, p_sqrt);
		float wisp = mix(0.42 + 0.58 * detail, 0.35 + 0.85 * detail_sq, 0.5);
		float skull_pat = danger * smoothstep(0.32, 0.88, skull) * 0.48;
		vec3 col = mix(sample_c.rgb * 0.86, sample_c.rgb * 1.24, detail);
		col = mix(col, col * vec3(1.18, 0.92, 0.95) + vec3(0.08, 0.02, 0.05), skull_pat);
		float a = density * (wisp * GAS_ALPHA * 1.08 + skull_pat * 0.26);
		COLOR = vec4(col, clamp(a, 0.0, 0.66));
	} else if (mode == 1) {
		// Gas Overlay: vivid breathable vs unbreathable skullgas contrast + GridCompositor
		float p_sqrt = sqrt(clamp(sample_c.a, 0.0, 1.0));
		float density = smoothstep(0.04, 0.95, p_sqrt);
		float skull_vis = danger * smoothstep(0.28, 0.85, skull);
		vec3 col = sample_c.rgb * (0.76 + 0.42 * detail) + vec3(0.10, 0.06, 0.12) * skull_vis * 0.55;
		col += vec3(0.18, 0.34, 0.42) * grid_edge * cursor_boost * 0.42;
		COLOR = vec4(col, clamp(density * 0.90 + skull_vis * 0.08 + grid_edge * 0.08 * cursor_boost, 0.0, 0.95));
	} else if (mode == 2) {
		// Thermal Overlay: Klei/Sim/Thermal contour bands + GridCompositor
		float lum = sample_c.r * 0.65 + sample_c.g * 0.35;
		float band = smoothstep(0.44, 0.50, fract(detail * 0.14 + lum * 4.8)) * 0.08;
		vec3 col = sample_c.rgb + vec3(band) + vec3(0.14, 0.18, 0.22) * grid_edge * cursor_boost * 0.38;
		COLOR = vec4(col, 0.74);
	} else {
		// Blueprint Dim + GridCompositor wireframe
		vec3 col = vec3(0.04, 0.08, 0.14) + vec3(0.14, 0.28, 0.42) * grid_edge * cursor_boost * 0.52;
		COLOR = vec4(col, 0.26 + grid_edge * 0.11 * cursor_boost);
	}
}
