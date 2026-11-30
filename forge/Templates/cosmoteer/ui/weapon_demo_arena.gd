extends Control

## Live interactive Weapon Firing Demo Arena with restored Cosmoteer sprites & GPU shaders.
## Supports projectile weapons, penetrating railguns, chaingun spin-up, homing HE/EMP/Nuke missiles,
## proximity mines, continuous ion/resonance/mining beams, tractor pull, and PD/Flak interception.

const AssetLoader := preload("res://sim/asset_loader.gd")
const CombatSystems := preload("res://sim/combat_systems.gd")
const WeaponRigs := preload("res://sim/weapon_rigs.gd")
const SPACE := Color("#07111c")
const GRID := Color("#163042")
const AXIS := Color("#23475e")
const MINT := Color("#70edc6")
const GOLD := Color("#ffd166")
const RED := Color("#ff7b72")
const CYAN := Color("#5ce1ff")
const TEXT := Color("#c9dde6")

var weapon_id := CombatSystems.LASER_SMALL
var weapon_name := "소형 레이저"
var demo_kind := "laser" # laser, heavy_laser, cannon, cannon_large, cannon_deck, missile, missile_emp, missile_nuke, mine, disruptor, ion, resonance, railgun, flak, chaingun, pd, tractor, mining
var params: Dictionary = {}
var playing := true
var target_shield_enabled := true
var target_moving := false
var overclock_enabled := false
var weapon_heat := 0.0
var tractor_mode := "pull"
var sfx = null

var elapsed := 0.0
var fire_timer := 0.0
var recoil_offset := 0.0
var chaingun_spin := 0.0
var muzzle_flash := 0.0
var target_hp := 12000.0
var target_max_hp := 12000.0
var target_shield_hp := 6000.0
var target_shield_max := 6000.0
var target_shield_flash := 0.0
var target_shield_reboot := 0.0
var target_fire := 0.0
var target_y_offset := 0.0
var target_pull_offset := 0.0
var turret_angle := 0.0
var out_of_range := false

var shots_fired := 0
var hits_landed := 0
var penetrations := 0
var intercepts := 0
var total_damage_dealt := 0.0
var damage_window: Array[Dictionary] = []

var projectiles: Array[Dictionary] = []
var rail_rings: Array[Dictionary] = []
var casings: Array[Dictionary] = []
var incoming_missiles: Array[Dictionary] = []
var incoming_timer := 0.0
var bursts: Array[Dictionary] = []
var floaters: Array[Dictionary] = []
var beam_active := false
var beam_hit_pos := Vector2.ZERO
var beam_hit_kind := "miss"
var pd_beams: Array[Dictionary] = []
var last_muzzle_pos := Vector2.ZERO
var last_muzzle_angle := 0.0
var barrel_shot_age := PackedFloat32Array([99.0, 99.0])
var single_shot_age := 99.0
var shell_open_t := 0.0
var rail_slide_t := 1.0
var _mat_add: CanvasItemMaterial = null

# GPU restored shader overlays
var _shield_rect: ColorRect = null
var _beam_rect: ColorRect = null
var _tractor_rect: ColorRect = null
var _fire_rect: ColorRect = null
var _shock_rect: ColorRect = null
var _muzzle_flash_rect: ColorRect = null
var _beam_halo_rect: ColorRect = null
var _particle_distort_rect: ColorRect = null


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	clip_contents = true
	custom_minimum_size = Vector2(360, 240)
	_mat_add = CanvasItemMaterial.new()
	_mat_add.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
	_setup_shaders()


func _setup_shaders() -> void:
	_shield_rect = _make_shader_rect("res://assets/shaders/shield_arc.gdshader")
	_beam_rect = _make_shader_rect("res://assets/shaders/ion_beam.gdshader")
	_tractor_rect = _make_shader_rect("res://assets/shaders/tractor_beam.gdshader")
	_fire_rect = _make_shader_rect("res://assets/shaders/fire_effect.gdshader")
	_shock_rect = _make_shader_rect("res://assets/shaders/shockwave.gdshader")
	_muzzle_flash_rect = _make_shader_rect("res://assets/shaders/weapon_muzzle_flash.gdshader")
	_beam_halo_rect = _make_shader_rect("res://assets/shaders/beam_light_halo.gdshader")
	_particle_distort_rect = _make_shader_rect("res://assets/shaders/particle_distort.gdshader")


func _make_shader_rect(path: String) -> ColorRect:
	var r := ColorRect.new()
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	r.color = Color.WHITE
	r.visible = false
	if ResourceLoader.exists(path):
		var sh: Shader = load(path) as Shader
		if sh != null:
			var mat := ShaderMaterial.new()
			mat.shader = sh
			r.material = mat
	add_child(r)
	return r


func configure(entry: Dictionary, tuned: Dictionary) -> void:
	weapon_id = str(entry.get("id", CombatSystems.LASER_SMALL))
	weapon_name = str(entry.get("name", weapon_id))
	demo_kind = str(entry.get("demo_kind", "laser"))
	params = tuned.duplicate(true)
	reset_demo()


func update_params(tuned: Dictionary) -> void:
	params = tuned.duplicate(true)
	queue_redraw()


func reset_demo() -> void:
	elapsed = 0.0
	fire_timer = 0.12
	recoil_offset = 0.0
	chaingun_spin = 0.0
	muzzle_flash = 0.0
	barrel_shot_age = PackedFloat32Array([99.0, 99.0])
	single_shot_age = 99.0
	shell_open_t = 0.0
	rail_slide_t = 1.0
	weapon_heat = 0.0
	target_max_hp = 12000.0
	target_hp = target_max_hp
	target_shield_max = 6000.0
	target_shield_hp = target_shield_max if target_shield_enabled else 0.0
	target_shield_flash = 0.0
	target_shield_reboot = 0.0
	target_fire = 0.0
	target_y_offset = 0.0
	target_pull_offset = 0.0
	turret_angle = 0.0
	out_of_range = false
	shots_fired = 0
	hits_landed = 0
	penetrations = 0
	intercepts = 0
	total_damage_dealt = 0.0
	damage_window.clear()
	projectiles.clear()
	rail_rings.clear()
	casings.clear()
	incoming_missiles.clear()
	incoming_timer = 0.25
	bursts.clear()
	floaters.clear()
	pd_beams.clear()
	beam_active = false
	last_muzzle_pos = Vector2.ZERO
	last_muzzle_angle = 0.0
	_sync_shader_overlays()
	queue_redraw()


func fire_once() -> void:
	if demo_kind in ["ion", "resonance", "mining", "tractor"]:
		_tick_beam_weapon(0.25)
	elif demo_kind == "pd":
		_spawn_incoming_missile()
	else:
		_fire_projectile()
	queue_redraw()


func measured_dps() -> float:
	var sum := 0.0
	var cutoff := elapsed - 3.0
	for item in damage_window:
		if float(item.t) >= cutoff:
			sum += float(item.d)
	var span := clampf(elapsed, 0.5, 3.0)
	return sum / span


func _weapon_screen_pos() -> Vector2:
	return Vector2(maxf(72.0, size.x * 0.12), size.y * 0.54)


func _warhead_from_demo_kind() -> String:
	match demo_kind:
		"missile_emp": return "emp"
		"missile_nuke": return "nuke"
		"mine": return "mine"
		"missile_thermal": return "thermal"
		"missile": return "he"
	return ""


func _arena_rig() -> Dictionary:
	return WeaponRigs.get_rig(weapon_id, _warhead_from_demo_kind())


func _arena_cell_px() -> float:
	var ttex: Texture2D = AssetLoader.get_part_texture(weapon_id, "turret")
	var wk := _warhead_from_demo_kind()
	var wtex: Texture2D = AssetLoader.get_sprite("missile_icon_" + wk) if (weapon_id == CombatSystems.MISSILE_LAUNCHER and not wk.is_empty()) else null
	if wtex == null:
		wtex = AssetLoader.get_part_texture(weapon_id, "base" if ttex != null else "cutaway")
	if wtex == null:
		return 14.0
	var ww := maxf(1.0, float(wtex.get_width()))
	var wh := maxf(1.0, float(wtex.get_height()))
	return 44.0 * (52.0 / maxf(ww, wh))


func _turret_pivot_screen() -> Vector2:
	var wpos := _weapon_screen_pos()
	var rig := _arena_rig()
	var piv: Vector2 = rig.get("pivot", Vector2.ZERO)
	return wpos + (piv * _arena_cell_px()).rotated(PI * 0.5)


