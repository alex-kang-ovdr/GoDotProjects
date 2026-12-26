shader_type spatial;
render_mode ambient_light_disabled, diffuse_lambert, specular_disabled, cull_disabled, depth_draw_opaque;

// EzCloth · Cartoon Lab — Cel-shaded toon shader (WebGL2 / GL Compatibility safe)
// Combines MMD Cartoon Guide shading (Surface DF Ink, 2/3/4-tone cel, 3-mode halftone,
// face normal modes, face SSS, hair anisotropic gloss, rim/backlight) with real 3D
// garment tear discard revealing bone-skinned inner Body_00_SKIN + underwear.

uniform sampler2D albedo_tex : source_color, hint_default_white, filter_linear_mipmap, repeat_enable;
uniform vec4 albedo_color : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform vec3 shadow_tint = vec3(0.74, 0.70, 0.81);
uniform vec3 key_dir_world = vec3(0.417574, 0.615661, 0.668265);
uniform float key_energy : hint_range(0.0, 12.0) = 3.0;
uniform vec3 key_color = vec3(1.0, 0.98, 0.95);
uniform vec3 fill_dir_world = vec3(-0.519837, 0.422618, -0.742404);
uniform float fill_energy : hint_range(0.0, 6.0) = 0.70;
uniform vec3 fill_color = vec3(0.82, 0.88, 1.0);
uniform vec3 world_ambient_linear = vec3(0.115, 0.132, 0.165);
uniform float world_ambient_scale : hint_range(0.0, 2.0) = 0.92;

// Multi-mode cel shading (0=smooth/OFF, 1=2-tone, 2=3-tone, 3=4-tone)
uniform int cel_mode : hint_range(0, 3) = 1;
uniform float ramp_lo : hint_range(0.0, 1.0) = 0.42;
uniform float ramp_hi : hint_range(0.0, 1.0) = 0.49;

// Rim + Backlight
uniform bool rim_enabled = true;
uniform float rim_blend : hint_range(0.0, 0.99) = 0.35;
uniform float rim_lo : hint_range(0.0, 1.0) = 0.74;
uniform float rim_hi : hint_range(0.0, 1.0) = 0.90;
uniform float rim_strength : hint_range(0.0, 1.0) = 0.18;
uniform float backlight_scale : hint_range(0.0, 3.0) = 1.0;

// Screen-space halftone (0=OFF, 1=Dots, 2=Crosshatch, 3=Stripes)
uniform int halftone_mode : hint_range(0, 3) = 0;
uniform float halftone_pitch_px : hint_range(4.0, 24.0) = 9.0;
uniform float halftone_strength : hint_range(0.0, 1.0) = 0.72;
uniform vec3 halftone_tint = vec3(0.16, 0.09, 0.25);

// Surface DF Ink Lines
uniform bool df_ink_enabled = false;
uniform float df_ink_thresh : hint_range(0.05, 0.85) = 0.34;
uniform float df_ink_strength : hint_range(0.0, 1.0) = 0.85;
uniform vec3 df_ink_color = vec3(0.04, 0.03, 0.06);

// Semantic roles
uniform bool is_face_surface = false;
uniform bool is_hair_surface = false;
uniform bool is_eye_or_detail = false;
uniform bool use_alpha_scissor = false;
uniform float alpha_scissor : hint_range(0.0, 1.0) = 0.5;

// Face shading (0=Raw, 1=Ellipsoid, 2=Spherical, 3=Cylindrical)
uniform int face_normal_mode : hint_range(0, 3) = 1;
uniform vec3 face_pivot_local = vec3(0.0, 1.45, 0.0);
uniform vec3 face_ellipsoid_radii = vec3(0.085, 0.10, 0.07);
uniform float face_pivot_back_offset : hint_range(0.0, 1.0) = 0.32;
uniform float face_normal_blend : hint_range(0.0, 1.0) = 0.88;
uniform float face_light_pitch_flatten : hint_range(0.0, 1.0) = 0.45;
uniform float face_ramp_lo : hint_range(0.0, 1.0) = 0.32;
uniform float face_ramp_hi : hint_range(0.0, 1.0) = 0.50;
uniform float face_sss_strength : hint_range(0.0, 0.6) = 0.12;
uniform vec3 face_sss_color = vec3(0.95, 0.42, 0.30);

