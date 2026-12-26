extends RefCounted
## Interactive Cutting Lab tools adapted for any rigged CC0 VRM + MmdEzClothSim character:
##   - Suit/Cloth Tear (bind-space CUSTOM0 stroke raycast + 8 cuts + self-repair)
##   - Hair & Skirt Cutting (live EzCloth segment intersection + triangle pruning + falling debris)
##   - Pull (live EzCloth chain spring pull + cloth radial shader pull -> circular tear)
##   - Water Jet (MultiMesh curved stream + splash droplets + material wet_spots + EzCloth chain wetness)
##   - Press (120Hz damped spring contact driving vertex depression + rim bulge)

const MAX_CUTS := 8
const TEAR_HOLD := 8.0
const TEAR_REPAIR := 2.0
const TEAR_SAMPLES := 9
const PULL_RADIUS := 0.036
const PULL_LIMIT := 0.078
const PULL_TEAR_DIST := 0.145
const PRESS_STEP := 1.0 / 120.0
const PRESS_DEPTH := 0.0384
const WET_SLOTS := 16
const WET_DRY_DELAY := 4.0
const WET_DRY_DUR := 6.0
const JET_SHOT_TIME := 0.30
const JET_SEGS := 8
const DROP_CAP := 64

var model_root: Node3D
var skeleton: Skeleton3D
var ez_sim: Node
var all_materials: Array[ShaderMaterial] = []
var outline_materials: Array[ShaderMaterial] = []
var tear_materials: Array[ShaderMaterial] = []
var _tear_outlines: Array[ShaderMaterial] = []
var _cloth_surfaces: Array[Dictionary] = [] # { mi, surf, rest, indices, bones, weights, skin_binds }
var _cut_surfaces: Array[Dictionary] = []   # { mi, surf, orig_indices, arr, fmt, mat, owners }
var _debris_list: Array[Dictionary] = []    # { node, vel, ang_vel, age }
var _debris_parent: Node3D

# Suit tear state
var cut_count := 0
var _cut_paths := PackedVector4Array()
var _cut_bounds := PackedVector4Array()
var _cut_closure := PackedFloat32Array()
var _cut_ages := PackedFloat32Array()
var _cut_active := PackedByteArray()

# Pull state
var pull_held := false
var pull_active := false
var pull_mode := "" # "", "suit", "ez"
var _pull_center := Vector3.ZERO
var _pull_origin_px := Vector2.ZERO
var _pull_world_start := Vector3.ZERO
var _pull_target_world := Vector3.ZERO
var _pull_cur_world := Vector3.ZERO
var _pull_vel_world := Vector3.ZERO
var _pull_plane_n := Vector3.BACK
var _pull_cam: Camera3D
var _pull_offsets := PackedVector3Array()
var _pull_ez_part := ""
var _pull_ez_chain := -1
var _pull_ez_row := 1
var _pull_ez_neighbors: Array[Dictionary] = []
var _pull_ez_strength := 0.0
var _pull_ez_age := 0.0

# Press state
var press_held := false
var press_depth := 0.0
var _press_active := false
var _press_touching := false
var _press_center := Vector3.ZERO
var _press_target := Vector3.ZERO
var _press_axis := Vector3.BACK
var _press_vel := 0.0
var _press_time := 0.0

# Water state
var water_held := false
var wetness := 0.0
var _wet_spots := PackedVector4Array()
var _wet_last_hit := PackedFloat64Array()
var _wet_active := PackedByteArray()
var _wet_elapsed := 0.0
var _wet_repeat := 0.0
var _wet_aim_rest := Vector3.ZERO
var _wet_aim_world := Vector3.ZERO
var _wet_aim_chain := {} # { part, chain }
var _wet_chain_vals := {} # "part:chain" -> { val, last_hit }
var _wet_shots: Array[Dictionary] = []
var _wet_drops: Array[Dictionary] = []
var _water_cam: Camera3D
var _jet_node: MultiMeshInstance3D
var _jet_mesh: MultiMesh
var _rng := RandomNumberGenerator.new()

# Hair/skirt cut counts
var ez_cut_count := 0
var _cut_surfaces_ready := false


func setup(p_model: Node3D, p_skel: Skeleton3D, p_sim: Node, p_materials: Array[ShaderMaterial], p_outlines: Array[ShaderMaterial], p_tear_mats: Array[ShaderMaterial], p_debris_parent: Node3D) -> void:
	model_root = p_model
	skeleton = p_skel
	ez_sim = p_sim
	all_materials = p_materials
	outline_materials = p_outlines
	tear_materials = p_tear_mats
	_tear_outlines.clear()
	for om in outline_materials:
		if om != null and om.get_shader_parameter("tearable") == true:
			_tear_outlines.append(om)
	_debris_parent = p_debris_parent
	_rng.seed = 0x43415254

	_init_buffers()
	_cache_cloth_surfaces()
	_cut_surfaces.clear()
	_cut_surfaces_ready = false
	_setup_water_multimesh()
	reset_all()


func _init_buffers() -> void:
	_cut_paths.resize(MAX_CUTS * TEAR_SAMPLES)
	_cut_paths.fill(Vector4.ZERO)
	_cut_bounds.resize(MAX_CUTS)
	_cut_bounds.fill(Vector4.ZERO)
	_cut_closure.resize(MAX_CUTS)
	_cut_closure.fill(0.0)
	_cut_ages.resize(MAX_CUTS)
	_cut_ages.fill(0.0)
	_cut_active.resize(MAX_CUTS)
	_cut_active.fill(0)

	_pull_offsets.resize(9)
	_pull_offsets.fill(Vector3.ZERO)

	_wet_spots.resize(WET_SLOTS)
	_wet_spots.fill(Vector4.ZERO)
	_wet_last_hit.resize(WET_SLOTS)
	_wet_last_hit.fill(-100000.0)
	_wet_active.resize(WET_SLOTS)
	_wet_active.fill(0)


