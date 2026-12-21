extends Node3D

# Articulated 17-bone ODA-proportioned fighter rig with:
# - Procedural 3D weapons built from data/weapons.json (all 13 Over Smash weapons)
# - motion_studio_core: MotionGraphRuntime (DuelImpact + KatanaEcho + crossfade)
# - motion_studio_nm: 16-RigidBody3D PD ragdoll + 120Hz active footstep + foot contact rings
# - motion_studio_kawaii: damped spring bone chains (headband ribbon + katana tassel)
# - motion_studio_ezcloth: Phase P Verlet cloth cape/sash mesh

const OdaMotion = preload("res://addons/motion_studio_core/oda_motion.gd")
const MotionGraphRuntime = preload("res://addons/motion_studio_core/motion_graph_runtime.gd")
const NMFullBody = preload("res://addons/motion_studio_nm/runtime/full_body.gd")
const NMBalance = preload("res://addons/motion_studio_nm/runtime/balance.gd")
const NMFootContact = preload("res://addons/motion_studio_nm/runtime/foot_contact.gd")
const KawaiiChain = preload("res://addons/motion_studio_kawaii/runtime/bone_chain.gd")
const EzCloth = preload("res://addons/motion_studio_ezcloth/runtime/cloth.gd")

const SEGMENTS := [
	["LowerTorso", "UpperTorso01", 0.14],
	["UpperTorso01", "UpperTorso02", 0.16],
	["UpperTorso02", "Head", 0.085],
	["Head", "Crown", 0.145],
	["LeftUpperArm", "LeftLowerArm", 0.056],
	["LeftLowerArm", "LeftHand", 0.048],
	["RightUpperArm", "RightLowerArm", 0.056],
	["RightLowerArm", "RightHand", 0.048],
	["LeftUpperLeg", "LeftLowerLeg", 0.072],
	["LeftLowerLeg", "LeftFoot", 0.056],
	["LeftFoot", "LeftToe", 0.045],
	["RightUpperLeg", "RightLowerLeg", 0.072],
	["RightLowerLeg", "RightFoot", 0.056],
	["RightFoot", "RightToe", 0.045],
]

var fighter_id := 0
var team_color := Color("38bdf8")
var weapon_key := "Katana"

var graph := MotionGraphRuntime.new()
var nm_body: NMFullBody
var nm_balance := NMBalance.new()
var nm_contact := NMFootContact.new()
var kawaii_headband := KawaiiChain.new()
var kawaii_tassel := KawaiiChain.new()
var ez_cape := EzCloth.new()

var nm_enabled := true
var kawaii_enabled := true
var ezcloth_enabled := true

var _segment_nodes: Dictionary = {}
var _visor_node: MeshInstance3D
var _guard_dome: MeshInstance3D
var _status_aura: MeshInstance3D
var _foot_rings: Array[MeshInstance3D] = []
var _weapon_root: Node3D
var _left_weapon_root: Node3D
var _kawaii_mesh: MeshInstance3D
var _cape_mesh: MeshInstance3D
var _cape_im: ImmediateMesh
var _kawaii_im: ImmediateMesh
var _cape_cols := 5
var _cape_rows := 6
var _pose: Dictionary = {}
var _weapons_by_key: Dictionary = {}
var _time := 0.0
var _last_nm_peak := 0.0
var _nm_ready := false
var _last_facing := 1

