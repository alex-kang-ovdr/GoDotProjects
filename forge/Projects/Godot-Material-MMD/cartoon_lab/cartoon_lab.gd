extends Node3D
## EzCloth · Cartoon Lab — Public-Experience-Safe (CC0-only) interactive demo.
## Renders VRoid CC0 characters (Sendagaya Shino, Vita, Vivi) with our cel-shaded
## cartoon shader + native MmdEzClothSim (WASM/DLL) and implements the exact CutBridge
## protocol so the EzCloth · Cutting Lab HTML shell works verbatim.

const EzClothSim := preload("res://addons/playforge_material_mmd/runtime/mmd_ezcloth_sim.gd")
const ClothTools := preload("res://cartoon_lab/cartoon_lab_cloth_tools.gd")
const ModelLod := preload("res://cartoon_lab/cartoon_lab_model_lod.gd")
const SHADER_TOON := preload("res://cartoon_lab/cartoon_lab_toon.gdshader")
const SHADER_TOON_OPAQUE := preload("res://cartoon_lab/cartoon_lab_toon_opaque.gdshader")
const SHADER_TOON_ALPHA := preload("res://cartoon_lab/cartoon_lab_toon_alpha.gdshader")
const SHADER_OUTLINE := preload("res://cartoon_lab/cartoon_lab_outline.gdshader")
const SHADER_OUTLINE_OPAQUE := preload("res://cartoon_lab/cartoon_lab_outline_opaque.gdshader")
const SHADER_NOCTURNE_BODY := preload("res://addons/playforge_material_mmd/shaders/nocturne.gdshader")
const SHADER_NOCTURNE_FRINGE := preload("res://addons/playforge_material_mmd/shaders/nocturne_fringe.gdshader")

const ACTORS := ["shino", "vita", "vivi", "firefly", "furina", "kiana_hof", "ellen_campus", "nocturne"]
const TOOLS := ["suit", "hair", "tie", "pull", "water", "press"]
const MOTION_MODES := [
	{"id": "idle_alive", "label": "대기"},
	{"id": "turn_sway", "label": "회전"},
	{"id": "walk_cycle", "label": "워킹"},
	{"id": "jump_bounce", "label": "점프"},
	{"id": "static", "label": "정지"},
]
const BRW_FUN := 6
const BRW_JOY := 7
const BRW_SORROW := 8
const BRW_SURPRISED := 9
const EYE_CLOSE := 12
const EYE_CLOSE_R := 13
const EYE_CLOSE_L := 14
const EYE_JOY := 15
const EYE_SORROW := 18
const EYE_SURPRISED := 19
const MTH_UP := 21
const MTH_DOWN := 22
const MTH_FUN := 25
const MTH_JOY := 26
const MTH_SORROW := 27
const MTH_SURPRISED := 28
const MTH_A := 29
const MTH_I := 30
const MTH_O := 33
const DEFAULT_KEY_DIR := Vector3(0.417574, 0.615661, 0.668265)
const DEFAULT_FILL_DIR := Vector3(-0.519837, 0.422618, -0.742404)
const DEFAULT_WIND := [1.0, 0.0, 8.0, 0.45, 4.2]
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
var _pending_cached := false
var _last_switch_cached := false
var _role := "shino"
const MAX_ACTOR_CACHE_DESKTOP := 8
const MAX_ACTOR_CACHE_MOBILE := 6
var _actor_cache := {}
var _actor_cache_order: Array[String] = []
var _actor_cache_cap := MAX_ACTOR_CACHE_DESKTOP
var _cur_spec_hash := 0
var _cur_arm_relax_deg := 64.0
var _tool_id := 0
var _camera_mode := false
var _yaw := 0.0
var _pitch := 0.0
var _height := 1.25
var _span := 1.05
var _turn_deg := 0.0
var _spin := 0.0
var _light_yaw := 0.0
var _backlight := 1.0
var _gravity_dir := 0
var _gravity_scale := 1.0
var _speed := 1.0
var _cloth_slomo := 1.0
var _view_mode := 0
var _constraint_mode := 0
const DEFAULT_LOD := 1
const VIEW_CYCLE := [0, 1, 3, 2]
const GRAPH_KEYS := ["base", "reference_pose", "bend"]
const GRAPH_PARAMS := ["standard", "stretch", "bend_angle", "min_normal", "min_cm"]
const PART_LABELS := {
	"hair": "헤어",
	"skirt": "치마",
	"cape": "망토",
	"wing": "날개",
	"tail": "꼬리",
	"bangs": "앞머리",
	"curl": "바보털",
	"chestcloth": "가슴리본",
	"handcloth": "손목끈",
	"frontcloth": "앞천",
	"armclothl": "왼팔천",
	"armclothr": "오른팔천",
	"cuffr": "소매",
	"finup": "위지느러미",
	"findown": "아래지느러미",
	"armcloth_r_a": "팔장식A",
	"armcloth_r_b": "팔장식B",
	"armcloth_r_c": "팔장식C",
	"armcloth_r_d": "팔장식D",
	"armcloth_r_e": "팔장식E",
	"tophem": "상의하단",
	"sleeve_l": "왼소매",
	"sleeve_r": "오른소매",
}
var _lod_level := DEFAULT_LOD
var _ez_spec_orig: Dictionary = {}
var _active_graph := "base"
var _graph_part := "hair"
var _graph_return_mode := -1
var _graph_overlay := false
var _graph_revision := 0
var _graph_saved := ""
var _graph_dirty := false
var _graph_labels := {}
var _graph_overrides := {}
var _graph_defaults := {}
var _graph_data := {}
var _wind := DEFAULT_WIND.duplicate()
var _motion_idx := 0
var _paused := false
var _collider_dbg := false
var _toon: Dictionary = DEFAULT_TOON.duplicate()
var _camera_initialized := false
var _assets_dir := "D:/Github/output/ezcloth-cartoon-lab/assets"

var _dragging := false
var _orbiting := false
var _drag_start := Vector2.ZERO
var _drag_tip := Vector2.ZERO
var _state_timer := 0.0
var _state_dirty := false

var _camera: Camera3D
var _key_light: DirectionalLight3D
var _fill_light: DirectionalLight3D
var _turntable: Node3D
var _stage_disk: MeshInstance3D
var _model_root: Node3D
var _skeleton: Skeleton3D
var _ez_sim: Node
var _tools: RefCounted
var _model_lod := ModelLod.new()
var _debris_root: Node3D
var _overlay: _DragOverlay
var _all_mats: Array[ShaderMaterial] = []
var _outline_mats: Array[ShaderMaterial] = []
var _mat_outlines: Dictionary = {}
var _tear_mats: Array[ShaderMaterial] = []
var _char_height := 1.64
var _face_mesh: MeshInstance3D = null
var _face_weights := PackedFloat32Array()
var _eye_l_bi := -1
var _eye_r_bi := -1
var _eye_l_rest := Quaternion.IDENTITY
var _eye_r_rest := Quaternion.IDENTITY
var _eye_l_rgb := Basis.IDENTITY
var _eye_r_rgb := Basis.IDENTITY
var _expr_clock := 0.0
var _react_timer := 0.0
var _gaze_yaw := 0.0
var _gaze_pitch := 0.0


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
		if _bridge != null and bool(_bridge.isMobile):
			_actor_cache_cap = MAX_ACTOR_CACHE_MOBILE
		get_viewport().msaa_3d = Viewport.MSAA_DISABLED
		Engine.max_fps = 45
	else:
		get_viewport().msaa_3d = Viewport.MSAA_4X

	_setup_studio()
	_setup_overlay()
	get_viewport().size_changed.connect(_update_camera)

	if _is_web:
		var init_role := str(_bridge.initialRole) if (_bridge != null and _bridge.initialRole != null) else "shino"
		if not ACTORS.has(init_role):
			init_role = "shino"
		_request_actor(init_role)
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
	_assets_dir = assets_dir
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


