class_name HosCombat
extends RefCounted

## Exact HotS 2.57.1.98785 combat, armor, CC, XP, and scaling formulas.

const CC_STUN := 1 << 0
const CC_ROOT := 1 << 1
const CC_SILENCE := 1 << 2
const CC_BLIND := 1 << 3
const CC_SLOW := 1 << 4
const CC_STASIS := 1 << 5

const DEF_UNSTOPPABLE := 1 << 0
const DEF_PROTECTED := 1 << 1
const DEF_INVULNERABLE := 1 << 2
const DEF_EVASION := 1 << 3


static func cc_flag_from_name(flag_name: String) -> int:
	match flag_name.to_upper():
		"STUN": return CC_STUN
		"ROOT": return CC_ROOT
		"SILENCE": return CC_SILENCE
		"BLIND": return CC_BLIND
		"SLOW": return CC_SLOW
		"STASIS": return CC_STASIS
		_: return 0


static func def_flag_from_name(flag_name: String) -> int:
	match flag_name.to_upper():
		"UNSTOPPABLE": return DEF_UNSTOPPABLE
		"PROTECTED": return DEF_PROTECTED
		"INVULNERABLE": return DEF_INVULNERABLE
		"EVASION": return DEF_EVASION
		_: return 0


static func clamp_armor(armor: float, rules: Dictionary) -> float:
	var c: Dictionary = rules.get("combat", {})
	var min_cap := float(c.get("armorMinCap", -75.0))
	var max_cap := float(c.get("armorMaxCap", 75.0))
	return clampf(armor, min_cap, max_cap)


static func compute_damage(
	raw_damage: float,
	damage_kind: String,
	target_armor_phys: float,
	target_armor_spell: float,
	target_def_flags: int,
	target_max_hp: float,
	percent_max_hp: float,
	rules: Dictionary
) -> float:
	if (target_def_flags & (DEF_INVULNERABLE | DEF_PROTECTED)) != 0:
		return 0.0
	if damage_kind == "basic" and (target_def_flags & DEF_EVASION) != 0:
		return 0.0

	var armor := target_armor_phys if damage_kind == "basic" else target_armor_spell
	var clamped := clamp_armor(armor, rules)
	var mitigated := maxf(0.0, raw_damage) * (1.0 - clamped / 100.0)

	# Fractional %HP damage ignores armor and caps reference max HP at 3651 (gamedata.xml)
	var pct_dmg := 0.0
	if percent_max_hp > 0.0:
		var cap := float(rules.get("combat", {}).get("maxVitalForFractionalDamage", 3651.0))
		pct_dmg = minf(target_max_hp, cap) * percent_max_hp

	return mitigated + pct_dmg


static func compute_level_info(total_xp: float, rules: Dictionary) -> Dictionary:
	var curve: Array = rules.get("xp", {}).get("xpCurveDelta", [])
	var max_lvl := int(rules.get("simulation", {}).get("maxLevel", 30))
	var accum := 0.0
	var level := 1
	for i in range(1, mini(curve.size(), max_lvl)):
		var need := float(curve[i])
		if total_xp >= accum + need:
			accum += need
			level = i + 1
		else:
			var frac := (total_xp - accum) / maxf(need, 1.0)
			return {
				"level": level,
				"progress": clampf(frac, 0.0, 1.0),
				"combined": float(level) + clampf(frac, 0.0, 1.0),
				"into_level": total_xp - accum,
				"need_for_next": need,
			}
	return {
		"level": max_lvl,
		"progress": 1.0,
		"combined": float(max_lvl),
		"into_level": 0.0,
		"need_for_next": 0.0,
	}


static func compute_hero_kill_xp(
	dead_level: int,
	dead_combined_level: float,
	killer_combined_level: float,
	rules: Dictionary,
	value_coeff: float = 1.0
) -> float:
	var xp_cfg: Dictionary = rules.get("xp", {})
	var per_lvl := float(xp_cfg.get("heroKillBasePerLevel", 50.0))
	var lvl_mod := int(xp_cfg.get("heroKillLevelModifier", 5))
	var base_xp := per_lvl * float(dead_level + lvl_mod) * value_coeff

	# Continuous fractional level-gap catch-up modifier (DataXPGetMoreGranularBountyXPModifier)
	var gap := dead_combined_level - killer_combined_level
	var step := float(xp_cfg.get("catchupPerLevelStep", 0.25))
	var min_m := float(xp_cfg.get("catchupMinMultiplier", 0.25))
	var max_m := float(xp_cfg.get("catchupMaxMultiplier", 2.0))
	var mult := clampf(1.0 + gap * step, min_m, max_m)
	return base_xp * mult


static func get_death_timer(level: int, rules: Dictionary) -> float:
	var arr: Array = rules.get("deathTimers", [])
	if arr.is_empty():
		return 15.0
	var idx := clampi(level - 1, 0, arr.size() - 1)
	return float(arr[idx])
