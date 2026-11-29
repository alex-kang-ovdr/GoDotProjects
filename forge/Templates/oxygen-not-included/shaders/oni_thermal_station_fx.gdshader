shader_type canvas_item;
render_mode unshaded, blend_add;

// Klei/TexturePage + Klei/Unlit Transparent — Wave 10 Thermal, Cryo, Pipe-Tier & Sanitizer FX
// TEXTURE RGBA data map (WIDTH x HEIGHT):
//   R = Active Burner Flame & Heater Shimmer (gas_range / food_dehydrator flame >0.62, space_heater / liquid_tepidizer convective shimmer 0.25..0.58)
//   G = Cryo Crystallization & Splash Radial Spark (ice_maker >0.60, mechanical_surfboard wave spray 0.25..0.55)
//   B = Pipe Thermal Tier Aura (radiant_liquid_pipe 0.65..1.0 copper-gold shimmer, insulated_liquid_pipe 0.25..0.55 ceramic shield)
//   A = Germicidal UV Chlorine-Bleach Mist (hand_sanitizer / ore_scrubber >0.15)
uniform sampler2D burner_flame_tex : filter_linear, repeat_enable;
uniform sampler2D cryo_spark_tex : filter_linear, repeat_enable;
uniform vec2 grid_size = vec2(48.0, 32.0);
uniform float sim_time = 0.0;

void fragment() {
	vec2 cell_uv = UV * grid_size;
	vec2 fuv = fract(cell_uv);
	vec2 centered = fuv - vec2(0.5);
	float dist = length(centered);
	vec4 d = texture(TEXTURE, UV);

	vec3 glow = vec3(0.0);
	float alpha = 0.0;

	// 1) R: Gas Range / Dehydrator Methane Burner Flame & Space Heater / Tepidizer Convective Shimmer
	if (d.r > 0.05) {
		if (d.r > 0.60) {
			vec2 fl_uv = vec2(fuv.x * 1.35 + sin(sim_time * 7.5 + cell_uv.x) * 0.06, fract(fuv.y * 1.2 + sim_time * 2.6));
			vec4 fl_s = texture(burner_flame_tex, fl_uv);
			float tongue = smoothstep(0.52, 0.08, abs(fuv.x - 0.5)) * smoothstep(0.05, 0.85, fuv.y);
			float flicker = 0.72 + 0.28 * sin(sim_time * 16.0 + cell_uv.x * 3.7);
			vec3 blue_core = vec3(0.24, 0.68, 1.0);
			vec3 amber_tip = vec3(1.0, 0.56, 0.14);
			vec3 fcol = mix(amber_tip, blue_core, smoothstep(0.25, 0.80, fuv.y));
			float e = d.r * tongue * flicker * (0.45 + 0.55 * max(fl_s.r, fl_s.a));
			glow += fcol * e * 0.92;
			alpha = max(alpha, e * 0.76);
		} else {
			float ring = exp(-abs(dist - fract(sim_time * 0.85 + cell_uv.x * 0.17) * 0.48) * 18.0);
			float wave = 0.6 + 0.4 * sin(fuv.y * 14.0 - sim_time * 6.0);
			float e_h = (d.r / 0.58) * (ring * 0.65 + (1.0 - smoothstep(0.15, 0.50, dist)) * 0.35 * wave);
			glow += vec3(1.0, 0.44, 0.16) * e_h * 0.62;
			alpha = max(alpha, e_h * 0.50);
		}
	}

	// 2) G: Ice Maker Cryo Crystallization & Mechanical Surfboard Wave Spray
	if (d.g > 0.05) {
		float ang = atan(centered.y, centered.x);
		vec2 sp_uv = vec2(ang * 0.3183 + sim_time * 0.35, dist * 1.8 - sim_time * 0.9);
		vec4 sp_s = texture(cryo_spark_tex, sp_uv);
		float hex_ray = pow(0.5 + 0.5 * cos(ang * 6.0 + sim_time * 2.4), 3.0);
		float radial = (1.0 - smoothstep(0.08, 0.50, dist)) * (0.45 + 0.55 * hex_ray + 0.35 * sp_s.r);
		vec3 ccol = (d.g > 0.58) ? vec3(0.46, 0.90, 1.0) : vec3(0.22, 0.82, 0.98);
		float e_c = d.g * radial;
		glow += ccol * e_c * 0.78;
		alpha = max(alpha, e_c * 0.62);
	}

	// 3) B: Radiant Liquid Pipe (Copper-Gold Fast Heat Exchange) vs Insulated Pipe (Ceramic Shield)
	if (d.b > 0.05) {
		if (d.b > 0.60) {
			float fin = 0.55 + 0.45 * sin((fuv.x + fuv.y) * 22.0 - sim_time * 5.2);
			float band = 1.0 - smoothstep(0.12, 0.46, min(abs(fuv.x - 0.5), abs(fuv.y - 0.5)));
			float e_r = d.b * band * fin * 0.58;
			glow += vec3(1.0, 0.68, 0.22) * e_r;
			alpha = max(alpha, e_r * 0.48);
		} else {
			float rim = exp(-abs(dist - 0.36) * 22.0);
			float e_i = (d.b / 0.55) * rim * 0.42;
			glow += vec3(0.56, 0.74, 0.92) * e_i;
			alpha = max(alpha, e_i * 0.36);
		}
	}

	// 4) A: Hand Sanitizer & Ore Scrubber Germicidal Chlorine-Bleach Mist
	if (d.a > 0.05) {
		vec2 m_uv = fract(cell_uv * 0.65 + vec2(sin(sim_time * 1.9), -sim_time * 0.55));
		float mist = texture(cryo_spark_tex, m_uv).g;
		float halo = (1.0 - smoothstep(0.10, 0.48, dist)) * (0.55 + 0.45 * mist);
		float e_s = d.a * halo * (0.75 + 0.25 * sin(sim_time * 6.5 + cell_uv.x));
		glow += vec3(0.38, 1.0, 0.72) * e_s * 0.72;
		alpha = max(alpha, e_s * 0.56);
	}

	COLOR = vec4(glow, clamp(alpha, 0.0, 0.88));
}
