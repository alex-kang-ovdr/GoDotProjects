extends SceneTree

## Headless smoke test for the generator project.
## Run with: godot --headless --path . --script res://tests/autotest.gd

const MAIN_SCRIPT := preload("res://scripts/main.gd")
var failures: Array[String] = []

func _init() -> void:
	call_deferred("_run_tests")

func _run_tests() -> void:
	var catalog: Array = MAIN_SCRIPT.TURRETS
	_check(catalog.size() == 20, "catalog contains exactly 20 turret blueprints")

	var names: Dictionary = {}
	for index in catalog.size():
		var turret: Dictionary = catalog[index]
		_check(turret.has("name"), "entry %d has a name" % (index + 1))
		_check(turret.has("source"), "entry %d has an inspiration label" % (index + 1))
		_check(turret.has("colors") and turret.colors.size() == 3, "entry %d has a 3-color palette" % (index + 1))
		_check(turret.has("shape"), "entry %d has a procedural shape" % (index + 1))
		_check(not names.has(turret.name), "catalog names are unique: %s" % turret.name)
		names[turret.name] = true

	var packed_scene := load("res://scenes/main.tscn") as PackedScene
	_check(packed_scene != null, "main scene loads")
	if packed_scene != null:
		var instance := packed_scene.instantiate()
		root.add_child(instance)
		await process_frame
		_check(instance.get("font") != null, "main scene initializes its fallback font")
		_check(instance.get("selected_index") == 0, "main scene starts on the first blueprint")
		instance.queue_free()

	if failures.is_empty():
		print("AUTOTEST PASS: 20 catalog entries, scene load, palette data, and initial state verified")
		quit(0)
	else:
		for failure in failures:
			push_error(failure)
		print("AUTOTEST FAIL: %d checks failed" % failures.size())
		quit(1)

func _check(condition: bool, description: String) -> void:
	if not condition:
		failures.append(description)

