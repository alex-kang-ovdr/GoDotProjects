extends VBoxContainer

## Interactive Weapon Roster ("무기 목록표") with live GPU firing demo & real-time parameter tuning.

const AssetLoader := preload("res://sim/asset_loader.gd")
const CombatSystems := preload("res://sim/combat_systems.gd")
const ShipDesign := preload("res://sim/ship_design.gd")
const DemoArena := preload("res://ui/weapon_demo_arena.gd")
const KineticScroll := preload("res://ui/kinetic_scroll.gd")
const SfxBank := preload("res://sim/sfx.gd")

var lab
var sfx
var roster: Array[Dictionary] = []
var visible_roster: Array[Dictionary] = []
var selected_entry: Dictionary = {}
var current_params: Dictionary = {}
var _syncing_sliders := false

var category_picker := OptionButton.new()
var search_box := LineEdit.new()
var weapon_list := ItemList.new()
var roster_summary: Label
var header_title: Label
var telemetry_label: Label
var arena
var play_button: Button
var shield_button: Button
var move_button: Button
var overclock_button: Button
var tractor_mode_button: Button
var apply_button: Button
var sliders: Dictionary = {}
var slider_labels: Dictionary = {}


func build(host) -> void:
	lab = host
	sfx = SfxBank.new()
	add_child(sfx)
	size_flags_vertical = Control.SIZE_EXPAND_FILL
	add_theme_constant_override("separation", 10)
	_build_roster_data()

	var top := HBoxContainer.new()
	add_child(top)
	header_title = lab.label("무기 목록표 · 실시간 데모 시연", 24, lab.WHITE)
	top.add_child(header_title)
	top.add_spacer(false)
	telemetry_label = lab.label("", 14, lab.GREEN)
	top.add_child(telemetry_label)

	var body := HBoxContainer.new()
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 12)
	add_child(body)

	# Left column: Weapon Roster
	var left: VBoxContainer = lab.panel_column(body)
	left.get_parent().custom_minimum_size.x = 305
	left.get_parent().size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	var filter_row := HBoxContainer.new()
	left.add_child(filter_row)
	for cat in [["all", "전체 (19)"], ["energy", "전력 · 빔"], ["ballistic", "탄도"], ["missile", "미사일 · 특수"], ["utility", "방어 · 유틸"]]:
		category_picker.add_item(cat[1])
		category_picker.set_item_metadata(category_picker.item_count - 1, cat[0])
	category_picker.item_selected.connect(func(_idx: int): _refresh_list())
	filter_row.add_child(category_picker)
	search_box.placeholder_text = "무기 검색"
	search_box.clear_button_enabled = true
	search_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	search_box.text_changed.connect(func(_t: String): _refresh_list())
	filter_row.add_child(search_box)

	weapon_list.size_flags_vertical = Control.SIZE_EXPAND_FILL
	weapon_list.fixed_icon_size = Vector2i(26, 26)
	weapon_list.add_theme_constant_override("v_separation", 4)
	weapon_list.item_selected.connect(_on_weapon_selected)
	left.add_child(weapon_list)
	KineticScroll.attach(weapon_list)

	roster_summary = lab.label("", 12, lab.SOFT)
	roster_summary.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	left.add_child(roster_summary)

	# Right column: Live Demo Arena + Parameter Controls
	var right: VBoxContainer = lab.panel_column(body)
	right.add_theme_constant_override("separation", 8)
	arena = DemoArena.new()
	arena.sfx = sfx
	arena.size_flags_vertical = Control.SIZE_EXPAND_FILL
	right.add_child(arena)

	var controls := HBoxContainer.new()
	controls.add_theme_constant_override("separation", 6)
	right.add_child(controls)
	play_button = _mini_btn("시연 정지", _toggle_play)
	controls.add_child(play_button)
	controls.add_child(_mini_btn("단발 발사", func(): arena.fire_once()))
	shield_button = _mini_btn("표적 방어막 켬", _toggle_shield)
	controls.add_child(shield_button)
	move_button = _mini_btn("표적 이동 끔", _toggle_move)
	controls.add_child(move_button)
	overclock_button = _mini_btn("오버클럭 끔", _toggle_overclock)
	controls.add_child(overclock_button)
	tractor_mode_button = _mini_btn("트랙터: 인력", _cycle_demo_tractor_mode)
	tractor_mode_button.visible = false
	controls.add_child(tractor_mode_button)
	controls.add_child(_mini_btn("표적 초기화", func(): arena.reset_demo()))
	controls.add_spacer(false)
	controls.add_child(_mini_btn("기본값 복원", _reset_current_params))
	apply_button = _mini_btn("전투에 적용", _apply_to_battle)
	apply_button.add_theme_stylebox_override("normal", lab.box(Color("#153d34"), lab.GREEN, 6))
	controls.add_child(apply_button)

	right.add_child(HSeparator.new())
	var tune_head := HBoxContainer.new()
	right.add_child(tune_head)
	tune_head.add_child(lab.label("설정값 조정", 15, lab.GOLD))
	tune_head.add_spacer(false)
	tune_head.add_child(lab.label("설정값을 조정하면 데모 시연에 바로 적용됩니다.", 12, lab.SOFT))

	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 18)
	grid.add_theme_constant_override("v_separation", 4)
	right.add_child(grid)

	var specs := [
		["damage", "공격력", 100.0, 8000.0, 25.0, "%.0f"],
		["fire_interval", "발사 간격", 0.06, 4.0, 0.02, "%.2f 초"],
		["projectile_speed", "탄속", 60.0, 1200.0, 10.0, "%.0f m/s"],
		["range", "사거리", 60.0, 500.0, 5.0, "%.0f m"],
		["aoe_radius", "광역 반경", 0.0, 14.0, 0.2, "%.1f m"],
		["penetration", "장갑 돌파력", 0.0, 30.0, 0.5, "%.1f"],
		["shield_damage_mult", "방어막 배수", 0.5, 6.0, 0.1, "%.1f×"],
		["ignite_intensity", "화재 강도", 0.0, 1.0, 0.05, "%.2f"],
		["target_distance", "표적 거리", 45.0, 360.0, 5.0, "%.0f m"],
	]
	for sp: Array in specs:
		var key: String = str(sp[0])
		var row := HBoxContainer.new()
		row.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_theme_constant_override("separation", 8)
		var nm: Label = lab.label(str(sp[1]), 13, lab.WHITE)
		nm.custom_minimum_size.x = 76
		row.add_child(nm)
		var sl := HSlider.new()
		sl.min_value = float(sp[2])
		sl.max_value = float(sp[3])
		sl.step = float(sp[4])
		sl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		sl.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		sl.value_changed.connect(_on_slider_changed.bind(key, str(sp[5])))
		row.add_child(sl)
		var vl: Label = lab.label("", 12, lab.GREEN)
		vl.custom_minimum_size.x = 68
		vl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		row.add_child(vl)
		grid.add_child(row)
		sliders[key] = sl
		slider_labels[key] = vl

	_refresh_list()


