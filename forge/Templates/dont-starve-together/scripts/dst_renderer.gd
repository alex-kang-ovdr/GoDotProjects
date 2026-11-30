class_name DSTRenderer
extends Node3D

## Don't Starve Together 2.5D 빌보드 팝업북 스타일 3D 지면 + 원작 KTEX/KAnim 렌더러.
## 접지 그림자, 걷기/공격/피격 애니메이션, 보트+돛 3D 모델, 아비게일 영혼,
## 날씨(비/눈) 3D 파티클, 월드 플로팅 대미지·채집 팝업, 모닥불 플리커링 지원.

var sim: DSTWorldSim
var env_node: WorldEnvironment
var sun_light: DirectionalLight3D
var fire_light: OmniLight3D

var player_root: Node3D
var player_sprite: Sprite3D
var player_ring: MeshInstance3D
var player_shadow: MeshInstance3D

var boat_root: Node3D
var boat_mast_nodes: Array = []

var abigail_root: Node3D
var abigail_sprite: Sprite3D

var chester_root: Node3D
var chester_sprite: Sprite3D

var glommer_root: Node3D
var glommer_sprite: Sprite3D

var ally_root: Node3D
var ally_sprite: Sprite3D
var click_ring: MeshInstance3D
var click_ring_mat: StandardMaterial3D
var telegraph_nodes: Dictionary = {} # uid -> { root, outer, inner }
var creep_nodes: Dictionary = {} # uid -> { root, mat }

var resource_nodes: Dictionary = {} # uid -> Node3D { root, sprite }
var structure_nodes: Dictionary = {}
var creature_nodes: Dictionary = {} # uid -> { root, sprite, hp_label }
var farm_nodes: Dictionary = {}
var tex_cache: Dictionary = {}

var _shadow_mesh: CylinderMesh
var _shadow_mat: StandardMaterial3D
var _ground_mat: ShaderMaterial
var _player_fx_mat: ShaderMaterial
var _player_ghost_mat: ShaderMaterial
var _abigail_ghost_mat: ShaderMaterial
var _vfx_quad_mesh: QuadMesh
var _vfx_ring_mesh: PlaneMesh
var _vfx_particles: Array = [] # Array of Dictionary { node, mat, vel, age, max_age, base_scale, drag, colour_env, scale_env }
var _vfx_rings: Array = [] # Array of Dictionary { node, mat, age, max_age, max_radius }
var _ember_accum: float = 0.0
var _env_vfx_accum: float = 0.0
var _impact_pulse: float = 0.0
var _weather_drops: Array = [] # Array of Dictionary { node, vel }
var _floating_popups: Array = [] # Array of Dictionary { node, age, max_age }
var _anim_time: float = 0.0
var _weather_rng: RandomNumberGenerator = RandomNumberGenerator.new()


func setup(world_sim: DSTWorldSim) -> void:
	sim = world_sim
	_weather_rng.seed = 777123
	DSTMedia.ensure_loaded()
	_init_shared_shadow()
	_init_vfx_meshes()
	_build_environment()
	_build_ground()
	_build_player_visual()
	_build_boat_visual()
	_build_abigail_visual()
	_build_chester_visual()
	_build_glommer_visual()
	_build_ally_visual()
	_build_click_ring()
	_build_weather_pool()
	sync_visuals(0.0)


func _init_vfx_meshes() -> void:
	_vfx_quad_mesh = QuadMesh.new()
	_vfx_quad_mesh.size = Vector2(1.0, 1.0)
	_vfx_ring_mesh = PlaneMesh.new()
	_vfx_ring_mesh.size = Vector2(2.0, 2.0)


func consume_impact_pulse() -> float:
	var v: float = _impact_pulse
	_impact_pulse = 0.0
	return v


func spawn_vfx_burst(pos: Vector2, kind: String = "spark", count: int = 8) -> void:
	if _vfx_quad_mesh == null:
		_init_vfx_meshes()
	var col: Color = Color(1.0, 0.72, 0.25, 0.95)
	var shape_mode: float = 1.0
	var spd_min: float = 1.8
	var spd_max: float = 4.5
	var base_sc: float = 0.45
	var max_age: float = 0.55
	match kind:
		"ember":
			col = Color(1.0, 0.58, 0.14, 0.92)
			shape_mode = 0.0
			spd_min = 0.6; spd_max = 1.6; base_sc = 0.28; max_age = 0.95
		"frost":
			col = Color(0.56, 0.92, 1.0, 0.95)
			shape_mode = 2.0
			spd_min = 2.0; spd_max = 5.2; base_sc = 0.48; max_age = 0.62
		"lunar":
			col = Color(0.58, 0.96, 1.0, 0.95)
			shape_mode = 3.0
			spd_min = 1.6; spd_max = 4.2; base_sc = 0.54; max_age = 0.68
		"shadow":
			col = Color(0.76, 0.30, 0.96, 0.92)
			shape_mode = 3.0
			spd_min = 1.5; spd_max = 3.8; base_sc = 0.52; max_age = 0.65
		"gather":
			col = Color(0.62, 0.92, 0.45, 0.88)
			shape_mode = 0.0
			spd_min = 1.2; spd_max = 2.8; base_sc = 0.32; max_age = 0.48
		"hit":
			col = Color(1.0, 0.42, 0.22, 0.96)
			shape_mode = 1.0
			spd_min = 2.2; spd_max = 5.4; base_sc = 0.52; max_age = 0.42

	var allowed: int = min(count, max(0, 72 - _vfx_particles.size()))
	for _i in range(allowed):
		var mi: MeshInstance3D = MeshInstance3D.new()
		mi.mesh = _vfx_quad_mesh
		var mat: ShaderMaterial = DSTShaders.make_vfx_add_material(col, shape_mode)
		mi.material_override = mat
		var ang: float = _weather_rng.randf_range(0.0, TAU)
		var spd: float = _weather_rng.randf_range(spd_min, spd_max)
		var up_v: float = _weather_rng.randf_range(2.2, 4.6) if kind != "ember" else _weather_rng.randf_range(1.6, 2.8)
		mi.position = Vector3(pos.x + _weather_rng.randf_range(-0.35, 0.35), 0.75 if kind != "ember" else 0.55, pos.y + _weather_rng.randf_range(-0.35, 0.35))
		mi.scale = Vector3.ONE * base_sc
		add_child(mi)
		_vfx_particles.append({
			"node": mi,
			"mat": mat,
			"vel": Vector3(cos(ang) * spd, up_v, sin(ang) * spd),
			"gravity": -0.6 if kind == "ember" else 8.5,
			"age": 0.0,
			"max_age": max_age * _weather_rng.randf_range(0.8, 1.2),
			"base_scale": base_sc,
		})


func spawn_reveal_ring(pos: Vector2, col: Color, max_radius: float = 3.2, duration: float = 0.52) -> void:
	if _vfx_ring_mesh == null:
		_init_vfx_meshes()
	if _vfx_rings.size() >= 18:
		return
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.mesh = _vfx_ring_mesh
	var mat: ShaderMaterial = DSTShaders.make_vfx_reveal_material(col)
	mi.material_override = mat
	mi.position = Vector3(pos.x, 0.08, pos.y)
	mi.scale = Vector3(max_radius, 1.0, max_radius)
	add_child(mi)
	_vfx_rings.append({
		"node": mi,
		"mat": mat,
		"age": 0.0,
		"max_age": duration,
	})


static func eval_colour_envelope(stops: Array, t: float) -> Color:
	if stops.is_empty():
		return Color(1.0, 1.0, 1.0, 1.0)
	var ct: float = clamp(t, 0.0, 1.0)
	if ct <= float(stops[0].get("t", 0.0)):
		var a0: Array = stops[0].get("rgba", [1, 1, 1, 1])
		return Color(float(a0[0]), float(a0[1]), float(a0[2]), float(a0[3]))
	for i in range(stops.size() - 1):
		var s0: Dictionary = stops[i]
		var s1: Dictionary = stops[i + 1]
		var t0: float = float(s0.get("t", 0.0))
		var t1: float = float(s1.get("t", 1.0))
		if ct <= t1:
			var f: float = clamp((ct - t0) / max(0.0001, t1 - t0), 0.0, 1.0)
			var c0: Array = s0.get("rgba", [1, 1, 1, 1])
			var c1: Array = s1.get("rgba", [1, 1, 1, 1])
			return Color(
				lerp(float(c0[0]), float(c1[0]), f),
				lerp(float(c0[1]), float(c1[1]), f),
				lerp(float(c0[2]), float(c1[2]), f),
				lerp(float(c0[3]), float(c1[3]), f)
			)
	var last: Array = stops[stops.size() - 1].get("rgba", [1, 1, 1, 0])
	return Color(float(last[0]), float(last[1]), float(last[2]), float(last[3]))


