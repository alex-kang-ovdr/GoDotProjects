class_name FTLBattleView
extends Node2D

## Authentic FTL: Faster Than Light 2D Ship & Combat Renderer.
## Draws real PNG hulls, floors, cloaks, shields, room interiors, weapon mount strips,
## animated crew sprites, fires, breaches, drones, projectiles, beams, and popups from FTLPkg.

const CELL := 35.0
const PLAYER_ORIGIN := Vector2(165.0, 210.0)
const ENEMY_BOX := Rect2(815.0, 120.0, 425.0, 445.0)
const BG_LIST := [
	"stars/bg_blueStarcluster.png",
	"stars/bg_dullstars.png",
	"stars/bg_dullstars2.png",
	"stars/bg_lonelystar.png",
	"stars/bg_lonelyRedStar.png",
	"stars/bg_darknebula.png",
]

var pkg: FTLPkg
var db: FTLDatabase
var player_ship: FTLShip
var enemy_ship: FTLShip

var bg_index: int = 0
var hazard_kind: String = ""
var is_nebula: bool = false
var paused: bool = false
var targeting_weapon_idx: int = -1
var special_target_mode: String = "" # "", "tp_send", "tp_back", "hack", "mind"
var hover_pos: Vector2 = Vector2.ZERO
var anim_clock: float = 0.0
var screen_shake: float = 0.0
var player_hit_flash: float = 0.0
var enemy_hit_flash: float = 0.0

# Binary-extracted (morluto/rea + Kuna) VFX & GPU shader state
var pulsar_wave_prog: float = 0.0 # 0x41a000: 0 = idle, (0..1) = expanding EMP wave
var pulsar_wave_active: bool = false
var solar_flare_val: float = 0.0  # Solar flare radial heatwave intensity 0..1
var storm_lightning_val: float = 0.0 # 0x41e1e0: 0.25s peak Ion Storm lightning flash
var storm_lightning_timer: float = 4.5
var storm_lightning_angle: float = 0.0 # 90-deg stepped rotation (0x41e1e0)
var storm_lightning_pos: Vector2 = Vector2(640.0, 260.0)
var jump_warp_prog: float = 0.0   # 0x493f70: FTL Jump hyperspace warp 0..1
var jump_warp_active: bool = false
var pending_ambient_sfx: Array[String] = []

# Per-ship GPU shader state for Shields (0x632410 / 0x631cb0 / 0x631930)
var _player_shield_fx_state: Dictionary = {"wipe_mode": 0.0, "wipe_prog": 0.0, "wipe_uv": Vector2(0.5, 0.5), "impact_uv": Vector2(0.85, 0.5), "impact_life": 0.0, "was_zoltan": false}
var _enemy_shield_fx_state: Dictionary = {"wipe_mode": 0.0, "wipe_prog": 0.0, "wipe_uv": Vector2(0.5, 0.5), "impact_uv": Vector2(0.15, 0.5), "impact_life": 0.0, "was_zoltan": false}

# GPU Shader resources & lightweight overlay nodes (WebGL2 & OpenGL3 compatible)
var _shield_shader: Shader = null
var _cloak_shader: Shader = null
var _beam_shader: Shader = null
var _space_vfx_shader: Shader = null
var _player_shield_node: Sprite2D = null
var _enemy_shield_node: Sprite2D = null
var _player_cloak_node: Sprite2D = null
var _enemy_cloak_node: Sprite2D = null
var _beam_fx_pool: Array[ColorRect] = []
var _space_vfx_rect: ColorRect = null
var _gpu_nodes_ready: bool = false

# Beam drag-line aiming state (in enemy ship local coordinates)
var beam_drag_active: bool = false
var beam_drag_start: Vector2 = Vector2.ZERO
var beam_drag_end: Vector2 = Vector2.ZERO
var beam_drag_rooms: Array[int] = []

# Active projectiles, beams, scorch puffs, ripples, explosions, destruction gibs, teleports, popups
var projectiles: Array = [] # {from_ship, to_ship, bp, target_room, pos, start_pos, end_pos, t, dur}
var beams: Array = []       # {origin_world, sweep_start_world, sweep_end_world, color, life, max_life, beam_length_px, zoltan_hit1, zoltan_hit2, scorch_accum, last_contact}
var beam_scorch_puffs: Array = [] # 0x438c30: {pos, kind("fire_smoke"|"explosion"), scale, life, max_life}
var explosions: Array = []  # {pos, life, max_life, radius, scale_mult}
var destruction_fx: Array = [] # 0x493f70: {img_name, origin, scale, img_rect, bounds, is_player_side, timer, split_time, max_time, exploded_split, next_blast_t, gibs}
var shield_hits: Array = [] # {ship, pos, life, max_life}
var teleport_fx: Array = [] # {pos, incoming, life, max_life}
var popups: Array = []      # {pos, text, color, life, max_life}

# Computed transforms for hit-testing
var _player_offset: Vector2 = PLAYER_ORIGIN
var _player_scale: float = 1.0
var _enemy_offset: Vector2 = Vector2(960.0, 290.0)
var _enemy_scale: float = 0.88

signal enemy_room_clicked(room_id: int)
signal enemy_room_right_clicked(room_id: int)
signal enemy_beam_aimed(beam_start: Vector2, beam_end: Vector2, beam_rooms: Array)
signal player_room_clicked(room_id: int, button_index: int)
signal player_door_clicked(door_idx: int)
signal crew_clicked(crew_id: int)
signal boarder_clicked(crew_id: int)


func _ready() -> void:
	_ensure_gpu_shader_nodes()


func setup(p_pkg: FTLPkg, p_db: FTLDatabase) -> void:
	pkg = p_pkg
	db = p_db
	_ensure_gpu_shader_nodes()


func _ensure_gpu_shader_nodes() -> void:
	if _gpu_nodes_ready:
		return
	_gpu_nodes_ready = true
	if ResourceLoader.exists("res://shaders/ftl_shield_bubble.gdshader"):
		_shield_shader = load("res://shaders/ftl_shield_bubble.gdshader") as Shader
	if ResourceLoader.exists("res://shaders/ftl_cloak_phase.gdshader"):
		_cloak_shader = load("res://shaders/ftl_cloak_phase.gdshader") as Shader
	if ResourceLoader.exists("res://shaders/ftl_beam_energy.gdshader"):
		_beam_shader = load("res://shaders/ftl_beam_energy.gdshader") as Shader
	if ResourceLoader.exists("res://shaders/ftl_space_vfx.gdshader"):
		_space_vfx_shader = load("res://shaders/ftl_space_vfx.gdshader") as Shader

	if _shield_shader != null:
		_player_shield_node = Sprite2D.new()
		_player_shield_node.name = "PlayerShieldShaderFX"
		_player_shield_node.centered = false
		_player_shield_node.z_index = 1
		_player_shield_node.visible = false
		var psm := ShaderMaterial.new()
		psm.shader = _shield_shader
		_player_shield_node.material = psm
		add_child(_player_shield_node)

		_enemy_shield_node = Sprite2D.new()
		_enemy_shield_node.name = "EnemyShieldShaderFX"
		_enemy_shield_node.centered = false
		_enemy_shield_node.z_index = 1
		_enemy_shield_node.visible = false
		var esm := ShaderMaterial.new()
		esm.shader = _shield_shader
		_enemy_shield_node.material = esm
		add_child(_enemy_shield_node)

	if _cloak_shader != null:
		_player_cloak_node = Sprite2D.new()
		_player_cloak_node.name = "PlayerCloakShaderFX"
		_player_cloak_node.centered = false
		_player_cloak_node.z_index = 1
		_player_cloak_node.visible = false
		var pcm := ShaderMaterial.new()
		pcm.shader = _cloak_shader
		_player_cloak_node.material = pcm
		add_child(_player_cloak_node)

		_enemy_cloak_node = Sprite2D.new()
		_enemy_cloak_node.name = "EnemyCloakShaderFX"
		_enemy_cloak_node.centered = false
		_enemy_cloak_node.z_index = 1
		_enemy_cloak_node.visible = false
		var ecm := ShaderMaterial.new()
		ecm.shader = _cloak_shader
		_enemy_cloak_node.material = ecm
		add_child(_enemy_cloak_node)

	if _beam_shader != null:
		for bi in range(6):
			var br := ColorRect.new()
			br.name = "BeamShaderFX_%d" % bi
			br.mouse_filter = Control.MOUSE_FILTER_IGNORE
			br.z_index = 2
			br.visible = false
			var bmat := ShaderMaterial.new()
			bmat.shader = _beam_shader
			br.material = bmat
			add_child(br)
			_beam_fx_pool.append(br)

	if _space_vfx_shader != null:
		_space_vfx_rect = ColorRect.new()
		_space_vfx_rect.name = "SpaceVfxShaderFX"
		_space_vfx_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_space_vfx_rect.z_index = 3
		_space_vfx_rect.position = Vector2.ZERO
		_space_vfx_rect.size = Vector2(1280.0, 720.0)
		_space_vfx_rect.visible = false
		var svmat := ShaderMaterial.new()
		svmat.shader = _space_vfx_shader
		_space_vfx_rect.material = svmat
		add_child(_space_vfx_rect)


func trigger_pulsar_wave_fx() -> void:
	# Authentic FTL 1.6 SpaceManager Pulsar EMP expanding shockwave (0x41a000)
	pulsar_wave_active = true
	pulsar_wave_prog = 0.005
	screen_shake = maxf(screen_shake, 6.0)
	pending_ambient_sfx.append("audio/waves/dlc/AESFX_Pulsar_Pulse.ogg")
	_sync_gpu_shader_nodes()
	queue_redraw()


func trigger_solar_flare_fx() -> void:
	# Authentic FTL 1.6 SpaceManager Solar Flare heatwave pulse
	solar_flare_val = 1.0
	screen_shake = maxf(screen_shake, 7.5)
	_sync_gpu_shader_nodes()
	queue_redraw()


func trigger_lightning_fx() -> void:
	# Authentic FTL 1.6 SpaceManager Ion Storm 90-degree lightning flash (0x41e1e0)
	storm_lightning_val = 1.0
	storm_lightning_angle = float(randi() % 4) * (PI * 0.5)
	storm_lightning_pos = Vector2(randf_range(260.0, 1020.0), randf_range(120.0, 520.0))
	pending_ambient_sfx.append("audio/waves/environment/bp_lightning%d_01.ogg" % (randi() % 4 + 1))
	_sync_gpu_shader_nodes()
	queue_redraw()


func trigger_jump_warp_fx() -> void:
	# Authentic FTL 1.6 ExplosionAnimation FTL Jump hyperspace streak & whiteout (0x493f70)
	jump_warp_active = true
	jump_warp_prog = 0.005
	_sync_gpu_shader_nodes()
	queue_redraw()


func trigger_ship_destruction(ship: FTLShip) -> void:
	# Authentic FTL 1.6 ExplosionAnimation (0x493f70): 1.5s chain explosions -> 3x giant 2.0x blasts + spinning hull gibs!
	if ship == null:
		return
	var is_pl := (ship == player_ship)
	var origin := _player_offset if is_pl else _enemy_offset
	var sc := _player_scale if is_pl else _enemy_scale
	var bounds := ship.get_ship_bounds_local()
	var img_rect: Rect2 = ship.layout.get("img_rect", Rect2(-59, -103, 652, 418))
	destruction_fx.append({
		"img_name": ship.img_name,
		"origin": origin,
		"scale": sc,
		"img_rect": img_rect,
		"bounds": bounds,
		"is_player_side": is_pl,
		"timer": 0.0,
		"split_time": 1.5,
		"max_time": 3.6,
		"exploded_split": false,
		"next_blast_t": 0.05,
		"gibs": [],
	})
	screen_shake = maxf(screen_shake, 9.0)
	queue_redraw()


func set_ships(p_player: FTLShip, p_enemy: FTLShip) -> void:
	player_ship = p_player
	enemy_ship = p_enemy
	_recompute_transforms()
	_sync_gpu_shader_nodes()
	queue_redraw()


func set_backdrop(seed_val: int, nebula: bool, hazard: String) -> void:
	bg_index = abs(seed_val) % BG_LIST.size()
	is_nebula = nebula
	hazard_kind = hazard
	queue_redraw()


func clear_combat_fx() -> void:
	projectiles.clear()
	beams.clear()
	beam_scorch_puffs.clear()
	explosions.clear()
	destruction_fx.clear()
	shield_hits.clear()
	teleport_fx.clear()
	popups.clear()
	beam_drag_active = false
	beam_drag_rooms.clear()
	_player_shield_fx_state.wipe_mode = 0.0
	_player_shield_fx_state.wipe_prog = 0.0
	_player_shield_fx_state.impact_life = 0.0
	_enemy_shield_fx_state.wipe_mode = 0.0
	_enemy_shield_fx_state.wipe_prog = 0.0
	_enemy_shield_fx_state.impact_life = 0.0
	_sync_gpu_shader_nodes()


func spawn_shot(shot: Dictionary) -> void:
	var from_ship: FTLShip = shot.from_ship
	var to_ship: FTLShip = shot.to_ship
	var w: Dictionary = shot.weapon
	var bp: Dictionary = w.bp
	var weapon_idx: int = int(shot.get("weapon_idx", -1))
	var target_room: int = int(shot.target_room)
	var wtype := str(bp.get("type", "LASER"))
	var shots := maxi(1, int(bp.get("shots", 1)))
	var mount_idx := weapon_idx if weapon_idx >= 0 else int(w.get("mount_idx", 0))
	if weapon_idx >= 0 and weapon_idx < from_ship.weapons.size():
		from_ship.weapons[weapon_idx]["fire_shot_idx"] = 0
	var origin_world := _weapon_mount_world(from_ship, mount_idx, 0, w)
	var target_world := ship_local_to_world(to_ship, to_ship.get_room_center_local(target_room))

	if wtype == "BEAM":
		var hit_rooms: Array[int] = []
		var b_start_local: Vector2 = shot.get("beam_start", Vector2.ZERO)
		var b_end_local: Vector2 = shot.get("beam_end", Vector2.ZERO)
		var raw_rooms: Array = shot.get("beam_rooms", [])
		for rr_id in raw_rooms:
			hit_rooms.append(int(rr_id))
		if hit_rooms.is_empty():
			# Fallback auto-sweep if AI or single-click fired without drag
			hit_rooms.append(target_room)
			var base_c := to_ship.get_room_center_local(target_room)
			var blen := clampf(float(bp.get("length", 80.0)), 45.0, 175.0)
			for r in to_ship.rooms:
				if int(r.id) != target_room and hit_rooms.size() < 3:
					if to_ship.get_room_center_local(int(r.id)).distance_to(base_c) <= blen:
						hit_rooms.append(int(r.id))
			b_start_local = base_c
			b_end_local = to_ship.get_room_center_local(hit_rooms[-1])
		var sweep_start_w := ship_local_to_world(to_ship, b_start_local)
		var sweep_end_w := ship_local_to_world(to_ship, b_end_local)
		var sweep_dist := maxf(40.0, b_start_local.distance_to(b_end_local))
		var beam_dur := clampf(sweep_dist / 95.0, 0.72, 1.15)
		beams.append({
			"from_ship": from_ship,
			"to_ship": to_ship,
			"bp": bp,
			"mount_idx": mount_idx,
			"weapon_ref": w,
			"origin_world": origin_world,
			"sweep_start_world": sweep_start_w,
			"sweep_end_world": sweep_end_w,
			"beam_length_px": b_start_local.distance_to(b_end_local),
			"hit_rooms": hit_rooms,
			"applied_idx": 0,
			"zoltan_hit1": false,
			"zoltan_hit2": false,
			"scorch_accum": 0.0,
			"last_contact": sweep_start_w,
			"color": bp.get("color", Color(1.0, 0.25, 0.15)),
			"life": beam_dur,
			"max_life": beam_dur,
		})
		return

	if wtype == "BOMB":
		# Authentic FTL BombProjectile (0x44fde0): materializes at 0 deg directly in target room playing its 9-frame strip!
		projectiles.append({
			"from_ship": from_ship,
			"to_ship": to_ship,
			"bp": bp,
			"weapon_idx": weapon_idx,
			"mount_idx": mount_idx,
			"shot_index": 0,
			"launched": true,
			"fake": false,
			"image_override": "",
			"target_room": target_room,
			"start_pos": target_world,
			"end_pos": target_world,
			"pos": target_world,
			"t": 0.0,
			"dur": 0.55,
			"is_bomb": true,
			"fly_past": false,
			"vel": Vector2.ZERO,
		})
		return

	var speed := maxf(22.0, float(bp.get("speed", 60.0)))
	var dist := maxf(180.0, origin_world.distance_to(target_world))
	var dur := clampf(dist / (speed * 11.0), 0.30, 1.45)
	var is_flak := (wtype == "BURST" or float(bp.get("radius", 0.0)) > 0.0)
	var flak_rad := maxf(28.0, float(bp.get("radius", 42.0)))
	var target_local := to_ship.get_room_center_local(target_room)

	# Build projectile specs (includes authentic <projectiles> real + fake debris for Flak I/II/Artillery!)
	var proj_specs: Array = []
	var plist: Array = bp.get("projectiles_list", [])
	if is_flak and not plist.is_empty():
		var real_emitted := 0
		for pe in plist:
			var pcnt := maxi(1, int(pe.get("count", 1)))
			var is_fk := bool(pe.get("fake", false))
			var pimg := str(pe.get("image", ""))
			for _k in range(pcnt):
				if not is_fk:
					real_emitted += 1
				proj_specs.append({"fake": is_fk, "image": pimg})
		while real_emitted < shots:
			real_emitted += 1
			proj_specs.append({"fake": false, "image": str(bp.get("image", ""))})
	else:
		for _s in range(shots):
			proj_specs.append({"fake": false, "image": str(bp.get("image", ""))})

	for s_i in range(proj_specs.size()):
		var ps: Dictionary = proj_specs[s_i]
		var is_fk := bool(ps.get("fake", false))
		var impact_room := target_room
		var end_w := target_world
		# Authentic FTL ProjectileFactory burst cadence: 0.25s between consecutive shots (0.03s tight swarm for Flak)!
		var stagger := -float(s_i) * (0.025 if is_flak else 0.25)
		var shot_origin := _weapon_mount_world(from_ship, mount_idx, s_i, w)
		if is_flak:
			var ang := randf() * TAU
			var r_off := sqrt(randf()) * flak_rad
			var land_local := target_local + Vector2(cos(ang), sin(ang)) * r_off
			var found_r := to_ship.find_room_at_local(land_local)
			if found_r >= 0:
				impact_room = found_r
			end_w = ship_local_to_world(to_ship, land_local)
		elif shots > 1:
			end_w = target_world + Vector2(randf_range(-8.0, 8.0), randf_range(-8.0, 8.0))
		var shot_dur := dur + (randf_range(-0.04, 0.06) if is_flak else 0.0)
		projectiles.append({
			"from_ship": from_ship,
			"to_ship": to_ship,
			"bp": bp,
			"weapon_idx": weapon_idx,
			"mount_idx": mount_idx,
			"shot_index": s_i,
			"launched": (s_i == 0 or is_flak),
			"fake": is_fk,
			"image_override": str(ps.get("image", "")),
			"spin_seed": randf() * TAU,
			"target_room": impact_room,
			"start_pos": shot_origin,
			"end_pos": end_w,
			"pos": shot_origin,
			"t": stagger,
			"dur": shot_dur,
			"is_bomb": false,
			"fly_past": false,
			"vel": (end_w - shot_origin) / maxf(0.08, shot_dur),
		})


