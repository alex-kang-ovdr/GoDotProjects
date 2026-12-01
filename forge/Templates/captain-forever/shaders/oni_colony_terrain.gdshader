shader_type canvas_item;

// 통합 3차원 복층(0층 지상 / -1층 지하 / -2층 심층) 지질 타일 · ONI 시야 안개 · 동적 2D 조명 GPU 셰이더
// - 0층 (지상층, is_surface_floor=1.0): 지표면 타일 전용 (행성 표토·사암 고원·크레이터·이끼/자갈·태양광 조명)
// - -1층/-2층 (지하층, is_surface_floor=0.0): ONI 지질 타일(암석·현무암·빙하·어비설라이트·마그마) + 던전 굴착 동굴 바닥 + ONI 시야 안개 + 동적 방사형 조명

uniform sampler2D data_tex : filter_nearest, repeat_disable;
uniform sampler2D fog_tex : filter_linear, repeat_disable;
uniform sampler2D light_tex : filter_linear, repeat_disable;
uniform vec2 grid_size = vec2(64.0, 40.0);
uniform float is_surface_floor = 1.0; // 1.0 = 0층 지상층(지표면 타일만), 0.0 = -1층/-2층(ONI 지하 타일)
uniform float floor_depth = 0.0;      // 0.0 = 0층, 1.0 = -1층, 2.0 = -2층
uniform float sim_time = 0.0;
uniform int view_mode = 0;            // 0=interior, 1=crew_walk, 2=power, 3=thermal_o2, 4=mineral
uniform float fog_enabled = 1.0;
uniform float thermal_bias = 0.0;     // -1=coldsnap, 0=normal, +1=heatwave