func _exit_tree() -> void:
	for k in _actor_cache.keys():
		var entry: Dictionary = _actor_cache[k]
		if entry.get("model_root") != _model_root:
			_free_cached_entry(entry)
	_actor_cache.clear()
	_actor_cache_order.clear()


static func _spec_fingerprint(ez_spec: Dictionary, manifest: Dictionary) -> int:
	return (JSON.stringify(ez_spec) + "|" + JSON.stringify(manifest)).hash()


func _touch_cache_order(id: String) -> void:
	var idx := _actor_cache_order.find(id)
	if idx >= 0:
		_actor_cache_order.remove_at(idx)
	_actor_cache_order.append(id)


func _free_cached_entry(entry: Dictionary) -> void:
	var t: RefCounted = entry.get("tools", null)
	if t != null and t.has_method("dispose"):
		t.dispose()
	var mr: Variant = entry.get("model_root", null)
	if mr != null and is_instance_valid(mr):
		(mr as Node).queue_free()


func _evict_cached_actor(id: String) -> void:
	if not _actor_cache.has(id):
		return
	var entry: Dictionary = _actor_cache[id]
	_actor_cache.erase(id)
	var idx := _actor_cache_order.find(id)
	if idx >= 0:
		_actor_cache_order.remove_at(idx)
	if entry.get("model_root") != _model_root:
		_free_cached_entry(entry)


func _enforce_cache_cap(keep_id: String = "") -> void:
	while _actor_cache_order.size() > _actor_cache_cap:
		var evict_id := ""
		for cid in _actor_cache_order:
			if cid != _role and cid != keep_id:
				evict_id = cid
				break
		if evict_id.is_empty():
			break
		_evict_cached_actor(evict_id)


func _store_active_in_cache() -> void:
	if not is_instance_valid(_model_root) or _role.is_empty():
		return
	_actor_cache[_role] = {
		"model_root": _model_root,
		"skeleton": _skeleton,
		"ez_sim": _ez_sim,
		"tools": _tools,
		"model_lod": _model_lod,
		"all_mats": _all_mats.duplicate(),
		"outline_mats": _outline_mats.duplicate(),
		"mat_outlines": _mat_outlines.duplicate(),
		"tear_mats": _tear_mats.duplicate(),
		"char_height": _char_height,
		"face_mesh": _face_mesh,
		"face_weights": _face_weights.duplicate(),
		"eye_l_bi": _eye_l_bi,
		"eye_r_bi": _eye_r_bi,
		"eye_l_rest": _eye_l_rest,
		"eye_r_rest": _eye_r_rest,
		"eye_l_rgb": _eye_l_rgb,
		"eye_r_rgb": _eye_r_rgb,
		"ez_spec_orig": _ez_spec_orig,
		"arm_relax_deg": _cur_arm_relax_deg,
		"spec_hash": _cur_spec_hash,
		"lod_level": _lod_level,
		"expr_clock": _expr_clock,
	}
	_touch_cache_order(_role)
	_enforce_cache_cap(_role)


func _stash_current_actor() -> void:
	if not is_instance_valid(_model_root):
		return
	_cancel_drag()
	if _tools != null:
		_tools.reset_all()
		_tools.set_active(false)
	if is_instance_valid(_ez_sim):
		_ez_sim.apply_config({
			"debugSimMesh": false,
			"debugBones": false,
			"debugColliders": false,
			"debugParticles": false,
		})
		_ez_sim.set_graph_overlay(false, _graph_part, _active_graph)
	_store_active_in_cache()
	if _model_root.get_parent() == _turntable:
		_turntable.remove_child(_model_root)
	_model_root = null
	_skeleton = null
	_ez_sim = null
	_tools = null
	_model_lod = ModelLod.new()
	_face_mesh = null
	_face_weights = PackedFloat32Array()
	_all_mats.clear()
	_outline_mats.clear()
	_mat_outlines.clear()
	_tear_mats.clear()
	_ez_spec_orig = {}
	_active_graph = "base"
	_graph_part = "hair"
	_graph_return_mode = -1
	_graph_overlay = false
	_graph_revision = 0
	_graph_saved = ""
	_graph_dirty = false
	_graph_labels.clear()
	_graph_overrides.clear()
	_graph_defaults.clear()
	_graph_data.clear()
	_enforce_cache_cap("")


func _activate_cached_actor(id: String, ez_spec: Dictionary, manifest: Dictionary) -> bool:
	if not _actor_cache.has(id):
		return false
	var entry: Dictionary = _actor_cache[id]
	var mr: Variant = entry.get("model_root", null)
	if mr == null or not is_instance_valid(mr):
		_evict_cached_actor(id)
		return false
	var next_hash := _spec_fingerprint(ez_spec, manifest)
	if int(entry.get("spec_hash", 0)) != next_hash:
		_evict_cached_actor(id)
		return false
	if _role == id and _model_root == mr:
		_init_graph_state()
		_push_graphs_to_sim()
		_last_switch_cached = true
		return true

	var target_lod := _lod_level
	_stash_current_actor()
	_actor_cache.erase(id)
	_role = id
	_model_root = mr as Node3D
	_turntable.add_child(_model_root)
	_skeleton = entry.get("skeleton", null)
	_ez_sim = entry.get("ez_sim", null)
	_tools = entry.get("tools", null)
	_model_lod = entry.get("model_lod", ModelLod.new())
	_all_mats = entry.get("all_mats", [])
	_outline_mats = entry.get("outline_mats", [])
	_mat_outlines = entry.get("mat_outlines", {})
	_tear_mats = entry.get("tear_mats", [])
	_char_height = float(entry.get("char_height", 1.62))
	_face_mesh = entry.get("face_mesh", null)
	_face_weights = entry.get("face_weights", PackedFloat32Array())
	_eye_l_bi = int(entry.get("eye_l_bi", -1))
	_eye_r_bi = int(entry.get("eye_r_bi", -1))
	_eye_l_rest = entry.get("eye_l_rest", Quaternion.IDENTITY)
	_eye_r_rest = entry.get("eye_r_rest", Quaternion.IDENTITY)
	_eye_l_rgb = entry.get("eye_l_rgb", Basis.IDENTITY)
	_eye_r_rgb = entry.get("eye_r_rgb", Basis.IDENTITY)
	_ez_spec_orig = entry.get("ez_spec_orig", {})
	_cur_arm_relax_deg = float(entry.get("arm_relax_deg", 64.0))
	_cur_spec_hash = next_hash
	_lod_level = int(entry.get("lod_level", DEFAULT_LOD))
	_expr_clock = float(entry.get("expr_clock", 0.0))
	_react_timer = 0.0
	_gaze_yaw = 0.0
	_gaze_pitch = 0.0
	if _tools != null:
		_tools.set_active(true)
	if _lod_level != target_lod:
		_set_lod_level(target_lod)
	if is_instance_valid(_ez_sim):
		_ez_sim.apply_config({
			"enabled": true,
			"useNativeSolver": true,
			"motionMode": MOTION_MODES[_motion_idx]["id"],
			"armRelaxDeg": _cur_arm_relax_deg,
			"gravityDir": _gravity_dir,
			"gravityScale": _gravity_scale,
			"clothSlomo": _cloth_slomo,
			"constraintMode": _constraint_mode,
			"wind": {
				"strength": _wind[0],
				"azimuth_deg": _wind[1],
				"elevation_deg": _wind[2],
				"gust": _wind[3],
				"freq": _wind[4],
			},
			"debugSimMesh": _collider_dbg or _view_mode == 1,
			"debugBones": _view_mode == 2,
			"debugColliders": _collider_dbg or _view_mode == 3,
			"debugParticles": _view_mode == 3,
		})
		_ez_sim.reset_sim()
	_init_graph_state()
	_push_graphs_to_sim()
	if is_instance_valid(_ez_sim):
		_ez_sim.step(1.0 / 60.0)
	if not _camera_initialized:
		_camera_initialized = true
		_framing(false)
	else:
		_height = _char_height * 0.76
		_span = _char_height * 0.72
		_update_camera()
	_sync_lighting()
	_apply_toon_state()
	_last_switch_cached = true
	_store_active_in_cache()
	return true


