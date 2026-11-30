shader_type canvas_item;
render_mode blend_add;

// Reconstructed from RimWorld Custom/Mote glow beam.shader
// (_ScrollSpeedA=0.1, _ScrollSpeedB=0.1, _Intensity, _AgeSecs)
// + RimWorld.PowerBeam (Radius = 15, FiresStartedPerTick = 4)

uniform vec4 beam_core_color : source_color = vec4(1.0, 0.97, 0.86, 1.0);
uniform vec4 beam_outer_color : source_color = vec4(1.0, 0.64, 0.20, 0.92);
uniform float game_seconds = 0.0;
uniform float beam_intensity : hint_range(0.0, 2.0) = 1.25;
uniform float mode_shockwave : hint_range(0.0, 1.0) = 0.0;

float hash21(vec2 p) {
	p = fract(p * vec2(419.2, 371.9));
	p += dot(p, p + 27.4);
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
	float t = game_seconds;

	if (mode_shockwave > 0.5) {
		// Concentric orbital impact / Antigrain shockwave ring
		vec2 p = UV * 2.0 - 1.0;
		float d = length(p);
		if (d > 1.0) {
			discard;
		}
		float ring1 = exp(-pow((d - 0.78) * 11.0, 2.0));
		float ring2 = exp(-pow((d - 0.52) * 14.0, 2.0)) * 0.55;
		float core = exp(-d * d * 5.2) * 0.85;
		float streaks = 0.72 + 0.28 * noise2(vec2(atan(p.y, p.x) * 4.0, d * 10.0 - t * 4.5));
		vec3 col = beam_outer_color.rgb * (ring1 + ring2) * streaks + beam_core_color.rgb * (core + ring1 * 0.65);
		float alpha = clamp((ring1 * 0.95 + ring2 * 0.65 + core * 0.85) * beam_intensity, 0.0, 1.0);
		COLOR = vec4(col * alpha, alpha);
	} else {
		// Vertical orbital PowerBeam plasma shaft (dual-scrolling noise matching _ExtraTexA/_ExtraTexB)
		float x = abs(UV.x * 2.0 - 1.0);
		float core = exp(-x * x * 18.0);
		float aura = exp(-x * x * 3.4);
		float sA = noise2(vec2(UV.x * 8.0, UV.y * 12.0 - t * 5.5));
		float sB = noise2(vec2(UV.x * 16.0 + 3.1, UV.y * 22.0 - t * 8.2));
		float plasma = 0.65 + 0.35 * (sA * 0.6 + sB * 0.4);
		float base_flare = smoothstep(0.65, 1.0, UV.y) * exp(-x * x * 2.2) * 0.85;
		float top_fade = smoothstep(0.0, 0.08, UV.y);
		vec3 col = mix(beam_outer_color.rgb, beam_core_color.rgb, clamp(core * 1.15 + base_flare * 0.6, 0.0, 1.0));
		float alpha = clamp((core * 1.1 + aura * 0.55 * plasma + base_flare) * top_fade * beam_intensity, 0.0, 1.0);
		COLOR = vec4(col * alpha, alpha);
	}
}