static func eval_scale_envelope(stops: Array, t: float) -> float:
	if stops.is_empty():
		return 0.4
	var ct: float = clamp(t, 0.0, 1.0)
	if ct <= float(stops[0].get("t", 0.0)):
		return float(stops[0].get("scale", 0.4))
	for i in range(stops.size() - 1):
		var s0: Dictionary = stops[i]
		var s1: Dictionary = stops[i + 1]
		var t0: float = float(s0.get("t", 0.0))
		var t1: float = float(s1.get("t", 1.0))
		if ct <= t1:
			var f: float = clamp((ct - t0) / max(0.0001, t1 - t0), 0.0, 1.0)
			return lerp(float(s0.get("scale", 0.4)), float(s1.get("scale", 0.4)), f)
	return float(stops[stops.size() - 1].get("scale", 0.4))


## REA 추출 EnvelopeManager(AddColourEnvelope + AddVector2Envelope) + VFXEffect(Drag/Accel) 파티클 생성
func spawn_envelope_vfx(pos: Vector2, env_id: String, count: int = 3) -> int:
	if sim == null or sim.db == null:
		return 0
	var env_def: Dictionary = sim.db.get_rea_vfx_envelope(env_id)
	if env_def.is_empty():
		return 0
	if _vfx_quad_mesh == null:
		_init_vfx_meshes()
	var c_env: Array = env_def.get("colour_envelope", [])
	var s_env: Array = env_def.get("scale_envelope", [])
	var max_life: float = float(env_def.get("max_lifetime", 1.2))
	var grav: float = float(env_def.get("gravity", -0.5))
	var drag: float = float(env_def.get("drag", 0.10))
	var shape_mode: float = 0.0
	if env_id == "lunar_goop" or env_id == "shadow_wisp":
		shape_mode = 3.0
	elif env_id == "frostbreath":
		shape_mode = 2.0
	var init_col: Color = eval_colour_envelope(c_env, 0.0)
	var init_sc: float = eval_scale_envelope(s_env, 0.0)
	var allowed: int = min(count, max(0, 96 - _vfx_particles.size()))
	for _i in range(allowed):
		var mi: MeshInstance3D = MeshInstance3D.new()
		mi.mesh = _vfx_quad_mesh
		var mat: ShaderMaterial = DSTShaders.make_vfx_add_material(init_col, shape_mode)
		mi.material_override = mat
		var ang: float = _weather_rng.randf_range(0.0, TAU)
		var spd: float = _weather_rng.randf_range(0.35, 1.45)
		var up_v: float = _weather_rng.randf_range(0.55, 1.95)
		var spread: float = 0.45 if env_id == "ember" else 1.8
		mi.position = Vector3(
			pos.x + _weather_rng.randf_range(-spread, spread),
			_weather_rng.randf_range(0.45, 1.35),
			pos.y + _weather_rng.randf_range(-spread, spread)
		)
		mi.scale = Vector3.ONE * init_sc
		add_child(mi)
		_vfx_particles.append({
			"node": mi,
			"mat": mat,
			"vel": Vector3(cos(ang) * spd, up_v, sin(ang) * spd),
			"gravity": grav,
			"drag": drag,
			"age": 0.0,
			"max_age": max_life * _weather_rng.randf_range(0.85, 1.15),
			"base_scale": init_sc,
			"colour_env": c_env,
			"scale_env": s_env,
		})
	return allowed


func _step_vfx_pools(dt: float) -> void:
	# 모닥불 불티(EnvelopeManager ember) 지속 생성
	_ember_accum += dt
	if _ember_accum >= 0.18:
		_ember_accum = 0.0
		for s in sim.structures:
			if str(s["kind"]) == "campfire" and float(s["fuel"]) > 0.0:
				if spawn_envelope_vfx(s["pos"], "ember", 2) == 0:
					spawn_vfx_burst(s["pos"], "ember", 2)

	# 계절·바이옴·정신력별 REA EnvelopeManager 환경 파티클 지속 생성
	_env_vfx_accum += dt
	if _env_vfx_accum >= 0.28:
		_env_vfx_accum = 0.0
		var sname: String = sim.get_season_name()
		if sim.shard == "caves":
			spawn_envelope_vfx(sim.player_pos + Vector2(_weather_rng.randf_range(-4.0, 4.0), _weather_rng.randf_range(-4.0, 4.0)), "miasma_spore", 2)
		elif sim.get_biome_at(sim.player_pos) == "moon_island" or sim.is_enlightened():
			spawn_envelope_vfx(sim.player_pos + Vector2(_weather_rng.randf_range(-3.5, 3.5), _weather_rng.randf_range(-3.5, 3.5)), "lunar_goop", 2)
		elif sim.is_insane():
			spawn_envelope_vfx(sim.player_pos + Vector2(_weather_rng.randf_range(-3.5, 3.5), _weather_rng.randf_range(-3.5, 3.5)), "shadow_wisp", 2)
		elif sname == "winter":
			spawn_envelope_vfx(sim.player_pos, "frostbreath", 1)
		elif sname == "spring":
			spawn_envelope_vfx(sim.player_pos + Vector2(_weather_rng.randf_range(-5.0, 5.0), _weather_rng.randf_range(-5.0, 5.0)), "pollen", 2)

	for i in range(_vfx_particles.size() - 1, -1, -1):
		var vp: Dictionary = _vfx_particles[i]
		vp["age"] = float(vp["age"]) + dt
		var ratio: float = clamp(float(vp["age"]) / max(0.01, float(vp["max_age"])), 0.0, 1.0)
		var mi: MeshInstance3D = vp["node"]
		var vel: Vector3 = vp["vel"]
		vel.y -= float(vp["gravity"]) * dt
		var drag_k: float = float(vp.get("drag", 0.0))
		if drag_k > 0.0:
			vel *= max(0.0, 1.0 - drag_k * dt * 4.0)
		vp["vel"] = vel
		mi.position += vel * dt
		if mi.position.y < 0.08:
			mi.position.y = 0.08
		var mat: ShaderMaterial = vp["mat"]
		var c_env: Array = vp.get("colour_env", [])
		var s_env: Array = vp.get("scale_env", [])
		if not c_env.is_empty():
			var ec: Color = eval_colour_envelope(c_env, ratio)
			mat.set_shader_parameter("particle_color", Color(ec.r, ec.g, ec.b, max(ec.a, 0.28 * (1.0 - ratio))))
		if not s_env.is_empty():
			var esc: float = eval_scale_envelope(s_env, ratio)
			mi.scale = Vector3(esc, esc, esc)
		else:
			var sc: float = float(vp["base_scale"]) * (1.0 + ratio * 0.45)
			mi.scale = Vector3(sc, sc, sc)
		mat.set_shader_parameter("life_ratio", ratio)
		if ratio >= 1.0:
			mi.queue_free()
			_vfx_particles.remove_at(i)

	for ri in range(_vfx_rings.size() - 1, -1, -1):
		var vr: Dictionary = _vfx_rings[ri]
		vr["age"] = float(vr["age"]) + dt
		var ratio: float = clamp(float(vr["age"]) / max(0.01, float(vr["max_age"])), 0.0, 1.0)
		var mat: ShaderMaterial = vr["mat"]
		mat.set_shader_parameter("life_ratio", ratio)
		if ratio >= 1.0:
			vr["node"].queue_free()
			_vfx_rings.remove_at(ri)


func _init_shared_shadow() -> void:
	_shadow_mesh = CylinderMesh.new()
	_shadow_mesh.top_radius = 0.72
	_shadow_mesh.bottom_radius = 0.72
	_shadow_mesh.height = 0.02
	_shadow_mat = StandardMaterial3D.new()
	_shadow_mat.albedo_color = Color(0.04, 0.05, 0.06, 0.38)
	_shadow_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_shadow_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED


func _make_shadow(scale_xz: float) -> MeshInstance3D:
	var sh: MeshInstance3D = MeshInstance3D.new()
	sh.mesh = _shadow_mesh
	sh.material_override = _shadow_mat
	sh.scale = Vector3(scale_xz, 1.0, scale_xz)
	sh.position = Vector3(0.0, 0.02, 0.0)
	return sh


func _build_environment() -> void:
	env_node = WorldEnvironment.new()
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.05, 0.09, 0.14, 1.0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.85, 0.82, 0.72, 1.0)
	env.ambient_light_energy = 0.85
	env_node.environment = env
	add_child(env_node)

	sun_light = DirectionalLight3D.new()
	sun_light.rotation_degrees = Vector3(-52.0, 35.0, 0.0)
	sun_light.light_energy = 1.15
	sun_light.light_color = Color(1.0, 0.96, 0.86, 1.0)
	add_child(sun_light)

	fire_light = OmniLight3D.new()
	fire_light.light_color = Color(1.0, 0.62, 0.24, 1.0)
	fire_light.omni_range = 15.0
	fire_light.light_energy = 0.0
	add_child(fire_light)


