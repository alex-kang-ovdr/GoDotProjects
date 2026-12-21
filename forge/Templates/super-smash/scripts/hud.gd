extends CanvasLayer

# Esports-style Smash HUD + collapsible MotionStudio Live Inspector (G).

signal toggle_nm_pressed(enabled: bool)
signal toggle_kawaii_pressed(enabled: bool)
signal toggle_ezcloth_pressed(enabled: bool)
signal tuning_changed(key: String, value: float)
signal mode_switch_pressed
signal weapon_cycle_pressed
signal rematch_pressed

var _cards_box: HBoxContainer
var _card_refs: Array[Dictionary] = []
var _clock_label: Label
var _mode_label: Label
var _banner_label: Label
var _banner_timer := 0.0
var _combo_label: Label

var _inspector_panel: PanelContainer
var _inspector_open := false
var _providers_label: Label
var _telemetry_label: Label
var _history_label: Label
var _nm_check: CheckBox
var _kawaii_check: CheckBox
var _ezcloth_check: CheckBox

func _ready() -> void:
	_build_top_bar()
	_build_banner()
	_build_bottom_cards()
	_build_footer()
	_build_inspector()

func _build_top_bar() -> void:
	var bar := PanelContainer.new()
	bar.anchor_left = 0.5
	bar.anchor_right = 0.5
	bar.offset_left = -210.0
	bar.offset_right = 210.0
	bar.offset_top = 12.0
	bar.offset_bottom = 66.0
	bar.add_theme_stylebox_override("panel", _box_style(Color(0.05, 0.08, 0.14, 0.84), Color("38bdf8"), 1, 10))
	add_child(bar)

	var h := HBoxContainer.new()
	h.alignment = BoxContainer.ALIGNMENT_CENTER
	h.add_theme_constant_override("separation", 20)
	bar.add_child(h)

	_mode_label = _label("4P BRAWL", 14, Color("fbbf24"))
	h.add_child(_mode_label)

	_clock_label = _label("03:00", 24, Color("f8fafc"))
	h.add_child(_clock_label)

	var brand := _label("OVER SMASH × MS", 12, Color("7dd3fc"))
	h.add_child(brand)

	# Quick action chips at top-left
	var chips := HBoxContainer.new()
	chips.position = Vector2(14.0, 14.0)
	chips.add_theme_constant_override("separation", 8)
	add_child(chips)

	var btn_mode := _chip_button("F1 Mode")
	btn_mode.pressed.connect(func(): mode_switch_pressed.emit())
	chips.add_child(btn_mode)

	var btn_wpn := _chip_button("Tab Weapon")
	btn_wpn.pressed.connect(func(): weapon_cycle_pressed.emit())
	chips.add_child(btn_wpn)

	var btn_ms := _chip_button("G MotionStudio")
	btn_ms.pressed.connect(toggle_inspector)
	chips.add_child(btn_ms)

	var btn_re := _chip_button("R Rematch")
	btn_re.pressed.connect(func(): rematch_pressed.emit())
	chips.add_child(btn_re)

func _build_banner() -> void:
	_banner_label = _label("", 44, Color("fde047"))
	_banner_label.anchor_left = 0.5
	_banner_label.anchor_right = 0.5
	_banner_label.offset_left = -360.0
	_banner_label.offset_right = 360.0
	_banner_label.offset_top = 112.0
	_banner_label.offset_bottom = 176.0
	_banner_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_banner_label.add_theme_color_override("font_outline_color", Color(0.02, 0.04, 0.09, 0.95))
	_banner_label.add_theme_constant_override("outline_size", 8)
	add_child(_banner_label)

	_combo_label = _label("", 24, Color("38bdf8"))
	_combo_label.position = Vector2(22.0, 74.0)
	_combo_label.add_theme_color_override("font_outline_color", Color(0.02, 0.04, 0.09, 0.9))
	_combo_label.add_theme_constant_override("outline_size", 5)
	add_child(_combo_label)

