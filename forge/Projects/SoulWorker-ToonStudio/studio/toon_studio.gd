extends Node3D

# SoulWorker MotionStudio-Based NPR Toon Viewer (Godot 4.7.2, GL Compatibility)
# 4 Live Tuning Tabs: 모션 (Motion), 파티클 (Particles), 컷씬 (CutScene), 재질·NPR (Material)
# Supports:
#   - 6 SoulWorker Character Showcase Rigs (PC_A..PC_F) + real ported .glb models (drag-drop / dialog)
#   - Real SoulWorker ShaderSets.xml (27 presets) + Toon Ramp LUTs + Outline/Rim/Spec/SoulFlow
#   - Real parsed FX XML -> multi-layer GPUParticles3D live tuning
#   - Real ported PC_A_CAM.anim tracks + Director CutScene camera sequences
#   - --shot-mode <outDir> for automated real-GPU screenshot capture
#   - --open <path.glb> for vision-bridge.mjs launching

const Loader = preload("res://core/vision_asset_loader.gd")
const CharacterRig = preload("res://core/character_rig.gd")
const ParticleDirector = preload("res://core/particle_director.gd")
const CutsceneDirector = preload("res://core/cutscene_director.gd")

const LUT_PATHS := {
	"ToonTexture.dds (Default)": "res://assets/textures/lut/ToonTexture.png",
	"WrappedDiffuse 0.5": "res://assets/textures/lut/WrappedDiffuse_0.5.png",
	"WrappedDiffuse 1.0": "res://assets/textures/lut/WrappedDiffuse_1.0.png",
}

var char_rig: Node3D
var custom_glb_node: Node3D
var custom_glb_mats: Array = []
var custom_glb_skel: Skeleton3D = null
var custom_swanim: Dictionary = {}
var particles: Node3D
var cutscene := CutsceneDirector.new()
var key_light := DirectionalLight3D.new()
var fill_light := DirectionalLight3D.new()
var stage_env: Environment
var floor_mi := MeshInstance3D.new()
var ui_layer := CanvasLayer.new()
var vision_stage := false
var camera := Camera3D.new()
var grid_mesh := ImmediateMesh.new()
var grid_view := MeshInstance3D.new()

var lut_textures := {}
var flow_tex: Texture2D
var material_presets: Array = []
var ported_glbs: Array[String] = []
var ported_anims: Array[String] = []

# Orbit & Playback State
var orbit_yaw := 0.38
var orbit_pitch := 0.22
var orbit_dist := 3.35
var orbit_target := Vector3(0.42, 0.96, 0)
var playing := true
var playback_speed := 1.0
var elapsed := 0.0
var prev_elapsed := 0.0
var active_clip := "Idle"
var active_slot := "all" # all, face, hair, body, costume, weapon
var light_azimuth := -38.0
var light_elevation := -42.0
var flash_timer := 0.0
var show_grid := true

# UI References
var target_opt := OptionButton.new()
var clip_opt := OptionButton.new()
var fx_opt := OptionButton.new()
var fx_tl_opt := OptionButton.new()
var fx_tl_label := Label.new()
var cs_opt := OptionButton.new()
var preset_opt := OptionButton.new()
var lut_opt := OptionButton.new()
var slot_opt := OptionButton.new()
var blend_opt := OptionButton.new()
var play_btn := Button.new()
var timeline := HSlider.new()
var time_label := Label.new()
var status_label := Label.new()
var cue_label := Label.new()
var letterbox_top := ColorRect.new()
var letterbox_bot := ColorRect.new()
var tabs := TabContainer.new()
var file_dialog := FileDialog.new()

# Material sliders (kept synced when switching slot/preset)
var s_outline := HSlider.new()
var s_shadow_a := HSlider.new()
var s_wrap := HSlider.new()
var s_hue := HSlider.new()
var s_rim := HSlider.new()
var s_spec := HSlider.new()
var s_glow := HSlider.new()
var s_flow := HSlider.new()
var p_shadow_col := ColorPickerButton.new()
var p_outline_col := ColorPickerButton.new()
var p_glow_col := ColorPickerButton.new()
var p_fx_tint := ColorPickerButton.new()

# Screenshot automation state
var shot_mode_dir := ""
var shot_stage := 0
var shot_frames := 0

# Vision parity comparison mode state
var compare_char_glb := ""
var compare_ball_glb := ""
var compare_ball_tex := ""
var compare_out_dir := ""
var compare_bg := Color(170.0 / 255.0, 170.0 / 255.0, 170.0 / 255.0, 1.0)
var compare_yaw_deg := -45.0
var compare_pitch_deg := 9.0
var compare_dist := 3.35
var compare_target_y := 0.82
var compare_ball_dist := 1.70
var compare_fov := 45.0
var compare_ball_fov := 60.0
var compare_stage := 0
var compare_frames := 0

func _ready() -> void:
	_load_assets()
	_setup_stage()
	_build_ui()
	_apply_default_scene_state()
	_parse_cmdline_args()

func _load_assets() -> void:
	for k in LUT_PATHS:
		var t := Loader.load_image_texture(LUT_PATHS[k])
		if t != null:
			lut_textures[k] = t
	flow_tex = Loader.load_image_texture("res://assets/textures/fx/Smoke_A.png")

	var mat_data: Variant = Loader.load_json("res://assets/data/sw_material_presets.json")
	if mat_data is Dictionary and mat_data.get("presets") is Array:
		material_presets = mat_data["presets"]

	cutscene.load_sequences("res://assets/data/sw_cutscenes.json")

	_scan_dir_exts("res://assets/ported/models", ".glb", ported_glbs)
	_scan_dir_exts("res://assets/ported/anims", ".swanim.json", ported_anims)

func _scan_dir_exts(dir_path: String, suffix: String, out: Array[String]) -> void:
	var dir := DirAccess.open(dir_path)
	if dir == null:
		return
	dir.list_dir_begin()
	var fn := dir.get_next()
	while not fn.is_empty():
		if not dir.current_is_dir() and fn.to_lower().ends_with(suffix.to_lower()):
			out.append(dir_path.path_join(fn))
		fn = dir.get_next()
	dir.list_dir_end()
	out.sort()

