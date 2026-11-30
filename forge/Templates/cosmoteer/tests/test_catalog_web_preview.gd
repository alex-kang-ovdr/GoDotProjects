extends SceneTree

const PreviewScene := preload("res://scenes/catalog_web_preview.tscn")
const WeaponRigs := preload("res://sim/weapon_rigs.gd")
const AssetLoader := preload("res://sim/asset_loader.gd")
const SfxBank := preload("res://sim/sfx.gd")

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

	# Verify exact .rules turret pivot & alternating twin-barrel muzzle spawn + independent barrel recoil frames on Deck Cannon
	preview.apply_preview_state({
		"part_id": "cosmoteer.cannon_deck",
		"item_type": "part",
		"size_w": 4,
		"size_h": 5,
		"visual_layer": "composite",
		"sim_state": "idle",
		"trigger_shot": true,
	})
	preview._process(0.05)
	_check(absf(preview._turret_sprite.position.y - (-0.59 * 44.0)) < 0.5, "Deck Cannon turret sits on exact .rules pivot (0, -0.59 cells)")
	_check(preview._barrel_left_sprite.visible and preview._barrel_right_sprite.visible, "Deck Cannon renders separated independent left & right barrel sprites behind housing")
	_check(preview._active_motion_frame_key == "cannon_deck_b1|cannon_deck_b0", "Deck Cannon first shot recoils left barrel (b1) while right barrel remains extended (b0): " + preview._active_motion_frame_key)
	_check(preview._muzzle_flash_rect.visible, "Deck Cannon activates weapon_muzzle_flash.gdshader on discharge")
	_check(preview._active_shots.size() >= 1, "Deck Cannon spawns live projectile on trigger_shot")
	var first_shot: Dictionary = preview._active_shots[0]
	var first_pos: Vector2 = first_shot.pos
	preview.apply_preview_state({"trigger_shot": true})
	preview._process(0.05)
	var second_shot: Dictionary = preview._active_shots[1]
	var second_pos: Vector2 = second_shot.pos
	_check(first_pos.y < preview._turret_sprite.position.y - 100.0, "Deck Cannon projectile spawns at forward barrel tip (+3.05 cells ahead of pivot)")
	_check(signf(first_pos.x) != signf(second_pos.x) and absf(first_pos.x - second_pos.x) > 30.0, "Deck Cannon alternates left and right twin barrels (±0.50 cells)")
	_check(preview._active_motion_frame_key == "cannon_deck_b2|cannon_deck_b1", "Deck Cannon second shot recoils right barrel (b1) while left advances (b2): " + preview._active_motion_frame_key)

	# Verify Railgun concentric rings + sliding projectile_glow & charge lights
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
	_check(preview._motion_overlay_sprite.visible and preview._railgun_glow_sprite.visible, "Railgun renders animated charge lights and sliding projectile_glow")

	# Verify Chaingun brass casings + armored defensive_shell opening + spinning rotary blur barrel
	preview.apply_preview_state({
		"part_id": "cosmoteer.chaingun",
		"item_type": "part",
		"size_w": 3,
		"size_h": 6,
		"visual_layer": "composite",
		"sim_state": "fire",
		"trigger_shot": true,
	})
	preview._process(0.18)
	_check(preview._active_casings.size() >= 1, "Chaingun ejects brass shell casings on shot")
	_check(preview._motion_overlay_sprite.visible and preview._shell_open_t > 0.5, "Chaingun opens armored defensive_shell clamshell during fire")
	_check(preview._active_motion_frame_key.begins_with("chaingun_rot"), "Chaingun animates rotary blur barrel sequence: " + preview._active_motion_frame_key)
	_check(AssetLoader.instance != null and AssetLoader.instance.motion_frames.size() == 162, "AssetLoader bundles all 162 authentic Cosmoteer weapon motion frames")

	# Verify Disruptor FireDelay pre-fire charge_sequence (turret_holder1..7 arc rings)
	preview.apply_preview_state({
		"part_id": "cosmoteer.disruptor",
		"item_type": "part",
		"size_w": 1,
		"size_h": 4,
		"visual_layer": "composite",
		"sim_state": "charge",
	})
	preview._process(0.15)
	_check(preview._active_motion_frame_key.begins_with("disruptor_chg"), "Disruptor plays FireDelay electrical arc charge_sequence: " + preview._active_motion_frame_key)

	# Verify Railgun Accelerator Overclock OClights + Ion Beam Prism crystal refraction shader
	preview.apply_preview_state({
		"part_id": "cosmoteer.railgun_accelerator",
		"item_type": "part",
		"size_w": 2,
		"size_h": 3,
		"visual_layer": "cutaway",
		"overclock_on": true,
		"sim_state": "fire",
	})
	preview._process(0.12)
	_check(preview._active_motion_frame_key.begins_with("rg_acc_oc"), "Railgun Accelerator plays Overclock OClights sequence: " + preview._active_motion_frame_key)

	preview.apply_preview_state({
		"part_id": "cosmoteer.ion_beam_prism",
		"item_type": "part",
		"size_w": 2,
		"size_h": 2,
		"visual_layer": "composite",
		"has_weapon": true,
		"overclock_on": false,
		"sim_state": "fire",
	})
	preview._process(0.12)
	_check(preview._active_motion_frame_key.begins_with("ion_prism_e"), "Ion Beam Prism plays pulsing crystal energy1..4 loop: " + preview._active_motion_frame_key)
	_check(preview._heat_absorb_rect.visible and preview._beam_halo_rect.visible, "Ion Beam Prism activates heat_absorb crystal refraction & beam_light_halo GPU shaders")

	for vfx_key in [
		"muzzle_laser_small", "muzzle_laser_large", "muzzle_cannon", "muzzle_chaingun",
		"muzzle_pd", "muzzle_missile", "muzzle_railgun", "railgun_ring", "chaingun_casing",
		"resonance_beam_tex", "salvage_beam_tex", "ion_spikes", "disruptor_lightning",
		"hit_laser_small", "hit_cannon_large", "hit_railgun", "hit_missile_nuke", "blob_glow",
		"thruster_plume_mask", "thruster_noise", "thruster_plume_std", "thruster_plume_boost",
		"thruster_nozzle_glow", "thruster_fire_puff", "thruster_boost_puff",
	]:
		_check(AssetLoader.get_sprite(vfx_key) != null, "Bundled atlas contains authentic Cosmoteer VFX sprite: " + vfx_key)
	_check(WeaponRigs.RIGS.size() >= 22, "WeaponRigs defines exact .rules emitter rigs for all 22 weapon/variant IDs")
	_check(WeaponRigs.THRUSTER_RIGS.size() == 8, "WeaponRigs defines exact .rules nozzle rigs for all 8 Cosmoteer thrusters")

	# Verify 3-way thruster fires all 3 nozzles simultaneously on fire / trigger_shot
	preview.apply_preview_state({
		"part_id": "cosmoteer.thruster_small_3way",
		"item_type": "part",
		"size_w": 3,
		"size_h": 2,
		"visual_layer": "cutaway",
		"is_thruster": true,
		"sim_state": "fire",
		"trigger_shot": true,
	})
	preview._process(0.05)
	_check(preview._plume_rects.size() == 3 and preview._plume_rects[0].visible and preview._plume_rects[1].visible and preview._plume_rects[2].visible, "3-way thruster activates all 3 Cosmoteer nozzle plumes simultaneously")
	_check(preview._active_exhaust.size() >= 3, "Thruster firing spawns authentic exhaust flame/spark particles")

	# Verify protruding Huge Thruster roof bell & nozzle lip offset (+2.234 cells below grid center)
	preview.apply_preview_state({
		"part_id": "cosmoteer.thruster_huge",
		"item_type": "part",
		"size_w": 3,
		"size_h": 4,
		"visual_layer": "roof",
		"is_thruster": true,
		"sim_state": "fire",
	})
	preview._process(0.05)
	_check(preview._base_sprite.texture != null and preview._base_sprite.texture.get_height() > 4 * 44, "Huge Thruster roof preserves full 3x5 protruding nozzle bell")
	_check(preview._plume_rects[0].visible and (preview._plume_rects[0].position.y + preview._plume_rects[0].pivot_offset.y) > 2.0 * 44.0, "Huge Thruster plume starts at protruding nozzle lip (+2.234 cells)")

	# Verify all 6 authentic Cosmoteer propulsion WAVs load in SfxBank
	var sfx_bank := SfxBank.new()
	root.add_child(sfx_bank)
	await process_frame
	for thr_sfx in ["thruster_small", "thruster_med", "thruster_large", "thruster_huge", "thruster_boost", "engine_room"]:
		_check(sfx_bank.streams.size() >= 23 and sfx_bank.streams.has(thr_sfx) and preview._loader.load_sfx_wav(thr_sfx) != null, "SfxBank loads authentic Cosmoteer propulsion WAV: " + thr_sfx)

	print("CatalogWebPreview checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
