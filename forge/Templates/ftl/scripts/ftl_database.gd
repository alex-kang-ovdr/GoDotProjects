class_name FTLDatabase
extends RefCounted

## Data-driven FTL 1.6 XML/TXT database powered by FTLPkg (C:\Temp\FTL\ftl.dat.vanilla).
## Falls back cleanly to built-in Kestrel/Rebel/Flagship data when ftl.dat is absent.

var pkg: FTLPkg
var from_archive: bool = false

var texts: Dictionary = {}            # id -> localized string
var text_lists: Dictionary = {}       # list_id -> Array[String] (<textList> @ 0x8829b5)
var ships: Dictionary = {}            # name -> Dictionary
var player_ship_ids: Array[String] = []
var weapons: Dictionary = {}          # name -> Dictionary
var drones: Dictionary = {}           # name -> Dictionary
var systems: Dictionary = {}          # name -> Dictionary
var crew_species: Dictionary = {}     # name -> Dictionary
var augments: Dictionary = {}         # name -> Dictionary
var blueprint_lists: Dictionary = {}  # name -> Array[String]
var sector_types: Dictionary = {}     # CIVILIAN/HOSTILE/NEBULA -> Array[String]
var sectors: Dictionary = {}          # sector_id -> Dictionary
var events: Dictionary = {}           # event_id -> Dictionary
var event_lists: Dictionary = {}      # list_id -> Array[Dictionary]
var ship_events: Dictionary = {}      # ship_event_id -> Dictionary
var anim_sheets: Dictionary = {}      # name -> {w,h,fw,fh,path}
var weapon_anims: Dictionary = {}     # name -> {sheet,length,chargedFrame,fireFrame,firePoint,mountPoint}
var anims: Dictionary = {}            # name -> {sheet,length,x,y,time}
var music_tracks: Dictionary = {}     # name -> {explore,combat}
var sound_effects: Dictionary = {}    # name -> {file,volume,loop}
var achievements: Dictionary = {}     # ach_id -> {id,name,desc,img,ship,multi_difficulty}
var crew_names: Array[String] = []    # authentic FTL crew names from data/names.xml
var _layout_cache: Dictionary = {}
var _standalone_layouts: Dictionary = {}

const CREW_BASE_STATS := {
	"human":     {"max_hp": 100, "move": 1.0,  "repair": 1.0, "combat": 1.0, "fire_immune": false, "no_o2": false, "bonus_power": 0, "skill_rate": 1.1, "color": Color("7bb2ff")},
	"engi":      {"max_hp": 100, "move": 1.0,  "repair": 2.0, "combat": 0.5, "fire_immune": false, "no_o2": false, "bonus_power": 0, "skill_rate": 1.0, "color": Color("9ad4c4")},
	"mantis":    {"max_hp": 100, "move": 1.2,  "repair": 0.5, "combat": 1.5, "fire_immune": false, "no_o2": false, "bonus_power": 0, "skill_rate": 1.0, "color": Color("6ce07c")},
	"rock":      {"max_hp": 150, "move": 0.5,  "repair": 1.0, "combat": 1.0, "fire_immune": true,  "no_o2": false, "bonus_power": 0, "skill_rate": 1.0, "color": Color("c98456")},
	"energy":    {"max_hp": 70,  "move": 1.0,  "repair": 1.0, "combat": 1.0, "fire_immune": false, "no_o2": false, "bonus_power": 1, "skill_rate": 1.0, "color": Color("7eff8b")},
	"slug":      {"max_hp": 100, "move": 1.0,  "repair": 1.0, "combat": 1.0, "fire_immune": false, "no_o2": false, "bonus_power": 0, "skill_rate": 1.0, "color": Color("e2c95a")},
	"crystal":   {"max_hp": 125, "move": 0.8,  "repair": 1.0, "combat": 1.0, "fire_immune": false, "no_o2": false, "bonus_power": 0, "skill_rate": 1.0, "color": Color("9ad9ff")},
	"anaerobic": {"max_hp": 100, "move": 0.85, "repair": 1.0, "combat": 1.0, "fire_immune": false, "no_o2": true,  "bonus_power": 0, "skill_rate": 1.0, "color": Color("b5c4d6")},
	"ghost":     {"max_hp": 50,  "move": 1.0,  "repair": 1.0, "combat": 1.0, "fire_immune": false, "no_o2": true,  "bonus_power": 0, "skill_rate": 1.0, "color": Color("d5e4ff")},
}

const ORDERED_PLAYER_SHIPS := [
	"PLAYER_SHIP_HARD", "PLAYER_SHIP_HARD_2", "PLAYER_SHIP_HARD_3",
	"PLAYER_SHIP_CIRCLE", "PLAYER_SHIP_CIRCLE_2", "PLAYER_SHIP_CIRCLE_3",
	"PLAYER_SHIP_FED", "PLAYER_SHIP_FED_2", "PLAYER_SHIP_FED_3",
	"PLAYER_SHIP_ENERGY", "PLAYER_SHIP_ENERGY_2", "PLAYER_SHIP_ENERGY_3",
	"PLAYER_SHIP_MANTIS", "PLAYER_SHIP_MANTIS_2", "PLAYER_SHIP_MANTIS_3",
	"PLAYER_SHIP_JELLY", "PLAYER_SHIP_JELLY_2", "PLAYER_SHIP_JELLY_3",
	"PLAYER_SHIP_ROCK", "PLAYER_SHIP_ROCK_2", "PLAYER_SHIP_ROCK_3",
	"PLAYER_SHIP_STEALTH", "PLAYER_SHIP_STEALTH_2", "PLAYER_SHIP_STEALTH_3",
	"PLAYER_SHIP_CRYSTAL", "PLAYER_SHIP_CRYSTAL_2",
	"PLAYER_SHIP_ANAEROBIC", "PLAYER_SHIP_ANAEROBIC_2",
]

# Binary reverse-engineered EventGenerator::CreateScrapReward tables (0x5dfc90..0x5e0d50, .rdata 0x8820e8..0x882148)
const REWARD_MISSILES_RANGE := [[1, 2], [2, 4], [4, 8]]                 # 0x8820e8 (LOW/MED/HIGH)
const REWARD_DRONES_RANGE := [[1, 1], [1, 1], [1, 2]]                   # 0x882100 (LOW/MED/HIGH)
const REWARD_FUEL_RANGE := [[1, 3], [2, 4], [3, 6]]                     # 0x882118 (LOW/MED/HIGH)
const REWARD_SCRAP_MULT := [[0.50, 0.70], [0.80, 1.30], [1.30, 1.55]]   # 0x882130 (LOW/MED/HIGH)
const REWARD_SCRAP_SCALE := 1000.0                                      # 0x882148
const PLAYABLE_CREW_SPECIES := ["human", "engi", "mantis", "rock", "energy", "slug", "anaerobic"]


func load_all(p_pkg: FTLPkg) -> void:
	pkg = p_pkg
	_clear_all()
	_install_builtin_fallback()
	if pkg == null or not pkg.is_loaded:
		from_archive = false
		_finalize_player_ships()
		return

	from_archive = true
	for tf in ["data/text_blueprints.xml", "data/text_misc.xml", "data/text_events.xml", "data/text_sectorname.xml", "data/text_tooltips.xml", "data/text_achievements.xml"]:
		if pkg.has_file(tf):
			_parse_texts_xml(pkg.read_text(tf))

	for bf in ["data/blueprints.xml", "data/autoBlueprints.xml", "data/bosses.xml", "data/dlcBlueprints.xml", "data/dlcBlueprintsOverwrite.xml", "data/dlcPirateBlueprints.xml"]:
		if pkg.has_file(bf):
			_parse_blueprints_xml(pkg.read_text(bf))

	for af in ["data/animations.xml", "data/dlcAnimations.xml"]:
		if pkg.has_file(af):
			_parse_animations_xml(pkg.read_text(af))

	for sf in ["data/sounds.xml", "data/dlcSounds.xml"]:
		if pkg.has_file(sf):
			_parse_sounds_xml(pkg.read_text(sf))

	if pkg.has_file("data/sector_data.xml"):
		_parse_sectors_xml(pkg.read_text("data/sector_data.xml"))

	for ef in [
		"data/events.xml", "data/newEvents.xml", "data/events_ships.xml",
		"data/events_rebel.xml", "data/events_pirate.xml", "data/events_engi.xml",
		"data/events_mantis.xml", "data/events_rock.xml", "data/events_zoltan.xml",
		"data/events_slug.xml", "data/events_nebula.xml", "data/events_boss.xml",
		"data/events_crystal.xml", "data/events_fuel.xml",
		"data/dlcEvents.xml", "data/dlcEventsOverwrite.xml", "data/dlcEvents_anaerobic.xml"
	]:
		if pkg.has_file(ef):
			_parse_events_xml(pkg.read_text(ef))

	if pkg.has_file("data/achievements.xml"):
		_parse_achievements_xml(pkg.read_text("data/achievements.xml"))

	if pkg.has_file("data/names.xml"):
		_parse_names_xml(pkg.read_text("data/names.xml"))

	_finalize_player_ships()
	load_user_weapon_overrides()


func _clear_all() -> void:
	texts.clear()
	text_lists.clear()
	ships.clear()
	player_ship_ids.clear()
	weapons.clear()
	drones.clear()
	systems.clear()
	crew_species.clear()
	augments.clear()
	blueprint_lists.clear()
	sector_types.clear()
	sectors.clear()
	events.clear()
	event_lists.clear()
	ship_events.clear()
	anim_sheets.clear()
	weapon_anims.clear()
	anims.clear()
	music_tracks.clear()
	sound_effects.clear()
	achievements.clear()
	crew_names.clear()
	_layout_cache.clear()


func _finalize_player_ships() -> void:
	player_ship_ids.clear()
	for id in ORDERED_PLAYER_SHIPS:
		if ships.has(id):
			player_ship_ids.append(id)
	for id in ships.keys():
		var s := str(id)
		if s.begins_with("PLAYER_SHIP_") and s != "PLAYER_SHIP_EASY" and not player_ship_ids.has(s):
			player_ship_ids.append(s)


func resolve_text(node: Dictionary, fallback: String = "") -> String:
	if node.is_empty():
		return fallback
	var attrs: Dictionary = node.get("attrs", {})
	if attrs.has("load"):
		var lid := str(attrs.load)
		if text_lists.has(lid) and not (text_lists[lid] as Array).is_empty():
			var tpool: Array = text_lists[lid]
			return str(tpool[randi() % tpool.size()])
	if attrs.has("id") and texts.has(str(attrs.id)):
		return str(texts[str(attrs.id)])
	var raw := str(node.get("text", "")).strip_edges()
	if not raw.is_empty():
		return raw
	return fallback


func get_text(key: String, fallback: String = "") -> String:
	return str(texts.get(key, fallback))


