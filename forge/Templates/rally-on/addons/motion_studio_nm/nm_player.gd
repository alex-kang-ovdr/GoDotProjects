extends Node3D

const EzClothHair = preload("ezcloth_hair.gd")
const SbMotion = preload("sb_motion.gd")
const HairCoreShader = preload("hair_core.gdshader")
const HairWispShader = preload("hair_wisp.gdshader")
const HairBangsShader = preload("hair_bangs.gdshader")
const EyelashShader = preload("eyelash.gdshader")

const DIR := "res://.local-assets/NM/"
const TURN := Basis(Vector3.UP, PI)
const UNIT := 0.88

const SWORD_GRIP_LOCAL_POS := Vector3(0.0, 0.0588, 0.0262)
const SWORD_GRIP_LOCAL_BASIS := Basis(
	Vector3(0.1407, 0.9302, 0.3391),
	Vector3(0.9642, -0.0510, -0.2601),
	Vector3(-0.2246, 0.3636, -0.9041)
)
const RACKET_GRIP_OFFSET_J8 := Vector3(0.1250, -0.0487, -0.0915)
const RACKET_AXIS_J8 := Vector3(0.2484, 0.1605, -0.9553)
const RACKET_EDGE_J8 := Vector3(0.9462, 0.2232, -0.2342)

const SWORD_GRIP_R_FINGERS := {
	"Bip001-R-Finger0": Quaternion(0.0732, -0.5201, -0.5042, 0.6856),
	"Bip001-R-Finger01": Quaternion(0.6042, 0.0001, 0.0002, 0.7969),
	"Bip001-R-Finger02": Quaternion(0.5328, 0.0515, -0.0176, 0.8445),
	"Bip001-R-Finger1": Quaternion(0.7002, -0.0537, -0.0480, 0.7103),
	"Bip001-R-Finger11": Quaternion(0.5252, 0.0018, 0.0062, 0.8510),
	"Bip001-R-Finger12": Quaternion(0.3167, -0.0030, 0.0128, 0.9484),
	"Bip001-R-Finger2": Quaternion(0.6903, 0.0170, -0.0827, 0.7186),
	"Bip001-R-Finger21": Quaternion(0.5069, -0.0172, -0.0174, 0.8617),
	"Bip001-R-Finger22": Quaternion(0.3861, 0.0343, -0.0183, 0.9216),
	"Bip001-R-Finger3": Quaternion(0.7191, 0.1169, -0.0204, 0.6847),
	"Bip001-R-Finger31": Quaternion(0.3874, 0.0108, 0.0025, 0.9219),
	"Bip001-R-Finger32": Quaternion(0.4117, -0.0477, 0.0039, 0.9101),
	"Bip001-R-Finger4": Quaternion(0.6529, 0.2149, 0.0570, 0.7241),
	"Bip001-R-Finger41": Quaternion(0.3860, 0.0087, 0.0072, 0.9224),
	"Bip001-R-Finger42": Quaternion(0.3033, -0.0529, -0.0151, 0.9513),
}

const DEFAULT_HAIR_MAT_PARAMS := {
	"bangs_opacity": 1.0,
	"wisp_opacity": 1.0,
	"wisp_softness": 1.0,
	"wisp_u_cutoff": 0.50,
	"rim_translucency": 0.24,
	"core_cutoff": 0.52,
	"lash_opacity": 0.78,
	"tip_softness": 0.0,
	"show_stiff_map": 0.0,
}

static var _glb_bytes_cache: Dictionary = {}
static var _web_manifest_ready := false
static var _motions: SbMotion

var role := ""
var rig: Skeleton3D
var hair: EzClothHair
var hair_materials: Array[ShaderMaterial] = []
var eyelash_materials: Array[ShaderMaterial] = []
var hair_mat_params: Dictionary = DEFAULT_HAIR_MAT_PARAMS.duplicate()
var hair_alpha_curve := Vector4(0.08, 0.90, 0.48, 0.50)
var hair_alpha_floor := 0.12

var _bone_cache: Dictionary = {}
var _grest: Array[Transform3D] = []
var _tpose_basis: Dictionary = {}
var _local_axis: Dictionary = {}
var _left_fingers: Array[Dictionary] = []
var _c66_cached := false
var _c66_pelvis_y := 0.8423
var _c66_foot_y := 0.0890
var _pelvis_y := 0.9997
var _toe_sole_offset := 0.0408
var _ankle_height := 0.1534
var _racket_frame_j8 := Basis.IDENTITY
var _grip_local_inv := Basis.IDENTITY

