extends Control

## Common world-space battle view. All ship and projectile locations come from
## the live ShipBattle state; this view does not invent ship motion.
signal target_selected(uid: int)

const SPACE := Color("#07101b")
const AssetLoader := preload("res://sim/asset_loader.gd")
const CombatSystems := preload("res://sim/combat_systems.gd")
const WeaponRigs := preload("res://sim/weapon_rigs.gd")
const ShaderFx := preload("res://sim/shader_fx.gd")
const GRID := Color("#173143")
const AXIS := Color("#25455a")
const TEXT := Color("#c5d9e1")
const MINT := Color("#70edc6")
const AMBER := Color("#ffcb85")
const ENEMY := Color("#ff8f85")
const FIT_MARGIN := 38.0
const INSET_MARGIN := 12.0

var battle: Variant
var show_cutaway := false
var manual_camera := false
var _camera_center := Vector2.ZERO
var _zoom := 1.0
var _camera_ready := false
var _dragging := false
var _drag_last := Vector2.ZERO
var _shake := 0.0
var _last_shake_time := -1.0
var _stars: Array[Vector3] = []
var shader_fx: Control = null


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	clip_contents = true
	var rng := RandomNumberGenerator.new()
	rng.seed = 0x5A17_2026
	for i in 260:
		_stars.append(Vector3(rng.randf(), rng.randf(), rng.randf_range(0.18, 0.72)))
	shader_fx = ShaderFx.new()
	add_child(shader_fx)
	move_child(shader_fx, 0)


func _process(delta: float) -> void:
	if size.x < 2.0 or size.y < 2.0 or battle == null or battle.player.is_empty() or battle.enemy.is_empty():
		return
	var desired_center: Vector2 = (battle.player.position + battle.enemy.position) * 0.5
	var bounds := _world_bounds()
	var available := Vector2(maxf(1.0, size.x - FIT_MARGIN * 2.0), maxf(1.0, size.y - FIT_MARGIN * 2.0))
	var desired_zoom := minf(available.x / maxf(bounds.size.x, 1.0), available.y / maxf(bounds.size.y, 1.0))
	desired_zoom = clampf(desired_zoom, 0.045, 18.0)
	if not _camera_ready:
		_camera_center = desired_center
		_zoom = desired_zoom
		_camera_ready = true
	elif not manual_camera:
		var blend := 1.0 - exp(-5.0 * delta)
		_camera_center = _camera_center.lerp(desired_center, blend)
		_zoom = lerpf(_zoom, desired_zoom, blend)
	# Subtle micro screen-shake on heavy blasts & module destructions
	var newest_t := _last_shake_time
	for ev in battle.events:
		var et := float(ev.get("time", 0.0))
		if et <= _last_shake_time:
			continue
		if et > newest_t:
			newest_t = et
		var ek := str(ev.get("kind", ""))
		if ek == "blast":
			var bk := str(ev.get("blast_kind", "he"))
			_shake = minf(9.0, _shake + (8.0 if bk == "meltdown" else (6.5 if bk == "nuke" else 3.2)))
		elif ek == "destroyed":
			_shake = minf(9.0, _shake + 2.6)
	_last_shake_time = newest_t
	if _shake > 0.01:
		_shake = maxf(0.0, _shake - delta * 14.0)
	if shader_fx != null:
		shader_fx.sync(self)
	queue_redraw()


func reset_camera() -> void:
	manual_camera = false
	_dragging = false
	queue_redraw()


