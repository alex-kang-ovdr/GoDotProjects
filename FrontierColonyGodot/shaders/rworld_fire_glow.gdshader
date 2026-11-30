shader_type canvas_item;
render_mode blend_add;

// Reconstructed from RimWorld Custom/Mote glow distorted.shader
// (_distortionScrollSpeed = (0.15, 0.15), _distortionScale = 0.2, _distortionIntensity = 0.3)
// + RimWorld.Fire (MinFireSize=0.1, MaxFireSize=1.75, FireBaseGrowthPerTick=0.00055)

uniform vec4 core_color : source_color = vec4(1.0, 0.96, 0.70, 1.0);
uniform vec4 mid_color : source_color = vec4(1.0, 0.48, 0.10, 0.95);
uniform vec4 outer_color : source_color = vec4(0.86, 0.16, 0.04, 0.75);
uniform float game_seconds = 0.0;
uniform float fire_intensity : hint_range(0.1, 2.0) = 1.0;

float hash21(vec2 p) {
	p = fract(p * vec2(127.1, 311.7));
	p += dot(p, p + 19.19);
	return fract(p.x * p.y);
}

float noise2(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
		mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
		f.y
	);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float t = game_seconds * 3.8;

	// Upward turbulent distortion matching _distortionScrollSpeed & _distortionIntensity
	float n1 = noise2(vec2(UV.x * 4.5, UV.y * 5.2 + t * 0.85));
	float n2 = noise2(vec2(UV.x * 9.5 + 1.7, UV.y * 9.0 + t * 1.45));
	float turb = (n1 * 0.65 + n2 * 0.35) - 0.5;

	// Tapered flame silhouette (wider at base, licking tongues at top)
	float y_norm = clamp(1.0 - UV.y, 0.0, 1.0);
	float x_shifted = p.x + turb * (0.35 + y_norm * 0.42);
	float radius = length(vec2(x_shifted * (1.05 + y_norm * 0.65), (p.y - 0.14) * 1.02));
	float flame = smoothstep(0.95, 0.18, radius + turb * 0.26);

	// Soft radial warm heat halo around the flame
	float halo = exp(-dot(p, p) * 2.6) * 0.48;

	vec3 col = mix(outer_color.rgb, mid_color.rgb, smoothstep(0.15, 0.58, flame));
	col = mix(col, core_color.rgb, smoothstep(0.62, 0.92, flame));
	col += mid_color.rgb * halo * 0.72;

	float flicker = 0.86 + 0.14 * sin(t * 2.7 + n1 * 6.28);
	float alpha = clamp((flame * 0.92 + halo * 0.55) * flicker * fire_intensity, 0.0, 1.0);
	COLOR = vec4(col * alpha, alpha);
}
