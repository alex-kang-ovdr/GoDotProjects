extends Node2D

## Minecraft Style Defense Turret Generator
##
## A code-driven catalog of block-built turret concepts. The names and themes
## are fan-made visual prompts; all art is drawn procedurally at runtime.

const PANEL := Rect2(720.0, 32.0, 520.0, 656.0)
const PREVIEW := Rect2(40.0, 90.0, 640.0, 598.0)
const CATALOG_ORIGIN := Vector2(744.0, 394.0)
const CATALOG_CELL := Vector2(244.0, 45.0)

const COLORS := {
	"bg": Color("#0c151b"),
	"panel": Color("#17262f"),
	"panel_2": Color("#203741"),
	"ink": Color("#eef4df"),
	"muted": Color("#9dafaa"),
	"grid": Color("#2f4a44"),
	"grass": Color("#345440"),
	"grass_dark": Color("#223a31"),
	"wood": Color("#9c6437"),
	"stone": Color("#7d8985"),
	"gold": Color("#f2c85b"),
	"red": Color("#e1605b"),
	"blue": Color("#5cc6dc"),
	"green": Color("#7fce69"),
	"purple": Color("#b48be6"),
}

const TURRETS := [
	{"name": "KONOHA CHAKRA CANNON", "source": "Naruto-inspired", "shape": "orb", "colors": ["#e77a40", "#315b9a", "#f3c95b"], "weapon": "Rasengan burst", "role": "Arcane artillery", "tier": "S", "power": 96, "range": 88, "rate": 42, "description": "A spiral-energy core wrapped in orange village colors and blue chakra glass.", "tags": "chakra  ·  spiral  ·  high impact"},
	{"name": "GRAND LINE BUSTER", "source": "One Piece-inspired", "shape": "cannon", "colors": ["#e8d8ac", "#b9474d", "#253f69"], "weapon": "Haki shell", "role": "Breach cannon", "tier": "A", "power": 91, "range": 72, "rate": 31, "description": "A huge pirate-deck cannon with a hardened dark-metal muzzle.", "tags": "haki  ·  pirate  ·  splash"},
	{"name": "CAPSULE KI BLASTER", "source": "Dragon Ball-inspired", "shape": "beam", "colors": ["#f1c84d", "#51a6db", "#e5e9f0"], "weapon": "Ki beam", "role": "Beam turret", "tier": "S", "power": 98, "range": 95, "rate": 24, "description": "A compact sci-fi block with a charged beam emitter and capsule-blue plates.", "tags": "ki  ·  beam  ·  energy"},
	{"name": "MOON PRISM SENTINEL", "source": "Sailor Moon-inspired", "shape": "crystal", "colors": ["#ef8eb8", "#f4d565", "#72bde0"], "weapon": "Prism ray", "role": "Support ray", "tier": "A", "power": 74, "range": 82, "rate": 67, "description": "A pastel crystal tower that refracts a protective moonlight pulse.", "tags": "prism  ·  support  ·  pastel"},
	{"name": "RX BLOCK BEAM", "source": "Gundam-inspired", "shape": "mech", "colors": ["#e8e8df", "#c94a52", "#315a8e"], "weapon": "Beam rifle", "role": "Mobile cannon", "tier": "S", "power": 93, "range": 89, "rate": 38, "description": "A white-red-blue mobile suit turret assembled from clean military blocks.", "tags": "mecha  ·  rifle  ·  precision"},
	{"name": "NERV POSITRON NODE", "source": "Evangelion-inspired", "shape": "mech", "colors": ["#7d4b98", "#4c9b62", "#d8a83e"], "weapon": "Positron rail", "role": "Railgun", "tier": "S", "power": 99, "range": 91, "rate": 17, "description": "A long-range rail node with hazard stripes and a volatile violet reactor.", "tags": "rail  ·  reactor  ·  extreme"},
	{"name": "OMNI-DIRECTION ODM", "source": "Attack on Titan-inspired", "shape": "blade", "colors": ["#a2a5a3", "#6b7e86", "#c6783b"], "weapon": "Cable blades", "role": "Skirmisher", "tier": "B", "power": 68, "range": 62, "rate": 84, "description": "Twin blade arms and side-mounted cable reels turn this block into a fast striker.", "tags": "cables  ·  blades  ·  agile"},
	{"name": "DETROIT SMASH PYLON", "source": "My Hero Academia-inspired", "shape": "fist", "colors": ["#3b78b5", "#e7e1c7", "#4f9d65"], "weapon": "Impact fist", "role": "Knockback", "tier": "A", "power": 87, "range": 52, "rate": 29, "description": "A reinforced gauntlet block that sends a shockwave down the lane.", "tags": "impact  ·  knockback  ·  heroic"},
	{"name": "SOUL REAPER GATE", "source": "Bleach-inspired", "shape": "blade", "colors": ["#e3e4df", "#242b34", "#c43f53"], "weapon": "Crescent slash", "role": "Lane cutter", "tier": "A", "power": 83, "range": 76, "rate": 48, "description": "A black-and-white spirit gate with a red edge that cuts through clustered mobs.", "tags": "spirit  ·  slash  ·  lane"},
	{"name": "CURSED ENERGY SHRINE", "source": "Jujutsu Kaisen-inspired", "shape": "shrine", "colors": ["#3b3150", "#d25d58", "#e6c05f"], "weapon": "Domain pulse", "role": "Area control", "tier": "S", "power": 89, "range": 78, "rate": 55, "description": "A dark shrine block that expands a dangerous geometric field around itself.", "tags": "domain  ·  curse  ·  control"},
	{"name": "POKÉ BALL LAUNCHER", "source": "Pokémon-inspired", "shape": "orb", "colors": ["#e55455", "#f3f0d6", "#2d4054"], "weapon": "Capture volley", "role": "Utility", "tier": "B", "power": 61, "range": 70, "rate": 76, "description": "A cheerful red-and-white launcher that fires a bouncing utility capsule.", "tags": "capsule  ·  utility  ·  friendly"},
	{"name": "HYRULE GUARDIAN", "source": "The Legend of Zelda-inspired", "shape": "eye", "colors": ["#3f72a2", "#b24bd0", "#e2ba48"], "weapon": "Ancient laser", "role": "Sniper", "tier": "S", "power": 97, "range": 99, "rate": 20, "description": "A rotating eye turret with ancient blue plates and a purple targeting lens.", "tags": "ancient  ·  laser  ·  sniper"},
	{"name": "CHOZO ARM CANNON", "source": "Metroid-inspired", "shape": "cannon", "colors": ["#d86f39", "#476f8d", "#d7c870"], "weapon": "Charge shot", "role": "Charge cannon", "tier": "A", "power": 86, "range": 83, "rate": 36, "description": "A chunky arm-cannon silhouette that cycles from a warm charge core to a bright shot.", "tags": "charge  ·  alien  ·  explorer"},
	{"name": "HALO SENTINEL NODE", "source": "Halo-inspired", "shape": "beam", "colors": ["#d9d5ad", "#69a5b1", "#dfc75c"], "weapon": "Sentinel beam", "role": "Air defense", "tier": "A", "power": 81, "range": 94, "rate": 61, "description": "A hovering geometric node that projects a pale sentinel beam across the map.", "tags": "sentinel  ·  hover  ·  beam"},
	{"name": "APERTURE PERSONALITY", "source": "Portal-inspired", "shape": "eye", "colors": ["#e8e8e6", "#e28243", "#5eb2d1"], "weapon": "Tracking eye", "role": "Smart turret", "tier": "A", "power": 79, "range": 86, "rate": 73, "description": "A clean white test-chamber turret with a cheerful orange core and blue iris.", "tags": "science  ·  tracking  ·  clean"},
	{"name": "TF2 ENGINEER SENTRY", "source": "Team Fortress 2-inspired", "shape": "sentry", "colors": ["#b76b3d", "#6e7d81", "#b34a4b"], "weapon": "Twin miniguns", "role": "Machine gun", "tier": "A", "power": 84, "range": 73, "rate": 92, "description": "A red-metal engineer build with twin barrels, a dispenser base, and a cheerful beep.", "tags": "engineer  ·  bullets  ·  upgrade"},
	{"name": "STARLIGHT CELL", "source": "Terraria-inspired", "shape": "crystal", "colors": ["#a477e6", "#4cb7d0", "#f1db69"], "weapon": "Stardust swarm", "role": "Summoner", "tier": "S", "power": 88, "range": 79, "rate": 63, "description": "A floating purple crystal that calls tiny starlight blocks into the fight.", "tags": "stardust  ·  summon  ·  cosmic"},
	{"name": "PEASHOOTER PLANT", "source": "Plants vs. Zombies-inspired", "shape": "plant", "colors": ["#5ea652", "#8cc85d", "#c9953e"], "weapon": "Pea volley", "role": "Starter turret", "tier": "B", "power": 57, "range": 69, "rate": 96, "description": "A friendly grassy block with a springy pea launcher and broad leaf armor.", "tags": "plant  ·  starter  ·  rapid"},
	{"name": "DARTLING BLOCK GUN", "source": "Bloons-inspired", "shape": "cannon", "colors": ["#e4a53f", "#4a86c1", "#d5524e"], "weapon": "Dart storm", "role": "Rapid fire", "tier": "A", "power": 73, "range": 87, "rate": 99, "description": "A bright dartling block with a rotating barrel and arcade-style color coding.", "tags": "darts  ·  rapid  ·  arcade"},
	{"name": "TURRET MK.II", "source": "Borderlands-inspired", "shape": "sentry", "colors": ["#e2b843", "#555f66", "#d05a4f"], "weapon": "Scatter shells", "role": "Salvage gun", "tier": "B", "power": 77, "range": 65, "rate": 58, "description": "A battered wasteland sentry with asymmetrical plates and a loud scatter barrel.", "tags": "wasteland  ·  salvage  ·  scatter"},
]

