shader_type canvas_item;

// Reconstructed from RimWorld Custom/Sun shadow.shader + Custom/Edge shadow.shader
// + RimWorld.GenCelestial (ShadowDayNightThreshold=0.6, ShadowGlowLerpSpan=0.15, ShadowMaxLengthDay=15)

uniform float sun_angle = 0.65;
uniform float sun_glow : hint_range(0.0, 1.0) = 0.85;
uniform float shadow_strength : hint_range(0.0, 1.0) = 0.45;
uniform vec4 sun_tint : source_color = vec4(1.0, 0.86, 0.58, 1.0);
uniform vec4 shadow_tint : source_color = vec4(0.06, 0.09, 0.16, 1.0);
uniform float game_seconds = 0.0;

void fragment() {
	vec2 uv = UV;
	vec2 p = uv - vec2(0.5);

	// Directional solar vector from GenCelestial
	vec2 sun_dir = vec2(cos(sun_angle), sin(sun_angle));
	float proj = dot(p, sun_dir);

	// Subtle golden-hour directional sunbeam shafts on the lit side + shadow falloff on the opposite side
	float shaft_wave = 0.5 + 0.5 * sin((dot(uv, vec2(-sun_dir.y, sun_dir.x)) * 18.0) + game_seconds * 0.25);
	float sun_side = smoothstep(-0.15, 0.65, proj) * sun_glow;
	float shafts = sun_side * (0.20 + 0.80 * pow(shaft_wave, 2.2)) * shadow_strength * 0.26;

	// Edge shadow vignette (Custom/Edge shadow.shader)
	float edge_dist = length(p * vec2(1.18, 1.25));
	float edge_vig = smoothstep(0.42, 0.96, edge_dist) * (0.22 + (1.0 - sun_glow) * 0.28) * shadow_strength;
	float cast_shadow = smoothstep(0.08, -0.62, proj) * shadow_strength * 0.22;

	float dark_a = clamp(edge_vig + cast_shadow, 0.0, 0.46);
	vec3 col = mix(shadow_tint.rgb, sun_tint.rgb, clamp(shafts * 3.2, 0.0, 1.0));
	float alpha = clamp(max(dark_a, shafts), 0.0, 0.48);

	COLOR = vec4(col, alpha);
}
