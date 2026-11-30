extends Node2D

## Cosmoteer 원작 파트 복원 라이브 웹 카탈로그 — 실시간 Godot 4.7 WebGL2 GPU 프리뷰 렌더러.
## - 원작 .rules 기반 정밀 포탑 회전축(Turret.Location) + 총구 발사 시작 위치(좌우 교차 포신·3연장 미사일 발사관)
## - 원작 발사 화염(muzzle_*), 실제 투사체(shot_*), 레일건 충격파 링, 체인건 탄피, 빔 스파이크·오라, 피격 폭발(hit_*) 구동

const AssetLoader = preload("res://sim/asset_loader.gd")
const WeaponRigs = preload("res://sim/weapon_rigs.gd")
const CELL_PX := 44.0

const BUMP_SHADER_PATH := "res://assets/shaders/cosmoteer_bump_lit.gdshader"
const ION_BEAM_SHADER_PATH := "res://assets/shaders/ion_beam.gdshader"
const TRACTOR_BEAM_SHADER_PATH := "res://assets/shaders/tractor_beam.gdshader"
const SHIELD_ARC_SHADER_PATH := "res://assets/shaders/shield_arc.gdshader"
const THRUSTER_PLUME_SHADER_PATH := "res://assets/shaders/thruster_plume.gdshader"
const FIRE_EFFECT_SHADER_PATH := "res://assets/shaders/fire_effect.gdshader"
const SHOCKWAVE_SHADER_PATH := "res://assets/shaders/shockwave.gdshader"
const RESONANCE_BEAM_SHADER_PATH := "res://assets/shaders/resonance_beam.gdshader"
const ELECTRIC_LIGHTNING_SHADER_PATH := "res://assets/shaders/electric_lightning.gdshader"
const FTL_WARP_SHADER_PATH := "res://assets/shaders/ftl_warp.gdshader"
const HEAT_SHIMMER_SHADER_PATH := "res://assets/shaders/heat_shimmer.gdshader"
const RAILGUN_RING_SHADER_PATH := "res://assets/shaders/railgun_ring.gdshader"
const MINE_ARMED_SHADER_PATH := "res://assets/shaders/mine_armed.gdshader"
const WEAPON_MUZZLE_FLASH_SHADER_PATH := "res://assets/shaders/weapon_muzzle_flash.gdshader"
const PARTICLE_DISTORT_SHADER_PATH := "res://assets/shaders/particle_distort.gdshader"
const BEAM_LIGHT_HALO_SHADER_PATH := "res://assets/shaders/beam_light_halo.gdshader"
const HEAT_ABSORB_SHADER_PATH := "res://assets/shaders/heat_absorb.gdshader"

const BG_COLOR := Color("#040a13")
const GRID_COLOR := Color(0.20, 0.48, 0.68, 0.30)
const AXIS_COLOR := Color(0.32, 0.72, 0.90, 0.48)
const GOLD := Color("#ffd175")

const LIVERY_TINTS := {
	"default": Color(1.0, 1.0, 1.0, 1.0),
	"monolith": Color(0.86, 0.95, 1.08, 1.0),
	"imperium": Color(1.08, 0.88, 0.84, 1.0),
	"cabal": Color(1.08, 0.98, 0.78, 1.0),
	"fringe": Color(0.92, 1.06, 0.86, 1.0),
}

class BgGrid2D extends Node2D:
	func _draw() -> void:
		draw_rect(Rect2(Vector2(-2400.0, -2400.0), Vector2(4800.0, 4800.0)), BG_COLOR, true)
		var half_cells := 28
		var span := float(half_cells) * CELL_PX
		for i in range(-half_cells, half_cells + 1):
			var p := float(i) * CELL_PX
			var col := AXIS_COLOR if i == 0 else GRID_COLOR
			var lw := 1.4 if i == 0 else 1.0
			draw_line(Vector2(p, -span), Vector2(p, span), col, lw)
			draw_line(Vector2(-span, p), Vector2(span, p), col, lw)

class FgOverlay2D extends Node2D:
	var host: Node2D
	func _draw() -> void:
		if host != null:
			host._draw_foreground_fx(self)

var _loader: Node = null
var _camera: Camera2D
var _bg_grid: BgGrid2D
var _part_root: Node2D
var _base_sprite: Sprite2D
var _turret_sprite: Sprite2D
var _barrel_left_sprite: Sprite2D
var _barrel_right_sprite: Sprite2D
var _motion_overlay_sprite: Sprite2D
var _railgun_glow_sprite: Sprite2D
var _compare_right_sprite: Sprite2D
var _fg_overlay: FgOverlay2D

# Real GPU Shader FX Nodes
var _beam_rect: ColorRect
var _beam_mat: ShaderMaterial
var _tractor_mat: ShaderMaterial
var _resonance_beam_mat: ShaderMaterial
var _resonance_hit_rect: ColorRect
var _resonance_hit_mat: ShaderMaterial
var _lightning_rect: ColorRect
var _lightning_mat: ShaderMaterial
var _ftl_warp_rect: ColorRect
var _ftl_warp_mat: ShaderMaterial
var _heat_shimmer_rect: ColorRect
var _heat_shimmer_mat: ShaderMaterial
var _railgun_ring_rect: ColorRect
var _railgun_ring_mat: ShaderMaterial
var _mine_ring_rect: ColorRect
var _mine_ring_mat: ShaderMaterial
var _muzzle_flash_rect: ColorRect
var _muzzle_flash_mat: ShaderMaterial
var _beam_halo_rect: ColorRect
var _beam_halo_mat: ShaderMaterial
var _particle_distort_rect: ColorRect
var _particle_distort_mat: ShaderMaterial
var _heat_absorb_rect: ColorRect
var _heat_absorb_mat: ShaderMaterial
var _plume_rects: Array[ColorRect] = []
var _plume_mats: Array[ShaderMaterial] = []
var _plume_mask_tex: Texture2D = null
var _plume_noise_tex: Texture2D = null
var _shield_rect: ColorRect
var _shield_mat: ShaderMaterial
var _fire_rect: ColorRect
var _fire_mat: ShaderMaterial
var _dmg_fire_rect: ColorRect
var _dmg_fire_mat: ShaderMaterial
var _shockwave_rect: ColorRect
var _shockwave_mat: ShaderMaterial
var _add_canvas_mat: CanvasItemMaterial

var _bump_shader: Shader
var _base_mat: ShaderMaterial
var _turret_mat: ShaderMaterial
var _compare_mat: ShaderMaterial

var _ext_meta: Dictionary = {}
var _normal_atlas_tex: Texture2D = null
var _damage_atlas_tex: Texture2D = null
var _blueprint_atlas_tex: Texture2D = null
var _http_queue: Array[String] = []
var _http_cur := ""
var _http_req: HTTPRequest = null

# Preview state
var part_id := "cosmoteer.cannon_large"
var sprite_key := ""
var item_type := "part"
var size_cells := Vector2(3.0, 3.0)
var visual_layer := "composite"
var damage_state := "intact"
var door_open := false
var livery := "default"
var part_rot_deg := 0.0
var overclock_on := false

# Simulation & Live Projectile/VFX state
var sim_state := "idle"
var sim_hp_pct := 100
var sim_time := 0.0
var fire_impulse := 0.0
var destroy_flash := 0.0
var weapon_color := Color("#ff7414")
var weapon_cooldown := 0.72
var has_weapon := true
var is_thruster := false
var is_shield := false
var is_power := false
var is_beam := false

var _shot_counter := 0
var _active_barrel_idx := 0
var _barrel_shot_age := PackedFloat32Array([99.0, 99.0])
var _single_shot_age := 99.0
var _shell_open_t := 0.0
var _cg_spin := 0.0
var _rail_slide_t := 1.0
var _active_motion_frame_key := ""
var _active_shots: Array[Dictionary] = []
var _active_rings: Array[Dictionary] = []
var _active_casings: Array[Dictionary] = []
var _active_hits: Array[Dictionary] = []
var _active_smoke: Array[Dictionary] = []
var _active_exhaust: Array[Dictionary] = []
var _exhaust_accum := 0.0

# Dynamic Lighting state
var bump_strength := 1.15
var light_intensity := 0.95
var crew_light_on := true
var room_light_on := true
var fire_light_on := false
var alarm_light_on := false
var normal_debug_on := false

var crew_world_pos := Vector2(-42.0, -32.0)
var room_world_pos := Vector2(54.0, -40.0)
var fire_world_pos := Vector2(-58.0, 24.0)
var alarm_world_pos := Vector2(60.0, -24.0)

const BASE_FIT_ZOOM := 1.42
var target_zoom := BASE_FIT_ZOOM
var min_zoom := 0.35
var max_zoom := 6.00
var _panning := false
var _dragging_light := false
var _drag_start_screen := Vector2.ZERO
var _cam_start_pos := Vector2.ZERO
var _active_sprite_size := Vector2(132.0, 132.0)

var _last_js_seq := -1
var _last_reported_zoom := -1.0
var _auto_last_bucket := -1
var _auto_was_firing := false


func _ready() -> void:
	RenderingServer.set_default_clear_color(BG_COLOR)
	_loader = AssetLoader.new()
	add_child(_loader)
	_load_shaders()
	_build_scene_graph()
	_rebuild_part_visuals()
	reset_camera()
	_sync_shader_uniforms()
	if OS.has_feature("web"):
		_start_extended_atlas_fetch()
		JavaScriptBridge.eval("window.__COSMO_GODOT_READY = true; if (window.parent) { window.parent.postMessage({ type: 'cosmo_godot_ready' }, '*'); }")


func _start_extended_atlas_fetch() -> void:
	var href_v: Variant = JavaScriptBridge.eval("window.location.href", true)
	var href := str(href_v) if href_v != null else ""
	if href.is_empty():
		return
	var q_idx := href.find("?")
	if q_idx >= 0:
		href = href.substr(0, q_idx)
	var slash_idx := href.rfind("/")
	if slash_idx < 0:
		return
	var base_dir := href.substr(0, slash_idx)
	var parent_slash := base_dir.rfind("/")
	if parent_slash < 0:
		return
	var cat_root := base_dir.substr(0, parent_slash) + "/atlases/"
	_http_req = HTTPRequest.new()
	add_child(_http_req)
	_http_req.request_completed.connect(_on_ext_http_done)
	_http_queue = [
		"meta|" + cat_root + "meta.bin",
		"normal|" + cat_root + "normal.webp",
		"damage|" + cat_root + "damage.webp",
		"blueprint|" + cat_root + "blueprint.webp",
	]
	_pop_next_http()


func _pop_next_http() -> void:
	if _http_queue.is_empty() or _http_req == null:
		_http_cur = ""
		return
	var item: String = _http_queue.pop_front()
	var sep := item.find("|")
	_http_cur = item.substr(0, sep)
	var url := item.substr(sep + 1)
	_http_req.request(url)