var _root_idx := -1
var _bip_idx := -1
var _pelvis_idx := -1
var _spine_idx := -1
var _spine1_idx := -1
var _spine2_idx := -1
var _neck_idx := -1
var _head_idx := -1
var _l_clav_idx := -1
var _l_uarm_idx := -1
var _l_farm_idx := -1
var _l_hand_idx := -1
var _r_clav_idx := -1
var _r_uarm_idx := -1
var _r_farm_idx := -1
var _r_hand_idx := -1
var _l_thigh_idx := -1
var _l_calf_idx := -1
var _l_foot_idx := -1
var _l_toe_idx := -1
var _r_thigh_idx := -1
var _r_calf_idx := -1
var _r_foot_idx := -1
var _r_toe_idx := -1

static func set_web_manifest_ready(ready: bool) -> void:
	_web_manifest_ready = ready

static func cache_glb_bytes(id: String, bytes: PackedByteArray) -> void:
	if not bytes.is_empty():
		_glb_bytes_cache[id.to_lower()] = bytes

static func role_ready(id: String) -> bool:
	var key := id.to_lower()
	if OS.has_feature("web"):
		return _web_manifest_ready and _glb_bytes_cache.has(key)
	return _glb_bytes_cache.has(key) or FileAccess.file_exists(DIR + key + ".glb") or FileAccess.file_exists(DIR + key + "_web.glb")

static func available() -> bool:
	return role_ready("eve") and role_ready("tachy")

static func get_motions() -> SbMotion:
	if _motions == null:
		_motions = SbMotion.new()
	if not _motions.loaded and not OS.has_feature("web"):
		var bundle_path := DIR + "stellarblade_fighter_motions.json"
		if FileAccess.file_exists(bundle_path):
			_motions.load_file(bundle_path)
	return _motions

static func _any_match(s: String, items: Array) -> bool:
	for it in items:
		if it in s:
			return true
	return false

func configure(id: String, c66_rig: Skeleton3D = null) -> bool:
	role = id.to_lower()
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var ok := false
	if _glb_bytes_cache.has(role):
		ok = doc.append_from_buffer(_glb_bytes_cache[role], "", state) == OK
	elif not OS.has_feature("web"):
		var full_path := DIR + role + ".glb"
		var web_path := DIR + role + "_web.glb"
		var path := full_path if FileAccess.file_exists(full_path) else web_path
		if FileAccess.file_exists(path):
			ok = doc.append_from_file(path, state) == OK
	if not ok:
		return false

	var model := doc.generate_scene(state)
	if not model:
		return false
	add_child(model)

	var rigs := model.find_children("*", "Skeleton3D", true, false)
	if rigs.is_empty():
		model.queue_free()
		return false
	rig = rigs[0]

	transform = Transform3D(TURN * Basis.from_scale(Vector3.ONE * UNIT), Vector3.ZERO)
	for mesh_node in model.find_children("*", "MeshInstance3D", true, false):
		var mi := mesh_node as MeshInstance3D
		if mi:
			mi.custom_aabb = AABB(Vector3(-4, -2, -4), Vector3(8, 7, 8))

	_fix_materials(model, role)

	if role == "eve":
		var face: MeshInstance3D = model.find_child("CH_P_EVE_Face_Jali3", true, false)
		var bangs_mesh: MeshInstance3D = model.find_child("CH_P_EVE_Hair_Seperate_001-1_Hair_V01", true, false)
		var head_idx: int = rig.find_bone("Bip001-Head")
		if face and head_idx >= 0:
			var ez := EzClothHair.new()
			ez.setup_eve(rig, head_idx, face, bangs_mesh)
			ez.apply_preset("Natural")
			hair = ez
			add_child(ez.debug_mesh)
	elif role == "tachy":
		var face: MeshInstance3D = model.find_child("CH_NPC_TachyNPC_Face_Jali2", true, false)
		var head_idx: int = rig.find_bone("Bip001-Head")
		if face and head_idx >= 0:
			var ez := EzClothHair.new()
			ez.setup_tachy(rig, head_idx, face)
			ez.apply_preset("Natural")
			hair = ez
			add_child(ez.debug_mesh)

	_cache_bones()
	_cache_left_fingers()
	if c66_rig != null:
		_cache_c66_bind(c66_rig)
	return _bip_idx >= 0 and _head_idx >= 0 and _r_hand_idx >= 0

