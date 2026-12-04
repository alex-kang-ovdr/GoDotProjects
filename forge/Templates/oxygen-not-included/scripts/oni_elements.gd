extends RefCounted
class_name OniElements

# C:/Temp/Oxygen 역공학 추출 정본 데이터 로더 (res://data/*_extracted.json)
# 원작 YAML(196원소) · worldgen(13바이옴 + sandstoneBase) · GraphML(97기술) · Klei 공식 한국어(PO) 기반

const CYCLE_SECONDS := 600.0
const GAS_TICK_DT := 0.2
const CONDUIT_TICK_DT := 1.0
const DUPE_O2_KG_PER_S := 0.1
const DUPE_CO2_KG_PER_S := 0.002
const DUPE_KCAL_MAX := 4000.0
const DUPE_KCAL_PER_CYCLE := 1000.0

const DIFFUSER_ALGAE_KG_PER_S := 0.55
const DIFFUSER_O2_KG_PER_S := 0.5
const DIFFUSER_OUT_TEMP_C := 30.0
const DIFFUSER_MAX_PRESSURE_KG := 1.8
const DIFFUSER_POWER_W := 120.0

const ELECTROLYZER_WATER_KG_PER_S := 1.0
const ELECTROLYZER_O2_KG_PER_S := 0.888
const ELECTROLYZER_H2_KG_PER_S := 0.112
const ELECTROLYZER_OUT_TEMP_C := 70.0
const ELECTROLYZER_POWER_W := 120.0
const ELECTROLYZER_MAX_PRESSURE_KG := 1.8

const MANUAL_GEN_POWER_W := 400.0
const COAL_GEN_POWER_W := 600.0
const COAL_GEN_CARBON_KG_PER_S := 1.0
const COAL_GEN_CO2_KG_PER_S := 0.02
const COAL_GEN_OUT_TEMP_C := 110.0

const H2_GEN_POWER_W := 800.0
const H2_GEN_H2_KG_PER_S := 0.1
const H2_GEN_BUFFER_KG := 2.0

const TURBINE_POWER_W := 850.0
const TURBINE_MIN_STEAM_C := 125.0
const TURBINE_MAX_BODY_C := 100.0
const TURBINE_STEAM_KG_PER_S := 2.0

const LIQUID_PIPE_MAX_KG := 10.0
const GAS_PIPE_MAX_KG := 1.0
const LIQUID_PUMP_POWER_W := 240.0
const LIQUID_PUMP_KG_PER_S := 10.0
const GAS_PUMP_POWER_W := 240.0
const GAS_PUMP_KG_PER_S := 0.5

const BATTERY_CAPACITY_J := 10000.0
const BATTERY_LEAK_J_PER_S := 1.6666666

const RESEARCH_POWER_W := 60.0
const RESEARCH_DIRT_PER_PT := 50.0

const MEALWOOD_GROWTH_S := 1800.0
const MEALWOOD_DIRT_KG_PER_S := 0.0166667
const MEALWOOD_HARVEST_KCAL := 600.0
const MEALWOOD_MIN_C := 10.0
const MEALWOOD_MAX_C := 30.0
const MEALWOOD_MIN_GAS_KG := 0.15

const DIG_RETURN_RATIO := 0.5

static var _loaded := false
static var elements: Dictionary = {}
static var techs: Dictionary = {}
static var buildings: Dictionary = {}
static var worldgen: Dictionary = {}
static var manifest: Dictionary = {}
static var csharp_logic: Dictionary = {}
static var csharp_buildings: Dictionary = {}
static var csharp_critters: Dictionary = {}
static var csharp_crops: Dictionary = {}
static var csharp_botany: Dictionary = {}
static var csharp_rocketry: Dictionary = {}
static var csharp_ranching: Dictionary = {}
static var csharp_env: Dictionary = {}
static var csharp_mechanics: Dictionary = {}
static var csharp_utilities: Dictionary = {}
static var csharp_advanced: Dictionary = {}
static var csharp_foods: Dictionary = {}
static var csharp_geysers: Dictionary = {}
static var csharp_diseases: Dictionary = {}
static var csharp_rooms: Dictionary = {}
static var csharp_recipes: Dictionary = {}
static var csharp_traits: Dictionary = {}
static var csharp_physiology: Dictionary = {}
static var csharp_tuning: Dictionary = {}
static var rea_simdll_data: Dictionary = {}
static var simdll_constants: Dictionary = {}
static var rea_managed_constants: Dictionary = {}
static var rea_nuclear_constants: Dictionary = {}
static var rea_bionic_constants: Dictionary = {}
static var rea_worldgen_constants: Dictionary = {}
static var rea_biome_bands: Array = []
static var rea_geyser_types: Array = []
static var rea_geyser_types_map: Dictionary = {}

