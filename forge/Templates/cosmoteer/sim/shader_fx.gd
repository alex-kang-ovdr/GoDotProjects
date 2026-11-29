extends Control

## Pooled GPU Shader FX overlay driving 8 restored Cosmoteer .gdshader effects
## inside FlightView (WebGL2 / GL Compatibility & Desktop safe, zero per-frame allocations).

const AssetLoader := preload("res://sim/asset_loader.gd")
const CombatSystems := preload("res://sim/combat_systems.gd")
const WeaponRigs := preload("res://sim/weapon_rigs.gd")

const SHADER_PATHS := {
	"shield_arc": "res://assets/shaders/shield_arc.gdshader",
	"ion_beam": "res://assets/shaders/ion_beam.gdshader",
	"thruster_plume": "res://assets/shaders/thruster_plume.gdshader",
	"shockwave": "res://assets/shaders/shockwave.gdshader",
	"fire_effect": "res://assets/shaders/fire_effect.gdshader",
	"tractor_beam": "res://assets/shaders/tractor_beam.gdshader",
	"planet_halo": "res://assets/shaders/planet_halo.gdshader",
	"nebula_shroud": "res://assets/shaders/nebula_shroud.gdshader",
}

var shaders: Dictionary = {}
var nebula_rect: ColorRect
var planet_rect: ColorRect
var _pools: Dictionary = {}
var active_counts: Dictionary = {}
var _plume_mask_tex: Texture2D = null
var _plume_noise_tex: Texture2D = null


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	clip_contents = true
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_load_shaders()
	_build_layers()


func _load_shaders() -> void:
	for key in SHADER_PATHS:
		var path: String = SHADER_PATHS[key]
		if ResourceLoader.exists(path):
			var sh: Shader = load(path) as Shader
			if sh != null:
				shaders[key] = sh


func _make_quad(shader_key: String) -> ColorRect:
	var rect := ColorRect.new()
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rect.color = Color.WHITE
	rect.visible = false
	var sh: Shader = shaders.get(shader_key, null)
	if sh != null:
		var mat := ShaderMaterial.new()
		mat.shader = sh
		rect.material = mat
	add_child(rect)
	return rect


func _standalone_sprite_tex(key: String) -> Texture2D:
	var spr: Texture2D = AssetLoader.get_sprite(key)
	if spr == null:
		return null
	var img := spr.get_image()
	if img == null or img.is_empty():
		return null
	return ImageTexture.create_from_image(img)


func _build_layers() -> void:
	_plume_mask_tex = _standalone_sprite_tex("thruster_plume_mask")
	_plume_noise_tex = _standalone_sprite_tex("thruster_noise")
	nebula_rect = _make_quad("nebula_shroud")
	nebula_rect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	planet_rect = _make_quad("planet_halo")
	var caps := {
		"thruster_plume": 24,
		"shield_arc": 12,
		"fire_effect": 20,
		"ion_beam": 12,
		"tractor_beam": 12,
		"shockwave": 10,
	}
	for k in caps:
		var arr: Array[ColorRect] = []
		for _i in int(caps[k]):
			var q := _make_quad(k)
			if k == "thruster_plume" and _plume_mask_tex != null and _plume_noise_tex != null:
				var pmat: ShaderMaterial = q.material as ShaderMaterial
				if pmat != null:
					pmat.set_shader_parameter("plume_tex", _plume_mask_tex)
					pmat.set_shader_parameter("noise_tex", _plume_noise_tex)
					pmat.set_shader_parameter("use_plume_tex", 1.0)
			arr.append(q)
		_pools[k] = arr


func _acquire(pool_key: String, idx: int) -> ColorRect:
	var arr: Array = _pools.get(pool_key, [])
	if idx < 0 or idx >= arr.size():
		return null
	return arr[idx] as ColorRect


func _hide_unused(pool_key: String, used: int) -> void:
	var arr: Array = _pools.get(pool_key, [])
	for i in range(used, arr.size()):
		var r: ColorRect = arr[i]
		if r.visible:
			r.visible = false
	active_counts[pool_key] = used


