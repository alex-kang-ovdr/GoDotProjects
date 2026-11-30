class_name CatalogWebPreview
extends Node2D

## 오프라인 웹 카탈로그용 실시간 Godot WebGL2 미리보기 렌더러.
## - 93종 전체 설치 파트 (모듈 61 + Rai 격벽 10 + 12티어 격벽 12 + 도어 10) 실시간 GPU 렌더링
## - Cosmoteer WebP 아틀라스(분리 포탑 회전·반동) + ShipParts A/C 정상/파괴 + OpenGL 노멀맵 범프 라이팅
## - 실제 GPU 셰이더 구동: bulkhead_bump_lit, ion_beam, tractor_beam, shield_arc, fire_effect, shockwave
## - Camera2D 마우스 휠 확대/축소(0.45x~4.5x) + 우클릭 팬 + 좌클릭 포인트 라이트 드래그 + JS 양방향 브리지

const BalanceData = preload("res://scripts/balance.gd")
const CosmoAssets = preload("res://scripts/cosmoteer_assets.gd")
const BulkheadArt = preload("res://scripts/bulkhead_art_assets.gd")
const TouchPinchScript = preload("res://scripts/touch_pinch_helper.gd")

const BUMP_SHADER_PATH := "res://assets/shaders/bulkhead_bump_lit.gdshader"
const ION_BEAM_SHADER_PATH := "res://assets/shaders/ion_beam.gdshader"
const TRACTOR_BEAM_SHADER_PATH := "res://assets/shaders/tractor_beam.gdshader"
const SHIELD_ARC_SHADER_PATH := "res://assets/shaders/shield_arc.gdshader"
const FIRE_EFFECT_SHADER_PATH := "res://assets/shaders/fire_effect.gdshader"
const SHOCKWAVE_SHADER_PATH := "res://assets/shaders/shockwave.gdshader"

const BG_COLOR := Color("#040a13")
const GRID_COLOR := Color(0.20, 0.48, 0.68, 0.30)
const AXIS_COLOR := Color(0.32, 0.72, 0.90, 0.45)
const CYAN := Color("#6ef2ff")
const GOLD := Color("#ffd175")
const RED := Color("#ff6e66")

class BgGrid2D extends Node2D:
	var host: CatalogWebPreview
	func _draw() -> void:
		if host == null:
			return
		var cs := BalanceData.CELL
		draw_rect(Rect2(Vector2(-2400.0, -2400.0), Vector2(4800.0, 4800.0)), BG_COLOR, true)
		var half_cells := 24
		var span := float(half_cells) * cs
		for i in range(-half_cells, half_cells + 1):
			var p := float(i) * cs
			var col := AXIS_COLOR if i == 0 else GRID_COLOR
			var lw := 1.4 if i == 0 else 1.0
			draw_line(Vector2(p, -span), Vector2(p, span), col, lw)
			draw_line(Vector2(-span, p), Vector2(span, p), col, lw)

class FgOverlay2D extends Node2D:
	var host: CatalogWebPreview
	func _draw() -> void:
		if host == null:
			return
		host._draw_foreground_fx(self)

var _camera: Camera2D
var _bg_grid: BgGrid2D
var _part_root: Node2D
var _base_sprite: Sprite2D
var _turret_sprite: Sprite2D
var _hub_sprite: Sprite2D
var _compare_right_sprite: Sprite2D
var _fg_overlay: FgOverlay2D

# Real GPU Shader FX Nodes
var _beam_rect: ColorRect
var _beam_mat: ShaderMaterial
var _tractor_mat: ShaderMaterial
var _shield_rect: ColorRect
var _shield_mat: ShaderMaterial
var _fire_rect: ColorRect
var _fire_mat: ShaderMaterial
var _dmg_fire_rect: ColorRect
var _dmg_fire_mat: ShaderMaterial
var _shockwave_rect: ColorRect
var _shockwave_mat: ShaderMaterial

var _bump_shader: Shader
var _base_mat: ShaderMaterial
var _turret_mat: ShaderMaterial
var _hub_mat: ShaderMaterial
var _compare_mat: ShaderMaterial

# ShipParts A/C Atlas cache
var _ac_kind_to_id: Dictionary = {}
var _ac_rects: Dictionary = {}
var _ac_textures: Dictionary = {} # "A_color", "A_normal_gl", "A_destroyed_color", ...
var _bh12_tile_cache: Dictionary = {}

# Current Preview State (synced live from Web Catalog via JS Bridge)
var part_kind := "cosmo_cannon_deck"
var item_type := "module" # "module" | "bulkhead" | "bulkhead_12tier" | "door"
var art_id := "B01"
var art_style := "A" # "default" | "A" | "C"
var damage_state := "intact" # "intact" | "destroyed" | "compare"
var visual_layer := "composite" # "composite" | "cutaway" | "roof" | "turret" | "lit_bump" | "albedo" | "normal"
var ac_view := "lit_bump" # "lit_bump" | "albedo" | "normal"
var autotile_shape := "seg_hub"
var door_open := false
var design_theme := "terran_human"
var part_rot_deg := 0.0

# Simulation & Effects state
var sim_state := "idle" # "offline" | "idle" | "charge" | "fire" | "damaged" | "destroyed" | "auto"
var sim_hp_pct := 100
var sim_time := 0.0
var fire_impulse := 0.0
var destroy_flash := 0.0
var weapon_color := Color("#6ef2ff")
var weapon_cooldown := 0.72
var has_weapon := true
var is_thruster := false
var is_shield := false
var is_power := false
var is_beam := false

# Live Dynamic Lighting state
var bump_strength := 1.15
var light_intensity := 0.90
var crew_light_on := true
var room_light_on := true
var fire_light_on := false
var alarm_light_on := false
var normal_debug_on := false

var crew_world_pos := Vector2(-34.0, -26.0)
var room_world_pos := Vector2(48.0, -36.0)
var fire_world_pos := Vector2(-56.0, 20.0)
var alarm_world_pos := Vector2(58.0, -22.0)