func _setup_stage() -> void:
	var env := WorldEnvironment.new()
	stage_env = Environment.new()
	stage_env.background_mode = Environment.BG_COLOR
	stage_env.background_color = Color(0.055, 0.072, 0.115, 1.0)
	stage_env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	stage_env.ambient_light_color = Color(0.28, 0.32, 0.44, 1.0)
	stage_env.ambient_light_energy = 0.35
	env.environment = stage_env
	add_child(env)

	key_light.shadow_enabled = true
	key_light.light_color = Color(1.0, 0.99, 0.97)
	key_light.light_energy = 1.0
	add_child(key_light)

	fill_light.light_color = Color(0.68, 0.78, 1.0)
	fill_light.light_energy = 0.08
	fill_light.rotation_degrees = Vector3(-18, 145, 0)
	add_child(fill_light)
	_update_light()

	# Studio floor disc
	var cyl := CylinderMesh.new()
	cyl.top_radius = 4.2
	cyl.bottom_radius = 4.4
	cyl.height = 0.08
	cyl.radial_segments = 48
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(0.09, 0.12, 0.19, 1.0)
	fmat.roughness = 0.92
	cyl.material = fmat
	floor_mi.mesh = cyl
	floor_mi.position = Vector3(0, -0.04, 0)
	add_child(floor_mi)

	# MotionStudio reference grid
	grid_view.mesh = grid_mesh
	var gmat := StandardMaterial3D.new()
	gmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	gmat.vertex_color_use_as_albedo = true
	grid_view.material_override = gmat
	add_child(grid_view)
	_draw_grid()

	# Character Rig
	char_rig = CharacterRig.new()
	add_child(char_rig)
	var default_lut: Texture2D = lut_textures.values()[0] if not lut_textures.is_empty() else null
	char_rig.setup(default_lut, flow_tex)

	# Particle Director
	particles = ParticleDirector.new()
	add_child(particles)
	particles.load_presets("res://assets/data/sw_fx_presets.json")
	particles.load_timelines("res://assets/data/sw_fx_timelines.json")
	particles.apply_preset(0)
	particles.stop()

	# Camera
	add_child(camera)
	camera.fov = 44.0
	_update_orbit_camera()

func _draw_grid() -> void:
	grid_mesh.clear_surfaces()
	if not show_grid:
		return
	grid_mesh.surface_begin(Mesh.PRIMITIVE_LINES)
	for i in range(-12, 13):
		var col := Color(0.32, 0.32, 0.32) if vision_stage else (Color(0.24, 0.34, 0.48) if i == 0 else Color(0.14, 0.20, 0.30))
		if vision_stage and i != 0:
			col = Color(0.45, 0.45, 0.45)
		grid_mesh.surface_set_color(col)
		grid_mesh.surface_add_vertex(Vector3(i * 0.40, 0.002, -4.8))
		grid_mesh.surface_add_vertex(Vector3(i * 0.40, 0.002, 4.8))
		grid_mesh.surface_set_color(col)
		grid_mesh.surface_add_vertex(Vector3(-4.8, 0.002, i * 0.40))
		grid_mesh.surface_add_vertex(Vector3(4.8, 0.002, i * 0.40))
	grid_mesh.surface_end()

func _apply_stage_preset(is_vision: bool) -> void:
	vision_stage = is_vision
	if stage_env != null:
		stage_env.background_color = compare_bg if is_vision else Color(0.055, 0.072, 0.115, 1.0)
	floor_mi.visible = not is_vision
	key_light.light_energy = 1.0 if is_vision else 1.0
	fill_light.light_energy = 0.0 if is_vision else 0.08
	_draw_grid()

func _update_light() -> void:
	key_light.rotation_degrees = Vector3(light_elevation, light_azimuth, 0)

func _update_orbit_camera() -> void:
	var dir := Vector3(
		sin(orbit_yaw) * cos(orbit_pitch),
		sin(orbit_pitch),
		cos(orbit_yaw) * cos(orbit_pitch)
	)
	camera.position = orbit_target + dir * orbit_dist
	camera.look_at(orbit_target, Vector3.UP)

# ---------- UI Construction ----------
func _slider_row(parent: VBoxContainer, label_text: String, slider: HSlider, min_v: float, max_v: float, step_v: float, init_v: float, on_change: Callable) -> void:
	var row := HBoxContainer.new()
	var lbl := Label.new()
	lbl.text = label_text
	lbl.custom_minimum_size.x = 122
	lbl.add_theme_font_size_override("font_size", 12)
	row.add_child(lbl)
	slider.min_value = min_v
	slider.max_value = max_v
	slider.step = step_v
	slider.value = init_v
	slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(slider)
	var val_lbl := Label.new()
	val_lbl.custom_minimum_size.x = 44
	val_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	val_lbl.add_theme_font_size_override("font_size", 11)
	val_lbl.text = "%.3f" % init_v if step_v < 0.01 else "%.2f" % init_v
	row.add_child(val_lbl)
	slider.value_changed.connect(func(v):
		val_lbl.text = "%.3f" % v if step_v < 0.01 else "%.2f" % v
		on_change.call(v)
	)
	parent.add_child(row)

