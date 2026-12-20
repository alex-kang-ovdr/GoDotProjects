extends Node3D

# Stylized SoulWorker anime showcase rig with 5 independently tunable NPR material slots:
# face, hair, body (skin), costume, weapon — plus 6 playable character palettes (PC_A..PC_F)
# and 5 procedural MotionStudio clips with live skeleton diamond overlay.

const Loader = preload("res://core/vision_asset_loader.gd")

const CHARACTERS := {
	"PC_A": {
		"name": "PC_A · 하루 에스티아 (SoulumSword)",
		"hair": Color("f3bf62"),
		"costume": Color("3f4c69"),
		"accent": Color("e96363"),
		"weapon": Color("ff7849"),
		"skin": Color("f8d8c8"),
		"iris": Color("d97a2b"),
		"weapon_kind": "sword",
		"hair_style": "medium",
	},
	"PC_B": {
		"name": "PC_B · 어윈 아크라이트 (GunJazz)",
		"hair": Color("eadcc8"),
		"costume": Color("374054"),
		"accent": Color("4e9df5"),
		"weapon": Color("4aa8ff"),
		"skin": Color("f4d0bc"),
		"iris": Color("4392e0"),
		"weapon_kind": "gun",
		"hair_style": "short",
	},
	"PC_C": {
		"name": "PC_C · 릴리 블룸메르헨 (MystSythe)",
		"hair": Color("6c5048"),
		"costume": Color("4a3f5c"),
		"accent": Color("ba74f5"),
		"weapon": Color("e0588d"),
		"skin": Color("f7d7c7"),
		"iris": Color("c74b7a"),
		"weapon_kind": "scythe",
		"hair_style": "twintail",
	},
	"PC_D": {
		"name": "PC_D · 진 세이파츠 (SpiritArms)",
		"hair": Color("3a4e6e"),
		"costume": Color("424b5e"),
		"accent": Color("ebb048"),
		"weapon": Color("ffbe45"),
		"skin": Color("edc6ad"),
		"iris": Color("d9a236"),
		"weapon_kind": "gauntlet",
		"hair_style": "short",
	},
	"PC_E": {
		"name": "PC_E · 스텔라 유니벨 (HowlingGuitar)",
		"hair": Color("cfd9f2"),
		"costume": Color("4f3873"),
		"accent": Color("42c99c"),
		"weapon": Color("a874ff"),
		"skin": Color("f9ded0"),
		"iris": Color("7d62d9"),
		"weapon_kind": "guitar",
		"hair_style": "long",
	},
	"PC_F": {
		"name": "PC_F · 이리스 헤븐로드 (Fiction WIP)",
		"hair": Color("4d3c47"),
		"costume": Color("5c3f44"),
		"accent": Color("f28044"),
		"weapon": Color("ff6238"),
		"skin": Color("f5cfbc"),
		"iris": Color("e85c3f"),
		"weapon_kind": "hammer",
		"hair_style": "long",
	},
}

const CLIPS := {
	"Idle": 2.4,
	"Walk": 1.2,
	"Run": 0.72,
	"Skill Slash": 1.6,
	"Awakening": 2.8,
}

var current_char_id := "PC_A"
var toon_lut: Texture2D
var glow_effect_tex: Texture2D
var materials := {} # face, hair, body, costume, weapon
var joints := {}
var bone_pairs := []
var iris_mats: Array[StandardMaterial3D] = []
var weapon_root: Node3D
var hair_back_pivot: Node3D
var hair_side_l: MeshInstance3D
var hair_side_r: MeshInstance3D
var skeleton_mesh := ImmediateMesh.new()
var skeleton_view := MeshInstance3D.new()
var show_bones := false

func setup(lut_tex: Texture2D, flow_tex: Texture2D) -> void:
	toon_lut = lut_tex
	glow_effect_tex = flow_tex
	_build_materials()
	_build_rig()
	_build_skeleton_overlay()
	apply_character("PC_A")
	apply_pose("Idle", 0.0)