# Camera2D smooth zoom & pan (BASE_FIT_ZOOM maps 1.00x UI zoom -> 3.60 raw Camera2D zoom for crisp framing)
const BASE_FIT_ZOOM := 3.60
var target_zoom := BASE_FIT_ZOOM
var min_zoom := 1.00
var max_zoom := 12.00
var _panning := false
var _dragging_light := false
var _drag_start_screen := Vector2.ZERO
var _cam_start_pos := Vector2.ZERO
var _active_sprite_size := Vector2(84.0, 84.0)
var _pinch: TouchPinchHelper = TouchPinchScript.new()
var _light_touch_id: int = -1

# JS Bridge polling state
var _last_js_seq := -1
var _last_reported_zoom := -1.0
var _last_js_zoom := -1.0

const THEME_TINTS := {
	"terran_human": Color(1.0, 1.0, 1.0, 1.0),
	"protoss_hitec": Color(0.84, 0.96, 1.08, 1.0),
	"salvage_scrap": Color(1.08, 0.92, 0.80, 1.0),
	"bio_hermetic": Color(0.82, 1.08, 0.90, 1.0),
	"zerg_biological": Color(1.04, 0.84, 1.10, 1.0),
}

func _ready() -> void:
	RenderingServer.set_default_clear_color(BG_COLOR)
	CosmoAssets.ensure_loaded()
	BulkheadArt.ensure_loaded()
	_load_ac_assets()
	_load_shaders()
	_build_scene_graph()
	_rebuild_part_visuals()
	_sync_shader_uniforms()
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.__STS_GODOT_READY = true; if (window.parent) { window.parent.postMessage({ type: 'sts_godot_ready' }, '*'); }")


func _load_ac_assets() -> void:
	var kmap_path := "res://assets/ship_parts_ac/kind_to_ac.json"
	if FileAccess.file_exists(kmap_path):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(kmap_path))
		if parsed is Dictionary:
			_ac_kind_to_id = parsed
	var layout_path := "res://assets/ship_parts_ac/atlas_layout.json"
	if FileAccess.file_exists(layout_path):
		var parsed2: Variant = JSON.parse_string(FileAccess.get_file_as_string(layout_path))
		if parsed2 is Dictionary and parsed2.has("entries"):
			_ac_rects = parsed2["entries"]

	var files := {
		"A_color": "res://assets/ship_parts_ac/A_color.webp",
		"A_normal_gl": "res://assets/ship_parts_ac/A_normal_gl.webp",
		"A_destroyed_color": "res://assets/ship_parts_ac/A_destroyed_color.webp",
		"A_destroyed_normal_gl": "res://assets/ship_parts_ac/A_destroyed_normal_gl.webp",
		"C_color": "res://assets/ship_parts_ac/C_color.webp",
		"C_normal_gl": "res://assets/ship_parts_ac/C_normal_gl.webp",
		"C_destroyed_color": "res://assets/ship_parts_ac/C_destroyed_color.webp",
		"C_destroyed_normal_gl": "res://assets/ship_parts_ac/C_destroyed_normal_gl.webp",
	}
	for k in files.keys():
		var p: String = files[k]
		if ResourceLoader.exists(p):
			_ac_textures[k] = load(p)


func _load_shaders() -> void:
	_bump_shader = load(BUMP_SHADER_PATH) as Shader
	_base_mat = _make_bump_mat()
	_turret_mat = _make_bump_mat()
	_hub_mat = _make_bump_mat()
	_compare_mat = _make_bump_mat()

	_beam_mat = ShaderMaterial.new()
	_beam_mat.shader = load(ION_BEAM_SHADER_PATH) as Shader
	_tractor_mat = ShaderMaterial.new()
	_tractor_mat.shader = load(TRACTOR_BEAM_SHADER_PATH) as Shader
	_shield_mat = ShaderMaterial.new()
	_shield_mat.shader = load(SHIELD_ARC_SHADER_PATH) as Shader
	_fire_mat = ShaderMaterial.new()
	_fire_mat.shader = load(FIRE_EFFECT_SHADER_PATH) as Shader
	_dmg_fire_mat = ShaderMaterial.new()
	_dmg_fire_mat.shader = load(FIRE_EFFECT_SHADER_PATH) as Shader
	_shockwave_mat = ShaderMaterial.new()
	_shockwave_mat.shader = load(SHOCKWAVE_SHADER_PATH) as Shader


func _make_bump_mat() -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _bump_shader
	m.set_shader_parameter("use_light_grid", 0.0)
	return m


func _build_scene_graph() -> void:
	_bg_grid = BgGrid2D.new()
	_bg_grid.host = self
	_bg_grid.z_index = -10
	add_child(_bg_grid)

	_camera = Camera2D.new()
	_camera.enabled = true
	_camera.zoom = Vector2.ONE * target_zoom
	_camera.position = Vector2.ZERO
	add_child(_camera)

	_part_root = Node2D.new()
	_part_root.z_index = 2
	add_child(_part_root)

	_base_sprite = Sprite2D.new()
	_base_sprite.material = _base_mat
	_base_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_part_root.add_child(_base_sprite)

	_turret_sprite = Sprite2D.new()
	_turret_sprite.material = _turret_mat
	_turret_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_turret_sprite.z_index = 2
	_part_root.add_child(_turret_sprite)

	_hub_sprite = Sprite2D.new()
	_hub_sprite.material = _hub_mat
	_hub_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_hub_sprite.z_index = 1
	_part_root.add_child(_hub_sprite)

	_compare_right_sprite = Sprite2D.new()
	_compare_right_sprite.material = _compare_mat
	_compare_right_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_compare_right_sprite.visible = false
	_part_root.add_child(_compare_right_sprite)

	# GPU Beam Rect (rotates with part)
	_beam_rect = ColorRect.new()
	_beam_rect.material = _beam_mat
	_beam_rect.visible = false
	_beam_rect.z_index = 5
	_beam_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_beam_rect)

	# GPU Shield Arc Rect
	_shield_rect = ColorRect.new()
	_shield_rect.material = _shield_mat
	_shield_rect.visible = false
	_shield_rect.z_index = 6
	_shield_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_shield_rect)

	# GPU Damage Fire Rect (anchored on part)
	_dmg_fire_rect = ColorRect.new()
	_dmg_fire_rect.material = _dmg_fire_mat
	_dmg_fire_rect.size = Vector2(36.0, 36.0)
	_dmg_fire_rect.position = Vector2(-18.0, -20.0)
	_dmg_fire_rect.visible = false
	_dmg_fire_rect.z_index = 7
	_dmg_fire_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_dmg_fire_rect)

	# GPU World Fire Light Flame Rect
	_fire_rect = ColorRect.new()
	_fire_rect.material = _fire_mat
	_fire_rect.size = Vector2(34.0, 34.0)
	_fire_rect.visible = false
	_fire_rect.z_index = 8
	_fire_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_fire_rect)

	# GPU Shockwave Rect
	_shockwave_rect = ColorRect.new()
	_shockwave_rect.material = _shockwave_mat
	_shockwave_rect.size = Vector2(220.0, 220.0)
	_shockwave_rect.position = Vector2(-110.0, -110.0)
	_shockwave_rect.visible = false
	_shockwave_rect.z_index = 9
	_shockwave_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_shockwave_rect)

	_fg_overlay = FgOverlay2D.new()
	_fg_overlay.host = self
	_fg_overlay.z_index = 12
	add_child(_fg_overlay)


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_WM_WINDOW_FOCUS_OUT:
		_pinch.reset()
		_panning = false
		_dragging_light = false
		_light_touch_id = -1

