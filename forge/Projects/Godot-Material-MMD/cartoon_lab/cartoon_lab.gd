extends Node3D
## EzCloth · Cartoon Lab — Public-Experience-Safe (CC0-only) interactive demo.
## Renders VRoid CC0 characters (Sendagaya Shino, Vita, Vivi) with our cel-shaded
## cartoon shader + native MmdEzClothSim (WASM/DLL) and implements the exact CutBridge
## protocol so the EzCloth · Cutting Lab HTML shell works verbatim.

const EzClothSim := preload("res://addons/playforge_material_mmd/runtime/mmd_ezcloth_sim.gd")
const ClothTools := preload("res://cartoon_lab/cartoon_lab_cloth_tools.gd")
const SHADER_TOON := preload("res://cartoon_lab/cartoon_lab_toon.gdshader")
const SHADER_TOON_ALPHA := preload("res://cartoon_lab/cartoon_lab_toon_alpha.gdshader")
const SHADER_OUTLINE := preload("res://cartoon_lab/cartoon_lab_outline.gdshader")

const ACTORS := ["shino", "vita", "vivi"]
const TOOLS := ["suit", "hair", "tie", "pull", "water", "press"]
const MOTION_MODES := [
	{"id": "idle_breeze", "label": "대기"},
	{"id": "turn_sway", "label": "회전"},
	{"id": "walk_cycle", "label": "워킹"},
	{"id": "jump_bounce", "label": "점프"},
	{"id": "static", "label": "정지"},
]
const DEFAULT_KEY_DIR := Vector3(0.417574, 0.615661, 0.668265)
const DEFAULT_FILL_DIR := Vector3(-0.519837, 0.422618, -0.742404)
const DEFAULT_WIND := [1.0, 0.0, 8.0, 0.45, 3.6]
const DEFAULT_TOON := {
	"outline": 1,
	"ink": 0,
	"cel": 1,
	"halftone": 0,
	"face_normal": 1,
	"face_sss": 1,
	"hair_gloss": 1,
	"rim": 1,
}
const TOON_MAX := {
	"outline": 3,
	"ink": 3,
	"cel": 3,
	"halftone": 3,
	"face_normal": 3,
	"face_sss": 2,
	"hair_gloss": 2,
	"rim": 2,
}

var _is_web := false
var _bridge: Variant = null
var _pending_role := ""
var _role := "shino"
var _tool_id := 0
var _camera_mode := false
var _fly := false
var _fly_pos := Vector3.ZERO
var _fly_keys := {}
var _yaw := 0.0
var _pitch := 0.0
var _height := 1.25
var _span := 1.05
var _turn_deg := 0.0
var _spin := 0.0
var _light_yaw := 0.0
var _backlight := 1.0
var _wind := DEFAULT_WIND.duplicate()
var _motion_idx := 0
var _paused := false
var _collider_dbg := false
var _toon: Dictionary = DEFAULT_TOON.duplicate()
var _camera_initialized := false

var _dragging := false
var _orbiting := false
var _drag_start := Vector2.ZERO
var _drag_tip := Vector2.ZERO
var _state_timer := 0.0

var _camera: Camera3D
var _key_light: DirectionalLight3D
var _fill_light: DirectionalLight3D
var _turntable: Node3D
var _stage_disk: MeshInstance3D
var _model_root: Node3D
var _skeleton: Skeleton3D
var _ez_sim: Node
var _tools: RefCounted
var _debris_root: Node3D
var _overlay: _DragOverlay
var _all_mats: Array[ShaderMaterial] = []
var _outline_mats: Array[ShaderMaterial] = []
var _mat_outlines: Dictionary = {}
var _tear_mats: Array[ShaderMaterial] = []
var _char_height := 1.64


class _DragOverlay extends Control:
	var dragging := false
	var start := Vector2.ZERO
	var tip := Vector2.ZERO
	var is_cut := false

	func _draw() -> void:
		if not dragging or start.distance_to(tip) < 3.0:
			return
		var col := Color(0.28, 0.94, 0.85, 0.92) if is_cut else Color(0.95, 0.74, 0.48, 0.92)
		draw_line(start, tip, Color(0, 0, 0, 0.45), 6.0, true)
		draw_line(start, tip, col, 2.8, true)
		draw_circle(start, 4.0, col)
		draw_circle(tip, 4.5, Color.WHITE)


func _ready() -> void:
	_is_web = OS.has_feature("web")
	if _is_web:
		_bridge = JavaScriptBridge.get_interface("CutBridge")
		get_viewport().msaa_3d = Viewport.MSAA_DISABLED
		Engine.max_fps = 45
	else:
		get_viewport().msaa_3d = Viewport.MSAA_4X

	_setup_studio()
	_setup_overlay()
	get_viewport().size_changed.connect(_update_camera)

	if _is_web:
		_request_actor("shino")
	else:
		_handle_desktop_args()