var selected_index := 0
var hover_index := -1
var font: Font
var pulse := 0.0
var message := "Select a blueprint or press R to generate a random turret."
var message_time := 8.0

func _ready() -> void:
	font = ThemeDB.fallback_font
	randi()
	queue_redraw()

func _process(delta: float) -> void:
	pulse += delta
	if message_time > 0.0:
		message_time -= delta
	queue_redraw()

func _input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		hover_index = _catalog_index_at(event.position)
		queue_redraw()
		return
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_R:
			_randomize_turret()
		elif event.keycode == KEY_LEFT:
			_select_index(selected_index - 1)
		elif event.keycode == KEY_RIGHT:
			_select_index(selected_index + 1)
		elif event.keycode >= KEY_1 and event.keycode <= KEY_9:
			var number: int = event.keycode - KEY_1
			if number < TURRETS.size():
				_select_index(number)
		return
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		_handle_click(event.position)

func _handle_click(position: Vector2) -> void:
	if Rect2(744, 94, 200, 44).has_point(position):
		_randomize_turret()
		return
	if Rect2(960, 94, 120, 44).has_point(position):
		_select_index(selected_index - 1)
		return
	if Rect2(1092, 94, 120, 44).has_point(position):
		_select_index(selected_index + 1)
		return
	var clicked := _catalog_index_at(position)
	if clicked >= 0:
		_select_index(clicked)

