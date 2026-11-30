extends Node2D

## FTL: Faster Than Light — Godot 4.7.2 Data-Driven Restoration
## Loads real blueprints, ship layouts, sprites, events, and OGG/WAV audio directly from C:\Temp\FTL\ftl.dat.vanilla.

const SAVE_PATH := "user://ftl_godot_run_v1.json"
const REPAIR_COST_BY_SECTOR := [2, 2, 3, 3, 3, 4, 4, 4]
const START_SCRAP_BY_DIFF := [30, 10, 10]
const SCRAP_MULT_BY_DIFF := [1.10, 1.00, 0.80]

var pkg: FTLPkg
var db: FTLDatabase
var profile: FTLProfile
var audio: FTLAudio
var battle_view: FTLBattleView
var sector_map: FTLSectorMap
var player_ship: FTLShip
var enemy_ship: FTLShip

# Run state
var mode: String = "hangar" # hangar, play, victory, defeat
var difficulty: int = 0     # 0=Easy, 1=Normal, 2=Hard
var selected_hangar_idx: int = 0
var selected_crew_id: int = -1
var selected_boarder_id: int = -1
var targeting_weapon_idx: int = -1
var special_target_mode: String = "" # "", "tp_send", "tp_back", "hack", "mind"
var paused: bool = false
var power_remove_mode: bool = false
var in_combat: bool = false
var active_event: Dictionary = {}
var current_store_inventory: Dictionary = {}
var ships_defeated: int = 0
var scrap_collected: int = 0
var boss_saved_crew_count: int = -1
var boss_saved_ai_active: bool = false
var hazard_timer: float = 11.0
var status_banner_text: String = ""
var status_banner_time: float = 0.0
var test_mode: bool = false
var test_tab: String = "combat" # combat, weapons, augments, systems
var test_search: String = ""
var test_weapon_type_filter: String = "ALL"
var test_enemy_sector_scale: int = 3
var test_replace_when_full: bool = true
var fixed_landscape_configured: bool = false
var is_fullscreen_active: bool = false
var active_ship_event_id: String = ""
var pending_ship_event_id: String = ""
var profile_ach_filter: String = "all"
var run_reached_one_hull: bool = false

# UI nodes
var ui_layer: CanvasLayer
var ui_root: Control
var hangar_panel: PanelContainer
var hud_root: Control
var modal_overlay: ColorRect
var modal_card: PanelContainer
var modal_box: VBoxContainer
var modal_kind: String = ""
var ui_font: Font
var hud_refs: Dictionary = {}
var hangar_refs: Dictionary = {}
var _hud_accum: float = 0.0


func _ready() -> void:
	if OS.has_feature("web") and JavaScriptBridge.eval("Boolean(window.__FTL_CATALOG_PREVIEW_MODE)") == true:
		get_tree().call_deferred("change_scene_to_file", "res://scenes/ftl_catalog_web_preview.tscn")
		return
	if get_tree() != null and get_tree().root != null:
		get_tree().root.set_meta("playhub_native_touch_controls", true)
	_configure_fixed_landscape_fullscreen()
	_install_ui_font()

	pkg = FTLPkg.new()
	pkg.auto_open()
	pkg.data_pack_ready.connect(_on_web_data_pack_ready)
	pkg.profile_ready.connect(_on_web_profile_ready)
	pkg.texture_loaded.connect(_on_web_texture_loaded)
	db = FTLDatabase.new()
	db.load_all(pkg)

	profile = FTLProfile.new()
	profile.auto_load()

	audio = FTLAudio.new()
	audio.name = "FTLAudio"
	add_child(audio)
	audio.setup(pkg, db)

	battle_view = FTLBattleView.new()
	battle_view.name = "BattleView"
	add_child(battle_view)
	battle_view.setup(pkg, db)
	battle_view.enemy_room_clicked.connect(_on_enemy_room_clicked)
	battle_view.enemy_room_right_clicked.connect(_on_enemy_room_right_clicked)
	battle_view.enemy_beam_aimed.connect(_on_enemy_beam_aimed)
	battle_view.player_room_clicked.connect(_on_player_room_clicked)
	battle_view.player_door_clicked.connect(_on_player_door_clicked)
	battle_view.crew_clicked.connect(_on_crew_clicked)
	battle_view.boarder_clicked.connect(_on_boarder_clicked)

	sector_map = FTLSectorMap.new()

	ui_layer = CanvasLayer.new()
	ui_layer.name = "HUDLayer"
	add_child(ui_layer)
	ui_root = Control.new()
	ui_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	ui_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_root.theme = _build_theme()
	ui_layer.add_child(ui_root)

	_build_hangar_ui()
	_build_hud_ui()
	_build_modal_ui()

	_show_hangar()
	if not pkg.is_loaded and (OS.has_feature("web") or not OS.get_environment("FTL_WEB_BASE_URL").is_empty()):
		if pkg.start_web_bootstrap(self):
			hangar_refs["src_badge"].text = "Web FTL 데이터 스트리밍 중 (/ftl-pkg/xml-bundle.json)..."
	print("FTL_GODOT_READY | archive=%s | entries=%d | ships=%d | weapons=%d | events=%d" % [
		pkg.archive_path if pkg.is_loaded else "fallback",
		pkg.entry_count, db.ships.size(), db.weapons.size(), db.events.size()
	])


func _on_web_data_pack_ready(ok: bool) -> void:
	if ok:
		db.load_all(pkg)
		if mode == "hangar":
			_show_hangar()
		print("FTL_WEB_DATA_READY | entries=%d | ships=%d | weapons=%d | events=%d" % [
			pkg.entry_count, db.ships.size(), db.weapons.size(), db.events.size()
		])
	else:
		hangar_refs["src_badge"].text = "Web 독립 실행 모드 (내장 FTL 폴백 데이터)"


func _on_web_profile_ready(profile_data: Dictionary) -> void:
	if not profile_data.is_empty():
		profile.load_from_dict(profile_data)
		if mode == "hangar":
			_show_hangar()
		print("FTL_WEB_PROFILE_READY | games=%d | victories=%d | achievements=%d" % [
			int(profile.stats.get("total_games", 0)),
			int(profile.stats.get("total_victories", 0)),
			profile.achievements.size()
		])


func _on_web_texture_loaded(_rel_path: String) -> void:
	if mode == "hangar" and not db.player_ship_ids.is_empty():
		var sid := db.player_ship_ids[clampi(selected_hangar_idx, 0, db.player_ship_ids.size() - 1)]
		var bp: Dictionary = db.ships.get(sid, {})
		var img_n := str(bp.get("img", "kestral"))
		var tex := pkg.load_texture("ship/%s_base.png" % img_n)
		if tex != null:
			hangar_refs["preview_tex"].texture = tex
	if battle_view != null:
		battle_view.queue_redraw()


func _exit_tree() -> void:
	if pkg != null:
		pkg.close()
	if ThemeDB.fallback_font == ui_font:
		ThemeDB.fallback_font = null


func _configure_fixed_landscape_fullscreen() -> void:
	fixed_landscape_configured = true
	var ds_name := DisplayServer.get_name().to_lower()
	var is_headless := ds_name.contains("headless")
	# Lock fixed primary landscape on mobile/handheld (no sensor auto-rotation)
	if not is_headless and DisplayServer.has_feature(DisplayServer.FEATURE_ORIENTATION):
		DisplayServer.screen_set_orientation(DisplayServer.SCREEN_LANDSCAPE)
	if OS.has_feature("web"):
		var js := """
(function () {
  if (window.__PLAYHUB_LANDSCAPE_CTRL__) {
    window.__FTL_FULLSCREEN_CTRL__ = window.__PLAYHUB_LANDSCAPE_CTRL__;
    window.__PLAYHUB_LANDSCAPE_CTRL__.refresh();
    return;
  }
  if (window.__FTL_FULLSCREEN_CTRL__) {
    window.__FTL_FULLSCREEN_CTRL__.refresh();
    return;
  }
  var iwDesc = Object.getOwnPropertyDescriptor(window, 'innerWidth');
  var ihDesc = Object.getOwnPropertyDescriptor(window, 'innerHeight');
  var origInnerW = function () {
    var v = (iwDesc && iwDesc.get) ? iwDesc.get.call(window) : document.documentElement.clientWidth;
    return Math.max(1, Math.round(v || window.screen.width || 1280));
  };
  var origInnerH = function () {
    var v = (ihDesc && ihDesc.get) ? ihDesc.get.call(window) : document.documentElement.clientHeight;
    return Math.max(1, Math.round(v || window.screen.height || 720));
  };
  function isVirtualLandscape() {
    return origInnerH() > origInnerW();
  }

  // Expose virtual landscape innerWidth/innerHeight to Godot's GodotDisplayScreen.updateSize()
  try {
    if (!iwDesc || iwDesc.configurable) {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        get: function () { return isVirtualLandscape() ? origInnerH() : origInnerW(); }
      });
    }
    if (!ihDesc || ihDesc.configurable) {
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        get: function () { return isVirtualLandscape() ? origInnerW() : origInnerH(); }
      });
    }
  } catch (_) {}

  // Exact 90deg clockwise inverse mapping for MouseEvent / PointerEvent / Touch coordinates
  // Visual transform: canvas (L=realH x S=realW) centered + rotate(90deg)
  // Screen (cx, cy) -> Canvas unrotated (u, v) = (cy, realW - cx)
  try {
    var meX = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'clientX');
    var meY = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'clientY');
    if (meX && meY && meX.configurable && meY.configurable && !window.__FTL_MOUSE_PATCHED__) {
      window.__FTL_MOUSE_PATCHED__ = true;
      Object.defineProperty(MouseEvent.prototype, 'clientX', {
        configurable: true,
        get: function () { return isVirtualLandscape() ? meY.get.call(this) : meX.get.call(this); }
      });
      Object.defineProperty(MouseEvent.prototype, 'clientY', {
        configurable: true,
        get: function () { return isVirtualLandscape() ? (origInnerW() - meX.get.call(this)) : meY.get.call(this); }
      });
    }
    var mvX = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'movementX');
    var mvY = Object.getOwnPropertyDescriptor(MouseEvent.prototype, 'movementY');
    if (mvX && mvY && mvX.configurable && mvY.configurable && !window.__FTL_MOVE_PATCHED__) {
      window.__FTL_MOVE_PATCHED__ = true;
      Object.defineProperty(MouseEvent.prototype, 'movementX', {
        configurable: true,
        get: function () { return isVirtualLandscape() ? mvY.get.call(this) : mvX.get.call(this); }
      });
      Object.defineProperty(MouseEvent.prototype, 'movementY', {
        configurable: true,
        get: function () { return isVirtualLandscape() ? (-mvX.get.call(this)) : mvY.get.call(this); }
      });
    }
  } catch (_) {}

  try {
    if (typeof Touch !== 'undefined' && Touch.prototype && !window.__FTL_TOUCH_PATCHED__) {
      var tX = Object.getOwnPropertyDescriptor(Touch.prototype, 'clientX');
      var tY = Object.getOwnPropertyDescriptor(Touch.prototype, 'clientY');
      if (tX && tY && tX.configurable && tY.configurable) {
        window.__FTL_TOUCH_PATCHED__ = true;
        Object.defineProperty(Touch.prototype, 'clientX', {
          configurable: true,
          get: function () { return isVirtualLandscape() ? tY.get.call(this) : tX.get.call(this); }
        });
        Object.defineProperty(Touch.prototype, 'clientY', {
          configurable: true,
          get: function () { return isVirtualLandscape() ? (origInnerW() - tX.get.call(this)) : tY.get.call(this); }
        });
      }
    }
  } catch (_) {}

  try {
    var vp = document.querySelector('meta[name="viewport"]');
    if (!vp) {
      vp = document.createElement('meta');
      vp.name = 'viewport';
      document.head.appendChild(vp);
    }
    vp.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';
    if (!document.getElementById('ftl-fixed-landscape-style')) {
      var st = document.createElement('style');
      st.id = 'ftl-fixed-landscape-style';
      st.textContent = [
        'html, body { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100dvh !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; background: #05080c !important; touch-action: none !important; overscroll-behavior: none !important; }',
        '#canvas { display: block !important; touch-action: none !important; }'
      ].join('\\n');
      document.head.appendChild(st);
    }
  } catch (_) {}

  var canvas = document.getElementById('canvas');
  if (canvas && !canvas.__ftlBcrPatched) {
    canvas.__ftlBcrPatched = true;
    var origBcr = canvas.getBoundingClientRect.bind(canvas);
    canvas.getBoundingClientRect = function () {
      if (isVirtualLandscape()) {
        var lw = origInnerH();
        var lh = origInnerW();
        return { x: 0, y: 0, left: 0, top: 0, width: lw, height: lh, right: lw, bottom: lh, toJSON: function () { return this; } };
      }
      return origBcr();
    };
  }

  var applying = false;
  function applyCanvasLayout(triggerResize) {
    var c = document.getElementById('canvas');
    if (!c) return;
    var rw = origInnerW();
    var rh = origInnerH();
    // Do NOT overwrite c.width/c.height/c.style.width/c.style.height here!
    // Let GodotDisplayScreen.updateSize() read our virtual innerWidth/innerHeight,
    // resize canvas + WebGL viewport (_updateGL), and keep Godot DisplayServer in sync.
    if (rh > rw) {
      // Portrait browser (e.g. mobile in-app / Chrome Custom Tab): rotate landscape canvas 90deg CW to fill 100%!
      c.style.position = 'fixed';
      c.style.top = '50%';
      c.style.left = '50%';
      c.style.margin = '0';
      c.style.transformOrigin = 'center center';
      c.style.transform = 'translate(-50%, -50%) rotate(90deg)';
    } else {
      c.style.position = 'fixed';
      c.style.top = '0';
      c.style.left = '0';
      c.style.margin = '0';
      c.style.transformOrigin = 'center center';
      c.style.transform = 'none';
    }
    if (triggerResize && !applying) {
      applying = true;
      try { window.dispatchEvent(new Event('resize')); } catch (_) {}
      setTimeout(function () { applying = false; }, 30);
    }
  }

  function isFs() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }
  function lockLandscape() {
    try {
      if (screen && screen.orientation && typeof screen.orientation.lock === 'function') {
        screen.orientation.lock('landscape-primary').catch(function () {
          try { screen.orientation.lock('landscape').catch(function () {}); } catch (_) {}
        });
      }
    } catch (_) {}
    applyCanvasLayout(true);
  }
  function notifyParent(action) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'playhub:request_fullscreen',
          action: action,
          orientation: 'landscape-primary'
        }, '*');
      }
    } catch (_) {}
  }
  function enter() {
    notifyParent('enter');
    try {
      var el = document.documentElement || document.getElementById('canvas') || document.body;
      var req = el && (el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen);
      if (!isFs() && typeof req === 'function') {
        var res = req.call(el, { navigationUI: 'hide' });
        if (res && typeof res.then === 'function') {
          res.then(lockLandscape).catch(lockLandscape);
        } else {
          lockLandscape();
        }
      } else {
        lockLandscape();
      }
    } catch (_) {
      lockLandscape();
    }
  }
  function exit() {
    notifyParent('exit');
    try {
      var ex = document.exitFullscreen || document.webkitExitFullscreen;
      if (isFs() && typeof ex === 'function') {
        var r = ex.call(document);
        if (r && typeof r.catch === 'function') r.catch(function () {});
      }
    } catch (_) {}
    setTimeout(function () { applyCanvasLayout(true); }, 60);
  }
  function toggle() {
    if (isFs()) exit();
    else enter();
  }
  window.__FTL_FULLSCREEN_CTRL__ = {
    enter: enter,
    exit: exit,
    toggle: toggle,
    lockLandscape: lockLandscape,
    refresh: function () { applyCanvasLayout(true); },
    isFullscreen: isFs,
    isVirtualLandscape: isVirtualLandscape
  };
  var armed = true;
  function onFirstGesture() {
    if (!armed) return;
    armed = false;
    enter();
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('touchstart', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
  }
  window.addEventListener('pointerdown', onFirstGesture, true);
  window.addEventListener('touchstart', onFirstGesture, true);
  window.addEventListener('keydown', onFirstGesture, true);
  window.addEventListener('resize', function () {
    if (!applying) applyCanvasLayout(false);
  });
  window.addEventListener('orientationchange', function () {
    setTimeout(function () { applyCanvasLayout(true); }, 80);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', function () {
      applyCanvasLayout(true);
    });
  }
  document.addEventListener('fullscreenchange', function () {
    if (isFs()) lockLandscape();
    else setTimeout(function () { applyCanvasLayout(true); }, 60);
  });
  document.addEventListener('webkitfullscreenchange', function () {
    if (isFs()) lockLandscape();
    else setTimeout(function () { applyCanvasLayout(true); }, 60);
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      if (isFs()) lockLandscape();
      else applyCanvasLayout(true);
    }
  });
  // Apply immediately on boot + after Godot first frame so portrait browsers snap to full landscape right away!
  applyCanvasLayout(true);
  setTimeout(function () { applyCanvasLayout(true); }, 120);
  setTimeout(function () { applyCanvasLayout(true); }, 500);
})();
"""
		JavaScriptBridge.eval(js, true)
	elif not is_headless and not OS.has_feature("editor"):
		var has_res_arg := false
		for arg in OS.get_cmdline_args():
			if str(arg).begins_with("--resolution") or str(arg) == "--windowed":
				has_res_arg = true
				break
		if not has_res_arg:
			DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN)
			is_fullscreen_active = true


func _request_fixed_landscape_fullscreen() -> void:
	var ds_name := DisplayServer.get_name().to_lower()
	if ds_name.contains("headless"):
		return
	if DisplayServer.has_feature(DisplayServer.FEATURE_ORIENTATION):
		DisplayServer.screen_set_orientation(DisplayServer.SCREEN_LANDSCAPE)
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.__FTL_FULLSCREEN_CTRL__ && window.__FTL_FULLSCREEN_CTRL__.enter();", true)
		is_fullscreen_active = true
	else:
		var has_res_arg := false
		for arg in OS.get_cmdline_args():
			if str(arg).begins_with("--resolution") or str(arg) == "--windowed":
				has_res_arg = true
				break
		if not has_res_arg and not OS.has_feature("editor"):
			DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN)
			is_fullscreen_active = true


func _toggle_fullscreen() -> void:
	var ds_name := DisplayServer.get_name().to_lower()
	if ds_name.contains("headless"):
		is_fullscreen_active = not is_fullscreen_active
		return
	if DisplayServer.has_feature(DisplayServer.FEATURE_ORIENTATION):
		DisplayServer.screen_set_orientation(DisplayServer.SCREEN_LANDSCAPE)
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.__FTL_FULLSCREEN_CTRL__ && window.__FTL_FULLSCREEN_CTRL__.toggle();", true)
		is_fullscreen_active = not is_fullscreen_active
		_banner("가로모드 고정 전체화면 전환 (F11)")
	else:
		var cur_mode := DisplayServer.window_get_mode()
		if cur_mode == DisplayServer.WINDOW_MODE_FULLSCREEN or cur_mode == DisplayServer.WINDOW_MODE_EXCLUSIVE_FULLSCREEN:
			DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
			is_fullscreen_active = false
			_banner("창 모드 전환 (F11로 전체화면)")
		else:
			DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_FULLSCREEN)
			is_fullscreen_active = true
			_banner("가로모드 고정 전체화면 (F11로 해제)")


func _install_ui_font() -> void:
	var sys := SystemFont.new()
	sys.font_names = PackedStringArray(["Malgun Gothic", "Noto Sans CJK KR", "Segoe UI", "DejaVu Sans", "sans-serif"])
	var bundled: FontFile = null
	if FileAccess.file_exists("res://assets/fonts/ftl-ui.txt"):
		var raw := FileAccess.get_file_as_string("res://assets/fonts/ftl-ui.txt").strip_edges()
		if not raw.is_empty():
			bundled = FontFile.new()
			bundled.data = Marshalls.base64_to_raw(raw)
			if not OS.has_feature("web"):
				bundled.fallbacks = [sys]
	ui_font = bundled if bundled != null else sys
	ThemeDB.fallback_font = ui_font


func _build_theme() -> Theme:
	var t := Theme.new()
	t.default_font = ui_font
	t.default_font_size = 14
	for cls in ["Label", "Button", "LineEdit", "RichTextLabel"]:
		t.set_color("font_color", cls, Color("e6f0f7"))
		t.set_color("font_hover_color", cls, Color("7eff8b"))
		t.set_color("font_pressed_color", cls, Color("ffd54f"))
		t.set_color("font_disabled_color", cls, Color("687785"))
	t.set_stylebox("normal", "Button", _box(Color("182532"), Color("496882"), 6, 8))
	t.set_stylebox("hover", "Button", _box(Color("223648"), Color("7eff8b"), 6, 8))
	t.set_stylebox("pressed", "Button", _box(Color("2d475c"), Color("ffd54f"), 6, 8))
	t.set_stylebox("disabled", "Button", _box(Color("111922"), Color("2a3947"), 6, 8))
	t.set_stylebox("panel", "PanelContainer", _box(Color(0.07, 0.11, 0.16, 0.94), Color("4e708e"), 8, 12))
	t.set_stylebox("normal", "LineEdit", _box(Color("0e1620"), Color("496882"), 5, 6))
	return t


func _box(bg: Color, border: Color, radius: int = 6, pad: int = 8) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(1 if border.a > 0.0 else 0)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = pad
	sb.content_margin_right = pad
	sb.content_margin_top = pad
	sb.content_margin_bottom = pad
	return sb


func _mk_label(txt: String, sz: int = 14, col: Color = Color("e6f0f7"), wrap: bool = false) -> Label:
	var l := Label.new()
	l.text = txt
	l.add_theme_font_size_override("font_size", sz)
	l.add_theme_color_override("font_color", col)
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return l


func _mk_btn(txt: String, cb: Callable, primary: bool = false) -> Button:
	var b := Button.new()
	b.text = txt
	b.pressed.connect(cb)
	b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	if primary:
		b.add_theme_stylebox_override("normal", _box(Color("23563a"), Color("7eff8b"), 6, 10))
		b.add_theme_stylebox_override("hover", _box(Color("2d724c"), Color("b7ffbf"), 6, 10))
		b.add_theme_color_override("font_color", Color("eaffef"))
	return b


# ==================== HANGAR UI ====================
func _build_hangar_ui() -> void:
	hangar_panel = PanelContainer.new()
	hangar_panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	hangar_panel.offset_left = -520
	hangar_panel.offset_right = 520
	hangar_panel.offset_top = -315
	hangar_panel.offset_bottom = 315
	ui_root.add_child(hangar_panel)

	var root_v := VBoxContainer.new()
	root_v.add_theme_constant_override("separation", 10)
	hangar_panel.add_child(root_v)

	var head := HBoxContainer.new()
	root_v.add_child(head)
	var title_l := _mk_label("FTL: FASTER THAN LIGHT · GODOT 4 RESTORATION", 24, Color("7eff8b"))
	title_l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(title_l)
	var src_badge := _mk_label("", 12, Color("93b9d8"))
	head.add_child(src_badge)
	hangar_refs["src_badge"] = src_badge

	var split := HBoxContainer.new()
	split.size_flags_vertical = Control.SIZE_EXPAND_FILL
	split.add_theme_constant_override("separation", 14)
	root_v.add_child(split)

	# Left: Ship list scroll
	var left_v := VBoxContainer.new()
	left_v.custom_minimum_size.x = 270
	split.add_child(left_v)
	left_v.add_child(_mk_label("함선 격납고 (SHIP HANGAR)", 14, Color("ffd54f")))
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	left_v.add_child(scroll)
	var list_box := VBoxContainer.new()
	list_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	list_box.add_theme_constant_override("separation", 4)
	scroll.add_child(list_box)
	hangar_refs["ship_list"] = list_box

	# Right: Ship preview + details
	var right_v := VBoxContainer.new()
	right_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right_v.add_theme_constant_override("separation", 8)
	split.add_child(right_v)

	var preview_frame := PanelContainer.new()
	preview_frame.custom_minimum_size = Vector2(680, 250)
	preview_frame.add_theme_stylebox_override("panel", _box(Color(0.03, 0.05, 0.08, 0.95), Color("3c5973"), 6, 8))
	right_v.add_child(preview_frame)
	var preview_tex := TextureRect.new()
	preview_tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	preview_tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	preview_frame.add_child(preview_tex)
	hangar_refs["preview_tex"] = preview_tex

	var ship_title := _mk_label("The Kestrel", 20, Color("ffffff"))
	right_v.add_child(ship_title)
	hangar_refs["ship_title"] = ship_title

	var ship_desc := _mk_label("", 13, Color("b8cde0"), true)
	right_v.add_child(ship_desc)
	hangar_refs["ship_desc"] = ship_desc

	var ship_stats := _mk_label("", 13, Color("9ce8b2"), true)
	right_v.add_child(ship_stats)
	hangar_refs["ship_stats"] = ship_stats

	var name_row := HBoxContainer.new()
	right_v.add_child(name_row)
	name_row.add_child(_mk_label("함선 이름: ", 14, Color("c4d8ea")))
	var name_edit := LineEdit.new()
	name_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name_row.add_child(name_edit)
	hangar_refs["name_edit"] = name_edit

	var diff_row := HBoxContainer.new()
	diff_row.add_theme_constant_override("separation", 8)
	right_v.add_child(diff_row)
	diff_row.add_child(_mk_label("난이도: ", 14, Color("c4d8ea")))
	var diff_btns: Array = []
	var diff_names: Array[String] = ["쉬움 (EASY)", "보통 (NORMAL)", "어려움 (HARD)"]
	for d_i in range(3):
		var dname: String = diff_names[d_i]
		var db_btn := _mk_btn(dname, func(): _set_difficulty(d_i))
		diff_row.add_child(db_btn)
		diff_btns.append(db_btn)
	hangar_refs["diff_btns"] = diff_btns

	var foot := HBoxContainer.new()
	foot.add_theme_constant_override("separation", 10)
	root_v.add_child(foot)
	var hint := _mk_label("Space 정지 · 1-4 무기 · G 불사신 · F9 테스트 · T/Y 보딩 · H 해킹 · N 마인드 · Z/X 문 · J 지도", 12, Color("8da8c2"))
	hint.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	foot.add_child(hint)
	var prof_btn := _mk_btn("프로필", _open_profile_modal)
	foot.add_child(prof_btn)
	hangar_refs["prof_btn"] = prof_btn
	var fs_h_btn := _mk_btn("전체화면(F11)", _toggle_fullscreen)
	foot.add_child(fs_h_btn)
	hangar_refs["fs_btn"] = fs_h_btn
	var cont_btn := _mk_btn("이어하기", _continue_saved_run)
	foot.add_child(cont_btn)
	hangar_refs["cont_btn"] = cont_btn
	var test_start_btn := _mk_btn("테스트 모드 (불사신)", _start_test_run)
	test_start_btn.add_theme_stylebox_override("normal", _box(Color("3f2f0d"), Color("ffd54f"), 6, 10))
	test_start_btn.add_theme_stylebox_override("hover", _box(Color("594312"), Color("ffe57f"), 6, 10))
	test_start_btn.add_theme_color_override("font_color", Color("fff4c2"))
	foot.add_child(test_start_btn)
	hangar_refs["test_start_btn"] = test_start_btn
	var start_btn := _mk_btn("출항 시작 (START RUN)", _start_new_run, true)
	start_btn.custom_minimum_size.x = 175
	foot.add_child(start_btn)
	hangar_refs["start_btn"] = start_btn


