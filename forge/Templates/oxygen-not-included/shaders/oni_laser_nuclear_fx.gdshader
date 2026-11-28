shader_type canvas_item;
render_mode blend_add;

// Klei/AnimationSimple + Klei/Sprite2DMask + Klei/Unlit Transparent 역공학 포팅
// R: 로보 마이너(AutoMiner) 원격 레이저 채굴 빔 · 스캔 파동
// G: 우라늄 원심분리기(UraniumCentrifuge) 체렌코프 핵플라즈마 코로나
// B: 전도성 패널(ContactConductivePipeBridge) 진공 열전달 플럭스 광휘
// A: 유정 굴착기(OilWellCap) 고압 증기·천연가스 분출 이펙트

uniform sampler2D laser_beam_tex : source_color, filter_linear, repeat_enable;
uniform sampler2D nuclear_glow_tex : source_color, filter_linear, repeat_enable;
uniform float anim_time = 0.0;

void fragment() {
	vec4 mask = texture(TEXTURE, UV);
	vec2 grid_uv = UV * vec2(48.0, 32.0);
	vec2 cell_uv = fract(grid_uv);
	vec2 centered = cell_uv - vec2(0.5);
	float dist = length(centered);

	vec3 col = vec3(0.0);
	float alpha = 0.0;

	// 1) R: AutoMiner 레이저 채굴 에너지 파동 + laser_long_0 텍스처 스트립
	if (mask.r > 0.02) {
		vec2 l_uv = vec2(fract(cell_uv.x - anim_time * 3.4), cell_uv.y);
		vec4 l_tex = texture(laser_beam_tex, l_uv);
		float core = exp(-dist * 4.2) * (0.72 + 0.28 * sin(anim_time * 18.0 + grid_uv.x * 2.3));
		float scan = smoothstep(0.48, 0.12, abs(centered.y)) * (0.45 + 0.55 * l_tex.r);
		vec3 laser_c = mix(vec3(1.0, 0.42, 0.14), vec3(1.0, 0.92, 0.48), core);
		col += laser_c * mask.r * (core * 0.95 + scan * 0.55);
		alpha = max(alpha, mask.r * 0.88);
	}

	// 2) G: UraniumCentrifuge 체렌코프 에메랄드 핵플라즈마 + nuclear_waste_barrel_fx_0
	if (mask.g > 0.02) {
		vec2 n_uv = fract(grid_uv * 0.35 + vec2(sin(anim_time * 0.7) * 0.18, -anim_time * 0.42));
		vec4 n_tex = texture(nuclear_glow_tex, n_uv);
		float ring = smoothstep(0.52, 0.08, dist) * (0.68 + 0.32 * sin(anim_time * 6.5 - dist * 10.0));
		vec3 nuc_c = mix(vec3(0.18, 0.96, 0.42), vec3(0.68, 1.0, 0.36), n_tex.g);
		col += nuc_c * mask.g * ring * (0.65 + 0.55 * n_tex.a);
		alpha = max(alpha, mask.g * ring * 0.85);
	}

	// 3) B: ContactConductivePipeBridge 진공 열교환 패널 플럭스 리플
	if (mask.b > 0.02) {
		float wave = 0.5 + 0.5 * sin(cell_uv.x * 12.566 - anim_time * 7.5);
		float bar = smoothstep(0.44, 0.10, abs(centered.y));
		vec3 cond_c = mix(vec3(0.24, 0.84, 1.0), vec3(1.0, 0.64, 0.24), wave);
		col += cond_c * mask.b * bar * 0.62;
		alpha = max(alpha, mask.b * bar * 0.65);
	}

	// 4) A: OilWellCap 고압 유정 열기·천연가스 아지랑이
	if (mask.a > 0.02) {
		vec2 o_uv = fract(grid_uv * 0.5 + vec2(0.0, -anim_time * 0.85));
		float plume = texture(nuclear_glow_tex, o_uv).r * smoothstep(0.55, 0.05, dist);
		col += vec3(0.96, 0.56, 0.18) * mask.a * plume * 0.70;
		alpha = max(alpha, mask.a * plume * 0.72);
	}

	COLOR = vec4(col, clamp(alpha, 0.0, 1.0));
}
