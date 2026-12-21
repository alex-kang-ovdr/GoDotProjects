extends Node3D

# Pooled 3D VFX (slash arcs, KatanaEcho ghost afterimages, hit sparks,
# elemental Frost/Burn/Shock bursts, guard break shards, KO blast pillar)
# plus procedural PCM SFX generator (zero external audio dependencies).

var _effects: Array[Dictionary] = []
var _audio_players: Array[AudioStreamPlayer] = []
var _sfx_cache: Dictionary = {}

func _ready() -> void:
	for i in 8:
		var ap := AudioStreamPlayer.new()
		ap.volume_db = -10.0
		add_child(ap)
		_audio_players.append(ap)
	_build_sfx_cache()

func _process(dt: float) -> void:
	for i in range(_effects.size() - 1, -1, -1):
		var e: Dictionary = _effects[i]
		e.age = float(e.age) + dt
		var node: Node3D = e.node
		if float(e.age) >= float(e.life):
			node.queue_free()
			_effects.remove_at(i)
			continue
		var u := clampf(float(e.age) / maxf(0.001, float(e.life)), 0.0, 1.0)
		var kind := str(e.kind)
		if kind == "ring":
			var s := lerpf(0.4, float(e.end_scale), u)
			node.scale = Vector3(s, s, s)
			_fade_mat(e.mat, 1.0 - u)
		elif kind == "spark":
			node.position += (e.vel as Vector3) * dt
			node.scale = Vector3.ONE * (1.0 - u)
			_fade_mat(e.mat, 1.0 - u)
		elif kind == "ghost":
			_fade_mat(e.mat, (1.0 - u) * 0.55)
		elif kind == "bolt":
			_fade_mat(e.mat, 1.0 - u)
		elif kind == "pillar":
			node.scale = Vector3(lerpf(1.4, 0.2, u), lerpf(0.6, 1.8, u), lerpf(1.4, 0.2, u))
			_fade_mat(e.mat, 1.0 - u)

func handle_event(ev: Dictionary, fighters: Array[Dictionary]) -> void:
	var t := str(ev.get("type", ""))
	var p2: Vector2 = ev.get("pos", Vector2.ZERO)
	var p3 := Vector3(p2.x, p2.y, 0.0)
	match t:
		"slash":
			var col := Color("fbbf24") if bool(ev.get("ult", false)) else (Color("fb923c") if bool(ev.get("heavy", false)) else Color("38bdf8"))
			_spawn_slash(p3, int(ev.get("facing", 1)), col, bool(ev.get("heavy", false)) or bool(ev.get("ult", false)))
			_play_sfx("slash_heavy" if bool(ev.get("heavy", false)) else "slash")
		"hit":
			var col := Color("fbbf24") if bool(ev.get("ult", false)) else (Color("ff6b35") if bool(ev.get("heavy", false)) else Color("ffffff"))
			_spawn_sparks(p3, col, 14 if bool(ev.get("heavy", false)) else 8, 6.5 if bool(ev.get("heavy", false)) else 4.2)
			_spawn_ring(p3, col, 2.2 if bool(ev.get("heavy", false)) else 1.2, 0.22)
			_play_sfx("hit_heavy" if bool(ev.get("heavy", false)) else "hit")
		"guard_hit":
			_spawn_ring(p3, Color("68edb9"), 1.6, 0.18)
			_spawn_sparks(p3, Color("68edb9"), 6, 3.2)
			_play_sfx("guard")
		"guard_break":
			_spawn_ring(p3, Color("ef4444"), 3.2, 0.34)
			_spawn_sparks(p3, Color("fca5a5"), 18, 7.5)
			_play_sfx("guard_break")
		"just_parry":
			_spawn_ring(p3, Color("fde047"), 3.6, 0.30)
			_spawn_sparks(p3, Color("fef08a"), 16, 6.8)
			_play_sfx("parry")
		"ultimate_start":
			_spawn_ring(p3 + Vector3(0.0, 1.0, 0.0), Color("fbbf24"), 4.6, 0.45)
			_spawn_sparks(p3 + Vector3(0.0, 1.0, 0.0), Color("38bdf8"), 20, 8.0)
			_play_sfx("ult")
		"elem_proc":
			var el := str(ev.get("element", "frost"))
			var ec := Color("38bdf8") if el == "frost" else (Color("fb923c") if el == "burn" else Color("c7d2fe"))
			_spawn_ring(p3, ec, 2.4, 0.32)
			_spawn_sparks(p3, ec, 12, 4.8)
			if el == "shock":
				for arc in ev.get("arcs", []):
					var a2: Vector2 = arc[0]
					var b2: Vector2 = arc[1]
					_spawn_bolt(Vector3(a2.x, a2.y, 0.0), Vector3(b2.x, b2.y, 0.0), Color("dbeafe"))
			_play_sfx("elem")
		"ko":
			_spawn_pillar(p3, Color("f97316"))
			_spawn_sparks(p3, Color("fde047"), 24, 9.0)
			_play_sfx("ko")
		"dodge", "katana_echo":
			var fid := int(ev.get("fighter", -1))
			if fid >= 0 and fid < fighters.size():
				var f: Dictionary = fighters[fid]
				_spawn_ghost(Vector3(f.pos.x, f.pos.y, 0.0), int(f.facing), f.color as Color)

