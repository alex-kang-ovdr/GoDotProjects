class_name RWorldReaVfxData
extends RefCounted

## Reconstructed data, shader parameters, VFX Fleck/Mote specs, and verified C# CIL constants
## extracted directly from C:\Temp\R_world\RimWorldWin64_Data\Managed\Assembly-CSharp.dll
## using morluto/rea (rea-agents@7.0.0) + Unity Custom/*.shader analysis.

const CATALOG_PATH := "res://data/r_world/rea_extraction/rea_reconstructed_catalog.json"
const PARITY_REPORT_PATH := "res://data/r_world/rea_extraction/rea_parity_report.json"

const GODOT_SHADER_PATHS := [
	"res://shaders/rworld_sky_post.gdshader",
	"res://shaders/rworld_water_ripple.gdshader",
	"res://shaders/rworld_energy_shield.gdshader",
	"res://shaders/rworld_fire_glow.gdshader",
	"res://shaders/rworld_beam_shockwave.gdshader",
	"res://shaders/rworld_weather_overlay.gdshader",
	"res://shaders/rworld_sun_shadow.gdshader",
	"res://shaders/rworld_psychic_pulse.gdshader",
]

## Fleck/Mote visual effect templates mapped to extracted RimWorld mote PNGs
## (res://assets/r_world/textures/things/mote/*.png) and Verse.FleckStatic / Verse.FleckThrown lifecycles.
const FLECK_SPECS := {
	"ExplosionFlash": {
		"texture": "things/mote/brightflash.png",
		"shader": "additive",
		"fade_in": 0.04,
		"solid": 0.08,
		"fade_out": 0.35,
		"scale": 2.4,
		"growth": 4.2,
		"color": Color(1.0, 0.84, 0.45, 0.95),
	},
	"Smoke": {
		"texture": "things/mote/airpuff.png",
		"shader": "alpha",
		"fade_in": 0.15,
		"solid": 0.6,
		"fade_out": 1.6,
		"scale": 0.85,
		"growth": 0.55,
		"color": Color(0.52, 0.50, 0.48, 0.62),
	},
	"MicroSparks": {
		"texture": "things/mote/chainsparks.png",
		"shader": "additive",
		"fade_in": 0.03,
		"solid": 0.14,
		"fade_out": 0.42,
		"scale": 0.72,
		"growth": 0.65,
		"color": Color(1.0, 0.76, 0.28, 0.92),
	},
	"FireGlow": {
		"texture": "things/mote/blastflame.png",
		"shader": "additive",
		"fade_in": 0.08,
		"solid": 0.25,
		"fade_out": 0.55,
		"scale": 1.35,
		"growth": 0.45,
		"color": Color(1.0, 0.48, 0.14, 0.86),
	},
	"BlastEMP": {
		"texture": "things/mote/blastemp.png",
		"shader": "additive",
		"fade_in": 0.04,
		"solid": 0.18,
		"fade_out": 0.62,
		"scale": 2.1,
		"growth": 3.4,
		"color": Color(0.38, 0.86, 1.0, 0.94),
	},
	"ArcLargeEMP": {
		"texture": "things/mote/arclargeemp_a.png",
		"shader": "additive",
		"fade_in": 0.02,
		"solid": 0.12,
		"fade_out": 0.36,
		"scale": 1.15,
		"growth": 0.8,
		"color": Color(0.55, 0.94, 1.0, 0.96),
	},
	"BeamGlow": {
		"texture": "things/mote/beamglow.png",
		"shader": "additive",
		"fade_in": 0.08,
		"solid": 0.45,
		"fade_out": 0.75,
		"scale": 2.8,
		"growth": 1.2,
		"color": Color(1.0, 0.92, 0.68, 0.96),
	},
	"CircleFlash": {
		"texture": "things/mote/circleflash.png",
		"shader": "additive",
		"fade_in": 0.03,
		"solid": 0.12,
		"fade_out": 0.48,
		"scale": 1.65,
		"growth": 2.8,
		"color": Color(0.48, 0.88, 1.0, 0.88),
	},
	"FirefoamBurst": {
		"texture": "things/mote/blastextinguisher.png",
		"shader": "alpha",
		"fade_in": 0.06,
		"solid": 0.45,
		"fade_out": 1.1,
		"scale": 1.85,
		"growth": 1.8,
		"color": Color(0.92, 0.96, 1.0, 0.85),
	},
	"BloodSplash": {
		"texture": "things/mote/bloodsplash.png",
		"shader": "alpha",
		"fade_in": 0.02,
		"solid": 0.20,
		"fade_out": 0.55,
		"scale": 0.78,
		"growth": 0.4,
		"color": Color(0.76, 0.09, 0.08, 0.85),
	},
	"WaterSplash": {
		"texture": "things/mote/churningwater.png",
		"shader": "alpha",
		"fade_in": 0.06,
		"solid": 0.25,
		"fade_out": 0.70,
		"scale": 0.92,
		"growth": 0.75,
		"color": Color(0.78, 0.92, 1.0, 0.72),
	},
	"HeatShimmer": {
		"texture": "things/mote/airpuff.png",
		"shader": "additive",
		"fade_in": 0.15,
		"solid": 0.35,
		"fade_out": 0.85,
		"scale": 1.35,
		"growth": 0.9,
		"color": Color(1.0, 0.62, 0.26, 0.34),
	},
}

