class_name MmdEzClothSim
extends Node3D
## GDScript btCloth::Spring-style SimMesh solver with shared EzClothBoneMap
## segment mapping for planted Skeleton3D chains, including hair, skirt, and wings.
## Web builds load the shared EzCloth GDExtension from the exported .wasm library.

const FIXED_DT := 1.0 / 60.0
const PIN_EPSILON := 0.000001
const PART_ANCHORS := {
	"hair": "Head", "skirt": "Hips", "wing": "Chest", "tail": "Hips",
	"tophem": "Spine", "sleeve_l": "L_UpperArm", "sleeve_r": "R_UpperArm",
}
const PART_WIRE_COLORS := {
	"hair": Color(0.28, 0.88, 1.0, 0.92),
	"skirt": Color(1.0, 0.68, 0.24, 0.92),
	"wing": Color(0.91, 0.48, 0.98, 0.92),
	"tail": Color(0.48, 0.98, 0.65, 0.92),
	"tophem": Color(0.98, 0.52, 0.72, 0.92),
	"sleeve_l": Color(0.55, 0.92, 0.42, 0.92),
	"sleeve_r": Color(0.55, 0.92, 0.42, 0.92),
}
const SPRING_PARAM_RANGES := {
	"stiffness": Vector2(0.0, 1.0), "lateral_stiffness": Vector2(0.0, 1.0),
	"shear_stiffness": Vector2(0.0, 1.0), "stretch_limit": Vector2(0.5, 2.0),
	"compression_limit": Vector2(0.5, 1.0), "stretch_stiffness": Vector2(0.0, 1.0),
	"allowed_stretch": Vector2(0.0, 0.5), "stretch_rigid_factor": Vector2(0.0, 1.0),
	"bend_stiffness": Vector2(0.0, 1.0), "bend_curvature": Vector2(0.0, 2.0),
	"bend_flatness": Vector2(0.0, 1.0), "bend_max_angle_deg": Vector2(1.0, 180.0),
	"stitch_stiffness": Vector2(0.0, 1.0), "allowed_stitch_distance": Vector2(0.0, 0.5),
	"reference_pose_scale": Vector2(0.2, 3.0), "reference_pose_max_cm": Vector2(0.0, 100.0),
	"reference_pose_stiffness": Vector2(0.0, 1.0), "min_normal_dist": Vector2(-0.20, 0.05),
	"max_normal_dist": Vector2(0.0, 0.35), "normal_stiffness": Vector2(0.0, 1.0),
}
const LEGACY_PARAM_ALIASES := {
	"enable_local_range": "enable_reference_pose",
	"local_range_scale": "reference_pose_scale",
	"local_range_max_cm": "reference_pose_max_cm",
	"local_range_stiffness": "reference_pose_stiffness",
}


static func _canonical_param_key(key: String) -> String:
	return str(LEGACY_PARAM_ALIASES.get(key, key))
const EXTRA_PART_PARAMS := {
	"standard_use_substep": true, "stretch_use_substep": true,
	"bend_use_substep": true, "stitch_use_substep": true, "use_substep_collidable": true,
	"pin_mode": 0, "fixed_vertex_alpha": 10.0, "top_pin_band": 0.10, "particle_mass": 15.0,
	"use_mesh_topology": true, "use_fixed_timestep": true,
	"slow_motion_factor": 1.0, "target_framerate": 60.0,
	"teleport_velocity": 3500.0, "reset_after_teleport": true,
	"use_blend_translation": false, "min_translation_blend": 0.0, "max_translation_blend": 1.0,
}

var _skeleton: Skeleton3D = null
var _model_root: Node3D = null
var _active := false
var _enabled := true
var _motion_mode := "idle_breeze"
var _clock := 0.0
var _last_solve_us := 0

var _debug_sim_mesh := false
var _debug_bones := false
var _debug_colliders := false
var _debug_particles := false
var _constraint_mode := 0
var _lod_level := 0
var _cloth_slomo := 1.0

var _gravity_dir := 0
var _gravity_scale := 1.0
var _wind_strength := 1.0
var _wind_az_deg := 0.0
var _wind_el_deg := 8.0
var _wind_gust := 0.45
var _wind_freq := 3.6
var _radius_scale := 1.0

var _parts: Dictionary = {}
var _spec: Dictionary = {}
var _body_bones: Dictionary = {} # canon_name -> { idx, rest_pos, rest_rot, rest_g, rest_g_basis, parent_rest_basis }
var _body_bone_names := [
	"Hips", "Spine", "Chest", "UpperChest", "Neck", "Head",
	"L_Shoulder", "L_UpperArm", "L_LowerArm", "L_Hand",
	"L_Thumb1", "L_Thumb2", "L_Index1", "L_Index2", "L_Middle1", "L_Middle2",
	"L_Ring1", "L_Ring2", "L_Little1", "L_Little2",
	"R_Shoulder", "R_UpperArm", "R_LowerArm", "R_Hand",
	"R_Thumb1", "R_Thumb2", "R_Index1", "R_Index2", "R_Middle1", "R_Middle2",
	"R_Ring1", "R_Ring2", "R_Little1", "R_Little2",
	"L_UpperLeg", "L_LowerLeg", "L_Foot",
	"R_UpperLeg", "R_LowerLeg", "R_Foot",
]
var _collider_defs: Array[Dictionary] = []
var _live_colliders: Array[Dictionary] = []
var _ground_enabled := true
var _ground_y := 0.0
var _collider_counts := {"total": 0, "boxes": 0, "spheres": 0, "tapered": 0}

# Optional interactive Cartoon Lab hooks (empty / zero overhead when unused)
var _chain_cut_rows := {}
var _chain_wetness := {}
var _chain_pull := {}
var _arm_relax_deg := 0.0
var _arm_relax_explicit := false

# Debug visualization (unshaded, no depth test, top-level synced to skeleton)
var _dbg_sim_mi: MeshInstance3D = null
var _dbg_sim_imm: ImmediateMesh = null
var _dbg_bones_mi: MeshInstance3D = null
var _dbg_bones_imm: ImmediateMesh = null
var _dbg_bones_solid_mmi: MultiMeshInstance3D = null
var _dbg_bones_solid_mm: MultiMesh = null
var _dbg_col_mi: MeshInstance3D = null
var _dbg_col_imm: ImmediateMesh = null
var _dbg_const_mi: MeshInstance3D = null
var _dbg_const_imm: ImmediateMesh = null
var _dbg_pts_mi: MeshInstance3D = null
var _dbg_pts_imm: ImmediateMesh = null
var _dbg_range_mmi: MultiMeshInstance3D = null
var _dbg_range_mm: MultiMesh = null
var _dbg_range_lines_mi: MeshInstance3D = null
var _dbg_range_imm: ImmediateMesh = null
var _dbg_range_dots_mi: MeshInstance3D = null
var _dbg_range_dots_imm: ImmediateMesh = null
var _range_count := 0
var _graph_overlay_active := false
var _graph_focus_part := "all"
var _graph_active_key := "base"

const CONSTRAINT_COLORS := [Color.TRANSPARENT, Color("55dfff"), Color("ffae48"), Color("71ffb5"), Color("e592ff")]
const PT_PINNED := Color(0.45, 0.56, 0.72, 0.88)
const PT_ACTIVE := Color(0.24, 0.94, 0.78, 0.94)
const PT_COLLIDING := Color(1.0, 0.62, 0.18, 0.98)
const BONE_BODY_COL := Color(1.0, 0.78, 0.24, 0.62)


func _init() -> void:
	name = "MmdEzClothSim"
	_dbg_sim_mi = _make_debug_mesh("EzDbgSimMesh", true)
	_dbg_sim_imm = _dbg_sim_mi.mesh as ImmediateMesh
	add_child(_dbg_sim_mi)

	_dbg_bones_mi = _make_debug_mesh("EzDbgBones", true)
	_dbg_bones_imm = _dbg_bones_mi.mesh as ImmediateMesh
	(_dbg_bones_mi.material_override as StandardMaterial3D).render_priority = 5
	add_child(_dbg_bones_mi)

	_dbg_bones_solid_mmi = MultiMeshInstance3D.new()
	_dbg_bones_solid_mmi.name = "EzDbgBonesSolid"
	_dbg_bones_solid_mmi.top_level = true
	_dbg_bones_solid_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_dbg_bones_solid_mmi.visible = false
	_dbg_bones_solid_mmi.custom_aabb = AABB(Vector3(-3.0, -3.0, -3.0), Vector3(6.0, 6.0, 6.0))
	_dbg_bones_solid_mmi.material_override = _make_blender_bone_material()
	_dbg_bones_solid_mm = MultiMesh.new()
	_dbg_bones_solid_mm.transform_format = MultiMesh.TRANSFORM_3D
	_dbg_bones_solid_mm.use_colors = true
	_dbg_bones_solid_mm.use_custom_data = true
	_dbg_bones_solid_mm.mesh = _make_blender_octa_bone_mesh()
	_dbg_bones_solid_mmi.multimesh = _dbg_bones_solid_mm
	add_child(_dbg_bones_solid_mmi)

	_dbg_col_mi = _make_debug_mesh("EzDbgColliders", true)
	_dbg_col_imm = _dbg_col_mi.mesh as ImmediateMesh
	add_child(_dbg_col_mi)

	_dbg_const_mi = _make_debug_mesh("EzDbgConstraints", true)
	_dbg_const_imm = _dbg_const_mi.mesh as ImmediateMesh
	(_dbg_const_mi.material_override as StandardMaterial3D).render_priority = 8
	add_child(_dbg_const_mi)

	_dbg_pts_mi = _make_debug_mesh("EzDbgParticles", true)
	_dbg_pts_imm = _dbg_pts_mi.mesh as ImmediateMesh
	var pmat := _dbg_pts_mi.material_override as StandardMaterial3D
	pmat.use_point_size = true
	pmat.point_size = 6.5
	pmat.render_priority = 10
	add_child(_dbg_pts_mi)

	_dbg_range_mmi = MultiMeshInstance3D.new()
	_dbg_range_mmi.name = "EzDbgRangeSpheres"
	_dbg_range_mmi.top_level = true
	_dbg_range_mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_dbg_range_mmi.visible = false
	var r_sphere := SphereMesh.new()
	r_sphere.radial_segments = 16
	r_sphere.rings = 8
	r_sphere.radius = 1.0
	r_sphere.height = 2.0
	var r_mat := StandardMaterial3D.new()
	r_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	r_mat.no_depth_test = true
	r_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	r_mat.vertex_color_use_as_albedo = true
	r_mat.albedo_color = Color(1.0, 1.0, 1.0, 1.0)
	r_mat.render_priority = 7
	r_sphere.material = r_mat
	_dbg_range_mm = MultiMesh.new()
	_dbg_range_mm.transform_format = MultiMesh.TRANSFORM_3D
	_dbg_range_mm.use_colors = true
	_dbg_range_mm.mesh = r_sphere
	_dbg_range_mmi.multimesh = _dbg_range_mm
	add_child(_dbg_range_mmi)

	_dbg_range_lines_mi = _make_debug_mesh("EzDbgRangeLines", true)
	_dbg_range_imm = _dbg_range_lines_mi.mesh as ImmediateMesh
	(_dbg_range_lines_mi.material_override as StandardMaterial3D).render_priority = 8
	add_child(_dbg_range_lines_mi)

	_dbg_range_dots_mi = _make_debug_mesh("EzDbgRangeDots", true)
	_dbg_range_dots_imm = _dbg_range_dots_mi.mesh as ImmediateMesh
	var r_dmat := _dbg_range_dots_mi.material_override as StandardMaterial3D
	r_dmat.use_point_size = true
	r_dmat.point_size = 6.0
	r_dmat.render_priority = 10
	add_child(_dbg_range_dots_mi)


func _make_debug_mesh(nm: String, no_depth: bool) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.name = nm
	var imm := ImmediateMesh.new()
	mi.mesh = imm
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.vertex_color_use_as_albedo = true
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mat.no_depth_test = no_depth
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mi.visible = false
	mi.top_level = true
	return mi


func is_active() -> bool:
	return _active


func get_clock() -> float:
	return _clock


func get_stats() -> Dictionary:
	var lod_pts := get_lod_particle_counts()
	var sim_pts := 0
	var sim_tris := 0
	for pid in _parts:
		var pd: Dictionary = _parts[pid]
		sim_pts += (pd["pos"] as PackedVector3Array).size()
		sim_tris += (pd["indices"] as PackedInt32Array).size() / 3
	var stats := {
		"active": _active,
		"enabled": _enabled,
		"motionMode": _motion_mode,
		"totalBones": 0,
		"lodLevel": _lod_level,
		"lodParticles": lod_pts,
		"simParticles": sim_pts,
		"simTris": sim_tris,
		"constraintMode": _constraint_mode,
		"clothSlomo": _cloth_slomo,
		"partRoots": {},
		"collidersTotal": int(_collider_counts["total"]),
		"colliderBoxes": int(_collider_counts["boxes"]),
		"colliderSpheres": int(_collider_counts["spheres"]),
		"colliderTapered": int(_collider_counts["tapered"]),
		"groundPlane": _ground_enabled,
		"lastSolveUs": _last_solve_us,
		"nativeSolver": _use_native_solver and _native_available(),
	}
	for part_id: String in PART_ANCHORS.merged(_parts):
		var part: Dictionary = _parts.get(part_id, {})
		var bone_count := int(part.get("bone_count", 0))
		stats[part_id + "Verts"] = int(part.get("vert_count", 0))
		stats[part_id + "Tris"] = int(part.get("tri_count", 0))
		stats[part_id + "Bones"] = bone_count
		stats[part_id + "Chains"] = int(part.get("chain_count", 0))
		stats["totalBones"] += bone_count
		if not part.is_empty():
			var roots: Array[String] = []
			for chain: Dictionary in part["lod0_chains"]:
				roots.append(str(chain["name"]))
			stats["partRoots"][part_id] = roots
	return stats


func get_applied_config() -> Dictionary:
	var applied_parts := {}
	for pid in _parts:
		var part: Dictionary = _parts[pid]
		var roots: Array[String] = []
		for chain: Dictionary in part["chains"]:
			var root_name := str(chain["name"])
			if not (part["disabled_roots"] as Dictionary).has(root_name):
				roots.append(root_name)
		applied_parts[pid] = {
			"enabled": part["enabled"], "params": (part["params"] as Dictionary).duplicate(true),
			"alphaCurve": (part["alpha_curve"] as Dictionary).duplicate(true), "rootBones": roots,
			"paramCurveKeys": (part["applied_param_curve_keys"] as Array).duplicate(),
		}
	return {
		"enabled": _enabled, "motionMode": _motion_mode, "gravityDir": _gravity_dir, "gravityScale": _gravity_scale,
		"wind": {"strength": _wind_strength, "azimuth_deg": _wind_az_deg, "elevation_deg": _wind_el_deg, "gust": _wind_gust, "freq": _wind_freq},
		"globalParams": {"radius_scale": _radius_scale}, "appliedParts": applied_parts,
	}


var _quality_tier := "high"
var _use_native_solver := false
var _native_fallback_warned := false
var _native_driver_bones := PackedInt32Array()
var _native_csets := {}
var _native_capsule_indices := {}
var _native_head_sph_idx := -1


func set_quality_tier(tier: String) -> void:
	_quality_tier = "low" if tier == "low" else "high"


func _find_body_bone_indices(canon_name: String) -> Array[int]:
	var result: Array[int] = []
	if _skeleton == null:
		return result
	var leg_aliases := {
		"L_UpperLeg": ["UpperLeg.L", "UpperLegD.L", "UpperLegD.L_1", "L_UpperLegD"],
		"L_LowerLeg": ["LowerLeg.L", "LowerLegD.L", "L_LowerLegD"],
		"L_Foot": ["Foot.L", "FootD.L", "L_FootD"],
		"R_UpperLeg": ["UpperLeg.R", "UpperLegD.R", "UpperLegD.R_1", "R_UpperLegD"],
		"R_LowerLeg": ["LowerLeg.R", "LowerLegD.R", "R_LowerLegD"],
		"R_Foot": ["Foot.R", "FootD.R", "R_FootD"],
	}
	var bmap_v: Variant = _spec.get("bodyBoneMap")
	if bmap_v is Dictionary:
		var mapped := str((bmap_v as Dictionary).get(canon_name, ""))
		if not mapped.is_empty():
			var mi := _skeleton.find_bone(mapped)
			if mi >= 0:
				result.append(mi)
	var exact := _skeleton.find_bone(canon_name)
	if exact >= 0 and not result.has(exact):
		result.append(exact)
	var aliases := {
		"L_UpperArm": ["UpperArm.L"],
		"L_LowerArm": ["LowerArm.L"],
		"L_Hand": ["Hand.L"],
		"R_UpperArm": ["UpperArm.R"],
		"R_LowerArm": ["LowerArm.R_1", "LowerArm.R"],
		"R_Hand": ["Hand.R"],
	}
	if result.is_empty():
		for alt_n in leg_aliases.get(canon_name, aliases.get(canon_name, [])):
			var ai := _skeleton.find_bone(str(alt_n))
			if ai >= 0:
				result.append(ai)
				break
	if result.is_empty():
		return result

	# Add same-pivot leg deform siblings, including D chains under a different
	# parent. Position matching prevents similarly named opposite-side helpers
	# (such as *_1) from crossing to the other hip.
	if leg_aliases.has(canon_name):
		var pivot: Vector3 = _skeleton.get_bone_global_rest(result[0]).origin
		var side := "L" if canon_name.begins_with("L_") else "R"
		var segment := "UpperLeg" if "UpperLeg" in canon_name else ("LowerLeg" if "LowerLeg" in canon_name else "Foot")
		for bi in _skeleton.get_bone_count():
			var bone_name := _skeleton.get_bone_name(bi)
			var lower := bone_name.to_lower()
			if not lower.contains(segment.to_lower()) or lower.contains("shadow") or lower.contains("ik") or lower.contains("tip"):
				continue
			var has_side := bone_name.contains("." + side) or bone_name.contains("_" + side) or bone_name.begins_with(side + "_")
			if not has_side:
				continue
			if _skeleton.get_bone_global_rest(bi).origin.distance_to(pivot) <= 0.025 and not result.has(bi) and not _bones_are_ancestor_related(bi, result[0]):
				result.append(bi)
	return result


func _bones_are_ancestor_related(a: int, b: int) -> bool:
	var cursor := a
	while cursor >= 0:
		if cursor == b:
			return true
		cursor = _skeleton.get_bone_parent(cursor)
	cursor = b
	while cursor >= 0:
		if cursor == a:
			return true
		cursor = _skeleton.get_bone_parent(cursor)
	return false


func _find_body_bone(canon_name: String) -> int:
	var indices := _find_body_bone_indices(canon_name)
	return indices[0] if not indices.is_empty() else -1


func setup(model_root: Node3D, spec_override: Dictionary = {}) -> bool:
	_active = false
	_parts.clear()
	_body_bones.clear()
	_collider_defs.clear()
	_live_colliders.clear()
	_collider_counts = {"total": 0, "boxes": 0, "spheres": 0, "tapered": 0}
	_model_root = model_root
	_spec = spec_override.duplicate(true) if not spec_override.is_empty() else {}
	if model_root == null:
		return false

	var skels := model_root.find_children("*", "Skeleton3D", true, false)
	if model_root is Skeleton3D:
		skels.push_front(model_root)
	if skels.is_empty():
		return false
	_skeleton = skels[0] as Skeleton3D

	# Always hide SimMesh_* authoring proxy meshes from main render
	var meshes := model_root.find_children("*", "MeshInstance3D", true, false)
	if model_root is MeshInstance3D:
		meshes.push_front(model_root)
	var sim_nodes := {}
	for n in meshes:
		var mi := n as MeshInstance3D
		if mi.name.begins_with("SimMesh_"):
			mi.visible = false
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			sim_nodes[str(mi.name)] = mi

	if sim_nodes.is_empty():
		return false

	_skeleton.reset_bone_poses()
	_skeleton.force_update_all_bone_transforms()

	# Cache canonical body bone rest poses + global/parent bases (roll-independent!)
	for bn in _body_bone_names:
		var indices := _find_body_bone_indices(bn)
		if not indices.is_empty():
			var bi := indices[0]
			var rxf := _skeleton.get_bone_rest(bi)
			var rg := _skeleton.get_bone_global_rest(bi)
			var pbi := _skeleton.get_bone_parent(bi)
			var p_basis := _skeleton.get_bone_global_rest(pbi).basis.orthonormalized() if pbi >= 0 else Basis.IDENTITY
			var bone_data: Array[Dictionary] = []
			for motion_bi in indices:
				var motion_rest := _skeleton.get_bone_rest(motion_bi)
				var motion_global := _skeleton.get_bone_global_rest(motion_bi)
				var motion_parent := _skeleton.get_bone_parent(motion_bi)
				var motion_parent_basis := _skeleton.get_bone_global_rest(motion_parent).basis.orthonormalized() if motion_parent >= 0 else Basis.IDENTITY
				bone_data.append({
					"idx": motion_bi,
					"rest_pos": motion_rest.origin,
					"rest_rot": motion_rest.basis.get_rotation_quaternion().normalized(),
					"rest_g_basis": motion_global.basis.orthonormalized(),
					"parent_rest_basis": motion_parent_basis,
				})
			_body_bones[bn] = {
				"idx": bi,
				"indices": indices,
				"bone_data": bone_data,
				"rest_pos": rxf.origin,
				"rest_rot": rxf.basis.get_rotation_quaternion().normalized(),
				"rest_g": rg,
				"rest_g_inv": rg.affine_inverse(),
				"rest_g_basis": rg.basis.orthonormalized(),
				"parent_rest_basis": p_basis,
			}

	var part_specs: Dictionary = _spec.get("parts", {})
	# Resolve the main tail before its child fins even if JSON keys were sorted.
	for part_id: String in PART_ANCHORS.merged(part_specs):
		var part_spec: Dictionary = part_specs.get(part_id, {})
		var label := part_id.capitalize()
		var mesh_name := str(part_spec.get("simMeshNode", "SimMesh_" + label))
		if not sim_nodes.has(mesh_name):
			continue
		var anchor_name := str(part_spec.get("anchorBone", PART_ANCHORS.get(part_id, "")))
		var anchor_idx := _find_body_bone(anchor_name)
		if anchor_idx < 0:
			push_error("Missing cloth anchor %s for %s" % [anchor_name, part_id])
			continue
		var prefix := str(part_spec.get("bonePrefix", "Ez" + label + "_"))
		var part := _build_part(part_id, sim_nodes[mesh_name], prefix, anchor_idx, part_spec)
		if not part.is_empty():
			_parts[part_id] = part

	_active = not _parts.is_empty()
	_clock = 0.0
	_lod_level = 0
	if _active:
		_compute_colliders_rest()
		_update_live_colliders(0.0)
		_update_debug_overlays()
	return _active


func _default_part_params(part_id: String) -> Dictionary:
	if part_id == "hair":
		return {
			"stiffness": 0.85,
			"lateral_stiffness": 0.52,
			"shear_stiffness": 0.42,
			"stretch_limit": 1.0,
			"compression_limit": 1.0,
			"stretch_stiffness": 0.92,
			"allowed_stretch": 0.04,
			"stretch_rigid_factor": 0.0,
			"bend_stiffness": 0.20,
			"bend_curvature": 1.0,
			"bend_flatness": 0.0,
			"bend_max_angle_deg": 95.0,
			"stitch_stiffness": 0.35,
			"allowed_stitch_distance": 0.03,
			"reference_pose_scale": 1.15,
			"reference_pose_max_cm": -1.0,
			"reference_pose_stiffness": 0.14,
			"min_normal_dist": -0.02,
			"max_normal_dist": 0.12,
			"normal_stiffness": 0.55,
			"use_min_normal_dist": false,
			"use_max_normal_dist": false,
			"damping": 0.036,
			"particle_friction": 0.30,
			"particle_radius": 0.8,
			"world_damp_loc": 0.25,
			"world_damp_rot": 0.20,
			"wind_scale": 1.05,
			"iterations": 3,
			"substeps": 2,
			"limit_angle": 75.0,
			"enable_standard": true,
			"enable_stretch": true,
			"enable_bend": true,
			"enable_stitch": true,
			"enable_reference_pose": true,
		}
	return {
		"stiffness": 0.88,
		"lateral_stiffness": 0.72,
		"shear_stiffness": 0.58,
		"stretch_limit": 1.0,
		"compression_limit": 1.0,
		"stretch_stiffness": 0.94,
		"allowed_stretch": 0.08,
		"stretch_rigid_factor": 0.0,
		"bend_stiffness": 0.18,
		"bend_curvature": 1.0,
		"bend_flatness": 0.0,
		"bend_max_angle_deg": 110.0,
		"stitch_stiffness": 0.65,
		"allowed_stitch_distance": 0.02,
		"reference_pose_scale": 1.30,
		"reference_pose_max_cm": -1.0,
		"reference_pose_stiffness": 0.10,
		"min_normal_dist": -0.02,
		"max_normal_dist": 0.18,
		"normal_stiffness": 0.65,
		"use_min_normal_dist": false,
		"use_max_normal_dist": false,
		"damping": 0.032,
		"particle_friction": 0.35,
		"particle_radius": 0.9,
		"world_damp_loc": 0.25,
		"world_damp_rot": 0.20,
		"wind_scale": 1.25,
		"iterations": 4,
		"substeps": 2,
		"limit_angle": 85.0,
		"enable_standard": true,
		"enable_stretch": true,
		"enable_bend": true,
		"enable_stitch": true,
		"enable_reference_pose": true,
	}


