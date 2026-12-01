class_name CosmoteerAssets
extends RefCounted

const ATLAS_DIR := "res://assets/cosmoteer"
const ATLAS_JSON_PATH := "res://assets/cosmoteer/web_atlas.json"
const MOTION_JSON_PATH := "res://assets/cosmoteer/weapon_motions.json"

static var _loaded := false
static var _atlas_texture: Texture2D = null
static var _atlas_image: Image = null
static var _part_textures: Dictionary = {}   # cosmo_id -> {"cutaway": AtlasTexture, "roof": AtlasTexture, "turret": AtlasTexture}
static var _sprite_textures: Dictionary = {} # key -> AtlasTexture
static var _standalone_sprites: Dictionary = {} # key -> ImageTexture (셰이더 UV 0..1 / repeat_enable 전용)
static var _motion_texture: Texture2D = null
static var _motion_frames: Dictionary = {}   # frame_key -> AtlasTexture (107 authentic Cosmoteer weapon motion frames)

const MODULE_TO_COSMO := {
	# 무기
	"laser": "cosmoteer.laser_blaster_small",
	"cosmo_heavy_laser": "cosmoteer.laser_blaster_large",
	"cosmo_disruptor": "cosmoteer.disruptor",
	"cosmo_ion_beam": "cosmoteer.ion_beam_emitter",
	"cosmo_cannon_med": "cosmoteer.cannon_med",
	"cosmo_cannon_large": "cosmoteer.cannon_large",
	"cosmo_cannon_deck": "cosmoteer.cannon_deck",
	"cosmo_chaingun": "cosmoteer.chaingun",
	"cosmo_flak": "cosmoteer.flak_cannon_large",
	"cosmo_pd": "cosmoteer.point_defense",
	"cosmo_mining_laser": "cosmoteer.mining_laser_small",
	"cosmo_resonance_turret": "cosmoteer.resonance_beam_turret",
	"cosmo_tractor_beam": "cosmoteer.tractor_beam_emitter",
	"railgun": "cosmoteer.railgun_launcher",
	"cosmo_railgun_accelerator": "cosmoteer.railgun_accelerator",
	"cosmo_railgun_loader": "cosmoteer.railgun_loader",
	"missile_launcher": "cosmoteer.missile_launcher",
	"mini_missile_launcher": "cosmoteer.missile_launcher",
	"machine_gun": "cosmoteer.cannon_med",
	# 장갑·구조·방어
	"cosmo_armor": "cosmoteer.armor",
	"cosmo_armor_2x1": "cosmoteer.armor_2x1",
	"cosmo_armor_wedge": "cosmoteer.armor_wedge",
	"cosmo_structure": "cosmoteer.structure",
	"cosmo_shield_small": "cosmoteer.shield_gen_small",
	"cosmo_shield_large": "cosmoteer.shield_gen_large",
	# 추진
	"cosmo_thruster_small": "cosmoteer.thruster_small",
	"cosmo_thruster_med": "cosmoteer.thruster_med",
	"cosmo_thruster_large": "cosmoteer.thruster_large",
	"cosmo_thruster_boost": "cosmoteer.thruster_boost",
	"cosmo_thruster_2way": "cosmoteer.thruster_small_2way",
	"cosmo_engine_room": "cosmoteer.engine_room",
	# 전력·열
	"cosmo_reactor_small": "cosmoteer.reactor_small",
	"cosmo_reactor_med": "cosmoteer.reactor_med",
	"cosmo_power_storage": "cosmoteer.power_storage",
	"cosmo_radiator": "cosmoteer.radiator",
	# 지원·제어·통로
	"cosmo_corridor": "cosmoteer.corridor",
	"cosmo_conveyor": "cosmoteer.conveyor",
	"cosmo_airlock": "cosmoteer.airlock",
	"cosmo_extinguisher": "cosmoteer.fire_extinguisher",
	"cosmo_cockpit": "cosmoteer.control_room_small",
	"cosmo_control_small": "cosmoteer.control_room_small",
	"cosmo_control_med": "cosmoteer.control_room_med",
	"cosmo_control_large": "cosmoteer.control_room_large",
	"cosmo_sensor_array": "cosmoteer.sensor_array",
	"cosmo_crew_quarters": "cosmoteer.crew_quarters_small",
	"cosmo_storage": "cosmoteer.storage_2x2",
	"cosmo_hyperdrive": "cosmoteer.hyperdrive_small",
}