func _apply_pinch_step(step: Dictionary) -> void:
	if _camera == null or not bool(step.get("apply", false)):
		return
	var old_z := maxf(min_zoom, _camera.zoom.x)
	var new_z := clampf(old_z * float(step.get("zoom_ratio", 1.0)), min_zoom, max_zoom)
	var prev_mid: Vector2 = step.get("prev_mid", Vector2.ZERO)
	var curr_mid: Vector2 = step.get("curr_mid", Vector2.ZERO)
	_camera.position = TouchPinchScript.compute_anchored_position(
		_camera.position, get_viewport_rect().size, old_z, new_z, prev_mid, curr_mid
	)
	_camera.zoom = Vector2(new_z, new_z)
	set_zoom_level(new_z)
	_camera.force_update_scroll()

func _input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if not st.pressed or st.canceled:
			_pinch.on_touch_release(st.index)
			if st.index == _light_touch_id:
				_light_touch_id = -1
				_dragging_light = false
	elif event is InputEventScreenDrag:
		var sd := event as InputEventScreenDrag
		if _pinch.is_two_finger_active() and _pinch.has_touch(sd.index):
			var step := _pinch.on_touch_drag(sd.index, sd.position)
			_apply_pinch_step(step)
			get_viewport().set_input_as_handled()
			return
		if _pinch.has_touch(sd.index):
			_pinch.sync_drag_position(sd.index, sd.position)
			if _pinch.is_pinching():
				get_viewport().set_input_as_handled()
				return

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouse and event.device == -1:
		return
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			set_zoom_level(target_zoom * 1.15)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			set_zoom_level(target_zoom / 1.15)
		elif mb.button_index == MOUSE_BUTTON_RIGHT or mb.button_index == MOUSE_BUTTON_MIDDLE:
			_panning = mb.pressed
			if mb.pressed:
				_drag_start_screen = mb.position
				_cam_start_pos = _camera.position
		elif mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.double_click:
				reset_camera()
			else:
				_dragging_light = mb.pressed
				if mb.pressed:
					_move_active_light_to_screen(mb.position)
	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if _panning:
			var delta := (mm.position - _drag_start_screen) / maxf(0.1, _camera.zoom.x)
			_camera.position = _cam_start_pos - delta
		elif _dragging_light:
			_move_active_light_to_screen(mm.position)
	elif event is InputEventMagnifyGesture:
		if _pinch.should_ignore_magnify():
			return
		var mg := event as InputEventMagnifyGesture
		set_zoom_level(target_zoom * clampf(mg.factor, 0.80, 1.25))
	elif event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if st.pressed and not st.canceled:
			if _pinch.on_touch_press(st.index, st.position):
				_dragging_light = false
				_light_touch_id = -1
				_panning = false
				return
			if _pinch.is_in_grace():
				return
			_light_touch_id = st.index
			_dragging_light = true
			_move_active_light_to_screen(st.position)
		else:
			var was_pinch := _pinch.is_pinching()
			_pinch.on_touch_release(st.index)
			if st.index == _light_touch_id:
				_light_touch_id = -1
				_dragging_light = false
			if was_pinch:
				return
	elif event is InputEventScreenDrag:
		var sd := event as InputEventScreenDrag
		if _pinch.is_two_finger_active() and _pinch.has_touch(sd.index):
			var step := _pinch.on_touch_drag(sd.index, sd.position)
			_apply_pinch_step(step)
			return
		if _pinch.is_pinching():
			_pinch.sync_drag_position(sd.index, sd.position)
			return
		_pinch.sync_drag_position(sd.index, sd.position)
		if _dragging_light and sd.index == _light_touch_id:
			_move_active_light_to_screen(sd.position)


func _move_active_light_to_screen(screen_pos: Vector2) -> void:
	var wp := get_canvas_transform().affine_inverse() * screen_pos
	crew_world_pos = wp.clamp(Vector2(-240.0, -180.0), Vector2(240.0, 180.0))
	if not crew_light_on:
		crew_light_on = true


func set_zoom_level(z: float) -> void:
	target_zoom = clampf(z, min_zoom, max_zoom)
	var rel := target_zoom / BASE_FIT_ZOOM
	if OS.has_feature("web") and absf(rel - _last_reported_zoom) > 0.01:
		_last_reported_zoom = rel
		JavaScriptBridge.eval("if (window.parent) { window.parent.postMessage({ type: 'sts_godot_zoom', zoom: %s }, '*'); }" % String.num(rel, 2))


func reset_camera() -> void:
	_camera.position = Vector2.ZERO
	set_zoom_level(BASE_FIT_ZOOM)


