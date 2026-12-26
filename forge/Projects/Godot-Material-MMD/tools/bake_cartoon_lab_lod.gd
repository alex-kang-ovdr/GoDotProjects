extends SceneTree
## Bake artifact-free, surface-aware LOD 0/1/2 triangle index lists for Cartoon Lab characters.
## CC0 actors -> cartoon_lab_lod.res; local R&D actors -> cartoon_lab_lod_research.res.
## Run: Godot_v4.7.2-stable_win64_console.exe --headless --path . -s res://tools/bake_cartoon_lab_lod.gd

const CC0_ACTORS := ["shino", "vita", "vivi"]
const RESEARCH_ACTORS := ["firefly", "furina", "kiana_hof", "ellen_campus", "nocturne"]
const ASSETS_DIR := "D:/Github/output/ezcloth-cartoon-lab/assets"
const CC0_OUT_PATH := "D:/Github/output/ezcloth-cartoon-lab/assets/cartoon_lab_lod.res"
const RESEARCH_OUT_PATH := "D:/Github/output/ezcloth-cartoon-lab/assets/cartoon_lab_lod_research.res"

func _initialize() -> void:
	call_deferred("_run")

func _pick_candidate(candidates: Array, target_ratio: float, min_ratio: float, max_ratio: float, orig_size: int, fallback: PackedInt32Array) -> PackedInt32Array:
	var best := fallback
	var best_err := INF
	for alt: PackedInt32Array in candidates:
		var r := float(alt.size()) / float(orig_size)
		if r < min_ratio or r > max_ratio:
			continue
		var err := absf(r - target_ratio)
		if err < best_err:
			best_err = err
			best = alt
	return best

func _bake_group(actors: Array, out_path: String, is_research: bool) -> bool:
	var res := Resource.new()
	var ok_all := true
	for role_v in actors:
		var role := str(role_v)
		var glb_path := ASSETS_DIR.path_join(role + ".glb")
		if not FileAccess.file_exists(glb_path):
			push_error("Missing GLB: " + glb_path)
			return false
		var doc := GLTFDocument.new()
		var state := GLTFState.new()
		var import_flags := GLTFDocument.IMPORT_FLAG_FORCE_DISABLE_MESH_COMPRESSION if role == "nocturne" else 0
		var err := doc.append_from_buffer(FileAccess.get_file_as_bytes(glb_path), "", state, import_flags)
		if err != OK:
			push_error("GLTF parse failed for %s (%d)" % [role, err])
			return false
		var scene := doc.generate_scene(state) as Node3D
		if scene == null:
			push_error("GLTF scene null for %s" % role)
			return false
		root.add_child(scene)
		var models := {}
		var tot0 := 0
		var tot1 := 0
		var tot2 := 0
		var min_tris := 500 if is_research else 900
		for n in scene.find_children("*", "MeshInstance3D", true, false):
			var mi := n as MeshInstance3D
			var mesh := mi.mesh as ArrayMesh
			if mesh == null or mi.name.begins_with("SimMesh_"):
				continue
			var has_bs := mesh.get_blend_shape_count() > 0
			var is_hair := str(mi.name).to_lower().contains("hair") or str(mi.name).to_lower().contains("fringe")
			var surfaces := {}
			for i in mesh.get_surface_count():
				var arrays := mesh.surface_get_arrays(i)
				var ids: PackedInt32Array = arrays[Mesh.ARRAY_INDEX] if arrays[Mesh.ARRAY_INDEX] is PackedInt32Array else PackedInt32Array()
				var tri0 := ids.size() / 3
				tot0 += tri0
				# Protect blendshape faces, unskinned meshes, and thin detail surfaces
				if has_bs or mi.skin == null or tri0 < min_tris:
					tot1 += tri0
					tot2 += tri0
					continue
				var candidates: Array = []
				var passes := [[30.0, 15.0], [45.0, 25.0]]
				for p_cfg in passes:
					var importer := ImporterMesh.new()
					importer.add_surface(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {}, null, "", mesh.surface_get_format(i))
					importer.generate_lods(float(p_cfg[0]), float(p_cfg[1]), [])
					for j in importer.get_surface_lod_count(0):
						var alt := importer.get_surface_lod_indices(0, j)
						if alt.size() >= 3 and alt.size() < ids.size():
							candidates.append(alt)

				# Surface-aware LOD budgets preventing skin-poke through garments and hair-bang tears
				var t1 := 0.72
				var min1 := 0.55
				var max1 := 0.85
				var t2 := 0.50
				var min2 := 0.45
				var max2 := 0.75
				if role == "nocturne":
					t1 = 0.50; min1 = 0.40; max1 = 0.65
					t2 = 0.28; min2 = 0.20; max2 = 0.40
				elif is_research and tri0 >= 2500:
					t1 = 0.52; min1 = 0.42; max1 = 0.85
					t2 = 0.28; min2 = 0.18; max2 = 0.48
				elif is_research:
					t1 = 0.72; min1 = 0.55; max1 = 0.85
					t2 = 0.50; min2 = 0.42; max2 = 0.75
				elif is_hair and tri0 >= 8000:
					t1 = 0.55; min1 = 0.45; max1 = 0.75
					t2 = 0.30; min2 = 0.24; max2 = 0.45
				elif is_hair and tri0 >= 6000:
					t1 = 0.55; min1 = 0.45; max1 = 0.75
					t2 = 0.50; min2 = 0.45; max2 = 0.72
				elif is_hair:
					t1 = 0.70; min1 = 0.55; max1 = 0.88
					t2 = 0.50; min2 = 0.45; max2 = 0.72

				var best1 := _pick_candidate(candidates, t1, min1, max1, ids.size(), ids)
				var best2 := _pick_candidate(candidates, t2, min2, max2, ids.size(), best1)
				if best2.size() > best1.size():
					best2 = best1
				if best1.size() >= ids.size() and best2.size() >= ids.size():
					tot1 += tri0
					tot2 += tri0
					continue
				tot1 += best1.size() / 3
				tot2 += best2.size() / 3
				surfaces[i] = [hash(ids), best1, best2]
				print("  LOD %s %s[%d]: %d -> %d -> %d tris" % [role, mi.name, i, tri0, best1.size() / 3, best2.size() / 3])
			if not surfaces.is_empty():
				models[str(mi.name)] = surfaces
		scene.queue_free()
		if models.is_empty() or not (tot0 > tot1 and tot1 > tot2):
			push_error("LOD reduction failed for %s: %d -> %d -> %d" % [role, tot0, tot1, tot2])
			ok_all = false
		else:
			print("LOD_SUMMARY %s: %d -> %d -> %d tris" % [role, tot0, tot1, tot2])
		res.set_meta(role, models)
	if not ok_all:
		return false
	var save_err := ResourceSaver.save(res, out_path, ResourceSaver.FLAG_COMPRESS)
	if save_err != OK:
		push_error("Failed saving LOD resource: %d" % save_err)
		return false
	print("LOD_SAVED %s (%d bytes)" % [out_path, FileAccess.get_file_as_bytes(out_path).size()])
	return true

func _run() -> void:
	var force_research := OS.get_cmdline_user_args().has("--research")
	if not _bake_group(CC0_ACTORS, CC0_OUT_PATH, false):
		quit(1)
		return
	var have_all_research := true
	for role in RESEARCH_ACTORS:
		if not FileAccess.file_exists(ASSETS_DIR.path_join(role + ".glb")):
			have_all_research = false
			break
	if have_all_research or force_research:
		if not _bake_group(RESEARCH_ACTORS, RESEARCH_OUT_PATH, true):
			quit(1)
			return
	quit(0)