func _muzzle_screen_pos(shot_index: int = 0) -> Vector2:
	var piv := _turret_pivot_screen()
	var aim_dir := Vector2.from_angle(turret_angle)
	var m_fl := WeaponRigs.muzzle_local_offset(weapon_id, shot_index, _warhead_from_demo_kind())
	var rec := 0.0 if bool(_arena_rig().get("is_beam", false)) else recoil_offset
	return WeaponRigs.muzzle_world_from_pivot(piv, aim_dir, m_fl, _arena_cell_px(), rec)


func _px_per_meter() -> float:
	return clampf((size.x - 160.0) / 360.0, 1.15, 4.2)


func _target_screen_pos() -> Vector2:
	var dist_m := maxf(35.0, float(params.get("target_distance", 160.0)) - target_pull_offset)
	var wpos := _weapon_screen_pos()
	var x := clampf(wpos.x + dist_m * _px_per_meter(), wpos.x + 65.0, size.x - 62.0)
	return Vector2(x, wpos.y + target_y_offset)


func step_demo(dt: float) -> void:
	if dt <= 0.0:
		return
	elapsed += dt
	single_shot_age = minf(99.0, single_shot_age + dt)
	barrel_shot_age[0] = minf(99.0, barrel_shot_age[0] + dt)
	barrel_shot_age[1] = minf(99.0, barrel_shot_age[1] + dt)
	rail_slide_t = minf(1.0, rail_slide_t + dt * 3.8)
	if demo_kind == "chaingun":
		if playing and not out_of_range:
			shell_open_t = minf(1.0, shell_open_t + dt / 0.6)
		else:
			shell_open_t = maxf(0.0, shell_open_t - dt / 1.2)
	recoil_offset = move_toward(recoil_offset, 0.0, dt * 36.0)
	muzzle_flash = maxf(0.0, muzzle_flash - dt * 6.5)
	target_shield_flash = maxf(0.0, target_shield_flash - dt * 3.2)
	weapon_heat = maxf(0.0, weapon_heat - dt * 16.0)
	if target_moving:
		target_y_offset = sin(elapsed * 1.65) * minf(68.0, size.y * 0.24)
	else:
		target_y_offset = move_toward(target_y_offset, 0.0, dt * 120.0)
	if demo_kind != "tractor":
		target_pull_offset = move_toward(target_pull_offset, 0.0, dt * 45.0)

	# Shield recharge / reboot
	if target_shield_enabled and demo_kind != "mining":
		if target_shield_reboot > 0.0:
			target_shield_reboot = maxf(0.0, target_shield_reboot - dt)
			if target_shield_reboot <= 0.0:
				target_shield_hp = target_shield_max * 0.55
		elif target_shield_hp < target_shield_max:
			target_shield_hp = minf(target_shield_max, target_shield_hp + 520.0 * dt)
	else:
		target_shield_hp = 0.0

	# Active fire tick on target dummy
	if target_fire > 0.0:
		var fdmg := 160.0 * target_fire * dt
		_apply_hull_damage(fdmg, false)
		target_fire = maxf(0.0, target_fire - 0.09 * dt)

	# Auto-respawn dummy hull if destroyed so demo keeps running smoothly
	if target_hp <= 0.0:
		_add_burst(_target_screen_pos(), 46.0, "meltdown")
		_add_floater(_target_screen_pos() + Vector2(0, -34), "표적 격파! 재생성", GOLD)
		target_hp = target_max_hp
		target_fire = 0.0
		target_pull_offset = 0.0
		if target_shield_enabled:
			target_shield_hp = target_shield_max
			target_shield_reboot = 0.0

	var wpos := _weapon_screen_pos()
	var tpos := _target_screen_pos()
	var dist_m := maxf(1.0, float(params.get("target_distance", 160.0)) - target_pull_offset)
	var oc_prof: Dictionary = CombatSystems.weapon_overclock_profile(demo_kind) if overclock_enabled else {}
	var max_range := float(params.get("range", 250.0)) * float(oc_prof.get("range_mult", 1.0))
	if overclock_enabled and demo_kind == "pd":
		max_range = maxf(max_range, 150.0)
	out_of_range = dist_m > max_range
	turret_angle = (tpos - _turret_pivot_screen()).angle()

	# Expire old damage window entries
	while not damage_window.is_empty() and float(damage_window[0].t) < elapsed - 3.2:
		damage_window.pop_front()

	beam_active = false
	if playing:
		if demo_kind in ["ion", "resonance", "mining", "tractor"]:
			_tick_beam_weapon(dt)
		else:
			if demo_kind in ["pd", "flak"]:
				incoming_timer -= dt
				if incoming_timer <= 0.0:
					_spawn_incoming_missile()
					incoming_timer = 0.85 if demo_kind == "pd" else 1.15
			if demo_kind == "pd":
				_tick_pd_intercept(dt)
			else:
				if demo_kind == "chaingun":
					if not out_of_range:
						chaingun_spin = minf(1.0, chaingun_spin + 0.45 * dt)
					else:
						chaingun_spin = maxf(0.0, chaingun_spin - 0.35 * dt)
				fire_timer -= dt
				if fire_timer <= 0.0:
					if not out_of_range:
						_fire_projectile()
					var base_int := maxf(0.06, float(params.get("fire_interval", 0.9)))
					if demo_kind == "chaingun":
						base_int = lerpf(base_int, maxf(0.06, base_int * 0.28), chaingun_spin)
					if overclock_enabled:
						base_int = maxf(0.05, base_int * float(oc_prof.get("fire_interval_mult", 1.0)))
					fire_timer = base_int
				if demo_kind == "flak":
					_tick_flak_intercept(dt)

	_tick_projectiles(dt)
	_tick_incoming_missiles(dt)
	for i in range(rail_rings.size() - 1, -1, -1):
		rail_rings[i].age = float(rail_rings[i].age) + dt
		if float(rail_rings[i].age) >= float(rail_rings[i].dur):
			rail_rings.remove_at(i)
	for i in range(casings.size() - 1, -1, -1):
		casings[i].age = float(casings[i].age) + dt
		casings[i].pos = Vector2(casings[i].pos) + Vector2(casings[i].vel) * dt
		casings[i].rot = float(casings[i].rot) + float(casings[i].spin) * dt
		if float(casings[i].age) >= float(casings[i].dur):
			casings.remove_at(i)
	for i in range(pd_beams.size() - 1, -1, -1):
		pd_beams[i].ttl = float(pd_beams[i].ttl) - dt
		if float(pd_beams[i].ttl) <= 0.0:
			pd_beams.remove_at(i)
	for i in range(bursts.size() - 1, -1, -1):
		bursts[i].age = float(bursts[i].age) + dt
		if float(bursts[i].age) >= float(bursts[i].dur):
			bursts.remove_at(i)
	for i in range(floaters.size() - 1, -1, -1):
		floaters[i].age = float(floaters[i].age) + dt
		floaters[i].pos = Vector2(floaters[i].pos) + Vector2(0.0, -24.0 * dt)
		if float(floaters[i].age) >= 1.15:
			floaters.remove_at(i)
	_sync_shader_overlays()
	queue_redraw()