func _show_hangar() -> void:
	mode = "hangar"
	in_combat = false
	paused = false
	special_target_mode = ""
	_close_modal()
	hangar_panel.visible = true
	hud_root.visible = false
	enemy_ship = null
	battle_view.set_ships(null, null)
	battle_view.set_backdrop(0, false, "")
	audio.play_track("title", false)

	var prof_txt := " · 프로필: %d승/%d전" % [int(profile.stats.get("total_victories", 0)), int(profile.stats.get("total_games", 0))] if (profile != null and profile.loaded) else ""
	if pkg.is_loaded and pkg.embedded_mode:
		hangar_refs["src_badge"].text = "FTL 내장 에셋 100%% (%d함선 · %d무기 · %d사건 · %d개)%s" % [db.ships.size(), db.weapons.size(), db.events.size(), pkg.entry_count, prof_txt]
	elif pkg.is_loaded:
		hangar_refs["src_badge"].text = "FTL 데이터 연결됨: %s (%d개 에셋)%s" % [pkg.archive_path.get_file(), pkg.entry_count, prof_txt]
	else:
		hangar_refs["src_badge"].text = "독립 실행 모드 (%d함선 · %d무기 · %d사건)%s" % [db.ships.size(), db.weapons.size(), db.events.size(), prof_txt]
	hangar_refs["cont_btn"].visible = FileAccess.file_exists(SAVE_PATH)

	var list_box: VBoxContainer = hangar_refs["ship_list"]
	for c in list_box.get_children():
		c.queue_free()
	for i in range(db.player_ship_ids.size()):
		var sid := db.player_ship_ids[i]
		var bp: Dictionary = db.ships.get(sid, {})
		var unlocked := profile == null or profile.is_ship_unlocked(sid)
		var badge := profile.get_ship_victory_badge(sid) if profile != null else ""
		var prefix := ("[LOCK] " if not unlocked else (badge + " " if not badge.is_empty() else ""))
		var label_txt := "%s%s — %s" % [prefix, str(bp.get("class_name", sid)), str(bp.get("name", sid))]
		var btn := _mk_btn(label_txt, func(): _select_hangar_ship(i))
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		if not unlocked:
			btn.add_theme_color_override("font_color", Color("6d7e8d"))
		list_box.add_child(btn)
	_select_hangar_ship(clampi(selected_hangar_idx, 0, maxi(0, db.player_ship_ids.size() - 1)))
	_set_difficulty(difficulty)


func _select_hangar_ship(idx: int) -> void:
	if db.player_ship_ids.is_empty():
		return
	selected_hangar_idx = clampi(idx, 0, db.player_ship_ids.size() - 1)
	var sid := db.player_ship_ids[selected_hangar_idx]
	var bp: Dictionary = db.ships.get(sid, {})
	var unlocked := profile == null or profile.is_ship_unlocked(sid)
	var badge := profile.get_ship_victory_badge(sid) if profile != null else ""
	var best_sc := profile.get_ship_best_score(sid) if profile != null else 0
	var badge_str := ("  [" + badge + "]") if not badge.is_empty() else ("  [미해금 - 프로필에서 전체 언락 가능]" if not unlocked else "")
	hangar_refs["ship_title"].text = "%s (%s)%s" % [str(bp.get("name", sid)), str(bp.get("class_name", "")), badge_str]
	hangar_refs["ship_desc"].text = str(bp.get("desc", ""))
	hangar_refs["name_edit"].text = str(bp.get("name", "The Kestrel"))
	if hangar_refs.has("start_btn"):
		hangar_refs["start_btn"].disabled = not unlocked

	var wp_names: Array[String] = []
	for w in bp.get("weapons", []):
		wp_names.append(str(db.weapons.get(str(w), {}).get("short", str(w))))
	var aug_names: Array[String] = []
	for a in bp.get("augments", []):
		aug_names.append(str(db.augments.get(str(a), {}).get("title", str(a))))
	var best_line := ("  |  최고 기록: %d점" % best_sc) if best_sc > 0 else ""
	hangar_refs["ship_stats"].text = "선체: %d  |  원자로: %d  |  승무원: %d (%s)%s\n무기: %s  |  보조장치: %s" % [
		int(bp.get("health", 30)),
		int(bp.get("maxPower", 8)),
		(bp.get("crew", []) as Array).size(),
		", ".join(PackedStringArray(bp.get("crew", []))),
		best_line,
		", ".join(PackedStringArray(wp_names)) if not wp_names.is_empty() else "없음",
		", ".join(PackedStringArray(aug_names)) if not aug_names.is_empty() else "없음",
	]

	var tex: Texture2D = null
	if pkg.is_loaded:
		var img_n := str(bp.get("img", "kestral"))
		tex = pkg.load_texture("ship/%s_base.png" % img_n)
		if tex == null:
			tex = pkg.load_texture("customizeUI/miniship_%s.png" % img_n)
	if tex == null:
		var lay := db.get_ship_layout(str(bp.get("layout", "kestral")))
		tex = FTLStandaloneAssets.get_ship_preview_texture(str(lay.get("hull_style", "kestrel")))
	hangar_refs["preview_tex"].texture = tex


func _set_difficulty(d: int) -> void:
	difficulty = clampi(d, 0, 2)
	var btns: Array = hangar_refs.get("diff_btns", [])
	for i in range(btns.size()):
		var b: Button = btns[i]
		b.add_theme_stylebox_override("normal", _box(Color("28523d") if i == difficulty else Color("182532"), Color("7eff8b") if i == difficulty else Color("496882"), 6, 8))


# ==================== HUD UI ====================
func _build_hud_ui() -> void:
	hud_root = Control.new()
	hud_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hud_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ui_root.add_child(hud_root)

	# TOP BAR
	var top_panel := PanelContainer.new()
	top_panel.position = Vector2(10, 8)
	top_panel.size = Vector2(1260, 62)
	top_panel.add_theme_stylebox_override("panel", _box(Color(0.06, 0.09, 0.13, 0.9), Color("45627d"), 6, 8))
	hud_root.add_child(top_panel)

	var top_h := HBoxContainer.new()
	top_h.add_theme_constant_override("separation", 6)
	top_panel.add_child(top_h)

	var hull_lbl := _mk_label("HULL 30/30", 14, Color("7eff8b"))
	top_h.add_child(hull_lbl)
	hud_refs["hull_lbl"] = hull_lbl

	var sh_lbl := _mk_label("SH ●●", 14, Color("5cd6ff"))
	top_h.add_child(sh_lbl)
	hud_refs["sh_lbl"] = sh_lbl

	var res_box := HBoxContainer.new()
	res_box.add_theme_constant_override("separation", 4)
	top_h.add_child(res_box)
	for r_item in [["fuel", "16"], ["missiles", "8"], ["drones", "2"], ["scrap", "30"]]:
		var ic := TextureRect.new()
		ic.custom_minimum_size = Vector2(18, 18)
		ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		res_box.add_child(ic)
		hud_refs["icon_" + r_item[0]] = ic
		var rl := _mk_label(r_item[1], 13, Color("ffd54f"))
		res_box.add_child(rl)
		hud_refs["res_" + r_item[0]] = rl

	var stat_lbl := _mk_label("EVA 15% O2 100%", 13, Color("b8d8ee"))
	top_h.add_child(stat_lbl)
	hud_refs["stat_lbl"] = stat_lbl

	var sec_lbl := _mk_label("S1", 12, Color("d8e6f2"))
	sec_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sec_lbl.clip_text = true
	sec_lbl.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	top_h.add_child(sec_lbl)
	hud_refs["sec_lbl"] = sec_lbl

	var btn_jump := _mk_btn("JUMP(J)", _open_star_map, true)
	top_h.add_child(btn_jump)
	hud_refs["btn_jump"] = btn_jump
	var btn_ship := _mk_btn("SHIP(U)", _open_upgrades)
	top_h.add_child(btn_ship)
	var btn_store := _mk_btn("STORE", _open_store)
	btn_store.visible = false
	top_h.add_child(btn_store)
	hud_refs["btn_store"] = btn_store
	var btn_god := _mk_btn("GOD", _toggle_god_mode)
	top_h.add_child(btn_god)
	hud_refs["btn_god"] = btn_god
	var btn_test := _mk_btn("TEST(F9)", _open_test_modal)
	top_h.add_child(btn_test)
	hud_refs["btn_test"] = btn_test
	var btn_pause := _mk_btn("PAUSE", _toggle_pause)
	top_h.add_child(btn_pause)
	hud_refs["btn_pause"] = btn_pause
	var btn_fs := _mk_btn("FS", _toggle_fullscreen)
	top_h.add_child(btn_fs)
	hud_refs["btn_fs"] = btn_fs
	top_h.add_child(_mk_btn("HANGAR", _show_hangar))

	# LEFT CREW PANEL
	var crew_panel := PanelContainer.new()
	crew_panel.position = Vector2(10, 80)
	crew_panel.size = Vector2(150, 310)
	crew_panel.add_theme_stylebox_override("panel", _box(Color(0.06, 0.09, 0.13, 0.85), Color("3c566e"), 6, 8))
	hud_root.add_child(crew_panel)
	var crew_v := VBoxContainer.new()
	crew_v.add_theme_constant_override("separation", 5)
	crew_panel.add_child(crew_v)
	crew_v.add_child(_mk_label("CREW (F1-F8)", 12, Color("93b9d8")))
	var crew_list := VBoxContainer.new()
	crew_list.add_theme_constant_override("separation", 4)
	crew_v.add_child(crew_list)
	hud_refs["crew_list"] = crew_list
	var st_h := HBoxContainer.new()
	st_h.add_theme_constant_override("separation", 4)
	crew_v.add_child(st_h)
	var b_save_st := _mk_btn("SAVE (S)", func():
		if player_ship != null:
			var n := player_ship.save_crew_stations()
			_banner("승무원 %d명 배치 위치 저장 완료! (R 키로 복귀)" % n)
	)
	b_save_st.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	st_h.add_child(b_save_st)
	var b_ret_st := _mk_btn("RET (R)", func():
		if player_ship != null:
			var n := player_ship.return_crew_to_stations()
			_banner("승무원 %d명 저장된 배치 위치로 복귀 중!" % n if n > 0 else "모든 승무원이 이미 배치 위치에 있습니다.")
	)
	b_ret_st.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	st_h.add_child(b_ret_st)

	# BOTTOM BAR: Reactor + Systems + Weapons + Drones/Doors
	var bot_panel := PanelContainer.new()
	bot_panel.position = Vector2(10, 578)
	bot_panel.size = Vector2(1260, 134)
	bot_panel.add_theme_stylebox_override("panel", _box(Color(0.05, 0.08, 0.12, 0.92), Color("45627d"), 6, 8))
	hud_root.add_child(bot_panel)

	var bot_h := HBoxContainer.new()
	bot_h.add_theme_constant_override("separation", 12)
	bot_panel.add_child(bot_h)

	# Reactor summary
	var react_v := VBoxContainer.new()
	react_v.custom_minimum_size.x = 96
	bot_h.add_child(react_v)
	react_v.add_child(_mk_label("REACTOR", 12, Color("7eff8b")))
	var react_lbl := _mk_label("8 / 8", 20, Color("7eff8b"))
	react_v.add_child(react_lbl)
	hud_refs["react_lbl"] = react_lbl
	var pwr_mode_btn := _mk_btn("전력 +", func():
		power_remove_mode = not power_remove_mode
		var b: Button = hud_refs["pwr_mode_btn"]
		b.text = "전력 -" if power_remove_mode else "전력 +"
		b.add_theme_stylebox_override("normal", _box(Color("5c1f1a") if power_remove_mode else Color("173124"), Color("ff7866") if power_remove_mode else Color("5ee88d"), 4, 4))
		_banner("전력 해제 모드: 시스템·무기를 탭하면 전력을 뺍니다." if power_remove_mode else "전력 공급 모드: 시스템·무기를 탭하면 전력을 올립니다.")
	)
	pwr_mode_btn.custom_minimum_size = Vector2(88, 30)
	pwr_mode_btn.add_theme_stylebox_override("normal", _box(Color("173124"), Color("5ee88d"), 4, 4))
	react_v.add_child(pwr_mode_btn)
	hud_refs["pwr_mode_btn"] = pwr_mode_btn

	# Systems bar container
	var sys_h := HBoxContainer.new()
	sys_h.add_theme_constant_override("separation", 6)
	bot_h.add_child(sys_h)
	hud_refs["sys_h"] = sys_h

	# Weapons rack
	var wpn_v := VBoxContainer.new()
	wpn_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bot_h.add_child(wpn_v)
	var wpn_head := HBoxContainer.new()
	wpn_v.add_child(wpn_head)
	wpn_head.add_child(_mk_label("WEAPONS (1-4)", 12, Color("ffcf5c")))
	var auto_btn := _mk_btn("AUTOFIRE: OFF (V)", _toggle_autofire_all)
	auto_btn.custom_minimum_size.y = 24
	wpn_head.add_child(auto_btn)
	hud_refs["auto_btn"] = auto_btn
	var wpn_h := HBoxContainer.new()
	wpn_h.add_theme_constant_override("separation", 6)
	wpn_v.add_child(wpn_h)
	hud_refs["wpn_h"] = wpn_h

	# Drones & Utilities (Cloak, Teleporter, Hacking, Mind Control, Doors)
	var util_v := VBoxContainer.new()
	util_v.custom_minimum_size.x = 270
	util_v.add_theme_constant_override("separation", 4)
	bot_h.add_child(util_v)
	var drone_h := HBoxContainer.new()
	drone_h.add_theme_constant_override("separation", 4)
	util_v.add_child(drone_h)
	hud_refs["drone_h"] = drone_h

	var spec_h := HBoxContainer.new()
	spec_h.add_theme_constant_override("separation", 4)
	util_v.add_child(spec_h)
	var tp_send_btn := _mk_btn("TP SEND (T)", _on_tp_send_pressed)
	tp_send_btn.custom_minimum_size.y = 26
	spec_h.add_child(tp_send_btn)
	hud_refs["tp_send_btn"] = tp_send_btn
	var tp_back_btn := _mk_btn("TP BACK (Y)", _on_tp_back_pressed)
	tp_back_btn.custom_minimum_size.y = 26
	spec_h.add_child(tp_back_btn)
	hud_refs["tp_back_btn"] = tp_back_btn
	var hack_btn := _mk_btn("HACK (H)", _on_hack_pressed)
	hack_btn.custom_minimum_size.y = 26
	spec_h.add_child(hack_btn)
	hud_refs["hack_btn"] = hack_btn
	var mind_btn := _mk_btn("MIND (N)", _on_mind_pressed)
	mind_btn.custom_minimum_size.y = 26
	spec_h.add_child(mind_btn)
	hud_refs["mind_btn"] = mind_btn

	var door_h := HBoxContainer.new()
	door_h.add_theme_constant_override("separation", 5)
	util_v.add_child(door_h)
	door_h.add_child(_mk_btn("OPEN (Z)", func(): if player_ship: player_ship.open_all_doors_smart()))
	door_h.add_child(_mk_btn("CLOSE (X)", func(): if player_ship: player_ship.set_all_doors_open(false, true)))
	var cloak_btn := _mk_btn("CLOAK (C)", _on_cloak_pressed)
	door_h.add_child(cloak_btn)
	hud_refs["cloak_btn"] = cloak_btn
	var battery_btn := _mk_btn("BAT (B)", _on_battery_pressed)
	door_h.add_child(battery_btn)
	hud_refs["battery_btn"] = battery_btn

	# Pause / Status Banner
	var banner := _mk_label("", 22, Color("ffd54f"))
	banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	banner.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	banner.offset_top = 82
	banner.offset_bottom = 114
	hud_root.add_child(banner)
	hud_refs["banner"] = banner


func _build_modal_ui() -> void:
	modal_overlay = ColorRect.new()
	modal_overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	modal_overlay.color = Color(0.02, 0.03, 0.06, 0.68)
	modal_overlay.visible = false
	ui_root.add_child(modal_overlay)

	modal_card = PanelContainer.new()
	modal_card.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	modal_card.offset_left = -380
	modal_card.offset_right = 380
	modal_card.offset_top = -255
	modal_card.offset_bottom = 255
	modal_overlay.add_child(modal_card)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	modal_card.add_child(scroll)

	modal_box = VBoxContainer.new()
	modal_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	modal_box.add_theme_constant_override("separation", 10)
	scroll.add_child(modal_box)


func _open_modal(kind: String, w: float = 740.0, h: float = 490.0) -> void:
	modal_kind = kind
	modal_overlay.visible = true
	modal_card.offset_left = -w * 0.5
	modal_card.offset_right = w * 0.5
	modal_card.offset_top = -h * 0.5
	modal_card.offset_bottom = h * 0.5
	for c in modal_box.get_children():
		c.queue_free()


func _close_modal() -> void:
	modal_kind = ""
	modal_overlay.visible = false


# ==================== RUN LIFECYCLE ====================
func _start_new_run() -> void:
	_request_fixed_landscape_fullscreen()
	test_mode = false
	var sid := db.player_ship_ids[selected_hangar_idx] if not db.player_ship_ids.is_empty() else "PLAYER_SHIP_HARD"
	player_ship = FTLShip.new()
	player_ship.difficulty = difficulty
	player_ship.init_from_blueprint(db, sid, true, 0)
	var custom_n := str(hangar_refs["name_edit"].text).strip_edges()
	if not custom_n.is_empty():
		player_ship.ship_name = custom_n
	player_ship.scrap = int(START_SCRAP_BY_DIFF[clampi(difficulty, 0, 2)])
	player_ship.fuel = 16
	enemy_ship = null
	ships_defeated = 0
	scrap_collected = 0
	active_ship_event_id = ""
	pending_ship_event_id = ""
	run_reached_one_hull = false
	boss_saved_crew_count = -1
	boss_saved_ai_active = false
	selected_crew_id = int(player_ship.crew[0].id) if not player_ship.crew.is_empty() else -1
	selected_boarder_id = -1
	if selected_crew_id >= 0:
		player_ship.crew[0].selected = true
	targeting_weapon_idx = -1
	special_target_mode = ""
	battle_view.special_target_mode = ""
	in_combat = false
	paused = false

	sector_map.init_campaign(db)
	mode = "play"
	hangar_panel.visible = false
	hud_root.visible = true
	battle_view.clear_combat_fx()
	battle_view.set_ships(player_ship, null)
	battle_view.set_backdrop(0, false, "")
	audio.play_track(sector_map.current_sector_track, false)
	_save_run()
	_rebuild_hud_controls()
	_show_event_modal({
		"text": "Welcome aboard %s! Your mission: carry vital intelligence across 8 sectors to the Federation Base in Sector 8 and defeat the Rebel Flagship.\n\nPress JUMP (J) to open the Star Map and begin your journey." % player_ship.ship_name,
		"choices": [{"text": "Begin Mission (임무 시작)", "event": {}}],
	})


func _start_test_run() -> void:
	_request_fixed_landscape_fullscreen()
	test_mode = true
	var sid := db.player_ship_ids[selected_hangar_idx] if not db.player_ship_ids.is_empty() else "PLAYER_SHIP_HARD"
	player_ship = FTLShip.new()
	player_ship.difficulty = difficulty
	player_ship.init_from_blueprint(db, sid, true, 0)
	var custom_n := str(hangar_refs["name_edit"].text).strip_edges()
	if not custom_n.is_empty():
		player_ship.ship_name = custom_n
	player_ship.god_mode = true
	player_ship.scrap = 9999
	player_ship.fuel = 99
	player_ship.missiles = 99
	player_ship.drone_parts = 99
	player_ship.reactor_max = 25
	player_ship.god_full_restore()
	enemy_ship = null
	ships_defeated = 0
	scrap_collected = 0
	active_ship_event_id = ""
	pending_ship_event_id = ""
	run_reached_one_hull = false
	boss_saved_crew_count = -1
	boss_saved_ai_active = false
	selected_crew_id = int(player_ship.crew[0].id) if not player_ship.crew.is_empty() else -1
	selected_boarder_id = -1
	if selected_crew_id >= 0:
		player_ship.crew[0].selected = true
	targeting_weapon_idx = -1
	special_target_mode = ""
	battle_view.special_target_mode = ""
	in_combat = false
	paused = false

	sector_map.init_campaign(db)
	mode = "play"
	hangar_panel.visible = false
	hud_root.visible = true
	battle_view.clear_combat_fx()
	battle_view.set_ships(player_ship, null)
	battle_view.set_backdrop(0, false, "")
	audio.play_track(sector_map.current_sector_track, false)
	_rebuild_hud_controls()
	_update_hud_labels()
	_banner("테스트 모드 활성화! 불사신 ON · F9 콘솔 · G 불사신 토글")
	test_tab = "combat"
	_open_test_modal()


func _continue_saved_run() -> void:
	if not FileAccess.file_exists(SAVE_PATH):
		return
	var parsed = JSON.parse_string(FileAccess.get_file_as_string(SAVE_PATH))
	if not (parsed is Dictionary):
		return
	var sid := str(parsed.get("ship_id", "PLAYER_SHIP_HARD"))
	player_ship = FTLShip.new()
	player_ship.difficulty = difficulty
	player_ship.init_from_blueprint(db, sid, true, 0)
	if parsed.has("ship_state") and parsed.ship_state is Dictionary:
		player_ship.deserialize_state(parsed.ship_state)
	else:
		player_ship.ship_name = str(parsed.get("ship_name", player_ship.ship_name))
		player_ship.hull = clampi(int(parsed.get("hull", player_ship.max_hull)), 1, player_ship.max_hull)
		player_ship.scrap = int(parsed.get("scrap", 30))
		player_ship.fuel = int(parsed.get("fuel", 16))
		player_ship.missiles = int(parsed.get("missiles", 8))
		player_ship.drone_parts = int(parsed.get("drone_parts", 2))
		player_ship.reactor_max = int(parsed.get("reactor_max", player_ship.reactor_max))
	ships_defeated = int(parsed.get("ships_defeated", 0))
	scrap_collected = int(parsed.get("scrap_collected", 0))
	difficulty = int(parsed.get("difficulty", 0))
	test_mode = bool(parsed.get("test_mode", player_ship.god_mode))

	sector_map.init_campaign(db)
	sector_map.enter_sector(clampi(int(parsed.get("sector_index", 0)), 0, 7), 0)
	enemy_ship = null
	selected_boarder_id = -1
	targeting_weapon_idx = -1
	special_target_mode = ""
	battle_view.special_target_mode = ""
	in_combat = false
	paused = false
	mode = "play"
	hangar_panel.visible = false
	hud_root.visible = true
	battle_view.clear_combat_fx()
	battle_view.set_ships(player_ship, null)
	audio.play_track(sector_map.current_sector_track, false)
	_rebuild_hud_controls()
	_banner("이전 항해 기록을 불러왔습니다 (Sector %d)" % (sector_map.current_sector_index + 1))


