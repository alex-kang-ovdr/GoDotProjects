class_name HosArenaMain
extends Node3D

## Playable 3D MOBA Arena binding HosMatchSim (20Hz headless core) to Godot 4.7.2 3D View + HUD.
## M5: GL-Compatibility WebGL2 custom shaders (FoW terrain, AoE splat telegraph, additive energy,
## stylized hero teamcolor/status), MultiMesh PAR_-style VFX director, procedural PCM16 SFX synth,
## and deterministic Zero-Bleed 6-hero switching (F1-F6) / Clean Reset (F9) / Audio Mute (M).

const HERO_HOTKEYS := [
	"vanguard",
	"ravager",
	"shadowblade",
	"arcanist",
	"luminary",
	"aegis",
]

var sim: HosMatchSim
var camera_rig: HosCameraRig
var hud: HosHud
var sfx_synth: HosSfxSynth
var vfx_director: HosVfxDirector

var _accum: float = 0.0
var _suppress_match_reset_event: bool = false
var _hero_nodes: Array[Node3D] = []
var _hero_hp_bars: Array[MeshInstance3D] = []
var _hero_sh_bars: Array[MeshInstance3D] = []
var _hero_mats: Array[ShaderMaterial] = []
var _hero_hit_flash: Array[float] = []
var _structure_nodes: Dictionary = {} # id -> Node3D
var _structure_hp_bars: Dictionary = {} # id -> MeshInstance3D
var _shrine_ring: MeshInstance3D
var _shrine_mat: ShaderMaterial
var _floor_mat: ShaderMaterial
var _hero_shader: Shader
var _splat_shader: Shader
var _fow_shader: Shader
var _minion_mm_order: MultiMeshInstance3D
var _minion_mm_chaos: MultiMeshInstance3D
var _proj_mm: MultiMeshInstance3D
var _globe_mm: MultiMeshInstance3D


func _ready() -> void:
	_hero_shader = load("res://shaders/hos_hero_teamcolor.gdshader") as Shader
	_splat_shader = load("res://shaders/hos_splat_telegraph.gdshader") as Shader
	_fow_shader = load("res://shaders/hos_fow_ground.gdshader") as Shader

	sim = HosMatchSim.new()
	sim.match_event.connect(_on_sim_event)

	sfx_synth = HosSfxSynth.new()
	sfx_synth.name = "SfxSynth"
	add_child(sfx_synth)

	vfx_director = HosVfxDirector.new()
	vfx_director.name = "VfxDirector"
	add_child(vfx_director)
	vfx_director.setup(sfx_synth)

	_build_environment()
	_build_battleground_meshes()
	_build_multimeshes()
	_build_hero_meshes()

	camera_rig = HosCameraRig.new()
	camera_rig.name = "CameraRig"
	add_child(camera_rig)
	camera_rig.setup(sim.rules, sim.bg)

	hud = HosHud.new()
	hud.name = "HUD"
	add_child(hud)
	hud.setup(sim)
	hud.talent_selected.connect(func(tier: int, tid: String) -> void: sim.pick_talent(0, tier, tid))
	hud.ping_requested.connect(func(kind: String, xz: Vector2) -> void: sim.issue_ping(0, kind, xz))
	hud.hero_switch_requested.connect(func(hid: String) -> void: switch_player_hero(hid))
	hud.clean_reset_requested.connect(func() -> void: clean_reset_match())
	hud.mute_toggled.connect(func() -> void: toggle_mute())
	hud.refresh(vfx_director.get_diagnostics(), sfx_synth.sound_enabled)


func switch_player_hero(hero_id: String) -> Dictionary:
	return clean_reset_match(hero_id)