func _build_ground() -> void:
	# 원작 ground.glsl + ground_overlay.glsl + ocean_combined.glsl + waves.glsl 통합 셰이더 지면
	var plane: PlaneMesh = PlaneMesh.new()
	plane.size = Vector2(150.0, 150.0)
	var ground: MeshInstance3D = MeshInstance3D.new()
	ground.mesh = plane

	var t_grass: Texture2D = DSTMedia.terrain_tiles.get("grass", null)
	if t_grass != null:
		var smat: ShaderMaterial = DSTShaders.make_ground_material({
			"tex_grass": t_grass,
			"tex_forest": DSTMedia.terrain_tiles.get("forest", t_grass),
			"tex_savanna": DSTMedia.terrain_tiles.get("yellowgrass", t_grass),
			"tex_rocky": DSTMedia.terrain_tiles.get("rocky", t_grass),
			"tex_moon": DSTMedia.terrain_tiles.get("meteor", t_grass),
			"tex_ocean": DSTMedia.terrain_tiles.get("ocean_ice", t_grass),
			"tex_cave": DSTMedia.terrain_tiles.get("cave", t_grass),
			"tex_ruins": DSTMedia.terrain_tiles.get("ruins", t_grass),
		})
		smat.set_shader_parameter("is_caves", 0.0)
		_ground_mat = smat
		ground.material_override = smat
	else:
		var mat: StandardMaterial3D = StandardMaterial3D.new()
		mat.albedo_color = Color(0.30, 0.42, 0.20, 1.0)
		mat.roughness = 0.96
		ground.material_override = mat
	add_child(ground)


func _build_player_visual() -> void:
	player_root = Node3D.new()
	add_child(player_root)

	player_shadow = _make_shadow(1.1)
	player_root.add_child(player_shadow)

	var init_ptex: Texture2D = _get_sprite_tex("player", Color(0.84, 0.27, 0.23))
	player_sprite = _make_billboard(init_ptex, 2.6)
	_player_fx_mat = DSTShaders.make_entity_material("entity_anim_fx", init_ptex, Color(1.0, 1.0, 1.0, 1.0))
	_player_ghost_mat = DSTShaders.make_entity_material("entity_ghost_bloom", _get_sprite_tex("ghost", Color(0.75, 0.92, 0.98)), Color(0.72, 0.94, 1.0, 0.88))
	player_sprite.material_override = _player_fx_mat
	player_root.add_child(player_sprite)

	var cyl: CylinderMesh = CylinderMesh.new()
	cyl.top_radius = 0.78
	cyl.bottom_radius = 0.78
	cyl.height = 0.04
	var rmat: StandardMaterial3D = StandardMaterial3D.new()
	rmat.albedo_color = Color(0.95, 0.82, 0.35, 0.48)
	rmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	player_ring = MeshInstance3D.new()
	player_ring.mesh = cyl
	player_ring.material_override = rmat
	player_ring.position = Vector3(0.0, 0.03, 0.0)
	player_root.add_child(player_ring)


func _build_boat_visual() -> void:
	boat_root = Node3D.new()
	boat_root.visible = false
	add_child(boat_root)

	var deck_mesh: CylinderMesh = CylinderMesh.new()
	deck_mesh.top_radius = 2.2
	deck_mesh.bottom_radius = 2.0
	deck_mesh.height = 0.24
	var deck_mat: StandardMaterial3D = StandardMaterial3D.new()
	deck_mat.albedo_color = Color(0.36, 0.24, 0.14, 1.0)
	deck_mat.roughness = 0.96
	var deck: MeshInstance3D = MeshInstance3D.new()
	deck.mesh = deck_mesh
	deck.material_override = deck_mat
	deck.position = Vector3(0.0, 0.12, 0.0)
	boat_root.add_child(deck)

	# 돛 3개 슬롯 (boat_masts 1..3에 따라 순차 표시)
	var mast_offsets: Array = [Vector3(0.0, 0.2, 0.0), Vector3(-0.9, 0.2, 0.5), Vector3(0.9, 0.2, 0.5)]
	var pole_mesh: CylinderMesh = CylinderMesh.new()
	pole_mesh.top_radius = 0.07
	pole_mesh.bottom_radius = 0.09
	pole_mesh.height = 3.2
	var pole_mat: StandardMaterial3D = StandardMaterial3D.new()
	pole_mat.albedo_color = Color(0.38, 0.24, 0.13)
	var sail_mesh: BoxMesh = BoxMesh.new()
	sail_mesh.size = Vector3(1.5, 1.8, 0.08)
	var sail_mat: StandardMaterial3D = StandardMaterial3D.new()
	sail_mat.albedo_color = Color(0.96, 0.93, 0.84)

	for off in mast_offsets:
		var mroot: Node3D = Node3D.new()
		mroot.position = off
		mroot.visible = false
		var pole: MeshInstance3D = MeshInstance3D.new()
		pole.mesh = pole_mesh
		pole.material_override = pole_mat
		pole.position = Vector3(0.0, 1.6, 0.0)
		mroot.add_child(pole)
		var sail: MeshInstance3D = MeshInstance3D.new()
		sail.mesh = sail_mesh
		sail.material_override = sail_mat
		sail.position = Vector3(0.0, 2.0, 0.15)
		mroot.add_child(sail)
		boat_root.add_child(mroot)
		boat_mast_nodes.append(mroot)


func _build_abigail_visual() -> void:
	abigail_root = Node3D.new()
	abigail_root.visible = false
	add_child(abigail_root)
	var ab_tex: Texture2D = _get_sprite_tex("abigail", Color(0.96, 0.64, 0.88))
	abigail_sprite = _make_billboard(ab_tex, 2.0)
	_abigail_ghost_mat = DSTShaders.make_entity_material("entity_ghost_bloom", ab_tex, Color(1.0, 0.88, 0.96, 0.92))
	_abigail_ghost_mat.set_shader_parameter("bloom_strength", 0.52)
	abigail_sprite.material_override = _abigail_ghost_mat
	abigail_root.add_child(abigail_sprite)


func _build_chester_visual() -> void:
	chester_root = Node3D.new()
	chester_root.visible = false
	add_child(chester_root)
	chester_root.add_child(_make_shadow(0.95))
	chester_sprite = _make_billboard(_get_sprite_tex("chester", Color(0.84, 0.52, 0.24)), 1.95)
	chester_root.add_child(chester_sprite)


func _build_glommer_visual() -> void:
	glommer_root = Node3D.new()
	glommer_root.visible = false
	add_child(glommer_root)
	glommer_root.add_child(_make_shadow(0.9))
	glommer_sprite = _make_billboard(_get_sprite_tex("glommer", Color(0.76, 0.62, 0.88)), 2.05)
	glommer_root.add_child(glommer_sprite)


func _build_ally_visual() -> void:
	ally_root = Node3D.new()
	ally_root.visible = false
	add_child(ally_root)
	ally_root.add_child(_make_shadow(1.05))
	ally_sprite = _make_billboard(_get_sprite_tex("wathgrithr", Color(0.78, 0.28, 0.28)), 2.55)
	ally_root.add_child(ally_sprite)
	var lbl: Label3D = Label3D.new()
	lbl.font = DSTMedia.get_ui_font()
	lbl.text = "동료: Wigfrid (P2)"
	lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lbl.font_size = 26
	lbl.pixel_size = 0.011
	lbl.modulate = Color(0.55, 0.98, 0.62)
	lbl.outline_size = 6
	lbl.position = Vector3(0.0, 2.95, 0.0)
	ally_root.add_child(lbl)


func _build_click_ring() -> void:
	var cm: CylinderMesh = CylinderMesh.new()
	cm.top_radius = 0.95; cm.bottom_radius = 0.95; cm.height = 0.04
	click_ring_mat = StandardMaterial3D.new()
	click_ring_mat.albedo_color = Color(0.98, 0.85, 0.30, 0.60)
	click_ring_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	click_ring_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	click_ring = MeshInstance3D.new()
	click_ring.mesh = cm
	click_ring.material_override = click_ring_mat
	click_ring.visible = false
	add_child(click_ring)


func _build_weather_pool() -> void:
	var drop_mesh: BoxMesh = BoxMesh.new()
	drop_mesh.size = Vector3(0.06, 0.55, 0.06)
	var drop_mat: StandardMaterial3D = StandardMaterial3D.new()
	drop_mat.albedo_color = Color(0.70, 0.85, 1.0, 0.62)
	drop_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	drop_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for _i in range(42):
		var mi: MeshInstance3D = MeshInstance3D.new()
		mi.mesh = drop_mesh
		mi.material_override = drop_mat
		mi.visible = false
		add_child(mi)
		_weather_drops.append({
			"node": mi,
			"offset": Vector3(_weather_rng.randf_range(-16.0, 16.0), _weather_rng.randf_range(0.5, 13.0), _weather_rng.randf_range(-16.0, 16.0)),
			"speed": _weather_rng.randf_range(9.0, 14.0),
		})


