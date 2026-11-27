shader_type canvas_item;
render_mode blend_add;

// Ported from ONI Klei/BloomedParticleShader (sharedassets0:2818),
// Klei/Bubbles (sharedassets0:2808), Klei/ConduitBall (sharedassets0:2798),
// and Klei/FallingWater (sharedassets0:2790).
// Applies Klei's exact 2.0 * vertex_color * texture additive bloom boost and
// crisp specular core highlight on bright bubble/spark alpha (> 0.7).

uniform float bloom_gain : hint_range(0.5, 3.0) = 1.65;

void fragment() {
	vec4 tex = texture(TEXTURE, UV);
	// Klei/Bubbles specular highlight for dense center pixels (alpha > 0.7)
	float spec = smoothstep(0.70, 0.95, tex.a) * 0.28;
	vec3 boosted = (tex.rgb * COLOR.rgb * bloom_gain) + vec3(spec) * COLOR.rgb;
	COLOR = vec4(boosted, tex.a * COLOR.a);
}