func _randomize_turret() -> void:
	var next := randi() % TURRETS.size()
	if next == selected_index:
		next = (next + 1) % TURRETS.size()
	_select_index(next)
	message = "Generated a new block blueprint from the 20-turret catalog."
	message_time = 4.0

func _select_index(index: int) -> void:
	selected_index = posmod(index, TURRETS.size())
	message = "Blueprint loaded: %s" % TURRETS[selected_index].name
	message_time = 3.0
	queue_redraw()

func _catalog_index_at(position: Vector2) -> int:
	for index in TURRETS.size():
		if _catalog_rect(index).has_point(position):
			return index
	return -1

func _catalog_rect(index: int) -> Rect2:
	return Rect2(CATALOG_ORIGIN + Vector2(index % 2, index / 2) * CATALOG_CELL, Vector2(232, 39))

func _draw() -> void:
	draw_rect(Rect2(0, 0, 1280, 720), COLORS.bg)
	_draw_header()
	_draw_preview()
	_draw_details()
	_draw_catalog()

func _draw_header() -> void:
	draw_rect(Rect2(0, 0, 1280, 70), COLORS.panel)
	draw_line(Vector2(0, 69), Vector2(1280, 69), COLORS.panel_2, 2.0)
	_draw_text(Vector2(40, 31), "MINECRAFT STYLE", 22, COLORS.ink)
	_draw_text(Vector2(40, 53), "DEFENSE TURRET GENERATOR", 13, COLORS.gold)
	_draw_text(Vector2(734, 31), "20 FAN-MADE BLUEPRINTS  //  PROCEDURAL BLOCK ART", 11, COLORS.muted)
	_draw_text(Vector2(1030, 54), "RANDOMIZE: R", 12, COLORS.blue)

