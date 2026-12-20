extends RefCounted

# Runtime loader for ported SoulWorker Vision assets (.glb, .swanim.json, ShaderSets, FX, CutScenes).

const TOON_SHADER := preload("res://shaders/soulworker_toon.gdshader")
const OUTLINE_SHADER := preload("res://shaders/soulworker_outline.gdshader")

static func load_json(res_or_abs_path: String) -> Variant:
	if not FileAccess.file_exists(res_or_abs_path):
		return null
	var f := FileAccess.open(res_or_abs_path, FileAccess.READ)
	if not f:
		return null
	var json := JSON.new()
	if json.parse(f.get_as_text()) != OK:
		return null
	return json.data

static func load_image_texture(res_or_abs_path: String) -> Texture2D:
	if not FileAccess.file_exists(res_or_abs_path):
		return null
	var img := Image.load_from_file(ProjectSettings.globalize_path(res_or_abs_path))
	if img == null or img.is_empty():
		return null
	return ImageTexture.create_from_image(img)

static func create_toon_material(
	base_col: Color,
	toon_lut: Texture2D = null,
	outline_thickness: float = 0.012,
	shading_mode: int = 0,
	outline_enabled: bool = true
) -> ShaderMaterial:
	var mat := ShaderMaterial.new()
	mat.shader = TOON_SHADER
	mat.set_shader_parameter("shading_mode", shading_mode)
	mat.set_shader_parameter("base_tint", base_col)
	mat.set_shader_parameter("shadow_color", Color(0.54, 0.42, 0.62, 0.55))
	mat.set_shader_parameter("diffuse_hue", 1.0 if shading_mode == 2 else 1.2)
	mat.set_shader_parameter("wrap_bias", 0.5)
	mat.set_shader_parameter("use_wrapped_diffuse", shading_mode == 1)
	mat.set_shader_parameter("use_toon_lut", toon_lut != null and shading_mode != 2)
	if toon_lut != null:
		mat.set_shader_parameter("toon_lut_tex", toon_lut)
	var outline := ShaderMaterial.new()
	outline.shader = OUTLINE_SHADER
	outline.set_shader_parameter("outline_enabled", outline_enabled and outline_thickness > 0.0001)
	outline.set_shader_parameter("outline_thickness", outline_thickness)
	outline.set_shader_parameter("outline_color", Color(0.08, 0.05, 0.10, 1.0))
	outline.set_shader_parameter("base_tint", base_col)
	outline.set_shader_parameter("tint_mix", 0.35)
	mat.next_pass = outline
	return mat

static func apply_shader_set_preset(mat: ShaderMaterial, preset: Dictionary, toon_lut: Texture2D = null) -> void:
	if mat == null:
		return
	var inflate := float(preset.get("inflate", 0.012))
	var sc: Array = preset.get("shadowColor", [0.25, 0.16, 0.28, 0.55])
	if sc.size() >= 4:
		mat.set_shader_parameter("shadow_color", Color(float(sc[0]), float(sc[1]), float(sc[2]), float(sc[3])))
	var gc: Array = preset.get("glowColor", [0.25, 0.65, 1.0, 1.0])
	if gc.size() >= 3:
		mat.set_shader_parameter("glow_color", Color(float(gc[0]), float(gc[1]), float(gc[2]), 1.0))
	var gpow := float(preset.get("glowPower", 0.0))
	mat.set_shader_parameter("glow_power", gpow)
	mat.set_shader_parameter("use_weapon_glow", gpow > 0.1 or str(preset.get("effectName", "")).contains("Weapon"))
	var flow: Array = preset.get("soulFlowSpeed", [0.08, 0.22])
	if flow.size() >= 2:
		mat.set_shader_parameter("soul_flow_speed", Vector2(float(flow[0]), float(flow[1])))
	if toon_lut != null:
		mat.set_shader_parameter("toon_lut_tex", toon_lut)
	if mat.next_pass is ShaderMaterial:
		var ol: ShaderMaterial = mat.next_pass
		ol.set_shader_parameter("outline_thickness", clampf(inflate, 0.0, 0.05))
		ol.set_shader_parameter("outline_enabled", inflate > 0.0001)

