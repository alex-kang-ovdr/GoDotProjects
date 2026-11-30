extends RefCounted

## Combat expansion definitions & simulation helpers for PlayForge Cosmoteer:
## Heavy Laser, Medium Cannon, Homing Missile Launcher, Disruptor, Ion Beam Emitter,
## Modular Railgun (Launcher + Accelerator + Loader), Small & Large Shield Generators,
## Point Defense Turret, Medium & Large Reactors, Medium Crew Quarters, 2x1 Armor,
## and Fire / Extinguisher simulation.

const Flight := preload("res://sim/flight_dynamics.gd")
const WeaponRigs := preload("res://sim/weapon_rigs.gd")

const LASER_SMALL := "cosmoteer.laser_blaster_small"
const LASER_LARGE := "cosmoteer.laser_blaster_large"
const CANNON_MED := "cosmoteer.cannon_med"
const CANNON_LARGE := "cosmoteer.cannon_large"
const CANNON_DECK := "cosmoteer.cannon_deck"
const MISSILE_LAUNCHER := "cosmoteer.missile_launcher"
const DISRUPTOR := "cosmoteer.disruptor"
const ION_BEAM := "cosmoteer.ion_beam_emitter"
const ION_PRISM := "cosmoteer.ion_beam_prism"
const RESONANCE_LANCE := "cosmoteer.resonance_beam_turret"
const MINING_LASER := "cosmoteer.mining_laser_small"
const TRACTOR_BEAM := "cosmoteer.tractor_beam_emitter"
const FLAK_CANNON := "cosmoteer.flak_cannon_large"
const CHAINGUN := "cosmoteer.chaingun"
const CHAINGUN_MAG := "cosmoteer.chaingun_magazine"
const RAILGUN_LAUNCHER := "cosmoteer.railgun_launcher"
const RAILGUN_ACCEL := "cosmoteer.railgun_accelerator"
const RAILGUN_LOADER := "cosmoteer.railgun_loader"
const SHIELD_SMALL := "cosmoteer.shield_gen_small"
const SHIELD_LARGE := "cosmoteer.shield_gen_large"
const POINT_DEFENSE := "cosmoteer.point_defense"
const REACTOR_SMALL := "cosmoteer.reactor_small"
const REACTOR_MED := "cosmoteer.reactor_med"
const REACTOR_LARGE := "cosmoteer.reactor_large"
const BRIDGE_SMALL := "cosmoteer.control_room_small"
const BRIDGE_MED := "cosmoteer.control_room_med"
const BRIDGE_LARGE := "cosmoteer.control_room_large"
const BUNK_SMALL := "cosmoteer.crew_quarters_small"
const BUNK_MED := "cosmoteer.crew_quarters_med"
const BUNK_LARGE := "cosmoteer.crew_quarters_large"
const CONVEYOR := "cosmoteer.conveyor"
const CAPACITOR := "cosmoteer.power_storage"
const RADIATOR := "cosmoteer.radiator"
const SENSOR_ARRAY := "cosmoteer.sensor_array"
const ENGINE_ROOM_REAL := "cosmoteer.engine_room"
const ARMOR_2X1 := "cosmoteer.armor_2x1"
const ARMOR_1X2_WEDGE := "cosmoteer.armor_1x2_wedge"
const ARMOR_1X3_WEDGE := "cosmoteer.armor_1x3_wedge"
const ARMOR_TRI := "cosmoteer.armor_tri"
const STRUCTURE := "cosmoteer.structure"
const STRUCTURE_WEDGE := "cosmoteer.structure_wedge"
const STRUCTURE_1X2_WEDGE := "cosmoteer.structure_1x2_wedge"
const STRUCTURE_1X3_WEDGE := "cosmoteer.structure_1x3_wedge"
const STRUCTURE_TRI := "cosmoteer.structure_tri"
const ARMOR_HYBRID_1X1 := "cosmoteer.armor_structure_hybrid_1x1"
const ARMOR_HYBRID_1X2 := "cosmoteer.armor_structure_hybrid_1x2"
const ARMOR_HYBRID_1X3 := "cosmoteer.armor_structure_hybrid_1x3"
const ARMOR_HYBRID_TRI := "cosmoteer.armor_structure_hybrid_tri"
const FIRE_EXTINGUISHER := "cosmoteer.fire_extinguisher"
const THERMAL_BATTERY := "cosmoteer.thermal_battery"
const THERMAL_AMP_PUMP := "cosmoteer.thermal_amplification_pump"
const THERMAL_DIL_PUMP := "cosmoteer.thermal_dilation_pump"
const HEAT_PIPE := "cosmoteer.heat_pipe_adaptive"
const HEAT_PIPE_CROSS := "cosmoteer.heat_pipe_crossing"
const HEAT_PIPE_STRUCT := "cosmoteer.heat_pipe_adaptive_structure"
const HEAT_EXCHANGER := "cosmoteer.heat_exchanger"
const EXPLOSIVE_CHARGE := "cosmoteer.explosive_charge"
const MANIPULATOR_BEAM := "cosmoteer.manipulator_beam_emitter"
const AIRLOCK := "cosmoteer.airlock"
const HYPERDRIVE_SMALL := "cosmoteer.hyperdrive_small"
const HYPERDRIVE_MED := "cosmoteer.hyperdrive_med"
const HYPERDRIVE_LARGE := "cosmoteer.hyperdrive_large"
const HYPERDRIVE_BEACON := "cosmoteer.hyperdrive_beacon"
const ROOF_LIGHT := "cosmoteer.roof_light"
const ROOF_HEADLIGHT := "cosmoteer.roof_headlight"
const STORAGE_2X2 := "cosmoteer.storage_2x2"
const STORAGE_3X2 := "cosmoteer.storage_3x2"
const STORAGE_3X3 := "cosmoteer.storage_3x3"
const STORAGE_4X3 := "cosmoteer.storage_4x3"
const STORAGE_4X4 := "cosmoteer.storage_4x4"
const FACTORY_AMMO := "cosmoteer.factory_ammo"
const FACTORY_HE := "cosmoteer.factory_he"
const FACTORY_EMP := "cosmoteer.factory_emp"
const FACTORY_NUKE := "cosmoteer.factory_nuke"
const FACTORY_THERMAL := "cosmoteer.factory_thermal"
const FACTORY_MINE := "cosmoteer.factory_mine"
const FACTORY_STEEL := "cosmoteer.factory_steel"
const FACTORY_COIL := "cosmoteer.factory_coil"
const FACTORY_COIL2 := "cosmoteer.factory_coil2"
const FACTORY_TRISTEEL := "cosmoteer.factory_tristeel"
const FACTORY_DIAMOND := "cosmoteer.factory_diamond"
const FACTORY_PROCESSOR := "cosmoteer.factory_processor"
const FACTORY_URANIUM := "cosmoteer.factory_uranium"

const EXTRACTED_RULES_PATH := "res://data/extracted_rules.json"
const DLL_MECHANICS_PATH := "res://data/dll_mechanics.json"
const WEAPON_IDS := [LASER_SMALL, LASER_LARGE, CANNON_MED, CANNON_LARGE, CANNON_DECK, MISSILE_LAUNCHER, DISRUPTOR, ION_BEAM, RESONANCE_LANCE, MINING_LASER, RAILGUN_LAUNCHER, FLAK_CANNON, CHAINGUN]
const PROJECTILE_WEAPON_IDS := [LASER_SMALL, LASER_LARGE, CANNON_MED, CANNON_LARGE, CANNON_DECK, MISSILE_LAUNCHER, DISRUPTOR, RAILGUN_LAUNCHER, FLAK_CANNON, CHAINGUN]
const BEAM_WEAPON_IDS := [ION_BEAM, RESONANCE_LANCE, MINING_LASER]
const SHIELD_IDS := [SHIELD_SMALL, SHIELD_LARGE]
const REACTOR_IDS := [REACTOR_SMALL, REACTOR_MED, REACTOR_LARGE]
const BRIDGE_IDS := [BRIDGE_SMALL, BRIDGE_MED, BRIDGE_LARGE]
const BUNK_IDS := [BUNK_SMALL, BUNK_MED, BUNK_LARGE]
const CORRIDOR_IDS := ["cosmoteer.corridor", CONVEYOR, AIRLOCK]
const HYPERDRIVE_IDS := [HYPERDRIVE_SMALL, HYPERDRIVE_MED, HYPERDRIVE_LARGE, HYPERDRIVE_BEACON]
const STORAGE_IDS := [STORAGE_2X2, STORAGE_3X2, STORAGE_3X3, STORAGE_4X3, STORAGE_4X4]
const INDUSTRIAL_FACTORY_IDS := [FACTORY_STEEL, FACTORY_COIL, FACTORY_COIL2, FACTORY_TRISTEEL, FACTORY_DIAMOND, FACTORY_PROCESSOR, FACTORY_URANIUM]
const FACTORY_IDS := [FACTORY_AMMO, FACTORY_HE, FACTORY_EMP, FACTORY_NUKE, FACTORY_THERMAL, FACTORY_MINE, FACTORY_STEEL, FACTORY_COIL, FACTORY_COIL2, FACTORY_TRISTEEL, FACTORY_DIAMOND, FACTORY_PROCESSOR, FACTORY_URANIUM]
const RAILGUN_PART_IDS := [RAILGUN_LAUNCHER, RAILGUN_ACCEL, RAILGUN_LOADER]
const PAINT_LIVERIES := {
	"default": {"name": "기본 선단", "tint": "#ffffff", "trim": "#70edc6"},
	"fringe": {"name": "프린지 청록", "tint": "#d7fff5", "trim": "#00ff7f"},
	"monolith": {"name": "모놀리스 강철", "tint": "#d9ecff", "trim": "#4cb2ff"},
	"io": {"name": "아이오 황금", "tint": "#fff2cc", "trim": "#ffb833"},
	"cabal": {"name": "카발 자수정", "tint": "#f0d9ff", "trim": "#b85cff"},
	"imperium": {"name": "임페리움 진홍", "tint": "#ffd9df", "trim": "#ff2e55"},
}

static var _extracted_cache: Dictionary = {}
static var _dll_mechanics_cache: Dictionary = {}
static var weapon_overrides: Dictionary = {}


static func set_weapon_override(part_id: String, overrides: Dictionary) -> void:
	if part_id.is_empty():
		return
	if overrides.is_empty():
		weapon_overrides.erase(part_id)
	else:
		weapon_overrides[part_id] = overrides.duplicate(true)


static func clear_weapon_override(part_id: String = "") -> void:
	if part_id.is_empty():
		weapon_overrides.clear()
	else:
		weapon_overrides.erase(part_id)


static func get_weapon_override(part_id: String) -> Dictionary:
	var ov = weapon_overrides.get(part_id, {})
	return ov.duplicate(true) if ov is Dictionary else {}


static func apply_weapon_overrides(part: Dictionary) -> void:
	if weapon_overrides.is_empty():
		return
	var pid := str(part.get("id", ""))
	if not weapon_overrides.has(pid):
		return
	var ov: Dictionary = weapon_overrides[pid]
	var st: Dictionary = part.get("stats", {}).duplicate(true)
	for key in ov:
		st[key] = ov[key]
	part["stats"] = st

const EXTRA_STATS := {
	LASER_LARGE: {
		"weapon_kind": "heavy_laser",
		"battery_capacity": 6000,
		"crew_required": 2,
		"resupply_threshold": 600,
		"fire_interval": 1.35,
		"fire_delay": 0.45,
		"battery_per_shot": 600,
		"min_resources_used": 200,
		"projectile_speed": 440.0,
		"range": 320.0,
		"damage": 1400.0,
		"structural_damage": 700.0,
		"turret_location": [1.0, 0.8],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 160.0,
		"rotate_speed_deg": 75.0,
		"fire_threshold_deg": 2.0,
	},
	CANNON_MED: {
		"weapon_kind": "cannon",
		"shot_id": "bullet_med",
		"battery_capacity": 4000,
		"crew_required": 1,
		"resupply_threshold": 400,
		"fire_interval": 1.15,
		"fire_delay": 0.25,
		"battery_per_shot": 350,
		"min_resources_used": 100,
		"projectile_speed": 290.0,
		"range": 230.0,
		"damage": 1100.0,
		"structural_damage": 900.0,
		"turret_location": [1.0, 0.45],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 130.0,
		"rotate_speed_deg": 65.0,
		"fire_threshold_deg": 2.5,
	},
	CANNON_LARGE: {
		"weapon_kind": "cannon_large",
		"shot_id": "bullet_large",
		"pierce": 1,
		"ignite_intensity": 0.35,
		"battery_capacity": 5000,
		"crew_required": 2,
		"resupply_threshold": 600,
		"fire_interval": 1.65,
		"fire_delay": 0.30,
		"battery_per_shot": 550,
		"min_resources_used": 200,
		"projectile_speed": 220.0,
		"range": 240.0,
		"damage": 2600.0,
		"structural_damage": 1800.0,
		"turret_location": [1.5, 0.7],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 110.0,
		"rotate_speed_deg": 45.0,
		"fire_threshold_deg": 3.0,
	},
	CANNON_DECK: {
		"weapon_kind": "cannon_deck",
		"shot_id": "bullet_deck",
		"pierce": 1,
		"aoe_radius": 3.2,
		"ignite_intensity": 0.55,
		"battery_capacity": 8000,
		"crew_required": 2,
		"resupply_threshold": 900,
		"fire_interval": 2.2,
		"fire_delay": 0.35,
		"battery_per_shot": 850,
		"min_resources_used": 400,
		"projectile_speed": 150.0,
		"range": 190.0,
		"damage": 4200.0,
		"structural_damage": 2800.0,
		"turret_location": [2.0, 2.0],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 270.0,
		"rotate_speed_deg": 35.0,
		"fire_threshold_deg": 4.0,
	},
	MISSILE_LAUNCHER: {
		"weapon_kind": "missile",
		"homing": true,
		"turn_rate_deg": 120.0,
		"missile_hp": 240.0,
		"ignite_intensity": 0.55,
		"battery_capacity": 6000,
		"crew_required": 2,
		"resupply_threshold": 700,
		"fire_interval": 2.4,
		"fire_delay": 0.35,
		"battery_per_shot": 700,
		"min_resources_used": 350,
		"projectile_speed": 185.0,
		"range": 380.0,
		"damage": 1800.0,
		"structural_damage": 1400.0,
		"turret_location": [1.0, 0.6],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 360.0,
		"rotate_speed_deg": 180.0,
		"fire_threshold_deg": 180.0,
	},
	DISRUPTOR: {
		"weapon_kind": "disruptor",
		"shield_damage_mult": 3.0,
		"shield_energy_drain": 450,
		"battery_capacity": 4000,
		"crew_required": 1,
		"resupply_threshold": 400,
		"fire_interval": 0.95,
		"fire_delay": 0.30,
		"battery_per_shot": 300,
		"min_resources_used": 150,
		"projectile_speed": 360.0,
		"range": 270.0,
		"damage": 450.0,
		"structural_damage": 200.0,
		"turret_location": [0.5, 0.6],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 180.0,
		"rotate_speed_deg": 95.0,
		"fire_threshold_deg": 2.0,
	},
	ION_BEAM: {
		"weapon_kind": "ion",
		"beam_weapon": true,
		"beam_dps": 2400.0,
		"beam_structural_dps": 1400.0,
		"beam_power_per_sec": 750.0,
		"ignite_intensity": 0.45,
		"battery_capacity": 8000,
		"crew_required": 2,
		"resupply_threshold": 1000,
		"min_resources_used": 100,
		"projectile_speed": 100000.0,
		"range": 310.0,
		"turret_location": [1.0, 0.5],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 45.0,
		"rotate_speed_deg": 60.0,
		"fire_threshold_deg": 12.0,
	},
	ION_PRISM: {
		"range": 340.0,
		"turret_location": [1.0, 1.0],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 360.0,
		"rotate_speed_deg": 180.0,
		"fire_threshold_deg": 10.0,
	},
	FLAK_CANNON: {
		"weapon_kind": "flak",
		"flak_defense_range": 86.0,
		"flak_defense_arc_deg": 100.0,
		"flak_defense_interval": 0.45,
		"flak_defense_damage": 300.0,
		"battery_capacity": 6000,
		"crew_required": 2,
		"resupply_threshold": 700,
		"fire_interval": 0.95,
		"fire_delay": 0.20,
		"battery_per_shot": 320,
		"min_resources_used": 120,
		"projectile_speed": 310.0,
		"range": 225.0,
		"damage": 1250.0,
		"structural_damage": 1050.0,
		"turret_location": [1.5, 0.9],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 100.0,
		"rotate_speed_deg": 60.0,
		"fire_threshold_deg": 3.5,
	},
	CHAINGUN: {
		"weapon_kind": "chaingun",
		"spin_up_rate": 0.45,
		"spin_down_rate": 0.30,
		"fire_interval_min": 0.09,
		"battery_capacity": 6000,
		"crew_required": 2,
		"resupply_threshold": 600,
		"fire_interval": 0.34,
		"fire_delay": 0.06,
		"battery_per_shot": 65,
		"min_resources_used": 40,
		"projectile_speed": 430.0,
		"range": 250.0,
		"damage": 320.0,
		"structural_damage": 240.0,
		"turret_location": [1.5, 0.8],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 110.0,
		"rotate_speed_deg": 80.0,
		"fire_threshold_deg": 3.0,
	},
	CHAINGUN_MAG: {
		"battery_capacity": 4000,
		"resupply_threshold": 500,
	},
	RAILGUN_LAUNCHER: {
		"weapon_kind": "railgun",
		"pierce": 1,
		"ignite_intensity": 0.65,
		"battery_capacity": 6000,
		"crew_required": 2,
		"resupply_threshold": 800,
		"fire_interval": 2.8,
		"fire_delay": 0.45,
		"battery_per_shot": 900,
		"min_resources_used": 450,
		"projectile_speed": 720.0,
		"range": 420.0,
		"damage": 2400.0,
		"structural_damage": 2000.0,
		"turret_location": [1.0, 0.5],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 32.0,
		"rotate_speed_deg": 40.0,
		"fire_threshold_deg": 8.0,
	},
	RAILGUN_ACCEL: {
		"battery_capacity": 4000,
		"resupply_threshold": 500,
	},
	RAILGUN_LOADER: {
		"battery_capacity": 4000,
		"resupply_threshold": 500,
	},
	SHIELD_SMALL: {
		"battery_capacity": 6000,
		"resupply_threshold": 1000,
		"shield_max_hp": 6000.0,
		"shield_radius": 7.5,
		"shield_arc_deg": 110.0,
		"power_per_hp": 0.5,
		"recharge_rate": 900.0,
		"drain_interval": 1.0,
		"drain_quantity": 120,
		"reboot_delay": 2.5,
		"turret_location": [1.0, 0.5],
		"turret_rotation_deg": -90.0,
	},
	SHIELD_LARGE: {
		"battery_capacity": 12000,
		"resupply_threshold": 1500,
		"shield_max_hp": 18000.0,
		"shield_radius": 13.5,
		"shield_arc_deg": 160.0,
		"power_per_hp": 0.5,
		"recharge_rate": 1600.0,
		"drain_interval": 1.0,
		"drain_quantity": 240,
		"reboot_delay": 3.5,
		"turret_location": [1.5, 0.8],
		"turret_rotation_deg": -90.0,
	},
	POINT_DEFENSE: {
		"battery_capacity": 2000,
		"resupply_threshold": 400,
		"pd_range": 68.0,
		"pd_fire_interval": 0.18,
		"pd_damage": 140.0,
		"pd_energy_per_shot": 40,
		"turret_location": [0.5, 0.5],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 220.0,
		"rotate_speed_deg": 360.0,
	},
	REACTOR_MED: {
		"battery_capacity": 16000,
		"pickup_quantity": 1000,
		"production_quantity": 2000,
		"production_interval": 0.6666666666666666,
	},
	REACTOR_LARGE: {
		"battery_capacity": 24000,
		"pickup_quantity": 1000,
		"production_quantity": 3000,
		"production_interval": 0.6666666666666666,
	},
	BUNK_MED: {
		"crew_capacity": 6,
	},
	BUNK_LARGE: {
		"crew_capacity": 24,
	},
	BRIDGE_MED: {
		"battery_capacity": 6000,
		"resupply_threshold": 1000,
		"drain_interval": 1.0,
		"drain_quantity": 100,
	},
	BRIDGE_LARGE: {
		"battery_capacity": 12000,
		"resupply_threshold": 1500,
		"drain_interval": 1.0,
		"drain_quantity": 150,
	},
	CAPACITOR: {
		"battery_capacity": 12000,
		"pickup_quantity": 1000,
		"resupply_threshold": 1000,
	},
	RESONANCE_LANCE: {
		"weapon_kind": "resonance",
		"beam_weapon": true,
		"beam_dps": 3200.0,
		"beam_structural_dps": 2200.0,
		"beam_power_per_sec": 950.0,
		"ignite_intensity": 0.90,
		"battery_capacity": 10000,
		"crew_required": 2,
		"resupply_threshold": 1200,
		"min_resources_used": 150,
		"projectile_speed": 100000.0,
		"range": 240.0,
		"turret_location": [2.0, 2.0],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 220.0,
		"rotate_speed_deg": 45.0,
		"fire_threshold_deg": 10.0,
	},
	MINING_LASER: {
		"weapon_kind": "mining",
		"beam_weapon": true,
		"beam_dps": 1400.0,
		"beam_structural_dps": 1800.0,
		"beam_power_per_sec": 420.0,
		"ignite_intensity": 0.30,
		"battery_capacity": 4000,
		"crew_required": 1,
		"resupply_threshold": 600,
		"min_resources_used": 80,
		"projectile_speed": 100000.0,
		"range": 150.0,
		"turret_location": [1.0, 0.6],
		"turret_rotation_deg": -90.0,
		"firing_arc_deg": 120.0,
		"rotate_speed_deg": 90.0,
		"fire_threshold_deg": 10.0,
	},
	TRACTOR_BEAM: {
		"battery_capacity": 8000,
		"resupply_threshold": 1000,
		"tractor_range": 300.0,
		"tractor_force": 4500.0,
		"turret_location": [2.5, 2.5],
		"turret_rotation_deg": -90.0,
	},
	SENSOR_ARRAY: {
		"battery_capacity": 4000,
		"resupply_threshold": 800,
		"range_bonus": 0.15,
	},
	FIRE_EXTINGUISHER: {
		"extinguish_rate": 0.42,
	},
	MANIPULATOR_BEAM: {
		"battery_capacity": 4000,
		"resupply_threshold": 600,
		"repair_dps": 220.0,
		"turret_location": [1.0, 1.0],
		"turret_rotation_deg": -90.0,
	},
	EXPLOSIVE_CHARGE: {
		"blast_radius": 4.5,
		"blast_damage": 2400.0,
	},
	HYPERDRIVE_SMALL: {
		"battery_capacity": 4000,
		"resupply_threshold": 800,
		"thrust_bonus": 0.12,
	},
	HYPERDRIVE_MED: {
		"battery_capacity": 8000,
		"resupply_threshold": 1200,
		"thrust_bonus": 0.20,
	},
	HYPERDRIVE_LARGE: {
		"battery_capacity": 12000,
		"resupply_threshold": 1500,
		"thrust_bonus": 0.30,
	},
	THERMAL_BATTERY: {
		"heat_capacity_bonus": 60.0,
	},
	THERMAL_AMP_PUMP: {
		"dps_bonus": 0.20,
	},
	THERMAL_DIL_PUMP: {
		"range_bonus": 0.20,
	},
	FACTORY_AMMO: {
		"battery_capacity": 4000,
		"resupply_threshold": 800,
		"reload_bonus": 0.15,
	},
	FACTORY_HE: {
		"battery_capacity": 6000,
		"resupply_threshold": 1000,
		"reload_bonus": 0.20,
	},
	FACTORY_EMP: {
		"battery_capacity": 6000,
		"resupply_threshold": 1000,
		"effect_bonus": 0.30,
	},
	FACTORY_NUKE: {
		"battery_capacity": 8000,
		"resupply_threshold": 1200,
		"effect_bonus": 0.25,
	},
	FACTORY_THERMAL: {
		"battery_capacity": 6000,
		"resupply_threshold": 1000,
		"effect_bonus": 0.25,
	},
	FACTORY_MINE: {
		"battery_capacity": 6000,
		"resupply_threshold": 1000,
		"reload_bonus": 0.20,
	},
	HYPERDRIVE_BEACON: {
		"battery_capacity": 12000,
		"resupply_threshold": 1500,
		"thrust_bonus": 0.25,
	},
	STORAGE_2X2: {"cargo_slots": 40},
	STORAGE_3X2: {"cargo_slots": 60},
	STORAGE_3X3: {"cargo_slots": 90},
	STORAGE_4X3: {"cargo_slots": 120},
	STORAGE_4X4: {"cargo_slots": 160},
	FACTORY_STEEL: {"battery_capacity": 6000, "resupply_threshold": 1000, "refines": "iron", "product": "steel", "value_mult": 1.65},
	FACTORY_COIL: {"battery_capacity": 6000, "resupply_threshold": 1000, "refines": "copper", "product": "coil", "value_mult": 1.75},
	FACTORY_COIL2: {"battery_capacity": 8000, "resupply_threshold": 1200, "refines": "copper", "product": "coil2", "value_mult": 2.10},
	FACTORY_TRISTEEL: {"battery_capacity": 8000, "resupply_threshold": 1200, "refines": "tristeel", "product": "tristeel", "value_mult": 1.50},
	FACTORY_DIAMOND: {"battery_capacity": 6000, "resupply_threshold": 1000, "refines": "carbon", "product": "diamond", "value_mult": 2.20},
	FACTORY_PROCESSOR: {"battery_capacity": 6000, "resupply_threshold": 1000, "refines": "gold", "product": "processor", "value_mult": 2.00},
	FACTORY_URANIUM: {"battery_capacity": 8000, "resupply_threshold": 1200, "refines": "uranium", "product": "enriched_uranium", "value_mult": 2.25},
	ROOF_LIGHT: {"light_radius": 6.0},
	ROOF_HEADLIGHT: {"light_range": 42.0},
}


