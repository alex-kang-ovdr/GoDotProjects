shader_type canvas_item;

// Ported from ONI Klei/BackWallArray (sharedassets0:2785, mat BackWallArray).
// Renders background sealed Drywall (ExteriorWallConfig) and 3x3 thermal-equalizing
// Tempshift Plates (ThermalBlockConfig) behind foreground buildings & pipes:
//   TEXTURE (48x32, FILTER_NEAREST):
//     R = Drywall mask (seals space cells against vacuum loss)
//     G = Tempshift Plate mask (3x3 high-TC thermal equalizer)
//     B = Normalized local temperature (0.0 = <=-10C cold, 0.5 = 22C, 1.0 = >=90C hot)
//     A = Active backwall alpha (> 0.05)

uniform float time_sec = 0.0;
uniform vec2 camera_world_pos = vec2(768.0, 496.0);
uniform float dim_factor : hint_range(0.2, 1.0) = 1.0;
uniform sampler2D normal_noise_tex : repeat_enable, filter_linear, hint_default_white;

void fragment() {
	vec4 bw = texture(TEXTURE, UV);
	if (bw.a < 0.05) {
		discard;
	}
	vec2 wp = UV * vec2(48.0, 32.0);
	vec2 cell_uv = fract(wp);
	vec2 cam_off = (camera_world_pos / 1024.0) * 0.03;

	float edge_x = min(cell_uv.x, 1.0 - cell_uv.x);
	float edge_y = min(cell_uv.y, 1.0 - cell_uv.y);
	float bevel = smoothstep(0.02, 0.14, min(edge_x, edge_y));
	float seam = 1.0 - smoothstep(0.0, 0.045, min(edge_x, edge_y));
	float n_grain = texture(normal_noise_tex, wp * 0.25 + cam_off).r;

	vec3 col = vec3(0.22, 0.26, 0.32);
	float out_a = 0.94;

	if (bw.r > 0.5) {
		// ExteriorWall (Drywall): clean architectural sealed panel + corner rivets
		vec3 panel_base = vec3(0.34, 0.39, 0.46) * (0.90 + 0.16 * n_grain);
		panel_base *= mix(0.76, 1.06, bevel);
		// Subtle corner rivets
		vec2 c_dist = abs(cell_uv - vec2(0.5)) - vec2(0.34);
		float rivet = 1.0 - smoothstep(0.0, 0.045, length(max(c_dist, vec2(0.0))) + min(max(c_dist.x, c_dist.y), 0.0));
		col = mix(panel_base, vec3(0.56, 0.63, 0.72), rivet * 0.45);
		col = mix(col, vec3(0.14, 0.17, 0.22), seam * 0.65);
		out_a = 0.96;
	}

	if (bw.g > 0.5) {
		// ThermalBlock (Tempshift Plate): iconic ONI diamond lattice + live thermal glow
		float diag1 = abs(fract((cell_uv.x + cell_uv.y) * 2.0) - 0.5);
		float diag2 = abs(fract((cell_uv.x - cell_uv.y) * 2.0) - 0.5);
		float lattice = 1.0 - smoothstep(0.04, 0.13, min(diag1, diag2));
		vec3 metal_base = vec3(0.30, 0.36, 0.44) * mix(0.80, 1.12, bevel);
		vec3 cold_tint = vec3(0.34, 0.80, 1.0);
		vec3 hot_tint = vec3(1.0, 0.46, 0.16);
		float t_norm = clamp(bw.b, 0.0, 1.0);
		vec3 therm_col = t_norm < 0.45
			? mix(cold_tint, vec3(0.56, 0.68, 0.78), t_norm / 0.45)
			: mix(vec3(0.56, 0.68, 0.78), hot_tint, (t_norm - 0.45) / 0.55);
		float pulse = 0.85 + 0.15 * sin(time_sec * 2.8 + wp.x * 0.5 + wp.y * 0.5);
		col = mix(metal_base, therm_col * pulse, lattice * 0.68 + 0.18);
		col = mix(col, vec3(0.12, 0.15, 0.20), seam * 0.72);
		out_a = 0.92;
	}

	COLOR = vec4(col * dim_factor, out_a);
}
