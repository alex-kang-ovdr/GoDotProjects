shader_type canvas_item;

// 통합 3차원 복층(0F 지상 / B1F 지하 / B2F 심층) ONI 지질·자원 타일 GPU 셰이더
// - ONI 워크트리(breath-sim)에서 포팅한 16종 실제 원작 암석·자원 텍스처 아틀라스(oni_underground_atlas.webp)
//   및 Klei normal_noise(oni_normal_noise.webp) + 4x4 월드 연속 심리스 타일링 + 유기적 잉크 외곽선·림·AO + ONI 시야 안개 적용

uniform sampler2D data_tex : filter_nearest, repeat_disable;
uniform sampler2D fog_tex : filter_linear, repeat_disable;
uniform sampler2D light_tex : filter_linear, repeat_disable;
uniform sampler2D oni_atlas_tex : filter_linear, repeat_disable, hint_default_white;
uniform sampler2D normal_noise_tex : filter_linear, repeat_enable, hint_default_white;
uniform float use_oni_atlas = 1.0;

uniform vec2 grid_size = vec2(64.0, 40.0);
uniform float is_surface_floor = 1.0; // 1.0 = 0층 지상층, 0.0 = B1F/B2F ONI 지하층
uniform float floor_depth = 0.0;      // 0.0 = 0F, 1.0 = B1F, 2.0 = B2F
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

// ONI oni_renderer._draw_seamless_tile_on 포팅: 4x4 월드 연속 심리스 아틀라스 샘플링 (하프-텍셀 패딩으로 이음새·블리딩 0%)
vec3 sample_oni_slot(int slot, vec2 gpos) {
	int sx = slot % 4;
	int sy = slot / 4;
	vec2 local_uv = fract(gpos * 0.25);
	float pad = 1.0 / 128.0;
	vec2 safe_uv = mix(vec2(pad), vec2(1.0 - pad), local_uv);
	vec2 atlas_uv = (vec2(float(sx), float(sy)) + safe_uv) * 0.25;
	return texture(oni_atlas_tex, atlas_uv).rgb;
}

int terrain_atlas_slot(int tid) {
	if (tid == 1) return 0; // SandStone (regolith)
	if (tid == 2) return 1; // Granite (basalt)
	if (tid == 3) return 2; // Ice (ice_aquifer)
	if (tid == 4) return 3; // Katairite (Abyssalite / crystal_deep)
	if (tid == 5) return 4; // Obsidian (magma_core)
	if (tid == 6) return 5; // Regolith (meteor_rock)
	if (tid == 7) return 6; // SedimentaryRock (excavated backwall)
	return 7;               // Dirt (shaft / surface soil)
}

