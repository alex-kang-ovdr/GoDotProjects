class_name MobileSuitUnit
extends Node2D

## Google Drive 최신 Starship Mobile Suits v4 (schema 5 · Quarterview 2x · 6기체) 실전 전투 유닛.
## - 5방향 원화 + flipH 기반 8방향 상·하반신 전환
## - 무장별 독립 피벗 360° 무제한 연속 추적 + 개별 포신/무기팔 반동(4px, 0.055s/0.26s)
## - 쌍포탑 교대 사격(0->1->0->1) / 양손 대형 빔 라이플 + 등 보조 미사일 2기
## - mobile_team_color.gdshader 팀 컬러 지원

const AtlasTex = preload("res://assets/mobiles/mobile_suits_qv_2x.webp")
const TeamColorShader = preload("res://assets/shaders/mobile_team_color.gdshader")
const MobileTeamColorScript = preload("res://scripts/mobile_team_color.gd")
const CombatRuntimeScript = preload("res://scripts/combat_runtime.gd")

const META_PATH := "res://assets/mobiles/mobile_suits_runtime.json"
const DIR_ANGLES_DEG := {
	"E": 0.0, "SE": 45.0, "S": 90.0, "SW": 135.0,
	"W": 180.0, "NW": -135.0, "N": -90.0, "NE": -45.0,
}
const RECOIL_DIST_PX := 4.0
const RECOIL_KICK_SEC := 0.055
const RECOIL_RETURN_SEC := 0.26

static var _meta_cache: Dictionary = {}
static var _slot_textures: Dictionary = {} # slot_idx -> AtlasTexture

var unit_id: String = "beam_walker"
var callsign: String = "MS-01"
var unit_name: String = "건담풍 보행형"
var team: String = "player"
var display_scale: float = 1.05
var wingman_index: int = 0

var hp: float = 220.0
var max_hp: float = 220.0
var shield: float = 90.0
var max_shield: float = 90.0
var shield_regen_delay: float = 0.0
var respawn_timer: float = 0.0
var velocity: Vector2 = Vector2.ZERO
var current_dir: String = "N"
var beam_color: Color = Color("72eaff")
var main_layout: String = "two_handed_shared_gun"

var tracking_speed_deg: float = 260.0
var main_cooldown: float = 0.0
var missile_cooldown: float = 1.2
var next_barrel_idx: int = 0
var _orbit_phase: float = 0.0
var _hover_time: float = 0.0
var _aim_target_world: Vector2 = Vector2.ZERO
var _has_aim_target: bool = false
var _hit_flash: float = 0.0
var _draw_accum: float = 0.0
static var _ui_font_cache: Font = null

# 독립 무기별 회전·반동 상태 (weapon_id -> {actual: float, recoil_age: float})
var _weapon_states: Dictionary = {}

# 독립 2D 레이어 노드 (88x88 클리핑 없음)
var _visual_root: Node2D
var _lower_sprite: Sprite2D
var _body_sprite: Sprite2D
var _foreground_sprite: Sprite2D
var _weapon_nodes: Array[Dictionary] = [] # [{id, pivot_node, weapon_sprite, barrel_sprite, z_index}]
var _team_mat: ShaderMaterial

static func ensure_loaded() -> Dictionary:
	if not _meta_cache.is_empty():
		return _meta_cache
	if not FileAccess.file_exists(META_PATH):
		return {}
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(META_PATH))
	if parsed is Dictionary:
		_meta_cache = parsed
	return _meta_cache

static func available_unit_ids() -> Array[String]:
	var meta := ensure_loaded()
	var out: Array[String] = []
	for uid_v in (meta.get("unitOrder", []) as Array):
		out.append(str(uid_v))
	return out

