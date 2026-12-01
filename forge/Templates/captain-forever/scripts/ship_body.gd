class_name ShipBody
extends RigidBody2D

const ShipModelScript = preload("res://scripts/ship_model.gd")
const BalanceData = preload("res://scripts/balance.gd")
const VisualData = preload("res://scripts/visual_tuning.gd")
const PhysicsData = preload("res://scripts/physics_tuning.gd")
const VoxelShipRendererScript = preload("res://scripts/voxel_ship_renderer.gd")
const CosmoteerAssetsScript = preload("res://scripts/cosmoteer_assets.gd")

static var _cached_flame_texture: Texture2D
static var _cached_smoke_texture: Texture2D
static var _cached_plume_shader: Shader
static var _cached_plume_white_tex: Texture2D
static var _cached_glow_add_mat: CanvasItemMaterial

const THRUSTER_PLUME_SHADER_PATH := "res://assets/shaders/thruster_plume.gdshader"

class StaticHullLayer extends Node2D:
	var owner_ship: ShipBody
	func _draw() -> void:
		if is_instance_valid(owner_ship):
			owner_ship._draw_static_cosmoteer_hull(self)

var model: ShipModel = ShipModelScript.new()
var interior: ShipInteriorSim = null
var show_power_overlay := false
var hide_crew_in_power_overlay := false
var hide_crew_visuals := false
var build_clean_view := false
var render_view_mode := "interior" # "interior" | "exterior" | "crew_walk" | "power" | "cooling"
var shield_layers := 0
var shield_recharge_left := 0.0
var break_shake := 0.0
var break_shake_time := 0.0
var part_hit_shake: Dictionary = {} # uid -> {"amp": float, "ttl": float, "max_ttl": float} (타격 시 해당 파트만 국소 진동!)
var laser_cooldown := 0.0
var missile_cooldown := 0.0
var mini_missile_cooldown := 0.0
var heat := 0.0
var weapon_damage_bonus := 0.0
var cooling_bonus := 0.0
var missile_guidance_bonus := 0.0
var missile_range_multiplier := 1.0
var shield_layer_bonus := 0
var shield_recharge_reduction := 0.0
var turret_target := Vector2.ZERO
var allow_turret_aim_while_frozen := false
var is_player := true
var active_command_thrust := 0.0
var active_exhausts: Dictionary = {}
var exhaust_particles: Dictionary = {}
var hull_bound_radius := 0.0
var is_destroying := false
var hull_collider: CollisionShape2D
var cell_colliders: Array[CollisionShape2D] = []
var voxel_texture: Texture2D
var voxel_renderer: Node2D
var overdrive_active := false
var initial_blueprint: Array[Dictionary] = []

# Cosmoteer 물리·시각 피드백 & 원작 107프레임 무기 모션 상태
var weapon_recoil: Dictionary = {}
var weapon_shot_age: Dictionary = {}    # part.uid -> float (초, 마지막 사격 이후 경과)
var weapon_shot_count: Dictionary = {}  # part.uid -> int (쌍열/3연장 교대 발사 카운터)
var weapon_barrel_age: Dictionary = {}  # part.uid -> Array[float] ([좌포신 경과, 우포신 경과])
var weapon_spin: Dictionary = {}        # part.uid -> float (체인건 회전·장갑 쉘 개폐 0..1)
var shield_arc_flash: Dictionary = {}
var last_hit_shield_absorbed := false
var last_damage_leftover := 0.0
var last_volatile_blasts: Array[Dictionary] = []

# 성능 최적화용 구조/드로우/버킷 캐시 (조립·파손 시에만 갱신)
const MAX_EXHAUST_PARTICLE_EMITTERS := 12
const DYNAMIC_DETAIL_KINDS := [
	"core", "battery", "laser", "machine_gun", "railgun",
	"missile_launcher", "mini_missile_launcher", "ammo_bay", "bullet_bay",
	"thruster", "reverse_thruster", "rcs_thruster",
	"cosmo_thruster_small", "cosmo_thruster_med", "cosmo_thruster_large", "cosmo_thruster_boost",
]
var _static_hull_layer: StaticHullLayer
var _thruster_plume_layer: Node2D
var _thruster_glow_layer: Node2D
var _plume_sprites: Array[Sprite2D] = []
var _glow_sprites: Array[Sprite2D] = []
var _cached_occupied: Dictionary = {}
var _cached_cell_parts: Dictionary = {}
var _cached_exhaust_blocked: Dictionary = {}
var _cached_battery_count := 0.0
var _cached_power_efficiency := 1.0
var _cached_conduit_segments := PackedVector2Array()
var _cached_linear_thrusters: Array[PartData] = []
var _cached_rcs_thrusters: Array[PartData] = []
var _cached_dynamic_draw_parts: Array[PartData] = []
var _cached_turret_draw_parts: Array[PartData] = []
var _cached_shield_parts: Array[PartData] = []
var _cached_perimeter_hull_cells: Array[Vector2i] = []
var _merged_collider_count := 0
var _cached_display_mode := true
var _draw_accum := 0.0

# 자동 항법(Auto-Nav) 접촉 도착 및 교착(Deadlock) 감지 상태
const NAV_HULL_TOUCH_RADIUS := 24.0
var _nav_elapsed := 0.0
var _nav_best_hull_dist := INF
var _nav_no_progress_time := 0.0
var _nav_blocked_time := 0.0

func _ready() -> void:
	gravity_scale = 0.0
	linear_damp_mode = RigidBody2D.DAMP_MODE_REPLACE
	angular_damp_mode = RigidBody2D.DAMP_MODE_REPLACE
	linear_damp = PhysicsData.ENGINE_LINEAR_DAMP
	angular_damp = PhysicsData.ENGINE_ANGULAR_DAMP
	physics_material_override = PhysicsData.dynamic_material(PhysicsData.SHIP_ASTEROID_BOUNCE)
	contact_monitor = true
	max_contacts_reported = 12
	_thruster_plume_layer = Node2D.new()
	_thruster_plume_layer.name = "ThrusterPlumeLayer"
	_thruster_plume_layer.show_behind_parent = true
	_thruster_plume_layer.z_index = 0
	add_child(_thruster_plume_layer)
	_static_hull_layer = StaticHullLayer.new()
	_static_hull_layer.name = "StaticHullLayer"
	_static_hull_layer.owner_ship = self
	_static_hull_layer.show_behind_parent = true
	_static_hull_layer.z_index = 0
	add_child(_static_hull_layer)
	_thruster_glow_layer = Node2D.new()
	_thruster_glow_layer.name = "ThrusterGlowLayer"
	_thruster_glow_layer.z_index = 0
	add_child(_thruster_glow_layer)
	add_collision_shape()
	if not VisualData.VOXEL_PART_TEXTURE_ATLAS.is_empty() and ResourceLoader.exists(VisualData.VOXEL_PART_TEXTURE_ATLAS, "Texture2D"):
		voxel_texture = load(VisualData.VOXEL_PART_TEXTURE_ATLAS) as Texture2D
	refresh_mass()

func initialize_player() -> void:
	model.initialize_player()
	initial_blueprint = model.export_blueprint()
	shield_layers = model.shield_capacity()
	if interior == null:
		interior = ShipInteriorSim.new()
	interior.attach_model(model, true)
	interior.on_structure_changed = func() -> void:
		refresh_mass()
		rebuild_exhaust_particles()
		rebuild_voxel_renderer()
		queue_redraw()
	refresh_mass()
	rebuild_exhaust_particles()
	rebuild_voxel_renderer()
	queue_redraw()

func add_collision_shape() -> void:
	hull_collider = CollisionShape2D.new()
	var shape := RectangleShape2D.new()
	shape.size = PhysicsData.SHIP_COLLIDER_SIZE
	hull_collider.shape = shape
	add_child(hull_collider)
	cell_colliders.append(hull_collider)

func refresh_mass() -> void:
	mass = model.total_mass()
	center_of_mass_mode = RigidBody2D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = model.center_of_mass()
	var moment := 0.0
	for part in model.parts:
		var cell_mass := float(part.spec().mass) / float(part.cells().size())
		for cell in part.cells():
			moment += cell_mass * (BalanceData.CELL * BalanceData.CELL / 6.0 + (Vector2(cell) * BalanceData.CELL - center_of_mass).length_squared())
	inertia = maxf(moment, 1.0)
	hull_bound_radius = model.bound_radius()
	shield_layers = mini(shield_layers, shield_max_layers())
	_rebuild_model_caches()
	refresh_collision_box()
	mark_hull_visual_dirty()

static func is_turret_layer_kind(kind: String) -> bool:
	if kind in ["laser", "machine_gun", "railgun", "missile_launcher", "mini_missile_launcher"]:
		return true
	if CosmoteerWeaponRigs.has_weapon_rig(kind):
		return true
	if CosmoteerAssetsScript.get_turret_texture(kind) != null:
		return true
	return false

func _rebuild_model_caches() -> void:
	_cached_occupied.clear()
	_cached_cell_parts.clear()
	_cached_exhaust_blocked.clear()
	_cached_linear_thrusters.clear()
	_cached_rcs_thrusters.clear()
	_cached_dynamic_draw_parts.clear()
	_cached_turret_draw_parts.clear()
	_cached_shield_parts.clear()
	_cached_perimeter_hull_cells.clear()
	_cached_battery_count = 0.0
	for part in model.parts:
		if part.hp > 0.0:
			if part.kind == "battery":
				_cached_battery_count += 1.0
			if part.kind == "shield_generator":
				_cached_shield_parts.append(part)
		if is_turret_layer_kind(part.kind):
			_cached_turret_draw_parts.append(part)
		elif part.kind in DYNAMIC_DETAIL_KINDS:
			_cached_dynamic_draw_parts.append(part)
		var act := str(part.spec().get("actuator", ""))
		if act == "forward" or act == "reverse":
			_cached_linear_thrusters.append(part)
		elif act == "turn":
			_cached_rcs_thrusters.append(part)
		for cell in part.cells():
			_cached_occupied[cell] = part.uid
			_cached_cell_parts[cell] = part
	_cached_power_efficiency = model.power_efficiency()
	for part in _cached_linear_thrusters:
		_cached_exhaust_blocked[part.uid] = model.is_exhaust_blocked(part, _cached_occupied)
	for part in _cached_rcs_thrusters:
		_cached_exhaust_blocked[part.uid] = model.is_exhaust_blocked(part, _cached_occupied)
	var segs := PackedVector2Array()
	for cell_var in _cached_occupied.keys():
		var cell: Vector2i = cell_var
		var is_perim := false
		for p_axis in [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]:
			if not _cached_occupied.has(cell + p_axis):
				is_perim = true
				break
		if is_perim:
			_cached_perimeter_hull_cells.append(cell)
		var p_here: PartData = _cached_cell_parts.get(cell, null)
		if p_here != null and _is_wedge_part(p_here):
			continue
		var a_pos := Vector2(cell) * BalanceData.CELL
		for axis in [Vector2i.RIGHT, Vector2i.DOWN]:
			var next_cell: Vector2i = cell + axis
			if _cached_occupied.has(next_cell):
				var p_next: PartData = _cached_cell_parts.get(next_cell, null)
				if p_next != null and _is_wedge_part(p_next):
					continue
				segs.append(a_pos)
				segs.append(Vector2(next_cell) * BalanceData.CELL)
	_cached_conduit_segments = segs

func mark_hull_visual_dirty() -> void:
	if is_instance_valid(_static_hull_layer):
		_static_hull_layer.queue_redraw()
	queue_redraw()

func set_render_view_mode(mode_id: String) -> void:
	var next_mode := mode_id if mode_id in ["interior", "exterior", "crew_walk", "power", "cooling"] else "interior"
	render_view_mode = next_mode
	show_power_overlay = (next_mode == "power")
	if interior != null and next_mode == "crew_walk":
		interior._walkability_dirty = true
	_sync_thruster_plume_nodes()
	mark_hull_visual_dirty()

static func should_draw_turrets_in_view_mode(mode_id: String) -> bool:
	return mode_id != "crew_walk"

static func should_draw_conduits_in_view_mode(mode_id: String, is_build_clean_flag: bool = false, is_power_ov: bool = false) -> bool:
	if mode_id in ["exterior", "crew_walk", "cooling"]:
		return false
	if is_build_clean_flag and mode_id == "interior" and not is_power_ov:
		return false
	return true

func should_draw_crew_visuals() -> bool:
	if hide_crew_visuals or build_clean_view:
		return false
	var is_power_view := show_power_overlay or render_view_mode == "power"
	if hide_crew_in_power_overlay and is_power_view:
		return false
	return render_view_mode != "exterior" and render_view_mode != "cooling"

## 그리디 2D 직사각형 병합: 360개 개별 셀 충돌체를 ~18~30개 무손실 직사각형으로 통합하여 물리 솔버 부하 90%+ 절감
func _compute_merged_cell_boxes() -> Array[Rect2i]:
	var boxes: Array[Rect2i] = []
	if _cached_occupied.is_empty():
		return boxes
	var rows: Dictionary = {}
	var y_list: Array[int] = []
	for cell_var in _cached_occupied.keys():
		var c: Vector2i = cell_var
		if not rows.has(c.y):
			rows[c.y] = [] as Array[int]
			y_list.append(c.y)
		(rows[c.y] as Array[int]).append(c.x)
	y_list.sort()

	var active: Dictionary = {}
	var prev_y := -999999
	for y in y_list:
		if y != prev_y + 1 and not active.is_empty():
			for r_val in active.values():
				boxes.append(r_val as Rect2i)
			active.clear()
		prev_y = y
		var xs: Array[int] = rows[y]
		xs.sort()
		var next_active: Dictionary = {}
		var i := 0
		while i < xs.size():
			var x0 := xs[i]
			var x1 := x0
			while i + 1 < xs.size() and xs[i + 1] == x1 + 1:
				i += 1
				x1 = xs[i]
			i += 1
			var span_w := x1 - x0 + 1
			var key := "%d:%d" % [x0, span_w]
			if active.has(key):
				var prev_box: Rect2i = active[key]
				next_active[key] = Rect2i(prev_box.position.x, prev_box.position.y, span_w, prev_box.size.y + 1)
				active.erase(key)
			else:
				next_active[key] = Rect2i(x0, y, span_w, 1)
		for rem_val in active.values():
			boxes.append(rem_val as Rect2i)
		active = next_active
	for last_val in active.values():
		boxes.append(last_val as Rect2i)
	return boxes

func active_collider_count() -> int:
	return _merged_collider_count

func refresh_collision_box() -> void:
	if hull_collider == null:
		return
	var merged_boxes := _compute_merged_cell_boxes()
	_merged_collider_count = merged_boxes.size()
	while cell_colliders.size() < merged_boxes.size():
		var collider := CollisionShape2D.new()
		collider.shape = RectangleShape2D.new()
		add_child(collider)
		cell_colliders.append(collider)
	for index in cell_colliders.size():
		var collider := cell_colliders[index]
		collider.disabled = index >= merged_boxes.size()
		if index < merged_boxes.size():
			var b: Rect2i = merged_boxes[index]
			(collider.shape as RectangleShape2D).size = Vector2(float(b.size.x), float(b.size.y)) * BalanceData.CELL
			var cx := float(b.position.x) + float(b.size.x - 1) * 0.5
			var cy := float(b.position.y) + float(b.size.y - 1) * 0.5
			collider.position = Vector2(cx, cy) * BalanceData.CELL

func collision_box_rect() -> Rect2:
	return model.collision_box_rect()

func projectile_hit(from_world: Vector2, to_world: Vector2) -> Dictionary:
	var from := to_local(from_world)
	var to := to_local(to_world)
	if segment_box_fraction(from, to, collision_box_rect().grow(4.0)) == INF:
		return {}
	if _cached_cell_parts.is_empty():
		_rebuild_model_caches()
	var cs := BalanceData.CELL
	var pad := cs * 0.5 + 3.5
	var min_gx := floori((minf(from.x, to.x) - pad) / cs)
	var max_gx := ceili((maxf(from.x, to.x) + pad) / cs)
	var min_gy := floori((minf(from.y, to.y) - pad) / cs)
	var max_gy := ceili((maxf(from.y, to.y) + pad) / cs)
	var span_cells := (max_gx - min_gx + 1) * (max_gy - min_gy + 1)

	var best := INF
	var hit_part: PartData = null
	var half_padded := Vector2.ONE * (cs * 0.5 + 3.0)
	var box_size := Vector2.ONE * (cs + 6.0)

	if span_cells > 0 and span_cells <= _cached_cell_parts.size():
		for gy in range(min_gy, max_gy + 1):
			for gx in range(min_gx, max_gx + 1):
				var c := Vector2i(gx, gy)
				var part: PartData = _cached_cell_parts.get(c, null)
				if part == null or part.hp <= 0.0:
					continue
				var rect := Rect2(Vector2(c) * cs - half_padded, box_size)
				var fraction := segment_box_fraction(from, to, rect)
				if fraction < best:
					best = fraction
					hit_part = part
	else:
		for cell_var in _cached_cell_parts.keys():
			var c: Vector2i = cell_var
			if c.x < min_gx or c.x > max_gx or c.y < min_gy or c.y > max_gy:
				continue
			var part: PartData = _cached_cell_parts[c]
			if part == null or part.hp <= 0.0:
				continue
			var rect := Rect2(Vector2(c) * cs - half_padded, box_size)
			var fraction := segment_box_fraction(from, to, rect)
			if fraction < best:
				best = fraction
				hit_part = part
	return {"part": hit_part, "fraction": best} if hit_part != null else {}

static func segment_box_fraction(from: Vector2, to: Vector2, rect: Rect2) -> float:
	var direction := to - from
	var enter := 0.0
	var leave := 1.0
	for axis in 2:
		if absf(direction[axis]) < 0.00001:
			if from[axis] < rect.position[axis] or from[axis] > rect.end[axis]: return INF
		else:
			var a := (rect.position[axis] - from[axis]) / direction[axis]
			var b := (rect.end[axis] - from[axis]) / direction[axis]
			enter = maxf(enter, minf(a, b))
			leave = minf(leave, maxf(a, b))
			if enter > leave: return INF
	return enter

func contains_world_collision_point(world_point: Vector2, padding: float = 0.0) -> bool:
	return collision_box_rect().grow(maxf(0.0, padding)).has_point(to_local(world_point))

func distance_squared_to_collision_box(world_point: Vector2) -> float:
	var rect := collision_box_rect()
	var local_point := to_local(world_point)
	var nearest := Vector2(
		clampf(local_point.x, rect.position.x, rect.end.x),
		clampf(local_point.y, rect.position.y, rect.end.y)
	)
	return local_point.distance_squared_to(nearest)

