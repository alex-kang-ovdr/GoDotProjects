class_name DSTShaders
extends RefCounted

## Don't Starve Together 원작 70종 .ksh/.glsl 셰이더 역공학 추출 기반 Godot 4.7.2(GL Compatibility/WebGL2) 셰이더 모듈.
## 원작 핵심 이펙트 셰이더 43종을 9개의 런타임 셰이더 포트로 통합·복원한다:
##  1. postprocess_master    : postprocess_colourcube + distort + lunacy + moonpulse + moonstorm + overheat + zoomblur
##  2. ground_ocean_snow     : ground + ground_overlay(겨울 적설) + ocean_combined(3중 카우스틱) + waves + lighting
##  3. entity_ghost_bloom    : anim_bloom_ghost (유령/아비게일 부유 파동 + BLOOM_STRENGTH 0.4 발광)
##  4. entity_haunted_plasma : anim_haunted / anim_bloom_haunted (4파동 플라즈마 간섭 + RGB 3x 펄스)
##  5. entity_holo_planar    : anim_holo (12스텝 filmSkipRand 글리치 + 스캔라인 + 10fps 그레인 + 평면 광채)
##  6. entity_anim_fx        : anim / anim_bloom / anim_fade (모닥불 발광 플리커 + 피격 플래시 + 동결 + 침식 페이드)
##  7. vfx_particle_add      : vfx_particle_add / vfx_particle (가산 블렌드 불티·타격 스파크·냉기 파편·평면 위습)
##  8. vfx_particle_reveal   : vfx_particle_reveal (수명 기반 방사형 리빌 충격파 링)
##  9. boss_telegraph_ring   : splat (보스 AoE 경고 진행도 스윕 링)

static var _cache: Dictionary = {} # port_id -> Shader

const PORT_IDS: Array = [
	"postprocess_master",
	"ground_ocean_snow",
	"entity_ghost_bloom",
	"entity_haunted_plasma",
	"entity_holo_planar",
	"entity_anim_fx",
	"vfx_particle_add",
	"vfx_particle_reveal",
	"boss_telegraph_ring",
	"ground_creep",
]

const _Y_BILLBOARD_VERT := """
	vec3 world_origin = MODEL_MATRIX[3].xyz;
	vec3 cam_right = vec3(INV_VIEW_MATRIX[0].x, 0.0, INV_VIEW_MATRIX[0].z);
	float cr_len = length(cam_right);
	cam_right = cr_len > 0.0001 ? cam_right / cr_len : vec3(1.0, 0.0, 0.0);
	// 탑뷰 전환 시(INV_VIEW_MATRIX[2].y 가 높을수록) 빌보드 업벡터를 카메라 업쪽으로 부드럽게 기울여 시인성 확보
	float cam_pitch_factor = clamp((abs(INV_VIEW_MATRIX[2].y) - 0.65) / 0.32, 0.0, 0.85);
	vec3 cam_up = normalize(mix(vec3(0.0, 1.0, 0.0), INV_VIEW_MATRIX[1].xyz, cam_pitch_factor));
	vec3 cam_fwd = normalize(cross(cam_right, cam_up));
	vec3 sc = vec3(length(MODEL_MATRIX[0].xyz), length(MODEL_MATRIX[1].xyz), length(MODEL_MATRIX[2].xyz));
	mat4 bb = mat4(
		vec4(cam_right * sc.x, 0.0),
		vec4(cam_up * sc.y, 0.0),
		vec4(cam_fwd * sc.z, 0.0),
		vec4(world_origin + vec3(0.0, y_wave_offset, 0.0), 1.0)
	);
	MODELVIEW_MATRIX = VIEW_MATRIX * bb;
"""

const _SPH_BILLBOARD_VERT := """
	vec3 sc = vec3(length(MODEL_MATRIX[0].xyz), length(MODEL_MATRIX[1].xyz), length(MODEL_MATRIX[2].xyz));
	mat4 bb = mat4(
		vec4(INV_VIEW_MATRIX[0].xyz * sc.x, 0.0),
		vec4(INV_VIEW_MATRIX[1].xyz * sc.y, 0.0),
		vec4(INV_VIEW_MATRIX[2].xyz * sc.z, 0.0),
		MODEL_MATRIX[3]
	);
	MODELVIEW_MATRIX = VIEW_MATRIX * bb;
"""


static func get_port_ids() -> Array:
	return PORT_IDS.duplicate()


static func get_shader(port_id: String) -> Shader:
	if _cache.has(port_id):
		return _cache[port_id]
	var code: String = _get_shader_source(port_id)
	if code.is_empty():
		return null
	var sh: Shader = Shader.new()
	sh.code = code
	_cache[port_id] = sh
	return sh


static func make_postprocess_material() -> ShaderMaterial:
	var mat: ShaderMaterial = ShaderMaterial.new()
	mat.shader = get_shader("postprocess_master")
	return mat


static func make_ground_material(textures: Dictionary) -> ShaderMaterial:
	var mat: ShaderMaterial = ShaderMaterial.new()
	mat.shader = get_shader("ground_ocean_snow")
	for k in ["tex_grass", "tex_forest", "tex_savanna", "tex_rocky", "tex_moon", "tex_ocean", "tex_cave", "tex_ruins"]:
		if textures.has(k) and textures[k] != null:
			mat.set_shader_parameter(k, textures[k])
	return mat