const BUILDING_COLORS := {
	"tile": Color(0.60, 0.64, 0.70, 1.0),
	"insulated_tile": Color(0.76, 0.66, 0.52, 1.0),
	"door": Color(0.64, 0.70, 0.78, 1.0),
	"mech_door": Color(0.46, 0.64, 0.82, 1.0),
	"ladder": Color(0.74, 0.58, 0.34, 1.0),
	"cot": Color(0.46, 0.62, 0.88, 1.0),
	"storage": Color(0.54, 0.58, 0.64, 1.0),
	"ceiling_light": Color(1.0, 0.92, 0.52, 1.0),
	"outhouse": Color(0.58, 0.44, 0.30, 1.0),
	"wash_basin": Color(0.46, 0.78, 0.82, 1.0),
	"mess_table": Color(0.64, 0.52, 0.40, 1.0),
	"ration_box": Color(0.86, 0.74, 0.30, 1.0),
	"microbe_musher": Color(0.56, 0.72, 0.46, 1.0),
	"electric_grill": Color(0.82, 0.46, 0.32, 1.0),
	"flower_pot": Color(0.42, 0.82, 0.46, 1.0),
	"decor_painting": Color(0.92, 0.72, 0.38, 1.0),
	"sculpture": Color(0.86, 0.88, 0.94, 1.0),
	"diffuser": Color(0.30, 0.76, 0.62, 1.0),
	"electrolyzer": Color(0.28, 0.74, 0.94, 1.0),
	"co2_skimmer": Color(0.72, 0.62, 0.34, 1.0),
	"water_sieve": Color(0.38, 0.70, 0.86, 1.0),
	"generator": Color(0.88, 0.68, 0.24, 1.0),
	"coal_gen": Color(0.46, 0.36, 0.32, 1.0),
	"hydrogen_gen": Color(0.74, 0.42, 0.84, 1.0),
	"steam_turbine": Color(0.76, 0.82, 0.88, 1.0),
	"solar_panel": Color(0.26, 0.56, 0.92, 1.0),
	"battery": Color(0.36, 0.80, 0.42, 1.0),
	"smart_battery": Color(0.32, 0.92, 0.58, 1.0),
	"wire": Color(0.95, 0.56, 0.22, 1.0),
	"logic_wire": Color(0.28, 0.96, 0.44, 1.0),
	"atmo_sensor": Color(0.34, 0.88, 0.96, 1.0),
	"thermo_sensor": Color(0.96, 0.52, 0.30, 1.0),
	"thermo_aquatuner": Color(0.28, 0.68, 0.96, 1.0),
	"metal_refinery": Color(0.86, 0.52, 0.28, 1.0),
	"oil_refinery": Color(0.48, 0.36, 0.54, 1.0),
	"aetn": Color(0.48, 0.84, 0.98, 1.0),
	"poi_vending": Color(0.76, 0.54, 0.82, 1.0),
	"poi_desk": Color(0.68, 0.74, 0.82, 1.0),
	"liquid_pipe": Color(0.24, 0.62, 0.96, 1.0),
	"liquid_pump": Color(0.20, 0.54, 0.88, 1.0),
	"liquid_vent": Color(0.38, 0.74, 0.98, 1.0),
	"liquid_reservoir": Color(0.28, 0.66, 0.92, 1.0),
	"gas_pipe": Color(0.36, 0.88, 0.78, 1.0),
	"gas_pump": Color(0.26, 0.74, 0.68, 1.0),
	"gas_vent": Color(0.56, 0.94, 0.88, 1.0),
	"gas_reservoir": Color(0.88, 0.46, 0.32, 1.0),
	"farm_tile": Color(0.38, 0.68, 0.34, 1.0),
	"research_station": Color(0.56, 0.50, 0.88, 1.0),
	"rocket_steam_engine": Color(0.86, 0.72, 0.32, 1.0),
	"rocket_research_module": Color(0.46, 0.72, 0.94, 1.0),
	"rocket_command_module": Color(0.82, 0.86, 0.92, 1.0),
	"geyser_steam": Color(0.68, 0.80, 0.88, 1.0),
	"geyser_water": Color(0.82, 0.32, 0.28, 1.0),
	"geyser_hydrogen": Color(0.76, 0.38, 0.82, 1.0),
	"fire_pole": Color(0.92, 0.62, 0.24, 1.0),
	"auto_sweeper": Color(0.42, 0.84, 0.96, 1.0),
	"sweep_station": Color(0.54, 0.78, 0.92, 1.0),
	"conveyor_loader": Color(0.66, 0.60, 0.50, 1.0),
	"ranch_station": Color(0.76, 0.58, 0.36, 1.0),
	"incubator": Color(0.88, 0.72, 0.42, 1.0),
	"oxygen_dock": Color(0.36, 0.82, 0.94, 1.0),
	"telescope": Color(0.62, 0.74, 0.96, 1.0),
	"bunker_door": Color(0.48, 0.54, 0.62, 1.0),
	"space_scanner": Color(0.38, 0.86, 0.96, 1.0),
	"bunker_tile": Color(0.42, 0.48, 0.56, 1.0),
	"medical_cot": Color(0.86, 0.92, 0.96, 1.0),
	"apothecary": Color(0.36, 0.90, 0.58, 1.0),
	"massage_table": Color(0.46, 0.76, 0.94, 1.0),
	"wash_sink": Color(0.48, 0.84, 0.92, 1.0),
	"water_cooler": Color(0.34, 0.72, 0.96, 1.0),
	"shower": Color(0.56, 0.88, 0.98, 1.0),
	"flush_toilet": Color(0.76, 0.82, 0.88, 1.0),
	"jukebot": Color(0.76, 0.42, 0.96, 1.0),
	"arcade_cabinet": Color(0.88, 0.34, 0.68, 1.0),
	"gas_filter": Color(0.44, 0.86, 0.56, 1.0),
	"liquid_filter": Color(0.28, 0.66, 0.96, 1.0),
	"conveyor_chute": Color(0.72, 0.62, 0.48, 1.0),
	"rocket_cargo_bay": Color(0.78, 0.46, 0.36, 1.0),
	"suit_maker": Color(0.92, 0.78, 0.34, 1.0),
	"metal_tile": Color(0.84, 0.68, 0.42, 1.0),
	"suit_dock": Color(0.32, 0.74, 0.96, 1.0),
	"suit_checkpoint": Color(0.36, 0.88, 0.72, 1.0),
	"logic_switch": Color(0.30, 0.96, 0.48, 1.0),
	"logic_and": Color(0.28, 0.86, 0.68, 1.0),
	"logic_or": Color(0.34, 0.88, 0.76, 1.0),
	"logic_not": Color(0.96, 0.44, 0.36, 1.0),
	"logic_buffer": Color(0.46, 0.84, 0.96, 1.0),
	"logic_alarm": Color(0.98, 0.32, 0.28, 1.0),
	"petrol_gen": Color(0.76, 0.42, 0.24, 1.0),
	"rock_crusher": Color(0.64, 0.56, 0.48, 1.0),
	"kiln": Color(0.82, 0.46, 0.26, 1.0),
	"rocket_petroleum_engine": Color(0.86, 0.54, 0.26, 1.0),
	"rocket_fuel_tank": Color(0.90, 0.64, 0.22, 1.0),
	"rocket_oxidizer_tank": Color(0.42, 0.80, 0.96, 1.0),
	"glass_tile": Color(0.68, 0.92, 1.0, 0.85),
	"travel_tube": Color(0.38, 0.88, 0.98, 0.90),
	"travel_tube_entrance": Color(0.30, 0.78, 0.96, 1.0),
	"jetsuit_dock": Color(0.96, 0.56, 0.24, 1.0),
	"jetsuit_checkpoint": Color(0.96, 0.74, 0.28, 1.0),
	"super_computer": Color(0.34, 0.90, 0.62, 1.0),
	"planetarium": Color(0.74, 0.44, 0.98, 1.0),
	"hydroponic_tile": Color(0.34, 0.76, 0.52, 1.0),
	"planter_box": Color(0.68, 0.46, 0.34, 1.0),
	"wheezewort": Color(0.42, 0.86, 0.98, 1.0),
	"sauna": Color(0.82, 0.56, 0.36, 1.0),
	"hottub": Color(0.44, 0.78, 0.96, 1.0),
	"beach_chair": Color(0.98, 0.84, 0.42, 1.0),
	"deodorizer": Color(0.42, 0.92, 0.78, 1.0),
	"thermo_regulator": Color(0.36, 0.82, 0.96, 1.0),
	"natgas_gen": Color(0.86, 0.52, 0.22, 1.0),
	"polymer_press": Color(0.74, 0.86, 0.36, 1.0),
	"liquid_shutoff": Color(0.24, 0.72, 0.98, 1.0),
	"gas_shutoff": Color(0.34, 0.94, 0.76, 1.0),
	"logic_xor": Color(0.86, 0.56, 0.98, 1.0),
	"logic_filter": Color(0.98, 0.72, 0.32, 1.0),
	"drywall": Color(0.54, 0.60, 0.68, 1.0),
	"tempshift_plate": Color(0.46, 0.72, 0.92, 1.0),
	"fridge": Color(0.76, 0.92, 0.98, 1.0),
	"compost": Color(0.58, 0.44, 0.28, 1.0),
	"desalinator": Color(0.32, 0.78, 0.96, 1.0),
	"power_transformer": Color(0.92, 0.68, 0.28, 1.0),
	"radbolt_gen": Color(0.48, 0.98, 0.36, 1.0),
	"airflow_tile": Color(0.44, 0.78, 0.90, 1.0),
	"mesh_tile": Color(0.56, 0.66, 0.74, 1.0),
	"carpet_tile": Color(0.84, 0.36, 0.44, 1.0),
	"plastic_tile": Color(0.88, 0.92, 0.62, 1.0),
	"algae_terrarium": Color(0.34, 0.84, 0.56, 1.0),
	"rust_deoxidizer": Color(0.82, 0.44, 0.28, 1.0),
	"glass_forge": Color(0.96, 0.64, 0.26, 1.0),
	"oxylite_refinery": Color(0.38, 0.88, 0.96, 1.0),
	"molecular_forge": Color(0.68, 0.48, 0.96, 1.0),
	"fertilizer_maker": Color(0.64, 0.56, 0.32, 1.0),
	"ice_fan": Color(0.48, 0.88, 1.0, 1.0),
	"geotuner": Color(0.38, 0.92, 0.74, 1.0),
	"espresso_machine": Color(0.76, 0.48, 0.30, 1.0),
	"wind_tunnel": Color(0.42, 0.86, 0.98, 1.0),
	"wattage_sensor": Color(0.98, 0.80, 0.28, 1.0),
	"time_sensor": Color(0.46, 0.86, 0.96, 1.0),
	"germ_sensor": Color(0.46, 0.96, 0.38, 1.0),
	"rocket_hydrogen_engine": Color(0.38, 0.92, 1.0, 1.0),
	"ethanol_distiller": Color(0.42, 0.88, 0.62, 1.0),
	"wood_burner": Color(0.68, 0.46, 0.26, 1.0),
	"algae_distiller": Color(0.36, 0.86, 0.50, 1.0),
	"conveyor_rail": Color(0.88, 0.68, 0.36, 1.0),
	"solid_shutoff": Color(0.92, 0.74, 0.32, 1.0),
	"memory_toggle": Color(0.56, 0.88, 0.98, 1.0),
	"logic_counter": Color(0.96, 0.68, 0.38, 1.0),
	"hydro_sensor": Color(0.28, 0.76, 0.98, 1.0),
	"critter_sensor": Color(0.92, 0.62, 0.42, 1.0),
	"motion_sensor": Color(0.42, 0.96, 0.74, 1.0),
	"light_sensor": Color(1.0, 0.92, 0.46, 1.0),
	"sun_lamp": Color(1.0, 0.90, 0.38, 1.0),
	"meteor_blaster": Color(0.98, 0.42, 0.28, 1.0),
	"missile_fabricator": Color(0.78, 0.54, 0.36, 1.0),
	"soda_fountain": Color(0.42, 0.84, 0.98, 1.0),
	"juicer": Color(0.96, 0.68, 0.28, 1.0),
	"oil_well": Color(0.32, 0.28, 0.36, 1.0),
	"auto_miner": Color(0.98, 0.72, 0.24, 1.0),
	"high_pressure_vent": Color(0.96, 0.56, 0.26, 1.0),
	"chlorinator": Color(0.68, 0.96, 0.42, 1.0),
	"shearing_station": Color(0.92, 0.84, 0.68, 1.0),
	"milking_station": Color(0.94, 0.96, 1.0, 1.0),
	"uranium_centrifuge": Color(0.36, 0.98, 0.46, 1.0),
	"liquid_bridge": Color(0.28, 0.74, 0.98, 1.0),
	"gas_bridge": Color(0.38, 0.94, 0.78, 1.0),
	"conveyor_bridge": Color(0.90, 0.72, 0.38, 1.0),
	"conductive_panel": Color(0.34, 0.88, 0.96, 1.0),
	"liquid_element_sensor": Color(0.28, 0.82, 0.98, 1.0),
	"gas_element_sensor": Color(0.42, 0.96, 0.80, 1.0),
	"conveyor_element_sensor": Color(0.94, 0.78, 0.40, 1.0),
	"logic_multiplexer": Color(0.76, 0.58, 0.98, 1.0),
	"pixel_pack": Color(0.32, 0.96, 0.88, 1.0),
	"great_monument": Color(0.86, 0.92, 1.0, 1.0),
	"space_heater": Color(0.98, 0.54, 0.24, 1.0),
	"liquid_tepidizer": Color(1.0, 0.42, 0.18, 1.0),
	"ice_maker": Color(0.46, 0.88, 1.0, 1.0),
	"gas_range": Color(0.96, 0.62, 0.28, 1.0),
	"food_dehydrator": Color(0.90, 0.72, 0.36, 1.0),
	"spice_grinder": Color(0.68, 0.86, 0.36, 1.0),
	"power_control_station": Color(1.0, 0.84, 0.28, 1.0),
	"farm_station": Color(0.38, 0.92, 0.52, 1.0),
	"hand_sanitizer": Color(0.42, 0.96, 0.78, 1.0),
	"ore_scrubber": Color(0.56, 0.96, 0.44, 1.0),
	"smart_storage": Color(0.46, 0.78, 0.96, 1.0),
	"solid_filter": Color(0.94, 0.74, 0.34, 1.0),
	"wire_bridge": Color(0.96, 0.64, 0.26, 1.0),
	"logic_bridge": Color(0.34, 0.96, 0.56, 1.0),
	"radiant_liquid_pipe": Color(0.98, 0.72, 0.26, 1.0),
	"insulated_liquid_pipe": Color(0.76, 0.66, 0.52, 1.0),
	"luxury_bed": Color(0.88, 0.62, 0.96, 1.0),
	"mechanical_surfboard": Color(0.32, 0.86, 1.0, 1.0),
	"biodiesel_engine": Color(0.46, 0.96, 0.52, 1.0),
	"solid_booster": Color(0.98, 0.62, 0.24, 1.0),
	"mission_control": Color(0.36, 0.90, 0.98, 1.0),
	"gantry": Color(0.92, 0.78, 0.28, 1.0),
	"milk_press": Color(0.92, 0.94, 0.84, 1.0),
	"milk_separator": Color(0.88, 0.92, 1.0, 1.0),
	"clothing_loom": Color(0.88, 0.52, 0.96, 1.0),
	"egg_cracker": Color(0.98, 0.86, 0.44, 1.0),
	"food_rehydrator": Color(0.44, 0.88, 0.96, 1.0),
	"doctor_station": Color(0.56, 0.96, 0.78, 1.0),
	"disease_clinic": Color(0.36, 0.98, 0.86, 1.0),
	"radiant_gas_pipe": Color(0.56, 0.98, 0.48, 1.0),
	"insulated_gas_pipe": Color(0.86, 0.74, 0.54, 1.0),
	"mini_liquid_pump": Color(0.38, 0.82, 0.98, 1.0),
	"mini_gas_pump": Color(0.46, 0.96, 0.76, 1.0),
	"large_transformer": Color(1.0, 0.76, 0.24, 1.0),
	"logic_demultiplexer": Color(0.42, 0.96, 0.82, 1.0),
	"critter_condo": Color(0.96, 0.64, 0.78, 1.0),
	"nuclear_reactor": Color(0.24, 0.94, 0.86, 1.0),
}

