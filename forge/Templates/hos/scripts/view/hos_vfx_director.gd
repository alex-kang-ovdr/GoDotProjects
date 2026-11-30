class_name HosVfxDirector
extends Node3D

## M5 Isolated 3D VFX Choreography Director (PAR_-inspired 3-stop GPU MultiMesh particles +
## Splat Telegraph & Additive Energy shaders + Procedural SFX + Deterministic Zero-Bleed reset_all()).

const MAX_PARTICLES := 256
const MAX_ACTIVE_EFFECTS := 40

var sfx: HosSfxSynth = null
var session_id: int = 0
var camera_shake: float = 0.0

var _splat_shader: Shader
var _energy_shader: Shader
var _particle_mm: MultiMeshInstance3D
var _particles: Array[Dictionary] = [] # [{ pos, vel, age, max_life, size, c1, c2, c3 }]
var _effects: Array[Dictionary] = []   # [{ node, mat, age, dur, kind, start_s, end_s }]
var _rng: RandomNumberGenerator = RandomNumberGenerator.new()

# Per-ability 3-stop PAR_-style color palettes & SFX cue bindings
const ABILITY_STYLES := {
	"shield_slam": { "c1": Color(0.35, 0.72, 1.0), "c2": Color(0.85, 0.96, 1.0), "c3": Color(0.10, 0.25, 0.55), "sfx": "cast_slam", "shake": 0.45 },
	"shockwave": { "c1": Color(0.28, 0.65, 1.0), "c2": Color(0.75, 0.92, 1.0), "c3": Color(0.12, 0.20, 0.42), "sfx": "cast_slam", "shake": 0.38 },
	"bull_charge": { "c1": Color(0.30, 0.78, 1.0), "c2": Color(1.0, 0.92, 0.55), "c3": Color(0.12, 0.32, 0.55), "sfx": "cast_dash", "shake": 0.30 },
	"bastion_aura": { "c1": Color(1.0, 0.86, 0.28), "c2": Color(1.0, 0.98, 0.75), "c3": Color(0.55, 0.38, 0.05), "sfx": "cast_heroic", "shake": 0.45 },
	"rend_cleave": { "c1": Color(1.0, 0.42, 0.14), "c2": Color(1.0, 0.85, 0.30), "c3": Color(0.42, 0.08, 0.03), "sfx": "cast_fire", "shake": 0.32 },
	"whirlwind": { "c1": Color(1.0, 0.48, 0.16), "c2": Color(1.0, 0.90, 0.45), "c3": Color(0.38, 0.10, 0.04), "sfx": "cast_fire", "shake": 0.28 },
	"leap_strike": { "c1": Color(0.98, 0.52, 0.18), "c2": Color(1.0, 0.92, 0.52), "c3": Color(0.40, 0.12, 0.04), "sfx": "cast_slam", "shake": 0.42 },
	"colossus_smash": { "c1": Color(1.0, 0.25, 0.12), "c2": Color(1.0, 0.82, 0.25), "c3": Color(0.45, 0.05, 0.02), "sfx": "cast_heroic", "shake": 0.65 },
	"phantom_dash": { "c1": Color(0.70, 0.28, 1.0), "c2": Color(0.95, 0.72, 1.0), "c3": Color(0.22, 0.06, 0.38), "sfx": "cast_dash", "shake": 0.24 },
	"evasion_veil": { "c1": Color(0.58, 0.32, 0.98), "c2": Color(0.85, 0.75, 1.0), "c3": Color(0.18, 0.08, 0.35), "sfx": "cast_shield", "shake": 0.12 },
	"execution_mark": { "c1": Color(0.88, 0.18, 0.95), "c2": Color(1.0, 0.55, 0.88), "c3": Color(0.32, 0.04, 0.28), "sfx": "cast_arcane", "shake": 0.35 },
	"shadow_tempest": { "c1": Color(0.75, 0.18, 1.0), "c2": Color(0.95, 0.75, 1.0), "c3": Color(0.20, 0.04, 0.34), "sfx": "cast_heroic", "shake": 0.60 },
	"fel_bolt": { "c1": Color(0.25, 1.0, 0.36), "c2": Color(0.85, 1.0, 0.25), "c3": Color(0.06, 0.28, 0.10), "sfx": "cast_fire", "shake": 0.18 },
	"arcane_nova": { "c1": Color(0.95, 0.28, 0.38), "c2": Color(1.0, 0.82, 0.35), "c3": Color(0.38, 0.06, 0.12), "sfx": "cast_arcane", "shake": 0.42 },
	"arcane_blink": { "c1": Color(0.35, 0.85, 1.0), "c2": Color(0.92, 0.75, 1.0), "c3": Color(0.12, 0.20, 0.45), "sfx": "cast_dash", "shake": 0.18 },
	"pyroblast": { "c1": Color(1.0, 0.32, 0.10), "c2": Color(1.0, 0.92, 0.32), "c3": Color(0.45, 0.05, 0.02), "sfx": "cast_heroic", "shake": 0.70 },
	"holy_light": { "c1": Color(0.30, 0.96, 0.55), "c2": Color(1.0, 0.98, 0.65), "c3": Color(0.10, 0.36, 0.20), "sfx": "cast_heal", "shake": 0.08 },
	"purify": { "c1": Color(0.45, 1.0, 0.78), "c2": Color(1.0, 1.0, 0.82), "c3": Color(0.12, 0.40, 0.32), "sfx": "cast_heal", "shake": 0.10 },
	"radiant_flare": { "c1": Color(1.0, 0.90, 0.32), "c2": Color(1.0, 1.0, 0.88), "c3": Color(0.48, 0.34, 0.05), "sfx": "cast_arcane", "shake": 0.32 },
	"sanctuary": { "c1": Color(0.32, 1.0, 0.65), "c2": Color(1.0, 0.96, 0.60), "c3": Color(0.08, 0.38, 0.22), "sfx": "cast_heroic", "shake": 0.40 },
	"force_barrier": { "c1": Color(0.12, 0.85, 0.98), "c2": Color(0.80, 0.98, 1.0), "c3": Color(0.05, 0.28, 0.40), "sfx": "cast_shield", "shake": 0.10 },
	"chrono_field": { "c1": Color(0.18, 0.75, 1.0), "c2": Color(0.75, 0.92, 1.0), "c3": Color(0.06, 0.22, 0.45), "sfx": "cast_arcane", "shake": 0.25 },
	"prism_beam": { "c1": Color(0.22, 0.92, 1.0), "c2": Color(0.92, 1.0, 1.0), "c3": Color(0.06, 0.30, 0.45), "sfx": "cast_arcane", "shake": 0.18 },
	"nexus_overdrive": { "c1": Color(0.20, 0.90, 1.0), "c2": Color(1.0, 0.95, 0.60), "c3": Color(0.06, 0.25, 0.48), "sfx": "cast_heroic", "shake": 0.48 },
}

