extends Node3D

# Multi-layer GPUParticles3D director driven by parsed SoulWorker Vision FX XML presets.

const Loader = preload("res://core/vision_asset_loader.gd")

var presets: Array = []
var timelines: Array = []
var active_timeline_anim: Dictionary = {}
var current_preset_idx := 0
var emitters: Array[GPUParticles3D] = []
var base_configs: Array[Dictionary] = []
var tex_cache := {}
var last_cue_text := ""

# Live tuning knobs
var rate_scale := 1.0
var size_scale := 1.0
var speed_scale := 1.0
var gravity_scale := 1.0
var time_scale := 1.0
var blend_override := "auto" # auto, additive, alpha
var color_tint := Color.WHITE
var playing := true

func load_presets(json_path := "res://assets/data/sw_fx_presets.json") -> int:
	var data: Variant = Loader.load_json(json_path)
	if data is Dictionary and data.get("presets") is Array:
		presets = data["presets"]
	else:
		presets = []
	return presets.size()

func load_timelines(json_path := "res://assets/data/sw_fx_timelines.json") -> int:
	var data: Variant = Loader.load_json(json_path)
	if data is Dictionary and data.get("timelines") is Array:
		timelines = data["timelines"]
	else:
		timelines = []
	return timelines.size()

func get_animations_for_character(char_id: String) -> Array:
	var prefix := char_id.to_upper()
	var out: Array = []
	for tl in timelines:
		var cls := str(tl.get("className", "")).to_upper()
		if cls == prefix or cls.begins_with(prefix + "_"):
			for anim in tl.get("animations", []):
				out.append({
					"className": str(tl.get("className", "")),
					"animationName": str(anim.get("animationName", "")),
					"eventCount": int(anim.get("eventCount", 0)),
					"events": anim.get("events", []),
				})
	return out

func set_active_timeline(entry: Dictionary) -> void:
	active_timeline_anim = entry
	last_cue_text = ""

func trigger_timeline_cues(prev_t: float, cur_t: float, bone_resolver: Callable) -> Array[String]:
	var fired: Array[String] = []
	var events: Array = active_timeline_anim.get("events", [])
	if events.is_empty():
		return fired
	var looped := cur_t < prev_t
	for ev in events:
		var st := float(ev.get("startTime", 0.0))
		var hit := (st >= prev_t and st <= cur_t) or (looped and (st >= prev_t or st <= cur_t))
		if hit:
			var bname := str(ev.get("attachBone", ""))
			var ofs_arr: Array = ev.get("offsetGodotM", [0, 0, 0])
			var ofs := Vector3(float(ofs_arr[0]), float(ofs_arr[1]), float(ofs_arr[2])) if ofs_arr.size() >= 3 else Vector3.ZERO
			var pos: Vector3 = bone_resolver.call(bname, ofs) if bone_resolver.is_valid() else ofs
			set_emitter_world_pos(pos)
			burst()
			var label := "%s @ %s (%.2fs)" % [str(ev.get("eventName", "FX")), bname if not bname.is_empty() else "Root", st]
			fired.append(label)
			last_cue_text = label
	return fired

func set_emitter_world_pos(world_pos: Vector3) -> void:
	for gpu in emitters:
		if is_instance_valid(gpu):
			if gpu.is_inside_tree():
				gpu.global_position = world_pos
			else:
				gpu.position = world_pos

func _get_tex(res_path: String) -> Texture2D:
	if res_path.is_empty():
		return null
	if tex_cache.has(res_path):
		return tex_cache[res_path]
	var tex := Loader.load_image_texture(res_path)
	tex_cache[res_path] = tex
	return tex

func clear_emitters() -> void:
	for em in emitters:
		if is_instance_valid(em):
			em.queue_free()
	emitters.clear()
	base_configs.clear()