static func ensure_loaded() -> void:
	if _loaded:
		return
	_loaded = true

	var raw_el: Variant = _load_json("res://data/elements_extracted.txt")
	if raw_el is Dictionary and not raw_el.is_empty():
		for k_v in raw_el.keys():
			var k := String(k_v)
			var d: Dictionary = raw_el[k]
			var rgb: Array = d.get("color", [0.5, 0.5, 0.5])
			if rgb.size() >= 3:
				d["color_val"] = Color(float(rgb[0]), float(rgb[1]), float(rgb[2]), 1.0)
			else:
				d["color_val"] = Color(0.5, 0.5, 0.5, 1.0)
			elements[k] = d

	if not elements.has("Vacuum"):
		elements["Vacuum"] = {
			"name_ko": "진공",
			"state": "gas",
			"shc": 0.0,
			"tc": 0.0,
			"molar_mass": 0.0,
			"default_mass": 0.0,
			"max_mass": 0.0,
			"low_c": null,
			"high_c": null,
			"color_val": Color(0.06, 0.07, 0.10, 1.0),
		}
	if not elements.has("Ethanol"):
		elements["Ethanol"] = {
			"name_ko": "에탄올", "state": "liquid", "shc": 2.46, "tc": 0.171, "molar_mass": 46.07,
			"default_mass": 789.0, "max_mass": 1000.0, "low_c": -114.05, "high_c": 78.35, "high_target": "CarbonDioxide",
			"color_val": Color(0.42, 0.90, 0.62, 1.0),
		}
	if not elements.has("WoodLog"):
		elements["WoodLog"] = {
			"name_ko": "목재", "state": "solid", "shc": 1.70, "tc": 0.22, "molar_mass": 50.0,
			"default_mass": 500.0, "max_mass": 1000.0, "low_c": null, "high_c": 350.0, "high_target": "Carbon",
			"color_val": Color(0.64, 0.44, 0.24, 1.0),
		}
	if not elements.has("MissileAmmo"):
		elements["MissileAmmo"] = {
			"name_ko": "요격 미사일", "state": "solid", "shc": 0.49, "tc": 50.0, "molar_mass": 55.8,
			"default_mass": 10.0, "max_mass": 100.0, "low_c": null, "high_c": null,
			"color_val": Color(0.95, 0.44, 0.28, 1.0),
		}
	if not elements.has("UraniumOre"):
		elements["UraniumOre"] = {
			"name_ko": "우라늄 광석", "state": "solid", "shc": 0.20, "tc": 2.0, "molar_mass": 238.0,
			"default_mass": 800.0, "max_mass": 1000.0, "low_c": null, "high_c": 132.85, "high_target": "EnrichedUranium",
			"color_val": Color(0.38, 0.86, 0.34, 1.0),
		}
	if not elements.has("EnrichedUranium"):
		elements["EnrichedUranium"] = {
			"name_ko": "농축 우라늄", "state": "solid", "shc": 1.00, "tc": 20.0, "molar_mass": 235.0,
			"default_mass": 200.0, "max_mass": 1000.0, "low_c": null, "high_c": 832.85,
			"color_val": Color(0.28, 1.0, 0.44, 1.0),
		}
	if not elements.has("DepletedUranium"):
		elements["DepletedUranium"] = {
			"name_ko": "열화 우라늄", "state": "solid", "shc": 0.90, "tc": 20.0, "molar_mass": 238.0,
			"default_mass": 600.0, "max_mass": 1000.0, "low_c": null, "high_c": 632.85,
			"color_val": Color(0.46, 0.56, 0.42, 1.0),
		}
	if not elements.has("Brackene"):
		elements["Brackene"] = {
			"name_ko": "브래킨 우유", "state": "liquid", "shc": 3.40, "tc": 0.60, "molar_mass": 30.0,
			"default_mass": 800.0, "max_mass": 1000.0, "low_c": -12.0, "high_c": 105.0,
			"color_val": Color(0.92, 0.96, 1.0, 1.0),
		}
	if not elements.has("Diamond"):
		elements["Diamond"] = {
			"name_ko": "다이아몬드", "state": "solid", "shc": 0.516, "tc": 80.0, "molar_mass": 12.01,
			"default_mass": 800.0, "max_mass": 1000.0, "low_c": null, "high_c": 3926.85,
			"color_val": Color(0.72, 0.94, 1.0, 1.0),
		}
	if not elements.has("DehydratedFood"):
		elements["DehydratedFood"] = {
			"name_ko": "건조 비상식량", "state": "solid", "shc": 1.20, "tc": 0.15, "molar_mass": 40.0,
			"default_mass": 10.0, "max_mass": 200.0, "low_c": null, "high_c": null,
			"color_val": Color(0.94, 0.78, 0.36, 1.0),
		}
	if not elements.has("Biodiesel"):
		elements["Biodiesel"] = {
			"name_ko": "바이오디젤", "state": "liquid", "shc": 2.10, "tc": 0.18, "molar_mass": 180.0,
			"default_mass": 800.0, "max_mass": 1000.0, "low_c": -40.0, "high_c": 320.0,
			"color_val": Color(0.52, 0.96, 0.44, 1.0),
		}
	if not elements.has("Brackwax"):
		elements["Brackwax"] = {
			"name_ko": "브래큰 왁스", "state": "solid", "shc": 1.60, "tc": 0.25, "molar_mass": 90.0,
			"default_mass": 200.0, "max_mass": 1000.0, "low_c": null, "high_c": 160.0,
			"color_val": Color(0.92, 0.88, 0.98, 1.0),
		}
	if not elements.has("SnazzySuit"):
		elements["SnazzySuit"] = {
			"name_ko": "멋쟁이 정장", "state": "solid", "shc": 1.30, "tc": 0.12, "molar_mass": 30.0,
			"default_mass": 4.0, "max_mass": 100.0, "low_c": null, "high_c": null,
			"color_val": Color(0.86, 0.48, 0.96, 1.0),
		}
	if not elements.has("CritterEgg"):
		elements["CritterEgg"] = {
			"name_ko": "생물 알", "state": "solid", "shc": 1.50, "tc": 0.20, "molar_mass": 50.0,
			"default_mass": 2.0, "max_mass": 100.0, "low_c": null, "high_c": 72.0,
			"color_val": Color(0.98, 0.92, 0.72, 1.0),
		}

	var raw_tt: Variant = _load_json("res://data/tech_tree_extracted.txt")
	if raw_tt is Dictionary and raw_tt.has("techs"):
		techs = raw_tt["techs"]

	var raw_b: Variant = _load_json("res://data/buildings_extracted.txt")
	if raw_b is Dictionary and not raw_b.is_empty():
		for bk_v in raw_b.keys():
			var bk := String(bk_v)
			var bd: Dictionary = raw_b[bk]
			bd["color"] = BUILDING_COLORS.get(bk, Color(0.6, 0.7, 0.8, 1.0))
			buildings[bk] = bd

	# 조립식 연구 로켓 3단 모듈 & 자연 간헐천 3종 런타임 등록
	var extra_buildings := {
		"rocket_steam_engine": {
			"name_ko": "증기 엔진", "cat": "space", "desc": "조립식 로켓 하단 추진 모듈 (증기 100kg)",
			"cost_element": "Cuprite", "cost_kg": 400.0, "build_time": 3.8, "needs_floor": true,
			"color": BUILDING_COLORS["rocket_steam_engine"],
		},
		"rocket_research_module": {
			"name_ko": "연구 모듈", "cat": "space", "desc": "우주 탐사 데이터뱅크 수집 모듈",
			"cost_element": "Cuprite", "cost_kg": 300.0, "build_time": 3.2,
			"color": BUILDING_COLORS["rocket_research_module"],
		},
		"rocket_command_module": {
			"name_ko": "조종 모듈", "cat": "space", "desc": "로켓 상단 조종석 모듈",
			"cost_element": "Cuprite", "cost_kg": 300.0, "build_time": 3.2,
			"color": BUILDING_COLORS["rocket_command_module"],
		},
		"rocket_cargo_bay": {
			"name_ko": "화물 베이", "cat": "space", "desc": "우주 소행성 광물 채취 화물 적재 모듈",
			"cost_element": "IronOre", "cost_kg": 400.0, "build_time": 3.4,
			"color": BUILDING_COLORS["rocket_cargo_bay"],
		},
		"geyser_steam": {
			"name_ko": "증기 분출구", "cat": "natural", "desc": "155°C 증기 주기적 분출",
			"cost_element": "Granite", "cost_kg": 0.0, "build_time": 1.0,
			"color": BUILDING_COLORS["geyser_steam"],
		},
		"geyser_water": {
			"name_ko": "열수 간헐천", "cat": "natural", "desc": "고온 청수 주기적 분출",
			"cost_element": "Granite", "cost_kg": 0.0, "build_time": 1.0,
			"color": BUILDING_COLORS["geyser_water"],
		},
		"geyser_hydrogen": {
			"name_ko": "수소 분출구", "cat": "natural", "desc": "고온 수소 기체 주기적 분출",
			"cost_element": "Granite", "cost_kg": 0.0, "build_time": 1.0,
			"color": BUILDING_COLORS["geyser_hydrogen"],
		},
		"deodorizer": {
			"name_ko": "탈취기", "cat": "power", "desc": "모래+오염산소 → 산소(90%)+점토 정화 (5W)",
			"cost_element": "SandStone", "cost_kg": 100.0, "build_time": 2.0, "needs_floor": true,
			"color": BUILDING_COLORS["deodorizer"],
		},
		"thermo_regulator": {
			"name_ko": "기체 열 조절기", "cat": "colony", "desc": "기체관 -14°C 에너지 보존 열펌프 (240W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["thermo_regulator"],
		},
		"natgas_gen": {
			"name_ko": "천연가스 발전기", "cat": "power", "desc": "천연가스 90g/s → 800W + CO2 + 오염수",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 3.0, "needs_floor": true,
			"color": BUILDING_COLORS["natgas_gen"],
		},
		"polymer_press": {
			"name_ko": "폴리머 압축기", "cat": "colony", "desc": "석유 → 플라스틱 + 증기 + CO2 (240W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 3.0, "needs_floor": true,
			"color": BUILDING_COLORS["polymer_press"],
		},
		"liquid_shutoff": {
			"name_ko": "액체 차단 밸브", "cat": "pipe", "desc": "자동화 신호(초록=개방/빨강=차단) 액체관 제어 (10W)",
			"cost_element": "Cuprite", "cost_kg": 50.0, "build_time": 1.4,
			"color": BUILDING_COLORS["liquid_shutoff"],
		},
		"gas_shutoff": {
			"name_ko": "기체 차단 밸브", "cat": "pipe", "desc": "자동화 신호(초록=개방/빨강=차단) 기체관 제어 (10W)",
			"cost_element": "Cuprite", "cost_kg": 50.0, "build_time": 1.4,
			"color": BUILDING_COLORS["gas_shutoff"],
		},
		"logic_xor": {
			"name_ko": "XOR 게이트", "cat": "auto", "desc": "입력이 서로 다를 때만 초록 신호 출력",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["logic_xor"],
		},
		"logic_filter": {
			"name_ko": "FILTER 게이트", "cat": "auto", "desc": "초록 신호 5초 이상 지속 시 초록 출력",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["logic_filter"],
		},
		"drywall": {
			"name_ko": "석고보드", "cat": "base", "layer": "backwall",
			"desc": "배경 기밀 벽체 — 우주(진공) 노출 구역의 기체·액체 유실 차단",
			"cost_element": "SandStone", "cost_kg": 100.0, "build_time": 1.5,
			"color": BUILDING_COLORS["drywall"],
		},
		"tempshift_plate": {
			"name_ko": "열교환판", "cat": "colony", "layer": "backwall",
			"desc": "배경 3x3 고전도 열평형 금속판 + 우주 진공 기밀 (800kg)",
			"cost_element": "Granite", "cost_kg": 200.0, "build_time": 2.4,
			"color": BUILDING_COLORS["tempshift_plate"],
		},
		"fridge": {
			"name_ko": "냉장고", "cat": "living",
			"desc": "1°C 냉장 보관(부패 20%) · 냉각 후 120W→20W 절전 모드 전환",
			"cost_element": "Cuprite", "cost_kg": 100.0, "build_time": 2.2, "needs_floor": true,
			"color": BUILDING_COLORS["fridge"],
		},
		"compost": {
			"name_ko": "퇴비 더미", "cat": "colony",
			"desc": "오염토/점액 → 비옥한 흙(Dirt) 75°C 발효 전환",
			"cost_element": "SandStone", "cost_kg": 100.0, "build_time": 2.0, "needs_floor": true,
			"color": BUILDING_COLORS["compost"],
		},
		"desalinator": {
			"name_ko": "담수화기", "cat": "pipe",
			"desc": "소금물/염수 5kg/s → 깨끗한 물 4.65kg/s + 소금 분리 (480W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.8, "needs_floor": true,
			"color": BUILDING_COLORS["desalinator"],
		},
		"power_transformer": {
			"name_ko": "소형 변압기", "cat": "power",
			"desc": "고전력망→일반 전선 1kW 안전 분기 보호 (과부하 방지)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.4, "needs_floor": true,
			"color": BUILDING_COLORS["power_transformer"],
		},
		"radbolt_gen": {
			"name_ko": "래드볼트 생성기", "cat": "space",
			"desc": "주변 방사선 수집 → 50 HEP 래드볼트 발사·핵연구 가속 (480W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 3.0, "needs_floor": true,
			"color": BUILDING_COLORS["radbolt_gen"],
		},
		"sweep_station": {
			"name_ko": "스위피 도크", "cat": "auto",
			"desc": "자율 주행 스위피 로봇 출격 — 바닥 광물 수거·액체 닦기 (240W)",
			"cost_element": "Cuprite", "cost_kg": 150.0, "build_time": 2.5, "needs_floor": true,
			"color": BUILDING_COLORS["sweep_station"],
		},
		"airflow_tile": {
			"name_ko": "기류 타일", "cat": "base", "solid": true,
			"desc": "기체 투과 · 액체 완벽 차단 · 16상태 오토타일 바닥",
			"cost_element": "Cuprite", "cost_kg": 100.0, "build_time": 1.6,
			"color": BUILDING_COLORS["airflow_tile"],
		},
		"mesh_tile": {
			"name_ko": "망사 타일", "cat": "base", "solid": true,
			"desc": "기체 및 액체 동시 투과 배수 격자 · 16상태 오토타일 바닥",
			"cost_element": "Cuprite", "cost_kg": 100.0, "build_time": 1.6,
			"color": BUILDING_COLORS["mesh_tile"],
		},
		"carpet_tile": {
			"name_ko": "카펫 타일", "cat": "living", "solid": true, "decor": 20.0,
			"desc": "장식 +20 및 보행 복제체 스트레스 완화(간지러운 발끝)",
			"cost_element": "SandStone", "cost_kg": 200.0, "build_time": 2.2,
			"color": BUILDING_COLORS["carpet_tile"],
		},
		"plastic_tile": {
			"name_ko": "플라스틱 타일", "cat": "base", "solid": true,
			"desc": "보행 이동속도 +50% 고속 위생 바닥 · 16상태 오토타일",
			"cost_element": "Plastic", "cost_kg": 100.0, "build_time": 1.8,
			"color": BUILDING_COLORS["plastic_tile"],
		},
		"algae_terrarium": {
			"name_ko": "조류 테라리움", "cat": "power",
			"desc": "무전력 조류+물+CO2 → 산소 생산 (조명 시 +10% 가속)",
			"cost_element": "SandStone", "cost_kg": 100.0, "build_time": 2.0, "needs_floor": true,
			"color": BUILDING_COLORS["algae_terrarium"],
		},
		"rust_deoxidizer": {
			"name_ko": "녹 탈산소기", "cat": "power",
			"desc": "녹+소금 → 산소 + 염소 기체 + 철 광석 생산 (60W)",
			"cost_element": "Cuprite", "cost_kg": 100.0, "build_time": 2.4, "needs_floor": true,
			"color": BUILDING_COLORS["rust_deoxidizer"],
		},
		"glass_forge": {
			"name_ko": "유리 용광로", "cat": "colony",
			"desc": "모래(Sand) 초고온 용융 → 투명 유리(Glass) 제련 (1200W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 3.2, "needs_floor": true,
			"color": BUILDING_COLORS["glass_forge"],
		},
		"oxylite_refinery": {
			"name_ko": "옥시라이트 정제소", "cat": "colony",
			"desc": "산소+금 → 고체 옥시라이트(로켓 산화제·승화 O2) 합성 (1200W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 3.2, "needs_floor": true,
			"color": BUILDING_COLORS["oxylite_refinery"],
		},
		"molecular_forge": {
			"name_ko": "분자 제련소", "cat": "space",
			"desc": "풀러렌/나이오븀 우주 희귀재 → 초냉각제(SHC 8.44)·열미움(+900°C) 합성 (1200W)",
			"cost_element": "Steel", "cost_kg": 200.0, "build_time": 3.6, "needs_floor": true,
			"color": BUILDING_COLORS["molecular_forge"],
		},
		"fertilizer_maker": {
			"name_ko": "비료 합성기", "cat": "colony",
			"desc": "오염수+흙+인회석 → 농업 비료(작물 성장 가속) + 천연가스 (120W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["fertilizer_maker"],
		},
		"ice_fan": {
			"name_ko": "얼음 선풍기", "cat": "colony",
			"desc": "무전력 얼음(Ice) 소비 → 주변 기체 -32 kDTU/s 급속 냉각",
			"cost_element": "SandStone", "cost_kg": 100.0, "build_time": 2.0, "needs_floor": true,
			"color": BUILDING_COLORS["ice_fan"],
		},
		"geotuner": {
			"name_ko": "지오튜너", "cat": "space",
			"desc": "표백석 소비 → 행성 간헐천 분출량 +20% 및 온도 +15°C 증폭 (120W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 3.0, "needs_floor": true,
			"color": BUILDING_COLORS["geotuner"],
		},
		"espresso_machine": {
			"name_ko": "에스프레소 머신", "cat": "med",
			"desc": "고급 휴게 음료 — 사기 +4 및 이동속도 +20% 버프 (480W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["espresso_machine"],
		},
		"wind_tunnel": {
			"name_ko": "수직 풍동", "cat": "med",
			"desc": "최상급 스카이다이빙 휴게 설비 — 사기 +5 (1200W)",
			"cost_element": "Cuprite", "cost_kg": 300.0, "build_time": 3.2, "needs_floor": true,
			"color": BUILDING_COLORS["wind_tunnel"],
		},
		"wattage_sensor": {
			"name_ko": "전력량 센서", "cat": "auto",
			"desc": "연결 전력망 실시간 부하(W) 임계값 자동화 신호 출력",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["wattage_sensor"],
		},
		"time_sensor": {
			"name_ko": "타이머 센서", "cat": "auto",
			"desc": "설정된 초록/빨강 주기 시간표에 따라 자동화 펄스 출력",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["time_sensor"],
		},
		"germ_sensor": {
			"name_ko": "배관 세균 센서", "cat": "auto",
			"desc": "배관 및 타일 세균 수 감지 → 염소 살균실 차단밸브 자동화",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["germ_sensor"],
		},
		"rocket_hydrogen_engine": {
			"name_ko": "액체 수소 엔진", "cat": "space",
			"desc": "최상위 로켓 엔진 — 최대 60,000km 심우주 풀러렌 성운 탐사",
			"cost_element": "Steel", "cost_kg": 400.0, "build_time": 4.2, "needs_floor": true,
			"color": BUILDING_COLORS["rocket_hydrogen_engine"],
		},
		"ethanol_distiller": {
			"name_ko": "에탄올 증류기", "cat": "colony",
			"desc": "목재 1kg/s → 에탄올 0.5kg/s + 오염토 + CO2 바이오연료 증류 (240W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.8, "needs_floor": true,
			"color": BUILDING_COLORS["ethanol_distiller"],
		},
		"wood_burner": {
			"name_ko": "목재 버너", "cat": "power",
			"desc": "아버 나무 목재 1.2kg/s 연소 → 300W 전력 + CO2 배출",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["wood_burner"],
		},
		"algae_distiller": {
			"name_ko": "조류 증류기", "cat": "colony",
			"desc": "점액(SlimeMold) 0.6kg/s → 신선한 조류 0.2kg/s + 오염수 0.4kg/s 정제 (120W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["algae_distiller"],
		},
		"conveyor_rail": {
			"name_ko": "컨베이어 레일", "cat": "auto", "layer": "solid_rail",
			"desc": "고체 광물·목재·탄약 20kg 패킷을 1칸/틱 자동 운송하는 레일",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["conveyor_rail"],
		},
		"solid_shutoff": {
			"name_ko": "고체 차단 밸브", "cat": "auto",
			"desc": "자동화 신호(초록=통과/빨강=차단) 컨베이어 레일 제어 (10W)",
			"cost_element": "Cuprite", "cost_kg": 50.0, "build_time": 1.4,
			"color": BUILDING_COLORS["solid_shutoff"],
		},
		"memory_toggle": {
			"name_ko": "메모리 토글(SR)", "cat": "auto",
			"desc": "좌/상 Set=초록 시 ON 유지 · 하단 Reset=초록 시 OFF 초기화",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["memory_toggle"],
		},
		"logic_counter": {
			"name_ko": "신호 카운터", "cat": "auto",
			"desc": "입력 상승 에지 횟수 누적 → 목표 도달 시 초록 펄스 출력",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["logic_counter"],
		},
		"hydro_sensor": {
			"name_ko": "수압 센서", "cat": "auto",
			"desc": "액체 수조 질량(kg) 임계값 감지 자동화 신호 출력",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["hydro_sensor"],
		},
		"critter_sensor": {
			"name_ko": "생물 수 센서", "cat": "auto",
			"desc": "목장 내 생물·알 개체수 감지 자동화 신호 출력",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["critter_sensor"],
		},
		"motion_sensor": {
			"name_ko": "동작 감지 센서", "cat": "auto",
			"desc": "반경 4칸 내 복제체 접근 감지 → 조명·설비 절전 자동화",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["motion_sensor"],
		},
		"light_sensor": {
			"name_ko": "조도 센서", "cat": "auto",
			"desc": "타일 조도(Lux) 임계값 감지 → 태양광·블라인드 자동화",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["light_sensor"],
		},
		"sun_lamp": {
			"name_ko": "태양등", "cat": "med",
			"desc": "실내 40,000 Lux 인공 태양광 — 지하 해변의자 사기 +8 및 광합성 (960W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.8, "needs_floor": true,
			"color": BUILDING_COLORS["sun_lamp"],
		},
		"meteor_blaster": {
			"name_ko": "유성 블래스터", "cat": "space",
			"desc": "낙하 운석 및 데몰리오 거대 소행성 파편 능동 공중 요격 포탑 (120W)",
			"cost_element": "Steel", "cost_kg": 200.0, "build_time": 3.4, "needs_floor": true,
			"color": BUILDING_COLORS["meteor_blaster"],
		},
		"missile_fabricator": {
			"name_ko": "탄약 제작기", "cat": "space",
			"desc": "정제 철 + 석유 → 유성 블래스터 요격 미사일 제작 (240W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 3.0, "needs_floor": true,
			"color": BUILDING_COLORS["missile_fabricator"],
		},
		"soda_fountain": {
			"name_ko": "탄산음료 기계", "cat": "med",
			"desc": "청수 + CO2 탄산수 — 사기 +4 및 과학 연구 효율 보너스 (480W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["soda_fountain"],
		},
		"juicer": {
			"name_ko": "착즙기", "cat": "med",
			"desc": "신선 과일 주스 — 사기 +4 및 스태미나 +25 즉시 회복 (120W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.4, "needs_floor": true,
			"color": BUILDING_COLORS["juicer"],
		},
		"oil_well": {
			"name_ko": "유정 굴착기", "cat": "colony",
			"desc": "청수 1kg/s 주입 → 고온 원유 3.33kg/s + 천연가스 시추 (240W)",
			"cost_element": "Steel", "cost_kg": 200.0, "build_time": 3.2, "needs_floor": true,
			"color": BUILDING_COLORS["oil_well"],
		},
		"auto_miner": {
			"name_ko": "로보 마이너", "cat": "auto",
			"desc": "반경 4칸 채굴 지시 암반·낙하 표토 자동 원격 레이저 채굴 (120W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6,
			"color": BUILDING_COLORS["auto_miner"],
		},
		"high_pressure_vent": {
			"name_ko": "고압 기체 배출구", "cat": "pipe",
			"desc": "최대 20.0kg/칸 초고압 기체 저장실 방출 밸브 (일반 2kg의 10배)",
			"cost_element": "Steel", "cost_kg": 100.0, "build_time": 2.0,
			"color": BUILDING_COLORS["high_pressure_vent"],
		},
		"chlorinator": {
			"name_ko": "표백석 호퍼", "cat": "colony",
			"desc": "소금 + 금 → 표백석(지오튜너·살균 원료) + 모래 정제 (480W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.8, "needs_floor": true,
			"color": BUILDING_COLORS["chlorinator"],
		},
		"shearing_station": {
			"name_ko": "털깎기 스테이션", "cat": "colony",
			"desc": "목장 드레코 비늘 고속 깎기 → 갈대섬유 + 플라스틱 수확 (60W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.4, "needs_floor": true,
			"color": BUILDING_COLORS["shearing_station"],
		},
		"milking_station": {
			"name_ko": "착유 스테이션", "cat": "colony",
			"desc": "길들인 가스 무 착유 → 브래킨 우유 생산 및 복제체 사기 증진",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.4, "needs_floor": true,
			"color": BUILDING_COLORS["milking_station"],
		},
		"uranium_centrifuge": {
			"name_ko": "우라늄 원심분리기", "cat": "space",
			"desc": "우라늄 광석 → 농축 우라늄(20%)+열화 우라늄(80%) + 360rad 방출 (480W)",
			"cost_element": "Steel", "cost_kg": 200.0, "build_time": 3.4, "needs_floor": true,
			"color": BUILDING_COLORS["uranium_centrifuge"],
		},
		"liquid_bridge": {
			"name_ko": "액체 배관 브리지", "cat": "pipe",
			"desc": "교차하는 수직 액체관과 섞이지 않고 좌→우(상↔하) 1칸 점프 연결",
			"cost_element": "SandStone", "cost_kg": 50.0, "build_time": 1.2,
			"color": BUILDING_COLORS["liquid_bridge"],
		},
		"gas_bridge": {
			"name_ko": "기체 배관 브리지", "cat": "pipe",
			"desc": "교차하는 수직 기체관과 섞이지 않고 좌→우(상↔하) 1칸 점프 연결",
			"cost_element": "SandStone", "cost_kg": 50.0, "build_time": 1.2,
			"color": BUILDING_COLORS["gas_bridge"],
		},
		"conveyor_bridge": {
			"name_ko": "컨베이어 브리지", "cat": "auto",
			"desc": "교차하는 수직 레일과 섞이지 않고 좌→우(상↔하) 1칸 점프 운송",
			"cost_element": "Cuprite", "cost_kg": 50.0, "build_time": 1.2,
			"color": BUILDING_COLORS["conveyor_bridge"],
		},
		"conductive_panel": {
			"name_ko": "전도성 열전달 패널", "cat": "pipe",
			"desc": "우주 진공(무매질) 구역에서도 설비↔냉각 배관 간 직접 열교환 수행",
			"cost_element": "Cuprite", "cost_kg": 100.0, "build_time": 1.8,
			"color": BUILDING_COLORS["conductive_panel"],
		},
		"liquid_element_sensor": {
			"name_ko": "액체관 원소 센서", "cat": "auto",
			"desc": "무전력 액체관 지정 원소 감지(클릭 전환) → 인접 차단밸브 10W 분류",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["liquid_element_sensor"],
		},
		"gas_element_sensor": {
			"name_ko": "기체관 원소 센서", "cat": "auto",
			"desc": "무전력 기체관 지정 원소 감지(클릭 전환) → 인접 차단밸브 10W 분류",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["gas_element_sensor"],
		},
		"conveyor_element_sensor": {
			"name_ko": "컨베이어 원소 센서", "cat": "auto",
			"desc": "무전력 컨베이어 레일 지정 광물 감지 → 고체 차단밸브 분류",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.2,
			"color": BUILDING_COLORS["conveyor_element_sensor"],
		},
		"logic_multiplexer": {
			"name_ko": "신호 멀티플렉서", "cat": "auto",
			"desc": "하단 제어 입력 RED=좌측(A) / GREEN=상단(B) 신호를 우측으로 선택 출력",
			"cost_element": "Cuprite", "cost_kg": 50.0, "build_time": 1.4,
			"color": BUILDING_COLORS["logic_multiplexer"],
		},
		"pixel_pack": {
			"name_ko": "픽셀 팩", "cat": "living", "decor": 20.0,
			"desc": "자동화 신호 연동 4채널 RGB 네온 스트립 조명 벽패널 · 장식 +20 (10W)",
			"cost_element": "Glass", "cost_kg": 50.0, "build_time": 1.6,
			"color": BUILDING_COLORS["pixel_pack"],
		},
		"great_monument": {
			"name_ko": "위대한 기념비", "cat": "living", "decor": 60.0,
			"desc": "식민지 승리 랜드마크 — 반경 5칸 장식 +60 및 전 대원 영구 사기 +5",
			"cost_element": "Steel", "cost_kg": 400.0, "build_time": 4.5, "needs_floor": true,
			"color": BUILDING_COLORS["great_monument"],
		},
		"space_heater": {
			"name_ko": "공간 난방기", "cat": "colony",
			"desc": "혹한 구역 3x3 기체·실내 온도 최대 70°C 능동 난방 (+18kDTU/s · 120W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.2, "needs_floor": true,
			"color": BUILDING_COLORS["space_heater"],
		},
		"liquid_tepidizer": {
			"name_ko": "액체 가열기", "cat": "pipe",
			"desc": "수중 침수 전용 초고출력(+4,064kDTU/s) 액체 가온·해빙 히터 (최대 85°C · 960W)",
			"cost_element": "Cuprite", "cost_kg": 400.0, "build_time": 3.0,
			"color": BUILDING_COLORS["liquid_tepidizer"],
		},
		"ice_maker": {
			"name_ko": "제빙기", "cat": "colony",
			"desc": "청수 0.5kg/s → 고체 얼음(Ice) 냉결 생산 및 80% 열삭제 냉각 (60W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.4, "needs_floor": true,
			"color": BUILDING_COLORS["ice_maker"],
		},
		"gas_range": {
			"name_ko": "가스레인지", "cat": "living",
			"desc": "천연가스 화염 미식 조리 — 서프 앤 터프·프로스트 버거(음식 품질+6 · 사기+16 · 240W)",
			"cost_element": "Steel", "cost_kg": 200.0, "build_time": 3.0, "needs_floor": true,
			"color": BUILDING_COLORS["gas_range"],
		},
		"food_dehydrator": {
			"name_ko": "식품 탈수기", "cat": "living",
			"desc": "천연가스 열풍 건조 → 부패 0% 반영구 건조 비상식량 패킷 압축 및 청수 회수",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["food_dehydrator"],
		},
		"spice_grinder": {
			"name_ko": "향신료 분쇄기", "cat": "living",
			"desc": "소금·후추 향신료 조제 → 식사 사기 +3 추가 및 식량 부패율 50% 감속",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.4, "needs_floor": true,
			"color": BUILDING_COLORS["spice_grinder"],
		},
		"power_control_station": {
			"name_ko": "전력 제어 스테이션", "cat": "power",
			"desc": "발전실 엔지니어 튠업 마이크로칩 적용 → 발전기 출력 +50% 증폭",
			"cost_element": "Copper", "cost_kg": 200.0, "build_time": 2.8, "needs_floor": true,
			"color": BUILDING_COLORS["power_control_station"],
		},
		"farm_station": {
			"name_ko": "농업 스테이션", "cat": "colony",
			"desc": "온실 미세영양소 비료 코팅 → 실내 작물 성장 속도 2.0배(+100%) 가속",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["farm_station"],
		},
		"hand_sanitizer": {
			"name_ko": "손 소독기", "cat": "med",
			"desc": "배관 불필요 표백석(BleachStone) 살균 — 세균 480,000 즉시 제거 및 손 씻기",
			"cost_element": "Cuprite", "cost_kg": 100.0, "build_time": 1.8, "needs_floor": true,
			"color": BUILDING_COLORS["hand_sanitizer"],
		},
		"ore_scrubber": {
			"name_ko": "광석 세척기", "cat": "med",
			"desc": "염소 기체(ChlorineGas) 기반 채굴 광물·공기 중 점액폐균 480,000 방역 살균",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.2, "needs_floor": true,
			"color": BUILDING_COLORS["ore_scrubber"],
		},
		"smart_storage": {
			"name_ko": "스마트 저장통", "cat": "auto",
			"desc": "지정 자원 비축량 임계값 도달 시 초록(GREEN) 자동화 신호 출력 (60W)",
			"cost_element": "Copper", "cost_kg": 200.0, "build_time": 2.0, "needs_floor": true,
			"color": BUILDING_COLORS["smart_storage"],
		},
		"solid_filter": {
			"name_ko": "고체 컨베이어 필터", "cat": "auto",
			"desc": "컨베이어 레일 지정 광물만 우측으로 분리 배출 · 나머지 하단 우회 (120W)",
			"cost_element": "Cuprite", "cost_kg": 100.0, "build_time": 1.8,
			"color": BUILDING_COLORS["solid_filter"],
		},
		"wire_bridge": {
			"name_ko": "전선 브리지", "cat": "power",
			"desc": "교차하는 두 독립 전력망이 합선되지 않고 좌↔우(상↔하) 1칸 점프 연결",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.0,
			"color": BUILDING_COLORS["wire_bridge"],
		},
		"logic_bridge": {
			"name_ko": "자동화 리본 브리지", "cat": "auto",
			"desc": "교차하는 두 자동화 신호선이 섞이지 않고 좌↔우(상↔하) 1칸 점프 연결",
			"cost_element": "Cuprite", "cost_kg": 25.0, "build_time": 1.0,
			"color": BUILDING_COLORS["logic_bridge"],
		},
		"radiant_liquid_pipe": {
			"name_ko": "복사 액체관", "cat": "pipe", "layer": "liquid_pipe", "pipe_tier": 1,
			"desc": "열전도율 8배 초고속 냉각·가열 열교환 배관 (냉각 루프 전용)",
			"cost_element": "Cuprite", "cost_kg": 50.0, "build_time": 1.4,
			"color": BUILDING_COLORS["radiant_liquid_pipe"],
		},
		"insulated_liquid_pipe": {
			"name_ko": "단열 액체관", "cat": "pipe", "layer": "liquid_pipe", "pipe_tier": 2,
			"desc": "열전도율 98% 차단(0.02x) 극저온 액체수소·고온 유체 무손실 이송 배관",
			"cost_element": "SandStone", "cost_kg": 200.0, "build_time": 1.6,
			"color": BUILDING_COLORS["insulated_liquid_pipe"],
		},
		"luxury_bed": {
			"name_ko": "안락한 침대", "cat": "living", "decor": 30.0,
			"desc": "고급 개인 침실(사기 +3) 승격 · 장식 +30 · 수면 스태미나 회복 1.5배",
			"cost_element": "Plastic", "cost_kg": 200.0, "build_time": 2.8, "needs_floor": true,
			"color": BUILDING_COLORS["luxury_bed"],
		},
		"mechanical_surfboard": {
			"name_ko": "기계식 서핑보드", "cat": "med",
			"desc": "인공 파도타기 수상 스포츠 휴게 설비 — 복제체 사기 +4 증진 (480W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.8, "needs_floor": true,
			"color": BUILDING_COLORS["mechanical_surfboard"],
		},
		"biodiesel_engine": {
			"name_ko": "바이오디젤 엔진", "cat": "space",
			"desc": "식물성 바이오디젤 친환경 고효율 로켓 추진 모듈 (최대 50,000km)",
			"cost_element": "Steel", "cost_kg": 400.0, "build_time": 3.8, "needs_floor": true,
			"color": BUILDING_COLORS["biodiesel_engine"],
		},
		"solid_booster": {
			"name_ko": "고체 연료 추진기", "cat": "space",
			"desc": "정제 철+석탄 고체 부스터 — 모든 로켓 엔진 최대 항속거리 +12,000km 확장",
			"cost_element": "Steel", "cost_kg": 200.0, "build_time": 3.0,
			"color": BUILDING_COLORS["solid_booster"],
		},
		"mission_control": {
			"name_ko": "임무 관제소", "cat": "space",
			"desc": "우주 시야 확보 시 운항 중 로켓에 궤도 유도 빔 송출 — 비행 속도 +20% (120W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.8, "needs_floor": true,
			"color": BUILDING_COLORS["mission_control"],
		},
		"gantry": {
			"name_ko": "갠트리", "cat": "space",
			"desc": "로켓 조종석 탑승 개폐식 공중 교량 — 자동화 신호로 인입·전개 제어 (1200W)",
			"cost_element": "Steel", "cost_kg": 200.0, "build_time": 2.4,
			"color": BUILDING_COLORS["gantry"],
		},
		"milk_press": {
			"name_ko": "식물성 착유기", "cat": "colony",
			"desc": "식물 종자·흙 압착 → 브래킨 우유(Milk) + 바이오디젤(Biodiesel) 생산",
			"cost_element": "SandStone", "cost_kg": 200.0, "build_time": 2.4, "needs_floor": true,
			"color": BUILDING_COLORS["milk_press"],
		},
		"milk_separator": {
			"name_ko": "유지방 분리기", "cat": "colony",
			"desc": "브래킨 우유 원심 분리 → 브래큰 왁스(수송튜브·플라스틱타일 속도 +15%) + 염수 (120W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["milk_separator"],
		},
		"clothing_loom": {
			"name_ko": "의류 직조기", "cat": "living",
			"desc": "갈대 섬유(ReedFiber) 4kg 직조 → 멋쟁이 정장(복제체 장식+30·사기+2) 제작 (240W)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["clothing_loom"],
		},
		"egg_cracker": {
			"name_ko": "알 분쇄기", "cat": "living",
			"desc": "잉여 생물 알(CritterEgg) 파쇄 → 식량 +2,800 kcal 및 강철 제련용 석회(Lime) 획득",
			"cost_element": "SandStone", "cost_kg": 100.0, "build_time": 1.8, "needs_floor": true,
			"color": BUILDING_COLORS["egg_cracker"],
		},
		"food_rehydrator": {
			"name_ko": "식품 재수화기", "cat": "living",
			"desc": "건조 비상식량 + 청수 1kg 재수화 → 따끈한 식사 4,000 kcal 및 사기 +1 버프 (120W)",
			"cost_element": "Plastic", "cost_kg": 150.0, "build_time": 2.2, "needs_floor": true,
			"color": BUILDING_COLORS["food_rehydrator"],
		},
		"doctor_station": {
			"name_ko": "진료소", "cat": "med",
			"desc": "치료 알약 투여로 식중독·점액폐 즉시 치료 (병원 방 배치 시 1.5배 고속 치료)",
			"cost_element": "Cuprite", "cost_kg": 200.0, "build_time": 2.4, "needs_floor": true,
			"color": BUILDING_COLORS["doctor_station"],
		},
		"disease_clinic": {
			"name_ko": "질병 클리닉", "cat": "med",
			"desc": "중증 방사능 병·포자 감염 정밀 해독 및 피폭량 -150 rad 즉시 정화 (240W)",
			"cost_element": "Steel", "cost_kg": 200.0, "build_time": 3.0, "needs_floor": true,
			"color": BUILDING_COLORS["disease_clinic"],
		},
		"radiant_gas_pipe": {
			"name_ko": "복사 기체관", "cat": "pipe", "layer": "gas_pipe", "pipe_tier": 1,
			"desc": "열전도율 8배 초고속 기체 열교환 배관 (수소 냉각·증기 방열 전용)",
			"cost_element": "Cuprite", "cost_kg": 50.0, "build_time": 1.4,
			"color": BUILDING_COLORS["radiant_gas_pipe"],
		},
		"insulated_gas_pipe": {
			"name_ko": "단열 기체관", "cat": "pipe", "layer": "gas_pipe", "pipe_tier": 2,
			"desc": "열전도율 98% 차단(0.02x) 고온 증기·극저온 산소 무손실 기체 배관",
			"cost_element": "SandStone", "cost_kg": 200.0, "build_time": 1.6,
			"color": BUILDING_COLORS["insulated_gas_pipe"],
		},
		"mini_liquid_pump": {
			"name_ko": "소형 액체 펌프", "cat": "pipe",
			"desc": "60W 초절전 플라스틱 소형 펌프 — 1.0 kg/s 정밀 액체 흡입 (과부하 부담 최소화)",
			"cost_element": "Plastic", "cost_kg": 50.0, "build_time": 1.6,
			"color": BUILDING_COLORS["mini_liquid_pump"],
		},
		"mini_gas_pump": {
			"name_ko": "소형 기체 펌프", "cat": "pipe",
			"desc": "60W 초절전 플라스틱 소형 기체 펌프 — 0.1 kg/s 진공 형성·소량 가스 분리",
			"cost_element": "Plastic", "cost_kg": 50.0, "build_time": 1.6,
			"color": BUILDING_COLORS["mini_gas_pump"],
		},
		"large_transformer": {
			"name_ko": "대형 변압기(4kW)", "cat": "power",
			"desc": "고전력망→전도성 전선 4,000W(4kW) 대용량 안전 변압 보호",
			"cost_element": "Copper", "cost_kg": 200.0, "build_time": 2.6, "needs_floor": true,
			"color": BUILDING_COLORS["large_transformer"],
		},
		"logic_demultiplexer": {
			"name_ko": "논리 디멀티플렉서", "cat": "auto",
			"desc": "단일 입력 신호를 2비트 선택 신호(0~3)에 따라 4개 출력 포트 중 하나로 분배",
			"cost_element": "Copper", "cost_kg": 50.0, "build_time": 1.4,
			"color": BUILDING_COLORS["logic_demultiplexer"],
		},
		"critter_condo": {
			"name_ko": "동물 콘도", "cat": "colony",
			"desc": "길들인 목장 생물 안락함 행복도 +1 부여 → 산란(번식) 속도 1.5배 가속",
			"cost_element": "SandStone", "cost_kg": 200.0, "build_time": 2.2, "needs_floor": true,
			"color": BUILDING_COLORS["critter_condo"],
		},
		"nuclear_reactor": {
			"name_ko": "원자로(REA)", "cat": "power",
			"desc": "농축 우라늄(0.0167kg/s)+냉각수(≥30kg) → 400°C 증기·2400rad·핵폐기물 (냉각수 고갈 시 3000K 노심용융 4800rad)",
			"cost_element": "Steel", "cost_kg": 800.0, "build_time": 4.2, "needs_floor": true,
			"color": BUILDING_COLORS["nuclear_reactor"],
		},
	}
	for ek_v in extra_buildings.keys():
		var ek := String(ek_v)
		if not buildings.has(ek):
			buildings[ek] = extra_buildings[ek]

	var raw_wg: Variant = _load_json("res://data/biomes_worldgen_extracted.txt")
	if raw_wg is Dictionary:
		worldgen = raw_wg

	var raw_mf: Variant = _load_json("res://data/extraction_manifest.txt")
	if raw_mf is Dictionary:
		manifest = raw_mf

	var raw_cs: Variant = _load_json("res://data/csharp_logic_extracted.txt")
	if raw_cs is Dictionary and not raw_cs.is_empty():
		csharp_logic = raw_cs
		if raw_cs.get("buildings", {}) is Dictionary:
			csharp_buildings = raw_cs["buildings"]
		if raw_cs.get("critters", {}) is Dictionary:
			csharp_critters = raw_cs["critters"]
		if raw_cs.get("crops", {}) is Dictionary:
			csharp_crops = raw_cs["crops"]
		if raw_cs.get("botany", {}) is Dictionary:
			csharp_botany = raw_cs["botany"]
		if raw_cs.get("rocketry", {}) is Dictionary:
			csharp_rocketry = raw_cs["rocketry"]
		if raw_cs.get("ranching", {}) is Dictionary:
			csharp_ranching = raw_cs["ranching"]
		if raw_cs.get("environment", {}) is Dictionary:
			csharp_env = raw_cs["environment"]
		if raw_cs.get("mechanics", {}) is Dictionary:
			csharp_mechanics = raw_cs["mechanics"]
		if raw_cs.get("utilities", {}) is Dictionary:
			csharp_utilities = raw_cs["utilities"]
		if raw_cs.get("advanced_systems", {}) is Dictionary:
			csharp_advanced = raw_cs["advanced_systems"]
		if raw_cs.get("foods", {}) is Dictionary:
			csharp_foods = raw_cs["foods"]
		if raw_cs.get("geysers", {}) is Dictionary:
			csharp_geysers = raw_cs["geysers"]
		if raw_cs.get("diseases", {}) is Dictionary:
			csharp_diseases = raw_cs["diseases"]
		if raw_cs.get("rooms", {}) is Dictionary:
			csharp_rooms = raw_cs["rooms"]
		if raw_cs.get("recipes", {}) is Dictionary:
			csharp_recipes = raw_cs["recipes"]
		if raw_cs.get("traits", {}) is Dictionary:
			csharp_traits = raw_cs["traits"]
		if raw_cs.get("duplicant_physiology", {}) is Dictionary:
			csharp_physiology = raw_cs["duplicant_physiology"]
		if raw_cs.get("tuning", {}) is Dictionary:
			csharp_tuning = raw_cs["tuning"]

	var raw_rea: Variant = _load_json("res://data/rea_simdll_extracted.txt")
	if raw_rea is Dictionary and not (raw_rea as Dictionary).is_empty():
		rea_simdll_data = raw_rea
		if raw_rea.get("simdll_constants", {}) is Dictionary:
			simdll_constants = raw_rea["simdll_constants"]
		if raw_rea.get("managed_constants", {}) is Dictionary:
			rea_managed_constants = raw_rea["managed_constants"]
		if raw_rea.get("nuclear_reactor_constants", {}) is Dictionary:
			rea_nuclear_constants = raw_rea["nuclear_reactor_constants"]
		if raw_rea.get("bionic_constants", {}) is Dictionary:
			rea_bionic_constants = raw_rea["bionic_constants"]
		if raw_rea.get("worldgen_constants", {}) is Dictionary:
			rea_worldgen_constants = raw_rea["worldgen_constants"]
		if raw_rea.get("worldgen_biome_bands", []) is Array:
			rea_biome_bands = raw_rea["worldgen_biome_bands"]
		if raw_rea.get("geyser_types", []) is Array:
			rea_geyser_types = raw_rea["geyser_types"]
			rea_geyser_types_map.clear()
			for gt_v in rea_geyser_types:
				if gt_v is Dictionary:
					var gt_id := String((gt_v as Dictionary).get("id", ""))
					if not gt_id.is_empty():
						rea_geyser_types_map[gt_id] = gt_v

