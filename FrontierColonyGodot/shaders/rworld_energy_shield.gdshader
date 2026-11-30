shader_type canvas_item;
render_mode blend_add;

// Reconstructed from RimWorld Custom/Mote Psychic Skip Ring.shader
// + Custom/Mote glow distort background.shader + RimWorld.CompShield
// (JitterDurationTicks = 8, MaxDamagedJitterDist = 0.05)

uniform vec4 shield_color : source_color = vec4(0.30, 0.78, 1.0, 0.92);
uniform vec4 rim_color : source_color = vec4(0.76, 0.96, 1.0, 1.0);
uniform float game_seconds = 0.0;
uniform float pulse_intensity : hint_range(0.0, 2.0) = 1.0;
uniform float hex_scale : hint_range(2.0, 24.0) = 9.0;
uniform float ring_only : hint_range(0.0, 1.0) = 0.0;

float hex_dist(vec2 p) {
	p = abs(p);
	return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}

float hex_grid(vec2 uv) {
	vec2 r = vec2(1.0, 1.7320508);
	vec2 h = r * 0.5;
	vec2 a = mod(uv, r) - h;
	vec2 b = mod(uv - h, r) - h;
	vec2 gv = dot(a, a) < dot(b, b) ? a : b;
	float d = hex_dist(gv);
	return smoothstep(0.41, 0.49, d);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float dist = length(p);
	if (dist > 1.0) {
		discard;
	}

	float angle = atan(p.y, p.x);
	float t = game_seconds;

	// Spherical dome projection for hex energy lattice
	vec2 dome_uv = p / max(0.35, sqrt(max(0.01, 1.0 - dist * dist * 0.65))) * hex_scale;
	float hex = hex_grid(dome_uv + vec2(t * 0.25, -t * 0.18));

	// Fresnel bright rim + scanning energy wave
	float fresnel = pow(smoothstep(0.28, 0.98, dist), 2.4);
	float rim_band = smoothstep(0.76, 0.94, dist) * smoothstep(1.0, 0.94, dist);
	float scan = 0.55 + 0.45 * sin(dist * 14.0 - t * 4.8 + sin(angle * 3.0 + t * 2.0) * 0.6);
	float interior = mix(0.14 + hex * 0.26 * scan, 0.0, ring_only);
	float ring_mask = mix(1.0, smoothstep(0.54, 0.78, dist), ring_only);

	vec3 col = shield_color.rgb * (interior + fresnel * 0.78 * scan) + rim_color.rgb * rim_band * (1.2 + 0.4 * sin(t * 6.0));
	float alpha = (interior + fresnel * 0.68 + rim_band * 0.95) * ring_mask * shield_color.a * pulse_intensity;
	COLOR = vec4(col * alpha, clamp(alpha, 0.0, 1.0));
}