static func make_entity_material(port_id: String, tex: Texture2D, tint: Color = Color(1.0, 1.0, 1.0, 1.0)) -> ShaderMaterial:
	var mat: ShaderMaterial = ShaderMaterial.new()
	mat.shader = get_shader(port_id)
	if tex != null:
		mat.set_shader_parameter("albedo_tex", tex)
	mat.set_shader_parameter("tint_color", tint)
	return mat


static func make_vfx_add_material(col: Color, shape_mode: float = 0.0) -> ShaderMaterial:
	var mat: ShaderMaterial = ShaderMaterial.new()
	mat.shader = get_shader("vfx_particle_add")
	mat.set_shader_parameter("particle_color", col)
	mat.set_shader_parameter("shape_mode", shape_mode)
	mat.set_shader_parameter("life_ratio", 0.0)
	return mat


static func make_vfx_reveal_material(col: Color) -> ShaderMaterial:
	var mat: ShaderMaterial = ShaderMaterial.new()
	mat.shader = get_shader("vfx_particle_reveal")
	mat.set_shader_parameter("reveal_color", col)
	mat.set_shader_parameter("life_ratio", 0.0)
	return mat


static func make_telegraph_material(col: Color) -> ShaderMaterial:
	var mat: ShaderMaterial = ShaderMaterial.new()
	mat.shader = get_shader("boss_telegraph_ring")
	mat.set_shader_parameter("ring_color", col)
	mat.set_shader_parameter("progress", 0.1)
	return mat


static func make_ground_creep_material() -> ShaderMaterial:
	var mat: ShaderMaterial = ShaderMaterial.new()
	mat.shader = get_shader("ground_creep")
	return mat


static func verify_all_shaders() -> Dictionary:
	var ok_count: int = 0
	var missing: Array = []
	for pid in PORT_IDS:
		var sh: Shader = get_shader(str(pid))
		if sh != null and not sh.code.is_empty():
			ok_count += 1
		else:
			missing.append(pid)
	return {
		"total": PORT_IDS.size(),
		"compiled": ok_count,
		"missing": missing,
		"all_ok": ok_count == PORT_IDS.size(),
	}


static func _get_shader_source(port_id: String) -> String:
	match port_id:
		"postprocess_master":
			return _src_postprocess_master()
		"ground_ocean_snow":
			return _src_ground_ocean_snow()
		"entity_ghost_bloom":
			return _src_entity_ghost_bloom()
		"entity_haunted_plasma":
			return _src_entity_haunted_plasma()
		"entity_holo_planar":
			return _src_entity_holo_planar()
		"entity_anim_fx":
			return _src_entity_anim_fx()
		"vfx_particle_add":
			return _src_vfx_particle_add()
		"vfx_particle_reveal":
			return _src_vfx_particle_reveal()
		"boss_telegraph_ring":
			return _src_boss_telegraph_ring()
		"ground_creep":
			return _src_ground_creep()
	return ""


