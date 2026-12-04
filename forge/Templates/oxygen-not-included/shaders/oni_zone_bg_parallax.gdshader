shader_type canvas_item;
// morluto/rea Wave 3: Klei SubworldZoneRenderData (_WorldZoneTex / _WorldZoneIndexTex / zoneTextureParallaxData / _backwall)
// Renders per-cell Voronoi biome background rock strata with camera parallax & Abyssalite biome crust highlights.

uniform float time_sec = 0.0;
uniform vec2 cam_parallax = vec2(0.0, 0.0);
uniform float strata_scale = 5.5;
uniform float haze_strength = 0.32;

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
	// COLOR.rgb = SubworldZoneRenderData zoneColours[zone_type], COLOR.a = alpha * border flag hint
	vec2 p_uv = UV * strata_scale + cam_parallax * 0.14;
	float n1 = vnoise(p_uv);
	float n2 = vnoise(p_uv * 2.3 + vec2(3.1, 1.7));
	// Layered sedimentary / volcanic parallax strata bands
	float band = sin((p_uv.y * 3.8 + n1 * 1.65) * 3.14159) * 0.5 + 0.5;
	float grain = mix(n1, n2, 0.45);
	float strata = mix(0.78, 1.20, band * 0.65 + grain * 0.35);
	// Subtle subterranean ambient breathing shimmer
	float shimmer = 0.96 + 0.04 * sin(time_sec * 0.7 + p_uv.x * 1.4 - p_uv.y * 0.9);
	// Vignette-like cavern depth darkening toward cell center vs edge
	vec2 ec = abs(UV - vec2(0.5)) * 2.0;
	float edge = smoothstep(0.68, 1.0, max(ec.x, ec.y));
	vec3 base_col = COLOR.rgb * strata * shimmer;
	vec3 haze_col = mix(base_col, base_col * 0.62 + vec3(0.03, 0.04, 0.06), haze_strength * edge);
	COLOR = vec4(haze_col, COLOR.a);
}
