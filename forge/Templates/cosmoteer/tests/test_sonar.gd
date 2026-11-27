extends SceneTree

const ShipDesign := preload("res://sim/ship_design.gd")
const ShipBattle := preload("res://sim/ship_battle.gd")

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
	var design := ShipDesign.new()
	design.flight_starter()

	# 1. Hostile ship starts in patrol & holds fire while undetected (auto_enemy_sonar = false)
	var b_stealth := ShipBattle.new()
	_check(b_stealth.start(design, null, {"distance": 160.0, "auto_enemy_sonar": false}), "stealth sonar duel starts")
	_check(str(b_stealth.enemy.get("alert_state", "")) == "patrol", "hostile ship starts in patrol mode before detection")
	_check(not bool(b_stealth.enemy.get("detected_by_player", true)) and not bool(b_stealth.player.get("detected_by_enemy", true)), "both ships start mutually undetected")
	b_stealth.step(4.0)
	_check(str(b_stealth.enemy.get("alert_state", "")) == "patrol" and int(b_stealth.enemy.shots) == 0, "undetected hostile ship stays in patrol and holds fire")

	# 2. Player triggers circular sonar pulse -> expands, illuminates map, detects enemy mutually, enemy switches to attack mode
	var pulse := b_stealth.trigger_sonar("player")
	_check(not pulse.is_empty() and b_stealth.sonar_pulses.size() == 1, "trigger_sonar spawns expanding circular sonar pulse")
	var r0 := float(pulse.radius)
	b_stealth.step(0.25)
	_check(float(b_stealth.sonar_pulses[0].radius) > r0 + 30.0 and float(b_stealth.sonar_map_illumination) > 0.5, "sonar wave expands radially and illuminates map")
	# Step until circular wavefront crosses 160m (~0.9s total)
	b_stealth.step(1.1)
	_check(bool(b_stealth.enemy.get("detected_by_player", false)) and bool(b_stealth.player.get("detected_by_enemy", false)), "sonar sweep triggers mutual detection between ships")
	_check(str(b_stealth.enemy.get("alert_state", "")) == "attack", "hostile ship transitions to attack mode upon sonar detection")
	_check(not b_stealth.sonar_reports.is_empty(), "sonar detection produces structured detection report for message window")
	var rep: Dictionary = b_stealth.sonar_reports[-1]
	_check(bool(rep.get("alert_changed", false)) and bool(rep.get("mutual_detected", false)) and "공격 모드" in str(rep.get("status_line", "")), "detection report records hostile attack transition and mutual detection")
	# Once alerted to attack mode, enemy engages and fires weapons
	b_stealth.step(4.0)
	_check(int(b_stealth.enemy.shots) > 0, "alerted hostile ship opens fire in attack mode")

	# 3. Other (enemy) ship also emits autonomous sonar and mutually detects player
	var b_enemy_ping := ShipBattle.new()
	_check(b_enemy_ping.start(design, null, {"distance": 140.0, "auto_enemy_sonar": true}), "enemy autonomous sonar duel starts")
	b_enemy_ping.step(1.3)
	_check(bool(b_enemy_ping.player.get("detected_by_enemy", false)) and bool(b_enemy_ping.enemy.get("detected_by_player", false)), "enemy autonomous sonar pulse mutually detects player")
	_check(str(b_enemy_ping.enemy.get("alert_state", "")) == "attack", "enemy switches to attack mode when its own sonar finds player")

	# 4. Neutral ship does NOT enter attack mode when detected by sonar
	var b_neutral := ShipBattle.new()
	_check(b_neutral.start(design, null, {"distance": 130.0, "hostility": "neutral", "auto_enemy_sonar": false}), "neutral contact scenario starts")
	b_neutral.trigger_sonar("player")
	b_neutral.step(2.0)
	_check(bool(b_neutral.enemy.get("detected_by_player", false)), "player sonar detects neutral ship")
	_check(str(b_neutral.enemy.get("alert_state", "")) == "patrol" and int(b_neutral.enemy.shots) == 0, "neutral ship stays in patrol mode and does not attack")

	# 5. Out-of-range sonar produces clean empty-sweep report
	var b_far := ShipBattle.new()
	_check(b_far.start(design, null, {"distance": 520.0, "auto_enemy_sonar": false}), "long-range sonar scenario starts")
	b_far.trigger_sonar("player")
	b_far.step(3.0)
	_check(not bool(b_far.enemy.get("detected_by_player", false)) and not b_far.sonar_reports.is_empty(), "out-of-range sonar finishes with clear-zone report")

	# 6. Full live UI integration: engagement launches opening sonar, pops up detection message window, attack button works
	var scene = load("res://scenes/main.tscn").instantiate()
	root.add_child(scene)
	var lab = scene.get_node("UI/Laboratory")
	await process_frame
	var yard = lab.shipyard
	yard.depart_button.pressed.emit()
	await process_frame
	var duel = yard.duel
	_check(duel.is_visible_in_tree() and duel.sonar_button != null and duel.sonar_popup != null, "battle UI exposes sonar button and detection message window")
	duel.set_physics_process(false)
	_check(duel.battle.sonar_pulses.size() >= 1, "launching battle initiates opening circular sonar sweep")
	for _i in 90:
		duel._physics_process(1.0 / 60.0)
	duel._refresh()
	_check(duel.sonar_popup.visible, "detection result message popup opens automatically when sonar detects ship")
	_check("소나" in duel.sonar_popup_body.text and "거리" in duel.sonar_popup_body.text, "detection popup displays Korean telemetry: " + duel.sonar_popup_body.text)
	_check(duel.get_global_rect().end.y <= root.get_visible_rect().end.y + 1, "sonar UI & popup fit cleanly within viewport")
	duel._engage_from_sonar_popup()
	_check(not duel.sonar_popup.visible and duel.battle.player_command == "attack", "clicking auto-attack on detection popup switches command and closes window")

	print("Sonar checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
