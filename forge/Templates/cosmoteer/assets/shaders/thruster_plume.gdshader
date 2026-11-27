shader_type canvas_item;
render_mode blend_add, unshaded;

// Restored from Cosmoteer: ships/terran/thruster_small/particles/thruster_plume.shader
uniform vec4 hot_color : source_color = vec4(1.0, 0.72, 0.25, 1.0);
uniform vec4 cold_color : source_color = vec4(0.18, 0.58, 1.0, 1.0);
uniform vec4 center_color : source_color = vec4(0.95, 0.99, 1.0, 1.0);
uniform float activation : hint_range(0.0, 1.5) = 1.0;
uniform float buff_amount : hint_range(0.0, 1.0) = 0.0;

float hash21(vec2 p) {
	p = fract(p * vec2(234.34, 435.345));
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

void fragment() {
	// UV.x = 0 at nozzle exit -> 1 at tail tip; UV.y = 0..1 across plume width
	float x_grad = clamp(UV.x - 0.12, 0.0, 1.0);
	float y_dist = abs((UV.y - 0.5) * 2.0);
	float taper = mix(0.88, 0.14, pow(UV.x, 0.85));
	float shape_r = clamp(1.0 - y_dist / max(0.05, taper), 0.0, 1.0);
	float tail_fade = smoothstep(1.0, 0.12, UV.x) * smoothstep(0.0, 0.08, UV.x);
	float tex_a = pow(shape_r, 1.45) * tail_fade;
	if (tex_a <= 0.005) {
		discard;
	}

	vec2 scroll = vec2(-TIME * (7.5 + buff_amount * 4.0), 0.0);
	float n1 = vnoise(UV * vec2(6.0, 3.0) + scroll);
	float n2 = vnoise(vec2(UV.x * 9.0 + n1 * 0.45, UV.y * 2.0) + scroll * 1.4);
	float turb = clamp(n2 * x_grad, 0.0, 1.0);

	float t = pow(clamp(1.0 - turb * tex_a, 0.0, 1.0), 1.0 + buff_amount * 4.0);
	vec3 col = mix(hot_color.rgb, cold_color.rgb, clamp(UV.x * 0.85 + (1.0 - t) * 0.35, 0.0, 1.0));
	vec3 core = mix(cold_color.rgb, center_color.rgb, pow(shape_r * (1.0 - UV.x * 0.65), max(0.35, 1.0 - buff_amount * 0.5)));
	core = clamp(pow(core, vec3(1.55)), vec3(0.0), vec3(1.0));

	vec3 final_rgb = clamp(col + core * 0.9, vec3(0.0), vec3(1.5));
	float alpha = clamp(tex_a * 0.85 * min(1.15, activation), 0.0, 0.95);
	COLOR = vec4(final_rgb * alpha, alpha);
}
