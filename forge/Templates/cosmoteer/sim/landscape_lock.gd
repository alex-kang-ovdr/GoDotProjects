extends Node

## Native Landscape Mode Lock + Full-Width Expand ("가로모드 고정 · 회전 없이 가로 가득차게"):
## 1. Never applies software 90-deg UI rotation (rotation stays 0 rad) and uses
##    CONTENT_SCALE_ASPECT_EXPAND on 1240x800 so landscape screens fill 100% width with zero side bars.
## 2. On Android/iOS native builds, locks OS orientation via SCREEN_SENSOR_LANDSCAPE.
## 3. On Web (Android Chrome / Chrome Custom Tabs / mobile browsers), installs a real DOM
##    portrait-guard overlay (#cosmoteer-landscape-gate) whose synchronous DOM click handler invokes
##    requestFullscreen({ navigationUI: 'hide' }) -> screen.orientation.lock('landscape'), triggering
##    true OS-level Landscape Fullscreen on mobile without losing browser user-gesture activation.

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
			ensureMeta('mobile-web-app-capable', 'yes');
			ensureMeta('apple-mobile-web-app-capable', 'yes');

			if (!document.querySelector('link[rel="manifest"]')) {
				var mf = document.createElement('link');
				mf.rel = 'manifest';
				mf.href = 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify({
					name: 'Cosmoteer Ship Lab',
					short_name: 'Cosmoteer',
					display: 'fullscreen',
					orientation: 'landscape'
				}));
				document.head.appendChild(mf);
			}

			if (document.documentElement) {
				document.documentElement.style.overscrollBehavior = 'none';
				document.documentElement.style.width = '100%';
				document.documentElement.style.height = '100%';
				document.documentElement.style.background = '#07111c';
			}
			if (document.body) {
				document.body.style.overscrollBehavior = 'none';
				document.body.style.width = '100%';
				document.body.style.height = '100%';
				document.body.style.margin = '0';
				document.body.style.overflow = 'hidden';
				document.body.style.background = '#07111c';
			}
			var canvas = document.getElementById('canvas') || document.querySelector('canvas');
			if (canvas) {
				canvas.style.touchAction = 'none';
				canvas.style.width = '100vw';
				canvas.style.height = '100vh';
				canvas.style.display = 'block';
			}

			var style = document.createElement('style');
			style.id = 'cosmoteer-landscape-gate-style';
			style.textContent = [
				'#cosmoteer-landscape-gate{position:fixed;inset:0;z-index:2147483647;display:none;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:28px;box-sizing:border-box;background:radial-gradient(circle at 50% 35%,rgba(19,39,54,0.98),rgba(7,17,28,0.99));color:#e1eae7;font-family:"Malgun Gothic","Noto Sans KR",system-ui,-apple-system,sans-serif;text-align:center;user-select:none;-webkit-user-select:none;touch-action:manipulation;}',
				'#cosmoteer-landscape-gate .clg-icon{width:76px;height:76px;border-radius:18px;border:1.5px solid rgba(129,227,193,0.45);background:rgba(19,35,47,0.85);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 28px rgba(0,0,0,0.45);}',
				'#cosmoteer-landscape-gate .clg-icon svg{width:44px;height:44px;stroke:#81e3c1;fill:none;stroke-width:1.8;animation:clgTilt 2.4s ease-in-out infinite;}',
				'@keyframes clgTilt{0%,20%{transform:rotate(0deg);}55%,85%{transform:rotate(-90deg);}100%{transform:rotate(0deg);}}',
				'#cosmoteer-landscape-gate .clg-title{font-size:22px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;margin:0;}',
				'#cosmoteer-landscape-gate .clg-sub{font-size:14px;line-height:1.55;color:#a6bdc3;max-width:340px;word-break:keep-all;margin:0;}',
				'#cosmoteer-landscape-btn{appearance:none;border:1.5px solid #81e3c1;background:linear-gradient(180deg,#1f5c4e,#153d34);color:#e9fff8;font-size:16px;font-weight:700;padding:14px 28px;border-radius:10px;cursor:pointer;box-shadow:0 6px 20px rgba(129,227,193,0.22);min-width:220px;}',
				'#cosmoteer-landscape-btn:active{transform:scale(0.97);}',
				'#cosmoteer-landscape-fallback{display:none;appearance:none;border:1px solid #324751;background:transparent;color:#8faab3;font-size:13px;padding:8px 16px;border-radius:8px;cursor:pointer;margin-top:4px;}'
			].join('');
			document.head.appendChild(style);

			var gate = document.createElement('div');
			gate.id = 'cosmoteer-landscape-gate';
			gate.innerHTML = [
				'<div class="clg-icon"><svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2.2"/><line x1="11" y1="18.5" x2="13" y2="18.5"/></svg></div>',
				'<p class="clg-title">가로모드 전용</p>',
				'<p class="clg-sub" id="cosmoteer-landscape-msg">화면을 터치하면 가로 전체화면으로 고정됩니다.<br>기기를 가로로 돌려 플레이하세요.</p>',
				'<button id="cosmoteer-landscape-btn" type="button">가로 전체화면으로 시작</button>',
				'<button id="cosmoteer-landscape-fallback" type="button">세로 화면으로 임시 보기</button>'
			].join('');
			document.body.appendChild(gate);

			var dismissedOnce = false;
			var msgEl = document.getElementById('cosmoteer-landscape-msg');
			var btnEl = document.getElementById('cosmoteer-landscape-btn');
			var fbEl = document.getElementById('cosmoteer-landscape-fallback');

			var isPortrait = function() {
				var w = Math.round(window.innerWidth || document.documentElement.clientWidth || 0);
				var h = Math.round(window.innerHeight || document.documentElement.clientHeight || 0);
				return w > 0 && h > 0 && h > w;
			};

			var syncGate = function() {
				var port = isPortrait();
				if (!port) {
					dismissedOnce = false;
					gate.style.display = 'none';
					if (fbEl) fbEl.style.display = 'none';
					if (msgEl) msgEl.innerHTML = '화면을 터치하면 가로 전체화면으로 고정됩니다.<br>기기를 가로로 돌려 플레이하세요.';
					if (canvas) {
						canvas.style.width = '100vw';
						canvas.style.height = '100vh';
					}
					return;
				}
				gate.style.display = dismissedOnce ? 'none' : 'flex';
			};

			var onLockDenied = function() {
				if (isPortrait()) {
					if (msgEl) msgEl.innerHTML = '이 브라우저는 자동 가로 잠금이 제한되어 있습니다.<br>기기를 직접 가로로 돌려주세요.';
					if (fbEl) fbEl.style.display = 'inline-block';
				}
				syncGate();
			};

			window.__cosmoteerRequestLandscapeLock = function(withFullscreen) {
				try {
					var lockOrient = function() {
						if (screen && screen.orientation && typeof screen.orientation.lock === 'function') {
							return screen.orientation.lock('landscape').then(function() {
								setTimeout(syncGate, 120);
							}).catch(function() {
								return screen.orientation.lock('landscape-primary').then(function() {
									setTimeout(syncGate, 120);
								}).catch(function() {
									if (withFullscreen) onLockDenied();
								});
							});
						}
						if (withFullscreen) onLockDenied();
						return Promise.resolve();
					};
					var el = document.documentElement;
					var req = el && (el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen);
					if (withFullscreen && req && !document.fullscreenElement && !document.webkitFullscreenElement) {
						var fp;
						try { fp = req.call(el, { navigationUI: 'hide' }); } catch (_) { fp = req.call(el); }
						if (fp && typeof fp.then === 'function') {
							fp.then(lockOrient).catch(lockOrient);
							return true;
						}
					}
					lockOrient();
					return true;
				} catch (e) {
					if (withFullscreen) onLockDenied();
					return false;
				}
			};

			// Real synchronous DOM click handler preserves Chrome user-gesture activation for Fullscreen + Orientation Lock!
			gate.addEventListener('click', function(ev) {
				if (ev.target === fbEl) {
					dismissedOnce = true;
					gate.style.display = 'none';
					return;
				}
				window.__cosmoteerRequestLandscapeLock(true);
			});

			window.addEventListener('resize', syncGate, { passive: true });
			window.addEventListener('orientationchange', function() { setTimeout(syncGate, 80); }, { passive: true });
			document.addEventListener('fullscreenchange', function() {
				if (document.fullscreenElement) {
					window.__cosmoteerRequestLandscapeLock(false);
				}
				setTimeout(syncGate, 80);
			});
			if (screen && screen.orientation && typeof screen.orientation.addEventListener === 'function') {
				screen.orientation.addEventListener('change', function() { setTimeout(syncGate, 80); });
			}

			window.__cosmoteerViewportSize = function() {
				var w = Math.round(window.innerWidth || document.documentElement.clientWidth || 0);
				var h = Math.round(window.innerHeight || document.documentElement.clientHeight || 0);
				return w + 'x' + h;
			};

			window.__cosmoteerRequestLandscapeLock(false);
			syncGate();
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

	target_control.rotation = 0.0
	target_control.pivot_offset = Vector2.ZERO
	target_control.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	if changed:
		orientation_changed.emit(is_portrait_viewport)
	return is_portrait_viewport