func _poll_js_bridge() -> void:
	if not OS.has_feature("web"):
		return
	var seq_v: Variant = JavaScriptBridge.eval("window.__STS_PREVIEW_SEQ || 0")
	var seq := int(seq_v) if seq_v != null else 0
	if seq == _last_js_seq:
		return
	_last_js_seq = seq
	var raw_v: Variant = JavaScriptBridge.eval("window.__STS_PREVIEW_JSON || ''")
	var raw := str(raw_v) if raw_v != null else ""
	if raw.is_empty():
		return
	var parsed: Variant = JSON.parse_string(raw)
	if parsed is Dictionary:
		apply_preview_state(parsed as Dictionary)


func apply_preview_state(d: Dictionary) -> void:
	var needs_rebuild := false
	var new_kind := str(d.get("kind", part_kind))
	var new_type := str(d.get("item_type", item_type))
	var new_art := str(d.get("art_id", art_id))
	var new_style := str(d.get("art_style", art_style))
	var new_dmg := str(d.get("damage_state", damage_state))
	var new_layer := str(d.get("visual_layer", visual_layer))
	var new_acv := str(d.get("ac_view", ac_view))
	var new_shape := str(d.get("autotile_shape", autotile_shape))
	var new_dopen := bool(d.get("door_open", door_open))

	if new_kind != part_kind or new_type != item_type or new_art != art_id or new_style != art_style \
		or new_dmg != damage_state or new_layer != visual_layer or new_acv != ac_view \
		or new_shape != autotile_shape or new_dopen != door_open:
		needs_rebuild = true

	part_kind = new_kind
	item_type = new_type
	art_id = new_art
	art_style = new_style
	damage_state = new_dmg
	visual_layer = new_layer
	ac_view = new_acv
	autotile_shape = new_shape
	door_open = new_dopen
	design_theme = str(d.get("design_theme", design_theme))
	part_rot_deg = float(d.get("rot_deg", part_rot_deg))

	var new_sim := str(d.get("sim_state", sim_state))
	if new_sim != sim_state:
		sim_state = new_sim
		sim_time = 0.0
		if sim_state == "fire":
			fire_impulse = 1.0
		elif sim_state == "destroyed":
			destroy_flash = 1.0
			needs_rebuild = true
		else:
			needs_rebuild = true

	var prev_hp := sim_hp_pct
	sim_hp_pct = clampi(int(d.get("sim_hp_pct", sim_hp_pct)), 0, 100)
	if (prev_hp == 0) != (sim_hp_pct == 0):
		needs_rebuild = true
		if sim_hp_pct == 0:
			destroy_flash = 1.0

	if bool(d.get("trigger_shot", false)):
		fire_impulse = 1.0
	if d.has("weapon_color"):
		weapon_color = Color.html(str(d.get("weapon_color", "#6ef2ff")))
	weapon_cooldown = clampf(float(d.get("weapon_cooldown", weapon_cooldown)), 0.16, 2.0)
	has_weapon = bool(d.get("has_weapon", has_weapon))
	is_thruster = bool(d.get("is_thruster", is_thruster))
	is_shield = bool(d.get("is_shield", is_shield))
	is_power = bool(d.get("is_power", is_power))
	is_beam = bool(d.get("is_beam", is_beam))

	bump_strength = clampf(float(d.get("bump_strength", bump_strength)), 0.0, 2.2)
	light_intensity = clampf(float(d.get("light_intensity", light_intensity)), 0.0, 1.8)
	crew_light_on = bool(d.get("crew_light_on", crew_light_on))
	room_light_on = bool(d.get("room_light_on", room_light_on))
	fire_light_on = bool(d.get("fire_light_on", fire_light_on))
	alarm_light_on = bool(d.get("alarm_light_on", alarm_light_on))
	normal_debug_on = bool(d.get("normal_debug_on", normal_debug_on))

	if d.has("zoom"):
		var incoming_zoom := float(d.get("zoom", 1.0))
		if not _pinch.is_pinching() and not _pinch.is_in_grace() and absf(incoming_zoom - _last_js_zoom) > 0.005:
			_last_js_zoom = incoming_zoom
			target_zoom = clampf(incoming_zoom * BASE_FIT_ZOOM, min_zoom, max_zoom)
	if bool(d.get("reset_camera", false)):
		reset_camera()
		_last_js_zoom = 1.0

	if needs_rebuild:
		_rebuild_part_visuals()
	_sync_shader_uniforms()


func _get_bh12_tile(bid: String, shape: String) -> Texture2D:
	var key := "%s_%s" % [bid, shape]
	if _bh12_tile_cache.has(key):
		return _bh12_tile_cache[key]
	var p := "res://assets/bulkhead_12tier/tiles/%s.webp" % key
	if ResourceLoader.exists(p):
		var t := load(p) as Texture2D
		_bh12_tile_cache[key] = t
		return t
	return null


func _make_ac_atlas_tex(atlas_key: String, rect_arr: Array) -> AtlasTexture:
	var base: Texture2D = _ac_textures.get(atlas_key)
	if base == null or rect_arr.size() < 4:
		return null
	var at := AtlasTexture.new()
	at.atlas = base
	at.region = Rect2(float(rect_arr[0]), float(rect_arr[1]), float(rect_arr[2]), float(rect_arr[3]))
	return at


func _get_effective_sim() -> Dictionary:
	var phase := sim_state
	var hp := sim_hp_pct
	var charge := 0.0
	var fimp := fire_impulse
	var dflash := destroy_flash

	if phase == "auto":
		var cyc := fmod(sim_time, 9.2)
		if cyc < 1.0:
			phase = "offline"; hp = 100; charge = 0.0
		elif cyc < 2.0:
			phase = "idle"; hp = 100; charge = 0.0
		elif cyc < 3.8:
			phase = "charge"; hp = 100; charge = (cyc - 2.0) / 1.8
		elif cyc < 5.6:
			phase = "fire"; hp = 100; charge = 1.0
			var ft := fmod(cyc - 3.8, 0.85)
			fimp = maxf(0.0, 1.0 - ft * 2.2)
		elif cyc < 7.4:
			phase = "damaged"
			hp = int(round(64.0 - ((cyc - 5.6) / 1.8) * 44.0))
		else:
			phase = "destroyed"
			hp = 0
			dflash = maxf(0.0, 1.0 - (cyc - 7.4) * 2.1)
	elif phase == "charge":
		charge = fmod(sim_time, 1.8) / 1.8
	elif phase == "fire":
		charge = 1.0
	elif phase == "damaged" and hp > 66:
		hp = 33
	elif phase == "destroyed":
		hp = 0

	return {"phase": phase, "hp": hp, "charge": charge, "fire_imp": fimp, "dest_flash": dflash}


