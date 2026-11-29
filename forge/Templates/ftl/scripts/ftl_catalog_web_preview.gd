class_name FTLCatalogWebPreview
extends Node2D

## Godot 4.7.2 WebGL2 Live Part & Weapon Preview Scene for the FTL Live Web Catalog.
## Modeled on Forge-GameDev-Rai-art CatalogWebPreview:
##  - Smooth Camera2D zoom (0.40x ~ 4.50x), mouse wheel zoom, right/middle drag pan, double-click reset
##  - Two-way postMessage / window.__FTL_PREVIEW_SEQ bridge with host index.html
##  - Real GPU FTLPkg + FTLDatabase + FTLShip rendering of all restored FTL weapons, projectiles,
##    beams, flak, bombs, drones, ships (Base/Floor/Cloak/Shield/Interior), systems, crew, and VFX!

const CELL_PX := 35.0
const MIN_ZOOM := 0.40
const MAX_ZOOM := 4.50

var pkg: FTLPkg
var db: FTLDatabase
var audio: FTLAudio
var cam: Camera2D
var _target_zoom: float = 1.00
var _panning: bool = false

# Selected item & live simulation state synced from host HTML
var selected_kind: String = "weapon:LASER_BURST_2"
var item_type: String = "weapon" # weapon | drone | ship | system | crew | augment | effect
var item_id: String = "LASER_BURST_2"
var visual_layer: String = "composite" # composite | strip_sheet | projectile | hull_base | floor | cloak | shield | rooms_interior
var sim_state: String = "idle" # offline | idle | charge | fire | damaged | destroyed | auto
var sim_hp_pct: float = 100.0
var show_gizmos: bool = true
var target_shield_on: bool = true
var boost_stacks_preview: int = 0
var sound_enabled: bool = false
var weapon_stat_overrides: Dictionary = {}

# Live animation timers & firing range simulation
var sim_time: float = 0.0
var charge_ratio: float = 0.0
var fire_anim_timer: float = 0.0
var destroy_flash: float = 0.0
var shield_bubble_up: bool = true
var shield_recharge: float = 0.0
var dummy_fires: int = 0
var dummy_breach: bool = false
var dummy_ion: int = 0
var dummy_lockdown: float = 0.0

var live_projectiles: Array = [] # {pos, start_pos, end_pos, t, dur, bp, is_bomb}
var live_beams: Array = []       # {origin, s0, s1, color, life, max_life}
var live_explosions: Array = []  # {pos, life, max_life, big}
var live_ripples: Array = []     # {pos, life, max_life}
var live_popups: Array = []      # {pos, text, color, life, max_life}

var _cached_ship_id: String = ""
var _cached_ship: FTLShip = null
var _last_js_seq: int = -1


func _ready() -> void:
	RenderingServer.set_default_clear_color(Color(0.02, 0.04, 0.08, 1.0))

	pkg = FTLPkg.new()
	pkg.auto_open()
	db = FTLDatabase.new()
	db.load_all(pkg)

	audio = FTLAudio.new()
	audio.name = "FTLAudio"
	add_child(audio)
	audio.setup(pkg, db)

	cam = Camera2D.new()
	cam.position = Vector2.ZERO
	cam.zoom = Vector2(_target_zoom, _target_zoom)
	cam.enabled = true
	add_child(cam)

	_rebuild_preview_subject()

	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.__FTL_PREVIEW_SEQ = window.__FTL_PREVIEW_SEQ || 0; if (window.parent) { window.parent.postMessage({ type: 'ftl_godot_ready' }, '*'); }", true)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.pressed:
			if mb.button_index == MOUSE_BUTTON_WHEEL_UP:
				_set_zoom(_target_zoom * 1.14)
			elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN:
				_set_zoom(_target_zoom / 1.14)
			elif mb.button_index == MOUSE_BUTTON_MIDDLE or mb.button_index == MOUSE_BUTTON_RIGHT:
				_panning = true
			elif mb.button_index == MOUSE_BUTTON_LEFT and mb.double_click:
				cam.position = Vector2.ZERO
				_set_zoom(1.00)
			elif mb.button_index == MOUSE_BUTTON_LEFT and item_type == "weapon":
				trigger_single_volley()
		else:
			if mb.button_index == MOUSE_BUTTON_MIDDLE or mb.button_index == MOUSE_BUTTON_RIGHT:
				_panning = false
	elif event is InputEventMouseMotion and _panning:
		var mm := event as InputEventMouseMotion
		cam.position -= mm.relative / maxf(0.15, cam.zoom.x)
		queue_redraw()


func _set_zoom(z: float, notify_host: bool = true) -> void:
	_target_zoom = clampf(z, MIN_ZOOM, MAX_ZOOM)
	if notify_host and OS.has_feature("web"):
		JavaScriptBridge.eval("if (window.parent) { window.parent.postMessage({ type: 'ftl_godot_zoom', zoom: %.3f }, '*'); }" % _target_zoom, true)
	queue_redraw()


func _poll_js_bridge() -> void:
	if not OS.has_feature("web"):
		return
	var seq_v: Variant = JavaScriptBridge.eval("window.__FTL_PREVIEW_SEQ || 0", true)
	var seq := int(seq_v) if (seq_v is int or seq_v is float) else 0
	if seq == _last_js_seq:
		return
	_last_js_seq = seq
	var raw_v: Variant = JavaScriptBridge.eval("window.__FTL_PREVIEW_JSON || ''", true)
	var raw := str(raw_v) if raw_v != null else ""
	if raw.is_empty():
		return
	var parsed_v: Variant = JSON.parse_string(raw)
	if parsed_v is Dictionary:
		var parsed_d: Dictionary = parsed_v
		apply_state(parsed_d)