func _save_run() -> void:
	if player_ship == null or mode != "play":
		return
	var data := {
		"ship_id": player_ship.blueprint_id,
		"ship_name": player_ship.ship_name,
		"hull": player_ship.hull,
		"scrap": player_ship.scrap,
		"fuel": player_ship.fuel,
		"missiles": player_ship.missiles,
		"drone_parts": player_ship.drone_parts,
		"reactor_max": player_ship.reactor_max,
		"ship_state": player_ship.serialize_state(),
		"sector_index": sector_map.current_sector_index,
		"ships_defeated": ships_defeated,
		"scrap_collected": scrap_collected,
		"difficulty": difficulty,
		"test_mode": test_mode,
	}
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(data, "\t"))
		f.close()


# ==================== SIMULATION LOOP & INPUT ====================
func _process(delta: float) -> void:
	if status_banner_time > 0.0:
		status_banner_time = maxf(0.0, status_banner_time - delta)
	if mode != "play" or player_ship == null:
		return

	var modal_blocking := not modal_kind.is_empty()
	var sim_paused := paused or modal_blocking
	battle_view.paused = sim_paused
	battle_view.targeting_weapon_idx = targeting_weapon_idx
	battle_view.special_target_mode = special_target_mode
	battle_view.hover_pos = get_viewport().get_mouse_position()

	if not sim_paused:
		player_ship.step(delta, enemy_ship, in_combat)
		if enemy_ship != null and in_combat:
			enemy_ship.step(delta, player_ship, in_combat)
		_process_ship_outputs(player_ship)
		if enemy_ship != null:
			_process_ship_outputs(enemy_ship)
		_step_hazard(delta)
		_check_combat_outcome()

	battle_view.step_fx(delta)
	if not battle_view.pending_ambient_sfx.is_empty():
		for asnd in battle_view.pending_ambient_sfx:
			audio.play_sfx(asnd)
		battle_view.pending_ambient_sfx.clear()

	_hud_accum += delta
	if _hud_accum >= 0.1:
		_hud_accum = 0.0
		_update_hud_labels()


func _process_ship_outputs(sh: FTLShip) -> void:
	for shot in sh.pending_shots:
		battle_view.spawn_shot(shot)
	sh.pending_shots.clear()
	for snd in sh.pending_sfx:
		audio.play_sfx(snd)
	sh.pending_sfx.clear()


func _step_hazard(delta: float) -> void:
	if not in_combat or battle_view.hazard_kind.is_empty():
		return
	hazard_timer -= delta
	if hazard_timer > 0.0:
		return
	if battle_view.hazard_kind == "pds":
		# Authentic FTL 1.6 Anti-Ship Battery (7PDSFire): 3 hull dmg + 100% breach + shield-piercing every 20s!
		hazard_timer = 20.0
		if player_ship != null and player_ship.hull > 0 and not player_ship.rooms.is_empty():
			var pds_bp := {"id": "PDS_ASB", "type": "MISSILES", "damage": 3, "sysDamage": 0, "persDamage": 0, "ion": 0, "shots": 1, "sp": 5, "fireChance": 0, "breachChance": 10, "speed": 70.0, "color": Color("ff5c5c")}
			var rid := int(player_ship.rooms[randi() % player_ship.rooms.size()].id)
			player_ship.apply_projectile_impact(pds_bp, rid)
			_banner("반란군 대함 포대(ASB) 포격! (3 피해 · 선체 파열)")
	elif battle_view.hazard_kind == "asteroid":
		hazard_timer = 9.0
		var rock_bp := {"type": "LASER", "damage": 1, "shots": 1, "sp": 0, "fireChance": 0, "breachChance": 1, "speed": 42.0, "color": Color("c8a070")}
		for sh in [player_ship, enemy_ship]:
			if sh != null and sh.hull > 0 and not sh.rooms.is_empty():
				var rid := int(sh.rooms[randi() % sh.rooms.size()].id)
				sh.apply_projectile_impact(rock_bp, rid)
		_banner("소행성대 충돌 주의!")
	elif battle_view.hazard_kind == "sun":
		hazard_timer = 20.0
		battle_view.trigger_solar_flare_fx()
		audio.play_sfx("solarFlare")
		for sh in [player_ship, enemy_ship]:
			if sh != null and sh.hull > 0 and not sh.rooms.is_empty():
				if not sh.god_mode and sh.shield_layers <= 0 and sh.zoltan_shield <= 0:
					sh.hull = maxi(0, sh.hull - 1)
				if not sh.god_mode:
					for _f in range(2):
						var r: Dictionary = sh.rooms[randi() % sh.rooms.size()]
						if float(r.oxygen) > 10.0 and int(r.breach) == 0:
							r.fires = mini(int(r.w) * int(r.h), int(r.fires) + 1)
							r.fire_hp = 100.0
		_banner("태양 플레어 발생! 선체 과열 및 화재 주의!")
	elif battle_view.hazard_kind == "pulsar":
		hazard_timer = 15.0
		battle_view.trigger_pulsar_wave_fx()
		for sh in [player_ship, enemy_ship]:
			if sh != null and sh.hull > 0:
				var hit_sys: Array[String] = []
				if sh.systems.has("shields") and sh.get_effective_system_power("shields") > 0:
					sh.apply_ion_damage("shields", 2)
					hit_sys.append("shields")
				var others: Array[String] = []
				for sname in sh.systems.keys():
					if not (sname in hit_sys) and sh.get_effective_system_power(sname) > 0:
						others.append(str(sname))
				if not others.is_empty():
					sh.apply_ion_damage(others[randi() % others.size()], 2)
		_banner("펄사 전자기파! 2개 시스템 이온화!")
	else:
		hazard_timer = 12.0


func _end_combat_peacefully() -> void:
	if not in_combat:
		return
	if enemy_ship != null and player_ship != null:
		var rec := player_ship.retrieve_all_boarders(enemy_ship)
		player_ship.recover_active_drones()
		player_ship.clear_hacking(enemy_ship)
		if rec > 0:
			_rebuild_crew_list()
	in_combat = false
	active_ship_event_id = ""
	pending_ship_event_id = ""
	targeting_weapon_idx = -1
	special_target_mode = ""
	selected_boarder_id = -1
	enemy_ship = null
	battle_view.set_ships(player_ship, null)
	audio.set_combat(false)
	_rebuild_hud_controls()
	_save_run()


func _evaluate_run_achievements(won: bool = false) -> void:
	if profile == null or player_ship == null or test_mode:
		return
	var newly_unlocked: Array[String] = []
	var sec_num := sector_map.current_sector_index + 1
	if sec_num >= 5 and db.achievements.has("ACH_SECTOR_5") and profile.unlock_achievement("ACH_SECTOR_5", difficulty):
		newly_unlocked.append(str(db.achievements["ACH_SECTOR_5"].name))
	if sec_num >= 8:
		if db.achievements.has("ACH_SECTOR_8") and profile.unlock_achievement("ACH_SECTOR_8", difficulty):
			newly_unlocked.append(str(db.achievements["ACH_SECTOR_8"].name))
		if profile.unlock_sector8_layout_c(player_ship.blueprint_id):
			newly_unlocked.append("Layout C Ship Unlocked!")
	if scrap_collected >= 1000 and db.achievements.has("ACH_SCRAP") and profile.unlock_achievement("ACH_SCRAP", difficulty):
		newly_unlocked.append(str(db.achievements["ACH_SCRAP"].name))
	if run_reached_one_hull and player_ship.hull >= player_ship.max_hull and db.achievements.has("ACH_TOUGH_SHIP") and profile.unlock_achievement("ACH_TOUGH_SHIP", difficulty):
		newly_unlocked.append(str(db.achievements["ACH_TOUGH_SHIP"].name))
	if won:
		if db.achievements.has("ACH_WIN_EASY") and profile.unlock_achievement("ACH_WIN_EASY", difficulty):
			newly_unlocked.append(str(db.achievements["ACH_WIN_EASY"].name))
		if difficulty >= 1 and db.achievements.has("ACH_WIN_NORMAL") and profile.unlock_achievement("ACH_WIN_NORMAL", difficulty):
			newly_unlocked.append(str(db.achievements["ACH_WIN_NORMAL"].name))
	if not newly_unlocked.is_empty():
		_banner("도전과제 달성! ★ %s" % ", ".join(PackedStringArray(newly_unlocked)))


func _check_combat_outcome() -> void:
	if player_ship.god_mode:
		if player_ship.hull < player_ship.max_hull:
			player_ship.hull = player_ship.max_hull
		for c in player_ship.crew:
			if bool(c.is_player):
				c.hp = float(c.max_hp)
	else:
		if player_ship.hull == 1:
			run_reached_one_hull = true
		if player_ship.hull <= 0 or not player_ship.has_living_crew():
			mode = "defeat"
			in_combat = false
			audio.set_combat(false)
			_show_end_modal(false)
			return
	_evaluate_run_achievements(false)
	# XML Escape Warning Banner (<escape> @ 0x5e400c)
	if in_combat and enemy_ship != null and not enemy_ship.pending_escape_event.is_empty():
		var esc_ev: Dictionary = enemy_ship.pending_escape_event.duplicate(true)
		enemy_ship.pending_escape_event.clear()
		var esc_txt := str(esc_ev.get("text", "")).strip_edges()
		if not esc_txt.is_empty():
			_banner(esc_txt)
	# Enemy FTL Escape (<gotaway> @ 0x5e4379)!
	if in_combat and enemy_ship != null and enemy_ship.fleeing and enemy_ship.flee_ftl_charge >= 1.0:
		var escaped_se_id := active_ship_event_id
		player_ship.recover_active_drones()
		player_ship.clear_hacking(enemy_ship)
		in_combat = false
		active_ship_event_id = ""
		pending_ship_event_id = ""
		targeting_weapon_idx = -1
		special_target_mode = ""
		selected_boarder_id = -1
		audio.set_combat(false)
		audio.play_sfx("jump")
		enemy_ship = null
		battle_view.set_ships(player_ship, null)
		_rebuild_crew_list()
		_save_run()
		var se_got: Dictionary = db.ship_events.get(escaped_se_id, {})
		var got_raw: Dictionary = se_got.get("gotaway_event", {})
		var got_ev := db.resolve_event(got_raw) if not got_raw.is_empty() else {}
		if not got_ev.is_empty():
			_apply_event_outcome(got_ev)
		else:
			_show_event_modal({
				"text": "The enemy ship's FTL drive finishes charging and they jump away into hyperspace!\nYou were unable to stop their escape.",
				"choices": [{"text": "Continue", "event": {}}],
			})
		return
	# Authentic XML Enemy Surrender Event (<surrender> @ 0x5e3ea7) or Generic Fallback!
	if in_combat and enemy_ship != null and modal_kind.is_empty():
		if not enemy_ship.pending_surrender_event.is_empty():
			var sev: Dictionary = enemy_ship.pending_surrender_event.duplicate(true)
			enemy_ship.pending_surrender_event.clear()
			_show_event_modal(sev)
			return
		if not enemy_ship.pending_surrender_offer.is_empty():
			var offer: Dictionary = enemy_ship.pending_surrender_offer.duplicate()
			enemy_ship.pending_surrender_offer.clear()
			_show_surrender_modal(offer)
			return
	if in_combat and enemy_ship != null and (enemy_ship.hull <= 0 or not enemy_ship.has_living_crew()):
		var dead_crew := not enemy_ship.has_living_crew() and enemy_ship.hull > 0
		var was_boss := enemy_ship.is_boss
		var prev_phase := enemy_ship.boss_phase
		var defeated_se_id := active_ship_event_id
		# Auto-recall surviving friendly boarders, recover external drones (DRONE_RECOVERY) & detach hacking pod
		var recalled := player_ship.retrieve_all_boarders(enemy_ship)
		player_ship.recover_active_drones()
		player_ship.clear_hacking(enemy_ship)
		if recalled > 0:
			_rebuild_crew_list()
		in_combat = false
		active_ship_event_id = ""
		pending_ship_event_id = ""
		targeting_weapon_idx = -1
		special_target_mode = ""
		selected_boarder_id = -1
		ships_defeated += 1
		audio.set_combat(false)
		audio.play_sfx("explosion")
		if not dead_crew:
			battle_view.trigger_ship_destruction(enemy_ship)

		if was_boss and prev_phase < 3:
			# Persist surviving Flagship crew count & AI state into next phase!
			var boss_alive := 0
			for bc in enemy_ship.crew:
				if not bool(bc.is_player) and float(bc.hp) > 0.0:
					boss_alive += 1
			boss_saved_crew_count = boss_alive
			boss_saved_ai_active = enemy_ship.boss_ai_active or (boss_alive == 0)
			sector_map.flagship_phase = prev_phase + 1
			var reward := 45 + prev_phase * 20
			var boss_sc := player_ship.add_scrap_with_augments(reward, true)
			scrap_collected += boss_sc
			player_ship.hull = mini(player_ship.max_hull, player_ship.hull + 8)
			enemy_ship = null
			battle_view.set_ships(player_ship, null)
			_show_event_modal({
				"text": "Rebel Flagship Phase %d defeated! The Flagship jumps away to regroup.\nYou recover +%d Scrap and +8 Hull repairs before pursuing Phase %d!" % [prev_phase, boss_sc, prev_phase + 1],
				"choices": [
					{"text": "Engage Rebel Flagship Phase %d!" % (prev_phase + 1), "action": "next_boss_phase"},
					{"text": "Catch your breath (Open Upgrades / Map)", "event": {}},
				],
			})
			return
		elif was_boss and prev_phase >= 3:
			mode = "victory"
			audio.play_sfx("victory")
			_show_end_modal(true)
			return

		enemy_ship = null
		battle_view.set_ships(player_ship, null)
		# Authentic FTL 1.6 XML <deadCrew> / <destroyed> outcome resolution when ShipEvent is present!
		if not defeated_se_id.is_empty() and db.ship_events.has(defeated_se_id):
			var se_out: Dictionary = db.ship_events[defeated_se_id]
			var raw_out: Dictionary = se_out.get("dead_crew_event" if dead_crew else "destroyed_event", {})
			var resolved_out := db.resolve_event(raw_out) if not raw_out.is_empty() else {}
			if not resolved_out.is_empty():
				_save_run()
				_apply_event_outcome(resolved_out)
				return

		var def_rw := db.roll_auto_reward("standard", "HIGH" if dead_crew else "MED", sector_map.current_sector_index, difficulty)
		var sg := player_ship.add_scrap_with_augments(int(def_rw.scrap), true)
		var fuel_gain := int(def_rw.fuel)
		var msl_gain := int(def_rw.missiles)
		var drn_gain := int(def_rw.drones)
		player_ship.fuel += fuel_gain
		player_ship.missiles += msl_gain
		player_ship.drone_parts += drn_gain
		scrap_collected += sg
		var drop_msg := ""
		if not str(def_rw.weapon).is_empty() and player_ship.add_weapon(str(def_rw.weapon)):
			drop_msg = "\n+ Weapon Salvaged: %s" % str(db.weapons[str(def_rw.weapon)].title)
			_rebuild_hud_controls()
		_save_run()
		_show_event_modal({
			"text": "%s\n\nSalvage Recovered: +%d Scrap, +%d Fuel, +%d Missiles, +%d Drone Parts%s" % [
				"Enemy crew neutralized — intact salvage bonus!" if dead_crew else "The enemy ship breaks apart in a fiery explosion!",
				sg, fuel_gain, msl_gain, drn_gain, drop_msg
			],
			"choices": [{"text": "Continue", "event": {}}],
		})


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_F11:
		_toggle_fullscreen()
		return
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		if not modal_kind.is_empty() and modal_kind != "event":
			_close_modal()
			return
	if mode != "play" or player_ship == null:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		var kc: Key = event.keycode
		if kc == KEY_SPACE:
			if modal_kind.is_empty():
				_toggle_pause()
			return
		if kc == KEY_ESCAPE:
			if not modal_kind.is_empty() and modal_kind != "event":
				_close_modal()
			elif targeting_weapon_idx >= 0 or not special_target_mode.is_empty():
				targeting_weapon_idx = -1
				special_target_mode = ""
				battle_view.beam_drag_active = false
				battle_view.beam_drag_rooms.clear()
			return
		if kc == KEY_F9:
			if modal_kind == "test":
				_close_modal()
			elif modal_kind.is_empty():
				_open_test_modal()
			return
		if not modal_kind.is_empty():
			if modal_kind == "event" and kc >= KEY_1 and kc <= KEY_9:
				var idx := int(kc - KEY_1)
				var choices: Array = active_event.get("visible_choices", active_event.get("choices", []))
				if idx < choices.size():
					_choose_event_option(choices[idx])
			return
		if kc == KEY_J or kc == KEY_M:
			_open_star_map()
		elif kc == KEY_U:
			_open_upgrades()
		elif kc == KEY_G:
			_toggle_god_mode()
		elif kc == KEY_Z:
			player_ship.open_all_doors_smart()
		elif kc == KEY_X:
			player_ship.set_all_doors_open(false, true)
		elif kc == KEY_C:
			_on_cloak_pressed()
		elif kc == KEY_B:
			_on_battery_pressed()
		elif kc == KEY_K:
			_on_crystal_lockdown_pressed()
		elif kc == KEY_S:
			var sn := player_ship.save_crew_stations()
			_banner("승무원 %d명 배치 위치 저장 완료! (R 키로 복귀)" % sn)
		elif kc == KEY_R:
			var rn := player_ship.return_crew_to_stations()
			_banner("승무원 %d명 저장된 배치 위치로 복귀 중!" % rn if rn > 0 else "모든 승무원이 이미 배치 위치에 있습니다.")
		elif kc == KEY_T:
			_on_tp_send_pressed()
		elif kc == KEY_Y:
			_on_tp_back_pressed()
		elif kc == KEY_H:
			_on_hack_pressed()
		elif kc == KEY_N:
			_on_mind_pressed()
		elif kc == KEY_V:
			_toggle_autofire_all()
		elif kc >= KEY_1 and kc <= KEY_4:
			_on_weapon_slot_clicked(int(kc - KEY_1), MOUSE_BUTTON_LEFT)
		elif kc >= KEY_F1 and kc <= KEY_F8:
			var ci := int(kc - KEY_F1)
			var friendly := _get_friendly_crew()
			if ci < friendly.size():
				_on_crew_clicked(int(friendly[ci].id))

	elif event is InputEventMouseMotion and modal_kind.is_empty():
		battle_view.handle_mouse_motion(event.position)
	elif event is InputEventMouseButton and modal_kind.is_empty():
		if event.pressed:
			if battle_view.handle_mouse_click(event.position, event.button_index):
				get_viewport().set_input_as_handled()
		else:
			if battle_view.handle_mouse_release(event.position, event.button_index):
				get_viewport().set_input_as_handled()


func _on_enemy_room_clicked(room_id: int) -> void:
	if enemy_ship == null or not in_combat:
		return
	if not special_target_mode.is_empty():
		var m := special_target_mode
		special_target_mode = ""
		if m == "tp_send":
			var moved := player_ship.teleport_send(enemy_ship, room_id)
			if moved > 0:
				_banner("보딩 팀 %d명 적 선실로 전송 완료! (적 선실 우클릭으로 이동)" % moved)
				_rebuild_crew_list()
			else:
				_banner("텔레포터실에 아군 승무원이 없거나 졸탄 쉴드에 막혔습니다.")
		elif m == "tp_back":
			var ret := player_ship.teleport_retrieve(enemy_ship, room_id)
			if ret > 0:
				_banner("보딩 팀 %d명 아군 함선으로 귀환 완료!" % ret)
				selected_boarder_id = -1
				_rebuild_crew_list()
			else:
				_banner("해당 적 선실에 귀환할 아군 보더가 없습니다.")
		elif m == "hack":
			if player_ship.launch_hacking(enemy_ship, room_id):
				_banner("해킹 드론 포드 부착! H 키로 해킹 펄스를 발동하세요.")
			else:
				_banner("해킹 발사 실패 (드론 부품·전력·졸탄 쉴드 확인)")
		elif m == "mind":
			if player_ship.activate_mind_control(enemy_ship, room_id):
				_banner("마인드 컨트롤 발동! 적 승무원이 아군으로 전향했습니다!")
			else:
				_banner("해당 선실에 마인드 컨트롤 가능한 적 승무원이 없습니다.")
		_update_hud_labels()
		return

	if targeting_weapon_idx >= 0 and targeting_weapon_idx < player_ship.weapons.size():
		var w: Dictionary = player_ship.weapons[targeting_weapon_idx]
		if not bool(w.powered):
			player_ship.toggle_weapon_power(targeting_weapon_idx)
		if bool(w.powered):
			w.target_room = room_id
			w.beam_rooms = []
			audio.play_sfx("select_up1")
		targeting_weapon_idx = -1
	elif selected_boarder_id >= 0:
		# Touch-friendly: tapping an enemy room while a boarder is selected moves that boarder
		for c in enemy_ship.crew:
			if int(c.id) == selected_boarder_id and bool(c.is_player) and c.hp > 0.0:
				enemy_ship.command_crew_to_room(c, room_id)
				audio.play_sfx("powerUpSystem")
				return
	else:
		# Convenience: clicking an enemy room directly targets all powered untargeted non-beam weapons
		var targeted := false
		for w in player_ship.weapons:
			if bool(w.powered) and int(w.target_room) < 0:
				w.target_room = room_id
				targeted = true
		if not targeted:
			for w in player_ship.weapons:
				if bool(w.powered):
					w.target_room = room_id


func _on_enemy_room_right_clicked(room_id: int) -> void:
	if enemy_ship == null or not in_combat:
		return
	if selected_boarder_id < 0:
		# Auto-pick first friendly boarder aboard enemy ship
		for c in enemy_ship.crew:
			if bool(c.is_player) and c.hp > 0.0:
				selected_boarder_id = int(c.id)
				c.selected = true
				break
	if selected_boarder_id >= 0:
		for c in enemy_ship.crew:
			if int(c.id) == selected_boarder_id and bool(c.is_player) and c.hp > 0.0:
				enemy_ship.command_crew_to_room(c, room_id)
				audio.play_sfx("powerUpSystem")
				break


func _on_enemy_beam_aimed(b_start: Vector2, b_end: Vector2, b_rooms: Array) -> void:
	if enemy_ship == null or not in_combat:
		return
	if targeting_weapon_idx < 0 or targeting_weapon_idx >= player_ship.weapons.size():
		return
	var w: Dictionary = player_ship.weapons[targeting_weapon_idx]
	if not bool(w.powered):
		player_ship.toggle_weapon_power(targeting_weapon_idx)
	if bool(w.powered) and not b_rooms.is_empty():
		var rooms_typed: Array[int] = []
		for rid in b_rooms:
			rooms_typed.append(int(rid))
		w.beam_start = b_start
		w.beam_end = b_end
		w.beam_rooms = rooms_typed
		w.target_room = rooms_typed[0]
		audio.play_sfx("select_up1")
		_banner("빔 경로 지정 완료 (%d개 선실 관통)" % rooms_typed.size())
	targeting_weapon_idx = -1
	_update_hud_labels()


func _on_boarder_clicked(crew_id: int) -> void:
	selected_boarder_id = crew_id
	selected_crew_id = -1
	if player_ship != null:
		for c in player_ship.crew:
			c.selected = false
	if enemy_ship != null:
		for c in enemy_ship.crew:
			c.selected = (int(c.id) == crew_id and bool(c.is_player))
	_rebuild_crew_list()


func _on_player_room_clicked(room_id: int, button_index: int) -> void:
	if special_target_mode == "mind" and button_index == MOUSE_BUTTON_LEFT:
		special_target_mode = ""
		if player_ship.activate_mind_control(player_ship, room_id):
			_banner("아군 승무원의 마인드 컨트롤을 해제했습니다!")
		else:
			_banner("해당 선실에 세뇌된 아군 승무원이 없습니다.")
		_update_hud_labels()
		return
	# Authentic FTL 1.6 Self-Targeted Healing/Repair Burst Bombs (BOMB_HEAL / BOMB_REPAIR) on own ship rooms!
	if button_index == MOUSE_BUTTON_LEFT and targeting_weapon_idx >= 0 and targeting_weapon_idx < player_ship.weapons.size():
		var tw: Dictionary = player_ship.weapons[targeting_weapon_idx]
		var tbp: Dictionary = tw.bp
		if str(tbp.get("type", "")) == "BOMB" and (int(tbp.get("persDamage", 0)) < 0 or int(tbp.get("sysDamage", 0)) < 0):
			var eff_cd := player_ship.get_weapon_effective_cooldown(tw)
			var mcost := int(tbp.get("missiles", 0))
			if bool(tw.powered) and float(tw.charge) >= eff_cd and player_ship.missiles >= mcost:
				if mcost > 0 and not (player_ship.has_augment("EXPLOSIVE_REPLICATOR") and randf() < 0.5):
					player_ship.missiles -= mcost
				tw.charge = 0.0
				tw.fire_anim = 1.0
				player_ship.apply_projectile_impact(tbp, room_id, true, player_ship)
				audio.play_sfx("upgradeSystem")
				_banner("아군 선실에 지원 폭탄(%s)을 투하했습니다!" % str(tbp.get("title", tw.id)))
				targeting_weapon_idx = -1
				_update_hud_labels()
				return
	if button_index == MOUSE_BUTTON_RIGHT and selected_crew_id >= 0:
		for c in player_ship.crew:
			if int(c.id) == selected_crew_id and bool(c.is_player):
				player_ship.command_crew_to_room(c, room_id)
				audio.play_sfx("powerUpSystem")
				break
	elif button_index == MOUSE_BUTTON_LEFT:
		# Touch-friendly: if a friendly crew is already selected and user taps another room, move them there
		if selected_crew_id >= 0:
			for c in player_ship.crew:
				if int(c.id) == selected_crew_id and bool(c.is_player) and c.hp > 0.0:
					if int(c.room_id) != room_id:
						player_ship.command_crew_to_room(c, room_id)
						audio.play_sfx("powerUpSystem")
						return
					break
		# Otherwise select first friendly crew inside clicked room
		for c in player_ship.crew:
			if int(c.room_id) == room_id and bool(c.is_player) and c.hp > 0.0:
				_on_crew_clicked(int(c.id))
				break


