extends SceneTree

const ShaderFx := preload("res://sim/shader_fx.gd")
const FlightView := preload("res://ui/flight_view.gd")
const ShipDesign := preload("res://sim/ship_design.gd")
const ShipBattle := preload("res://sim/ship_battle.gd")
const CombatSystems := preload("res://sim/combat_systems.gd")
const WeaponRigs := preload("res://sim/weapon_rigs.gd")

var checks := 0
var failed := 0


func _initialize() -> void:
	test.call_deferred()


func _check(ok: bool, label: String) -> void:
	checks += 1
	if not ok:
		failed += 1
		printerr("FAIL ", label)


func test() -> void:
	# 1. Verify shader_catalog.json covers all 149 original Cosmoteer shaders & 18 restored ports (including 10 REA ports)
	var cat: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/shader_catalog.json"))
	_check(cat is Dictionary and int(cat.get("summary", {}).get("total_original_shaders", 0)) >= 149, "shader_catalog.json catalogs >= 149 original Cosmoteer .shader files")
	_check(int(cat.get("summary", {}).get("restored_gdshaders", 0)) == 18, "shader_catalog.json maps all 18 restored .gdshader ports")

	# 2. Verify all 14 .gdshader files load cleanly as Godot Shader resources & REA manifest loads
	for key in ShaderFx.SHADER_PATHS:
		var path: String = ShaderFx.SHADER_PATHS[key]
		var sh: Shader = load(path) as Shader
		_check(sh != null and sh.code.contains("shader_type canvas_item"), "restored shader loads cleanly: " + path)
	var rea := CombatSystems.get_rea_reconstruction()
	_check(not rea.is_empty() and str(rea.get("tool", {}).get("name", "")) == "morluto/rea", "CombatSystems loads morluto/rea reconstruction manifest")
	# Verify REA-restored hyperbolic chaingun ramp & sublinear railgun exponent formulas
	var cg_full := CombatSystems.chaingun_fire_interval(0.35, 1.0, false, 0.05)
	var cg_mid := CombatSystems.chaingun_fire_interval(0.35, 0.5, false, 0.05)
	_check(cg_full <= 0.051 and cg_mid < 0.08, "Chaingun uses Cosmoteer hyperbolic RateOfFire divisor ramp")
	_check(absf(CombatSystems.railgun_stack_multiplier(1, 0.20, false) - 1.20) < 0.001, "Railgun 1-accelerator multiplier = 1.20")
	_check(CombatSystems.railgun_stack_multiplier(4, 0.20, true) > CombatSystems.railgun_stack_multiplier(4, 0.20, false), "Railgun overclock exponent (0.9) exceeds normal (0.8) on multi-accelerator chains")

	# 3. Verify live ShaderFx GPU pool mounts on FlightView and drives all 18 effect types
	var view := FlightView.new()
	view.size = Vector2(960, 560)
	root.add_child(view)
	await process_frame
	_check(view.shader_fx != null and view.shader_fx.shaders.size() == 18, "FlightView mounts ShaderFx with all 18 live shaders loaded")

	var player_design := ShipDesign.new()
	player_design.dreadnought_battleship()
	var enemy_design := ShipDesign.new()
	enemy_design.shield_missile_cruiser()
	var battle := ShipBattle.new()
	_check(battle.start(player_design, enemy_design, {"nebula": "ion_storm", "planet": "planet_gas_ringed", "distance": 130.0}), "ion storm dreadnought battle starts for shader sync test")
	battle.set_flight_input(Vector2.RIGHT, 0.0)
	battle.step(0.6)

	# Inject synthetic active effects to verify all 15 pooled GPU shaders
	var any_uid: int = int(battle.enemy.parts.keys()[0])
	battle.enemy.parts[any_uid]["fire"] = 0.8
	battle.enemy.parts[any_uid]["heat"] = 85.0
	for p_uid in battle.player.parts:
		var pp: Dictionary = battle.player.parts[p_uid]
		if not WeaponRigs.get_rig(str(pp.get("id", ""))).is_empty():
			pp["last_shot_tick"] = battle._tick
			break
	battle.ion_beams.append({"from": battle.player.position, "to": battle.enemy.position, "side": "player", "hit_kind": "hull", "beam_kind": "ion", "strength": 1.4})
	battle.ion_beams.append({"from": battle.player.position, "to": battle.enemy.position, "side": "player", "hit_kind": "tractor", "beam_kind": "tractor", "strength": 1.1})
	battle.ion_beams.append({"from": battle.player.position, "to": battle.enemy.position, "side": "player", "hit_kind": "hull", "beam_kind": "resonance", "strength": 1.3})
	battle.projectiles.append({"side": "player", "pos": battle.player.position + Vector2(18, 0), "previous_pos": battle.player.position + Vector2(14, 0), "velocity": Vector2(40, 0), "kind": "disruptor"})
	battle.projectiles.append({"side": "player", "pos": battle.player.position + Vector2(24, 0), "previous_pos": battle.player.position + Vector2(16, 0), "velocity": Vector2(120, 0), "kind": "railgun"})
	battle.projectiles.append({"side": "player", "pos": battle.player.position + Vector2(30, 8), "previous_pos": battle.player.position + Vector2(30, 8), "velocity": Vector2.ZERO, "kind": "mine", "is_mine": true, "mine_armed": true})
	battle.events.append({"time": battle.elapsed, "kind": "blast", "side": "player", "pos": battle.enemy.position, "radius": 8.0, "blast_kind": "emp"})
	battle.events.append({"time": battle.elapsed, "kind": "ftl_warp", "side": "player", "pos": battle.player.position, "radius": 9.0, "jump_dir": Vector2.RIGHT})

	view.battle = battle
	view._camera_center = (battle.player.position + battle.enemy.position) * 0.5
	view._zoom = 4.0
	view._camera_ready = true
	view.shader_fx.sync(view)

	var counts: Dictionary = view.shader_fx.active_counts
	_check(int(counts.get("nebula_shroud", 0)) == 1, "nebula_shroud.gdshader active for Ion Storm nebula")
	_check(int(counts.get("planet_halo", 0)) == 1, "planet_halo.gdshader active for planet_gas_ringed")
	_check(int(counts.get("thruster_plume", 0)) >= 1, "thruster_plume.gdshader active on firing thrusters: %d" % int(counts.get("thruster_plume", 0)))
	_check(int(counts.get("shield_arc", 0)) >= 1, "shield_arc.gdshader active on dreadnought/cruiser shields: %d" % int(counts.get("shield_arc", 0)))
	_check(int(counts.get("fire_effect", 0)) >= 1, "fire_effect.gdshader active on burning ship module")
	_check(int(counts.get("heat_shimmer", 0)) >= 1, "heat_shimmer.gdshader active on overheated/overclocked module")
	_check(int(counts.get("ion_beam", 0)) >= 1, "ion_beam.gdshader active on continuous ion beam")
	_check(int(counts.get("resonance_beam", 0)) >= 2, "resonance_beam.gdshader active on resonance beam + hit aura")
	_check(int(counts.get("tractor_beam", 0)) >= 1, "tractor_beam.gdshader active on tractor beam")
	_check(int(counts.get("electric_lightning", 0)) >= 1, "electric_lightning.gdshader active on disruptor/EMP lightning")
	_check(int(counts.get("railgun_ring", 0)) >= 1, "railgun_ring.gdshader active on railgun shockwave ring")
	_check(int(counts.get("mine_armed", 0)) >= 1, "mine_armed.gdshader active on armed proximity mine")
	_check(int(counts.get("ftl_warp", 0)) >= 1, "ftl_warp.gdshader active on FTL warp burst")
	_check(int(counts.get("shockwave", 0)) >= 1, "shockwave.gdshader active on EMP blast shockwave")
	_check(int(counts.get("weapon_muzzle_flash", 0)) >= 1, "weapon_muzzle_flash.gdshader active on firing weapon muzzle")
	_check(int(counts.get("beam_light_halo", 0)) >= 1, "beam_light_halo.gdshader active on continuous beams")
	_check(int(counts.get("particle_distort", 0)) >= 1, "particle_distort.gdshader active on blast explosion")
	_check(int(counts.get("heat_absorb", 0)) >= 1, "heat_absorb.gdshader active on thermal/prism modules")

	print("Effect shader checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
