shader_type canvas_item;
render_mode blend_add, unshaded;

// Restored from Cosmoteer: nebulas/nebula_base.shader, nebula_ion_storm_lightning.shader & backgrounds/shroud.shader
uniform vec4 nebula_color : source_color = vec4(0.35, 0.68, 1.0, 1.0);
uniform float nebula_strength : hint_range(0.0, 1.0) = 0.0;
uniform float ion_storm_active : hint_range(0.0, 1.0) = 0.0;
uniform vec2 sonar_origin_uv = vec2(0.5, 0.5);
uniform float sonar_radius_uv = 0.0;
uniform float sonar_illumination : hint_range(0.0, 1.0) = 0.0;
uniform float viewport_aspect = 1.55;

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

void fragment() {
	vec2 aspect_uv = vec2(UV.x * viewport_aspect, UV.y);
	vec3 total_rgb = vec3(0.0);
	float total_a = 0.0;

	// 1. Cosmoteer nebula_base & nebula_ion_storm_lightning scrolling cloud + electric arcs
	if (nebula_strength > 0.01) {
		float n_a = vnoise(aspect_uv * 3.4 + vec2(TIME * 0.05, TIME * 0.03));
		float n_b = vnoise(aspect_uv * 6.8 - vec2(TIME * 0.07, -TIME * 0.04));
		float cloud = smoothstep(0.28, 0.85, n_a * 0.62 + n_b * 0.38);
		total_rgb += nebula_color.rgb * cloud * 0.16 * nebula_strength;
		total_a += cloud * 0.14 * nebula_strength;

		if (ion_storm_active > 0.5) {
			// Voronoi-like dual scrolling filament arcs from nebula_ion_storm_lightning.shader
			float v1 = vnoise(aspect_uv * 5.2 + vec2(TIME * 0.42, TIME * 0.36));
			float v2 = vnoise(aspect_uv * 7.8 - vec2(TIME * 0.48, TIME * 0.41));
			float v3 = vnoise(aspect_uv * 3.1 + vec2(sin(TIME * 0.2), cos(TIME * 0.25)));
			float ridge = 1.0 - abs(v1 - v2) * 2.0;
			float arc = pow(clamp(ridge, 0.0, 1.0), 16.0) * smoothstep(0.45, 0.85, v3);
			float pulse = 0.45 + 0.55 * sin(TIME * 3.7 + v3 * 6.2831);
			vec3 bolt_col = mix(nebula_color.rgb, vec3(1.0, 0.96, 1.0), arc);
			total_rgb += bolt_col * arc * pulse * 0.95;
			total_a += arc * pulse * 0.55;
		}
	}

	// 2. Cosmoteer shroud.shader border rim + circular GPU sonar wavefront illumination
	if (sonar_illumination > 0.01 && sonar_radius_uv > 0.005) {
		vec2 dvec = (UV - sonar_origin_uv) * vec2(viewport_aspect, 1.0);
		float d = length(dvec);
		float r = sonar_radius_uv;
		float ring = exp(-pow((d - r) / 0.022, 2.0));
		float sweep_angle = atan(dvec.y, dvec.x);
		float radar_beam = pow(0.5 + 0.5 * sin(sweep_angle - TIME * 2.4), 6.0) * smoothstep(r + 0.01, 0.0, d);
		float interior = smoothstep(r + 0.01, max(0.0, r - 0.18), d) * 0.12;
		vec3 sonar_col = vec3(0.24, 0.96, 0.88);
		float s_pow = (ring * 0.65 + radar_beam * 0.18 + interior) * sonar_illumination;
		total_rgb += sonar_col * s_pow;
		total_a += s_pow * 0.72;
	}

	if (total_a <= 0.003) {
		discard;
	}
	COLOR = vec4(total_rgb, clamp(total_a, 0.0, 0.88));
}