func _build_ui() -> void:
	var ui := ui_layer
	add_child(ui)

	# Cinema Letterbox Bars (behind UI panels)
	for bar in [letterbox_top, letterbox_bot]:
		bar.color = Color(0.02, 0.02, 0.04, 0.94)
		bar.visible = false
		bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
		ui.add_child(bar)
	letterbox_top.set_anchors_preset(Control.PRESET_TOP_WIDE)
	letterbox_top.offset_bottom = 66
	letterbox_bot.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	letterbox_bot.offset_top = -66

	# Top Bar
	var top_panel := PanelContainer.new()
	var top_style := StyleBoxFlat.new()
	top_style.bg_color = Color(0.055, 0.07, 0.11, 0.88)
	top_style.border_color = Color(0.22, 0.30, 0.45, 0.6)
	top_style.border_width_bottom = 1
	top_panel.add_theme_stylebox_override("panel", top_style)
	top_panel.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_panel.offset_bottom = 48
	ui.add_child(top_panel)

	var top_row := HBoxContainer.new()
	top_row.add_theme_constant_override("separation", 10)
	top_panel.add_child(top_row)

	var title := Label.new()
	title.text = "  SOULWORKER  /  MOTION STUDIO NPR"
	title.add_theme_color_override("font_color", Color("55d8ed"))
	title.add_theme_font_size_override("font_size", 15)
	top_row.add_child(title)

	# Target selector: 6 characters + ported .glb models
	for cid in ["PC_A", "PC_B", "PC_C", "PC_D", "PC_E", "PC_F"]:
		target_opt.add_item(CharacterRig.CHARACTERS[cid]["name"])
		target_opt.set_item_metadata(target_opt.item_count - 1, {"kind": "char", "id": cid})
	for gp in ported_glbs:
		target_opt.add_item("GLB · " + gp.get_file())
		target_opt.set_item_metadata(target_opt.item_count - 1, {"kind": "glb", "path": gp})
	target_opt.item_selected.connect(_on_target_selected)
	top_row.add_child(target_opt)

	var open_btn := Button.new()
	open_btn.text = "Open .glb"
	open_btn.pressed.connect(func(): file_dialog.popup_centered_ratio(0.65))
	top_row.add_child(open_btn)

	var grid_chk := CheckButton.new()
	grid_chk.text = "Grid"
	grid_chk.button_pressed = true
	grid_chk.toggled.connect(func(on): show_grid = on; _draw_grid())
	top_row.add_child(grid_chk)

	var bone_chk := CheckButton.new()
	bone_chk.text = "Bones"
	bone_chk.button_pressed = false
	bone_chk.toggled.connect(func(on): char_rig.show_bones = on; char_rig._redraw_bones())
	top_row.add_child(bone_chk)

	var stage_chk := CheckButton.new()
	stage_chk.text = "Vision Stage"
	stage_chk.button_pressed = false
	stage_chk.toggled.connect(func(on): _apply_stage_preset(on))
	top_row.add_child(stage_chk)

	top_row.add_spacer(false)

	var export_btn := Button.new()
	export_btn.text = "Export Preset JSON"
	export_btn.pressed.connect(_export_tuned_preset)
	top_row.add_child(export_btn)

	# File Dialog + Drop Support
	file_dialog.access = FileDialog.ACCESS_FILESYSTEM
	file_dialog.file_mode = FileDialog.FILE_MODE_OPEN_FILE
	file_dialog.filters = PackedStringArray(["*.glb ; glTF Binary Model", "*.json ; SoulWorker Motion/Preset JSON"])
	file_dialog.file_selected.connect(_open_external_file)
	ui.add_child(file_dialog)
	get_window().files_dropped.connect(func(paths):
		if not paths.is_empty(): _open_external_file(paths[0]))

	# Right Collapsible Inspector (4 Tuning Tabs)
	var insp_panel := PanelContainer.new()
	var insp_style := StyleBoxFlat.new()
	insp_style.bg_color = Color(0.06, 0.08, 0.125, 0.90)
	insp_style.border_color = Color(0.24, 0.34, 0.50, 0.65)
	insp_style.border_width_left = 1
	insp_style.set_corner_radius_all(8)
	insp_panel.add_theme_stylebox_override("panel", insp_style)
	insp_panel.set_anchors_preset(Control.PRESET_RIGHT_WIDE)
	insp_panel.offset_left = -362
	insp_panel.offset_top = 56
	insp_panel.offset_right = -10
	insp_panel.offset_bottom = -62
	ui.add_child(insp_panel)

	tabs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	insp_panel.add_child(tabs)

	_build_tab_motion()
	_build_tab_particles()
	_build_tab_cutscene()
	_build_tab_materials()

	# Bottom MotionStudio Timeline Bar
	var bot_panel := PanelContainer.new()
	bot_panel.add_theme_stylebox_override("panel", top_style)
	bot_panel.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	bot_panel.offset_top = -54
	ui.add_child(bot_panel)

	var bot_col := VBoxContainer.new()
	bot_panel.add_child(bot_col)
	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 10)
	bot_col.add_child(bar)

	play_btn.text = "Pause"
	play_btn.custom_minimum_size.x = 76
	play_btn.pressed.connect(func():
		playing = not playing
		play_btn.text = "Pause" if playing else "Play"
	)
	bar.add_child(play_btn)

	timeline.min_value = 0.0
	timeline.max_value = 2.4
	timeline.step = 0.01
	timeline.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	timeline.value_changed.connect(func(v): elapsed = v)
	bar.add_child(timeline)

	time_label.text = "0.00 / 2.40s"
	time_label.custom_minimum_size.x = 110
	bar.add_child(time_label)

	status_label.text = "Ready  •  우클릭 드래그: 카메라 회전  •  휠: 줌  •  4개 탭에서 모션/파티클/컷씬/재질 실시간 튜닝"
	status_label.add_theme_color_override("font_color", Color("9aa7c2"))
	status_label.add_theme_font_size_override("font_size", 11)
	bot_col.add_child(status_label)

func _make_tab(tab_name: String) -> VBoxContainer:
	var scroll := ScrollContainer.new()
	scroll.name = tab_name
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var margin := MarginContainer.new()
	margin.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	margin.add_theme_constant_override("margin_left", 10)
	margin.add_theme_constant_override("margin_right", 10)
	margin.add_theme_constant_override("margin_top", 10)
	margin.add_theme_constant_override("margin_bottom", 10)
	scroll.add_child(margin)
	var vb := VBoxContainer.new()
	vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vb.add_theme_constant_override("separation", 8)
	margin.add_child(vb)
	tabs.add_child(scroll)
	return vb

func _build_tab_motion() -> void:
	var vb := _make_tab("모션")
	var info := Label.new()
	info.text = "캐릭터 모션 클립 · 조명 · 스켈레톤"
	info.add_theme_color_override("font_color", Color("55d8ed"))
	vb.add_child(info)

	for cname in CharacterRig.CLIPS.keys():
		clip_opt.add_item(cname)
	clip_opt.item_selected.connect(func(idx):
		active_clip = clip_opt.get_item_text(idx)
		timeline.max_value = float(CharacterRig.CLIPS[active_clip])
		elapsed = 0.0
	)
	vb.add_child(clip_opt)

	var spd_s := HSlider.new()
	_slider_row(vb, "재생 속도 (×)", spd_s, 0.25, 2.5, 0.05, 1.0, func(v): playback_speed = v)

	var az_s := HSlider.new()
	_slider_row(vb, "조명 방위각 (°)", az_s, -180.0, 180.0, 1.0, light_azimuth, func(v): light_azimuth = v; _update_light())
	var el_s := HSlider.new()
	_slider_row(vb, "조명 고도 (°)", el_s, -85.0, -5.0, 1.0, light_elevation, func(v): light_elevation = v; _update_light())

	var anim_lbl := Label.new()
	anim_lbl.text = "변환된 원본 Vision .anim (%d종):" % ported_anims.size()
	anim_lbl.add_theme_font_size_override("font_size", 11)
	anim_lbl.add_theme_color_override("font_color", Color("9aa7c2"))
	vb.add_child(anim_lbl)
	for ap in ported_anims:
		var lbl := Label.new()
		lbl.text = " • " + ap.get_file()
		lbl.add_theme_font_size_override("font_size", 11)
		vb.add_child(lbl)