func setup(id: int, col: Color, w_map: Dictionary, init_weapon: String) -> void:
	fighter_id = id
	team_color = col
	_weapons_by_key = w_map
	weapon_key = init_weapon
	_pose = OdaMotion.default_oda_rest_pose()

	graph.load_graphs("res://data/motion_graphs")
	var nm_params := graph.get_nm_modifier_params()
	nm_balance.configure_from_modifiers(nm_params)

	# Build articulated segment capsules
	var body_mat := _mat(Color("e2e8f0").lerp(team_color, 0.25), false, 0.0, 0.35, 0.42)
	var armor_mat := _mat(Color("1e293b").lerp(team_color, 0.18), false, 0.0, 0.65, 0.35)
	for seg in SEGMENTS:
		var m := MeshInstance3D.new()
		var cm := CapsuleMesh.new()
		cm.radius = float(seg[2])
		cm.height = maxf(float(seg[2]) * 2.1, 0.25)
		m.mesh = cm
		m.material_override = armor_mat if seg[0] in ["LowerTorso", "UpperTorso01", "LeftUpperLeg", "RightUpperLeg"] else body_mat
		add_child(m)
		_segment_nodes[seg[0] + "_" + seg[1]] = m

	# Emissive visor on head for unmistakable facing silhouette
	_visor_node = MeshInstance3D.new()
	var vm := BoxMesh.new()
	vm.size = Vector3(0.22, 0.065, 0.12)
	_visor_node.mesh = vm
	_visor_node.material_override = _mat(team_color, true, 2.5)
	add_child(_visor_node)

	# Guard shield dome
	_guard_dome = MeshInstance3D.new()
	var gm := SphereMesh.new()
	gm.radius = 0.96
	gm.height = 1.92
	_guard_dome.mesh = gm
	var gmat := StandardMaterial3D.new()
	gmat.albedo_color = Color(0.41, 0.93, 0.72, 0.24)
	gmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	gmat.emission_enabled = true
	gmat.emission = Color("68edb9")
	gmat.emission_energy_multiplier = 1.4
	gmat.cull_mode = BaseMaterial3D.CULL_DISABLED
	_guard_dome.material_override = gmat
	_guard_dome.visible = false
	add_child(_guard_dome)

	# Element / Ultimate aura ring (TorusMesh lies flat on XZ plane by default)
	_status_aura = MeshInstance3D.new()
	var am := TorusMesh.new()
	am.inner_radius = 0.56
	am.outer_radius = 0.66
	_status_aura.mesh = am
	_status_aura.rotation_degrees = Vector3.ZERO
	_status_aura.material_override = _mat(Color("fbbf24"), true, 2.2)
	_status_aura.visible = false
	add_child(_status_aura)

	# NM foot contact hysteresis rings
	for i in 2:
		var ring := MeshInstance3D.new()
		var rm := TorusMesh.new()
		rm.inner_radius = 0.09
		rm.outer_radius = 0.12
		ring.mesh = rm
		ring.rotation_degrees = Vector3(0.0, 0.0, 0.0)
		ring.material_override = _mat(Color("68edb9"), true, 1.8)
		add_child(ring)
		_foot_rings.append(ring)

	# Weapon sockets
	_weapon_root = Node3D.new()
	_left_weapon_root = Node3D.new()
	add_child(_weapon_root)
	add_child(_left_weapon_root)
	rebuild_weapon(weapon_key)

	# NM 16-RigidBody active ragdoll node
	nm_body = NMFullBody.new()
	nm_body.configure_from_modifiers(nm_params)
	add_child(nm_body)

	# KawaiiPhysics headband & weapon tassel chains
	kawaii_headband.configure(6, 0.095, 0.12, 0.08, 65.0, Vector3(-1.0, -0.3, 0.0))
	kawaii_tassel.configure(4, 0.065, 0.16, 0.10, 70.0, Vector3(0.0, -1.0, 0.0))
	_kawaii_im = ImmediateMesh.new()
	_kawaii_mesh = MeshInstance3D.new()
	_kawaii_mesh.mesh = _kawaii_im
	var kmat := _mat(team_color.lightened(0.25), true, 1.2)
	kmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_kawaii_mesh.material_override = kmat
	add_child(_kawaii_mesh)

	# ezCloth Phase P dynamic cape/sash
	var cape_verts := PackedVector3Array()
	var cape_weights := PackedFloat32Array()
	for r in _cape_rows:
		for c in _cape_cols:
			var tx := (float(c) / float(_cape_cols - 1) - 0.5) * 0.42
			var ty := -float(r) * 0.145
			cape_verts.append(Vector3(tx, ty, -0.14))
			cape_weights.append(clampf(float(r) / 2.2, 0.0, 1.0))
	ez_cape.configure(cape_verts, EzCloth.grid_indices(_cape_cols, _cape_rows), cape_weights, {
		"railWidth": _cape_cols,
		"damping": 0.09,
		"subSteps": 2,
		"maxDistanceLimit": 0.45,
		"standardStiffness": 0.88,
		"bendStiffness": 0.35,
		"stretchStiffness": 0.78,
		"targetFramerate": 60,
	})
	_cape_im = ImmediateMesh.new()
	_cape_mesh = MeshInstance3D.new()
	_cape_mesh.mesh = _cape_im
	var cmat := _mat(team_color.darkened(0.15), false, 0.0, 0.15, 0.65)
	cmat.cull_mode = BaseMaterial3D.CULL_DISABLED
	_cape_mesh.material_override = cmat
	add_child(_cape_mesh)

