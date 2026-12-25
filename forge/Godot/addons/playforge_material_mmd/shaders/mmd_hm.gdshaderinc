// HM highlight adapted from Weytant. See README_by_Weytant.txt.
// Fragment derivatives follow the deformed mesh, including mirrored UVs.
uniform sampler2D hair_hm_map : hint_default_black, filter_linear, repeat_enable;
varying vec3 v_hm_spec;

vec3 mmd_hm_spec(vec2 uv, vec3 pos, vec3 n, vec3 eye, vec3 tangent_fallback,
		vec3 axis_x, mat4 view_mat, mat4 inv_view) {
	float g = texture(hair_hm_map, uv).g;
	vec3 light_view = normalize((view_mat * vec4(normalize(key_dir_world), 0.0)).xyz);
	vec3 view_dir = normalize(eye);
	vec3 half_dir = normalize(light_view + view_dir);
	float highlight_dot = dot(n, half_dir);
	float growth = clamp((g - 0.1765) / 0.302, 0.0, 1.0);
	float size = 0.40 * mix(1.0, growth, 0.5);
	float hi_soft = 0.1401;
	float hi_x = clamp((highlight_dot - (1.0 - size - hi_soft)) / (2.0 * hi_soft), 0.0, 1.0);
	float hi_shape = hi_x * hi_x * (3.0 - 2.0 * hi_x);

	vec3 view_world = normalize((inv_view * vec4(view_dir, 0.0)).xyz);
	// Restrict the correction to the mid shot; preserve close and far masks.
	float mid = smoothstep(1.0, 1.45, -pos.z) * (1.0 - smoothstep(2.0, 3.0, -pos.z));
	float side = abs(dot(view_world, normalize(axis_x)));
	float light_weight = 0.4 * (1.0 - mid * smoothstep(0.23, 0.47, side));
	vec3 shifted_world = mix(view_world, normalize(key_dir_world), light_weight);
	vec3 shifted_view = (view_mat * vec4(shifted_world, 0.0)).xyz;
	vec3 dx = dFdx(pos);
	vec3 dy = dFdy(pos);
	vec2 u = dFdx(uv);
	vec2 v = dFdy(uv);
	float hand = sign(u.x*v.y-u.y*v.x);
	vec3 t = (dx*v.y-dy*u.y)*hand;
	t -= n*dot(t,n);
	t = dot(t,t)>1e-16 ? normalize(t) : tangent_fallback * inversesqrt(max(dot(tangent_fallback, tangent_fallback), 1e-12));
	vec3 b = cross(n,t);
	b *= dot(b,(dy*u.x-dx*v.x)*hand)<0.0 ? -1.0 : 1.0;
	vec2 uv_shift = vec2(dot(shifted_view,t),dot(shifted_view,b))*((0.002 + (hair_gloss_shift + 0.10)*0.004) * (1.0 - 0.5 * mid));

	float shifted_r = texture(hair_hm_map, uv + uv_shift).r;
	float highlight_mask = mix(shifted_r, clamp(shifted_r * 20.0, 0.0, 1.0), 0.5);
	// Match the UE filter in view-space metres. Filter coverage after the R remap.
	vec2 shifted = uv + uv_shift;
	vec2 sx = dFdx(shifted);
	vec2 sy = dFdy(shifted);
	float fade = smoothstep(1.0, 1.45, -pos.z);
	if (fade > 0.0001) {
		sx *= min(1.0, 0.010/max(length(sx), 1e-7));
		sy *= min(1.0, 0.010/max(length(sy), 1e-7));
		float spacing = mix(0.16, 0.43, smoothstep(2.0, 3.0, -pos.z));
		float total = 0.0;
		for (int i=0; i<4; ++i) {
			for (int j=0; j<4; ++j) {
				vec2 p = shifted + (float(i)-1.5)*sx*spacing + (float(j)-1.5)*sy*spacing;
				float r = textureLod(hair_hm_map,p,0.0).r;
				total += mix(r,clamp(r*20.0,0.0,1.0),0.5);
			}
		}
		highlight_mask = mix(highlight_mask,total/16.0,fade);
	}

	// Suppress flashes from grazing facets without blurring the band.
	hi_shape *= mix(1.0, smoothstep(0.2, 0.6, abs(dot(n, view_dir))), mid);
	return vec3(0.8437, 0.9103, 1.0) * (hi_shape * highlight_mask * (0.48 * hair_gloss_strength / 0.65));
}
