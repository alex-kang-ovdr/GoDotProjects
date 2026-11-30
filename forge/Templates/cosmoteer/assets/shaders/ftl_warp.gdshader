shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shaders:
//   - Data/ships/common/ftl_distortion.shader
//   - Data/ships/common/ftl_light_speed.shader (OFFSET_EXPONENT = 2.5)
//   - Data/ships/terran/hyperdrive_beacon/hyperdrive_beacon.shader (polar rings + 3-layer scroll)
// Verified via morluto/rea against Cosmoteer.Ships.Parts.Ftl.FtlManager & FtlBeacon.

uniform vec4 bright_color : source_color = vec4(0.68, 0.96, 1.0, 1.0);
uniform vec4 dark_color : source_color = vec4(0.18, 0.42, 0.96, 1.0);
uniform float progress : hint_range(0.0, 1.0) = 0.35;
uniform float mode : hint_range(0.0, 1.0) = 0.0; // 0 = FTL Warp Jump burst, 1 = Hyperdrive Beacon harmonic field
uniform float intensity : hint_range(0.0, 2.0) = 1.0;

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

void fragment() {
	vec2 c = (UV - vec2(0.5)) * 2.0;
	float r = length(c);
	float ang = atan(c.y, c.x) / 6.2831853;

	if (mode > 0.5) {
		// Exact Cosmoteer hyperdrive_beacon.shader polar harmonic rings + 3-layer scrolling noise
		float anim_t = 0.15 * 6.2831853 * TIME;
		float rings = 0.5 + 0.5 * cos((r * 6.0 * 3.14159265) + (anim_t * -4.0));
		float n1 = vnoise(vec2(ang * 8.0 + TIME * 0.08, r * 3.5 - TIME * 0.33));
		float n2 = vnoise(vec2(ang * 12.0 + TIME * 0.33, r * 4.5 - TIME * 0.08));
		float n3 = vnoise(vec2(ang * 6.0 - TIME * 0.25, r * 5.0 - TIME * 0.10));
		float swirl = (n1 * 0.4 + n2 * 0.35 + n3 * 0.25);
		float outer_fade = smoothstep(1.0, 0.18, r) * smoothstep(0.04, 0.22, r);
		float band = pow(clamp(rings * 0.65 + swirl * 0.55, 0.0, 1.0), 1.65) * outer_fade;
		float core_ring = exp(-pow((r - 0.34) * 10.0, 2.0)) * (0.75 + 0.25 * sin(TIME * 6.0));
		vec3 col = mix(dark_color.rgb, bright_color.rgb, clamp(band + core_ring, 0.0, 1.0));
		float alpha = clamp((band * 0.82 + core_ring * 0.72) * intensity, 0.0, 1.0);
		COLOR = vec4(col * intensity, alpha);
	} else {
		// FTL jump distortion + light-speed streak stretch (ftl_distortion.shader + ftl_light_speed.shader exponent 2.5)
		float ring_r = mix(0.12, 0.94, progress);
		float ring = exp(-pow((r - ring_r) * 11.0, 2.0));
		float inner_warp = exp(-r * r * (3.2 + 4.0 * progress)) * (1.0 - progress * 0.7);
		// Light-speed streak along local X with OFFSET_EXPONENT = 2.5 stretch falloff
		float streak_y = exp(-abs(c.y) * (8.0 + 10.0 * progress));
		float streak_x = pow(clamp(1.0 - abs(c.x) * 0.85, 0.0, 1.0), 2.5);
		float streaks = streak_y * streak_x * (0.85 + 0.35 * sin(TIME * 32.0));
		float n = vnoise(vec2(ang * 14.0, r * 8.0 - progress * 6.0));
		float fade = (1.0 - smoothstep(0.72, 1.0, progress)) * smoothstep(1.0, 0.85, r);
		vec3 col = mix(dark_color.rgb, bright_color.rgb, clamp(ring * 0.8 + streaks + inner_warp, 0.0, 1.0));
		col += bright_color.rgb * (ring * 0.65 + streaks * 0.95);
		float alpha = clamp((ring * (0.65 + 0.35 * n) + inner_warp * 0.6 + streaks * 0.85) * fade * intensity, 0.0, 1.0);
		COLOR = vec4(col * fade * intensity, alpha);
	}
}