func rebuild_weapon(wkey: String) -> void:
	weapon_key = wkey
	for c in _weapon_root.get_children():
		c.queue_free()
	for c in _left_weapon_root.get_children():
		c.queue_free()

	var w: Dictionary = _weapons_by_key.get(wkey, {})
	var parts: Array = w.get("parts", [])
	var blade_col := Color("f8fafc")
	var accent_col := team_color.lightened(0.25)

	if parts.is_empty():
		if wkey == "Fighter":
			_add_box(_weapon_root, Vector3(0.17, 0.17, 0.17), Vector3.ZERO, accent_col, true)
			_add_box(_left_weapon_root, Vector3(0.17, 0.17, 0.17), Vector3.ZERO, accent_col, true)
		elif wkey == "Magic":
			var orb := MeshInstance3D.new()
			var sp := SphereMesh.new()
			sp.radius = 0.22
			sp.height = 0.44
			orb.mesh = sp
			orb.position = Vector3(0.0, 0.26, 0.0)
			orb.material_override = _mat(Color("a78bfa"), true, 2.8)
			_weapon_root.add_child(orb)
		return

	# Convert WeaponModels.lua cm sizes & relative transforms into crisp 3D Godot geometry
	for p in parts:
		var hand := str(p.get("hand", "R"))
		var root := _weapon_root if hand == "R" else _left_weapon_root
		var sz_cm: Array = p.get("size_cm", [8.0, 80.0, 4.0])
		var tmpl := str(p.get("template", ""))
		var sx := clampf(float(sz_cm[0]) * 0.0068, 0.03, 0.32)
		var sy := clampf(float(sz_cm[1]) * 0.0080, 0.06, 1.45)
		var sz := clampf(float(sz_cm[2]) * 0.0068, 0.03, 0.24)
		var col_arr: Variant = p.get("color", null)
		var col := blade_col
		if col_arr is Array and col_arr.size() >= 3:
			col = Color(float(col_arr[0]), float(col_arr[1]), float(col_arr[2]))
		elif "Case" in tmpl or "SH_" in tmpl:
			col = Color("334155")
		var is_neon := bool(p.get("neon", false)) or "Katana" in tmpl and not "Case" in tmpl

		var offset := Vector3(0.0, sy * 0.45, 0.0)
		if "SH_" in tmpl:
			offset = Vector3(0.0, 0.08, 0.14)
		elif "Case" in tmpl:
			offset = Vector3(-0.08, -0.1, -0.18)
		elif "Pistol" in tmpl:
			offset = Vector3(0.0, 0.08, 0.16)
			sy = 0.14; sz = 0.34
		elif "Bow" in tmpl:
			offset = Vector3(0.0, 0.0, 0.22)
		_add_box(root, Vector3(sx, sy, sz), offset, accent_col if is_neon else col, is_neon)

static func _add_box(parent: Node3D, sz: Vector3, pos: Vector3, col: Color, emissive := false) -> void:
	var m := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	m.mesh = bm
	m.position = pos
	m.material_override = _mat(col, emissive, 1.8 if emissive else 0.0, 0.65, 0.28)
	parent.add_child(m)