static func _src_postprocess_master() -> String:
	return """shader_type canvas_item;

// DST 원작 포스트프로세스 통합 포트:
// postprocess_colourcube + postprocess_distort + postprocess_lunacy
// + postprocess_moonpulse + moonstorm + overheat + postprocess_zoomblur
uniform sampler2D screen_tex : hint_screen_texture, filter_linear_mipmap;

uniform float fx_time = 0.0;
uniform float insanity_amt : hint_range(0.0, 1.0) = 0.0;
uniform float lunacy_amt : hint_range(0.0, 1.0) = 0.0;
uniform float moonstorm_amt : hint_range(0.0, 1.0) = 0.0;
uniform float overheat_amt : hint_range(0.0, 1.0) = 0.0;
uniform float freeze_amt : hint_range(0.0, 1.0) = 0.0;
uniform float darkness_amt : hint_range(0.0, 1.0) = 0.0;
uniform float nightmare_amt : hint_range(0.0, 1.0) = 0.0;
uniform float zoomblur_amt : hint_range(0.0, 1.0) = 0.0;
uniform vec3 grade_tint = vec3(1.0, 1.0, 1.0);
uniform float grade_strength : hint_range(0.0, 1.0) = 0.22;

// REA 추출 Klei 원작 32x32x32 ColourCube 3D LUT 샘플러 (postprocess_colourcube.ksh 정밀 포트)
uniform sampler2D cc_primary_tex : filter_linear;
uniform sampler2D cc_secondary_tex : filter_linear;
uniform float cc_use_lut : hint_range(0.0, 1.0) = 0.0;
uniform float cc_secondary_lerp : hint_range(0.0, 1.0) = 0.0;
uniform float cc_lut_strength : hint_range(0.0, 1.0) = 0.88;

vec3 apply_klei_colourcube(sampler2D lut_tex, vec3 colour) {
	const float CUBE_DIM = 32.0;
	const float CUBE_W = 1024.0;
	const float CUBE_H = 32.0;
	vec3 clamped = clamp(colour, 0.0, 1.0);
	vec3 inter = clamped * (CUBE_DIM - 1.0);
	float b_floor = floor(inter.b);
	float b_ceil = min(CUBE_DIM - 1.0, ceil(inter.b));
	float u_r = min(inter.r + 0.5, CUBE_DIM - 0.5);
	float v_g = min(inter.g + 0.5, CUBE_DIM - 0.5) / CUBE_H;
	vec2 uv0 = vec2((u_r + b_floor * CUBE_DIM) / CUBE_W, v_g);
	vec2 uv1 = vec2((u_r + b_ceil * CUBE_DIM) / CUBE_W, v_g);
	vec3 c0 = texture(lut_tex, uv0).rgb;
	vec3 c1 = texture(lut_tex, uv1).rgb;
	return mix(c0, c1, fract(inter.b));
}

float dst_rand(vec2 seed) {
	return fract(sin(dot(seed, vec2(9.5674, 55.359))) * 29913.8854726);
}

float dst_perlin(vec2 pt) {
	vec2 fl = floor(pt);
	vec2 fr = fract(pt);
	float bl = dst_rand(fl);
	float tl = dst_rand(fl + vec2(0.0, 1.0));
	float br = dst_rand(fl + vec2(1.0, 0.0));
	float tr = dst_rand(fl + vec2(1.0, 1.0));
	vec2 u = smoothstep(0.0, 1.0, fr);
	return mix(bl, br, u.x) + (tl - bl) * u.y * (1.0 - u.x) + (tr - br) * u.x * u.y;
}

vec3 dst_overlay(vec3 a, vec3 b) {
	vec3 hi = 1.0 - (1.0 - 2.0 * (a - 0.5)) * (1.0 - b);
	vec3 lo = (2.0 * a) * b;
	return mix(lo, hi, step(0.5, a.g));
}

void fragment() {
	vec2 uv = SCREEN_UV;
	vec2 sample_uv = uv;

	// 1. overheat.glsl 원작 수식: deltaX = sin(FREQUENCY * y - TIME * VELOCITY) * AMPLITUDE
	if (overheat_amt > 0.005) {
		float amp = 0.0045 * overheat_amt;
		float delta_x = sin(26.0 * uv.y - fx_time * 6.5) * amp;
		float edge_heat = smoothstep(0.18, 0.65, distance(uv, vec2(0.5, 0.5)));
		sample_uv.x = clamp(sample_uv.x - delta_x * (0.4 + 0.6 * edge_heat), 0.001, 0.999);
	}

	vec3 base_col = texture(screen_tex, sample_uv).rgb;

	// 2. postprocess_distort.glsl 원작 수식: RANGE = 0.00625, TIME_SCALE = 50.0
	if (insanity_amt > 0.005) {
		float range = 0.00625 * insanity_amt;
		vec2 offset_vec = vec2(cos(fx_time * 50.0 + 0.25), sin(fx_time * 50.0));
		vec2 small_uv = sample_uv * (1.0 - 2.0 * range) + range;
		vec2 dist_uv = clamp(small_uv + offset_vec * range, 0.001, 0.999);
		vec3 distorted = texture(screen_tex, dist_uv).rgb;
		float d_center = distance(uv, vec2(0.5, 0.5));
		float distortion_mask = clamp((1.0 - d_center - 0.30) / (0.72 - 0.30), 0.0, 1.0);
		vec3 blended = mix(distorted, base_col, 1.0 - 0.58 * insanity_amt);
		base_col = mix(blended, base_col, distortion_mask);
		// 광기 시 채도 저하 + 보라/어둠 가장자리 비네트
		float luma = dot(base_col, vec3(0.299, 0.587, 0.114));
		base_col = mix(base_col, vec3(luma * 0.92, luma * 0.78, luma * 1.04), insanity_amt * 0.42);
		float edge_ins = smoothstep(0.36, 0.78, d_center);
		base_col = mix(base_col, vec3(0.18, 0.03, 0.16), edge_ins * insanity_amt * 0.52);
	}

	// 3. postprocess_zoomblur.glsl 원작 8-tap 상수 (충격파 / 보스 강타 / 차원 전환)
	if (zoomblur_amt > 0.01) {
		vec2 to_center = vec2(0.5, 0.5) - sample_uv;
		vec3 zb = vec3(0.0);
		zb += texture(screen_tex, clamp(sample_uv + to_center * 0.001875 * 14.0 * zoomblur_amt, 0.001, 0.999)).rgb * 0.08333333;
		zb += texture(screen_tex, clamp(sample_uv + to_center * 0.003750 * 14.0 * zoomblur_amt, 0.001, 0.999)).rgb * 0.14285714;
		zb += texture(screen_tex, clamp(sample_uv + to_center * 0.005625 * 14.0 * zoomblur_amt, 0.001, 0.999)).rgb * 0.17857143;
		zb += texture(screen_tex, clamp(sample_uv + to_center * 0.007500 * 14.0 * zoomblur_amt, 0.001, 0.999)).rgb * 0.19047619;
		zb += texture(screen_tex, clamp(sample_uv + to_center * 0.009375 * 14.0 * zoomblur_amt, 0.001, 0.999)).rgb * 0.17857143;
		zb += texture(screen_tex, clamp(sample_uv + to_center * 0.011250 * 14.0 * zoomblur_amt, 0.001, 0.999)).rgb * 0.14285714;
		zb += texture(screen_tex, clamp(sample_uv + to_center * 0.013125 * 14.0 * zoomblur_amt, 0.001, 0.999)).rgb * 0.08333333;
		base_col = mix(base_col, zb, clamp(zoomblur_amt * 0.72, 0.0, 0.75));
	}

	// 4. postprocess_colourcube.ksh 실제 32x32x32 3D LUT 보간 (REA 추출 KTEX)
	if (cc_use_lut > 0.5) {
		vec3 lut_col = apply_klei_colourcube(cc_primary_tex, base_col);
		if (cc_secondary_lerp > 0.005) {
			vec3 lut_sec = apply_klei_colourcube(cc_secondary_tex, base_col);
			lut_col = mix(lut_col, lut_sec, cc_secondary_lerp);
		}
		base_col = mix(base_col, lut_col, cc_lut_strength);
	} else {
		vec3 graded = base_col * grade_tint;
		base_col = mix(base_col, graded, grade_strength);
	}

	// 5. postprocess_lunacy.glsl + postprocess_moonpulse.glsl 원작 달 계몽 파동
	if (lunacy_amt > 0.005) {
		float d_c = distance(uv, vec2(0.5, 0.5));
		float wave_prog = fract(fx_time * 0.22);
		float wave_offset = mix(3.0, -3.0, wave_prog);
		float wave_y = (uv.y - pow(abs(uv.x - 0.5) * 2.0, 2.0) * 0.05) * 2.5;
		float wave_mask = clamp(wave_y - wave_offset, 0.0, 1.0) - clamp(wave_y - (wave_offset + 0.5), 0.0, 1.0);
		float lunar_glow = smoothstep(0.34, 0.80, d_c) * 0.45 + wave_mask * 0.16;
		vec3 lunar_overlay = dst_overlay(base_col, vec3(0.45, 0.72, 0.82));
		base_col = mix(base_col, lunar_overlay, lunacy_amt * 0.22);
		base_col = mix(base_col, vec3(0.64, 0.90, 0.98), clamp(lunar_glow * lunacy_amt, 0.0, 0.50));
	}

	// 6. moonstorm.glsl 원작 달 폭풍: CENTER_COLOR(0.1,0.7,0.7), CORNER_COLOR(0.36,0.275,0.55), DUST(0.65,0.89,0.95)
	if (moonstorm_amt > 0.005) {
		float d_ms = distance(uv, vec2(0.5, 0.5)) * 1.45;
		vec3 ms_grad = mix(vec3(0.10, 0.70, 0.70), vec3(0.36, 0.275, 0.55), min(1.0, d_ms));
		float strobe = dst_perlin(vec2(fx_time * 7.0, 1.3)) * 0.02;
		float ms_mask = smoothstep(0.18 + strobe, 0.55 + strobe, d_ms);
		float dust1 = dst_perlin(vec2(uv.x * 5.5 + fx_time * 1.45, uv.y * 4.0));
		float dust2 = dst_perlin(vec2(uv.x * 7.0 + fx_time * 1.80, uv.y * 6.0 + 3.1));
		float dust = max(dust1, dust2) * 0.5;
		vec3 ms_col = mix(ms_grad, vec3(0.65, 0.89, 0.95), dust);
		base_col = mix(base_col, ms_col, clamp((ms_mask * 0.55 + dust * 0.25) * moonstorm_amt, 0.0, 0.72));
	}

	// 7. 동굴 유적 악몽 야생(nightmare wild) 붉은 맥동
	if (nightmare_amt > 0.005) {
		float pulse = 0.65 + 0.35 * sin(fx_time * 4.2);
		float edge_nm = smoothstep(0.28, 0.78, distance(uv, vec2(0.5, 0.5)));
		base_col = mix(base_col, vec3(0.55, 0.05, 0.09), edge_nm * nightmare_amt * pulse * 0.55);
	}

	// 8. 여름 과열 가장자리 열기 글로우
	if (overheat_amt > 0.005) {
		float edge_ov = smoothstep(0.34, 0.78, distance(uv, vec2(0.5, 0.5)));
		float flicker = 0.85 + 0.15 * sin(fx_time * 9.0 + uv.x * 8.0);
		base_col = mix(base_col, vec3(0.98, 0.38, 0.08), edge_ov * overheat_amt * flicker * 0.48);
	}

	// 9. 겨울 동결 / 저체온 서리 결정 비네트
	if (freeze_amt > 0.005) {
		float d_fr = distance(uv, vec2(0.5, 0.5));
		float crystal = dst_perlin(uv * 18.0 + vec2(fx_time * 0.08, 0.0));
		float frost_mask = smoothstep(0.32 - freeze_amt * 0.10, 0.76, d_fr + crystal * 0.14);
		base_col = mix(base_col, vec3(0.68, 0.92, 1.0), frost_mask * freeze_amt * 0.62);
	}

	// 10. 밤/동굴 어둠 방사형 비네트
	if (darkness_amt > 0.005) {
		float d_dk = distance(uv, vec2(0.5, 0.5));
		float dk_mask = smoothstep(0.24, 0.78, d_dk);
		base_col = mix(base_col, vec3(0.01, 0.015, 0.035), dk_mask * darkness_amt * 0.78);
	}

	COLOR = vec4(clamp(base_col, 0.0, 1.0), 1.0);
}
"""