func step_fx(delta: float) -> void:
	anim_clock += delta
	screen_shake = maxf(0.0, screen_shake - delta * 22.0)
	player_hit_flash = maxf(0.0, player_hit_flash - delta * 3.5)
	enemy_hit_flash = maxf(0.0, enemy_hit_flash - delta * 3.5)
	_recompute_transforms()

	# Drain ship-emitted popups & explosions
	for sh in [player_ship, enemy_ship]:
		if sh == null:
			continue
		for pop in sh.pending_popups:
			var pop_ship: FTLShip = pop.get("ship", sh)
			popups.append({
				"pos": ship_local_to_world(pop_ship, pop.pos_local),
				"text": str(pop.text),
				"color": pop.color,
				"life": 1.05,
				"max_life": 1.05,
			})
		sh.pending_popups.clear()
		for ex in sh.pending_explosions:
			var is_big := bool(ex.big)
			explosions.append({
				"pos": ship_local_to_world(sh, ex.pos_local),
				"life": 0.45 if is_big else 0.32,
				"max_life": 0.45 if is_big else 0.32,
				"radius": 34.0 if is_big else 22.0,
				"explosion_id": str(ex.get("explosion", "")),
			})
			screen_shake = minf(12.0, screen_shake + (7.5 if is_big else 4.0))
			if sh == player_ship:
				player_hit_flash = 1.0
			else:
				enemy_hit_flash = 1.0
		sh.pending_explosions.clear()
		for tp in sh.pending_teleports:
			teleport_fx.append({
				"pos": ship_local_to_world(tp.ship, tp.pos_local),
				"incoming": bool(tp.incoming),
				"life": 0.65,
				"max_life": 0.65,
			})
		sh.pending_teleports.clear()
		var st_ref: Dictionary = _player_shield_fx_state if sh == player_ship else _enemy_shield_fx_state
		for sev in sh.pending_shield_events:
			var etype := str(sev.get("type", "impact"))
			var pos_loc: Vector2 = sev.get("pos_local", sh.get_ship_bounds_local().get_center())
			var uv := _local_to_shield_uv(sh, pos_loc)
			if etype == "pop":
				st_ref.wipe_mode = 1.0
				st_ref.wipe_prog = 0.01
				st_ref.wipe_uv = uv
				st_ref.was_zoltan = false
				st_ref.impact_uv = uv
				st_ref.impact_life = 1.0
			elif etype == "zoltan_break":
				st_ref.wipe_mode = 2.0
				st_ref.wipe_prog = 0.01
				st_ref.wipe_uv = uv
				st_ref.was_zoltan = true
				st_ref.impact_uv = uv
				st_ref.impact_life = 1.0
			elif etype == "raise":
				st_ref.wipe_mode = 3.0
				st_ref.wipe_prog = 0.01
				st_ref.wipe_uv = Vector2(0.5, 0.5)
				st_ref.was_zoltan = false
			else:
				st_ref.impact_uv = uv
				st_ref.impact_life = 1.0
		sh.pending_shield_events.clear()

	# Advance GPU shader FX envelopes (even softly when paused for jump/shield wipe completion)
	for st_ref in [_player_shield_fx_state, _enemy_shield_fx_state]:
		if float(st_ref.wipe_mode) > 0.5:
			st_ref.wipe_prog = float(st_ref.wipe_prog) + delta * 2.2
			if float(st_ref.wipe_prog) >= 1.0:
				st_ref.wipe_mode = 0.0
				st_ref.wipe_prog = 0.0
		if float(st_ref.impact_life) > 0.0:
			st_ref.impact_life = maxf(0.0, float(st_ref.impact_life) - delta * 2.2)

	if pulsar_wave_active:
		pulsar_wave_prog += delta / 1.35
		if pulsar_wave_prog >= 1.0:
			pulsar_wave_prog = 0.0
			pulsar_wave_active = false
	if solar_flare_val > 0.0:
		solar_flare_val = maxf(0.0, solar_flare_val - delta * 0.52)
	if storm_lightning_val > 0.0:
		storm_lightning_val = maxf(0.0, storm_lightning_val - delta * 2.4)
	if jump_warp_active:
		jump_warp_prog += delta / 1.05
		if jump_warp_prog >= 1.0:
			jump_warp_prog = 0.0
			jump_warp_active = false

	if not paused:
		# Authentic FTL 1.6 Ion Storm periodic 90-deg lightning flashes (0x41e1e0: every 6.25..18.75s)
		if hazard_kind == "ion_storm":
			storm_lightning_timer -= delta
			if storm_lightning_timer <= 0.0:
				storm_lightning_timer = randf_range(6.25, 14.5)
				trigger_lightning_fx()
		# Advance projectiles (with sequential per-shot burst muzzle recoil/SFX, shield-surface stop, & miss fly-past!)
		var alive_proj: Array = []
		for p in projectiles:
			if bool(p.get("fly_past", false)):
				p.t = float(p.t) + delta
				p.pos = (p.pos as Vector2) + (p.vel as Vector2) * delta
				if float(p.t) < float(p.dur) + 0.38:
					alive_proj.append(p)
				continue

			var prev_t := float(p.t)
			p.t = prev_t + delta
			if float(p.t) < 0.0:
				alive_proj.append(p)
				continue

			# Trigger per-shot turret fireFrame + recoil + launchSound when staggered burst shot launches!
			if not bool(p.get("launched", true)):
				p.launched = true
				var fship: FTLShip = p.from_ship
				var widx := int(p.get("weapon_idx", -1))
				var midx := int(p.get("mount_idx", 0))
				if fship != null and fship.hull > 0:
					var wdict: Dictionary = {}
					if widx >= 0 and widx < fship.weapons.size():
						fship.weapons[widx].fire_anim = 1.0
						fship.weapons[widx]["fire_shot_idx"] = int(p.get("shot_index", 1))
						wdict = fship.weapons[widx]
					var live_muz := _weapon_mount_world(fship, midx, int(p.get("shot_index", 0)), wdict)
					p.start_pos = live_muz
					p.pos = live_muz
					p.vel = ((p.end_pos as Vector2) - live_muz) / maxf(0.08, float(p.dur))
					if not bool(p.get("fake", false)):
						var lsnds: Array = p.bp.get("launchSounds", [])
						if not lsnds.is_empty():
							fship.pending_sfx.append(str(lsnds[randi() % lsnds.size()]))

			var u := clampf(float(p.t) / maxf(0.05, float(p.dur)), 0.0, 1.0)
			p.pos = (p.start_pos as Vector2).lerp(p.end_pos as Vector2, u)
			var ptype := str(p.bp.get("type", ""))
			var to_ship: FTLShip = p.to_ship

			# Defense Drone I & II interception
			if u >= 0.58 and u <= 0.76 and not bool(p.get("is_bomb", false)) and not bool(p.get("fake", false)) and _try_defense_drone_intercept(to_ship, p.pos, ptype, p.from_ship):
				explosions.append({"pos": p.pos, "life": 0.25, "max_life": 0.25, "radius": 18.0, "explosion_id": ""})
				popups.append({"pos": p.pos, "text": "INTERCEPT!", "color": Color("65e8ff"), "life": 0.85, "max_life": 0.85})
				continue

			# Shield-surface perimeter impact check (~u = 0.78 on shield dome perimeter)
			var sp := int(p.bp.get("sp", 0))
			var shield_blocks := (
				to_ship != null and to_ship.hull > 0
				and not bool(p.get("is_bomb", false))
				and ptype != "MISSILES"
				and (to_ship.zoltan_shield > 0 or to_ship.shield_layers > sp)
			)
			var trigger_u := 0.78 if shield_blocks else 1.0
			if u >= trigger_u:
				if bool(p.get("fake", false)):
					continue
				if to_ship != null and to_ship.hull > 0:
					var res := to_ship.apply_projectile_impact(p.bp, int(p.target_room), p.from_ship != null and p.from_ship.has_augment("ZOLTAN_BYPASS"), p.from_ship)
					if res == "miss" and not bool(p.get("is_bomb", false)):
						# Authentic FTL: missed shots fly right past the target ship into deep space!
						p.fly_past = true
						alive_proj.append(p)
					elif res in ["shield", "shield_ion", "zoltan_shield"]:
						shield_hits.append({"pos": p.pos, "life": 0.35, "max_life": 0.35})
			else:
				alive_proj.append(p)
		projectiles = alive_proj

		# Progressive sweeping Beams (0x438880 Zoltan Dual-Hit at u=0.33 & u=0.80 when len>20 + 0x438c30 5px scorch trail!)
		var alive_beams: Array = []
		for b in beams:
			b.life = float(b.life) - delta
			var b_from: FTLShip = b.get("from_ship", null)
			var b_to: FTLShip = b.get("to_ship", null)
			if b_from != null and b_from.hull > 0:
				b.origin_world = _weapon_mount_world(b_from, int(b.get("mount_idx", 0)), 0, b.get("weapon_ref", {}))
			var max_l := maxf(0.01, float(b.max_life))
			var u_b := clampf(1.0 - float(b.life) / max_l, 0.0, 1.0)
			var contact_w: Vector2 = (b.sweep_start_world as Vector2).lerp(b.sweep_end_world as Vector2, u_b)
			var b_bp: Dictionary = b.get("bp", {})

			# Authentic FTL 1.6 BeamWeapon::Update (0x438880): hits Zoltan Super-Shield at u=0.33 AND u=0.80 if length > 20.0!
			var zoltan_blocked := (b_to != null and b_to.hull > 0 and b_to.zoltan_shield > 0)
			if zoltan_blocked:
				var blen_px := float(b.get("beam_length_px", 60.0))
				var z_rid := int(b.get("hit_rooms", [0])[0]) if not b.get("hit_rooms", []).is_empty() else 0
				if u_b >= 0.33 and not bool(b.get("zoltan_hit1", false)):
					b["zoltan_hit1"] = true
					b_to.apply_projectile_impact(b_bp, z_rid, b_from != null and b_from.has_augment("ZOLTAN_BYPASS"), b_from)
					shield_hits.append({"pos": contact_w, "life": 0.35, "max_life": 0.35})
				if u_b >= 0.80 and not bool(b.get("zoltan_hit2", false)) and blen_px > 20.0 and b_to.zoltan_shield > 0:
					b["zoltan_hit2"] = true
					b_to.apply_projectile_impact(b_bp, z_rid, b_from != null and b_from.has_augment("ZOLTAN_BYPASS"), b_from)
					shield_hits.append({"pos": contact_w, "life": 0.35, "max_life": 0.35})
			else:
				var hrooms: Array = b.get("hit_rooms", [])
				var app_i := int(b.get("applied_idx", 0))
				while app_i < hrooms.size() and u_b >= (float(app_i) + 0.12) / float(maxi(1, hrooms.size())):
					if b_to != null and b_to.hull > 0:
						var rid := int(hrooms[app_i])
						var bres := b_to.apply_projectile_impact(b_bp, rid, b_from != null and b_from.has_augment("ZOLTAN_BYPASS"), b_from)
						if bres in ["shield", "zoltan_shield"]:
							shield_hits.append({"pos": contact_w, "life": 0.35, "max_life": 0.35})
					app_i += 1
				b["applied_idx"] = app_i

			# Authentic FTL 1.6 BeamWeapon::UpdateSmoke (0x438c30): every 5.0px along sweep spawns fire_smoke (1-2 dmg) or explosion1 (3+ dmg)!
			if b_to != null and b_to.hull > 0 and b_to.zoltan_shield <= 0 and not b_bp.is_empty():
				var prev_c: Vector2 = b.get("last_contact", contact_w)
				var step_px := contact_w.distance_to(prev_c)
				b["last_contact"] = contact_w
				var s_acc := float(b.get("scorch_accum", 0.0)) + step_px
				var raw_dmg := int(b_bp.get("damage", 1))
				var net_sh := maxi(0, b_to.shield_layers - int(b_bp.get("sp", 0)))
				var pen_dmg := raw_dmg - net_sh
				if pen_dmg > 0 and s_acc >= 5.0:
					s_acc = fmod(s_acc, 5.0)
					if pen_dmg >= 3:
						beam_scorch_puffs.append({
							"pos": contact_w + Vector2(randf_range(-4.0, 4.0), randf_range(-4.0, 4.0)),
							"kind": "explosion",
							"scale": 0.75,
							"life": 0.38,
							"max_life": 0.38,
						})
					else:
						beam_scorch_puffs.append({
							"pos": contact_w + Vector2(randf_range(-3.0, 3.0), randf_range(-3.0, 3.0)),
							"kind": "fire_smoke",
							"scale": 0.50 if pen_dmg == 2 else 0.40,
							"life": 0.46,
							"max_life": 0.46,
						})
				b["scorch_accum"] = s_acc

			if float(b.life) > 0.0:
				alive_beams.append(b)
		beams = alive_beams

		var alive_scorch: Array = []
		for spf in beam_scorch_puffs:
			spf.life = float(spf.life) - delta
			if float(spf.life) > 0.0:
				alive_scorch.append(spf)
		beam_scorch_puffs = alive_scorch

		# Authentic FTL 1.6 ExplosionAnimation (0x493f70): 1.5s chain explosions -> 3x giant 2.0x blasts + spinning hull gibs!
		var alive_dest: Array = []
		for df in destruction_fx:
			df.timer = float(df.timer) + delta
			var bnd: Rect2 = df.bounds
			var orig: Vector2 = df.origin
			var sc: float = float(df.scale)
			if float(df.timer) < float(df.split_time):
				df.next_blast_t = float(df.next_blast_t) - delta
				if float(df.next_blast_t) <= 0.0:
					df.next_blast_t = float(randi() % 9 + 1) * 0.05
					var rp_loc := Vector2(randf_range(bnd.position.x, bnd.end.x), randf_range(bnd.position.y, bnd.end.y))
					explosions.append({
						"pos": orig + rp_loc * sc,
						"life": 0.38,
						"max_life": 0.38,
						"radius": 28.0,
						"scale_mult": 0.95,
						"explosion_id": "",
					})
					screen_shake = minf(12.0, screen_shake + 2.8)
			else:
				if not bool(df.exploded_split):
					df.exploded_split = true
					screen_shake = 14.0
					var center_w := orig + bnd.get_center() * sc
					for gi in range(3):
						var ang_b := float(gi) * (TAU / 3.0) + randf_range(-0.4, 0.4)
						var off_b := Vector2(cos(ang_b), sin(ang_b)) * randf_range(42.0, 74.0)
						explosions.append({
							"pos": center_w + off_b,
							"life": 0.62,
							"max_life": 0.62,
							"radius": 52.0,
							"scale_mult": 2.0,
							"explosion_id": "",
						})
					# Slice hull texture into 6 spinning, drifting gib fragments (3x2 grid)
					var gibs: Array = []
					var ir: Rect2 = df.img_rect
					var cols := 3
					var rows := 2
					for gy in range(rows):
						for gx in range(cols):
							var u0 := float(gx) / float(cols)
							var v0 := float(gy) / float(rows)
							var uw := 1.0 / float(cols)
							var vh := 1.0 / float(rows)
							var cell_center_loc := ir.position + Vector2((u0 + uw * 0.5) * ir.size.x, (v0 + vh * 0.5) * ir.size.y)
							var out_dir := (cell_center_loc - ir.get_center()).normalized()
							if out_dir.length_squared() < 0.01:
								out_dir = Vector2(1.0, 0.0).rotated(randf() * TAU)
							gibs.append({
								"uv_rect": Rect2(u0, v0, uw, vh),
								"size_loc": Vector2(uw * ir.size.x, vh * ir.size.y),
								"pos": orig + cell_center_loc * sc,
								"vel": out_dir * randf_range(28.0, 76.0) + Vector2(randf_range(-16.0, 16.0), randf_range(-16.0, 16.0)),
								"rot": 0.0,
								"ang_vel": randf_range(-1.9, 1.9),
							})
					df.gibs = gibs
				for g in df.gibs:
					g.pos = (g.pos as Vector2) + (g.vel as Vector2) * delta
					g.rot = float(g.rot) + float(g.ang_vel) * delta
			if float(df.timer) < float(df.max_time):
				alive_dest.append(df)
		destruction_fx = alive_dest

		var alive_ex: Array = []
		for ex in explosions:
			ex.life = float(ex.life) - delta
			if float(ex.life) > 0.0:
				alive_ex.append(ex)
		explosions = alive_ex

		var alive_sh: Array = []
		for sh in shield_hits:
			sh.life = float(sh.life) - delta
			if float(sh.life) > 0.0:
				alive_sh.append(sh)
		shield_hits = alive_sh

		var alive_tp: Array = []
		for tp in teleport_fx:
			tp.life = float(tp.life) - delta
			if float(tp.life) > 0.0:
				alive_tp.append(tp)
		teleport_fx = alive_tp

		var alive_pop: Array = []
		for pop in popups:
			pop.life = float(pop.life) - delta
			pop.pos = (pop.pos as Vector2) + Vector2(0, -24.0 * delta)
			if float(pop.life) > 0.0:
				alive_pop.append(pop)
		popups = alive_pop

	_sync_gpu_shader_nodes()
	queue_redraw()