func apply_state(d: Dictionary) -> void:
	var prev_kind := selected_kind
	selected_kind = str(d.get("kind", selected_kind))
	item_type = str(d.get("item_type", item_type))
	item_id = str(d.get("item_id", item_id))
	visual_layer = str(d.get("visual_layer", visual_layer))
	show_gizmos = bool(d.get("show_gizmos", show_gizmos))
	target_shield_on = bool(d.get("target_shield_on", target_shield_on))
	sound_enabled = bool(d.get("sound_enabled", sound_enabled))
	boost_stacks_preview = int(d.get("boost_stacks", boost_stacks_preview))

	var wov_v: Variant = d.get("weapon_overrides", {})
	if wov_v is Dictionary:
		weapon_stat_overrides = wov_v

	var new_sim := str(d.get("sim_state", sim_state))
	var new_hp := clampf(float(d.get("sim_hp_pct", sim_hp_pct)), 0.0, 100.0)
	if (new_sim == "destroyed" or new_hp <= 0.0) and sim_hp_pct > 0.0 and sim_state != "destroyed":
		destroy_flash = 1.0
	sim_state = new_sim
	sim_hp_pct = new_hp

	if d.has("zoom"):
		_set_zoom(float(d.get("zoom", _target_zoom)), false)
	if bool(d.get("reset_camera", false)):
		cam.position = Vector2.ZERO

	if selected_kind != prev_kind:
		_rebuild_preview_subject()

	if bool(d.get("trigger_shot", false)):
		trigger_single_volley()
	if bool(d.get("play_sfx", false)):
		_play_item_sfx()

	queue_redraw()


func _rebuild_preview_subject() -> void:
	live_projectiles.clear()
	live_beams.clear()
	live_explosions.clear()
	live_ripples.clear()
	live_popups.clear()
	charge_ratio = 0.0
	fire_anim_timer = 0.0
	dummy_fires = 0
	dummy_breach = false
	dummy_ion = 0
	dummy_lockdown = 0.0
	shield_bubble_up = target_shield_on
	shield_recharge = 0.0

	if item_type == "ship" and db != null and db.ships.has(item_id):
		if _cached_ship_id != item_id or _cached_ship == null:
			_cached_ship = FTLShip.new()
			var is_pl := item_id.begins_with("PLAYER_SHIP_")
			_cached_ship.init_from_blueprint(db, item_id, is_pl, 2)
			_cached_ship_id = item_id


func _get_effective_weapon_bp() -> Dictionary:
	if db == null or not db.weapons.has(item_id):
		return {}
	var bp: Dictionary = (db.weapons[item_id] as Dictionary).duplicate(true)
	for k in weapon_stat_overrides.keys():
		bp[k] = weapon_stat_overrides[k]
	return bp


func _play_item_sfx() -> void:
	if audio == null or db == null:
		return
	if item_type == "weapon" and db.weapons.has(item_id):
		var bp := _get_effective_weapon_bp()
		var ls: Array = bp.get("launchSounds", [])
		if not ls.is_empty():
			audio.play_sfx(str(ls[0]))


func trigger_single_volley() -> void:
	if item_type != "weapon" or db == null or not db.weapons.has(item_id):
		fire_anim_timer = 0.45
		return
	var bp := _get_effective_weapon_bp()
	fire_anim_timer = 0.48
	charge_ratio = 0.0
	if sound_enabled:
		_play_item_sfx()

	var origin := Vector2(-145.0, 4.0)
	var target_center := Vector2(145.0, 4.0)
	var wtype := str(bp.get("type", "LASER"))
	var shots := maxi(1, int(bp.get("shots", 1)))
	if int(bp.get("chargeLevels", 1)) > 1:
		shots = maxi(shots, boost_stacks_preview + 1)

	if wtype == "BEAM":
		var blen := clampf(float(bp.get("length", 80.0)), 45.0, 150.0)
		live_beams.append({
			"origin": origin + Vector2(18.0, -14.0),
			"s0": target_center + Vector2(-32.0, -blen * 0.32),
			"s1": target_center + Vector2(32.0, blen * 0.32),
			"color": bp.get("color", Color(1.0, 0.25, 0.15)),
			"life": 0.72,
			"max_life": 0.72,
		})
		_apply_dummy_impact(bp, target_center)
		return

	if wtype == "BOMB":
		live_projectiles.append({
			"pos": target_center,
			"start_pos": target_center + Vector2(0, -10),
			"end_pos": target_center,
			"t": 0.0,
			"dur": 0.50,
			"bp": bp,
			"is_bomb": true,
		})
		return

	var is_flak := (wtype == "BURST" or float(bp.get("radius", 0.0)) > 0.0)
	var rad := clampf(float(bp.get("radius", 38.0)), 22.0, 56.0)
	var spd := maxf(28.0, float(bp.get("speed", 60.0)))
	var dur := clampf(290.0 / (spd * 9.5), 0.28, 0.92)
	for i in range(shots):
		var end_p := target_center
		if is_flak:
			var ang := randf() * TAU
			var rr := sqrt(randf()) * rad * 0.75
			end_p = target_center + Vector2(cos(ang), sin(ang)) * rr
		elif shots > 1:
			end_p = target_center + Vector2(randf_range(-12.0, 12.0), randf_range(-16.0, 16.0))
		live_projectiles.append({
			"pos": origin,
			"start_pos": origin + Vector2(16.0, -8.0),
			"end_pos": end_p,
			"t": -float(i) * (0.04 if is_flak else 0.13),
			"dur": dur,
			"bp": bp,
			"is_bomb": false,
		})