func clean_reset_match(hero_id: String = "") -> Dictionary:
	var target_id := hero_id
	if target_id.is_empty():
		target_id = str(sim.heroes[0]["hero_id"]) if not sim.heroes.is_empty() else "arcanist"
	var report := vfx_director.reset_all("switch:" + target_id)
	if camera_rig != null:
		camera_rig.reset_shake()
	_accum = 0.0
	_suppress_match_reset_event = true
	sim.reset_match(target_id)
	_suppress_match_reset_event = false
	_rebuild_hero_meshes()
	if camera_rig != null and not sim.heroes.is_empty():
		camera_rig.focus_xz = Vector2(sim.heroes[0]["pos"])
		camera_rig._apply_transform()
	if hud != null:
		hud.reset_ui_cache()
		hud.refresh(vfx_director.get_diagnostics(), sfx_synth.sound_enabled)
	return report


func toggle_mute() -> bool:
	if sfx_synth == null:
		return false
	sfx_synth.sound_enabled = not sfx_synth.sound_enabled
	if not sfx_synth.sound_enabled:
		sfx_synth.stop_all()
	if hud != null:
		hud.refresh(vfx_director.get_diagnostics(), sfx_synth.sound_enabled)
	return sfx_synth.sound_enabled


func _on_sim_event(ev_type: String, payload: Dictionary) -> void:
	if vfx_director == null:
		return
	match ev_type:
		"ability_cast":
			vfx_director.spawn_ability_vfx(payload, true)
		"ping_issued":
			var p: Vector2 = payload.get("pos", Vector2.ZERO)
			vfx_director.spawn_ping_vfx(p, str(payload.get("kind", "Alert")), true)
		"hero_hit":
			var uid := int(payload.get("uid", -1))
			if uid >= 0 and uid < _hero_hit_flash.size():
				_hero_hit_flash[uid] = 1.0
			vfx_director.spawn_hit_spark(payload.get("pos", Vector2.ZERO), str(payload.get("kind", "ability")))
		"hero_killed":
			var v_pos: Vector2 = payload.get("pos", Vector2.ZERO)
			var v_team := int(payload.get("team", 0))
			vfx_director.spawn_kill_burst(v_pos, v_team, true)
		"fountain_used":
			vfx_director.spawn_fountain_vfx(payload.get("pos", Vector2.ZERO), true)
		"match_reset":
			if not _suppress_match_reset_event:
				vfx_director.reset_all("match_reset")
				if camera_rig != null:
					camera_rig.reset_shake()
				_rebuild_hero_meshes()
				if hud != null:
					hud.reset_ui_cache()


func _build_environment() -> void:
	var light := DirectionalLight3D.new()
	light.rotation_degrees = Vector3(-55.0, 25.0, 0.0)
	light.light_energy = 1.25
	add_child(light)

	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.06, 0.08, 0.12)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.55, 0.62, 0.74)
	e.ambient_light_energy = 0.78
	env.environment = e
	add_child(env)