# ==================== XML TREE PARSER ====================
static func parse_xml_nodes(xml_text: String) -> Array:
	var cleaned := xml_text
	# Strip XML declaration(s)
	var decl_idx := cleaned.find("<?xml")
	while decl_idx != -1:
		var end_idx := cleaned.find("?>", decl_idx)
		if end_idx == -1:
			break
		cleaned = cleaned.substr(0, decl_idx) + cleaned.substr(end_idx + 2)
		decl_idx = cleaned.find("<?xml")
	# FTL XML sometimes contains bare & in text; escape stray & before XMLParser
	cleaned = _sanitize_ampersands(cleaned)
	var wrapped := "<__FTL_ROOT__>" + cleaned + "</__FTL_ROOT__>"

	var parser := XMLParser.new()
	if parser.open_buffer(wrapped.to_utf8_buffer()) != OK:
		return []

	var stack: Array = []
	var root_children: Array = []

	while parser.read() == OK:
		var ntype := parser.get_node_type()
		if ntype == XMLParser.NODE_ELEMENT:
			var tag := parser.get_node_name()
			if tag == "__FTL_ROOT__":
				continue
			var attrs: Dictionary = {}
			for i in range(parser.get_attribute_count()):
				attrs[parser.get_attribute_name(i)] = parser.get_attribute_value(i)
			var node := {"tag": tag, "attrs": attrs, "text": "", "children": []}
			if stack.is_empty():
				root_children.append(node)
			else:
				stack[-1].children.append(node)
			if not parser.is_empty():
				stack.append(node)
		elif ntype == XMLParser.NODE_TEXT:
			if not stack.is_empty():
				var t := parser.get_node_data()
				if not t.strip_edges().is_empty():
					var cur: String = stack[-1].text
					stack[-1].text = t.strip_edges() if cur.is_empty() else (cur + " " + t.strip_edges())
		elif ntype == XMLParser.NODE_ELEMENT_END:
			var end_tag := parser.get_node_name()
			if end_tag == "__FTL_ROOT__":
				continue
			if not stack.is_empty():
				# Pop matching tag (tolerant of minor XML tag typos in vanilla FTL)
				var popped := false
				for idx in range(stack.size() - 1, maxi(-1, stack.size() - 5), -1):
					if stack[idx].tag == end_tag:
						stack.resize(idx)
						popped = true
						break
				if not popped:
					stack.pop_back()
	# Unwrap <FTL> wrapper if present
	var flattened: Array = []
	for c in root_children:
		if c.tag == "FTL":
			for sub in c.children:
				flattened.append(sub)
		else:
			flattened.append(c)
	return flattened


static func _sanitize_ampersands(s: String) -> String:
	if not s.contains("&"):
		return s
	var out := PackedStringArray()
	var i := 0
	var n := s.length()
	while i < n:
		var amp := s.find("&", i)
		if amp == -1:
			out.append(s.substr(i))
			break
		out.append(s.substr(i, amp - i))
		var semi := s.find(";", amp + 1)
		if semi != -1 and semi - amp <= 8:
			var ent := s.substr(amp + 1, semi - amp - 1)
			if ent in ["amp", "lt", "gt", "quot", "apos"] or ent.begins_with("#"):
				out.append(s.substr(amp, semi - amp + 1))
				i = semi + 1
				continue
		out.append("&amp;")
		i = amp + 1
	return "".join(out)


static func _child(node: Dictionary, tag: String) -> Dictionary:
	for c in node.get("children", []):
		if c.tag == tag:
			return c
	return {}


static func _children(node: Dictionary, tag: String) -> Array:
	var out: Array = []
	for c in node.get("children", []):
		if c.tag == tag:
			out.append(c)
	return out


# ==================== XML PARSERS ====================
func _parse_texts_xml(xml_text: String) -> void:
	for n in parse_xml_nodes(xml_text):
		if n.tag == "text":
			var name := str(n.attrs.get("name", ""))
			if not name.is_empty():
				texts[name] = str(n.text)


func _parse_blueprints_xml(xml_text: String) -> void:
	for n in parse_xml_nodes(xml_text):
		var tag: String = n.tag
		var name: String = str(n.attrs.get("name", ""))
		if name.is_empty():
			continue
		match tag:
			"blueprintList":
				var arr: Array[String] = []
				for c in _children(n, "name"):
					if not c.text.is_empty():
						arr.append(c.text)
				blueprint_lists[name] = arr
			"systemBlueprint":
				var upg: Array[int] = []
				var upg_node := _child(n, "upgradeCost")
				for lv in _children(upg_node, "level"):
					upg.append(int(lv.text))
				systems[name] = {
					"id": name,
					"type": resolve_text(_child(n, "type"), name),
					"title": resolve_text(_child(n, "title"), name.capitalize()),
					"desc": resolve_text(_child(n, "desc"), ""),
					"startPower": int(resolve_text(_child(n, "startPower"), "1")),
					"maxPower": int(resolve_text(_child(n, "maxPower"), "3")),
					"cost": int(resolve_text(_child(n, "cost"), "50")),
					"rarity": int(resolve_text(_child(n, "rarity"), "1")),
					"upgradeCost": upg,
				}
			"weaponBlueprint":
				var launch_snds: Array[String] = []
				for s in _children(_child(n, "launchSounds"), "sound"):
					launch_snds.append(s.text)
				var hit_shield_snds: Array[String] = []
				for s in _children(_child(n, "hitShieldSounds"), "sound"):
					hit_shield_snds.append(s.text)
				var hit_ship_snds: Array[String] = []
				for s in _children(_child(n, "hitShipSounds"), "sound"):
					hit_ship_snds.append(s.text)
				var miss_snds: Array[String] = []
				for s in _children(_child(n, "missSounds"), "sound"):
					miss_snds.append(s.text)
				var color_node := _child(n, "color")
				var beam_color := Color(1.0, 0.25, 0.15, 1.0)
				if not color_node.is_empty():
					beam_color = Color(
						float(resolve_text(_child(color_node, "r"), "255")) / 255.0,
						float(resolve_text(_child(color_node, "g"), "60")) / 255.0,
						float(resolve_text(_child(color_node, "b"), "40")) / 255.0,
						1.0
					)
				var shots_val := maxi(1, int(resolve_text(_child(n, "shots"), "1")))
				var proj_entries: Array = []
				var proj_node := _child(n, "projectiles")
				if not proj_node.is_empty():
					var real_proj := 0
					for pn in _children(proj_node, "projectile"):
						var pcnt := maxi(1, int(pn.attrs.get("count", "1")))
						var is_fake := str(pn.attrs.get("fake", "false")) == "true"
						proj_entries.append({
							"image": str(pn.text).strip_edges(),
							"count": pcnt,
							"fake": is_fake,
						})
						if not is_fake:
							real_proj += pcnt
					if real_proj > 0:
						shots_val = real_proj
				var expl_anim := resolve_text(_child(n, "explosion"), "").strip_edges()
				var boost_node := _child(n, "boost")
				var boost_type := ""
				var boost_amount := 0.0
				var boost_count := 0
				if not boost_node.is_empty():
					boost_type = resolve_text(_child(boost_node, "type"), "")
					boost_amount = float(resolve_text(_child(boost_node, "amount"), "0"))
					boost_count = int(resolve_text(_child(boost_node, "count"), "0"))
				var charge_levels := maxi(1, int(resolve_text(_child(n, "chargeLevels"), "1")))
				var wtype_str := resolve_text(_child(n, "type"), "LASER")
				var def_spd_str := "5" if wtype_str == "BEAM" else ("35" if wtype_str == "MISSILES" else ("26" if wtype_str == "BURST" else "60"))
				weapons[name] = {
					"id": name,
					"type": wtype_str,
					"title": resolve_text(_child(n, "title"), name),
					"short": resolve_text(_child(n, "short"), resolve_text(_child(n, "title"), name)),
					"desc": resolve_text(_child(n, "desc"), ""),
					"damage": int(resolve_text(_child(n, "damage"), "1")),
					"sysDamage": int(resolve_text(_child(n, "sysDamage"), "0")),
					"persDamage": int(resolve_text(_child(n, "persDamage"), "0")),
					"ion": int(resolve_text(_child(n, "ion"), "0")),
					"shots": shots_val,
					"sp": int(resolve_text(_child(n, "sp"), "0")),
					"fireChance": int(resolve_text(_child(n, "fireChance"), "0")),
					"breachChance": int(resolve_text(_child(n, "breachChance"), "0")),
					"stunChance": int(resolve_text(_child(n, "stunChance"), "0")),
					"stun": float(resolve_text(_child(n, "stun"), "0")),
					"hullBust": resolve_text(_child(n, "hullBust"), "0") == "1",
					"lockdown": resolve_text(_child(n, "lockdown"), "0") == "1",
					"missiles": int(resolve_text(_child(n, "missiles"), "0")),
					"cooldown": maxf(1.0, float(resolve_text(_child(n, "cooldown"), "10"))),
					"power": maxi(1, int(resolve_text(_child(n, "power"), "1"))),
					"cost": int(resolve_text(_child(n, "cost"), "40")),
					"rarity": int(resolve_text(_child(n, "rarity"), "1")),
					"speed": float(resolve_text(_child(n, "speed"), def_spd_str)),
					"length": float(resolve_text(_child(n, "length"), "80")),
					"radius": float(resolve_text(_child(n, "radius"), "0")),
					"boostType": boost_type,
					"boostAmount": boost_amount,
					"boostCount": boost_count,
					"chargeLevels": charge_levels,
					"image": resolve_text(_child(n, "image"), "laser_light1"),
					"weaponArt": resolve_text(_child(n, "weaponArt"), "laser_burst_1"),
					"explosion": expl_anim,
					"projectiles_list": proj_entries,
					"color": beam_color,
					"launchSounds": launch_snds,
					"hitShieldSounds": hit_shield_snds,
					"hitShipSounds": hit_ship_snds,
					"missSounds": miss_snds,
				}
			"droneBlueprint":
				drones[name] = {
					"id": name,
					"type": resolve_text(_child(n, "type"), "COMBAT"),
					"title": resolve_text(_child(n, "title"), name),
					"short": resolve_text(_child(n, "short"), name),
					"desc": resolve_text(_child(n, "desc"), ""),
					"power": maxi(1, int(resolve_text(_child(n, "power"), "2"))),
					"cooldown": float(resolve_text(_child(n, "cooldown"), "1000")),
					"speed": float(resolve_text(_child(n, "speed"), "15")),
					"cost": int(resolve_text(_child(n, "cost"), "50")),
					"rarity": int(resolve_text(_child(n, "rarity"), "2")),
					"droneImage": resolve_text(_child(n, "droneImage"), "drone_combat"),
					"weaponBlueprint": resolve_text(_child(n, "weaponBlueprint"), ""),
				}
			"crewBlueprint":
				var base_stats: Dictionary = CREW_BASE_STATS.get(name, CREW_BASE_STATS["human"])
				var powers: Array[String] = []
				for pw in _children(_child(n, "powerList"), "power"):
					powers.append(resolve_text(pw, ""))
				crew_species[name] = {
					"id": name,
					"title": resolve_text(_child(n, "title"), name.capitalize()),
					"short": resolve_text(_child(n, "short"), name.capitalize()),
					"desc": resolve_text(_child(n, "desc"), ""),
					"cost": int(resolve_text(_child(n, "cost"), "45")),
					"rarity": int(resolve_text(_child(n, "rarity"), "1")),
					"powers": powers,
					"max_hp": int(base_stats.max_hp),
					"move": float(base_stats.move),
					"repair": float(base_stats.repair),
					"combat": float(base_stats.combat),
					"fire_immune": bool(base_stats.fire_immune),
					"no_o2": bool(base_stats.no_o2),
					"bonus_power": int(base_stats.bonus_power),
					"skill_rate": float(base_stats.skill_rate),
					"color": base_stats.color,
				}
			"augBlueprint":
				augments[name] = {
					"id": name,
					"title": resolve_text(_child(n, "title"), name),
					"desc": resolve_text(_child(n, "desc"), ""),
					"cost": int(resolve_text(_child(n, "cost"), "50")),
					"rarity": int(resolve_text(_child(n, "rarity"), "2")),
					"value": float(resolve_text(_child(n, "value"), "0")),
					"stackable": resolve_text(_child(n, "stackable"), "false") == "true",
				}
			"shipBlueprint":
				var sys_map: Dictionary = {}
				var art_idx := 0
				var sys_list := _child(n, "systemList")
				for sc in sys_list.get("children", []):
					var raw_tag: String = sc.tag
					var sname: String = raw_tag
					if raw_tag == "artillery":
						art_idx += 1
						sname = "artillery" if art_idx == 1 else ("artillery_%d" % art_idx)
					var slot_node := _child(sc, "slot")
					var slot_dir := resolve_text(_child(slot_node, "direction"), "up")
					var slot_num := int(resolve_text(_child(slot_node, "number"), "0"))
					sys_map[sname] = {
						"type": raw_tag,
						"power": int(sc.attrs.get("power", "1")),
						"max": int(sc.attrs.get("max", "8")),
						"room": int(sc.attrs.get("room", "0")),
						"start": str(sc.attrs.get("start", "true")) != "false",
						"img": str(sc.attrs.get("img", "")),
						"weapon": str(sc.attrs.get("weapon", "")),
						"slot_dir": slot_dir,
						"slot_num": slot_num,
					}
				var wlist_node := _child(n, "weaponList")
				var w_arr: Array[String] = []
				for wc in _children(wlist_node, "weapon"):
					var wn := str(wc.attrs.get("name", ""))
					if not wn.is_empty():
						w_arr.append(wn)
				var dlist_node := _child(n, "droneList")
				var d_arr: Array[String] = []
				for dc in _children(dlist_node, "drone"):
					var dn := str(dc.attrs.get("name", ""))
					if not dn.is_empty():
						d_arr.append(dn)
				var crew_arr: Array[String] = []
				var crew_specs: Array = []
				for cc in _children(n, "crewCount"):
					var amt := int(cc.attrs.get("amount", "1"))
					var cmax := maxi(amt, int(cc.attrs.get("max", str(amt))))
					var cls := str(cc.attrs.get("class", "human"))
					crew_specs.append({"amount": amt, "max": cmax, "species": cls})
					for _k in range(amt):
						crew_arr.append(cls)
				var aug_arr: Array[String] = []
				for ac in _children(n, "aug"):
					var an := str(ac.attrs.get("name", ""))
					if not an.is_empty():
						aug_arr.append(an)
				var health_node := _child(n, "health")
				var max_power_node := _child(n, "maxPower")
				var min_sec := int(resolve_text(_child(n, "minSector"), "0"))
				var max_sec := int(resolve_text(_child(n, "maxSector"), "8"))
				var wlist_attrs: Dictionary = wlist_node.get("attrs", {})
				var dlist_attrs: Dictionary = dlist_node.get("attrs", {})
				var wlist_load := str(wlist_attrs.get("load", ""))
				var explicit_zero_wpns := (str(wlist_attrs.get("count", "")) == "0" and w_arr.is_empty() and wlist_load.is_empty())
				ships[name] = {
					"id": name,
					"layout": str(n.attrs.get("layout", "kestral")),
					"img": str(n.attrs.get("img", "kestral")),
					"class_name": resolve_text(_child(n, "class"), name),
					"name": resolve_text(_child(n, "name"), resolve_text(_child(n, "class"), name)),
					"desc": resolve_text(_child(n, "desc"), ""),
					"systems": sys_map,
					"weaponSlots": int(resolve_text(_child(n, "weaponSlots"), "4")),
					"droneSlots": int(resolve_text(_child(n, "droneSlots"), "2")),
					"weapons": w_arr,
					"weaponListLoad": wlist_load,
					"weaponListCount": int(wlist_attrs.get("count", str(w_arr.size()))),
					"weaponListExplicitZero": explicit_zero_wpns,
					"missiles": int(wlist_attrs.get("missiles", "8")),
					"drones": d_arr,
					"droneListLoad": str(dlist_attrs.get("load", "")),
					"droneListCount": int(dlist_attrs.get("count", str(d_arr.size()))),
					"droneParts": int(dlist_attrs.get("drones", "2")),
					"health": int(health_node.attrs.get("amount", "30")) if not health_node.is_empty() else 30,
					"maxPower": int(max_power_node.attrs.get("amount", "8")) if not max_power_node.is_empty() else 8,
					"crew": crew_arr,
					"crew_specs": crew_specs,
					"augments": aug_arr,
					"minSector": min_sec,
					"maxSector": max_sec,
					"boardingAI": resolve_text(_child(n, "boardingAI"), "sabotage"),
				}