func _apply_dummy_impact(bp: Dictionary, hit_pos: Vector2) -> void:
	var wtype := str(bp.get("type", "LASER"))
	var sp := int(bp.get("sp", 0))
	var dmg := int(bp.get("damage", 1))
	var ion := int(bp.get("ion", 0))
	var bypass_shield := (wtype in ["MISSILES", "BOMB"]) or (sp >= 5)

	if target_shield_on and shield_bubble_up and not bypass_shield:
		if wtype == "BEAM":
			var pen := maxi(0, dmg - 1)
			live_ripples.append({"pos": hit_pos + Vector2(-42.0, 0.0), "life": 0.35, "max_life": 0.35})
			if pen <= 0:
				live_popups.append({"pos": hit_pos + Vector2(0, -28), "text": "BLOCKED", "color": Color("65e8ff"), "life": 0.85, "max_life": 0.85})
				return
			dmg = pen
		else:
			shield_bubble_up = false
			shield_recharge = 0.0
			live_ripples.append({"pos": hit_pos + Vector2(-42.0, 0.0), "life": 0.38, "max_life": 0.38})
			live_popups.append({"pos": hit_pos + Vector2(0, -28), "text": "SHIELD POP!" if ion <= 0 else ("ION %d" % ion), "color": Color("65e8ff"), "life": 0.85, "max_life": 0.85})
			if sp <= 0:
				return

	if ion > 0:
		dummy_ion = mini(5, dummy_ion + ion)
		live_popups.append({"pos": hit_pos + Vector2(0, -26), "text": "ION +%d" % ion, "color": Color("4ce0ff"), "life": 0.9, "max_life": 0.9})
	if dmg > 0:
		var hull_mult := 2 if bool(bp.get("hullBust", false)) else 1
		live_explosions.append({"pos": hit_pos, "life": 0.42, "max_life": 0.42, "big": (dmg * hull_mult) >= 2})
		live_popups.append({"pos": hit_pos + Vector2(0, -26), "text": "-%d HULL" % (dmg * hull_mult), "color": Color("ff7866"), "life": 0.95, "max_life": 0.95})
	elif dmg < 0:
		live_popups.append({"pos": hit_pos + Vector2(0, -26), "text": "HEAL", "color": Color("74f2ce"), "life": 0.95, "max_life": 0.95})

	if int(bp.get("fireChance", 0)) >= 3:
		dummy_fires = mini(2, dummy_fires + 1)
	if int(bp.get("breachChance", 0)) >= 3:
		dummy_breach = true
	if bool(bp.get("lockdown", false)) or item_id.contains("LOCKDOWN") or item_id.contains("CRYSTAL"):
		if bool(bp.get("lockdown", false)):
			dummy_lockdown = 4.0


func _process(delta: float) -> void:
	_poll_js_bridge()
	sim_time += delta

	if cam != null:
		var z := lerpf(cam.zoom.x, _target_zoom, clampf(delta * 14.0, 0.0, 1.0))
		cam.zoom = Vector2(z, z)

	if fire_anim_timer > 0.0:
		fire_anim_timer = maxf(0.0, fire_anim_timer - delta)
	if destroy_flash > 0.0:
		destroy_flash = maxf(0.0, destroy_flash - delta * 1.8)
	if dummy_lockdown > 0.0:
		dummy_lockdown = maxf(0.0, dummy_lockdown - delta)

	if target_shield_on and not shield_bubble_up:
		shield_recharge += delta
		if shield_recharge >= 2.1:
			shield_bubble_up = true
			shield_recharge = 0.0
	elif not target_shield_on:
		shield_bubble_up = false

	# Drive weapon charge & auto-fire cycle
	var eff_phase := _resolve_phase()
	if item_type == "weapon":
		if eff_phase == "charge":
			charge_ratio = fmod(sim_time * 0.62, 1.0)
		elif eff_phase == "fire":
			charge_ratio = minf(1.0, charge_ratio + delta * 1.15)
			if charge_ratio >= 1.0 and fire_anim_timer <= 0.02 and live_projectiles.is_empty() and live_beams.is_empty():
				trigger_single_volley()
		elif eff_phase == "idle":
			charge_ratio = 1.0
		else:
			charge_ratio = 0.0

	# Step projectiles
	var next_proj: Array = []
	for p in live_projectiles:
		p.t = float(p.t) + delta
		if float(p.t) < 0.0:
			next_proj.append(p)
			continue
		var u := clampf(float(p.t) / maxf(0.05, float(p.dur)), 0.0, 1.0)
		p.pos = (p.start_pos as Vector2).lerp(p.end_pos as Vector2, u)
		if u >= 1.0:
			_apply_dummy_impact(p.bp, p.end_pos)
		else:
			next_proj.append(p)
	live_projectiles = next_proj

	var next_beams: Array = []
	for b in live_beams:
		b.life = float(b.life) - delta
		if float(b.life) > 0.0:
			next_beams.append(b)
	live_beams = next_beams

	var next_ex: Array = []
	for ex in live_explosions:
		ex.life = float(ex.life) - delta
		if float(ex.life) > 0.0:
			next_ex.append(ex)
	live_explosions = next_ex

	var next_rip: Array = []
	for rp in live_ripples:
		rp.life = float(rp.life) - delta
		if float(rp.life) > 0.0:
			next_rip.append(rp)
	live_ripples = next_rip

	var next_pop: Array = []
	for pop in live_popups:
		pop.life = float(pop.life) - delta
		pop.pos = (pop.pos as Vector2) + Vector2(0, -22.0 * delta)
		if float(pop.life) > 0.0:
			next_pop.append(pop)
	live_popups = next_pop

	queue_redraw()


func _resolve_phase() -> String:
	if sim_state != "auto":
		return sim_state
	var c := fmod(sim_time, 8.0)
	if c < 1.0:
		return "offline"
	elif c < 2.6:
		return "charge"
	elif c < 5.4:
		return "fire"
	elif c < 6.8:
		return "damaged"
	return "destroyed"


func _draw() -> void:
	_draw_grid_backdrop()
	match item_type:
		"weapon":
			_draw_weapon_preview()
		"drone":
			_draw_drone_preview()
		"ship":
			_draw_ship_preview()
		"system":
			_draw_system_preview()
		"crew":
			_draw_crew_preview()
		"effect", "augment":
			_draw_effect_or_augment_preview()
		_:
			_draw_weapon_preview()
	_draw_live_combat_fx()


