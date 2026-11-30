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
	"resonance_beam": "res://assets/shaders/resonance_beam.gdshader",
	"electric_lightning": "res://assets/shaders/electric_lightning.gdshader",
	"ftl_warp": "res://assets/shaders/ftl_warp.gdshader",
	"heat_shimmer": "res://assets/shaders/heat_shimmer.gdshader",
	"railgun_ring": "res://assets/shaders/railgun_ring.gdshader",
	"mine_armed": "res://assets/shaders/mine_armed.gdshader",
	"weapon_muzzle_flash": "res://assets/shaders/weapon_muzzle_flash.gdshader",
	"particle_distort": "res://assets/shaders/particle_distort.gdshader",
	"beam_light_halo": "res://assets/shaders/beam_light_halo.gdshader",
	"heat_absorb": "res://assets/shaders/heat_absorb.gdshader",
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
		"heat_shimmer": 20,
		"ion_beam": 12,
		"resonance_beam": 12,
		"tractor_beam": 12,
		"electric_lightning": 12,
		"railgun_ring": 16,
		"mine_armed": 12,
		"ftl_warp": 8,
		"weapon_muzzle_flash": 12,
		"beam_light_halo": 12,
		"heat_absorb": 12,
		"particle_distort": 12,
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
	# 5. Ship Fires & Thermal Heat / Scorched / Fire Foam Shimmer
	_sync_fires(battle, view, cam, zoom, vp_center)
	_sync_heat_and_statuses(battle, view, cam, zoom, vp_center)
	# 6. Ion / Resonance / Tractor / Manipulator / Mining Beams
	_sync_beams(battle, view, cam, zoom, vp_center)
	# 7. Electric Lightning (Disruptor / EMP), Railgun Rings / Chaingun Tracers, Armed Mines, Muzzle Flashes & FTL Warp
	_sync_projectile_fx(battle, view, cam, zoom, vp_center)
	_sync_weapon_muzzle_flashes(battle, view, cam, zoom, vp_center)
	_sync_ftl_warp(battle, view, cam, zoom, vp_center)
	# 8. Shockwaves (HE / EMP / Nuke / Reactor Meltdown), TwoColor Particle Distort Fireballs & Heat/Prism Refraction
	_sync_heat_absorb_and_prisms(battle, view, cam, zoom, vp_center)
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
	var used_res := 0
	var used_halo := 0
	for beam in battle.ion_beams:
		var bkind := str(beam.get("beam_kind", "ion"))
		var a := _world_to_screen(Vector2(beam.from), cam, zoom, vp_center)
		var b := _world_to_screen(Vector2(beam.to), cam, zoom, vp_center)
		var delta := b - a
		var dist := delta.length()
		if dist < 2.0:
			continue
		var strength := clampf(float(beam.get("strength", 1.0)), 0.4, 3.0)
		var qhalo := _acquire("beam_light_halo", used_halo)
		if qhalo != null:
			var h_thick := maxf(26.0, 42.0 * sqrt(strength))
			qhalo.size = Vector2(dist + 18.0, h_thick)
			qhalo.pivot_offset = Vector2(9.0, h_thick * 0.5)
			qhalo.position = a - qhalo.pivot_offset
			qhalo.rotation = delta.angle()
			var hmat_b: ShaderMaterial = qhalo.material as ShaderMaterial
			if hmat_b != null:
				var bc := Color("#ff6224") if bkind == "resonance" else (Color("#ffd53d") if bkind == "mining" else (Color("#4fc3ff") if bkind == "tractor" else (Color("#4dffb8") if bkind == "manipulator" else Color("#ff2e84"))))
				hmat_b.set_shader_parameter("beam_color", bc)
				hmat_b.set_shader_parameter("intensity", clampf(strength * 0.95, 0.5, 2.4))
			qhalo.visible = true
			used_halo += 1
		if bkind == "resonance":
			var qr := _acquire("resonance_beam", used_res)
			if qr != null:
				var r_thick := maxf(14.0, 22.0 * sqrt(strength))
				qr.size = Vector2(dist, r_thick)
				qr.pivot_offset = Vector2(0.0, r_thick * 0.5)
				qr.position = a - qr.pivot_offset
				qr.rotation = delta.angle()
				var rmat: ShaderMaterial = qr.material as ShaderMaterial
				if rmat != null:
					rmat.set_shader_parameter("intensity", strength)
					rmat.set_shader_parameter("dilation", clampf((strength - 0.5) * 0.65, 0.2, 1.0))
					rmat.set_shader_parameter("fade_alpha", 1.0)
					rmat.set_shader_parameter("hit_mode", 0.0)
				qr.visible = true
				used_res += 1
			var qh := _acquire("resonance_beam", used_res)
			if qh != null:
				var hr := maxf(16.0, 2.2 * zoom * sqrt(strength))
				qh.position = b - Vector2(hr, hr)
				qh.size = Vector2(hr * 2.0, hr * 2.0)
				qh.pivot_offset = Vector2(hr, hr)
				qh.rotation = 0.0
				var hmat: ShaderMaterial = qh.material as ShaderMaterial
				if hmat != null:
					hmat.set_shader_parameter("intensity", strength)
					hmat.set_shader_parameter("fade_alpha", 0.95)
					hmat.set_shader_parameter("hit_mode", 1.0)
				qh.visible = true
				used_res += 1
			continue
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
				if bkind == "mining":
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
	_hide_unused("resonance_beam", used_res)
	_hide_unused("beam_light_halo", used_halo)


