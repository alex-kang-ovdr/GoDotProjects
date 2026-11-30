shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shaders:
//   - Data/statuses/heat/heat.shader (TEX_SCALE1=0.3, TEX_SCALE2=0.4, scrollMul=0.2)
//   - Data/statuses/heat/heat_simple.shader
//   - Data/statuses/scorched/particles/scorched.shader
//   - Data/statuses/fire_foam/particles/fire_foam.shader
//   - Data/ships/terran/radiator/particles/radiator_heat_distortion.shader
// Verified via morluto/rea against Cosmoteer.Ships.Statuses.ShipStatusManager & StatusDiffuser.

uniform vec4 hot_color : source_color = vec4(1.0, 0.86, 0.32, 1.0);
uniform vec4 cold_color : source_color = vec4(1.0, 0.22, 0.02, 1.0);
uniform vec4 foam_color : source_color = vec4(0.62, 0.96, 1.0, 1.0);
uniform float intensity : hint_range(0.0, 1.5) = 0.8;
uniform float status_mode : hint_range(0.0, 2.0) = 0.0; // 0 = Thermal Heat/Radiator, 1 = Scorched Ember, 2 = Fire Foam
uniform float seed_offset = 0.0;

float hash21(vec2 p) {
	p = fract(p * vec2(127.1, 311.7));
	p += dot(p, p + 34.23);
	return fract(p.x * p.y);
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

void fragment() {
	vec2 c = (UV - vec2(0.5)) * 2.0;
	float r = length(c);
	float mask = smoothstep(1.0, 0.25, r);
	float clamped_double = clamp(intensity * 2.0, 0.0, 1.0);

	if (status_mode > 1.5) {
		// Fire-extinguisher foam (statuses/fire_foam/particles/fire_foam.shader)
		vec2 p = UV * 5.2 + vec2(seed_offset, -TIME * 0.35);
		float n1 = vnoise(p);
		float n2 = vnoise(p * 1.9 + vec2(n1 * 0.7, TIME * 0.25));
		float bubbles = smoothstep(0.32, 0.78, n1 * 0.55 + n2 * 0.45) * mask;
		vec3 col = mix(foam_color.rgb * 0.75, vec3(0.95, 1.0, 1.0), bubbles);
		COLOR = vec4(col, clamp(bubbles * 0.82 * clamped_double, 0.0, 1.0));
	} else if (status_mode > 0.5) {
		// Scorched hull ember glow (statuses/scorched/particles/scorched.shader)
		float n1 = vnoise(UV * 6.5 + vec2(seed_offset));
		float n2 = vnoise(UV * 13.0 - vec2(0.0, TIME * 0.45));
		float ember = pow(clamp(n1 * n2 * 2.2, 0.0, 1.0), 1.6) * mask;
		vec3 col = mix(vec3(0.55, 0.08, 0.02), hot_color.rgb, ember);
		COLOR = vec4(col * clamped_double, clamp(ember * 0.85 * clamped_double, 0.0, 1.0));
	} else {
		// Thermal Heat / Overclock / Radiator shimmer (statuses/heat/heat.shader)
		float scroll = 0.2 * TIME;
		vec2 uv1 = vec2(UV.x * 3.0 + seed_offset, UV.y * 3.0 + scroll * 3.5);
		float noise1 = 1.0 - vnoise(uv1);
		vec2 uv2 = vec2(UV.x * 4.0 + seed_offset * 1.7, UV.y * 4.0 - scroll * 3.5 + noise1 * 0.3);
		float noise2 = 1.0 - vnoise(uv2);
		float base_noise = noise1 * noise2;
		float heat_val = clamp(base_noise * 1.65 * intensity + (1.0 - r) * 0.35 * intensity, 0.0, 1.0);
		vec3 col = mix(cold_color.rgb, hot_color.rgb, pow(heat_val, 1.25));
		float alpha = clamp(heat_val * mask * clamped_double * 0.78, 0.0, 1.0);
		COLOR = vec4(col * alpha, alpha);
	}
}