func _build_materials() -> void:
	for slot in ["face", "hair", "body", "costume", "weapon"]:
		var ol := 0.008 if (slot == "face" or slot == "body") else 0.011
		var mat := Loader.create_toon_material(Color.WHITE, toon_lut, ol, 0, true)
		if glow_effect_tex != null:
			mat.set_shader_parameter("glow_effect_tex", glow_effect_tex)
		if slot == "body" or slot == "face":
			mat.set_shader_parameter("use_body_tint", true)
			mat.set_shader_parameter("diffuse_hue", 1.15)
			mat.set_shader_parameter("shadow_color", Color(0.85, 0.56, 0.53, 0.45))
			mat.set_shader_parameter("shadow_threshold", 0.42)
			mat.set_shader_parameter("rim_intensity", 0.22)
			mat.set_shader_parameter("specular_intensity", 0.10)
			if mat.next_pass is ShaderMaterial:
				(mat.next_pass as ShaderMaterial).set_shader_parameter("outline_color", Color(0.28, 0.16, 0.14, 1.0))
				(mat.next_pass as ShaderMaterial).set_shader_parameter("tint_mix", 0.45)
		elif slot == "hair":
			mat.set_shader_parameter("use_hair_specular", true)
			mat.set_shader_parameter("diffuse_hue", 1.22)
			mat.set_shader_parameter("rim_intensity", 0.52)
			mat.set_shader_parameter("specular_intensity", 0.78)
			mat.set_shader_parameter("shadow_color", Color(0.56, 0.40, 0.58, 0.52))
		elif slot == "costume":
			mat.set_shader_parameter("diffuse_hue", 1.2)
			mat.set_shader_parameter("rim_intensity", 0.40)
			mat.set_shader_parameter("specular_intensity", 0.30)
			mat.set_shader_parameter("shadow_color", Color(0.45, 0.42, 0.62, 0.55))
		elif slot == "weapon":
			mat.set_shader_parameter("use_weapon_glow", true)
			mat.set_shader_parameter("glow_power", 4.5)
			mat.set_shader_parameter("soul_flow_speed", Vector2(0.10, 0.35))
			mat.set_shader_parameter("rim_intensity", 0.72)
			mat.set_shader_parameter("shadow_color", Color(0.48, 0.40, 0.65, 0.48))
		materials[slot] = mat

func _make_joint(name: String, parent: Node3D, pos: Vector3) -> Node3D:
	var n := Node3D.new()
	n.name = name
	n.position = pos
	parent.add_child(n)
	joints[name] = n
	if parent != self:
		bone_pairs.append([parent, n])
	return n