func _parse_animations_xml(xml_text: String) -> void:
	for n in parse_xml_nodes(xml_text):
		var name := str(n.attrs.get("name", ""))
		if name.is_empty():
			continue
		if n.tag == "animSheet":
			anim_sheets[name] = {
				"w": int(n.attrs.get("w", "35")),
				"h": int(n.attrs.get("h", "35")),
				"fw": int(n.attrs.get("fw", "35")),
				"fh": int(n.attrs.get("fh", "35")),
				"path": str(n.text).strip_edges(),
			}
		elif n.tag == "anim":
			var desc := _child(n, "desc")
			anims[name] = {
				"sheet": resolve_text(_child(n, "sheet"), ""),
				"length": int(desc.attrs.get("length", "1")) if not desc.is_empty() else 1,
				"x": int(desc.attrs.get("x", "0")) if not desc.is_empty() else 0,
				"y": int(desc.attrs.get("y", "0")) if not desc.is_empty() else 0,
				"time": float(resolve_text(_child(n, "time"), "1.0")),
			}
		elif n.tag == "weaponAnim":
			var desc := _child(n, "desc")
			var fp := _child(n, "firePoint")
			var mp := _child(n, "mountPoint")
			var charge_img := resolve_text(_child(n, "chargeImage"), "").strip_edges()
			if charge_img.ends_with("blank.png"):
				charge_img = ""
			var delay_str := resolve_text(_child(n, "delayChargeAnim"), "0").strip_edges()
			weapon_anims[name] = {
				"sheet": resolve_text(_child(n, "sheet"), ""),
				"length": int(desc.attrs.get("length", "1")) if not desc.is_empty() else 1,
				"x": int(desc.attrs.get("x", "0")) if not desc.is_empty() else 0,
				"y": int(desc.attrs.get("y", "0")) if not desc.is_empty() else 0,
				"chargedFrame": int(resolve_text(_child(n, "chargedFrame"), "1")),
				"fireFrame": int(resolve_text(_child(n, "fireFrame"), "2")),
				"firePoint": Vector2(float(fp.attrs.get("x", "0")), float(fp.attrs.get("y", "0"))) if not fp.is_empty() else Vector2.ZERO,
				"firePointCharge": float(fp.attrs.get("charge", "0")) if not fp.is_empty() else 0.0,
				"mountPoint": Vector2(float(mp.attrs.get("x", "0")), float(mp.attrs.get("y", "0"))) if not mp.is_empty() else Vector2.ZERO,
				"chargeImage": charge_img,
				"boostAnim": resolve_text(_child(n, "boost"), "").strip_edges(),
				"delayChargeAnim": float(delay_str) if not delay_str.is_empty() else 0.0,
			}


func _parse_sounds_xml(xml_text: String) -> void:
	for n in parse_xml_nodes(xml_text):
		if n.tag == "music":
			for tr in _children(n, "track"):
				var tname := resolve_text(_child(tr, "name"), "")
				if not tname.is_empty():
					music_tracks[tname] = {
						"explore": resolve_text(_child(tr, "explore"), ""),
						"combat": resolve_text(_child(tr, "combat"), ""),
					}
		else:
			var file_path := str(n.text).strip_edges()
			if not file_path.is_empty():
				sound_effects[n.tag] = {
					"file": file_path,
					"volume": int(n.attrs.get("volume", "7")),
					"loop": str(n.attrs.get("loop", "false")) == "true",
				}


func _parse_achievements_xml(xml_text: String) -> void:
	for n in parse_xml_nodes(xml_text):
		if n.tag == "achievement":
			var aid := str(n.attrs.get("id", ""))
			if aid.is_empty():
				continue
			achievements[aid] = {
				"id": aid,
				"name": resolve_text(_child(n, "name"), aid),
				"desc": resolve_text(_child(n, "desc"), ""),
				"img": resolve_text(_child(n, "img"), ""),
				"ship": resolve_text(_child(n, "ship"), ""),
				"multi_difficulty": resolve_text(_child(n, "multiDifficulty"), "0") == "1",
			}


func _parse_names_xml(xml_text: String) -> void:
	var seen: Dictionary = {}
	for existing in crew_names:
		seen[existing] = true
	for n in parse_xml_nodes(xml_text):
		if n.tag == "nameList":
			for nm in _children(n, "name"):
				var raw_n := resolve_text(nm, "").strip_edges()
				if not raw_n.is_empty() and not seen.has(raw_n):
					seen[raw_n] = true
					crew_names.append(raw_n)


func _parse_sectors_xml(xml_text: String) -> void:
	for n in parse_xml_nodes(xml_text):
		if n.tag == "sectorType":
			var stype := str(n.attrs.get("name", ""))
			var list: Array[String] = []
			for s in _children(n, "sector"):
				list.append(s.text)
			if not stype.is_empty():
				sector_types[stype] = list
		elif n.tag == "sectorDescription":
			var sid := str(n.attrs.get("name", ""))
			if sid.is_empty():
				continue
			var names_arr: Array[String] = []
			for nm in _children(_child(n, "nameList"), "name"):
				names_arr.append(resolve_text(nm, sid))
			var tracks_arr: Array[String] = []
			for tr in _children(_child(n, "trackList"), "track"):
				tracks_arr.append(tr.text)
			var ev_arr: Array = []
			for ev in _children(n, "event"):
				ev_arr.append({
					"name": str(ev.attrs.get("name", "")),
					"min": int(ev.attrs.get("min", "0")),
					"max": int(ev.attrs.get("max", "1")),
				})
			var rarity_map: Dictionary = {}
			var rl_node := _child(n, "rarityList")
			if not rl_node.is_empty():
				for bp_n in _children(rl_node, "blueprint"):
					var bname := str(bp_n.attrs.get("name", ""))
					if not bname.is_empty():
						rarity_map[bname] = int(bp_n.attrs.get("rarity", "0"))
			sectors[sid] = {
				"id": sid,
				"minSector": int(n.attrs.get("minSector", "0")),
				"unique": str(n.attrs.get("unique", "false")) == "true",
				"names": names_arr,
				"tracks": tracks_arr,
				"events": ev_arr,
				"rarity_list": rarity_map,
				"startEvent": resolve_text(_child(n, "startEvent"), "START_BEACON"),
			}


func _parse_events_xml(xml_text: String) -> void:
	var parsed_nodes := parse_xml_nodes(xml_text)
	# First pass: collect all <textList name="..."> pools (0x8829b5) so forward <text load="..."/> refs resolve cleanly!
	for tn in parsed_nodes:
		if tn.tag == "textList":
			var tname := str(tn.attrs.get("name", ""))
			if not tname.is_empty():
				var t_arr: Array[String] = []
				for tx in _children(tn, "text"):
					var rt := resolve_text(tx, "")
					if not rt.is_empty():
						t_arr.append(rt)
				if not t_arr.is_empty():
					text_lists[tname] = t_arr

	for n in parsed_nodes:
		var name := str(n.attrs.get("name", ""))
		if n.tag == "event" and not name.is_empty():
			events[name] = _convert_event_node(n)
		elif n.tag == "eventList" and not name.is_empty():
			var list: Array = []
			for c in _children(n, "event"):
				list.append(_convert_event_node(c))
			event_lists[name] = list
		elif n.tag == "ship" and not name.is_empty():
			var sur_n := _child(n, "surrender")
			var esc_n := _child(n, "escape")
			var got_n := _child(n, "gotaway")
			var des_n := _child(n, "destroyed")
			var dc_n := _child(n, "deadCrew")
			ship_events[name] = {
				"id": name,
				"auto_blueprint": str(n.attrs.get("auto_blueprint", "REBEL_SKINNY")),
				"surrender": not sur_n.is_empty(),
				"surrender_cfg": {
					"enabled": not sur_n.is_empty(),
					"chance": float(sur_n.attrs.get("chance", "1.0")) if not sur_n.is_empty() else 0.0,
					"min": int(sur_n.attrs.get("min", "2")) if not sur_n.is_empty() else 0,
					"max": int(sur_n.attrs.get("max", sur_n.attrs.get("min", "4"))) if not sur_n.is_empty() else 0,
					"event": _convert_event_node(sur_n) if not sur_n.is_empty() else {},
				},
				"escape_cfg": {
					"enabled": not esc_n.is_empty(),
					"timer": float(esc_n.attrs.get("timer", "30")) if not esc_n.is_empty() else 30.0,
					"chance": float(esc_n.attrs.get("chance", "1.0")) if not esc_n.is_empty() else 0.0,
					"min": int(esc_n.attrs.get("min", "2")) if not esc_n.is_empty() else 0,
					"max": int(esc_n.attrs.get("max", esc_n.attrs.get("min", "4"))) if not esc_n.is_empty() else 0,
					"event": _convert_event_node(esc_n) if not esc_n.is_empty() else {},
				},
				"gotaway_event": _convert_event_node(got_n) if not got_n.is_empty() else {},
				"destroyed_event": _convert_event_node(des_n) if not des_n.is_empty() else {},
				"dead_crew_event": _convert_event_node(dc_n) if not dc_n.is_empty() else {},
				"destroyed_text": resolve_text(_child(des_n, "text"), "Enemy ship destroyed! You salvage scrap from the wreckage."),
				"dead_crew_text": resolve_text(_child(dc_n, "text"), "No life signs remain aboard the enemy ship. You salvage everything intact!"),
			}


