shader_type canvas_item;
render_mode unshaded, blend_add;

// Klei/Biome/Unlit Transparent + Klei/TexturePage — Wave 11 Gas Pipe Tiers, Medical Clinic, Brackwax/Loom/Rehydrator & Critter Condo FX
// TEXTURE RGBA data map (WIDTH x HEIGHT):
//   R = Food Rehydrator Warm Steam, Milk Press / Milk Fat Separator Brackwax Gleam & Clothing Loom Weave Shimmer
//   G = Doctor Station & Disease Clinic Bio-Medical Cure Cross Aura
//   B = Gas Pipe Thermal Tiers (radiant_gas_pipe 0.65..1.0 emerald-gold shimmer, insulated_gas_pipe 0.25..0.55 ceramic-amber wrap)
//   A = Critter Condo Comfort Glow & Mini Liquid/Gas Pump Micro-Vortex Bubbles
uniform sampler2D campfire_ember_tex : filter_linear, repeat_enable;
uniform sampler2D sublim_bubble_tex : filter_linear, repeat_enable;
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

	// 1) R: Rehydrator Steam, Brackwax Separator Gleam, Clothing Loom & Egg Cracker Craft Glow
	if (d.r > 0.05) {
		vec2 em_uv = fract(cell_uv * 0.85 + vec2(sin(sim_time * 2.2) * 0.08, sim_time * 0.85));
		vec4 em = texture(campfire_ember_tex, em_uv);
		float halo = (1.0 - smoothstep(0.10, 0.49, dist)) * (0.48 + 0.52 * max(em.r, em.a));
		vec3 rcol = (d.r > 0.62) ? vec3(1.0, 0.68, 0.30) : vec3(0.92, 0.56, 0.98);
		float e_r = d.r * halo * (0.76 + 0.24 * sin(sim_time * 5.8 + cell_uv.x * 2.1));
		glow += rcol * e_r * 0.82;
		alpha = max(alpha, e_r * 0.64);
	}

	// 2) G: Doctor Station & Disease Clinic Medical Cure Cross Aura
	if (d.g > 0.05) {
		float h_bar = step(abs(centered.x), 0.22) * step(abs(centered.y), 0.075);
		float v_bar = step(abs(centered.y), 0.22) * step(abs(centered.x), 0.075);
		float med_cross = max(h_bar, v_bar);
		float pulse_ring = exp(-abs(dist - fract(sim_time * 0.70) * 0.46) * 18.0);
		float e_m = d.g * max(med_cross * 0.72, pulse_ring * 0.65);
		vec3 mcol = (d.g > 0.62) ? vec3(0.28, 1.0, 0.82) : vec3(0.42, 0.94, 0.62);
		glow += mcol * e_m * 0.88;
		alpha = max(alpha, e_m * 0.68);
	}

	// 3) B: Radiant Gas Pipe (Emerald-Gold Fast Gas Heat Exchange) vs Insulated Gas Pipe (Ceramic-Amber Shield)
	if (d.b > 0.05) {
		if (d.b > 0.60) {
			float fin = 0.55 + 0.45 * sin((fuv.x - fuv.y) * 22.0 + sim_time * 5.6);
			float band = 1.0 - smoothstep(0.12, 0.46, min(abs(fuv.x - 0.5), abs(fuv.y - 0.5)));
			float e_rg = d.b * band * fin * 0.58;
			glow += vec3(0.52, 1.0, 0.44) * e_rg;
			alpha = max(alpha, e_rg * 0.48);
		} else {
			float rim = exp(-abs(dist - 0.36) * 22.0);
			float e_ig = (d.b / 0.55) * rim * 0.42;
			glow += vec3(0.94, 0.76, 0.52) * e_ig;
			alpha = max(alpha, e_ig * 0.36);
		}
	}

	// 4) A: Critter Condo Cozy Aura & Mini Liquid/Gas Pump Micro-Bubbles (polluted_oxygen_bubble_fx_0)
	if (d.a > 0.05) {
		vec2 b_uv = fract(cell_uv * 0.9 + vec2(cos(sim_time * 1.7 + ang) * 0.06, sim_time * 0.95));
		vec4 bb = texture(sublim_bubble_tex, b_uv);
		float soft = (1.0 - smoothstep(0.10, 0.48, dist)) * (0.50 + 0.50 * max(bb.g, bb.a));
		vec3 acol = (d.a > 0.60) ? vec3(1.0, 0.58, 0.78) : vec3(0.42, 0.88, 1.0);
		float e_a = d.a * soft;
		glow += acol * e_a * 0.78;
		alpha = max(alpha, e_a * 0.60);
	}

	COLOR = vec4(glow, clamp(alpha, 0.0, 0.88));
}