static func get_simdll_const(key: String, default_val: float) -> float:
	ensure_loaded()
	return float(simdll_constants.get(key, default_val))

static func get_rea_managed_const(key: String, default_val: float) -> float:
	ensure_loaded()
	return float(rea_managed_constants.get(key, default_val))

static func get_nuclear_const(key: String, default_val: float) -> float:
	ensure_loaded()
	return float(rea_nuclear_constants.get(key, default_val))

static func get_bionic_const(key: String, default_val: float) -> float:
	ensure_loaded()
	return float(rea_bionic_constants.get(key, default_val))

static func get_worldgen_const(key: String, default_val: float) -> float:
	ensure_loaded()
	return float(rea_worldgen_constants.get(key, default_val))

static func get_biome_band_spec(zone_id: int) -> Dictionary:
	ensure_loaded()
	if zone_id >= 0 and zone_id < rea_biome_bands.size() and rea_biome_bands[zone_id] is Dictionary:
		return rea_biome_bands[zone_id] as Dictionary
	return {"id": 0, "name": "Sandstone", "ko": "사암 바이옴", "temp_c": 22.0, "tint": [0.34, 0.27, 0.19], "border": "Katairite", "bands": [["SandStone", 1.0]]}

static func get_zone_type_name(zone_id: int) -> String:
	return String(get_biome_band_spec(zone_id).get("name", "Sandstone"))

