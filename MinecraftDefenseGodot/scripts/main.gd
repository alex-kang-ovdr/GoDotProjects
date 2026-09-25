extends Node2D

## Minecraft Defense: Turret Foundry
## A deliberately compact, code-driven Godot prototype. The board, HUD, and
## block art are drawn procedurally so the project has no external assets.

const GRID_SIZE := Vector2i(16, 10)
const TILE_SIZE := 48.0
const BOARD_ORIGIN := Vector2(40.0, 86.0)
const BOARD_RECT := Rect2(BOARD_ORIGIN, Vector2(GRID_SIZE.x * TILE_SIZE, GRID_SIZE.y * TILE_SIZE))
const PANEL_RECT := Rect2(842.0, 36.0, 398.0, 648.0)
const BASE_CELL := Vector2i(1, 5)

const PALETTE := {
	"sky": Color("#101923"),
	"panel": Color("#182532"),
	"panel_light": Color("#223746"),
	"ink": Color("#e9f2e8"),
	"muted": Color("#9fb3af"),
	"grass": Color("#293f34"),
	"grass_alt": Color("#304b3a"),
	"dirt": Color("#73513b"),
	"stone": Color("#6f7d7e"),
	"stone_dark": Color("#48595c"),
	"wood": Color("#bd7b3b"),
	"copper": Color("#d39c45"),
	"red": Color("#dc5b57"),
	"green": Color("#75c05e"),
	"blue": Color("#54b7d6"),
	"purple": Color("#aa83dc"),
	"gold": Color("#f0cc62"),
}

const BLUEPRINTS := {
	"arrow": {
		"name": "ARROW TURRET",
		"short": "1",
		"cost": {"wood": 35, "stone": 10, "iron": 0},
		"damage": 14.0,
		"range": 190.0,
		"cooldown": 0.72,
		"color": Color("#d39c45"),
		"help": "Fast, reliable single-target fire.",
	},
	"cannon": {
		"name": "REDSTONE CANNON",
		"short": "2",
		"cost": {"wood": 50, "stone": 30, "iron": 10},
		"damage": 44.0,
		"range": 220.0,
		"cooldown": 1.55,
		"color": Color("#dc5b57"),
		"help": "Heavy splash projectile. Hits nearby mobs.",
	},
	"frost": {
		"name": "FROST LANTERN",
		"short": "3",
		"cost": {"wood": 25, "stone": 40, "iron": 5},
		"damage": 9.0,
		"range": 155.0,
		"cooldown": 0.46,
		"color": Color("#54b7d6"),
		"help": "Slows a target so every tower can catch up.",
	},
	"wall": {
		"name": "COBBLE BARRIER",
		"short": "4",
		"cost": {"wood": 15, "stone": 20, "iron": 0},
		"hp": 180.0,
		"color": Color("#6f7d7e"),
		"help": "Blocks a lane. Sell for half the materials.",
	},
}

var font: Font
var structures: Dictionary = {}
var enemies: Array[Dictionary] = []
var projectiles: Array[Dictionary] = []
var particles: Array[Dictionary] = []

var resources := {"wood": 150, "stone": 100, "iron": 30}
var selected_blueprint := "arrow"
var selected_cell := Vector2i(-1, -1)
var hover_cell := Vector2i(-1, -1)
var mouse_position := Vector2.ZERO
var message := "Place your first turret, then press SPACE to launch wave 1."
var message_time := 8.0

var wave := 1
var wave_active := false
var wave_time := 0.0
var intermission := 6.0
var spawn_timer := 0.0
var spawned_this_wave := 0
var enemies_to_spawn := 0
var lives := 10
var score := 0
var game_over := false
var victory := false

func _ready() -> void:
	font = ThemeDB.fallback_font
	set_process(true)
	queue_redraw()

func _process(delta: float) -> void:
	if not game_over and not victory:
		_update_wave(delta)
		_update_enemies(delta)
		_update_turrets(delta)
		_update_projectiles(delta)
	_update_particles(delta)
	if message_time > 0.0:
		message_time -= delta
	queue_redraw()

