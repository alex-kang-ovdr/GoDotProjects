extends Node3D

# Main scene orchestrator for SuperSmash | Over Smash × MotionStudio.
# Wires authoritative CombatSim to StageBuilder, FighterRig (with NM/Kawaii/ezCloth),
# SmashCamera, VfxSfx, projectile/vortex meshes, HUD, and optional --capture CLI hook.

const CombatSim = preload("res://scripts/combat_sim.gd")
const StageBuilder = preload("res://scripts/stage_builder.gd")
const FighterRig = preload("res://scripts/fighter_rig.gd")
const SmashCamera = preload("res://scripts/smash_camera.gd")
const VfxSfx = preload("res://scripts/vfx_sfx.gd")
const Hud = preload("res://scripts/hud.gd")

const MODES := ["brawl", "duel", "nm_lab"]

var sim := CombatSim.new()
var stage := StageBuilder.new()
var cam := SmashCamera.new()
var vfx := VfxSfx.new()
var hud := Hud.new()

var _rig_container := Node3D.new()
var _fx_container := Node3D.new()
var _rigs: Array[FighterRig] = []
var _proj_nodes: Array[MeshInstance3D] = []
var _vortex_nodes: Array[MeshInstance3D] = []
var _mode_idx := 0
var _accum := 0.0

var nm_enabled := true
var kawaii_enabled := true
var ezcloth_enabled := true
var _capture_dir := ""
var _capture_frame := 0
var _capture_stage := 0

var _prev_jump := false
var _prev_drop := false
var _prev_attack := false
var _prev_heavy := false
var _prev_dodge := false
var _prev_float := false
var _prev_ult := false

func _ready() -> void:
	_parse_args()
	add_child(stage)
	add_child(_rig_container)
	add_child(_fx_container)
	add_child(cam)
	add_child(vfx)
	add_child(hud)

	hud.toggle_nm_pressed.connect(func(on): _set_nm(on))
	hud.toggle_kawaii_pressed.connect(func(on): _set_kawaii(on))
	hud.toggle_ezcloth_pressed.connect(func(on): _set_ezcloth(on))
	hud.tuning_changed.connect(_on_tuning_changed)
	hud.mode_switch_pressed.connect(_cycle_mode)
	hud.weapon_cycle_pressed.connect(_cycle_p1_weapon)
	hud.rematch_pressed.connect(_restart_match)

	var ok := sim.load_data("res://data")
	assert(ok, "Failed to load SuperSmash data/*.json")
	stage.build(sim.stage_data)

	var providers := _discover_providers()
	var plist := PackedStringArray()
	for p in providers:
		plist.append("%s (v%d)" % [str(p.get("label", p.get("id", "?"))), int(p.get("api", 1))])
	hud.set_providers_text("Registered: " + (", ".join(plist) if not plist.is_empty() else "none"))

	_start_mode(MODES[_mode_idx], _capture_dir != "")

func _parse_args() -> void:
	var args := OS.get_cmdline_user_args()
	for i in args.size():
		if args[i] == "--capture" and i + 1 < args.size():
			_capture_dir = args[i + 1]
			DirAccess.make_dir_recursive_absolute(_capture_dir)

func _discover_providers() -> Array[Dictionary]:
	var found: Array[Dictionary] = []
	var seen := {}
	for node in get_tree().get_nodes_in_group("motion_studio_features"):
		if not node.has_method("describe"):
			continue
		var info: Dictionary = node.describe()
		if int(info.get("api", 0)) != 1:
			continue
		var pid := str(info.get("id", ""))
		if pid == "" or seen.has(pid):
			continue
		seen[pid] = true
		found.append(info)
	found.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		return int(a.get("priority", 99)) < int(b.get("priority", 99))
	)
	return found

func _start_mode(new_mode: String, skip_intro := false) -> void:
	sim.start_match(new_mode, 488814, skip_intro)
	for c in _rig_container.get_children():
		c.queue_free()
	_rigs.clear()
	for f in sim.fighters:
		var rig := FighterRig.new()
		_rig_container.add_child(rig)
		rig.setup(int(f.id), f.color as Color, sim.weapon_by_key, str(f.weapon))
		rig.nm_enabled = nm_enabled
		rig.kawaii_enabled = kawaii_enabled
		rig.ezcloth_enabled = ezcloth_enabled
		_rigs.append(rig)
	hud.setup_cards(sim.fighters)
	hud.show_banner("NM LAB" if new_mode == "nm_lab" else ("DUEL!" if new_mode == "duel" else "SMASH!"), 1.0)

func _restart_match() -> void:
	_start_mode(MODES[_mode_idx], true)

func _cycle_mode() -> void:
	_mode_idx = (_mode_idx + 1) % MODES.size()
	_start_mode(MODES[_mode_idx], true)