func _setup_studio() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("16202b")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("dce1ef")
	env.ambient_light_energy = 0.25
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.tonemap_exposure = 1.0

	_camera = Camera3D.new()
	_camera.name = "CartoonLabCamera"
	_camera.environment = env
	_camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	_camera.fov = 38.0
	_camera.near = 0.05
	_camera.far = 30.0
	_camera.current = true
	add_child(_camera)

	# Dark slate gradient backdrop matching Cutting Lab
	var backdrop := MeshInstance3D.new()
	var quad := QuadMesh.new()
	quad.size = Vector2(24.0, 12.0)
	backdrop.mesh = quad
	backdrop.position = Vector3(0.0, 0.0, -7.0)
	backdrop.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var bmat := ShaderMaterial.new()
	var bsh := Shader.new()
	bsh.code = """
shader_type spatial;
render_mode unshaded, cull_disabled;
void fragment(){
	vec2 p = (SCREEN_UV - vec2(0.5, 0.42)) * vec2(1.38, 0.96);
	float halo = exp(-dot(p, p) * 4.4);
	float grain = fract(52.982 * fract(dot(FRAGCOORD.xy, vec2(0.06711, 0.005838)))) - 0.5;
	vec3 rgb = mix(vec3(0.052, 0.072, 0.105), vec3(0.24, 0.30, 0.365), halo) + grain * 0.011;
	ALBEDO = OUTPUT_IS_SRGB ? rgb : pow(rgb, vec3(2.2));
}
"""
	bmat.shader = bsh
	backdrop.material_override = bmat
	_camera.add_child(backdrop)

	# Single key directional light (drives fragment light() toon pass)
	_key_light = DirectionalLight3D.new()
	_key_light.name = "KeyLight"
	_key_light.shadow_enabled = false
	_key_light.light_energy = 1.0
	_key_light.basis = Basis.looking_at(-DEFAULT_KEY_DIR.normalized(), Vector3.UP)
	add_child(_key_light)

	_fill_light = DirectionalLight3D.new()
	_fill_light.name = "FillLight"
	_fill_light.visible = false
	add_child(_fill_light)

	# Turntable root + subtle studio disk floor
	_turntable = Node3D.new()
	_turntable.name = "Turntable"
	add_child(_turntable)

	_stage_disk = MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.62
	cyl.bottom_radius = 0.65
	cyl.height = 0.032
	cyl.radial_segments = 48
	var smat := StandardMaterial3D.new()
	smat.albedo_color = Color(0.11, 0.145, 0.195)
	smat.roughness = 0.65
	smat.metallic = 0.18
	cyl.material = smat
	_stage_disk.mesh = cyl
	_stage_disk.position = Vector3(0.0, -0.016, 0.0)
	_turntable.add_child(_stage_disk)

	var ring := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.605
	torus.outer_radius = 0.618
	torus.rings = 48
	torus.ring_segments = 8
	var rmat := StandardMaterial3D.new()
	rmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	rmat.albedo_color = Color(0.945, 0.74, 0.48, 0.45)
	rmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	torus.material = rmat
	ring.mesh = torus
	ring.position = Vector3(0.0, 0.002, 0.0)
	_turntable.add_child(ring)

	_debris_root = Node3D.new()
	_debris_root.name = "DebrisRoot"
	add_child(_debris_root)


func _setup_overlay() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 5
	add_child(layer)
	_overlay = _DragOverlay.new()
	_overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_overlay)


func _handle_desktop_args() -> void:
	var uargs := OS.get_cmdline_user_args()
	var assets_dir := "D:/Github/output/ezcloth-cartoon-lab/assets"
	var role := "shino"
	var qa_dir := ""
	var i := 0
	while i < uargs.size():
		if uargs[i] == "--role" and i + 1 < uargs.size():
			role = uargs[i + 1]
			i += 2
		elif uargs[i] == "--assets" and i + 1 < uargs.size():
			assets_dir = uargs[i + 1]
			i += 2
		elif uargs[i] == "--qa-capture" and i + 1 < uargs.size():
			qa_dir = uargs[i + 1]
			i += 2
		else:
			i += 1
	var glb_path := assets_dir.path_join(role + ".glb")
	var ez_path := assets_dir.path_join(role + "_ezcloth.json")
	var mf_path := assets_dir.path_join(role + "_manifest.json")
	if not FileAccess.file_exists(glb_path):
		push_error("Missing CC0 GLB: " + glb_path)
		return
	var glb_bytes := FileAccess.get_file_as_bytes(glb_path)
	var ez_d: Variant = JSON.parse_string(FileAccess.get_file_as_string(ez_path)) if FileAccess.file_exists(ez_path) else {}
	var mf_d: Variant = JSON.parse_string(FileAccess.get_file_as_string(mf_path)) if FileAccess.file_exists(mf_path) else {}
	_install_actor(role, glb_bytes, ez_d if ez_d is Dictionary else {}, mf_d if mf_d is Dictionary else {})
	if not qa_dir.is_empty():
		await _run_desktop_qa_capture(assets_dir, qa_dir)
		get_tree().quit(0)


