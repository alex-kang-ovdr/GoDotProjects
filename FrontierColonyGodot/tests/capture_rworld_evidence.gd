extends SceneTree

## Real GPU (opengl3) evidence capture for Phase 18 Final (morluto/rea completion):
## Captures 4 NEW screenshots (61_..64_), keeping 01_..60_ untouched!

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
	# Shot 61: REA GPU Weather Overlay (Dual-Scroll Rain + Fog + Rotating Gas) + Forked Lightning!
	# ------------------------------------------------------------------
	game._command("reaShowcase", {"preset": "weather_fog_gas"})
	await _wait("command")
	game.board._clock = 2.6
	game.runtime.request("tick", {"seconds": 0.08})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(18.5, 12.4)
	game.board._zoom = 0.98
	game._refresh_panel(true)
	await _capture("61_rea_final_weather_rain_fog_and_gas_shader.png")

	# ------------------------------------------------------------------
	# Shot 62: REA GPU Psychic Emanator / Ship Reactor Harmonic Pulse + GenCelestial Golden-Hour Sun Shadow!
	# ------------------------------------------------------------------
	game._command("reaShowcase", {"preset": "psychic_sun_shadow"})
	await _wait("command")
	game.board._clock = 4.4
	game.runtime.request("tick", {"seconds": 0.08})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(20.8, 12.2)
	game.board._zoom = 1.02
	game._refresh_panel(true)
	await _capture("62_rea_final_psychic_pulse_and_ship_reactor_shader.png")

	# ------------------------------------------------------------------
	# Shot 63: REA GPU ToxicFallout + Rotating Toxic Gas + Defoliator Green Harmonic Pulse!
	# ------------------------------------------------------------------
	game._command("reaShowcase", {"preset": "volcanic_toxic"})
	await _wait("command")
	game.board._clock = 6.2
	game.runtime.request("tick", {"seconds": 0.08})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(19.5, 12.4)
	game.board._zoom = 1.00
	game._refresh_panel(true)
	await _capture("63_rea_final_volcanic_winter_and_toxic_fallout_shader.png")

	# ------------------------------------------------------------------
	# Shot 64: REA Final Completion — All 8 GPU Shaders + Live 20/20 (100%) CIL Logic Parity Audit!
	# ------------------------------------------------------------------
	game._command("reaShowcase", {"preset": "parity_audit"})
	await _wait("command")
	game.board._clock = 8.1
	game.runtime.request("tick", {"seconds": 0.08})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(18.2, 12.4)
	game.board._zoom = 0.96
	game._refresh_panel(true)
	await _capture("64_rea_final_logic_parity_audit_and_all_8_shaders.png")

	print("Captured 4 Final REA GPU evidence screenshots (61..64) to: %s" % out_dir)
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