func _convert_event_node(n: Dictionary) -> Dictionary:
	var txt_node := _child(n, "text")
	var ev := {
		"load": str(n.attrs.get("load", "")),
		"text": resolve_text(txt_node, ""),
		"text_load": str(txt_node.attrs.get("load", "")) if not txt_node.is_empty() else "",
		"store": not _child(n, "store").is_empty(),
		"distress": not _child(n, "distressBeacon").is_empty(),
		"reveal_map": not _child(n, "reveal_map").is_empty(),
		"secretSector": not _child(n, "secretSector").is_empty(),
		"repair": not _child(n, "repair").is_empty(),
		"has_ship_tag": false,
		"ship": "",
		"hostile": false,
		"autoReward": "",
		"autoRewardLevel": "MED",
		"damage": 0,
		"damage_system": "",
		"damage_effect": "",
		"weapon": "",
		"drone": "",
		"crew": "",
		"crew_amount": 0,
		"crew_name": "",
		"crew_skills": {},
		"augment": "",
		"quest": "",
		"modifyPursuit": 0,
		"item_modify": [],
		"upgrade": {},
		"removeCrew": {},
		"boarders": {},
		"environment": "",
		"status": [],
		"choices": [],
	}
	var q_node := _child(n, "quest")
	if not q_node.is_empty():
		ev.quest = str(q_node.attrs.get("event", ""))
	var ship_node := _child(n, "ship")
	if not ship_node.is_empty():
		ev.has_ship_tag = true
		ev.ship = str(ship_node.attrs.get("load", ""))
		ev.hostile = str(ship_node.attrs.get("hostile", "false")) == "true"
	var ar := _child(n, "autoReward")
	if not ar.is_empty():
		ev.autoReward = str(ar.text).strip_edges()
		ev.autoRewardLevel = str(ar.attrs.get("level", "MED"))
	var dmg := _child(n, "damage")
	if not dmg.is_empty():
		ev.damage = int(dmg.attrs.get("amount", "0"))
		ev.damage_system = str(dmg.attrs.get("system", ""))
		ev.damage_effect = str(dmg.attrs.get("effect", ""))
	var wpn := _child(n, "weapon")
	if not wpn.is_empty():
		ev.weapon = str(wpn.attrs.get("name", ""))
	var drn := _child(n, "drone")
	if not drn.is_empty():
		ev.drone = str(drn.attrs.get("name", ""))
	var cm := _child(n, "crewMember")
	if not cm.is_empty():
		var cm_amt := int(cm.attrs.get("amount", "1"))
		ev.crew_amount = cm_amt
		ev.crew = str(cm.attrs.get("class", "random")) if cm_amt > 0 else ""
		ev.crew_name = resolve_text(cm, "")
		var cskills: Dictionary = {}
		for sk_attr in ["pilot", "engines", "shields", "weapons", "repair", "combat", "all_skills"]:
			if cm.attrs.has(sk_attr):
				cskills[sk_attr] = int(cm.attrs[sk_attr])
		ev.crew_skills = cskills
	var ag := _child(n, "augment")
	if not ag.is_empty():
		ev.augment = str(ag.attrs.get("name", ""))
	var mp := _child(n, "modifyPursuit")
	if not mp.is_empty():
		ev.modifyPursuit = int(mp.attrs.get("amount", "0"))
	var im := _child(n, "item_modify")
	if not im.is_empty():
		var mods: Array = []
		for it in _children(im, "item"):
			mods.append({
				"type": str(it.attrs.get("type", "scrap")),
				"min": int(it.attrs.get("min", "0")),
				"max": int(it.attrs.get("max", it.attrs.get("min", "0"))),
			})
		ev.item_modify = mods
	var upg := _child(n, "upgrade")
	if not upg.is_empty():
		ev.upgrade = {
			"system": str(upg.attrs.get("system", "reactor")),
			"amount": int(upg.attrs.get("amount", "1")),
		}
	var rc := _child(n, "removeCrew")
	if not rc.is_empty():
		var cl_node := _child(rc, "clone")
		ev.removeCrew = {
			"enabled": true,
			"clone": (resolve_text(cl_node, "true") != "false"),
		}
	var bd := _child(n, "boarders")
	if not bd.is_empty():
		ev.boarders = {
			"min": maxi(1, int(bd.attrs.get("min", "1"))),
			"max": maxi(1, int(bd.attrs.get("max", bd.attrs.get("min", "2")))),
			"species": str(bd.attrs.get("class", "human")),
		}
	var env_node := _child(n, "environment")
	if not env_node.is_empty():
		var et := str(env_node.attrs.get("type", "")).to_lower()
		ev.environment = "ion_storm" if et == "storm" else et
	for st_node in _children(n, "status"):
		ev.status.append({
			"type": str(st_node.attrs.get("type", "limit")),
			"target": str(st_node.attrs.get("target", "player")),
			"system": str(st_node.attrs.get("system", "shields")),
			"amount": int(st_node.attrs.get("amount", "1")),
		})

	for ch in _children(n, "choice"):
		var sub_ev := _child(ch, "event")
		var ch_txt_node := _child(ch, "text")
		var ch_req := str(ch.attrs.get("req", ""))
		ev.choices.append({
			"text": resolve_text(ch_txt_node, "Continue..."),
			"text_load": str(ch_txt_node.attrs.get("load", "")) if not ch_txt_node.is_empty() else "",
			"req": ch_req,
			"lvl": int(ch.attrs.get("lvl", "1")),
			"max_lvl": int(ch.attrs.get("max_lvl", "999")),
			"max_group": int(ch.attrs.get("max_group", "-1")),
			"blue": (not ch_req.is_empty()) and (str(ch.attrs.get("blue", "true")) != "false"),
			"hidden": str(ch.attrs.get("hidden", "false")) == "true",
			"event": _convert_event_node(sub_ev) if not sub_ev.is_empty() else {},
		})
	return ev


func resolve_event(event_id_or_dict) -> Dictionary:
	var ev: Dictionary = {}
	if event_id_or_dict is String:
		var id := str(event_id_or_dict)
		if events.has(id):
			ev = events[id].duplicate(true)
		elif event_lists.has(id) and not event_lists[id].is_empty():
			var list: Array = event_lists[id]
			ev = list[randi() % list.size()].duplicate(true)
	elif event_id_or_dict is Dictionary:
		ev = event_id_or_dict.duplicate(true)
	var depth := 0
	while not str(ev.get("load", "")).is_empty() and depth < 6:
		var target := str(ev.load)
		ev.erase("load")
		if events.has(target):
			ev = events[target].duplicate(true)
		elif event_lists.has(target) and not event_lists[target].is_empty():
			var list: Array = event_lists[target]
			ev = list[randi() % list.size()].duplicate(true)
		else:
			break
		depth += 1
	# Dynamically roll <text load="..."/> from <textList> on each resolution!
	var tload := str(ev.get("text_load", ""))
	if not tload.is_empty() and text_lists.has(tload) and not (text_lists[tload] as Array).is_empty():
		var tpool: Array = text_lists[tload]
		ev["text"] = str(tpool[randi() % tpool.size()])
	for ch in ev.get("choices", []):
		var cload := str(ch.get("text_load", ""))
		if not cload.is_empty() and text_lists.has(cload) and not (text_lists[cload] as Array).is_empty():
			var cpool: Array = text_lists[cload]
			ch["text"] = str(cpool[randi() % cpool.size()])
	return ev


# ==================== SHIP LAYOUT PARSER (.txt + .xml) ====================
func get_ship_layout(layout_name: String) -> Dictionary:
	if _layout_cache.has(layout_name):
		return _layout_cache[layout_name]
	var layout := {
		"name": layout_name,
		"x_offset": 0,
		"y_offset": 0,
		"vertical": 0,
		"horizontal": 0,
		"ellipse": {"rx": 320, "ry": 210, "ox": 0, "oy": 0},
		"rooms": [],        # {id, x, y, w, h}
		"doors": [],        # {x, y, room_a, room_b, vertical}
		"img_rect": Rect2(-59, -103, 652, 418),
		"floor_offset": Vector2(45, 93),
		"cloak_offset": Vector2(19, 19),
		"weapon_mounts": [], # {x, y, rotate, mirror, slide}
	}

	var txt_path := "data/%s.txt" % layout_name
	if pkg != null and pkg.is_loaded and pkg.has_file(txt_path):
		var raw_lines := pkg.read_text(txt_path).replace("\r", "").split("\n")
		var lines: Array[String] = []
		for l in raw_lines:
			var s := l.strip_edges()
			if not s.is_empty():
				lines.append(s)
		var i := 0
		while i < lines.size():
			var tok := lines[i]
			if tok == "X_OFFSET" and i + 1 < lines.size():
				layout.x_offset = int(lines[i + 1]); i += 2
			elif tok == "Y_OFFSET" and i + 1 < lines.size():
				layout.y_offset = int(lines[i + 1]); i += 2
			elif tok == "VERTICAL" and i + 1 < lines.size():
				layout.vertical = int(lines[i + 1]); i += 2
			elif tok == "HORIZONTAL" and i + 1 < lines.size():
				layout.horizontal = int(lines[i + 1]); i += 2
			elif tok == "ELLIPSE" and i + 4 < lines.size():
				layout.ellipse = {"rx": int(lines[i + 1]), "ry": int(lines[i + 2]), "ox": int(lines[i + 3]), "oy": int(lines[i + 4])}
				i += 5
			elif tok == "ROOM" and i + 5 < lines.size():
				layout.rooms.append({
					"id": int(lines[i + 1]),
					"x": int(lines[i + 2]),
					"y": int(lines[i + 3]),
					"w": int(lines[i + 4]),
					"h": int(lines[i + 5]),
				})
				i += 6
			elif tok == "DOOR" and i + 5 < lines.size():
				layout.doors.append({
					"x": int(lines[i + 1]),
					"y": int(lines[i + 2]),
					"room_a": int(lines[i + 3]),
					"room_b": int(lines[i + 4]),
					"vertical": int(lines[i + 5]) == 1,
				})
				i += 6
			else:
				i += 1
	else:
		layout = _fallback_layout(layout_name)

	var xml_path := "data/%s.xml" % layout_name
	if pkg != null and pkg.is_loaded and pkg.has_file(xml_path):
		for n in parse_xml_nodes(pkg.read_text(xml_path)):
			if n.tag == "img":
				layout.img_rect = Rect2(
					float(n.attrs.get("x", "0")),
					float(n.attrs.get("y", "0")),
					float(n.attrs.get("w", "500")),
					float(n.attrs.get("h", "340"))
				)
			elif n.tag == "offsets":
				var fl := _child(n, "floor")
				if not fl.is_empty():
					layout.floor_offset = Vector2(float(fl.attrs.get("x", "0")), float(fl.attrs.get("y", "0")))
				var cl := _child(n, "cloak")
				if not cl.is_empty():
					layout.cloak_offset = Vector2(float(cl.attrs.get("x", "0")), float(cl.attrs.get("y", "0")))
			elif n.tag == "weaponMounts":
				layout.weapon_mounts.clear()
				for m in _children(n, "mount"):
					layout.weapon_mounts.append({
						"x": float(m.attrs.get("x", "0")),
						"y": float(m.attrs.get("y", "0")),
						"rotate": str(m.attrs.get("rotate", "true")) == "true",
						"mirror": str(m.attrs.get("mirror", "false")) == "true",
						"slide": str(m.attrs.get("slide", "up")),
					})

	_layout_cache[layout_name] = layout
	return layout