func _make_billboard(tex: Texture2D, height_m: float) -> Sprite3D:
	var sp: Sprite3D = Sprite3D.new()
	sp.texture = tex
	sp.billboard = BaseMaterial3D.BILLBOARD_FIXED_Y
	sp.pixel_size = height_m / float(max(1, tex.get_height()))
	sp.centered = true
	sp.offset = Vector2(0.0, float(tex.get_height()) * 0.48)
	sp.alpha_cut = SpriteBase3D.ALPHA_CUT_DISCARD
	return sp


func _apply_kanim_clip(sp: Sprite3D, fx_mat: ShaderMaterial, entity: String, state: String, height_m: float, anim_t: float, is_flip: bool, fallback_col: Color, freeze_frame: int = -1) -> void:
	var clip: Dictionary = DSTMedia.get_kanim_clip(entity, state)
	if not clip.is_empty():
		var tex: Texture2D = clip["tex"]
		var nframes: int = int(clip["frames"])
		var fps: float = float(clip["fps"])
		var cell_h: int = int(clip["cell_h"])
		var fidx: int = clampi(freeze_frame, 0, nframes - 1) if freeze_frame >= 0 else (int(floor(max(0.0, anim_t) * fps)) % nframes)
		if sp.texture != tex or sp.hframes != nframes:
			sp.texture = tex
			sp.hframes = nframes
			sp.pixel_size = height_m / float(max(1, cell_h))
			sp.offset = Vector2(0.0, float(cell_h) * 0.48)
		if fx_mat != null:
			sp.frame = 0
			sp.flip_h = false
			fx_mat.set_shader_parameter("albedo_tex", tex)
			fx_mat.set_shader_parameter("hframes", float(nframes))
			fx_mat.set_shader_parameter("frame_idx", float(fidx))
			fx_mat.set_shader_parameter("flip_h", 1.0 if is_flip else 0.0)
		else:
			sp.frame = fidx
			sp.flip_h = is_flip
	else:
		var ftex: Texture2D = _get_sprite_tex(entity, fallback_col)
		if sp.texture != ftex or sp.hframes != 1:
			sp.texture = ftex
			sp.hframes = 1
			sp.frame = 0
			sp.pixel_size = height_m / float(max(1, ftex.get_height()))
			sp.offset = Vector2(0.0, float(ftex.get_height()) * 0.48)
		if fx_mat != null:
			sp.frame = 0
			sp.flip_h = false
			fx_mat.set_shader_parameter("albedo_tex", ftex)
			fx_mat.set_shader_parameter("hframes", 1.0)
			fx_mat.set_shader_parameter("frame_idx", 0.0)
			fx_mat.set_shader_parameter("flip_h", 1.0 if is_flip else 0.0)
		else:
			sp.flip_h = is_flip


func _get_sprite_tex(kind: String, primary: Color) -> Texture2D:
	var kanim_tex: Texture2D = DSTMedia.get_kanim_texture(kind)
	if kanim_tex != null:
		return kanim_tex
	var key: String = "%s_%s" % [kind, primary.to_html(false)]
	if tex_cache.has(key):
		return tex_cache[key]
	var s: int = 64
	var img: Image = Image.create(s, s, false, Image.FORMAT_RGBA8)
	img.fill(Color(0, 0, 0, 0))
	var ink: Color = Color(0.09, 0.08, 0.07, 1.0)

	for y in range(s):
		for x in range(s):
			var nx: float = (float(x) - 32.0) / 30.0
			var ny: float = (float(y) - 32.0) / 30.0
			var draw_col: Color = Color(0, 0, 0, 0)
			if kind == "player" or kind == "ghost":
				var head_d: float = Vector2(nx, (ny + 0.42) * 1.15).length()
				var body_in: bool = abs(nx) < 0.34 and ny > -0.15 and ny < 0.85
				if head_d < 0.38:
					draw_col = Color(0.95, 0.88, 0.78, 0.85 if kind == "ghost" else 1.0) if head_d < 0.31 else ink
				elif body_in:
					draw_col = primary if (abs(nx) < 0.27 and ny < 0.78) else ink
			elif kind == "evergreen":
				var cone1: bool = ny > -0.85 and ny < 0.45 and abs(nx) < (ny + 0.95) * 0.52
				var trunk: bool = ny >= 0.45 and ny < 0.92 and abs(nx) < 0.14
				if cone1:
					draw_col = primary if abs(nx) < (ny + 0.85) * 0.44 else ink
				elif trunk:
					draw_col = Color(0.36, 0.23, 0.13)
			elif kind == "campfire":
				var flame_d: float = Vector2(nx * 1.3, (ny - 0.1) * 0.85).length()
				var logs: bool = ny > 0.55 and ny < 0.85 and abs(nx) < 0.55
				if flame_d < 0.45 and ny < 0.65:
					draw_col = Color(1.0, 0.85, 0.25) if flame_d < 0.22 else Color(0.96, 0.42, 0.12)
				elif logs:
					draw_col = Color(0.35, 0.22, 0.12) if ny < 0.78 else ink
			elif kind == "deerclops" or kind == "mutated_deerclops":
				var body_d: float = Vector2(nx * 0.9, ny * 0.75).length()
				var eye_d: float = Vector2(nx, ny + 0.32).length()
				if eye_d < 0.17:
					draw_col = Color(0.35, 0.92, 1.0) if kind == "mutated_deerclops" else Color(1.0, 0.95, 0.85)
				elif body_d < 0.75:
					draw_col = primary if body_d < 0.66 else ink
			else:
				var d: float = Vector2(nx, ny).length()
				if d < 0.65:
					draw_col = primary if d < 0.55 else ink
			if draw_col.a > 0.0:
				img.set_pixel(x, y, draw_col)

	var tex: ImageTexture = ImageTexture.create_from_image(img)
	tex_cache[key] = tex
	return tex


func _spawn_floating_popup(pos: Vector2, text: String, col: Color) -> void:
	var lbl: Label3D = Label3D.new()
	lbl.font = DSTMedia.get_ui_font()
	lbl.text = text
	lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lbl.font_size = 38
	lbl.pixel_size = 0.012
	lbl.modulate = col
	lbl.outline_size = 8
	lbl.outline_modulate = Color(0.05, 0.04, 0.03, 0.95)
	lbl.no_depth_test = true
	lbl.position = Vector3(pos.x, 2.55, pos.y)
	add_child(lbl)
	_floating_popups.append({"node": lbl, "age": 0.0, "max_age": 1.15})


