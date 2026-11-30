class_name HosHud
extends CanvasLayer

## MOBA HUD modeled on core.stormmod .StormLayout:
## - Top 5v5 PartyFrame (Team Levels, XP%, Kills, 10 Hero HP/Death badges, Objective Banner)
## - Top M5 Hero Switcher (F1-F6), Clean Zero-Bleed Reset (F9), Procedural SFX Mute (M), VFX Telemetry
## - Bottom CommandCard (Q/W/E/R/Z/B + Ping G)
## - Bottom-Left TalentPicker (Keys 1-3)
## - Center-Right DeathRecap (auto-shown while dead, top 3 damage sources in last 9.9s)
## - 5-Way Radial Ping Wheel (pingpanel.stormlayout: Alert / Danger / Retreat / Assist / OnMyWay)
## - Bottom-Right Live Minimap (lanes, structures, heroes, minions, objective, active pings)

signal talent_selected(tier: int, talent_id: String)
signal ping_requested(kind: String, world_xz: Vector2)
signal hero_switch_requested(hero_id: String)
signal clean_reset_requested()
signal mute_toggled()

const HERO_STRIP := [
	{ "id": "vanguard", "key": "F1", "short": "Vanguard" },
	{ "id": "ravager", "key": "F2", "short": "Ravager" },
	{ "id": "shadowblade", "key": "F3", "short": "Shadow" },
	{ "id": "arcanist", "key": "F4", "short": "Arcanist" },
	{ "id": "luminary", "key": "F5", "short": "Luminary" },
	{ "id": "aegis", "key": "F6", "short": "Aegis" },
]

var sim: HosMatchSim
var top_label: Label
var party_strip_label: Label
var objective_label: Label
var hero_status_label: Label
var command_label: Label
var hero_switch_buttons: Dictionary = {} # hero_id -> Button
var mute_button: Button
var vfx_status_label: Label
var talent_box: VBoxContainer
var talent_title: Label
var talent_buttons: Array[Button] = []
var death_recap_panel: PanelContainer
var death_recap_label: Label
var ping_wheel: Control
var ping_wheel_active: bool = false
var ping_wheel_center: Vector2 = Vector2.ZERO
var ping_wheel_world_xz: Vector2 = Vector2.ZERO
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

		for lane in sim_ref.bg.get("lanes", []):
			var wps: Array = lane.get("waypoints", [])
			for i in range(wps.size() - 1):
				var a: Vector2 = map_pt.call(Vector2(float(wps[i]["x"]), float(wps[i]["z"])))
				var c: Vector2 = map_pt.call(Vector2(float(wps[i + 1]["x"]), float(wps[i + 1]["z"])))
				draw_line(a, c, Color(0.25, 0.32, 0.42, 0.9), 2.0)

		var ost := str(sim_ref.objective.get("state", "idle"))
		var obj_col := Color(0.95, 0.80, 0.20, 0.95) if ost == "active" else (Color(0.95, 0.55, 0.20, 0.85) if ost == "preview" else Color(0.45, 0.45, 0.55, 0.6))
		draw_circle(map_pt.call(Vector2(sim_ref.objective.get("pos", Vector2.ZERO))), 5.5, obj_col)

		for st in sim_ref.structures:
			if not st["alive"]:
				continue
			var col := Color(0.25, 0.60, 1.0) if int(st["team"]) == 0 else Color(0.95, 0.30, 0.30)
			var r := 4.5 if str(st["kind"]) == "core" else (3.0 if str(st["kind"]) in ["fort", "keep"] else 2.0)
			draw_rect(Rect2(map_pt.call(Vector2(st["pos"])) - Vector2(r, r), Vector2(r * 2.0, r * 2.0)), col, true)

		for m in sim_ref.minions:
			if not m["alive"]:
				continue
			var mcol := Color(0.55, 0.80, 1.0, 0.8) if int(m["team"]) == 0 else Color(1.0, 0.55, 0.55, 0.8)
			var mr := 3.8 if str(m["kind"]) == "boss_pusher" else 1.5
			draw_circle(map_pt.call(Vector2(m["pos"])), mr, mcol)

		for h in sim_ref.heroes:
			if not h["alive"]:
				continue
			var hcol := Color(0.20, 0.95, 0.45) if bool(h["is_player"]) else (Color(0.20, 0.65, 1.0) if int(h["team"]) == 0 else Color(1.0, 0.25, 0.25))
			draw_circle(map_pt.call(Vector2(h["pos"])), 3.6 if bool(h["is_player"]) else 2.8, hcol)

		# Active Team Pings
		for pg in sim_ref.pings:
			var pt: Vector2 = map_pt.call(Vector2(pg["pos"]))
			var pulse := 4.0 + (4.0 - float(pg["rem"])) * 2.5
			draw_arc(pt, pulse, 0.0, TAU, 16, Color(1.0, 0.92, 0.30, clampf(float(pg["rem"]) / 4.0, 0.2, 1.0)), 2.0)