func _build_tab_particles() -> void:
	var vb := _make_tab("파티클")
	var info := Label.new()
	info.text = "SoulWorker FX XML → GPUParticles3D"
	info.add_theme_color_override("font_color", Color("f59e0b"))
	vb.add_child(info)

	for p in particles.presets:
		fx_opt.add_item("%s (%d layers)" % [str(p.get("id", "fx")), int(p.get("layerCount", 0))])
	fx_opt.item_selected.connect(func(idx):
		particles.apply_preset(idx)
		particles.burst()
	)
	vb.add_child(fx_opt)

	var btn_row := HBoxContainer.new()
	var b_burst := Button.new()
	b_burst.text = "Burst 재생"
	b_burst.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_burst.pressed.connect(func(): particles.burst())
	var b_stop := Button.new()
	b_stop.text = "정지"
	b_stop.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b_stop.pressed.connect(func(): particles.stop())
	btn_row.add_child(b_burst)
	btn_row.add_child(b_stop)
	vb.add_child(btn_row)

	var sr := HSlider.new()
	_slider_row(vb, "방출량 배율", sr, 0.25, 2.5, 0.05, 1.0, func(v): particles.rate_scale = v; particles.apply_preset(fx_opt.selected))
	var ss := HSlider.new()
	_slider_row(vb, "크기 배율", ss, 0.3, 3.0, 0.05, 1.0, func(v): particles.size_scale = v; particles.update_tuning())
	var sv := HSlider.new()
	_slider_row(vb, "속도 배율", sv, 0.2, 3.0, 0.05, 1.0, func(v): particles.speed_scale = v; particles.update_tuning())
	var sg := HSlider.new()
	_slider_row(vb, "중력 배율", sg, -2.0, 3.0, 0.1, 1.0, func(v): particles.gravity_scale = v; particles.update_tuning())
	var st := HSlider.new()
	_slider_row(vb, "시간 배율", st, 0.1, 2.5, 0.05, 1.0, func(v): particles.time_scale = v; particles.update_tuning())

	blend_opt.add_item("Blend: Auto (XML)")
	blend_opt.add_item("Blend: Additive")
	blend_opt.add_item("Blend: Alpha Mix")
	blend_opt.item_selected.connect(func(idx):
		particles.blend_override = ["auto", "additive", "alpha"][idx]
		particles.update_tuning()
	)
	vb.add_child(blend_opt)

	var tint_row := HBoxContainer.new()
	var tlbl := Label.new()
	tlbl.text = "FX 컬러 틴트"
	tlbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	p_fx_tint.color = Color.WHITE
	p_fx_tint.custom_minimum_size = Vector2(64, 26)
	p_fx_tint.color_changed.connect(func(c): particles.color_tint = c; particles.update_tuning())
	tint_row.add_child(tlbl)
	tint_row.add_child(p_fx_tint)
	vb.add_child(tint_row)

	var tl_hdr := Label.new()
	tl_hdr.text = "SoulWorker 스킬 FX 타임라인 (FXs/PC_*.xml)"
	tl_hdr.add_theme_font_size_override("font_size", 11)
	tl_hdr.add_theme_color_override("font_color", Color("55d8ed"))
	vb.add_child(tl_hdr)

	fx_tl_opt.item_selected.connect(func(idx):
		if idx <= 0:
			particles.set_active_timeline({})
			fx_tl_label.text = "타임라인: 수동 Burst 모드"
			return
		var meta: Variant = fx_tl_opt.get_item_metadata(idx)
		if meta is Dictionary:
			particles.set_active_timeline(meta)
			fx_tl_label.text = "활성: %s (%d개 본 이벤트)" % [str(meta.get("animationName", "")), int(meta.get("eventCount", 0))]
	)
	vb.add_child(fx_tl_opt)

	fx_tl_label.text = "타임라인: 수동 Burst 모드"
	fx_tl_label.add_theme_font_size_override("font_size", 11)
	fx_tl_label.add_theme_color_override("font_color", Color("9aa7c2"))
	fx_tl_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vb.add_child(fx_tl_label)
	_refresh_fx_timeline_options("PC_A")

func _build_tab_cutscene() -> void:
	var vb := _make_tab("컷씬")
	var info := Label.new()
	info.text = "실제 PC_A_CAM.anim · 디렉터 연출"
	info.add_theme_color_override("font_color", Color("c07cff"))
	vb.add_child(info)

	for seq in cutscene.sequences:
		cs_opt.add_item(str(seq.get("label", seq.get("id", "seq"))))
	cs_opt.item_selected.connect(func(idx):
		cutscene.active_idx = idx
		timeline.max_value = cutscene.get_duration()
		elapsed = 0.0
	)
	vb.add_child(cs_opt)

	var cs_toggle := CheckButton.new()
	cs_toggle.text = "컷씬 카메라 모드 활성화"
	cs_toggle.button_pressed = false
	cs_toggle.toggled.connect(func(on):
		cutscene.enabled = on
		letterbox_top.visible = on and cutscene.letterbox
		letterbox_bot.visible = on and cutscene.letterbox
		if on:
			timeline.max_value = cutscene.get_duration()
			particles.burst()
		else:
			_update_orbit_camera()
			timeline.max_value = float(CharacterRig.CLIPS[active_clip])
	)
	vb.add_child(cs_toggle)

	var lb_chk := CheckButton.new()
	lb_chk.text = "시네마 레터박스 표시"
	lb_chk.button_pressed = true
	lb_chk.toggled.connect(func(on):
		cutscene.letterbox = on
		letterbox_top.visible = cutscene.enabled and on
		letterbox_bot.visible = cutscene.enabled and on
	)
	vb.add_child(lb_chk)

	var hs_chk := CheckButton.new()
	hs_chk.text = "임팩트 히트스톱 슬로모션"
	hs_chk.button_pressed = true
	hs_chk.toggled.connect(func(on): cutscene.hit_stop_enabled = on)
	vb.add_child(hs_chk)

	var sfov := HSlider.new()
	_slider_row(vb, "FOV 오버라이드", sfov, 0.0, 80.0, 1.0, 0.0, func(v): cutscene.fov_override = v)
	var sshk := HSlider.new()
	_slider_row(vb, "카메라 쉐이크", sshk, 0.0, 1.0, 0.05, 0.15, func(v): cutscene.shake_intensity = v)

	cue_label.text = "CUE: 대기 중 (Orbit)"
	cue_label.add_theme_color_override("font_color", Color("34d399"))
	vb.add_child(cue_label)