static func ensure_loaded() -> bool:
	if _loaded:
		return _atlas_texture != null
	_loaded = true
	if not FileAccess.file_exists(ATLAS_JSON_PATH):
		return false
	var meta: Variant = JSON.parse_string(FileAccess.get_file_as_string(ATLAS_JSON_PATH))
	if not (meta is Dictionary) or not meta.has("parts"):
		return false
	var chunks: Array = meta.get("chunks", [])
	if chunks.is_empty():
		return false
	var b64_parts := PackedStringArray()
	for cname in chunks:
		var cpath := ATLAS_DIR.path_join(str(cname))
		if not FileAccess.file_exists(cpath):
			return false
		b64_parts.append(FileAccess.get_file_as_string(cpath).strip_edges())
	var raw := Marshalls.base64_to_raw("".join(b64_parts))
	if raw.is_empty():
		return false
	var img := Image.new()
	var fmt := str(meta.get("format", "webp")).to_lower()
	var err := img.load_webp_from_buffer(raw) if fmt == "webp" else img.load_png_from_buffer(raw)
	if err != OK:
		return false
	_atlas_image = img
	_atlas_texture = ImageTexture.create_from_image(img)
	var parts_dict: Dictionary = meta.get("parts", {})
	for pid in parts_dict:
		var entry: Dictionary = parts_dict[pid]
		var tex_map := {}
		for variant in ["cutaway", "roof", "turret"]:
			if entry.has(variant):
				var arr: Array = entry[variant]
				if arr.size() == 4:
					var at := AtlasTexture.new()
					at.atlas = _atlas_texture
					at.region = Rect2(float(arr[0]), float(arr[1]), float(arr[2]), float(arr[3]))
					tex_map[variant] = at
		if not tex_map.is_empty():
			_part_textures[str(pid)] = tex_map
	var sprites_dict: Dictionary = meta.get("sprites", {})
	for skey in sprites_dict:
		var arr: Array = sprites_dict[skey]
		if arr.size() == 4:
			var at := AtlasTexture.new()
			at.atlas = _atlas_texture
			at.region = Rect2(float(arr[0]), float(arr[1]), float(arr[2]), float(arr[3]))
			_sprite_textures[str(skey)] = at
	_load_weapon_motions()
	return _atlas_texture != null

static func _load_weapon_motions() -> bool:
	if not FileAccess.file_exists(MOTION_JSON_PATH):
		return false
	var meta: Variant = JSON.parse_string(FileAccess.get_file_as_string(MOTION_JSON_PATH))
	if not (meta is Dictionary) or not meta.has("frames"):
		return false
	var chunks: Array = meta.get("chunks", [])
	if chunks.is_empty():
		return false
	var b64_parts := PackedStringArray()
	for cname in chunks:
		var cpath := ATLAS_DIR.path_join(str(cname))
		if not FileAccess.file_exists(cpath):
			return false
		b64_parts.append(FileAccess.get_file_as_string(cpath).strip_edges())
	var raw := Marshalls.base64_to_raw("".join(b64_parts))
	if raw.is_empty():
		return false
	var img := Image.new()
	var fmt := str(meta.get("format", "webp")).to_lower()
	var err := img.load_webp_from_buffer(raw) if fmt == "webp" else img.load_png_from_buffer(raw)
	if err != OK:
		return false
	if img.get_format() != Image.FORMAT_RGBA8:
		img.convert(Image.FORMAT_RGBA8)
	var fdict: Dictionary = meta.get("frames", {})
	# 원작 가산 발광 오버레이 프레임(검은 배경 alpha=255)을 휘도 기반 투명 알파로 변환해
	# 일반 draw_texture_rect 렌더에서도 검은 사각형 배경이 생기지 않게 처리한다.
	for fk in fdict:
		var r: Array = fdict[fk]
		if r.size() != 4:
			continue
		var rx := int(r[0])
		var ry := int(r[1])
		var rw := int(r[2])
		var rh := int(r[3])
		if rw <= 1 or rh <= 1 or rx < 0 or ry < 0 or rx + rw > img.get_width() or ry + rh > img.get_height():
			continue
		var c0 := img.get_pixel(rx, ry)
		var c1 := img.get_pixel(rx + rw - 1, ry)
		var c2 := img.get_pixel(rx, ry + rh - 1)
		var c3 := img.get_pixel(rx + rw - 1, ry + rh - 1)
		var all_opaque_black := (
			c0.a > 0.92 and maxf(c0.r, maxf(c0.g, c0.b)) < 0.08
			and c1.a > 0.92 and maxf(c1.r, maxf(c1.g, c1.b)) < 0.08
			and c2.a > 0.92 and maxf(c2.r, maxf(c2.g, c2.b)) < 0.08
			and c3.a > 0.92 and maxf(c3.r, maxf(c3.g, c3.b)) < 0.08
		)
		if all_opaque_black:
			for py in range(ry, ry + rh):
				for px in range(rx, rx + rw):
					var px_col := img.get_pixel(px, py)
					var lum := maxf(px_col.r, maxf(px_col.g, px_col.b))
					var na := clampf((lum - 0.025) * 1.35, 0.0, 1.0)
					if na <= 0.001:
						img.set_pixel(px, py, Color(0.0, 0.0, 0.0, 0.0))
					else:
						img.set_pixel(px, py, Color(minf(1.0, px_col.r / na), minf(1.0, px_col.g / na), minf(1.0, px_col.b / na), na))
	_motion_texture = ImageTexture.create_from_image(img)
	_motion_frames.clear()
	for fk in fdict:
		var r: Array = fdict[fk]
		if r.size() == 4:
			var at := AtlasTexture.new()
			at.atlas = _motion_texture
			at.region = Rect2(float(r[0]), float(r[1]), float(r[2]), float(r[3]))
			_motion_frames[str(fk)] = at
	return not _motion_frames.is_empty()