func _draw_preview() -> void:
	draw_rect(PREVIEW, COLORS.panel)
	draw_rect(PREVIEW, COLORS.panel_2, false, 2.0)
	_draw_text(PREVIEW.position + Vector2(24, 32), "BLOCK-BUILT PREVIEW", 13, COLORS.muted)
	_draw_text(PREVIEW.position + Vector2(24, 58), TURRETS[selected_index].name, 21, COLORS.ink)
	_draw_text(PREVIEW.position + Vector2(24, 79), "Inspired blueprint // not an original asset", 11, COLORS.muted)
	var floor := Rect2(PREVIEW.position + Vector2(24, 112), Vector2(PREVIEW.size.x - 48, 370))
	draw_rect(floor, COLORS.grass_dark)
	for y in 8:
		for x in 13:
			var tile := Rect2(floor.position + Vector2(x * 45.0, y * 45.0), Vector2(44, 44))
			draw_rect(tile, COLORS.grass if (x + y) % 2 == 0 else Color("#2c4b3a"))
			if (x * 3 + y * 5) % 7 == 0:
				draw_rect(Rect2(tile.position + Vector2(12, 14), Vector2(3, 3)), Color(0.55, 0.8, 0.48, 0.25))
	var turret_center := floor.position + Vector2(floor.size.x * 0.5, floor.size.y * 0.58)
	_draw_turret(turret_center, TURRETS[selected_index])
	draw_line(turret_center + Vector2(-145, 135), turret_center + Vector2(145, 135), Color(0.75, 0.85, 0.72, 0.22), 2.0)
	_draw_text(floor.position + Vector2(18, floor.size.y - 16), "16x16 construction grid  //  palette: %s" % TURRETS[selected_index].colors[0], 11, COLORS.muted)
	_draw_text(PREVIEW.position + Vector2(24, 530), "DESIGN NOTE", 11, COLORS.gold)
	_draw_text(PREVIEW.position + Vector2(24, 550), TURRETS[selected_index].description, 12, COLORS.ink)
	_draw_text(PREVIEW.position + Vector2(24, 573), "Click a catalog tile to swap the build. Arrow keys cycle designs.", 11, COLORS.muted)

func _draw_details() -> void:
	var turret: Dictionary = TURRETS[selected_index]
	_draw_text(Vector2(744, 154), turret.source, 13, COLORS.purple)
	_draw_text(Vector2(744, 179), turret.weapon, 20, COLORS.ink)
	_draw_text(Vector2(744, 202), turret.role, 12, COLORS.muted)
	_draw_stat_bar(Vector2(744, 228), "POWER", int(turret.power), COLORS.red)
	_draw_stat_bar(Vector2(744, 254), "RANGE", int(turret.range), COLORS.blue)
	_draw_stat_bar(Vector2(744, 280), "FIRE RATE", int(turret.rate), COLORS.gold)
	_draw_text(Vector2(744, 320), "TAGS", 10, COLORS.muted)
	_draw_text(Vector2(744, 341), turret.tags, 12, COLORS.ink)
	_draw_button(Rect2(744, 94, 200, 44), "GENERATE RANDOM", "R", COLORS.green)
	_draw_button(Rect2(960, 94, 120, 44), "PREVIOUS", "LEFT", COLORS.blue)
	_draw_button(Rect2(1092, 94, 120, 44), "NEXT", "RIGHT", COLORS.blue)

func _draw_stat_bar(position: Vector2, label: String, value: int, color: Color) -> void:
	_draw_text(position, label, 10, COLORS.muted)
	var back := Rect2(position + Vector2(88, -10), Vector2(240, 12))
	draw_rect(back, Color("#0e171b"))
	draw_rect(Rect2(back.position, Vector2(back.size.x * value / 100.0, back.size.y)), color)
	_draw_text(position + Vector2(342, 0), "%03d" % value, 11, color)