func _on_ext_http_done(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if result == HTTPRequest.RESULT_SUCCESS and code == 200 and not body.is_empty():
		if _http_cur == "meta":
			var parsed: Variant = JSON.parse_string(body.get_string_from_utf8())
			if parsed is Dictionary:
				_ext_meta = parsed
		else:
			var img := Image.new()
			if img.load_webp_from_buffer(body) == OK:
				var tex := ImageTexture.create_from_image(img)
				if _http_cur == "normal":
					_normal_atlas_tex = tex
				elif _http_cur == "damage":
					_damage_atlas_tex = tex
				elif _http_cur == "blueprint":
					_blueprint_atlas_tex = tex
				_rebuild_part_visuals()
	_pop_next_http()


func _load_shaders() -> void:
	_bump_shader = load(BUMP_SHADER_PATH) as Shader
	_base_mat = ShaderMaterial.new()
	_base_mat.shader = _bump_shader
	_turret_mat = ShaderMaterial.new()
	_turret_mat.shader = _bump_shader
	_compare_mat = ShaderMaterial.new()
	_compare_mat.shader = _bump_shader

	_beam_mat = ShaderMaterial.new()
	_beam_mat.shader = load(ION_BEAM_SHADER_PATH) as Shader
	_tractor_mat = ShaderMaterial.new()
	_tractor_mat.shader = load(TRACTOR_BEAM_SHADER_PATH) as Shader
	var plume_sh := load(THRUSTER_PLUME_SHADER_PATH) as Shader
	var pm_spr: Texture2D = AssetLoader.get_sprite("thruster_plume_mask")
	if pm_spr != null and pm_spr.get_image() != null:
		_plume_mask_tex = ImageTexture.create_from_image(pm_spr.get_image())
	var pn_spr: Texture2D = AssetLoader.get_sprite("thruster_noise")
	if pn_spr != null and pn_spr.get_image() != null:
		_plume_noise_tex = ImageTexture.create_from_image(pn_spr.get_image())
	_plume_mats.clear()
	for _pi in 3:
		var pmat := ShaderMaterial.new()
		pmat.shader = plume_sh
		if _plume_mask_tex != null and _plume_noise_tex != null:
			pmat.set_shader_parameter("plume_tex", _plume_mask_tex)
			pmat.set_shader_parameter("noise_tex", _plume_noise_tex)
			pmat.set_shader_parameter("use_plume_tex", 1.0)
		_plume_mats.append(pmat)
	_shield_mat = ShaderMaterial.new()
	_shield_mat.shader = load(SHIELD_ARC_SHADER_PATH) as Shader
	_fire_mat = ShaderMaterial.new()
	_fire_mat.shader = load(FIRE_EFFECT_SHADER_PATH) as Shader
	_dmg_fire_mat = ShaderMaterial.new()
	_dmg_fire_mat.shader = load(FIRE_EFFECT_SHADER_PATH) as Shader
	_shockwave_mat = ShaderMaterial.new()
	_shockwave_mat.shader = load(SHOCKWAVE_SHADER_PATH) as Shader
	_resonance_beam_mat = ShaderMaterial.new()
	_resonance_beam_mat.shader = load(RESONANCE_BEAM_SHADER_PATH) as Shader
	_resonance_hit_mat = ShaderMaterial.new()
	_resonance_hit_mat.shader = load(RESONANCE_BEAM_SHADER_PATH) as Shader
	_resonance_hit_mat.set_shader_parameter("hit_mode", 1.0)
	_lightning_mat = ShaderMaterial.new()
	_lightning_mat.shader = load(ELECTRIC_LIGHTNING_SHADER_PATH) as Shader
	_ftl_warp_mat = ShaderMaterial.new()
	_ftl_warp_mat.shader = load(FTL_WARP_SHADER_PATH) as Shader
	_heat_shimmer_mat = ShaderMaterial.new()
	_heat_shimmer_mat.shader = load(HEAT_SHIMMER_SHADER_PATH) as Shader
	_railgun_ring_mat = ShaderMaterial.new()
	_railgun_ring_mat.shader = load(RAILGUN_RING_SHADER_PATH) as Shader
	_mine_ring_mat = ShaderMaterial.new()
	_mine_ring_mat.shader = load(MINE_ARMED_SHADER_PATH) as Shader
	_muzzle_flash_mat = ShaderMaterial.new()
	_muzzle_flash_mat.shader = load(WEAPON_MUZZLE_FLASH_SHADER_PATH) as Shader
	_beam_halo_mat = ShaderMaterial.new()
	_beam_halo_mat.shader = load(BEAM_LIGHT_HALO_SHADER_PATH) as Shader
	_particle_distort_mat = ShaderMaterial.new()
	_particle_distort_mat.shader = load(PARTICLE_DISTORT_SHADER_PATH) as Shader
	_heat_absorb_mat = ShaderMaterial.new()
	_heat_absorb_mat.shader = load(HEAT_ABSORB_SHADER_PATH) as Shader

	_add_canvas_mat = CanvasItemMaterial.new()
	_add_canvas_mat.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD


func _build_scene_graph() -> void:
	_bg_grid = BgGrid2D.new()
	_bg_grid.z_index = -10
	add_child(_bg_grid)

	_camera = Camera2D.new()
	_camera.enabled = true
	_camera.zoom = Vector2.ONE * target_zoom
	add_child(_camera)

	_part_root = Node2D.new()
	_part_root.z_index = 2
	add_child(_part_root)

	_base_sprite = Sprite2D.new()
	_base_sprite.material = _base_mat
	_base_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_part_root.add_child(_base_sprite)

	_barrel_left_sprite = Sprite2D.new()
	_barrel_left_sprite.material = _turret_mat
	_barrel_left_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_barrel_left_sprite.z_index = 1
	_barrel_left_sprite.visible = false
	_part_root.add_child(_barrel_left_sprite)

	_barrel_right_sprite = Sprite2D.new()
	_barrel_right_sprite.material = _turret_mat
	_barrel_right_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_barrel_right_sprite.z_index = 1
	_barrel_right_sprite.visible = false
	_part_root.add_child(_barrel_right_sprite)

	_turret_sprite = Sprite2D.new()
	_turret_sprite.material = _turret_mat
	_turret_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_turret_sprite.z_index = 2
	_part_root.add_child(_turret_sprite)

	_motion_overlay_sprite = Sprite2D.new()
	_motion_overlay_sprite.material = _base_mat
	_motion_overlay_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_motion_overlay_sprite.z_index = 3
	_motion_overlay_sprite.visible = false
	_part_root.add_child(_motion_overlay_sprite)

	_railgun_glow_sprite = Sprite2D.new()
	_railgun_glow_sprite.material = _add_canvas_mat
	_railgun_glow_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_railgun_glow_sprite.z_index = 4
	_railgun_glow_sprite.visible = false
	_part_root.add_child(_railgun_glow_sprite)

	_compare_right_sprite = Sprite2D.new()
	_compare_right_sprite.material = _compare_mat
	_compare_right_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_compare_right_sprite.visible = false
	_part_root.add_child(_compare_right_sprite)

	_plume_rects.clear()
	for pi in 3:
		var pr := ColorRect.new()
		pr.material = _plume_mats[pi]
		pr.visible = false
		pr.z_index = -1
		pr.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_part_root.add_child(pr)
		_plume_rects.append(pr)

	_beam_rect = ColorRect.new()
	_beam_rect.material = _beam_mat
	_beam_rect.visible = false
	_beam_rect.z_index = 5
	_beam_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_beam_rect)

	_resonance_hit_rect = ColorRect.new()
	_resonance_hit_rect.material = _resonance_hit_mat
	_resonance_hit_rect.visible = false
	_resonance_hit_rect.z_index = 6
	_resonance_hit_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_resonance_hit_rect)

	_lightning_rect = ColorRect.new()
	_lightning_rect.material = _lightning_mat
	_lightning_rect.visible = false
	_lightning_rect.z_index = 6
	_lightning_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_lightning_rect)

	_ftl_warp_rect = ColorRect.new()
	_ftl_warp_rect.material = _ftl_warp_mat
	_ftl_warp_rect.visible = false
	_ftl_warp_rect.z_index = 6
	_ftl_warp_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_ftl_warp_rect)

	_heat_shimmer_rect = ColorRect.new()
	_heat_shimmer_rect.material = _heat_shimmer_mat
	_heat_shimmer_rect.visible = false
	_heat_shimmer_rect.z_index = 6
	_heat_shimmer_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_heat_shimmer_rect)

	_railgun_ring_rect = ColorRect.new()
	_railgun_ring_rect.material = _railgun_ring_mat
	_railgun_ring_rect.visible = false
	_railgun_ring_rect.z_index = 6
	_railgun_ring_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_railgun_ring_rect)

	_mine_ring_rect = ColorRect.new()
	_mine_ring_rect.material = _mine_ring_mat
	_mine_ring_rect.visible = false
	_mine_ring_rect.z_index = 6
	_mine_ring_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_mine_ring_rect)

	_muzzle_flash_rect = ColorRect.new()
	_muzzle_flash_rect.material = _muzzle_flash_mat
	_muzzle_flash_rect.visible = false
	_muzzle_flash_rect.z_index = 6
	_muzzle_flash_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_muzzle_flash_rect)

	_beam_halo_rect = ColorRect.new()
	_beam_halo_rect.material = _beam_halo_mat
	_beam_halo_rect.visible = false
	_beam_halo_rect.z_index = 4
	_beam_halo_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_beam_halo_rect)

	_particle_distort_rect = ColorRect.new()
	_particle_distort_rect.material = _particle_distort_mat
	_particle_distort_rect.visible = false
	_particle_distort_rect.z_index = 7
	_particle_distort_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_particle_distort_rect)

	_heat_absorb_rect = ColorRect.new()
	_heat_absorb_rect.material = _heat_absorb_mat
	_heat_absorb_rect.visible = false
	_heat_absorb_rect.z_index = 6
	_heat_absorb_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_heat_absorb_rect)

	_shield_rect = ColorRect.new()
	_shield_rect.material = _shield_mat
	_shield_rect.visible = false
	_shield_rect.z_index = 6
	_shield_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_shield_rect)

	_dmg_fire_rect = ColorRect.new()
	_dmg_fire_rect.material = _dmg_fire_mat
	_dmg_fire_rect.size = Vector2(40.0, 40.0)
	_dmg_fire_rect.position = Vector2(-20.0, -20.0)
	_dmg_fire_rect.visible = false
	_dmg_fire_rect.z_index = 7
	_dmg_fire_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_part_root.add_child(_dmg_fire_rect)

	_fire_rect = ColorRect.new()
	_fire_rect.material = _fire_mat
	_fire_rect.size = Vector2(36.0, 36.0)
	_fire_rect.visible = false
	_fire_rect.z_index = 8
	_fire_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_fire_rect)

	_shockwave_rect = ColorRect.new()
	_shockwave_rect.material = _shockwave_mat
	_shockwave_rect.size = Vector2(240.0, 240.0)
	_shockwave_rect.position = Vector2(-120.0, -120.0)
	_shockwave_rect.visible = false
	_shockwave_rect.z_index = 9
	_shockwave_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_shockwave_rect)

	_fg_overlay = FgOverlay2D.new()
	_fg_overlay.host = self
	_fg_overlay.z_index = 12
	add_child(_fg_overlay)


func _current_rig() -> Dictionary:
	return WeaponRigs.get_rig(part_id)


func _current_motion() -> Dictionary:
	return WeaponRigs.get_weapon_motion(part_id)


func _current_thruster_rig() -> Dictionary:
	return WeaponRigs.get_thruster_rig(part_id)


func _turret_pivot_px() -> Vector2:
	var rig := _current_rig()
	if rig.is_empty():
		return Vector2.ZERO
	return (rig.get("pivot", Vector2.ZERO) as Vector2) * CELL_PX


func _unhandled_input(event: InputEvent) -> void:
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
		var mg := event as InputEventMagnifyGesture
		set_zoom_level(target_zoom * clampf(mg.factor, 0.8, 1.25))


func _move_active_light_to_screen(screen_pos: Vector2) -> void:
	var wp := get_canvas_transform().affine_inverse() * screen_pos
	crew_world_pos = wp.clamp(Vector2(-320.0, -240.0), Vector2(320.0, 240.0))
	if not crew_light_on:
		crew_light_on = true


func set_zoom_level(z: float) -> void:
	target_zoom = clampf(z, min_zoom, max_zoom)
	var rel := target_zoom / BASE_FIT_ZOOM
	if OS.has_feature("web") and absf(rel - _last_reported_zoom) > 0.01:
		_last_reported_zoom = rel
		JavaScriptBridge.eval("if (window.parent) { window.parent.postMessage({ type: 'cosmo_godot_zoom', zoom: %s }, '*'); }" % String.num(rel, 2))


func reset_camera() -> void:
	# Shift camera upward for weapons (+projectile headroom) and downward for thrusters (+exhaust plume headroom)
	var rig := _current_rig()
	var trig := _current_thruster_rig()
	if not trig.is_empty():
		var p_sz: Vector2 = trig.get("plume_size", Vector2(3.0, 1.5))
		_camera.position = Vector2(0.0, clampf(p_sz.x * CELL_PX * 0.28, 28.0, 96.0)).rotated(deg_to_rad(part_rot_deg))
		var max_t_span := maxf(size_cells.x + 1.5, size_cells.y + p_sz.x * 0.85) * CELL_PX
		var t_fit := clampf(185.0 / maxf(88.0, max_t_span), 0.36, 1.25)
		set_zoom_level(BASE_FIT_ZOOM * t_fit)
		return
	_camera.position = Vector2(0.0, -48.0) if not rig.is_empty() else Vector2.ZERO
	var max_span := maxf(size_cells.x, size_cells.y + (2.0 if not rig.is_empty() else 0.0)) * CELL_PX
	var fit_mult := clampf(165.0 / maxf(88.0, max_span), 0.52, 1.35)
	set_zoom_level(BASE_FIT_ZOOM * fit_mult)


func _clear_live_vfx() -> void:
	_active_shots.clear()
	_active_rings.clear()
	_active_casings.clear()
	_active_hits.clear()
	_active_smoke.clear()
	_active_exhaust.clear()
	_exhaust_accum = 0.0
	_barrel_shot_age = PackedFloat32Array([99.0, 99.0])
	_single_shot_age = 99.0
	_shell_open_t = 0.0
	_cg_spin = 0.0
	_rail_slide_t = 1.0
	_active_motion_frame_key = ""


func _poll_js_bridge() -> void:
	if not OS.has_feature("web"):
		return
	var seq_v: Variant = JavaScriptBridge.eval("window.__COSMO_PREVIEW_SEQ || 0")
	var seq := int(seq_v) if seq_v != null else 0
	if seq == _last_js_seq:
		return
	_last_js_seq = seq
	var raw_v: Variant = JavaScriptBridge.eval("window.__COSMO_PREVIEW_JSON || ''")
	var raw := str(raw_v) if raw_v != null else ""
	if raw.is_empty():
		return
	var parsed: Variant = JSON.parse_string(raw)
	if parsed is Dictionary:
		apply_preview_state(parsed as Dictionary)


