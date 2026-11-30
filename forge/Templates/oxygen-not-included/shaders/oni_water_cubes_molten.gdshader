shader_type canvas_item;
render_mode unshaded;
// morluto/rea + SimDLL.pdb 역공학 복원:
// WaterCubes(_MoltenMetalColor, _CursorWorldPosition) + SimDLL::UpdateLiquidPropertyTexture(0.45 메니스커스)
// + LiquidShaderProperties(_TextureScrollSpeeds) + WorldDamage.leakEffect(정수압 균열 누수)
// + FallingWater(FORCED_ALPHA=191/255=0.749) + SimDLL::DoSublimation(1.8kg 승화 증기)

uniform sampler2D ember_tex : filter_linear, repeat_enable;
uniform sampler2D bubble_tex : filter_linear, repeat_enable;
uniform vec2 grid_size = vec2(52.0, 34.0);
uniform float sim_time = 0.0;
uniform vec2 cursor_world_pos = vec2(-100.0, -100.0);
uniform vec4 molten_metal_color = vec4(1.0, 0.42, 0.08, 1.0);
uniform vec2 texture_scroll_speeds = vec2(0.18, -0.32);
uniform float meniscus_offset = 0.45;
uniform float forced_alpha = 0.749;

void fragment() {
	vec4 m = texture(TEXTURE, UV);
	float hydro_v = m.r;   // 정수압 액체 메니스커스 & 커서 근접 파문
	float molten_v = m.g;  // 용융 금속/마그마 백열 광택 (_MoltenMetalColor)
	float leak_v = m.b;    // 정수압 벽체 균열 & 누수 제트 (WorldDamage.leakEffect)
	float subl_v = m.a;    // 낙하 액적(FORCED_ALPHA) & 1.8kg 승화 가스 피어오름

	if (hydro_v + molten_v + leak_v + subl_v < 0.01) {
		discard;
	}

	vec2 world_cell = UV * grid_size;
	vec2 f = fract(world_cell);
	vec3 col = vec3(0.0);
	float alpha = 0.0;

	// R: SimDLL UpdateLiquidPropertyTexture(0.45 메니스커스 곡선) + _CursorWorldPosition 인터랙티브 파문
	if (hydro_v > 0.02) {
		vec2 suv = world_cell * 0.42 + texture_scroll_speeds * sim_time;
		float bub = texture(bubble_tex, suv).r;
		float meniscus = smoothstep(0.18, 0.0, abs(f.y - (1.0 - clamp(meniscus_offset + hydro_v * 0.45, 0.2, 0.92))));
		float cdist = length(world_cell - cursor_world_pos);
		float ripple = exp(-cdist * 0.75) * (0.55 + 0.45 * sin(cdist * 9.0 - sim_time * 8.0));
		float crest = clamp(meniscus * 0.65 + bub * 0.25 + ripple * 0.85, 0.0, 1.0) * hydro_v;
		col += mix(vec3(0.28, 0.78, 1.0), vec3(0.86, 0.97, 1.0), clamp(meniscus + ripple, 0.0, 1.0)) * crest;
		alpha = max(alpha, crest * 0.62);
	}

	// G: WaterCubes._MoltenMetalColor 용융 금속/마그마 백열 슬래그 대류
	if (molten_v > 0.02) {
		vec2 muv1 = world_cell * 0.35 + vec2(sim_time * 0.14, -sim_time * 0.10);
		vec2 muv2 = world_cell * 0.60 + vec2(-sim_time * 0.19, sim_time * 0.12);
		float slag = texture(ember_tex, muv1).r * 0.6 + texture(ember_tex, muv2).g * 0.4;
		float pulse = 0.75 + 0.25 * sin(sim_time * 4.2 + world_cell.x * 1.4);
		vec3 incand = mix(molten_metal_color.rgb, vec3(1.0, 0.94, 0.62), clamp(slag * 1.35, 0.0, 1.0));
		float mv = molten_v * (0.45 + 0.55 * slag) * pulse;
		col += incand * mv * 1.25;
		alpha = max(alpha, mv * 0.82);
	}

	// B: SimDLL DoPressureBreak + WorldDamage.leakEffect 정수압 벽체 균열 & 고압 분출 물줄기
	if (leak_v > 0.02) {
		float crack = smoothstep(0.08, 0.0, abs((f.x - 0.5) + sin(f.y * 12.0 + world_cell.x) * 0.14));
		float jet_y = fract(f.y * 2.5 - sim_time * 3.8);
		float spray = smoothstep(0.28, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.4, jet_y) * smoothstep(1.0, 0.5, jet_y);
		float blink = 0.65 + 0.35 * sin(sim_time * 11.0);
		vec3 lcol = mix(vec3(0.32, 0.86, 1.0), vec3(1.0, 0.72, 0.22), crack * 0.65);
		float lv = clamp(crack * 0.85 + spray * 0.90, 0.0, 1.0) * leak_v * blink;
		col += lcol * lv * 1.2;
		alpha = max(alpha, lv * 0.86);
	}

	// A: FallingWater(FORCED_ALPHA=0.749) 낙하 물방울 + DoSublimation(1.8kg) 승화 기체 피어오름
	if (subl_v > 0.02) {
		vec2 wuv = world_cell * 0.55 + vec2(sin(sim_time * 1.6 + world_cell.y) * 0.08, sim_time * 0.55);
		float wisp = texture(bubble_tex, wuv).r;
		float streak = smoothstep(0.18, 0.0, abs(f.x - 0.5 + sin(f.y * 8.0 + sim_time * 4.0) * 0.16));
		float sv = clamp(wisp * 0.7 + streak * 0.45, 0.0, 1.0) * subl_v * forced_alpha;
		col += vec3(0.62, 0.96, 0.88) * sv;
		alpha = max(alpha, sv * 0.68);
	}

	COLOR = vec4(col, clamp(alpha, 0.0, 0.90));
}