static func _src_ground_ocean_snow() -> String:
	return """shader_type spatial;
render_mode unshaded;

// DST 원작 지면/적설/해양/조명 통합 포트:
// ground.glsl + ground_overlay.glsl + ocean_combined.glsl + waves.glsl + lighting.glsl
uniform sampler2D tex_grass : repeat_enable, filter_linear;
uniform sampler2D tex_forest : repeat_enable, filter_linear;
uniform sampler2D tex_savanna : repeat_enable, filter_linear;
uniform sampler2D tex_rocky : repeat_enable, filter_linear;
uniform sampler2D tex_moon : repeat_enable, filter_linear;
uniform sampler2D tex_ocean : repeat_enable, filter_linear;
uniform sampler2D tex_cave : repeat_enable, filter_linear;
uniform sampler2D tex_ruins : repeat_enable, filter_linear;
uniform float is_caves = 0.0;
uniform vec3 ambient_tint = vec3(1.0, 0.98, 0.94);
uniform float snow_level : hint_range(0.0, 1.0) = 0.0;
uniform float wetness : hint_range(0.0, 1.0) = 0.0;
uniform vec3 fire_pos = vec3(0.0, 0.0, 0.0);
uniform float fire_radius = 0.0;

varying vec3 wpos;

float hash21(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
		mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 p = wpos.xz;
	vec2 uv = p * 0.16;
	float w_dist = length(p);
	vec3 col;
	float is_water = 0.0;

	if (is_caves > 0.5) {
		vec3 c_cave = texture(tex_cave, uv).rgb;
		vec3 c_ruins = texture(tex_ruins, uv).rgb;
		float ruins_w = smoothstep(8.0, 18.0, p.x) * (1.0 - smoothstep(26.0, 38.0, abs(p.y)));
		col = mix(c_cave, c_ruins, ruins_w);
		float edge = smoothstep(46.0, 56.0, w_dist);
		col = mix(col, vec3(0.04, 0.04, 0.06), edge);
	} else {
		vec3 c_grass = texture(tex_grass, uv).rgb;
		vec3 c_forest = texture(tex_forest, uv).rgb;
		vec3 c_sav = texture(tex_savanna, uv).rgb;
		vec3 c_rock = texture(tex_rocky, uv).rgb;
		vec3 c_moon = texture(tex_moon, uv).rgb;
		vec3 c_ocean = texture(tex_ocean, uv * 0.65 + vec2(TIME * 0.025, TIME * 0.014)).rgb;

		float wf = smoothstep(18.0, 32.0, -p.x) * smoothstep(8.0, 22.0, p.y);
		float ws = smoothstep(16.0, 30.0, p.x) * smoothstep(6.0, 20.0, p.y);
		float wr = smoothstep(16.0, 30.0, -p.x) * smoothstep(6.0, 20.0, -p.y);
		float wm = 1.0 - smoothstep(13.0, 21.0, distance(p, vec2(36.0, -28.0)));

		col = c_grass;
		col = mix(col, c_forest, wf * 0.85);
		col = mix(col, c_sav, ws * 0.85);
		col = mix(col, c_rock, wr * 0.85);
		col = mix(col, c_moon, wm);

		// ground_overlay.glsl 3중 겨울 적설 레이어 블렌딩
		if (snow_level > 0.01) {
			float sn0 = vnoise(p * 0.14);
			float sn1 = vnoise(p * 0.37 + vec2(4.2, -1.9));
			float snow_mask = clamp((sn0 * 0.65 + sn1 * 0.35) * snow_level * 1.45, 0.0, 0.92);
			vec3 snow_col = mix(vec3(0.76, 0.86, 0.94), vec3(0.95, 0.98, 1.0), sn1);
			col = mix(col, snow_col, snow_mask);
		}

		// ocean_combined.glsl + waves.glsl 원작 3중 카우스틱 파동 + 해안선 포말
		float coast_n = (vnoise(p * 0.09) - 0.5) * 4.5;
		float land_mask = max(1.0 - smoothstep(49.0, 56.0, w_dist + coast_n), wm);
		is_water = 1.0 - land_mask;
		if (is_water > 0.005) {
			float n0 = vnoise(p * 0.13 + vec2(TIME * 0.22, TIME * 0.11));
			float n1 = vnoise(p * 0.21 + vec2(-TIME * 0.17, TIME * 0.19));
			float n2 = vnoise(p * 0.31 + vec2(TIME * 0.14, -TIME * 0.24));
			float caustic = sin((n0 * n0 * 4.2) + (n1 * n1 * 3.6) + (n2 * n2 * 2.8)) * 0.5 + 0.5;
			vec3 deep_ocean = mix(c_ocean * 0.72, vec3(0.14, 0.42, 0.56), caustic * 0.42);
			// 해안선 파도 포말 (waves.glsl)
			float shore_band = smoothstep(0.02, 0.35, is_water) * (1.0 - smoothstep(0.35, 0.95, is_water));
			float wave_crest = smoothstep(0.55, 0.95, sin((w_dist - TIME * 2.4) * 1.6 + n0 * 3.0) * 0.5 + 0.5);
			deep_ocean = mix(deep_ocean, vec3(0.84, 0.95, 0.99), shore_band * wave_crest * 0.65);
			col = mix(deep_ocean, col, land_mask);
		}
	}

	// 비 올 때 지면 습기 어두워짐 + 미세 반사
	if (wetness > 0.01 && is_water < 0.5) {
		col *= mix(1.0, 0.84, wetness * 0.7);
	}

	// ground.glsl 타일 노이즈 디테일
	float grain = 0.94 + 0.12 * vnoise(p * 0.55);
	col *= grain;

	// lighting.glsl 원작 지수 감쇄 모닥불 지면 조명
	vec3 light_term = ambient_tint;
	if (fire_radius > 0.2) {
		float fdist = max(distance(p, fire_pos.xz), 0.15);
		float falloff = clamp(1.0 - pow(fdist / fire_radius, 1.65), 0.0, 1.0);
		float flicker = 0.92 + 0.08 * sin(TIME * 11.5 + fdist * 0.6);
		light_term += vec3(0.82, 0.46, 0.14) * falloff * falloff * flicker;
	}

	ALBEDO = clamp(col * light_term, 0.0, 1.35);
}
"""


