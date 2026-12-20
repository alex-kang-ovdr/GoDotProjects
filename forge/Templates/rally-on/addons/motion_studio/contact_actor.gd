extends Node3D

const TenPlayer = preload("ten_player.gd")
const NmPlayer = preload("res://addons/motion_studio_nm/nm_player.gd")
var ten: TenPlayer
var nm: NmPlayer
var nm_clip := ""
var nm_clip_time := 0.0
var nm_preview_yaw := 0.0
var _racket_node: MeshInstance3D
var state := "Ready"

# Contact66 exports component-space joints in centimetres, +Y forward, +Z up.
# Use the same change of coordinates on both sides of each rotation matrix.
const AXES := Basis(Vector3.LEFT, Vector3.FORWARD, Vector3.UP)
const FPS := 60.0
const HAND := 8
const ROOT := "res://.local-assets/Contact66/"
static var _data := {}
static var _meshes := {}
var _rig := Skeleton3D.new()
var _tracks: Dictionary
var _frames: Dictionary
var _rotations := {}
var _center := Vector3.ZERO
var _previous: Array[Transform3D] = []
var _blend_length := 0.0
var _hand := Transform3D.IDENTITY

static func _read(source: String) -> Dictionary:
	if not _data.has(source):
		var text := FileAccess.get_file_as_string(ROOT + source + ".js")
		# The offline viewer assigns a JSON literal to a JS constant. Never execute it.
		_data[source] = JSON.parse_string(text.substr(text.find("{")).strip_edges().trim_suffix(";"))
	return _data[source]

static func _point(raw: Array) -> Vector3:
	return Vector3(-raw[0], raw[2], -raw[1]) * 0.01

func setup(character: String) -> void:
	if ten:
		ten.free()
		ten = null
	if nm:
		nm.free()
		nm = null
	nm_clip = ""
	nm_clip_time = 0.0
	var want_nm := ""
	if character in ["TEN_02","TEN_03"]:
		ten = TenPlayer.new()
		add_child(ten)
		if not ten.configure(character):
			push_error("Failed to load " + character)
			ten.free()
			ten = null
		character = "GrayChan"
	elif character in ["Eve","Tachy"]:
		want_nm = character
		character = "GrayChan"
	var model: Dictionary = _read("mesh")[character]
	var motion: Dictionary = _read("rotation")[character]
	_tracks = _read("tracks")[character]
	_frames = motion.frames
	_previous.clear()
	_rotations.clear()
	_center = Vector3.ZERO
	for point in model.hoop:
		_center += _point(point) / model.hoop.size()
	if _rig.get_parent() == null:
		add_child(_rig)
	else:
		for child in _rig.get_children():
			child.free()
		_rig.clear_bones()
	var skin := Skin.new()
	for i in motion.bind.size():
		_rig.add_bone("Joint%d" % i)
		var rest := Transform3D(Basis.IDENTITY, _point(motion.bind[i]))
		_rig.set_bone_rest(i, rest)
		skin.add_bind(i, rest.inverse())
	if want_nm != "":
		nm = NmPlayer.new()
		add_child(nm)
		if not nm.configure(want_nm, _rig):
			push_error("Failed to load " + want_nm)
			nm.free()
			nm = null
	var body := MeshInstance3D.new()
	var key := "Racket" if (ten or nm) else character
	if not _meshes.has(key):
		_meshes[key] = _build_mesh(model, character, ten != null or nm != null)
	body.mesh = _meshes[key]
	body.skin = skin
	body.skeleton = NodePath("..")
	body.custom_aabb = AABB(Vector3(-3,-1,-3), Vector3(6,5,6))
	_racket_node = body
	_rig.add_child(body)
	sample("Ready", 0.0)

func duration(state: String) -> float:
	return (_tracks[state].xyz.size() - 1) / FPS if _tracks.has(state) else 0.0

func begin_transition(seconds: float):
	_previous.clear()
	_blend_length = seconds
	if seconds > 0:
		for i in _rig.get_bone_count():
			_previous.append(_rig.get_bone_pose(i))