class PingWheelOverlay extends Control:
	var selected_kind: String = "Alert"

	func _draw() -> void:
		var c := size * 0.5
		draw_circle(c, 58.0, Color(0.06, 0.10, 0.16, 0.82))
		draw_arc(c, 58.0, 0.0, TAU, 32, Color(0.45, 0.72, 1.0, 0.9), 2.0)
		draw_arc(c, 20.0, 0.0, TAU, 20, Color(0.85, 0.92, 1.0, 0.75), 1.5)
		var dirs := {
			"Danger": Vector2(0, -38),
			"Retreat": Vector2(0, 38),
			"Assist": Vector2(-38, 0),
			"OnMyWay": Vector2(38, 0),
			"Alert": Vector2.ZERO,
		}
		for k in dirs.keys():
			var p: Vector2 = c + Vector2(dirs[k])
			var col := Color(1.0, 0.88, 0.25) if k == selected_kind else Color(0.65, 0.75, 0.88)
			draw_circle(p, 7.0 if k == selected_kind else 4.5, col)


func setup(p_sim: HosMatchSim) -> void:
	sim = p_sim

	# Top 5v5 PartyFrame bar
	var top_panel := PanelContainer.new()
	top_panel.position = Vector2(140, 8)
	top_panel.size = Vector2(1000, 78)
	add_child(top_panel)

	var top_vbox := VBoxContainer.new()
	top_panel.add_child(top_vbox)

	top_label = Label.new()
	top_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	top_vbox.add_child(top_label)

	party_strip_label = Label.new()
	party_strip_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	party_strip_label.add_theme_font_size_override("font_size", 12)
	top_vbox.add_child(party_strip_label)

	objective_label = Label.new()
	objective_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	objective_label.modulate = Color(1.0, 0.88, 0.42)
	top_vbox.add_child(objective_label)

	# M5 Hero Switcher + Clean Zero-Bleed Reset + Procedural Audio Bar
	var m5_panel := PanelContainer.new()
	m5_panel.name = "M5ControlBar"
	m5_panel.position = Vector2(140, 90)
	m5_panel.size = Vector2(1000, 36)
	add_child(m5_panel)

	var m5_hbox := HBoxContainer.new()
	m5_hbox.add_theme_constant_override("separation", 6)
	m5_panel.add_child(m5_hbox)

	for item in HERO_STRIP:
		var hid: String = str(item["id"])
		var hbtn := Button.new()
		hbtn.text = "%s:%s" % [str(item["key"]), str(item["short"])]
		hbtn.focus_mode = Control.FOCUS_NONE
		hbtn.add_theme_font_size_override("font_size", 12)
		hbtn.pressed.connect(func() -> void: hero_switch_requested.emit(hid))
		m5_hbox.add_child(hbtn)
		hero_switch_buttons[hid] = hbtn

	var reset_btn := Button.new()
	reset_btn.text = "[F9] Reset"
	reset_btn.focus_mode = Control.FOCUS_NONE
	reset_btn.add_theme_font_size_override("font_size", 12)
	reset_btn.pressed.connect(func() -> void: clean_reset_requested.emit())
	m5_hbox.add_child(reset_btn)

	mute_button = Button.new()
	mute_button.text = "[M] SFX:ON"
	mute_button.focus_mode = Control.FOCUS_NONE
	mute_button.add_theme_font_size_override("font_size", 12)
	mute_button.pressed.connect(func() -> void: mute_toggled.emit())
	m5_hbox.add_child(mute_button)

	vfx_status_label = Label.new()
	vfx_status_label.text = "S#0 | FX:0 P:0 | A:0"
	vfx_status_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vfx_status_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	vfx_status_label.add_theme_font_size_override("font_size", 12)
	vfx_status_label.modulate = Color(0.62, 0.90, 1.0)
	m5_hbox.add_child(vfx_status_label)

	# Bottom CommandCard
	var cmd_panel := PanelContainer.new()
	cmd_panel.position = Vector2(300, 704)
	cmd_panel.size = Vector2(680, 86)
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
		btn.focus_mode = Control.FOCUS_NONE
		var idx := i
		btn.pressed.connect(func() -> void: _on_talent_btn(idx))
		talent_box.add_child(btn)
		talent_buttons.append(btn)

	# Death Recap Panel (auto-shown while dead)
	death_recap_panel = PanelContainer.new()
	death_recap_panel.name = "DeathRecap"
	death_recap_panel.position = Vector2(450, 260)
	death_recap_panel.size = Vector2(380, 150)
	death_recap_panel.visible = false
	add_child(death_recap_panel)

	death_recap_label = Label.new()
	death_recap_label.autowrap_mode = TextServer.AUTOWRAP_WORD
	death_recap_panel.add_child(death_recap_label)

	# 5-Way Radial Ping Wheel
	var pw := PingWheelOverlay.new()
	pw.name = "PingWheel"
	pw.size = Vector2(130, 130)
	pw.visible = false
	add_child(pw)
	ping_wheel = pw

	# Bottom-right Minimap
	var mm := MinimapCanvas.new()
	mm.sim_ref = sim
	mm.position = Vector2(1010, 620)
	mm.size = Vector2(256, 166)
	add_child(mm)
	minimap = mm


