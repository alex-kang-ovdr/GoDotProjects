class_name BulkheadArtAssets
extends RefCounted

## 10종 격벽(B01~B10) · 10종 도어(D01~D10) 빌드모드 타일 규격(Balance.CELL = 42px) 스프라이트 + 범프(노멀)맵 로더
## + 게임 전역 선택 스타일(active_bulkhead_id / active_door_id) 및 셰이더 파라미터 영속 저장소.

const MANIFEST_PATH := "res://assets/bulkhead_sprites/manifest.json"
const SAVE_PATH := "user://bulkhead_art_selection.json"
const BUMP_SHADER_PATH := "res://assets/shaders/bulkhead_bump_lit.gdshader"

static var _loaded := false
static var _bulkheads: Array[Dictionary] = []
static var _doors: Array[Dictionary] = []
static var _bulkhead_by_id: Dictionary = {}
static var _door_by_id: Dictionary = {}
static var _tex_cache: Dictionary = {}
static var _bump_shader: Shader = null

static var active_bulkhead_id := "B01"
static var active_door_id := "D01"
static var use_art_sprites := true

static var shader_params: Dictionary = {
	"bump_strength": 1.10,
	"probe_strength": 0.72,
	"ambient_light": 0.38,
	"key_light_intensity": 0.42,
	"spec_intensity": 0.48,
	"crew_light_intensity": 0.72,
	"crew_light_radius": 88.0,
	"crew_light_warmth": 0.30,
	"room_light_intensity": 0.55,
	"room_light_radius": 88.0,
	"fire_intensity": 0.72,
	"fire_radius": 96.0,
	"fire_flicker_speed": 6.5,
	"alarm_intensity": 0.78,
	"alarm_radius": 105.0,
	"alarm_pulse_hz": 1.10,
}

static func ensure_loaded() -> bool:
	if _loaded:
		return not _bulkheads.is_empty() and not _doors.is_empty()
	_loaded = true
	_bulkheads.clear()
	_doors.clear()
	_bulkhead_by_id.clear()
	_door_by_id.clear()

	if FileAccess.file_exists(MANIFEST_PATH):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(MANIFEST_PATH))
		if parsed is Dictionary:
			var md: Dictionary = parsed
			for item in md.get("bulkheads", []):
				if item is Dictionary:
					var d: Dictionary = item
					_bulkheads.append(d)
					_bulkhead_by_id[str(d.get("id", ""))] = d
			for item2 in md.get("doors", []):
				if item2 is Dictionary:
					var d2: Dictionary = item2
					_doors.append(d2)
					_door_by_id[str(d2.get("id", ""))] = d2
	_load_saved_selection()
	return not _bulkheads.is_empty() and not _doors.is_empty()

static func _load_saved_selection() -> void:
	if not FileAccess.file_exists(SAVE_PATH):
		return
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(SAVE_PATH))
	if not (parsed is Dictionary):
		return
	var d: Dictionary = parsed
	var bid := str(d.get("bulkhead_id", "B01"))
	var did := str(d.get("door_id", "D01"))
	if _bulkhead_by_id.has(bid):
		active_bulkhead_id = bid
	if _door_by_id.has(did):
		active_door_id = did
	if int(d.get("schema_version", 1)) >= 3 and d.has("shader_params") and d.shader_params is Dictionary:
		for k in (d.shader_params as Dictionary).keys():
			if shader_params.has(k):
				shader_params[k] = float((d.shader_params as Dictionary)[k])

static func save_selection() -> void:
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify({
			"schema_version": 3,
			"bulkhead_id": active_bulkhead_id,
			"door_id": active_door_id,
			"shader_params": shader_params,
		}))

static func set_active_styles(bulkhead_id: String, door_id: String, persist: bool = true) -> void:
	ensure_loaded()
	if _bulkhead_by_id.has(bulkhead_id):
		active_bulkhead_id = bulkhead_id
	if _door_by_id.has(door_id):
		active_door_id = door_id
	if persist:
		save_selection()

static func get_bulkheads() -> Array[Dictionary]:
	ensure_loaded()
	return _bulkheads

static func get_doors() -> Array[Dictionary]:
	ensure_loaded()
	return _doors

static func get_bulkhead_meta(bid: String) -> Dictionary:
	ensure_loaded()
	return _bulkhead_by_id.get(bid, _bulkheads[0] if not _bulkheads.is_empty() else {})

static func get_door_meta(did: String) -> Dictionary:
	ensure_loaded()
	return _door_by_id.get(did, _doors[0] if not _doors.is_empty() else {})

static func get_bump_shader() -> Shader:
	if _bump_shader == null:
		_bump_shader = load(BUMP_SHADER_PATH) as Shader
	return _bump_shader