func hull_distance_to_world_point(world_point: Vector2) -> float:
	var local_pt := to_local(world_point)
	if _cached_occupied.is_empty():
		return local_pt.length()
	var snap_c := Vector2i(roundi(local_pt.x / BalanceData.CELL), roundi(local_pt.y / BalanceData.CELL))
	if _cached_occupied.has(snap_c):
		return 0.0
	var half := BalanceData.CELL * 0.5
	var best_sq := INF
	for c in _cached_perimeter_hull_cells:
		var cx := float(c.x) * BalanceData.CELL
		var cy := float(c.y) * BalanceData.CELL
		var dx := maxf(absf(local_pt.x - cx) - half, 0.0)
		var dy := maxf(absf(local_pt.y - cy) - half, 0.0)
		var d_sq := dx * dx + dy * dy
		if d_sq < best_sq:
			best_sq = d_sq
			if best_sq <= 0.0001:
				return 0.0
	return sqrt(best_sq)

func touches_navigation_point(world_point: Vector2, touch_radius: float = NAV_HULL_TOUCH_RADIUS) -> bool:
	var arr := float(BalanceData.NAVIGATION.arrival_radius)
	if global_position.distance_squared_to(world_point) <= arr * arr:
		return true
	return hull_distance_to_world_point(world_point) <= maxf(touch_radius, 0.0)

func reset_auto_nav_monitor(target: Vector2) -> void:
	_nav_elapsed = 0.0
	_nav_best_hull_dist = hull_distance_to_world_point(target)
	_nav_no_progress_time = 0.0
	_nav_blocked_time = 0.0

func stop_motion_immediately() -> void:
	linear_velocity *= 0.12
	angular_velocity *= 0.12
	active_command_thrust = 0.0
	active_exhausts.clear()
	apply_player_thrusters(0.0, 0.0, 0.0, 0.0)

## 자동 항법 1스텝 실행: "arrived" (도착), "failed" (교착 실패·정지), "moving" (항진 중) 반환
func step_auto_navigation(target: Vector2, delta: float) -> String:
	_nav_elapsed += delta
	var hull_dist := hull_distance_to_world_point(target)
	if touches_navigation_point(target):
		apply_player_thrusters(0.0, 0.0, 0.0, 0.0)
		return "arrived"

	var offset := target - global_position
	var desired_direction := offset.normalized() if offset.length_squared() > 0.0001 else Vector2.RIGHT.rotated(global_rotation)
	var facing := Vector2.RIGHT.rotated(global_rotation + forward_angle_offset())
	var signed_turn := facing.angle_to(desired_direction)
	var turn := clampf(signed_turn * float(BalanceData.NAVIGATION.turn_gain) - angular_velocity * PhysicsData.NAVIGATION_ANGULAR_DAMP_GAIN, -1.0, 1.0)
	var slow_radius := float(BalanceData.NAVIGATION.slow_radius)
	var forward := float(BalanceData.NAVIGATION.cruise_throttle) if hull_dist > slow_radius else float(BalanceData.NAVIGATION.approach_throttle)
	if hull_dist < 85.0:
		forward = minf(forward, 0.36)
	if absf(signed_turn) > 1.15:
		forward = 0.0
	elif absf(signed_turn) > PhysicsData.NAVIGATION_THRUST_ALIGNMENT_RADIANS:
		forward *= clampf(cos(signed_turn), 0.28, 1.0)

	# 진행도 및 교착(충돌 걸림·제자리 맴돌기) 감지
	if hull_dist < _nav_best_hull_dist - 8.0:
		_nav_best_hull_dist = hull_dist
		_nav_no_progress_time = 0.0
	elif _nav_elapsed > 1.0 or absf(signed_turn) < 0.75:
		_nav_no_progress_time += delta

	var closing_speed := linear_velocity.dot(desired_direction)
	var contacting := get_contact_count() > 0
	if _nav_elapsed > 0.45 and forward > 0.15 and closing_speed < (26.0 if contacting else 14.0):
		_nav_blocked_time += delta * (1.85 if contacting else 1.0)
	else:
		_nav_blocked_time = maxf(0.0, _nav_blocked_time - delta * 2.0)

	if _nav_blocked_time >= 0.90 or _nav_no_progress_time >= 2.0:
		stop_motion_immediately()
		return "failed"

	apply_player_thrusters(forward, 0.0, turn, 0.0)
	return "moving"

func refresh_part_tuning() -> void:
	for part in model.parts:
		var updated_hp := float(part.spec().get("hp", part.max_hp))
		if is_player and ShipModel.is_core_kind(part.kind):
			updated_hp = maxf(updated_hp, float(BalanceData.PLAYER.core_hp))
		part.max_hp = updated_hp
		part.hp = updated_hp
	refresh_mass()
	shield_layers = mini(shield_layers, shield_max_layers())
	rebuild_exhaust_particles()
	rebuild_voxel_renderer()

func rebuild_voxel_renderer() -> void:
	if not VisualData.USE_VOXEL_MESH_RENDERER:
		return
	if voxel_renderer == null:
		voxel_renderer = VoxelShipRendererScript.new()
		voxel_renderer.name = "VoxelShipRenderer"
		add_child(voxel_renderer)
	voxel_renderer.rebuild(model)

func is_within_surface_range(other: ShipBody, surface_range: float) -> bool:
	if other == null:
		return false
	var expanded_range := maxf(0.0, surface_range) + hull_bound_radius + other.hull_bound_radius
	return global_position.distance_squared_to(other.global_position) <= expanded_range * expanded_range

func _physics_process(delta: float) -> void:
	if interior != null and not freeze:
		interior.step(delta)
	var cd_manning := interior.weapon_cooldown_mult if interior != null else 1.0
	var sh_manning := interior.shield_recharge_mult if interior != null else 1.0
	var pwr_eff: float = _cached_power_efficiency
	laser_cooldown = maxf(0.0, laser_cooldown - (delta * pwr_eff) / maxf(0.5, cd_manning))
	missile_cooldown = maxf(0.0, missile_cooldown - (delta * pwr_eff) / maxf(0.5, cd_manning))
	mini_missile_cooldown = maxf(0.0, mini_missile_cooldown - delta * pwr_eff)
	heat = maxf(0.0, heat - delta * pwr_eff * (18.0 + (22.0 if overdrive_active else 0.0) + cooling_bonus + _cached_battery_count * 9.0))
	break_shake_time = maxf(0.0, break_shake_time - delta)
	if break_shake_time <= 0.0:
		break_shake = 0.0
		if is_instance_valid(_static_hull_layer) and _static_hull_layer.position != Vector2.ZERO:
			_static_hull_layer.position = Vector2.ZERO
	if not active_exhausts.is_empty():
		_sync_thruster_plume_nodes()
	if shield_layers < shield_max_layers():
		shield_recharge_left -= delta * pwr_eff * sh_manning
		if shield_recharge_left <= 0.0:
			shield_layers += 1
			shield_recharge_left = maxf(float(BalanceData.SHIELD.min_recharge), float(BalanceData.SHIELD.base_recharge) - shield_recharge_reduction)
	if not weapon_recoil.is_empty():
		for uid in weapon_recoil.keys():
			var next_rec: float = maxf(0.0, float(weapon_recoil[uid]) - delta * 5.8)
			if next_rec <= 0.001:
				weapon_recoil.erase(uid)
			else:
				weapon_recoil[uid] = next_rec
	var anim_active := false
	if not weapon_shot_age.is_empty():
		for uid in weapon_shot_age.keys():
			var next_age: float = float(weapon_shot_age[uid]) + delta
			if next_age >= 3.0:
				weapon_shot_age.erase(uid)
				weapon_barrel_age.erase(uid)
			else:
				weapon_shot_age[uid] = next_age
				if next_age < 1.2:
					anim_active = true
				if weapon_barrel_age.has(uid):
					var ba: Array = weapon_barrel_age[uid]
					for bi in ba.size():
						ba[bi] = minf(99.0, float(ba[bi]) + delta)
	if not weapon_spin.is_empty():
		for uid in weapon_spin.keys():
			var next_sp: float = maxf(0.0, float(weapon_spin[uid]) - delta * 0.55)
			if next_sp <= 0.005:
				weapon_spin.erase(uid)
			else:
				weapon_spin[uid] = next_sp
				anim_active = true
	if not shield_arc_flash.is_empty():
		for uid in shield_arc_flash.keys():
			var next_flash: float = maxf(0.0, float(shield_arc_flash[uid]) - delta * 4.2)
			if next_flash <= 0.001:
				shield_arc_flash.erase(uid)
			else:
				shield_arc_flash[uid] = next_flash
	if not part_hit_shake.is_empty():
		for uid in part_hit_shake.keys():
			var rec: Dictionary = part_hit_shake[uid]
			var next_ttl: float = float(rec.get("ttl", 0.0)) - delta
			if next_ttl <= 0.0:
				part_hit_shake.erase(uid)
			else:
				rec["ttl"] = next_ttl
	if _cached_display_mode != VisualData.use_textured_design:
		_cached_display_mode = VisualData.use_textured_design
		mark_hull_visual_dirty()
		return
	_draw_accum += delta
	var urgent := break_shake_time > 0.0 or anim_active or not weapon_recoil.is_empty() or not shield_arc_flash.is_empty() or not part_hit_shake.is_empty()
	var interval := 0.033 if is_player else 0.066
	if urgent or _draw_accum >= interval:
		_draw_accum = 0.0
		if not is_player and not urgent:
			var cam := get_viewport().get_camera_2d()
			if cam != null and global_position.distance_squared_to(cam.get_screen_center_position()) > 3240000.0:
				return
		queue_redraw()

func _integrate_forces(state: PhysicsDirectBodyState2D) -> void:
	var angular_retain := PhysicsData.PLAYER_ANGULAR_RETAIN_PER_SECOND if is_player else PhysicsData.NPC_ANGULAR_RETAIN_PER_SECOND
	PhysicsData.apply_reference_damping(state, PhysicsData.PLAYER_LINEAR_RETAIN_PER_SECOND, angular_retain)
	var speed_limit := max_linear_speed()
	if state.linear_velocity.length_squared() > speed_limit * speed_limit:
		state.linear_velocity = state.linear_velocity.normalized() * speed_limit
	state.angular_velocity = clampf(state.angular_velocity, -PhysicsData.MAX_ANGULAR_SPEED, PhysicsData.MAX_ANGULAR_SPEED)

func effective_module_thrust(part: PartData) -> float:
	if part == null or part.hp <= 0.0:
		return 0.0
	var base := part.nominal_force
	if interior != null:
		if not interior.is_part_powered(part.uid):
			base *= 0.35
		else:
			base *= interior.thrust_manning_mult
	if bool(_cached_exhaust_blocked.get(part.uid, false)):
		return base * PhysicsData.EXHAUST_BLOCKED_MULTIPLIER
	return base

func forward_angle_offset() -> float:
	return -PI * 0.25 if (model != null and model.diagonal_45) else 0.0

func module_push_vector(part: PartData) -> Vector2:
	if part.actuator_kind == "forward":
		return module_thrust_axis(part)
	if part.actuator_kind == "reverse":
		return -module_thrust_axis(part)
	return Vector2.ZERO

func apply_player_thrusters(forward: float, reverse: float, turn: float, strafe: float = 0.0) -> void:
	if is_destroying:
		active_command_thrust = 0.0
		active_exhausts.clear()
		sync_exhaust_particles()
		return
	active_command_thrust = maxf(absf(forward), maxf(absf(reverse), absf(strafe)))
	active_exhausts.clear()
	if absf(forward) < 0.01 and absf(reverse) < 0.01 and absf(turn) < 0.01 and absf(strafe) < 0.01:
		apply_neutral_braking()
		sync_exhaust_particles()
		return
	if absf(turn) < 0.01:
		apply_neutral_angular_braking()
	var boost := 1.45 if overdrive_active else 1.0
	var fwd_off := forward_angle_offset()

	# 1. 전후진 주/역추진기 (실제 장착 방향 + 45° 대각선 전방 지원 + 배기 간섭 + CoM 토크 밸런싱)
	var fwd_drives: Array = []
	var rev_drives: Array = []
	var side_drives: Array = []
	for part in _cached_linear_thrusters:
		if part.hp <= 0.0:
			continue
		var push := module_push_vector(part)
		if push.length_squared() < 0.01:
			continue
		var pf := push.rotated(-fwd_off)
		if pf.x > 0.35:
			fwd_drives.append(part)
		elif pf.x < -0.35:
			rev_drives.append(part)
		if absf(pf.y) > 0.35:
			side_drives.append(part)

	if forward > 0.01:
		if not fwd_drives.is_empty():
			var forward_multipliers := balanced_linear_multipliers(fwd_drives)
			for part in fwd_drives:
				apply_module_force(part, module_push_vector(part) * effective_module_thrust(part) * forward * boost * float(forward_multipliers.get(part.uid, 1.0)))
		elif model.core_part() != null and model.core_part().hp > 0.0:
			# 주 추진기가 없거나 모두 파괴된 경우에도 코어 비상 보조 추력으로 최소 기동을 보장한다.
			apply_central_force(Vector2.RIGHT.rotated(rotation + fwd_off) * mass * 240.0 * forward * boost)
	if reverse > 0.01:
		if not rev_drives.is_empty():
			var reverse_multipliers := balanced_linear_multipliers(rev_drives)
			for part in rev_drives:
				apply_module_force(part, module_push_vector(part) * effective_module_thrust(part) * reverse * boost * float(reverse_multipliers.get(part.uid, 1.0)))
		elif model.core_part() != null and model.core_part().hp > 0.0:
			apply_central_force(-Vector2.RIGHT.rotated(rotation + fwd_off) * mass * 160.0 * reverse * boost)

	# 2. Q/E 수동 횡추진 (측면 장착 추진기 + 반대편 3노즐 RCS 협업 분사)
	if absf(strafe) > 0.01:
		var want_sign := signf(strafe)
		var mag := absf(strafe) * boost
		for part in side_drives:
			var push := module_push_vector(part)
			if push.rotated(-fwd_off).y * want_sign > 0.25:
				apply_module_force(part, push * effective_module_thrust(part) * mag)
		for part in parts_with_actuator("turn"):
			var rcs_nom := effective_module_thrust(part)
			var best_dir := Vector2.ZERO
			var best_align := 0.15
			for jet_force in rcs_thrust_directions(part):
				var align: float = jet_force.rotated(-fwd_off).y * want_sign
				if align > best_align:
					best_align = align
					best_dir = jet_force
			if best_dir.length_squared() > 0.01:
				apply_module_force_additive(part, best_dir * rcs_nom * mag)

	# 3. A/D 회전: RCS + 차동 추력(좌/우 추진기) + 코어 자이로 리액션 휠 보정
	if absf(turn) > 0.01:
		var applied_turn_torque := 0.0
		for part in parts_with_actuator("turn"):
			var rcs_force := rcs_force_direction(part)
			if rcs_force.length() > 0.01:
				var f_vec := rcs_force * effective_module_thrust(part) * turn
				apply_module_force_additive(part, f_vec)
				var lever := module_local_center(part) - center_of_mass
				applied_turn_torque += absf(lever.cross(f_vec))
		# RCS가 없거나 부족한 커스텀 함선도 좌/우 주·역추진기 차동 분사로 자연스럽게 선회한다.
		var target_turn_torque := maxf(inertia * 5.4, 32000.0) * absf(turn)
		if applied_turn_torque < target_turn_torque:
			for part in _cached_linear_thrusters:
				if part.hp <= 0.0:
					continue
				var push := module_push_vector(part)
				if push.length_squared() < 0.01:
					continue
				var lever := module_local_center(part) - center_of_mass
				var unit_tau := lever.cross(push)
				if unit_tau * turn > 8.0:
					var diff_scale := clampf(absf(turn) * (0.78 if forward < 0.05 and reverse < 0.05 else 0.35), 0.15, 0.85)
					var f_vec := push * effective_module_thrust(part) * diff_scale
					apply_module_force_additive(part, f_vec)
					applied_turn_torque += absf(lever.cross(f_vec))
		# 코어/조종실 내장 자이로(리액션 휠): RCS가 파괴되거나 장착되지 않아도 회전 불능을 방지한다.
		if applied_turn_torque < target_turn_torque and model.core_part() != null and model.core_part().hp > 0.0:
			var gyro_deficit := target_turn_torque - applied_turn_torque
			apply_torque(signf(turn) * gyro_deficit)

	sync_exhaust_particles()

func apply_tracking_thrusters(desired_world_velocity: Vector2, facing_direction: Vector2) -> void:
	active_exhausts.clear()
	if is_destroying or not desired_world_velocity.is_finite() or not facing_direction.is_finite():
		sync_exhaust_particles()
		return
	var desired_velocity := desired_world_velocity.limit_length(max_linear_speed())
	var damping_rate := -log(PhysicsData.PLAYER_LINEAR_RETAIN_PER_SECOND)
	var desired_force := mass * ((desired_velocity - linear_velocity) * PhysicsData.TRACKING_VELOCITY_GAIN + desired_velocity * damping_rate)
	desired_force = desired_force.rotated(-rotation)
	var facing_error := 0.0
	if facing_direction.length_squared() > 0.0001:
		facing_error = wrapf(facing_direction.angle() - (rotation + forward_angle_offset()), -PI, PI)
	var desired_torque := inertia * (facing_error * PhysicsData.TRACKING_FACING_GAIN - angular_velocity * PhysicsData.TRACKING_ANGULAR_DAMP_GAIN)
	var torque_scale := PhysicsData.TRACKING_TORQUE_WEIGHT / maxf(hull_bound_radius, BalanceData.CELL)
	var residual := Vector3(desired_force.x, desired_force.y, desired_torque * torque_scale)
	var actuators: Array[Dictionary] = []
	var module_throttles := {}
	var actuator_parts: Array[PartData] = []
	actuator_parts.append_array(_cached_linear_thrusters)
	actuator_parts.append_array(_cached_rcs_thrusters)
	for part in actuator_parts:
		if part.hp <= 0.0:
			continue
		var actuator := str(part.spec().get("actuator", ""))
		var nominal := effective_module_thrust(part)
		var axes: Array[Vector2] = []
		match actuator:
			"forward": axes.append(module_thrust_axis(part))
			"reverse": axes.append(-module_thrust_axis(part))
			"turn": axes = rcs_thrust_directions(part)
		if nominal <= 0.0:
			continue
		module_throttles[part.uid] = 0.0
		for axis in axes:
			if axis.length_squared() < 0.0001:
				continue
			var force := axis * nominal
			var torque := (module_local_center(part) - center_of_mass).cross(force)
			actuators.append({"part": part, "force": force, "wrench": Vector3(force.x, force.y, torque * torque_scale), "throttle": 0.0})
	for iteration in PhysicsData.TRACKING_ALLOCATION_ITERATIONS:
		for step in actuators.size():
			var index := step if iteration % 2 == 0 else actuators.size() - 1 - step
			var actuator: Dictionary = actuators[index]
			var wrench: Vector3 = actuator.wrench
			var previous: float = actuator.throttle
			var norm := wrench.length_squared()
			var regularization := norm * PhysicsData.TRACKING_ALLOCATION_REGULARIZATION
			var uid: int = actuator.part.uid
			var available := clampf(1.0 - float(module_throttles[uid]) + previous, 0.0, 1.0)
			var throttle := clampf(previous + (wrench.dot(residual) - regularization * previous) / maxf(norm + regularization, 0.001), 0.0, available)
			residual -= wrench * (throttle - previous)
			module_throttles[uid] = float(module_throttles[uid]) + throttle - previous
			actuator.throttle = throttle
	var module_forces := {}
	var module_jets := {}
	for actuator in actuators:
		var uid: int = actuator.part.uid
		module_forces[uid] = Vector2(module_forces.get(uid, Vector2.ZERO)) + actuator.force * float(actuator.throttle)
		if not module_jets.has(uid):
			module_jets[uid] = []
		if float(actuator.throttle) > 0.00001:
			module_jets[uid].append({"direction": -Vector2(actuator.force).normalized(), "intensity": float(actuator.throttle)})
	for part in actuator_parts:
		if not module_forces.has(part.uid):
			continue
		apply_module_force(part, module_forces[part.uid])
		if active_exhausts.has(part.uid):
			active_exhausts[part.uid]["jets"] = module_jets[part.uid]
	sync_exhaust_particles()

