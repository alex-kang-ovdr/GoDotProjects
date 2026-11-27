class_name DefsDatabase
extends RefCounted

## Lazy-loading Godot 4 reader for extracted R_world Defs, i18n, Source reference, and Unity assets.

const DEFAULT_ROOT := "res://data/defs"
const DEFAULT_I18N_ROOT := "res://data/i18n"
const DEFAULT_SOURCE_ROOT := "res://data/source_reference"
const DEFAULT_ASSETS_MANIFEST_ROOT := "res://data/assets_manifest"
const DEFAULT_TEXT_ASSETS_ROOT := "res://data/unity_text_assets"

var root_path: String = DEFAULT_ROOT
var i18n_root: String = DEFAULT_I18N_ROOT
var source_root: String = DEFAULT_SOURCE_ROOT
var assets_manifest_root: String = DEFAULT_ASSETS_MANIFEST_ROOT
var text_assets_root: String = DEFAULT_TEXT_ASSETS_ROOT

var _manifest: Dictionary = {}
var _by_type_cache: Dictionary = {}
var _catalog_cache: Dictionary = {}
var _json_cache: Dictionary = {}
var _texture_cache: Dictionary = {}


func _init(p_root_path: String = DEFAULT_ROOT) -> void:
	root_path = p_root_path


func clear_cache() -> void:
	_manifest.clear()
	_by_type_cache.clear()
	_catalog_cache.clear()
	_json_cache.clear()
	_texture_cache.clear()


# --- Defs API ---

func get_manifest() -> Dictionary:
	if _manifest.is_empty():
		var loaded: Variant = _load_json(root_path.path_join("manifest.json"))
		if loaded is Dictionary:
			_manifest = loaded
	return _manifest


func list_def_types() -> PackedStringArray:
	var manifest := get_manifest()
	var by_type: Dictionary = manifest.get("by_type", {})
	var keys := PackedStringArray()
	for k in by_type.keys():
		keys.append(str(k))
	keys.sort()
	return keys


func list_catalogs() -> PackedStringArray:
	var manifest := get_manifest()
	var catalogs: Dictionary = manifest.get("catalogs", {})
	var keys := PackedStringArray()
	for k in catalogs.keys():
		keys.append(str(k))
	keys.sort()
	return keys


func get_defs_by_type(def_type: String) -> Dictionary:
	if _by_type_cache.has(def_type):
		return _by_type_cache[def_type]
	var manifest := get_manifest()
	var by_type: Dictionary = manifest.get("by_type", {})
	var rel_path: String = by_type.get(def_type, {}).get("file", "by_type/%s.json" % def_type)
	var loaded: Variant = _load_json(root_path.path_join(rel_path))
	if loaded is Dictionary and loaded.get("defs") is Dictionary:
		var defs: Dictionary = loaded["defs"]
		_by_type_cache[def_type] = defs
		return defs
	return {}


func get_def(def_type: String, def_name: String) -> Dictionary:
	var defs := get_defs_by_type(def_type)
	var item: Variant = defs.get(def_name)
	return item if item is Dictionary else {}


func get_catalog(domain: String) -> Dictionary:
	if _catalog_cache.has(domain):
		return _catalog_cache[domain]
	var manifest := get_manifest()
	var catalogs: Dictionary = manifest.get("catalogs", {})
	var rel_path: String = catalogs.get(domain, {}).get("file", "catalog/%s.json" % domain)
	var loaded: Variant = _load_json(root_path.path_join(rel_path))
	if loaded is Dictionary and loaded.get("items") is Dictionary:
		var items: Dictionary = loaded["items"]
		_catalog_cache[domain] = items
		return items
	return {}


func get_catalog_item(domain: String, def_name: String) -> Dictionary:
	var items := get_catalog(domain)
	var item: Variant = items.get(def_name)
	return item if item is Dictionary else {}


func get_abstract_templates() -> Dictionary:
	return _load_cached_dict(root_path.path_join("abstract_templates.json")).get("templates", {})


func get_dlc_gated_defs() -> Dictionary:
	return _load_cached_dict(root_path.path_join("dlc_gated_defs.json"))


# --- i18n API (ko / en + 27 extra languages) ---

