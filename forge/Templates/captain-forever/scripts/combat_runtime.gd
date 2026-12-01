class_name CombatRuntime
extends RefCounted

## 일반 전투모드(Main)와 콜로니 지표면 전투(ColonyMode)가 100% 공유하는 SSOT 전투 런타임.
## 중복 코드 없이 프리셋 조립·엔진/추진기 제거·발사체 스폰·무기 발사·명중/관통·함선 간 충각 충돌을 단일 경로로 처리한다.

const BalanceData = preload("res://scripts/balance.gd")
const PhysicsData = preload("res://scripts/physics_tuning.gd")
const BlueprintLibraryScript = preload("res://scripts/blueprint_library.gd")
const ProjectileScript = preload("res://scripts/projectile.gd")
const CosmoteerSfxScript = preload("res://scripts/cosmoteer_sfx.gd")
const SonarPulseScript = preload("res://scripts/sonar_pulse.gd")

## 엔진 · 추진기 · 하이퍼드라이브 판별 (지표면 콜로니 초거대 함선 프리셋에서 제거 대상)
static func is_engine_or_thruster_kind(kind: String) -> bool:
	var norm := BalanceData.normalize_kind(kind)
	if norm in ["thruster", "reverse_thruster", "rcs_thruster", "cosmo_engine_room", "cosmo_hyperdrive"]:
		return true
	if "thruster" in norm or "engine_room" in norm or "hyperdrive" in norm:
		return true
	var sp := BalanceData.module_spec(norm)
	if not str(sp.get("actuator", "")).is_empty():
		return true
	return false

## BlueprintLibrary 프리셋을 ShipBody / EnemyShip에 그대로 조립 (SSOT)
static func apply_blueprint_to_ship(
	ship: ShipBody,
	preset: Dictionary,
	strip_engines: bool = false,
	hp_scale: float = 1.0
) -> void:
	if ship == null or preset.is_empty():
		return
	ship.model.parts.clear()
	ship.model.diagonal_45 = bool(preset.get("diagonal_45", false))
	var parts_arr: Array = preset.get("parts", [])
	for p_v in parts_arr:
		var pd: Dictionary = p_v
		var k := str(pd.get("kind", "armor"))
		if strip_engines and is_engine_or_thruster_kind(k):
			continue
		var added := ship.model.add(k, Vector2i(int(pd.get("x", 0)), int(pd.get("y", 0))), int(pd.get("turn", 0)))
		if added != null and hp_scale != 1.0:
			added.max_hp = maxf(10.0, added.max_hp * hp_scale)
			added.hp = added.max_hp
	if ship.model.core_part() == null:
		ship.model.add("cosmo_cockpit", Vector2i.ZERO, 0)
	ship.shield_layers = ship.model.shield_capacity()
	ship.gravity_scale = 0.0
	ship.collision_layer = 1
	ship.collision_mask = 1
	ship.contact_monitor = true
	ship.max_contacts_reported = maxi(ship.max_contacts_reported, 12)
	ship.refresh_mass()
	ship.rebuild_exhaust_particles()
	ship.rebuild_voxel_renderer()
	ship.queue_redraw()

## 단일 발사체 생성기 (Main & ColonyMode 공용)
static func spawn_projectile(parent: Node2D, info: Dictionary) -> Projectile:
	if parent == null or info.is_empty():
		return null
	var proj: Projectile = ProjectileScript.new()
	parent.add_child(proj)
	proj.setup(info)
	return proj

## 주무장 일제 사격 (Main & ColonyMode 공용)
static func fire_ship_primary(
	ship: ShipBody,
	target_pos: Vector2,
	world_parent: Node2D,
	combat_fx: CombatFxLayer,
	cosmo_sfx: CosmoteerSfx,
	team_override: String = "",
	play_audio: bool = true
) -> Array[Projectile]:
	var spawned: Array[Projectile] = []
	if ship == null or not is_instance_valid(ship) or not ship.alive() or world_parent == null:
		return spawned
	var shots := ship.fire_primary_weapons(target_pos)
	var fx_budget := 8
	var fx_stride := maxi(1, int(ceili(float(shots.size()) / float(fx_budget))))
	var fired_sfx := ""
	for s_idx in shots.size():
		var shot: Dictionary = shots[s_idx]
		if not team_override.is_empty():
			shot["team"] = team_override
		if ship.weapon_damage_bonus > 0.0:
			shot["damage"] = float(shot.get("damage", 0.0)) + ship.weapon_damage_bonus
		var proj := spawn_projectile(world_parent, shot)
		if proj != null:
			spawned.append(proj)
		if fired_sfx.is_empty():
			fired_sfx = CosmoteerSfxScript.sfx_for_weapon_kind(str(shot.get("kind", "laser")))
		if combat_fx != null and (s_idx % fx_stride == 0):
			combat_fx.spawn_muzzle_for_shot(shot, (shot.velocity as Vector2) - ship.linear_velocity)
	if play_audio and not fired_sfx.is_empty() and cosmo_sfx != null:
		cosmo_sfx.play(fired_sfx)
	return spawned

