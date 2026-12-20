shader_type spatial;
render_mode cull_front, unshaded, depth_draw_opaque;

// Exact port of SoulWorker SWCellShading.ShaderLib vs_main outline pass (cullmode = front):
//   ObjPos += (pow(-ViewPos.z, 0.5) * OutlineThickness * normalize(Normal))
uniform bool outline_enabled = true;
uniform float outline_thickness : hint_range(0.0, 0.05) = 0.012;
uniform vec4 outline_color : source_color = vec4(0.08, 0.05, 0.10, 1.0);
uniform vec4 base_tint : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform float tint_mix : hint_range(0.0, 1.0) = 0.35;

void vertex() {
	if (outline_enabled && outline_thickness > 0.0001) {
		float view_z = max(0.2, -(MODELVIEW_MATRIX * vec4(VERTEX, 1.0)).z);
		VERTEX += normalize(NORMAL) * (pow(view_z, 0.5) * outline_thickness * 0.16);
	}
}

void fragment() {
	if (!outline_enabled || outline_thickness <= 0.0001) {
		discard;
	}
	vec3 ink_col = mix(outline_color.rgb, base_tint.rgb * 0.22, tint_mix);
	ALBEDO = ink_col;
	ALPHA = outline_color.a;
}