func _cache_cloth_surfaces() -> void:
	_cloth_surfaces.clear()
	if model_root == null or skeleton == null:
		return
	var meshes := model_root.find_children("*", "MeshInstance3D", true, false)
	for node in meshes:
		var mi := node as MeshInstance3D
		if mi.mesh == null or mi.name.begins_with("SimMesh_"):
			continue
		var m := mi.mesh
		for si in m.get_surface_count():
			var mat := mi.get_active_material(si) as ShaderMaterial
			if mat == null or not all_materials.has(mat):
				continue
			var is_tear := tear_materials.has(mat)
			var is_face := bool(mat.get_shader_parameter("is_face_surface"))
			if not is_tear and is_face:
				continue
			var arr := m.surface_get_arrays(si)
			if arr.is_empty():
				continue
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			if verts.is_empty():
				continue
			# Only pack cloth/body/hair surfaces that participate in press/pull/tear/wet
			var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES] if arr[Mesh.ARRAY_BONES] is PackedInt32Array else PackedInt32Array()
			var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS] if arr[Mesh.ARRAY_WEIGHTS] is PackedFloat32Array else PackedFloat32Array()
			var idxs: PackedInt32Array = arr[Mesh.ARRAY_INDEX] if arr[Mesh.ARRAY_INDEX] is PackedInt32Array else PackedInt32Array()
			if idxs.size() < 3:
				continue
			_cloth_surfaces.append({
				"mi": mi,
				"surf": si,
				"mat": mat,
				"tearable": is_tear,
				"rest": verts.duplicate(),
				"indices": idxs.duplicate(),
				"bones": bones.duplicate(),
				"weights": weights.duplicate(),
			})


func _cache_cut_surfaces() -> void:
	_cut_surfaces.clear()
	if model_root == null or skeleton == null or ez_sim == null:
		return
	var bone_owner := {} # skeleton bone_idx -> { part, chain, row }
	for pid in ez_sim.get_part_ids():
		var ccnt: int = ez_sim.get_chain_count(pid)
		for ci in ccnt:
			var bnames: PackedStringArray = ez_sim.get_chain_bone_names(pid, ci)
			for ri in bnames.size():
				var bi := skeleton.find_bone(bnames[ri])
				if bi >= 0:
					bone_owner[bi] = {"part": pid, "chain": ci, "row": ri}
	if bone_owner.is_empty():
		return

	var meshes := model_root.find_children("*", "MeshInstance3D", true, false)
	for node in meshes:
		var mi := node as MeshInstance3D
		if mi.mesh == null or mi.skin == null or mi.name.begins_with("SimMesh_"):
			continue
		var src_mesh: Mesh = mi.mesh
		var new_mesh := ArrayMesh.new()
		var touched := false
		var per_surf_data: Array[Dictionary] = []
		for si in src_mesh.get_surface_count():
			var arr := src_mesh.surface_get_arrays(si)
			var fmt: int = src_mesh.surface_get_format(si)
			var mat := mi.get_active_material(si)
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES] if arr[Mesh.ARRAY_BONES] is PackedInt32Array else PackedInt32Array()
			var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS] if arr[Mesh.ARRAY_WEIGHTS] is PackedFloat32Array else PackedFloat32Array()
			var idxs: PackedInt32Array = arr[Mesh.ARRAY_INDEX] if arr[Mesh.ARRAY_INDEX] is PackedInt32Array else PackedInt32Array()
			var stride := int(bones.size() / maxi(1, verts.size())) if not bones.is_empty() else 0
			var owners_part: Array[String] = []
			var owners_chain := PackedInt32Array()
			var owners_row := PackedInt32Array()
			owners_part.resize(verts.size())
			owners_chain.resize(verts.size())
			owners_row.resize(verts.size())
			owners_chain.fill(-1)
			owners_row.fill(-1)
			var has_any := false
			if stride > 0:
				for v in verts.size():
					var best_w := 0.12
					for k in stride:
						var w := weights[v * stride + k]
						if w <= best_w:
							continue
						var bind_i := bones[v * stride + k]
						var bi := mi.skin.get_bind_bone(bind_i)
						if bi < 0:
							bi = skeleton.find_bone(mi.skin.get_bind_name(bind_i))
						if bone_owner.has(bi):
							var ow: Dictionary = bone_owner[bi]
							best_w = w
							owners_part[v] = str(ow["part"])
							owners_chain[v] = int(ow["chain"])
							owners_row[v] = int(ow["row"])
							has_any = true
			# Ensure surface uses ArrayMesh cleanly so we can rewrite indices on cut
			new_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr, [], {}, fmt)
			if mat != null:
				new_mesh.surface_set_material(si, mat)
			if has_any:
				touched = true
				per_surf_data.append({
					"surf": si,
					"fmt": fmt,
					"arr": arr,
					"mat": mat,
					"orig_indices": idxs.duplicate(),
					"owners_part": owners_part,
					"owners_chain": owners_chain,
					"owners_row": owners_row,
					"active_indices": idxs.duplicate(),
				})
		if touched:
			# Preserve material_override / surface overrides cleanly
			var ovs: Array[Material] = []
			for si in src_mesh.get_surface_count():
				ovs.append(mi.get_surface_override_material(si))
			mi.mesh = new_mesh
			for si in ovs.size():
				if ovs[si] != null:
					mi.set_surface_override_material(si, ovs[si])
			for sd in per_surf_data:
				sd["mi"] = mi
				_cut_surfaces.append(sd)


func _setup_water_multimesh() -> void:
	if is_instance_valid(_jet_node):
		_jet_node.queue_free()
		_jet_node = null
	var sp := SphereMesh.new()
	sp.radius = 0.5
	sp.height = 1.0
	sp.radial_segments = 8
	sp.rings = 4
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.vertex_color_use_as_albedo = true
	mat.albedo_color = Color.WHITE
	sp.material = mat
	_jet_mesh = MultiMesh.new()
	_jet_mesh.transform_format = MultiMesh.TRANSFORM_3D
	_jet_mesh.use_colors = true
	_jet_mesh.mesh = sp
	_jet_mesh.instance_count = WET_SLOTS * JET_SEGS + DROP_CAP
	_jet_mesh.visible_instance_count = 0
	_jet_node = MultiMeshInstance3D.new()
	_jet_node.name = "CartoonWaterJet"
	_jet_node.top_level = true
	_jet_node.multimesh = _jet_mesh
	_jet_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_jet_node.custom_aabb = AABB(Vector3(-4, -4, -4), Vector3(8, 8, 8))
	if _debris_parent != null:
		_debris_parent.add_child(_jet_node)


func _skin_vertex(mi: MeshInstance3D, rest_v: Vector3, bones: PackedInt32Array, weights: PackedFloat32Array, v_idx: int) -> Vector3:
	if mi.skin == null or skeleton == null or bones.is_empty():
		return mi.global_transform * rest_v
	var stride := int(bones.size() / maxi(1, int(weights.size() / maxi(1, bones.size()))))
	# Compute stride directly from bones size & vertex count handled by caller
	return mi.global_transform * rest_v


