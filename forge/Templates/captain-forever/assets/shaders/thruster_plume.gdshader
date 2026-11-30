shader_type canvas_item;
render_mode blend_add, unshaded;

// Authentic HLSL port of Cosmoteer: ships/terran/thruster_small/particles/thruster_plume.shader
// Samples original thruster_plume.png (R = hot core, A = envelope) + noise_gradient.png when bound,
// with exact Cosmoteer fiery orange-red-yellow (_hotColor / _coldColor / _centerColor) defaults.
uniform vec4 hot_color : source_color = vec4(1.0, 0.569, 0.110, 1.0);
uniform vec4 cold_color : source_color = vec4(0.969, 0.114, 0.0, 1.0);
uniform vec4 center_color : source_color = vec4(0.969, 1.0, 0.627, 1.0);
uniform float activation : hint_range(0.0, 1.6) = 1.0;
uniform float buff_amount : hint_range(0.0, 1.0) = 0.0;
uniform float use_plume_tex : hint_range(0.0, 1.0) = 0.0;
uniform sampler2D plume_tex : filter_linear, repeat_disable;
uniform sampler2D noise_tex : filter_linear, repeat_enable;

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
	float x_grad = clamp(UV.x - 0.15, 0.0, 1.0);
	vec2 scroll = vec2(-TIME * (2.2 + buff_amount * 1.4), TIME * 0.35);

	float n1;
	float n2;
	if (use_plume_tex > 0.5) {
		n1 = texture(noise_tex, UV + scroll).r;
		vec2 dist_uv = mix(UV, vec2(n1, n1), 0.05);
		n2 = texture(noise_tex, vec2(dist_uv.x, 0.0) + scroll).r;
	} else {
		n1 = vnoise(UV * vec2(6.5, 3.2) + scroll * 3.2);
		n2 = vnoise(vec2(UV.x * 9.5 + n1 * 0.45, UV.y * 2.2) + scroll * 4.2);
	}
	float noise2 = clamp(n2 * x_grad, 0.0, 1.0);

	float tex_r;
	float tex_a;
	if (use_plume_tex > 0.5) {
		vec2 dist_uv = mix(UV, vec2(n1, n1), 0.05);
		vec2 sample_uv = clamp(mix(dist_uv, UV, 1.0 - x_grad), vec2(0.002), vec2(0.998));
		vec4 p_sample = texture(plume_tex, sample_uv);
		tex_r = p_sample.r;
		tex_a = p_sample.a;
	} else {
		float y_dist = abs((UV.y - 0.5) * 2.0);
		float taper = mix(0.86, 0.16, pow(UV.x, 0.82));
		float shape_r = clamp(1.0 - y_dist / max(0.05, taper), 0.0, 1.0);
		float tail_fade = smoothstep(1.0, 0.10, UV.x) * smoothstep(0.0, 0.06, UV.x);
		tex_r = pow(shape_r, 1.35) * (1.0 - UV.x * 0.45);
		tex_a = pow(shape_r, 1.15) * tail_fade;
	}

	if (tex_a <= 0.004) {
		discard;
	}

	float t = pow(clamp(1.0 - (noise2 * tex_a), 0.0, 1.0), 1.0 + buff_amount * 5.0);
	vec3 col = mix(hot_color.rgb, cold_color.rgb, t);
	col = mix(col, cold_color.rgb, pow(clamp(1.0 - tex_r, 0.0, 1.0), 18.0));
	vec3 col2 = mix(cold_color.rgb, center_color.rgb, pow(clamp(tex_r, 0.0, 1.0), max(0.32, 1.0 - buff_amount * 0.5)));
	col2 = clamp(pow(max(col2, vec3(0.0)), vec3(1.85)), vec3(0.0), vec3(1.0));

	vec3 final_rgb = clamp(col + col2, vec3(0.0), vec3(1.35));
	float alpha = clamp(tex_a * 0.86 * min(1.2, activation), 0.0, 0.96);
	COLOR = vec4(final_rgb * alpha, alpha);
}