func _run_desktop_qa_capture(assets_dir: String, qa_dir: String) -> void:
	DirAccess.make_dir_recursive_absolute(qa_dir)
	for slug in ACTORS:
		var glb_bytes := FileAccess.get_file_as_bytes(assets_dir.path_join(slug + ".glb"))
		var ez_d: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(assets_dir.path_join(slug + "_ezcloth.json")))
		var mf_d: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(assets_dir.path_join(slug + "_manifest.json")))
		_install_actor(slug, glb_bytes, ez_d, mf_d)
		_framing(true)
		for _f in 12:
			await get_tree().physics_frame
		await RenderingServer.frame_post_draw
		var img_full := get_viewport().get_texture().get_image()
		if img_full != null and not img_full.is_empty():
			img_full.save_png(qa_dir.path_join(slug + "_full.png"))
		# Face closeup
		_yaw = 0.0
		_pitch = 0.0
		_height = _char_height * 0.87
		_span = 0.44
		_update_camera()
		for _f in 6:
			await get_tree().physics_frame
		await RenderingServer.frame_post_draw
		var img_face := get_viewport().get_texture().get_image()
		if img_face != null and not img_face.is_empty():
			img_face.save_png(qa_dir.path_join(slug + "_face.png"))
		var stats: Dictionary = _ez_sim.get_stats() if is_instance_valid(_ez_sim) else {}
		print("QA_CHAR %s h=%.3f hair=%d/%d skirt=%d/%d cols=%d" % [
			slug, _char_height,
			int(stats.get("hairChains", 0)), int(stats.get("hairBones", 0)),
			int(stats.get("skirtChains", 0)), int(stats.get("skirtBones", 0)),
			int(stats.get("collidersTotal", 0)),
		])
		# Exercise interactive tools quickly (tear, cut, pull, water, press, reset)
		var vp_sz := get_viewport().get_visible_rect().size
		_framing(false)
		await get_tree().physics_frame
		_tools.suit_stroke(_camera, vp_sz * Vector2(0.44, 0.56), vp_sz * Vector2(0.56, 0.62))
		_tools.ez_cut_stroke(_camera, vp_sz * Vector2(0.28, 0.24), vp_sz * Vector2(0.72, 0.24))
		_tools.ez_cut_stroke(_camera, vp_sz * Vector2(0.28, 0.36), vp_sz * Vector2(0.72, 0.36))
		_tools.press_begin(_camera, vp_sz * Vector2(0.5, 0.58))
		_tools.water_begin(_camera, vp_sz * Vector2(0.5, 0.50))
		for _f in 28:
			await get_tree().physics_frame
		_tools.press_release()
		_tools.water_release()
		print("QA_TOOLS %s suitCuts=%d ezCuts=%d wet=%.2f" % [slug, _tools.cut_count, _tools.ez_cut_count, _tools.wetness])
		_tools.reset_all()
		_ez_sim.reset_sim()


func _request_actor(id: String) -> void:
	if not ACTORS.has(id) or not _pending_role.is_empty():
		return
	_pending_role = id
	if is_instance_valid(_model_root):
		_cancel_drag()
		_publish(true)
	if _bridge != null:
		_bridge.request(id)


func _clear_actor() -> void:
	if _tools != null:
		_tools.reset_all()
		_tools = null
	if is_instance_valid(_ez_sim):
		_ez_sim.queue_free()
		_ez_sim = null
	if is_instance_valid(_model_root):
		_model_root.queue_free()
		_model_root = null
	_skeleton = null
	_all_mats.clear()
	_outline_mats.clear()
	_mat_outlines.clear()
	_tear_mats.clear()


static func _srgb_to_linear_vec(c: Array) -> Vector3:
	var out := Vector3.ONE
	for i in 3:
		var x := clampf(float(c[i]) if i < c.size() else 0.8, 0.0, 1.0)
		out[i] = x / 12.92 if x <= 0.04045 else pow((x + 0.055) / 1.055, 2.4)
	return out


func _pack_custom0_rest_coords(mi: MeshInstance3D) -> void:
	var src: Mesh = mi.mesh
	if src == null or mi.name.begins_with("SimMesh_"):
		return
	var am := ArrayMesh.new()
	var ovs: Array[Material] = []
	for si in src.get_surface_count():
		ovs.append(mi.get_surface_override_material(si))
		var arr := src.surface_get_arrays(si)
		var fmt: int = src.surface_get_format(si)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		if not verts.is_empty():
			var c0 := PackedFloat32Array()
			c0.resize(verts.size() * 4)
			for i in verts.size():
				var v := verts[i]
				var j := i * 4
				c0[j] = v.x
				c0[j + 1] = v.y
				c0[j + 2] = v.z
				c0[j + 3] = 0.0
			arr[Mesh.ARRAY_CUSTOM0] = c0
			fmt &= ~(Mesh.ARRAY_FORMAT_CUSTOM_MASK << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT)
			fmt |= (Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT)
		am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr, [], {}, fmt)
		var sm := src.surface_get_material(si)
		if sm != null:
			am.surface_set_material(si, sm)
	mi.mesh = am
	for si in ovs.size():
		if ovs[si] != null:
			mi.set_surface_override_material(si, ovs[si])