func _build_part(part_id: String, sim_mi: MeshInstance3D, prefix: String, anchor_bi: int, part_spec: Dictionary) -> Dictionary:
	if not ClassDB.class_exists("EzClothBoneMap"):
		push_error("EzClothBoneMap extension is required to build MMD cloth parts")
		return {}
	var bone_map: Object = ClassDB.instantiate("EzClothBoneMap")
	if bone_map == null:
		push_error("Could not instantiate EzClothBoneMap")
		return {}
	if sim_mi.mesh == null or sim_mi.mesh.get_surface_count() == 0:
		return {}

	var arr := sim_mi.mesh.surface_get_arrays(0)
	var raw_verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var raw_idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var raw_cols: PackedColorArray = arr[Mesh.ARRAY_COLOR] if arr[Mesh.ARRAY_COLOR] is PackedColorArray else PackedColorArray()
	if raw_verts.size() < 4 or raw_idx.size() < 6:
		return {}

	# Skinned glTF proxies can be stored outside armature space. Apply their
	# inverse binds to recover the same rest positions as the displayed skeleton.
	var n_verts := raw_verts.size()
	var rest_local := _proxy_rest_vertices(sim_mi, arr, raw_verts)
	var base_alpha := PackedFloat32Array()
	base_alpha.resize(n_verts)
	for i in n_verts:
		base_alpha[i] = clampf(raw_cols[i].a, 0.0, 1.0) if i < raw_cols.size() else 1.0

	# Older Blender exports stored COLOR_0 as RGB. Godot fills the missing
	# channel with 1, which would detach every ribbon as soon as range is off.
	var missing_pin_mask := not base_alpha.has(0.0) and base_alpha.count(1.0) == n_verts

	# Discover planted bones matching prefix (e.g. EzHair_00_00..EzHair_10_04)
	var chain_map := {} # chain_id (int) -> Array of { row, bi, name }
	for bi in _skeleton.get_bone_count():
		var bn := _skeleton.get_bone_name(bi)
		if not bn.begins_with(prefix):
			continue
		var segs := bn.trim_prefix(prefix).split("_")
		if segs.size() < 2 or not segs[0].is_valid_int() or not segs[1].is_valid_int():
			continue
		var ci := int(segs[0])
		var ri := int(segs[1])
		if not chain_map.has(ci):
			chain_map[ci] = []
		(chain_map[ci] as Array).append({"row": ri, "bi": bi, "name": bn})

	if chain_map.is_empty():
		return {}

	var sorted_cids := chain_map.keys()
	sorted_cids.sort()
	for cid in sorted_cids:
		var bones: Array = chain_map[cid]
		bones.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return int(a["row"]) < int(b["row"]))
	if anchor_bi < 0:
		anchor_bi = _skeleton.get_bone_parent(int(chain_map[sorted_cids[0]][0]["bi"]))
	if anchor_bi < 0:
		return {}
	var closed_loop := bool(part_spec.get("closedLoop", part_id == "skirt"))
	var shared_grid := part_spec.has("gridRows")
	var quad_mesh: Dictionary
	if shared_grid:
		quad_mesh = _rebuild_shared_grid(part_spec, rest_local, raw_cols, chain_map, sorted_cids, closed_loop)
		if quad_mesh.is_empty():
			push_warning("Invalid EZCloth skirt grid in %s" % str(sim_mi.name))
			return {}
	else:
		quad_mesh = _rebuild_ribbon_mesh(rest_local, base_alpha, raw_idx, chain_map, sorted_cids)
	var quad_rows: Dictionary = quad_mesh.get("rows", {})
	var quads: Array[Vector4i] = []
	if not quad_rows.is_empty():
		rest_local = quad_mesh["verts"]
		base_alpha = quad_mesh["alpha"]
		raw_idx = quad_mesh["indices"]
		quads = quad_mesh["quads"]
		n_verts = rest_local.size()
		closed_loop = shared_grid and closed_loop
	# Root rails measured on the render surface in model space. Apply after
	# glTF seam welding and before building spring lengths and bind offsets.
	if part_spec.has("rootRails"):
		var to_sk := _skeleton.global_transform.affine_inverse() * _model_root.global_transform
		for key in part_spec.rootRails:
			var rows: Array = quad_rows.get(int(key), [])
			var rails: Array = part_spec.rootRails[key]
			# Each pair locates a row at rest. Mobility still comes from the active preset.
			if rails.is_empty() or rails.size() % 2 != 0 or rails.size() > rows.size() * 2:
				push_error("Invalid root rails for %s chain %s" % [part_id, key])
				return {}
			for k in range(0, rails.size(), 2):
				var row: Vector2i = rows[k >> 1]
				rest_local[row.x] = to_sk * _arr_to_vec3(rails[k], Vector3.ZERO)
				rest_local[row.y] = to_sk * _arr_to_vec3(rails[k + 1], Vector3.ZERO)
	var chains: Array[Dictionary] = []
	var all_bone_count := 0

	# Older SimMeshes place each bone head on a single vertex of a shared grid.
	var find_nearest_vert := func(p: Vector3, exclude: int = -1) -> int:
		var best := -1
		var best_d2 := INF
		for vi in n_verts:
			if vi == exclude:
				continue
			var d2 := p.distance_squared_to(rest_local[vi])
			if d2 < best_d2:
				best_d2 = d2
				best = vi
		return best

	for cid_v in sorted_cids:
		var cid := int(cid_v)
		var list: Array = chain_map[cid]
		var bones_arr: Array[Dictionary] = []
		var rows: Array = quad_rows.get(cid, [])
		var has_quad_rows := not rows.is_empty()
		for k in list.size():
			var item: Dictionary = list[k]
			var bi := int(item["bi"])
			var b_head_rest := _skeleton.get_bone_global_rest(bi).origin
			if not has_quad_rows:
				var hv: int = find_nearest_vert.call(b_head_rest, -1)
				rows.append(Vector2i(hv, -1))
			bones_arr.append({
				"bi": bi,
				"name": str(item["name"]),
				"row": int(item["row"]),
				"parent_bi": _skeleton.get_bone_parent(bi),
				"head_row": rows[k],
				"tail_row": Vector2i(-1, -1),
				"side_v": -1,
				"rest_g": _skeleton.get_bone_global_rest(bi),
				"rest_local_xf": _skeleton.get_bone_rest(bi),
				"rest_frame": Basis.IDENTITY,
				"rest_rel_rot": Basis.IDENTITY,
			})
			all_bone_count += 1
		if not has_quad_rows:
			var last_row: Vector2i = rows[-1]
			var prev_pos := rest_local[last_row.x]
			var prev_dir := Vector3.DOWN
			if rows.size() >= 2:
				var previous_row: Vector2i = rows[-2]
				prev_dir = (prev_pos - rest_local[previous_row.x]).normalized()
			var guess_tip := prev_pos + prev_dir * 0.055
			var best_tip := -1
			var best_score := INF
			var used_set := {}
			for row: Vector2i in rows:
				used_set[row.x] = true
			for vi in n_verts:
				if used_set.has(vi):
					continue
				var d := rest_local[vi].distance_squared_to(guess_tip)
				if d < best_score:
					best_score = d
					best_tip = vi
			rows.append(Vector2i(best_tip, -1))
		for k in bones_arr.size():
			bones_arr[k]["tail_row"] = rows[k + 1]
		var kept_rows0: Array[int] = []
		for ri0 in rows.size():
			kept_rows0.append(ri0)
		var orig_ci0 := chains.size()
		chains.append({
			"cid": cid,
			"orig_ci": orig_ci0,
			"orig_col_span": [orig_ci0],
			"kept_rows": kept_rows0,
			"name": str(bones_arr[0]["name"]),
			"bones": bones_arr,
			"rows": rows,
		})

	# Identify vertical chain edges so we can distinguish vertical (chain) vs lateral (rung) vs shear (diag)
	var vert_chain_row := {} # vi -> Vector2i(chain_idx, row_idx)
	var vert_is_chain_edge := {}
	for ci_idx in chains.size():
		var rows: Array = chains[ci_idx]["rows"]
		for ri in rows.size():
			var row: Vector2i = rows[ri]
			for side in 2:
				var vi := row[side]
				if vi < 0:
					continue
				vert_chain_row[vi] = Vector2i(ci_idx, ri)
				if ri + 1 < rows.size():
					var next_row: Vector2i = rows[ri + 1]
					var vn := next_row[side]
					if vn >= 0:
						vert_is_chain_edge[_edge_key(vi, vn)] = true

	# Find lateral side vertex for each planted bone orthonormal frame
	var part_center := Vector3.ZERO
	for i in n_verts:
		part_center += rest_local[i]
	part_center /= float(maxi(1, n_verts))

	for ci_idx in chains.size():
		var b_list: Array = chains[ci_idx]["bones"]
		var next_ci := (ci_idx + 1) % chains.size() if closed_loop else (ci_idx + 1 if ci_idx + 1 < chains.size() else ci_idx - 1)
		for k in b_list.size():
			var bd: Dictionary = b_list[k]
			var head_row: Vector2i = bd["head_row"]
			var tail_row: Vector2i = bd["tail_row"]
			var head := _row_center(rest_local, head_row, Vector3.ZERO)
			var tail := _row_center(rest_local, tail_row, head + Vector3.DOWN * 0.05)
			var sv := head_row.y
			if sv < 0 and next_ci >= 0 and next_ci < chains.size():
				var next_rows: Array = chains[next_ci]["rows"]
				if k < next_rows.size():
					var next_row: Vector2i = next_rows[k]
					sv = next_row.x
			bd["side_v"] = sv
			var side_point := rest_local[sv] if sv >= 0 else Vector3.INF
			if shared_grid:
				side_point = _quad_side_point(rest_local, head_row, tail_row, head)
			var rf: Basis = bone_map.call("segment_frame", head, tail, side_point, part_center)
			bd["rest_frame"] = rf
			bd["rest_head_offset"] = (bd["rest_g"] as Transform3D).origin - head
			if k > 0:
				var pf: Basis = b_list[k - 1]["rest_frame"]
				bd["rest_rel_rot"] = (pf.transposed() * rf).orthonormalized()
			else:
				bd["rest_rel_rot"] = Basis.IDENTITY

	# Build unique triangle edges
	var unique_edges := {}
	for t in range(0, raw_idx.size() - 2, 3):
		var i0 := raw_idx[t]
		var i1 := raw_idx[t + 1]
		var i2 := raw_idx[t + 2]
		for p in [[i0, i1], [i1, i2], [i2, i0]]:
			var a := int(p[0])
			var b := int(p[1])
			var ek := _edge_key(a, b)
			unique_edges[ek] = true
	if shared_grid or float(part_spec.get("ribbonAntiTwist", 0.0)) > 0.0:
		# The render triangles contribute one diagonal; constrain both for shear.
		for quad in quads:
			unique_edges[_edge_key(quad.y, quad.w)] = true

	var std_vertical: Array = [] # [a, b, rest_len]
	var std_lateral: Array = []
	var std_shear: Array = []
	var stitch_links: Array = []
	var bend_links: Array = []
	var chain_bend_links: Array = []
	var span_midpoints := PackedInt32Array()
	var stretch_links: Array = [] # [root_vi, vi, rest_len]

	for ek_v in unique_edges.keys():
		var ek: Vector2i = ek_v
		var a := ek.x
		var b := ek.y
		var rl := rest_local[a].distance_to(rest_local[b])
		if rl < (0.00001 if shared_grid else 0.002):
			continue
		if vert_is_chain_edge.has(ek):
			std_vertical.append([a, b, rl])
		elif vert_chain_row.has(a) and vert_chain_row.has(b):
			var ra: Vector2i = vert_chain_row[a]
			var rb: Vector2i = vert_chain_row[b]
			if ra.y == rb.y:
				std_lateral.append([a, b, rl])
				if closed_loop and not shared_grid and absi(ra.x - rb.x) == chains.size() - 1:
					stitch_links.append([a, b, rl])
			else:
				std_shear.append([a, b, rl])
		else:
			std_shear.append([a, b, rl])

	# Also add 2-hop bend links & root-to-vertex stretch tethers along each chain
	var depth_t := PackedFloat32Array()
	depth_t.resize(n_verts)
	depth_t.fill(0.0)
	var shared_rails := {}
	for ci_idx in chains.size():
		var rows: Array = chains[ci_idx]["rows"]
		var root: Vector2i = rows[0]
		for side in 2:
			if root[side] < 0:
				continue
			if shared_grid:
				if shared_rails.has(root[side]):
					continue
				shared_rails[root[side]] = true
			var cum_len := 0.0
			for ri in rows.size():
				var row: Vector2i = rows[ri]
				var vi := row[side]
				if vi < 0:
					break
				depth_t[vi] = float(ri) / float(maxi(1, rows.size() - 1))
				if not quad_rows.is_empty() and (missing_pin_mask or ri == 0):
					base_alpha[vi] = depth_t[vi]
				if ri > 0:
					var previous_row: Vector2i = rows[ri - 1]
					cum_len += rest_local[previous_row[side]].distance_to(rest_local[vi])
					stretch_links.append([root[side], vi, cum_len])
				if ri + 2 < rows.size():
					var bend_row: Vector2i = rows[ri + 2]
					var v2 := bend_row[side]
					if v2 >= 0:
						var link := [vi, v2, rest_local[vi].distance_to(rest_local[v2])]
						bend_links.append(link)
						chain_bend_links.append(link)
						span_midpoints.append(rows[ri + 1][side])
		# Bend across two neighboring quad widths, stopping at an open edge.
		if shared_grid and (closed_loop or ci_idx + 1 < chains.size()):
			var next_rows: Array = chains[(ci_idx + 1) % chains.size()]["rows"]
			if rows[0].y != next_rows[0].x:
				continue # End of an independent fabric island.
			for ri in range(1, rows.size()):
				var row: Vector2i = rows[ri]
				var next_row: Vector2i = next_rows[ri]
				bend_links.append([row.x, next_row.y, rest_local[row.x].distance_to(rest_local[next_row.y])])
		elif closed_loop:
			var c_next2 := (ci_idx + 2) % chains.size()
			var next_rows: Array = chains[c_next2]["rows"]
			for ri in range(1, mini(rows.size(), next_rows.size())):
				var row: Vector2i = rows[ri]
				var next_row: Vector2i = next_rows[ri]
				if row.x >= 0 and next_row.x >= 0:
					bend_links.append([row.x, next_row.x, rest_local[row.x].distance_to(rest_local[next_row.x])])

	var pos := rest_local.duplicate()
	var prev := rest_local.duplicate()
	var targets := rest_local.duplicate()
	var params := _default_part_params(part_id)
	params.merge(EXTRA_PART_PARAMS)
	if part_spec.get("defaultParams") is Dictionary:
		var spec_params: Dictionary = part_spec["defaultParams"]
		for pk in spec_params.keys():
			var ck := _canonical_param_key(str(pk))
			if params.has(ck):
				params[ck] = spec_params[pk]
	var to_skeleton := _skeleton.global_transform.affine_inverse() * _model_root.global_transform
	var outward := (to_skeleton.basis * _arr_to_vec3(part_spec.get("outwardNormal"))).normalized()

	var backstop_normals := PackedVector3Array()
	if part_spec.has("normalOrigin"):
		var origin := to_skeleton * _arr_to_vec3(part_spec.normalOrigin)
		for point in rest_local:
			var radial := point - origin
			radial.y = 0.0
			backstop_normals.append(radial.normalized())
	var panel_edges: Array[Vector2i] = []
	# Triangle indices cover both rails and the actual triangulation diagonal.
	var seen := {}
	for j in range(0, raw_idx.size(), 3):
		for k in 3:
			var a := int(raw_idx[j + k])
			var b := int(raw_idx[j + (k + 1) % 3])
			var edge := Vector2i(mini(a,b), maxi(a,b))
			if not seen.has(edge):
				seen[edge] = true
				panel_edges.append(edge)
	var init_param_curves := {}
	if part_spec.get("paramCurves") is Dictionary:
		var raw_pc: Dictionary = part_spec["paramCurves"]
		for pck in raw_pc.keys():
			init_param_curves[_canonical_param_key(str(pck))] = (raw_pc[pck] as Dictionary).duplicate(true) if raw_pc[pck] is Dictionary else raw_pc[pck]
	var part := {
		"panel_edges": panel_edges,
		"active_panel_edges": panel_edges,
		"detail": bool(part_spec.get("detail", false)),
		"outward": outward,
		"backstop_normals": backstop_normals,
		"leg_guard": bool(part_spec.get("legGuard", false)),
		"id": part_id,
		"enabled": true,
		"anchor_bi": anchor_bi,
		"closed_loop": closed_loop,
		"shared_grid": shared_grid,
		"vert_count": n_verts,
		"tri_count": raw_idx.size() / 3,
		"bone_count": all_bone_count,
		"chain_count": chains.size(),
		"rest_local": rest_local,
		"indices": raw_idx,
		"ribbon_quads": quads,
		"base_alpha": base_alpha,
		"eff_alpha": base_alpha.duplicate(),
		"depth_t": depth_t,
		"max_travel_m": float(part_spec.get("maxTravelM", 0.14 if part_id == "hair" else 0.19)),
		"pos": pos,
		"prev": prev,
		"targets": targets,
		"chains": chains,
		"std_vertical": std_vertical,
		"std_lateral": std_lateral,
		"std_shear": std_shear,
		"bend_links": bend_links,
		"chain_bend_links": chain_bend_links,
		"span_midpoints": span_midpoints,
		"bend_hinges": _make_bend_hinges(raw_idx),
		"stretch_links": stretch_links,
		"stitch_links": stitch_links,
		"params": params,
		"param_curves": init_param_curves,
		"alpha_curve": (part_spec.get("alphaCurve") as Dictionary).duplicate(true) if part_spec.get("alphaCurve") is Dictionary else {},
		"disabled_roots": {},
		"part_center": part_center,
		"bone_map": bone_map,
		"bend_direction_gain": clampf(float(part_spec.get("bendDirectionGain", 0.0)), 0.0, 0.3),
		"flow_exponent": clampf(float(part_spec.get("flowExponent", 0.02 if part_id == "tail" else 0.5)), 0.01, 1.0),
		"flow_turn": clampf(float(part_spec.get("flowTurn", 0.0)), 0.0, 0.25),
		"release_speed": maxf(0.0, float(part_spec.get("releaseSpeed", 1.27 if part_id == "hair" else 0.0))),
		"edge_restore": clampf(float(part_spec.get("edgeRestore", 0.0)), 0.0, 0.85),
		"flow_rate": clampf(float(part_spec.get("flowRate", 1.0)), 0.1, 10.0),
		"flow_damping": clampf(float(part_spec.get("flowDrag", 0.0)), 0.0, 40.0),
		"bridge_thighs": bool(part_spec.get("bridgeThighs", false)),
		"ribbon_anti_twist": clampf(float(part_spec.get("ribbonAntiTwist", 0.0)), 0.0, 0.95),
		"skin_clearance": float(part_spec.get("skinClearanceM", .009 if part_id == "hair" else 0.0)),
		"back_clearance": float(part_spec.get("backClearanceM", 0.0)),
		"last_anchor_pos": _skeleton.get_bone_global_rest(anchor_bi).origin,
		"last_anchor_basis": _skeleton.get_bone_global_rest(anchor_bi).basis,
		"last_skeleton_transform": _skeleton.global_transform,
		"has_cuts": false,
		"cut_verts": PackedByteArray(),
		"intact_edge_set": {},
		"chain_cut_eff": PackedInt32Array(),
		"cut_h_bend_edges": {},
		"step_accum": 0.0,
		"fresh_pose": true,
	}
	_refresh_cut_state(part)
	_refresh_spring_settings(part)
	_refresh_part_alpha(part)
	if not part.detail and part_spec.has("centerlines"):
		_prepare_skin_support(part)
	var follow := 0.38 if part_id == "hair" else 0.32
	if not bool(bone_map.call("configure_segments", part.chains, shared_grid, part_center, follow)):
		push_error("EzClothBoneMap could not configure %s bone chains" % part_id)
		return {}
	# Snapshot LOD0 topology (honoring lodProfiles["0"]) + prepare lazy LOD 1/2 cache
	var prof0_v: Variant = (_spec.get("lodProfiles", {}) as Dictionary).get("0", {})
	var prof0: Dictionary = prof0_v if prof0_v is Dictionary else {}
	var sub0 := mini(int(params.get("substeps", 2)), int(prof0.get("substeps", int(params.get("substeps", 2)))))
	var it0 := mini(int(params.get("iterations", 3)), int(prof0.get("iterations", int(params.get("iterations", 3)))))
	var en_bend0 := bool(prof0.get("enableBend", true)) and bool(params.get("enable_bend", true))
	var edge_col0 := bool(prof0.get("edgeCollide", true))
	params["substeps"] = sub0
	params["iterations"] = it0
	params["enable_bend"] = en_bend0
	var cm0 := PackedByteArray()
	cm0.resize(n_verts)
	cm0.fill(0)
	part["contact_mask"] = cm0
	part["edge_collide"] = edge_col0
	part["lod_level"] = 0
	part["lod0_chains"] = part["chains"]
	part["lod0_rest_local"] = rest_local
	part["lod0_pos"] = pos
	part["lod0_eff_alpha"] = part["eff_alpha"]
	part["lod0_depth_t"] = depth_t
	part["native_solver"] = null
	part["native_dirty_configure"] = true
	part["native_dirty_update"] = false
	part["lod0_snapshot"] = {
		"rest_local": rest_local,
		"indices": raw_idx,
		"ribbon_quads": quads,
		"base_alpha": base_alpha,
		"eff_alpha": part["eff_alpha"],
		"depth_t": depth_t,
		"chains": chains,
		"std_vertical": std_vertical,
		"std_lateral": std_lateral,
		"std_shear": std_shear,
		"bend_links": bend_links,
		"chain_bend_links": chain_bend_links,
		"span_midpoints": span_midpoints,
		"bend_hinges": part["bend_hinges"],
		"stretch_links": stretch_links,
		"stitch_links": stitch_links,
		"panel_edges": panel_edges,
		"backstop_normals": backstop_normals,
		"substeps": sub0,
		"iterations": it0,
		"enable_bend": en_bend0,
		"edge_collide": edge_col0,
		"vert_count": n_verts,
		"tri_count": raw_idx.size() / 3,
		"chain_count": chains.size(),
	}
	part["lod_cache"] = {0: part["lod0_snapshot"]}
	return part


static func _edge_key(a: int, b: int) -> Vector2i:
	return Vector2i(mini(a, b), maxi(a, b))


static func _make_bend_hinges(indices: PackedInt32Array) -> Array[Vector4i]:
	var wings := {}
	var hinges: Array[Vector4i] = []
	for t in range(0, indices.size() - 2, 3):
		for corner in 3:
			var edge := _edge_key(indices[t + corner], indices[t + (corner + 1) % 3])
			var opposite := indices[t + (corner + 2) % 3]
			if wings.has(edge):
				var other := int(wings[edge])
				if other != opposite:
					hinges.append(Vector4i(edge.x, edge.y, other, opposite))
			else:
				wings[edge] = opposite
	return hinges


static func _row_center(verts: PackedVector3Array, row: Vector2i, fallback: Vector3) -> Vector3:
	if row.x < 0:
		return fallback
	if row.y < 0:
		return verts[row.x]
	return (verts[row.x] + verts[row.y]) * 0.5


static func _quad_side_point(verts: PackedVector3Array, head_row: Vector2i, tail_row: Vector2i, head: Vector3) -> Vector3:
	var head_width := verts[head_row.y] - verts[head_row.x]
	var tail_width := verts[tail_row.y] - verts[tail_row.x]
	return head + (head_width + tail_width) * 0.25


static func _ribbon_row_connection(previous: Vector2i, candidate: Vector2i, edges: Dictionary) -> Vector2i:
	var xx := edges.has(_edge_key(previous.x, candidate.x))
	var xy := edges.has(_edge_key(previous.x, candidate.y))
	var yx := edges.has(_edge_key(previous.y, candidate.x))
	var yy := edges.has(_edge_key(previous.y, candidate.y))
	# Both rails and a diagonal belong to the two triangles between these rows.
	if xx and yy and (xy or yx):
		return candidate
	if xy and yx and (xx or yy):
		return Vector2i(candidate.y, candidate.x)
	return Vector2i(-1, -1)


func _proxy_rest_vertices(mesh: MeshInstance3D, arrays: Array, raw: PackedVector3Array) -> PackedVector3Array:
	var mesh_to_skeleton := _skeleton.global_transform.affine_inverse() * mesh.global_transform
	var bones: PackedInt32Array = arrays[Mesh.ARRAY_BONES] if arrays[Mesh.ARRAY_BONES] is PackedInt32Array else PackedInt32Array()
	var weights: PackedFloat32Array = arrays[Mesh.ARRAY_WEIGHTS] if arrays[Mesh.ARRAY_WEIGHTS] is PackedFloat32Array else PackedFloat32Array()
	var binds := {}
	var influences := 0
	if mesh.skin != null and not bones.is_empty() and bones.size() == weights.size():
		influences = int(float(bones.size()) / float(raw.size()))
		for bind_index in mesh.skin.get_bind_count():
			var bone_index := mesh.skin.get_bind_bone(bind_index)
			if bone_index < 0:
				bone_index = _skeleton.find_bone(mesh.skin.get_bind_name(bind_index))
			if bone_index >= 0 and bone_index < _skeleton.get_bone_count():
				binds[bind_index] = _skeleton.get_bone_global_rest(bone_index) * mesh.skin.get_bind_pose(bind_index)
	var rest := PackedVector3Array()
	rest.resize(raw.size())
	for vi in raw.size():
		var weighted := Vector3.ZERO
		var total_weight := 0.0
		for influence in influences:
			var slot := vi * influences + influence
			var weight := weights[slot]
			if weight <= 0.0 or not binds.has(bones[slot]):
				continue
			var bind: Transform3D = binds[bones[slot]]
			weighted += (bind * raw[vi]) * weight
			total_weight += weight
		rest[vi] = weighted / total_weight if total_weight > 0.0 else mesh_to_skeleton * raw[vi]
	return rest


func _rebuild_shared_grid(part_spec: Dictionary, source: PackedVector3Array, source_colors: PackedColorArray, chain_map: Dictionary, chain_ids: Array, closed_loop: bool) -> Dictionary:
	var grid_rows: Variant = part_spec.get("gridRows")
	var grid_vertices: Variant = part_spec.get("gridVertices")
	if not grid_rows is Array or grid_rows.size() != chain_ids.size() or not grid_vertices is Array:
		return {}
	if closed_loop and chain_ids.size() < 3:
		return {}
	var vertex_count: int = grid_vertices.size()
	var alpha := PackedFloat32Array()
	alpha.resize(vertex_count)
	alpha.fill(-1.0)
	var rows_by_chain := {}
	var triangles := PackedInt32Array()
	var quads: Array[Vector4i] = []
	var panel_starts := PackedInt32Array(part_spec.get("panelStarts", [0]))
	if panel_starts.is_empty() or panel_starts[0] != 0 or (closed_loop and panel_starts.size() > 1):
		return {}
	var prior_column: Array[Vector2i] = []
	for ci in chain_ids.size():
		var cid: int = chain_ids[ci]
		var raw_rows: Variant = grid_rows[ci]
		var bone_count: int = chain_map[cid].size()
		if not raw_rows is Array or raw_rows.size() != bone_count + 1:
			return {}
		if not prior_column.is_empty() and raw_rows.size() != prior_column.size():
			return {}
		var rows: Array[Vector2i] = []
		for ri in raw_rows.size():
			var raw_row: Variant = raw_rows[ri]
			if not raw_row is Array or raw_row.size() != 2:
				return {}
			var row := Vector2i(int(raw_row[0]), int(raw_row[1]))
			if row.x < 0 or row.x >= vertex_count or row.y < 0 or row.y >= vertex_count or row.x == row.y:
				return {}
			if ci > 0 and ((prior_column[ri].y == row.x) == panel_starts.has(ci)):
				return {}
			var depth := float(ri) / float(bone_count)
			for vi in [row.x, row.y]:
				if alpha[vi] >= 0.0 and not is_equal_approx(alpha[vi], depth):
					return {}
				alpha[vi] = depth
			if not rows.is_empty():
				var prior := rows[-1]
				quads.append(Vector4i(prior.x, prior.y, row.y, row.x))
				triangles.append_array(PackedInt32Array([prior.x, prior.y, row.y, prior.x, row.y, row.x]))
			rows.append(row)
		rows_by_chain[cid] = rows
		prior_column = rows
	var first_column: Array[Vector2i] = rows_by_chain[chain_ids[0]]
	for ri in first_column.size():
		if (first_column[ri].x == prior_column[ri].y) != closed_loop:
			return {}

	# The authored grid supplies particle identity; glTF may duplicate the same
	# particle across several normals. Recover skinned rest coordinates and alpha.
	var verts := PackedVector3Array()
	verts.resize(vertex_count)
	var model_to_skeleton := _skeleton.global_transform.affine_inverse() * _model_root.global_transform
	for vi in vertex_count:
		var authored := _arr_to_vec3(grid_vertices[vi], Vector3.INF)
		if not authored.is_finite() or alpha[vi] < 0.0:
			return {}
		var point := model_to_skeleton * authored
		verts[vi] = point
		var nearest := -1
		var best_d2 := 0.001 * 0.001
		for si in source.size():
			var d2 := point.distance_squared_to(source[si])
			if d2 < best_d2:
				nearest = si
				best_d2 = d2
		if nearest >= 0:
			verts[vi] = source[nearest]
			if alpha[vi] > 0.0 and nearest < source_colors.size():
				alpha[vi] = clampf(source_colors[nearest].a, 0.0, 1.0)
	return {"verts": verts, "alpha": alpha, "indices": triangles, "quads": quads, "rows": rows_by_chain}


static func _walk_ribbon(candidates_by_row: Array, edges: Dictionary, path: Array[Vector2i], used: Dictionary) -> bool:
	if path.size() == candidates_by_row.size():
		return true
	for candidate: Dictionary in candidates_by_row[path.size()]:
		var edge: Vector2i = candidate["edge"]
		if used.has(edge.x) or used.has(edge.y):
			continue
		if not path.is_empty():
			edge = _ribbon_row_connection(path[-1], edge, edges)
			if edge.x < 0:
				continue
		used[edge.x] = true
		used[edge.y] = true
		path.append(edge)
		if _walk_ribbon(candidates_by_row, edges, path, used):
			return true
		path.pop_back()
		used.erase(edge.x)
		used.erase(edge.y)
	return false


func _rebuild_ribbon_mesh(source: PackedVector3Array, alphas: PackedFloat32Array, indices: PackedInt32Array, chain_map: Dictionary, chain_ids: Array) -> Dictionary:
	# glTF can split the normals of a ribbon at a quad boundary. Match positions
	# during discovery, then allocate particles independently for each chain.
	var positions := {}
	var weld := PackedInt32Array()
	weld.resize(source.size())
	for vi in source.size():
		var key := Vector3i((source[vi] * 100000.0).round())
		if not positions.has(key):
			positions[key] = vi
		weld[vi] = int(positions[key])
	var edges := {}
	var edge_centers := {}
	for t in range(0, indices.size() - 2, 3):
		for e in 3:
			var a := weld[indices[t + e]]
			var b := weld[indices[t + (e + 1) % 3]]
			if a != b:
				var edge := _edge_key(a, b)
				edges[edge] = true
				edge_centers[edge] = (source[a] + source[b]) * 0.5

	var rows_by_chain := {}
	var verts := PackedVector3Array()
	var alpha := PackedFloat32Array()
	var triangles := PackedInt32Array()
	var quads: Array[Vector4i] = []
	for cid in chain_ids:
		var bones: Array = chain_map[cid]
		var candidates_by_row := []
		for row_index in range(bones.size() + 1):
			var bone_rest := _skeleton.get_bone_global_rest(int(bones[mini(row_index, bones.size() - 1)]["bi"]))
			var is_tip := row_index == bones.size()
			var candidates: Array[Dictionary] = []
			for candidate: Vector2i in edges:
				var center: Vector3 = edge_centers[candidate]
				var score := bone_rest.origin.distance_squared_to(center)
				if not is_tip and score > 0.000001:
					continue
				if is_tip:
					var direction := (center - bone_rest.origin).normalized()
					score += (1.0 - direction.dot(bone_rest.basis.y.normalized())) * 0.01
				candidates.append({"edge": candidate, "score": score})
			if candidates.is_empty():
				return {}
			candidates.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["score"]) < float(b["score"]))
			candidates_by_row.append(candidates)

		# Distinct roots can occupy the same point. Continue along connected
		# triangles before deciding which root edge belongs to this bone chain.
		var source_rows: Array[Vector2i] = []
		if not _walk_ribbon(candidates_by_row, edges, source_rows, {}):
			return {}
		var rows: Array[Vector2i] = []
		for chosen in source_rows:
			var new_row := Vector2i(verts.size(), verts.size() + 1)
			verts.append(source[chosen.x])
			verts.append(source[chosen.y])
			alpha.append(alphas[chosen.x])
			alpha.append(alphas[chosen.y])
			if not rows.is_empty():
				var prior := rows[-1]
				quads.append(Vector4i(prior.x, prior.y, new_row.y, new_row.x))
				triangles.append_array(PackedInt32Array([prior.x, prior.y, new_row.y, prior.x, new_row.y, new_row.x]))
			rows.append(new_row)
		rows_by_chain[cid] = rows
	return {"verts": verts, "alpha": alpha, "indices": triangles, "quads": quads, "rows": rows_by_chain}


func apply_config(cfg: Dictionary) -> void:
	if cfg.is_empty():
		return
	if cfg.has("ezEnabled"):
		_enabled = bool(cfg["ezEnabled"])
	elif cfg.has("enabled"):
		_enabled = bool(cfg["enabled"])
	if cfg.has("motionMode"):
		_motion_mode = str(cfg["motionMode"])
	elif cfg.has("motion_mode"):
		_motion_mode = str(cfg["motion_mode"])
	if cfg.has("debugSimMesh"):
		_debug_sim_mesh = bool(cfg["debugSimMesh"])
	elif cfg.has("debug_sim_mesh"):
		_debug_sim_mesh = bool(cfg["debug_sim_mesh"])
	if cfg.has("debugBones"):
		_debug_bones = bool(cfg["debugBones"])
	elif cfg.has("debug_bones"):
		_debug_bones = bool(cfg["debug_bones"])
	if cfg.has("debugColliders"):
		_debug_colliders = bool(cfg["debugColliders"])
	elif cfg.has("debug_colliders"):
		_debug_colliders = bool(cfg["debug_colliders"])
	if cfg.has("debugParticles"):
		_debug_particles = bool(cfg["debugParticles"])
	elif cfg.has("debug_particles"):
		_debug_particles = bool(cfg["debug_particles"])
	if cfg.has("constraintMode"):
		_constraint_mode = clampi(int(round(float(cfg["constraintMode"]))), 0, 4)
	elif cfg.has("constraint_mode"):
		_constraint_mode = clampi(int(round(float(cfg["constraint_mode"]))), 0, 4)
	if cfg.has("clothSlomo"):
		set_cloth_slomo(float(cfg["clothSlomo"]))
	elif cfg.has("cloth_slomo"):
		set_cloth_slomo(float(cfg["cloth_slomo"]))
	if cfg.has("gravityDir"):
		_gravity_dir = clampi(int(round(float(cfg["gravityDir"]))), 0, 5)
	elif cfg.has("gravity_dir"):
		_gravity_dir = clampi(int(round(float(cfg["gravity_dir"]))), 0, 5)
	if cfg.has("gravityScale"):
		_gravity_scale = clampf(float(cfg["gravityScale"]), 0.0, 2.5)
	elif cfg.has("gravity_scale"):
		_gravity_scale = clampf(float(cfg["gravity_scale"]), 0.0, 2.5)
	if cfg.has("armRelaxDeg"):
		_arm_relax_deg = clampf(float(cfg["armRelaxDeg"]), 0.0, 80.0)
		_arm_relax_explicit = true
	if cfg.has("wind") and cfg["wind"] is Dictionary:
		var wd: Dictionary = cfg["wind"]
		if wd.has("strength"): _wind_strength = clampf(float(wd["strength"]), 0.0, 3.0)
		if wd.has("azimuth_deg"): _wind_az_deg = float(wd["azimuth_deg"])
		if wd.has("elevation_deg"): _wind_el_deg = clampf(float(wd["elevation_deg"]), -60.0, 60.0)
		if wd.has("gust"): _wind_gust = clampf(float(wd["gust"]), 0.0, 2.0)
		if wd.has("freq"): _wind_freq = clampf(float(wd["freq"]), 0.2, 16.0)
	if cfg.has("useNativeSolver"):
		_use_native_solver = bool(cfg["useNativeSolver"])
	elif cfg.has("use_native_solver"):
		_use_native_solver = bool(cfg["use_native_solver"])
	if cfg.has("globalParams") and cfg["globalParams"] is Dictionary:
		var gp: Dictionary = cfg["globalParams"]
		if gp.has("radius_scale"):
			var next_rs := clampf(float(gp["radius_scale"]), 0.75, 1.35)
			if not is_equal_approx(next_rs, _radius_scale):
				_radius_scale = next_rs
				if _active:
					_rebuild_native_colliders()
	if cfg.has("parts") and cfg["parts"] is Dictionary:
		var pd_in: Dictionary = cfg["parts"]
		for pid in _parts:
			var src_v: Variant = pd_in.get(pid)
			if not (src_v is Dictionary):
				continue
			var src: Dictionary = src_v
			var part: Dictionary = _parts[pid]
			if src.has("enabled"):
				part["enabled"] = bool(src["enabled"])
			if src.has("params") and src["params"] is Dictionary:
				var dst_p: Dictionary = part["params"]
				var src_p: Dictionary = src["params"]
				var prev_ref_en := bool(dst_p["enable_reference_pose"])
				var prev_min_n := bool(dst_p.get("use_min_normal_dist", false))
				for k in src_p.keys():
					var ck := _canonical_param_key(str(k))
					if dst_p.has(ck):
						dst_p[ck] = src_p[k]
				if bool(dst_p["enable_reference_pose"]) != prev_ref_en:
					part["prev"] = (part["pos"] as PackedVector3Array).duplicate()
				if bool(dst_p.get("use_min_normal_dist", false)) != prev_min_n:
					part["native_dirty_configure"] = true
			if src.has("graphBaseCurve"):
				var gbc: Variant = src["graphBaseCurve"]
				var next_gbc: Dictionary = (gbc as Dictionary).duplicate(true) if gbc is Dictionary else {}
				if next_gbc != part.get("graph_base_curve", {}):
					part["graph_base_curve"] = next_gbc
					part["native_dirty_configure"] = true
			if src.has("graphTravelCmCurve"):
				var gtc: Variant = src["graphTravelCmCurve"]
				var next_gtc: Dictionary = (gtc as Dictionary).duplicate(true) if gtc is Dictionary else {}
				if next_gtc != part.get("graph_travel_curve", {}):
					part["graph_travel_curve"] = next_gtc
					part["native_dirty_configure"] = true
			if src.has("graphBendCurve"):
				var gbnc: Variant = src["graphBendCurve"]
				var next_gbnc: Dictionary = (gbnc as Dictionary).duplicate(true) if gbnc is Dictionary else {}
				if next_gbnc != part.get("graph_bend_curve", {}):
					part["graph_bend_curve"] = next_gbnc
					part["native_dirty_update"] = true
			if src.has("minNormalSlackCm"):
				var next_slack: Variant = src["minNormalSlackCm"]
				var prev_slack: Variant = part.get("min_normal_slack_cm", null)
				if next_slack != prev_slack:
					part["min_normal_slack_cm"] = next_slack
					part["native_dirty_configure"] = true
			if src.has("paramCurves") and src["paramCurves"] is Dictionary:
				var next_pc := {}
				var raw_pc_in: Dictionary = src["paramCurves"]
				for pck in raw_pc_in.keys():
					var cpck := _canonical_param_key(str(pck))
					next_pc[cpck] = (raw_pc_in[pck] as Dictionary).duplicate(true) if raw_pc_in[pck] is Dictionary else raw_pc_in[pck]
				part["param_curves"] = next_pc
			if src.has("params") or src.has("paramCurves"):
				_refresh_spring_settings(part)
			if src.has("alphaCurve") and src["alphaCurve"] is Dictionary:
				part["alpha_curve"] = (src["alphaCurve"] as Dictionary).duplicate(true)
			if src.has("rootBones") and src["rootBones"] is Array:
				var dis_map := {}
				var rb_list: Array = src["rootBones"]
				if not rb_list.is_empty():
					var allow_set := {}
					for rb_n in rb_list:
						allow_set[str(rb_n)] = true
					for ch in part["chains"]:
						var cname := str(ch["name"])
						if not allow_set.has(cname):
							dis_map[cname] = true
				part["disabled_roots"] = dis_map
			_refresh_part_alpha(part)
			var samples: Variant = src.get("heatPreview", [])
			part["heat_preview"] = samples if samples is Array and samples.size() == 33 else []

	if not _enabled and _active:
		_reset_to_rest()
	if _active:
		_update_live_colliders(0.0)
	_update_debug_overlays()