static func extracted_rules() -> Dictionary:
	if _extracted_cache.is_empty() and FileAccess.file_exists(EXTRACTED_RULES_PATH):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(EXTRACTED_RULES_PATH))
		if parsed is Dictionary:
			_extracted_cache = parsed
	return _extracted_cache


static func get_faction(faction_id: String) -> Dictionary:
	for f in extracted_rules().get("factions", []):
		if str(f.get("id", "")) == faction_id:
			return f
	return {}


static func get_background(bg_id: String) -> Dictionary:
	for bg in extracted_rules().get("backgrounds", []):
		if str(bg.get("id", "")) == bg_id:
			return bg
	return {}


static func get_nebula(nebula_id: String) -> Dictionary:
	for n in extracted_rules().get("nebulas", []):
		if str(n.get("id", "")) == nebula_id:
			return n
	return {}


static func get_planet(planet_id: String) -> Dictionary:
	for p in extracted_rules().get("planets", []):
		if str(p.get("id", "")) == planet_id:
			return p
	return {}


static func get_sector(sector_id: String) -> Dictionary:
	for s in extracted_rules().get("sectors", []):
		if str(s.get("id", "")) == sector_id:
			return s
	return {}


static func nebula_environment(mission: Dictionary) -> Dictionary:
	var nid := str(mission.get("nebula", ""))
	var neb_cfg: Dictionary = get_dll_mechanics().get("nebula_physics", {})
	match nid:
		"cloudy":
			var c: Dictionary = neb_cfg.get("cloudy", {})
			return {"id": "cloudy", "label": "성운 지대 (시계 -10%)", "range_mult": 0.90, "shield_drain_dps": 0.0, "lightning": false, "linear_damping_factor": float(c.get("linear_damping_factor", 1.0)), "angular_damping_factor": float(c.get("angular_damping_factor", 1.0)), "color": "#5f8cc4"}
		"electron":
			var e: Dictionary = neb_cfg.get("electron", {})
			return {"id": "electron", "label": "전자 성운 (관성 감쇠 50% · 방어막 간섭)", "range_mult": 0.85, "shield_drain_dps": 140.0, "lightning": false, "linear_damping_factor": float(e.get("linear_damping_factor", 0.5)), "angular_damping_factor": float(e.get("angular_damping_factor", 0.5)), "color": "#58d4ff"}
		"ion_storm":
			return {"id": "ion_storm", "label": "이온 폭풍 (연쇄 낙뢰 · 방어막 교란)", "range_mult": 0.80, "shield_drain_dps": 220.0, "lightning": true, "linear_damping_factor": 1.0, "angular_damping_factor": 1.0, "color": "#b26eff"}
		_:
			return {"id": "", "label": "", "range_mult": 1.0, "shield_drain_dps": 0.0, "lightning": false, "linear_damping_factor": 1.0, "angular_damping_factor": 1.0, "color": ""}


static func get_part_spec(part_id: String) -> Dictionary:
	return extracted_rules().get("part_specs", {}).get(part_id, {})


static func augment_definitions(definitions: Dictionary) -> void:
	var rules := extracted_rules()
	var part_specs: Dictionary = rules.get("part_specs", {})
	var shots: Dictionary = rules.get("shots", {})
	for id in EXTRA_STATS:
		if not definitions.has(id):
			continue
		var row: Dictionary = definitions[id].duplicate(true)
		var stats: Dictionary = row.get("stats", {}).duplicate(true)
		for key in EXTRA_STATS[id]:
			if not stats.has(key):
				stats[key] = EXTRA_STATS[id][key]
		# Overlay authentic extracted Cosmoteer parameters where available
		var spec: Dictionary = part_specs.get(id, {})
		if not spec.is_empty():
			if spec.has("firing_arc_deg") and id in [CANNON_DECK, CANNON_LARGE]:
				stats["firing_arc_deg"] = float(spec.firing_arc_deg)
			var shot_key := str(stats.get("shot_id", spec.get("shot_id", "")))
			if not shot_key.is_empty() and shots.has(shot_key):
				var sh: Dictionary = shots[shot_key]
				if float(sh.get("range", 0.0)) > 20.0 and id in [CANNON_DECK, CANNON_LARGE, MISSILE_LAUNCHER, ION_BEAM]:
					stats["range"] = float(sh.range)
				if float(sh.get("aoe_radius", 0.0)) > 0.0 and not stats.has("aoe_radius"):
					stats["aoe_radius"] = float(sh.aoe_radius)
		row["stats"] = stats
		if row.get("crew_speed_factor") == null:
			row["crew_speed_factor"] = 0.5
		definitions[id] = row


static func is_weapon(id: String) -> bool:
	return id in WEAPON_IDS


static func is_shield(id: String) -> bool:
	return id in SHIELD_IDS


static func is_reactor(id: String) -> bool:
	return id in REACTOR_IDS


static func is_bunk(id: String) -> bool:
	return id in BUNK_IDS


static func is_bridge(id: String) -> bool:
	return id in BRIDGE_IDS


static func is_corridor(id: String) -> bool:
	return id in CORRIDOR_IDS


static func is_walkable_expansion(id: String) -> bool:
	return id in [
		LASER_LARGE, CANNON_MED, CANNON_LARGE, CANNON_DECK, MISSILE_LAUNCHER, DISRUPTOR,
		ION_BEAM, ION_PRISM, RESONANCE_LANCE, MINING_LASER, TRACTOR_BEAM, MANIPULATOR_BEAM,
		FLAK_CANNON, CHAINGUN, CHAINGUN_MAG,
		RAILGUN_LAUNCHER, RAILGUN_ACCEL, RAILGUN_LOADER,
		SHIELD_SMALL, SHIELD_LARGE, POINT_DEFENSE,
		REACTOR_MED, REACTOR_LARGE, BRIDGE_MED, BRIDGE_LARGE, BUNK_MED, BUNK_LARGE,
		CONVEYOR, AIRLOCK, CAPACITOR, RADIATOR, SENSOR_ARRAY, ENGINE_ROOM_REAL, FIRE_EXTINGUISHER,
		THERMAL_BATTERY, THERMAL_AMP_PUMP, THERMAL_DIL_PUMP, HEAT_PIPE, HEAT_PIPE_CROSS, HEAT_PIPE_STRUCT, HEAT_EXCHANGER,
		HYPERDRIVE_SMALL, HYPERDRIVE_MED, HYPERDRIVE_LARGE, HYPERDRIVE_BEACON,
		STORAGE_2X2, STORAGE_3X2, STORAGE_3X3, STORAGE_4X3, STORAGE_4X4,
		FACTORY_AMMO, FACTORY_HE, FACTORY_EMP, FACTORY_NUKE, FACTORY_THERMAL, FACTORY_MINE,
		FACTORY_STEEL, FACTORY_COIL, FACTORY_COIL2, FACTORY_TRISTEEL, FACTORY_DIAMOND, FACTORY_PROCESSOR, FACTORY_URANIUM,
		ROOF_LIGHT, ROOF_HEADLIGHT,
	]


static func cargo_capacity(ship: Dictionary) -> int:
	var cap := 25
	for sid in STORAGE_IDS:
		for uid in ship.get("ids", {}).get(sid, []):
			var p: Dictionary = ship.parts[uid]
			if float(p.hp) > 0.0:
				cap += int(p.stats.get("cargo_slots", 40))
	return cap


static func resource_price(res_id: String) -> float:
	var res: Dictionary = extracted_rules().get("resources", {}).get(res_id, {})
	var base := float(res.get("price", 0.0))
	if base > 0.0:
		return base
	match res_id:
		"iron": return 25.0
		"steel": return 45.0
		"copper": return 55.0
		"carbon": return 70.0
		"gold": return 140.0
		"tristeel": return 180.0
		"diamond": return 260.0
		"uranium": return 220.0
		"hyperium": return 320.0
		_: return 40.0


static func mining_value_mult(ship: Dictionary, res_id: String) -> float:
	var mult := 1.0
	for fid in INDUSTRIAL_FACTORY_IDS:
		for uid in ship.get("ids", {}).get(fid, []):
			var p: Dictionary = ship.parts[uid]
			if float(p.hp) > 0.0 and str(p.stats.get("refines", "")) == res_id:
				mult = maxf(mult, float(p.stats.get("value_mult", 1.5)))
	return mult


static func spawn_asteroid_field(count: int, center: Vector2, spread: float) -> Array[Dictionary]:
	var rng := RandomNumberGenerator.new()
	rng.seed = 0xC05A_7E37 + count * 31
	var types := ["iron", "copper", "carbon", "gold", "tristeel", "uranium", "diamond", "hyperium"]
	var colors := {
		"iron": "#9fb2c2", "copper": "#d97c46", "carbon": "#6c7582", "gold": "#ffd84d",
		"tristeel": "#8aa8d9", "uranium": "#63ff59", "diamond": "#7bf3ff", "hyperium": "#d16bff",
	}
	var out: Array[Dictionary] = []
	for i in count:
		var angle := TAU * float(i) / maxf(1.0, float(count)) + rng.randf_range(-0.22, 0.22)
		var dist := rng.randf_range(spread * 0.22, spread * 0.85)
		var pos := center + Vector2.from_angle(angle) * dist
		var rtype: String = types[i % types.size()]
		var rad := rng.randf_range(4.2, 7.6)
		var ore := roundi(rad * 4.5)
		out.append({
			"uid": 9000 + i,
			"pos": pos,
			"radius": rad,
			"resource": rtype,
			"color": colors.get(rtype, "#9fb2c2"),
			"hp": float(ore) * 120.0,
			"max_hp": float(ore) * 120.0,
			"ore": ore,
			"ore_left": ore,
			"seed": rng.randi(),
		})
	return out


static func tick_asteroid_mining(ship: Dictionary, asteroids: Array[Dictionary], side: String, dt: float, allow_all_lasers: bool = false) -> Dictionary:
	var beams: Array[Dictionary] = []
	var harvested: Dictionary = {}
	var credits_earned := 0.0
	if asteroids.is_empty() or not ship.get("command", false):
		return {"beams": beams, "harvested": harvested, "credits": 0.0}
	var miner_ids: Array = [MINING_LASER]
	if allow_all_lasers:
		miner_ids.append(LASER_SMALL)
		miner_ids.append(RESONANCE_LANCE)
	for mid in miner_ids:
		for uid in ship.get("ids", {}).get(mid, []):
			var m: Dictionary = ship.parts[uid]
			if float(m.hp) <= 0.0 or int(m.energy) < 40:
				continue
			var origin := shield_world_center(ship, m)
			var mrange := float(m.stats.get("range", 150.0)) * sensor_range_mult(ship)
			var best_idx := -1
			var best_dist := mrange + 1.0
			for i in asteroids.size():
				var ast: Dictionary = asteroids[i]
				if float(ast.hp) <= 0.0:
					continue
				var d := origin.distance_to(Vector2(ast.pos))
				if d <= mrange and d < best_dist:
					best_dist = d
					best_idx = i
			if best_idx < 0:
				continue
			var ast: Dictionary = asteroids[best_idx]
			var mine_mult := float(get_dll_mechanics().get("hull_ramming_and_mining", {}).get("mining_asteroid_mult", 2.2)) if mid == MINING_LASER else 1.0
			var dps := float(m.stats.get("beam_dps", 1400.0)) * mine_mult
			var prev_hp: float = float(ast.hp)
			ast.hp = maxf(0.0, prev_hp - dps * dt)
			m.energy = maxi(0, int(m.energy) - maxi(1, roundi(160.0 * dt)))
			var new_ore_left := ceili(float(ast.ore) * (float(ast.hp) / maxf(1.0, float(ast.max_hp))))
			var gained := maxi(0, int(ast.ore_left) - new_ore_left)
			ast.ore_left = new_ore_left
			if gained > 0:
				var rtype := str(ast.resource)
				harvested[rtype] = int(harvested.get(rtype, 0)) + gained
				credits_earned += float(gained) * resource_price(rtype) * mining_value_mult(ship, rtype)
			beams.append({
				"from": origin, "to": Vector2(ast.pos), "side": side,
				"source_uid": uid, "hit_kind": "asteroid", "beam_kind": "mining",
				"hit_uid": int(ast.uid), "strength": 1.0,
				"collapsed": false, "destroyed": float(ast.hp) <= 0.0, "ignited": false,
			})
	return {"beams": beams, "harvested": harvested, "credits": credits_earned}


static func _has_alive_part(ship: Dictionary, part_id: String) -> bool:
	if ship.is_empty():
		return false
	for uid in ship.get("ids", {}).get(part_id, []):
		if float(ship.parts[uid].hp) > 0.0:
			return true
	return false


static func _count_alive_parts(ship: Dictionary, part_id: String) -> int:
	if ship.is_empty():
		return 0
	var n := 0
	for uid in ship.get("ids", {}).get(part_id, []):
		if float(ship.parts[uid].hp) > 0.0:
			n += 1
	return n


static func hyperdrive_thrust_mult(ship: Dictionary) -> float:
	if ship.is_empty() or not ship.get("command", false):
		return 1.0
	var bonus := 0.0
	for hid in HYPERDRIVE_IDS:
		for uid in ship.get("ids", {}).get(hid, []):
			var p: Dictionary = ship.parts[uid]
			if float(p.hp) > 0.0 and int(p.energy) > 0:
				bonus += float(p.stats.get("thrust_bonus", 0.12))
	return minf(1.45, 1.0 + bonus)


static func thermal_resonance_bonuses(ship: Dictionary) -> Dictionary:
	var amp := _count_alive_parts(ship, THERMAL_AMP_PUMP)
	var dil := _count_alive_parts(ship, THERMAL_DIL_PUMP)
	return {
		"dps_mult": minf(1.80, 1.0 + 0.20 * float(amp)),
		"range_mult": minf(1.60, 1.0 + 0.20 * float(dil)),
	}


static func factory_reload_mult(ship: Dictionary, gun_id: String, missile_mode: String = "he") -> float:
	if ship.is_empty():
		return 1.0
	var oc := bool(ship.get("overclock", false))
	if gun_id in [CANNON_MED, CANNON_LARGE, CANNON_DECK, FLAK_CANNON, CHAINGUN]:
		if _has_alive_part(ship, FACTORY_AMMO):
			return 0.65 if oc else 0.85
	elif gun_id == MISSILE_LAUNCHER:
		if missile_mode == "he" and _has_alive_part(ship, FACTORY_HE):
			return 0.60 if oc else 0.80
		if missile_mode == "mine" and _has_alive_part(ship, FACTORY_MINE):
			return 0.60 if oc else 0.80
	return 1.0


static func sensor_range_mult(ship: Dictionary) -> float:
	var mult := 1.0
	for uid in ship.ids.get(SENSOR_ARRAY, []):
		var p: Dictionary = ship.parts[uid]
		if p.hp > 0.0 and ship.command:
			mult += float(p.stats.get("range_bonus", 0.15))
			break
	if _has_alive_part(ship, FACTORY_PROCESSOR):
		mult += 0.10
	if _has_alive_part(ship, ROOF_HEADLIGHT):
		mult += 0.05
	return mult


static func missile_warhead_profile(mode: String, ship: Dictionary = {}) -> Dictionary:
	var rules := extracted_rules()
	var shots: Dictionary = rules.get("shots", {})
	match mode:
		"emp":
			var emp: Dictionary = shots.get("missile_emp", {})
			var drain_mult := 1.30 if _has_alive_part(ship, FACTORY_EMP) else 1.0
			return {
				"kind": "missile_emp",
				"range": float(emp.get("range", 700.0)),
				"speed": 195.0,
				"damage": 400.0,
				"structural_damage": 250.0,
				"shield_damage_mult": 5.0,
				"shield_energy_drain": roundi(1800.0 * drain_mult),
				"aoe_radius": minf(12.0, float(emp.get("aoe_radius", 18.0)) * 0.5),
				"emp_aoe": true,
				"ignite": 0.0,
				"is_mine": false,
				"proximity": 0.0,
			}
		"nuke":
			var nk: Dictionary = shots.get("missile_nuke", {})
			var rad_mult := 1.25 if _has_alive_part(ship, FACTORY_NUKE) else 1.0
			return {
				"kind": "missile_nuke",
				"range": float(nk.get("range", 250.0)),
				"speed": 150.0,
				"damage": 5200.0,
				"structural_damage": 4200.0,
				"shield_damage_mult": 1.6,
				"shield_energy_drain": 0,
				"aoe_radius": minf(10.5, float(nk.get("aoe_radius", 10.0)) * 0.8 * rad_mult),
				"emp_aoe": false,
				"ignite": 0.95,
				"is_mine": false,
				"proximity": 0.0,
			}
		"thermal":
			var th: Dictionary = shots.get("missile_thermal", {})
			var dmg_mult := 1.25 if _has_alive_part(ship, FACTORY_THERMAL) else 1.0
			return {
				"kind": "missile_thermal",
				"range": float(th.get("range", 450.0)),
				"speed": 175.0,
				"damage": 2200.0 * dmg_mult,
				"structural_damage": 1900.0 * dmg_mult,
				"shield_damage_mult": 1.35,
				"shield_energy_drain": 0,
				"aoe_radius": 5.2,
				"emp_aoe": false,
				"ignite": 1.0,
				"is_mine": false,
				"proximity": 0.0,
			}
		"mine":
			var mn: Dictionary = shots.get("mine", {})
			var prox := 28.0 if _has_alive_part(ship, FACTORY_MINE) else 22.0
			return {
				"kind": "mine",
				"range": maxf(240.0, float(mn.get("range", 150.0)) * 1.6),
				"speed": 72.0,
				"damage": 3400.0,
				"structural_damage": 2800.0,
				"shield_damage_mult": 1.25,
				"shield_energy_drain": 0,
				"aoe_radius": 7.0,
				"emp_aoe": false,
				"ignite": 0.70,
				"is_mine": true,
				"proximity": prox,
			}
		_:
			return {
				"kind": "missile",
				"range": 450.0,
				"speed": 185.0,
				"damage": 1800.0,
				"structural_damage": 1400.0,
				"shield_damage_mult": 1.0,
				"shield_energy_drain": 0,
				"aoe_radius": 4.0,
				"emp_aoe": false,
				"ignite": 0.55,
				"is_mine": false,
				"proximity": 0.0,
			}