func _fire_projectile() -> void:
	var piv := _turret_pivot_screen()
	var tpos := _target_screen_pos()
	var dir := (tpos - piv).normalized()
	turret_angle = dir.angle()
	var oc_prof: Dictionary = CombatSystems.weapon_overclock_profile(demo_kind) if overclock_enabled else {}
	var speed_m := float(params.get("projectile_speed", 320.0)) * float(oc_prof.get("speed_mult", 1.0))
	var is_homing := demo_kind in ["missile", "missile_emp", "missile_nuke", "missile_thermal"]
	var accel := CombatSystems.missile_acceleration(demo_kind) if is_homing else 0.0
	var init_speed := speed_m * CombatSystems.missile_launch_speed_factor() if (is_homing and accel > 0.0) else speed_m
	var burst_n: int = maxi(1, int(oc_prof.get("burst_count", 1)))
	var pen_override := float(oc_prof.get("penetration_override", -1.0))
	var pen_val := pen_override if pen_override >= 0.0 else float(params.get("penetration", 0.0))
	var aoe_val := maxf(float(params.get("aoe_radius", 0.0)), float(oc_prof.get("aoe_radius", 0.0)))
	var dmg_val := float(params.get("damage", 500.0)) * float(oc_prof.get("damage_mult", 1.0))
	var rng_val := float(params.get("range", 250.0)) * float(oc_prof.get("range_mult", 1.0))
	var sh_mult := float(params.get("shield_damage_mult", 1.0)) * float(oc_prof.get("shield_mult", 1.0))
	if overclock_enabled:
		weapon_heat = minf(100.0, weapon_heat + float(oc_prof.get("sim_heat", 10.0)))
		if burst_n > 1:
			_add_floater(piv + Vector2(18, -28), "연사 %d발!" % burst_n, GOLD)
	for b_idx in burst_n:
		var muzzle := _muzzle_screen_pos(shots_fired)
		var spread := (float(b_idx) - float(burst_n - 1) * 0.5) * 0.045
		var launch_dir := (dir.rotated(-0.32 if (shots_fired % 2 == 0) else 0.32) if is_homing else dir).rotated(spread)
		last_muzzle_pos = muzzle
		last_muzzle_angle = launch_dir.angle()
		if demo_kind == "chaingun":
			var lat := dir.orthogonal() * (1.0 if shots_fired % 2 == 0 else -1.0)
			casings.append({
				"pos": piv + dir * (_arena_cell_px() * 0.35),
				"vel": lat * randf_range(36.0, 62.0) - dir * randf_range(12.0, 28.0),
				"rot": randf() * TAU,
				"spin": randf_range(-14.0, 14.0),
				"age": 0.0,
				"dur": 0.52,
			})
		projectiles.append({
			"pos": muzzle,
			"vel": launch_dir * init_speed,
			"speed": init_speed,
			"max_speed": speed_m,
			"accel": accel,
			"homing": is_homing,
			"travel_m": 0.0,
			"next_ring_m": 8.0,
			"range_m": rng_val,
			"kind": demo_kind,
			"damage": dmg_val,
			"aoe": aoe_val,
			"penetration": pen_val,
			"shield_mult": sh_mult,
			"ignite": float(params.get("ignite_intensity", 0.0)),
			"pierced": false,
			"shrapnel_cone": bool(oc_prof.get("shrapnel_cone", false)),
			"crew_stun_radius": float(oc_prof.get("crew_stun_radius", 0.0)),
		})
		shots_fired += 1
	single_shot_age = 0.0
	rail_slide_t = 0.0
	barrel_shot_age[posmod(shots_fired - 1, 2)] = 0.0
	muzzle_flash = 1.0
	var m_spec := WeaponRigs.get_weapon_motion(weapon_id, _warhead_from_demo_kind())
	var m_rec_px := float(m_spec.get("recoil_px", 7.0)) if not m_spec.is_empty() else 7.0
	recoil_offset = 0.0 if m_rec_px <= 0.01 else clampf(float(params.get("recoil", 12.0)) * (0.11 if overclock_enabled else 0.07), 1.5, 13.0)
	if sfx != null:
		sfx.play("shot_" + ("missile" if demo_kind.begins_with("missile") or demo_kind == "mine" else demo_kind))


func _tick_beam_weapon(dt: float) -> void:
	var wpos := _weapon_screen_pos()
	var tpos := _target_screen_pos()
	if out_of_range:
		beam_active = false
		return
	beam_active = true
	var shield_up := target_shield_enabled and target_shield_hp > 0.0 and demo_kind != "mining" and demo_kind != "tractor"
	var hit_x := tpos.x - (34.0 if shield_up else 18.0)
	beam_hit_pos = Vector2(hit_x, tpos.y)
	var dps := float(params.get("damage", 2000.0)) * (1.35 if overclock_enabled else 1.0)
	if overclock_enabled:
		weapon_heat = minf(100.0, weapon_heat + 22.0 * dt)
	if demo_kind == "tractor":
		beam_hit_kind = "tractor"
		var max_pull := maxf(0.0, float(params.get("target_distance", 160.0)) - 62.0)
		var pull_spd := 56.0 if overclock_enabled else 28.0
		if tractor_mode == "push":
			target_pull_offset = -fmod(absf(target_pull_offset) + pull_spd * dt, 95.0)
		elif tractor_mode == "tether":
			target_pull_offset = move_toward(target_pull_offset, 0.0, dt * 60.0)
			target_y_offset *= exp(-5.0 * dt)
		else:
			target_pull_offset = fmod(maxf(0.0, target_pull_offset) + pull_spd * dt, maxf(10.0, max_pull + 18.0))
			if target_pull_offset > max_pull:
				target_pull_offset = 0.0
		return
	if shield_up:
		beam_hit_kind = "shield"
		var sdmg := dps * float(params.get("shield_damage_mult", 1.0)) * dt
		if demo_kind == "resonance":
			sdmg *= 1.16
		_apply_shield_hit(sdmg)
	else:
		beam_hit_kind = "hull"
		_apply_hull_damage(dps * dt, true)
		var ign := float(params.get("ignite_intensity", 0.0))
		if ign > 0.0 and demo_kind != "mining":
			var fire_gain := 0.85 if demo_kind == "resonance" else 0.45
			target_fire = minf(1.0, target_fire + ign * dt * fire_gain)
	if int(elapsed * 60.0) % 18 == 0:
		shots_fired += 1
		hits_landed += 1


func _spawn_incoming_missile() -> void:
	var tpos := _target_screen_pos()
	var y_off := sin(elapsed * 3.7 + float(incoming_missiles.size())) * 55.0
	incoming_missiles.append({
		"pos": Vector2(tpos.x, tpos.y + y_off),
		"speed": 95.0,
		"hp": 140.0,
	})


func _tick_pd_intercept(dt: float) -> void:
	fire_timer -= dt
	if fire_timer > 0.0 or incoming_missiles.is_empty():
		return
	var wpos := _weapon_screen_pos()
	var eff_pd_r := maxf(float(params.get("range", 140.0)), 150.0) if overclock_enabled else float(params.get("range", 140.0))
	var pd_range_px := eff_pd_r * _px_per_meter()
	var best_idx := -1
	var best_d := pd_range_px
	for i in incoming_missiles.size():
		var d := wpos.distance_to(Vector2(incoming_missiles[i].pos))
		if d <= best_d:
			best_d = d
			best_idx = i
	if best_idx < 0:
		return
	var m: Dictionary = incoming_missiles[best_idx]
	turret_angle = (Vector2(m.pos) - _turret_pivot_screen()).angle()
	var pd_muz := _muzzle_screen_pos(shots_fired)
	last_muzzle_pos = pd_muz
	last_muzzle_angle = turret_angle
	muzzle_flash = 1.0
	shots_fired += 1
	hits_landed += 1
	m.hp = float(m.hp) - float(params.get("damage", 140.0))
	pd_beams.append({"from": pd_muz, "to": Vector2(m.pos), "ttl": 0.16})
	var base_pd_int := maxf(0.05, float(params.get("fire_interval", 0.18)))
	fire_timer = minf(base_pd_int, 1.0 / 11.25) if overclock_enabled else base_pd_int
	if overclock_enabled:
		weapon_heat = minf(100.0, weapon_heat + 3.5)
	if float(m.hp) <= 0.0:
		intercepts += 1
		_add_burst(Vector2(m.pos), 22.0, "he")
		_add_floater(Vector2(m.pos) + Vector2(0, -14), "미사일 요격!", MINT)
		incoming_missiles.remove_at(best_idx)
		if sfx != null:
			sfx.play("intercept")


func _tick_flak_intercept(dt: float) -> void:
	var wpos := _weapon_screen_pos()
	var f_range := minf(float(params.get("range", 220.0)), 140.0) * _px_per_meter()
	for i in range(incoming_missiles.size() - 1, -1, -1):
		var m: Dictionary = incoming_missiles[i]
		if wpos.distance_to(Vector2(m.pos)) <= f_range * 0.72:
			intercepts += 1
			pd_beams.append({"from": _muzzle_screen_pos(shots_fired), "to": Vector2(m.pos), "ttl": 0.14})
			_add_burst(Vector2(m.pos), 24.0, "he")
			_add_floater(Vector2(m.pos) + Vector2(0, -14), "플랙 요격!", GOLD)
			incoming_missiles.remove_at(i)
			break


func _tick_incoming_missiles(dt: float) -> void:
	var wpos := _weapon_screen_pos()
	var ppm := _px_per_meter()
	for i in range(incoming_missiles.size() - 1, -1, -1):
		var m: Dictionary = incoming_missiles[i]
		var to_w := wpos - Vector2(m.pos)
		if to_w.length() < 24.0:
			incoming_missiles.remove_at(i)
			continue
		m.pos = Vector2(m.pos) + to_w.normalized() * float(m.speed) * ppm * dt