func _draw_grid_backdrop() -> void:
	var half := Vector2(960, 640)
	draw_rect(Rect2(-half, half * 2.0), Color(0.02, 0.04, 0.08, 1.0), true)
	if pkg != null and pkg.is_loaded:
		var bg := pkg.load_texture("stars/bg_dullstars.png")
		if bg != null:
			draw_texture_rect(bg, Rect2(Vector2(-480, -300), Vector2(960, 600)), false, Color(1, 1, 1, 0.34))
	var grid_col := Color(0.16, 0.38, 0.54, 0.24)
	var x := -560.0
	while x <= 560.0:
		draw_line(Vector2(x, -385.0), Vector2(x, 385.0), grid_col, 1.0)
		x += CELL_PX
	var y := -385.0
	while y <= 385.0:
		draw_line(Vector2(-560.0, y), Vector2(560.0, y), grid_col, 1.0)
		y += CELL_PX
	draw_line(Vector2(-560, 0), Vector2(560, 0), Color(0.32, 0.75, 0.96, 0.18), 1.2)
	draw_line(Vector2(0, -385), Vector2(0, 385), Color(0.32, 0.75, 0.96, 0.18), 1.2)


func _draw_weapon_preview() -> void:
	if db == null or not db.weapons.has(item_id):
		return
	var bp := _get_effective_weapon_bp()
	var wart := str(bp.get("weaponArt", ""))
	if not db.weapon_anims.has(wart) and wart == "crystal_shard":
		wart = "crystal_burst_1"
	var wanim: Dictionary = db.weapon_anims.get(wart, {})
	var sheet: Dictionary = db.anim_sheets.get(str(wanim.get("sheet", "")), {})
	var tex: Texture2D = pkg.load_texture(str(sheet.get("path", ""))) if (pkg != null and not sheet.is_empty()) else null
	var font := ThemeDB.fallback_font

	if visual_layer == "strip_sheet" and tex != null:
		var sw := float(tex.get_width())
		var sh := float(tex.get_height())
		var sc := clampf(minf(370.0 / maxf(1.0, sw), 210.0 / maxf(1.0, sh)), 0.65, 3.0)
		var dst := Rect2(-Vector2(sw, sh) * sc * 0.5, Vector2(sw, sh) * sc)
		draw_rect(dst.grow(8.0), Color(0.05, 0.10, 0.17, 0.92), true)
		draw_rect(dst.grow(8.0), Color("2d6d96"), false, 1.5)
		draw_texture_rect(tex, dst, false)
		var total_f := maxi(1, int(wanim.get("length", 1)))
		var fw := float(sheet.get("fw", int(sw / total_f))) * sc
		var fh := float(sheet.get("fh", int(sh))) * sc
		var cf := int(wanim.get("chargedFrame", 1))
		var ff := int(wanim.get("fireFrame", 2))
		for fi in range(total_f):
			var fr := Rect2(dst.position + Vector2(float(fi) * fw, 0.0), Vector2(fw, fh))
			var col := Color(0.3, 0.55, 0.75, 0.35)
			if fi == cf:
				col = Color("ffd175")
			elif fi == ff:
				col = Color("ff6e66")
			draw_rect(fr, col, false, 1.8 if (fi == cf or fi == ff) else 1.0)
			if font != null:
				draw_string(font, fr.position + Vector2(2, -5), "#%d" % fi, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, col)
		return

	if visual_layer == "projectile":
		_draw_projectile_sheet_inspector(bp)
		return

	# Default composite: Authentic FTL Mounted Weapon + Live Target Range!
	var phase := _resolve_phase()
	var powered := (phase != "offline" and phase != "destroyed" and sim_hp_pct > 0.0)
	var mount_origin := Vector2(-145.0, 12.0)

	# Hull hardpoint bracket on left
	draw_rect(Rect2(mount_origin + Vector2(-52, -46), Vector2(44, 92)), Color(0.16, 0.22, 0.30, 0.95), true)
	draw_rect(Rect2(mount_origin + Vector2(-52, -46), Vector2(44, 92)), Color("4a7fa3"), false, 2.0)

	if tex != null:
		var fw := float(sheet.get("fw", 35))
		var fh := float(sheet.get("fh", 60))
		var total_f := maxi(1, int(wanim.get("length", 1)))
		var cf := clampi(int(wanim.get("chargedFrame", 1)), 0, total_f - 1)
		var ff := clampi(int(wanim.get("fireFrame", 2)), 0, total_f - 1)
		var delay_a := float(wanim.get("delayChargeAnim", 0.0))
		var frame := 0
		if fire_anim_timer > 0.04:
			var prog := clampf(1.0 - fire_anim_timer / 0.48, 0.0, 1.0)
			frame = clampi(ff + int(floor(prog * float(maxi(1, total_f - ff)))), ff, total_f - 1)
		elif powered:
			if delay_a > 0.01 and charge_ratio < delay_a:
				frame = 0
			elif delay_a > 0.01:
				var sr := clampf((charge_ratio - delay_a) / maxf(0.01, 1.0 - delay_a), 0.0, 1.0)
				frame = clampi(int(round(sr * float(cf))), 0, total_f - 1)
			else:
				frame = clampi(int(round(charge_ratio * float(cf))), 0, total_f - 1)

		var wscale := 2.0
		var slide_x := (10.0 if powered else 0.0) - clampf(fire_anim_timer * 18.0, 0.0, 9.0)
		var pos := mount_origin + Vector2(slide_x, 0.0)
		# Rotate 90 deg clockwise so turret points RIGHT toward the target room (exact FTL player hardpoint orientation!)
		draw_set_transform(pos, PI * 0.5, Vector2(wscale, wscale))
		var dst := Rect2(Vector2(-fw * 0.5, -fh * 0.5), Vector2(fw, fh))
		var tint := Color.WHITE if powered else Color(0.48, 0.52, 0.58, 0.88)
		if phase == "damaged":
			tint = Color(1.0, 0.72, 0.55, 0.95)
		elif phase == "destroyed":
			tint = Color(0.35, 0.28, 0.28, 0.85)
		draw_texture_rect_region(tex, dst, Rect2(float(frame) * fw, 0.0, fw, fh), tint)

		var cimg_path := str(wanim.get("chargeImage", ""))
		if powered and charge_ratio > 0.05 and not cimg_path.is_empty():
			var ctex := pkg.load_texture(cimg_path)
			if ctex != null:
				draw_texture_rect(ctex, dst, false, Color(1, 1, 1, charge_ratio * 0.95))

		var boost_id := str(wanim.get("boostAnim", ""))
		if powered and boost_stacks_preview > 0 and not boost_id.is_empty() and db.anims.has(boost_id):
			var banim: Dictionary = db.anims[boost_id]
			var bsheet: Dictionary = db.anim_sheets.get(str(banim.get("sheet", "")), {})
			if not bsheet.is_empty():
				var btex := pkg.load_texture(str(bsheet.path))
				if btex != null:
					var bfw := float(bsheet.fw)
					var bfh := float(bsheet.fh)
					var blen := maxi(1, int(banim.get("length", 1)))
					var bfr := clampi(boost_stacks_preview - 1, 0, blen - 1)
					draw_texture_rect_region(btex, Rect2(Vector2(-bfw * 0.5, -bfh * 0.5), Vector2(bfw, bfh)), Rect2(float(bfr) * bfw, 0.0, bfw, bfh))

		if show_gizmos:
			var mp: Vector2 = wanim.get("mountPoint", Vector2.ZERO)
			var fp: Vector2 = wanim.get("firePoint", Vector2.ZERO)
			var mp_local := Vector2(-fw * 0.5 + mp.x, -fh * 0.5 + mp.y)
			var fp_local := Vector2(-fw * 0.5 + fp.x, -fh * 0.5 + fp.y)
			draw_circle(mp_local, 2.4, Color("74f2ce"))
			draw_circle(fp_local, 2.6, Color("ff6e66"))
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# Charge bar underneath turret
	var cb := Rect2(mount_origin + Vector2(-48, 62), Vector2(110, 8))
	draw_rect(cb, Color(0.06, 0.11, 0.18, 0.92), true)
	draw_rect(Rect2(cb.position, Vector2(cb.size.x * clampf(charge_ratio, 0.0, 1.0), cb.size.y)), Color("ffd175") if charge_ratio >= 0.99 else Color("6ef2ff"), true)
	draw_rect(cb, Color("356c8e"), false, 1.2)

	# Target room dummy on right (2x2 room = 70x70 + optional shield dome!)
	var t_center := Vector2(145.0, 4.0)
	var rrect := Rect2(t_center - Vector2(35, 35), Vector2(70, 70))
	if target_shield_on and shield_bubble_up:
		var br := 0.86 + 0.14 * sin(sim_time * 3.2)
		draw_arc(t_center, 62.0, 0, TAU, 40, Color(0.36, 0.84, 1.0, 0.68 * br), 4.0)
		draw_circle(t_center, 60.0, Color(0.24, 0.68, 1.0, 0.12 * br))
	draw_rect(rrect, Color(0.84, 0.82, 0.76, 0.95), true)
	draw_line(Vector2(t_center.x, rrect.position.y), Vector2(t_center.x, rrect.end.y), Color(0.55, 0.53, 0.49, 0.5), 1.0)
	draw_line(Vector2(rrect.position.x, t_center.y), Vector2(rrect.end.x, t_center.y), Color(0.55, 0.53, 0.49, 0.5), 1.0)
	if pkg != null and pkg.is_loaded:
		var rtex := pkg.load_texture("ship/interior/room_shields.png")
		if rtex != null:
			draw_texture_rect(rtex, rrect, false, Color(1, 1, 1, 0.85))
		if dummy_fires > 0:
			var ftex := pkg.load_texture("effects/fire_L1_strip8.png")
			if ftex != null:
				var ffr := int(sim_time * 9.0) % 8
				draw_texture_rect_region(ftex, Rect2(t_center - Vector2(26, 22), Vector2(32, 32)), Rect2(float(ffr) * 32.0, 0.0, 32.0, 32.0))
		if dummy_breach:
			var btex := pkg.load_texture("effects/breach.png")
			if btex != null:
				draw_texture_rect_region(btex, Rect2(t_center + Vector2(2, 2), Vector2(22, 19)), Rect2(0, 0, 22, 19))
		var st_suf := "blue1" if dummy_ion > 0 else "green1"
		var sitex := pkg.load_texture("icons/s_shields_%s.png" % st_suf)
		if sitex != null:
			draw_texture_rect(sitex, Rect2(t_center - Vector2(15, 15), Vector2(30, 30)), false)
	draw_rect(rrect, Color("8cf2ff") if dummy_lockdown > 0.0 else Color(0.14, 0.16, 0.20, 1.0), false, 3.5 if dummy_lockdown > 0.0 else 2.5)