func apply_preset(index: int) -> Dictionary:
	clear_emitters()
	if presets.is_empty():
		return {}
	current_preset_idx = clampi(index, 0, presets.size() - 1)
	var preset: Dictionary = presets[current_preset_idx]
	var layers: Array = preset.get("layers", [])
	for layer in layers:
		var gpu := GPUParticles3D.new()
		gpu.name = str(layer.get("name", "Layer"))
		var count := clampi(int(round(float(layer.get("particleCount", 18)) * 0.28 * rate_scale)), 4, 36)
		gpu.amount = count
		gpu.lifetime = clampf(float(layer.get("lifetime", 1.1)), 0.15, 3.2)
		gpu.speed_scale = time_scale
		gpu.emitting = playing
		gpu.local_coords = bool(layer.get("localSpace", false))

		var pm := ParticleProcessMaterial.new()
		pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
		pm.emission_sphere_radius = clampf(float(layer.get("emitterRadiusM", 0.35)), 0.05, 2.5)
		pm.direction = Vector3(0, 1, 0)
		pm.spread = 65.0
		var spd := float(layer.get("speedMps", 1.2))
		pm.initial_velocity_min = maxf(0.2, spd * 0.65 * speed_scale)
		pm.initial_velocity_max = maxf(0.4, spd * 1.35 * speed_scale)
		var grav_arr: Array = layer.get("gravityGodot", [0, -0.5, 0])
		if grav_arr.size() >= 3:
			pm.gravity = Vector3(float(grav_arr[0]), float(grav_arr[1]), float(grav_arr[2])) * gravity_scale
		pm.scale_min = clampf(float(layer.get("sizeStartM", 0.25)) * 0.7 * size_scale, 0.04, 4.0)
		pm.scale_max = clampf(float(layer.get("sizeStartM", 0.25)) * float(layer.get("sizeGrowth", 1.5)) * size_scale, 0.06, 5.0)
		pm.angular_velocity_min = -90.0
		pm.angular_velocity_max = 90.0

		# Color curve -> GradientTexture1D
		var grad := Gradient.new()
		var mc: Array = layer.get("modColor", [1, 1, 1, 1])
		var base_c := Color(float(mc[0]), float(mc[1]), float(mc[2]), 1.0) * color_tint
		if base_c.get_luminance() < 0.22:
			base_c = base_c.lerp(Color(0.95, 0.62, 0.25), 0.55)
		grad.set_color(0, Color(base_c.r, base_c.g, base_c.b, 0.95))
		grad.set_color(1, Color(base_c.r, base_c.g, base_c.b, 0.0))
		var gtex := GradientTexture1D.new()
		gtex.gradient = grad
		pm.color_ramp = gtex

		# Scale curve -> CurveTexture
		var curve := Curve.new()
		curve.add_point(Vector2(0.0, 0.35))
		curve.add_point(Vector2(0.35, 1.0))
		curve.add_point(Vector2(1.0, 0.15))
		var ctex := CurveTexture.new()
		ctex.curve = curve
		pm.scale_curve = ctex

		gpu.process_material = pm

		var quad := QuadMesh.new()
		quad.size = Vector2(0.36, 0.36)
		var mat := StandardMaterial3D.new()
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.vertex_color_use_as_albedo = true
		mat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		var tex_path_str := str(layer.get("godotTexture", ""))
		var resolved_blend: String = str(layer.get("blendMode", "alpha")) if blend_override == "auto" else blend_override
		if blend_override == "auto" and ("BlastWave" in tex_path_str or "Smoke" in tex_path_str or "Fog" in tex_path_str):
			resolved_blend = "additive"
		if resolved_blend == "additive":
			mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
		else:
			mat.blend_mode = BaseMaterial3D.BLEND_MODE_MIX
		mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
		var tex := _get_tex(tex_path_str)
		if tex != null:
			mat.albedo_texture = tex
		var subdiv: Array = layer.get("animSubdiv", [1, 1])
		if subdiv.size() >= 2 and (int(subdiv[0]) > 1 or int(subdiv[1]) > 1):
			mat.particles_anim_h_frames = clampi(int(subdiv[0]), 1, 16)
			mat.particles_anim_v_frames = clampi(int(subdiv[1]), 1, 16)
			mat.particles_anim_loop = false
			pm.anim_speed_min = 1.0
			pm.anim_speed_max = 1.0
		quad.material = mat
		gpu.draw_pass_1 = quad
		gpu.position = Vector3(0.42, 0.92, 0.25)

		add_child(gpu)
		emitters.append(gpu)
		base_configs.append(layer)

	return preset

func update_tuning() -> void:
	for i in emitters.size():
		var gpu := emitters[i]
		var layer := base_configs[i]
		gpu.speed_scale = time_scale
		gpu.emitting = playing
		var pm := gpu.process_material as ParticleProcessMaterial
		if pm != null:
			var spd := float(layer.get("speedMps", 1.2))
			pm.initial_velocity_min = maxf(0.2, spd * 0.65 * speed_scale)
			pm.initial_velocity_max = maxf(0.4, spd * 1.35 * speed_scale)
			var grav_arr: Array = layer.get("gravityGodot", [0, -0.5, 0])
			if grav_arr.size() >= 3:
				pm.gravity = Vector3(float(grav_arr[0]), float(grav_arr[1]), float(grav_arr[2])) * gravity_scale
			pm.scale_min = clampf(float(layer.get("sizeStartM", 0.25)) * 0.7 * size_scale, 0.04, 4.0)
			pm.scale_max = clampf(float(layer.get("sizeStartM", 0.25)) * float(layer.get("sizeGrowth", 1.5)) * size_scale, 0.06, 5.0)
			if pm.color_ramp is GradientTexture1D:
				var gtex := pm.color_ramp as GradientTexture1D
				var mc: Array = layer.get("modColor", [1, 1, 1, 1])
				var base_c := Color(float(mc[0]), float(mc[1]), float(mc[2]), 1.0) * color_tint
				if base_c.get_luminance() < 0.22:
					base_c = base_c.lerp(Color(0.95, 0.62, 0.25), 0.55)
				gtex.gradient.set_color(0, Color(base_c.r, base_c.g, base_c.b, 0.95))
				gtex.gradient.set_color(1, Color(base_c.r, base_c.g, base_c.b, 0.0))
		var quad := gpu.draw_pass_1 as QuadMesh
		if quad != null and quad.material is StandardMaterial3D:
			var mat := quad.material as StandardMaterial3D
			var tex_path_str := str(layer.get("godotTexture", ""))
			var resolved_blend: String = str(layer.get("blendMode", "alpha")) if blend_override == "auto" else blend_override
			if blend_override == "auto" and ("BlastWave" in tex_path_str or "Smoke" in tex_path_str or "Fog" in tex_path_str):
				resolved_blend = "additive"
			mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD if resolved_blend == "additive" else BaseMaterial3D.BLEND_MODE_MIX

func stop() -> void:
	playing = false
	for gpu in emitters:
		gpu.emitting = false
		gpu.restart()
		gpu.emitting = false
		gpu.visible = false

func burst() -> void:
	playing = true
	for gpu in emitters:
		gpu.visible = true
		gpu.emitting = false
		gpu.restart()
		gpu.emitting = true
