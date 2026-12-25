shader_type spatial;
render_mode unshaded, cull_front, depth_draw_opaque;

// Inverted-hull cartoon ink outline (WebGL2 safe)
// Supports world-space thickness, screen-space Jacobian pixel width, and tear cutout discard.
uniform sampler2D albedo_tex : source_color, hint_default_white, filter_linear_mipmap, repeat_enable;
uniform vec4 albedo_color : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform bool use_alpha_scissor = false;
uniform float alpha_scissor : hint_range(0.0, 1.0) = 0.5;
uniform float outline_width_m : hint_range(0.0, 0.01) = 0.0018;
uniform float outline_scale : hint_range(0.0, 4.0) = 1.0;
uniform bool screen_space_mode = false;
uniform float outline_width_px : hint_range(0.0, 12.0) = 2.2;
uniform vec3 outline_color : source_color = vec3(0.09, 0.06, 0.08);
uniform bool has_custom_rest = false;
uniform vec3 press_center = vec3(0.0);
uniform vec3 press_offset = vec3(0.0);
uniform bool pull_active = false;
uniform bool tearable = false;
uniform vec3 pull_center = vec3(0.0);
uniform float pull_radius = 0.036;
uniform vec3 pull_offsets[9];
uniform int cut_count = 0;
uniform float closure[8];
uniform vec4 bounds[8];
uniform vec4 paths[72];

varying vec3 v_rest;

float hash_f(float x) {
	x = fract(x * 0.1031);
	x *= x + 33.33;
	return fract(x * (x + x));
}

float fiber_noise(float x) {
	float i = floor(x);
	float f = fract(x);
	return mix(hash_f(i), hash_f(i + 1.0), f * f * (3.0 - 2.0 * f)) - 0.5;
}

float eval_tear_edge(vec3 rp) {
	float edge = 1.0;
	float overlap = 0.0;
	for (int c = 0; c < 8; c++) {
		if (c >= cut_count) { break; }
		if (bounds[c].w <= 0.0) { continue; }
		float close_t = closure[c];
		if (close_t >= 0.999) { continue; }
		vec3 d_b = rp - bounds[c].xyz;
		if (dot(d_b, d_b) > bounds[c].w * bounds[c].w) { continue; }
		int first = c * 9;
		if (paths[first].w < 0.0) {
			vec2 hxz_c = bounds[c].xz;
			vec3 rdir_c = length(hxz_c) > 0.01 ? normalize(vec3(hxz_c.x, 0.0, hxz_c.y)) : vec3(0.0, 0.0, 1.0);
			float dr_c = dot(d_b, rdir_c);
			if (abs(dr_c) > 0.065) { continue; }
			vec3 dt_c = d_b - rdir_c * dr_c;
			float eff_d = length(dt_c + rdir_c * (dr_c * 0.18));
			float rad = max(abs(paths[first].w), 0.022) * (1.0 - close_t);
			float phi = atan(d_b.y + d_b.z * 0.25, d_b.x + 1e-5);
			float rim = rad * (1.0 + 0.05 * cos(phi * 9.0) + 0.03 * sin(phi * 17.0));
			float sd = eff_d - rim;
			overlap += 1.0 - smoothstep(-0.005, 0.001, sd);
			if (sd < edge) { edge = sd; }
			continue;
		}
		float total = max(paths[first + 8].w, 0.005);
		float best_d2 = 1.0;
		float arc = 0.0;
		for (int s = 0; s < 8; s++) {
			vec4 a = paths[first + s];
			vec4 b = paths[first + s + 1];
			vec3 ab = b.xyz - a.xyz;
			float t = clamp(dot(rp - a.xyz, ab) / max(dot(ab, ab), 1e-10), 0.0, 1.0);
			vec3 pt = a.xyz + ab * t;
			vec3 rel_s = rp - pt;
			vec2 hxz = pt.xz;
			vec3 rdir = length(hxz) > 0.01 ? normalize(vec3(hxz.x, 0.0, hxz.y)) : vec3(0.0, 0.0, 1.0);
			float dr = dot(rel_s, rdir);
			if (abs(dr) > 0.065) { continue; }
			vec3 rel_t = rel_s - rdir * dr;
			float d2 = dot(rel_t, rel_t) + (dr * 0.18) * (dr * 0.18);
			if (d2 < best_d2) {
				best_d2 = d2;
				arc = mix(a.w, b.w, t);
			}
		}
		if (best_d2 >= 0.99) { continue; }
		float dist = sqrt(best_d2);
		float u = clamp(arc / total, 0.0, 1.0);
		float taper = pow(max(4.0 * u * (1.0 - u), 0.0), 0.65);
		float width = min(0.034, max(0.016, total * 0.23)) * taper * (1.0 - close_t);
		float s_val = arc + float(c) * 1.37;
		float fray = fiber_noise(s_val * 95.0) * 0.24 + fiber_noise(s_val * 260.0) * 0.14;
		float zip = smoothstep(0.0, 0.27, close_t - 0.73 * (1.0 - abs(u * 2.0 - 1.0)));
		float sd = dist - width * (1.0 + fray) + 0.018 * zip;
		overlap += 1.0 - smoothstep(-0.005, 0.001, sd);
		if (sd < edge) { edge = sd; }
	}
	float merged = smoothstep(1.0, 1.8, overlap);
	return edge - 0.007 * merged;
}