func _draw_projectile_sheet_inspector(bp: Dictionary) -> void:
	if str(bp.get("type", "")) == "BEAM":
		var col: Color = bp.get("color", Color(1.0, 0.25, 0.15))
		draw_line(Vector2(-150, 0), Vector2(150, 0), Color(col.r, col.g, col.b, 0.48), 18.0)
		draw_line(Vector2(-150, 0), Vector2(150, 0), Color(1.0, 0.95, 0.88, 0.98), 6.0)
		return
	var pimg := str(bp.get("image", ""))
	var panim: Dictionary = db.anims.get(pimg, {})
	var psheet: Dictionary = db.anim_sheets.get(str(panim.get("sheet", "")), {})
	var tex: Texture2D = pkg.load_texture(str(psheet.get("path", ""))) if (pkg != null and not psheet.is_empty()) else null
	if tex == null:
		return
	var sw := float(tex.get_width())
	var sh := float(tex.get_height())
	var sc := clampf(minf(340.0 / maxf(1.0, sw), 180.0 / maxf(1.0, sh)), 1.0, 4.0)
	var dst := Rect2(-Vector2(sw, sh) * sc * 0.5 + Vector2(0, -36), Vector2(sw, sh) * sc)
	draw_texture_rect(tex, dst, false)
	var frames := maxi(1, int(panim.get("length", 1)))
	var fw := float(psheet.get("fw", int(sw / frames)))
	var fh := float(psheet.get("fh", int(sh)))
	var fr := int(sim_time * 10.0) % frames
	draw_texture_rect_region(tex, Rect2(Vector2(-fw * 1.5, 42), Vector2(fw * 3.0, fh * 3.0)), Rect2(float(fr) * fw, 0.0, fw, fh))


