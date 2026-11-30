shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shaders:
//   - Data/shots/resonance_beam/resonance_beam.shader
//   - Data/shots/resonance_beam/resonance_beam_base.shader
//   - Data/shots/resonance_beam/resonance_beam_hit.shader
//   - Data/shots/resonance_beam/resonance_beam_light.shader
//   - Data/shots/resonance_beam/resonance_beam_distortion.shader
// Verified via morluto/rea against Cosmoteer.Simulation.MediaEffects.BeamEffect & Halfling.Graphics.BuiltinShaderConstantIDs.

uniform vec4 ramp_dark : source_color = vec4(0.42, 0.04, 0.01, 1.0);
uniform vec4 ramp_mid : source_color = vec4(1.0, 0.30, 0.05, 1.0);
uniform vec4 ramp_hot : source_color = vec4(1.0, 0.78, 0.22, 1.0);
uniform vec4 highlight_color : source_color = vec4(1.0, 0.97, 0.86, 1.0);
uniform float intensity : hint_range(0.0, 2.5) = 1.0;
uniform float dilation : hint_range(0.0, 1.0) = 0.45;
uniform float fade_alpha : hint_range(0.0, 1.0) = 1.0;
uniform float hit_mode : hint_range(0.0, 1.0) = 0.0;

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

vec3 thermal_ramp(float t) {
	t = clamp(t, 0.0, 1.0);
	if (t < 0.45) {
		return mix(ramp_dark.rgb, ramp_mid.rgb, t / 0.45);
	}
	if (t < 0.82) {
		return mix(ramp_mid.rgb, ramp_hot.rgb, (t - 0.45) / 0.37);
	}
	return mix(ramp_hot.rgb, highlight_color.rgb, (t - 0.82) / 0.18);
}

void fragment() {
	if (hit_mode > 0.5) {
		// Polar egg thermal hit shimmer (resonance_beam_hit.shader)
		vec2 c = (UV - vec2(0.5)) * 2.0;
		float r = length(c);
		float ang = atan(c.y, c.x) / 6.2831853;
		float radial_mask = smoothstep(1.0, 0.15, r);
		float n1 = vnoise(vec2(ang * 6.0 + TIME * 0.45, r * 4.0 - TIME * 2.2));
		float n2 = vnoise(vec2(ang * 10.0 - TIME * 0.65, r * 6.5 - TIME * 3.1));
		float wave = clamp((n1 * 0.6 + n2 * 0.4) * radial_mask * (0.75 + 0.55 * intensity), 0.0, 1.0);
		float core = exp(-r * r * 5.5) * (0.8 + 0.4 * sin(TIME * 18.0));
		vec3 col = thermal_ramp(wave) * radial_mask + highlight_color.rgb * core * 0.85;
		COLOR = vec4(col * fade_alpha, clamp((wave * 0.95 + core) * fade_alpha, 0.0, 1.0));
	} else {
		// Continuous harmonic resonance beam (resonance_beam.shader + resonance_beam_base.shader)
		float x = UV.x;
		float dy = abs(UV.y - 0.5) * 2.0;
		float width_profile = mix(0.62, 1.0, dilation);
		float ny = dy / max(0.18, width_profile);

		float harmonic = 0.5 + 0.5 * sin(x * 26.0 - TIME * 24.0 + sin(x * 9.0 + TIME * 11.0) * 1.4);
		float n1 = vnoise(vec2(x * 11.0 - TIME * 7.5, UV.y * 5.0));
		float n2 = vnoise(vec2(x * 19.0 - TIME * 12.5, UV.y * 8.5 + n1 * 0.6));
		float wave_env = exp(-ny * ny * (2.6 + 1.4 * (1.0 - harmonic)));
		float core_line = exp(-ny * ny * 18.0) * (0.65 + 0.35 * harmonic);

		float end_mask = smoothstep(0.0, 0.06, x) * smoothstep(1.0, 0.94, x);
		float beam_combined = clamp((wave_env * (0.55 + 0.45 * n2) + core_line * 0.55) * (0.75 + 0.35 * intensity), 0.0, 1.0);
		float beam_highlight = pow(clamp(core_line * (0.7 + 0.3 * n1), 0.0, 1.0), 1.6) * (0.7 + 0.4 * intensity);

		vec3 col = thermal_ramp(beam_combined * fade_alpha) * wave_env;
		col += highlight_color.rgb * beam_highlight;
		col *= fade_alpha * end_mask;
		float alpha = clamp((beam_combined * 0.95 + beam_highlight) * fade_alpha * end_mask, 0.0, 1.0);
		COLOR = vec4(col, alpha);
	}
}