func trigger_nm_hit(dir_x: int, strength: float, is_guard := false) -> void:
	graph.trigger_duel_push()
	if not nm_enabled or not _nm_ready:
		return
	var dir := Vector3(float(dir_x), 0.0, 0.0)
	nm_balance.hit(dir, strength * (0.45 if is_guard else 1.0))
	nm_body.hit(dir, strength * (0.42 if is_guard else 1.0))

func trigger_katana_echo(is_draw := false) -> void:
	graph.trigger_katana_echo(is_draw)

func sync(f: Dictionary, dt: float) -> void:
	visible = bool(f.alive)
	if not visible:
		return
	_time += dt
	var pos2: Vector2 = f.pos
	var facing := int(f.facing)
	global_position = Vector3(pos2.x, pos2.y, 0.0)

	if str(f.weapon) != weapon_key:
		rebuild_weapon(str(f.weapon))

	# Map combat state to MotionGraph node name
	var target_state := "Idle"
	if bool(f.guarding):
		target_state = "GuardHold"
	elif str(f.action) != "":
		target_state = str(f.action)
	elif not bool(f.grounded):
		target_state = "Jump" if float(f.vel.y) > 0.0 else "Fall"
	elif absf(float(f.vel.x)) > 0.6:
		target_state = "Run"

	graph.set_state(target_state, 0.05)
	graph.step(dt)

	# Build local 17-bone procedural ODA pose + slerp crossfade
	var raw_pose := _build_procedural_pose(f, target_state, facing)
	var blended := graph.blend_pose(raw_pose)

	# World-space bone dict for NM
	var world_pose := {}
	for k in blended:
		world_pose[k] = global_position + (blended[k] as Vector3)

	if not _nm_ready:
		nm_body.setup(world_pose)
		_nm_ready = true

	if facing != _last_facing:
		_last_facing = facing

	# NM active balance + 16-RigidBody PD overlay (strictly visual!)
	if nm_enabled:
		var space := get_world_3d().direct_space_state if is_inside_tree() else null
		nm_balance.tick(dt, space, global_position)
		if nm_balance.phase != "Idle":
			var hip_off: Vector3 = (nm_balance.hips - Vector3.UP)
			var lean_off: Vector3 = nm_balance.lean
			for k in world_pose:
				if k in ["LowerTorso", "UpperTorso01"]:
					world_pose[k] += hip_off * 0.65
				elif k in ["UpperTorso02", "Head", "Crown"]:
					world_pose[k] += hip_off * 0.65 + lean_off * 0.75
		nm_body.drive(world_pose, dt)
		_last_nm_peak = nm_body.peak_error
		if nm_body.reaction_weight > 0.01:
			world_pose = nm_body.output()
	else:
		_last_nm_peak = 0.0

	# Convert back to local for rendering
	_pose = {}
	for k in world_pose:
		_pose[k] = (world_pose[k] as Vector3) - global_position

	_apply_segments(_pose, facing)

	# Guard dome & element aura
	_guard_dome.visible = bool(f.guarding)
	if _guard_dome.visible:
		_guard_dome.position = Vector3(0.0, 0.95, 0.0)
		var g_ratio := clampf(float(f.guard_meter) / maxf(1.0, float(f.guard_max)), 0.0, 1.0)
		var gm: StandardMaterial3D = _guard_dome.material_override
		gm.emission = Color("68edb9").lerp(Color("ef4444"), 1.0 - g_ratio)

	var elem := str(f.element)
	var has_ult := float(f.ult_armor_timer) > 0.0 or float(f.ult) >= 100.0
	_status_aura.visible = elem != "" or has_ult or float(f.frost_timer) > 0.0 or float(f.burn_timer) > 0.0
	if _status_aura.visible:
		_status_aura.position = Vector3(0.0, 0.10, 0.0)
		var am: StandardMaterial3D = _status_aura.material_override
		if float(f.frost_timer) > 0.0 or elem == "frost": am.emission = Color("38bdf8")
		elif float(f.burn_timer) > 0.0 or elem == "burn": am.emission = Color("fb923c")
		elif elem == "shock": am.emission = Color("c7d2fe")
		else: am.emission = Color("fbbf24")

	# Foot contact hysteresis rings
	var grounded_map := nm_contact.update(world_pose, 0.08, pos2.y)
	var fnames := ["LeftFoot", "RightFoot"]
	for i in 2:
		var fn: String = fnames[i]
		_foot_rings[i].visible = nm_enabled and _pose.has(fn)
		if _foot_rings[i].visible:
			_foot_rings[i].position = Vector3(_pose[fn].x, 0.025, _pose[fn].z)
			var rm: StandardMaterial3D = _foot_rings[i].material_override
			rm.emission = Color("68edb9") if bool(grounded_map.get(fn, false)) else Color("ffbd67")

	# KawaiiPhysics headband & tassel
	_kawaii_mesh.visible = kawaii_enabled
	if kawaii_enabled:
		var wind := Vector3(-float(f.vel.x) * 2.8 - float(facing) * 3.5, 0.8 + sin(_time * 4.0) * 1.2, 0.0)
		var h_anchor: Vector3 = _pose.Head + Vector3(-float(facing) * 0.12, 0.12, 0.0)
		var head_col := [[_pose.Head, 0.18], [_pose.UpperTorso02, 0.20]]
		kawaii_headband.step(h_anchor, dt, wind, head_col, Vector3(-float(facing), -0.25, 0.0))
		kawaii_tassel.step(_pose.RightHand, dt, wind * 0.65, [], Vector3(-float(facing) * 0.3, -1.0, 0.0))
		_draw_kawaii_ribbon()

	# ezCloth Phase P dynamic cape/sash
	_cape_mesh.visible = ezcloth_enabled
	if ezcloth_enabled:
		var targets := PackedVector3Array()
		var shoulder: Vector3 = _pose.UpperTorso02 + Vector3(-float(facing) * 0.12, 0.06, 0.0)
		for r in _cape_rows:
			for c in _cape_cols:
				var tz := (float(c) / float(_cape_cols - 1) - 0.5) * 0.42
				var ty := -float(r) * 0.145
				var tx := -float(r) * 0.07 * float(facing)
				targets.append(shoulder + Vector3(tx, ty, tz))
		var torso_caps := [[_pose.LowerTorso, _pose.UpperTorso02, 0.20, 0.22]]
		var wind_vec := Vector3(-float(f.vel.x) * 3.2 - float(facing) * 4.5, sin(_time * 5.0 + float(fighter_id)) * 1.8, 0.0)
		ez_cape.step(targets, Transform3D(Basis.IDENTITY, shoulder), torso_caps, dt, false, wind_vec)
		_draw_cape_mesh()

