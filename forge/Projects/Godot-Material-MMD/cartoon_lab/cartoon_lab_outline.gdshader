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
uniform bool tearable = false;
#define CARTOON_TEAR
#include "res://cartoon_lab/cartoon_deform.gdshaderinc"

varying vec3 v_rest;

void vertex() {
	vec3 rest_p = has_custom_rest ? CUSTOM0.xyz : VERTEX;
	v_rest = rest_p;
	if (has_custom_rest) {
		cartoon_contact(rest_p, tearable, transpose(mat3(MODEL_MATRIX)), VERTEX);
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
	if (deform_damage_enabled && tearable && has_custom_rest && cut_count > 0 && eval_cloth_tear(v_rest).x < 0.0015) {
		discard;
	}
	ALBEDO = outline_color;
}