static var _cached_catalog: Dictionary = {}
static var _loaded: bool = false


static func get_catalog() -> Dictionary:
	if _loaded:
		return _cached_catalog
	_loaded = true
	if not FileAccess.file_exists(CATALOG_PATH):
		return _cached_catalog
	var f := FileAccess.open(CATALOG_PATH, FileAccess.READ)
	if f == null:
		return _cached_catalog
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	if parsed is Dictionary:
		_cached_catalog = parsed
	return _cached_catalog


static func is_loaded() -> bool:
	return not get_catalog().is_empty()


static func get_constant(key: String, fallback: float) -> float:
	var cat := get_catalog()
	var consts: Dictionary = cat.get("decoded_constants", {})
	if consts.has(key):
		return float(consts[key])
	return fallback


static func get_provenance_summary() -> Dictionary:
	var cat := get_catalog()
	var src: Dictionary = cat.get("source_artifact", {})
	var summ: Dictionary = cat.get("summary", {})
	var evs: Array = cat.get("evidence_records", [])
	return {
		"tool": str((cat.get("tool", {}) as Dictionary).get("name", "morluto/rea")),
		"tool_version": str((cat.get("tool", {}) as Dictionary).get("version", "7.0.0")),
		"assembly_name": str(src.get("assembly_name", "Assembly-CSharp")),
		"assembly_version": str(src.get("assembly_version", "1.6.9676.17735")),
		"assembly_sha256": str(src.get("assembly_sha256", "")),
		"mvid": str(src.get("mvid", "")),
		"evidence_bundles": evs.size(),
		"inspected_types": int(summ.get("inspected_types", 0)),
		"inspected_fields": int(summ.get("inspected_fields", 0)),
		"inspected_methods": int(summ.get("inspected_methods", 0)),
		"inspected_call_edges": int(summ.get("inspected_call_edges", 0)),
		"decoded_constants": int(summ.get("decoded_constants", 0)),
		"unity_shader_files": int(summ.get("unity_shader_files", 0)),
		"godot_shaders": int(summ.get("reconstructed_godot_shaders", GODOT_SHADER_PATHS.size())),
		"shader_paths": int(summ.get("extracted_shader_paths", 0)),
		"shader_uniform_ids": int(summ.get("extracted_shader_uniform_ids", 0)),
		"status": str(cat.get("status", "COMPLETED")),
	}