const PING_COLORS := {
	"Danger": Color(1.0, 0.25, 0.22),
	"Retreat": Color(1.0, 0.82, 0.20),
	"Assist": Color(0.28, 0.72, 1.0),
	"OnMyWay": Color(0.22, 0.96, 0.72),
	"Alert": Color(1.0, 0.90, 0.32),
}


func setup(p_sfx: HosSfxSynth = null) -> void:
	sfx = p_sfx
	_rng.seed = 20261130
	_splat_shader = load("res://shaders/hos_splat_telegraph.gdshader") as Shader
	_energy_shader = load("res://shaders/hos_vfx_additive_energy.gdshader") as Shader
	_build_particle_multimesh()


func _build_particle_multimesh() -> void:
	if _particle_mm != null and is_instance_valid(_particle_mm):
		return
	_particle_mm = MultiMeshInstance3D.new()
	_particle_mm.name = "VfxParticlesMultiMesh"
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.instance_count = MAX_PARTICLES
	mm.visible_instance_count = 0
	var sm := SphereMesh.new()
	sm.radius = 0.22
	sm.height = 0.44
	sm.radial_segments = 8
	sm.rings = 4
	mm.mesh = sm
	_particle_mm.multimesh = mm

	var pmat := StandardMaterial3D.new()
	pmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	pmat.vertex_color_use_as_albedo = true
	pmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	pmat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	pmat.no_depth_test = false
	_particle_mm.material_override = pmat
	add_child(_particle_mm)