func _build_bone_globals(mi: MeshInstance3D) -> Array[Transform3D]:
	var out: Array[Transform3D] = []
	if mi.skin == null or skeleton == null:
		return out
	var sk_g := skeleton.global_transform
	var bcnt := mi.skin.get_bind_count()
	out.resize(bcnt)
	for bi in bcnt:
		var sk_bi := mi.skin.get_bind_bone(bi)
		if sk_bi < 0:
			sk_bi = skeleton.find_bone(mi.skin.get_bind_name(bi))
		if sk_bi >= 0:
			out[bi] = sk_g * skeleton.get_bone_global_pose(sk_bi) * mi.skin.get_bind_pose(bi)
		else:
			out[bi] = mi.global_transform
	return out


func raycast_cloth(camera: Camera3D, screen: Vector2, only_tearable: bool = false) -> Dictionary:
	if camera == null or _cloth_surfaces.is_empty():
		return {}
	var ro := camera.project_ray_origin(screen)
	var rd := camera.project_ray_normal(screen).normalized()
	var best_t := INF
	var best_hit := {}
	for surf in _cloth_surfaces:
		if only_tearable and not bool(surf["tearable"]):
			continue
		var mi: MeshInstance3D = surf["mi"]
		var rest: PackedVector3Array = surf["rest"]
		var idxs: PackedInt32Array = surf["indices"]
		var bones: PackedInt32Array = surf["bones"]
		var weights: PackedFloat32Array = surf["weights"]
		var n_v := rest.size()
		var stride := int(bones.size() / maxi(1, n_v)) if not bones.is_empty() else 0
		var bxf := _build_bone_globals(mi)
		var posed := PackedVector3Array()
		posed.resize(n_v)
		if stride > 0 and not bxf.is_empty():
			for vi in n_v:
				var rv := rest[vi]
				var acc := Vector3.ZERO
				var tw := 0.0
				for k in stride:
					var w := weights[vi * stride + k]
					if w <= 0.0001:
						continue
					var bidx := bones[vi * stride + k]
					if bidx >= 0 and bidx < bxf.size():
						acc += (bxf[bidx] * rv) * w
						tw += w
				posed[vi] = acc / tw if tw > 0.0001 else (mi.global_transform * rv)
		else:
			var gxf := mi.global_transform
			for vi in n_v:
				posed[vi] = gxf * rest[vi]

		for ti in range(0, idxs.size() - 2, 3):
			var ia := idxs[ti]
			var ib := idxs[ti + 1]
			var ic := idxs[ti + 2]
			var hit_v: Variant = Geometry3D.ray_intersects_triangle(ro, rd, posed[ia], posed[ib], posed[ic])
			if hit_v == null:
				continue
			var hp: Vector3 = hit_v
			var dist := ro.distance_to(hp)
			if dist < best_t:
				best_t = dist
				var bary := Geometry3D.get_triangle_barycentric_coords(hp, posed[ia], posed[ib], posed[ic])
				var r_hit := rest[ia] * bary.x + rest[ib] * bary.y + rest[ic] * bary.z
				best_hit = {
					"world": hp,
					"rest": r_hit,
					"distance": dist,
					"tearable": bool(surf["tearable"]),
					"mi": mi,
				}
	return best_hit


func suit_stroke(camera: Camera3D, p0: Vector2, p1: Vector2) -> bool:
	if p0.distance_to(p1) < 6.0:
		return false
	var pts_rest := PackedVector3Array()
	var steps := 10
	for i in steps + 1:
		var t := float(i) / float(steps)
		var hit := raycast_cloth(camera, p0.lerp(p1, t), true)
		if not hit.is_empty():
			var rp: Vector3 = hit["rest"]
			if pts_rest.is_empty() or pts_rest[-1].distance_to(rp) > 0.004:
				pts_rest.append(rp)
	if pts_rest.size() < 2:
		return false
	# Trim 15% from each end (matches Cutting Lab LENGTH_SCALE = 0.70)
	var cum := PackedFloat32Array([0.0])
	for i in range(1, pts_rest.size()):
		cum.append(cum[-1] + pts_rest[i - 1].distance_to(pts_rest[i]))
	var total := cum[-1]
	if total < 0.012:
		return false
	var lo := total * 0.15
	var hi := total * 0.85
	var sampled := PackedVector4Array()
	var center := Vector3.ZERO
	for si in TEAR_SAMPLES:
		var d := lerpf(lo, hi, float(si) / float(TEAR_SAMPLES - 1))
		var pt := pts_rest[-1]
		for k in range(1, cum.size()):
			if d <= cum[k]:
				var seg := maxf(cum[k] - cum[k - 1], 1e-6)
				pt = pts_rest[k - 1].lerp(pts_rest[k], (d - cum[k - 1]) / seg)
				break
		sampled.append(Vector4(pt.x, pt.y, pt.z, d - lo))
		center += pt
	center /= float(TEAR_SAMPLES)
	var rad := 0.0
	for v4 in sampled:
		rad = maxf(rad, Vector3(v4.x, v4.y, v4.z).distance_to(center))
	_record_tear(sampled, Vector4(center.x, center.y, center.z, rad + 0.072))
	return true


func _record_circular_tear(rest_center: Vector3) -> void:
	var sampled := PackedVector4Array()
	for i in TEAR_SAMPLES:
		sampled.append(Vector4(rest_center.x, rest_center.y, rest_center.z, -0.028))
	_record_tear(sampled, Vector4(rest_center.x, rest_center.y, rest_center.z, 0.082))


func _record_tear(sampled: PackedVector4Array, bound: Vector4) -> void:
	var slot := cut_count % MAX_CUTS
	var base := slot * TEAR_SAMPLES
	for i in TEAR_SAMPLES:
		_cut_paths[base + i] = sampled[i]
	_cut_bounds[slot] = bound
	_cut_closure[slot] = 0.0
	_cut_ages[slot] = 0.0
	_cut_active[slot] = 1
	cut_count = mini(cut_count + 1, MAX_CUTS)
	_upload_tears()