func _request_actor(id: String) -> void:
	if not ACTORS.has(id) or not _pending_role.is_empty():
		return
	_pending_role = id
	if _actor_cache.has(id) and is_instance_valid(_actor_cache[id].get("model_root", null)):
		_pending_cached = true
		_cancel_drag()
		if _bridge != null:
			_bridge.requestSettings(id)
		return
	_pending_cached = false
	if is_instance_valid(_model_root):
		_cancel_drag()
		_publish(true)
	if _bridge != null:
		_bridge.request(id)


func _reload_actor_fresh(id: String) -> void:
	if not ACTORS.has(id) or not _pending_role.is_empty():
		return
	_evict_cached_actor(id)
	_pending_role = id
	_pending_cached = false
	if is_instance_valid(_model_root):
		_cancel_drag()
		_publish(true)
	if _bridge != null:
		_bridge.requestFresh(id)


func _clear_actor() -> void:
	if _tools != null:
		_tools.dispose()
		_tools = null
	if is_instance_valid(_ez_sim):
		_ez_sim.queue_free()
		_ez_sim = null
	if is_instance_valid(_model_root):
		_model_root.queue_free()
		_model_root = null
	_skeleton = null
	_face_mesh = null
	_face_weights = PackedFloat32Array()
	_eye_l_bi = -1
	_eye_r_bi = -1
	_eye_l_rest = Quaternion.IDENTITY
	_eye_r_rest = Quaternion.IDENTITY
	_eye_l_rgb = Basis.IDENTITY
	_eye_r_rgb = Basis.IDENTITY
	_expr_clock = 0.0
	_react_timer = 0.0
	_gaze_yaw = 0.0
	_gaze_pitch = 0.0
	_ez_spec_orig = {}
	_active_graph = "base"
	_graph_part = "hair"
	_graph_return_mode = -1
	_graph_overlay = false
	_graph_revision = 0
	_graph_saved = ""
	_graph_dirty = false
	_graph_labels.clear()
	_graph_overrides.clear()
	_graph_defaults.clear()
	_graph_data.clear()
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
	var src_am := src as ArrayMesh
	var bs_count: int = src_am.get_blend_shape_count() if src_am != null else 0
	var am := ArrayMesh.new()
	if bs_count > 0:
		am.blend_shape_mode = src_am.blend_shape_mode
		for bsi in bs_count:
			am.add_blend_shape(src_am.get_blend_shape_name(bsi))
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
		var bsa: Array = src_am.surface_get_blend_shape_arrays(si) if bs_count > 0 else []
		am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr, bsa, {}, fmt)
		var sm := src.surface_get_material(si)
		if sm != null:
			am.surface_set_material(si, sm)
	mi.mesh = am
	for si in ovs.size():
		if ovs[si] != null:
			mi.set_surface_override_material(si, ovs[si])