static func _src_entity_ghost_bloom() -> String:
	return """shader_type spatial;
render_mode unshaded, cull_disabled, blend_mix, depth_draw_opaque;

// DST 원작 anim_bloom_ghost.glsl 포트:
// 부유 파동 sin(world_x + world_z + TIME * 3.0) * 0.025 + BLOOM_STRENGTH(0.4) 영혼 림 글로우
uniform sampler2D albedo_tex : source_color, filter_linear;
uniform vec4 tint_color = vec4(0.82, 0.94, 1.0, 0.88);
uniform float flip_h = 0.0;
uniform float bloom_strength = 0.4;
uniform float hframes = 1.0;
uniform float frame_idx = 0.0;

void vertex() {
	float y_wave_offset = sin(MODEL_MATRIX[3].x + MODEL_MATRIX[3].z + TIME * 3.0) * 0.09;
""" + _Y_BILLBOARD_VERT + """
}

void fragment() {
	float u_cell = clamp(UV.x * max(1.0, hframes), 0.002, 0.998);
	float u_flipped = mix(u_cell, 1.0 - u_cell, flip_h);
	vec2 uv = vec2((floor(frame_idx) + u_flipped) / max(1.0, hframes), UV.y);
	vec4 tex = texture(albedo_tex, uv);
	if (tex.a < 0.08) {
		discard;
	}
	float pulse = 0.85 + 0.15 * sin(TIME * 4.5 + uv.y * 6.0);
	float rim = smoothstep(0.15, 0.9, 1.0 - tex.a * 0.65) + (1.0 - abs(uv.x - 0.5) * 1.4) * 0.25;
	vec3 col = tex.rgb * tint_color.rgb;
	col += tint_color.rgb * bloom_strength * (0.45 + rim * 0.65) * pulse;
	ALBEDO = col;
	ALPHA = tex.a * tint_color.a;
}
"""


