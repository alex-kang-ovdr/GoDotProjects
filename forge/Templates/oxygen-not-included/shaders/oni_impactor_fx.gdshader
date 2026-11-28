shader_type canvas_item;
render_mode unshaded, blend_add;

// Ported from Klei/DLC4/LargeImpactorCometShader + Klei/DLC4/DemoliorBackground +
// Klei/PostFX/LargeImpactorVisualizerShader + Klei/LargeImpactorFragments:
//   TEXTURE (48x32 RGBA):
//     R = Atmospheric meteor / DLC4 Demolior giant impactor plasma wake (_CometRatio, _LandingProgress)
//     G = MissileLauncher homing interception trail & shockwave ring (_ExplosionLocations, missile_sparkle_fx)
//     B = SunLamp 40,000 lux indoor solar beam cone
//     A = LargeImpactorVisualizerShader hazard chevron reticle on sky/surface during impact alert

uniform sampler2D demolior_rays_tex : filter_linear, repeat_enable;
uniform sampler2D missile_sparkle_tex : filter_linear, repeat_enable;
uniform float time_sec = 0.0;
uniform float fx_opacity = 1.0;

void fragment() {
	vec2 grid_sz = vec2(48.0, 32.0);
	vec2 cell_p = UV * grid_sz;
	vec2 cell_f = fract(cell_p);
	vec2 c_uv = (floor(cell_p) + vec2(0.5)) / grid_sz;
	vec4 m = texture(TEXTURE, c_uv);
	if (m.r + m.g + m.b + m.a < 0.01) {
		discard;
	}

	vec3 add_rgb = vec3(0.0);

	// 1) Klei/DLC4/LargeImpactorCometShader: incandescent plasma wake & Demolior rays
	if (m.r > 0.01) {
		vec2 ruv = vec2(cell_p.x * 0.14 - time_sec * 0.45, cell_p.y * 0.14 - time_sec * 0.85);
		float ray = texture(demolior_rays_tex, ruv).r;
		float core = smoothstep(0.52, 0.06, length(cell_f - vec2(0.5)));
		vec3 comet_col = mix(vec3(1.0, 0.28, 0.06), vec3(1.0, 0.92, 0.58), clamp(core + ray * 0.45, 0.0, 1.0));
		add_rgb += comet_col * m.r * (0.45 + 0.45 * ray + 0.35 * core);
	}

	// 2) MissileLauncher interception shockwave & sparkle burst (Klei/LargeImpactorFragments)
	if (m.g > 0.01) {
		float dist = length(cell_f - vec2(0.5));
		float ring_r = fract(time_sec * 2.6) * 0.48;
		float ring = smoothstep(0.11, 0.0, abs(dist - ring_r));
		float spk = texture(missile_sparkle_tex, fract(cell_f + vec2(time_sec * 1.4, -time_sec * 0.9))).a;
		add_rgb += vec3(0.32, 0.96, 1.0) * m.g * (ring * 0.85 + spk * 0.42 + (1.0 - smoothstep(0.0, 0.45, dist)) * 0.30);
	}

	// 3) SunLamp 40,000 lux golden solar cone
	if (m.b > 0.01) {
		vec2 sun_uv = vec2(cell_p.x * 0.11 + sin(time_sec * 0.6) * 0.04, cell_p.y * 0.09 - time_sec * 0.12);
		float sray = texture(demolior_rays_tex, sun_uv).g;
		add_rgb += vec3(1.0, 0.88, 0.46) * m.b * (0.20 + 0.24 * sray);
	}

	// 4) Klei/PostFX/LargeImpactorVisualizerShader: animated hazard chevron scanline during impactor alert
	if (m.a > 0.01) {
		float chev = step(0.68, fract((cell_p.x + cell_p.y) * 0.65 - time_sec * 1.8));
		float pulse = 0.55 + 0.45 * sin(time_sec * 7.5);
		add_rgb += vec3(1.0, 0.24, 0.12) * m.a * chev * 0.28 * pulse;
	}

	COLOR = vec4(add_rgb * fx_opacity, 1.0);
}