static func tick_manipulator_beams(ship: Dictionary, side: String, dt: float) -> Array[Dictionary]:
	var beams: Array[Dictionary] = []
	for uid in ship.ids.get(MANIPULATOR_BEAM, []):
		var mb: Dictionary = ship.parts[uid]
		if float(mb.hp) <= 0.0 or not ship.command or int(mb.energy) < 60:
			continue
		var best_uid := -1
		var worst_ratio := 0.999
		for puid in ship.parts:
			var p: Dictionary = ship.parts[puid]
			if float(p.hp) <= 0.0 or float(p.hp) >= float(p.max_hp):
				continue
			var ratio := float(p.hp) / maxf(1.0, float(p.max_hp))
			if ratio < worst_ratio:
				worst_ratio = ratio
				best_uid = int(puid)
		if best_uid < 0:
			continue
		var target_part: Dictionary = ship.parts[best_uid]
		var heal := float(mb.stats.get("repair_dps", 220.0)) * dt
		target_part.hp = minf(float(target_part.max_hp), float(target_part.hp) + heal)
		mb.energy = maxi(0, int(mb.energy) - maxi(1, roundi(90.0 * dt)))
		var origin := shield_world_center(ship, mb)
		var dest := shield_world_center(ship, target_part)
		beams.append({
			"from": origin, "to": dest, "side": side,
			"source_uid": uid, "hit_kind": "repair", "beam_kind": "manipulator",
			"hit_uid": best_uid, "strength": 0.9,
			"collapsed": false, "destroyed": false, "ignited": false,
		})
	return beams


static func tick_tractor_beams(ship: Dictionary, other: Dictionary, side: String, dt: float, mode: String = "pull") -> Array[Dictionary]:
	var beams: Array[Dictionary] = []
	var tcfg: Dictionary = get_dll_mechanics().get("tractor_beam_modes", {})
	var stretch_max := float(tcfg.get("stretch_range", 600.0))
	var tether_damp := float(tcfg.get("tether_damping", 0.85))
	for uid in ship.ids.get(TRACTOR_BEAM, []):
		var tb: Dictionary = ship.parts[uid]
		if tb.hp <= 0.0 or not ship.command or tb.energy < 100:
			tb["tractor_locked"] = false
			continue
		var origin := shield_world_center(ship, tb)
		var delta: Vector2 = Vector2(other.position) - origin
		var dist := delta.length()
		var acq_r := float(tb.stats.get("tractor_range", float(tcfg.get("acquire_range", 300.0))))
		var was_locked := bool(tb.get("tractor_locked", false))
		var eff_max_r := maxf(acq_r, stretch_max) if was_locked else acq_r
		if dist < 12.0 or dist > eff_max_r:
			tb["tractor_locked"] = false
			continue
		tb["tractor_locked"] = true
		tb.energy = maxi(0, int(tb.energy) - maxi(1, roundi(120.0 * dt)))
		var radial := delta / maxf(dist, 0.001)
		var force := float(tb.stats.get("tractor_force", 4500.0))
		if bool(ship.get("overclock", false)):
			var oc_tf := float(get_dll_mechanics().get("utility_and_power_overclock", {}).get("tractor_beam", {}).get("force_factor", 2.0))
			force *= oc_tf
			tb["heat"] = minf(120.0, float(tb.get("heat", 0.0)) + 22.0 * dt)
		var force_dir := -radial
		if mode == "push":
			force_dir = radial
		elif mode == "tether":
			var rel_v: Vector2 = Vector2(other.velocity) - Vector2(ship.get("velocity", Vector2.ZERO))
			var rad_spd := rel_v.dot(radial)
			other.velocity = Vector2(other.velocity) - radial * (rad_spd * minf(1.0, tether_damp * dt * 6.0))
			force_dir = Vector2.ZERO
		if force_dir.length_squared() > 0.0:
			var accel := force_dir * force / maxf(1.0, float(other.mass))
			other.velocity = Vector2(other.velocity) + accel * dt
			# Cosmoteer.Simulation.HitEffects.ImpulseEffectRules: Newton's 3rd-law reaction on emitter ship
			var recoil_ratio := float(get_dll_mechanics().get("area_impulse", {}).get("tractor_recoil_ratio", 0.5))
			var self_accel := -force_dir * (force * recoil_ratio) / maxf(1.0, float(ship.get("mass", 40.0)))
			ship["velocity"] = Vector2(ship.get("velocity", Vector2.ZERO)) + self_accel * dt
		beams.append({
			"from": origin, "to": Vector2(other.position), "side": side,
			"source_uid": uid, "hit_kind": "tractor", "beam_kind": "tractor", "tractor_mode": mode,
			"hit_uid": -1, "strength": 1.2,
			"collapsed": false, "destroyed": false, "ignited": false,
		})
	return beams


## Cosmoteer.Simulation.HitEffects.BaseExplosiveEffectRules`2 (InitSlices/DrainSlices):
## Apply AoE blast splash sorted by distance with angular-slice occlusion so armor shields interior parts.
## Returns array of newly destroyed part UIDs.
static func apply_aoe_splash(victim: Dictionary, center_world: Vector2, aoe_radius: float, base_damage: float, exclude_uid: int) -> Array[int]:
	var destroyed: Array[int] = []
	if aoe_radius <= 0.1 or base_damage <= 0.0:
		return destroyed
	var mech := get_dll_mechanics()
	var slice_cfg: Dictionary = mech.get("explosive_slices", {})
	var slice_count := maxi(8, int(slice_cfg.get("slice_count", 16)))
	var armor_drain := clampf(float(slice_cfg.get("armor_slice_drain", 0.65)), 0.0, 0.95)
	var default_drain := clampf(float(slice_cfg.get("default_slice_drain", 0.25)), 0.0, 0.90)
	var min_slice := clampf(float(slice_cfg.get("min_slice_factor", 0.10)), 0.01, 1.0)
	var absorb := clampf(float(mech.get("penetration", {}).get("armor_explosive_absorption", 0.55)), 0.0, 0.85)
	var candidates: Array[Dictionary] = []
	for uid in victim.parts:
		if int(uid) == exclude_uid:
			continue
		var part: Dictionary = victim.parts[uid]
		if float(part.hp) <= 0.0:
			continue
		var pcenter: Vector2 = Vector2(victim.position) + (Vector2(part.cell) + Vector2(part.size) * 0.5 - Vector2(victim.center_of_mass)).rotated(victim.heading)
		var delta := pcenter - center_world
		var dist := delta.length()
		if dist > aoe_radius:
			continue
		candidates.append({"uid": int(uid), "dist": dist, "angle": delta.angle()})
	candidates.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a.dist) < float(b.dist))
	var slices := PackedFloat32Array()
	slices.resize(slice_count)
	slices.fill(1.0)
	for entry in candidates:
		var uid := int(entry.uid)
		var part: Dictionary = victim.parts[uid]
		if float(part.hp) <= 0.0:
			continue
		var dist := float(entry.dist)
		var s_idx := posmod(int(floor((float(entry.angle) + PI) / TAU * float(slice_count))), slice_count)
		var slice_energy := float(slices[s_idx])
		var falloff := clampf(1.0 - dist / (aoe_radius * 1.15), 0.18, 0.75)
		var dmg := base_damage * falloff * slice_energy
		var is_armor := str(part.id).contains("armor")
		# Cosmoteer armor ExplosiveDamageAbsorption dampens splash damage on armor plates
		if is_armor:
			dmg *= (1.0 - absorb)
		var was_alive: bool = part.hp > 0.0
		part.hp = maxf(0.0, float(part.hp) - dmg)
		if was_alive and part.hp <= 0.0:
			destroyed.append(uid)
		var drain := armor_drain if is_armor else default_drain
		slices[s_idx] = maxf(min_slice, slice_energy * (1.0 - drain))
	return destroyed


## Cosmoteer.Simulation.HitEffects.ExplosiveResourceDrainEffectRules / AreaResourceDrainEffectRules:
## EMP blast drains battery energy from nearby enemy rooms & active shields with distance falloff,
## while outer Armor tiles absorb `AbsorbsResourceDrain = 500` each (`armor_wedge.rules` / `armor.rules`).
static func apply_emp_drain(victim: Dictionary, center_world: Vector2, aoe_radius: float, total_drain: float = -1.0) -> Dictionary:
	var cfg: Dictionary = get_dll_mechanics().get("emp_drain", {})
	var armor_cfg: Dictionary = get_dll_mechanics().get("armor_emp_and_wedge", {})
	var armor_absorb := float(armor_cfg.get("absorbs_resource_drain", 500.0))
	var radius := aoe_radius if aoe_radius > 0.1 else float(cfg.get("missile_emp_radius", 18.0))
	var budget := total_drain if total_drain > 0.0 else float(cfg.get("missile_emp_total_drain", 18000.0))
	var shield_ratio := float(cfg.get("shield_drain_ratio", 0.55))
	var parts_drained := 0
	var energy_drained := 0
	var armor_absorbed := 0.0
	var shields_collapsed: Array[int] = []
	var remaining := budget
	var candidates: Array[Dictionary] = []
	for uid_key in victim.get("parts", {}):
		var uid := int(uid_key)
		var part: Dictionary = victim.parts[uid]
		if float(part.get("hp", 0.0)) <= 0.0:
			continue
		var pcenter: Vector2 = Vector2(victim.position) + (Vector2(part.cell) + Vector2(part.size) * 0.5 - Vector2(victim.center_of_mass)).rotated(float(victim.heading))
		var dist := pcenter.distance_to(center_world)
		if dist <= radius:
			candidates.append({"uid": uid, "dist": dist})
	candidates.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a.dist) < float(b.dist))
	for item in candidates:
		if remaining <= 0.0:
			break
		var uid := int(item.uid)
		var dist := float(item.dist)
		var part: Dictionary = victim.parts[uid]
		var pid := str(part.get("id", ""))
		if pid.contains("armor"):
			var soaked := minf(remaining, armor_absorb)
			remaining -= soaked
			armor_absorbed += soaked
			continue
		var falloff := clampf(1.0 - dist / maxf(1.0, radius) * 0.75, 0.25, 1.0)
		var drain_amt := minf(remaining, clampf(budget * 0.14 * falloff, 400.0, 3200.0))
		part["disruptor_drain"] = maxf(float(part.get("disruptor_drain", 0.0)), 4.0)
		var cur_e := int(part.get("energy", 0))
		if cur_e > 0:
			var take := mini(cur_e, roundi(drain_amt))
			part.energy = cur_e - take
			energy_drained += take
			remaining -= float(take)
			parts_drained += 1
		if is_shield(pid) and bool(part.get("shield_active", false)):
			var collapsed := apply_shield_damage(part, drain_amt * shield_ratio, 0)
			if collapsed:
				shields_collapsed.append(uid)
	apply_shield_area_status(victim, center_world, radius, 3.5)
	return {
		"parts_drained": parts_drained,
		"energy_drained": energy_drained,
		"armor_absorbed": armor_absorbed,
		"shields_collapsed": shields_collapsed,
	}


## Cosmoteer.Simulation.HitEffects.AreaShieldStatusApplicationEffectRules:
## Inflict shield disruption status & reboot delay penalty across shields within radius.
static func apply_shield_area_status(victim: Dictionary, center_world: Vector2, radius: float, duration: float = 3.0) -> int:
	if radius <= 0.1 or duration <= 0.0:
		return 0
	var cfg: Dictionary = get_dll_mechanics().get("shield_status_application", {})
	var reboot_bonus := float(cfg.get("reboot_delay_bonus", 1.25))
	var affected := 0
	for sid in SHIELD_IDS:
		for uid in victim.get("ids", {}).get(sid, []):
			var sp: Dictionary = victim.parts[uid]
			if float(sp.get("hp", 0.0)) <= 0.0:
				continue
			var pcenter: Vector2 = Vector2(victim.position) + (Vector2(sp.cell) + Vector2(sp.size) * 0.5 - Vector2(victim.center_of_mass)).rotated(float(victim.heading))
			if pcenter.distance_to(center_world) <= radius:
				sp["shield_disrupted"] = maxf(float(sp.get("shield_disrupted", 0.0)), duration)
				if float(sp.get("shield_reboot", 0.0)) > 0.0:
					sp["shield_reboot"] = float(sp.shield_reboot) + reboot_bonus
				affected += 1
	return affected


## Cosmoteer.Simulation.HitEffects.ChainLightningEffectRules + nebula_ion_storm.rules:
## Deterministic Ion Storm lightning strike hitting shields first or chaining across hull parts.
static func tick_ion_storm_lightning(ship: Dictionary, side: String, dt: float, tick: int, force_strike: bool = false) -> Dictionary:
	var out := {"struck": false, "arcs": [], "destroyed": [], "shields_collapsed": []}
	var cfg: Dictionary = get_dll_mechanics().get("nebula_physics", {}).get("ion_storm", {})
	var chance_per_tile := float(cfg.get("lightning_chance_per_tile_per_sec", 0.006))
	var base_dmg := float(cfg.get("sim_strike_damage", 650.0))
	var chain_jumps := int(cfg.get("chain_jumps", 2))
	var chain_falloff := float(cfg.get("chain_falloff", 0.60))
	var chain_range := float(cfg.get("chain_range", 4.5))
	var alive_uids: Array[int] = []
	var tile_count := 0
	for uid_key in ship.get("parts", {}):
		var p: Dictionary = ship.parts[uid_key]
		if float(p.get("hp", 0.0)) > 0.0:
			alive_uids.append(int(uid_key))
			var sz: Vector2i = p.get("size", Vector2i.ONE)
			tile_count += maxi(1, sz.x * sz.y)
	if alive_uids.is_empty():
		return out
	var seed_val: int = absi((tick * 1103515245 + (12345 if side == "player" else 67891)) & 0x7fffffff)
	var roll := float(seed_val % 100000) / 100000.0
	var strike_prob := clampf(float(tile_count) * chance_per_tile * dt, 0.0, 0.25)
	if not force_strike and roll >= strike_prob:
		return out
	out["struck"] = true
	# DoInitialStrikes: prioritize active shields if any are up
	var active_shields: Array[int] = []
	for sid in SHIELD_IDS:
		for suid in ship.get("ids", {}).get(sid, []):
			var sp: Dictionary = ship.parts[suid]
			if float(sp.get("hp", 0.0)) > 0.0 and bool(sp.get("shield_active", false)):
				active_shields.append(int(suid))
	if not active_shields.is_empty():
		var suid: int = active_shields[seed_val % active_shields.size()]
		var sp: Dictionary = ship.parts[suid]
		var scenter := shield_world_center(ship, sp)
		var sky_pt := scenter + Vector2(0.0, -28.0)
		var collapsed := apply_shield_damage(sp, base_dmg * 1.4, 240)
		sp["shield_disrupted"] = maxf(float(sp.get("shield_disrupted", 0.0)), 2.5)
		out.arcs.append({"from": sky_pt, "to": scenter, "side": "ion_storm", "ttl": 0.22})
		if collapsed:
			out.shields_collapsed.append(suid)
		return out
	# Unshielded hull strike + DoChainStrikes hopping to adjacent parts
	var first_uid: int = alive_uids[seed_val % alive_uids.size()]
	var cur_uid := first_uid
	var cur_pos := shield_world_center(ship, ship.parts[cur_uid])
	var sky_from := cur_pos + Vector2(0.0, -28.0)
	var cur_dmg := base_dmg
	var visited := {}
	for hop in range(chain_jumps + 1):
		if not ship.parts.has(cur_uid) or visited.has(cur_uid):
			break
		visited[cur_uid] = true
		var part: Dictionary = ship.parts[cur_uid]
		if float(part.get("hp", 0.0)) <= 0.0:
			break
		var prev_hp := float(part.hp)
		part.hp = maxf(0.0, prev_hp - cur_dmg)
		part["disruptor_drain"] = maxf(float(part.get("disruptor_drain", 0.0)), 2.5)
		if prev_hp > 0.0 and float(part.hp) <= 0.0:
			out.destroyed.append(cur_uid)
		var dest_pos := shield_world_center(ship, part)
		out.arcs.append({"from": sky_from if hop == 0 else cur_pos, "to": dest_pos, "side": "ion_storm", "ttl": 0.22})
		cur_pos = dest_pos
		cur_dmg *= chain_falloff
		# Find closest unvisited alive part within chain_range
		var next_uid := -1
		var best_d := chain_range + 0.01
		for cand_uid in alive_uids:
			if visited.has(cand_uid):
				continue
			var cp: Dictionary = ship.parts[cand_uid]
			if float(cp.get("hp", 0.0)) <= 0.0:
				continue
			var d := cur_pos.distance_to(shield_world_center(ship, cp))
			if d < best_d:
				best_d = d
				next_uid = cand_uid
		if next_uid < 0:
			break
		cur_uid = next_uid
	return out


## Cosmoteer.Ships.Crew.Jobs.SalvageJob.CanAssistWithManipulator:
## Manipulator beams boost combat wreckage salvage credit yield.
static func salvage_multiplier(ship: Dictionary) -> float:
	var cfg: Dictionary = get_dll_mechanics().get("manipulator_salvage", {})
	var per_beam := float(cfg.get("bonus_per_manipulator", 0.35))
	var max_mult := float(cfg.get("max_salvage_mult", 2.0))
	var count := 0
	for uid in ship.get("ids", {}).get(MANIPULATOR_BEAM, []):
		var mp: Dictionary = ship.parts[uid]
		if float(mp.get("hp", 0.0)) > 0.0 and not bool(mp.get("severed", false)):
			count += 1
	return minf(max_mult, 1.0 + float(count) * per_beam)


## Cosmoteer.Simulation.HitEffects.AreaImpulseEffectRules (PushShip / ApplyFalloff):
## Per-part radial explosion impulse applying both linear knockback and true off-center rotational torque.
static func apply_area_impulse(victim: Dictionary, center_world: Vector2, aoe_radius: float, impulse_mag: float) -> void:
	if impulse_mag <= 0.0 or aoe_radius <= 0.1:
		return
	var cfg: Dictionary = get_dll_mechanics().get("area_impulse", {})
	var ship_pos := Vector2(victim.get("position", Vector2.ZERO))
	var lin_scale := float(cfg.get("linear_scale", 0.06))
	var trq_scale := float(cfg.get("torque_scale", 0.04))
	var mass := maxf(10.0, float(victim.get("mass", 40.0)))
	var inertia := maxf(20.0, float(victim.get("inertia", 120.0)))
	var reach := maxf(1.0, aoe_radius * 2.5)
	var total_lin := Vector2.ZERO
	var total_trq := 0.0
	var hit_parts := 0
	var parts_dict: Dictionary = victim.get("parts", {})
	if not parts_dict.is_empty():
		var com := Vector2(victim.get("center_of_mass", Vector2.ZERO))
		var hdg := float(victim.get("heading", 0.0))
		for part in parts_dict.values():
			if float(part.get("hp", 0.0)) <= 0.0:
				continue
			var pcenter: Vector2 = ship_pos + (Vector2(part.cell) + Vector2(part.size) * 0.5 - com).rotated(hdg)
			var delta := pcenter - center_world
			var dist := delta.length()
			if dist > reach:
				continue
			var dir := delta / dist if dist > 0.01 else (ship_pos - center_world).normalized()
			if dir.length_squared() < 1e-6:
				dir = Vector2.RIGHT
			var falloff := clampf(1.0 - dist / reach, 0.15, 1.0)
			total_lin += dir * falloff
			var arm := pcenter - ship_pos
			total_trq += arm.cross(dir * falloff)
			hit_parts += 1
	if hit_parts > 0:
		var inv_n := 1.0 / float(hit_parts)
		var imp_vec := total_lin * inv_n * impulse_mag * lin_scale
		victim["velocity"] = Vector2(victim.get("velocity", Vector2.ZERO)) + (imp_vec / mass).limit_length(5.0)
		var trq_val := total_trq * inv_n * impulse_mag * trq_scale
		victim["angular_velocity"] = float(victim.get("angular_velocity", 0.0)) + clampf(trq_val / inertia, -0.55, 0.55)
	else:
		var delta := ship_pos - center_world
		var dist := delta.length()
		var dir := delta / dist if dist > 0.01 else Vector2.RIGHT
		var falloff := clampf(1.0 - dist / reach, 0.15, 1.0)
		var imp_vec := dir * impulse_mag * falloff * lin_scale
		victim["velocity"] = Vector2(victim.get("velocity", Vector2.ZERO)) + (imp_vec / mass).limit_length(5.0)