func _build_procedural_pose(f: Dictionary, st: String, facing: int) -> Dictionary:
	var fx := float(facing)
	var t := graph.state_time
	var breathe := sin(_time * 3.2 + float(fighter_id)) * 0.025
	var run_phase := _time * 12.0
	var p := {
		"LowerTorso": Vector3(0.0, 0.88 + breathe, 0.0),
		"UpperTorso01": Vector3(0.04 * fx, 1.04 + breathe, 0.0),
		"UpperTorso02": Vector3(0.08 * fx, 1.24 + breathe, 0.0),
		"Head": Vector3(0.10 * fx, 1.47 + breathe, 0.0),
		"Crown": Vector3(0.10 * fx, 1.72 + breathe, 0.0),
		"LeftUpperArm": Vector3(0.02 * fx, 1.35 + breathe, -0.20),
		"LeftLowerArm": Vector3(-0.04 * fx, 1.13 + breathe, -0.27),
		"LeftHand": Vector3(0.16 * fx, 1.05 + breathe, -0.24),
		"LeftFingers": Vector3(0.24 * fx, 1.05 + breathe, -0.24),
		"RightUpperArm": Vector3(0.02 * fx, 1.35 + breathe, 0.20),
		"RightLowerArm": Vector3(0.18 * fx, 1.16 + breathe, 0.26),
		"RightHand": Vector3(0.36 * fx, 1.18 + breathe, 0.22),
		"RightFingers": Vector3(0.44 * fx, 1.18 + breathe, 0.22),
		"LeftUpperLeg": Vector3(-0.02 * fx, 0.85, -0.11),
		"LeftLowerLeg": Vector3(0.08 * fx, 0.46, -0.13),
		"LeftFoot": Vector3(-0.14 * fx, 0.08, -0.14),
		"LeftToe": Vector3(-0.02 * fx, 0.03, -0.14),
		"RightUpperLeg": Vector3(0.02 * fx, 0.85, 0.11),
		"RightLowerLeg": Vector3(0.14 * fx, 0.46, 0.13),
		"RightFoot": Vector3(0.18 * fx, 0.08, 0.14),
		"RightToe": Vector3(0.30 * fx, 0.03, 0.14),
	}

	match st:
		"Run":
			var swing := sin(run_phase)
			p.UpperTorso02 += Vector3(0.14 * fx, 0.0, 0.0)
			p.Head += Vector3(0.16 * fx, -0.02, 0.0)
			p.LeftFoot = Vector3(swing * 0.36 * fx, 0.08 + maxf(0.0, swing) * 0.14, -0.14)
			p.RightFoot = Vector3(-swing * 0.36 * fx, 0.08 + maxf(0.0, -swing) * 0.14, 0.14)
			p.LeftToe = p.LeftFoot + Vector3(0.12 * fx, -0.04, 0.0)
			p.RightToe = p.RightFoot + Vector3(0.12 * fx, -0.04, 0.0)
			p.RightHand = Vector3(0.28 * fx - swing * 0.22 * fx, 1.12, 0.25)
			p.LeftHand = Vector3(0.12 * fx + swing * 0.22 * fx, 1.12, -0.25)
		"Jump", "Fall":
			p.LeftFoot = Vector3(-0.18 * fx, 0.22, -0.14)
			p.RightFoot = Vector3(0.22 * fx, 0.32, 0.14)
			p.RightHand = Vector3(0.24 * fx, 1.48, 0.26)
		"GuardHold":
			p.LowerTorso.y -= 0.08
			p.UpperTorso02 = Vector3(-0.04 * fx, 1.16, 0.0)
			p.RightHand = Vector3(0.38 * fx, 1.24, 0.10)
			p.LeftHand = Vector3(0.32 * fx, 1.20, -0.12)
		"Combo", "AirAttack", "DodgeAttack", "Dash":
			var u := clampf(t / 0.26, 0.0, 1.0)
			var swing := sin(u * PI)
			p.UpperTorso02 += Vector3(0.22 * fx * swing, 0.0, 0.0)
			p.RightHand = Vector3((0.18 + 0.68 * swing) * fx, 1.38 - 0.35 * u, 0.24 - 0.22 * swing)
			p.RightLowerArm = p.RightUpperArm.lerp(p.RightHand, 0.5) + Vector3(0.0, 0.08, 0.08)
		"Heavy", "Float", "Ultimate":
			var u := clampf(t / 0.42, 0.0, 1.0)
			var slam := sin(u * PI)
			p.UpperTorso02 += Vector3(0.26 * fx * (u - 0.2), -0.05 * slam, 0.0)
			p.RightHand = Vector3((-0.12 + 0.95 * u) * fx, 1.72 - 0.72 * u, 0.18)
			p.LeftHand = p.RightHand + Vector3(-0.10 * fx, -0.06, -0.16)
		"Dodge":
			p.UpperTorso02 += Vector3(0.34 * fx, -0.16, 0.0)
			p.Head += Vector3(0.38 * fx, -0.18, 0.0)
		"Hit", "GuardBreak", "ParryStagger":
			var recoil := clampf(1.0 - t * 2.2, 0.2, 1.0)
			p.UpperTorso02 += Vector3(-0.28 * fx * recoil, -0.06 * recoil, 0.0)
			p.Head += Vector3(-0.36 * fx * recoil, -0.08 * recoil, 0.0)
			p.RightHand += Vector3(-0.24 * fx * recoil, 0.18 * recoil, 0.14)
	return p

