shader_type spatial;
render_mode cull_disabled, unshaded;
uniform sampler2D diffuse : source_color, filter_linear_mipmap, repeat_disable;
uniform float cutoff;
uniform int mode;
void fragment() {
	vec4 tex = texture(diffuse, UV);
	if (tex.a < cutoff) discard;
	vec3 color = tex.rgb;
	if (mode == 1) {
		color = mix(vec3(.12,.14,.5), vec3(.06,.78,.74), smoothstep(.03,.93,tex.r)) * (.68 + .32*tex.g);
	}
	if (mode == 2) color *= vec3(.28,.33,.42);
	if (mode == 3) color *= vec3(.95,.43,.13);
	if (mode == 4) color *= vec3(.21,.31,.68);
	vec3 n = normalize(cross(dFdx(VERTEX), dFdy(VERTEX)));
	float light = .70 + .40 * smoothstep(-.4,.55, dot(n,normalize(vec3(-.35,.9,.4))));
	ALBEDO = color * light;
}