void vertex() {
	vec3 rest_p = has_custom_rest ? CUSTOM0.xyz : VERTEX;
	v_rest = rest_p;
	if (has_custom_rest && dot(press_offset, press_offset) > 0.0) {
		float r = length(rest_p - press_center) / 0.095;
		float dent = exp(-5.6 * r * r);
		float rim = 0.16 * exp(-24.0 * (r - 0.65) * (r - 0.65));
		vec3 disp = press_offset * (dent - rim) * (1.0 - smoothstep(0.78, 1.0, r));
		VERTEX += transpose(mat3(MODEL_MATRIX)) * disp;
	}
	if (has_custom_rest && pull_active && tearable) {
		vec3 delta = rest_p - pull_center;
		float ring = min(length(delta) * (8.0 / max(pull_radius, 0.005)), 8.0);
		int idx = min(int(ring), 7);
		vec3 drag = mix(pull_offsets[idx], pull_offsets[idx + 1], ring - float(idx));
		VERTEX += transpose(mat3(MODEL_MATRIX)) * drag;
	}
	vec3 n = NORMAL * inversesqrt(max(dot(NORMAL, NORMAL), 0.000001));
	if (screen_space_mode) {
		vec3 mv_pos = (MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).xyz;
		vec4 clip = PROJECTION_MATRIX * vec4(mv_pos, 1.0);
		float width = outline_width_px * outline_scale;
		if (width > 0.0) {
			vec3 view_n = MODELVIEW_NORMAL_MATRIX * n;
			vec4 delta = PROJECTION_MATRIX * vec4(view_n, 0.0);
			vec2 vp = max(VIEWPORT_SIZE, vec2(1.0));
			vec2 projected = (delta.xy * clip.w - clip.xy * delta.w) * vp;
			float plen_sq = dot(projected, projected);
			if (plen_sq > 1e-12) {
				vec2 dir_px = projected * inversesqrt(plen_sq);
				clip.xy += dir_px * (2.0 * width / vp) * clip.w;
			}
		}
		POSITION = clip;
	} else {
		VERTEX += n * (outline_width_m * outline_scale);
		POSITION = PROJECTION_MATRIX * MODELVIEW_MATRIX * vec4(VERTEX, 1.0);
	}
}

void fragment() {
	if (use_alpha_scissor && (texture(albedo_tex, UV) * albedo_color).a < alpha_scissor) {
		discard;
	}
	if (tearable && has_custom_rest && cut_count > 0 && eval_tear_edge(v_rest) < 0.0015) {
		discard;
	}
	ALBEDO = outline_color;
}
