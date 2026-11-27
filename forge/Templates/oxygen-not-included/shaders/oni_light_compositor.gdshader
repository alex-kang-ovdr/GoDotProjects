shader_type canvas_item;
render_mode blend_mul;

// Ported from ONI Klei/PostFX/LightBufferCompositor (sharedassets0:2756)
// and Klei/PostFX/FogOfWar (sharedassets0:2796).
// Multiplies the world by a smooth 48x32 dynamic light & subterranean depth/FoW texture
// (Printing Pod light, Shine Bug moving light, Ceiling Light, active machines, deep rock falloff).

uniform float ambient_floor : hint_range(0.2, 1.0) = 0.42;
uniform float overlay_bypass : hint_range(0.0, 1.0) = 0.0;
uniform float night_factor : hint_range(0.0, 1.0) = 0.0;

void fragment() {
	vec4 lm = texture(TEXTURE, UV);
	// Subtle deep-cavern FogOfWar smooth falloff encoded in lm.a (1=open/shallow, 0=deep buried)
	float fow = mix(0.68, 1.0, smoothstep(0.0, 1.0, lm.a));
	vec3 night_tint = mix(vec3(1.0), vec3(0.88, 0.93, 1.08), night_factor * 0.45);
	vec3 light_rgb = max(lm.rgb * fow * night_tint, vec3(ambient_floor * fow));
	vec3 final_mul = mix(light_rgb, vec3(1.0), overlay_bypass);
	COLOR = vec4(final_mul, 1.0);
}
