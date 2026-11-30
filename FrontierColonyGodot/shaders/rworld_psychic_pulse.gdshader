shader_type canvas_item;
render_mode blend_add;

// Reconstructed from RimWorld Custom/Mote psychic condition causer.shader
// + Custom/Mote glow pulse.shader + Custom/Mote charging pulse.shader
// (_distortionIntensity=0.05, _DistortionScrollSpeed=(0.45,0.45), _Interval=0.1, _AgeSecs)

uniform vec4 primary_color : source_color = vec4(0.54, 0.34, 1.0, 0.95);
uniform vec4 accent_color : source_color = vec4(0.32, 0.92, 1.0, 1.0);
uniform float game_seconds = 0.0;
uniform float pulse_speed = 2.2;
uniform float intensity : hint_range(0.1, 2.0) = 1.15;

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float d = length(p);
	if (d > 1.0) {
		discard;
	}

	float ang = atan(p.y, p.x);
	float t = game_seconds * pulse_speed;

	// Expanding concentric harmonic psychic / reactor waves
	float wave_r = fract(d * 2.6 - t * 0.55);
	float ring1 = exp(-pow((wave_r - 0.5) * 7.5, 2.0)) * (1.0 - d * 0.55);
	float spiral = 0.5 + 0.5 * sin(ang * 5.0 + d * 12.0 - t * 2.6);
	float outer_rim = smoothstep(0.74, 0.94, d) * smoothstep(1.0, 0.93, d);
	float core_glow = exp(-d * d * 5.5) * (0.78 + 0.22 * sin(t * 3.2));

	vec3 col = mix(primary_color.rgb, accent_color.rgb, clamp(ring1 * 0.8 + spiral * 0.35, 0.0, 1.0));
	col += vec3(0.92, 0.96, 1.0) * core_glow * 0.55;

	float alpha = clamp((ring1 * (0.55 + 0.35 * spiral) + outer_rim * 0.85 + core_glow * 0.72) * (1.0 - d * 0.25) * intensity, 0.0, 1.0);
	COLOR = vec4(col * alpha, alpha);
}