func apply_preview_state(d: Dictionary) -> void:
	var needs_rebuild := false
	var prev_id := part_id
	var new_id := str(d.get("part_id", part_id))
	var new_sk := str(d.get("sprite_key", sprite_key))
	var new_type := str(d.get("item_type", item_type))
	var new_layer := str(d.get("visual_layer", visual_layer))
	var new_dmg := str(d.get("damage_state", damage_state))
	var new_dopen := bool(d.get("door_open", door_open))
	var new_liv := str(d.get("livery", livery))
	var new_oc := bool(d.get("overclock_on", overclock_on))

	if new_id != part_id or new_sk != sprite_key or new_type != item_type \
		or new_layer != visual_layer or new_dmg != damage_state \
		or new_dopen != door_open or new_liv != livery or new_oc != overclock_on:
		needs_rebuild = true

	part_id = new_id
	sprite_key = new_sk
	item_type = new_type
	visual_layer = new_layer
	damage_state = new_dmg
	door_open = new_dopen
	livery = new_liv
	overclock_on = new_oc
	part_rot_deg = float(d.get("rot_deg", part_rot_deg))

	if d.has("size_w") and d.has("size_h"):
		size_cells = Vector2(maxf(1.0, float(d.get("size_w", 1.0))), maxf(1.0, float(d.get("size_h", 1.0))))

	if d.has("weapon_color"):
		weapon_color = Color.html(str(d.get("weapon_color", "#ff7414")))
	weapon_cooldown = clampf(float(d.get("weapon_cooldown", weapon_cooldown)), 0.12, 2.8)
	has_weapon = bool(d.get("has_weapon", has_weapon))
	is_thruster = bool(d.get("is_thruster", is_thruster))
	is_shield = bool(d.get("is_shield", is_shield))
	is_power = bool(d.get("is_power", is_power))
	var rig := _current_rig()
	is_beam = bool(rig.get("is_beam", d.get("is_beam", is_beam))) if not rig.is_empty() else bool(d.get("is_beam", is_beam))
	if not rig.is_empty() and rig.has("glow"):
		weapon_color = Color.html(str(rig["glow"]))

	if new_id != prev_id:
		_clear_live_vfx()
		reset_camera()

	var new_sim := str(d.get("sim_state", sim_state))
	if new_sim != sim_state:
		sim_state = new_sim
		sim_time = 0.0
		if sim_state == "fire":
			_trigger_weapon_discharge()
		elif sim_state == "destroyed":
			destroy_flash = 1.0
		needs_rebuild = true

	var prev_hp := sim_hp_pct
	sim_hp_pct = clampi(int(d.get("sim_hp_pct", sim_hp_pct)), 0, 100)
	if _hp_bucket(prev_hp) != _hp_bucket(sim_hp_pct):
		needs_rebuild = true
		if sim_hp_pct == 0:
			destroy_flash = 1.0

	if bool(d.get("trigger_shot", false)):
		_trigger_weapon_discharge()

	bump_strength = clampf(float(d.get("bump_strength", bump_strength)), 0.0, 2.4)
	light_intensity = clampf(float(d.get("light_intensity", light_intensity)), 0.0, 2.0)
	crew_light_on = bool(d.get("crew_light_on", crew_light_on))
	room_light_on = bool(d.get("room_light_on", room_light_on))
	fire_light_on = bool(d.get("fire_light_on", fire_light_on))
	alarm_light_on = bool(d.get("alarm_light_on", alarm_light_on))
	normal_debug_on = bool(d.get("normal_debug_on", normal_debug_on))

	if d.has("zoom"):
		target_zoom = clampf(float(d.get("zoom", 1.0)) * BASE_FIT_ZOOM, min_zoom, max_zoom)
	if bool(d.get("reset_camera", false)):
		reset_camera()

	if needs_rebuild:
		_rebuild_part_visuals()
	_sync_shader_uniforms()


func _current_sweep_rad(phase: String) -> float:
	if not _turret_sprite.visible:
		return 0.0
	if phase == "charge" or phase == "fire":
		var motion := _current_motion()
		if not motion.is_empty():
			var rot_spd := float(motion.get("rotate_speed_deg", 60.0))
			if rot_spd <= 0.01:
				return 0.0
			var arc_deg := float(motion.get("firing_arc_deg", 120.0))
			var arc_amp := clampf(deg_to_rad(arc_deg) * 0.22, 0.14, 0.40)
			var rate := clampf(rot_spd / 42.0, 0.75, 4.8)
			return sin(sim_time * rate) * arc_amp
		return sin(sim_time * 1.9) * 0.22
	return 0.0


func _spawn_thruster_exhaust_burst(trig: Dictionary, count_per_nozzle: int = 4, intensity: float = 1.0) -> void:
	var nozzles: Array = trig.get("nozzles", [])
	var p_sz: Vector2 = trig.get("boost_plume_size" if (overclock_on and part_id == "cosmoteer.thruster_boost") else "plume_size", Vector2(2.5, 1.2))
	var is_boost_part := (part_id == "cosmoteer.thruster_boost")
	for nz_v in nozzles:
		var nz: Vector4 = nz_v
		var n_pos := Vector2(nz.x, nz.y) * CELL_PX
		var n_dir := Vector2(nz.z, nz.w).normalized()
		var n_lat := n_dir.orthogonal()
		for i in count_per_nozzle:
			var spread := sin(sim_time * 31.0 + float(_shot_counter * 7 + i * 13)) * 0.22
			var v_dir := n_dir.rotated(spread)
			var spd := (140.0 + 75.0 * float(i % 3) + p_sz.x * 22.0) * intensity
			var lat_j := cos(sim_time * 19.0 + float(i * 5)) * (p_sz.y * CELL_PX * 0.22)
			_active_exhaust.append({
				"pos": n_pos + n_lat * lat_j + n_dir * 4.0,
				"vel": v_dir * spd,
				"rot": float(i) * 1.1 + sim_time * 3.0,
				"vrot": (5.5 if i % 2 == 0 else -5.5),
				"age": 0.0,
				"dur": clampf(0.24 + p_sz.x * 0.045, 0.26, 0.62),
				"r0": maxf(7.0, p_sz.y * CELL_PX * 0.26),
				"r1": maxf(16.0, p_sz.y * CELL_PX * 0.62),
				"sprite": "thruster_boost_puff" if (is_boost_part and (overclock_on or i % 2 == 0)) else ("spark" if i == count_per_nozzle - 1 else "thruster_fire_puff"),
			})


func _trigger_weapon_discharge() -> void:
	fire_impulse = 1.0
	var trig := _current_thruster_rig()
	if not trig.is_empty():
		_shot_counter += 1
		_spawn_thruster_exhaust_burst(trig, 5, 1.15)
		return
	var rig := _current_rig()
	if rig.is_empty() or not has_weapon:
		return
	var muzzles: Array = rig.get("muzzles", [Vector2(1.0, 0.0)])
	_active_barrel_idx = posmod(_shot_counter, maxi(1, muzzles.size()))
	_shot_counter += 1
	_single_shot_age = 0.0
	_rail_slide_t = 0.0
	_barrel_shot_age[posmod(_active_barrel_idx, 2)] = 0.0
	if part_id == "cosmoteer.chaingun":
		_shell_open_t = maxf(_shell_open_t, 0.45)
		_cg_spin = maxf(_cg_spin, 0.35)
	if bool(rig.get("is_beam", false)):
		return

	var sim := _get_effective_sim()
	var sweep := _current_sweep_rad(str(sim.phase))
	var fire_angle := -PI * 0.5 + sweep
	var fwd := Vector2.from_angle(fire_angle)
	var right := fwd.orthogonal()
	var pivot_px := _turret_pivot_px()
	var m_fl: Vector2 = muzzles[_active_barrel_idx] as Vector2
	var spawn_local := pivot_px + fwd * (m_fl.x * CELL_PX) + right * (m_fl.y * CELL_PX)

	var trail_kind := str(rig.get("trail", ""))
	var shot_spd := 420.0
	if trail_kind == "railgun_rings":
		shot_spd = 760.0
	elif trail_kind == "chaingun_casings" or trail_kind == "pd_pulse":
		shot_spd = 580.0
	elif trail_kind.begins_with("missile"):
		shot_spd = 250.0
	elif trail_kind == "mine_spin":
		shot_spd = 145.0
	if overclock_on:
		shot_spd *= 1.25

	var spread := (sin(float(_shot_counter) * 2.7) * 0.05) if trail_kind in ["chaingun_casings", "flak_burst"] else 0.0
	var s_dir := fwd.rotated(spread)
	var max_dist := 230.0 if trail_kind != "mine_spin" else 140.0

	_active_shots.append({
		"pos": spawn_local,
		"vel": s_dir * shot_spd,
		"angle": s_dir.angle(),
		"spin": 0.0,
		"dist": 0.0,
		"max_dist": max_dist,
		"ring_acc": 0.0,
		"sprite": str(rig.get("shot_sprite", "shot_laser_small")),
		"size": (rig.get("shot_size", Vector2(1.2, 0.7)) as Vector2) * CELL_PX,
		"hit_sprite": str(rig.get("hit_sprite", "hit_laser_small")),
		"glow": Color.html(str(rig.get("glow", "#ff7414"))),
		"trail": trail_kind,
	})

	if trail_kind == "cannon_smoke":
		for side_s in [-1.0, 1.0]:
			_active_smoke.append({
				"pos": spawn_local + right * (side_s * 6.0),
				"vel": fwd * 28.0 + right * (side_s * 26.0),
				"age": 0.0,
				"dur": 0.55,
				"r0": 6.0,
				"r1": 22.0,
			})
	elif trail_kind == "chaingun_casings":
		var side_c := 1.0 if (_shot_counter % 2 == 0) else -1.0
		_active_casings.append({
			"pos": pivot_px + right * (side_c * 14.0),
			"vel": right * (side_c * 68.0) - fwd * 24.0,
			"rot": float(_shot_counter) * 0.7,
			"vrot": side_c * 14.0,
			"age": 0.0,
			"dur": 0.65,
		})


func _hp_bucket(hp: int) -> int:
	if hp <= 0:
		return 0
	if hp <= 33:
		return 1
	if hp <= 66:
		return 2
	return 3


func _get_effective_sim() -> Dictionary:
	var phase := sim_state
	var hp := sim_hp_pct
	var charge := 0.0
	var fimp := fire_impulse
	var dflash := destroy_flash

	if phase == "auto":
		var cyc := fmod(sim_time, 9.6)
		if cyc < 1.0:
			phase = "offline"; hp = 100; charge = 0.0
		elif cyc < 2.0:
			phase = "idle"; hp = 100; charge = 0.0
		elif cyc < 3.8:
			phase = "charge"; hp = 100; charge = (cyc - 2.0) / 1.8
		elif cyc < 5.8:
			phase = "fire"; hp = 100; charge = 1.0
			var ft := fmod(cyc - 3.8, 0.85)
			fimp = maxf(0.0, 1.0 - ft * 2.2)
		elif cyc < 7.8:
			phase = "damaged"
			hp = int(round(65.0 - ((cyc - 5.8) / 2.0) * 48.0))
		else:
			phase = "destroyed"
			hp = 0
			dflash = maxf(0.0, 1.0 - (cyc - 7.8) * 2.0)
	elif phase == "charge":
		charge = fmod(sim_time, 1.8) / 1.8
	elif phase == "fire":
		charge = 1.0
	elif phase == "damaged" and hp > 66:
		hp = 33
	elif phase == "destroyed":
		hp = 0

	return {"phase": phase, "hp": hp, "charge": charge, "fire_imp": fimp, "dest_flash": dflash}


func _make_ext_atlas_tex(atlas: Texture2D, section: String, key: String) -> AtlasTexture:
	if atlas == null or not _ext_meta.has(section):
		return null
	var sec: Dictionary = _ext_meta[section]
	if not sec.has(key):
		return null
	var r: Array = sec[key]
	if r.size() < 4:
		return null
	var at := AtlasTexture.new()
	at.atlas = atlas
	at.region = Rect2(float(r[0]), float(r[1]), float(r[2]), float(r[3]))
	return at


func _apply_normal_to_mat(mat: ShaderMaterial, key: String, enable_bump: bool) -> void:
	if not enable_bump or _normal_atlas_tex == null or not _ext_meta.has("normals"):
		mat.set_shader_parameter("use_normal_tex", 0.0)
		return
	var sec: Dictionary = _ext_meta["normals"]
	if not sec.has(key):
		mat.set_shader_parameter("use_normal_tex", 0.0)
		return
	var r: Array = sec[key]
	if r.size() < 4:
		mat.set_shader_parameter("use_normal_tex", 0.0)
		return
	var aw := maxf(1.0, float(_normal_atlas_tex.get_width()))
	var ah := maxf(1.0, float(_normal_atlas_tex.get_height()))
	mat.set_shader_parameter("normal_tex", _normal_atlas_tex)
	mat.set_shader_parameter("normal_uv_rect", Vector4(float(r[0]) / aw, float(r[1]) / ah, float(r[2]) / aw, float(r[3]) / ah))
	mat.set_shader_parameter("use_normal_tex", 1.0)