func _mini_btn(caption: String, action: Callable) -> Button:
	var b: Button = lab.button(caption, action)
	b.focus_mode = Control.FOCUS_NONE
	b.add_theme_font_size_override("font_size", 12)
	b.add_theme_stylebox_override("normal", lab.box(lab.SURFACE, lab.EDGE, 6))
	b.add_theme_stylebox_override("hover", lab.box(Color("#213947"), lab.SOFT, 6))
	b.add_theme_stylebox_override("pressed", lab.box(Color("#20483e"), lab.GREEN, 6))
	return b


func _build_roster_data() -> void:
	roster.clear()
	var design := ShipDesign.new()
	var defs: Dictionary = design.by_id
	var mech: Dictionary = CombatSystems.get_dll_mechanics()
	var recoil_cfg: Dictionary = mech.get("weapon_recoil", {})
	var items := [
		{"id": CombatSystems.LASER_SMALL, "name": "소형 레이저", "cat": "energy", "demo_kind": "laser", "role": "전력 · 표준"},
		{"id": CombatSystems.LASER_LARGE, "name": "대형 레이저", "cat": "energy", "demo_kind": "heavy_laser", "role": "전력 · 중화기"},
		{"id": CombatSystems.DISRUPTOR, "name": "교란기", "cat": "energy", "demo_kind": "disruptor", "role": "방어막 3배 · 방전"},
		{"id": CombatSystems.ION_BEAM, "name": "이온 빔 방출기", "cat": "energy", "demo_kind": "ion", "role": "연속 빔 · 화재"},
		{"id": CombatSystems.RESONANCE_LANCE, "name": "열공명 랜스", "cat": "energy", "demo_kind": "resonance", "role": "고열 연속 빔"},
		{"id": CombatSystems.CANNON_MED, "name": "중형 캐논", "cat": "ballistic", "demo_kind": "cannon", "role": "탄도 · 돌파 5"},
		{"id": CombatSystems.CANNON_LARGE, "name": "대형 캐논", "cat": "ballistic", "demo_kind": "cannon_large", "role": "탄도 · 돌파 7"},
		{"id": CombatSystems.CANNON_DECK, "name": "갑판포", "cat": "ballistic", "demo_kind": "cannon_deck", "role": "270° · 광역 · 돌파 9"},
		{"id": CombatSystems.CHAINGUN, "name": "체인건", "cat": "ballistic", "demo_kind": "chaingun", "role": "고속 연사 가속"},
		{"id": CombatSystems.RAILGUN_LAUNCHER, "name": "모듈식 레일건", "cat": "ballistic", "demo_kind": "railgun", "role": "초고속 · 돌파 15"},
		{"id": CombatSystems.FLAK_CANNON, "name": "플랙 대공포", "cat": "ballistic", "demo_kind": "flak", "role": "탄도 · 대공 요격"},
		{"id": CombatSystems.MISSILE_LAUNCHER, "name": "고폭 미사일 (HE)", "cat": "missile", "demo_kind": "missile", "role": "유도 · 가속 · 광역"},
		{"id": CombatSystems.MISSILE_LAUNCHER, "name": "EMP 미사일", "cat": "missile", "demo_kind": "missile_emp", "role": "유도 · 방어막 5배"},
		{"id": CombatSystems.MISSILE_LAUNCHER, "name": "핵 미사일", "cat": "missile", "demo_kind": "missile_nuke", "role": "유도 · 초광역 폭발"},
		{"id": CombatSystems.MISSILE_LAUNCHER, "name": "열탄두 미사일", "cat": "missile", "demo_kind": "missile_thermal", "role": "유도 · 고열 · 화재"},
		{"id": CombatSystems.MISSILE_LAUNCHER, "name": "기뢰 발사기", "cat": "missile", "demo_kind": "mine", "role": "근접 기폭 · 파편 16발"},
		{"id": CombatSystems.POINT_DEFENSE, "name": "대공 포탑 (PD)", "cat": "utility", "demo_kind": "pd", "role": "자동 미사일 요격"},
		{"id": CombatSystems.TRACTOR_BEAM, "name": "트랙터 빔", "cat": "utility", "demo_kind": "tractor", "role": "적함 제어 · 인력 빔"},
		{"id": CombatSystems.MINING_LASER, "name": "채굴 레이저", "cat": "utility", "demo_kind": "mining", "role": "소행성 채굴 빔"},
	]
	for it: Dictionary in items:
		var pid := str(it.id)
		var dk := str(it.demo_kind)
		var row: Dictionary = defs.get(pid, {})
		var st: Dictionary = row.get("stats", {})
		var base := {
			"damage": float(st.get("beam_dps", st.get("damage", st.get("pd_damage", 500.0)))),
			"fire_interval": float(st.get("fire_interval", st.get("pd_fire_interval", 0.9))),
			"projectile_speed": float(st.get("projectile_speed", 360.0)),
			"range": float(st.get("range", st.get("pd_range", st.get("tractor_range", 240.0)))),
			"aoe_radius": float(st.get("aoe_radius", 0.0)),
			"penetration": CombatSystems.projectile_penetration(dk),
			"shield_damage_mult": float(st.get("shield_damage_mult", 1.0)),
			"ignite_intensity": float(st.get("ignite_intensity", 0.0)),
			"firing_arc_deg": float(st.get("firing_arc_deg", 120.0)),
			"recoil": float(recoil_cfg.get(dk, 8.0)),
			"target_distance": 150.0,
		}
		if dk in ["missile", "missile_emp", "missile_nuke", "missile_thermal", "mine"]:
			var mode := "he" if dk == "missile" else dk.trim_prefix("missile_")
			var wh := CombatSystems.missile_warhead_profile(mode)
			base.damage = float(wh.damage)
			base.projectile_speed = float(wh.speed)
			base.range = float(wh.range)
			base.aoe_radius = float(wh.aoe_radius)
			base.shield_damage_mult = float(wh.shield_damage_mult)
			base.ignite_intensity = float(wh.ignite)
			base.target_distance = 115.0 if dk == "mine" else 165.0
		elif dk == "pd":
			base.damage = float(st.get("pd_damage", 140.0))
			base.fire_interval = float(st.get("pd_fire_interval", 0.18))
			base.range = 150.0
			base.target_distance = 135.0
		elif dk == "tractor":
			base.damage = 450.0
			base.range = float(st.get("tractor_range", 300.0))
			base.target_distance = 175.0
		elif dk == "mining":
			base.damage = float(st.get("beam_dps", 1400.0))
			base.range = float(st.get("range", 180.0))
			base.target_distance = 125.0
		var entry: Dictionary = it.duplicate(true)
		entry["defaults"] = base
		roster.append(entry)