func _fix_materials(model: Node, role_name: String) -> void:
	hair_materials.clear()
	eyelash_materials.clear()
	var backlight := Color(0.45, 0.25, 0.14) if role_name == "eve" else Color(0.24, 0.22, 0.26)
	for mesh_node in model.find_children("*", "MeshInstance3D", true, false):
		var mi := mesh_node as MeshInstance3D
		if not mi or not mi.mesh:
			continue
		for s in mi.mesh.get_surface_count():
			var mat: Material = mi.mesh.surface_get_material(s)
			if not (mat is BaseMaterial3D):
				continue
			var bm := mat as BaseMaterial3D
			var low := bm.resource_name.to_lower()
			if "hair" in low or "hr_01" in low or "tail" in low:
				if bm.albedo_texture != null:
					var is_wisp_only: bool = "hair_new2" in low
					var is_bangs: bool = "bangs" in low
					var wisp_mat := ShaderMaterial.new()
					wisp_mat.shader = HairWispShader
					wisp_mat.set_shader_parameter("albedo_tex", bm.albedo_texture)
					wisp_mat.set_shader_parameter("backlight_col", backlight)
					wisp_mat.set_shader_parameter("is_wisp_only", 1.0 if is_wisp_only else 0.0)
					wisp_mat.set_shader_parameter("wisp_opacity", float(hair_mat_params.wisp_opacity))
					wisp_mat.set_shader_parameter("wisp_softness", float(hair_mat_params.wisp_softness))
					wisp_mat.set_shader_parameter("wisp_u_cutoff", float(hair_mat_params.wisp_u_cutoff))
					wisp_mat.set_shader_parameter("rim_translucency", float(hair_mat_params.rim_translucency))
					wisp_mat.set_shader_parameter("core_cutoff", float(hair_mat_params.core_cutoff))
					if is_bangs:
						var bangs_mat := ShaderMaterial.new()
						bangs_mat.shader = HairBangsShader
						bangs_mat.render_priority = 3
						bangs_mat.set_shader_parameter("albedo_tex", bm.albedo_texture)
						bangs_mat.set_shader_parameter("backlight_col", backlight)
						bangs_mat.set_shader_parameter("wisp_u_cutoff", float(hair_mat_params.wisp_u_cutoff))
						bangs_mat.set_shader_parameter("bangs_opacity", float(hair_mat_params.bangs_opacity))
						bangs_mat.set_shader_parameter("tip_softness", float(hair_mat_params.tip_softness))
						bangs_mat.set_shader_parameter("show_stiff_map", float(hair_mat_params.show_stiff_map))
						bangs_mat.set_shader_parameter("alpha_curve_params", hair_alpha_curve)
						bangs_mat.set_shader_parameter("alpha_free_floor", hair_alpha_floor)
						bangs_mat.set_shader_parameter("rim_translucency", float(hair_mat_params.rim_translucency))
						wisp_mat.render_priority = 4
						wisp_mat.set_shader_parameter("core_fringe_opacity", 0.0)
						wisp_mat.set_meta("is_bangs_wisp", true)
						bangs_mat.next_pass = wisp_mat
						mi.mesh.surface_set_material(s, bangs_mat)
						hair_materials.append(bangs_mat)
						hair_materials.append(wisp_mat)
					elif is_wisp_only:
						wisp_mat.render_priority = 4
						wisp_mat.set_shader_parameter("core_fringe_opacity", 0.0)
						mi.mesh.surface_set_material(s, wisp_mat)
						hair_materials.append(wisp_mat)
					else:
						var core_mat := ShaderMaterial.new()
						core_mat.shader = HairCoreShader
						core_mat.set_shader_parameter("albedo_tex", bm.albedo_texture)
						core_mat.set_shader_parameter("backlight_col", backlight)
						core_mat.set_shader_parameter("is_wisp_only", 0.0)
						core_mat.set_shader_parameter("wisp_u_cutoff", float(hair_mat_params.wisp_u_cutoff))
						core_mat.set_shader_parameter("core_cutoff", float(hair_mat_params.core_cutoff))
						wisp_mat.render_priority = 2
						wisp_mat.set_shader_parameter("core_fringe_opacity", 1.0)
						core_mat.next_pass = wisp_mat
						mi.mesh.surface_set_material(s, core_mat)
						hair_materials.append(core_mat)
						hair_materials.append(wisp_mat)
				else:
					bm.cull_mode = BaseMaterial3D.CULL_DISABLED
					bm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_DEPTH_PRE_PASS
					bm.roughness = 0.46
					bm.metallic = 0.0
			elif "eyebrow" in low or "eyeshadow" in low or "tearline" in low or "plastic" in low:
				bm.cull_mode = BaseMaterial3D.CULL_DISABLED
				bm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
				bm.render_priority = 1 if "eyebrow" in low else 0
				if "plastic" in low:
					bm.albedo_color.a = 0.16
			elif "eyelash" in low or low.begins_with("newmaterial"):
				var lash_mat := ShaderMaterial.new()
				lash_mat.shader = EyelashShader
				lash_mat.render_priority = 2
				lash_mat.set_shader_parameter("albedo_col", bm.albedo_color)
				lash_mat.set_shader_parameter("backlight_col", backlight)
				lash_mat.set_shader_parameter("lash_opacity", float(hair_mat_params.lash_opacity))
				lash_mat.set_shader_parameter("lash_softness", 1.25)
				lash_mat.set_shader_parameter("rim_translucency", float(hair_mat_params.rim_translucency))
				mi.mesh.surface_set_material(s, lash_mat)
				eyelash_materials.append(lash_mat)
			if "10_suit" in low:
				bm.emission_enabled = false
			elif "wireemissive" in low:
				bm.emission_enabled = true
				bm.emission = Color(1.0, 0.18, 0.05)
				bm.emission_energy_multiplier = 1.4
			if "head_v02" in low or "na_21_head" in low or "09_skin" in low:
				bm.roughness = 0.56
				bm.metallic = 0.0
				bm.metallic_specular = 0.30
			if "eye" in low and not _any_match(low, ["eyebrow", "eyelash", "eyeshadow"]):
				bm.roughness = 0.10
				bm.metallic = 0.0