func sync(view: Control) -> void:
	if view == null or view.size.x < 2.0 or view.size.y < 2.0:
		visible = false
		return
	var battle: Variant = view.battle
	if battle == null or battle.player.is_empty() or battle.enemy.is_empty():
		visible = false
		return
	visible = true
	var cam: Vector2 = view._camera_center
	var zoom: float = float(view._zoom)
	var vp_center: Vector2 = view.size * 0.5

	# 1. Nebula clouds + Voronoi Ion Storm arcs
	_sync_nebula_shroud(battle, view)
	# 2. 3D Hemisphere-Lit Planet Halo
	_sync_planet_halo(battle, view, cam, zoom)
	# 3. Thruster Exhaust Plumes
	_sync_thruster_plumes(battle, view, cam, zoom, vp_center)
	# 4. Arc Energy Shields
	_sync_shields(battle, view, cam, zoom, vp_center)
	# 5. Ship Fires
	_sync_fires(battle, view, cam, zoom, vp_center)
	# 6. Ion / Resonance / Tractor / Manipulator / Mining Beams
	_sync_beams(battle, view, cam, zoom, vp_center)
	# 7. Shockwaves (HE / EMP / Nuke / Reactor Meltdown)
	_sync_shockwaves(battle, view, cam, zoom, vp_center)


func _world_to_screen(pt: Vector2, cam: Vector2, zoom: float, vp_center: Vector2) -> Vector2:
	return vp_center + (pt - cam) * zoom


func _sync_nebula_shroud(battle: Variant, view: Control) -> void:
	var mat: ShaderMaterial = nebula_rect.material as ShaderMaterial
	if mat == null:
		nebula_rect.visible = false
		return
	var env_info := CombatSystems.nebula_environment(battle.mission if battle.mission is Dictionary else {})
	var has_neb := not str(env_info.id).is_empty()
	if not has_neb:
		nebula_rect.visible = false
		active_counts["nebula_shroud"] = 0
		return
	nebula_rect.visible = true
	active_counts["nebula_shroud"] = 1
	var aspect := view.size.x / maxf(1.0, view.size.y)
	mat.set_shader_parameter("viewport_aspect", aspect)
	mat.set_shader_parameter("nebula_strength", 0.85)
	mat.set_shader_parameter("ion_storm_active", 1.0 if bool(env_info.lightning) else 0.0)
	mat.set_shader_parameter("nebula_color", Color(str(env_info.color)))
	mat.set_shader_parameter("sonar_illumination", 0.0)


func _sync_planet_halo(battle: Variant, view: Control, cam: Vector2, zoom: float) -> void:
	var mat: ShaderMaterial = planet_rect.material as ShaderMaterial
	var pid := str(battle.mission.get("planet", "")) if battle.mission is Dictionary else ""
	if mat == null or pid.is_empty():
		planet_rect.visible = false
		active_counts["planet_halo"] = 0
		return
	var halo_col := Color("#88d0ff")
	match pid:
		"planet_lava": halo_col = Color("#ff8a3d")
		"planet_sun": halo_col = Color("#ffe57a")
		"planet_alien": halo_col = Color("#7bffb8")
		"planet_gas_ringed": halo_col = Color("#c89eff")
		"planet_gas": halo_col = Color("#ffd599")
		"planet_water": halo_col = Color("#6be0ff")
		"planet_rocky", "planet_sand": halo_col = Color("#d4bc9c")
	var p_pos := Vector2(view.size.x * 0.78, view.size.y * 0.24) - cam * zoom * 0.04
	var p_rad := clampf(minf(view.size.x, view.size.y) * 0.13, 36.0, 96.0) * 1.45
	planet_rect.position = p_pos - Vector2(p_rad, p_rad)
	planet_rect.size = Vector2(p_rad * 2.0, p_rad * 2.0)
	mat.set_shader_parameter("halo_color", halo_col)
	planet_rect.visible = true
	active_counts["planet_halo"] = 1