func get_i18n_manifest() -> Dictionary:
	return _load_cached_dict(i18n_root.path_join("manifest.json"))


func list_all_languages() -> PackedStringArray:
	var m := get_i18n_manifest()
	var keys := PackedStringArray()
	for k in m.get("languages", {}).keys():
		keys.append(str(k))
	for k in m.get("extra_languages", {}).keys():
		keys.append(str(k))
	keys.sort()
	return keys


func get_keyed(key: String, lang: String = "ko", fallback: String = "") -> String:
	var tbl := _load_cached_dict(i18n_root.path_join("%s/keyed.json" % lang))
	if tbl.has(key):
		return str(tbl[key])
	if lang != "en":
		var en_tbl := _load_cached_dict(i18n_root.path_join("en/keyed.json"))
		if en_tbl.has(key):
			return str(en_tbl[key])
	return fallback if not fallback.is_empty() else key


func get_string_bank(bank_path: String, lang: String = "ko") -> Array:
	var tbl := _load_cached_dict(i18n_root.path_join("%s/strings.json" % lang))
	var val: Variant = tbl.get(bank_path)
	return val if val is Array else []


func get_def_i18n(def_type: String, def_name: String, lang: String = "ko") -> Dictionary:
	if lang == "ko":
		var labels := _load_cached_dict(i18n_root.path_join("ko/def_labels.json"))
		var by_type: Variant = labels.get(def_type)
		if by_type is Dictionary and by_type.get(def_name) is Dictionary:
			return by_type[def_name]
	return {}


func get_def_label(def_type: String, def_name: String, lang: String = "ko") -> String:
	var loc := get_def_i18n(def_type, def_name, lang)
	if loc.has("label"):
		return str(loc["label"])
	var def_data := get_def(def_type, def_name)
	return str(def_data.get("label", def_name))


# --- Source & ModUpdating Reference API ---

func get_source_manifest() -> Dictionary:
	return _load_cached_dict(source_root.path_join("manifest.json"))


func get_source_group(group: String) -> Dictionary:
	return _load_cached_dict(source_root.path_join("%s_source.json" % group.to_lower()))


func get_source_constants_and_types() -> Dictionary:
	return _load_cached_dict(source_root.path_join("constants_and_types.json"))


func get_mod_updating() -> Dictionary:
	return _load_cached_dict(source_root.path_join("mod_updating.json"))


func get_core_about() -> Dictionary:
	return _load_cached_dict(source_root.path_join("core_about.json"))


func get_runtime_metadata() -> Dictionary:
	return _load_cached_dict(source_root.path_join("runtime_metadata.json"))


# --- Unity Extracted Assets & TextAssets API ---

func get_assets_manifest() -> Dictionary:
	return _load_cached_dict(assets_manifest_root.path_join("unity_assets_manifest.json"))


func get_defs_asset_links() -> Dictionary:
	return _load_cached_dict(assets_manifest_root.path_join("defs_asset_links.json"))


func get_materials_and_shaders() -> Dictionary:
	return _load_cached_dict(assets_manifest_root.path_join("materials_and_shaders.json"))


func get_monoscripts_index() -> Dictionary:
	return _load_cached_dict(assets_manifest_root.path_join("monoscripts_index.json"))


func get_unity_settings_and_scenes() -> Dictionary:
	return _load_cached_dict(assets_manifest_root.path_join("unity_settings_and_scenes.json"))


func get_unity_text_assets_manifest() -> Dictionary:
	return _load_cached_dict(text_assets_root.path_join("manifest.json"))


func get_pawn_names() -> Dictionary:
	return _load_cached_dict(text_assets_root.path_join("pawn_names.json")).get("names", {})


func get_player_created_bios() -> Dictionary:
	return _load_cached_dict(text_assets_root.path_join("player_created_bios.json"))


func resolve_texture_paths(tex_path: String) -> PackedStringArray:
	var out := PackedStringArray()
	var links: Dictionary = get_defs_asset_links().get("textures", {}).get("links", {})
	var found: Variant = links.get(tex_path)
	if found is Array:
		for item in found:
			out.append(str(item))
		return out
	# Direct ResourceManager fallback
	var low := tex_path.strip_edges().trim_prefix("/").to_lower()
	var key := low if low.begins_with("textures/") else "textures/" + low
	var tex_entry: Variant = get_assets_manifest().get("textures", {}).get(key)
	if tex_entry is Dictionary and tex_entry.has("file"):
		out.append(str(tex_entry["file"]))
	return out