func _install_actor(id: String, glb_bytes: PackedByteArray, ez_spec: Dictionary, manifest: Dictionary) -> void:
	_clear_actor()
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var err := doc.append_from_buffer(glb_bytes, "", state)
	if err != OK:
		var msg := "캐릭터 GLB 로드 실패 (%d)" % err
		if _bridge != null:
			_bridge.fail(msg)
		push_error(msg)
		return
	var scene := doc.generate_scene(state) as Node3D
	if scene == null:
		if _bridge != null:
			_bridge.fail("캐릭터 씬 생성 실패")
		return

	_role = id
	_model_root = scene
	_turntable.add_child(_model_root)
	_char_height = maxf(1.2, float(manifest.get("height_m", 1.62)))

	var skels := _model_root.find_children("*", "Skeleton3D", true, false)
	if not skels.is_empty():
		_skeleton = skels[0] as Skeleton3D

	# Build material role lookup from manifest
	var mat_info_by_name := {}
	for entry_v in manifest.get("materials", []):
		if entry_v is Dictionary:
			mat_info_by_name[str(entry_v.get("name", ""))] = entry_v

	var fp_arr: Array = manifest.get("face_pivot_local", [0.0, _char_height * 0.87, 0.02])
	var fr_arr: Array = manifest.get("face_ellipsoid_radii", [0.09, 0.11, 0.08])
	var hc_arr: Array = manifest.get("hair_center_local", [0.0, _char_height * 0.89, 0.0])
	var skin_lin := _srgb_to_linear_vec(manifest.get("skin_reveal_srgb", [0.95, 0.80, 0.72]))
	var face_pivot := Vector3(float(fp_arr[0]), float(fp_arr[1]), float(fp_arr[2]))
	var face_radii := Vector3(float(fr_arr[0]), float(fr_arr[1]), float(fr_arr[2]))
	var hair_center := Vector3(float(hc_arr[0]), float(hc_arr[1]), float(hc_arr[2]))

	# Apply cartoon toon shader + outline next_pass + pack CUSTOM0 rest coords
	var meshes := _model_root.find_children("*", "MeshInstance3D", true, false)
	for n in meshes:
		var mi := n as MeshInstance3D
		if mi.mesh == null or mi.name.begins_with("SimMesh_"):
			if mi.name.begins_with("SimMesh_"):
				mi.visible = false
			continue
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_pack_custom0_rest_coords(mi)
		for si in mi.mesh.get_surface_count():
			var orig := mi.mesh.surface_get_material(si)
			var mname := orig.resource_name if orig != null else ""
			var info: Dictionary = mat_info_by_name.get(mname, {})
			var role_str := str(info.get("role", "opaque"))
			var is_face := bool(info.get("is_face", false))
			var is_skin := bool(info.get("is_skin", false))
			var is_hair := bool(info.get("is_hair", false))
			var is_eye := bool(info.get("is_eye_or_detail", false))
			var is_tear := bool(info.get("tearable", false))

			var tex: Texture2D = null
			var col := Color.WHITE
			if orig is BaseMaterial3D:
				tex = (orig as BaseMaterial3D).albedo_texture
				col = (orig as BaseMaterial3D).albedo_color

			if role_str == "alpha_decal":
				var am := ShaderMaterial.new()
				am.shader = SHADER_TOON_ALPHA
				if tex != null:
					am.set_shader_parameter("albedo_tex", tex)
				am.set_shader_parameter("albedo_color", col)
				am.render_priority = 2
				mi.set_surface_override_material(si, am)
				continue

			var sm := ShaderMaterial.new()
			sm.shader = SHADER_TOON
			if tex != null:
				sm.set_shader_parameter("albedo_tex", tex)
			sm.set_shader_parameter("albedo_color", col)
			var need_scissor := is_hair or role_str == "cloth" or is_eye
			var cutoff := 0.35 if is_hair else (0.45 if is_eye else 0.5)
			sm.set_shader_parameter("is_face_surface", is_face)
			sm.set_shader_parameter("is_hair_surface", is_hair)
			sm.set_shader_parameter("is_eye_or_detail", is_eye)
			sm.set_shader_parameter("use_alpha_scissor", need_scissor)
			sm.set_shader_parameter("alpha_scissor", cutoff)
			sm.set_shader_parameter("shadow_tint", Vector3(0.91, 0.78, 0.76) if (is_skin or is_face) else Vector3(0.74, 0.71, 0.84))
			sm.set_shader_parameter("face_pivot_local", face_pivot)
			sm.set_shader_parameter("face_ellipsoid_radii", face_radii)
			sm.set_shader_parameter("hair_center_local", hair_center)
			sm.set_shader_parameter("hair_gloss_enabled", is_hair)
			sm.set_shader_parameter("tearable", is_tear)
			sm.set_shader_parameter("has_custom_rest", true)
			sm.set_shader_parameter("skin_reveal_color", skin_lin)
			sm.set_shader_parameter("key_dir_world", _current_key_dir())
			sm.set_shader_parameter("fill_dir_world", DEFAULT_FILL_DIR.normalized())
			sm.set_shader_parameter("backlight_scale", _backlight)

			if not is_eye:
				var om := ShaderMaterial.new()
				om.shader = SHADER_OUTLINE
				if tex != null:
					om.set_shader_parameter("albedo_tex", tex)
				om.set_shader_parameter("albedo_color", col)
				om.set_shader_parameter("use_alpha_scissor", need_scissor)
				om.set_shader_parameter("alpha_scissor", cutoff)
				om.set_shader_parameter("outline_width_m", 0.0014 if (is_face or is_skin) else 0.0019)
				om.set_shader_parameter("outline_color", Color(0.18, 0.11, 0.11) if (is_skin or is_face) else Color(0.08, 0.06, 0.10))
				om.set_shader_parameter("has_custom_rest", true)
				om.set_shader_parameter("tearable", is_tear)
				sm.next_pass = om
				_outline_mats.append(om)
				_mat_outlines[sm] = om

			mi.set_surface_override_material(si, sm)
			_all_mats.append(sm)
			if is_tear:
				_tear_mats.append(sm)

	# Initialize native/shared MmdEzClothSim
	_ez_sim = EzClothSim.new()
	_model_root.add_child(_ez_sim)
	if _ez_sim.setup(_model_root, ez_spec):
		_ez_sim.apply_config({
			"enabled": true,
			"motionMode": MOTION_MODES[_motion_idx]["id"],
			"armRelaxDeg": 64.0,
			"wind": {
				"strength": _wind[0],
				"azimuth_deg": _wind[1],
				"elevation_deg": _wind[2],
				"gust": _wind[3],
				"freq": _wind[4],
			},
			"debugSimMesh": _collider_dbg,
			"debugBones": false,
			"debugColliders": _collider_dbg,
		})
		_ez_sim.step(1.0 / 60.0)
	else:
		_ez_sim.queue_free()
		_ez_sim = null

	_tools = ClothTools.new()
	_tools.setup(_model_root, _skeleton, _ez_sim, _all_mats, _outline_mats, _tear_mats, _debris_root)

	if not _camera_initialized:
		_camera_initialized = true
		_framing(false)
	else:
		if not _fly:
			_height = _char_height * 0.76
			_span = _char_height * 0.72
		_update_camera()
	_sync_lighting()
	_apply_toon_state()