func reset_sim() -> void:
	_clock = 0.0
	_chain_cut_rows.clear()
	_chain_wetness.clear()
	_chain_pull.clear()
	for pid in _parts:
		var part: Dictionary = _parts[pid]
		_refresh_cut_state(part)
		_refresh_spring_settings(part)
	if _active:
		_reset_to_rest()
		_update_live_colliders(0.0)
		_update_debug_overlays()


func _reset_to_rest() -> void:
	if _skeleton == null:
		return
	for bn in _body_bones.keys():
		var binfo: Dictionary = _body_bones[bn]
		for motion_d: Dictionary in binfo["bone_data"]:
			var bi := int(motion_d["idx"])
			_skeleton.set_bone_pose_position(bi, motion_d["rest_pos"])
			_skeleton.set_bone_pose_rotation(bi, motion_d["rest_rot"])
	_skeleton.force_update_all_bone_transforms()
	for pid in _parts.keys():
		var part: Dictionary = _parts[pid]
		var rest_l: PackedVector3Array = part["rest_local"]
		part["flow_drag"] = 0.0
		part["release_time"] = 0.0
		part["flow"] = Vector3.ZERO
		part["pos"] = rest_l.duplicate()
		part["prev"] = rest_l.duplicate()
		part["targets"] = rest_l.duplicate()
		part["lod0_pos"] = (part["lod0_rest_local"] as PackedVector3Array).duplicate()
		part["step_accum"] = 0.0
		part["fresh_pose"] = true
		for ch in part["lod0_chains"]:
			for bd in ch["bones"]:
				var bi := int(bd["bi"])
				var rxf: Transform3D = bd["rest_local_xf"]
				_skeleton.set_bone_pose_position(bi, rxf.origin)
				_skeleton.set_bone_pose_rotation(bi, rxf.basis.get_rotation_quaternion().normalized())
	_skeleton.force_update_all_bone_transforms()


func simulate_to_time(time_s: float) -> void:
	if not _active:
		return
	reset_sim()
	if not _enabled:
		return
	var steps := clampi(int(round(time_s / FIXED_DT)), 1, 180)
	for i in steps:
		_step_fixed(FIXED_DT)
	_update_debug_overlays()


func step(delta: float) -> void:
	if not _active or _skeleton == null:
		return
	if not _enabled:
		_update_debug_overlays()
		return
	var dt := clampf(delta, 0.0, 0.05)
	if dt > 0.0:
		_step_fixed(dt)
		_update_debug_overlays()


func _refresh_part_alpha(part: Dictionary) -> void:
	var curve: Dictionary = part["alpha_curve"]
	var points := _curve_points(curve)
	if points.size() < 3 and not curve.is_empty():
		points = [
			Vector2(float(curve.get("fixed_end", 0.10)), 1.0),
			Vector2(float(curve.get("mid_x", 0.34)), clampf(float(curve.get("mid_y", 0.42)), 0.0, 1.0)),
			Vector2(float(curve.get("free_start", 0.56)), clampf(float(curve.get("free_floor", 0.20)), 0.0, 1.0)),
		]
	points.sort_custom(func(a: Vector2, b: Vector2) -> bool: return a.x < b.x)

	var base_alpha: PackedFloat32Array = part["base_alpha"]
	var effective := base_alpha.duplicate()
	var depth_t: PackedFloat32Array = part["depth_t"]
	var params: Dictionary = part["params"]
	var gb_v: Variant = part.get("graph_base_curve", {})
	var gb: Dictionary = gb_v if gb_v is Dictionary else {}
	var gb_pts: Variant = gb.get("points", [])
	var use_graph_base := (gb_pts is Array) and (gb_pts as Array).size() >= 3
	if use_graph_base:
		var ref_mask := PackedFloat32Array()
		ref_mask.resize(effective.size())
		for vi in effective.size():
			var k := clampf(_eval_smoothstep_curve(depth_t[vi], gb), 0.0, 1.0)
			if k >= 1.0:
				effective[vi] = 0.0
				ref_mask[vi] = 0.0
			elif k <= 0.01:
				effective[vi] = 1.0
				ref_mask[vi] = 0.0
			else:
				effective[vi] = 1.0
				ref_mask[vi] = k
		part["graph_ref_mask"] = ref_mask
	else:
		part.erase("graph_ref_mask")
		if int(params.get("pin_mode", 0)) == 1:
			var rest: PackedVector3Array = part["rest_local"]
			var hi := -INF
			var lo := INF
			for point in rest:
				hi = maxf(hi, point.y)
				lo = minf(lo, point.y)
			var pin_y := lerpf(hi, lo, clampf(float(params.get("top_pin_band", 0.10)), 0.0, 0.5))
			for vi in effective.size():
				effective[vi] = 0.0 if depth_t[vi] == 0.0 or rest[vi].y >= pin_y else 1.0
		else:
			var cutoff := clampf(float(params.get("fixed_vertex_alpha", 10.0)), 0.0, 255.0) / 255.0
			for vi in effective.size():
				if effective[vi] <= cutoff:
					effective[vi] = 0.0
		if points.size() >= 3:
			var slopes := _curve_slopes(points)
			for vi in effective.size():
				effective[vi] *= 1.0 - _eval_alpha_curve(depth_t[vi], points, slopes)
	var disabled_roots: Dictionary = part["disabled_roots"]
	for chain: Dictionary in part["chains"]:
		if disabled_roots.has(chain["name"]):
			for row: Vector2i in chain["rows"]:
				if row.x >= 0:
					effective[row.x] = 0.0
					if use_graph_base:
						(part["graph_ref_mask"] as PackedFloat32Array)[row.x] = 0.0
				if row.y >= 0:
					effective[row.y] = 0.0
					if use_graph_base:
						(part["graph_ref_mask"] as PackedFloat32Array)[row.y] = 0.0
	var previous_alpha: PackedFloat32Array = part["eff_alpha"]
	var positions: PackedVector3Array = part["pos"]
	var previous_positions: PackedVector3Array = part["prev"]
	var targets: PackedVector3Array = part["targets"]
	for vi in effective.size():
		if not is_equal_approx(previous_alpha[vi], effective[vi]):
			if effective[vi] <= PIN_EPSILON or previous_alpha[vi] <= PIN_EPSILON:
				positions[vi] = targets[vi]
			previous_positions[vi] = positions[vi]
	part["pos"] = positions
	part["prev"] = previous_positions
	part["eff_alpha"] = effective
	part["native_dirty_configure"] = true
	if int(part.get("lod_level", 0)) == 0:
		part["lod0_eff_alpha"] = effective


static func _curve_points(curve: Dictionary) -> Array[Vector2]:
	var points: Array[Vector2] = []
	var raw_points: Variant = curve.get("points")
	if raw_points is Array:
		for raw: Variant in raw_points:
			if raw is Dictionary and points.size() < 5:
				points.append(Vector2(clampf(float(raw.get("x", 0.0)), 0.0, 1.0), clampf(float(raw.get("y", 0.0)), 0.0, 1.0)))
	points.sort_custom(func(a: Vector2, b: Vector2) -> bool: return a.x < b.x)
	return points


static func _curve_slopes(points: Array[Vector2]) -> PackedFloat32Array:
	var secants := PackedFloat32Array()
	for i in range(points.size() - 1):
		var diff := points[i + 1] - points[i]
		secants.append(diff.y / maxf(1e-6, diff.x))
	var slopes := PackedFloat32Array([secants[0]])
	for i in range(1, secants.size()):
		var a := secants[i - 1]
		var b := secants[i]
		slopes.append(2.0 / (1.0 / a + 1.0 / b) if a * b > 0.0 else 0.0)
	slopes.append(secants[-1])
	return slopes


static func _spring_value(key: String, params: Dictionary, samples: Dictionary, a: int, b := -1) -> float:
	var value := float(params[key])
	if key == "reference_pose_max_cm" and value < 0.0:
		return -1.0
	if samples.has(key):
		var scale: PackedFloat32Array = samples[key]
		value *= (scale[a] + scale[b]) * 0.5 if b >= 0 else scale[a]
	var bounds: Vector2 = SPRING_PARAM_RANGES[key]
	return clampf(value, bounds.x, bounds.y)


func _refresh_spring_settings(part: Dictionary) -> void:
	var depths: PackedFloat32Array = part["depth_t"]
	var raw_curves: Dictionary = part["param_curves"]
	var curves := {}
	for rk in raw_curves:
		var ck := _canonical_param_key(str(rk))
		curves[ck] = raw_curves[rk]
	var samples := {}
	for key in curves:
		if not SPRING_PARAM_RANGES.has(key) or not curves[key] is Dictionary:
			continue
		var curve: Dictionary = curves[key]
		var points := _curve_points(curve)
		if points.size() < 3:
			continue
		var lower := float(curve.get("y_min", 0.0))
		var upper := float(curve.get("y_max", 1.0))
		if not is_finite(lower) or not is_finite(upper) or upper <= lower:
			continue
		var slopes := _curve_slopes(points)
		var values := PackedFloat32Array()
		for depth in depths:
			values.append(lerpf(lower, upper, _eval_alpha_curve(depth, points, slopes)))
		samples[key] = values
	part["applied_param_curve_keys"] = samples.keys()
	part["native_dirty_update"] = true

	var has_cuts := bool(part.get("has_cuts", false))
	var cut_verts: PackedByteArray = part.get("cut_verts", PackedByteArray())
	var intact_edges: Dictionary = part.get("intact_edge_set", {})
	var cut_h_bend: Dictionary = part.get("cut_h_bend_edges", {})
	var span_mids: PackedInt32Array = part.get("span_midpoints", PackedInt32Array())
	var cut_chain_bend_keys := {}
	if has_cuts:
		var cb_links: Array = part["chain_bend_links"]
		for ci_b in cb_links.size():
			var lk_b: Array = cb_links[ci_b]
			var ba := int(lk_b[0])
			var bb := int(lk_b[1])
			var mid_b := int(span_mids[ci_b]) if ci_b < span_mids.size() else -1
			if cut_verts[ba] != 0 or cut_verts[bb] != 0 or (mid_b >= 0 and (cut_verts[mid_b] != 0 or not intact_edges.has(_edge_key(ba, mid_b)) or not intact_edges.has(_edge_key(mid_b, bb)))):
				cut_chain_bend_keys[_edge_key(ba, bb)] = true

	var params: Dictionary = part["params"]
	var settings := {}
	for family in [["std_vertical", "stiffness", 0.85], ["std_lateral", "lateral_stiffness", 0.65], ["std_shear", "shear_stiffness", 0.55]]:
		var weights := PackedVector3Array()
		var active := PackedInt32Array()
		var links_f: Array = part[family[0]]
		for link: Array in links_f:
			var a := int(link[0])
			var b := int(link[1])
			var stiffness := _spring_value(family[1], params, samples, a, b) * float(family[2])
			var stretch := _spring_value("stretch_limit", params, samples, a, b)
			var compression := _spring_value("compression_limit", params, samples, a, b)
			weights.append(Vector3(stiffness, stretch, minf(stretch, compression)))
		settings[family[0]] = weights
		for i in weights.size():
			if weights[i].x <= 0.002:
				continue
			if has_cuts:
				var la := int(links_f[i][0])
				var lb := int(links_f[i][1])
				if cut_verts[la] != 0 or cut_verts[lb] != 0 or not intact_edges.has(_edge_key(la, lb)):
					continue
			active.append(i)
		settings[family[0] + "_active"] = active
	for family in ["bend_links", "chain_bend_links"]:
		var bend := PackedVector3Array()
		var active := PackedInt32Array()
		var links_b: Array = part[family]
		for link: Array in links_b:
			var a := int(link[0])
			var b := int(link[1])
			var stiffness := _spring_value("bend_stiffness", params, samples, a, b) * 0.55
			var curvature := _spring_value("bend_curvature", params, samples, a, b)
			var flatness := _spring_value("bend_flatness", params, samples, a, b)
			var extent := lerpf(curvature, 1.15, flatness)
			bend.append(Vector3(stiffness, extent, minf(extent, 1.0)))
		settings[family] = bend
		for i in bend.size():
			if bend[i].x <= 0.002:
				continue
			if has_cuts:
				var ba := int(links_b[i][0])
				var bb := int(links_b[i][1])
				var bek := _edge_key(ba, bb)
				if cut_verts[ba] != 0 or cut_verts[bb] != 0 or cut_h_bend.has(bek) or cut_chain_bend_keys.has(bek):
					continue
				if family == "chain_bend_links" and i < span_mids.size():
					var mid_v := int(span_mids[i])
					if cut_verts[mid_v] != 0 or not intact_edges.has(_edge_key(ba, mid_v)) or not intact_edges.has(_edge_key(mid_v, bb)):
						continue
			active.append(i)
		settings[family + "_active"] = active
	var hinges := PackedVector2Array()
	var hinges_active := PackedInt32Array()
	for edge: Vector4i in part["bend_hinges"]:
		var stiffness := _spring_value("bend_stiffness", params, samples, edge.x, edge.y)
		var max_angle := _spring_value("bend_max_angle_deg", params, samples, edge.x, edge.y)
		hinges.append(Vector2(stiffness, deg_to_rad(max_angle)))
		if stiffness > 0.005 and max_angle < 179.999:
			if has_cuts:
				if cut_verts[edge.x] != 0 or cut_verts[edge.y] != 0 or cut_verts[edge.z] != 0 or cut_verts[edge.w] != 0:
					continue
				if not intact_edges.has(_edge_key(edge.x, edge.y)) or not intact_edges.has(_edge_key(edge.x, edge.z)) or not intact_edges.has(_edge_key(edge.y, edge.z)) or not intact_edges.has(_edge_key(edge.x, edge.w)) or not intact_edges.has(_edge_key(edge.y, edge.w)):
					continue
			hinges_active.append(hinges.size() - 1)
	settings["bend_hinges"] = hinges
	settings["bend_hinges_active"] = hinges_active
	var stretch := PackedVector2Array()
	var stretch_active := PackedInt32Array()
	var str_links: Array = part["stretch_links"]
	for link: Array in str_links:
		var vi := int(link[1])
		var stiffness := _spring_value("stretch_stiffness", params, samples, vi)
		var rigid := _spring_value("stretch_rigid_factor", params, samples, vi)
		var allowed := _spring_value("allowed_stretch", params, samples, vi)
		stretch.append(Vector2(lerpf(stiffness, 1.0, rigid) * 0.7 if stiffness > 0.002 else 0.0, 1.0 + allowed))
		if stiffness > 0.002:
			if has_cuts and cut_verts[vi] != 0:
				continue
			stretch_active.append(stretch.size() - 1)
	settings["stretch_links"] = stretch
	settings["stretch_links_active"] = stretch_active
	var stitch := PackedVector2Array()
	var stitch_active := PackedInt32Array()
	for link: Array in part["stitch_links"]:
		var a := int(link[0])
		var b := int(link[1])
		var stiffness := _spring_value("stitch_stiffness", params, samples, a, b) * 0.75
		var allowed := _spring_value("allowed_stitch_distance", params, samples, a, b)
		stitch.append(Vector2(stiffness, allowed))
		if stiffness > 0.002:
			if has_cuts and (cut_verts[a] != 0 or cut_verts[b] != 0 or not intact_edges.has(_edge_key(a, b))):
				continue
			stitch_active.append(stitch.size() - 1)
	settings["stitch_links"] = stitch
	settings["stitch_links_active"] = stitch_active
	var ref_pose := PackedVector3Array()
	var normal := PackedVector3Array()
	var ref_pose_active := PackedInt32Array()
	for vi in depths.size():
		ref_pose.append(Vector3(_spring_value("reference_pose_scale", params, samples, vi),
			_spring_value("reference_pose_max_cm", params, samples, vi), _spring_value("reference_pose_stiffness", params, samples, vi)))
		if ref_pose[vi].z > 0.0 and not (has_cuts and cut_verts[vi] != 0):
			ref_pose_active.append(vi)
		normal.append(Vector3(_spring_value("min_normal_dist", params, samples, vi),
			_spring_value("max_normal_dist", params, samples, vi), _spring_value("normal_stiffness", params, samples, vi)))
	settings["reference_pose"] = ref_pose
	settings["reference_pose_active"] = ref_pose_active
	settings["normal"] = normal
	part["spring_settings"] = settings


static func _eval_alpha_curve(t: float, points: Array[Vector2], slopes: PackedFloat32Array) -> float:
	if t <= points[0].x:
		return points[0].y
	for i in range(points.size() - 1):
		if t > points[i + 1].x:
			continue
		var width := maxf(1e-6, points[i + 1].x - points[i].x)
		var u := (t - points[i].x) / width
		var s := u * u * (3.0 - 2.0 * u)
		var y := lerpf(points[i].y, points[i + 1].y, s)
		y += width * u * (1.0 - u) * ((1.0 - u) * slopes[i] - u * slopes[i + 1])
		return clampf(y, 0.0, 1.0)
	return points[-1].y


func _apply_body_motion(t: float) -> void:
	# Reset core bones relative to rest poses first
	for bn in _body_bones.keys():
		var bi_d: Dictionary = _body_bones[bn]
		for motion_d: Dictionary in bi_d["bone_data"]:
			var motion_bi := int(motion_d["idx"])
			_skeleton.set_bone_pose_position(motion_bi, motion_d["rest_pos"])
			_skeleton.set_bone_pose_rotation(motion_bi, motion_d["rest_rot"])

	var rot_add := func(bn: String, axis_sk: Vector3, ang_deg: float) -> void:
		if not _body_bones.has(bn) or absf(ang_deg) < 0.001:
			return
		var bd: Dictionary = _body_bones[bn]
		for motion_d: Dictionary in bd["bone_data"]:
			var bi := int(motion_d["idx"])
			var rgb: Basis = motion_d["rest_g_basis"]
			# Transform desired skeleton-space axis into bone-local space so motion is roll-independent!
			var local_ax := (rgb.transposed() * axis_sk).normalized()
			var base_q: Quaternion = _skeleton.get_bone_pose_rotation(bi)
			var dq := Quaternion(local_ax, deg_to_rad(ang_deg))
			_skeleton.set_bone_pose_rotation(bi, (base_q * dq).normalized())

	var pos_add := func(bn: String, offset_sk: Vector3) -> void:
		if not _body_bones.has(bn):
			return
		var bd: Dictionary = _body_bones[bn]
		var bi := int(bd["idx"])
		var pb: Basis = bd["parent_rest_basis"]
		_skeleton.set_bone_pose_position(bi, (bd["rest_pos"] as Vector3) + pb.transposed() * offset_sk)

	match _motion_mode:
		"static":
			if _arm_relax_deg > 0.1:
				rot_add.call("L_UpperArm", Vector3.FORWARD, _arm_relax_deg)
				rot_add.call("R_UpperArm", Vector3.FORWARD, -_arm_relax_deg)
		"idle_alive":
			var u := fposmod(t, 14.0)
			var wave_env := smoothstep(4.4, 5.3, u) * (1.0 - smoothstep(8.1, 9.2, u))
			var surp_env := smoothstep(8.9, 9.4, u) * (1.0 - smoothstep(10.5, 11.2, u))
			var shy_env := smoothstep(11.1, 11.7, u) * (1.0 - smoothstep(12.7, 13.4, u))
			var breath := sin(t * 1.95)
			var sway := sin(t * 0.72)

			pos_add.call("Hips", Vector3(sway * 0.016, -absf(sway) * 0.004 + breath * 0.004, 0.0))
			rot_add.call("Hips", Vector3.FORWARD, -sway * 2.6)
			rot_add.call("Hips", Vector3.UP, sway * 3.2)
			rot_add.call("Spine", Vector3.FORWARD, sway * 2.0)
			rot_add.call("Spine", Vector3.UP, -sway * 1.8)
			rot_add.call("Chest", Vector3.RIGHT, -breath * 1.8 - surp_env * 2.5 + shy_env * 2.2)
			rot_add.call("Chest", Vector3.UP, sin(t * 0.52) * 3.0 + wave_env * 4.5)
			rot_add.call("UpperChest", Vector3.RIGHT, -breath * 1.4)
			rot_add.call("L_Shoulder", Vector3.FORWARD, -breath * 1.5 - 3.0)
			rot_add.call("R_Shoulder", Vector3.FORWARD, breath * 1.5 + 3.0 + wave_env * 3.5)
			rot_add.call("L_UpperLeg", Vector3.FORWARD, sway * 2.2)
			rot_add.call("R_UpperLeg", Vector3.FORWARD, sway * 2.2)

			rot_add.call("Neck", Vector3.FORWARD, sin(t * 0.62) * 2.2 + wave_env * 3.5 - shy_env * 2.5)
			rot_add.call("Head", Vector3.UP, sin(t * 0.45 + 0.4) * 7.0 - wave_env * 4.0 + surp_env * 4.5 - shy_env * 5.0)
			rot_add.call("Head", Vector3.FORWARD, sin(t * 0.62) * 3.5 + wave_env * 5.5 - shy_env * 4.0)
			rot_add.call("Head", Vector3.RIGHT, breath * 1.2 - surp_env * 4.5 + shy_env * 5.5)

			var base_relax := _arm_relax_deg if _arm_relax_explicit else (_arm_relax_deg if _arm_relax_deg > 0.1 else 62.0)
			var l_drop := base_relax - 4.0 * wave_env + breath * 1.6
			rot_add.call("L_UpperArm", Vector3.FORWARD, l_drop)
			rot_add.call("L_UpperArm", Vector3.UP, -6.0 - wave_env * 6.0)
			rot_add.call("L_UpperArm", Vector3.RIGHT, 6.0 + wave_env * 4.0)
			rot_add.call("L_LowerArm", Vector3.UP, -14.0 - wave_env * 10.0 - breath * 2.0)
			rot_add.call("L_Hand", Vector3.FORWARD, -4.0 - wave_env * 4.0)

			var wave_osc := sin((t - 4.8) * 6.2) * wave_env
			var r_lift := 34.0 if base_relax >= 1.0 else 28.0
			var r_fwd := 54.0 if base_relax >= 1.0 else 42.0
			var r_drop := -base_relax + r_lift * wave_env - breath * 1.6 + wave_osc * 5.0
			rot_add.call("R_UpperArm", Vector3.FORWARD, r_drop)
			rot_add.call("R_UpperArm", Vector3.UP, 8.0 + wave_env * 16.0)
			rot_add.call("R_UpperArm", Vector3.RIGHT, -6.0 - wave_env * r_fwd)
			rot_add.call("R_LowerArm", Vector3.UP, 18.0 + wave_env * 82.0 + wave_osc * 9.0)
			rot_add.call("R_Hand", Vector3.UP, wave_osc * 12.0)
			rot_add.call("R_Hand", Vector3.FORWARD, 6.0 - wave_env * 10.0)

			rot_add.call("L_Thumb1", Vector3.UP, -12.0)
			rot_add.call("L_Thumb1", Vector3.FORWARD, 10.0)
			rot_add.call("L_Index1", Vector3.FORWARD, 12.0)
			rot_add.call("L_Index2", Vector3.FORWARD, 14.0)
			rot_add.call("L_Middle1", Vector3.FORWARD, 15.0)
			rot_add.call("L_Middle2", Vector3.FORWARD, 17.0)
			rot_add.call("L_Ring1", Vector3.FORWARD, 18.0)
			rot_add.call("L_Ring2", Vector3.FORWARD, 20.0)
			rot_add.call("L_Little1", Vector3.FORWARD, 21.0)
			rot_add.call("L_Little2", Vector3.FORWARD, 22.0)

			var r_curl := 1.0 - wave_env * 0.65
			rot_add.call("R_Thumb1", Vector3.UP, 12.0 * r_curl)
			rot_add.call("R_Thumb1", Vector3.FORWARD, -10.0 * r_curl)
			rot_add.call("R_Index1", Vector3.FORWARD, -12.0 * r_curl)
			rot_add.call("R_Index2", Vector3.FORWARD, -14.0 * r_curl)
			rot_add.call("R_Middle1", Vector3.FORWARD, -15.0 * r_curl)
			rot_add.call("R_Middle2", Vector3.FORWARD, -17.0 * r_curl)
			rot_add.call("R_Ring1", Vector3.FORWARD, -18.0 * r_curl)
			rot_add.call("R_Ring2", Vector3.FORWARD, -20.0 * r_curl)
			rot_add.call("R_Little1", Vector3.FORWARD, -21.0 * r_curl)
			rot_add.call("R_Little2", Vector3.FORWARD, -22.0 * r_curl)
		"idle_breeze":
			var b1 := sin(t * 1.45)
			var b2 := sin(t * 0.90)
			pos_add.call("Hips", Vector3(b2 * 0.014, b1 * 0.008, 0.0))
			rot_add.call("Hips", Vector3.FORWARD, b2 * 2.5)
			rot_add.call("Spine", Vector3.UP, b2 * 3.8)
			rot_add.call("Chest", Vector3.RIGHT, b1 * 2.2)
			rot_add.call("Head", Vector3.UP, sin(t * 1.05 + 0.5) * 6.5)
			rot_add.call("Head", Vector3.FORWARD, sin(t * 0.72) * 2.8)
			if _arm_relax_deg > 0.1:
				rot_add.call("L_UpperArm", Vector3.FORWARD, _arm_relax_deg + b1 * 1.8)
				rot_add.call("R_UpperArm", Vector3.FORWARD, -_arm_relax_deg - b1 * 1.8)
				rot_add.call("L_LowerArm", Vector3.FORWARD, 6.0)
				rot_add.call("R_LowerArm", Vector3.FORWARD, -6.0)
		"turn_sway":
			var sw := sin(t * 2.35)
			var sw2 := sin(t * 4.70)
			pos_add.call("Hips", Vector3(sw * 0.055, absf(sw2) * 0.014, 0.0))
			rot_add.call("Hips", Vector3.UP, sw * 28.0)
			rot_add.call("Hips", Vector3.FORWARD, sw * 5.0)
			rot_add.call("Spine", Vector3.UP, sw * 14.0)
			rot_add.call("Head", Vector3.UP, -sw * 18.0)
			rot_add.call("L_UpperLeg", Vector3.RIGHT, sw * 10.0)
			rot_add.call("R_UpperLeg", Vector3.RIGHT, -sw * 10.0)
			if _arm_relax_deg > 0.1:
				rot_add.call("L_UpperArm", Vector3.FORWARD, _arm_relax_deg - sw * 6.0)
				rot_add.call("R_UpperArm", Vector3.FORWARD, -_arm_relax_deg - sw * 6.0)
		"walk_cycle":
			var w := t * 4.8
			var ph := sin(w)
			var bo := absf(sin(w))
			pos_add.call("Hips", Vector3(sin(w) * 0.018, bo * 0.024 - 0.008, 0.0))
			rot_add.call("Hips", Vector3.UP, ph * 9.0)
			rot_add.call("Hips", Vector3.FORWARD, ph * 4.5)
			rot_add.call("Spine", Vector3.UP, -ph * 10.0)
			rot_add.call("Head", Vector3.UP, ph * 4.0)
			rot_add.call("L_UpperLeg", Vector3.RIGHT, ph * 34.0)
			rot_add.call("L_LowerLeg", Vector3.RIGHT, -maxf(0.0, -cos(w)) * 42.0)
			rot_add.call("R_UpperLeg", Vector3.RIGHT, -ph * 34.0)
			rot_add.call("R_LowerLeg", Vector3.RIGHT, -maxf(0.0, cos(w)) * 42.0)
			if _arm_relax_deg > 0.1:
				rot_add.call("L_UpperArm", Vector3.FORWARD, _arm_relax_deg)
				rot_add.call("R_UpperArm", Vector3.FORWARD, -_arm_relax_deg)
			rot_add.call("L_UpperArm", Vector3.RIGHT, -ph * 18.0)
			rot_add.call("R_UpperArm", Vector3.RIGHT, ph * 18.0)
		"jump_bounce":
			var j := absf(sin(t * 3.1))
			pos_add.call("Hips", Vector3(0.0, j * 0.14, 0.0))
			rot_add.call("Spine", Vector3.RIGHT, (1.0 - j) * 7.0)
			rot_add.call("Head", Vector3.RIGHT, -(1.0 - j) * 5.0)
			rot_add.call("L_UpperLeg", Vector3.RIGHT, j * 22.0)
			rot_add.call("L_LowerLeg", Vector3.RIGHT, -j * 36.0)
			rot_add.call("R_UpperLeg", Vector3.RIGHT, j * 22.0)
			rot_add.call("R_LowerLeg", Vector3.RIGHT, -j * 36.0)
			if _arm_relax_deg > 0.1:
				rot_add.call("L_UpperArm", Vector3.FORWARD, _arm_relax_deg - j * 26.0)
				rot_add.call("R_UpperArm", Vector3.FORWARD, -_arm_relax_deg + j * 26.0)
			else:
				rot_add.call("L_UpperArm", Vector3.FORWARD, -j * 22.0)
				rot_add.call("R_UpperArm", Vector3.FORWARD, j * 22.0)

	_skeleton.force_update_all_bone_transforms()


