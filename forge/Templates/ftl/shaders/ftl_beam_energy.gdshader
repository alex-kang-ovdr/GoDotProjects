shader_type canvas_item;

// Authentic FTL 1.6 GL_DrawLaser (0x5b93c0) + BeamWeapon::OnRender (0x437b50) GPU Beam Shader:
// Linear spine-to-edge alpha falloff (y=0 -> 1.0, y=+-width/2 -> 0.0) + hot white core + traveling plasma pulse.

uniform vec4 beam_color : source_color = vec4(1.0, 0.24, 0.14, 1.0);
uniform float intensity : hint_range(0.0, 2.0) = 1.0;
uniform float time_sec = 0.0;

void fragment() {
	// UV.y in [0, 1] across beam thickness; spine at 0.5
	float d = abs(UV.y - 0.5) * 2.0; // 0 at center spine, 1 at outer edge
	// Exact GL_DrawLaser (0x5b93c0) linear falloff from spine (1.0) to edge (0.0)
	float outer_grad = clamp(1.0 - d, 0.0, 1.0);
	float core_grad = pow(clamp(1.0 - d * 1.85, 0.0, 1.0), 1.6);
	float travel = 0.90 + 0.10 * sin(UV.x * 38.0 - time_sec * 42.0);
	float flicker = 0.94 + 0.06 * sin(time_sec * 65.0);

	vec3 rgb = mix(beam_color.rgb * 1.15, vec3(1.0, 0.98, 0.94), core_grad * 0.92);
	float alpha = (outer_grad * 0.88 + core_grad * 0.45) * travel * flicker * intensity;
	COLOR = vec4(rgb, clamp(alpha, 0.0, 1.0));
}