## Cosmoteer.Ships.Parts.Ftl.FtlManager (CalculateJumpCostFactor / GetFtlLocalJumpFuelCost):
## Compute ship-wide FTL coverage efficiency from hyperdrive distance ranges and jump fuel cost.
static func ftl_jump_efficiency(ship: Dictionary) -> Dictionary:
	var cfg: Dictionary = get_dll_mechanics().get("hyperdrive_ftl", {})
	var drives_cfg: Dictionary = cfg.get("drives", {})
	var drives: Array[Dictionary] = []
	for hid in HYPERDRIVE_IDS:
		for uid in ship.get("ids", {}).get(hid, []):
			var dp: Dictionary = ship.parts[uid]
			if float(dp.get("hp", 0.0)) <= 0.0 or bool(dp.get("severed", false)):
				continue
			var dspec: Dictionary = drives_cfg.get(hid, {"efficiency": 0.5, "min_range": 5.0, "max_range": 30.0})
			drives.append({
				"center": Vector2(dp.cell) + Vector2(dp.size) * 0.5,
				"eff": float(dspec.get("efficiency", 0.5)),
				"min_r": float(dspec.get("min_range", 5.0)),
				"max_r": float(dspec.get("max_range", 30.0)),
			})
	if drives.is_empty():
		return {"drives": 0, "efficiency": 0.0, "cost_factor": 1.0}
	var total_parts := 0
	var eff_sum := 0.0
	for part in ship.get("parts", {}).values():
		if float(part.get("hp", 0.0)) <= 0.0 or bool(part.get("severed", false)):
			continue
		total_parts += 1
		var pcenter := Vector2(part.cell) + Vector2(part.size) * 0.5
		var best_eff := 0.0
		for d in drives:
			var dist := pcenter.distance_to(Vector2(d.center))
			var min_r := float(d.min_r)
			var max_r := maxf(min_r + 0.1, float(d.max_r))
			var e := 0.0
			if dist <= min_r:
				e = float(d.eff)
			elif dist < max_r:
				e = float(d.eff) * (1.0 - (dist - min_r) / (max_r - min_r))
			best_eff = maxf(best_eff, e)
		eff_sum += best_eff
	var avg_eff := clampf(eff_sum / float(maxi(1, total_parts)), 0.0, 0.80)
	return {
		"drives": drives.size(),
		"efficiency": avg_eff,
		"cost_factor": clampf(1.0 - avg_eff, 0.20, 1.0),
	}


static func ftl_local_jump_fuel_cost(ship: Dictionary, distance: float) -> int:
	var cfg: Dictionary = get_dll_mechanics().get("hyperdrive_ftl", {})
	var base_rate := float(cfg.get("base_fuel_per_mass_per_100m", 0.25))
	var mass := maxf(10.0, float(ship.get("mass", 40.0)))
	var info := ftl_jump_efficiency(ship)
	return maxi(1, roundi(mass * maxf(1.0, distance) / 100.0 * base_rate * float(info.cost_factor)))


## Load reverse-engineered Cosmoteer.dll + .rules gameplay mechanics SSOT.
static func get_dll_mechanics() -> Dictionary:
	if not _dll_mechanics_cache.is_empty():
		return _dll_mechanics_cache
	if FileAccess.file_exists(DLL_MECHANICS_PATH):
		var parsed = JSON.parse_string(FileAccess.get_file_as_string(DLL_MECHANICS_PATH))
		if parsed is Dictionary:
			_dll_mechanics_cache = parsed
			return _dll_mechanics_cache
	return {}


const REA_RECONSTRUCTION_PATH := "res://data/rea_reconstruction.json"
static var _rea_cache: Dictionary = {}


## Load morluto/rea canonical managed-assembly reconstruction manifest (Cosmoteer.dll + HalflingCore.dll).
static func get_rea_reconstruction() -> Dictionary:
	if not _rea_cache.is_empty():
		return _rea_cache
	if FileAccess.file_exists(REA_RECONSTRUCTION_PATH):
		var parsed = JSON.parse_string(FileAccess.get_file_as_string(REA_RECONSTRUCTION_PATH))
		if parsed is Dictionary:
			_rea_cache = parsed
			return _rea_cache
	return {}


## Cosmoteer chaingun.rules + REA-verified Weapon.TryFireSyncStep hyperbolic RateOfFire ramp:
## FireInterval = BaseValue / (1.0 + (max_rate_mult - 1.0) * spin) clamped for 60Hz stability.
static func chaingun_fire_interval(base_interval: float, spin: float, overclocked: bool = false, min_interval: float = 0.05) -> float:
	var cfg: Dictionary = get_rea_reconstruction().get("restored_formulas", {}).get("chaingun_ramp", {})
	var max_mult := float(cfg.get("overclock_max_multiplier" if overclocked else "max_rate_multiplier", 10.5))
	var s := clampf(spin, 0.0, 1.0)
	var rof_divisor := 1.0 + maxf(0.0, max_mult - 1.0) * s
	return maxf(min_interval, base_interval / maxf(1.0, rof_divisor))


## Cosmoteer buffs.rules RailgunShot + REA-verified RailgunProjectile sublinear accelerator stacking:
## 1.0 + coeff * pow(accelerators, exponent) where exponent = 0.8 (normal) or 0.9 (overclocked).
static func railgun_stack_multiplier(accelerators: int, coeff: float = 0.20, overclocked: bool = false) -> float:
	if accelerators <= 0:
		return 1.0
	var cfg: Dictionary = get_rea_reconstruction().get("restored_formulas", {}).get("railgun_stacking", {})
	var exp_val := float(cfg.get("overclock_exponent" if overclocked else "normal_exponent", 0.9 if overclocked else 0.8))
	return 1.0 + coeff * pow(float(accelerators), exp_val)


## Cosmoteer.Bullets.Hits.BulletPenetratingHit: projectile penetration budget.
static func projectile_penetration(kind: String, rail_mult: float = 1.0) -> float:
	var projs: Dictionary = get_dll_mechanics().get("penetration", {}).get("projectiles", {})
	var base := float(projs.get(kind, 0.0))
	if kind == "railgun":
		return base * maxf(1.0, rail_mult)
	return base


## Cosmoteer.Bullets.Hits.BulletPenetratingHit: per-part penetration resistance.
static func part_penetration_resistance(part_id: String) -> float:
	var res: Dictionary = get_dll_mechanics().get("penetration", {}).get("resistance", {})
	if part_id == ION_PRISM:
		return float(res.get("ion_beam_prism", 100.0))
	if part_id.contains("armor"):
		if part_id.contains("wedge") or part_id.contains("tri"):
			return float(get_dll_mechanics().get("armor_emp_and_wedge", {}).get("wedge_penetration_resistance", 5.0))
		return float(res.get("armor", 7.0))
	if is_shield(part_id):
		return float(res.get("shield", 25.0))
	if is_corridor(part_id):
		return float(res.get("corridor", 1.5))
	if part_id.contains("structure"):
		return float(res.get("structure", 1.5))
	return float(res.get("default_part", 2.0))


## Cosmoteer.Ships.Parts.Weapons.BeamEmitter / ion_beam_prism: exact 0.75^k combining curve.
static func combine_ion_beams(strengths: Array) -> float:
	if strengths.is_empty():
		return 0.0
	var factor := float(get_dll_mechanics().get("ion_prism", {}).get("factor_per_beam", 0.75))
	var sorted_s: Array[float] = []
	for s in strengths:
		var val := float(s)
		if val > 0.0:
			sorted_s.append(val)
	sorted_s.sort()
	sorted_s.reverse()
	var total := 0.0
	var mult := 1.0
	for val in sorted_s:
		total += val * mult
		mult *= factor
	return total


## Cosmoteer.Ships.Parts.Resources.ExplosiveResourceDrainSink: reactor meltdown profile.
static func reactor_meltdown_profile(part_id: String) -> Dictionary:
	var rm: Dictionary = get_dll_mechanics().get("reactor_meltdown", {})
	var entry = rm.get(part_id, {})
	return entry if entry is Dictionary else {}


## Cosmoteer.Ships.AI.TargetingModules.AIValueTargeterModule: tactical value score.
static func score_target_part(ship: Dictionary, part: Dictionary, attacker_pos: Vector2) -> float:
	if float(part.get("hp", 0.0)) <= 0.0:
		return -1.0
	var weights: Dictionary = get_dll_mechanics().get("ai_value_targeter", {}).get("weights", {})
	var id := str(part.get("id", ""))
	var base := float(weights.get("default", 20.0))
	if is_bridge(id):
		base = float(weights.get("bridge", 100.0))
	elif is_reactor(id):
		base = float(weights.get("reactor", 88.0))
	elif is_shield(id):
		base = float(weights.get("shield", 76.0))
	elif is_weapon(id):
		base = float(weights.get("weapon", 68.0))
	elif id in FACTORY_IDS:
		base = float(weights.get("factory", 42.0))
	elif id.contains("thruster"):
		base = float(weights.get("thruster", 34.0))
	elif is_corridor(id):
		base = float(weights.get("corridor", 8.0))
	elif id.contains("armor"):
		base = float(weights.get("armor", 6.0))
	var p_world: Vector2 = Vector2(ship.position) + (Vector2(part.cell) + Vector2(part.size) * 0.5 - Vector2(ship.center_of_mass)).rotated(float(ship.heading))
	var dist := p_world.distance_to(attacker_pos)
	var hp_bonus := 1.0 + (1.0 - clampf(float(part.hp) / maxf(1.0, float(part.max_hp)), 0.0, 1.0)) * 0.25
	return base * hp_bonus - dist * 0.15


static func choose_value_target(ship: Dictionary, attacker_pos: Vector2) -> int:
	var best_uid := -1
	var best_score := -INF
	for uid in ship.parts:
		var s := score_target_part(ship, ship.parts[uid], attacker_pos)
		if s > best_score:
			best_score = s
			best_uid = int(uid)
	return best_uid


## Cosmoteer.Ships.ShipPhysics: rigid-body hit/blast knockback impulse transfer.
static func apply_hit_impulse(victim: Dictionary, dir: Vector2, damage: float, scale_key: String = "cannon_scale") -> void:
	if damage <= 0.0 or dir.length_squared() < 1e-6:
		return
	var phys: Dictionary = get_dll_mechanics().get("physics_impulse", {})
	var scale := float(phys.get(scale_key, 0.012))
	var mass := maxf(10.0, float(victim.get("mass", 40.0)))
	var dv := dir.normalized() * clampf(damage * scale / mass, 0.0, 4.5)
	victim["velocity"] = Vector2(victim.get("velocity", Vector2.ZERO)) + dv


## Cosmoteer.Ships.Parts.StructureContiguityManager: sever parts disconnected from all live bridges.
static func refresh_structural_contiguity(ship: Dictionary) -> Array[int]:
	var newly_severed: Array[int] = []
	var queue: Array[Vector2i] = []
	var visited_cells := {}
	var reached_uids := {}
	for bid in BRIDGE_IDS:
		for buid in ship.get("ids", {}).get(bid, []):
			var bpart: Dictionary = ship.parts.get(buid, {})
			if float(bpart.get("hp", 0.0)) <= 0.0:
				continue
			reached_uids[int(buid)] = true
			var bcell: Vector2i = bpart.cell
			var bsize: Vector2i = bpart.size
			for dx in bsize.x:
				for dy in bsize.y:
					var c := bcell + Vector2i(dx, dy)
					if not visited_cells.has(c):
						visited_cells[c] = true
						queue.append(c)
	if reached_uids.is_empty():
		return newly_severed
	var q_idx := 0
	var dirs := [Vector2i.RIGHT, Vector2i.LEFT, Vector2i.DOWN, Vector2i.UP]
	var cells_map: Dictionary = ship.get("cells", {})
	while q_idx < queue.size():
		var cur := queue[q_idx]
		q_idx += 1
		for d: Vector2i in dirs:
			var nxt := cur + d
			if visited_cells.has(nxt):
				continue
			var nuid := int(cells_map.get(nxt, -1))
			if nuid < 0 or not ship.parts.has(nuid):
				continue
			var np: Dictionary = ship.parts[nuid]
			if float(np.get("hp", 0.0)) <= 0.0:
				continue
			visited_cells[nxt] = true
			reached_uids[nuid] = true
			queue.append(nxt)
	for uid_key in ship.parts:
		var uid := int(uid_key)
		var part: Dictionary = ship.parts[uid]
		if float(part.get("hp", 0.0)) <= 0.0:
			part["severed"] = false
			continue
		var is_sev := not reached_uids.has(uid)
		var was_sev := bool(part.get("severed", false))
		part["severed"] = is_sev
		if is_sev and not was_sev:
			part.staffed = 0
			part["shield_active"] = false
			part["ion_active"] = false
			newly_severed.append(uid)
	return newly_severed


## Cosmoteer.Ships.Parts.DirectionalCrewSpeeds: conveyor belt directional speed + fire slowdown.
static func crew_step_speed_factor(part: Dictionary, move_dir: Vector2i) -> float:
	var base := float(part.get("walk_factor", 1.0))
	var dcs: Dictionary = get_dll_mechanics().get("directional_crew_speeds", {})
	if str(part.get("id", "")) == CONVEYOR and move_dir != Vector2i.ZERO:
		var rot := posmod(int(part.get("rotation", 0)), 4)
		var fwd := Vector2i.UP
		match rot:
			1: fwd = Vector2i.RIGHT
			2: fwd = Vector2i.DOWN
			3: fwd = Vector2i.LEFT
		var dot := move_dir.x * fwd.x + move_dir.y * fwd.y
		if dot > 0:
			base = float(dcs.get("conveyor_forward", 2.0))
		elif dot < 0:
			base = float(dcs.get("conveyor_backward", 0.25))
		else:
			base = float(dcs.get("conveyor_sideways", 0.75))
	var fire_lvl := clampf(float(part.get("fire", 0.0)), 0.0, 1.0)
	if fire_lvl > 0.05:
		var fire_min := float(dcs.get("fire_speed_min", 0.2))
		base *= lerpf(1.0, fire_min, fire_lvl)
	var scorch_t := float(part.get("scorched", 0.0))
	if scorch_t > 0.0:
		var sc_min := float(get_dll_mechanics().get("heat_diffusion", {}).get("scorched_crew_speed_min", 0.5))
		base *= lerpf(1.0, sc_min, clampf(scorch_t / 6.0, 0.0, 1.0))
	return maxf(0.1, base)


## Cosmoteer.Ships.Buffs.BuffManager: real engine_room (+50%) adjacency thrust buff.
static func thruster_engine_room_buff(ship: Dictionary, thruster: Dictionary) -> float:
	var er_uids: Array = ship.get("ids", {}).get(ENGINE_ROOM_REAL, [])
	if er_uids.is_empty() or float(thruster.get("hp", 0.0)) <= 0.0 or bool(thruster.get("severed", false)):
		return 1.0
	var bonus := float(get_dll_mechanics().get("engine_room_buff", {}).get("thrust_bonus", 0.5))
	var tcell: Vector2i = thruster.cell
	var tsize: Vector2i = thruster.size
	var cells_map: Dictionary = ship.get("cells", {})
	for x in range(tcell.x - 1, tcell.x + tsize.x + 1):
		for y in range(tcell.y - 1, tcell.y + tsize.y + 1):
			var in_x := x >= tcell.x and x < tcell.x + tsize.x
			var in_y := y >= tcell.y and y < tcell.y + tsize.y
			if (in_x and in_y) or ((not in_x) and (not in_y)):
				continue
			var nuid := int(cells_map.get(Vector2i(x, y), -1))
			if nuid >= 0 and ship.parts.has(nuid):
				var np: Dictionary = ship.parts[nuid]
				if str(np.id) == ENGINE_ROOM_REAL and float(np.hp) > 0.0 and not bool(np.get("severed", false)) and int(np.get("energy", 0)) > 0:
					return 1.0 + bonus
	return 1.0


## Cosmoteer.Ships.Parts.Weapons.BulletEmitter: Newtonian recoil linear impulse & torque on firing.
static func apply_weapon_recoil(ship: Dictionary, muzzle_world: Vector2, fire_dir: Vector2, kind: String, scale_mult: float = 1.0) -> void:
	var rec: Dictionary = get_dll_mechanics().get("weapon_recoil", {})
	var mag := float(rec.get(kind, 0.0)) * maxf(1.0, scale_mult)
	if mag <= 0.0 or fire_dir.length_squared() < 1e-6:
		return
	var impulse_vec := -fire_dir.normalized() * mag * float(rec.get("impulse_scale", 0.08))
	var mass := maxf(10.0, float(ship.get("mass", 40.0)))
	var inertia := maxf(20.0, float(ship.get("inertia", 120.0)))
	ship["velocity"] = Vector2(ship.get("velocity", Vector2.ZERO)) + (impulse_vec / mass).limit_length(3.5)
	var arm := muzzle_world - Vector2(ship.get("position", Vector2.ZERO))
	ship["angular_velocity"] = float(ship.get("angular_velocity", 0.0)) + clampf(arm.cross(impulse_vec) / inertia, -0.45, 0.45)


## Cosmoteer.Ships.Parts.Resources.ResourceDistributor: capacitors auto-distribute stored power to adjacent rooms.
static func tick_capacitor_distribution(ship: Dictionary, dt: float) -> int:
	var cap_uids: Array = ship.get("ids", {}).get(CAPACITOR, [])
	if cap_uids.is_empty():
		return 0
	var cfg: Dictionary = get_dll_mechanics().get("resource_distributor", {})
	var cap_oc := float(get_dll_mechanics().get("utility_and_power_overclock", {}).get("capacitor_capacity_factor", 3.0)) if bool(ship.get("overclock", false)) else 1.0
	var max_transfer := maxi(1, roundi(float(cfg.get("capacitor_share_per_sec", 600.0)) * cap_oc * dt))
	var min_ratio := float(cfg.get("min_reserve_ratio", 0.15))
	var cells_map: Dictionary = ship.get("cells", {})
	var transferred_total := 0
	for cuid in cap_uids:
		var cap: Dictionary = ship.parts[cuid]
		if float(cap.hp) <= 0.0 or bool(cap.get("severed", false)):
			continue
		var reserve := roundi(float(cap.get("capacity", 0)) * min_ratio)
		var avail := maxi(0, int(cap.get("energy", 0)) - reserve)
		if avail <= 0:
			continue
		var cc: Vector2i = cap.cell
		var cs: Vector2i = cap.size
		var seen := {}
		var targets: Array[Dictionary] = []
		for x in range(cc.x - 1, cc.x + cs.x + 1):
			for y in range(cc.y - 1, cc.y + cs.y + 1):
				var in_x := x >= cc.x and x < cc.x + cs.x
				var in_y := y >= cc.y and y < cc.y + cs.y
				if (in_x and in_y) or ((not in_x) and (not in_y)):
					continue
				var nuid := int(cells_map.get(Vector2i(x, y), -1))
				if nuid >= 0 and nuid != int(cuid) and not seen.has(nuid) and ship.parts.has(nuid):
					seen[nuid] = true
					var np: Dictionary = ship.parts[nuid]
					if float(np.hp) > 0.0 and not bool(np.get("severed", false)) and not is_reactor(np.id) and str(np.id) != CAPACITOR:
						var room := int(np.get("capacity", 0)) - int(np.get("energy", 0))
						if room > 0:
							targets.append(np)
		if targets.is_empty():
			continue
		var per_target := maxi(1, mini(avail, max_transfer) / targets.size())
		for np in targets:
			var room := int(np.get("capacity", 0)) - int(np.get("energy", 0))
			var give := mini(mini(avail, per_target), room)
			if give > 0:
				cap.energy = int(cap.energy) - give
				np.energy = int(np.energy) + give
				avail -= give
				transferred_total += give
	return transferred_total


## Cosmoteer.Ships.Parts.Weapons.Weapon.GetAIFirepowerRating: tactical combat rating.
static func ship_firepower_rating(ship: Dictionary) -> float:
	var total := 0.0
	for part in ship.get("parts", {}).values():
		if float(part.get("hp", 0.0)) <= 0.0 or bool(part.get("severed", false)):
			continue
		var id := str(part.get("id", ""))
		var st: Dictionary = part.get("stats", {})
		if is_weapon(id):
			if st.has("beam_dps"):
				total += float(st.beam_dps) * 0.45
			elif float(st.get("fire_interval", 0.0)) > 0.0:
				total += (float(st.get("damage", 0.0)) / float(st.fire_interval)) * 0.45
		elif is_shield(id):
			total += float(part.get("shield_max_hp", 0.0)) * 0.06
	return total


## Cosmoteer.Ships.Networks.PartSubnetwork`2: connected thermal pipe subnetwork summary.
const THERMAL_NET_IDS := [
	HEAT_PIPE, HEAT_PIPE_CROSS, HEAT_PIPE_STRUCT, HEAT_EXCHANGER,
	THERMAL_BATTERY, RADIATOR, THERMAL_AMP_PUMP, THERMAL_DIL_PUMP,
	ENGINE_ROOM_REAL, "cosmoteer.lab_engine_room", RESONANCE_LANCE,
]

static func thermal_subnetwork_summary(ship: Dictionary) -> Dictionary:
	var cells_map: Dictionary = ship.get("cells", {})
	var visited := {}
	var subnetworks := 0
	var connected_pipes := 0
	var amp_pumps := 0
	var dil_pumps := 0
	var cooling_mult := 1.0
	var cfg: Dictionary = get_dll_mechanics().get("thermal_subnetwork", {})
	for uid_key in ship.get("parts", {}):
		var uid := int(uid_key)
		if visited.has(uid):
			continue
		var part: Dictionary = ship.parts[uid]
		if float(part.get("hp", 0.0)) <= 0.0 or bool(part.get("severed", false)) or not (str(part.id) in THERMAL_NET_IDS):
			continue
		subnetworks += 1
		var queue: Array[int] = [uid]
		visited[uid] = true
		var net_nodes: Array[int] = []
		var q_i := 0
		while q_i < queue.size():
			var cur_uid := queue[q_i]
			q_i += 1
			net_nodes.append(cur_uid)
			var cp: Dictionary = ship.parts[cur_uid]
			var pc: Vector2i = cp.cell
			var ps: Vector2i = cp.size
			for x in range(pc.x - 1, pc.x + ps.x + 1):
				for y in range(pc.y - 1, pc.y + ps.y + 1):
					var in_x := x >= pc.x and x < pc.x + ps.x
					var in_y := y >= pc.y and y < pc.y + ps.y
					if (in_x and in_y) or ((not in_x) and (not in_y)):
						continue
					var nuid := int(cells_map.get(Vector2i(x, y), -1))
					if nuid >= 0 and not visited.has(nuid) and ship.parts.has(nuid):
						var np: Dictionary = ship.parts[nuid]
						if float(np.get("hp", 0.0)) > 0.0 and not bool(np.get("severed", false)) and str(np.id) in THERMAL_NET_IDS:
							visited[nuid] = true
							queue.append(nuid)
		var has_sink := false
		var has_pipe := false
		for nuid in net_nodes:
			var nid := str(ship.parts[nuid].id)
			if nid in [HEAT_PIPE, HEAT_PIPE_CROSS, HEAT_PIPE_STRUCT]:
				has_pipe = true
				connected_pipes += 1
			elif nid in [RADIATOR, HEAT_EXCHANGER, THERMAL_BATTERY]:
				has_sink = true
			elif nid == THERMAL_AMP_PUMP:
				amp_pumps += 1
			elif nid == THERMAL_DIL_PUMP:
				dil_pumps += 1
		if has_pipe and has_sink:
			cooling_mult = maxf(cooling_mult, float(cfg.get("pipe_cooling_bonus", 1.25)))
	return {
		"subnetworks": subnetworks,
		"connected_pipes": connected_pipes,
		"amp_pumps": amp_pumps,
		"dil_pumps": dil_pumps,
		"cooling_mult": cooling_mult,
		"amp_mult": 1.0 + float(amp_pumps) * float(cfg.get("amp_pump_bonus", 0.25)),
		"capacity_mult": 1.0 + float(dil_pumps) * float(cfg.get("dilation_pump_capacity_bonus", 0.30)),
	}