func _tick_projectiles(dt: float) -> void:
	var tpos := _target_screen_pos()
	var ppm := _px_per_meter()
	var shield_up := target_shield_enabled and target_shield_hp > 0.0 and demo_kind != "mining"
	var spawned_shrapnel: Array[Dictionary] = []
	for i in range(projectiles.size() - 1, -1, -1):
		var p: Dictionary = projectiles[i]
		var bkind := str(p.kind)
		if bkind == "mine":
			p["speed"] = maxf(48.0, float(p.speed) * exp(-0.35 * dt))
			if Vector2(p.pos).distance_to(tpos) <= 58.0:
				_add_burst(Vector2(p.pos), 30.0, "he")
				_add_floater(Vector2(p.pos) + Vector2(0, -18), "기뢰 기폭!", GOLD)
				for sk in 16:
					var sang := TAU * float(sk) / 16.0
					var sdir := Vector2.from_angle(sang)
					spawned_shrapnel.append({
						"pos": Vector2(p.pos) + sdir * 4.0,
						"vel": sdir * 180.0,
						"speed": 180.0,
						"max_speed": 180.0,
						"accel": 0.0,
						"homing": false,
						"travel_m": 0.0,
						"range_m": 65.0,
						"kind": "mine_shrapnel",
						"damage": float(p.damage) * 0.14,
						"aoe": 0.0,
						"penetration": 2.0,
						"shield_mult": 1.0,
						"ignite": 0.08,
						"pierced": false,
					})
				projectiles.remove_at(i)
				continue
		if bool(p.homing):
			var acc := float(p.accel)
			if acc > 0.0:
				p.speed = minf(float(p.max_speed), float(p.speed) + acc * dt)
			var cur_dir := Vector2(p.vel).normalized()
			var des_dir := (tpos - Vector2(p.pos)).normalized()
			var ang := cur_dir.angle()
			var step_ang := clampf(wrapf(des_dir.angle() - ang, -PI, PI), -3.2 * dt, 3.2 * dt)
			p.vel = Vector2.from_angle(ang + step_ang) * float(p.speed)
		var step_m := float(p.speed) * dt
		p.pos = Vector2(p.pos) + Vector2(p.vel).normalized() * step_m * ppm
		p.travel_m = float(p.travel_m) + step_m
		if bkind == "railgun" and float(p.travel_m) >= float(p.get("next_ring_m", 8.0)):
			rail_rings.append({"pos": Vector2(p.pos), "rot": Vector2(p.vel).angle(), "age": 0.0, "dur": 0.36})
			p["next_ring_m"] = float(p.get("next_ring_m", 8.0)) + 16.0
		if float(p.travel_m) > float(p.range_m):
			projectiles.remove_at(i)
			continue
		var p_shield_up := shield_up and bkind != "mine"
		var hit_r := 36.0 if p_shield_up else 26.0
		if Vector2(p.pos).distance_to(tpos) <= hit_r and not bool(p.pierced):
			hits_landed += 1
			var dmg := float(p.damage)
			var aoe := float(p.aoe)
			if bool(p.get("shrapnel_cone", false)):
				p["shrapnel_cone"] = false
				_add_floater(Vector2(p.pos) + Vector2(0, -28), "파편 20발!", GOLD)
				var fwd_a := Vector2(p.vel).angle()
				var arc_r := deg_to_rad(80.0)
				for sk in 20:
					var st := (float(sk) / 19.0) - 0.5
					var sdir := Vector2.from_angle(fwd_a + st * arc_r)
					spawned_shrapnel.append({
						"pos": Vector2(p.pos) + sdir * 6.0,
						"vel": sdir * 220.0,
						"speed": 220.0,
						"max_speed": 220.0,
						"accel": 0.0,
						"homing": false,
						"travel_m": 0.0,
						"range_m": 46.0,
						"kind": "cannon_shrapnel",
						"damage": dmg * 0.12,
						"aoe": 0.0,
						"penetration": 20.0,
						"shield_mult": 0.85,
						"ignite": 0.06,
						"pierced": true,
					})
			if p_shield_up:
				var sdmg := dmg * float(p.shield_mult)
				_apply_shield_hit(sdmg)
				if bkind == "missile_thermal":
					target_fire = minf(1.0, target_fire + 0.42)
				_add_floater(Vector2(p.pos) + Vector2(0, -16), "방어막 -%d" % roundi(sdmg), CYAN)
				if bkind == "missile_emp":
					_add_burst(Vector2(p.pos), maxf(34.0, aoe * 5.0), "emp")
				elif aoe > 0.1:
					_add_burst(Vector2(p.pos), maxf(26.0, aoe * 4.5), "nuke" if bkind == "missile_nuke" else "he")
				projectiles.remove_at(i)
				continue
			_apply_hull_damage(dmg, true)
			_add_floater(Vector2(p.pos) + Vector2(0, -16), "-%d" % roundi(dmg), GOLD)
			if float(p.get("crew_stun_radius", 0.0)) > 0.0:
				_add_floater(Vector2(p.pos) + Vector2(-18, -32), "열 폭주 돌파!", RED)
			var ign := float(p.ignite)
			if ign > 0.0 or bkind == "missile_thermal":
				target_fire = clampf(target_fire + (0.85 if bkind == "missile_thermal" else ign * 0.45), 0.0, 1.0)
			if aoe > 0.1:
				var bk := "emp" if bkind == "missile_emp" else ("nuke" if bkind == "missile_nuke" else "he")
				_add_burst(Vector2(p.pos), maxf(26.0, aoe * 5.2), bk)
				if sfx != null:
					sfx.play("destroyed" if bk == "nuke" else "shield_hit")
			else:
				_add_burst(Vector2(p.pos), 14.0, "spark")
			var pen := float(p.penetration)
			if pen > 7.0:
				p.pierced = true
				penetrations += 1
				_add_floater(Vector2(p.pos) + Vector2(18, -32), "장갑 돌파! (%.0f)" % pen, MINT)
				p.range_m = float(p.travel_m) + 42.0
			else:
				projectiles.remove_at(i)
	if not spawned_shrapnel.is_empty():
		projectiles.append_array(spawned_shrapnel)


func _apply_shield_hit(dmg: float) -> void:
	target_shield_hp = maxf(0.0, target_shield_hp - dmg)
	target_shield_flash = 1.0
	total_damage_dealt += dmg
	damage_window.append({"t": elapsed, "d": dmg})
	if target_shield_hp <= 0.0:
		target_shield_reboot = 2.6
		_add_floater(_target_screen_pos() + Vector2(0, -34), "방어막 붕괴!", RED)
		if sfx != null:
			sfx.play("shield_down")


func _apply_hull_damage(dmg: float, record_dps: bool) -> void:
	target_hp = maxf(0.0, target_hp - dmg)
	if record_dps:
		total_damage_dealt += dmg
		damage_window.append({"t": elapsed, "d": dmg})


func _add_burst(pos: Vector2, radius: float, kind: String) -> void:
	bursts.append({
		"pos": pos, "radius": radius, "kind": kind,
		"age": 0.0, "dur": 0.85 if kind in ["nuke", "meltdown", "emp"] else 0.42,
	})


func _add_floater(pos: Vector2, text: String, col: Color) -> void:
	floaters.append({"pos": pos, "text": text, "color": col, "age": 0.0})
	if floaters.size() > 12:
		floaters.pop_front()


