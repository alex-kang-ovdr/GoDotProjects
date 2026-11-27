class_name RWorldStoryEconomy
extends RefCounted

## Reproduces RimWorld.WealthWatcher, StorytellerUtility.DefaultThreatPointsNow,
## IncidentDef / Raid generation, Faction goodwill & pawn social opinions,
## Tradeable pricing (1.4x buy / 0.6x sell + negotiation), and World Caravan travel.

const GLOBAL_POINTS_MIN := 35.0
const GLOBAL_POINTS_MAX := 10000.0
const BUILDING_WEALTH_FACTOR := 0.5
const TRADE_BUY_MULT := 1.4
const TRADE_SELL_MULT := 0.6

const POINTS_PER_WEALTH_CURVE := [
	[0.0, 0.0],
	[14000.0, 0.0],
	[400000.0, 2400.0],
	[700000.0, 3600.0],
	[1000000.0, 4200.0],
]
const POINTS_PER_COLONIST_CURVE := [
	[0.0, 15.0],
	[10000.0, 15.0],
	[400000.0, 140.0],
	[1000000.0, 200.0],
]

var db: DefsDatabase
var stats: RWorldStats
var storyteller_def_name: String = "Cassandra"
var threat_scale: float = 1.0
var adaptation_days: float = 0.0
var next_incident_tick: int = 90000
var factions: Dictionary = {}        # faction_def -> {defName, goodwill, relationKind}
var social_opinions: Dictionary = {} # "a|b" -> int (-100..100)
var active_trader: Dictionary = {}
var caravans: Array = []
var incident_log: Array = []


func _init(p_db: DefsDatabase, p_stats: RWorldStats) -> void:
	db = p_db
	stats = p_stats
	_init_factions()


func _init_factions() -> void:
	for fdef_name in ["OutlanderCivil", "OutlanderRough", "Pirate", "TribeCivil", "TribeRough", "Mechanoid"]:
		var fdef := db.get_def("FactionDef", fdef_name)
		if fdef.is_empty():
			continue
		var perm_enemy := bool(fdef.get("permanentEnemy", false))
		var gw := -100 if perm_enemy else (-80 if "Rough" in fdef_name else 15)
		factions[fdef_name] = {
			"defName": fdef_name,
			"label": str(fdef.get("label", fdef_name)),
			"permanentEnemy": perm_enemy,
			"goodwill": gw,
			"relation": _relation_from_goodwill(gw),
		}


func adjust_goodwill(faction_name: String, delta: int) -> Dictionary:
	if not factions.has(faction_name):
		return {}
	var f: Dictionary = factions[faction_name]
	if bool(f.get("permanentEnemy", false)):
		return f
	f["goodwill"] = clampi(int(f["goodwill"]) + delta, -100, 100)
	f["relation"] = _relation_from_goodwill(int(f["goodwill"]))
	return f


func adjust_social_opinion(pawn_a: String, pawn_b: String, delta: int) -> int:
	var key := "%s|%s" % [pawn_a, pawn_b]
	var nv := clampi(int(social_opinions.get(key, 0)) + delta, -100, 100)
	social_opinions[key] = nv
	return nv


func compute_colony_wealth(map: RWorldMap, colonists: Array) -> Dictionary:
	# Reproduces RimWorld.WealthWatcher (Items + Buildings * 0.5 + Pawns)
	var items_w := 0.0
	for arr in map.items_by_cell.values():
		for it in arr:
			var mv := stats.get_thing_stat(str(it.get("defName", "")), "MarketValue", str(it.get("stuff", "")), str(it.get("quality", "Normal")))
			items_w += mv * float(it.get("count", 1))
	var bld_w := 0.0
	for b in map.buildings.values():
		var mv := stats.get_thing_stat(str(b.get("defName", "")), "MarketValue", str(b.get("stuff", "")), str(b.get("quality", "Normal")))
		bld_w += mv * BUILDING_WEALTH_FACTOR
	var pawn_w := 0.0
	for c in colonists:
		if not bool(c.get("dead", false)):
			pawn_w += stats.get_thing_stat(str(c.get("race", "Human")), "MarketValue")
	return {
		"items": items_w,
		"buildings": bld_w,
		"pawns": pawn_w,
		"total": items_w + bld_w + pawn_w,
	}


