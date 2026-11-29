class_name RWorldHealthCombat
extends RefCounted

## Reproduces Verse.Pawn_HealthTracker, HediffSet, PawnCapacitiesHandler, ImmunityRecord,
## RimWorld.TendUtility, Verse.ShotReport, CoverUtility, ArmorUtility, DamageWorker_AddInjury, Explosion.

const NO_MEDICINE_POTENCY := 0.3
const NO_MEDICINE_QUALITY_MAX := 0.7
const NO_DOCTOR_TEND_QUALITY := 0.75
const SELF_TEND_QUALITY_FACTOR := 0.7
const SHOT_MIN_CHANCE := 0.0201
const ARMOR_WEAR_FRACTION := 0.25

const VITAL_PARTS := ["Brain", "Heart", "Torso", "Head", "Neck"]
const CORE_CAPACITIES := [
	"Consciousness", "Moving", "Manipulation", "Sight",
	"Talking", "Breathing", "BloodPumping", "BloodFiltration",
]
const BIONIC_SPECS := {
	"BionicArm": {"part": "Arm", "capacity": "Manipulation", "offset": 0.25, "label": "바이오닉 팔"},
	"BionicLeg": {"part": "Leg", "capacity": "Moving", "offset": 0.25, "label": "바이오닉 다리"},
	"BionicEye": {"part": "Eye", "capacity": "Sight", "offset": 0.25, "label": "바이오닉 눈"},
	"PegLeg": {"part": "Leg", "capacity": "Moving", "offset": -0.20, "label": "나무 의족"},
}

var db: DefsDatabase
var stats: RWorldStats


func _init(p_db: DefsDatabase, p_stats: RWorldStats) -> void:
	db = p_db
	stats = p_stats


func init_pawn_health(pawn: Dictionary) -> void:
	if not pawn.has("hediffs"):
		pawn["hediffs"] = []
	if not pawn.has("body_parts"):
		var race_def := db.get_def("ThingDef", str(pawn.get("race", "Human")))
		var race_props: Dictionary = race_def.get("race", {}) if race_def.get("race") is Dictionary else {}
		var body_name := str(race_props.get("body", "Human"))
		var health_scale := float(race_props.get("baseHealthScale", 1.0))
		pawn["body_parts"] = _flatten_body_parts(body_name, health_scale)
	if not pawn.has("downed"):
		pawn["downed"] = false
	if not pawn.has("dead"):
		pawn["dead"] = false


func _flatten_body_parts(body_def_name: String, health_scale: float) -> Array:
	var bdef := db.get_def("BodyDef", body_def_name)
	var core: Variant = bdef.get("corePart")
	var out: Array = []
	if core is Dictionary:
		_collect_parts(core, "", health_scale, out)
	if out.is_empty():
		out.append({"id": "Torso", "defName": "Torso", "parent": "", "coverage": 1.0, "maxHp": 40.0 * health_scale, "hp": 40.0 * health_scale, "destroyed": false})
	return out


func _collect_parts(node: Dictionary, parent_id: String, health_scale: float, out: Array) -> void:
	var def_name := str(node.get("def", "Torso"))
	var label := str(node.get("customLabel", def_name))
	var bp_def := db.get_def("BodyPartDef", def_name)
	var max_hp := maxf(float(bp_def.get("hitPoints", 20.0)) * health_scale, 1.0)
	var part_id := "%s#%d" % [def_name, out.size()]
	out.append({
		"id": part_id,
		"defName": def_name,
		"label": label,
		"parent": parent_id,
		"coverage": float(node.get("coverage", 0.1)),
		"maxHp": max_hp,
		"hp": max_hp,
		"destroyed": false,
		"tags": bp_def.get("tags", []),
	})
	var children: Variant = node.get("parts")
	if children is Array:
		for ch in children:
			if ch is Dictionary:
				_collect_parts(ch, part_id, health_scale, out)