func _build_tab_materials() -> void:
	var vb := _make_tab("재질·NPR")
	var info := Label.new()
	info.text = "SWCellShading · ShaderSets.xml 27종"
	info.add_theme_color_override("font_color", Color("34d399"))
	vb.add_child(info)

	for s in ["all", "face", "hair", "body", "costume", "weapon"]:
		slot_opt.add_item("슬롯: " + s)
		slot_opt.set_item_metadata(slot_opt.item_count - 1, s)
	slot_opt.item_selected.connect(func(idx): active_slot = str(slot_opt.get_item_metadata(idx)))
	vb.add_child(slot_opt)

	preset_opt.add_item("ShaderSets 프리셋 선택…")
	for p in material_presets:
		preset_opt.add_item("%s  (%s)" % [str(p.get("materialName", "")), str(p.get("effectName", ""))])
	preset_opt.item_selected.connect(func(idx):
		if idx <= 0:
			return
		var p: Dictionary = material_presets[idx - 1]
		var lut_t: Texture2D = lut_textures.values()[0] if not lut_textures.is_empty() else null
		if lut_opt.selected >= 0 and lut_textures.has(lut_opt.get_item_text(lut_opt.selected)):
			lut_t = lut_textures[lut_opt.get_item_text(lut_opt.selected)]
		for mat in _target_materials():
			Loader.apply_shader_set_preset(mat, p, lut_t)
		_sync_mat_sliders()
		status_label.text = "Applied ShaderSet: %s (%s)" % [str(p.get("materialName", "")), str(p.get("effectName", ""))]
	)
	vb.add_child(preset_opt)

	for lk in lut_textures.keys():
		lut_opt.add_item(lk)
	lut_opt.item_selected.connect(func(idx):
		var lt: Texture2D = lut_textures[lut_opt.get_item_text(idx)]
		for mat in _target_materials():
			mat.set_shader_parameter("toon_lut_tex", lt)
			mat.set_shader_parameter("use_toon_lut", true)
	)
	vb.add_child(lut_opt)

	_slider_row(vb, "외곽선 Inflate", s_outline, 0.0, 0.045, 0.001, 0.012, func(v):
		for mat in _target_materials():
			if mat.next_pass is ShaderMaterial:
				mat.next_pass.set_shader_parameter("outline_thickness", v)
				mat.next_pass.set_shader_parameter("outline_enabled", v > 0.0005)
	)
	_slider_row(vb, "그림자 혼합 Alpha", s_shadow_a, 0.0, 1.0, 0.02, 0.55, func(v):
		for mat in _target_materials():
			var c: Color = mat.get_shader_parameter("shadow_color")
			c.a = v
			mat.set_shader_parameter("shadow_color", c)
	)
	_slider_row(vb, "Wrapped Bias", s_wrap, 0.0, 1.0, 0.02, 0.5, func(v):
		for mat in _target_materials():
			mat.set_shader_parameter("wrap_bias", v)
	)
	_slider_row(vb, "DiffuseHue", s_hue, 0.6, 1.8, 0.02, 1.0, func(v):
		for mat in _target_materials():
			mat.set_shader_parameter("diffuse_hue", v)
	)
	_slider_row(vb, "Rim Intensity", s_rim, 0.0, 2.0, 0.05, 0.55, func(v):
		for mat in _target_materials():
			mat.set_shader_parameter("rim_intensity", v)
	)
	_slider_row(vb, "Specular Band", s_spec, 0.0, 2.0, 0.05, 0.4, func(v):
		for mat in _target_materials():
			mat.set_shader_parameter("specular_intensity", v)
	)
	_slider_row(vb, "무기 Glow Power", s_glow, 0.0, 16.0, 0.25, 5.0, func(v):
		for mat in _target_materials():
			mat.set_shader_parameter("glow_power", v)
			mat.set_shader_parameter("use_weapon_glow", v > 0.1)
	)
	_slider_row(vb, "Soul Flow 속도", s_flow, 0.0, 2.0, 0.05, 0.35, func(v):
		for mat in _target_materials():
			mat.set_shader_parameter("soul_flow_speed", Vector2(v * 0.3, v))
	)

	var col_row := HBoxContainer.new()
	p_shadow_col.color = Color(0.32, 0.20, 0.36)
	p_shadow_col.custom_minimum_size = Vector2(56, 26)
	p_shadow_col.color_changed.connect(func(c):
		for mat in _target_materials():
			var sc: Color = mat.get_shader_parameter("shadow_color")
			mat.set_shader_parameter("shadow_color", Color(c.r, c.g, c.b, sc.a))
	)
	p_outline_col.color = Color(0.05, 0.04, 0.08)
	p_outline_col.custom_minimum_size = Vector2(56, 26)
	p_outline_col.color_changed.connect(func(c):
		for mat in _target_materials():
			if mat.next_pass is ShaderMaterial:
				mat.next_pass.set_shader_parameter("outline_color", c)
	)
	p_glow_col.color = Color(1.0, 0.47, 0.29)
	p_glow_col.custom_minimum_size = Vector2(56, 26)
	p_glow_col.color_changed.connect(func(c):
		for mat in _target_materials():
			mat.set_shader_parameter("glow_color", c)
	)
	var l1 := Label.new(); l1.text = "음영"; l1.add_theme_font_size_override("font_size", 11)
	var l2 := Label.new(); l2.text = "선"; l2.add_theme_font_size_override("font_size", 11)
	var l3 := Label.new(); l3.text = "글로우"; l3.add_theme_font_size_override("font_size", 11)
	for n in [l1, p_shadow_col, l2, p_outline_col, l3, p_glow_col]:
		col_row.add_child(n)
	vb.add_child(col_row)

	var flash_btn := Button.new()
	flash_btn.text = "피격 히트 플래시 (AttackedColor 테스트)"
	flash_btn.pressed.connect(func(): flash_timer = 0.28)
	vb.add_child(flash_btn)

func _target_materials() -> Array:
	if custom_glb_node != null and custom_glb_node.visible:
		return custom_glb_mats
	if active_slot == "all":
		return char_rig.materials.values()
	if char_rig.materials.has(active_slot):
		return [char_rig.materials[active_slot]]
	return []