func _part_box(parent: Node3D, size: Vector3, pos: Vector3, slot: String, rot_deg := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var m := BoxMesh.new()
	m.size = size
	mi.mesh = m
	mi.position = pos
	mi.rotation_degrees = rot_deg
	mi.material_override = materials[slot]
	parent.add_child(mi)
	return mi

func _part_cap(parent: Node3D, radius: float, height: float, pos: Vector3, slot: String, rot_deg := Vector3.ZERO, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var m := CapsuleMesh.new()
	m.radius = radius
	m.height = height
	m.radial_segments = 20
	m.rings = 8
	mi.mesh = m
	mi.position = pos
	mi.rotation_degrees = rot_deg
	mi.scale = scl
	mi.material_override = materials[slot]
	parent.add_child(mi)
	return mi

func _part_cyl(parent: Node3D, top_r: float, bot_r: float, height: float, pos: Vector3, slot: String, rot_deg := Vector3.ZERO, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var m := CylinderMesh.new()
	m.top_radius = top_r
	m.bottom_radius = bot_r
	m.height = height
	m.radial_segments = 20
	mi.mesh = m
	mi.position = pos
	mi.rotation_degrees = rot_deg
	mi.scale = scl
	mi.material_override = materials[slot]
	parent.add_child(mi)
	return mi

func _part_sphere(parent: Node3D, radius: float, pos: Vector3, slot: String, scl := Vector3.ONE, rot_deg := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var m := SphereMesh.new()
	m.radius = radius
	m.height = radius * 2.0
	m.radial_segments = 24
	m.rings = 14
	mi.mesh = m
	mi.position = pos
	mi.scale = scl
	mi.rotation_degrees = rot_deg
	mi.material_override = materials[slot]
	parent.add_child(mi)
	return mi

func _unshaded_mat(col: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = col
	return m

func _add_anime_eye(head: Node3D, side: float) -> void:
	var eye_root := Node3D.new()
	eye_root.position = Vector3(side * 0.049, 0.090, 0.104)
	eye_root.rotation_degrees = Vector3(-4, side * 14, 0)
	head.add_child(eye_root)

	# Sclera
	var sclera := MeshInstance3D.new()
	var s_m := SphereMesh.new(); s_m.radius = 0.025; s_m.height = 0.048
	sclera.mesh = s_m
	sclera.scale = Vector3(0.95, 1.08, 0.35)
	sclera.material_override = _unshaded_mat(Color(0.97, 0.96, 0.98))
	eye_root.add_child(sclera)

	# Colored Iris
	var iris := MeshInstance3D.new()
	var i_m := SphereMesh.new(); i_m.radius = 0.019; i_m.height = 0.038
	iris.mesh = i_m
	iris.position = Vector3(-side * 0.002, -0.002, 0.006)
	iris.scale = Vector3(0.88, 1.08, 0.30)
	var imat := _unshaded_mat(Color("d97a2b"))
	iris_mats.append(imat)
	iris.material_override = imat
	eye_root.add_child(iris)

	# Dark pupil
	var pupil := MeshInstance3D.new()
	var p_m := SphereMesh.new(); p_m.radius = 0.010; p_m.height = 0.020
	pupil.mesh = p_m
	pupil.position = Vector3(-side * 0.002, -0.003, 0.009)
	pupil.scale = Vector3(0.85, 1.05, 0.28)
	pupil.material_override = _unshaded_mat(Color(0.08, 0.07, 0.12))
	eye_root.add_child(pupil)

	# White glossy catchlight
	var catch := MeshInstance3D.new()
	var c_m := SphereMesh.new(); c_m.radius = 0.0065; c_m.height = 0.013
	catch.mesh = c_m
	catch.position = Vector3(side * -0.006, 0.009, 0.012)
	catch.scale = Vector3(1.0, 0.95, 0.25)
	catch.material_override = _unshaded_mat(Color(1.0, 1.0, 1.0))
	eye_root.add_child(catch)

	# Upper eyelash arch
	var lash := MeshInstance3D.new()
	var l_m := BoxMesh.new(); l_m.size = Vector3(0.048, 0.009, 0.010)
	lash.mesh = l_m
	lash.position = Vector3(0, 0.023, 0.008)
	lash.rotation_degrees = Vector3(0, 0, -side * 8)
	lash.material_override = _unshaded_mat(Color(0.11, 0.08, 0.12))
	eye_root.add_child(lash)

	# Subtle cheek blush
	var blush := MeshInstance3D.new()
	var b_m := SphereMesh.new(); b_m.radius = 0.017; b_m.height = 0.022
	blush.mesh = b_m
	blush.position = Vector3(side * 0.016, -0.028, 0.002)
	blush.scale = Vector3(1.2, 0.55, 0.2)
	blush.material_override = _unshaded_mat(Color(0.95, 0.62, 0.60, 0.7))
	eye_root.add_child(blush)

func _build_rig() -> void:
	var root := _make_joint("Root", self, Vector3.ZERO)
	var hips := _make_joint("Hips", root, Vector3(0, 0.90, 0))
	var spine := _make_joint("Spine", hips, Vector3(0, 0.13, 0))
	var chest := _make_joint("Chest", spine, Vector3(0, 0.23, 0))
	var head := _make_joint("Head", chest, Vector3(0, 0.22, 0))

	# Sculpted Anime Head (cranium + tapered chin)
	_part_sphere(head, 0.124, Vector3(0, 0.118, 0), "face", Vector3(0.98, 1.06, 0.96))
	_part_cyl(head, 0.095, 0.042, 0.095, Vector3(0, 0.048, 0.022), "face", Vector3(-12, 0, 0), Vector3(1.0, 1.0, 0.85))
	# Layered Anime Eyes
	_add_anime_eye(head, -1.0)
	_add_anime_eye(head, 1.0)
	# Subtle mouth smile dash
	var mouth := MeshInstance3D.new()
	var m_box := BoxMesh.new(); m_box.size = Vector3(0.024, 0.004, 0.004)
	mouth.mesh = m_box
	mouth.position = Vector3(0, 0.036, 0.095)
	mouth.material_override = _unshaded_mat(Color(0.58, 0.30, 0.28))
	head.add_child(mouth)

	# Neck
	_part_cyl(chest, 0.038, 0.044, 0.12, Vector3(0, 0.19, 0), "body")

	# Multi-layered Hair (crown + swept bangs + cheek framing locks + flowing back pivot)
	_part_sphere(head, 0.140, Vector3(0, 0.142, -0.018), "hair", Vector3(1.04, 0.98, 1.04))
	var bang_specs := [
		[-0.072, 0.148, 0.096, 22, -16, 0.040, 0.135],
		[-0.030, 0.156, 0.108, 10, -14, 0.038, 0.125],
		[0.015, 0.155, 0.110, -4, -14, 0.036, 0.130],
		[0.062, 0.149, 0.098, -20, -16, 0.042, 0.138],
	]
	for b in bang_specs:
		_part_cyl(head, b[5], 0.010, b[6], Vector3(b[0], b[1], b[2]), "hair", Vector3(b[4], 0, b[3]), Vector3(1.0, 1.0, 0.6))
	# Ahoge hair crest
	_part_cyl(head, 0.006, 0.018, 0.11, Vector3(0.02, 0.275, 0.02), "hair", Vector3(-18, 0, -32))
	# Cheek-framing side locks
	for side in [-1.0, 1.0]:
		_part_cyl(head, 0.032, 0.010, 0.24, Vector3(side * 0.112, 0.055, 0.048), "hair", Vector3(-6, 0, side * 12), Vector3(0.9, 1.0, 0.65))
	# Back hair sway pivot
	hair_back_pivot = _make_joint("HairBack", head, Vector3(0, 0.13, -0.095))
	_part_cyl(hair_back_pivot, 0.122, 0.078, 0.36, Vector3(0, -0.17, -0.038), "hair", Vector3(12, 0, 0), Vector3(1.05, 1.0, 0.62))
	hair_side_l = _part_cyl(hair_back_pivot, 0.050, 0.018, 0.42, Vector3(-0.125, -0.18, -0.01), "hair", Vector3(10, 0, 16), Vector3(0.9, 1.0, 0.65))
	hair_side_r = _part_cyl(hair_back_pivot, 0.050, 0.018, 0.42, Vector3(0.125, -0.18, -0.01), "hair", Vector3(10, 0, -16), Vector3(0.9, 1.0, 0.65))

	# Tapered Anime Torso, Collar Lapel & Waist Sash
	_part_cyl(spine, 0.098, 0.118, 0.20, Vector3(0, 0.04, 0), "costume", Vector3.ZERO, Vector3(1.12, 1.0, 0.72))
	_part_cyl(chest, 0.126, 0.098, 0.22, Vector3(0, 0.04, 0), "costume", Vector3.ZERO, Vector3(1.15, 1.0, 0.76))
	# Inner blouse V-neck + blazer collar
	_part_cyl(chest, 0.055, 0.032, 0.15, Vector3(0, 0.06, 0.058), "body", Vector3.ZERO, Vector3(1.0, 1.0, 0.4))
	for side in [-1.0, 1.0]:
		_part_box(chest, Vector3(0.055, 0.14, 0.025), Vector3(side * 0.048, 0.09, 0.088), "weapon", Vector3(-6, 0, side * -18))
	# Waist sash / belt
	_part_cyl(hips, 0.118, 0.126, 0.07, Vector3(0, 0.07, 0), "weapon", Vector3.ZERO, Vector3(1.12, 1.0, 0.76))
	_part_cyl(hips, 0.124, 0.152, 0.13, Vector3(0, -0.01, 0), "costume", Vector3.ZERO, Vector3(1.12, 1.0, 0.80))
	# Sculpted 8-panel pleated skirt
	for ang in [0, 45, 90, 135, 180, 225, 270, 315]:
		var rad := deg_to_rad(ang)
		var p := Vector3(sin(rad) * 0.148, -0.145, cos(rad) * 0.108)
		_part_box(hips, Vector3(0.118, 0.25, 0.028), p, "costume", Vector3(cos(rad) * 24, ang, -sin(rad) * 18))

	# Arms with sleeve cuffs & hands
	for side in [-1.0, 1.0]:
		var tag := "L" if side < 0 else "R"
		var shoulder := _make_joint("Arm_" + tag, chest, Vector3(side * 0.172, 0.115, 0))
		_part_sphere(shoulder, 0.050, Vector3.ZERO, "costume")
		_part_cyl(shoulder, 0.044, 0.038, 0.24, Vector3(0, -0.115, 0), "costume")
		var forearm := _make_joint("Forearm_" + tag, shoulder, Vector3(0, -0.235, 0))
		_part_cyl(forearm, 0.036, 0.028, 0.22, Vector3(0, -0.10, 0), "body")
		# Sleeve cuff accent
		_part_cyl(forearm, 0.042, 0.040, 0.045, Vector3(0, -0.165, 0), "weapon")
		# Stylized hand
		_part_sphere(forearm, 0.028, Vector3(0, -0.215, 0.006), "body", Vector3(0.95, 1.15, 0.72))
		if side > 0:
			weapon_root = _make_joint("Weapon", forearm, Vector3(0.02, -0.22, 0.05))

	# Legs with thigh-high socks & sculpted boots
	for side in [-1.0, 1.0]:
		var tag := "L" if side < 0 else "R"
		var thigh := _make_joint("Thigh_" + tag, hips, Vector3(side * 0.088, -0.09, 0))
		_part_cyl(thigh, 0.064, 0.048, 0.39, Vector3(0, -0.185, 0), "body")
		var shin := _make_joint("Shin_" + tag, thigh, Vector3(0, -0.375, 0))
		_part_sphere(shin, 0.046, Vector3.ZERO, "body")
		_part_cyl(shin, 0.048, 0.036, 0.40, Vector3(0, -0.195, 0), "costume")
		_part_cyl(shin, 0.052, 0.048, 0.042, Vector3(0, -0.06, 0), "weapon")
		var foot := _make_joint("Foot_" + tag, shin, Vector3(0, -0.395, 0.04))
		_part_box(foot, Vector3(0.082, 0.062, 0.19), Vector3(0, -0.02, 0.035), "costume")

func _rebuild_weapon(kind: String) -> void:
	for c in weapon_root.get_children():
		c.queue_free()
	if kind == "sword":
		_part_cyl(weapon_root, 0.018, 0.018, 0.28, Vector3(0, 0, -0.02), "costume", Vector3(90, 0, 0))
		_part_box(weapon_root, Vector3(0.18, 0.048, 0.055), Vector3(0, 0, 0.12), "costume")
		_part_box(weapon_root, Vector3(0.024, 0.115, 1.18), Vector3(0, 0, 0.72), "weapon")
		_part_cyl(weapon_root, 0.0, 0.062, 0.22, Vector3(0, 0, 1.40), "weapon", Vector3(90, 0, 0), Vector3(0.28, 1.0, 1.0))
	elif kind == "scythe":
		_part_cyl(weapon_root, 0.020, 0.020, 1.52, Vector3(0, 0, 0.56), "costume", Vector3(90, 0, 0))
		_part_box(weapon_root, Vector3(0.026, 0.15, 0.72), Vector3(0, 0.22, 1.06), "weapon", Vector3(24, 0, 0))
		_part_cyl(weapon_root, 0.0, 0.08, 0.28, Vector3(0, 0.34, 1.38), "weapon", Vector3(114, 0, 0), Vector3(0.24, 1.0, 1.0))
	elif kind == "gun":
		_part_box(weapon_root, Vector3(0.05, 0.11, 0.44), Vector3(0, 0.045, 0.22), "weapon")
		_part_box(weapon_root, Vector3(0.045, 0.14, 0.08), Vector3(0, -0.05, 0.04), "costume")
	elif kind == "gauntlet":
		_part_box(weapon_root, Vector3(0.17, 0.16, 0.26), Vector3(0, 0, 0.04), "weapon")
	elif kind == "guitar":
		_part_cyl(weapon_root, 0.16, 0.18, 0.06, Vector3(0, 0, 0.22), "weapon", Vector3(0, 0, 90), Vector3(1.0, 1.0, 1.35))
		_part_box(weapon_root, Vector3(0.06, 0.04, 0.80), Vector3(0, 0, 0.76), "costume")
	else:
		_part_cyl(weapon_root, 0.026, 0.026, 1.22, Vector3(0, 0, 0.45), "costume", Vector3(90, 0, 0))
		_part_box(weapon_root, Vector3(0.28, 0.24, 0.40), Vector3(0, 0, 1.0), "weapon")

func _build_skeleton_overlay() -> void:
	skeleton_view.mesh = skeleton_mesh
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.vertex_color_use_as_albedo = true
	mat.no_depth_test = true
	skeleton_view.material_override = mat
	add_child(skeleton_view)

func apply_character(char_id: String) -> void:
	if not CHARACTERS.has(char_id):
		return
	current_char_id = char_id
	var cfg: Dictionary = CHARACTERS[char_id]
	materials["hair"].set_shader_parameter("base_tint", cfg["hair"])
	materials["costume"].set_shader_parameter("base_tint", cfg["costume"])
	materials["body"].set_shader_parameter("base_tint", cfg["skin"])
	materials["face"].set_shader_parameter("base_tint", cfg["skin"])
	materials["weapon"].set_shader_parameter("base_tint", cfg["accent"])
	materials["weapon"].set_shader_parameter("glow_color", cfg["weapon"])
	for slot in ["hair", "costume", "body", "face", "weapon"]:
		var m: ShaderMaterial = materials[slot]
		if m.next_pass is ShaderMaterial:
			var bt: Variant = m.get_shader_parameter("base_tint")
			if bt is Color:
				(m.next_pass as ShaderMaterial).set_shader_parameter("base_tint", bt)
	for imat in iris_mats:
		imat.albedo_color = cfg["iris"]
	_rebuild_weapon(cfg["weapon_kind"])
	var is_twin: bool = cfg["hair_style"] == "twintail"
	var is_short: bool = cfg["hair_style"] == "short"
	hair_side_l.visible = not is_short
	hair_side_r.visible = not is_short
	hair_side_l.rotation_degrees = Vector3(10, 0, 32 if is_twin else 16)
	hair_side_r.rotation_degrees = Vector3(10, 0, -32 if is_twin else -16)

func apply_pose(clip_name: String, time_sec: float) -> void:
	var dur: float = CLIPS.get(clip_name, 2.0)
	var ph := fposmod(time_sec, dur) / maxf(0.01, dur) * TAU
	for j in joints.values():
		j.rotation = Vector3.ZERO
	joints["Hips"].position = Vector3(0, 0.90, 0)

	if clip_name == "Idle":
		joints["Hips"].position.y = 0.90 + sin(ph) * 0.014
		joints["Chest"].rotation.x = sin(ph) * 0.03
		joints["Head"].rotation.x = -sin(ph) * 0.02
		joints["Head"].rotation.y = sin(ph * 0.5) * 0.08
		joints["Arm_L"].rotation = Vector3(0.10, 0, -0.22 + sin(ph) * 0.03)
		joints["Arm_R"].rotation = Vector3(-0.30, 0.14, 0.28 + sin(ph) * 0.03)
		joints["Forearm_R"].rotation = Vector3(-0.55, 0, 0)
		joints["HairBack"].rotation.x = 0.08 + sin(ph - 0.6) * 0.05
	elif clip_name == "Walk":
		joints["Hips"].position.y = 0.89 + absf(sin(ph)) * 0.032
		joints["Spine"].rotation.y = sin(ph) * 0.12
		joints["Thigh_L"].rotation.x = sin(ph) * 0.45
		joints["Shin_L"].rotation.x = maxf(0.0, -cos(ph)) * 0.55
		joints["Thigh_R"].rotation.x = -sin(ph) * 0.45
		joints["Shin_R"].rotation.x = maxf(0.0, cos(ph)) * 0.55
		joints["Arm_L"].rotation = Vector3(-sin(ph) * 0.35, 0, -0.18)
		joints["Arm_R"].rotation = Vector3(sin(ph) * 0.28 - 0.2, 0, 0.22)
		joints["Forearm_L"].rotation.x = -0.28
		joints["Forearm_R"].rotation.x = -0.45
		joints["HairBack"].rotation.x = 0.18 + absf(sin(ph)) * 0.08
	elif clip_name == "Run":
		joints["Hips"].position.y = 0.87 + absf(sin(ph)) * 0.070
		joints["Spine"].rotation.x = 0.24
		joints["Spine"].rotation.y = sin(ph) * 0.20
		joints["Thigh_L"].rotation.x = sin(ph) * 0.78 - 0.12
		joints["Shin_L"].rotation.x = maxf(0.0, -cos(ph)) * 1.05
		joints["Thigh_R"].rotation.x = -sin(ph) * 0.78 - 0.12
		joints["Shin_R"].rotation.x = maxf(0.0, cos(ph)) * 1.05
		joints["Arm_L"].rotation = Vector3(-sin(ph) * 0.65, 0, -0.24)
		joints["Arm_R"].rotation = Vector3(sin(ph) * 0.35 - 0.45, -0.2, 0.35)
		joints["Forearm_L"].rotation.x = -0.85
		joints["Forearm_R"].rotation.x = -0.65
		joints["HairBack"].rotation.x = 0.48 + sin(ph * 2.0) * 0.12
	elif clip_name == "Skill Slash":
		var swing := sin(ph)
		joints["Hips"].position.y = 0.84 - maxf(0.0, swing) * 0.05
		joints["Hips"].rotation.y = swing * 0.45
		joints["Chest"].rotation = Vector3(0.22, swing * 0.72, 0.08 * swing)
		joints["Thigh_L"].rotation = Vector3(-0.35, 0, -0.15)
		joints["Shin_L"].rotation.x = 0.42
		joints["Thigh_R"].rotation = Vector3(0.32, 0, 0.15)
		joints["Arm_R"].rotation = Vector3(-1.35 + swing * 0.95, 0.4 * swing, 0.85)
		joints["Forearm_R"].rotation = Vector3(-0.25, 0, 0)
		joints["Arm_L"].rotation = Vector3(-0.55, -0.35, -0.65)
		joints["HairBack"].rotation = Vector3(0.38, -swing * 0.35, 0)
	elif clip_name == "Awakening":
		var rise := 0.5 - 0.5 * cos(ph)
		joints["Hips"].position.y = 0.90 + rise * 0.16
		joints["Chest"].rotation.x = -0.22 * rise
		joints["Head"].rotation.x = -0.18 * rise
		joints["Arm_L"].rotation = Vector3(-0.35 * rise, 0, -0.45 - 0.65 * rise)
		joints["Arm_R"].rotation = Vector3(-0.85 * rise, 0, 0.45 + 0.65 * rise)
		joints["Thigh_L"].rotation.x = 0.25 * rise
		joints["Thigh_R"].rotation.x = 0.45 * rise
		joints["Shin_R"].rotation.x = 0.45 * rise
		joints["HairBack"].rotation.x = 0.52 + rise * 0.25

	_redraw_bones()

func get_vision_bone_global_position(vision_bone_name: String, offset_godot: Vector3 = Vector3.ZERO) -> Vector3:
	var bn := vision_bone_name.strip_edges().to_lower()
	var target_node: Node3D = null
	if bn.is_empty() or bn == "bip01":
		target_node = joints.get("Root", self)
	elif "rightweapon" in bn or "fx_right" in bn:
		target_node = weapon_root if weapon_root != null else joints.get("Forearm_R")
	elif "leftweapon" in bn or "fx_left" in bn:
		target_node = joints.get("Forearm_L")
	elif "r hand" in bn or "r finger" in bn:
		target_node = joints.get("Forearm_R")
	elif "l hand" in bn or "l finger" in bn:
		target_node = joints.get("Forearm_L")
	elif "head" in bn or "fx_eye" in bn:
		target_node = joints.get("Head")
	elif "spine" in bn or "chest" in bn:
		target_node = joints.get("Chest")
	elif "pelvis" in bn:
		target_node = joints.get("Hips")
	elif "l foot" in bn or "l toe" in bn:
		target_node = joints.get("Foot_L")
	elif "r foot" in bn or "r toe" in bn:
		target_node = joints.get("Foot_R")
	else:
		target_node = joints.get("Chest", self)
	var base_pos := Vector3.ZERO
	if target_node != null:
		base_pos = target_node.global_position if target_node.is_inside_tree() else target_node.position
	elif is_inside_tree():
		base_pos = global_position
	return base_pos + offset_godot

func _redraw_bones() -> void:
	skeleton_mesh.clear_surfaces()
	if not show_bones:
		return
	skeleton_mesh.surface_begin(Mesh.PRIMITIVE_LINES)
	for pair in bone_pairs:
		var a := to_local(pair[0].global_position)
		var b := to_local(pair[1].global_position)
		skeleton_mesh.surface_set_color(Color("55d8ed"))
		skeleton_mesh.surface_add_vertex(a)
		skeleton_mesh.surface_add_vertex(b)
	skeleton_mesh.surface_end()
