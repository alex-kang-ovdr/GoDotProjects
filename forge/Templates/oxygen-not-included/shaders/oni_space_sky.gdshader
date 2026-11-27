shader_type canvas_item;

// Ported from ONI Klei/Stars (sharedassets0:2766, mat Stars_Surface)
// and Klei/NorthernLights (sharedassets0:2799, mat NorthernLights).
// Renders deep-space parallax starfield (3 depth octaves + day/night sky gradient +
// rocket in-flight star streaks) and undulating emerald/cyan aurora curtains above the asteroid.

uniform float time_sec = 0.0;
uniform float time_of_day : hint_range(0.0, 1.0) = 0.35; // 0=dawn, 0.4=noon, 0.85+=night
uniform float solar_factor : hint_range(0.0, 1.0) = 0.8;
uniform float rocket_travel : hint_range(0.0, 1.0) = 0.0;
uniform vec2 camera_world_pos = vec2(768.0, 496.0);

uniform sampler2D stars_night_tex : repeat_enable, filter_linear, hint_default_black;
uniform sampler2D stars_travel_tex : repeat_enable, filter_linear, hint_default_black;
uniform sampler2D aurora_0_tex : repeat_enable, filter_linear, hint_default_black;
uniform sampler2D aurora_1_tex : repeat_enable, filter_linear, hint_default_black;

// Exact Klei NorthernLights material parameters (sharedassets2.assets)
const float NL_FREQUENCY = 2.5;
const float NL_INSTANCE_COUNT = 1.1;
const float NL_RANGE = 0.06;
const float NL_SPEED_Y = 0.01;
const float NL_VARIANT_SPEED = 0.55;
const float NL_Y_EDGE_LIMITS = 0.2;
const float NL_MAX_OPACITY = 0.28;
const float NL_OPACITY_MULT = 0.86;

// Exact Klei Stars_Surface material parameters
const float STAR_PARALLAX_0 = 0.01;
const float STAR_PARALLAX_1 = 0.02;