func _on_player_door_clicked(door_idx: int) -> void:
	player_ship.toggle_door(door_idx)


func _on_crew_clicked(crew_id: int) -> void:
	selected_crew_id = crew_id
	selected_boarder_id = -1
	for c in player_ship.crew:
		c.selected = (int(c.id) == crew_id)
	if enemy_ship != null:
		for c in enemy_ship.crew:
			c.selected = false
	_rebuild_crew_list()


func _on_weapon_slot_clicked(idx: int, button_index: int) -> void:
	if player_ship == null or idx < 0 or idx >= player_ship.weapons.size():
		return
	if button_index == MOUSE_BUTTON_RIGHT or (button_index == MOUSE_BUTTON_LEFT and power_remove_mode):
		if bool(player_ship.weapons[idx].powered):
			player_ship.toggle_weapon_power(idx)
		if targeting_weapon_idx == idx:
			targeting_weapon_idx = -1
		return
	if not bool(player_ship.weapons[idx].powered):
		player_ship.toggle_weapon_power(idx)
	if bool(player_ship.weapons[idx].powered) and in_combat:
		special_target_mode = ""
		targeting_weapon_idx = idx
		if str(player_ship.weapons[idx].bp.get("type", "")) == "BEAM":
			_banner("빔 무기 조준: 적 함선 위를 좌클릭 드래그해 관통 직선을 지정하세요!")


func _on_cloak_pressed() -> void:
	if player_ship != null and in_combat:
		if player_ship.activate_cloaking():
			_banner("은폐 장치 가동! (회피 +60%)")


func _on_battery_pressed() -> void:
	if player_ship == null or not player_ship.systems.has("battery"):
		return
	if player_ship.activate_battery():
		_banner("예비 배터리 가동! (30초간 원자로 전력 +%d)" % player_ship.battery_bonus)
		_update_hud_labels()
	else:
		_banner("예비 배터리를 가동할 수 없습니다 (재충전 중 또는 손상).")


func _on_crystal_lockdown_pressed() -> void:
	if player_ship == null:
		return
	# Try selected boarder on enemy ship first, then selected player crew
	if enemy_ship != null and in_combat and selected_boarder_id >= 0:
		if enemy_ship.activate_crystal_lockdown(selected_boarder_id):
			var br_c := enemy_ship._get_crew_by_id(selected_boarder_id)
			if not br_c.is_empty():
				var trapped_e := 0
				for ec in enemy_ship.crew:
					if int(ec.room_id) == int(br_c.room_id) and float(ec.hp) > 0.0:
						trapped_e += 1
				if trapped_e >= 4 and profile != null and not test_mode and db.achievements.has("ACH_CRYSTAL_LOCKDOWN"):
					profile.unlock_achievement("ACH_CRYSTAL_LOCKDOWN", difficulty)
			_banner("크리스탈 봉쇄 발동! (적 선실 12초간 출입 차단)")
			return
	for c in player_ship.crew:
		if bool(c.is_player) and bool(c.selected) and str(c.species) == "crystal":
			if player_ship.activate_crystal_lockdown(int(c.id)):
				var trapped_p := 0
				for pc in player_ship.crew:
					if int(pc.room_id) == int(c.room_id) and float(pc.hp) > 0.0:
						trapped_p += 1
				if trapped_p >= 4 and profile != null and not test_mode and db.achievements.has("ACH_CRYSTAL_LOCKDOWN"):
					profile.unlock_achievement("ACH_CRYSTAL_LOCKDOWN", difficulty)
				_banner("크리스탈 봉쇄 발동! (아군 선실 12초간 출입 차단)")
				return
			_banner("크리스탈 봉쇄 재충전 중 (%.0fs)" % float(c.get("lockdown_cooldown", 0.0)))
			return
	_banner("크리스탈 종족 승무원을 선택한 뒤 K 키를 누르세요.")


var distress_beacon_on: bool = false


func _resolve_out_of_fuel_wait_event(use_distress: bool) -> Dictionary:
	# Authentic FTL 1.6 StarMap Out-of-Fuel Handler (0x5f4510..0x5f4c70, .rdata 0x88364f..0x8836db + events_fuel.xml):
	var cur_b: Dictionary = {}
	if sector_map != null and sector_map.current_beacon_id >= 0 and sector_map.current_beacon_id < sector_map.beacons.size():
		cur_b = sector_map.beacons[sector_map.current_beacon_id]
	var haz := str(cur_b.get("hazard", ""))
	if haz.is_empty() and battle_view != null:
		haz = battle_view.hazard_kind
	var haz_event_map := {
		"asteroid": "FUEL_ESCAPE_ASTEROIDS",
		"sun": "FUEL_ESCAPE_SUN",
		"pulsar": "FUEL_ESCAPE_PULSAR",
		"pds": "FUEL_ESCAPE_PDS",
		"ion_storm": "FUEL_ESCAPE_STORM",
	}
	if haz_event_map.has(haz):
		var hev_id := str(haz_event_map[haz])
		if db.events.has(hev_id) or db.event_lists.has(hev_id):
			return db.resolve_event(hev_id)
	var fleet_overtaken := bool(cur_b.get("rebel", false))
	if not fleet_overtaken and sector_map != null and not cur_b.is_empty():
		fleet_overtaken = float(cur_b.get("x", 9999.0)) <= sector_map.rebel_fleet_x
	if fleet_overtaken:
		if db.events.has("NO_FUEL_FLEET_DLC"):
			return db.resolve_event("NO_FUEL_FLEET_DLC")
		if db.events.has("NO_FUEL_FLEET"):
			return db.resolve_event("NO_FUEL_FLEET")
	var list_id := "NO_FUEL_DISTRESS" if use_distress else "NO_FUEL"
	if db.event_lists.has(list_id) or db.events.has(list_id):
		return db.resolve_event(list_id)
	return {}


func _execute_out_of_fuel_wait(use_distress: bool) -> void:
	distress_beacon_on = use_distress
	var in_neb := false
	if sector_map != null and sector_map.current_beacon_id >= 0 and sector_map.current_beacon_id < sector_map.beacons.size():
		in_neb = bool(sector_map.beacons[sector_map.current_beacon_id].get("nebula", false))
	if sector_map != null:
		sector_map.rebel_fleet_x += (36.0 if in_neb else 66.0)
		for sb in sector_map.beacons:
			if float(sb.get("x", 9999.0)) <= sector_map.rebel_fleet_x:
				sb["rebel"] = true
	_close_modal()
	var ev := _resolve_out_of_fuel_wait_event(use_distress)
	if not ev.is_empty():
		_apply_event_outcome(ev)
		return
	# Standalone fallback when events_fuel.xml is absent
	if use_distress and randf() < 0.65:
		var f_gain := randi_range(3, 5)
		player_ship.fuel += f_gain
		audio.play_sfx("upgradeSystem")
		_show_event_modal({
			"text": "A friendly Federation supply tanker responds to your distress call and transfers +%d Fuel free of charge!" % f_gain,
			"choices": [{"text": "Thank them and continue", "event": {}}],
		})
	else:
		player_ship.fuel += 2
		_banner("표류 잔해에서 비상 연료 +2를 회수했습니다. (반란군 함대 접근!)")


func _show_out_of_fuel_modal() -> void:
	_open_modal("out_of_fuel", 640, 360)
	var beacon_tag := "ON [구조 신호 발신 중]" if distress_beacon_on else "OFF [침묵 대기]"
	modal_box.add_child(_mk_label("OUT OF FUEL — DISTRESS BEACON: %s" % beacon_tag, 17, Color("7eff8b") if distress_beacon_on else Color("ff8066")))
	var body := _mk_label(
		"FTL 연료가 모두 소진되어 점프할 수 없습니다!\n비상 구조 신호기(Distress Beacon)를 켜면 구조선·상인·해적이 신호를 포착할 확률이 높아지며(`NO_FUEL_DISTRESS`), 끄고 대기하면 일반 표류 사건(`NO_FUEL`)이 발생합니다.\n(대기 1턴마다 반란군 함대가 전진하며, 함대에 점령당하면 `NO_FUEL_FLEET_DLC` 정예군과 교전합니다.)",
		14, Color("e6eef5"), true
	)
	modal_box.add_child(body)
	modal_box.add_child(_mk_btn("구조 신호기 토글: 현재 %s (클릭해 전환)" % ("ON" if distress_beacon_on else "OFF"), func():
		distress_beacon_on = not distress_beacon_on
		audio.play_sfx("selectUp1")
		_show_out_of_fuel_modal()
	, distress_beacon_on))
	modal_box.add_child(_mk_btn("1. 구조 신호 켜고 1턴 대기 (Wait w/ Distress ON — NO_FUEL_DISTRESS)", func():
		_execute_out_of_fuel_wait(true)
	, true))
	modal_box.add_child(_mk_btn("2. 조용히 1턴 대기 (Wait Quietly — NO_FUEL)", func():
		_execute_out_of_fuel_wait(false)
	))


func _show_surrender_modal(offer: Dictionary) -> void:
	_open_modal("surrender", 620, 320)
	modal_box.add_child(_mk_label("INCOMING TRANSMISSION — ENEMY SURRENDER", 17, Color("ffd54f")))
	var w_id := str(offer.get("weapon", ""))
	var w_line := ("\n  + Weapon: %s" % str(db.weapons.get(w_id, {}).get("title", w_id))) if not w_id.is_empty() else ""
	var body := _mk_label(
		"\"Please, hold your fire! Our hull is failing — take our cargo and spare our lives!\"\n\n" +
		"Surrender Offer:\n  +%d Scrap, +%d Fuel, +%d Missiles, +%d Drone Parts%s" % [
			int(offer.get("scrap", 15)), int(offer.get("fuel", 2)),
			int(offer.get("missiles", 1)), int(offer.get("drone_parts", 0)), w_line
		],
		14, Color("e6eef5")
	)
	body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	modal_box.add_child(body)
	var btn_accept := _mk_btn("1. 항복 수락 (Accept Surrender & Take Tribute)", func():
		var sg := player_ship.add_scrap_with_augments(int(offer.get("scrap", 15)), true)
		scrap_collected += sg
		player_ship.fuel += int(offer.get("fuel", 2))
		player_ship.missiles += int(offer.get("missiles", 1))
		player_ship.drone_parts += int(offer.get("drone_parts", 0))
		if not w_id.is_empty():
			player_ship.add_weapon(w_id)
		if enemy_ship != null:
			player_ship.retrieve_all_boarders(enemy_ship)
			player_ship.clear_hacking(enemy_ship)
		in_combat = false
		targeting_weapon_idx = -1
		special_target_mode = ""
		selected_boarder_id = -1
		enemy_ship = null
		battle_view.set_ships(player_ship, null)
		audio.set_combat(false)
		audio.play_sfx("upgradeSystem")
		_close_modal()
		_rebuild_hud_controls()
		_save_run()
		_banner("적의 항복을 수락했습니다! (+%d Scrap)" % sg)
	, true)
	modal_box.add_child(btn_accept)
	var btn_refuse := _mk_btn("2. 거절하고 계속 공격 (We will not accept surrender!)", func():
		if enemy_ship != null:
			enemy_ship.surrender_declined = true
		_close_modal()
		_banner("항복 제안을 거절했습니다 — 전투 계속!")
	)
	modal_box.add_child(btn_refuse)


func _on_tp_send_pressed() -> void:
	if player_ship == null or not in_combat or not player_ship.systems.has("teleporter"):
		return
	if not player_ship.can_teleport_send():
		if player_ship.teleporter_cooldown > 0.0:
			_banner("텔레포터 재충전 중 (%.0fs)" % player_ship.teleporter_cooldown)
		elif player_ship.get_effective_system_power("teleporter") <= 0:
			_banner("텔레포터에 전력을 배분하세요.")
		else:
			_banner("먼저 아군 승무원을 텔레포터실로 이동시키세요!")
		return
	targeting_weapon_idx = -1
	special_target_mode = "" if special_target_mode == "tp_send" else "tp_send"
	if special_target_mode == "tp_send":
		_banner("보딩 전송 대상 적 선실을 클릭하세요! (ESC 취소)")


func _on_tp_back_pressed() -> void:
	if player_ship == null or not in_combat or enemy_ship == null or not player_ship.systems.has("teleporter"):
		return
	if player_ship.get_effective_system_power("teleporter") <= 0 or player_ship.teleporter_cooldown > 0.0:
		_banner("텔레포터가 준비되지 않았습니다.")
		return
	# Collect distinct rooms containing friendly boarders on enemy ship
	var boarder_rooms: Array[int] = []
	for c in enemy_ship.crew:
		if bool(c.is_player) and c.hp > 0.0:
			var rid := int(c.room_id)
			if not boarder_rooms.has(rid):
				boarder_rooms.append(rid)
	if boarder_rooms.is_empty():
		_banner("적 함선에 파견된 아군 보딩 팀이 없습니다.")
		return
	if boarder_rooms.size() == 1:
		var ret := player_ship.teleport_retrieve(enemy_ship, boarder_rooms[0])
		if ret > 0:
			_banner("보딩 팀 %d명 귀환 완료!" % ret)
			selected_boarder_id = -1
			_rebuild_crew_list()
			_update_hud_labels()
		return
	targeting_weapon_idx = -1
	special_target_mode = "" if special_target_mode == "tp_back" else "tp_back"
	if special_target_mode == "tp_back":
		_banner("귀환시킬 아군 보더가 있는 적 선실을 클릭하세요!")


func _on_hack_pressed() -> void:
	if player_ship == null or not in_combat or enemy_ship == null or not player_ship.systems.has("hacking"):
		return
	if player_ship.get_effective_system_power("hacking") <= 0:
		_banner("해킹 시스템에 전력을 배분하세요.")
		return
	if player_ship.hacking_target_room >= 0:
		if player_ship.activate_hacking(enemy_ship):
			var r: Dictionary = enemy_ship.room_by_id.get(player_ship.hacking_target_room, {})
			var sname := str(r.get("system", "room")).to_upper()
			_banner("해킹 펄스 발동! 적 %s 무력화 (%.0fs)" % [sname, player_ship.hacking_active_timer])
		elif player_ship.hacking_cooldown > 0.0:
			_banner("해킹 펄스 재충전 중 (%.0fs)" % player_ship.hacking_cooldown)
		_update_hud_labels()
		return
	if player_ship.drone_parts <= 0:
		_banner("해킹 포드 발사에 드론 부품 1개가 필요합니다.")
		return
	targeting_weapon_idx = -1
	special_target_mode = "" if special_target_mode == "hack" else "hack"
	if special_target_mode == "hack":
		_banner("해킹 드론 포드를 부착할 적 선실을 클릭하세요! (드론 부품 1 소모)")


func _on_mind_pressed() -> void:
	if player_ship == null or not in_combat or enemy_ship == null or not player_ship.systems.has("mind"):
		return
	if player_ship.get_effective_system_power("mind") <= 0:
		_banner("마인드 컨트롤에 전력을 배분하세요.")
		return
	if player_ship.mind_cooldown > 0.0:
		_banner("마인드 컨트롤 재충전 중 (%.0fs)" % player_ship.mind_cooldown)
		return
	targeting_weapon_idx = -1
	special_target_mode = "" if special_target_mode == "mind" else "mind"
	if special_target_mode == "mind":
		_banner("마인드 컨트롤 대상 선실을 클릭하세요! (적 승무원 세뇌 / 아군 세뇌 해제)")


func _toggle_autofire_all() -> void:
	if player_ship == null:
		return
	var any_off := false
	for w in player_ship.weapons:
		if not bool(w.autofire):
			any_off = true
			break
	for w in player_ship.weapons:
		w.autofire = any_off
	hud_refs["auto_btn"].text = "AUTOFIRE: %s (V)" % ("ON" if any_off else "OFF")
	audio.play_sfx("autofireOn" if any_off else "autofireOff")


func _toggle_pause() -> void:
	paused = not paused
	hud_refs["btn_pause"].text = "RESUME" if paused else "PAUSE"
	_update_hud_labels()


func _banner(txt: String) -> void:
	status_banner_text = txt
	status_banner_time = 2.8


func _get_friendly_crew() -> Array:
	var out: Array = []
	if player_ship == null:
		return out
	for c in player_ship.crew:
		if bool(c.is_player) and c.hp > 0.0:
			out.append(c)
	return out


# ==================== HUD REFRESH ====================
func _rebuild_hud_controls() -> void:
	if player_ship == null:
		return
	_rebuild_crew_list()

	var sys_h: HBoxContainer = hud_refs["sys_h"]
	for c in sys_h.get_children():
		c.queue_free()
	for sname in FTLShip.SYSTEM_ORDER:
		if not player_ship.systems.has(sname):
			continue
		var btn := Button.new()
		btn.custom_minimum_size = Vector2(56, 98)
		btn.name = "SysBtn_" + sname
		btn.gui_input.connect(func(ev):
			if ev is InputEventMouseButton and ev.pressed:
				if ev.button_index == MOUSE_BUTTON_RIGHT or (ev.button_index == MOUSE_BUTTON_LEFT and power_remove_mode):
					player_ship.remove_system_power(sname)
				elif ev.button_index == MOUSE_BUTTON_LEFT:
					player_ship.add_system_power(sname)
				_update_hud_labels()
		)
		sys_h.add_child(btn)

	var wpn_h: HBoxContainer = hud_refs["wpn_h"]
	for c in wpn_h.get_children():
		c.queue_free()
	for i in range(player_ship.weapons.size()):
		var wb := Button.new()
		wb.custom_minimum_size = Vector2(118, 72)
		wb.name = "WpnBtn_%d" % i
		wb.gui_input.connect(func(ev):
			if ev is InputEventMouseButton and ev.pressed:
				_on_weapon_slot_clicked(i, ev.button_index)
				_update_hud_labels()
		)
		wpn_h.add_child(wb)

	var drone_h: HBoxContainer = hud_refs["drone_h"]
	for c in drone_h.get_children():
		c.queue_free()
	for i in range(player_ship.drones.size()):
		var db_btn := Button.new()
		db_btn.custom_minimum_size = Vector2(104, 48)
		db_btn.name = "DrnBtn_%d" % i
		db_btn.pressed.connect(func():
			player_ship.toggle_drone_power(i)
			_update_hud_labels()
		)
		drone_h.add_child(db_btn)

	hud_refs["cloak_btn"].visible = player_ship.systems.has("cloaking")
	hud_refs["battery_btn"].visible = player_ship.systems.has("battery")
	hud_refs["tp_send_btn"].visible = player_ship.systems.has("teleporter")
	hud_refs["tp_back_btn"].visible = player_ship.systems.has("teleporter")
	hud_refs["hack_btn"].visible = player_ship.systems.has("hacking")
	hud_refs["mind_btn"].visible = player_ship.systems.has("mind")
	_update_hud_labels()


func _rebuild_crew_list() -> void:
	var box: VBoxContainer = hud_refs["crew_list"]
	for c in box.get_children():
		c.queue_free()
	var friendly := _get_friendly_crew()
	for i in range(friendly.size()):
		var m: Dictionary = friendly[i]
		var stars := player_ship.get_crew_mastery_stars(m)
		var star_tag := (" ★%d" % stars) if stars > 0 else ""
		var cr_tag := " [K]" if str(m.species) == "crystal" else ""
		var btn := _mk_btn("%s (%d)%s%s" % [str(m.name), int(round(float(m.hp))), star_tag, cr_tag], func(): _on_crew_clicked(int(m.id)), bool(m.selected))
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		btn.custom_minimum_size.y = 28
		box.add_child(btn)
	# Show Clonebay queue entries if any
	for q in player_ship.clone_queue:
		var pct := int(round((1.0 - float(q.timer) / maxf(0.1, float(q.max_time))) * 100.0))
		var clbl := _mk_label("[CLONE] %s %d%%" % [str(q.crew.name), pct], 12, Color("65e8ff"))
		box.add_child(clbl)
	# Also show friendly boarders deployed on the enemy ship
	if enemy_ship != null and in_combat:
		for c in enemy_ship.crew:
			if bool(c.is_player) and c.hp > 0.0:
				var cid := int(c.id)
				var bbtn := _mk_btn("[BD] %s (%d)" % [str(c.name), int(round(float(c.hp)))], func(): _on_boarder_clicked(cid), cid == selected_boarder_id)
				bbtn.alignment = HORIZONTAL_ALIGNMENT_LEFT
				bbtn.custom_minimum_size.y = 28
				box.add_child(bbtn)