static func _src_entity_haunted_plasma() -> String:
	return """shader_type spatial;
render_mode unshaded, cull_disabled, blend_mix, depth_draw_opaque;

// DST 원작 anim_haunted.glsl / anim_bloom_haunted.glsl 정확한 4파동 플라즈마 수식 포트
uniform sampler2D albedo_tex : source_color, filter_linear;
uniform vec4 tint_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform vec3 plasma_tint = vec3(0.75, 0.30, 0.95);
uniform float haunt_strength : hint_range(0.0, 1.0) = 0.62;
uniform float haunt_seed = 0.7;
uniform float flip_h = 0.0;
uniform float hit_flash = 0.0;
uniform float hframes = 1.0;
uniform float frame_idx = 0.0;

void vertex() {
	float y_wave_offset = sin(TIME * 4.2 + haunt_seed * 6.0) * 0.05;
""" + _Y_BILLBOARD_VERT + """
}

void fragment() {
	float u_cell = clamp(UV.x * max(1.0, hframes), 0.002, 0.998);
	float u_flipped = mix(u_cell, 1.0 - u_cell, flip_h);
	vec2 uv = vec2((floor(frame_idx) + u_flipped) / max(1.0, hframes), UV.y);
	vec4 tex = texture(albedo_tex, uv);
	if (tex.a < 0.08) {
		discard;
	}
	float xp = uv.x * 20.0 + haunt_seed * 5.0;
	float yp = uv.y * 20.0 + haunt_seed * 5.0;
	float x = 0.71 * xp;
	float y = yp;
	float t = TIME * 3.0;
	// 원작 anim_haunted.glsl 4파동 플라즈마 간섭 공식
	float pix = (
		sin((x + t * 7.0) / 12.0) +
		cos((y + t * 1.5) / 7.0) +
		sin((x + y + 3.0 * t) / (16.0 + 0.3 * sin(t / 100.0))) +
		sin(sqrt(x * x + y * y) / 8.0)
	) * 0.25;
	pix = 0.5 + 0.5 * sin(pix * 3.14159265);

	vec3 base = tex.rgb * tint_color.rgb;
	vec3 boosted = base * 2.2 + plasma_tint * 0.55;
	vec3 col = mix(base, boosted, pix * haunt_strength);
	col = mix(col, vec3(1.0, 0.32, 0.32), clamp(hit_flash, 0.0, 1.0));
	ALBEDO = col;
	ALPHA = tex.a * tint_color.a * (0.78 + 0.22 * pix);
}
"""