## 자동 소형 미사일 + 유도 미사일 발사 (Main & ColonyMode 공용)
static func fire_ship_auto_missiles(
	ship: ShipBody,
	target_ship: ShipBody,
	world_parent: Node2D,
	combat_fx: CombatFxLayer,
	cosmo_sfx: CosmoteerSfx,
	play_audio: bool = true
) -> Array[Projectile]:
	var spawned: Array[Projectile] = []
	if ship == null or not is_instance_valid(ship) or not ship.alive():
		return spawned
	if target_ship == null or not is_instance_valid(target_ship) or not target_ship.alive():
		return spawned
	for missile in ship.fire_auto_mini_missiles(target_ship.global_position):
		missile.target_ship = target_ship
		missile.damage = float(missile.get("damage", 0.0)) + ship.weapon_damage_bonus
		missile.turn_speed = 2.5 + ship.missile_guidance_bonus
		missile.max_range = float(BalanceData.WEAPONS.mini_missile.range) * ship.missile_range_multiplier
		var proj := spawn_projectile(world_parent, missile)
		if proj != null:
			spawned.append(proj)
	var m_shot := ship.fire_missile(target_ship.global_position)
	if not m_shot.is_empty():
		m_shot.target_ship = target_ship
		m_shot.damage = float(m_shot.get("damage", 0.0)) + ship.weapon_damage_bonus
		m_shot.turn_speed = 2.5 + ship.missile_guidance_bonus
		m_shot.life = float(m_shot.get("life", 3.0)) * ship.missile_range_multiplier
		var m_proj := spawn_projectile(world_parent, m_shot)
		if m_proj != null:
			spawned.append(m_proj)
			if play_audio and cosmo_sfx != null:
				cosmo_sfx.play("shot_missile")
			if combat_fx != null:
				combat_fx.spawn_muzzle_for_shot(m_shot, (m_shot.velocity as Vector2) - ship.linear_velocity)
	return spawned

## 가장 가까운 선체 파츠 조회 (Main & ColonyMode 충각 충돌 공용)
static func closest_hull_part(ship: ShipBody, world_target: Vector2) -> PartData:
	var best_part: PartData = null
	var best_d2 := INF
	var fallback_part: PartData = null
	var fallback_d2 := INF
	for p in ship.model.parts:
		var wp := ship.to_global(ship.module_local_center(p))
		var d2 := wp.distance_squared_to(world_target)
		if p.hp > 0.0 and d2 < best_d2:
			best_d2 = d2
			best_part = p
		if d2 < fallback_d2:
			fallback_d2 = d2
			fallback_part = p
	return best_part if best_part != null else fallback_part