func _cache_bones() -> void:
	_bone_cache.clear()
	_grest.resize(rig.get_bone_count())
	for i in rig.get_bone_count():
		_bone_cache[rig.get_bone_name(i)] = i
		_grest[i] = rig.get_bone_global_rest(i)

	_root_idx = rig.find_bone("Root")
	_bip_idx = rig.find_bone("Bip001")
	_pelvis_idx = rig.find_bone("Bip001-Pelvis")
	_spine_idx = rig.find_bone("Bip001-Spine")
	_spine1_idx = rig.find_bone("Bip001-Spine1")
	_spine2_idx = rig.find_bone("Bip001-Spine2")
	_neck_idx = rig.find_bone("Bip001-Neck")
	_head_idx = rig.find_bone("Bip001-Head")
	_l_clav_idx = rig.find_bone("Bip001-L-Clavicle")
	_l_uarm_idx = rig.find_bone("Bip001-L-UpperArm")
	_l_farm_idx = rig.find_bone("Bip001-L-Forearm")
	_l_hand_idx = rig.find_bone("Bip001-L-Hand")
	_r_clav_idx = rig.find_bone("Bip001-R-Clavicle")
	_r_uarm_idx = rig.find_bone("Bip001-R-UpperArm")
	_r_farm_idx = rig.find_bone("Bip001-R-Forearm")
	_r_hand_idx = rig.find_bone("Bip001-R-Hand")
	_l_thigh_idx = rig.find_bone("Bip001-L-Thigh")
	_l_calf_idx = rig.find_bone("Bip001-L-Calf")
	_l_foot_idx = rig.find_bone("Bip001-L-Foot")
	_l_toe_idx = rig.find_bone("Bip001-L-Toe0")
	_r_thigh_idx = rig.find_bone("Bip001-R-Thigh")
	_r_calf_idx = rig.find_bone("Bip001-R-Calf")
	_r_foot_idx = rig.find_bone("Bip001-R-Foot")
	_r_toe_idx = rig.find_bone("Bip001-R-Toe0")

	if _pelvis_idx >= 0:
		_pelvis_y = _grest[_pelvis_idx].origin.y
	if _l_toe_idx >= 0:
		_toe_sole_offset = _grest[_l_toe_idx].origin.y
	if _l_foot_idx >= 0:
		_ankle_height = _grest[_l_foot_idx].origin.y * UNIT
	var ry := RACKET_AXIS_J8.normalized()
	var rz := RACKET_EDGE_J8.normalized().cross(ry).normalized()
	var rx := ry.cross(rz).normalized()
	_racket_frame_j8 = Basis(rx, ry, rz)
	_grip_local_inv = SWORD_GRIP_LOCAL_BASIS.orthonormalized().transposed()