static func get_zone_type_ko(zone_id: int) -> String:
	return String(get_biome_band_spec(zone_id).get("ko", "사암 바이옴"))

static func get_rea_geyser_type(type_id: String) -> Dictionary:
	ensure_loaded()
	var v: Variant = rea_geyser_types_map.get(type_id, {})
	return v if v is Dictionary else {}

static func get_all_rea_geyser_types() -> Array:
	ensure_loaded()
	return rea_geyser_types

static func get_rea_summary() -> Dictionary:
	ensure_loaded()
	return rea_simdll_data

static func _load_json(res_path: String) -> Variant:
	if not FileAccess.file_exists(res_path):
		return {}
	var txt := FileAccess.get_file_as_string(res_path)
	if txt.is_empty():
		return {}
	var parsed: Variant = JSON.parse_string(txt)
	if parsed == null:
		return {}
	return parsed

static func get_element(id: String) -> Dictionary:
	ensure_loaded()
	return elements.get(id, elements["Vacuum"])

static func get_element_color(id: String) -> Color:
	var e := get_element(id)
	var c: Variant = e.get("color_val", Color(0.5, 0.5, 0.5, 1.0))
	if c is Color:
		return c
	return Color(0.5, 0.5, 0.5, 1.0)

static func get_element_name(id: String) -> String:
	var e := get_element(id)
	return String(e.get("name_ko", id))