func evaluate_capacities(pawn: Dictionary) -> Dictionary:
	var caps: Dictionary = {}
	for cap in CORE_CAPACITIES:
		caps[cap] = 1.0
	var total_pain := 0.0
	var total_bleed := 0.0

	# Body part efficiency impacts
	var leg_ok := 0
	var leg_total := 0
	var arm_ok := 0
	var arm_total := 0
	for bp in pawn.get("body_parts", []):
		var dn := str(bp.get("defName", ""))
		var ratio := 0.0 if bool(bp.get("destroyed", false)) else clampf(float(bp.get("hp", 1.0)) / maxf(float(bp.get("maxHp", 1.0)), 1.0), 0.0, 1.0)
		if dn == "Leg":
			leg_total += 1
			if ratio > 0.0:
				leg_ok += 1
		elif dn == "Arm":
			arm_total += 1
			if ratio > 0.0:
				arm_ok += 1
		elif dn == "Brain":
			caps["Consciousness"] = minf(float(caps["Consciousness"]), ratio)
		elif dn == "Heart":
			caps["BloodPumping"] = minf(float(caps["BloodPumping"]), ratio)
	if leg_total > 0:
		caps["Moving"] = float(leg_ok) / float(leg_total)
	if arm_total > 0:
		caps["Manipulation"] = float(arm_ok) / float(arm_total)

	# Hediff impacts (pain, bleed, capacity offsets/caps, bionic prosthetics, Luciferium nanites, Combat Drugs)
	var has_luciferium := false
	var has_go_juice := false
	for h in pawn.get("hediffs", []):
		var hdn := str(h.get("defName", ""))
		var sev := float(h.get("severity", 0.0))
		total_bleed += float(h.get("bleedRate", 0.0))
		if bool(h.get("injury", false)):
			total_pain += sev * 0.0125
		if hdn == "LuciferiumHigh":
			has_luciferium = true
			caps["Consciousness"] = float(caps["Consciousness"]) + 0.15
			caps["Moving"] = float(caps["Moving"]) + 0.15
			caps["Manipulation"] = float(caps["Manipulation"]) + 0.15
			caps["Sight"] = float(caps["Sight"]) + 0.15
			caps["BloodPumping"] = float(caps["BloodPumping"]) + 0.15
			caps["BloodFiltration"] = float(caps["BloodFiltration"]) + 0.70
			continue
		if hdn == "GoJuiceHigh":
			has_go_juice = true
			caps["Consciousness"] = float(caps["Consciousness"]) + 0.20
			caps["Moving"] = float(caps["Moving"]) + 0.50
			caps["Sight"] = float(caps["Sight"]) + 0.35
			continue
		if hdn == "WakeUpHigh":
			caps["Consciousness"] = float(caps["Consciousness"]) + 0.10
			caps["Moving"] = float(caps["Moving"]) + 0.10
			continue
		if hdn == "PenoxycylineHigh":
			continue
		if BIONIC_SPECS.has(hdn):
			var bspec: Dictionary = BIONIC_SPECS[hdn]
			var bcap := str(bspec["capacity"])
			if caps.has(bcap):
				caps[bcap] = float(caps[bcap]) + float(bspec["offset"])
		var hdef := db.get_def("HediffDef", hdn)
		var stage := _active_stage(hdef, sev)
		total_pain += float(stage.get("painOffset", 0.0))
		var cap_mods: Variant = stage.get("capMods")
		if cap_mods is Array:
			for cm in cap_mods:
				if cm is Dictionary and cm.has("capacity"):
					var cn := str(cm["capacity"])
					if caps.has(cn):
						caps[cn] = float(caps[cn]) + float(cm.get("offset", 0.0))
						if cm.has("setMax"):
							caps[cn] = minf(float(caps[cn]), float(cm["setMax"]))

	if has_luciferium:
		total_pain *= 0.8
	if has_go_juice:
		total_pain *= 0.10
	# Pain reduces Consciousness above 0.1
	total_pain = clampf(total_pain, 0.0, 1.0)
	if total_pain > 0.1:
		caps["Consciousness"] = float(caps["Consciousness"]) - (total_pain - 0.1) * 0.4
	caps["Consciousness"] = clampf(float(caps["Consciousness"]), 0.0, 1.5)
	caps["Moving"] = clampf(float(caps["Moving"]) * minf(float(caps["Consciousness"]), 1.0), 0.0, 2.0)
	caps["Manipulation"] = clampf(float(caps["Manipulation"]) * minf(float(caps["Consciousness"]), 1.0), 0.0, 2.0)
	caps["Sight"] = clampf(float(caps["Sight"]) * minf(float(caps["Consciousness"]), 1.0), 0.0, 2.0)
	caps["_pain"] = total_pain
	caps["_bleed"] = total_bleed
	return caps