func _rebuild_part_visuals() -> void:
	_base_sprite.visible = false
	_turret_sprite.visible = false
	_hub_sprite.visible = false
	_compare_right_sprite.visible = false
	_base_sprite.position = Vector2.ZERO
	_turret_sprite.position = Vector2.ZERO
	_hub_sprite.position = Vector2.ZERO
	_compare_right_sprite.position = Vector2.ZERO

	var sim := _get_effective_sim()
	var force_destroyed := (int(sim.hp) == 0 or str(sim.phase) == "destroyed")
	var tint: Color = THEME_TINTS.get(design_theme, Color.WHITE)

	if item_type == "bulkhead" or item_type == "bulkhead_12tier":
		if item_type == "bulkhead_12tier" and autotile_shape != "seg_hub":
			var tile_tex := _get_bh12_tile(art_id, autotile_shape)
			if tile_tex != null:
				_base_sprite.texture = tile_tex
				_base_sprite.scale = Vector2.ONE * (84.0 / maxf(1.0, tile_tex.get_size().x))
				_base_sprite.modulate = Color.WHITE
				_base_mat.set_shader_parameter("use_normal_tex", 0.0)
				_base_sprite.visible = true
				_active_sprite_size = Vector2(84.0, 84.0)
				return
		var bt := BulkheadArt.get_bulkhead_textures(art_id)
		var seg_a: Texture2D = bt.get("seg_albedo")
		var seg_n: Texture2D = bt.get("seg_normal")
		var hub_a: Texture2D = bt.get("hub_albedo")
		var hub_n: Texture2D = bt.get("hub_normal")
		if seg_a != null:
			_base_sprite.texture = seg_a
			var sc := 126.0 / maxf(1.0, seg_a.get_size().x)
			_base_sprite.scale = Vector2(sc, sc)
			_base_sprite.position = Vector2(-22.0, 0.0)
			_base_sprite.modulate = Color.WHITE
			_base_mat.set_shader_parameter("normal_tex", seg_n)
			_base_mat.set_shader_parameter("use_normal_tex", 1.0 if seg_n != null else 0.0)
			_base_sprite.visible = true
			_active_sprite_size = seg_a.get_size() * sc
		if hub_a != null:
			_hub_sprite.texture = hub_a
			var hsc := 42.0 / maxf(1.0, hub_a.get_size().x)
			_hub_sprite.scale = Vector2(hsc, hsc)
			_hub_sprite.position = Vector2(68.0, 0.0)
			_hub_sprite.modulate = Color.WHITE
			_hub_mat.set_shader_parameter("normal_tex", hub_n)
			_hub_mat.set_shader_parameter("use_normal_tex", 1.0 if hub_n != null else 0.0)
			_hub_sprite.visible = true
		return

	if item_type == "door":
		var dt := BulkheadArt.get_door_textures(art_id)
		var al: Texture2D = dt.get("open_albedo") if door_open else dt.get("closed_albedo")
		var nm: Texture2D = dt.get("open_normal") if door_open else dt.get("closed_normal")
		if al != null:
			_base_sprite.texture = al
			var dsc := 126.0 / maxf(1.0, al.get_size().x)
			_base_sprite.scale = Vector2(dsc, dsc)
			_base_sprite.modulate = Color.WHITE
			_base_mat.set_shader_parameter("normal_tex", nm)
			_base_mat.set_shader_parameter("use_normal_tex", 1.0 if nm != null else 0.0)
			_base_sprite.visible = true
			_active_sprite_size = al.get_size() * dsc
		return

	# Ship Module: Style A / C (with OpenGL normal maps & intact/destroyed/compare!)
	var ac_id := str(_ac_kind_to_id.get(part_kind, ""))
	if (art_style == "A" or art_style == "C") and not ac_id.is_empty() and _ac_rects.has(ac_id):
		var rect_arr: Array = _ac_rects[ac_id].get("rect", [])
		var px_per_cell := 128.0
		var cell_scale := BalanceData.CELL / px_per_cell # Exact 1:1 BuildMode scale (42px per 128px cell!)
		var rw := float(rect_arr[2]) if rect_arr.size() >= 4 else 128.0
		var rh := float(rect_arr[3]) if rect_arr.size() >= 4 else 128.0
		_active_sprite_size = Vector2(rw * cell_scale, rh * cell_scale)

		var intact_tex := _make_ac_atlas_tex(art_style + "_color", rect_arr)
		var intact_norm: Texture2D = _ac_textures.get(art_style + "_normal_gl")
		var dest_tex := _make_ac_atlas_tex(art_style + "_destroyed_color", rect_arr)
		var dest_norm: Texture2D = _ac_textures.get(art_style + "_destroyed_normal_gl")

		if damage_state == "compare" and not force_destroyed and sim_state == "idle" and intact_tex != null and dest_tex != null:
			var sep := maxf(52.0, _active_sprite_size.x * 0.64 + 14.0)
			_base_sprite.texture = intact_tex
			_base_sprite.scale = Vector2(cell_scale, cell_scale)
			_base_sprite.position = Vector2(-sep, 0.0)
			_base_sprite.modulate = tint
			_base_mat.set_shader_parameter("normal_tex", intact_norm)
			_base_mat.set_shader_parameter("use_normal_tex", 1.0 if (intact_norm != null and ac_view != "albedo") else 0.0)
			_base_sprite.visible = true

			_compare_right_sprite.texture = dest_tex
			_compare_right_sprite.scale = Vector2(cell_scale, cell_scale)
			_compare_right_sprite.position = Vector2(sep, 0.0)
			_compare_right_sprite.modulate = tint
			_compare_mat.set_shader_parameter("normal_tex", dest_norm)
			_compare_mat.set_shader_parameter("use_normal_tex", 1.0 if (dest_norm != null and ac_view != "albedo") else 0.0)
			_compare_right_sprite.visible = true
			return

		var use_dest := (damage_state == "destroyed" or force_destroyed) and dest_tex != null
		_base_sprite.texture = dest_tex if use_dest else intact_tex
		_base_sprite.scale = Vector2(cell_scale, cell_scale)
		_base_sprite.modulate = tint
		var use_n: Texture2D = dest_norm if use_dest else intact_norm
		_base_mat.set_shader_parameter("normal_tex", use_n)
		_base_mat.set_shader_parameter("use_normal_tex", 1.0 if (use_n != null and ac_view != "albedo") else 0.0)
		_base_sprite.visible = (_base_sprite.texture != null)
		return

	# Default Cosmoteer Atlas (with independent ChainedTo=Turret!)
	var spec := BalanceData.module_spec(part_kind)
	var fp: Array = spec.get("footprint", [Vector2i.ZERO])
	var min_x := 999; var max_x := -999; var min_y := 999; var max_y := -999
	for p in fp:
		var v := p as Vector2i
		min_x = mini(min_x, v.x); max_x = maxi(max_x, v.x)
		min_y = mini(min_y, v.y); max_y = maxi(max_y, v.y)
	var w_cells := maxf(1.0, float(max_x - min_x + 1))
	var h_cells := maxf(1.0, float(max_y - min_y + 1))
	_active_sprite_size = Vector2(w_cells * BalanceData.CELL, h_cells * BalanceData.CELL)

	var base_layer := "roof" if visual_layer == "roof" else ("turret" if visual_layer == "turret" else "cutaway")
	var ctex: Texture2D = CosmoAssets.get_part_texture(part_kind, base_layer)
	if ctex == null:
		ctex = CosmoAssets.get_part_texture(part_kind, "cutaway")
	if ctex != null:
		var sc_x := _active_sprite_size.x / maxf(1.0, ctex.get_size().x)
		var sc_y := _active_sprite_size.y / maxf(1.0, ctex.get_size().y)
		var sc := minf(sc_x, sc_y) * 1.15
		_base_sprite.texture = ctex
		_base_sprite.scale = Vector2(sc, sc)
		_base_sprite.modulate = tint
		_base_mat.set_shader_parameter("use_normal_tex", 0.0)
		_base_sprite.visible = true
		if visual_layer == "composite":
			var ttex: Texture2D = CosmoAssets.get_turret_texture(part_kind)
			if ttex != null and ttex != ctex:
				_turret_sprite.texture = ttex
				_turret_sprite.scale = Vector2(sc, sc)
				_turret_sprite.modulate = tint
				_turret_mat.set_shader_parameter("use_normal_tex", 0.0)
				_turret_sprite.visible = true