func apply_neutral_braking() -> void:
	var fwd_off := forward_angle_offset()
	var local_velocity := linear_velocity.rotated(-(rotation + fwd_off))
	var brake_speed := float(PhysicsData.NEUTRAL_BRAKE_SPEED)
	if local_velocity.x > 0.01:
		var reverse_input := clampf(local_velocity.x / brake_speed, 0.0, 1.0)
		var drives: Array = []
		for p in _cached_linear_thrusters:
			if p.hp > 0.0 and module_push_vector(p).rotated(-fwd_off).x < -0.35:
				drives.append(p)
		var multipliers := balanced_linear_multipliers(drives)
		for part in drives:
			apply_module_force(part, module_push_vector(part) * effective_module_thrust(part) * reverse_input * float(multipliers.get(part.uid, 1.0)))
	elif local_velocity.x < -0.01:
		var forward_input := clampf(-local_velocity.x / brake_speed, 0.0, 1.0)
		var drives: Array = []
		for p in _cached_linear_thrusters:
			if p.hp > 0.0 and module_push_vector(p).rotated(-fwd_off).x > 0.35:
				drives.append(p)
		var multipliers := balanced_linear_multipliers(drives)
		for part in drives:
			apply_module_force(part, module_push_vector(part) * effective_module_thrust(part) * forward_input * float(multipliers.get(part.uid, 1.0)))
	# 횡방향 드리프트 자동 감쇠 (실제 장착된 측면 RCS 노즐만 사용)
	if absf(local_velocity.y) > 2.5:
		var lat_brake := clampf(absf(local_velocity.y) / brake_speed, 0.0, 0.85)
		var oppose_sign := -signf(local_velocity.y)
		for part in parts_with_actuator("turn"):
			for jet_force in rcs_thrust_directions(part):
				if jet_force.rotated(-fwd_off).y * oppose_sign > 0.25:
					apply_module_force_additive(part, jet_force * effective_module_thrust(part) * lat_brake * 0.65)
					break
	apply_neutral_angular_braking()

func apply_neutral_angular_braking() -> void:
	var drives := parts_with_actuator("turn")
	var desired_torque := -angular_velocity * inertia * PhysicsData.NEUTRAL_ANGULAR_DECAY_GAIN
	var torque_capacity := 0.0
	for part in drives:
		torque_capacity += absf((module_local_center(part) - center_of_mass).cross(rcs_force_direction(part) * effective_module_thrust(part)))
	var turn_input := clampf(desired_torque / maxf(torque_capacity, 0.001), -1.0, 1.0)
	if not is_player:
		turn_input = clampf(-angular_velocity / PhysicsData.NEUTRAL_ANGULAR_BRAKE_FULL_SPEED, -1.0, 1.0)
	for part in drives:
		var force := rcs_force_direction(part) * effective_module_thrust(part)
		var torque := (module_local_center(part) - center_of_mass).cross(force)
		apply_module_force_additive(part, force * turn_input * signf(torque))
	# RCS가 부족하거나 없는 함선도 코어 자이로로 회전 관성을 안정적으로 감속한다.
	if torque_capacity < absf(desired_torque) and model.core_part() != null and model.core_part().hp > 0.0:
		var remaining := absf(desired_torque) - torque_capacity
		apply_torque(signf(desired_torque) * remaining)

func parts_with_actuator(actuator: String) -> Array:
	var out: Array = []
	if actuator == "turn":
		for p in _cached_rcs_thrusters:
			if p.hp > 0.0:
				out.append(p)
		return out
	if actuator == "forward" or actuator == "reverse":
		for p in _cached_linear_thrusters:
			if p.hp > 0.0 and str(p.spec().get("actuator", "")) == actuator:
				out.append(p)
		return out
	return out

func module_local_center(part: PartData) -> Vector2:
	return part.local_center_px()

func module_thrust_axis(part: PartData) -> Vector2:
	return Vector2.RIGHT.rotated(float(part.quarter_turn) * PI * 0.5)

func rcs_force_direction(part: PartData) -> Vector2:
	var lever := module_local_center(part) - center_of_mass
	if lever.length_squared() <= 0.0001:
		lever = module_local_center(part)
	if lever.length_squared() <= 0.0001:
		return Vector2.ZERO
	return Vector2(-lever.y, lever.x).normalized()

func rcs_thrust_directions(part: PartData) -> Array[Vector2]:
	if part != null and part.kind == "cosmo_thruster_2way":
		# 원작 Cosmoteer thruster_small_2way: 하단(+Y)과 우측(+X) 2개 물리 노즐의 정확히 반대 방향 추력 벡터
		var sprite_rot := float(part.quarter_turn) * PI * 0.5 + PI * 0.5
		var push_aft := Vector2(0.0, -1.0).rotated(sprite_rot)
		var push_side := Vector2(-1.0, 0.0).rotated(sprite_rot)
		return [push_aft, push_side]
	var tangent := rcs_force_direction(part)
	if tangent.length_squared() < 0.0001:
		return []
	return [tangent, -tangent, -module_local_center(part).normalized()]

func balanced_linear_multipliers(drives: Array) -> Dictionary:
	var result := {}
	if drives.is_empty():
		return result
	var com := model.center_of_mass()
	var torque_coefficients: Array[float] = []
	for part in drives:
		var lever_arm := module_local_center(part) - com
		var push := module_push_vector(part)
		if push.length_squared() < 0.01:
			push = module_thrust_axis(part)
		torque_coefficients.append(lever_arm.cross(push) * effective_module_thrust(part))
	var denominator := 0.0
	var total := 0.0
	for coefficient in torque_coefficients:
		denominator += coefficient * coefficient
		total += coefficient
	if denominator < 0.001:
		for part in drives: result[part.uid] = 1.0
		return result
	var correction := total / denominator
	var raw: Array[float] = []
	for coefficient in torque_coefficients:
		raw.append(clampf(1.0 - correction * coefficient, PhysicsData.FORWARD_THROTTLE_MIN, PhysicsData.FORWARD_THROTTLE_MAX))
	var raw_total := 0.0
	for value in raw:
		raw_total += value
	var normalizer: float = float(raw.size()) / maxf(raw_total, 0.001)
	for index in drives.size():
		result[drives[index].uid] = raw[index] * normalizer
	return result

func apply_module_force(part: PartData, local_force: Vector2, emit_effect: bool = true) -> void:
	if local_force.length_squared() <= 0.0001:
		return
	var world_force := local_force.rotated(rotation)
	apply_force(world_force, part.local_center_px().rotated(rotation))
	if not emit_effect:
		return
	var nominal_force := maxf(part.nominal_force, 0.001)
	var f_len := local_force.length()
	var intensity := clampf(f_len / nominal_force, 0.0, 1.0)
	var exhaust_dir := -local_force / f_len
	active_exhausts[part.uid] = {
		"direction": exhaust_dir,
		"intensity": intensity,
		"jets": [{"direction": exhaust_dir, "intensity": intensity}],
	}

func apply_module_force_additive(part: PartData, local_force: Vector2) -> void:
	if local_force.length_squared() <= 0.0001:
		return
	var world_force := local_force.rotated(rotation)
	apply_force(world_force, part.local_center_px().rotated(rotation))
	var nominal_force := maxf(part.nominal_force, 0.001)
	var f_len := local_force.length()
	var jet_intensity := clampf(f_len / nominal_force, 0.0, 1.0)
	var exhaust_dir := -local_force / f_len
	if active_exhausts.has(part.uid):
		var existing: Dictionary = active_exhausts[part.uid]
		(existing["jets"] as Array).append({"direction": exhaust_dir, "intensity": jet_intensity})
		if jet_intensity > float(existing["intensity"]):
			existing["intensity"] = jet_intensity
			existing["direction"] = exhaust_dir
	else:
		active_exhausts[part.uid] = {
			"direction": exhaust_dir,
			"intensity": jet_intensity,
			"jets": [{"direction": exhaust_dir, "intensity": jet_intensity}],
		}

func rebuild_exhaust_particles() -> void:
	for entry in exhaust_particles.values():
		for nozzle in entry.get("nozzles", [entry]):
			if is_instance_valid(nozzle.fire):
				nozzle.fire.queue_free()
			if is_instance_valid(nozzle.smoke):
				nozzle.smoke.queue_free()
	exhaust_particles.clear()
	# 적 함선은 벡터 마하 플룸(_draw_mach_plume)을 직접 그리므로 CPUParticles2D 오버헤드를 생략한다.
	if not is_player:
		return
	var candidates: Array[PartData] = []
	candidates.append_array(_cached_linear_thrusters)
	candidates.append_array(_cached_rcs_thrusters)
	candidates.sort_custom(func(a: PartData, b: PartData) -> bool:
		return float(a.spec().get("force", 0.0)) > float(b.spec().get("force", 0.0)))
	var spawned := 0
	for part in candidates:
		if spawned >= MAX_EXHAUST_PARTICLE_EMITTERS:
			break
		spawned += 1
		var nozzles: Array[Dictionary] = []
		var fire := make_exhaust_particles(false)
		fire.position = module_local_center(part)
		add_child(fire)
		nozzles.append({"fire": fire, "smoke": null, "base_position": fire.position, "effect_visible": false, "effect_tier": 0})
		var entry: Dictionary = nozzles[0].duplicate()
		entry["nozzles"] = nozzles
		exhaust_particles[part.uid] = entry

func make_exhaust_particles(smoke: bool) -> CPUParticles2D:
	var particles := CPUParticles2D.new()
	particles.name = "SmokeParticles" if smoke else "FlameParticles"
	particles.amount = 6 if smoke else 10
	particles.lifetime = 0.42 if smoke else 0.20
	particles.preprocess = 0.0
	particles.local_coords = true
	particles.emitting = false
	particles.z_index = 0 if smoke else 1
	particles.texture = particle_texture(smoke)
	particles.direction = Vector2.LEFT
	particles.spread = 15.0 if smoke else 8.0
	particles.gravity = Vector2.ZERO
	particles.initial_velocity_min = 34.0 if smoke else 120.0
	particles.initial_velocity_max = 72.0 if smoke else 195.0
	particles.scale_amount_min = 0.16 if smoke else 0.22
	particles.scale_amount_max = 0.38 if smoke else 0.48
	particles.damping_min = 12.0 if smoke else 4.0
	particles.damping_max = 28.0 if smoke else 12.0
	return particles

func particle_texture(smoke: bool) -> Texture2D:
	if smoke and _cached_smoke_texture != null:
		return _cached_smoke_texture
	if not smoke and _cached_flame_texture != null:
		return _cached_flame_texture
	var path := VisualData.THRUSTER_SMOKE_TEXTURE if smoke else VisualData.THRUSTER_FLAME_TEXTURE
	var tex: Texture2D = null
	if ResourceLoader.exists(path, "Texture2D"):
		tex = load(path) as Texture2D
	if tex == null:
		var image := Image.create(32, 32, false, Image.FORMAT_RGBA8)
		var center := Vector2(15.5, 15.5)
		for y in range(32):
			for x in range(32):
				var distance := center.distance_to(Vector2(x, y)) / 16.0
				var alpha := clampf(1.0 - distance, 0.0, 1.0) * (0.40 if smoke else 0.88)
				var color := Color("8aa0b2", alpha) if smoke else Color("58eaff", alpha)
				image.set_pixel(x, y, color)
		tex = ImageTexture.create_from_image(image)
	if smoke:
		_cached_smoke_texture = tex
	else:
		_cached_flame_texture = tex
	return tex

## 원작 Cosmoteer 추진기별 노즐 장착 위치·플룸 규격·GPU 셰이더 색상 명세 (스프라이트 로컬 기준: -Y 전방, +Y 배기 후방)
static func thruster_nozzle_spec(kind: String) -> Dictionary:
	match kind:
		"cosmo_thruster_small":
			return {
				"nozzles": [{"offset_cells": Vector2(0.0, 1.00), "dir_sprite": Vector2(0.0, 1.0)}],
				"plume_len_cells": 1.70, "plume_wid_cells": 0.90, "glow_cells": 1.12,
				"plume_key": "thruster_plume",
				"hot": Color(1.0, 0.569, 0.110, 1.0), "cold": Color(0.969, 0.114, 0.0, 1.0), "center": Color(0.969, 1.0, 0.627, 1.0),
				"base_buff": 0.0,
			}
		"cosmo_thruster_2way":
			return {
				"nozzles": [
					{"offset_cells": Vector2(0.0, 1.00), "dir_sprite": Vector2(0.0, 1.0)},
					{"offset_cells": Vector2(1.00, 0.0), "dir_sprite": Vector2(1.0, 0.0)},
				],
				"plume_len_cells": 1.48, "plume_wid_cells": 0.80, "glow_cells": 0.98,
				"plume_key": "thruster_plume",
				"hot": Color(1.0, 0.569, 0.110, 1.0), "cold": Color(0.969, 0.114, 0.0, 1.0), "center": Color(0.969, 1.0, 0.627, 1.0),
				"base_buff": 0.0,
			}
		"cosmo_thruster_med":
			return {
				"nozzles": [{"offset_cells": Vector2(0.0, 1.62), "dir_sprite": Vector2(0.0, 1.0)}],
				"plume_len_cells": 2.50, "plume_wid_cells": 1.18, "glow_cells": 1.38,
				"plume_key": "thruster_plume_std",
				"hot": Color(1.0, 0.569, 0.110, 1.0), "cold": Color(0.969, 0.114, 0.0, 1.0), "center": Color(0.969, 1.0, 0.627, 1.0),
				"base_buff": 0.05,
			}
		"cosmo_thruster_large":
			return {
				"nozzles": [{"offset_cells": Vector2(0.0, 1.74), "dir_sprite": Vector2(0.0, 1.0)}],
				"plume_len_cells": 3.30, "plume_wid_cells": 2.05, "glow_cells": 2.15,
				"plume_key": "thruster_plume_std",
				"hot": Color(1.0, 0.518, 0.094, 1.0), "cold": Color(0.92, 0.09, 0.0, 1.0), "center": Color(1.0, 0.98, 0.66, 1.0),
				"base_buff": 0.12,
			}
		"cosmo_thruster_boost":
			return {
				"nozzles": [{"offset_cells": Vector2(0.0, 2.15), "dir_sprite": Vector2(0.0, 1.0)}],
				"plume_len_cells": 3.70, "plume_wid_cells": 1.60, "glow_cells": 1.85,
				"plume_key": "thruster_plume_boost",
				"hot": Color(1.0, 0.68, 0.17, 1.0), "cold": Color(1.0, 0.24, 0.02, 1.0), "center": Color(1.0, 1.0, 0.92, 1.0),
				"base_buff": 0.48,
			}
		"thruster":
			return {
				"nozzles": [{"offset_cells": Vector2(0.0, 0.64), "dir_sprite": Vector2(0.0, 1.0)}],
				"plume_len_cells": 1.70, "plume_wid_cells": 0.88, "glow_cells": 1.08,
				"plume_key": "thruster_plume",
				"hot": Color(1.0, 0.569, 0.110, 1.0), "cold": Color(0.969, 0.114, 0.0, 1.0), "center": Color(0.969, 1.0, 0.627, 1.0),
				"base_buff": 0.0,
			}
		"reverse_thruster":
			return {
				"nozzles": [{"offset_cells": Vector2(0.0, -0.64), "dir_sprite": Vector2(0.0, -1.0)}],
				"plume_len_cells": 1.52, "plume_wid_cells": 0.82, "glow_cells": 0.98,
				"plume_key": "thruster_plume",
				"hot": Color(1.0, 0.68, 0.26, 1.0), "cold": Color(0.92, 0.24, 0.08, 1.0), "center": Color(1.0, 0.98, 0.72, 1.0),
				"base_buff": 0.0,
			}
		"rcs_thruster":
			return {
				"nozzles": [],
				"plume_len_cells": 1.05, "plume_wid_cells": 0.58, "glow_cells": 0.70,
				"plume_key": "thruster_plume",
				"hot": Color(1.0, 0.62, 0.16, 1.0), "cold": Color(0.94, 0.18, 0.02, 1.0), "center": Color(1.0, 0.99, 0.74, 1.0),
				"base_buff": 0.0,
			}
	return {}

## 함선 로컬 좌표계 기준 추진기 물리 노즐 출구 좌표·배기 방향 배열 반환
func thruster_nozzle_mounts(part: PartData) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if part == null:
		return out
	var spec := thruster_nozzle_spec(part.kind)
	if spec.is_empty():
		return out
	var center_local := _part_geom_center_local(part)
	var sprite_rot := float(part.quarter_turn) * PI * 0.5 + PI * 0.5
	var cell_px := BalanceData.CELL * 0.96
	for n_def in (spec.nozzles as Array):
		var off_c: Vector2 = n_def.offset_cells
		var dir_s: Vector2 = n_def.dir_sprite
		var pos_l := center_local + (off_c * cell_px).rotated(sprite_rot)
		var dir_l := dir_s.rotated(sprite_rot).normalized()
		out.append({
			"pos_local": pos_l,
			"dir_local": dir_l,
			"spec": spec,
		})
	return out