int mineral_atlas_slot(int mid) {
	if (mid == 1) return 8;  // IronOre (iron)
	if (mid == 2) return 9;  // Wolframite (titanium)
	if (mid == 3) return 10; // OxyRock (ice/o2 crystal)
	if (mid == 4) return 11; // Algae + bioluminescent uranium
	if (mid == 5) return 12; // GoldAmalgam (geothermal/gold)
	return 8;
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
		// 0층 (지표면): ONI 사암·표토·운석암 텍스처 기반 행성 지표 + 태양광
		// =====================================================================
		float n1 = vnoise(gpos * 0.45 + vec2(4.2, 1.9));
		float n2 = vnoise(gpos * 2.1 + vec2(11.3, 6.4));
		vec3 tex_sand = sample_oni_slot(0, gpos);
		vec3 tex_dirt = sample_oni_slot(7, gpos);
		vec3 tex_rego = sample_oni_slot(5, gpos);

		col = mix(tex_rego * 0.72, tex_sand * 0.76, smoothstep(0.25, 0.74, n1));
		col = mix(col, tex_dirt * 0.68, smoothstep(0.55, 0.85, n2) * 0.35);

		if (tid == 3) {
			col = mix(col, sample_oni_slot(2, gpos) * 0.88, 0.72);
		} else if (tid == 1) {
			col = mix(col, vec3(0.28, 0.40, 0.30), smoothstep(0.42, 0.78, n1) * 0.28);
		} else if (tid == 6) {
			col = mix(tex_rego * 0.55, vec3(0.64, 0.40, 0.30), smoothstep(0.32, 0.82, n2) * 0.55);
			float ring = smoothstep(0.32, 0.44, length(f - vec2(0.5))) * (1.0 - smoothstep(0.44, 0.52, length(f - vec2(0.5))));
			col += vec3(0.36, 0.20, 0.10) * ring;
		} else if (tid == 8) {
			col = vec3(0.06, 0.11, 0.15);
			float rim = step(0.76, max(abs(f.x - 0.5), abs(f.y - 0.5)) * 2.0);
			col = mix(col, vec3(0.36, 0.88, 0.96), rim * 0.72);
		}

		float grid_edge = max(step(0.96, f.x), step(0.96, f.y));
		col = mix(col, col * 0.84, grid_edge * 0.24);

		if (mid > 0) {
			vec3 ore_tex = sample_oni_slot(mineral_atlas_slot(mid), gpos);
			float nug = smoothstep(0.56, 0.76, vnoise(gpos * 5.2 + vec2(19.0, 5.0)));
			col = mix(col, ore_tex * 1.05, nug * ((view_mode == 4) ? 0.96 : 0.68));
		}

		vec3 sun_tint = vec3(1.04, 1.02, 0.96);
		if (thermal_bias > 0.1) {
			sun_tint = vec3(1.16, 0.92, 0.76);
		} else if (thermal_bias < -0.1) {
			sun_tint = vec3(0.82, 0.98, 1.15);
		}
		vec3 dyn_light = texture(light_tex, UV).rgb;
		col = col * sun_tint + dyn_light * 0.24;
		if (view_mode == 1) {
			col *= 0.62;
		}
	} else {
		// =====================================================================
		// B1F / B2F (지하층): ONI 원작 자원·지질 타일 텍스처 + 유기적 잉크 윤곽 + AO + 시야 안개
		// =====================================================================
		int tid_u = int(floor(sample_cell(cell + vec2(0.0, -1.0)).r * 255.0 + 0.5));
		int tid_d = int(floor(sample_cell(cell + vec2(0.0, 1.0)).r * 255.0 + 0.5));
		int tid_l = int(floor(sample_cell(cell + vec2(-1.0, 0.0)).r * 255.0 + 0.5));
		int tid_r = int(floor(sample_cell(cell + vec2(1.0, 0.0)).r * 255.0 + 0.5));
		bool open_u = (tid_u == 7 || tid_u == 8);
		bool open_d = (tid_d == 7 || tid_d == 8);
		bool open_l = (tid_l == 7 || tid_l == 8);
		bool open_r = (tid_r == 7 || tid_r == 8);

		if (tid == 7 || tid == 8) {
			// ONI 열린 동굴 천연 배경벽 (B1F~B3F SedimentaryRock / B4F~B10F IgneousRock + 심도 틴트)
			int bw_slot = (floor_depth < 3.5) ? 6 : 15;
			vec3 bw_tex = sample_oni_slot(bw_slot, gpos);
			float d_norm = clamp((floor_depth - 1.0) / 9.0, 0.0, 1.0);
			vec3 bw_tint = mix(vec3(0.28, 0.33, 0.39), vec3(0.32, 0.22, 0.24), d_norm);
			col = bw_tex * bw_tint;

			// 설치 가능 구역 바닥 타일 미세 그리드 (건설 가능 타일 시인성 강화)
			float tile_border = max(step(0.95, f.x), step(0.95, f.y));
			col = mix(col, col * 0.72, tile_border * 0.42);

			// 위/아래 층 연결 수직 갱도 표시 (tid == 8)
			if (tid == 8) {
				float ring = smoothstep(0.25, 0.34, length(f - vec2(0.5))) * (1.0 - smoothstep(0.36, 0.45, length(f - vec2(0.5))));
				col = mix(col, vec3(0.36, 0.94, 1.0), ring * 0.88);
			}

			// 인접 고체 ONI 암벽 접촉 그림자(AO) + 유기적 코너 필렛 (oni_renderer.gd L1780-1794 포팅)
			float ao = 0.0;
			if (!open_u) ao = max(ao, smoothstep(0.34, 0.0, f.y));
			if (!open_l) ao = max(ao, smoothstep(0.24, 0.0, f.x) * 0.78);
			if (!open_r) ao = max(ao, smoothstep(0.76, 1.0, f.x) * 0.78);
			if (!open_d) ao = max(ao, smoothstep(0.74, 1.0, f.y) * 0.70);
			col = mix(col, vec3(0.015, 0.025, 0.042), ao * 0.72);

			float fillet = 0.18;
			bool corner_ink = (!open_u && !open_l && (f.x + f.y) < fillet)
				|| (!open_u && !open_r && ((1.0 - f.x) + f.y) < fillet)
				|| (!open_d && !open_l && (f.x + (1.0 - f.y)) < fillet)
				|| (!open_d && !open_r && ((1.0 - f.x) + (1.0 - f.y)) < fillet);
			if (corner_ink) {
				col = mix(col, vec3(0.04, 0.06, 0.09), 0.90);
			}
		} else {
			// ONI 고체 지질·자원 타일: 원작 텍스처 아틀라스 직접 샘플링!
			vec3 rock_tex = sample_oni_slot(terrain_atlas_slot(tid), gpos);
			col = rock_tex;

			// 지하 광맥 자원 타일: ONI 실제 광석 텍스처(IronOre / Wolframite / OxyRock / Algae / GoldAmalgam) 직결!
			if (mid > 0) {
				vec3 ore_tex = sample_oni_slot(mineral_atlas_slot(mid), gpos);
				float n_vein = texture(normal_noise_tex, gpos * 0.22 + vec2(0.13, 0.27)).r;
				float vein_blend = smoothstep(0.18, 0.52, n_vein);
				if (view_mode == 4) {
					col = mix(rock_tex * 0.52, ore_tex * 1.04, 0.80 + 0.20 * vein_blend);
				} else {
					col = mix(rock_tex * 0.85, ore_tex * 1.02, 0.58 + 0.36 * vein_blend);
				}
				// 우라늄/생체광맥 미세 형광 틴트
				if (mid == 4) {
					float bio_p = 0.75 + 0.25 * sin(sim_time * 3.0 + cell.x * 0.8 + cell.y * 0.5);
					col += vec3(0.06, 0.20, 0.08) * vein_blend * bio_p;
				}
			}

			// 마그마 심층 균열 발광 (Obsidian + Klei normal_noise 균열)
			if (tid == 5) {
				float crack_n = texture(normal_noise_tex, gpos * 0.35 + vec2(0.0, sim_time * 0.04)).r;
				float crack = smoothstep(0.68, 0.84, crack_n);
				float pulse = 0.74 + 0.26 * sin(sim_time * 2.6 + cell.x * 0.6);
				col = mix(col, vec3(1.0, 0.44, 0.12), crack * pulse * 0.86);
			}

			// ONI 유기적 잉크 외곽선, 상단 림 하이라이트, 암반 경계 심 라인 (oni_renderer.gd L1801-1825 포팅)
			vec3 ink_c = vec3(0.04, 0.06, 0.09);
			vec3 rim_c = vec3(1.0, 0.96, 0.88);
			if (open_u) {
				col = mix(col, ink_c, smoothstep(0.09, 0.0, f.y) * 0.92);
				col = mix(col, rim_c, smoothstep(0.16, 0.09, f.y) * step(0.05, f.y) * 0.32);
			} else if (tid_u != tid && tid_u >= 1 && tid_u <= 6) {
				col = mix(col, ink_c, smoothstep(0.06, 0.0, f.y) * 0.42);
			}
			if (open_d) {
				col = mix(col, ink_c, smoothstep(0.90, 1.0, f.y) * 0.94);
			}
			if (open_l) {
				col = mix(col, ink_c, smoothstep(0.09, 0.0, f.x) * 0.90);
			} else if (tid_l != tid && tid_l >= 1 && tid_l <= 6) {
				col = mix(col, ink_c, smoothstep(0.06, 0.0, f.x) * 0.42);
			}
			if (open_r) {
				col = mix(col, ink_c, smoothstep(0.91, 1.0, f.x) * 0.90);
			}

			if (view_mode == 1) col *= 0.56;
			else if (view_mode == 4 && mid == 0) col *= 0.52;
		}

		// 지하 동적 2D 방사형 조명
		vec3 dyn_light = texture(light_tex, UV).rgb;
		float flicker = 0.96 + 0.04 * sin(sim_time * 5.2 + gpos.x * 0.7 + gpos.y * 0.5);
		vec3 ambient_underground = (view_mode == 4) ? vec3(0.66, 0.70, 0.76) : vec3(0.42, 0.47, 0.54);
		vec3 total_light = min(ambient_underground + dyn_light * flicker * 1.10, vec3(1.18));
		col *= total_light;
		col += dyn_light * 0.04;

		// ONI 시야 안개 (Fog of War — 미탐색 위치 완전 차폐 + 설치 불가 구역 명확 구분)
		if (fog_enabled > 0.5 && has_bldg < 0.5) {
			float smooth_vis = texture(fog_tex, UV).r;
			float mist_n = texture(normal_noise_tex, gpos * 0.14 + vec2(sim_time * 0.015, -sim_time * 0.012)).r;
			float fog_factor = 1.0 - smoothstep(0.18, 0.80, smooth_vis + (mist_n - 0.5) * 0.14);
			vec3 fog_col = vec3(0.024, 0.052, 0.074);
			float rim = smoothstep(0.10, 0.45, fog_factor) * (1.0 - smoothstep(0.55, 0.92, fog_factor));
			fog_col += vec3(0.14, 0.22, 0.26) * rim * 0.48;
			float final_fog = clamp(fog_factor * mix(1.0, 0.72, raw_exp), 0.0, 0.988);
			col = mix(col, fog_col, final_fog);
		}
	}

	COLOR = vec4(col, 1.0);
}