func _get_ship_shield_oval_local(ship: FTLShip) -> Rect2:
	var bounds := ship.get_ship_bounds_local()
	var ell: Dictionary = ship.layout.get("ellipse", {"rx": 320, "ry": 210, "ox": 0, "oy": 0})
	var ec := bounds.get_center() + Vector2(float(ell.ox) * 0.25, float(ell.oy) * 0.25)
	var rx := maxf(bounds.size.x * 0.64, float(ell.rx) * 0.85)
	var ry := maxf(bounds.size.y * 0.74, float(ell.ry) * 0.85)
	return Rect2(ec - Vector2(rx, ry), Vector2(rx * 2.0, ry * 2.0))


func _local_to_shield_uv(ship: FTLShip, local_pt: Vector2) -> Vector2:
	var oval := _get_ship_shield_oval_local(ship)
	return Vector2(
		clampf((local_pt.x - oval.position.x) / maxf(1.0, oval.size.x), 0.02, 0.98),
		clampf((local_pt.y - oval.position.y) / maxf(1.0, oval.size.y), 0.02, 0.98)
	)


func _load_shield_tex(ship: FTLShip) -> Texture2D:
	if pkg == null or not pkg.is_loaded or ship == null:
		return null
	var sh_tex := pkg.load_texture("ship/%s_shields1.png" % ship.img_name)
	if sh_tex == null:
		sh_tex = pkg.load_texture("ship/enemy_shields.png")
	return sh_tex


func _sync_gpu_shader_nodes() -> void:
	var shake_off := Vector2(sin(anim_clock * 57.0), cos(anim_clock * 63.0)) * screen_shake if screen_shake > 0.1 else Vector2.ZERO
	_sync_single_shield_node(_player_shield_node, player_ship, _player_offset + shake_off * 0.65, _player_scale, true, _player_shield_fx_state)
	_sync_single_shield_node(_enemy_shield_node, enemy_ship, _enemy_offset + shake_off * 0.45, _enemy_scale, false, _enemy_shield_fx_state)
	_sync_single_cloak_node(_player_cloak_node, player_ship, _player_offset + shake_off * 0.65, _player_scale, player_hit_flash, true)
	_sync_single_cloak_node(_enemy_cloak_node, enemy_ship, _enemy_offset + shake_off * 0.45, _enemy_scale, enemy_hit_flash, false)

	# Sync GPU beam energy shader quads (0x5b93c0 linear spine-to-edge falloff!)
	var used_beams := 0
	for b in beams:
		if used_beams >= _beam_fx_pool.size():
			break
		var br: ColorRect = _beam_fx_pool[used_beams]
		var max_l := maxf(0.01, float(b.max_life))
		var u := clampf(1.0 - float(b.life) / max_l, 0.0, 1.0)
		var a := clampf(float(b.life) / max_l * 1.4, 0.0, 1.0)
		var contact: Vector2 = (b.sweep_start_world as Vector2).lerp(b.sweep_end_world as Vector2, u)
		var orig_w: Vector2 = b.origin_world
		var seg := contact - orig_w
		var seg_len := seg.length()
		if seg_len < 4.0:
			continue
		var b_bp: Dictionary = b.get("bp", {})
		var raw_dmg := maxi(1, int(b_bp.get("damage", 1)))
		# Exact FTL 1.6 BeamWeapon::OnRender (0x437b50): outer width = max(1, dmg) * 6 px (scaled slightly for visual presence)
		var beam_w := float(raw_dmg) * 6.0 * 1.45
		br.visible = true
		br.position = orig_w - Vector2(0.0, beam_w * 0.5)
		br.size = Vector2(seg_len, beam_w)
		br.pivot_offset = Vector2(0.0, beam_w * 0.5)
		br.rotation = seg.angle()
		var bmat := br.material as ShaderMaterial
		if bmat != null:
			bmat.set_shader_parameter("beam_color", b.color)
			bmat.set_shader_parameter("intensity", a)
			bmat.set_shader_parameter("time_sec", anim_clock)
		used_beams += 1
	for ui in range(used_beams, _beam_fx_pool.size()):
		_beam_fx_pool[ui].visible = false

	# Sync full-screen Space VFX shader (Pulsar EMP wave, Solar Flare heatwave, Ion Storm flash, FTL Jump warp!)
	if _space_vfx_rect != null:
		var any_space := pulsar_wave_active or solar_flare_val > 0.005 or storm_lightning_val > 0.005 or jump_warp_active
		_space_vfx_rect.visible = any_space
		if any_space:
			var vp := get_viewport_rect().size
			if vp.x > 10.0 and vp.y > 10.0:
				_space_vfx_rect.size = vp
			var smat := _space_vfx_rect.material as ShaderMaterial
			if smat != null:
				smat.set_shader_parameter("time_sec", anim_clock)
				smat.set_shader_parameter("pulsar_wave", pulsar_wave_prog if pulsar_wave_active else 0.0)
				smat.set_shader_parameter("solar_flare", solar_flare_val)
				smat.set_shader_parameter("storm_lightning", storm_lightning_val)
				smat.set_shader_parameter("jump_warp", jump_warp_prog if jump_warp_active else 0.0)


func _sync_single_shield_node(node: Sprite2D, ship: FTLShip, origin: Vector2, sc: float, is_player_side: bool, st: Dictionary) -> void:
	if node == null:
		return
	var wiping := float(st.wipe_mode) > 0.5
	var has_active := ship != null and ship.hull > 0 and (ship.shield_layers > 0 or ship.zoltan_shield > 0 or wiping)
	if not has_active:
		node.visible = false
		return
	var sh_tex := _load_shield_tex(ship)
	if sh_tex == null:
		node.visible = false
		return
	var oval := _get_ship_shield_oval_local(ship)
	node.texture = sh_tex
	node.position = origin + oval.position * sc
	var tw := maxf(1.0, float(sh_tex.get_width()))
	var th := maxf(1.0, float(sh_tex.get_height()))
	node.scale = Vector2((oval.size.x * sc) / tw, (oval.size.y * sc) / th)
	node.visible = true
	var mat := node.material as ShaderMaterial
	if mat != null:
		var is_z := (ship.zoltan_shield > 0) or (wiping and bool(st.was_zoltan))
		# Exact FTL 1.6 Shields::RenderShieldCore (0x631cb0): alpha = 0.4 + 0.6 * (layers / denom), denom = 3.5 player / 4.0 enemy
		var denom := 3.5 if is_player_side else 4.0
		var l_alpha := 0.55 + 0.35 * clampf(float(ship.zoltan_shield) / maxf(1.0, float(ship.zoltan_shield_max)), 0.0, 1.0) if is_z else (0.4 + 0.6 * clampf(float(maxi(1, ship.shield_layers)) / denom, 0.0, 1.0))
		var base_col := Color(0.36, 0.98, 0.52, 1.0) if is_z else Color(0.38, 0.84, 1.0, 1.0)
		var ion_m := clampf(ship.shield_ion_tint_timer / 1.2, 0.0, 1.0)
		mat.set_shader_parameter("shield_color", base_col)
		mat.set_shader_parameter("ion_mix", ion_m)
		mat.set_shader_parameter("layer_alpha", l_alpha)
		mat.set_shader_parameter("is_zoltan", 1.0 if is_z else 0.0)
		mat.set_shader_parameter("time_sec", anim_clock)
		mat.set_shader_parameter("wipe_mode", float(st.wipe_mode))
		mat.set_shader_parameter("wipe_progress", float(st.wipe_prog))
		mat.set_shader_parameter("wipe_origin_uv", st.wipe_uv)
		mat.set_shader_parameter("impact_uv", st.impact_uv)
		mat.set_shader_parameter("impact_life", float(st.impact_life))


func _sync_single_cloak_node(node: Sprite2D, ship: FTLShip, origin: Vector2, sc: float, hit_fl: float, is_player_side: bool) -> void:
	if node == null:
		return
	var dest_charge := 0.0
	var dest_img := ""
	var dest_rect := Rect2()
	var dest_orig := origin
	var dest_sc := sc
	for df in destruction_fx:
		if bool(df.is_player_side) == is_player_side and not bool(df.exploded_split):
			dest_charge = clampf(float(df.timer) / maxf(0.1, float(df.split_time)), 0.0, 1.0)
			dest_img = str(df.img_name)
			dest_rect = df.img_rect
			dest_orig = df.origin
			dest_sc = float(df.scale)
			break
	var cloak_amt := 0.0 if (ship == null or ship.hull <= 0) else ship.cloak_visual_alpha
	if cloak_amt <= 0.01 and dest_charge <= 0.01 and hit_fl <= 0.08:
		node.visible = false
		return
	var tex: Texture2D = null
	var rect := Rect2()
	var use_orig := origin
	var use_sc := sc
	if dest_charge > 0.01:
		tex = _load_ship_tex(dest_img, "base")
		rect = dest_rect
		use_orig = dest_orig
		use_sc = dest_sc
	elif ship != null:
		tex = _load_ship_tex(ship.img_name, "cloak") if cloak_amt > 0.05 else _load_ship_tex(ship.img_name, "base")
		if tex == null:
			tex = _load_ship_tex(ship.img_name, "base")
		rect = ship.layout.get("img_rect", Rect2(-59, -103, 652, 418))
	if tex == null:
		node.visible = false
		return
	node.texture = tex
	node.position = use_orig + rect.position * use_sc
	node.scale = Vector2((rect.size.x * use_sc) / maxf(1.0, float(tex.get_width())), (rect.size.y * use_sc) / maxf(1.0, float(tex.get_height())))
	node.visible = true
	var mat := node.material as ShaderMaterial
	if mat != null:
		mat.set_shader_parameter("cloak_amount", cloak_amt)
		mat.set_shader_parameter("hit_flash", hit_fl)
		mat.set_shader_parameter("shatter_charge", dest_charge)
		mat.set_shader_parameter("time_sec", anim_clock)


func _try_defense_drone_intercept(target_ship: FTLShip, world_pos: Vector2, proj_type: String = "MISSILES", attacker_ship: FTLShip = null) -> bool:
	if target_ship == null:
		return false
	if attacker_ship != null and attacker_ship.has_augment("DEFENSE_SCRAMBLER"):
		return false
	for d in target_ship.drones:
		if not bool(d.powered) or str(d.bp.get("type", "")) != "DEFENSE" or float(d.cooldown) > 0.0:
			continue
		var is_mk2 := str(d.id).to_upper().contains("2") or int(d.bp.get("power", 2)) >= 3
		var can_hit := (proj_type == "MISSILES") or (is_mk2 and proj_type in ["LASER", "BURST", "ION"])
		if not can_hit:
			continue
		d.cooldown = 1.6 if is_mk2 else 3.2
		var b := target_ship.get_ship_bounds_local()
		var ang := float(d.angle)
		var orbit_r := maxf(b.size.x, b.size.y) * 0.62
		var drone_w := ship_local_to_world(target_ship, b.get_center() + Vector2(cos(ang) * orbit_r, sin(ang) * orbit_r * 0.72))
		beams.append({
			"origin_world": drone_w,
			"sweep_start_world": world_pos,
			"sweep_end_world": world_pos,
			"color": Color("65e8ff"),
			"life": 0.18,
			"max_life": 0.18,
		})
		return true
	return false


func _recompute_transforms() -> void:
	if player_ship != null:
		var pb := player_ship.get_ship_bounds_local()
		var target_center := Vector2(440.0, 340.0)
		var fit := minf(1.0, minf(560.0 / maxf(240.0, pb.size.x + 80.0), 340.0 / maxf(180.0, pb.size.y + 80.0)))
		_player_scale = clampf(fit, 0.72, 1.0)
		_player_offset = target_center - pb.get_center() * _player_scale

	if enemy_ship != null:
		var eb := enemy_ship.get_ship_bounds_local()
		var e_center := ENEMY_BOX.get_center() + Vector2(0.0, 12.0)
		var efit := minf(0.95, minf((ENEMY_BOX.size.x - 95.0) / maxf(180.0, eb.size.x + 70.0), (ENEMY_BOX.size.y - 125.0) / maxf(160.0, eb.size.y + 70.0)))
		_enemy_scale = clampf(efit, 0.56, 0.95)
		_enemy_offset = e_center - eb.get_center() * _enemy_scale


func ship_local_to_world(ship: FTLShip, local_pt: Vector2) -> Vector2:
	if ship == player_ship:
		return _player_offset + local_pt * _player_scale
	return _enemy_offset + local_pt * _enemy_scale


func world_to_ship_local(ship: FTLShip, world_pt: Vector2) -> Vector2:
	if ship == player_ship:
		return (world_pt - _player_offset) / maxf(0.01, _player_scale)
	return (world_pt - _enemy_offset) / maxf(0.01, _enemy_scale)


