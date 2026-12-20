extends Node3D

var view := "baseline"
var zoom := 1.0
var camera := Camera3D.new()
var ball: MeshInstance3D
var shadow: MeshInstance3D
var landing := Node3D.new()
var aim := Node3D.new()
var trail := []
var colliders: Node3D
const LIME = "dfff49"
const WHITE = "fffef1"
const NAVY = "122d46"

const COLLIDER_GROUND := "CourtGround"
const COLLIDER_NET := "TennisNet"
const COLLIDER_NET_TAPE := "TennisNetTape"
const COLLIDER_NET_POSTS := "TennisNetPosts"


const NET_TAPE_CROWN_OFFSET := -0.048
const NET_TAPE_RIDGE_PITCH_RAD := deg_to_rad(1.8)
const NET_TAPE_RIDGE_DEPTH := 0.14
const NET_TAPE_RIDGE_THICK := 0.010
const NET_MESH_TOP_DROP := 0.095


static func _add_box_shape(body: StaticBody3D, pos: Vector3, dims: Vector3, rot_z: float = 0.0) -> void:
	var cs := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = dims
	cs.shape = box
	cs.position = pos
	cs.rotation.z = rot_z
	body.add_child(cs)


static func _add_beveled_tape_shape(body: StaticBody3D, sign_x: float, face_z: float) -> void:
	var rz := 0.02465 * sign_x
	var cz := cos(rz)
	var sz := sin(rz)
	var cp := cos(NET_TAPE_RIDGE_PITCH_RAD)
	var sp := sin(NET_TAPE_RIDGE_PITCH_RAD)
	var ax := Vector3(cz, sz, 0.0)
	var ay := Vector3(-sz * cp, cz * cp, face_z * sp)
	var az := Vector3(sz * face_z * sp, -cz * face_z * sp, cp)
	var z_center := face_z * (NET_TAPE_RIDGE_DEPTH * 0.5 * cp)
	var y_center := (0.992 + NET_TAPE_CROWN_OFFSET) - (NET_TAPE_RIDGE_DEPTH * 0.5 * sp) - (NET_TAPE_RIDGE_THICK * 0.5 * cp)
	var cs := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(6.33, NET_TAPE_RIDGE_THICK, NET_TAPE_RIDGE_DEPTH)
	cs.shape = box
	cs.transform = Transform3D(Basis(ax, ay, az), Vector3(sign_x * 3.16, y_center, z_center))
	body.add_child(cs)


## Builds real Godot StaticBody3D colliders for the tennis court surface, net mesh, top tape, and posts.
## BallSimulator sweeps these 3D colliders directly without any game-specific logic inside the addon.
static func create_colliders() -> Node3D:
	var root := Node3D.new()
	root.name = "CourtColliders"

	var ground := StaticBody3D.new()
	ground.name = COLLIDER_GROUND
	var ground_mat := PhysicsMaterial.new()
	ground_mat.bounce = 0.86
	ground_mat.friction = 0.22
	ground.physics_material_override = ground_mat
	var ground_cs := CollisionShape3D.new()
	var plane := WorldBoundaryShape3D.new()
	plane.plane = Plane(Vector3.UP, 0.0)
	ground_cs.shape = plane
	ground.add_child(ground_cs)
	root.add_child(ground)

	# Symmetric shallow-beveled top net tape matching sloped height (0.914m center -> 1.070m at posts).
	# The low-bounce, high-friction beveled crown lets net-cord grazing balls decelerate and trickle over
	# (producing genuine rally net-cord drops and serve LETs via pure 3D collision physics).
	var tape := StaticBody3D.new()
	tape.name = COLLIDER_NET_TAPE
	var tape_mat := PhysicsMaterial.new()
	tape_mat.bounce = 0.0
	tape_mat.friction = 0.72
	tape.physics_material_override = tape_mat
	for sign_x in [-1.0, 1.0]:
		for face_z in [-1.0, 1.0]:
			_add_beveled_tape_shape(tape, sign_x, face_z)
	root.add_child(tape)

	# Lower net mesh directly beneath beveled top tape (absorbs impact energy with low bounce -> NET).
	var net := StaticBody3D.new()
	net.name = COLLIDER_NET
	var net_mat := PhysicsMaterial.new()
	net_mat.bounce = 0.12
	net_mat.friction = 0.70
	net.physics_material_override = net_mat
	var net_h := 1.04
	var net_center_y := (0.992 - NET_MESH_TOP_DROP) - net_h * 0.5
	for sign_x in [-1.0, 1.0]:
		_add_box_shape(net, Vector3(sign_x * 3.16, net_center_y, 0.0), Vector3(6.33, net_h, 0.044), 0.02465 * sign_x)
	root.add_child(net)

	# Net posts at x = +/- 6.325m.
	var posts := StaticBody3D.new()
	posts.name = COLLIDER_NET_POSTS
	var posts_mat := PhysicsMaterial.new()
	posts_mat.bounce = 0.55
	posts_mat.friction = 0.35
	posts.physics_material_override = posts_mat
	for sign_x in [-1.0, 1.0]:
		_add_box_shape(posts, Vector3(6.325 * sign_x, 0.55, 0.0), Vector3(0.105, 1.12, 0.105))
	root.add_child(posts)

	return root

static func mesh(parent: Node3D,geo: PrimitiveMesh,at: Vector3,color: String,flat := false) -> MeshInstance3D:
	var obj := MeshInstance3D.new()
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(color)
	mat.roughness = 1.0
	mat.metallic_specular = 0.0
	if flat: mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	geo.material = mat
	obj.mesh = geo
	parent.add_child(obj)
	obj.position = at
	return obj

