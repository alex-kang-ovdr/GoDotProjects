class_name HosHud
extends CanvasLayer

## MOBA HUD modeled on core.stormmod .StormLayout:
## Top 5v5 PartyFrame + Match Clock/Objective Banner, Bottom CommandCard (Q/W/E/R/Z/B),
## Bottom-Left TalentPicker (1/2/3), Bottom-Right Live Minimap.

signal talent_selected(tier: int, talent_id: String)

var sim: HosMatchSim
var top_label: Label
var objective_label: Label
var hero_status_label: Label
var command_label: Label
var talent_box: VBoxContainer
var talent_title: Label
var talent_buttons: Array[Button] = []
var minimap: Control
var _shown_tier: int = -1
var _shown_talents: Array[Dictionary] = []


class MinimapCanvas extends Control:
	var sim_ref: HosMatchSim

	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.06, 0.09, 0.14, 0.88), true)
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.35, 0.50, 0.72, 0.9), false, 2.0)
		if sim_ref == null:
			return
		var b: Dictionary = sim_ref.bg.get("bounds", {})
		var min_x := float(b.get("minX", -72.0))
		var max_x := float(b.get("maxX", 72.0))
		var min_z := float(b.get("minZ", -38.0))
		var max_z := float(b.get("maxZ", 38.0))
		var map_pt := func(p: Vector2) -> Vector2:
			var nx := (p.x - min_x) / maxf(max_x - min_x, 1.0)
			var nz := (p.y - min_z) / maxf(max_z - min_z, 1.0)
			return Vector2(nx * size.x, nz * size.y)

		# Lanes
		for lane in sim_ref.bg.get("lanes", []):
			var wps: Array = lane.get("waypoints", [])
			for i in range(wps.size() - 1):
				var a: Vector2 = map_pt.call(Vector2(float(wps[i]["x"]), float(wps[i]["z"])))
				var c: Vector2 = map_pt.call(Vector2(float(wps[i + 1]["x"]), float(wps[i + 1]["z"])))
				draw_line(a, c, Color(0.25, 0.32, 0.42, 0.9), 2.0)

		# Shrine objective
		var ost := str(sim_ref.objective.get("state", "idle"))
		var obj_col := Color(0.95, 0.80, 0.20, 0.95) if ost == "active" else (Color(0.95, 0.55, 0.20, 0.85) if ost == "preview" else Color(0.45, 0.45, 0.55, 0.6))
		draw_circle(map_pt.call(Vector2(sim_ref.objective.get("pos", Vector2.ZERO))), 5.5, obj_col)

		# Structures
		for st in sim_ref.structures:
			if not st["alive"]:
				continue
			var col := Color(0.25, 0.60, 1.0) if int(st["team"]) == 0 else Color(0.95, 0.30, 0.30)
			var r := 4.5 if str(st["kind"]) == "core" else (3.0 if str(st["kind"]) in ["fort", "keep"] else 2.0)
			draw_rect(Rect2(map_pt.call(Vector2(st["pos"])) - Vector2(r, r), Vector2(r * 2.0, r * 2.0)), col, true)

		# Minions
		for m in sim_ref.minions:
			if not m["alive"]:
				continue
			var mcol := Color(0.55, 0.80, 1.0, 0.8) if int(m["team"]) == 0 else Color(1.0, 0.55, 0.55, 0.8)
			var mr := 3.8 if str(m["kind"]) == "boss_pusher" else 1.5
			draw_circle(map_pt.call(Vector2(m["pos"])), mr, mcol)

		# Heroes
		for h in sim_ref.heroes:
			if not h["alive"]:
				continue
			var hcol := Color(0.20, 0.95, 0.45) if bool(h["is_player"]) else (Color(0.20, 0.65, 1.0) if int(h["team"]) == 0 else Color(1.0, 0.25, 0.25))
			draw_circle(map_pt.call(Vector2(h["pos"])), 3.6 if bool(h["is_player"]) else 2.8, hcol)


func setup(p_sim: HosMatchSim) -> void:
	sim = p_sim

	# Top PartyFrame bar
	var top_panel := PanelContainer.new()
	top_panel.position = Vector2(220, 8)
	top_panel.size = Vector2(840, 56)
	add_child(top_panel)

	var top_vbox := VBoxContainer.new()
	top_panel.add_child(top_vbox)

	top_label = Label.new()
	top_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	top_vbox.add_child(top_label)

	objective_label = Label.new()
	objective_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	objective_label.modulate = Color(1.0, 0.88, 0.42)
	top_vbox.add_child(objective_label)

	# Bottom CommandCard
	var cmd_panel := PanelContainer.new()
	cmd_panel.position = Vector2(310, 704)
	cmd_panel.size = Vector2(660, 86)
	add_child(cmd_panel)

	var cmd_vbox := VBoxContainer.new()
	cmd_panel.add_child(cmd_vbox)

	hero_status_label = Label.new()
	hero_status_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	cmd_vbox.add_child(hero_status_label)

	command_label = Label.new()
	command_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	cmd_vbox.add_child(command_label)

	# Bottom-left TalentPicker
	var t_panel := PanelContainer.new()
	t_panel.name = "TalentPicker"
	t_panel.position = Vector2(14, 570)
	t_panel.size = Vector2(270, 215)
	add_child(t_panel)

	talent_box = VBoxContainer.new()
	t_panel.add_child(talent_box)

	talent_title = Label.new()
	talent_title.text = "Talents (Keys 1-3)"
	talent_box.add_child(talent_title)

	for i in range(3):
		var btn := Button.new()
		btn.visible = false
		var idx := i
		btn.pressed.connect(func() -> void: _on_talent_btn(idx))
		talent_box.add_child(btn)
		talent_buttons.append(btn)

	# Bottom-right Minimap
	var mm := MinimapCanvas.new()
	mm.sim_ref = sim
	mm.position = Vector2(1010, 620)
	mm.size = Vector2(256, 166)
	add_child(mm)
	minimap = mm


