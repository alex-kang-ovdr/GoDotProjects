// Cartoon-specific bind-space projection and falloff. Keep the outline and base pass in sync.
#include "res://addons/playforge_material_deform/shaders/interaction.gdshaderinc"
#ifdef CARTOON_TEAR
#include "res://addons/playforge_material_deform/shaders/damage.gdshaderinc"
// Returns signed distance, arc, lateral offset and overlap weight.
vec4 eval_cloth_tear(vec3 rp) {
	float edge = 1.0;
	float along = 0.0;
	float offset = 0.0;
	float overlap = 0.0;
	for (int c = 0; c < MSD_MAX_CUTS; c++) {
		if (c >= cut_count) { break; }
		if (bounds[c].w <= 0.0) { continue; }
		float close_t = closure[c];
		if (close_t >= 0.999) { continue; }
		vec3 d_b = rp - bounds[c].xyz;
		if (dot(d_b, d_b) > bounds[c].w * bounds[c].w) { continue; }
		int first = c * MSD_PATH_SAMPLES;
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
			if (sd < edge) {
				edge = sd;
				along = phi * 0.04 + float(c) * 1.13;
				offset = d_b.y;
			}
			continue;
		}
		float total = max(paths[first + MSD_PATH_SAMPLES - 1].w, 0.005);
		float best_d2 = 1.0;
		float arc = 0.0;
		float side = 1.0;
		for (int s = 0; s < MSD_PATH_SAMPLES - 1; s++) {
			vec4 a = paths[first + s];
			vec4 b = paths[first + s + 1];
			vec3 ab = b.xyz - a.xyz;
			float t;
			vec3 rel_s;
			msd_segment_distance_squared(rp, a.xyz, ab, t, rel_s);
			vec3 pt = a.xyz + ab * t;
			vec2 hxz = pt.xz;
			vec3 rdir = length(hxz) > 0.01 ? normalize(vec3(hxz.x, 0.0, hxz.y)) : vec3(0.0, 0.0, 1.0);
			float dr = dot(rel_s, rdir);
			if (abs(dr) > 0.065) { continue; }
			vec3 rel_t = rel_s - rdir * dr;
			float d2 = dot(rel_t, rel_t) + (dr * 0.18) * (dr * 0.18);
			if (d2 < best_d2) {
				best_d2 = d2;
				arc = mix(a.w, b.w, t);
				side = (rel_s.y >= 0.0 ? 1.0 : -1.0);
			}
		}
		if (best_d2 >= 0.99) { continue; }
		float dist = sqrt(best_d2);
		float u = clamp(arc / total, 0.0, 1.0);
		float taper = pow(max(4.0 * u * (1.0 - u), 0.0), 0.65);
		float width = min(0.034, max(0.016, total * 0.23)) * taper * (1.0 - close_t);
		float s_val = arc + float(c) * 1.37;
		float fray = msd_fiber_noise(s_val * 95.0) * 0.24 + msd_fiber_noise(s_val * 260.0) * 0.14;
		float zip = smoothstep(0.0, 0.27, close_t - 0.73 * (1.0 - abs(u * 2.0 - 1.0)));
		float sd = dist - width * (1.0 + fray) + 0.018 * zip;
		overlap += 1.0 - smoothstep(-0.005, 0.001, sd);
		if (sd < edge) {
			edge = sd;
			along = s_val;
			offset = dist * side;
		}
	}
	float merged = smoothstep(1.0, 1.8, overlap);
	edge -= 0.007 * merged;
	return vec4(edge, along, offset, merged);
}

#endif

// MMD uses a wider, softer press than the metallic suit materials.
float cartoon_contact(vec3 rest_p, bool can_pull, mat3 world_to_mesh, inout vec3 position) {
	if (!deform_interaction_enabled) { return 0.0; }
	if (dot(press_offset, press_offset) > 0.0) {
		float r = length(rest_p - press_center) / 0.095;
		float dent = exp(-5.6 * r * r);
		float rim = 0.16 * exp(-24.0 * (r - 0.65) * (r - 0.65));
		position += world_to_mesh * (press_offset * (dent - rim) * (1.0 - smoothstep(0.78, 1.0, r)));
	}
#ifdef CARTOON_TEAR
	if (can_pull && pull_active) {
		float last = float(MSD_PULL_NODES - 1);
		float ring = min(length(rest_p - pull_center) * (last / max(pull_radius, 0.005)), last);
		int idx = min(int(ring), MSD_PULL_NODES - 2);
		vec3 drag = mix(pull_offsets[idx], pull_offsets[idx + 1], ring - float(idx));
		position += world_to_mesh * drag;
		return clamp(length(drag) / max(pull_limit, 0.01), 0.0, 1.0);
	}
#endif
	return 0.0;
}

#ifdef CARTOON_WET
#include "res://addons/playforge_material_deform/shaders/wetness.gdshaderinc"
float cartoon_wet(vec3 rest_p) {
	if (!deform_wetness_enabled) { return 0.0; }
	float amount = 0.0;
	for (int i = 0; i < MSD_WET_SPOTS; i++) {
		if (i >= wet_count) { break; }
		vec4 spot = wet_spots[i];
		if (spot.w <= 0.001) { continue; }
		float radius = 0.068 + 0.016 * sin(wet_time * 3.0 + float(i) * 1.7);
		float mask = (1.0 - smoothstep(radius * 0.35, radius, length(rest_p - spot.xyz))) * spot.w;
		amount = max(amount, mask);
	}
	return amount;
}
#endif