func _upload_tears() -> void:
	for mat in tear_materials:
		mat.set_shader_parameter("cut_count", cut_count)
		mat.set_shader_parameter("paths", _cut_paths)
		mat.set_shader_parameter("bounds", _cut_bounds)
		mat.set_shader_parameter("closure", _cut_closure)
	for om in _tear_outlines:
		om.set_shader_parameter("cut_count", cut_count)
		om.set_shader_parameter("paths", _cut_paths)
		om.set_shader_parameter("bounds", _cut_bounds)
		om.set_shader_parameter("closure", _cut_closure)


static func _seg_intersect_2d(a: Vector2, b: Vector2, c: Vector2, d: Vector2) -> bool:
	var ab := b - a
	var cd := d - c
	var denom := ab.cross(cd)
	if absf(denom) < 1e-6:
		return false
	var ac := c - a
	var t := ac.cross(cd) / denom
	var u := ac.cross(ab) / denom
	return t >= 0.0 and t <= 1.0 and u >= 0.0 and u <= 1.0


func ez_cut_stroke(camera: Camera3D, p0: Vector2, p1: Vector2) -> bool:
	if ez_sim == null or camera == null or p0.distance_to(p1) < 8.0:
		return false
	var hit_any := false
	for pid in ez_sim.get_part_ids():
		var ccnt: int = ez_sim.get_chain_count(pid)
		for ci in ccnt:
			var pts: PackedVector3Array = ez_sim.get_live_chain_world_points(pid, ci)
			if pts.size() < 2:
				continue
			for ri in range(1, pts.size()):
				var a := pts[ri - 1]
				var b := pts[ri]
				if camera.is_position_behind(a) or camera.is_position_behind(b):
					continue
				var sa := camera.unproject_position(a)
				var sb := camera.unproject_position(b)
				if _seg_intersect_2d(p0, p1, sa, sb):
					var cut_row := maxi(1, ri)
					var prev_cut: int = ez_sim.get_chain_cut_row(pid, ci)
					if prev_cut < 0 or cut_row < prev_cut:
						ez_sim.set_chain_cut_row(pid, ci, cut_row)
						ez_cut_count += 1
						hit_any = true
						if not _cut_surfaces_ready:
							_cache_cut_surfaces()
							_cut_surfaces_ready = true
						_prune_and_spawn_debris(pid, ci, cut_row, (a + b) * 0.5)
					break
	return hit_any


func _prune_and_spawn_debris(pid: String, ci: int, cut_row: int, world_origin: Vector3) -> void:
	for sd in _cut_surfaces:
		var mi: MeshInstance3D = sd["mi"]
		var surf_idx := int(sd["surf"])
		var cur_idxs: PackedInt32Array = sd["active_indices"]
		var op: Array[String] = sd["owners_part"]
		var oc: PackedInt32Array = sd["owners_chain"]
		var orow: PackedInt32Array = sd["owners_row"]
		var kept := PackedInt32Array()
		var removed_idxs := PackedInt32Array()
		for t in range(0, cur_idxs.size() - 2, 3):
			var ia := cur_idxs[t]
			var ib := cur_idxs[t + 1]
			var ic := cur_idxs[t + 2]
			var drop := false
			for vi in [ia, ib, ic]:
				if op[vi] == pid and oc[vi] == ci and orow[vi] >= maxi(0, cut_row - 1):
					drop = true
					break
			if drop:
				removed_idxs.append(ia)
				removed_idxs.append(ib)
				removed_idxs.append(ic)
			else:
				kept.append(ia)
				kept.append(ib)
				kept.append(ic)
		if removed_idxs.is_empty():
			continue
		sd["active_indices"] = kept
		var arr: Array = (sd["arr"] as Array).duplicate()
		arr[Mesh.ARRAY_INDEX] = kept
		var am := mi.mesh as ArrayMesh
		if am != null and surf_idx < am.get_surface_count():
			var ovs: Array[Material] = []
			for k in am.get_surface_count():
				ovs.append(mi.get_surface_override_material(k))
			var new_am := ArrayMesh.new()
			new_am.custom_aabb = am.custom_aabb
			for k in am.get_surface_count():
				var a := am.surface_get_arrays(k)
				var fmt := am.surface_get_format(k)
				var sm := am.surface_get_material(k)
				if k == surf_idx:
					a = arr
					fmt = int(sd["fmt"])
					if kept.size() < 3:
						a = arr.duplicate()
						a[Mesh.ARRAY_INDEX] = PackedInt32Array([0, 0, 0])
				new_am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a, [], {}, fmt)
				if sm != null:
					new_am.surface_set_material(k, sm)
			mi.mesh = new_am
			for k in ovs.size():
				if ovs[k] != null:
					mi.set_surface_override_material(k, ovs[k])
		_spawn_debris_chunk(sd, removed_idxs, world_origin)


func _spawn_debris_chunk(sd: Dictionary, removed_idxs: PackedInt32Array, world_origin: Vector3) -> void:
	if _debris_parent == null or removed_idxs.size() < 3:
		return
	var mi: MeshInstance3D = sd["mi"]
	var src_arr: Array = sd["arr"]
	var verts: PackedVector3Array = src_arr[Mesh.ARRAY_VERTEX]
	var uvs: PackedVector2Array = src_arr[Mesh.ARRAY_TEX_UV] if src_arr[Mesh.ARRAY_TEX_UV] is PackedVector2Array else PackedVector2Array()
	var norms: PackedVector3Array = src_arr[Mesh.ARRAY_NORMAL] if src_arr[Mesh.ARRAY_NORMAL] is PackedVector3Array else PackedVector3Array()
	var bones: PackedInt32Array = src_arr[Mesh.ARRAY_BONES] if src_arr[Mesh.ARRAY_BONES] is PackedInt32Array else PackedInt32Array()
	var weights: PackedFloat32Array = src_arr[Mesh.ARRAY_WEIGHTS] if src_arr[Mesh.ARRAY_WEIGHTS] is PackedFloat32Array else PackedFloat32Array()
	var stride := int(bones.size() / maxi(1, verts.size())) if not bones.is_empty() else 0
	var bxf := _build_bone_globals(mi)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var centroid := Vector3.ZERO
	var v_world := PackedVector3Array()
	v_world.resize(removed_idxs.size())
	for k in removed_idxs.size():
		var vi := removed_idxs[k]
		var wp := mi.global_transform * verts[vi]
		if stride > 0 and not bxf.is_empty():
			var acc := Vector3.ZERO
			var tw := 0.0
			for j in stride:
				var w := weights[vi * stride + j]
				if w > 0.0001 and bones[vi * stride + j] < bxf.size():
					acc += (bxf[bones[vi * stride + j]] * verts[vi]) * w
					tw += w
			if tw > 0.0001:
				wp = acc / tw
		v_world[k] = wp
		centroid += wp
	centroid /= float(maxi(1, v_world.size()))
	if not centroid.is_finite():
		centroid = world_origin
	for k in removed_idxs.size():
		var vi := removed_idxs[k]
		if vi < norms.size():
			st.set_normal(norms[vi])
		if vi < uvs.size():
			st.set_uv(uvs[vi])
		st.add_vertex(v_world[k] - centroid)
	var dm := st.commit()
	var dmi := MeshInstance3D.new()
	dmi.mesh = dm
	dmi.material_override = sd["mat"]
	_debris_parent.add_child(dmi)
	dmi.global_position = centroid
	_debris_list.append({
		"node": dmi,
		"vel": Vector3(_rng.randf_range(-0.18, 0.18), 0.10, _rng.randf_range(-0.18, 0.18)),
		"ang": Vector3(_rng.randf_range(-2.8, 2.8), _rng.randf_range(-2.0, 2.0), _rng.randf_range(-2.8, 2.8)),
		"age": 0.0,
	})