func sync_visuals(dt: float) -> void:
	_anim_time += dt

	# 1. 시간대/계절/정신력/동굴 악몽 주기에 따른 조명 (REA ambientlighting.lua RGB + Light 프로필)
	if _ground_mat != null:
		_ground_mat.set_shader_parameter("is_caves", 1.0 if sim.shard == "caves" else 0.0)
	var cc_spec_lit: Dictionary = sim.get_active_colourcube_spec()
	var amb_col: Color = cc_spec_lit.get("ambient_rgb", Color(0.88, 0.85, 0.76))
	var sun_e: float = 1.15
	if sim.shard == "caves":
		amb_col = amb_col.lerp(Color(0.46, 0.50, 0.62), 0.55)
		sun_e = 0.62
		if sim.nightmare_phase == "warn":
			amb_col = amb_col.lerp(Color(0.72, 0.35, 0.42), 0.40)
		elif sim.nightmare_phase == "wild":
			amb_col = amb_col.lerp(Color(0.82, 0.20, 0.28), 0.58)
	elif sim.phase == "dusk":
		amb_col = amb_col.lerp(Color(0.82, 0.50, 0.36), 0.45)
		sun_e = 0.65
	elif sim.phase == "night":
		amb_col = amb_col if sim.moon_phase == "full" else amb_col.lerp(Color(0.08, 0.10, 0.16), 0.55)
		sun_e = 0.48 if sim.moon_phase == "full" else 0.14
	if sim.shard != "caves":
		if sim.get_season_name() == "winter":
			amb_col = amb_col.lerp(Color(0.68, 0.82, 0.98), 0.28)
		elif sim.get_season_name() == "summer":
			amb_col = amb_col.lerp(Color(1.0, 0.76, 0.48), 0.22)
	if sim.is_enlightened():
		amb_col = amb_col.lerp(Color(0.75, 0.95, 1.0), 0.38)
	elif sim.is_insane():
		amb_col = amb_col.lerp(Color(0.42, 0.18, 0.28), 0.30)

	env_node.environment.ambient_light_color = amb_col
	sun_light.light_energy = sun_e
	if _ground_mat != null:
		var season_name: String = sim.get_season_name()
		var snow_lvl: float = 0.88 if (season_name == "winter" and sim.shard != "caves") else (0.22 if (season_name == "spring" and sim.day_in_season <= 3 and sim.shard != "caves") else 0.0)
		var wet_lvl: float = clamp((sim.moisture / 75.0) + (0.45 if sim.is_raining else 0.0), 0.0, 1.0)
		var g_tint: Color = amb_col * clamp(0.42 + sun_e * 0.58, 0.32, 1.15)
		_ground_mat.set_shader_parameter("ambient_tint", Vector3(g_tint.r, g_tint.g, g_tint.b))
		_ground_mat.set_shader_parameter("snow_level", snow_lvl)
		_ground_mat.set_shader_parameter("wetness", wet_lvl)

	# 2. 플레이어 다중 프레임 KAnim(idle/run/atk) + 셰이더 피격/동결/유령 블룸
	var ccol: Color = Color.from_string(str(sim.db.data["characters"][sim.character_id]["color"]), Color(0.84, 0.27, 0.23))
	var moving: bool = sim.player_vel.length_squared() > 0.25
	var is_werebeaver: bool = (sim.character_id == "woodie" and str(sim.woodie_were.get("weremode", "none")) != "none")
	var pkey: String = "ghost" if sim.is_ghost else ("werebeaver" if is_werebeaver else sim.character_id)
	var pstate: String = "idle"
	if not sim.is_ghost:
		if sim.attack_anim_timer > 0.0:
			pstate = "atk"
		elif moving and not sim.on_boat:
			pstate = "run"
	var walk_bob: float = abs(sin(_anim_time * 11.0)) * 0.07 if (moving and not sim.on_boat) else 0.0
	var ghost_bob: float = (0.35 + sin(_anim_time * 3.0) * 0.14) if sim.is_ghost else 0.0
	var boat_elev: float = 0.26 if sim.on_boat else (0.52 if sim.riding_beefalo else 0.0)
	var lunge_off: Vector2 = sim.player_facing.normalized() * (0.38 if sim.attack_anim_timer > 0.0 else 0.0)

	player_root.position = Vector3(sim.player_pos.x, 0.0, sim.player_pos.y)
	player_sprite.position = Vector3(lunge_off.x, walk_bob + ghost_bob + boat_elev, lunge_off.y)
	var is_p_flip: bool = sim.player_facing.x < -0.15
	var has_head_lamp: bool = str(sim.equip_head.get("id", "")) == "minerhat" or str(sim.equip_body.get("id", "")) == "yellowamulet"
	var has_hot_stone: bool = int(sim.inventory.get("heatrock", 0)) > 0 and sim.heatrock_range >= 5
	if sim.is_ghost:
		if player_sprite.material_override != _player_ghost_mat:
			player_sprite.material_override = _player_ghost_mat
		_apply_kanim_clip(player_sprite, _player_ghost_mat, "ghost", "idle", 2.5, _anim_time, is_p_flip, Color(0.75, 0.92, 0.98))
	else:
		if player_sprite.material_override != _player_fx_mat:
			player_sprite.material_override = _player_fx_mat
		_apply_kanim_clip(player_sprite, _player_fx_mat, pkey, pstate, 2.6, _anim_time, is_p_flip, ccol)
		_player_fx_mat.set_shader_parameter("hit_flash", 1.0 if sim.player_hit_flash > 0.0 else 0.0)
		_player_fx_mat.set_shader_parameter("freeze_tint", 1.0 if sim.freeze_timer > 0.0 else (clamp((10.0 - sim.temperature) / 10.0, 0.0, 0.55) if sim.temperature < 10.0 else 0.0))
		_player_fx_mat.set_shader_parameter("glow_strength", 0.55 if (sim.character_id == "willow" or sim.equip_hands == "torch" or has_head_lamp or has_hot_stone) else 0.0)
	if sim.player_hit_flash > 0.14:
		_impact_pulse = max(_impact_pulse, 0.45)

	# 2b. 협동 AI 동료(Wigfrid) 다중 프레임 KAnim 동기화
	ally_root.visible = sim.coop_ally_active
	if sim.coop_ally_active:
		ally_root.position = Vector3(sim.coop_ally_pos.x, 0.0, sim.coop_ally_pos.y)
		var ally_atk: bool = sim._coop_ally_cd > 0.55
		var ally_st: String = "atk" if ally_atk else "run"
		_apply_kanim_clip(ally_sprite, null, "wathgrithr", ally_st, 2.55, _anim_time + 0.35, sim.player_pos.x < sim.coop_ally_pos.x, Color(0.78, 0.28, 0.28))

	# 2c. 보스 특수 패턴 바닥 텔레그래프 링, 거미줄 GroundCreep 셰이더 매트 및 클릭 타겟 링 동기화
	_sync_telegraphs()
	_sync_ground_creep()
	if click_ring != null:
		if sim.click_target.is_empty():
			click_ring.visible = false
		else:
			click_ring.visible = true
			var tp: Vector2 = sim.click_target["pos"]
			var pulse: float = 0.85 + sin(_anim_time * 9.0) * 0.16
			click_ring.position = Vector3(tp.x, 0.05, tp.y)
			click_ring.scale = Vector3(pulse, 1.0, pulse)
			var mode: String = str(sim.click_target.get("mode", "move"))
			click_ring_mat.albedo_color = Color(1.0, 0.28, 0.24, 0.62) if mode == "attack" else (Color(0.45, 0.96, 0.55, 0.62) if mode == "interact" else Color(0.98, 0.85, 0.30, 0.58))

	# 3. 보트 & 돛 3D 동기화
	boat_root.visible = sim.boat_active
	if sim.boat_active:
		var rock_y: float = sin(_anim_time * 2.6) * 0.05
		boat_root.position = Vector3(sim.boat_pos.x, rock_y, sim.boat_pos.y)
		boat_root.rotation.z = sin(_anim_time * 1.9) * 0.035
		for mi in range(boat_mast_nodes.size()):
			boat_mast_nodes[mi].visible = mi < sim.boat_masts

	# 4. 웬디 아비게일 영혼 & 체스터 동반자 KAnim 동기화
	abigail_root.visible = (sim.character_id == "wendy" and not sim.is_ghost)
	if abigail_root.visible:
		abigail_root.position = Vector3(sim.abigail_pos.x, 0.25 + sin(_anim_time * 3.6) * 0.14, sim.abigail_pos.y)
		_apply_kanim_clip(abigail_sprite, _abigail_ghost_mat, "abigail", "idle", 2.0, _anim_time, sim.player_pos.x < sim.abigail_pos.x, Color(0.96, 0.64, 0.88))

	if chester_root != null:
		chester_root.visible = (int(sim.inventory.get("chester_eyebone", 0)) > 0 and not sim.is_ghost)
		if chester_root.visible:
			var ch_hopping: bool = moving and not sim.on_boat
			var ch_hop_y: float = abs(sin(_anim_time * 9.5)) * 0.18 if ch_hopping else 0.0
			chester_root.position = Vector3(sim.chester_pos.x, 0.0, sim.chester_pos.y)
			chester_sprite.position = Vector3(0.0, ch_hop_y, 0.0)
			_apply_kanim_clip(chester_sprite, null, "chester", "run" if ch_hopping else "idle", 1.95, _anim_time, sim.player_pos.x < sim.chester_pos.x, Color(0.84, 0.52, 0.24))

	if glommer_root != null:
		glommer_root.visible = (int(sim.inventory.get("glommerflower", 0)) > 0 and not sim.is_ghost)
		if glommer_root.visible:
			glommer_root.position = Vector3(sim.glommer_pos.x, 0.0, sim.glommer_pos.y)
			glommer_sprite.position = Vector3(0.0, 0.42 + sin(_anim_time * 5.2) * 0.16, 0.0)
			_apply_kanim_clip(glommer_sprite, null, "glommer", "run" if moving else "idle", 2.05, _anim_time, sim.player_pos.x < sim.glommer_pos.x, Color(0.76, 0.62, 0.88))

	# 5. 모닥불/라이터/광부모자 동적 광원 (REA Light::SetRadius / SetColour 프로필) + 플리커링
	var best_fire_energy: float = 0.0
	var fire_pos: Vector3 = Vector3(sim.player_pos.x, 1.6, sim.player_pos.y)
	var active_lp_id: String = "campfire"
	if sim.character_id == "willow":
		best_fire_energy = 2.0
		active_lp_id = "torch"
	if sim.equip_hands == "torch" and int(sim.inventory.get("torch", 0)) > 0:
		best_fire_energy = max(best_fire_energy, 3.0)
		active_lp_id = "torch"
	if has_head_lamp:
		best_fire_energy = max(best_fire_energy, 3.6)
		active_lp_id = "minerhat" if str(sim.equip_head.get("id", "")) == "minerhat" else "yellowamulet"
	elif has_hot_stone:
		best_fire_energy = max(best_fire_energy, 2.2)
		active_lp_id = "campfire"
	for s in sim.structures:
		if str(s["kind"]) == "campfire" and float(s["fuel"]) > 0.0:
			best_fire_energy = 5.6
			fire_pos = Vector3(s["pos"].x, 1.6, s["pos"].y)
			active_lp_id = "campfire"
			break
	var lp: Dictionary = sim.db.get_rea_light_profile(active_lp_id) if sim.db != null else {}
	if not lp.is_empty():
		fire_light.omni_range = float(lp.get("radius", 14.0))
		var lrgb: Array = lp.get("rgb", [1.0, 0.72, 0.32])
		fire_light.light_color = Color(float(lrgb[0]), float(lrgb[1]), float(lrgb[2]))
	var flicker: float = 1.0 + sin(_anim_time * 14.0) * 0.09 + cos(_anim_time * 23.0) * 0.05
	fire_light.position = fire_pos
	fire_light.light_energy = best_fire_energy * flicker
	if _ground_mat != null:
		_ground_mat.set_shader_parameter("fire_pos", fire_pos)
		_ground_mat.set_shader_parameter("fire_radius", 14.5 if best_fire_energy >= 4.0 else (8.5 if best_fire_energy > 0.5 else 0.0))

	# 6. 날씨(비/겨울 눈) 3D 파티클 업데이트
	var show_snow: bool = sim.get_season_name() == "winter"
	var show_weather: bool = sim.is_raining or show_snow
	for wd in _weather_drops:
		var mi: MeshInstance3D = wd["node"]
		mi.visible = show_weather
		if not show_weather:
			continue
		var off: Vector3 = wd["offset"]
		var spd: float = float(wd["speed"]) * (0.35 if show_snow else 1.0)
		off.y -= spd * dt
		if show_snow:
			off.x += sin(_anim_time * 2.5 + off.z) * 0.8 * dt
		if off.y < 0.1:
			off.y = 13.0
			off.x = _weather_rng.randf_range(-16.0, 16.0)
			off.z = _weather_rng.randf_range(-16.0, 16.0)
		wd["offset"] = off
		mi.scale = Vector3(1.8, 0.25, 1.8) if show_snow else Vector3(1.0, 1.0, 1.0)
		mi.position = Vector3(sim.player_pos.x + off.x, off.y, sim.player_pos.y + off.z)

	# 7. 플로팅 텍스트 이벤트 소비 + 가산 셰이더 3D VFX 파티클/충격파 스폰
	while sim.floating_events.size() > 0:
		var ev: Dictionary = sim.floating_events.pop_front()
		var ev_text: String = str(ev["text"])
		var ev_pos: Vector2 = ev["pos"]
		var ev_col: Color = ev["color"]
		_spawn_floating_popup(ev_pos, ev_text, ev_col)
		if ev_text.find("동결") != -1 or ev_text.find("얼음") != -1 or ev_text.find("냉기") != -1:
			spawn_vfx_burst(ev_pos, "frost", 10)
			spawn_reveal_ring(ev_pos, Color(0.56, 0.92, 1.0, 0.9), 3.6, 0.50)
		elif ev_text.find("평면") != -1 or ev_text.find("아비게일") != -1 or ev_text.find("달") != -1:
			spawn_vfx_burst(ev_pos, "lunar", 9)
			spawn_reveal_ring(ev_pos, Color(0.62, 0.95, 1.0, 0.85), 3.2, 0.48)
		elif ev_text.find("-") != -1 or ev_text.find("치명") != -1 or ev_text.find("강타") != -1:
			spawn_vfx_burst(ev_pos, "hit", 8)
			spawn_reveal_ring(ev_pos, Color(1.0, 0.56, 0.24, 0.85), 2.4, 0.38)
		else:
			spawn_vfx_burst(ev_pos, "gather", 5)

	_step_vfx_pools(dt)
	for pi in range(_floating_popups.size() - 1, -1, -1):
		var fp: Dictionary = _floating_popups[pi]
		fp["age"] = float(fp["age"]) + dt
		var lbl: Label3D = fp["node"]
		lbl.position.y += 1.35 * dt
		var alpha: float = clamp(1.0 - float(fp["age"]) / float(fp["max_age"]), 0.0, 1.0)
		lbl.modulate.a = alpha
		lbl.outline_modulate.a = alpha * 0.9
		if float(fp["age"]) >= float(fp["max_age"]):
			lbl.queue_free()
			_floating_popups.remove_at(pi)

	# 8. 자원/구조물/농장/생물 동기화 (접지 그림자 + 원작 셰이더 머티리얼 + 생물 HP바)
	_sync_entities(sim.resources, resource_nodes, func(r: Dictionary) -> Dictionary:
		var k: String = str(r["kind"])
		var col: Color = Color(0.18, 0.42, 0.20)
		var h: float = 3.6
		var sh_s: float = 1.2
		var fx_port: String = ""
		match k:
			"boulder": col = Color(0.55, 0.54, 0.50); h = 2.0; sh_s = 1.1
			"sapling": col = Color(0.54, 0.40, 0.22); h = 1.6; sh_s = 0.65
			"grass_tuft": col = Color(0.72, 0.66, 0.24); h = 1.3; sh_s = 0.65
			"berrybush": col = Color(0.24, 0.50, 0.24); h = 1.8; sh_s = 0.95
			"lunar_crystal": col = Color(0.55, 0.92, 0.96); h = 2.6; sh_s = 1.0; fx_port = "entity_holo_planar"
			"mushtree": col = Color(0.28, 0.62, 0.78); h = 3.5; sh_s = 1.2
			"lightflower": col = Color(0.95, 0.92, 0.42); h = 1.8; sh_s = 0.7; fx_port = "entity_anim_fx"
			"spiderden": col = Color(0.88, 0.87, 0.90); h = 2.5; sh_s = 1.45
			"beehive": col = Color(0.95, 0.78, 0.28); h = 2.2; sh_s = 1.15
		return _make_entity_bundle(_get_sprite_tex(k, col), h, sh_s, false, fx_port, int(r["id"]))
	, true, false)

	_sync_entities(sim.structures, structure_nodes, func(s: Dictionary) -> Dictionary:
		var k: String = str(s["kind"])
		var col: Color = Color(0.85, 0.55, 0.25)
		var h: float = 2.6
		var sh_s: float = 1.25
		var fx_port: String = ""
		match k:
			"campfire": col = Color(1.0, 0.52, 0.15); h = 2.1; sh_s = 1.15; fx_port = "entity_anim_fx"
			"researchlab": col = Color(0.72, 0.58, 0.34); h = 3.4; sh_s = 1.35
			"researchlab2": col = Color(0.56, 0.72, 0.86); h = 3.6; sh_s = 1.45
			"researchlab4": col = Color(0.68, 0.48, 0.78); h = 3.4; sh_s = 1.35
			"researchlab3": col = Color(0.45, 0.28, 0.68); h = 3.7; sh_s = 1.45; fx_port = "entity_anim_fx"
			"cookpot": col = Color(0.28, 0.28, 0.32); h = 2.6; sh_s = 1.15
			"meatrack": col = Color(0.68, 0.50, 0.32); h = 2.9; sh_s = 1.2
			"icebox": col = Color(0.78, 0.86, 0.92); h = 2.3; sh_s = 1.15
			"saltbox": col = Color(0.88, 0.92, 0.96); h = 2.5; sh_s = 1.2
			"beebox": col = Color(0.92, 0.74, 0.32); h = 2.6; sh_s = 1.2
			"birdcage": col = Color(0.85, 0.72, 0.35); h = 3.1; sh_s = 1.15
			"tent": col = Color(0.86, 0.82, 0.68); h = 3.1; sh_s = 1.85
			"pighouse": col = Color(0.76, 0.56, 0.38); h = 3.9; sh_s = 1.65
			"mermhouse": col = Color(0.46, 0.58, 0.42); h = 3.7; sh_s = 1.6
			"statueglommer": col = Color(0.72, 0.70, 0.78); h = 3.5; sh_s = 1.5
			"firesuppressor": col = Color(0.72, 0.82, 0.90); h = 3.2; sh_s = 1.35
			"eyeturret": col = Color(0.88, 0.78, 0.42); h = 3.6; sh_s = 1.35; fx_port = "entity_anim_fx"
			"resurrectionstone": col = Color(0.64, 0.68, 0.72); h = 3.3; sh_s = 1.75; fx_port = "entity_anim_fx"
			"pigking": col = Color(0.95, 0.72, 0.58); h = 3.9; sh_s = 2.15
			"cave_entrance": col = Color(0.32, 0.30, 0.28); h = 2.9; sh_s = 1.8
			"ancient_altar": col = Color(0.86, 0.72, 0.30); h = 3.6; sh_s = 1.6; fx_port = "entity_anim_fx"
		return _make_entity_bundle(_get_sprite_tex(k, col), h, sh_s, false, fx_port, int(s["id"]))
	, false, false)

	_sync_entities(sim.farm_plots, farm_nodes, func(fp: Dictionary) -> Dictionary:
		return _make_entity_bundle(_get_sprite_tex("farm_plot", Color(0.48, 0.34, 0.18)), 1.9, 1.3, false, "", int(fp["id"]))
	, false, false)

	_sync_entities(sim.creatures, creature_nodes, func(c: Dictionary) -> Dictionary:
		var k: String = str(c["kind"])
		var col: Color = Color(0.16, 0.15, 0.18)
		var h: float = 1.8
		var sh_s: float = 0.9
		var fx_port: String = "entity_anim_fx"
		match k:
			"hound": col = Color(0.38, 0.26, 0.22); h = 1.9; sh_s = 0.95
			"frog": col = Color(0.36, 0.68, 0.28); h = 1.45; sh_s = 0.75
			"merm": col = Color(0.38, 0.62, 0.44); h = 2.55; sh_s = 1.05
			"knight": col = Color(0.66, 0.58, 0.48); h = 3.1; sh_s = 1.2
			"tentacle": col = Color(0.48, 0.24, 0.56); h = 3.5; sh_s = 1.15
			"beequeen": col = Color(0.95, 0.78, 0.22); h = 5.7; sh_s = 2.2
			"klaus": col = Color(0.82, 0.24, 0.24); h = 5.6; sh_s = 2.2
			"antlion": col = Color(0.82, 0.64, 0.36); h = 5.0; sh_s = 2.3
			"toadstool": col = Color(0.56, 0.32, 0.68); h = 5.8; sh_s = 2.3
			"malbatross": col = Color(0.34, 0.52, 0.78); h = 5.5; sh_s = 2.1
			"beefalo": col = Color(0.52, 0.38, 0.24); h = 3.3; sh_s = 1.65
			"pigman": col = Color(0.92, 0.68, 0.66); h = 2.5; sh_s = 1.05
			"werepig": col = Color(0.42, 0.28, 0.22); h = 2.85; sh_s = 1.25
			"tallbird": col = Color(0.18, 0.20, 0.26); h = 3.4; sh_s = 1.15
			"koalefant": col = Color(0.76, 0.45, 0.42); h = 3.6; sh_s = 1.75
			"walrus": col = Color(0.36, 0.48, 0.62); h = 2.75; sh_s = 1.15
			"krampus": col = Color(0.72, 0.22, 0.20); h = 2.85; sh_s = 1.15
			"crawlinghorror": col = Color(0.12, 0.08, 0.16); h = 2.4; sh_s = 1.0; fx_port = "entity_haunted_plasma"
			"terrorbeak": col = Color(0.20, 0.06, 0.14); h = 2.8; sh_s = 1.1; fx_port = "entity_haunted_plasma"
			"deerclops": col = Color(0.76, 0.80, 0.86); h = 5.4; sh_s = 2.1; fx_port = "entity_anim_fx"
			"mutated_deerclops": col = Color(0.52, 0.84, 0.94); h = 5.8; sh_s = 2.2; fx_port = "entity_holo_planar"
			"bearger": col = Color(0.45, 0.42, 0.38); h = 5.6; sh_s = 2.3; fx_port = "entity_anim_fx"
			"dragonfly": col = Color(0.88, 0.42, 0.22); h = 5.5; sh_s = 2.1; fx_port = "entity_anim_fx"
			"moose": col = Color(0.68, 0.66, 0.62); h = 5.4; sh_s = 2.1; fx_port = "entity_anim_fx"
			"fuelweaver": col = Color(0.28, 0.16, 0.36); h = 6.2; sh_s = 2.2; fx_port = "entity_haunted_plasma"
			"celestial_champion": col = Color(0.58, 0.90, 0.98); h = 6.4; sh_s = 2.4; fx_port = "entity_holo_planar"
		return _make_entity_bundle(_get_sprite_tex(k, col), h, sh_s, true, fx_port, int(c["id"]))
	, false, true)