func _bone_world_pos(bname: String, offset := Vector3.ZERO) -> Vector3:
	var bi := _skeleton.find_bone(bname)
	if bi < 0:
		return Vector3.ZERO
	return _skeleton.get_bone_global_pose(bi) * offset


func _arr_to_vec3(v: Variant, fallback := Vector3.ZERO) -> Vector3:
	if v is Array and (v as Array).size() >= 3:
		return Vector3(float(v[0]), float(v[1]), float(v[2]))
	return fallback


func _compute_colliders_rest() -> void:
	# Authored collider coordinates share the model frame with gridVertices.
	# Bone poses and solver particles live in Skeleton3D-local coordinates.
	var to_sk := _skeleton.global_transform.affine_inverse() * _model_root.global_transform
	var unit := to_sk.basis.x.length()
	var rotation := to_sk.basis.orthonormalized()
	_collider_defs.clear()
	_collider_counts = {"total": 0, "boxes": 0, "spheres": 0, "tapered": 0}
	var gp_v: Variant = _spec.get("groundPlane")
	if gp_v is Dictionary:
		var gp: Dictionary = gp_v
		_ground_enabled = bool(gp.get("enabled", true))
		_ground_y = float(gp.get("y", 0.0))
	else:
		_ground_enabled = true
		_ground_y = 0.0

	_ground_y = (to_sk * Vector3(0, _ground_y, 0)).y
	var cols_v: Variant = _spec.get("colliders")
	if not (cols_v is Array) or (cols_v as Array).is_empty():
		return
	var head_center_rest := Vector3.ZERO
	var has_head_sph := false
	for raw_v in (cols_v as Array):
		if not (raw_v is Dictionary):
			continue
		var raw: Dictionary = raw_v
		var ctype := str(raw.get("type", "sphere"))
		var cid := str(raw.get("id", ctype))
		var def := {
			"id": cid,
			"part": str(raw.get("part", "all")),
			"type": ctype,
		}
		if ctype == "sphere":
			var bn := str(raw.get("bone", "Head"))
			if not _body_bones.has(bn):
				continue
			var bd: Dictionary = _body_bones[bn]
			var ctr := to_sk * _arr_to_vec3(raw.center_rest, Vector3.ZERO) if raw.has("center_rest") else (bd["rest_g"] as Transform3D).origin
			var use_clamp := bool(raw.get("use_head_rest_clamp", false))
			def["bone_idx"] = int(bd["idx"])
			def["bone_rest_inv"] = bd["rest_g_inv"]
			def["center_rest"] = ctr
			def["radius"] = float(raw.get("radius", 0.06)) * unit
			def["use_head_rest_clamp"] = use_clamp
			_collider_defs.append(def)
			_collider_counts["spheres"] = int(_collider_counts["spheres"]) + 1
			if use_clamp:
				head_center_rest = ctr
				has_head_sph = true
		elif ctype == "box":
			var bn := str(raw.get("bone", "Chest"))
			if not _body_bones.has(bn):
				continue
			var bd: Dictionary = _body_bones[bn]
			var ctr := to_sk * _arr_to_vec3(raw.center_rest, Vector3.ZERO) if raw.has("center_rest") else (bd["rest_g"] as Transform3D).origin
			var half := _arr_to_vec3(raw.get("half_extents"), Vector3(0.09, 0.08, 0.06))
			var pitch_deg := float(raw.get("pitch_deg", 0.0))
			def["bone_idx"] = int(bd["idx"])
			def["bone_rest_inv"] = bd["rest_g_inv"]
			def["rest_xf"] = Transform3D(rotation * Basis(Vector3.RIGHT, deg_to_rad(pitch_deg)), ctr)
			def["half_extents"] = half * unit
			def["hair_z_bias"] = int(raw.get("hair_z_bias", 0))
			_collider_defs.append(def)
			_collider_counts["boxes"] = int(_collider_counts["boxes"]) + 1
		elif ctype == "tapered_capsule" or ctype == "capsule":
			var bna := str(raw.get("bone_a", "Hips"))
			var bnb := str(raw.get("bone_b", bna))
			if not _body_bones.has(bna) or not _body_bones.has(bnb):
				continue
			var bda: Dictionary = _body_bones[bna]
			var bdb: Dictionary = _body_bones[bnb]
			def["type"] = "tapered_capsule"
			def["bone_a_idx"] = int(bda["idx"])
			def["bone_b_idx"] = int(bdb["idx"])
			def["bone_a_rest_inv"] = bda["rest_g_inv"]
			def["bone_b_rest_inv"] = bdb["rest_g_inv"]
			def["p0_rest"] = to_sk * _arr_to_vec3(raw.p0_rest, Vector3.ZERO) if raw.has("p0_rest") else (bda["rest_g"] as Transform3D).origin
			def["p1_rest"] = to_sk * _arr_to_vec3(raw.p1_rest, Vector3.ZERO) if raw.has("p1_rest") else (bdb["rest_g"] as Transform3D).origin
			def["radius_a"] = float(raw.get("radius_a", 0.05)) * unit
			def["radius_b"] = float(raw.get("radius_b", 0.04)) * unit
			_collider_defs.append(def)
			_collider_counts["tapered"] = int(_collider_counts["tapered"]) + 1
	_collider_counts["total"] = _collider_defs.size()

	# Eve-style per-vertex rest radius clamp on head cranium sphere so bangs/scalp never pop outward
	for pid in _parts.keys():
		var part: Dictionary = _parts[pid]
		var rest0: PackedVector3Array = part["lod0_rest_local"]
		var hr := PackedFloat32Array()
		hr.resize(rest0.size())
		if has_head_sph and pid == "hair":
			for i in rest0.size():
				hr[i] = maxf(0.0, rest0[i].distance_to(head_center_rest) - 0.002)
		else:
			hr.fill(99.0)
		var lod0_snap: Dictionary = part["lod0_snapshot"]
		lod0_snap["head_r_rest"] = hr
		part["lod_cache"] = {0: lod0_snap}
		if int(part.get("lod_level", 0)) == 0:
			part["head_r_rest"] = hr
		else:
			var cur_snap := _get_or_build_lod_snapshot(part, int(part.get("lod_level", 0)))
			part["head_r_rest"] = cur_snap.get("head_r_rest", PackedFloat32Array())
	_rebuild_native_colliders()


func _update_live_colliders(p_rad: float) -> void:
	_live_colliders.clear()
	if _skeleton == null:
		return
	var rs := _radius_scale
	for def in _collider_defs:
		var ct := str(def["type"])
		if ct == "sphere":
			var bi := int(def["bone_idx"])
			var gxf := _skeleton.get_bone_global_pose(bi)
			var ctr := gxf * ((def["bone_rest_inv"] as Transform3D) * (def["center_rest"] as Vector3))
			_live_colliders.append({
				"id": str(def["id"]),
				"part": str(def["part"]),
				"type": "sphere",
				"p0": ctr,
				"r0": float(def["radius"]) * rs + p_rad,
				"r_draw": float(def["radius"]) * rs,
				"use_head_rest_clamp": bool(def.get("use_head_rest_clamp", false)),
			})
		elif ct == "box":
			var bi := int(def["bone_idx"])
			var gxf := _skeleton.get_bone_global_pose(bi)
			var xf_live := (gxf * (def["bone_rest_inv"] as Transform3D)) * (def["rest_xf"] as Transform3D)
			var h_draw := (def["half_extents"] as Vector3) * rs
			var h_eff := h_draw + Vector3(p_rad, p_rad, p_rad)
			_live_colliders.append({
				"id": str(def["id"]),
				"part": str(def["part"]),
				"type": "box",
				"xf": xf_live,
				"inv_xf": xf_live.affine_inverse(),
				"half": h_eff,
				"half_draw": h_draw,
				"hair_z_bias": int(def.get("hair_z_bias", 0)),
			})
		else:
			var bia := int(def["bone_a_idx"])
			var bib := int(def["bone_b_idx"])
			var gxfa := _skeleton.get_bone_global_pose(bia)
			var gxfb := _skeleton.get_bone_global_pose(bib)
			var p0 := gxfa * ((def["bone_a_rest_inv"] as Transform3D) * (def["p0_rest"] as Vector3))
			var p1 := gxfb * ((def["bone_b_rest_inv"] as Transform3D) * (def["p1_rest"] as Vector3))
			_live_colliders.append({
				"id": str(def["id"]),
				"part": str(def["part"]),
				"type": "tapered_capsule",
				"p0": p0,
				"p1": p1,
				"r0": float(def["radius_a"]) * rs + p_rad,
				"r1": float(def["radius_b"]) * rs + p_rad,
				"r0_draw": float(def["radius_a"]) * rs,
				"r1_draw": float(def["radius_b"]) * rs,
			})


func _gravity_dir_vec() -> Vector3:
	match _gravity_dir:
		1: return Vector3.UP
		2: return Vector3.LEFT
		3: return Vector3.RIGHT
		4: return Vector3.FORWARD
		5: return Vector3.BACK
		_: return Vector3.DOWN


func _step_fixed(dt: float) -> void:
	var t0_us := Time.get_ticks_usec()
	_clock += dt
	_apply_body_motion(_clock)
	_update_live_colliders(0.0)
	var use_native := _use_native_solver and _native_available()
	if use_native:
		_update_native_colliders()

	var az := deg_to_rad(_wind_az_deg)
	var el := deg_to_rad(_wind_el_deg)
	var wind_dir := Vector3(cos(el) * sin(az), sin(el), cos(el) * cos(az)).normalized()
	# Convert world wind direction into Skeleton3D-local space for GDScript fallback
	var sk_inv_basis := _skeleton.global_transform.basis.orthonormalized().transposed()
	var wind_local_dir := (sk_inv_basis * wind_dir).normalized()
	var gust_wave := 1.0 + _wind_gust * (0.65 * sin(_clock * _wind_freq) + 0.35 * cos(_clock * _wind_freq * 1.73 + 1.1))
	var wind_mag := _wind_strength * maxf(0.0, gust_wave) * 3.4
	var wind_vec_base := wind_local_dir * wind_mag
	var grav_world := _gravity_dir_vec() * (9.81 * _gravity_scale)
	var grav_base := sk_inv_basis * grav_world
	var wind_world := wind_dir * wind_mag

	for pid in _parts:
		var part: Dictionary = _parts[pid]
		var pr: Dictionary = part["params"]
		var p_rad := clampf(float(pr.get("particle_radius", 0.8)), 0.0, 5.0) * 0.01

		if not bool(part["enabled"]):
			part["fresh_pose"] = true
			part["step_accum"] = 0.0
			for ch in part["lod0_chains"]:
				for bd in ch["bones"]:
					var bi := int(bd["bi"])
					var rxf: Transform3D = bd["rest_local_xf"]
					_skeleton.set_bone_pose_position(bi, rxf.origin)
					_skeleton.set_bone_pose_rotation(bi, rxf.basis.get_rotation_quaternion().normalized())
			continue

		var scaled_delta := dt * clampf(float(pr["slow_motion_factor"]) * _cloth_slomo, 0.05, 2.0)
		var anchor_delta := _skeleton.get_bone_global_pose(int(part["anchor_bi"])) * _skeleton.get_bone_global_rest(int(part["anchor_bi"])).affine_inverse()
		if bool(pr["use_fixed_timestep"]):
			var fixed_delta := 1.0 / clampf(float(pr["target_framerate"]), 15.0, 240.0)
			if _quality_tier == "low":
				fixed_delta = maxf(fixed_delta, 1.0 / 30.0)
			var accum := float(part["step_accum"]) + scaled_delta
			var tick_count := floori((accum + 0.00000001) / fixed_delta)
			var max_ticks := 2 if _quality_tier == "low" else 3
			part["step_accum"] = maxf(0.0, accum - tick_count * fixed_delta)
			tick_count = mini(tick_count, max_ticks)
			for tick in tick_count:
				if not (use_native and _solve_part_native(part, grav_world, wind_world, p_rad, fixed_delta)):
					_solve_part(part, _live_colliders, grav_base, wind_vec_base, p_rad, fixed_delta)
			if tick_count > 0:
				if int(part.get("lod_level", 0)) > 0:
					_reconstruct_lod0_pos(part, anchor_delta)
				_apply_part_bones(part)
		else:
			part["step_accum"] = 0.0
			if not (use_native and _solve_part_native(part, grav_world, wind_world, p_rad, scaled_delta)):
				_solve_part(part, _live_colliders, grav_base, wind_vec_base, p_rad, scaled_delta)
			if int(part.get("lod_level", 0)) > 0:
				_reconstruct_lod0_pos(part, anchor_delta)
			_apply_part_bones(part)

	_skeleton.force_update_all_bone_transforms()
	_last_solve_us = Time.get_ticks_usec() - t0_us


# Keep each side of a continuous skirt on its original side of a moving
# thigh. A nearest-point collision alone can push a panel through the leg
# when a long stride carries the capsule past the previous particle.
func _skirt_contacts(part: Dictionary, colliders: Array, anchor_delta: Transform3D, p_rad := 0.0) -> Array[Vector4]:
	var planes: Array[Vector4] = []
	var rest: PackedVector3Array = part.rest_local
	var center: Vector3 = part.part_center
	var inverse := anchor_delta.affine_inverse()
	for c: Dictionary in colliders:
		if not str(c.id).ends_with("_thigh"):
			continue
		var hip: Vector3 = inverse * c.p0
		var knee: Vector3 = inverse * c.p1
		var axis := knee - hip
		if absf(axis.y) < 0.001:
			continue
		var swing := smoothstep(0.035, 0.12, absf(axis.z))
		var back_clearance := float(part.get("back_clearance", 0.0)) * swing
		if swing <= 0.0 and not part.bridge_thighs:
			continue
		for i in rest.size():
			var v := rest[i]
			if v.y > hip.y + 0.02:
				continue
			var t := clampf((v.y - hip.y) / axis.y, 0.0, 1.0)
			var radius := lerpf(c.r0 + p_rad, c.r1 + p_rad, t)
			# Keep a continuous skirt from folding between the two thigh capsules.
			# A shared edge must clear the tangent even if both vertices are outside.
			if part.bridge_thighs and (v.x - center.x) * (hip.x - center.x) >= 0.0:
				var centerline := hip + axis * t
				var outside := maxf(0.0, absf(v.x - center.x) - absf(centerline.x - center.x))
				var face := signf(v.z - center.z)
				if outside < radius and absf(v.z - center.z) > 0.035:
					var limit := sqrt(radius * radius - outside * outside) + 0.007
					planes.append(Vector4(i, face, limit + (centerline.z - v.z) * face, 0))
			var dx := absf(v.x - hip.x)
			if dx >= radius:
				continue
			var side := signf(v.z - center.z)
			var gap := back_clearance * smoothstep(0.0, 0.035, radius - dx) * (1.0 - smoothstep(0.10, 0.21, hip.y - v.y))
			if side < 0.0 and gap > 0.0:
				planes.append(Vector4(i, side, gap, 0))
			if side * axis.z <= 0.0 or swing <= 0.0:
				continue
			var sign_z := signf(axis.z)
			var surface := (hip.z + axis.z * t) * sign_z + sqrt(radius * radius - dx * dx) * axis.length() / absf(axis.y)
			# Preserve the cloth's clearance on asymmetric thighs. Their joint
			# axis need not pass through the centre of the visible leg.
			var follow := absf(axis.z) * t * smoothstep(0.0, radius * 0.55, radius - dx)
			var travel := maxf(surface - v.z * sign_z, follow * 0.88) * swing + gap * swing
			if travel > 0:
				planes.append(Vector4(i, sign_z, travel, 0))
	return planes


# Vertex contacts alone miss coarse cells straddling a limb. Reject distant
# shapes before computing closest points. Move Verlet history with the edge.
func _solve_panel_edges(part: Dictionary, colliders: Array, pos: PackedVector3Array, prev: PackedVector3Array, pinned: PackedByteArray, pad: float, anchor: Transform3D) -> void:
	var edges: Array[Vector2i] = part.get("active_panel_edges", part.panel_edges)
	var head: PackedFloat32Array = part.head_r_rest
	var bounds := AABB(pos[0], Vector3.ZERO)
	for i in pos.size():
		if pinned[i] != 2:
			bounds = bounds.expand(pos[i])
	for c: Dictionary in colliders:
		if c.part != "all" and c.part != part.id:
			continue
		var box: bool = c.type == "box"
		var sphere: bool = c.type == "sphere"
		var clamp_head: bool = sphere and part.id == "hair" and c.get("use_head_rest_clamp", false)
		var p0: Vector3 = c.get("p0", Vector3.ZERO)
		var p1: Vector3 = c.get("p1", p0)
		var r0 := float(c.get("r0", 0.0)) + pad
		var r1 := float(c.get("r1", c.get("r0", 0.0))) + pad
		var axis := p1 - p0
		var inv_len := 1.0 / maxf(axis.length_squared(), 1e-8)
		var half: Vector3 = (c.get("half", Vector3.ZERO) as Vector3) + Vector3(pad, pad, pad)
		var xf: Transform3D = c.get("xf", Transform3D.IDENTITY)
		var inv: Transform3D = c.get("inv_xf", Transform3D.IDENTITY)
		var region := xf * AABB(-half, 2.0 * half) if box else AABB(p0, Vector3.ZERO).expand(p1).grow(maxf(r0, r1))
		if not region.intersects(bounds):
			continue
		var low := region.position
		var high := region.end
		# Keep wide open panels on their authored side of the legs. An edge
		# test alone cannot see a capsule passing through a triangle interior.
		if part.leg_guard and str(c.id).begins_with("leg_"):
			var inv_anchor := anchor.affine_inverse()
			var top := inv_anchor * p0
			var bottom := inv_anchor * p1
			var rest: PackedVector3Array = part.rest_local
			for i in pos.size():
				if pinned[i]:
					continue
				var pt := inv_anchor * pos[i]
				var t := clampf((pt.y-top.y)/(bottom.y-top.y),0.0,1.0) if absf(bottom.y-top.y)>0.001 else 0.0
				var center := top.lerp(bottom,t)
				var r := lerpf(r0,r1,t)
				var side := rest[i]-center
				var n := Vector3.ZERO
				if part.id == "tail":
					# Keep the trailing panel behind the hips as it lifts past the knee.
					n.z = -1.0
				elif absf(pt.y-center.y) > r:
					continue
				elif absf(side.z)>0.062:
					n.z = signf(side.z)
				elif rest[i].x * center.x > 0.0:
					n.x = signf(center.x)
				else:
					continue
				var extra := absf(pt.x-center.x) if n.z != 0.0 else absf(pt.z-center.z)
				var weight := 1.0 - smoothstep(r+0.025,r+0.13,extra)
				if part.id == "tail":
					weight = 1.0 - smoothstep(0.32,0.52,absf(pt.x))
				var depth := r - n.dot(pt-center) + (0.004 if part.id == "tail" else 0.0)
				if depth>0 and weight>0.0:
					var shift := anchor.basis * n * (minf(depth * weight,0.04) if part.id == "tail" else depth * weight)
					pos[i] += shift
					prev[i] += shift
		for edge in edges:
			var a := edge.x
			var b := edge.y
			if pinned[a] and pinned[b]:
				continue
			var start := pos[a]
			var end := pos[b]
			var hi := start.max(end)
			var lo := start.min(end)
			if hi.x < low.x or lo.x > high.x or hi.y < low.y or lo.y > high.y or hi.z < low.z or lo.z > high.z:
				continue
			var ab := end - start
			var u := 0.0
			var correction := Vector3.ZERO
			if box:
				var local := inv * start
				var delta := inv.basis * ab
				var enter := 0.0
				var leave := 1.0
				for k in 3:
					if absf(delta[k]) < 1e-8:
						if absf(local[k]) >= half[k]:
							leave = -1.0
							break
						continue
					var t0 := (-half[k] - local[k]) / delta[k]
					var t1 := (half[k] - local[k]) / delta[k]
					enter = maxf(enter, minf(t0,t1))
					leave = minf(leave, maxf(t0,t1))
				if leave <= enter:
					continue
				u = (enter + leave) * 0.5
				var hit := local + delta * u
				var gap := half - hit.abs()
				var face := gap.min_axis_index()
				var depth := gap[face] - (0.5 * pad if part.closed_loop else 0.0)
				if depth <= 0.0:
					continue
				correction = xf.basis[face] * (depth if hit[face] >= 0 else -depth)
			else:
				var t := 0.0
				var inv_ab := 1.0 / maxf(ab.length_squared(), 1e-8)
				if sphere:
					u = clampf((p0 - start).dot(ab) * inv_ab, 0.0, 1.0)
					if clamp_head:
						# Minimise distance squared minus interpolated rest radius squared.
						var dr := head[b] - head[a]
						var denom := ab.length_squared() - dr*dr
						if denom > 1e-8:
							var candidate := clampf(((p0-start).dot(ab)+head[a]*dr)/denom,0.0,1.0)
							var cap := r0 - 0.5*pad
							if head[a]+candidate*dr > cap and absf(dr)>1e-8:
								candidate = clampf((cap-head[a])/dr,0.0,1.0)
							if head[a]+u*dr < cap:
								u = candidate
				else:
					var pair := Geometry3D.get_closest_points_between_segments(start, end, p0, p1)
					u = clampf((pair[0] - start).dot(ab) * inv_ab, 0.0, 1.0)
					t = clampf((pair[1] - p0).dot(axis) * inv_len, 0.0, 1.0)
				var normal := start + ab * u - (p0 + axis * t)
				var radius := lerpf(r0, r1, t) - 0.5 * pad
				if clamp_head:
					radius = minf(radius,lerpf(head[a],head[b],u))
					if radius < 0.015:
						continue
				var depth := radius - normal.length()
				if depth <= 0.0:
					continue
				if normal.length_squared() < 1e-12:
					normal = prev[a].lerp(prev[b],u) - (p0 + axis * t)
				correction = normal.normalized() * depth
			var wa := 1.0 - u if pinned[a] == 0 else 0.0
			var wb := u if pinned[b] == 0 else 0.0
			correction /= maxf(wa * wa + wb * wb, 0.25)
			pos[a] += correction * wa
			pos[b] += correction * wb
			prev[a] += correction * wa
			prev[b] += correction * wb

	# A shoulder capsule can push a strand back into the torso on the last
	# iteration. Resolve the remaining box depth without adding velocity.
	if part.id == "hair":
		for c: Dictionary in colliders:
			if c.type != "box" or (c.part != "all" and c.part != part.id):
				continue
			var xf: Transform3D = c.xf
			var inv: Transform3D = c.inv_xf
			var half: Vector3 = (c.half as Vector3) + Vector3(pad, pad, pad)
			for i in pos.size():
				if pinned[i]:
					continue
				var local := inv * pos[i]
				var gap := half - local.abs()
				var face := gap.min_axis_index()
				if gap[face] <= 0:
					continue
				var shift := xf.basis[face] * (gap[face] if local[face] >= 0 else -gap[face])
				pos[i] += shift
				prev[i] += shift


