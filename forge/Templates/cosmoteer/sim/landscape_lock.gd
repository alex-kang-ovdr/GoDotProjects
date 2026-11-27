extends Node

## Full-Width Non-Rotating Landscape Lock ("회전 없이 가로 가득차게"):
## 1. Never rotates the UI (rotation stays 0 rad across all desktop & mobile viewports).
## 2. Uses CONTENT_SCALE_ASPECT_EXPAND on a 1240x800 base canvas so widescreen monitors,
##    mobile landscape (e.g. 844x390), and portrait screens all fill 100% of horizontal width
##    with zero side letterbox bars.
## 3. Requests OS/browser landscape orientation via DisplayServer (Android/iOS) and
##    screen.orientation.lock('landscape') + viewport-fit=cover on Web.

const BASE_LANDSCAPE := Vector2i(1240, 800)

signal orientation_changed(portrait_viewport: bool)

var target_control: Control = null
var is_portrait_rotated := false
var is_portrait_viewport := false
var lock_enabled := true
var _last_phys_size := Vector2i.ZERO
var _poll_accum := 0.0
var _web_installed := false


func attach(control: Control) -> void:
	target_control = control
	if OS.has_feature("mobile") or OS.has_feature("android") or OS.has_feature("ios"):
		DisplayServer.screen_set_orientation(DisplayServer.SCREEN_SENSOR_LANDSCAPE)
	if OS.has_feature("web"):
		_install_web_landscape_lock()
	var vp := get_viewport()
	if vp != null and not vp.size_changed.is_connected(_sync_from_window):
		vp.size_changed.connect(_sync_from_window)
	apply_viewport_size(_read_physical_size(), true)


func _install_web_landscape_lock() -> void:
	if _web_installed:
		return
	_web_installed = true
	var js := """
	(function() {
		if (window.__cosmoteerLandscapeLockInstalled) return;
		window.__cosmoteerLandscapeLockInstalled = true;
		try {
			var ensureMeta = function(name, content) {
				var el = document.querySelector('meta[name="' + name + '"]');
				if (!el) {
					el = document.createElement('meta');
					el.name = name;
					document.head.appendChild(el);
				}
				el.content = content;
			};
			ensureMeta('viewport', 'width=device-width, user-scalable=no, initial-scale=1.0, viewport-fit=cover');
			ensureMeta('screen-orientation', 'landscape');
			ensureMeta('x5-orientation', 'landscape');
			if (document.documentElement) {
				document.documentElement.style.overscrollBehavior = 'none';
				document.documentElement.style.width = '100%';
				document.documentElement.style.height = '100%';
			}
			if (document.body) {
				document.body.style.overscrollBehavior = 'none';
				document.body.style.width = '100%';
				document.body.style.height = '100%';
				document.body.style.margin = '0';
				document.body.style.overflow = 'hidden';
			}
			var canvas = document.getElementById('canvas') || document.querySelector('canvas');
			if (canvas) {
				canvas.style.touchAction = 'none';
				canvas.style.width = '100vw';
				canvas.style.height = '100vh';
				canvas.style.display = 'block';
			}
			window.__cosmoteerRequestLandscapeLock = function(withFullscreen) {
				try {
					var lockOrient = function() {
						if (screen && screen.orientation && typeof screen.orientation.lock === 'function') {
							var p = screen.orientation.lock('landscape');
							if (p && typeof p.catch === 'function') p.catch(function() {});
						}
					};
					if (withFullscreen && document.documentElement && !document.fullscreenElement) {
						var req = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen;
						if (typeof req === 'function') {
							var fp = req.call(document.documentElement);
							if (fp && typeof fp.then === 'function') {
								fp.then(lockOrient).catch(lockOrient);
								return true;
							}
						}
					}
					lockOrient();
					return true;
				} catch (e) {
					return false;
				}
			};
			window.__cosmoteerViewportSize = function() {
				var w = Math.round(window.innerWidth || document.documentElement.clientWidth || 0);
				var h = Math.round(window.innerHeight || document.documentElement.clientHeight || 0);
				return w + 'x' + h;
			};
			window.__cosmoteerRequestLandscapeLock(false);
			window.addEventListener('pointerdown', function() {
				window.__cosmoteerRequestLandscapeLock(false);
			}, { once: true, passive: true });
		} catch (err) {}
	})();
	"""
	JavaScriptBridge.eval(js, true)


func request_fullscreen_landscape() -> void:
	if OS.has_feature("web"):
		_install_web_landscape_lock()
		JavaScriptBridge.eval("window.__cosmoteerRequestLandscapeLock && window.__cosmoteerRequestLandscapeLock(true);", true)
	else:
		if OS.has_feature("mobile") or OS.has_feature("android") or OS.has_feature("ios"):
			DisplayServer.screen_set_orientation(DisplayServer.SCREEN_SENSOR_LANDSCAPE)
		var mode := DisplayServer.window_get_mode()
		DisplayServer.window_set_mode(
			DisplayServer.WINDOW_MODE_WINDOWED if mode == DisplayServer.WINDOW_MODE_FULLSCREEN else DisplayServer.WINDOW_MODE_FULLSCREEN
		)


func _read_physical_size() -> Vector2i:
	if OS.has_feature("web"):
		var raw: Variant = JavaScriptBridge.eval("window.__cosmoteerViewportSize ? window.__cosmoteerViewportSize() : ''", true)
		var txt := str(raw)
		if "x" in txt:
			var parts := txt.split("x")
			if parts.size() == 2:
				var w := int(parts[0])
				var h := int(parts[1])
				if w > 0 and h > 0:
					return Vector2i(w, h)
	var tree := get_tree()
	if tree != null and tree.root != null:
		var rsz: Vector2i = tree.root.size
		if rsz.x > 0 and rsz.y > 0:
			return rsz
	return DisplayServer.window_get_size()


func _sync_from_window() -> void:
	apply_viewport_size(_read_physical_size(), false)


func _process(delta: float) -> void:
	if not lock_enabled or target_control == null:
		return
	_poll_accum += delta
	if _poll_accum < 0.25:
		return
	_poll_accum = 0.0
	var sz := _read_physical_size()
	if sz != _last_phys_size and sz.x > 0 and sz.y > 0:
		apply_viewport_size(sz, false)


func apply_viewport_size(phys_size: Vector2i, force: bool = false) -> bool:
	if target_control == null:
		return false
	var portrait: bool = phys_size.x > 0 and phys_size.y > 0 and phys_size.y > phys_size.x
	if not force and portrait == is_portrait_viewport and phys_size == _last_phys_size:
		return is_portrait_viewport
	_last_phys_size = phys_size
	var changed: bool = (portrait != is_portrait_viewport) or force
	is_portrait_viewport = portrait
	is_portrait_rotated = false

	var tree := get_tree()
	var root_win: Window = tree.root if tree != null else null
	if root_win != null:
		root_win.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
		root_win.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
		root_win.content_scale_size = BASE_LANDSCAPE

	# Always keep zero rotation and stretch across the full viewport width & height.
	target_control.rotation = 0.0
	target_control.pivot_offset = Vector2.ZERO
	target_control.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	if changed:
		orientation_changed.emit(is_portrait_viewport)
	return is_portrait_viewport
