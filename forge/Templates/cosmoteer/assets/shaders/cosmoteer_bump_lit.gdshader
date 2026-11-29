shader_type canvas_item;
render_mode unshaded;

// Cosmoteer Restored Part Live Preview — Surface Normal Bump + 4 Dynamic Point Lights
// Supports authentic Cosmoteer tangent-space normals (normals.png, roof_normals.png, structure_normals.png)

uniform sampler2D normal_tex : filter_linear;
uniform float use_normal_tex = 0.0;
uniform vec4 normal_uv_rect = vec4(0.0, 0.0, 1.0, 1.0);

uniform float bump_strength : hint_range(0.0, 2.4) = 1.15;
uniform float ambient_light : hint_range(0.0, 1.2) = 0.56;
uniform float key_light_intensity : hint_range(0.0, 1.2) = 0.58;
uniform float spec_intensity : hint_range(0.0, 1.4) = 0.56;
uniform float spec_shininess : hint_range(6.0, 48.0) = 18.0;

// Dynamic Point Light #1: Crew Suit / Inspection Lantern (left-click draggable)
uniform float crew_light_enabled = 1.0;
uniform vec2 crew_world_pos = vec2(-36.0, -28.0);
uniform float crew_light_intensity : hint_range(0.0, 2.2) = 0.95;
uniform float crew_light_radius : hint_range(32.0, 320.0) = 185.0;
uniform float crew_light_warmth : hint_range(0.0, 1.0) = 0.35;

// Dynamic Point Light #2: Reactor / Facility Deck Light
uniform float room_light_enabled = 1.0;
uniform vec2 room_world_pos = vec2(52.0, -38.0);
uniform float room_light_intensity : hint_range(0.0, 2.0) = 0.62;
uniform float room_light_radius : hint_range(36.0, 320.0) = 195.0;

// Dynamic Point Light #3: Compartment Fire Flicker
uniform float fire_enabled = 0.0;
uniform vec2 fire_world_pos = vec2(-54.0, 22.0);
uniform float fire_intensity : hint_range(0.0, 2.2) = 0.95;
uniform float fire_radius : hint_range(42.0, 320.0) = 185.0;
uniform float fire_flicker_speed : hint_range(1.0, 14.0) = 6.5;

// Dynamic Point Light #4: Red Combat / Overclock Warning Beacon
uniform float alarm_enabled = 0.0;
uniform vec2 alarm_world_pos = vec2(58.0, -22.0);
uniform float alarm_intensity : hint_range(0.0, 2.2) = 1.05;
uniform float alarm_radius : hint_range(42.0, 320.0) = 200.0;
uniform float alarm_pulse_hz : hint_range(0.3, 3.5) = 1.15;

uniform float sim_time = 0.0;
uniform float show_normal_debug = 0.0;

varying vec2 v_world_pos;
varying vec2 v_axis_x;
varying vec2 v_axis_y;

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy;
	vec2 ax = (MODEL_MATRIX * vec4(1.0, 0.0, 0.0, 0.0)).xy;
	vec2 ay = (MODEL_MATRIX * vec4(0.0, 1.0, 0.0, 0.0)).xy;
	v_axis_x = length(ax) > 0.0001 ? normalize(ax) : vec2(1.0, 0.0);
	v_axis_y = length(ay) > 0.0001 ? normalize(ay) : vec2(0.0, 1.0);
}

vec3 eval_point_light(vec3 albedo_rgb, vec3 N, vec3 V, vec2 l_pos, float l_rad, float l_power, vec3 l_col, float z_h, float spec_w) {
	vec2 to_l = l_pos - v_world_pos;
	float d = length(to_l);
	float t = clamp(1.0 - d / max(1.0, l_rad), 0.0, 1.0);
	float atten = t * t * (3.0 - 2.0 * t);
	if (atten <= 0.001) {
		return vec3(0.0);
	}
	vec3 L = normalize(vec3(to_l, z_h));
	float ndl = max(dot(N, L), 0.0);
	vec3 H = normalize(L + V);
	float sp = pow(max(dot(N, H), 0.0), spec_shininess) * spec_intensity;
	float pw = l_power * atten;
	return albedo_rgb * l_col * (0.20 + 0.95 * ndl) * pw + l_col * sp * pw * spec_w;
}