func _sync_mat_sliders() -> void:
	var mats := _target_materials()
	if mats.is_empty():
		return
	var m: ShaderMaterial = mats[0]
	var sc_val: Variant = m.get_shader_parameter("shadow_color")
	var sc: Color = sc_val if sc_val is Color else Color(0.32, 0.20, 0.36, 0.55)
	s_shadow_a.set_value_no_signal(sc.a)
	p_shadow_col.color = Color(sc.r, sc.g, sc.b, 1.0)
	var gp_val: Variant = m.get_shader_parameter("glow_power")
	s_glow.set_value_no_signal(0.0 if gp_val == null else float(gp_val))
	if m.next_pass is ShaderMaterial:
		var ot_val: Variant = m.next_pass.get_shader_parameter("outline_thickness")
		s_outline.set_value_no_signal(0.012 if ot_val == null else float(ot_val))

func _refresh_fx_timeline_options(char_id: String) -> void:
	fx_tl_opt.clear()
	fx_tl_opt.add_item("스킬 FX 타임라인 선택 안 함")
	var anims: Array = particles.get_animations_for_character(char_id)
	for entry in anims:
		var lbl := "%s · %s (%d)" % [str(entry.get("className", "")), str(entry.get("animationName", "")), int(entry.get("eventCount", 0))]
		fx_tl_opt.add_item(lbl)
		fx_tl_opt.set_item_metadata(fx_tl_opt.item_count - 1, entry)
	particles.set_active_timeline({})
	fx_tl_label.text = "타임라인: 수동 Burst 모드 (%s · %d개 로드)" % [char_id, anims.size()]

func _on_target_selected(idx: int) -> void:
	var meta: Dictionary = target_opt.get_item_metadata(idx)
	if meta.get("kind") == "char":
		if custom_glb_node != null:
			custom_glb_node.visible = false
		char_rig.visible = true
		var cid := str(meta["id"])
		char_rig.apply_character(cid)
		_refresh_fx_timeline_options(cid)
		status_label.text = "Character Rig: %s" % cid
	else:
		_load_glb_target(str(meta["path"]))

func _load_glb_target(path: String) -> void:
	var lut_t: Texture2D = lut_textures.values()[0] if not lut_textures.is_empty() else null
	var res := Loader.load_glb_as_toon_node(path, lut_t)
	if not res.get("ok", false):
		status_label.text = "GLB load failed: " + str(res.get("error", ""))
		return
	if custom_glb_node != null:
		custom_glb_node.queue_free()
	custom_glb_node = res["node"]
	custom_glb_mats = res["materials"]
	var skel_val: Variant = res.get("skeleton")
	custom_glb_skel = skel_val if skel_val is Skeleton3D else null
	custom_swanim = {}
	var sibling_anim := path.get_basename().replace("/models/", "/anims/") + ".swanim.json"
	var anim_data: Variant = Loader.load_json(sibling_anim)
	if anim_data is Dictionary:
		custom_swanim = anim_data
	add_child(custom_glb_node)
	char_rig.visible = false
	custom_glb_node.visible = true
	var bc := int(res.get("bone_count", 0))
	status_label.text = "Loaded GLB: %s (%d verts, %d meshes, %d bones)" % [path.get_file(), int(res["vertices"]), int(res["meshes"]), bc]

func _open_external_file(path: String) -> void:
	var ext := path.get_extension().to_lower()
	if ext == "glb":
		_load_glb_target(path)
	elif ext == "json":
		var data: Variant = Loader.load_json(path)
		if data is Dictionary and data.get("materials") is Dictionary:
			for slot in data["materials"]:
				if char_rig.materials.has(slot):
					Loader.apply_shader_set_preset(char_rig.materials[slot], data["materials"][slot])
			status_label.text = "Imported tuned preset: " + path.get_file()
		else:
			status_label.text = "Loaded JSON: " + path.get_file()

func _export_tuned_preset() -> void:
	var out_dir := ProjectSettings.globalize_path("res://local")
	DirAccess.make_dir_recursive_absolute(out_dir)
	var mat_dump := {}
	for slot in char_rig.materials.keys():
		var m: ShaderMaterial = char_rig.materials[slot]
		var sc: Color = m.get_shader_parameter("shadow_color")
		var gc: Color = m.get_shader_parameter("glow_color")
		var ol := 0.012
		if m.next_pass is ShaderMaterial:
			ol = float(m.next_pass.get_shader_parameter("outline_thickness"))
		mat_dump[slot] = {
			"inflate": ol,
			"shadowColor": [sc.r, sc.g, sc.b, sc.a],
			"glowColor": [gc.r, gc.g, gc.b, 1.0],
			"glowPower": float(m.get_shader_parameter("glow_power")),
			"wrapBias": float(m.get_shader_parameter("wrap_bias")),
			"diffuseHue": float(m.get_shader_parameter("diffuse_hue")),
		}
	var payload := {
		"schemaVersion": 1,
		"character": char_rig.current_char_id,
		"motionClip": active_clip,
		"particleTuning": {
			"rateScale": particles.rate_scale,
			"sizeScale": particles.size_scale,
			"speedScale": particles.speed_scale,
			"gravityScale": particles.gravity_scale,
			"blendOverride": particles.blend_override,
		},
		"cutsceneTuning": {
			"sequence": cutscene.get_active().get("id", ""),
			"letterbox": cutscene.letterbox,
			"hitStop": cutscene.hit_stop_enabled,
			"shakeIntensity": cutscene.shake_intensity,
		},
		"materials": mat_dump,
	}
	var file_path := out_dir.path_join("tuned_preset_%s.json" % char_rig.current_char_id)
	var f := FileAccess.open(file_path, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(payload, "  ") + "\n")
		f.close()
		status_label.text = "Exported preset -> " + file_path

func _apply_default_scene_state() -> void:
	timeline.max_value = float(CharacterRig.CLIPS[active_clip])
	_sync_mat_sliders()