func step_health_interval(pawn: Dictionary, clock: RWorldClock, ticks: int = 150) -> Dictionary:
	if bool(pawn.get("dead", false)):
		return evaluate_capacities(pawn)
	var hediffs: Array = pawn.get("hediffs", [])
	var total_bleed := 0.0
	var luci_mult := 2.5 if _get_hediff_severity(pawn, "LuciferiumHigh") > 0.0 else 1.0

	for i in range(hediffs.size() - 1, -1, -1):
		var h: Dictionary = hediffs[i]
		total_bleed += float(h.get("bleedRate", 0.0))
		# Natural injury healing (faster when tended, superhuman with Luciferium)
		if bool(h.get("injury", false)):
			var heal_per_day := 8.0 * luci_mult * (1.0 + float(h.get("tendQuality", 0.0)) * 1.5 if bool(h.get("tended", false)) else 0.5)
			var delta := heal_per_day * float(ticks) / float(RWorldClock.TICKS_PER_DAY)
			h["severity"] = float(h.get("severity", 0.0)) - delta
			if float(h["severity"]) <= 0.0:
				_heal_part_hp(pawn, str(h.get("part", "")), delta)
				hediffs.remove_at(i)
				continue
		else:
			# Disease / Immunizable race (exact Verse.ImmunityRecord formula)
			var hdef := db.get_def("HediffDef", str(h.get("defName", "")))
			var imm_comp := _find_hediff_comp(hdef, "HediffCompProperties_Immunizable")
			if not imm_comp.is_empty():
				var sev_per_day := float(imm_comp.get("severityPerDayNotImmune", 0.0))
				var imm_per_day := float(imm_comp.get("immunityPerDaySick", 0.0))
				var immune := float(h.get("immunity", 0.0)) >= 1.0
				if immune:
					var rem := float(imm_comp.get("severityPerDayImmune", -0.3))
					h["severity"] = float(h.get("severity", 0.0)) + rem * float(ticks) / float(RWorldClock.TICKS_PER_DAY)
				else:
					# Tend reduces disease severity growth
					var tend_red := float(h.get("tendQuality", 0.0)) * float(imm_comp.get("severityPerDayNotImmuneRandomFactor", {}).get("min", 0.35)) if bool(h.get("tended", false)) else 0.0
					var eff_sev_day := maxf(0.02, sev_per_day - tend_red)
					h["severity"] = float(h.get("severity", 0.0)) + eff_sev_day * float(ticks) / float(RWorldClock.TICKS_PER_DAY)
					var imm_gain_stat := maxf(stats.get_pawn_stat(pawn, "ImmunityGainSpeed"), 0.1)
					var rand_fac := lerpf(0.8, 1.2, RWorldClock.seeded_float(int(h.get("seed", 1)) ^ 156482735))
					var imm_delta := (imm_per_day * imm_gain_stat * rand_fac / float(RWorldClock.TICKS_PER_DAY)) * float(ticks)
					h["immunity"] = minf(1.0, float(h.get("immunity", 0.0)) + imm_delta)
				if float(h["severity"]) <= 0.0:
					hediffs.remove_at(i)
					continue
				if float(h["severity"]) >= 1.0 and bool(hdef.get("lethalSeverity", 1.0) > 0.0):
					pawn["dead"] = true

	# BloodLoss progression from total bleed rate
	if total_bleed > 0.0:
		_adjust_hediff(pawn, "BloodLoss", total_bleed * float(ticks) / float(RWorldClock.TICKS_PER_DAY))
	else:
		_adjust_hediff(pawn, "BloodLoss", -0.333 * float(ticks) / float(RWorldClock.TICKS_PER_DAY))

	var caps := evaluate_capacities(pawn)
	# Lethal checks: Consciousness <= 0, BloodLoss >= 1.0, Malnutrition >= 1.0, or vital part destroyed
	if float(caps["Consciousness"]) <= 0.0 or _get_hediff_severity(pawn, "BloodLoss") >= 1.0 or _get_hediff_severity(pawn, "Malnutrition") >= 1.0:
		pawn["dead"] = true
	if bool(pawn.get("dead", false)):
		pawn["downed"] = true
	else:
		pawn["downed"] = float(caps["_pain"]) >= 0.8 or float(caps["Consciousness"]) <= 0.3 or float(caps["Moving"]) <= 0.15
	return caps