func _on_talent_btn(idx: int) -> void:
	if idx >= 0 and idx < _shown_talents.size() and _shown_tier > 0:
		talent_selected.emit(_shown_tier, str(_shown_talents[idx].get("id", "")))


func pick_talent_by_hotkey(idx: int) -> void:
	_on_talent_btn(idx)


func refresh() -> void:
	if sim == null:
		return
	var mins := int(sim.match_time) / 60
	var secs := int(sim.match_time) % 60
	var o_info := HosCombat.compute_level_info(sim.team_xp[0], sim.rules)
	var c_info := HosCombat.compute_level_info(sim.team_xp[1], sim.rules)
	top_label.text = "ORDER Lv %d (%d%%) | Kills %d  —  %02d:%02d  —  Kills %d | CHAOS Lv %d (%d%%)" % [
		sim.team_level[0], int(float(o_info["progress"]) * 100.0), sim.team_kills[0],
		mins, secs,
		sim.team_kills[1], sim.team_level[1], int(float(c_info["progress"]) * 100.0),
	]

	if sim.game_over:
		objective_label.text = "VICTORY: %s TEAM!" % ("ORDER" if sim.winner_team == 0 else "CHAOS")
	elif not sim.gates_open:
		objective_label.text = "Gates open in %.0fs | Wave every 30s" % maxf(0.0, 35.0 - sim.match_time)
	else:
		var ost := str(sim.objective.get("state", "idle"))
		if ost == "preview":
			objective_label.text = "SHRINE PREVIEW: Activates in %.0fs" % maxf(0.0, float(sim.objective["active_at"]) - sim.match_time)
		elif ost == "active":
			var p0 := int(float(sim.objective["progress"][0]) / maxf(float(sim.objective["capture_duration"]), 1.0) * 100.0)
			var p1 := int(float(sim.objective["progress"][1]) / maxf(float(sim.objective["capture_duration"]), 1.0) * 100.0)
			objective_label.text = "SHRINE ACTIVE! Order %d%% vs Chaos %d%%" % [p0, p1]
		else:
			objective_label.text = "Wave #%d | Scale Ticks: %d | Next Shrine Preview: %.0fs" % [
				sim.wave_counter, sim.scaling_ticks, maxf(0.0, float(sim.objective["next_preview_at"]) - sim.match_time)
			]

	if not sim.heroes.is_empty():
		var ph: Dictionary = sim.heroes[0]
		var state_tag := "DEAD (%.0fs)" % float(ph["respawn_timer"]) if not ph["alive"] else ("MOUNTED" if ph["mounted"] else "READY")
		hero_status_label.text = "%s (%s) | HP %.0f/%.0f (+%.0f Sh) | MP %.0f/%.0f | Fountain CD %.0fs | %s" % [
			ph["name"], ph["role"], float(ph["hp"]), float(ph["max_hp"]), float(ph["shield"]),
			float(ph["energy"]), float(ph["max_energy"]), float(ph["fountain_cd"]), state_tag
		]
		var cds: Dictionary = ph["ability_cds"]
		var r_txt := "LOCK(Lv10)" if not ph["heroic_unlocked"] else ("RDY" if float(cds["R"]) <= 0.0 else "%.1fs" % float(cds["R"]))
		command_label.text = "[Q] %s  [W] %s  [E] %s  [R] %s  [Z] Mount  [B] Hearth  [L] CamLock" % [
			"RDY" if float(cds["Q"]) <= 0.0 else "%.1fs" % float(cds["Q"]),
			"RDY" if float(cds["W"]) <= 0.0 else "%.1fs" % float(cds["W"]),
			"RDY" if float(cds["E"]) <= 0.0 else "%.1fs" % float(cds["E"]),
			r_txt,
		]

		# Update TalentPicker
		var unlocked := sim.get_unlocked_talent_tiers(ph)
		if unlocked.is_empty():
			_shown_tier = -1
			_shown_talents.clear()
			talent_title.text = "Talents: %d/7 picked" % ph["picked_talents"].size()
			for b in talent_buttons:
				b.visible = false
		else:
			var tier := unlocked[0]
			if tier != _shown_tier:
				_shown_tier = tier
				_shown_talents.clear()
				for t in ph["runtime"].get("talents", []):
					if int(t.get("tier", 0)) == tier:
						_shown_talents.append(t)
				talent_title.text = "UNLOCKED Tier %d (Press 1-%d)" % [tier, _shown_talents.size()]
				for i in range(talent_buttons.size()):
					if i < _shown_talents.size():
						talent_buttons[i].text = "[%d] %s" % [i + 1, str(_shown_talents[i].get("name", ""))]
						talent_buttons[i].visible = true
					else:
						talent_buttons[i].visible = false

	if minimap != null:
		minimap.queue_redraw()