func _build_bottom_cards() -> void:
	_cards_box = HBoxContainer.new()
	_cards_box.anchor_left = 0.5
	_cards_box.anchor_right = 0.5
	_cards_box.anchor_top = 1.0
	_cards_box.anchor_bottom = 1.0
	_cards_box.offset_left = -560.0
	_cards_box.offset_right = 560.0
	_cards_box.offset_top = -142.0
	_cards_box.offset_bottom = -34.0
	_cards_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_cards_box.add_theme_constant_override("separation", 14)
	add_child(_cards_box)

func _build_footer() -> void:
	var f := _label(
		"A/D Move  ·  W/Space 2x Jump  ·  S Drop  ·  J/LMB Combo  ·  K/RMB Heavy  ·  O Float  ·  L/Shift Dodge  ·  U/E Guard/Parry  ·  I/F Ult  ·  N NM  ·  B Kawaii  ·  C ezCloth  ·  G Inspector",
		11,
		Color("cbd5e1")
	)
	f.anchor_left = 0.5
	f.anchor_right = 0.5
	f.anchor_top = 1.0
	f.anchor_bottom = 1.0
	f.offset_left = -680.0
	f.offset_right = 680.0
	f.offset_top = -24.0
	f.offset_bottom = -6.0
	f.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(f)

func _build_inspector() -> void:
	_inspector_panel = PanelContainer.new()
	_inspector_panel.anchor_left = 1.0
	_inspector_panel.anchor_right = 1.0
	_inspector_panel.offset_left = -336.0
	_inspector_panel.offset_right = -14.0
	_inspector_panel.offset_top = 14.0
	_inspector_panel.offset_bottom = 446.0
	_inspector_panel.add_theme_stylebox_override("panel", _box_style(Color(0.05, 0.08, 0.14, 0.90), Color("38bdf8"), 1, 10))
	_inspector_panel.visible = false
	add_child(_inspector_panel)

	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 6)
	_inspector_panel.add_child(v)

	v.add_child(_label("MOTION STUDIO LIVE INSPECTOR", 13, Color("7dd3fc")))
	_providers_label = _label("Providers: ...", 11, Color("68edb9"))
	_providers_label.autowrap_mode = TextServer.AUTOWRAP_WORD
	v.add_child(_providers_label)

	var toggles := HBoxContainer.new()
	toggles.add_theme_constant_override("separation", 10)
	v.add_child(toggles)

	_nm_check = CheckBox.new()
	_nm_check.text = "NM"
	_nm_check.button_pressed = true
	_nm_check.toggled.connect(func(on): toggle_nm_pressed.emit(on))
	toggles.add_child(_nm_check)

	_kawaii_check = CheckBox.new()
	_kawaii_check.text = "Kawaii"
	_kawaii_check.button_pressed = true
	_kawaii_check.toggled.connect(func(on): toggle_kawaii_pressed.emit(on))
	toggles.add_child(_kawaii_check)

	_ezcloth_check = CheckBox.new()
	_ezcloth_check.text = "ezCloth"
	_ezcloth_check.button_pressed = true
	_ezcloth_check.toggled.connect(func(on): toggle_ezcloth_pressed.emit(on))
	toggles.add_child(_ezcloth_check)

	_telemetry_label = _label("State: -", 11, Color("f1f5f9"))
	_telemetry_label.autowrap_mode = TextServer.AUTOWRAP_WORD
	v.add_child(_telemetry_label)

	v.add_child(_label("LIVE TUNING", 11, Color("fbbf24")))
	v.add_child(_slider_row("Anim Speed", 0.5, 1.8, 1.0, "anim_speed"))
	v.add_child(_slider_row("Blend Scale", 0.3, 2.0, 1.0, "blend_scale"))
	v.add_child(_slider_row("Parry Window", 0.08, 0.32, 0.16, "parry_window"))

	v.add_child(_label("GRAPH HISTORY", 11, Color("94a3b8")))
	_history_label = _label("-", 10, Color("cbd5e1"))
	_history_label.autowrap_mode = TextServer.AUTOWRAP_WORD
	v.add_child(_history_label)