func _weapon_mount_world(ship: FTLShip, mount_idx: int, shot_idx: int = 0, weapon_override: Dictionary = {}) -> Vector2:
	if ship == null:
		return Vector2.ZERO
	var mounts: Array = ship.layout.get("weapon_mounts", [])
	var img_rect: Rect2 = ship.layout.get("img_rect", Rect2(-50, -90, 500, 340))
	if mount_idx >= 0 and mount_idx < mounts.size():
		var m: Dictionary = mounts[mount_idx]
		var wdict: Dictionary = weapon_override
		if wdict.is_empty() and mount_idx < ship.weapons.size():
			wdict = ship.weapons[mount_idx]
		if db != null and not wdict.is_empty():
			var geom := db.compute_weapon_mount_geometry(wdict, m, img_rect, shot_idx)
			return ship_local_to_world(ship, geom.muzzle_local)
		var local_pt := img_rect.position + Vector2(float(m.x), float(m.y))
		return ship_local_to_world(ship, local_pt)
	return ship_local_to_world(ship, ship.get_ship_bounds_local().get_center())


func _is_targeting_beam() -> bool:
	if player_ship == null or targeting_weapon_idx < 0 or targeting_weapon_idx >= player_ship.weapons.size():
		return false
	return str(player_ship.weapons[targeting_weapon_idx].bp.get("type", "")) == "BEAM"


func _get_targeting_beam_length() -> float:
	if not _is_targeting_beam():
		return 80.0
	return clampf(float(player_ship.weapons[targeting_weapon_idx].bp.get("length", 80.0)), 40.0, 180.0)


func handle_mouse_motion(screen_pos: Vector2) -> void:
	hover_pos = screen_pos
	if beam_drag_active and enemy_ship != null:
		var elocal := world_to_ship_local(enemy_ship, screen_pos)
		var dv := elocal - beam_drag_start
		var max_len := _get_targeting_beam_length()
		if dv.length() > max_len:
			dv = dv.normalized() * max_len
		elif dv.length() < 6.0:
			dv = Vector2(minf(45.0, max_len), 0.0)
		beam_drag_end = beam_drag_start + dv
		beam_drag_rooms = enemy_ship.compute_beam_rooms(beam_drag_start, beam_drag_end)
		queue_redraw()


func handle_mouse_release(screen_pos: Vector2, button_index: int) -> bool:
	if beam_drag_active and button_index == MOUSE_BUTTON_LEFT:
		handle_mouse_motion(screen_pos)
		beam_drag_active = false
		if not beam_drag_rooms.is_empty():
			enemy_beam_aimed.emit(beam_drag_start, beam_drag_end, beam_drag_rooms.duplicate())
		beam_drag_rooms.clear()
		queue_redraw()
		return true
	return false


func handle_mouse_click(screen_pos: Vector2, button_index: int) -> bool:
	# 1. Beam drag-line aiming start on enemy ship
	if enemy_ship != null and enemy_ship.hull > 0 and button_index == MOUSE_BUTTON_LEFT and _is_targeting_beam() and special_target_mode.is_empty():
		if ENEMY_BOX.has_point(screen_pos):
			var elocal := world_to_ship_local(enemy_ship, screen_pos)
			beam_drag_active = true
			beam_drag_start = elocal
			beam_drag_end = elocal + Vector2(minf(45.0, _get_targeting_beam_length()), 0.0)
			beam_drag_rooms = enemy_ship.compute_beam_rooms(beam_drag_start, beam_drag_end)
			queue_redraw()
			return true

	# 2. Enemy ship interactions (boarder selection, right-click boarder move, room targeting / TP / Hack / Mind)
	if enemy_ship != null and enemy_ship.hull > 0:
		var elocal := world_to_ship_local(enemy_ship, screen_pos)
		if button_index == MOUSE_BUTTON_LEFT and targeting_weapon_idx < 0 and special_target_mode.is_empty():
			for c in enemy_ship.crew:
				if bool(c.is_player) and c.hp > 0.0 and (c.pos as Vector2).distance_to(elocal) <= 18.0:
					boarder_clicked.emit(int(c.id))
					return true
		var eroom := enemy_ship.find_room_at_local(elocal)
		if eroom >= 0:
			if button_index == MOUSE_BUTTON_RIGHT:
				enemy_room_right_clicked.emit(eroom)
				return true
			if button_index == MOUSE_BUTTON_LEFT:
				enemy_room_clicked.emit(eroom)
				return true

	# 3. Player ship interactions (doors, crew, rooms)
	if player_ship != null:
		var plocal := world_to_ship_local(player_ship, screen_pos)
		if button_index == MOUSE_BUTTON_LEFT and special_target_mode.is_empty():
			var didx := player_ship.find_door_at_local(plocal, 11.5)
			if didx >= 0:
				player_door_clicked.emit(didx)
				return true
			for c in player_ship.crew:
				if c.is_player and c.hp > 0.0 and (c.pos as Vector2).distance_to(plocal) <= 17.0:
					crew_clicked.emit(int(c.id))
					return true
		var proom := player_ship.find_room_at_local(plocal)
		if proom >= 0:
			player_room_clicked.emit(proom, button_index)
			return true
	return false


# ==================== RENDERING ====================
func _draw() -> void:
	var vp := get_viewport_rect().size
	var shake_off := Vector2(sin(anim_clock * 57.0), cos(anim_clock * 63.0)) * screen_shake if screen_shake > 0.1 else Vector2.ZERO
	# 1. Deep space backdrop
	_draw_backdrop(vp)

	# 2. Player ship
	if player_ship != null:
		_draw_ship(player_ship, _player_offset + shake_off * 0.65, _player_scale, true)

	# 3. Enemy target box & enemy ship (or active ship destruction shatter/gibs 0x493f70!)
	if enemy_ship != null and enemy_ship.hull > 0:
		_draw_enemy_panel()
		_draw_ship(enemy_ship, _enemy_offset + shake_off * 0.45, _enemy_scale, false)
	elif not destruction_fx.is_empty():
		draw_rect(ENEMY_BOX, Color(0.06, 0.08, 0.11, 0.72), true)
		draw_rect(ENEMY_BOX, Color(0.78, 0.36, 0.24, 0.85), false, 2.0)

	# 3b. Active ship destruction pre-shatter & spinning hull gibs (0x493f70)
	_draw_destruction_fx()

	# 4. Weapon targeting lines & reticles
	_draw_targeting_overlays()

	# 5. Beams, projectiles, explosions, shield impacts, popups
	_draw_combat_fx()

	# 6. Authentic FTL Tactical Pause border frame
	if paused:
		draw_rect(Rect2(Vector2(3, 3), vp - Vector2(6, 6)), Color(0.45, 0.85, 1.0, 0.48), false, 4.0)


func _draw_backdrop(vp: Vector2) -> void:
	draw_rect(Rect2(Vector2.ZERO, vp), Color(0.03, 0.04, 0.07, 1.0))
	var bg_tex: Texture2D = null
	if pkg != null and pkg.is_loaded:
		var bg_name: String = "stars/bg_darknebula.png" if is_nebula else str(BG_LIST[bg_index])
		bg_tex = pkg.load_texture(bg_name)
	if bg_tex != null:
		draw_texture_rect(bg_tex, Rect2(Vector2.ZERO, vp), false, Color(0.95, 0.96, 1.0, 1.0))
	# Authentic FTL space planet backdrop in normal/non-nebula sectors
	if pkg != null and pkg.is_loaded and not is_nebula and hazard_kind != "sun":
		const PLANETS := [
			"stars/planet_bigblue.png", "stars/planet_gas_yellow.png", "stars/planet_gas_blue.png",
			"stars/planet_peach.png", "stars/planet_red.png", "stars/planet_brown.png",
		]
		var ptex := pkg.load_texture(str(PLANETS[bg_index % PLANETS.size()]))
		if ptex != null:
			var pw := minf(260.0, float(ptex.get_width()) * 0.65)
			var ph := minf(260.0, float(ptex.get_height()) * 0.65)
			draw_texture_rect(ptex, Rect2(Vector2(vp.x * 0.56 - pw * 0.5, 68.0), Vector2(pw, ph)), false, Color(1, 1, 1, 0.85))
	# Subtle drifting space dust parallax (authentic FTL motion feel)
	for i in range(42):
		var spd := 4.5 + float(i % 4) * 3.2
		var sx := fmod(float(i * 197 + 41) - anim_clock * spd + vp.x * 10.0, vp.x)
		var sy := fmod(float(i * 313 + 79), vp.y)
		var b: float = 0.22 + 0.38 * absf(sin(anim_clock * 1.4 + float(i)))
		draw_circle(Vector2(sx, sy), 0.9 + float(i % 2) * 0.5, Color(0.85, 0.92, 1.0, b))

	if is_nebula:
		draw_rect(Rect2(Vector2.ZERO, vp), Color(0.32, 0.14, 0.42, 0.22))
	if hazard_kind == "sun":
		var sun_tex := pkg.load_texture("effects/glowing_star.png") if (pkg != null and pkg.is_loaded) else null
		var pulse := 1.0 + 0.08 * sin(anim_clock * 2.8) + solar_flare_val * 0.35
		if sun_tex != null:
			var ssz := Vector2(180.0, 180.0) * pulse
			draw_texture_rect(sun_tex, Rect2(Vector2(180.0, 125.0) - ssz * 0.5, ssz), false, Color(1.0, 0.92, 0.78, 0.95))
		else:
			draw_circle(Vector2(180.0, 110.0), 95.0 * pulse, Color(1.0, 0.48, 0.12, 0.25))
			draw_circle(Vector2(180.0, 110.0), 46.0, Color(1.0, 0.85, 0.42, 0.82))
		if solar_flare_val > 0.02 and pkg != null and pkg.is_loaded:
			var flare_tex := pkg.load_texture("stars/planet_sun_flare.png")
			if flare_tex != null:
				var fsz := Vector2(260.0, 260.0) * (1.0 + (1.0 - solar_flare_val) * 0.65)
				draw_texture_rect(flare_tex, Rect2(Vector2(180.0, 125.0) - fsz * 0.5, fsz), false, Color(1.0, 0.78, 0.38, solar_flare_val * 0.88))
	elif hazard_kind == "asteroid":
		for i in range(9):
			var ax := fmod(anim_clock * (22.0 + float(i) * 4.0) + float(i * 173), vp.x + 80.0) - 40.0
			var ay := fmod(float(i * 97 + 60), vp.y - 120.0) + 60.0
			var atex := pkg.load_texture("asteroids/asteroid%d.png" % (i % 10)) if (pkg != null and pkg.is_loaded) else null
			if atex != null:
				var asz := 24.0 + float(i % 3) * 10.0
				draw_texture_rect(atex, Rect2(Vector2(ax - asz * 0.5, ay - asz * 0.5), Vector2(asz, asz)), false, Color(1, 1, 1, 0.88))
			else:
				draw_circle(Vector2(ax, ay), 7.0 + float(i % 3) * 4.0, Color(0.46, 0.42, 0.38, 0.72))
	elif hazard_kind == "pulsar":
		var pulse := 0.4 + 0.4 * sin(anim_clock * 3.5)
		var pb_tex := pkg.load_texture("effects/pulsar_backL.png") if (pkg != null and pkg.is_loaded) else null
		var pf_tex := pkg.load_texture("effects/pulsar_frontL.png") if (pkg != null and pkg.is_loaded) else null
		var pw_tex := pkg.load_texture("effects/pulsar_white.png") if (pkg != null and pkg.is_loaded) else null
		if pb_tex != null and pf_tex != null:
			var psz := Vector2(130.0, 130.0) * (0.95 + pulse * 0.25)
			draw_texture_rect(pb_tex, Rect2(Vector2(690.0, 145.0) - psz * 0.5, psz), false, Color(0.55, 0.92, 1.0, 0.65))
			draw_texture_rect(pf_tex, Rect2(Vector2(690.0, 145.0) - psz * 0.42, psz * 0.84), false, Color(0.9, 0.98, 1.0, 0.92))
			if pw_tex != null and (pulsar_wave_active or pulse > 0.65):
				var wa := (1.0 - pulsar_wave_prog) if pulsar_wave_active else (pulse - 0.65) * 2.2
				draw_texture_rect(pw_tex, Rect2(Vector2(690.0, 145.0) - psz * 0.55, psz * 1.1), false, Color(1.0, 1.0, 1.0, clampf(wa, 0.0, 0.95)))
		else:
			draw_circle(Vector2(690.0, 140.0), 34.0 + pulse * 18.0, Color(0.35, 0.85, 1.0, 0.22))
			draw_circle(Vector2(690.0, 140.0), 14.0, Color(0.75, 0.96, 1.0, 0.9))
	elif hazard_kind == "ion_storm":
		var flash := 0.08 + 0.10 * absf(sin(anim_clock * 5.2)) + storm_lightning_val * 0.25
		draw_rect(Rect2(Vector2.ZERO, vp), Color(0.22, 0.55, 1.0, flash))
		if storm_lightning_val > 0.04 and pkg != null and pkg.is_loaded:
			var ltex := pkg.load_texture("stars/lightning.png")
			if ltex != null:
				draw_set_transform(storm_lightning_pos, storm_lightning_angle, Vector2.ONE)
				var lsz := Vector2(float(ltex.get_width()), float(ltex.get_height())) * 0.85
				draw_texture_rect(ltex, Rect2(-lsz * 0.5, lsz), false, Color(0.85, 0.96, 1.0, clampf(storm_lightning_val, 0.0, 1.0)))
				draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		for i in range(4):
			var lx := fmod(float(i * 317 + 120) + anim_clock * 24.0, vp.x)
			draw_line(Vector2(lx, 70.0), Vector2(lx + sin(anim_clock * 9.0 + i) * 35.0, 220.0), Color(0.55, 0.88, 1.0, 0.35), 2.0)

	# Authentic FTL hazard warning badge (warnings/danger_*.png)
	if not hazard_kind.is_empty() and pkg != null and pkg.is_loaded:
		var badge_map := {
			"pulsar": "warnings/danger_pulsar.png",
			"sun": "warnings/danger_star.png",
			"ion_storm": "warnings/danger_storm.png",
			"pds": "warnings/danger_pds.png",
		}
		var bpath := str(badge_map.get(hazard_kind, ""))
		if not bpath.is_empty():
			var btex := pkg.load_texture(bpath)
			if btex != null:
				var bp_a := 0.72 + 0.28 * absf(sin(anim_clock * 4.0))
				draw_texture_rect(btex, Rect2(Vector2(742.0, 74.0), Vector2(46.0, 46.0)), false, Color(1, 1, 1, bp_a))