## Cosmoteer.Ships.AI.StrategyModules.AIFleeFromEnemiesModule: decide whether AI ship should evade/flee.
static func should_ai_flee(ship: Dictionary) -> bool:
	var cfg: Dictionary = get_dll_mechanics().get("ai_flee", {})
	var alive_weapons := 0
	var bridge_hp := 0.0
	var bridge_max := 0.0
	for part in ship.get("parts", {}).values():
		if float(part.get("hp", 0.0)) <= 0.0 or bool(part.get("severed", false)):
			continue
		var id := str(part.id)
		if is_weapon(id):
			alive_weapons += 1
		elif is_bridge(id):
			bridge_hp += float(part.hp)
			bridge_max += float(part.max_hp)
	if bool(cfg.get("flee_when_disarmed", true)) and alive_weapons == 0:
		return true
	if bridge_max > 0.0 and (bridge_hp / bridge_max) < float(cfg.get("critical_bridge_ratio", 0.25)) and alive_weapons <= 1:
		return true
	return false


## Cosmoteer.Ships.AI.StrategyModules.AISelfRepairModule + SpaceCrew.UpdateCrewBeam:
## Airlock-equipped ships with surviving crew gradually patch light hull damage.
static func tick_crew_self_repair(ship: Dictionary, dt: float) -> float:
	if not bool(ship.get("command", false)):
		return 0.0
	var airlocks := 0
	for auid in ship.get("ids", {}).get(AIRLOCK, []):
		var ap: Dictionary = ship.parts[auid]
		if float(ap.hp) > 0.0 and not bool(ap.get("severed", false)):
			airlocks += 1
	if airlocks <= 0:
		return 0.0
	var alive_crew := 0
	for c in ship.get("crew", []):
		if c.get("alive", false):
			alive_crew += 1
	if alive_crew <= 0:
		return 0.0
	var cfg: Dictionary = get_dll_mechanics().get("crew_self_repair", {})
	var rate := minf(float(cfg.get("max_repair_per_sec", 180.0)), float(airlocks) * float(cfg.get("base_repair_per_sec_per_airlock", 45.0)))
	var worst_uid := -1
	var worst_ratio := 0.999
	for uid_key in ship.parts:
		var p: Dictionary = ship.parts[uid_key]
		if float(p.hp) <= 0.0 or bool(p.get("severed", false)) or float(p.get("fire", 0.0)) > 0.05:
			continue
		var ratio := float(p.hp) / maxf(1.0, float(p.max_hp))
		if ratio < worst_ratio:
			worst_ratio = ratio
			worst_uid = int(uid_key)
	if worst_uid < 0:
		return 0.0
	var target_p: Dictionary = ship.parts[worst_uid]
	var before := float(target_p.hp)
	target_p.hp = minf(float(target_p.max_hp), before + rate * dt)
	return float(target_p.hp) - before


## Cosmoteer.Simulation.HitEffects.KillCrewEffect: intense room fire hazards crew unless protected.
static func is_crew_protected_in_part(part: Dictionary) -> bool:
	var cfg: Dictionary = get_dll_mechanics().get("kill_crew_effect", {})
	var id := str(part.get("id", ""))
	if bool(cfg.get("bridge_crew_protected", true)) and is_bridge(id):
		return true
	return id.contains("armor")


## Cosmoteer.Ships.Statuses.Subhandlers.StatusDiffuser: diffuse cell heat between adjacent modules.
static func diffuse_cell_heat(ship: Dictionary, dt: float) -> float:
	var cfg: Dictionary = get_dll_mechanics().get("heat_diffusion", {})
	var rate := clampf(float(cfg.get("speed_factor", 0.01)) * dt * 60.0, 0.0, 0.25)
	var thresh := float(cfg.get("min_delta_threshold", 0.1))
	var cells_map: Dictionary = ship.get("cells", {})
	var deltas: Dictionary = {}
	var moved := 0.0
	for uid_key in ship.get("parts", {}):
		var uid := int(uid_key)
		var p: Dictionary = ship.parts[uid]
		if float(p.get("hp", 0.0)) <= 0.0 or bool(p.get("severed", false)):
			continue
		var h_a := float(p.get("heat", 0.0))
		if h_a <= thresh:
			continue
		var pc: Vector2i = p.cell
		var ps: Vector2i = p.size
		var seen := {}
		for x in range(pc.x - 1, pc.x + ps.x + 1):
			for y in range(pc.y - 1, pc.y + ps.y + 1):
				var in_x := x >= pc.x and x < pc.x + ps.x
				var in_y := y >= pc.y and y < pc.y + ps.y
				if (in_x and in_y) or ((not in_x) and (not in_y)):
					continue
				var nuid := int(cells_map.get(Vector2i(x, y), -1))
				if nuid >= 0 and nuid != uid and not seen.has(nuid) and ship.parts.has(nuid):
					seen[nuid] = true
					var np: Dictionary = ship.parts[nuid]
					if float(np.get("hp", 0.0)) <= 0.0 or bool(np.get("severed", false)):
						continue
					var diff := h_a - float(np.get("heat", 0.0))
					if diff >= thresh:
						var flow := diff * rate
						deltas[uid] = float(deltas.get(uid, 0.0)) - flow
						deltas[nuid] = float(deltas.get(nuid, 0.0)) + flow
						moved += flow
	for duid in deltas:
		var dp: Dictionary = ship.parts[duid]
		dp["heat"] = maxf(0.0, float(dp.get("heat", 0.0)) + float(deltas[duid]))
	return moved


## Cosmoteer.Ships.Commands.AttackCommand.EstimateFirepowerTowards: DPS brought to bear along local angle.
static func estimate_firepower_towards(ship: Dictionary, local_angle: float) -> float:
	var total := 0.0
	for part in ship.get("parts", {}).values():
		if float(part.get("hp", 0.0)) <= 0.0 or bool(part.get("severed", false)):
			continue
		var id := str(part.get("id", ""))
		if not is_weapon(id):
			continue
		var st: Dictionary = part.get("stats", {})
		var rest := float(part.get("rest_angle", deg_to_rad(float(st.get("turret_rotation_deg", -90.0))) + float(int(part.get("rotation", 0))) * PI * 0.5))
		var half_arc := deg_to_rad(float(st.get("firing_arc_deg", st.get("fire_arc_deg", 90.0)))) * 0.5
		var diff := absf(wrapf(local_angle - rest, -PI, PI))
		if diff <= half_arc + 0.01 or bool(st.get("homing", false)):
			var align_weight := 0.75 + 0.25 * cos(diff)
			if st.has("beam_dps"):
				total += float(st.beam_dps) * align_weight
			elif float(st.get("fire_interval", 0.0)) > 0.0:
				total += (float(st.get("damage", 0.0)) / float(st.fire_interval)) * align_weight
	return total


## Cosmoteer.Ships.Commands.AttackCommand.SetBestAttackRotation: pick local angle with highest firepower.
static func best_attack_rotation(ship: Dictionary) -> float:
	var best_ang := 0.0
	var best_fp := -1.0
	var samples: Array = get_dll_mechanics().get("attack_command", {}).get("sample_headings_deg", [0.0, 90.0, 180.0, 270.0])
	for deg_val in samples:
		var ang := deg_to_rad(float(deg_val))
		var fp := estimate_firepower_towards(ship, ang)
		if fp > best_fp:
			best_fp = fp
			best_ang = ang
	return best_ang


## Cosmoteer.Modes.Career: exact reputation reward & shop cost factors from career.rules.
static func reputation_economy_factors(rep: int) -> Dictionary:
	var tiers: Array = get_dll_mechanics().get("career_economy", {}).get("reputation_tiers", [])
	var chosen := {"min_rep": -99, "label": "중립", "reward_factor": 1.0, "buy_factor": 1.0}
	for t in tiers:
		if rep >= int(t.get("min_rep", -1000000)):
			chosen = t
	return chosen


static func fame_reward_multiplier(fame: int) -> float:
	var mults: Array = get_dll_mechanics().get("career_economy", {}).get("fame_multipliers", [1.0, 1.25, 1.5, 2.0])
	if mults.is_empty():
		return 1.0
	var idx := clampi(fame / 50, 0, mults.size() - 1)
	return float(mults[idx])


## Cosmoteer.Modes.Career.CareerSimModeManager.GetSurrenderForPrice: surrender tribute cost.
static func surrender_bribe_cost(player_fp: float, enemy_fp: float, enemy_cost: float) -> int:
	var cfg: Dictionary = get_dll_mechanics().get("career_economy", {})
	var base := float(cfg.get("surrender_base_cost", 4000.0))
	var fp_exp := float(cfg.get("surrender_firepower_exp", 0.6))
	var cost_exp := float(cfg.get("surrender_cost_exp", 0.4))
	var fp_ratio := clampf(enemy_fp / maxf(1.0, player_fp), 0.25, 4.0)
	var raw := base * pow(fp_ratio, fp_exp) * pow(maxf(1.0, enemy_cost / 10000.0), cost_exp)
	return maxi(1000, roundi(raw / 100.0) * 100)


## Cosmoteer.Ships.Parts.Commands.CommandProvider/CommandConsumer: Command Points budget & efficiency.
static func command_points_summary(parts_list: Array) -> Dictionary:
	var cfg: Dictionary = get_dll_mechanics().get("command_points", {})
	var provs: Dictionary = cfg.get("providers", {})
	var costs: Dictionary = cfg.get("costs", {})
	var provided := 0.0
	var consumed := 0.0
	for part in parts_list:
		if not (part is Dictionary):
			continue
		if part.has("hp") and (float(part.get("hp", 0.0)) <= 0.0 or bool(part.get("severed", false))):
			continue
		var id := str(part.get("id", ""))
		if provs.has(id):
			provided += float(provs[id])
			continue
		if is_bridge(id):
			provided += 50.0
			continue
		if is_corridor(id) or id.contains("armor") or id.contains("structure") or id.contains("storage_"):
			continue
		if id in [CANNON_DECK, CANNON_LARGE, RAILGUN_LAUNCHER, FLAK_CANNON, ION_BEAM, RESONANCE_LANCE]:
			consumed += float(costs.get("weapon_capital", 12.0))
		elif is_weapon(id):
			consumed += float(costs.get("weapon_standard", 4.0))
		elif is_shield(id):
			consumed += float(costs.get("shield", 6.0))
		elif is_reactor(id):
			consumed += float(costs.get("reactor", 5.0))
		elif id.contains("thruster"):
			consumed += float(costs.get("thruster", 2.0))
		else:
			consumed += float(costs.get("utility", 3.0))
	var eff := 1.0 if consumed <= 0.0 else (clampf(provided / consumed, 0.0, 1.0) if provided > 0.0 else 0.0)
	return {
		"provided": roundi(provided),
		"consumed": roundi(consumed),
		"efficiency": eff,
		"overloaded": consumed > provided,
	}


## Cosmoteer.Bullets.Physics.BulletAcceleration: missile launch acceleration curve.
static func missile_acceleration(kind: String) -> float:
	var cfg: Dictionary = get_dll_mechanics().get("bullet_acceleration", {})
	return float(cfg.get(kind, 0.0))


static func missile_launch_speed_factor() -> float:
	var cfg: Dictionary = get_dll_mechanics().get("bullet_acceleration", {})
	return float(cfg.get("launch_speed_factor", 0.45))


static func prepare_part(part: Dictionary) -> void:
	part["fire"] = 0.0
	if is_shield(part.id):
		part["shield_max_hp"] = float(part.stats.get("shield_max_hp", 6000.0))
		part["shield_hp"] = 0.0
		part["shield_active"] = false
		part["shield_reboot"] = 0.0
		part["shield_flash"] = 0.0
		part["shield_radius"] = float(part.stats.get("shield_radius", 7.5))
		part["shield_arc_rad"] = deg_to_rad(float(part.stats.get("shield_arc_deg", 110.0)))
	elif part.id == POINT_DEFENSE:
		part["pd_cooldown"] = 0.0
		part["pd_intercepts"] = 0
	elif part.id == FLAK_CANNON:
		part["flak_cooldown"] = 0.0
		part["flak_intercepts"] = 0
	elif part.id == CHAINGUN:
		part["chaingun_spin"] = 0.0
		part["chaingun_mag_count"] = 0
	elif part.id == RAILGUN_LAUNCHER:
		part["rail_accel_count"] = 0
		part["rail_has_loader"] = false
		part["rail_damage_mult"] = 1.0
		part["rail_range_mult"] = 1.0
		part["rail_speed_mult"] = 1.0
		part["rail_reload_mult"] = 1.0
	elif part.id in BEAM_WEAPON_IDS:
		part["ion_active"] = false
		part["ion_power_accum"] = 0.0


## Cosmoteer.Ships.Buffs.BuffManager (chaingun_magazine.rules `ChainsFromBuffType = ChaingunMagConnection`):
## Traverses contiguous belts of Chaingun Magazines chained behind each Chaingun.
static func refresh_chainguns(ship: Dictionary) -> void:
	var cfg: Dictionary = get_dll_mechanics().get("chaingun_magazine_chain", {})
	var cap_per_mag: int = int(cfg.get("capacity_per_magazine", 4000))
	var max_mags: int = maxi(1, int(cfg.get("max_chained_magazines", 16)))
	var cells_map: Dictionary = ship.get("cells", {})
	for uid in ship.ids.get(CHAINGUN, []):
		var gun: Dictionary = ship.parts[uid]
		var mags := 0
		if float(gun.hp) > 0.0:
			var visited := {int(uid): true}
			var queue: Array[int] = [int(uid)]
			var q_idx := 0
			while q_idx < queue.size() and mags < max_mags:
				var cur_uid: int = queue[q_idx]
				q_idx += 1
				var cp: Dictionary = ship.parts[cur_uid]
				var pc: Vector2i = cp.cell
				var ps: Vector2i = cp.size
				for x in range(pc.x - 1, pc.x + ps.x + 1):
					for y in range(pc.y - 1, pc.y + ps.y + 1):
						var inside_x: bool = x >= pc.x and x < pc.x + ps.x
						var inside_y: bool = y >= pc.y and y < pc.y + ps.y
						if (inside_x and inside_y) or ((not inside_x) and (not inside_y)):
							continue
						var nuid: int = int(cells_map.get(Vector2i(x, y), -1))
						if nuid >= 0 and not visited.has(nuid) and ship.parts.has(nuid):
							var np: Dictionary = ship.parts[nuid]
							if str(np.id) == CHAINGUN_MAG and float(np.hp) > 0.0 and not bool(np.get("severed", false)):
								visited[nuid] = true
								mags += 1
								queue.append(nuid)
								if mags >= max_mags:
									break
					if mags >= max_mags:
						break
		gun["chaingun_mag_count"] = mags
		var base_cap := int(gun.stats.get("battery_capacity", 6000))
		gun["capacity"] = base_cap + mags * cap_per_mag


## Scan modular railgun chains: flush accelerators & loader directly behind each railgun_launcher.
static func refresh_railguns(ship: Dictionary) -> void:
	for uid in ship.ids.get(RAILGUN_LAUNCHER, []):
		var launcher: Dictionary = ship.parts[uid]
		var accel := 0
		var has_loader := false
		if launcher.hp > 0.0:
			var rot: int = int(launcher.rotation)
			var back_dir := Vector2i.DOWN
			match rot:
				0: back_dir = Vector2i.DOWN
				1: back_dir = Vector2i.LEFT
				2: back_dir = Vector2i.UP
				3: back_dir = Vector2i.RIGHT
			var cur: Dictionary = launcher
			var visited := {uid: true}
			for _depth in 8:
				var probe_cell: Vector2i = cur.cell
				if back_dir == Vector2i.DOWN:
					probe_cell = Vector2i(cur.cell.x, cur.cell.y + cur.size.y)
				elif back_dir == Vector2i.UP:
					probe_cell = Vector2i(cur.cell.x, cur.cell.y - 1)
				elif back_dir == Vector2i.LEFT:
					probe_cell = Vector2i(cur.cell.x - 1, cur.cell.y)
				elif back_dir == Vector2i.RIGHT:
					probe_cell = Vector2i(cur.cell.x + cur.size.x, cur.cell.y)
				var next_uid: int = int(ship.cells.get(probe_cell, -1))
				if next_uid < 0 or visited.has(next_uid) or not ship.parts.has(next_uid):
					break
				var next_part: Dictionary = ship.parts[next_uid]
				if next_part.hp <= 0.0 or int(next_part.rotation) != rot:
					break
				# Must be flush-aligned along perpendicular axis
				var aligned: bool = (next_part.cell.x == cur.cell.x) if (rot % 2 == 0) else (next_part.cell.y == cur.cell.y)
				if not aligned:
					break
				visited[next_uid] = true
				if next_part.id == RAILGUN_ACCEL:
					accel += 1
					cur = next_part
				elif next_part.id == RAILGUN_LOADER:
					has_loader = true
					break
				else:
					break
		var is_oc := bool(ship.get("overclock", false))
		launcher.rail_accel_count = accel
		launcher.rail_has_loader = has_loader
		launcher.rail_damage_mult = railgun_stack_multiplier(accel, 0.25, is_oc)
		launcher.rail_range_mult = railgun_stack_multiplier(accel, 0.20, is_oc)
		launcher.rail_speed_mult = railgun_stack_multiplier(accel, 0.20, is_oc)
		launcher.rail_reload_mult = 0.72 if has_loader else 1.0


static func activate_initial_shields(ship: Dictionary) -> void:
	for sid in SHIELD_IDS:
		for uid in ship.ids.get(sid, []):
			var part: Dictionary = ship.parts[uid]
			if part.hp > 0 and part.energy > 0:
				var max_hp: float = part.shield_max_hp
				var energy_ratio := clampf(float(part.energy) / maxf(1.0, float(part.capacity)), 0.0, 1.0)
				part.shield_hp = max_hp * maxf(0.5, energy_ratio)
				part.shield_active = part.shield_hp > 0.0
				part.shield_reboot = 0.0


static func tick_shields(ship: Dictionary, dt: float) -> void:
	var oc_rad_mult := float(get_dll_mechanics().get("shield_overclock", {}).get("arc_radius_factor", 1.5)) if bool(ship.get("overclock", false)) else 1.0
	for sid in SHIELD_IDS:
		for uid in ship.ids.get(sid, []):
			var part: Dictionary = ship.parts[uid]
			var base_r := float(part.stats.get("shield_radius", 7.5))
			part["shield_radius"] = base_r * oc_rad_mult
			if part.shield_flash > 0.0:
				part.shield_flash = maxf(0.0, part.shield_flash - dt * 3.5)
			if part.hp <= 0.0 or bool(part.get("severed", false)) or not ship.command:
				part.shield_active = false
				part.shield_hp = 0.0
				continue
			if part.shield_reboot > 0.0:
				part.shield_reboot = maxf(0.0, part.shield_reboot - dt)
				part.shield_active = false
				continue
			var s_disrupt := float(part.get("shield_disrupted", 0.0))
			if s_disrupt > 0.0:
				part["shield_disrupted"] = maxf(0.0, s_disrupt - dt)
				var bleed := float(get_dll_mechanics().get("shield_status_application", {}).get("status_drain_dps", 160.0)) * dt
				if float(part.shield_hp) > 0.0:
					part.shield_hp = maxf(0.0, float(part.shield_hp) - bleed)
					part.shield_flash = maxf(float(part.shield_flash), 0.35)
			if part.energy <= 0:
				if part.shield_hp <= 0.0:
					part.shield_active = false
				continue
			part.clock += 1
			var drain_ticks := maxi(1, roundi(float(part.stats.get("drain_interval", 1.0)) * 60.0))
			if part.clock >= drain_ticks:
				part.clock = 0
				var drain_qty := int(part.stats.get("drain_quantity", 120))
				part.energy = maxi(0, part.energy - drain_qty)
			if part.shield_hp < part.shield_max_hp and part.energy > 0:
				var rate := float(part.stats.get("recharge_rate", 900.0))
				var power_per_hp := float(part.stats.get("power_per_hp", 0.5))
				var needed := minf(rate * dt, part.shield_max_hp - part.shield_hp)
				var affordable := float(part.energy) / maxf(0.01, power_per_hp)
				var restored := minf(needed, affordable)
				if restored > 0.0:
					part.shield_hp = minf(part.shield_max_hp, part.shield_hp + restored)
					part.energy = maxi(0, part.energy - roundi(restored * power_per_hp))
			part.shield_active = part.shield_hp > 0.0


static func shield_world_center(ship: Dictionary, part: Dictionary) -> Vector2:
	var local: Vector2 = part.get("mount_local", Vector2(part.cell) + Vector2(part.size) * 0.5)
	return Vector2(ship.position) + (local - Vector2(ship.center_of_mass)).rotated(ship.heading)


static func shield_world_facing(ship: Dictionary, part: Dictionary) -> float:
	return float(ship.heading) + float(part.get("rest_angle", 0.0))


