class_name Projectile
extends Area2D

## 코스모티어 원작 발사체/빔 스프라이트 + 궤적(Trail)·글로우·레일건 링·디스럽터 전격 연출.

var velocity := Vector2.ZERO
var life := 1.5
var tint := Color.WHITE
var guided_target := Vector2.ZERO
var guided := false
var damage := 0.0
var team := "player"
var kind := "laser"
var previous_position := Vector2.ZERO
var target_ship: Node2D
var turn_speed := 2.5
var age := 0.0
var distance_travelled := 0.0
var max_range := INF
var shield_mult := 1.0
var penetration := 0.0
var shot_sprite := ""
var shot_size_cells := Vector2(1.4, 0.7)
var hit_sprite := ""
var trail_kind := ""
var glow_color := Color.WHITE
var _next_ring_dist := 36.0
var trail: Array[Vector2] = []
var ring_marks: Array[Dictionary] = []

func setup(info: Dictionary) -> void:
	global_position = info.position
	previous_position = global_position
	velocity = info.velocity
	tint = info.color
	guided = bool(info.get("guided", false))
	guided_target = info.get("target", Vector2.ZERO)
	damage = float(info.get("damage", 0.0))
	team = str(info.get("team", "player"))
	kind = str(info.get("kind", "laser"))
	life = float(info.get("life", life))
	target_ship = info.get("target_ship", null)
	turn_speed = float(info.get("turn_speed", 2.5))
	max_range = float(info.get("max_range", INF))
	shield_mult = float(info.get("shield_mult", 1.0))
	penetration = float(info.get("penetration", 0.0))
	shot_sprite = str(info.get("shot_sprite", ""))
	hit_sprite = str(info.get("hit_sprite", ""))
	trail_kind = str(info.get("trail", ""))
	var rig := CosmoteerWeaponRigs.get_rig(kind)
	if not rig.is_empty():
		if shot_sprite.is_empty():
			shot_sprite = str(rig.get("shot_sprite", ""))
		if hit_sprite.is_empty():
			hit_sprite = str(rig.get("hit_sprite", ""))
		if trail_kind.is_empty():
			trail_kind = str(rig.get("trail", ""))
		shot_size_cells = rig.get("shot_size", Vector2(1.4, 0.7)) as Vector2
		glow_color = Color(str(rig.get("glow", "#ffffff")))
	else:
		if shot_sprite.is_empty():
			var w := Balance.weapon_spec(kind)
			shot_sprite = str(w.get("shot_sprite", ""))
		glow_color = tint
	_next_ring_dist = 32.0
	trail.clear()
	ring_marks.clear()
	trail.append(global_position)
	queue_redraw()

func advance(delta: float) -> void:
	previous_position = global_position
	age += delta
	if is_instance_valid(target_ship):
		guided_target = target_ship.global_position
	if guided:
		var speed := velocity.length()
		if kind == "mini_missile" and age >= float(Balance.WEAPONS.mini_missile.lock_seconds):
			speed = minf(float(Balance.WEAPONS.mini_missile.max_speed), speed + float(Balance.WEAPONS.mini_missile.boost) * delta)
		var desired_angle := global_position.direction_to(guided_target).angle()
		velocity = Vector2.RIGHT.rotated(rotate_toward(velocity.angle(), desired_angle, turn_speed * delta)) * speed
	global_position += velocity * delta
	distance_travelled += velocity.length() * delta
	life -= delta
	if distance_travelled >= max_range:
		life = 0.0
	trail.push_front(global_position)
	var max_pts := 11 if guided else (8 if (kind == "railgun" or trail_kind == "railgun_rings") else 5)
	while trail.size() > max_pts:
		trail.pop_back()
	if (kind == "railgun" or trail_kind == "railgun_rings") and distance_travelled >= _next_ring_dist:
		_next_ring_dist += 52.0
		ring_marks.append({"pos": global_position, "age": 0.0, "dur": 0.24})
	for i in range(ring_marks.size() - 1, -1, -1):
		ring_marks[i].age = float(ring_marks[i].age) + delta
		if float(ring_marks[i].age) >= float(ring_marks[i].dur):
			ring_marks.remove_at(i)
	queue_redraw()