func _solve_part(part: Dictionary, colliders: Array, grav_base: Vector3, wind_vec_base: Vector3, p_rad: float, dt: float) -> void:
	var pr: Dictionary = part["params"]
	var anchor_bi := int(part["anchor_bi"])
	var anchor_g := _skeleton.get_bone_global_pose(anchor_bi)
	var anchor_rest := _skeleton.get_bone_global_rest(anchor_bi)
	var anchor_delta := anchor_g * anchor_rest.affine_inverse()

	var rest_l: PackedVector3Array = part["rest_local"]
	var pos: PackedVector3Array = part["pos"]
	var prev: PackedVector3Array = part["prev"]
	var targets: PackedVector3Array = part["targets"]
	var eff_alpha: PackedFloat32Array = part["eff_alpha"]
	var max_travel_m := float(part["max_travel_m"])

	var n_verts := rest_l.size()

	var pinned := PackedByteArray()
	pinned.resize(n_verts)
	var has_part_cuts := bool(part.get("has_cuts", false))
	var cut_verts: PackedByteArray = part.get("cut_verts", PackedByteArray())
	var cur_anchor_pos := anchor_g.origin
	var prev_anchor_pos: Vector3 = part["last_anchor_pos"]
	var w_damp_loc := clampf(float(pr.get("world_damp_loc", 0.35)), 0.0, 1.0)
	if bool(pr["use_blend_translation"]):
		var low := clampf(float(pr["min_translation_blend"]), 0.0, 1.0)
		var high := clampf(float(pr["max_translation_blend"]), low, 1.0)
		w_damp_loc = clampf(w_damp_loc, low, high)
	var w_damp_rot := clampf(float(pr.get("world_damp_rot", 0.4)), 0.0, 1.0)
	var skeleton_transform := _skeleton.global_transform
	var previous_skeleton_transform: Transform3D = part["last_skeleton_transform"]
	var prev_anchor_basis: Basis = part["last_anchor_basis"]
	var fresh_pose := bool(part["fresh_pose"])
	var teleport_velocity := clampf(float(pr["teleport_velocity"]), 0.0, 5000.0) * 0.01
	var previous_clock := float(part.get("last_step_clock", _clock - dt))
	if not fresh_pose and bool(pr["reset_after_teleport"]) and teleport_velocity > 0.0:
		var travel := (skeleton_transform * cur_anchor_pos).distance_to(previous_skeleton_transform * prev_anchor_pos)
		fresh_pose = travel / maxf(dt, _clock - previous_clock) >= teleport_velocity
	part["last_step_clock"] = _clock
	part["fresh_pose"] = false
	var pos_follow := cur_anchor_pos
	var rot_follow := Basis.IDENTITY
	if not fresh_pose:
		var previous_to_current := skeleton_transform.affine_inverse() * previous_skeleton_transform
		pos_follow = (previous_to_current * prev_anchor_pos).lerp(cur_anchor_pos, w_damp_loc)
		var frame_delta := previous_to_current.basis.orthonormalized()
		var previous_basis := frame_delta * prev_anchor_basis.orthonormalized()
		var anchor_turn := anchor_g.basis.orthonormalized() * previous_basis.transposed()
		rot_follow = Basis(Quaternion.IDENTITY.slerp(anchor_turn.get_rotation_quaternion(), w_damp_rot)) * frame_delta
	part["last_anchor_pos"] = cur_anchor_pos
	part["last_anchor_basis"] = anchor_g.basis
	part["last_skeleton_transform"] = skeleton_transform
	var substeps := clampi(int(pr.get("substeps", 2)), 1, 4)
	var iterations := clampi(int(pr.get("iterations", 3)), 1, 6)
	if _quality_tier == "low":
		substeps = mini(substeps, 1)
		iterations = mini(iterations, 2)
	var sdt := dt / float(substeps)
	var previous_sdt := float(part.get("last_substep_dt", sdt))
	part["last_substep_dt"] = sdt

	for i in n_verts:
		targets[i] = anchor_delta * rest_l[i]
		if eff_alpha[i] <= PIN_EPSILON:
			pinned[i] = 1
			pos[i] = targets[i]
			prev[i] = targets[i]
		elif has_part_cuts and i < cut_verts.size() and cut_verts[i] != 0:
			pinned[i] = 2
		else:
			pinned[i] = 0
			if fresh_pose:
				pos[i] = targets[i]
				prev[i] = targets[i]
			else:
				var old_velocity := (pos[i] - prev[i]) * (sdt / previous_sdt)
				pos[i] = pos_follow + rot_follow * (pos[i] - prev_anchor_pos)
				prev[i] = pos[i] - rot_follow * old_velocity
	var damping := clampf(float(pr.get("damping", 0.035)), 0.0, 0.45)
	var friction := clampf(float(pr.get("particle_friction", 0.35)), 0.0, 1.0)
	var wind_scale := clampf(float(pr.get("wind_scale", 1.0)), 0.0, 3.0)
	var force_to_accel := 15.0 / clampf(float(pr["particle_mass"]), 0.01, 50.0)
	var use_topology := bool(pr["use_mesh_topology"])

	var en_std := bool(pr.get("enable_standard", true))
	var en_str := bool(pr.get("enable_stretch", true))
	var en_bnd := bool(pr.get("enable_bend", true))
	var en_stc := bool(pr.get("enable_stitch", true))
	var en_ref_pose := bool(pr.get("enable_reference_pose", true))
	var sub_std := bool(pr.get("standard_use_substep", true))
	var sub_str := bool(pr.get("stretch_use_substep", true))
	var sub_bnd := bool(pr.get("bend_use_substep", true))
	var sub_stc := bool(pr.get("stitch_use_substep", true))
	var sub_col := bool(pr.get("use_substep_collidable", true))

	var use_min_n := bool(pr.get("use_min_normal_dist", false))
	var use_max_n := bool(pr.get("use_max_normal_dist", false))
	var settings: Dictionary = part["spring_settings"]
	var ref_pose_settings: PackedVector3Array = settings["reference_pose"]
	var normal_settings: PackedVector3Array = settings["normal"]

	var std_v: Array = part["std_vertical"]
	var std_l: Array = part["std_lateral"]
	var std_s: Array = part["std_shear"]
	var bend_family := "bend_links" if use_topology else "chain_bend_links"
	var bnd_l: Array = part[bend_family]
	var bnd_h: Array[Vector4i] = part["bend_hinges"]
	var str_l: Array = part["stretch_links"]
	var stc_l: Array = part["stitch_links"]
	var anchor_center := anchor_g.origin
	var authored_normal := (anchor_delta.basis * (part.outward as Vector3)).normalized()
	var backstops: PackedVector3Array = part.backstop_normals
	var pid_str := str(part["id"])
	var head_r_rest: PackedFloat32Array = part.get("head_r_rest", PackedFloat32Array())
	# Restore the direction of a bent span without changing its length or
	# applying Reference Pose to free tips. Scale with the local bend graph.
	var angular_gain := 0.0
	if en_bnd:
		angular_gain = float(part.bend_direction_gain) * minf(2.0, sdt * 120.0)
	var flow := Vector3.ZERO
	if angular_gain > 0.0:
		var target_flow := wind_vec_base * (wind_scale * force_to_accel)
		var load_factor := smoothstep(1.5, 8.0, target_flow.length())
		flow = (part.get("flow", Vector3.ZERO) as Vector3).move_toward(target_flow.normalized() * load_factor, dt * float(part.flow_rate))
	if pid_str == "tail":
		angular_gain *= lerpf(0.62, 1.0, smoothstep(0.0, 1.0, flow.length()))
	part["flow"] = flow
	# Keep damping for a short time after the wind load reaches zero.
	var loaded := flow.length_squared() > 0.0
	var drag := move_toward(float(part.get("flow_drag", 0.0)), 1.0 if loaded else 0.0, dt * (8.0 if loaded else 2.5))
	part["flow_drag"] = drag
	# Restore relative rail directions on unloading, independent of absolute Reference Pose.
	var restore := float(part.edge_restore) * (1.0 - smoothstep(0.0, 0.85, flow.length())) if en_std and angular_gain > 0.0 else 0.0
	# Limit only the release transient. Ordinary motion in calm air stays unrestricted.
	var releasing := wind_vec_base.is_zero_approx() or wind_scale == 0.0
	var release_time := maxf(0.0, float(part.get("release_time", 0.0)) - dt)
	if not releasing and loaded:
		release_time = 1.5
	part["release_time"] = release_time
	var max_step := float(part.release_speed) * sdt if releasing and release_time > 0.0 else 0.0
	# Ease the cap out after the transient rather than releasing it in a single step.
	if max_step > 0.0:
		max_step /= maxf(0.05, smoothstep(0.0, 0.25, release_time))
	var skirt_contacts: Array[Vector4] = []
	var skirt_forward := anchor_delta.basis.z.normalized()
	if pid_str == "skirt" and part.closed_loop:
		skirt_contacts = _skirt_contacts(part, colliders, anchor_delta, p_rad)
	var y_floor := _ground_y + maxf(0.003, p_rad)
	var contact_mask: PackedByteArray = part["contact_mask"]
	if contact_mask.size() != n_verts:
		contact_mask.resize(n_verts)
	contact_mask.fill(0)
	var has_wet := not _chain_wetness.is_empty()
	var has_pull := not _chain_pull.is_empty()
	var wet_by_v := PackedFloat32Array()
	if has_wet:
		wet_by_v.resize(n_verts)
		wet_by_v.fill(0.0)
		var chains_w: Array = part["chains"]
		for ci_w in chains_w.size():
			var orig_ci_w := int(chains_w[ci_w].get("orig_ci", ci_w))
			var wk := pid_str + ":" + str(orig_ci_w)
			if not _chain_wetness.has(wk):
				continue
			var wval := clampf(float(_chain_wetness[wk]), 0.0, 1.0)
			if wval <= 0.001:
				continue
			for row_w: Vector2i in chains_w[ci_w]["rows"]:
				if row_w.x >= 0 and row_w.x < n_verts:
					wet_by_v[row_w.x] = maxf(wet_by_v[row_w.x], wval)
				if row_w.y >= 0 and row_w.y < n_verts:
					wet_by_v[row_w.y] = maxf(wet_by_v[row_w.y], wval)

	for sub in substeps:
		var step_start := pos.duplicate() if max_step > 0.0 else PackedVector3Array()
		var final_substep := sub == substeps - 1
		var solve_collisions := sub_col or final_substep
		var active_colliders := colliders if solve_collisions else []
		# 1) Verlet integrate with gravity & turbulent wind
		var damp_mul := 1.0 - clampf(damping * (sdt / FIXED_DT) * 1.6, 0.0, 0.85)
		if angular_gain > 0.0 and drag > 0.0:
			damp_mul *= exp(-sdt * float(part.flow_damping) * drag)
		var sdt2 := sdt * sdt
		for i in n_verts:
			if pinned[i] == 1:
				pos[i] = targets[i]
				prev[i] = targets[i]
				continue
			if pinned[i] == 2:
				continue
			var vel := (pos[i] - prev[i]) * damp_mul
			prev[i] = pos[i]
			# Subtle spatial phase variation so pleats & hair locks ripple organically
			var spatial := 0.72 + 0.56 * sin(float(i) * 0.93 + _clock * 3.1)
			var g_eff := grav_base
			var w_eff := wind_vec_base
			if has_wet and wet_by_v[i] > 0.001:
				var wv := wet_by_v[i]
				g_eff = grav_base * (1.0 + 0.45 * wv)
				w_eff = wind_vec_base * (1.0 - 0.55 * wv)
			var acc := (g_eff + w_eff * (wind_scale * spatial * force_to_accel)) * eff_alpha[i]
			pos[i] += vel + acc * sdt2

		if angular_gain > 0.0:
			var spans: Array = part["chain_bend_links"]
			var strengths: PackedVector3Array = settings["chain_bend_links"]
			for idx in settings["chain_bend_links_active"]:
				var start := int(part.span_midpoints[idx]) if pid_str == "hair" else int(spans[idx][0])
				var end := int(spans[idx][1])
				if pinned[end] != 0:
					continue
				var span := pos[end] - pos[start]
				var rest_direction := (targets[end] - targets[start]).normalized()
				var pressure := flow.length() * pow(eff_alpha[end], float(part.flow_exponent))
				var heading := rest_direction.slerp(flow.normalized(), pressure * (0.92 if pid_str == "hair" else 1.0)) if pressure > 0.0001 else rest_direction
				var gain := angular_gain * strengths[idx].x
				if pid_str == "skirt":
					var depth := float(part.depth_t[end])
					gain = minf(0.35, gain * (1.0 + 7.5 * depth * depth * flow.length()))
				if float(part.flow_turn) > 0.0:
					gain += float(part.flow_turn) * flow.length()
				var desired := span.lerp(heading * span.length(), gain)
				pos[end] = pos[start] + desired.normalized() * span.length()

			# Preserve the card width orientation to prevent rail inversion on release.
			if pid_str in ["hair", "tail"]:
				for li in settings["std_lateral_active"]:
					var link: Array = std_l[li]
					var a := int(link[0])
					var b := int(link[1])
					if pinned[a] != 0 or pinned[b] != 0:
						continue
					var twist := ((targets[b] - targets[a]) - (pos[b] - pos[a])) * angular_gain * (0.3 if pid_str == "hair" else 0.22)
					pos[a] -= twist
					pos[b] += twist

		# 2) Constraint relaxation iterations
		for _it in iterations:
			if en_std and (sub_std or final_substep):
				_solve_dist_links(pos, eff_alpha, std_v, settings["std_vertical"], settings["std_vertical_active"])
				if use_topology:
					_solve_dist_links(pos, eff_alpha, std_l, settings["std_lateral"], settings["std_lateral_active"])
					_solve_dist_links(pos, eff_alpha, std_s, settings["std_shear"], settings["std_shear_active"])
			if en_bnd and (sub_bnd or final_substep):
				_solve_dist_links(pos, eff_alpha, bnd_l, settings[bend_family], settings[bend_family + "_active"])
				if use_topology:
					_solve_bend_hinges(pos, eff_alpha, bnd_h, settings["bend_hinges"], settings["bend_hinges_active"])
			if en_stc and (sub_stc or final_substep):
				_solve_stitch_links(pos, eff_alpha, stc_l, settings["stitch_links"], settings["stitch_links_active"])
			if en_str and (sub_str or final_substep):
				_solve_tether_links(pos, eff_alpha, str_l, settings["stretch_links"], settings["stretch_links_active"])

			if restore > 0.0:
				for family in ["std_vertical", "std_lateral"]:
					var edges: Array = part[family]
					var weights: PackedVector3Array = settings[family]
					for ei in settings[family + "_active"]:
						var a := int(edges[ei][0])
						var b := int(edges[ei][1])
						if part.depth_t[a] > part.depth_t[b]:
							var swap := a
							a = b
							b = swap
						var correction := (targets[b] - targets[a] - (pos[b] - pos[a])) * restore * weights[ei].x
						if family == "std_lateral":
							correction *= 0.5
							if pinned[a] == 0:
								pos[a] -= correction
						if pinned[b] == 0:
							pos[b] += correction
			# Bound release speed relative to the moving anchor before body contact.
			if max_step > 0.0 and _it == iterations - 1:
				for vi in n_verts:
					if pinned[vi] == 0:
						pos[vi] = step_start[vi] + (pos[vi] - step_start[vi]).limit_length(max_step)
			# Collision against Eve-style tight colliders (3 spheres + 2 OBB boxes + 9 tapered capsules + ground plane)
			for c in active_colliders:
				var cpart := str(c.get("part", "all"))
				if cpart != "all" and cpart != pid_str:
					continue
				var ct := str(c["type"])
				if ct == "sphere":
					var cp0: Vector3 = c["p0"]
					var r_base := float(c["r0"]) + p_rad
					var use_hclamp := bool(c.get("use_head_rest_clamp", false)) and pid_str == "hair"
					for i in n_verts:
						if pinned[i] != 0:
							continue
						var r_eff := r_base
						if use_hclamp and i < head_r_rest.size():
							r_eff = minf(r_eff, head_r_rest[i])
							if r_eff < 0.015:
								continue
						var d := pos[i] - cp0
						var dist := d.length()
						if dist < r_eff:
							var n := d / maxf(dist, 1e-5) if dist > 1e-5 else Vector3.UP
							pos[i] = cp0 + n * r_eff
							var v_prev := pos[i] - prev[i]
							prev[i] = pos[i] - v_prev * (1.0 - friction * 0.35)
				elif ct == "box":
					var xf_b: Transform3D = c["xf"]
					var inv_b: Transform3D = c["inv_xf"]
					var half: Vector3 = (c["half"] as Vector3) + Vector3(p_rad, p_rad, p_rad)
					var z_bias := int(c.get("hair_z_bias", 0))
					for i in n_verts:
						if pinned[i] != 0:
							continue
						var lp := inv_b * pos[i]
						if absf(lp.x) < half.x and absf(lp.y) < half.y and absf(lp.z) < half.z:
							var dx := half.x - absf(lp.x)
							var dy := half.y - absf(lp.y)
							var dz := half.z - absf(lp.z)
							if pid_str == "hair" and z_bias == -1 and lp.z <= 0.015 and dz <= dx + 0.028:
								# Eve-style back-biased torso push so back hair glides behind torso cleanly
								lp.z = -half.z
							elif dx <= dz and dx <= dy:
								lp.x = half.x if lp.x >= 0.0 else -half.x
							elif dz <= dy:
								lp.z = half.z if lp.z >= 0.0 else -half.z
							else:
								lp.y = half.y if lp.y >= 0.0 else -half.y
							pos[i] = xf_b * lp
							contact_mask[i] = 1
							var v_prev := pos[i] - prev[i]
							prev[i] = pos[i] - v_prev * (1.0 - friction * 0.35)
				else:
					var cp0: Vector3 = c["p0"]
					var cp1: Vector3 = c["p1"]
					var r0 := float(c["r0"]) + p_rad
					var r1 := float(c["r1"]) + p_rad
					var ab := cp1 - cp0
					var l2 := ab.length_squared()
					for i in n_verts:
						if pinned[i] != 0:
							continue
						var u := clampf((pos[i] - cp0).dot(ab) / l2, 0.0, 1.0) if l2 > 1e-8 else 0.0
						var center := cp0 + ab * u
						var rad := lerpf(r0, r1, u)
						var d := pos[i] - center
						var dist := d.length()
						if dist < rad:
							var n := d / maxf(dist, 1e-5) if dist > 1e-5 else Vector3.BACK
							pos[i] = center + n * rad
							contact_mask[i] = 1
							var v_prev := pos[i] - prev[i]
							prev[i] = pos[i] - v_prev * (1.0 - friction * 0.35)

			# Reference Pose restore + Backstop / Normal Distance clamp
			if en_ref_pose:
				for i in settings["reference_pose_active"]:
					if pinned[i] != 0:
						continue
					var tgt := targets[i]
					var diff := pos[i] - tgt
					var ref_cfg := ref_pose_settings[i]
					var ref_stiff := ref_cfg.z
					if ref_stiff > 0.002:
						pos[i] -= diff * (ref_stiff * 0.16)
						diff = pos[i] - tgt
					var max_r := eff_alpha[i] * max_travel_m * ref_cfg.x
					if ref_cfg.y >= 0.0:
						max_r = minf(max_r, ref_cfg.y * 0.01)
					var dlen := diff.length()
					if dlen > max_r:
						pos[i] = tgt + diff * (max_r / dlen)
				if (use_min_n or use_max_n) and authored_normal.is_zero_approx():
					for i in n_verts:
						if pinned[i] != 0:
							continue
						var tgt := targets[i]
						var normal := normal_settings[i]
						var k_norm := normal.z
						if k_norm > 0.005:
							var out_n := tgt - anchor_center
							out_n.y = 0.0
							if out_n.length_squared() > 1e-6:
								out_n = out_n.normalized()
								var proj := (pos[i] - tgt).dot(out_n)
								if use_min_n and proj < normal.x:
									pos[i] += out_n * ((normal.x - proj) * k_norm)
								elif use_max_n and proj > normal.y:
									pos[i] += out_n * ((normal.y - proj) * k_norm)

			if solve_collisions and bool(part.get("edge_collide", true)) and _it == iterations - 1 and not (part.get("active_panel_edges", part.panel_edges) as Array).is_empty():
				_solve_panel_edges(part, active_colliders, pos, prev, pinned, p_rad, anchor_delta)
				# Contacts run after the release limiter. Preserve its velocity budget.
				if max_step > 0.0 and (pid_str == "hair" or part.leg_guard):
					for vi in n_verts:
						if pinned[vi] == 0:
							var capped := step_start[vi] + (pos[vi] - step_start[vi]).limit_length(max_step)
							prev[vi] += capped - pos[vi]
							pos[vi] = capped

			if solve_collisions and not skirt_contacts.is_empty():
				for contact in skirt_contacts:
					var index := int(contact.x)
					if pinned[index] != 0:
						continue
					var normal := skirt_forward * contact.y
					var gap := contact.z - (pos[index] - targets[index]).dot(normal)
					if gap > 0.0:
						pos[index] += normal * gap
						# Cancel inward velocity instead of accumulating a correction
						# in Verlet history on every solver iteration.
						prev[index] += normal * (pos[index] - prev[index]).dot(normal)

			# Keep above ground plane
			if _ground_enabled and solve_collisions:
				for i in n_verts:
					if pinned[i] == 0 and pos[i].y < y_floor:
						pos[i].y = y_floor
						contact_mask[i] = 1
						var v_prev := pos[i] - prev[i]
						prev[i] = pos[i] - v_prev * (1.0 - friction * 0.45)

		# Edge contacts run after reference-pose springs. A small accessory must not
		# be pushed farther from its fitted surface than its authored cap.
		if en_ref_pose and part.detail:
			for i in settings["reference_pose_active"]:
				var cap := ref_pose_settings[i].y
				if pinned[i] != 0 or cap < 0.0:
					continue
				var offset := pos[i] - targets[i]
				var correction := offset.limit_length(cap * .01) - offset
				pos[i] += correction
				prev[i] += correction

		# A detail can hang away from the body. Keep its original gap after
		# contact correction, in the rotating attachment frame, even on a hand.
		if en_ref_pose and not authored_normal.is_zero_approx() and (use_min_n or use_max_n):
			for i in n_verts:
				if pinned[i] != 0:
					continue
				var limits := normal_settings[i]
				var axis := authored_normal if backstops.is_empty() else (anchor_delta.basis * backstops[i]).normalized()
				var projection := (pos[i] - targets[i]).dot(axis)
				var bound := projection
				if use_min_n:
					bound = maxf(bound, limits.x)
				if use_max_n:
					bound = minf(bound, limits.y)
				if bound != projection:
					var correction := axis * ((bound - projection) * limits.z)
					pos[i] += correction
					prev[i] += correction

		var anti_twist := float(part.get("ribbon_anti_twist", 0.0))
		if anti_twist > 0.001 and not part.shared_grid:
			for ch: Dictionary in part["chains"]:
				var rows_t: Array = ch["rows"]
				if rows_t.size() < 2:
					continue
				for ri_t in range(1, rows_t.size()):
					var rp: Vector2i = rows_t[ri_t - 1]
					var rc: Vector2i = rows_t[ri_t]
					if rp.x < 0 or rp.y < 0 or rc.x < 0 or rc.y < 0:
						continue
					if pinned[rc.x] != 0 or pinned[rc.y] != 0 or pinned[rp.x] == 2 or pinned[rp.y] == 2:
						continue
					var prev_c := (pos[rp.x] + pos[rp.y]) * 0.5
					var cur_c := (pos[rc.x] + pos[rc.y]) * 0.5
					var seg := cur_c - prev_c
					if seg.length_squared() < 1e-8:
						continue
					seg = seg.normalized()
					var x_prev := pos[rp.y] - pos[rp.x]
					if x_prev.length_squared() < 1e-8:
						continue
					x_prev = x_prev.normalized()
					var x_des := x_prev - seg * x_prev.dot(seg)
					if x_des.length_squared() < 1e-8:
						continue
					x_des = x_des.normalized()
					var cur_rung := pos[rc.y] - pos[rc.x]
					if cur_rung.length_squared() < 1e-8:
						continue
					var x_cur := cur_rung.normalized()
					if x_cur.dot(x_des) < 0.0:
						x_des = -x_des
					var half_w := 0.5 * rest_l[rc.y].distance_to(rest_l[rc.x])
					var x_new := x_cur.lerp(x_des, anti_twist).normalized() * half_w
					var new_x := cur_c - x_new
					var new_y := cur_c + x_new
					if pinned[rc.x] == 0:
						var dx := new_x - pos[rc.x]
						pos[rc.x] = new_x
						prev[rc.x] += dx * 0.5
					if pinned[rc.y] == 0:
						var dy := new_y - pos[rc.y]
						pos[rc.y] = new_y
						prev[rc.y] += dy * 0.5

	if has_pull:
		var chains_p: Array = part["chains"]
		for ci_p in chains_p.size():
			var orig_ci_p := int(chains_p[ci_p].get("orig_ci", ci_p))
			var pk := pid_str + ":" + str(orig_ci_p)
			if not _chain_pull.has(pk):
				continue
			var info: Dictionary = _chain_pull[pk]
			var off_sk: Vector3 = info.get("offset_sk", Vector3.ZERO)
			var p_str := clampf(float(info.get("strength", 0.0)), 0.0, 1.0)
			var p_row := maxi(1, int(info.get("row", 1)))
			if p_str <= 0.001 or off_sk.length_squared() < 1e-10:
				continue
			var rows_p: Array = chains_p[ci_p]["rows"]
			var scale_r := float(rows_p.size() - 1) / float(maxi(1, (part["lod0_chains"][orig_ci_p]["rows"] as Array).size() - 1))
			var p_row_eff := maxf(1.0, float(p_row) * scale_r)
			for ri_p in range(1, rows_p.size()):
				var rw_p: Vector2i = rows_p[ri_p]
				var w_r := smoothstep(0.0, p_row_eff, float(ri_p)) * p_str
				var shift_p := off_sk * w_r
				for vi_p in [rw_p.x, rw_p.y]:
					if vi_p >= 0 and vi_p < n_verts and pinned[vi_p] == 0:
						pos[vi_p] += shift_p
						prev[vi_p] += shift_p * 0.5

	if has_part_cuts:
		var chains_c: Array = part["chains"]
		var chain_cut_eff: PackedInt32Array = part.get("chain_cut_eff", PackedInt32Array())
		var anchor_rot := anchor_delta.basis.orthonormalized()
		for ci_c in chains_c.size():
			if ci_c >= chain_cut_eff.size():
				continue
			var cut_r := int(chain_cut_eff[ci_c])
			if cut_r < 1:
				continue
			var rows_c: Array = chains_c[ci_c]["rows"]
			if cut_r >= rows_c.size():
				continue
			var anchor_row: Vector2i = rows_c[cut_r - 1]
			var rot_tip := anchor_rot
			if cut_r >= 2:
				var prev_row: Vector2i = rows_c[cut_r - 2]
				var r_a := _row_center(rest_l, prev_row, Vector3.ZERO)
				var r_b := _row_center(rest_l, anchor_row, r_a + Vector3.DOWN * 0.05)
				var l_a := _row_center(pos, prev_row, r_a)
				var l_b := _row_center(pos, anchor_row, r_b)
				var rv := r_b - r_a
				var lv := l_b - l_a
				if rv.length_squared() > 1e-8 and lv.length_squared() > 1e-8:
					var q_seg := Quaternion(rv.normalized(), lv.normalized())
					rot_tip = Basis(q_seg).orthonormalized()
			for ri_c in range(cut_r, rows_c.size()):
				var rw_c: Vector2i = rows_c[ri_c]
				if rw_c.x >= 0 and anchor_row.x >= 0 and rw_c.x < n_verts and pinned[rw_c.x] == 2:
					var ap_x := pos[anchor_row.x] + rot_tip * (rest_l[rw_c.x] - rest_l[anchor_row.x])
					pos[rw_c.x] = ap_x
					prev[rw_c.x] = ap_x
				if rw_c.y >= 0 and anchor_row.y >= 0 and rw_c.y < n_verts and pinned[rw_c.y] == 2:
					var ap_y := pos[anchor_row.y] + rot_tip * (rest_l[rw_c.y] - rest_l[anchor_row.y])
					pos[rw_c.y] = ap_y
					prev[rw_c.y] = ap_y

	part["pos"] = pos
	part["prev"] = prev
	part["targets"] = targets
	part["contact_mask"] = contact_mask


func _solve_dist_links(pos: PackedVector3Array, mobility: PackedFloat32Array, links: Array, settings: PackedVector3Array, active: PackedInt32Array) -> void:
	for i in active:
		var cfg := settings[i]
		var lk: Array = links[i]
		var a := int(lk[0])
		var b := int(lk[1])
		var wa := _inverse_mass(mobility[a])
		var wb := _inverse_mass(mobility[b])
		var total := wa + wb
		if total <= 0.0:
			continue
		var rest_len := float(lk[2])
		var d := pos[b] - pos[a]
		var dist := d.length()
		if dist < 1e-5:
			continue
		var target_len := clampf(dist, rest_len * cfg.z, rest_len * cfg.y)
		var err := dist - target_len
		if absf(err) < 1e-5:
			continue
		var corr := (d / dist) * (err * cfg.x / total)
		pos[a] += corr * wa
		pos[b] -= corr * wb


static func _inverse_mass(alpha: float) -> float:
	return alpha if alpha > PIN_EPSILON else 0.0


func _solve_bend_hinges(pos: PackedVector3Array, mobility: PackedFloat32Array, hinges: Array[Vector4i], settings: PackedVector2Array, active: PackedInt32Array) -> void:
	for i in active:
		var cfg := settings[i]
		var h := hinges[i]
		var wa := _inverse_mass(mobility[h.z])
		var wb := _inverse_mass(mobility[h.w])
		var total := wa + wb
		var origin := pos[h.x]
		var axis := pos[h.y] - origin
		if total <= 0.0 or axis.length_squared() < 1e-8:
			continue
		axis = axis.normalized()
		var first := pos[h.z] - origin
		var second := pos[h.w] - origin
		var along_first := axis * first.dot(axis)
		var along_second := axis * second.dot(axis)
		var radial_first := first - along_first
		var radial_second := second - along_second
		if minf(radial_first.length_squared(), radial_second.length_squared()) < 1e-8:
			continue
		var angle := atan2(axis.dot(radial_first.cross(-radial_second)), radial_first.dot(-radial_second))
		var excess := angle - clampf(angle, -cfg.y, cfg.y)
		if absf(excess) <= 0.00001:
			continue
		var correction := excess * cfg.x * 0.55 / total
		pos[h.z] = origin + along_first + radial_first.rotated(axis, correction * wa)
		pos[h.w] = origin + along_second + radial_second.rotated(axis, -correction * wb)


func _solve_stitch_links(pos: PackedVector3Array, mobility: PackedFloat32Array, links: Array, settings: PackedVector2Array, active: PackedInt32Array) -> void:
	for i in active:
		var cfg := settings[i]
		var lk: Array = links[i]
		var a := int(lk[0])
		var b := int(lk[1])
		var wa := _inverse_mass(mobility[a])
		var wb := _inverse_mass(mobility[b])
		var total := wa + wb
		if total <= 0.0:
			continue
		var max_len := float(lk[2]) + cfg.y
		var d := pos[b] - pos[a]
		var dist := d.length()
		if dist <= max_len or dist < 1e-5:
			continue
		var corr := (d / dist) * ((dist - max_len) * cfg.x / total)
		pos[a] += corr * wa
		pos[b] -= corr * wb


func _solve_tether_links(pos: PackedVector3Array, mobility: PackedFloat32Array, links: Array, settings: PackedVector2Array, active: PackedInt32Array) -> void:
	for i in active:
		var cfg := settings[i]
		var lk: Array = links[i]
		var root_vi := int(lk[0])
		var vi := int(lk[1])
		var weight := _inverse_mass(mobility[vi])
		if weight <= 0.0:
			continue
		var max_len := float(lk[2]) * cfg.y
		var d := pos[vi] - pos[root_vi]
		var dist := d.length()
		if dist > max_len and dist > 1e-5:
			pos[vi] -= (d / dist) * ((dist - max_len) * cfg.x * weight)


# Skinning can fold a wide card through its neighbour even when the two
# centre lines miss. Couple nearby render supports in bind space, retaining
# the independent particle dynamics and the pinned attachment.
func _prepare_skin_support(part: Dictionary) -> void:
	var supports: Array[Dictionary] = []
	var locations := PackedVector3Array()
	var normals := PackedVector3Array()
	var center := _skeleton.get_bone_global_rest(part.anchor_bi).origin
	for ch in part.chains:
		for bd in ch.bones:
			bd["support"] = supports.size()
			supports.append(bd)
			locations.append(bd.rest_g.origin)
			var radial: Vector3 = bd.rest_g.origin - center
			radial.y = 0.0
			normals.append(radial.normalized())
	var neighbors: Array[PackedVector3Array] = []
	var radius := .085 if part.id == "hair" else .095
	for i in supports.size():
		var nearby := PackedVector3Array()
		for j in supports.size():
			if i != j and locations[i].distance_squared_to(locations[j]) < radius * radius:
				var d := locations[i].distance_to(locations[j])
				nearby.append(Vector3(j, .9 * (1.0 - d / .1), d * .38))
		neighbors.append(nearby)
	part["skin_supports"] = supports
	part["skin_neighbors"] = neighbors
	part["skin_normals"] = normals


func _skin_offsets(part: Dictionary, anchor: Transform3D) -> PackedVector3Array:
	var raw := PackedVector3Array()
	var corrected := PackedVector3Array()
	var supports: Array = part.skin_supports
	var normals: PackedVector3Array = part.skin_normals
	var rest: PackedVector3Array = part["lod0_rest_local"]
	var pos: PackedVector3Array = part["lod0_pos"] if int(part.get("lod_level", 0)) > 0 else part["pos"]
	var eff0: PackedFloat32Array = part["lod0_eff_alpha"]
	var depth0: PackedFloat32Array = part["lod0_depth_t"]
	for bd in supports:
		var pair: Vector2i = bd.head_row
		raw.append(_row_center(pos, pair, Vector3.ZERO) - anchor * _row_center(rest, pair, Vector3.ZERO))
	for i in supports.size():
		var offset := raw[i]
		var pair: Vector2i = supports[i].head_row
		if eff0[pair.x] > 0.0:
			var total := 1.0
			for link: Vector3 in part.skin_neighbors[i]:
				offset += raw[int(link.x)] * link.y
				total += link.y
			offset /= total
		corrected.append(offset)
	# Limit differential motion across nearby skin influences without linking particles.
	for iteration in 2:
		var previous := corrected.duplicate()
		for i in supports.size():
			if eff0[supports[i].head_row.x] <= 0.0:
				continue
			var change := Vector3.ZERO
			var count := 0
			for link: Vector3 in part.skin_neighbors[i]:
				var diff := previous[int(link.x)] - previous[i]
				if diff.length_squared() > link.z * link.z:
					change += diff - diff.limit_length(link.z)
					count += 1
			if count:
				corrected[i] += change * (.65 / count)
	# Apply the body-facing limit last so strain smoothing cannot pull a layer back inside.
	for i in supports.size():
		var vi: int = supports[i].head_row.x
		if eff0[vi] <= 0.0:
			continue
		var normal := (anchor.basis * normals[i]).normalized()
		var depth: float = depth0[vi]
		var allowance := .001 + .020 * depth * depth
		var clearance := float(part.skin_clearance) * smoothstep(.005, .065, corrected[i].length())
		var inward := corrected[i].dot(normal)
		if inward < clearance - allowance:
			corrected[i] += normal * (clearance - allowance - inward)
	return corrected


func _apply_part_bones(part: Dictionary) -> void:
	var pos: PackedVector3Array = part["lod0_pos"] if int(part.get("lod_level", 0)) > 0 else part["pos"]
	var limit_deg := clampf(float((part["params"] as Dictionary).get("limit_angle", 85.0)), 0.0, 180.0)
	var anchor: Transform3D = _skeleton.get_bone_global_pose(part.anchor_bi) * _skeleton.get_bone_global_rest(part.anchor_bi).affine_inverse()
	var offsets := _skin_offsets(part, anchor) if part.has("skin_supports") else PackedVector3Array()
	var roots: Array[Transform3D] = []
	var chains0: Array = part["lod0_chains"]
	for ch in chains0:
		var b_list: Array = ch["bones"]
		var root_parent := int(b_list[0]["parent_bi"])
		roots.append(_skeleton.get_bone_global_pose(root_parent) if root_parent >= 0 else Transform3D.IDENTITY)
	var local_poses: Array = part.bone_map.call("segment_poses", pos, offsets, anchor, roots, limit_deg)
	var pose_index := 0
	for ch in chains0:
		for bd: Dictionary in ch["bones"]:
			if pose_index >= local_poses.size():
				push_error("EzClothBoneMap returned too few poses for %s" % str(part.id))
				return
			var local_xf: Transform3D = local_poses[pose_index]
			if local_xf.is_finite():
				var bi := int(bd["bi"])
				_skeleton.set_bone_pose_position(bi, local_xf.origin)
				_skeleton.set_bone_pose_rotation(bi, local_xf.basis.get_rotation_quaternion().normalized())
			pose_index += 1
	if pose_index != local_poses.size():
		push_error("EzClothBoneMap returned extra poses for %s" % str(part.id))


static func _eval_smoothstep_curve(t: float, curve: Dictionary) -> float:
	var pts_v: Variant = curve.get("points", [])
	if not (pts_v is Array) or (pts_v as Array).is_empty():
		return 1.0
	var arr: Array = pts_v
	var y := float((arr[-1] as Dictionary).get("y", 1.0))
	for i in range(1, arr.size()):
		var px := float((arr[i] as Dictionary).get("x", 1.0))
		if t <= px:
			var prev_x := float((arr[i - 1] as Dictionary).get("x", 0.0))
			var w := smoothstep(prev_x, px, t)
			y = lerpf(float((arr[i - 1] as Dictionary).get("y", 1.0)), float((arr[i] as Dictionary).get("y", 1.0)), w)
			break
	return lerpf(float(curve.get("y_min", 0.0)), float(curve.get("y_max", 1.0)), clampf(y, 0.0, 1.0))


static func _range_color(m: float) -> Color:
	if m < 0.0:
		return Color("526172")
	if m < 0.025:
		return Color("4285ff").lerp(Color("35e5cc"), m / 0.025)
	if m < 0.05:
		return Color("35e5cc").lerp(Color("ffda47"), (m - 0.025) / 0.025)
	return Color("ffda47").lerp(Color("ff7038"), clampf((m - 0.05) * 20.0, 0.0, 1.0))


func set_graph_overlay(active: bool, focus_part: String = "all", active_key: String = "base") -> void:
	_graph_overlay_active = active
	_graph_focus_part = focus_part if not focus_part.is_empty() else "all"
	_graph_active_key = active_key if active_key in ["base", "reference_pose", "bend"] else "base"
	_update_debug_overlays()


func get_range_count() -> int:
	return _range_count


func get_part_authored_range_preview(pid: String) -> Dictionary:
	var fallback := {"y_min": 0.0, "y_max": 1.0, "points": [{"x": 0.0, "y": 0.0}, {"x": 0.5, "y": 1.0}, {"x": 1.0, "y": 1.0}]}
	if not _parts.has(pid):
		return fallback
	var part: Dictionary = _parts[pid]
	var max_cm := float(part.get("max_travel_m", 0.22)) * 100.0
	var ea: PackedFloat32Array = part.get("lod0_eff_alpha", part.get("eff_alpha", PackedFloat32Array()))
	var dt: PackedFloat32Array = part.get("lod0_depth_t", part.get("depth_t", PackedFloat32Array()))
	if ea.is_empty() or ea.size() != dt.size():
		return fallback
	var pts: Array = []
	for t_v in [0.0, 0.5, 1.0]:
		var target_t := float(t_v)
		var best_d := INF
		var sum_cm := 0.0
		var cnt := 0
		for i in dt.size():
			var d := absf(dt[i] - target_t)
			if d < best_d - 0.001:
				best_d = d
				sum_cm = ea[i] * max_cm
				cnt = 1
			elif absf(d - best_d) <= 0.001:
				sum_cm += ea[i] * max_cm
				cnt += 1
		var cm := (sum_cm / float(cnt)) if cnt > 0 else 0.0
		pts.append({"x": target_t, "y": clampf(cm / 10.0, 0.0, 1.0)})
	return {"y_min": 0.0, "y_max": 1.0, "points": pts}


func get_part_default_params(pid: String) -> Dictionary:
	if _parts.has(pid):
		return (_parts[pid]["params"] as Dictionary).duplicate(true)
	return _default_part_params(pid)