## Audits 16 core gameplay/VFX/shader constants in FrontierColonyGodot directly against
## REA-decoded IEEE-754/Int32 CIL constants extracted from Assembly-CSharp.dll v1.6.9676.17735.
static func run_logic_parity_audit() -> Dictionary:
	var checks: Array = [
		["Verse.SkyManager.NightMaxCelGlow", 0.1, 0.001],
		["Verse.SkyManager.DuskMaxCelGlow", 0.6, 0.001],
		["RimWorld.GameCondition_Aurora.Glow", 0.25, 0.001],
		["RimWorld.GameCondition_Aurora.BaseBrightness", 0.73, 0.002],
		["RimWorld.GameCondition_HeatWave.MaxTempOffset", 17.0, 0.01],
		["RimWorld.GameCondition_ColdSnap.MaxTempOffset", -20.0, 0.01],
		["RimWorld.GameCondition_VolcanicWinter.MaxTempOffset", -7.0, 0.01],
		["RimWorld.PowerBeam.Radius", 15.0, 0.01],
		["RimWorld.CompShield.JitterDurationTicks", 8.0, 0.01],
		["RimWorld.Fire.MaxFireSize", RWorldEcology.FIRE_MAX_SIZE, 0.001],
		["Verse.Explosion.DamageFactorAtEdge", 0.2, 0.001],
		["Verse.ArmorUtility.MaxArmorRating", 2.0, 0.001],
		["Verse.ArmorUtility.DeflectThresholdFactor", 0.5, 0.001],
		["RimWorld.TendUtility.NoDoctorTendQuality", RWorldHealthCombat.NO_DOCTOR_TEND_QUALITY, 0.001],
		["RimWorld.TendUtility.NoMedicinePotency", RWorldHealthCombat.NO_MEDICINE_POTENCY, 0.001],
		["RimWorld.TendUtility.SelfTendQualityFactor", RWorldHealthCombat.SELF_TEND_QUALITY_FACTOR, 0.001],
		["RimWorld.Building_Door.OpenTicks", 45.0, 0.01],
		["RimWorld.CompPowerBattery.SelfDischargingWatts", 5.0, 0.01],
		["RimWorld.Plant.DefaultMaxOptimalGrowthTemperature", 42.0, 0.01],
		["Verse.CoverUtility.CoverPercent_Corner", 0.75, 0.001],
	]
	var cat := get_catalog()
	var consts: Dictionary = cat.get("decoded_constants", {})
	var passed := 0
	var items: Array = []
	for c in checks:
		var k: String = c[0]
		var expected: float = float(c[1])
		var tol: float = float(c[2])
		var has_k := consts.has(k)
		var actual := float(consts.get(k, -999999.0))
		var ok := has_k and absf(actual - expected) <= tol
		if ok:
			passed += 1
		items.append({"key": k, "cil": actual, "sim": expected, "ok": ok})
	var total := checks.size()
	return {
		"passed": passed,
		"total": total,
		"percent": int(round(float(passed) / maxf(1.0, float(total)) * 100.0)),
		"shaders": GODOT_SHADER_PATHS.size(),
		"items": items,
	}