func _make_entity_bundle(tex: Texture2D, height_m: float, shadow_scale: float, with_hp_label: bool, fx_port: String = "", uid: int = 0) -> Dictionary:
	var root: Node3D = Node3D.new()
	var sh: MeshInstance3D = _make_shadow(shadow_scale)
	root.add_child(sh)
	var sp: Sprite3D = _make_billboard(tex, height_m)
	var fx_mat: ShaderMaterial = null
	if not fx_port.is_empty():
		fx_mat = DSTShaders.make_entity_material(fx_port, tex, Color(1.0, 1.0, 1.0, 1.0))
		if fx_port == "entity_haunted_plasma":
			fx_mat.set_shader_parameter("haunt_seed", float(uid % 37) * 0.37)
			fx_mat.set_shader_parameter("haunt_strength", 0.68)
		elif fx_port == "entity_holo_planar":
			fx_mat.set_shader_parameter("holo_lerp", 0.62)
		elif fx_port == "entity_anim_fx":
			fx_mat.set_shader_parameter("glow_strength", 1.15 if not with_hp_label else 0.0)
		sp.material_override = fx_mat
	root.add_child(sp)
	var hp_lbl: Label3D = null
	if with_hp_label:
		hp_lbl = Label3D.new()
		hp_lbl.font = DSTMedia.get_ui_font()
		hp_lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		hp_lbl.font_size = 28
		hp_lbl.pixel_size = 0.011
		hp_lbl.outline_size = 6
		hp_lbl.position = Vector3(0.0, height_m + 0.45, 0.0)
		hp_lbl.visible = false
		root.add_child(hp_lbl)
	return {"root": root, "sprite": sp, "hp_label": hp_lbl, "fx_mat": fx_mat, "fx_port": fx_port, "height_m": height_m, "fallback_col": Color(0.6, 0.6, 0.6)}


