shader_type canvas_item;
render_mode blend_add;

// Klei/TexturePage + Klei/Biome/Unlit Transparent + Klei/PostFX/Desaturate 역공학 포팅
// R: 픽셀 팩(PixelPack) 4채널 RGB 네온 스트립 (초록 신호=사이버 에메랄드/시안, 빨강 신호=앰버/마젠타)
// G: 배관·컨베이어 브리지(Liquid/Gas/Solid Bridge) 교차 점프 아크 셰브론 파동
// B: 위대한 기념비(GreatMonument) 다이아몬드 프리즘 굴절 오라 (normal_diamond)
// A: 신호 멀티플렉서(MUX) 및 배관 원소 센서 홀로그램 인디케이터

uniform sampler2D diamond_normal_tex : filter_linear, repeat_enable;
uniform sampler2D ceres_debris_tex : source_color, filter_linear, repeat_enable;
uniform float anim_time = 0.0;

void fragment() {
	vec4 mask = texture(TEXTURE, UV);
	vec2 grid_uv = UV * vec2(48.0, 32.0);
	vec2 cell_uv = fract(grid_uv);
	vec2 centered = cell_uv - vec2(0.5);
	float dist = length(centered);

	vec3 col = vec3(0.0);
	float alpha = 0.0;

	// 1) R: PixelPack 4픽셀 스트립 디스플레이
	if (mask.r > 0.05) {
		float px_idx = floor(cell_uv.x * 4.0);
		float px_edge = smoothstep(0.04, 0.14, fract(cell_uv.x * 4.0)) * smoothstep(0.96, 0.86, fract(cell_uv.x * 4.0));
		float v_band = smoothstep(0.42, 0.18, abs(centered.y));
		float phase = anim_time * 3.2 + px_idx * 1.15;
		vec3 pal_green = vec3(0.18 + 0.25 * sin(phase), 0.92, 0.68 + 0.30 * cos(phase));
		vec3 pal_red = vec3(0.96, 0.34 + 0.24 * sin(phase), 0.56 + 0.28 * cos(phase));
		vec3 px_col = (mask.r > 0.60) ? pal_green : pal_red;
		float inten = px_edge * v_band * (0.78 + 0.22 * sin(phase * 2.0));
		col += px_col * inten * 0.92;
		alpha = max(alpha, inten * 0.88);
	}

	// 2) G: Conduit Bridge 아크 점프 셰브론 파동
	if (mask.g > 0.02) {
		float arc_y = centered.y + 0.22 * sin(cell_uv.x * 3.14159);
		float arc_band = smoothstep(0.24, 0.04, abs(arc_y));
		float chev = 0.5 + 0.5 * sin(cell_uv.x * 18.84 - anim_time * 9.0);
		vec3 br_col = mix(vec3(0.28, 0.78, 1.0), vec3(0.52, 1.0, 0.82), chev);
		col += br_col * mask.g * arc_band * (0.45 + 0.55 * chev);
		alpha = max(alpha, mask.g * arc_band * 0.75);
	}

	// 3) B: GreatMonument 다이아몬드 프리즘 굴절 후광 (normal_diamond + ceres_debris)
	if (mask.b > 0.02) {
		vec2 nrm = texture(diamond_normal_tex, fract(grid_uv * 0.25 + vec2(anim_time * 0.08, -anim_time * 0.06))).rg * 2.0 - 1.0;
		vec3 spk = texture(ceres_debris_tex, fract(grid_uv * 0.30 + nrm * 0.12)).rgb;
		float halo = smoothstep(0.68, 0.04, dist) * (0.72 + 0.28 * sin(anim_time * 3.6 + nrm.x * 4.0));
		vec3 prism = vec3(
			0.65 + 0.35 * sin(anim_time * 2.2 + nrm.x * 3.0),
			0.82 + 0.18 * cos(anim_time * 2.7 + nrm.y * 3.0),
			1.0
		);
		col += (prism * 0.75 + spk * 0.45) * mask.b * halo;
		alpha = max(alpha, mask.b * halo * 0.85);
	}

	// 4) A: Logic Multiplexer / Pipe Element Sensor 홀로그램 링
	if (mask.a > 0.02) {
		float ring = smoothstep(0.44, 0.28, dist) * smoothstep(0.12, 0.26, dist);
		float pulse = 0.65 + 0.35 * sin(anim_time * 7.0 + grid_uv.y * 2.0);
		col += vec3(0.38, 0.96, 0.78) * mask.a * ring * pulse * 0.75;
		alpha = max(alpha, mask.a * ring * 0.72);
	}

	COLOR = vec4(col, clamp(alpha, 0.0, 1.0));
}
