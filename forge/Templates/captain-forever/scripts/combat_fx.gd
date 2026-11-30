class_name CombatFxLayer
extends Node2D

## 코스모티어 원작 전투 이펙트 레이어:
## - 원작 머즐 플래시 스프라이트(muzzle_*) + weapon_muzzle_flash.gdshader GPU 셰이더
## - 원작 피격 폭발 스프라이트(hit_*, exp_*, disruptor_lightning, resonance_hit_aura, blob_glow)
## - 레일건 동심원 충격파 링(railgun_ring) & 체인건 황동 탄피 배출(chaingun_casing)
## - 방어막 파문(Shield Ripple), 유폭 폭발, 플로팅 데미지/회수 텍스트.

const MUZZLE_SHADER_PATH := "res://assets/shaders/weapon_muzzle_flash.gdshader"

var flashes: Array[Dictionary] = []
var hit_sprites: Array[Dictionary] = []
var rail_rings: Array[Dictionary] = []
var casings: Array[Dictionary] = []
var sparks: Array[Dictionary] = []
var ripples: Array[Dictionary] = []
var popups: Array[Dictionary] = []
var _muzzle_shader: Shader = null
var _muzzle_nodes: Array[Sprite2D] = []
var _muzzle_node_cursor := 0

func _ready() -> void:
	if ResourceLoader.exists(MUZZLE_SHADER_PATH):
		_muzzle_shader = load(MUZZLE_SHADER_PATH) as Shader
	# GPU 셰이더 머즐 플래시 풀 (웹/데스크톱 저부하 12슬롯, 1x1 화이트 텍스처로 UV 0..1 보장)
	if _muzzle_shader != null:
		var wimg := Image.create(1, 1, false, Image.FORMAT_RGBA8)
		wimg.fill(Color.WHITE)
		var wtex := ImageTexture.create_from_image(wimg)
		for _i in 12:
			var sp := Sprite2D.new()
			sp.texture = wtex
			sp.centered = false
			sp.offset = Vector2(0.0, -0.5)
			sp.visible = false
			var mat := ShaderMaterial.new()
			mat.shader = _muzzle_shader
			sp.material = mat
			add_child(sp)
			_muzzle_nodes.append(sp)

func spawn_muzzle(pos: Vector2, dir: Vector2, color: Color, scale_mult: float = 1.0, muzzle_sprite: String = "", muzzle_size_cells: Vector2 = Vector2(1.4, 1.2)) -> void:
	if flashes.size() >= 64:
		flashes.pop_front()
	var n_dir := dir.normalized() if dir.length_squared() > 0.001 else Vector2.RIGHT
	flashes.append({
		"pos": pos,
		"dir": n_dir,
		"color": color,
		"scale": scale_mult,
		"sprite": muzzle_sprite,
		"size_px": Vector2(clampf(muzzle_size_cells.x * 24.0 * scale_mult, 18.0, 74.0), clampf(muzzle_size_cells.y * 24.0 * scale_mult, 14.0, 68.0)),
		"t": 0.0,
		"dur": 0.13,
	})
	# GPU 머즐 플래시 셰이더 노드 활성화
	if not _muzzle_nodes.is_empty():
		var sp: Sprite2D = _muzzle_nodes[_muzzle_node_cursor]
		_muzzle_node_cursor = (_muzzle_node_cursor + 1) % _muzzle_nodes.size()
		sp.global_position = pos - n_dir * 4.0
		sp.rotation = n_dir.angle()
		var len_px := clampf(maxf(muzzle_size_cells.x, muzzle_size_cells.y) * 28.0 * scale_mult, 26.0, 82.0)
		var h_px := clampf(minf(muzzle_size_cells.x, muzzle_size_cells.y) * 24.0 * scale_mult, 20.0, 62.0)
		sp.scale = Vector2(len_px, h_px)
		sp.visible = true
		sp.set_meta("age", 0.0)
		sp.set_meta("dur", 0.13)
		var mat := sp.material as ShaderMaterial
		if mat != null:
			mat.set_shader_parameter("flash_color", color)
			mat.set_shader_parameter("intensity", 1.35)
			mat.set_shader_parameter("flash_progress", 0.0)