static func _get_slot_tex(slot_idx: int) -> AtlasTexture:
	if slot_idx < 0 or AtlasTex == null:
		return null
	if _slot_textures.has(slot_idx):
		return _slot_textures[slot_idx]
	var meta := ensure_loaded()
	var cell := float(meta.get("cellPx", 176))
	var cols := int(meta.get("atlasCols", 13))
	var gx := slot_idx % cols
	var gy := int(slot_idx / cols)
	var at := AtlasTexture.new()
	at.atlas = AtlasTex
	at.region = Rect2(float(gx) * cell, float(gy) * cell, cell, cell)
	_slot_textures[slot_idx] = at
	return at

func setup(p_unit_id: String, p_callsign: String = "MS-01", p_wingman_index: int = 0, team_tint_hex: String = "") -> void:
	var meta := ensure_loaded()
	var units: Dictionary = meta.get("units", {})
	if not units.has(p_unit_id):
		p_unit_id = "beam_walker"
	unit_id = p_unit_id
	callsign = p_callsign
	wingman_index = p_wingman_index
	_orbit_phase = float(p_wingman_index) * PI + 0.55

	var u: Dictionary = units.get(unit_id, {})
	unit_name = str(u.get("name", unit_id))
	beam_color = Color(str(u.get("beamColor", "#72eaff")))
	main_layout = str(u.get("mainWeaponLayout", "two_handed_shared_gun"))

	# 기체 특성별 밸런스 (보행/중장갑/화력/기동)
	match unit_id:
		"harbor_bastion":
			max_hp = 310.0; max_shield = 130.0
		"aegis_tide":
			max_hp = 260.0; max_shield = 120.0
		"crimson_forge":
			max_hp = 240.0; max_shield = 95.0
		"laser_tracks":
			max_hp = 280.0; max_shield = 100.0
		"ivory_lancer":
			max_hp = 200.0; max_shield = 90.0
		_:
			max_hp = 240.0; max_shield = 110.0
	hp = max_hp
	shield = max_shield
	respawn_timer = 0.0
	_weapon_states.clear()
	next_barrel_idx = 0

	_ensure_visual_nodes()
	_configure_team_shader(team_tint_hex)
	_apply_direction("N")
	queue_redraw()

func _ensure_visual_nodes() -> void:
	if _visual_root != null:
		return
	z_index = 14
	_visual_root = Node2D.new()
	_visual_root.name = "VisualRoot"
	_visual_root.scale = Vector2(display_scale, display_scale)
	add_child(_visual_root)

	_team_mat = ShaderMaterial.new()
	_team_mat.shader = TeamColorShader

	_lower_sprite = _make_layer_sprite("Lower", 0)
	_body_sprite = _make_layer_sprite("Body", 1)
	_foreground_sprite = _make_layer_sprite("Foreground", 5)

func _make_layer_sprite(n: String, zi: int) -> Sprite2D:
	var sp := Sprite2D.new()
	sp.name = n
	sp.centered = true
	sp.scale = Vector2(0.5, 0.5) # 2x (176x176) -> 1x (88x88) 논리 좌표 일치!
	sp.z_index = zi
	sp.material = _team_mat
	_visual_root.add_child(sp)
	return sp

func _configure_team_shader(tint_hex: String) -> void:
	if _team_mat == null:
		return
	var cfg: Dictionary = MobileTeamColorScript.defaults(unit_id)
	var src_c := Color(str(cfg.get("source_color", "#5967c2")))
	_team_mat.set_shader_parameter("source_hue", src_c.h)
	_team_mat.set_shader_parameter("strength", float(cfg.get("strength", 0.85)))
	_team_mat.set_shader_parameter("tolerance", float(cfg.get("tolerance", 0.11)))
	if not tint_hex.is_empty():
		var tc := Color(tint_hex)
		_team_mat.set_shader_parameter("tint_enabled", true)
		_team_mat.set_shader_parameter("team_hsv", Vector3(tc.h, tc.s, tc.v))
	else:
		_team_mat.set_shader_parameter("tint_enabled", false)