func _apply_toon_state() -> void:
	var outline_v := int(_toon.get("outline", 1))
	var ink_v := int(_toon.get("ink", 0))
	var cel_v := int(_toon.get("cel", 1))
	var ht_v := int(_toon.get("halftone", 0))
	var fn_v := int(_toon.get("face_normal", 1))
	var sss_v := int(_toon.get("face_sss", 1))
	var hg_v := int(_toon.get("hair_gloss", 1))
	var rim_v := int(_toon.get("rim", 1))

	var ink_thresh := 0.22 if ink_v == 1 else (0.34 if ink_v == 2 else 0.46)
	var ink_str := 0.55 if ink_v == 1 else (0.85 if ink_v == 2 else 1.0)
	var sss_str := 0.0 if sss_v == 0 else (0.12 if sss_v == 1 else 0.28)
	var rim_str := 0.0 if rim_v == 0 else (0.18 if rim_v == 1 else 0.42)
	var rim_lo := 0.74 if rim_v <= 1 else 0.64

	for sm in _all_mats:
		if sm == null:
			continue
		var om: ShaderMaterial = _mat_outlines.get(sm, null)
		if om != null:
			if outline_v == 0:
				sm.next_pass = null
			else:
				sm.next_pass = om
				om.set_shader_parameter("screen_space_mode", outline_v == 2)
				om.set_shader_parameter("outline_width_px", 2.2)
				om.set_shader_parameter("outline_scale", 1.85 if outline_v == 3 else 1.0)
		sm.set_shader_parameter("cel_mode", cel_v)
		sm.set_shader_parameter("halftone_mode", ht_v)
		sm.set_shader_parameter("df_ink_enabled", ink_v > 0)
		sm.set_shader_parameter("df_ink_thresh", ink_thresh)
		sm.set_shader_parameter("df_ink_strength", ink_str)
		sm.set_shader_parameter("rim_enabled", rim_v > 0)
		sm.set_shader_parameter("rim_strength", rim_str)
		sm.set_shader_parameter("rim_lo", rim_lo)
		if bool(sm.get_shader_parameter("is_face_surface")):
			sm.set_shader_parameter("face_normal_mode", fn_v)
			sm.set_shader_parameter("face_normal_blend", 0.0 if fn_v == 0 else 0.88)
			sm.set_shader_parameter("face_light_pitch_flatten", 0.0 if fn_v == 0 else 0.45)
			sm.set_shader_parameter("face_sss_strength", sss_str)
		if bool(sm.get_shader_parameter("is_hair_surface")):
			sm.set_shader_parameter("hair_gloss_enabled", hg_v > 0)
			sm.set_shader_parameter("hair_gloss_toon_step", hg_v != 2)
			sm.set_shader_parameter("hair_gloss_strength", 0.48 if hg_v == 2 else 0.58)