func _apply_segments(p: Dictionary, facing: int) -> void:
	for seg in SEGMENTS:
		var a: Vector3 = p[seg[0]]
		var b: Vector3 = p[seg[1]]
		var node: MeshInstance3D = _segment_nodes[seg[0] + "_" + seg[1]]
		var diff := b - a
		var length := maxf(0.05, diff.length())
		node.position = (a + b) * 0.5
		var up := diff / length
		var side := Vector3.BACK.cross(up)
		if side.length_squared() < 0.001:
			side = Vector3.RIGHT.cross(up)
		side = side.normalized()
		node.basis = Basis(side, up, side.cross(up).normalized())
		var cm: CapsuleMesh = node.mesh
		cm.height = maxf(cm.radius * 2.02, length + cm.radius * 0.5)

	_visor_node.position = p.Head + Vector3(0.11 * float(facing), 0.06, 0.0)
	_visor_node.rotation_degrees = Vector3(0.0, 90.0 if facing > 0 else -90.0, 0.0)

	# Weapon transforms aligned to hands
	_weapon_root.position = p.RightHand
	var w_dir: Vector3 = (p.RightHand - p.RightLowerArm).normalized()
	if w_dir.length_squared() > 0.001:
		var r_side := Vector3.BACK.cross(w_dir).normalized()
		if r_side.length_squared() < 0.001:
			r_side = Vector3.RIGHT
		_weapon_root.basis = Basis(r_side, w_dir, r_side.cross(w_dir).normalized())
	_left_weapon_root.position = p.LeftHand
	_left_weapon_root.basis = Basis(Vector3.UP, -0.3 * float(facing))