func _install_actor(id: String, glb_bytes: PackedByteArray, ez_spec: Dictionary, manifest: Dictionary) -> void:
	if _actor_cache.has(id) and _activate_cached_actor(id, ez_spec, manifest):
		return
	var target_lod := _lod_level
	if is_instance_valid(_model_root):
		if id != _role:
			_stash_current_actor()
		else:
			_evict_cached_actor(id)
			_clear_actor()
	_model_lod = ModelLod.new()
	_cur_spec_hash = _spec_fingerprint(ez_spec, manifest)
	_cur_arm_relax_deg = float(manifest.get("arm_relax_deg", 64.0))
	_last_switch_cached = false
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var import_flags := GLTFDocument.IMPORT_FLAG_FORCE_DISABLE_MESH_COMPRESSION if id == "nocturne" else 0
	var err := doc.append_from_buffer(glb_bytes, "", state, import_flags)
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

	# Center character on the turntable before EzCloth setup (some MMD GLBs have non-zero Hips Z).
	var off_x := 0.0
	var off_z := 0.0
	var ro_xz_v: Variant = manifest.get("root_offset_xz", null)
	if ro_xz_v is Array and (ro_xz_v as Array).size() >= 2:
		off_x = float((ro_xz_v as Array)[0])
		off_z = float((ro_xz_v as Array)[1])
	elif _skeleton != null:
		var bmap_c: Dictionary = ez_spec.get("bodyBoneMap", {}) if ez_spec.get("bodyBoneMap") is Dictionary else {}
		var hips_bi := _skeleton.find_bone(str(bmap_c.get("Hips", "Hips")))
		if hips_bi >= 0:
			var hips_pos := _skeleton.get_bone_global_rest(hips_bi).origin
			if absf(hips_pos.x) > 0.03 or absf(hips_pos.z) > 0.03:
				off_x = -hips_pos.x
				off_z = -hips_pos.z
	_model_root.position = Vector3(off_x, 0.0, off_z)

	var is_nocturne := (id == "nocturne") or str(manifest.get("shader_mode", "")) == "nocturne"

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

	# Apply cartoon toon shader + outline next_pass + pack CUSTOM0 rest coords (skip for Nocturne custom vertex attribs)
	var meshes := _model_root.find_children("*", "MeshInstance3D", true, false)
	for n in meshes:
		var mi := n as MeshInstance3D
		if mi.mesh == null or mi.name.begins_with("SimMesh_"):
			if mi.name.begins_with("SimMesh_"):
				mi.visible = false
			continue
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if is_nocturne:
			var nsh: Shader = SHADER_NOCTURNE_FRINGE if str(mi.name) == "Nocturne_Fringe" else (SHADER_NOCTURNE_BODY if str(mi.name) == "Nocturne_Body" else null)
			if nsh != null:
				var nmat := ShaderMaterial.new()
				nmat.shader = nsh
				for si in mi.mesh.get_surface_count():
					mi.set_surface_override_material(si, nmat)
			continue
		_pack_custom0_rest_coords(mi)
		if _face_mesh == null and mi.get_blend_shape_count() >= 34:
			_face_mesh = mi
			_face_weights = PackedFloat32Array()
			_face_weights.resize(mi.get_blend_shape_count())
			_face_weights.fill(0.0)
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

			var alpha_mode := str(info.get("alpha_mode", "opaque")).to_lower()
			var need_scissor := (alpha_mode == "mask" or alpha_mode == "scissor") or (is_hair and alpha_mode != "opaque") or (role_str == "cloth")
			if not bool(manifest.get("research_only", false)):
				need_scissor = is_hair or role_str == "cloth" or is_eye
			var cutoff := float(info.get("alpha_scissor", 0.0))
			if cutoff <= 0.001:
				cutoff = 0.35 if is_hair else (0.45 if is_eye else 0.5)
			var is_double_sided := bool(info.get("double_sided", false))
			var is_opaque_fast := (not need_scissor) and (not is_tear) and (not (bool(manifest.get("research_only", false)) and is_double_sided))
			var sm := ShaderMaterial.new()
			sm.shader = SHADER_TOON_OPAQUE if is_opaque_fast else SHADER_TOON
			if tex != null:
				sm.set_shader_parameter("albedo_tex", tex)
			sm.set_shader_parameter("albedo_color", col)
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

			var has_outline := bool(info.get("has_outline", not is_eye))
			if has_outline:
				var om := ShaderMaterial.new()
				om.shader = SHADER_OUTLINE_OPAQUE if is_opaque_fast else SHADER_OUTLINE
				if not is_opaque_fast:
					if tex != null:
						om.set_shader_parameter("albedo_tex", tex)
					om.set_shader_parameter("albedo_color", col)
					om.set_shader_parameter("use_alpha_scissor", need_scissor)
					om.set_shader_parameter("alpha_scissor", cutoff)
					om.set_shader_parameter("tearable", is_tear)
				om.set_shader_parameter("outline_width_m", 0.0014 if (is_face or is_skin) else 0.0019)
				om.set_shader_parameter("outline_color", Color(0.18, 0.11, 0.11) if (is_skin or is_face) else Color(0.08, 0.06, 0.10))
				om.set_shader_parameter("has_custom_rest", true)
				sm.next_pass = om
				_outline_mats.append(om)
				_mat_outlines[sm] = om

			mi.set_surface_override_material(si, sm)
			_all_mats.append(sm)
			if is_tear:
				_tear_mats.append(sm)

	# Initialize native/shared MmdEzClothSim
	_ez_spec_orig = ez_spec.duplicate(true)
	_ez_sim = EzClothSim.new()
	_model_root.add_child(_ez_sim)
	if _ez_sim.setup(_model_root, ez_spec):
		_ez_sim.apply_config({
			"enabled": true,
			"useNativeSolver": true,
			"motionMode": MOTION_MODES[_motion_idx]["id"],
			"armRelaxDeg": _cur_arm_relax_deg,
			"gravityDir": _gravity_dir,
			"gravityScale": _gravity_scale,
			"clothSlomo": _cloth_slomo,
			"constraintMode": _constraint_mode,
			"wind": {
				"strength": _wind[0],
				"azimuth_deg": _wind[1],
				"elevation_deg": _wind[2],
				"gust": _wind[3],
				"freq": _wind[4],
			},
			"debugSimMesh": _collider_dbg or _view_mode == 1,
			"debugBones": _view_mode == 2,
			"debugColliders": _collider_dbg or _view_mode == 3,
			"debugParticles": _view_mode == 3,
		})
		_ez_sim.step(1.0 / 60.0)
	else:
		_ez_sim.queue_free()
		_ez_sim = null

	_lod_level = 0
	_tools = ClothTools.new()
	_tools.setup(_model_root, _skeleton, _ez_sim, _all_mats, _outline_mats, _tear_mats, _debris_root)
	_model_lod.bind(_model_root, id, _assets_dir.path_join("cartoon_lab_lod.res"))
	_set_lod_level(target_lod)
	_init_graph_state()
	_push_graphs_to_sim()
	if is_instance_valid(_ez_sim):
		_ez_sim.step(1.0 / 60.0)

	if _skeleton != null:
		var bmap_v: Variant = ez_spec.get("bodyBoneMap", {})
		var bmap: Dictionary = bmap_v if bmap_v is Dictionary else {}
		_eye_l_bi = _skeleton.find_bone(str(bmap.get("L_Eye", "J_Adj_L_FaceEye")))
		_eye_r_bi = _skeleton.find_bone(str(bmap.get("R_Eye", "J_Adj_R_FaceEye")))
		if _eye_l_bi >= 0:
			_eye_l_rest = _skeleton.get_bone_rest(_eye_l_bi).basis.get_rotation_quaternion().normalized()
			_eye_l_rgb = _skeleton.get_bone_global_rest(_eye_l_bi).basis.orthonormalized()
		if _eye_r_bi >= 0:
			_eye_r_rest = _skeleton.get_bone_rest(_eye_r_bi).basis.get_rotation_quaternion().normalized()
			_eye_r_rgb = _skeleton.get_bone_global_rest(_eye_r_bi).basis.orthonormalized()

	if not _camera_initialized:
		_camera_initialized = true
		_framing(false)
	else:
		_height = _char_height * 0.76
		_span = _char_height * 0.72
		_update_camera()
	_sync_lighting()
	_apply_toon_state()
	_store_active_in_cache()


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
	return (Basis(Vector3.UP, deg_to_rad(_light_yaw)) * DEFAULT_KEY_DIR).normalized()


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
	_camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	_camera.fov = 38.0
	_camera.rotation = Vector3(-_pitch, _yaw, 0.0)
	_camera.position = Vector3(0.0, _height, 0.0) + _camera.basis.z * 3.5
	_camera.h_offset = 0.0


func _framing(full: bool) -> void:
	_cancel_drag()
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
	_dragging = false
	_orbiting = false
	if _overlay != null:
		_overlay.dragging = false
		_overlay.queue_redraw()
	if _tools != null:
		_tools.pull_release()
		_tools.press_release()
		_tools.water_release()


func _sync_wind_to_sim() -> void:
	if is_instance_valid(_ez_sim):
		_ez_sim.apply_config({
			"gravityDir": _gravity_dir,
			"gravityScale": _gravity_scale,
			"wind": {
				"strength": _wind[0],
				"azimuth_deg": _wind[1],
				"elevation_deg": _wind[2],
				"gust": _wind[3],
				"freq": _wind[4],
			}
		})


func _set_wind(strength: float, az_deg: float) -> void:
	_wind[0] = clampf(strength, 0.0, 3.0)
	_wind[1] = wrapf(az_deg, -180.0, 180.0)
	_sync_wind_to_sim()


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
		"gravity_dir":
			_gravity_dir = clampi(int(round(val)), 0, 5)
			_sync_wind_to_sim()
		"gravity_scale":
			_gravity_scale = clampf(val, 0.0, 2.0)
			_sync_wind_to_sim()
		"speed":
			_speed = clampf(val, 0.25, 2.0)
		"cloth_slomo":
			_cloth_slomo = clampf(val, 0.05, 1.0)
			if is_instance_valid(_ez_sim):
				_ez_sim.set_cloth_slomo(_cloth_slomo)
		"view_mode":
			var idx := VIEW_CYCLE.find(_view_mode)
			var next_vm: int = VIEW_CYCLE[(idx + 1) % VIEW_CYCLE.size()]
			_graph_return_mode = -1
			_graph_overlay = false
			_view_mode = next_vm
			_apply_view_mode()
		"constraint_mode":
			_graph_overlay = false
			_constraint_mode = (_constraint_mode + 1) % 5
			if is_instance_valid(_ez_sim):
				_ez_sim.set_constraint_mode(_constraint_mode)
		"lod":
			_set_lod_level((_lod_level + 1) % 3)
		"collider":
			_collider_dbg = not _collider_dbg
			_apply_view_mode()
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
			_gravity_dir = 0
			_gravity_scale = 1.0
			_speed = 1.0
			_cloth_slomo = 1.0
			_view_mode = 0
			_graph_return_mode = -1
			_graph_overlay = false
			_constraint_mode = 0
			_active_graph = "base"
			_graph_part = str(_graph_labels.keys()[0]) if not _graph_labels.is_empty() else "hair"
			if _tools != null:
				_tools.reset_all()
			if is_instance_valid(_ez_sim):
				_ez_sim.reset_sim()
			_reset_all_graphs()
			_set_lod_level(DEFAULT_LOD)
			_wind = DEFAULT_WIND.duplicate()
			_collider_dbg = false
			_toon = DEFAULT_TOON.duplicate()
			_motion_idx = 0
			if is_instance_valid(_ez_sim):
				_ez_sim.apply_config({
					"motionMode": MOTION_MODES[0]["id"],
					"gravityDir": _gravity_dir,
					"gravityScale": _gravity_scale,
					"clothSlomo": _cloth_slomo,
					"constraintMode": _constraint_mode,
					"debugSimMesh": false,
					"debugBones": false,
					"debugColliders": false,
					"debugParticles": false,
					"wind": {"strength": _wind[0], "azimuth_deg": _wind[1], "elevation_deg": _wind[2], "gust": _wind[3], "freq": _wind[4]},
				})
				_ez_sim.set_graph_overlay(false, _graph_part, _active_graph)
				_ez_sim.reset_sim()
			_sync_lighting()
			_apply_toon_state()