func _cycle_p1_weapon() -> void:
	var wk := sim.cycle_weapon(0, true)
	if wk != "":
		hud.show_banner(wk.to_upper(), 0.75)

func _set_nm(on: bool) -> void:
	nm_enabled = on
	for r in _rigs:
		r.nm_enabled = on
	hud.set_toggles(nm_enabled, kawaii_enabled, ezcloth_enabled)

func _set_kawaii(on: bool) -> void:
	kawaii_enabled = on
	for r in _rigs:
		r.kawaii_enabled = on
	hud.set_toggles(nm_enabled, kawaii_enabled, ezcloth_enabled)

func _set_ezcloth(on: bool) -> void:
	ezcloth_enabled = on
	for r in _rigs:
		r.ezcloth_enabled = on
	hud.set_toggles(nm_enabled, kawaii_enabled, ezcloth_enabled)

func _on_tuning_changed(key: String, value: float) -> void:
	for r in _rigs:
		r.graph.tuning[key] = value
	if key == "parry_window" and sim.rules.has("guard"):
		sim.rules.guard["parry_window_seconds"] = value

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		match event.keycode:
			KEY_F1: _cycle_mode()
			KEY_R: _restart_match()
			KEY_TAB, KEY_Q: _cycle_p1_weapon()
			KEY_G: hud.toggle_inspector()
			KEY_N: _set_nm(not nm_enabled)
			KEY_B: _set_kawaii(not kawaii_enabled)
			KEY_C: _set_ezcloth(not ezcloth_enabled)
			KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6, KEY_7, KEY_8, KEY_9:
				var idx := int(event.keycode - KEY_1)
				if idx < sim.weapon_order.size():
					sim.swap_weapon(0, sim.weapon_order[idx], true)
					hud.show_banner(sim.weapon_order[idx].to_upper(), 0.70)

func _sample_player_input() -> Dictionary:
	var move := 0.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): move -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): move += 1.0
	var jump_now := Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_SPACE) or Input.is_key_pressed(KEY_UP)
	var drop_now := Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN)
	var atk_now := Input.is_key_pressed(KEY_J) or Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)
	var hvy_now := Input.is_key_pressed(KEY_K) or Input.is_mouse_button_pressed(MOUSE_BUTTON_RIGHT)
	var dodge_now := Input.is_key_pressed(KEY_L) or Input.is_key_pressed(KEY_SHIFT)
	var float_now := Input.is_key_pressed(KEY_O)
	var guard_now := Input.is_key_pressed(KEY_U) or Input.is_key_pressed(KEY_E)
	var ult_now := Input.is_key_pressed(KEY_I) or Input.is_key_pressed(KEY_F)

	var out := {
		"move": move,
		"jump": jump_now and not _prev_jump,
		"drop": drop_now and not _prev_drop,
		"attack": atk_now and not _prev_attack,
		"heavy": hvy_now and not _prev_heavy,
		"dodge": dodge_now and not _prev_dodge,
		"float": float_now and not _prev_float,
		"guard": guard_now,
		"ult": ult_now and not _prev_ult,
	}
	_prev_jump = jump_now
	_prev_drop = drop_now
	_prev_attack = atk_now
	_prev_heavy = hvy_now
	_prev_dodge = dodge_now
	_prev_float = float_now
	_prev_ult = ult_now
	return out

func _physics_process(dt: float) -> void:
	_accum += dt
	var inp := _sample_player_input()
	if _capture_dir != "":
		inp = _capture_script_input()
	while _accum >= CombatSim.FIXED_DT:
		_accum -= CombatSim.FIXED_DT
		sim.step(CombatSim.FIXED_DT, inp)
		inp = {"move": inp.move, "guard": inp.guard}

	_drain_events()
	for i in mini(_rigs.size(), sim.fighters.size()):
		_rigs[i].sync(sim.fighters[i], dt)
	_sync_projectiles_and_vortices()
	stage.sync_pickups(sim.pickups, dt)
	cam.update_frame(sim.fighters, sim.mode, dt)

	var tel_idx := 1 if (sim.mode == "nm_lab" and _rigs.size() > 1) else 0
	var p1_tel := _rigs[tel_idx].telemetry() if not _rigs.is_empty() else {}
	hud.sync(sim.mode, sim.round_time, sim.match_state, sim.intro_timer, sim.fighters, p1_tel, dt)

func _process(_dt: float) -> void:
	if _capture_dir != "":
		_tick_capture()

func _capture_script_input() -> Dictionary:
	if _capture_stage == 0:
		return {"move": 1.0 if _capture_frame < 28 else 0.0, "attack": _capture_frame == 28 or _capture_frame == 42, "ult": _capture_frame == 55, "guard": false}
	return {"move": 0.0, "guard": false}