func _spawn_slash(pos: Vector3, facing: int, col: Color, big: bool) -> void:
	var m := MeshInstance3D.new()
	var tm := TorusMesh.new()
	tm.inner_radius = 0.65 if big else 0.45
	tm.outer_radius = 1.15 if big else 0.78
	tm.rings = 16
	tm.ring_segments = 6
	m.mesh = tm
	var mat := _alpha_mat(col, 0.85)
	m.material_override = mat
	m.position = pos + Vector3(0.0, 0.0, 0.25)
	m.rotation_degrees = Vector3(80.0, 0.0, -25.0 * facing)
	add_child(m)
	_effects.append({"node": m, "mat": mat, "kind": "ring", "age": 0.0, "life": 0.18, "end_scale": 1.65 if big else 1.25})

func _spawn_ring(pos: Vector3, col: Color, end_scale: float, life: float) -> void:
	var m := MeshInstance3D.new()
	var tm := TorusMesh.new()
	tm.inner_radius = 0.36
	tm.outer_radius = 0.48
	m.mesh = tm
	var mat := _alpha_mat(col, 0.90)
	m.material_override = mat
	m.position = pos + Vector3(0.0, 0.0, 0.3)
	m.rotation_degrees = Vector3(90.0, 0.0, 0.0)
	add_child(m)
	_effects.append({"node": m, "mat": mat, "kind": "ring", "age": 0.0, "life": life, "end_scale": end_scale})

func _spawn_sparks(pos: Vector3, col: Color, count: int, speed: float) -> void:
	for i in count:
		var ang := (TAU * float(i)) / float(maxi(1, count)) + randf_range(-0.2, 0.2)
		var m := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.07, 0.22, 0.07)
		m.mesh = bm
		var mat := _alpha_mat(col, 1.0)
		m.material_override = mat
		m.position = pos + Vector3(0.0, 0.0, 0.25)
		m.rotation.z = ang
		add_child(m)
		var vel := Vector3(cos(ang), sin(ang), randf_range(-0.35, 0.35)) * randf_range(speed * 0.5, speed)
		_effects.append({"node": m, "mat": mat, "kind": "spark", "age": 0.0, "life": randf_range(0.18, 0.32), "vel": vel})

func _spawn_ghost(pos: Vector3, facing: int, col: Color) -> void:
	var m := MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.radius = 0.22
	cm.height = 1.55
	m.mesh = cm
	var mat := _alpha_mat(col.lightened(0.3), 0.50)
	m.material_override = mat
	m.position = pos + Vector3(-float(facing) * 0.32, 0.85, -0.05)
	add_child(m)
	_effects.append({"node": m, "mat": mat, "kind": "ghost", "age": 0.0, "life": 0.24})