func _draw_enemy_panel() -> void:
	draw_rect(ENEMY_BOX, Color(0.06, 0.08, 0.11, 0.78), true)
	draw_rect(ENEMY_BOX, Color(0.72, 0.32, 0.28, 0.85), false, 2.0)
	var font := ThemeDB.fallback_font
	if font != null:
		var title := "%s  [HULL %d/%d]" % [enemy_ship.ship_name, enemy_ship.hull, enemy_ship.max_hull]
		if enemy_ship.is_boss:
			title = "REBEL FLAGSHIP · PHASE %d  [HULL %d/%d]" % [enemy_ship.boss_phase, enemy_ship.hull, enemy_ship.max_hull]
		draw_string(font, ENEMY_BOX.position + Vector2(12, 22), title, HORIZONTAL_ALIGNMENT_LEFT, ENEMY_BOX.size.x - 24, 15, Color("ffd4c8"))
		# Enemy hull bar
		var bar_r := Rect2(ENEMY_BOX.position + Vector2(12, 30), Vector2(ENEMY_BOX.size.x - 24, 10))
		draw_rect(bar_r, Color(0.18, 0.08, 0.08, 0.95), true)
		var fill_w := bar_r.size.x * clampf(float(enemy_ship.hull) / maxf(1.0, float(enemy_ship.max_hull)), 0.0, 1.0)
		draw_rect(Rect2(bar_r.position, Vector2(fill_w, bar_r.size.y)), Color("e85046"), true)
		# Enemy shield bubbles
		for s in range(enemy_ship.shield_max_layers):
			var c := Color("5cd6ff") if s < enemy_ship.shield_layers else Color(0.25, 0.32, 0.38, 0.65)
			draw_circle(ENEMY_BOX.position + Vector2(22 + s * 22, 54), 7.5, c)
		if enemy_ship.zoltan_shield > 0:
			draw_string(font, ENEMY_BOX.position + Vector2(130, 59), "ZOLTAN %d" % enemy_ship.zoltan_shield, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color("7eff8b"))
		# Sensor Lv3 (outside Nebula; includes +1 manned bonus!): display enemy weapon charge bars; Lv4 displays enemy system power bars!
		var sens_lvl := 0 if player_ship == null else player_ship.get_effective_sensor_level(is_nebula)
		if sens_lvl >= 3:
			var wx := ENEMY_BOX.position.x + 12.0
			var wy := ENEMY_BOX.position.y + 68.0
			if not enemy_ship.weapons.is_empty():
				for wi in range(mini(4, enemy_ship.weapons.size())):
					var ew: Dictionary = enemy_ship.weapons[wi]
					var wr := Rect2(wx + float(wi) * 98.0, wy, 92.0, 8.0)
					draw_rect(wr, Color(0.15, 0.18, 0.24, 0.9), true)
					if bool(ew.powered):
						var ecd := enemy_ship.get_weapon_effective_cooldown(ew)
						var eratio := clampf(float(ew.charge) / maxf(0.1, ecd), 0.0, 1.0)
						draw_rect(Rect2(wr.position, Vector2(wr.size.x * eratio, wr.size.y)), Color("ff9e42") if eratio < 1.0 else Color("ff4444"), true)
			else:
				var art_keys := enemy_ship.get_artillery_system_keys()
				for ai in range(mini(4, art_keys.size())):
					var asys: Dictionary = enemy_ship.systems[art_keys[ai]]
					var wr := Rect2(wx + float(ai) * 98.0, wy, 92.0, 8.0)
					draw_rect(wr, Color(0.15, 0.18, 0.24, 0.9), true)
					if enemy_ship.get_effective_system_power(art_keys[ai]) > 0:
						var acd := maxf(1.0, float(asys.get("cooldown", 20.0)))
						var aratio := clampf(float(asys.get("charge", 0.0)) / acd, 0.0, 1.0)
						draw_rect(Rect2(wr.position, Vector2(wr.size.x * aratio, wr.size.y)), Color("ff9e42") if aratio < 1.0 else Color("ff4444"), true)
		if sens_lvl >= 4:
			var pwr_parts: Array[String] = []
			for sk in ["shields", "weapons", "engines", "cloaking", "drones"]:
				if enemy_ship.systems.has(sk):
					pwr_parts.append("%s:%d/%d" % [sk.left(3).to_upper(), enemy_ship.get_effective_system_power(sk), int(enemy_ship.systems[sk].level)])
			if not pwr_parts.is_empty():
				draw_string(font, ENEMY_BOX.position + Vector2(12, 92), "PWR " + "  ".join(PackedStringArray(pwr_parts)), HORIZONTAL_ALIGNMENT_LEFT, ENEMY_BOX.size.x - 24, 11, Color("7eff8b"))
		if enemy_ship.fleeing:
			draw_string(font, ENEMY_BOX.position + Vector2(220, 59), "FTL ESCAPE %d%%" % int(enemy_ship.flee_ftl_charge * 100.0), HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color("ffd54f"))


func _draw_ship(ship: FTLShip, origin: Vector2, sc: float, is_player_side: bool) -> void:
	draw_set_transform(origin, 0.0, Vector2(sc, sc))
	var bounds := ship.get_ship_bounds_local()
	var img_rect: Rect2 = ship.layout.get("img_rect", Rect2(-59, -103, 652, 418))
	var floor_off: Vector2 = ship.layout.get("floor_offset", Vector2.ZERO)

	# 1. Shield dome (rendered by GPU shader ftl_shield_bubble.gdshader when active; fallback draw here if shader node hidden!)
	var gpu_sh_node := _player_shield_node if is_player_side else _enemy_shield_node
	var gpu_sh_active := (gpu_sh_node != null and gpu_sh_node.visible)
	if not gpu_sh_active and (ship.shield_layers > 0 or ship.zoltan_shield > 0):
		var breath := 0.88 + 0.12 * sin(anim_clock * 2.8)
		var denom := 3.5 if is_player_side else 4.0
		var l_alpha := 0.4 + 0.6 * clampf(float(ship.shield_layers) / denom, 0.0, 1.0)
		var base_c := Color(0.38, 0.98, 0.52, 0.62 * breath) if ship.zoltan_shield > 0 else Color(0.38, 0.82, 1.0, l_alpha * breath)
		if ship.shield_ion_tint_timer > 0.01:
			base_c = base_c.lerp(Color(0.878, 0.690, 1.0, base_c.a), clampf(ship.shield_ion_tint_timer / 1.2, 0.0, 1.0))
		var oval := _get_ship_shield_oval_local(ship)
		var sh_tex := _load_shield_tex(ship)
		if sh_tex != null:
			draw_texture_rect(sh_tex, oval, false, base_c)
		else:
			_draw_ellipse_glow(oval.get_center(), oval.size.x * 0.5, oval.size.y * 0.5, Color(base_c.r, base_c.g, base_c.b, base_c.a * 0.45))

	# 1b. Engine Thruster Exhaust Glow when engines powered
	if ship.get_effective_system_power("engines") > 0 and ship.cloak_timer <= 0.0:
		var t_pulse := 0.75 + 0.25 * sin(anim_clock * 16.0)
		var eng_y := bounds.get_center().y
		var eng_x := img_rect.position.x + 14.0
		var thr_tex := pkg.load_texture("effects/thrusters_on.png") if (pkg != null and pkg.is_loaded) else null
		if thr_tex != null:
			draw_texture_rect(thr_tex, Rect2(Vector2(eng_x - 36.0, eng_y - 22.0), Vector2(44.0 * t_pulse, 44.0)), false, Color(0.65, 0.88, 1.0, 0.75 * t_pulse))
		else:
			draw_circle(Vector2(eng_x - 8.0, eng_y), 14.0 * t_pulse, Color(0.35, 0.75, 1.0, 0.45))

	# 2. Mounted weapon sprites behind hull edge (exact WeaponAnimation mountPoint/rotate/mirror/slide transform!)
	_draw_ship_weapons(ship, img_rect, origin, sc)

	# 3. Ship hull sprite (from ftl.dat.vanilla, with red impact flash!)
	var hull_tex: Texture2D = _load_ship_tex(ship.img_name, "base")
	var flash := player_hit_flash if is_player_side else enemy_hit_flash
	var hull_tint := Color(0.55, 0.85, 1.0, 0.42) if ship.cloak_timer > 0.0 else Color.WHITE.lerp(Color(1.0, 0.48, 0.42, 1.0), flash * 0.7)
	if hull_tex != null:
		draw_texture_rect(hull_tex, img_rect, false, hull_tint)
	else:
		# Sleek procedural multi-layered sci-fi hull silhouette (zero external asset dependency!)
		_draw_procedural_hull(ship, bounds, hull_tint)

	# 4. Floor graphic overlay
	var floor_tex: Texture2D = _load_ship_tex(ship.img_name, "floor")
	if floor_tex != null:
		var fl_pos := img_rect.position + floor_off
		draw_texture(floor_tex, fl_pos, Color(1, 1, 1, 0.92))

	# 5. Rooms (deck grid, oxygen tint, room interior PNG, system icons, fire & breach, Sensor Fog-of-War + Manned +1 + LIFE_SCANNER @ 0x4a416c)
	var sens_lvl := 0 if player_ship == null else player_ship.get_effective_sensor_level(is_nebula)
	var has_slug := (player_ship != null and (player_ship.has_slug_crew() or player_ship.has_augment("LIFE_SCANNER")))
	var show_interior := is_player_side or (sens_lvl >= 2)
	for r in ship.rooms:
		var rr := ship.get_room_rect_local(r)
		var room_has_friendly := false
		if not is_player_side:
			for bc in ship.crew:
				if bool(bc.is_player) and float(bc.hp) > 0.0 and int(bc.room_id) == int(r.id):
					room_has_friendly = true
					break
		var room_visible := show_interior or room_has_friendly
		var o2 := float(r.oxygen)
		var bg := Color(0.84, 0.82, 0.76, 0.94) if room_visible else Color(0.28, 0.30, 0.34, 0.92)
		if room_visible and o2 < 50.0:
			var t := clampf((50.0 - o2) / 50.0, 0.0, 1.0)
			bg = bg.lerp(Color(0.92, 0.42, 0.48, 0.94), t)
		draw_rect(rr, bg, true)

		# Tile grid lines inside room
		for gx in range(1, int(r.w)):
			var lx := rr.position.x + float(gx) * CELL
			draw_line(Vector2(lx, rr.position.y), Vector2(lx, rr.end.y), Color(0.58, 0.56, 0.52, 0.45), 1.0)
		for gy in range(1, int(r.h)):
			var ly := rr.position.y + float(gy) * CELL
			draw_line(Vector2(rr.position.x, ly), Vector2(rr.end.x, ly), Color(0.58, 0.56, 0.52, 0.45), 1.0)

		# Low-O2 diagonal hazard stripes (authentic effects/low_o2_stripes_*.png from ftl.dat!)
		if room_visible and o2 < 25.0:
			var o2_tex: Texture2D = null
			if pkg != null and pkg.is_loaded:
				var o2_key := "effects/low_o2_stripes_%dx%d.png" % [clampi(int(r.w), 1, 2), clampi(int(r.h), 1, 2)]
				o2_tex = pkg.load_texture(o2_key)
				if o2_tex == null:
					o2_tex = pkg.load_texture("effects/low_o2_stripes_2x2.png")
			if o2_tex != null:
				var o2_a := clampf((25.0 - o2) / 25.0, 0.25, 0.85) * (0.72 + 0.28 * sin(anim_clock * 5.0))
				draw_texture_rect(o2_tex, rr, false, Color(1.0, 0.85, 0.85, o2_a))
			else:
				for s_i in range(0, int(rr.size.x + rr.size.y), 14):
					var p1 := Vector2(rr.position.x + float(s_i), rr.position.y)
					var p2 := Vector2(rr.position.x, rr.position.y + float(s_i))
					draw_line(p1.clamp(rr.position, rr.end), p2.clamp(rr.position, rr.end), Color(0.85, 0.15, 0.25, 0.35), 2.0)

		# Real room interior PNG overlay from ftl.dat.vanilla!
		var sname := str(r.system)
		if room_visible and not sname.is_empty() and ship.systems.has(sname) and pkg != null and pkg.is_loaded:
			var simg := str(ship.systems[sname].get("img", ""))
			if not simg.is_empty():
				var itex := pkg.load_texture("ship/interior/%s.png" % simg)
				if itex != null:
					draw_texture_rect(itex, rr, false, Color(1, 1, 1, 0.88))

		# Room outer walls
		draw_rect(rr, Color(0.14, 0.15, 0.18, 1.0), false, 2.5)

		# System icon & damage/ion status
		if not sname.is_empty() and ship.systems.has(sname):
			_draw_room_system_icon(ship, ship.systems[sname], rr)

		# Fires & breaches & Repair/Sabotage progress bar
		if room_visible and int(r.fires) > 0:
			_draw_fire_in_room(rr, int(r.fires))
		if room_visible and int(r.breach) > 0:
			_draw_breach_in_room(rr)
		if room_visible:
			var rp := float(r.get("repair_progress", 0.0))
			var sp := float(r.get("sabotage_progress", 0.0))
			if rp > 0.02:
				var br := Rect2(rr.position + Vector2(4, rr.size.y - 8), Vector2(rr.size.x - 8, 4))
				draw_rect(br, Color(0.1, 0.12, 0.15, 0.85), true)
				draw_rect(Rect2(br.position, Vector2(br.size.x * clampf(rp, 0.0, 1.0), br.size.y)), Color("7eff8b"), true)
			elif sp > 0.02:
				var br := Rect2(rr.position + Vector2(4, rr.size.y - 8), Vector2(rr.size.x - 8, 4))
				draw_rect(br, Color(0.1, 0.12, 0.15, 0.85), true)
				draw_rect(Rect2(br.position, Vector2(br.size.x * clampf(sp, 0.0, 1.0), br.size.y)), Color("ff6b4a"), true)

		# Crystal Lockdown crystalline barrier!
		if float(r.get("lockdown_timer", 0.0)) > 0.0:
			var lock_a := 0.24 + 0.14 * absf(sin(anim_clock * 7.0))
			draw_rect(rr, Color(0.35, 0.88, 1.0, lock_a), true)
			draw_rect(rr, Color("8cf2ff"), false, 4.0)

		# Hacking drone pod & purple pulse overlay
		if ship.hacked_room == int(r.id):
			var pulse_a := (0.34 + 0.24 * absf(sin(anim_clock * 11.0))) if ship.hacked_active else 0.14
			draw_rect(rr, Color(0.75, 0.25, 1.0, pulse_a), true)
			draw_rect(rr, Color(0.88, 0.45, 1.0, 0.95), false, 3.0)
			var pod_p := rr.position + Vector2(rr.size.x * 0.5, -8.0)
			var htex := pkg.load_texture("ship/drones/drone_hack_base.png") if (pkg != null and pkg.is_loaded) else null
			if htex != null:
				draw_texture_rect(htex, Rect2(pod_p - Vector2(14, 14), Vector2(28, 28)), false)
			else:
				draw_circle(pod_p, 7.0, Color("c85aff"))
				draw_circle(pod_p, 3.5, Color.WHITE)

	# 6. Doors & airlocks
	for d in ship.doors:
		_draw_door(d, ship.get_effective_system_power("doors"))

	# 7. Crew sprites (respects Sensor Fog-of-War, Boarder room vision, and Slug Telepathy!)
	for c in ship.crew:
		if float(c.hp) <= 0.0:
			continue
		var c_vis := show_interior or bool(c.is_player)
		if not c_vis and not is_player_side:
			for bc in ship.crew:
				if bool(bc.is_player) and float(bc.hp) > 0.0 and int(bc.room_id) == int(c.room_id):
					c_vis = true
					break
		if c_vis:
			_draw_crew_member(c)
		elif has_slug and not is_player_side:
			# Authentic Slug Telepathy: purple silhouette pulse even in Nebula / Lv1 Sensors!
			draw_circle(c.pos as Vector2, 9.0, Color(0.85, 0.42, 1.0, 0.65))
			draw_arc(c.pos as Vector2, 11.0 + sin(anim_clock * 6.0) * 1.5, 0, TAU, 16, Color("e070ff"), 1.8)

	# 8. Cloak shimmer (GPU shader ftl_cloak_phase.gdshader handles hologram; also show authentic target_cloaked badge on enemy!)
	var gpu_cl_node := _player_cloak_node if is_player_side else _enemy_cloak_node
	if ship.cloak_timer > 0.0:
		if gpu_cl_node == null or not gpu_cl_node.visible:
			var cloak_tex := _load_ship_tex(ship.img_name, "cloak")
			if cloak_tex != null:
				draw_texture_rect(cloak_tex, img_rect, false, Color(0.65, 0.9, 1.0, 0.55))
		if not is_player_side and pkg != null and pkg.is_loaded:
			var tc_tex := pkg.load_texture("warnings/target_cloaked.png")
			if tc_tex != null:
				var tc_sz := Vector2(float(tc_tex.get_width()), float(tc_tex.get_height())) * 0.85
				draw_texture_rect(tc_tex, Rect2(bounds.get_center() - tc_sz * 0.5, tc_sz), false, Color(1, 1, 1, 0.85))

	# 9. Orbiting drones (real original multi-layer FTL drone PNG sprites: base/off + on/charged/glow + gun + engine!)
	for d in ship.drones:
		if bool(d.powered):
			var ang := float(d.angle)
			var orbit_r := maxf(bounds.size.x, bounds.size.y) * 0.62
			var dp := bounds.get_center() + Vector2(cos(ang) * orbit_r, sin(ang) * orbit_r * 0.72)
			var dtex: Texture2D = null
			var on_tex: Texture2D = null
			var glow_tex: Texture2D = null
			var gun_tex: Texture2D = null
			var eng_tex: Texture2D = null
			var d_cd := float(d.get("cooldown", 1.0))
			var is_ready := d_cd <= 0.35
			if pkg != null and pkg.is_loaded:
				var dimg := str(d.bp.get("droneImage", ""))
				if not dimg.is_empty():
					dtex = pkg.load_texture("ship/drones/%s_base.png" % dimg)
					if dtex == null:
						dtex = pkg.load_texture("ship/drones/%s_off.png" % dimg)
					if dtex == null and dimg in ["battle", "repair"]:
						dtex = pkg.load_texture("people/%s_base.png" % dimg)
					if is_ready:
						on_tex = pkg.load_texture("ship/drones/%s_charged.png" % dimg)
					if on_tex == null:
						on_tex = pkg.load_texture("ship/drones/%s_on.png" % dimg)
					glow_tex = pkg.load_texture("ship/drones/%s_glow.png" % dimg)
					gun_tex = pkg.load_texture("ship/drones/%s_gun_charged.png" % dimg) if is_ready else pkg.load_texture("ship/drones/%s_gun_on.png" % dimg)
					if gun_tex == null:
						gun_tex = pkg.load_texture("ship/drones/%s_gun.png" % dimg)
					eng_tex = pkg.load_texture("ship/drones/drone_engine.png")
				if dtex == null:
					var dtype := str(d.bp.get("type", "COMBAT"))
					var fallback_img := "drone_defense_base.png" if dtype == "DEFENSE" else ("drone_shield_off.png" if dtype == "SHIELD" else ("drone_shiprepair_base.png" if dtype == "SHIP_REPAIR" else "drone_combat_base.png"))
					dtex = pkg.load_texture("ship/drones/%s" % fallback_img)
			if dtex != null:
				var drect := Rect2(dp - Vector2(18, 18), Vector2(36, 36))
				if eng_tex != null:
					var epulse := 0.72 + 0.28 * absf(sin(anim_clock * 18.0 + ang))
					draw_texture_rect(eng_tex, Rect2(dp - Vector2(18, 18), Vector2(36, 36)), false, Color(1, 1, 1, epulse))
				draw_texture_rect(dtex, drect, false)
				if on_tex != null:
					draw_texture_rect(on_tex, drect, false)
				if glow_tex != null:
					var gpulse := 0.55 + 0.45 * absf(sin(anim_clock * 6.0))
					draw_texture_rect(glow_tex, drect, false, Color(1, 1, 1, gpulse))
				if gun_tex != null:
					draw_texture_rect(gun_tex, Rect2(dp - Vector2(14, 14), Vector2(28, 28)), false)
			else:
				_draw_procedural_drone(dp, ang, str(d.bp.get("type", "COMBAT")))

	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