func _make_splat_mat(border_col: Color, fill_col: Color, progress: float = 0.0) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _splat_shader
	m.set_shader_parameter("border_color", border_col)
	m.set_shader_parameter("fill_color", Color(fill_col.r, fill_col.g, fill_col.b, 0.38))
	m.set_shader_parameter("progress", progress)
	m.set_shader_parameter("life_fade", 1.0)
	return m


func _make_energy_mat(c1: Color, c2: Color, speed: float = 2.8, intensity: float = 1.65) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _energy_shader
	m.set_shader_parameter("primary_color", c1)
	m.set_shader_parameter("secondary_color", c2)
	m.set_shader_parameter("scroll_speed", speed)
	m.set_shader_parameter("intensity", intensity)
	m.set_shader_parameter("life_fade", 1.0)
	return m


func _register_effect(node: Node3D, mat: ShaderMaterial, dur: float, kind: String, start_s: Vector3, end_s: Vector3) -> void:
	while _effects.size() >= MAX_ACTIVE_EFFECTS:
		var old: Dictionary = _effects.pop_front()
		if is_instance_valid(old["node"]):
			(old["node"] as Node).queue_free()
	add_child(node)
	_effects.append({
		"node": node,
		"mat": mat,
		"age": 0.0,
		"dur": maxf(0.08, dur),
		"kind": kind,
		"start_s": start_s,
		"end_s": end_s,
	})


func _spawn_splat_plane(pos_xz: Vector2, radius: float, border_col: Color, fill_col: Color, dur: float) -> void:
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(radius * 2.0, radius * 2.0)
	mi.mesh = pm
	var mat := _make_splat_mat(border_col, fill_col, 0.0)
	mi.material_override = mat
	mi.position = Vector3(pos_xz.x, 0.09, pos_xz.y)
	_register_effect(mi, mat, dur, "splat", Vector3.ONE, Vector3.ONE)


func _spawn_energy_dome(pos_xz: Vector2, start_r: float, end_r: float, c1: Color, c2: Color, dur: float, height_scale: float = 0.85) -> void:
	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 1.0
	sm.height = 2.0
	sm.radial_segments = 16
	sm.rings = 8
	mi.mesh = sm
	var mat := _make_energy_mat(c1, c2, 3.4, 1.75)
	mi.material_override = mat
	mi.position = Vector3(pos_xz.x, 0.35, pos_xz.y)
	mi.scale = Vector3(start_r, start_r * height_scale, start_r)
	_register_effect(mi, mat, dur, "dome", Vector3(start_r, start_r * height_scale, start_r), Vector3(end_r, end_r * height_scale, end_r))


func _spawn_dash_trail(origin_xz: Vector2, target_xz: Vector2, c1: Color, c2: Color, dur: float) -> void:
	var diff := target_xz - origin_xz
	var length := maxf(0.6, diff.length())
	var mid := (origin_xz + target_xz) * 0.5
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.65, 0.14, length)
	mi.mesh = bm
	var mat := _make_energy_mat(c1, c2, 5.2, 1.85)
	mi.material_override = mat
	mi.position = Vector3(mid.x, 0.65, mid.y)
	mi.rotation.y = atan2(diff.x, diff.y)
	_register_effect(mi, mat, dur, "trail", Vector3(1.0, 1.0, 1.0), Vector3(0.25, 0.25, 1.0))


func _spawn_pillar(pos_xz: Vector2, rad: float, height: float, c1: Color, c2: Color, dur: float) -> void:
	var mi := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = rad * 0.65
	cm.bottom_radius = rad
	cm.height = height
	cm.radial_segments = 16
	mi.mesh = cm
	var mat := _make_energy_mat(c1, c2, 4.5, 2.0)
	mi.material_override = mat
	mi.position = Vector3(pos_xz.x, height * 0.5, pos_xz.y)
	_register_effect(mi, mat, dur, "pillar", Vector3(0.4, 0.3, 0.4), Vector3(1.15, 1.05, 1.15))