func _draw() -> void:
	var bg_tint := SPACE
	if battle != null and battle.mission is Dictionary and battle.mission.has("background"):
		var bg: Dictionary = CombatSystems.get_background(str(battle.mission.background))
		var pal: Array = bg.get("palette", [])
		if not pal.is_empty():
			bg_tint = SPACE.lerp(Color(str(pal[0])), 0.14)
	draw_rect(Rect2(Vector2.ZERO, size), bg_tint)
	if size.x < 2.0 or size.y < 2.0:
		return
	if battle == null or battle.player.is_empty() or battle.enemy.is_empty():
		_draw_waiting()
		return
	if not _camera_ready:
		_camera_center = (battle.player.position + battle.enemy.position) * 0.5
		var bounds := _world_bounds()
		_zoom = minf((size.x - FIT_MARGIN * 2.0) / maxf(1.0, bounds.size.x), (size.y - FIT_MARGIN * 2.0) / maxf(1.0, bounds.size.y))
		_zoom = clampf(_zoom, 0.045, 18.0)
		_camera_ready = true
	_draw_starfield(_camera_center, _zoom)
	_draw_environment(_camera_center, _zoom)
	_draw_world_grid(_camera_center, _zoom)
	var viewport_center := size * 0.5
	if _shake > 0.05:
		var st := float(battle.elapsed) * 57.0
		viewport_center += Vector2(sin(st) * _shake, cos(st * 1.3) * _shake)
	_draw_asteroids(_camera_center, _zoom, viewport_center)
	_draw_ship_lights(battle.player, _camera_center, _zoom, viewport_center)
	_draw_ship_lights(battle.enemy, _camera_center, _zoom, viewport_center)
	_draw_thruster_plumes(battle.player, _camera_center, _zoom, viewport_center)
	_draw_thruster_plumes(battle.enemy, _camera_center, _zoom, viewport_center)
	_draw_ship(battle.player, _camera_center, _zoom, viewport_center, -1, false)
	_draw_ship(battle.enemy, _camera_center, _zoom, viewport_center, int(battle.target_uid), false)
	_draw_weapon_target_overlay(_camera_center, _zoom, viewport_center)
	_draw_shields(battle.player, _camera_center, _zoom, viewport_center, Color("#5ce1ff"))
	_draw_shields(battle.enemy, _camera_center, _zoom, viewport_center, Color("#ff9e7d"))
	_draw_fires(battle.player, _camera_center, _zoom, viewport_center)
	_draw_fires(battle.enemy, _camera_center, _zoom, viewport_center)
	_draw_ion_beams(_camera_center, _zoom, viewport_center)
	_draw_pd_beams(_camera_center, _zoom, viewport_center)
	_draw_projectiles(_camera_center, _zoom, viewport_center)
	_draw_effects(_camera_center, _zoom, viewport_center)
	_draw_target(battle.player, int(battle.enemy_target_uid), _camera_center, _zoom, viewport_center, ENEMY)
	_draw_target(battle.enemy, int(battle.target_uid), _camera_center, _zoom, viewport_center, AMBER)
	_draw_heading(battle.player, _camera_center, _zoom, viewport_center, MINT)
	_draw_heading(battle.enemy, _camera_center, _zoom, viewport_center, ENEMY)
	var player_bounds := _ship_screen_bounds(battle.player, _camera_center, _zoom, viewport_center)
	var enemy_bounds := _ship_screen_bounds(battle.enemy, _camera_center, _zoom, viewport_center)
	var player_name := _draw_ship_name("내 함선", player_bounds, enemy_bounds, MINT, Rect2())
	var enemy_caption := "적함"
	var enemy_color := ENEMY
	if battle.mission is Dictionary and battle.mission.has("faction"):
		var fac: Dictionary = CombatSystems.get_faction(str(battle.mission.faction))
		if not fac.is_empty():
			enemy_caption = "적함 · " + str(fac.get("name_en", ""))
			enemy_color = Color(str(fac.get("color", "#ff8f85"))).lightened(0.22)
	_draw_ship_name(enemy_caption, enemy_bounds, player_bounds, enemy_color, player_name)
	var grid_step := _grid_pitch(_zoom)
	draw_line(Vector2(14, size.y - 15), Vector2(14 + grid_step * _zoom, size.y - 15), AXIS, 2.0, true)
	draw_string(ThemeDB.fallback_font, Vector2(22 + grid_step * _zoom, size.y - 11), "그리드 %dm" % roundi(grid_step), HORIZONTAL_ALIGNMENT_LEFT, -1, 12, TEXT)
	if battle.mission is Dictionary:
		var env_info := CombatSystems.nebula_environment(battle.mission)
		var badge_y := 10.0
		if not str(env_info.label).is_empty():
			var badge := str(env_info.label)
			var bw := ThemeDB.fallback_font.get_string_size(badge, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x + 14.0
			draw_rect(Rect2(Vector2(12, badge_y), Vector2(bw, 22)), Color("#07131d", 0.84), true)
			draw_rect(Rect2(Vector2(12, badge_y), Vector2(bw, 22)), Color(str(env_info.color), 0.7), false, 1.2)
			draw_string(ThemeDB.fallback_font, Vector2(19, badge_y + 15.0), badge, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color(str(env_info.color)).lightened(0.25))
			badge_y += 26.0
		if bool(battle.mission.get("solar_hazard", false)):
			draw_rect(Rect2(Vector2.ZERO, Vector2(size.x, 18.0)), Color(1.0, 0.58, 0.14, 0.22), true)
			var sbadge := "항성 코로나  ·  태양 열풍 (방어막 보호)"
			var sbw := ThemeDB.fallback_font.get_string_size(sbadge, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x + 14.0
			draw_rect(Rect2(Vector2(12, badge_y), Vector2(sbw, 22)), Color("#1d1007", 0.88), true)
			draw_rect(Rect2(Vector2(12, badge_y), Vector2(sbw, 22)), Color("#ffa83b", 0.8), false, 1.2)
			draw_string(ThemeDB.fallback_font, Vector2(19, badge_y + 15.0), sbadge, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color("#ffd17a"))
	if not battle.asteroids.is_empty():
		var mtext := "화물 %d/%d  ·  채굴 %d CR" % [int(battle.cargo_total), int(battle.cargo_capacity), int(battle.mined_credits)]
		if int(battle.mining_goal) > 0:
			mtext += " / %d CR" % int(battle.mining_goal)
		var mw := ThemeDB.fallback_font.get_string_size(mtext, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x + 16.0
		var mx := size.x - mw - 12.0
		draw_rect(Rect2(Vector2(mx, 10), Vector2(mw, 22)), Color("#07131d", 0.86), true)
		draw_rect(Rect2(Vector2(mx, 10), Vector2(mw, 22)), Color("#ffe36e", 0.72), false, 1.2)
		draw_string(ThemeDB.fallback_font, Vector2(mx + 8, 25), mtext, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color("#ffe36e"))
	_draw_tactical_inset()
	if shader_fx != null:
		shader_fx.sync(self)


func part_screen_position(ship: Dictionary, uid: int) -> Vector2:
	if battle == null or not ship.get("parts", {}).has(uid):
		return Vector2(-1, -1)
	return _world_to_screen(_part_world(ship, uid), _camera_center, _zoom, size * 0.5)


func _draw_waiting() -> void:
	var font := ThemeDB.fallback_font
	draw_string(font, size * 0.5 + Vector2(-86, 4), "전술 화면 · 출격 대기", HORIZONTAL_ALIGNMENT_LEFT, -1, 15, TEXT)


func _world_bounds() -> Rect2:
	var points: Array[Vector2] = []
	for ship in [battle.player, battle.enemy]:
		for part in ship.parts.values():
			var cell: Vector2i = part.cell
			var extent: Vector2i = part.size
			for corner in [Vector2(cell), Vector2(cell + Vector2i(extent.x, 0)), Vector2(cell + extent), Vector2(cell + Vector2i(0, extent.y))]:
				points.append(_grid_world(ship, corner))
	if points.is_empty():
		return Rect2(battle.player.position, Vector2(120, 60))
	var low := points[0]
	var high := points[0]
	for point in points:
		low = low.min(point)
		high = high.max(point)
	return Rect2(low - Vector2(7, 7), high - low + Vector2(14, 14))


func _draw_starfield(center: Vector2, zoom: float) -> void:
	var star_tex: Texture2D = AssetLoader.get_sprite("star")
	for star in _stars:
		var parallax := center * zoom * star.z
		var screen := Vector2(fposmod(star.x * size.x - parallax.x, size.x), fposmod(star.y * size.y - parallax.y, size.y))
		var color := Color("#a7c7dd", lerpf(0.16, 0.45, star.z))
		if star_tex != null and star.z > 0.56:
			var s := lerpf(3.0, 6.5, star.z)
			draw_texture_rect(star_tex, Rect2(screen - Vector2(s, s) * 0.5, Vector2(s, s)), false, color)
		else:
			draw_circle(screen, lerpf(0.55, 1.15, star.z), color)
	# Layer authentic Cosmoteer space nebula clouds tinted by sector palette
	var cloud_tint := Color("#2a5d8f")
	if battle != null and battle.mission is Dictionary and battle.mission.has("background"):
		var bg: Dictionary = CombatSystems.get_background(str(battle.mission.background))
		var pal: Array = bg.get("palette", [])
		if not pal.is_empty():
			cloud_tint = Color(str(pal[0]))
	for ci in 4:
		var ctex: Texture2D = AssetLoader.get_sprite("cloud_%d" % (ci + 1))
		if ctex == null:
			continue
		var p := center * zoom * (0.04 + 0.015 * float(ci))
		var cx := fposmod(size.x * (0.18 + 0.23 * float(ci)) - p.x, size.x + 240.0) - 120.0
		var cy := fposmod(size.y * (0.22 + 0.19 * float(ci)) - p.y, size.y + 240.0) - 120.0
		var cs := minf(size.x, size.y) * (0.42 + 0.08 * float(ci % 2))
		draw_texture_rect(ctex, Rect2(Vector2(cx - cs * 0.5, cy - cs * 0.5), Vector2(cs, cs)), false, Color(cloud_tint, 0.14))


func _draw_environment(center: Vector2, zoom: float) -> void:
	if not (battle.mission is Dictionary):
		return
	var planet_id := str(battle.mission.get("planet", ""))
	if not planet_id.is_empty():
		var p_col := Color("#4f8ec9")
		var halo_col := Color("#88d0ff")
		var ringed := false
		match planet_id:
			"planet_lava":
				p_col = Color("#b8411f")
				halo_col = Color("#ff8a3d")
			"planet_sun":
				p_col = Color("#ffae33")
				halo_col = Color("#ffe57a")
			"planet_alien":
				p_col = Color("#46a87a")
				halo_col = Color("#7bffb8")
			"planet_gas_ringed":
				p_col = Color("#8f68b8")
				halo_col = Color("#c89eff")
				ringed = true
			"planet_gas":
				p_col = Color("#b88e5e")
				halo_col = Color("#ffd599")
			"planet_water":
				p_col = Color("#246eb9")
				halo_col = Color("#6be0ff")
			"planet_rocky", "planet_sand":
				p_col = Color("#9e8368")
				halo_col = Color("#d4bc9c")
		var p_pos := Vector2(size.x * 0.78, size.y * 0.24) - center * zoom * 0.04
		var p_rad := clampf(minf(size.x, size.y) * 0.13, 36.0, 96.0)
		var p_tex: Texture2D = AssetLoader.get_sprite(planet_id)
		if p_tex != null:
			draw_circle(p_pos, p_rad * 1.18, Color(halo_col, 0.11))
			var psz := Vector2(p_rad * 2.15, p_rad * 2.15)
			draw_texture_rect(p_tex, Rect2(p_pos - psz * 0.5, psz), false, Color(1.0, 1.0, 1.0, 0.78))
		else:
			draw_circle(p_pos, p_rad * 1.24, Color(halo_col, 0.09))
			draw_circle(p_pos, p_rad * 1.10, Color(halo_col, 0.15))
			draw_circle(p_pos, p_rad, Color(p_col, 0.42))
			draw_circle(p_pos + Vector2(-p_rad * 0.22, -p_rad * 0.22), p_rad * 0.65, Color(halo_col, 0.18))
			draw_arc(p_pos, p_rad, -PI * 0.85, PI * 0.15, 36, Color(halo_col, 0.36), 2.0, true)
			if ringed:
				var ring_pts := PackedVector2Array()
				for k in 41:
					var a := TAU * float(k) / 40.0
					var local := Vector2(cos(a) * p_rad * 1.95, sin(a) * p_rad * 0.44).rotated(-0.34)
					ring_pts.append(p_pos + local)
				draw_polyline(ring_pts, Color(halo_col, 0.38), 3.2, true)
				draw_polyline(ring_pts, Color(Color.WHITE, 0.18), 1.2, true)
	var env_info := CombatSystems.nebula_environment(battle.mission)
	if not str(env_info.id).is_empty():
		var ncol := Color(str(env_info.color))
		var t := float(battle.elapsed)
		for i in 5:
			var fx := fposmod(0.14 + float(i) * 0.21 + sin(t * 0.05 + float(i)) * 0.02, 1.0)
			var fy := fposmod(0.22 + float(i) * 0.19, 1.0)
			var npos := Vector2(fx * size.x, fy * size.y) - center * zoom * 0.07
			npos = Vector2(fposmod(npos.x, size.x), fposmod(npos.y, size.y))
			var nr := minf(size.x, size.y) * (0.20 + 0.05 * float(i % 3))
			draw_circle(npos, nr, Color(ncol, 0.055))
			draw_circle(npos + Vector2(nr * 0.35, -nr * 0.18), nr * 0.68, Color(ncol.lightened(0.2), 0.045))
		if bool(env_info.lightning) and int(floor(t * 2.5)) % 5 == 0:
			var seed_idx := int(floor(t * 2.5))
			var start := Vector2(fposmod(float(seed_idx * 97), size.x), fposmod(float(seed_idx * 53), size.y * 0.6))
			var mid := start + Vector2(46.0, 28.0)
			var end_pt := mid + Vector2(-22.0, 52.0)
			draw_line(start, mid, Color("#d4b3ff", 0.45), 2.4, true)
			draw_line(mid, end_pt, Color("#ffffff", 0.55), 1.5, true)


func _draw_asteroids(camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	for ast in battle.asteroids:
		if float(ast.hp) <= 0.0:
			continue
		var center := _world_to_screen(Vector2(ast.pos), camera, zoom, viewport_center)
		var r := maxf(4.5, float(ast.radius) * zoom)
		var seed_v := int(ast.get("seed", 1))
		var vein_col := Color(str(ast.get("color", "#9fb2c2")))
		var rtype := str(ast.get("resource", "plain"))
		var atex: Texture2D = AssetLoader.get_sprite("ast_" + rtype)
		if atex == null:
			atex = AssetLoader.get_sprite("ast_plain")
		if atex != null:
			var rot := fposmod(float(seed_v) * 0.73, TAU)
			var sz := Vector2(r * 2.2, r * 2.2)
			draw_set_transform(center, rot, Vector2.ONE)
			draw_texture_rect(atex, Rect2(-sz * 0.5, sz), false, Color.WHITE)
			draw_set_transform(Vector2.ZERO)
		else:
			var pts := PackedVector2Array()
			for k in 9:
				var ang := TAU * float(k) / 9.0
				var jitter := 0.78 + 0.34 * fposmod(sin(float(seed_v + k * 19)) * 43758.5, 1.0)
				pts.append(center + Vector2.from_angle(ang) * r * jitter)
			draw_colored_polygon(pts, Color("#434b56"))
			var outline := PackedVector2Array(pts)
			outline.append(pts[0])
			draw_polyline(outline, vein_col.darkened(0.25), 1.4, true)
			draw_circle(center + Vector2(-r * 0.22, -r * 0.12), maxf(1.8, r * 0.24), Color(vein_col, 0.85))
			draw_circle(center + Vector2(r * 0.25, r * 0.18), maxf(1.5, r * 0.18), Color(vein_col.lightened(0.25), 0.9))
		var ratio := clampf(float(ast.hp) / maxf(1.0, float(ast.max_hp)), 0.0, 1.0)
		if ratio < 0.999:
			draw_arc(center, r + 3.0, -PI * 0.5, -PI * 0.5 + TAU * ratio, 20, vein_col, 1.8, true)


func _draw_ship_lights(ship: Dictionary, camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	if not ship.get("command", false):
		return
	for uid in ship.get("ids", {}).get(CombatSystems.ROOF_LIGHT, []):
		var p: Dictionary = ship.parts[uid]
		if float(p.hp) <= 0.0:
			continue
		var c := _world_to_screen(_part_world(ship, int(uid)), camera, zoom, viewport_center)
		draw_circle(c, maxf(8.0, 6.0 * zoom), Color("#fff2cc", 0.10))
	for uid in ship.get("ids", {}).get(CombatSystems.ROOF_HEADLIGHT, []):
		var p: Dictionary = ship.parts[uid]
		if float(p.hp) <= 0.0:
			continue
		var origin_w := _part_world(ship, int(uid))
		var facing := float(ship.heading) + float(int(p.rotation) - 1) * PI * 0.5
		var cone_len := 36.0
		var p0 := _world_to_screen(origin_w, camera, zoom, viewport_center)
		var p1 := _world_to_screen(origin_w + Vector2.from_angle(facing - 0.24) * cone_len, camera, zoom, viewport_center)
		var p2 := _world_to_screen(origin_w + Vector2.from_angle(facing + 0.24) * cone_len, camera, zoom, viewport_center)
		draw_colored_polygon(PackedVector2Array([p0, p1, p2]), Color("#d8f3ff", 0.09))


func _draw_world_grid(center: Vector2, zoom: float) -> void:
	var left := center.x - size.x / (2.0 * zoom)
	var right := center.x + size.x / (2.0 * zoom)
	var top := center.y - size.y / (2.0 * zoom)
	var bottom := center.y + size.y / (2.0 * zoom)
	var step := _grid_pitch(zoom)
	var first_x := floori(left / step)
	var last_x := ceili(right / step)
	var first_y := floori(top / step)
	var last_y := ceili(bottom / step)
	for index in range(first_x, last_x + 1):
		var world_x := float(index) * step
		var color := AXIS if index == 0 else GRID
		draw_line(_world_to_screen(Vector2(world_x, top), center, zoom, size * 0.5), _world_to_screen(Vector2(world_x, bottom), center, zoom, size * 0.5), color, 1.0)
	for index in range(first_y, last_y + 1):
		var world_y := float(index) * step
		var color := AXIS if index == 0 else GRID
		draw_line(_world_to_screen(Vector2(left, world_y), center, zoom, size * 0.5), _world_to_screen(Vector2(right, world_y), center, zoom, size * 0.5), color, 1.0)


func _ship_livery(ship: Dictionary) -> Dictionary:
	var paint_id := "default"
	if ship == battle.player:
		if battle.player_design != null:
			paint_id = str(battle.player_design.paint)
	elif battle.mission is Dictionary and battle.mission.has("faction"):
		var fac_id := str(battle.mission.faction)
		if CombatSystems.PAINT_LIVERIES.has(fac_id):
			paint_id = fac_id
		else:
			var fac: Dictionary = CombatSystems.get_faction(fac_id)
			if not fac.is_empty():
				var fc := Color(str(fac.get("color", "#ff8f85")))
				return {"id": fac_id, "tint": Color.WHITE.lerp(fc, 0.24).to_html(false), "trim": fc.lightened(0.15).to_html(false)}
	var base: Dictionary = CombatSystems.PAINT_LIVERIES.get(paint_id, CombatSystems.PAINT_LIVERIES["default"]).duplicate()
	base["id"] = paint_id
	return base


func _draw_ship(ship: Dictionary, camera: Vector2, zoom: float, viewport_center: Vector2, target_uid: int, inset: bool) -> void:
	var livery := _ship_livery(ship)
	var paint_id := str(livery.get("id", "default"))
	var base_tint := Color(str(livery.get("tint", "#ffffff")))
	var trim_col := Color(str(livery.get("trim", "#70edc6")))
	for part in ship.parts.values():
		var quad := _part_quad(ship, part, camera, zoom, viewport_center)
		var id := str(part.id)
		var color := _part_color(id)
		var dead: bool = float(part.hp) <= 0.0
		if dead:
			color = Color("#322f3b")
		if not _valid_quad(quad):
			var dot := _center_of(quad)
			if dot.is_finite() and dot.x >= -3.0 and dot.y >= -3.0 and dot.x <= size.x + 3.0 and dot.y <= size.y + 3.0:
				draw_circle(dot, 1.3, color)
			continue
		var turret_tex: Texture2D = AssetLoader.get_part_texture(id, "turret")
		var hull_variant := ("base" if turret_tex != null else "cutaway") if show_cutaway else "roof"
		var orig_tex: Texture2D = AssetLoader.get_part_texture(id, hull_variant)
		var border := PackedVector2Array(quad)
		border.append(quad[0])
		if orig_tex != null:
			var rot_q: int = posmod(int(part.get("rotation", 0)), 4)
			var base_uv := [Vector2(0, 0), Vector2(1, 0), Vector2(1, 1), Vector2(0, 1)]
			var uvs := PackedVector2Array()
			for k in 4:
				uvs.append(base_uv[posmod(k - rot_q, 4)])
			var severed: bool = (not dead) and bool(part.get("severed", false))
			var tint := Color(0.45, 0.38, 0.45, 0.85) if dead else (Color(0.54, 0.62, 0.72, 0.72) if severed else base_tint)
			var draw_quad := PackedVector2Array(quad)
			var trig_hull := WeaponRigs.get_thruster_rig(id)
			var protrude_cells := float(trig_hull.get("protrudes_down", 0.0))
			if protrude_cells > 0.01:
				for k in 4:
					if uvs[k].y > 0.5:
						for kt in 4:
							if absf(uvs[kt].x - uvs[k].x) < 0.1 and uvs[kt].y < 0.5:
								var ext_dir := (quad[k] - quad[kt]).normalized()
								draw_quad[k] = quad[k] + ext_dir * (protrude_cells * zoom)
								break
			draw_polygon(draw_quad, PackedColorArray([tint, tint, tint, tint]), uvs, orig_tex)
			_draw_part_weapon_motion(ship, part, id, rot_q, turret_tex, tint, dead, quad, camera, zoom, viewport_center)
			if not dead and float(part.hp) < float(part.max_hp) * 0.66:
				var crack_tex: Texture2D = AssetLoader.get_sprite("damage_cracks")
				var dmg_a := 0.58 if float(part.hp) < float(part.max_hp) * 0.33 else 0.28
				if crack_tex != null:
					draw_polygon(quad, PackedColorArray([Color(0.14, 0.11, 0.09, dmg_a), Color(0.14, 0.11, 0.09, dmg_a), Color(0.14, 0.11, 0.09, dmg_a), Color(0.14, 0.11, 0.09, dmg_a)]), uvs, crack_tex)
			if paint_id != "default" and not dead:
				draw_polyline(border, Color(trim_col, 0.52), 1.15, true)
			elif show_cutaway:
				draw_polyline(border, Color("#1d3240", 0.55), 0.9, true)
			else:
				draw_polyline(border, Color("#0a131c", 0.22), 0.8, true)
		else:
			draw_colored_polygon(quad, color.darkened(0.56))
			draw_polyline(border, color.darkened(0.08), 1.4, true)
			_draw_part_icon(ship, part, quad, color, zoom)
		if not dead:
			if float(part.get("scorched", 0.0)) > 0.0:
				draw_colored_polygon(quad, Color("#ff6e14", 0.22))
			if float(part.get("fire_foam", 0.0)) > 0.0:
				draw_polyline(border, Color("#7bf5ff", 0.88), 2.0, true)
			if float(part.get("disruptor_drain", 0.0)) > 0.0:
				draw_polyline(border, Color("#c77dff", 0.9), 2.0, true)
		_draw_hp_bar(quad, float(part.hp), float(part.max_hp))
		if not dead and part.get("thermal_trip",false):
			draw_polyline(border,ENEMY,2.0,true)
		if int(part.uid) == target_uid:
			_draw_reticle(_center_of(quad), minf(_part_screen_size(part, zoom).x, _part_screen_size(part, zoom).y) * 0.72 + 8.0, AMBER)
		if dead:
			_draw_destroyed(quad)
		elif float(part.hp) < float(part.max_hp) * 0.35:
			var sm_c := _center_of(quad) + Vector2(sin(float(battle.elapsed) * 2.2 + float(part.uid)) * 4.0, -fposmod(float(battle.elapsed) * 9.0 + float(part.uid) * 3.0, 14.0))
			var sm_tex: Texture2D = AssetLoader.get_sprite("smoke")
			if sm_tex != null:
				var sm_sz := maxf(8.0, zoom * 1.45)
				draw_set_transform(sm_c, float(battle.elapsed) * 0.7 + float(part.uid), Vector2.ONE)
				draw_texture_rect(sm_tex, Rect2(-Vector2(sm_sz, sm_sz) * 0.5, Vector2(sm_sz, sm_sz)), false, Color(0.28, 0.30, 0.34, 0.44))
				draw_set_transform(Vector2.ZERO)
			else:
				draw_circle(sm_c, maxf(2.2, zoom * 0.55), Color("#23272e", 0.36))
	if show_cutaway and zoom >= 2.2:
		var walk_f: int = int(floor(float(battle.elapsed) * 9.0)) % 3
		var op_f: int = int(floor(float(battle.elapsed) * 4.0)) % 2
		var crew_list: Array = ship.get("crew", [])
		for ci_m in crew_list.size():
			var member: Dictionary = crew_list[ci_m]
			if not member.get("alive", true):
				continue
			var pos_grid: Vector2 = Vector2(member.get("pos", Vector2.ZERO)) + Vector2(0.5, 0.5)
			var c_scr := _world_to_screen(_grid_world(ship, pos_grid), camera, zoom, viewport_center)
			var role := str(member.get("role", "carrier"))
			var carrying := role == "carrier" and int(member.get("cargo", 0)) > 0
			var cf: int = (walk_f + ci_m) % 3
			var ckey := ("crew_carry_%d" % cf) if carrying else (("crew_operate_%d" % ((op_f + ci_m) % 2)) if role != "carrier" else ("crew_walk_%d" % cf))
			var ctex: Texture2D = AssetLoader.get_sprite(ckey)
			if ctex == null:
				ctex = AssetLoader.get_sprite("crew_carry" if carrying else ("crew_operate" if role != "carrier" else "crew_walk"))
			var csz := clampf(zoom * 0.52, 4.0, 18.0)
			if ctex != null:
				draw_texture_rect(ctex, Rect2(c_scr - Vector2(csz, csz) * 0.5, Vector2(csz, csz)), false, Color.WHITE)
				if carrying:
					var btex: Texture2D = AssetLoader.get_sprite("battery")
					if btex != null:
						var bsz := csz * 0.55
						draw_texture_rect(btex, Rect2(c_scr - Vector2(bsz, bsz) * 0.5, Vector2(bsz, bsz)), false, Color.WHITE)
			else:
				draw_circle(c_scr, maxf(1.8, csz * 0.3), MINT if role == "carrier" else AMBER)


func _motion_draw_size(tex: Texture2D, cells_arr: Variant, cell_px_scr: float) -> Vector2:
	if cells_arr is Array and (cells_arr as Array).size() >= 2:
		var arr := cells_arr as Array
		return Vector2(float(arr[0]), float(arr[1])) * cell_px_scr
	return Vector2(float(tex.get_width()) / 44.0, float(tex.get_height()) / 44.0) * cell_px_scr


func _draw_part_weapon_motion(ship: Dictionary, part: Dictionary, id: String, rot_q: int, turret_tex: Texture2D, tint: Color, dead: bool, quad: PackedVector2Array, camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	var motion := WeaponRigs.get_weapon_motion(id, str(part.get("warhead_kind", "")))
	if turret_tex == null and (motion.is_empty() or dead):
		return
	var p_dims := _part_screen_size(part, zoom)
	var unrot_sz := Vector2(p_dims.y, p_dims.x) if (rot_q % 2 == 1) else p_dims
	var raw_cells: Variant = part.get("base_size", part.get("size", Vector2i.ONE))
	var cell_w := maxf(1.0, float(raw_cells.x if raw_cells is Vector2i else raw_cells[0]))
	var cell_px_scr := unrot_sz.x / cell_w
	var cur_tick := int(battle.get("_tick"))
	var shot_ticks_ago := cur_tick - int(part.get("last_shot_tick", -999))
	var time_since_shot := float(shot_ticks_ago) / 60.0 if shot_ticks_ago >= 0 else 99.0
	var elapsed_t := float(battle.get("elapsed"))
	var mode := str(motion.get("motion_mode", "")) if not dead else ""

	if turret_tex != null:
		var local_t := float(part.get("turret_angle_local", float(rot_q - 1) * PI * 0.5))
		var world_aim := float(ship.heading) + local_t
		var mount_grid: Vector2 = part.get("mount_local", Vector2(part.cell) + Vector2(part.size) * 0.5)
		var t_center := _world_to_screen(_grid_world(ship, mount_grid), camera, zoom, viewport_center)
		var draw_rot := world_aim + PI * 0.5
		if mode == "twin_alternating_recoil":
			var htex := AssetLoader.get_motion_frame(str(motion.get("housing_key", "")))
			var scnt := int(part.get("shot_count", 0))
			var last_b := posmod(scnt - 1, 2) if scnt > 0 else 0
			var l_age := time_since_shot if last_b == 0 else 99.0
			var r_age := time_since_shot if last_b == 1 else 99.0
			var ltex := AssetLoader.get_motion_frame(WeaponRigs.sample_recoil_frame(motion, l_age))
			var rtex := AssetLoader.get_motion_frame(WeaponRigs.sample_recoil_frame(motion, r_age))
			if htex != null and ltex != null and rtex != null:
				var offs: Array = motion.get("barrel_offsets_cells", [[-0.5, -1.0], [0.5, -1.0]])
				var loff := Vector2(float(offs[0][0]), float(offs[0][1])) * cell_px_scr
				var roff := Vector2(float(offs[1][0]), float(offs[1][1])) * cell_px_scr
				var b_sz := _motion_draw_size(ltex, motion.get("barrel_size_cells"), cell_px_scr)
				draw_set_transform(t_center + loff.rotated(draw_rot), draw_rot, Vector2.ONE)
				draw_texture_rect(ltex, Rect2(-b_sz * 0.5, b_sz), false, tint)
				var r_scale := Vector2(-1.0, 1.0) if bool(motion.get("mirror_right_barrel", false)) else Vector2.ONE
				draw_set_transform(t_center + roff.rotated(draw_rot), draw_rot, r_scale)
				draw_texture_rect(rtex, Rect2(-b_sz * 0.5, b_sz), false, tint)
				var h_sz := _motion_draw_size(htex, motion.get("housing_size_cells"), cell_px_scr)
				draw_set_transform(t_center, draw_rot, Vector2.ONE)
				draw_texture_rect(htex, Rect2(-h_sz * 0.5, h_sz), false, tint)
				draw_set_transform(Vector2.ZERO)
				return
		var draw_tex: Texture2D = turret_tex
		var scale_cells: Variant = null
		var apply_recoil_px := float(motion.get("recoil_px", 7.0)) if not motion.is_empty() else 7.0
		if mode == "barrel_recoil":
			var btex := AssetLoader.get_motion_frame(WeaponRigs.sample_recoil_frame(motion, time_since_shot))
			if btex != null:
				draw_tex = btex
				scale_cells = motion.get("turret_scale_cells")
		elif mode == "rotary_shell_spin":
			var cg_spin := float(part.get("chaingun_spin", 0.0))
			var spinning := cg_spin > 0.05 or (shot_ticks_ago >= 0 and shot_ticks_ago < 20)
			var ckey := WeaponRigs.sample_loop_frame(motion, elapsed_t, 1.0 + 4.5 * cg_spin) if spinning else str(motion.get("rest_frame", ""))
			var ctex := AssetLoader.get_motion_frame(ckey)
			if ctex != null:
				draw_tex = ctex
				scale_cells = motion.get("turret_scale_cells")
		elif mode == "beam_loop":
			var firing_beam := (shot_ticks_ago >= 0 and shot_ticks_ago < 18) or float(part.get("beam_intensity", 0.0)) > 0.05
			var lkey := WeaponRigs.sample_loop_frame(motion, elapsed_t, 1.0) if firing_beam else str(motion.get("rest_frame", ""))
			var ltex := AssetLoader.get_motion_frame(lkey)
			if ltex != null:
				draw_tex = ltex
				scale_cells = motion.get("turret_scale_cells")
		if apply_recoil_px > 0.01 and shot_ticks_ago >= 0 and shot_ticks_ago < 8:
			var rec_k := 1.0 - float(shot_ticks_ago) / 8.0
			t_center -= Vector2.from_angle(world_aim) * (cell_px_scr * (apply_recoil_px / 44.0) * rec_k)
		var t_sz := _motion_draw_size(draw_tex, scale_cells, cell_px_scr)
		draw_set_transform(t_center, draw_rot, Vector2.ONE)
		draw_texture_rect(draw_tex, Rect2(-t_sz * 0.5, t_sz), false, tint)
		draw_set_transform(Vector2.ZERO)
		if mode == "rotary_shell_spin":
			var open_t := clampf(float(part.get("chaingun_spin", 0.0)) * 2.5 + (0.75 if (shot_ticks_ago >= 0 and shot_ticks_ago < 45) else 0.0), 0.0, 1.0)
			var stex := AssetLoader.get_motion_frame(WeaponRigs.sample_shell_frame(motion, open_t))
			if stex != null:
				var hull_rot := float(ship.heading) + float(rot_q) * PI * 0.5
				var soff_a: Array = motion.get("shell_offset_cells", [0.0, -1.0])
				var soff := Vector2(float(soff_a[0]), float(soff_a[1])) * cell_px_scr
				var s_sz := _motion_draw_size(stex, motion.get("shell_size_cells"), cell_px_scr)
				draw_set_transform(_center_of(quad) + soff.rotated(hull_rot), hull_rot, Vector2.ONE)
				draw_texture_rect(stex, Rect2(-s_sz * 0.5, s_sz), false, tint)
				draw_set_transform(Vector2.ZERO)
		return

	# Fixed weapon overlays (Ion Emitter crystal, Railgun lights + sliding glow, Missile silo doodad)
	var hull_rot_f := float(ship.heading) + float(rot_q) * PI * 0.5
	var center_f := _center_of(quad)
	if mode == "fixed_overlay_loop" or mode == "silo_launch":
		var active_ov := (shot_ticks_ago >= 0 and shot_ticks_ago < 36)
		var okey := WeaponRigs.sample_loop_frame(motion, elapsed_t, 1.0) if active_ov else str(motion.get("rest_frame", ""))
		var otex := AssetLoader.get_motion_frame(okey)
		if otex != null:
			var ooff_a: Array = motion.get("overlay_offset_cells", [0.0, 0.0])
			var ooff := Vector2(float(ooff_a[0]), float(ooff_a[1])) * cell_px_scr
			var o_sz := _motion_draw_size(otex, motion.get("overlay_size_cells"), cell_px_scr)
			draw_set_transform(center_f + ooff.rotated(hull_rot_f), hull_rot_f, Vector2.ONE)
			draw_texture_rect(otex, Rect2(-o_sz * 0.5, o_sz), false, Color.WHITE if active_ov else tint)
			draw_set_transform(Vector2.ZERO)
	elif mode == "railgun_charge_slide":
		var rg_active := (shot_ticks_ago >= 0 and shot_ticks_ago < 30) or bool(part.get("overclocked", false))
		var okey_r := WeaponRigs.sample_overclock_frame(motion, elapsed_t) if (bool(part.get("overclocked", false)) and motion.has("overclock_sequence")) else (WeaponRigs.sample_loop_frame(motion, elapsed_t, 2.0) if rg_active else str(motion.get("rest_frame", "")))
		var otex_r := AssetLoader.get_motion_frame(okey_r)
		if otex_r != null:
			var roff_a: Array = motion.get("overlay_offset_cells", [0.0, -0.5])
			var roff := Vector2(float(roff_a[0]), float(roff_a[1])) * cell_px_scr
			var r_sz := _motion_draw_size(otex_r, motion.get("overlay_size_cells"), cell_px_scr)
			draw_set_transform(center_f + roff.rotated(hull_rot_f), hull_rot_f, Vector2.ONE)
			draw_texture_rect(otex_r, Rect2(-r_sz * 0.5, r_sz), false, Color.WHITE)
			draw_set_transform(Vector2.ZERO)
		if rg_active:
			var gtex := AssetLoader.get_motion_frame(str(motion.get("glow_key", "")))
			if gtex != null:
				var ys: Array = motion.get("glow_slide_y_cells", [1.1, -1.85])
				var st := clampf(time_since_shot * 3.8, 0.0, 1.0)
				var gy := lerpf(float(ys[0]), float(ys[1]), st) * cell_px_scr
				var g_sz := _motion_draw_size(gtex, motion.get("glow_size_cells"), cell_px_scr)
				draw_set_transform(center_f + Vector2(0.0, gy).rotated(hull_rot_f), hull_rot_f, Vector2.ONE)
				draw_texture_rect(gtex, Rect2(-g_sz * 0.5, g_sz), false, Color(0.75, 0.96, 1.0, 1.0 - st * 0.65))
				draw_set_transform(Vector2.ZERO)


func _draw_part_icon(ship: Dictionary, part: Dictionary, quad: PackedVector2Array, color: Color, zoom: float) -> void:
	var center := _center_of(quad)
	var dimensions := _part_screen_size(part, zoom)
	var min_dim := maxf(2.0, minf(dimensions.x, dimensions.y))
	var id := str(part.id)
	if id.contains("reactor"):
		var radius := min_dim * 0.28
		draw_arc(center, radius, 0, TAU, 24, color.lightened(0.25), maxf(1.0, min_dim * 0.06), true)
		draw_circle(center, radius * 0.42, Color("#d6fff2"))
		for angle in [0.0, PI * 0.5, PI, PI * 1.5]:
			draw_line(center + Vector2.RIGHT.rotated(angle) * radius * 1.25, center + Vector2.RIGHT.rotated(angle) * radius * 1.55, MINT, maxf(1.0, min_dim * 0.045))
	elif id.contains("laser") or id.contains("cannon") or id.contains("weapon"):
		var local_angle := float(part.get("turret_angle_local", float(part.rotation) * PI * 0.5))
		var direction := Vector2.RIGHT.rotated(float(ship.heading) + local_angle)
		var barrel := min_dim * 0.46
		draw_line(center - direction * barrel * 0.17, center + direction * barrel, color.lightened(0.26), maxf(2.0, min_dim * 0.13), true)
		draw_circle(center - direction * barrel * 0.15, maxf(1.5, min_dim * 0.1), TEXT)
	elif id.contains("control_room") or id.contains("bridge"):
		var w := min_dim * 0.55
		var window := Rect2(center - Vector2(w, w * 0.43), Vector2(w * 2, w * 0.86))
		draw_rect(window, Color("#9fdbff"), false, maxf(1.0, min_dim * 0.04))
		draw_line(window.position + Vector2(2, window.size.y * 0.68), window.end - Vector2(2, window.size.y * 0.68), TEXT, 1.0)
	elif id.contains("crew_quarters") or id.contains("bunk"):
		var bed_w := minf(dimensions.x * 0.35, min_dim * 0.28)
		var bed_h := minf(dimensions.y * 0.35, min_dim * 0.24)
		for sign in [-1.0, 1.0]:
			var bed := Rect2(center + Vector2(-bed_w * 0.55, sign * -bed_h * 0.58), Vector2(bed_w, bed_h))
			draw_rect(bed, color.lightened(0.1), true)
			draw_rect(Rect2(bed.position + Vector2(2, 2), Vector2(maxf(2.0, bed_w * 0.22), maxf(2.0, bed_h - 4))), TEXT)
	elif id.contains("armor"):
		var diagonal := min_dim * 0.2
		draw_line(center + Vector2(-diagonal, diagonal), center + Vector2(diagonal, -diagonal), color.lightened(0.2), maxf(1.0, min_dim * 0.045))
		if dimensions.x > min_dim * 1.2:
			draw_line(center + Vector2(0, -dimensions.y * 0.28), center + Vector2(0, dimensions.y * 0.28), Color(color, 0.55), 1.0)
	elif id.contains("corridor"):
		draw_circle(center, maxf(1.5, min_dim * 0.08), Color("#d5e8ea"))
		draw_line(center - Vector2(min_dim * 0.22, 0), center + Vector2(min_dim * 0.22, 0), Color(color.lightened(0.28), 0.8), maxf(1.0, min_dim * 0.035))
	elif id.contains("thruster") or id.contains("nozzle"):
		draw_line(center - Vector2.RIGHT * min_dim * 0.16, center + Vector2.RIGHT * min_dim * 0.16, color, maxf(1.0, min_dim * 0.08))


func _draw_hp_bar(quad: PackedVector2Array, hp: float, max_hp: float) -> void:
	var center := _center_of(quad)
	var dimensions := _quad_size(quad)
	if dimensions.x < 9 or dimensions.y < 8 or hp >= max_hp:
		return
	var width := minf(dimensions.x * 0.72, 24.0)
	var y := center.y + dimensions.y * 0.32
	var bar := Rect2(Vector2(center.x - width * 0.5, y), Vector2(width, maxf(1.5, minf(3.0, dimensions.y * 0.07))))
	draw_rect(bar, Color("#0b131b"))
	var ratio := clampf(hp / maxf(max_hp, 1.0), 0.0, 1.0)
	var tint := MINT if ratio > 0.55 else (AMBER if ratio > 0.25 else ENEMY)
	draw_rect(Rect2(bar.position, Vector2(width * ratio, bar.size.y)), tint)


func _draw_destroyed(quad: PackedVector2Array) -> void:
	var center := _center_of(quad)
	var span := minf(_quad_size(quad).x, _quad_size(quad).y) * 0.3
	draw_line(center - Vector2(span, span), center + Vector2(span, span), ENEMY, 1.5, true)
	draw_line(center + Vector2(span, -span), center + Vector2(-span, span), ENEMY, 1.5, true)


func _draw_thruster_plumes(ship: Dictionary, camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	for part in ship.parts.values():
		if float(part.get("hp", 0.0)) <= 0.0:
			continue
		var pid := str(part.get("id", ""))
		var trig := WeaponRigs.get_thruster_rig(pid)
		var lip_off := float(trig.get("lip_offset", 0.0))
		var oc := bool(part.get("overclocked", false))
		var boosted := bool(part.get("boost_active", false))
		var p_sz: Vector2 = trig.get("boost_plume_size" if (boosted or oc) else "plume_size", Vector2(2.6, 1.15))
		var l_sz: Vector2 = trig.get("light_size", Vector2(2.2, 1.8))
		var hot := Color(str(trig.get("hot", "#ff911c")))
		var bright := Color(str(trig.get("boost_center" if (boosted or oc) else "center", "#f7ffa0")))
		var plume_tex: Texture2D = AssetLoader.get_sprite("thruster_plume_boost" if (boosted or oc) else "thruster_plume_std")
		var glow_tex: Texture2D = AssetLoader.get_sprite("thruster_nozzle_glow")
		var puff_tex: Texture2D = AssetLoader.get_sprite("thruster_boost_puff" if (boosted or oc) else "thruster_fire_puff")
		var nozzles: Array = part.get("nozzles", [])
		if nozzles.is_empty() and float(part.get("activation", 0.0)) > 0.0:
			nozzles = [{"location_local": Vector2(part.cell) + Vector2(part.size) * 0.5,
				"direction_local": part.get("force_local", Vector2.LEFT), "activation": part.activation}]
		for ni in nozzles.size():
			var nozzle: Dictionary = nozzles[ni]
			var activation := clampf(float(nozzle.get("activation", part.get("activation", 0.0))), 0.0, 1.0)
			if activation <= 0.01:
				continue
			var direction_local: Vector2 = nozzle.get("direction_local", part.get("force_local", Vector2.LEFT))
			var exhaust_dir := (-direction_local.rotated(float(ship.heading))).normalized()
			var origin_world := _grid_world(ship, nozzle.get("location_local", Vector2(part.cell) + Vector2(part.size) * 0.5)) + exhaust_dir * lip_off
			var p0 := _world_to_screen(origin_world, camera, zoom, viewport_center)
			var flick := 0.94 + 0.08 * sin(float(battle.elapsed) * 36.0 + float(part.uid) * 1.7 + float(ni) * 2.1)
			var f_len := maxf(8.0, p_sz.x * zoom * (0.42 + 0.58 * activation) * flick)
			var f_wid := maxf(4.0, p_sz.y * zoom * (0.72 + 0.28 * activation))
			if glow_tex != null:
				var gw := maxf(6.0, l_sz.x * zoom * (0.6 + 0.4 * activation))
				var gh := maxf(5.0, l_sz.y * zoom * (0.6 + 0.4 * activation))
				draw_set_transform(p0 + exhaust_dir * (zoom * 0.22), exhaust_dir.angle(), Vector2.ONE)
				draw_texture_rect(glow_tex, Rect2(-Vector2(gw, gh) * 0.5, Vector2(gw, gh)), false, Color(1.0, 1.0, 1.0, 0.84 * activation))
				draw_set_transform(Vector2.ZERO)
			if plume_tex != null:
				draw_set_transform(p0, exhaust_dir.angle(), Vector2.ONE)
				draw_texture_rect(plume_tex, Rect2(Vector2(-f_len * 0.04, -f_wid * 0.5), Vector2(f_len, f_wid)), false, Color(1.0, 1.0, 1.0, (0.45 + 0.55 * activation)))
				draw_set_transform(Vector2.ZERO)
				if puff_tex != null:
					var cyc := fposmod(float(battle.elapsed) * 3.8 + float(part.uid) * 0.29 + float(ni) * 0.41, 1.0)
					var puff_pos := p0 + exhaust_dir * (f_len * (0.28 + 0.62 * cyc))
					var puff_sz := maxf(4.0, f_wid * (0.55 + 0.5 * cyc))
					draw_set_transform(puff_pos, exhaust_dir.angle() + cyc * 2.4, Vector2.ONE)
					draw_texture_rect(puff_tex, Rect2(-Vector2(puff_sz, puff_sz) * 0.5, Vector2(puff_sz, puff_sz)), false, Color(1.0, 1.0, 1.0, (1.0 - cyc) * 0.72 * activation))
					draw_set_transform(Vector2.ZERO)
			else:
				var p1 := p0 + exhaust_dir * f_len
				draw_line(p0, p1, Color(hot, 0.42 * activation), maxf(3.0, f_wid * 0.65), true)
				draw_line(p0, p0.lerp(p1, 0.72), hot.lightened(0.18), maxf(1.5, f_wid * 0.30), true)
				draw_line(p0, p0.lerp(p1, 0.30), bright, maxf(1.0, f_wid * 0.14), true)


func _draw_shields(ship: Dictionary, camera: Vector2, zoom: float, viewport_center: Vector2, tint: Color) -> void:
	for sid in ["cosmoteer.shield_gen_small", "cosmoteer.shield_gen_large"]:
		for uid in ship.get("ids", {}).get(sid, []):
			var part: Dictionary = ship.parts[uid]
			if float(part.get("hp", 0.0)) <= 0.0:
				continue
			if float(part.get("shield_reboot", 0.0)) > 0.0 and not part.get("shield_active", false):
				var oc := _world_to_screen(_part_world(ship, int(uid)), camera, zoom, viewport_center)
				draw_arc(oc, maxf(6.0, zoom * 2.2), 0.0, TAU, 18, Color("#8cf7ff", 0.55), 1.6, true)
				continue
			if not part.get("shield_active", false):
				continue
			var max_hp := maxf(1.0, float(part.get("shield_max_hp", 6000.0)))
			var ratio := clampf(float(part.get("shield_hp", 0.0)) / max_hp, 0.0, 1.0)
			var local_mount: Vector2 = part.get("mount_local", Vector2(part.cell) + Vector2(part.size) * 0.5)
			var center := _world_to_screen(_grid_world(ship, local_mount), camera, zoom, viewport_center)
			var radius := maxf(6.0, float(part.get("shield_radius", 7.5)) * zoom)
			var facing := float(ship.heading) + float(part.get("rest_angle", 0.0))
			var half_arc := float(part.get("shield_arc_rad", deg_to_rad(110.0))) * 0.5
			var flash := clampf(float(part.get("shield_flash", 0.0)), 0.0, 1.0)
			var glow := tint.lerp(Color.WHITE, flash * 0.7)
			var shimmer := 0.88 + 0.12 * sin(float(battle.elapsed) * 6.5 + float(uid))
			var se_tex: Texture2D = AssetLoader.get_sprite("shield_energy")
			if se_tex != null:
				var se_pos := center + Vector2.from_angle(facing) * (radius * 0.86)
				var se_sz := Vector2(radius * 0.62, radius * 1.15)
				draw_set_transform(se_pos, facing, Vector2.ONE)
				draw_texture_rect(se_tex, Rect2(-se_sz * 0.5, se_sz), false, Color(glow, (0.14 + 0.22 * ratio + 0.35 * flash) * shimmer))
				draw_set_transform(Vector2.ZERO)
			draw_arc(center, radius * 1.03, facing - half_arc, facing + half_arc, 32, Color(glow, (0.10 + 0.16 * ratio + 0.22 * flash) * shimmer), maxf(6.5, zoom * 1.25), true)
			draw_arc(center, radius, facing - half_arc, facing + half_arc, 32, Color(glow, (0.20 + 0.30 * ratio + 0.28 * flash) * shimmer), maxf(3.8, zoom * 0.75), true)
			draw_arc(center, radius, facing - half_arc, facing + half_arc, 32, Color(glow.lightened(0.25), 0.58 + 0.38 * ratio), maxf(1.8, zoom * 0.26), true)


func _draw_ion_beams(camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	var pulse := 0.86 + 0.14 * sin(float(battle.elapsed) * 26.0)
	for beam in battle.get("ion_beams"):
		var a := _world_to_screen(beam.from, camera, zoom, viewport_center)
		var b := _world_to_screen(beam.to, camera, zoom, viewport_center)
		var strength := clampf(float(beam.get("strength", 1.0)), 0.8, 3.0)
		var bkind := str(beam.get("beam_kind", "ion"))
		var seg := b - a
		var seg_len := maxf(2.0, seg.length())
		var seg_ang := seg.angle()
		var outer := Color("#ff2038")
		if bkind == "resonance":
			outer = Color("#ff4a14")
			var rb_tex: Texture2D = AssetLoader.get_sprite("resonance_beam_tex")
			if rb_tex != null:
				var r_th := maxf(6.0, zoom * 1.15 * strength)
				draw_set_transform((a + b) * 0.5, seg_ang, Vector2.ONE)
				draw_texture_rect(rb_tex, Rect2(-Vector2(seg_len * 0.5, r_th * 0.5), Vector2(seg_len, r_th)), false, Color(1.0, 0.96, 0.9, 0.92 * pulse))
				draw_set_transform(Vector2.ZERO)
		elif bkind == "mining":
			outer = Color("#ffbe3c")
			var sb_tex: Texture2D = AssetLoader.get_sprite("salvage_beam_tex")
			var lat_off := Vector2.from_angle(seg_ang + PI * 0.5) * (0.44 * zoom)
			for side_s in [-1.0, 1.0]:
				var m_a: Vector2 = a + lat_off * side_s
				var m_seg := b - m_a
				if sb_tex != null:
					var m_th := maxf(4.0, zoom * 0.58)
					draw_set_transform((m_a + b) * 0.5, m_seg.angle(), Vector2.ONE)
					draw_texture_rect(sb_tex, Rect2(-Vector2(m_seg.length() * 0.5, m_th * 0.5), Vector2(m_seg.length(), m_th)), false, Color(1.0, 0.92, 0.55, 0.92 * pulse))
					draw_set_transform(Vector2.ZERO)
				else:
					draw_line(m_a, b, Color(outer, 0.85), maxf(2.2, zoom * 0.35), true)
		elif bkind == "tractor":
			outer = Color("#59e8ff")
		elif bkind == "manipulator":
			outer = Color("#3dffaa")
			var mb_tex: Texture2D = AssetLoader.get_sprite("salvage_beam_tex")
			if mb_tex != null:
				var mb_th := maxf(4.0, zoom * 0.55)
				draw_set_transform((a + b) * 0.5, seg_ang, Vector2.ONE)
				draw_texture_rect(mb_tex, Rect2(-Vector2(seg_len * 0.5, mb_th * 0.5), Vector2(seg_len, mb_th)), false, Color("#68ffbe", 0.88 * pulse))
				draw_set_transform(Vector2.ZERO)
		if bkind != "mining":
			draw_line(a, b, Color(outer, 0.34), maxf(5.5, zoom * 1.05 * strength), true)
			draw_line(a, b, Color(outer.lightened(0.28), 0.88), maxf(2.4, zoom * 0.40 * strength), true)
			draw_line(a, b, Color.WHITE, maxf(1.2, zoom * 0.16 * strength), true)
		if bkind == "ion":
			var sp_tex: Texture2D = AssetLoader.get_sprite("ion_spikes")
			if sp_tex != null:
				var sp_r := maxf(5.5, zoom * 0.85 * strength)
				draw_set_transform(a, seg_ang, Vector2.ONE)
				draw_texture_rect(sp_tex, Rect2(-Vector2(sp_r, sp_r), Vector2(sp_r * 2.0, sp_r * 2.0)), false, Color(1.0, 0.85, 0.88, 0.9 * pulse))
				draw_set_transform(Vector2.ZERO)
		if beam.hit_kind != "miss":
			var hit_key := "resonance_hit_aura" if bkind == "resonance" else ("exp_spark" if bkind in ["mining", "manipulator"] else "ion_hit")
			var bspark: Texture2D = AssetLoader.get_sprite(hit_key)
			if bspark == null:
				bspark = AssetLoader.get_sprite("exp_spark")
			if bspark != null:
				var bsr := maxf(6.5, zoom * 1.15 * strength)
				draw_set_transform(b, float(battle.elapsed) * 8.0, Vector2.ONE)
				draw_texture_rect(bspark, Rect2(-Vector2(bsr, bsr), Vector2(bsr * 2.0, bsr * 2.0)), false, Color.WHITE if bkind == "resonance" else outer.lightened(0.42))
				draw_set_transform(Vector2.ZERO)
			else:
				draw_circle(b, maxf(3.5, zoom * 0.42 * strength), outer.lightened(0.45))


func _draw_fires(ship: Dictionary, camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	var fframe := int(floor(float(battle.elapsed) * 12.0)) % 4
	var ftex: Texture2D = AssetLoader.get_sprite("fire_%d" % fframe)
	for part in ship.parts.values():
		var f := float(part.get("fire", 0.0))
		if f <= 0.05 or float(part.get("hp", 0.0)) <= 0.0:
			continue
		var center := _world_to_screen(_part_world(ship, int(part.uid)), camera, zoom, viewport_center)
		var r := maxf(4.0, minf(part.size.x, part.size.y) * zoom * (0.45 + 0.25 * f))
		if ftex != null:
			draw_texture_rect(ftex, Rect2(center - Vector2(r, r), Vector2(r * 2.0, r * 2.0)), false, Color(1.0, 0.92, 0.78, clampf(0.55 + 0.45 * f, 0.0, 1.0)))
		else:
			draw_circle(center, r * 0.7, Color("#ff6a2b", 0.55 * f))
			draw_circle(center, r * 0.35, Color("#ffe066", 0.85 * f))


func _draw_pd_beams(camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	var pd_tex: Texture2D = AssetLoader.get_sprite("shot_pd")
	for beam in battle.get("pd_beams"):
		var a := _world_to_screen(beam.from, camera, zoom, viewport_center)
		var b := _world_to_screen(beam.to, camera, zoom, viewport_center)
		if pd_tex != null:
			var plen := maxf(6.0, a.distance_to(b))
			var pth := maxf(3.0, zoom * 0.28)
			draw_set_transform((a + b) * 0.5, (b - a).angle(), Vector2.ONE)
			draw_texture_rect(pd_tex, Rect2(-Vector2(plen * 0.5, pth * 0.5), Vector2(plen, pth)), false, Color("#fff4a8", 0.92))
			draw_set_transform(Vector2.ZERO)
		else:
			var tint := Color("#fff08c") if beam.side == "player" else Color("#ffb38f")
			draw_line(a, b, Color(tint, 0.85), maxf(1.5, zoom * 0.16), true)
		draw_circle(b, maxf(2.2, zoom * 0.2), Color.WHITE)


func _draw_projectiles(camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	var glow_tex: Texture2D = AssetLoader.get_sprite("blob_glow")
	var ring_tex: Texture2D = AssetLoader.get_sprite("railgun_ring")
	for bolt in battle.projectiles:
		var a := _world_to_screen(bolt.get("previous_pos", bolt.pos), camera, zoom, viewport_center)
		var b := _world_to_screen(bolt.pos, camera, zoom, viewport_center)
		var kind := str(bolt.get("kind", "laser"))
		var tint := MINT if bolt.side == "player" else ENEMY
		var direction := b - a
		if direction.length_squared() < 0.01:
			direction = bolt.velocity.normalized() * maxf(6.0, zoom * 1.5)
		var tip := b if a.distance_to(b) > 1.5 else b + direction
		var skey := ""
		var glow_col := Color("#ff281e", 0.38)
		var anim_odd := (int(floor(float(battle.elapsed) * 20.0)) + int(bolt.get("uid", 0))) % 2 == 1
		match kind:
			"mine":
				skey = "shot_mine"
				glow_col = Color("#ff5c66", 0.28)
			"missile":
				skey = "shot_missile_he"
				glow_col = Color("#ff9248", 0.35)
			"missile_emp":
				skey = "shot_missile_emp"
				glow_col = Color("#62d8ff", 0.38)
			"missile_nuke":
				skey = "shot_missile_nuke"
				glow_col = Color("#ffd85c", 0.42)
			"missile_thermal":
				skey = "shot_missile_thermal"
				glow_col = Color("#ff5e3a", 0.38)
			"cannon_deck", "cannon_large":
				skey = "shot_bullet_large_1" if anim_odd else "shot_bullet_large"
				glow_col = Color("#ff6a10", 0.34)
			"cannon", "flak":
				skey = "shot_bullet_med"
				glow_col = Color("#ff7818", 0.3)
			"chaingun":
				skey = "shot_chaingun"
				glow_col = Color("#ffa83d", 0.3)
			"disruptor":
				skey = "shot_disruptor"
				glow_col = Color("#d8ff24", 0.38)
			"railgun":
				skey = "shot_railgun_1" if anim_odd else "shot_railgun"
				glow_col = Color("#62e8ff", 0.48)
			"heavy_laser":
				skey = "shot_laser_large_1" if anim_odd else "shot_laser_large"
				glow_col = Color("#ff2418", 0.42)
			"laser":
				skey = "shot_laser_small_1" if anim_odd else "shot_laser_small"
				glow_col = Color("#ff281e", 0.40)
		var stex: Texture2D = AssetLoader.get_sprite(skey) if not skey.is_empty() else null
		if stex != null:
			# Cosmoteer projectile sprites are authored pointing horizontally right (+X).
			var vel_ang := Vector2(bolt.velocity).angle()
			var s_scale := clampf(zoom * 0.068, 0.24, 1.15)
			if kind == "cannon_deck" or kind == "missile_nuke":
				s_scale *= 1.32
			elif kind == "heavy_laser" or kind == "railgun":
				s_scale *= 1.12
			elif kind == "mine":
				vel_ang = float(battle.elapsed) * 3.6 + float(bolt.get("source_uid", 0))
				var prox_r := maxf(8.0, float(bolt.get("proximity", 22.0)) * zoom * 0.18)
				draw_arc(tip, prox_r, 0.0, TAU, 16, Color("#ff4757", 0.25), 1.1, true)
			if kind == "railgun" and ring_tex != null:
				var back_dir := -Vector2(bolt.velocity).normalized()
				for ri in [1, 2]:
					var rpos := tip + back_dir * (float(ri) * maxf(6.0, zoom * 1.1))
					var rsz := Vector2(maxf(4.0, zoom * (0.55 + 0.2 * float(ri))), maxf(7.5, zoom * (1.05 + 0.35 * float(ri))))
					draw_set_transform(rpos, vel_ang, Vector2.ONE)
					draw_texture_rect(ring_tex, Rect2(-rsz * 0.5, rsz), false, Color(0.65, 0.94, 1.0, 0.65 - 0.18 * float(ri)))
					draw_set_transform(Vector2.ZERO)
			var s_sz := stex.get_size() * s_scale
			if glow_tex != null:
				var g_sz := s_sz * 1.45
				draw_set_transform(tip, vel_ang, Vector2.ONE)
				draw_texture_rect(glow_tex, Rect2(-g_sz * 0.5, g_sz), false, glow_col)
				draw_set_transform(Vector2.ZERO)
			draw_set_transform(tip, vel_ang, Vector2.ONE)
			draw_texture_rect(stex, Rect2(-s_sz * 0.5, s_sz), false, Color.WHITE)
			draw_set_transform(Vector2.ZERO)
			continue
		if kind == "mine":
			var r_mine := maxf(3.6, zoom * 0.42)
			var prox_r := maxf(8.0, float(bolt.get("proximity", 22.0)) * zoom * 0.18)
			draw_arc(tip, prox_r, 0.0, TAU, 16, Color("#ff4757", 0.25), 1.1, true)
			draw_circle(tip, r_mine, Color("#2c3846"))
			draw_arc(tip, r_mine, 0.0, TAU, 12, Color("#ff6b6b", 0.9), 1.4, true)
			for s in 8:
				var ang := TAU * float(s) / 8.0
				draw_line(tip + Vector2.from_angle(ang) * r_mine * 0.8, tip + Vector2.from_angle(ang) * r_mine * 1.45, Color("#ff9f6e"), 1.2)
			draw_circle(tip, r_mine * 0.38, Color("#ff3b3b"))
		elif kind == "missile" or kind == "missile_emp" or kind == "missile_nuke" or kind == "missile_thermal":
			var back: Vector2 = tip - Vector2(bolt.velocity).normalized() * maxf(7.0, zoom * 1.4)
			var plume := Color("#a864ff", 0.65) if kind == "missile_emp" else (Color("#ff2d2d", 0.78) if kind == "missile_nuke" else (Color("#ff6e14", 0.82) if kind == "missile_thermal" else Color("#ff8a4c", 0.55)))
			draw_line(back, tip, plume, maxf(3.5, zoom * (0.75 if kind == "missile_nuke" else 0.55)), true)
			draw_line(back.lerp(tip, 0.35), tip, plume.lightened(0.35), maxf(2.0, zoom * 0.25), true)
			draw_circle(tip, maxf(2.4, zoom * (0.32 if kind == "missile_nuke" else 0.24)), Color("#fff5e6"))
		elif kind == "cannon_deck" or kind == "cannon_large":
			var sc := 1.45 if kind == "cannon_deck" else 1.15
			draw_line(a, tip, Color("#ff6414", 0.72), maxf(4.2, zoom * 0.68 * sc), true)
			draw_circle(tip, maxf(3.2, zoom * 0.34 * sc), Color("#ffcb78"))
		elif kind == "cannon":
			draw_line(a, tip, Color(AMBER, 0.6), maxf(3.5, zoom * 0.5), true)
			draw_circle(tip, maxf(2.8, zoom * 0.28), AMBER)
		elif kind == "railgun":
			var back_r: Vector2 = tip - Vector2(bolt.velocity).normalized() * maxf(14.0, zoom * 2.8)
			draw_line(back_r, tip, Color("#4dc8ff", 0.55), maxf(5.0, zoom * 0.85), true)
			draw_line(back_r.lerp(tip, 0.2), tip, Color("#d4f7ff"), maxf(2.4, zoom * 0.32), true)
			draw_circle(tip, maxf(2.8, zoom * 0.3), Color.WHITE)
		elif kind == "disruptor":
			draw_line(a, tip, Color("#c382ff", 0.65), maxf(3.8, zoom * 0.65), true)
			draw_circle(tip, maxf(2.6, zoom * 0.26), Color("#f2d9ff"))
		elif kind == "flak":
			draw_circle(tip, maxf(3.2, zoom * 0.34), Color("#ffe38a", 0.85))
			draw_arc(tip, maxf(5.0, zoom * 0.55), 0.0, TAU, 12, Color("#ffb35c", 0.65), 1.4, true)
		elif kind == "chaingun":
			draw_line(a, tip, Color("#ffb85c", 0.85), maxf(1.8, zoom * 0.24), true)
			draw_circle(tip, maxf(1.8, zoom * 0.18), Color("#fff2cc"))
		elif kind == "heavy_laser":
			var heavy := Color("#66f2ff") if bolt.side == "player" else Color("#ff6e6e")
			draw_line(a, tip, Color(heavy, 0.55), maxf(4.8, zoom * 0.82), true)
			draw_line(a, tip, heavy.lightened(0.25), maxf(2.2, zoom * 0.3), true)
			draw_circle(tip, maxf(2.4, zoom * 0.24), Color.WHITE)
		else:
			draw_line(a, tip, Color(tint, 0.52), maxf(3.0, zoom * 0.55), true)
			draw_line(a, tip, tint, maxf(1.5, zoom * 0.17), true)
			draw_circle(tip, maxf(2.0, zoom * 0.18), TEXT)


func _draw_weapon_target_overlay(camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	var tuid := int(battle.target_uid)
	if tuid < 0 or not battle.enemy.parts.has(tuid):
		return
	var target_part: Dictionary = battle.enemy.parts[tuid]
	if float(target_part.get("hp", 0.0)) <= 0.0:
		return
	var dst := _world_to_screen(_part_world(battle.enemy, tuid), camera, zoom, viewport_center)
	for wid in CombatSystems.WEAPON_IDS:
		for uid in battle.player.get("ids", {}).get(wid, []):
			var gun: Dictionary = battle.player.parts[uid]
			if float(gun.get("hp", 0.0)) <= 0.0:
				continue
			var st := str(gun.get("aim_status", "offline"))
			if st != "ready" and st != "tracking":
				continue
			var src := _world_to_screen(_grid_world(battle.player, gun.get("mount_local", Vector2(gun.cell) + Vector2(gun.size) * 0.5)), camera, zoom, viewport_center)
			var line_col := Color("#70edc6", 0.19) if st == "ready" else Color("#ffcb85", 0.12)
			draw_line(src, dst, line_col, 1.1, true)


func _draw_target(ship: Dictionary, uid: int, camera: Vector2, zoom: float, viewport_center: Vector2, color: Color) -> void:
	if uid < 0 or not ship.parts.has(uid):
		return
	var center := _world_to_screen(_part_world(ship, uid), camera, zoom, viewport_center)
	var part: Dictionary = ship.parts[uid]
	var radius := maxf(9.0, maxf(part.size.x, part.size.y) * zoom * 0.62)
	_draw_reticle(center, radius, color)


func _draw_reticle(center: Vector2, radius: float, color: Color) -> void:
	draw_arc(center, radius, 0.08, TAU * 0.42, 36, Color(color, 0.84), 1.5, true)
	draw_arc(center, radius, TAU * 0.58, TAU * 0.92, 36, Color(color, 0.84), 1.5, true)
	var gap := radius * 0.7
	draw_line(center - Vector2(gap, 0), center - Vector2(radius + 4, 0), color, 1.4)
	draw_line(center + Vector2(gap, 0), center + Vector2(radius + 4, 0), color, 1.4)
	draw_line(center - Vector2(0, gap), center - Vector2(0, radius + 4), color, 1.4)
	draw_line(center + Vector2(0, gap), center + Vector2(0, radius + 4), color, 1.4)


func _draw_heading(ship: Dictionary, camera: Vector2, zoom: float, viewport_center: Vector2, color: Color) -> void:
	var origin := _world_to_screen(ship.position, camera, zoom, viewport_center)
	var direction := Vector2.RIGHT.rotated(float(ship.heading))
	var tip := _world_to_screen(ship.position + direction * 10.0, camera, zoom, viewport_center)
	draw_line(origin, tip, color, 2.0, true)
	draw_circle(tip, 2.5, color)


func _ship_screen_bounds(ship: Dictionary, camera: Vector2, zoom: float, viewport_center: Vector2) -> Rect2:
	var bounds := _ship_world_bounds(ship)
	var a := _world_to_screen(bounds.position, camera, zoom, viewport_center)
	var b := _world_to_screen(bounds.end, camera, zoom, viewport_center)
	return Rect2(a.min(b), (b - a).abs())


func _draw_ship_name(caption: String, hull: Rect2, other_hull: Rect2, color: Color, other_label: Rect2) -> Rect2:
	var font := ThemeDB.fallback_font
	var width := maxf(48.0, font.get_string_size(caption, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x + 10.0)
	var height := 17.0
	var candidates := [
		Rect2(Vector2(hull.get_center().x - width * 0.5, hull.position.y - height - 5.0), Vector2(width, height)),
		Rect2(Vector2(hull.get_center().x - width * 0.5, hull.end.y + 5.0), Vector2(width, height)),
		Rect2(Vector2(hull.position.x - width - 5.0, hull.get_center().y - height * 0.5), Vector2(width, height)),
		Rect2(Vector2(hull.end.x + 5.0, hull.get_center().y - height * 0.5), Vector2(width, height)),
	]
	var chosen: Rect2 = candidates[0]
	for candidate in candidates:
		var inside: bool = candidate.position.x >= 2.0 and candidate.end.x <= size.x - 2.0 and candidate.position.y >= 2.0 and candidate.end.y <= size.y - 2.0
		var clear_other_label: bool = other_label.size == Vector2.ZERO or not candidate.intersects(other_label)
		if inside and not candidate.intersects(hull) and not candidate.intersects(other_hull) and clear_other_label:
			chosen = candidate
			break
	draw_rect(chosen.grow(2.0), Color("#07131d", 0.84), true)
	draw_string(font, chosen.position + Vector2(4, height - 4), caption, HORIZONTAL_ALIGNMENT_LEFT, width - 4, 12, color)
	return chosen


func _draw_tactical_inset() -> void:
	var data := _tactical_inset_data()
	if data.is_empty():
		return
	var rect: Rect2 = data.rect
	draw_rect(rect, Color("#091722", 0.97), true)
	draw_rect(rect, Color("#527080"), false, 1.0)
	var ship: Dictionary = data.ship
	var uid := int(data.uid)
	var zoom := float(data.zoom)
	var view_center: Vector2 = data.viewport_center
	var camera: Vector2 = data.camera
	_draw_ship(ship, camera, zoom, view_center, uid, true)
	_draw_shields(ship, camera, zoom, view_center, Color("#5ce1ff") if ship == battle.player else Color("#ff9e7d"))
	draw_string(ThemeDB.fallback_font, rect.position + Vector2(9, 16), "전술 확대 · 실시간 표적", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, TEXT)


func _tactical_inset_data() -> Dictionary:
	var inset_size := Vector2(minf(224.0, size.x * 0.36), minf(164.0, size.y * 0.42))
	if inset_size.x < 130 or inset_size.y < 100:
		return {}
	var rect := Rect2(size - inset_size - Vector2(14, 14), inset_size)
	var ship: Dictionary = battle.enemy
	var uid := int(battle.target_uid)
	if uid < 0 or not ship.parts.has(uid):
		ship = battle.player
		uid = int(battle.enemy_target_uid)
	var bounds := _ship_world_bounds(ship)
	var inner := rect.size - Vector2(INSET_MARGIN * 2, 34)
	var zoom := clampf(minf(inner.x / maxf(bounds.size.x, 1.0), inner.y / maxf(bounds.size.y, 1.0)), 1.5, 30.0)
	return {"rect":rect, "ship":ship, "uid":uid, "zoom":zoom, "camera":Vector2(ship.position),
		"viewport_center":rect.position + Vector2(rect.size.x * 0.5, rect.size.y * 0.56)}


func _ship_world_bounds(ship: Dictionary) -> Rect2:
	var corners: Array[Vector2] = []
	for part in ship.parts.values():
		var cell: Vector2i = part.cell
		var extent: Vector2i = part.size
		for corner in [Vector2(cell), Vector2(cell + Vector2i(extent.x, 0)), Vector2(cell + extent), Vector2(cell + Vector2i(0, extent.y))]:
			corners.append(_grid_world(ship, corner))
	if corners.is_empty():
		return Rect2(ship.position, Vector2(10, 10))
	var low := corners[0]
	var high := corners[0]
	for point in corners:
		low = low.min(point)
		high = high.max(point)
	return Rect2(low - Vector2(1.5, 1.5), high - low + Vector2(3, 3))


func _part_quad(ship: Dictionary, part: Dictionary, camera: Vector2, zoom: float, viewport_center: Vector2) -> PackedVector2Array:
	var cell: Vector2i = part.cell
	var dimensions: Vector2i = part.size
	var corners := [Vector2(cell), Vector2(cell + Vector2i(dimensions.x, 0)), Vector2(cell + dimensions), Vector2(cell + Vector2i(0, dimensions.y))]
	var points := PackedVector2Array()
	for corner in corners:
		points.append(_world_to_screen(_grid_world(ship, corner), camera, zoom, viewport_center))
	return points


func _valid_quad(quad: PackedVector2Array) -> bool:
	if quad.size() != 4:
		return false
	var twice_area := 0.0
	for index in quad.size():
		var a: Vector2 = quad[index]
		var b: Vector2 = quad[(index + 1) % quad.size()]
		if not a.is_finite() or not b.is_finite():
			return false
		twice_area += a.cross(b)
	return absf(twice_area) > 0.01


func _grid_world(ship: Dictionary, grid_point: Vector2) -> Vector2:
	if battle.has_method("grid_world"):
		return battle.grid_world(ship, grid_point)
	return ship.position + (grid_point - Vector2(ship.center_of_mass)).rotated(float(ship.heading))


func _part_world(ship: Dictionary, uid: int) -> Vector2:
	if battle.has_method("part_world"):
		return battle.part_world(ship, uid)
	var part: Dictionary = ship.parts[uid]
	return _grid_world(ship, Vector2(part.cell) + Vector2(part.size) * 0.5)


func _world_to_screen(world: Vector2, camera: Vector2, zoom: float, viewport_center: Vector2) -> Vector2:
	return viewport_center + (world - camera) * zoom


func _grid_pitch(zoom: float) -> float:
	return maxf(20.0, ceilf(80.0 / maxf(zoom, 0.001) / 20.0) * 20.0)


func _part_screen_size(part: Dictionary, zoom: float) -> Vector2:
	return Vector2(part.size) * zoom


func _center_of(quad: PackedVector2Array) -> Vector2:
	var center := Vector2.ZERO
	for point in quad:
		center += point
	return center / maxf(float(quad.size()), 1.0)


func _quad_size(quad: PackedVector2Array) -> Vector2:
	var low := quad[0]
	var high := quad[0]
	for point in quad:
		low = low.min(point)
		high = high.max(point)
	return high - low


func _draw_effects(camera: Vector2, zoom: float, viewport_center: Vector2) -> void:
	var now := float(battle.elapsed)
	for ev in battle.events:
		if not ev.has("pos"):
			continue
		var age := now - float(ev.get("time", 0.0))
		if age < 0.0 or age > 0.45:
			continue
		var t := clampf(age / 0.45, 0.0, 1.0)
		var alpha := 1.0 - t
		var pos := _world_to_screen(Vector2(ev.pos), camera, zoom, viewport_center)
		var kind := str(ev.get("kind", ""))
		if kind == "destroyed":
			var r := maxf(8.0, (2.5 + 8.5 * t) * zoom)
			var eframe := clampi(int(floor(t * 4.0)), 0, 3)
			var etex: Texture2D = AssetLoader.get_sprite("exp_big_%d" % eframe)
			if etex == null:
				etex = AssetLoader.get_sprite("exp_big")
			if etex != null:
				draw_texture_rect(etex, Rect2(pos - Vector2(r, r), Vector2(r * 2.0, r * 2.0)), false, Color(1.0, 0.94, 0.85, alpha * 0.95))
			else:
				draw_circle(pos, r * 0.45, Color("#ffae52", alpha * 0.55))
				draw_arc(pos, r, 0.0, TAU, 24, Color("#ff7354", alpha * 0.9), maxf(2.0, zoom * 0.35), true)
			var sw_tex: Texture2D = AssetLoader.get_sprite("reactor_shockwave")
			if sw_tex != null:
				var sw_r := r * (0.85 + 0.55 * t)
				draw_texture_rect(sw_tex, Rect2(pos - Vector2(sw_r, sw_r), Vector2(sw_r * 2.0, sw_r * 2.0)), false, Color(1.0, 0.82, 0.56, alpha * 0.65))
			for di in 4:
				var dtex: Texture2D = AssetLoader.get_sprite("debris_%d" % di)
				if dtex == null:
					dtex = AssetLoader.get_sprite("debris")
				if dtex == null:
					break
				var dsz := maxf(5.0, zoom * 0.95)
				var dang := float(int(ev.get("uid", 1)) * 17 + di * 90) * 0.01745 + t * 1.4
				var dpos := pos + Vector2.from_angle(dang) * (r * (0.55 + 0.65 * t))
				draw_set_transform(dpos, dang * 2.4, Vector2.ONE)
				draw_texture_rect(dtex, Rect2(-Vector2(dsz, dsz) * 0.5, Vector2(dsz, dsz)), false, Color(0.88, 0.85, 0.80, alpha * 0.88))
			draw_set_transform(Vector2.ZERO)
		elif kind == "shield_down":
			var r := maxf(10.0, (4.0 + 10.0 * t) * zoom)
			var sw_sd: Texture2D = AssetLoader.get_sprite("shockwave")
			if sw_sd != null:
				draw_texture_rect(sw_sd, Rect2(pos - Vector2(r, r), Vector2(r * 2.0, r * 2.0)), false, Color("#7ef2ff", alpha * 0.85))
			draw_arc(pos, r, 0.0, TAU, 28, Color("#7ef2ff", alpha * 0.95), maxf(2.4, zoom * 0.4), true)
		elif kind == "shield_hit":
			var r := maxf(5.0, (1.5 + 4.5 * t) * zoom)
			var sw_sh: Texture2D = AssetLoader.get_sprite("shockwave")
			if sw_sh != null:
				draw_texture_rect(sw_sh, Rect2(pos - Vector2(r, r), Vector2(r * 2.0, r * 2.0)), false, Color("#9af7ff", alpha * 0.68))
			draw_arc(pos, r, 0.0, TAU, 18, Color("#9af7ff", alpha * 0.9), maxf(1.6, zoom * 0.24), true)
		elif kind == "intercept":
			var r := maxf(4.0, (1.2 + 3.8 * t) * zoom)
			draw_circle(pos, r * 0.4, Color(Color.WHITE, alpha * 0.85))
			draw_arc(pos, r, 0.0, TAU, 14, Color("#8cf7ff", alpha * 0.8), 1.4, true)
		elif kind == "blast":
			var br := maxf(8.0, float(ev.get("radius", 3.5)) * zoom * (0.4 + 0.75 * t))
			var bk := str(ev.get("blast_kind", "he"))
			var bframe := clampi(int(floor(t * 4.0)), 0, 3)
			var is_huge := bk == "nuke" or bk == "meltdown"
			var btex: Texture2D = AssetLoader.get_sprite(("exp_big_%d" if is_huge else "exp_med_%d") % bframe)
			if btex == null:
				btex = AssetLoader.get_sprite("exp_big" if is_huge else "exp_med")
			if btex != null:
				var btint := Color("#7affc8", alpha * 0.96) if bk == "meltdown" else (Color("#c48cff", alpha * 0.92) if bk == "emp" else (Color("#ff9966", alpha * 0.95) if bk == "nuke" else Color(1.0, 0.92, 0.78, alpha * 0.92)))
				draw_texture_rect(btex, Rect2(pos - Vector2(br, br), Vector2(br * 2.0, br * 2.0)), false, btint)
			if bk == "meltdown" and t < 0.45:
				draw_circle(pos, br * (0.55 - t * 0.8), Color("#eafff6", (1.0 - t / 0.45) * 0.85))
			var sw_b: Texture2D = AssetLoader.get_sprite("reactor_shockwave" if is_huge else "shockwave")
			if sw_b != null:
				var bsw_c := Color("#88ffcf", alpha * 0.9) if bk == "meltdown" else (Color("#d8b4ff", alpha * 0.78) if bk == "emp" else (Color("#ffec80", alpha * 0.82) if bk == "nuke" else Color("#ffd166", alpha * 0.68)))
				draw_texture_rect(sw_b, Rect2(pos - Vector2(br * 1.25, br * 1.25), Vector2(br * 2.5, br * 2.5)), false, bsw_c)
			var ring_c := Color("#9dffdc", alpha * 0.95) if bk == "meltdown" else (Color("#d8b4ff", alpha * 0.92) if bk == "emp" else (Color("#ffec80", alpha * 0.95) if bk == "nuke" else Color("#ffd166", alpha * 0.9)))
			draw_arc(pos, br, 0.0, TAU, 24, ring_c, maxf(2.0, zoom * 0.32), true)
		elif kind == "hit":
			var r := maxf(4.5, (1.2 + 3.4 * t) * zoom)
			var wk := str(ev.get("weapon_kind", "laser"))
			var hkey := "hit_laser_small"
			match wk:
				"heavy_laser": hkey = "hit_laser_large"
				"cannon": hkey = "hit_cannon_med"
				"cannon_large", "cannon_deck": hkey = "hit_cannon_large"
				"railgun": hkey = "hit_railgun"
				"chaingun": hkey = "hit_chaingun"
				"disruptor", "missile_emp": hkey = "disruptor_lightning"
				"missile_nuke": hkey = "hit_missile_nuke"
				"missile", "mine": hkey = "hit_missile_he"
				"missile_thermal": hkey = "resonance_hit_aura"
			var stex_h: Texture2D = AssetLoader.get_sprite(hkey)
			if stex_h == null:
				stex_h = AssetLoader.get_sprite("exp_spark")
			if stex_h != null:
				draw_texture_rect(stex_h, Rect2(pos - Vector2(r * 1.35, r * 1.35), Vector2(r * 2.7, r * 2.7)), false, Color(1.0, 1.0, 1.0, alpha * 0.95))
			else:
				draw_arc(pos, r, 0.0, TAU, 14, Color("#ffd180", alpha * 0.8), 1.5, true)
	# Authentic Cosmoteer directional barrel-tip muzzle flash on recent weapon shots
	for ev in battle.events:
		if str(ev.get("kind", "")) != "shot":
			continue
		var age_s := now - float(ev.get("time", 0.0))
		if age_s < 0.0 or age_s > 0.13:
			continue
		var side_ship: Dictionary = battle.player if ev.get("side") == "player" else battle.enemy
		var suid := int(ev.get("uid", -1))
		if not side_ship.get("parts", {}).has(suid):
			continue
		var p_gun: Dictionary = side_ship.parts[suid]
		var wid := str(ev.get("weapon_id", p_gun.get("id", "")))
		var wh := str(ev.get("warhead", ""))
		var rig := WeaponRigs.get_rig(wid, wh)
		var m_world: Vector2 = Vector2(ev.pos) if ev.has("pos") else _grid_world(side_ship, p_gun.get("mount_local", Vector2(p_gun.cell) + Vector2(p_gun.size) * 0.5))
		var m_ang: float = float(ev.get("muzzle_angle", float(side_ship.heading) + float(p_gun.get("turret_angle_local", 0.0))))
		var m_scr := _world_to_screen(m_world, camera, zoom, viewport_center)
		var ma := 1.0 - age_s / 0.13
		var m_tex: Texture2D = AssetLoader.get_sprite(str(rig.get("muzzle_sprite", "muzzle_cannon")))
		var m_cells: Vector2 = rig.get("muzzle_size", Vector2(1.4, 1.1))
		if m_tex != null:
			var m_draw := Vector2(maxf(5.0, m_cells.x * zoom * (0.7 + 0.4 * ma)), maxf(4.0, m_cells.y * zoom * (0.7 + 0.4 * ma)))
			var m_center := m_scr + Vector2.from_angle(m_ang) * (m_draw.x * 0.24)
			draw_set_transform(m_center, m_ang, Vector2.ONE)
			draw_texture_rect(m_tex, Rect2(-m_draw * 0.5, m_draw), false, Color(1.0, 1.0, 1.0, ma * 0.95))
			draw_set_transform(Vector2.ZERO)
		else:
			var mr := maxf(4.0, zoom * 0.85 * ma)
			draw_circle(m_scr, mr * 0.55, Color("#fff2b2", ma * 0.8))


func _part_color(id: String) -> Color:
	if id == "cosmoteer.shield_gen_small" or id == "cosmoteer.shield_gen_large":
		return Color("#5ce1ff")
	if id == "cosmoteer.ion_beam_emitter" or id == "cosmoteer.ion_beam_prism":
		return Color("#ff5ea8")
	if id == "cosmoteer.flak_cannon_large":
		return Color("#e8c86e")
	if id.contains("chaingun"):
		return Color("#f09a4b")
	if id.contains("railgun"):
		return Color("#4dc8ff")
	if id == "cosmoteer.disruptor":
		return Color("#c382ff")
	if id == "cosmoteer.fire_extinguisher":
		return Color("#ff6b57")
	if id == "cosmoteer.missile_launcher":
		return Color("#ff8a5c")
	if id == "cosmoteer.point_defense":
		return Color("#6ef2d6")
	if id == "cosmoteer.laser_blaster_large":
		return Color("#78e4ff")
	if id == "cosmoteer.cannon_med":
		return Color("#f0ad58")
	if id.contains("reactor"):
		return Color("#5de0bd")
	if id.contains("crew_quarters") or id.contains("bunk"):
		return Color("#66aee7")
	if id.contains("laser") or id.contains("cannon") or id.contains("weapon"):
		return Color("#ffc06e")
	if id.contains("control_room") or id.contains("bridge"):
		return Color("#a898ff")
	if id.contains("armor") or id.contains("structure"):
		return Color("#9daeb9")
	if id == "cosmoteer.lab_engine_room":
		return Color("#dfc16f")
	if id.ends_with("thruster_boost"):
		return Color("#ff986e")
	if id.contains("thruster_rocket"):
		return Color("#ad9cf4") if not id.ends_with("battery") else Color("#82c7a0")
	if id.contains("thruster"):
		return Color("#76d8ff")
	return Color("#55798b")


func _gui_input(event: InputEvent) -> void:
	if battle == null:
		return
	if event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP and event.pressed:
			manual_camera = true
			_zoom = clampf(_zoom * 1.18, 0.08, 24.0)
			queue_redraw()
			accept_event()
			return
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN and event.pressed:
			manual_camera = true
			_zoom = clampf(_zoom / 1.18, 0.08, 24.0)
			queue_redraw()
			accept_event()
			return
		elif event.button_index in [MOUSE_BUTTON_RIGHT, MOUSE_BUTTON_MIDDLE]:
			_dragging = event.pressed
			_drag_last = event.position
			if _dragging:
				manual_camera = true
			accept_event()
			return
		if event.button_index != MOUSE_BUTTON_LEFT or not event.pressed:
			return
	elif event is InputEventMouseMotion and _dragging:
		var delta_px: Vector2 = event.position - _drag_last
		_drag_last = event.position
		_camera_center -= delta_px / maxf(_zoom, 0.05)
		queue_redraw()
		accept_event()
		return
	else:
		return
	var inset := _tactical_inset_data()
	if not inset.is_empty() and inset.rect.has_point(event.position):
		var inset_world: Vector2 = inset.camera + (event.position - inset.viewport_center) / float(inset.zoom)
		if inset.ship == battle.enemy:
			for target_part in battle.enemy.parts.values():
				if _contains_world_point(battle.enemy, target_part, inset_world):
					target_selected.emit(int(target_part.uid))
					break
		accept_event()
		return
	var world: Vector2 = _camera_center + (event.position - size * 0.5) / maxf(_zoom, 0.001)
	for part in battle.enemy.parts.values():
		if _contains_world_point(battle.enemy, part, world):
			target_selected.emit(int(part.uid))
			accept_event()
			return


func _contains_world_point(ship: Dictionary, part: Dictionary, world_point: Vector2) -> bool:
	var local: Vector2 = (world_point - ship.position).rotated(-float(ship.heading)) + Vector2(ship.center_of_mass)
	var cell: Vector2i = part.cell
	var dims: Vector2i = part.size
	return local.x >= cell.x and local.x <= cell.x + dims.x and local.y >= cell.y and local.y <= cell.y + dims.y
