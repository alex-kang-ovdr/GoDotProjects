shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;

// HoS M5 Procedural Additive Energy VFX Shader (GL Compatibility / WebGL2 safe)
// Dual scrolling harmonic bands + Fresnel rim + smooth life fade.

uniform vec4 primary_color : source_color = vec4(0.35, 1.0, 0.28, 1.0);
uniform vec4 secondary_color : source_color = vec4(0.92, 1.0, 0.35, 1.0);
uniform float scroll_speed : hint_range(-8.0, 8.0) = 2.6;
uniform float band_freq : hint_range(1.0, 24.0) = 8.0;
uniform float intensity : hint_range(0.2, 4.0) = 1.65;
uniform float fresnel_power : hint_range(0.3, 5.0) = 1.4;
uniform float life_fade : hint_range(0.0, 1.0) = 1.0;

void fragment() {
	float t = TIME * scroll_speed;
	float wave1 = 0.5 + 0.5 * sin(UV.y * band_freq - t * 2.2 + sin(UV.x * 6.28318 + t) * 1.1);
	float wave2 = 0.5 + 0.5 * cos(UV.x * band_freq * 0.75 + t * 1.6 - UV.y * 5.0);
	float energy = clamp(wave1 * 0.65 + wave2 * 0.55, 0.0, 1.0);

	float ndotv = abs(dot(normalize(NORMAL), normalize(VIEW)));
	float rim = pow(1.0 - clamp(ndotv, 0.0, 1.0), fresnel_power);
	float core = mix(0.45, 1.0, energy) + rim * 0.85;

	vec3 col = mix(primary_color.rgb, secondary_color.rgb, clamp(energy * 0.7 + rim * 0.5, 0.0, 1.0));
	ALBEDO = col * core * intensity;
	ALPHA = clamp((0.28 + energy * 0.45 + rim * 0.5) * life_fade, 0.0, 1.0);
}