func _cache_left_fingers() -> void:
	_left_fingers.clear()
	if _l_hand_idx < 0:
		return
	var hand_rest: Transform3D = _grest[_l_hand_idx]
	var hand_mid_idx := rig.find_bone("Bip001-L-Finger2")
	var fwd_dir := Vector3.DOWN
	if hand_mid_idx >= 0:
		fwd_dir = (_grest[hand_mid_idx].origin - hand_rest.origin).normalized()
	var palm_in := Vector3.LEFT
	var curl_rig := fwd_dir.cross(palm_in).normalized()
	if curl_rig.is_zero_approx():
		curl_rig = Vector3.BACK
	var suffixes := ["", "1", "2"]
	for f in 5:
		var angles := [0.42, 0.65, 0.52] if f == 0 else [0.85, 1.05, 0.85]
		for j in 3:
			var bname := "Bip001-L-Finger%d%s" % [f, suffixes[j]]
			var idx := rig.find_bone(bname)
			if idx < 0:
				continue
			var b_axis_local := _grest[idx].basis.inverse() * curl_rig
			if b_axis_local.length_squared() < 1e-4:
				b_axis_local = Vector3.RIGHT
			_left_fingers.append({
				"idx": idx,
				"rest_rot": rig.get_bone_rest(idx).basis.get_rotation_quaternion(),
				"axis": b_axis_local.normalized(),
				"angle": angles[j] * (0.7 if f == 0 else 1.0),
			})

func _apply_finger_poses() -> void:
	for item in _left_fingers:
		rig.set_bone_pose_rotation(item.idx, item.rest_rot * Quaternion(item.axis, item.angle))
	for bn in SWORD_GRIP_R_FINGERS:
		if _bone_cache.has(bn):
			rig.set_bone_pose_rotation(_bone_cache[bn], SWORD_GRIP_R_FINGERS[bn])

func _cache_c66_bind(c66_rig: Skeleton3D) -> void:
	if c66_rig == null or c66_rig.get_bone_count() < 15:
		return
	_tpose_basis.clear()
	_local_axis.clear()
	_c66_pelvis_y = maxf(0.1, c66_rig.get_bone_rest(0).origin.y)
	_c66_foot_y = minf(c66_rig.get_bone_rest(11).origin.y, c66_rig.get_bone_rest(14).origin.y)

	var pairs := [
		[_l_uarm_idx, _l_farm_idx, 3, 4],
		[_l_farm_idx, _l_hand_idx, 4, 5],
		[_r_uarm_idx, _r_farm_idx, 6, 7],
		[_r_farm_idx, _r_hand_idx, 7, 8],
		[_l_thigh_idx, _l_calf_idx, 9, 10],
		[_l_calf_idx, _l_foot_idx, 10, 11],
		[_r_thigh_idx, _r_calf_idx, 12, 13],
		[_r_calf_idx, _r_foot_idx, 13, 14],
	]
	for p in pairs:
		var bi: int = p[0]
		var bi_c: int = p[1]
		var ci: int = p[2]
		var ci_c: int = p[3]
		if bi < 0 or bi_c < 0:
			continue
		var rest_dir := (_grest[bi_c].origin - _grest[bi].origin).normalized()
		var c66_dir := (TURN * (c66_rig.get_bone_rest(ci_c).origin - c66_rig.get_bone_rest(ci).origin)).normalized()
		if rest_dir.is_zero_approx() or c66_dir.is_zero_approx():
			_tpose_basis[bi] = _grest[bi].basis
			_local_axis[bi] = Vector3.UP
			continue
		var align_q := Quaternion(rest_dir, c66_dir)
		_tpose_basis[bi] = (Basis(align_q) * _grest[bi].basis).orthonormalized()
		_local_axis[bi] = (_grest[bi].basis.inverse() * rest_dir).normalized()

	# Align hand rest frames to their parent forearm's T-pose alignment so wrist grip follows cleanly.
	for hand_pair in [[_l_hand_idx, _l_farm_idx], [_r_hand_idx, _r_farm_idx]]:
		var hi: int = hand_pair[0]
		var fi: int = hand_pair[1]
		if hi < 0 or fi < 0 or not _tpose_basis.has(fi):
			continue
		var delta_f: Basis = (_tpose_basis[fi] as Basis) * (_grest[fi].basis as Basis).inverse()
		_tpose_basis[hi] = (delta_f * (_grest[hi].basis as Basis)).orthonormalized()

	_c66_cached = true