func _refresh_list() -> void:
	var sel_cat := str(category_picker.get_item_metadata(category_picker.selected)) if category_picker.selected >= 0 else "all"
	var q := search_box.text.strip_edges().to_lower()
	weapon_list.clear()
	visible_roster.clear()
	for entry in roster:
		if sel_cat != "all" and str(entry.cat) != sel_cat:
			continue
		if not q.is_empty() and not (q in str(entry.name).to_lower() or q in str(entry.id).to_lower() or q in str(entry.role).to_lower()):
			continue
		visible_roster.append(entry)
		var base: Dictionary = entry.defaults
		var dps := float(base.damage) if str(entry.demo_kind) in ["ion", "resonance", "mining"] else (float(base.damage) / maxf(0.05, float(base.fire_interval)))
		var mark := " ★" if not CombatSystems.get_weapon_override(str(entry.id)).is_empty() else ""
		var label_txt := "%s%s  (%d DPS)" % [str(entry.name), mark, roundi(dps)]
		var idx := weapon_list.add_item(label_txt)
		var icon: Texture2D = AssetLoader.get_part_texture(str(entry.id), "cutaway")
		if icon != null:
			weapon_list.set_item_icon(idx, icon)
	if not visible_roster.is_empty():
		var choose_idx := 0
		if not selected_entry.is_empty():
			for i in visible_roster.size():
				if str(visible_roster[i].demo_kind) == str(selected_entry.demo_kind):
					choose_idx = i
					break
		weapon_list.select(choose_idx)
		_on_weapon_selected(choose_idx)