func resolve_ship_blueprint(auto_bp: String, sector_idx: int, sector_id: String = "") -> String:
	if not auto_bp.is_empty() and ships.has(auto_bp):
		return auto_bp
	if not auto_bp.is_empty() and blueprint_lists.has(auto_bp):
		var candidates: Array[String] = []
		var any_valid: Array[String] = []
		var sec_1based := sector_idx + 1
		for item in blueprint_lists[auto_bp]:
			var sid := str(item)
			if ships.has(sid):
				any_valid.append(sid)
				var bp: Dictionary = ships[sid]
				var min_s := int(bp.get("minSector", 0))
				var max_s := int(bp.get("maxSector", 8))
				if min_s <= sec_1based and (max_s <= 0 or sec_1based <= max_s):
					candidates.append(sid)
		if not candidates.is_empty():
			return candidates[randi() % candidates.size()]
		if not any_valid.is_empty():
			return any_valid[randi() % any_valid.size()]
	return pick_enemy_ship_id(sector_idx, sector_id)


static func get_effective_reward_sector(sector_idx: int, diff: int) -> int:
	# Authentic FTL 1.6 EventGenerator::CreateAutoReward (0x5dff9d..0x5dffc2, 0x5e0754):
	# Easy (0) = sector_idx + 1, Normal (1) = sector_idx, Hard (2) = max(0, sector_idx - 1)
	var s := maxi(0, sector_idx)
	if diff <= 0:
		return s + 1
	if diff >= 2:
		return maxi(0, s - 1)
	return s


static func _roll_single_scrap_reward(res_kind: String, lvl_idx: int, eff_sector: int) -> int:
	var lv := clampi(lvl_idx, 0, 2)
	match res_kind:
		"scrap":
			var pair: Array = REWARD_SCRAP_MULT[lv]
			var lo_i := int(round(float(pair[0]) * REWARD_SCRAP_SCALE))
			var hi_i := int(round(float(pair[1]) * REWARD_SCRAP_SCALE))
			var pick_i := randi_range(mini(lo_i, hi_i), maxi(lo_i, hi_i))
			var base_sc := float(15 + 6 * eff_sector)
			return int((float(pick_i) / REWARD_SCRAP_SCALE) * base_sc)
		"fuel":
			var fp: Array = REWARD_FUEL_RANGE[lv]
			return randi_range(int(fp[0]), int(fp[1]))
		"missiles":
			var mp: Array = REWARD_MISSILES_RANGE[lv]
			return randi_range(int(mp[0]), int(mp[1]))
		"droneparts", "drones":
			var dp: Array = REWARD_DRONES_RANGE[lv]
			return randi_range(int(dp[0]), int(dp[1]))
	return 0


func roll_auto_reward(reward_type: String, level_str: String, sector_idx: int, diff: int) -> Dictionary:
	# Authentic FTL 1.6 EventGenerator::CreateScrapReward & CreateAutoReward (0x5dfc90..0x5e0d50)
	var rt := reward_type.strip_edges().to_lower()
	var lv_upper := level_str.strip_edges().to_upper()
	var lv := 1
	if lv_upper == "LOW":
		lv = 0
	elif lv_upper == "HIGH":
		lv = 2
	elif lv_upper == "RANDOM":
		lv = randi() % 3 # 0x5e0766..0x5e0795: rand() % 3
	var eff_sec := get_effective_reward_sector(sector_idx, diff)
	var out := {"scrap": 0, "fuel": 0, "missiles": 0, "drones": 0, "weapon": "", "drone": "", "augment": ""}
	var res_pool := ["fuel", "missiles", "drones"]
	match rt:
		"scrap_only":
			out.scrap = _roll_single_scrap_reward("scrap", lv, eff_sec)
		"fuel_only":
			out.fuel = _roll_single_scrap_reward("fuel", lv, eff_sec)
		"missiles_only":
			out.missiles = _roll_single_scrap_reward("missiles", lv, eff_sec)
		"droneparts_only", "drones_only":
			out.drones = _roll_single_scrap_reward("droneparts", lv, eff_sec)
		"fuel":
			out.scrap = _roll_single_scrap_reward("scrap", 0, eff_sec)
			out.fuel = _roll_single_scrap_reward("fuel", lv, eff_sec)
		"missiles":
			out.scrap = _roll_single_scrap_reward("scrap", 0, eff_sec)
			out.missiles = _roll_single_scrap_reward("missiles", lv, eff_sec)
		"droneparts", "drones":
			out.scrap = _roll_single_scrap_reward("scrap", 0, eff_sec)
			out.drones = _roll_single_scrap_reward("droneparts", lv, eff_sec)
		"stuff":
			out.scrap = _roll_single_scrap_reward("scrap", 0, eff_sec)
			for _k in range(2):
				var rk: String = res_pool[randi() % 3]
				out[rk] = int(out[rk]) + _roll_single_scrap_reward(rk, lv, eff_sec)
		"weapon":
			out.scrap = _roll_single_scrap_reward("scrap", lv, eff_sec)
			var ws := pick_store_weapons(1)
			if not ws.is_empty():
				out.weapon = ws[0]
		"drone":
			out.scrap = _roll_single_scrap_reward("scrap", lv, eff_sec)
			var ds := pick_store_drones(1)
			if not ds.is_empty():
				out.drone = ds[0]
		"augment":
			out.scrap = _roll_single_scrap_reward("scrap", lv, eff_sec)
			var ags := pick_store_augments(1)
			if not ags.is_empty():
				out.augment = ags[0]
		"item":
			out.scrap = _roll_single_scrap_reward("scrap", lv, eff_sec)
			var cat := randi() % 3
			if cat == 0:
				var ws2 := pick_store_weapons(1)
				if not ws2.is_empty(): out.weapon = ws2[0]
			elif cat == 1:
				var ds2 := pick_store_drones(1)
				if not ds2.is_empty(): out.drone = ds2[0]
			else:
				var ags2 := pick_store_augments(1)
				if not ags2.is_empty(): out.augment = ags2[0]
		_: # "standard" and fallback
			out.scrap = _roll_single_scrap_reward("scrap", lv, eff_sec)
			for _k in range(2):
				var rk2: String = res_pool[randi() % 3]
				out[rk2] = int(out[rk2]) + _roll_single_scrap_reward(rk2, 0, eff_sec)
			if lv == 2 and randf() < 0.03:
				var ws3 := pick_store_weapons(1)
				if not ws3.is_empty():
					out.weapon = ws3[0]
	return out


func pick_enemy_ship_id(sector_idx: int, sector_id: String = "") -> String:
	var pool: Array[String] = []
	var sec_upper := sector_id.to_upper()
	if sec_upper.contains("MANTIS"):
		pool.append_array(["MANTIS_SCOUT", "MANTIS_FIGHTER", "MANTIS_BOMBER"])
	elif sec_upper.contains("ROCK"):
		pool.append_array(["ROCK_SCOUT", "ROCK_FIGHT", "ROCK_ASSAULT"])
	elif sec_upper.contains("ENGI"):
		pool.append_array(["CIRCLE_SCOUT", "CIRCLE_BOMBER", "AUTO_BASIC", "REBEL_SKINNY"])
	elif sec_upper.contains("ZOLTAN"):
		pool.append_array(["ENERGY_FIGHTER", "ENERGY_BOMBER", "REBEL_SKINNY"])
	elif sec_upper.contains("SLUG") or sec_upper.contains("NEBULA"):
		pool.append_array(["JELLY_BUTTON", "JELLY_CROISSANT", "JELLY_TRUFFLE"])
	elif sec_upper.contains("ANAEROBIC") or sec_upper.contains("LANIUS"):
		pool.append_array(["ANAEROBIC_SCOUT", "ANAEROBIC_BOMBER"])
	else:
		pool.append_array(["REBEL_SKINNY", "REBEL_FAT", "AUTO_BASIC", "AUTO_ASSAULT", "FED_SCOUT", "MANTIS_SCOUT"])

	var valid: Array[String] = []
	var sec_1based := sector_idx + 1
	for id in pool:
		if ships.has(id):
			var bp: Dictionary = ships[id]
			var min_s := int(bp.get("minSector", 0))
			var max_s := int(bp.get("maxSector", 8))
			if min_s <= sec_1based and (max_s <= 0 or sec_1based <= max_s):
				valid.append(id)
	if valid.is_empty():
		for id in ["REBEL_SKINNY", "REBEL_FAT", "AUTO_BASIC"]:
			if ships.has(id):
				valid.append(id)
	if valid.is_empty():
		return "REBEL_SKINNY"
	return valid[randi() % valid.size()]


func get_effective_rarity(item_id: String, base_rarity: int, sector_id: String = "") -> int:
	# Authentic FTL 1.6 BlueprintManager rarity + sector_data.xml <rarityList> override (0x5e9015 / 0x882a1a)
	if not sector_id.is_empty() and sectors.has(sector_id):
		var rmap: Dictionary = sectors[sector_id].get("rarity_list", {})
		if rmap.has(item_id):
			return int(rmap[item_id])
	return base_rarity


static func _weighted_pick_unique(candidates: Array, weights: Array[float], count: int) -> Array[String]:
	var rem_ids: Array[String] = []
	var rem_w: Array[float] = []
	for i in range(candidates.size()):
		if weights[i] > 0.0:
			rem_ids.append(str(candidates[i]))
			rem_w.append(weights[i])
	var out: Array[String] = []
	var want := mini(count, rem_ids.size())
	for _k in range(want):
		var total_w := 0.0
		for w in rem_w:
			total_w += w
		if total_w <= 0.0:
			break
		var roll := randf() * total_w
		var chosen := rem_ids.size() - 1
		var acc := 0.0
		for j in range(rem_ids.size()):
			acc += rem_w[j]
			if roll <= acc:
				chosen = j
				break
		out.append(rem_ids[chosen])
		rem_ids.remove_at(chosen)
		rem_w.remove_at(chosen)
	return out


func pick_store_weapons(count: int = 3, sector_id: String = "") -> Array[String]:
	var ids: Array[String] = []
	var ws: Array[float] = []
	for wid in weapons.keys():
		var w: Dictionary = weapons[wid]
		var sid_s := str(wid)
		if sid_s.begins_with("ARTILLERY_") or int(w.get("cost", 0)) < 15:
			continue
		var eff_r := get_effective_rarity(sid_s, int(w.get("rarity", 0)), sector_id)
		if eff_r >= 1:
			ids.append(sid_s)
			ws.append(1.0 / float(eff_r))
	return _weighted_pick_unique(ids, ws, count)


func pick_store_drones(count: int = 2, sector_id: String = "") -> Array[String]:
	var ids: Array[String] = []
	var ws: Array[float] = []
	for did in drones.keys():
		var d: Dictionary = drones[did]
		var did_s := str(did)
		if int(d.get("cost", 0)) < 15:
			continue
		var eff_r := get_effective_rarity(did_s, int(d.get("rarity", 0)), sector_id)
		if eff_r >= 1:
			ids.append(did_s)
			ws.append(1.0 / float(eff_r))
	return _weighted_pick_unique(ids, ws, count)


func pick_store_augments(count: int = 2, sector_id: String = "") -> Array[String]:
	var ids: Array[String] = []
	var ws: Array[float] = []
	for aid in augments.keys():
		var a: Dictionary = augments[aid]
		var aid_s := str(aid)
		if int(a.get("cost", 0)) < 15:
			continue
		var eff_r := get_effective_rarity(aid_s, int(a.get("rarity", 0)), sector_id)
		if eff_r >= 1:
			ids.append(aid_s)
			ws.append(1.0 / float(eff_r))
	return _weighted_pick_unique(ids, ws, count)