func _slider_row(title: String, lo: float, hi: float, val: float, key: String) -> Control:
	var row := VBoxContainer.new()
	var lbl := _label("%s: %.2f" % [title, val], 10, Color("e2e8f0"))
	var sl := HSlider.new()
	sl.min_value = lo
	sl.max_value = hi
	sl.step = 0.02
	sl.value = val
	sl.value_changed.connect(func(v):
		lbl.text = "%s: %.2f" % [title, v]
		tuning_changed.emit(key, float(v))
	)
	row.add_child(lbl)
	row.add_child(sl)
	return row

func toggle_inspector() -> void:
	set_inspector_open(not _inspector_open)

func set_inspector_open(open: bool) -> void:
	_inspector_open = open
	_inspector_panel.visible = open

func set_toggles(nm_on: bool, kawaii_on: bool, ez_on: bool) -> void:
	_nm_check.set_pressed_no_signal(nm_on)
	_kawaii_check.set_pressed_no_signal(kawaii_on)
	_ezcloth_check.set_pressed_no_signal(ez_on)

func set_providers_text(txt: String) -> void:
	_providers_label.text = txt

func show_banner(txt: String, duration := 1.15) -> void:
	_banner_label.text = txt
	_banner_timer = duration

func setup_cards(fighters: Array[Dictionary]) -> void:
	for c in _cards_box.get_children():
		c.queue_free()
	_card_refs.clear()

	for f in fighters:
		var col: Color = f.color
		var panel := PanelContainer.new()
		panel.custom_minimum_size = Vector2(240.0, 96.0)
		panel.add_theme_stylebox_override("panel", _box_style(Color(0.05, 0.08, 0.14, 0.86), col, 2, 10))
		_cards_box.add_child(panel)

		var v := VBoxContainer.new()
		v.add_theme_constant_override("separation", 4)
		panel.add_child(v)

		var head := HBoxContainer.new()
		v.add_child(head)
		var tag := "P1 " if bool(f.is_player) else ("LAB " if bool(f.is_lab_dummy) else "CPU ")
		var name_lbl := _label(tag + str(f.name), 13, col.lightened(0.25))
		name_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		head.add_child(name_lbl)
		var ko_lbl := _label("KO 0", 12, Color("fbbf24"))
		head.add_child(ko_lbl)

		var hp_bar := _bar(col, Color("1e293b"), 100.0)
		v.add_child(hp_bar)

		var bars2 := HBoxContainer.new()
		bars2.add_theme_constant_override("separation", 6)
		v.add_child(bars2)
		var guard_bar := _bar(Color("68edb9"), Color("1e293b"), 40.0)
		guard_bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		guard_bar.custom_minimum_size = Vector2(0.0, 8.0)
		bars2.add_child(guard_bar)
		var ult_bar := _bar(Color("fbbf24"), Color("1e293b"), 100.0)
		ult_bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		ult_bar.custom_minimum_size = Vector2(0.0, 8.0)
		bars2.add_child(ult_bar)

		var meta := _label("Katana  ·  ULT 0%", 11, Color("cbd5e1"))
		v.add_child(meta)

		_card_refs.append({
			"hp": hp_bar,
			"guard": guard_bar,
			"ult": ult_bar,
			"ko": ko_lbl,
			"meta": meta,
		})

