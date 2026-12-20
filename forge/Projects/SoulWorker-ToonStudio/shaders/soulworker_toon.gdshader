shader_type spatial;
render_mode cull_disabled, depth_draw_opaque, ambient_light_disabled;

// 1:1 port of SoulWorker SWCellShading.ShaderLib + Shaders_FIC/Toon.ShaderLib + WrappedDiffuseLightingHelper.inc
// shading_mode:
//   0 = SWCellShading Half-Vector (PC Toon)
//   1 = WrappedDiffuse Mobile (Shaders_FIC)
//   2 = Vision vModelViewer Neutral (DX11 parity baseline)

uniform sampler2D albedo_tex : source_color, hint_default_white;
uniform sampler2D toon_lut_tex : hint_default_white;
uniform sampler2D shadow_mask_tex : hint_default_white;
uniform sampler2D glow_mask_tex : hint_default_black;
uniform sampler2D glow_effect_tex : hint_default_white;

uniform int shading_mode : hint_range(0, 2) = 0;
uniform vec4 base_tint : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform vec4 body_color : source_color = vec4(0.992, 0.949, 0.925, 1.0);
uniform bool use_body_tint = false;
uniform float diffuse_hue : hint_range(0.5, 2.0) = 1.2;

uniform vec4 shadow_color : source_color = vec4(0.32, 0.22, 0.36, 0.55);
uniform float shadow_threshold : hint_range(0.0, 1.0) = 0.45;
uniform float toon_smoothness : hint_range(0.01, 0.5) = 0.06;
uniform float wrap_bias : hint_range(0.0, 1.0) = 0.5;
uniform bool use_wrapped_diffuse = true;
uniform bool use_toon_lut = true;
uniform bool use_hair_specular = false;

uniform vec4 light_grid_color : source_color = vec4(0.96, 0.95, 0.98, 1.0);
uniform float vision_gamma : hint_range(0.4, 2.2) = 0.85;
uniform float ambient_floor : hint_range(0.0, 1.0) = 0.28;

uniform vec4 rim_color : source_color = vec4(0.85, 0.93, 1.0, 1.0);
uniform float rim_power : hint_range(0.5, 8.0) = 3.2;
uniform float rim_intensity : hint_range(0.0, 2.0) = 0.38;

uniform vec4 specular_color : source_color = vec4(1.0, 0.98, 0.96, 1.0);
uniform float specular_intensity : hint_range(0.0, 2.0) = 0.32;
uniform float specular_gloss : hint_range(4.0, 128.0) = 36.0;

uniform vec4 glow_color : source_color = vec4(0.25, 0.65, 1.0, 1.0);
uniform float glow_power : hint_range(0.0, 16.0) = 0.0;
uniform vec2 soul_flow_speed = vec2(0.08, 0.22);
uniform bool use_weapon_glow = false;

uniform vec4 attacked_color : source_color = vec4(1.0, 0.35, 0.28, 1.0);
uniform float attacked_flash : hint_range(0.0, 1.0) = 0.0;

void fragment() {
	vec4 tex_col = texture(albedo_tex, UV);
	vec3 col = tex_col.rgb * base_tint.rgb;
	if (use_body_tint) {
		col = mix(col, col * body_color.rgb, 0.65);
	}
	// Exact Toon.ShaderLib DiffuseHue saturation boost (NEVER multiplies brightness!)
	if (shading_mode != 2) {
		float grey = dot(col, vec3(0.26, 0.59, 0.11));
		col = mix(vec3(grey), col, diffuse_hue);
	}
	// Clamp cleanly so skin/face albedo never blows out to clipped white
	ALBEDO = clamp(col, vec3(0.0), vec3(1.0));

	// SoulWorker CellShadingWeapon dual-sample flowing soul emission
	vec3 emissive = vec3(0.0);
	if (use_weapon_glow && glow_power > 0.001) {
		vec2 flow_uv = UV + soul_flow_speed * TIME;
		vec3 mask_val = texture(glow_mask_tex, UV).rgb;
		float fallback_mask = max(max(mask_val.r, mask_val.g), mask_val.b);
		if (fallback_mask < 0.001) {
			fallback_mask = 0.72;
		}
		vec3 f1 = texture(glow_effect_tex, flow_uv).rgb;
		vec3 f2 = texture(glow_effect_tex, flow_uv * 4.0).rgb;
		float pulse = 0.65 + 0.35 * sin(TIME * 3.8 + UV.y * 8.0);
		emissive += glow_color.rgb * glow_power * 0.11 * fallback_mask * mix(vec3(pulse), f1 * f2 + vec3(0.28 * pulse), 0.72);
	}
	if (attacked_flash > 0.001) {
		emissive += attacked_color.rgb * attacked_flash * 1.15;
	}
	if (shading_mode == 2) {
		// Apply Vision ambient floor once in fragment() so multi-light (light0 + light1) never double-adds ambient.
		vec3 lgrid_amb = pow(max(light_grid_color.rgb, vec3(0.05)), vec3(0.6));
		vec3 amb = ALBEDO * ambient_floor * lgrid_amb;
		emissive += abs(vision_gamma - 1.0) > 0.005 ? pow(clamp(amb, vec3(0.0), vec3(1.2)), vec3(vision_gamma)) : amb;
	}
	EMISSION = emissive;
}

