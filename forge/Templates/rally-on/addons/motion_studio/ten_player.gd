extends MeshInstance3D

const Ten = preload("res://addons/motion_studio_ezcloth/runtime/ten.gd")
const DIR := "res://.local-assets/TEN/"
const MAP := [-1,0,-1,1,2,3,4,5,6,7,8,9,10,11,12,13,14]
const TURN := Basis(Vector3.UP, PI)
var model := Ten.new()
var geometry := ArrayMesh.new()
var body_mesh := ArrayMesh.new()
var skeleton_node := Skeleton3D.new()
var fabrics := []
var offset := Vector3.ZERO
var initialized := false
var resets := 0
var steps := 0
var sources := []

static func available() -> bool:
	if not ClassDB.class_exists("EzClothTen"): return false
	for stem in ["ten_02","ten_03"]:
		for suffix in [".json",".proxy.json"]:
			if not FileAccess.file_exists(DIR+stem+suffix): return false
	return true

func configure(id: String) -> bool:
	var stem := id.to_lower()
	if not model.load_character(DIR + stem + ".json", true, true, true): return false
	model.poses.clear()
	add_child(skeleton_node)
	var binding := Skin.new()
	for i in model.bones.size():
		skeleton_node.add_bone(model.bones[i])
		var rest := Transform3D(Basis.IDENTITY,model.rest[i])
		skeleton_node.set_bone_rest(i,rest)
		binding.add_bind(i,rest.inverse())
	var body := MeshInstance3D.new()
	body.mesh = body_mesh
	body.skin = binding
	body.skeleton = NodePath("..")
	body.custom_aabb = AABB(Vector3(-4,-2,-4),Vector3(8,7,8))
	skeleton_node.add_child(body)
	mesh = geometry
	transform = Transform3D(TURN, Vector3.ZERO)
	custom_aabb = AABB(Vector3(-4,-2,-4), Vector3(8,7,8))
	var path := DIR + "textures/" + stem + ".json"
	var textures: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(path)) if FileAccess.file_exists(path) else {}
	for part in model.parts:
		_build_surface(part, textures.get(part.name, {}))
	return true

func _build_surface(part: Dictionary, info: Dictionary):
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	var ids := PackedInt32Array()
	var uv := PackedVector2Array()
	var indices := PackedInt32Array()
	var lookup := {}
	for n in part.indices.size():
		var i: int = part.indices[n]
		var tex := Vector2.ZERO
		if info.has("uv_indices"): tex = Vector2(info.uv_indices[n*2],info.uv_indices[n*2+1])
		elif info.has("uv"): tex = Vector2(info.uv[i*2],info.uv[i*2+1])
		var key := Vector3(tex.x,tex.y,i)
		if not lookup.has(key):
			lookup[key] = ids.size()
			ids.append(i)
			uv.append(tex)
		indices.append(lookup[key])
	var surface_mesh := geometry
	if part.kind == "body":
		surface_mesh = body_mesh
		var weights := PackedFloat32Array()
		var bones := PackedInt32Array()
		for i in ids:
			for k in 4:
				bones.append(part.joints[i*4+k])
				weights.append(part.weights[i*4+k])
		arrays[Mesh.ARRAY_BONES] = bones
		arrays[Mesh.ARRAY_WEIGHTS] = weights
	else:
		sources.append(ids)
		fabrics.append(part)
	arrays[Mesh.ARRAY_VERTEX] = _expand(part.vertices,ids)
	arrays[Mesh.ARRAY_TEX_UV] = uv
	arrays[Mesh.ARRAY_INDEX] = indices
	surface_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays,[],{},Mesh.ARRAY_FLAG_USE_DYNAMIC_UPDATE)
	var mat: Material
	if info.has("texture"):
		var img := Image.load_from_file(DIR + "textures/" + info.texture)
		img.generate_mipmaps()
		mat = ShaderMaterial.new()
		mat.shader = preload("contact_mesh.gdshader")
		mat.set_shader_parameter("diffuse",ImageTexture.create_from_image(img))
		mat.set_shader_parameter("cutoff",.32)
	else:
		mat = StandardMaterial3D.new()
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		mat.albedo_color = {"hair":Color("493560"),"skirt":Color("15c4bf")}.get(part.kind,Color("fad6ba"))
	surface_mesh.surface_set_material(surface_mesh.get_surface_count()-1,mat)

func _expand(points: PackedVector3Array, ids: PackedInt32Array) -> PackedVector3Array:
	var output := PackedVector3Array()
	output.resize(ids.size())
	for i in ids.size(): output[i] = points[ids[i]]
	return output

func pose(rig: Skeleton3D, seek := false) -> bool:
	# Keep physical targets in TEN axes. Include court translation for inertia.
	var pos := global_basis.inverse() * global_position
	var reset := not initialized or seek or pos.distance_to(offset) > .8
	if reset: resets += 1
	offset = pos
	var world := {}
	var skin: Array[Transform3D] = []
	for i in MAP.size():
		var xf := Transform3D.IDENTITY
		if i == 2:
			xf = rig.get_bone_pose(0).interpolate_with(rig.get_bone_pose(1),.36)
		elif i != 0:
			xf = rig.get_bone_pose(MAP[i])
		var basis := TURN * xf.basis * TURN
		if i in [5,6,8,9,11,12,14,15]:
			var from := basis * (model.rest[i+1]-model.rest[i])
			var to := TURN * (rig.get_bone_pose_position(MAP[i+1])-xf.origin)
			if not to.is_zero_approx(): basis = Basis(Quaternion(from.normalized(),to.normalized())) * basis
		var pivot := offset + TURN * xf.origin
		skeleton_node.set_bone_pose_position(i,pivot-offset)
		skeleton_node.set_bone_pose_rotation(i,basis.get_rotation_quaternion())
		world[model.bones[i]] = Transform3D(basis,pivot)
		skin.append(Transform3D(basis,pivot - basis * model.rest[i]))
	if not model.apply_pose(skin,world,reset,-1,true): return false
	for i in fabrics.size():
		var points: PackedVector3Array = fabrics[i].points.duplicate()
		for j in points.size(): points[j] -= offset
		geometry.surface_update_vertex_region(i,0,_expand(points,sources[i]).to_byte_array())
	steps += 1
	initialized = true
	return true