func _set_global_rot(b_idx: int, desired_basis: Basis) -> void:
	if b_idx < 0:
		return
	var p_idx: int = rig.get_bone_parent(b_idx)
	var p_basis: Basis = rig.get_bone_global_pose(p_idx).basis if p_idx >= 0 else Basis.IDENTITY
	var local_b: Basis = (p_basis.inverse() * desired_basis).orthonormalized()
	rig.set_bone_pose_rotation(b_idx, local_b.get_rotation_quaternion())

func _set_bip_global(desired_basis: Basis, desired_origin: Vector3) -> void:
	if _bip_idx < 0:
		return
	var p_tf: Transform3D = rig.get_bone_global_pose(_root_idx) if _root_idx >= 0 else Transform3D.IDENTITY
	var local_tf: Transform3D = p_tf.affine_inverse() * Transform3D(desired_basis.orthonormalized(), desired_origin)
	rig.set_bone_pose_position(_bip_idx, local_tf.origin)
	rig.set_bone_pose_rotation(_bip_idx, local_tf.basis.get_rotation_quaternion())

func _swing_align(b: Basis, local_axis: Vector3, target_dir: Vector3) -> Basis:
	if target_dir.length_squared() < 1e-6:
		return b
	var cur_dir := (b * local_axis).normalized()
	var want_dir := target_dir.normalized()
	if cur_dir.length_squared() < 1e-6:
		return b
	return (Basis(Quaternion(cur_dir, want_dir)) * b).orthonormalized()