func _update_hud_labels() -> void:
	if player_ship == null:
		return
	if player_ship.god_mode:
		hud_refs["hull_lbl"].text = "HULL %d/%d ★불사신" % [player_ship.hull, player_ship.max_hull]
		hud_refs["hull_lbl"].add_theme_color_override("font_color", Color("ffd54f"))
	else:
		hud_refs["hull_lbl"].text = "HULL %d/%d" % [player_ship.hull, player_ship.max_hull]
		hud_refs["hull_lbl"].add_theme_color_override("font_color", Color("7eff8b") if player_ship.hull > 15 else (Color("ffd54f") if player_ship.hull > 8 else Color("ff5252")))
	if hud_refs.has("btn_god"):
		var gb: Button = hud_refs["btn_god"]
		gb.text = "GOD ON" if player_ship.god_mode else "GOD"
		gb.add_theme_stylebox_override("normal", _box(Color("4a380d") if player_ship.god_mode else Color("182532"), Color("ffd54f") if player_ship.god_mode else Color("496882"), 6, 6))
		gb.add_theme_color_override("font_color", Color("fff4c2") if player_ship.god_mode else Color("e6f0f7"))
	if hud_refs.has("btn_test"):
		var tb: Button = hud_refs["btn_test"]
		tb.add_theme_stylebox_override("normal", _box(Color("261e45") if test_mode else Color("182532"), Color("b794ff") if test_mode else Color("496882"), 6, 6))
	var sh_dots := ""
	for i in range(player_ship.shield_max_layers):
		sh_dots += "●" if i < player_ship.shield_layers else "○"
	if player_ship.zoltan_shield > 0:
		sh_dots += "+Z%d" % player_ship.zoltan_shield
	hud_refs["sh_lbl"].text = "SH %s" % (sh_dots if not sh_dots.is_empty() else "—")
	hud_refs["res_fuel"].text = "%d" % player_ship.fuel
	hud_refs["res_missiles"].text = "%d" % player_ship.missiles
	hud_refs["res_drones"].text = "%d" % player_ship.drone_parts
	hud_refs["res_scrap"].text = "%d" % player_ship.scrap
	for rk in ["fuel", "missiles", "drones", "scrap"]:
		var tr: TextureRect = hud_refs["icon_" + rk]
		if tr.texture == null:
			var rtex := pkg.load_texture("ui_icons/icon_%s.png" % rk) if (pkg != null and pkg.is_loaded) else FTLStandaloneAssets.get_texture("ui_icons/icon_%s.png" % rk)
			if rtex != null:
				tr.texture = rtex
	hud_refs["stat_lbl"].text = "EVA %d%% O2 %d%%" % [player_ship.get_evasion(), int(round(player_ship.get_average_oxygen()))]
	var haz_tag := ""
	match battle_view.hazard_kind:
		"ion_storm": haz_tag = " · ⚡ION"
		"asteroid": haz_tag = " · ASTEROID"
		"sun": haz_tag = " · FLARE"
		"pulsar": haz_tag = " · PULSAR"
	hud_refs["sec_lbl"].text = "S%d %s%s" % [sector_map.current_sector_index + 1, sector_map.current_sector_name, haz_tag]
	var bat_tag := (" +%dB" % player_ship.battery_bonus) if player_ship.battery_bonus > 0 else ""
	hud_refs["react_lbl"].text = "%d / %d%s" % [player_ship.get_available_reactor_power(), player_ship.get_total_reactor_max(), bat_tag]
	hud_refs["btn_jump"].text = "JUMP(J)" if (not in_combat or player_ship.ftl_charge >= 1.0) else "FTL %d%%" % int(player_ship.ftl_charge * 100.0)

	var cur_b: Dictionary = sector_map.beacons[sector_map.current_beacon_id] if not sector_map.beacons.is_empty() else {}
	hud_refs["btn_store"].visible = (not in_combat and str(cur_b.get("type", "")) == "store")

	# Update system buttons
	var sys_h: HBoxContainer = hud_refs["sys_h"]
	for btn in sys_h.get_children():
		var sname := str(btn.name).replace("SysBtn_", "")
		if not player_ship.systems.has(sname):
			continue
		var s: Dictionary = player_ship.systems[sname]
		var eff := player_ship.get_effective_system_power(sname)
		var bars := ""
		for lv in range(int(s.level)):
			if lv >= int(s.level) - int(s.damage):
				bars += "X"
			elif int(s.ion_level) > 0:
				bars += "◇"
			elif lv < eff:
				bars += "■"
			else:
				bars += "□"
		if sname == "artillery" and eff > 0 and in_combat:
			var apct := int(round(clampf(player_ship.artillery_charge / maxf(1.0, player_ship.artillery_cooldown), 0.0, 1.0) * 100.0))
			btn.text = "%s\n%d%%" % [bars, apct]
		else:
			btn.text = "%s\n%d/%d" % [bars, eff, int(s.level)]
		var suf := "blue1" if int(s.ion_level) > 0 else ("red1" if int(s.damage) >= int(s.level) else ("orange1" if int(s.damage) > 0 else ("grey1" if (eff <= 0 and not (sname in FTLShip.SUBSYSTEMS)) else "green1")))
		var stex := pkg.load_texture("icons/s_%s_%s.png" % [sname, suf]) if (pkg != null and pkg.is_loaded) else FTLStandaloneAssets.get_texture("icons/s_%s_%s.png" % [sname, suf])
		if stex != null:
			btn.icon = stex
			btn.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
			btn.vertical_icon_alignment = VERTICAL_ALIGNMENT_TOP
			btn.expand_icon = true

	# Update weapon buttons
	var wpn_h: HBoxContainer = hud_refs["wpn_h"]
	for i in range(wpn_h.get_child_count()):
		if i >= player_ship.weapons.size():
			break
		var wb: Button = wpn_h.get_child(i)
		var w: Dictionary = player_ship.weapons[i]
		var is_beam := str(w.bp.get("type", "")) == "BEAM"
		var eff_cd := player_ship.get_weapon_effective_cooldown(w)
		var max_chg := maxi(1, int(w.bp.get("chargeLevels", 1)))
		var cur_chg := int(w.get("charge_level", 0))
		var pct := int(round(clampf(float(w.charge) / maxf(0.1, eff_cd), 0.0, 1.0) * 100.0))
		var st := ("CHG %d/%d" % [cur_chg, max_chg]) if (max_chg > 1 and cur_chg > 0) else ("READY" if pct >= 100 else ("%d%%" % pct))
		if not bool(w.powered):
			st = "OFF"
		elif targeting_weapon_idx == i:
			st = "DRAG BEAM" if is_beam else "AIMING..."
		elif is_beam and not (w.get("beam_rooms", []) as Array).is_empty():
			st += " x%d" % (w.get("beam_rooms", []) as Array).size()
		elif int(w.target_room) >= 0:
			st += " ◎"
		var chain_cnt := int(w.get("chain_count", 0))
		if chain_cnt > 0 and bool(w.powered):
			st += " C%d" % chain_cnt
		wb.text = "[%d] %s\nPWR:%d  %s" % [i + 1, str(w.bp.get("short", w.id)).left(13), int(w.bp.get("power", 1)), st]
		var border := Color("7eff8b") if targeting_weapon_idx == i else (Color("ffcf5c") if bool(w.powered) else Color("3b4c5e"))
		wb.add_theme_stylebox_override("normal", _box(Color("1c2d3d") if bool(w.powered) else Color("111820"), border, 5, 6))

	# Update drone buttons
	var drone_h: HBoxContainer = hud_refs["drone_h"]
	for i in range(drone_h.get_child_count()):
		if i >= player_ship.drones.size():
			break
		var db_btn: Button = drone_h.get_child(i)
		var d: Dictionary = player_ship.drones[i]
		db_btn.text = "%s\n%s" % [str(d.bp.get("short", d.id)).left(10), "ON" if bool(d.powered) else "OFF"]

	# Update special system buttons (Teleporter, Hacking, Mind Control, Cloaking)
	if player_ship.systems.has("teleporter"):
		var tp_cd := player_ship.teleporter_cooldown
		hud_refs["tp_send_btn"].text = "TP %.0fs" % tp_cd if tp_cd > 0.0 else ("TARGET..." if special_target_mode == "tp_send" else "TP SEND (T)")
		hud_refs["tp_back_btn"].text = "TP %.0fs" % tp_cd if tp_cd > 0.0 else ("PICK..." if special_target_mode == "tp_back" else "TP BACK (Y)")
	if player_ship.systems.has("hacking"):
		if player_ship.hacking_active_timer > 0.0:
			hud_refs["hack_btn"].text = "HACKING %.0fs" % player_ship.hacking_active_timer
		elif player_ship.hacking_cooldown > 0.0:
			hud_refs["hack_btn"].text = "HACK %.0fs" % player_ship.hacking_cooldown
		elif player_ship.hacking_target_room >= 0:
			hud_refs["hack_btn"].text = "PULSE (H)"
		else:
			hud_refs["hack_btn"].text = "TARGET..." if special_target_mode == "hack" else "HACK (H)"
	if player_ship.systems.has("mind"):
		if player_ship.mind_cooldown > 0.0:
			hud_refs["mind_btn"].text = "MC %.0fs" % player_ship.mind_cooldown
		else:
			hud_refs["mind_btn"].text = "TARGET..." if special_target_mode == "mind" else "MIND (N)"
	if player_ship.systems.has("cloaking"):
		if player_ship.cloak_timer > 0.0:
			hud_refs["cloak_btn"].text = "CLOAK %.0fs" % player_ship.cloak_timer
		elif player_ship.cloak_cooldown > 0.0:
			hud_refs["cloak_btn"].text = "CD %.0fs" % player_ship.cloak_cooldown
		else:
			hud_refs["cloak_btn"].text = "CLOAK (C)"
	if player_ship.systems.has("battery"):
		if player_ship.battery_timer > 0.0:
			hud_refs["battery_btn"].text = "BAT %.0fs" % player_ship.battery_timer
		elif player_ship.battery_cooldown > 0.0:
			hud_refs["battery_btn"].text = "BAT CD %.0fs" % player_ship.battery_cooldown
		else:
			hud_refs["battery_btn"].text = "BAT (B)"

	# Banner
	var b_lbl: Label = hud_refs["banner"]
	if paused:
		b_lbl.text = "— PAUSED (Space 재개 · 전력/무기/승무원 명령 가능) —"
	elif in_combat and enemy_ship != null and enemy_ship.fleeing:
		b_lbl.text = "⚠ 적 함선 FTL 도주 충전 중 (%d%%) — 조종실/엔진을 파괴하세요!" % int(enemy_ship.flee_ftl_charge * 100.0)
	elif status_banner_time > 0.0:
		b_lbl.text = status_banner_text
	else:
		b_lbl.text = ""


# ==================== STAR MAP & BEACON JUMPS ====================
func _open_star_map() -> void:
	if in_combat and player_ship.ftl_charge < 1.0:
		_banner("FTL 드라이브 충전 중입니다 (%d%%)" % int(player_ship.ftl_charge * 100.0))
		return
	_open_modal("map", 740, 520)
	var head := HBoxContainer.new()
	modal_box.add_child(head)
	var tl := _mk_label("STAR MAP — Sector %d: %s (Fuel: %d)" % [sector_map.current_sector_index + 1, sector_map.current_sector_name, player_ship.fuel], 17, Color("7eff8b"))
	tl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(tl)
	head.add_child(_mk_btn("닫기 (ESC)", _close_modal))

	var mc := FTLMapCanvas.new()
	mc.sector_map = sector_map
	mc.pkg = pkg
	mc.has_long_scanners = player_ship.has_augment("ADV_SCANNERS") or player_ship.has_augment("LONG_RANGED_SCANNERS")
	mc.has_adv_ftl_nav = player_ship.has_augment("FTL_JUMPER")
	mc.beacon_clicked.connect(_on_beacon_jump_requested)
	modal_box.add_child(mc)

	var cur_b: Dictionary = sector_map.beacons[sector_map.current_beacon_id]
	if str(cur_b.type) == "exit" and sector_map.current_sector_index < 7:
		var next_row := HBoxContainer.new()
		next_row.add_theme_constant_override("separation", 10)
		modal_box.add_child(next_row)
		next_row.add_child(_mk_label("다음 섹터로 이동:", 14, Color("ffd54f")))
		for opt in sector_map.get_next_sector_options():
			var ob := _mk_btn("Sector %d: %s (%s)" % [int(opt.sector_index) + 1, str(opt.name), str(opt.kind)], func(): _jump_next_sector(int(opt.sector_index), int(opt.node_index)), true)
			next_row.add_child(ob)


func _on_beacon_jump_requested(bid: int) -> void:
	var adv_nav := player_ship.has_augment("FTL_JUMPER")
	if not sector_map.can_jump_to(bid, adv_nav):
		return
	if player_ship.fuel <= 0:
		_close_modal()
		_show_out_of_fuel_modal()
		return
	player_ship.fuel = maxi(0, player_ship.fuel - 1)
	if in_combat:
		player_ship.recover_active_drones()
		player_ship.clear_hacking(enemy_ship)
		selected_boarder_id = -1
		special_target_mode = ""
		in_combat = false
		enemy_ship = null
		battle_view.set_ships(player_ship, null)
		audio.set_combat(false)

	var b := sector_map.jump_to(bid, adv_nav)
	if b.is_empty():
		return
	player_ship.on_ftl_jump()
	player_ship.ion_storm_active = (str(b.hazard) == "ion_storm")
	player_ship._clamp_reactor_power()
	audio.play_sfx("jump")
	battle_view.clear_combat_fx()
	battle_view.trigger_jump_warp_fx()
	battle_view.set_backdrop(bid + sector_map.current_sector_index * 31, bool(b.nebula), str(b.hazard))
	_close_modal()
	_save_run()
	_trigger_beacon_encounter(b)


func _jump_next_sector(sector_idx: int, node_idx: int) -> void:
	sector_map.enter_sector(sector_idx, node_idx)
	var fd_cnt := player_ship.count_augment("FLEET_DISTRACTION") if player_ship != null else 0
	var fd_note := ""
	if sector_map.apply_fleet_distraction(fd_cnt):
		fd_note = "\n[Distraction Buoys delayed the Rebel Fleet by %d jump(s)!]" % fd_cnt
	audio.play_sfx("jump")
	audio.play_track(sector_map.current_sector_track, false)
	battle_view.clear_combat_fx()
	battle_view.trigger_jump_warp_fx()
	battle_view.set_backdrop(sector_idx * 17, sector_map.current_sector_kind == "NEBULA", "")
	_evaluate_run_achievements(false)
	_close_modal()
	_save_run()
	_show_event_modal({
		"text": "You arrive in Sector %d: %s.\n%s%s" % [
			sector_idx + 1,
			sector_map.current_sector_name,
			"The Rebel Flagship has been spotted near the Federation Base! Intercept and destroy it!" if sector_idx == 7 else "Navigate to the EXIT beacon ahead of the advancing Rebel Fleet.",
			fd_note
		],
		"choices": [{"text": "Proceed", "event": {}}],
	})


func _trigger_beacon_encounter(b: Dictionary) -> void:
	var btype := str(b.type)
	# Authentic FTL 1.6 Sector 8: Flagship destroys Federation Base after 3 turns on the Base!
	if sector_map.current_sector_index == 7 and sector_map.flagship_base_turns >= 3:
		mode = "defeat"
		in_combat = false
		audio.set_combat(false)
		_show_end_modal(false)
		return
	if sector_map.current_sector_index == 7 and int(b.id) == sector_map.flagship_beacon_id:
		_start_boss_fight(sector_map.flagship_phase)
		return
	if btype == "boss_base":
		if sector_map.current_sector_index == 7 and sector_map.flagship_beacon_id != int(b.id):
			_show_event_modal({
				"text": "You arrive at the Federation Base! The Rebel Flagship is advancing through this sector — intercept it before it spends 3 turns attacking the Base!",
				"choices": [
					{"text": "Engage Flagship directly (즉시 기함 요격)", "action": "next_boss_phase"},
					{"text": "Open Star Map (성도에서 기함/수리기지 확인)", "action": "open_map"},
				],
			})
			return
		_start_boss_fight(sector_map.flagship_phase)
		return
	if btype == "repair":
		b.type = "normal"
		player_ship.hull = mini(player_ship.max_hull, player_ship.hull + 15)
		player_ship.scrap += 20
		scrap_collected += 20
		player_ship.fuel += 2
		player_ship.missiles += 2
		player_ship.drone_parts += 2
		audio.play_sfx("upgradeSystem")
		_show_event_modal({
			"text": "Federation Forward Repair Station! Engineers rush aboard to weld hull plating and restock your armory.\n\n[+15 Hull, +20 Scrap, +2 Fuel, +2 Missiles, +2 Drone Parts]",
			"choices": [{"text": "Thank them and continue", "event": {}}],
		})
		return
	if btype == "store":
		var saved_st: Dictionary = b.get("store_data", {})
		if saved_st.is_empty():
			current_store_inventory = _generate_store_inventory()
			b["store_data"] = current_store_inventory
		else:
			current_store_inventory = saved_st
		_show_event_modal({
			"text": "You arrive at a friendly Federation trading post. Merchants hail your ship and offer supplies, weapons, and repairs.",
			"choices": [
				{"text": "Open Store (상점 열기)", "action": "open_store"},
				{"text": "Continue on your way", "event": {}},
			],
		})
		return
	if bool(b.rebel):
		battle_view.set_backdrop(int(b.id) + sector_map.current_sector_index * 31, bool(b.nebula), "pds")
		_start_combat("REBEL_SKINNY_ELITE" if db.ships.has("REBEL_SKINNY_ELITE") else "REBEL_SKINNY", "Warning! The Rebel Fleet has overtaken this beacon! An elite cruiser intercepts you under Anti-Ship Battery (ASB) fire!")
		hazard_timer = 18.0
		return
	if btype == "exit":
		_show_event_modal({
			"text": "You have reached the long-range Sector Exit Beacon. Open the Star Map (J) to choose your next sector.",
			"choices": [
				{"text": "Choose Next Sector (다음 섹터 선택)", "action": "open_map"},
				{"text": "Stay and prepare", "event": {}},
			],
		})
		return
	if btype == "hostile":
		var eid := db.pick_enemy_ship_id(sector_map.current_sector_index, sector_map.current_sector_id)
		_start_combat(eid, "Hostile vessel detected on approach vectors! Weapons hot — battle stations!")
		return

	# Resolve real FTL XML event from ftl.dat.vanilla!
	var ev := db.resolve_event(str(b.get("event_id", "")))
	if not ev.is_empty() and not str(ev.get("text", "")).is_empty():
		var ev_ship_id := str(ev.get("ship", ""))
		if not ev_ship_id.is_empty():
			pending_ship_event_id = ev_ship_id
		if bool(ev.get("hostile", false)):
			var use_se_id := ev_ship_id if not ev_ship_id.is_empty() else pending_ship_event_id
			var se: Dictionary = db.ship_events.get(use_se_id, {})
			var bp_id := db.resolve_ship_blueprint(str(se.get("auto_blueprint", "")), sector_map.current_sector_index, sector_map.current_sector_id)
			_start_combat(bp_id, str(ev.text), use_se_id)
			return
		_show_event_modal(ev)
		return

	# Clean fallback encounter
	if randf() < 0.55:
		var eid := db.pick_enemy_ship_id(sector_map.current_sector_index, sector_map.current_sector_id)
		_start_combat(eid, "A pirate raider drops out of cloak and locks weapons onto your hull!")
	else:
		var bonus_rw := db.roll_auto_reward("scrap_only", "MED", sector_map.current_sector_index, difficulty)
		var bonus := player_ship.add_scrap_with_augments(int(bonus_rw.scrap), true)
		scrap_collected += bonus
		_show_event_modal({
			"text": "You discover an abandoned derelict drifting near the beacon. Your crew salvages +%d Scrap from the hull." % bonus,
			"choices": [{"text": "Continue", "event": {}}],
		})


func _start_combat(enemy_bp_id: String, intro_text: String, ship_ev_id: String = "") -> void:
	active_ship_event_id = ship_ev_id
	enemy_ship = FTLShip.new()
	enemy_ship.difficulty = difficulty
	enemy_ship.init_from_blueprint(db, enemy_bp_id, false, sector_map.current_sector_index)
	if not ship_ev_id.is_empty() and db.ship_events.has(ship_ev_id):
		enemy_ship.configure_ship_event(db.ship_events[ship_ev_id])
	enemy_ship.ion_storm_active = (battle_view.hazard_kind == "ion_storm")
	enemy_ship._clamp_reactor_power()
	player_ship.difficulty = difficulty
	player_ship.apply_preigniter()
	in_combat = true
	player_ship.ftl_charge = 0.0
	hazard_timer = 11.0
	battle_view.set_ships(player_ship, enemy_ship)
	audio.set_combat(true)
	_show_event_modal({
		"text": intro_text + "\n\nEnemy Vessel: %s (Hull %d, Shields %d)" % [enemy_ship.ship_name, enemy_ship.hull, enemy_ship.shield_max_layers],
		"choices": [{"text": "Battle Stations! (전투 개시)", "event": {}}],
	})


func _start_boss_fight(phase: int) -> void:
	var bp_id := FTLShip.resolve_boss_blueprint_id(db, phase, difficulty)
	enemy_ship = FTLShip.new()
	enemy_ship.difficulty = difficulty
	enemy_ship.init_from_blueprint(db, bp_id, false, 7)
	player_ship.difficulty = difficulty
	player_ship.apply_preigniter()
	enemy_ship.is_boss = true
	enemy_ship.boss_phase = phase
	# Carry over surviving Flagship crew & AI state across phases (authentic FTL 1.6!)
	if phase > 1 and boss_saved_crew_count >= 0:
		while enemy_ship.crew.size() > boss_saved_crew_count:
			enemy_ship.crew.pop_back()
		if boss_saved_ai_active or boss_saved_crew_count == 0:
			enemy_ship.boss_ai_active = true
			enemy_ship.is_unmanned = true
	in_combat = true
	player_ship.ftl_charge = 0.0
	battle_view.set_ships(player_ship, enemy_ship)
	audio.play_track("laststand", true)
	_show_event_modal({
		"text": "THE REBEL FLAGSHIP (PHASE %d / 3)\nThe massive Rebel flagship looms ahead of the Federation Base. Destroy it to save the Federation!%s" % [
			phase,
			"\n[WARNING: Autonomous Flagship AI is active — systems will auto-repair!]" if enemy_ship.boss_ai_active else ""
		],
		"choices": [{"text": "Engage Flagship! (기함 교전 개시)", "event": {}}],
	})


# ==================== EVENT MODAL ====================
func _show_event_modal(ev: Dictionary) -> void:
	active_event = ev
	_open_modal("event", 640, 380)
	modal_box.add_child(_mk_label("BEACON TRANSMISSION", 15, Color("ffd54f")))
	modal_box.add_child(_mk_label(str(ev.get("text", "Nothing unusual at this beacon.")), 15, Color("e8f2fa"), true))

	var choices: Array = ev.get("choices", [])
	if choices.is_empty():
		choices = [{"text": "Continue", "event": {}}]
		active_event["choices"] = choices

	# Authentic FTL 1.6 Choice Filter (0x5e7f1f..0x5e810f): req + lvl..max_lvl + max_group deduplication + blue="false"
	var filtered: Array = []
	var group_best_idx: Dictionary = {}
	for raw_ch in choices:
		var ch: Dictionary = raw_ch
		var req := str(ch.get("req", ""))
		var req_lvl := int(ch.get("lvl", 1))
		var req_max := int(ch.get("max_lvl", 999))
		if not req.is_empty() and not _check_blue_requirement(req, req_lvl, req_max):
			continue
		var mg := int(ch.get("max_group", -1))
		if mg >= 0:
			if group_best_idx.has(mg):
				filtered[int(group_best_idx[mg])] = ch
			else:
				group_best_idx[mg] = filtered.size()
				filtered.append(ch)
		else:
			filtered.append(ch)

	if filtered.is_empty():
		filtered = [{"text": "Continue", "event": {}}]
	active_event["visible_choices"] = filtered

	for i in range(filtered.size()):
		var ch: Dictionary = filtered[i]
		var req := str(ch.get("req", ""))
		var is_blue := bool(ch.get("blue", not req.is_empty())) and not req.is_empty()
		var prefix := "[BLUE %s] " % req.to_upper() if is_blue else ""
		var btn := _mk_btn("%d. %s%s" % [i + 1, prefix, str(ch.get("text", "Continue"))], func(): _choose_event_option(ch), is_blue)
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		modal_box.add_child(btn)


func _check_blue_requirement(req: String, lvl: int, max_lvl: int = 999) -> bool:
	if player_ship == null:
		return false
	if req == "reactor":
		return player_ship.reactor_max >= lvl and player_ship.reactor_max <= max_lvl
	if req == "hull":
		return player_ship.hull >= lvl and player_ship.hull <= max_lvl
	if player_ship.systems.has(req):
		var slvl := int(player_ship.systems[req].level)
		return slvl >= lvl and slvl <= max_lvl
	if FTLShip.SYSTEM_ORDER.has(req):
		return lvl == 0 and max_lvl >= 0
	if db.augments.has(req) or player_ship.has_augment(req):
		var acnt := player_ship.count_augment(req)
		if lvl == 0 and max_lvl == 0:
			return acnt == 0
		return acnt >= maxi(1, lvl) and acnt <= max_lvl
	var c_cnt := 0
	for c in player_ship.crew:
		if bool(c.is_player) and float(c.hp) > 0.0:
			var csp := str(c.species)
			if csp == req or (req == "anaerobic" and csp == "lanius") or (req == "lanius" and csp == "anaerobic"):
				c_cnt += 1
	if c_cnt > 0 or db.crew_species.has(req) or req in ["anaerobic", "lanius"]:
		if lvl == 0 and max_lvl == 0:
			return c_cnt == 0
		if c_cnt >= maxi(1, lvl) and c_cnt <= max_lvl:
			return true
	# Weapon & Drone Blueprint or BlueprintList Blue Options (authentic FTL XML!)
	var blist: Array = db.blueprint_lists.get(req, [])
	var eq_cnt := 0
	for w in player_ship.weapons:
		var wid := str(w.id)
		if wid == req or blist.has(wid):
			eq_cnt += 1
	for d in player_ship.drones:
		var did := str(d.id)
		if did == req or blist.has(did):
			eq_cnt += 1
	if eq_cnt > 0:
		return eq_cnt >= maxi(1, lvl) and eq_cnt <= max_lvl
	return lvl == 0 and max_lvl == 0 and (db.weapons.has(req) or db.drones.has(req) or not blist.is_empty())


func _choose_event_option(ch: Dictionary) -> void:
	var action := str(ch.get("action", ""))
	if action == "open_store":
		_open_store()
		return
	elif action == "open_map":
		_open_star_map()
		return
	elif action == "next_boss_phase":
		_start_boss_fight(sector_map.flagship_phase)
		return

	var nxt := db.resolve_event(ch.get("event", {}))
	if nxt.is_empty():
		if in_combat and enemy_ship != null and enemy_ship.surrender_offered:
			enemy_ship.surrender_declined = true
		_close_modal()
		return
	_apply_event_outcome(nxt)


