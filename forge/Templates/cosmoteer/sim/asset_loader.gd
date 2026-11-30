extends Node

## Runtime asset & resource loader for extracted C:\Temp\Cosmoteer\ assets.
## - Desktop / Headless: loads directly from res://extracted_assets/ (or COSMOTEER_DATA / C:/Temp/Cosmoteer/Data).
## - Web Godot (WASM): asynchronously fetches /cosmoteer-assets/web_atlas.json + web_atlas.png from host origin.
## Gracefully falls back to procedural vector rendering & synthesized SFX if external assets are unavailable.

signal assets_ready(part_count: int)
signal sfx_ready(kind: String, stream: AudioStreamWAV)

const INDEX_PATH := "res://data/asset_index.json"
const BUNDLED_DIR := "res://assets/bundled"
const BUNDLED_ATLAS_JSON := "res://assets/bundled/web_atlas.json"
const BUNDLED_MOTIONS_JSON := "res://assets/bundled/weapon_motions.json"
const BUNDLED_SFX_DIR := "res://assets/bundled/sfx"

static var instance: Node = null

var index: Dictionary = {}
var source_mode := "none"
var data_root := ""
var extracted_root := ""
var atlas_texture: Texture2D = null
var atlas_parts: Dictionary = {}   # id -> {"cutaway": AtlasTexture, "roof": AtlasTexture, "turret": AtlasTexture}
var atlas_sprites: Dictionary = {} # key -> AtlasTexture (clouds, asteroids, crew, shots, explosions)
var motion_texture: Texture2D = null
var motion_frames: Dictionary = {} # key -> AtlasTexture (authentic Cosmoteer multi-frame weapon motions)
var direct_cache: Dictionary = {}  # "id|variant" -> Texture2D
var wav_cache: Dictionary = {}    # sfx_kind -> AudioStreamWAV
var use_original_sprites := true
var loaded_count := 0
var _http_json: HTTPRequest = null
var _http_png: HTTPRequest = null
var _http_sfx: HTTPRequest = null
var _sfx_queue: Array[String] = []
var _sfx_inflight := ""
var _web_origin := ""
var _pending_meta: Dictionary = {}


func _ready() -> void:
	instance = self
	load_index()
	_load_bundled_weapon_motions()
	if _load_bundled_atlas():
		source_mode = "bundled"
		if not OS.has_feature("web"):
			_discover_local_roots()
		return
	if OS.has_feature("web"):
		source_mode = "web_http"
		_start_web_atlas_fetch()
	else:
		source_mode = "local"
		_discover_local_roots()
		_load_local_atlas()


func _load_bundled_atlas() -> bool:
	if not FileAccess.file_exists(BUNDLED_ATLAS_JSON):
		return false
	var meta: Variant = JSON.parse_string(FileAccess.get_file_as_string(BUNDLED_ATLAS_JSON))
	if not meta is Dictionary or not meta.has("parts"):
		return false
	var chunks: Array = meta.get("chunks", [])
	if chunks.is_empty():
		return false
	var parts := PackedStringArray()
	for cname in chunks:
		var cpath := BUNDLED_DIR.path_join(str(cname))
		if not FileAccess.file_exists(cpath):
			return false
		parts.append(FileAccess.get_file_as_string(cpath).strip_edges())
	var raw := Marshalls.base64_to_raw("".join(parts))
	if raw.is_empty():
		return false
	var img := Image.new()
	var fmt := str(meta.get("format", "webp")).to_lower()
	var err := img.load_webp_from_buffer(raw) if fmt == "webp" else img.load_png_from_buffer(raw)
	if err != OK:
		return false
	_apply_atlas(img, meta)
	return loaded_count > 0


