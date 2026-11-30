shader_type canvas_item;

// Reconstructed from RimWorld Custom/Light overlay.shader + Custom/MoteHeatDistortion.shader
// + REA Assembly-CSharp.dll Verse.SkyManager / Verse.SkyColorSet / RimWorld.GameCondition_*

uniform sampler2D SCREEN_TEXTURE : hint_screen_texture, filter_linear_mipmap;
uniform vec4 sky_color : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform vec4 overlay_color : source_color = vec4(1.0, 1.0, 1.0, 0.0);
uniform float saturation : hint_range(0.2, 1.6) = 1.0;
uniform float aurora_strength : hint_range(0.0, 1.0) = 0.0;
uniform float toxic_strength : hint_range(0.0, 1.0) = 0.0;
uniform float emp_strength : hint_range(0.0, 1.0) = 0.0;
uniform float heat_shimmer : hint_range(0.0, 1.0) = 0.0;
uniform float volcanic_strength : hint_range(0.0, 1.0) = 0.0;
uniform float game_seconds = 0.0;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void fragment() {
	vec2 suv = SCREEN_UV;
	vec2 uv = UV;
	float t = game_seconds;

	// 1. HeatWave thermal shimmer UV refraction (Custom/MoteHeatDistortion.shader _distortionIntensity)
	if (heat_shimmer > 0.01) {
		float wave_x = sin(uv.y * 54.0 - t * 4.2 + uv.x * 11.0) * 0.0018 * heat_shimmer;
		float wave_y = cos(uv.x * 42.0 - t * 3.1) * 0.0012 * heat_shimmer;
		suv += vec2(wave_x, wave_y);
	}

	// 2. SolarFlare EMP electromagnetic horizontal micro-jitter & chromatic aberration
	vec3 col;
	if (emp_strength > 0.01) {
		float scan_band = pow(0.5 + 0.5 * sin(uv.y * 18.0 - t * 3.6), 6.0);
		float jitter = (vnoise(vec2(floor(uv.y * 90.0), floor(t * 14.0))) - 0.5) * 0.0032 * emp_strength * (0.35 + scan_band);
		float ca = 0.0024 * emp_strength * (0.6 + 0.8 * scan_band);
		col.r = texture(SCREEN_TEXTURE, clamp(suv + vec2(jitter + ca, 0.0), 0.001, 0.999)).r;
		col.g = texture(SCREEN_TEXTURE, clamp(suv + vec2(jitter, 0.0), 0.001, 0.999)).g;
		col.b = texture(SCREEN_TEXTURE, clamp(suv + vec2(jitter - ca, 0.0), 0.001, 0.999)).b;
		float scanline = 0.5 + 0.5 * sin(uv.y * 320.0 + t * 8.0);
		col += vec3(0.07, 0.20, 0.34) * emp_strength * (0.28 * scan_band + 0.07 * scanline);
	} else {
		col = texture(SCREEN_TEXTURE, clamp(suv, 0.001, 0.999)).rgb;
	}

	// 3. Verse.SkyColorSet lighting tint + saturation grading
	col *= sky_color.rgb;
	float luma = dot(col, vec3(0.299, 0.587, 0.114));
	col = mix(vec3(luma), col, saturation);

	// 4. RimWorld.GameCondition_Aurora sweeping GPU northern-lights curtains
	if (aurora_strength > 0.01) {
		float w1 = sin(uv.x * 5.2 + t * 0.48 + sin(uv.y * 2.8 - t * 0.22) * 1.4);
		float w2 = sin(uv.x * 9.6 - t * 0.34 + cos(uv.y * 4.4 + t * 0.31) * 1.1);
		float curtain1 = exp(-pow((uv.y - 0.30 - w1 * 0.14) * 4.2, 2.0));
		float curtain2 = exp(-pow((uv.y - 0.62 - w2 * 0.16) * 3.8, 2.0));
		float ray_shimmer = 0.62 + 0.38 * vnoise(vec2(uv.x * 26.0 + t * 0.45, uv.y * 4.5 - t * 0.25));
		vec3 aurora_green = vec3(0.14, 0.96, 0.64);
		vec3 aurora_cyan = vec3(0.16, 0.72, 1.00);
		vec3 aurora_violet = vec3(0.64, 0.32, 0.96);
		vec3 band1 = mix(aurora_green, aurora_cyan, clamp(uv.x * 1.1 + 0.2 * w1, 0.0, 1.0)) * curtain1;
		vec3 band2 = mix(aurora_cyan, aurora_violet, clamp(1.0 - uv.x + 0.2 * w2, 0.0, 1.0)) * curtain2;
		col += (band1 * 0.42 + band2 * 0.34) * ray_shimmer * aurora_strength;
	}

	// 5. RimWorld.GameCondition_ToxicFallout drifting green miasma + radial haze
	if (toxic_strength > 0.01) {
		float n1 = vnoise(uv * vec2(7.0, 5.0) + vec2(t * 0.16, t * 0.09));
		float n2 = vnoise(uv * vec2(15.0, 11.0) - vec2(t * 0.11, -t * 0.13));
		float mist = smoothstep(0.30, 0.85, n1 * 0.6 + n2 * 0.4);
		float edge = smoothstep(0.28, 0.92, length(uv - vec2(0.5)) * 1.38);
		col = mix(col, vec3(0.46, 0.68, 0.24), toxic_strength * (0.14 * mist + 0.16 * edge));
	}

	// 6. RimWorld.GameCondition_VolcanicWinter ash cloud & vignette
	if (volcanic_strength > 0.01) {
		float ash = vnoise(uv * vec2(10.0, 8.0) + vec2(t * 0.22, t * 0.18));
		float vig = smoothstep(0.32, 0.95, length(uv - vec2(0.5)) * 1.35);
		col = mix(col, vec3(0.30, 0.34, 0.40), volcanic_strength * (0.16 * ash + 0.22 * vig));
	}

	// 7. Overlay tint blend (Custom/Light overlay.shader)
	col = mix(col, overlay_color.rgb, overlay_color.a * 0.55);

	COLOR = vec4(clamp(col, 0.0, 1.0), 1.0);
}