func _load_ship_tex(img_name: String, suffix: String) -> Texture2D:
	if pkg == null or not pkg.is_loaded:
		return null
	var names: Array[String] = [img_name]
	if img_name == "rebel_long_hard":
		names.append("rebel_long_elite")
		names.append("rebel_long")
	for nm in names:
		var candidates := [
			"ship/%s_%s.png" % [nm, suffix],
			"ships_glow/%s_%s.png" % [nm, suffix],
			"ships_noglow/%s_%s.png" % [nm, suffix],
		]
		for c in candidates:
			var t := pkg.load_texture(c)
			if t != null:
				return t
	return null


func _draw_ship_weapons(ship: FTLShip, img_rect: Rect2, ship_origin: Vector2 = Vector2.ZERO, ship_sc: float = 1.0) -> void:
	var mounts: Array = ship.layout.get("weapon_mounts", [])
	for i in range(ship.weapons.size()):
		if i >= mounts.size():
			break
		var w: Dictionary = ship.weapons[i]
		var m: Dictionary = mounts[i]
		var pos := img_rect.position + Vector2(float(m.x), float(m.y))
		var drew := false
		if pkg != null and pkg.is_loaded and db != null:
			var geom := db.compute_weapon_mount_geometry(w, m, img_rect, 0)
			var wanim: Dictionary = geom.wanim
			var sheet: Dictionary = geom.sheet
			if not sheet.is_empty():
				var tex := pkg.load_texture(str(sheet.path))
				if tex != null:
					var fw := float(geom.fw)
					var fh := float(geom.fh)
					var mp: Vector2 = wanim.get("mountPoint", Vector2(4.0, fh * 0.72))
					var fp: Vector2 = wanim.get("firePoint", Vector2(fw * 0.5, fh * 0.22))
					var total_f := maxi(1, int(wanim.get("length", 1)))
					var charged_f := clampi(int(wanim.get("chargedFrame", 1)), 0, total_f - 1)
					var fire_f := clampi(int(wanim.get("fireFrame", 2)), 0, total_f - 1)
					var delay_a := float(wanim.get("delayChargeAnim", 0.0))
					var ratio := clampf(float(w.charge) / maxf(0.1, float(w.cooldown)), 0.0, 1.0) if bool(w.powered) else 0.0
					var frame := 0
					if float(w.fire_anim) > 0.04:
						var f_prog := clampf(1.0 - float(w.fire_anim), 0.0, 0.999)
						var start_f := charged_f if int(w.get("fire_shot_idx", 0)) == 0 else fire_f
						frame = clampi(start_f + int(floor(f_prog * float(maxi(1, total_f - start_f)))), start_f, total_f - 1)
					elif bool(w.powered):
						if delay_a > 0.01 and ratio < delay_a:
							frame = 0
						elif delay_a > 0.01:
							var sub_r := clampf((ratio - delay_a) / maxf(0.01, 1.0 - delay_a), 0.0, 1.0)
							frame = clampi(int(floor(sub_r * float(charged_f) + 0.001)), 0, total_f - 1)
						else:
							frame = clampi(int(floor(ratio * float(charged_f) + 0.001)), 0, total_f - 1)

					# Authentic FTL WeaponAnimation::OnRender (0x461690..0x461b50): translate(anchor) * rotate(rot_rad) * mirror_x around (-mp.x, -mp.y)!
					var anchor_w := ship_origin + (geom.anchor_local as Vector2) * ship_sc
					var xform := Transform2D(float(geom.rot_rad), anchor_w).scaled_local(Vector2((-1.0 if bool(geom.mirror) else 1.0) * ship_sc, ship_sc))
					draw_set_transform_matrix(xform)

					var src := Rect2(float(frame) * fw, 0.0, fw, fh)
					var dst := Rect2(-mp, Vector2(fw, fh))
					var base_tint := Color.WHITE if bool(w.powered) else Color(0.62, 0.65, 0.70, 0.88)
					draw_texture_rect_region(tex, dst, src, base_tint)

					# Authentic FTL <chargeImage> weapon glow overlay!
					var cimg_path := str(wanim.get("chargeImage", ""))
					if bool(w.powered) and ratio > 0.05 and not cimg_path.is_empty():
						var ctex := pkg.load_texture(cimg_path)
						if ctex != null:
							draw_texture_rect(ctex, dst, false, Color(1.0, 1.0, 1.0, clampf(ratio, 0.0, 1.0) * 0.94))

					# Authentic FTL <boost> stack charge indicator strip (Chain Vulcan / Charge Laser / Charge Ion)!
					var boost_anim_id := str(wanim.get("boostAnim", ""))
					if bool(w.powered) and not boost_anim_id.is_empty():
						var b_stacks := maxi(int(w.get("chain_count", w.get("boost_stacks", 0))), maxi(0, int(w.get("charge_level", w.get("charge_stacks", 0)))))
						if b_stacks > 0 and db.anims.has(boost_anim_id):
							var banim: Dictionary = db.anims[boost_anim_id]
							var bsheet: Dictionary = db.anim_sheets.get(str(banim.get("sheet", "")), {})
							if not bsheet.is_empty():
								var btex := pkg.load_texture(str(bsheet.path))
								if btex != null:
									var bfw := float(bsheet.fw)
									var bfh := float(bsheet.fh)
									var blen := maxi(1, int(banim.get("length", 1)))
									var bfr := clampi(b_stacks - 1, 0, blen - 1)
									draw_texture_rect_region(btex, Rect2(-mp, Vector2(bfw, bfh)), Rect2(float(bfr) * bfw, 0.0, bfw, bfh))

					# Crisp muzzle flash at exact firePoint during shot launch!
					if float(w.fire_anim) > 0.55 and str(w.bp.get("type", "")) != "BOMB":
						var mf_a := clampf((float(w.fire_anim) - 0.55) / 0.45, 0.0, 1.0)
						var mf_pos := fp - mp
						draw_circle(mf_pos, 6.5 * mf_a + 2.0, Color(1.0, 0.85, 0.45, 0.72 * mf_a))
						draw_circle(mf_pos, 3.0 * mf_a + 1.0, Color(1.0, 1.0, 1.0, 0.95 * mf_a))

					draw_set_transform(ship_origin, 0.0, Vector2(ship_sc, ship_sc))
					drew = true
		if not drew:
			_draw_procedural_weapon_mount(pos, w)


func _draw_room_system_icon(ship: FTLShip, sys: Dictionary, rr: Rect2) -> void:
	var sname := str(sys.id)
	var base_sname := "artillery" if sname.begins_with("artillery_") else sname
	var state_suffix := "green1"
	var col := Color(0.92, 0.96, 1.0, 0.95)
	if int(sys.ion_level) > 0:
		state_suffix = "blue1"
		col = Color("4ce0ff")
	elif int(sys.damage) >= int(sys.level):
		state_suffix = "red1"
		col = Color("ff4444")
	elif int(sys.damage) > 0:
		state_suffix = "orange1"
		col = Color("ffaa33")
	elif int(sys.power) <= 0 and not (base_sname in FTLShip.SUBSYSTEMS):
		state_suffix = "grey1"
		col = Color(0.65, 0.7, 0.74, 0.85)

	var icon_tex: Texture2D = null
	if pkg != null and pkg.is_loaded:
		icon_tex = pkg.load_texture("icons/s_%s_%s.png" % [base_sname, state_suffix])
		if icon_tex == null:
			icon_tex = pkg.load_texture("icons/s_%s_overlay.png" % base_sname)
	if icon_tex == null:
		icon_tex = FTLStandaloneAssets.get_texture("icons/s_%s_%s.png" % [base_sname, state_suffix])
	var center := rr.get_center()
	if icon_tex != null:
		var sz := Vector2(30, 30)
		draw_texture_rect(icon_tex, Rect2(center - sz * 0.5, sz), false, Color.WHITE)
	else:
		var font := ThemeDB.fallback_font
		if font != null:
			draw_string(font, center + Vector2(-12, 5), base_sname.left(3).to_upper(), HORIZONTAL_ALIGNMENT_CENTER, 24, 12, col)


func _draw_fire_in_room(rr: Rect2, count: int) -> void:
	var fire_tex: Texture2D = pkg.load_texture("effects/fire_L1_strip8.png") if (pkg != null and pkg.is_loaded) else null
	var frame := int(anim_clock * 9.0) % 8
	for i in range(mini(count, 4)):
		var off := Vector2(float(i % 2) * 28.0 + 14.0, float(i / 2) * 26.0 + 16.0)
		var pos := (rr.position + off).clamp(rr.position + Vector2(12, 12), rr.end - Vector2(12, 12))
		if fire_tex != null:
			draw_texture_rect_region(fire_tex, Rect2(pos - Vector2(16, 16), Vector2(32, 32)), Rect2(float(frame) * 32.0, 0.0, 32.0, 32.0))
		else:
			draw_circle(pos, 10.0, Color(1.0, 0.45, 0.1, 0.85))
			draw_circle(pos + Vector2(0, -3), 5.0, Color(1.0, 0.9, 0.3, 0.9))


func _draw_breach_in_room(rr: Rect2) -> void:
	var btex: Texture2D = pkg.load_texture("effects/breach.png") if (pkg != null and pkg.is_loaded) else null
	var pos := rr.get_center() + Vector2(8, 6)
	if btex != null:
		draw_texture_rect_region(btex, Rect2(pos - Vector2(11, 9.5), Vector2(22, 19)), Rect2(0, 0, 22, 19))
	else:
		draw_circle(pos, 9.0, Color(0.05, 0.05, 0.08, 0.95))
		draw_arc(pos, 9.0, 0, TAU, 10, Color(0.75, 0.8, 0.9), 1.5)


func _draw_door(d: Dictionary, door_lvl: int) -> void:
	var center := Vector2(float(d.x) * CELL, (float(d.y) + 0.5) * CELL) if bool(d.vertical) else Vector2((float(d.x) + 0.5) * CELL, float(d.y) * CELL)
	var sz := Vector2(7.0, 22.0) if bool(d.vertical) else Vector2(22.0, 7.0)
	var col := Color(0.95, 0.65, 0.25) if bool(d.airlock) else Color(0.72, 0.78, 0.84)
	if door_lvl >= 2:
		col = Color(0.95, 0.82, 0.45)
	if bool(d.open):
		draw_rect(Rect2(center - sz * 0.5, sz), Color(0.15, 0.18, 0.22, 0.45), true)
		draw_rect(Rect2(center - sz * 0.5, sz), col, false, 1.5)
	else:
		draw_rect(Rect2(center - sz * 0.5, sz), col, true)
		draw_rect(Rect2(center - sz * 0.5, sz), Color(0.1, 0.12, 0.15), false, 1.2)
		# Show Blast Door HP bar if intruder is breaking this door down
		var dhp := float(d.get("hp", 100.0))
		if dhp > 0.0 and dhp < 99.0 and not bool(d.airlock):
			var dbr := Rect2(center + Vector2(-10, -14), Vector2(20, 3))
			draw_rect(dbr, Color(0.08, 0.08, 0.1, 0.9), true)
			draw_rect(Rect2(dbr.position, Vector2(dbr.size.x * clampf(dhp / 100.0, 0.0, 1.0), dbr.size.y)), Color("ffaa33"), true)


func _draw_crew_member(c: Dictionary) -> void:
	var pos: Vector2 = c.pos
	if float(c.get("mind_timer", 0.0)) > 0.0:
		var mc_tex := pkg.load_texture("people/mindcontrol_strip8.png") if (pkg != null and pkg.is_loaded) else null
		if mc_tex != null:
			var fw := float(mc_tex.get_width()) / 8.0
			var fh := float(mc_tex.get_height())
			var fr := int(anim_clock * 10.0) % 8
			draw_texture_rect_region(mc_tex, Rect2(pos + Vector2(-14, -28), Vector2(28, 22)), Rect2(float(fr) * fw, 0.0, fw, fh))
		else:
			var pulse_r := 16.0 + sin(anim_clock * 9.0) * 2.0
			draw_circle(pos, pulse_r, Color(0.82, 0.28, 1.0, 0.3))
			draw_arc(pos, pulse_r, 0, TAU, 20, Color("e070ff"), 2.2)
	if bool(c.selected):
		draw_circle(pos, 15.0, Color(0.28, 1.0, 0.42, 0.28))
		draw_arc(pos, 15.0, 0, TAU, 18, Color(0.35, 1.0, 0.48, 0.95), 2.0)

	var species := str(c.species)
	var drew := false
	if pkg != null and pkg.is_loaded:
		var tex := pkg.load_texture("people/%s_base.png" % species)
		if tex == null:
			tex = pkg.load_texture("people/human_base.png")
		if tex != null:
			var fw := 35.0
			var fh := 35.0
			var st := str(c.get("state", "idle"))
			var fvec: Vector2 = c.get("facing", Vector2.DOWN)
			# Authentic FTL crew spritesheet rows: 0=Down, 1=Right, 2=Up, 3=Left, 4=Repair/Fire, 5=Fight
			var row := 0
			var frame := 0
			if st == "walk":
				if absf(fvec.x) > absf(fvec.y):
					row = 1 if fvec.x >= 0.0 else 3
				else:
					row = 0 if fvec.y >= 0.0 else 2
				frame = int(float(c.anim_t) * 8.0) % 4
			elif st == "repair" or st == "fire":
				row = 4
				frame = int(float(c.anim_t) * 6.0) % 4
			elif st == "fight" or st == "sabotage":
				row = 5
				frame = int(float(c.anim_t) * 7.0) % 4
			var max_rows := maxi(1, int(tex.get_height() / fh))
			var sy := float(mini(row, max_rows - 1)) * fh
			var sx := fmod(float(frame) * fw, maxf(fw, tex.get_width()))
			var src := Rect2(sx, sy, minf(fw, tex.get_width()), minf(fh, tex.get_height()))
			var tint := Color.WHITE if bool(c.is_player) else Color(1.0, 0.55, 0.55)
			draw_texture_rect_region(tex, Rect2(pos - Vector2(16, 16), Vector2(32, 32)), src, tint)
			drew = true
	if not drew:
		_draw_procedural_crew(pos, c)
	# Stun halo if stunned by Ion/Stun weapon (authentic effects/stun_burst2.png!)
	if float(c.get("stun_timer", 0.0)) > 0.0:
		var st_tex := pkg.load_texture("effects/stun_burst2.png") if (pkg != null and pkg.is_loaded) else null
		if st_tex != null:
			var st_frames := maxi(1, int(st_tex.get_width() / 32))
			var st_fw := float(st_tex.get_width()) / float(st_frames)
			var st_fh := float(st_tex.get_height())
			var st_fr := int(anim_clock * 10.0) % st_frames
			draw_texture_rect_region(st_tex, Rect2(pos + Vector2(-14, -22), Vector2(28, 28)), Rect2(float(st_fr) * st_fw, 0.0, st_fw, st_fh))
		else:
			draw_arc(pos + Vector2(0, -14), 7.0, 0, TAU, 14, Color("ffd54f"), 2.0)
	# Crew HP bar right above head
	var hp_ratio := clampf(float(c.hp) / maxf(1.0, float(c.max_hp)), 0.0, 1.0)
	if hp_ratio < 0.995 or bool(c.selected) or not bool(c.is_player):
		var hbr := Rect2(pos + Vector2(-12, -19), Vector2(24, 3.5))
		draw_rect(hbr, Color(0.08, 0.1, 0.12, 0.9), true)
		var hcol := Color("e070ff") if float(c.get("mind_timer", 0.0)) > 0.0 else (Color("65ff88") if bool(c.is_player) else Color("ff5c5c"))
		draw_rect(Rect2(hbr.position, Vector2(hbr.size.x * hp_ratio, hbr.size.y)), hcol, true)
		draw_circle(pos, 10.0, Color(0.1, 0.12, 0.15), false, 1.5)

	# Crew HP bar (when injured or selected)
	var ratio := clampf(float(c.hp) / maxf(1.0, float(c.max_hp)), 0.0, 1.0)
	if ratio < 0.99 or bool(c.selected):
		var br := Rect2(pos + Vector2(-12, -19), Vector2(24, 4))
		draw_rect(br, Color(0.12, 0.12, 0.14, 0.9), true)
		var hp_col := Color("4de86e") if ratio > 0.5 else (Color("f0c441") if ratio > 0.25 else Color("ff4444"))
		draw_rect(Rect2(br.position, Vector2(br.size.x * ratio, br.size.y)), hp_col, true)