func refresh_visuals() -> void:
	for i in visible_roster.size():
		var icon: Texture2D = AssetLoader.get_part_texture(str(visible_roster[i].id), "cutaway")
		if icon != null:
			weapon_list.set_item_icon(i, icon)
	if arena != null:
		arena.queue_redraw()


func _on_weapon_selected(index: int) -> void:
	if index < 0 or index >= visible_roster.size():
		return
	selected_entry = visible_roster[index]
	var base: Dictionary = selected_entry.defaults.duplicate(true)
	var ov := CombatSystems.get_weapon_override(str(selected_entry.id))
	var dk := str(selected_entry.demo_kind)
	if not ov.is_empty() and (str(ov.get("_demo_kind", dk)) == dk or not ov.has("_demo_kind")):
		for k in ov:
			if base.has(k):
				base[k] = ov[k]
		if ov.has("beam_dps"):
			base["damage"] = ov["beam_dps"]
		if ov.has("pd_damage"):
			base["damage"] = ov["pd_damage"]
		if ov.has("pd_fire_interval"):
			base["fire_interval"] = ov["pd_fire_interval"]
		if ov.has("pd_range"):
			base["range"] = ov["pd_range"]
		if ov.has("tractor_range"):
			base["range"] = ov["tractor_range"]
	current_params = base
	if tractor_mode_button != null:
		tractor_mode_button.visible = (dk == "tractor")
	_sync_sliders_from_params()
	arena.configure(selected_entry, current_params)
	_update_summary()


func _sync_sliders_from_params() -> void:
	_syncing_sliders = true
	var formats := {
		"damage": "%.0f", "fire_interval": "%.2f 초", "projectile_speed": "%.0f m/s",
		"range": "%.0f m", "aoe_radius": "%.1f m", "penetration": "%.1f",
		"shield_damage_mult": "%.1f×", "ignite_intensity": "%.2f", "target_distance": "%.0f m",
	}
	for key in sliders:
		var sl: HSlider = sliders[key]
		var val := clampf(float(current_params.get(key, sl.min_value)), sl.min_value, sl.max_value)
		sl.set_value_no_signal(val)
		slider_labels[key].text = str(formats[key]) % val
	_syncing_sliders = false


func _on_slider_changed(value: float, key: String, fmt: String) -> void:
	if _syncing_sliders:
		return
	current_params[key] = value
	slider_labels[key].text = fmt % value
	arena.update_params(current_params)
	_update_summary()


func _toggle_play() -> void:
	arena.playing = not arena.playing
	play_button.text = "시연 정지" if arena.playing else "시연 재생"


func _toggle_shield() -> void:
	arena.target_shield_enabled = not arena.target_shield_enabled
	arena.target_shield_hp = arena.target_shield_max if arena.target_shield_enabled else 0.0
	arena.target_shield_reboot = 0.0
	shield_button.text = "표적 방어막 켬" if arena.target_shield_enabled else "표적 방어막 끔"
	arena.queue_redraw()