static func load_glb_as_toon_node(
	path: String,
	toon_lut: Texture2D = null,
	shading_mode: int = 0,
	outline_enabled: bool = true,
	override_albedo_tex: Texture2D = null
) -> Dictionary:
	var result := {
		"ok": false,
		"node": null,
		"vertices": 0,
		"surfaces": 0,
		"meshes": 0,
		"materials": [],
		"skeleton": null,
		"bone_count": 0,
		"anim_player": null,
	}
	if not FileAccess.file_exists(path):
		result["error"] = "File not found: " + path
		return result
	var bytes := FileAccess.get_file_as_bytes(path)
	if bytes.size() < 12:
		result["error"] = "Invalid GLB size"
		return result
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var err := doc.append_from_buffer(bytes, "", state)
	if err != OK:
		result["error"] = "GLTF parse error: %d" % err
		return result
	var scene := doc.generate_scene(state)
	if scene == null:
		result["error"] = "GLTF generate_scene failed"
		return result
	var root := Node3D.new()
	root.name = path.get_file().get_basename()
	root.add_child(scene)

	var mats: Array[ShaderMaterial] = []
	var mesh_count := 0
	var surf_count := 0
	var vert_count := 0
	var skel_node: Skeleton3D = null
	var anim_node: AnimationPlayer = null
	var stack: Array[Node] = [scene]
	while not stack.is_empty():
		var n: Node = stack.pop_back()
		if n is Skeleton3D and skel_node == null:
			skel_node = n as Skeleton3D
		elif n is AnimationPlayer and anim_node == null:
			anim_node = n as AnimationPlayer
		if n is MeshInstance3D and (n as MeshInstance3D).mesh != null:
			var mi := n as MeshInstance3D
			mesh_count += 1
			var mesh: Mesh = mi.mesh
			for si in mesh.get_surface_count():
				surf_count += 1
				var arrays := mesh.surface_get_arrays(si)
				if arrays.size() > Mesh.ARRAY_VERTEX and arrays[Mesh.ARRAY_VERTEX] != null:
					vert_count += arrays[Mesh.ARRAY_VERTEX].size()
				var orig_mat: Material = mi.get_active_material(si)
				var base_col := Color(0.95, 0.95, 0.97, 1.0)
				var albedo_t: Texture2D = override_albedo_tex
				var mat_name := ""
				if orig_mat != null:
					mat_name = orig_mat.resource_name.to_lower()
				if orig_mat is BaseMaterial3D:
					var bm := orig_mat as BaseMaterial3D
					if override_albedo_tex == null and bm.albedo_texture != null:
						albedo_t = bm.albedo_texture
					base_col = Color.WHITE if albedo_t != null else bm.albedo_color
				var ol_thick := 0.012 if outline_enabled and shading_mode != 2 else 0.0
				var tmat := create_toon_material(base_col, toon_lut, ol_thick, shading_mode, outline_enabled and shading_mode != 2)
				if albedo_t != null:
					tmat.set_shader_parameter("albedo_tex", albedo_t)
				# Auto-match surface material names to SoulWorker ShaderSets styling defaults
				if shading_mode != 2:
					if "hair" in mat_name:
						tmat.set_shader_parameter("use_hair_specular", true)
						tmat.set_shader_parameter("rim_intensity", 0.55)
						tmat.set_shader_parameter("specular_intensity", 0.72)
						tmat.set_shader_parameter("shadow_color", Color(0.55, 0.38, 0.56, 0.52))
					elif "face" in mat_name or "skin" in mat_name or "body" in mat_name:
						tmat.set_shader_parameter("use_body_tint", true)
						tmat.set_shader_parameter("shadow_color", Color(0.85, 0.56, 0.53, 0.45))
						tmat.set_shader_parameter("specular_intensity", 0.12)
					elif "weapon" in mat_name:
						tmat.set_shader_parameter("use_weapon_glow", true)
						tmat.set_shader_parameter("glow_power", 4.5)
						tmat.set_shader_parameter("rim_intensity", 0.65)
				mi.set_surface_override_material(si, tmat)
				mats.append(tmat)
		for child in n.get_children():
			stack.append(child)

	# Normalize scale & ground placement for comfortable studio framing
	var bounds := _compute_aabb(scene)
	if bounds.size.length() > 0.001:
		var max_dim := maxf(bounds.size.x, maxf(bounds.size.y, bounds.size.z))
		var target_scale := 1.65 / maxf(0.05, max_dim)
		scene.scale = Vector3.ONE * target_scale
		var center := bounds.get_center() * target_scale
		scene.position = Vector3(-center.x, -bounds.position.y * target_scale, -center.z)

	result["ok"] = true
	result["node"] = root
	result["vertices"] = vert_count
	result["surfaces"] = surf_count
	result["meshes"] = mesh_count
	result["materials"] = mats
	result["skeleton"] = skel_node
	result["bone_count"] = skel_node.get_bone_count() if skel_node != null else 0
	result["anim_player"] = anim_node
	return result

