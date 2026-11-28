shader_type canvas_item;
render_mode blend_add;

// Ported from ONI Klei/BatchedAnimationShine (sharedassets0:2769),
// Klei/Substance (sharedassets0:2758), and
// Klei/BatchedAnimationPstTemperature (sharedassets0:2762).
// World-space 48x32 additive sheen & thermal tint pass over terrain, buildings & entities:
//   TEXTURE (48x32): R = metallic ore / gold / metal_tile / bunker sheen mask
//                    G = hot terrain / overheated building thermal glow (>75C)
//                    B = crystal / ice / diamond / glass_tile sparkle mask
//                    A = sub-zero chilled machine / frozen pipe frost tint (<0C)
//   normal_noise_tex: real Klei 'normal_metal' world-scrolling normal map

uniform float time_sec = 0.0;
uniform vec2 camera_world_pos = vec2(768.0, 496.0);
uniform float fx_opacity : hint_range(0.0, 1.0) = 1.0;

uniform sampler2D normal_noise_tex : repeat_enable, filter_linear, hint_default_white;

// Exact Klei BatchedAnimationShine _ShineColour [0.9485, 0.6311, 0.4254, 0.303]
const vec3 KLEI_SHINE_COLOR = vec3(0.9485, 0.6311, 0.4254);

void fragment() {
	vec4 mask = texture(TEXTURE, UV);
	if (mask.r + mask.g + mask.b + mask.a < 0.02) {
		discard;
	}
	vec2 wp = UV * vec2(48.0, 32.0);
	vec2 cam_tile = camera_world_pos / 32.0;

	// Exact Klei/BatchedAnimationShine world-space scrolling normal dot rotated sine vector
	vec2 n_uv = (cam_tile * 0.05) + wp * 0.076923 + vec2(time_sec * 0.035, -time_sec * 0.022);
	vec3 n_val = texture(normal_noise_tex, n_uv).rgb * 2.0 - 1.0;
	vec2 light_dir = vec2(cos(time_sec * 0.9 + wp.x * 0.12), sin(time_sec * 0.9 + wp.y * 0.12));
	float glint = pow(clamp(dot(normalize(n_val.xy + vec2(0.001)), light_dir), 0.0, 1.0), 4.0);

	// Diagonal sweeping sheen band on metallic / glass tiles
	float sweep = pow(max(0.0, sin((wp.x * 0.55 + wp.y * 0.45) - time_sec * 1.45) * 0.5 + 0.5), 6.0);

	vec3 col = vec3(0.0);
	// 1) Metallic / Ore / Metal Tile sheen
	col += KLEI_SHINE_COLOR * mask.r * (glint * 0.34 + sweep * 0.14);

	// 2) Klei/BatchedAnimationPstTemperature superheated rock & machine thermal glow
	float heat_pulse = 0.78 + 0.22 * sin(time_sec * 3.6 + wp.x * 0.7);
	col += vec3(1.0, 0.32, 0.08) * mask.g * 0.38 * heat_pulse;

	// 3) Ice / Diamond / Glass crystal sparkle
	float sparkle = pow(clamp(dot(n_val.xy, vec2(-light_dir.y, light_dir.x)), 0.0, 1.0), 6.0);
	col += vec3(0.70, 0.94, 1.0) * mask.b * (sparkle * 0.38 + sweep * 0.12);

	// 4) Klei/BatchedAnimationPstTemperature sub-zero chilled machine frost rim
	if (mask.a > 0.02) {
		float frost_shimmer = 0.75 + 0.25 * cos(time_sec * 2.4 - wp.y * 0.8);
		col += vec3(0.36, 0.84, 1.0) * mask.a * 0.26 * frost_shimmer;
	}

	COLOR = vec4(col * fx_opacity, 1.0);
}