func default_threat_points(map: RWorldMap, colonists: Array) -> float:
	# Exact RimWorld.StorytellerUtility.DefaultThreatPointsNow curves
	var wealth := compute_colony_wealth(map, colonists)
	var total_w := float(wealth["total"])
	var wealth_pts := RWorldClock.eval_simple_curve(POINTS_PER_WEALTH_CURVE, total_w)
	var per_col := RWorldClock.eval_simple_curve(POINTS_PER_COLONIST_CURVE, total_w)
	var alive_cols := 0
	for c in colonists:
		if not bool(c.get("dead", false)):
			alive_cols += 1
	var col_pts := float(alive_cols) * per_col
	var adapt_factor := clampf(0.4 + adaptation_days * 0.02, 0.4, 1.5)
	var raw_pts := (wealth_pts + col_pts) * threat_scale * adapt_factor
	return clampf(raw_pts, GLOBAL_POINTS_MIN, GLOBAL_POINTS_MAX)


func compute_trade_price(thing_def_name: String, action: String, negotiator: Dictionary = {}, stuff: String = "", quality: String = "Normal") -> float:
	# Reproduces RimWorld.Tradeable buy/sell price calculation
	var base_mv := stats.get_thing_stat(thing_def_name, "MarketValue", stuff, quality)
	if thing_def_name == "Silver":
		return 1.0
	var neg_bonus := 0.0 if negotiator.is_empty() else stats.get_pawn_stat(negotiator, "TradePriceImprovement")
	if action == "buy":
		var factor := maxf(0.5, TRADE_BUY_MULT - neg_bonus)
		return maxf(0.01, base_mv * factor)
	var sell_fac := stats.get_thing_stat(thing_def_name, "SellPriceFactor", stuff, quality)
	var factor := clampf((TRADE_SELL_MULT + neg_bonus) * sell_fac, 0.01, 0.995)
	return maxf(0.01, base_mv * factor)


func spawn_trader(trader_kind: String, clock: RWorldClock) -> Dictionary:
	var tk := db.get_def("TraderKindDef", trader_kind)
	active_trader = {
		"id": clock.next_id("trd"),
		"defName": trader_kind,
		"label": str(tk.get("label", trader_kind)),
		"arrivedTick": clock.ticks_game,
		"leavesTick": clock.ticks_game + 45000,
		"silver": 1200,
		"stock": {"Steel": 120, "WoodLog": 150, "ComponentIndustrial": 12, "MedicineIndustrial": 10, "MealSimple": 20},
	}
	return active_trader


func execute_trade(action: String, def_name: String, count: int, negotiator: Dictionary, map: RWorldMap, drop_cell: Vector2i, clock: RWorldClock) -> Dictionary:
	if active_trader.is_empty() or count <= 0:
		return {"ok": false, "message": "No active trader"}
	var unit_price := compute_trade_price(def_name, action, negotiator)
	var total_silver := maxi(1, int(round(unit_price * float(count))))
	var stock: Dictionary = active_trader["stock"]
	if action == "buy":
		if int(stock.get(def_name, 0)) < count:
			return {"ok": false, "message": "Trader lacks stock"}
		if map.count_item_everywhere("Silver") < total_silver:
			return {"ok": false, "message": "Not enough Silver"}
		map.consume_items("Silver", total_silver)
		stock[def_name] = int(stock[def_name]) - count
		active_trader["silver"] = int(active_trader["silver"]) + total_silver
		map.add_item_at(drop_cell, {"id": clock.next_id("itm"), "defName": def_name, "count": count, "rot_progress": 0.0})
		return {"ok": true, "silverDelta": -total_silver, "unitPrice": unit_price}
	elif action == "sell":
		if map.count_item_everywhere(def_name) < count:
			return {"ok": false, "message": "Colony lacks items"}
		if int(active_trader.get("silver", 0)) < total_silver:
			return {"ok": false, "message": "Trader lacks Silver"}
		map.consume_items(def_name, count)
		stock[def_name] = int(stock.get(def_name, 0)) + count
		active_trader["silver"] = int(active_trader["silver"]) - total_silver
		map.add_item_at(drop_cell, {"id": clock.next_id("itm"), "defName": "Silver", "count": total_silver, "rot_progress": 0.0})
		return {"ok": true, "silverDelta": total_silver, "unitPrice": unit_price}
	return {"ok": false, "message": "Invalid trade action"}