func _sync_entities(items: Array, cache: Dictionary, factory: Callable, hide_when_zero_hp: bool, is_creature: bool) -> void:
	var cam_node: Camera3D = get_viewport().get_camera_3d() if get_viewport() != null else null
	var use_top_bb: bool = (cam_node is DSTCamera) and (cam_node as DSTCamera).pitch_deg >= 62.0
	var bb_mode: BaseMaterial3D.BillboardMode = BaseMaterial3D.BILLBOARD_ENABLED if use_top_bb else BaseMaterial3D.BILLBOARD_FIXED_Y
	if ally_sprite != null:
		ally_sprite.billboard = bb_mode
	if chester_sprite != null:
		chester_sprite.billboard = bb_mode
	if glommer_sprite != null:
		glommer_sprite.billboard = bb_mode

	var seen: Dictionary = {}
	for it in items:
		var uid: int = int(it["id"])
		seen[uid] = true
		var bundle: Dictionary
		if cache.has(uid):
			bundle = cache[uid]
		else:
			bundle = factory.call(it)
			add_child(bundle["root"])
			cache[uid] = bundle
		var root: Node3D = bundle["root"]
		var sp: Sprite3D = bundle["sprite"]
		sp.billboard = bb_mode
		var fx_mat: ShaderMaterial = bundle.get("fx_mat", null)
		var fx_port: String = str(bundle.get("fx_port", ""))
		var height_m: float = float(bundle.get("height_m", 2.2))
		var kind_s: String = str(it.get("kind", ""))
		var p: Vector2 = it["pos"]
		root.position = Vector3(p.x, 0.0, p.y)
		if hide_when_zero_hp:
			root.visible = int(it.get("hp", 1)) > 0
		else:
			root.visible = true

		if not is_creature:
			if kind_s == "campfire":
				var lit: bool = float(it.get("fuel", 0.0)) > 0.0
				_apply_kanim_clip(sp, fx_mat, "campfire", "idle", height_m, _anim_time + float(uid) * 0.2, false, Color(1.0, 0.52, 0.15), -1 if lit else 0)
				if fx_mat != null:
					fx_mat.set_shader_parameter("glow_strength", 1.35 if lit else 0.0)
					fx_mat.set_shader_parameter("glow_color", Vector3(1.0, 0.56, 0.14))
			elif kind_s == "cookpot":
				var cooking: bool = float(it.get("cook_timer", 0.0)) > 0.0
				_apply_kanim_clip(sp, fx_mat, "cookpot", "idle", height_m, _anim_time, false, Color(0.28, 0.28, 0.32), -1 if cooking else 0)
			elif kind_s == "meatrack":
				var drying: bool = str(it.get("dry_item", "")) != ""
				_apply_kanim_clip(sp, fx_mat, "meatrack", "idle", height_m, _anim_time, false, Color(0.68, 0.50, 0.32), -1 if drying else 0)
			elif kind_s == "resurrectionstone":
				var used_rs: bool = bool(it.get("used", false))
				_apply_kanim_clip(sp, fx_mat, "resurrectionstone", "idle", height_m, _anim_time, false, Color(0.64, 0.68, 0.72), 0 if used_rs else -1)
				if fx_mat != null:
					fx_mat.set_shader_parameter("glow_strength", 0.0 if used_rs else 0.75)
					fx_mat.set_shader_parameter("glow_color", Vector3(0.55, 0.95, 0.82))
			elif kind_s == "eyeturret":
				var firing_t: bool = float(it.get("atk_flash", 0.0)) > 0.0
				_apply_kanim_clip(sp, fx_mat, "eyeturret", "atk" if firing_t else "idle", height_m, _anim_time, false, Color(0.88, 0.78, 0.42))
				if fx_mat != null:
					fx_mat.set_shader_parameter("glow_strength", 1.3 if firing_t else 0.35)
					fx_mat.set_shader_parameter("glow_color", Vector3(1.0, 0.85, 0.30))
			elif kind_s in ["evergreen", "sapling", "grass_tuft", "berrybush", "spiderden", "beehive", "researchlab2", "researchlab4", "researchlab3", "icebox", "saltbox", "beebox", "birdcage", "tent", "pighouse", "mermhouse", "statueglommer", "firesuppressor", "pigking"]:
				_apply_kanim_clip(sp, fx_mat, kind_s, "idle", height_m, _anim_time + float(uid) * 0.63, false, Color(0.24, 0.50, 0.24))
				if fx_mat != null and kind_s == "researchlab3":
					fx_mat.set_shader_parameter("glow_strength", 0.95)
					fx_mat.set_shader_parameter("glow_color", Vector3(0.75, 0.32, 0.98))
			elif fx_mat != null and fx_port == "entity_anim_fx":
				if kind_s == "lightflower":
					fx_mat.set_shader_parameter("glow_strength", 1.1)
					fx_mat.set_shader_parameter("glow_color", Vector3(0.95, 0.92, 0.42))
				elif kind_s == "ancient_altar":
					fx_mat.set_shader_parameter("glow_strength", 0.85)
					fx_mat.set_shader_parameter("glow_color", Vector3(0.92, 0.72, 0.25))

		if is_creature:
			var aggro: bool = bool(it.get("aggro", false))
			var frozen_c: bool = float(it.get("frozen_timer", 0.0)) > 0.0
			var sleeping_c: bool = float(it.get("sleep_timer", 0.0)) > 0.0
			var burning_c: bool = float(it.get("burn_timer", 0.0)) > 0.0
			var atk_p: float = max(0.5, float(it.get("attack_period", 2.0)))
			var is_atk: bool = float(it.get("cd", 0.0)) > atk_p * 0.68
			var is_mounted_beefalo: bool = (kind_s == "beefalo" and sim.riding_beefalo and p.distance_to(sim.player_pos) < 1.2)
			var c_state: String = "idle" if (frozen_c or sleeping_c) else ("atk" if is_atk else ("run" if (aggro or (is_mounted_beefalo and sim.player_vel.length_squared() > 0.25)) else "idle"))
			var is_flip: bool = (sim.player_facing.x < -0.15) if is_mounted_beefalo else (sim.player_pos.x < p.x)
			var eff_h: float = 2.85 if kind_s == "werepig" else (2.5 if kind_s == "pigman" else height_m)
			_apply_kanim_clip(sp, fx_mat, kind_s, c_state, eff_h, _anim_time + float(uid) * 0.41, is_flip, Color(0.5, 0.5, 0.5), 0 if (frozen_c or sleeping_c) else -1)
			sp.position.y = 0.0
			var hf: float = 1.0 if float(it.get("hit_flash", 0.0)) > 0.0 else 0.0
			var shielded: bool = float(it.get("shield_timer", 0.0)) > 0.0
			if fx_mat != null:
				fx_mat.set_shader_parameter("hit_flash", hf)
				if fx_port == "entity_haunted_plasma":
					fx_mat.set_shader_parameter("haunt_strength", 0.95 if shielded else 0.65)
				elif fx_port == "entity_anim_fx":
					fx_mat.set_shader_parameter("freeze_tint", 1.0 if frozen_c else 0.0)
					fx_mat.set_shader_parameter("glow_strength", 1.35 if (kind_s == "dragonfly" or burning_c) else 0.0)
					fx_mat.set_shader_parameter("glow_color", Vector3(1.0, 0.42, 0.12))
			else:
				if hf > 0.5:
					sp.modulate = Color(1.0, 0.35, 0.35, 1.0)
				elif shielded:
					sp.modulate = Color(0.76, 0.42, 1.0, 1.0)
				else:
					sp.modulate = Color(1.0, 1.0, 1.0, 1.0)
			var hp_lbl: Label3D = bundle.get("hp_label", null)
			if hp_lbl != null:
				var cur_hp: float = float(it["hp"])
				var max_hp: float = float(it["max_hp"])
				if cur_hp < max_hp or bool(it.get("boss", false)) or sleeping_c:
					hp_lbl.visible = true
					var slp_prefix: String = "💤 " if sleeping_c else ""
					hp_lbl.text = "%s%s %.0f/%.0f" % [slp_prefix, str(it["name"]), max(0.0, cur_hp), max_hp]
					hp_lbl.modulate = Color(0.55, 0.94, 1.0) if bool(it.get("planar_entity", false)) else Color(1.0, 0.78, 0.45)
				else:
					hp_lbl.visible = false

	var existing: Array = cache.keys()
	for uid in existing:
		if not seen.has(uid):
			var node: Node = cache[uid]["root"]
			node.queue_free()
			cache.erase(uid)