## Cosmoteer.Ships.Parts.Defenses.ArcShield.GetBlockedArc / CheckBlocked:
## Large Shield Generators (BlockedByOperationalParts = true) cannot project their shield perimeter
## through friendly operational modules located at the perimeter radius, whereas Small Shields can.
static func is_shield_perimeter_blocked(ship: Dictionary, shield_part: Dictionary, hit_world_pos: Vector2) -> bool:
	var cfg: Dictionary = get_dll_mechanics().get("arc_shield_obstruction", {})
	var pid := str(shield_part.get("id", ""))
	var check_blocked: bool = bool(cfg.get("large_blocked_by_parts", true)) if pid == SHIELD_LARGE else bool(cfg.get("small_blocked_by_parts", false))
	if not check_blocked:
		return false
	var band := float(cfg.get("perimeter_band_half_width", 0.85))
	var ship_pos := Vector2(ship.get("position", Vector2.ZERO))
	var com := Vector2(ship.get("center_of_mass", Vector2.ZERO))
	var heading := float(ship.get("heading", 0.0))
	var local_grid := (hit_world_pos - ship_pos).rotated(-heading) + com
	var suid := int(shield_part.get("uid", -1))
	for p_var in ship.get("parts", {}).values():
		var p: Dictionary = p_var
		if int(p.get("uid", -2)) == suid or float(p.get("hp", 0.0)) <= 0.0 or bool(p.get("severed", false)):
			continue
		if str(p.get("health_type", "Operational")) == "Structural":
			continue
		var rect := Rect2(Vector2(p.cell) - Vector2(band, band), Vector2(p.size) + Vector2(band * 2.0, band * 2.0))
		if rect.has_point(local_grid):
			return true
	return false


static func intercept_shield(victim: Dictionary, a: Vector2, b: Vector2, bypass_shields: bool = false) -> Dictionary:
	var best := {}
	if bypass_shields:
		return best
	var best_t := INF
	var seg := b - a
	var seg_len_sq := seg.length_squared()
	if seg_len_sq <= 1e-9:
		return best
	for sid in SHIELD_IDS:
		for uid in victim.ids.get(sid, []):
			var part: Dictionary = victim.parts[uid]
			if part.hp <= 0.0 or not part.get("shield_active", false) or part.get("shield_hp", 0.0) <= 0.0:
				continue
			var center := shield_world_center(victim, part)
			var r: float = part.shield_radius
			var half_arc: float = part.shield_arc_rad * 0.5
			var facing := shield_world_facing(victim, part)
			var f := a - center
			var qa := seg_len_sq
			var qb := 2.0 * f.dot(seg)
			var qc := f.length_squared() - r * r
			var disc := qb * qb - 4.0 * qa * qc
			if disc < 0.0:
				continue
			var sqrt_d := sqrt(disc)
			for t_cand_raw in [(-qb - sqrt_d) / (2.0 * qa), (-qb + sqrt_d) / (2.0 * qa)]:
				var t_cand: float = float(t_cand_raw)
				if t_cand < 0.0 or t_cand > 1.0 or t_cand >= best_t:
					continue
				var hit_pos: Vector2 = a + seg * t_cand
				var angle_to_hit: float = (hit_pos - center).angle()
				if absf(wrapf(angle_to_hit - facing, -PI, PI)) <= half_arc:
					if is_shield_perimeter_blocked(victim, part, hit_pos):
						continue
					best_t = t_cand
					best = {"uid": uid, "pos": hit_pos}
	return best


static func apply_shield_damage(part: Dictionary, dmg: float, energy_drain: int = 0) -> bool:
	part.shield_hp = maxf(0.0, float(part.shield_hp) - dmg)
	if energy_drain > 0:
		part.energy = maxi(0, int(part.energy) - energy_drain)
	part.shield_flash = 1.0
	if part.shield_hp <= 0.0:
		part.shield_active = false
		part.shield_reboot = float(part.stats.get("reboot_delay", 2.5))
		return true
	return false


## Continuous Ion Beam trace with optional friendly Ion Prism combining (0.75^i diminishing returns).
static func tick_ion_beams(ship: Dictionary, other: Dictionary, side: String, target: int, dt: float) -> Array[Dictionary]:
	var beams: Array[Dictionary] = []
	var prism_inputs: Dictionary = {}  # prism_uid -> Array of {"dps", "sdps", "ignite", "source_uid"}
	var prisms: Array = ship.ids.get(ION_PRISM, [])
	for uid in ship.ids.get(ION_BEAM, []):
		var emitter: Dictionary = ship.parts[uid]
		emitter.ion_active = false
		var need_crew := int(emitter.stats.get("crew_required", 2))
		if emitter.hp <= 0.0 or emitter.staffed < need_crew or not ship.command or emitter.energy < int(emitter.stats.get("min_resources_used", 100)) or target < 0 or not other.parts.has(target) or other.parts[target].hp <= 0.0:
			emitter.aim_status = "offline"
			continue
		var muzzle := shield_world_center(ship, emitter)
		var rest_world := shield_world_facing(ship, emitter)
		# Check if a friendly alive Ion Prism sits in front of this emitter (within 42 deg cone, <= 20m)
		var linked_prism := -1
		var best_pdist := 22.0
		for puid in prisms:
			var prism: Dictionary = ship.parts[puid]
			if prism.hp <= 0.0:
				continue
			var pcenter := shield_world_center(ship, prism)
			var delta := pcenter - muzzle
			var dist := delta.length()
			if dist < 0.5 or dist >= best_pdist:
				continue
			if absf(wrapf(delta.angle() - rest_world, -PI, PI)) <= deg_to_rad(42.0):
				best_pdist = dist
				linked_prism = int(puid)
		if linked_prism >= 0:
			var prism_part: Dictionary = ship.parts[linked_prism]
			var pcenter := shield_world_center(ship, prism_part)
			var target_pos := Vector2(other.position)
			if muzzle.distance_to(target_pos) > float(prism_part.stats.get("range", 340.0)) + 20.0:
				emitter.aim_status = "out_of_range"
				continue
			emitter.aim_status = "ready"
			emitter.ion_active = true
			emitter.turret_angle_local = wrapf((pcenter - muzzle).angle() - float(ship.heading), -PI, PI)
			var power_cost := float(emitter.stats.get("beam_power_per_sec", 750.0)) * dt + float(emitter.ion_power_accum)
			var spend := mini(int(emitter.energy), int(floor(power_cost)))
			emitter.ion_power_accum = power_cost - float(spend)
			emitter.energy -= spend
			if not prism_inputs.has(linked_prism):
				prism_inputs[linked_prism] = []
			prism_inputs[linked_prism].append({
				"dps": float(emitter.stats.get("beam_dps", 2400.0)),
				"sdps": float(emitter.stats.get("beam_structural_dps", 1400.0)),
				"ignite": float(emitter.stats.get("ignite_intensity", 0.45)),
				"source_uid": uid,
			})
			beams.append({
				"from": muzzle, "to": pcenter, "side": side, "source_uid": uid,
				"hit_kind": "prism", "hit_uid": linked_prism, "strength": 1.0,
				"collapsed": false, "destroyed": false, "ignited": false,
			})
			continue
		if not Flight.aim(ship, other, emitter, target, dt):
			continue
		emitter.ion_active = true
		var power_cost := float(emitter.stats.get("beam_power_per_sec", 750.0)) * dt + float(emitter.ion_power_accum)
		var spend := mini(int(emitter.energy), int(floor(power_cost)))
		emitter.ion_power_accum = power_cost - float(spend)
		emitter.energy -= spend
		var ion_oc := 1.35 if bool(ship.get("overclock", false)) else 1.0
		if ion_oc > 1.0:
			emitter["heat"] = minf(120.0, float(emitter.get("heat", 0.0)) + 16.0 * dt)
		var dir := Vector2.from_angle(float(ship.heading) + float(emitter.turret_angle_local))
		var ion_fl := WeaponRigs.muzzle_local_offset(ION_BEAM, 0)
		var ion_muz := WeaponRigs.muzzle_world_from_pivot(muzzle, dir, Vector2(minf(ion_fl.x, 1.25), ion_fl.y), 1.0, 0.0)
		beams.append(_trace_ion_beam(ion_muz, dir, float(emitter.stats.get("range", 310.0)), float(emitter.stats.get("beam_dps", 2400.0)) * ion_oc, float(emitter.stats.get("beam_structural_dps", 1400.0)) * ion_oc, float(emitter.stats.get("ignite_intensity", 0.45)), ion_oc, other, side, uid, dt))
	# Fire combined beams from energized Ion Prisms toward target (360-degree prism aim)
	for puid in prism_inputs:
		var prism: Dictionary = ship.parts[puid]
		var feeds: Array = prism_inputs[puid]
		feeds.sort_custom(func(a, b): return float(a.dps) > float(b.dps))
		var total_dps := 0.0
		var total_sdps := 0.0
		var max_ignite := 0.0
		var factor := 1.0
		for feed in feeds:
			total_dps += float(feed.dps) * factor
			total_sdps += float(feed.sdps) * factor
			max_ignite = maxf(max_ignite, float(feed.ignite))
			factor *= 0.75
		var origin := shield_world_center(ship, prism)
		var target_pos := Vector2(other.position) + (Vector2(other.parts[target].cell) + Vector2(other.parts[target].size) * 0.5 - Vector2(other.center_of_mass)).rotated(other.heading)
		var dir := (target_pos - origin).normalized()
		prism.turret_angle_local = wrapf(dir.angle() - float(ship.heading), -PI, PI)
		var strength := total_dps / 2400.0
		beams.append(_trace_ion_beam(origin, dir, float(prism.stats.get("range", 340.0)), total_dps, total_sdps, max_ignite * minf(1.8, strength), strength, other, side, int(puid), dt))
	# Also tick Thermal Resonance Lance and Mining Laser continuous beams
	for bid in [RESONANCE_LANCE, MINING_LASER]:
		for uid in ship.ids.get(bid, []):
			var emitter: Dictionary = ship.parts[uid]
			emitter.ion_active = false
			var need_crew := int(emitter.stats.get("crew_required", 1))
			if emitter.hp <= 0.0 or emitter.staffed < need_crew or not ship.command or emitter.energy < int(emitter.stats.get("min_resources_used", 80)) or target < 0 or not other.parts.has(target) or other.parts[target].hp <= 0.0:
				emitter.aim_status = "offline"
				continue
			if not Flight.aim(ship, other, emitter, target, dt):
				continue
			emitter.ion_active = true
			var power_cost := float(emitter.stats.get("beam_power_per_sec", 500.0)) * dt + float(emitter.ion_power_accum)
			var spend := mini(int(emitter.energy), int(floor(power_cost)))
			emitter.ion_power_accum = power_cost - float(spend)
			emitter.energy -= spend
			var pivot_m := shield_world_center(ship, emitter)
			var dir := Vector2.from_angle(float(ship.heading) + float(emitter.turret_angle_local))
			var b_fl := WeaponRigs.muzzle_local_offset(bid, 0)
			var muzzle := WeaponRigs.muzzle_world_from_pivot(pivot_m, dir, Vector2(minf(b_fl.x, 1.15), 0.0), 1.0, 0.0)
			var th_bonus := thermal_resonance_bonuses(ship) if bid == RESONANCE_LANCE else {"dps_mult": 1.0, "range_mult": 1.0}
			var beam_oc := 1.35 if bool(ship.get("overclock", false)) else 1.0
			if bid == RESONANCE_LANCE or beam_oc > 1.0:
				emitter["heat"] = minf(120.0, float(emitter.get("heat", 0.0)) + (18.0 if bid == RESONANCE_LANCE else 12.0) * dt)
			var beam := _trace_ion_beam(muzzle, dir, float(emitter.stats.get("range", 200.0)) * sensor_range_mult(ship) * float(th_bonus.range_mult), float(emitter.stats.get("beam_dps", 2000.0)) * float(th_bonus.dps_mult) * beam_oc, float(emitter.stats.get("beam_structural_dps", 1500.0)) * float(th_bonus.dps_mult) * beam_oc, float(emitter.stats.get("ignite_intensity", 0.5)), (1.35 if bid == RESONANCE_LANCE else 0.85) * beam_oc, other, side, uid, dt)
			beam["beam_kind"] = str(emitter.stats.get("weapon_kind", "ion"))
			if bid == RESONANCE_LANCE and str(beam.get("hit_kind", "miss")) in ["shield", "hull"]:
				var res_rep := apply_resonance_beam_thermal(ship, other, int(beam.get("hit_uid", -1)), dir, str(beam.get("hit_kind", "")) == "shield", dt)
				if not res_rep.get("ignited", []).is_empty():
					beam["ignited"] = true
			beams.append(beam)
	return beams


static func _trace_ion_beam(muzzle: Vector2, dir: Vector2, beam_range: float, dps: float, sdps: float, ignite_val: float, strength: float, other: Dictionary, side: String, source_uid: int, dt: float) -> Dictionary:
	var far_end := muzzle + dir * beam_range
	var shield_hit := intercept_shield(other, muzzle, far_end)
	if not shield_hit.is_empty():
		var suid: int = int(shield_hit.uid)
		var collapsed := apply_shield_damage(other.parts[suid], dps * dt)
		return {
			"from": muzzle, "to": Vector2(shield_hit.pos), "side": side,
			"source_uid": source_uid, "hit_kind": "shield", "hit_uid": suid, "strength": strength,
			"collapsed": collapsed, "destroyed": false, "ignited": false,
		}
	var hull_hit := Flight.trace(other, muzzle, far_end)
	if not hull_hit.is_empty():
		var huid: int = int(hull_hit.uid)
		var part: Dictionary = other.parts[huid]
		var eff_dps := sdps if part.health_type == "Structural" else dps
		var was_alive: bool = part.hp > 0.0
		part.hp = maxf(0.0, float(part.hp) - eff_dps * dt)
		var ignited := ignite_part(part, ignite_val * dt * 2.2)
		return {
			"from": muzzle, "to": Vector2(hull_hit.pos), "side": side,
			"source_uid": source_uid, "hit_kind": "hull", "hit_uid": huid, "strength": strength,
			"collapsed": false, "destroyed": was_alive and part.hp <= 0.0, "ignited": ignited,
		}
	return {
		"from": muzzle, "to": far_end, "side": side,
		"source_uid": source_uid, "hit_kind": "miss", "hit_uid": -1, "strength": strength,
		"collapsed": false, "destroyed": false, "ignited": false,
	}


## Large Flak Cannon defensive flak burst (flak_large.rules):
## Detonates a 4.0m anti-munition airburst (3000 anti-bullet damage) shredding clustered missiles, mines & shells.
static func tick_flak_defense(ship: Dictionary, side: String, projectiles: Array[Dictionary], dt: float) -> Array[Dictionary]:
	var shots: Array[Dictionary] = []
	var flak_cfg: Dictionary = get_dll_mechanics().get("flak_airburst", {})
	var burst_r := float(flak_cfg.get("blast_radius", 4.0))
	var anti_bullet_dmg := float(flak_cfg.get("anti_bullet_damage", 3000.0))
	for uid in ship.ids.get(FLAK_CANNON, []):
		var flak: Dictionary = ship.parts[uid]
		if flak.hp <= 0.0 or not ship.command or flak.staffed < int(flak.stats.get("crew_required", 2)):
			continue
		if flak.flak_cooldown > 0.0:
			flak.flak_cooldown = maxf(0.0, flak.flak_cooldown - dt)
		if flak.flak_cooldown > 0.0:
			continue
		var origin := shield_world_center(ship, flak)
		var f_range := float(flak.stats.get("flak_defense_range", 86.0))
		var facing := shield_world_facing(ship, flak)
		var half_arc := deg_to_rad(float(flak.stats.get("flak_defense_arc_deg", 100.0))) * 0.5
		var best_idx := -1
		var best_dist := f_range + 1.0
		for i in projectiles.size():
			var p: Dictionary = projectiles[i]
			if p.side == side:
				continue
			var pk := str(p.get("kind", ""))
			if not pk.begins_with("missile") and pk != "cannon" and pk != "mine" and pk != "mine_shrapnel":
				continue
			var delta: Vector2 = Vector2(p.pos) - origin
			var dist := delta.length()
			if dist > f_range or dist >= best_dist:
				continue
			if absf(wrapf(delta.angle() - facing, -PI, PI)) > half_arc:
				continue
			best_dist = dist
			best_idx = i
		if best_idx >= 0 and flak.energy >= 80:
			var burst_pos := Vector2(projectiles[best_idx].pos)
			flak.energy -= 80
			flak.flak_cooldown = float(flak.stats.get("flak_defense_interval", 0.45))
			for j in projectiles.size():
				var pj: Dictionary = projectiles[j]
				if pj.side == side:
					continue
				var pjk := str(pj.get("kind", ""))
				if not pjk.begins_with("missile") and pjk != "cannon" and pjk != "mine" and pjk != "mine_shrapnel" and not pjk.begins_with("laser"):
					continue
				if Vector2(pj.pos).distance_to(burst_pos) <= burst_r:
					var cur_hp := float(pj.get("hp", 200.0))
					var next_hp := maxf(0.0, cur_hp - anti_bullet_dmg)
					pj["hp"] = next_hp
					var killed_j: bool = next_hp <= 0.0
					if killed_j:
						flak.flak_intercepts += 1
					shots.append({
						"from": origin,
						"to": Vector2(pj.pos),
						"side": side,
						"pd_uid": uid,
						"killed": killed_j,
						"proj_index": j,
					})
	return shots


## Cosmoteer.Bullets.Physics.BulletProximityAcceleration (mine.rules / mine_deployed.rules):
## Applies mutual mine-to-mine repulsion so deployed mines spread evenly into a minefield.
static func apply_mine_repulsion(projectiles: Array[Dictionary], dt: float) -> void:
	if dt <= 0.0 or projectiles.size() < 2:
		return
	var cfg: Dictionary = get_dll_mechanics().get("mine_deployment", {})
	var rep_range := float(cfg.get("repulsion_range", 22.5))
	var rep_mag := absf(float(cfg.get("repulsion_accel", -10.0)))
	var mine_indices: Array[int] = []
	for i in projectiles.size():
		if bool(projectiles[i].get("is_mine", false)):
			mine_indices.append(i)
	if mine_indices.size() < 2:
		return
	for a_i in mine_indices.size():
		var idx_a: int = mine_indices[a_i]
		var ma: Dictionary = projectiles[idx_a]
		var pos_a := Vector2(ma.pos)
		for b_i in range(a_i + 1, mine_indices.size()):
			var idx_b: int = mine_indices[b_i]
			var mb: Dictionary = projectiles[idx_b]
			var diff := pos_a - Vector2(mb.pos)
			var dist := diff.length()
			if dist < 0.001:
				diff = Vector2.RIGHT.rotated(float(idx_a) * 1.1)
				dist = 0.5
			if dist < rep_range:
				var falloff := 1.0 - dist / rep_range
				var push := diff.normalized() * (rep_mag * falloff * dt)
				ma["velocity"] = Vector2(ma.velocity) + push
				mb["velocity"] = Vector2(mb.velocity) - push
				ma["speed"] = maxf(8.0, Vector2(ma.velocity).length())
				mb["speed"] = maxf(8.0, Vector2(mb.velocity).length())


## Cosmoteer.Simulation.HitEffects.SpawnBulletsEffectRules (mine_deployed.rules -> mine_shrapnel.rules):
## Spawns 16 radial armor-penetrating shrapnel projectiles when an armed mine proximity-detonates.
static func spawn_mine_shrapnel(mine_bolt: Dictionary) -> Array[Dictionary]:
	var cfg: Dictionary = get_dll_mechanics().get("mine_deployment", {})
	var count: int = maxi(4, int(cfg.get("shrapnel_count", 16)))
	var spd := float(cfg.get("shrapnel_speed", 35.0))
	var rng := float(cfg.get("shrapnel_range", 40.0))
	var pen := float(cfg.get("shrapnel_penetration", 2.0))
	var dmg := float(cfg.get("shrapnel_sim_damage", 340.0)) * float(mine_bolt.get("power", 1.0))
	var origin := Vector2(mine_bolt.get("pos", Vector2.ZERO))
	var base_vel := Vector2(mine_bolt.get("velocity", Vector2.ZERO)) * 0.25
	var side := str(mine_bolt.get("side", "player"))
	var src_uid := int(mine_bolt.get("source_uid", -1))
	var tgt_uid := int(mine_bolt.get("target_uid", -1))
	var out: Array[Dictionary] = []
	for k in count:
		var ang := TAU * float(k) / float(count)
		var dir := Vector2.from_angle(ang)
		var vel := base_vel + dir * spd
		out.append({
			"side": side, "source_uid": src_uid, "target_uid": tgt_uid, "aim_uid": tgt_uid, "progress": 0.0,
			"kind": "mine_shrapnel", "homing": false, "is_mine": false, "proximity": 0.0,
			"turn_rate": 0.0, "hp": 120.0,
			"shield_damage_mult": 1.0, "shield_energy_drain": 0, "emp_aoe": false,
			"pierce": 0, "penetration": pen, "aoe_radius": 0.0, "hit_uids": {}, "ignite": 0.08,
			"pos": origin + dir * 0.6, "previous_pos": origin,
			"velocity": vel, "travelled": 0.0, "range": rng,
			"speed": vel.length(), "max_speed": spd, "accel": 0.0, "power": 1.0,
			"damage": dmg, "structural_damage": dmg * 0.5,
		})
	return out