void fragment() {
	vec4 albedo = texture(TEXTURE, UV) * COLOR;
	if (albedo.a < 0.02) {
		discard;
	}

	vec3 tn = vec3(0.0, 0.0, 1.0);
	if (use_normal_tex > 0.5) {
		vec2 nuv = normal_uv_rect.xy + UV * normal_uv_rect.zw;
		vec3 raw_n = texture(normal_tex, nuv).rgb * 2.0 - 1.0;
		tn = normalize(vec3(raw_n.x * bump_strength, -raw_n.y * bump_strength, max(0.24, raw_n.z)));
	}
	vec3 N = normalize(vec3(v_axis_x * tn.x + v_axis_y * tn.y, tn.z));

	if (show_normal_debug > 0.5) {
		COLOR = vec4(N * 0.5 + 0.5, albedo.a);
	} else {
		vec3 V = vec3(0.0, 0.0, 1.0);
		vec3 key_dir = normalize(vec3(-0.45, -0.55, 0.70));
		float ndl_key = max(dot(N, key_dir), 0.0);
		vec3 H_key = normalize(key_dir + V);
		float spec_key = pow(max(dot(N, H_key), 0.0), spec_shininess) * spec_intensity * 0.35;

		vec3 base_light = vec3(0.88, 0.94, 1.02) * ambient_light
			+ vec3(0.94, 0.98, 1.02) * (ndl_key * key_light_intensity);
		vec3 lit = albedo.rgb * base_light + vec3(0.88, 0.95, 1.0) * spec_key * key_light_intensity;

		// Preserve glowing Cosmoteer reactor cores, plasma emitters, and battery LEDs
		float max_c = max(albedo.r, max(albedo.g, albedo.b));
		float min_c = min(albedo.r, min(albedo.g, albedo.b));
		float sat = (max_c > 0.001) ? (max_c - min_c) / max_c : 0.0;
		float emissive_mask = smoothstep(0.56, 0.88, max_c) * smoothstep(0.42, 0.84, sat);
		lit += albedo.rgb * emissive_mask * 0.38;

		if (crew_light_enabled > 0.5 && crew_light_intensity > 0.001) {
			vec3 crew_col = mix(vec3(0.66, 0.94, 1.0), vec3(1.0, 0.88, 0.62), clamp(crew_light_warmth, 0.0, 1.0));
			lit += eval_point_light(albedo.rgb, N, V, crew_world_pos, crew_light_radius, crew_light_intensity, crew_col, 36.0, 0.40);
		}
		if (room_light_enabled > 0.5 && room_light_intensity > 0.001) {
			vec3 room_col = vec3(0.58, 0.96, 0.86);
			lit += eval_point_light(albedo.rgb, N, V, room_world_pos, room_light_radius, room_light_intensity, room_col, 40.0, 0.32);
		}
		if (fire_enabled > 0.5 && fire_intensity > 0.001) {
			float f_wave = sin(sim_time * fire_flicker_speed) * 0.55 + sin(sim_time * fire_flicker_speed * 2.17 + 1.1) * 0.45;
			float flicker = 1.0 + f_wave * 0.18;
			vec3 fire_col = mix(vec3(1.0, 0.40, 0.10), vec3(1.0, 0.68, 0.28), 0.55);
			lit += eval_point_light(albedo.rgb, N, V, fire_world_pos, fire_radius, fire_intensity * flicker, fire_col, 36.0, 0.44);
		}
		if (alarm_enabled > 0.5 && alarm_intensity > 0.001) {
			float pulse = 0.35 + 0.65 * (0.5 + 0.5 * sin(sim_time * alarm_pulse_hz * 6.2831853));
			vec3 alarm_col = vec3(1.0, 0.16, 0.18);
			lit += eval_point_light(albedo.rgb, N, V, alarm_world_pos, alarm_radius, alarm_intensity * pulse, alarm_col, 42.0, 0.46);
		}

		lit = lit / (vec3(1.0) + max(lit - vec3(0.88), vec3(0.0)) * 0.45);
		COLOR = vec4(lit, albedo.a);
	}
}