func _apply_event_outcome(nxt: Dictionary) -> void:
	var nxt_ship_id := str(nxt.get("ship", ""))
	if not nxt_ship_id.is_empty():
		pending_ship_event_id = nxt_ship_id
	# Authentic FTL 1.6 <ship hostile="false"/> inside surrender/truce choices ends active combat!
	if in_combat and bool(nxt.get("has_ship_tag", false)) and not bool(nxt.get("hostile", false)):
		_end_combat_peacefully()

	# Apply immediate rewards/effects (Authentic FTL 1.6 EventGenerator 0x5dfc90..0x5e7b90)
	var summary_lines: Array[String] = []
	var ar := str(nxt.get("autoReward", ""))
	if not ar.is_empty():
		var rw := db.roll_auto_reward(ar, str(nxt.get("autoRewardLevel", "MED")), sector_map.current_sector_index, difficulty)
		if int(rw.scrap) > 0:
			var sc := player_ship.add_scrap_with_augments(int(rw.scrap), true)
			scrap_collected += sc
			summary_lines.append("+%d Scrap" % sc)
		if int(rw.fuel) > 0:
			player_ship.fuel += int(rw.fuel)
			summary_lines.append("+%d Fuel" % int(rw.fuel))
		if int(rw.missiles) > 0:
			player_ship.missiles += int(rw.missiles)
			summary_lines.append("+%d Missiles" % int(rw.missiles))
		if int(rw.drones) > 0:
			player_ship.drone_parts += int(rw.drones)
			summary_lines.append("+%d Drone Parts" % int(rw.drones))
		if not str(rw.weapon).is_empty() and player_ship.add_weapon(str(rw.weapon)):
			summary_lines.append("+Weapon: %s" % str(db.weapons[str(rw.weapon)].title))
			_rebuild_hud_controls()
		if not str(rw.drone).is_empty() and player_ship.add_drone(str(rw.drone)):
			summary_lines.append("+Drone: %s" % str(db.drones[str(rw.drone)].title))
			_rebuild_hud_controls()
		if not str(rw.augment).is_empty():
			var r_aid := str(rw.augment)
			if player_ship.can_add_augment(r_aid):
				player_ship.augments.append(r_aid)
				summary_lines.append("+Augment: %s" % str(db.augments.get(r_aid, {}).get("title", r_aid)))
			else:
				var dup_sc := player_ship.add_scrap_with_augments(25, true)
				scrap_collected += dup_sc
				summary_lines.append("+%d Scrap (Duplicate/Full Augment)" % dup_sc)
	for im_item in nxt.get("item_modify", []):
		var itype := str(im_item.get("type", "scrap"))
		var lo := int(im_item.get("min", 0))
		var hi := int(im_item.get("max", lo))
		var delta_val := randi_range(mini(lo, hi), maxi(lo, hi))
		if delta_val == 0:
			continue
		if itype == "scrap":
			if delta_val > 0:
				var adj_sc := player_ship.add_scrap_with_augments(delta_val, true)
				scrap_collected += adj_sc
				summary_lines.append("+%d Scrap" % adj_sc)
			else:
				player_ship.scrap = maxi(0, player_ship.scrap + delta_val)
				summary_lines.append("%+d Scrap" % delta_val)
		elif itype == "fuel":
			player_ship.fuel = maxi(0, player_ship.fuel + delta_val)
			summary_lines.append("%+d Fuel" % delta_val)
		elif itype == "missiles":
			player_ship.missiles = maxi(0, player_ship.missiles + delta_val)
			summary_lines.append("%+d Missiles" % delta_val)
		elif itype == "drones":
			player_ship.drone_parts = maxi(0, player_ship.drone_parts + delta_val)
			summary_lines.append("%+d Drones" % delta_val)
	if bool(nxt.get("repair", false)):
		player_ship.hull = mini(player_ship.max_hull, player_ship.hull + 15)
		summary_lines.append("+15 Hull Repair")
	var dmg := int(nxt.get("damage", 0))
	if dmg != 0 and not (dmg > 0 and player_ship.god_mode):
		player_ship.hull = clampi(player_ship.hull - dmg, 1, player_ship.max_hull)
		summary_lines.append("%+d Hull" % (-dmg))
		var dsys := str(nxt.get("damage_system", ""))
		var deff := str(nxt.get("damage_effect", ""))
		if not dsys.is_empty() and player_ship.systems.has(dsys):
			var drid := int(player_ship.systems[dsys].room)
			if dmg > 0:
				player_ship.apply_system_damage(dsys, mini(2, dmg))
			if player_ship.room_by_id.has(drid) and not player_ship.god_mode:
				if deff in ["fire", "all"]:
					player_ship.room_by_id[drid].fires = mini(2, int(player_ship.room_by_id[drid].fires) + 1)
					player_ship.room_by_id[drid].fire_hp = 100.0
				if deff in ["breach", "all"]:
					player_ship.room_by_id[drid].breach = 1
					player_ship.room_by_id[drid].breach_hp = 100.0
	var mp_val := int(nxt.get("modifyPursuit", 0))
	if mp_val != 0:
		sector_map.modify_pursuit(mp_val)
		summary_lines.append("Rebel Fleet %s %d Jump(s)" % ["Delayed" if mp_val < 0 else "Advanced", abs(mp_val)])
	if bool(nxt.get("reveal_map", false)):
		sector_map.reveal_all_beacons()
		summary_lines.append("Sector Map Revealed")
	var upg_d: Dictionary = nxt.get("upgrade", {})
	if not upg_d.is_empty():
		var usys := str(upg_d.get("system", "reactor"))
		var uamt := maxi(1, int(upg_d.get("amount", 1)))
		if usys == "reactor":
			player_ship.reactor_max = mini(25, player_ship.reactor_max + uamt)
			summary_lines.append("+%d Reactor" % uamt)
		elif player_ship.systems.has(usys):
			var sd: Dictionary = player_ship.systems[usys]
			sd.level = mini(int(sd.max_level), int(sd.level) + uamt)
			summary_lines.append("+%d %s" % [uamt, usys.capitalize()])
	var cur_sec_id := sector_map.current_sector_id if sector_map != null else ""
	var wpn := str(nxt.get("weapon", ""))
	if not wpn.is_empty():
		var wpick := db.pick_store_weapons(1, cur_sec_id)
		var wid := wpn if db.weapons.has(wpn) else (wpick[0] if not wpick.is_empty() else "")
		if not wid.is_empty() and player_ship.add_weapon(wid):
			summary_lines.append("+Weapon: %s" % str(db.weapons[wid].title))
			_rebuild_hud_controls()
	var drn := str(nxt.get("drone", ""))
	if not drn.is_empty():
		var dpick := db.pick_store_drones(1, cur_sec_id)
		var did := drn if db.drones.has(drn) else (dpick[0] if not dpick.is_empty() else "")
		if not did.is_empty() and player_ship.add_drone(did):
			summary_lines.append("+Drone: %s" % str(db.drones[did].title))
			_rebuild_hud_controls()
	var aug_id := str(nxt.get("augment", ""))
	if not aug_id.is_empty():
		var apick := db.pick_store_augments(1, cur_sec_id)
		var aid := aug_id if db.augments.has(aug_id) else (apick[0] if not apick.is_empty() else "")
		if not aid.is_empty():
			if player_ship.can_add_augment(aid):
				player_ship.augments.append(aid)
				summary_lines.append("+Augment: %s" % str(db.augments.get(aid, {}).get("title", aid)))
			else:
				var dup_sc2 := player_ship.add_scrap_with_augments(25, true)
				scrap_collected += dup_sc2
				summary_lines.append("+%d Scrap (Duplicate/Full Augment)" % dup_sc2)
	var cm_amt := int(nxt.get("crew_amount", 1 if not str(nxt.get("crew", "")).is_empty() else 0))
	var cm := str(nxt.get("crew", ""))
	if cm_amt < 0 and not player_ship.god_mode:
		var lost_cm := player_ship.remove_random_crew(false)
		if not lost_cm.is_empty():
			summary_lines.append("-Crew: %s" % lost_cm)
			_rebuild_hud_controls()
	elif (cm_amt > 0 or not cm.is_empty()) and _get_friendly_crew().size() < 8:
		var sp := cm
		if sp.is_empty() or sp == "random" or sp == "traitor" or not db.crew_species.has(sp):
			sp = str(FTLDatabase.PLAYABLE_CREW_SPECIES[randi() % FTLDatabase.PLAYABLE_CREW_SPECIES.size()])
		var add_cnt := maxi(1, cm_amt)
		for _ci in range(add_cnt):
			if _get_friendly_crew().size() >= 8:
				break
			var new_c := player_ship.add_crew(sp, player_ship.rooms[0].id, true, str(nxt.get("crew_name", "")))
			var cskills: Dictionary = nxt.get("crew_skills", {})
			if not cskills.is_empty():
				player_ship.apply_crew_skill_tiers(int(new_c.id), cskills)
			if profile != null and not test_mode:
				profile.stats["total_crew_hired"] = int(profile.stats.get("total_crew_hired", 0)) + 1
			summary_lines.append("+Crew: %s (%s)" % [str(new_c.name), sp.capitalize()])
		_rebuild_hud_controls()
	var rc_d: Dictionary = nxt.get("removeCrew", {})
	if bool(rc_d.get("enabled", false)) and not player_ship.god_mode:
		var lost := player_ship.remove_random_crew(bool(rc_d.get("clone", true)))
		if not lost.is_empty():
			summary_lines.append("-Crew: %s" % lost)
			_rebuild_hud_controls()
	var bd_d: Dictionary = nxt.get("boarders", {})
	if not bd_d.is_empty() and not player_ship.rooms.is_empty():
		var bcnt := randi_range(int(bd_d.get("min", 1)), int(bd_d.get("max", 2)))
		var bsp := str(bd_d.get("species", "human"))
		if not db.crew_species.has(bsp):
			bsp = "human"
		for _bi in range(bcnt):
			var br := int(player_ship.rooms[randi() % player_ship.rooms.size()].id)
			player_ship.add_crew(bsp, br, false, "Intruder")
		summary_lines.append("INTRUDERS (%d %s)!" % [bcnt, bsp.capitalize()])
	var ev_env := str(nxt.get("environment", ""))
	if not ev_env.is_empty():
		var is_neb := (ev_env == "nebula" or ev_env == "ion_storm")
		battle_view.set_backdrop(sector_map.current_beacon_id + 7, is_neb, "" if ev_env == "nebula" else ev_env)
		player_ship.ion_storm_active = (ev_env == "ion_storm")
		player_ship._clamp_reactor_power()
		summary_lines.append("Hazard: %s" % ev_env.to_upper())
	for st_item in nxt.get("status", []):
		if str(st_item.get("target", "player")) == "player":
			player_ship.apply_event_status(str(st_item.get("type", "limit")), str(st_item.get("system", "")), int(st_item.get("amount", 1)))
	var q_ev := str(nxt.get("quest", ""))
	if not q_ev.is_empty():
		var qbid := sector_map.add_quest_beacon(q_ev)
		if qbid >= 0:
			summary_lines.append("QUEST MARKED ON MAP")
	if bool(nxt.get("secretSector", false)):
		sector_map.enter_secret_crystal_sector()
		audio.play_sfx("jump")
		audio.play_track(sector_map.current_sector_track, false)
		battle_view.clear_combat_fx()
		battle_view.set_backdrop(777, false, "")
		summary_lines.append("WARPED TO HIDDEN CRYSTAL WORLDS!")

	if bool(nxt.get("store", false)):
		current_store_inventory = _generate_store_inventory()
		if sector_map != null and sector_map.current_beacon_id >= 0 and sector_map.current_beacon_id < sector_map.beacons.size():
			sector_map.beacons[sector_map.current_beacon_id]["type"] = "store"
			sector_map.beacons[sector_map.current_beacon_id]["store_data"] = current_store_inventory
		_open_store()
		return
	if bool(nxt.get("hostile", false)):
		var use_se_id2 := str(nxt.get("ship", ""))
		if use_se_id2.is_empty():
			use_se_id2 = pending_ship_event_id
		var se: Dictionary = db.ship_events.get(use_se_id2, {})
		var bp_id := db.resolve_ship_blueprint(str(se.get("auto_blueprint", "")), sector_map.current_sector_index, sector_map.current_sector_id)
		_start_combat(bp_id, str(nxt.get("text", "Enemy engages!")), use_se_id2)
		return

	_evaluate_run_achievements(false)
	var txt := str(nxt.get("text", ""))
	if not summary_lines.is_empty():
		txt = (txt + "\n\n" if not txt.is_empty() else "") + "[" + ", ".join(PackedStringArray(summary_lines)) + "]"
	if not txt.is_empty() or not (nxt.get("choices", []) as Array).is_empty():
		nxt["text"] = txt
		_show_event_modal(nxt)
	else:
		if in_combat and enemy_ship != null and enemy_ship.surrender_offered:
			enemy_ship.surrender_declined = true
		_close_modal()


# ==================== UPGRADES & STORE MODALS ====================
func _open_upgrades() -> void:
	if in_combat:
		_banner("전투 중에는 함선 업그레이드를 할 수 없습니다.")
		return
	_open_modal("upgrades", 760, 500)
	var head := HBoxContainer.new()
	modal_box.add_child(head)
	var tl := _mk_label("SHIP UPGRADES & EQUIPMENT  (Scrap: %d)" % player_ship.scrap, 18, Color("ffd54f"))
	tl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(tl)
	head.add_child(_mk_btn("닫기 (ESC)", _close_modal))

	var r_cost := player_ship.get_reactor_upgrade_cost()
	var r_btn := _mk_btn(
		"REACTOR (%d / 25) — Upgrade (%d Scrap)" % [player_ship.reactor_max, r_cost] if r_cost >= 0 else "REACTOR MAXED (25/25)",
		func():
			if player_ship.upgrade_reactor():
				_rebuild_hud_controls()
				_open_upgrades()
	, r_cost >= 0 and player_ship.scrap >= r_cost)
	modal_box.add_child(r_btn)

	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 8)
	modal_box.add_child(grid)
	for sname in FTLShip.SYSTEM_ORDER:
		if not player_ship.systems.has(sname):
			continue
		var s: Dictionary = player_ship.systems[sname]
		var cost := player_ship.get_system_upgrade_cost(sname)
		var label := "%s  Lv.%d/%d  —  %s" % [sname.to_upper(), int(s.level), int(s.max_level), ("%d Scrap" % cost) if cost >= 0 else "MAX"]
		var sb := _mk_btn(label, func():
			if player_ship.upgrade_system(sname):
				_rebuild_hud_controls()
				_open_upgrades()
		, cost >= 0 and player_ship.scrap >= cost)
		sb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		grid.add_child(sb)

	if not player_ship.cargo_weapons.is_empty():
		modal_box.add_child(_mk_label("CARGO WEAPONS (클릭해 마지막 슬롯과 교체)", 14, Color("93b9d8")))
		for i in range(player_ship.cargo_weapons.size()):
			var wid := player_ship.cargo_weapons[i]
			var wb := _mk_btn("Equip %s" % str(db.weapons.get(wid, {}).get("title", wid)), func():
				var swapped := player_ship.cargo_weapons[i]
				if player_ship.weapons.size() < player_ship.weapon_slots:
					player_ship.cargo_weapons.remove_at(i)
					player_ship.add_weapon(swapped)
				else:
					var old_id: String = player_ship.weapons[-1].id
					player_ship.weapons.pop_back()
					player_ship.cargo_weapons[i] = old_id
					player_ship.add_weapon(swapped)
				_rebuild_hud_controls()
				_open_upgrades()
			)
			modal_box.add_child(wb)

	if not player_ship.cargo_drones.is_empty():
		modal_box.add_child(_mk_label("CARGO DRONES (클릭해 장착/교체)", 14, Color("5ce1ff")))
		for i in range(player_ship.cargo_drones.size()):
			var did := player_ship.cargo_drones[i]
			var db_btn := _mk_btn("Equip Drone: %s" % str(db.drones.get(did, {}).get("title", did)), func():
				var swapped := player_ship.cargo_drones[i]
				if player_ship.drones.size() < player_ship.drone_slots:
					player_ship.cargo_drones.remove_at(i)
					player_ship.add_drone(swapped)
				elif not player_ship.drones.is_empty():
					var old_id: String = player_ship.drones[-1].id
					player_ship.drones.pop_back()
					player_ship.cargo_drones[i] = old_id
					player_ship.add_drone(swapped)
				_rebuild_hud_controls()
				_open_upgrades()
			)
			modal_box.add_child(db_btn)

	if not player_ship.augments.is_empty():
		modal_box.add_child(_mk_label("AUGMENTS (%d/3)" % player_ship.augments.size(), 14, Color("c8f0a0")))
		for aid in player_ship.augments:
			var abp: Dictionary = db.augments.get(aid, {})
			var albl := _mk_label("• %s — %s" % [str(abp.get("title", aid)), str(abp.get("desc", "")).left(84)], 12, Color("d8e8f5"))
			modal_box.add_child(albl)

	# Crew Roster, Skills & Dismissal
	var roster := _get_friendly_crew()
	if not roster.is_empty():
		modal_box.add_child(_mk_label("CREW ROSTER & SKILLS (%d/8)" % roster.size(), 14, Color("93b9d8")))
		for m in roster:
			var row := HBoxContainer.new()
			row.add_theme_constant_override("separation", 8)
			modal_box.add_child(row)
			var sk: Dictionary = m.get("skills", {})
			var clbl := _mk_label(
				"%s [%s] HP %d/%d · P:%d E:%d S:%d W:%d R:%d C:%d" % [
					str(m.name), str(m.species).capitalize(), int(round(float(m.hp))), int(round(float(m.max_hp))),
					int(sk.get("pilot", 0)), int(sk.get("engines", 0)), int(sk.get("shields", 0)),
					int(sk.get("weapons", 0)), int(sk.get("repair", 0)), int(sk.get("combat", 0))
				], 12, Color("e6eef5")
			)
			clbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			row.add_child(clbl)
			if roster.size() > 1:
				var cid := int(m.id)
				row.add_child(_mk_btn("Dismiss", func():
					if player_ship.dismiss_crew(cid):
						_rebuild_hud_controls()
						_open_upgrades()
				))


func _generate_store_inventory() -> Dictionary:
	var sec_id := sector_map.current_sector_id if sector_map != null else ""
	var bundled_pool := ["DEFENSE_1", "REPAIR", "COMBAT_1"]
	return {
		"sector_id": sec_id,
		"fuel_stock": randi_range(3, 7),
		"missile_stock": randi_range(2, 7),
		"drone_stock": randi_range(2, 4),
		"weapons": db.pick_store_weapons(3, sec_id),
		"drones": db.pick_store_drones(3, sec_id),
		"crew_list": db.pick_store_crew(3, sec_id),
		"augments": db.pick_store_augments(3, sec_id),
		"bundled_drone": str(bundled_pool[randi() % bundled_pool.size()]),
	}


func _open_store() -> void:
	if current_store_inventory.is_empty():
		current_store_inventory = _generate_store_inventory()
	_open_modal("store", 780, 540)
	var head := HBoxContainer.new()
	modal_box.add_child(head)
	var sec_label := sector_map.current_sector_name if sector_map != null and not sector_map.current_sector_name.is_empty() else "Federation"
	var tl := _mk_label("STORE · %s  (Scrap: %d · Hull: %d/%d)" % [sec_label, player_ship.scrap, player_ship.hull, player_ship.max_hull], 18, Color("7eff8b"))
	tl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(tl)
	head.add_child(_mk_btn("닫기 (ESC)", _close_modal))

	var sup := HBoxContainer.new()
	sup.add_theme_constant_override("separation", 8)
	modal_box.add_child(sup)
	var f_stock := int(current_store_inventory.get("fuel_stock", 5))
	var f_btn := _mk_btn("+1 Fuel (3 Scrap) [%d left]" % f_stock, func():
		if player_ship.scrap >= 3 and int(current_store_inventory.get("fuel_stock", 0)) > 0:
			player_ship.scrap -= 3
			player_ship.fuel += 1
			current_store_inventory["fuel_stock"] = int(current_store_inventory.get("fuel_stock", 1)) - 1
			audio.play_sfx("upgradeSystem")
			_open_store()
	, f_stock > 0 and player_ship.scrap >= 3)
	f_btn.disabled = (f_stock <= 0 or player_ship.scrap < 3)
	sup.add_child(f_btn)

	var m_stock := int(current_store_inventory.get("missile_stock", 4))
	var m_btn := _mk_btn("+1 Missile (6 Scrap) [%d left]" % m_stock, func():
		if player_ship.scrap >= 6 and int(current_store_inventory.get("missile_stock", 0)) > 0:
			player_ship.scrap -= 6
			player_ship.missiles += 1
			current_store_inventory["missile_stock"] = int(current_store_inventory.get("missile_stock", 1)) - 1
			audio.play_sfx("upgradeSystem")
			_open_store()
	, m_stock > 0 and player_ship.scrap >= 6)
	m_btn.disabled = (m_stock <= 0 or player_ship.scrap < 6)
	sup.add_child(m_btn)

	var d_stock := int(current_store_inventory.get("drone_stock", 3))
	var d_btn := _mk_btn("+1 Drone Part (8 Scrap) [%d left]" % d_stock, func():
		if player_ship.scrap >= 8 and int(current_store_inventory.get("drone_stock", 0)) > 0:
			player_ship.scrap -= 8
			player_ship.drone_parts += 1
			current_store_inventory["drone_stock"] = int(current_store_inventory.get("drone_stock", 1)) - 1
			audio.play_sfx("upgradeSystem")
			_open_store()
	, d_stock > 0 and player_ship.scrap >= 8)
	d_btn.disabled = (d_stock <= 0 or player_ship.scrap < 8)
	sup.add_child(d_btn)

	var rep_cost := int(REPAIR_COST_BY_SECTOR[clampi(sector_map.current_sector_index, 0, REPAIR_COST_BY_SECTOR.size() - 1)])
	sup.add_child(_mk_btn("Repair +1 Hull (%d Scrap)" % rep_cost, func():
		if player_ship.scrap >= rep_cost and player_ship.hull < player_ship.max_hull:
			player_ship.scrap -= rep_cost; player_ship.hull += 1; audio.play_sfx("upgradeSystem"); _open_store()
	, player_ship.hull < player_ship.max_hull and player_ship.scrap >= rep_cost))
	var missing_hull := player_ship.max_hull - player_ship.hull
	var full_rep_cost := missing_hull * rep_cost
	if missing_hull > 1:
		sup.add_child(_mk_btn("Repair All +%d (%d Scrap)" % [missing_hull, full_rep_cost], func():
			var can_buy := mini(missing_hull, int(player_ship.scrap / rep_cost))
			if can_buy > 0:
				player_ship.scrap -= can_buy * rep_cost
				player_ship.hull += can_buy
				audio.play_sfx("upgradeSystem")
				_open_store()
		, player_ship.scrap >= rep_cost))

	modal_box.add_child(_mk_label("WEAPONS & DRONES (섹터 희귀도 반영)", 14, Color("ffd54f")))
	for wid in current_store_inventory.get("weapons", []):
		var w: Dictionary = db.weapons.get(str(wid), {})
		var cost := int(w.get("cost", 50))
		modal_box.add_child(_mk_btn("%s (%d PWR · %d DMG · %d Scrap)" % [str(w.get("title", wid)), int(w.get("power", 1)), int(w.get("damage", 1)), cost], func():
			if player_ship.scrap >= cost and player_ship.add_weapon(str(wid)):
				player_ship.scrap -= cost
				current_store_inventory.weapons.erase(wid)
				audio.play_sfx("upgradeSystem")
				_rebuild_hud_controls()
				_open_store()
		, player_ship.scrap >= cost))
	for did in current_store_inventory.get("drones", []):
		var dr: Dictionary = db.drones.get(str(did), {})
		var dcost := int(dr.get("cost", 50))
		modal_box.add_child(_mk_btn("Drone: %s (%d PWR · %s · %d Scrap)" % [str(dr.get("title", did)), int(dr.get("power", 2)), str(dr.get("type", "COMBAT")), dcost], func():
			if player_ship.scrap >= dcost and player_ship.add_drone(str(did)):
				player_ship.scrap -= dcost
				current_store_inventory.drones.erase(did)
				audio.play_sfx("upgradeSystem")
				_rebuild_hud_controls()
				_open_store()
		, player_ship.scrap >= dcost))

	modal_box.add_child(_mk_label("CREW & AUGMENTS (섹터 종족 풀 반영)", 14, Color("93b9d8")))
	var crew_offers: Array = current_store_inventory.get("crew_list", [])
	if crew_offers.is_empty() and not str(current_store_inventory.get("crew", "")).is_empty():
		crew_offers = [str(current_store_inventory.get("crew", ""))]
		current_store_inventory["crew_list"] = crew_offers
	for ci_idx in range(crew_offers.size()):
		var slot_idx := ci_idx
		var crew_sp := str(crew_offers[ci_idx])
		if crew_sp.is_empty():
			continue
		var cbp: Dictionary = db.crew_species.get(crew_sp, {})
		var ccost := int(cbp.get("cost", 45))
		var can_hire := player_ship.scrap >= ccost and _get_friendly_crew().size() < 8
		var cbtn := _mk_btn("Hire %s Crew (%d Scrap)" % [str(cbp.get("title", crew_sp.capitalize())), ccost], func():
			if player_ship.scrap >= ccost and _get_friendly_crew().size() < 8:
				player_ship.scrap -= ccost
				player_ship.add_crew(crew_sp, player_ship.rooms[0].id, true)
				var clist: Array = current_store_inventory.get("crew_list", [])
				if slot_idx < clist.size():
					clist.remove_at(slot_idx)
				current_store_inventory["crew"] = ""
				if profile != null and not test_mode:
					profile.stats["total_crew_hired"] = int(profile.stats.get("total_crew_hired", 0)) + 1
				audio.play_sfx("upgradeSystem")
				_rebuild_hud_controls()
				_open_store()
		, can_hire)
		cbtn.disabled = not can_hire
		modal_box.add_child(cbtn)

	for aid in current_store_inventory.get("augments", []):
		var a: Dictionary = db.augments.get(str(aid), {})
		var acost := int(a.get("cost", 50))
		var can_equip_aug := player_ship.can_add_augment(str(aid))
		var dup_tag := "" if can_equip_aug else " [보유중/슬롯포화]"
		var abtn := _mk_btn("Augment: %s (%d Scrap)%s" % [str(a.get("title", aid)), acost, dup_tag], func():
			if player_ship.scrap >= acost and player_ship.can_add_augment(str(aid)):
				player_ship.scrap -= acost
				player_ship.augments.append(str(aid))
				current_store_inventory.augments.erase(aid)
				audio.play_sfx("upgradeSystem")
				_open_store()
		, player_ship.scrap >= acost and can_equip_aug)
		abtn.disabled = not (player_ship.scrap >= acost and can_equip_aug)
		modal_box.add_child(abtn)

	# Authentic SystemStoreBox (0x519080..0x519218): Drone Control includes free DEFENSE_1/REPAIR/COMBAT_1 at 60 + int(cost/2)!
	var bundled_did := str(current_store_inventory.get("bundled_drone", "DEFENSE_1"))
	var bundled_bp: Dictionary = db.drones.get(bundled_did, {})
	var bundled_cost := 60 + int(int(bundled_bp.get("cost", 50)) / 2)
	var bundled_title := str(bundled_bp.get("short", bundled_bp.get("title", bundled_did)))
	var sys_catalog := [
		{"id": "teleporter", "name": "Crew Teleporter (텔레포터 보딩)", "cost": 90},
		{"id": "hacking", "name": "Hacking System (해킹 +2 드론부품)", "cost": 80},
		{"id": "mind", "name": "Mind Control (마인드 컨트롤)", "cost": 75},
		{"id": "cloaking", "name": "Cloaking (은폐 장치)", "cost": 150},
		{"id": "battery", "name": "Backup Battery (예비 배터리 +2/+4 전력)", "cost": 35},
		{"id": "drones", "name": "Drone Control + Free %s" % bundled_title, "cost": bundled_cost, "bundled_drone": bundled_did},
		{"id": "clonebay", "name": "Clone Bay (클론베이 · 의료실 대체)", "cost": 50},
		{"id": "medbay", "name": "Medbay (의료실 · 클론베이 대체)", "cost": 50},
	]
	var avail_sys: Array = []
	for item in sys_catalog:
		if not player_ship.systems.has(str(item.id)):
			avail_sys.append(item)
	if not avail_sys.is_empty():
		modal_box.add_child(_mk_label("INSTALLABLE SYSTEMS (시스템 증설 · 드론 번들 & 의료 교체)", 14, Color("7eff8b")))
		var sgrid := GridContainer.new()
		sgrid.columns = 2
		sgrid.add_theme_constant_override("h_separation", 8)
		sgrid.add_theme_constant_override("v_separation", 6)
		modal_box.add_child(sgrid)
		for item in avail_sys:
			var sid := str(item.id)
			var scost := int(item.cost)
			var b_did := str(item.get("bundled_drone", ""))
			var sbtn := _mk_btn("%s (%d Scrap)" % [str(item.name), scost], func():
				if player_ship.scrap >= scost and player_ship.install_system(sid):
					player_ship.scrap -= scost
					if sid == "hacking" or sid == "drones":
						player_ship.drone_parts += 2
					if sid == "drones" and not b_did.is_empty():
						player_ship.add_drone(b_did)
					audio.play_sfx("upgradeSystem")
					_rebuild_hud_controls()
					_open_store()
			, player_ship.scrap >= scost)
			sbtn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			sgrid.add_child(sbtn)

	# Authentic FTL 1.6 Store Selling (50% scrap resale for Weapons, Cargo, Drones, Augments)
	if not player_ship.weapons.is_empty() or not player_ship.cargo_weapons.is_empty() or not player_ship.drones.is_empty() or not player_ship.cargo_drones.is_empty() or not player_ship.augments.is_empty():
		modal_box.add_child(_mk_label("SELL EQUIPMENT (장비 판매 · 50% 스크랩 환급)", 14, Color("ffcf5c")))
		var sell_grid := GridContainer.new()
		sell_grid.columns = 2
		sell_grid.add_theme_constant_override("h_separation", 8)
		sell_grid.add_theme_constant_override("v_separation", 6)
		modal_box.add_child(sell_grid)
		for wi in range(player_ship.weapons.size()):
			var w_item: Dictionary = player_ship.weapons[wi]
			var sval := maxi(1, int(floor(float(w_item.bp.get("cost", 40)) * 0.5)))
			var idx_w := wi
			sell_grid.add_child(_mk_btn("Sell %s (+%d Scrap)" % [str(w_item.bp.get("title", w_item.id)), sval], func():
				if player_ship.sell_weapon(idx_w, false) > 0:
					_rebuild_hud_controls(); _open_store()
			))
		for ci in range(player_ship.cargo_weapons.size()):
			var cwid := player_ship.cargo_weapons[ci]
			var cw_bp: Dictionary = db.weapons.get(cwid, {})
			var sval := maxi(1, int(floor(float(cw_bp.get("cost", 40)) * 0.5)))
			var idx_cw := ci
			sell_grid.add_child(_mk_btn("Sell Cargo %s (+%d Scrap)" % [str(cw_bp.get("title", cwid)), sval], func():
				if player_ship.sell_weapon(idx_cw, true) > 0:
					_open_store()
			))
		for di in range(player_ship.drones.size()):
			var d_item: Dictionary = player_ship.drones[di]
			var sval := maxi(1, int(floor(float(d_item.bp.get("cost", 40)) * 0.5)))
			var idx_d := di
			sell_grid.add_child(_mk_btn("Sell Drone %s (+%d Scrap)" % [str(d_item.bp.get("title", d_item.id)), sval], func():
				if player_ship.sell_drone(idx_d, false) > 0:
					_rebuild_hud_controls(); _open_store()
			))
		for cdi in range(player_ship.cargo_drones.size()):
			var cdid := player_ship.cargo_drones[cdi]
			var cd_bp: Dictionary = db.drones.get(cdid, {})
			var sval := maxi(1, int(floor(float(cd_bp.get("cost", 40)) * 0.5)))
			var idx_cd := cdi
			sell_grid.add_child(_mk_btn("Sell Cargo %s (+%d Scrap)" % [str(cd_bp.get("title", cdid)), sval], func():
				if player_ship.sell_drone(idx_cd, true) > 0:
					_open_store()
			))
		for ai in range(player_ship.augments.size()):
			var aid_s := player_ship.augments[ai]
			var abp_s: Dictionary = db.augments.get(aid_s, {})
			var sval := maxi(1, int(floor(float(abp_s.get("cost", 40)) * 0.5)))
			var idx_a := ai
			sell_grid.add_child(_mk_btn("Sell Aug %s (+%d Scrap)" % [str(abp_s.get("title", aid_s)), sval], func():
				if player_ship.sell_augment(idx_a) > 0:
					_open_store()
			))