func _is_thruster_engine_room_buffed(part: PartData) -> bool:
	if part == null or _cached_cell_parts.is_empty():
		return false
	for pc in part.cells():
		for ax in [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]:
			var nb: PartData = _cached_cell_parts.get(pc + ax, null)
			if nb != null and nb.hp > 0.0 and nb.kind == "cosmo_engine_room":
				return true
	return false

static func _get_plume_shader() -> Shader:
	if _cached_plume_shader == null and ResourceLoader.exists(THRUSTER_PLUME_SHADER_PATH, "Shader"):
		_cached_plume_shader = load(THRUSTER_PLUME_SHADER_PATH) as Shader
	return _cached_plume_shader

static func _get_plume_white_tex() -> Texture2D:
	if _cached_plume_white_tex == null:
		var im := Image.create(64, 64, false, Image.FORMAT_RGBA8)
		im.fill(Color.WHITE)
		_cached_plume_white_tex = ImageTexture.create_from_image(im)
	return _cached_plume_white_tex

static func _get_glow_add_mat() -> CanvasItemMaterial:
	if _cached_glow_add_mat == null:
		_cached_glow_add_mat = CanvasItemMaterial.new()
		_cached_glow_add_mat.blend_mode = CanvasItemMaterial.BLEND_MODE_ADD
		_cached_glow_add_mat.light_mode = CanvasItemMaterial.LIGHT_MODE_UNSHADED
	return _cached_glow_add_mat

func _acquire_plume_sprite(idx: int) -> Sprite2D:
	while _plume_sprites.size() <= idx:
		var sp := Sprite2D.new()
		sp.centered = false
		var sh := _get_plume_shader()
		if sh != null:
			var sm := ShaderMaterial.new()
			sm.shader = sh
			var ntex := CosmoteerAssetsScript.get_sprite_standalone_texture("thruster_noise")
			if ntex != null:
				sm.set_shader_parameter("noise_tex", ntex)
			sp.material = sm
		sp.visible = false
		_thruster_plume_layer.add_child(sp)
		_plume_sprites.append(sp)
	return _plume_sprites[idx]

func _acquire_glow_sprite(idx: int) -> Sprite2D:
	while _glow_sprites.size() <= idx:
		var sp := Sprite2D.new()
		sp.centered = true
		sp.material = _get_glow_add_mat()
		var gtex := CosmoteerAssetsScript.get_sprite_texture("thruster_nozzle_glow")
		if gtex != null:
			sp.texture = gtex
		sp.visible = false
		_thruster_glow_layer.add_child(sp)
		_glow_sprites.append(sp)
	return _glow_sprites[idx]

func _sync_thruster_plume_nodes() -> void:
	if not is_instance_valid(_thruster_plume_layer) or not is_instance_valid(_thruster_glow_layer):
		return
	var used_p := 0
	var used_g := 0
	var hide_all := is_destroying or render_view_mode == "crew_walk" or VisualData.USE_VOXEL_MESH_RENDERER or active_exhausts.is_empty()
	if not hide_all:
		var now_s := float(Time.get_ticks_msec()) * 0.001
		var cell_px := BalanceData.CELL
		var noise_tex := CosmoteerAssetsScript.get_sprite_standalone_texture("thruster_noise")
		var glow_tex := CosmoteerAssetsScript.get_sprite_texture("thruster_nozzle_glow")
		var all_thrusters: Array[PartData] = []
		all_thrusters.append_array(_cached_linear_thrusters)
		all_thrusters.append_array(_cached_rcs_thrusters)
		for part in all_thrusters:
			if part.hp <= 0.0 or not active_exhausts.has(part.uid):
				continue
			var exhaust_entry: Variant = active_exhausts.get(part.uid, null)
			if not (exhaust_entry is Dictionary):
				continue
			var spec := thruster_nozzle_spec(part.kind)
			if spec.is_empty():
				continue
			var jets: Array = exhaust_entry.get("jets", [exhaust_entry])
			var mounts := thruster_nozzle_mounts(part)
			var active_pairs: Array[Dictionary] = []
			if mounts.is_empty():
				# rcs_thruster 등 동적 포트
				var c_loc := _part_geom_center_local(part)
				for jet in jets:
					if not (jet is Dictionary):
						continue
					var ji := float(jet.get("intensity", 0.0))
					var jd: Vector2 = jet.get("direction", Vector2.ZERO)
					if ji > 0.04 and jd.length_squared() > 0.01:
						var jdn := jd.normalized()
						active_pairs.append({"pos": c_loc + jdn * (cell_px * 0.34), "dir": jdn, "intensity": ji})
			elif mounts.size() == 1:
				var m0 := mounts[0]
				var ji := float(exhaust_entry.get("intensity", 0.0))
				if ji > 0.04:
					active_pairs.append({"pos": m0.pos_local as Vector2, "dir": m0.dir_local as Vector2, "intensity": ji})
			else:
				# cosmo_thruster_2way 등 다중 물리 노즐: 활성 제트 방향과 일치하는 물리 노즐에만 점화
				for m_item in mounts:
					var mdir: Vector2 = m_item.dir_local
					var best_int := 0.0
					for jet in jets:
						if not (jet is Dictionary):
							continue
						var jd: Vector2 = jet.get("direction", Vector2.ZERO)
						if jd.length_squared() > 0.01:
							var align := jd.normalized().dot(mdir)
							if align > 0.35:
								best_int = maxf(best_int, float(jet.get("intensity", 0.0)) * clampf(align, 0.5, 1.0))
					if best_int > 0.04:
						active_pairs.append({"pos": m_item.pos_local as Vector2, "dir": mdir, "intensity": best_int})

			if active_pairs.is_empty():
				continue
			var is_blocked := bool(_cached_exhaust_blocked.get(part.uid, false))
			var er_buff := 0.52 if _is_thruster_engine_room_buffed(part) else 0.0
			var od_buff := 0.45 if overdrive_active else 0.0
			var buff_amt := clampf(float(spec.base_buff) + er_buff + od_buff, 0.0, 1.0)
			var plume_key := str(spec.plume_key)
			var ptex := CosmoteerAssetsScript.get_sprite_standalone_texture(plume_key)
			var use_tex_f := 1.0 if (ptex != null and noise_tex != null) else 0.0
			var draw_tex: Texture2D = ptex if ptex != null else _get_plume_white_tex()
			var tex_sz := draw_tex.get_size()
			var hot_c: Color = spec.hot
			var cold_c: Color = spec.cold
			var center_c: Color = spec.center
			if overdrive_active:
				hot_c = hot_c.lerp(Color(1.0, 0.78, 0.25, 1.0), 0.45)
				center_c = Color(1.0, 1.0, 0.96, 1.0)
			for ap in active_pairs:
				var p_pos: Vector2 = ap.pos
				var p_dir: Vector2 = ap.dir
				var p_int: float = clampf(float(ap.intensity), 0.0, 1.5)
				var flicker := 0.93 + 0.10 * sin(now_s * 34.0 + float(part.uid) * 2.3 + float(used_p) * 1.7)
				var len_scale := (0.48 + 0.62 * p_int) * (1.0 + buff_amt * 0.34) * (0.48 if is_blocked else 1.0) * flicker
				var wid_scale := (0.76 + 0.28 * p_int) * (1.0 + buff_amt * 0.16)
				var plen_px := float(spec.plume_len_cells) * cell_px * len_scale
				var pwid_px := float(spec.plume_wid_cells) * cell_px * wid_scale

				var sp := _acquire_plume_sprite(used_p)
				used_p += 1
				sp.texture = draw_tex
				sp.offset = Vector2(0.0, -tex_sz.y * 0.5)
				# 노즐 안쪽으로 3px 밀착 장착해 금속 노즐 립 아래에서 플룸이 빈틈없이 뿜어지도록 정렬
				sp.position = p_pos - p_dir * 3.0
				sp.rotation = p_dir.angle()
				sp.scale = Vector2(plen_px / maxf(1.0, tex_sz.x), pwid_px / maxf(1.0, tex_sz.y))
				if sp.material is ShaderMaterial:
					var sm := sp.material as ShaderMaterial
					sm.set_shader_parameter("hot_color", hot_c)
					sm.set_shader_parameter("cold_color", cold_c)
					sm.set_shader_parameter("center_color", center_c)
					sm.set_shader_parameter("activation", clampf(p_int * (1.0 + buff_amt * 0.38), 0.0, 1.6))
					sm.set_shader_parameter("buff_amount", buff_amt)
					sm.set_shader_parameter("use_plume_tex", use_tex_f)
					if ptex != null:
						sm.set_shader_parameter("plume_tex", ptex)
					if noise_tex != null:
						sm.set_shader_parameter("noise_tex", noise_tex)
				sp.visible = true

				if glow_tex != null:
					var gsp := _acquire_glow_sprite(used_g)
					used_g += 1
					gsp.texture = glow_tex
					var g_px := float(spec.glow_cells) * cell_px * (0.78 + 0.32 * p_int) * (1.0 + buff_amt * 0.22)
					var g_sz := glow_tex.get_size()
					gsp.position = p_pos + p_dir * 2.5
					gsp.scale = Vector2(g_px / maxf(1.0, g_sz.x), g_px / maxf(1.0, g_sz.y))
					gsp.modulate = Color(hot_c.r, hot_c.g, hot_c.b, clampf((0.46 + 0.34 * p_int) * flicker, 0.0, 0.92))
					gsp.visible = true

	for pi in range(used_p, _plume_sprites.size()):
		_plume_sprites[pi].visible = false
	for gi in range(used_g, _glow_sprites.size()):
		_glow_sprites[gi].visible = false

func sync_exhaust_particles() -> void:
	_sync_thruster_plume_nodes()
	if exhaust_particles.is_empty():
		return
	for uid in exhaust_particles:
		var entry: Dictionary = exhaust_particles[uid]
		var part := model.part_by_uid(int(uid))
		var exhaust: Dictionary = active_exhausts.get(uid, {})
		var jets: Array = exhaust.get("jets", [exhaust] if not exhaust.is_empty() else [])
		var nozzles: Array = entry.get("nozzles", [entry])
		var mounts: Array[Dictionary] = thruster_nozzle_mounts(part) if part != null else ([] as Array[Dictionary])
		for index in nozzles.size():
			var jet: Dictionary = jets[index] if index < jets.size() else {}
			var mount_override: Dictionary = {}
			if not mounts.is_empty():
				if mounts.size() == 1:
					mount_override = mounts[0]
				elif not jet.is_empty():
					var jd: Vector2 = jet.get("direction", Vector2.ZERO)
					var best_align := -2.0
					for m_i in mounts:
						var al := jd.normalized().dot(m_i.dir_local as Vector2) if jd.length_squared() > 0.01 else 0.0
						if al > best_align:
							best_align = al
							mount_override = m_i
			sync_exhaust_nozzle(nozzles[index], jet, mount_override)
		entry.effect_visible = false
		entry.effect_tier = 0
		for nozzle in nozzles:
			entry.effect_visible = entry.effect_visible or nozzle.effect_visible
			entry.effect_tier = maxi(int(entry.effect_tier), int(nozzle.effect_tier))
		exhaust_particles[uid] = entry

func sync_exhaust_nozzle(entry: Dictionary, exhaust: Dictionary, mount_override: Dictionary = {}) -> void:
	var direction: Vector2 = mount_override.get("dir_local", exhaust.get("direction", Vector2.LEFT))
	var tier := exhaust_effect_tier(float(exhaust.get("intensity", 0.0)))
	var is_vis := tier > 0 and render_view_mode != "crew_walk"
	var was_visible := bool(entry.get("effect_visible", false))
	for particle in [entry.fire, entry.smoke]:
		if not is_instance_valid(particle):
			continue
		if was_visible and not is_vis:
			particle.restart()
		particle.visible = is_vis
		particle.emitting = is_vis
		if is_vis:
			particle.direction = direction
			if mount_override.has("pos_local"):
				particle.position = (mount_override.pos_local as Vector2) + direction * 4.0
			else:
				particle.position = entry.base_position + direction * VisualData.THRUSTER_NOZZLE_OFFSET
			configure_exhaust_particle(particle, particle == entry.smoke, tier)
		else:
			particle.position = entry.base_position
	entry.effect_visible = is_vis
	entry.effect_tier = tier

func exhaust_effect_tier(intensity: float) -> int:
	if intensity < float(VisualData.THRUSTER_EFFECT_MIN_INTENSITY):
		return 0
	for index in VisualData.THRUSTER_EFFECT_TIER_CUTOFFS.size():
		if intensity < float(VisualData.THRUSTER_EFFECT_TIER_CUTOFFS[index]):
			return index + 1
	return VisualData.THRUSTER_EFFECT_TIER_CUTOFFS.size() + 1

func configure_exhaust_particle(particle: CPUParticles2D, smoke: bool, tier: int) -> void:
	if int(particle.get_meta("effect_tier", -1)) == tier:
		return
	var base_amt := int(VisualData.THRUSTER_EFFECT_SMOKE_AMOUNT[tier] if smoke else VisualData.THRUSTER_EFFECT_FIRE_AMOUNT[tier])
	var speed_scale := float(VisualData.THRUSTER_EFFECT_SPEED_SCALE[tier])
	var size_scale := float(VisualData.THRUSTER_EFFECT_SIZE_SCALE[tier])
	particle.amount = clampi(int(round(float(base_amt) * 0.45)), 1, 14)
	particle.initial_velocity_min = (32.0 if smoke else 110.0) * speed_scale
	particle.initial_velocity_max = (68.0 if smoke else 180.0) * speed_scale
	particle.scale_amount_min = (0.18 if smoke else 0.22) * size_scale
	particle.scale_amount_max = (0.42 if smoke else 0.48) * size_scale
	particle.modulate = Color(1.0, 0.72, 0.34, float(VisualData.THRUSTER_EFFECT_ALPHA[tier]) * 0.78) if not smoke else Color(1.0, 1.0, 1.0, float(VisualData.THRUSTER_EFFECT_ALPHA[tier]))
	particle.set_meta("effect_tier", tier)

func module_force_offset(part: PartData) -> Vector2:
	return module_local_center(part)

func actuator_force(kind: String) -> float:
	var force := 0.0
	var bucket: Array[PartData] = _cached_rcs_thrusters if kind == "turn" else _cached_linear_thrusters
	for part in bucket:
		if part.hp > 0.0 and str(part.spec().get("actuator", "")) == kind:
			force += effective_module_thrust(part)
	return force

func max_linear_speed() -> float:
	var thrust_to_mass := (actuator_force("forward") + actuator_force("reverse")) / maxf(mass, 0.1)
	return maxf(float(PhysicsData.MAX_LINEAR_SPEED_MIN), float(PhysicsData.MAX_LINEAR_SPEED_BASE) * thrust_to_mass / float(PhysicsData.MAX_SPEED_REFERENCE_THRUST_PER_MASS))

func _apply_weapon_recoil(part: PartData, shot_dir: Vector2, weapon_kind: String) -> void:
	weapon_recoil[part.uid] = 1.0
	var mag: float = float(PhysicsData.WEAPON_RECOIL_IMPULSE.get(weapon_kind, 14.0))
	var dir := shot_dir.normalized() if shot_dir.length_squared() > 0.0001 else Vector2.RIGHT.rotated(rotation)
	apply_impulse(-dir * mag, module_force_offset(part).rotated(rotation))

func _part_geom_center_local(part: PartData) -> Vector2:
	var cells := part.cells()
	if cells.is_empty():
		return module_local_center(part)
	var min_v := Vector2(INF, INF)
	var max_v := Vector2(-INF, -INF)
	for c in cells:
		min_v.x = minf(min_v.x, float(c.x))
		min_v.y = minf(min_v.y, float(c.y))
		max_v.x = maxf(max_v.x, float(c.x))
		max_v.y = maxf(max_v.y, float(c.y))
	return ((min_v + max_v) * 0.5) * BalanceData.CELL

static func weapon_firing_arc_deg(kind: String) -> float:
	var spec := BalanceData.weapon_spec(kind)
	if spec.has("firing_arc_deg"):
		return clampf(float(spec.get("firing_arc_deg", 120.0)), 0.0, 360.0)
	var motion := CosmoteerWeaponRigs.get_weapon_motion(kind)
	if motion.has("firing_arc_deg") and float(motion.get("firing_arc_deg", 0.0)) > 0.0:
		return clampf(float(motion.get("firing_arc_deg", 120.0)), 0.0, 360.0)
	if kind == "missile_launcher":
		return 90.0
	if kind == "mini_missile_launcher":
		return 60.0
	return 120.0

func railgun_chain_stats(launcher: PartData) -> Dictionary:
	var accels := 0
	var has_loader := false
	if launcher == null or launcher.kind != "railgun" or model == null:
		return {"accelerators": 0, "has_loader": false, "damage_mult": 1.0, "speed_mult": 1.0, "penetration_bonus": 0.0}
	var fire_dir := Vector2.RIGHT.rotated(float(launcher.quarter_turn) * PI * 0.5)
	var back_step := Vector2i(roundi(-fire_dir.x), roundi(-fire_dir.y))
	if back_step == Vector2i.ZERO:
		return {"accelerators": 0, "has_loader": false, "damage_mult": 1.0, "speed_mult": 1.0, "penetration_bonus": 0.0}
	var cur := launcher
	var visited := {launcher.uid: true}
	for _hop in 16:
		var next_part: PartData = null
		for c in cur.cells():
			var probe_c: Vector2i = c + back_step
			var nb := model.part_at(probe_c)
			if nb != null and nb.hp > 0.0 and not visited.has(nb.uid) and nb.quarter_turn == launcher.quarter_turn:
				if nb.kind == "cosmo_railgun_accelerator" or nb.kind == "cosmo_railgun_loader":
					next_part = nb
					break
		if next_part == null:
			break
		visited[next_part.uid] = true
		if next_part.kind == "cosmo_railgun_accelerator":
			accels += 1
			cur = next_part
		elif next_part.kind == "cosmo_railgun_loader":
			has_loader = true
			break
	return {
		"accelerators": accels,
		"has_loader": has_loader,
		"damage_mult": 1.0 + float(accels) * 0.25 + (0.15 if has_loader else 0.0),
		"speed_mult": 1.0 + float(accels) * 0.18 + (0.08 if has_loader else 0.0),
		"penetration_bonus": float(accels) * 5.0 + (3.0 if has_loader else 0.0),
	}

