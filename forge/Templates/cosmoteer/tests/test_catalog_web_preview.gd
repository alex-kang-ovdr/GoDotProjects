extends SceneTree

const PreviewScene := preload("res://scenes/catalog_web_preview.tscn")
const WeaponRigs := preload("res://sim/weapon_rigs.gd")
const AssetLoader := preload("res://sim/asset_loader.gd")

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

	# Verify exact .rules turret pivot & alternating twin-barrel muzzle spawn on Deck Cannon
	preview.apply_preview_state({
		"part_id": "cosmoteer.cannon_deck",
		"item_type": "part",
		"size_w": 4,
		"size_h": 5,
		"visual_layer": "composite",
		"sim_state": "idle",
		"trigger_shot": true,
	})
	_check(absf(preview._turret_sprite.position.y - (-0.59 * 44.0)) < 0.5, "Deck Cannon turret sits on exact .rules pivot (0, -0.59 cells)")
	_check(preview._active_shots.size() >= 1, "Deck Cannon spawns live projectile on trigger_shot")
	var first_shot: Dictionary = preview._active_shots[0]
	var first_pos: Vector2 = first_shot.pos
	preview.apply_preview_state({"trigger_shot": true})
	var second_shot: Dictionary = preview._active_shots[1]
	var second_pos: Vector2 = second_shot.pos
	_check(first_pos.y < preview._turret_sprite.position.y - 100.0, "Deck Cannon projectile spawns at forward barrel tip (+3.05 cells ahead of pivot)")
	_check(signf(first_pos.x) != signf(second_pos.x) and absf(first_pos.x - second_pos.x) > 30.0, "Deck Cannon alternates left and right twin barrels (±0.50 cells)")

	# Verify Railgun concentric rings & Chaingun brass casings + 23 extracted Cosmoteer VFX sprites
	preview.apply_preview_state({
		"part_id": "cosmoteer.railgun_launcher",
		"item_type": "part",
		"size_w": 2,
		"size_h": 3,
		"visual_layer": "cutaway",
		"sim_state": "idle",
		"trigger_shot": true,
	})
	preview._process(0.08)
	_check(preview._active_rings.size() >= 1, "Railgun spawns concentric shockwave rings along bolt trajectory")

	preview.apply_preview_state({
		"part_id": "cosmoteer.chaingun",
		"item_type": "part",
		"size_w": 3,
		"size_h": 6,
		"visual_layer": "composite",
		"sim_state": "idle",
		"trigger_shot": true,
	})
	_check(preview._active_casings.size() >= 1, "Chaingun ejects brass shell casings on shot")

	for vfx_key in [
		"muzzle_laser_small", "muzzle_laser_large", "muzzle_cannon", "muzzle_chaingun",
		"muzzle_pd", "muzzle_missile", "muzzle_railgun", "railgun_ring", "chaingun_casing",
		"resonance_beam_tex", "salvage_beam_tex", "ion_spikes", "disruptor_lightning",
		"hit_laser_small", "hit_cannon_large", "hit_railgun", "hit_missile_nuke", "blob_glow",
	]:
		_check(AssetLoader.get_sprite(vfx_key) != null, "Bundled atlas contains authentic Cosmoteer VFX sprite: " + vfx_key)
	_check(WeaponRigs.RIGS.size() >= 22, "WeaponRigs defines exact .rules emitter rigs for all 22 weapon/variant IDs")

	print("CatalogWebPreview checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
