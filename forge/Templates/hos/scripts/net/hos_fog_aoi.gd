class_name HosFogAoi
extends RefCounted

## Server-authoritative Team Fog-of-War & Iris-style Hysteresis AOI filter.
## Strictly strips hidden enemy entities from per-team snapshots (anti-maphack).

const EXIT_HYSTERESIS := 1.0

var _prev_visible_enemies: Array[Dictionary] = [{}, {}] # team -> { entity_key: true }


func reset() -> void:
	_prev_visible_enemies = [{}, {}]


func compute_team_vision_sources(sim: HosMatchSim, team: int) -> Array[Dictionary]:
	var sources: Array[Dictionary] = []
	var hero_sight := float(sim.rules.get("combat", {}).get("heroBaseSight", 12.0))
	for h in sim.heroes:
		if h["alive"] and int(h["team"]) == team:
			sources.append({ "pos": Vector2(h["pos"]), "radius": hero_sight })
	for st in sim.structures:
		if st["alive"] and int(st["team"]) == team:
			var r := 12.0 if str(st["kind"]) in ["fort", "keep", "core"] else 10.0
			sources.append({ "pos": Vector2(st["pos"]), "radius": r })
	for m in sim.minions:
		if m["alive"] and int(m["team"]) == team:
			var mr := 13.0 if str(m["kind"]) == "catapult" else 8.0
			sources.append({ "pos": Vector2(m["pos"]), "radius": mr })
	return sources


func is_point_visible_to_team(pos: Vector2, sources: Array[Dictionary], was_visible: bool) -> bool:
	var pad := EXIT_HYSTERESIS if was_visible else 0.0
	for s in sources:
		var lim := float(s["radius"]) + pad
		if pos.distance_squared_to(Vector2(s["pos"])) <= lim * lim:
			return true
	return false


func build_filtered_snapshot(sim: HosMatchSim, viewer_team: int, acked_seqs: Dictionary = {}) -> Dictionary:
	var sources := compute_team_vision_sources(sim, viewer_team)
	var prev_vis: Dictionary = _prev_visible_enemies[viewer_team]
	var next_vis: Dictionary = {}

	var vis_heroes: Array[Dictionary] = []
	var hidden_enemy_heroes := 0
	for h in sim.heroes:
		var same_team := (int(h["team"]) == viewer_team)
		var key := "h_%d" % int(h["uid"])
		var visible: bool = same_team or (not bool(h["alive"])) or is_point_visible_to_team(Vector2(h["pos"]), sources, prev_vis.has(key))
		if not same_team and h["alive"] and visible:
			next_vis[key] = true
		if visible:
			vis_heroes.append({
				"uid": int(h["uid"]),
				"team": int(h["team"]),
				"hero_id": str(h["hero_id"]),
				"alive": bool(h["alive"]),
				"pos": Vector2(h["pos"]),
				"hp": float(h["hp"]),
				"max_hp": float(h["max_hp"]),
				"shield": float(h["shield"]),
				"energy": float(h["energy"]),
				"mounted": bool(h["mounted"]),
				"respawn_timer": float(h["respawn_timer"]),
				"teleport_rev": int(h.get("teleport_rev", 0)),
			})
		else:
			hidden_enemy_heroes += 1

	var vis_minions: Array[Dictionary] = []
	for m in sim.minions:
		if not m["alive"]:
			continue
		var same_team := (int(m["team"]) == viewer_team)
		var key := "m_%d" % int(m["id"])
		var visible := same_team or is_point_visible_to_team(Vector2(m["pos"]), sources, prev_vis.has(key))
		if not same_team and visible:
			next_vis[key] = true
		if visible:
			vis_minions.append({
				"id": int(m["id"]),
				"team": int(m["team"]),
				"kind": str(m["kind"]),
				"pos": Vector2(m["pos"]),
				"hp": float(m["hp"]),
				"max_hp": float(m["max_hp"]),
			})

	var vis_projectiles: Array[Dictionary] = []
	for p in sim.projectiles:
		var same_team := (int(p["team"]) == viewer_team)
		if same_team or is_point_visible_to_team(Vector2(p["pos"]), sources, false):
			vis_projectiles.append({
				"id": int(p["id"]),
				"team": int(p["team"]),
				"pos": Vector2(p["pos"]),
			})

	_prev_visible_enemies[viewer_team] = next_vis
	return {
		"server_tick": sim.tick_count,
		"match_time": sim.match_time,
		"viewer_team": viewer_team,
		"acked_seqs": acked_seqs.duplicate(),
		"team_level": sim.team_level.duplicate(),
		"team_xp": sim.team_xp.duplicate(),
		"team_kills": sim.team_kills.duplicate(),
		"objective_state": str(sim.objective.get("state", "idle")),
		"objective_progress": sim.objective.get("progress", [0.0, 0.0]).duplicate(),
		"heroes": vis_heroes,
		"hidden_enemy_heroes": hidden_enemy_heroes,
		"minions": vis_minions,
		"projectiles": vis_projectiles,
		"game_over": sim.game_over,
		"winner_team": sim.winner_team,
	}