## 발사체 명중·방어막·레일건 장갑 관통·유폭 통합 처리 (Main & ColonyMode 공용 SSOT)
static func resolve_projectile_hit_on_ship(
	proj: Projectile,
	target: ShipBody,
	part: PartData,
	nearest_hit: float,
	combat_fx: CombatFxLayer,
	cosmo_sfx: CosmoteerSfx,
	play_audio: bool = true
) -> Dictionary:
	var impact_world: Vector2 = proj.previous_position.lerp(proj.global_position, clampf(nearest_hit, 0.0, 1.0))
	var impulse_mag: float = float(PhysicsData.PROJECTILE_IMPACT_IMPULSE.get(proj.kind, clampf(proj.damage * 2.8, 12.0, 150.0)))
	var eff_dmg: float = proj.damage * (proj.shield_mult if target.shield_layers > 0 else 1.0)
	var detached: Array[PartData] = target.damage_part(part, eff_dmg, proj.velocity, impact_world, false, impulse_mag)
	var shield_blocked: bool = target.last_hit_shield_absorbed
	if play_audio and cosmo_sfx != null and shield_blocked:
		cosmo_sfx.play("shield_hit")
	if combat_fx != null:
		combat_fx.spawn_hit(impact_world, proj.velocity, proj.tint, shield_blocked, eff_dmg, proj.hit_sprite)

	# Cosmoteer 레일건/고돌파 탄종 장갑 관통(Over-Penetration)
	if (proj.kind == "railgun" or proj.penetration > 7.0) and not shield_blocked and target.last_damage_leftover >= 2.0:
		var step_vec: Vector2 = proj.velocity.normalized() * (BalanceData.CELL * 0.88)
		var pen_damage: float = target.last_damage_leftover
		var prev_pt: Vector2 = impact_world
		for pen_idx in range(1, PhysicsData.RAILGUN_MAX_PENETRATIONS):
			var probe_world: Vector2 = impact_world + step_vec * float(pen_idx)
			var inner_part: PartData = target.model.part_at(target.local_cell_at(probe_world))
			if inner_part == null:
				continue
			var pen_detached: Array[PartData] = target.damage_part(inner_part, pen_damage, proj.velocity, probe_world, true, impulse_mag * 0.35)
			for item in pen_detached:
				detached.append(item)
			if combat_fx != null:
				combat_fx.spawn_railgun_pierce(prev_pt, probe_world)
				combat_fx.spawn_hit(probe_world, proj.velocity, proj.tint, false, pen_damage)
			prev_pt = probe_world
			pen_damage = target.last_damage_leftover
			if pen_damage < 2.0:
				break

	for blast in target.pop_volatile_blasts():
		if combat_fx != null:
			combat_fx.spawn_volatile_blast(blast.world_pos, str(blast.kind), float(blast.damage))

	var core := target.model.core_part()
	var core_destroyed := (core != null and core.hp <= 0.0)
	return {
		"impact_world": impact_world,
		"detached": detached,
		"shield_blocked": shield_blocked,
		"core_destroyed": core_destroyed,
	}

## 함선 간 충돌·충각 피해 및 반발 처리 (Main & ColonyMode 100% 공용 SSOT)
static func resolve_ship_ramming_pair(
	ship_a: ShipBody,
	ship_b: ShipBody,
	ram_cooldowns: Dictionary,
	combat_fx: CombatFxLayer,
	allow_core_kill_a: bool = true
) -> Dictionary:
	if ship_a == null or ship_b == null or not is_instance_valid(ship_a) or not is_instance_valid(ship_b):
		return {}
	if ship_a.is_destroying or ship_b.is_destroying or not ship_a.alive() or not ship_b.alive():
		return {}
	var id_a := ship_a.get_instance_id()
	var id_b := ship_b.get_instance_id()
	var pair_key := "%d:%d" % [mini(id_a, id_b), maxi(id_a, id_b)]
	if ram_cooldowns.has(pair_key):
		return {}
	if not ship_a.is_within_surface_range(ship_b, 8.0):
		return {}
	var a_part: PartData = closest_hull_part(ship_a, ship_b.global_position)
	var b_part: PartData = closest_hull_part(ship_b, ship_a.global_position)
	if a_part == null or b_part == null:
		return {}
	var a_pos: Vector2 = ship_a.to_global(ship_a.module_local_center(a_part))
	var b_pos: Vector2 = ship_b.to_global(ship_b.module_local_center(b_part))
	if a_pos.distance_squared_to(b_pos) > (BalanceData.CELL * 1.25) * (BalanceData.CELL * 1.25):
		return {}
	var axis: Vector2 = (ship_b.global_position - ship_a.global_position).normalized()
	if axis.length_squared() < 0.001:
		axis = Vector2.RIGHT
	var closing: float = (ship_a.linear_velocity - ship_b.linear_velocity).dot(axis)
	if closing < PhysicsData.RAM_MIN_SPEED:
		return {}
	ram_cooldowns[pair_key] = 0.42
	var mass_factor: float = clampf(sqrt(ship_a.mass * ship_b.mass) * 0.22, 0.65, 2.4)
	var base_dmg: float = (closing - PhysicsData.RAM_MIN_SPEED) * PhysicsData.RAM_DAMAGE_PER_SPEED * mass_factor
	var a_wedge: bool = a_part.kind in ["wedge", "wedge_long", "cosmo_armor_wedge"]
	var b_wedge: bool = b_part.kind in ["wedge", "wedge_long", "cosmo_armor_wedge"]
	var dmg_to_b: float = base_dmg * (PhysicsData.WEDGE_RAM_DAMAGE_MULT if a_wedge else 1.0) * (PhysicsData.WEDGE_SELF_DAMAGE_MULT if b_wedge else 1.0)
	var dmg_to_a: float = base_dmg * (PhysicsData.WEDGE_SELF_DAMAGE_MULT if a_wedge else 1.0) * (PhysicsData.WEDGE_RAM_DAMAGE_MULT if b_wedge else 1.0)
	var contact_pt: Vector2 = a_pos.lerp(b_pos, 0.5)
	var b_detached: Array[PartData] = ship_b.damage_part(b_part, dmg_to_b, axis * closing, contact_pt, true, closing * 0.35)
	var a_detached: Array[PartData] = ship_a.damage_part(a_part, dmg_to_a, -axis * closing, contact_pt, true, closing * 0.35)
	if not allow_core_kill_a:
		var a_core := ship_a.model.core_part()
		if a_core != null and a_core.hp <= 10.0:
			a_core.hp = 10.0
	if combat_fx != null:
		combat_fx.spawn_hit(contact_pt, axis * closing, Color("ffd36e") if a_wedge else Color("ff9e7d"), false, dmg_to_b)
		if a_wedge:
			combat_fx.spawn_popup(contact_pt + Vector2(0, -22), "쐐기 충각!", Color("ffd36e"))
	for blast in ship_b.pop_volatile_blasts():
		if combat_fx != null:
			combat_fx.spawn_volatile_blast(blast.world_pos, str(blast.kind), float(blast.damage))
	for blast in ship_a.pop_volatile_blasts():
		if combat_fx != null:
			combat_fx.spawn_volatile_blast(blast.world_pos, str(blast.kind), float(blast.damage))
	var a_core_now := ship_a.model.core_part()
	var b_core_now := ship_b.model.core_part()
	return {
		"hit": true,
		"axis": axis,
		"closing": closing,
		"a_detached": a_detached,
		"b_detached": b_detached,
		"a_destroyed": allow_core_kill_a and a_core_now != null and a_core_now.hp <= 0.0,
		"b_destroyed": b_core_now != null and b_core_now.hp <= 0.0,
	}