func _open_profile_modal() -> void:
	_open_modal("profile", 780, 560)
	var head := HBoxContainer.new()
	modal_box.add_child(head)
	var src_lbl := profile.source_label if (profile != null and profile.loaded) else "미연동"
	var tl := _mk_label("FTL PROFILE & HALL OF FAME (%s)" % src_lbl, 18, Color("ffd54f"))
	tl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(tl)
	head.add_child(_mk_btn("닫기 (ESC)", _close_modal))

	if profile == null:
		modal_box.add_child(_mk_label("프로필이 초기화되지 않았습니다.", 14, Color("ff7878")))
		return

	var st: Dictionary = profile.stats
	var summary_txt := "총 플레이: %d회  |  총 승리: %d회  |  격파 함선: %d척 (단일 최고 %d)\n탐사 비콘: %d회 (단일 최고 %d)  |  누적 스크랩: %d (단일 최고 %d)\n고용 승무원: %d명  |  달성 도전과제: %d / %d개" % [
		int(st.get("total_games", 0)), int(st.get("total_victories", 0)),
		int(st.get("total_ships_defeated", 0)), int(st.get("most_ships_defeated", 0)),
		int(st.get("total_beacons", 0)), int(st.get("most_beacons", 0)),
		int(st.get("total_scrap", 0)), int(st.get("most_scrap", 0)),
		int(st.get("total_crew_hired", 0)), profile.achievements.size(), maxi(51, db.achievements.size()),
	]
	modal_box.add_child(_mk_label(summary_txt, 13, Color("d8ecff"), true))

	# Sandbox Unlock-All Toggle
	var toggle_row := HBoxContainer.new()
	toggle_row.add_theme_constant_override("separation", 10)
	modal_box.add_child(toggle_row)
	var sb_btn := _mk_btn(
		"전체 함선 언락 (SANDBOX: %s)" % ("ON - 모든 29종 사용 가능" if profile.unlock_all_sandbox else "OFF - ae_prof.sav 언락 반영"),
		func():
			profile.unlock_all_sandbox = not profile.unlock_all_sandbox
			_show_hangar()
			_open_profile_modal()
	, profile.unlock_all_sandbox)
	toggle_row.add_child(sb_btn)
	toggle_row.add_child(_mk_label("※ 원본 ae_prof.sav는 읽기 전용으로 보호됩니다.", 12, Color("8da8c2")))

	# Top 5 High Scores
	modal_box.add_child(_mk_label("TOP 5 HIGH SCORES (명예의 전당)", 15, Color("7eff8b")))
	if profile.top_scores.is_empty():
		modal_box.add_child(_mk_label("기록된 점수가 없습니다.", 13, Color("93b9d8")))
	else:
		var diff_names := ["EASY", "NORMAL", "HARD"]
		for i in range(profile.top_scores.size()):
			var sc: Dictionary = profile.top_scores[i]
			var d_idx := clampi(int(sc.get("diff", 0)), 0, 2)
			var vic_tag := "★ VICTORY" if bool(sc.get("victory", false)) else ("Sector %d" % int(sc.get("sector", 1)))
			var line := "#%d  %s  —  %d pts  [%s · %s]" % [
				i + 1, str(sc.get("ship_name", sc.get("ship_id", "Ship"))),
				int(sc.get("score", 0)), vic_tag, diff_names[d_idx]
			]
			modal_box.add_child(_mk_label(line, 13, Color("ffd54f") if i == 0 else Color("e6f2ff")))

	# Crew Hall of Fame Records
	modal_box.add_child(_mk_label("CREW LEGENDS (전설의 승무원 기록)", 15, Color("5cd6ff")))
	if profile.crew_records.is_empty():
		modal_box.add_child(_mk_label("승무원 기록이 없습니다.", 13, Color("93b9d8")))
	else:
		for cr in profile.crew_records:
			var cline := "• %s: %s (%s) — %d" % [
				str(cr.get("label", "Record")),
				str(cr.get("name", "Crew")),
				str(cr.get("species", "human")).capitalize(),
				int(cr.get("value", 0)),
			]
			modal_box.add_child(_mk_label(cline, 13, Color("cde6f8")))

	# Authentic 51 FTL Achievements Catalog (data/achievements.xml + data/text_achievements.xml)
	var total_ach := db.achievements.size()
	modal_box.add_child(_mk_label("ACHIEVEMENTS CATALOG (정품 도전과제 도감: %d / %d개 달성)" % [profile.achievements.size(), maxi(51, total_ach)], 15, Color("ffd54f")))
	var ach_filter_row := HBoxContainer.new()
	ach_filter_row.add_theme_constant_override("separation", 6)
	modal_box.add_child(ach_filter_row)
	for f_pair in [["all", "전체 (%d)" % total_ach], ["unlocked", "달성 (%d)" % profile.achievements.size()], ["ships", "함선 전용"]]:
		var fid: String = str(f_pair[0])
		var flbl: String = str(f_pair[1])
		ach_filter_row.add_child(_mk_btn(flbl, func():
			profile_ach_filter = fid
			_open_profile_modal()
		, profile_ach_filter == fid))

	var ach_keys := db.achievements.keys()
	ach_keys.sort()
	var diff_badges := ["★EASY", "★NORMAL", "★HARD"]
	var shown_ach := 0
	for ak in ach_keys:
		var aid_k := str(ak)
		var ad: Dictionary = db.achievements[aid_k]
		var is_unl := profile.achievements.has(aid_k)
		var ship_tag := str(ad.get("ship", ""))
		if profile_ach_filter == "unlocked" and not is_unl:
			continue
		if profile_ach_filter == "ships" and ship_tag.is_empty():
			continue
		var d_val := clampi(int(profile.achievements.get(aid_k, 0)), 0, 2)
		var status_tag := ("[%s]" % diff_badges[d_val]) if is_unl else "[미달성]"
		var ship_prefix := ("[%s] " % ship_tag.replace("PLAYER_SHIP_", "")) if not ship_tag.is_empty() else "[일반] "
		var aline := "%s %s%s — %s" % [status_tag, ship_prefix, str(ad.get("name", aid_k)), str(ad.get("desc", ""))]
		modal_box.add_child(_mk_label(aline, 12, Color("7eff8b") if is_unl else Color("9db4c8"), true))
		shown_ach += 1
	if shown_ach == 0:
		modal_box.add_child(_mk_label("해당 필터 조건의 도전과제가 없습니다.", 13, Color("93b9d8")))


func _show_end_modal(won: bool) -> void:
	_evaluate_run_achievements(won)
	var final_score := FTLShip.compute_final_score(scrap_collected, sector_map.total_jumps, ships_defeated, difficulty)
	if profile != null and player_ship != null and not test_mode:
		profile.record_godot_run(
			player_ship.blueprint_id, player_ship.ship_name, final_score,
			sector_map.current_sector_index + 1, won, difficulty,
			ships_defeated, sector_map.total_jumps, scrap_collected
		)
	_open_modal("end", 560, 370)
	modal_box.add_child(_mk_label("VICTORY — FEDERATION SAVED!" if won else "SHIP DESTROYED — GAME OVER", 24, Color("7eff8b") if won else Color("ff5c5c")))
	modal_box.add_child(_mk_label(
		"The Rebel Flagship has been shattered! The Federation fleet rallies and pushes the Rebellion back." if won
		else "Your vessel was lost in deep space. The Rebel Fleet continues its advance.",
		15, Color("e6f0f7"), true
	))
	var prof_note := "테스트 모드 — 프로필 기록 제외" if test_mode else "프로필 오버레이에 기록됨"
	modal_box.add_child(_mk_label(
		"Ship: %s\nFinal Score: %d pts (%s)\nSector Reached: %d / 8\nBeacons Explored: %d\nShips Defeated: %d\nTotal Scrap Collected: %d" % [
			player_ship.ship_name, final_score, prof_note, sector_map.current_sector_index + 1, sector_map.total_jumps, ships_defeated, scrap_collected
		],
		14, Color("ffd54f")
	))
	modal_box.add_child(_mk_btn("Return to Hangar (격납고로 돌아가기)", _show_hangar, true))


# ==================== TEST MODE: GOD MODE · COMBAT SANDBOX · ITEM EDITOR ====================
func _toggle_god_mode() -> void:
	if player_ship == null:
		return
	player_ship.god_mode = not player_ship.god_mode
	if player_ship.god_mode:
		test_mode = true
		player_ship.god_full_restore()
		_banner("불사신 모드 ON — 선체·시스템·아군 승무원 무적! (G 키로 토글)")
	else:
		_banner("불사신 모드 OFF — 일반 피해 규칙 적용 (G 키로 토글)")
	_update_hud_labels()


func _spawn_test_enemy(enemy_bp_id: String, sector_scale: int = -1, close_after: bool = true) -> void:
	if player_ship == null or not db.ships.has(enemy_bp_id):
		return
	test_mode = true
	if enemy_ship != null:
		player_ship.retrieve_all_boarders(enemy_ship)
		player_ship.clear_hacking(enemy_ship)
	targeting_weapon_idx = -1
	special_target_mode = ""
	selected_boarder_id = -1
	var scale_idx := clampi(sector_scale if sector_scale >= 0 else test_enemy_sector_scale, 0, 7)
	enemy_ship = FTLShip.new()
	enemy_ship.difficulty = difficulty
	enemy_ship.init_from_blueprint(db, enemy_bp_id, false, scale_idx)
	enemy_ship.ion_storm_active = (battle_view.hazard_kind == "ion_storm")
	enemy_ship._clamp_reactor_power()
	if enemy_bp_id.begins_with("BOSS_"):
		enemy_ship.is_boss = true
		enemy_ship.boss_phase = 3 if enemy_bp_id == "BOSS_3" else (2 if enemy_bp_id == "BOSS_2" else 1)
		audio.play_track("laststand", true)
	else:
		audio.set_combat(true)
	player_ship.difficulty = difficulty
	player_ship.apply_preigniter()
	in_combat = true
	player_ship.ftl_charge = 1.0
	hazard_timer = 11.0
	battle_view.clear_combat_fx()
	battle_view.set_ships(player_ship, enemy_ship)
	_rebuild_hud_controls()
	_update_hud_labels()
	if close_after:
		_close_modal()
	_banner("전투 테스트 시작: %s (Hull %d · Shield %d · Sec %d)" % [enemy_ship.ship_name, enemy_ship.hull, enemy_ship.shield_max_layers, scale_idx + 1])


func _apply_test_hazard(hkind: String) -> void:
	if player_ship == null:
		return
	var is_neb := (hkind == "ion_storm")
	battle_view.set_backdrop(sector_map.current_beacon_id + 13, is_neb, hkind)
	player_ship.ion_storm_active = (hkind == "ion_storm")
	player_ship._clamp_reactor_power()
	if enemy_ship != null:
		enemy_ship.ion_storm_active = (hkind == "ion_storm")
		enemy_ship._clamp_reactor_power()
	hazard_timer = 6.0 if not hkind.is_empty() else 12.0
	_update_hud_labels()
	_banner("환경 위험 설정: %s" % ("없음 (CLEAR)" if hkind.is_empty() else hkind.to_upper()))


func _apply_test_preset(preset_id: String) -> void:
	if player_ship == null:
		return
	test_mode = true
	player_ship.god_mode = true
	player_ship.scrap = 9999
	player_ship.fuel = 99
	player_ship.missiles = 99
	player_ship.drone_parts = 99
	player_ship.reactor_max = 25
	player_ship.set_system_level_direct("shields", 8)
	player_ship.set_system_level_direct("engines", 5)
	player_ship.set_system_level_direct("weapons", 8)
	player_ship.set_system_level_direct("oxygen", 2)
	player_ship.set_system_level_direct("doors", 3)
	player_ship.set_system_level_direct("sensors", 3)
	player_ship.set_system_level_direct("pilot", 3)
	player_ship.weapons.clear()
	player_ship.cargo_weapons.clear()
	player_ship.drones.clear()
	player_ship.cargo_drones.clear()
	player_ship.augments.clear()

	if preset_id == "firepower":
		player_ship.set_system_level_direct("cloaking", 3)
		player_ship.set_system_level_direct("hacking", 3)
		for wid in ["LASER_BURST_2", "BEAM_2", "SHOTGUN", "LASER_BURST_1"]:
			if db.weapons.has(wid):
				player_ship.equip_weapon_direct(wid, false)
		for aid in ["WEAPON_PREIGNITE", "AUTO_COOLDOWN", "ENERGY_SHIELD"]:
			if db.augments.has(aid):
				player_ship.add_augment_direct(aid, false)
		_banner("프리셋 적용: 화력 극대화 (8전력 풀가동: 버스트II·할버드·플랙I·듀얼레이저)")
	elif preset_id == "tactical":
		player_ship.set_system_level_direct("drones", 8)
		player_ship.drone_slots = 3
		player_ship.set_system_level_direct("hacking", 3)
		player_ship.set_system_level_direct("cloaking", 3)
		player_ship.set_system_level_direct("mind", 3)
		player_ship.set_system_level_direct("battery", 2)
		for wid in ["ION_4", "BEAM_2", "BOMB_BREACH_2", "LASER_BURST_3"]:
			if db.weapons.has(wid):
				player_ship.equip_weapon_direct(wid, false)
		for did in ["COMBAT_2", "DEFENSE_1", "ANTI_DRONE"]:
			if db.drones.has(did):
				player_ship.equip_drone_direct(did, false)
		for aid in ["DRONE_RECOVERY", "DEFENSE_SCRAMBLER", "ZOLTAN_BYPASS"]:
			if db.augments.has(aid):
				player_ship.add_augment_direct(aid, false)
		_banner("프리셋 적용: 특수전 풀세팅 (해킹·은폐·마인드·드론 3종)")
	elif preset_id == "boarding":
		player_ship.set_system_level_direct("teleporter", 3)
		player_ship.set_system_level_direct("clonebay", 3)
		player_ship.set_system_level_direct("mind", 3)
		player_ship.set_system_level_direct("hacking", 3)
		for wid in ["BOMB_HEAL", "BOMB_LOCK", "BOMB_STUN", "LASER_BURST_2"]:
			if db.weapons.has(wid):
				player_ship.equip_weapon_direct(wid, false)
		for aid in ["ZOLTAN_BYPASS", "BACKUP_DNA", "CREW_STIMS"]:
			if db.augments.has(aid):
				player_ship.add_augment_direct(aid, false)
		var start_r := int(player_ship.systems.teleporter.room) if player_ship.systems.has("teleporter") else int(player_ship.rooms[0].id)
		for sp in ["mantis", "mantis", "crystal", "crystal"]:
			if _get_friendly_crew().size() < 8:
				var cm := player_ship.add_crew(sp, start_r, true)
				player_ship.master_crew_skills(int(cm.id))
		_banner("프리셋 적용: 맨티스·크리스탈 보딩 특공대 + 지원 폭탄")

	# Auto-power core systems & weapons up to reactor limit
	for sname in ["shields", "weapons", "oxygen", "engines"]:
		if player_ship.systems.has(sname):
			var want := int(player_ship.systems[sname].level)
			while int(player_ship.systems[sname].power) < want and player_ship.add_system_power(sname):
				pass
	for wi in range(player_ship.weapons.size()):
		if not bool(player_ship.weapons[wi].powered):
			player_ship.toggle_weapon_power(wi)
	player_ship.god_full_restore()
	player_ship.instant_charge_weapons()
	_rebuild_hud_controls()
	_update_hud_labels()


func _open_test_modal() -> void:
	if player_ship == null:
		return
	test_mode = true
	_open_modal("test", 1020.0, 610.0)

	# Header
	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", 8)
	modal_box.add_child(head)
	var tl := _mk_label(
		"TEST MODE · 불사신 전투 테스트 & 아이템 편집기  [%s]" % ("불사신 ON" if player_ship.god_mode else "불사신 OFF"),
		18,
		Color("ffd54f") if player_ship.god_mode else Color("b794ff")
	)
	tl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(tl)
	head.add_child(_mk_btn("닫기 (ESC)", _close_modal))

	# Persistent Quick Action Bar
	var qbar := HBoxContainer.new()
	qbar.add_theme_constant_override("separation", 6)
	modal_box.add_child(qbar)
	var b_god := _mk_btn("불사신 모드: %s (G)" % ("ON" if player_ship.god_mode else "OFF"), func():
		_toggle_god_mode()
		_open_test_modal()
	, player_ship.god_mode)
	qbar.add_child(b_god)
	qbar.add_child(_mk_btn("전체 수리·실드·쿨타임 초기화", func():
		player_ship.god_full_restore()
		_rebuild_hud_controls()
		_update_hud_labels()
		_banner("함선 선체·시스템·산소·실드·승무원·쿨타임 완전 회복!")
		_open_test_modal()
	))
	qbar.add_child(_mk_btn("무기 즉시 충전", func():
		player_ship.instant_charge_weapons()
		_update_hud_labels()
		_banner("전력 공급된 모든 무기 & 함포 & FTL 즉시 충전 완료!")
	))
	qbar.add_child(_mk_btn("자원 만땅 (9999/99/25R)", func():
		player_ship.scrap = 9999
		player_ship.fuel = 99
		player_ship.missiles = 99
		player_ship.drone_parts = 99
		player_ship.reactor_max = 25
		_update_hud_labels()
		_banner("스크랩 9999 · 연료/미사일/드론 99 · 원자로 25 적용!")
		_open_test_modal()
	))

	# Tabs
	var tab_bar := HBoxContainer.new()
	tab_bar.add_theme_constant_override("separation", 8)
	modal_box.add_child(tab_bar)
	var tabs := [
		["combat", "1. 전투 테스트 (COMBAT)"],
		["weapons", "2. 무기 · 드론 편집 (WEAPONS/DRONES)"],
		["augments", "3. 증강 · 자원 · 프리셋 (AUG/RES)"],
		["systems", "4. 시스템 · 승무원 (SYS/CREW)"],
	]
	for t_pair in tabs:
		var tid: String = str(t_pair[0])
		var tlabel: String = str(t_pair[1])
		var tbtn := _mk_btn(tlabel, func():
			test_tab = tid
			test_search = ""
			_open_test_modal()
		, test_tab == tid)
		tbtn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tab_bar.add_child(tbtn)

	if test_tab == "combat":
		_build_test_combat_tab()
	elif test_tab == "weapons":
		_build_test_weapons_tab()
	elif test_tab == "augments":
		_build_test_augments_tab()
	else:
		_build_test_systems_tab()