func sample(state: String, time_seconds: float, blend := false, simulate := true) -> void:
	if not _tracks.has(state):
		state = "Ready"
	if not _rotations.has(state):
		_rotations[state] = Marshalls.base64_to_raw(_frames[state])
	var bytes: PackedByteArray = _rotations[state]
	var poses: Array = _tracks[state].xyz
	var last := poses.size() - 1
	var frame := maxf(time_seconds * FPS, 0.0)
	frame = minf(frame, last)
	var a := floori(frame)
	var b := mini(a + 1, last)
	var t := frame - a
	for i in _rig.get_bone_count():
		var position_m := _point(poses[a][i]).lerp(_point(poses[b][i]), t)
		var q := _rotation(bytes, a, i).slerp(_rotation(bytes, b, i), t)
		if blend and not _previous.is_empty() and time_seconds < _blend_length:
			var weight := smoothstep(0.0, _blend_length, time_seconds)
			position_m = _previous[i].origin.lerp(position_m, weight)
			q = _previous[i].basis.get_rotation_quaternion().slerp(q, weight)
		_rig.set_bone_pose_position(i, position_m)
		_rig.set_bone_pose_rotation(i, q)
		if i == HAND:
			_hand = Transform3D(Basis(q), position_m)

	if ten and simulate and not ten.pose(_rig, not blend):
		push_error("TEN pose simulation failed")
	if nm and simulate:
		if nm_clip != "":
			if _racket_node:
				_racket_node.visible = false
			if not nm.pose_nm_clip(nm_clip, nm_clip_time, 1.0 / FPS, not blend, nm_preview_yaw):
				push_error("NM clip pose failed: " + nm_clip)
		else:
			if _racket_node:
				_racket_node.visible = true
			if not nm.pose_contact66(_rig, not blend, 1.0 / FPS):
				push_error("NM retarget simulation failed")
			else:
				# Snap visual racket handle to Eve/Tachy closed right fist; _hand remains invariant for physics.
				_rig.set_bone_pose_position(HAND, nm.racket_j8_actor_pos(_hand.basis))
	elif _racket_node:
		_racket_node.visible = true

static func _rotation(bytes: PackedByteArray, frame: int, joint: int) -> Quaternion:
	var offset := (frame * 15 + joint) * 18
	var source := Basis.IDENTITY
	for col in 3:
		var j := offset + col * 2
		source[col] = Vector3(bytes.decode_s16(j), bytes.decode_s16(j+6), bytes.decode_s16(j+12)) / 32767.0
	return (AXES * source * AXES.transposed()).orthonormalized().get_rotation_quaternion()

func racket_center() -> Vector3:
	return to_global(_hand * _center)

func hand_position() -> Vector3:
	return to_global(_rig.get_bone_pose_position(5)) # Left hand holds the toss.

static func _build_mesh(model: Dictionary, character: String, racket_only: bool) -> ArrayMesh:
	# The final three material groups contain the actual hand-weighted racket.
	var buffer := Marshalls.base64_to_raw(model.verts).to_float32_array()
	var indices := Marshalls.base64_to_raw(model.indices).to_int32_array()
	var mesh := ArrayMesh.new()
	var start: int = model.groups.size()-3 if racket_only else 0
	for surface in range(start,model.groups.size()):
		var group: Array = model.groups[surface]
		var lookup := {}
		var vertices := PackedVector3Array()
		var uv := PackedVector2Array()
		var bones := PackedInt32Array()
		var weights := PackedFloat32Array()
		var triangles := PackedInt32Array()
		for n in range(int(group[0]), int(group[0]+group[1])):
			var index := indices[n]
			if not lookup.has(index):
				lookup[index] = vertices.size()
				var base := index * 13
				vertices.append(Vector3(-buffer[base],buffer[base+2],-buffer[base+1]) * 0.01)
				uv.append(Vector2(buffer[base+3], buffer[base+4]))
				for j in 4:
					bones.append(int(buffer[base+5+j]))
					weights.append(buffer[base+9+j])
			triangles.append(lookup[index])
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = vertices
		arrays[Mesh.ARRAY_TEX_UV] = uv
		arrays[Mesh.ARRAY_INDEX] = triangles
		arrays[Mesh.ARRAY_BONES] = bones
		arrays[Mesh.ARRAY_WEIGHTS] = weights
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		var mode := 1 if character == "GrayChan" and surface == 1 else 0
		if character == "ODA" and surface < 6:
			mode = [2,2,3,2,4,4][surface]
		mesh.surface_set_material(surface-start, _material(group[2], group[3], mode))
	return mesh

static func _material(url: String, threshold: float, mode: int) -> ShaderMaterial:
	var image := Image.new()
	var data := Marshalls.base64_to_raw(url.get_slice(",", 1))
	if url.begins_with("data:image/png"):
		image.load_png_from_buffer(data)
	else:
		image.load_webp_from_buffer(data)
	image.generate_mipmaps()
	var mat := ShaderMaterial.new()
	mat.shader = preload("contact_mesh.gdshader")
	mat.set_shader_parameter("diffuse", ImageTexture.create_from_image(image))
	mat.set_shader_parameter("cutoff", threshold)
	mat.set_shader_parameter("mode", mode)
	return mat
