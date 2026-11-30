shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back;

// HoS M5 Stylized Hero TeamColor & Combat Status Shader (GL Compatibility / WebGL2 safe)

uniform vec4 base_color : source_color = vec4(0.85, 0.25, 0.25, 1.0);
uniform vec4 team_color : source_color = vec4(0.20, 0.60, 1.0, 1.0);
uniform float fresnel_strength : hint_range(0.0, 2.0) = 0.55;
uniform float hit_flash : hint_range(0.0, 1.0) = 0.0;
uniform float unstoppable_glow : hint_range(0.0, 1.0) = 0.0;
uniform float stealth_alpha : hint_range(0.15, 1.0) = 1.0;

void fragment() {
	float trim = smoothstep(0.32, 0.38, UV.y) * (1.0 - smoothstep(0.56, 0.62, UV.y));
	vec3 col = mix(base_color.rgb, team_color.rgb * 1.25, trim * 0.55);

	float ndotv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float rim = pow(1.0 - ndotv, 2.8) * fresnel_strength;

	vec3 emis = team_color.rgb * rim;
	emis += vec3(1.0, 0.85, 0.30) * unstoppable_glow * (0.45 + rim * 1.4);
	emis += vec3(1.0, 0.96, 0.92) * hit_flash * 1.6;

	ALBEDO = mix(col, vec3(1.0), hit_flash * 0.55);
	ROUGHNESS = 0.52;
	METALLIC = 0.16;
	EMISSION = emis;
	ALPHA = stealth_alpha;
}