func pull_press(camera: Camera3D, screen: Vector2) -> bool:
	pull_release()
	_pull_cam = camera
	_pull_origin_px = screen
	_pull_plane_n = camera.global_basis.z.normalized()

	# Compete between live EzCloth chain and garment surface
	var best_ez := {}
	var best_ez_px := 28.0
	var best_ez_d := INF
	if ez_sim != null:
		for pid in ez_sim.get_part_ids():
			for ci in ez_sim.get_chain_count(pid):
				var pts: PackedVector3Array = ez_sim.get_live_chain_world_points(pid, ci)
				for ri in range(1, pts.size()):
					var a := pts[ri - 1]
					var b := pts[ri]
					if camera.is_position_behind(a) or camera.is_position_behind(b):
						continue
					var sa := camera.unproject_position(a)
					var sb := camera.unproject_position(b)
					var seg := sb - sa
					var t := clampf((screen - sa).dot(seg) / maxf(seg.length_squared(), 1e-6), 0.0, 1.0)
					var sd_px := screen.distance_to(sa.lerp(sb, t))
					var w := a.lerp(b, t)
					var depth := camera.global_position.distance_to(w)
					if sd_px < best_ez_px and depth < best_ez_d:
						best_ez_px = sd_px
						best_ez_d = depth
						best_ez = {"part": pid, "chain": ci, "row": ri, "world": w}

	var hit := raycast_cloth(camera, screen, true)
	if not best_ez.is_empty() and (hit.is_empty() or best_ez_d <= float(hit["distance"]) + 0.06):
		pull_mode = "ez"
		pull_held = true
		pull_active = true
		_pull_ez_part = str(best_ez["part"])
		_pull_ez_chain = int(best_ez["chain"])
		_pull_ez_row = int(best_ez["row"])
		_pull_world_start = best_ez["world"]
		_pull_target_world = Vector3.ZERO
		_pull_cur_world = Vector3.ZERO
		_pull_vel_world = Vector3.ZERO
		_pull_ez_strength = 1.0
		_pull_ez_age = 0.0
		_pull_ez_neighbors.clear()
		for ci2 in ez_sim.get_chain_count(_pull_ez_part):
			var pts2: PackedVector3Array = ez_sim.get_live_chain_world_points(_pull_ez_part, ci2)
			if pts2.size() <= 1:
				continue
			var ri2 := mini(_pull_ez_row, pts2.size() - 1)
			var dist_n := pts2[ri2].distance_to(_pull_world_start)
			var gain := 1.0 if ci2 == _pull_ez_chain else maxf(0.0, 1.0 - dist_n / 0.22) * 0.72
			if gain > 0.05:
				_pull_ez_neighbors.append({"part": _pull_ez_part, "chain": ci2, "row": ri2, "gain": gain})
		return true

	if not hit.is_empty():
		pull_mode = "suit"
		pull_held = true
		pull_active = true
		_pull_center = hit["rest"]
		_pull_world_start = hit["world"]
		_pull_target_world = Vector3.ZERO
		_pull_cur_world = Vector3.ZERO
		_pull_vel_world = Vector3.ZERO
		_upload_pull()
		return true
	return false


func _screen_plane_world(camera: Camera3D, screen: Vector2, anchor: Vector3) -> Vector3:
	var ro := camera.project_ray_origin(screen)
	var rd := camera.project_ray_normal(screen).normalized()
	var pl := Plane(_pull_plane_n, anchor)
	var inter: Variant = pl.intersects_ray(ro, rd)
	return inter if inter != null else anchor


func pull_move(screen: Vector2) -> void:
	if not pull_held or _pull_cam == null:
		return
	var p := _screen_plane_world(_pull_cam, screen, _pull_world_start)
	var delta := p - _pull_world_start
	if pull_mode == "suit" and delta.length() > PULL_TEAR_DIST:
		_record_circular_tear(_pull_center)
		pull_release()
		return
	var max_l := 0.16 if pull_mode == "ez" else PULL_LIMIT
	_pull_target_world = delta.limit_length(max_l)


func pull_release() -> void:
	pull_held = false
	_pull_target_world = Vector3.ZERO


func press_begin(camera: Camera3D, screen: Vector2) -> void:
	press_held = true
	press_move(camera, screen)
	if _press_touching:
		_press_vel = 1.18


func press_move(camera: Camera3D, screen: Vector2) -> void:
	if not press_held:
		return
	var hit := raycast_cloth(camera, screen, false)
	_press_touching = not hit.is_empty()
	if not _press_touching:
		return
	_press_target = hit["rest"]
	_press_axis = camera.project_ray_normal(screen).normalized()
	if not _press_active or _press_center.distance_squared_to(_press_target) > 0.014:
		_press_center = _press_target
		press_depth = 0.0
		_press_vel = 0.0
	_press_active = true


func press_release() -> void:
	press_held = false
	_press_touching = false