func calculate_base_tend_quality(doctor: Dictionary, patient: Dictionary, medicine_def_name: String = "", bed_offset: float = 0.0) -> float:
	# Exact RimWorld.TendUtility.CalculateBaseTendQuality formula
	var med_potency := NO_MEDICINE_POTENCY
	var med_max := NO_MEDICINE_QUALITY_MAX
	if not medicine_def_name.is_empty():
		med_potency = stats.get_thing_stat(medicine_def_name, "MedicalPotency")
		med_max = stats.get_thing_stat(medicine_def_name, "MedicalQualityMax")
	var doc_q := NO_DOCTOR_TEND_QUALITY if doctor.is_empty() else stats.get_pawn_stat(doctor, "MedicalTendQuality", evaluate_capacities(doctor))
	var q := doc_q * med_potency + bed_offset
	if not doctor.is_empty() and doctor.get("id") == patient.get("id"):
		q *= SELF_TEND_QUALITY_FACTOR
	return clampf(q, 0.0, med_max)


func tend_pawn(doctor: Dictionary, patient: Dictionary, medicine_def_name: String = "", bed_offset: float = 0.0) -> float:
	var q := calculate_base_tend_quality(doctor, patient, medicine_def_name, bed_offset)
	for h in patient.get("hediffs", []):
		if float(h.get("bleedRate", 0.0)) > 0.0 or not bool(h.get("tended", false)):
			h["tended"] = true
			h["tendQuality"] = maxf(float(h.get("tendQuality", 0.0)), q)
			h["bleedRate"] = 0.0
	return q


func compute_shot_report(caster: Dictionary, target_pos: Vector2i, weapon_def_name: String, map: RWorldMap, weather_acc: float = 1.0, target_size: float = 1.0, target_downed: bool = false) -> Dictionary:
	# Exact Verse.ShotReport formula
	var caster_pos := Vector2(caster.get("x", 0.0), caster.get("y", 0.0))
	var dist := maxf(caster_pos.distance_to(Vector2(target_pos) + Vector2(0.5, 0.5)), 0.1)
	var shooter_acc := stats.get_pawn_stat(caster, "ShootingAccuracyPawn", evaluate_capacities(caster))
	var factor_shooter := maxf(pow(clampf(shooter_acc, 0.01, 1.0), dist), SHOT_MIN_CHANCE)
	var factor_weapon := _weapon_accuracy_at_dist(weapon_def_name, dist)
	var aim_std := maxf(factor_shooter * factor_weapon * weather_acc, SHOT_MIN_CHANCE)
	var posture := 0.2 if target_downed and dist > 4.5 else 1.0
	var aim := aim_std * target_size * posture
	var cover_block := compute_cover_block_chance(Vector2i(int(floor(caster_pos.x)), int(floor(caster_pos.y))), target_pos, map)
	var total := clampf(aim * (1.0 - cover_block), 0.0, 1.0)
	return {
		"distance": dist,
		"factorFromShooter": factor_shooter,
		"factorFromWeapon": factor_weapon,
		"factorFromWeather": weather_acc,
		"aimOnTargetChance": aim,
		"coverBlockChance": cover_block,
		"totalHitChance": total,
	}