func spawn_muzzle_for_shot(shot: Dictionary, fallback_dir: Vector2) -> void:
	var kind := str(shot.get("kind", "laser"))
	var rig := CosmoteerWeaponRigs.get_rig(kind)
	var m_pos: Vector2 = shot.get("position", Vector2.ZERO)
	var m_dir: Vector2 = shot.get("fire_dir", fallback_dir)
	if m_dir.length_squared() < 0.001:
		m_dir = fallback_dir
	var m_col: Color = Color(str(rig.get("glow", ""))) if not rig.is_empty() and not str(rig.get("glow", "")).is_empty() else shot.get("color", Color.WHITE)
	var m_sprite := str(shot.get("muzzle_sprite", rig.get("muzzle_sprite", "")))
	var m_sz: Vector2 = rig.get("muzzle_size", Vector2(1.4, 1.2)) as Vector2 if not rig.is_empty() else Vector2(1.3, 1.1)
	spawn_muzzle(m_pos, m_dir, m_col, 1.0, m_sprite, m_sz)
	var trail_k := str(rig.get("trail", ""))
	if kind == "cosmo_chaingun" or trail_k == "chaingun_casings":
		var bidx := int(shot.get("barrel_idx", 0))
		spawn_casing(m_pos - m_dir.normalized() * 14.0, m_dir, 1.0 if bidx % 2 == 0 else -1.0)
	elif kind == "railgun" or trail_k == "railgun_rings":
		spawn_railgun_ring(m_pos + m_dir.normalized() * 10.0, m_dir)

func spawn_railgun_ring(pos: Vector2, dir: Vector2) -> void:
	if rail_rings.size() >= 28:
		rail_rings.pop_front()
	rail_rings.append({
		"pos": pos,
		"angle": dir.angle() if dir.length_squared() > 0.001 else 0.0,
		"t": 0.0,
		"dur": 0.28,
	})

func spawn_casing(pos: Vector2, dir: Vector2, side_sign: float = 1.0) -> void:
	if casings.size() >= 40:
		casings.pop_front()
	var n_dir := dir.normalized() if dir.length_squared() > 0.001 else Vector2.RIGHT
	var lat := n_dir.orthogonal() * side_sign
	casings.append({
		"pos": pos,
		"vel": lat * randf_range(55.0, 95.0) - n_dir * randf_range(16.0, 38.0),
		"rot": randf() * TAU,
		"spin": randf_range(-16.0, 16.0),
		"t": 0.0,
		"dur": 0.55,
	})

func spawn_hit(pos: Vector2, normal_vel: Vector2, color: Color, shield_hit: bool = false, damage: float = 0.0, hit_sprite: String = "") -> void:
	var base_ang := (-normal_vel).angle() if normal_vel.length_squared() > 1.0 else 0.0
	if not hit_sprite.is_empty():
		if hit_sprites.size() >= 48:
			hit_sprites.pop_front()
		var base_sz := 44.0 if ("large" in hit_sprite or "nuke" in hit_sprite or "railgun" in hit_sprite) else 32.0
		hit_sprites.append({
			"pos": pos,
			"sprite": hit_sprite,
			"angle": base_ang,
			"color": Color("66eeff") if shield_hit else Color.WHITE,
			"size": base_sz,
			"t": 0.0,
			"dur": 0.22,
		})
	var count := 7 if not shield_hit else 10
	for i in count:
		if sparks.size() >= 160:
			sparks.pop_front()
		var spread := (float(i) / float(maxi(1, count - 1)) - 0.5) * 1.9
		var spd := 95.0 + float((i * 37) % 130)
		sparks.append({
			"pos": pos,
			"vel": Vector2.from_angle(base_ang + spread) * spd,
			"color": Color("66eeff") if shield_hit else color,
			"t": 0.0,
			"dur": 0.24 + float(i % 3) * 0.06,
		})
	if ripples.size() >= 32:
		ripples.pop_front()
	ripples.append({
		"pos": pos,
		"color": Color("56ecff") if shield_hit else color,
		"max_r": 32.0 if shield_hit else 22.0,
		"width": 2.4 if shield_hit else 2.0,
		"t": 0.0,
		"dur": 0.26 if shield_hit else 0.18,
	})
	if damage >= 1.0:
		spawn_popup(pos + Vector2(0.0, -14.0), "-%.0f" % damage, Color("7ef9ff") if shield_hit else Color("ff9e7d"))

func spawn_volatile_blast(pos: Vector2, kind: String, damage: float) -> void:
	var blast_col: Color = Color("ff8c42") if kind != "battery" else Color("55f4ff")
	if hit_sprites.size() < 48:
		hit_sprites.append({
			"pos": pos,
			"sprite": "hit_missile_nuke" if kind != "battery" else "disruptor_lightning",
			"angle": randf() * TAU,
			"color": Color.WHITE,
			"size": 76.0,
			"t": 0.0,
			"dur": 0.34,
		})
	for i in 14:
		if sparks.size() >= 160:
			sparks.pop_front()
		var ang: float = float(i) * TAU / 14.0 + float(i % 3) * 0.11
		var spd: float = 120.0 + float((i * 43) % 140)
		sparks.append({
			"pos": pos,
			"vel": Vector2.from_angle(ang) * spd,
			"color": blast_col.lightened(0.22) if i % 2 == 0 else Color("ffe082"),
			"t": 0.0,
			"dur": 0.34 + float(i % 3) * 0.07,
		})
	for ring in 2:
		if ripples.size() >= 32:
			ripples.pop_front()
		ripples.append({
			"pos": pos,
			"color": blast_col if ring == 0 else Color("ffe394"),
			"max_r": 58.0 if ring == 0 else 38.0,
			"width": 3.4 if ring == 0 else 2.0,
			"t": 0.0,
			"dur": 0.36 if ring == 0 else 0.24,
		})
	spawn_popup(pos + Vector2(0.0, -20.0), "유폭! -%.0f" % damage, Color("ffb347"))