func _apply_view_mode() -> void:
	if not is_instance_valid(_ez_sim):
		return
	if _view_mode != 1:
		_graph_overlay = false
	_ez_sim.apply_config({
		"debugSimMesh": _collider_dbg or _view_mode == 1,
		"debugBones": _view_mode == 2,
		"debugColliders": _collider_dbg or _view_mode == 3,
		"debugParticles": _view_mode == 3,
	})
	_push_graphs_to_sim()


static func _canonical_graph_key(k: String) -> String:
	return "reference_pose" if k == "distance" else k


static func _validate_curve(curve: Variant) -> bool:
	if not (curve is Dictionary) or not (curve.get("points") is Array):
		return false
	var pts: Array = curve["points"]
	if pts.size() < 3 or pts.size() > 5:
		return false
	var prev := -1.0
	for p in pts:
		if not (p is Dictionary):
			return false
		for axis in ["x", "y"]:
			var tv := typeof(p.get(axis))
			if tv != TYPE_FLOAT and tv != TYPE_INT:
				return false
			var fv := float(p[axis])
			if not is_finite(fv) or fv < 0.0 or fv > 1.0:
				return false
		if float(p["x"]) - prev < 0.029:
			return false
		prev = float(p["x"])
	return float(pts[0]["x"]) == 0.0 and float(pts[-1]["x"]) == 1.0


func _authored_bend_preview(pid: String) -> Dictionary:
	var orig_parts: Dictionary = _ez_spec_orig.get("parts", {}) if _ez_spec_orig.get("parts") is Dictionary else {}
	var pd: Dictionary = orig_parts.get(pid, {}) if orig_parts.get(pid) is Dictionary else {}
	var pc: Dictionary = pd.get("paramCurves", {}) if pd.get("paramCurves") is Dictionary else {}
	var raw_v: Variant = pc.get("bend_stiffness", {})
	var raw: Dictionary = raw_v if raw_v is Dictionary else {}
	var y_min := float(raw.get("y_min", 0.44 if pid == "hair" else 0.35))
	var y_max := float(raw.get("y_max", 1.0))
	var pts_in: Variant = raw.get("points", [])
	var pts_out: Array = []
	if pts_in is Array and (pts_in as Array).size() >= 3:
		for p in pts_in:
			if p is Dictionary and pts_out.size() < 5:
				pts_out.append({
					"x": clampf(float(p.get("x", 0.0)), 0.0, 1.0),
					"y": clampf(lerpf(y_min, y_max, clampf(float(p.get("y", 1.0)), 0.0, 1.0)), 0.0, 1.0),
				})
	if pts_out.size() < 3:
		pts_out = [{"x": 0.0, "y": 1.0}, {"x": 0.5, "y": 1.0}, {"x": 1.0, "y": 1.0}]
	return {"y_min": 0.0, "y_max": 1.0, "points": pts_out}


func _init_graph_state() -> void:
	_graph_labels.clear()
	_graph_overrides.clear()
	_graph_defaults.clear()
	_graph_data.clear()
	_graph_return_mode = -1
	_graph_overlay = false
	if is_instance_valid(_ez_sim):
		var present: PackedStringArray = _ez_sim.get_part_ids()
		for pid in ["hair", "skirt"]:
			if present.has(pid):
				_graph_labels[pid] = str(PART_LABELS.get(pid, pid))
		for pid_raw in present:
			var pid := str(pid_raw)
			if not _graph_labels.has(pid):
				_graph_labels[pid] = str(PART_LABELS.get(pid, pid))
	for pid_v in _graph_labels.keys():
		var pid := str(pid_v)
		var dp: Dictionary = _ez_sim.get_part_default_params(pid) if is_instance_valid(_ez_sim) else {}
		_graph_defaults[pid] = {
			"standard": float(dp.get("stiffness", 0.85 if pid == "hair" else 0.88)),
			"stretch": float(dp.get("stretch_stiffness", 0.92 if pid == "hair" else 0.94)),
			"bend_angle": float(dp.get("bend_max_angle_deg", 95.0 if pid == "hair" else 110.0)),
			"min_normal": bool(dp.get("use_min_normal_dist", false)),
			"min_cm": null,
			"base": {"y_min": 0.0, "y_max": 1.0, "points": [{"x": 0.0, "y": 1.0}, {"x": 0.5, "y": 0.999}, {"x": 1.0, "y": 0.999}]},
			"reference_pose": _ez_sim.get_part_authored_range_preview(pid) if is_instance_valid(_ez_sim) else {"y_min": 0.0, "y_max": 1.0, "points": [{"x": 0.0, "y": 0.0}, {"x": 0.5, "y": 1.0}, {"x": 1.0, "y": 1.0}]},
			"bend": _authored_bend_preview(pid),
		}
		_graph_overrides[pid] = {}
	_graph_part = str(_graph_labels.keys()[0]) if not _graph_labels.is_empty() else "hair"
	_active_graph = "base"
	_refresh_graph_data()
	_mark_graphs_saved()
	if _is_web and _bridge != null:
		var saved_json := str(_bridge.loadGraphs(_role))
		if not saved_json.is_empty() and saved_json != "{}":
			_restore_graphs(saved_json)
			_mark_graphs_saved()


func _refresh_graph_data() -> void:
	_graph_revision += 1
	_graph_data = {}
	for pid_v in _graph_labels.keys():
		var pid := str(pid_v)
		var def: Dictionary = _graph_defaults[pid]
		var ov: Dictionary = _graph_overrides[pid]
		var entry := {}
		for param in GRAPH_PARAMS:
			entry[param] = ov.get(param, def[param])
		for gk in GRAPH_KEYS:
			var cv: Dictionary = ov.get(gk, def[gk])
			entry[gk] = cv.duplicate(true)
		_graph_data[pid] = entry
	_graph_dirty = JSON.stringify(_graph_data) != _graph_saved


func _mark_graphs_saved() -> void:
	_graph_saved = JSON.stringify(_graph_data)
	_graph_dirty = false


func _restore_graphs(json: String) -> void:
	var stored: Variant = JSON.parse_string(json)
	if not (stored is Dictionary):
		return
	var d: Dictionary = stored
	for pid_v in _graph_labels.keys():
		var pid := str(pid_v)
		if not (d.get(pid) is Dictionary):
			continue
		var entry: Dictionary = d[pid]
		for param in GRAPH_PARAMS:
			if entry.has(param):
				_apply_graph_change("ez_" + param + "_set", {"part": pid, "value": entry[param]})
		for gk in GRAPH_KEYS:
			if entry.has(gk):
				_apply_graph_change("ez_curve_set", {"part": pid, "graph": gk, "curve": entry[gk]})
	_graph_part = str(_graph_labels.keys()[0]) if not _graph_labels.is_empty() else "hair"
	_active_graph = "base"
	_refresh_graph_data()