func _current_key_dir() -> Vector3:
	return (Basis(Vector3.UP, deg_to_rad(_light_yaw + _turn_deg)) * DEFAULT_KEY_DIR).normalized()


func _sync_lighting() -> void:
	var kdir := _current_key_dir()
	if _key_light != null:
		_key_light.basis = Basis.looking_at(-kdir, Vector3.UP)
	for mat in _all_mats:
		mat.set_shader_parameter("key_dir_world", kdir)
		mat.set_shader_parameter("backlight_scale", _backlight)


func _update_camera() -> void:
	if _camera == null:
		return
	var aspect := maxf(0.25, get_viewport().get_visible_rect().size.aspect())
	_camera.size = maxf(_span, 0.24 / aspect) if aspect < 1.0 else _span
	_camera.projection = Camera3D.PROJECTION_PERSPECTIVE if _fly else Camera3D.PROJECTION_ORTHOGONAL
	_camera.fov = 38.0
	_camera.rotation = Vector3(-_pitch, _yaw, 0.0)
	_camera.position = _fly_pos if _fly else (Vector3(0.0, _height, 0.0) + _camera.basis.z * 3.5)
	_camera.h_offset = 0.0


func _framing(full: bool) -> void:
	_cancel_drag()
	_fly = false
	_spin = 0.0
	_turn_deg = 0.0
	if _turntable != null:
		_turntable.rotation.y = 0.0
	_yaw = 0.0
	_pitch = 0.08 if full else 0.03
	_height = _char_height * (0.50 if full else 0.76)
	_span = _char_height * (1.16 if full else 0.72)
	_update_camera()
	_sync_lighting()


func _cancel_drag() -> void:
	_fly_keys.clear()
	_dragging = false
	_orbiting = false
	if _overlay != null:
		_overlay.dragging = false
		_overlay.queue_redraw()
	if _tools != null:
		_tools.pull_release()
		_tools.press_release()
		_tools.water_release()


func _set_wind(strength: float, az_deg: float) -> void:
	_wind[0] = clampf(strength, 0.0, 3.0)
	_wind[1] = wrapf(az_deg, -180.0, 180.0)
	if is_instance_valid(_ez_sim):
		_ez_sim.apply_config({
			"wind": {
				"strength": _wind[0],
				"azimuth_deg": _wind[1],
				"elevation_deg": _wind[2],
				"gust": _wind[3],
				"freq": _wind[4],
			}
		})


func _gizmo(cmd: String, val: float = 0.0) -> void:
	match cmd:
		"turn":
			_turn_deg = wrapf(val, -180.0, 180.0)
			if _turntable != null:
				_turntable.rotation_degrees.y = _turn_deg
			_sync_lighting()
		"spin":
			_spin = clampf(val, -90.0, 90.0)
		"yaw":
			_yaw = deg_to_rad(val)
			_update_camera()
		"light":
			_light_yaw = wrapf(val, -180.0, 180.0)
			_sync_lighting()
		"backlight":
			_backlight = clampf(val, 0.0, 3.0)
			_sync_lighting()
		"azimuth":
			_set_wind(_wind[0], val)
		"strength":
			_set_wind(val, _wind[1])
		"fly":
			_cancel_drag()
			_camera_mode = true
			_fly = val > 0.5
			if _fly:
				_fly_pos = Vector3(0.0, _height, 0.0) + _camera.basis.z * (_span * 0.5 / tan(deg_to_rad(19.0)))
			_update_camera()
		"collider":
			_collider_dbg = not _collider_dbg
			if is_instance_valid(_ez_sim):
				_ez_sim.set_collider_debug_enabled(_collider_dbg)
		"motion":
			_motion_idx = (_motion_idx + 1) % MOTION_MODES.size()
			if is_instance_valid(_ez_sim):
				_ez_sim.apply_config({"motionMode": MOTION_MODES[_motion_idx]["id"]})
		"full":
			_framing(true)
		"home":
			_paused = false
			_framing(false)
			_tool_id = 0
			_camera_mode = false
			_light_yaw = 0.0
			_backlight = 1.0
			_wind = DEFAULT_WIND.duplicate()
			_collider_dbg = false
			_toon = DEFAULT_TOON.duplicate()
			_motion_idx = 0
			if _tools != null:
				_tools.reset_all()
			if is_instance_valid(_ez_sim):
				_ez_sim.set_collider_debug_enabled(false)
				_ez_sim.apply_config({
					"motionMode": MOTION_MODES[0]["id"],
					"wind": {"strength": _wind[0], "azimuth_deg": _wind[1], "elevation_deg": _wind[2], "gust": _wind[3], "freq": _wind[4]},
				})
				_ez_sim.reset_sim()
			_sync_lighting()
			_apply_toon_state()