func _sync_thruster_plumes(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used := 0
	for ship in [battle.player, battle.enemy]:
		if not ship.get("command", false):
			continue
		for uid in ship.get("engines", []):
			var eng: Dictionary = ship.parts[uid]
			if float(eng.hp) <= 0.0 or bool(eng.get("severed", false)):
				continue
			var oc := bool(eng.get("overclocked", false))
			var boosted := bool(eng.get("boost_active", false))
			var er_buff := float(eng.get("er_buff_mult", 1.0)) > 1.01
			var trig := WeaponRigs.get_thruster_rig(str(eng.get("id", "")))
			var lip_off := float(trig.get("lip_offset", 0.0))
			var p_sz: Vector2 = trig.get("boost_plume_size" if (boosted or oc) else "plume_size", Vector2(3.5, 1.4))
			var hot_col := Color(str(trig.get("hot", "#ff911c")))
			var cold_col := Color(str(trig.get("boost_cold" if (boosted or oc) else "cold", "#f71d00")))
			var ctr_col := Color(str(trig.get("boost_center" if (boosted or oc) else "center", "#f7ffa0")))
			if oc and not boosted:
				hot_col = Color("#ffb340")
			for n in eng.get("nozzles", []):
				var act := float(n.get("activation", 0.0))
				if act <= 0.04:
					continue
				var q := _acquire("thruster_plume", used)
				if q == null:
					break
				var exhaust_dir := (-Vector2(n.direction_local)).rotated(float(ship.heading)).normalized()
				var world_nozzle := Vector2(ship.position) + (Vector2(n.location_local) - Vector2(ship.center_of_mass)).rotated(float(ship.heading)) + exhaust_dir * lip_off
				var scr := _world_to_screen(world_nozzle, cam, zoom, vp_center)
				var p_len := maxf(14.0, p_sz.x * (0.42 + 0.58 * act) * zoom * (1.12 if er_buff else 1.0))
				var p_wid := maxf(8.0, p_sz.y * (0.72 + 0.28 * act) * zoom)
				q.size = Vector2(p_len, p_wid)
				q.pivot_offset = Vector2(0.0, p_wid * 0.5)
				q.position = scr - q.pivot_offset
				q.rotation = exhaust_dir.angle()
				var mat: ShaderMaterial = q.material as ShaderMaterial
				if mat != null:
					mat.set_shader_parameter("activation", act)
					mat.set_shader_parameter("buff_amount", 1.0 if oc else (0.75 if boosted else (0.45 if er_buff else 0.0)))
					mat.set_shader_parameter("hot_color", hot_col)
					mat.set_shader_parameter("cold_color", cold_col)
					mat.set_shader_parameter("center_color", ctr_col)
				q.visible = true
				used += 1
	_hide_unused("thruster_plume", used)


func _sync_shields(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used := 0
	for pair in [[battle.player, Color("#5ce1ff"), Color("#d6f9ff")], [battle.enemy, Color("#ff8a6b"), Color("#ffe0cc")]]:
		var ship: Dictionary = pair[0]
		var c1: Color = pair[1]
		var c2: Color = pair[2]
		var oc := bool(ship.get("overclock", false))
		for sid in CombatSystems.SHIELD_IDS:
			for uid in ship.get("ids", {}).get(sid, []):
				var part: Dictionary = ship.parts[uid]
				if float(part.hp) <= 0.0 or not bool(part.get("shield_active", false)):
					continue
				var q := _acquire("shield_arc", used)
				if q == null:
					break
				var center := _world_to_screen(CombatSystems.shield_world_center(ship, part), cam, zoom, vp_center)
				var r_px := maxf(16.0, float(part.shield_radius) * zoom * 1.06)
				q.position = center - Vector2(r_px, r_px)
				q.size = Vector2(r_px * 2.0, r_px * 2.0)
				q.rotation = 0.0
				var mat: ShaderMaterial = q.material as ShaderMaterial
				if mat != null:
					var pwr := clampf(float(part.shield_hp) / maxf(1.0, float(part.shield_max_hp)), 0.0, 1.0)
					mat.set_shader_parameter("full_power_color1", c1)
					mat.set_shader_parameter("full_power_color2", c2)
					mat.set_shader_parameter("power_level", pwr)
					mat.set_shader_parameter("facing_angle", CombatSystems.shield_world_facing(ship, part))
					mat.set_shader_parameter("half_arc_rad", float(part.shield_arc_rad) * 0.5)
					mat.set_shader_parameter("hit_flash", clampf(float(part.get("shield_flash", 0.0)), 0.0, 1.0))
					mat.set_shader_parameter("overclocked", 1.0 if oc else 0.0)
					mat.set_shader_parameter("disrupted", clampf(float(part.get("shield_disrupted", 0.0)) / 3.0, 0.0, 1.0))
				q.visible = true
				used += 1
	_hide_unused("shield_arc", used)


func _sync_fires(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used := 0
	for ship in [battle.player, battle.enemy]:
		for uid_key in ship.get("parts", {}):
			var part: Dictionary = ship.parts[uid_key]
			var f := float(part.get("fire", 0.0))
			if float(part.hp) <= 0.0 or f <= 0.05:
				continue
			var q := _acquire("fire_effect", used)
			if q == null:
				break
			var pworld := Vector2(ship.position) + (Vector2(part.cell) + Vector2(part.size) * 0.5 - Vector2(ship.center_of_mass)).rotated(float(ship.heading))
			var scr := _world_to_screen(pworld, cam, zoom, vp_center)
			var rad := maxf(12.0, maxf(float(part.size.x), float(part.size.y)) * zoom * (0.85 + 0.45 * f))
			q.position = scr - Vector2(rad, rad)
			q.size = Vector2(rad * 2.0, rad * 2.0)
			q.rotation = 0.0
			var mat: ShaderMaterial = q.material as ShaderMaterial
			if mat != null:
				mat.set_shader_parameter("fire_size", clampf(f, 0.15, 1.0))
				mat.set_shader_parameter("seed_offset", fmod(float(int(uid_key)) * 0.37, 10.0))
			q.visible = true
			used += 1
	_hide_unused("fire_effect", used)


func _sync_beams(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used_ion := 0
	var used_trac := 0
	for beam in battle.ion_beams:
		var bkind := str(beam.get("beam_kind", "ion"))
		var a := _world_to_screen(Vector2(beam.from), cam, zoom, vp_center)
		var b := _world_to_screen(Vector2(beam.to), cam, zoom, vp_center)
		var delta := b - a
		var dist := delta.length()
		if dist < 2.0:
			continue
		var strength := clampf(float(beam.get("strength", 1.0)), 0.4, 3.0)
		var is_tractor := bkind in ["tractor", "manipulator"]
		var q := _acquire("tractor_beam" if is_tractor else "ion_beam", used_trac if is_tractor else used_ion)
		if q == null:
			continue
		var thick := maxf(12.0, (14.0 if is_tractor else 18.0) * sqrt(strength))
		q.size = Vector2(dist, thick)
		q.pivot_offset = Vector2(0.0, thick * 0.5)
		q.position = a - q.pivot_offset
		q.rotation = delta.angle()
		var mat: ShaderMaterial = q.material as ShaderMaterial
		if mat != null:
			mat.set_shader_parameter("beam_length", maxf(10.0, dist / maxf(1.0, zoom)))
			if is_tractor:
				if bkind == "manipulator":
					mat.set_shader_parameter("color1", Color("#4dffb8"))
					mat.set_shader_parameter("color2", Color("#d6fff0"))
					mat.set_shader_parameter("pull_direction", 1.0)
				else:
					mat.set_shader_parameter("color1", Color("#4fc3ff"))
					mat.set_shader_parameter("color2", Color("#e3f7ff"))
					mat.set_shader_parameter("pull_direction", -1.0)
			else:
				mat.set_shader_parameter("intensity", strength)
				if bkind == "resonance":
					mat.set_shader_parameter("base_color", Color("#ff7c24"))
					mat.set_shader_parameter("highlight_color", Color("#fff5c0"))
				elif bkind == "mining":
					mat.set_shader_parameter("base_color", Color("#ffd53d"))
					mat.set_shader_parameter("highlight_color", Color("#fffbe0"))
				else:
					mat.set_shader_parameter("base_color", Color("#ff2e84"))
					mat.set_shader_parameter("highlight_color", Color("#ffe3f5"))
		q.visible = true
		if is_tractor:
			used_trac += 1
		else:
			used_ion += 1
	_hide_unused("ion_beam", used_ion)
	_hide_unused("tractor_beam", used_trac)


func _sync_shockwaves(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used := 0
	var now := float(battle.elapsed)
	for ev in battle.events:
		if str(ev.get("kind", "")) != "blast" or not ev.has("pos"):
			continue
		var age := now - float(ev.get("time", 0.0))
		var bk := str(ev.get("blast_kind", "he"))
		var dur := 1.15 if bk in ["nuke", "meltdown"] else 0.72
		if age < 0.0 or age > dur:
			continue
		var q := _acquire("shockwave", used)
		if q == null:
			break
		var t := clampf(age / dur, 0.0, 1.0)
		var pos := _world_to_screen(Vector2(ev.pos), cam, zoom, vp_center)
		var r_px := maxf(24.0, float(ev.get("radius", 5.0)) * zoom * (0.45 + 1.15 * t))
		q.position = pos - Vector2(r_px, r_px)
		q.size = Vector2(r_px * 2.0, r_px * 2.0)
		q.rotation = 0.0
		var mat: ShaderMaterial = q.material as ShaderMaterial
		if mat != null:
			var mode_idx := 0
			var col := Color("#ffd166")
			if bk == "emp":
				mode_idx = 1
				col = Color("#b580ff")
			elif bk == "nuke":
				mode_idx = 2
				col = Color("#ffae42")
			elif bk == "meltdown":
				mode_idx = 3
				col = Color("#6bffcc")
			mat.set_shader_parameter("blast_mode", mode_idx)
			mat.set_shader_parameter("ring_color", col)
			mat.set_shader_parameter("progress", t)
		q.visible = true
		used += 1
	_hide_unused("shockwave", used)
