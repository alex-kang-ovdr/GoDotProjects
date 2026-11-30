extends Node3D

## Don't Starve Together (Godot 4.7.2 Restoration) 메인 컨트롤러.
## 고정 30Hz 시뮬레이션 스텝 + FollowCamera + 2.5D 빌보드 렌더러 + 원작 HUD/미니맵/스킬트리 연결.

var db: DSTDatabase
var sim: DSTWorldSim
var cam: DSTCamera
var renderer: DSTRenderer
var hud: DSTHud
var sfx_player: AudioStreamPlayer

var _sim_accum: float = 0.0
var _hud_accum: float = 0.0
var _orbit_dragging: bool = false
var _char_keys: Array = ["wilson", "willow", "wolfgang", "wendy", "wathgrithr", "wx78", "woodie", "waxwell", "wickerbottom", "webber", "winona", "wes"]
var _boss_keys: Array = ["deerclops", "bearger", "moose", "dragonfly"]
var _endgame_boss_keys: Array = ["beequeen", "klaus", "toadstool", "malbatross", "antlion", "celestial_champion", "fuelweaver", "mutated_deerclops"]
var _boss_idx: int = 0
var _endgame_idx: int = 0


func _ready() -> void:
	DSTMedia.ensure_loaded()
	db = DSTDatabase.new()
	db.load_from_path("res://data/dst_tuning.json")

	sim = DSTWorldSim.new()
	sim.init_world(db, 20261126, "wilson")

	sfx_player = AudioStreamPlayer.new()
	add_child(sfx_player)

	cam = DSTCamera.new()
	cam.configure_from_db(db.data["camera"])
	add_child(cam)
	cam.current = true

	renderer = DSTRenderer.new()
	add_child(renderer)
	renderer.setup(sim)

	hud = DSTHud.new()
	add_child(hud)
	hud.cam = cam
	hud.setup(sim, Callable(self, "_on_hud_action"))
	cam.update_camera(1.0, sim.player_pos)


func _play_sfx(key: String) -> void:
	if sfx_player == null:
		return
	var stream: AudioStreamWAV = DSTMedia.get_sfx(key)
	if stream != null:
		sfx_player.stream = stream
		sfx_player.play()


func _process(dt: float) -> void:
	var move_vec: Vector2 = _read_camera_relative_move()
	if move_vec.length_squared() > 0.001:
		sim.click_target.clear()
	else:
		var ck: Dictionary = sim.resolve_click_move_vector()
		move_vec = ck["move"]
		var ev: String = str(ck["event"])
		if ev != "":
			_play_sfx(ev)
	_sim_accum += min(dt, 0.1)
	var fixed_step: float = 1.0 / 30.0 # 원작 30 FPS 시뮬레이션 틱
	if sim.hit_stop_timer > 0.0:
		sim.hit_stop_timer = max(0.0, sim.hit_stop_timer - dt)
		_sim_accum = min(_sim_accum, fixed_step)
	else:
		while _sim_accum >= fixed_step:
			_sim_accum -= fixed_step
			sim.step(fixed_step, move_vec)

	# REA CameraShake 이벤트 소비 (보스 강타 / 치명타 / 순간이동 흔들림)
	for sh_ev in sim.consume_camera_shakes():
		cam.shake(
			str(sh_ev.get("mode", "FULL")),
			float(sh_ev.get("duration", 0.35)),
			float(sh_ev.get("speed", 0.03)),
			float(sh_ev.get("scale", 0.40))
		)

	if not cam.current:
		cam.make_current()
	cam.update_camera(dt, sim.player_pos)
	renderer.sync_visuals(dt)
	hud.update_postprocess(dt, renderer.consume_impact_pulse())

	_hud_accum += dt
	if _hud_accum >= 0.1:
		_hud_accum = 0.0
		hud.refresh()