func _draw_targeting_overlays() -> void:
	if player_ship == null or enemy_ship == null or enemy_ship.hull <= 0:
		return
	var font := ThemeDB.fallback_font
	for i in range(player_ship.weapons.size()):
		var w: Dictionary = player_ship.weapons[i]
		if not bool(w.powered) or int(w.target_room) < 0:
			continue
		var col := Color("ff4444") if not bool(w.autofire) else Color("ffbb33")
		var b_rooms: Array = w.get("beam_rooms", [])
		if str(w.bp.get("type", "")) == "BEAM" and not b_rooms.is_empty():
			for rid in b_rooms:
				if enemy_ship.room_by_id.has(int(rid)):
					var rrect := enemy_ship.get_room_rect_local(enemy_ship.room_by_id[int(rid)])
					var wrect := Rect2(ship_local_to_world(enemy_ship, rrect.position), rrect.size * _enemy_scale)
					draw_rect(wrect, Color(1.0, 0.3, 0.15, 0.22), true)
			var ws := ship_local_to_world(enemy_ship, w.beam_start)
			var we := ship_local_to_world(enemy_ship, w.beam_end)
			draw_line(ws, we, col, 3.0)
			draw_circle(ws, 5.0, col)
			draw_circle(we, 5.0, col)
			if font != null:
				draw_string(font, we + Vector2(8, -6), "%d (%dR)" % [i + 1, b_rooms.size()], HORIZONTAL_ALIGNMENT_LEFT, -1, 12, col)
			continue
		var tgt := ship_local_to_world(enemy_ship, enemy_ship.get_room_center_local(int(w.target_room)))
		var w_rad := float(w.bp.get("radius", 0.0))
		if str(w.bp.get("type", "")) == "BURST" or w_rad > 0.0:
			var disp_r := maxf(24.0, w_rad) * _enemy_scale
			draw_circle(tgt, disp_r, Color(1.0, 0.58, 0.18, 0.14))
			draw_arc(tgt, disp_r, 0, TAU, 32, Color("ff9e42"), 2.2)
		else:
			draw_arc(tgt, 17.0, 0, TAU, 24, col, 2.2)
			draw_line(tgt + Vector2(-22, 0), tgt + Vector2(-11, 0), col, 2.0)
			draw_line(tgt + Vector2(11, 0), tgt + Vector2(22, 0), col, 2.0)
			draw_line(tgt + Vector2(0, -22), tgt + Vector2(0, -11), col, 2.0)
			draw_line(tgt + Vector2(0, 11), tgt + Vector2(0, 22), col, 2.0)
		if font != null:
			draw_string(font, tgt + Vector2(14, -12), str(i + 1), HORIZONTAL_ALIGNMENT_LEFT, -1, 13, col)

	# Active Beam drag-line preview
	if beam_drag_active:
		for rid in beam_drag_rooms:
			if enemy_ship.room_by_id.has(int(rid)):
				var rrect := enemy_ship.get_room_rect_local(enemy_ship.room_by_id[int(rid)])
				var wrect := Rect2(ship_local_to_world(enemy_ship, rrect.position), rrect.size * _enemy_scale)
				draw_rect(wrect, Color(1.0, 0.65, 0.15, 0.34), true)
				draw_rect(wrect, Color("ffd54f"), false, 2.0)
		var ds := ship_local_to_world(enemy_ship, beam_drag_start)
		var de := ship_local_to_world(enemy_ship, beam_drag_end)
		draw_line(ds, de, Color("ffd54f"), 4.0)
		draw_circle(ds, 6.0, Color("7eff8b"))
		draw_circle(de, 6.0, Color("ff5c5c"))
		if font != null:
			draw_string(font, de + Vector2(10, -8), "BEAM: %d ROOMS" % beam_drag_rooms.size(), HORIZONTAL_ALIGNMENT_LEFT, -1, 13, Color("ffd54f"))

	# Special targeting cursor (Teleporter / Hacking / Mind Control)
	if not special_target_mode.is_empty():
		var elocal := world_to_ship_local(enemy_ship, hover_pos)
		var eroom := enemy_ship.find_room_at_local(elocal)
		if eroom >= 0:
			var c := ship_local_to_world(enemy_ship, enemy_ship.get_room_center_local(eroom))
			var scol := Color("5ce1ff") if special_target_mode == "tp_send" else (Color("7eff8b") if special_target_mode == "tp_back" else Color("e070ff"))
			draw_arc(c, 22.0 + sin(anim_clock * 10.0) * 2.5, 0, TAU, 24, scol, 2.6)
			if font != null:
				draw_string(font, c + Vector2(-34, -26), special_target_mode.to_upper(), HORIZONTAL_ALIGNMENT_CENTER, 72, 12, scol)
	elif targeting_weapon_idx >= 0 and not beam_drag_active:
		var elocal := world_to_ship_local(enemy_ship, hover_pos)
		var eroom := enemy_ship.find_room_at_local(elocal)
		if eroom >= 0:
			var c := ship_local_to_world(enemy_ship, enemy_ship.get_room_center_local(eroom))
			var tw: Dictionary = player_ship.weapons[targeting_weapon_idx] if targeting_weapon_idx < player_ship.weapons.size() else {}
			var t_rad := float(tw.get("bp", {}).get("radius", 0.0))
			if str(tw.get("bp", {}).get("type", "")) == "BURST" or t_rad > 0.0:
				var dr := maxf(24.0, t_rad) * _enemy_scale
				draw_circle(c, dr, Color(1.0, 0.62, 0.2, 0.16))
				draw_arc(c, dr, 0, TAU, 32, Color("ffd54f"), 2.4)
				if font != null:
					draw_string(font, c + Vector2(-42, -dr - 8), "FLAK SCATTER", HORIZONTAL_ALIGNMENT_CENTER, 88, 12, Color("ffd54f"))
			else:
				draw_arc(c, 22.0 + sin(anim_clock * 10.0) * 2.5, 0, TAU, 24, Color("7eff8b"), 2.4)
				if _is_targeting_beam() and font != null:
					draw_string(font, c + Vector2(-46, -26), "DRAG BEAM LINE", HORIZONTAL_ALIGNMENT_CENTER, 96, 12, Color("ffd54f"))


func _draw_destruction_fx() -> void:
	# Authentic FTL 1.6 ExplosionAnimation (0x493f70): 0..1.5s pre-shatter hull -> 1.5..3.6s 6x spinning hull gibs fading out!
	for df in destruction_fx:
		var hull_tex: Texture2D = _load_ship_tex(str(df.img_name), "base")
		var orig: Vector2 = df.origin
		var sc: float = float(df.scale)
		var ir: Rect2 = df.img_rect
		if not bool(df.exploded_split):
			# Pre-shatter jittering hull (GPU cloak/overload shader overlays golden cracks when available!)
			var prog := clampf(float(df.timer) / maxf(0.1, float(df.split_time)), 0.0, 1.0)
			var jit := Vector2(sin(anim_clock * 70.0), cos(anim_clock * 82.0)) * (2.5 * prog)
			draw_set_transform(orig + jit, 0.0, Vector2(sc, sc))
			var tint := Color.WHITE.lerp(Color(1.0, 0.72, 0.35, 1.0), prog * 0.65)
			if hull_tex != null:
				draw_texture_rect(hull_tex, ir, false, tint)
			else:
				draw_rect(df.bounds, Color(0.55, 0.38, 0.25, 0.88), true)
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		else:
			var fade := clampf(1.0 - (float(df.timer) - float(df.split_time)) / maxf(0.1, float(df.max_time) - float(df.split_time)), 0.0, 1.0)
			for g in df.gibs:
				var gpos: Vector2 = g.pos
				var grot: float = float(g.rot)
				var gsz: Vector2 = (g.size_loc as Vector2) * sc
				draw_set_transform(gpos, grot, Vector2.ONE)
				if hull_tex != null:
					var uvr: Rect2 = g.uv_rect
					var src := Rect2(
						uvr.position.x * float(hull_tex.get_width()),
						uvr.position.y * float(hull_tex.get_height()),
						uvr.size.x * float(hull_tex.get_width()),
						uvr.size.y * float(hull_tex.get_height())
					)
					draw_texture_rect_region(hull_tex, Rect2(-gsz * 0.5, gsz), src, Color(0.85, 0.78, 0.72, fade))
				else:
					draw_rect(Rect2(-gsz * 0.35, gsz * 0.7), Color(0.5, 0.45, 0.42, fade), true)
				draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


func _draw_combat_fx() -> void:
	# 1. Beam scorch trail puffs (0x438c30: fire_smoke.png 7-frame for 1-2 dmg, explosion1 for 3+ dmg every 5.0px!)
	var smoke_tex: Texture2D = pkg.load_texture("effects/fire_smoke.png") if (pkg != null and pkg.is_loaded) else null
	var ex_small_tex: Texture2D = pkg.load_texture("effects/explosion_small1_strip9.png") if (pkg != null and pkg.is_loaded) else null
	for spf in beam_scorch_puffs:
		var ml := maxf(0.01, float(spf.max_life))
		var su := clampf(1.0 - float(spf.life) / ml, 0.0, 1.0)
		var sa := clampf(float(spf.life) / ml, 0.0, 1.0)
		var sc_m := float(spf.get("scale", 0.45))
		if str(spf.kind) == "explosion" and ex_small_tex != null:
			var efw := float(ex_small_tex.get_width()) / 9.0
			var efh := float(ex_small_tex.get_height())
			var efr := clampi(int(su * 9.0), 0, 8)
			var esz := Vector2(efw, efh) * sc_m
			draw_texture_rect_region(ex_small_tex, Rect2((spf.pos as Vector2) - esz * 0.5, esz), Rect2(float(efr) * efw, 0.0, efw, efh), Color(1, 1, 1, sa))
		elif smoke_tex != null:
			var sfw := float(smoke_tex.get_width()) / 7.0
			var sfh := float(smoke_tex.get_height())
			var sfr := clampi(int(su * 7.0), 0, 6)
			var ssz := Vector2(sfw, sfh) * sc_m
			draw_texture_rect_region(smoke_tex, Rect2((spf.pos as Vector2) - ssz * 0.5, ssz), Rect2(float(sfr) * sfw, 0.0, sfw, sfh), Color(1.0, 0.85, 0.72, sa * 0.92))
		else:
			draw_circle(spf.pos as Vector2, 8.0 * sc_m, Color(1.0, 0.52, 0.16, sa * 0.65))

	# 2. Sweeping Beams (0x437b50 exact max(1,dmg)*6 width + 0x5b93c0 GPU shader + exact (-24,-33) laser_contact.png!)
	var contact_tex: Texture2D = pkg.load_texture("weapons/laser_contact.png") if (pkg != null and pkg.is_loaded) else null
	var gpu_beam_active := not _beam_fx_pool.is_empty()
	for b in beams:
		var max_l := maxf(0.01, float(b.max_life))
		var u := clampf(1.0 - float(b.life) / max_l, 0.0, 1.0)
		var a := clampf(float(b.life) / max_l * 1.4, 0.0, 1.0)
		var col: Color = b.color
		var contact: Vector2 = (b.sweep_start_world as Vector2).lerp(b.sweep_end_world as Vector2, u)
		var b_bp: Dictionary = b.get("bp", {})
		var raw_dmg := maxi(1, int(b_bp.get("damage", 1)))
		var beam_w := float(raw_dmg) * 6.0
		if not gpu_beam_active:
			draw_line(b.origin_world, contact, Color(col.r, col.g, col.b, a * 0.32), beam_w * 1.35)
			draw_line(b.origin_world, contact, Color(col.r, col.g, col.b, a * 0.62), beam_w)
			draw_line(b.origin_world, contact, Color(1.0, 0.96, 0.90, a), maxf(2.4, beam_w * 0.34))
		# Glowing cut-mark trail across hull between sweep_start and current contact
		draw_line(b.sweep_start_world, contact, Color(1.0, 0.52, 0.15, a * 0.84), clampf(beam_w * 0.42, 3.0, 6.5))
		draw_line(b.sweep_start_world, contact, Color(1.0, 0.92, 0.68, a * 0.72), 1.8)
		if contact_tex != null:
			var cfr := int(anim_clock * 18.0) % 5
			# Exact FTL 1.6 BeamWeapon::OnRender (0x437b50 line 126): laser_contact offset (-24.0, -33.0)
			draw_texture_rect_region(contact_tex, Rect2(contact - Vector2(24.0, 33.0), Vector2(48.0, 48.0)), Rect2(float(cfr) * 48.0, 0.0, 48.0, 48.0), Color(1, 1, 1, a))
		else:
			draw_circle(contact, 10.0 * a, Color(1.0, 0.88, 0.55, a))

	# Teleporter beam columns
	for tp in teleport_fx:
		var a := clampf(float(tp.life) / maxf(0.01, float(tp.max_life)), 0.0, 1.0)
		var p: Vector2 = tp.pos
		var col := Color(0.35, 0.95, 1.0, a * 0.55) if bool(tp.incoming) else Color(0.55, 1.0, 0.8, a * 0.55)
		draw_rect(Rect2(p + Vector2(-18, -52), Vector2(36, 76)), col, true)
		draw_rect(Rect2(p + Vector2(-8, -58), Vector2(16, 86)), Color(0.9, 1.0, 1.0, a * 0.85), true)

	# Projectiles (1:1 native pixel size, exact nose orientation, <time> frame rate, Bomb 9-frame materialization!)
	for p in projectiles:
		if float(p.t) < 0.0:
			continue
		var dir: Vector2 = (p.vel as Vector2).normalized() if (p.has("vel") and (p.vel as Vector2).length_squared() > 0.01) else ((p.end_pos as Vector2) - (p.start_pos as Vector2)).normalized()
		var wtype := str(p.bp.get("type", "LASER"))
		var ion := int(p.bp.get("ion", 0))
		var ptex_info := _resolve_projectile_sprite(p.bp, str(p.get("image_override", "")))
		var ptex: Texture2D = ptex_info.get("tex", null)
		if ptex != null:
			var fw := float(ptex_info.get("fw", ptex.get_width()))
			var fh := float(ptex_info.get("fh", ptex.get_height()))
			var frames := maxi(1, int(ptex_info.get("frames", 1)))
			var anim_dur := maxf(0.12, float(ptex_info.get("time", 0.5)))
			var img_id := str(ptex_info.get("img_id", ""))
			var fr := 0
			if bool(p.is_bomb):
				var bu := clampf(float(p.t) / maxf(0.1, float(p.dur)), 0.0, 0.999)
				fr = clampi(int(floor(bu * float(frames))), 0, frames - 1)
			else:
				fr = int(floor((anim_clock / anim_dur) * float(frames))) % frames
			var rot := dir.angle()
			if bool(p.is_bomb):
				rot = 0.0
			elif wtype == "BURST" or img_id.begins_with("debris"):
				rot = float(p.get("spin_seed", 0.0)) + anim_clock * 6.5
			elif img_id == "pds":
				rot = dir.angle() + PI
			elif fh > fw * 1.35:
				# Authentic vertical nose-up sprites (missile_1/2/3/breach/hull, crystal_shot1/2/3 = 32x80)!
				rot = dir.angle() + PI * 0.5
			var pscale := _player_scale if p.from_ship == player_ship else _enemy_scale
			draw_set_transform(p.pos as Vector2, rot, Vector2(pscale, pscale))
			draw_texture_rect_region(ptex, Rect2(Vector2(-fw * 0.5, -fh * 0.5), Vector2(fw, fh)), Rect2(float(fr) * fw, 0.0, fw, fh))
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		elif bool(p.is_bomb):
			var pulse := 0.5 + 0.5 * sin(anim_clock * 24.0)
			draw_circle(p.pos, 9.0 + pulse * 4.0, Color(1.0, 0.45, 0.15, 0.85))
			draw_circle(p.pos, 5.0, Color.WHITE)
		elif ion > 0:
			draw_circle(p.pos, 10.0, Color(0.25, 0.82, 1.0, 0.42))
			draw_circle(p.pos, 5.5, Color(0.88, 0.98, 1.0, 1.0))
		elif wtype == "MISSILES":
			var tip: Vector2 = p.pos + dir * 11.0
			var tail: Vector2 = p.pos - dir * 10.0
			draw_line(tail, tip, Color("ffcf5c"), 4.5)
			draw_circle(tail, 4.0, Color(1.0, 0.45, 0.1, 0.85))
		elif wtype == "BURST":
			draw_circle(p.pos, 5.5, Color("ff9e42"))
		else:
			var col: Color = p.bp.get("color", Color(1.0, 0.25, 0.2))
			draw_line(p.pos - dir * 18.0, p.pos + dir * 12.0, Color(col.r, col.g, col.b, 0.45), 9.0)
			draw_line(p.pos - dir * 14.0, p.pos + dir * 11.0, Color(col.r, col.g, col.b, 0.85), 5.0)
			draw_line(p.pos - dir * 10.0, p.pos + dir * 9.0, Color(1.0, 0.95, 0.92, 1.0), 2.2)

	# Shield ripples
	for sh in shield_hits:
		var a := clampf(float(sh.life) / maxf(0.01, float(sh.max_life)), 0.0, 1.0)
		var r := 14.0 + (1.0 - a) * 32.0
		draw_arc(sh.pos, r, 0, TAU, 24, Color(0.45, 0.88, 1.0, a * 0.9), 3.0)

	# Explosions (honors weapon <explosion> anim if present, else explosion_big1_strip10 / explosion_small1_strip9!)
	for ex in explosions:
		var max_l := maxf(0.01, float(ex.max_life))
		var u := clampf(1.0 - float(ex.life) / max_l, 0.0, 1.0)
		var ex_id := str(ex.get("explosion_id", ""))
		var ex_tex: Texture2D = null
		var frames := 10
		var fw := 64.0
		var fh := 64.0
		if pkg != null and pkg.is_loaded:
			if db != null and not ex_id.is_empty() and db.anims.has(ex_id):
				var eanim: Dictionary = db.anims[ex_id]
				var esheet: Dictionary = db.anim_sheets.get(str(eanim.get("sheet", "")), {})
				if not esheet.is_empty():
					ex_tex = pkg.load_texture(str(esheet.path))
					if ex_tex != null:
						frames = maxi(1, int(eanim.get("length", 1)))
						fw = float(esheet.fw)
						fh = float(esheet.fh)
			if ex_tex == null:
				var is_big := float(ex.radius) >= 30.0
				ex_tex = pkg.load_texture("effects/explosion_big1_strip10.png" if is_big else "effects/explosion_small1_strip9.png")
				if ex_tex != null:
					frames = 10 if is_big else 9
					fw = float(ex_tex.get_width()) / float(frames)
					fh = float(ex_tex.get_height())
		if ex_tex != null:
			var fr := clampi(int(u * float(frames)), 0, frames - 1)
			var sm := float(ex.get("scale_mult", 1.0))
			var sz := Vector2(fw, fh) * sm
			draw_texture_rect_region(ex_tex, Rect2((ex.pos as Vector2) - sz * 0.5, sz), Rect2(float(fr) * fw, 0.0, fw, fh))
		else:
			var a := clampf(float(ex.life) / max_l, 0.0, 1.0)
			var r := float(ex.radius) * float(ex.get("scale_mult", 1.0)) * (0.4 + u * 0.9)
			draw_circle(ex.pos, r, Color(1.0, 0.45, 0.12, a * 0.65))
			draw_circle(ex.pos, r * 0.55, Color(1.0, 0.92, 0.55, a * 0.9))

	# Floating combat popups
	var font := ThemeDB.fallback_font
	if font != null:
		for pop in popups:
			var a := clampf(float(pop.life) / maxf(0.01, float(pop.max_life)), 0.0, 1.0)
			var c: Color = pop.color
			draw_string(font, (pop.pos as Vector2) + Vector2(-28, 1), str(pop.text), HORIZONTAL_ALIGNMENT_CENTER, 72, 15, Color(0, 0, 0, a * 0.85))
			draw_string(font, (pop.pos as Vector2) + Vector2(-29, 0), str(pop.text), HORIZONTAL_ALIGNMENT_CENTER, 72, 15, Color(c.r, c.g, c.b, a))