func _unit_dict() -> Dictionary:
	var meta := ensure_loaded()
	return (meta.get("units", {}) as Dictionary).get(unit_id, {})

func _dir_dict(dir_name: String = "") -> Dictionary:
	var d := current_dir if dir_name.is_empty() else dir_name
	return (_unit_dict().get("directions", {}) as Dictionary).get(d, {})

func _apply_direction(dir_name: String) -> void:
	var dd := _dir_dict(dir_name)
	if dd.is_empty():
		return
	current_dir = dir_name
	var flip_h := bool(dd.get("flipH", false))

	_lower_sprite.texture = _get_slot_tex(int(dd.get("lowerSlot", -1)))
	_lower_sprite.flip_h = flip_h
	_body_sprite.texture = _get_slot_tex(int(dd.get("bodySlot", -1)))
	_body_sprite.flip_h = flip_h
	var fg_slot := int(dd.get("foregroundSlot", -1))
	_foreground_sprite.texture = _get_slot_tex(fg_slot)
	_foreground_sprite.flip_h = flip_h
	_foreground_sprite.visible = (fg_slot >= 0)

	# 무기 레이어 노드 재구성
	for wn in _weapon_nodes:
		var pn: Node2D = wn.get("pivot_node")
		if is_instance_valid(pn):
			pn.queue_free()
	_weapon_nodes.clear()

	var weapons: Array = dd.get("weapons", [])
	for w_v in weapons:
		var w: Dictionary = w_v
		var wid := str(w.get("id", "main_0"))
		var p_src: Array = w.get("pivotPx", [44.0, 44.0])
		var px := float(p_src[0])
		var py := float(p_src[1])
		# schema 5 규칙: NW/W/SW 반전 시 피벗 x를 한 번만 반전 (88 - x)
		if flip_h:
			px = 88.0 - px
		var pivot_local := Vector2(px - 44.0, py - 44.0)

		var pnode := Node2D.new()
		pnode.name = "WeaponPivot_" + wid
		pnode.position = pivot_local
		pnode.z_index = 2 + int(w.get("zIndex", 1))
		_visual_root.add_child(pnode)

		var wsp := Sprite2D.new()
		wsp.name = "WeaponSprite_" + wid
		wsp.centered = true
		wsp.scale = Vector2(0.5, 0.5)
		wsp.position = -pivot_local
		wsp.texture = _get_slot_tex(int(w.get("slot", -1)))
		wsp.flip_h = flip_h
		wsp.material = _team_mat
		pnode.add_child(wsp)

		var b_slot := int(w.get("barrelSlot", -1))
		var bsp: Sprite2D = null
		if b_slot >= 0:
			bsp = Sprite2D.new()
			bsp.name = "BarrelSprite_" + wid
			bsp.centered = true
			bsp.scale = Vector2(0.5, 0.5)
			bsp.position = -pivot_local
			bsp.texture = _get_slot_tex(b_slot)
			bsp.flip_h = flip_h
			bsp.material = _team_mat
			bsp.z_index = 1
			pnode.add_child(bsp)

		if not _weapon_states.has(wid):
			_weapon_states[wid] = {"actual": 0.0, "recoil_age": 99.0}

		var m_indices: Array = w.get("muzzleIndices", [0])
		var m_idx := int(m_indices[0]) if not m_indices.is_empty() else 0
		var main_hps: Array = dd.get("mainHardpoints", [])
		var m_px := Vector2(px, py - 24.0)
		if m_idx >= 0 and m_idx < main_hps.size():
			var hp_arr: Array = main_hps[m_idx]
			m_px = Vector2(float(hp_arr[0]), float(hp_arr[1]))
		var neutral_axis := m_px - Vector2(px, py)

		_weapon_nodes.append({
			"id": wid,
			"pivot_node": pnode,
			"weapon_sprite": wsp,
			"barrel_sprite": bsp,
			"pivot_local": pivot_local,
			"neutral_axis": neutral_axis,
			"muzzle_idx": m_idx,
			"recoil_enabled": bool(w.get("recoilEnabled", true)),
		})
	_apply_weapon_transforms()