## 함선 근접 클릭 피킹 (Main & ColonyMode 공용 SSOT)
static func nearest_enemy_at(enemies: Array, point: Vector2, max_range: float) -> EnemyShip:
	var candidate: EnemyShip = null
	var best_squared := INF
	for enemy_v in enemies:
		if not (enemy_v is EnemyShip):
			continue
		var enemy: EnemyShip = enemy_v
		if not is_instance_valid(enemy) or not enemy.alive():
			continue
		var distance_squared := enemy.distance_squared_to_collision_box(point)
		if distance_squared <= max_range * max_range and distance_squared < best_squared:
			candidate = enemy
			best_squared = distance_squared
	return candidate

## 기준점에서 가장 가까운 생존 적 함선 선택 (Main & ColonyMode 공용 SSOT)
static func pick_nearest_enemy(enemies: Array, origin: Vector2) -> EnemyShip:
	var best: EnemyShip = null
	var best_d2 := INF
	for enemy_v in enemies:
		if not (enemy_v is EnemyShip):
			continue
		var enemy: EnemyShip = enemy_v
		if not is_instance_valid(enemy) or not enemy.alive():
			continue
		var d2 := enemy.global_position.distance_squared_to(origin)
		if d2 < best_d2:
			best_d2 = d2
			best = enemy
	return best

## 원형 소나 파동 발신 및 결과 팝업 연동 (Main · ColonyMode · GrappleLab · SonarLab 공용 SSOT)
static func launch_sonar_pulse(
	prev_sonar: SonarPulse,
	parent_layer: Node2D,
	emitter: ShipBody,
	ships: Array,
	stations: Array = [],
	salvage_nodes: Array = [],
	custom_max_range: float = -1.0,
	sonar_popup: SonarResultPopup = null,
	on_detected: Callable = Callable(),
	on_completed: Callable = Callable()
) -> SonarPulse:
	if prev_sonar != null and is_instance_valid(prev_sonar):
		prev_sonar.queue_free()
	if parent_layer == null or emitter == null or not is_instance_valid(emitter):
		return null
	var pulse: SonarPulse = SonarPulseScript.new()
	parent_layer.add_child(pulse)
	if on_detected.is_valid():
		pulse.ship_detected.connect(on_detected)
	pulse.scan_completed.connect(func(report: Dictionary) -> void:
		if sonar_popup != null and is_instance_valid(sonar_popup):
			sonar_popup.show_report(report)
		if on_completed.is_valid():
			on_completed.call(report))
	pulse.launch(emitter, ships, stations, salvage_nodes, custom_max_range)
	return pulse