func _publish(busy: bool = false) -> void:
	if _bridge == null:
		return
	var stats: Dictionary = _ez_sim.get_stats() if is_instance_valid(_ez_sim) else {}
	var has_hair := int(stats.get("hairBones", 0)) > 0
	var has_skirt := int(stats.get("skirtBones", 0)) > 0
	var payload := {
		"role": _role,
		"tool": "camera" if _camera_mode else TOOLS[_tool_id],
		"motion": MOTION_MODES[_motion_idx]["label"],
		"collider": _collider_dbg,
		"toon": _toon.duplicate(),
		"hairEz": has_hair,
		"skirtEz": has_skirt,
		"tieEz": false,
		"turn": _turn_deg,
		"spin": _spin,
		"yaw": wrapf(rad_to_deg(_yaw), -180.0, 180.0),
		"pitch": rad_to_deg(_pitch),
		"light": _light_yaw,
		"backlight": _backlight,
		"wind": [_wind[0], _wind[1]],
		"fly": _fly,
		"paused": _paused,
		"busy": busy,
		"cuts": (_tools.cut_count + _tools.ez_cut_count) if _tools != null else 0,
		"wet": _tools.wetness if _tools != null else 0.0,
		"depth": _tools.press_depth if _tools != null else 0.0,
	}
	_bridge.state(JSON.stringify(payload))


func _process(dt: float) -> void:
	if not _is_web or _bridge == null:
		return
	if not _pending_role.is_empty():
		if _bridge.ready:
			var glb_bytes: PackedByteArray = JavaScriptBridge.js_buffer_to_packed_byte_array(_bridge.take())
			var spec_raw := str(_bridge.takeSpec())
			var spec_parsed: Variant = JSON.parse_string(spec_raw)
			var ez_d: Dictionary = spec_parsed.get("ezcloth", {}) if (spec_parsed is Dictionary) else {}
			var mf_d: Dictionary = spec_parsed.get("manifest", {}) if (spec_parsed is Dictionary) else {}
			var target_id := _pending_role
			_pending_role = ""
			_install_actor(target_id, glb_bytes, ez_d, mf_d)
			_publish(false)
		return

	_state_timer += dt
	if _state_timer >= 0.16:
		_state_timer = 0.0
		if _spin != 0.0 or (_tools != null and (_tools.wetness > 0.01 or _tools.press_depth > 0.001)):
			_publish(false)

	if not _bridge.events:
		return
	var events: Variant = JSON.parse_string(str(_bridge.drain()))
	if not (events is Array):
		return
	var vp_sz := get_viewport().get_visible_rect().size
	for e in events:
		if not _pending_role.is_empty():
			break
		var cmd := str(e[0])
		match cmd:
			"shino", "vita", "vivi":
				if _role != cmd:
					_request_actor(cmd)
			"down":
				var p := Vector2(float(e[1]), float(e[2])) * vp_sz
				_begin_pointer(p)
				_publish(false)
			"move":
				var p := Vector2(float(e[1]), float(e[2])) * vp_sz
				_move_pointer(p)
			"up":
				var p := Vector2(float(e[1]), float(e[2])) * vp_sz
				_end_pointer(p)
				_publish(false)
			"cancel":
				_cancel_drag()
				_publish(false)
			"key":
				if _fly and bool(e[2]):
					_fly_keys[str(e[1])] = true
				else:
					_fly_keys.erase(str(e[1]))
			"rotate":
				_yaw -= float(e[1]) * 0.008
				_pitch = clampf(_pitch + float(e[2]) * 0.006, -1.25, 1.25)
				_update_camera()
			"orbit":
				_cancel_drag()
				_orbit_delta(Vector2(float(e[1]), float(e[2])) * vp_sz, float(e[3]))
			"suit", "hair", "pull", "water", "press":
				_cancel_drag()
				_camera_mode = false
				_tool_id = TOOLS.find(cmd)
				_publish(false)
			"cut", "tie":
				_cancel_drag()
				_camera_mode = false
				_tool_id = 1
				_publish(false)
			"camera":
				_cancel_drag()
				_camera_mode = true
				_publish(false)
			"home", "full", "collider", "motion":
				_gizmo(cmd)
				_publish(false)
			"turn", "light", "backlight", "yaw", "azimuth", "strength", "fly", "spin":
				_gizmo(cmd, float(e[1]))
				_publish(false)
			"toon_set":
				var tkey := str(e[1])
				if TOON_MAX.has(tkey):
					_toon[tkey] = clampi(int(round(float(e[2]))), 0, int(TOON_MAX[tkey]))
					_apply_toon_state()
					_publish(false)
			"toon_preset":
				if e[1] is Dictionary:
					var pd: Dictionary = e[1]
					for k in TOON_MAX.keys():
						if pd.has(k):
							_toon[k] = clampi(int(round(float(pd[k]))), 0, int(TOON_MAX[k]))
					_apply_toon_state()
					_publish(false)


