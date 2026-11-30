shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shader:
//   - Data/shots/mine/particles/mine_armed.shader (toPolarCoordinates, _circleSegments, _thickness)
// Verified via morluto/rea against Cosmoteer.Simulation.MediaEffects.PartQuadEffect & Halfling.Graphics.BuiltinShaderConstantIDs.

uniform vec4 ring_color : source_color = vec4(1.0, 0.24, 0.16, 1.0);
uniform vec4 pulse_color : source_color = vec4(1.0, 0.76, 0.34, 1.0);
uniform float circle_segments : hint_range(4.0, 32.0) = 16.0;
uniform float thickness : hint_range(1.0, 16.0) = 6.5;
uniform float armed_state : hint_range(0.0, 1.0) = 1.0;

void fragment() {
	vec2 c = (UV - vec2(0.5)) * 2.0;
	float dist = length(c);
	if (dist > 1.0) {
		discard;
	}
	float angle = atan(c.y, c.x) / 6.2831853 + 0.5;
	// Polar segmented perimeter ring matching mine_armed.shader
	float seg_u = fract(angle * circle_segments + TIME * 0.35);
	float dash = smoothstep(0.12, 0.22, seg_u) * smoothstep(0.88, 0.78, seg_u);
	float ring_band = exp(-pow((dist - 0.88) * thickness * 2.6, 2.0)) * dash;

	// Rotating proximity radar sweep + pulsing inner trigger warning
	float ping_r = fract(TIME * 0.85);
	float ping = exp(-pow((dist - ping_r) * 14.0, 2.0)) * (1.0 - ping_r) * 0.55;
	float core_pulse = exp(-dist * dist * 16.0) * (0.45 + 0.55 * abs(sin(TIME * 5.2)));

	vec3 col = mix(ring_color.rgb, pulse_color.rgb, clamp(core_pulse + ping * 0.65, 0.0, 1.0));
	float alpha = clamp((ring_band * 0.92 + ping + core_pulse * 0.75) * armed_state, 0.0, 1.0);
	COLOR = vec4(col * alpha, alpha);
}