func can_track_turret_target() -> bool:
	return turret_target != Vector2.ZERO and (not freeze or allow_turret_aim_while_frozen)

func get_part_drawn_turret_angle_local(part: PartData) -> float:
	if part == null:
		return 0.0
	var default_aim := float(part.quarter_turn) * PI * 0.5
	if not can_track_turret_target():
		return default_aim
	var rig := CosmoteerWeaponRigs.get_rig(part.kind)
	var turret_scale := weapon_turret_scale_for_kind(part.kind)
	var cell_px := BalanceData.CELL * 0.96 * turret_scale
	var center_local := _part_geom_center_local(part)
	var hull_rot := float(part.quarter_turn) * PI * 0.5 + PI * 0.5
	var piv_off_calc: Vector2 = (rig.get("pivot", Vector2.ZERO) as Vector2) if not rig.is_empty() else Vector2.ZERO
	var t_pivot_local := center_local + (piv_off_calc * cell_px).rotated(hull_rot)
	return clamped_turret_aim_local(part, turret_target, t_pivot_local)

func clamped_turret_aim_local(part: PartData, target_world: Vector2, pivot_local: Vector2 = Vector2.INF) -> float:
	var default_aim := float(part.quarter_turn) * PI * 0.5
	if target_world == Vector2.ZERO:
		return default_aim
	var piv := pivot_local if pivot_local.is_finite() else _part_geom_center_local(part)
	var delta_vec := to_local(target_world) - piv
	if delta_vec.length_squared() <= 1.0:
		return default_aim
	var desired_local := delta_vec.angle()
	var arc_deg := weapon_firing_arc_deg(part.kind)
	if arc_deg >= 359.5:
		return desired_local
	var half_arc := deg_to_rad(arc_deg * 0.5)
	var diff := angle_difference(default_aim, desired_local)
	return default_aim + clampf(diff, -half_arc, half_arc)

func _record_weapon_fire_motion(part: PartData, target: Vector2) -> Dictionary:
	var scnt: int = int(weapon_shot_count.get(part.uid, 0))
	var bidx := posmod(scnt, 2)
	weapon_shot_count[part.uid] = scnt + 1
	weapon_shot_age[part.uid] = 0.0
	if not weapon_barrel_age.has(part.uid):
		weapon_barrel_age[part.uid] = [99.0, 99.0]
	var ba: Array = weapon_barrel_age[part.uid]
	ba[bidx] = 0.0
	if part.kind == "cosmo_chaingun":
		weapon_spin[part.uid] = minf(1.0, float(weapon_spin.get(part.uid, 0.25)) + 0.32)

	var rig := CosmoteerWeaponRigs.get_rig(part.kind)
	var center_local := _part_geom_center_local(part)
	var sprite_rot := float(part.quarter_turn) * PI * 0.5 + PI * 0.5
	var piv_off: Vector2 = (rig.get("pivot", Vector2.ZERO) as Vector2) if not rig.is_empty() else Vector2.ZERO
	var pivot_local := center_local + (piv_off * BalanceData.CELL * weapon_turret_scale_for_kind(part.kind)).rotated(sprite_rot)
	var pivot_world := to_global(pivot_local)
	var aim_local := clamped_turret_aim_local(part, target, pivot_local)
	var shot_dir := Vector2.RIGHT.rotated(global_rotation + aim_local)
	var muzzle_fl := CosmoteerWeaponRigs.muzzle_local_offset(part.kind, scnt)
	var muzzle_world := CosmoteerWeaponRigs.muzzle_world_from_pivot(pivot_world, shot_dir, muzzle_fl, BalanceData.CELL * 0.85 * weapon_turret_scale_for_kind(part.kind)) if not rig.is_empty() else pivot_world
	return {
		"source": muzzle_world,
		"dir": shot_dir,
		"barrel_idx": scnt,
		"rig": rig,
	}

func fire_primary_weapons(target: Vector2) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	if laser_cooldown > 0.0 or heat > 100.0:
		return result
	var lasers: Array = []
	var ballistics: Array = []
	var cosmo_weapons: Array = []
	for part in model.parts:
		if part.hp <= 0.0:
			continue
		if interior != null and not interior.is_part_powered(part.uid):
			continue
		if part.kind == "laser":
			lasers.append(part)
		elif part.kind == "machine_gun" or part.kind == "railgun":
			ballistics.append(part)
		elif part.kind.begins_with("cosmo_") and BalanceData.WEAPONS.has(part.kind):
			cosmo_weapons.append(part)
	if lasers.is_empty() and ballistics.is_empty() and cosmo_weapons.is_empty():
		return result
	var laser_spec := BalanceData.weapon_spec("laser")
	laser_cooldown = float(laser_spec.get("cooldown", 0.28)) * (0.58 if overdrive_active else 1.0)
	heat += (float(laser_spec.get("heat", 11.0)) + float(lasers.size() + cosmo_weapons.size()) * 2.5) * (0.65 if overdrive_active else 1.0)
	turret_target = target
	for part in lasers:
		var m := _record_weapon_fire_motion(part, target)
		var source: Vector2 = m.source
		var shot_dir: Vector2 = m.dir
		var rig: Dictionary = m.rig
		_apply_weapon_recoil(part, shot_dir, "laser")
		result.append({
			"position": source,
			"velocity": linear_velocity + shot_dir * float(laser_spec.get("speed", 720.0)),
			"fire_dir": shot_dir,
			"damage": float(laser_spec.get("damage", 7.0)),
			"color": Color(str(rig.get("glow", "ff92e8"))),
			"team": "player" if is_player else "enemy",
			"kind": "laser",
			"life": float(laser_spec.get("life", 2.25)),
			"shield_mult": float(laser_spec.get("shield_mult", 1.0)),
			"penetration": float(laser_spec.get("penetration", 0.0)),
			"shot_sprite": str(rig.get("shot_sprite", laser_spec.get("shot_sprite", ""))),
			"muzzle_sprite": str(rig.get("muzzle_sprite", "muzzle_laser_small")),
			"hit_sprite": str(rig.get("hit_sprite", "hit_laser_small")),
			"trail": str(rig.get("trail", "laser_glow")),
			"barrel_idx": int(m.barrel_idx),
		})
	for part in ballistics:
		var tuning: Dictionary = BalanceData.weapon_spec(part.kind)
		var bcost := int(tuning.get("ammo_cost", 1))
		if interior != null and not interior.consume_weapon_mag(part.uid, bcost):
			continue
		if interior == null and not model.consume_ammo("bullet", bcost):
			continue
		var m := _record_weapon_fire_motion(part, target)
		var source: Vector2 = m.source
		var shot_dir: Vector2 = m.dir
		var rig: Dictionary = m.rig
		var rg_chain := railgun_chain_stats(part) if part.kind == "railgun" else {"damage_mult": 1.0, "speed_mult": 1.0, "penetration_bonus": 0.0}
		_apply_weapon_recoil(part, shot_dir, part.kind)
		result.append({
			"position": source,
			"velocity": linear_velocity + shot_dir * float(tuning.get("speed", 760.0)) * float(rg_chain.speed_mult),
			"fire_dir": shot_dir,
			"damage": float(tuning.get("damage", 4.0)) * float(rg_chain.damage_mult),
			"color": Color("62e8ff") if part.kind == "railgun" else Color("ff9b52"),
			"team": "player" if is_player else "enemy",
			"kind": part.kind,
			"life": float(tuning.get("life", 1.8)),
			"shield_mult": float(tuning.get("shield_mult", 1.0)),
			"penetration": float(tuning.get("penetration", 15.0 if part.kind == "railgun" else 0.0)) + float(rg_chain.penetration_bonus),
			"shot_sprite": str(rig.get("shot_sprite", tuning.get("shot_sprite", ""))),
			"muzzle_sprite": str(rig.get("muzzle_sprite", "muzzle_railgun" if part.kind == "railgun" else "muzzle_cannon")),
			"hit_sprite": str(rig.get("hit_sprite", "hit_railgun" if part.kind == "railgun" else "hit_cannon_med")),
			"trail": str(rig.get("trail", "railgun_rings" if part.kind == "railgun" else "cannon_smoke")),
			"barrel_idx": int(m.barrel_idx),
		})
	for part in cosmo_weapons:
		var cw: Dictionary = BalanceData.weapon_spec(part.kind)
		var m := _record_weapon_fire_motion(part, target)
		var source: Vector2 = m.source
		var shot_dir: Vector2 = m.dir
		var rig: Dictionary = m.rig
		_apply_weapon_recoil(part, shot_dir, "laser")
		result.append({
			"position": source,
			"velocity": linear_velocity + shot_dir * float(cw.get("speed", 760.0)),
			"fire_dir": shot_dir,
			"damage": float(cw.get("damage", 16.0)),
			"color": Color(str(rig.get("glow", cw.get("color", "ff92e8")))),
			"team": "player" if is_player else "enemy",
			"kind": part.kind,
			"life": float(cw.get("life", 2.2)),
			"shield_mult": float(cw.get("shield_mult", 1.0)),
			"penetration": float(cw.get("penetration", 0.0)),
			"shot_sprite": str(rig.get("shot_sprite", cw.get("shot_sprite", ""))),
			"muzzle_sprite": str(rig.get("muzzle_sprite", "")),
			"hit_sprite": str(rig.get("hit_sprite", "")),
			"trail": str(rig.get("trail", "")),
			"barrel_idx": int(m.barrel_idx),
		})
	return result

func fire_missile(target: Vector2) -> Dictionary:
	var mspec := BalanceData.weapon_spec("missile")
	if missile_cooldown > 0.0 or not has_part("missile_launcher"):
		return {}
	var launcher_part: PartData = null
	for p in model.parts:
		if p.kind == "missile_launcher" and p.hp > 0.0:
			launcher_part = p
			break
	if launcher_part == null:
		return {}
	if not model.consume_ammo("missile", int(mspec.get("ammo_cost", 2))):
		return {}
	missile_cooldown = float(mspec.get("cooldown", 0.72))
	var m := _record_weapon_fire_motion(launcher_part, target)
	var source: Vector2 = m.source
	var shot_dir: Vector2 = m.dir
	var rig: Dictionary = m.rig
	_apply_weapon_recoil(launcher_part, shot_dir, "missile")
	return {
		"position": source,
		"velocity": linear_velocity + shot_dir * float(mspec.get("speed", 460.0)),
		"fire_dir": shot_dir,
		"damage": float(mspec.get("damage", 30.0)),
		"color": Color("ffbd78"),
		"guided": true,
		"target": target,
		"team": "player" if is_player else "enemy",
		"kind": "missile",
		"life": float(mspec.get("life", 3.2)),
		"shield_mult": float(mspec.get("shield_mult", 1.0)),
		"penetration": float(mspec.get("penetration", 0.0)),
		"shot_sprite": str(rig.get("shot_sprite", mspec.get("shot_sprite", "shot_missile_he"))),
		"muzzle_sprite": str(rig.get("muzzle_sprite", "muzzle_missile")),
		"hit_sprite": str(rig.get("hit_sprite", "hit_missile_he")),
		"trail": str(rig.get("trail", "missile_plume")),
		"barrel_idx": int(m.barrel_idx),
	}

func fire_auto_mini_missiles(target: Vector2) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	if mini_missile_cooldown > 0.0:
		return result
	for part in model.parts:
		if part.hp <= 0.0 or part.kind != "mini_missile_launcher" or not model.consume_ammo("missile", int(BalanceData.WEAPONS.mini_missile.ammo_cost)):
			continue
		var source := to_global(module_local_center(part))
		var shot_dir := source.direction_to(target) if source.distance_squared_to(target) > 1.0 else Vector2.RIGHT.rotated(rotation)
		_apply_weapon_recoil(part, shot_dir, "mini_missile")
		result.append({"position": source, "velocity": linear_velocity + shot_dir * float(BalanceData.WEAPONS.mini_missile.speed), "damage": float(BalanceData.WEAPONS.mini_missile.damage), "color": Color("d7ed8e"), "team": "player" if is_player else "enemy", "kind": "mini_missile", "guided": true, "target": target, "life": float(BalanceData.WEAPONS.mini_missile.lock_seconds) + float(BalanceData.WEAPONS.mini_missile.range) / float(BalanceData.WEAPONS.mini_missile.speed)})
	if not result.is_empty():
		mini_missile_cooldown = float(BalanceData.WEAPONS.mini_missile.cooldown)
	return result

func has_part(kind: String) -> bool:
	for part in model.parts:
		if part.kind == kind and part.hp > 0.0:
			return true
	return false

func shield_max_layers() -> int:
	var base := model.shield_capacity()
	return mini(int(BalanceData.SHIELD.max_layers), base + shield_layer_bonus) if base > 0 else 0

func repair_all() -> void:
	if is_player:
		var bp: Array[Dictionary] = ShipModel.saved_player_blueprint if not ShipModel.saved_player_blueprint.is_empty() else initial_blueprint
		if not bp.is_empty():
			var prev_core := model.core_part()
			var preserve_max := prev_core.max_hp if prev_core != null else float(BalanceData.PLAYER.core_hp)
			model.diagonal_45 = ShipModel.saved_diagonal_45
			model.restore_from_blueprint(bp, preserve_max)
			refresh_mass()
			rebuild_exhaust_particles()
			rebuild_voxel_renderer()
			queue_redraw()
	for part in model.parts:
		part.hp = part.max_hp
		part.ammo = part.capacity
	if interior != null:
		interior.attach_model(model, true)
	shield_layers = shield_max_layers()
	shield_recharge_left = 0.0

func is_angle_shielded(local_angle: float) -> bool:
	if shield_layers <= 0:
		return false
	for part in model.parts:
		if int(part.spec().get("shield", 0)) <= 0 or part.hp <= 0.0:
			continue
		var gen_angle: float = float(part.quarter_turn) * PI * 0.5
		if absf(wrapf(local_angle - gen_angle, -PI, PI)) <= PhysicsData.SHIELD_ARC_HALF_ANGLE:
			return true
	return false

func try_absorb_directional_shield(impact_world: Vector2, hit_velocity: Vector2 = Vector2.ZERO) -> bool:
	if shield_layers <= 0:
		return false
	var local_hit := to_local(impact_world)
	var hit_angle := 0.0
	if local_hit.length_squared() > 4.0:
		hit_angle = local_hit.angle()
	elif hit_velocity.length_squared() > 0.01:
		hit_angle = (-hit_velocity.rotated(-rotation)).angle()
	for part in model.parts:
		if int(part.spec().get("shield", 0)) <= 0 or part.hp <= 0.0:
			continue
		var gen_angle: float = float(part.quarter_turn) * PI * 0.5
		if absf(wrapf(hit_angle - gen_angle, -PI, PI)) <= PhysicsData.SHIELD_ARC_HALF_ANGLE:
			shield_layers -= 1
			shield_recharge_left = maxf(float(BalanceData.SHIELD.min_recharge), float(BalanceData.SHIELD.base_recharge) - shield_recharge_reduction)
			shield_arc_flash[part.uid] = 1.0
			queue_redraw()
			return true
	return false

func pop_volatile_blasts() -> Array[Dictionary]:
	var out: Array[Dictionary] = last_volatile_blasts.duplicate(true)
	last_volatile_blasts.clear()
	return out

func damage_part(part: PartData, damage: float, hit_velocity: Vector2 = Vector2.ZERO, impact_world: Variant = null, bypass_shield: bool = false, impact_impulse_override: float = -1.0, _chain_depth: int = 0) -> Array[PartData]:
	last_hit_shield_absorbed = false
	last_damage_leftover = 0.0
	if part == null or model.part_by_uid(part.uid) == null:
		return []
	var world_pt: Vector2 = impact_world if impact_world is Vector2 else to_global(module_local_center(part))
	var impulse_mag: float = impact_impulse_override if impact_impulse_override >= 0.0 else clampf(damage * 2.8, 10.0, 150.0)

	if not bypass_shield and try_absorb_directional_shield(world_pt, hit_velocity):
		last_hit_shield_absorbed = true
		if hit_velocity.length_squared() > 0.01 and impulse_mag > 0.0:
			apply_impulse(hit_velocity.normalized() * impulse_mag * 0.45, (world_pt - global_position))
		return []

	if hit_velocity.length_squared() > 0.01 and impulse_mag > 0.0:
		apply_impulse(hit_velocity.normalized() * impulse_mag, (world_pt - global_position))

	var pre_hp: float = part.hp
	var is_core_part := ShipModel.is_core_kind(part.kind)
	if pre_hp <= 0.0:
		part.hp = 0.0
		if not is_core_part and damage > 0.0:
			last_damage_leftover = damage * 0.85
		return []
	part.hp = maxf(0.0, part.hp - damage)
	if interior != null and damage > 0.0:
		var hit_cell := local_cell_at(world_pt)
		if not (hit_cell in part.cells()):
			hit_cell = part.cell
		interior.damage_energy_pipe_at(hit_cell, damage * 1.85, 0.85 if damage >= 24.0 else 0.0)
	if part.hp > 0.0:
		# 타격 시 데미지를 입은 해당 파트만 국소 진동 (함선 전체 진동은 완전 파괴 시에만 사용!)
		if damage > 0.0:
			part_hit_shake[part.uid] = {
				"amp": clampf(2.2 + damage * 0.07, 2.2, 5.2),
				"ttl": 0.16,
				"max_ttl": 0.16,
			}
		if interior != null and damage > 0.0:
			interior.notify_part_damaged(part)
		queue_redraw()
		return []

	if not is_core_part and damage > pre_hp:
		last_damage_leftover = (damage - pre_hp) * 0.85

	# 파괴된 파츠도 선체에서 떨어지지 않고 망가진 상태(hp = 0)로 붙어 있으며, 무기·배관·발전·방어막 등 기능만 정지된다.
	part.hp = 0.0
	model.mark_dirty()
	if is_core_part:
		# 함선 완전 파괴(코어 HP 0) 시에만 함선 전체 진동 발동!
		break_shake = VisualData.STRUCTURE_BREAK_SHAKE * 1.35
		break_shake_time = 0.38
		if interior != null:
			interior._mark_interior_topology_dirty()
			interior.step_power_grid(0.0)
		refresh_mass()
		mark_hull_visual_dirty()
		queue_redraw()
		return []

	# 개별 파츠 파괴 시에도 해당 파트만 국소 진동 (함선 전체 진동 금지!)
	part_hit_shake[part.uid] = {
		"amp": VisualData.WEAPON_BREAK_SHAKE if part.kind in ["laser", "missile_launcher", "mini_missile_launcher", "machine_gun", "railgun"] else VisualData.STRUCTURE_BREAK_SHAKE,
		"ttl": 0.20,
		"max_ttl": 0.20,
	}
	if interior != null:
		for rc in part.cells():
			interior.damage_energy_pipe_at(rc, 999.0)
		interior.part_powered[part.uid] = false
		interior.part_status[part.uid] = "BROKEN"
		interior.notify_part_damaged(part)
		interior._mark_interior_topology_dirty()
		interior.step_power_grid(0.0)

	# Cosmoteer 스타일 휘발성 모듈 & 원자로 대폭발 (주변 반경 광역 피해 + 격벽/방화벽 감쇠)
	if _chain_depth < 2 and PhysicsData.VOLATILE_EXPLOSION_DAMAGE.has(part.kind):
		var base_blast: float = float(PhysicsData.VOLATILE_EXPLOSION_DAMAGE[part.kind])
		var fill_scale := 1.0
		if part.capacity > 0:
			fill_scale = 0.5 + 0.5 * clampf(float(part.ammo) / maxf(float(part.capacity), 1.0), 0.0, 1.0)
		var blast_dmg: float = base_blast * fill_scale
		var blast_rad_cells: float = float(PhysicsData.REACTOR_EXPLOSION_RADIUS_CELLS.get(part.kind, 1.35))
		last_volatile_blasts.append({
			"world_pos": to_global(module_local_center(part)),
			"kind": part.kind,
			"damage": blast_dmg,
			"radius_cells": blast_rad_cells,
		})
		var neighbor_uids := {}
		var r_center := Vector2(part.cell)
		for cand in model.parts:
			if cand.uid == part.uid or cand.hp <= 0.0:
				continue
			var d_cells := r_center.distance_to(Vector2(cand.cell))
			if d_cells <= blast_rad_cells:
				neighbor_uids[cand.uid] = d_cells
		for n_uid in neighbor_uids.keys():
			var n_part: PartData = model.part_by_uid(int(n_uid))
			if n_part != null and n_part.hp > 0.0:
				var d_cells := float(neighbor_uids[n_uid])
				var falloff := clampf(1.0 - (d_cells / maxf(1.2, blast_rad_cells)) * 0.65, 0.25, 1.0)
				var wall_mult := interior.edge_blast_mult(part.cell, n_part.cell) if interior != null else 1.0
				damage_part(n_part, blast_dmg * falloff * wall_mult, Vector2.ZERO, to_global(module_local_center(n_part)), true, 0.0, _chain_depth + 1)

	refresh_mass()
	rebuild_exhaust_particles()
	rebuild_voxel_renderer()
	mark_hull_visual_dirty()
	queue_redraw()
	return []

