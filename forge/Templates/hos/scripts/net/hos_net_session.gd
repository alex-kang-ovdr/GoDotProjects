class_name HosNetSession
extends RefCounted

## M3 Server-Authoritative Multiplayer Session for HoS MOBA Prototype.
## Aligned with playforge_netframework (FgPredictedCharacter + FgInterestFilter):
## - Server owns HosMatchSim and processes sequenced client InputCmds.
## - Per-team Fog-of-War AOI snapshots strip hidden enemies before transmission.
## - Client-side local movement prediction + ACK reconciliation + visual offset smoothing.
## - Instant 1-frame Rejoin snapshot (eliminates lockstep fast-forward replay delay).

var server_sim: HosMatchSim
var fog_aoi: HosFogAoi

# Server peer registry: peer_id -> { hero_uid, team, last_acked_seq }
var peers: Dictionary = {}

# Client prediction state per peer_id: { pos, move_target, visual_offset, next_seq, history, last_teleport_rev, stats }
var client_predictors: Dictionary = {}

# Simulated network queues (for deterministic RTT testing): [{ deliver_at_tick, payload }]
var _c2s_queue: Array[Dictionary] = []
var _s2c_queue: Array[Dictionary] = []
var simulated_one_way_ticks: int = 0 # e.g., 1 tick @ 20Hz = 50ms one-way (100ms RTT)


func _init(p_sim: HosMatchSim) -> void:
	server_sim = p_sim
	fog_aoi = HosFogAoi.new()


func register_peer(peer_id: int, hero_uid: int) -> void:
	assert(hero_uid >= 0 and hero_uid < server_sim.heroes.size(), "Invalid hero_uid")
	var h: Dictionary = server_sim.heroes[hero_uid]
	h["is_player"] = true
	peers[peer_id] = {
		"peer_id": peer_id,
		"hero_uid": hero_uid,
		"team": int(h["team"]),
		"last_acked_seq": 0,
	}
	client_predictors[peer_id] = {
		"hero_uid": hero_uid,
		"pos": Vector2(h["pos"]),
		"move_target": Vector2(h["pos"]),
		"visual_offset": Vector2.ZERO,
		"next_seq": 0,
		"last_acked_seq": 0,
		"last_teleport_rev": int(h.get("teleport_rev", 0)),
		"history": [], # [{ seq, move_target, predicted_pos }]
		"stats": {
			"predicted_cmds": 0,
			"snapshots_reconciled": 0,
			"corrections": 0,
			"teleport_resets": 0,
			"max_error": 0.0,
		},
	}


func disconnect_peer(peer_id: int) -> void:
	if peers.has(peer_id):
		var hero_uid := int(peers[peer_id]["hero_uid"])
		server_sim.heroes[hero_uid]["is_player"] = false # AI bot takes over smoothly
		peers.erase(peer_id)


func submit_client_command(peer_id: int, cmd_type: String, payload: Dictionary = {}) -> Dictionary:
	assert(peers.has(peer_id), "Unknown peer_id: %d" % peer_id)
	var pred: Dictionary = client_predictors[peer_id]
	pred["next_seq"] = int(pred["next_seq"]) + 1
	var seq := int(pred["next_seq"])
	var cmd := {
		"seq": seq,
		"peer_id": peer_id,
		"hero_uid": int(pred["hero_uid"]),
		"type": cmd_type,
		"payload": payload.duplicate(true),
	}

	# Local movement prediction on client immediately (0ms perceived input lag)
	if cmd_type == "move":
		pred["move_target"] = Vector2(payload.get("target", pred["pos"]))
	_predict_client_tick(peer_id, seq)

	_c2s_queue.append({
		"deliver_at": server_sim.tick_count + simulated_one_way_ticks,
		"cmd": cmd,
	})
	return cmd


func _predict_client_tick(peer_id: int, seq: int) -> void:
	var pred: Dictionary = client_predictors[peer_id]
	var h: Dictionary = server_sim.heroes[int(pred["hero_uid"])]
	var spd := float(h["runtime"].get("speed", 4.8398))
	if bool(h["mounted"]):
		spd *= (1.0 + float(server_sim.rules.get("combat", {}).get("mountSpeedBonus", 0.30)))
	var pos: Vector2 = pred["pos"]
	var tgt: Vector2 = pred["move_target"]
	var delta := tgt - pos
	if delta.length() > 0.05:
		pos += delta.normalized() * minf(delta.length(), spd * server_sim.dt)
	pred["pos"] = pos
	pred["history"].append({ "seq": seq, "move_target": tgt, "predicted_pos": pos })
	if pred["history"].size() > 64:
		pred["history"].pop_front()
	pred["stats"]["predicted_cmds"] = int(pred["stats"]["predicted_cmds"]) + 1