## Cosmoteer.Ships.Statuses.Subhandlers.StatusApplicator (missile_thermal.rules GridStatusApplication):
## Floods thermal heat across up to Chebyshev distance <= 3 tiles on hull impact (or 10% on shield hit).
static func apply_thermal_missile_heat(victim: Dictionary, hit_uid: int, on_shield: bool = false) -> Dictionary:
	var cfg: Dictionary = get_dll_mechanics().get("thermal_missile_heat", {})
	var pool := float(cfg.get("sim_heat_pool", 140.0))
	var max_cost: int = maxi(1, int(cfg.get("max_tile_cost", 3)))
	var sh_ratio := float(cfg.get("shield_heat_ratio", 0.10))
	var parts: Dictionary = victim.get("parts", {})
	if not parts.has(hit_uid):
		return {"heated_parts": 0, "total_heat_added": 0.0, "ignited": []}
	if on_shield:
		var sp: Dictionary = parts[hit_uid]
		var sh_heat := pool * sh_ratio
		sp["heat"] = float(sp.get("heat", 0.0)) + sh_heat
		return {"heated_parts": 1, "total_heat_added": sh_heat, "ignited": []}
	var center_part: Dictionary = parts[hit_uid]
	var c0 := Vector2(center_part.cell) + Vector2(center_part.size) * 0.5
	var candidates: Array[Dictionary] = []
	var weight_sum := 0.0
	for uid_var in parts:
		var uid_i := int(uid_var)
		var p: Dictionary = parts[uid_i]
		if float(p.get("hp", 0.0)) <= 0.0:
			continue
		var pc := Vector2(p.cell) + Vector2(p.size) * 0.5
		var cheb := maxf(absf(pc.x - c0.x), absf(pc.y - c0.y))
		if cheb <= float(max_cost) + 0.5:
			var w := 1.0 / (1.0 + cheb * 0.65)
			weight_sum += w
			candidates.append({"uid": uid_i, "weight": w})
	var total_added := 0.0
	var ignited_uids: Array[int] = []
	if weight_sum > 0.0:
		for item in candidates:
			var p: Dictionary = parts[int(item.uid)]
			var add_h := pool * (float(item.weight) / weight_sum)
			p["heat"] = float(p.get("heat", 0.0)) + add_h
			total_added += add_h
			if float(p.get("heat", 0.0)) >= 42.0 and ignite_part(p, 0.55):
				ignited_uids.append(int(item.uid))
	return {"heated_parts": candidates.size(), "total_heat_added": total_added, "ignited": ignited_uids}


static func ignite_part(part: Dictionary, add_intensity: float) -> bool:
	if part.hp <= 0.0 or part.health_type == "Structural" or add_intensity <= 0.0:
		return false
	if float(part.get("fire_foam", 0.0)) > 0.0:
		return false
	var was_burning: bool = float(part.get("fire", 0.0)) > 0.05
	part["fire"] = clampf(float(part.get("fire", 0.0)) + add_intensity, 0.0, 1.0)
	part["scorched"] = maxf(float(part.get("scorched", 0.0)), 6.0)
	return (not was_burning) and float(part["fire"]) > 0.05


static func apply_status_hit(part: Dictionary, weapon_kind: String) -> void:
	if float(part.hp) <= 0.0:
		return
	if weapon_kind in ["disruptor", "missile_emp"]:
		part["disruptor_drain"] = maxf(float(part.get("disruptor_drain", 0.0)), 4.0)
	elif weapon_kind in ["resonance", "ion", "missile_thermal", "missile_nuke"]:
		part["scorched"] = maxf(float(part.get("scorched", 0.0)), 6.0)


static func damage_multiplier(part: Dictionary) -> float:
	return 1.15 if float(part.get("scorched", 0.0)) > 0.0 else 1.0


static func tick_statuses(ship: Dictionary, dt: float) -> void:
	for uid in ship.parts:
		var part: Dictionary = ship.parts[uid]
		if float(part.hp) <= 0.0:
			part["fire_foam"] = 0.0
			part["scorched"] = 0.0
			part["disruptor_drain"] = 0.0
			continue
		var foam := float(part.get("fire_foam", 0.0))
		if foam > 0.0:
			part["fire_foam"] = maxf(0.0, foam - dt)
		var sc := float(part.get("scorched", 0.0))
		if sc > 0.0:
			part["scorched"] = maxf(0.0, sc - dt)
		var dd := float(part.get("disruptor_drain", 0.0))
		if dd > 0.0:
			part["disruptor_drain"] = maxf(0.0, dd - dt)
			if int(part.energy) > 0:
				var st_cfg: Dictionary = get_dll_mechanics().get("status_combines_and_drain", {})
				var tick_s := maxf(0.05, float(st_cfg.get("disruptor_tick_interval", 0.2)))
				var drain_ps := float(st_cfg.get("disruptor_raw_drain_per_tick", 200.0)) / tick_s * 0.20
				part.energy = maxi(0, int(part.energy) - maxi(1, roundi(drain_ps * dt)))


static func part_salvage_value(row: Dictionary) -> int:
	var res: Dictionary = row.get("resources", {})
	var total := 0.0
	for k in res:
		total += float(res[k]) * resource_price(str(k))
	return maxi(25, roundi(total * 0.35))


## Tick active ship fires, Cosmoteer fire spread to adjacent cells, and extinguisher suppression.
## Returns {"extinguished": Array[int], "destroyed": Array[int], "ignited": Array[int]}.
static func tick_fires(ship: Dictionary, dt: float) -> Dictionary:
	var extinguished: Array[int] = []
	var destroyed: Array[int] = []
	var ignited: Array[int] = []
	var suppress_rate := 0.06
	var has_ext := false
	var ext_oc := bool(ship.get("overclock", false))
	for uid in ship.ids.get(FIRE_EXTINGUISHER, []):
		var ext: Dictionary = ship.parts[uid]
		if ext.hp > 0.0 and not bool(ext.get("severed", false)):
			var ext_r := float(ext.stats.get("extinguish_rate", 0.42)) * (1.45 if ext_oc else 1.0)
			suppress_rate += ext_r
			if ext_oc:
				ext["heat"] = minf(120.0, float(ext.get("heat", 0.0)) + 8.0 * dt)
			has_ext = true
	var fs_cfg: Dictionary = get_dll_mechanics().get("fire_spread", {})
	var spread_rate := float(fs_cfg.get("spread_rate_per_sec", 0.16))
	var min_src := float(fs_cfg.get("min_source_intensity", 0.35))
	var cells_map: Dictionary = ship.get("cells", {})
	var spread_heat: Dictionary = {}
	for uid in ship.parts:
		var part: Dictionary = ship.parts[uid]
		var f: float = float(part.get("fire", 0.0))
		if f <= 0.0:
			continue
		if part.hp <= 0.0:
			part.fire = 0.0
			continue
		part.hp = maxf(0.0, float(part.hp) - 160.0 * f * dt)
		if part.hp <= 0.0:
			part.fire = 0.0
			destroyed.append(int(uid))
			continue
		if f >= min_src and not cells_map.is_empty():
			var pc: Vector2i = part.cell
			var ps: Vector2i = part.size
			var seen_adj := {}
			for x in range(pc.x - 1, pc.x + ps.x + 1):
				for y in range(pc.y - 1, pc.y + ps.y + 1):
					var in_x := x >= pc.x and x < pc.x + ps.x
					var in_y := y >= pc.y and y < pc.y + ps.y
					if (in_x and in_y) or ((not in_x) and (not in_y)):
						continue
					var nuid := int(cells_map.get(Vector2i(x, y), -1))
					if nuid >= 0 and nuid != int(uid) and not seen_adj.has(nuid) and ship.parts.has(nuid):
						seen_adj[nuid] = true
						var np: Dictionary = ship.parts[nuid]
						if float(np.hp) > 0.0 and float(np.get("fire", 0.0)) <= 0.0 and float(np.get("fire_foam", 0.0)) <= 0.0 and not str(np.id).contains("armor"):
							spread_heat[nuid] = float(spread_heat.get(nuid, 0.0)) + spread_rate * f * dt
		var next_f := maxf(0.0, f - suppress_rate * dt)
		part.fire = next_f
		if next_f <= 0.0:
			if has_ext:
				part["fire_foam"] = 10.0
			extinguished.append(int(uid))
	for suid in spread_heat:
		var sp: Dictionary = ship.parts[suid]
		var accum := float(sp.get("fire_spread_accum", 0.0)) + float(spread_heat[suid])
		if accum >= 0.45:
			sp["fire_spread_accum"] = 0.0
			if ignite_part(sp, 0.45):
				ignited.append(int(suid))
		else:
			sp["fire_spread_accum"] = accum
	return {"extinguished": extinguished, "destroyed": destroyed, "ignited": ignited}


static func tick_point_defense(ship: Dictionary, side: String, projectiles: Array[Dictionary], dt: float) -> Array[Dictionary]:
	var shots: Array[Dictionary] = []
	var pd_uids: Array = ship.ids.get(POINT_DEFENSE, [])
	if pd_uids.is_empty():
		return shots
	for uid in pd_uids:
		var pd: Dictionary = ship.parts[uid]
		if pd.hp <= 0.0 or not ship.command:
			continue
		if pd.pd_cooldown > 0.0:
			pd.pd_cooldown = maxf(0.0, pd.pd_cooldown - dt)
		if pd.pd_cooldown > 0.0:
			continue
		var cost := int(pd.stats.get("pd_energy_per_shot", 40))
		if pd.energy < cost:
			continue
		var origin := shield_world_center(ship, pd)
		var pd_oc_active := bool(ship.get("overclock", false))
		var pd_oc_cfg: Dictionary = get_dll_mechanics().get("utility_and_power_overclock", {}).get("point_defense", {})
		var pd_range := float(pd.stats.get("pd_range", 68.0))
		if pd_oc_active:
			pd_range = maxf(pd_range, float(pd_oc_cfg.get("range", 150.0)))
		var facing := shield_world_facing(ship, pd)
		var half_arc := deg_to_rad(float(pd.stats.get("firing_arc_deg", 220.0))) * 0.5
		var best_idx := -1
		var best_dist := pd_range + 1.0
		for i in projectiles.size():
			var p: Dictionary = projectiles[i]
			if p.side == side or not p.get("homing", false) or float(p.get("hp", 0.0)) <= 0.0:
				continue
			var delta: Vector2 = Vector2(p.pos) - origin
			var dist := delta.length()
			if dist > pd_range or dist >= best_dist:
				continue
			if absf(wrapf(delta.angle() - facing, -PI, PI)) > half_arc:
				continue
			best_dist = dist
			best_idx = i
		if best_idx >= 0:
			var target_proj: Dictionary = projectiles[best_idx]
			pd.energy -= cost
			var base_pd_cd := float(pd.stats.get("pd_fire_interval", 0.18))
			pd.pd_cooldown = minf(base_pd_cd, float(pd_oc_cfg.get("fire_interval", 0.08889))) if pd_oc_active else base_pd_cd
			if pd_oc_active:
				pd["heat"] = minf(120.0, float(pd.get("heat", 0.0)) + 2.5)
			pd.turret_angle_local = wrapf((Vector2(target_proj.pos) - origin).angle() - float(ship.heading), -PI, PI)
			target_proj.hp = maxf(0.0, float(target_proj.hp) - float(pd.stats.get("pd_damage", 140.0)))
			var killed: bool = target_proj.hp <= 0.0
			if killed:
				pd.pd_intercepts += 1
			shots.append({
				"from": origin,
				"to": Vector2(target_proj.pos),
				"side": side,
				"pd_uid": uid,
				"killed": killed,
				"proj_index": best_idx,
			})
	return shots


static func shield_summary(ship: Dictionary) -> Dictionary:
	var total := 0
	var active := 0
	var hp := 0.0
	var max_hp := 0.0
	for sid in SHIELD_IDS:
		for uid in ship.ids.get(sid, []):
			var p: Dictionary = ship.parts[uid]
			if p.hp <= 0.0:
				continue
			total += 1
			max_hp += float(p.get("shield_max_hp", 0.0))
			if p.get("shield_active", false):
				active += 1
				hp += float(p.get("shield_hp", 0.0))
	var pd_total := 0
	var pd_intercepts := 0
	for uid in ship.ids.get(POINT_DEFENSE, []):
		var p: Dictionary = ship.parts[uid]
		if p.hp > 0.0:
			pd_total += 1
		pd_intercepts += int(p.get("pd_intercepts", 0))
	var fires := 0
	for p in ship.parts.values():
		if float(p.get("fire", 0.0)) > 0.05 and p.hp > 0.0:
			fires += 1
	return {
		"shield_count": total,
		"shield_active": active,
		"shield_hp": hp,
		"shield_max_hp": max_hp,
		"pd_count": pd_total,
		"pd_intercepts": pd_intercepts,
		"active_fires": fires,
	}


## Wave 10 - Cosmoteer Meltdown Overclock (`OVERCLOCK { ... }` in Data/ships/terran/*/*.rules):
## Returns exact weapon overclock multipliers, burst counts, AoE splash, shrapnel cone & stun parameters.
static func weapon_overclock_profile(kind: String) -> Dictionary:
	var cfg: Dictionary = get_dll_mechanics().get("weapon_overclock", {})
	match kind:
		"laser":
			var ls: Dictionary = cfg.get("laser_small", {})
			var rate := maxf(0.1, float(ls.get("fire_rate_factor", 2.25)))
			return {
				"fire_interval_mult": 1.0 / rate, "damage_mult": 1.0, "speed_mult": 1.0, "range_mult": 1.0,
				"burst_count": 1, "aoe_radius": 0.0, "penetration_override": -1.0, "shield_mult": 1.0,
				"shrapnel_cone": false, "crew_stun_radius": 0.0, "crew_stun_duration": 0.0, "control_stun": 0.0, "sim_heat": 6.0,
			}
		"heavy_laser":
			var ll: Dictionary = cfg.get("laser_large", {})
			var rate := maxf(0.1, float(ll.get("fire_rate_factor", 0.50)))
			return {
				"fire_interval_mult": 1.0 / rate, "damage_mult": float(ll.get("damage_factor", 1.50)), "speed_mult": 1.0, "range_mult": 1.0,
				"burst_count": 1, "aoe_radius": float(ll.get("aoe_radius", 2.0)), "penetration_override": -1.0,
				"shield_mult": float(ll.get("shield_damage_factor", 0.70)),
				"shrapnel_cone": false, "crew_stun_radius": 0.0, "crew_stun_duration": 0.0, "control_stun": 0.0, "sim_heat": 18.0,
			}
		"cannon":
			var cm: Dictionary = cfg.get("cannon_med", {})
			return {
				"fire_interval_mult": float(cm.get("fire_interval_factor", 2.0)), "damage_mult": 1.0, "speed_mult": 1.0, "range_mult": 1.0,
				"burst_count": maxi(1, int(cm.get("burst_count", 3))), "aoe_radius": 0.0, "penetration_override": -1.0, "shield_mult": 1.0,
				"shrapnel_cone": false, "crew_stun_radius": 0.0, "crew_stun_duration": 0.0, "control_stun": 0.0, "sim_heat": 12.0,
			}
		"cannon_large":
			return {
				"fire_interval_mult": 1.0, "damage_mult": 1.0, "speed_mult": 1.0, "range_mult": 1.0,
				"burst_count": 1, "aoe_radius": 0.0, "penetration_override": -1.0, "shield_mult": 1.0,
				"shrapnel_cone": true, "crew_stun_radius": 0.0, "crew_stun_duration": 0.0, "control_stun": 0.0, "sim_heat": 24.0,
			}
		"cannon_deck":
			var cd: Dictionary = cfg.get("cannon_deck", {})
			var rate := maxf(0.1, float(cd.get("fire_rate_factor", 0.50)))
			return {
				"fire_interval_mult": 1.0 / rate, "damage_mult": 1.45,
				"speed_mult": float(cd.get("speed_factor", 2.75)), "range_mult": float(cd.get("range_factor", 2.0)),
				"burst_count": 1, "aoe_radius": 4.2, "penetration_override": float(cd.get("penetration", 999.0)), "shield_mult": 1.0,
				"shrapnel_cone": false,
				"crew_stun_radius": float(cd.get("crew_stun_radius", 9.0)),
				"crew_stun_duration": float(cd.get("crew_stun_duration", 1.5)),
				"control_stun": 0.0, "sim_heat": 42.0,
			}
		"chaingun":
			var cg: Dictionary = cfg.get("chaingun", {})
			return {
				"fire_interval_mult": float(cg.get("fire_interval_factor", 4.0)), "damage_mult": 1.0, "speed_mult": 1.0, "range_mult": 1.0,
				"burst_count": maxi(1, int(cg.get("burst_count", 4))), "aoe_radius": 0.0, "penetration_override": -1.0, "shield_mult": 1.0,
				"shrapnel_cone": false, "crew_stun_radius": 0.0, "crew_stun_duration": 0.0, "control_stun": 0.0, "sim_heat": 16.0,
			}
		"disruptor":
			return {
				"fire_interval_mult": 1.0, "damage_mult": 1.2, "speed_mult": 1.0, "range_mult": 1.0,
				"burst_count": 1, "aoe_radius": 0.0, "penetration_override": -1.0, "shield_mult": 1.25,
				"shrapnel_cone": false, "crew_stun_radius": 0.0, "crew_stun_duration": 0.0, "control_stun": 2.5, "sim_heat": 10.0,
			}
		"railgun":
			var rg: Dictionary = cfg.get("railgun", {})
			return {
				"fire_interval_mult": 1.0, "damage_mult": float(rg.get("damage_pool_factor", 1.60)),
				"speed_mult": float(rg.get("speed_factor", 2.0)), "range_mult": 1.25,
				"burst_count": 1, "aoe_radius": 0.0, "penetration_override": float(rg.get("penetration", 999.0)), "shield_mult": 1.2,
				"shrapnel_cone": false, "crew_stun_radius": 0.0, "crew_stun_duration": 0.0, "control_stun": 0.0, "sim_heat": 30.0,
			}
		_:
			return {
				"fire_interval_mult": 0.85, "damage_mult": 1.2, "speed_mult": 1.1, "range_mult": 1.0,
				"burst_count": 1, "aoe_radius": 0.0, "penetration_override": -1.0, "shield_mult": 1.0,
				"shrapnel_cone": false, "crew_stun_radius": 0.0, "crew_stun_duration": 0.0, "control_stun": 0.0, "sim_heat": 10.0,
			}


## Cosmoteer reactor OVERCLOCK (POWER_GENERATION_FACTOR = 300% / 250% / 150%).
static func reactor_overclock_mult(part_id: String, overclock_active: bool) -> float:
	if not overclock_active:
		return 1.0
	var rcfg: Dictionary = get_dll_mechanics().get("utility_and_power_overclock", {}).get("reactors", {}).get(part_id, {})
	if not rcfg.is_empty():
		return maxf(1.0, float(rcfg.get("power_generation_factor", 1.5)))
	match part_id:
		REACTOR_SMALL: return 3.0
		REACTOR_MED: return 2.5
		REACTOR_LARGE: return 1.5
		_: return 1.0


## Tick reactor overclock heat generation & radiator/heat-pipe cooling across ship parts.
static func tick_thermal_overclock_cooling(ship: Dictionary, dt: float) -> Dictionary:
	var ignited: Array[int] = []
	if dt <= 0.0 or ship.is_empty():
		return {"ignited": ignited}
	var oc_active := bool(ship.get("overclock", false))
	var cool_rate := 5.0
	for uid in ship.get("ids", {}).get(RADIATOR, []):
		if float(ship.parts[uid].get("hp", 0.0)) > 0.0:
			cool_rate += 4.5
	for uid in ship.get("ids", {}).get(HEAT_EXCHANGER, []):
		if float(ship.parts[uid].get("hp", 0.0)) > 0.0:
			cool_rate += 2.5
	for pid in [HEAT_PIPE, HEAT_PIPE_CROSS, HEAT_PIPE_STRUCT]:
		for uid in ship.get("ids", {}).get(pid, []):
			if float(ship.parts[uid].get("hp", 0.0)) > 0.0:
				cool_rate += 1.0
	for uid_key in ship.get("parts", {}):
		var uid := int(uid_key)
		var p: Dictionary = ship.parts[uid]
		if float(p.get("hp", 0.0)) <= 0.0:
			continue
		if not p.get("nozzles", []).is_empty():
			continue # EngineRoom handles engine thermal_trip heat separately
		var pid := str(p.get("id", ""))
		var h := float(p.get("heat", 0.0))
		if oc_active and is_reactor(pid):
			var add_h := 16.0 if pid == REACTOR_SMALL else (22.0 if pid == REACTOR_MED else 30.0)
			h += add_h * dt
		if h > 0.0:
			h = maxf(0.0, h - cool_rate * dt)
			p["heat"] = h
			if h >= 130.0 and ignite_part(p, 0.45):
				ignited.append(uid)
	return {"ignited": ignited}


## Cosmoteer.Simulation.HitEffects.SpawnBulletsEffectRules (bullet_large_overclock.rules):
## Spawns 20 armor-penetrating shrapnel pellets in an 80-degree forward cone on Large Cannon Overclock impact.
static func spawn_large_cannon_overclock_shrapnel(bolt: Dictionary) -> Array[Dictionary]:
	var cfg: Dictionary = get_dll_mechanics().get("weapon_overclock", {}).get("cannon_large", {})
	var count: int = maxi(4, int(cfg.get("shrapnel_count", 20)))
	var arc_rad := deg_to_rad(float(cfg.get("shrapnel_arc_deg", 80.0)))
	var pen := float(cfg.get("shrapnel_penetration", 20.0))
	var origin := Vector2(bolt.get("pos", Vector2.ZERO))
	var base_vel := Vector2(bolt.get("velocity", Vector2.RIGHT))
	var fwd := base_vel.angle() if base_vel.length_squared() > 1e-6 else 0.0
	var spd := maxf(140.0, base_vel.length() * 0.85)
	var dmg := float(bolt.get("damage", 2600.0)) * 0.14 * float(bolt.get("power", 1.0))
	var side := str(bolt.get("side", "player"))
	var src_uid := int(bolt.get("source_uid", -1))
	var tgt_uid := int(bolt.get("target_uid", -1))
	var hit_seed: Dictionary = bolt.get("hit_uids", {}).duplicate()
	var out: Array[Dictionary] = []
	for k in count:
		var t := (float(k) / float(maxi(1, count - 1))) - 0.5
		var ang := fwd + t * arc_rad
		var dir := Vector2.from_angle(ang)
		out.append({
			"side": side, "source_uid": src_uid, "target_uid": tgt_uid, "aim_uid": tgt_uid, "progress": 0.0,
			"kind": "cannon_shrapnel", "homing": false, "is_mine": false, "proximity": 0.0,
			"turn_rate": 0.0, "hp": 100.0,
			"shield_damage_mult": 0.85, "shield_energy_drain": 0, "emp_aoe": false,
			"pierce": 0, "penetration": pen, "aoe_radius": 0.0, "hit_uids": hit_seed.duplicate(), "ignite": 0.06,
			"pos": origin + dir * 0.4, "previous_pos": origin,
			"velocity": dir * spd, "travelled": 0.0, "range": 36.0,
			"speed": spd, "max_speed": spd, "accel": 0.0, "power": 1.0,
			"damage": dmg, "structural_damage": dmg * 0.7,
		})
	return out