// Hair anisotropic gloss band
uniform bool hair_gloss_enabled = true;
uniform bool hair_gloss_toon_step = true;
uniform float hair_gloss_strength : hint_range(0.0, 1.5) = 0.58;
uniform float hair_gloss_shift : hint_range(-0.6, 0.6) = -0.10;
uniform float hair_gloss_exp : hint_range(8.0, 180.0) = 60.0;
uniform vec3 hair_center_local = vec3(0.0, 1.48, 0.0);

// Cutting Lab Interactive Uniforms
uniform bool tearable = false;
uniform vec3 skin_reveal_color = vec3(0.91, 0.62, 0.48); // retained for material compat
uniform bool has_custom_rest = false;
#define CARTOON_TEAR
#define CARTOON_WET
#include "res://cartoon_lab/cartoon_deform.gdshaderinc"

varying vec3 v_rest;
varying vec3 v_face_pivot_normal_view;
varying vec3 v_hair_strand_view;
varying float v_strain;

float cartoon_halftone_ink(vec2 pixel, float shade, int mode, float pitch) {
	vec2 p = pixel / max(pitch, 2.0);
	vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.70710678;
	vec2 stripe = abs(fract(q) - 0.5) * 2.0;
	float d = stripe.x;
	float limit = shade;
	if (mode == 2) {
		// Crosshatch
		d = min(stripe.x, stripe.y);
		limit = 1.0 - sqrt(max(1.0 - shade, 0.0));
	} else if (mode == 1) {
		// Circular dots
		vec2 xy = abs(fract(p) - 0.5);
		d = shade <= 0.5 ? length(xy) : -length(0.5 - xy);
		limit = shade <= 0.5 ? sqrt(max(shade / 3.14159265, 0.0)) : -sqrt(max((1.0 - shade) / 3.14159265, 0.0));
	}
	float aa = 0.5 / max(pitch, 2.0) * (mode == 1 ? 1.0 : 2.0);
	float ink = 1.0 - smoothstep(limit - aa, limit + aa, d);
	return shade <= 0.0 ? 0.0 : (shade >= 1.0 ? 1.0 : ink);
}

float cartoon_surface_df(vec2 uv, vec3 n_mesh) {
	vec2 ts = vec2(textureSize(albedo_tex, 0));
	vec2 px = vec2(1.0) / max(ts, vec2(16.0));
	vec3 c_r = texture(albedo_tex, uv + vec2(px.x, 0.0)).rgb;
	vec3 c_l = texture(albedo_tex, uv - vec2(px.x, 0.0)).rgb;
	vec3 c_u = texture(albedo_tex, uv + vec2(0.0, px.y)).rgb;
	vec3 c_d = texture(albedo_tex, uv - vec2(0.0, px.y)).rgb;
	float tex_edge = length(c_r - c_l) + length(c_u - c_d);
	float tex_df = 1.0 - clamp(tex_edge * 2.1, 0.0, 1.0);
	float crease_edge = length(fwidth(n_mesh)) * 0.85;
	float geo_df = 1.0 - clamp(crease_edge, 0.0, 1.0);
	return min(tex_df, geo_df);
}

// Stray broken warp threads spanning slightly across torn cloth edge
float eval_tear_yarn(float edge, float along, float offset, float merged) {
	if (edge > 0.0015 || edge < -0.0068) {
		return 0.0;
	}
	float warp = (along + offset * 0.28) * 155.0;
	float strand = floor(warp);
	float r = msd_hash(strand + 1.8);
	float thread = abs(fract(warp) - (0.25 + r * 0.49)) / 155.0;
	float rad = 0.00028 + 0.00042 * msd_hash(strand + 17.2);
	float span = 0.0015 + 0.0052 * msd_hash(strand + 7.0);
	float fiber = (1.0 - smoothstep(rad * 0.5, rad + 0.00025, thread))
		* smoothstep(-span - 0.0008, -span + 0.0006, edge);
	return fiber * (1.0 - merged);
}