static func is_diggable(id: String) -> bool:
	var e := get_element(id)
	if e.is_empty():
		return false
	return String(e.get("state", "")) == "solid" and not bool(e.get("undiggable", false))

static func get_building(id: String) -> Dictionary:
	ensure_loaded()
	return buildings.get(id, {})

static func get_tech(id: String) -> Dictionary:
	ensure_loaded()
	return techs.get(id, {})

static func get_building_cs(id: String) -> Dictionary:
	ensure_loaded()
	return csharp_buildings.get(id, {})

static func get_building_overheat_c(id: String) -> float:
	var cs := get_building_cs(id)
	if cs.is_empty():
		return 9999.0
	return float(cs.get("overheat_c", 9999.0))

static func is_building_floodable(id: String) -> bool:
	if id in ["pixel_pack", "conductive_panel", "liquid_bridge", "gas_bridge", "conveyor_bridge", "wire_bridge", "logic_bridge", "solid_filter", "liquid_tepidizer", "liquid_element_sensor", "gas_element_sensor", "conveyor_element_sensor", "logic_multiplexer", "logic_demultiplexer", "gantry", "mini_liquid_pump", "mini_gas_pump"]:
		return false
	var cs := get_building_cs(id)
	if cs.is_empty():
		return false
	return bool(cs.get("floodable", false))