func _input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		mouse_position = event.position
		hover_cell = _world_to_cell(mouse_position)
		queue_redraw()
		return
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_1:
			_select_blueprint("arrow")
		elif event.keycode == KEY_2:
			_select_blueprint("cannon")
		elif event.keycode == KEY_3:
			_select_blueprint("frost")
		elif event.keycode == KEY_4:
			_select_blueprint("wall")
		elif event.keycode == KEY_SPACE:
			_start_wave()
		elif event.keycode == KEY_ESCAPE:
			selected_cell = Vector2i(-1, -1)
			_set_message("Selection cleared. Choose a blueprint or click a block.")
		elif event.keycode == KEY_R and (game_over or victory):
			_reset_game()
		return
	if event is InputEventMouseButton and event.pressed:
		mouse_position = event.position
		if event.button_index == MOUSE_BUTTON_LEFT:
			_handle_left_click(event.position)
		elif event.button_index == MOUSE_BUTTON_RIGHT:
			_handle_right_click(event.position)

func _handle_left_click(position: Vector2) -> void:
	if game_over or victory:
		return
	if PANEL_RECT.has_point(position):
		_handle_panel_click(position)
		return
	var cell := _world_to_cell(position)
	if not _is_valid_cell(cell):
		return
	if structures.has(cell):
		selected_cell = cell
		_set_message("Selected %s. Use U to upgrade or click SELL." % structures[cell].name)
		return
	if _can_place(cell):
		_place_structure(cell, selected_blueprint)

func _handle_right_click(position: Vector2) -> void:
	var cell := _world_to_cell(position)
	if structures.has(cell):
		_sell_structure(cell)

func _handle_panel_click(position: Vector2) -> void:
	for blueprint_id in BLUEPRINTS.keys():
		var rect := _blueprint_rect(blueprint_id)
		if rect.has_point(position):
			_select_blueprint(blueprint_id)
			return
	if Rect2(PANEL_RECT.position + Vector2(24, 472), Vector2(165, 42)).has_point(position):
		_upgrade_selected()
		return
	if Rect2(PANEL_RECT.position + Vector2(207, 472), Vector2(165, 42)).has_point(position):
		if selected_cell != Vector2i(-1, -1):
			_sell_structure(selected_cell)
		return
	if Rect2(PANEL_RECT.position + Vector2(24, 526), Vector2(348, 46)).has_point(position):
		_start_wave()

func _select_blueprint(id: String) -> void:
	if not BLUEPRINTS.has(id):
		return
	selected_blueprint = id
	selected_cell = Vector2i(-1, -1)
	_set_message("Selected %s — click an empty grid tile to build." % BLUEPRINTS[id].name)

func _place_structure(cell: Vector2i, blueprint_id: String) -> void:
	var blueprint: Dictionary = BLUEPRINTS[blueprint_id]
	var cost: Dictionary = blueprint.cost
	if not _can_afford(cost):
		_set_message("Not enough materials. Mine more between waves.")
		return
	for material in cost.keys():
		resources[material] -= cost[material]
	var structure := {
		"type": blueprint_id,
		"name": blueprint.name,
		"level": 1,
		"hp": float(blueprint.get("hp", 100.0)),
		"max_hp": float(blueprint.get("hp", 100.0)),
		"cooldown": 0.0,
	}
	structures[cell] = structure
	selected_cell = cell
	_add_particles(_cell_center(cell), blueprint.color, 8)
	_set_message("Built %s. Select it again to inspect or upgrade." % blueprint.name)

func _can_place(cell: Vector2i) -> bool:
	if not _is_valid_cell(cell) or structures.has(cell):
		return false
	if cell.x <= 1:
		_set_message("The left two columns are HQ ground. Keep them clear.")
		return false
	return true

func _can_afford(cost: Dictionary) -> bool:
	for material in cost.keys():
		if resources[material] < cost[material]:
			return false
	return true

func _sell_structure(cell: Vector2i) -> void:
	if not structures.has(cell):
		return
	var structure: Dictionary = structures[cell]
	var blueprint: Dictionary = BLUEPRINTS[structure.type]
	for material in blueprint.cost.keys():
		resources[material] += int(blueprint.cost[material] * 0.5)
	_add_particles(_cell_center(cell), blueprint.color, 6)
	structures.erase(cell)
	selected_cell = Vector2i(-1, -1)
	_set_message("Sold %s for half its materials." % blueprint.name)