func _read_camera_relative_move() -> Vector2:
	var raw: Vector2 = Vector2.ZERO
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
		raw.y += 1.0
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
		raw.y -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		raw.x += 1.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		raw.x -= 1.0
	if raw.length_squared() < 0.001:
		return Vector2.ZERO
	var basis: Dictionary = cam.get_planar_basis()
	return (basis["forward"] * raw.y + basis["right"] * raw.x).normalized()


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var k: Key = event.keycode
		if k == KEY_Q:
			cam.rotate_step(-45.0)
		elif k == KEY_E:
			cam.rotate_step(45.0)
		elif k == KEY_SPACE:
			if sim.interact_nearest():
				_play_sfx("gather")
			hud.refresh()
		elif k == KEY_F:
			sim.player_attack_nearest()
			_play_sfx("attack")
			hud.refresh()
		elif k == KEY_B:
			_on_hud_action("toggle_boat", "")
		elif k == KEY_K:
			_on_hud_action("toggle_skills", "")
		elif k == KEY_V:
			_on_hud_action("toggle_cook", "")
		elif k == KEY_C:
			_on_hud_action("toggle_shard", "")
		elif k == KEY_P:
			_on_hud_action("toggle_ally", "")
		elif k == KEY_M:
			_on_hud_action("toggle_minimap", "")
		elif k == KEY_G:
			_on_hud_action("transmute", "")
		elif k == KEY_H:
			if sim.blink_with_orangestaff():
				renderer.spawn_vfx_burst(sim.player_pos, "spark", 12)
				renderer.spawn_reveal_ring(sim.player_pos, Color(1.0, 0.68, 0.22, 0.9), 3.4, 0.45)
				_play_sfx("magic")
				hud.refresh()
		elif k == KEY_R:
			_on_hud_action("char_skill", "")
		elif k == KEY_TAB:
			_on_hud_action("cycle_view", "")
		elif k == KEY_Z or k == KEY_PAGEUP:
			cam.adjust_pitch(8.0)
			hud.refresh()
		elif k == KEY_X or k == KEY_PAGEDOWN:
			cam.adjust_pitch(-8.0)
			hud.refresh()
		elif k == KEY_EQUAL or k == KEY_KP_ADD:
			cam.zoom_in()
			hud.refresh()
		elif k == KEY_MINUS or k == KEY_KP_SUBTRACT:
			cam.zoom_out()
			hud.refresh()
		elif k == KEY_1:
			if sim.eat_food("berries"): _play_sfx("eat")
			hud.refresh()
		elif k == KEY_2:
			if sim.eat_food("carrot"): _play_sfx("eat")
			hud.refresh()
		elif k == KEY_3:
			if sim.eat_food("meatballs"): _play_sfx("eat")
			hud.refresh()
		elif k == KEY_4:
			if sim.eat_food("perogies"): _play_sfx("eat")
			hud.refresh()
		elif k == KEY_T:
			_on_hud_action("toggle_speed", "")
		elif k == KEY_F5:
			_on_hud_action("save_world", "")
		elif k == KEY_F9:
			_on_hud_action("load_world", "")
	elif event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_RIGHT or event.button_index == MOUSE_BUTTON_MIDDLE:
			_orbit_dragging = event.pressed
		elif event.pressed:
			if event.button_index == MOUSE_BUTTON_LEFT:
				var hit: Dictionary = cam.screen_to_ground_xz(event.position)
				if bool(hit.get("ok", false)):
					sim.set_click_target(hit["pos"])
			elif event.button_index == MOUSE_BUTTON_WHEEL_UP:
				cam.zoom_in()
				hud.refresh()
			elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
				cam.zoom_out()
				hud.refresh()
	elif event is InputEventMouseMotion and _orbit_dragging:
		cam.orbit_drag(event.relative)