static func nearest_octant_direction(local_vec: Vector2) -> String:
	if local_vec.length_squared() < 1.0:
		return "N"
	var ang_deg := rad_to_deg(local_vec.angle())
	var best_dir := "N"
	var best_diff := INF
	for d_k in DIR_ANGLES_DEG.keys():
		var diff := absf(wrapf(ang_deg - float(DIR_ANGLES_DEG[d_k]), -180.0, 180.0))
		if diff < best_diff:
			best_diff = diff
			best_dir = str(d_k)
	return best_dir

func face_target_and_aim(world_target: Vector2, dt: float) -> void:
	_aim_target_world = world_target
	_has_aim_target = true
	var local_t := _visual_root.to_local(world_target) if _visual_root != null else (world_target - global_position)
	var next_dir := nearest_octant_direction(local_t)
	if next_dir != current_dir:
		_apply_direction(next_dir)

	var max_step := deg_to_rad(tracking_speed_deg) * maxf(dt, 0.001)
	var moved := false
	for wn in _weapon_nodes:
		var wid := str(wn.id)
		var st: Dictionary = _weapon_states[wid]
		var piv: Vector2 = wn.pivot_local
		var axis: Vector2 = wn.neutral_axis
		if axis.length_squared() < 1.0:
			continue
		var to_t := local_t - piv
		if to_t.length_squared() < 1.0:
			continue
		var requested := axis.angle_to(to_t)
		var cur_act := float(st.actual)
		var diff := wrapf(requested - cur_act, -PI, PI)
		if absf(diff) > 0.002:
			st.actual = cur_act + clampf(diff, -max_step, max_step)
			moved = true
	if moved:
		_apply_weapon_transforms()

func _advance_recoil(dt: float) -> void:
	var dirty := false
	for wid in _weapon_states.keys():
		var st: Dictionary = _weapon_states[wid]
		var age := float(st.recoil_age)
		if age < RECOIL_KICK_SEC + RECOIL_RETURN_SEC + 0.05:
			st.recoil_age = age + dt
			dirty = true
	if dirty:
		_apply_weapon_transforms()

func _recoil_offset_px(age: float) -> float:
	if age < 0.0 or age >= RECOIL_KICK_SEC + RECOIL_RETURN_SEC:
		return 0.0
	if age <= RECOIL_KICK_SEC:
		return RECOIL_DIST_PX * (age / RECOIL_KICK_SEC)
	var ret_t := (age - RECOIL_KICK_SEC) / RECOIL_RETURN_SEC
	return RECOIL_DIST_PX * maxf(0.0, 1.0 - ret_t)

func _apply_weapon_transforms() -> void:
	for wn in _weapon_nodes:
		var wid := str(wn.id)
		var st: Dictionary = _weapon_states.get(wid, {"actual": 0.0, "recoil_age": 99.0})
		var pnode: Node2D = wn.pivot_node
		var wsp: Sprite2D = wn.weapon_sprite
		var bsp: Sprite2D = wn.barrel_sprite
		var piv: Vector2 = wn.pivot_local
		var axis: Vector2 = wn.neutral_axis
		pnode.rotation = float(st.actual)
		var rec_len := _recoil_offset_px(float(st.recoil_age)) if bool(wn.recoil_enabled) else 0.0
		var rec_vec := (-axis.normalized() * minf(rec_len, maxf(0.0, axis.length() * 0.45))) if axis.length_squared() > 1.0 else Vector2.ZERO
		if bsp != null:
			wsp.position = -piv
			bsp.position = -piv + rec_vec
		else:
			wsp.position = -piv + rec_vec