func _sync_shader_uniforms() -> void:
	var sim := _get_effective_sim()
	var phase := str(sim.phase)
	var is_off := (phase == "offline")
	var show_norm := normal_debug_on or (ac_view == "normal" and (art_style == "A" or art_style == "C")) or (visual_layer == "normal" and item_type != "module")
	var is_albedo_only := (ac_view == "albedo" and (art_style == "A" or art_style == "C")) or (visual_layer == "albedo" and item_type != "module")

	var amb := 0.16 if is_off else (0.96 if is_albedo_only else 0.56)
	var key_i := 0.08 if is_off else (0.0 if is_albedo_only else 0.58)
	var crew_i := 0.0 if (is_off or is_albedo_only or not crew_light_on) else (light_intensity * 1.10)
	var room_i := 0.0 if (is_off or is_albedo_only or not room_light_on) else (light_intensity * 0.62)
	var fire_i := 0.0 if (is_albedo_only or not (fire_light_on or int(sim.hp) <= 33)) else (light_intensity * 1.18)
	var alarm_i := 0.0 if (is_albedo_only or not alarm_light_on) else (light_intensity * 1.20)

	for m in [_base_mat, _turret_mat, _hub_mat, _compare_mat]:
		if m == null:
			continue
		m.set_shader_parameter("bump_strength", bump_strength)
		m.set_shader_parameter("ambient_light", amb)
		m.set_shader_parameter("key_light_intensity", key_i)
		m.set_shader_parameter("spec_intensity", 0.56 if not is_albedo_only else 0.0)
		m.set_shader_parameter("crew_light_enabled", 1.0 if crew_i > 0.001 else 0.0)
		m.set_shader_parameter("crew_world_pos", crew_world_pos)
		m.set_shader_parameter("crew_light_intensity", crew_i)
		m.set_shader_parameter("crew_light_radius", 165.0)
		m.set_shader_parameter("crew_light_warmth", 0.35)
		m.set_shader_parameter("room_light_enabled", 1.0 if room_i > 0.001 else 0.0)
		m.set_shader_parameter("room_world_pos", room_world_pos)
		m.set_shader_parameter("room_light_intensity", room_i)
		m.set_shader_parameter("room_light_radius", 175.0)
		m.set_shader_parameter("fire_enabled", 1.0 if fire_i > 0.001 else 0.0)
		m.set_shader_parameter("fire_world_pos", fire_world_pos if fire_light_on else Vector2(-8.0, -4.0))
		m.set_shader_parameter("fire_intensity", fire_i)
		m.set_shader_parameter("fire_radius", 165.0)
		m.set_shader_parameter("alarm_enabled", 1.0 if alarm_i > 0.001 else 0.0)
		m.set_shader_parameter("alarm_world_pos", alarm_world_pos)
		m.set_shader_parameter("alarm_intensity", alarm_i)
		m.set_shader_parameter("alarm_radius", 180.0)
		m.set_shader_parameter("sim_time", sim_time)
		m.set_shader_parameter("show_normal_debug", 1.0 if show_norm else 0.0)


var _auto_last_dest := false
var _auto_last_door := false