func pick_store_crew(count: int = 3, sector_id: String = "") -> Array[String]:
	var ids: Array[String] = []
	var ws: Array[float] = []
	for sp in ["human", "engi", "mantis", "rock", "energy", "slug", "anaerobic", "crystal"]:
		if not crew_species.has(sp):
			continue
		var base_r := int(crew_species[sp].get("rarity", 0))
		if sp == "crystal" and sector_id != "CRYSTAL_HOME":
			base_r = 0
		var eff_r := get_effective_rarity(sp, base_r, sector_id)
		if eff_r >= 1:
			ids.append(sp)
			ws.append(1.0 / float(eff_r))
	if ids.is_empty():
		ids = ["human"]
		ws = [1.0]
	var out: Array[String] = []
	var total_w := 0.0
	for w in ws:
		total_w += w
	for _i in range(maxi(1, count)):
		var roll := randf() * total_w
		var acc := 0.0
		var pick := ids[0]
		for j in range(ids.size()):
			acc += ws[j]
			if roll <= acc:
				pick = ids[j]
				break
		out.append(pick)
	return out


# ==================== BUILT-IN STANDALONE DATA (zero ftl.dat.vanilla dependency) ====================
func _install_builtin_fallback() -> void:
	for sname in ["shields", "engines", "oxygen", "weapons", "drones", "medbay", "clonebay", "teleporter", "cloaking", "pilot", "sensors", "doors", "artillery", "hacking", "mind", "battery"]:
		var max_p := 8 if sname in ["shields", "engines", "weapons", "drones"] else (4 if sname == "artillery" else (2 if sname == "battery" else 3))
		var costs: Array[int] = [20, 30, 40, 60, 80, 100, 120]
		systems[sname] = {
			"id": sname, "type": sname, "title": sname.capitalize(), "desc": "",
			"startPower": 1, "maxPower": max_p, "cost": 60, "rarity": 1, "upgradeCost": costs,
		}
	for cname in CREW_BASE_STATS.keys():
		var st: Dictionary = CREW_BASE_STATS[cname]
		crew_species[cname] = {
			"id": cname, "title": cname.capitalize(), "short": cname.capitalize(), "desc": "",
			"cost": 45, "rarity": 1, "powers": [],
			"max_hp": st.max_hp, "move": st.move, "repair": st.repair, "combat": st.combat,
			"fire_immune": st.fire_immune, "no_o2": st.no_o2, "bonus_power": st.bonus_power,
			"skill_rate": st.skill_rate, "color": st.color,
		}

	# Load full self-contained res://data/standalone_data.json (10 playable cruisers, 13 enemy/boss ships, 28 weapons, 9 drones, 19 augments, 10 layouts, 11 sectors, 10 events)
	if FileAccess.file_exists("res://data/standalone_data.json"):
		var raw := FileAccess.get_file_as_string("res://data/standalone_data.json")
		var parsed = JSON.parse_string(raw)
		if parsed is Dictionary:
			for wid in parsed.get("weapons", {}).keys():
				var w: Dictionary = (parsed.weapons[wid] as Dictionary).duplicate(true)
				var ca = w.get("color", [1.0, 0.28, 0.22])
				if ca is Array and ca.size() >= 3:
					w["color"] = Color(float(ca[0]), float(ca[1]), float(ca[2]), 1.0)
				weapons[str(wid)] = w
			for did in parsed.get("drones", {}).keys():
				drones[str(did)] = (parsed.drones[did] as Dictionary).duplicate(true)
			for aid in parsed.get("augments", {}).keys():
				augments[str(aid)] = (parsed.augments[aid] as Dictionary).duplicate(true)
			for sid in parsed.get("ships", {}).keys():
				ships[str(sid)] = (parsed.ships[sid] as Dictionary).duplicate(true)
			for eid in parsed.get("events", {}).keys():
				events[str(eid)] = (parsed.events[eid] as Dictionary).duplicate(true)
			for seid in parsed.get("ship_events", {}).keys():
				ship_events[str(seid)] = (parsed.ship_events[seid] as Dictionary).duplicate(true)
			for stk in parsed.get("sector_types", {}).keys():
				var arr: Array[String] = []
				for item in parsed.sector_types[stk]:
					arr.append(str(item))
				sector_types[str(stk)] = arr
			for scid in parsed.get("sectors", {}).keys():
				sectors[str(scid)] = (parsed.sectors[scid] as Dictionary).duplicate(true)
			_standalone_layouts.clear()
			for lname in parsed.get("layouts", {}).keys():
				var ld: Dictionary = (parsed.layouts[lname] as Dictionary).duplicate(true)
				var ir = ld.get("img_rect", [-40, -50, 420, 300])
				if ir is Array and ir.size() >= 4:
					ld["img_rect"] = Rect2(float(ir[0]), float(ir[1]), float(ir[2]), float(ir[3]))
				var fo = ld.get("floor_offset", [0, 0])
				if fo is Array and fo.size() >= 2:
					ld["floor_offset"] = Vector2(float(fo[0]), float(fo[1]))
				var co = ld.get("cloak_offset", [0, 0])
				if co is Array and co.size() >= 2:
					ld["cloak_offset"] = Vector2(float(co[0]), float(co[1]))
				_standalone_layouts[str(lname)] = ld
			_ensure_artillery_weapon_fallbacks()
			return
	weapons["LASER_BURST_2"] = {
		"id": "LASER_BURST_2", "type": "LASER", "title": "Burst Laser Mark II", "short": "Burst Laser II",
		"desc": "Fires 3 lasers dealing 1 damage each.", "damage": 1, "sysDamage": 0, "persDamage": 0,
		"ion": 0, "shots": 3, "sp": 0, "fireChance": 1, "breachChance": 0, "stunChance": 0,
		"missiles": 0, "cooldown": 12.0, "power": 2, "cost": 80, "rarity": 2, "speed": 60.0,
		"length": 0.0, "radius": 0.0, "image": "laser_light1", "weaponArt": "laser_burst_3",
		"color": Color(1.0, 0.25, 0.2), "launchSounds": ["lightLaser1"], "hitShieldSounds": ["hitShield1"],
		"hitShipSounds": ["hitHull2"], "missSounds": ["miss"],
	}
	weapons["MISSILES_2_PLAYER"] = {
		"id": "MISSILES_2_PLAYER", "type": "MISSILES", "title": "Artemis Missile", "short": "Artemis",
		"desc": "Pierces all shields and deals 2 damage.", "damage": 2, "sysDamage": 0, "persDamage": 0,
		"ion": 0, "shots": 1, "sp": 5, "fireChance": 1, "breachChance": 1, "stunChance": 0,
		"missiles": 1, "cooldown": 11.0, "power": 1, "cost": 38, "rarity": 0, "speed": 35.0,
		"length": 0.0, "radius": 0.0, "image": "missile_2", "weaponArt": "missiles_2",
		"color": Color(1.0, 0.72, 0.2), "launchSounds": ["smallMissile1"], "hitShieldSounds": ["hitHull1"],
		"hitShipSounds": ["smallExplosion"], "missSounds": ["miss"],
	}
	weapons["BEAM_2"] = {
		"id": "BEAM_2", "type": "BEAM", "title": "Halberd Beam", "short": "Halberd",
		"desc": "Powerful beam dealing 2 damage per room.", "damage": 2, "sysDamage": 0, "persDamage": 0,
		"ion": 0, "shots": 1, "sp": 0, "fireChance": 1, "breachChance": 0, "stunChance": 0,
		"missiles": 0, "cooldown": 17.0, "power": 3, "cost": 65, "rarity": 2, "speed": 5.0,
		"length": 90.0, "radius": 0.0, "image": "beam_contact", "weaponArt": "beam_2",
		"color": Color(1.0, 0.2, 0.15), "launchSounds": ["beam2"], "hitShieldSounds": [],
		"hitShipSounds": [], "missSounds": [],
	}
	weapons["ION_1"] = {
		"id": "ION_1", "type": "LASER", "title": "Ion Blast", "short": "Ion Blast",
		"desc": "Deals 1 ion damage to shields or systems.", "damage": 0, "sysDamage": 0, "persDamage": 0,
		"ion": 1, "shots": 1, "sp": 0, "fireChance": 0, "breachChance": 0, "stunChance": 1,
		"missiles": 0, "cooldown": 8.0, "power": 1, "cost": 30, "rarity": 1, "speed": 35.0,
		"length": 0.0, "radius": 0.0, "image": "ion_1_shot", "weaponArt": "ion_1",
		"color": Color(0.35, 0.85, 1.0), "launchSounds": ["ionShoot1"], "hitShieldSounds": ["ionHit1"],
		"hitShipSounds": ["ionHit1"], "missSounds": ["miss"],
	}
	_ensure_artillery_weapon_fallbacks()