func pose_contact66(c66_rig: Skeleton3D, seek := false, dt := 1.0 / 60.0) -> bool:
	if not rig or c66_rig == null or c66_rig.get_bone_count() < 15:
		return false
	if not _c66_cached:
		_cache_c66_bind(c66_rig)

	rig.reset_bone_poses()

	var pel_c66 := TURN * c66_rig.get_bone_pose_position(0)
	var pel_d := TURN * c66_rig.get_bone_pose(0).basis * TURN
	var chest_d := TURN * c66_rig.get_bone_pose(1).basis * TURN
	var head_d := TURN * c66_rig.get_bone_pose(2).basis * TURN
	var q_pel := pel_d.orthonormalized().get_rotation_quaternion()
	var q_chest := chest_d.orthonormalized().get_rotation_quaternion()
	var q_head := head_d.orthonormalized().get_rotation_quaternion()

	var pelvis_rig_pos := Vector3(
		pel_c66.x / UNIT,
		pel_c66.y * (_pelvis_y / _c66_pelvis_y),
		pel_c66.z / UNIT
	)

	# 1. Root / Pelvis / Lower Spine
	var bip_basis: Basis = pel_d * _grest[_bip_idx].basis
	_set_bip_global(bip_basis, pelvis_rig_pos)
	if _pelvis_idx >= 0:
		_set_global_rot(_pelvis_idx, pel_d * _grest[_pelvis_idx].basis)
	if _spine_idx >= 0:
		_set_global_rot(_spine_idx, Basis(q_pel.slerp(q_chest, 0.35)) * _grest[_spine_idx].basis)

	# 2. Legs (children of Bip001-Spine)
	var leg_sets := [
		[_l_thigh_idx, _l_calf_idx, _l_foot_idx, 9, 10, 11],
		[_r_thigh_idx, _r_calf_idx, _r_foot_idx, 12, 13, 14],
	]
	for leg in leg_sets:
		var th_idx: int = leg[0]
		var ca_idx: int = leg[1]
		var ft_idx: int = leg[2]
		var c_th: int = leg[3]
		var c_ca: int = leg[4]
		var c_ft: int = leg[5]
		var p_th := c66_rig.get_bone_pose_position(c_th)
		var p_ca := c66_rig.get_bone_pose_position(c_ca)
		var p_ft := c66_rig.get_bone_pose_position(c_ft)
		if th_idx >= 0 and _tpose_basis.has(th_idx):
			var th_b := (TURN * c66_rig.get_bone_pose(c_th).basis * TURN) * (_tpose_basis[th_idx] as Basis)
			th_b = _swing_align(th_b, _local_axis[th_idx], TURN * (p_ca - p_th))
			_set_global_rot(th_idx, th_b)
		if ca_idx >= 0 and _tpose_basis.has(ca_idx):
			var ca_b := (TURN * c66_rig.get_bone_pose(c_ca).basis * TURN) * (_tpose_basis[ca_idx] as Basis)
			ca_b = _swing_align(ca_b, _local_axis[ca_idx], TURN * (p_ft - p_ca))
			_set_global_rot(ca_idx, ca_b)
		if ft_idx >= 0:
			_set_global_rot(ft_idx, (TURN * c66_rig.get_bone_pose(c_ft).basis * TURN) * _grest[ft_idx].basis)

	# 3. Upper Spine / Neck / Head
	if _spine1_idx >= 0:
		_set_global_rot(_spine1_idx, Basis(q_pel.slerp(q_chest, 0.68)) * _grest[_spine1_idx].basis)
	if _spine2_idx >= 0:
		_set_global_rot(_spine2_idx, chest_d * _grest[_spine2_idx].basis)
	if _neck_idx >= 0:
		_set_global_rot(_neck_idx, Basis(q_chest.slerp(q_head, 0.45)) * _grest[_neck_idx].basis)
	if _head_idx >= 0:
		_set_global_rot(_head_idx, head_d * _grest[_head_idx].basis)

	# 4. Clavicles / Arms / Hands (children of Bip001-Neck)
	var arm_sets := [
		[_l_clav_idx, _l_uarm_idx, _l_farm_idx, _l_hand_idx, 3, 4, 5],
		[_r_clav_idx, _r_uarm_idx, _r_farm_idx, _r_hand_idx, 6, 7, 8],
	]
	for arm in arm_sets:
		var cl_idx: int = arm[0]
		var u_idx: int = arm[1]
		var f_idx: int = arm[2]
		var h_idx: int = arm[3]
		var c_u: int = arm[4]
		var c_f: int = arm[5]
		var c_h: int = arm[6]
		var p_u := c66_rig.get_bone_pose_position(c_u)
		var p_f := c66_rig.get_bone_pose_position(c_f)
		var p_h := c66_rig.get_bone_pose_position(c_h)
		var u_live_b := Basis.IDENTITY
		if u_idx >= 0 and _tpose_basis.has(u_idx):
			u_live_b = (TURN * c66_rig.get_bone_pose(c_u).basis * TURN) * (_tpose_basis[u_idx] as Basis)
			u_live_b = _swing_align(u_live_b, _local_axis[u_idx], TURN * (p_f - p_u))
			if cl_idx >= 0:
				var q_u_delta := (u_live_b * _grest[u_idx].basis.inverse()).orthonormalized().get_rotation_quaternion()
				_set_global_rot(cl_idx, Basis(q_chest.slerp(q_u_delta, 0.25)) * _grest[cl_idx].basis)
			_set_global_rot(u_idx, u_live_b)
		if f_idx >= 0 and _tpose_basis.has(f_idx):
			var l_live_b := (TURN * c66_rig.get_bone_pose(c_f).basis * TURN) * (_tpose_basis[f_idx] as Basis)
			l_live_b = _swing_align(l_live_b, _local_axis[f_idx], TURN * (p_h - p_f))
			_set_global_rot(f_idx, l_live_b)
		if h_idx >= 0 and _tpose_basis.has(h_idx):
			if h_idx == _r_hand_idx:
				var j8_b: Basis = c66_rig.get_bone_pose(c_h).basis.orthonormalized()
				var target_grip_rig: Basis = (TURN * j8_b * _racket_frame_j8).orthonormalized()
				var h_live_b: Basis = (target_grip_rig * _grip_local_inv).orthonormalized()
				_set_global_rot(h_idx, h_live_b)
			else:
				var h_live_b := (TURN * c66_rig.get_bone_pose(c_h).basis * TURN) * (_tpose_basis[h_idx] as Basis)
				_set_global_rot(h_idx, h_live_b)

	# 5. Finger grips
	_apply_finger_poses()

	# 6. Ground clamping so boots stay flush on Y=0 without flattening jumps/dives
	if _l_toe_idx >= 0 and _r_toe_idx >= 0:
		var l_toe_y := rig.get_bone_global_pose(_l_toe_idx).origin.y
		var r_toe_y := rig.get_bone_global_pose(_r_toe_idx).origin.y
		var sole_y := minf(l_toe_y, r_toe_y) - _toe_sole_offset
		var c66_min_foot := minf(c66_rig.get_bone_pose_position(11).y, c66_rig.get_bone_pose_position(14).y)
		var c66_lift := maxf(0.0, c66_min_foot - _c66_foot_y) / UNIT
		if c66_min_foot < 0.24:
			var dy := c66_lift - sole_y
			_set_bip_global(bip_basis, pelvis_rig_pos + Vector3(0.0, dy, 0.0))
		elif sole_y < 0.0:
			_set_bip_global(bip_basis, pelvis_rig_pos + Vector3(0.0, -sole_y, 0.0))

	# 7. Real-time EzCloth hair simulation
	_tick_hair(dt, seek)
	return true