void fragment() {
	vec2 uv = UV;
	// Normalized camera parallax offset
	vec2 cam_norm = camera_world_pos / vec2(1536.0, 1024.0);

	// 1) Deep space / surface sky gradient driven by day/night cycle (_TimeOfDay.y)
	float night_amt = clamp(1.0 - solar_factor * 0.78, 0.22, 1.0);
	vec3 sky_top = mix(vec3(0.020, 0.036, 0.095), vec3(0.012, 0.018, 0.052), night_amt);
	vec3 sky_bot = mix(vec3(0.055, 0.095, 0.195), vec3(0.028, 0.040, 0.095), night_amt);
	vec3 col = mix(sky_top, sky_bot, smoothstep(0.0, 1.0, uv.y));

	// Subtle nebula cloud glow
	float neb1 = sin(uv.x * 5.2 + 0.8) * cos(uv.y * 3.8 - 0.5);
	float neb2 = sin(uv.x * 9.5 - uv.y * 4.2 + time_sec * 0.04);
	col += vec3(0.05, 0.09, 0.18) * clamp(neb1 * 0.5 + 0.5, 0.0, 1.0) * 0.45;
	col += vec3(0.09, 0.04, 0.14) * clamp(neb2 * 0.5 + 0.5, 0.0, 1.0) * 0.30;

	// 2) Klei/Stars 3-layer parallax starfield using original Klei Stars texture
	vec2 aspect_uv = vec2(uv.x * 2.8, uv.y * 1.15);
	vec2 st_uv0 = aspect_uv * 2.1 + cam_norm * STAR_PARALLAX_0 * 6.0;
	vec2 st_uv1 = aspect_uv * 1.35 + cam_norm * STAR_PARALLAX_1 * 9.0 + vec2(0.37, 0.19);
	vec2 st_uv2 = aspect_uv * 0.90 + cam_norm * (STAR_PARALLAX_1 * 1.6) * 10.0 + vec2(0.71, 0.53);

	vec4 s0 = texture(stars_night_tex, st_uv0);
	vec4 s1 = texture(stars_night_tex, st_uv1);
	vec4 s2 = texture(stars_night_tex, st_uv2);

	float tw0 = 0.65 + 0.35 * sin(time_sec * 1.9 + uv.x * 41.0 + uv.y * 23.0);
	float tw1 = 0.60 + 0.40 * sin(time_sec * 2.7 + uv.x * 29.0 - uv.y * 37.0);
	float tw2 = 0.70 + 0.30 * cos(time_sec * 1.3 - uv.x * 17.0 + uv.y * 31.0);

	float star_vis = mix(0.55, 1.0, night_amt);
	col += vec3(0.76, 0.88, 1.0) * smoothstep(0.18, 0.92, s0.a) * tw0 * 0.62 * star_vis;
	col += vec3(0.92, 0.96, 1.0) * smoothstep(0.14, 0.90, s1.a) * tw1 * 0.90 * star_vis;
	col += vec3(1.0, 0.91, 0.74) * smoothstep(0.16, 0.92, s2.a) * tw2 * 1.05 * star_vis;

	// 3) Klei/Stars rocket flight traveling streaks (_EnableStarTravelling)
	if (rocket_travel > 0.01) {
		vec2 tr_uv = vec2(aspect_uv.x * 1.8, aspect_uv.y * 1.2 - time_sec * 1.8);
		vec4 tr = texture(stars_travel_tex, tr_uv);
		col += vec3(0.72, 0.92, 1.0) * tr.a * 2.2 * rocket_travel;
	}

	// 4) Klei/NorthernLights exact sine-warped aurora curtains (space_ceres01 / space_ceres02)
	// Map visible upper-to-horizon space band (uv.y 0.32..0.98) so undulating emerald ribbons sweep behind the rocket
	float band_y = clamp((uv.y - 0.32) / 0.66, 0.0, 1.0);
	float wave_phase = (uv.x * NL_INSTANCE_COUNT - time_sec * NL_SPEED_Y) * NL_FREQUENCY * 6.2831853;
	float aurora_y = clamp(band_y + sin(wave_phase) * NL_RANGE * 1.5, 0.0, 1.0);
	vec2 a_uv0 = vec2(uv.x * NL_INSTANCE_COUNT * 2.0 + cam_norm.x * 0.04, aurora_y);
	vec2 a_uv1 = vec2(uv.x * NL_INSTANCE_COUNT * 2.0 + cam_norm.x * 0.04 + 0.24, clamp(aurora_y + cos(wave_phase * 0.72) * 0.045, 0.0, 1.0));

	vec4 au0 = texture(aurora_0_tex, a_uv0);
	vec4 au1 = texture(aurora_1_tex, a_uv1);
	float v_blend = sin(uv.x * 3.1415926 * NL_INSTANCE_COUNT + time_sec * NL_VARIANT_SPEED) * 0.5 + 0.5;
	vec4 au = mix(au0, au1, v_blend);

	// Soft vertical curtain shimmer + edge fade (_Y_edge_Limits = 0.2)
	float curtain_wave = 0.55 + 0.45 * sin(uv.x * 18.0 + sin(uv.x * 5.0 + time_sec * 0.4) * 2.2 - time_sec * 0.65);
	float y_fade = smoothstep(0.0, NL_Y_EDGE_LIMITS, band_y) * smoothstep(1.0, 1.0 - NL_Y_EDGE_LIMITS, band_y);
	float au_alpha = min((au.a * 1.35 + curtain_wave * 0.16 * y_fade) * NL_OPACITY_MULT * y_fade, NL_MAX_OPACITY * 2.15) * mix(0.85, 1.25, night_amt);
	vec3 au_tint = mix(vec3(0.16, 0.98, 0.68), vec3(0.28, 0.74, 1.0), sin(uv.x * 4.5 + time_sec * 0.35) * 0.5 + 0.5);
	col += (au.rgb * 0.90 + au_tint * 0.55) * au_alpha * 1.65;

	COLOR = vec4(col, 1.0);
}