func spawn_railgun_pierce(from_pos: Vector2, to_pos: Vector2) -> void:
	var dir: Vector2 = (to_pos - from_pos).normalized() if to_pos.distance_squared_to(from_pos) > 1.0 else Vector2.RIGHT
	spawn_muzzle(to_pos, dir, Color("62e8ff"), 1.15, "hit_railgun", Vector2(1.5, 1.5))
	spawn_railgun_ring(to_pos, dir)
	if ripples.size() >= 32:
		ripples.pop_front()
	ripples.append({
		"pos": to_pos,
		"color": Color("7ef9ff"),
		"max_r": 26.0,
		"width": 2.2,
		"t": 0.0,
		"dur": 0.20,
	})

func spawn_popup(pos: Vector2, text: String, color: Color) -> void:
	if popups.size() >= 36:
		popups.pop_front()
	popups.append({
		"pos": pos,
		"text": text,
		"color": color,
		"t": 0.0,
		"dur": 0.78,
	})

func _process(delta: float) -> void:
	var dirty := not (flashes.is_empty() and hit_sprites.is_empty() and rail_rings.is_empty() and casings.is_empty() and sparks.is_empty() and ripples.is_empty() and popups.is_empty())
	for sp in _muzzle_nodes:
		if not sp.visible:
			continue
		var age := float(sp.get_meta("age", 0.0)) + delta
		var dur := maxf(0.01, float(sp.get_meta("dur", 0.12)))
		if age >= dur:
			sp.visible = false
		else:
			sp.set_meta("age", age)
			var p := clampf(age / dur, 0.0, 1.0)
			var mat := sp.material as ShaderMaterial
			if mat != null:
				mat.set_shader_parameter("flash_progress", p)
				mat.set_shader_parameter("intensity", (1.0 - p) * 1.35)
	for i in range(flashes.size() - 1, -1, -1):
		flashes[i].t = float(flashes[i].t) + delta
		if float(flashes[i].t) >= float(flashes[i].dur):
			flashes.remove_at(i)
	for i in range(hit_sprites.size() - 1, -1, -1):
		hit_sprites[i].t = float(hit_sprites[i].t) + delta
		if float(hit_sprites[i].t) >= float(hit_sprites[i].dur):
			hit_sprites.remove_at(i)
	for i in range(rail_rings.size() - 1, -1, -1):
		rail_rings[i].t = float(rail_rings[i].t) + delta
		if float(rail_rings[i].t) >= float(rail_rings[i].dur):
			rail_rings.remove_at(i)
	for i in range(casings.size() - 1, -1, -1):
		casings[i].t = float(casings[i].t) + delta
		casings[i].pos = Vector2(casings[i].pos) + Vector2(casings[i].vel) * delta
		casings[i].vel = Vector2(casings[i].vel) * exp(-2.5 * delta)
		casings[i].rot = float(casings[i].rot) + float(casings[i].spin) * delta
		if float(casings[i].t) >= float(casings[i].dur):
			casings.remove_at(i)
	for i in range(sparks.size() - 1, -1, -1):
		sparks[i].t = float(sparks[i].t) + delta
		sparks[i].pos = Vector2(sparks[i].pos) + Vector2(sparks[i].vel) * delta
		sparks[i].vel = Vector2(sparks[i].vel) * exp(-6.0 * delta)
		if float(sparks[i].t) >= float(sparks[i].dur):
			sparks.remove_at(i)
	for i in range(ripples.size() - 1, -1, -1):
		ripples[i].t = float(ripples[i].t) + delta
		if float(ripples[i].t) >= float(ripples[i].dur):
			ripples.remove_at(i)
	for i in range(popups.size() - 1, -1, -1):
		popups[i].t = float(popups[i].t) + delta
		popups[i].pos = Vector2(popups[i].pos) + Vector2(0.0, -26.0 * delta)
		if float(popups[i].t) >= float(popups[i].dur):
			popups.remove_at(i)
	if dirty:
		queue_redraw()