func get_weapon_world_muzzle_and_dir(weapon_idx: int) -> Dictionary:
	if _weapon_nodes.is_empty():
		return {"pos": global_position, "dir": Vector2.UP}
	var idx := posmod(weapon_idx, _weapon_nodes.size())
	var wn: Dictionary = _weapon_nodes[idx]
	var wid := str(wn.id)
	var st: Dictionary = _weapon_states.get(wid, {"actual": 0.0, "recoil_age": 99.0})
	var piv: Vector2 = wn.pivot_local
	var axis: Vector2 = wn.neutral_axis
	if axis.length_squared() < 1.0:
		return {"pos": global_position, "dir": Vector2.UP}
	var rec_len := _recoil_offset_px(float(st.recoil_age))
	var local_muzzle := piv + (axis - axis.normalized() * minf(rec_len, axis.length() * 0.45)).rotated(float(st.actual))
	var world_piv := _visual_root.to_global(piv)
	var world_muzzle := _visual_root.to_global(local_muzzle)
	var fdir := (world_muzzle - world_piv).normalized()
	return {"pos": world_muzzle, "dir": fdir if fdir.length_squared() > 0.01 else Vector2.UP, "wid": wid}

func alive() -> bool:
	return hp > 0.0 and respawn_timer <= 0.0

func take_damage(amount: float) -> void:
	if not alive():
		return
	shield_regen_delay = 3.2
	_hit_flash = 0.16
	var rem := amount
	if shield > 0.0:
		var absorbed := minf(shield, rem)
		shield -= absorbed
		rem -= absorbed
	if rem > 0.0:
		hp = maxf(0.0, hp - rem)
		if hp <= 0.0:
			respawn_timer = 12.0
			visible = false

func repair_and_redeploy(anchor_pos: Vector2) -> void:
	var was_hidden := not visible
	hp = max_hp
	shield = max_shield
	respawn_timer = 0.0
	visible = true
	if global_position.distance_to(anchor_pos) > 1200.0 or was_hidden:
		global_position = anchor_pos + Vector2(-115.0 if wingman_index % 2 == 0 else 115.0, 48.0)
	velocity = Vector2.ZERO

func fire_main_at(target_world: Vector2, world_parent: Node2D, combat_fx: CombatFxLayer, cosmo_sfx: CosmoteerSfx) -> Projectile:
	if not alive() or _weapon_nodes.is_empty() or world_parent == null:
		return null
	var idx := posmod(next_barrel_idx, _weapon_nodes.size())
	next_barrel_idx = (idx + 1) % _weapon_nodes.size()
	var m := get_weapon_world_muzzle_and_dir(idx)
	var wid := str(m.get("wid", "main_0"))
	if _weapon_states.has(wid):
		_weapon_states[wid].recoil_age = 0.0
		_apply_weapon_transforms()

	var m_pos: Vector2 = m.pos
	var shot_dir: Vector2 = (target_world - m_pos).normalized() if m_pos.distance_squared_to(target_world) > 16.0 else (m.dir as Vector2)
	var dmg := 15.0 if main_layout == "dual_independent" else 22.0
	var info := {
		"position": m_pos,
		"velocity": velocity * 0.2 + shot_dir * 860.0,
		"fire_dir": shot_dir,
		"damage": dmg,
		"color": beam_color,
		"team": team,
		"kind": "laser",
		"life": 1.45,
		"shield_mult": 1.0,
		"penetration": 2.0,
	}
	var proj := CombatRuntimeScript.spawn_projectile(world_parent, info)
	if combat_fx != null:
		combat_fx.spawn_muzzle_for_shot(info, shot_dir * 860.0)
	if cosmo_sfx != null:
		cosmo_sfx.play("shot_laser")
	return proj