func _process(delta: float) -> void:
	_poll_js_bridge()
	sim_time += delta
	if fire_impulse > 0.0:
		fire_impulse = maxf(0.0, fire_impulse - delta * 2.3)
	if destroy_flash > 0.0:
		destroy_flash = maxf(0.0, destroy_flash - delta * 1.8)

	if sim_state == "fire":
		var prev_c := int(floor((sim_time - delta) / weapon_cooldown))
		var cur_c := int(floor(sim_time / weapon_cooldown))
		if cur_c > prev_c:
			fire_impulse = 1.0

	# Smooth exponential Camera2D zoom
	var cz := lerpf(_camera.zoom.x, target_zoom, clampf(delta * 12.0, 0.0, 1.0))
	_camera.zoom = Vector2(cz, cz)

	var sim := _get_effective_sim()
	var is_dest_now := (int(sim.hp) == 0 or str(sim.phase) == "destroyed")
	if is_dest_now != _auto_last_dest:
		_auto_last_dest = is_dest_now
		_rebuild_part_visuals()

	# Door auto open/close during charge/fire
	if item_type == "door" and (str(sim.phase) == "charge" or str(sim.phase) == "fire"):
		var want_open := sin(sim_time * 3.0) > 0.0
		if want_open != _auto_last_door:
			_auto_last_door = want_open
			door_open = want_open
			_rebuild_part_visuals()

	# Part rotation + Recoil kickback + Micro-shake
	var fimp := float(sim.fire_imp)
	var dflash := float(sim.dest_flash)
	var rot_rad := deg_to_rad(part_rot_deg)
	var shake := Vector2.ZERO
	if fimp > 0.12 or dflash > 0.08:
		shake = Vector2(sin(sim_time * 92.0), cos(sim_time * 81.0)) * (fimp * 1.8 + dflash * 3.4)
	_part_root.rotation = rot_rad
	_part_root.position = shake

	var recoil := (fimp * fimp * 9.5) if (has_weapon and fimp > 0.01) else 0.0
	if _turret_sprite.visible:
		var sweep := sin(sim_time * 2.2) * 0.18 if (str(sim.phase) == "charge" or str(sim.phase) == "fire") else 0.0
		_turret_sprite.rotation = sweep
		_turret_sprite.position = Vector2(0.0, recoil)
		_base_sprite.position = Vector2.ZERO
	elif not _compare_right_sprite.visible and item_type == "module":
		_base_sprite.position = Vector2(0.0, recoil)

	# Sync real GPU VFX shader rects!
	var dw := _active_sprite_size.x
	var dh := _active_sprite_size.y
	var show_beam := has_weapon and is_beam and int(sim.hp) > 0 and fimp > 0.04
	_beam_rect.visible = show_beam
	if show_beam:
		var is_trac := part_kind.contains("tractor")
		_beam_rect.material = _tractor_mat if is_trac else _beam_mat
		var blen := maxf(110.0, dh * 1.45)
		var bw := 16.0 + fimp * 16.0
		_beam_rect.size = Vector2(blen, bw)
		_beam_rect.position = Vector2(-bw * 0.5, -dh * 0.44)
		_beam_rect.rotation = -PI * 0.5
		if is_trac:
			_tractor_mat.set_shader_parameter("beam_length", blen)
		else:
			_beam_mat.set_shader_parameter("base_color", weapon_color)
			_beam_mat.set_shader_parameter("intensity", 0.65 + fimp * 0.9)
			_beam_mat.set_shader_parameter("beam_length", blen)

	var show_shield := is_shield and int(sim.hp) > 0 and (str(sim.phase) == "charge" or str(sim.phase) == "fire" or fimp > 0.05)
	_shield_rect.visible = show_shield
	if show_shield:
		var ssz := maxf(dw, dh) * 1.75
		_shield_rect.size = Vector2(ssz, ssz)
		_shield_rect.position = Vector2(-ssz * 0.5, -ssz * 0.5)
		_shield_mat.set_shader_parameter("power_level", 1.0 if str(sim.phase) == "fire" else maxf(0.35, float(sim.charge)))
		_shield_mat.set_shader_parameter("facing_angle", -PI * 0.5)
		_shield_mat.set_shader_parameter("hit_flash", fimp)

	_dmg_fire_rect.visible = (int(sim.hp) > 0 and int(sim.hp) <= 33)
	if _dmg_fire_rect.visible:
		_dmg_fire_mat.set_shader_parameter("fire_size", clampf(0.42 + (33.0 - float(sim.hp)) / 50.0, 0.35, 0.85))

	_fire_rect.visible = fire_light_on and not normal_debug_on
	if _fire_rect.visible:
		_fire_rect.position = fire_world_pos - _fire_rect.size * 0.5
		_fire_mat.set_shader_parameter("fire_size", clampf(light_intensity * 0.55, 0.30, 0.80))

	_shockwave_rect.visible = (dflash > 0.02)
	if _shockwave_rect.visible:
		_shockwave_mat.set_shader_parameter("progress", clampf(1.0 - dflash, 0.02, 0.98))

	_sync_shader_uniforms()
	_fg_overlay.queue_redraw()