func _reset_all_graphs() -> void:
	for pid_v in _graph_labels.keys():
		_graph_overrides[str(pid_v)] = {}
	_refresh_graph_data()
	_push_graphs_to_sim()


func _apply_graph_change(cmd: String, msg: Dictionary) -> bool:
	var target := str(msg.get("part", ""))
	var key := _canonical_graph_key(str(msg.get("graph", "")))
	var selected := _canonical_graph_key(str(msg.get("activeGraph", _active_graph)))
	if not (selected in GRAPH_KEYS) or (target != "all" and not _graph_labels.has(target)):
		return false
	match cmd:
		"ez_min_normal_set":
			if typeof(msg.get("value")) != TYPE_BOOL:
				return false
		"ez_min_cm_set", "ez_bend_angle_set":
			var tv := typeof(msg.get("value"))
			if (tv != TYPE_FLOAT and tv != TYPE_INT) or not is_finite(float(msg["value"])):
				return false
			var fv := float(msg["value"])
			if cmd == "ez_min_cm_set":
				if fv < 0.0 or fv > 10.0:
					return false
			elif fv < 1.0 or fv > 180.0:
				return false
		"ez_standard_set", "ez_stretch_set":
			var tv2 := typeof(msg.get("value"))
			if (tv2 != TYPE_FLOAT and tv2 != TYPE_INT) or not is_finite(float(msg["value"])):
				return false
			var fv2 := float(msg["value"])
			if fv2 < 0.0 or fv2 > 1.0:
				return false
		"ez_curve_set":
			if not (key in GRAPH_KEYS) or not _validate_curve(msg.get("curve")):
				return false
		"ez_curve_reset":
			if not (key in ["all", "graphs"]) and not (key in GRAPH_PARAMS) and not (key in GRAPH_KEYS):
				return false
		"ez_curve_select":
			pass
		_:
			return false
	for pid_v in _graph_labels.keys():
		var pid := str(pid_v)
		if pid != target and target != "all":
			continue
		var def: Dictionary = _graph_defaults[pid]
		var next: Dictionary = (_graph_overrides[pid] as Dictionary).duplicate(true)
		if cmd in ["ez_min_cm_set", "ez_min_normal_set", "ez_bend_angle_set"]:
			var param := cmd.trim_prefix("ez_").trim_suffix("_set")
			var val: Variant = msg["value"]
			var def_v: Variant = def[param]
			if param == "min_normal":
				if bool(val) == bool(def_v):
					next.erase(param)
				else:
					next[param] = bool(val)
			elif def_v != null and is_equal_approx(float(val), float(def_v)):
				next.erase(param)
			else:
				next[param] = float(val)
		elif cmd in ["ez_standard_set", "ez_stretch_set"]:
			var param_s := "standard" if cmd == "ez_standard_set" else "stretch"
			var fv_s := float(msg["value"])
			if is_equal_approx(fv_s, float(def[param_s])):
				next.erase(param_s)
			else:
				next[param_s] = fv_s
		elif cmd == "ez_curve_set":
			next[key] = {"points": (msg["curve"]["points"] as Array).duplicate(true), "y_min": 0.0, "y_max": 1.0}
		elif cmd == "ez_curve_reset":
			if key == "all":
				next.clear()
			elif key == "graphs":
				for gk in GRAPH_KEYS:
					next.erase(gk)
				for param_r in ["bend_angle", "min_normal", "min_cm"]:
					next.erase(param_r)
			else:
				next.erase(key)
				if key == "bend":
					next.erase("bend_angle")
				if key == "reference_pose":
					next.erase("min_normal")
					next.erase("min_cm")
		_graph_overrides[pid] = next
	_graph_part = target
	_active_graph = selected
	_refresh_graph_data()
	_push_graphs_to_sim()
	return true


func _push_graphs_to_sim() -> void:
	if not is_instance_valid(_ez_sim) or _graph_labels.is_empty():
		return
	var parts_cfg := {}
	for pid_v in _graph_labels.keys():
		var pid := str(pid_v)
		var def: Dictionary = _graph_defaults[pid]
		var ov: Dictionary = _graph_overrides[pid]
		var params_out := {
			"stiffness": float(ov.get("standard", def["standard"])),
			"stretch_stiffness": float(ov.get("stretch", def["stretch"])),
			"bend_max_angle_deg": float(ov.get("bend_angle", def["bend_angle"])),
			"use_min_normal_dist": bool(ov.get("min_normal", def["min_normal"])),
		}
		var base_cv: Dictionary = (ov["base"] as Dictionary).duplicate(true) if ov.has("base") else {}
		var travel_cv: Dictionary = (ov["reference_pose"] as Dictionary).duplicate(true) if ov.has("reference_pose") else {}
		var bend_cv: Dictionary = (ov["bend"] as Dictionary).duplicate(true) if ov.has("bend") else {}
		var preview: Array = []
		if _graph_overlay and (_graph_part == "all" or _graph_part == pid):
			if _active_graph == "bend":
				var bsrc: Dictionary = _graph_data[pid]["bend"]
				for i in 33:
					var t := float(i) / 32.0
					preview.append(1.0 - clampf(EzClothSim._eval_smoothstep_curve(t, bsrc), 0.0, 1.0))
			elif _active_graph == "base" and ov.has("base"):
				var csrc: Dictionary = ov["base"]
				for i in 33:
					var t := float(i) / 32.0
					preview.append(1.0 - clampf(EzClothSim._eval_smoothstep_curve(t, csrc), 0.0, 1.0))
		parts_cfg[pid] = {
			"params": params_out,
			"graphBaseCurve": base_cv,
			"graphTravelCmCurve": travel_cv,
			"graphBendCurve": bend_cv,
			"minNormalSlackCm": ov.get("min_cm", null),
			"heatPreview": preview,
		}
	_ez_sim.apply_config({"parts": parts_cfg})
	_ez_sim.set_graph_overlay(_graph_overlay, _graph_part, _active_graph)


func _set_lod_level(level: int) -> bool:
	var lv := clampi(level, 0, 2)
	if lv == _lod_level:
		return true
	var ok_m: bool = _model_lod.apply(lv)
	if _tools != null and _tools.has_method("sync_mesh_lod"):
		_tools.sync_mesh_lod()
	var ok_s := true
	if is_instance_valid(_ez_sim):
		ok_s = bool(_ez_sim.set_lod_level(lv))
	if ok_m and ok_s:
		_lod_level = lv
		return true
	return false


