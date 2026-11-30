shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back;

// HoS M5 Battleground Terrain + Smooth Fog-of-War Shader (GL Compatibility / WebGL2 safe)

uniform vec4 ground_color : source_color = vec4(0.11, 0.15, 0.14, 1.0);
uniform vec4 grid_color : source_color = vec4(0.18, 0.27, 0.30, 1.0);
uniform vec3 hero_world_pos = vec3(-56.0, 0.0, 0.0);
uniform float sight_radius : hint_range(4.0, 40.0) = 16.0;
uniform float fow_darkness : hint_range(0.25, 1.0) = 0.52;

varying vec3 v_world_pos;

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 cell = abs(fract(v_world_pos.xz * 0.25 - 0.5) - 0.5) / 0.25;
	float line = 1.0 - smoothstep(0.0, 0.08, min(cell.x, cell.y));

	float center_d = length(v_world_pos.xz);
	float shrine_halo = (1.0 - smoothstep(5.0, 10.5, center_d)) * 0.14;

	float hero_d = length(v_world_pos.xz - hero_world_pos.xz);
	float vis_hero = 1.0 - smoothstep(sight_radius * 0.72, sight_radius * 1.18, hero_d);
	float base_d = length(v_world_pos.xz - vec2(-58.0, 0.0));
	float vis_base = 1.0 - smoothstep(14.0, 24.0, base_d);
	float vis = clamp(max(vis_hero, vis_base), 0.0, 1.0);
	float fow_mult = mix(fow_darkness, 1.08, vis);

	vec3 col = mix(ground_color.rgb, grid_color.rgb, line * 0.28);
	col += vec3(0.28, 0.45, 0.65) * shrine_halo;
	ALBEDO = col * fow_mult;
	ROUGHNESS = 0.88;
	METALLIC = 0.04;
}