func _orbit_delta(delta: Vector2, zoom: float) -> void:
	var sz := get_viewport().get_visible_rect().size
	if _fly:
		_fly_pos = (_fly_pos + _camera.basis * Vector3(-delta.x / maxf(sz.x, 1.0), delta.y / maxf(sz.y, 1.0), log(maxf(zoom, 0.05))) * _span).limit_length(12.0)
		_update_camera()
		return
	_yaw -= delta.x / maxf(sz.x, 1.0) * 4.4
	_height = clampf(_height + delta.y * _camera.size / maxf(sz.y, 1.0), 0.15, _char_height * 1.15)
	_span = clampf(_span * zoom, 0.22, 2.8)
	_update_camera()


func _begin_pointer(p: Vector2) -> void:
	_drag_start = p
	_drag_tip = p
	if _camera_mode or _tools == null:
		_orbiting = true
		return
	match _tool_id:
		0, 1:
			_dragging = true
			_overlay.dragging = true
			_overlay.is_cut = (_tool_id == 1)
			_overlay.start = p
			_overlay.tip = p
			_overlay.queue_redraw()
		3:
			_tools.pull_press(_camera, p)
		4:
			_tools.water_begin(_camera, p)
		5:
			_tools.press_begin(_camera, p)


func _move_pointer(p: Vector2) -> void:
	if _orbiting:
		var d := p - _drag_tip
		_yaw -= d.x * 0.008
		_pitch = clampf(_pitch + d.y * 0.006, -1.25, 1.25)
		_update_camera()
	elif _dragging:
		_overlay.tip = p
		_overlay.queue_redraw()
	elif _tools != null:
		if _tools.pull_held:
			_tools.pull_move(p)
		elif _tools.press_held:
			_tools.press_move(_camera, p)
	_drag_tip = p


func _end_pointer(p: Vector2) -> void:
	_orbiting = false
	if _dragging and _tools != null:
		_dragging = false
		_overlay.dragging = false
		_overlay.queue_redraw()
		if _tool_id == 0:
			_tools.suit_stroke(_camera, _drag_start, p)
		elif _tool_id == 1:
			_tools.ez_cut_stroke(_camera, _drag_start, p)
	if _tools != null:
		_tools.pull_release()
		_tools.press_release()
		_tools.water_release()


func _physics_process(dt: float) -> void:
	if _fly and not _fly_keys.is_empty():
		var mv := Vector3(
			float(_fly_keys.has("D")) - float(_fly_keys.has("A")),
			float(_fly_keys.has("E")) - float(_fly_keys.has("Q")),
			float(_fly_keys.has("S")) - float(_fly_keys.has("W"))
		)
		if mv.length_squared() > 0.0:
			_fly_pos = (_fly_pos + _camera.basis * mv.normalized() * dt * 1.2).limit_length(12.0)
			_update_camera()
	if not _paused and _spin != 0.0 and not _orbiting and not _dragging:
		_turn_deg = wrapf(_turn_deg + _spin * dt, -180.0, 180.0)
		if _turntable != null:
			_turntable.rotation_degrees.y = _turn_deg
		_sync_lighting()
	if not _paused and is_instance_valid(_ez_sim):
		_ez_sim.step(dt)
	if _tools != null:
		_tools.advance(dt, _paused)


func _unhandled_input(event: InputEvent) -> void:
	if _is_web:
		return
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				_begin_pointer(mb.position)
			else:
				_end_pointer(mb.position)
		elif mb.pressed and mb.button_index == MOUSE_BUTTON_WHEEL_UP:
			_span = maxf(0.22, _span * 0.9)
			_update_camera()
		elif mb.pressed and mb.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			_span = minf(2.8, _span / 0.9)
			_update_camera()
	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if mm.button_mask & MOUSE_BUTTON_MASK_LEFT:
			_move_pointer(mm.position)
		elif mm.button_mask & MOUSE_BUTTON_MASK_RIGHT:
			_yaw -= mm.relative.x * 0.008
			_pitch = clampf(_pitch + mm.relative.y * 0.006, -1.25, 1.25)
			_update_camera()