func reset_ui_cache() -> void:
	_shown_tier = -1
	_shown_talents.clear()
	ping_wheel_active = false
	if ping_wheel != null:
		ping_wheel.visible = false
	if death_recap_panel != null:
		death_recap_panel.visible = false


func open_ping_wheel(screen_pos: Vector2, world_xz: Vector2) -> void:
	ping_wheel_active = true
	ping_wheel_center = screen_pos
	ping_wheel_world_xz = world_xz
	if ping_wheel != null:
		ping_wheel.position = screen_pos - ping_wheel.size * 0.5
		ping_wheel.visible = true
		(ping_wheel as PingWheelOverlay).selected_kind = "Alert"
		ping_wheel.queue_redraw()


func update_ping_wheel(mouse_pos: Vector2) -> String:
	if not ping_wheel_active:
		return "Alert"
	var d := mouse_pos - ping_wheel_center
	var kind := "Alert"
	if d.length() >= 22.0:
		if absf(d.x) > absf(d.y):
			kind = "OnMyWay" if d.x > 0.0 else "Assist"
		else:
			kind = "Retreat" if d.y > 0.0 else "Danger"
	if ping_wheel != null:
		(ping_wheel as PingWheelOverlay).selected_kind = kind
		ping_wheel.queue_redraw()
	return kind


func close_and_emit_ping(mouse_pos: Vector2) -> void:
	if not ping_wheel_active:
		return
	var kind := update_ping_wheel(mouse_pos)
	ping_wheel_active = false
	if ping_wheel != null:
		ping_wheel.visible = false
	ping_requested.emit(kind, ping_wheel_world_xz)


func _on_talent_btn(idx: int) -> void:
	if idx >= 0 and idx < _shown_talents.size() and _shown_tier > 0:
		talent_selected.emit(_shown_tier, str(_shown_talents[idx].get("id", "")))


func pick_talent_by_hotkey(idx: int) -> void:
	_on_talent_btn(idx)


func refresh(vfx_diag: Dictionary = {}, sound_on: bool = true) -> void:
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

	# 5v5 Hero Strip
	var o_badges: Array[String] = []
	var c_badges: Array[String] = []
	for h in sim.heroes:
		var nm := str(h["name"]).left(4)
		var st_s := ("%d%%" % int(float(h["hp"]) / maxf(float(h["max_hp"]), 1.0) * 100.0)) if h["alive"] else ("DEAD %.0fs" % float(h["respawn_timer"]))
		var tag := "%s:%s" % [nm, st_s]
		if int(h["team"]) == 0:
			o_badges.append(tag)
		else:
			c_badges.append(tag)
	party_strip_label.text = "  ".join(o_badges) + "   |   " + "  ".join(c_badges)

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

	# Update M5 toolbar highlight, mute button, and VFX telemetry
	var cur_hid := str(sim.heroes[0]["hero_id"]) if not sim.heroes.is_empty() else ""
	for hid in hero_switch_buttons.keys():
		var b: Button = hero_switch_buttons[hid]
		b.modulate = Color(0.45, 1.0, 0.65) if hid == cur_hid else Color(0.85, 0.90, 0.98)
	if mute_button != null:
		mute_button.text = "[M] SFX:ON" if sound_on else "[M] SFX:OFF"
		mute_button.modulate = Color(0.55, 0.95, 1.0) if sound_on else Color(1.0, 0.55, 0.50)
	if vfx_status_label != null and not vfx_diag.is_empty():
		vfx_status_label.text = "S#%d | FX:%d P:%d | A:%d" % [
			int(vfx_diag.get("session_id", 0)),
			int(vfx_diag.get("active_effects", 0)),
			int(vfx_diag.get("visible_mm_particles", 0)),
			int(vfx_diag.get("active_voices", 0)),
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
		command_label.text = "[Q] %s  [W] %s  [E] %s  [R] %s  [Z] Mount  [B] Hearth  [G] Ping  [L] Cam" % [
			"RDY" if float(cds["Q"]) <= 0.0 else "%.1fs" % float(cds["Q"]),
			"RDY" if float(cds["W"]) <= 0.0 else "%.1fs" % float(cds["W"]),
			"RDY" if float(cds["E"]) <= 0.0 else "%.1fs" % float(cds["E"]),
			r_txt,
		]

		# Death Recap overlay (last 9.9s damage breakdown)
		if not ph["alive"]:
			death_recap_panel.visible = true
			var by_src := {}
			var total_d := 0.0
			for rec in ph.get("last_death_recap", []):
				var s := str(rec["source"])
				by_src[s] = float(by_src.get(s, 0.0)) + float(rec["amount"])
				total_d += float(rec["amount"])
			var lines: Array[String] = ["DEATH RECAP (Last 9.9s | Respawn %.0fs)" % float(ph["respawn_timer"])]
			for s in by_src.keys():
				lines.append("  - %s: %.0f dmg (%.0f%%)" % [s, float(by_src[s]), (float(by_src[s]) / maxf(total_d, 1.0)) * 100.0])
			death_recap_label.text = "\n".join(lines)
		else:
			death_recap_panel.visible = false

		# TalentPicker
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