func _spawn_particles(center: Vector3, count: int, c1: Color, c2: Color, c3: Color, speed_min: float, speed_max: float, life_min: float, life_max: float, size_base: float = 1.0, upward: float = 2.6) -> void:
	for _i in range(count):
		if _particles.size() >= MAX_PARTICLES:
			_particles.pop_front()
		var ang := _rng.randf_range(0.0, TAU)
		var spd := _rng.randf_range(speed_min, speed_max)
		_particles.append({
			"pos": center + Vector3(_rng.randf_range(-0.35, 0.35), _rng.randf_range(0.0, 0.4), _rng.randf_range(-0.35, 0.35)),
			"vel": Vector3(cos(ang) * spd, _rng.randf_range(upward * 0.4, upward * 1.4), sin(ang) * spd),
			"age": 0.0,
			"max_life": _rng.randf_range(life_min, life_max),
			"size": size_base * _rng.randf_range(0.6, 1.35),
			"c1": c1,
			"c2": c2,
			"c3": c3,
		})


func spawn_ability_vfx(payload: Dictionary, play_audio: bool = true) -> void:
	var ab_id := str(payload.get("ability_id", ""))
	var ab_type := str(payload.get("type", "area_point"))
	var origin: Vector2 = payload.get("origin", Vector2.ZERO)
	var target: Vector2 = payload.get("target", origin)
	var rad := maxf(1.2, float(payload.get("radius", 2.2)))
	var is_heroic := bool(payload.get("heroic", false))
	var team := int(payload.get("team", 0))

	var fallback_c1 := Color(0.28, 0.78, 1.0) if team == 0 else Color(1.0, 0.32, 0.28)
	var style: Dictionary = ABILITY_STYLES.get(ab_id, {
		"c1": fallback_c1,
		"c2": Color(0.95, 0.98, 1.0),
		"c3": fallback_c1 * 0.35,
		"sfx": "cast_heroic" if is_heroic else "cast_arcane",
		"shake": 0.45 if is_heroic else 0.22,
	})
	var c1: Color = style["c1"]
	var c2: Color = style["c2"]
	var c3: Color = style["c3"]

	if play_audio and sfx != null:
		var vol := -5.0 if bool(payload.get("is_player", false)) else -13.0
		sfx.play_cue(str(style["sfx"]), vol, _rng.randf_range(0.95, 1.07))

	if bool(payload.get("is_player", false)):
		camera_shake = maxf(camera_shake, float(style["shake"]))

	match ab_type:
		"projectile":
			_spawn_energy_dome(origin, 0.35, 1.35, c1, c2, 0.36, 0.8)
			_spawn_dash_trail(origin, origin.lerp(target, 0.45), c1, c2, 0.28)
			_spawn_particles(Vector3(origin.x, 0.9, origin.y), 14, c1, c2, c3, 2.5, 6.0, 0.35, 0.65, 0.85, 1.8)
		"dash":
			_spawn_energy_dome(origin, 0.3, 1.4, c1, c2, 0.35, 0.9)
			_spawn_dash_trail(origin, target, c1, c2, 0.48)
			_spawn_splat_plane(target, maxf(1.6, rad), c1, c2, 0.65)
			_spawn_particles(Vector3(target.x, 0.5, target.y), 22, c1, c2, c3, 3.0, 7.5, 0.4, 0.85, 1.0, 3.5)
		"area_point":
			_spawn_splat_plane(target, rad, c1, c2, 0.85)
			if is_heroic:
				_spawn_pillar(target, rad * 0.65, 6.5, c1, c2, 0.95)
				_spawn_energy_dome(target, 0.6, rad * 1.15, c1, c2, 0.85, 0.65)
				_spawn_particles(Vector3(target.x, 0.6, target.y), 34, c1, c2, c3, 3.5, 9.5, 0.5, 1.15, 1.35, 5.2)
			else:
				_spawn_energy_dome(target, 0.4, rad * 0.95, c1, c2, 0.62, 0.72)
				_spawn_particles(Vector3(target.x, 0.4, target.y), 20, c1, c2, c3, 2.5, 6.8, 0.4, 0.85, 1.0, 3.4)
		"self_aoe":
			_spawn_splat_plane(origin, rad, c1, c2, 0.78)
			_spawn_energy_dome(origin, 0.5, rad * 1.05, c1, c2, 0.68, 0.45)
			_spawn_particles(Vector3(origin.x, 0.5, origin.y), 26 if is_heroic else 18, c1, c2, c3, 3.5, 8.5, 0.45, 0.95, 1.15, 2.8)
		"self_buff", "ally_shield", "ally_aoe_shield":
			var p_pos := origin if ab_type != "ally_shield" else target
			_spawn_splat_plane(p_pos, maxf(1.8, rad * 0.75), c1, c2, 0.85)
			_spawn_energy_dome(p_pos, 0.9, maxf(1.6, rad * 0.45), c1, c2, 0.85, 1.15)
			_spawn_particles(Vector3(p_pos.x, 0.4, p_pos.y), 18, c1, c2, c3, 1.0, 3.2, 0.5, 1.0, 0.9, 4.0)
		"ally_heal", "ally_aoe_heal":
			var h_pos := origin if ab_type == "ally_aoe_heal" else target
			_spawn_splat_plane(h_pos, maxf(2.2, rad), c1, c2, 0.95)
			_spawn_pillar(h_pos, maxf(1.1, rad * 0.35), 4.2, c1, c2, 0.85)
			_spawn_particles(Vector3(h_pos.x, 0.3, h_pos.y), 22, c1, c2, c3, 1.2, 3.8, 0.55, 1.15, 0.95, 4.6)
		_:
			_spawn_splat_plane(target, rad, c1, c2, 0.65)
			_spawn_particles(Vector3(target.x, 0.4, target.y), 16, c1, c2, c3, 2.0, 5.5, 0.35, 0.75, 0.9, 2.5)


