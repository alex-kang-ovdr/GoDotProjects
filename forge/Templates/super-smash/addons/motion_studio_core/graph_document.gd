extends RefCounted

# Loads and validates OVERDARE / UE Motion Studio graph JSON sets
# (graph.behavior.json, graph.character.json, graph.st.json, graph.bt.json,
#  graph.modifiers.json, graph.layout.json) while preserving all unknown fields.

const PARTS := {
	"behavior": "graph.behavior.json",
	"character": "graph.character.json",
	"st": "graph.st.json",
	"bt": "graph.bt.json",
	"modifiers": "graph.modifiers.json",
	"layout": "graph.layout.json",
}

var graph_name := ""
var source_dir := ""
var documents: Dictionary = {}
var states_by_name: Dictionary = {}
var state_by_id: Dictionary = {}
var transitions_by_from: Dictionary = {}
var modifiers: Array[Dictionary] = []
var initial_state := ""
var loaded := false

static func _read_json(path: String) -> Variant:
	if not FileAccess.file_exists(path):
		return null
	var f := FileAccess.open(path, FileAccess.READ)
	if not f:
		return null
	var j := JSON.new()
	if j.parse(f.get_as_text()) != OK:
		return null
	return j.data

func load_directory(dir_path: String, label := "") -> bool:
	source_dir = dir_path
	graph_name = label if label != "" else dir_path.get_file()
	documents.clear()
	states_by_name.clear()
	state_by_id.clear()
	transitions_by_from.clear()
	modifiers.clear()
	initial_state = ""
	loaded = false

	for key in PARTS:
		var path := dir_path.path_join(PARTS[key])
		var data: Variant = _read_json(path)
		if data is Dictionary:
			documents[key] = data

	if not documents.has("st"):
		return false

	var st: Dictionary = documents["st"]
	var raw_states: Variant = st.get("states", {})
	if not raw_states is Dictionary or raw_states.is_empty():
		return false

	for sid in raw_states:
		var s: Dictionary = raw_states[sid]
		var sname: String = str(s.get("name", sid))
		var entry := s.duplicate(true)
		entry["_id"] = sid
		state_by_id[sid] = entry
		states_by_name[sname] = entry

	var init_id := str(st.get("initial", ""))
	if state_by_id.has(init_id):
		initial_state = str(state_by_id[init_id].get("name", init_id))
	elif not states_by_name.is_empty():
		initial_state = str(states_by_name.keys()[0])

	var raw_transitions: Variant = st.get("transitions", {})
	var order: Array = st.get("transitionOrder", [])
	if raw_transitions is Dictionary:
		var keys: Array = order if not order.is_empty() else raw_transitions.keys()
		for tid in keys:
			if not raw_transitions.has(tid):
				continue
			var tr: Dictionary = raw_transitions[tid]
			var from_id := str(tr.get("from", ""))
			var to_id := str(tr.get("to", ""))
			if not state_by_id.has(from_id) or not state_by_id.has(to_id):
				continue
			var from_name := str(state_by_id[from_id].get("name", from_id))
			var to_name := str(state_by_id[to_id].get("name", to_id))
			var copy := tr.duplicate(true)
			copy["_id"] = tid
			copy["fromName"] = from_name
			copy["toName"] = to_name
			if not transitions_by_from.has(from_name):
				transitions_by_from[from_name] = []
			transitions_by_from[from_name].append(copy)
		for from_name in transitions_by_from:
			transitions_by_from[from_name].sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
				return float(a.get("priority", 0)) > float(b.get("priority", 0))
			)

	if documents.has("modifiers"):
		var mods_doc: Dictionary = documents["modifiers"]
		var raw_mods: Variant = mods_doc.get("modifiers", {})
		var mod_order: Array = mods_doc.get("order", [])
		if raw_mods is Dictionary:
			var mkeys: Array = mod_order if not mod_order.is_empty() else raw_mods.keys()
			for mid in mkeys:
				if not raw_mods.has(mid):
					continue
				var m: Dictionary = raw_mods[mid]
				if m is Dictionary:
					var mcopy := m.duplicate(true)
					mcopy["_id"] = mid
					modifiers.append(mcopy)

	loaded = true
	return true

func get_modifier(mod_type: String) -> Dictionary:
	for m in modifiers:
		if str(m.get("type", "")) == mod_type and bool(m.get("enabled", true)):
			return m
	return {}

func get_state(state_name: String) -> Dictionary:
	return states_by_name.get(state_name, {})

func transitions_from(state_name: String) -> Array:
	return transitions_by_from.get(state_name, [])

func evaluate_transition(state_name: String, state_time: float, flags: Dictionary) -> String:
	for tr in transitions_from(state_name):
		var cond := str(tr.get("condition", ""))
		var after := float(tr.get("after", 0.0))
		if state_time + 0.0001 < after:
			continue
		if cond == "":
			return str(tr.get("toName", ""))
		var expected := bool(tr.get("expected", true))
		if bool(flags.get(cond, false)) == expected:
			return str(tr.get("toName", ""))
	return ""

func roundtrip_json(part_key: String) -> String:
	if not documents.has(part_key):
		return ""
	return JSON.stringify(documents[part_key], "  ")

func summary() -> Dictionary:
	return {
		"name": graph_name,
		"loaded": loaded,
		"initial": initial_state,
		"stateCount": states_by_name.size(),
		"modifierCount": modifiers.size(),
		"parts": documents.keys(),
	}