func _upgrade_selected() -> void:
	if not structures.has(selected_cell):
		_set_message("Select a turret or barrier first.")
		return
	var structure: Dictionary = structures[selected_cell]
	if structure.type == "wall":
		if resources.stone < 18:
			_set_message("A barrier upgrade costs 18 stone.")
			return
		resources.stone -= 18
		structure.max_hp = minf(structure.max_hp + 80.0, structure.max_hp * 1.45)
		structure.hp = structure.max_hp
		_add_particles(_cell_center(selected_cell), PALETTE.gold, 10)
		_set_message("Reinforced the cobble barrier to %.0f HP." % structure.max_hp)
	else:
		var cost := {"wood": 20 * structure.level, "stone": 15 * structure.level, "iron": 5 * structure.level}
		if not _can_afford(cost):
			_set_message("Upgrade needs %dW / %dS / %dI." % [cost.wood, cost.stone, cost.iron])
			return
		for material in cost.keys():
			resources[material] -= cost[material]
		structure.level += 1
		structure.max_hp += 30.0
		structure.hp = structure.max_hp
	_add_particles(_cell_center(selected_cell), PALETTE.gold, 10)
	_set_message("Upgraded %s to level %d." % [structure.name, structure.level])

func _start_wave() -> void:
	if wave_active or game_over or victory:
		return
	wave_active = true
	intermission = 0.0
	spawned_this_wave = 0
	enemies_to_spawn = 4 + wave * 2
	spawn_timer = 0.1
	_set_message("Wave %d incoming — protect the beacon!" % wave)

func _update_wave(delta: float) -> void:
	if not wave_active:
		intermission = maxf(0.0, intermission - delta)
		if intermission <= 0.0:
			_start_wave()
		return
	spawn_timer -= delta
	if spawned_this_wave < enemies_to_spawn and spawn_timer <= 0.0:
		_spawn_enemy()
		spawned_this_wave += 1
		spawn_timer = maxf(0.34, 1.18 - wave * 0.045)
	if spawned_this_wave >= enemies_to_spawn and enemies.is_empty():
		wave_active = false
		wave += 1
		intermission = 8.0
		resources.wood += 22 + wave * 3
		resources.stone += 16 + wave * 2
		resources.iron += 5
		_set_message("Wave cleared! Salvage collected. Next wave in %.0fs." % intermission)
		if wave > 8:
			victory = true

func _spawn_enemy() -> void:
	var lane := [2, 4, 6, 8][randi() % 4]
	var brute := wave >= 3 and randi() % 5 == 0
	var max_hp := float(75 + wave * 18) * (1.8 if brute else 1.0)
	var enemy := {
		"pos": _cell_center(Vector2i(GRID_SIZE.x - 1, lane)),
		"hp": max_hp,
		"max_hp": max_hp,
		"speed": (25.0 + wave * 2.0) * (0.72 if brute else 1.0),
		"lane": lane,
		"attack_timer": 0.0,
		"slow_timer": 0.0,
		"slow_factor": 1.0,
		"brute": brute,
		"flash": 0.0,
	}
	enemies.append(enemy)

func _update_enemies(delta: float) -> void:
	var defeated: Array[Dictionary] = []
	for enemy in enemies:
		enemy.flash = maxf(0.0, enemy.flash - delta)
		enemy.slow_timer = maxf(0.0, enemy.slow_timer - delta)
		enemy.attack_timer = maxf(0.0, enemy.attack_timer - delta)
		var cell := _world_to_cell(enemy.pos)
		var next_cell := cell + Vector2i(-1, 0)
		var blocking_wall := structures.get(next_cell, null)
		if blocking_wall != null and blocking_wall.type == "wall":
			if enemy.attack_timer <= 0.0:
				blocking_wall.hp -= 12.0 + wave * 1.6
				enemy.attack_timer = 0.58
				_add_particles(_cell_center(next_cell), PALETTE.red, 2)
				if blocking_wall.hp <= 0.0:
					structures.erase(next_cell)
					_set_message("A cobble barrier broke! Reinforce the lane.")
			continue
		var speed_multiplier := enemy.slow_factor if enemy.slow_timer > 0.0 else 1.0
		enemy.pos.x -= enemy.speed * speed_multiplier * delta
		if enemy.pos.x <= BOARD_ORIGIN.x + TILE_SIZE * 1.35:
			defeated.append(enemy)
			lives -= 1
			_add_particles(enemy.pos, PALETTE.red, 12)
			_set_message("A mob reached the beacon! %d hearts remain." % lives)
			if lives <= 0:
				game_over = true
	for enemy in defeated:
		enemies.erase(enemy)

