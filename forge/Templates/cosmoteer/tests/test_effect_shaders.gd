extends SceneTree

const ShaderFx := preload("res://sim/shader_fx.gd")
const FlightView := preload("res://ui/flight_view.gd")
const ShipDesign := preload("res://sim/ship_design.gd")
const ShipBattle := preload("res://sim/ship_battle.gd")
const CombatSystems := preload("res://sim/combat_systems.gd")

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
	# 1. Verify shader_catalog.json covers all 149 original Cosmoteer shaders & 8 restored ports
	var cat: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/shader_catalog.json"))
	_check(cat is Dictionary and int(cat.get("summary", {}).get("total_original_shaders", 0)) >= 149, "shader_catalog.json catalogs >= 149 original Cosmoteer .shader files")
	_check(int(cat.get("summary", {}).get("restored_gdshaders", 0)) == 8, "shader_catalog.json maps all 8 restored .gdshader ports")

	# 2. Verify all 8 .gdshader files load cleanly as Godot Shader resources
	for key in ShaderFx.SHADER_PATHS:
		var path: String = ShaderFx.SHADER_PATHS[key]
		var sh: Shader = load(path) as Shader
		_check(sh != null and sh.code.contains("shader_type canvas_item"), "restored shader loads cleanly: " + path)

	# 3. Verify live ShaderFx GPU pool mounts on FlightView and drives all 8 effect types
	var view := FlightView.new()
	view.size = Vector2(960, 560)
	root.add_child(view)
	await process_frame
	_check(view.shader_fx != null and view.shader_fx.shaders.size() == 8, "FlightView mounts ShaderFx with all 8 live shaders loaded")

	var player_design := ShipDesign.new()
	player_design.dreadnought_battleship()
	var enemy_design := ShipDesign.new()
	enemy_design.shield_missile_cruiser()
	var battle := ShipBattle.new()
	_check(battle.start(player_design, enemy_design, {"nebula": "ion_storm", "planet": "planet_gas_ringed", "distance": 130.0}), "ion storm dreadnought battle starts for shader sync test")
	battle.trigger_sonar("player", true)
	battle.set_flight_input(Vector2.RIGHT, 0.0)
	battle.step(0.6)

	# Inject synthetic active fire, ion beam, tractor beam, and blast shockwave to test all 8 pools
	var any_uid: int = int(battle.enemy.parts.keys()[0])
	battle.enemy.parts[any_uid]["fire"] = 0.8
	battle.ion_beams.append({"from": battle.player.position, "to": battle.enemy.position, "side": "player", "hit_kind": "hull", "beam_kind": "ion", "strength": 1.4})
	battle.ion_beams.append({"from": battle.player.position, "to": battle.enemy.position, "side": "player", "hit_kind": "tractor", "beam_kind": "tractor", "strength": 1.1})
	battle.events.append({"time": battle.elapsed, "kind": "blast", "side": "player", "pos": battle.enemy.position, "radius": 8.0, "blast_kind": "emp"})

	view.battle = battle
	view._camera_center = (battle.player.position + battle.enemy.position) * 0.5
	view._zoom = 4.0
	view._camera_ready = true
	view.shader_fx.sync(view)

	var counts: Dictionary = view.shader_fx.active_counts
	_check(int(counts.get("nebula_shroud", 0)) == 1, "nebula_shroud.gdshader active for Ion Storm + Sonar sweep")
	_check(int(counts.get("planet_halo", 0)) == 1, "planet_halo.gdshader active for planet_gas_ringed")
	_check(int(counts.get("thruster_plume", 0)) >= 1, "thruster_plume.gdshader active on firing thrusters: %d" % int(counts.get("thruster_plume", 0)))
	_check(int(counts.get("shield_arc", 0)) >= 1, "shield_arc.gdshader active on dreadnought/cruiser shields: %d" % int(counts.get("shield_arc", 0)))
	_check(int(counts.get("fire_effect", 0)) >= 1, "fire_effect.gdshader active on burning ship module")
	_check(int(counts.get("ion_beam", 0)) >= 1, "ion_beam.gdshader active on continuous ion beam")
	_check(int(counts.get("tractor_beam", 0)) >= 1, "tractor_beam.gdshader active on tractor beam")
	_check(int(counts.get("shockwave", 0)) >= 1, "shockwave.gdshader active on EMP blast shockwave")

	print("Effect shader checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