func spawn_ping_vfx(pos_xz: Vector2, kind: String, play_audio: bool = true) -> void:
	var col: Color = PING_COLORS.get(kind, Color(1.0, 0.90, 0.30))
	_spawn_splat_plane(pos_xz, 3.0, col, col, 1.35)
	_spawn_pillar(pos_xz, 0.45, 5.0, col, Color(1.0, 1.0, 0.92), 0.75)
	if play_audio and sfx != null:
		sfx.play_cue("ping_danger" if kind == "Danger" else "ping_alert", -6.0)


func spawn_hit_spark(pos_xz: Vector2, kind: String) -> void:
	var c1 := Color(1.0, 0.72, 0.25) if kind == "basic" else Color(0.55, 0.88, 1.0)
	_spawn_particles(Vector3(pos_xz.x, 1.1, pos_xz.y), 8, c1, Color(1.0, 0.98, 0.85), Color(0.35, 0.12, 0.08), 2.0, 5.0, 0.22, 0.45, 0.65, 2.0)


func spawn_kill_burst(pos_xz: Vector2, team: int, play_audio: bool = true) -> void:
	var c1 := Color(0.25, 0.75, 1.0) if team == 0 else Color(1.0, 0.28, 0.25)
	_spawn_splat_plane(pos_xz, 3.6, c1, Color(1.0, 0.92, 0.45), 1.1)
	_spawn_energy_dome(pos_xz, 0.5, 3.4, c1, Color(1.0, 0.95, 0.65), 0.85, 0.85)
	_spawn_particles(Vector3(pos_xz.x, 0.9, pos_xz.y), 38, c1, Color(1.0, 0.95, 0.55), Color(0.2, 0.05, 0.08), 4.0, 10.5, 0.55, 1.25, 1.35, 5.5)
	camera_shake = maxf(camera_shake, 0.55)
	if play_audio and sfx != null:
		sfx.play_cue("hero_kill", -5.0)


func spawn_fountain_vfx(pos_xz: Vector2, play_audio: bool = true) -> void:
	_spawn_splat_plane(pos_xz, 2.8, Color(0.25, 0.98, 0.72), Color(0.65, 1.0, 0.88), 1.1)
	_spawn_particles(Vector3(pos_xz.x, 0.4, pos_xz.y), 20, Color(0.25, 1.0, 0.72), Color(0.85, 1.0, 0.95), Color(0.05, 0.35, 0.25), 1.0, 3.0, 0.5, 1.0, 0.9, 4.2)
	if play_audio and sfx != null:
		sfx.play_cue("fountain", -6.0)