func _draw() -> void:
	var dir := velocity.normalized() if velocity.length_squared() > 1.0 else Vector2.RIGHT
	var perp := Vector2(-dir.y, dir.x)
	var ang := dir.angle()

	# 1. Weapon-specific trail (smoke / plasma / railgun concentric rings / missile plume)
	if trail.size() >= 2:
		var tcol := glow_color if trail_kind != "cannon_smoke" else Color("a8b4c4")
		for i in range(trail.size() - 1):
			var a := trail[i] - global_position
			var b := trail[i + 1] - global_position
			var ratio := 1.0 - float(i) / float(trail.size())
			var w := (5.8 if kind == "railgun" else (4.4 if guided else (2.4 if trail_kind == "chaingun_casings" else 3.4))) * ratio
			draw_line(a, b, Color(tcol.r, tcol.g, tcol.b, (0.34 if trail_kind == "cannon_smoke" else 0.56) * ratio), maxf(1.2, w), true)

	# Railgun concentric shockwave rings along path (원작 railgun_ring 스프라이트)
	if not ring_marks.is_empty():
		var rtex: Texture2D = CosmoteerAssets.get_sprite_texture("railgun_ring")
		for rm in ring_marks:
			var p_rel := Vector2(rm.pos) - global_position
			var k := 1.0 - clampf(float(rm.age) / maxf(float(rm.dur), 0.01), 0.0, 1.0)
			var r_sz := Vector2(18.0, 28.0) * (1.25 - 0.35 * k)
			draw_set_transform(p_rel, ang, Vector2.ONE)
			if rtex != null:
				draw_texture_rect(rtex, Rect2(-r_sz * 0.5, r_sz), false, Color(0.75, 0.96, 1.0, 0.85 * k))
			else:
				draw_arc(Vector2.ZERO, r_sz.y * 0.4, 0.0, TAU, 16, Color(0.55, 0.94, 1.0, 0.78 * k), 2.0)
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# 2. Soft additive-like glow halo behind energy shots (원작 blob_glow)
	if trail_kind in ["laser_glow", "disruptor_arc", "ion_beam", "resonance_beam", "railgun_rings", "missile_plume"]:
		var gtex: Texture2D = CosmoteerAssets.get_sprite_texture("blob_glow")
		if gtex != null:
			var g_rad := clampf(maxf(shot_size_cells.x, shot_size_cells.y) * 16.0, 18.0, 42.0)
			draw_texture_rect(gtex, Rect2(-Vector2.ONE * g_rad * 0.5, Vector2.ONE * g_rad), false, Color(glow_color.r, glow_color.g, glow_color.b, 0.44))

	# 3. Authentic Cosmoteer projectile sprite
	if not shot_sprite.is_empty():
		var stex: Texture2D = CosmoteerAssets.get_sprite_texture(shot_sprite)
		if stex != null:
			var cell_scale := 18.5
			var psize := Vector2(
				clampf(shot_size_cells.x * cell_scale, 12.0, 48.0),
				clampf(shot_size_cells.y * cell_scale, 6.0, 32.0)
			)
			draw_set_transform(Vector2.ZERO, ang, Vector2.ONE)
			if guided:
				# Missile exhaust flare behind tail
				draw_circle(Vector2(-psize.x * 0.52, 0.0), 5.8 + 1.4 * sin(age * 42.0), Color(1.0, 0.62, 0.22, 0.68))
				draw_circle(Vector2(-psize.x * 0.50, 0.0), 3.0, Color.WHITE)
			draw_texture_rect(stex, Rect2(-psize * 0.5, psize), false, Color.WHITE)
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
			return

	# 4. Procedural fallback
	if guided:
		var nose := dir * 9.0
		var tail_l := -dir * 7.0 + perp * 4.2
		var tail_r := -dir * 7.0 - perp * 4.2
		draw_circle(-dir * 8.5, 5.5, Color(1.0, 0.58, 0.20, 0.55))
		draw_colored_polygon(PackedVector2Array([nose, tail_l, tail_r]), tint.lightened(0.25))
		draw_polyline(PackedVector2Array([nose, tail_l, tail_r, nose]), Color.WHITE, 1.2, true)
	elif kind == "railgun":
		draw_line(-dir * 16.0, dir * 12.0, Color(tint, 0.36), 9.0, true)
		draw_line(-dir * 13.0, dir * 10.0, tint, 4.0, true)
		draw_line(-dir * 8.0, dir * 9.0, Color.WHITE, 2.0, true)
	else:
		draw_circle(Vector2.ZERO, 9.0, Color(tint, 0.18))
		draw_line(-dir * 9.0, dir * 7.0, tint, 4.6, true)
		draw_line(-dir * 5.0, dir * 6.0, Color.WHITE, 2.0, true)
