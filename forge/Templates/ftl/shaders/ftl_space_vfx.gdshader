shader_type canvas_item;

// Authentic FTL 1.6 SpaceManager (0x41a000 Pulsar EMP Shockwave, 0x41e1e0 Ion Storm Lightning,
// Solar Flare Radial Heatwave) & ExplosionAnimation FTL Jump Hyperspace Warp Overlay Shader.

uniform float time_sec = 0.0;
uniform float pulsar_wave : hint_range(0.0, 1.0) = 0.0;
uniform vec2 pulsar_center_uv = vec2(0.54, 0.22);
uniform float solar_flare : hint_range(0.0, 1.0) = 0.0;
uniform vec2 solar_center_uv = vec2(0.14, 0.18);
uniform float storm_lightning : hint_range(0.0, 1.0) = 0.0;
uniform float jump_warp : hint_range(0.0, 1.0) = 0.0;

void fragment() {
	vec3 rgb = vec3(0.0);
	float alpha = 0.0;
	vec2 aspect = vec2(1.777, 1.0);

	// 1. Pulsar expanding circular EMP shockwave ring (0x41a000: scale = progress, alpha = 1.0 - progress!)
	if (pulsar_wave > 0.002 && pulsar_wave < 0.998) {
		float d = length((UV - pulsar_center_uv) * aspect);
		float ring_r = pulsar_wave * 1.85;
		float ring_w = mix(0.032, 0.075, pulsar_wave);
		float ring = exp(-pow((d - ring_r) / ring_w, 2.0));
		float trail = exp(-pow((d - max(0.0, ring_r - 0.06)) / (ring_w * 1.8), 2.0)) * 0.45;
		float fade = 1.0 - pulsar_wave;
		float p_a = (ring + trail) * fade * 0.82;
		vec3 p_col = mix(vec3(0.45, 0.88, 1.0), vec3(0.88, 0.72, 1.0), 0.35 + 0.25 * sin(d * 40.0 - time_sec * 18.0));
		rgb += p_col * p_a;
		alpha = max(alpha, p_a);
	}

	// 2. Solar Flare radial orange-gold heatwave pulse + thermal shimmer ripples
	if (solar_flare > 0.002) {
		float ds = length((UV - solar_center_uv) * aspect);
		float heat_wave = sin(ds * 32.0 - time_sec * 20.0) * 0.08 + 0.92;
		float radial = exp(-ds * 1.45) * 0.72 + 0.28;
		float sf_a = solar_flare * radial * heat_wave * 0.56;
		vec3 sf_col = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.88, 0.48), clamp(1.0 - ds * 0.9, 0.0, 1.0));
		rgb += sf_col * sf_a;
		alpha = max(alpha, sf_a);
	}

	// 3. Ion Storm electric lightning sky flash (0x41e1e0: 0.25s peak flash!)
	if (storm_lightning > 0.002) {
		float grad = 0.65 + 0.35 * (1.0 - UV.y);
		float l_a = storm_lightning * grad * 0.48;
		rgb += vec3(0.62, 0.88, 1.0) * l_a;
		alpha = max(alpha, l_a);
	}

	// 4. FTL Jump hyperspace radial star-streak + whiteout flash (0x493f70)
	if (jump_warp > 0.002) {
		vec2 dir = (UV - vec2(0.45, 0.50)) * aspect;
		float ang = atan(dir.y, dir.x);
		float rad = length(dir);
		float rays = pow(abs(sin(ang * 24.0 + time_sec * 8.0) * cos(ang * 13.0 - time_sec * 5.0)), 4.0);
		float streak = rays * smoothstep(0.05, 0.95, rad) * sin(jump_warp * 3.14159265);
		float flash = pow(sin(jump_warp * 3.14159265), 1.6) * 0.78;
		vec3 j_col = mix(vec3(0.55, 0.92, 1.0), vec3(1.0, 1.0, 1.0), flash);
		float j_a = clamp(flash + streak * 0.55, 0.0, 0.92);
		rgb += j_col * j_a;
		alpha = max(alpha, j_a);
	}

	COLOR = vec4(clamp(rgb / max(0.001, alpha), 0.0, 1.0), clamp(alpha, 0.0, 0.92));
}
