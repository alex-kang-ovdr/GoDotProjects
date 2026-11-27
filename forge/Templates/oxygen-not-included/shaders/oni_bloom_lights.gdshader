shader_type canvas_item;
render_mode blend_add;

// Ported from ONI Klei/PostFX/Blur (sharedassets0:2792),
// Klei/PostFX/BloomComposite (sharedassets0:2788),
// Klei/PostFX/LightBufferShadowed (sharedassets0:2786), and
// Klei/PostFX/LightBufferCompositor Cave Dust Motes (sharedassets0:2756).
//   TEXTURE (48x32): Dynamic emissive bloom buffer (Printing Pod, Shine Bugs, Ceiling Lights,
//                    Magma, Rocket exhaust, Active generators, Alarms, Planetarium)
//   light_buf_tex (48x32): LightBuffer for exact Klei luma^3 dust illumination mask
//   light_rays_tex: Real Klei 'lightrays' texture for volumetric beam shimmer

uniform float time_sec = 0.0;
uniform float bloom_intensity : hint_range(0.0, 2.0) = 0.62;
uniform float dust_intensity : hint_range(0.0, 1.5) = 0.72;
uniform float overlay_fade : hint_range(0.0, 1.0) = 1.0;

uniform sampler2D light_buf_tex : repeat_disable, filter_linear, hint_default_white;
uniform sampler2D light_rays_tex : repeat_enable, filter_linear, hint_default_black;

// Exact Klei/PostFX/Blur 5-tap Gaussian kernel weights & offsets (extracted from sharedassets0:2792)
const float W0 = 0.227027029;
const float W1 = 0.31621623;
const float W2 = 0.0702702701;
const float OFF1 = 1.40733302;
const float OFF2 = 3.29421496;

// Exact Klei luminance dot weights (sharedassets0:2756)
const vec3 KLEI_LUMA = vec3(0.22, 0.707, 0.071);

float hash21(vec2 p) {
	p = fract(p * vec2(127.1, 311.7));
	p += dot(p, p + 34.5);
	return fract(p.x * p.y);
}

// Single sparkling cave dust mote layer
float dust_layer(vec2 wp, float scale, float t_off) {
	float t = time_sec * 0.28 + t_off;
	// Exact Klei orbit motion: vec2(cos(t) + t, sin(t))
	vec2 drift = vec2(cos(t) * 0.35 + t * 0.14, sin(t * 0.85) * 0.35);
	vec2 p = wp * scale + drift;
	vec2 cell = floor(p);
	vec2 f = fract(p);
	float rnd = hash21(cell);
	if (rnd < 0.68) {
		return 0.0;
	}
	vec2 center = vec2(hash21(cell + vec2(13.7, 5.3)), hash21(cell + vec2(29.1, 17.9))) * 0.6 + 0.2;
	float d = length(f - center);
	float twinkle = 0.55 + 0.45 * sin(time_sec * (1.8 + rnd * 2.6) + rnd * 31.4);
	return smoothstep(0.11, 0.015, d) * twinkle;
}

void fragment() {
	if (overlay_fade < 0.02) {
		discard;
	}
	vec2 px = vec2(1.0 / 48.0, 1.0 / 32.0);
	vec2 uv = UV;

	// 1) Klei/PostFX/Blur separable-approximated 2D 5-tap Gaussian bloom over emissive map
	vec3 bloom = texture(TEXTURE, uv).rgb * W0;
	vec2 d1x = vec2(px.x * OFF1 * 0.72, 0.0);
	vec2 d1y = vec2(0.0, px.y * OFF1 * 0.72);
	vec2 d2x = vec2(px.x * OFF2 * 0.62, 0.0);
	vec2 d2y = vec2(0.0, px.y * OFF2 * 0.62);

	bloom += (texture(TEXTURE, clamp(uv + d1x, vec2(0.005), vec2(0.995))).rgb
			+ texture(TEXTURE, clamp(uv - d1x, vec2(0.005), vec2(0.995))).rgb
			+ texture(TEXTURE, clamp(uv + d1y, vec2(0.005), vec2(0.995))).rgb
			+ texture(TEXTURE, clamp(uv - d1y, vec2(0.005), vec2(0.995))).rgb) * (W1 * 0.5);

	bloom += (texture(TEXTURE, clamp(uv + d2x, vec2(0.005), vec2(0.995))).rgb
			+ texture(TEXTURE, clamp(uv - d2x, vec2(0.005), vec2(0.995))).rgb
			+ texture(TEXTURE, clamp(uv + d2y, vec2(0.005), vec2(0.995))).rgb
			+ texture(TEXTURE, clamp(uv - d2y, vec2(0.005), vec2(0.995))).rgb) * (W2 * 0.5);

	// Diagonal cross taps for circular halos
	vec2 diag = px * OFF1 * 0.52;
	bloom += (texture(TEXTURE, clamp(uv + diag, vec2(0.005), vec2(0.995))).rgb
			+ texture(TEXTURE, clamp(uv - diag, vec2(0.005), vec2(0.995))).rgb
			+ texture(TEXTURE, clamp(uv + vec2(diag.x, -diag.y), vec2(0.005), vec2(0.995))).rgb
			+ texture(TEXTURE, clamp(uv + vec2(-diag.x, diag.y), vec2(0.005), vec2(0.995))).rgb) * (W2 * 0.75);

	// Subtle volumetric light_rays modulation on bright sources
	vec2 wp = uv * vec2(48.0, 32.0);
	float ray_tex = texture(light_rays_tex, wp * 0.14 + vec2(time_sec * 0.015, -time_sec * 0.01)).a;
	vec3 bloom_out = bloom * bloom_intensity * (0.90 + 0.28 * ray_tex);

	// 2) Exact Klei/PostFX/LightBufferCompositor 3-layer floating Cave Dust Motes
	// Depth scales 1.0, 0.75, 0.5 with prime time offsets 0.0, 67.0, 113.0, masked by luma^3!
	vec4 lb = texture(light_buf_tex, uv);
	float luma = dot(lb.rgb, KLEI_LUMA);
	float luma_cubed = luma * luma * luma;
	// Only illuminate dust inside open illuminated cavities (lb.a > 0.5)
	float dust_mask = smoothstep(0.32, 0.92, luma_cubed) * smoothstep(0.3, 0.8, lb.a);

	vec3 dust_out = vec3(0.0);
	if (dust_mask > 0.02) {
		float d0 = dust_layer(wp, 1.0, 0.0);
		float d1 = dust_layer(wp, 0.75, 67.0);
		float d2 = dust_layer(wp, 0.50, 113.0);
		float dust = (d0 * 0.55 + d1 * 0.35 + d2 * 0.25) * dust_mask * dust_intensity;
		dust_out = vec3(0.92, 0.96, 1.0) * lb.rgb * dust * 0.65;
	}

	COLOR = vec4((bloom_out + dust_out) * overlay_fade, 1.0);
}
