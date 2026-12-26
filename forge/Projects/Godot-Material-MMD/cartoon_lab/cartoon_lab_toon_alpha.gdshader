shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, blend_mix;

// Translucent eye decal / eyebrow / eyelash / eye highlight toon shader (WebGL2 safe)
uniform sampler2D albedo_tex : source_color, hint_default_white, filter_linear_mipmap, repeat_enable;
uniform vec4 albedo_color : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform float alpha_boost : hint_range(0.5, 2.0) = 1.0;

void fragment() {
	vec4 tex = texture(albedo_tex, UV) * albedo_color;
	if (tex.a < 0.02) {
		discard;
	}
	ALBEDO = tex.rgb * 0.5;
	ALPHA = clamp(tex.a * alpha_boost, 0.0, 1.0);
}