func _resolve_projectile_sprite(bp: Dictionary, image_override: String = "") -> Dictionary:
	if pkg == null or not pkg.is_loaded:
		return {}
	var img_key := image_override if not image_override.is_empty() else str(bp.get("image", ""))
	if db != null and not img_key.is_empty():
		var anim: Dictionary = db.anims.get(img_key, {})
		if not anim.is_empty():
			var sheet: Dictionary = db.anim_sheets.get(str(anim.get("sheet", "")), {})
			if not sheet.is_empty():
				var tex := pkg.load_texture(str(sheet.path))
				if tex != null:
					return {
						"tex": tex,
						"fw": float(sheet.fw),
						"fh": float(sheet.fh),
						"frames": maxi(1, int(anim.get("length", 1))),
						"time": float(anim.get("time", 0.5)),
						"img_id": img_key,
					}
		# Handle raw PNG path in XML (e.g. <image>weapons/laser_light2_strip4.png</image>)
		if img_key.ends_with(".png"):
			for sh_k in db.anim_sheets.keys():
				var sh_d: Dictionary = db.anim_sheets[sh_k]
				if str(sh_d.get("path", "")) == img_key:
					var rtex := pkg.load_texture(img_key)
					if rtex != null:
						var rframes := maxi(1, int(sh_d.get("w", 50)) / maxi(1, int(sh_d.get("fw", 50))))
						return {"tex": rtex, "fw": float(sh_d.fw), "fh": float(sh_d.fh), "frames": rframes, "time": 0.5, "img_id": str(sh_k)}
	var wtype := str(bp.get("type", "LASER"))
	var ion := int(bp.get("ion", 0))
	var fallback_path := "weapons/laser_light1.png"
	if wtype == "BOMB":
		fallback_path = "weapons/bomb1.png"
	elif ion > 0:
		fallback_path = "weapons/ion_1_shot.png"
	elif wtype == "MISSILES":
		fallback_path = "weapons/missile_1.png"
	elif wtype == "BURST":
		fallback_path = "weapons/debris_med.png"
	var ftex := pkg.load_texture(fallback_path)
	if ftex == null and wtype == "BURST":
		ftex = pkg.load_texture("weapons/crystal_shot1.png")
	if ftex != null:
		return {"tex": ftex, "fw": float(ftex.get_width()), "fh": float(ftex.get_height()), "frames": 1}
	return {}


func _draw_procedural_hull(ship: FTLShip, bounds: Rect2, tint: Color) -> void:
	var style := str(ship.layout.get("hull_style", "kestrel"))
	var base_col := Color("4c5b6e")
	var accent_col := Color("c84638")
	var trim_col := Color("8ea4bc")
	match style:
		"engi": base_col = Color("425e68"); accent_col = Color("46b8a0"); trim_col = Color("86d4c8")
		"fed": base_col = Color("5a6270"); accent_col = Color("d89b38"); trim_col = Color("b2c0d2")
		"zoltan": base_col = Color("526438"); accent_col = Color("78e05a"); trim_col = Color("b4dc88")
		"mantis": base_col = Color("5c3234"); accent_col = Color("d6453a"); trim_col = Color("e08a72")
		"stealth": base_col = Color("28303d"); accent_col = Color("5294d8"); trim_col = Color("6b829e")
		"lanius": base_col = Color("444a56"); accent_col = Color("72c8e8"); trim_col = Color("96a8be")
		"boss": base_col = Color("4d2f2b"); accent_col = Color("e85038"); trim_col = Color("f0a064")
		"rebel", "auto": base_col = Color("4e4338"); accent_col = Color("e07b38"); trim_col = Color("b49a7e")

	var b := bounds.grow(24.0)
	var cy := b.get_center().y
	var nose_x := b.end.x + 36.0
	var tail_x := b.position.x - 16.0
	# Main armored hull polygon (tapered prow + engine wings)
	var poly := PackedVector2Array([
		Vector2(tail_x, b.position.y + 18.0),
		Vector2(b.position.x + b.size.x * 0.35, b.position.y - 16.0),
		Vector2(b.end.x - 18.0, b.position.y + 6.0),
		Vector2(nose_x, cy - 14.0),
		Vector2(nose_x, cy + 14.0),
		Vector2(b.end.x - 18.0, b.end.y - 6.0),
		Vector2(b.position.x + b.size.x * 0.35, b.end.y + 16.0),
		Vector2(tail_x, b.end.y - 18.0),
	])
	draw_colored_polygon(poly, base_col * tint)
	draw_polyline(poly + PackedVector2Array([poly[0]]), trim_col * tint, 2.5)
	# Faction racing stripes & cockpit canopy
	draw_rect(Rect2(Vector2(b.position.x + 12.0, b.position.y - 6.0), Vector2(b.size.x * 0.55, 8.0)), accent_col * tint, true)
	draw_rect(Rect2(Vector2(b.position.x + 12.0, b.end.y - 2.0), Vector2(b.size.x * 0.55, 8.0)), accent_col * tint, true)
	draw_rect(Rect2(Vector2(b.end.x - 2.0, cy - 12.0), Vector2(22.0, 24.0)), Color(0.55, 0.85, 1.0, 0.72) * tint, true)
	# Aft engine nacelles
	draw_rect(Rect2(Vector2(tail_x - 10.0, b.position.y + 22.0), Vector2(16.0, 24.0)), Color("2c3644") * tint, true)
	draw_rect(Rect2(Vector2(tail_x - 10.0, b.end.y - 46.0), Vector2(16.0, 24.0)), Color("2c3644") * tint, true)


func _draw_procedural_crew(pos: Vector2, c: Dictionary) -> void:
	var sp := str(c.species)
	var col: Color = c.color if bool(c.is_player) else Color("ff5c5c")
	var bob := sin(float(c.anim_t) * 10.0) * 1.8 if str(c.state) == "walk" else 0.0
	var p := pos + Vector2(0, bob)
	match sp:
		"engi":
			draw_rect(Rect2(p - Vector2(8, 8), Vector2(16, 16)), col, true)
			draw_rect(Rect2(p - Vector2(5, 5), Vector2(10, 4)), Color("66ffff"), true)
		"mantis":
			var pts := PackedVector2Array([p + Vector2(0, -11), p + Vector2(10, 4), p + Vector2(0, 9), p + Vector2(-10, 4)])
			draw_colored_polygon(pts, col)
			draw_line(p + Vector2(-8, -2), p + Vector2(-13, -8), Color("a8ff78"), 2.2)
			draw_line(p + Vector2(8, -2), p + Vector2(13, -8), Color("a8ff78"), 2.2)
		"rock":
			draw_rect(Rect2(p - Vector2(10, 9), Vector2(20, 18)), col, true)
			draw_rect(Rect2(p - Vector2(10, 9), Vector2(20, 18)), Color("ffd580"), false, 1.8)
		"energy":
			draw_circle(p, 11.0, Color(0.45, 1.0, 0.55, 0.35))
			draw_circle(p, 7.5, Color("a8ff78"))
			draw_circle(p, 3.5, Color.WHITE)
		"crystal":
			var cpts := PackedVector2Array([p + Vector2(0, -12), p + Vector2(9, 0), p + Vector2(0, 11), p + Vector2(-9, 0)])
			draw_colored_polygon(cpts, Color("65e8ff"))
			draw_polyline(cpts + PackedVector2Array([cpts[0]]), Color.WHITE, 1.5)
		"anaerobic":
			var lpts := PackedVector2Array([p + Vector2(-9, -8), p + Vector2(9, -8), p + Vector2(5, 10), p + Vector2(-5, 10)])
			draw_colored_polygon(lpts, Color("8ea8c2"))
			draw_line(p + Vector2(-6, -4), p + Vector2(6, 4), Color("5ce1ff"), 2.0)
		_:
			draw_circle(p, 8.5, col)
			draw_rect(Rect2(p + Vector2(-5, -5), Vector2(10, 4)), Color("d8f0ff"), true)
	if str(c.state) in ["fight", "sabotage"]:
		draw_circle(p + Vector2(8, -4), 3.0, Color("ffd54f"))
	elif str(c.state) == "repair":
		draw_circle(p + Vector2(8, 4), 2.8, Color("65e8ff"))


func _draw_procedural_weapon_mount(pos: Vector2, w: Dictionary) -> void:
	var pwr := bool(w.powered)
	var base_c := Color("4f6278") if pwr else Color("2c343e")
	var wtype := str(w.bp.get("type", "LASER"))
	var glow_c: Color = w.bp.get("color", Color("ff9f43"))
	var ratio := clampf(float(w.charge) / maxf(0.1, float(w.cooldown)), 0.0, 1.0) if pwr else 0.0
	draw_rect(Rect2(pos - Vector2(12, 6), Vector2(24, 12)), base_c, true)
	draw_rect(Rect2(pos - Vector2(12, 6), Vector2(24, 12)), Color("94adc4"), false, 1.4)
	if wtype == "BEAM":
		draw_rect(Rect2(pos + Vector2(4, -3), Vector2(11, 6)), glow_c if pwr else Color("55606e"), true)
	elif wtype == "MISSILES":
		draw_circle(pos + Vector2(7, 0), 4.5, Color("ffd54f") if pwr else Color("55606e"))
	else:
		draw_rect(Rect2(pos + Vector2(6, -2.5), Vector2(10, 5)), Color("c8d8e8") if pwr else Color("55606e"), true)
	if ratio > 0.05:
		draw_rect(Rect2(pos + Vector2(-10, -2), Vector2(16.0 * ratio, 4)), glow_c, true)


func _draw_procedural_drone(dp: Vector2, ang: float, dtype: String) -> void:
	var col := Color("66e0ff") if dtype == "DEFENSE" else (Color("7eff8b") if dtype == "SHIELD" else Color("ff9f43"))
	var pts := PackedVector2Array([
		dp + Vector2(11, 0).rotated(ang),
		dp + Vector2(-8, -7).rotated(ang),
		dp + Vector2(-4, 0).rotated(ang),
		dp + Vector2(-8, 7).rotated(ang),
	])
	draw_colored_polygon(pts, col)
	draw_polyline(pts + PackedVector2Array([pts[0]]), Color.WHITE, 1.5)


func _draw_ellipse_glow(center: Vector2, rx: float, ry: float, col: Color) -> void:
	var pts := PackedVector2Array()
	var segs := 44
	for i in range(segs + 1):
		var a := float(i) / float(segs) * TAU
		pts.append(center + Vector2(cos(a) * rx, sin(a) * ry))
	draw_colored_polygon(pts, col)
	draw_polyline(pts, Color(col.r, col.g, col.b, minf(0.9, col.a * 3.2)), 2.5)