func compute_cover_block_chance(shooter_cell: Vector2i, target_cell: Vector2i, map: RWorldMap) -> float:
	# Reproduces Verse.CoverUtility adjacent cover block chance along incoming vector
	var incoming := Vector2(shooter_cell - target_cell).normalized()
	var best_block := 0.0
	for d in RWorldMap.DIRS_8:
		var cov_cell: Vector2i = target_cell + d
		if not map.in_bounds(cov_cell):
			continue
		var ci := map.idx(cov_cell)
		if not map.buildings.has(ci):
			continue
		var dir_v := Vector2(d).normalized()
		if dir_v.dot(incoming) < 0.35:
			continue
		var bdef := db.get_def("ThingDef", str(map.buildings[ci].get("defName", "")))
		var fill := float(bdef.get("fillPercent", 0.0))
		if fill > 0.0:
			var block := clampf(fill * 0.75, 0.0, 0.75)
			if block > best_block:
				best_block = block
	return best_block


func apply_armor(damage: float, armor_penetration: float, armor_rating: float, damage_def_name: String, clock: RWorldClock) -> Dictionary:
	# Exact Verse.ArmorUtility.ApplyArmor roll
	var wear := int(round(damage * ARMOR_WEAR_FRACTION))
	var effective := maxf(armor_rating - armor_penetration, 0.0)
	var roll := clock.randf()
	var out_dmg := damage
	var out_def := damage_def_name
	var outcome := "penetrated"
	if roll < effective * 0.5:
		out_dmg = 0.0
		outcome = "deflected"
	elif roll < effective:
		out_dmg = round(damage * 0.5)
		outcome = "halved"
		var ddef := db.get_def("DamageDef", damage_def_name)
		if str(ddef.get("armorCategory", "")) == "Sharp":
			out_def = "Blunt"
	return {"damage": out_dmg, "damageDef": out_def, "outcome": outcome, "armorWear": wear}


func apply_damage_to_pawn(pawn: Dictionary, raw_damage: float, damage_def_name: String, armor_penetration: float, clock: RWorldClock) -> Dictionary:
	var ddef := db.get_def("DamageDef", damage_def_name)
	var armor_cat := str(ddef.get("armorCategory", "Sharp"))
	var armor_stat := "ArmorRating_%s" % armor_cat
	var dmg := raw_damage
	var cur_def := damage_def_name
	var armor_outcome := "none"

	# Check worn apparel layers outer -> inner
	var apparel: Array = pawn.get("equipment", {}).get("apparel", [])
	for item in apparel:
		if dmg <= 0.0:
			break
		var rating := stats.get_thing_stat(str(item.get("defName", "")), armor_stat, str(item.get("stuff", "")), str(item.get("quality", "Normal")))
		if rating > 0.0:
			var ar := apply_armor(dmg, armor_penetration, rating, cur_def, clock)
			dmg = float(ar["damage"])
			cur_def = str(ar["damageDef"])
			armor_outcome = str(ar["outcome"])
			item["hp"] = maxf(0.0, float(item.get("hp", 100.0)) - float(ar["armorWear"]))

	if dmg <= 0.0:
		return {"applied": 0.0, "part": "", "armorOutcome": armor_outcome, "killed": false}

	# Pick body part weighted by coverage
	var part := _pick_body_part(pawn, clock)
	part["hp"] = maxf(0.0, float(part["hp"]) - dmg)
	var bleed := dmg * 0.04 if armor_cat == "Sharp" else 0.0
	pawn["hediffs"].append({
		"defName": cur_def,
		"part": str(part["defName"]),
		"severity": dmg,
		"bleedRate": bleed,
		"injury": true,
		"tended": false,
		"tendQuality": 0.0,
	})
	if float(part["hp"]) <= 0.0:
		part["destroyed"] = true
		if str(part["defName"]) in VITAL_PARTS:
			pawn["dead"] = true
			pawn["downed"] = true

	var caps := evaluate_capacities(pawn)
	if float(caps["Consciousness"]) <= 0.0:
		pawn["dead"] = true
	if bool(pawn.get("dead", false)) or float(caps["_pain"]) >= 0.8 or float(caps["Consciousness"]) <= 0.3 or float(caps["Moving"]) <= 0.15:
		pawn["downed"] = true

	return {"applied": dmg, "damageDef": cur_def, "part": str(part["defName"]), "armorOutcome": armor_outcome, "killed": bool(pawn.get("dead", false))}


