shader_type canvas_item;

// ONI (Oxygen Not Included) 지질 타일 · 동굴 배경벽 · 시야 안개(Fog of War) 통합 GPU 셰이더
// 1회 draw_texture_rect 호출로 전체 행성 지층(48x30)·암석 질감·광맥·동굴 배경·ONI 시야 안개를 렌더링한다.

uniform sampler2D data_tex : filter_nearest, repeat_disable;
uniform sampler2D fog_tex : filter_linear, repeat_disable;
uniform vec2 grid_size = vec2(48.0, 30.0);
uniform float surface_y = 8.0;
uniform float sim_time = 0.0;
uniform int view_mode = 0;      // 0=interior, 1=crew_walk, 2=power, 3=thermal_o2, 4=mineral
uniform float fog_enabled = 1.0;
uniform vec2 hub_uv = vec2(0.5, 0.30);
uniform float thermal_bias = 0.0; // -1=coldsnap, 0=normal, +1=heatwave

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
	// oxygen-not-included/Web/renderer.js TERRAIN 팔레트 직이식
	if (tid == 1) { // dirt / sandstone (3층~2층 상단 사암·표토)
		c_base = vec3(0.537, 0.424, 0.306);
		c_edge = vec3(0.710, 0.545, 0.376);
		c_dark = vec3(0.341, 0.290, 0.227);
		c_fleck = vec3(0.800, 0.694, 0.541);
	} else if (tid == 2) { // rock / basalt (2층 현무암·화강암)
		c_base = vec3(0.396, 0.349, 0.314);
		c_edge = vec3(0.545, 0.467, 0.384);
		c_dark = vec3(0.251, 0.247, 0.231);
		c_fleck = vec3(0.643, 0.573, 0.459);
	} else if (tid == 3) { // ice aquifer (빙하 대수층)
		c_base = vec3(0.471, 0.561, 0.624);
		c_edge = vec3(0.753, 0.843, 0.847);
		c_dark = vec3(0.329, 0.416, 0.514);
		c_fleck = vec3(0.882, 0.906, 0.886);
	} else if (tid == 4) { // abyssalite / crystal deep (1층 심층 어비설라이트)
		c_base = vec3(0.337, 0.298, 0.408);
		c_edge = vec3(0.620, 0.529, 0.722);
		c_dark = vec3(0.200, 0.180, 0.267);
		c_fleck = vec3(0.714, 0.608, 0.784);
	} else if (tid == 5) { // bedrock / magma core (1층 최심층 마그마 기반암)
		c_base = vec3(0.204, 0.220, 0.247);
		c_edge = vec3(0.380, 0.280, 0.290);
		c_dark = vec3(0.137, 0.145, 0.175);
		c_fleck = vec3(0.960, 0.430, 0.180);
	} else { // 6 = meteor_rock (운석암 · 구리/철광 파편)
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

	// 1) 하늘(sky, tid == 0): 투명 반환하여 뒤쪽 우주/대기/별/고리 행성 배경 노출
	if (tid == 0) {
		COLOR = vec4(0.0, 0.0, 0.0, 0.0);
	} else {
		vec3 col = vec3(0.06, 0.13, 0.16);

		if (tid == 7) {
			// 2) ONI 굴착 동굴 배경벽 (_caveCell + _ambientLight 스타일)
			float depth_t = clamp((cell.y - surface_y) / max(1.0, grid_size.y - surface_y), 0.0, 1.0);
			vec3 cave_top = vec3(0.086, 0.165, 0.188); // #162a30
			vec3 cave_mid = vec3(0.051, 0.125, 0.157); // #0d2028
			vec3 cave_bot = vec3(0.035, 0.094, 0.125); // #091820
			col = mix(mix(cave_top, cave_mid, smoothstep(0.0, 0.55, depth_t)), cave_bot, smoothstep(0.55, 1.0, depth_t));

			// ONI 동굴 벽면 암석 실루엣 폴리곤 느낌 (저주파 노이즈 층리)
			float wall_n = vnoise(gpos * 1.45 + vec2(3.1, 7.7));
			float wall_strata = vnoise(vec2(gpos.x * 0.7, gpos.y * 2.2));
			col += vec3(0.045, 0.062, 0.058) * smoothstep(0.54, 0.76, wall_n);
			col -= vec3(0.018, 0.022, 0.026) * smoothstep(0.62, 0.85, wall_strata);

			// 사령부 허브 주변 은은한 ONI 민트 환경광
			float hub_d = length((UV - hub_uv) * vec2(1.4, 1.0));
			float hub_glow = exp(-hub_d * 5.5) * (0.14 + 0.015 * sin(sim_time * 1.1));
			col += vec3(0.415, 0.659, 0.522) * hub_glow;

			// 위쪽 셀이 고체 암석이면 천장 드리움 그림자 + 동굴 이끼/덩굴 디테일
			vec4 d_up = sample_cell(cell + vec2(0.0, -1.0));
			int tid_up = int(floor(d_up.r * 255.0 + 0.5));
			if (tid_up >= 1 && tid_up <= 6) {
				float ceil_shadow = smoothstep(0.24, 0.0, f.y);
				col = mix(col, vec3(0.012, 0.039, 0.059), ceil_shadow * 0.55);
				float cn = hash21(cell + vec2(11.0, 0.0));
				if (cn > 0.66) {
					float vx = 0.24 + fract(cn * 7.3) * 0.52;
					float vlen = 0.16 + cn * 0.22;
					if (f.y < vlen && abs(f.x - vx) < 0.045) {
						col = mix(col, vec3(0.322, 0.420, 0.329), 0.72);
					}
				}
			}

			// 은은한 ONI 건설 그리드 십자 점
			float cross_m = step(0.95, max(1.0 - abs(f.x - 0.5) * 2.0, 0.0)) * step(0.95, 1.0 - abs(f.y - 0.5) * 2.0);
			float corner_dot = step(abs(f.x - 0.02), 0.03) * step(abs(f.y - 0.02), 0.03);
			col += vec3(0.68, 0.81, 0.73) * (corner_dot * 0.11 + cross_m * 0.02);
		} else {
			// 3) ONI 지질 고체 타일 (유기적 다각형 암석 패치 + 광맥 덩어리 + 노출 경계 베벨)
			vec3 c_base;
			vec3 c_edge;
			vec3 c_dark;
			vec3 c_fleck;
			get_oni_palette(tid, c_base, c_edge, c_dark, c_fleck);

			// 다층 암석 패치 (ONI _makeTiles 폴리곤 패치 + 수평 퇴적층 느낌)
			float p1 = vnoise(gpos * 2.3 + vec2(1.7, 4.3));
			float p2 = vnoise(gpos * 5.2 + vec2(9.1, 2.5));
			float strata = sin(gpos.y * 4.2 + p1 * 3.2) * 0.5 + 0.5;
			col = mix(c_dark, c_base, smoothstep(0.22, 0.65, p1));
			col = mix(col, c_edge, smoothstep(0.62, 0.88, p2) * 0.55);
			col = mix(col, c_base, 0.32); // ONI 팔레트 통일감 블렌드
			col = mix(col, c_edge, strata * 0.12);

			// 셀 내부 반점/광물 입자 (fleck)
			float fleck_n = vnoise(gpos * 9.5 + vec2(14.2, 6.8));
			col = mix(col, c_fleck, smoothstep(0.76, 0.91, fleck_n) * 0.58);

			// 마그마 코어(tid == 5) 맥동 용암 균열
			if (tid == 5) {
				float crack = smoothstep(0.73, 0.86, vnoise(gpos * 4.8 + vec2(0.0, sim_time * 0.18)));
				float pulse = 0.72 + 0.28 * sin(sim_time * 2.6 + cell.x * 0.6);
				col = mix(col, vec3(1.0, 0.42, 0.14), crack * pulse * 0.82);
			}

			// 심층 광맥 매장 덩어리 (iron/copper, titanium, ice, uranium, geothermal)
			if (mid > 0) {
				vec3 ore_col = vec3(0.89, 0.65, 0.48); // iron / copper
				vec3 ore_hi = vec3(0.98, 0.84, 0.68);
				if (mid == 2) { // titanium
					ore_col = vec3(0.60, 0.82, 0.98);
					ore_hi = vec3(0.86, 0.95, 1.0);
				} else if (mid == 3) { // ice
					ore_col = vec3(0.62, 0.90, 0.96);
					ore_hi = vec3(0.92, 0.98, 1.0);
				} else if (mid == 4) { // uranium
					ore_col = vec3(0.45, 0.96, 0.42);
					ore_hi = vec3(0.82, 1.0, 0.74);
				} else if (mid == 5) { // geothermal
					ore_col = vec3(1.0, 0.42, 0.20);
					ore_hi = vec3(1.0, 0.82, 0.42);
				}
				float vein_n = vnoise(gpos * 6.4 + vec2(21.3, 13.7));
				float nugget = smoothstep(0.56, 0.74, vein_n);
				float glint = smoothstep(0.78, 0.90, vein_n);
				float boost = (view_mode == 4) ? 1.0 : 0.78;
				col = mix(col, ore_col, nugget * boost);
				col = mix(col, ore_hi, glint * 0.85);
				if (view_mode == 4) {
					// 광맥 지도 모드: 광맥 외곽선 펄스 강조
					float edge_ring = step(0.86, max(abs(f.x - 0.5), abs(f.y - 0.5)) * 2.0);
					col = mix(col, ore_hi, edge_ring * 0.45);
				}
			}

			// 깊이 음영 (ONI depth darkening)
			float depth_dark = clamp((cell.y - surface_y) / max(1.0, grid_size.y - surface_y) * 0.24, 0.0, 0.24);
			col = mix(col, vec3(0.043, 0.075, 0.106), depth_dark);

			// 인접 비고체(하늘·굴착) 경계 ONI 입체 베벨 & 어두운 윤곽선
			int tid_u = int(floor(sample_cell(cell + vec2(0.0, -1.0)).r * 255.0 + 0.5));
			int tid_d = int(floor(sample_cell(cell + vec2(0.0, 1.0)).r * 255.0 + 0.5));
			int tid_l = int(floor(sample_cell(cell + vec2(-1.0, 0.0)).r * 255.0 + 0.5));
			int tid_r = int(floor(sample_cell(cell + vec2(1.0, 0.0)).r * 255.0 + 0.5));

			if (tid_u == 0 || tid_u == 7) {
				col = mix(col, c_edge * 1.18, smoothstep(0.14, 0.03, f.y) * 0.85);
				col = mix(col, vec3(0.05, 0.09, 0.12), smoothstep(0.035, 0.0, f.y) * 0.72);
			}
			if (tid_l == 0 || tid_l == 7) {
				col = mix(col, c_edge * 1.10, smoothstep(0.11, 0.02, f.x) * 0.75);
			}
			if (tid_r == 0 || tid_r == 7) {
				col = mix(col, c_dark * 0.70, smoothstep(0.89, 0.98, f.x) * 0.80);
			}
			if (tid_d == 0 || tid_d == 7) {
				col = mix(col, c_dark * 0.62, smoothstep(0.86, 0.98, f.y) * 0.85);
			}

			// 뷰모드별 가독성 톤 다운
			if (view_mode == 1) { // crew_walk
				col *= 0.55;
			} else if (view_mode == 4 && mid == 0) { // mineral
				col *= 0.62;
			}
		}

		// 온도 이상(폭염/한파) 은은한 대기 색조
		if (thermal_bias > 0.1) {
			col = mix(col, col + vec3(0.12, 0.03, 0.0), 0.25);
		} else if (thermal_bias < -0.1) {
			col = mix(col, col + vec3(0.0, 0.06, 0.12), 0.25);
		}

		// 4) ONI 시야 안개 (Fog of War — oxygen-not-included/Web/renderer.js _fog 스타일)
		if (fog_enabled > 0.5 && has_bldg < 0.5) {
			float smooth_vis = texture(fog_tex, UV).r;
			float mist_n = vnoise(gpos * 0.75 + vec2(sim_time * 0.06, -sim_time * 0.04));
			float fog_factor = 1.0 - smoothstep(0.16, 0.82, smooth_vis + (mist_n - 0.5) * 0.18);
			// ONI 미탐사 어두운 안개(#0a1921) + 암석 실루엣(#0d1d25) + 경계 안개 띠(#48544e)
			vec3 fog_col = vec3(0.039, 0.098, 0.129);
			float fog_poly = smoothstep(0.62, 0.82, vnoise(gpos * 1.8 + vec2(31.0, 7.0)));
			fog_col = mix(fog_col, vec3(0.055, 0.118, 0.152), fog_poly);
			// 미탐사 경계 부드러운 회녹색 안개 띠 (ONI _fog fade gradient)
			float rim = smoothstep(0.08, 0.45, fog_factor) * (1.0 - smoothstep(0.55, 0.94, fog_factor));
			fog_col += vec3(0.22, 0.27, 0.25) * rim * 0.55;
			// 희미한 지하 광물 반짝임 점 (ONI noise > 0.985)
			float speck = step(0.988, hash21(cell + vec2(57.0, 19.0))) * step(length(f - vec2(0.5)), 0.07);
			fog_col += vec3(0.20, 0.27, 0.29) * speck;
			// raw_exp == 0 인 완전 미탐사 영역은 98% 차폐, 경계만 부드럽게 페더링
			float final_fog = clamp(fog_factor * mix(1.0, 0.65, raw_exp), 0.0, 0.985);
			col = mix(col, fog_col, final_fog);
		}

		COLOR = vec4(col, 1.0);
	}
}
