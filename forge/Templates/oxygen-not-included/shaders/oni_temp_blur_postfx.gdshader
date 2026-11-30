shader_type canvas_item;
render_mode unshaded;
// morluto/rea + SimDLL.pdb 역공학 복원:
// Klei/PostFX/Blur(_BlurredTemperature 5-tap 가우시안 열기·냉기 아지랑이)
// + LightBufferCompositor(_Thermal1Tex, _RadHaze1~3 잔류 방사선 펄스 RADIATION_LINGER_RATE=4)
// + GroundRenderer(_IsBackwallEdge 배경벽 경계 베벨 AO)
// + ElectricalUtilityNetwork(6초 과부하 예고 아크 스파크 & logic_ribbon_damage)

uniform sampler2D noise_tex : filter_linear, repeat_enable;
uniform vec2 grid_size = vec2(52.0, 34.0);
uniform float sim_time = 0.0;

void fragment() {
	vec2 texel = 1.0 / max(grid_size, vec2(1.0));
	// Klei/PostFX/Blur 5-tap 가우시안 커널 샘플링 (_BlurredTemperature / _RadHaze)
	vec4 c0 = texture(TEXTURE, UV);
	vec4 c1 = texture(TEXTURE, UV + vec2(texel.x, 0.0));
	vec4 c2 = texture(TEXTURE, UV - vec2(texel.x, 0.0));
	vec4 c3 = texture(TEXTURE, UV + vec2(0.0, texel.y));
	vec4 c4 = texture(TEXTURE, UV - vec2(0.0, texel.y));
	vec4 blur = c0 * 0.44 + (c1 + c2 + c3 + c4) * 0.14;

	float therm_blur = blur.r;   // _BlurredTemperature 열기(>60°C) 아지랑이
	float frost_blur = blur.g;   // _FrostTex 극저온(<0°C) 냉기 성에 헤이즈
	float rad_linger = blur.b;   // _RadHaze 잔류 방사선(RADIATION_LINGER_RATE=4) + RadialBeams 파동
	float arc_edge = c0.a;       // ElectricalUtilityNetwork 6초 과부하 아크 스파크 + _IsBackwallEdge

	if (therm_blur + frost_blur + rad_linger + arc_edge < 0.012) {
		discard;
	}

	vec2 world_cell = UV * grid_size;
	vec2 f = fract(world_cell);
	vec3 col = vec3(0.0);
	float alpha = 0.0;

	// R: _BlurredTemperature 고온 열기 아지랑이 상승 왜곡
	if (therm_blur > 0.02) {
		vec2 huv = world_cell * 0.32 + vec2(sin(sim_time * 2.2 + world_cell.y) * 0.08, sim_time * 0.42);
		float n = texture(noise_tex, huv).r;
		float wave = 0.55 + 0.45 * sin(world_cell.y * 7.5 - sim_time * 6.5 + n * 5.0);
		float tv = therm_blur * wave * (0.45 + 0.55 * n);
		col += mix(vec3(1.0, 0.48, 0.12), vec3(1.0, 0.85, 0.35), n) * tv * 0.85;
		alpha = max(alpha, tv * 0.46);
	}

	// G: _FrostTex 극저온 성에 블러 후광
	if (frost_blur > 0.02) {
		vec2 fuv = world_cell * 0.40 + vec2(-sim_time * 0.05, sim_time * 0.07);
		float crystal = texture(noise_tex, fuv).g;
		float rim = smoothstep(0.45, 0.0, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
		float fv = frost_blur * (0.45 + 0.55 * crystal + rim * 0.35);
		col += mix(vec3(0.46, 0.84, 1.0), vec3(0.88, 0.97, 1.0), crystal) * fv * 0.78;
		alpha = max(alpha, fv * 0.44);
	}

	// B: _RadHaze 잔류 방사선(RADIATION_LINGER_RATE=4) 펄스 파동
	if (rad_linger > 0.02) {
		vec2 ruv = world_cell * 0.36 + vec2(sim_time * 0.16, -sim_time * 0.14);
		float rn = texture(noise_tex, ruv).r;
		float ring = 0.60 + 0.40 * sin(length(f - 0.5) * 14.0 - sim_time * 5.5 + rn * 3.0);
		float rv = rad_linger * ring * (0.55 + 0.45 * rn);
		col += mix(vec3(0.32, 0.98, 0.46), vec3(0.76, 1.0, 0.30), rn) * rv * 0.95;
		alpha = max(alpha, rv * 0.52);
	}

	// A: ElectricalUtilityNetwork 6초 과부하 예고 아크 스파크 & _IsBackwallEdge
	if (arc_edge > 0.02) {
		if (arc_edge > 0.45) {
			// 고전압 과부하 경고 전기 스파크 (0..6초 예고 → 6초+ 손상)
			float bolt = smoothstep(0.11, 0.0, abs((f.y - 0.5) - sin((f.x + sim_time * 3.0) * 18.0) * 0.22));
			float flash = 0.55 + 0.45 * sin(sim_time * 24.0 + world_cell.x * 3.1);
			float sv = clamp(bolt * 1.15 + 0.25, 0.0, 1.0) * arc_edge * flash;
			col += mix(vec3(1.0, 0.55, 0.12), vec3(1.0, 0.96, 0.58), bolt) * sv * 1.25;
			alpha = max(alpha, sv * 0.88);
		} else {
			// _IsBackwallEdge 배경벽 경계 미세 림 하이라이트
			float edge = smoothstep(0.16, 0.0, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
			float ev = edge * arc_edge * 0.75;
			col += vec3(0.45, 0.62, 0.82) * ev;
			alpha = max(alpha, ev * 0.35);
		}
	}

	COLOR = vec4(col, clamp(alpha, 0.0, 0.86));
}