static func apply_swanim_pose_to_skeleton(skel: Skeleton3D, swanim: Dictionary, clip_idx: int, time_sec: float) -> void:
	if skel == null:
		return
	var bones_meta: Array = swanim.get("bones", [])
	var clips: Array = swanim.get("clips", [])
	if bones_meta.is_empty() or clips.is_empty():
		return
	var clip: Dictionary = clips[clampi(clip_idx, 0, clips.size() - 1)]
	var times: Array = clip.get("times", [])
	if times.is_empty():
		return
	var duration := maxf(0.016, float(clip.get("duration", 1.0)))
	var t_local := fposmod(time_sec, duration)
	var t0_val := float(times[0])
	var target_t := t0_val + t_local

	var k0 := 0
	var k1 := 0
	var alpha := 0.0
	for i in range(times.size() - 1):
		var ta := float(times[i])
		var tb := float(times[i + 1])
		if target_t >= ta and target_t <= tb:
			k0 = i
			k1 = i + 1
			alpha = clampf((target_t - ta) / maxf(0.0001, tb - ta), 0.0, 1.0)
			break
		if i == times.size() - 2:
			k0 = times.size() - 1
			k1 = k0
			alpha = 0.0

	var positions: Array = clip.get("positions", [])
	var rotations: Array = clip.get("rotations", [])
	for bi in bones_meta.size():
		var bmeta: Dictionary = bones_meta[bi]
		var bname := str(bmeta.get("name", ""))
		var skel_idx := skel.find_bone(bname)
		if skel_idx < 0:
			continue
		if k0 < positions.size() and bi < (positions[k0] as Array).size():
			var p0a: Array = positions[k0][bi]
			var p1a: Array = positions[k1][bi] if k1 < positions.size() and bi < (positions[k1] as Array).size() else p0a
			var p0 := Vector3(float(p0a[0]), float(p0a[1]), float(p0a[2]))
			var p1 := Vector3(float(p1a[0]), float(p1a[1]), float(p1a[2]))
			skel.set_bone_pose_position(skel_idx, p0.lerp(p1, alpha))
		if k0 < rotations.size() and bi < (rotations[k0] as Array).size():
			var q0a: Array = rotations[k0][bi]
			var q1a: Array = rotations[k1][bi] if k1 < rotations.size() and bi < (rotations[k1] as Array).size() else q0a
			var q0 := Quaternion(float(q0a[0]), float(q0a[1]), float(q0a[2]), float(q0a[3])).normalized()
			var q1 := Quaternion(float(q1a[0]), float(q1a[1]), float(q1a[2]), float(q1a[3])).normalized()
			if q0.dot(q1) < 0.0:
				q1 = -q1
			skel.set_bone_pose_rotation(skel_idx, q0.slerp(q1, alpha))

static func _compute_aabb(node: Node) -> AABB:
	var has_box := false
	var box := AABB()
	var stack: Array[Node] = [node]
	while not stack.is_empty():
		var n: Node = stack.pop_back()
		if n is MeshInstance3D and (n as MeshInstance3D).mesh != null:
			var local_box: AABB = (n as MeshInstance3D).mesh.get_aabb()
			if not has_box:
				box = local_box
				has_box = true
			else:
				box = box.merge(local_box)
		for child in n.get_children():
			stack.append(child)
	return box if has_box else AABB(Vector3(-0.5, 0, -0.5), Vector3.ONE)
