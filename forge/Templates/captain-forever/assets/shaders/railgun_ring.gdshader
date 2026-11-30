shader_type canvas_item;
render_mode blend_add;

// Restored from original Cosmoteer HLSL shaders:
//   - Data/shots/bullet_railgun/particles/rings_distortion.shader
//   - Data/shots/chaingun_shot/chaingun_bullet.shader (horizontalWipe + bulletGradient + trailUVs)
//   - Data/shots/chaingun_shot/chaingun_distortion.shader
// Verified via morluto/rea against Cosmoteer.Ships.Parts.Weapons.RailgunProjectile & ParticleEffect.

uniform vec4 color1 : source_color = vec4(0.38, 0.92, 1.0, 1.0);
uniform vec4 color2 : source_color = vec4(0.92, 0.99, 1.0, 1.0);
uniform float progress : hint_range(0.0, 1.0) = 0.35;
uniform float mode : hint_range(0.0, 1.0) = 0.0; // 0 = Railgun shock ring, 1 = Chaingun incandescent tracer
uniform float intensity : hint_range(0.0, 2.0) = 1.0;

float hash21(vec2 p) {
	p = fract(p * vec2(127.1, 311.7));
	p += dot(p, p + 34.23);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
		mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
		u.y
	);
}

void fragment() {
	if (mode > 0.5) {
		// Chaingun bullet incandescent tracer (chaingun_bullet.shader)
		float bullet_progress = clamp(progress * 2.0, 0.0, 1.0);
		float horiz_wipe = clamp((1.0 + UV.x) - (progress * 2.0), 0.0, 1.0);
		float bullet_grad = 1.0 - smoothstep(0.0, 0.65, abs(UV.x - bullet_progress));
		float dy = abs(UV.y - 0.5) * 2.0;
		float n_trail = vnoise(vec2(UV.x * 8.0 - TIME * 10.0, UV.y * 2.0));
		float n_fine = vnoise(vec2(UV.x * 12.0 - TIME * 6.0, UV.y * 4.0));
		float beam = exp(-dy * dy * 7.5) * horiz_wipe * (0.55 + 0.45 * n_trail);
		float head = exp(-dy * dy * 14.0) * bullet_grad;
		vec3 col = mix(color1.rgb, color2.rgb, clamp(head + n_fine * 0.35, 0.0, 1.0));
		float alpha = clamp((beam * 0.72 + head * 1.15) * (1.0 - progress * 0.65) * intensity, 0.0, 1.0);
		COLOR = vec4(col * intensity, alpha);
	} else {
		// Railgun concentric electromagnetic distortion ring (rings_distortion.shader)
		vec2 c = (UV - vec2(0.5)) * 2.0;
		// Elliptical perspective ring oriented perpendicular to railgun flight axis (+X)
		vec2 ec = vec2(c.x * 1.75, c.y);
		float r = length(ec);
		float ring_r = mix(0.28, 0.90, progress);
		float outer_ring = exp(-pow((r - ring_r) * 12.0, 2.0));
		float inner_ring = exp(-pow((r - ring_r * 0.68) * 16.0, 2.0)) * 0.55;
		float refract_band = exp(-pow((r - ring_r - 0.07) * 14.0, 2.0)) * 0.45;
		float fade = (1.0 - progress) * smoothstep(1.05, 0.85, r);
		vec3 col = color1.rgb * (outer_ring + refract_band) + color2.rgb * (outer_ring * 0.65 + inner_ring);
		float alpha = clamp((outer_ring + inner_ring + refract_band) * fade * intensity, 0.0, 1.0);
		COLOR = vec4(col * fade * intensity, alpha);
	}
}