static func _load_tex(res_path: String) -> Texture2D:
	if res_path.is_empty():
		return null
	if _tex_cache.has(res_path):
		return _tex_cache[res_path] as Texture2D
	var tex: Texture2D = null
	if ResourceLoader.exists(res_path):
		tex = load(res_path) as Texture2D
	if tex == null:
		var abs_path := ProjectSettings.globalize_path(res_path)
		if FileAccess.file_exists(abs_path):
			var img := Image.new()
			if img.load(abs_path) == OK:
				tex = ImageTexture.create_from_image(img)
	if tex != null:
		_tex_cache[res_path] = tex
	return tex

static func get_bulkhead_textures(bid: String = "") -> Dictionary:
	ensure_loaded()
	var id := active_bulkhead_id if bid.is_empty() else bid
	var meta := get_bulkhead_meta(id)
	if meta.is_empty():
		return {}
	return {
		"id": id,
		"seg_albedo": _load_tex(str(meta.get("seg_albedo", ""))),
		"seg_normal": _load_tex(str(meta.get("seg_normal", ""))),
		"hub_albedo": _load_tex(str(meta.get("hub_albedo", ""))),
		"hub_normal": _load_tex(str(meta.get("hub_normal", ""))),
	}

static func get_door_textures(did: String = "") -> Dictionary:
	ensure_loaded()
	var id := active_door_id if did.is_empty() else did
	var meta := get_door_meta(id)
	if meta.is_empty():
		return {}
	return {
		"id": id,
		"closed_albedo": _load_tex(str(meta.get("closed_albedo", ""))),
		"closed_normal": _load_tex(str(meta.get("closed_normal", ""))),
		"open_albedo": _load_tex(str(meta.get("open_albedo", ""))),
		"open_normal": _load_tex(str(meta.get("open_normal", ""))),
	}

## 레벨(1..3)에 따라 기본 스타일(B01/D01)은 Lv1→B01/D01, Lv2→B02/D02, Lv3→B03/D03로 자동 매핑하고,
## 사용자가 커스텀 스타일(B04~B10, BH_01~12 등)을 명시 지정한 경우 해당 스타일을 유지한다.
static func style_id_for_wall_level(level: int) -> String:
	ensure_loaded()
	if not active_bulkhead_id.is_empty() and active_bulkhead_id != "B01" and _bulkhead_by_id.has(active_bulkhead_id):
		return active_bulkhead_id
	return "B01" if level <= 1 else ("B02" if level == 2 else "B03")

static func style_id_for_door_level(level: int) -> String:
	ensure_loaded()
	if not active_door_id.is_empty() and active_door_id != "D01" and _door_by_id.has(active_door_id):
		return active_door_id
	return "D01" if level <= 1 else ("D02" if level == 2 else "D03")

static func apply_params_to_material(
	mat: ShaderMaterial,
	normal_tex: Texture2D,
	fire_on: bool,
	fire_pos: Vector2,
	alarm_on: bool,
	alarm_pos: Vector2,
	t_sec: float,
	normal_debug: bool = false,
	light_grid_tex: Texture2D = null,
	deck_origin: Vector2 = Vector2(-189.0, -105.0),
	deck_size: Vector2 = Vector2(378.0, 210.0),
	crew_on: bool = true,
	crew_pos: Vector2 = Vector2.ZERO,
	room_on: bool = true,
	room_pos: Vector2 = Vector2(-126.0, -42.0)
) -> void:
	if mat == null:
		return
	if normal_tex != null:
		mat.set_shader_parameter("normal_tex", normal_tex)
		mat.set_shader_parameter("use_normal_tex", 1.0)
	else:
		mat.set_shader_parameter("use_normal_tex", 0.0)
	if light_grid_tex != null:
		mat.set_shader_parameter("light_grid_tex", light_grid_tex)
		mat.set_shader_parameter("use_light_grid", 1.0)
		mat.set_shader_parameter("deck_origin", deck_origin)
		mat.set_shader_parameter("deck_size", deck_size)
	else:
		mat.set_shader_parameter("use_light_grid", 0.0)
	for k in shader_params.keys():
		mat.set_shader_parameter(str(k), float(shader_params[k]))
	mat.set_shader_parameter("crew_light_enabled", 1.0 if crew_on else 0.0)
	mat.set_shader_parameter("crew_world_pos", crew_pos)
	mat.set_shader_parameter("room_light_enabled", 1.0 if room_on else 0.0)
	mat.set_shader_parameter("room_world_pos", room_pos)
	mat.set_shader_parameter("fire_enabled", 1.0 if fire_on else 0.0)
	mat.set_shader_parameter("fire_world_pos", fire_pos)
	mat.set_shader_parameter("alarm_enabled", 1.0 if alarm_on else 0.0)
	mat.set_shader_parameter("alarm_world_pos", alarm_pos)
	mat.set_shader_parameter("sim_time", t_sec)
	mat.set_shader_parameter("show_normal_debug", 1.0 if normal_debug else 0.0)
