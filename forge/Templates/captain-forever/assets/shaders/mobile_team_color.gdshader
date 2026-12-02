shader_type canvas_item;
render_mode unshaded;

uniform bool tint_enabled = false;
uniform vec3 team_hsv = vec3(0.59, 0.70, 1.0);
uniform float source_hue : hint_range(0.0, 1.0) = 0.59;
uniform float strength : hint_range(0.0, 1.0) = 1.0;
uniform float tolerance : hint_range(0.02, 0.35) = 0.10;
uniform bool preview_mask = false;
varying vec4 item_color;

void vertex() {
	item_color = COLOR;
}

vec3 rgb_to_hsv(vec3 color) {
	vec4 k = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
	vec4 p = mix(vec4(color.bg, k.wz), vec4(color.gb, k.xy), step(color.b, color.g));
	vec4 q = mix(vec4(p.xyw, color.r), vec4(color.r, p.yzx), step(p.x, color.r));
	float d = q.x - min(q.w, q.y);
	float e = 0.00000001;
	return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv_to_rgb(vec3 hsv) {
	vec3 p = abs(fract(hsv.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
	return hsv.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), hsv.y);
}

void fragment() {
	vec4 source = texture(TEXTURE, UV);
	vec4 tinted = source;
	if (tint_enabled) {
		vec3 hsv = rgb_to_hsv(source.rgb);
		float hue_distance = abs(mod(hsv.x - source_hue + 0.5, 1.0) - 0.5);
		float hue_weight = 1.0 - smoothstep(tolerance * 0.50, tolerance, hue_distance);
		float saturation_weight = smoothstep(0.12, 0.28, hsv.y);
		float shadow_weight = smoothstep(0.08, 0.20, hsv.z);
		float light_weight = 1.0 - smoothstep(0.82, 0.98, hsv.z) * smoothstep(0.55, 0.80, hsv.y);
		float mask = hue_weight * saturation_weight * shadow_weight * light_weight;
		vec3 dyed = hsv_to_rgb(vec3(team_hsv.xy, hsv.z * max(0.12, team_hsv.z)));
		tinted.rgb = preview_mask ? vec3(mask) : mix(source.rgb, dyed, mask * strength);
	}
	COLOR = vec4(tinted.rgb, source.a) * item_color;
}