float hash21(vec2 p) {
	p = fract(p * vec2(234.34, 435.345));
	p += dot(p, p + 34.23);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

vec4 sample_cell(vec2 cell) {
	vec2 clamped = clamp(cell, vec2(0.0), grid_size - vec2(1.0));
	return texture(data_tex, (clamped + vec2(0.5)) / grid_size);
}

void get_oni_palette(int tid, out vec3 c_base, out vec3 c_edge, out vec3 c_dark, out vec3 c_fleck) {
	if (tid == 1) { // dirt / sandstone
		c_base = vec3(0.537, 0.424, 0.306);
		c_edge = vec3(0.710, 0.545, 0.376);
		c_dark = vec3(0.341, 0.290, 0.227);
		c_fleck = vec3(0.800, 0.694, 0.541);
	} else if (tid == 2) { // basalt / granite
		c_base = vec3(0.396, 0.349, 0.314);
		c_edge = vec3(0.545, 0.467, 0.384);
		c_dark = vec3(0.251, 0.247, 0.231);
		c_fleck = vec3(0.643, 0.573, 0.459);
	} else if (tid == 3) { // ice aquifer
		c_base = vec3(0.471, 0.561, 0.624);
		c_edge = vec3(0.753, 0.843, 0.847);
		c_dark = vec3(0.329, 0.416, 0.514);
		c_fleck = vec3(0.882, 0.906, 0.886);
	} else if (tid == 4) { // abyssalite / crystal deep
		c_base = vec3(0.337, 0.298, 0.408);
		c_edge = vec3(0.620, 0.529, 0.722);
		c_dark = vec3(0.200, 0.180, 0.267);
		c_fleck = vec3(0.714, 0.608, 0.784);
	} else if (tid == 5) { // magma bedrock
		c_base = vec3(0.204, 0.220, 0.247);
		c_edge = vec3(0.380, 0.280, 0.290);
		c_dark = vec3(0.137, 0.145, 0.175);
		c_fleck = vec3(0.960, 0.430, 0.180);
	} else { // 6 = meteor_rock
		c_base = vec3(0.408, 0.345, 0.341);
		c_edge = vec3(0.718, 0.514, 0.467);
		c_dark = vec3(0.275, 0.243, 0.259);
		c_fleck = vec3(0.890, 0.655, 0.557);
	}
}

void fragment() {
	vec2 gpos = UV * grid_size;
	vec2 cell = floor(gpos);
	vec2 f = fract(gpos);

	vec4 d = sample_cell(cell);
	int tid = int(floor(d.r * 255.0 + 0.5));
	int mid = int(floor(d.g * 255.0 + 0.5));
	float has_bldg = step(0.5, d.b);
	float raw_exp = d.a;

	vec3 col = vec3(0.08, 0.14, 0.18);

	if (is_surface_floor > 0.5) {
		// =====================================================================
		// 0층 (지상층): 지표면 타일 전용 렌더 (사암/적토 평원 · 암반 고원 · 착륙 패드 · 운석 크레이터 · 수직 갱도 입구)
		// =====================================================================
		float n1 = vnoise(gpos * 0.45 + vec2(4.2, 1.9));
		float n2 = vnoise(gpos * 2.1 + vec2(11.3, 6.4));
		float n3 = vnoise(gpos * 6.5 + vec2(2.7, 9.8));

		vec3 soil_a = vec3(0.42, 0.36, 0.28);   // 건조 적황토 지표
		vec3 soil_b = vec3(0.34, 0.31, 0.26);   // 암반 자갈 평지
		vec3 moss_c = vec3(0.28, 0.38, 0.30);   // 행성 이끼/식생 패치
		vec3 sand_c = vec3(0.52, 0.44, 0.33);   // 밝은 사암 모래

		col = mix(soil_b, soil_a, smoothstep(0.25, 0.72, n1));
		col = mix(col, sand_c, smoothstep(0.62, 0.88, n2) * 0.45);
		if (tid == 3) {
			// 지표 빙하/서리 패치
			col = mix(col, vec3(0.52, 0.66, 0.72), 0.65);
		} else if (tid == 1) {
			// 지표 이끼·고원 패치
			col = mix(col, moss_c, smoothstep(0.40, 0.75, n1) * 0.52);
		} else if (tid == 6) {
			// 운석 낙하 충돌 크레이터 + 운석암
			col = mix(vec3(0.32, 0.24, 0.22), vec3(0.62, 0.42, 0.32), smoothstep(0.3, 0.8, n2));
			float ring = smoothstep(0.32, 0.44, length(f - vec2(0.5))) * (1.0 - smoothstep(0.44, 0.52, length(f - vec2(0.5))));
			col += vec3(0.35, 0.20, 0.10) * ring;
		} else if (tid == 8) {
			// 지하 -1층으로 내려가는 수직 갱도 입구(Shaft Portal)
			col = vec3(0.06, 0.11, 0.15);
			float rim = step(0.76, max(abs(f.x - 0.5), abs(f.y - 0.5)) * 2.0);
			col = mix(col, vec3(0.36, 0.86, 0.94), rim * 0.65);
		}

		// 지표면 미세 자갈 입자 & 은은한 건설 타일 그리드
		col += vec3(0.08, 0.07, 0.05) * (n3 - 0.5);
		float grid_edge = max(step(0.96, f.x), step(0.96, f.y));
		col = mix(col, col * 0.84, grid_edge * 0.28);

		// 지표 광물 노두 (철/티타늄/얼음)
		if (mid > 0) {
			vec3 ore_c = (mid == 3) ? vec3(0.62, 0.92, 0.98) : ((mid == 2) ? vec3(0.66, 0.84, 1.0) : vec3(0.88, 0.64, 0.44));
			float nug = smoothstep(0.62, 0.78, vnoise(gpos * 5.8 + vec2(19.0, 5.0)));
			col = mix(col, ore_c, nug * ((view_mode == 4) ? 0.95 : 0.65));
		}

		// 지상층 태양광 조명 (WorldLighting soft-day-v1 방향광 + 건물 주변 발광)
		vec3 sun_tint = vec3(1.06, 1.03, 0.96);
		if (thermal_bias > 0.1) {
			sun_tint = vec3(1.18, 0.92, 0.76);
		} else if (thermal_bias < -0.1) {
			sun_tint = vec3(0.82, 0.98, 1.16);
		}
		vec3 dyn_light = texture(light_tex, UV).rgb;
		col = col * sun_tint + dyn_light * 0.26;
		if (view_mode == 1) {
			col *= 0.62;
		}
	} else {
		// =====================================================================
		// -1층 / -2층 (지하층): ONI 지질 타일 + 마인크래프트 던전 3D 동굴 바닥 + ONI 시야 Fog + 동적 조명
		// =====================================================================
		if (tid == 7 || tid == 8) {
			// ONI 굴착 동굴 / 마인크래프트 던전 석재 바닥 타일
			vec3 floor_a = mix(vec3(0.11, 0.19, 0.22), vec3(0.10, 0.14, 0.20), clamp(floor_depth - 1.0, 0.0, 1.0));
			vec3 floor_b = mix(vec3(0.08, 0.15, 0.18), vec3(0.07, 0.10, 0.16), clamp(floor_depth - 1.0, 0.0, 1.0));
			float fn = vnoise(gpos * 2.4 + vec2(floor_depth * 7.0, 3.1));
			col = mix(floor_b, floor_a, smoothstep(0.30, 0.72, fn));

			// 던전 코블스톤/타일 이음새 힌트
			float tile_border = max(step(0.94, f.x), step(0.94, f.y));
			col = mix(col, col * 0.75, tile_border * 0.45);
			float corner_dot = step(abs(f.x - 0.03), 0.03) * step(abs(f.y - 0.03), 0.03);
			col += vec3(0.48, 0.68, 0.64) * corner_dot * 0.14;

			// 위/아래 층 연결 수직 갱도 표시 (tid == 8)
			if (tid == 8) {
				float ring = smoothstep(0.26, 0.34, length(f - vec2(0.5))) * (1.0 - smoothstep(0.36, 0.44, length(f - vec2(0.5))));
				col = mix(col, vec3(0.35, 0.92, 0.96), ring * 0.85);
			}

			// 인접 고체 ONI 암벽이 던전 바닥에 드리우는 AO 그림자
			int tid_u = int(floor(sample_cell(cell + vec2(0.0, -1.0)).r * 255.0 + 0.5));
			int tid_l = int(floor(sample_cell(cell + vec2(-1.0, 0.0)).r * 255.0 + 0.5));
			int tid_r = int(floor(sample_cell(cell + vec2(1.0, 0.0)).r * 255.0 + 0.5));
			int tid_d = int(floor(sample_cell(cell + vec2(0.0, 1.0)).r * 255.0 + 0.5));
			float ao = 0.0;
			if (tid_u >= 1 && tid_u <= 6) ao = max(ao, smoothstep(0.34, 0.0, f.y));
			if (tid_l >= 1 && tid_l <= 6) ao = max(ao, smoothstep(0.24, 0.0, f.x) * 0.75);
			if (tid_r >= 1 && tid_r <= 6) ao = max(ao, smoothstep(0.76, 1.0, f.x) * 0.75);
			if (tid_d >= 1 && tid_d <= 6) ao = max(ao, smoothstep(0.76, 1.0, f.y) * 0.65);
			col = mix(col, vec3(0.015, 0.035, 0.052), ao * 0.68);
		} else {
			// ONI 고체 지질 벽면 타일 (사암·현무암·빙하·어비설라이트·마그마·운석암)
			vec3 c_base;
			vec3 c_edge;
			vec3 c_dark;
			vec3 c_fleck;
			get_oni_palette(tid, c_base, c_edge, c_dark, c_fleck);

			float p1 = vnoise(gpos * 2.2 + vec2(1.7 + floor_depth * 3.0, 4.3));
			float p2 = vnoise(gpos * 5.0 + vec2(9.1, 2.5));
			col = mix(c_dark, c_base, smoothstep(0.22, 0.65, p1));
			col = mix(col, c_edge, smoothstep(0.62, 0.88, p2) * 0.55);
			col = mix(col, c_base, 0.30);
			float fleck_n = vnoise(gpos * 9.2 + vec2(14.2, 6.8));
			col = mix(col, c_fleck, smoothstep(0.76, 0.91, fleck_n) * 0.58);

			if (tid == 5) {
				float crack = smoothstep(0.72, 0.85, vnoise(gpos * 4.6 + vec2(0.0, sim_time * 0.18)));
				float pulse = 0.74 + 0.26 * sin(sim_time * 2.6 + cell.x * 0.6);
				col = mix(col, vec3(1.0, 0.44, 0.14), crack * pulse * 0.88);
			}

			if (mid > 0) {
				vec3 ore_col = vec3(0.89, 0.65, 0.48);
				vec3 ore_hi = vec3(0.98, 0.84, 0.68);
				if (mid == 2) { ore_col = vec3(0.60, 0.82, 0.98); ore_hi = vec3(0.86, 0.95, 1.0); }
				else if (mid == 3) { ore_col = vec3(0.62, 0.90, 0.96); ore_hi = vec3(0.92, 0.98, 1.0); }
				else if (mid == 4) { ore_col = vec3(0.45, 0.96, 0.42); ore_hi = vec3(0.82, 1.0, 0.74); }
				else if (mid == 5) { ore_col = vec3(1.0, 0.42, 0.20); ore_hi = vec3(1.0, 0.82, 0.42); }
				float vein_n = vnoise(gpos * 6.2 + vec2(21.3, 13.7));
				col = mix(col, ore_col, smoothstep(0.55, 0.73, vein_n) * ((view_mode == 4) ? 1.0 : 0.80));
				col = mix(col, ore_hi, smoothstep(0.78, 0.90, vein_n) * 0.85);
			}

			// 굴착 동굴과 맞닿은 ONI 입체 암벽 외곽 베벨
			int tid_u = int(floor(sample_cell(cell + vec2(0.0, -1.0)).r * 255.0 + 0.5));
			int tid_d = int(floor(sample_cell(cell + vec2(0.0, 1.0)).r * 255.0 + 0.5));
			int tid_l = int(floor(sample_cell(cell + vec2(-1.0, 0.0)).r * 255.0 + 0.5));
			int tid_r = int(floor(sample_cell(cell + vec2(1.0, 0.0)).r * 255.0 + 0.5));
			if (tid_u == 7 || tid_u == 8) col = mix(col, c_edge * 1.22, smoothstep(0.16, 0.02, f.y) * 0.85);
			if (tid_l == 7 || tid_l == 8) col = mix(col, c_edge * 1.12, smoothstep(0.14, 0.02, f.x) * 0.75);
			if (tid_r == 7 || tid_r == 8) col = mix(col, c_dark * 0.65, smoothstep(0.86, 0.98, f.x) * 0.82);
			if (tid_d == 7 || tid_d == 8) col = mix(col, c_dark * 0.58, smoothstep(0.84, 0.98, f.y) * 0.86);

			if (view_mode == 1) col *= 0.56;
			else if (view_mode == 4 && mid == 0) col *= 0.62;
		}

		// 지하 동적 2D 방사형 조명 효과 (시설 램프·원자로·용광로·마그마·우라늄 발광 + 횃불 미세 흔들림)
		vec3 dyn_light = texture(light_tex, UV).rgb;
		float flicker = 0.96 + 0.04 * sin(sim_time * 5.2 + gpos.x * 0.7 + gpos.y * 0.5);
		vec3 ambient_underground = (view_mode == 4) ? vec3(0.68, 0.72, 0.78) : vec3(0.30, 0.36, 0.42);
		vec3 total_light = ambient_underground + dyn_light * flicker * 1.28;
		col *= total_light;
		// 강한 광원(용광로·원자로·허브) 주변 은은한 볼류메트릭 헤일로 가산
		col += dyn_light * 0.09;

		// ONI 시야 안개 (Fog of War — 미탐사 지하 동굴 암흑 차폐 + 부드러운 경계 페더링)
		if (fog_enabled > 0.5 && has_bldg < 0.5) {
			float smooth_vis = texture(fog_tex, UV).r;
			float mist_n = vnoise(gpos * 0.80 + vec2(sim_time * 0.05, -sim_time * 0.04));
			float fog_factor = 1.0 - smoothstep(0.16, 0.82, smooth_vis + (mist_n - 0.5) * 0.16);
			vec3 fog_col = vec3(0.039, 0.098, 0.129);
			float fog_poly = smoothstep(0.62, 0.82, vnoise(gpos * 1.8 + vec2(31.0, 7.0)));
			fog_col = mix(fog_col, vec3(0.055, 0.118, 0.152), fog_poly);
			float rim = smoothstep(0.08, 0.45, fog_factor) * (1.0 - smoothstep(0.55, 0.94, fog_factor));
			fog_col += vec3(0.22, 0.27, 0.25) * rim * 0.55;
			float speck = step(0.988, hash21(cell + vec2(57.0, 19.0))) * step(length(f - vec2(0.5)), 0.07);
			fog_col += vec3(0.20, 0.27, 0.29) * speck;
			float final_fog = clamp(fog_factor * mix(1.0, 0.65, raw_exp), 0.0, 0.985);
			col = mix(col, fog_col, final_fog);
		}
	}

	COLOR = vec4(col, 1.0);
}
