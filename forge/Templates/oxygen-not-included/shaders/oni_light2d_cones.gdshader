shader_type canvas_item;
render_mode unshaded, blend_add;
// morluto/rea Wave 2 역공학 복원:
// Light2D(_LightPos, _LightDirectionAngle, _TintColor, _ColorRange, _PropertyWorldLight)
// + LightGridManager(DEFAULT_FALLOFF_RATE = 0.5)
// + NuclearReactorConfig(2400 rad 가동 체렌코프 / 4800 rad 3000K 노심용융 경보)
// + HighEnergyParticle(HEPcollideFX / hep_impact_kanim) + BionicBatteryMonitor(200W 충전/윤활 스파크)

uniform sampler2D light_cone_tex : filter_linear, repeat_disable;
uniform sampler2D sparkle_tex : filter_linear, repeat_enable;
uniform vec2 grid_size = vec2(48.0, 32.0);
uniform float sim_time = 0.0;
uniform float falloff_rate = 0.5;
uniform vec4 tint_color = vec4(1.0, 0.94, 0.72, 1.0);

void fragment() {
	vec4 m = texture(TEXTURE, UV);
	float cone_lux = m.r;     // Light2D 방향성 콘·1/(1+0.5*d) Lux 감쇠 광원
	float reactor_v = m.g;    // 원자로 2400 rad 체렌코프(0.4..0.6) / 4800 rad 3000K 멜트다운(>0.75)
	float hep_v = m.b;        // HEPcollideFX 고에너지 입자 충돌 충격파 링
	float bionic_v = m.a;     // 바이오닉 복제체 파워뱅크 충전(0.4..0.6) / 윤활 부족 경고(>0.75)

	if (cone_lux + reactor_v + hep_v + bionic_v < 0.015) {
		discard;
	}

	vec2 cell_uv = UV * grid_size;
	vec2 f = fract(cell_uv);
	vec2 c = f - vec2(0.5);
	float dist = length(c);
	vec3 col = vec3(0.0);
	float alpha = 0.0;

	// R: Light2D + LightGridManager(DEFAULT_FALLOFF_RATE = 0.5) 원추형 광원 산란
	if (cone_lux > 0.02) {
		float cone_s = texture(light_cone_tex, clamp(f, vec2(0.02), vec2(0.98))).r;
		float rad_att = 1.0 / (1.0 + falloff_rate * dist * 4.5);
		float shimmer = 0.88 + 0.12 * sin(sim_time * 3.1 + cell_uv.x * 1.7);
		float lv = cone_lux * clamp(cone_s * 0.65 + rad_att * 0.55, 0.0, 1.0) * shimmer;
		col += tint_color.rgb * lv * 0.52;
		alpha = max(alpha, lv * 0.36);
	}

	// G: NuclearReactorConfig (2400 rad 정상 체렌코프 청록 vs 4800 rad 3000K 멜트다운 적황)
	if (reactor_v > 0.02) {
		float pulse = 0.68 + 0.32 * sin(sim_time * (reactor_v > 0.72 ? 14.0 : 5.0) - dist * 12.0);
		float core = (1.0 - smoothstep(0.06, 0.49, dist)) * pulse;
		vec3 rcol = (reactor_v > 0.72) ? mix(vec3(1.0, 0.22, 0.06), vec3(1.0, 0.88, 0.25), core) : mix(vec3(0.10, 0.82, 1.0), vec3(0.55, 1.0, 0.92), core);
		float rv = reactor_v * core;
		col += rcol * rv * 1.15;
		alpha = max(alpha, rv * 0.84);
	}

	// B: HighEnergyParticle HEPcollideFX 방사선 볼트 충격파 링
	if (hep_v > 0.02) {
		float ring_r = fract(sim_time * 1.8) * 0.46;
		float ring = exp(-abs(dist - ring_r) * 26.0);
		float spk = texture(sparkle_tex, f + vec2(sim_time * 0.3, -sim_time * 0.2)).r;
		float hv = hep_v * clamp(ring * 1.1 + spk * (1.0 - smoothstep(0.05, 0.45, dist)) * 0.55, 0.0, 1.0);
		col += vec3(0.42, 1.0, 0.52) * hv * 1.2;
		alpha = max(alpha, hv * 0.82);
	}

	// A: BionicBatteryMonitor / BionicOilMonitor (200W 청색 충전 링 vs 윤활 부족 주황 경고)
	if (bionic_v > 0.02) {
		float halo = exp(-abs(dist - 0.36) * 22.0) * (0.65 + 0.35 * sin(sim_time * 9.0 + cell_uv.y * 2.0));
		vec3 bcol = (bionic_v > 0.72) ? vec3(1.0, 0.46, 0.14) : vec3(0.28, 0.86, 1.0);
		float bv = bionic_v * halo;
		col += bcol * bv * 0.95;
		alpha = max(alpha, bv * 0.70);
	}

	COLOR = vec4(col, clamp(alpha, 0.0, 0.88));
}