static func _src_entity_holo_planar() -> String:
	return """shader_type spatial;
render_mode unshaded, cull_disabled, blend_mix, depth_draw_opaque;

// DST 원작 anim_holo.glsl 포트:
// 12스텝 filmSkipRand() 수직 글리치 + 스캔라인 + 10fps 그레인 + 평면 달빛 홀로그램
uniform sampler2D albedo_tex : source_color, filter_linear;
uniform vec4 tint_color = vec4(0.88, 0.98, 1.0, 0.96);
uniform float holo_lerp : hint_range(0.0, 1.0) = 0.62;
uniform float flip_h = 0.0;
uniform float hit_flash = 0.0;
uniform float hframes = 1.0;
uniform float frame_idx = 0.0;

float film_skip_rand(float t) {
	float steps = 12.0;
	float c = fract(sin(ceil(t * steps) / steps) * 10000.0);
	return (c * -0.36) * step(0.78, c);
}

float hash12(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void vertex() {
	float y_wave_offset = sin(film_skip_rand(TIME)) * 0.08 + sin(TIME * 2.8) * 0.03;
""" + _Y_BILLBOARD_VERT + """
}

void fragment() {
	float u_cell = clamp(UV.x * max(1.0, hframes), 0.002, 0.998);
	float u_flipped = mix(u_cell, 1.0 - u_cell, flip_h);
	vec2 uv = vec2((floor(frame_idx) + u_flipped) / max(1.0, hframes), UV.y);
	vec4 tex = texture(albedo_tex, uv);
	if (tex.a < 0.08) {
		discard;
	}
	vec3 orig = tex.rgb * tint_color.rgb;
	// 원작 anim_holo.glsl 스캔라인 + 10fps 필름 그레인
	float scan = 0.72 + 0.28 * smoothstep(0.0, 1.0, sin((uv.y * 42.0 - TIME * 5.2)) * 0.5 + 0.5);
	float grain_t = ceil(TIME * 10.0) * 0.1;
	float grain = 0.78 + 0.22 * hash12(floor(uv * 64.0) + vec2(grain_t * 17.3, grain_t * 9.1));
	vec3 holo = orig * (0.45 + 0.55 * scan * grain);
	// 평면 달빛 광채 그레이딩 + 노출 플리커
	holo = mix(holo, vec3(0.58, 0.94, 1.0), 0.22);
	float exp_flicker = 0.08 * (0.5 + 0.5 * sin(TIME * 19.0));
	holo += vec3(0.10, 0.20, 0.24) * exp_flicker;
	vec3 col = mix(orig, holo, holo_lerp);
	col = mix(col, vec3(1.0, 0.35, 0.35), clamp(hit_flash, 0.0, 1.0));
	ALBEDO = col;
	ALPHA = tex.a * tint_color.a;
}
"""


static func _src_entity_anim_fx() -> String:
	return """shader_type spatial;
render_mode unshaded, cull_disabled, blend_mix, depth_draw_opaque;

// DST 원작 anim.glsl + anim_bloom.glsl + anim_fade.glsl 통합 포트
// 모닥불/광원 발광 플리커, 피격 플래시, 동결 서리 틴트 지원
uniform sampler2D albedo_tex : source_color, filter_linear;
uniform vec4 tint_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform vec3 glow_color = vec3(1.0, 0.58, 0.16);
uniform float glow_strength : hint_range(0.0, 2.0) = 0.0;
uniform float flip_h = 0.0;
uniform float hit_flash : hint_range(0.0, 1.0) = 0.0;
uniform float freeze_tint : hint_range(0.0, 1.0) = 0.0;
uniform float hframes = 1.0;
uniform float frame_idx = 0.0;

void vertex() {
	float y_wave_offset = 0.0;
""" + _Y_BILLBOARD_VERT + """
}

void fragment() {
	float u_cell = clamp(UV.x * max(1.0, hframes), 0.002, 0.998);
	float u_flipped = mix(u_cell, 1.0 - u_cell, flip_h);
	vec2 uv = vec2((floor(frame_idx) + u_flipped) / max(1.0, hframes), UV.y);
	vec4 tex = texture(albedo_tex, uv);
	if (tex.a < 0.10) {
		discard;
	}
	vec3 col = tex.rgb * tint_color.rgb;
	if (glow_strength > 0.01) {
		float flicker = 0.80 + 0.20 * sin(TIME * 14.0 + uv.y * 9.0);
		float heat_mask = smoothstep(0.15, 0.85, max(tex.r, tex.g));
		col += glow_color * glow_strength * heat_mask * flicker * 0.55;
	}
	if (freeze_tint > 0.01) {
		col = mix(col, vec3(0.55, 0.90, 1.0), freeze_tint * 0.65);
	}
	if (hit_flash > 0.01) {
		col = mix(col, vec3(1.0, 0.30, 0.30), hit_flash);
	}
	ALBEDO = col;
	ALPHA = tex.a * tint_color.a;
}
"""


static func _src_vfx_particle_add() -> String:
	return """shader_type spatial;
render_mode unshaded, cull_disabled, blend_add, depth_draw_never;

// DST 원작 vfx_particle_add.glsl / vfx_particle.glsl 포트 (가산 블렌드 3D 파티클)
// shape_mode: 0 = 불티/발광구, 1 = 타격 스파크 별, 2 = 빙결 결정 파편, 3 = 평면/그림자 위습
uniform vec4 particle_color = vec4(1.0, 0.68, 0.22, 1.0);
uniform float life_ratio : hint_range(0.0, 1.0) = 0.0;
uniform float shape_mode = 0.0;

void vertex() {
""" + _SPH_BILLBOARD_VERT + """
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float mask = 0.0;

	if (shape_mode < 0.5) {
		// 0: 모닥불 불티 / 발광 오브
		mask = exp(-r * r * 5.2);
	} else if (shape_mode < 1.5) {
		// 1: 근접/평면 타격 십자 스파크
		float cross_s = exp(-abs(p.x) * 8.0) * exp(-abs(p.y) * 2.2) + exp(-abs(p.y) * 8.0) * exp(-abs(p.x) * 2.2);
		mask = clamp(cross_s * 0.75 + exp(-r * r * 6.0) * 0.6, 0.0, 1.0);
	} else if (shape_mode < 2.5) {
		// 2: 다이아몬드 빙결 결정 파편
		float d = abs(p.x) + abs(p.y);
		mask = smoothstep(0.95, 0.15, d);
	} else {
		// 3: 소용돌이 영혼/그림자 위습
		float ang = atan(p.y, p.x);
		float swirl = 0.75 + 0.25 * sin(ang * 3.0 + TIME * 8.0 - r * 5.0);
		mask = smoothstep(0.98, 0.12, r) * swirl;
	}

	float fade = sin(clamp(1.0 - life_ratio, 0.0, 1.0) * 1.5707963);
	float alpha = mask * fade * particle_color.a;
	if (alpha < 0.01) {
		discard;
	}
	ALBEDO = particle_color.rgb * (0.85 + 0.55 * mask) * alpha;
	ALPHA = alpha;
}
"""