func sync(sim_mode: String, round_time: float, match_state: String, intro_t: float, fighters: Array[Dictionary], p1_telemetry: Dictionary, dt: float) -> void:
	if _card_refs.size() != fighters.size():
		setup_cards(fighters)

	var m_label := "4P BRAWL" if sim_mode == "brawl" else ("1v1 DUEL" if sim_mode == "duel" else "NM IMPACT LAB")
	_mode_label.text = m_label
	var secs := int(maxf(0.0, ceilf(round_time)))
	_clock_label.text = "%02d:%02d" % [secs / 60, secs % 60]

	if _banner_timer > 0.0:
		_banner_timer = maxf(0.0, _banner_timer - dt)
		if _banner_timer <= 0.0:
			_banner_label.text = ""
	elif match_state == "intro":
		var n := int(ceilf(intro_t))
		_banner_label.text = str(n) if n > 0 else "SMASH!"

	var p1_combo := int(fighters[0].combo_count) if not fighters.is_empty() else 0
	_combo_label.text = "%d HIT COMBO" % p1_combo if p1_combo >= 2 else ""

	for i in fighters.size():
		var f: Dictionary = fighters[i]
		var r: Dictionary = _card_refs[i]
		(r.hp as ProgressBar).value = float(f.hp)
		(r.guard as ProgressBar).value = float(f.guard_meter)
		(r.ult as ProgressBar).value = float(f.ult)
		(r.ko as Label).text = "KO %d" % int(f.kos)
		var el_txt := ""
		if str(f.element) != "":
			el_txt = " [%s]" % str(f.element).to_upper()
		elif float(f.guard_break_timer) > 0.0:
			el_txt = " [BREAK!]"
		elif float(f.frost_timer) > 0.0:
			el_txt = " [FROZEN]"
		(r.meta as Label).text = "%s%s  ·  HP %d  ·  ULT %d%%" % [str(f.weapon), el_txt, int(ceilf(float(f.hp))), int(float(f.ult))]

	if _inspector_open and not p1_telemetry.is_empty():
		_telemetry_label.text = (
			"Action: %s\nDuelImpact: %s  |  KatanaEcho: %s\nNM Phase: %s  |  Peak: %.3f rad\nFoot L/R: %s / %s  |  Step: %.2fm\nezCloth: %s" % [
				str(p1_telemetry.get("state", "Idle")),
				str(p1_telemetry.get("duel_state", "Idle")),
				str(p1_telemetry.get("katana_state", "Recover")),
				str(p1_telemetry.get("nm_phase", "Idle")),
				float(p1_telemetry.get("nm_peak_rad", 0.0)),
				"GND" if bool(p1_telemetry.get("left_contact", false)) else "AIR",
				"GND" if bool(p1_telemetry.get("right_contact", false)) else "AIR",
				float(p1_telemetry.get("nm_step_m", 0.0)),
				"Native GDExt" if bool(p1_telemetry.get("ez_native", false)) else "GDScript Phase P",
			]
		)
		var hist: PackedStringArray = p1_telemetry.get("history", PackedStringArray())
		_history_label.text = " -> ".join(hist)

static func _label(txt: String, size: int, col: Color) -> Label:
	var l := Label.new()
	l.text = txt
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", col)
	return l

static func _chip_button(txt: String) -> Button:
	var b := Button.new()
	b.text = txt
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", 11)
	b.add_theme_stylebox_override("normal", _box_style(Color(0.08, 0.12, 0.21, 0.88), Color("475569"), 1, 6))
	return b

static func _bar(fill: Color, bg: Color, max_v: float) -> ProgressBar:
	var p := ProgressBar.new()
	p.show_percentage = false
	p.max_value = max_v
	p.value = max_v
	p.custom_minimum_size = Vector2(0.0, 12.0)
	var bgs := StyleBoxFlat.new()
	bgs.bg_color = bg
	bgs.set_corner_radius_all(4)
	var fs := StyleBoxFlat.new()
	fs.bg_color = fill
	fs.set_corner_radius_all(4)
	p.add_theme_stylebox_override("background", bgs)
	p.add_theme_stylebox_override("fill", fs)
	return p

static func _box_style(bg: Color, border: Color, bw: int, radius: int) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(bw)
	s.set_corner_radius_all(radius)
	s.content_margin_left = 10
	s.content_margin_right = 10
	s.content_margin_top = 8
	s.content_margin_bottom = 8
	return s