static func get_building_heat_kw(id: String) -> float:
	var cs := get_building_cs(id)
	if cs.is_empty():
		return 0.0
	return float(cs.get("self_heat_kw", 0.0)) + float(cs.get("exhaust_kw", 0.0))

static func get_scalding_c() -> float:
	ensure_loaded()
	return float(csharp_physiology.get("scalding_threshold_c", 72.0))

static func get_hypothermia_c() -> float:
	ensure_loaded()
	return float(csharp_physiology.get("hypothermia_threshold_c", 0.0))

static func get_flood_threshold_kg() -> float:
	ensure_loaded()
	return float(csharp_physiology.get("flood_threshold_kg", 350.0))

static func is_falling_solid(el: String) -> bool:
	return el == "Sand" or el == "Regolith" or el == "Snow" or el == "CrushedIce"

static func get_station_recipes(b_id: String) -> Array:
	ensure_loaded()
	var stations: Dictionary = csharp_recipes.get("stations", {}) as Dictionary
	var arr: Variant = stations.get(b_id, [])
	return arr if arr is Array else []

static func get_geyser_cs(b_id: String) -> Dictionary:
	ensure_loaded()
	var key := "steam"
	if b_id == "geyser_water":
		key = "hot_water"
	elif b_id == "geyser_hydrogen":
		key = "hot_hydrogen"
	return csharp_geysers.get(key, {})

