shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shaders:
//   - Data/ships/terran/heat_exchanger/particles/heat_absorb.shader
//   - Data/ships/terran/radiator/radiator_line.shader
//   - Data/statuses/scorched/particles/scorched_simple.shader
//   - Data/statuses/fire/particles/fire_smoke.shader
// Verified via morluto/rea against Cosmoteer.Simulation.MediaEffects.ParticleEffect & PartQuadEffect.

uniform vec4 absorb_color : source_color = vec4(0.50, 0.95, 1.0, 1.0);
uniform vec4 core_color : source_color = vec4(1.0, 0.62, 0.24, 1.0);
uniform float intensity : hint_range(0.0, 2.5) = 1.15;
uniform float wave_speed : hint_range(0.0, 45.0) = 30.0;
uniform float mode : hint_range(0.0, 2.0) = 0.0; // 0 = heat_absorb ribbon, 1 = ion prism refraction, 2 = scorched ember glow

void fragment() {
	if (mode > 0.5 && mode < 1.5) {
		// Ion Beam Prism refractive crystal harmonic field
		vec2 p = (UV - vec2(0.5)) * 2.0;
		float r = length(p);
		float ang = atan(p.y, p.x);
		float facets = 0.55 + 0.45 * cos(ang * 6.0 - TIME * 4.5);
		float ring = exp(-pow((r - 0.52) * 5.2, 2.0)) * facets;
		float core = exp(-r * r * 6.5) * (0.85 + 0.15 * sin(TIME * 14.0));
		float rays = exp(-r * r * 1.9) * pow(max(0.0, cos(ang * 3.0 + TIME * 2.4)), 4.0) * 0.55;
		float a = clamp((core + ring * 0.85 + rays) * intensity * smoothstep(1.0, 0.72, r), 0.0, 1.0);
		vec3 col = mix(core_color.rgb, absorb_color.rgb, clamp(core * 0.75 + ring * 0.4, 0.0, 1.0));
		COLOR = vec4(col * a * 1.3, a);
	} else {
		// Exact heat_absorb.shader sine-wave perpendicular thermal/energy stream
		float speed = TIME * wave_speed;
		float sine_wave = sin((UV.x * 6.2831853 * 1.25) + speed);
		float end_fade = clamp(1.0 - max(UV.x * 1.25 - 1.0, 0.0) * 4.0, 0.0, 1.0);
		float start_fade = clamp(1.0 - min(UV.x - 0.1, 0.0) * -10.0, 0.0, 1.0);
		float vert_grad = clamp(1.0 - abs(((UV.y * 2.0) - 1.0) + 0.30 * sine_wave), 0.0, 1.0);
		float ridge = pow(vert_grad, 1.65);
		float a = clamp(ridge * end_fade * start_fade * intensity, 0.0, 1.0);
		vec3 col = mix(absorb_color.rgb, core_color.rgb, clamp(ridge * 0.85 + (mode > 1.5 ? 0.35 : 0.0), 0.0, 1.0));
		if (a <= 0.002) {
			discard;
		}
		COLOR = vec4(col * a * 1.25, a);
	}
}
