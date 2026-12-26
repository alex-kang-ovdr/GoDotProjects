extends RefCounted
## Share the original rig, CUSTOM0 rest coords, blendshapes, and materials.
## Only triangle draw indices change across LOD 0 / 1 / 2.

const DEFAULT_PATH := "res://cartoon_lab/cartoon_lab_lod.res"
const RESEARCH_PATH := "res://cartoon_lab/cartoon_lab_lod_research.res"

var entries: Array[Dictionary] = []
var triangles := 0
var lod_triangles := [0, 0, 0]
var _fixed := 0
var _current_level := 0


func bind(model_root: Node3D, role: String, fallback_res_path := "") -> void:
	entries.clear()
	_fixed = 0
	triangles = 0
	lod_triangles = [0, 0, 0]
	_current_level = 0
	if model_root == null:
		return
	var res: Resource = null
	if ResourceLoader.exists(DEFAULT_PATH):
		res = load(DEFAULT_PATH)
	elif not fallback_res_path.is_empty() and FileAccess.file_exists(fallback_res_path):
		res = ResourceLoader.load(fallback_res_path)
	var models: Dictionary = res.get_meta(role, {}) if res != null else {}
	if models.is_empty():
		var research_res: Resource = null
		if ResourceLoader.exists(RESEARCH_PATH):
			research_res = load(RESEARCH_PATH)
		elif not fallback_res_path.is_empty():
			var sibling := fallback_res_path.get_base_dir().path_join("cartoon_lab_lod_research.res")
			if FileAccess.file_exists(sibling):
				research_res = ResourceLoader.load(sibling)
		if research_res != null:
			models = research_res.get_meta(role, {})

	var t1 := 0
	var t2 := 0
	for node in model_root.find_children("*", "MeshInstance3D", true, false):
		var mi := node as MeshInstance3D
		if mi.mesh == null or mi.name.begins_with("SimMesh_"):
			continue
		var mesh := mi.mesh as ArrayMesh
		if mesh == null:
			continue
		var surfaces: Dictionary = models.get(str(mi.name), {})
		var count0 := 0
		var count1 := 0
		var count2 := 0
		for i in mesh.get_surface_count():
			var idx_len := mesh.surface_get_array_index_len(i)
			var c0 := idx_len / 3
			count0 += c0
			if surfaces.has(i):
				var baked: Array = surfaces[i]
				count1 += (baked[1] as PackedInt32Array).size() / 3
				count2 += (baked[2] as PackedInt32Array).size() / 3
			else:
				count1 += c0
				count2 += c0
		triangles += count0
		t1 += count1
		t2 += count2
		if surfaces.is_empty():
			_fixed += count0
			continue
		var ovs: Array[Material] = []
		for i in mesh.get_surface_count():
			ovs.append(mi.get_surface_override_material(i))
		entries.append({
			"node": mi,
			"source": mesh,
			"surfaces": surfaces,
			"overrides": ovs,
			"cached": {0: mesh},
		})
	lod_triangles = [triangles, t1, t2]


func apply(level: int) -> bool:
	var lv := clampi(level, 0, 2)
	var total := _fixed
	for entry: Dictionary in entries:
		var mi: MeshInstance3D = entry["node"]
		var src: ArrayMesh = entry["source"]
		var cached: Dictionary = entry["cached"]
		var mesh: ArrayMesh = cached.get(lv, null)
		if mesh == null:
			mesh = ArrayMesh.new()
			mesh.custom_aabb = src.custom_aabb
			var surfaces: Dictionary = entry["surfaces"]
			for i in src.get_surface_count():
				var arrays := src.surface_get_arrays(i)
				if surfaces.has(i):
					var baked: Array = surfaces[i]
					if hash(arrays[Mesh.ARRAY_INDEX]) != int(baked[0]):
						push_error("Rebake cartoon_lab_lod.res for %s surface %d" % [mi.name, i])
						return false
					arrays[Mesh.ARRAY_INDEX] = baked[lv]
				mesh.add_surface_from_arrays(src.surface_get_primitive_type(i), arrays, [], {}, src.surface_get_format(i))
				var sm := src.surface_get_material(i)
				if sm != null:
					mesh.surface_set_material(i, sm)
				mesh.surface_set_name(i, src.surface_get_name(i))
			cached[lv] = mesh
		mi.mesh = mesh
		var ovs: Array[Material] = entry["overrides"]
		for i in ovs.size():
			if ovs[i] != null:
				mi.set_surface_override_material(i, ovs[i])
		for i in mesh.get_surface_count():
			total += mesh.surface_get_array_index_len(i) / 3
	triangles = total
	_current_level = lv
	return true
