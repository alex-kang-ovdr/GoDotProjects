extends SceneTree

## Real GPU (opengl3) evidence capture for Phase 18 (morluto/rea reverse-engineered
## shaders, VFX FleckMaker particles, SkyColorSet grading, and CIL-verified game logic):
## Captures 4 NEW screenshots (57_..60_), keeping 01_..56_ untouched!

var out_dir: String
var last_action := ""
var last_result: Dictionary = {}


func _initialize() -> void:
	out_dir = ProjectSettings.globalize_path("res://..").path_join("Saved/Verification/FrontierColonyGodot/rworld_evidence")
	DirAccess.make_dir_recursive_absolute(out_dir)
	call_deferred("_run")


func _run() -> void:
	root.size = Vector2i(1440, 900)
	await process_frame
	var scene := load("res://main.tscn") as PackedScene
	var game = scene.instantiate()
	root.add_child(game)
	game._attach_runtime("rworld", false)
	game.runtime.command_finished.connect(_record)
	game._start("standard")
	await _wait("start")

	# ------------------------------------------------------------------
	# Shot 57: REA SkyColorSet Night Aurora Curtain GPU Shader + Animated River Water Ripple Shader!
	# ------------------------------------------------------------------
	game._command("reaShowcase", {"preset": "aurora_water"})
	await _wait("command")
	game.board._clock = 2.4
	game.runtime.request("tick", {"seconds": 0.08})
	await _wait("tick")
	game.tabs.current_tab = 4 # 설비 · REA GPU 셰이더 & 역공학 인스펙터 탭
	game.board._center = Vector2(10.5, 12.2) # Frame both river water ripple shader AND colony buildings under Aurora curtains!
	game.board._zoom = 0.96
	game._refresh_panel(true)
	await _capture("57_rea_shader_aurora_skycolorset_and_water_ripple.png")

	# ------------------------------------------------------------------
	# Shot 58: REA Hexagonal Fresnel Energy Shield Domes & Belts + Orbital PowerBeam GPU Plasma Shader!
	# ------------------------------------------------------------------
	game._command("reaShowcase", {"preset": "shield_orbital_beam"})
	await _wait("command")
	game.board._clock = 4.1
	game.runtime.request("tick", {"seconds": 0.08})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(21.4, 12.4) # Frame Shield Belt colonists + Orbital PowerBeam + Mech High/Low Hex Shield Domes!
	game.board._zoom = 1.02
	game._refresh_panel(true)
	await _capture("58_rea_shader_energy_shield_emp_and_orbital_beam.png")

	# ------------------------------------------------------------------
	# Shot 59: REA Additive Turbulent Fire Glow Shader + HeatWave UV Shimmer + FleckMaker Particles!
	# ------------------------------------------------------------------
	game._command("reaShowcase", {"preset": "fire_glow_heatwave"})
	await _wait("command")
	game.board._clock = 5.7
	game.runtime.request("tick", {"seconds": 0.12})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(20.2, 12.2) # Frame blazing GPU Fire Glow + Explosion shockwave + Smoke/Sparks/FireGlow Fleck particles!
	game.board._zoom = 1.08
	game._refresh_panel(true)
	await _capture("59_rea_shader_fire_glow_molotov_and_fleck_particles.png")

	# ------------------------------------------------------------------
	# Shot 60: REA SolarFlare EMP Scanline/Chromatic Shader + Live Assembly-CSharp.dll Inspector!
	# ------------------------------------------------------------------
	game._command("reaShowcase", {"preset": "solarflare_emp_inspector"})
	await _wait("command")
	game.board._clock = 7.3
	game.runtime.request("tick", {"seconds": 0.10})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(15.2, 12.4) # Frame colony center + EMP shockwave ring + SolarFlare scanline/chromatic GPU shader + REA Inspector!
	game.board._zoom = 0.98
	game._refresh_panel(true)
	await _capture("60_rea_shader_solarflare_emp_and_rea_inspector.png")

	print("Captured 4 Phase 18 REA GPU evidence screenshots to: %s" % out_dir)
	quit(0)


func _capture(filename: String) -> void:
	for _i in range(6):
		await process_frame
	var img := root.get_texture().get_image()
	var full_path := out_dir.path_join(filename)
	var err := img.save_png(full_path)
	print("Saved %s (%dx%d, err=%d)" % [full_path, img.get_width(), img.get_height(), err])


func _wait(action: String) -> void:
	var began := Time.get_ticks_msec()
	while last_action != action and Time.get_ticks_msec() - began < 12000:
		await process_frame
	last_action = ""


func _record(action: String, result: Dictionary) -> void:
	last_action = action
	last_result = result
