shader_type canvas_item;

// Reconstructed from RimWorld Custom/Rain overlay.shader + Custom/Fog overlay.shader
// + Custom/Gas rotating.shader (_MainTex, _MainTex2, _ToxGasTex, _RotationSpeed, _AgeSecsPausable)

uniform float rain_strength : hint_range(0.0, 1.0) = 0.0;
uniform float snow_strength : hint_range(0.0, 1.0) = 0.0;
uniform float fog_strength : hint_range(0.0, 1.0) = 0.0;
uniform float gas_strength : hint_range(0.0, 1.0) = 0.0;
uniform vec4 gas_color : source_color = vec4(0.46, 0.84, 0.30, 0.85);
uniform float game_seconds = 0.0;

float hash21(vec2 p) {
	p = fract(p * vec2(127.1, 311.7));
	p += dot(p, p + 34.5);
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

vec2 rot2(vec2 p, float a) {
	float c = cos(a);
	float s = sin(a);
	return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

void fragment() {
	vec2 uv = UV;
	float t = game_seconds;
	vec3 out_col = vec3(0.0);
	float out_a = 0.0;

	// 1. Custom/Rain overlay: dual-layer diagonal parallax rain streaks
	if (rain_strength > 0.01) {
		vec2 ruv1 = vec2(uv.x * 58.0 + uv.y * 14.0, uv.y * 9.0 - t * 6.8);
		vec2 ruv2 = vec2(uv.x * 92.0 + uv.y * 22.0 + 7.3, uv.y * 14.0 - t * 9.4);
		float s1 = smoothstep(0.76, 0.96, noise2(ruv1)) * smoothstep(0.25, 0.85, fract(ruv1.y));
		float s2 = smoothstep(0.80, 0.97, noise2(ruv2)) * smoothstep(0.20, 0.82, fract(ruv2.y));
		float streaks = clamp(s1 * 0.65 + s2 * 0.50, 0.0, 1.0) * rain_strength;
		out_col += vec3(0.74, 0.88, 1.0) * streaks;
		out_a = max(out_a, streaks * 0.58);
	}

	// 2. WeatherOverlay_SnowHard: dual-layer soft drifting snowflakes
	if (snow_strength > 0.01) {
		vec2 suv1 = uv * vec2(26.0, 18.0) + vec2(sin(t * 0.8 + uv.y * 5.0) * 0.8 + t * 0.7, -t * 1.9);
		vec2 suv2 = uv * vec2(44.0, 30.0) + vec2(-cos(t * 0.6 + uv.y * 7.0) * 0.7 + t * 1.1, -t * 2.7);
		vec2 f1 = fract(suv1) - 0.5;
		vec2 f2 = fract(suv2) - 0.5;
		float h1 = step(0.62, hash21(floor(suv1)));
		float h2 = step(0.68, hash21(floor(suv2)));
		float flk1 = smoothstep(0.24, 0.04, length(f1)) * h1;
		float flk2 = smoothstep(0.20, 0.03, length(f2)) * h2;
		float snow = clamp(flk1 * 0.85 + flk2 * 0.60, 0.0, 1.0) * snow_strength;
		out_col += vec3(0.94, 0.97, 1.0) * snow;
		out_a = max(out_a, snow * 0.78);
	}

	// 3. Custom/Fog overlay: dual-layer drifting fog bank
	if (fog_strength > 0.01) {
		float fn1 = noise2(uv * vec2(4.2, 3.4) + vec2(t * 0.14, t * 0.06));
		float fn2 = noise2(uv * vec2(8.8, 6.6) - vec2(t * 0.10, -t * 0.08));
		float fog = smoothstep(0.28, 0.86, fn1 * 0.62 + fn2 * 0.38) * fog_strength;
		out_col = mix(out_col, vec3(0.82, 0.87, 0.90), clamp(fog * 0.65, 0.0, 0.7));
		out_a = max(out_a, fog * 0.36);
	}

	// 4. Custom/Gas rotating: swirling rotating toxic/rot gas eddies
	if (gas_strength > 0.01) {
		vec2 centered = uv - vec2(0.5);
		vec2 g1 = rot2(centered * 5.2, t * 0.24) + vec2(t * 0.10, -t * 0.07);
		vec2 g2 = rot2(centered * 9.5, -t * 0.31) + vec2(-t * 0.08, t * 0.11);
		float gn = smoothstep(0.30, 0.84, noise2(g1) * 0.58 + noise2(g2) * 0.42);
		float swirl = gn * gas_strength;
		out_col = mix(out_col, gas_color.rgb, clamp(swirl * 0.85, 0.0, 0.9));
		out_a = max(out_a, swirl * 0.42 * gas_color.a);
	}

	COLOR = vec4(clamp(out_col, 0.0, 1.0), clamp(out_a, 0.0, 0.85));
}