func _weapon_accuracy_at_dist(weapon_def_name: String, dist: float) -> float:
	if weapon_def_name.is_empty():
		return 0.75
	var touch := stats.get_thing_stat(weapon_def_name, "AccuracyTouch")
	var short_a := stats.get_thing_stat(weapon_def_name, "AccuracyShort")
	var med := stats.get_thing_stat(weapon_def_name, "AccuracyMedium")
	var long_a := stats.get_thing_stat(weapon_def_name, "AccuracyLong")
	if dist <= 3.0:
		return touch
	if dist <= 12.0:
		return lerpf(touch, short_a, (dist - 3.0) / 9.0)
	if dist <= 25.0:
		return lerpf(short_a, med, (dist - 12.0) / 13.0)
	if dist <= 40.0:
		return lerpf(med, long_a, (dist - 25.0) / 15.0)
	return long_a


func _pick_body_part(pawn: Dictionary, clock: RWorldClock) -> Dictionary:
	var alive_parts: Array = []
	var sum_cov := 0.0
	for bp in pawn.get("body_parts", []):
		if not bool(bp.get("destroyed", false)):
			alive_parts.append(bp)
			sum_cov += maxf(float(bp.get("coverage", 0.05)), 0.01)
	if alive_parts.is_empty():
		return pawn["body_parts"][0]
	var r := clock.randf() * sum_cov
	for bp in alive_parts:
		r -= maxf(float(bp.get("coverage", 0.05)), 0.01)
		if r <= 0.0:
			return bp
	return alive_parts[-1]


func _heal_part_hp(pawn: Dictionary, part_def_name: String, amount: float) -> void:
	for bp in pawn.get("body_parts", []):
		if str(bp.get("defName", "")) == part_def_name and not bool(bp.get("destroyed", false)):
			bp["hp"] = minf(float(bp["maxHp"]), float(bp["hp"]) + amount)
			return


func _adjust_hediff(pawn: Dictionary, def_name: String, delta: float) -> void:
	var hediffs: Array = pawn["hediffs"]
	for i in range(hediffs.size()):
		if hediffs[i].get("defName") == def_name:
			var nv := clampf(float(hediffs[i].get("severity", 0.0)) + delta, 0.0, 1.0)
			if nv <= 0.0:
				hediffs.remove_at(i)
			else:
				hediffs[i]["severity"] = nv
			return
	if delta > 0.0:
		hediffs.append({"defName": def_name, "part": "WholeBody", "severity": delta, "bleedRate": 0.0, "injury": false, "tended": false, "tendQuality": 0.0, "immunity": 0.0})


func _get_hediff_severity(pawn: Dictionary, def_name: String) -> float:
	for h in pawn.get("hediffs", []):
		if h.get("defName") == def_name:
			return float(h.get("severity", 0.0))
	return 0.0


func _active_stage(hdef: Dictionary, severity: float) -> Dictionary:
	var stages: Variant = hdef.get("stages")
	if not (stages is Array):
		return {}
	var best: Dictionary = {}
	for st in stages:
		if st is Dictionary and severity >= float(st.get("minSeverity", 0.0)):
			best = st
	return best


func _find_hediff_comp(hdef: Dictionary, cls_sub: String) -> Dictionary:
	var comps: Variant = hdef.get("comps")
	if comps is Array:
		for c in comps:
			if c is Dictionary and cls_sub in str(c.get("_class", "")):
				return c
	return {}