func _ensure_artillery_weapon_fallbacks() -> void:
	var defs := {
		"ARTILLERY_FED": {"id": "ARTILLERY_FED", "type": "BEAM", "title": "Artillery Beam", "short": "Artillery Beam", "damage": 1, "sysDamage": 0, "persDamage": 0, "ion": 0, "shots": 1, "sp": 5, "fireChance": 1, "breachChance": 0, "stunChance": 0, "missiles": 0, "cooldown": 40.0, "power": 1, "cost": 0, "rarity": 0, "speed": 13.0, "length": 500.0, "radius": 0.0, "image": "beam_contact", "weaponArt": "artillery_fed", "color": Color("ff4422"), "launchSounds": ["beam1"], "hitShieldSounds": ["hitShield1"], "hitShipSounds": ["hitHull2"], "missSounds": ["miss"]},
		"ARTILLERY_FED_C": {"id": "ARTILLERY_FED_C", "type": "BURST", "title": "Flak Artillery", "short": "Flak Art.", "damage": 1, "sysDamage": 0, "persDamage": 0, "ion": 0, "shots": 7, "sp": 0, "fireChance": 0, "breachChance": 0, "stunChance": 0, "missiles": 0, "cooldown": 40.0, "power": 3, "cost": 75, "rarity": 0, "speed": 26.0, "length": 0.0, "radius": 35.0, "image": "debris_large", "weaponArt": "artillery_fed", "color": Color("ff9e42"), "launchSounds": ["flak"], "hitShieldSounds": ["hitShield1"], "hitShipSounds": ["hitHull2"], "missSounds": ["miss"]},
		"ARTILLERY_BOSS_1": {"id": "ARTILLERY_BOSS_1", "type": "LASER", "title": "Boss Laser", "short": "Boss Laser", "damage": 1, "sysDamage": 0, "persDamage": 0, "ion": 0, "shots": 3, "sp": 0, "fireChance": 1, "breachChance": 1, "stunChance": 0, "missiles": 0, "cooldown": 20.0, "power": 1, "cost": 55, "rarity": 0, "speed": 60.0, "length": 0.0, "radius": 0.0, "image": "laser_heavy1", "weaponArt": "boss_1", "color": Color(1.0, 0.35, 0.2), "launchSounds": ["lightLaser1"], "hitShieldSounds": ["hitShield1"], "hitShipSounds": ["hitHull1"], "missSounds": ["miss"]},
		"ARTILLERY_BOSS_2": {"id": "ARTILLERY_BOSS_2", "type": "MISSILES", "title": "Boss Missile", "short": "Boss M.", "damage": 1, "sysDamage": 0, "persDamage": 0, "ion": 0, "shots": 3, "sp": 5, "fireChance": 3, "breachChance": 2, "stunChance": 0, "missiles": 0, "cooldown": 23.0, "power": 1, "cost": 80, "rarity": 0, "speed": 38.0, "length": 0.0, "radius": 0.0, "image": "missile_1", "weaponArt": "boss_2", "color": Color(1.0, 0.72, 0.2), "launchSounds": ["smallMissile1"], "hitShieldSounds": ["hitShield1"], "hitShipSounds": ["smallExplosion"], "missSounds": ["miss"]},
		"ARTILLERY_BOSS_3": {"id": "ARTILLERY_BOSS_3", "type": "BEAM", "title": "Boss Beam", "short": "Boss Beam", "damage": 2, "sysDamage": 0, "persDamage": 0, "ion": 0, "shots": 1, "sp": 0, "fireChance": 0, "breachChance": 0, "stunChance": 0, "missiles": 0, "cooldown": 26.0, "power": 1, "cost": 70, "rarity": 0, "speed": 10.0, "length": 100.0, "radius": 0.0, "image": "beam_contact", "weaponArt": "boss_3", "color": Color(1.0, 0.2, 0.15), "launchSounds": ["beam2"], "hitShieldSounds": ["hitShield1"], "hitShipSounds": ["hitHull2"], "missSounds": ["miss"]},
		"ARTILLERY_BOSS_4": {"id": "ARTILLERY_BOSS_4", "type": "LASER", "title": "Boss Ion", "short": "Boss Ion", "damage": 0, "sysDamage": 0, "persDamage": 0, "ion": 1, "shots": 3, "sp": 0, "fireChance": 0, "breachChance": 0, "stunChance": 0, "missiles": 0, "cooldown": 28.0, "power": 1, "cost": 40, "rarity": 0, "speed": 40.0, "length": 0.0, "radius": 0.0, "image": "ion_4_shot", "weaponArt": "boss_4", "color": Color(0.35, 0.85, 1.0), "launchSounds": ["ionShoot1"], "hitShieldSounds": ["ionShields1"], "hitShipSounds": ["ionHit1"], "missSounds": ["miss"]},
	}
	for wid in defs.keys():
		if not weapons.has(wid):
			weapons[wid] = defs[wid]
	drones["COMBAT_1"] = {
		"id": "COMBAT_1", "type": "COMBAT", "title": "Combat Drone Mark I", "short": "Combat I",
		"desc": "Orbits enemy ship firing lasers.", "power": 2, "cooldown": 1000.0, "speed": 15.0,
		"cost": 50, "rarity": 1, "droneImage": "drone_combat", "weaponBlueprint": "LASER_BURST_2",
	}
	drones["DEFENSE_1"] = {
		"id": "DEFENSE_1", "type": "DEFENSE", "title": "Defense Drone Mark I", "short": "Defense I",
		"desc": "Shoots down incoming missiles.", "power": 2, "cooldown": 1000.0, "speed": 5.0,
		"cost": 50, "rarity": 1, "droneImage": "drone_defense", "weaponBlueprint": "",
	}
	ships["PLAYER_SHIP_HARD"] = {
		"id": "PLAYER_SHIP_HARD", "layout": "kestral", "img": "kestral",
		"class_name": "Kestrel Cruiser", "name": "The Kestrel",
		"desc": "This class of ship was decommissioned from Federation service years ago. Reliable and well-balanced.",
		"systems": {
			"pilot": {"power": 1, "max": 3, "room": 0, "start": true, "img": "room_pilot", "slot_dir": "right", "slot_num": 0},
			"doors": {"power": 1, "max": 3, "room": 2, "start": true, "img": "room_doors", "slot_dir": "up", "slot_num": 0},
			"sensors": {"power": 1, "max": 3, "room": 3, "start": true, "img": "room_sensors", "slot_dir": "down", "slot_num": 1},
			"medbay": {"power": 1, "max": 3, "room": 4, "start": true, "img": "room_medbay", "slot_dir": "up", "slot_num": 0},
			"oxygen": {"power": 1, "max": 3, "room": 13, "start": true, "img": "room_oxygen", "slot_dir": "up", "slot_num": 0},
			"shields": {"power": 2, "max": 8, "room": 5, "start": true, "img": "room_shields", "slot_dir": "left", "slot_num": 0},
			"engines": {"power": 2, "max": 8, "room": 14, "start": true, "img": "room_engines", "slot_dir": "down", "slot_num": 2},
			"weapons": {"power": 3, "max": 8, "room": 10, "start": true, "img": "room_weapons", "slot_dir": "up", "slot_num": 1},
		},
		"weaponSlots": 4, "droneSlots": 2,
		"weapons": ["LASER_BURST_2", "MISSILES_2_PLAYER"],
		"weaponListLoad": "", "weaponListCount": 2, "missiles": 8,
		"drones": [], "droneListLoad": "", "droneParts": 2,
		"health": 30, "maxPower": 8,
		"crew": ["human", "human", "human"], "augments": [],
		"minSector": 0, "maxSector": 8, "boardingAI": "sabotage",
	}
	ships["REBEL_SKINNY"] = {
		"id": "REBEL_SKINNY", "layout": "rebel_long", "img": "rebel_long",
		"class_name": "Rebel Fighter", "name": "Rebel Fighter", "desc": "Standard Rebel patrol vessel.",
		"systems": {
			"pilot": {"power": 1, "max": 3, "room": 0, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
			"shields": {"power": 2, "max": 8, "room": 1, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
			"weapons": {"power": 2, "max": 8, "room": 2, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
			"engines": {"power": 2, "max": 8, "room": 3, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
			"oxygen": {"power": 1, "max": 3, "room": 4, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
		},
		"weaponSlots": 3, "droneSlots": 1,
		"weapons": ["LASER_BURST_2"], "weaponListLoad": "", "weaponListCount": 1, "missiles": 4,
		"drones": [], "droneListLoad": "", "droneParts": 1,
		"health": 10, "maxPower": 8, "crew": ["human", "human"], "augments": [],
		"minSector": 0, "maxSector": 8, "boardingAI": "sabotage",
	}
	ships["BOSS_1"] = {
		"id": "BOSS_1", "layout": "boss_1", "img": "boss_1",
		"class_name": "Rebel Flagship", "name": "Rebel Flagship (Phase 1)", "desc": "The massive Rebel Flagship.",
		"systems": {
			"pilot": {"power": 3, "max": 3, "room": 0, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
			"shields": {"power": 8, "max": 8, "room": 1, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
			"weapons": {"power": 6, "max": 8, "room": 2, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
			"engines": {"power": 4, "max": 8, "room": 3, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
			"oxygen": {"power": 2, "max": 3, "room": 4, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
			"cloaking": {"power": 3, "max": 3, "room": 5, "start": true, "img": "", "slot_dir": "up", "slot_num": 0},
		},
		"weaponSlots": 4, "droneSlots": 2,
		"weapons": ["LASER_BURST_2", "MISSILES_2_PLAYER", "BEAM_2", "ION_1"],
		"weaponListLoad": "", "weaponListCount": 4, "missiles": 20,
		"drones": ["COMBAT_1"], "droneListLoad": "", "droneParts": 10,
		"health": 20, "maxPower": 26, "crew": ["human", "human", "human", "human", "human"], "augments": [],
		"minSector": 7, "maxSector": 8, "boardingAI": "sabotage",
	}
	sector_types["CIVILIAN"] = ["CIVILIAN_SECTOR", "ENGI_SECTOR", "ZOLTAN_SECTOR"]
	sector_types["HOSTILE"] = ["REBEL_SECTOR", "PIRATE_SECTOR", "MANTIS_SECTOR", "ROCK_SECTOR"]
	sector_types["NEBULA"] = ["NEBULA_SECTOR", "SLUG_SECTOR"]
	for sid in ["CIVILIAN_SECTOR", "ENGI_SECTOR", "ZOLTAN_SECTOR", "REBEL_SECTOR", "PIRATE_SECTOR", "MANTIS_SECTOR", "ROCK_SECTOR", "NEBULA_SECTOR", "SLUG_SECTOR", "FINAL"]:
		sectors[sid] = {
			"id": sid, "minSector": 0, "unique": false,
			"names": [sid.replace("_", " ").capitalize()],
			"tracks": ["civilian"], "events": [], "startEvent": "START_BEACON",
		}


func _fallback_layout(layout_name: String) -> Dictionary:
	if _standalone_layouts.has(layout_name):
		return (_standalone_layouts[layout_name] as Dictionary).duplicate(true)
	if layout_name == "kestral":
		return {
			"name": "kestral", "x_offset": 0, "y_offset": 2, "vertical": 0, "horizontal": 0,
			"ellipse": {"rx": 350, "ry": 220, "ox": -30, "oy": 0},
			"rooms": [
				{"id": 0, "x": 14, "y": 2, "w": 1, "h": 2},
				{"id": 1, "x": 12, "y": 2, "w": 2, "h": 2},
				{"id": 2, "x": 10, "y": 2, "w": 2, "h": 1},
				{"id": 3, "x": 10, "y": 3, "w": 2, "h": 1},
				{"id": 4, "x": 8, "y": 1, "w": 2, "h": 2},
				{"id": 5, "x": 8, "y": 3, "w": 2, "h": 2},
				{"id": 6, "x": 6, "y": 0, "w": 2, "h": 1},
				{"id": 7, "x": 6, "y": 1, "w": 2, "h": 2},
				{"id": 8, "x": 6, "y": 3, "w": 2, "h": 2},
				{"id": 9, "x": 6, "y": 5, "w": 2, "h": 1},
				{"id": 10, "x": 4, "y": 2, "w": 2, "h": 2},
				{"id": 11, "x": 3, "y": 1, "w": 2, "h": 1},
				{"id": 12, "x": 3, "y": 4, "w": 2, "h": 1},
				{"id": 13, "x": 1, "y": 1, "w": 2, "h": 1},
				{"id": 14, "x": 1, "y": 2, "w": 2, "h": 2},
				{"id": 15, "x": 1, "y": 4, "w": 2, "h": 1},
				{"id": 16, "x": 0, "y": 2, "w": 1, "h": 2},
			],
			"doors": [
				{"x": 14, "y": 3, "room_a": 0, "room_b": 1, "vertical": true},
				{"x": 12, "y": 2, "room_a": 1, "room_b": 2, "vertical": true},
				{"x": 12, "y": 3, "room_a": 1, "room_b": 3, "vertical": true},
				{"x": 10, "y": 2, "room_a": 2, "room_b": 4, "vertical": true},
				{"x": 10, "y": 3, "room_a": 3, "room_b": 5, "vertical": true},
				{"x": 8, "y": 3, "room_a": 4, "room_b": 5, "vertical": false},
				{"x": 8, "y": 1, "room_a": 4, "room_b": 7, "vertical": true},
				{"x": 8, "y": 4, "room_a": 5, "room_b": 8, "vertical": true},
				{"x": 7, "y": 1, "room_a": 6, "room_b": 7, "vertical": false},
				{"x": 7, "y": 5, "room_a": 8, "room_b": 9, "vertical": false},
				{"x": 6, "y": 2, "room_a": 7, "room_b": 10, "vertical": true},
				{"x": 6, "y": 3, "room_a": 8, "room_b": 10, "vertical": true},
				{"x": 4, "y": 2, "room_a": 10, "room_b": 11, "vertical": false},
				{"x": 4, "y": 4, "room_a": 10, "room_b": 12, "vertical": false},
				{"x": 3, "y": 1, "room_a": 11, "room_b": 13, "vertical": true},
				{"x": 3, "y": 4, "room_a": 12, "room_b": 15, "vertical": true},
				{"x": 2, "y": 2, "room_a": 13, "room_b": 14, "vertical": false},
				{"x": 2, "y": 4, "room_a": 14, "room_b": 15, "vertical": false},
				{"x": 1, "y": 2, "room_a": 14, "room_b": 16, "vertical": true},
				{"x": 0, "y": 2, "room_a": 16, "room_b": -1, "vertical": true},
				{"x": 0, "y": 3, "room_a": 16, "room_b": -1, "vertical": true},
			],
			"img_rect": Rect2(-59, -103, 652, 418),
			"floor_offset": Vector2(45, 93),
			"cloak_offset": Vector2(19, 19),
			"weapon_mounts": [
				{"x": 540, "y": 155, "rotate": true, "mirror": true, "slide": "up"},
				{"x": 540, "y": 262, "rotate": true, "mirror": false, "slide": "down"},
				{"x": 390, "y": 122, "rotate": true, "mirror": true, "slide": "up"},
				{"x": 390, "y": 294, "rotate": true, "mirror": false, "slide": "down"},
			],
		}
	return {
		"name": layout_name, "x_offset": 0, "y_offset": 0, "vertical": 0, "horizontal": 0,
		"ellipse": {"rx": 240, "ry": 170, "ox": 0, "oy": 0},
		"rooms": [
			{"id": 0, "x": 4, "y": 1, "w": 2, "h": 2},
			{"id": 1, "x": 2, "y": 0, "w": 2, "h": 2},
			{"id": 2, "x": 2, "y": 2, "w": 2, "h": 2},
			{"id": 3, "x": 0, "y": 1, "w": 2, "h": 2},
			{"id": 4, "x": 0, "y": 3, "w": 2, "h": 1},
			{"id": 5, "x": 4, "y": 3, "w": 2, "h": 1},
		],
		"doors": [
			{"x": 4, "y": 1, "room_a": 0, "room_b": 1, "vertical": true},
			{"x": 4, "y": 2, "room_a": 0, "room_b": 2, "vertical": true},
			{"x": 2, "y": 2, "room_a": 1, "room_b": 2, "vertical": false},
			{"x": 2, "y": 1, "room_a": 1, "room_b": 3, "vertical": true},
			{"x": 2, "y": 2, "room_a": 2, "room_b": 3, "vertical": true},
			{"x": 1, "y": 3, "room_a": 3, "room_b": 4, "vertical": false},
			{"x": 5, "y": 3, "room_a": 0, "room_b": 5, "vertical": false},
		],
		"img_rect": Rect2(-40, -60, 320, 260),
		"floor_offset": Vector2(0, 0),
		"cloak_offset": Vector2(0, 0),
		"weapon_mounts": [
			{"x": 210, "y": 70, "rotate": true, "mirror": true, "slide": "up"},
			{"x": 210, "y": 190, "rotate": true, "mirror": false, "slide": "down"},
			{"x": 140, "y": 50, "rotate": true, "mirror": true, "slide": "up"},
			{"x": 140, "y": 210, "rotate": true, "mirror": false, "slide": "down"},
		],
	}


const USER_WEAPON_OVERRIDES_PATH := "user://ftl_weapon_overrides.json"

func load_user_weapon_overrides(custom_path: String = USER_WEAPON_OVERRIDES_PATH) -> int:
	if not FileAccess.file_exists(custom_path):
		return 0
	var raw := FileAccess.get_file_as_string(custom_path)
	if raw.strip_edges().is_empty():
		return 0
	var parsed_v: Variant = JSON.parse_string(raw)
	if not (parsed_v is Dictionary):
		return 0
	var parsed: Dictionary = parsed_v
	return apply_weapon_overrides_from_dict(parsed)


func apply_weapon_overrides_from_dict(ov_root: Dictionary) -> int:
	var applied := 0
	var wmap_v: Variant = ov_root.get("weapons", ov_root)
	if not (wmap_v is Dictionary):
		return 0
	var wmap: Dictionary = wmap_v
	for wid_k in wmap.keys():
		var wid := str(wid_k)
		if not weapons.has(wid):
			continue
		var entry_v: Variant = wmap[wid_k]
		if not (entry_v is Dictionary):
			continue
		var entry: Dictionary = entry_v
		var wbp: Dictionary = weapons[wid]
		var stats_v: Variant = entry.get("stats", entry)
		var stats_d: Dictionary = stats_v if (stats_v is Dictionary) else {}
		for int_k in ["damage", "shots", "power", "sp", "ion", "fireChance", "breachChance", "stunChance", "missiles", "cost", "rarity", "sysDamage", "persDamage", "chargeLevels", "boostCount"]:
			if stats_d.has(int_k):
				wbp[int_k] = int(round(float(stats_d[int_k])))
		for flt_k in ["cooldown", "speed", "length", "radius", "stun", "boostAmount"]:
			if stats_d.has(flt_k):
				wbp[flt_k] = float(stats_d[flt_k])
		for bool_k in ["hullBust", "lockdown"]:
			if stats_d.has(bool_k):
				wbp[bool_k] = bool(stats_d[bool_k])
		applied += 1
	return applied


func audit_restored_assets() -> Dictionary:
	var report := {
		"ok": false,
		"weapons_total": weapons.size(),
		"drones_total": drones.size(),
		"ships_total": ships.size(),
		"player_ships_total": player_ship_ids.size(),
		"systems_total": systems.size(),
		"crew_total": crew_species.size(),
		"augments_total": augments.size(),
		"missing_weapons": [],
		"missing_projectiles": [],
		"missing_drones": [],
		"missing_ships": [],
		"missing_interiors": [],
		"missing_systems": [],
		"missing_crew": [],
	}
	if pkg == null or not pkg.is_loaded:
		return report

	for wid_k in weapons.keys():
		var wid := str(wid_k)
		var w: Dictionary = weapons[wid]
		var wart := str(w.get("weaponArt", ""))
		if not weapon_anims.has(wart) and wart == "crystal_shard":
			wart = "crystal_burst_1"
		var wanim: Dictionary = weapon_anims.get(wart, {})
		var sheet: Dictionary = anim_sheets.get(str(wanim.get("sheet", "")), {})
		var spath := str(sheet.get("path", ""))
		if spath.is_empty() or pkg.load_texture(spath) == null:
			(report["missing_weapons"] as Array).append(wid)
		if str(w.get("type", "")) != "BEAM":
			var pimg := str(w.get("image", ""))
			var panim: Dictionary = anims.get(pimg, {})
			var psheet: Dictionary = anim_sheets.get(str(panim.get("sheet", "")), {})
			var ppath := str(psheet.get("path", ""))
			if ppath.is_empty() or pkg.load_texture(ppath) == null:
				(report["missing_projectiles"] as Array).append(wid)

	for did_k in drones.keys():
		var did := str(did_k)
		var d: Dictionary = drones[did]
		var dimg := str(d.get("droneImage", ""))
		var dtex := pkg.load_texture("ship/drones/%s_base.png" % dimg)
		if dtex == null:
			dtex = pkg.load_texture("ship/drones/%s_off.png" % dimg)
		if dtex == null and dimg in ["battle", "repair"]:
			dtex = pkg.load_texture("people/%s_base.png" % dimg)
		if dtex == null:
			(report["missing_drones"] as Array).append(did)

	for sid_k in ships.keys():
		var sid := str(sid_k)
		var sh: Dictionary = ships[sid]
		var inm := str(sh.get("img", ""))
		var check_names: Array[String] = [inm]
		if inm == "rebel_long_hard":
			check_names.append("rebel_long_elite")
			check_names.append("rebel_long")
		var found_hull := false
		for cnm in check_names:
			if pkg.load_texture("ship/%s_base.png" % cnm) != null or pkg.load_texture("ships_glow/%s_base.png" % cnm) != null or pkg.load_texture("ships_noglow/%s_base.png" % cnm) != null:
				found_hull = true
				break
		if not found_hull:
			(report["missing_ships"] as Array).append(sid)
		var smap: Dictionary = sh.get("systems", {})
		for sk in smap.keys():
			var simg := str(smap[sk].get("img", ""))
			if not simg.is_empty() and pkg.load_texture("ship/interior/%s.png" % simg) == null:
				if not (report["missing_interiors"] as Array).has(simg):
					(report["missing_interiors"] as Array).append(simg)

	for sys_k in systems.keys():
		var sys_id := str(sys_k)
		var base_s := "artillery" if sys_id.begins_with("artillery") else sys_id
		if pkg.load_texture("icons/s_%s_green1.png" % base_s) == null and pkg.load_texture("icons/s_%s_overlay.png" % base_s) == null:
			(report["missing_systems"] as Array).append(sys_id)

	for cid_k in crew_species.keys():
		var cid := str(cid_k)
		var cpath := "people/human_base.png" if cid == "ghost" else ("people/%s_base.png" % cid)
		if pkg.load_texture(cpath) == null:
			(report["missing_crew"] as Array).append(cid)

	var total_missing := (
		(report["missing_weapons"] as Array).size() +
		(report["missing_projectiles"] as Array).size() +
		(report["missing_drones"] as Array).size() +
		(report["missing_ships"] as Array).size() +
		(report["missing_interiors"] as Array).size() +
		(report["missing_systems"] as Array).size() +
		(report["missing_crew"] as Array).size()
	)
	report["total_missing"] = total_missing
	report["ok"] = (total_missing == 0)
	return report


## Authentic FTL 1.6 WeaponAnimation::GetSlide / GetFireLocation / OnRender geometry (0x460600..0x461b50).
## Computes exact slide offset, recoil kickback, mount pivot, rotation, mirror, and pixel-exact muzzle firePoint!
func compute_weapon_mount_geometry(w: Dictionary, m: Dictionary, img_rect: Rect2, shot_index: int = 0) -> Dictionary:
	var bp: Dictionary = w.get("bp", {})
	var wart := str(bp.get("weaponArt", ""))
	if not weapon_anims.has(wart) and wart == "crystal_shard":
		wart = "crystal_burst_1"
	var wanim: Dictionary = weapon_anims.get(wart, {})
	var sheet: Dictionary = anim_sheets.get(str(wanim.get("sheet", "")), {})
	var fw := float(sheet.get("fw", 35))
	var fh := float(sheet.get("fh", 60))
	var mp: Vector2 = wanim.get("mountPoint", Vector2(4.0, fh * 0.72))
	var fp: Vector2 = wanim.get("firePoint", Vector2(fw * 0.5, fh * 0.22))
	var fp_charge := float(wanim.get("firePointCharge", 0.0))

	var rot_flag := bool(m.get("rotate", true))
	var mir_flag := bool(m.get("mirror", false))
	var slide_dir := str(m.get("slide", "up"))
	var slide_prog := clampf(float(w.get("slide_progress", 1.0 if bool(w.get("powered", false)) else 0.0)), 0.0, 1.0)
	var retract := 1.0 - slide_prog

	# WeaponAnimation::GetSlide (0x460600..0x460745): unpowered retracts inward by half sprite width/height!
	var hx := (fh * 0.5) if rot_flag else (fw * 0.5)
	var hy := (fw * 0.5) if rot_flag else (fh * 0.5)
	var slide_off := Vector2.ZERO
	match slide_dir:
		"up":
			slide_off = Vector2(0.0, hy * retract)
		"down":
			slide_off = Vector2(0.0, -hy * retract)
		"left":
			slide_off = Vector2(hx * retract, 0.0)
		"right":
			slide_off = Vector2(-hx * retract, 0.0)

	# Crisp barrel recoil kickback along firing axis during fire_anim
	var fire_a := clampf(float(w.get("fire_anim", 0.0)), 0.0, 1.0)
	var recoil_px := sin(fire_a * PI) * 4.5 if fire_a > 0.01 else 0.0
	var recoil_off := Vector2(-recoil_px, 0.0) if rot_flag else Vector2(0.0, recoil_px)

	var mount_base := img_rect.position + Vector2(float(m.get("x", 0.0)), float(m.get("y", 0.0)))
	var anchor_local := mount_base + slide_off + recoil_off

	var eff_mx := (fw - mp.x) if mir_flag else mp.x
	var eff_fx := (fw - fp.x) if mir_flag else fp.x
	var dx := eff_fx - eff_mx
	var dy := fp.y - mp.y
	var spread := float(shot_index) * fp_charge * (-1.0 if mir_flag else 1.0)

	var muzzle_local := anchor_local
	if rot_flag:
		# glRotatef(+90.0f) around (eff_mx, mp.y): local (u, v) -> (-v, +u) (0x461980..0x4619b6)
		muzzle_local = anchor_local + Vector2(-dy, dx + spread)
	else:
		muzzle_local = anchor_local + Vector2(dx + spread, dy)

	return {
		"wart": wart,
		"wanim": wanim,
		"sheet": sheet,
		"fw": fw,
		"fh": fh,
		"rotate": rot_flag,
		"mirror": mir_flag,
		"rot_rad": (PI * 0.5) if rot_flag else 0.0,
		"anchor_local": anchor_local,
		"eff_mount": Vector2(eff_mx, mp.y),
		"eff_fire": Vector2(eff_fx, fp.y),
		"muzzle_local": muzzle_local,
	}