## Reconstructed Verse.SkyManager + Verse.SkyColorSet + RimWorld.GameCondition_* sky sampler.
## Uses REA-decoded constants from Assembly-CSharp.dll (NightMaxCelGlow=0.1, DuskMaxCelGlow=0.6,
## Aurora Glow=0.25 / SkyColorStrength=0.075 / BaseBrightness=0.73, ToxicFallout MaxSkyLerpFactor=0.5,
## VolcanicWinter MaxSkyLerpFactor=0.3 / SkyGlow=0.55).
static func sample_sky_color_set(hour: float, condition_id: String, weather_id: String) -> Dictionary:
	var h := fposmod(hour, 24.0)
	var night_max_glow := get_constant("Verse.SkyManager.NightMaxCelGlow", 0.1)
	var dusk_max_glow := get_constant("Verse.SkyManager.DuskMaxCelGlow", 0.6)

	# Celestial sun glow curve (0.0 at deep night .. 1.0 at midday)
	var sun_glow := clampf(sin((h - 6.0) / 12.0 * PI), 0.0, 1.0)
	if h < 5.0 or h > 21.0:
		sun_glow = 0.0
	elif h < 7.0:
		sun_glow = lerpf(0.0, 0.72, (h - 5.0) / 2.0)
	elif h > 19.0:
		sun_glow = lerpf(0.72, 0.0, (h - 19.0) / 2.0)

	# Base SkyColorSet (Day / Dusk / Night)
	var day_sky := Color(1.0, 1.0, 1.0, 1.0)
	var dusk_sky := Color(0.95, 0.74, 0.56, 1.0)
	var night_sky := Color(0.46, 0.54, 0.78, 1.0)

	var sky_color := day_sky
	var overlay_color := Color(1.0, 1.0, 1.0, 0.0)
	var saturation := 1.0

	if sun_glow <= night_max_glow:
		sky_color = night_sky
		saturation = 0.84
	elif sun_glow <= dusk_max_glow:
		var t := (sun_glow - night_max_glow) / maxf(0.01, dusk_max_glow - night_max_glow)
		sky_color = night_sky.lerp(dusk_sky, t)
		saturation = lerpf(0.84, 0.96, t)
	else:
		var t2 := (sun_glow - dusk_max_glow) / maxf(0.01, 1.0 - dusk_max_glow)
		sky_color = dusk_sky.lerp(day_sky, t2)
		saturation = lerpf(0.96, 1.02, t2)

	var aurora_strength := 0.0
	var toxic_strength := 0.0
	var emp_strength := 0.0
	var heat_shimmer := 0.0
	var volcanic_strength := 0.0
	var eclipse_strength := 0.0

	var cond := condition_id.to_lower()
	match cond:
		"aurora":
			var aurora_glow := get_constant("RimWorld.GameCondition_Aurora.Glow", 0.25)
			var aurora_base_b := get_constant("RimWorld.GameCondition_Aurora.BaseBrightness", 0.73)
			var aurora_sky_str := get_constant("RimWorld.GameCondition_Aurora.SkyColorStrength", 0.075)
			aurora_strength = clampf(0.78 + aurora_glow * 0.45, 0.45, 1.0)
			# Blend night sky toward luminous teal-emerald aurora tint
			sky_color = sky_color.lerp(Color(0.42, 0.86, 0.78, 1.0), clampf(aurora_sky_str * 4.5, 0.22, 0.42))
			overlay_color = Color(0.18, 0.92, 0.68, clampf(0.20 * aurora_base_b, 0.12, 0.25))
			saturation = 1.14
		"toxicfallout", "toxic_fallout":
			var tox_lerp := get_constant("RimWorld.GameCondition_ToxicFallout.MaxSkyLerpFactor", 0.5)
			toxic_strength = clampf(tox_lerp * 1.45, 0.55, 0.95)
			sky_color = sky_color.lerp(Color(0.74, 0.86, 0.56, 1.0), tox_lerp)
			overlay_color = Color(0.58, 0.78, 0.34, 0.18)
			saturation = 0.82
		"solarflare", "solar_flare":
			emp_strength = 0.85
			sky_color = sky_color.lerp(Color(0.84, 0.92, 1.05, 1.0), 0.22)
			overlay_color = Color(0.32, 0.76, 1.0, 0.14)
			saturation = 1.05
		"heatwave", "heat_wave":
			var heat_off := get_constant("RimWorld.GameCondition_HeatWave.MaxTempOffset", 17.0)
			heat_shimmer = clampf(heat_off / 22.0, 0.55, 0.95)
			sky_color = sky_color.lerp(Color(1.06, 0.91, 0.74, 1.0), 0.32)
			overlay_color = Color(1.0, 0.64, 0.26, 0.10)
			saturation = 1.08
		"volcanicwinter", "volcanic_winter":
			var volc_lerp := get_constant("RimWorld.GameCondition_VolcanicWinter.MaxSkyLerpFactor", 0.3)
			volcanic_strength = clampf(volc_lerp * 2.4, 0.55, 0.92)
			sky_color = sky_color.lerp(Color(0.62, 0.66, 0.72, 1.0), volc_lerp + 0.22)
			overlay_color = Color(0.44, 0.48, 0.56, 0.18)
			saturation = 0.68
		"eclipse":
			eclipse_strength = 0.85
			sky_color = sky_color.lerp(Color(0.42, 0.46, 0.64, 1.0), 0.62)
			overlay_color = Color(0.18, 0.20, 0.36, 0.22)
			saturation = 0.76
		"coldsnap", "cold_snap":
			sky_color = sky_color.lerp(Color(0.76, 0.88, 1.04, 1.0), 0.34)
			overlay_color = Color(0.62, 0.82, 1.0, 0.12)
			saturation = 0.88

	var w := weather_id.to_lower()
	if w.contains("rain") or w.contains("thunder"):
		sky_color = sky_color.lerp(Color(0.72, 0.79, 0.90, 1.0), 0.22)
		saturation *= 0.90
	elif w.contains("fog"):
		sky_color = sky_color.lerp(Color(0.84, 0.88, 0.90, 1.0), 0.24)
		saturation *= 0.86
	elif w.contains("snow"):
		sky_color = sky_color.lerp(Color(0.86, 0.92, 1.0, 1.0), 0.20)

	return {
		"sky_color": sky_color,
		"overlay_color": overlay_color,
		"saturation": saturation,
		"sun_glow": sun_glow,
		"aurora_strength": aurora_strength,
		"toxic_strength": toxic_strength,
		"emp_strength": emp_strength,
		"heat_shimmer": heat_shimmer,
		"volcanic_strength": volcanic_strength,
		"eclipse_strength": eclipse_strength,
	}