func fire_aux_missiles(target_ship: ShipBody, world_parent: Node2D, combat_fx: CombatFxLayer) -> Array[Projectile]:
	var out: Array[Projectile] = []
	if not alive() or target_ship == null or not is_instance_valid(target_ship) or world_parent == null:
		return out
	var dd := _dir_dict()
	var mhps: Array = dd.get("missileHardpoints", [])
	if mhps.is_empty():
		mhps = [[32.0, 52.0], [56.0, 52.0]]
	for hp_v in mhps:
		var arr: Array = hp_v
		var local_m := Vector2(float(arr[0]) - 44.0, float(arr[1]) - 44.0)
		var w_pos := _visual_root.to_global(local_m)
		var dir := (target_ship.global_position - w_pos).normalized()
		var info := {
			"position": w_pos,
			"velocity": velocity * 0.25 + dir * 440.0,
			"damage": 16.0,
			"color": Color("ffd466"),
			"team": team,
			"kind": "mini_missile",
			"guided": true,
			"target": target_ship.global_position,
			"target_ship": target_ship,
			"turn_speed": 4.4,
			"max_range": 860.0,
			"life": 2.4,
		}
		var p := CombatRuntimeScript.spawn_projectile(world_parent, info)
		if p != null:
			out.append(p)
		if combat_fx != null:
			combat_fx.spawn_muzzle_for_shot(info, dir * 440.0)
	return out

func step_combat(
	delta: float,
	leader_ship: ShipBody,
	enemies: Array,
	preferred_target: EnemyShip,
	escort_mode: String,
	world_parent: Node2D,
	combat_fx: CombatFxLayer,
	cosmo_sfx: CosmoteerSfx
) -> void:
	_hover_time += delta
	if _hit_flash > 0.0:
		_hit_flash = maxf(0.0, _hit_flash - delta)
	if respawn_timer > 0.0:
		respawn_timer = maxf(0.0, respawn_timer - delta)
		if respawn_timer <= 0.0 and leader_ship != null and is_instance_valid(leader_ship):
			repair_and_redeploy(leader_ship.global_position)
		return
	if not alive() or leader_ship == null or not is_instance_valid(leader_ship):
		return

	main_cooldown = maxf(0.0, main_cooldown - delta)
	missile_cooldown = maxf(0.0, missile_cooldown - delta)
	if shield_regen_delay > 0.0:
		shield_regen_delay = maxf(0.0, shield_regen_delay - delta)
	elif shield < max_shield:
		shield = minf(max_shield, shield + 14.0 * delta)
	_advance_recoil(delta)

	# 타겟 선정: 플레이어 지정 타겟 우선, 없으면 1150px 이내 적대(공격 모드) 함선 우선 교전
	var target_e: EnemyShip = null
	if preferred_target != null and is_instance_valid(preferred_target) and preferred_target.alive():
		if preferred_target.global_position.distance_to(leader_ship.global_position) <= 1350.0:
			target_e = preferred_target
	if target_e == null:
		var best_d2 := 1150.0 * 1150.0
		for e_v in enemies:
			if not (e_v is EnemyShip):
				continue
			var e: EnemyShip = e_v
			if not is_instance_valid(e) or not e.alive() or not e.is_attacking_player():
				continue
			var d2 := e.global_position.distance_squared_to(leader_ship.global_position)
			if d2 < best_d2:
				best_d2 = d2
				target_e = e

	# 비행 포지션: attack 모드는 적 선회 요격, escort 모드는 모함 좌/우 측면 편대 엄호!
	_orbit_phase += delta * (1.25 if wingman_index % 2 == 0 else -1.10)
	var flank_sign := -1.0 if wingman_index % 2 == 0 else 1.0
	var fwd := Vector2.RIGHT.rotated(leader_ship.rotation + leader_ship.forward_angle_offset())
	var right_v := Vector2(-fwd.y, fwd.x)
	var escort_anchor := leader_ship.global_position + right_v * (flank_sign * (leader_ship.hull_bound_radius + 82.0)) - fwd * 22.0 + Vector2(0.0, sin(_hover_time * 3.0 + float(wingman_index)) * 8.0)

	var desired_pos := escort_anchor
	var max_spd := 360.0 if unit_id == "ivory_lancer" else (290.0 if unit_id == "harbor_bastion" else 330.0)
	if escort_mode != "escort" and target_e != null:
		var engage_r := maxf(185.0, target_e.hull_bound_radius + 125.0)
		desired_pos = target_e.global_position + Vector2.from_angle(_orbit_phase) * engage_r
	var to_goal := desired_pos - global_position
	var dist_goal := to_goal.length()
	var desired_vel := (to_goal / dist_goal) * minf(max_spd, dist_goal * 3.2) if dist_goal > 6.0 else leader_ship.linear_velocity * 0.85
	velocity = velocity.lerp(desired_vel, clampf(delta * 5.2, 0.0, 1.0))
	global_position += velocity * delta

	# 모함에서 지나치게 멀어지지 않도록 복귀 가드
	if global_position.distance_to(leader_ship.global_position) > 1550.0:
		global_position = leader_ship.global_position + (global_position - leader_ship.global_position).normalized() * 1450.0

	# 조준 및 발사
	if target_e != null:
		face_target_and_aim(target_e.global_position, delta)
		if global_position.distance_to(target_e.global_position) <= 680.0:
			if main_cooldown <= 0.0:
				main_cooldown = 0.34 if main_layout == "dual_independent" else 0.52
				fire_main_at(target_e.global_position, world_parent, combat_fx, cosmo_sfx)
			if missile_cooldown <= 0.0:
				missile_cooldown = 3.8
				fire_aux_missiles(target_e, world_parent, combat_fx)
	else:
		var look_ahead := global_position + (velocity.normalized() * 160.0 if velocity.length_squared() > 400.0 else fwd * 160.0)
		face_target_and_aim(look_ahead, delta)

	_draw_accum += delta
	if _draw_accum >= 0.05 or _hit_flash > 0.0:
		_draw_accum = 0.0
		queue_redraw()

