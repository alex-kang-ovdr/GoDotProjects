extends SceneTree

const PreviewScene := preload("res://scenes/catalog_web_preview.tscn")

var checks := 0
var failed := 0


func _initialize() -> void:
	run.call_deferred()


func _check(ok: bool, msg: String) -> void:
	checks += 1
	if not ok:
		failed += 1
		printerr("FAIL: ", msg)


func run() -> void:
	var preview := PreviewScene.instantiate()
	root.add_child(preview)
	await process_frame
	await process_frame

	_check(preview._loader != null and preview._loader.loaded_count == 96, "CatalogWebPreview loads all 96 restored Cosmoteer parts")

	for layer in ["cutaway", "composite", "base", "roof", "turret", "lit_bump", "normal", "compare_roof"]:
		preview.apply_preview_state({
			"part_id": "cosmoteer.cannon_large",
			"item_type": "part",
			"size_w": 3,
			"size_h": 3,
			"visual_layer": layer,
			"sim_state": "fire",
			"trigger_shot": true,
		})
		preview._process(0.05)
		_check(preview._base_sprite.visible or preview._turret_sprite.visible, "CatalogWebPreview renders cannon_large layer: " + layer)

	for m_sk in ["missile_icon_he", "missile_icon_emp", "missile_icon_nuke", "missile_icon_mine", "missile_icon_thermal"]:
		preview.apply_preview_state({
			"part_id": "cosmoteer.missile_launcher",
			"sprite_key": m_sk,
			"item_type": "missile_variant",
			"size_w": 2,
			"size_h": 4,
			"visual_layer": "cutaway",
		})
		_check(preview._base_sprite.visible and preview._base_sprite.texture != null, "CatalogWebPreview renders missile warhead variant: " + m_sk)

	preview.apply_preview_state({
		"part_id": "cosmoteer.door",
		"item_type": "door",
		"door_open": true,
		"size_w": 1,
		"size_h": 1,
	})
	_check(preview._base_sprite.visible and preview._base_sprite.texture != null, "CatalogWebPreview renders open Cosmoteer door")

	print("CatalogWebPreview checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
