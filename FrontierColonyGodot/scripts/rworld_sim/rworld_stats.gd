class_name RWorldStats
extends RefCounted

## Reproduces RimWorld.StatWorker pipeline, Stuff (material) scaling, and RimWorld.QualityUtility.

const QUALITY_NAMES := ["Awful", "Poor", "Normal", "Good", "Excellent", "Masterwork", "Legendary"]
const QUALITY_FACTORS := {
	"Awful": 0.6,
	"Poor": 0.8,
	"Normal": 1.0,
	"Good": 1.15,
	"Excellent": 1.3,
	"Masterwork": 1.45,
	"Legendary": 1.65,
}
const QUALITY_MARKET_FACTORS := {
	"Awful": 0.5,
	"Poor": 0.75,
	"Normal": 1.0,
	"Good": 1.25,
	"Excellent": 1.6,
	"Masterwork": 2.5,
	"Legendary": 4.0,
}

# Exact skill-level -> Gaussian center table from QualityUtility.GenerateQualityCreatedByPawn
const SKILL_TO_QUALITY_CENTER := [
	0.7, 1.1, 1.5, 1.8, 2.0, 2.2, 2.4, 2.6, 2.8, 2.95,
	3.1, 3.25, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.0, 4.1, 4.2,
]

var db: DefsDatabase


func _init(p_db: DefsDatabase) -> void:
	db = p_db


func get_stat_def(stat_name: String) -> Dictionary:
	return db.get_def("StatDef", stat_name)


func get_thing_stat(thing_def_name: String, stat_name: String, stuff_def_name: String = "", quality: String = "Normal") -> float:
	var td := db.get_def("ThingDef", thing_def_name)
	var sd := get_stat_def(stat_name)
	var default_val := float(sd.get("defaultBaseValue", 1.0))
	var stat_bases: Dictionary = td.get("statBases", {}) if td.get("statBases") is Dictionary else {}
	var val := float(stat_bases.get(stat_name, default_val))

	# 1. Stuff material statFactors & statOffsets (e.g. Steel/WoodLog/Granite Wall HP & WorkToBuild)
	if not stuff_def_name.is_empty():
		var stuff_def := db.get_def("ThingDef", stuff_def_name)
		var sp: Variant = stuff_def.get("stuffProps")
		if sp is Dictionary:
			var factors: Variant = sp.get("statFactors")
			if factors is Dictionary and factors.has(stat_name):
				val *= float(factors[stat_name])
			var offsets: Variant = sp.get("statOffsets")
			if offsets is Dictionary and offsets.has(stat_name):
				val += float(offsets[stat_name])
			# Armor / insulation stats inherit directly from stuff statBases when stuffable
			if stat_name.begins_with("ArmorRating_") or stat_name.begins_with("StuffPower_"):
				var sb: Variant = stuff_def.get("statBases")
				if sb is Dictionary:
					var stuff_power_key := stat_name.replace("ArmorRating_", "StuffPower_Armor_")
					if sb.has(stuff_power_key):
						val += float(sb[stuff_power_key]) * float(stat_bases.get("StuffEffectMultiplierArmor", 0.0))

	# 2. Quality factor for relevant stats
	if quality != "Normal":
		if stat_name == "MarketValue":
			val *= float(QUALITY_MARKET_FACTORS.get(quality, 1.0))
		elif stat_name in ["MaxHitPoints", "Beauty", "Comfort", "BedRestEffectiveness", "ResearchSpeedFactor", "WorkTableWorkSpeedFactor", "ArmorRating_Sharp", "ArmorRating_Blunt", "ArmorRating_Heat"]:
			val *= float(QUALITY_FACTORS.get(quality, 1.0))

	var min_v := float(sd.get("minValue", -1e9))
	var max_v := float(sd.get("maxValue", 1e9))
	return clampf(val, min_v, max_v)