func _update_turrets(delta: float) -> void:
	for cell in structures.keys():
		var structure: Dictionary = structures[cell]
		if structure.type == "wall":
			continue
		structure.cooldown = maxf(0.0, structure.cooldown - delta)
		if structure.cooldown > 0.0:
			continue
		var blueprint: Dictionary = BLUEPRINTS[structure.type]
		var target := _find_target(_cell_center(cell), float(blueprint.range) + structure.level * 12.0)
		if target == null:
			continue
		var damage := float(blueprint.damage) * (1.0 + (structure.level - 1) * 0.32)
		projectiles.append({
			"pos": _cell_center(cell),
			"target": target,
			"damage": damage,
			"type": structure.type,
			"color": blueprint.color,
			"speed": 480.0 if structure.type != "cannon" else 300.0,
		})
		structure.cooldown = float(blueprint.cooldown) / (1.0 + (structure.level - 1) * 0.14)

func _find_target(origin: Vector2, radius: float) -> Variant:
	var best: Variant = null
	var best_distance := INF
	for enemy in enemies:
		var distance := origin.distance_to(enemy.pos)
		if distance <= radius and enemy.pos.x < best_distance:
			best = enemy
			best_distance = enemy.pos.x
	return best

func _update_projectiles(delta: float) -> void:
	var spent: Array[Dictionary] = []
	for projectile in projectiles:
		var target: Dictionary = projectile.target
		if not enemies.has(target):
			spent.append(projectile)
			continue
		var direction := target.pos - projectile.pos
		var step := float(projectile.speed) * delta
		if direction.length() <= step + 3.0:
			projectile.pos = target.pos
			_apply_hit(target, projectile)
			spent.append(projectile)
		else:
			projectile.pos += direction.normalized() * step
	for projectile in spent:
		projectiles.erase(projectile)

func _apply_hit(target: Dictionary, projectile: Dictionary) -> void:
	var damage: float = projectile.damage
	if projectile.type == "cannon":
		for enemy in enemies:
			if enemy.pos.distance_to(target.pos) <= 58.0:
				enemy.hp -= damage * 0.45
				enemy.flash = 0.15
	else:
		target.hp -= damage
	if projectile.type == "frost":
		target.slow_timer = 1.8
		target.slow_factor = 0.42
	target.flash = 0.15
	_add_particles(target.pos, projectile.color, 4)
	if target.hp <= 0.0:
		var bounty := 8 + wave * 2
		resources.iron += 1 if target.brute else 0
		resources.wood += bounty / 2
		resources.stone += bounty / 3
		score += bounty
		enemies.erase(target)
		_add_particles(target.pos, PALETTE.gold, 10)

func _update_particles(delta: float) -> void:
	var finished: Array[Dictionary] = []
	for particle in particles:
		particle.life -= delta
		particle.pos += particle.velocity * delta
		if particle.life <= 0.0:
			finished.append(particle)
	for particle in finished:
		particles.erase(particle)

func _add_particles(position: Vector2, color: Color, amount: int) -> void:
	for index in amount:
		particles.append({
			"pos": position,
			"velocity": Vector2(randf_range(-48.0, 48.0), randf_range(-64.0, 12.0)),
			"life": randf_range(0.28, 0.65),
			"color": color,
		})

func _reset_game() -> void:
	structures.clear()
	enemies.clear()
	projectiles.clear()
	particles.clear()
	resources = {"wood": 150, "stone": 100, "iron": 30}
	selected_blueprint = "arrow"
	selected_cell = Vector2i(-1, -1)
	wave = 1
	wave_active = false
	intermission = 5.0
	spawned_this_wave = 0
	enemies_to_spawn = 0
	lives = 10
	score = 0
	game_over = false
	victory = false
	_set_message("Fresh world generated. Build a defense, then press SPACE.")

