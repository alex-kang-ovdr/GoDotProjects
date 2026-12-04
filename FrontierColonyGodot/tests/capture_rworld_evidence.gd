extends SceneTree

## Real GPU (opengl3) evidence capture for Phase 19 (morluto/rea authentic MapGenerator
## 10-stage GenStep background generator reconstruction):
## Captures 4 NEW screenshots (65_..68_), keeping 01_..64_ untouched!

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
	# Shot 65: Authentic MapGenerator TemperateForest (Mountainous + Curving River + Caves + Ore Veins + Ruins)
	# ------------------------------------------------------------------
	game._command("regenMap", {"biome": "TemperateForest", "hilliness": "Mountainous", "seed": 424242, "river": true, "caves": true})
	await _wait("command")
	game.board.overlay = ""
	game.board._clock = 2.2
	game.runtime.request("tick", {"seconds": 0.06})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(15.5, 11.8)
	game.board._zoom = 0.86
	game._refresh_panel(true)
	await _capture("65_rea_mapgen_temperate_mountain_river_caves.png")

	# ------------------------------------------------------------------
	# Shot 66: Authentic MapGenerator Desert (LargeHills + Sandstone/Limestone Canyons + Saguaro Cactus + Ruins)
	# ------------------------------------------------------------------
	game._command("regenMap", {"biome": "Desert", "hilliness": "LargeHills", "seed": 771234, "river": true, "caves": true})
	await _wait("command")
	game.board.overlay = ""
	game.board._clock = 3.8
	game.runtime.request("tick", {"seconds": 0.06})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(15.5, 11.8)
	game.board._zoom = 0.86
	game._refresh_panel(true)
	await _capture("66_rea_mapgen_desert_canyon_cactus_and_ruins.png")

	# ------------------------------------------------------------------
	# Shot 67: Authentic MapGenerator BorealForest (SmallHills + Mossy/Marsh Patches + Pine/Birch + Flowing River)
	# ------------------------------------------------------------------
	game._command("regenMap", {"biome": "BorealForest", "hilliness": "SmallHills", "seed": 995511, "river": true, "caves": false})
	await _wait("command")
	game.board.overlay = ""
	game.board._clock = 5.4
	game.runtime.request("tick", {"seconds": 0.06})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(15.5, 11.8)
	game.board._zoom = 0.86
	game._refresh_panel(true)
	await _capture("67_rea_mapgen_boreal_marsh_pines_and_river.png")

	# ------------------------------------------------------------------
	# Shot 68: Authentic MapGenerator TropicalRainforest Mountainous + Perlin Elevation/Fertility/Cave Contour Overlay!
	# ------------------------------------------------------------------
	game._command("regenMap", {"biome": "TropicalRainforest", "hilliness": "Mountainous", "seed": 318822, "river": true, "caves": true})
	await _wait("command")
	game.board.overlay = "mapgen"
	game.board._clock = 7.0
	game.runtime.request("tick", {"seconds": 0.06})
	await _wait("tick")
	game.tabs.current_tab = 4
	game.board._center = Vector2(15.5, 11.8)
	game.board._zoom = 0.86
	game._refresh_panel(true)
	await _capture("68_rea_mapgen_elevation_fertility_noise_overlay.png")

	print("Captured 4 Phase 19 MapGenerator GPU evidence screenshots (65..68) to: %s" % out_dir)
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
