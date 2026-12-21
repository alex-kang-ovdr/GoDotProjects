extends Node3D

# Builds the floating sky-arena from data/stage.json (matching Over Smash 4888 v14
# ActionGameServer.lua main deck, 3 floating platforms, 4 outer islands, and
# elemental pickup pedestals) with static collider on layer 1 for NM raycasts.

var pickup_nodes: Array[MeshInstance3D] = []
var _time := 0.0

func build(stage_data: Dictionary) -> void:
	for c in get_children():
		c.queue_free()
	pickup_nodes.clear()

	_setup_environment()
	_build_backdrop()

	var floor_d: Dictionary = stage_data.get("floor", {})
	var fw := float(floor_d.get("width", 20.0))
	var ft := float(floor_d.get("thickness", 2.4))
	var fd := float(floor_d.get("depth", 5.2))
	_add_platform("MainDeck", Vector3(0.0, -ft * 0.5, 0.0), Vector3(fw, ft, fd), Color("1e293b"), Color("38bdf8"), true)

	# Glowing amber center duel line
	var stripe := MeshInstance3D.new()
	var sm := BoxMesh.new()
	sm.size = Vector3(fw * 0.88, 0.04, 0.22)
	stripe.mesh = sm
	var smat := _make_mat(Color("f59e0b"), true, 1.5)
	stripe.material_override = smat
	stripe.position = Vector3(0.0, 0.02, fd * 0.44)
	add_child(stripe)

	# 3 floating platforms (Over Smash PLATFORMS)
	for pl in stage_data.get("platforms", []):
		var pw := float(pl.get("width", 3.6))
		var pt := float(pl.get("thickness", 0.34))
		var pd := float(pl.get("depth", 3.4))
		var px := float(pl.get("x", 0.0))
		var py := float(pl.get("y", 1.6))
		_add_platform(str(pl.get("id", "Platform")), Vector3(px, py - pt * 0.5, 0.0), Vector3(pw, pt, pd), Color("475569"), Color("f59e0b"), true)

	# 4 outer islands (Over Smash ISLANDS)
	for il in stage_data.get("islands", []):
		var iw := float(il.get("width", 3.2))
		var it := float(il.get("thickness", 1.2))
		var id := float(il.get("depth", 4.2))
		var ix := float(il.get("x", 0.0))
		var iy := float(il.get("y", 0.5))
		_add_platform(str(il.get("id", "Island")), Vector3(ix, iy - it * 0.5, 0.0), Vector3(iw, it, id), Color("2b3c46"), Color("34d399"), true)

	# Elemental pickup pedestals
	for ped in stage_data.get("pickup_pedestals", []):
		var el := str(ped.get("element", "frost"))
		var col := Color("38bdf8") if el == "frost" else (Color("fb923c") if el == "burn" else Color("a5b4fc"))
		var orb := MeshInstance3D.new()
		var sp := SphereMesh.new()
		sp.radius = 0.28
		sp.height = 0.56
		orb.mesh = sp
		orb.material_override = _make_mat(col, true, 2.2)
		orb.position = Vector3(float(ped.get("x", 0.0)), float(ped.get("y", 1.6)) + 0.55, 0.0)
		add_child(orb)
		pickup_nodes.append(orb)

func sync_pickups(pickups: Array[Dictionary], dt: float) -> void:
	_time += dt
	for i in mini(pickup_nodes.size(), pickups.size()):
		var node := pickup_nodes[i]
		var pk: Dictionary = pickups[i]
		node.visible = bool(pk.active)
		if node.visible:
			var base: Vector2 = pk.pos
			node.position = Vector3(base.x, base.y + sin(_time * 3.2 + float(i)) * 0.14, 0.0)
			node.rotation.y += dt * 1.8