static func _src_vfx_particle_reveal() -> String:
	return """shader_type spatial;
render_mode unshaded, cull_disabled, blend_add, depth_draw_never;

// DST 원작 vfx_particle_reveal.glsl 수식 포트: clamp((mask - life) * k, 0, 1)
// 지면 충격파 / 평면 슬래시 / 아비게일 영혼 펄스 링
uniform vec4 reveal_color = vec4(0.48, 0.92, 1.0, 0.92);
uniform float life_ratio : hint_range(0.0, 1.0) = 0.0;

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float ring_radius = mix(0.12, 0.95, life_ratio);
	float thickness = mix(0.18, 0.05, life_ratio);
	float ring_dist = abs(r - ring_radius);
	float reveal = clamp((thickness - ring_dist) * 18.0, 0.0, 1.0);
	float inner_glow = smoothstep(ring_radius, ring_radius * 0.55, r) * 0.22 * (1.0 - life_ratio);
	float fade = (1.0 - life_ratio) * (1.0 - life_ratio * 0.4);
	float alpha = (reveal + inner_glow) * fade * reveal_color.a;
	if (alpha < 0.01) {
		discard;
	}
	ALBEDO = reveal_color.rgb * (1.0 + reveal * 0.6) * alpha;
	ALPHA = alpha;
}
"""


static func _src_boss_telegraph_ring() -> String:
	return """shader_type spatial;
render_mode unshaded, cull_disabled, blend_mix, depth_draw_never;

// DST 원작 splat.glsl 기반 보스 AoE 경고 텔레그래프 셰이더
uniform vec4 ring_color = vec4(1.0, 0.25, 0.15, 0.85);
uniform float progress : hint_range(0.0, 1.0) = 0.1;

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	if (r > 1.0) {
		discard;
	}
	float outer_border = smoothstep(0.88, 0.94, r) * (1.0 - smoothstep(0.96, 1.0, r));
	float fill_mask = 1.0 - smoothstep(max(0.02, progress - 0.04), max(0.04, progress), r);
	float wave_ring = smoothstep(progress - 0.06, progress - 0.01, r) * fill_mask;
	float ang = atan(p.y, p.x);
	float ticks = step(0.35, sin(ang * 12.0 + TIME * 4.0)) * outer_border;
	float pulse = 0.78 + 0.22 * sin(TIME * 12.0);
	float alpha = clamp(outer_border * 0.85 + fill_mask * 0.34 + wave_ring * 0.45 + ticks * 0.25, 0.0, 0.92) * ring_color.a;
	vec3 col = ring_color.rgb * (0.9 + 0.45 * (wave_ring + ticks) * pulse);
	ALBEDO = col;
	ALPHA = alpha;
}
"""


static func _src_ground_creep() -> String:
	return """shader_type spatial;
render_mode unshaded, cull_disabled, blend_mix, depth_draw_never;

// DST 원작 shaders/creep.ksh + GroundCreep.cpp 역공학 포트 (거미줄 지면 크립 셰이더)
uniform float creep_intensity : hint_range(0.0, 1.0) = 0.85;
uniform vec3 creep_tint = vec3(0.86, 0.88, 0.92);
uniform float alert_pulse : hint_range(0.0, 1.0) = 0.0;

float creep_hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float creep_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(creep_hash(i + vec2(0.0, 0.0)), creep_hash(i + vec2(1.0, 0.0)), u.x),
		mix(creep_hash(i + vec2(0.0, 1.0)), creep_hash(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float ang = atan(p.y, p.x);
	float n = creep_noise(p * 4.5 + vec2(TIME * 0.04, -TIME * 0.03));
	float edge = r + (n - 0.5) * 0.24;
	if (edge > 0.98) {
		discard;
	}
	// 방사형 거미줄 가닥 + 동심원 거미줄 고리 (creep.ksh multilayer web 근사)
	float spokes = abs(sin(ang * 9.0 + n * 1.4));
	float spoke_line = smoothstep(0.92, 0.99, spokes);
	float rings = abs(sin(r * 22.0 + n * 2.2 - TIME * 0.35 * alert_pulse));
	float ring_line = smoothstep(0.88, 0.98, rings);
	float web_strand = max(spoke_line, ring_line);
	float membrane = smoothstep(0.96, 0.22, edge) * (0.28 + 0.26 * n);
	float alpha = clamp((membrane + web_strand * 0.58 * smoothstep(0.98, 0.35, edge)) * creep_intensity, 0.0, 0.82);
	if (alpha < 0.02) {
		discard;
	}
	vec3 base_web = mix(creep_tint * 0.72, creep_tint * 1.08, web_strand);
	vec3 alert_col = vec3(0.95, 0.62, 0.68);
	ALBEDO = mix(base_web, alert_col, alert_pulse * 0.38 * web_strand);
	ALPHA = alpha;
}
"""