func step_networked(steps_count: int = 1) -> void:
	for _i in range(steps_count):
		# 1. Deliver arrived C2S commands on server
		var pending_c2s: Array[Dictionary] = []
		for item in _c2s_queue:
			if int(item["deliver_at"]) <= server_sim.tick_count:
				_apply_server_command(item["cmd"])
			else:
				pending_c2s.append(item)
		_c2s_queue = pending_c2s

		# 2. Step authoritative 20Hz simulation
		server_sim.step(1)

		# 3. Emit per-team Fog-of-War filtered snapshots to connected peers
		var acked_map := {}
		for pid in peers.keys():
			acked_map[pid] = int(peers[pid]["last_acked_seq"])
		var team_snaps := [
			fog_aoi.build_filtered_snapshot(server_sim, 0, acked_map),
			fog_aoi.build_filtered_snapshot(server_sim, 1, acked_map),
		]
		for pid in peers.keys():
			var team := int(peers[pid]["team"])
			_s2c_queue.append({
				"deliver_at": server_sim.tick_count + simulated_one_way_ticks,
				"peer_id": pid,
				"snapshot": team_snaps[team],
			})

		# 4. Deliver arrived S2C snapshots to clients & reconcile prediction
		var pending_s2c: Array[Dictionary] = []
		for item in _s2c_queue:
			if int(item["deliver_at"]) <= server_sim.tick_count:
				_reconcile_client(int(item["peer_id"]), item["snapshot"])
			else:
				pending_s2c.append(item)
		_s2c_queue = pending_s2c

		# 5. Decay visual smoothing offsets on clients
		var factor := exp(-server_sim.dt / 0.10) # 100ms smoothing tau
		for pid in client_predictors.keys():
			var pr: Dictionary = client_predictors[pid]
			var off: Vector2 = pr["visual_offset"]
			off *= factor
			pr["visual_offset"] = Vector2.ZERO if off.length() < 0.001 else off


func _apply_server_command(cmd: Dictionary) -> void:
	var pid := int(cmd["peer_id"])
	if not peers.has(pid):
		return
	var uid := int(peers[pid]["hero_uid"])
	var ctype := str(cmd["type"])
	var pl: Dictionary = cmd["payload"]
	match ctype:
		"move":
			server_sim.issue_move(uid, Vector2(pl.get("target", Vector2.ZERO)))
		"cast":
			server_sim.cast_ability(uid, str(pl.get("slot", "Q")), Vector2(pl.get("aim", Vector2.ZERO)))
		"mount":
			server_sim.issue_mount(uid)
		"hearth":
			server_sim.issue_hearthstone(uid)
		"fountain":
			server_sim.use_healing_fountain(uid)
		"talent":
			server_sim.pick_talent(uid, int(pl.get("tier", 1)), str(pl.get("talent_id", "")))
		"ping":
			server_sim.issue_ping(uid, str(pl.get("kind", "Alert")), Vector2(pl.get("pos", Vector2.ZERO)))
	peers[pid]["last_acked_seq"] = maxi(int(peers[pid]["last_acked_seq"]), int(cmd["seq"]))


func _reconcile_client(peer_id: int, snapshot: Dictionary) -> void:
	if not client_predictors.has(peer_id):
		return
	var pred: Dictionary = client_predictors[peer_id]
	var uid := int(pred["hero_uid"])
	var auth_hero = null
	for h in snapshot.get("heroes", []):
		if int(h["uid"]) == uid:
			auth_hero = h
			break
	if auth_hero == null:
		return

	var acked_seq := int(snapshot.get("acked_seqs", {}).get(peer_id, 0))
	var auth_pos: Vector2 = auth_hero["pos"]
	var auth_t_rev := int(auth_hero.get("teleport_rev", 0))
	pred["stats"]["snapshots_reconciled"] = int(pred["stats"]["snapshots_reconciled"]) + 1

	# Teleport / Hearthstone revision bump -> immediate snap reset
	if auth_t_rev != int(pred["last_teleport_rev"]):
		pred["last_teleport_rev"] = auth_t_rev
		pred["pos"] = auth_pos
		pred["move_target"] = auth_pos
		pred["visual_offset"] = Vector2.ZERO
		pred["history"].clear()
		pred["stats"]["teleport_resets"] = int(pred["stats"]["teleport_resets"]) + 1
		return

	# Find predicted position at acked_seq and compute divergence
	var old_visual: Vector2 = Vector2(pred["pos"]) + Vector2(pred["visual_offset"])
	var remaining: Array = []
	var matched_pos := Vector2(pred["pos"])
	for entry in pred["history"]:
		if int(entry["seq"]) == acked_seq:
			matched_pos = Vector2(entry["predicted_pos"])
		elif int(entry["seq"]) > acked_seq:
			remaining.append(entry)
	pred["history"] = remaining
	pred["last_acked_seq"] = acked_seq

	var err := matched_pos.distance_to(auth_pos)
	pred["stats"]["max_error"] = maxf(float(pred["stats"]["max_error"]), err)
	if err > 0.05:
		pred["stats"]["corrections"] = int(pred["stats"]["corrections"]) + 1
		# Replay unacked move commands from authoritative position
		var cur := auth_pos
		var spd := float(server_sim.heroes[uid]["runtime"].get("speed", 4.8398))
		for entry in remaining:
			var tgt: Vector2 = entry["move_target"]
			var d := tgt - cur
			if d.length() > 0.05:
				cur += d.normalized() * minf(d.length(), spd * server_sim.dt)
			entry["predicted_pos"] = cur
		pred["pos"] = cur
		pred["visual_offset"] = old_visual - cur