func _build_test_combat_tab() -> void:
	# Current Combat State & Controls
	var cur_txt := ("현재 교전 중: %s (Hull %d/%d · Shield %d/%d · Crew %d)" % [
		enemy_ship.ship_name, enemy_ship.hull, enemy_ship.max_hull,
		enemy_ship.shield_layers, enemy_ship.shield_max_layers, enemy_ship.crew.size()
	]) if (in_combat and enemy_ship != null) else "현재 비전투 상태 — 아래에서 적 함선이나 보스를 선택해 즉시 교전하세요."
	modal_box.add_child(_mk_label(cur_txt, 14, Color("7eff8b") if in_combat else Color("93b9d8")))

	var act_row := HBoxContainer.new()
	act_row.add_theme_constant_override("separation", 6)
	modal_box.add_child(act_row)
	act_row.add_child(_mk_btn("적 실드 0", func():
		if enemy_ship != null:
			enemy_ship.shield_layers = 0
			enemy_ship.zoltan_shield = 0
			_banner("적 방어막 및 졸탄 실드 제거!")
			_open_test_modal()
	))
	act_row.add_child(_mk_btn("적 선체 -5", func():
		if enemy_ship != null:
			enemy_ship.hull = maxi(0, enemy_ship.hull - 5)
			_banner("적 선체 -5 (잔여 %d)" % enemy_ship.hull)
			_open_test_modal()
	))
	act_row.add_child(_mk_btn("적 즉시 격파", func():
		if enemy_ship != null:
			enemy_ship.hull = 0
			_close_modal()
	))
	act_row.add_child(_mk_btn("전투 즉시 종료", func():
		if enemy_ship != null:
			player_ship.retrieve_all_boarders(enemy_ship)
			player_ship.clear_hacking(enemy_ship)
		in_combat = false
		enemy_ship = null
		targeting_weapon_idx = -1
		special_target_mode = ""
		battle_view.clear_combat_fx()
		battle_view.set_ships(player_ship, null)
		audio.set_combat(false)
		_rebuild_hud_controls()
		_open_test_modal()
	))
	act_row.add_child(_mk_btn("적 보더 2명 침투", func():
		if not player_ship.rooms.is_empty():
			for _i in range(2):
				var br := int(player_ship.rooms[randi() % player_ship.rooms.size()].id)
				player_ship.add_crew("mantis", br, false, "Test Raider")
			_banner("테스트 적 보더(Mantis) 2명 아군 함선 침투!")
			_close_modal()
	))
	act_row.add_child(_mk_btn("화재·파열 발생", func():
		if not player_ship.rooms.is_empty():
			var rr: Dictionary = player_ship.rooms[randi() % player_ship.rooms.size()]
			rr.fires = mini(int(rr.w) * int(rr.h), int(rr.fires) + 2)
			rr.fire_hp = 100.0
			var rr2: Dictionary = player_ship.rooms[(randi() % player_ship.rooms.size())]
			rr2.breach = 1
			rr2.breach_hp = 100.0
			_banner("테스트 화재 및 선체 파열 발생!")
			_close_modal()
	))
	act_row.add_child(_mk_btn("적 무기 즉시 충전", func():
		if enemy_ship != null:
			enemy_ship.instant_charge_weapons()
			_banner("적 무기 즉시 발사 준비 완료!")
			_close_modal()
	))

	# Boss Quick Spawn
	modal_box.add_child(_mk_label("반란군 기함 보스전 즉시 소환 (REBEL FLAGSHIP)", 14, Color("ff7878")))
	var boss_row := HBoxContainer.new()
	boss_row.add_theme_constant_override("separation", 8)
	modal_box.add_child(boss_row)
	for bp_info in [["BOSS_1", "기함 Phase 1 (은폐·해킹)"], ["BOSS_2", "기함 Phase 2 (드론 서지)"], ["BOSS_3", "기함 Phase 3 (졸탄12·파워 서지)"]]:
		var bpid: String = str(bp_info[0])
		var bplbl: String = str(bp_info[1])
		var bb := _mk_btn(bplbl, func(): _spawn_test_enemy(bpid, 7, true))
		bb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		boss_row.add_child(bb)

	# Hazard Switcher
	modal_box.add_child(_mk_label("전장 환경 위험 (HAZARD — 현재: %s)" % ("CLEAR" if battle_view.hazard_kind.is_empty() else battle_view.hazard_kind.to_upper()), 14, Color("ffd54f")))
	var haz_row := HBoxContainer.new()
	haz_row.add_theme_constant_override("separation", 6)
	modal_box.add_child(haz_row)
	for h_pair in [["", "없음"], ["asteroid", "소행성대"], ["sun", "태양 플레어"], ["pulsar", "펄사"], ["ion_storm", "이온 폭풍"], ["pds", "대함포대 (ASB)"]]:
		var hk: String = str(h_pair[0])
		var hl: String = str(h_pair[1])
		var hb := _mk_btn(hl, func():
			_apply_test_hazard(hk)
			_open_test_modal()
		, battle_view.hazard_kind == hk)
		hb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		haz_row.add_child(hb)

	# Sector Scale Selector
	var sec_row := HBoxContainer.new()
	sec_row.add_theme_constant_override("separation", 6)
	modal_box.add_child(sec_row)
	sec_row.add_child(_mk_label("적 섹터 난이도 스케일: ", 13, Color("93b9d8")))
	for si in range(8):
		var s_idx := si
		sec_row.add_child(_mk_btn("S%d" % (si + 1), func():
			test_enemy_sector_scale = s_idx
			_open_test_modal()
		, test_enemy_sector_scale == si))

	# Enemy Blueprint Search & Grid
	var s_row := HBoxContainer.new()
	s_row.add_theme_constant_override("separation", 8)
	modal_box.add_child(s_row)
	s_row.add_child(_mk_label("적 함선 검색·소환:", 14, Color("5cd6ff")))
	var search_le := LineEdit.new()
	search_le.placeholder_text = "REBEL, MANTIS, AUTO, ROCK, ZOLTAN, SLUG, LANIUS..."
	search_le.text = test_search
	search_le.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	s_row.add_child(search_le)

	var enemy_grid := GridContainer.new()
	enemy_grid.columns = 3
	enemy_grid.add_theme_constant_override("h_separation", 6)
	enemy_grid.add_theme_constant_override("v_separation", 6)
	modal_box.add_child(enemy_grid)

	var populate_enemies := func(q: String) -> void:
		for ch in enemy_grid.get_children():
			ch.queue_free()
		var ql := q.strip_edges().to_lower()
		var ids: Array[String] = []
		for k in db.ships.keys():
			var sid := str(k)
			if sid.begins_with("PLAYER_SHIP_"):
				continue
			var bp: Dictionary = db.ships[sid]
			var nm := str(bp.get("name", sid))
			if ql.is_empty() or sid.to_lower().contains(ql) or nm.to_lower().contains(ql):
				ids.append(sid)
		ids.sort()
		var shown := 0
		for sid in ids:
			if shown >= 48:
				break
			var bp: Dictionary = db.ships[sid]
			var s_id := sid
			var lbl := "%s [%s · H%d]" % [str(bp.get("name", sid)).left(18), sid.left(18), int(bp.get("health", 10))]
			var eb := _mk_btn(lbl, func(): _spawn_test_enemy(s_id, test_enemy_sector_scale, true))
			eb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			enemy_grid.add_child(eb)
			shown += 1

	search_le.text_changed.connect(func(new_t: String):
		test_search = new_t
		populate_enemies.call(new_t)
	)
	populate_enemies.call(test_search)


func _build_test_weapons_tab() -> void:
	# Current Equipped Weapons
	modal_box.add_child(_mk_label("장착 무기 (%d/%d) — 클릭해 전력·충전·삭제" % [player_ship.weapons.size(), player_ship.weapon_slots], 14, Color("ffd54f")))
	if player_ship.weapons.is_empty():
		modal_box.add_child(_mk_label("장착된 무기가 없습니다. 아래 목록에서 클릭해 즉시 장착하세요.", 12, Color("93b9d8")))
	else:
		for i in range(player_ship.weapons.size()):
			var w: Dictionary = player_ship.weapons[i]
			var w_idx := i
			var row := HBoxContainer.new()
			row.add_theme_constant_override("separation", 6)
			modal_box.add_child(row)
			var winfo := "[%d] %s (%s · PWR %d · DMG %d · SHOTS %d · CD %.1fs) [%s]" % [
				i + 1, str(w.bp.get("title", w.id)), str(w.bp.get("type", "LASER")),
				int(w.bp.get("power", 1)), int(w.bp.get("damage", 1)), int(w.bp.get("shots", 1)),
				float(w.bp.get("cooldown", 10.0)), "ON" if bool(w.powered) else "OFF"
			]
			var wl := _mk_label(winfo, 13, Color("7eff8b") if bool(w.powered) else Color("c8d8e8"))
			wl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			row.add_child(wl)
			row.add_child(_mk_btn("전력 토글", func():
				player_ship.toggle_weapon_power(w_idx)
				_rebuild_hud_controls()
				_open_test_modal()
			))
			row.add_child(_mk_btn("즉시충전", func():
				if w_idx < player_ship.weapons.size():
					var wt: Dictionary = player_ship.weapons[w_idx]
					wt.powered = true
					wt.charge = player_ship.get_weapon_effective_cooldown(wt)
					var mch := maxi(1, int(wt.bp.get("chargeLevels", 1)))
					if mch > 1:
						wt.charge_level = mch
					_update_hud_labels()
					_banner("%s 즉시 충전!" % str(wt.bp.get("title", wt.id)))
			))
			row.add_child(_mk_btn("삭제", func():
				player_ship.remove_weapon_at(w_idx, false)
				_rebuild_hud_controls()
				_open_test_modal()
			))

	if not player_ship.cargo_weapons.is_empty():
		var cw_row := HBoxContainer.new()
		cw_row.add_theme_constant_override("separation", 6)
		modal_box.add_child(cw_row)
		cw_row.add_child(_mk_label("화물칸 무기: ", 12, Color("93b9d8")))
		for ci in range(player_ship.cargo_weapons.size()):
			var c_idx := ci
			var cwid: String = player_ship.cargo_weapons[ci]
			cw_row.add_child(_mk_btn("장착:%s" % str(db.weapons.get(cwid, {}).get("short", cwid)), func():
				var id_swap := player_ship.cargo_weapons[c_idx]
				player_ship.cargo_weapons.remove_at(c_idx)
				player_ship.equip_weapon_direct(id_swap, true)
				_rebuild_hud_controls()
				_open_test_modal()
			))
			cw_row.add_child(_mk_btn("✕", func():
				player_ship.remove_weapon_at(c_idx, true)
				_open_test_modal()
			))

	# Weapon Catalog Filter + Search
	var wf_row := HBoxContainer.new()
	wf_row.add_theme_constant_override("separation", 6)
	modal_box.add_child(wf_row)
	wf_row.add_child(_mk_label("무기 추가 (%d종):" % db.weapons.size(), 14, Color("7eff8b")))
	for wt_name in ["ALL", "LASER", "BEAM", "MISSILES", "BOMB", "BURST", "ION"]:
		var wt_id: String = wt_name
		wf_row.add_child(_mk_btn(wt_id, func():
			test_weapon_type_filter = wt_id
			_open_test_modal()
		, test_weapon_type_filter == wt_id))
	wf_row.add_child(_mk_btn("만실 시: %s" % ("마지막 교체" if test_replace_when_full else "화물칸 추가"), func():
		test_replace_when_full = not test_replace_when_full
		_open_test_modal()
	))

	var ws_le := LineEdit.new()
	ws_le.placeholder_text = "무기 이름 또는 ID 검색 (예: burst, glaive, vulcan, flak, ion, bomb, crystal)..."
	ws_le.text = test_search
	modal_box.add_child(ws_le)

	var w_grid := GridContainer.new()
	w_grid.columns = 3
	w_grid.add_theme_constant_override("h_separation", 6)
	w_grid.add_theme_constant_override("v_separation", 5)
	modal_box.add_child(w_grid)

	var populate_weapons := func(q: String) -> void:
		for ch in w_grid.get_children():
			ch.queue_free()
		var ql := q.strip_edges().to_lower()
		var ids: Array[String] = []
		for k in db.weapons.keys():
			var wid := str(k)
			var bp: Dictionary = db.weapons[wid]
			var wtype := str(bp.get("type", "LASER"))
			var is_ion := int(bp.get("ion", 0)) > 0
			if test_weapon_type_filter == "ION":
				if not is_ion:
					continue
			elif test_weapon_type_filter != "ALL" and wtype != test_weapon_type_filter:
				continue
			var title := str(bp.get("title", wid))
			if ql.is_empty() or wid.to_lower().contains(ql) or title.to_lower().contains(ql):
				ids.append(wid)
		ids.sort()
		var shown := 0
		for wid in ids:
			if shown >= 45:
				break
			var bp: Dictionary = db.weapons[wid]
			var w_id := wid
			var spec := "%s [%s P%d D%d x%d]" % [
				str(bp.get("short", bp.get("title", wid))).left(16),
				str(bp.get("type", "L")).left(4),
				int(bp.get("power", 1)),
				int(bp.get("damage", 1)) if int(bp.get("ion", 0)) == 0 else int(bp.get("ion", 0)),
				int(bp.get("shots", 1))
			]
			var wb := _mk_btn(spec, func():
				if player_ship.equip_weapon_direct(w_id, test_replace_when_full):
					_rebuild_hud_controls()
					_banner("무기 장착: %s" % str(db.weapons[w_id].get("title", w_id)))
					_open_test_modal()
				else:
					_banner("무기 슬롯 및 화물칸이 가득 찼습니다.")
			)
			wb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			w_grid.add_child(wb)
			shown += 1

	ws_le.text_changed.connect(func(new_t: String):
		test_search = new_t
		populate_weapons.call(new_t)
	)
	populate_weapons.call(test_search)

	# Drones Section
	var dh_row := HBoxContainer.new()
	dh_row.add_theme_constant_override("separation", 8)
	modal_box.add_child(dh_row)
	dh_row.add_child(_mk_label("드론 편집 (%d/%d · 전체 %d종)" % [player_ship.drones.size(), player_ship.drone_slots, db.drones.size()], 14, Color("5ce1ff")))
	if player_ship.drone_slots < 3:
		dh_row.add_child(_mk_btn("드론 슬롯 3칸 확장", func():
			if not player_ship.systems.has("drones"):
				player_ship.install_system("drones")
			player_ship.drone_slots = 3
			_rebuild_hud_controls()
			_open_test_modal()
		))

	if not player_ship.drones.is_empty():
		var eq_d_row := HBoxContainer.new()
		eq_d_row.add_theme_constant_override("separation", 6)
		modal_box.add_child(eq_d_row)
		for di in range(player_ship.drones.size()):
			var d_idx := di
			var d_item: Dictionary = player_ship.drones[di]
			eq_d_row.add_child(_mk_btn("✕ %s (P%d)" % [str(d_item.bp.get("short", d_item.id)), int(d_item.bp.get("power", 2))], func():
				player_ship.remove_drone_at(d_idx, false)
				_rebuild_hud_controls()
				_open_test_modal()
			))

	var d_grid := GridContainer.new()
	d_grid.columns = 3
	d_grid.add_theme_constant_override("h_separation", 6)
	d_grid.add_theme_constant_override("v_separation", 5)
	modal_box.add_child(d_grid)
	var dids: Array[String] = []
	for dk in db.drones.keys():
		dids.append(str(dk))
	dids.sort()
	for did in dids:
		var dbp: Dictionary = db.drones[did]
		var d_id := did
		var db_btn := _mk_btn("+ %s [%s P%d]" % [str(dbp.get("short", dbp.get("title", did))).left(16), str(dbp.get("type", "COMBAT")).left(6), int(dbp.get("power", 2))], func():
			if player_ship.equip_drone_direct(d_id, test_replace_when_full):
				_rebuild_hud_controls()
				_banner("드론 장착: %s" % str(db.drones[d_id].get("title", d_id)))
				_open_test_modal()
		)
		db_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		d_grid.add_child(db_btn)


func _build_test_augments_tab() -> void:
	# One-click Combat Loadout Presets
	modal_box.add_child(_mk_label("원클릭 전투 테스트 프리셋 로드아웃", 14, Color("ffd54f")))
	var pre_row := HBoxContainer.new()
	pre_row.add_theme_constant_override("separation", 8)
	modal_box.add_child(pre_row)
	var p1 := _mk_btn("화력 극대화 (8전력: 버스트II·할버드·플랙I·듀얼)", func():
		_apply_test_preset("firepower")
		_open_test_modal()
	, true)
	p1.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pre_row.add_child(p1)
	var p2 := _mk_btn("특수전 풀세팅 (해킹·은폐·마인드·드론3종)", func():
		_apply_test_preset("tactical")
		_open_test_modal()
	)
	p2.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pre_row.add_child(p2)
	var p3 := _mk_btn("보딩 특공대 (맨티스/크리스탈 + 지원폭탄)", func():
		_apply_test_preset("boarding")
		_open_test_modal()
	)
	p3.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pre_row.add_child(p3)

	# Direct Resource & Hull Editor
	modal_box.add_child(_mk_label("선체 · 자원 직접 편집", 14, Color("7eff8b")))
	var res_grid := GridContainer.new()
	res_grid.columns = 4
	res_grid.add_theme_constant_override("h_separation", 8)
	res_grid.add_theme_constant_override("v_separation", 6)
	modal_box.add_child(res_grid)
	var res_specs := [
		["Hull: %d/%d" % [player_ship.hull, player_ship.max_hull], func(): player_ship.hull = maxi(1, player_ship.hull - 5), func(): player_ship.hull = mini(player_ship.max_hull, player_ship.hull + 5), func(): player_ship.hull = player_ship.max_hull],
		["Scrap: %d" % player_ship.scrap, func(): player_ship.scrap = maxi(0, player_ship.scrap - 100), func(): player_ship.scrap += 500, func(): player_ship.scrap = 9999],
		["Fuel: %d" % player_ship.fuel, func(): player_ship.fuel = maxi(0, player_ship.fuel - 5), func(): player_ship.fuel += 10, func(): player_ship.fuel = 99],
		["Missiles: %d" % player_ship.missiles, func(): player_ship.missiles = maxi(0, player_ship.missiles - 5), func(): player_ship.missiles += 10, func(): player_ship.missiles = 99],
		["Drones: %d" % player_ship.drone_parts, func(): player_ship.drone_parts = maxi(0, player_ship.drone_parts - 5), func(): player_ship.drone_parts += 10, func(): player_ship.drone_parts = 99],
		["Reactor: %d/25" % player_ship.reactor_max, func(): player_ship.reactor_max = maxi(5, player_ship.reactor_max - 1); player_ship._clamp_reactor_power(), func(): player_ship.reactor_max = mini(25, player_ship.reactor_max + 2), func(): player_ship.reactor_max = 25],
		["Zoltan Shield: %d" % player_ship.zoltan_shield, func(): player_ship.zoltan_shield = 0; player_ship.zoltan_shield_max = 0, func(): player_ship.zoltan_shield_max = maxi(5, player_ship.zoltan_shield_max); player_ship.zoltan_shield = player_ship.zoltan_shield_max, func(): player_ship.zoltan_shield_max = 12; player_ship.zoltan_shield = 12],
	]
	for rs in res_specs:
		var lbl_s: String = str(rs[0])
		var fn_dec: Callable = rs[1]
		var fn_inc: Callable = rs[2]
		var fn_max: Callable = rs[3]
		res_grid.add_child(_mk_label(lbl_s, 13, Color("e6f0f7")))
		res_grid.add_child(_mk_btn("-", func(): fn_dec.call(); _update_hud_labels(); _open_test_modal()))
		res_grid.add_child(_mk_btn("+", func(): fn_inc.call(); _update_hud_labels(); _open_test_modal()))
		res_grid.add_child(_mk_btn("MAX", func(): fn_max.call(); _update_hud_labels(); _open_test_modal()))

	# Equipped Augments
	modal_box.add_child(_mk_label("장착 중인 증강장치 (%d/3) — 클릭해 제거" % player_ship.augments.size(), 14, Color("c8f0a0")))
	var eq_a_row := HBoxContainer.new()
	eq_a_row.add_theme_constant_override("separation", 6)
	modal_box.add_child(eq_a_row)
	if player_ship.augments.is_empty():
		eq_a_row.add_child(_mk_label("장착된 증강장치 없음", 12, Color("93b9d8")))
	else:
		for ai in range(player_ship.augments.size()):
			var a_idx := ai
			var aid: String = player_ship.augments[ai]
			eq_a_row.add_child(_mk_btn("✕ %s" % str(db.augments.get(aid, {}).get("title", aid)), func():
				player_ship.remove_augment_at(a_idx)
				_update_hud_labels()
				_open_test_modal()
			))

	# Augment Catalog Search
	var as_le := LineEdit.new()
	as_le.placeholder_text = "증강장치 검색 (예: preignite, reloader, shield, bypass, scrambler, recovery, nano, casing)..."
	as_le.text = test_search
	modal_box.add_child(as_le)

	var a_grid := GridContainer.new()
	a_grid.columns = 3
	a_grid.add_theme_constant_override("h_separation", 6)
	a_grid.add_theme_constant_override("v_separation", 5)
	modal_box.add_child(a_grid)

	var populate_augs := func(q: String) -> void:
		for ch in a_grid.get_children():
			ch.queue_free()
		var ql := q.strip_edges().to_lower()
		var aids: Array[String] = []
		for ak in db.augments.keys():
			var aid := str(ak)
			var abp: Dictionary = db.augments[aid]
			var title := str(abp.get("title", aid))
			if ql.is_empty() or aid.to_lower().contains(ql) or title.to_lower().contains(ql):
				aids.append(aid)
		aids.sort()
		for aid in aids:
			var abp: Dictionary = db.augments[aid]
			var a_id := aid
			var abtn := _mk_btn("+ %s" % str(abp.get("title", aid)).left(24), func():
				if player_ship.add_augment_direct(a_id, false):
					_update_hud_labels()
					_banner("증강장치 장착: %s" % str(db.augments[a_id].get("title", a_id)))
					_open_test_modal()
				else:
					_banner("증강장치 슬롯(3/3)이 가득 찼습니다. 위에서 기존 장치를 클릭해 제거하세요.")
			)
			abtn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			a_grid.add_child(abtn)

	as_le.text_changed.connect(func(new_t: String):
		test_search = new_t
		populate_augs.call(new_t)
	)
	populate_augs.call(test_search)


func _build_test_systems_tab() -> void:
	modal_box.add_child(_mk_label("시스템 무료 설치 · 레벨 편집 (전 시스템 16종)", 14, Color("ffd54f")))
	var s_grid := GridContainer.new()
	s_grid.columns = 2
	s_grid.add_theme_constant_override("h_separation", 10)
	s_grid.add_theme_constant_override("v_separation", 6)
	modal_box.add_child(s_grid)

	for sname in FTLShip.SYSTEM_ORDER:
		var s_id: String = str(sname)
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 5)
		row.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		s_grid.add_child(row)
		if player_ship.systems.has(s_id):
			var sd: Dictionary = player_ship.systems[s_id]
			var lbl := _mk_label("%s  Lv.%d/%d" % [s_id.to_upper(), int(sd.level), int(sd.max_level)], 13, Color("7eff8b"))
			lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			row.add_child(lbl)
			row.add_child(_mk_btn("-1", func():
				player_ship.set_system_level_direct(s_id, maxi(1, int(player_ship.systems[s_id].level) - 1))
				_rebuild_hud_controls()
				_open_test_modal()
			))
			row.add_child(_mk_btn("+1", func():
				player_ship.set_system_level_direct(s_id, int(player_ship.systems[s_id].level) + 1)
				_rebuild_hud_controls()
				_open_test_modal()
			))
			row.add_child(_mk_btn("MAX", func():
				player_ship.set_system_level_direct(s_id, int(player_ship.systems[s_id].max_level))
				_rebuild_hud_controls()
				_open_test_modal()
			))
		else:
			var lbl := _mk_label("%s  (미설치)" % s_id.to_upper(), 13, Color("7e94a8"))
			lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			row.add_child(lbl)
			row.add_child(_mk_btn("무료 설치", func():
				if player_ship.install_system(s_id):
					_rebuild_hud_controls()
					_banner("시스템 설치 완료: %s" % s_id.to_upper())
					_open_test_modal()
				else:
					_banner("빈 선실이 없어 %s 시스템을 설치할 수 없습니다." % s_id.to_upper())
			))

	# Crew Editor
	var roster := _get_friendly_crew()
	modal_box.add_child(_mk_label("승무원 추가 (8종족 · 현재 %d/8)" % roster.size(), 14, Color("5cd6ff")))
	var sp_row := HBoxContainer.new()
	sp_row.add_theme_constant_override("separation", 6)
	modal_box.add_child(sp_row)
	for sp_id in ["human", "engi", "mantis", "rock", "energy", "slug", "crystal", "lanius"]:
		var sp_s: String = sp_id
		var sp_title := "Zoltan" if sp_s == "energy" else sp_s.capitalize()
		var sp_btn := _mk_btn("+ %s" % sp_title, func():
			if _get_friendly_crew().size() < 8 and not player_ship.rooms.is_empty():
				player_ship.add_crew(sp_s, int(player_ship.rooms[0].id), true)
				_rebuild_hud_controls()
				_open_test_modal()
			else:
				_banner("최대 승무원(8명)에 도달했습니다.")
		)
		sp_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		sp_row.add_child(sp_btn)

	for m in roster:
		var cid := int(m.id)
		var crow := HBoxContainer.new()
		crow.add_theme_constant_override("separation", 6)
		modal_box.add_child(crow)
		var clbl := _mk_label("%s [%s] HP %d/%d · ★%d" % [
			str(m.name), str(m.species).capitalize(),
			int(round(float(m.hp))), int(round(float(m.max_hp))),
			player_ship.get_crew_mastery_stars(m)
		], 13, Color("e6eef5"))
		clbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		crow.add_child(clbl)
		crow.add_child(_mk_btn("전스킬 ★★", func():
			player_ship.master_crew_skills(cid)
			_rebuild_hud_controls()
			_open_test_modal()
		))
		if roster.size() > 1:
			crow.add_child(_mk_btn("제거", func():
				player_ship.dismiss_crew(cid)
				_rebuild_hud_controls()
				_open_test_modal()
			))
