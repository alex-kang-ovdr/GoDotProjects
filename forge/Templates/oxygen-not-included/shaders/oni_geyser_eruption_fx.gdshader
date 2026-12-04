shader_type canvas_item;
// morluto/rea Wave 3: Klei Geyser (PRE_PCT=0.10 / Erupt / POST_PCT=0.05 / Idle / Dormant) + Volcano / OilWellCap FX
// COLOR.rgb encodes element tint; COLOR.a encodes active intensity (high=erupting, mid=pre/post wisp, low=dormant).

uniform float time_sec = 0.0;
uniform float plume_speed = 2.6;
uniform float ember_boost = 0.45;

float hash2(vec2 p) {
	p = fract(p * vec2(234.34, 435.345));
	p += dot(p, p + 34.23);
	return fract(p.x * p.y);
}

float fnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash2(i);
	float b = hash2(i + vec2(1.0, 0.0));
	float c = hash2(i + vec2(0.0, 1.0));
	float d = hash2(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void fragment() {
	// Rising turbulent jet centered at UV.x = 0.5, emerging from base UV.y = 1.0 upward to UV.y = 0.0
	float h = 1.0 - UV.y;
	float dx = abs(UV.x - 0.5) * 2.0;
	float cone_w = mix(0.28, 0.92, pow(clamp(h, 0.0, 1.0), 0.72));
	float mask_x = 1.0 - smoothstep(cone_w * 0.35, cone_w, dx);
	float mask_y = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(0.55, 1.0, h));

	vec2 flow_uv = vec2(UV.x * 4.5, UV.y * 5.0 + time_sec * plume_speed);
	float turb = fnoise(flow_uv) * 0.65 + fnoise(flow_uv * 2.2 + vec2(1.9, -time_sec * 1.4)) * 0.35;
	float core = exp(-dx * dx * 8.0) * (1.0 - h * 0.75);

	// Bright hot core near nozzle + billowing turbulent plume aloft
	vec3 col = COLOR.rgb * (0.75 + turb * 0.55) + vec3(1.0, 0.96, 0.88) * core * ember_boost;
	float plume_alpha = clamp((mask_x * mask_y * (0.45 + turb * 0.75) + core * 0.35) * COLOR.a, 0.0, 0.95);
	COLOR = vec4(col, plume_alpha);
}