func _draw_foreground_fx(canvas: CanvasItem) -> void:
	var sim := _get_effective_sim()
	var phase := str(sim.phase)
	var hp := int(sim.hp)
	var charge := float(sim.charge)
	var fimp := float(sim.fire_imp)
	var dw := _active_sprite_size.x
	var dh := _active_sprite_size.y
	var rot_rad := deg_to_rad(part_rot_deg)

	# 1) Interactive dynamic light gizmos (Crew, Fire, Red Warning Beacon)
	if crew_light_on and not normal_debug_on:
		canvas.draw_circle(crew_world_pos, 10.0, Color(0.55, 0.92, 1.0, 0.14))
		canvas.draw_circle(crew_world_pos, 4.2, Color(1.0, 0.88, 0.58, 0.92))
		canvas.draw_arc(crew_world_pos, 4.5, 0.0, TAU, 16, Color.WHITE, 1.1)
	if alarm_light_on and not normal_debug_on:
		var ap := 0.35 + 0.65 * (0.5 + 0.5 * sin(sim_time * 1.1 * TAU))
		canvas.draw_circle(alarm_world_pos, 14.0 * ap, Color(1.0, 0.16, 0.18, 0.18 * ap))
		canvas.draw_circle(alarm_world_pos, 4.5, Color(1.0, 0.22, 0.24, 0.45 + 0.55 * ap))

	# 2) Part-local VFX (FTL charge bar, ballistic shells/flash, thruster plume, cracks, smoke)
	canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)

	if hp > 0 and phase != "offline":
		if has_weapon and (phase == "charge" or phase == "fire"):
			var muzzle_y := -dh * 0.44
			# Muzzle charge energy dot
			var r_c := 5.0 + charge * 9.0
			canvas.draw_circle(Vector2(0.0, muzzle_y), r_c, Color(weapon_color.r, weapon_color.g, weapon_color.b, 0.28 + charge * 0.45))
			canvas.draw_circle(Vector2(0.0, muzzle_y), r_c * 0.42, Color(1.0, 1.0, 1.0, 0.45 + charge * 0.5))
			# FTL charge bar beneath part
			var bw := minf(dw * 0.92, 74.0)
			var by := dh * 0.5 + 6.0
			canvas.draw_rect(Rect2(-bw * 0.5, by, bw, 5.0), Color(0.02, 0.05, 0.09, 0.88), true)
			var fill_c := GOLD if charge >= 0.98 else weapon_color
			canvas.draw_rect(Rect2(-bw * 0.5 + 1.0, by + 1.0, (bw - 2.0) * clampf(charge, 0.0, 1.0), 3.0), fill_c, true)
			canvas.draw_rect(Rect2(-bw * 0.5, by, bw, 5.0), Color(0.24, 0.52, 0.70, 0.9), false, 1.0)

			# Ballistic muzzle flash + flying shell + recoil smoke
			if not is_beam and fimp > 0.04:
				var travel := (1.0 - fimp) * 86.0
				canvas.draw_circle(Vector2(0.0, muzzle_y - 3.0), 8.0 + fimp * 14.0, Color(1.0, 0.62, 0.22, fimp * 0.58))
				canvas.draw_circle(Vector2(0.0, muzzle_y - 3.0), 4.0 + fimp * 6.0, Color(1.0, 0.97, 0.85, fimp * 0.92))
				canvas.draw_line(Vector2(0.0, muzzle_y - travel), Vector2(0.0, muzzle_y - travel - 16.0), Color("#ffe59e"), 2.6)
				var s_a := fimp * 0.34
				canvas.draw_circle(Vector2(-8.0 - travel * 0.14, muzzle_y - 5.0 - travel * 0.1), 4.0 + (1.0 - fimp) * 7.0, Color(0.75, 0.82, 0.88, s_a))
				canvas.draw_circle(Vector2(8.0 + travel * 0.14, muzzle_y - 5.0 - travel * 0.1), 4.0 + (1.0 - fimp) * 7.0, Color(0.75, 0.82, 0.88, s_a))

		if is_thruster and (phase == "charge" or phase == "fire" or fimp > 0.05):
			var boost := (1.35 + 0.35 * fimp) if (phase == "fire" or fimp > 0.1) else (0.55 + 0.55 * charge)
			var flick := 0.88 + 0.20 * sin(sim_time * 36.0)
			var plen := (26.0 + dh * 0.45) * boost * flick
			var pw := maxf(10.0, dw * 0.30)
			var ny := dh * 0.44
			canvas.draw_colored_polygon(PackedVector2Array([Vector2(-pw * 0.5, ny), Vector2(pw * 0.5, ny), Vector2(0.0, ny + plen)]), Color(0.28, 0.82, 1.0, 0.78))
			canvas.draw_colored_polygon(PackedVector2Array([Vector2(-pw * 0.26, ny), Vector2(pw * 0.26, ny), Vector2(0.0, ny + plen * 0.58)]), Color(0.92, 0.98, 1.0, 0.94))

		if is_power and (phase == "charge" or phase == "fire" or fimp > 0.05):
			var p_glow := 0.35 + 0.45 * (0.5 + 0.5 * sin(sim_time * 7.0)) + fimp * 0.3
			canvas.draw_circle(Vector2.ZERO, minf(dw, dh) * 0.42, Color(0.58, 1.0, 0.54, 0.24 * p_glow))

	# Cosmoteer DamageLevels cracks (_33 at <=66%, _66 heavy + electric arc at <=33%)
	if hp > 0 and hp <= 66:
		var heavy := hp <= 33
		var cc := Color(0.04, 0.03, 0.03, 0.92)
		var cw := 2.0 if heavy else 1.4
		canvas.draw_line(Vector2(-dw * 0.28, -dh * 0.22), Vector2(-dw * 0.06, -dh * 0.04), cc, cw)
		canvas.draw_line(Vector2(-dw * 0.06, -dh * 0.04), Vector2(dw * 0.14, dh * 0.18), cc, cw)
		canvas.draw_line(Vector2(-dw * 0.06, -dh * 0.04), Vector2(-dw * 0.18, dh * 0.20), cc, cw)
		if heavy:
			canvas.draw_line(Vector2(dw * 0.26, -dh * 0.24), Vector2(dw * 0.08, -dh * 0.02), cc, cw)
			canvas.draw_line(Vector2(dw * 0.08, -dh * 0.02), Vector2(dw * 0.24, dh * 0.16), cc, cw)
			if sin(sim_time * 23.0) > 0.30:
				canvas.draw_polyline(PackedVector2Array([
					Vector2(dw * 0.10, -dh * 0.06),
					Vector2(dw * 0.18, -dh * 0.16),
					Vector2(dw * 0.26, -dh * 0.08),
				]), Color("#88ecff"), 1.6)

	# Destroyed lingering smoke & short-circuit spark
	if hp == 0:
		for i in 3:
			var p := fmod(sim_time * 0.55 + float(i) * 0.33, 1.0)
			var sx := sin(sim_time * 1.6 + float(i) * 2.1) * (dw * 0.16)
			var sy := -p * (dh * 0.45)
			canvas.draw_circle(Vector2(sx, sy), 4.0 + p * 9.0, Color(0.45, 0.50, 0.56, (1.0 - p) * 0.32))
		if sin(sim_time * 19.0) > 0.55:
			canvas.draw_polyline(PackedVector2Array([Vector2(-5.0, 3.0), Vector2(4.0, -7.0), Vector2(11.0, -2.0)]), GOLD, 1.4)

	canvas.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# Compare divider line
	if _compare_right_sprite.visible:
		canvas.draw_line(Vector2(0.0, -70.0), Vector2(0.0, 70.0), Color(0.43, 0.95, 1.0, 0.45), 1.2)