func _spawn_bolt(a: Vector3, b: Vector3, col: Color) -> void:
	var diff := b - a
	var length := diff.length()
	if length < 0.05:
		return
	var m := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.10, length, 0.10)
	m.mesh = bm
	var mat := _alpha_mat(col, 1.0)
	m.material_override = mat
	m.position = (a + b) * 0.5 + Vector3(0.0, 0.0, 0.25)
	m.look_at_from_position(m.position, b + Vector3(0.0, 0.0, 0.25), Vector3.FORWARD)
	m.rotate_object_local(Vector3.RIGHT, PI * 0.5)
	add_child(m)
	_effects.append({"node": m, "mat": mat, "kind": "bolt", "age": 0.0, "life": 0.20})

func _spawn_pillar(pos: Vector3, col: Color) -> void:
	var m := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 1.0
	cm.bottom_radius = 1.6
	cm.height = 14.0
	m.mesh = cm
	var mat := _alpha_mat(col, 0.80)
	m.material_override = mat
	m.position = Vector3(clampf(pos.x, -20.0, 20.0), 1.0, 0.0)
	add_child(m)
	_effects.append({"node": m, "mat": mat, "kind": "pillar", "age": 0.0, "life": 0.42})

static func _alpha_mat(col: Color, alpha: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(col.r, col.g, col.b, alpha)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.emission_enabled = true
	m.emission = col
	m.emission_energy_multiplier = 2.0
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	return m

static func _fade_mat(mat: StandardMaterial3D, alpha: float) -> void:
	var c := mat.albedo_color
	mat.albedo_color = Color(c.r, c.g, c.b, clampf(alpha, 0.0, 1.0))

func _build_sfx_cache() -> void:
	_sfx_cache["slash"] = _synth_tone(420.0, 120.0, 0.11, 0.35, true)
	_sfx_cache["slash_heavy"] = _synth_tone(280.0, 80.0, 0.18, 0.48, true)
	_sfx_cache["hit"] = _synth_tone(180.0, 65.0, 0.10, 0.55, false)
	_sfx_cache["hit_heavy"] = _synth_tone(140.0, 42.0, 0.22, 0.72, true)
	_sfx_cache["guard"] = _synth_tone(920.0, 520.0, 0.09, 0.40, false)
	_sfx_cache["guard_break"] = _synth_tone(260.0, 55.0, 0.32, 0.70, true)
	_sfx_cache["parry"] = _synth_tone(1320.0, 1760.0, 0.18, 0.45, false)
	_sfx_cache["ult"] = _synth_tone(320.0, 880.0, 0.40, 0.55, true)
	_sfx_cache["elem"] = _synth_tone(640.0, 1180.0, 0.15, 0.38, false)
	_sfx_cache["ko"] = _synth_tone(160.0, 34.0, 0.55, 0.75, true)

func _play_sfx(key: String) -> void:
	if not _sfx_cache.has(key) or DisplayServer.get_name() == "headless":
		return
	for ap in _audio_players:
		if not ap.playing:
			ap.stream = _sfx_cache[key]
			ap.play()
			return

static func _synth_tone(f0: float, f1: float, dur: float, amp: float, noisy: bool) -> AudioStreamWAV:
	var rate := 22050
	var count := int(rate * dur)
	var data := PackedByteArray()
	data.resize(count * 2)
	var phase := 0.0
	for i in count:
		var u := float(i) / float(maxi(1, count))
		var freq := lerpf(f0, f1, u)
		phase += TAU * freq / float(rate)
		var env := (1.0 - u) * (1.0 - u)
		var s := sin(phase)
		if noisy:
			s = s * 0.65 + (sin(float(i) * 1.731) * cos(float(i) * 0.619)) * 0.35
		var sample := int(clampf(s * amp * env, -1.0, 1.0) * 32767.0)
		data[i * 2] = sample & 0xFF
		data[i * 2 + 1] = (sample >> 8) & 0xFF
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = rate
	wav.data = data
	return wav