void vertex() {
	vec3 rest_p = has_custom_rest ? CUSTOM0.xyz : VERTEX;
	v_rest = rest_p;
	v_strain = 0.0;

	if (has_custom_rest) {
		v_strain = cartoon_contact(rest_p, tearable, transpose(mat3(MODEL_MATRIX)), VERTEX);
	}
	vec3 pn_local = NORMAL;
	if (is_face_surface && face_normal_mode > 0) {
		vec3 fwd = vec3(0.0, 0.0, 1.0);
		vec3 rad = max(face_ellipsoid_radii, vec3(0.005));
		vec3 pivot = face_pivot_local - fwd * (rad.z * face_pivot_back_offset);
		vec3 d = VERTEX - pivot;
		if (face_normal_mode == 1) {
			vec3 r2 = rad * rad * vec3(1.15 * 1.15, 1.15 * 1.15, 1.35 * 1.35);
			pn_local = normalize(d / max(r2, vec3(0.00001)));
		} else if (face_normal_mode == 2) {
			pn_local = dot(d, d) > 1e-8 ? normalize(d) : fwd;
		} else {
			vec3 cd = vec3(d.x, d.y * 0.08, d.z);
			pn_local = dot(cd, cd) > 1e-8 ? normalize(cd) : fwd;
		}
	}
	v_face_pivot_normal_view = normalize((MODELVIEW_MATRIX * vec4(pn_local, 0.0)).xyz);

	// Hair strand direction (Head-ellipsoid unified)
	vec3 rel = VERTEX - hair_center_local;
	vec3 ell_n = rel / vec3(1.0, 1.15, 1.0);
	ell_n = dot(ell_n, ell_n) < 1e-8 ? NORMAL : normalize(ell_n);
	vec3 down = vec3(0.0, -1.0, 0.0);
	vec3 proj = down - dot(down, ell_n) * ell_n;
	if (dot(proj, proj) < 1e-4) {
		proj = cross(ell_n, vec3(1.0, 0.0, 0.0));
	}
	vec3 strand_l = dot(proj, proj) > 1e-4 ? normalize(proj) : vec3(0.0, -1.0, 0.0);
	v_hair_strand_view = normalize((MODELVIEW_MATRIX * vec4(strand_l, 0.0)).xyz);
}

void fragment() {
	if (use_alpha_scissor) {
		if ((texture(albedo_tex, UV) * albedo_color).a < alpha_scissor) {
			discard;
		}
	}
	// Real 3D garment cutout exposing bone-skinned inner Body_00_SKIN + underwear
	if (deform_damage_enabled && tearable && has_custom_rest && cut_count > 0) {
		vec4 td = eval_cloth_tear(v_rest);
		if (td.x < -0.0004) {
			float yarn = eval_tear_yarn(td.x, td.y, td.z, td.w);
			if (yarn < 0.35) {
				discard;
			}
		}
	}
	ALBEDO = vec3(1.0);
	ROUGHNESS = 1.0;
	METALLIC = 0.0;
	SPECULAR = 0.0;
}