void light() {
	vec3 n = normalize(NORMAL);
	vec3 l = normalize(LIGHT);
	vec3 v = normalize(VIEW);
	float ndotl = dot(n, l);
	// getFinal_LGRID(): diffuse * pow(lightGrid, 0.6)
	vec3 lgrid = pow(max(light_grid_color.rgb, vec3(0.05)), vec3(0.6));

	if (shading_mode == 2) {
		// Vision vModelViewer DX11 Neutral parity (pure Lambert per light; ambient floor added once in fragment())
		float lambert = max(ndotl, 0.0);
		vec3 lit = ALBEDO * lambert * lgrid;
		if (abs(vision_gamma - 1.0) > 0.005) {
			lit = pow(clamp(lit, vec3(0.0), vec3(1.2)), vec3(vision_gamma));
		}
		DIFFUSE_LIGHT += lit * LIGHT_COLOR * ATTENUATION;
		if (specular_intensity > 0.001) {
			vec3 h = normalize(l + v);
			float spec = pow(max(dot(n, h), 0.0), specular_gloss) * lambert;
			SPECULAR_LIGHT += specular_color.rgb * spec * specular_intensity * 0.35 * LIGHT_COLOR * ATTENUATION;
		}
	} else {
		float mask_bias = texture(shadow_mask_tex, UV).r;
		float toon_mask = 0.5;
		if (shading_mode == 0) {
			// SWCellShading.ShaderLib Half-Vector + ndotl terminator + ToonTexture.dds
			vec3 h_vec = normalize(l + v);
			float half_term = clamp(dot(h_vec, n) * 0.5 + 0.5, 0.0, 1.0);
			float lambert_half = clamp(ndotl * 0.5 + 0.5, 0.0, 1.0);
			float shaded_u = clamp(mix(lambert_half, half_term, 0.25) * mix(0.88, 1.0, mask_bias), 0.0, 1.0);
			toon_mask = smoothstep(shadow_threshold - toon_smoothness, shadow_threshold + toon_smoothness, shaded_u);
			if (use_toon_lut) {
				float lut_val = clamp(texture(toon_lut_tex, vec2(shaded_u, 0.5)).r, 0.0, 1.0);
				float lut_pow = clamp(pow(lut_val, 5.0), 0.0, 1.0);
				toon_mask = mix(toon_mask, lut_pow, 0.45);
			}
		} else {
			// WrappedDiffuseLightingHelper.inc: saturate((dot(N, L) + w) / (1 + w)^2)
			float denom = (1.0 + wrap_bias) * (1.0 + wrap_bias);
			float term = clamp((ndotl + wrap_bias) / denom, 0.0, 1.0) * mix(0.88, 1.0, mask_bias);
			toon_mask = smoothstep(shadow_threshold - toon_smoothness, shadow_threshold + toon_smoothness, term);
			if (use_toon_lut) {
				float lut_val = texture(toon_lut_tex, vec2(term, 0.5)).r;
				toon_mask = mix(toon_mask, lut_val, 0.55);
			}
		}

		// Toon.ShaderLib ShadeColor = Diffuse * ShadowColor.rgb; lerp(ShadeColor, Diffuse, pow(ToonMask, ShadowColor.a))
		vec3 shade_col = ALBEDO * clamp(shadow_color.rgb, vec3(0.18), vec3(1.0));
		float blend_k = pow(clamp(toon_mask, 0.0, 1.0), clamp(shadow_color.a + 0.15, 0.2, 1.4));
		vec3 band_col = mix(shade_col, ALBEDO, blend_k) * lgrid;
		DIFFUSE_LIGHT += clamp(band_col, vec3(0.0), vec3(1.05)) * LIGHT_COLOR * ATTENUATION;

		// HairToon specular (HLSL: pow(min(spec, 1 - dot(V, N)), 1.3) / 3)
		if (use_hair_specular && specular_intensity > 0.001) {
			float grazing = clamp(1.0 - max(dot(v, n), 0.0), 0.0, 1.0);
			float hspec = pow(min(specular_intensity * 0.65, grazing), 1.3) / 3.0;
			SPECULAR_LIGHT += specular_color.rgb * hspec * (0.4 + 0.6 * blend_k) * LIGHT_COLOR * ATTENUATION;
		} else if (specular_intensity > 0.001) {
			vec3 h = normalize(l + v);
			float ndoth = max(dot(n, h), 0.0);
			float spec_raw = pow(ndoth, specular_gloss);
			float spec_band = smoothstep(0.35, 0.45, spec_raw) * blend_k;
			SPECULAR_LIGHT += specular_color.rgb * spec_band * specular_intensity * 0.65 * LIGHT_COLOR * ATTENUATION;
		}

		// Controlled Fresnel rim highlight (capped to avoid white blowout)
		if (rim_intensity > 0.001) {
			float fresnel = pow(clamp(1.0 - max(dot(n, v), 0.0), 0.0, 1.0), rim_power);
			float rim_mask = smoothstep(0.48, 0.72, fresnel) * (0.25 + 0.75 * blend_k);
			DIFFUSE_LIGHT += rim_color.rgb * rim_mask * min(rim_intensity, 0.9) * 0.45 * LIGHT_COLOR * ATTENUATION;
		}
	}
}