func water_begin(camera: Camera3D, screen: Vector2) -> bool:
	_water_cam = camera
	# Check EzCloth chains first for wet gravity droop
	var ez_hit := {}
	if ez_sim != null:
		var best_px := 28.0
		var best_d := INF
		for pid in ez_sim.get_part_ids():
			for ci in ez_sim.get_chain_count(pid):
				var pts: PackedVector3Array = ez_sim.get_live_chain_world_points(pid, ci)
				for ri in range(1, pts.size()):
					if camera.is_position_behind(pts[ri - 1]) or camera.is_position_behind(pts[ri]):
						continue
					var sa := camera.unproject_position(pts[ri - 1])
					var sb := camera.unproject_position(pts[ri])
					var seg := sb - sa
					var t := clampf((screen - sa).dot(seg) / maxf(seg.length_squared(), 1e-6), 0.0, 1.0)
					var sd_px := screen.distance_to(sa.lerp(sb, t))
					var w := pts[ri - 1].lerp(pts[ri], t)
					var d := camera.global_position.distance_to(w)
					if sd_px < best_px and d < best_d:
						best_px = sd_px
						best_d = d
						ez_hit = {"part": pid, "chain": ci, "world": w}

	var hit := raycast_cloth(camera, screen, false)
	if hit.is_empty() and ez_hit.is_empty():
		return false
	water_held = true
	if not hit.is_empty():
		_wet_aim_rest = hit["rest"]
		_wet_aim_world = hit["world"]
	else:
		_wet_aim_rest = ez_hit["world"]
		_wet_aim_world = ez_hit["world"]
	_wet_aim_chain = ez_hit
	_launch_water_shot()
	return true


func water_release() -> void:
	water_held = false


func _launch_water_shot() -> void:
	if _water_cam == null:
		return
	var origin := _water_cam.global_position + _water_cam.global_basis.x * 0.16 - _water_cam.global_basis.y * 0.18 - _water_cam.global_basis.z * 0.25
	_wet_shots.append({
		"from": origin,
		"to": _wet_aim_world,
		"rest": _wet_aim_rest,
		"chain": _wet_aim_chain.duplicate(),
		"t": 0.0,
	})
	_wet_repeat = 0.14


func advance(dt: float, paused: bool) -> void:
	if paused:
		return
	var sdt := minf(dt, 0.05)

	# 1) Tears hold & self-repair
	var tear_dirty := false
	for i in MAX_CUTS:
		if _cut_active[i] == 0:
			continue
		_cut_ages[i] += sdt
		var next_c := 0.0 if _cut_ages[i] <= TEAR_HOLD else clampf((_cut_ages[i] - TEAR_HOLD) / TEAR_REPAIR, 0.0, 1.0)
		if not is_equal_approx(next_c, _cut_closure[i]):
			_cut_closure[i] = next_c
			tear_dirty = true
		if next_c >= 1.0:
			_cut_active[i] = 0
	if tear_dirty:
		_upload_tears()

	# 2) Press spring (120Hz)
	if _press_active:
		_press_time += sdt
		while _press_time >= PRESS_STEP:
			_press_time -= PRESS_STEP
			_press_center = _press_center.lerp(_press_target, 1.0 - exp(-54.0 * PRESS_STEP))
			var goal := PRESS_DEPTH if _press_touching else 0.0
			_press_vel += ((goal - press_depth) * 780.0 - _press_vel * (36.0 if _press_touching else 16.0)) * PRESS_STEP
			press_depth = clampf(press_depth + _press_vel * PRESS_STEP, -PRESS_DEPTH * 0.5, PRESS_DEPTH * 1.25)
		if not _press_touching and absf(press_depth) < 0.00008 and absf(_press_vel) < 0.002:
			press_depth = 0.0
			_press_vel = 0.0
			_press_active = false
		var disp := _press_axis * press_depth
		for mat in all_materials:
			mat.set_shader_parameter("press_center", _press_center)
			mat.set_shader_parameter("press_offset", disp)
		for om in outline_materials:
			om.set_shader_parameter("press_center", _press_center)
			om.set_shader_parameter("press_offset", disp)

	# 3) Pull spring (suit radial & EzCloth chains)
	if pull_active:
		if pull_mode == "suit":
			_pull_vel_world += ((_pull_target_world - _pull_cur_world) * 190.0 - _pull_vel_world * 18.0) * sdt
			_pull_cur_world += _pull_vel_world * sdt
			if not pull_held and _pull_cur_world.length() < 0.0006 and _pull_vel_world.length() < 0.005:
				_pull_cur_world = Vector3.ZERO
				pull_active = false
				pull_mode = ""
			_upload_pull()
		elif pull_mode == "ez" and ez_sim != null:
			_pull_vel_world += ((_pull_target_world - _pull_cur_world) * 175.0 - _pull_vel_world * 16.0) * sdt
			_pull_cur_world += _pull_vel_world * sdt
			if not pull_held:
				_pull_ez_age += sdt
				_pull_ez_strength = maxf(0.0, 1.0 - _pull_ez_age / 0.28)
			for nb in _pull_ez_neighbors:
				ez_sim.set_chain_pull(nb["part"], int(nb["chain"]), int(nb["row"]), _pull_cur_world * float(nb["gain"]), _pull_ez_strength)
			if not pull_held and _pull_ez_strength <= 0.001:
				ez_sim.clear_pull()
				pull_active = false
				pull_mode = ""

	# 4) Water jet & drying
	_wet_elapsed += sdt
	if water_held:
		_wet_repeat -= sdt
		if _wet_repeat <= 0.0:
			_launch_water_shot()
	for i in range(_wet_shots.size() - 1, -1, -1):
		var sh: Dictionary = _wet_shots[i]
		sh["t"] = float(sh["t"]) + sdt
		if float(sh["t"]) >= JET_SHOT_TIME:
			_apply_wet_hit(sh["rest"], sh["to"], sh["chain"])
			_wet_shots.remove_at(i)
	for i in range(_wet_drops.size() - 1, -1, -1):
		var dr: Dictionary = _wet_drops[i]
		dr["age"] = float(dr["age"]) + sdt
		dr["vel"] = (dr["vel"] as Vector3) + Vector3(0.0, -4.5, 0.0) * sdt
		dr["pos"] = (dr["pos"] as Vector3) + (dr["vel"] as Vector3) * sdt
		if float(dr["age"]) > 0.55 or (dr["pos"] as Vector3).y < 0.0:
			_wet_drops.remove_at(i)

	var max_w := 0.0
	var active_cnt := 0
	for i in WET_SLOTS:
		if _wet_active[i] == 0:
			continue
		var age := _wet_elapsed - _wet_last_hit[i]
		var w := 1.0 if age <= WET_DRY_DELAY else clampf(1.0 - (age - WET_DRY_DELAY) / WET_DRY_DUR, 0.0, 1.0)
		var sp := _wet_spots[i]
		sp.w = w
		_wet_spots[i] = sp
		if w <= 0.001:
			_wet_active[i] = 0
		else:
			max_w = maxf(max_w, w)
			active_cnt = i + 1
	wetness = max_w
	if ez_sim != null and not _wet_chain_vals.is_empty():
		var dead_keys: Array = []
		for ck in _wet_chain_vals.keys():
			var rec: Dictionary = _wet_chain_vals[ck]
			var age_c := _wet_elapsed - float(rec["last_hit"])
			var wc := 1.0 if age_c <= WET_DRY_DELAY else clampf(1.0 - (age_c - WET_DRY_DELAY) / WET_DRY_DUR, 0.0, 1.0)
			var parts_k := str(ck).split(":")
			ez_sim.set_chain_wetness(parts_k[0], int(parts_k[1]), wc)
			if wc <= 0.001:
				dead_keys.append(ck)
		for dk in dead_keys:
			_wet_chain_vals.erase(dk)

	for mat in all_materials:
		mat.set_shader_parameter("wet_count", active_cnt)
		mat.set_shader_parameter("wet_spots", _wet_spots)
		mat.set_shader_parameter("wet_time", _wet_elapsed)
	_update_water_multimesh()

	# 5) Falling cut debris
	for i in range(_debris_list.size() - 1, -1, -1):
		var d: Dictionary = _debris_list[i]
		var node: MeshInstance3D = d["node"]
		d["age"] = float(d["age"]) + sdt
		var vel: Vector3 = d["vel"]
		vel.y -= 6.8 * sdt
		vel *= exp(-0.8 * sdt)
		d["vel"] = vel
		node.global_position += vel * sdt
		var ang: Vector3 = d["ang"]
		node.rotation += ang * sdt
		if node.global_position.y < -0.5 or float(d["age"]) > 3.6:
			node.queue_free()
			_debris_list.remove_at(i)