func _toggle_move() -> void:
	arena.target_moving = not arena.target_moving
	move_button.text = "표적 이동 켬" if arena.target_moving else "표적 이동 끔"


func _toggle_overclock() -> void:
	arena.overclock_enabled = not arena.overclock_enabled
	arena.fire_timer = minf(arena.fire_timer, 0.06)
	overclock_button.text = "오버클럭 켬" if arena.overclock_enabled else "오버클럭 끔"
	if arena.overclock_enabled:
		overclock_button.add_theme_stylebox_override("normal", lab.box(Color("#3d2814"), lab.GOLD, 6))
	else:
		overclock_button.add_theme_stylebox_override("normal", lab.box(lab.SURFACE, lab.EDGE, 6))
	_update_summary()
	arena.queue_redraw()


func _cycle_demo_tractor_mode() -> void:
	var order := ["pull", "push", "tether"]
	var idx := (order.find(arena.tractor_mode) + 1) % order.size()
	arena.tractor_mode = order[idx]
	arena.target_pull_offset = 0.0
	var labels := {"pull": "트랙터: 인력", "push": "트랙터: 밀침", "tether": "트랙터: 고정"}
	tractor_mode_button.text = str(labels.get(arena.tractor_mode, "트랙터: 인력"))
	arena.queue_redraw()


func _reset_current_params() -> void:
	if selected_entry.is_empty():
		return
	CombatSystems.clear_weapon_override(str(selected_entry.id))
	current_params = selected_entry.defaults.duplicate(true)
	_sync_sliders_from_params()
	arena.update_params(current_params)
	_refresh_list()
	_update_summary()


func _apply_to_battle() -> void:
	if selected_entry.is_empty():
		return
	var pid := str(selected_entry.id)
	var dk := str(selected_entry.demo_kind)
	var ov := {
		"_custom_override": true,
		"_demo_kind": dk,
		"fire_interval": float(current_params.get("fire_interval", 0.9)),
		"projectile_speed": float(current_params.get("projectile_speed", 360.0)),
		"range": float(current_params.get("range", 250.0)),
		"aoe_radius": float(current_params.get("aoe_radius", 0.0)),
		"penetration": float(current_params.get("penetration", 0.0)),
		"shield_damage_mult": float(current_params.get("shield_damage_mult", 1.0)),
		"ignite_intensity": float(current_params.get("ignite_intensity", 0.0)),
	}
	if dk in ["ion", "resonance", "mining"]:
		ov["beam_dps"] = float(current_params.get("damage", 2000.0))
	elif dk == "pd":
		ov["pd_damage"] = float(current_params.get("damage", 140.0))
		ov["pd_fire_interval"] = float(current_params.get("fire_interval", 0.18))
		ov["pd_range"] = float(current_params.get("range", 68.0))
	elif dk == "tractor":
		ov["tractor_range"] = float(current_params.get("range", 300.0))
	else:
		ov["damage"] = float(current_params.get("damage", 500.0))
		ov["structural_damage"] = float(current_params.get("damage", 500.0)) * 0.75
	CombatSystems.set_weapon_override(pid, ov)
	_refresh_list()
	_update_summary()


func _update_summary() -> void:
	if selected_entry.is_empty():
		return
	var pid := str(selected_entry.id)
	var has_ov := not CombatSystems.get_weapon_override(pid).is_empty()
	header_title.text = "무기 목록표  ·  %s" % str(selected_entry.name)
	roster_summary.text = "%s\n분류: %s  ·  상태: %s" % [pid, str(selected_entry.role), "전투 적용됨 ★" if has_ov else "원본 수치"]
	apply_button.text = "전투 적용됨 ★" if has_ov else "전투에 적용"


func _physics_process(delta: float) -> void:
	if not visible or arena == null or selected_entry.is_empty():
		return
	arena.step_demo(delta)
	telemetry_label.text = "실측 화력 %d DPS  ·  발사 %d  ·  명중 %d  ·  돌파 %d  ·  요격 %d  ·  표적 체력 %d / 방어막 %d" % [
		roundi(arena.measured_dps()), arena.shots_fired, arena.hits_landed,
		arena.penetrations, arena.intercepts, roundi(arena.target_hp), roundi(arena.target_shield_hp)
	]


func _unhandled_input(event: InputEvent) -> void:
	if not is_visible_in_tree():
		return
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_O:
		_toggle_overclock()
		get_viewport().set_input_as_handled()
