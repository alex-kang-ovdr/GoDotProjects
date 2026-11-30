shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shaders:
//   - Data/common_effects/fancy_light.shader
//   - Data/common_effects/particles/particle_light_emissive.shader
//   - Data/common_effects/particles/particle_dissolve.shader
// Verified via morluto/rea against Cosmoteer.Simulation.MediaEffects.ParticleEffect & Halfling.Graphics.BuiltinShaderConstantIDs.

uniform vec4 core_color : source_color = vec4(1.0, 0.96, 0.82, 1.0);
uniform vec4 flash_color : source_color = vec4(1.0, 0.52, 0.14, 1.0);
uniform float flash_progress : hint_range(0.0, 1.0) = 0.25;
uniform float intensity : hint_range(0.0, 2.5) = 1.25;
uniform float directional_cone : hint_range(0.0, 1.0) = 0.8;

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
	// UV.x = 0 at barrel muzzle tip, UV.x = 1 forward along firing direction (+X); UV.y = 0.5 center
	float x = UV.x;
	float y = (UV.y - 0.5) * 2.0;

	// Directional muzzle blast cone + radial emissive fancy_light bloom
	float cone_w = mix(0.24, 0.88, pow(clamp(x, 0.0, 1.0), 0.72));
	float ny = abs(y) / max(0.08, cone_w);
	float n = vnoise(vec2(x * 9.0 - TIME * 18.0, y * 6.0));
	float cone = exp(-ny * ny * 3.8) * smoothstep(0.0, 0.08, x) * smoothstep(1.0, 0.22, x) * (0.72 + 0.42 * n);

	// Hot circular muzzle flash core right at barrel lip (x ~ 0.16)
	vec2 c = vec2((x - 0.18) * 2.4, y * 1.45);
	float r = length(c);
	float core_bloom = exp(-r * r * 5.2);
	float radial_rays = exp(-r * r * 1.8) * (0.65 + 0.35 * cos(atan(c.y, c.x) * 6.0 + TIME * 8.0));

	// Dissolve fade over flash_progress (particle_dissolve.shader)
	float dissolve = smoothstep(flash_progress * 0.92, flash_progress * 0.92 + 0.22, n * 0.65 + (1.0 - r * 0.45));
	float env = (1.0 - flash_progress) * (1.0 - flash_progress * 0.45);

	float shape = (cone * directional_cone + radial_rays * 0.55) * dissolve + core_bloom * 0.95;
	vec3 col = mix(flash_color.rgb, core_color.rgb, clamp(core_bloom * 1.1 + cone * 0.45, 0.0, 1.0));
	float alpha = clamp(shape * env * intensity, 0.0, 1.0);
	COLOR = vec4(col * alpha * 1.25, alpha);
}