func _rebuild_part_visuals() -> void:
	_base_sprite.visible = false
	_turret_sprite.visible = false
	_barrel_left_sprite.visible = false
	_barrel_right_sprite.visible = false
	_motion_overlay_sprite.visible = false
	_railgun_glow_sprite.visible = false
	_compare_right_sprite.visible = false
	_base_sprite.position = Vector2.ZERO
	_turret_sprite.position = _turret_pivot_px()
	_compare_right_sprite.position = Vector2.ZERO
	_base_sprite.scale = Vector2.ONE
	_turret_sprite.scale = Vector2.ONE
	_compare_right_sprite.scale = Vector2.ONE

	var sim := _get_effective_sim()
	var hp := int(sim.hp)
	var tint: Color = LIVERY_TINTS.get(livery, Color.WHITE)
	if hp == 0 or damage_state == "destroyed":
		tint = Color(0.42, 0.36, 0.42, 0.92)
	elif overclock_on:
		tint = tint.lerp(Color(1.15, 0.90, 0.68, 1.0), 0.32)

	_active_sprite_size = size_cells * CELL_PX

	if item_type == "door":
		var dkey := "door_open" if door_open else "door_closed"
		var dtex: Texture2D = AssetLoader.get_sprite(dkey)
		if dtex != null:
			_base_sprite.texture = dtex
			var dsc := CELL_PX / maxf(1.0, float(dtex.get_width()))
			_base_sprite.scale = Vector2(dsc, dsc)
			_base_sprite.modulate = tint
			_apply_normal_to_mat(_base_mat, part_id, visual_layer in ["lit_bump", "normal"])
			_base_sprite.visible = true
		return

	if item_type == "wall":
		var wkey := "wall_ext" if visual_layer == "roof" else "wall_int"
		var wtex: Texture2D = AssetLoader.get_sprite(wkey)
		if wtex != null:
			_base_sprite.texture = wtex
			var wsc := CELL_PX / maxf(1.0, float(wtex.get_width()))
			_base_sprite.scale = Vector2(wsc, wsc)
			_base_sprite.modulate = tint
			_apply_normal_to_mat(_base_mat, part_id, visual_layer in ["lit_bump", "normal"])
			_base_sprite.visible = true
		return

	if item_type == "missile_variant" and not sprite_key.is_empty() and visual_layer in ["cutaway", "composite", "lit_bump"]:
		var mtex: Texture2D = AssetLoader.get_sprite(sprite_key)
		if mtex != null:
			_base_sprite.texture = mtex
			var msc := (size_cells.x * CELL_PX) / maxf(1.0, float(mtex.get_width()))
			_base_sprite.scale = Vector2(msc, msc)
			# Align bottom of protruding warheads (EMP/Nuke/Mine/Thermal) with bottom of 2x4 grid cell box!
			var drawn_h := float(mtex.get_height()) * msc
			var grid_h := size_cells.y * CELL_PX
			_base_sprite.position = Vector2(0.0, (grid_h - drawn_h) * 0.5)
			_base_sprite.modulate = tint
			_apply_normal_to_mat(_base_mat, "cosmoteer.missile_launcher", visual_layer in ["lit_bump", "normal"])
			_base_sprite.visible = true
			_active_sprite_size = Vector2(size_cells.x * CELL_PX, drawn_h)
			return

	var base_pid := "cosmoteer.missile_launcher" if item_type == "missile_variant" else part_id

	if visual_layer == "compare_roof":
		var left_t: Texture2D = AssetLoader.get_part_texture(base_pid, "cutaway")
		var right_t: Texture2D = AssetLoader.get_part_texture(base_pid, "roof")
		if left_t != null and right_t != null:
			var sep := maxf(46.0, _active_sprite_size.x * 0.62 + 16.0)
			_base_sprite.texture = left_t
			_base_sprite.position = Vector2(-sep, 0.0)
			_base_sprite.modulate = tint
			_base_mat.set_shader_parameter("use_normal_tex", 0.0)
			_base_sprite.visible = true

			_compare_right_sprite.texture = right_t
			_compare_right_sprite.position = Vector2(sep, 0.0)
			_compare_right_sprite.modulate = tint
			_apply_normal_to_mat(_compare_mat, base_pid, true)
			_compare_right_sprite.visible = true
			return

	if damage_state == "compare_dmg":
		var intact_t: Texture2D = AssetLoader.get_part_texture(base_pid, "cutaway")
		var dmg66_t: Texture2D = _make_ext_atlas_tex(_damage_atlas_tex, "dmg66", base_pid)
		if dmg66_t == null:
			dmg66_t = intact_t
		if intact_t != null:
			var sep2 := maxf(46.0, _active_sprite_size.x * 0.62 + 16.0)
			_base_sprite.texture = intact_t
			_base_sprite.position = Vector2(-sep2, 0.0)
			_base_sprite.modulate = Color.WHITE
			_base_mat.set_shader_parameter("use_normal_tex", 0.0)
			_base_sprite.visible = true

			_compare_right_sprite.texture = dmg66_t
			var dsc2 := float(intact_t.get_width()) / maxf(1.0, float(dmg66_t.get_width()))
			_compare_right_sprite.scale = Vector2(dsc2, dsc2)
			_compare_right_sprite.position = Vector2(sep2, 0.0)
			_compare_right_sprite.modulate = Color(0.92, 0.86, 0.84, 1.0)
			_compare_mat.set_shader_parameter("use_normal_tex", 0.0)
			_compare_right_sprite.visible = true
			return

	if visual_layer == "blueprint":
		var bp_t := _make_ext_atlas_tex(_blueprint_atlas_tex, "blueprints", part_id)
		if bp_t == null:
			bp_t = _make_ext_atlas_tex(_blueprint_atlas_tex, "blueprints", base_pid)
		if bp_t != null:
			var bsc := (size_cells.x * CELL_PX) / maxf(1.0, float(bp_t.get_width()))
			var b_h := float(bp_t.get_height()) * bsc
			_base_sprite.texture = bp_t
			_base_sprite.scale = Vector2(bsc, bsc)
			_base_sprite.position = Vector2(0.0, (size_cells.y * CELL_PX - b_h) * 0.5)
			_base_sprite.modulate = Color.WHITE
			_base_mat.set_shader_parameter("use_normal_tex", 0.0)
			_base_sprite.visible = true
			return

	var eff_dmg := damage_state
	if eff_dmg == "intact" and hp > 0 and hp <= 66:
		eff_dmg = "dmg66" if hp <= 33 else "dmg33"
	if eff_dmg in ["dmg33", "dmg66"] and visual_layer not in ["turret", "normal"]:
		var dtex_ext := _make_ext_atlas_tex(_damage_atlas_tex, eff_dmg, base_pid)
		if dtex_ext != null:
			var dsc_e := (size_cells.x * CELL_PX) / maxf(1.0, float(dtex_ext.get_width()))
			_base_sprite.texture = dtex_ext
			_base_sprite.scale = Vector2(dsc_e, dsc_e)
			_base_sprite.modulate = tint
			_apply_normal_to_mat(_base_mat, base_pid, visual_layer == "lit_bump")
			_base_sprite.visible = true
			if visual_layer == "composite":
				var ttex_d: Texture2D = AssetLoader.get_part_texture(base_pid, "turret")
				if ttex_d != null:
					_turret_sprite.texture = ttex_d
					_turret_sprite.position = _turret_pivot_px()
					_turret_sprite.modulate = tint
					_turret_mat.set_shader_parameter("use_normal_tex", 0.0)
					_turret_sprite.visible = true
			return

	var tur_tex: Texture2D = AssetLoader.get_part_texture(base_pid, "turret")
	var use_bump := visual_layer in ["lit_bump", "normal", "roof"]

	if visual_layer == "turret" and tur_tex != null:
		_turret_sprite.texture = tur_tex
		_turret_sprite.position = Vector2.ZERO
		_turret_sprite.modulate = tint
		_turret_mat.set_shader_parameter("use_normal_tex", 0.0)
		_turret_sprite.visible = true
		_active_sprite_size = tur_tex.get_size()
		return

	var want_variant := "cutaway"
	if visual_layer in ["roof", "lit_bump", "normal"]:
		want_variant = "roof"
	elif visual_layer == "base":
		want_variant = "base"
	elif visual_layer == "composite" and tur_tex != null:
		want_variant = "base"

	var ctex: Texture2D = AssetLoader.get_part_texture(base_pid, want_variant)
	if ctex == null:
		ctex = AssetLoader.get_part_texture(base_pid, "cutaway")
	if ctex != null:
		_base_sprite.texture = ctex
		# Align protruding weapon barrel (-Y upward) or protruding thruster bell (+Y downward) to grid footprint
		if want_variant in ["cutaway", "roof"]:
			var grid_h := size_cells.y * CELL_PX
			var tex_h := float(ctex.get_height())
			if tex_h > grid_h + 2.0:
				_base_sprite.position = Vector2(0.0, (tex_h - grid_h) * 0.5 if base_pid.begins_with("cosmoteer.thruster_") else (grid_h - tex_h) * 0.5)
		_base_sprite.modulate = tint
		_apply_normal_to_mat(_base_mat, base_pid, use_bump)
		_base_sprite.visible = true
		_active_sprite_size = ctex.get_size()

	if tur_tex != null and visual_layer in ["composite", "roof", "lit_bump"]:
		_turret_sprite.texture = tur_tex
		_turret_sprite.position = _turret_pivot_px()
		_turret_sprite.modulate = tint
		_turret_mat.set_shader_parameter("use_normal_tex", 0.0)
		_turret_sprite.visible = true


func _sync_shader_uniforms() -> void:
	var sim := _get_effective_sim()
	var phase := str(sim.phase)
	var hp := int(sim.hp)
	var is_off := (phase == "offline")
	var show_norm := normal_debug_on or visual_layer == "normal"
	var use_lit := visual_layer in ["lit_bump", "roof", "normal"] or crew_light_on or fire_light_on or alarm_light_on

	var amb := 0.18 if is_off else (0.54 if use_lit else 0.96)
	var key_i := 0.08 if is_off else (0.58 if use_lit else 0.06)
	var crew_i := 0.0 if (is_off or not crew_light_on) else (light_intensity * 1.05)
	var room_i := 0.0 if (is_off or not room_light_on) else (light_intensity * 0.58)
	var fire_i := 0.0 if not (fire_light_on or (hp > 0 and hp <= 33)) else (light_intensity * 1.15)
	var alarm_i := 0.0 if not (alarm_light_on or overclock_on) else (light_intensity * 1.15)

	for m in [_base_mat, _turret_mat, _compare_mat]:
		if m == null:
			continue
		m.set_shader_parameter("bump_strength", bump_strength)
		m.set_shader_parameter("ambient_light", amb)
		m.set_shader_parameter("key_light_intensity", key_i)
		m.set_shader_parameter("spec_intensity", 0.56 if use_lit else 0.12)
		m.set_shader_parameter("crew_light_enabled", 1.0 if crew_i > 0.001 else 0.0)
		m.set_shader_parameter("crew_world_pos", crew_world_pos)
		m.set_shader_parameter("crew_light_intensity", crew_i)
		m.set_shader_parameter("room_light_enabled", 1.0 if room_i > 0.001 else 0.0)
		m.set_shader_parameter("room_world_pos", room_world_pos)
		m.set_shader_parameter("room_light_intensity", room_i)
		m.set_shader_parameter("fire_enabled", 1.0 if fire_i > 0.001 else 0.0)
		m.set_shader_parameter("fire_world_pos", fire_world_pos if fire_light_on else Vector2(-8.0, -4.0))
		m.set_shader_parameter("fire_intensity", fire_i)
		m.set_shader_parameter("alarm_enabled", 1.0 if alarm_i > 0.001 else 0.0)
		m.set_shader_parameter("alarm_world_pos", alarm_world_pos)
		m.set_shader_parameter("alarm_intensity", alarm_i)
		m.set_shader_parameter("sim_time", sim_time)
		m.set_shader_parameter("show_normal_debug", 1.0 if show_norm else 0.0)


func _step_live_projectiles(delta: float) -> void:
	var next_shots: Array[Dictionary] = []
	for s in _active_shots:
		var vel: Vector2 = s.vel
		var tr := str(s.trail)
		if tr.begins_with("missile"):
			vel = vel.normalized() * minf(520.0, vel.length() + delta * 340.0)
			s.vel = vel
			if fmod(float(s.dist), 18.0) < vel.length() * delta:
				_active_smoke.append({
					"pos": Vector2(s.pos) - vel.normalized() * 12.0,
					"vel": -vel.normalized() * 18.0,
					"age": 0.0,
					"dur": 0.45,
					"r0": 4.0,
					"r1": 14.0,
				})
		elif tr == "mine_spin":
			s.spin = float(s.spin) + delta * 5.2

		var step_v := vel * delta
		s.pos = Vector2(s.pos) + step_v
		s.dist = float(s.dist) + step_v.length()
		if tr == "railgun_rings":
			s.ring_acc = float(s.ring_acc) + step_v.length()
			if float(s.ring_acc) >= 34.0:
				s.ring_acc = 0.0
				_active_rings.append({
					"pos": Vector2(s.pos),
					"angle": float(s.angle),
					"age": 0.0,
					"dur": 0.42,
				})

		if float(s.dist) >= float(s.max_dist):
			_active_hits.append({
				"pos": Vector2(s.pos),
				"sprite": str(s.hit_sprite),
				"glow": s.glow,
				"trail": tr,
				"age": 0.0,
				"dur": 0.36,
			})
		else:
			next_shots.append(s)
	_active_shots = next_shots

	var next_rings: Array[Dictionary] = []
	for rg in _active_rings:
		rg.age = float(rg.age) + delta
		if float(rg.age) < float(rg.dur):
			next_rings.append(rg)
	_active_rings = next_rings

	var next_casings: Array[Dictionary] = []
	for cs in _active_casings:
		cs.age = float(cs.age) + delta
		cs.pos = Vector2(cs.pos) + Vector2(cs.vel) * delta
		cs.rot = float(cs.rot) + float(cs.vrot) * delta
		if float(cs.age) < float(cs.dur):
			next_casings.append(cs)
	_active_casings = next_casings

	var next_hits: Array[Dictionary] = []
	for ht in _active_hits:
		ht.age = float(ht.age) + delta
		if float(ht.age) < float(ht.dur):
			next_hits.append(ht)
	_active_hits = next_hits

	var next_smoke: Array[Dictionary] = []
	for sm in _active_smoke:
		sm.age = float(sm.age) + delta
		sm.pos = Vector2(sm.pos) + Vector2(sm.vel) * delta
		if float(sm.age) < float(sm.dur):
			next_smoke.append(sm)
	_active_smoke = next_smoke

	var next_exhaust: Array[Dictionary] = []
	for ex in _active_exhaust:
		ex.age = float(ex.age) + delta
		ex.pos = Vector2(ex.pos) + Vector2(ex.vel) * delta
		ex.rot = float(ex.rot) + float(ex.vrot) * delta
		if float(ex.age) < float(ex.dur):
			next_exhaust.append(ex)
	_active_exhaust = next_exhaust


func _scale_sprite_to_cells(spr: Sprite2D, tex: Texture2D, cells_arr: Variant) -> void:
	if tex == null:
		spr.scale = Vector2.ONE
		return
	if cells_arr is Array and (cells_arr as Array).size() >= 2:
		var arr := cells_arr as Array
		var want := Vector2(float(arr[0]), float(arr[1])) * CELL_PX
		var ts := tex.get_size()
		spr.scale = Vector2(want.x / maxf(1.0, ts.x), want.y / maxf(1.0, ts.y))
	else:
		spr.scale = Vector2.ONE