## Cosmoteer.Simulation.HitEffects.AreaCrewStunEffectRules.StunCrewInside (cannon_deck.rules OVERCLOCK):
## Stuns enemy crew within CREW_STUN_RADIUS (9 tiles) for CREW_STUN_DURATION (1.5s) on Deck Cannon impact.
static func apply_deck_cannon_crew_stun(victim: Dictionary, center_world: Vector2, radius: float = 9.0, duration: float = 1.5) -> int:
	if radius <= 0.1 or duration <= 0.0 or victim.is_empty():
		return 0
	var ship_pos := Vector2(victim.get("position", Vector2.ZERO))
	var com := Vector2(victim.get("center_of_mass", Vector2.ZERO))
	var hdg := float(victim.get("heading", 0.0))
	var stunned := 0
	for crew in victim.get("crew", []):
		if not bool(crew.get("alive", false)):
			continue
		var c_local := Vector2(crew.get("pos", crew.get("at", Vector2.ZERO))) + Vector2(0.5, 0.5)
		var c_world := ship_pos + (c_local - com).rotated(hdg)
		if c_world.distance_to(center_world) <= radius:
			crew["stun"] = maxf(float(crew.get("stun", 0.0)), duration)
			stunned += 1
	return stunned


## Wave 11 - Resonance Lance Directional Heat Penetration & Shield Overload (`shots/resonance_beam/resonance_beam.rules`):
## Applies `HEAT_POOL_AMP_EXPONENT = 0.67` scaling from Amplification Pumps, `HitDirectionCostFactor = 0.5`
## directional penetration along the beam axis, and `SHIELD_OVERLOAD_PER_DILATION = 16%` shield disruption.
static func apply_resonance_beam_thermal(attacker: Dictionary, victim: Dictionary, hit_uid: int, beam_world_dir: Vector2, on_shield: bool, dt: float) -> Dictionary:
	var cfg: Dictionary = get_dll_mechanics().get("resonance_lance_thermal", {})
	var parts: Dictionary = victim.get("parts", {})
	if dt <= 0.0 or not parts.has(hit_uid):
		return {"heated_parts": 0, "total_heat_added": 0.0, "ignited": [], "shield_overload": 0.0}
	var max_amp := int(cfg.get("max_amplification_pumps", 20))
	var max_dil := int(cfg.get("max_dilation_pumps", 60))
	var amp_pumps := mini(max_amp, _count_alive_parts(attacker, THERMAL_AMP_PUMP))
	var dil_pumps := mini(max_dil, _count_alive_parts(attacker, THERMAL_DIL_PUMP))
	var amp_exp := float(cfg.get("heat_pool_amp_exponent", 0.67))
	var heat_budget := float(cfg.get("sim_heat_per_sec", 85.0)) * pow(1.0 + float(amp_pumps), amp_exp) * dt
	if on_shield:
		var sp: Dictionary = parts[hit_uid]
		var sh_heat := heat_budget * float(cfg.get("shield_heat_factor", 0.075)) * 4.0
		sp["heat"] = float(sp.get("heat", 0.0)) + sh_heat
		var ov_dur := float(cfg.get("shield_overload_duration", 1.5)) * (1.0 + float(cfg.get("shield_overload_per_dilation", 0.16)) * float(dil_pumps))
		sp["shield_disrupted"] = maxf(float(sp.get("shield_disrupted", 0.0)), ov_dur)
		return {"heated_parts": 1, "total_heat_added": sh_heat, "ignited": [], "shield_overload": ov_dur}
	var dir_cost_factor := float(cfg.get("hit_direction_cost_factor", 0.5))
	var spread_budget := float(cfg.get("base_heat_spread_budget", 3.5)) + 0.35 * float(dil_pumps)
	var local_dir := beam_world_dir.normalized().rotated(-float(victim.get("heading", 0.0)))
	if local_dir.length_squared() < 1e-6:
		local_dir = Vector2.RIGHT
	var perp_dir := Vector2(-local_dir.y, local_dir.x)
	var origin_part: Dictionary = parts[hit_uid]
	var c0 := Vector2(origin_part.cell) + Vector2(origin_part.size) * 0.5
	var candidates: Array[Dictionary] = []
	var weight_sum := 0.0
	for uid_var in parts:
		var uid_i := int(uid_var)
		var p: Dictionary = parts[uid_i]
		if float(p.get("hp", 0.0)) <= 0.0:
			continue
		var rel := (Vector2(p.cell) + Vector2(p.size) * 0.5) - c0
		var along := rel.dot(local_dir)
		var perp := absf(rel.dot(perp_dir))
		# Forward beam axis costs HitDirectionCostFactor (0.5), backward costs 1.25, lateral costs 1.0
		var axial_cost := (along * dir_cost_factor) if along >= 0.0 else (absf(along) * 1.25)
		var eff_cost := axial_cost + perp
		if eff_cost <= spread_budget:
			var w := 1.0 / (1.0 + eff_cost * 0.55)
			weight_sum += w
			candidates.append({"uid": uid_i, "weight": w})
	var ignited: Array[int] = []
	var total_added := 0.0
	if weight_sum > 0.0:
		for item in candidates:
			var p: Dictionary = parts[int(item.uid)]
			var add_h := heat_budget * (float(item.weight) / weight_sum)
			p["heat"] = float(p.get("heat", 0.0)) + add_h
			total_added += add_h
			if float(p.get("heat", 0.0)) >= 45.0 and ignite_part(p, 0.40):
				ignited.append(int(item.uid))
	return {"heated_parts": candidates.size(), "total_heat_added": total_added, "ignited": ignited, "shield_overload": 0.0}


## Wave 11 - Destroyed Thermal Storage Heat Bloom (`resonance_beam_turret.rules` & `thermal_battery.rules` DestroyedHeatEffects):
## Releases stored thermal heat across `MaxCost = 3` (Chebyshev <= 3) adjacent friendly modules when destroyed.
static func apply_destroyed_thermal_bloom(victim: Dictionary, destroyed_uid: int) -> Dictionary:
	var parts: Dictionary = victim.get("parts", {})
	if not parts.has(destroyed_uid):
		return {"heated_parts": 0, "ignited": []}
	var src: Dictionary = parts[destroyed_uid]
	var stored := float(src.get("heat", 0.0))
	if str(src.get("id", "")) == THERMAL_BATTERY:
		stored = maxf(stored, 65.0)
	elif str(src.get("id", "")) == RESONANCE_LANCE:
		stored = maxf(stored, 45.0)
	if stored <= 1.0:
		return {"heated_parts": 0, "ignited": []}
	var max_cost: int = int(get_dll_mechanics().get("resonance_lance_thermal", {}).get("destroyed_heat_max_cost", 3))
	var c0 := Vector2(src.cell) + Vector2(src.size) * 0.5
	var ignited: Array[int] = []
	var heated := 0
	for uid_var in parts:
		var uid_i := int(uid_var)
		if uid_i == destroyed_uid:
			continue
		var p: Dictionary = parts[uid_i]
		if float(p.get("hp", 0.0)) <= 0.0:
			continue
		var pc := Vector2(p.cell) + Vector2(p.size) * 0.5
		var cheb := maxf(absf(pc.x - c0.x), absf(pc.y - c0.y))
		if cheb <= float(max_cost) + 0.5:
			var add_h := stored / (1.0 + cheb * 0.6)
			p["heat"] = float(p.get("heat", 0.0)) + add_h
			heated += 1
			if float(p.get("heat", 0.0)) >= 40.0 and ignite_part(p, 0.55):
				ignited.append(uid_i)
	return {"heated_parts": heated, "ignited": ignited}


## Wave 12 - Heat Exchanger 5-Tile Edge-Distance Proportional Equalization (`heat_exchanger.rules`):
## Absorbs excess heat from hot modules within 5 tiles and routes/dissipates it into Thermal Batteries & Radiators.
static func tick_heat_exchangers(ship: Dictionary, dt: float) -> float:
	if dt <= 0.0 or ship.is_empty():
		return 0.0
	var ex_uids: Array = ship.get("ids", {}).get(HEAT_EXCHANGER, [])
	if ex_uids.is_empty():
		return 0.0
	var cfg: Dictionary = get_dll_mechanics().get("heat_exchanger_equalizer", {})
	var reach := float(cfg.get("absorption_edge_distance", 5)) + 0.5
	var rate := float(cfg.get("sim_transfer_per_sec", 28.0)) * dt
	var total_absorbed := 0.0
	var parts: Dictionary = ship.get("parts", {})
	for ex_uid_var in ex_uids:
		var ex_uid := int(ex_uid_var)
		var ex: Dictionary = parts.get(ex_uid, {})
		if float(ex.get("hp", 0.0)) <= 0.0 or bool(ex.get("severed", false)):
			continue
		var ec := Vector2(ex.cell) + Vector2(ex.size) * 0.5
		var pulled := 0.0
		var sinks: Array[Dictionary] = []
		for p_var in parts.values():
			var p: Dictionary = p_var
			if float(p.get("hp", 0.0)) <= 0.0 or bool(p.get("severed", false)):
				continue
			if not p.get("nozzles", []).is_empty():
				continue
			var pc := Vector2(p.cell) + Vector2(p.size) * 0.5
			var cheb := maxf(absf(pc.x - ec.x), absf(pc.y - ec.y))
			if cheb > reach:
				continue
			var pid := str(p.get("id", ""))
			if pid in [THERMAL_BATTERY, RADIATOR]:
				sinks.append(p)
			else:
				var h := float(p.get("heat", 0.0))
				if h > 8.0:
					var take := minf(h - 8.0, rate)
					p["heat"] = h - take
					pulled += take
		if pulled > 0.0:
			total_absorbed += pulled
			var residual := pulled * 0.55 # 45% radiated cleanly via exchanger fins
			if not sinks.is_empty():
				var share := residual / float(sinks.size())
				for s in sinks:
					if str(s.get("id", "")) == THERMAL_BATTERY:
						s["heat"] = minf(110.0, float(s.get("heat", 0.0)) + share * 0.5)
	return total_absorbed


## Wave 12 - Hull-to-Hull Ramming Kinetic Impact Damage (`BulletSimpleHit.OnCollision` + `armor.rules`):
## Applies high-speed collision damage where Armor/Wedges cushion self-damage (0.35x) and deal 1.35x ramming crush damage.
static func apply_ramming_impact(ship_a: Dictionary, ship_b: Dictionary, ram: Dictionary) -> Dictionary:
	var cfg: Dictionary = get_dll_mechanics().get("hull_ramming_and_mining", {})
	var min_spd := float(cfg.get("min_closing_speed", 8.0))
	var closing := float(ram.get("closing_speed", 0.0))
	if closing < min_spd:
		return {"applied": false, "a_destroyed": false, "b_destroyed": false}
	var a_uid := int(ram.get("a_uid", -1))
	var b_uid := int(ram.get("b_uid", -1))
	if not ship_a.get("parts", {}).has(a_uid) or not ship_b.get("parts", {}).has(b_uid):
		return {"applied": false, "a_destroyed": false, "b_destroyed": false}
	var pa: Dictionary = ship_a.parts[a_uid]
	var pb: Dictionary = ship_b.parts[b_uid]
	if float(pa.get("hp", 0.0)) <= 0.0 or float(pb.get("hp", 0.0)) <= 0.0:
		return {"applied": false, "a_destroyed": false, "b_destroyed": false}
	var imp := maxf(closing * 18.0, float(ram.get("impulse", 0.0)))
	var base_dmg := clampf((closing - min_spd) * 42.0 + imp * float(cfg.get("damage_per_impulse", 1.8)) * 0.15, 45.0, 2600.0)
	var a_armor := str(pa.get("id", "")).contains("armor")
	var b_armor := str(pb.get("id", "")).contains("armor")
	var self_mult := float(cfg.get("armor_self_damage_mult", 0.35))
	var crush_mult := float(cfg.get("armor_crush_bonus_mult", 1.35))
	var dmg_to_a := base_dmg * (self_mult if a_armor else 1.0) * (crush_mult if b_armor else 1.0)
	var dmg_to_b := base_dmg * (self_mult if b_armor else 1.0) * (crush_mult if a_armor else 1.0)
	pa.hp = maxf(0.0, float(pa.hp) - dmg_to_a)
	pb.hp = maxf(0.0, float(pb.hp) - dmg_to_b)
	return {
		"applied": true,
		"a_uid": a_uid, "b_uid": b_uid,
		"dmg_to_a": dmg_to_a, "dmg_to_b": dmg_to_b,
		"a_destroyed": float(pa.hp) <= 0.0,
		"b_destroyed": float(pb.hp) <= 0.0,
		"pos": Vector2(ram.get("pos", Vector2.ZERO)),
	}


## Wave 12 - Tactical Local FTL Micro-Jump & Hyperdrive Beacon Zero-Scatter Lock (`FtlLocalJumpCommand` + `hyperdrive_beacon.rules`):
## Consumes hyperdrive battery reserves to blink into a tactical rear-flank firing position (zero scatter & 35% discount with Beacon).
static func execute_tactical_ftl_jump(ship: Dictionary, other: Dictionary) -> Dictionary:
	if ship.is_empty() or other.is_empty() or not bool(ship.get("command", false)):
		return {"jumped": false}
	if float(ship.get("ftl_cooldown", 0.0)) > 0.0:
		return {"jumped": false}
	var cfg: Dictionary = get_dll_mechanics().get("tactical_ftl_beacon", {})
	var drive_uids: Array[int] = []
	var total_energy := 0
	for hid in HYPERDRIVE_IDS:
		for uid_var in ship.get("ids", {}).get(hid, []):
			var uid := int(uid_var)
			var dp: Dictionary = ship.parts[uid]
			if float(dp.get("hp", 0.0)) > 0.0 and not bool(dp.get("severed", false)):
				drive_uids.append(uid)
				total_energy += int(dp.get("energy", 0))
	if drive_uids.is_empty() or total_energy < 350:
		return {"jumped": false}
	var has_beacon := _has_alive_part(ship, HYPERDRIVE_BEACON) or _has_alive_part(other, HYPERDRIVE_BEACON)
	var discount := float(cfg.get("beacon_cost_discount", 0.35)) if has_beacon else 0.0
	var base_cost := maxi(350, ftl_local_jump_fuel_cost(ship, 120.0) * 35)
	var need_energy := maxi(250, roundi(float(base_cost) * (1.0 - discount)))
	if total_energy < need_energy:
		return {"jumped": false}
	var to_spend := need_energy
	for uid in drive_uids:
		if to_spend <= 0:
			break
		var dp: Dictionary = ship.parts[uid]
		var take := mini(int(dp.get("energy", 0)), to_spend)
		dp["energy"] = int(dp.get("energy", 0)) - take
		to_spend -= take
	var from_pos := Vector2(ship.get("position", Vector2.ZERO))
	var enemy_pos := Vector2(other.get("position", Vector2.ZERO))
	var enemy_hdg := float(other.get("heading", PI))
	var rear_dir := -Vector2.from_angle(enemy_hdg)
	var dest := enemy_pos + rear_dir * 115.0
	if not has_beacon:
		var scatter := float(cfg.get("default_scatter_radius", 14.0))
		dest += Vector2(-rear_dir.y, rear_dir.x) * (scatter * 0.65)
	ship["position"] = dest
	ship["previous_position"] = dest
	ship["heading"] = (enemy_pos - dest).angle()
	ship["previous_heading"] = ship["heading"]
	ship["velocity"] = Vector2(ship.get("velocity", Vector2.ZERO)) * 0.25
	ship["angular_velocity"] = 0.0
	ship["ftl_cooldown"] = float(cfg.get("tactical_jump_cooldown", 8.0))
	return {
		"jumped": true,
		"from": from_pos,
		"to": dest,
		"beacon_locked": has_beacon,
		"energy_spent": need_energy,
	}


## Wave 13 - Solar Corona Radiation & Sunward Shield Shadowing (`ExternalWallsManager` + `doodad_planet_mini_sun.rules`):
## Sunward ArcShields absorb solar radiation (`shield_drain_dps`); if unshielded toward the star, exposed exterior sunward parts heat & scorch.
static func tick_solar_corona_hazard(ship: Dictionary, sun_world_dir: Vector2, dt: float) -> Dictionary:
	var out := {"shielded": false, "exposed_parts": 0, "ignited": [], "destroyed": [], "shields_collapsed": []}
	if dt <= 0.0 or ship.is_empty() or sun_world_dir.length_squared() < 1e-6:
		return out
	var cfg: Dictionary = get_dll_mechanics().get("solar_corona_hazard", {})
	var toward_sun := -sun_world_dir.normalized()
	var sh_drain := float(cfg.get("shield_drain_dps", 240.0)) * dt
	# Check if any active shield faces toward the sun within its protective arc
	for sid in SHIELD_IDS:
		for suid_var in ship.get("ids", {}).get(sid, []):
			var suid := int(suid_var)
			var sp: Dictionary = ship.parts[suid]
			if float(sp.get("hp", 0.0)) <= 0.0 or not bool(sp.get("shield_active", false)) or float(sp.get("shield_hp", 0.0)) <= 0.0:
				continue
			var facing := shield_world_facing(ship, sp)
			var half_arc := float(sp.get("shield_arc_rad", deg_to_rad(110.0))) * 0.5
			if absf(wrapf(toward_sun.angle() - facing, -PI, PI)) <= half_arc + 0.15:
				out["shielded"] = true
				if apply_shield_damage(sp, sh_drain):
					out.shields_collapsed.append(suid)
				return out
	# Unshielded: identify outermost sunward parts (`ExternalWallsManager`)
	var local_sun := toward_sun.rotated(-float(ship.get("heading", 0.0)))
	var perp := Vector2(-local_sun.y, local_sun.x)
	var buckets := {} # lane_int -> {"proj": float, "uid": int}
	var parts: Dictionary = ship.get("parts", {})
	for uid_var in parts:
		var uid := int(uid_var)
		var p: Dictionary = parts[uid]
		if float(p.get("hp", 0.0)) <= 0.0 or bool(p.get("severed", false)):
			continue
		var pc := Vector2(p.cell) + Vector2(p.size) * 0.5
		var lane := roundi(pc.dot(perp) * 0.5)
		var proj := pc.dot(local_sun)
		if not buckets.has(lane) or proj > float(buckets[lane].proj):
			buckets[lane] = {"proj": proj, "uid": uid}
	var hull_heat := float(cfg.get("hull_heat_per_sec", 18.0)) * dt
	var hull_dmg := float(cfg.get("hull_dps", 95.0)) * dt
	var armor_mult := float(cfg.get("armor_heat_mult", 0.45))
	var touched := {}
	for b_val in buckets.values():
		var uid := int(b_val.uid)
		if touched.has(uid):
			continue
		touched[uid] = true
		var p: Dictionary = parts[uid]
		var is_arm := str(p.get("id", "")).contains("armor")
		var mult := armor_mult if is_arm else 1.0
		p["heat"] = minf(135.0, float(p.get("heat", 0.0)) + hull_heat * mult)
		var prev_hp := float(p.hp)
		p["hp"] = maxf(0.0, prev_hp - hull_dmg * mult)
		out["exposed_parts"] = int(out["exposed_parts"]) + 1
		if float(p.hp) <= 0.0 and prev_hp > 0.0:
			out.destroyed.append(uid)
		elif not is_arm and float(p.get("heat", 0.0)) >= 48.0 and ignite_part(p, 0.35):
			out.ignited.append(uid)
	return out


## Wave 13 - Enemy Diplomatic Surrender Evaluation (`AIDialogueModule.OnAITick` + `GetSurrenderForPrice`):
## Evaluates whether a crippled enemy ship hails the player with a credit surrender tribute offer.
static func evaluate_enemy_surrender(player_ship: Dictionary, enemy_ship: Dictionary, elapsed: float) -> Dictionary:
	var cfg: Dictionary = get_dll_mechanics().get("enemy_surrender_comms", {})
	if elapsed < float(cfg.get("min_elapsed_sec", 4.0)) or player_ship.is_empty() or enemy_ship.is_empty():
		return {"surrenders": false, "tribute": 0}
	var e_hp := 0.0
	var e_max := 0.0
	var e_cost := 0.0
	var e_bridges := 0
	for p_var in enemy_ship.get("parts", {}).values():
		var p: Dictionary = p_var
		e_max += float(p.get("max_hp", 0.0))
		if float(p.get("hp", 0.0)) > 0.0 and not bool(p.get("severed", false)):
			e_hp += float(p.hp)
			if is_bridge(str(p.get("id", ""))):
				e_bridges += 1
		e_cost += 650.0
	if e_bridges <= 0 or e_max <= 0.0:
		return {"surrenders": false, "tribute": 0}
	var hull_ratio := e_hp / e_max
	if hull_ratio > float(cfg.get("hull_ratio_threshold", 0.38)):
		return {"surrenders": false, "tribute": 0}
	var p_fp := ship_firepower_rating(player_ship)
	var e_fp := ship_firepower_rating(enemy_ship)
	if p_fp < maxf(50.0, e_fp * float(cfg.get("firepower_advantage_ratio", 2.2))):
		return {"surrenders": false, "tribute": 0}
	var tribute := roundi(float(surrender_bribe_cost(maxf(100.0, e_fp), maxf(100.0, p_fp), maxf(4000.0, e_cost))) * float(cfg.get("tribute_bonus_ratio", 0.55)))
	return {"surrenders": true, "tribute": maxi(500, tribute), "hull_ratio": hull_ratio}