func _sync_telegraphs() -> void:
	var cam_node: Camera3D = get_viewport().get_camera_3d() if get_viewport() != null else null
	var use_top_bb: bool = (cam_node is DSTCamera) and (cam_node as DSTCamera).pitch_deg >= 62.0
	var bb_mode: BaseMaterial3D.BillboardMode = BaseMaterial3D.BILLBOARD_ENABLED if use_top_bb else BaseMaterial3D.BILLBOARD_FIXED_Y
	if ally_sprite != null:
		ally_sprite.billboard = bb_mode
	if chester_sprite != null:
		chester_sprite.billboard = bb_mode
	if glommer_sprite != null:
		glommer_sprite.billboard = bb_mode

	var seen: Dictionary = {}
	for tg in sim.boss_telegraphs:
		var uid: int = int(tg["id"])
		seen[uid] = true
		var entry: Dictionary
		if telegraph_nodes.has(uid):
			entry = telegraph_nodes[uid]
		else:
			var rnode: MeshInstance3D = MeshInstance3D.new()
			var col: Color = tg["color"]
			var pm: PlaneMesh = PlaneMesh.new()
			pm.size = Vector2(2.0, 2.0)
			var tmat: ShaderMaterial = DSTShaders.make_telegraph_material(Color(col.r, col.g, col.b, 0.88))
			rnode.mesh = pm
			rnode.material_override = tmat
			add_child(rnode)
			entry = {"root": rnode, "mat": tmat, "pos": tg["pos"], "color": col, "radius": float(tg["radius"])}
			telegraph_nodes[uid] = entry

		var p: Vector2 = tg["pos"]
		var rad: float = float(tg["radius"])
		var prog: float = clamp(1.0 - float(tg["timer"]) / max(0.01, float(tg["max_timer"])), 0.08, 1.0)
		entry["pos"] = p
		entry["radius"] = rad
		entry["root"].position = Vector3(p.x, 0.06, p.y)
		entry["root"].scale = Vector3(rad, 1.0, rad)
		entry["mat"].set_shader_parameter("progress", prog)

	for uid in telegraph_nodes.keys():
		if not seen.has(uid):
			var old: Dictionary = telegraph_nodes[uid]
			spawn_reveal_ring(old["pos"], old["color"], float(old["radius"]) * 1.15, 0.58)
			spawn_vfx_burst(old["pos"], "frost" if old["color"].b > 0.7 else "hit", 12)
			_impact_pulse = max(_impact_pulse, 0.65)
			old["root"].queue_free()
			telegraph_nodes.erase(uid)


## REA 추출 shaders/creep.ksh + GroundCreep.cpp 거미줄 지면 오버레이 동기화
func _sync_ground_creep() -> void:
	if sim == null:
		return
	var zones: Array = sim.get_ground_creep_zones()
	var seen: Dictionary = {}
	for z in zones:
		var uid: int = int(z["id"])
		seen[uid] = true
		var entry: Dictionary
		if creep_nodes.has(uid):
			entry = creep_nodes[uid]
		else:
			var mi: MeshInstance3D = MeshInstance3D.new()
			var pm: PlaneMesh = PlaneMesh.new()
			pm.size = Vector2(2.0, 2.0)
			var cmat: ShaderMaterial = DSTShaders.make_ground_creep_material()
			mi.mesh = pm
			mi.material_override = cmat
			add_child(mi)
			entry = {"root": mi, "mat": cmat}
			creep_nodes[uid] = entry
		var zp: Vector2 = z["pos"]
		var zr: float = float(z["radius"])
		var mi_n: MeshInstance3D = entry["root"]
		mi_n.position = Vector3(zp.x, 0.04, zp.y)
		mi_n.scale = Vector3(zr, 1.0, zr)
		var alerted: float = 1.0 if (sim.on_ground_creep and sim.player_pos.distance_to(zp) <= zr + 0.5) else 0.0
		entry["mat"].set_shader_parameter("alert_pulse", alerted)

	for uid in creep_nodes.keys():
		if not seen.has(uid):
			creep_nodes[uid]["root"].queue_free()
			creep_nodes.erase(uid)