func form_caravan(origin_tile: int, dest_tile: int, distance_tiles: float, pawn_ids: Array, cargo: Dictionary, clock: RWorldClock) -> Dictionary:
	var c := {
		"id": clock.next_id("caravan"),
		"originTile": origin_tile,
		"destTile": dest_tile,
		"progress": 0.0,
		"distance": maxf(distance_tiles, 1.0),
		"pawns": pawn_ids.duplicate(),
		"cargo": cargo.duplicate(true),
		"arrived": false,
	}
	caravans.append(c)
	return c


func step_storyteller_long(map: RWorldMap, colonists: Array, clock: RWorldClock) -> Dictionary:
	adaptation_days += float(RWorldClock.TICK_LONG_INTERVAL) / float(RWorldClock.TICKS_PER_DAY)
	if not active_trader.is_empty() and clock.ticks_game >= int(active_trader.get("leavesTick", 0)):
		active_trader.clear()
	for cv in caravans:
		if not bool(cv.get("arrived", false)):
			# ~2.5 world tiles per day
			cv["progress"] = float(cv["progress"]) + (2.5 * float(RWorldClock.TICK_LONG_INTERVAL) / float(RWorldClock.TICKS_PER_DAY)) / float(cv["distance"])
			if float(cv["progress"]) >= 1.0:
				cv["progress"] = 1.0
				cv["arrived"] = true
	if clock.ticks_game < next_incident_tick:
		return {}
	next_incident_tick = clock.ticks_game + clock.randi_range(60000, 150000)
	var pts := default_threat_points(map, colonists)
	var ev := {
		"tick": clock.ticks_game,
		"incident": "RaidEnemy" if clock.randf() < 0.5 else "TraderCaravanArrival",
		"threatPoints": pts,
	}
	incident_log.append(ev)
	if ev["incident"] == "TraderCaravanArrival" and active_trader.is_empty():
		spawn_trader("Caravan_Outlander_BulkGoods", clock)
	return ev


func _relation_from_goodwill(gw: int) -> String:
	if gw <= -75:
		return "Hostile"
	if gw >= 75:
		return "Ally"
	return "Neutral"


func to_dict() -> Dictionary:
	return {
		"storyteller": storyteller_def_name,
		"threat_scale": threat_scale,
		"adaptation_days": adaptation_days,
		"next_incident_tick": next_incident_tick,
		"factions": factions.duplicate(true),
		"social_opinions": social_opinions.duplicate(true),
		"active_trader": active_trader.duplicate(true),
		"caravans": caravans.duplicate(true),
		"incident_log": incident_log.duplicate(true),
	}


func from_dict(d: Dictionary) -> void:
	storyteller_def_name = str(d.get("storyteller", "Cassandra"))
	threat_scale = float(d.get("threat_scale", 1.0))
	adaptation_days = float(d.get("adaptation_days", 0.0))
	next_incident_tick = int(d.get("next_incident_tick", 90000))
	factions = d.get("factions", {}).duplicate(true)
	social_opinions = d.get("social_opinions", {}).duplicate(true)
	active_trader = d.get("active_trader", {}).duplicate(true)
	caravans = d.get("caravans", []).duplicate(true)
	incident_log = d.get("incident_log", []).duplicate(true)
