shader_type canvas_item;
render_mode unshaded, blend_add;

// Klei/Sprite2DMask + Sparkle — Wave 10 Printing Pod Dimensional Vortex, Engie's Tune-Up, Micronutrient & Wire/Logic Bridge FX
// TEXTURE RGBA data map (WIDTH x HEIGHT):
//   R = Printing Pod Dimensional Swirl Vortex (pod center, boosted when care package / duplicant print is ready)
//   G = Engie's Tune-Up (+50% Generator Wattage) Golden Microchip Upgrade Aura
//   B = Farm Station Micronutrient (2.0x Greenhouse Growth) & Culinary Spice Emerald Sparkle
//   A = Wire Bridge / Logic Bridge / Solid Filter / Smart Storage Signal Arc
uniform sampler2D portal_swirl_tex : filter_linear, repeat_enable;
uniform sampler2D tuneup_spark_tex : filter_linear, repeat_enable;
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

	// 1) R: Printing Pod Dimensional Swirl Vortex (dream_tear_swirly_0)
	if (d.r > 0.05) {
		float rot = sim_time * 1.35 - dist * 5.2;
		float cs = cos(rot);
		float sn = sin(rot);
		vec2 ruv = vec2(centered.x * cs - centered.y * sn, centered.x * sn + centered.y * cs) + vec2(0.5);
		vec4 sw = texture(portal_swirl_tex, clamp(ruv, vec2(0.02), vec2(0.98)));
		float spiral = 0.55 + 0.45 * sin(ang * 3.0 - dist * 14.0 + sim_time * 4.2);
		float mask = (1.0 - smoothstep(0.12, 0.50, dist)) * spiral * (0.50 + 0.50 * max(sw.r, sw.b));
		vec3 pcol = mix(vec3(0.32, 0.86, 1.0), vec3(0.84, 0.46, 1.0), 0.5 + 0.5 * sin(sim_time * 2.2 + dist * 6.0));
		float e_p = d.r * mask;
		glow += pcol * e_p * 0.90;
		alpha = max(alpha, e_p * 0.72);
	}

	// 2) G: Engie's Tune-Up (+50% Generator Wattage) Golden Upgrade Aura (building_upgrade_fx_0)
	if (d.g > 0.05) {
		vec2 up_uv = vec2(fuv.x, fract(fuv.y + sim_time * 0.95));
		vec4 up_s = texture(tuneup_spark_tex, up_uv);
		float chev = smoothstep(0.24, 0.0, abs(fract(fuv.y * 2.0 + sim_time * 1.4 - abs(fuv.x - 0.5) * 0.9) - 0.5));
		float mask_g = (1.0 - smoothstep(0.16, 0.49, dist)) * (0.45 * chev + 0.55 * max(up_s.r, up_s.a));
		float e_g = d.g * mask_g;
		glow += vec3(1.0, 0.84, 0.24) * e_g * 0.88;
		alpha = max(alpha, e_g * 0.68);
	}

	// 3) B: Greenhouse Micronutrient (2.0x Crop Growth) & Spice Grinder Emerald-Gold Sparkle
	if (d.b > 0.05) {
		vec2 b_uv = fract(cell_uv * 0.8 + vec2(0.0, sim_time * 0.65));
		float sp = texture(tuneup_spark_tex, b_uv).g;
		float twinkle = pow(0.5 + 0.5 * sin(ang * 4.0 + sim_time * 4.8 + cell_uv.x * 2.3), 3.0);
		float e_b = d.b * (1.0 - smoothstep(0.10, 0.48, dist)) * (0.48 + 0.52 * max(sp, twinkle));
		glow += mix(vec3(0.26, 1.0, 0.52), vec3(0.96, 0.92, 0.34), twinkle * 0.45) * e_b * 0.80;
		alpha = max(alpha, e_b * 0.62);
	}

	// 4) A: Wire Bridge / Logic Bridge / Solid Filter / Smart Storage Signal Arc
	if (d.a > 0.05) {
		float arc = smoothstep(0.18, 0.0, abs(fuv.y - (0.5 - 0.22 * sin(fuv.x * 3.14159)))) * smoothstep(0.48, 0.08, abs(fuv.x - 0.5));
		float pulse = 0.55 + 0.45 * sin(fuv.x * 12.0 - sim_time * 8.5);
		float ring = exp(-abs(dist - 0.34) * 20.0);
		float e_a = d.a * max(arc * pulse, ring * 0.70);
		vec3 acol = (d.a > 0.62) ? vec3(0.32, 1.0, 0.66) : vec3(1.0, 0.64, 0.24);
		glow += acol * e_a * 0.82;
		alpha = max(alpha, e_a * 0.66);
	}

	COLOR = vec4(glow, clamp(alpha, 0.0, 0.88));
}