func _make_mat(col: Color, unshaded: bool = false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	if unshaded:
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return m


func _make_bar_quad(width: float, height: float, col: Color) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var qm := BoxMesh.new()
	qm.size = Vector3(width, height, 0.06)
	mi.mesh = qm
	mi.material_override = _make_mat(col, true)
	return mi


func _build_battleground_meshes() -> void:
	var floor_mi := MeshInstance3D.new()
	floor_mi.name = "BattlegroundFloor"
	var pm := PlaneMesh.new()
	pm.size = Vector2(150.0, 82.0)
	floor_mi.mesh = pm
	if _fow_shader != null:
		_floor_mat = ShaderMaterial.new()
		_floor_mat.shader = _fow_shader
		_floor_mat.set_shader_parameter("sight_radius", 16.0)
		_floor_mat.set_shader_parameter("fow_darkness", 0.54)
		floor_mi.material_override = _floor_mat
	else:
		floor_mi.material_override = _make_mat(Color(0.14, 0.18, 0.15))
	add_child(floor_mi)

	for z_off in [-24.0, 24.0]:
		var lane_mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(112.0, 0.06, 7.5)
		lane_mi.mesh = bm
		lane_mi.position = Vector3(0.0, 0.03, z_off)
		lane_mi.material_override = _make_mat(Color(0.22, 0.22, 0.21))
		add_child(lane_mi)

	_shrine_ring = MeshInstance3D.new()
	_shrine_ring.name = "NexusShrineRing"
	var cap_r := float(sim.objective.get("capture_radius", 5.5))
	var spm := PlaneMesh.new()
	spm.size = Vector2(cap_r * 2.0, cap_r * 2.0)
	_shrine_ring.mesh = spm
	_shrine_ring.position = Vector3(0.0, 0.08, 0.0)
	if _splat_shader != null:
		_shrine_mat = ShaderMaterial.new()
		_shrine_mat.shader = _splat_shader
		_shrine_mat.set_shader_parameter("border_color", Color(0.35, 0.62, 0.85, 0.72))
		_shrine_mat.set_shader_parameter("fill_color", Color(0.18, 0.36, 0.55, 0.18))
		_shrine_mat.set_shader_parameter("progress", 0.15)
		_shrine_mat.set_shader_parameter("strobe_speed", 1.8)
		_shrine_mat.set_shader_parameter("life_fade", 1.0)
		_shrine_ring.material_override = _shrine_mat
	else:
		_shrine_ring.material_override = _make_mat(Color(0.35, 0.35, 0.45), true)
	add_child(_shrine_ring)

	for st in sim.structures:
		var root_s := Node3D.new()
		var rad := float(st["radius"])
		var kind := str(st["kind"])
		var h := 4.5 if kind == "core" else (3.2 if kind in ["fort", "keep"] else (2.4 if kind.begins_with("tower") else 1.5))
		var mi := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = rad * 0.85
		cyl.bottom_radius = rad
		cyl.height = h
		mi.mesh = cyl
		var base_col := Color(0.20, 0.50, 0.95) if int(st["team"]) == 0 else Color(0.90, 0.25, 0.25)
		if bool(st["is_fountain"]):
			base_col = Color(0.25, 0.92, 0.72) if int(st["team"]) == 0 else Color(0.95, 0.55, 0.25)
		mi.material_override = _make_mat(base_col)
		mi.position = Vector3(0.0, h * 0.5, 0.0)
		root_s.add_child(mi)

		# Structure world HP bar
		var hp_bar := _make_bar_quad(rad * 1.8, 0.26, Color(0.25, 0.85, 0.35) if int(st["team"]) == 0 else Color(0.95, 0.28, 0.25))
		hp_bar.position = Vector3(0.0, h + 0.8, 0.0)
		root_s.add_child(hp_bar)
		_structure_hp_bars[str(st["id"])] = hp_bar

		var p: Vector2 = st["pos"]
		root_s.position = Vector3(p.x, 0.0, p.y)
		add_child(root_s)
		_structure_nodes[str(st["id"])] = root_s


func _build_multimeshes() -> void:
	_minion_mm_order = _create_mm(128, Color(0.35, 0.70, 1.0), 0.55, 1.1)
	_minion_mm_chaos = _create_mm(128, Color(1.0, 0.40, 0.35), 0.55, 1.1)
	_proj_mm = _create_mm(64, Color(1.0, 0.88, 0.25), 0.35, 0.35, true)
	_globe_mm = _create_mm(32, Color(0.25, 1.0, 0.45), 0.40, 0.40, true)


func _create_mm(max_cnt: int, col: Color, rad: float, height: float, is_sphere: bool = false) -> MultiMeshInstance3D:
	var mmi := MultiMeshInstance3D.new()
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.instance_count = max_cnt
	mm.visible_instance_count = 0
	if is_sphere:
		var sm := SphereMesh.new()
		sm.radius = rad
		sm.height = rad * 2.0
		mm.mesh = sm
	else:
		var cm := CapsuleMesh.new()
		cm.radius = rad
		cm.height = height
		mm.mesh = cm
	mmi.multimesh = mm
	mmi.material_override = _make_mat(col, is_sphere)
	add_child(mmi)
	return mmi


func _rebuild_hero_meshes() -> void:
	for n in _hero_nodes:
		if is_instance_valid(n):
			n.free()
	_hero_nodes.clear()
	_hero_hp_bars.clear()
	_hero_sh_bars.clear()
	_hero_mats.clear()
	_hero_hit_flash.clear()
	_build_hero_meshes()


func _build_hero_meshes() -> void:
	for h in sim.heroes:
		var root_n := Node3D.new()
		root_n.name = "Hero_%d_%s" % [int(h["uid"]), str(h["hero_id"])]
		var body := MeshInstance3D.new()
		var cap := CapsuleMesh.new()
		cap.radius = float(h["runtime"].get("radius", 0.75)) * 0.8
		cap.height = 2.0
		body.mesh = cap
		body.position = Vector3(0.0, 1.0, 0.0)

		var base_c := Color.html(str(h["color"]))
		var team_c := Color(0.18, 0.96, 0.45) if bool(h["is_player"]) else (Color(0.24, 0.62, 1.0) if int(h["team"]) == 0 else Color(0.98, 0.25, 0.25))
		var hmat: ShaderMaterial = null
		if _hero_shader != null:
			hmat = ShaderMaterial.new()
			hmat.shader = _hero_shader
			hmat.set_shader_parameter("base_color", base_c)
			hmat.set_shader_parameter("team_color", team_c)
			hmat.set_shader_parameter("fresnel_strength", 0.75 if bool(h["is_player"]) else 0.50)
			hmat.set_shader_parameter("hit_flash", 0.0)
			hmat.set_shader_parameter("unstoppable_glow", 0.0)
			hmat.set_shader_parameter("stealth_alpha", 1.0)
			body.material_override = hmat
		else:
			body.material_override = _make_mat(base_c)
		_hero_mats.append(hmat)
		_hero_hit_flash.append(0.0)
		root_n.add_child(body)

		var ring := MeshInstance3D.new()
		var rm := CylinderMesh.new()
		rm.top_radius = float(h["runtime"].get("radius", 0.75)) * 1.15
		rm.bottom_radius = rm.top_radius
		rm.height = 0.08
		ring.mesh = rm
		ring.position = Vector3(0.0, 0.05, 0.0)
		ring.material_override = _make_mat(team_c, true)
		root_n.add_child(ring)

		# Floating 3D Health + Shield Bars
		var hp_col := Color(0.22, 0.95, 0.35) if bool(h["is_player"]) else (Color(0.30, 0.72, 1.0) if int(h["team"]) == 0 else Color(0.98, 0.28, 0.25))
		var hp_bar := _make_bar_quad(2.0, 0.24, hp_col)
		hp_bar.position = Vector3(0.0, 2.75, 0.0)
		root_n.add_child(hp_bar)
		_hero_hp_bars.append(hp_bar)

		var sh_bar := _make_bar_quad(2.0, 0.14, Color(0.90, 0.96, 1.0))
		sh_bar.position = Vector3(0.0, 3.00, 0.0)
		sh_bar.visible = false
		root_n.add_child(sh_bar)
		_hero_sh_bars.append(sh_bar)

		add_child(root_n)
		_hero_nodes.append(root_n)


func _unhandled_input(event: InputEvent) -> void:
	if sim == null:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		match event.keycode:
			KEY_F1:
				switch_player_hero(HERO_HOTKEYS[0])
				return
			KEY_F2:
				switch_player_hero(HERO_HOTKEYS[1])
				return
			KEY_F3:
				switch_player_hero(HERO_HOTKEYS[2])
				return
			KEY_F4:
				switch_player_hero(HERO_HOTKEYS[3])
				return
			KEY_F5:
				switch_player_hero(HERO_HOTKEYS[4])
				return
			KEY_F6:
				switch_player_hero(HERO_HOTKEYS[5])
				return
			KEY_F9:
				clean_reset_match()
				return
			KEY_M:
				toggle_mute()
				return

	if sim.game_over:
		return
	if event is InputEventMouseMotion and hud.ping_wheel_active:
		hud.update_ping_wheel(event.position)
	elif event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_RIGHT:
			var xz := camera_rig.screen_to_ground_xz(event.position)
			if not sim.use_healing_fountain(0):
				sim.issue_move(0, xz)
	elif event is InputEventKey:
		if event.keycode == KEY_G:
			var mpos := get_viewport().get_mouse_position()
			if event.pressed and not event.echo:
				hud.open_ping_wheel(mpos, camera_rig.screen_to_ground_xz(mpos))
			elif not event.pressed and hud.ping_wheel_active:
				hud.close_and_emit_ping(mpos)
			return
		if event.pressed and not event.echo:
			var mouse_xz := camera_rig.screen_to_ground_xz(get_viewport().get_mouse_position())
			match event.keycode:
				KEY_Q: sim.cast_ability(0, "Q", mouse_xz)
				KEY_W: sim.cast_ability(0, "W", mouse_xz)
				KEY_E: sim.cast_ability(0, "E", mouse_xz)
				KEY_R: sim.cast_ability(0, "R", mouse_xz)
				KEY_Z: sim.issue_mount(0)
				KEY_B: sim.issue_hearthstone(0)
				KEY_L: camera_rig.locked_to_hero = not camera_rig.locked_to_hero
				KEY_1: hud.pick_talent_by_hotkey(0)
				KEY_2: hud.pick_talent_by_hotkey(1)
				KEY_3: hud.pick_talent_by_hotkey(2)


func _physics_process(delta: float) -> void:
	if sim == null:
		return
	_accum += minf(delta, 0.25)
	while _accum >= sim.dt:
		_accum -= sim.dt
		sim.step(1)
	_sync_views(delta)


func _sync_views(delta: float) -> void:
	for i in range(sim.heroes.size()):
		if i >= _hero_nodes.size():
			break
		var h: Dictionary = sim.heroes[i]
		var n: Node3D = _hero_nodes[i]
		n.visible = bool(h["alive"])
		var p: Vector2 = h["pos"]
		n.position = Vector3(p.x, 0.0, p.y)
		if bool(h["alive"]):
			var hp_r := clampf(float(h["hp"]) / maxf(float(h["max_hp"]), 1.0), 0.02, 1.0)
			_hero_hp_bars[i].scale = Vector3(hp_r, 1.0, 1.0)
			var sh := float(h["shield"])
			_hero_sh_bars[i].visible = sh > 1.0
			if sh > 1.0:
				_hero_sh_bars[i].scale = Vector3(clampf(sh / maxf(float(h["max_hp"]), 1.0), 0.05, 1.0), 1.0, 1.0)

			# Update hero teamcolor / hit_flash / defense status shader
			if i < _hero_hit_flash.size():
				_hero_hit_flash[i] = maxf(0.0, _hero_hit_flash[i] - delta * 4.5)
			var hmat: ShaderMaterial = _hero_mats[i] if i < _hero_mats.size() else null
			if hmat != null:
				var def_flags := 0
				for b in h.get("buffs", []):
					if str(b.get("kind", "")) == "def":
						def_flags |= int(b.get("flag", 0))
				var is_gold := (def_flags & (HosCombat.DEF_UNSTOPPABLE | HosCombat.DEF_PROTECTED | HosCombat.DEF_INVULNERABLE)) != 0
				var is_evade := (def_flags & HosCombat.DEF_EVASION) != 0
				hmat.set_shader_parameter("hit_flash", _hero_hit_flash[i])
				hmat.set_shader_parameter("unstoppable_glow", 1.0 if is_gold else 0.0)
				hmat.set_shader_parameter("stealth_alpha", 0.55 if is_evade else 1.0)

	for st in sim.structures:
		var sid := str(st["id"])
		var sn: Node3D = _structure_nodes.get(sid)
		if sn != null:
			sn.visible = bool(st["alive"])
		var sbar: MeshInstance3D = _structure_hp_bars.get(sid)
		if sbar != null and bool(st["alive"]):
			var r := clampf(float(st["hp"]) / maxf(float(st["max_hp"]), 1.0), 0.02, 1.0)
			sbar.scale = Vector3(r, 1.0, 1.0)

	# Step isolated 3D VFX Director + camera shake
	if vfx_director != null:
		var shake := vfx_director.step_vfx(delta)
		if camera_rig != null:
			camera_rig.shake_offset = shake

	# Update Shrine Splat Telegraph Shader
	if _shrine_mat != null:
		var ost := str(sim.objective.get("state", "idle"))
		if ost == "active":
			var cap_d := maxf(1.0, float(sim.objective.get("capture_duration", 12.0)))
			var prog: Array = sim.objective.get("progress", [0.0, 0.0])
			var p0 := float(prog[0]) / cap_d
			var p1 := float(prog[1]) / cap_d
			var lead_order := p0 >= p1
			var bcol := Color(0.25, 0.90, 1.0, 1.0) if lead_order else Color(1.0, 0.30, 0.24, 1.0)
			var fcol := Color(0.98, 0.84, 0.22, 0.42) if maxf(p0, p1) < 0.05 else Color(bcol.r, bcol.g, bcol.b, 0.44)
			_shrine_mat.set_shader_parameter("border_color", bcol if maxf(p0, p1) >= 0.05 else Color(1.0, 0.88, 0.25, 1.0))
			_shrine_mat.set_shader_parameter("fill_color", fcol)
			_shrine_mat.set_shader_parameter("progress", clampf(maxf(p0, p1), 0.14, 1.0))
			_shrine_mat.set_shader_parameter("strobe_speed", 6.8)
		elif ost == "preview":
			_shrine_mat.set_shader_parameter("border_color", Color(1.0, 0.62, 0.18, 0.95))
			_shrine_mat.set_shader_parameter("fill_color", Color(0.95, 0.46, 0.12, 0.28))
			_shrine_mat.set_shader_parameter("progress", 0.35)
			_shrine_mat.set_shader_parameter("strobe_speed", 4.8)
		else:
			_shrine_mat.set_shader_parameter("border_color", Color(0.35, 0.62, 0.85, 0.65))
			_shrine_mat.set_shader_parameter("fill_color", Color(0.18, 0.36, 0.55, 0.16))
			_shrine_mat.set_shader_parameter("progress", 0.12)
			_shrine_mat.set_shader_parameter("strobe_speed", 1.8)

	var o_cnt := 0
	var c_cnt := 0
	for m in sim.minions:
		if not m["alive"]:
			continue
		var p: Vector2 = m["pos"]
		var scale_f := 2.4 if str(m["kind"]) == "boss_pusher" else (1.4 if str(m["kind"]) == "catapult" else 1.0)
		var xf := Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * scale_f), Vector3(p.x, 0.55 * scale_f, p.y))
		if int(m["team"]) == 0 and o_cnt < 128:
			_minion_mm_order.multimesh.set_instance_transform(o_cnt, xf)
			o_cnt += 1
		elif int(m["team"]) == 1 and c_cnt < 128:
			_minion_mm_chaos.multimesh.set_instance_transform(c_cnt, xf)
			c_cnt += 1
	_minion_mm_order.multimesh.visible_instance_count = o_cnt
	_minion_mm_chaos.multimesh.visible_instance_count = c_cnt

	var p_cnt := mini(sim.projectiles.size(), 64)
	for i in range(p_cnt):
		var pr: Vector2 = sim.projectiles[i]["pos"]
		_proj_mm.multimesh.set_instance_transform(i, Transform3D(Basis.IDENTITY, Vector3(pr.x, 1.0, pr.y)))
	_proj_mm.multimesh.visible_instance_count = p_cnt

	var g_cnt := mini(sim.regen_globes.size(), 32)
	for i in range(g_cnt):
		var gp: Vector2 = sim.regen_globes[i]["pos"]
		_globe_mm.multimesh.set_instance_transform(i, Transform3D(Basis.IDENTITY, Vector3(gp.x, 0.6, gp.y)))
	_globe_mm.multimesh.visible_instance_count = g_cnt

	if not sim.heroes.is_empty():
		var ph_pos := Vector2(sim.heroes[0]["pos"])
		if _floor_mat != null:
			_floor_mat.set_shader_parameter("hero_world_pos", Vector3(ph_pos.x, 0.0, ph_pos.y))
		camera_rig.update_camera(delta, ph_pos)
	var diag := vfx_director.get_diagnostics() if vfx_director != null else {}
	var snd := sfx_synth.sound_enabled if sfx_synth != null else true
	hud.refresh(diag, snd)
