shader_type canvas_item;
render_mode unshaded;

// Lightweight Light Grid Probe + Restrained Short-Range Dynamic Point Lights
// Layers: Ambient/Key + 9x5 Light Grid Probe + Crew Local Light + Facility Light + Fire + Red Warning Lamp

uniform sampler2D normal_tex : hint_normal, filter_linear;
uniform float use_normal_tex = 1.0;

// Per-tile 2D Light Grid Probe texture (bilinear filtered across DECK_COLS x DECK_ROWS tiles)
uniform sampler2D light_grid_tex : filter_linear, repeat_disable;
uniform float use_light_grid = 1.0;
uniform vec2 deck_origin = vec2(-189.0, -105.0);
uniform vec2 deck_size = vec2(378.0, 210.0);

uniform float bump_strength : hint_range(0.0, 2.2) = 1.10;
uniform float probe_strength : hint_range(0.0, 1.5) = 0.72;
uniform float ambient_light : hint_range(0.0, 0.90) = 0.38;
uniform float key_light_intensity : hint_range(0.0, 1.0) = 0.42;
uniform float spec_intensity : hint_range(0.0, 1.2) = 0.48;
uniform float spec_shininess : hint_range(6.0, 48.0) = 18.0;

// Short-range dynamic point light #1: Crew Local / Suit Light
uniform float crew_light_enabled = 1.0;
uniform vec2 crew_world_pos = vec2(0.0, 0.0);
uniform float crew_light_intensity : hint_range(0.0, 1.8) = 0.72;
uniform float crew_light_radius : hint_range(32.0, 180.0) = 88.0;
uniform float crew_light_warmth : hint_range(0.0, 1.0) = 0.30;

// Short-range dynamic point light #2: Facility / Reactor Room Light
uniform float room_light_enabled = 1.0;
uniform vec2 room_world_pos = vec2(-126.0, -42.0);
uniform float room_light_intensity : hint_range(0.0, 1.6) = 0.55;
uniform float room_light_radius : hint_range(36.0, 180.0) = 88.0;

// Short-range dynamic point light #3: Fire
uniform float fire_enabled = 1.0;
uniform vec2 fire_world_pos = vec2(-105.0, -21.0);
uniform float fire_intensity : hint_range(0.0, 1.8) = 0.72;
uniform float fire_radius : hint_range(42.0, 190.0) = 96.0;
uniform float fire_flicker_speed : hint_range(1.0, 14.0) = 6.5;

// Short-range dynamic point light #4: Red Warning Beacon
uniform float alarm_enabled = 1.0;
uniform vec2 alarm_world_pos = vec2(105.0, -21.0);
uniform float alarm_intensity : hint_range(0.0, 1.8) = 0.78;
uniform float alarm_radius : hint_range(42.0, 190.0) = 105.0;
uniform float alarm_pulse_hz : hint_range(0.3, 3.5) = 1.10;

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
		vec3 raw_n = texture(normal_tex, UV).rgb * 2.0 - 1.0;
		tn = normalize(vec3(raw_n.xy * bump_strength, max(0.24, raw_n.z)));
	}
	vec3 N = normalize(vec3(v_axis_x * tn.x + v_axis_y * tn.y, tn.z));

	if (show_normal_debug > 0.5) {
		COLOR = vec4(N * 0.5 + 0.5, albedo.a);
	} else {
		vec3 V = vec3(0.0, 0.0, 1.0);

		// 1) Base deck ambient + overhead key light
		vec3 key_dir = normalize(vec3(-0.48, -0.58, 0.66));
		float ndl_key = max(dot(N, key_dir), 0.0);
		vec3 H_key = normalize(key_dir + V);
		float spec_key = pow(max(dot(N, H_key), 0.0), spec_shininess) * spec_intensity * 0.35;

		// 2) Lightweight 2D Light Grid Probe bounce fill
		vec3 probe_rgb = vec3(0.0);
		if (use_light_grid > 0.5 && deck_size.x > 1.0 && deck_size.y > 1.0) {
			vec2 p_uv = clamp((v_world_pos - deck_origin) / deck_size, vec2(0.005), vec2(0.995));
			probe_rgb = texture(light_grid_tex, p_uv).rgb * probe_strength;
		}

		vec3 base_light = vec3(0.84, 0.92, 1.02) * ambient_light
			+ vec3(0.90, 0.96, 1.02) * (ndl_key * key_light_intensity)
			+ probe_rgb;
		vec3 lit = albedo.rgb * base_light + vec3(0.85, 0.93, 1.0) * spec_key * key_light_intensity;

		// Preserve crisp emissive accents (LEDs, plasma, bio-seals) subtly
		float max_c = max(albedo.r, max(albedo.g, albedo.b));
		float min_c = min(albedo.r, min(albedo.g, albedo.b));
		float sat = (max_c > 0.001) ? (max_c - min_c) / max_c : 0.0;
		float emissive_mask = smoothstep(0.55, 0.88, max_c) * smoothstep(0.42, 0.82, sat);
		lit += albedo.rgb * emissive_mask * 0.36;

		// 3) Crew Local / Suit Dynamic Point Light (cool cyan-white <-> warm lantern)
		if (crew_light_enabled > 0.5 && crew_light_intensity > 0.001) {
			vec3 cool_c = vec3(0.66, 0.94, 1.0);
			vec3 warm_c = vec3(1.0, 0.88, 0.62);
			vec3 crew_col = mix(cool_c, warm_c, clamp(crew_light_warmth, 0.0, 1.0));
			lit += eval_point_light(albedo.rgb, N, V, crew_world_pos, crew_light_radius, crew_light_intensity, crew_col, 32.0, 0.38);
		}

		// 4) Facility / Reactor Room Dynamic Point Light
		if (room_light_enabled > 0.5 && room_light_intensity > 0.001) {
			vec3 room_col = vec3(0.58, 0.96, 0.86);
			lit += eval_point_light(albedo.rgb, N, V, room_world_pos, room_light_radius, room_light_intensity, room_col, 36.0, 0.30);
		}

		// 5) Fire Short-Range Point Light
		if (fire_enabled > 0.5 && fire_intensity > 0.001) {
			float f_wave = sin(sim_time * fire_flicker_speed) * 0.55
				+ sin(sim_time * fire_flicker_speed * 2.17 + 1.1) * 0.45;
			float flicker = 1.0 + f_wave * 0.16;
			vec3 fire_col = mix(vec3(1.0, 0.40, 0.10), vec3(1.0, 0.68, 0.28), 0.55);
			lit += eval_point_light(albedo.rgb, N, V, fire_world_pos, fire_radius, fire_intensity * flicker, fire_col, 34.0, 0.42);
		}

		// 6) Red Warning Beacon Short-Range Point Light
		if (alarm_enabled > 0.5 && alarm_intensity > 0.001) {
			float pulse = 0.35 + 0.65 * (0.5 + 0.5 * sin(sim_time * alarm_pulse_hz * 6.2831853));
			vec3 alarm_col = vec3(1.0, 0.16, 0.18);
			lit += eval_point_light(albedo.rgb, N, V, alarm_world_pos, alarm_radius, alarm_intensity * pulse, alarm_col, 38.0, 0.45);
		}

		// Soft highlight compression so close lights never wash out textures
		lit = lit / (vec3(1.0) + max(lit - vec3(0.88), vec3(0.0)) * 0.45);
		COLOR = vec4(lit, albedo.a);
	}
}