func _draw_catalog() -> void:
	draw_line(Vector2(744, 365), Vector2(1212, 365), COLORS.panel_2, 2.0)
	_draw_text(Vector2(744, 384), "POPULAR ANIME / GAME INSPIRED", 11, COLORS.muted)
	for index in TURRETS.size():
		var rect := _catalog_rect(index)
		var turret_colors: Array = _colors_for(TURRETS[index])
		var selected := index == selected_index
		var hovered := index == hover_index
		var fill := Color("#35525a") if selected else (Color("#293e44") if hovered else Color("#1b2c34"))
		draw_rect(rect, fill)
		draw_rect(rect, turret_colors[0] if selected else COLORS.panel_2, false, 2.0)
		draw_rect(Rect2(rect.position + Vector2(8, 10), Vector2(17, 17)), turret_colors[0])
		draw_rect(Rect2(rect.position + Vector2(12, 14), Vector2(9, 4)), turret_colors[1])
		_draw_text(rect.position + Vector2(34, 16), "%02d  %s" % [index + 1, TURRETS[index].name], 10, COLORS.ink)
		_draw_text(rect.position + Vector2(34, 31), "%s  //  %s" % [TURRETS[index].source, TURRETS[index].tier], 9, COLORS.muted)
	_draw_text(Vector2(744, 642), message if message_time > 0.0 else "Ready. Choose a blueprint to inspect its block palette.", 11, COLORS.gold if message_time > 0.0 else COLORS.muted)
	_draw_text(Vector2(744, 667), "Click  ·  R random  ·  LEFT/RIGHT cycle  ·  1-9 quick select", 10, COLORS.muted)

func _draw_button(rect: Rect2, title: String, shortcut: String, color: Color) -> void:
	draw_rect(rect, Color("#1d3037"))
	draw_rect(rect, color, false, 2.0)
	_draw_text(rect.position + Vector2(10, 18), title, 10, color)
	_draw_text(rect.position + Vector2(10, 34), shortcut, 10, COLORS.muted)

func _draw_turret(center: Vector2, turret: Dictionary) -> void:
	var colors: Array = _colors_for(turret)
	var base := Rect2(center + Vector2(-112, 57), Vector2(224, 34))
	# Five chunky foundation blocks.
	for x in 5:
		var block := Rect2(base.position + Vector2(x * 45.0, 0), Vector2(43, 32))
		draw_rect(block, Color("#293238"))
		draw_rect(Rect2(block.position + Vector2(4, 4), block.size - Vector2(8, 8)), colors[1])
		draw_line(block.position + Vector2(6, 8), block.position + Vector2(37, 8), Color(1, 1, 1, 0.16), 2.0)
	var body := Rect2(center + Vector2(-70, -44), Vector2(140, 104))
	draw_rect(body, Color("#1c252c"))
	draw_rect(Rect2(body.position + Vector2(8, 8), body.size - Vector2(16, 16)), colors[0])
	for index in 3:
		var band := Rect2(body.position + Vector2(14, 18 + index * 22), Vector2(body.size.x - 28, 5))
		draw_rect(band, colors[1])
	# Minecraft-style rivets and front face.
	for corner in [Vector2(15, 15), Vector2(body.size.x - 21, 15), Vector2(15, body.size.y - 21), Vector2(body.size.x - 21, body.size.y - 21)]:
		draw_rect(Rect2(body.position + corner, Vector2(6, 6)), colors[2])
	_draw_special_shape(center, turret, colors)
	# Floating title badge.
	draw_rect(Rect2(center + Vector2(-95, -115), Vector2(190, 28)), Color("#102027"))
	draw_rect(Rect2(center + Vector2(-95, -115), Vector2(190, 28)), colors[2], false, 2.0)
	_draw_text(center + Vector2(-84, -96), turret.tier + " TIER  //  " + turret.shape.to_upper(), 10, COLORS.ink)