func alive() -> bool:
	if is_destroying or model == null:
		return false
	var core := model.core_part()
	return core != null and core.hp > 0.0

func begin_destruction() -> void:
	if is_destroying:
		return
	is_destroying = true
	# 함선 완전 파괴 시에만 함선 전체 진동 발동!
	break_shake = VisualData.STRUCTURE_BREAK_SHAKE * 1.45
	break_shake_time = 0.48
	active_exhausts.clear()
	sync_exhaust_particles()
	# 파괴 연출 중에도 함선이 완전히 사라지기 전까지는 물리 충돌을 유지한다.
	# (finish_ship_destruction 에서 최종 소멸 시 collision_layer/mask = 0 처리)

func part_shake_offset(uid: int) -> Vector2:
	if not part_hit_shake.has(uid):
		return Vector2.ZERO
	var rec: Dictionary = part_hit_shake[uid]
	var ttl := float(rec.get("ttl", 0.0))
	if ttl <= 0.0:
		return Vector2.ZERO
	var ratio := clampf(ttl / maxf(0.01, float(rec.get("max_ttl", 0.16))), 0.0, 1.0)
	var amp := float(rec.get("amp", 3.0)) * ratio
	var t := float(Time.get_ticks_msec())
	return Vector2(sin(t * 0.19 + float(uid) * 1.7), cos(t * 0.25 + float(uid) * 2.3)) * amp

func local_cell_at(world_point: Vector2) -> Vector2i:
	var local := to_local(world_point)
	return Vector2i(roundi(local.x / BalanceData.CELL), roundi(local.y / BalanceData.CELL))

# ==============================================================================
# Cosmoteer Architectural Cutaway & Unified Starship Hull Renderer
# ==============================================================================

func _draw() -> void:
	var shake := Vector2.ZERO
	if break_shake_time > 0.0:
		shake = Vector2(sin(Time.get_ticks_msec() * 0.11), cos(Time.get_ticks_msec() * 0.16)) * break_shake
	if is_instance_valid(_static_hull_layer):
		_static_hull_layer.position = shake
		_static_hull_layer.visible = not VisualData.USE_VOXEL_MESH_RENDERER
	if is_instance_valid(_thruster_plume_layer):
		_thruster_plume_layer.position = shake
	if is_instance_valid(_thruster_glow_layer):
		_thruster_glow_layer.position = shake
	if is_instance_valid(voxel_renderer):
		voxel_renderer.position = shake
	if overdrive_active and render_view_mode != "crew_walk":
		var pulse := 0.5 + 0.5 * sin(Time.get_ticks_msec() * 0.014)
		draw_arc(shake, hull_bound_radius + 7.0, 0.0, TAU, 28, Color(1.0, 0.82, 0.32, 0.34 + 0.22 * pulse), 2.8)

	if not VisualData.USE_VOXEL_MESH_RENDERER:
		_draw_cosmoteer_ship(shake, _cached_occupied)

	if not VisualData.use_textured_design:
		for part in model.parts:
			var center := module_local_center(part) + shake
			draw_set_transform(center, VisualData.module_label_rotation(self))
			draw_rect(Rect2(Vector2(-21, -10), Vector2(42, 20)), Color("071221", 0.90), true)
			draw_string(ThemeDB.fallback_font, Vector2(-20, 4), VisualData.module_debug_label(part.kind), HORIZONTAL_ALIGNMENT_CENTER, 40, 10, Color.WHITE)
			var fraction := clampf(part.hp / maxf(part.max_hp, 0.001), 0.0, 1.0)
			draw_rect(Rect2(Vector2(-16, 12), Vector2(32 * fraction, 3)), Color("82e7c6") if fraction > 0.5 else Color("ff927d"), true)
			draw_set_transform(Vector2.ZERO)

	if render_view_mode != "crew_walk":
		_draw_directional_shields(shake)

func _is_wedge_part(part: PartData) -> bool:
	var shape_id := str(part.spec().get("shape", ""))
	return shape_id == "triangle" or shape_id == "triangle-long"

func _wedge_polygon_for_cell(cell: Vector2i, part: PartData, shake: Vector2, hull_cells: Dictionary) -> PackedVector2Array:
	var half: float = BalanceData.CELL * 0.5
	var center: Vector2 = Vector2(cell) * BalanceData.CELL + shake
	var rot: float = float(part.quarter_turn) * PI * 0.5
	var has_up := hull_cells.has(cell + Vector2i.UP)
	var has_down := hull_cells.has(cell + Vector2i.DOWN)
	var local_pts: Array[Vector2] = []
	if has_up and not has_down:
		local_pts = [Vector2(-half, -half), Vector2(half, -half), Vector2(-half, half)]
	elif has_down and not has_up:
		local_pts = [Vector2(-half, -half), Vector2(half, half), Vector2(-half, half)]
	else:
		# 정면 충각 함수(Prow Wedge): 뒤쪽(-X) 면은 선체와 완전히 밀착되고 앞쪽(+X)으로 예리하게 수렴
		local_pts = [Vector2(-half, -half), Vector2(half, 0.0), Vector2(-half, half)]
	var out := PackedVector2Array()
	for pt in local_pts:
		out.append(center + pt.rotated(rot))
	return out

static func sprite_draw_box_cells(kind: String, span_cells: Vector2, quarter_turn: int) -> Dictionary:
	# 코스모티어 원작 physical_rect 규칙: 설치 풋프린트 너머 외부 돌출 노즐을 원작 비율로 렌더한다.
	match kind:
		"cosmo_thruster_2way":
			# 원작 size=[2,2], physical_rect=[0,0,1,1] (좌상단 1x1 본체 + 우측/하단 2방향 돌출 노즐)
			return {"size_cells": Vector2(2.0, 2.0), "offset_cells": Vector2(0.5, 0.5)}
		"cosmo_thruster_small":
			# 원작 size=[1,2], physical_rect=[0,0,1,1] (상단 1x1 본체 + 하단 1칸 돌출 노즐)
			return {"size_cells": Vector2(1.0, 2.0), "offset_cells": Vector2(0.0, 0.5)}
		"cosmo_thruster_med":
			# 원작 size=[1,3], physical_rect=[0,0,1,2] (1x2 본체 + 하단 1칸 돌출 노즐)
			return {"size_cells": Vector2(1.0, 3.0), "offset_cells": Vector2(0.0, 0.5)}
		"cosmo_thruster_large":
			# 원작 size=[2,3], physical_rect=[0,0,2,2] (2x2 본체 + 하단 1칸 돌출 대형 노즐)
			return {"size_cells": Vector2(2.0, 3.0), "offset_cells": Vector2(0.0, 0.5)}
		"cosmo_thruster_boost":
			# 원작 size=[2,5], physical_rect=[0,0,2,3] (1x2 본체 + 하단 1.33칸 돌출 애프터버너 벨)
			return {"size_cells": Vector2(1.15, 3.33), "offset_cells": Vector2(0.0, 0.665)}
	var base_sz := Vector2(span_cells.y, span_cells.x) if (posmod(quarter_turn, 2) == 0) else span_cells
	return {"size_cells": base_sz, "offset_cells": Vector2.ZERO}

static func weapon_turret_scale_for_kind(kind: String) -> float:
	# 우리 게임 축소 풋프린트 대비 원작 Cosmoteer 포탑 비율 정합
	match kind:
		"cosmo_cannon_deck":
			return 0.58
		"laser":
			return 0.66
		"cosmo_chaingun":
			return 0.58
		"railgun":
			return 0.86
		"cosmo_cannon_large":
			return 0.72
		"cosmo_heavy_laser":
			return 0.72
		"cosmo_flak":
			return 0.68
		"cosmo_resonance_turret":
			return 0.70
		"cosmo_disruptor", "cosmo_cannon_med", "machine_gun", "cosmo_mining_laser":
			return 0.78
		"cosmo_ion_beam":
			return 0.75
		"cosmo_pd":
			return 0.85
	return 1.0

func _draw_static_cosmoteer_hull(canvas: CanvasItem) -> void:
	if VisualData.USE_VOXEL_MESH_RENDERER or model == null or model.parts.is_empty():
		return
	var hull_cells: Dictionary = _cached_occupied
	var half: float = BalanceData.CELL * 0.5
	var full := Vector2.ONE * BalanceData.CELL

	# Pass 0: 선체 통합 외곽 그림자 (조립·파손 시에만 1회 렌더)
	var shadow_offset := Vector2(3.0, 5.0)
	for part in model.parts:
		if _is_wedge_part(part):
			for cell in part.cells():
				var poly := _wedge_polygon_for_cell(cell, part, shadow_offset, hull_cells)
				canvas.draw_colored_polygon(poly, Color(0.01, 0.02, 0.05, 0.52))
		else:
			for cell in part.cells():
				var rect := Rect2(Vector2(cell) * BalanceData.CELL + shadow_offset - Vector2.ONE * half, full)
				canvas.draw_rect(rect, Color(0.01, 0.02, 0.05, 0.52), true)

	# Pass 1: 무봉제(Flush 42x42) 내부 데크 바닥 타일 + 격자 그레이팅
	var deck_base := Color("162231") if is_player else Color("241720")
	for part in model.parts:
		var spec := part.spec()
		var role_tint := Color(str(spec.fill))
		var room_floor := deck_base.lerp(role_tint, 0.28)
		if _is_wedge_part(part):
			for cell in part.cells():
				var poly := _wedge_polygon_for_cell(cell, part, Vector2.ZERO, hull_cells)
				canvas.draw_colored_polygon(poly, role_tint.lightened(0.08) if is_player else role_tint.lerp(Color("662430"), 0.35))
				var closed := poly.duplicate()
				closed.append(poly[0])
				canvas.draw_polyline(closed, Color(str(spec.stroke)).lightened(0.18), 2.2)
		else:
			for cell in part.cells():
				var c_pos := Vector2(cell) * BalanceData.CELL
				var rect := Rect2(c_pos - Vector2.ONE * half, full)
				canvas.draw_rect(rect, room_floor, true)
				canvas.draw_line(c_pos + Vector2(-half, 0), c_pos + Vector2(half, 0), Color(1, 1, 1, 0.045), 1.0)
				canvas.draw_line(c_pos + Vector2(0, -half), c_pos + Vector2(0, half), Color(1, 1, 1, 0.045), 1.0)
				for axis in [Vector2i.RIGHT, Vector2i.DOWN]:
					var other_uid: int = int(hull_cells.get(cell + axis, -1))
					if other_uid != -1 and other_uid != part.uid:
						if axis == Vector2i.RIGHT:
							canvas.draw_line(rect.position + Vector2(rect.size.x, 0), rect.end, Color(0.03, 0.06, 0.10, 0.78), 1.2)
						else:
							canvas.draw_line(rect.position + Vector2(0, rect.size.y), rect.end, Color(0.03, 0.06, 0.10, 0.78), 1.2)

	# Pass 2 Base: 전력 버스 도관 외피 (외장·크루이동·온도제어 뷰에서는 전선/배관 오버레이 완전 숨김)
	var is_exterior_view := (render_view_mode == "exterior")
	var is_crew_walk_view := (render_view_mode == "crew_walk")
	if should_draw_conduits_in_view_mode(render_view_mode, false, true) and not _cached_conduit_segments.is_empty():
		canvas.draw_multiline(_cached_conduit_segments, Color(0.04, 0.08, 0.13, 0.65), 4.0)

	# Pass 4: Cosmoteer 무기 에셋 스프라이트 오버레이 (interior/crew_walk/power=cutaway, exterior=roof + turret)
	var tex_variant := "roof" if is_exterior_view else "cutaway"
	for part in model.parts:
		var tex := CosmoteerAssetsScript.get_part_texture(part.kind, tex_variant)
		if tex == null:
			if is_exterior_view and not _is_wedge_part(part):
				var roof_base := Color("334457") if is_player else Color("4a2a34")
				for rcell in part.cells():
					var rp := Vector2(rcell) * BalanceData.CELL
					var rrect := Rect2(rp - Vector2.ONE * (half * 0.94), Vector2.ONE * (BalanceData.CELL * 0.94))
					canvas.draw_rect(rrect, roof_base, true)
					canvas.draw_rect(rrect, roof_base.lightened(0.20), false, 1.4)
					canvas.draw_line(rrect.position + Vector2(4, 4), Vector2(rrect.end.x - 4, rrect.position.y + 4), Color(1, 1, 1, 0.16), 1.4)
			continue
		var cells := part.cells()
		if cells.is_empty():
			continue
		var min_v := Vector2(INF, INF)
		var max_v := Vector2(-INF, -INF)
		for c in cells:
			min_v.x = minf(min_v.x, float(c.x))
			min_v.y = minf(min_v.y, float(c.y))
			max_v.x = maxf(max_v.x, float(c.x))
			max_v.y = maxf(max_v.y, float(c.y))
		var center_local := ((min_v + max_v) * 0.5) * BalanceData.CELL
		var span_cells := Vector2(max_v.x - min_v.x + 1.0, max_v.y - min_v.y + 1.0)
		var sprite_rot := float(part.quarter_turn) * PI * 0.5 + PI * 0.5
		var box_info := sprite_draw_box_cells(part.kind, span_cells, part.quarter_turn)
		var draw_size: Vector2 = (box_info.size_cells as Vector2) * BalanceData.CELL * 0.96
		var draw_offset: Vector2 = (box_info.offset_cells as Vector2) * BalanceData.CELL * 0.96
		canvas.draw_set_transform(center_local, sprite_rot)
		canvas.draw_texture_rect(tex, Rect2(-draw_size * 0.5 + draw_offset, draw_size), false)
		# 포탑·무기 오버레이는 격벽 위로 덮이도록 Pass 6B(_draw_weapon_turrets_layer)에서 일괄 렌더한다.
		canvas.draw_set_transform(Vector2.ZERO, 0.0)

	# Pass 3: 외곽 노출면에만 두꺼운 이중 베벨 건메탈 장갑 외벽(Hull Armor Rim)
	var armor_outer := Color("0a111a")
	var armor_bevel := Color("7fa6c9") if is_player else Color("c97b88")
	for part in model.parts:
		if _is_wedge_part(part):
			continue
		for cell in part.cells():
			var rect := Rect2(Vector2(cell) * BalanceData.CELL - Vector2.ONE * half, full)
			for axis in [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]:
				if not hull_cells.has(cell + axis):
					var a := rect.position
					var b := rect.position
					var inward := Vector2.ZERO
					if axis == Vector2i.LEFT:
						b += Vector2(0, rect.size.y); inward = Vector2(2.0, 0)
					elif axis == Vector2i.RIGHT:
						a += Vector2(rect.size.x, 0); b += rect.size; inward = Vector2(-2.0, 0)
					elif axis == Vector2i.UP:
						b += Vector2(rect.size.x, 0); inward = Vector2(0, 2.0)
					else:
						a += Vector2(0, rect.size.y); b += rect.size; inward = Vector2(0, -2.0)
					canvas.draw_line(a, b, armor_outer, 3.8)
					canvas.draw_line(a + inward, b + inward, armor_bevel, 1.8)

	# Pass 4 Static: 장갑판·리벳·추진기 벨 노즐 외형·코어/배터리 프레임
	for part in model.parts:
		var spec := part.spec()
		var center := module_local_center(part)
		var rot_rad := float(part.quarter_turn) * PI * 0.5
		var grade_col := VisualData.grade_color(str(spec.get("grade_color", "gray")))
		match part.kind:
			"core":
				if is_exterior_view:
					continue
				_draw_hazard_strip_on(canvas, Rect2(center + Vector2(-16, -18), Vector2(32, 3.0)))
				_draw_hazard_strip_on(canvas, Rect2(center + Vector2(-16, 15), Vector2(32, 3.0)))
				canvas.draw_circle(center, 14.5, Color("0b1522"))
				for c_i in 4:
					var ca := float(c_i) * PI * 0.5 + PI * 0.25
					canvas.draw_circle(center + Vector2.from_angle(ca) * 12.0, 2.4, Color("293b52"))
			"battery":
				if is_exterior_view:
					continue
				_draw_hazard_strip_on(canvas, Rect2(center + Vector2(-15, -16), Vector2(30, 2.6)))
				canvas.draw_rect(Rect2(center + Vector2(-14, -11), Vector2(28, 22)), Color("0d1826"), true)
			"armor", "block", "beam2", "beam3", "beam4", "plate4":
				var plate_col := Color(str(spec.fill)).lightened(0.14 if is_player else 0.04)
				if not is_player:
					plate_col = plate_col.lerp(Color("662834"), 0.28)
				for cell in part.cells():
					var cp := Vector2(cell) * BalanceData.CELL
					var slab := Rect2(cp - Vector2.ONE * 16.5, Vector2.ONE * 33.0)
					canvas.draw_rect(slab, plate_col, true)
					canvas.draw_rect(slab, Color(1, 1, 1, 0.14), false, 1.2)
					if part.kind == "armor" or part.kind == "plate4":
						canvas.draw_line(slab.position + Vector2(4, 4), slab.end - Vector2(4, 4), plate_col.darkened(0.28), 1.6)
						for rx in [-12.0, 12.0]:
							for ry in [-12.0, 12.0]:
								canvas.draw_circle(cp + Vector2(float(rx), float(ry)), 1.6, grade_col.lightened(0.2))
					else:
						canvas.draw_line(slab.position + Vector2(3, 3), slab.end - Vector2(3, 3), Color(0.08, 0.13, 0.20, 0.65), 1.5)
						canvas.draw_line(slab.position + Vector2(slab.size.x - 3, 3), slab.position + Vector2(3, slab.size.y - 3), Color(0.08, 0.13, 0.20, 0.65), 1.5)
			"thruster", "reverse_thruster":
				var exhaust_dir := Vector2.LEFT.rotated(rot_rad) if part.kind == "thruster" else Vector2.RIGHT.rotated(rot_rad)
				var perp := Vector2(-exhaust_dir.y, exhaust_dir.x)
				canvas.draw_rect(Rect2(center - Vector2(11, 11), Vector2(22, 22)), Color("102230") if part.kind == "thruster" else Color("24182c"), true)
				canvas.draw_circle(center - exhaust_dir * 3.0, 6.5, Color("2d4f68") if part.kind == "thruster" else Color("543866"))
				var nozzle := PackedVector2Array([
					center + exhaust_dir * 10.0 + perp * 6.8,
					center + exhaust_dir * 27.0 + perp * 12.6,
					center + exhaust_dir * 27.0 - perp * 12.6,
					center + exhaust_dir * 10.0 - perp * 6.8,
				])
				canvas.draw_colored_polygon(nozzle, Color("1a2838"))
				canvas.draw_polyline(PackedVector2Array([nozzle[0], nozzle[1], nozzle[2], nozzle[3]]), Color("6b8eb0", 0.85), 1.5)
				canvas.draw_line(center + exhaust_dir * 16.0 + perp * 9.0, center + exhaust_dir * 16.0 - perp * 9.0, Color("6688a8", 0.70), 1.4)
				canvas.draw_line(center + exhaust_dir * 22.0 + perp * 11.2, center + exhaust_dir * 22.0 - perp * 11.2, Color("94bfe2", 0.80), 1.6)
				if bool(_cached_exhaust_blocked.get(part.uid, false)):
					canvas.draw_line(center + exhaust_dir * 25.5 + perp * 11.0, center + exhaust_dir * 25.5 - perp * 11.0, Color("ff9e3d"), 3.2)
			"rcs_thruster":
				canvas.draw_circle(center, 8.2, Color("18302c"))
				canvas.draw_arc(center, 8.2, 0.0, TAU, 16, Color("8cf0cd", 0.65), 1.5)
				canvas.draw_circle(center, 3.6, Color("aefae0"))
				for jet_force in rcs_thrust_directions(part):
					var port_dir := -jet_force.normalized()
					canvas.draw_line(center + port_dir * 7.5, center + port_dir * 13.5, Color("486b66"), 3.6)
			"shield_generator":
				var gen_dir := Vector2.from_angle(rot_rad)
				var gen_perp := Vector2(-gen_dir.y, gen_dir.x)
				var hex := PackedVector2Array()
				for i in 7:
					var a := rot_rad + float(i) * TAU / 6.0
					hex.append(center + Vector2(cos(a), sin(a)) * 10.5)
				canvas.draw_colored_polygon(hex.slice(0, 6), Color("143b52"))
				canvas.draw_polyline(hex, Color("7ef9ff"), 1.9)
				canvas.draw_line(center + gen_perp * 6.0, center + gen_dir * 15.0 + gen_perp * 9.0, Color("66eeff"), 2.2)
				canvas.draw_line(center - gen_perp * 6.0, center + gen_dir * 15.0 - gen_perp * 9.0, Color("66eeff"), 2.2)
				canvas.draw_circle(center, 4.4, Color("d8fcff"))