func export_rejoin_snapshot() -> String:
	## Serializes complete authoritative match state to JSON for 1-frame instant rejoin.
	var h_arr: Array = []
	for h in server_sim.heroes:
		h_arr.append({
			"uid": h["uid"], "team": h["team"], "hero_id": h["hero_id"], "alive": h["alive"],
			"x": h["pos"].x, "z": h["pos"].y, "hp": h["hp"], "max_hp": h["max_hp"],
			"shield": h["shield"], "energy": h["energy"], "respawn": h["respawn_timer"],
			"picked_talents": h["picked_talents"], "heroic_unlocked": h["heroic_unlocked"],
			"kills": h["kills"], "deaths": h["deaths"], "assists": h["assists"],
		})
	var s_arr: Array = []
	for st in server_sim.structures:
		s_arr.append({ "id": st["id"], "alive": st["alive"], "hp": st["hp"], "shield": st["shield"] })
	var snap := {
		"schema": "hos_rejoin_v1",
		"tick": server_sim.tick_count,
		"match_time": server_sim.match_time,
		"gates_open": server_sim.gates_open,
		"scaling_ticks": server_sim.scaling_ticks,
		"wave_counter": server_sim.wave_counter,
		"team_xp": server_sim.team_xp,
		"team_level": server_sim.team_level,
		"team_kills": server_sim.team_kills,
		"objective_state": server_sim.objective["state"],
		"objective_progress": server_sim.objective["progress"],
		"heroes": h_arr,
		"structures": s_arr,
	}
	return JSON.stringify(snap)


static func verify_and_restore_rejoin_snapshot(target_sim: HosMatchSim, json_text: String) -> bool:
	var parsed = JSON.parse_string(json_text)
	if not (parsed is Dictionary) or str(parsed.get("schema", "")) != "hos_rejoin_v1":
		return false
	target_sim.tick_count = int(parsed["tick"])
	target_sim.match_time = float(parsed["match_time"])
	target_sim.gates_open = bool(parsed["gates_open"])
	target_sim.scaling_ticks = int(parsed["scaling_ticks"])
	target_sim.wave_counter = int(parsed["wave_counter"])
	for t in range(2):
		target_sim.team_xp[t] = float(parsed["team_xp"][t])
		target_sim.team_level[t] = int(parsed["team_level"][t])
		target_sim.team_kills[t] = int(parsed["team_kills"][t])
	target_sim.objective["state"] = str(parsed["objective_state"])
	for t in range(2):
		target_sim.objective["progress"][t] = float(parsed["objective_progress"][t])
	for hd in parsed["heroes"]:
		var uid := int(hd["uid"])
		if uid >= 0 and uid < target_sim.heroes.size():
			var h: Dictionary = target_sim.heroes[uid]
			h["alive"] = bool(hd["alive"])
			h["pos"] = Vector2(float(hd["x"]), float(hd["z"]))
			h["move_target"] = Vector2(h["pos"])
			h["hp"] = float(hd["hp"])
			h["max_hp"] = float(hd["max_hp"])
			h["shield"] = float(hd["shield"])
			h["energy"] = float(hd["energy"])
			h["respawn_timer"] = float(hd["respawn"])
			h["heroic_unlocked"] = bool(hd["heroic_unlocked"])
			h["kills"] = int(hd["kills"])
			h["deaths"] = int(hd["deaths"])
			h["assists"] = int(hd["assists"])
	var st_map := {}
	for sd in parsed["structures"]:
		st_map[str(sd["id"])] = sd
	for st in target_sim.structures:
		var sid := str(st["id"])
		if st_map.has(sid):
			st["alive"] = bool(st_map[sid]["alive"])
			st["hp"] = float(st_map[sid]["hp"])
			st["shield"] = float(st_map[sid]["shield"])
	return true