static func get_disease_cs(germ_id: String) -> Dictionary:
	ensure_loaded()
	return csharp_diseases.get(germ_id, {})

static func get_trait_effect(trait_ko: String) -> Dictionary:
	ensure_loaded()
	var effs: Dictionary = csharp_traits.get("trait_effects", {}) as Dictionary
	return effs.get(trait_ko, {})

static func get_morale_expectation(skill_lv: int) -> int:
	ensure_loaded()
	var arr: Array = csharp_traits.get("morale_expectations", [0, 1, 3, 6, 10])
	if arr.is_empty():
		return skill_lv * 2
	return int(arr[clampi(skill_lv, 0, arr.size() - 1)])

static func get_overjoyed_surplus() -> int:
	ensure_loaded()
	return int(csharp_traits.get("overjoyed_morale_surplus", 8))

static func get_lab_research_bonus() -> float:
	ensure_loaded()
	return float(csharp_physiology.get("lab_research_bonus", 0.1))

static func get_crop_ids() -> Array[String]:
	return ["mealwood", "bristle_blossom", "sleet_wheat", "dusk_cap", "pincha_pepper", "oxy_fern", "thimble_reed", "arbor_tree"]

static func get_building_aoe_radius(b_id: String) -> int:
	match b_id:
		"sun_lamp", "meteor_blaster", "great_monument":
			return 5
		"auto_sweeper", "auto_miner", "shearing_station", "milking_station", "space_scanner", "telescope", "motion_sensor", "critter_sensor", "power_control_station", "farm_station", "mission_control", "critter_condo":
			return 4
		"ceiling_light", "wheezewort", "diffuser", "deodorizer", "sculpture", "uranium_centrifuge", "pixel_pack", "luxury_bed", "doctor_station", "disease_clinic":
			return 3
		"flower_pot", "decor_painting", "radbolt_gen", "ice_fan", "algae_terrarium", "carpet_tile", "space_heater":
			return 2
		"tempshift_plate":
			return 1
		_:
			return 0

static func get_crop_spec(crop_id: String) -> Dictionary:
	ensure_loaded()
	if csharp_botany.has(crop_id):
		return csharp_botany[crop_id]
	return csharp_botany.get("mealwood", {
		"name_ko": "끼니나무", "min_c": 10.0, "max_c": 30.0, "growth_s": 1800.0,
		"kcal": 600.0, "fert_el": "Dirt", "fert_kg_s": 0.0167, "irrig_el": "", "irrig_kg_s": 0.0,
		"need_light": false, "need_dark": false, "need_gas": "",
	})

static func get_rocket_engine_spec(b_id: String) -> Dictionary:
	ensure_loaded()
	if b_id == "biodiesel_engine":
		return {"max_range_km": 50000, "max_fuel_kg": 900.0, "fuel_per_10k_km": 180.0, "needs_oxidizer": true, "exhaust_el": "CarbonDioxide", "exhaust_c": 260.0}
	var engs: Dictionary = csharp_rocketry.get("engines", {}) as Dictionary
	return engs.get(b_id, {})

static func get_ranching_spec() -> Dictionary:
	ensure_loaded()
	return csharp_ranching

static func get_env_spec() -> Dictionary:
	ensure_loaded()
	return csharp_env

static func get_decor_morale_bonus(avg_decor: float) -> int:
	ensure_loaded()
	var tiers: Array = csharp_env.get("decor_morale_tiers", [[-999, -1], [0, 0], [30, 1], [60, 3], [90, 6], [120, 12]])
	var res := 0
	for t_v in tiers:
		if t_v is Array and (t_v as Array).size() >= 2:
			if avg_decor >= float((t_v as Array)[0]):
				res = int((t_v as Array)[1])
	return res

static func get_aquatuner_spec() -> Dictionary:
	ensure_loaded()
	return csharp_mechanics.get("aquatuner", {"delta_c": -14.0, "power_w": 1200.0, "overheat_c": 125.0})

static func get_turbine_spec() -> Dictionary:
	ensure_loaded()
	return csharp_mechanics.get("steam_turbine", {"min_steam_c": 125.0, "ideal_steam_c": 200.0, "max_body_c": 100.0, "out_water_c": 95.0, "max_wattage_w": 850.0, "max_steam_kg_s": 2.0, "heat_transfer_frac": 0.1, "self_heat_kw": 4.0})

static func get_element_hardness(el: String) -> int:
	var e := get_element(el)
	if e.is_empty():
		return 10
	return int(e.get("hardness", 10))

static func get_required_mining_tier(el: String) -> int:
	ensure_loaded()
	var h := get_element_hardness(el)
	var hmap: Dictionary = csharp_mechanics.get("hardness", {}) as Dictionary
	var imp := int(hmap.get("IMPENETRABLE", 255))
	var sup := int(hmap.get("SUPER_DUPER_HARD", 200))
	var near := int(hmap.get("NEARLY_IMPENETRABLE", 150))
	var vfirm := int(hmap.get("VERY_FIRM", 50))
	if h >= imp:
		return 99
	if h >= sup:
		return 3
	if h >= near:
		return 2
	if h >= vfirm:
		return 1
	return 0

static func get_wire_max_w(tier: int) -> float:
	ensure_loaded()
	var ratings: Array = csharp_mechanics.get("wire_ratings_w", [500.0, 1000.0, 2000.0, 20000.0, 50000.0])
	if tier >= 3 and ratings.size() > 3:
		return float(ratings[3]) # 20000W Heavi-Watt
	if tier == 2 and ratings.size() > 2:
		return float(ratings[2]) # 2000W Conductive
	return float(ratings[1]) if ratings.size() > 1 else 1000.0

static func get_utility_spec(key: String) -> Dictionary:
	ensure_loaded()
	var v: Variant = csharp_utilities.get(key, {})
	return v if v is Dictionary else {}

static func get_recreation_spec(b_id: String) -> Dictionary:
	ensure_loaded()
	var recs: Dictionary = csharp_utilities.get("recreation", {}) as Dictionary
	var v: Variant = recs.get(b_id, {})
	return v if v is Dictionary else {}

static func get_material_overheat_bonus(mat_el: String) -> float:
	ensure_loaded()
	var m: Dictionary = csharp_advanced.get("material_overheat_c", {}) as Dictionary
	return float(m.get(mat_el, 0.0))

static func get_material_decor_mult(mat_el: String) -> float:
	ensure_loaded()
	var m: Dictionary = csharp_advanced.get("material_decor_mult", {}) as Dictionary
	return float(m.get(mat_el, 0.0))

static func get_effective_overheat_c(b_id: String, mat_el: String) -> float:
	var base_oh := get_building_overheat_c(b_id)
	if base_oh >= 9000.0:
		return base_oh
	return base_oh + get_material_overheat_bonus(mat_el)

static func get_food_quality_morale(quality: int) -> int:
	ensure_loaded()
	var fm: Dictionary = csharp_advanced.get("food_quality_morale", {"-1": -1, "0": 0, "1": 1, "2": 4, "3": 8, "4": 12, "5": 16, "6": 16}) as Dictionary
	var key := str(clampi(quality, -1, 6))
	return int(fm.get(key, 0))

static func get_attr_converter(key: String) -> float:
	ensure_loaded()
	var ac: Dictionary = csharp_advanced.get("attribute_converters", {}) as Dictionary
	return float(ac.get(key, 0.1))

static func get_advanced_machine_spec(key: String) -> Dictionary:
	ensure_loaded()
	var ms: Dictionary = csharp_advanced.get("machines", {}) as Dictionary
	var v: Variant = ms.get(key, {})
	return v if v is Dictionary else {}

static func get_chlorine_halflife_s() -> float:
	ensure_loaded()
	return maxf(1.0, float(csharp_advanced.get("chlorine_halflife_s", 10.0)))

static func get_counts_summary() -> String:
	ensure_loaded()
	var biomes_d: Dictionary = worldgen.get("biomes", {})
	return "원작 추출: 원소 %d · 기술 %d · 바이옴 %d · C#건물 %d" % [elements.size(), techs.size(), biomes_d.size(), csharp_buildings.size()]