func get_part_native_counts(pid: String) -> Dictionary:
	if not _parts.has(pid):
		return {}
	var solver: RefCounted = _parts[pid].get("native_solver", null)
	if solver == null:
		return {}
	var res: Variant = solver.call("read_spring_counts")
	return res if res is Dictionary else {}


func get_part_native_constraint_lines(pid: String, mode: int) -> PackedVector3Array:
	if not _parts.has(pid):
		return PackedVector3Array()
	var solver: RefCounted = _parts[pid].get("native_solver", null)
	if solver == null:
		return PackedVector3Array()
	return solver.call("read_constraint_lines", mode)


func get_part_native_spheres(pid: String) -> PackedVector4Array:
	if not _parts.has(pid):
		return PackedVector4Array()
	var solver: RefCounted = _parts[pid].get("native_solver", null)
	if solver == null:
		return PackedVector4Array()
	return solver.call("read_reference_spheres")


func _heat_color(a: float) -> Color:
	var t := clampf(a, 0.0, 1.0)
	if t < 0.5:
		return Color(1.0, t * 2.0, 0.14, 0.42)
	var u := (t - 0.5) * 2.0
	return Color(1.0 - u, 1.0, 0.14 + 0.86 * u, 0.42)


func _update_debug_overlays() -> void:
	_range_count = 0
	if _dbg_range_mm != null:
		_dbg_range_mm.visible_instance_count = 0
	if _dbg_range_mmi != null:
		_dbg_range_mmi.visible = false
	if _dbg_range_lines_mi != null:
		_dbg_range_lines_mi.visible = false
	if _dbg_range_dots_mi != null:
		_dbg_range_dots_mi.visible = false
	if _skeleton == null or not _active:
		_dbg_sim_mi.visible = false
		_dbg_bones_mi.visible = false
		if _dbg_bones_solid_mm != null:
			_dbg_bones_solid_mm.visible_instance_count = 0
		if _dbg_bones_solid_mmi != null:
			_dbg_bones_solid_mmi.visible = false
		_dbg_col_mi.visible = false
		_dbg_const_mi.visible = false
		_dbg_pts_mi.visible = false
		return

	var sk_xf := _skeleton.global_transform
	_dbg_sim_mi.global_transform = sk_xf
	_dbg_bones_mi.global_transform = sk_xf
	if _dbg_bones_solid_mmi != null:
		_dbg_bones_solid_mmi.global_transform = sk_xf
	_dbg_col_mi.global_transform = sk_xf
	_dbg_const_mi.global_transform = sk_xf
	_dbg_pts_mi.global_transform = sk_xf
	if _dbg_range_mmi != null:
		_dbg_range_mmi.global_transform = sk_xf
	if _dbg_range_lines_mi != null:
		_dbg_range_lines_mi.global_transform = sk_xf
	if _dbg_range_dots_mi != null:
		_dbg_range_dots_mi.global_transform = sk_xf

	var overlay_on := _graph_overlay_active and _debug_sim_mesh
	var ref_only := overlay_on and _graph_active_key == "reference_pose"
	var show_ranges := overlay_on and _graph_active_key in ["base", "reference_pose"]
	var show_base_pts := overlay_on and _graph_active_key == "base"

	# 1) SimMesh translucent alpha heatmap + crisp wireframe
	_dbg_sim_mi.visible = _debug_sim_mesh and not ref_only
	if _dbg_sim_mi.visible:
		_dbg_sim_imm.clear_surfaces()
		var drew_any := false
		for pid in _parts:
			var part: Dictionary = _parts[pid]
			var pos: PackedVector3Array = part["pos"]
			var idx: PackedInt32Array = part["indices"]
			var ea: PackedFloat32Array = part["eff_alpha"]
			var preview: Array = part.get("heat_preview", [])
			if not preview.is_empty():
				ea = ea.duplicate()
				var depth: PackedFloat32Array = part["depth_t"]
				for vi in ea.size():
					var x := clampf(depth[vi], 0.0, 1.0) * 32.0
					var lo := mini(floori(x), 31)
					ea[vi] = lerpf(float(preview[lo]), float(preview[lo + 1]), x - lo)
			if idx.size() < 3:
				continue
			var has_p_cuts := bool(part.get("has_cuts", false))
			var intact_e: Dictionary = part.get("intact_edge_set", {})
			var cut_v: PackedByteArray = part.get("cut_verts", PackedByteArray())
			drew_any = true
			_dbg_sim_imm.surface_begin(Mesh.PRIMITIVE_TRIANGLES)
			for t in range(0, idx.size() - 2, 3):
				var i0 := idx[t]
				var i1 := idx[t + 1]
				var i2 := idx[t + 2]
				if has_p_cuts:
					if cut_v[i0] != 0 or cut_v[i1] != 0 or cut_v[i2] != 0:
						continue
					if not intact_e.has(_edge_key(i0, i1)) or not intact_e.has(_edge_key(i1, i2)) or not intact_e.has(_edge_key(i2, i0)):
						continue
				for corner in [i0, i1, i2]:
					_dbg_sim_imm.surface_set_color(_heat_color(ea[corner]))
					_dbg_sim_imm.surface_add_vertex(pos[corner])
			_dbg_sim_imm.surface_end()

			var wire_col: Color = PART_WIRE_COLORS.get(pid, Color(0.9, 0.65, 1.0))
			_dbg_sim_imm.surface_begin(Mesh.PRIMITIVE_LINES)
			var quads: Array[Vector4i] = part["ribbon_quads"]
			if quads.is_empty() or bool(part["shared_grid"]):
				var s_dbg: Dictionary = part["spring_settings"]
				for ei in s_dbg["std_vertical_active"]:
					var lk_v: Array = part["std_vertical"][ei]
					_draw_sim_wire(pos[lk_v[0]], pos[lk_v[1]], wire_col)
				for ei in s_dbg["std_lateral_active"]:
					var lk_l: Array = part["std_lateral"][ei]
					_draw_sim_wire(pos[lk_l[0]], pos[lk_l[1]], wire_col)
			else:
				for quad in quads:
					if has_p_cuts and (cut_v[quad.x] != 0 or cut_v[quad.y] != 0 or cut_v[quad.z] != 0 or cut_v[quad.w] != 0 or not intact_e.has(_edge_key(quad.x, quad.z))):
						continue
					for corner in 4:
						_draw_sim_wire(pos[quad[corner]], pos[quad[(corner + 1) % 4]], wire_col)
			_dbg_sim_imm.surface_end()
		if not drew_any:
			_dbg_sim_mi.visible = false

	# 1b) Reference Pose 3D range spheres, tether lines & center/particle dots
	if show_ranges and _dbg_range_mm != null and _dbg_range_imm != null:
		var range_links := PackedVector3Array()
		var range_colors := PackedColorArray()
		var sk_inv := _safe_ortho_xf(sk_xf).affine_inverse()
		for pid in _parts:
			if _graph_focus_part != "all" and _graph_focus_part != str(pid):
				continue
			var part: Dictionary = _parts[pid]
			var solver: RefCounted = part.get("native_solver", null)
			if solver == null:
				continue
			var geom: PackedVector3Array = solver.call("read_constraint_lines", 1)
			for gi in range(0, geom.size() - 3, 4):
				var center := sk_inv * geom[gi]
				var particle := sk_inv * geom[gi + 1]
				var rad := geom[gi].distance_to((geom[gi + 2] + geom[gi + 3]) * 0.5)
				var rcol := _range_color(rad)
				range_links.append(center)
				range_links.append(particle)
				range_colors.append(rcol)
				if rad <= 0.000001:
					continue
				if _range_count == _dbg_range_mm.instance_count:
					var prev_buf := _dbg_range_mm.buffer
					_dbg_range_mm.instance_count = maxi(64, _range_count * 2)
					if _range_count > 0:
						prev_buf.resize(_dbg_range_mm.instance_count * 16)
						_dbg_range_mm.buffer = prev_buf
				_dbg_range_mm.set_instance_transform(_range_count, Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * rad), center))
				var base_a := 0.022 if _graph_active_key == "base" else 0.045
				var rad_fade := clampf(0.06 / maxf(rad, 0.06), 0.30, 1.0)
				_dbg_range_mm.set_instance_color(_range_count, Color(rcol.r, rcol.g, rcol.b, base_a * rad_fade))
				_range_count += 1
		if not range_links.is_empty():
			_dbg_range_mm.visible_instance_count = _range_count
			_dbg_range_mmi.visible = _range_count > 0
			_dbg_range_imm.clear_surfaces()
			_dbg_range_imm.surface_begin(Mesh.PRIMITIVE_LINES)
			for ri in range_colors.size():
				_dbg_range_imm.surface_set_color(range_colors[ri])
				_dbg_range_imm.surface_add_vertex(range_links[ri * 2])
				_dbg_range_imm.surface_set_color(range_colors[ri])
				_dbg_range_imm.surface_add_vertex(range_links[ri * 2 + 1])
			_dbg_range_imm.surface_end()
			_dbg_range_lines_mi.visible = true
			if ref_only and _dbg_range_dots_imm != null:
				_dbg_range_dots_imm.clear_surfaces()
				_dbg_range_dots_imm.surface_begin(Mesh.PRIMITIVE_POINTS)
				for ri in range_colors.size():
					_dbg_range_dots_imm.surface_set_color(Color.WHITE)
					_dbg_range_dots_imm.surface_add_vertex(range_links[ri * 2])
					_dbg_range_dots_imm.surface_set_color(range_colors[ri])
					_dbg_range_dots_imm.surface_add_vertex(range_links[ri * 2 + 1])
				_dbg_range_dots_imm.surface_end()
				_dbg_range_dots_mi.visible = true

	# 2) Body skeleton hierarchy + solid Blender-style octahedral cloth bone chains
	_dbg_bones_mi.visible = _debug_bones
	if not _debug_bones:
		if _dbg_bones_solid_mm != null:
			_dbg_bones_solid_mm.visible_instance_count = 0
		if _dbg_bones_solid_mmi != null:
			_dbg_bones_solid_mmi.visible = false
	else:
		var cam := get_viewport().get_camera_3d() if get_viewport() != null else null
		var sort_dir := Vector3.BACK
		if cam != null:
			var cam_fwd_w := -cam.global_transform.basis.z
			sort_dir = (_safe_ortho_xf(sk_xf).basis.inverse() * cam_fwd_w).normalized()
		var solid_bones: Array[Dictionary] = []

		_dbg_bones_imm.clear_surfaces()
		_dbg_bones_imm.surface_begin(Mesh.PRIMITIVE_LINES)
		for bi in _skeleton.get_bone_count():
			var pbi := _skeleton.get_bone_parent(bi)
			if pbi < 0:
				continue
			var bn := _skeleton.get_bone_name(bi)
			if bn.begins_with("Ez"):
				continue
			var a := _skeleton.get_bone_global_pose(pbi).origin
			var b := _skeleton.get_bone_global_pose(bi).origin
			_dbg_bones_imm.surface_set_color(BONE_BODY_COL)
			_dbg_bones_imm.surface_add_vertex(a)
			_dbg_bones_imm.surface_set_color(BONE_BODY_COL)
			_dbg_bones_imm.surface_add_vertex(b)
		for pid in _parts:
			var part: Dictionary = _parts[pid]
			var pos: PackedVector3Array = part["lod0_pos"] if int(part.get("lod_level", 0)) > 0 else part["pos"]
			var col: Color = PART_WIRE_COLORS.get(pid, Color(0.9, 0.65, 1.0))
			var root_pts: Array[Vector3] = []
			var chains_b: Array = part["lod0_chains"]
			for ci_b in chains_b.size():
				var ch: Dictionary = chains_b[ci_b]
				var b_list: Array = ch["bones"]
				var cut_r_b := get_chain_cut_row(str(pid), ci_b)
				for k in b_list.size():
					if cut_r_b >= 1 and k >= cut_r_b - 1:
						break
					var bi := int(b_list[k]["bi"])
					var bone_xf := _skeleton.get_bone_global_pose(bi)
					var p0 := bone_xf.origin
					if k == 0:
						root_pts.append(p0)
					var has_next := k + 1 < b_list.size() and (cut_r_b < 1 or (k + 1) < cut_r_b - 1)
					var p1: Vector3 = _skeleton.get_bone_global_pose(int(b_list[k + 1]["bi"])).origin if has_next else _row_center(pos, b_list[k]["tail_row"], p0)
					var seg := p1 - p0
					var seg_len := seg.length()
					if seg_len < 1e-5:
						continue
					var axis := seg / seg_len
					var bx := bone_xf.basis.x
					var u := bx - axis * bx.dot(axis)
					if u.length_squared() < 1e-6:
						var ref_v := Vector3.FORWARD if absf(axis.dot(Vector3.FORWARD)) < 0.90 else Vector3.RIGHT
						u = axis.cross(ref_v)
					u = u.normalized()
					var v := u.cross(axis).normalized()
					var r := clampf(seg_len * 0.14, 0.0030, 0.0076)
					solid_bones.append({
						"d": ((p0 + p1) * 0.5).dot(sort_dir),
						"xf": Transform3D(Basis(u, axis, v), p0),
						"col": Color(col.r, col.g, col.b, 0.92),
						"custom": Color(r, seg_len, 1.0 if k == 0 else 0.0, 0.0 if has_next else 1.0),
					})
			if bool(part.get("closed_loop", false)) and root_pts.size() >= 3:
				var ring_col := Color(1.0, 0.48, 0.26, 0.95)
				for ri_r in root_pts.size():
					var ra := root_pts[ri_r]
					var rb := root_pts[(ri_r + 1) % root_pts.size()]
					_dbg_bones_imm.surface_set_color(ring_col)
					_dbg_bones_imm.surface_add_vertex(ra)
					_dbg_bones_imm.surface_set_color(ring_col)
					_dbg_bones_imm.surface_add_vertex(rb)
		_dbg_bones_imm.surface_end()

		if _dbg_bones_solid_mm != null and _dbg_bones_solid_mmi != null:
			solid_bones.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["d"]) > float(b["d"]))
			var sb_count := solid_bones.size()
			if _dbg_bones_solid_mm.instance_count < sb_count:
				_dbg_bones_solid_mm.instance_count = maxi(256, sb_count)
			for i_sb in sb_count:
				var rec_sb: Dictionary = solid_bones[i_sb]
				_dbg_bones_solid_mm.set_instance_transform(i_sb, rec_sb["xf"] as Transform3D)
				_dbg_bones_solid_mm.set_instance_color(i_sb, rec_sb["col"] as Color)
				_dbg_bones_solid_mm.set_instance_custom_data(i_sb, rec_sb["custom"] as Color)
			_dbg_bones_solid_mm.visible_instance_count = sb_count
			_dbg_bones_solid_mmi.visible = sb_count > 0

	# 3) Live Eve-style colliders (3 spheres + 2 OBB boxes + 9 tapered capsules + ground plane grid)
	_dbg_col_mi.visible = _debug_colliders
	if _debug_colliders:
		_dbg_col_imm.clear_surfaces()
		_dbg_col_imm.surface_begin(Mesh.PRIMITIVE_LINES)
		var col_cap := Color(0.22, 0.96, 0.56, 0.85)
		var col_box := Color(0.28, 0.92, 1.0, 0.92)
		var col_leg := Color(0.38, 0.96, 0.68, 0.82)
		var box_edges := [
			[0, 1], [1, 3], [3, 2], [2, 0],
			[4, 5], [5, 7], [7, 6], [6, 4],
			[0, 4], [1, 5], [2, 6], [3, 7],
		]
		for c in _live_colliders:
			var ct := str(c["type"])
			var cid := str(c.get("id", ""))
			if ct == "sphere":
				var c_draw := col_box if cid.begins_with("bust") else col_cap
				_draw_sphere_wire(c["p0"], float(c.get("r_draw", c["r0"])), c_draw)
			elif ct == "box":
				var xf_w: Transform3D = c["xf"]
				var h: Vector3 = c.get("half_draw", c["half"])
				var corners: Array[Vector3] = []
				for sx in [-1.0, 1.0]:
					for sy in [-1.0, 1.0]:
						for sz in [-1.0, 1.0]:
							corners.append(xf_w * Vector3(sx * h.x, sy * h.y, sz * h.z))
				for e in box_edges:
					_dbg_col_imm.surface_set_color(col_box)
					_dbg_col_imm.surface_add_vertex(corners[int(e[0])])
					_dbg_col_imm.surface_set_color(col_box)
					_dbg_col_imm.surface_add_vertex(corners[int(e[1])])
			else:
				var c_draw := col_leg if cid.begins_with("leg") else col_cap
				_draw_tapered_capsule_wire(c["p0"], c["p1"], float(c.get("r0_draw", c["r0"])), float(c.get("r1_draw", c["r1"])), c_draw)

		if _ground_enabled:
			var y_g := _ground_y + 0.002
			var half_g := 0.78
			var divs := 8
			var step_g := (half_g * 2.0) / float(divs)
			var col_grid := Color(0.20, 0.94, 0.78, 0.62)
			var col_border := Color(0.32, 1.0, 0.84, 0.95)
			var col_norm := Color(0.45, 1.0, 0.88, 0.98)
			for gi in range(divs + 1):
				var off := -half_g + step_g * float(gi)
				var lc := col_border if (gi == 0 or gi == divs) else col_grid
				_dbg_col_imm.surface_set_color(lc); _dbg_col_imm.surface_add_vertex(Vector3(-half_g, y_g, off))
				_dbg_col_imm.surface_set_color(lc); _dbg_col_imm.surface_add_vertex(Vector3(half_g, y_g, off))
				_dbg_col_imm.surface_set_color(lc); _dbg_col_imm.surface_add_vertex(Vector3(off, y_g, -half_g))
				_dbg_col_imm.surface_set_color(lc); _dbg_col_imm.surface_add_vertex(Vector3(off, y_g, half_g))
			_dbg_col_imm.surface_set_color(col_norm); _dbg_col_imm.surface_add_vertex(Vector3(-0.08, y_g, 0.0))
			_dbg_col_imm.surface_set_color(col_norm); _dbg_col_imm.surface_add_vertex(Vector3(0.08, y_g, 0.0))
			_dbg_col_imm.surface_set_color(col_norm); _dbg_col_imm.surface_add_vertex(Vector3(0.0, y_g, -0.08))
			_dbg_col_imm.surface_set_color(col_norm); _dbg_col_imm.surface_add_vertex(Vector3(0.0, y_g, 0.08))
			var tip := Vector3(0.0, y_g + 0.14, 0.0)
			_dbg_col_imm.surface_set_color(col_norm); _dbg_col_imm.surface_add_vertex(Vector3(0.0, y_g, 0.0))
			_dbg_col_imm.surface_set_color(col_norm); _dbg_col_imm.surface_add_vertex(tip)
			for hp in [Vector3(0.025, -0.035, 0.0), Vector3(-0.025, -0.035, 0.0), Vector3(0.0, -0.035, 0.025), Vector3(0.0, -0.035, -0.025)]:
				_dbg_col_imm.surface_set_color(col_norm); _dbg_col_imm.surface_add_vertex(tip)
				_dbg_col_imm.surface_set_color(col_norm); _dbg_col_imm.surface_add_vertex(tip + hp)
		_dbg_col_imm.surface_end()

	# 4) Constraint visualization matching Cutting Lab modes 1..4
	_dbg_const_mi.visible = _constraint_mode > 0
	if _constraint_mode > 0:
		_dbg_const_imm.clear_surfaces()
		var c_col: Color = CONSTRAINT_COLORS[clampi(_constraint_mode, 0, 4)]
		var drew_c := false
		for pid in _parts:
			var part: Dictionary = _parts[pid]
			var pos: PackedVector3Array = part["pos"]
			var tgts: PackedVector3Array = part["targets"]
			var ea: PackedFloat32Array = part["eff_alpha"]
			var anchor_bi := int(part["anchor_bi"])
			var anchor_g := _skeleton.get_bone_global_pose(anchor_bi)
			var anchor_delta := anchor_g * _skeleton.get_bone_global_rest(anchor_bi).affine_inverse()
			var max_tr := float(part["max_travel_m"])
			var ref_s: PackedVector3Array = (part["spring_settings"] as Dictionary)["reference_pose"]
			var s_dbg: Dictionary = part["spring_settings"]
			var has_p_cuts := bool(part.get("has_cuts", false))
			var cut_v: PackedByteArray = part.get("cut_verts", PackedByteArray())
			var backstops: PackedVector3Array = part.backstop_normals
			var authored_n := (anchor_delta.basis * (part.outward as Vector3)).normalized()
			if _constraint_mode == 1:
				# 레퍼런스 포즈: tether from animated target -> live particle + max range tick
				for i in pos.size():
					if ea[i] <= PIN_EPSILON or (has_p_cuts and cut_v[i] != 0):
						continue
					if not drew_c:
						_dbg_const_imm.surface_begin(Mesh.PRIMITIVE_LINES)
						drew_c = true
					var d := pos[i] - tgts[i]
					var dir := d.normalized() if d.length_squared() > 1e-8 else (tgts[i] - anchor_g.origin).normalized()
					if dir.length_squared() < 1e-6:
						dir = Vector3.BACK
					var cap_r := ea[i] * max_tr * ref_s[i].x
					if ref_s[i].y >= 0.0:
						cap_r = minf(cap_r, ref_s[i].y * 0.01)
					var tick_end := tgts[i] + dir * clampf(cap_r, 0.008, 0.045)
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(tgts[i])
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(pos[i] if d.length_squared() > 1e-6 else tick_end)
			elif _constraint_mode == 2:
				# 미니멈 노멀: outward backstop normal segment + stop cap
				for i in pos.size():
					if ea[i] <= PIN_EPSILON or (has_p_cuts and cut_v[i] != 0):
						continue
					if not drew_c:
						_dbg_const_imm.surface_begin(Mesh.PRIMITIVE_LINES)
						drew_c = true
					var n := Vector3.ZERO
					if not backstops.is_empty() and i < backstops.size():
						n = (anchor_delta.basis * backstops[i]).normalized()
					elif not authored_n.is_zero_approx():
						n = authored_n
					else:
						n = pos[i] - anchor_g.origin
						n.y = 0.0
						n = n.normalized() if n.length_squared() > 1e-6 else Vector3.BACK
					var end_p := pos[i] + n * 0.032
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(pos[i])
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(end_p)
					var perp := n.cross(Vector3.UP)
					if perp.length_squared() < 1e-6:
						perp = n.cross(Vector3.RIGHT)
					perp = perp.normalized() * 0.006
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(end_p - perp)
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(end_p + perp)
			elif _constraint_mode == 3:
				# 스트레치 스프링: active vertical + lateral + shear + root stretch tethers
				for arr_key in ["std_vertical", "std_lateral", "std_shear", "stretch_links"]:
					for ei in s_dbg[arr_key + "_active"]:
						var link: Array = part[arr_key][ei]
						if not drew_c:
							_dbg_const_imm.surface_begin(Mesh.PRIMITIVE_LINES)
							drew_c = true
						var a := int(link[0])
						var b := int(link[1])
						_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(pos[a])
						_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(pos[b])
			elif _constraint_mode == 4:
				# 밴드 스프링: active 2-hop bend links + triangle hinge opposing pairs
				for ei in s_dbg["bend_links_active"]:
					var link: Array = part["bend_links"][ei]
					if not drew_c:
						_dbg_const_imm.surface_begin(Mesh.PRIMITIVE_LINES)
						drew_c = true
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(pos[int(link[0])])
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(pos[int(link[1])])
				for hi in s_dbg["bend_hinges_active"]:
					var h: Vector4i = part["bend_hinges"][hi]
					if not drew_c:
						_dbg_const_imm.surface_begin(Mesh.PRIMITIVE_LINES)
						drew_c = true
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(pos[h.z])
					_dbg_const_imm.surface_set_color(c_col); _dbg_const_imm.surface_add_vertex(pos[h.w])
		if drew_c:
			_dbg_const_imm.surface_end()
		else:
			_dbg_const_mi.visible = false

	# 5) Active-LOD particle state dots (pinned / active / colliding)
	_dbg_pts_mi.visible = _debug_particles or show_base_pts
	if _dbg_pts_mi.visible:
		_dbg_pts_imm.clear_surfaces()
		var drew_p := false
		for pid in _parts:
			if show_base_pts and not _debug_particles and _graph_focus_part != "all" and _graph_focus_part != str(pid):
				continue
			var part: Dictionary = _parts[pid]
			var pos: PackedVector3Array = part["pos"]
			var ea: PackedFloat32Array = part["eff_alpha"]
			var cm: PackedByteArray = part["contact_mask"]
			var nstates: PackedByteArray = part.get("native_states", PackedByteArray())
			var has_p_cuts := bool(part.get("has_cuts", false))
			var cut_v: PackedByteArray = part.get("cut_verts", PackedByteArray())
			if pos.is_empty():
				continue
			for i in pos.size():
				if has_p_cuts and cut_v[i] != 0:
					continue
				if not drew_p:
					_dbg_pts_imm.surface_begin(Mesh.PRIMITIVE_POINTS)
					drew_p = true
				var pcol: Color
				if i < nstates.size():
					var st := int(nstates[i])
					pcol = PT_PINNED if st == 0 else (PT_COLLIDING if st == 2 else PT_ACTIVE)
				else:
					pcol = PT_PINNED if ea[i] <= PIN_EPSILON else (PT_COLLIDING if (i < cm.size() and cm[i] != 0) else PT_ACTIVE)
				_dbg_pts_imm.surface_set_color(pcol)
				_dbg_pts_imm.surface_add_vertex(pos[i])
		if drew_p:
			_dbg_pts_imm.surface_end()
		else:
			_dbg_pts_mi.visible = false


func _draw_sim_wire(p0: Vector3, p1: Vector3, color: Color) -> void:
	_dbg_sim_imm.surface_set_color(color)
	_dbg_sim_imm.surface_add_vertex(p0)
	_dbg_sim_imm.surface_set_color(color)
	_dbg_sim_imm.surface_add_vertex(p1)


func _push_outward_tri(
	verts: PackedVector3Array,
	norms: PackedVector3Array,
	uvs: PackedVector2Array,
	uv2s: PackedVector2Array,
	a: Vector3,
	b: Vector3,
	c: Vector3,
	centroid: Vector3,
	uv2_tag: Vector2,
	smooth_sphere: bool
) -> void:
	var n := (c - a).cross(b - a)
	if n.length_squared() < 1e-12:
		return
	n = n.normalized()
	var bb := b
	var cc := c
	if n.dot(((a + bb + cc) / 3.0) - centroid) < 0.0:
		var tmp := bb
		bb = cc
		cc = tmp
		n = -n
	verts.append(a)
	verts.append(bb)
	verts.append(cc)
	if smooth_sphere:
		norms.append((a - centroid).normalized())
		norms.append((bb - centroid).normalized())
		norms.append((cc - centroid).normalized())
		uvs.append(Vector2(0.5, 0.5))
		uvs.append(Vector2(0.5, 0.5))
		uvs.append(Vector2(0.5, 0.5))
	else:
		norms.append(n)
		norms.append(n)
		norms.append(n)
		uvs.append(Vector2(1.0, 0.0))
		uvs.append(Vector2(0.0, 1.0))
		uvs.append(Vector2(0.0, 0.0))
	uv2s.append(uv2_tag)
	uv2s.append(uv2_tag)
	uv2s.append(uv2_tag)


func _make_blender_octa_bone_mesh() -> ArrayMesh:
	var verts := PackedVector3Array()
	var norms := PackedVector3Array()
	var uvs := PackedVector2Array()
	var uv2s := PackedVector2Array()

	# Part A: Blender octahedral prism (head at 0, tail at +Y=1, 45-deg collar at y=0.14)
	var h_pt := Vector3(0.0, 0.0, 0.0)
	var t_pt := Vector3(0.0, 1.0, 0.0)
	var s := 0.70710678
	var ring: Array[Vector3] = [
		Vector3(s, 0.14, s),
		Vector3(s, 0.14, -s),
		Vector3(-s, 0.14, -s),
		Vector3(-s, 0.14, s),
	]
	var octa_center := Vector3(0.0, 0.25, 0.0)
	for i in 4:
		var c0: Vector3 = ring[i]
		var c1: Vector3 = ring[(i + 1) % 4]
		_push_outward_tri(verts, norms, uvs, uv2s, h_pt, c0, c1, octa_center, Vector2(0.0, 0.0), false)
		_push_outward_tri(verts, norms, uvs, uv2s, c0, t_pt, c1, octa_center, Vector2(0.0, 0.0), false)

	# Part B: Unit UV spheres for head joint (uv2=(1,0)) and leaf tail tip (uv2=(1,1))
	var rings := 4
	var segs := 8
	for uv2_tag in [Vector2(1.0, 0.0), Vector2(1.0, 1.0)]:
		for ri in rings:
			var p0 := PI * float(ri) / float(rings)
			var p1 := PI * float(ri + 1) / float(rings)
			for si in segs:
				var a0 := TAU * float(si) / float(segs)
				var a1 := TAU * float(si + 1) / float(segs)
				var v00 := Vector3(sin(p0) * cos(a0), cos(p0), sin(p0) * sin(a0))
				var v01 := Vector3(sin(p0) * cos(a1), cos(p0), sin(p0) * sin(a1))
				var v10 := Vector3(sin(p1) * cos(a0), cos(p1), sin(p1) * sin(a0))
				var v11 := Vector3(sin(p1) * cos(a1), cos(p1), sin(p1) * sin(a1))
				if ri > 0:
					_push_outward_tri(verts, norms, uvs, uv2s, v00, v10, v11, Vector3.ZERO, uv2_tag, true)
				if ri < rings - 1:
					_push_outward_tri(verts, norms, uvs, uv2s, v00, v11, v01, Vector3.ZERO, uv2_tag, true)

	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	arrays[Mesh.ARRAY_NORMAL] = norms
	arrays[Mesh.ARRAY_TEX_UV] = uvs
	arrays[Mesh.ARRAY_TEX_UV2] = uv2s
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