func _draw_drone_preview() -> void:
	if db == null or not db.drones.has(item_id) or pkg == null:
		return
	var d: Dictionary = db.drones[item_id]
	var dimg := str(d.get("droneImage", ""))
	var phase := _resolve_phase()
	var powered := (phase != "offline" and phase != "destroyed")
	var base_tex := pkg.load_texture("ship/drones/%s_base.png" % dimg)
	if base_tex == null:
		base_tex = pkg.load_texture("ship/drones/%s_off.png" % dimg)
	if base_tex == null and dimg in ["battle", "repair"]:
		base_tex = pkg.load_texture("people/%s_base.png" % dimg)
	var on_tex := pkg.load_texture("ship/drones/%s_on.png" % dimg)
	var chg_tex := pkg.load_texture("ship/drones/%s_charged.png" % dimg)
	var glow_tex := pkg.load_texture("ship/drones/%s_glow.png" % dimg)
	var gun_tex := pkg.load_texture("ship/drones/%s_gun_charged.png" % dimg) if phase == "fire" else pkg.load_texture("ship/drones/%s_gun_on.png" % dimg)
	if gun_tex == null:
		gun_tex = pkg.load_texture("ship/drones/%s_gun.png" % dimg)
	var eng_tex := pkg.load_texture("ship/drones/drone_engine.png")

	if dimg in ["battle", "repair"] and base_tex != null:
		var fr := int(sim_time * 7.0) % 4
		var row := 5 if phase == "fire" else (4 if dimg == "repair" else 1)
		draw_rect(Rect2(Vector2(-52, -52), Vector2(104, 104)), Color(0.84, 0.82, 0.76, 0.94), true)
		draw_rect(Rect2(Vector2(-52, -52), Vector2(104, 104)), Color(0.15, 0.18, 0.22), false, 3.0)
		draw_texture_rect_region(base_tex, Rect2(Vector2(-44, -44), Vector2(88, 88)), Rect2(float(fr) * 35.0, float(row) * 35.0, 35.0, 35.0))
		return

	var ang := sim_time * (1.1 if powered else 0.0)
	var dp := Vector2(cos(ang) * 48.0, sin(ang) * 28.0) if (powered and visual_layer == "composite") else Vector2.ZERO
	draw_arc(Vector2.ZERO, 52.0, 0, TAU, 48, Color(0.3, 0.7, 0.95, 0.18), 1.4)
	if base_tex != null:
		var sz := Vector2(base_tex.get_width(), base_tex.get_height()) * 2.4
		var r := Rect2(dp - sz * 0.5, sz)
		if powered and eng_tex != null:
			var esz := Vector2(eng_tex.get_width(), eng_tex.get_height()) * 2.4
			draw_texture_rect(eng_tex, Rect2(dp - esz * 0.5, esz), false, Color(1, 1, 1, 0.7 + 0.3 * absf(sin(sim_time * 20.0))))
		draw_texture_rect(base_tex, r, false, Color.WHITE if powered else Color(0.5, 0.55, 0.6, 0.9))
		if powered:
			var active_ov := chg_tex if (phase == "fire" or phase == "charge") and chg_tex != null else on_tex
			if active_ov != null:
				draw_texture_rect(active_ov, r, false)
			if glow_tex != null:
				var gsz := Vector2(glow_tex.get_width(), glow_tex.get_height()) * 2.4
				draw_texture_rect(glow_tex, Rect2(dp - gsz * 0.5, gsz), false, Color(1, 1, 1, 0.65 + 0.35 * sin(sim_time * 6.0)))
		if gun_tex != null:
			var gsz2 := Vector2(gun_tex.get_width(), gun_tex.get_height()) * 2.4
			draw_texture_rect(gun_tex, Rect2(dp - gsz2 * 0.5, gsz2), false)
		if powered and phase == "fire":
			draw_line(dp + Vector2(22, 0), Vector2(165, 0), Color(0.4, 0.92, 1.0, 0.85), 4.5)
			draw_circle(Vector2(165, 0), 10.0, Color("ffd175"))


