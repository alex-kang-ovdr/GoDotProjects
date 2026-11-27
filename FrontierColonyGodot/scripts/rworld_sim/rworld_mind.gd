class_name RWorldMind
extends RefCounted

## Reproduces RimWorld.Need_Food, Need_Rest, Need_Joy, Need_Mood,
## ThoughtHandler (Memory + Situational), SkillRecord (0-20, Passions, Decay, 4000 XP saturation),
## and Verse.AI.MentalBreaker (Minor / Major / Extreme thresholds & MTB rolls).

const NEED_INTERVAL := 150
const BASE_FOOD_FALL_PER_TICK := 2.6666667e-5
const MALNUTRITION_SEVERITY_PER_INTERVAL := 0.0011325
const BASE_REST_GAIN_PER_TICK := 3.809524e-5
const BASE_REST_FALL_PER_TICK := 1.5833333e-5
const THRESH_TIRED := 0.28
const THRESH_VERY_TIRED := 0.14
const JOY_BASE_FALL_PER_INTERVAL := 0.0036
const MOOD_LERP_PER_INTERVAL := 0.03

const SKILL_MAX_LEVEL := 20
const SKILL_DAILY_XP_SATURATION := 4000.0
const PASSION_FACTORS := {"None": 0.35, "Minor": 1.0, "Major": 1.5}
const SKILL_DECAY_TABLE := {
	10: -0.1, 11: -0.2, 12: -0.4, 13: -0.6, 14: -1.0,
	15: -1.8, 16: -2.8, 17: -4.0, 18: -6.0, 19: -8.0, 20: -12.0,
}

const BREAK_MINOR_FACTOR := 1.0
const BREAK_MAJOR_FACTOR := 4.0 / 7.0
const BREAK_EXTREME_FACTOR := 1.0 / 7.0
const BREAK_MTB_DAYS := {"Minor": 4.0, "Major": 0.8, "Extreme": 0.5}

var db: DefsDatabase
var stats: RWorldStats


func _init(p_db: DefsDatabase, p_stats: RWorldStats) -> void:
	db = p_db
	stats = p_stats


func init_pawn_mind(pawn: Dictionary) -> void:
	if not pawn.has("needs"):
		pawn["needs"] = {"food": 0.85, "rest": 0.85, "joy": 0.75, "mood": 0.7}
	if not pawn.has("joy_tolerances"):
		pawn["joy_tolerances"] = {}
	if not pawn.has("thoughts"):
		pawn["thoughts"] = []   # Array[{defName, stage, moodOffset, expiresTick}]
	if not pawn.has("mental_state"):
		pawn["mental_state"] = null
	if not pawn.has("skills"):
		var sk: Dictionary = {}
		for sname in db.get_defs_by_type("SkillDef").keys():
			sk[sname] = {"level": 5, "xp": 0.0, "passion": "None", "xp_today": 0.0}
		pawn["skills"] = sk
	if not pawn.has("timetable"):
		var tt: Array = []
		for h in range(24):
			if h >= 22 or h < 6:
				tt.append("Sleep")
			elif h >= 18 and h < 20:
				tt.append("Joy")
			else:
				tt.append("Anything")
		pawn["timetable"] = tt


func step_needs_interval(pawn: Dictionary, clock: RWorldClock, capacities: Dictionary = {}, is_sleeping: bool = false, bed_rest_eff: float = 1.0) -> void:
	if bool(pawn.get("dead", false)):
		return
	var needs: Dictionary = pawn["needs"]

	# 1. Need_Food
	var hunger_mult := _hunger_category_mult(float(needs["food"]))
	var food_fall := BASE_FOOD_FALL_PER_TICK * hunger_mult * float(NEED_INTERVAL)
	needs["food"] = clampf(float(needs["food"]) - food_fall, 0.0, 1.0)
	if float(needs["food"]) <= 0.001:
		_adjust_hediff_severity(pawn, "Malnutrition", MALNUTRITION_SEVERITY_PER_INTERVAL)
	else:
		_adjust_hediff_severity(pawn, "Malnutrition", -MALNUTRITION_SEVERITY_PER_INTERVAL)

	# 2. Need_Rest
	if is_sleeping:
		needs["rest"] = clampf(float(needs["rest"]) + BASE_REST_GAIN_PER_TICK * bed_rest_eff * float(NEED_INTERVAL), 0.0, 1.0)
	else:
		var r_cur := float(needs["rest"])
		var r_mult := 1.0
		if r_cur <= 0.001:
			r_mult = 0.6
		elif r_cur < THRESH_VERY_TIRED:
			r_mult = 0.3
		elif r_cur < THRESH_TIRED:
			r_mult = 0.7
		needs["rest"] = clampf(r_cur - BASE_REST_FALL_PER_TICK * r_mult * float(NEED_INTERVAL), 0.0, 1.0)

	# 3. Need_Joy + JoyTolerance recovery
	needs["joy"] = clampf(float(needs["joy"]) - JOY_BASE_FALL_PER_INTERVAL, 0.0, 1.0)
	var tols: Dictionary = pawn.get("joy_tolerances", {})
	for jk in tols.keys():
		tols[jk] = maxf(0.0, float(tols[jk]) - 0.0005)

	# 4. Expire timed memory thoughts & compute target mood
	var memories: Array = pawn.get("thoughts", [])
	for i in range(memories.size() - 1, -1, -1):
		if int(memories[i].get("expiresTick", 0)) <= clock.ticks_game:
			memories.remove_at(i)

	var target_mood := compute_target_mood(pawn, capacities)
	needs["mood"] = clampf(lerpf(float(needs["mood"]), target_mood, MOOD_LERP_PER_INTERVAL), 0.0, 1.0)

	# 5. MentalBreaker tick
	_step_mental_breaker(pawn, clock, capacities)