func _draw_hazard_strip_on(canvas: CanvasItem, rect: Rect2) -> void:
	canvas.draw_rect(rect, Color("d99b26", 0.88), true)
	var stripes := maxi(2, int(rect.size.x / 6.0))
	for i in stripes:
		if i % 2 == 0:
			var sx := rect.position.x + float(i) * 6.0
			canvas.draw_rect(Rect2(Vector2(sx, rect.position.y), Vector2(minf(3.0, rect.end.x - sx), rect.size.y)), Color("14181f", 0.90), true)

func _draw_cosmoteer_ship(shake: Vector2, hull_cells: Dictionary) -> void:
	var now_ms: float = float(Time.get_ticks_msec())

	# Pass 2 Dynamic: 전력 버스 도관 맥동 (외장·크루이동·온도제어·기본 빌드 클린 뷰에서는 전선/배관 완전 숨김)
	var is_exterior_view := (render_view_mode == "exterior")
	var is_crew_walk_view := (render_view_mode == "crew_walk")
	var is_build_clean := build_clean_view and render_view_mode == "interior" and not show_power_overlay
	if should_draw_conduits_in_view_mode(render_view_mode, build_clean_view, show_power_overlay) and not _cached_conduit_segments.is_empty():
		var pwr_eff: float = _cached_power_efficiency
		var conduit_pulse: float = 0.55 + 0.45 * sin(now_ms * 0.007)
		var bus_col := (Color("48e5ff") if is_player else Color("ff6280"))
		if pwr_eff < 0.95:
			bus_col = Color("ffae52")
		var bus_alpha: float = clampf(0.18 + 0.22 * conduit_pulse * clampf(pwr_eff, 0.4, 1.2), 0.12, 0.48)
		if shake == Vector2.ZERO:
			draw_multiline(_cached_conduit_segments, Color(bus_col.r, bus_col.g, bus_col.b, bus_alpha), 1.5)
		else:
			draw_set_transform(shake, 0.0, Vector2.ONE)
			draw_multiline(_cached_conduit_segments, Color(bus_col.r, bus_col.g, bus_col.b, bus_alpha), 1.5)
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# Pass 4A Dynamic: 데크 내부 동적 요소(코어·배터리·탄약고 — 크루 이동 뷰에서는 숨김)
	var has_missile_ammo := model.ammo_total("missile") > 0
	if not is_crew_walk_view:
		for part in _cached_dynamic_draw_parts:
			if is_exterior_view and (ShipModel.is_core_kind(part.kind) or part.kind in ["battery", "ammo_bay", "bullet_bay"]):
				continue
			_draw_cosmoteer_module_detail(part, shake, hull_cells, now_ms, has_missile_ammo)

	# Pass 5: 파괴된 잔해 오버레이 · 국소 전투 손상 균열(Fracture Cracks) · 용융 균열광 · 손상 HP 바
	var half_c := BalanceData.CELL * 0.5
	var full_c := Vector2.ONE * BalanceData.CELL
	if not is_crew_walk_view:
		for part in model.parts:
			var hp_ratio := clampf(part.hp / maxf(part.max_hp, 1.0), 0.0, 1.0)
			if hp_ratio >= 0.99:
				continue
			var center := module_local_center(part) + shake
			if part.hp <= 0.0:
				for bc in part.cells():
					var bpos := Vector2(bc) * BalanceData.CELL + shake
					var brect := Rect2(bpos - Vector2.ONE * (half_c - 1.5), full_c - Vector2.ONE * 3.0)
					draw_rect(brect, Color(0.05, 0.03, 0.04, 0.72), true)
					draw_rect(brect, Color(0.62, 0.16, 0.18, 0.85), false, 1.6)
					draw_line(brect.position + Vector2(4, 4), brect.end - Vector2(4, 4), Color(0.18, 0.07, 0.08, 0.88), 2.0)
					draw_line(Vector2(brect.end.x - 4, brect.position.y + 4), Vector2(brect.position.x + 4, brect.end.y - 4), Color(0.18, 0.07, 0.08, 0.88), 2.0)
				if interior == null or is_exterior_view:
					var badge_t_ext := interior.badge_time_override if (interior != null and interior.badge_time_override >= 0.0) else (now_ms * 0.001)
					if ShipInteriorSim.is_badge_visible_at(badge_t_ext):
						ShipInteriorSim.draw_status_badge(self, "BROKEN", center)
				continue
			if hp_ratio < 0.78:
				var seed_ang := float((part.uid * 53) % 360) * PI / 180.0
				var c1 := Vector2.from_angle(seed_ang) * 12.0
				var c2 := Vector2.from_angle(seed_ang + 2.1) * 9.5
				var crack_col := Color("ff6e38", 0.88) if hp_ratio < 0.40 else Color("070b12", 0.85)
				draw_line(center - c1 * 0.6, center + Vector2(2.5, -1.5), crack_col, 1.8)
				draw_line(center + Vector2(2.5, -1.5), center + c2, crack_col, 1.5)
				if hp_ratio < 0.40:
					draw_circle(center + Vector2(1.5, -1.0), 2.6, Color("ffae42", 0.75))
			var bar_width := 28.0
			draw_rect(Rect2(center + Vector2(-bar_width * 0.5, 14.0), Vector2(bar_width, 3.4)), Color(0.02, 0.04, 0.09, 0.88), true)
			draw_rect(Rect2(center + Vector2(-bar_width * 0.5, 14.0), Vector2(bar_width * hp_ratio, 3.4)), Color("6ee7a4") if hp_ratio > 0.5 else Color("ff7866"), true)

	# Pass 6A: 내부 데크·격벽·방화문·배선·냉각관·승조원 (포탑 아래 레이어)
	if interior != null and not is_exterior_view:
		if is_crew_walk_view:
			interior.draw_crew_walkability_overlay(self, shake, 26.0, should_draw_crew_visuals())
		elif render_view_mode == "cooling":
			interior.draw_cooling_pipe_overlay(self, shake, false)
		elif is_build_clean:
			interior.draw_bulkheads_only(self, shake)
		else:
			var is_power_view := show_power_overlay or render_view_mode == "power"
			var draw_crew := should_draw_crew_visuals()
			var draw_cooling := not (hide_crew_in_power_overlay and is_power_view)
			interior.draw_interior_overlays(self, shake, is_power_view, 26.0, draw_crew, draw_cooling, false)

	# Pass 5.5: 타격 피격 파트 국소 진동 오버레이 (데미지 입은 해당 파트만 흔들림 + 충격 플래시!)
	if not part_hit_shake.is_empty():
		var view_tag_sh := "exterior" if is_exterior_view else "cutaway"
		for uid_v in part_hit_shake.keys():
			var uid := int(uid_v)
			var h_part := model.part_by_uid(uid)
			if h_part == null:
				continue
			var p_off := part_shake_offset(uid)
			if p_off.length_squared() < 0.001:
				continue
			var rec: Dictionary = part_hit_shake[uid]
			var flash_k := clampf(float(rec.get("ttl", 0.0)) / maxf(0.01, float(rec.get("max_ttl", 0.16))), 0.0, 1.0)
			var cells := h_part.cells()
			if cells.is_empty():
				continue
			var min_v := Vector2(INF, INF)
			var max_v := Vector2(-INF, -INF)
			for c in cells:
				min_v.x = minf(min_v.x, float(c.x)); min_v.y = minf(min_v.y, float(c.y))
				max_v.x = maxf(max_v.x, float(c.x)); max_v.y = maxf(max_v.y, float(c.y))
			var center_local := ((min_v + max_v) * 0.5) * BalanceData.CELL + shake + p_off
			var span_cells := Vector2(max_v.x - min_v.x + 1.0, max_v.y - min_v.y + 1.0)
			var p_tex := CosmoteerAssetsScript.get_part_texture(h_part.kind, view_tag_sh)
			if p_tex != null:
				var sprite_rot := float(h_part.quarter_turn) * PI * 0.5 + PI * 0.5
				var box_info := sprite_draw_box_cells(h_part.kind, span_cells, h_part.quarter_turn)
				var draw_size: Vector2 = (box_info.size_cells as Vector2) * BalanceData.CELL * 0.96
				var draw_offset: Vector2 = (box_info.offset_cells as Vector2) * BalanceData.CELL * 0.96
				draw_set_transform(center_local, sprite_rot)
				draw_texture_rect(p_tex, Rect2(-draw_size * 0.5 + draw_offset, draw_size), false, Color(1.0, 0.82 + 0.18 * (1.0 - flash_k), 0.72 + 0.28 * (1.0 - flash_k), 1.0))
				draw_set_transform(Vector2.ZERO, 0.0)
			var flash_rect := Rect2(center_local - span_cells * BalanceData.CELL * 0.48, span_cells * BalanceData.CELL * 0.96)
			draw_rect(flash_rect, Color(1.0, 0.62, 0.36, 0.48 * flash_k), false, 2.0)

	# Pass 6B: 모든 무기 포탑·포신 오버레이 — 격벽·외벽 위로 덮이되, 크루 이동 뷰(crew_walk)에서는 숨김!
	if should_draw_turrets_in_view_mode(render_view_mode):
		for part in _cached_turret_draw_parts:
			_draw_cosmoteer_module_detail(part, shake + part_shake_offset(part.uid), hull_cells, now_ms, has_missile_ammo)

	# Pass 6C: 최상단 전경 경고 뱃지(전력없음·이동불가·파괴됨·과열·폭발파·수리바) — 포탑 위에서도 선명히 판독
	if interior != null and not is_exterior_view:
		if render_view_mode == "cooling":
			interior.draw_cooling_foreground_badges(self, shake)
		elif is_build_clean:
			interior.draw_build_clean_badges(self, shake, false)
		elif not is_crew_walk_view:
			interior.draw_interior_foreground_alerts(self, shake)

func _draw_hazard_strip(rect: Rect2) -> void:
	_draw_hazard_strip_on(self, rect)

