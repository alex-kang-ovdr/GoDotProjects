shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shaders:
//   - Data/common_effects/fancy_beam_light.shader
//   - Data/common_effects/basic_beam.shader
//   - Data/common_effects/base_beam.shader
// Verified via morluto/rea against Cosmoteer.Simulation.MediaEffects.BeamEffect & Halfling.Graphics.BuiltinShaderConstantIDs.

uniform vec4 beam_color : source_color = vec4(1.0, 0.22, 0.36, 1.0);
uniform vec4 core_color : source_color = vec4(1.0, 0.92, 0.96, 1.0);
uniform float intensity : hint_range(0.0, 3.0) = 1.15;
uniform float lit_reflective_strength : hint_range(0.0, 2.0) = 0.85;
uniform float lit_additive_strength : hint_range(0.0, 2.0) = 0.55;
uniform float unlit_additive_strength : hint_range(0.0, 2.0) = 0.65;
uniform float beam_begin_u : hint_range(0.01, 0.35) = 0.10;
uniform float beam_end_u : hint_range(0.65, 0.99) = 0.90;
uniform float pulse_speed : hint_range(0.0, 40.0) = 16.0;

void fragment() {
	// Capsule segment closest-point distance along UV.x in [beam_begin_u, beam_end_u]
	vec2 p = vec2(UV.x, (UV.y - 0.5) * 2.0);
	float seg_x = clamp(UV.x, beam_begin_u, beam_end_u);
	vec2 d = vec2((UV.x - seg_x) * 3.5, p.y);
	float dist = length(d);

	// Longitudinal endcap falloff matching fancy_beam_light.shader beamBeginU / beamEndU
	float cap_start = smoothstep(0.0, beam_begin_u, UV.x);
	float cap_end = smoothstep(1.0, beam_end_u, UV.x);
	float cap = cap_start * cap_end;

	float wave = 0.88 + 0.12 * sin(UV.x * 26.0 - TIME * pulse_speed);
	float halo = exp(-dist * dist * 3.6) * wave;
	float core = exp(-dist * dist * 16.0);
	float c_a = clamp((halo * 0.78 + core * 0.55) * cap, 0.0, 1.0);

	// Blend lit reflective + lit additive + unlit squared falloff from fancy_beam_light.shader
	vec3 col = mix(beam_color.rgb, core_color.rgb, clamp(core * 1.15, 0.0, 1.0));
	vec3 lit_col = (lit_reflective_strength * col + lit_additive_strength * beam_color.rgb) * c_a;
	vec3 unlit_col = unlit_additive_strength * col * (c_a * c_a);
	float t = clamp(halo * 1.1, 0.0, 1.0);
	vec3 final_col = (t * lit_col + (1.0 - t) * unlit_col) * intensity;
	float out_a = clamp(c_a * intensity * 0.82, 0.0, 1.0);
	if (out_a <= 0.002) {
		discard;
	}
	COLOR = vec4(final_col, out_a);
}
