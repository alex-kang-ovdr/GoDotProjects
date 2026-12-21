extends RefCounted

# Cross-fading Motion Graph runtime integrating OVERDARE KatanaEcho / DuelImpact
# graphs with SuperSmash action states. Provides input buffering (0.18s),
# quaternion slerp crossfade, active/cancel/iFrame telemetry, and live tuning.

const GraphDocument = preload("res://addons/motion_studio_core/graph_document.gd")

var duel_graph := GraphDocument.new()
var katana_graph := GraphDocument.new()

var tuning := {
	"anim_speed": 1.0,
	"blend_scale": 1.0,
	"cancel_shift": 0.0,
	"parry_window": 0.16,
	"hitstop_scale": 1.0,
}

# Active graph tracking (for inspector HUD & deterministic verification)
var duel_state := "Idle"
var duel_time := 0.0
var katana_state := "Recover"
var katana_time := 0.0

var state := "Idle"
var state_time := 0.0
var blend_time := 1.0
var blend_dur := 0.08
var buffer_action := ""
var buffer_timer := 0.0
var history: PackedStringArray = PackedStringArray(["Idle"])
var graph_events: PackedStringArray = PackedStringArray()

const MAX_HISTORY := 12
const BUFFER_WINDOW := 0.18

var _prev_pose: Dictionary = {}
var _last_pose: Dictionary = {}

func load_graphs(base_dir := "res://data/motion_graphs") -> bool:
	var ok_duel := duel_graph.load_directory(base_dir.path_join("DuelImpact"), "DuelImpact")
	var ok_katana := katana_graph.load_directory(base_dir.path_join("KatanaEcho"), "KatanaEcho")
	if ok_duel:
		duel_state = duel_graph.initial_state
	if ok_katana:
		katana_state = "Recover" if katana_graph.states_by_name.has("Recover") else katana_graph.initial_state
	return ok_duel and ok_katana

func reset() -> void:
	state = "Idle"
	state_time = 0.0
	blend_time = 1.0
	blend_dur = 0.08
	buffer_action = ""
	buffer_timer = 0.0
	duel_state = duel_graph.initial_state if duel_graph.loaded else "Idle"
	duel_time = 0.0
	katana_state = "Recover" if katana_graph.states_by_name.has("Recover") else "Cut"
	katana_time = 0.0
	history = PackedStringArray(["Idle"])
	graph_events.clear()

func queue_input(action: String) -> void:
	buffer_action = action
	buffer_timer = BUFFER_WINDOW

func consume_buffer() -> String:
	var act := buffer_action
	buffer_action = ""
	buffer_timer = 0.0
	return act

func trigger_duel_push() -> void:
	if duel_graph.loaded:
		var next := duel_graph.evaluate_transition(duel_state, duel_time, {"NM.Push": true})
		if next != "" and next != duel_state:
			duel_state = next
			duel_time = 0.0
			_push_event("DuelImpact:%s" % duel_state)
	else:
		duel_state = "React"
		duel_time = 0.0

func trigger_katana_echo(is_draw := false) -> void:
	if katana_graph.loaded:
		if is_draw:
			var next := katana_graph.evaluate_transition("Cut", 0.0, {"Draw": true})
			katana_state = next if next != "" else "Draw"
		else:
			katana_state = "Cut"
		katana_time = 0.0
		_push_event("KatanaEcho:%s" % katana_state)
	else:
		katana_state = "Draw" if is_draw else "Cut"
		katana_time = 0.0

func set_state(new_state: String, blend_in := 0.06, force_restart := false) -> void:
	if new_state == state and not force_restart:
		return
	if not _last_pose.is_empty():
		_prev_pose = _last_pose.duplicate()
		blend_time = 0.0
		blend_dur = maxf(0.015, blend_in * float(tuning.blend_scale))
	state = new_state
	state_time = 0.0
	history.append(new_state)
	while history.size() > MAX_HISTORY:
		history.remove_at(0)

func step(dt: float) -> void:
	var scaled_dt := dt * maxf(0.35, float(tuning.anim_speed))
	state_time += scaled_dt
	blend_time = minf(blend_time + dt, blend_dur)
	if buffer_timer > 0.0:
		buffer_timer = maxf(0.0, buffer_timer - dt)
		if buffer_timer <= 0.0:
			buffer_action = ""

	# Advance DuelImpact sub-graph (React -> Idle after 0.24s)
	duel_time += scaled_dt
	if duel_graph.loaded:
		var next_d := duel_graph.evaluate_transition(duel_state, duel_time, {})
		if next_d != "" and next_d != duel_state:
			duel_state = next_d
			duel_time = 0.0
			_push_event("DuelImpact:%s" % duel_state)
	elif duel_state == "React" and duel_time >= 0.24:
		duel_state = "Idle"
		duel_time = 0.0

	# Advance KatanaEcho sub-graph (Cut -> Recover after 0.23s, Draw -> Recover after 0.32s)
	katana_time += scaled_dt
	if katana_graph.loaded:
		var next_k := katana_graph.evaluate_transition(katana_state, katana_time, {})
		if next_k != "" and next_k != katana_state:
			katana_state = next_k
			katana_time = 0.0
			_push_event("KatanaEcho:%s" % katana_state)
	elif (katana_state == "Cut" and katana_time >= 0.23) or (katana_state == "Draw" and katana_time >= 0.32):
		katana_state = "Recover"
		katana_time = 0.0

func blend_pose(target_pose: Dictionary) -> Dictionary:
	if _prev_pose.is_empty() or blend_time >= blend_dur:
		_last_pose = target_pose.duplicate()
		return target_pose
	var w := smoothstep(0.0, 1.0, blend_time / maxf(0.001, blend_dur))
	var out := {}
	for k in target_pose:
		if _prev_pose.has(k) and target_pose[k] is Vector3 and _prev_pose[k] is Vector3:
			out[k] = (_prev_pose[k] as Vector3).lerp(target_pose[k] as Vector3, w)
		else:
			out[k] = target_pose[k]
	_last_pose = out.duplicate()
	return out

func get_nm_modifier_params() -> Dictionary:
	var result := {
		"balance": {"stiffness": 42.0, "damping": 3.0, "maxTorque": 16.0, "prediction": 0.08},
		"protect": {"stiffness": 100.0, "damping": 4.0, "maxTorque": 42.0, "fallSpeed": 35.0},
		"freefall": {"stiffness": 90.0, "damping": 4.0, "maxTorque": 42.0, "landingTime": 0.42},
	}
	if duel_graph.loaded:
		var b := duel_graph.get_modifier("NM.PhysicalBalance")
		if b.has("parameters"): result["balance"] = b.parameters.duplicate()
		var p := duel_graph.get_modifier("NM.Protect")
		if p.has("parameters"): result["protect"] = p.parameters.duplicate()
		var f := duel_graph.get_modifier("NM.FreeFall")
		if f.has("parameters"): result["freefall"] = f.parameters.duplicate()
	return result

func _push_event(msg: String) -> void:
	graph_events.append(msg)
	while graph_events.size() > 8:
		graph_events.remove_at(0)