func _tick_capture() -> void:
	_capture_frame += 1
	if _capture_stage == 0:
		if _capture_frame == 52 and sim.fighters.size() > 0:
			sim.fighters[0].ult = 100.0
		if _capture_frame == 68:
			_save_shot("supersmash_brawl_combat.png")
			_capture_stage = 1
			_capture_frame = 0
			_start_mode("nm_lab", true)
			hud.set_inspector_open(true)
			sim.fighters[1].guarding = true
			sim.fighters[1].guard_meter = 18.0
	elif _capture_stage == 1:
		if _capture_frame == 12:
			sim.fighters[0].invuln_timer = 0.0
			sim.fighters[1].invuln_timer = 0.0
			sim.fighters[1].guard_press_time = -10.0
			sim.fighters[1].facing = -1
			sim.apply_direct_hit(0, 1, 20.0, 220.0, true, 0.0, false, 1)
			hud.show_banner("GUARD BREAK!", 1.2)
		if _capture_frame == 20:
			_save_shot("supersmash_nm_inspector.png")
			print("CAPTURE_OK:" + _capture_dir)
			get_tree().quit(0)

func _save_shot(filename: String) -> void:
	var img := get_viewport().get_texture().get_image()
	if img != null:
		img.save_png(_capture_dir.path_join(filename))

func _drain_events() -> void:
	for ev in sim.events:
		vfx.handle_event(ev, sim.fighters)
		var t := str(ev.get("type", ""))
		if t == "hit":
			var tid := int(ev.get("target", -1))
			if tid >= 0 and tid < _rigs.size():
				_rigs[tid].trigger_nm_hit(int(ev.get("dir", 1)), float(ev.get("strength", 0.8)), false)
			cam.add_shake(0.45 if bool(ev.get("heavy", false)) or bool(ev.get("ult", false)) else 0.16)
		elif t == "guard_hit":
			var tid := int(ev.get("target", -1))
			if tid >= 0 and tid < _rigs.size():
				_rigs[tid].trigger_nm_hit(int(ev.get("dir", 1)), float(ev.get("strength", 0.35)), true)
			cam.add_shake(0.10)
		elif t == "guard_break":
			var tid := int(ev.get("target", -1))
			if tid >= 0 and tid < _rigs.size():
				_rigs[tid].trigger_nm_hit(int(ev.get("dir", 1)), 1.35, false)
			cam.add_shake(0.62)
			hud.show_banner("GUARD BREAK!", 1.1)
		elif t == "just_parry":
			cam.add_shake(0.32)
			hud.show_banner("JUST PARRY!", 0.95)
		elif t == "ultimate_start":
			cam.add_shake(0.55)
			hud.show_banner("ULTIMATE!", 1.1)
		elif t == "katana_echo":
			var fid := int(ev.get("fighter", -1))
			if fid >= 0 and fid < _rigs.size():
				_rigs[fid].trigger_katana_echo(bool(ev.get("is_draw", false)))
		elif t == "ko":
			cam.add_shake(0.75)
			hud.show_banner("K.O.!", 1.2)
	sim.events.clear()

func _sync_projectiles_and_vortices() -> void:
	while _proj_nodes.size() < sim.projectiles.size():
		var m := MeshInstance3D.new()
		var sp := SphereMesh.new()
		sp.radius = 0.24
		sp.height = 0.48
		m.mesh = sp
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color("fde047")
		mat.emission_enabled = true
		mat.emission = Color("f59e0b")
		mat.emission_energy_multiplier = 2.6
		m.material_override = mat
		_fx_container.add_child(m)
		_proj_nodes.append(m)
	for i in _proj_nodes.size():
		_proj_nodes[i].visible = i < sim.projectiles.size()
		if _proj_nodes[i].visible:
			var p: Dictionary = sim.projectiles[i]
			_proj_nodes[i].position = Vector3(p.pos.x, p.pos.y, 0.0)
			var s := float(p.radius) * 3.0
			_proj_nodes[i].scale = Vector3(s, s * 0.65, s * 0.65)

	while _vortex_nodes.size() < sim.vortices.size():
		var m := MeshInstance3D.new()
		var tm := TorusMesh.new()
		tm.inner_radius = 0.55
		tm.outer_radius = 0.95
		m.mesh = tm
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color("a78bfa")
		mat.emission_enabled = true
		mat.emission = Color("7c3aed")
		mat.emission_energy_multiplier = 3.0
		m.material_override = mat
		_fx_container.add_child(m)
		_vortex_nodes.append(m)
	for i in _vortex_nodes.size():
		_vortex_nodes[i].visible = i < sim.vortices.size()
		if _vortex_nodes[i].visible:
			var v: Dictionary = sim.vortices[i]
			_vortex_nodes[i].position = Vector3(v.pos.x, v.pos.y, 0.0)
			_vortex_nodes[i].rotation.y += 0.25
