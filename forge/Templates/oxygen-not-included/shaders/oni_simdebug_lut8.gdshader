shader_type canvas_item;
render_mode unshaded;
// morluto/rea Wave 2 역공학 복원:
// SimDebugView 8-Stop GPU LUT (_Color0.._Color7, _Thresholds0, _Thresholds1, _ThresholdParameters)
// + SimDLL::BuildingToBuildingHeatExchange(0.005) 열전달 등온선 컨투어

uniform vec2 grid_size = vec2(48.0, 32.0);
uniform float sim_time = 0.0;
uniform float overlay_active = 0.0; // 0=normal 등온선 미세강조, 1=temp 8-Stop LUT, 2=rad 8-Stop LUT
uniform vec4 color0 = vec4(0.14, 0.28, 0.86, 1.0); // 극저온 (< -20°C)
uniform vec4 color1 = vec4(0.18, 0.64, 0.96, 1.0); // 저온 (0°C)
uniform vec4 color2 = vec4(0.22, 0.84, 0.56, 1.0); // 쾌적 (20°C)
uniform vec4 color3 = vec4(0.68, 0.92, 0.28, 1.0); // 온난 (40°C)
uniform vec4 color4 = vec4(0.98, 0.78, 0.16, 1.0); // 고온 (75°C)
uniform vec4 color5 = vec4(0.98, 0.42, 0.12, 1.0); // 과열 (125°C)
uniform vec4 color6 = vec4(0.92, 0.14, 0.18, 1.0); // 초고온 (400°C 원자로 증기)
uniform vec4 color7 = vec4(1.00, 0.92, 0.80, 1.0); // 노심용융/마그마 (1400°C+)

vec3 sample_lut8(float t) {
	float s = clamp(t, 0.0, 1.0) * 7.0;
	if (s < 1.0) return mix(color0.rgb, color1.rgb, s);
	if (s < 2.0) return mix(color1.rgb, color2.rgb, s - 1.0);
	if (s < 3.0) return mix(color2.rgb, color3.rgb, s - 2.0);
	if (s < 4.0) return mix(color3.rgb, color4.rgb, s - 3.0);
	if (s < 5.0) return mix(color4.rgb, color5.rgb, s - 4.0);
	if (s < 6.0) return mix(color5.rgb, color6.rgb, s - 5.0);
	return mix(color6.rgb, color7.rgb, clamp(s - 6.0, 0.0, 1.0));
}

void fragment() {
	vec4 d = texture(TEXTURE, UV);
	float temp_norm = d.r;  // 정규화 온도 [0..1]
	float b2b_flux = d.g;   // BuildingToBuildingHeatExchange(0.005) 열교환 활성도
	float rad_norm = d.b;   // 방사선 정규화 [0..1]
	float mask_v = d.a;     // 유효 셀 마스크

	if (mask_v < 0.02) {
		discard;
	}

	vec2 texel = 1.0 / max(grid_size, vec2(1.0));
	float tr = texture(TEXTURE, UV + vec2(texel.x, 0.0)).r;
	float td = texture(TEXTURE, UV + vec2(0.0, texel.y)).r;
	float grad = abs(tr - temp_norm) + abs(td - temp_norm);

	if (overlay_active > 0.5 && overlay_active < 1.5) {
		// 온도 오버레이: Klei SimDebugView 8-Stop 색상 LUT + 등온선 윤곽선
		vec3 lc = sample_lut8(temp_norm);
		float iso = smoothstep(0.04, 0.14, grad) * 0.45;
		COLOR = vec4(mix(lc, vec3(1.0), iso), 0.36);
	} else if (overlay_active >= 1.5) {
		// 방사선 오버레이: 8-Stop 녹황-적색 체렌코프 스펙트럼 LUT
		if (rad_norm < 0.03) {
			discard;
		}
		vec3 rc = mix(vec3(0.16, 0.92, 0.46), vec3(1.0, 0.32, 0.12), smoothstep(0.25, 0.95, rad_norm));
		float wave = 0.80 + 0.20 * sin(sim_time * 4.5 + UV.y * 24.0);
		COLOR = vec4(rc * wave, clamp(rad_norm * 0.42, 0.06, 0.45));
	} else {
		// 기본 뷰: BuildingToBuildingHeatExchange(0.005) 고열전달 경계에만 미세한 열류 쉬머 표시
		if (b2b_flux < 0.08) {
			discard;
		}
		float shimmer = 0.55 + 0.45 * sin(sim_time * 5.0 + (UV.x + UV.y) * 32.0);
		vec3 hc = sample_lut8(temp_norm);
		COLOR = vec4(hc, clamp(b2b_flux * 0.24 * shimmer, 0.0, 0.28));
	}
}