func _set_message(text: String) -> void:
	message = text
	message_time = 5.0

func _is_valid_cell(cell: Vector2i) -> bool:
	return cell.x >= 0 and cell.x < GRID_SIZE.x and cell.y >= 0 and cell.y < GRID_SIZE.y

func _world_to_cell(world: Vector2) -> Vector2i:
	return Vector2i(floori((world.x - BOARD_ORIGIN.x) / TILE_SIZE), floori((world.y - BOARD_ORIGIN.y) / TILE_SIZE))

func _cell_center(cell: Vector2i) -> Vector2:
	return BOARD_ORIGIN + Vector2(cell.x * TILE_SIZE + TILE_SIZE * 0.5, cell.y * TILE_SIZE + TILE_SIZE * 0.5)

func _blueprint_rect(id: String) -> Rect2:
	var index := BLUEPRINTS.keys().find(id)
	return Rect2(PANEL_RECT.position + Vector2(24 + (index % 2) * 183, 132 + (index / 2) * 76), Vector2(168, 64))

func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, Vector2(1280, 720)), PALETTE.sky)
	_draw_header()
	_draw_board()
	_draw_panel()
	_draw_entities()
	_draw_particles()
	if game_over or victory:
		_draw_end_card()

func _draw_header() -> void:
	draw_rect(Rect2(0, 0, 1280, 68), PALETTE.panel)
	draw_line(Vector2(0, 67), Vector2(1280, 67), PALETTE.panel_light, 2.0)
	_draw_text(Vector2(40, 30), "MINECRAFT DEFENSE", 22, PALETTE.ink)
	_draw_text(Vector2(40, 52), "TURRET FOUNDRY  //  BLOCK BY BLOCK", 11, PALETTE.muted)
	var status := "BUILD PHASE" if not wave_active else "WAVE %02d" % wave
	var status_color := PALETTE.gold if not wave_active else PALETTE.red
	_draw_text(Vector2(620, 38), status, 18, status_color)
	_draw_text(Vector2(790, 39), "SCORE %05d" % score, 13, PALETTE.muted)

func _draw_board() -> void:
	draw_rect(Rect2(BOARD_ORIGIN - Vector2(10, 10), BOARD_RECT.size + Vector2(20, 20)), Color("#0a1118"))
	draw_rect(BOARD_RECT, PALETTE.grass)
	for y in GRID_SIZE.y:
		for x in GRID_SIZE.x:
			var cell := Vector2i(x, y)
			var tile_rect := Rect2(BOARD_ORIGIN + Vector2(x, y) * TILE_SIZE, Vector2(TILE_SIZE - 1, TILE_SIZE - 1))
			var tile_color := PALETTE.grass if (x + y) % 2 == 0 else PALETTE.grass_alt
			if x <= 1:
				tile_color = Color("#354c43")
			draw_rect(tile_rect, tile_color)
			_draw_pixel_grass(tile_rect, x, y)
			if cell == hover_cell and _is_valid_cell(cell):
				draw_rect(tile_rect, Color(0.9, 0.95, 0.7, 0.18))
				draw_rect(tile_rect, PALETTE.gold, false, 2.0)
			if cell == selected_cell:
				draw_rect(tile_rect.grow(-3), PALETTE.blue, false, 3.0)
	# Lane markers point toward the beacon at the left.
	for lane in [2, 4, 6, 8]:
		var y := BOARD_ORIGIN.y + lane * TILE_SIZE + TILE_SIZE * 0.5
		draw_line(Vector2(BOARD_ORIGIN.x + 2 * TILE_SIZE, y), Vector2(BOARD_ORIGIN.x + GRID_SIZE.x * TILE_SIZE - 3, y), Color(0.6, 0.8, 0.65, 0.12), 1.0)
	_draw_beacon()
	_draw_text(BOARD_ORIGIN + Vector2(6, -18), "BUILD GRID  //  LEFT CLICK PLACE / SELECT  //  RIGHT CLICK SELL", 11, PALETTE.muted)

