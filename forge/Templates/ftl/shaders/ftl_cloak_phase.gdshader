shader_type canvas_item;

// Authentic FTL 1.6 Cloaking Phase-Shift Hologram + Hull Impact Flash + Pre-Shatter Overload Shader.

uniform float cloak_amount : hint_range(0.0, 1.0) = 0.0;
uniform float hit_flash : hint_range(0.0, 1.0) = 0.0;
uniform float shatter_charge : hint_range(0.0, 1.0) = 0.0;
uniform float time_sec = 0.0;

void fragment() {
	vec4 tex = texture(TEXTURE, UV);
	vec3 rgb = tex.rgb;
	float alpha = tex.a;

	// Red-white hull impact flash
	if (hit_flash > 0.001) {
		rgb = mix(rgb, vec3(1.0, 0.45, 0.36), hit_flash * 0.68);
	}

	// Pre-shatter reactor overload glow (0x493f70: 0.0s .. 1.5s before gib split!)
	if (shatter_charge > 0.001) {
		float pulse = 0.55 + 0.45 * sin(time_sec * 28.0);
		float cracks = smoothstep(0.72, 0.96, sin(UV.x * 34.0 + UV.y * 22.0) * cos(UV.x * 19.0 - UV.y * 31.0));
		rgb = mix(rgb, vec3(1.0, 0.72, 0.28), shatter_charge * (0.35 + 0.35 * pulse + cracks * 0.45));
	}

	// Authentic FTL Cloak hologram phase-shift (translucent cyan tint + fine scanlines + shimmer)
	if (cloak_amount > 0.001) {
		float scanline = 0.86 + 0.14 * sin(UV.y * 140.0 + time_sec * 16.0);
		float phase_wave = 0.92 + 0.08 * sin(UV.x * 26.0 - time_sec * 7.5);
		float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
		vec3 holo = mix(vec3(luma) * vec3(0.45, 0.85, 1.0), rgb * vec3(0.52, 0.88, 1.0), 0.55);
		holo *= scanline * phase_wave;
		// Subtle cloak transition shimmer edge
		float trans_glow = sin(cloak_amount * 3.14159265) * 0.42;
		rgb = mix(rgb, holo, cloak_amount) + vec3(0.35, 0.88, 1.0) * trans_glow;
		alpha *= mix(1.0, 0.40, cloak_amount);
	}

	COLOR = vec4(rgb, clamp(alpha, 0.0, 1.0));
}
