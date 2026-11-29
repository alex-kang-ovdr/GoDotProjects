class_name HosArenaMain
extends Node3D

## Playable 3D MOBA Arena binding HosMatchSim (20Hz headless core) to Godot 4.7.2 3D View + HUD.
## Includes M2.5 floating 3D HP/Shield bars, ground AoE/Ping VFX rings, and 5-way Ping Wheel.

var sim: HosMatchSim
var camera_rig: HosCameraRig
var hud: HosHud

var _accum: float = 0.0
var _hero_nodes: Array[Node3D] = []
var _hero_hp_bars: Array[MeshInstance3D] = []
var _hero_sh_bars: Array[MeshInstance3D] = []
var _structure_nodes: Dictionary = {} # id -> Node3D
var _structure_hp_bars: Dictionary = {} # id -> MeshInstance3D
var _shrine_ring: MeshInstance3D
var _minion_mm_order: MultiMeshInstance3D
var _minion_mm_chaos: MultiMeshInstance3D
var _proj_mm: MultiMeshInstance3D
var _globe_mm: MultiMeshInstance3D
var _vfx_rings: Array[Dictionary] = [] # [{ node: MeshInstance3D, rem: float, dur: float, max_r: float }]


func _ready() -> void:
	sim = HosMatchSim.new()
	sim.match_event.connect(_on_sim_event)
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
	hud.refresh()


func _on_sim_event(ev_type: String, payload: Dictionary) -> void:
	if ev_type == "ability_cast":
		var tgt: Vector2 = payload.get("target", Vector2.ZERO)
		var rad := maxf(1.2, float(payload.get("radius", 2.0)))
		var uid := int(payload.get("uid", 0))
		var col := Color(0.35, 0.78, 1.0) if (uid < sim.heroes.size() and int(sim.heroes[uid]["team"]) == 0) else Color(1.0, 0.35, 0.30)
		_spawn_ring_vfx(tgt, rad, col, 0.45)
	elif ev_type == "ping_issued":
		var p: Vector2 = payload.get("pos", Vector2.ZERO)
		_spawn_ring_vfx(p, 2.8, Color(1.0, 0.90, 0.25), 1.2)


func _spawn_ring_vfx(pos_xz: Vector2, max_rad: float, col: Color, dur: float) -> void:
	if _vfx_rings.size() > 24:
		var old: Dictionary = _vfx_rings.pop_front()
		if is_instance_valid(old["node"]):
			(old["node"] as Node).queue_free()
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 1.0
	cm.bottom_radius = 1.0
	cm.height = 0.08
	mi.mesh = cm
	mi.material_override = _make_mat(col, true)
	mi.position = Vector3(pos_xz.x, 0.12, pos_xz.y)
	mi.scale = Vector3(0.3, 1.0, 0.3)
	add_child(mi)
	_vfx_rings.append({ "node": mi, "rem": dur, "dur": dur, "max_r": max_rad })


func _build_environment() -> void:
	var light := DirectionalLight3D.new()
	light.rotation_degrees = Vector3(-55.0, 25.0, 0.0)
	light.light_energy = 1.2
	add_child(light)

	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.07, 0.09, 0.13)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.55, 0.62, 0.72)
	e.ambient_light_energy = 0.75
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
	var pm := PlaneMesh.new()
	pm.size = Vector2(150.0, 82.0)
	floor_mi.mesh = pm
	floor_mi.material_override = _make_mat(Color(0.14, 0.18, 0.15))
	add_child(floor_mi)

	for z_off in [-24.0, 24.0]:
		var lane_mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(112.0, 0.06, 7.5)
		lane_mi.mesh = bm
		lane_mi.position = Vector3(0.0, 0.03, z_off)
		lane_mi.material_override = _make_mat(Color(0.24, 0.23, 0.20))
		add_child(lane_mi)

	_shrine_ring = MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = float(sim.objective.get("capture_radius", 5.5))
	cm.bottom_radius = cm.top_radius
	cm.height = 0.14
	_shrine_ring.mesh = cm
	_shrine_ring.position = Vector3(0.0, 0.07, 0.0)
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
		body.material_override = _make_mat(Color.html(str(h["color"])))
		root_n.add_child(body)

		var ring := MeshInstance3D.new()
		var rm := CylinderMesh.new()
		rm.top_radius = float(h["runtime"].get("radius", 0.75)) * 1.15
		rm.bottom_radius = rm.top_radius
		rm.height = 0.08
		ring.mesh = rm
		ring.position = Vector3(0.0, 0.05, 0.0)
		var rcol := Color(0.15, 0.95, 0.40) if bool(h["is_player"]) else (Color(0.25, 0.60, 1.0) if int(h["team"]) == 0 else Color(0.95, 0.25, 0.25))
		ring.material_override = _make_mat(rcol, true)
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
	if sim == null or sim.game_over:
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

	for st in sim.structures:
		var sid := str(st["id"])
		var sn: Node3D = _structure_nodes.get(sid)
		if sn != null:
			sn.visible = bool(st["alive"])
		var sbar: MeshInstance3D = _structure_hp_bars.get(sid)
		if sbar != null and bool(st["alive"]):
			var r := clampf(float(st["hp"]) / maxf(float(st["max_hp"]), 1.0), 0.02, 1.0)
			sbar.scale = Vector3(r, 1.0, 1.0)

	# Update transient VFX rings
	var kept_vfx: Array[Dictionary] = []
	for v in _vfx_rings:
		v["rem"] = float(v["rem"]) - delta
		var mi: MeshInstance3D = v["node"]
		if float(v["rem"]) <= 0.0:
			if is_instance_valid(mi):
				mi.queue_free()
		else:
			var t := 1.0 - (float(v["rem"]) / maxf(float(v["dur"]), 0.01))
			var cur_r := lerpf(0.35, float(v["max_r"]), t)
			mi.scale = Vector3(cur_r, 1.0, cur_r)
			kept_vfx.append(v)
	_vfx_rings = kept_vfx

	if _shrine_ring != null:
		var ost := str(sim.objective.get("state", "idle"))
		var mat := _shrine_ring.material_override as StandardMaterial3D
		if mat != null:
			mat.albedo_color = Color(0.98, 0.82, 0.20) if ost == "active" else (Color(0.95, 0.55, 0.18) if ost == "preview" else Color(0.32, 0.36, 0.45))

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
		camera_rig.update_camera(delta, Vector2(sim.heroes[0]["pos"]))
	hud.refresh()