func _update_weapon_motions(delta: float, sim: Dictionary, pivot_px: Vector2, sweep: float, fwd: Vector2) -> float:
	_single_shot_age = minf(99.0, _single_shot_age + delta)
	_barrel_shot_age[0] = minf(99.0, _barrel_shot_age[0] + delta)
	_barrel_shot_age[1] = minf(99.0, _barrel_shot_age[1] + delta)
	_rail_slide_t = minf(1.0, _rail_slide_t + delta * 3.8)

	_barrel_left_sprite.visible = false
	_barrel_right_sprite.visible = false
	_motion_overlay_sprite.visible = false
	_railgun_glow_sprite.visible = false
	_active_motion_frame_key = ""

	var fimp := float(sim.fire_imp)
	var phase := str(sim.phase)
	var hp := int(sim.hp)
	var motion := _current_motion()
	var fallback_recoil := (fimp * fimp * 8.5) if (has_weapon and not is_beam and fimp > 0.01) else 0.0
	if motion.is_empty() or hp <= 0 or damage_state == "destroyed" or damage_state == "compare_dmg" \
		or visual_layer in ["compare_roof", "blueprint", "normal", "base"]:
		return fallback_recoil

	var mode := str(motion.get("motion_mode", ""))
	var is_active := (phase == "fire" or fimp > 0.04)
	var tint: Color = _turret_sprite.modulate if _turret_sprite.visible else _base_sprite.modulate

	if mode == "barrel_recoil" and _turret_sprite.visible:
		var fk := WeaponRigs.sample_charge_frame(motion, float(sim.charge)) if (phase == "charge" and motion.has("charge_sequence")) else WeaponRigs.sample_recoil_frame(motion, _single_shot_age)
		var ftex := AssetLoader.get_motion_frame(fk)
		if ftex != null:
			_turret_sprite.texture = ftex
			_scale_sprite_to_cells(_turret_sprite, ftex, motion.get("turret_scale_cells"))
			_active_motion_frame_key = fk
	elif mode == "twin_alternating_recoil" and _turret_sprite.visible:
		var hkey := str(motion.get("housing_key", ""))
		var htex := AssetLoader.get_motion_frame(hkey)
		var use_chg := (phase == "charge" and motion.has("charge_sequence"))
		var lkey := WeaponRigs.sample_charge_frame(motion, float(sim.charge)) if use_chg else WeaponRigs.sample_recoil_frame(motion, _barrel_shot_age[0])
		var rkey := WeaponRigs.sample_charge_frame(motion, float(sim.charge)) if use_chg else WeaponRigs.sample_recoil_frame(motion, _barrel_shot_age[1])
		var ltex := AssetLoader.get_motion_frame(lkey)
		var rtex := AssetLoader.get_motion_frame(rkey)
		if htex != null and ltex != null and rtex != null:
			_turret_sprite.texture = htex
			_scale_sprite_to_cells(_turret_sprite, htex, motion.get("housing_size_cells"))
			var offs: Array = motion.get("barrel_offsets_cells", [[-0.5, -1.0], [0.5, -1.0]])
			var loff := Vector2(float(offs[0][0]), float(offs[0][1])) * CELL_PX
			var roff := Vector2(float(offs[1][0]), float(offs[1][1])) * CELL_PX
			var bsz: Variant = motion.get("barrel_size_cells")
			var mirror_r := bool(motion.get("mirror_right_barrel", false))
			_barrel_left_sprite.texture = ltex
			_scale_sprite_to_cells(_barrel_left_sprite, ltex, bsz)
			_barrel_left_sprite.flip_h = false
			_barrel_left_sprite.position = pivot_px + loff.rotated(sweep)
			_barrel_left_sprite.rotation = sweep
			_barrel_left_sprite.modulate = tint
			_barrel_left_sprite.visible = true
			_barrel_right_sprite.texture = rtex
			_scale_sprite_to_cells(_barrel_right_sprite, rtex, bsz)
			_barrel_right_sprite.flip_h = mirror_r
			_barrel_right_sprite.position = pivot_px + roff.rotated(sweep)
			_barrel_right_sprite.rotation = sweep
			_barrel_right_sprite.modulate = tint
			_barrel_right_sprite.visible = true
			_active_motion_frame_key = lkey + "|" + rkey
	elif mode == "rotary_shell_spin":
		var on_sec := maxf(0.1, float(motion.get("on_tween_sec", 0.6)))
		var off_sec := maxf(0.1, float(motion.get("off_tween_sec", 1.2)))
		if phase == "charge" or phase == "fire" or fimp > 0.05:
			_shell_open_t = minf(1.0, _shell_open_t + delta / on_sec)
		else:
			_shell_open_t = maxf(0.0, _shell_open_t - delta / off_sec)
		if phase == "fire":
			_cg_spin = minf(1.0, _cg_spin + delta / 2.2)
		elif phase == "charge":
			_cg_spin = lerpf(_cg_spin, 0.35, clampf(delta * 3.0, 0.0, 1.0))
		else:
			_cg_spin = maxf(0.0, _cg_spin - delta / 1.8)
		if _turret_sprite.visible:
			var rkey_cg := WeaponRigs.sample_loop_frame(motion, sim_time, 1.0 + 4.5 * _cg_spin) if (_cg_spin > 0.06 or phase == "fire") else str(motion.get("rest_frame", ""))
			var rtex_cg := AssetLoader.get_motion_frame(rkey_cg)
			if rtex_cg != null:
				_turret_sprite.texture = rtex_cg
				_scale_sprite_to_cells(_turret_sprite, rtex_cg, motion.get("turret_scale_cells"))
				_active_motion_frame_key = rkey_cg
		if _base_sprite.visible and visual_layer != "turret":
			var skey := WeaponRigs.sample_shell_frame(motion, _shell_open_t)
			var stex := AssetLoader.get_motion_frame(skey)
			if stex != null:
				var soff_a: Array = motion.get("shell_offset_cells", [0.0, -1.0])
				_motion_overlay_sprite.texture = stex
				_scale_sprite_to_cells(_motion_overlay_sprite, stex, motion.get("shell_size_cells"))
				_motion_overlay_sprite.position = Vector2(float(soff_a[0]), float(soff_a[1])) * CELL_PX
				_motion_overlay_sprite.rotation = 0.0
				_motion_overlay_sprite.modulate = tint
				_motion_overlay_sprite.visible = true
	elif mode == "beam_loop" and _turret_sprite.visible:
		var bkey := str(motion.get("rest_frame", ""))
		if is_active:
			bkey = WeaponRigs.sample_loop_frame(motion, sim_time, 1.25 if overclock_on else 1.0)
		elif phase == "charge" and motion.has("charge_sequence"):
			bkey = WeaponRigs.sample_charge_frame(motion, float(sim.charge))
		var btex := AssetLoader.get_motion_frame(bkey)
		if btex != null:
			_turret_sprite.texture = btex
			_scale_sprite_to_cells(_turret_sprite, btex, motion.get("turret_scale_cells"))
			_active_motion_frame_key = bkey
	elif (mode == "fixed_overlay_loop" or mode == "silo_launch") and _base_sprite.visible:
		var anim_on := is_active or (mode == "silo_launch" and (phase == "charge" or _single_shot_age < 0.85))
		var okey := WeaponRigs.sample_loop_frame(motion, sim_time, 1.25 if overclock_on else 1.0) if anim_on else str(motion.get("rest_frame", ""))
		var otex := AssetLoader.get_motion_frame(okey)
		if otex != null:
			var ooff_a: Array = motion.get("overlay_offset_cells", [0.0, 0.0])
			_motion_overlay_sprite.texture = otex
			_scale_sprite_to_cells(_motion_overlay_sprite, otex, motion.get("overlay_size_cells"))
			_motion_overlay_sprite.position = Vector2(float(ooff_a[0]), float(ooff_a[1])) * CELL_PX
			_motion_overlay_sprite.rotation = 0.0
			_motion_overlay_sprite.modulate = Color.WHITE if anim_on else tint
			_motion_overlay_sprite.visible = true
			_active_motion_frame_key = okey
	elif mode == "railgun_charge_slide" and _base_sprite.visible:
		var rseq: Array = motion.get("fire_sequence", [])
		var rg_key := str(motion.get("rest_frame", ""))
		if overclock_on and motion.has("overclock_sequence") and (phase == "fire" or phase == "charge" or fimp > 0.05):
			rg_key = WeaponRigs.sample_overclock_frame(motion, sim_time)
		elif not rseq.is_empty():
			if phase == "fire" or fimp > 0.05:
				rg_key = WeaponRigs.sample_loop_frame(motion, sim_time, 2.2)
			elif phase == "charge":
				var cidx := clampi(int(floor(float(sim.charge) * float(rseq.size()))), 0, rseq.size() - 1)
				rg_key = str(rseq[cidx])
		var rg_tex := AssetLoader.get_motion_frame(rg_key)
		if rg_tex != null:
			var roff_a: Array = motion.get("overlay_offset_cells", [0.0, -0.5])
			_motion_overlay_sprite.texture = rg_tex
			_scale_sprite_to_cells(_motion_overlay_sprite, rg_tex, motion.get("overlay_size_cells"))
			_motion_overlay_sprite.position = Vector2(float(roff_a[0]), float(roff_a[1])) * CELL_PX
			_motion_overlay_sprite.rotation = 0.0
			_motion_overlay_sprite.modulate = Color.WHITE
			_motion_overlay_sprite.visible = true
			_active_motion_frame_key = rg_key
		var gtex := AssetLoader.get_motion_frame(str(motion.get("glow_key", "")))
		if gtex != null and (phase == "charge" or phase == "fire" or _rail_slide_t < 0.98):
			var ys: Array = motion.get("glow_slide_y_cells", [1.1, -1.85])
			var slide_t := _rail_slide_t if (_rail_slide_t < 0.98) else (fposmod(sim_time * 1.4, 1.0) if phase == "fire" else float(sim.charge))
			var gy := lerpf(float(ys[0]), float(ys[1]), clampf(slide_t, 0.0, 1.0)) * CELL_PX
			_railgun_glow_sprite.texture = gtex
			_scale_sprite_to_cells(_railgun_glow_sprite, gtex, motion.get("glow_size_cells"))
			_railgun_glow_sprite.position = Vector2(0.0, gy)
			_railgun_glow_sprite.rotation = 0.0
			_railgun_glow_sprite.modulate = Color(0.75, 0.96, 1.0, 0.95 if (phase == "fire" or _rail_slide_t < 0.98) else (0.35 + 0.65 * float(sim.charge)))
			_railgun_glow_sprite.visible = true

	var motion_recoil_px := float(motion.get("recoil_px", 0.0))
	return (fimp * fimp * motion_recoil_px) if (has_weapon and not is_beam and fimp > 0.01) else 0.0