func _add_platform(pname: String, center: Vector3, sz: Vector3, body_col: Color, trim_col: Color, has_collider: bool) -> void:
	var body := StaticBody3D.new()
	body.name = pname
	body.collision_layer = 1
	body.collision_mask = 0
	body.position = center

	var mesh := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = sz
	mesh.mesh = bm
	mesh.material_override = _make_mat(body_col, false, 0.0, 0.35, 0.55)
	body.add_child(mesh)

	# Crisp edge trim strip positioned below top face to avoid coplanar z-fighting.
	var trim := MeshInstance3D.new()
	var tm := BoxMesh.new()
	tm.size = Vector3(sz.x + 0.14, 0.11, sz.z + 0.14)
	trim.mesh = tm
	trim.material_override = _make_mat(trim_col, true, 1.15)
	trim.position = Vector3(0.0, sz.y * 0.5 - 0.10, 0.0)
	body.add_child(trim)

	# Dark high-contrast top mat so glowing edge trims pop without washing out fighters.
	var cap := MeshInstance3D.new()
	var cm := BoxMesh.new()
	cm.size = Vector3(sz.x, 0.04, sz.z)
	cap.mesh = cm
	cap.material_override = _make_mat(body_col.darkened(0.18), false, 0.0, 0.30, 0.62)
	cap.position = Vector3(0.0, sz.y * 0.5 + 0.002, 0.0)
	body.add_child(cap)

	# Under-glow chamfer strip
	var under := MeshInstance3D.new()
	var um := BoxMesh.new()
	um.size = Vector3(sz.x * 0.86, sz.y * 0.35, sz.z * 0.72)
	under.mesh = um
	under.material_override = _make_mat(body_col.darkened(0.35), false, 0.0, 0.4, 0.7)
	under.position = Vector3(0.0, -sz.y * 0.42, 0.0)
	body.add_child(under)

	if has_collider:
		var col := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = sz
		col.shape = shape
		body.add_child(col)

	add_child(body)

func _build_backdrop() -> void:
	# Distant floating monoliths for 2.5D parallax depth
	var specs := [
		[-16.0, 2.5, -14.0, 2.4, 14.0],
		[-8.5, 4.0, -18.0, 3.2, 18.0],
		[0.0, 1.5, -22.0, 4.2, 16.0],
		[9.0, 4.5, -17.0, 3.0, 19.0],
		[17.0, 2.0, -13.0, 2.6, 13.0],
	]
	for sp in specs:
		var pillar := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(sp[3], sp[4], sp[3])
		pillar.mesh = bm
		pillar.position = Vector3(sp[0], sp[1], sp[2])
		pillar.material_override = _make_mat(Color("16213e"), false, 0.0, 0.2, 0.85)
		add_child(pillar)

		var ring := MeshInstance3D.new()
		var rm := BoxMesh.new()
		rm.size = Vector3(sp[3] + 0.25, 0.14, sp[3] + 0.25)
		ring.mesh = rm
		ring.position = Vector3(sp[0], sp[1] + sp[4] * 0.28, sp[2])
		ring.material_override = _make_mat(Color("38bdf8"), true, 1.1)
		add_child(ring)

func _setup_environment() -> void:
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("0b1224")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("94a3b8")
	env.ambient_light_energy = 0.65
	env.fog_enabled = true
	env.fog_light_color = Color("0f1d3a")
	env.fog_density = 0.014
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-42.0, -28.0, 0.0) # Over Smash front-lit angle
	sun.light_energy = 1.65
	sun.light_color = Color("fff7e6")
	sun.shadow_enabled = true
	add_child(sun)

	var rim := DirectionalLight3D.new()
	rim.rotation_degrees = Vector3(-20.0, 145.0, 0.0)
	rim.light_energy = 0.75
	rim.light_color = Color("38bdf8")
	add_child(rim)

static func _make_mat(col: Color, emissive := false, emission_e := 1.0, metallic := 0.2, roughness := 0.5) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.metallic = metallic
	m.roughness = roughness
	if emissive:
		m.emission_enabled = true
		m.emission = col
		m.emission_energy_multiplier = emission_e
	return m
