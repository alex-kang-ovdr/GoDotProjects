shader_type canvas_item;
render_mode unshaded, blend_add;

// Klei/AnimationSimple + Klei/Sprite2DMask — Wave 11 Rocketry Biodiesel/SolidBooster, Mission Control Uplink, Gantry & 4kW/Demux FX
// TEXTURE RGBA data map (WIDTH x HEIGHT):
//   R = Biodiesel Engine & Solid Booster Ignition Plume / Thruster Corona (biodiesel_engine / solid_booster)
//   G = Mission Control Orbital Telemetry Beam & Gantry Walkway Beacon (mission_control / gantry)
//   B = Space Rift / Radbolt Uplink Vortex (radbolt_gen / planetarium / telescope orbital scan)
//   A = Large 4kW Power Transformer & 1->4 Logic Demultiplexer High-Frequency Bus Pulse
uniform sampler2D tear_vortex_tex : filter_linear, repeat_enable;
uniform sampler2D hep_projectile_tex : filter_linear, repeat_enable;
uniform vec2 grid_size = vec2(48.0, 32.0);
uniform float sim_time = 0.0;

void fragment() {
	vec2 cell_uv = UV * grid_size;
	vec2 fuv = fract(cell_uv);
	vec2 centered = fuv - vec2(0.5);
	float dist = length(centered);
	float ang = atan(centered.y, centered.x);
	vec4 d = texture(TEXTURE, UV);

	vec3 glow = vec3(0.0);
	float alpha = 0.0;

	// 1) R: Biodiesel Engine (emerald-gold bio-plume) & Solid Booster (white-orange SRB exhaust)
	if (d.r > 0.05) {
		vec2 p_uv = vec2(fuv.x, fract(fuv.y * 1.4 - sim_time * 3.2));
		vec4 pr = texture(hep_projectile_tex, p_uv);
		float jet = smoothstep(0.48, 0.06, abs(fuv.x - 0.5)) * smoothstep(0.02, 0.88, fuv.y);
		float pulse = 0.72 + 0.28 * sin(sim_time * 18.0 + cell_uv.x * 2.9);
		vec3 bcol = (d.r > 0.62) ? mix(vec3(0.32, 1.0, 0.58), vec3(1.0, 0.84, 0.26), fuv.y) : vec3(1.0, 0.58, 0.18);
		float e_r = d.r * jet * pulse * (0.48 + 0.52 * max(pr.r, pr.a));
		glow += bcol * e_r * 0.94;
		alpha = max(alpha, e_r * 0.76);
	}

	// 2) G: Mission Control Skyward Telemetry Beam & Gantry Guidance Strip
	if (d.g > 0.05) {
		if (d.g > 0.58) {
			float beam = smoothstep(0.26, 0.02, abs(fuv.x - 0.5)) * (0.55 + 0.45 * sin(fuv.y * 18.0 + sim_time * 9.0));
			vec2 u_uv = vec2(fuv.x, fract(fuv.y + sim_time * 2.1));
			float pk = texture(hep_projectile_tex, u_uv).g;
			float e_m = d.g * (beam * 0.72 + pk * 0.28 * (1.0 - smoothstep(0.10, 0.48, dist)));
			glow += vec3(0.28, 0.92, 1.0) * e_m * 0.86;
			alpha = max(alpha, e_m * 0.68);
		} else {
			float chevron = smoothstep(0.20, 0.0, abs(fract(fuv.x * 2.5 - sim_time * 1.8) - 0.5)) * smoothstep(0.42, 0.12, abs(fuv.y - 0.5));
			float e_g = (d.g / 0.55) * chevron * 0.78;
			glow += vec3(1.0, 0.76, 0.22) * e_g;
			alpha = max(alpha, e_g * 0.58);
		}
	}

	// 3) B: Temporal/Cosmic Vortex (temporal_tear_closed)
	if (d.b > 0.05) {
		float rot = -sim_time * 1.15 + dist * 4.6;
		float cs = cos(rot);
		float sn = sin(rot);
		vec2 tuv = vec2(centered.x * cs - centered.y * sn, centered.x * sn + centered.y * cs) + vec2(0.5);
		vec4 tv = texture(tear_vortex_tex, clamp(tuv, vec2(0.02), vec2(0.98)));
		float ring = (1.0 - smoothstep(0.10, 0.50, dist)) * (0.48 + 0.52 * max(tv.r, tv.b));
		vec3 tcol = mix(vec3(0.48, 0.95, 0.78), vec3(0.72, 0.42, 1.0), 0.5 + 0.5 * sin(ang * 2.0 + sim_time * 2.6));
		float e_b = d.b * ring;
		glow += tcol * e_b * 0.85;
		alpha = max(alpha, e_b * 0.68);
	}

	// 4) A: Large 4kW Transformer Inductive Coil & 1->4 Demultiplexer Routing Pulse
	if (d.a > 0.05) {
		float coil = exp(-abs(dist - 0.33) * 20.0) * (0.60 + 0.40 * sin(ang * 4.0 - sim_time * 7.5));
		float cross_ln = max(smoothstep(0.10, 0.0, abs(fuv.x - 0.5)), smoothstep(0.10, 0.0, abs(fuv.y - 0.5))) * (1.0 - smoothstep(0.15, 0.46, dist));
		float e_a = d.a * max(coil, cross_ln * 0.68);
		vec3 acol = (d.a > 0.62) ? vec3(0.36, 1.0, 0.72) : vec3(1.0, 0.70, 0.26);
		glow += acol * e_a * 0.82;
		alpha = max(alpha, e_a * 0.64);
	}

	COLOR = vec4(glow, clamp(alpha, 0.0, 0.88));
}