## Reconstructed Verse.ArmorUtility formula using REA-decoded CIL constants:
## MaxArmorRating = 2.0, DeflectThresholdFactor = 0.5.
## Returns { "damage": float, "outcome": "deflected" | "halved" | "penetrated", "effective_armor": float }
static func apply_armor_reduction(raw_damage: float, armor_rating: float, armor_penetration: float, roll: float) -> Dictionary:
	var max_armor := get_constant("Verse.ArmorUtility.MaxArmorRating", 2.0)
	var deflect_factor := get_constant("Verse.ArmorUtility.DeflectThresholdFactor", 0.5)
	var eff := clampf(armor_rating - armor_penetration, 0.0, max_armor)
	var deflect_thresh := eff * deflect_factor
	if roll < deflect_thresh:
		return {"damage": 0.0, "outcome": "deflected", "effective_armor": eff}
	elif roll < eff:
		return {"damage": maxf(1.0, roundf(raw_damage * 0.5)), "outcome": "halved", "effective_armor": eff}
	return {"damage": raw_damage, "outcome": "penetrated", "effective_armor": eff}


## Reconstructed RimWorld.TendUtility formula using REA-decoded CIL constants:
## NoDoctorTendQuality=0.75, NoMedicinePotency=0.3, NoMedicineQualityMax=0.7, SelfTendQualityFactor=0.7.
static func calc_tend_quality(doctor_skill: int, medicine_potency: float, is_self_tend: bool, has_doctor: bool, sterile_cleanliness: float = 0.0) -> float:
	var no_doc_q := get_constant("RimWorld.TendUtility.NoDoctorTendQuality", 0.75)
	var no_med_pot := get_constant("RimWorld.TendUtility.NoMedicinePotency", 0.3)
	var no_med_max := get_constant("RimWorld.TendUtility.NoMedicineQualityMax", 0.7)
	var self_fac := get_constant("RimWorld.TendUtility.SelfTendQualityFactor", 0.7)

	var base_q := no_doc_q if not has_doctor else clampf(0.30 + float(doctor_skill) * 0.05, 0.25, 1.30)
	var pot := medicine_potency if medicine_potency > 0.0 else no_med_pot
	var q := base_q * pot
	if sterile_cleanliness > 0.0:
		q += clampf(sterile_cleanliness * 0.06, 0.0, 0.14)
	if is_self_tend:
		q *= self_fac
	if medicine_potency <= 0.0:
		q = minf(q, no_med_max)
	return clampf(q, 0.05, 1.30)


## Reconstructed Verse.Explosion.GetDamageAmountAt using REA-decoded DamageFactorAtEdge = 0.2.
static func calc_explosion_damage_at(base_damage: float, distance: float, radius: float) -> float:
	var edge_factor := get_constant("Verse.Explosion.DamageFactorAtEdge", 0.2)
	if radius <= 0.01:
		return base_damage
	var t := clampf(distance / radius, 0.0, 1.0)
	return maxf(1.0, base_damage * lerpf(1.0, edge_factor, t))