func pose_nm_clip(clip_key: String, time_sec: float, dt := 1.0 / 60.0, seek := false, yaw := 0.0) -> bool:
	if not rig:
		return false
	var lib := get_motions()
	if not lib.has_clip(clip_key):
		return false
	var frame := lib.sample(clip_key, time_sec)
	if frame.is_empty():
		return false

	rig.reset_bone_poses()
	var turn_q := Quaternion(Vector3.UP, yaw)
	var track_bones: Array = frame.bones
	var quats: Array = frame.q
	var rp: Vector3 = frame.rp
	var bp: Vector3 = frame.bp
	if _root_idx >= 0:
		rig.set_bone_pose_position(_root_idx, turn_q * Vector3(0.0, rp.y, 0.0))
	if _bip_idx >= 0:
		rig.set_bone_pose_position(_bip_idx, bp)
	for i in track_bones.size():
		var bname: String = track_bones[i]
		if not _bone_cache.has(bname):
			continue
		var idx: int = _bone_cache[bname]
		var q: Quaternion = quats[i]
		if idx == _root_idx:
			q = turn_q * q
		rig.set_bone_pose_rotation(idx, q)
	for bn in SWORD_GRIP_R_FINGERS:
		if _bone_cache.has(bn):
			rig.set_bone_pose_rotation(_bone_cache[bn], SWORD_GRIP_R_FINGERS[bn])

	if _root_idx >= 0 and _l_foot_idx >= 0 and _r_foot_idx >= 0 and not ("KnockDown" in clip_key):
		var lf_y := rig.get_bone_global_pose(_l_foot_idx).origin.y * UNIT
		var rf_y := rig.get_bone_global_pose(_r_foot_idx).origin.y * UNIT
		var min_fy := minf(lf_y, rf_y)
		var min_allowed := _ankle_height - 0.015
		if min_fy < min_allowed:
			var cur_rp := rig.get_bone_pose_position(_root_idx)
			rig.set_bone_pose_position(_root_idx, cur_rp + Vector3(0.0, (min_allowed - min_fy) / UNIT, 0.0))

	_tick_hair(dt, seek)
	return true

func _tick_hair(dt: float, seek: bool) -> void:
	if not hair or not rig or _head_idx < 0:
		return
	var hw: Transform3D = rig.global_transform * rig.get_bone_global_pose(_head_idx)
	hw.basis = hw.basis.orthonormalized()
	if seek:
		hair.reset_state()
	hair.tick(hw, dt)

func right_hand_actor_pos() -> Vector3:
	if not rig or _r_hand_idx < 0:
		return Vector3.ZERO
	return transform * rig.get_bone_global_pose(_r_hand_idx).origin

func right_fist_actor_pos() -> Vector3:
	if not rig or _r_hand_idx < 0:
		return Vector3.ZERO
	return transform * (rig.get_bone_global_pose(_r_hand_idx) * SWORD_GRIP_LOCAL_POS)

func racket_j8_actor_pos(j8_basis: Basis) -> Vector3:
	return right_fist_actor_pos() - j8_basis.orthonormalized() * RACKET_GRIP_OFFSET_J8

func min_toe_world_y() -> float:
	if not rig or _l_toe_idx < 0 or _r_toe_idx < 0:
		return 0.0
	var ly := (rig.global_transform * rig.get_bone_global_pose(_l_toe_idx)).origin.y
	var ry := (rig.global_transform * rig.get_bone_global_pose(_r_toe_idx)).origin.y
	return minf(ly, ry)

func set_hair_preset(preset_name: String) -> void:
	if hair and EzClothHair.PRESETS.has(preset_name):
		hair.apply_preset(preset_name)

func set_wind_strength(val: float) -> void:
	if hair:
		hair.set_global_param("wind_strength", clampf(val, 0.0, 5.0))

func last_hair_ms() -> float:
	return hair.last_solve_ms() if hair else 0.0

func hair_stats() -> Dictionary:
	if not hair:
		return {}
	return {
		"role": role,
		"bones": rig.get_bone_count() if rig else 0,
		"chains": hair.ponytail_chain_count() if role == "eve" else 0,
		"particles": hair.particle_count(),
		"links": hair.link_count(),
		"mapped_bones": hair.bone_count(),
		"peak_motion": hair.peak_motion(),
		"audit_errors": hair.audit_errors(),
		"solve_ms": hair.last_solve_ms(),
	}