func _draw_cosmoteer_weapon_motion(part: PartData, shake: Vector2, now_ms: float) -> bool:
	var motion := CosmoteerWeaponRigs.get_weapon_motion(part.kind)
	var turret_tex := CosmoteerAssetsScript.get_turret_texture(part.kind)
	if turret_tex == null and motion.is_empty():
		return false
	var rig := CosmoteerWeaponRigs.get_rig(part.kind)
	var turret_scale := weapon_turret_scale_for_kind(part.kind)
	var cell_px := BalanceData.CELL * 0.96 * turret_scale
	var center_local := _part_geom_center_local(part) + shake
	var hull_rot := float(part.quarter_turn) * PI * 0.5 + PI * 0.5
	var default_aim := float(part.quarter_turn) * PI * 0.5
	var piv_off_calc: Vector2 = (rig.get("pivot", Vector2.ZERO) as Vector2) if not rig.is_empty() else Vector2.ZERO
	var t_pivot_local := center_local + (piv_off_calc * cell_px).rotated(hull_rot)
	var aim_local := default_aim
	if can_track_turret_target():
		aim_local = clamped_turret_aim_local(part, turret_target, t_pivot_local)
	var time_since_shot := float(weapon_shot_age.get(part.uid, 99.0))
	var elapsed_t := now_ms * 0.001
	var mode := str(motion.get("motion_mode", ""))

	if turret_tex != null:
		var piv_off: Vector2 = (rig.get("pivot", Vector2.ZERO) as Vector2) if not rig.is_empty() else Vector2.ZERO
		var t_center := center_local + (piv_off * cell_px).rotated(hull_rot)
		var draw_rot := aim_local + PI * 0.5
		if mode == "twin_alternating_recoil":
			var ba: Array = weapon_barrel_age.get(part.uid, [99.0, 99.0])
			var left_age := float(ba[0])
			var right_age := float(ba[1])
			if bool(motion.get("composite_turret", false)):
				var use_right := right_age < left_age
				var seq_key := "fire_right_sequence" if use_right else "fire_left_sequence"
				var active_age := right_age if use_right else left_age
				var ckey_td := CosmoteerWeaponRigs.sample_sequence_frame(motion, motion.get(seq_key, []), active_age)
				var ctex_td := CosmoteerAssetsScript.get_motion_frame(ckey_td)
				if ctex_td != null:
					var td_sz := CosmoteerWeaponRigs.motion_draw_size(ctex_td, motion.get("turret_scale_cells"), cell_px)
					draw_set_transform(t_center, draw_rot, Vector2.ONE)
					draw_texture_rect(ctex_td, Rect2(-td_sz * 0.5, td_sz), false)
					draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
					return true
			var htex := CosmoteerAssetsScript.get_motion_frame(str(motion.get("housing_key", "")))
			var ltex := CosmoteerAssetsScript.get_motion_frame(CosmoteerWeaponRigs.sample_recoil_frame(motion, left_age))
			var rtex := CosmoteerAssetsScript.get_motion_frame(CosmoteerWeaponRigs.sample_recoil_frame(motion, right_age))
			if htex != null and ltex != null and rtex != null:
				var offs: Array = motion.get("barrel_offsets_cells", [[-0.5, -1.0], [0.5, -1.0]])
				var loff := Vector2(float(offs[0][0]), float(offs[0][1])) * cell_px
				var roff := Vector2(float(offs[1][0]), float(offs[1][1])) * cell_px
				var b_sz := CosmoteerWeaponRigs.motion_draw_size(ltex, motion.get("barrel_size_cells"), cell_px)
				draw_set_transform(t_center + loff.rotated(draw_rot), draw_rot, Vector2.ONE)
				draw_texture_rect(ltex, Rect2(-b_sz * 0.5, b_sz), false)
				var r_scale := Vector2(-1.0, 1.0) if bool(motion.get("mirror_right_barrel", false)) else Vector2.ONE
				draw_set_transform(t_center + roff.rotated(draw_rot), draw_rot, r_scale)
				draw_texture_rect(rtex, Rect2(-b_sz * 0.5, b_sz), false)
				var h_sz := CosmoteerWeaponRigs.motion_draw_size(htex, motion.get("housing_size_cells"), cell_px)
				draw_set_transform(t_center, draw_rot, Vector2.ONE)
				draw_texture_rect(htex, Rect2(-h_sz * 0.5, h_sz), false)
				draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
				return true

		var draw_tex: Texture2D = turret_tex
		var scale_cells: Variant = null
		var apply_recoil_px := float(motion.get("recoil_px", 6.5)) if not motion.is_empty() else 6.5
		if mode == "barrel_recoil":
			var btex := CosmoteerAssetsScript.get_motion_frame(CosmoteerWeaponRigs.sample_recoil_frame(motion, time_since_shot))
			if btex != null:
				draw_tex = btex
				scale_cells = motion.get("turret_scale_cells")
		elif mode == "rotary_shell_spin":
			var cg_spin := float(weapon_spin.get(part.uid, 0.0))
			var spinning := cg_spin > 0.05 or time_since_shot < 0.35
			var ckey := CosmoteerWeaponRigs.sample_loop_frame(motion, elapsed_t, 1.0 + 4.5 * cg_spin) if spinning else str(motion.get("rest_frame", ""))
			var ctex := CosmoteerAssetsScript.get_motion_frame(ckey)
			if ctex != null:
				draw_tex = ctex
				scale_cells = motion.get("turret_scale_cells")
		elif mode == "beam_loop":
			var firing_beam := time_since_shot < 0.32
			var lkey := CosmoteerWeaponRigs.sample_loop_frame(motion, elapsed_t, 1.0) if firing_beam else str(motion.get("rest_frame", ""))
			var ltex := CosmoteerAssetsScript.get_motion_frame(lkey)
			if ltex != null:
				draw_tex = ltex
				scale_cells = motion.get("turret_scale_cells")
		if apply_recoil_px > 0.01 and time_since_shot < 0.14:
			var rec_k := 1.0 - time_since_shot / 0.14
			t_center -= Vector2.from_angle(aim_local) * (cell_px * (apply_recoil_px / 44.0) * rec_k)
		var t_sz := CosmoteerWeaponRigs.motion_draw_size(draw_tex, scale_cells, cell_px)
		draw_set_transform(t_center, draw_rot, Vector2.ONE)
		draw_texture_rect(draw_tex, Rect2(-t_sz * 0.5, t_sz), false)
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		if mode == "rotary_shell_spin":
			var open_t := clampf(float(weapon_spin.get(part.uid, 0.0)) * 2.5 + (0.75 if time_since_shot < 0.75 else 0.0), 0.0, 1.0)
			var stex := CosmoteerAssetsScript.get_motion_frame(CosmoteerWeaponRigs.sample_shell_frame(motion, open_t))
			if stex != null:
				var soff_a: Array = motion.get("shell_offset_cells", [0.0, -1.0])
				var soff := Vector2(float(soff_a[0]), float(soff_a[1])) * cell_px
				var s_sz := CosmoteerWeaponRigs.motion_draw_size(stex, motion.get("shell_size_cells"), cell_px)
				draw_set_transform(center_local + soff.rotated(hull_rot), hull_rot, Vector2.ONE)
				draw_texture_rect(stex, Rect2(-s_sz * 0.5, s_sz), false)
				draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		return true

	# 고정형 무기 오버레이 (이온 크리스탈 발사 루프, 레일건 충전등·슬라이딩 발광체, 미사일 사일로)
	if mode == "fixed_overlay_loop" or mode == "silo_launch":
		var active_ov := time_since_shot < 0.60
		var okey := CosmoteerWeaponRigs.sample_loop_frame(motion, elapsed_t, 1.0) if active_ov else str(motion.get("rest_frame", ""))
		var otex := CosmoteerAssetsScript.get_motion_frame(okey)
		if otex != null:
			var ooff_a: Array = motion.get("overlay_offset_cells", [0.0, 0.0])
			var ooff := Vector2(float(ooff_a[0]), float(ooff_a[1])) * cell_px
			var o_sz := CosmoteerWeaponRigs.motion_draw_size(otex, motion.get("overlay_size_cells"), cell_px)
			draw_set_transform(center_local + ooff.rotated(hull_rot), hull_rot, Vector2.ONE)
			draw_texture_rect(otex, Rect2(-o_sz * 0.5, o_sz), false)
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
			return true
	elif mode == "railgun_charge_slide":
		var rg_active := time_since_shot < 0.55 or overdrive_active
		var okey_r := CosmoteerWeaponRigs.sample_overclock_frame(motion, elapsed_t) if (overdrive_active and motion.has("overclock_sequence")) else (CosmoteerWeaponRigs.sample_loop_frame(motion, elapsed_t, 2.0) if rg_active else str(motion.get("rest_frame", "")))
		var otex_r := CosmoteerAssetsScript.get_motion_frame(okey_r)
		if otex_r != null:
			var roff_a: Array = motion.get("overlay_offset_cells", [0.0, -0.5])
			var roff := Vector2(float(roff_a[0]), float(roff_a[1])) * cell_px
			var r_sz := CosmoteerWeaponRigs.motion_draw_size(otex_r, motion.get("overlay_size_cells"), cell_px)
			draw_set_transform(center_local + roff.rotated(hull_rot), hull_rot, Vector2.ONE)
			draw_texture_rect(otex_r, Rect2(-r_sz * 0.5, r_sz), false)
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		if rg_active:
			var gtex := CosmoteerAssetsScript.get_motion_frame(str(motion.get("glow_key", "")))
			if gtex != null:
				var ys: Array = motion.get("glow_slide_y_cells", [1.1, -1.85])
				var st := clampf(time_since_shot * 3.8, 0.0, 1.0)
				var gy := lerpf(float(ys[0]), float(ys[1]), st) * cell_px
				var g_sz := CosmoteerWeaponRigs.motion_draw_size(gtex, motion.get("glow_size_cells"), cell_px)
				draw_set_transform(center_local + Vector2(0.0, gy).rotated(hull_rot), hull_rot, Vector2.ONE)
				draw_texture_rect(gtex, Rect2(-g_sz * 0.5, g_sz), false, Color(0.75, 0.96, 1.0, 1.0 - st * 0.6))
				draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		return true
	return false

func _draw_cosmoteer_module_detail(part: PartData, shake: Vector2, _hull_cells: Dictionary, now_ms: float, has_missile_ammo: bool = true) -> void:
	if part.hp <= 0.0:
		return
	if CosmoteerWeaponRigs.has_weapon_rig(part.kind) or CosmoteerAssetsScript.get_turret_texture(part.kind) != null:
		if _draw_cosmoteer_weapon_motion(part, shake, now_ms):
			return
	match part.kind:
		"armor", "block", "beam2", "beam3", "beam4", "plate4", "shield_generator", "wedge", "wedge_long", "scrap":
			return
		"core":
			var center := module_local_center(part) + shake
			var pulse := 0.5 + 0.5 * sin(now_ms * 0.006 + float(part.uid))
			var core_col := Color("55f4ff") if is_player else Color("ff5c77")
			draw_circle(center, 13.0, Color(core_col, 0.22 + 0.14 * pulse))
			var spin := now_ms * 0.0032
			draw_arc(center, 11.5, spin, spin + PI * 1.35, 14, core_col, 2.4)
			draw_arc(center, 9.0, -spin * 1.3, -spin * 1.3 + PI * 1.2, 12, core_col.lightened(0.28), 1.6)
			draw_circle(center, 5.8, core_col.lightened(0.35))
			draw_circle(center, 2.8, Color.WHITE)
		"battery":
			var center := module_local_center(part) + shake
			for b in 3:
				var bx := -10.5 + float(b) * 8.0
				var cell_glow := 0.65 + 0.35 * sin(now_ms * 0.008 + float(b) * 1.4)
				draw_rect(Rect2(center + Vector2(bx, -8.5), Vector2(5.2, 17.0)), Color("46f2c8", cell_glow), true)
		"laser":
			var center := module_local_center(part) + shake
			var aim_local := clamped_turret_aim_local(part, turret_target, center) if can_track_turret_target() else float(part.quarter_turn) * PI * 0.5
			var recoil_amt: float = float(weapon_recoil.get(part.uid, 0.0))
			var dir := Vector2.from_angle(aim_local)
			var perp := Vector2(-dir.y, dir.x)
			var kick := -dir * (4.5 * recoil_amt)
			draw_circle(center, 13.5, Color("171324"))
			draw_arc(center, 13.5, 0.0, TAU, 16, Color("ff92e8", 0.45), 1.4)
			draw_line(center + kick + perp * 4.0, center + kick + perp * 4.0 + dir * 16.5, Color("ff7ae0"), 3.0)
			draw_line(center + kick - perp * 4.0, center + kick - perp * 4.0 + dir * 16.5, Color("ff7ae0"), 3.0)
			draw_circle(center + kick, 7.2, Color("2e1936"))
			draw_circle(center + kick, 4.2, Color("ffd1f6"))
		"machine_gun":
			var center := module_local_center(part) + shake
			var aim_local := clamped_turret_aim_local(part, turret_target, center) if can_track_turret_target() else float(part.quarter_turn) * PI * 0.5
			var recoil_amt: float = float(weapon_recoil.get(part.uid, 0.0))
			var dir := Vector2.from_angle(aim_local)
			var perp := Vector2(-dir.y, dir.x)
			var kick := -dir * (3.8 * recoil_amt)
			draw_circle(center, 13.0, Color("15202e"))
			draw_arc(center, 13.0, 0.0, TAU, 16, Color("9ebbe4", 0.45), 1.3)
			for s in [-4.2, 0.0, 4.2]:
				draw_line(center + kick + perp * float(s), center + kick + perp * float(s) + dir * 17.0, Color("c4deff"), 2.1)
			draw_rect(Rect2(center + kick - Vector2(6, 6), Vector2(12, 12)), Color("2c3e54"), true)
			draw_circle(center + kick, 3.8, Color("ffe09e"))
		"railgun":
			var center := module_local_center(part) + shake
			var aim_local := clamped_turret_aim_local(part, turret_target, center) if can_track_turret_target() else float(part.quarter_turn) * PI * 0.5
			var recoil_amt: float = float(weapon_recoil.get(part.uid, 0.0))
			var dir := Vector2.from_angle(aim_local)
			var perp := Vector2(-dir.y, dir.x)
			var kick := -dir * (6.2 * recoil_amt)
			draw_circle(center, 14.5, Color("18122b"))
			draw_arc(center, 14.5, 0.0, TAU, 18, Color("c993ff", 0.58), 1.6)
			draw_line(center + kick, center + kick + dir * 20.0, Color("7ef9ff", 0.85), 2.2)
			for rung in [6.0, 11.5, 16.5]:
				var rp: Vector2 = center + kick + dir * float(rung)
				draw_line(rp - perp * 5.2, rp + perp * 5.2, Color("7ef9ff", 0.72), 1.6)
			draw_line(center + kick + perp * 4.6, center + kick + perp * 4.6 + dir * 21.5, Color("d6b3ff"), 3.2)
			draw_line(center + kick - perp * 4.6, center + kick - perp * 4.6 + dir * 21.5, Color("d6b3ff"), 3.2)
			draw_circle(center + kick, 5.2, Color("ebd9ff"))
		"missile_launcher", "mini_missile_launcher":
			var center := module_local_center(part) + shake
			var pod_col := Color("ffbd78") if part.kind == "missile_launcher" else Color("d7ed8e")
			for ox in [-6.8, 6.8]:
				for oy in [-5.5, 6.5]:
					var tube: Vector2 = center + Vector2(float(ox), float(oy))
					draw_circle(tube, 4.5, Color("0d141f"))
					if has_missile_ammo:
						draw_circle(tube, 2.5, pod_col)
		"ammo_bay":
			var center := module_local_center(part) + shake
			var ratio := clampf(float(part.ammo) / maxf(float(part.capacity), 1.0), 0.0, 1.0)
			draw_rect(Rect2(center + Vector2(-15, -12), Vector2(30, 25)), Color("0e151f"), true)
			var total_slots := 6
			var active_slots := roundi(ratio * float(total_slots))
			for s_idx in total_slots:
				var sx := -11.5 + float(s_idx) * 4.6
				var col := Color("ffcb6b") if s_idx < active_slots else Color("232c38")
				draw_rect(Rect2(center + Vector2(sx, -7.0), Vector2(3.0, 15.0)), col, true)
				if s_idx < active_slots:
					draw_rect(Rect2(center + Vector2(sx, -9.0), Vector2(3.0, 2.5)), Color("ff6b57"), true)
		"bullet_bay":
			var center := module_local_center(part) + shake
			var ratio := clampf(float(part.ammo) / maxf(float(part.capacity), 1.0), 0.0, 1.0)
			draw_rect(Rect2(center + Vector2(-15, -13), Vector2(30, 26)), Color("0e1718"), true)
			var crates := 6
			var lit := roundi(ratio * float(crates))
			for c_idx in crates:
				var cx := -10.5 + float(c_idx % 3) * 8.0
				var cy := -8.5 + float(floori(float(c_idx) / 3.0)) * 9.5
				var c_col := Color("a8f0c0") if c_idx < lit else Color("223033")
				draw_rect(Rect2(center + Vector2(cx, cy), Vector2(6.0, 7.0)), c_col, true)
		"thruster", "reverse_thruster", "rcs_thruster", "cosmo_thruster_small", "cosmo_thruster_med", "cosmo_thruster_large", "cosmo_thruster_boost", "cosmo_thruster_2way":
			# V50: 원작 Cosmoteer thruster_plume.gdshader GPU 플룸 + thruster_nozzle_glow 노즐 립 정렬 레이어(_sync_thruster_plume_nodes)로 일괄 렌더한다.
			return

func _draw_mach_plume(nozzle_tip: Vector2, plume_dir: Vector2, intensity: float, is_reverse: bool, is_blocked: bool, phase_ms: float) -> void:
	var perp := Vector2(-plume_dir.y, plume_dir.x)
	var flicker := 0.90 + 0.14 * sin(phase_ms * 0.045)
	var scale_mult := (1.38 if overdrive_active else 1.0) * (0.45 if is_blocked else 1.0) * flicker
	var total_len := (18.0 + 38.0 * intensity) * scale_mult
	var outer_col := Color("ff9b42") if is_blocked else (Color("ffb838") if overdrive_active else (Color("b56eff") if is_reverse else Color("2b8fff")))
	var mid_col := Color("ffd478") if is_blocked else (Color("ffe885") if overdrive_active else (Color("f0b8ff") if is_reverse else Color("58f6ff")))

	# 1단계: 외곽 초음속 팽창 플룸 콘
	var outer := PackedVector2Array([
		nozzle_tip + perp * 9.5,
		nozzle_tip + plume_dir * (total_len * 0.45) + perp * 6.5,
		nozzle_tip + plume_dir * total_len,
		nozzle_tip + plume_dir * (total_len * 0.45) - perp * 6.5,
		nozzle_tip - perp * 9.5,
	])
	draw_colored_polygon(outer, Color(outer_col.r, outer_col.g, outer_col.b, 0.56))

	# 2단계: 중간 고온 이온 제트
	var mid := PackedVector2Array([
		nozzle_tip + perp * 6.0,
		nozzle_tip + plume_dir * (total_len * 0.72),
		nozzle_tip - perp * 6.0,
	])
	draw_colored_polygon(mid, Color(mid_col.r, mid_col.g, mid_col.b, 0.85))

	# 3단계: 백색 노즐 코어 + 마하 충격파 다이아몬드(Mach Diamonds)
	draw_circle(nozzle_tip + plume_dir * 2.5, 4.8 * intensity + 2.2, Color.WHITE)
	if not is_blocked and intensity > 0.28:
		for d_idx in 2:
			var dist := total_len * (0.28 + float(d_idx) * 0.24)
			var dw := (3.8 - float(d_idx) * 1.1) * intensity
			var dc := nozzle_tip + plume_dir * dist
			var dia := PackedVector2Array([
				dc - plume_dir * (dw * 1.3),
				dc + perp * dw,
				dc + plume_dir * (dw * 1.3),
				dc - perp * dw,
			])
			draw_colored_polygon(dia, Color(1.0, 1.0, 1.0, 0.82 - float(d_idx) * 0.24))

func _draw_directional_shields(shake: Vector2) -> void:
	if shield_layers <= 0:
		return
	var base_alpha: float = VisualData.SHIELD_LAYER_OPACITY[clampi(shield_layers, 0, VisualData.SHIELD_LAYER_OPACITY.size() - 1)]
	var r: float = hull_bound_radius + PhysicsData.SHIELD_ARC_RADIUS_OFFSET
	var half_arc: float = PhysicsData.SHIELD_ARC_HALF_ANGLE
	for part in _cached_shield_parts:
		if part.hp <= 0.0:
			continue
		var flash: float = float(shield_arc_flash.get(part.uid, 0.0))
		var alpha: float = clampf(base_alpha + flash * 0.42, 0.0, 0.98)
		var col := Color(0.28, 0.93, 1.0, alpha) if is_player else Color(1.0, 0.42, 0.60, alpha)
		if flash > 0.05:
			col = col.lerp(Color.WHITE, flash * 0.55)
		var gen_angle: float = float(part.quarter_turn) * PI * 0.5
		var start_a: float = gen_angle - half_arc
		var end_a: float = gen_angle + half_arc
		var gen_pos: Vector2 = module_local_center(part) + shake

		# 방어막 투사기 팬 광선 (Emitter Fan Rays)
		var p_left := shake + Vector2.from_angle(start_a) * r
		var p_right := shake + Vector2.from_angle(end_a) * r
		draw_line(gen_pos, p_left, Color(col.r, col.g, col.b, alpha * 0.26), 1.2)
		draw_line(gen_pos, p_right, Color(col.r, col.g, col.b, alpha * 0.26), 1.2)

		# 136도 방향성 아크 에너지 장벽
		draw_arc(shake, r - 3.0, start_a, end_a, 18, Color(col.r, col.g, col.b, alpha * 0.22), 7.0)
		draw_arc(shake, r, start_a, end_a, 18, col, 2.8 + flash * 1.8)
		if shield_layers >= 2:
			draw_arc(shake, r + 5.0, start_a + 0.06, end_a - 0.06, 16, Color(col.r, col.g, col.b, alpha * 0.60), 1.6)
