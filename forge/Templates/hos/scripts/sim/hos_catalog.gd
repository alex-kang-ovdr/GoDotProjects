class_name HosCatalog
extends RefCounted

## Data-driven catalog loader and runtime talent-patcher modeled on Storm Data XML.

var rules: Dictionary = {}
var heroes_by_id: Dictionary = {}
var hero_order: Array[String] = []
var battleground: Dictionary = {}


static func load_default() -> HosCatalog:
	var cat := HosCatalog.new()
	cat.rules = _load_json("res://data/match_rules.json")
	var heroes_doc := _load_json("res://data/heroes.json")
	for h in heroes_doc.get("heroes", []):
		var hid := str(h.get("id", ""))
		if hid != "":
			cat.heroes_by_id[hid] = h
			cat.hero_order.append(hid)
	cat.battleground = _load_json("res://data/battleground_v1.json")
	return cat


static func _load_json(path: String) -> Dictionary:
	var txt := FileAccess.get_file_as_string(path)
	assert(txt != "", "Failed to read JSON file: %s" % path)
	var parsed = JSON.parse_string(txt)
	assert(parsed is Dictionary, "Expected Dictionary root in JSON: %s" % path)
	return parsed


static func scale_value(base_val: float, scaling_rate: float, level: int) -> float:
	if level <= 0 or absf(scaling_rate) < 0.00001:
		return base_val
	return base_val * pow(1.0 + scaling_rate, float(level))


func clone_hero_runtime(hero_id: String) -> Dictionary:
	assert(heroes_by_id.has(hero_id), "Unknown hero id: %s" % hero_id)
	return heroes_by_id[hero_id].duplicate(true)


static func apply_talent_patch(hero_runtime: Dictionary, talent: Dictionary) -> void:
	if talent.has("mod"):
		var mod: Dictionary = talent["mod"]
		var target := str(mod.get("target", ""))
		var field := str(mod.get("field", ""))
		var op := str(mod.get("op", "flat"))
		var val := float(mod.get("value", 0.0))
		if target == "hero":
			if hero_runtime.has(field):
				var cur := float(hero_runtime[field])
				hero_runtime[field] = (cur * val) if op == "multiply" else (cur + val)
		elif hero_runtime.get("abilities", {}).has(target):
			var ab: Dictionary = hero_runtime["abilities"][target]
			if ab.has(field):
				var cur_ab := float(ab[field])
				var next_ab := (cur_ab * val) if op == "multiply" else (cur_ab + val)
				if field == "cooldown" or field == "energyCost":
					next_ab = maxf(0.5, next_ab)
				ab[field] = next_ab