func _draw_ship_preview() -> void:
	if _cached_ship == null or pkg == null:
		return
	var ship := _cached_ship
	var bounds := ship.get_ship_bounds_local()
	var img_rect: Rect2 = ship.layout.get("img_rect", Rect2(-59, -103, 652, 418))
	var fit := clampf(minf(360.0 / maxf(200.0, img_rect.size.x), 235.0 / maxf(160.0, img_rect.size.y)), 0.38, 0.95)
	var origin := -bounds.get_center() * fit
	draw_set_transform(origin, 0.0, Vector2(fit, fit))

	var inm := ship.img_name
	var check_names: Array[String] = [inm]
	if inm == "rebel_long_hard":
		check_names.append("rebel_long_elite")
		check_names.append("rebel_long")
	var base_tex: Texture2D = null
	var floor_tex: Texture2D = null
	var cloak_tex: Texture2D = null
	for nm in check_names:
		for folder in ["ship", "ships_glow", "ships_noglow"]:
			if base_tex == null:
				base_tex = pkg.load_texture("%s/%s_base.png" % [folder, nm])
			if floor_tex == null:
				floor_tex = pkg.load_texture("%s/%s_floor.png" % [folder, nm])
			if cloak_tex == null:
				cloak_tex = pkg.load_texture("%s/%s_cloak.png" % [folder, nm])

	var show_shield := visual_layer in ["composite", "shield"]
	var show_base := visual_layer in ["composite", "hull_base"]
	var show_floor := visual_layer in ["composite", "floor"]
	var show_cloak := visual_layer == "cloak" or (_resolve_phase() == "charge" and visual_layer == "composite" and cloak_tex != null and ship.systems.has("cloaking"))
	var show_rooms := visual_layer in ["composite", "rooms_interior"]

	if show_shield:
		var sh_tex := pkg.load_texture("ship/%s_shields1.png" % inm)
		if sh_tex == null:
			sh_tex = pkg.load_texture("ship/enemy_shields.png")
		if sh_tex != null:
			var ell: Dictionary = ship.layout.get("ellipse", {"rx": 300, "ry": 200, "ox": 0, "oy": 0})
			var rx := maxf(bounds.size.x * 0.62, float(ell.rx) * 0.85)
			var ry := maxf(bounds.size.y * 0.72, float(ell.ry) * 0.85)
			draw_texture_rect(sh_tex, Rect2(bounds.get_center() - Vector2(rx, ry), Vector2(rx * 2.0, ry * 2.0)), false, Color(0.4, 0.85, 1.0, 0.55))

	if show_base and base_tex != null:
		draw_texture_rect(base_tex, img_rect, false)
	if show_floor and floor_tex != null:
		var foff: Vector2 = ship.layout.get("floor_offset", Vector2.ZERO)
		draw_texture(floor_tex, img_rect.position + foff)
	if show_cloak and cloak_tex != null:
		var coff: Vector2 = ship.layout.get("cloak_offset", Vector2.ZERO)
		draw_texture(cloak_tex, img_rect.position + coff if visual_layer == "composite" else img_rect.position)

	if show_rooms:
		for r in ship.rooms:
			var rr := ship.get_room_rect_local(r)
			draw_rect(rr, Color(0.84, 0.82, 0.76, 0.93), true)
			var sname := str(r.system)
			if not sname.is_empty() and ship.systems.has(sname):
				var simg := str(ship.systems[sname].get("img", ""))
				if not simg.is_empty():
					var itex := pkg.load_texture("ship/interior/%s.png" % simg)
					if itex != null:
						draw_texture_rect(itex, rr, false, Color(1, 1, 1, 0.9))
				var base_s := "artillery" if sname.begins_with("artillery") else sname
				var ic := pkg.load_texture("icons/s_%s_green1.png" % base_s)
				if ic != null:
					draw_texture_rect(ic, Rect2(rr.get_center() - Vector2(14, 14), Vector2(28, 28)), false)
			draw_rect(rr, Color(0.14, 0.16, 0.20, 1.0), false, 2.5)
		for m in ship.layout.get("weapon_mounts", []):
			var mp := img_rect.position + Vector2(float(m.x), float(m.y))
			draw_circle(mp, 5.0, Color("ffd175"))

	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


func _draw_system_preview() -> void:
	if pkg == null:
		return
	var base_s := "artillery" if item_id.begins_with("artillery") else item_id
	var rtex := pkg.load_texture("ship/interior/room_%s.png" % base_s)
	if rtex == null and base_s == "medbay":
		rtex = pkg.load_texture("ship/interior/room_medbay.png")
	if rtex != null:
		var rsz := Vector2(rtex.get_width(), rtex.get_height()) * 2.0
		var rr := Rect2(-rsz * 0.5 + Vector2(0, -24), rsz)
		draw_rect(rr, Color(0.84, 0.82, 0.76, 0.95), true)
		draw_texture_rect(rtex, rr, false)
		draw_rect(rr, Color(0.14, 0.16, 0.20, 1.0), false, 3.0)

	var states := ["green1", "orange1", "red1", "blue1", "grey1", "overlay"]
	var start_x := -135.0
	for i in range(states.size()):
		var itex := pkg.load_texture("icons/s_%s_%s.png" % [base_s, states[i]])
		var box := Rect2(Vector2(start_x + float(i) * 46.0, 62.0), Vector2(40, 40))
		draw_rect(box, Color(0.06, 0.12, 0.20, 0.92), true)
		draw_rect(box, Color("6ef2ff") if i == 0 else Color("245778"), false, 1.4)
		if itex != null:
			draw_texture_rect(itex, box.grow(-4.0), false)


func _draw_crew_preview() -> void:
	if pkg == null:
		return
	var cpath := "people/human_base.png" if item_id == "ghost" else ("people/%s_base.png" % item_id)
	var tex := pkg.load_texture(cpath)
	if tex == null:
		return
	var tint := Color(0.80, 0.90, 1.0, 0.62) if item_id == "ghost" else Color.WHITE
	if visual_layer == "strip_sheet":
		var sw := float(tex.get_width())
		var sh := float(tex.get_height())
		var sc := clampf(minf(360.0 / maxf(1.0, sw), 235.0 / maxf(1.0, sh)), 0.5, 2.0)
		draw_texture_rect(tex, Rect2(-Vector2(sw, sh) * sc * 0.5, Vector2(sw, sh) * sc), false, tint)
		return

	var rr := Rect2(Vector2(-70, -70), Vector2(140, 140))
	draw_rect(rr, Color(0.84, 0.82, 0.76, 0.95), true)
	draw_line(Vector2(0, -70), Vector2(0, 70), Color(0.55, 0.53, 0.49, 0.45), 1.0)
	draw_line(Vector2(-70, 0), Vector2(70, 0), Color(0.55, 0.53, 0.49, 0.45), 1.0)
	draw_rect(rr, Color(0.14, 0.16, 0.20, 1.0), false, 3.0)

	var phase := _resolve_phase()
	var row := 0
	if phase == "charge":
		row = int(sim_time * 1.2) % 4
	elif phase == "fire":
		row = 5
	elif phase == "damaged":
		row = 4
	var max_rows := maxi(1, int(tex.get_height() / 35))
	row = mini(row, max_rows - 1)
	var fr := 0 if phase in ["idle", "offline"] else (int(sim_time * 7.5) % 4)
	draw_texture_rect_region(tex, Rect2(Vector2(-42, -42), Vector2(84, 84)), Rect2(float(fr) * 35.0, float(row) * 35.0, 35.0, 35.0), tint)