func _parse_cmdline_args() -> void:
	var args := OS.get_cmdline_user_args()
	for i in args.size():
		if args[i] == "--open" and i + 1 < args.size():
			_load_glb_target(args[i + 1])
		elif args[i] == "--shot-mode" and i + 1 < args.size():
			shot_mode_dir = args[i + 1]
			DirAccess.make_dir_recursive_absolute(shot_mode_dir)
			shot_stage = 0
			shot_frames = 0
		elif args[i] == "--compare-mode" and i + 1 < args.size():
			compare_char_glb = args[i + 1]
		elif args[i] == "--compare-out" and i + 1 < args.size():
			compare_out_dir = args[i + 1]
		elif args[i] == "--compare-ball" and i + 1 < args.size():
			compare_ball_glb = args[i + 1]
		elif args[i] == "--ball-tex" and i + 1 < args.size():
			compare_ball_tex = args[i + 1]
		elif args[i] == "--bg-rgb" and i + 1 < args.size():
			var parts := args[i + 1].split(",")
			if parts.size() >= 3:
				compare_bg = Color(float(parts[0]) / 255.0, float(parts[1]) / 255.0, float(parts[2]) / 255.0, 1.0)
		elif args[i] == "--yaw" and i + 1 < args.size():
			compare_yaw_deg = float(args[i + 1])
		elif args[i] == "--pitch" and i + 1 < args.size():
			compare_pitch_deg = float(args[i + 1])
		elif args[i] == "--dist" and i + 1 < args.size():
			compare_dist = float(args[i + 1])
		elif args[i] == "--ball-dist" and i + 1 < args.size():
			compare_ball_dist = float(args[i + 1])
		elif args[i] == "--target-y" and i + 1 < args.size():
			compare_target_y = float(args[i + 1])
		elif args[i] == "--fov" and i + 1 < args.size():
			compare_fov = float(args[i + 1])
		elif args[i] == "--ball-fov" and i + 1 < args.size():
			compare_ball_fov = float(args[i + 1])
	if not compare_char_glb.is_empty() and not compare_out_dir.is_empty():
		DirAccess.make_dir_recursive_absolute(compare_out_dir)
		get_window().content_scale_aspect = Window.CONTENT_SCALE_ASPECT_IGNORE
		get_window().content_scale_size = Vector2i(502, 376)
		DisplayServer.window_set_size(Vector2i(502, 376))
		ui_layer.visible = false
		_apply_stage_preset(true)
		camera.keep_aspect = Camera3D.KEEP_WIDTH
		camera.fov = compare_fov
		char_rig.visible = false
		particles.stop()
		playing = false
		key_light.shadow_enabled = false
		_apply_compare_char_lights()
		compare_stage = 0
		compare_frames = 0

func _apply_compare_char_lights() -> void:
	# Convert Havok Vision light0 (220,-260,280 cm Z-up) & light1 (-220,180,160 cm Z-up) -> Godot Y-up m
	# Balanced for Godot GL Compatibility linear lighting vs Vision DX11 sRGB lighting.
	var target := Vector3(0, compare_target_y, 0)
	key_light.light_color = Color(1.0, 250.0 / 255.0, 245.0 / 255.0)
	key_light.light_energy = 0.58
	key_light.look_at_from_position(Vector3(2.2, 2.8, 2.6), target, Vector3.UP)
	fill_light.light_color = Color(190.0 / 255.0, 212.0 / 255.0, 1.0)
	fill_light.light_energy = 0.34
	fill_light.look_at_from_position(Vector3(-2.2, 1.6, -1.8), target, Vector3.UP)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and event.button_mask & MOUSE_BUTTON_MASK_RIGHT and not cutscene.enabled:
		orbit_yaw -= event.relative.x * 0.008
		orbit_pitch = clampf(orbit_pitch + event.relative.y * 0.006, -0.15, 1.15)
		_update_orbit_camera()
	elif event is InputEventMouseButton and event.pressed and not cutscene.enabled:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			orbit_dist = maxf(1.2, orbit_dist - 0.25)
			_update_orbit_camera()
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			orbit_dist = minf(8.5, orbit_dist + 0.25)
			_update_orbit_camera()

func _process(dt: float) -> void:
	if flash_timer > 0.0:
		flash_timer = maxf(0.0, flash_timer - dt)
		var strength := clampf(flash_timer / 0.28, 0.0, 1.0)
		for mat in char_rig.materials.values():
			mat.set_shader_parameter("attacked_flash", strength)

	var eff_speed := playback_speed
	if cutscene.enabled:
		var ev := cutscene.evaluate(elapsed)
		camera.position = ev["pos"]
		camera.fov = float(ev["fov"])
		camera.look_at(ev["target"], Vector3.UP)
		eff_speed *= float(ev["time_scale"])
		cue_label.text = "CUE: %s  (FOV %.0f°)" % [str(ev["cue"]), float(ev["fov"])]
		active_clip = str(ev.get("character_clip", active_clip))
	else:
		cue_label.text = "CUE: Orbit (Yaw %.0f°, Dist %.1fm)" % [rad_to_deg(orbit_yaw), orbit_dist]

	if playing:
		prev_elapsed = elapsed
		var max_d := cutscene.get_duration() if cutscene.enabled else float(CharacterRig.CLIPS.get(active_clip, 2.0))
		elapsed = fposmod(elapsed + dt * eff_speed, maxf(0.1, max_d))
		timeline.set_value_no_signal(elapsed)
		time_label.text = "%.2f / %.2fs" % [elapsed, max_d]
		if char_rig.visible and not particles.active_timeline_anim.is_empty():
			var fired: Array[String] = particles.trigger_timeline_cues(prev_elapsed, elapsed, Callable(char_rig, "get_vision_bone_global_position"))
			if not fired.is_empty():
				fx_tl_label.text = "CUE 발동: " + fired[fired.size() - 1]

	if custom_glb_node != null and custom_glb_node.visible and custom_glb_skel != null and not custom_swanim.is_empty():
		Loader.apply_swanim_pose_to_skeleton(custom_glb_skel, custom_swanim, 0, elapsed)
	else:
		char_rig.apply_pose(active_clip, elapsed)

	if not compare_char_glb.is_empty() and not compare_out_dir.is_empty():
		_step_compare_mode()
	elif not shot_mode_dir.is_empty():
		_step_shot_mode()

func _load_compare_glb(path: String, shading_mode: int, outline_on: bool, override_tex: Texture2D = null) -> Node3D:
	var lut_t: Texture2D = lut_textures.values()[0] if not lut_textures.is_empty() else null
	var res := Loader.load_glb_as_toon_node(path, lut_t, shading_mode, outline_on, override_tex)
	if custom_glb_node != null:
		custom_glb_node.queue_free()
		custom_glb_node = null
	if not res.get("ok", false):
		printerr("[compare] Failed loading ", path, ": ", res.get("error", ""))
		return null
	custom_glb_node = res["node"]
	custom_glb_mats = res["materials"]
	add_child(custom_glb_node)
	return custom_glb_node

