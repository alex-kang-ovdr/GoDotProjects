shader_type canvas_item;

// Authentic FTL 1.6 Shields::RenderBase (0x632410), Shields::RenderShieldCore (0x631cb0),
// and Shields::RenderDamage (0x631930) GPU Shader — WebGL2 & OpenGL3 compatible.

uniform vec4 shield_color : source_color = vec4(0.38, 0.84, 1.0, 1.0);
uniform vec4 ion_tint : source_color = vec4(0.878, 0.690, 1.0, 1.0); // 0xe0, 0xb0, 0xff @ 0x631cb0
uniform float ion_mix : hint_range(0.0, 1.0) = 0.0;
uniform float layer_alpha : hint_range(0.0, 1.0) = 0.57; // 0.4 + 0.6 * (layers / denom)
uniform float is_zoltan : hint_range(0.0, 1.0) = 0.0;
uniform float time_sec = 0.0;

// Expanding circle stencil wipe (0x632410):
// wipe_mode: 0 = steady, 1 = normal shield pop peel-out, 2 = zoltan super-shield dissolve, 3 = shield raise bloom
uniform float wipe_mode = 0.0;
uniform float wipe_progress : hint_range(0.0, 1.0) = 0.0;
uniform vec2 wipe_origin_uv = vec2(0.5, 0.5);

// Directional perimeter impact wave arc (0x631930):
uniform vec2 impact_uv = vec2(0.85, 0.5);
uniform float impact_life : hint_range(0.0, 1.0) = 0.0;

void fragment() {
	vec4 tex = texture(TEXTURE, UV);
	vec2 centered = (UV - vec2(0.5)) * 2.0;
	float rad = length(centered);
	float rim = smoothstep(0.58, 0.98, rad);

	// Subtle energy field shimmer + Zoltan emerald crystalline hex bands
	float scan = sin(UV.y * 52.0 - time_sec * 4.5) * 0.06 + sin((UV.x + UV.y) * 24.0 + time_sec * 3.1) * 0.05;
	float zoltan_hex = is_zoltan * (0.10 * sin(UV.x * 46.0 + time_sec * 2.4) * cos(UV.y * 46.0 - time_sec * 2.0));
	float breath = 0.90 + 0.10 * sin(time_sec * 2.8);

	vec3 base_rgb = mix(shield_color.rgb, ion_tint.rgb, ion_mix);
	vec3 rgb = base_rgb * (1.0 + scan + zoltan_hex + rim * 0.28);
	float alpha = tex.a * layer_alpha * breath;

	// Stencil circle wipe from exact hit point (0x632410)
	float dist_hit = distance(UV, wipe_origin_uv);
	float wipe_r = wipe_progress * 1.35;
	if (wipe_mode > 0.5 && wipe_mode < 1.5) {
		// Normal shield pop: NOT EQUAL stencil peels bubble outward from impact!
		float edge = smoothstep(wipe_r - 0.04, wipe_r + 0.03, dist_hit);
		float ring_glow = exp(-pow((dist_hit - wipe_r) / 0.045, 2.0)) * (1.0 - wipe_progress);
		rgb += vec3(0.55, 0.90, 1.0) * ring_glow * 1.4;
		alpha = alpha * edge + tex.a * ring_glow * 0.75;
	} else if (wipe_mode >= 1.5 && wipe_mode < 2.5) {
		// Zoltan super-shield dissolve: inside expanding circle with 0x632410 fade rule (u<0.5?1:1-2*(u-0.5))
		float inside = 1.0 - smoothstep(wipe_r - 0.05, wipe_r + 0.04, dist_hit);
		float z_fade = wipe_progress < 0.5 ? 1.0 : max(0.0, 1.0 - 2.0 * (wipe_progress - 0.5));
		float crack_ring = exp(-pow((dist_hit - wipe_r) / 0.04, 2.0));
		rgb += vec3(0.55, 1.0, 0.72) * crack_ring * 1.6;
		alpha = tex.a * (inside * z_fade * 0.85 + crack_ring * 0.7);
	} else if (wipe_mode >= 2.5) {
		// Shield raise bloom outward from center
		float inside = 1.0 - smoothstep(wipe_r - 0.05, wipe_r + 0.04, dist_hit);
		float ring_glow = exp(-pow((dist_hit - wipe_r) / 0.04, 2.0));
		rgb += vec3(0.55, 0.92, 1.0) * ring_glow * 1.1;
		alpha = alpha * inside + tex.a * ring_glow * 0.5;
	}

	// Directional impact ripple arc along shield perimeter (0x631930)
	if (impact_life > 0.005) {
		vec2 d_cur = normalize(centered + vec2(0.0001));
		vec2 d_hit = normalize((impact_uv - vec2(0.5)) * 2.0 + vec2(0.0001));
		float ang_diff = acos(clamp(dot(d_cur, d_hit), -1.0, 1.0));
		float spread = mix(0.28, 1.25, 1.0 - impact_life);
		float arc_mask = smoothstep(spread + 0.14, spread - 0.06, ang_diff) * smoothstep(0.66, 0.96, rad);
		float wave_ring = exp(-pow((distance(UV, impact_uv) - (1.0 - impact_life) * 0.42) / 0.045, 2.0));
		float flash_w = (arc_mask * 0.95 + wave_ring * 0.85) * impact_life;
		rgb = mix(rgb, vec3(0.92, 0.98, 1.0), clamp(flash_w, 0.0, 1.0));
		alpha = max(alpha, tex.a * flash_w * 0.92);
	}

	COLOR = vec4(rgb, clamp(alpha, 0.0, 1.0));
}