func get_pawn_stat(pawn: Dictionary, stat_name: String, capacities: Dictionary = {}) -> float:
	var sd := get_stat_def(stat_name)
	var race_def := db.get_def("ThingDef", str(pawn.get("race", "Human")))
	var race_bases: Dictionary = race_def.get("statBases", {}) if race_def.get("statBases") is Dictionary else {}
	var val := float(race_bases.get(stat_name, sd.get("defaultBaseValue", 1.0)))

	# 1. Skill need bases / factors from StatDef
	var skills: Dictionary = pawn.get("skills", {})
	var sn_bases: Variant = sd.get("skillNeedBases")
	if sn_bases is Array:
		for sn in sn_bases:
			if sn is Dictionary and sn.has("skill"):
				var lvl := int(skills.get(str(sn["skill"]), {}).get("level", 0))
				val = _eval_skill_need(sn, lvl, val)
	var sn_factors: Variant = sd.get("skillNeedFactors")
	if sn_factors is Array:
		for sn in sn_factors:
			if sn is Dictionary and sn.has("skill"):
				var lvl := int(skills.get(str(sn["skill"]), {}).get("level", 0))
				val *= _eval_skill_need(sn, lvl, 1.0)

	# 2. Trait offsets & factors
	for trait_entry in pawn.get("traits", []):
		var t_def := db.get_def("TraitDef", str(trait_entry.get("defName", "")))
		var deg_int := int(trait_entry.get("degree", 0))
		var deg_data := _find_trait_degree(t_def, deg_int)
		if deg_data.get("statOffsets") is Dictionary and deg_data["statOffsets"].has(stat_name):
			val += float(deg_data["statOffsets"][stat_name])
		if deg_data.get("statFactors") is Dictionary and deg_data["statFactors"].has(stat_name):
			val *= float(deg_data["statFactors"][stat_name])

	# 3. Equipped weapon & apparel equippedStatOffsets
	var eq: Dictionary = pawn.get("equipment", {})
	for item_entry in _iter_equipped(eq):
		var itd := db.get_def("ThingDef", str(item_entry.get("defName", "")))
		var eso: Variant = itd.get("equippedStatOffsets")
		if eso is Dictionary and eso.has(stat_name):
			val += float(eso[stat_name])

	# 4. Hediff stage statOffsets & statFactors
	for h in pawn.get("hediffs", []):
		var hdef := db.get_def("HediffDef", str(h.get("defName", "")))
		var stage := _active_hediff_stage(hdef, float(h.get("severity", 0.0)))
		if stage.get("statOffsets") is Dictionary and stage["statOffsets"].has(stat_name):
			val += float(stage["statOffsets"][stat_name])
		if stage.get("statFactors") is Dictionary and stage["statFactors"].has(stat_name):
			val *= float(stage["statFactors"][stat_name])

	# 5. PawnCapacity factors from StatDef
	var cap_factors: Variant = sd.get("capacityFactors")
	if cap_factors is Array and not capacities.is_empty():
		for cf in cap_factors:
			if cf is Dictionary and cf.has("capacity"):
				var cap_name := str(cf["capacity"])
				var cap_val := float(capacities.get(cap_name, 1.0))
				var weight := float(cf.get("weight", 1.0))
				var max_c := float(cf.get("max", 999.0))
				var eff_cap := minf(cap_val, max_c)
				var factor := lerpf(1.0, eff_cap, weight)
				val *= maxf(factor, 0.0)

	var min_v := float(sd.get("minValue", -1e9))
	var max_v := float(sd.get("maxValue", 1e9))
	return clampf(val, min_v, max_v)


func generate_quality_by_pawn(skill_level: int, inspired: bool, clock: RWorldClock) -> String:
	# Reproduces QualityUtility.GenerateQualityCreatedByPawn exact asymmetric Gaussian
	var clamped_skill := clampi(skill_level, 0, 20)
	var center := float(SKILL_TO_QUALITY_CENTER[clamped_skill])
	var q_idx := int(clock.rand_gaussian_asymmetric(center, 0.6, 0.8))
	if q_idx == 5 and clock.randf() < 0.5:
		q_idx = int(clock.rand_gaussian_asymmetric(center, 0.6, 0.95))
	q_idx = clampi(q_idx, 0, 5)
	if inspired:
		q_idx = mini(q_idx + 2, 6)
	return QUALITY_NAMES[q_idx]


func _eval_skill_need(sn: Dictionary, level: int, fallback: float) -> float:
	var cls := str(sn.get("_class", ""))
	if cls == "SkillNeed_Direct":
		var vals: Variant = sn.get("valuesPerLevel")
		if vals is Array and not vals.is_empty():
			return float(vals[clampi(level, 0, vals.size() - 1)])
	elif cls == "SkillNeed_BaseBonus":
		var base_v := float(sn.get("baseValue", fallback))
		var bonus := float(sn.get("bonusPerLevel", 0.0))
		return base_v + bonus * float(level)
	return fallback


func _find_trait_degree(t_def: Dictionary, degree: int) -> Dictionary:
	var degs: Variant = t_def.get("degreeDatas")
	if degs is Array:
		for d in degs:
			if d is Dictionary and int(d.get("degree", 0)) == degree:
				return d
		if not degs.is_empty() and degs[0] is Dictionary:
			return degs[0]
	return {}


func _active_hediff_stage(hdef: Dictionary, severity: float) -> Dictionary:
	var stages: Variant = hdef.get("stages")
	if not (stages is Array) or stages.is_empty():
		return {}
	var best: Dictionary = {}
	for st in stages:
		if st is Dictionary and severity >= float(st.get("minSeverity", 0.0)):
			best = st
	return best


func _iter_equipped(eq: Dictionary) -> Array:
	var out: Array = []
	if eq.get("primary") is Dictionary:
		out.append(eq["primary"])
	if eq.get("apparel") is Array:
		for a in eq["apparel"]:
			if a is Dictionary:
				out.append(a)
	return out