func _apply_wet_hit(rest_p: Vector3, world_p: Vector3, chain_info: Dictionary) -> void:
	var best_slot := 0
	var oldest := INF
	for i in WET_SLOTS:
		if _wet_active[i] == 0:
			best_slot = i
			break
		if _wet_last_hit[i] < oldest:
			oldest = _wet_last_hit[i]
			best_slot = i
	_wet_spots[best_slot] = Vector4(rest_p.x, rest_p.y, rest_p.z, 1.0)
	_wet_last_hit[best_slot] = _wet_elapsed
	_wet_active[best_slot] = 1
	if not chain_info.is_empty() and ez_sim != null:
		var key := str(chain_info["part"]) + ":" + str(chain_info["chain"])
		_wet_chain_vals[key] = {"last_hit": _wet_elapsed}
		ez_sim.set_chain_wetness(str(chain_info["part"]), int(chain_info["chain"]), 1.0)
	for _k in 5:
		if _wet_drops.size() >= DROP_CAP:
			break
		_wet_drops.append({
			"pos": world_p,
			"vel": Vector3(_rng.randf_range(-0.6, 0.6), _rng.randf_range(0.25, 0.9), _rng.randf_range(-0.6, 0.6)),
			"age": 0.0,
		})


func _update_water_multimesh() -> void:
	if _jet_mesh == null:
		return
	var idx := 0
	for sh in _wet_shots:
		var p0: Vector3 = sh["from"]
		var p1: Vector3 = sh["to"]
		var u := clampf(float(sh["t"]) / JET_SHOT_TIME, 0.0, 1.0)
		for s in JET_SEGS:
			if idx >= _jet_mesh.instance_count:
				break
			var f := clampf(u - float(s) * 0.035, 0.0, 1.0)
			var pos := p0.lerp(p1, f) + Vector3(0.0, sin(f * PI) * 0.09, 0.0)
			var rad := lerpf(0.011, 0.005, float(s) / float(JET_SEGS))
			_jet_mesh.set_instance_transform(idx, Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * rad), pos))
			_jet_mesh.set_instance_color(idx, Color(0.56, 0.86, 1.0, 0.72 * (1.0 - float(s) / float(JET_SEGS))))
			idx += 1
	for dr in _wet_drops:
		if idx >= _jet_mesh.instance_count:
			break
		var pos: Vector3 = dr["pos"]
		var a := clampf(1.0 - float(dr["age"]) / 0.55, 0.0, 1.0)
		_jet_mesh.set_instance_transform(idx, Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * 0.010), pos))
		_jet_mesh.set_instance_color(idx, Color(0.68, 0.92, 1.0, 0.75 * a))
		idx += 1
	_jet_mesh.visible_instance_count = idx


func _upload_pull() -> void:
	var active := pull_active and pull_mode == "suit"
	for i in 9:
		var t := float(i) / 8.0
		var falloff := pow(1.0 - t, 1.65)
		_pull_offsets[i] = _pull_cur_world * falloff if active else Vector3.ZERO
	for mat in tear_materials:
		mat.set_shader_parameter("pull_active", active)
		mat.set_shader_parameter("pull_center", _pull_center)
		mat.set_shader_parameter("pull_radius", PULL_RADIUS)
		mat.set_shader_parameter("pull_limit", PULL_LIMIT)
		mat.set_shader_parameter("pull_offsets", _pull_offsets)
	for om in outline_materials:
		om.set_shader_parameter("pull_active", active)
		om.set_shader_parameter("pull_center", _pull_center)
		om.set_shader_parameter("pull_radius", PULL_RADIUS)
		om.set_shader_parameter("pull_offsets", _pull_offsets)


func set_active(active: bool) -> void:
	if is_instance_valid(_jet_node):
		_jet_node.visible = active


func dispose() -> void:
	if is_instance_valid(model_root) and model_root.is_inside_tree():
		reset_all()
	else:
		for d in _debris_list:
			if is_instance_valid(d["node"]):
				(d["node"] as Node).queue_free()
		_debris_list.clear()
	if is_instance_valid(_jet_node):
		_jet_node.queue_free()
		_jet_node = null