func _load_bundled_weapon_motions() -> bool:
	if not FileAccess.file_exists(BUNDLED_MOTIONS_JSON):
		return false
	var meta: Variant = JSON.parse_string(FileAccess.get_file_as_string(BUNDLED_MOTIONS_JSON))
	if not meta is Dictionary or not meta.has("frames"):
		return false
	var chunks: Array = meta.get("chunks", [])
	if chunks.is_empty():
		return false
	var parts := PackedStringArray()
	for cname in chunks:
		var cpath := BUNDLED_DIR.path_join(str(cname))
		if not FileAccess.file_exists(cpath):
			return false
		parts.append(FileAccess.get_file_as_string(cpath).strip_edges())
	var raw := Marshalls.base64_to_raw("".join(parts))
	if raw.is_empty():
		return false
	var img := Image.new()
	var fmt := str(meta.get("format", "webp")).to_lower()
	var err := img.load_webp_from_buffer(raw) if fmt == "webp" else img.load_png_from_buffer(raw)
	if err != OK:
		return false
	motion_texture = ImageTexture.create_from_image(img)
	motion_frames.clear()
	var fdict: Dictionary = meta.get("frames", {})
	for fk in fdict:
		var r: Array = fdict[fk]
		if r.size() == 4:
			var at := AtlasTexture.new()
			at.atlas = motion_texture
			at.region = Rect2(float(r[0]), float(r[1]), float(r[2]), float(r[3]))
			motion_frames[str(fk)] = at
	return not motion_frames.is_empty()


static func get_motion_frame(key: String) -> Texture2D:
	if instance == null or not instance.use_original_sprites:
		return null
	return instance.motion_frames.get(key, null)


func load_index() -> void:
	if not index.is_empty():
		return
	if not FileAccess.file_exists(INDEX_PATH):
		return
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(INDEX_PATH))
	if parsed is Dictionary:
		index = parsed


func _discover_local_roots() -> void:
	var local_extracted := ProjectSettings.globalize_path("res://extracted_assets")
	if DirAccess.dir_exists_absolute(local_extracted):
		extracted_root = local_extracted
		var data_cand := local_extracted.path_join("Data")
		if DirAccess.dir_exists_absolute(data_cand):
			data_root = data_cand
	if data_root.is_empty():
		var env_data := OS.get_environment("COSMOTEER_DATA")
		if not env_data.is_empty() and DirAccess.dir_exists_absolute(env_data):
			data_root = env_data
	if data_root.is_empty() and DirAccess.dir_exists_absolute("C:/Temp/Cosmoteer/Data"):
		data_root = "C:/Temp/Cosmoteer/Data"


func _load_local_atlas() -> void:
	if extracted_root.is_empty():
		return
	var json_path := extracted_root.path_join("web_atlas.json")
	var png_path := extracted_root.path_join("web_atlas.png")
	if not FileAccess.file_exists(json_path) or not FileAccess.file_exists(png_path):
		return
	var meta: Variant = JSON.parse_string(FileAccess.get_file_as_string(json_path))
	if not meta is Dictionary or not meta.has("parts"):
		return
	var img := Image.new()
	if img.load(png_path) != OK:
		return
	_apply_atlas(img, meta)


func _start_web_atlas_fetch() -> void:
	var origin := ""
	if ClassDB.class_exists("JavaScriptBridge"):
		var raw: Variant = JavaScriptBridge.eval("window.location.origin", true)
		if raw is String:
			origin = raw
	if origin.is_empty():
		return
	_web_origin = origin
	_http_json = HTTPRequest.new()
	add_child(_http_json)
	_http_json.request_completed.connect(_on_web_json_done)
	_http_json.request(origin + "/cosmoteer-assets/web_atlas.json")


func _on_web_json_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if result != HTTPRequest.RESULT_SUCCESS or code != 200:
		return
	var meta: Variant = JSON.parse_string(body.get_string_from_utf8())
	if not meta is Dictionary or not meta.has("parts"):
		return
	_pending_meta = meta
	var origin := ""
	if ClassDB.class_exists("JavaScriptBridge"):
		var raw: Variant = JavaScriptBridge.eval("window.location.origin", true)
		if raw is String:
			origin = raw
	_http_png = HTTPRequest.new()
	add_child(_http_png)
	_http_png.request_completed.connect(_on_web_png_done)
	_http_png.request(origin + "/cosmoteer-assets/web_atlas.png")