func _draw_kawaii_ribbon() -> void:
	_kawaii_im.clear_surfaces()
	_kawaii_im.surface_begin(Mesh.PRIMITIVE_LINES)
	for chain in [kawaii_headband, kawaii_tassel]:
		var pts: PackedVector3Array = chain.points
		for i in range(1, pts.size()):
			_kawaii_im.surface_set_color(team_color.lightened(0.35))
			_kawaii_im.surface_add_vertex(pts[i - 1])
			_kawaii_im.surface_add_vertex(pts[i])
	_kawaii_im.surface_end()

func _draw_cape_mesh() -> void:
	_cape_im.clear_surfaces()
	var pts := ez_cape.points
	if pts.size() < _cape_cols * _cape_rows:
		return
	_cape_im.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
	for r in range(_cape_rows - 1):
		for c in range(_cape_cols - 1):
			var k := r * _cape_cols + c
			var idxs := [k, k + 1, k + _cape_cols, k + 1, k + _cape_cols + 1, k + _cape_cols]
			for idx in idxs:
				_cape_im.surface_add_vertex(pts[idx])
	_cape_im.surface_end()

func telemetry() -> Dictionary:
	return {
		"state": graph.state,
		"duel_state": graph.duel_state,
		"katana_state": graph.katana_state,
		"nm_phase": nm_balance.phase,
		"nm_peak_rad": _last_nm_peak,
		"nm_step_m": nm_balance.distance,
		"left_contact": bool(nm_contact.grounded.get("LeftFoot", false)),
		"right_contact": bool(nm_contact.grounded.get("RightFoot", false)),
		"ez_native": ez_cape.using_native,
		"history": graph.history,
	}

static func _mat(col: Color, emissive := false, emission_e := 1.0, metallic := 0.25, roughness := 0.45) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.metallic = metallic
	m.roughness = roughness
	if emissive:
		m.emission_enabled = true
		m.emission = col
		m.emission_energy_multiplier = emission_e
	return m
