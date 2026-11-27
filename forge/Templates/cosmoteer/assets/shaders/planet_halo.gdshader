shader_type canvas_item;
render_mode blend_add, unshaded;

// Restored from Cosmoteer: planets/halo.shader
uniform vec4 halo_color : source_color = vec4(0.52, 0.82, 1.0, 1.0);
uniform float halo_outer_width : hint_range(0.05, 0.45) = 0.22;
uniform float halo_inner_width : hint_range(0.05, 0.45) = 0.20;
uniform float animate_speed = 0.14;
uniform float diffuse_darkness : hint_range(0.0, 0.95) = 0.52;
uniform vec3 light_dir = vec3(-0.62, -0.52, 0.58);

void fragment() {
	vec2 uv = UV * 2.0 - vec2(1.0);
	float sqr_x = uv.x * uv.x;
	float sqr_y = uv.y * uv.y;
	float dist = sqrt(sqr_x + sqr_y);
	float halo_max = 1.0 - halo_outer_width;
	float halo_min = halo_max - halo_inner_width;
	if (dist > 1.0 || dist < halo_min) {
		discard;
	}

	float u = atan(uv.y, uv.x) / 6.2831853;
	float v = TIME * animate_speed;
	float shimmer = 0.72 + 0.28 * sin(u * 31.4159 + v * 6.0) * cos(u * 18.8495 - v * 4.5);

	float a = 0.0;
	if (dist >= halo_max) {
		a = clamp((halo_max + halo_outer_width * shimmer - dist) / max(0.01, halo_outer_width * shimmer), 0.0, 1.0);
	} else {
		a = clamp((dist - (halo_max - halo_inner_width * shimmer)) / max(0.01, halo_inner_width * shimmer), 0.0, 1.0);
	}
	a = pow(a, 1.35);

	vec3 nrml = vec3(uv.x, uv.y, -sqrt(max(0.0, 1.0 - sqr_x - sqr_y)));
	float diff = mix(1.0 - diffuse_darkness, 1.0, clamp(dot(-normalize(light_dir), nrml) * 0.5 + 0.5, 0.0, 1.0));
	vec3 col = halo_color.rgb * diff;
	float alpha = clamp(a * 0.52, 0.0, 0.85);
	COLOR = vec4(col * alpha, alpha);
}