func _draw_special_shape(center: Vector2, turret: Dictionary, colors: Array) -> void:
	var shape: String = turret.shape
	var core := center + Vector2(0, -8)
	if shape == "orb":
		draw_circle(core, 42.0, colors[1])
		draw_circle(core, 31.0, colors[0])
		draw_circle(core, 13.0 + sin(pulse * 3.0) * 2.0, colors[2])
		draw_circle(core, 5.0, COLORS.ink)
	elif shape == "crystal":
		var diamond := PackedVector2Array([core + Vector2(0, -53), core + Vector2(31, 0), core + Vector2(0, 46), core + Vector2(-31, 0)])
		draw_colored_polygon(diamond, colors[0])
		draw_polyline(diamond, colors[2], 3.0)
		draw_line(core - Vector2(1, 36), core + Vector2(1, 30), colors[1], 6.0)
	elif shape == "beam":
		draw_rect(Rect2(core + Vector2(-29, -29), Vector2(58, 58)), colors[2])
		draw_rect(Rect2(core + Vector2(-20, -20), Vector2(40, 40)), colors[1])
		draw_circle(core, 14.0 + sin(pulse * 4.0) * 2.0, colors[0])
		draw_line(core + Vector2(30, 0), core + Vector2(112, 0), colors[2], 7.0)
		draw_line(core + Vector2(30, 0), core + Vector2(112, 0), COLORS.ink, 2.0)
	elif shape == "cannon":
		draw_circle(core, 34.0, colors[2])
		draw_circle(core, 23.0, colors[0])
		draw_rect(Rect2(core + Vector2(20, -13), Vector2(94, 26)), colors[1])
		draw_rect(Rect2(core + Vector2(98, -8), Vector2(25, 16)), colors[2])
	elif shape == "mech":
		draw_rect(Rect2(core + Vector2(-36, -35), Vector2(72, 66)), colors[2])
		draw_rect(Rect2(core + Vector2(-27, -25), Vector2(54, 46)), colors[0])
		draw_rect(Rect2(core + Vector2(-18, -10), Vector2(36, 18)), colors[1])
		draw_rect(Rect2(core + Vector2(-64, -14), Vector2(22, 42)), colors[0])
		draw_rect(Rect2(core + Vector2(42, -14), Vector2(22, 42)), colors[0])
	elif shape == "blade":
		draw_rect(Rect2(core + Vector2(-12, -52), Vector2(24, 104)), colors[2])
		draw_rect(Rect2(core + Vector2(-52, -12), Vector2(104, 24)), colors[0])
		draw_rect(Rect2(core + Vector2(-5, -35), Vector2(10, 70)), colors[1])
	elif shape == "fist":
		draw_rect(Rect2(core + Vector2(-27, -37), Vector2(54, 64)), colors[0])
		for x in 3:
			draw_rect(Rect2(core + Vector2(-27 + x * 18, -51), Vector2(14, 23)), colors[1])
		draw_rect(Rect2(core + Vector2(-44, -12), Vector2(88, 17)), colors[2])
	elif shape == "shrine":
		draw_rect(Rect2(core + Vector2(-43, -48), Vector2(86, 64)), colors[0])
		draw_rect(Rect2(core + Vector2(-61, -60), Vector2(122, 13)), colors[2])
		draw_rect(Rect2(core + Vector2(-12, -20), Vector2(24, 36)), colors[1])
		draw_line(core + Vector2(-35, -39), core + Vector2(35, -39), colors[1], 5.0)
	elif shape == "eye":
		draw_circle(core, 35.0, colors[1])
		draw_circle(core, 25.0, colors[0])
		draw_circle(core, 10.0 + sin(pulse * 3.0) * 2.0, colors[2])
		draw_line(core + Vector2(34, 0), core + Vector2(105, 0), colors[2], 5.0)
	elif shape == "sentry":
		draw_rect(Rect2(core + Vector2(-35, -32), Vector2(70, 56)), colors[1])
		draw_rect(Rect2(core + Vector2(-25, -24), Vector2(50, 40)), colors[0])
		for x in [-24, 12]:
			draw_rect(Rect2(core + Vector2(x, -58), Vector2(12, 35)), colors[2])
			draw_circle(core + Vector2(-18, -10), 6.0, colors[2])
		draw_circle(core + Vector2(18, -10), 6.0, colors[2])
	elif shape == "plant":
		draw_line(core + Vector2(0, 37), core + Vector2(0, -21), colors[1], 14.0)
		draw_circle(core + Vector2(0, -39), 31.0, colors[0])
		draw_circle(core + Vector2(0, -39), 20.0, colors[1])
		draw_circle(core + Vector2(22, -40), 11.0, colors[2])
		draw_line(core + Vector2(-7, 16), core + Vector2(-39, 31), colors[1], 12.0)
		draw_line(core + Vector2(7, 16), core + Vector2(39, 31), colors[1], 12.0)
	else:
		draw_circle(core, 28.0, colors[0])
		draw_circle(core, 10.0, colors[2])

func _draw_text(position: Vector2, text: String, size: int, color: Color) -> void:
	draw_string(font, position, text, HORIZONTAL_ALIGNMENT_LEFT, -1.0, size, color)

func _colors_for(turret: Dictionary) -> Array:
	var result: Array = []
	for value in turret.colors:
		result.append(Color(value))
	return result
