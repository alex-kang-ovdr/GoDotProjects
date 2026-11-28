shader_type canvas_item;
render_mode unshaded, blend_add;

// Ported from Klei/BatchedAnimationHuman (_CharacterLitColour, _DiseaseOverlayTexInfo) +
// Klei/LerpEffect (_Lerp) + Klei/PostFX/HueSaturation:
//   TEXTURE (48x32 RGBA):
//     R = Overjoyed / High-Morale / Soda / Juicer / Espresso golden vitality halo
//     G = Biofuel / Disease / Radiation emerald bioluminescent pulse
//     B = Scalding / High-Stress crimson warning pulse
//     A = SolidConduit conveyor rail directional kinetic chevron shimmer

uniform sampler2D sparkle_tex : filter_linear, repeat_enable;
uniform float time_sec = 0.0;
uniform float fx_opacity = 1.0;

void fragment() {
	vec2 grid_sz = vec2(48.0, 32.0);
	vec2 cell_p = UV * grid_sz;
	vec2 cell_f = fract(cell_p);
	vec2 c_uv = (floor(cell_p) + vec2(0.5)) / grid_sz;
	vec4 v = texture(TEXTURE, c_uv);
	if (v.r + v.g + v.b + v.a < 0.01) {
		discard;
	}

	vec3 col = vec3(0.0);
	float d = length(cell_f - vec2(0.5));
	float halo = 1.0 - smoothstep(0.08, 0.50, d);

	// 1) Overjoyed & Recreation buff golden sparkle aura
	if (v.r > 0.01) {
		float fidx = floor(mod(time_sec * 6.0 + floor(cell_p.x), 4.0));
		vec2 suv = vec2((cell_f.x + fidx) * 0.25, cell_f.y);
		float sp = texture(sparkle_tex, suv).a;
		col += vec3(1.0, 0.86, 0.34) * v.r * (halo * 0.28 + sp * 0.38);
	}

	// 2) Biofuel / Radiation / Germ emerald pulse
	if (v.g > 0.01) {
		float breathe = 0.65 + 0.35 * sin(time_sec * 4.2 + cell_p.x * 0.9);
		col += vec3(0.28, 0.96, 0.46) * v.g * halo * 0.32 * breathe;
	}

	// 3) Klei/LerpEffect thermal/stress warning pulse
	if (v.b > 0.01) {
		float warn = 0.55 + 0.45 * sin(time_sec * 9.0);
		col += vec3(1.0, 0.26, 0.18) * v.b * halo * 0.36 * warn;
	}

	// 4) SolidConduit conveyor rail kinetic pulse
	if (v.a > 0.01) {
		float band = 1.0 - smoothstep(0.0, 0.22, abs(cell_f.y - 0.5));
		float wave = smoothstep(0.45, 0.95, sin((cell_p.x + cell_p.y) * 3.14159 - time_sec * 6.5) * 0.5 + 0.5);
		col += vec3(0.96, 0.74, 0.32) * v.a * band * wave * 0.42;
	}

	COLOR = vec4(col * fx_opacity, 1.0);
}