static func part_count() -> int:
	ensure_loaded()
	return _part_textures.size()

static func sprite_count() -> int:
	ensure_loaded()
	return _sprite_textures.size()

static func motion_frame_count() -> int:
	ensure_loaded()
	return _motion_frames.size()

static func cosmo_id_for_module(kind: String) -> String:
	return str(MODULE_TO_COSMO.get(kind, kind if kind.begins_with("cosmoteer.") else ""))

static func get_part_texture(kind_or_cosmo_id: String, variant: String = "cutaway") -> Texture2D:
	ensure_loaded()
	var cid := str(MODULE_TO_COSMO.get(kind_or_cosmo_id, kind_or_cosmo_id))
	var entry: Variant = _part_textures.get(cid, null)
	if entry is Dictionary:
		var tex: Variant = (entry as Dictionary).get(variant, null)
		if tex is Texture2D:
			return tex
		for fallback in ["cutaway", "roof", "turret"]:
			var ftex: Variant = (entry as Dictionary).get(fallback, null)
			if ftex is Texture2D:
				return ftex
	return null

static func get_turret_texture(kind_or_cosmo_id: String) -> Texture2D:
	ensure_loaded()
	var cid := str(MODULE_TO_COSMO.get(kind_or_cosmo_id, kind_or_cosmo_id))
	var entry: Variant = _part_textures.get(cid, null)
	if entry is Dictionary:
		var tex: Variant = (entry as Dictionary).get("turret", null)
		if tex is Texture2D:
			return tex
	return null

static func get_sprite_texture(sprite_key: String) -> Texture2D:
	ensure_loaded()
	var tex: Variant = _sprite_textures.get(sprite_key, null)
	return tex if tex is Texture2D else null

## 셰이더 sampler2D 바인딩 전용: 아틀라스 서브영역을 독립 ImageTexture(UV 0..1, repeat_enable 호환)로 캐시 반환
static func get_sprite_standalone_texture(sprite_key: String) -> Texture2D:
	ensure_loaded()
	if _standalone_sprites.has(sprite_key):
		return _standalone_sprites[sprite_key] as Texture2D
	var at_var: Variant = _sprite_textures.get(sprite_key, null)
	if not (at_var is AtlasTexture) or _atlas_image == null:
		return null
	var region := Rect2i((at_var as AtlasTexture).region)
	if region.size.x <= 0 or region.size.y <= 0:
		return null
	var sub_img := _atlas_image.get_region(region)
	var standalone := ImageTexture.create_from_image(sub_img)
	_standalone_sprites[sprite_key] = standalone
	return standalone

static func get_motion_frame(frame_key: String) -> Texture2D:
	ensure_loaded()
	if frame_key.is_empty():
		return null
	var tex: Variant = _motion_frames.get(frame_key, null)
	return tex if tex is Texture2D else null