func _step_compare_mode() -> void:
	compare_frames += 1
	if compare_stage == 0:
		if compare_frames == 1:
			_load_compare_glb(compare_char_glb, 2, false)
			_apply_compare_char_lights()
			for m in custom_glb_mats:
				var sm := m as ShaderMaterial
				if sm != null:
					sm.set_shader_parameter("ambient_floor", 0.68)
					sm.set_shader_parameter("vision_gamma", 0.82)
					sm.set_shader_parameter("specular_intensity", 0.08)
					sm.set_shader_parameter("light_grid_color", Color(1.0, 1.0, 1.0, 1.0))
			orbit_target = Vector3(0, compare_target_y, 0)
			orbit_yaw = deg_to_rad(compare_yaw_deg)
			orbit_pitch = deg_to_rad(compare_pitch_deg)
			orbit_dist = compare_dist
			camera.fov = compare_fov
			_update_orbit_camera()
		elif compare_frames >= 10:
			_save_path_shot(compare_out_dir.path_join("compare-godot-char.png"))
			compare_stage = 1
			compare_frames = 0
	elif compare_stage == 1:
		if compare_frames == 1:
			_load_compare_glb(compare_char_glb, 0, true)
			_apply_compare_char_lights()
			orbit_target = Vector3(0, compare_target_y, 0)
			orbit_yaw = deg_to_rad(compare_yaw_deg)
			orbit_pitch = deg_to_rad(compare_pitch_deg)
			orbit_dist = compare_dist
			camera.fov = compare_fov
			_update_orbit_camera()
		elif compare_frames >= 10:
			_save_path_shot(compare_out_dir.path_join("compare-godot-npr.png"))
			if compare_ball_glb.is_empty():
				get_tree().quit(0)
			else:
				compare_stage = 2
				compare_frames = 0
	elif compare_stage == 2:
		if compare_frames == 1:
			var btex: Texture2D = null
			if not compare_ball_tex.is_empty():
				btex = Loader.load_image_texture(compare_ball_tex)
			_load_compare_glb(compare_ball_glb, 2, false, btex)
			# MagicBall uses Vision fullbright fenc02 shader (unlit blubber.dds, vsl Gamma 0.8)
			for m in custom_glb_mats:
				var sm := m as ShaderMaterial
				if sm != null:
					sm.set_shader_parameter("ambient_floor", 0.96)
					sm.set_shader_parameter("vision_gamma", 0.76)
					sm.set_shader_parameter("specular_intensity", 0.0)
					sm.set_shader_parameter("light_grid_color", Color(1.0, 1.0, 1.0, 1.0))
			key_light.light_color = Color(1.0, 1.0, 1.0)
			key_light.light_energy = 0.35
			fill_light.light_energy = 0.0
			light_azimuth = -90.0
			light_elevation = -12.0
			_update_light()
			orbit_target = Vector3(0, 0.825, 0)
			orbit_yaw = deg_to_rad(90.0)
			orbit_pitch = deg_to_rad(0.0)
			orbit_dist = compare_ball_dist
			camera.fov = compare_ball_fov
			_update_orbit_camera()
		elif compare_frames >= 10:
			_save_path_shot(compare_out_dir.path_join("compare-godot-magicball.png"))
			get_tree().quit(0)

func _save_path_shot(out_path: String) -> void:
	var img := get_viewport().get_texture().get_image()
	if img != null and not img.is_empty():
		img.save_png(out_path)
		print("[compare] Saved ", out_path)

func _step_shot_mode() -> void:
	shot_frames += 1
	if shot_stage == 0:
		if shot_frames == 1:
			tabs.current_tab = 0
			cutscene.enabled = false
			letterbox_top.visible = false
			letterbox_bot.visible = false
			char_rig.apply_character("PC_A")
			target_opt.select(0)
			clip_opt.select(3) # Skill Slash
			active_clip = "Skill Slash"
			elapsed = 0.45
			particles.stop()
			orbit_yaw = 0.42
			orbit_pitch = 0.20
			orbit_dist = 3.15
			_update_orbit_camera()
		elif shot_frames >= 12:
			_save_shot("viewer-character-npr.png")
			shot_stage = 1
			shot_frames = 0
	elif shot_stage == 1:
		if shot_frames == 1:
			tabs.current_tab = 1
			char_rig.apply_character("PC_C")
			target_opt.select(2)
			_refresh_fx_timeline_options("PC_C")
			clip_opt.select(4) # Awakening
			active_clip = "Awakening"
			elapsed = 0.85
			var fx_idx := mini(1, particles.presets.size() - 1)
			fx_opt.select(fx_idx)
			particles.apply_preset(fx_idx)
			particles.size_scale = 0.90
			particles.update_tuning()
			particles.burst()
			orbit_yaw = -0.36
			orbit_pitch = 0.16
			orbit_dist = 3.45
			_update_orbit_camera()
		elif shot_frames >= 28:
			_save_shot("viewer-particles.png")
			shot_stage = 2
			shot_frames = 0
	elif shot_stage == 2:
		if shot_frames == 1:
			tabs.current_tab = 2
			char_rig.apply_character("PC_E")
			target_opt.select(4)
			var c_idx := mini(3, cutscene.sequences.size() - 1)
			cs_opt.select(c_idx)
			cutscene.active_idx = c_idx
			cutscene.enabled = true
			cutscene.letterbox = true
			letterbox_top.visible = true
			letterbox_bot.visible = true
			elapsed = cutscene.get_duration() * 0.42
			particles.size_scale = 0.75
			particles.burst()
		elif shot_frames >= 14:
			_save_shot("viewer-cutscene.png")
			shot_stage = 3
			shot_frames = 0
	elif shot_stage == 3:
		if shot_frames == 1:
			tabs.current_tab = 3
			cutscene.enabled = false
			letterbox_top.visible = false
			letterbox_bot.visible = false
			particles.stop()
			char_rig.apply_character("PC_B")
			target_opt.select(1)
			clip_opt.select(0) # Idle
			char_rig.show_bones = true
			active_clip = "Idle"
			for mat in char_rig.materials.values():
				if mat.next_pass is ShaderMaterial:
					mat.next_pass.set_shader_parameter("outline_thickness", 0.016)
					mat.next_pass.set_shader_parameter("outline_color", Color(0.08, 0.04, 0.14))
				mat.set_shader_parameter("shadow_color", Color(0.46, 0.56, 0.90, 0.58))
				mat.set_shader_parameter("rim_intensity", 0.95)
			char_rig.materials["weapon"].set_shader_parameter("glow_power", 9.0)
			orbit_yaw = 0.48
			orbit_pitch = 0.18
			orbit_dist = 3.10
			_update_orbit_camera()
		elif shot_frames >= 10:
			_save_shot("viewer-material-tuning.png")
			get_tree().quit(0)

func _save_shot(filename: String) -> void:
	var img := get_viewport().get_texture().get_image()
	if img != null and not img.is_empty():
		var out_path := shot_mode_dir.path_join(filename)
		img.save_png(out_path)
		print("[shot] Saved ", out_path)