func _sync_shader_overlays() -> void:
	var tpos := _target_screen_pos()
	var wpos := _weapon_screen_pos()
	# 1. Target Shield GPU Shader
	if _shield_rect != null:
		var show_sh := target_shield_enabled and target_shield_hp > 0.0 and demo_kind != "mining"
		_shield_rect.visible = show_sh
		if show_sh:
			var r := 44.0
			_shield_rect.position = tpos - Vector2(r, r)
			_shield_rect.size = Vector2(r * 2.0, r * 2.0)
			var mat: ShaderMaterial = _shield_rect.material as ShaderMaterial
			if mat != null:
				mat.set_shader_parameter("full_power_color1", Color("#5ce1ff"))
				mat.set_shader_parameter("full_power_color2", Color("#e3fbff"))
				mat.set_shader_parameter("power_level", clampf(target_shield_hp / maxf(1.0, target_shield_max), 0.0, 1.0))
				mat.set_shader_parameter("facing_angle", PI)
				mat.set_shader_parameter("half_arc_rad", deg_to_rad(85.0))
				mat.set_shader_parameter("hit_flash", target_shield_flash)
				mat.set_shader_parameter("disrupted", 1.0 if demo_kind in ["disruptor", "missile_emp", "resonance"] and target_shield_flash > 0.1 else 0.0)

	# 2. Continuous Ion / Resonance / Mining Beam GPU Shader
	if _beam_rect != null and _tractor_rect != null:
		var show_ion := beam_active and demo_kind in ["ion", "resonance", "mining"]
		var show_trac := beam_active and demo_kind == "tractor"
		_beam_rect.visible = show_ion
		_tractor_rect.visible = show_trac
		if show_ion or show_trac:
			var from_pt := _muzzle_screen_pos(0)
			var delta := beam_hit_pos - from_pt
			var dist := maxf(4.0, delta.length())
			var rect := _tractor_rect if show_trac else _beam_rect
			var thick := 24.0 if show_trac else 26.0
			rect.size = Vector2(dist, thick)
			rect.pivot_offset = Vector2(0.0, thick * 0.5)
			rect.position = from_pt - rect.pivot_offset
			rect.rotation = delta.angle()
			var mat: ShaderMaterial = rect.material as ShaderMaterial
			if mat != null:
				mat.set_shader_parameter("beam_length", maxf(10.0, dist * 0.6))
				if show_ion:
					mat.set_shader_parameter("intensity", clampf(float(params.get("damage", 2400.0)) / 2200.0, 0.5, 2.5))
					if demo_kind == "resonance":
						mat.set_shader_parameter("base_color", Color("#ff7c24"))
						mat.set_shader_parameter("highlight_color", Color("#fff5c0"))
					elif demo_kind == "mining":
						mat.set_shader_parameter("base_color", Color("#ffd53d"))
						mat.set_shader_parameter("highlight_color", Color("#fffbe0"))
					else:
						mat.set_shader_parameter("base_color", Color("#ff2e84"))
						mat.set_shader_parameter("highlight_color", Color("#ffe3f5"))

	# 3. Target Fire GPU Shader
	if _fire_rect != null:
		var show_fire := target_fire > 0.05
		_fire_rect.visible = show_fire
		if show_fire:
			var fr := 28.0 + 18.0 * target_fire
			_fire_rect.position = tpos - Vector2(fr, fr)
			_fire_rect.size = Vector2(fr * 2.0, fr * 2.0)
			var mat: ShaderMaterial = _fire_rect.material as ShaderMaterial
			if mat != null:
				mat.set_shader_parameter("fire_size", target_fire)

	# 4. Latest Active Blast Shockwave GPU Shader
	if _shock_rect != null:
		var latest := {}
		for b in bursts:
			if str(b.kind) in ["he", "emp", "nuke", "meltdown"]:
				latest = b
		if latest.is_empty():
			_shock_rect.visible = false
		else:
			var t := clampf(float(latest.age) / maxf(0.1, float(latest.dur)), 0.0, 1.0)
			var sr := float(latest.radius) * (0.45 + 1.15 * t)
			_shock_rect.position = Vector2(latest.pos) - Vector2(sr, sr)
			_shock_rect.size = Vector2(sr * 2.0, sr * 2.0)
			var mat: ShaderMaterial = _shock_rect.material as ShaderMaterial
			if mat != null:
				var bk := str(latest.kind)
				var mode_i := 1 if bk == "emp" else (2 if bk == "nuke" else (3 if bk == "meltdown" else 0))
				var col := Color("#b580ff") if bk == "emp" else (Color("#ffae42") if bk == "nuke" else (Color("#6bffcc") if bk == "meltdown" else Color("#ffd166")))
				mat.set_shader_parameter("blast_mode", mode_i)
				mat.set_shader_parameter("ring_color", col)
				mat.set_shader_parameter("progress", t)
			_shock_rect.visible = true

	# 5. Weapon Muzzle Flash GPU Shader (fancy_light + particle_dissolve)
	if _muzzle_flash_rect != null:
		var show_mf := muzzle_flash > 0.08 and not beam_active and last_muzzle_pos.length_squared() > 1.0
		_muzzle_flash_rect.visible = show_mf
		if show_mf:
			var rig_mf := _arena_rig()
			var mf_sz_c: Vector2 = rig_mf.get("muzzle_size", Vector2(1.6, 1.2))
			var mf_len := maxf(34.0, mf_sz_c.x * _arena_cell_px() * 1.45)
			var mf_wid := maxf(24.0, mf_sz_c.y * _arena_cell_px() * 1.35)
			_muzzle_flash_rect.size = Vector2(mf_len, mf_wid)
			_muzzle_flash_rect.pivot_offset = Vector2(mf_len * 0.14, mf_wid * 0.5)
			_muzzle_flash_rect.position = last_muzzle_pos - _muzzle_flash_rect.pivot_offset
			_muzzle_flash_rect.rotation = last_muzzle_angle
			var mf_mat: ShaderMaterial = _muzzle_flash_rect.material as ShaderMaterial
			if mf_mat != null:
				mf_mat.set_shader_parameter("core_color", Color(1.0, 0.97, 0.86, 1.0))
				mf_mat.set_shader_parameter("flash_color", Color.html(str(rig_mf.get("glow", "#ff8428"))))
				mf_mat.set_shader_parameter("flash_progress", clampf(1.0 - muzzle_flash, 0.0, 1.0))
				mf_mat.set_shader_parameter("intensity", 1.35 if overclock_enabled else 1.1)

	# 6. Capsule Beam Light Halo GPU Shader (fancy_beam_light.shader)
	if _beam_halo_rect != null:
		var show_bh := beam_active and demo_kind in ["ion", "resonance", "mining", "tractor"]
		_beam_halo_rect.visible = show_bh
		if show_bh:
			var from_bh := _muzzle_screen_pos(0)
			var delta_bh := beam_hit_pos - from_bh
			var dist_bh := maxf(4.0, delta_bh.length())
			var thick_bh := 52.0 if overclock_enabled else 40.0
			_beam_halo_rect.size = Vector2(dist_bh + 14.0, thick_bh)
			_beam_halo_rect.pivot_offset = Vector2(7.0, thick_bh * 0.5)
			_beam_halo_rect.position = from_bh - _beam_halo_rect.pivot_offset
			_beam_halo_rect.rotation = delta_bh.angle()
			var bh_mat: ShaderMaterial = _beam_halo_rect.material as ShaderMaterial
			if bh_mat != null:
				var bh_col := Color("#ff7c24") if demo_kind == "resonance" else (Color("#ffd53d") if demo_kind == "mining" else (Color("#4fc3ff") if demo_kind == "tractor" else Color("#ff2e84")))
				bh_mat.set_shader_parameter("beam_color", bh_col)
				bh_mat.set_shader_parameter("intensity", 1.25 if overclock_enabled else 0.95)

	# 7. TwoColor Particle Distort Fireball GPU Shader (particle_distort.shader)
	if _particle_distort_rect != null:
		if bursts.is_empty():
			_particle_distort_rect.visible = false
		else:
			var lb: Dictionary = bursts[bursts.size() - 1]
			var tb := clampf(float(lb.age) / maxf(0.08, float(lb.dur)), 0.0, 1.0)
			var pr := float(lb.radius) * (0.55 + 0.85 * tb)
			_particle_distort_rect.position = Vector2(lb.pos) - Vector2(pr, pr)
			_particle_distort_rect.size = Vector2(pr * 2.0, pr * 2.0)
			var pd_mat: ShaderMaterial = _particle_distort_rect.material as ShaderMaterial
			if pd_mat != null:
				var pbk := str(lb.kind)
				pd_mat.set_shader_parameter("color1", Color("#7848ff") if pbk == "emp" else Color("#ff4c18"))
				pd_mat.set_shader_parameter("color2", Color("#d8f4ff") if pbk == "emp" else Color("#fff6c4"))
				pd_mat.set_shader_parameter("progress", tb)
				pd_mat.set_shader_parameter("intensity", 1.3)
			_particle_distort_rect.visible = true


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), SPACE, true)
	if size.x < 10.0 or size.y < 10.0:
		return
	var font := ThemeDB.fallback_font
	var wpos := _weapon_screen_pos()
	var tpos := _target_screen_pos()
	var ppm := _px_per_meter()

	# Tactical range grid
	var step_px := 40.0 * ppm
	var gx := wpos.x
	var m_val := 0
	while gx < size.x - 8.0:
		var col := AXIS if m_val == 0 else GRID
		draw_line(Vector2(gx, 0.0), Vector2(gx, size.y), col, 1.0)
		if m_val > 0 and m_val % 80 == 0:
			draw_string(font, Vector2(gx + 3.0, size.y - 8.0), "%dm" % m_val, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color(TEXT, 0.55))
		gx += step_px
		m_val += 40
	for gy_off: float in [-80.0, -40.0, 0.0, 40.0, 80.0]:
		var y := wpos.y + gy_off
		if y > 4.0 and y < size.y - 4.0:
			draw_line(Vector2(0.0, y), Vector2(size.x, y), AXIS if absf(gy_off) < 1.0 else GRID, 1.0)

	# Weapon range arc boundary
	var range_px := float(params.get("range", 250.0)) * ppm
	var half_arc := deg_to_rad(minf(140.0, float(params.get("firing_arc_deg", 120.0)))) * 0.5
	draw_arc(wpos, range_px, -half_arc, half_arc, 40, Color(MINT if not out_of_range else RED, 0.42), 1.6, true)
	draw_line(wpos, wpos + Vector2.from_angle(-half_arc) * minf(range_px, size.x), Color(MINT, 0.16), 1.0, true)
	draw_line(wpos, wpos + Vector2.from_angle(half_arc) * minf(range_px, size.x), Color(MINT, 0.16), 1.0, true)

	# Mounted weapon platform on the left (with exact .rules pivot, barrel muzzles & recoil)
	var rig := _arena_rig()
	var cell_px := _arena_cell_px()
	var piv_scr := _turret_pivot_screen()
	var aim_vec := Vector2.from_angle(turret_angle)
	var rec_vec := aim_vec * (0.0 if bool(rig.get("is_beam", false)) else recoil_offset)
	if overclock_enabled:
		draw_arc(wpos, 34.0, 0.0, TAU, 32, Color(GOLD, 0.45 + 0.25 * sin(elapsed * 8.0)), 2.2, true)
	draw_rect(Rect2(wpos - Vector2(28, 28), Vector2(56, 56)), Color("#2b1f14") if overclock_enabled else Color("#152836"), true)
	draw_rect(Rect2(wpos - Vector2(28, 28), Vector2(56, 56)), GOLD if overclock_enabled else Color("#34586e"), false, 1.5)
	var ttex: Texture2D = AssetLoader.get_part_texture(weapon_id, "turret")
	var wk := _warhead_from_demo_kind()
	var wtex: Texture2D = AssetLoader.get_sprite("missile_icon_" + wk) if (weapon_id == CombatSystems.MISSILE_LAUNCHER and not wk.is_empty()) else null
	if wtex == null:
		wtex = AssetLoader.get_part_texture(weapon_id, "base" if ttex != null else "cutaway")
	var w_scale := cell_px / 44.0
	var motion := WeaponRigs.get_weapon_motion(weapon_id, wk)
	var m_mode := str(motion.get("motion_mode", ""))
	if wtex != null:
		var ww := maxf(1.0, float(wtex.get_width()))
		var wh := maxf(1.0, float(wtex.get_height()))
		var b_draw := Vector2(ww * w_scale, wh * w_scale)
		draw_set_transform((wpos - rec_vec) if ttex == null else wpos, PI * 0.5, Vector2.ONE)
		draw_texture_rect(wtex, Rect2(-b_draw * 0.5, b_draw), false, Color.WHITE)
		draw_set_transform(Vector2.ZERO)
	if ttex != null:
		var draw_rot := turret_angle + PI * 0.5
		if m_mode == "twin_alternating_recoil":
			var htex := AssetLoader.get_motion_frame(str(motion.get("housing_key", "")))
			var ltex := AssetLoader.get_motion_frame(WeaponRigs.sample_recoil_frame(motion, barrel_shot_age[0]))
			var rtex := AssetLoader.get_motion_frame(WeaponRigs.sample_recoil_frame(motion, barrel_shot_age[1]))
			if htex != null and ltex != null and rtex != null:
				var offs: Array = motion.get("barrel_offsets_cells", [[-0.5, -1.0], [0.5, -1.0]])
				var b_cells: Array = motion.get("barrel_size_cells", [1.0, 2.0])
				var h_cells: Array = motion.get("housing_size_cells", [2.0, 2.0])
				var b_sz := Vector2(float(b_cells[0]), float(b_cells[1])) * cell_px
				var h_sz := Vector2(float(h_cells[0]), float(h_cells[1])) * cell_px
				var loff := Vector2(float(offs[0][0]), float(offs[0][1])) * cell_px
				var roff := Vector2(float(offs[1][0]), float(offs[1][1])) * cell_px
				draw_set_transform(piv_scr + loff.rotated(draw_rot), draw_rot, Vector2.ONE)
				draw_texture_rect(ltex, Rect2(-b_sz * 0.5, b_sz), false, Color.WHITE)
				var r_sc := Vector2(-1.0, 1.0) if bool(motion.get("mirror_right_barrel", false)) else Vector2.ONE
				draw_set_transform(piv_scr + roff.rotated(draw_rot), draw_rot, r_sc)
				draw_texture_rect(rtex, Rect2(-b_sz * 0.5, b_sz), false, Color.WHITE)
				draw_set_transform(piv_scr, draw_rot, Vector2.ONE)
				draw_texture_rect(htex, Rect2(-h_sz * 0.5, h_sz), false, Color.WHITE)
				draw_set_transform(Vector2.ZERO)
			else:
				var t_draw_fb := Vector2(float(ttex.get_width()), float(ttex.get_height())) * w_scale
				draw_set_transform(piv_scr - rec_vec, draw_rot, Vector2.ONE)
				draw_texture_rect(ttex, Rect2(-t_draw_fb * 0.5, t_draw_fb), false, Color.WHITE)
				draw_set_transform(Vector2.ZERO)
		else:
			var draw_t: Texture2D = ttex
			var t_cells: Variant = null
			if m_mode == "barrel_recoil":
				var ft := AssetLoader.get_motion_frame(WeaponRigs.sample_recoil_frame(motion, single_shot_age))
				if ft != null:
					draw_t = ft
					t_cells = motion.get("turret_scale_cells")
			elif m_mode == "rotary_shell_spin":
				var fk := WeaponRigs.sample_loop_frame(motion, elapsed, 1.0 + 4.5 * chaingun_spin) if (chaingun_spin > 0.05 or muzzle_flash > 0.05) else str(motion.get("rest_frame", ""))
				var ft_cg := AssetLoader.get_motion_frame(fk)
				if ft_cg != null:
					draw_t = ft_cg
					t_cells = motion.get("turret_scale_cells")
			elif m_mode == "beam_loop":
				var bk := WeaponRigs.sample_loop_frame(motion, elapsed, 1.25 if overclock_enabled else 1.0) if beam_active else str(motion.get("rest_frame", ""))
				var ft_b := AssetLoader.get_motion_frame(bk)
				if ft_b != null:
					draw_t = ft_b
					t_cells = motion.get("turret_scale_cells")
			var t_draw := Vector2(float(t_cells[0]), float(t_cells[1])) * cell_px if (t_cells is Array and (t_cells as Array).size() >= 2) else Vector2(float(draw_t.get_width()), float(draw_t.get_height())) * w_scale
			draw_set_transform(piv_scr - rec_vec, draw_rot, Vector2.ONE)
			draw_texture_rect(draw_t, Rect2(-t_draw * 0.5, t_draw), false, Color.WHITE)
			draw_set_transform(Vector2.ZERO)
			if m_mode == "rotary_shell_spin":
				var sh_tex := AssetLoader.get_motion_frame(WeaponRigs.sample_shell_frame(motion, shell_open_t))
				if sh_tex != null:
					var soff_a: Array = motion.get("shell_offset_cells", [0.0, -1.0])
					var ssz_a: Array = motion.get("shell_size_cells", [3.0, 4.0])
					var soff := Vector2(float(soff_a[0]), float(soff_a[1])) * cell_px
					var ssz := Vector2(float(ssz_a[0]), float(ssz_a[1])) * cell_px
					draw_set_transform(wpos + soff.rotated(PI * 0.5), PI * 0.5, Vector2.ONE)
					draw_texture_rect(sh_tex, Rect2(-ssz * 0.5, ssz), false, Color.WHITE)
					draw_set_transform(Vector2.ZERO)
	elif m_mode in ["fixed_overlay_loop", "silo_launch", "railgun_charge_slide"]:
		var ov_on := beam_active or single_shot_age < 0.85 or muzzle_flash > 0.05
		var okey_a := WeaponRigs.sample_loop_frame(motion, elapsed, 1.5) if ov_on else str(motion.get("rest_frame", ""))
		var otex_a := AssetLoader.get_motion_frame(okey_a)
		if otex_a != null:
			var ooff_a: Array = motion.get("overlay_offset_cells", [0.0, 0.0])
			var osz_a: Array = motion.get("overlay_size_cells", [2.0, 2.0])
			var ooff := Vector2(float(ooff_a[0]), float(ooff_a[1])) * cell_px
			var osz := Vector2(float(osz_a[0]), float(osz_a[1])) * cell_px
			draw_set_transform(wpos + ooff.rotated(PI * 0.5), PI * 0.5, Vector2.ONE)
			draw_texture_rect(otex_a, Rect2(-osz * 0.5, osz), false, Color.WHITE)
			draw_set_transform(Vector2.ZERO)
		if m_mode == "railgun_charge_slide" and rail_slide_t < 0.98:
			var gtex_a := AssetLoader.get_motion_frame(str(motion.get("glow_key", "")))
			if gtex_a != null:
				var ys_a: Array = motion.get("glow_slide_y_cells", [1.1, -1.85])
				var gsz_a: Array = motion.get("glow_size_cells", [2.0, 3.0])
				var gy_a := lerpf(float(ys_a[0]), float(ys_a[1]), rail_slide_t) * cell_px
				var gsz := Vector2(float(gsz_a[0]), float(gsz_a[1])) * cell_px
				draw_set_transform(wpos + Vector2(0.0, gy_a).rotated(PI * 0.5), PI * 0.5, Vector2.ONE)
				draw_texture_rect(gtex_a, Rect2(-gsz * 0.5, gsz), false, Color(0.75, 0.96, 1.0, 1.0 - rail_slide_t * 0.65))
				draw_set_transform(Vector2.ZERO)

	# Authentic Cosmoteer beam textures & aperture/impact flares (Mining twin salvage beams, Resonance wave, Ion spikes)
	if beam_active and demo_kind in ["ion", "resonance", "mining"]:
		var b_pulse := 0.86 + 0.14 * sin(elapsed * 26.0)
		var muzzles: Array = rig.get("muzzles", [Vector2(1.2, 0.0)])
		for mz_raw in muzzles:
			var mz: Vector2 = mz_raw
			var m_start := WeaponRigs.muzzle_world_from_pivot(piv_scr, aim_vec, mz, cell_px, 0.0)
			var m_end := beam_hit_pos
			var seg := m_end - m_start
			var seg_len := maxf(4.0, seg.length())
			var seg_ang := seg.angle()
			if demo_kind == "mining":
				var sb_tex: Texture2D = AssetLoader.get_sprite("salvage_beam_tex")
				if sb_tex != null:
					draw_set_transform((m_start + m_end) * 0.5, seg_ang, Vector2.ONE)
					draw_texture_rect(sb_tex, Rect2(-Vector2(seg_len * 0.5, cell_px * 0.32), Vector2(seg_len, cell_px * 0.64)), false, Color(1.0, 0.92, 0.55, 0.92 * b_pulse))
					draw_set_transform(Vector2.ZERO)
				else:
					draw_line(m_start, m_end, Color("#ffd53d", 0.85), 3.6, true)
			elif demo_kind == "resonance":
				var rb_tex: Texture2D = AssetLoader.get_sprite("resonance_beam_tex")
				if rb_tex != null:
					draw_set_transform((m_start + m_end) * 0.5, seg_ang, Vector2.ONE)
					draw_texture_rect(rb_tex, Rect2(-Vector2(seg_len * 0.5, cell_px * 0.55), Vector2(seg_len, cell_px * 1.1)), false, Color(1.0, 0.96, 0.9, 0.88 * b_pulse))
					draw_set_transform(Vector2.ZERO)
			var ap_tex: Texture2D = AssetLoader.get_sprite(str(rig.get("muzzle_sprite", "blob_glow")))
			if ap_tex != null:
				var ap_sz: Vector2 = Vector2(rig.get("muzzle_size", Vector2.ONE)) * cell_px
				draw_set_transform(m_start, seg_ang, Vector2.ONE)
				draw_texture_rect(ap_tex, Rect2(-ap_sz * 0.5, ap_sz), false, Color(1.0, 1.0, 1.0, 0.92 * b_pulse))
				draw_set_transform(Vector2.ZERO)
		var bhit_tex: Texture2D = AssetLoader.get_sprite(str(rig.get("hit_sprite", "ion_hit")))
		if bhit_tex != null:
			var hs := cell_px * 1.45 * b_pulse
			draw_set_transform(beam_hit_pos, elapsed * 5.0, Vector2.ONE)
			draw_texture_rect(bhit_tex, Rect2(-Vector2(hs, hs) * 0.5, Vector2(hs, hs)), false, Color.WHITE)
			draw_set_transform(Vector2.ZERO)

	# Authentic Cosmoteer barrel-tip muzzle flash sprite
	if muzzle_flash > 0.05:
		var mpt := last_muzzle_pos if last_muzzle_pos != Vector2.ZERO else _muzzle_screen_pos(0)
		var mang := last_muzzle_angle if last_muzzle_pos != Vector2.ZERO else turret_angle
		var mkey := str(rig.get("muzzle_sprite", "muzzle_cannon"))
		var mtex: Texture2D = AssetLoader.get_sprite(mkey)
		var msz_cells: Vector2 = rig.get("muzzle_size", Vector2(1.5, 1.2))
		if mtex != null:
			var mdraw := msz_cells * cell_px * (0.75 + 0.35 * muzzle_flash)
			var mcenter := mpt + Vector2.from_angle(mang) * (mdraw.x * 0.25)
			draw_set_transform(mcenter, mang, Vector2.ONE)
			draw_texture_rect(mtex, Rect2(-mdraw * 0.5, mdraw), false, Color(1.0, 1.0, 1.0, muzzle_flash))
			draw_set_transform(Vector2.ZERO)
		else:
			draw_circle(mpt, 8.0 * muzzle_flash, Color(GOLD, muzzle_flash))

	# Target dummy (Asteroid for Mining Laser, Armored Core for all other weapons)
	if demo_kind == "mining":
		var atex: Texture2D = AssetLoader.get_sprite("ast_gold")
		if atex != null:
			draw_texture_rect(atex, Rect2(tpos - Vector2(30, 30), Vector2(60, 60)), false, Color.WHITE)
		else:
			draw_circle(tpos, 26.0, Color("#8b7c54"))
	else:
		var arm_tex: Texture2D = AssetLoader.get_part_texture("cosmoteer.armor", "cutaway")
		var rct_tex: Texture2D = AssetLoader.get_part_texture("cosmoteer.reactor_small", "cutaway")
		for dy: float in [-18.0, 0.0, 18.0]:
			var ar := Rect2(tpos + Vector2(-24.0, dy - 9.0), Vector2(18.0, 18.0))
			if arm_tex != null:
				draw_texture_rect(arm_tex, ar, false, Color.WHITE)
			else:
				draw_rect(ar, Color("#6e808d"), true)
		var core_r := Rect2(tpos + Vector2(-6.0, -18.0), Vector2(36.0, 36.0))
		if rct_tex != null:
			draw_texture_rect(rct_tex, core_r, false, Color.WHITE)
		else:
			draw_rect(core_r, Color("#53c99c"), true)
	# Target HP & Shield mini-bars
	var hp_ratio := clampf(target_hp / maxf(1.0, target_max_hp), 0.0, 1.0)
	draw_rect(Rect2(tpos + Vector2(-26, 30), Vector2(52, 5)), Color("#1d2b36"), true)
	draw_rect(Rect2(tpos + Vector2(-26, 30), Vector2(52.0 * hp_ratio, 5)), Color("#ff8f70") if hp_ratio < 0.4 else MINT, true)
	if target_shield_enabled and demo_kind != "mining":
		var sh_ratio := clampf(target_shield_hp / maxf(1.0, target_shield_max), 0.0, 1.0)
		draw_rect(Rect2(tpos + Vector2(-26, 37), Vector2(52, 4)), Color("#162938"), true)
		draw_rect(Rect2(tpos + Vector2(-26, 37), Vector2(52.0 * sh_ratio, 4)), CYAN, true)

	# Incoming test missiles (PD / Flak)
	var m_spr: Texture2D = AssetLoader.get_sprite("shot_missile_he")
	for m in incoming_missiles:
		var mp := Vector2(m.pos)
		if m_spr != null:
			draw_set_transform(mp, PI, Vector2.ONE)
			draw_texture_rect(m_spr, Rect2(-10, -5, 20, 10), false, Color("#ff9880"))
			draw_set_transform(Vector2.ZERO)
		else:
			draw_circle(mp, 4.5, RED)

	# Active PD / Flak beams & intercept pulses
	var pd_spr: Texture2D = AssetLoader.get_sprite("shot_pd")
	for pb in pd_beams:
		var a := clampf(float(pb.ttl) / 0.16, 0.0, 1.0)
		var p_from := Vector2(pb.from)
		var p_to := Vector2(pb.to)
		if pd_spr != null:
			var plen := maxf(10.0, p_from.distance_to(p_to))
			draw_set_transform((p_from + p_to) * 0.5, (p_to - p_from).angle(), Vector2.ONE)
			draw_texture_rect(pd_spr, Rect2(-Vector2(plen * 0.5, 4.0), Vector2(plen, 8.0)), false, Color(1.0, 0.96, 0.75, a))
			draw_set_transform(Vector2.ZERO)
		else:
			draw_line(p_from, p_to, Color("#fff08c", a), 2.4, true)

	# Concentric Railgun shockwave rings & ejected Chaingun brass casings
	var ring_tex: Texture2D = AssetLoader.get_sprite("railgun_ring")
	if ring_tex != null:
		for rg in rail_rings:
			var rk := clampf(float(rg.age) / maxf(0.05, float(rg.dur)), 0.0, 1.0)
			var rsz := Vector2(14.0 + 18.0 * rk, 26.0 + 30.0 * rk)
			draw_set_transform(Vector2(rg.pos), float(rg.rot), Vector2.ONE)
			draw_texture_rect(ring_tex, Rect2(-rsz * 0.5, rsz), false, Color(0.65, 0.94, 1.0, (1.0 - rk) * 0.9))
			draw_set_transform(Vector2.ZERO)
	var cas_tex: Texture2D = AssetLoader.get_sprite("chaingun_casing")
	if cas_tex != null:
		for cs in casings:
			var ck := clampf(float(cs.age) / maxf(0.05, float(cs.dur)), 0.0, 1.0)
			draw_set_transform(Vector2(cs.pos), float(cs.rot), Vector2.ONE)
			draw_texture_rect(cas_tex, Rect2(-Vector2(4.5, 2.5), Vector2(9.0, 5.0)), false, Color(1.0, 1.0, 1.0, 1.0 - ck))
			draw_set_transform(Vector2.ZERO)

	# Active projectiles (authentic Cosmoteer warhead/bolt/shell sprites + glow aura)
	var glow_tex: Texture2D = AssetLoader.get_sprite("blob_glow")
	var anim_odd := int(floor(elapsed * 18.0)) % 2 == 1
	for p in projectiles:
		var pos := Vector2(p.pos)
		var ang := Vector2(p.vel).angle()
		var pk := str(p.kind)
		var skey := "shot_laser_small_1" if anim_odd else "shot_laser_small"
		var psize := Vector2(24, 13)
		var ptint := Color.WHITE
		var glow_col := Color("#ff281e", 0.42)
		match pk:
			"heavy_laser":
				skey = "shot_laser_large_1" if anim_odd else "shot_laser_large"
				psize = Vector2(34, 18)
				glow_col = Color("#ff2418", 0.46)
			"cannon", "flak":
				skey = "shot_bullet_med"
				psize = Vector2(14, 10)
				glow_col = Color("#ff7818", 0.34)
			"cannon_large", "cannon_deck":
				skey = "shot_bullet_large_1" if anim_odd else "shot_bullet_large"
				psize = Vector2(24, 24) if pk == "cannon_deck" else Vector2(18, 18)
				glow_col = Color("#ff6a10", 0.38)
			"railgun":
				skey = "shot_railgun_1" if anim_odd else "shot_railgun"
				psize = Vector2(34, 26)
				glow_col = Color("#62e8ff", 0.5)
			"chaingun":
				skey = "shot_chaingun"
				psize = Vector2(26, 6)
				glow_col = Color("#ffa83d", 0.34)
			"disruptor":
				skey = "shot_disruptor"
				psize = Vector2(20, 20)
				glow_col = Color("#d8ff24", 0.42)
			"missile":
				skey = "shot_missile_he"
				psize = Vector2(26, 13)
				glow_col = Color("#ff9248", 0.38)
			"missile_emp":
				skey = "shot_missile_emp"
				psize = Vector2(30, 15)
				glow_col = Color("#62d8ff", 0.42)
			"missile_nuke":
				skey = "shot_missile_nuke"
				psize = Vector2(34, 18)
				glow_col = Color("#ffd85c", 0.46)
			"missile_thermal":
				skey = "shot_missile_thermal"
				psize = Vector2(27, 14)
				glow_col = Color("#ff5e3a", 0.42)
			"mine":
				skey = "shot_mine"
				psize = Vector2(18, 18)
				ang = elapsed * 3.8
				glow_col = Color("#ff5c66", 0.3)
			"mine_shrapnel", "cannon_shrapnel":
				skey = "shot_chaingun"
				psize = Vector2(14, 6) if pk == "cannon_shrapnel" else Vector2(12, 5)
				ptint = Color("#ff9d5c") if pk == "cannon_shrapnel" else Color("#ffcf70")
				glow_col = Color("#ff9d5c", 0.28)
		var stex: Texture2D = AssetLoader.get_sprite(skey)
		if stex != null:
			if glow_tex != null:
				var gsz := psize * 1.45
				draw_set_transform(pos, ang, Vector2.ONE)
				draw_texture_rect(glow_tex, Rect2(-gsz * 0.5, gsz), false, glow_col)
				draw_set_transform(Vector2.ZERO)
			draw_set_transform(pos, ang, Vector2.ONE)
			draw_texture_rect(stex, Rect2(-psize * 0.5, psize), false, ptint)
			draw_set_transform(Vector2.ZERO)
		else:
			draw_line(pos - Vector2.from_angle(ang) * 10.0, pos + Vector2.from_angle(ang) * 6.0, GOLD, 3.0, true)

	# Authentic Cosmoteer Hit & Explosion sprite overlays
	for b in bursts:
		var t := clampf(float(b.age) / maxf(0.1, float(b.dur)), 0.0, 1.0)
		var fidx := clampi(int(t * 4.0), 0, 3)
		var bk := str(b.kind)
		var hkey := str(rig.get("hit_sprite", "exp_med"))
		var etex: Texture2D = null
		if bk == "spark" and not hkey.is_empty():
			etex = AssetLoader.get_sprite(hkey)
		elif bk == "nuke":
			etex = AssetLoader.get_sprite("hit_missile_nuke")
		elif bk == "emp":
			etex = AssetLoader.get_sprite("disruptor_lightning")
		elif bk == "he":
			etex = AssetLoader.get_sprite("hit_missile_he")
		if etex == null:
			etex = AssetLoader.get_sprite(("exp_big_%d" if bk in ["nuke", "meltdown"] else "exp_med_%d") % fidx)
		if etex != null:
			var r := float(b.radius) * (0.55 + 0.72 * t)
			draw_texture_rect(etex, Rect2(Vector2(b.pos) - Vector2(r, r), Vector2(r * 2.0, r * 2.0)), false, Color(1.0, 1.0, 1.0, 1.0 - t))

	# Floating combat numbers & badges
	for fl in floaters:
		var a := clampf(1.0 - float(fl.age) / 1.15, 0.0, 1.0)
		draw_string(font, Vector2(fl.pos) - Vector2(26, 0), str(fl.text), HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color(fl.color, a))

	# Top-left status badge inside demo arena
	var eff_rng_disp := float(params.get("range", 250.0)) * (float(CombatSystems.weapon_overclock_profile(demo_kind).get("range_mult", 1.0)) if overclock_enabled else 1.0)
	if overclock_enabled and demo_kind == "pd":
		eff_rng_disp = maxf(eff_rng_disp, 150.0)
	var dist_txt := "표적 거리 %dm / 사거리 %dm" % [roundi(float(params.get("target_distance", 160.0)) - target_pull_offset), roundi(eff_rng_disp)]
	if out_of_range:
		dist_txt += "  ·  사거리 밖"
	elif demo_kind == "chaingun":
		dist_txt += "  ·  가속 %d%%" % roundi(chaingun_spin * 100.0)
	if overclock_enabled:
		dist_txt += "  ·  오버클럭 발열 %d%%" % roundi(weapon_heat)
	draw_string(font, Vector2(12, 20), dist_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, RED if out_of_range else (GOLD if overclock_enabled else MINT))