func _on_hud_action(action: String, arg: String) -> void:
	match action:
		"craft":
			if sim.craft_recipe(arg):
				_play_sfx("fire" if arg == "campfire" or arg == "torch" else "craft")
		"use_item":
			if db.foods_by_id.has(arg):
				if sim.eat_food(arg):
					_play_sfx("eat")
			elif db.data["weapons"].has(arg) or arg == "torch":
				if arg == "orangestaff" and sim.equip_hands == "orangestaff":
					if sim.blink_with_orangestaff():
						renderer.spawn_vfx_burst(sim.player_pos, "spark", 12)
						renderer.spawn_reveal_ring(sim.player_pos, Color(1.0, 0.68, 0.22, 0.9), 3.4, 0.45)
						_play_sfx("magic")
				else:
					sim.equip_hands = arg
					sim.push_log("장착: %s" % arg)
					_play_sfx("ui_click")
			elif db.data["armors"].has(arg):
				sim.equip_armor(arg)
				sim.push_log("장비 착용: %s" % arg)
				_play_sfx("ui_click")
			elif arg == "panflute":
				if sim.use_panflute():
					renderer.spawn_reveal_ring(sim.player_pos, Color(0.55, 0.98, 0.68, 0.92), 6.5, 0.65)
					_play_sfx("magic")
		"cook_meatballs":
			if int(sim.inventory.get("egg", 0)) > 0 and int(sim.inventory.get("meat", 0)) > 0 and int(sim.inventory.get("carrot", 0)) > 0 and int(sim.inventory.get("berries", 0)) > 0:
				sim.cook_in_pot(["egg", "meat", "carrot", "berries"])
				_play_sfx("eat")
			elif int(sim.inventory.get("meat", 0)) > 0 and int(sim.inventory.get("berries", 0)) >= 3:
				sim.cook_in_pot(["meat", "berries", "berries", "berries"])
				_play_sfx("eat")
			else:
				sim.push_log("요리 재료 부족 (고기+베리3 또는 알+고기+당근+베리 필요)")
		"cycle_char":
			var idx: int = (_char_keys.find(sim.character_id) + 1) % _char_keys.size()
			sim.select_character(str(_char_keys[idx]))
			_play_sfx("ui_click")
		"toggle_boat":
			if sim.toggle_boat():
				_play_sfx("ui_click")
		"toggle_skills":
			hud.toggle_skill_panel()
			_play_sfx("ui_click")
		"toggle_cook":
			hud.toggle_cook_panel()
			_play_sfx("ui_click")
		"toggle_shard":
			sim.toggle_shard()
			hud.trigger_zoomblur(0.75)
			renderer.spawn_reveal_ring(sim.player_pos, Color(0.78, 0.42, 0.98, 0.9), 4.2, 0.55)
			_play_sfx("magic")
		"toggle_ally":
			sim.toggle_coop_ally()
			_play_sfx("ui_click")
		"toggle_moon":
			if sim.get_biome_at(sim.player_pos) == "moon_island":
				sim.player_pos = Vector2.ZERO
				sim.push_log("본토 거점으로 복귀했습니다.")
			else:
				sim.player_pos = Vector2(34.0, -26.0)
				sim.push_log("달섬으로 이동했습니다 (달 계몽 모드 활성).")
			hud.trigger_zoomblur(0.65)
			renderer.spawn_reveal_ring(sim.player_pos, Color(0.58, 0.95, 1.0, 0.92), 4.4, 0.55)
			_play_sfx("magic")
		"play_sfx":
			_play_sfx(arg)
		"toggle_minimap":
			hud.toggle_minimap()
			_play_sfx("ui_click")
		"unlock_skill":
			if sim.unlock_skill(arg):
				_play_sfx("magic")
		"transmute":
			if sim.transmute_rocks_to_gold():
				_play_sfx("magic")
		"char_skill":
			var sr: Dictionary = sim.activate_character_skill()
			if bool(sr.get("ok", false)):
				var sk_kind: String = str(sr.get("kind", "alchemy"))
				var rcol: Color = Color(1.0, 0.85, 0.30, 0.9)
				var bkind: String = "spark"
				match sk_kind:
					"fire": rcol = Color(1.0, 0.45, 0.14, 0.92); bkind = "hit"
					"lunar": rcol = Color(0.96, 0.68, 0.95, 0.92); bkind = "lunar"
					"shock": rcol = Color(0.52, 0.95, 1.0, 0.94); bkind = "frost"
					"song": rcol = Color(1.0, 0.62, 0.32, 0.90); bkind = "hit"
					"mighty": rcol = Color(1.0, 0.78, 0.25, 0.92); bkind = "hit"
				renderer.spawn_vfx_burst(sim.player_pos, bkind, 12)
				renderer.spawn_reveal_ring(sim.player_pos, rcol, 4.0, 0.52)
				hud.trigger_zoomblur(0.48)
				_play_sfx("fire" if sk_kind == "fire" else "magic")
		"toggle_speed":
			sim.time_scale = 8.0 if sim.time_scale < 2.0 else 1.0
			sim.push_log("시간 배속: %.0f×" % sim.time_scale)
			_play_sfx("ui_click")
		"spawn_seasonal_boss":
			var bkind: String = str(_boss_keys[_boss_idx % _boss_keys.size()])
			_boss_idx += 1
			sim.spawn_creature(bkind, sim.player_pos + Vector2(9.0, 0.0))
			_play_sfx("boss_roar")
		"spawn_endgame_boss":
			var ekind: String = str(_endgame_boss_keys[_endgame_idx % _endgame_boss_keys.size()])
			_endgame_idx += 1
			sim.spawn_creature(ekind, sim.player_pos + Vector2(9.0, 0.0))
			_play_sfx("boss_roar")
		"save_world":
			if sim.save_to_disk():
				_play_sfx("ui_click")
		"load_world":
			if sim.load_from_disk():
				_play_sfx("magic")
		"spawn_deerclops":
			sim.spawn_creature("deerclops", sim.player_pos + Vector2(10.0, 0.0))
			_play_sfx("boss_roar")
		"spawn_mutated":
			sim.spawn_creature("mutated_deerclops", sim.player_pos + Vector2(10.0, 0.0))
			_play_sfx("boss_roar")
		"teleport_moon":
			sim.player_pos = Vector2(34.0, -26.0)
			sim.push_log("달섬으로 이동했습니다 (달 계몽 모드 활성).")
			_play_sfx("magic")
		"teleport_home":
			sim.player_pos = Vector2.ZERO
			sim.push_log("본토 거점으로 복귀했습니다.")
			_play_sfx("ui_click")
		"cycle_view":
			var vm: String = cam.cycle_view_preset()
			sim.push_log("카메라 시점 전환: %s (피치 %.0f°)" % [cam.get_view_mode_name(), cam.pitch_target])
			_play_sfx("ui_click")
		"zoom_in":
			cam.zoom_in()
		"zoom_out":
			cam.zoom_out()
	hud.refresh()