func gain_joy(pawn: Dictionary, amount: float, joy_kind: String) -> float:
	var tols: Dictionary = pawn.get("joy_tolerances", {})
	var cur_tol := float(tols.get(joy_kind, 0.0))
	var factor := maxf(0.05, 1.0 - cur_tol)
	var actual := amount * factor
	pawn["needs"]["joy"] = clampf(float(pawn["needs"]["joy"]) + actual, 0.0, 1.0)
	tols[joy_kind] = clampf(cur_tol + amount * 0.65, 0.0, 1.0)
	return actual


func add_memory_thought(pawn: Dictionary, thought_def_name: String, clock: RWorldClock, stage_idx: int = 0) -> void:
	var td := db.get_def("ThoughtDef", thought_def_name)
	var stages: Variant = td.get("stages")
	var mood_off := 0.0
	if stages is Array and stage_idx < stages.size() and stages[stage_idx] is Dictionary:
		mood_off = float(stages[stage_idx].get("baseMoodEffect", 0.0))
	var dur_days := float(td.get("durationDays", 1.0))
	var stack_limit := int(td.get("stackLimit", 1))
	var thoughts: Array = pawn["thoughts"]
	var same_indices: Array[int] = []
	for i in range(thoughts.size()):
		if thoughts[i].get("defName") == thought_def_name:
			same_indices.append(i)
	if same_indices.size() >= stack_limit and not same_indices.is_empty():
		thoughts.remove_at(same_indices[0])
	thoughts.append({
		"defName": thought_def_name,
		"stage": stage_idx,
		"moodOffset": mood_off,
		"expiresTick": clock.ticks_game + int(dur_days * float(RWorldClock.TICKS_PER_DAY)),
	})


func compute_target_mood(pawn: Dictionary, capacities: Dictionary = {}) -> float:
	# Base mood 0.50 + situational need/pain/temp offsets + stacked memories (0..1 scale)
	var offset_pts := 0.0
	var needs: Dictionary = pawn.get("needs", {})
	var food := float(needs.get("food", 0.8))
	if food <= 0.001:
		offset_pts -= 18.0
	elif food < 0.25:
		offset_pts -= 10.0
	elif food < 0.3:
		offset_pts -= 6.0

	var rest := float(needs.get("rest", 0.8))
	if rest <= 0.001:
		offset_pts -= 12.0
	elif rest < THRESH_VERY_TIRED:
		offset_pts -= 8.0
	elif rest < THRESH_TIRED:
		offset_pts -= 4.0

	var joy := float(needs.get("joy", 0.7))
	if joy < 0.15:
		offset_pts -= 10.0
	elif joy < 0.30:
		offset_pts -= 5.0
	elif joy > 0.85:
		offset_pts += 10.0
	elif joy > 0.65:
		offset_pts += 5.0

	var pain := float(capacities.get("_pain", 0.0))
	if pain >= 0.6:
		offset_pts -= 20.0
	elif pain >= 0.35:
		offset_pts -= 15.0
	elif pain >= 0.15:
		offset_pts -= 10.0
	elif pain >= 0.05:
		offset_pts -= 5.0

	# Stack memories using stackedEffectMultiplier (default 0.75)
	var grouped: Dictionary = {}
	for m in pawn.get("thoughts", []):
		var dn := str(m.get("defName", ""))
		if not grouped.has(dn):
			grouped[dn] = []
		grouped[dn].append(float(m.get("moodOffset", 0.0)))
	for dn in grouped.keys():
		var td := db.get_def("ThoughtDef", dn)
		var mult := float(td.get("stackedEffectMultiplier", 0.75))
		var cur_m := 1.0
		for eff in grouped[dn]:
			offset_pts += eff * cur_m
			cur_m *= mult

	return clampf(0.5 + offset_pts / 100.0, 0.0, 1.0)


func xp_required_to_level_up(level: int) -> float:
	# Exact RimWorld SkillRecord.XpRequiredToLevelUpFrom curve
	if level < 10:
		return float((level + 1) * 1000)
	return float((level + 1) * 1000 + (level - 9) * 1000)