func resolve_audio_paths(clip_path: String) -> PackedStringArray:
	var out := PackedStringArray()
	var links: Dictionary = get_defs_asset_links().get("audio", {}).get("links", {})
	var found: Variant = links.get(clip_path)
	if found is Array:
		for item in found:
			out.append(str(item))
		return out
	var low := clip_path.strip_edges().trim_prefix("/").to_lower()
	var key := low if low.begins_with("sounds/") else "sounds/" + low
	var aud_entry: Variant = get_assets_manifest().get("audio", {}).get(key)
	if aud_entry is Dictionary and aud_entry.has("file"):
		out.append(str(aud_entry["file"]))
	return out


func load_texture_from_path(res_path: String) -> Texture2D:
	if _texture_cache.has(res_path):
		return _texture_cache[res_path]
	var abs_path := ProjectSettings.globalize_path(res_path)
	if not FileAccess.file_exists(abs_path):
		return null
	var img := Image.load_from_file(abs_path)
	if img == null or img.is_empty():
		return null
	var tex := ImageTexture.create_from_image(img)
	_texture_cache[res_path] = tex
	return tex


func load_audio_from_path(res_path: String) -> AudioStream:
	var abs_path := ProjectSettings.globalize_path(res_path)
	if not FileAccess.file_exists(abs_path):
		return null
	if res_path.to_lower().ends_with(".ogg"):
		return AudioStreamOggVorbis.load_from_file(abs_path)
	if res_path.to_lower().ends_with(".wav"):
		return AudioStreamWAV.load_from_file(abs_path)
	return null


# --- Type Conversion Helpers ---

static func to_vector2(value: Variant, fallback: Vector2 = Vector2.ZERO) -> Vector2:
	if value is Array and value.size() >= 2:
		return Vector2(float(value[0]), float(value[1]))
	return fallback


static func to_vector2i(value: Variant, fallback: Vector2i = Vector2i.ZERO) -> Vector2i:
	if value is Array and value.size() >= 2:
		return Vector2i(int(value[0]), int(value[1]))
	return fallback


static func to_vector3(value: Variant, fallback: Vector3 = Vector3.ZERO) -> Vector3:
	if value is Array and value.size() >= 3:
		return Vector3(float(value[0]), float(value[1]), float(value[2]))
	return fallback


static func to_color(value: Variant, fallback: Color = Color.WHITE) -> Color:
	if value is Array and value.size() >= 3:
		var r := float(value[0])
		var g := float(value[1])
		var b := float(value[2])
		var a := float(value[3]) if value.size() >= 4 else 1.0
		if r > 1.0 or g > 1.0 or b > 1.0 or a > 1.0:
			var a8 := a / 255.0 if value.size() >= 4 and a > 1.0 else a
			return Color(r / 255.0, g / 255.0, b / 255.0, a8)
		return Color(r, g, b, a)
	return fallback


static func to_range(value: Variant, fallback: Vector2 = Vector2.ZERO) -> Vector2:
	if value is Dictionary and value.has("min") and value.has("max"):
		return Vector2(float(value["min"]), float(value["max"]))
	if value is int or value is float:
		var n := float(value)
		return Vector2(n, n)
	return fallback


func _load_cached_dict(path: String) -> Dictionary:
	if _json_cache.has(path):
		return _json_cache[path]
	var loaded: Variant = _load_json(path)
	if loaded is Dictionary:
		_json_cache[path] = loaded
		return loaded
	return {}


func _load_json(path: String) -> Variant:
	if not FileAccess.file_exists(path):
		push_error("DefsDatabase: file not found: %s" % path)
		return null
	var text := FileAccess.get_file_as_string(path)
	if text.is_empty():
		push_error("DefsDatabase: failed to read file: %s" % path)
		return null
	var parser := JSON.new()
	var err := parser.parse(text)
	if err != OK:
		push_error("DefsDatabase: JSON parse error in %s (line %d): %s" % [path, parser.get_error_line(), parser.get_error_message()])
		return null
	return parser.data