func _draw() -> void:
	if not alive():
		return
	# 버니어 추진 글로우 + 아군 전술 링
	var pulse := 0.72 + 0.28 * sin(_hover_time * 9.0 + float(wingman_index))
	if velocity.length_squared() > 1600.0:
		var vback := -velocity.normalized()
		draw_circle(vback * 26.0, 9.0 * pulse, Color(0.42, 0.90, 1.0, 0.34))
		draw_circle(vback * 22.0, 4.5, Color(0.88, 0.98, 1.0, 0.65))
	var ring_col := Color("ff7a84") if _hit_flash > 0.0 else Color("6ef2ff")
	draw_arc(Vector2(0.0, 26.0), 26.0, 0.0, TAU, 24, Color(ring_col.r, ring_col.g, ring_col.b, 0.38), 1.6, true)

	# 미니 체력/방어막 바 + 콜사인
	var bar_w := 44.0
	var by := -52.0
	draw_rect(Rect2(-bar_w * 0.5, by, bar_w, 4.0), Color(0.04, 0.08, 0.14, 0.85), true)
	draw_rect(Rect2(-bar_w * 0.5, by, bar_w * clampf(hp / maxf(1.0, max_hp), 0.0, 1.0), 4.0), Color("5ef5a8"), true)
	if max_shield > 0.0 and shield > 0.0:
		draw_rect(Rect2(-bar_w * 0.5, by - 3.5, bar_w * clampf(shield / maxf(1.0, max_shield), 0.0, 1.0), 2.5), Color("6ef2ff"), true)
	if _ui_font_cache == null:
		_ui_font_cache = ThemeDB.fallback_font
	if _ui_font_cache != null:
		draw_string(_ui_font_cache, Vector2(-bar_w * 0.5, by - 6.0), "%s" % callsign, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("9ef6ff"))