func learn_skill(pawn: Dictionary, skill_name: String, raw_xp: float, direct: bool = false) -> void:
	var sk_map: Dictionary = pawn.get("skills", {})
	if not sk_map.has(skill_name):
		return
	var rec: Dictionary = sk_map[skill_name]
	var xp := raw_xp
	if xp > 0.0 and not direct:
		var passion := str(rec.get("passion", "None"))
		var rate := float(PASSION_FACTORS.get(passion, 0.35))
		if float(rec.get("xp_today", 0.0)) >= SKILL_DAILY_XP_SATURATION:
			rate *= 0.2
		xp *= rate
		rec["xp_today"] = float(rec.get("xp_today", 0.0)) + xp
	rec["xp"] = float(rec.get("xp", 0.0)) + xp
	var lvl := int(rec.get("level", 0))
	while lvl < SKILL_MAX_LEVEL and float(rec["xp"]) >= xp_required_to_level_up(lvl):
		rec["xp"] = float(rec["xp"]) - xp_required_to_level_up(lvl)
		lvl += 1
	while lvl > 0 and float(rec["xp"]) < 0.0:
		lvl -= 1
		rec["xp"] = float(rec["xp"]) + xp_required_to_level_up(lvl)
	if lvl == SKILL_MAX_LEVEL:
		rec["xp"] = minf(float(rec["xp"]), xp_required_to_level_up(SKILL_MAX_LEVEL) - 1.0)
	if lvl == 0:
		rec["xp"] = maxf(float(rec["xp"]), 0.0)
	rec["level"] = lvl


func step_skill_decay(pawn: Dictionary) -> void:
	var has_great_mem := false
	for t in pawn.get("traits", []):
		if str(t.get("defName", "")) == "GreatMemory":
			has_great_mem = true
	var mult := 0.5 if has_great_mem else 1.0
	for sname in pawn.get("skills", {}).keys():
		var rec: Dictionary = pawn["skills"][sname]
		var lvl := int(rec.get("level", 0))
		if SKILL_DECAY_TABLE.has(lvl):
			learn_skill(pawn, sname, float(SKILL_DECAY_TABLE[lvl]) * mult, true)


func reset_daily_skill_saturation(pawn: Dictionary) -> void:
	for rec in pawn.get("skills", {}).values():
		rec["xp_today"] = 0.0


func break_thresholds(pawn: Dictionary, capacities: Dictionary = {}) -> Dictionary:
	var base_thresh := stats.get_pawn_stat(pawn, "MentalBreakThreshold", capacities)
	return {
		"Minor": base_thresh * BREAK_MINOR_FACTOR,
		"Major": base_thresh * BREAK_MAJOR_FACTOR,
		"Extreme": base_thresh * BREAK_EXTREME_FACTOR,
	}


func _step_mental_breaker(pawn: Dictionary, clock: RWorldClock, capacities: Dictionary) -> void:
	if pawn.get("mental_state") != null:
		var ms: Dictionary = pawn["mental_state"]
		if clock.ticks_game >= int(ms.get("endsTick", 0)):
			pawn["mental_state"] = null
			add_memory_thought(pawn, "Catharsis", clock)
		return
	if bool(pawn.get("downed", false)):
		return
	var mood := float(pawn["needs"]["mood"])
	var th := break_thresholds(pawn, capacities)
	var intensity := ""
	if mood < float(th["Extreme"]):
		intensity = "Extreme"
	elif mood < float(th["Major"]):
		intensity = "Major"
	elif mood < float(th["Minor"]):
		intensity = "Minor"
	if intensity.is_empty():
		return
	if clock.mtb_event_occurs(float(BREAK_MTB_DAYS[intensity]), NEED_INTERVAL):
		var candidates := _mental_breaks_for_intensity(intensity)
		var picked := candidates[clock.randi_range(0, candidates.size() - 1)] if not candidates.is_empty() else "Wander_Sad"
		pawn["mental_state"] = {
			"defName": picked,
			"intensity": intensity,
			"startedTick": clock.ticks_game,
			"endsTick": clock.ticks_game + int(clock.randf_range(0.35, 0.75) * float(RWorldClock.TICKS_PER_DAY)),
		}


func _mental_breaks_for_intensity(intensity: String) -> Array[String]:
	var out: Array[String] = []
	for dn in db.get_defs_by_type("MentalBreakDef").keys():
		var bd := db.get_def("MentalBreakDef", dn)
		if str(bd.get("intensity", "")) == intensity:
			out.append(str(bd.get("mentalState", dn)))
	return out


func _hunger_category_mult(food: float) -> float:
	if food <= 0.001:
		return 0.25
	if food < 0.12:
		return 0.5
	if food < 0.25:
		return 0.75
	return 1.0


func _adjust_hediff_severity(pawn: Dictionary, def_name: String, delta: float) -> void:
	var hediffs: Array = pawn.get("hediffs", [])
	for i in range(hediffs.size()):
		if hediffs[i].get("defName") == def_name:
			var nv := clampf(float(hediffs[i].get("severity", 0.0)) + delta, 0.0, 1.0)
			if nv <= 0.0:
				hediffs.remove_at(i)
			else:
				hediffs[i]["severity"] = nv
			return
	if delta > 0.0:
		hediffs.append({"defName": def_name, "part": "WholeBody", "severity": delta, "bleedRate": 0.0, "tended": false, "tendQuality": 0.0, "immunity": 0.0})
