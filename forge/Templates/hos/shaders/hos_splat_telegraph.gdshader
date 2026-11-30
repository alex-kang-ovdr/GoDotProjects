shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;

// HoS M5 Splat / AoE Telegraph Shader (GL Compatibility / WebGL2 safe)
// Radial fill-progress ring + crisp halo border + animated strobe ticks.

uniform vec4 border_color : source_color = vec4(0.25, 0.82, 1.0, 1.0);
uniform vec4 fill_color : source_color = vec4(0.18, 0.60, 1.0, 0.42);
uniform float progress : hint_range(0.0, 1.0) = 0.0;
uniform float border_width : hint_range(0.01, 0.25) = 0.065;
uniform float strobe_speed : hint_range(0.0, 12.0) = 4.2;
uniform float life_fade : hint_range(0.0, 1.0) = 1.0;

void fragment() {
	vec2 p = UV * 2.0 - vec2(1.0);
	float dist = length(p);
	if (dist > 1.0) {
		discard;
	}

	float angle = atan(p.y, p.x);
	float outer_ring = smoothstep(1.0 - border_width, 1.0 - border_width * 0.35, dist)
		* (1.0 - smoothstep(0.965, 1.0, dist));
	float inner_pulse = smoothstep(max(0.0, progress - 0.07), progress, dist)
		* (1.0 - smoothstep(progress, min(1.0, progress + 0.035), dist));
	float fill_mask = 1.0 - smoothstep(max(0.0, progress - 0.02), progress + 0.01, dist);

	float ticks = 0.78 + 0.22 * sin(angle * 12.0 + TIME * strobe_speed);
	float strobe = 0.80 + 0.20 * sin(TIME * strobe_speed * 1.4);

	vec3 col = fill_color.rgb * fill_mask * (0.35 + 0.45 * progress);
	col += border_color.rgb * (outer_ring * ticks * 1.55 + inner_pulse * 1.25) * strobe;

	float alpha = (fill_mask * fill_color.a + outer_ring * border_color.a + inner_pulse * 0.75) * life_fade;
	ALBEDO = col;
	ALPHA = clamp(alpha, 0.0, 1.0);
}