func step_vfx(delta: float) -> Vector3:
	# 1. Step shader-driven 3D VFX nodes
	var kept_eff: Array[Dictionary] = []
	for e in _effects:
		e["age"] = float(e["age"]) + delta
		var n: Node3D = e["node"]
		var dur := float(e["dur"])
		if float(e["age"]) >= dur or not is_instance_valid(n):
			if is_instance_valid(n):
				n.queue_free()
			continue
		var u := clampf(float(e["age"]) / dur, 0.0, 1.0)
		var mat: ShaderMaterial = e["mat"]
		var kind := str(e["kind"])
		var fade := 1.0 - pow(u, 1.8)
		if kind == "splat":
			mat.set_shader_parameter("progress", clampf(u * 1.45, 0.0, 1.0))
			mat.set_shader_parameter("life_fade", fade)
		else:
			n.scale = (e["start_s"] as Vector3).lerp(e["end_s"] as Vector3, 1.0 - pow(1.0 - u, 2.2))
			mat.set_shader_parameter("life_fade", fade)
		kept_eff.append(e)
	_effects = kept_eff

	# 2. Step PAR_-style 3-stop MultiMesh particles
	var kept_p: Array[Dictionary] = []
	var mm := _particle_mm.multimesh if _particle_mm != null else null
	var idx := 0
	for p in _particles:
		p["age"] = float(p["age"]) + delta
		if float(p["age"]) >= float(p["max_life"]):
			continue
		var vel: Vector3 = p["vel"]
		vel.y -= 6.5 * delta
		vel *= pow(0.32, delta)
		var pos: Vector3 = p["pos"] + vel * delta
		pos.y = maxf(0.08, pos.y)
		p["pos"] = pos
		p["vel"] = vel
		var u := clampf(float(p["age"]) / maxf(float(p["max_life"]), 0.01), 0.0, 1.0)
		var col: Color = (p["c1"] as Color).lerp(p["c2"] as Color, u * 2.0) if u < 0.5 else (p["c2"] as Color).lerp(p["c3"] as Color, (u - 0.5) * 2.0)
		col.a = clampf(1.0 - u, 0.0, 1.0)
		var sc := float(p["size"]) * (1.15 - u * 0.75)
		if mm != null and idx < MAX_PARTICLES:
			mm.set_instance_transform(idx, Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * sc), pos))
			mm.set_instance_color(idx, col)
			idx += 1
		kept_p.append(p)
	_particles = kept_p
	if mm != null:
		mm.visible_instance_count = idx

	# 3. Decay camera shake cleanly
	var shake_vec := Vector3.ZERO
	if camera_shake > 0.01:
		shake_vec = Vector3(_rng.randf_range(-1.0, 1.0), _rng.randf_range(-0.5, 0.5), _rng.randf_range(-1.0, 1.0)) * camera_shake
		camera_shake = maxf(0.0, camera_shake - delta * 2.6)
	else:
		camera_shake = 0.0
	return shake_vec


## Deterministic Zero-Bleed Reset: frees ALL active VFX nodes, clears ALL particles,
## stops ALL procedural audio voices, and zeroes camera shake immediately.
func reset_all(reason: String = "switch") -> Dictionary:
	var prev_eff := _effects.size()
	var prev_par := _particles.size()
	session_id += 1
	for e in _effects:
		if is_instance_valid(e["node"]):
			(e["node"] as Node).free()
	_effects.clear()
	_particles.clear()
	if _particle_mm != null and _particle_mm.multimesh != null:
		_particle_mm.multimesh.visible_instance_count = 0
	camera_shake = 0.0
	var stopped_voices := sfx.stop_all() if sfx != null else 0
	return {
		"session_id": session_id,
		"reason": reason,
		"cleared": { "effects": prev_eff, "particles": prev_par, "voices": stopped_voices },
		"post": get_diagnostics(),
	}


func get_diagnostics() -> Dictionary:
	return {
		"session_id": session_id,
		"active_effects": _effects.size(),
		"active_particles": _particles.size(),
		"visible_mm_particles": _particle_mm.multimesh.visible_instance_count if (_particle_mm != null and _particle_mm.multimesh != null) else 0,
		"camera_shake": camera_shake,
		"active_voices": sfx.get_active_voice_count() if sfx != null else 0,
	}