func reset_all() -> void:
	var had_ez_cuts := ez_cut_count > 0
	cut_count = 0
	ez_cut_count = 0
	_cut_paths.fill(Vector4.ZERO)
	_cut_bounds.fill(Vector4.ZERO)
	_cut_closure.fill(0.0)
	_cut_ages.fill(0.0)
	_cut_active.fill(0)
	_upload_tears()

	pull_held = false
	pull_active = false
	pull_mode = ""
	_pull_cur_world = Vector3.ZERO
	_pull_target_world = Vector3.ZERO
	_pull_vel_world = Vector3.ZERO
	_pull_ez_neighbors.clear()
	_upload_pull()

	press_held = false
	_press_touching = false
	_press_active = false
	press_depth = 0.0
	_press_vel = 0.0
	for mat in all_materials:
		mat.set_shader_parameter("press_offset", Vector3.ZERO)
	for om in outline_materials:
		om.set_shader_parameter("press_offset", Vector3.ZERO)

	water_held = false
	wetness = 0.0
	_wet_shots.clear()
	_wet_drops.clear()
	_wet_chain_vals.clear()
	_wet_spots.fill(Vector4.ZERO)
	_wet_active.fill(0)
	_wet_last_hit.fill(-100000.0)
	for mat in all_materials:
		mat.set_shader_parameter("wet_count", 0)
		mat.set_shader_parameter("wet_spots", _wet_spots)
	if _jet_mesh != null:
		_jet_mesh.visible_instance_count = 0

	# Restore pruned hair/skirt triangles
	if had_ez_cuts:
		for sd in _cut_surfaces:
			var orig: PackedInt32Array = sd["orig_indices"]
			sd["active_indices"] = orig.duplicate()
			var mi: MeshInstance3D = sd["mi"]
			var surf_idx := int(sd["surf"])
			var am := mi.mesh as ArrayMesh
			if am != null and surf_idx < am.get_surface_count():
				var all_arrs: Array = []
				var all_fmts: Array = []
				var all_mats: Array = []
				for k in am.get_surface_count():
					var a := am.surface_get_arrays(k)
					if k == surf_idx:
						a = (sd["arr"] as Array).duplicate()
						a[Mesh.ARRAY_INDEX] = orig.duplicate()
					all_arrs.append(a)
					all_fmts.append(am.surface_get_format(k))
					all_mats.append(am.surface_get_material(k))
				am.clear_surfaces()
				for k in all_arrs.size():
					am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, all_arrs[k], [], {}, all_fmts[k])
					if all_mats[k] != null:
						am.surface_set_material(k, all_mats[k])

	for d in _debris_list:
		if is_instance_valid(d["node"]):
			(d["node"] as Node).queue_free()
	_debris_list.clear()

	if ez_sim != null:
		ez_sim.reset_cuts()
		ez_sim.clear_pull()
		ez_sim.clear_wetness()


func sync_mesh_lod() -> void:
	## Refresh cached surface indices after ModelLod swaps triangle index buffers,
	## and reapply any active EzCloth hair/skirt cuts cleanly.
	for cs: Dictionary in _cloth_surfaces:
		var mi: MeshInstance3D = cs["mi"]
		var si := int(cs["surf"])
		if is_instance_valid(mi) and mi.mesh != null and si < mi.mesh.get_surface_count():
			var arr := mi.mesh.surface_get_arrays(si)
			if arr.size() > Mesh.ARRAY_INDEX and arr[Mesh.ARRAY_INDEX] is PackedInt32Array:
				cs["indices"] = (arr[Mesh.ARRAY_INDEX] as PackedInt32Array).duplicate()

	if ez_sim == null or not _cut_surfaces_ready or _cut_surfaces.is_empty():
		return
	var touched_meshes := {}
	for sd: Dictionary in _cut_surfaces:
		var mi: MeshInstance3D = sd["mi"]
		var si := int(sd["surf"])
		if not is_instance_valid(mi) or mi.mesh == null or si >= mi.mesh.get_surface_count():
			continue
		var arr := mi.mesh.surface_get_arrays(si)
		var idxs: PackedInt32Array = arr[Mesh.ARRAY_INDEX] if arr[Mesh.ARRAY_INDEX] is PackedInt32Array else PackedInt32Array()
		sd["arr"] = arr
		sd["fmt"] = mi.mesh.surface_get_format(si)
		sd["orig_indices"] = idxs.duplicate()
		if ez_cut_count <= 0:
			sd["active_indices"] = idxs.duplicate()
			continue
		var op: Array[String] = sd["owners_part"]
		var oc: PackedInt32Array = sd["owners_chain"]
		var orow: PackedInt32Array = sd["owners_row"]
		var kept := PackedInt32Array()
		var pruned := false
		for t in range(0, idxs.size() - 2, 3):
			var ia := idxs[t]
			var ib := idxs[t + 1]
			var ic := idxs[t + 2]
			var drop := false
			for vi in [ia, ib, ic]:
				var cut_r: int = ez_sim.get_chain_cut_row(op[vi], oc[vi]) if oc[vi] >= 0 else -1
				if cut_r >= 0 and orow[vi] >= maxi(0, cut_r - 1):
					drop = true
					break
			if drop:
				pruned = true
			else:
				kept.append(ia)
				kept.append(ib)
				kept.append(ic)
		sd["active_indices"] = kept
		if pruned:
			if not touched_meshes.has(mi):
				touched_meshes[mi] = {}
			(touched_meshes[mi] as Dictionary)[si] = sd

	for mi in touched_meshes.keys():
		var src_am := (mi as MeshInstance3D).mesh as ArrayMesh
		if src_am == null:
			continue
		var ovs: Array[Material] = []
		for k in src_am.get_surface_count():
			ovs.append((mi as MeshInstance3D).get_surface_override_material(k))
		var new_am := ArrayMesh.new()
		new_am.custom_aabb = src_am.custom_aabb
		var sd_map: Dictionary = touched_meshes[mi]
		for k in src_am.get_surface_count():
			var a := src_am.surface_get_arrays(k)
			var fmt := src_am.surface_get_format(k)
			var sm := src_am.surface_get_material(k)
			if sd_map.has(k):
				var sd: Dictionary = sd_map[k]
				a = (sd["arr"] as Array).duplicate()
				var kept: PackedInt32Array = sd["active_indices"]
				a[Mesh.ARRAY_INDEX] = kept if kept.size() >= 3 else PackedInt32Array([0, 0, 0])
			new_am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a, [], {}, fmt)
			if sm != null:
				new_am.surface_set_material(k, sm)
		(mi as MeshInstance3D).mesh = new_am
		for k in ovs.size():
			if ovs[k] != null:
				(mi as MeshInstance3D).set_surface_override_material(k, ovs[k])
