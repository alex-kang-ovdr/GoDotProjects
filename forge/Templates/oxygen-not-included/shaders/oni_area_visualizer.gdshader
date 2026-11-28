shader_type canvas_item;

// Ported from ONI Klei/Area Visualizer (sharedassets0:2797),
// Klei/BuildingCell (sharedassets0:2760), and
// Klei/PostFX/RocketLaunchCondition (sharedassets0:2801).
// World-space 48x32 GPU placement & AoE range visualizer:
//   TEXTURE (48x32, FILTER_NEAREST):
//     R = AoE effective range falloff (0..1) around hovered/selected building
//     G = Valid BuildingCell / Clear RocketLaunchCondition column (0..1)
//     B = Blocked BuildingCell / Obstructed RocketLaunchCondition column (0..1)
//     A = Origin center marker (1.0 = center building cell, 0.5 = AoE/column cell)

uniform float time_sec = 0.0;

void fragment() {
	vec4 v = texture(TEXTURE, UV);
	if (v.r + v.g + v.b < 0.03) {
		discard;
	}
	vec2 wp = UV * vec2(48.0, 32.0);
	vec2 cf = fract(wp);
	float border = 1.0 - smoothstep(0.0, 0.075, min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y)));

	vec3 col = vec3(0.0);
	float alpha = 0.0;

	// 1) Klei/Area Visualizer AoE tile range highlight + subtle outward ripple
	if (v.r > 0.03) {
		float ripple = 0.72 + 0.28 * sin(time_sec * 3.8 - (1.0 - v.r) * 7.5);
		vec3 aoe_col = mix(vec3(0.28, 0.86, 1.0), vec3(0.55, 0.98, 0.82), v.r);
		float aoe_a = v.r * (0.14 * ripple + border * 0.32);
		col += aoe_col * aoe_a;
		alpha += aoe_a;
	}

	// 2) Klei/BuildingCell & RocketLaunchCondition valid/clear highlight
	if (v.g > 0.05) {
		float hatch = step(fract(wp.x - wp.y - time_sec * 0.45), 0.24);
		vec3 ok_col = vec3(0.26, 0.98, 0.56);
		float ok_a = v.g * (0.18 + hatch * 0.10 + border * 0.46);
		col += ok_col * ok_a;
		alpha += ok_a;
	}

	// 3) Klei/BuildingCell & RocketLaunchCondition blocked/obstructed warning
	if (v.b > 0.05) {
		float warn_pulse = 0.65 + 0.35 * sin(time_sec * 8.0);
		float cross_d = min(abs(cf.x - cf.y), abs(cf.x - (1.0 - cf.y)));
		float x_mark = 1.0 - smoothstep(0.03, 0.09, cross_d);
		vec3 bad_col = vec3(1.0, 0.26, 0.24);
		float bad_a = v.b * (0.22 * warn_pulse + x_mark * 0.35 + border * 0.52);
		col += bad_col * bad_a;
		alpha += bad_a;
	}

	alpha = clamp(alpha, 0.0, 0.72);
	COLOR = vec4(alpha > 0.001 ? col / max(alpha, 0.001) : vec3(0.0), alpha);
}