func _draw_pixel_grass(tile_rect: Rect2, x: int, y: int) -> void:
	var accent := Color(0.5, 0.75, 0.45, 0.24) if (x * 7 + y * 11) % 5 == 0 else Color(0.1, 0.2, 0.14, 0.18)
	draw_rect(Rect2(tile_rect.position + Vector2(7 + (x * 3) % 15, 8 + (y * 5) % 18), Vector2(3, 3)), accent)
	draw_rect(Rect2(tile_rect.position + Vector2(30, 31), Vector2(2, 2)), accent)

func _draw_beacon() -> void:
	var rect := Rect2(_cell_center(BASE_CELL) - Vector2(16, 19), Vector2(32, 38))
	draw_rect(rect, Color("#294f62"))
	draw_rect(Rect2(rect.position + Vector2(5, 6), Vector2(22, 25)), PALETTE.blue)
	draw_rect(Rect2(rect.position + Vector2(10, 11), Vector2(12, 15)), Color("#b9f0e5"))
	draw_rect(Rect2(rect.position + Vector2(12, 14), Vector2(8, 9)), Color("#4e98b2"))
	_draw_text(rect.position + Vector2(-4, 52), "HQ", 10, PALETTE.blue)

func _draw_panel() -> void:
	draw_rect(PANEL_RECT, PALETTE.panel)
	draw_rect(PANEL_RECT, PALETTE.panel_light, false, 2.0)
	_draw_text(PANEL_RECT.position + Vector2(24, 34), "WORKBENCH", 20, PALETTE.ink)
	_draw_text(PANEL_RECT.position + Vector2(24, 55), "Choose a block, then place it on the grid.", 12, PALETTE.muted)
	_draw_material(PANEL_RECT.position + Vector2(24, 78), "WOOD", resources.wood, PALETTE.wood)
	_draw_material(PANEL_RECT.position + Vector2(136, 78), "STONE", resources.stone, PALETTE.stone)
	_draw_material(PANEL_RECT.position + Vector2(264, 78), "IRON", resources.iron, PALETTE.copper)
	_draw_text(PANEL_RECT.position + Vector2(24, 119), "BLUEPRINTS", 11, PALETTE.muted)
	for id in BLUEPRINTS.keys():
		_draw_blueprint_button(id)
	var selected_text := "NONE"
	if structures.has(selected_cell):
		var current: Dictionary = structures[selected_cell]
		selected_text = "%s  LV.%d" % [current.name, current.level]
	_draw_text(PANEL_RECT.position + Vector2(24, 305), "SELECTED BLOCK", 11, PALETTE.muted)
	_draw_text(PANEL_RECT.position + Vector2(24, 328), selected_text, 15, PALETTE.ink)
	_draw_text(PANEL_RECT.position + Vector2(24, 349), _selected_help(), 11, PALETTE.muted)
	_draw_button(Rect2(PANEL_RECT.position + Vector2(24, 374), Vector2(348, 78)), "UPGRADE", "U  //  TURRETS: 20W + 15S + 5I per level", PALETTE.gold)
	_draw_button(Rect2(PANEL_RECT.position + Vector2(24, 472), Vector2(165, 42)), "UPGRADE", "U", PALETTE.gold)
	_draw_button(Rect2(PANEL_RECT.position + Vector2(207, 472), Vector2(165, 42)), "SELL", "RMB  //  50% refund", PALETTE.red)
	var wave_label := "LAUNCH WAVE %d" % wave if not wave_active else "WAVE %d IN PROGRESS" % wave
	_draw_button(Rect2(PANEL_RECT.position + Vector2(24, 526), Vector2(348, 46)), wave_label, "SPACE", PALETTE.green if not wave_active else PALETTE.muted)
	_draw_text(PANEL_RECT.position + Vector2(24, 601), "BEACON HEARTS  %02d" % lives, 14, PALETTE.red)
	_draw_text(PANEL_RECT.position + Vector2(218, 601), "NEXT  %.1fs" % intermission if not wave_active else "MOBS  %02d" % enemies.size(), 13, PALETTE.muted)
	_draw_text(PANEL_RECT.position + Vector2(24, 626), "1-4 select  //  U upgrade  //  R reset after defeat", 11, PALETTE.muted)