func _sync_heat_and_statuses(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used := 0
	for ship in [battle.player, battle.enemy]:
		for uid_key in ship.get("parts", {}):
			var part: Dictionary = ship.parts[uid_key]
			if float(part.hp) <= 0.0:
				continue
			var foam := float(part.get("fire_foam", 0.0))
			var scorch := float(part.get("scorched", 0.0))
			var heat_v := float(part.get("heat", 0.0)) / 100.0
			var oc_hot := 0.55 if bool(part.get("overclocked", false)) else 0.0
			var mode := -1.0
			var inten := 0.0
			if foam > 0.08:
				mode = 2.0
				inten = clampf(foam, 0.25, 1.2)
			elif maxf(heat_v, oc_hot) > 0.22:
				mode = 0.0
				inten = clampf(maxf(heat_v, oc_hot), 0.25, 1.35)
			elif scorch > 0.08:
				mode = 1.0
				inten = clampf(scorch, 0.25, 1.1)
			if mode < 0.0:
				continue
			var q := _acquire("heat_shimmer", used)
			if q == null:
				break
			var pworld := Vector2(ship.position) + (Vector2(part.cell) + Vector2(part.size) * 0.5 - Vector2(ship.center_of_mass)).rotated(float(ship.heading))
			var scr := _world_to_screen(pworld, cam, zoom, vp_center)
			var rad := maxf(10.0, maxf(float(part.size.x), float(part.size.y)) * zoom * 0.85)
			q.position = scr - Vector2(rad, rad)
			q.size = Vector2(rad * 2.0, rad * 2.0)
			q.pivot_offset = Vector2(rad, rad)
			q.rotation = 0.0
			var mat: ShaderMaterial = q.material as ShaderMaterial
			if mat != null:
				mat.set_shader_parameter("status_mode", mode)
				mat.set_shader_parameter("intensity", inten)
				mat.set_shader_parameter("seed_offset", fmod(float(int(uid_key)) * 0.43, 12.0))
			q.visible = true
			used += 1
	_hide_unused("heat_shimmer", used)


func _sync_projectile_fx(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used_elec := 0
	var used_ring := 0
	var used_mine := 0
	var now := float(battle.elapsed)
	for bi in battle.projectiles.size():
		var bolt: Dictionary = battle.projectiles[bi]
		var bkind := str(bolt.get("kind", ""))
		var pos := _world_to_screen(Vector2(bolt.pos), cam, zoom, vp_center)
		var vel := Vector2(bolt.get("velocity", Vector2.RIGHT))
		var ang := vel.angle() if vel.length_squared() > 0.01 else 0.0
		if bool(bolt.get("is_mine", false)) or bkind == "mine":
			var qm := _acquire("mine_armed", used_mine)
			if qm != null:
				var armed := bool(bolt.get("mine_armed", false))
				var mr := maxf(14.0, (3.2 if armed else 1.8) * zoom)
				qm.position = pos - Vector2(mr, mr)
				qm.size = Vector2(mr * 2.0, mr * 2.0)
				qm.pivot_offset = Vector2(mr, mr)
				qm.rotation = 0.0
				var mmat: ShaderMaterial = qm.material as ShaderMaterial
				if mmat != null:
					mmat.set_shader_parameter("armed_state", 1.0 if armed else 0.45)
					mmat.set_shader_parameter("ring_color", Color("#ff3b28") if armed else Color("#ffaa38"))
				qm.visible = true
				used_mine += 1
		elif bkind == "disruptor" or bkind == "missile_emp":
			var qe := _acquire("electric_lightning", used_elec)
			if qe != null:
				var elen := maxf(24.0, (4.2 if bkind == "missile_emp" else 3.0) * zoom)
				var ewid := maxf(14.0, 1.5 * zoom)
				qe.size = Vector2(elen, ewid)
				qe.pivot_offset = Vector2(elen * 0.5, ewid * 0.5)
				qe.position = pos - qe.pivot_offset
				qe.rotation = ang
				var emat: ShaderMaterial = qe.material as ShaderMaterial
				if emat != null:
					emat.set_shader_parameter("outer_color", Color("#62d8ff") if bkind == "missile_emp" else Color("#d8ff24"))
					emat.set_shader_parameter("bloom_color", Color("#4c8dff") if bkind == "missile_emp" else Color("#5ce8ff"))
					emat.set_shader_parameter("intensity", 1.25)
					emat.set_shader_parameter("seed_offset", float(bi) * 1.37)
				qe.visible = true
				used_elec += 1
		elif bkind == "railgun" or bkind == "chaingun":
			var qr := _acquire("railgun_ring", used_ring)
			if qr != null:
				var is_cg := bkind == "chaingun"
				var rlen := maxf(18.0, (3.8 if is_cg else 2.8) * zoom)
				var rwid := maxf(12.0, (0.95 if is_cg else 2.8) * zoom)
				qr.size = Vector2(rlen, rwid)
				qr.pivot_offset = Vector2(rlen * 0.5, rwid * 0.5)
				qr.position = pos - qr.pivot_offset
				qr.rotation = ang
				var rmat: ShaderMaterial = qr.material as ShaderMaterial
				if rmat != null:
					rmat.set_shader_parameter("mode", 1.0 if is_cg else 0.0)
					rmat.set_shader_parameter("progress", fposmod(now * (4.2 if is_cg else 2.8) + float(bi) * 0.31, 1.0))
					rmat.set_shader_parameter("color1", Color("#ff8828") if is_cg else Color("#62e8ff"))
					rmat.set_shader_parameter("color2", Color("#fff6c4") if is_cg else Color("#eefcff"))
					rmat.set_shader_parameter("intensity", 1.2)
				qr.visible = true
				used_ring += 1
	# Also trigger electric_lightning arcs on recent EMP blasts
	for ev in battle.events:
		if str(ev.get("kind", "")) == "blast" and str(ev.get("blast_kind", "")) == "emp" and ev.has("pos"):
			var age := now - float(ev.get("time", 0.0))
			if age >= 0.0 and age <= 0.65:
				var qe2 := _acquire("electric_lightning", used_elec)
				if qe2 != null:
					var pos2 := _world_to_screen(Vector2(ev.pos), cam, zoom, vp_center)
					var span := maxf(36.0, float(ev.get("radius", 6.0)) * zoom * 1.6)
					qe2.size = Vector2(span, span * 0.55)
					qe2.pivot_offset = qe2.size * 0.5
					qe2.position = pos2 - qe2.pivot_offset
					qe2.rotation = age * 4.5
					var emat2: ShaderMaterial = qe2.material as ShaderMaterial
					if emat2 != null:
						emat2.set_shader_parameter("outer_color", Color("#72c8ff"))
						emat2.set_shader_parameter("bloom_color", Color("#b580ff"))
						emat2.set_shader_parameter("intensity", 1.35 * (1.0 - age / 0.65))
					qe2.visible = true
					used_elec += 1
	_hide_unused("electric_lightning", used_elec)
	_hide_unused("railgun_ring", used_ring)
	_hide_unused("mine_armed", used_mine)


func _sync_weapon_muzzle_flashes(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used := 0
	var cur_tick := int(battle.get("_tick"))
	for ship in [battle.player, battle.enemy]:
		for part in ship.get("parts", {}).values():
			if float(part.get("hp", 0.0)) <= 0.0:
				continue
			var ago := cur_tick - int(part.get("last_shot_tick", -999))
			if ago < 0 or ago > 10:
				continue
			var pid := str(part.get("id", ""))
			var rig := WeaponRigs.get_rig(pid)
			if rig.is_empty():
				continue
			var q := _acquire("weapon_muzzle_flash", used)
			if q == null:
				break
			var prog := clampf(float(ago) / 10.0, 0.0, 1.0)
			var rot_q: int = posmod(int(part.get("rotation", 0)), 4)
			var local_t := float(part.get("turret_angle_local", float(rot_q - 1) * PI * 0.5))
			var world_aim := float(ship.heading) + local_t
			var fwd := Vector2.from_angle(world_aim)
			var mount_grid: Vector2 = part.get("mount_local", Vector2(part.cell) + Vector2(part.size) * 0.5)
			var pivot_w := Vector2(ship.position) + (mount_grid - Vector2(ship.center_of_mass)).rotated(float(ship.heading))
			var shot_idx := maxi(0, int(part.get("shot_seq", 1)) - 1)
			var m_off := WeaponRigs.muzzle_local_offset(pid, shot_idx)
			var muzzle_w := WeaponRigs.muzzle_world_from_pivot(pivot_w, fwd, m_off, 1.0, 0.0)
			var scr := _world_to_screen(muzzle_w, cam, zoom, vp_center)
			var m_sz: Vector2 = rig.get("muzzle_size", Vector2(1.8, 1.2))
			var f_len := maxf(18.0, m_sz.x * 1.45 * zoom)
			var f_wid := maxf(12.0, m_sz.y * 1.35 * zoom)
			q.size = Vector2(f_len, f_wid)
			q.pivot_offset = Vector2(0.0, f_wid * 0.5)
			q.position = scr - q.pivot_offset
			q.rotation = world_aim
			var mat: ShaderMaterial = q.material as ShaderMaterial
			if mat != null:
				mat.set_shader_parameter("flash_color", Color(str(rig.get("glow", "#ff9248"))))
				mat.set_shader_parameter("flash_progress", prog)
				mat.set_shader_parameter("intensity", 1.35)
			q.visible = true
			used += 1
	_hide_unused("weapon_muzzle_flash", used)


func _sync_ftl_warp(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used := 0
	var now := float(battle.elapsed)
	# 1) Active FTL Warp jump light-speed distortion bursts
	for ev in battle.events:
		if str(ev.get("kind", "")) != "ftl_warp" or not ev.has("pos"):
			continue
		var age := now - float(ev.get("time", 0.0))
		var dur := 1.35
		if age < 0.0 or age > dur:
			continue
		var q := _acquire("ftl_warp", used)
		if q == null:
			break
		var t := clampf(age / dur, 0.0, 1.0)
		var pos := _world_to_screen(Vector2(ev.pos), cam, zoom, vp_center)
		var r_px := maxf(32.0, float(ev.get("radius", 9.0)) * zoom * (0.65 + 1.05 * t))
		q.size = Vector2(r_px * 2.4, r_px * 1.6)
		q.pivot_offset = q.size * 0.5
		q.position = pos - q.pivot_offset
		var jdir := Vector2(ev.get("jump_dir", Vector2.RIGHT))
		q.rotation = jdir.angle() if jdir.length_squared() > 0.01 else 0.0
		var mat: ShaderMaterial = q.material as ShaderMaterial
		if mat != null:
			mat.set_shader_parameter("mode", 0.0)
			mat.set_shader_parameter("progress", t)
			mat.set_shader_parameter("intensity", 1.35 * (1.0 - t * 0.45))
		q.visible = true
		used += 1
	# 2) Live Hyperdrive Beacon harmonic polar rings on operational beacons
	for ship in [battle.player, battle.enemy]:
		for uid in ship.get("ids", {}).get("cosmoteer.hyperdrive_beacon", []):
			var bp: Dictionary = ship.parts[uid]
			if float(bp.get("hp", 0.0)) <= 0.0 or bool(bp.get("severed", false)):
				continue
			var qb := _acquire("ftl_warp", used)
			if qb == null:
				break
			var bworld := Vector2(ship.position) + (Vector2(bp.cell) + Vector2(bp.size) * 0.5 - Vector2(ship.center_of_mass)).rotated(float(ship.heading))
			var scr := _world_to_screen(bworld, cam, zoom, vp_center)
			var rad := maxf(24.0, 5.5 * zoom)
			qb.position = scr - Vector2(rad, rad)
			qb.size = Vector2(rad * 2.0, rad * 2.0)
			qb.pivot_offset = Vector2(rad, rad)
			qb.rotation = 0.0
			var bmat: ShaderMaterial = qb.material as ShaderMaterial
			if bmat != null:
				bmat.set_shader_parameter("mode", 1.0)
				bmat.set_shader_parameter("intensity", 0.85)
			qb.visible = true
			used += 1
	_hide_unused("ftl_warp", used)


func _sync_heat_absorb_and_prisms(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used := 0
	for ship in [battle.player, battle.enemy]:
		for uid_key in ship.get("parts", {}):
			var part: Dictionary = ship.parts[uid_key]
			if float(part.get("hp", 0.0)) <= 0.0 or bool(part.get("severed", false)):
				continue
			var pid := str(part.get("id", ""))
			var is_prism := pid == "cosmoteer.ion_beam_prism"
			var is_thermal := pid.contains("heat_exchanger") or pid.contains("radiator") or float(part.get("heat", 0.0)) >= 45.0 or bool(part.get("overclocked", false))
			if not is_prism and not is_thermal:
				continue
			var q := _acquire("heat_absorb", used)
			if q == null:
				break
			var local_c := Vector2(part.cell) + Vector2(part.size) * 0.5 - Vector2(ship.center_of_mass)
			var scr := _world_to_screen(Vector2(ship.position) + local_c.rotated(float(ship.heading)), cam, zoom, vp_center)
			var rad := maxf(18.0, maxf(float(part.size.x), float(part.size.y)) * zoom * 0.9)
			q.size = Vector2(rad * 2.0, rad * 2.0)
			q.pivot_offset = Vector2(rad, rad)
			q.position = scr - q.pivot_offset
			q.rotation = float(ship.heading)
			var mat: ShaderMaterial = q.material as ShaderMaterial
			if mat != null:
				if is_prism:
					mat.set_shader_parameter("mode", 1.0)
					mat.set_shader_parameter("absorb_color", Color("#ff4c74"))
					mat.set_shader_parameter("core_color", Color("#ffe8f0"))
					mat.set_shader_parameter("intensity", 1.15)
				else:
					mat.set_shader_parameter("mode", 0.0)
					mat.set_shader_parameter("absorb_color", Color("#5ce8ff") if pid.contains("heat_exchanger") else Color("#ff8838"))
					mat.set_shader_parameter("core_color", Color("#fff2cc"))
					mat.set_shader_parameter("intensity", 0.85)
			q.visible = true
			used += 1
	_hide_unused("heat_absorb", used)


func _sync_shockwaves(battle: Variant, _view: Control, cam: Vector2, zoom: float, vp_center: Vector2) -> void:
	var used := 0
	var used_distort := 0
	var now := float(battle.elapsed)
	for ev in battle.events:
		if str(ev.get("kind", "")) != "blast" or not ev.has("pos"):
			continue
		var age := now - float(ev.get("time", 0.0))
		var bk := str(ev.get("blast_kind", "he"))
		var dur := 1.15 if bk in ["nuke", "meltdown"] else 0.72
		if age < 0.0 or age > dur:
			continue
		var t := clampf(age / dur, 0.0, 1.0)
		var pos := _world_to_screen(Vector2(ev.pos), cam, zoom, vp_center)
		var r_px := maxf(24.0, float(ev.get("radius", 5.0)) * zoom * (0.45 + 1.15 * t))
		var qd := _acquire("particle_distort", used_distort)
		if qd != null:
			var dr := r_px * 0.92
			qd.position = pos - Vector2(dr, dr)
			qd.size = Vector2(dr * 2.0, dr * 2.0)
			qd.pivot_offset = Vector2(dr, dr)
			qd.rotation = 0.0
			var dmat: ShaderMaterial = qd.material as ShaderMaterial
			if dmat != null:
				var c1 := Color("#7848ff") if bk == "emp" else (Color("#ff4412") if bk in ["he", "nuke"] else Color("#34e8c0"))
				var c2 := Color("#d8f4ff") if bk == "emp" else Color("#fff6c4")
				dmat.set_shader_parameter("color1", c1)
				dmat.set_shader_parameter("color2", c2)
				dmat.set_shader_parameter("progress", t)
				dmat.set_shader_parameter("intensity", 1.35)
			qd.visible = true
			used_distort += 1
		var q := _acquire("shockwave", used)
		if q == null:
			continue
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
	_hide_unused("particle_distort", used_distort)