func _draw() -> void:
	# 1. Authentic Cosmoteer muzzle flash sprites
	for f in flashes:
		var k := clampf(1.0 - float(f.t) / maxf(float(f.dur), 0.01), 0.0, 1.0)
		var d: Vector2 = f.dir
		var skey := str(f.get("sprite", ""))
		var mtex: Texture2D = CosmoteerAssets.get_sprite_texture(skey) if not skey.is_empty() else null
		if mtex != null:
			var sz: Vector2 = (f.get("size_px", Vector2(32, 26)) as Vector2) * (0.72 + 0.42 * k)
			draw_set_transform(Vector2(f.pos) + d * (sz.x * 0.25), d.angle(), Vector2.ONE)
			draw_texture_rect(mtex, Rect2(-sz * 0.5, sz), false, Color(1.0, 1.0, 1.0, k))
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		else:
			var r := 13.0 * float(f.scale) * k
			draw_circle(f.pos, r, Color(f.color, 0.45 * k))
			draw_line(f.pos, f.pos + d * (r * 1.9), Color.WHITE, 2.4 * k, true)

	# 2. Railgun concentric shockwave rings (railgun_ring)
	if not rail_rings.is_empty():
		var rtex: Texture2D = CosmoteerAssets.get_sprite_texture("railgun_ring")
		for rr in rail_rings:
			var k := clampf(1.0 - float(rr.t) / maxf(float(rr.dur), 0.01), 0.0, 1.0)
			var sz := Vector2(22.0, 38.0) * (1.35 - 0.38 * k)
			draw_set_transform(Vector2(rr.pos), float(rr.angle), Vector2.ONE)
			if rtex != null:
				draw_texture_rect(rtex, Rect2(-sz * 0.5, sz), false, Color(0.68, 0.96, 1.0, k * 0.92))
			else:
				draw_arc(Vector2.ZERO, sz.y * 0.45, 0.0, TAU, 18, Color(0.55, 0.95, 1.0, k * 0.85), 2.2)
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# 3. Ejecting chaingun brass casings (chaingun_casing)
	if not casings.is_empty():
		var ctex: Texture2D = CosmoteerAssets.get_sprite_texture("chaingun_casing")
		for cs in casings:
			var k := clampf(1.0 - float(cs.t) / maxf(float(cs.dur), 0.01), 0.0, 1.0)
			draw_set_transform(Vector2(cs.pos), float(cs.rot), Vector2.ONE)
			if ctex != null:
				draw_texture_rect(ctex, Rect2(Vector2(-5.5, -2.8), Vector2(11.0, 5.6)), false, Color(1.0, 0.94, 0.78, k))
			else:
				draw_rect(Rect2(Vector2(-4.0, -1.8), Vector2(8.0, 3.6)), Color(0.95, 0.78, 0.34, k), true)
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# 4. Authentic Cosmoteer hit explosion sprites (hit_*, exp_*, disruptor_lightning, resonance_hit_aura)
	for hs in hit_sprites:
		var p := clampf(float(hs.t) / maxf(float(hs.dur), 0.01), 0.0, 1.0)
		var k := 1.0 - p
		var htex: Texture2D = CosmoteerAssets.get_sprite_texture(str(hs.sprite))
		if htex != null:
			var sz_f := float(hs.size) * (0.65 + 0.65 * p)
			var hc: Color = hs.color
			draw_set_transform(Vector2(hs.pos), float(hs.angle), Vector2.ONE)
			draw_texture_rect(htex, Rect2(-Vector2.ONE * sz_f * 0.5, Vector2.ONE * sz_f), false, Color(hc.r, hc.g, hc.b, k))
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# 5. Ripples & sparks & popups
	for r in ripples:
		var p: float = float(r.t) / maxf(float(r.dur), 0.01)
		var rad: float = lerpf(6.0, float(r.max_r), p)
		var w: float = float(r.get("width", 2.0))
		draw_arc(r.pos, rad, 0.0, TAU, 28, Color(r.color, (1.0 - p) * 0.80), w, true)
	for s in sparks:
		var k := 1.0 - float(s.t) / maxf(float(s.dur), 0.01)
		var tail: Vector2 = s.pos - (s.vel as Vector2) * 0.035
		draw_line(tail, s.pos, Color(s.color, k), 2.0, true)
	var font := ThemeDB.fallback_font
	if font != null:
		for pop in popups:
			var k := clampf(1.0 - float(pop.t) / maxf(float(pop.dur), 0.01), 0.0, 1.0)
			var pos: Vector2 = pop.pos
			draw_string(font, pos + Vector2(-44.0, 1.0), str(pop.text), HORIZONTAL_ALIGNMENT_CENTER, 88.0, 13, Color(0.0, 0.0, 0.0, 0.72 * k))
			draw_string(font, pos + Vector2(-45.0, 0.0), str(pop.text), HORIZONTAL_ALIGNMENT_CENTER, 88.0, 13, Color(pop.color.r, pop.color.g, pop.color.b, k))