func _publish(busy: bool = false) -> void:
	if _bridge == null:
		return
	var stats: Dictionary = _ez_sim.get_stats() if is_instance_valid(_ez_sim) else {}
	var has_hair := int(stats.get("hairBones", 0)) > 0
	var has_skirt := int(stats.get("skirtBones", 0)) > 0
	if _view_mode != 1:
		_graph_return_mode = -1
	var part_badges: Array = []
	for lbl_v in _graph_labels.values():
		part_badges.append(str(lbl_v))
	var payload := {
		"role": _role,
		"cached_roles": _actor_cache_order.duplicate(),
		"cache_hit": _last_switch_cached,
		"is_nocturne": _role == "nocturne",
		"part_badges": part_badges,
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
		"height": _height,
		"span": _span,
		"light": _light_yaw,
		"backlight": _backlight,
		"gravity_dir": _gravity_dir,
		"gravity_scale": _gravity_scale,
		"speed": _speed,
		"cloth_slomo": _cloth_slomo,
		"view_mode": _view_mode,
		"graph_editing": _graph_return_mode >= 0,
		"graph_overlay": _active_graph if _graph_overlay else "",
		"range_count": _ez_sim.get_range_count() if is_instance_valid(_ez_sim) else 0,
		"constraint_mode": _constraint_mode,
		"lod": _lod_level,
		"model_triangles": _model_lod.triangles,
		"lod_triangles": _model_lod.lod_triangles,
		"sim_particles": int(stats.get("simParticles", 0)),
		"sim_tris": int(stats.get("simTris", 0)),
		"lod_particles": stats.get("lodParticles", []),
		"wind": _wind.duplicate(),
		"paused": _paused,
		"busy": busy,
		"cuts": (_tools.cut_count + _tools.ez_cut_count) if _tools != null else 0,
		"wet": _tools.wetness if _tools != null else 0.0,
		"depth": _tools.press_depth if _tools != null else 0.0,
	}
	if _graph_return_mode >= 0 and not busy:
		payload.merge({
			"ez_graphs": _graph_data,
			"graph_labels": _graph_labels,
			"graph_dirty": _graph_dirty,
			"graph_revision": _graph_revision,
			"active_graph": _active_graph,
			"graph_part": _graph_part,
		})
	_bridge.state(JSON.stringify(payload))


func _process(dt: float) -> void:
	if not _is_web or _bridge == null:
		return
	if not _pending_role.is_empty():
		if _pending_cached:
			if _bridge.specReady:
				var spec_raw_c := str(_bridge.takeSpec())
				var spec_parsed_c: Variant = JSON.parse_string(spec_raw_c)
				var ez_dc: Dictionary = spec_parsed_c.get("ezcloth", {}) if (spec_parsed_c is Dictionary) else {}
				var mf_dc: Dictionary = spec_parsed_c.get("manifest", {}) if (spec_parsed_c is Dictionary) else {}
				var target_id_c := _pending_role
				if _activate_cached_actor(target_id_c, ez_dc, mf_dc):
					_pending_role = ""
					_pending_cached = false
					_publish(false)
				else:
					# Settings changed on the server; fetch fresh bundle and rebuild.
					_pending_cached = false
					if is_instance_valid(_model_root):
						_cancel_drag()
						_publish(true)
					_bridge.request(target_id_c)
			return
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
	if _state_timer >= 0.10:
		_state_timer = 0.0
		if _state_dirty or _spin != 0.0 or (_tools != null and (_tools.wetness > 0.01 or _tools.press_depth > 0.001)):
			_state_dirty = false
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
		if ACTORS.has(cmd):
			if _role != cmd:
				_request_actor(cmd)
			continue
		match cmd:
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
			"rotate":
				_yaw -= float(e[1]) * 0.008
				_pitch = clampf(_pitch + float(e[2]) * 0.006, -1.25, 1.25)
				_update_camera()
			"orbit":
				_cancel_drag()
				_orbit_delta(Vector2(float(e[1]), float(e[2])) * vp_sz, float(e[3]))
			"sync":
				_state_dirty = false
				_publish(false)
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
			"home", "full", "collider", "motion", "view_mode", "constraint_mode", "lod":
				_gizmo(cmd)
				_publish(false)
			"reload_actor":
				var reload_id := str(e[1]) if (e.size() >= 2 and ACTORS.has(str(e[1]))) else _role
				_reload_actor_fresh(reload_id)
			"turn", "light", "backlight", "yaw", "azimuth", "strength", "gravity_dir", "gravity_scale", "speed", "cloth_slomo", "spin":
				_gizmo(cmd, float(e[1]))
				_publish(false)
			"wind_params":
				if e[1] is Array and (e[1] as Array).size() == 5:
					var wa: Array = e[1]
					_wind = [
						clampf(float(wa[0]), 0.0, 3.0),
						wrapf(float(wa[1]), -180.0, 180.0),
						clampf(float(wa[2]), -60.0, 60.0),
						clampf(float(wa[3]), 0.0, 2.0),
						clampf(float(wa[4]), 0.2, 16.0),
					]
					_sync_wind_to_sim()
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
			"graph_open":
				if _graph_return_mode < 0:
					_graph_return_mode = _view_mode
				_graph_overlay = true
				_view_mode = 1
				_apply_view_mode()
				_publish(false)
			"graph_close":
				var next_vm := _graph_return_mode if _graph_return_mode >= 0 else _view_mode
				_graph_return_mode = -1
				_graph_overlay = false
				_view_mode = next_vm
				_apply_view_mode()
				_publish(false)
			"ez_curve_save":
				if _graph_return_mode >= 0 and _bridge != null:
					_bridge.saveGraphs(_role, JSON.stringify(_graph_overrides), _graph_revision)
			"graph_saved":
				if e.size() >= 3 and str(e[1]) == _role and int(e[2]) == _graph_revision:
					_mark_graphs_saved()
					_publish(false)
			"ez_curve_select", "ez_curve_set", "ez_curve_reset", "ez_standard_set", "ez_stretch_set", "ez_min_normal_set", "ez_min_cm_set", "ez_bend_angle_set":
				if _graph_return_mode >= 0 and e.size() == 2 and e[1] is Dictionary:
					if _apply_graph_change(cmd, e[1]):
						_constraint_mode = 0
						_graph_overlay = true
						_apply_view_mode()
					_publish(false)


func _orbit_delta(delta: Vector2, zoom: float) -> void:
	var sz := get_viewport().get_visible_rect().size
	if absf(delta.x) > 0.0:
		_turn_deg = wrapf(_turn_deg + delta.x / maxf(sz.x, 1.0) * 360.0, -180.0, 180.0)
		if _turntable != null:
			_turntable.rotation_degrees.y = _turn_deg
		_sync_lighting()
		_state_dirty = true
	if absf(delta.y) > 0.0:
		_height = clampf(_height + delta.y * _camera.size / maxf(sz.y, 1.0), 0.10, _char_height * 1.15)
		_state_dirty = true
	if absf(zoom - 1.0) > 0.0001:
		_span = clampf(_span * zoom, 0.22, 2.8)
		_state_dirty = true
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
			_react_timer = 0.65
		4:
			_tools.water_begin(_camera, p)
		5:
			_tools.press_begin(_camera, p)
			_react_timer = 0.65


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
			_react_timer = 0.65
		elif _tool_id == 1:
			_tools.ez_cut_stroke(_camera, _drag_start, p)
			_react_timer = 0.65
	if _tools != null:
		_tools.pull_release()
		_tools.press_release()
		_tools.water_release()


func _physics_process(dt: float) -> void:
	var sim_dt := dt * _speed
	if not _paused and _spin != 0.0 and not _orbiting and not _dragging:
		_turn_deg = wrapf(_turn_deg + _spin * sim_dt, -180.0, 180.0)
		if _turntable != null:
			_turntable.rotation_degrees.y = _turn_deg
		_sync_lighting()
	if not _paused and is_instance_valid(_ez_sim):
		_ez_sim.step(sim_dt)
	if not _paused:
		_update_facial_expressions(sim_dt)
	if _tools != null:
		_tools.advance(sim_dt, _paused)