static func bar(parent: Node3D,at: Vector3,dims: Vector3,color: String,flat := false) -> MeshInstance3D:
	var geo := BoxMesh.new()
	geo.size = dims
	return mesh(parent,geo,at,color,flat)

static func globe(parent: Node3D,at: Vector3,r: float,color: String,flat := false) -> MeshInstance3D:
	var geo := SphereMesh.new()
	geo.radius = r
	geo.height = r*2
	geo.radial_segments = 16
	geo.rings = 8
	return mesh(parent,geo,at,color,flat)

static func hoop(parent: Node3D,r: float,width: float,color: String) -> MeshInstance3D:
	var torus := TorusMesh.new()
	torus.inner_radius = r-width
	torus.outer_radius = r+width
	torus.rings = 40
	return mesh(parent,torus,Vector3.ZERO,color,true)

static func racket(rig: Skeleton3D,color: String) -> Node3D:
	var grip := BoneAttachment3D.new()
	rig.add_child(grip)
	grip.bone_name = "Racquet_Bone"
	bar(grip,Vector3(.065,0,0),Vector3(.25,.038,.038),NAVY)
	for d in [-1,1]:
		bar(grip,Vector3(.26,0,d*.044),Vector3(.19,.023,.023),color).rotation.y = -d*.48
	var face := Node3D.new()
	grip.add_child(face)
	face.position.x = .51
	hoop(face,.15,.015,color).scale.x = 1.27
	for i in range(-5,6):
		var t := i/6.0
		var w := sqrt(1-t*t)
		bar(face,Vector3(0,0,t*.15),Vector3(.38*w,.004,.005),WHITE)
		bar(face,Vector3(t*.19,0,0),Vector3(.005,.004,.3*w),WHITE)
	return face

func _ready():
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("96d2ef")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("e2edff")
	env.ambient_light_energy = 0.57
	camera.environment = env
	camera.position = Vector3(0,5.4,22.5)
	camera.fov = 29.0
	get_viewport().msaa_3d = Viewport.MSAA_4X
	add_child(camera)
	camera.look_at(Vector3(0,0.35,5.8))
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-51,-39,0)
	sun.light_color = Color("fff4e5")
	sun.light_energy = 0.85
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 58
	sun.shadow_bias = 0.035
	sun.shadow_blur = 1.5
	add_child(sun)
	add_child(load("res://.local-assets/RallyPlayer/Stadium.scn").instantiate())
	for sign_z in [-1,1]:
		bar(self,Vector3(6.325*sign_z,.55,0),Vector3(.105,1.12,.105),NAVY)
		bar(self,Vector3(sign_z*3.16,.992,0),Vector3(6.33,.055,.042),WHITE).rotation.z = .02465*sign_z
	for i in range(-63,64):
		var h := .91+.00246*absf(i)
		bar(self,Vector3(i*.1,h*.5,0),Vector3(.012,h,.012),"13253c")
	for i in range(1,10):
		bar(self,Vector3(0,.094*i,0),Vector3(12.65,.012,.012),"142940")
	bar(self,Vector3(0,.47,.01),Vector3(.044,.94,.024),WHITE)
	colliders = create_colliders()
	add_child(colliders)
	ball = globe(self,Vector3.ZERO,.097,"e4ff28",true)
	var rim := globe(ball,Vector3.ZERO,.113,NAVY,true)
	rim.mesh.material.cull_mode = BaseMaterial3D.CULL_FRONT
	rim.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ball.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	shadow = globe(self,Vector3.ZERO,.105,"142f47")
	shadow.scale.y = .035
	shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	shadow.mesh.material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	shadow.mesh.material.albedo_color = Color("071a29aa")
	for i in 7:
		var dot := globe(self,Vector3.ZERO,.057-i*.006,"edffac",true)
		dot.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		dot.mesh.material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		dot.mesh.material.albedo_color.a = .84-i*.11
		trail.append(dot)
	add_child(landing)
	add_child(aim)
	hoop(landing,.33,.053,NAVY)
	hoop(landing,.33,.031,WHITE).position.y = .032
	hoop(aim,.36,.064,NAVY)
	hoop(aim,.36,.036,LIME).position.y = .04
	hoop(aim,.10,.022,LIME)

func show_ball(pos: Vector3,path: PackedVector3Array,index: int):
	ball.position = pos
	shadow.position = Vector3(pos.x,.065,pos.z)
	for i in trail.size():
		trail[i].visible = index>i
		if index>i: trail[i].position = path[index-i-1].lerp(pos,.48)

func follow(player: Vector3, cut := false):
	var weight := 1.0 if cut else .1
	var z_clamped := clampf(zoom, 0.70, 1.40)
	var x := lerpf(camera.position.x,player.x*.40,1.0 if cut else .08)
	var z := 22.0+maxf(0,player.z-12.1)*1.18
	var height_shift := (1.0 - z_clamped) * 3.0
	var eye := Vector3(x,clampf(5.4+height_shift,3.8,7.6),z)
	var focus := Vector3(x*.46,0.35,5.8)
	var fov := 29.0
	match view:
		"low":
			eye = Vector3(player.x*.65,2.8,player.z+6.8)
			focus = Vector3(player.x*.35,0.95,3.0)
			fov = 35.0
		"top":
			eye = Vector3(0,18,35)
			focus = Vector3(0,0,3)
			fov = 31.0
		"impact":
			eye = player+Vector3(3.1,1.85,2.7)
			focus = player+Vector3(0,1.15,-0.5)
			fov = 34.0
	var target_fov := clampf(fov / z_clamped, 18.0, 52.0)
	var next := Transform3D(Basis.IDENTITY,eye).looking_at(focus)
	camera.transform = camera.transform.interpolate_with(next,weight)
	if view=="baseline": camera.position.x = x
	camera.fov = lerpf(camera.fov,target_fov,weight)