func _draw_material(position: Vector2, label: String, amount: int, color: Color) -> void:
	draw_rect(Rect2(position, Vector2(14, 14)), color)
	draw_rect(Rect2(position + Vector2(3, 3), Vector2(8, 4)), Color(1, 1, 1, 0.25))
	_draw_text(position + Vector2(22, 12), "%s  %03d" % [label, amount], 11, PALETTE.ink)

func _draw_blueprint_button(id: String) -> void:
	var blueprint: Dictionary = BLUEPRINTS[id]
	var rect := _blueprint_rect(id)
	var active := selected_blueprint == id and selected_cell == Vector2i(-1, -1)
	var background := Color("#304855") if active else Color("#1d303b")
	draw_rect(rect, background)
	draw_rect(rect, blueprint.color if active else PALETTE.panel_light, false, 2.0)
	_draw_block_icon(rect.position + Vector2(10, 15), id, 34.0)
	_draw_text(rect.position + Vector2(55, 23), "%s  [%s]" % [blueprint.name, blueprint.short], 10, PALETTE.ink)
	var cost: Dictionary = blueprint.cost
	_draw_text(rect.position + Vector2(55, 43), "%dW  %dS  %dI" % [cost.wood, cost.stone, cost.iron], 10, blueprint.color)

func _draw_button(rect: Rect2, title: String, subtitle: String, color: Color) -> void:
	draw_rect(rect, Color("#1c2e39"))
	draw_rect(rect, color, false, 2.0)
	_draw_text(rect.position + Vector2(12, 22), title, 12, color)
	_draw_text(rect.position + Vector2(12, 38), subtitle, 10, PALETTE.muted)

func _selected_help() -> String:
	if not structures.has(selected_cell):
		return "Click a placed block to inspect it."
	var structure: Dictionary = structures[selected_cell]
	if structure.type == "wall":
		return "HP %.0f / %.0f  //  blocks the lane" % [structure.hp, structure.max_hp]
	var blueprint: Dictionary = BLUEPRINTS[structure.type]
	return "DMG %.0f  //  RANGE %.0f  //  LV.%d" % [blueprint.damage * (1.0 + (structure.level - 1) * 0.32), blueprint.range + structure.level * 12.0, structure.level]

func _draw_entities() -> void:
	for cell in structures.keys():
		var structure: Dictionary = structures[cell]
		_draw_structure(_cell_center(cell), structure)
	for enemy in enemies:
		_draw_enemy(enemy)
	for projectile in projectiles:
		draw_circle(projectile.pos, 5.0 if projectile.type != "cannon" else 8.0, projectile.color)
		draw_circle(projectile.pos, 2.0, Color.WHITE)

func _draw_structure(center: Vector2, structure: Dictionary) -> void:
	var block_rect := Rect2(center - Vector2(18, 18), Vector2(36, 36))
	var id: String = structure.type
	_draw_block_icon(center, id, 36.0)
	if id != "wall":
		var blueprint: Dictionary = BLUEPRINTS[id]
		var direction := Vector2.RIGHT
		if enemies.size() > 0:
			var target: Variant = _find_target(center, float(blueprint.range) + structure.level * 12.0)
			if target != null:
				direction = center.direction_to(target.pos)
		var muzzle := center + direction * 17.0
		draw_line(center + direction * 4.0, muzzle, PALETTE.ink, 5.0)
		draw_circle(muzzle, 4.0, blueprint.color)
		_draw_text(center + Vector2(-6, 30), "L%d" % structure.level, 9, PALETTE.ink)
	else:
		var hp_ratio := clampf(structure.hp / structure.max_hp, 0.0, 1.0)
		draw_rect(Rect2(center + Vector2(-18, 21), Vector2(36, 3)), Color("#251d1d"))
		draw_rect(Rect2(center + Vector2(-18, 21), Vector2(36 * hp_ratio, 3)), PALETTE.green)