void light() {
	if (LIGHT_IS_DIRECTIONAL) {
		vec3 key_view = normalize((VIEW_MATRIX * vec4(key_dir_world, 0.0)).xyz);
		if (dot(normalize(LIGHT), key_view) > 0.90) {
			vec3 n_mesh = normalize(NORMAL);
			bool use_face_pn = is_face_surface && face_normal_mode > 0 && face_normal_blend > 0.001;
			vec3 n_shade = use_face_pn
				? normalize(mix(n_mesh, normalize(v_face_pivot_normal_view), face_normal_blend))
				: n_mesh;
			vec3 v = normalize(VIEW);
			vec3 l_key = normalize(LIGHT);
			vec3 l_key_shade = l_key;
			if (use_face_pn && face_light_pitch_flatten > 0.001) {
				vec3 kd_flat = key_dir_world;
				kd_flat.y *= (1.0 - face_light_pitch_flatten);
				l_key_shade = normalize((VIEW_MATRIX * vec4(normalize(kd_flat), 0.0)).xyz);
			}
			vec3 l_fill = normalize((VIEW_MATRIX * vec4(fill_dir_world, 0.0)).xyz);

			float atten = is_face_surface ? 1.0 : mix(0.65, 1.0, ATTENUATION);
			vec3 e_key = (key_energy / 3.14159265) * key_color * max(dot(n_shade, l_key_shade), 0.0) * atten;
			vec3 e_fill = (fill_energy / 3.14159265) * fill_color * max(dot(n_shade, l_fill), 0.0);
			vec3 e_world = world_ambient_linear * world_ambient_scale;
			float bw = dot(e_key + e_fill + e_world, vec3(0.2126, 0.7152, 0.0722));

			float cel_fac;
			if (is_eye_or_detail) {
				cel_fac = 1.0;
			} else if (cel_mode == 0) {
				cel_fac = clamp(bw * 1.15, 0.0, 1.0);
			} else if (is_face_surface) {
				float fw = clamp(fwidth(bw) * 0.75, 0.0, 0.04);
				cel_fac = smoothstep(face_ramp_lo - fw, face_ramp_hi + fw, bw);
			} else {
				cel_fac = clamp((bw - ramp_lo) / max(ramp_hi - ramp_lo, 0.0001), 0.0, 1.0);
			}

			vec3 base_col = (texture(albedo_tex, UV) * albedo_color).rgb;
			if (v_strain > 0.01) {
				base_col = mix(base_col, base_col * vec3(1.12, 1.05, 1.02) + vec3(0.06), v_strain * 0.45);
			}

			// Evaluate wet spots on garment/hair/skin
			float wet_amt = has_custom_rest ? cartoon_wet(v_rest) : 0.0;
			if (wet_amt > 0.001) {
				base_col *= mix(1.0, 0.68, wet_amt);
			}

			vec3 sh_col = base_col * shadow_tint;
			vec3 cel_col;
			if (cel_mode == 2 && !is_eye_or_detail) {
				float deep_lo = (is_face_surface ? face_ramp_lo : ramp_lo) * 0.38;
				float deep_t = smoothstep(deep_lo - 0.02, deep_lo + 0.02, bw);
				vec3 sh_band = mix(sh_col * 0.72, sh_col, deep_t);
				cel_col = mix(sh_band, base_col, cel_fac);
			} else if (cel_mode == 3 && !is_eye_or_detail) {
				float deep_lo = (is_face_surface ? face_ramp_lo : ramp_lo) * 0.38;
				float deep_t = smoothstep(deep_lo - 0.02, deep_lo + 0.02, bw);
				float hi_pos = min(0.95, ramp_hi + 0.22);
				float hi_t = smoothstep(hi_pos - 0.025, hi_pos + 0.025, bw);
				vec3 sh_band = mix(sh_col * 0.68, sh_col, deep_t);
				vec3 lit_band = mix(mix(sh_col, base_col, 0.74), base_col * 1.06, hi_t);
				cel_col = mix(sh_band, lit_band, cel_fac);
			} else {
				cel_col = mix(sh_col, base_col, cel_fac);
			}

			if (is_face_surface && face_sss_strength > 0.001) {
				float sss_band = 4.0 * cel_fac * (1.0 - cel_fac);
				cel_col += base_col * face_sss_color * (sss_band * face_sss_strength);
			}

			// Screen-space halftone shading (1=Dots, 2=Crosshatch, 3=Stripes)
			if (halftone_mode > 0 && !is_eye_or_detail && halftone_strength > 0.001) {
				float shade = 1.0 - smoothstep(0.16, 0.68, bw);
				float cov = cartoon_halftone_ink(FRAGCOORD.xy, shade * 0.75, halftone_mode, halftone_pitch_px);
				cel_col = mix(cel_col, cel_col * halftone_tint, halftone_strength * cov);
			}

			// Torn cloth edge styling (folded lip darkening, ink seam, pale broken yarn)
			if (deform_damage_enabled && tearable && has_custom_rest && cut_count > 0) {
				vec4 td = eval_cloth_tear(v_rest);
				float edge = td.x;
				if (edge < 0.012) {
					float lip_fold = 1.0 - smoothstep(0.0, 0.009, max(edge, 0.0));
					float ink_seam = 1.0 - smoothstep(0.0, 0.0022, abs(edge - 0.0005));
					float yarn = eval_tear_yarn(edge, td.y, td.z, td.w);
					cel_col *= mix(1.0, 0.66, lip_fold * 0.85);
					cel_col = mix(cel_col, vec3(0.05, 0.04, 0.07), ink_seam * 0.90);
					vec3 yarn_col = mix(vec3(0.55, 0.52, 0.48), vec3(0.90, 0.87, 0.80), msd_hash(floor((td.y + td.z * 0.28) * 155.0) + 3.1));
					cel_col = mix(cel_col, yarn_col, clamp(yarn, 0.0, 1.0));
				}
			}

			// Rim + Backlight
			float facing_exp = rim_blend < 0.5 ? max(2.0 * rim_blend, 0.0001) : (0.5 / max(1.0 - rim_blend, 0.0001));
			float facing = 1.0 - pow(clamp(abs(dot(n_mesh, v)), 0.0, 1.0), facing_exp);
			float rim = clamp((facing - rim_lo) / max(rim_hi - rim_lo, 0.0001), 0.0, 1.0);
			vec3 rim_col = vec3(rim * rim_strength * backlight_scale) * mix(vec3(0.75, 0.91, 1.0), vec3(1.0), 0.45) * (rim_enabled ? 1.0 : 0.0);

			// Hair anisotropic gloss band (toon-stepped angel ring or smooth silk sheen)
			vec3 hair_spec = vec3(0.0);
			if (hair_gloss_enabled && is_hair_surface && hair_gloss_strength > 0.001) {
				vec3 h = normalize(v + l_key);
				vec3 t_dir = normalize(v_hair_strand_view);
				float jitter = (sin(UV.x * 130.0) * 0.5 + cos(UV.x * 210.0) * 0.5) * 0.04;
				vec3 t_shift = normalize(t_dir + n_mesh * (hair_gloss_shift + jitter));
				float tdoth = clamp(dot(t_shift, h), -1.0, 1.0);
				float sin_th = sqrt(max(1.0 - tdoth * tdoth, 0.0));
				float gloss = pow(sin_th, hair_gloss_exp);
				if (hair_gloss_toon_step) {
					gloss = smoothstep(0.28, 0.44, gloss);
				}
				float l_mask = smoothstep(-0.15, 0.35, dot(n_mesh, l_key));
				vec3 spec_tint = mix(vec3(1.0, 0.96, 0.92), base_col + vec3(0.35), 0.35);
				hair_spec = spec_tint * (gloss * hair_gloss_strength * l_mask * 0.52);
			}

			// Wet glossy toon highlight
			vec3 wet_spec = vec3(0.0);
			if (wet_amt > 0.01) {
				vec3 h = normalize(v + l_key);
				float spec_ndh = max(dot(n_mesh, h), 0.0);
				float wband = smoothstep(0.86, 0.92, spec_ndh);
				wet_spec = vec3(0.90, 0.96, 1.0) * (wband * wet_amt * 0.55);
			}

			vec3 final_col = cel_col + (is_eye_or_detail ? vec3(0.0) : (rim_col + hair_spec + wet_spec));

			// Surface DF Ink Lines (texture borders + normal creases)
			if (df_ink_enabled && !is_eye_or_detail && df_ink_strength > 0.001) {
				float df_val = cartoon_surface_df(UV, n_mesh);
				float aa = clamp(0.5 * fwidth(df_val), 0.002, 0.38);
				float role_w = is_face_surface ? 0.30 : 1.0;
				float df_cov = (1.0 - smoothstep(df_ink_thresh - aa, df_ink_thresh + aa, df_val)) * df_ink_strength * role_w;
				final_col = mix(final_col, df_ink_color, df_cov);
			}

			DIFFUSE_LIGHT += final_col;
		}
	}
}
