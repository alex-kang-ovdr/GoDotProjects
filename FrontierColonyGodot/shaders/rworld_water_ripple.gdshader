shader_type canvas_item;

// Reconstructed from RimWorld Custom/Terrain water.shader
// (_MainTex, _RippleTex, _Color, _AlphaAddTex, _WaterCastVectSun)

uniform vec4 water_deep : source_color = vec4(0.10, 0.29, 0.46, 0.86);
uniform vec4 water_shallow : source_color = vec4(0.20, 0.50, 0.68, 0.78);
uniform vec4 foam_color : source_color = vec4(0.84, 0.95, 1.0, 0.65);
uniform float game_seconds = 0.0;
uniform float flow_speed = 0.55;
uniform float sun_glow = 0.95;

float hash21(vec2 p) {
	p = fract(p * vec2(234.34, 435.345));
	p += dot(p, p + 34.23);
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
	vec2 uv = UV;
	float t = game_seconds * flow_speed;

	// Dual scrolling ripple layers matching RimWorld _RippleTex + _WaterOffsetTex
	vec2 uv1 = uv * vec2(7.0, 26.0) + vec2(sin(uv.y * 12.0 + t) * 0.25, -t * 1.45);
	vec2 uv2 = uv * vec2(11.0, 38.0) + vec2(-cos(uv.y * 16.0 - t * 0.8) * 0.22, -t * 0.92);
	float r1 = noise2(uv1);
	float r2 = noise2(uv2);
	float ripple = r1 * 0.58 + r2 * 0.42;

	// Bank softness (edges of river band blend gently into shallow water & shoreline foam)
	float bank_dist = min(uv.x, 1.0 - uv.x);
	float bank_mask = smoothstep(0.0, 0.16, bank_dist);
	float shore_foam = smoothstep(0.22, 0.03, bank_dist) * smoothstep(0.42, 0.76, ripple);

	// Sunlit caustic specular glints
	float caustic = pow(smoothstep(0.56, 0.88, ripple), 2.2) * (0.45 + 0.55 * sun_glow);
	float glint = pow(smoothstep(0.76, 0.94, r1 * r2 * 1.45), 3.0) * (0.5 + 0.8 * sun_glow);

	vec3 col = mix(water_shallow.rgb, water_deep.rgb, smoothstep(0.08, 0.36, bank_dist));
	col += vec3(0.14, 0.30, 0.38) * caustic;
	col = mix(col, foam_color.rgb, clamp(shore_foam * 0.65 + glint * 0.85, 0.0, 0.9));

	float alpha = bank_mask * mix(water_shallow.a, water_deep.a, 0.65) + shore_foam * 0.25;
	COLOR = vec4(col, clamp(alpha, 0.0, 0.88));
}