func _draw_block_icon(center: Vector2, id: String, size: float) -> void:
	var half := size * 0.5
	var rect := Rect2(center - Vector2(half, half), Vector2(size, size))
	var base := BLUEPRINTS[id].color
	if id == "wall":
		draw_rect(rect, PALETTE.stone_dark)
		draw_rect(Rect2(rect.position + Vector2(3, 3), rect.size - Vector2(6, 6)), PALETTE.stone)
		for row in 3:
			for col in 2:
				var offset := Vector2(5 + col * (size * 0.45) + (row % 2) * 3, 7 + row * (size * 0.26))
				draw_rect(Rect2(rect.position + offset, Vector2(size * 0.22, size * 0.12)), PALETTE.stone_dark)
	elif id == "frost":
		draw_rect(rect, Color("#326c86"))
		draw_rect(Rect2(rect.position + Vector2(5, 5), rect.size - Vector2(10, 10)), base)
		draw_line(center - Vector2(9, 9), center + Vector2(9, 9), PALETTE.ink, 3.0)
		draw_line(center + Vector2(9, -9), center - Vector2(9, 9), PALETTE.ink, 3.0)
	else:
		draw_rect(rect, Color(base, 0.55))
		draw_rect(Rect2(rect.position + Vector2(5, 5), rect.size - Vector2(10, 10)), base)
		draw_rect(Rect2(rect.position + Vector2(9, 9), rect.size - Vector2(18, 18)), Color("#232b31"))
		if id == "cannon":
			draw_circle(center, size * 0.23, Color("#222a2f"))
		else:
			draw_rect(Rect2(center - Vector2(4, 4), Vector2(8, 8)), PALETTE.gold)

func _draw_enemy(enemy: Dictionary) -> void:
	var center: Vector2 = enemy.pos
	var body_color := Color("#b24b4e") if enemy.brute else Color("#76a95c")
	if enemy.flash > 0.0:
		body_color = Color.WHITE
	var body := Rect2(center - Vector2(15, 16), Vector2(30, 29))
	draw_rect(body, Color("#22312a"))
	draw_rect(Rect2(body.position + Vector2(3, 3), body.size - Vector2(6, 6)), body_color)
	draw_rect(Rect2(center + Vector2(-10, -7), Vector2(6, 6)), Color("#e9f2e8"))
	draw_rect(Rect2(center + Vector2(4, -7), Vector2(6, 6)), Color("#e9f2e8"))
	draw_rect(Rect2(center + Vector2(-7, -5), Vector2(3, 3)), Color("#1b2426"))
	draw_rect(Rect2(center + Vector2(6, -5), Vector2(3, 3)), Color("#1b2426"))
	var hp_ratio := clampf(enemy.hp / enemy.max_hp, 0.0, 1.0)
	draw_rect(Rect2(center + Vector2(-17, -24), Vector2(34, 4)), Color("#251d1d"))
	draw_rect(Rect2(center + Vector2(-17, -24), Vector2(34 * hp_ratio, 4)), PALETTE.green)
	if enemy.slow_timer > 0.0:
		draw_circle(center, 22.0, Color(0.35, 0.75, 0.9, 0.24), false, 2.0)

func _draw_particles() -> void:
	for particle in particles:
		var alpha := clampf(particle.life / 0.65, 0.0, 1.0)
		draw_rect(Rect2(particle.pos - Vector2(3, 3), Vector2(6, 6)), Color(particle.color, alpha))

func _draw_end_card() -> void:
	draw_rect(Rect2(Vector2(0, 0), Vector2(1280, 720)), Color(0.02, 0.05, 0.07, 0.76))
	var card := Rect2(Vector2(350, 228), Vector2(580, 240))
	draw_rect(card, PALETTE.panel)
	draw_rect(card, PALETTE.gold if victory else PALETTE.red, false, 3.0)
	var title := "BEACON SECURED" if victory else "BEACON OVERRUN"
	var subtitle := "Eight waves cleared. Your block-foundry stands." if victory else "The mobs broke through the defenses."
	_draw_text(card.position + Vector2(42, 68), title, 30, PALETTE.gold if victory else PALETTE.red)
	_draw_text(card.position + Vector2(42, 104), subtitle, 14, PALETTE.ink)
	_draw_text(card.position + Vector2(42, 144), "FINAL SCORE  %05d" % score, 16, PALETTE.ink)
	_draw_text(card.position + Vector2(42, 184), "Press R to generate a new world.", 13, PALETTE.muted)

func _draw_text(position: Vector2, text: String, size: int, color: Color) -> void:
	draw_string(font, position, text, HORIZONTAL_ALIGNMENT_LEFT, -1.0, size, color)