func _make_blender_bone_material() -> ShaderMaterial:
	var sh := Shader.new()
	sh.code = """shader_type spatial;
render_mode unshaded, cull_back, depth_test_disabled, blend_mix;

varying vec3 v_view_n;
varying vec3 v_bary;
varying float v_kind;
varying float v_is_root;
varying float v_is_tail;

void vertex() {
	float r = INSTANCE_CUSTOM.r;
	float seg_len = INSTANCE_CUSTOM.g;
	v_is_root = INSTANCE_CUSTOM.b;
	float is_leaf = INSTANCE_CUSTOM.a;
	v_kind = UV2.x;
	v_is_tail = UV2.y;
	v_bary = vec3(UV.x, UV.y, 1.0 - UV.x - UV.y);

	vec3 pos = VERTEX;
	if (v_kind < 0.5) {
		pos = vec3(pos.x * r, pos.y * seg_len, pos.z * r);
	} else {
		float rb = min(r * 0.46, seg_len * 0.22);
		if (v_is_tail < 0.5) {
			float root_scale = mix(1.0, 1.26, step(0.5, v_is_root));
			pos = pos * (rb * root_scale);
		} else {
			pos = vec3(0.0, seg_len, 0.0) + pos * (rb * 0.78 * step(0.5, is_leaf));
		}
	}
	VERTEX = pos;
	v_view_n = normalize((MODELVIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	vec3 view_dir = normalize(-VERTEX);
	vec3 fn;
	if (v_kind < 0.5) {
		vec3 raw_n = cross(dFdx(VERTEX), dFdy(VERTEX));
		float n_len = length(raw_n);
		fn = (n_len > 1e-6) ? (raw_n / n_len) : normalize(v_view_n);
		if (dot(fn, view_dir) < 0.0) {
			fn = -fn;
		}
	} else {
		fn = normalize(v_view_n);
	}

	vec3 l1 = normalize(vec3(0.38, 0.72, 0.58));
	vec3 l2 = normalize(vec3(-0.62, -0.20, 0.76));
	float diff1 = max(dot(fn, l1), 0.0);
	float diff2 = max(dot(fn, l2), 0.0);
	float hemi = 0.5 + 0.5 * fn.y;
	vec3 half_v = normalize(l1 + view_dir);
	float spec = pow(max(dot(fn, half_v), 0.0), 26.0) * 0.24;
	float shade = 0.36 + 0.50 * diff1 + 0.16 * diff2 + 0.08 * hemi;

	vec3 base_col = COLOR.rgb;
	float out_alpha = COLOR.a;
	if (v_kind >= 0.5) {
		if (v_is_tail < 0.5 && v_is_root > 0.5) {
			base_col = vec3(1.0, 0.44, 0.18);
			out_alpha = 0.96;
		} else {
			base_col = mix(base_col, vec3(0.95, 0.98, 1.0), 0.35);
			out_alpha = 0.95;
		}
	}

	vec3 lit = base_col * shade + vec3(spec);
	if (v_kind < 0.5) {
		vec3 fw = max(fwidth(v_bary), vec3(0.0001));
		vec3 edge_a = smoothstep(vec3(0.0), fw * 1.35, v_bary);
		float edge = min(edge_a.x, min(edge_a.y, edge_a.z));
		vec3 edge_col = mix(vec3(0.05, 0.08, 0.13), base_col * 0.24, 0.45);
		lit = mix(edge_col, lit, edge);
	}
	ALBEDO = lit;
	ALPHA = out_alpha;
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = sh
	mat.render_priority = 6
	return mat


func _draw_tapered_capsule_wire(wa: Vector3, wb: Vector3, ra: float, rb: float, col: Color) -> void:
	var axis := wb - wa
	if axis.length_squared() < 1e-8:
		_draw_sphere_wire(wa, maxf(ra, rb), col)
		return
	axis = axis.normalized()
	var ref_up := Vector3.UP if absf(axis.dot(Vector3.UP)) < 0.92 else Vector3.RIGHT
	var u := axis.cross(ref_up).normalized()
	var v := axis.cross(u).normalized()
	for dir_u in [u, -u, v, -v]:
		_dbg_col_imm.surface_set_color(col); _dbg_col_imm.surface_add_vertex(wa + dir_u * ra)
		_dbg_col_imm.surface_set_color(col); _dbg_col_imm.surface_add_vertex(wb + dir_u * rb)
	var segs := 14
	for pair in [[wa, ra, -axis], [wb, rb, axis]]:
		var c: Vector3 = pair[0]
		var rad := float(pair[1])
		var cap_dir: Vector3 = pair[2]
		for s in segs:
			var a0 := TAU * float(s) / float(segs)
			var a1 := TAU * float(s + 1) / float(segs)
			_dbg_col_imm.surface_set_color(col); _dbg_col_imm.surface_add_vertex(c + (u * cos(a0) + v * sin(a0)) * rad)
			_dbg_col_imm.surface_set_color(col); _dbg_col_imm.surface_add_vertex(c + (u * cos(a1) + v * sin(a1)) * rad)
		for side_vec in [u, v]:
			for s in 6:
				var a0 := PI * float(s) / 6.0
				var a1 := PI * float(s + 1) / 6.0
				_dbg_col_imm.surface_set_color(col); _dbg_col_imm.surface_add_vertex(c + (side_vec * cos(a0) + cap_dir * sin(a0)) * rad)
				_dbg_col_imm.surface_set_color(col); _dbg_col_imm.surface_add_vertex(c + (side_vec * cos(a1) + cap_dir * sin(a1)) * rad)


func _draw_sphere_wire(center_w: Vector3, rad: float, col: Color) -> void:
	var segs := 16
	for axes in [[Vector3.RIGHT, Vector3.UP], [Vector3.RIGHT, Vector3.BACK], [Vector3.UP, Vector3.BACK]]:
		var ax0: Vector3 = axes[0]
		var ax1: Vector3 = axes[1]
		for s in segs:
			var a0 := TAU * float(s) / float(segs)
			var a1 := TAU * float(s + 1) / float(segs)
			_dbg_col_imm.surface_set_color(col); _dbg_col_imm.surface_add_vertex(center_w + (ax0 * cos(a0) + ax1 * sin(a0)) * rad)
			_dbg_col_imm.surface_set_color(col); _dbg_col_imm.surface_add_vertex(center_w + (ax0 * cos(a1) + ax1 * sin(a1)) * rad)


# --- Additive interactive Cartoon Lab hooks (safe no-ops when unused) ---

func get_part_ids() -> PackedStringArray:
	var out := PackedStringArray()
	for pid in _parts.keys():
		out.append(str(pid))
	return out


func get_chain_count(part_id: String) -> int:
	if not _parts.has(part_id):
		return 0
	return (_parts[part_id]["lod0_chains"] as Array).size()


func get_chain_bone_names(part_id: String, chain_idx: int) -> PackedStringArray:
	var out := PackedStringArray()
	if not _parts.has(part_id):
		return out
	var chains: Array = _parts[part_id]["lod0_chains"]
	if chain_idx < 0 or chain_idx >= chains.size():
		return out
	for bd: Dictionary in chains[chain_idx]["bones"]:
		out.append(str(bd["name"]))
	return out


func get_chain_cut_row(part_id: String, chain_idx: int) -> int:
	return int(_chain_cut_rows.get(part_id + ":" + str(chain_idx), -1))


func get_live_chain_world_points(part_id: String, chain_idx: int) -> PackedVector3Array:
	var out := PackedVector3Array()
	if not _parts.has(part_id) or _skeleton == null:
		return out
	var part: Dictionary = _parts[part_id]
	var chains: Array = part["lod0_chains"]
	if chain_idx < 0 or chain_idx >= chains.size():
		return out
	var rows: Array = chains[chain_idx]["rows"]
	var cut_r := get_chain_cut_row(part_id, chain_idx)
	var limit := rows.size() if cut_r < 0 else clampi(cut_r, 1, rows.size())
	var pos: PackedVector3Array = part["lod0_pos"] if int(part.get("lod_level", 0)) > 0 else part["pos"]
	var sk_xf := _skeleton.global_transform
	for ri in limit:
		var rw: Vector2i = rows[ri]
		out.append(sk_xf * _row_center(pos, rw, Vector3.ZERO))
	return out


func _refresh_cut_state(part: Dictionary) -> void:
	var pid_str := str(part["id"])
	var chains_c: Array = part["chains"]
	var depth_t: PackedFloat32Array = part["depth_t"]
	var n_verts := depth_t.size()
	var cut_verts := PackedByteArray()
	cut_verts.resize(n_verts)
	cut_verts.fill(0)
	var chain_cut_eff := PackedInt32Array()
	chain_cut_eff.resize(chains_c.size())
	chain_cut_eff.fill(-1)
	var has_part_cuts := false
	for ci_c in chains_c.size():
		var ch: Dictionary = chains_c[ci_c]
		var span_v: Array = ch.get("orig_col_span", [int(ch.get("orig_ci", ci_c))])
		var cut_r_orig := -1
		for ocv in span_v:
			var ck := pid_str + ":" + str(int(ocv))
			if _chain_cut_rows.has(ck):
				var rv := int(_chain_cut_rows[ck])
				if rv >= 1 and (cut_r_orig < 0 or rv < cut_r_orig):
					cut_r_orig = rv
		if cut_r_orig < 1:
			continue
		var rows_c: Array = ch["rows"]
		var cut_r := -1
		if ch.has("kept_rows"):
			var kept_r: Array = ch["kept_rows"]
			for kr in range(1, kept_r.size()):
				if int(kept_r[kr]) >= cut_r_orig:
					cut_r = kr
					break
		else:
			var orig_ci_c := int(ch.get("orig_ci", ci_c))
			var orig_n: int = (part["lod0_chains"][orig_ci_c]["rows"] as Array).size()
			cut_r = clampi(roundi(float(cut_r_orig) * float(rows_c.size() - 1) / float(maxi(1, orig_n - 1))), 1, rows_c.size())
		if cut_r >= 1 and cut_r < rows_c.size():
			chain_cut_eff[ci_c] = cut_r
			has_part_cuts = true

	var intact_edge_set := {}
	var cut_h_bend_edges := {}
	var active_panel_edges: Array[Vector2i] = []
	if has_part_cuts:
		var intact_vert := PackedByteArray()
		intact_vert.resize(n_verts)
		intact_vert.fill(0)
		for ci_c in chains_c.size():
			var rows_c: Array = chains_c[ci_c]["rows"]
			var cut_r := int(chain_cut_eff[ci_c])
			for kr in range(rows_c.size() - 1):
				var is_cut_seg := (cut_r >= 1 and (kr + 1) >= cut_r)
				if is_cut_seg:
					continue
				var r0: Vector2i = rows_c[kr]
				var r1: Vector2i = rows_c[kr + 1]
				for vi in [r0.x, r0.y, r1.x, r1.y]:
					if vi >= 0 and vi < n_verts:
						intact_vert[vi] = 1
				var pairs := [[r0.x, r1.x], [r0.y, r1.y], [r0.x, r0.y], [r1.x, r1.y], [r0.x, r1.y], [r0.y, r1.x]]
				for pr in pairs:
					var pa := int(pr[0])
					var pb := int(pr[1])
					if pa >= 0 and pb >= 0 and pa != pb:
						intact_edge_set[_edge_key(pa, pb)] = true
		for vi in n_verts:
			if intact_vert[vi] == 0 and depth_t[vi] > 0.0:
				cut_verts[vi] = 1
		var src_pe: Array[Vector2i] = part["panel_edges"]
		for edge in src_pe:
			if cut_verts[edge.x] == 0 and cut_verts[edge.y] == 0 and intact_edge_set.has(edge):
				active_panel_edges.append(edge)
		if bool(part["shared_grid"]) and bool(part["closed_loop"]):
			var n_c := chains_c.size()
			for ci_c in n_c:
				var cut_r := int(chain_cut_eff[ci_c])
				if cut_r < 1:
					continue
				for cross_ci in [ci_c, (ci_c - 1 + n_c) % n_c]:
					var c_a: Array = chains_c[cross_ci]["rows"]
					var c_b: Array = chains_c[(cross_ci + 2) % n_c]["rows"]
					for kr in range(cut_r, mini(c_a.size(), c_b.size())):
						var va := (c_a[kr] as Vector2i).x
						var vb := (c_b[kr] as Vector2i).x
						if va >= 0 and vb >= 0:
							cut_h_bend_edges[_edge_key(va, vb)] = true
						var vay := (c_a[kr] as Vector2i).y
						var vby := (c_b[kr] as Vector2i).y
						if vay >= 0 and vby >= 0:
							cut_h_bend_edges[_edge_key(vay, vby)] = true
	else:
		active_panel_edges = part["panel_edges"]

	part["has_cuts"] = has_part_cuts
	part["cut_verts"] = cut_verts
	part["intact_edge_set"] = intact_edge_set
	part["chain_cut_eff"] = chain_cut_eff
	part["cut_h_bend_edges"] = cut_h_bend_edges
	part["active_panel_edges"] = active_panel_edges
	part["native_dirty_configure"] = true


func set_chain_cut_row(part_id: String, chain_idx: int, cut_row: int) -> void:
	if not _parts.has(part_id):
		return
	var part: Dictionary = _parts[part_id]
	var chains: Array = part["lod0_chains"]
	if chain_idx < 0 or chain_idx >= chains.size():
		return
	var rows: Array = chains[chain_idx]["rows"]
	var key := part_id + ":" + str(chain_idx)
	if cut_row < 0 or cut_row >= rows.size():
		_chain_cut_rows.erase(key)
	else:
		_chain_cut_rows[key] = maxi(1, cut_row)
	_refresh_cut_state(part)
	_refresh_spring_settings(part)
	# Damp the freshly exposed cut boundary row so it settles cleanly without impulse snap
	var pos: PackedVector3Array = part["pos"]
	var prev: PackedVector3Array = part["prev"]
	var chain_cut_eff: PackedInt32Array = part.get("chain_cut_eff", PackedInt32Array())
	var act_chains: Array = part["chains"]
	for ci_c in act_chains.size():
		if ci_c >= chain_cut_eff.size():
			continue
		var eff_r := int(chain_cut_eff[ci_c])
		if eff_r >= 1 and eff_r <= (act_chains[ci_c]["rows"] as Array).size():
			var b_row: Vector2i = act_chains[ci_c]["rows"][eff_r - 1]
			if b_row.x >= 0 and b_row.x < prev.size():
				prev[b_row.x] = pos[b_row.x]
			if b_row.y >= 0 and b_row.y < prev.size():
				prev[b_row.y] = pos[b_row.y]
	part["prev"] = prev
	_update_debug_overlays()


func reset_cuts() -> void:
	_chain_cut_rows.clear()
	for pid in _parts:
		var part: Dictionary = _parts[pid]
		_refresh_cut_state(part)
		_refresh_spring_settings(part)
	_update_debug_overlays()


func set_chain_pull(part_id: String, chain_idx: int, row_idx: int, world_offset: Vector3, strength: float) -> void:
	if _skeleton == null or not _parts.has(part_id):
		return
	var key := part_id + ":" + str(chain_idx)
	if strength <= 0.001 or world_offset.length_squared() < 1e-10:
		_chain_pull.erase(key)
		return
	var sk_inv_basis := _skeleton.global_transform.basis.orthonormalized().transposed()
	_chain_pull[key] = {
		"row": maxi(1, row_idx),
		"offset_sk": sk_inv_basis * world_offset,
		"strength": clampf(strength, 0.0, 1.0),
	}


func clear_pull() -> void:
	_chain_pull.clear()


func set_chain_wetness(part_id: String, chain_idx: int, wetness: float) -> void:
	var key := part_id + ":" + str(chain_idx)
	var w := clampf(wetness, 0.0, 1.0)
	if w <= 0.001:
		_chain_wetness.erase(key)
	else:
		_chain_wetness[key] = w


func clear_wetness() -> void:
	_chain_wetness.clear()


func get_collider_debug_enabled() -> bool:
	return _debug_colliders


func set_collider_debug_enabled(enabled: bool) -> void:
	_debug_colliders = enabled
	_debug_sim_mesh = enabled
	_update_debug_overlays()


func set_cloth_slomo(rate: float) -> void:
	_cloth_slomo = clampf(rate, 0.05, 1.0)


func get_cloth_slomo() -> float:
	return _cloth_slomo


func set_constraint_mode(mode: int) -> void:
	_constraint_mode = clampi(mode, 0, 4)
	_update_debug_overlays()


func get_constraint_mode() -> int:
	return _constraint_mode


func eval_curve_samples(curve: Dictionary, count := 33, invert := true) -> Array:
	var n := maxi(2, count)
	var out: Array = []
	var points := _curve_points(curve)
	if points.size() < 3:
		for i in n:
			var t := float(i) / float(n - 1)
			out.append(t if invert else 1.0 - t)
		return out
	var slopes := _curve_slopes(points)
	for i in n:
		var t := float(i) / float(n - 1)
		var y := clampf(_eval_alpha_curve(t, points, slopes), 0.0, 1.0)
		out.append(1.0 - y if invert else y)
	return out


func get_part_curves() -> Dictionary:
	var out := {}
	for pid in _parts:
		var part: Dictionary = _parts[pid]
		out[str(pid)] = {
			"alphaCurve": (part["alpha_curve"] as Dictionary).duplicate(true),
			"paramCurves": (part["param_curves"] as Dictionary).duplicate(true),
		}
	return out


func get_lod_level() -> int:
	return _lod_level


func get_lod_particle_counts() -> Array:
	var out := [0, 0, 0]
	for pid in _parts:
		var part: Dictionary = _parts[pid]
		for lv in 3:
			var snap: Dictionary = _get_or_build_lod_snapshot(part, lv)
			out[lv] += int(snap.get("vert_count", 0))
	return out


func set_lod_level(level: int) -> bool:
	var lv := clampi(level, 0, 2)
	if not _active:
		_lod_level = lv
		return true
	_lod_level = lv
	for pid in _parts:
		var part: Dictionary = _parts[pid]
		var snap := _get_or_build_lod_snapshot(part, lv)
		part["lod_level"] = lv
		part["rest_local"] = snap["rest_local"]
		part["indices"] = snap["indices"]
		part["ribbon_quads"] = snap["ribbon_quads"]
		part["base_alpha"] = snap["base_alpha"]
		part["depth_t"] = snap["depth_t"]
		part["chains"] = snap["chains"]
		part["std_vertical"] = snap["std_vertical"]
		part["std_lateral"] = snap["std_lateral"]
		part["std_shear"] = snap["std_shear"]
		part["bend_links"] = snap["bend_links"]
		part["chain_bend_links"] = snap["chain_bend_links"]
		part["span_midpoints"] = snap["span_midpoints"]
		part["bend_hinges"] = snap["bend_hinges"]
		part["stretch_links"] = snap["stretch_links"]
		part["stitch_links"] = snap["stitch_links"]
		part["panel_edges"] = snap["panel_edges"]
		part["head_r_rest"] = snap.get("head_r_rest", PackedFloat32Array())
		part["backstop_normals"] = snap["backstop_normals"]
		part["edge_collide"] = bool(snap["edge_collide"])
		part["vert_count"] = int(snap["vert_count"])
		part["tri_count"] = int(snap["tri_count"])
		part["chain_count"] = int(snap["chain_count"])
		var pr: Dictionary = part["params"]
		pr["substeps"] = int(snap["substeps"])
		pr["iterations"] = int(snap["iterations"])
		pr["enable_bend"] = bool(snap["enable_bend"])
		part["lod_interp"] = snap.get("lod_interp", {})
		var nv := int(snap["vert_count"])
		var anchor_bi := int(part["anchor_bi"])
		var anchor_delta := _skeleton.get_bone_global_pose(anchor_bi) * _skeleton.get_bone_global_rest(anchor_bi).affine_inverse()
		var rest_l: PackedVector3Array = snap["rest_local"]
		var pos := PackedVector3Array()
		pos.resize(nv)
		for i in nv:
			pos[i] = anchor_delta * rest_l[i]
		part["pos"] = pos
		part["prev"] = pos.duplicate()
		part["targets"] = pos.duplicate()
		var ea0 := PackedFloat32Array()
		ea0.resize(nv)
		ea0.fill(1.0)
		part["eff_alpha"] = ea0
		var cm := PackedByteArray()
		cm.resize(nv)
		cm.fill(0)
		part["contact_mask"] = cm
		part["native_states"] = PackedByteArray()
		part["fresh_pose"] = true
		part["step_accum"] = 0.0
		part["native_dirty_configure"] = true
		_refresh_cut_state(part)
		_refresh_spring_settings(part)
		_refresh_part_alpha(part)
		if lv == 0:
			part["lod0_pos"] = part["pos"]
			part["lod0_eff_alpha"] = part["eff_alpha"]
		else:
			_reconstruct_lod0_pos(part, anchor_delta)
		_apply_part_bones(part)
	_skeleton.force_update_all_bone_transforms()
	_update_live_colliders(0.0)
	_update_debug_overlays()
	return true


func _pick_lod_rows(n_rows: int, stride: int) -> Array[int]:
	var out: Array[int] = []
	if n_rows <= 3:
		for r in n_rows:
			out.append(r)
		return out
	if stride >= 99:
		return [0, n_rows / 2, n_rows - 1]
	if stride <= 1:
		for r in n_rows:
			out.append(r)
		return out
	var r := 0
	while r < n_rows:
		out.append(r)
		r += stride
	if out[-1] != n_rows - 1:
		out.append(n_rows - 1)
	if out.size() < 3:
		out.insert(1, n_rows / 2)
	return out


func _get_or_build_lod_snapshot(part: Dictionary, lv: int) -> Dictionary:
	var cache: Dictionary = part["lod_cache"]
	if cache.has(lv):
		return cache[lv]
	var lod0: Dictionary = part["lod0_snapshot"]
	var profs: Dictionary = _spec.get("lodProfiles", {})
	var prof: Dictionary = profs.get(str(lv), {})
	var pid := str(part["id"])
	var shared_grid := bool(part["shared_grid"])
	var closed_loop := bool(part["closed_loop"])
	var orig_chains: Array = lod0["chains"]
	var orig_rest: PackedVector3Array = lod0["rest_local"]
	var orig_alpha: PackedFloat32Array = lod0["base_alpha"]
	var orig_depth: PackedFloat32Array = lod0["depth_t"]
	var orig_bsn: PackedVector3Array = lod0["backstop_normals"]
	var orig_head_r: PackedFloat32Array = lod0.get("head_r_rest", PackedFloat32Array())

	var sub_base := int(lod0["substeps"])
	var it_base := int(lod0["iterations"])
	var sub_out := mini(sub_base, int(prof.get("substeps", 1 if lv >= 1 else sub_base)))
	var it_out := mini(it_base, int(prof.get("iterations", 2 if lv == 1 else 1)))
	var en_bend := bool(prof.get("enableBend", lv < 2)) and bool(lod0["enable_bend"])
	var edge_col := bool(prof.get("edgeCollide", lv == 0))

	var new_rest := PackedVector3Array()
	var new_alpha := PackedFloat32Array()
	var new_depth := PackedFloat32Array()
	var new_bsn := PackedVector3Array()
	var new_head_r := PackedFloat32Array()
	var new_indices := PackedInt32Array()
	var new_quads: Array[Vector4i] = []
	var new_chains: Array[Dictionary] = []
	var std_vertical: Array = []
	var std_lateral: Array = []
	var std_shear: Array = []
	var bend_links: Array = []
	var chain_bend_links: Array = []
	var span_midpoints := PackedInt32Array()
	var stretch_links: Array = []
	var stitch_links: Array = []

	var lod_interp := {}
	if (shared_grid and not closed_loop) or orig_rest.size() <= 24:
		var preserved := lod0.duplicate(false)
		preserved["substeps"] = sub_out
		preserved["iterations"] = it_out
		preserved["enable_bend"] = en_bend
		preserved["edge_collide"] = edge_col
		preserved["lod_interp"] = {}
		cache[lv] = preserved
		return preserved
	if shared_grid and closed_loop:
		var col_stride := maxi(1, int(prof.get("skirtColStride", 2)))
		var row_stride := maxi(1, int(prof.get("skirtRowStride", 2 if lv == 1 else 99)))
		var n_cols := orig_chains.size()
		var n_rows := (orig_chains[0]["rows"] as Array).size()
		var kept_cols: Array[int] = []
		var c_idx := 0
		while c_idx < n_cols:
			kept_cols.append(c_idx)
			c_idx += col_stride
		var kept_rows := _pick_lod_rows(n_rows, row_stride)
		var nk_c := kept_cols.size()
		var nk_r := kept_rows.size()
		for kc in nk_c:
			var oc := kept_cols[kc]
			var o_rows: Array = orig_chains[oc]["rows"]
			for kr in nk_r:
				var orow := kept_rows[kr]
				var ovi := (o_rows[orow] as Vector2i).x
				new_rest.append(orig_rest[ovi])
				new_alpha.append(orig_alpha[ovi])
				new_depth.append(orig_depth[ovi])
				if not orig_bsn.is_empty():
					new_bsn.append(orig_bsn[ovi])
				if not orig_head_r.is_empty():
					new_head_r.append(orig_head_r[ovi])
		for kc in nk_c:
			var kn := (kc + 1) % nk_c
			var oc := kept_cols[kc]
			var next_oc := kept_cols[kn]
			var col_span: Array[int] = [oc]
			var sc := (oc + 1) % n_cols
			while sc != next_oc and col_span.size() < n_cols:
				col_span.append(sc)
				sc = (sc + 1) % n_cols
			var c_rows: Array = []
			for kr in nk_r:
				c_rows.append(Vector2i(kc * nk_r + kr, kn * nk_r + kr))
			new_chains.append({
				"orig_ci": oc,
				"orig_col_span": col_span,
				"kept_rows": kept_rows,
				"name": str(orig_chains[oc]["name"]),
				"rows": c_rows,
				"bones": [],
			})
			for kr in range(nk_r - 1):
				var v00 := kc * nk_r + kr
				var v10 := kn * nk_r + kr
				var v01 := kc * nk_r + (kr + 1)
				var v11 := kn * nk_r + (kr + 1)
				new_quads.append(Vector4i(v00, v10, v11, v01))
				new_indices.append_array([v00, v10, v11, v00, v11, v01])
				std_vertical.append([v00, v01, new_rest[v00].distance_to(new_rest[v01])])
				std_shear.append([v00, v11, new_rest[v00].distance_to(new_rest[v11])])
				std_shear.append([v10, v01, new_rest[v10].distance_to(new_rest[v01])])
			for kr in nk_r:
				var v0 := kc * nk_r + kr
				var v1 := kn * nk_r + kr
				std_lateral.append([v0, v1, new_rest[v0].distance_to(new_rest[v1])])
			var root_vi := kc * nk_r
			var cum := 0.0
			for kr in nk_r:
				var vi := kc * nk_r + kr
				if kr > 0:
					cum += new_rest[vi - 1].distance_to(new_rest[vi])
					stretch_links.append([root_vi, vi, cum])
				if kr + 2 < nk_r:
					var lk := [vi, vi + 2, new_rest[vi].distance_to(new_rest[vi + 2])]
					bend_links.append(lk)
					chain_bend_links.append(lk)
					span_midpoints.append(vi + 1)
		for kc in nk_c:
			var kn2 := (kc + 2) % nk_c
			for kr in range(1, nk_r):
				var va := kc * nk_r + kr
				var vb := kn2 * nk_r + kr
				bend_links.append([va, vb, new_rest[va].distance_to(new_rest[vb])])
		# Exact rest arc-length map for kept cols + circular neighbor average for skipped cols
		var col_map := {}
		for kc in nk_c:
			var oc := kept_cols[kc]
			var o_rows: Array = orig_chains[oc]["rows"]
			var s_cum := PackedFloat32Array([0.0])
			for ri in range(1, n_rows):
				var p_prev := orig_rest[(o_rows[ri - 1] as Vector2i).x]
				var p_cur := orig_rest[(o_rows[ri] as Vector2i).x]
				s_cum.append(s_cum[ri - 1] + p_prev.distance_to(p_cur))
			var entries: Array = []
			for ri in n_rows:
				var s_r := s_cum[ri]
				var seg := 0
				while seg + 1 < nk_r - 1 and s_cum[kept_rows[seg + 1]] < s_r:
					seg += 1
				var kr0 := kept_rows[seg]
				var kr1 := kept_rows[seg + 1]
				var denom := maxf(1e-6, s_cum[kr1] - s_cum[kr0])
				var t := clampf((s_r - s_cum[kr0]) / denom, 0.0, 1.0)
				entries.append([kc * nk_r + seg, kc * nk_r + seg + 1, t])
			col_map[oc] = entries
		lod_interp = {
			"mode": "skirt_grid",
			"n_cols": n_cols,
			"n_rows": n_rows,
			"kept_cols": kept_cols,
			"col_map": col_map,
		}
	else:
		# Hair / ribbon strips
		var ch_stride := maxi(1, int(prof.get("hairChainStride", 1 if lv == 1 else 2)))
		var row_stride := maxi(1, int(prof.get("hairRowStride", 2 if lv == 1 else 99)))
		var kept_chains: Array[int] = []
		var c_idx := 0
		while c_idx < orig_chains.size():
			kept_chains.append(c_idx)
			c_idx += ch_stride
		if orig_chains.size() >= 2 and kept_chains[-1] != orig_chains.size() - 1 and ch_stride > 1:
			kept_chains.append(orig_chains.size() - 1)
		var kept_chain_lookup := {}
		for kc_i in kept_chains.size():
			var oc := kept_chains[kc_i]
			var o_rows: Array = orig_chains[oc]["rows"]
			var n_rows := o_rows.size()
			var kept_rows := _pick_lod_rows(n_rows, row_stride)
			var base_v := new_rest.size()
			var s_rows: Array = []
			for kr_i in kept_rows.size():
				var rw: Vector2i = o_rows[kept_rows[kr_i]]
				var vx := new_rest.size()
				new_rest.append(orig_rest[rw.x])
				new_alpha.append(orig_alpha[rw.x])
				new_depth.append(orig_depth[rw.x])
				if not orig_bsn.is_empty():
					new_bsn.append(orig_bsn[rw.x])
				if not orig_head_r.is_empty():
					new_head_r.append(orig_head_r[rw.x])
				var vy := -1
				if rw.y >= 0:
					vy = new_rest.size()
					new_rest.append(orig_rest[rw.y])
					new_alpha.append(orig_alpha[rw.y])
					new_depth.append(orig_depth[rw.y])
					if not orig_bsn.is_empty():
						new_bsn.append(orig_bsn[rw.y])
					if not orig_head_r.is_empty():
						new_head_r.append(orig_head_r[rw.y])
				s_rows.append(Vector2i(vx, vy))
			new_chains.append({
				"orig_ci": oc,
				"orig_col_span": [oc],
				"kept_rows": kept_rows,
				"name": str(orig_chains[oc]["name"]),
				"rows": s_rows,
				"bones": [],
			})
			var nk_r := s_rows.size()
			for kr in range(nk_r - 1):
				var r0: Vector2i = s_rows[kr]
				var r1: Vector2i = s_rows[kr + 1]
				if r0.y >= 0 and r1.y >= 0:
					new_quads.append(Vector4i(r0.x, r0.y, r1.y, r1.x))
					new_indices.append_array([r0.x, r0.y, r1.y, r0.x, r1.y, r1.x])
					std_vertical.append([r0.x, r1.x, new_rest[r0.x].distance_to(new_rest[r1.x])])
					std_vertical.append([r0.y, r1.y, new_rest[r0.y].distance_to(new_rest[r1.y])])
					std_shear.append([r0.x, r1.y, new_rest[r0.x].distance_to(new_rest[r1.y])])
					std_shear.append([r0.y, r1.x, new_rest[r0.y].distance_to(new_rest[r1.x])])
				else:
					std_vertical.append([r0.x, r1.x, new_rest[r0.x].distance_to(new_rest[r1.x])])
			for kr in nk_r:
				var r_cur: Vector2i = s_rows[kr]
				if r_cur.y >= 0:
					std_lateral.append([r_cur.x, r_cur.y, new_rest[r_cur.x].distance_to(new_rest[r_cur.y])])
			for side in 2:
				var rv0 := (s_rows[0] as Vector2i)[side]
				if rv0 < 0:
					continue
				var cum := 0.0
				for kr in nk_r:
					var vi := (s_rows[kr] as Vector2i)[side]
					if vi < 0:
						break
					if kr > 0:
						cum += new_rest[(s_rows[kr - 1] as Vector2i)[side]].distance_to(new_rest[vi])
						stretch_links.append([rv0, vi, cum])
					if kr + 2 < nk_r:
						var v2 := (s_rows[kr + 2] as Vector2i)[side]
						if v2 >= 0:
							var lk := [vi, v2, new_rest[vi].distance_to(new_rest[v2])]
							bend_links.append(lk)
							chain_bend_links.append(lk)
							span_midpoints.append((s_rows[kr + 1] as Vector2i)[side])
			# Row arc-length interpolation map for kept chain oc
			var s_cum := PackedFloat32Array([0.0])
			for ri in range(1, n_rows):
				var p_prev := _row_center(orig_rest, o_rows[ri - 1], Vector3.ZERO)
				var p_cur := _row_center(orig_rest, o_rows[ri], Vector3.ZERO)
				s_cum.append(s_cum[ri - 1] + p_prev.distance_to(p_cur))
			var entries: Array = []
			for ri in n_rows:
				var s_r := s_cum[ri]
				var seg := 0
				while seg + 1 < nk_r - 1 and s_cum[kept_rows[seg + 1]] < s_r:
					seg += 1
				var kr0 := kept_rows[seg]
				var kr1 := kept_rows[seg + 1]
				var t := clampf((s_r - s_cum[kr0]) / maxf(1e-6, s_cum[kr1] - s_cum[kr0]), 0.0, 1.0)
				entries.append([s_rows[seg], s_rows[seg + 1], t, s_r / maxf(1e-6, s_cum[-1])])
			kept_chain_lookup[oc] = {"entries": entries, "s_rows": s_rows, "kept_rows": kept_rows, "root_p": _row_center(orig_rest, o_rows[0], Vector3.ZERO), "total_len": maxf(1e-6, s_cum[-1])}
		var skipped_map := {}
		for oc in orig_chains.size():
			if kept_chain_lookup.has(oc):
				continue
			var o_rows: Array = orig_chains[oc]["rows"]
			var rp := _row_center(orig_rest, o_rows[0], Vector3.ZERO)
			var best_src := kept_chains[0]
			var best_d2 := INF
			for kc in kept_chains:
				var d2 := rp.distance_squared_to(kept_chain_lookup[kc]["root_p"])
				if d2 < best_d2:
					best_d2 = d2
					best_src = kc
			var s_cum := PackedFloat32Array([0.0])
			for ri in range(1, o_rows.size()):
				s_cum.append(s_cum[ri - 1] + _row_center(orig_rest, o_rows[ri - 1], Vector3.ZERO).distance_to(_row_center(orig_rest, o_rows[ri], Vector3.ZERO)))
			var fracs := PackedFloat32Array()
			for ri in o_rows.size():
				fracs.append(s_cum[ri] / maxf(1e-6, s_cum[-1]))
			skipped_map[oc] = {"src_oc": best_src, "fracs": fracs}
		lod_interp = {
			"mode": "hair_ribbons",
			"kept": kept_chain_lookup,
			"skipped": skipped_map,
		}

	var panel_edges: Array[Vector2i] = []
	var seen := {}
	for j in range(0, new_indices.size(), 3):
		for k in 3:
			var a := int(new_indices[j + k])
			var b := int(new_indices[j + (k + 1) % 3])
			var edge := Vector2i(mini(a, b), maxi(a, b))
			if not seen.has(edge):
				seen[edge] = true
				panel_edges.append(edge)

	var snap := {
		"rest_local": new_rest,
		"indices": new_indices,
		"ribbon_quads": new_quads,
		"base_alpha": new_alpha,
		"depth_t": new_depth,
		"chains": new_chains,
		"std_vertical": std_vertical,
		"std_lateral": std_lateral,
		"std_shear": std_shear,
		"bend_links": bend_links,
		"chain_bend_links": chain_bend_links,
		"span_midpoints": span_midpoints,
		"bend_hinges": _make_bend_hinges(new_indices),
		"stretch_links": stretch_links,
		"stitch_links": stitch_links,
		"panel_edges": panel_edges,
		"backstop_normals": new_bsn,
		"head_r_rest": new_head_r,
		"substeps": sub_out,
		"iterations": it_out,
		"enable_bend": en_bend,
		"edge_collide": edge_col,
		"vert_count": new_rest.size(),
		"tri_count": new_indices.size() / 3,
		"chain_count": new_chains.size(),
		"lod_interp": lod_interp,
	}
	cache[lv] = snap
	return snap


func _reconstruct_lod0_pos(part: Dictionary, anchor_delta: Transform3D) -> void:
	var interp: Dictionary = part.get("lod_interp", {})
	if interp.is_empty():
		part["lod0_pos"] = part["pos"]
		part["lod0_eff_alpha"] = part["eff_alpha"]
		return
	var sim_pos: PackedVector3Array = part["pos"]
	var sim_rest: PackedVector3Array = part["rest_local"]
	var lod0_rest: PackedVector3Array = part["lod0_rest_local"]
	var lod0_chains: Array = part["lod0_chains"]
	var out := PackedVector3Array()
	out.resize(lod0_rest.size())
	var mode := str(interp.get("mode", ""))
	if mode == "skirt_grid":
		var n_cols := int(interp["n_cols"])
		var n_rows := int(interp["n_rows"])
		var kept_cols: Array = interp["kept_cols"]
		var col_map: Dictionary = interp["col_map"]
		var is_kept := {}
		for kc in kept_cols:
			is_kept[int(kc)] = true
			var oc := int(kc)
			var o_rows: Array = lod0_chains[oc]["rows"]
			var entries: Array = col_map[oc]
			for ri in n_rows:
				var e: Array = entries[ri]
				var v0 := int(e[0])
				var v1 := int(e[1])
				var t := float(e[2])
				var ovi := (o_rows[ri] as Vector2i).x
				var d0 := sim_pos[v0] - anchor_delta * sim_rest[v0]
				var d1 := sim_pos[v1] - anchor_delta * sim_rest[v1]
				out[ovi] = anchor_delta * lod0_rest[ovi] + d0.lerp(d1, t)
		for oc in n_cols:
			if is_kept.has(oc):
				continue
			var c_prev := (oc - 1 + n_cols) % n_cols
			while not is_kept.has(c_prev):
				c_prev = (c_prev - 1 + n_cols) % n_cols
			var c_next := (oc + 1) % n_cols
			while not is_kept.has(c_next):
				c_next = (c_next + 1) % n_cols
			var o_rows: Array = lod0_chains[oc]["rows"]
			var p_rows: Array = lod0_chains[c_prev]["rows"]
			var n_rows_c: Array = lod0_chains[c_next]["rows"]
			for ri in n_rows:
				var ovi := (o_rows[ri] as Vector2i).x
				var vp := (p_rows[ri] as Vector2i).x
				var vn := (n_rows_c[ri] as Vector2i).x
				var dp := out[vp] - anchor_delta * lod0_rest[vp]
				var dn := out[vn] - anchor_delta * lod0_rest[vn]
				out[ovi] = anchor_delta * lod0_rest[ovi] + (dp + dn) * 0.5
	elif mode == "hair_ribbons":
		var kept: Dictionary = interp["kept"]
		var skipped: Dictionary = interp["skipped"]
		for oc_v in kept.keys():
			var oc := int(oc_v)
			var o_rows: Array = lod0_chains[oc]["rows"]
			var entries: Array = kept[oc]["entries"]
			for ri in o_rows.size():
				var rw: Vector2i = o_rows[ri]
				var e: Array = entries[ri]
				var r0: Vector2i = e[0]
				var r1: Vector2i = e[1]
				var t := float(e[2])
				var d0_x := sim_pos[r0.x] - anchor_delta * sim_rest[r0.x]
				var d1_x := sim_pos[r1.x] - anchor_delta * sim_rest[r1.x]
				out[rw.x] = anchor_delta * lod0_rest[rw.x] + d0_x.lerp(d1_x, t)
				if rw.y >= 0 and r0.y >= 0 and r1.y >= 0:
					var d0_y := sim_pos[r0.y] - anchor_delta * sim_rest[r0.y]
					var d1_y := sim_pos[r1.y] - anchor_delta * sim_rest[r1.y]
					out[rw.y] = anchor_delta * lod0_rest[rw.y] + d0_y.lerp(d1_y, t)
		for oc_v in skipped.keys():
			var oc := int(oc_v)
			var sk_info: Dictionary = skipped[oc]
			var src_oc := int(sk_info["src_oc"])
			var fracs: PackedFloat32Array = sk_info["fracs"]
			var s_info: Dictionary = kept[src_oc]
			var s_rows: Array = s_info["s_rows"]
			var nk_r := s_rows.size()
			var o_rows: Array = lod0_chains[oc]["rows"]
			for ri in o_rows.size():
				var rw: Vector2i = o_rows[ri]
				var f := fracs[ri]
				var seg_f := f * float(maxi(1, nk_r - 1))
				var s0 := clampi(floori(seg_f), 0, nk_r - 1)
				var s1 := mini(s0 + 1, nk_r - 1)
				var st := seg_f - float(s0)
				var p_src := _row_center(sim_pos, s_rows[s0], Vector3.ZERO).lerp(_row_center(sim_pos, s_rows[s1], Vector3.ZERO), st)
				var r_src := _row_center(sim_rest, s_rows[s0], Vector3.ZERO).lerp(_row_center(sim_rest, s_rows[s1], Vector3.ZERO), st)
				var disp := (p_src - anchor_delta * r_src) * smoothstep(0.0, 0.25, f)
				out[rw.x] = anchor_delta * lod0_rest[rw.x] + disp
				if rw.y >= 0:
					out[rw.y] = anchor_delta * lod0_rest[rw.y] + disp
	part["lod0_pos"] = out


func _native_available() -> bool:
	return ClassDB.class_exists("EzClothSolver") and ClassDB.class_exists("EzClothCollisionSet")


static func _safe_ortho_xf(xf: Transform3D) -> Transform3D:
	var b := xf.basis.orthonormalized()
	if not b.is_finite() or b.determinant() <= 1e-6 or not xf.origin.is_finite():
		return Transform3D(Basis.IDENTITY, xf.origin if xf.origin.is_finite() else Vector3.ZERO)
	return Transform3D(b, xf.origin)


func _rebuild_native_colliders() -> void:
	_native_csets.clear()
	_native_capsule_indices.clear()
	_native_driver_bones = PackedInt32Array()
	_native_head_sph_idx = -1
	if not _native_available() or _skeleton == null or _collider_defs.is_empty():
		return
	var bone_slot := {}
	var drivers: Array[int] = []
	for ci in _collider_defs.size():
		var def: Dictionary = _collider_defs[ci]
		var ctype := str(def["type"])
		if ctype == "sphere" and bool(def.get("use_head_rest_clamp", false)):
			_native_head_sph_idx = ci
			continue
		if ctype == "sphere" or ctype == "box":
			var bi := int(def["bone_idx"])
			if not bone_slot.has(bi):
				bone_slot[bi] = drivers.size()
				drivers.append(bi)
	_native_driver_bones = PackedInt32Array(drivers)

	for pid in _parts:
		var pid_str := str(pid)
		var cset_list: Array = []
		var cap_list := PackedInt32Array()
		for ci in _collider_defs.size():
			var def: Dictionary = _collider_defs[ci]
			var cpart := str(def.get("part", "all"))
			if cpart != "all" and cpart != pid_str:
				continue
			var ctype := str(def["type"])
			if ctype == "sphere":
				if bool(def.get("use_head_rest_clamp", false)):
					continue
				var bi := int(def["bone_idx"])
				var local_xf := _safe_ortho_xf((def["bone_rest_inv"] as Transform3D) * Transform3D(Basis.IDENTITY, def["center_rest"] as Vector3))
				cset_list.append({
					"type": "sphere",
					"source": int(bone_slot[bi]),
					"transform": local_xf,
					"radius": float(def["radius"]) * _radius_scale,
				})
			elif ctype == "box":
				var bi := int(def["bone_idx"])
				var local_xf := _safe_ortho_xf((def["bone_rest_inv"] as Transform3D) * (def["rest_xf"] as Transform3D))
				cset_list.append({
					"type": "box",
					"source": int(bone_slot[bi]),
					"transform": local_xf,
					"halfExtents": (def["half_extents"] as Vector3) * _radius_scale,
				})
			else:
				cap_list.append(ci)
		if _ground_enabled:
			cset_list.append({
				"type": "plane",
				"source": -1,
				"transform": Transform3D(Basis.IDENTITY, Vector3(0.0, _ground_y, 0.0)),
			})
		var cset: RefCounted = ClassDB.instantiate("EzClothCollisionSet")
		if cset != null and not cset_list.is_empty() and bool(cset.call("configure", cset_list)):
			_native_csets[pid_str] = cset
		_native_capsule_indices[pid_str] = cap_list
		var part: Dictionary = _parts[pid]
		var solver: RefCounted = part.get("native_solver", null)
		if solver != null:
			solver.call("set_collision_set", _native_csets.get(pid_str, null))


func _update_native_colliders() -> void:
	if _skeleton == null or _native_csets.is_empty():
		return
	var sk_xf := _safe_ortho_xf(_skeleton.global_transform)
	var poses: Array = []
	poses.resize(_native_driver_bones.size())
	for i in _native_driver_bones.size():
		poses[i] = _safe_ortho_xf(sk_xf * _skeleton.get_bone_global_pose(_native_driver_bones[i]))
	for pid in _native_csets:
		var cset: RefCounted = _native_csets[pid]
		if cset != null:
			cset.call("set_driver_poses", poses)


func _sample_curve_unit_33(part: Dictionary, key: String) -> PackedFloat32Array:
	var out := PackedFloat32Array()
	var raw_curves: Dictionary = part["param_curves"]
	var ck := _canonical_param_key(key)
	var curve_v: Variant = raw_curves.get(ck, raw_curves.get(key, null))
	if not (curve_v is Dictionary):
		return out
	var curve: Dictionary = curve_v
	var points := _curve_points(curve)
	if points.size() < 3:
		return out
	var lo := float(curve.get("y_min", 0.0))
	var hi := float(curve.get("y_max", 1.0))
	if not is_finite(lo) or not is_finite(hi) or hi <= lo:
		return out
	var slopes := _curve_slopes(points)
	out.resize(33)
	for i in 33:
		var t := float(i) / 32.0
		out[i] = clampf(lerpf(lo, hi, _eval_alpha_curve(t, points, slopes)), 0.0, 1.0)
	return out


func _build_native_settings(part: Dictionary, cut_verts: PackedByteArray, has_cuts: bool) -> Dictionary:
	var pr: Dictionary = part["params"]
	var depths: PackedFloat32Array = part["depth_t"]
	var n_verts := depths.size()
	var ref_pose_settings: PackedVector3Array = (part["spring_settings"] as Dictionary)["reference_pose"]
	var ref_mask := PackedFloat32Array()
	var graph_rm_v: Variant = part.get("graph_ref_mask", PackedFloat32Array())
	var graph_rm: PackedFloat32Array = graph_rm_v if graph_rm_v is PackedFloat32Array else PackedFloat32Array()
	if graph_rm.size() == n_verts:
		ref_mask = graph_rm
	else:
		ref_mask.resize(n_verts)
		var raw_curves: Dictionary = part["param_curves"]
		var ref_curve_v: Variant = raw_curves.get("reference_pose_stiffness", raw_curves.get("local_range_stiffness", null))
		var use_ref_curve := false
		var ref_pts: Array[Vector2] = []
		var ref_slopes := PackedFloat32Array()
		var ref_lo := 0.0
		var ref_hi := 1.0
		if ref_curve_v is Dictionary:
			var rc: Dictionary = ref_curve_v
			ref_pts = _curve_points(rc)
			ref_lo = float(rc.get("y_min", 0.0))
			ref_hi = float(rc.get("y_max", 1.0))
			if ref_pts.size() >= 3 and is_finite(ref_lo) and is_finite(ref_hi) and ref_hi > ref_lo:
				ref_slopes = _curve_slopes(ref_pts)
				use_ref_curve = true
		for i in n_verts:
			if use_ref_curve:
				ref_mask[i] = clampf(lerpf(ref_lo, ref_hi, _eval_alpha_curve(depths[i], ref_pts, ref_slopes)), 0.0, 1.0)
			else:
				ref_mask[i] = clampf(ref_pose_settings[i].x, 0.0, 1.0)
	var col_mask := PackedFloat32Array()
	col_mask.resize(n_verts)
	for i in n_verts:
		col_mask[i] = 0.0 if (has_cuts and i < cut_verts.size() and cut_verts[i] != 0) else 1.0
	var sub_n := clampi(int(pr.get("substeps", 2)), 1, 4)
	if _quality_tier == "low":
		sub_n = 1
	var en_min := bool(pr.get("use_min_normal_dist", false))
	var settings := {
		"particleMass": clampf(float(pr.get("particle_mass", 15.0)), 0.01, 1000.0),
		"particleRadius": clampf(float(pr.get("particle_radius", 0.8)), 0.0, 5.0),
		"particleFriction": clampf(float(pr.get("particle_friction", 0.35)), 0.0, 1.0),
		"damping": clampf(float(pr.get("damping", 0.035)), 0.0, 0.45),
		"stiffness": 0.0,
		"worldDampingLocation": clampf(float(pr.get("world_damp_loc", 0.35)), 0.0, 1.0),
		"worldDampingRotation": clampf(float(pr.get("world_damp_rot", 0.4)), 0.0, 1.0),
		"targetFramerate": clampf(float(pr.get("target_framerate", 60.0)), 15.0, 240.0),
		"subSteps": sub_n,
		"allowedStretch": clampf(float(pr.get("allowed_stretch", 0.04)), 0.0, 0.5),
		"enableStandard": bool(pr.get("enable_standard", true)),
		"standardStiffness": clampf(float(pr.get("stiffness", 0.94)), 0.0, 1.0),
		"enableStretch": bool(pr.get("enable_stretch", true)),
		"stretchStiffness": clampf(float(pr.get("stretch_stiffness", 0.96)), 0.0, 1.0),
		"enableBend": bool(pr.get("enable_bend", true)),
		"bendStiffness": clampf(float(pr.get("bend_stiffness", 0.5)), 0.0, 1.0),
		"bendMaxAngleDeg": clampf(float(pr.get("bend_max_angle_deg", 180.0)), 1.0, 180.0),
		"enableMinNormal": en_min,
		"enableReferencePose": bool(pr.get("enable_reference_pose", true)),
		"referencePoseStiffness": clampf(float(pr.get("reference_pose_stiffness", 0.44)), 0.0, 1.0),
		"referencePoseNormalStiffness": 0.0,
		"maxTravelCm": maxf(0.0, float(part["max_travel_m"]) * 100.0),
		"weightedTravel": true,
		"referencePoseMask": ref_mask,
		"springDepth": depths,
		"collisionMask": col_mask,
		"virtualCollisionMode": "edge" if bool(part.get("edge_collide", false)) else "off",
		"contactIterations": 2 if bool(part.get("edge_collide", false)) else 1,
		"windScale": clampf(float(pr.get("wind_scale", 1.0)), 0.0, 10.0),
		"independentPins": true,
		"fixedVertexAlpha": 0.3,
		"particleWidth": 4,
		"resetAfterTeleport": bool(pr.get("reset_after_teleport", true)),
		"teleportVelocity": clampf(float(pr.get("teleport_velocity", 3500.0)), 0.0, 100000.0),
	}
	if en_min:
		var slack_v: Variant = part.get("min_normal_slack_cm", null)
		var slack_cm := clampf(float(slack_v), 0.0, 10.0) if slack_v != null else clampf(absf(float(pr.get("min_normal_dist", -0.02))) * 100.0, 0.0, 10.0)
		settings["minNormalSlackCm"] = slack_cm
	var gtc_v: Variant = part.get("graph_travel_curve", {})
	var gtc: Dictionary = gtc_v if gtc_v is Dictionary else {}
	if (gtc.get("points", []) is Array) and (gtc.get("points", []) as Array).size() >= 3:
		var travel_cm := PackedFloat32Array()
		travel_cm.resize(n_verts)
		for i in n_verts:
			travel_cm[i] = clampf(_eval_smoothstep_curve(depths[i], gtc) * 10.0, 0.0, 10.0)
		settings["travelCm"] = travel_cm
	var gbnc_v: Variant = part.get("graph_bend_curve", {})
	var gbnc: Dictionary = gbnc_v if gbnc_v is Dictionary else {}
	if (gbnc.get("points", []) is Array) and (gbnc.get("points", []) as Array).size() >= 3:
		var bend_s := PackedFloat32Array()
		bend_s.resize(33)
		for i in 33:
			bend_s[i] = clampf(_eval_smoothstep_curve(float(i) / 32.0, gbnc), 0.0, 1.0)
		settings["bendScaleSamples"] = bend_s
	else:
		var bend_samples := _sample_curve_unit_33(part, "bend_stiffness")
		if not bend_samples.is_empty():
			settings["bendScaleSamples"] = bend_samples
	var std_samples := _sample_curve_unit_33(part, "stiffness")
	if not std_samples.is_empty():
		settings["standardScaleSamples"] = std_samples
	return settings


func _native_lod_dict(part: Dictionary) -> Dictionary:
	var pr: Dictionary = part["params"]
	var sub_n := clampi(int(pr.get("substeps", 2)), 1, 4)
	var it_n := clampi(int(pr.get("iterations", 3)), 1, 6)
	if _quality_tier == "low":
		sub_n = 1
		it_n = mini(it_n, 2)
	return {
		"target_framerate": clampf(float(pr.get("target_framerate", 60.0)), 15.0, 240.0),
		"sub_steps": sub_n,
		"iterations": it_n,
		"enable_standard": bool(pr.get("enable_standard", true)),
		"enable_stretch": bool(pr.get("enable_stretch", true)),
		"enable_bend": bool(pr.get("enable_bend", true)),
		"enable_reference_pose": bool(pr.get("enable_reference_pose", true)),
	}


func _configure_native_part(part: Dictionary) -> bool:
	var pid_str := str(part["id"])
	var rest_l: PackedVector3Array = part["rest_local"]
	var raw_idx: PackedInt32Array = part["indices"]
	var eff_alpha: PackedFloat32Array = part["eff_alpha"]
	var has_cuts := bool(part.get("has_cuts", false))
	var cut_verts: PackedByteArray = part.get("cut_verts", PackedByteArray())
	var n_verts := rest_l.size()
	if n_verts < 3 or raw_idx.size() < 3 or raw_idx.size() % 3 != 0:
		return false

	var idx_use := raw_idx
	if has_cuts:
		var filtered := PackedInt32Array()
		for t in range(0, raw_idx.size() - 2, 3):
			var a := raw_idx[t]
			var b := raw_idx[t + 1]
			var c := raw_idx[t + 2]
			if cut_verts[a] == 0 and cut_verts[b] == 0 and cut_verts[c] == 0:
				filtered.append(a)
				filtered.append(b)
				filtered.append(c)
		if filtered.size() >= 3:
			idx_use = filtered
	if idx_use.size() > n_verts * 12:
		return false

	var alpha_in := PackedFloat32Array()
	alpha_in.resize(n_verts)
	for i in n_verts:
		var is_cut := has_cuts and i < cut_verts.size() and cut_verts[i] != 0
		alpha_in[i] = 0.0 if (is_cut or eff_alpha[i] <= PIN_EPSILON) else clampf(eff_alpha[i], 0.0, 1.0)

	var settings := _build_native_settings(part, cut_verts, has_cuts)
	var solver: RefCounted = ClassDB.instantiate("EzClothSolver")
	if solver == null or not bool(solver.call("configure", rest_l, idx_use, alpha_in, settings)):
		if not _native_fallback_warned:
			_native_fallback_warned = true
			push_warning("EzClothSolver configure failed for %s; falling back to GDScript solver" % pid_str)
		part["native_solver"] = null
		part["native_dirty_configure"] = false
		return false
	solver.call("set_collision_set", _native_csets.get(pid_str, null))
	solver.call("set_lod_settings", _native_lod_dict(part))
	part["native_solver"] = solver
	part["native_dirty_configure"] = false
	part["native_dirty_update"] = false
	part["native_had_pull"] = false
	part["native_last_mass_scale"] = 1.0
	part["fresh_pose"] = true
	return true


func _solve_part_native(part: Dictionary, grav_world: Vector3, wind_world: Vector3, p_rad: float, dt: float) -> bool:
	var pid_str := str(part["id"])
	if bool(part.get("native_dirty_configure", true)) or part.get("native_solver", null) == null:
		if not _configure_native_part(part):
			return false
	var solver: RefCounted = part["native_solver"]
	var has_cuts := bool(part.get("has_cuts", false))
	var cut_verts: PackedByteArray = part.get("cut_verts", PackedByteArray())
	if bool(part.get("native_dirty_update", false)):
		var upd_settings := _build_native_settings(part, cut_verts, has_cuts)
		solver.call("update_settings", upd_settings)
		solver.call("set_lod_settings", _native_lod_dict(part))
		part["native_dirty_update"] = false

	var sk_xf := _safe_ortho_xf(_skeleton.global_transform)
	var sk_inv := sk_xf.affine_inverse()
	var anchor_bi := int(part["anchor_bi"])
	var anchor_g := _safe_ortho_xf(_skeleton.get_bone_global_pose(anchor_bi))
	var anchor_w := _safe_ortho_xf(sk_xf * anchor_g)
	var anchor_rest := _skeleton.get_bone_global_rest(anchor_bi)
	var anchor_delta := anchor_g * anchor_rest.affine_inverse()
	var rest_l: PackedVector3Array = part["rest_local"]
	var targets: PackedVector3Array = part["targets"]
	var n_verts := rest_l.size()
	if targets.size() != n_verts:
		targets.resize(n_verts)
	var targets_w := PackedVector3Array()
	targets_w.resize(n_verts)
	for i in n_verts:
		targets[i] = anchor_delta * rest_l[i]
		targets_w[i] = sk_xf * targets[i]

	var cap_ids: PackedInt32Array = _native_capsule_indices.get(pid_str, PackedInt32Array())
	var caps := PackedVector4Array()
	caps.resize(cap_ids.size() * 2)
	for k in cap_ids.size():
		var c: Dictionary = _live_colliders[cap_ids[k]]
		var p0: Vector3 = sk_xf * (c["p0"] as Vector3)
		var p1: Vector3 = sk_xf * (c["p1"] as Vector3)
		caps[k * 2] = Vector4(p0.x, p0.y, p0.z, float(c["r0"]))
		caps[k * 2 + 1] = Vector4(p1.x, p1.y, p1.z, float(c["r1"]))

	var max_wet := 0.0
	if not _chain_wetness.is_empty():
		var prefix := pid_str + ":"
		for wk in _chain_wetness:
			if str(wk).begins_with(prefix):
				max_wet = maxf(max_wet, clampf(float(_chain_wetness[wk]), 0.0, 1.0))
	var target_mass_scale := 1.0 + 0.45 * max_wet
	if absf(target_mass_scale - float(part.get("native_last_mass_scale", 1.0))) > 0.005:
		solver.call("set_mass_scale", target_mass_scale)
		part["native_last_mass_scale"] = target_mass_scale

	var wind_eff := wind_world * (0.85 * (1.0 - 0.55 * max_wet))
	solver.call("set_wind", wind_eff)

	if not _chain_pull.is_empty():
		solver.call("clear_dynamic_attachments")
		var chains_p: Array = part["chains"]
		var attached := false
		for ci_p in chains_p.size():
			var orig_ci_p := int(chains_p[ci_p].get("orig_ci", ci_p))
			var pk := pid_str + ":" + str(orig_ci_p)
			if not _chain_pull.has(pk):
				continue
			var info: Dictionary = _chain_pull[pk]
			var off_sk: Vector3 = info.get("offset_sk", Vector3.ZERO)
			var p_str := clampf(float(info.get("strength", 0.0)), 0.0, 1.0)
			var p_row := maxi(1, int(info.get("row", 1)))
			if p_str <= 0.001 or off_sk.length_squared() < 1e-10:
				continue
			var rows_p: Array = chains_p[ci_p]["rows"]
			var scale_r := float(rows_p.size() - 1) / float(maxi(1, (part["lod0_chains"][orig_ci_p]["rows"] as Array).size() - 1))
			var p_row_eff := maxf(1.0, float(p_row) * scale_r)
			for ri_p in range(1, rows_p.size()):
				var rw_p: Vector2i = rows_p[ri_p]
				var w_r := smoothstep(0.0, p_row_eff, float(ri_p)) * p_str
				for vi_p in [rw_p.x, rw_p.y]:
					if vi_p >= 0 and vi_p < n_verts and (not has_cuts or cut_verts[vi_p] == 0):
						solver.call("set_dynamic_attachment", vi_p, sk_xf * (targets[vi_p] + off_sk * w_r), 0.85)
						attached = true
		part["native_had_pull"] = attached
	elif bool(part.get("native_had_pull", false)):
		solver.call("clear_dynamic_attachments")
		part["native_had_pull"] = false

	var fresh := bool(part["fresh_pose"])
	var out_w: PackedVector3Array = solver.call("advance", targets_w, caps, anchor_w, grav_world, dt, fresh)
	if out_w.size() != n_verts:
		if not _native_fallback_warned:
			_native_fallback_warned = true
			push_warning("EzClothSolver advance returned %d (expected %d) for %s; falling back to GDScript" % [out_w.size(), n_verts, pid_str])
		return false
	var out_pos := PackedVector3Array()
	out_pos.resize(n_verts)
	for i in n_verts:
		out_pos[i] = sk_inv * out_w[i]
	part["last_skeleton_transform"] = sk_xf
	part["last_anchor_pos"] = anchor_g.origin
	part["last_anchor_basis"] = anchor_g.basis

	# Keep hair scalp/bangs flush against head cranium sphere without popping outward
	if pid_str == "hair" and _native_head_sph_idx >= 0 and _native_head_sph_idx < _live_colliders.size():
		var hc: Dictionary = _live_colliders[_native_head_sph_idx]
		var cp0: Vector3 = hc["p0"]
		var r_base := float(hc["r0"]) + p_rad
		var eff_alpha: PackedFloat32Array = part["eff_alpha"]
		var head_r_rest: PackedFloat32Array = part.get("head_r_rest", PackedFloat32Array())
		for i in n_verts:
			if eff_alpha[i] <= PIN_EPSILON or (has_cuts and i < cut_verts.size() and cut_verts[i] != 0):
				continue
			var r_eff := r_base
			if i < head_r_rest.size():
				r_eff = minf(r_eff, head_r_rest[i])
				if r_eff < 0.015:
					continue
			var d := out_pos[i] - cp0
			var dsq := d.length_squared()
			if dsq < r_eff * r_eff:
				var dist := sqrt(dsq)
				var n := d / dist if dist > 1e-5 else Vector3.UP
				out_pos[i] = cp0 + n * r_eff

	# Rigid tangent extrapolation for cut tips (prevents bone flipping / jitter)
	if has_cuts:
		var chains_c: Array = part["chains"]
		var chain_cut_eff: PackedInt32Array = part.get("chain_cut_eff", PackedInt32Array())
		var anchor_rot := anchor_delta.basis.orthonormalized()
		for ci_c in chains_c.size():
			if ci_c >= chain_cut_eff.size():
				continue
			var cut_r := int(chain_cut_eff[ci_c])
			if cut_r < 1:
				continue
			var rows_c: Array = chains_c[ci_c]["rows"]
			if cut_r >= rows_c.size():
				continue
			var anchor_row: Vector2i = rows_c[cut_r - 1]
			var rot_tip := anchor_rot
			if cut_r >= 2:
				var prev_row: Vector2i = rows_c[cut_r - 2]
				var r_a := _row_center(rest_l, prev_row, Vector3.ZERO)
				var r_b := _row_center(rest_l, anchor_row, r_a + Vector3.DOWN * 0.05)
				var l_a := _row_center(out_pos, prev_row, r_a)
				var l_b := _row_center(out_pos, anchor_row, r_b)
				var rv := r_b - r_a
				var lv := l_b - l_a
				if rv.length_squared() > 1e-8 and lv.length_squared() > 1e-8:
					rot_tip = Basis(Quaternion(rv.normalized(), lv.normalized())).orthonormalized()
			for ri_c in range(cut_r, rows_c.size()):
				var rw_c: Vector2i = rows_c[ri_c]
				if rw_c.x >= 0 and anchor_row.x >= 0 and rw_c.x < n_verts and cut_verts[rw_c.x] != 0:
					out_pos[rw_c.x] = out_pos[anchor_row.x] + rot_tip * (rest_l[rw_c.x] - rest_l[anchor_row.x])
				if rw_c.y >= 0 and anchor_row.y >= 0 and rw_c.y < n_verts and cut_verts[rw_c.y] != 0:
					out_pos[rw_c.y] = out_pos[anchor_row.y] + rot_tip * (rest_l[rw_c.y] - rest_l[anchor_row.y])

	part["pos"] = out_pos
	part["prev"] = out_pos
	part["targets"] = targets
	part["fresh_pose"] = false
	if _debug_particles or _graph_overlay_active:
		var states: PackedByteArray = solver.call("read_particle_states")
		part["native_states"] = states
		var cm: PackedByteArray = part["contact_mask"]
		if cm.size() != n_verts:
			cm.resize(n_verts)
		for i in mini(states.size(), n_verts):
			cm[i] = 1 if states[i] == 2 else 0
		part["contact_mask"] = cm
	return true