func _update_facial_expressions(dt: float) -> void:
	if _face_mesh == null and _eye_l_bi < 0 and _eye_r_bi < 0:
		return
	_expr_clock = float(_ez_sim.get_clock()) if (is_instance_valid(_ez_sim) and _ez_sim.has_method("get_clock")) else (_expr_clock + dt)
	_react_timer = maxf(0.0, _react_timer - dt)
	var u := fposmod(_expr_clock, 14.0)
	var is_static: bool = str(MOTION_MODES[_motion_idx]["id"]) == "static"

	var t_brw_fun := 0.0
	var t_brw_joy := 0.0
	var t_brw_sorrow := 0.0
	var t_brw_surp := 0.0
	var t_eye_joy := 0.0
	var t_eye_close_l := 0.0
	var t_eye_sorrow := 0.0
	var t_eye_surp := 0.0
	var t_mth_up := 0.0
	var t_mth_down := 0.0
	var t_mth_fun := 0.0
	var t_mth_joy := 0.0
	var t_mth_sorrow := 0.0
	var t_mth_surp := 0.0
	var t_mth_a := 0.0
	var t_mth_o := 0.0
	var target_yaw := 0.0
	var target_pitch := 0.0

	if not is_static:
		var smile_a := 1.0 - smoothstep(3.0, 3.4, u)
		var talk_env := smoothstep(3.1, 3.4, u) * (1.0 - smoothstep(4.3, 4.6, u))
		var wave_env := smoothstep(4.4, 4.9, u) * (1.0 - smoothstep(8.4, 8.9, u))
		var joy_eye_env := smoothstep(4.55, 4.78, u) * (1.0 - smoothstep(8.45, 8.70, u))
		var wink_env := smoothstep(7.20, 7.28, u) * (1.0 - smoothstep(7.72, 7.82, u))
		var surp_env := smoothstep(8.8, 9.2, u) * (1.0 - smoothstep(10.8, 11.2, u))
		var shy_env := smoothstep(11.1, 11.5, u) * (1.0 - smoothstep(12.8, 13.2, u))
		var smile_b := smoothstep(13.0, 13.5, u)
		var smile_env := clampf(smile_a + smile_b, 0.0, 1.0)

		t_mth_up = 0.30 * smile_env + 0.22 * talk_env
		t_mth_fun = 0.24 * smile_env
		t_brw_fun = 0.16 * smile_env

		t_mth_a = 0.24 * (0.5 + 0.5 * sin(u * 11.0)) * talk_env + 0.22 * wave_env
		t_mth_o = 0.18 * (0.5 + 0.5 * cos(u * 8.5)) * talk_env + 0.34 * surp_env

		t_eye_joy = 1.0 * joy_eye_env * (1.0 - wink_env)
		t_eye_close_l = 1.0 * wink_env
		t_brw_joy = 0.45 * wave_env
		t_mth_joy = 0.65 * wave_env

		t_eye_surp = 0.82 * surp_env
		t_brw_surp = 0.72 * surp_env
		t_mth_surp = 0.50 * surp_env

		t_brw_sorrow = 0.42 * shy_env
		t_eye_sorrow = 0.36 * shy_env
		t_mth_down = 0.36 * shy_env
		t_mth_sorrow = 0.24 * shy_env

		target_yaw = 6.5 * surp_env - 5.5 * shy_env + sin(u * 0.9) * 1.8 * smile_env
		target_pitch = -3.2 * surp_env + 3.0 * shy_env

	if _react_timer > 0.0:
		var rf := smoothstep(0.0, 0.18, _react_timer)
		t_eye_surp = maxf(t_eye_surp, 0.85 * rf)
		t_brw_surp = maxf(t_brw_surp, 0.75 * rf)
		t_mth_surp = maxf(t_mth_surp, 0.58 * rf)
		t_mth_o = maxf(t_mth_o, 0.35 * rf)
		t_eye_joy *= (1.0 - rf)
		t_eye_close_l *= (1.0 - rf)
		target_yaw = lerpf(target_yaw, 0.0, rf)
		target_pitch = lerpf(target_pitch, -2.5, rf)

	# Natural periodic blink every 3.6s + quick double blink around u=2.2s (crisp full 1.0 hold)
	var bp := fposmod(_expr_clock, 3.6)
	var b1 := smoothstep(0.0, 0.05, bp) * (1.0 - smoothstep(0.11, 0.20, bp))
	var b2 := smoothstep(2.12, 2.17, u) * (1.0 - smoothstep(2.23, 2.31, u)) if not is_static else 0.0
	var b3 := smoothstep(2.38, 2.43, u) * (1.0 - smoothstep(2.49, 2.57, u)) if not is_static else 0.0
	var blink_v := clampf(maxf(b1, maxf(b2, b3)), 0.0, 1.0) * (1.0 - maxf(t_eye_joy, maxf(t_eye_close_l, t_eye_surp)))

	var damp := 1.0 - exp(-dt * 10.0)
	var damp_lid := 1.0 - exp(-dt * 28.0)
	if _face_mesh != null:
		var targets := {
			BRW_FUN: t_brw_fun,
			BRW_JOY: t_brw_joy,
			BRW_SORROW: t_brw_sorrow,
			BRW_SURPRISED: t_brw_surp,
			EYE_CLOSE_R: 0.0,
			EYE_CLOSE_L: t_eye_close_l,
			EYE_JOY: t_eye_joy,
			EYE_SORROW: t_eye_sorrow,
			EYE_SURPRISED: t_eye_surp,
			MTH_UP: t_mth_up,
			MTH_DOWN: t_mth_down,
			MTH_FUN: t_mth_fun,
			MTH_JOY: t_mth_joy,
			MTH_SORROW: t_mth_sorrow,
			MTH_SURPRISED: t_mth_surp,
			MTH_A: t_mth_a,
			MTH_I: 0.0,
			MTH_O: t_mth_o,
		}
		var n_bs := _face_weights.size()
		if EYE_CLOSE < n_bs:
			var bv := 0.0 if blink_v < 0.002 else blink_v
			if absf(bv - _face_weights[EYE_CLOSE]) > 0.0005 or (bv == 0.0 and _face_weights[EYE_CLOSE] != 0.0):
				_face_weights[EYE_CLOSE] = bv
				_face_mesh.set_blend_shape_value(EYE_CLOSE, bv)
		for idx in targets.keys():
			if idx < n_bs:
				var tgt_v := float(targets[idx])
				var d_k := damp_lid if (idx == EYE_JOY or idx == EYE_CLOSE_L) else damp
				var w := lerpf(_face_weights[idx], tgt_v, d_k)
				if tgt_v == 0.0 and absf(w) < 0.002:
					w = 0.0
				if absf(w - _face_weights[idx]) > 0.0005 or (w == 0.0 and _face_weights[idx] != 0.0):
					_face_weights[idx] = w
					_face_mesh.set_blend_shape_value(idx, w)

	if _skeleton != null and (_eye_l_bi >= 0 or _eye_r_bi >= 0):
		var gdamp := 1.0 - exp(-dt * 6.5)
		_gaze_yaw = lerpf(_gaze_yaw, target_yaw, gdamp)
		_gaze_pitch = lerpf(_gaze_pitch, target_pitch, gdamp)
		if _eye_l_bi >= 0:
			var ay := (_eye_l_rgb.transposed() * Vector3.UP).normalized()
			var ax := (_eye_l_rgb.transposed() * Vector3.RIGHT).normalized()
			var dq := Quaternion(ay, deg_to_rad(_gaze_yaw)) * Quaternion(ax, deg_to_rad(_gaze_pitch))
			_skeleton.set_bone_pose_rotation(_eye_l_bi, (_eye_l_rest * dq).normalized())
		if _eye_r_bi >= 0:
			var ay_r := (_eye_r_rgb.transposed() * Vector3.UP).normalized()
			var ax_r := (_eye_r_rgb.transposed() * Vector3.RIGHT).normalized()
			var dq_r := Quaternion(ay_r, deg_to_rad(_gaze_yaw)) * Quaternion(ax_r, deg_to_rad(_gaze_pitch))
			_skeleton.set_bone_pose_rotation(_eye_r_bi, (_eye_r_rest * dq_r).normalized())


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