func _process(delta: float) -> void:
	_poll_js_bridge()
	sim_time += delta
	var trig := _current_thruster_rig()
	var has_trig := not trig.is_empty()
	if fire_impulse > 0.0:
		fire_impulse = maxf(0.0, fire_impulse - delta * (1.35 if has_trig else 2.6))
	if destroy_flash > 0.0:
		destroy_flash = maxf(0.0, destroy_flash - delta * 1.8)

	var sim := _get_effective_sim()
	var phase := str(sim.phase)

	if phase == "fire":
		var eff_cd := 0.55 if has_trig else clampf(weapon_cooldown * (0.55 if overclock_on else 1.0), 0.14, 1.4)
		var prev_c := int(floor((sim_time - delta) / eff_cd))
		var cur_c := int(floor(sim_time / eff_cd))
		if cur_c > prev_c or not _auto_was_firing:
			_trigger_weapon_discharge()
		_auto_was_firing = true
	else:
		_auto_was_firing = false

	# Continuous Cosmoteer thruster exhaust flame & spark stream while firing / ramping / bursting
	if has_trig and int(sim.hp) > 0 and (phase == "fire" or phase == "charge" or float(sim.fire_imp) > 0.05):
		var act_lvl := 1.0 if phase == "fire" else maxf(float(sim.charge), float(sim.fire_imp))
		_exhaust_accum += delta * (26.0 * act_lvl)
		while _exhaust_accum >= 1.0:
			_exhaust_accum -= 1.0
			_spawn_thruster_exhaust_burst(trig, 1, clampf(0.55 + 0.65 * act_lvl, 0.4, 1.35))

	_step_live_projectiles(delta)

	var cz := lerpf(_camera.zoom.x, target_zoom, clampf(delta * 12.0, 0.0, 1.0))
	_camera.zoom = Vector2(cz, cz)

	var cur_b := _hp_bucket(int(sim.hp))
	if cur_b != _auto_last_bucket:
		_auto_last_bucket = cur_b
		_rebuild_part_visuals()

	var fimp := float(sim.fire_imp)
	var dflash := float(sim.dest_flash)
	var rot_rad := deg_to_rad(part_rot_deg)
	var shake := Vector2.ZERO
	if fimp > 0.15 or dflash > 0.08:
		shake = Vector2(sin(sim_time * 92.0), cos(sim_time * 81.0)) * (fimp * (0.9 if has_trig else 1.4) + dflash * 3.4)
	if has_trig and int(sim.hp) > 0 and (phase == "fire" or phase == "charge" or fimp > 0.04):
		var thrust_act := 1.0 if phase == "fire" else maxf(float(sim.charge), fimp)
		var nozzles_k: Array = trig.get("nozzles", [Vector4(0.0, 0.5, 0.0, 1.0)])
		var main_ex_dir := Vector2((nozzles_k[0] as Vector4).z, (nozzles_k[0] as Vector4).w).rotated(rot_rad)
		shake -= main_ex_dir * (3.5 * thrust_act + 3.0 * fimp)
	_part_root.rotation = rot_rad
	_part_root.position = shake

	var sweep := _current_sweep_rad(phase)
	var fire_angle := -PI * 0.5 + sweep
	var fwd := Vector2.from_angle(fire_angle)

	var pivot_px := Vector2.ZERO if visual_layer == "turret" else _turret_pivot_px()
	var recoil := _update_weapon_motions(delta, sim, pivot_px, sweep, fwd)
	if _turret_sprite.visible:
		_turret_sprite.rotation = sweep
		_turret_sprite.position = pivot_px - fwd * recoil
	elif not _compare_right_sprite.visible and visual_layer not in ["blueprint"]:
		if not (item_type == "missile_variant" or _base_sprite.position.length() > 1.0):
			_base_sprite.position = -fwd * (recoil * 0.45)

	var dw := size_cells.x * CELL_PX
	var dh := size_cells.y * CELL_PX

	# GPU Beam Shader anchored at EXACT emitter muzzle tip!
	var rig := _current_rig()
	var beam_active := has_weapon and is_beam and int(sim.hp) > 0 and (phase == "fire" or fimp > 0.04)
	var is_mining_twin := str(rig.get("trail", "")) == "mining_twin"
	var is_res_tex := str(rig.get("trail", "")) == "resonance_beam"
	_beam_rect.visible = beam_active and not is_mining_twin
	_resonance_hit_rect.visible = beam_active and is_res_tex
	if _beam_rect.visible:
		var is_trac := part_id.contains("tractor")
		_beam_rect.material = _resonance_beam_mat if is_res_tex else (_tractor_mat if is_trac else _beam_mat)
		var m_fl: Vector2 = WeaponRigs.muzzle_local_offset(part_id, 0)
		var m_pos := WeaponRigs.muzzle_world_from_pivot(pivot_px, fwd, m_fl, CELL_PX, 0.0)
		var blen := 215.0
		var bw := (56.0 if is_trac else (34.0 if is_res_tex else (20.0 + fimp * 12.0))) * (1.25 if overclock_on else 1.0)
		_beam_rect.size = Vector2(blen, bw)
		_beam_rect.pivot_offset = Vector2(0.0, bw * 0.5)
		_beam_rect.position = m_pos - _beam_rect.pivot_offset
		_beam_rect.rotation = fire_angle
		if is_res_tex:
			_resonance_beam_mat.set_shader_parameter("intensity", (1.05 + fimp * 0.6) * (1.3 if overclock_on else 1.0))
			_resonance_beam_mat.set_shader_parameter("dilation", 0.85 if overclock_on else 0.55)
			_resonance_beam_mat.set_shader_parameter("fade_alpha", 1.0)
			_resonance_beam_mat.set_shader_parameter("hit_mode", 0.0)
			var hit_p := m_pos + fwd * blen
			var hsz := 74.0 * (1.25 if overclock_on else 1.0)
			_resonance_hit_rect.size = Vector2(hsz, hsz)
			_resonance_hit_rect.position = hit_p - Vector2(hsz * 0.5, hsz * 0.5)
			_resonance_hit_mat.set_shader_parameter("intensity", 1.35 if overclock_on else 1.0)
			_resonance_hit_mat.set_shader_parameter("fade_alpha", 0.95)
		elif is_trac:
			_tractor_mat.set_shader_parameter("beam_length", blen)
		else:
			_beam_mat.set_shader_parameter("base_color", weapon_color)
			_beam_mat.set_shader_parameter("intensity", (0.88 + fimp * 0.65) * (1.25 if overclock_on else 1.0))
			_beam_rect.material.set_shader_parameter("beam_length", blen)

	# REA-Restored Electric Lightning Shader (Disruptor & EMP Missile)
	var is_elec_part := part_id == "cosmoteer.disruptor" or part_id == "cosmoteer.missile_launcher_emp"
	var show_elec := is_elec_part and int(sim.hp) > 0 and (phase == "fire" or phase == "charge" or fimp > 0.05)
	_lightning_rect.visible = show_elec
	if show_elec:
		var m_fl_e: Vector2 = WeaponRigs.muzzle_local_offset(part_id, 0)
		var m_pos_e := WeaponRigs.muzzle_world_from_pivot(pivot_px, fwd, m_fl_e, CELL_PX, 0.0)
		var elen := 175.0
		var ewid := 56.0
		_lightning_rect.size = Vector2(elen, ewid)
		_lightning_rect.pivot_offset = Vector2(0.0, ewid * 0.5)
		_lightning_rect.position = m_pos_e - _lightning_rect.pivot_offset
		_lightning_rect.rotation = fire_angle
		var is_emp_m := part_id == "cosmoteer.missile_launcher_emp"
		_lightning_mat.set_shader_parameter("outer_color", Color("#62d8ff") if is_emp_m else Color("#d8ff24"))
		_lightning_mat.set_shader_parameter("bloom_color", Color("#9a6cff") if is_emp_m else Color("#5ce8ff"))
		_lightning_mat.set_shader_parameter("intensity", (0.85 + 0.55 * fimp) * (1.25 if overclock_on else 1.0))

	# REA-Restored FTL Warp & Hyperdrive Beacon Shader
	var is_ftl_part := part_id.contains("hyperdrive")
	var show_ftl := is_ftl_part and int(sim.hp) > 0 and phase != "offline" and (phase == "charge" or phase == "fire" or fimp > 0.04 or part_id == "cosmoteer.hyperdrive_beacon")
	_ftl_warp_rect.visible = show_ftl
	if show_ftl:
		var is_beacon := part_id == "cosmoteer.hyperdrive_beacon"
		var fsz := maxf(dw, dh) * (2.25 if is_beacon else 2.6)
		_ftl_warp_rect.size = Vector2(fsz, fsz * (1.0 if is_beacon else 0.78))
		_ftl_warp_rect.position = -_ftl_warp_rect.size * 0.5
		_ftl_warp_rect.rotation = 0.0 if is_beacon else -PI * 0.5
		_ftl_warp_mat.set_shader_parameter("mode", 1.0 if is_beacon else 0.0)
		_ftl_warp_mat.set_shader_parameter("progress", fposmod(sim_time * 0.85, 1.0) if phase == "fire" else maxf(0.25, float(sim.charge)))
		_ftl_warp_mat.set_shader_parameter("intensity", 1.15 if (phase == "fire" or fimp > 0.1) else 0.78)

	# REA-Restored Thermal Heat / Radiator / Overclock / Fire Foam Shimmer Shader
	var is_foam_part := part_id == "cosmoteer.fire_extinguisher"
	var is_thermal_part := part_id.contains("radiator") or part_id.contains("heat_") or part_id.contains("thermal_battery")
	var show_heat := int(sim.hp) > 0 and phase != "offline" and (overclock_on or ((is_thermal_part or is_foam_part) and (phase == "charge" or phase == "fire" or fimp > 0.05)))
	_heat_shimmer_rect.visible = show_heat
	if show_heat:
		var hsz2 := maxf(dw, dh) * 1.45
		_heat_shimmer_rect.size = Vector2(hsz2, hsz2)
		_heat_shimmer_rect.position = Vector2(-hsz2 * 0.5, -hsz2 * 0.5)
		_heat_shimmer_mat.set_shader_parameter("status_mode", 2.0 if is_foam_part else 0.0)
		_heat_shimmer_mat.set_shader_parameter("intensity", 1.15 if (phase == "fire" or overclock_on) else 0.75)

	# REA-Restored Railgun Distortion Ring & Chaingun Incandescent Tracer Shader
	var is_rg := part_id == "cosmoteer.railgun_launcher"
	var is_cg := part_id == "cosmoteer.chaingun"
	var show_rg := (is_rg or is_cg) and int(sim.hp) > 0 and (phase == "fire" or fimp > 0.08)
	_railgun_ring_rect.visible = show_rg
	if show_rg:
		var m_fl_r: Vector2 = WeaponRigs.muzzle_local_offset(part_id, 0)
		var m_pos_r := WeaponRigs.muzzle_world_from_pivot(pivot_px, fwd, m_fl_r, CELL_PX, recoil)
		if is_cg:
			var clen := 185.0
			var cwid := 26.0
			_railgun_ring_rect.size = Vector2(clen, cwid)
			_railgun_ring_rect.pivot_offset = Vector2(0.0, cwid * 0.5)
			_railgun_ring_rect.position = m_pos_r - _railgun_ring_rect.pivot_offset
			_railgun_ring_rect.rotation = fire_angle
			_railgun_ring_mat.set_shader_parameter("mode", 1.0)
			_railgun_ring_mat.set_shader_parameter("progress", fposmod(sim_time * 4.5, 1.0))
			_railgun_ring_mat.set_shader_parameter("color1", Color("#ff8828"))
			_railgun_ring_mat.set_shader_parameter("color2", Color("#fff6c4"))
			_railgun_ring_mat.set_shader_parameter("intensity", 1.25)
		else:
			var rsz := 112.0
			_railgun_ring_rect.size = Vector2(rsz, rsz)
			_railgun_ring_rect.position = m_pos_r + fwd * 64.0 - Vector2(rsz * 0.5, rsz * 0.5)
			_railgun_ring_rect.rotation = fire_angle
			_railgun_ring_mat.set_shader_parameter("mode", 0.0)
			_railgun_ring_mat.set_shader_parameter("progress", clampf(1.0 - fimp, 0.1, 0.92))
			_railgun_ring_mat.set_shader_parameter("color1", Color("#62e8ff"))
			_railgun_ring_mat.set_shader_parameter("color2", Color("#eefcff"))
			_railgun_ring_mat.set_shader_parameter("intensity", 1.35)

	# REA-Restored Armed Proximity Mine Polar Ring Shader
	var show_mine := (part_id == "cosmoteer.missile_launcher_mine") and int(sim.hp) > 0 and (phase == "fire" or fimp > 0.05 or _active_shots.size() > 0)
	_mine_ring_rect.visible = show_mine
	if show_mine:
		var m_center := Vector2(_active_shots[0].pos) if _active_shots.size() > 0 else (pivot_px + fwd * (3.2 * CELL_PX))
		var mrsz := 124.0
		_mine_ring_rect.size = Vector2(mrsz, mrsz)
		_mine_ring_rect.position = m_center - Vector2(mrsz * 0.5, mrsz * 0.5)
		_mine_ring_mat.set_shader_parameter("armed_state", 1.0)

	# REA-Restored Weapon Muzzle Flash Shader (fancy_light + particle_light_emissive + particle_dissolve)
	var show_mf := has_weapon and not is_beam and not rig.is_empty() and int(sim.hp) > 0 and fimp > 0.08
	_muzzle_flash_rect.visible = show_mf
	if show_mf:
		var muzzles_mf: Array = rig.get("muzzles", [Vector2(1.0, 0.0)])
		var act_m_mf: Vector2 = muzzles_mf[posmod(_active_barrel_idx, maxi(1, muzzles_mf.size()))] as Vector2
		var mf_pt := WeaponRigs.muzzle_world_from_pivot(pivot_px, fwd, act_m_mf, CELL_PX, recoil)
		var ms_cells: Vector2 = rig.get("muzzle_size", Vector2(1.6, 1.2))
		var mf_len := maxf(54.0, ms_cells.x * CELL_PX * 1.45)
		var mf_wid := maxf(40.0, ms_cells.y * CELL_PX * 1.35)
		_muzzle_flash_rect.size = Vector2(mf_len, mf_wid)
		_muzzle_flash_rect.pivot_offset = Vector2(mf_len * 0.14, mf_wid * 0.5)
		_muzzle_flash_rect.position = mf_pt - _muzzle_flash_rect.pivot_offset
		_muzzle_flash_rect.rotation = fire_angle
		_muzzle_flash_mat.set_shader_parameter("core_color", Color(1.0, 0.97, 0.86, 1.0))
		_muzzle_flash_mat.set_shader_parameter("flash_color", weapon_color)
		_muzzle_flash_mat.set_shader_parameter("flash_progress", clampf(1.0 - fimp, 0.0, 1.0))
		_muzzle_flash_mat.set_shader_parameter("intensity", 1.35 if overclock_on else 1.15)
		_muzzle_flash_mat.set_shader_parameter("directional_cone", 0.9 if str(rig.get("trail", "")) != "mine_spin" else 0.45)

	# REA-Restored Capsule Beam Light Halo Shader (fancy_beam_light.shader)
	var show_bhalo := beam_active
	_beam_halo_rect.visible = show_bhalo
	if show_bhalo:
		var m_fl_h: Vector2 = WeaponRigs.muzzle_local_offset(part_id, 0)
		var m_pos_h := WeaponRigs.muzzle_world_from_pivot(pivot_px, fwd, m_fl_h, CELL_PX, 0.0)
		var hlen := 230.0
		var hwid := 72.0 * (1.2 if overclock_on else 1.0)
		_beam_halo_rect.size = Vector2(hlen, hwid)
		_beam_halo_rect.pivot_offset = Vector2(12.0, hwid * 0.5)
		_beam_halo_rect.position = m_pos_h - _beam_halo_rect.pivot_offset
		_beam_halo_rect.rotation = fire_angle
		_beam_halo_mat.set_shader_parameter("beam_color", weapon_color)
		_beam_halo_mat.set_shader_parameter("intensity", 1.25 if overclock_on else 0.95)

	# REA-Restored TwoColor Particle Distort Fireball Shader (particle_distort.shader)
	var show_pdist := (_active_hits.size() > 0) or (dflash > 0.04)
	_particle_distort_rect.visible = show_pdist
	if show_pdist:
		if _active_hits.size() > 0:
			var lh: Dictionary = _active_hits[_active_hits.size() - 1]
			var th := clampf(float(lh.age) / maxf(0.05, float(lh.dur)), 0.0, 1.0)
			var pdr := (42.0 + 34.0 * th) * (1.4 if str(lh.trail) == "missile_nuke" else 1.0)
			_particle_distort_rect.size = Vector2(pdr * 2.0, pdr * 2.0)
			_particle_distort_rect.position = Vector2(lh.pos) - Vector2(pdr, pdr)
			_particle_distort_mat.set_shader_parameter("color1", lh.glow)
			_particle_distort_mat.set_shader_parameter("color2", Color(1.0, 0.97, 0.84, 1.0))
			_particle_distort_mat.set_shader_parameter("progress", th)
			_particle_distort_mat.set_shader_parameter("intensity", 1.35)
		else:
			var pdr2 := 96.0 + 52.0 * (1.0 - dflash)
			_particle_distort_rect.size = Vector2(pdr2 * 2.0, pdr2 * 2.0)
			_particle_distort_rect.position = Vector2(-pdr2, -pdr2)
			_particle_distort_mat.set_shader_parameter("color1", Color("#ff4c18"))
			_particle_distort_mat.set_shader_parameter("color2", Color("#fff4c4"))
			_particle_distort_mat.set_shader_parameter("progress", clampf(1.0 - dflash, 0.0, 1.0))
			_particle_distort_mat.set_shader_parameter("intensity", 1.5)

	# REA-Restored Heat Absorb & Ion Prism Crystal Refraction Shader (heat_absorb.shader)
	var is_prism_p := part_id == "cosmoteer.ion_beam_prism"
	var is_habsorb := is_prism_p or part_id == "cosmoteer.heat_exchanger" or part_id == "cosmoteer.missile_launcher_thermal"
	var show_hab := is_habsorb and int(sim.hp) > 0 and phase != "offline" and (phase == "charge" or phase == "fire" or fimp > 0.04)
	_heat_absorb_rect.visible = show_hab
	if show_hab:
		if is_prism_p:
			var pr_sz := maxf(dw, dh) * 1.95
			_heat_absorb_rect.size = Vector2(pr_sz, pr_sz)
			_heat_absorb_rect.position = Vector2(-pr_sz * 0.5, -pr_sz * 0.5)
			_heat_absorb_rect.rotation = 0.0
			_heat_absorb_mat.set_shader_parameter("mode", 1.0)
			_heat_absorb_mat.set_shader_parameter("absorb_color", Color("#ff4274"))
			_heat_absorb_mat.set_shader_parameter("core_color", Color("#ffeef4"))
			_heat_absorb_mat.set_shader_parameter("intensity", 1.3 if phase == "fire" else 0.85)
		else:
			var h_len := maxf(dw, dh) * 1.55
			var h_wid := minf(dw, dh) * 0.95
			_heat_absorb_rect.size = Vector2(h_len, h_wid)
			_heat_absorb_rect.position = Vector2(-h_wid * 0.5, h_len * 0.5)
			_heat_absorb_rect.rotation = -PI * 0.5
			_heat_absorb_mat.set_shader_parameter("mode", 0.0)
			_heat_absorb_mat.set_shader_parameter("absorb_color", Color("#5ce8ff") if part_id == "cosmoteer.heat_exchanger" else Color("#ff7428"))
			_heat_absorb_mat.set_shader_parameter("core_color", Color("#fff6d4"))
			_heat_absorb_mat.set_shader_parameter("intensity", 1.15)

	# GPU Thruster Plume Shaders at EXACT .rules Nozzle Exit(s) (1-way, 2-way, 3-way, Boost, Huge, M.R.T.)
	var show_plume := has_trig and int(sim.hp) > 0 and phase != "offline" and (phase == "charge" or phase == "fire" or fimp > 0.03)
	var nozzles_arr: Array = trig.get("nozzles", []) if show_plume else []
	var is_boost_mode := (part_id == "cosmoteer.thruster_boost") and (overclock_on or phase == "fire" or fimp > 0.45)
	var base_psize: Vector2 = trig.get("boost_plume_size" if is_boost_mode else "plume_size", Vector2(2.5, 1.2))
	var act_val := (1.28 if overclock_on else 1.0) if phase == "fire" else maxf(float(sim.charge), fimp * (1.2 if overclock_on else 1.0))
	var hot_c := Color.html(str(trig.get("hot", "#ff911c")))
	var cold_c := Color.html(str(trig.get("boost_cold" if (is_boost_mode or overclock_on) else "cold", "#f71d00")))
	var ctr_c := Color.html(str(trig.get("boost_center" if (is_boost_mode or overclock_on) else "center", "#f7ffa0")))
	for pi in _plume_rects.size():
		var pr := _plume_rects[pi]
		if not show_plume or pi >= nozzles_arr.size():
			pr.visible = false
			continue
		var nz4: Vector4 = nozzles_arr[pi]
		var n_pos := Vector2(nz4.x, nz4.y) * CELL_PX
		var n_dir := Vector2(nz4.z, nz4.w).normalized()
		var flicker := 0.94 + 0.06 * sin(sim_time * 38.0 + float(pi) * 2.1)
		var plen := maxf(18.0, base_psize.x * CELL_PX * clampf(0.32 + 0.68 * act_val, 0.25, 1.35) * flicker)
		var pw := maxf(14.0, base_psize.y * CELL_PX * clampf(0.55 + 0.45 * act_val, 0.45, 1.25))
		pr.size = Vector2(plen, pw)
		pr.pivot_offset = Vector2(0.0, pw * 0.5)
		pr.position = n_pos - pr.pivot_offset
		pr.rotation = n_dir.angle()
		var pmat := _plume_mats[pi]
		pmat.set_shader_parameter("hot_color", hot_c)
		pmat.set_shader_parameter("cold_color", cold_c)
		pmat.set_shader_parameter("center_color", ctr_c)
		pmat.set_shader_parameter("activation", clampf(act_val, 0.15, 1.5))
		pmat.set_shader_parameter("buff_amount", 0.9 if (is_boost_mode or overclock_on) else 0.2)
		pr.visible = true

	# GPU Shield Arc Shader
	var show_shield := is_shield and int(sim.hp) > 0 and (phase == "charge" or phase == "fire" or fimp > 0.05)
	_shield_rect.visible = show_shield
	if show_shield:
		var ssz := maxf(dw, dh) * 1.85
		_shield_rect.size = Vector2(ssz, ssz)
		_shield_rect.position = Vector2(-ssz * 0.5, -ssz * 0.5)
		_shield_mat.set_shader_parameter("power_level", 1.0 if phase == "fire" else maxf(0.35, float(sim.charge)))
		_shield_mat.set_shader_parameter("facing_angle", -PI * 0.5)
		_shield_mat.set_shader_parameter("hit_flash", fimp)

	_dmg_fire_rect.visible = (int(sim.hp) > 0 and int(sim.hp) <= 33)
	if _dmg_fire_rect.visible:
		_dmg_fire_mat.set_shader_parameter("fire_size", clampf(0.45 + (33.0 - float(sim.hp)) / 50.0, 0.35, 0.88))

	_fire_rect.visible = fire_light_on and not normal_debug_on
	if _fire_rect.visible:
		_fire_rect.position = fire_world_pos - _fire_rect.size * 0.5
		_fire_mat.set_shader_parameter("fire_size", clampf(light_intensity * 0.55, 0.30, 0.82))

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
	var dw := size_cells.x * CELL_PX
	var dh := size_cells.y * CELL_PX
	var rot_rad := deg_to_rad(part_rot_deg)

	if crew_light_on and not normal_debug_on:
		canvas.draw_circle(crew_world_pos, 10.0, Color(0.55, 0.92, 1.0, 0.16))
		canvas.draw_circle(crew_world_pos, 4.2, Color(1.0, 0.88, 0.58, 0.94))
		canvas.draw_arc(crew_world_pos, 4.6, 0.0, TAU, 16, Color.WHITE, 1.1)
	if (alarm_light_on or overclock_on) and not normal_debug_on:
		var ap := 0.35 + 0.65 * (0.5 + 0.5 * sin(sim_time * 1.15 * TAU))
		canvas.draw_circle(alarm_world_pos, 14.0 * ap, Color(1.0, 0.16, 0.18, 0.18 * ap))
		canvas.draw_circle(alarm_world_pos, 4.5, Color(1.0, 0.22, 0.24, 0.45 + 0.55 * ap))

	canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)

	var rig := _current_rig()
	var motion_fg := _current_motion()
	var pivot_px := Vector2.ZERO if visual_layer == "turret" else _turret_pivot_px()
	var sweep := _current_sweep_rad(phase)
	var fire_angle := -PI * 0.5 + sweep
	var fwd := Vector2.from_angle(fire_angle)
	var recoil_max := float(motion_fg.get("recoil_px", 8.5)) if not motion_fg.is_empty() else 8.5
	var recoil := (fimp * fimp * recoil_max) if (has_weapon and not is_beam and fimp > 0.01) else 0.0

	# 1) Smoke puffs & Brass Chaingun Shell Casings
	var smoke_tex: Texture2D = AssetLoader.get_sprite("smoke")
	for sm in _active_smoke:
		var t_sm := clampf(float(sm.age) / maxf(0.05, float(sm.dur)), 0.0, 1.0)
		var r_sm := lerpf(float(sm.r0), float(sm.r1), t_sm)
		var col_sm := Color(0.82, 0.86, 0.90, (1.0 - t_sm) * 0.42)
		if smoke_tex != null:
			canvas.draw_texture_rect(smoke_tex, Rect2(Vector2(sm.pos) - Vector2(r_sm, r_sm), Vector2(r_sm * 2.0, r_sm * 2.0)), false, col_sm)
		else:
			canvas.draw_circle(Vector2(sm.pos), r_sm, col_sm)

	var casing_tex: Texture2D = AssetLoader.get_sprite("chaingun_casing")
	for cs in _active_casings:
		var t_cs := clampf(float(cs.age) / maxf(0.05, float(cs.dur)), 0.0, 1.0)
		if casing_tex != null:
			canvas.draw_set_transform(_part_root.position + Vector2(cs.pos).rotated(rot_rad), rot_rad + float(cs.rot), Vector2.ONE)
			canvas.draw_texture_rect(casing_tex, Rect2(Vector2(-6.0, -3.5), Vector2(12.0, 7.0)), false, Color(1.0, 0.95, 0.78, 1.0 - t_cs))
		canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)

	# 2) Railgun Concentric Shockwave Rings along shot trajectory
	var ring_tex: Texture2D = AssetLoader.get_sprite("railgun_ring")
	for rg in _active_rings:
		var t_rg := clampf(float(rg.age) / maxf(0.05, float(rg.dur)), 0.0, 1.0)
		var r_sc := 0.55 + t_rg * 1.15
		if ring_tex != null:
			var rsz := Vector2(22.0, 44.0) * r_sc
			canvas.draw_set_transform(_part_root.position + Vector2(rg.pos).rotated(rot_rad), rot_rad + float(rg.angle), Vector2.ONE)
			canvas.draw_texture_rect(ring_tex, Rect2(-rsz * 0.5, rsz), false, Color(0.62, 0.95, 1.0, (1.0 - t_rg) * 0.88))
			canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)

	# 3) Authentic Cosmoteer Beams (Resonance Beam Texture, Mining Twin Beams, Ion Spikes + Hit Flare)
	var blob_tex: Texture2D = AssetLoader.get_sprite("blob_glow")
	if hp > 0 and phase != "offline" and has_weapon and not rig.is_empty():
		var muzzles: Array = rig.get("muzzles", [Vector2(1.0, 0.0)])
		var active_m: Vector2 = muzzles[posmod(_active_barrel_idx, maxi(1, muzzles.size()))] as Vector2
		var muzzle_pt := WeaponRigs.muzzle_world_from_pivot(pivot_px, fwd, active_m, CELL_PX, recoil)

		# Charge glow at exact barrel muzzle tip(s) + charge bar beneath part
		if phase == "charge" or phase == "fire":
			for m_v in muzzles:
				var mp := WeaponRigs.muzzle_world_from_pivot(pivot_px, fwd, m_v as Vector2, CELL_PX, recoil)
				var cr := 6.0 + charge * 11.0
				if blob_tex != null:
					canvas.draw_texture_rect(blob_tex, Rect2(mp - Vector2(cr, cr), Vector2(cr * 2.0, cr * 2.0)), false, Color(weapon_color.r, weapon_color.g, weapon_color.b, 0.32 + charge * 0.45))
				canvas.draw_circle(mp, cr * 0.26, Color(1.0, 1.0, 1.0, 0.45 + charge * 0.5))

			var bw := minf(dw * 0.92, 86.0)
			var by := dh * 0.5 + 10.0
			canvas.draw_rect(Rect2(-bw * 0.5, by, bw, 5.0), Color(0.02, 0.05, 0.09, 0.88), true)
			canvas.draw_rect(Rect2(-bw * 0.5 + 1.0, by + 1.0, (bw - 2.0) * clampf(charge, 0.0, 1.0), 3.0), GOLD if charge >= 0.98 else weapon_color, true)
			canvas.draw_rect(Rect2(-bw * 0.5, by, bw, 5.0), Color(0.24, 0.52, 0.70, 0.9), false, 1.0)

		# Authentic Textured Beams (Resonance Lance & Twin Mining Laser & Ion Spikes)
		if is_beam and (phase == "fire" or fimp > 0.04):
			var blen := 215.0
			var trail_k := str(rig.get("trail", ""))
			if trail_k == "mining_twin":
				var sb_tex: Texture2D = AssetLoader.get_sprite("salvage_beam_tex")
				var hit_pt := pivot_px + fwd * (blen + 28.0)
				for m_v in muzzles:
					var mp2 := WeaponRigs.muzzle_world_from_pivot(pivot_px, fwd, m_v as Vector2, CELL_PX, 0.0)
					var seg := hit_pt - mp2
					if sb_tex != null:
						canvas.draw_set_transform(_part_root.position + mp2.rotated(rot_rad), rot_rad + seg.angle(), Vector2.ONE)
						canvas.draw_texture_rect(sb_tex, Rect2(Vector2(0.0, -9.0), Vector2(seg.length(), 18.0)), false, Color(1.0, 0.86, 0.35, 0.95))
						canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)
					else:
						canvas.draw_line(mp2, hit_pt, Color("#ffd24c"), 4.0, true)
				var spk: Texture2D = AssetLoader.get_sprite("exp_spark")
				if spk != null:
					var sr := 22.0 + 5.0 * sin(sim_time * 28.0)
					canvas.draw_texture_rect(spk, Rect2(hit_pt - Vector2(sr, sr), Vector2(sr * 2.0, sr * 2.0)), false, Color(1.0, 0.92, 0.55, 0.95))
			elif trail_k == "resonance_beam":
				var rb_tex: Texture2D = AssetLoader.get_sprite("resonance_beam_tex")
				var aura_tex: Texture2D = AssetLoader.get_sprite("resonance_hit_aura")
				var end_r := muzzle_pt + fwd * blen
				if rb_tex != null:
					canvas.draw_set_transform(_part_root.position + muzzle_pt.rotated(rot_rad), rot_rad + fire_angle, Vector2.ONE)
					canvas.draw_texture_rect(rb_tex, Rect2(Vector2(0.0, -18.0), Vector2(blen, 36.0)), false, Color(1.0, 0.48, 0.16, 0.96))
					canvas.draw_line(Vector2.ZERO, Vector2(blen, 0.0), Color(1.0, 0.95, 0.82, 0.92), 3.2, true)
					canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)
				if aura_tex != null:
					var ar := 30.0 + 6.0 * sin(sim_time * 18.0)
					canvas.draw_texture_rect(aura_tex, Rect2(muzzle_pt - Vector2(ar * 0.6, ar * 0.6), Vector2(ar * 1.2, ar * 1.2)), false, Color(1.0, 0.55, 0.2, 0.85))
					canvas.draw_texture_rect(aura_tex, Rect2(end_r - Vector2(ar, ar), Vector2(ar * 2.0, ar * 2.0)), false, Color(1.0, 0.62, 0.25, 0.95))
			else:
				var end_b := muzzle_pt + fwd * blen
				var spk_i: Texture2D = AssetLoader.get_sprite(str(rig.get("muzzle_sprite", "ion_spikes")))
				if spk_i != null:
					var ms_i := 24.0 + 4.0 * sin(sim_time * 24.0)
					canvas.draw_set_transform(_part_root.position + muzzle_pt.rotated(rot_rad), rot_rad + sim_time * 4.5, Vector2.ONE)
					canvas.draw_texture_rect(spk_i, Rect2(Vector2(-ms_i, -ms_i), Vector2(ms_i * 2.0, ms_i * 2.0)), false, Color(1.0, 0.55, 0.62, 0.92))
					canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)
				var hit_i: Texture2D = AssetLoader.get_sprite(str(rig.get("hit_sprite", "ion_hit")))
				if hit_i != null:
					var hs_i := 28.0 + 5.0 * cos(sim_time * 20.0)
					canvas.draw_set_transform(_part_root.position + end_b.rotated(rot_rad), rot_rad - sim_time * 6.0, Vector2.ONE)
					canvas.draw_texture_rect(hit_i, Rect2(Vector2(-hs_i, -hs_i), Vector2(hs_i * 2.0, hs_i * 2.0)), false, Color(1.0, 0.72, 0.78, 0.96))
					canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)

		# Authentic Muzzle Shoot Flash Sprite right at the active barrel tip!
		if not is_beam and fimp > 0.08:
			var m_spr_key := str(rig.get("muzzle_sprite", "muzzle_cannon"))
			var m_tex: Texture2D = AssetLoader.get_sprite(m_spr_key)
			var m_sz := (rig.get("muzzle_size", Vector2(1.6, 1.2)) as Vector2) * CELL_PX * (0.65 + 0.55 * fimp)
			if blob_tex != null:
				var gr := maxf(m_sz.x, m_sz.y) * 0.72
				canvas.draw_texture_rect(blob_tex, Rect2(muzzle_pt - Vector2(gr, gr), Vector2(gr * 2.0, gr * 2.0)), false, Color(weapon_color.r, weapon_color.g, weapon_color.b, fimp * 0.62))
			if m_tex != null:
				canvas.draw_set_transform(_part_root.position + muzzle_pt.rotated(rot_rad), rot_rad + fire_angle, Vector2.ONE)
				# Anchor flame base near muzzle tip so blast projects forward (+X) out of barrel!
				var anchor := Vector2(-m_sz.x * 0.18, -m_sz.y * 0.5) if m_spr_key in ["muzzle_cannon", "muzzle_chaingun", "muzzle_pd"] else (-m_sz * 0.5)
				canvas.draw_texture_rect(m_tex, Rect2(anchor, m_sz), false, Color(1.0, 0.98, 0.92, clampf(fimp * 1.25, 0.0, 1.0)))
				canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)

	# 4) Live Flying Authentic Cosmoteer Projectiles!
	for s in _active_shots:
		var spos := Vector2(s.pos)
		var sang := float(s.angle) + float(s.spin)
		var ssz: Vector2 = s.size
		var sglow: Color = s.glow
		var str_k := str(s.trail)
		if blob_tex != null:
			var hr := maxf(ssz.x, ssz.y) * 0.78
			canvas.draw_texture_rect(blob_tex, Rect2(spos - Vector2(hr, hr), Vector2(hr * 2.0, hr * 2.0)), false, Color(sglow.r, sglow.g, sglow.b, 0.42))
		if str_k == "mine_spin":
			canvas.draw_arc(spos, 28.0, 0.0, TAU, 24, Color(1.0, 0.28, 0.32, 0.35 + 0.2 * sin(sim_time * 12.0)), 1.3, true)
		elif str_k.begins_with("missile"):
			var back_dir := -Vector2.from_angle(float(s.angle))
			var tail_pos := spos + back_dir * (ssz.x * 0.48)
			canvas.draw_circle(tail_pos, 7.5, Color(1.0, 0.65, 0.22, 0.82))
			canvas.draw_circle(tail_pos, 3.8, Color(1.0, 0.98, 0.86, 0.95))
		elif str_k == "disruptor_arc":
			var dl_tex: Texture2D = AssetLoader.get_sprite("disruptor_lightning")
			if dl_tex != null:
				canvas.draw_set_transform(_part_root.position + spos.rotated(rot_rad), rot_rad + sim_time * 16.0, Vector2.ONE)
				canvas.draw_texture_rect(dl_tex, Rect2(Vector2(-24.0, -18.0), Vector2(48.0, 36.0)), false, Color(0.75, 0.96, 1.0, 0.85))
				canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)
		var stex: Texture2D = AssetLoader.get_sprite(str(s.sprite))
		if stex != null:
			canvas.draw_set_transform(_part_root.position + spos.rotated(rot_rad), rot_rad + sang, Vector2.ONE)
			canvas.draw_texture_rect(stex, Rect2(-ssz * 0.5, ssz), false, Color.WHITE)
			canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)

	# 5) Authentic Cosmoteer Impact Hit Bursts!
	for ht in _active_hits:
		var t_h := clampf(float(ht.age) / maxf(0.05, float(ht.dur)), 0.0, 1.0)
		var hpos := Vector2(ht.pos)
		var htex: Texture2D = AssetLoader.get_sprite(str(ht.sprite))
		var hrad := (26.0 + 30.0 * t_h) * (1.45 if str(ht.trail) == "missile_nuke" else 1.0)
		if blob_tex != null:
			var hglow: Color = ht.glow
			canvas.draw_texture_rect(blob_tex, Rect2(hpos - Vector2(hrad, hrad), Vector2(hrad * 2.0, hrad * 2.0)), false, Color(hglow.r, hglow.g, hglow.b, (1.0 - t_h) * 0.55))
		if htex != null:
			canvas.draw_set_transform(_part_root.position + hpos.rotated(rot_rad), rot_rad + t_h * 1.4, Vector2.ONE)
			canvas.draw_texture_rect(htex, Rect2(Vector2(-hrad, -hrad), Vector2(hrad * 2.0, hrad * 2.0)), false, Color(1.0, 0.96, 0.90, 1.0 - t_h * 0.85))
			canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)

	# 6) Authentic Cosmoteer Thruster Nozzle Light Glow, Core Plume & Streaming Exhaust Fire/Sparks!
	var trig_fg := _current_thruster_rig()
	if not trig_fg.is_empty():
		for ex in _active_exhaust:
			var t_ex := clampf(float(ex.age) / maxf(0.05, float(ex.dur)), 0.0, 1.0)
			var r_ex := lerpf(float(ex.r0), float(ex.r1), t_ex)
			var ex_key := str(ex.sprite)
			var ex_tex: Texture2D = AssetLoader.get_sprite(ex_key)
			if ex_tex != null:
				var ex_col := Color(1.0, 0.96, 0.65, (1.0 - t_ex) * 0.88) if ex_key == "thruster_boost_puff" else (Color(1.0, 0.85, 0.35, 1.0 - t_ex) if ex_key == "spark" else Color(1.0, 0.72, 0.28, (1.0 - t_ex) * 0.76))
				var ex_sz := Vector2(r_ex * 1.4, r_ex * 0.45) if ex_key == "spark" else Vector2(r_ex * 2.0, r_ex * 2.0)
				var ex_ang := Vector2(ex.vel).angle() if ex_key == "spark" else float(ex.rot)
				canvas.draw_set_transform(_part_root.position + Vector2(ex.pos).rotated(rot_rad), rot_rad + ex_ang, Vector2.ONE)
				canvas.draw_texture_rect(ex_tex, Rect2(-ex_sz * 0.5, ex_sz), false, ex_col)
				canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)
		if hp > 0 and phase != "offline" and (phase == "charge" or phase == "fire" or fimp > 0.03):
			var t_act := 1.0 if phase == "fire" else maxf(charge, fimp)
			var is_bst := (part_id == "cosmoteer.thruster_boost") and (overclock_on or phase == "fire" or fimp > 0.45)
			var ng_tex: Texture2D = AssetLoader.get_sprite("thruster_nozzle_glow")
			var l_sz: Vector2 = (trig_fg.get("light_size", Vector2(2.6, 2.0)) as Vector2) * CELL_PX * (0.7 + 0.45 * t_act)
			var p_sz_fg: Vector2 = trig_fg.get("boost_plume_size" if is_bst else "plume_size", Vector2(2.5, 1.2))
			var core_tex: Texture2D = AssetLoader.get_sprite("thruster_plume_boost" if is_bst else "thruster_plume_std")
			for nz_raw in trig_fg.get("nozzles", []):
				var nz_fg: Vector4 = nz_raw
				var np_fg := Vector2(nz_fg.x, nz_fg.y) * CELL_PX
				var nd_fg := Vector2(nz_fg.z, nz_fg.w).normalized()
				if ng_tex != null:
					var g_center := np_fg + nd_fg * (l_sz.x * 0.16)
					canvas.draw_set_transform(_part_root.position + g_center.rotated(rot_rad), rot_rad + nd_fg.angle(), Vector2.ONE)
					canvas.draw_texture_rect(ng_tex, Rect2(-l_sz * 0.5, l_sz), false, Color(1.0, 0.92, 0.68, clampf(0.45 + 0.45 * t_act, 0.0, 0.92)))
					canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)
				if core_tex != null:
					var flk := 0.95 + 0.05 * cos(sim_time * 44.0)
					var clen := maxf(16.0, p_sz_fg.x * CELL_PX * clampf(0.32 + 0.68 * t_act, 0.25, 1.25) * flk)
					var cwid := maxf(12.0, p_sz_fg.y * CELL_PX * clampf(0.55 + 0.45 * t_act, 0.45, 1.15))
					canvas.draw_set_transform(_part_root.position + np_fg.rotated(rot_rad), rot_rad + nd_fg.angle(), Vector2.ONE)
					canvas.draw_texture_rect(core_tex, Rect2(Vector2(-2.0, -cwid * 0.5), Vector2(clen, cwid)), false, Color(1.0, 1.0, 1.0, clampf(0.65 * t_act, 0.0, 0.78)))
					canvas.draw_set_transform(_part_root.position, rot_rad, Vector2.ONE)
			# Cosmoteer orange RampProgressBar [255, 127, 0] above thruster room
			var rbw := minf(dw * 0.92, 84.0)
			var rby := -dh * 0.5 - 14.0
			canvas.draw_rect(Rect2(-rbw * 0.5, rby, rbw, 5.0), Color(0.02, 0.05, 0.09, 0.88), true)
			canvas.draw_rect(Rect2(-rbw * 0.5 + 1.0, rby + 1.0, (rbw - 2.0) * clampf(t_act, 0.0, 1.0), 3.0), Color("#ffef08") if is_bst else Color("#ff7f00"), true)
			canvas.draw_rect(Rect2(-rbw * 0.5, rby, rbw, 5.0), Color(0.75, 0.45, 0.16, 0.9), false, 1.0)

	if hp > 0 and phase != "offline" and is_power and (phase == "charge" or phase == "fire" or fimp > 0.05):
		var p_glow := 0.35 + 0.45 * (0.5 + 0.5 * sin(sim_time * 7.0)) + fimp * 0.3
		canvas.draw_circle(Vector2.ZERO, minf(dw, dh) * 0.44, Color(0.58, 1.0, 0.54, 0.24 * p_glow))

	if hp == 0:
		for i in 3:
			var p := fmod(sim_time * 0.55 + float(i) * 0.33, 1.0)
			var sx := sin(sim_time * 1.6 + float(i) * 2.1) * (dw * 0.16)
			var sy := -p * (dh * 0.45)
			canvas.draw_circle(Vector2(sx, sy), 4.0 + p * 9.0, Color(0.45, 0.50, 0.56, (1.0 - p) * 0.34))

	canvas.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	if _compare_right_sprite.visible:
		canvas.draw_line(Vector2(0.0, -84.0), Vector2(0.0, 84.0), Color(0.43, 0.95, 1.0, 0.48), 1.3)