func _on_web_png_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if result != HTTPRequest.RESULT_SUCCESS or code != 200:
		return
	var img := Image.new()
	if img.load_png_from_buffer(body) != OK:
		return
	_apply_atlas(img, _pending_meta)
	_start_web_sfx_fetch()


func _start_web_sfx_fetch() -> void:
	if _web_origin.is_empty() or index.is_empty():
		return
	_sfx_queue.clear()
	for k in index.get("audio_sfx", {}).keys():
		_sfx_queue.append(str(k))
	if _sfx_queue.is_empty():
		return
	_http_sfx = HTTPRequest.new()
	add_child(_http_sfx)
	_http_sfx.request_completed.connect(_on_web_sfx_done)
	_fetch_next_web_sfx()


func _fetch_next_web_sfx() -> void:
	if _sfx_queue.is_empty():
		_sfx_inflight = ""
		return
	_sfx_inflight = _sfx_queue.pop_front()
	_http_sfx.request(_web_origin + "/cosmoteer-assets/web_sfx/" + _sfx_inflight + ".wav")


func _on_web_sfx_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if result == HTTPRequest.RESULT_SUCCESS and code == 200 and not _sfx_inflight.is_empty():
		var wav := _parse_wav_bytes(body)
		if wav != null:
			wav_cache[_sfx_inflight] = wav
			sfx_ready.emit(_sfx_inflight, wav)
	_fetch_next_web_sfx()


func _apply_atlas(img: Image, meta: Dictionary) -> void:
	atlas_texture = ImageTexture.create_from_image(img)
	atlas_parts.clear()
	atlas_sprites.clear()
	var parts_dict: Dictionary = meta.get("parts", {})
	for pid in parts_dict:
		var variants: Dictionary = parts_dict[pid]
		var entry := {}
		for vname in variants:
			var r: Array = variants[vname]
			if r.size() == 4:
				var at := AtlasTexture.new()
				at.atlas = atlas_texture
				at.region = Rect2(float(r[0]), float(r[1]), float(r[2]), float(r[3]))
				entry[vname] = at
		if not entry.is_empty():
			atlas_parts[pid] = entry
	var sprites_dict: Dictionary = meta.get("sprites", {})
	for skey in sprites_dict:
		var sr: Array = sprites_dict[skey]
		if sr.size() == 4:
			var sat := AtlasTexture.new()
			sat.atlas = atlas_texture
			sat.region = Rect2(float(sr[0]), float(sr[1]), float(sr[2]), float(sr[3]))
			atlas_sprites[skey] = sat
	loaded_count = atlas_parts.size()
	assets_ready.emit(loaded_count)


static func get_part_texture(part_id: String, variant: String = "cutaway") -> Texture2D:
	if instance == null or not instance.use_original_sprites:
		return null
	return instance.resolve_part_texture(part_id, variant)


static func has_part_variant(part_id: String, variant: String) -> bool:
	if instance == null or not instance.use_original_sprites:
		return false
	if not instance.atlas_parts.has(part_id):
		return false
	return (instance.atlas_parts[part_id] as Dictionary).has(variant)


static func get_sprite(key: String) -> Texture2D:
	if instance == null or not instance.use_original_sprites:
		return null
	return instance.atlas_sprites.get(key, null)