func _draw_effect_or_augment_preview() -> void:
	if pkg == null:
		return
	var epath := item_id
	var frames := 1
	if item_id == "explosion_big1":
		epath = "effects/explosion_big1_strip10.png"; frames = 10
	elif item_id == "explosion_small1":
		epath = "effects/explosion_small1_strip9.png"; frames = 9
	elif item_id == "fire_L1":
		epath = "effects/fire_L1_strip8.png"; frames = 8
	elif item_id == "breach":
		epath = "effects/breach.png"; frames = 6
	elif item_id == "mindcontrol":
		epath = "people/mindcontrol_strip8.png"; frames = 8
	elif item_id == "pulsar":
		epath = "effects/pulsar_frontL.png"; frames = 1
	elif item_id == "glowing_star":
		epath = "effects/glowing_star.png"; frames = 1
	elif item_id == "thrusters_on":
		epath = "effects/thrusters_on.png"; frames = 4
	elif item_id == "asteroid":
		epath = "asteroids/asteroid0.png"; frames = 1

	var tex := pkg.load_texture(epath)
	if tex != null:
		var fw := float(tex.get_width()) / float(maxi(1, frames))
		var fh := float(tex.get_height())
		var fr := int(sim_time * 9.0) % maxi(1, frames)
		var sc := clampf(130.0 / maxf(fw, fh), 0.7, 3.2)
		draw_texture_rect_region(tex, Rect2(-Vector2(fw, fh) * sc * 0.5, Vector2(fw, fh) * sc), Rect2(float(fr) * fw, 0.0, fw, fh))


func _draw_live_combat_fx() -> void:
	for b in live_beams:
		var u := clampf(1.0 - float(b.life) / maxf(0.01, float(b.max_life)), 0.0, 1.0)
		var a := clampf(float(b.life) / maxf(0.01, float(b.max_life)) * 1.4, 0.0, 1.0)
		var col: Color = b.color
		var contact := (b.s0 as Vector2).lerp(b.s1 as Vector2, u)
		draw_line(b.origin, contact, Color(col.r, col.g, col.b, a * 0.48), 13.0)
		draw_line(b.origin, contact, Color(1.0, 0.95, 0.88, a), 4.0)
		draw_line(b.s0, contact, Color(1.0, 0.55, 0.15, a * 0.85), 4.2)
		draw_circle(contact, 11.0 * a, Color(1.0, 0.9, 0.6, a))

	for p in live_projectiles:
		if float(p.t) < 0.0:
			continue
		var bp: Dictionary = p.bp
		var pimg := str(bp.get("image", ""))
		var panim: Dictionary = db.anims.get(pimg, {}) if db != null else {}
		var psheet: Dictionary = db.anim_sheets.get(str(panim.get("sheet", "")), {}) if db != null else {}
		var ptex: Texture2D = pkg.load_texture(str(psheet.get("path", ""))) if (pkg != null and not psheet.is_empty()) else null
		var dir := ((p.end_pos as Vector2) - (p.start_pos as Vector2)).normalized()
		if ptex != null:
			var fw := float(psheet.get("fw", ptex.get_width()))
			var fh := float(psheet.get("fh", ptex.get_height()))
			var frames := maxi(1, int(panim.get("length", 1)))
			var fr := int(sim_time * 12.0) % frames
			var rot := 0.0 if bool(p.is_bomb) else dir.angle()
			draw_set_transform(p.pos as Vector2, rot, Vector2(1.35, 1.35))
			draw_texture_rect_region(ptex, Rect2(-Vector2(fw, fh) * 0.5, Vector2(fw, fh)), Rect2(float(fr) * fw, 0.0, fw, fh))
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		else:
			draw_circle(p.pos, 7.0, Color("ffd175"))

	for rp in live_ripples:
		var a := clampf(float(rp.life) / maxf(0.01, float(rp.max_life)), 0.0, 1.0)
		draw_arc(rp.pos, 14.0 + (1.0 - a) * 28.0, 0, TAU, 24, Color(0.45, 0.9, 1.0, a), 3.0)

	for ex in live_explosions:
		var u := clampf(1.0 - float(ex.life) / maxf(0.01, float(ex.max_life)), 0.0, 1.0)
		var is_big := bool(ex.big)
		var etex := pkg.load_texture("effects/explosion_big1_strip10.png" if is_big else "effects/explosion_small1_strip9.png") if pkg != null else null
		if etex != null:
			var frames := 10 if is_big else 9
			var fw := float(etex.get_width()) / float(frames)
			var fh := float(etex.get_height())
			var fr := clampi(int(u * float(frames)), 0, frames - 1)
			var sz := Vector2(76, 76) if is_big else Vector2(52, 52)
			draw_texture_rect_region(etex, Rect2((ex.pos as Vector2) - sz * 0.5, sz), Rect2(float(fr) * fw, 0.0, fw, fh))

	var font := ThemeDB.fallback_font
	if font != null:
		for pop in live_popups:
			var a := clampf(float(pop.life) / maxf(0.01, float(pop.max_life)), 0.0, 1.0)
			var c: Color = pop.color
			draw_string(font, (pop.pos as Vector2) + Vector2(-40, 0), str(pop.text), HORIZONTAL_ALIGNMENT_CENTER, 80, 14, Color(c.r, c.g, c.b, a))