func resolve_part_texture(part_id: String, variant: String = "cutaway") -> Texture2D:
	if atlas_parts.has(part_id):
		var variants: Dictionary = atlas_parts[part_id]
		if variant == "turret":
			return variants.get("turret", null)
		if variants.has(variant):
			return variants[variant]
		if variants.has("cutaway"):
			return variants["cutaway"]
		if variants.has("roof"):
			return variants["roof"]
	if variant == "turret":
		return null
	if data_root.is_empty() or index.is_empty():
		return null
	var cache_key := part_id + "|" + variant
	if direct_cache.has(cache_key):
		return direct_cache[cache_key]
	var rec: Dictionary = index.get("part_sprites", {}).get(part_id, {})
	if rec.is_empty():
		direct_cache[cache_key] = null
		return null
	var rel := ""
	if variant == "roof" and rec.has("roof"):
		rel = str(rec.roof)
	elif rec.has("floor"):
		rel = str(rec.floor)
	elif rec.has("blueprint"):
		rel = str(rec.blueprint)
	elif rec.has("roof"):
		rel = str(rec.roof)
	if rel.is_empty():
		direct_cache[cache_key] = null
		return null
	var abs_path := data_root.path_join(rel)
	if not FileAccess.file_exists(abs_path):
		direct_cache[cache_key] = null
		return null
	var img := Image.new()
	if img.load(abs_path) != OK:
		direct_cache[cache_key] = null
		return null
	var tex := ImageTexture.create_from_image(img)
	direct_cache[cache_key] = tex
	return tex


func load_sfx_wav(kind: String) -> AudioStreamWAV:
	if wav_cache.has(kind):
		return wav_cache[kind]
	var bundled_sfx := BUNDLED_SFX_DIR.path_join(kind + ".txt")
	if FileAccess.file_exists(bundled_sfx):
		var raw_b64 := FileAccess.get_file_as_string(bundled_sfx).strip_edges()
		if not raw_b64.is_empty():
			var bwav := _parse_wav_bytes(Marshalls.base64_to_raw(raw_b64))
			if bwav != null:
				wav_cache[kind] = bwav
				return bwav
	if data_root.is_empty() or index.is_empty():
		return null
	var rel: String = str(index.get("audio_sfx", {}).get(kind, ""))
	if rel.is_empty():
		return null
	var abs_path := data_root.path_join(rel)
	if not FileAccess.file_exists(abs_path):
		return null
	var wav := _parse_wav_file(abs_path)
	if wav != null:
		wav_cache[kind] = wav
	return wav


static func _parse_wav_file(abs_path: String) -> AudioStreamWAV:
	return _parse_wav_bytes(FileAccess.get_file_as_bytes(abs_path))


static func _parse_wav_bytes(bytes: PackedByteArray) -> AudioStreamWAV:
	if bytes.size() < 44:
		return null
	if bytes.slice(0, 4).get_string_from_ascii() != "RIFF" or bytes.slice(8, 12).get_string_from_ascii() != "WAVE":
		return null
	var offset := 12
	var audio_format := 1
	var channels := 1
	var sample_rate := 44100
	var bits_per_sample := 16
	var pcm := PackedByteArray()
	while offset + 8 <= bytes.size():
		var chunk_id := bytes.slice(offset, offset + 4).get_string_from_ascii()
		var chunk_size := int(bytes.decode_u32(offset + 4))
		offset += 8
		if offset + chunk_size > bytes.size():
			break
		if chunk_id == "fmt " and chunk_size >= 16:
			audio_format = int(bytes.decode_u16(offset))
			channels = int(bytes.decode_u16(offset + 2))
			sample_rate = int(bytes.decode_u32(offset + 4))
			bits_per_sample = int(bytes.decode_u16(offset + 14))
		elif chunk_id == "data":
			pcm = bytes.slice(offset, offset + chunk_size)
		offset += chunk_size + (chunk_size & 1)
	if audio_format != 1 or pcm.is_empty() or not (bits_per_sample in [8, 16]):
		return null
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS if bits_per_sample == 16 else AudioStreamWAV.FORMAT_8_BITS
	wav.mix_rate = sample_rate
	wav.stereo = channels >= 2
	wav.data = pcm
	return wav
