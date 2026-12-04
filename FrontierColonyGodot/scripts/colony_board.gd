class_name ColonyBoard
extends Control

signal tile_clicked(cell: Vector2i, button: int, additive: bool)
signal zone_dragged(from_cell: Vector2i, to_cell: Vector2i)
signal letter_clicked(letter: Dictionary, right_click: bool)
signal world_node_clicked(node: Dictionary)

const VOID := Color("#222720")
const AMBER := Color("#f2d49a")
const IVORY := Color("#f5eacf")
const INK := Color("#293126")
const NO_CELL := Vector2i(-1, -1)
const FARMS := ["farm", "zone:farm"]
const STOCKPILES := ["stockpile", "zone:stockpile"]
const CONDUCTORS := ["conduit", "solar", "battery", "geothermal", "ship_reactor", "wind_turbine", "watermill", "vanometric_cell", "chemfuel_generator", "wood_generator"]
const CONSUMERS := ["heater", "cooler", "beacon", "stove", "turret", "sunlamp", "hydroponics", "comms_console", "deep_drill", "ground_scanner", "long_range_scanner", "paste_dispenser", "vitals_monitor", "autocannon", "uranium_turret", "rocketswarm_turret", "hitech_bench", "multi_analyzer", "fabrication_bench", "biofuel_refinery", "psychic_emanator"]
const BATTERY_CAPACITY := 18000.0

const RW_TEX_ROOT := "res://assets/r_world/textures/"
const TERRAIN_TEX_MAP := {
	"Soil": "terrain/surfaces/soil.png",
	"SoilRich": "terrain/surfaces/soilrich.png",
	"WoodPlankFloor": "terrain/surfaces/woodfloor.png",
	"Bridge": "terrain/surfaces/ancientwoodbridgefloor.png",
	"Sand": "terrain/surfaces/sand.png",
	"SoftSand": "terrain/surfaces/softsand.png",
	"Gravel": "terrain/surfaces/gravel.png",
	"RoughStone": "terrain/surfaces/roughstone.png",
	"Marsh": "terrain/surfaces/marsh.png",
	"MarshyTerrain": "terrain/surfaces/marshyterrain.png",
	"Mud": "terrain/surfaces/mud.png",
	"MossyTerrain": "terrain/surfaces/mossy.png",
	"Ice": "terrain/surfaces/ice.png",
	"PavedTile": "terrain/surfaces/pavedtile.png",
	"CarpetRed": "terrain/surfaces/carpet.png",
	"AncientTile": "terrain/surfaces/ancienttile.png",
	"SterileTile": "terrain/surfaces/genericfloortile.png",
	"TileMarble": "terrain/surfaces/tilestone.png",
}
const LINKED_ATLAS_MAP := {
	"Wall": "things/building/linked/wall/wall_atlas_planks.png",
	"Granite": "things/building/linked/rock_atlas.png",
	"MineableSteel": "things/building/linked/rockflecked_atlas.png",
	"MineableComponentsIndustrial": "things/building/linked/rockflecked_atlas.png",
	"MineableSilver": "things/building/linked/rockflecked_atlas.png",
	"MineableUranium": "things/building/linked/rockflecked_atlas.png",
	"MineableJade": "things/building/linked/rockflecked_atlas.png",
	"MineablePlasteel": "things/building/linked/rockflecked_atlas.png",
	"PowerConduit": "things/building/linked/powerconduit_atlas.png",
	"Sandbags": "things/building/linked/sandbags_atlas.png",
}
const BUILDING_TEX_MAP := {
	"Door": "things/building/door/doorsimple_mover.png",
	"Autodoor": "things/building/door/doorsimple_mover.png",
	"Bed": "things/building/furniture/bed/bed_south.png",
	"ElectricStove": "things/building/production/tablestoveelectric_south.png",
	"FueledStove": "things/building/production/tablestoveelectric_south.png",
	"SimpleResearchBench": "things/building/production/researchbenchsimple_north.png",
	"HiTechResearchBench": "things/building/production/researchbenchhitech_south.png",
	"MultiAnalyzer": "things/building/misc/multianalyzer.png",
	"FabricationBench": "things/building/production/fabricationbench_south.png",
	"FirefoamPopper": "things/building/misc/firefoampopper.png",
	"TableButcher": "things/building/production/tablebutcher_south.png",
	"TableMachining": "things/building/production/tablebutcher_south.png",
	"SolarGenerator": "things/building/power/solarcollector.png",
	"Battery": "things/building/power/battery_north.png",
	"Cooler": "things/building/misc/tempcontrol/cooler_south.png",
	"Heater": "things/building/misc/tempcontrol/heater.png",
	"HorseshoesPin": "things/building/joy/horseshoespin.png",
	"OrbitalTradeBeacon": "things/building/misc/orbitaltradebeacon.png",
	"Turret_MiniTurret": "things/building/security/turretmini_base.png",
	"Turret_Mortar": "things/building/security/turretmortar_base.png",
	"TrapSpike": "things/building/security/trapspikearmed.png",
	"TorchLamp": "things/building/misc/torchlamp.png",
	"Campfire": "things/building/misc/campfire.png",
	"Ship_Reactor": "things/building/ship/shipreactor_north.png",
	"Ship_Engine": "things/building/ship/shipengine_south.png",
	"Ship_ComputerCore": "things/building/ship/shipcomputercore_north.png",
	"Ship_CryptosleepCasket": "things/building/ship/shipcryptosleepcasket_south.png",
	"Ship_Beam": "things/building/ship/shipbeam_north.png",
	"SculptureSmall": "things/building/art/sculpturesmall/sculpturesmallbusta.png",
	"SculptureGrand": "things/building/art/sculpturegrand/sculpturegrandabstracta.png",
	"Table2x2c": "things/building/furniture/table2x2_north.png",
	"DiningChair": "things/building/furniture/diningchair_south.png",
	"PlantPot": "things/building/furniture/plantpot.png",
	"AncientCryptosleepCasket": "things/building/ruins/ancientcryptosleeppod_south.png",
	"HydroponicsBasin": "things/building/production/hydroponicsbasin_north.png",
	"SunLamp": "things/building/production/lampsun.png",
	"SteamGeyser": "things/building/natural/steamgeyser.png",
	"GeothermalGenerator": "things/building/power/geothermalplant.png",
	"Hive": "things/building/natural/hive/hivea.png",
	"GlowPod": "things/building/natural/glowpod.png",
	"MarriageSpot": "things/building/misc/marriagespot.png",
	"CommsConsole": "things/building/misc/commsconsole_south.png",
	"PodLauncher": "things/building/misc/podlauncher_east.png",
	"Brewery": "things/building/production/tablebrewery_south.png",
	"FermentingBarrel": "things/building/production/fermentingbarrel_north.png",
	"Sarcophagus": "things/building/misc/sarcophagusfull_north.png",
	"SteleGrand": "things/building/furniture/grandstele.png",
	"CrashedPsychicShipPart": "things/building/exotic/crashedshippart.png",
	"WindTurbine": "things/building/power/windturbine/windturbinebody_south.png",
	"DeepDrill": "things/building/production/deepdrill.png",
	"GroundPenetratingScanner": "things/building/misc/groundpenetratingscanner.png",
	"Turret_Autocannon": "things/building/security/turretheavy_base.png",
	"Turret_Sniper": "things/building/security/turretheavy_base.png",
	"Turret_RocketswarmLauncher": "things/building/security/turretheavy_base.png",
	"PassiveCooler": "things/building/misc/passivecooler.png",
	"BiofuelRefinery": "things/building/production/refinery_south.png",
	"ChemfuelPoweredGenerator": "things/building/power/chemfuelpoweredgenerator.png",
	"WoodFiredGenerator": "things/building/power/woodfiredgenerator.png",
	"WatermillGenerator": "things/building/power/watermillgenerator/watermillgeneratorbody_east.png",
	"VanometricPowerCell": "things/building/special/vanometricpowercell_north.png",
	"PsychicEmanator": "things/building/special/psychicemanator.png",
	"ShieldGeneratorMortar": "things/building/mech/shieldgeneratormortar.png",
	"ShieldGeneratorBullets": "things/building/mech/shieldgeneratorbullet.png",
	"Turret_AutoMiniTurret": "things/building/mech/turretmechmini_base.png",
	"Gloomlight": "things/building/mech/gloomlight.png",
	"TrapIED_HighExplosive": "things/building/security/iedhighexplosive.png",
	"TrapIED_EMP": "things/building/security/iedemp.png",
	"TrapIED_Incendiary": "things/building/security/iedincendiary.png",
	"TrapIED_AntigrainWarhead": "things/building/security/iedantigrainwarhead.png",
	"LongRangeMineralScanner": "things/building/misc/longrangemineralscanner_south.png",
	"DrugLab": "things/building/production/tabledruglab_south.png",
	"NutrientPasteDispenser": "things/building/production/nutrientdispenser_south.png",
	"Hopper": "things/building/production/hopper_north.png",
	"ShipChunk": "things/building/exotic/shipchunk/shipchunka.png",
	"DefoliatorShipPart": "things/building/exotic/crashedpoisonshippart.png",
	"Turret_AutoChargeBlaster": "things/building/mech/turretmechlarge_base.png",
	"HospitalBed": "things/building/furniture/bed/hospitalbed_south.png",
	"VitalsMonitor": "things/building/misc/vitalsmonitor_south.png",
	"TableStonecutter": "things/building/production/tablestonecutter_south.png",
}
const ITEM_TEX_MAP := {
	"WoodLog": "things/item/resource/woodlog/woodlog_b.png",
	"Steel": "things/item/resource/steel/steel_b.png",
	"Silver": "things/item/resource/silver/silver_b.png",
	"ComponentIndustrial": "things/item/resource/componentindustrial/componentindustrial.png",
	"MealSimple": "things/item/meal/simple/simple_b.png",
	"MealFine": "things/item/meal/simple/simple_b.png",
	"MealSurvivalPack": "things/item/meal/survivalpack/survivalpack_b.png",
	"RawRice": "things/item/resource/plantfoodraw/rice.png",
	"RawBerries": "things/item/resource/plantfoodraw/rice.png",
	"Meat_Big": "things/item/resource/meatfoodraw/meat_big/meat_big_b.png",
	"Leather_Plain": "things/item/resource/leather/leather_b.png",
	"MedicineIndustrial": "things/item/resource/medicine/medicineindustrial/medicineindustrial_b.png",
	"MedicineHerbal": "things/item/resource/medicine/medicineherbal/medicineherbal_b.png",
	"Shell_HighExplosive": "things/projectile/shellhighexplosive.png",
	"Gun_BoltActionRifle": "things/item/equipment/weaponranged/boltactionrifle.png",
	"Gun_AssaultRifle": "things/item/equipment/weaponranged/assaultrifle.png",
	"Gun_ChargeRifle": "things/item/equipment/weaponranged/chargerifle.png",
	"Gun_Autopistol": "things/item/equipment/weaponranged/autopistol.png",
	"MeleeWeapon_Club": "things/item/equipment/weaponmelee/club.png",
	"Apparel_FlakVest": "things/pawn/humanlike/apparel/flakvest/flakvest.png",
	"Apparel_PowerArmor": "things/pawn/humanlike/apparel/powerarmor/powerarmor.png",
	"Apparel_PowerArmorHelmet": "things/pawn/humanlike/apparel/powerarmorhelmet/powerarmorhelmet.png",
	"Gold": "things/item/resource/gold/gold_b.png",
	"Plasteel": "things/item/resource/plasteel/plasteel_b.png",
	"Uranium": "things/item/resource/uranium/uranium_b.png",
	"Jade": "things/item/resource/jade/jade_b.png",
	"InsectJelly": "things/item/resource/animalproductraw/insectjelly/insectjelly_b.png",
	"Chemfuel": "things/item/resource/chemfuel.png",
	"Beer": "things/item/drug/beer/beer_b.png",
	"Ambrosia": "things/item/drug/ambrosia/ambrosia_b.png",
	"AIPersonaCore": "things/item/special/aipersonacore.png",
	"ThrumboHorn": "things/item/special/thrumbohorn.png",
	"ComponentSpacer": "things/item/resource/componentspacer/componentspacer.png",
	"Apparel_ShieldBelt": "things/pawn/humanlike/apparel/shieldbelt/shieldbelt.png",
	"BionicArm": "things/item/health/healthitem.png",
	"BionicLeg": "things/item/health/healthitem.png",
	"BionicEye": "things/item/health/healthitem.png",
	"OrbitalTargeterPowerBeam": "things/item/equipment/weaponspecial/orbitaltargeterpowerbeam/orbitaltargeterpowerbeam.png",
	"OrbitalTargeterBombardment": "things/item/equipment/weaponspecial/orbitaltargeterbombardment/orbitaltargeterbombardment.png",
	"PsychicShockLance": "things/item/artifact/psychicshocklance/psychicshocklance.png",
	"PsychicInsanityLance": "things/item/artifact/psychicinsanitylance/psychicinsanitylance.png",
	"MechSerumResurrector": "things/item/special/mechserumresurrector.png",
	"MechSerumHealer": "things/item/special/mechserumhealer.png",
	"Luciferium": "things/item/drug/luciferium/luciferium_b.png",
	"Gun_DoomsdayRocket": "things/item/equipment/weaponranged/doomsdaylauncher.png",
	"Gun_TripleRocket": "things/item/equipment/weaponranged/rocketlauncher.png",
	"Gun_ThumpCannon": "things/item/equipment/weaponranged/thumpcannon.png",
	"Weapon_GrenadeFrag": "things/item/equipment/weaponranged/grenades.png",
	"Weapon_GrenadeEMP": "things/item/equipment/weaponranged/empgrenades.png",
	"Shell_EMP": "things/item/resource/shell/shell_emp/shell_emp_b.png",
	"Shell_Incendiary": "things/item/resource/shell/shell_incendiary/shell_incendiary_b.png",
	"Shell_AntigrainWarhead": "things/item/resource/shell/shell_antigrainwarhead/shell_antigrain_a.png",
	"MechSerumNeurotrainer": "things/item/special/mechserumneurotrainer.png",
	"MeleeWeapon_LongSword": "things/item/equipment/weaponmelee/longsword.png",
	"MeleeWeapon_Mace": "things/item/equipment/weaponmelee/mace.png",
	"Gun_SmokeLauncher": "things/item/equipment/weaponranged/smokelauncher.png",
	"Apparel_SmokepopBelt": "things/pawn/humanlike/apparel/smokepoppack/smokepoppack.png",
	"Apparel_PsychicFoilHelmet": "things/pawn/humanlike/apparel/psychicfoilhelmet/psychicfoilhelmet.png",
	"GoJuice": "things/item/drug/gojuice/gojuice_b.png",
	"WakeUp": "things/item/drug/wakeup/wakeup_b.png",
	"Penoxycyline": "things/item/drug/penoxycyline/penoxycyline_b.png",
	"Neutroamine": "things/item/resource/neutroamine/neutroamine_b.png",
	"Gun_IncendiaryLauncher": "things/item/equipment/weaponranged/incendiarylauncher.png",
	"Apparel_FirefoamPopPack": "things/pawn/humanlike/apparel/firefoampack/firefoampack.png",
	"Apparel_ReconArmor": "things/pawn/humanlike/apparel/reconarmor/reconarmor.png",
	"MealNutrientPaste": "things/item/meal/nutrientpaste/nutrientpaste_b.png",
	"Gun_Minigun": "things/item/equipment/weaponranged/minigun.png",
	"Gun_SniperRifle": "things/item/equipment/weaponranged/sniperrifle.png",
	"MedicineUltratech": "things/item/resource/medicine/medicineultratech/medicineultratech_b.png",
	"ChunkGranite": "things/item/chunk/chunkstone/rocklowa.png",
	"ChunkMarble": "things/item/chunk/chunkstone/rocklowb.png",
	"BlocksGranite": "things/item/resource/stoneblocks/stoneblocks_b.png",
	"BlocksMarble": "things/item/resource/stoneblocks/stoneblocks_a.png",
	"Gun_ChainShotgun": "things/item/equipment/weaponranged/chainshotgun.png",
	"Gun_HeavySMG": "things/item/equipment/weaponranged/heavysmg.png",
	"Weapon_GrenadeMolotov": "things/item/equipment/weaponranged/molotov.png",
	"Bow_Great": "things/item/equipment/weaponranged/bowgreat.png",
	"Bow_Recurve": "things/item/equipment/weaponranged/bowrecurve.png",
	"MeleeWeapon_Spear": "things/item/equipment/weaponmelee/spear.png",
	"MeleeWeapon_Ikwa": "things/item/equipment/weaponmelee/ikwa.png",
}
const ANIMAL_SCALE := {
	"Thrumbo": 1.78,
	"Bear_Grizzly": 1.44,
	"Muffalo": 1.30,
	"Boomalope": 1.18,
	"Warg": 1.08,
	"Deer": 1.06,
	"Wolf_Timber": 0.98,
	"Alphabeaver": 0.92,
	"LabradorRetriever": 0.86,
	"Turkey": 0.78,
	"Hare": 0.64,
}
const WALL_LINK_DEFS := ["Wall", "Door", "Autodoor", "Cooler", "Vent", "Granite", "MineableSteel", "MineableComponentsIndustrial", "MineableSilver", "MineableUranium", "MineableJade", "MineablePlasteel"]
const ROCK_LINK_DEFS := ["Granite", "MineableSteel", "MineableComponentsIndustrial", "MineableSilver", "MineableUranium", "MineableJade", "MineablePlasteel", "Wall"]
const CONDUIT_LINK_DEFS := ["PowerConduit", "SolarGenerator", "Battery", "GeothermalGenerator", "WindTurbine", "WatermillGenerator", "VanometricPowerCell", "ChemfuelPoweredGenerator", "WoodFiredGenerator"]

var overlay: String = "":
	set(value):
		overlay = value
		queue_redraw()
var grid_visible: bool = false:
	set(value):
		grid_visible = value
		queue_redraw()
var world_map_open: bool = false:
	set(value):
		world_map_open = value
		queue_redraw()
var minimap_visible: bool = true:
	set(value):
		minimap_visible = value
		queue_redraw()

var _state: Dictionary = {}
var _selected: Dictionary = {}
var _selected_animal: String = ""
var _letter_rects: Array = []
var _world_node_rects: Array = []
var _minimap_rect := Rect2()
var _tool := "select"
var _center := Vector2(23.5, 15.6)
var _zoom := 1.0
var _hover := NO_CELL
var _zone_origin := NO_CELL
var _zone_end := NO_CELL
var _panning := false
var _clock := 0.0
var _next_frame := 0.0
var _defs_db: DefsDatabase
var _def_tex_cache: Dictionary = {}
var _rel_tex_cache: Dictionary = {}

# REA GPU Shader Pipeline (morluto/rea reconstructed 8 RimWorld GPU shaders)
var _rea_fx_layer: Control
var _sky_post_rect: ColorRect
var _sky_post_mat: ShaderMaterial
var _sun_shadow_rect: ColorRect
var _sun_shadow_mat: ShaderMaterial
var _weather_overlay_rect: ColorRect
var _weather_overlay_mat: ShaderMaterial
var _sh_sky_post: Shader
var _sh_water_ripple: Shader
var _sh_energy_shield: Shader
var _sh_fire_glow: Shader
var _sh_beam_shockwave: Shader
var _sh_weather_overlay: Shader
var _sh_sun_shadow: Shader
var _sh_psychic_pulse: Shader
var _water_pool: Array[ColorRect] = []
var _fire_pool: Array[ColorRect] = []
var _shield_pool: Array[ColorRect] = []
var _beam_pool: Array[ColorRect] = []
var _psychic_pool: Array[ColorRect] = []


func _ready() -> void:
	clip_contents = true
	mouse_filter = Control.MOUSE_FILTER_STOP
	mouse_exited.connect(_on_mouse_exited)
	resized.connect(_on_board_resized)
	_init_rea_shader_pipeline()


func _on_board_resized() -> void:
	queue_redraw()
	_sync_rea_gpu_shaders()


func _init_rea_shader_pipeline() -> void:
	_sh_sky_post = load("res://shaders/rworld_sky_post.gdshader") as Shader
	_sh_water_ripple = load("res://shaders/rworld_water_ripple.gdshader") as Shader
	_sh_energy_shield = load("res://shaders/rworld_energy_shield.gdshader") as Shader
	_sh_fire_glow = load("res://shaders/rworld_fire_glow.gdshader") as Shader
	_sh_beam_shockwave = load("res://shaders/rworld_beam_shockwave.gdshader") as Shader
	_sh_weather_overlay = load("res://shaders/rworld_weather_overlay.gdshader") as Shader
	_sh_sun_shadow = load("res://shaders/rworld_sun_shadow.gdshader") as Shader
	_sh_psychic_pulse = load("res://shaders/rworld_psychic_pulse.gdshader") as Shader

	_rea_fx_layer = Control.new()
	_rea_fx_layer.name = "ReaGpuShaderLayer"
	_rea_fx_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_rea_fx_layer.clip_contents = true
	_rea_fx_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_rea_fx_layer)

	# 1. River water ripple shader quads (before sky post-process so sky color grades water too)
	for i in range(6):
		var wr := _make_shader_quad(_sh_water_ripple, "WaterRipple_%d" % i)
		_water_pool.append(wr)

	# 2. Screen-space SkyColorSet + Aurora + ToxicFallout + SolarFlare EMP + HeatWave shader
	_sky_post_rect = ColorRect.new()
	_sky_post_rect.name = "SkyPostShader"
	_sky_post_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_sky_post_rect.color = Color.WHITE
	_sky_post_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	if _sh_sky_post != null:
		_sky_post_mat = ShaderMaterial.new()
		_sky_post_mat.shader = _sh_sky_post
		_sky_post_rect.material = _sky_post_mat
	_sky_post_rect.visible = false
	_rea_fx_layer.add_child(_sky_post_rect)

	# 2b. Directional GenCelestial Sun Shadow & Sunbeam Shafts overlay
	_sun_shadow_rect = ColorRect.new()
	_sun_shadow_rect.name = "SunShadowShader"
	_sun_shadow_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_sun_shadow_rect.color = Color.WHITE
	_sun_shadow_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	if _sh_sun_shadow != null:
		_sun_shadow_mat = ShaderMaterial.new()
		_sun_shadow_mat.shader = _sh_sun_shadow
		_sun_shadow_rect.material = _sun_shadow_mat
	_sun_shadow_rect.visible = false
	_rea_fx_layer.add_child(_sun_shadow_rect)

	# 2c. GPU Dual-Scroll Weather (Rain / Snow / Fog) + Rotating Gas Overlay
	_weather_overlay_rect = ColorRect.new()
	_weather_overlay_rect.name = "WeatherGasShader"
	_weather_overlay_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_weather_overlay_rect.color = Color.WHITE
	_weather_overlay_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	if _sh_weather_overlay != null:
		_weather_overlay_mat = ShaderMaterial.new()
		_weather_overlay_mat.shader = _sh_weather_overlay
		_weather_overlay_rect.material = _weather_overlay_mat
	_weather_overlay_rect.visible = false
	_rea_fx_layer.add_child(_weather_overlay_rect)

	# 3. Additive GPU Fire Glow pool (after sky post so flames glow brightly at night!)
	for i in range(28):
		_fire_pool.append(_make_shader_quad(_sh_fire_glow, "FireGlow_%d" % i))

	# 4. Additive GPU Fresnel Hex Energy Shield & EMP Ring pool
	for i in range(14):
		_shield_pool.append(_make_shader_quad(_sh_energy_shield, "EnergyShield_%d" % i))

	# 5. Additive GPU Orbital PowerBeam & Refractive Shockwave pool
	for i in range(8):
		_beam_pool.append(_make_shader_quad(_sh_beam_shockwave, "BeamShockwave_%d" % i))

	# 6. Additive GPU Psychic Emanator / Crashed Psychic Ship / Starship Reactor Harmonic Pulse pool
	for i in range(10):
		_psychic_pool.append(_make_shader_quad(_sh_psychic_pulse, "PsychicPulse_%d" % i))


func _make_shader_quad(sh: Shader, qname: String) -> ColorRect:
	var cr := ColorRect.new()
	cr.name = qname
	cr.mouse_filter = Control.MOUSE_FILTER_IGNORE
	cr.color = Color.WHITE
	if sh != null:
		var mat := ShaderMaterial.new()
		mat.shader = sh
		cr.material = mat
	cr.visible = false
	_rea_fx_layer.add_child(cr)
	return cr


func _hide_quad_pool(pool: Array[ColorRect]) -> void:
	for q in pool:
		q.visible = false


func _sync_rea_gpu_shaders() -> void:
	if _rea_fx_layer == null:
		return
	var rea_info: Dictionary = _state.get("rea", {}) if _state.get("rea") is Dictionary else {}
	var enabled := _is_rworld() and not world_map_open and bool(rea_info.get("shaderEnabled", true))
	if not enabled or size.x <= 1.0 or size.y <= 1.0:
		_rea_fx_layer.visible = false
		return
	var tiles: Array = _state.get("tiles", [])
	var dims := _dimensions()
	if tiles.size() != dims.x * dims.y:
		_rea_fx_layer.visible = false
		return

	_rea_fx_layer.visible = true
	var scale := _scale()
	var origin := size * 0.5 - _center * scale
	var t_sec := _clock + float(_state.get("time", 0.0)) * 0.05

	# A. Compute SkyColorSet from REA-reconstructed Verse.SkyManager + GameCondition_*
	var hour := float(_state.get("hour", 12.0))
	var cond := str(_state.get("gameCondition", ""))
	var weather := str(_state.get("weather", "clear"))
	var sky := RWorldReaVfxData.sample_sky_color_set(hour, cond, weather)
	var needs_sky_post := (
		float(sky["aurora_strength"]) > 0.01
		or float(sky["toxic_strength"]) > 0.01
		or float(sky["emp_strength"]) > 0.01
		or float(sky["heat_shimmer"]) > 0.01
		or float(sky["volcanic_strength"]) > 0.01
		or float(sky["eclipse_strength"]) > 0.01
		or float(sky["sun_glow"]) < 0.72
		or weather != "clear"
	)
	if _sky_post_rect != null and _sky_post_mat != null:
		_sky_post_rect.visible = needs_sky_post
		if needs_sky_post:
			_sky_post_mat.set_shader_parameter("sky_color", sky["sky_color"])
			_sky_post_mat.set_shader_parameter("overlay_color", sky["overlay_color"])
			_sky_post_mat.set_shader_parameter("saturation", float(sky["saturation"]))
			_sky_post_mat.set_shader_parameter("aurora_strength", float(sky["aurora_strength"]))
			_sky_post_mat.set_shader_parameter("toxic_strength", float(sky["toxic_strength"]))
			_sky_post_mat.set_shader_parameter("emp_strength", float(sky["emp_strength"]))
			_sky_post_mat.set_shader_parameter("heat_shimmer", float(sky["heat_shimmer"]))
			_sky_post_mat.set_shader_parameter("volcanic_strength", float(sky["volcanic_strength"]))
			_sky_post_mat.set_shader_parameter("game_seconds", t_sec)

	# A2. Directional GenCelestial Sun Shadow & Golden-Hour Shafts GPU shader
	if _sun_shadow_rect != null and _sun_shadow_mat != null:
		var sun_g := float(sky["sun_glow"])
		var dusk_t := clampf(1.0 - absf(hour - 17.5) / 3.2, 0.0, 1.0)
		var dawn_t := clampf(1.0 - absf(hour - 6.8) / 2.8, 0.0, 1.0)
		var golden := maxf(dusk_t, dawn_t)
		var show_sun := golden > 0.15 or float(sky["volcanic_strength"]) > 0.2 or float(sky["eclipse_strength"]) > 0.2
		_sun_shadow_rect.visible = show_sun
		if show_sun:
			var s_ang := ((hour - 6.0) / 12.0) * PI - PI * 0.25
			_sun_shadow_mat.set_shader_parameter("sun_angle", s_ang)
			_sun_shadow_mat.set_shader_parameter("sun_glow", clampf(sun_g + golden * 0.35, 0.15, 1.0))
			_sun_shadow_mat.set_shader_parameter("shadow_strength", clampf(0.35 + golden * 0.48 + float(sky["volcanic_strength"]) * 0.3, 0.2, 0.92))
			_sun_shadow_mat.set_shader_parameter("sun_tint", Color(1.0, 0.78, 0.44, 1.0) if golden > 0.2 else Color(0.88, 0.92, 1.0, 1.0))
			_sun_shadow_mat.set_shader_parameter("game_seconds", t_sec)

	# A3. GPU Dual-Scroll Weather (Rain / Snow / Fog) + Rotating Gas Overlay shader
	if _weather_overlay_rect != null and _weather_overlay_mat != null:
		var w_low := weather.to_lower()
		var rain_s := 0.92 if (w_low.contains("storm") or w_low.contains("rain")) else 0.0
		var snow_s := 0.88 if w_low.contains("snow") else 0.0
		var fog_s := 0.78 if (w_low.contains("fog") or w_low.contains("storm")) else (0.55 if cond == "VolcanicWinter" else 0.0)
		var gas_s := 0.85 if cond == "ToxicFallout" else (0.62 if not (_state.get("smokeClouds", []) as Array).is_empty() else 0.0)
		var show_w := rain_s > 0.01 or snow_s > 0.01 or fog_s > 0.01 or gas_s > 0.01
		_weather_overlay_rect.visible = show_w
		if show_w:
			_weather_overlay_mat.set_shader_parameter("rain_strength", rain_s)
			_weather_overlay_mat.set_shader_parameter("snow_strength", snow_s)
			_weather_overlay_mat.set_shader_parameter("fog_strength", fog_s)
			_weather_overlay_mat.set_shader_parameter("gas_strength", gas_s)
			_weather_overlay_mat.set_shader_parameter("gas_color", Color(0.46, 0.86, 0.28, 0.88) if cond == "ToxicFallout" else Color(0.76, 0.82, 0.86, 0.72))
			_weather_overlay_mat.set_shader_parameter("game_seconds", t_sec)

	# B. River Water Ripple GPU shader over contiguous water bounding bands
	_hide_quad_pool(_water_pool)
	var min_wx := dims.x
	var max_wx := -1
	var min_wy := dims.y
	var max_wy := -1
	for y in range(dims.y):
		for x in range(dims.x):
			var td := str(tiles[y * dims.x + x].get("terrainDef", ""))
			if td.begins_with("Water"):
				min_wx = mini(min_wx, x)
				max_wx = maxi(max_wx, x)
				min_wy = mini(min_wy, y)
				max_wy = maxi(max_wy, y)
	if max_wx >= min_wx and not _water_pool.is_empty():
		var wq: ColorRect = _water_pool[0]
		var w_pos := origin + Vector2(float(min_wx), float(min_wy)) * scale
		var w_sz := Vector2(float(max_wx - min_wx + 1), float(max_wy - min_wy + 1)) * scale
		wq.position = w_pos
		wq.size = w_sz
		var wmat := wq.material as ShaderMaterial
		if wmat != null:
			wmat.set_shader_parameter("game_seconds", t_sec)
			wmat.set_shader_parameter("sun_glow", float(sky["sun_glow"]))
		wq.visible = true

	# C. Additive GPU Fire Glow shader quads over active fire cells
	_hide_quad_pool(_fire_pool)
	var fi_used := 0
	for y in range(dims.y):
		for x in range(dims.x):
			if fi_used >= _fire_pool.size():
				break
			var f_sz := float(tiles[y * dims.x + x].get("fire", 0.0))
			if f_sz > 0.05:
				var fq: ColorRect = _fire_pool[fi_used]
				var rad := (0.72 + clampf(f_sz, 0.2, 1.75) * 0.42) * scale
				var ctr := origin + Vector2(float(x) + 0.5, float(y) + 0.42) * scale
				fq.position = ctr - Vector2(rad, rad * 1.15)
				fq.size = Vector2(rad * 2.0, rad * 2.15)
				var fmat := fq.material as ShaderMaterial
				if fmat != null:
					fmat.set_shader_parameter("game_seconds", t_sec + float(x * 7 + y * 13) * 0.17)
					fmat.set_shader_parameter("fire_intensity", clampf(0.75 + f_sz * 0.55, 0.5, 1.6))
				fq.visible = true
				fi_used += 1

	# D. Additive GPU Fresnel Hex Energy Shield shader quads (Colonist Shield Belts, Mech Shield Domes, EMP Blasts)
	_hide_quad_pool(_shield_pool)
	var sh_used := 0
	# 1) Mech Shield Generator Domes (Bullets / Mortar)
	for y in range(dims.y):
		for x in range(dims.x):
			if sh_used >= _shield_pool.size():
				break
			var bld: Variant = tiles[y * dims.x + x].get("building")
			if bld is Dictionary:
				var bdn := str(bld.get("defName", ""))
				if (bdn == "ShieldGeneratorBullets" or bdn == "ShieldGeneratorMortar") and int(bld.get("empDisabledTicks", 0)) <= 0:
					var srad := float(bld.get("shieldRadius", 3.6)) * scale
					var ctr := origin + Vector2(float(x) + 0.5, float(y) + 0.5) * scale
					var sq: ColorRect = _shield_pool[sh_used]
					sq.position = ctr - Vector2(srad, srad)
					sq.size = Vector2(srad * 2.0, srad * 2.0)
					var smat := sq.material as ShaderMaterial
					if smat != null:
						var is_high := bdn == "ShieldGeneratorMortar"
						smat.set_shader_parameter("shield_color", Color(0.76, 0.34, 1.0, 0.85) if is_high else Color(0.24, 0.82, 1.0, 0.88))
						smat.set_shader_parameter("rim_color", Color(0.95, 0.78, 1.0, 1.0) if is_high else Color(0.76, 0.98, 1.0, 1.0))
						smat.set_shader_parameter("game_seconds", t_sec + float(sh_used) * 0.8)
						smat.set_shader_parameter("pulse_intensity", 1.15)
						smat.set_shader_parameter("hex_scale", 10.5)
						smat.set_shader_parameter("ring_only", 0.0)
					sq.visible = true
					sh_used += 1
	# 2) Colonist Personal Shield Belts (RimWorld.CompShield)
	for c in _state.get("colonists", []):
		if sh_used >= _shield_pool.size():
			break
		if not bool(c.get("dead", false)) and float(c.get("shieldEnergy", 0.0)) > 1.0:
			var srad_c := 0.82 * scale
			var ctr_c := origin + Vector2(float(c.get("x", 0.0)), float(c.get("y", 0.0))) * scale
			var sq_c: ColorRect = _shield_pool[sh_used]
			sq_c.position = ctr_c - Vector2(srad_c, srad_c)
			sq_c.size = Vector2(srad_c * 2.0, srad_c * 2.0)
			var smat_c := sq_c.material as ShaderMaterial
			if smat_c != null:
				smat_c.set_shader_parameter("shield_color", Color(0.28, 0.84, 1.0, 0.92))
				smat_c.set_shader_parameter("rim_color", Color(0.84, 0.98, 1.0, 1.0))
				smat_c.set_shader_parameter("game_seconds", t_sec + float(sh_used) * 0.5)
				smat_c.set_shader_parameter("pulse_intensity", 1.25)
				smat_c.set_shader_parameter("hex_scale", 5.5)
				smat_c.set_shader_parameter("ring_only", 0.0)
			sq_c.visible = true
			sh_used += 1
	# 3) EMP Blast expanding rings
	for eff in _state.get("effects", []):
		if sh_used >= _shield_pool.size():
			break
		if str(eff.get("kind", "")) == "emp_blast":
			var prog := clampf(float(eff.get("age", 0.0)) / maxf(0.1, float(eff.get("life", 1.0))), 0.0, 1.0)
			var erad := lerpf(1.2, float(eff.get("radius", 4.5)), prog) * scale
			var ectr := origin + Vector2(float(eff.get("x", 0.0)), float(eff.get("y", 0.0))) * scale
			var sq_e: ColorRect = _shield_pool[sh_used]
			sq_e.position = ectr - Vector2(erad, erad)
			sq_e.size = Vector2(erad * 2.0, erad * 2.0)
			var smat_e := sq_e.material as ShaderMaterial
			if smat_e != null:
				smat_e.set_shader_parameter("shield_color", Color(0.32, 0.92, 1.0, (1.0 - prog * 0.55) * 0.95))
				smat_e.set_shader_parameter("rim_color", Color(0.88, 1.0, 1.0, 1.0))
				smat_e.set_shader_parameter("game_seconds", t_sec * 1.6)
				smat_e.set_shader_parameter("pulse_intensity", 1.45)
				smat_e.set_shader_parameter("hex_scale", 12.0)
				smat_e.set_shader_parameter("ring_only", 1.0)
			sq_e.visible = true
			sh_used += 1

	# E. Additive GPU Orbital PowerBeam & Shockwave Ring shader quads
	_hide_quad_pool(_beam_pool)
	var bm_used := 0
	for eff in _state.get("effects", []):
		if bm_used >= _beam_pool.size():
			break
		var ek := str(eff.get("kind", ""))
		var prog := clampf(float(eff.get("age", 0.0)) / maxf(0.1, float(eff.get("life", 1.0))), 0.0, 1.0)
		var fade := clampf(1.0 - prog * 0.55, 0.25, 1.0)
		var ectr := origin + Vector2(float(eff.get("x", 0.0)), float(eff.get("y", 0.0))) * scale
		if ek == "orbital_beam":
			# Vertical orbital plasma shaft
			var bq: ColorRect = _beam_pool[bm_used]
			var bw := 3.6 * scale
			var bh := maxf(ectr.y + 1.2 * scale, 12.0 * scale)
			bq.position = Vector2(ectr.x - bw * 0.5, ectr.y - bh + 0.8 * scale)
			bq.size = Vector2(bw, bh)
			var bmat := bq.material as ShaderMaterial
			if bmat != null:
				bmat.set_shader_parameter("beam_core_color", Color(1.0, 0.98, 0.86, 1.0))
				bmat.set_shader_parameter("beam_outer_color", Color(1.0, 0.62, 0.18, 0.95))
				bmat.set_shader_parameter("game_seconds", t_sec)
				bmat.set_shader_parameter("beam_intensity", 1.45 * fade)
				bmat.set_shader_parameter("mode_shockwave", 0.0)
			bq.visible = true
			bm_used += 1
			# Ground impact shockwave ring
			if bm_used < _beam_pool.size():
				var sq2: ColorRect = _beam_pool[bm_used]
				var sr := lerpf(1.8, float(eff.get("radius", 4.4)), prog) * scale
				sq2.position = ectr - Vector2(sr, sr)
				sq2.size = Vector2(sr * 2.0, sr * 2.0)
				var bmat2 := sq2.material as ShaderMaterial
				if bmat2 != null:
					bmat2.set_shader_parameter("beam_core_color", Color(1.0, 0.96, 0.76, 1.0))
					bmat2.set_shader_parameter("beam_outer_color", Color(1.0, 0.58, 0.16, 0.92))
					bmat2.set_shader_parameter("game_seconds", t_sec)
					bmat2.set_shader_parameter("beam_intensity", 1.35 * fade)
					bmat2.set_shader_parameter("mode_shockwave", 1.0)
				sq2.visible = true
				bm_used += 1
		elif ek == "antigrain_blast" or ek == "explosion":
			var sq3: ColorRect = _beam_pool[bm_used]
			var sr3 := lerpf(1.2, float(eff.get("radius", 3.6)), prog) * scale
			sq3.position = ectr - Vector2(sr3, sr3)
			sq3.size = Vector2(sr3 * 2.0, sr3 * 2.0)
			var bmat3 := sq3.material as ShaderMaterial
			if bmat3 != null:
				var is_ag := ek == "antigrain_blast"
				bmat3.set_shader_parameter("beam_core_color", Color(1.0, 0.98, 0.88, 1.0))
				bmat3.set_shader_parameter("beam_outer_color", Color(0.84, 0.48, 1.0, 0.92) if is_ag else Color(1.0, 0.52, 0.14, 0.88))
				bmat3.set_shader_parameter("game_seconds", t_sec)
				bmat3.set_shader_parameter("beam_intensity", (1.45 if is_ag else 1.15) * fade)
				bmat3.set_shader_parameter("mode_shockwave", 1.0)
			sq3.visible = true
			bm_used += 1

	# F. Additive GPU Psychic Emanator / Crashed Psychic Ship / Defoliator / Starship Reactor Harmonic Pulse shader
	_hide_quad_pool(_psychic_pool)
	var ps_used := 0
	for y in range(dims.y):
		for x in range(dims.x):
			if ps_used >= _psychic_pool.size():
				break
			var bld_p: Variant = tiles[y * dims.x + x].get("building")
			if bld_p is Dictionary:
				var pdn := str(bld_p.get("defName", ""))
				if pdn in ["PsychicEmanator", "CrashedPsychicShipPart", "DefoliatorShipPart", "Ship_Reactor", "Gloomlight"]:
					var prad := 2.9 * scale
					var pcol1 := Color(0.56, 0.32, 1.0, 0.95)
					var pcol2 := Color(0.32, 0.92, 1.0, 1.0)
					if pdn == "Ship_Reactor":
						prad = 3.4 * scale
						pcol1 = Color(0.24, 0.78, 1.0, 0.95)
						pcol2 = Color(1.0, 0.86, 0.42, 1.0)
					elif pdn == "DefoliatorShipPart":
						prad = 3.2 * scale
						pcol1 = Color(0.46, 0.88, 0.24, 0.92)
						pcol2 = Color(0.84, 0.96, 0.36, 1.0)
					elif pdn == "CrashedPsychicShipPart":
						prad = 3.6 * scale
						pcol1 = Color(0.86, 0.26, 0.96, 0.95)
						pcol2 = Color(1.0, 0.46, 0.72, 1.0)
					elif pdn == "Gloomlight":
						prad = 1.9 * scale
						pcol1 = Color(0.28, 0.88, 0.74, 0.85)
						pcol2 = Color(0.68, 1.0, 0.92, 1.0)
					var pctr := origin + Vector2(float(x) + 0.5, float(y) + 0.5) * scale
					var pq: ColorRect = _psychic_pool[ps_used]
					pq.position = pctr - Vector2(prad, prad)
					pq.size = Vector2(prad * 2.0, prad * 2.0)
					var pmat := pq.material as ShaderMaterial
					if pmat != null:
						pmat.set_shader_parameter("primary_color", pcol1)
						pmat.set_shader_parameter("accent_color", pcol2)
						pmat.set_shader_parameter("game_seconds", t_sec + float(ps_used) * 0.7)
						pmat.set_shader_parameter("pulse_speed", 2.3)
						pmat.set_shader_parameter("intensity", 1.25)
					pq.visible = true
					ps_used += 1


func _is_rworld() -> bool:
	return _state.get("engineMode") == "rworld"


func set_state(state: Dictionary) -> void:
	_state = state
	queue_redraw()
	_sync_rea_gpu_shaders()


func set_tool(tool: String) -> void:
	if _tool != tool:
		_zone_origin = NO_CELL
		_zone_end = NO_CELL
	_tool = tool
	mouse_default_cursor_shape = Control.CURSOR_ARROW if tool == "select" else Control.CURSOR_CROSS
	queue_redraw()


func set_selected(ids: Array) -> void:
	_selected.clear()
	for id in ids:
		_selected[id] = true
	queue_redraw()


func set_selected_animal(aid: String) -> void:
	_selected_animal = aid
	queue_redraw()


func center_colony() -> void:
	if _is_rworld():
		_center = Vector2(15.8, 12.6)
		_zoom = 0.94
	else:
		_center = Vector2(23.5, 15.6)
		_zoom = 1.0
	_clamp_camera()
	queue_redraw()


func _load_rw_tex(rel_path: String) -> Texture2D:
	if rel_path.is_empty():
		return null
	if _rel_tex_cache.has(rel_path):
		return _rel_tex_cache[rel_path]
	if _defs_db == null:
		_defs_db = DefsDatabase.new()
	var tex := _defs_db.load_texture_from_path(RW_TEX_ROOT + rel_path)
	_rel_tex_cache[rel_path] = tex
	return tex


func _sprite_for_def(def_name: String, stuff: String = "", rot: int = 0) -> Texture2D:
	if def_name.is_empty() or not _is_rworld():
		return null
	if def_name == "Wall":
		var rel := "things/building/linked/wall/wall_atlas_bricks.png" if ("Blocks" in stuff or stuff == "Steel") else "things/building/linked/wall/wall_atlas_planks.png"
		return _load_rw_tex(rel)
	if def_name == "Cooler" and (rot % 2 == 1):
		var c_tex := _load_rw_tex("things/building/misc/tempcontrol/cooler_east.png")
		if c_tex != null:
			return c_tex
	if def_name == "Bed" and (rot % 2 == 1):
		var bd_tex := _load_rw_tex("things/building/furniture/bed/bed_east.png")
		if bd_tex != null:
			return bd_tex
	if BUILDING_TEX_MAP.has(def_name):
		var b_tex := _load_rw_tex(BUILDING_TEX_MAP[def_name])
		if b_tex != null:
			return b_tex
	if LINKED_ATLAS_MAP.has(def_name):
		var l_tex := _load_rw_tex(LINKED_ATLAS_MAP[def_name])
		if l_tex != null:
			return l_tex
	if ITEM_TEX_MAP.has(def_name):
		var i_tex := _load_rw_tex(ITEM_TEX_MAP[def_name])
		if i_tex != null:
			return i_tex
	if _def_tex_cache.has(def_name):
		return _def_tex_cache[def_name]
	if _defs_db == null:
		_defs_db = DefsDatabase.new()
	var td := _defs_db.get_def("ThingDef", def_name)
	var tp := str(td.get("graphicData", {}).get("texPath", ""))
	var tex: Texture2D = null
	if not tp.is_empty():
		var paths := _defs_db.resolve_texture_paths(tp)
		var best_path := ""
		for p in paths:
			var low := p.to_lower()
			if low.ends_with("m.png") or low.contains("menuicon"):
				continue
			if low.ends_with("_south.png") or low.ends_with("_b.png"):
				best_path = p
				break
			if best_path.is_empty():
				best_path = p
		if best_path.is_empty() and not paths.is_empty():
			best_path = paths[0]
		if not best_path.is_empty():
			tex = _defs_db.load_texture_from_path(best_path)
	_def_tex_cache[def_name] = tex
	return tex


func zoom_by(multiplier: float) -> void:
	_zoom_at(multiplier, size * 0.5)


func _process(delta: float) -> void:
	_clock += delta
	if _clock >= _next_frame:
		_next_frame = _clock + 0.05
		queue_redraw()
		_sync_rea_gpu_shaders()


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		if _panning:
			_center -= event.relative / _scale()
			_clamp_camera()
		_hover = _cell_at(event.position)
		if _zone_origin != NO_CELL:
			_zone_end = _cell_at(event.position, true)
		queue_redraw()
		accept_event()
	elif event is InputEventMouseButton:
		_handle_button(event)


func _handle_button(event: InputEventMouseButton) -> void:
	match event.button_index:
		MOUSE_BUTTON_MIDDLE:
			_panning = event.pressed
			mouse_default_cursor_shape = Control.CURSOR_DRAG if _panning else (Control.CURSOR_ARROW if _tool == "select" else Control.CURSOR_CROSS)
		MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN:
			if event.pressed:
				_zoom_at(1.15 if event.button_index == MOUSE_BUTTON_WHEEL_UP else 1.0 / 1.15, event.position)
		MOUSE_BUTTON_LEFT, MOUSE_BUTTON_RIGHT:
			if event.pressed and _is_rworld():
				for entry in _letter_rects:
					var lrect: Rect2 = entry["rect"]
					if lrect.has_point(event.position):
						letter_clicked.emit(entry["letter"], event.button_index == MOUSE_BUTTON_RIGHT)
						queue_redraw()
						accept_event()
						return
				if world_map_open:
					if event.button_index == MOUSE_BUTTON_LEFT:
						for wn in _world_node_rects:
							var wcenter: Vector2 = wn["center"]
							if event.position.distance_to(wcenter) <= float(wn["radius"]):
								world_node_clicked.emit(wn["node"])
								break
					queue_redraw()
					accept_event()
					return
				if minimap_visible and _minimap_rect.size.x > 10.0 and _minimap_rect.has_point(event.position):
					if event.button_index == MOUSE_BUTTON_LEFT:
						var dims_m := _dimensions()
						var rel_v := (event.position - _minimap_rect.position) / _minimap_rect.size
						_center = Vector2(rel_v.x * float(dims_m.x), rel_v.y * float(dims_m.y))
						_clamp_camera()
					queue_redraw()
					accept_event()
					return
			var cell := _cell_at(event.position)
			if event.button_index == MOUSE_BUTTON_LEFT and _is_zone_tool():
				if event.pressed:
					_zone_origin = cell
					_zone_end = cell
				elif _zone_origin != NO_CELL:
					zone_dragged.emit(_zone_origin, _cell_at(event.position, true))
					_zone_origin = NO_CELL
					_zone_end = NO_CELL
			elif event.pressed and cell != NO_CELL:
				tile_clicked.emit(cell, event.button_index, event.shift_pressed or event.ctrl_pressed)
		_:
			return
	queue_redraw()
	accept_event()


func _on_mouse_exited() -> void:
	_hover = NO_CELL
	if not Input.is_mouse_button_pressed(MOUSE_BUTTON_MIDDLE):
		_panning = false
	queue_redraw()


func _is_zone_tool() -> bool:
	return _tool in FARMS or _tool in STOCKPILES


func _dimensions() -> Vector2i:
	return Vector2i(int(_state.get("width", 48)), int(_state.get("height", 32)))


func _scale() -> float:
	return clampf(size.y / 19.0, 29.0, 38.0) * _zoom


func _zoom_at(multiplier: float, anchor: Vector2) -> void:
	if multiplier <= 0.0:
		return
	var offset := anchor - size * 0.5
	var world := _center + offset / _scale()
	_zoom = clampf(_zoom * multiplier, 0.45, 2.5)
	_center = world - offset / _scale()
	_clamp_camera()
	_hover = _cell_at(anchor)
	queue_redraw()


func _clamp_camera() -> void:
	var bounds := Vector2(_dimensions())
	var half := size / (_scale() * 2.0)
	_center.x = clampf(_center.x, half.x - 1.0, bounds.x - half.x + 1.0) if half.x < bounds.x * 0.5 else bounds.x * 0.5
	_center.y = clampf(_center.y, half.y - 1.0, bounds.y - half.y + 1.0) if half.y < bounds.y * 0.5 else bounds.y * 0.5


func _cell_at(point: Vector2, clamp_to_map: bool = false) -> Vector2i:
	var world := _center + (point - size * 0.5) / _scale()
	var cell := Vector2i(world.floor())
	var dims := _dimensions()
	if clamp_to_map:
		return cell.clamp(Vector2i.ZERO, dims - Vector2i.ONE)
	return cell if Rect2i(Vector2i.ZERO, dims).has_point(cell) else NO_CELL


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), VOID)
	_letter_rects.clear()
	_world_node_rects.clear()
	if _is_rworld() and world_map_open:
		_draw_rworld_world_map()
		_draw_rworld_letters()
		return
	var tiles: Array = _state.get("tiles", [])
	var dims := _dimensions()
	if tiles.size() != dims.x * dims.y:
		return
	var scale := _scale()
	var origin := size * 0.5 - _center * scale
	var start := _cell_at(Vector2.ZERO, true)
	var end := _cell_at(size, true)
	draw_set_transform(origin, 0.0, Vector2.ONE * scale)
	var region := Rect2i(start, end - start + Vector2i.ONE).grow(1).intersection(Rect2i(Vector2i.ZERO, dims))

	# Pass 1: Terrain & Zones
	for y in range(region.position.y, region.end.y):
		for x in range(region.position.x, region.end.x):
			var cell := Vector2i(x, y)
			_draw_ground(cell, tiles[y * dims.x + x], tiles, dims)

	# Pass 1b: R_world Blood & Dirt Filth splatters + Underground Mineral Ore Overlay
	if _is_rworld():
		for fl in _state.get("filth", []):
			var fc := Vector2i(int(fl.get("x", 0)), int(fl.get("y", 0)))
			if region.has_point(fc):
				_draw_rworld_filth(fc, fl)
		if overlay == "deep_ore":
			_draw_rworld_deep_ores(region)

	# Pass 2: Buildings, Plants, Crops, Designations, Fire
	for y in range(region.position.y, region.end.y):
		for x in range(region.position.x, region.end.x):
			var cell := Vector2i(x, y)
			var tile: Dictionary = tiles[y * dims.x + x]
			_draw_tile_contents(cell, tile, tiles, dims)

	if overlay == "power":
		_draw_power(tiles, dims, region)

	# Pass 3: Selected colonist paths
	for actor in _state.get("colonists", []):
		if _selected.has(actor.get("id", "")):
			_draw_route(actor)

	# Pass 4: Ground items (grouped per cell so stacked items offset neatly)
	var cell_item_index: Dictionary = {}
	for item in _state.get("items", []):
		var cell := Vector2i(int(item.get("x", 0)), int(item.get("y", 0)))
		if not region.has_point(cell):
			continue
		var slot := int(cell_item_index.get(cell, 0))
		cell_item_index[cell] = slot + 1
		if _is_rworld():
			_draw_rworld_item(cell, item, slot)
		else:
			_draw_resource(Vector2(cell) + Vector2(0.52, 0.56), str(item.get("type", "")), 0.26)

	# Pass 5: Y-Sorted Actors (Colonists, Raiders/Mechanoids, Prisoners, Animals, Visiting Trader + Pack Muffalo)
	var actors: Array = []
	for c in _state.get("colonists", []):
		actors.append({"data": c, "kind": "colonist"})
	for r in _state.get("raiders", []):
		actors.append({"data": r, "kind": "raider"})
	if _is_rworld():
		for al in _state.get("allies", []):
			actors.append({"data": al, "kind": "ally"})
		for pr in _state.get("prisoners", []):
			actors.append({"data": pr, "kind": "prisoner"})
		for rf in _state.get("refugees", []):
			actors.append({"data": rf, "kind": "refugee"})
		for a in _state.get("animals", []):
			actors.append({"data": a, "kind": "animal"})
		var visitor: Variant = _state.get("trade", {}).get("visitor")
		if visitor is Dictionary and visitor.has("x") and visitor.has("y"):
			actors.append({"data": visitor, "kind": "trader"})
			var pms: Variant = visitor.get("packMuffalos")
			if pms is Array and not pms.is_empty():
				for pm_idx in range(pms.size()):
					var pm_d: Dictionary = pms[pm_idx]
					actors.append({"data": {"x": float(pm_d.get("x", 0.0)), "y": float(pm_d.get("y", 0.0)), "species": "Muffalo", "sprite": "muffalo/muffalopack", "facing": "west", "name": "짐꾼 머팔로 #%d" % (pm_idx + 1) if pms.size() > 1 else "짐꾼 머팔로", "tamed": true, "pack": true}, "kind": "animal"})
			else:
				var pm: Variant = visitor.get("packMuffalo")
				if pm is Dictionary:
					actors.append({"data": {"x": float(pm.get("x", 0.0)), "y": float(pm.get("y", 0.0)), "species": "Muffalo", "sprite": "muffalo/muffalopack", "facing": "west", "name": "짐꾼 머팔로", "tamed": true, "pack": true}, "kind": "animal"})
			for gd in visitor.get("guards", []):
				if gd is Dictionary:
					actors.append({"data": {"name": str(gd.get("name", "상단 호위병")), "x": float(gd.get("x", 13.5)), "y": float(gd.get("y", 18.5)), "facing": str(gd.get("facing", "east")), "drafted": true, "weaponDef": "Gun_AssaultRifle", "appearance": {"gender": "male", "body_type": "male", "head_type": "male_average_normal", "hair_style": "bravo", "skin_color": "#e8c2a2", "hair_color": "#2f221b", "apparel_type": "duster", "apparel_color": "#3d6b7c"}}, "kind": "caravan_guard"})
	actors.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return float(a["data"].get("y", 0.0)) < float(b["data"].get("y", 0.0)))

	for entry in actors:
		var actor: Dictionary = entry["data"]
		var kind := str(entry["kind"])
		var location := Vector2(float(actor.get("x", 0.0)), float(actor.get("y", 0.0)))
		if not region.has_point(Vector2i(location.floor())):
			continue
		if _is_rworld():
			if kind == "animal":
				_draw_rworld_animal(actor, location)
			elif bool(actor.get("isMechanoid", false)):
				_draw_rworld_mechanoid(actor, location)
			elif bool(actor.get("isInsectoid", false)):
				_draw_rworld_insectoid(actor, location)
			else:
				_draw_rworld_pawn(actor, location, kind)
		else:
			_draw_pawn(actor, location, kind == "raider")

	# Pass 5b: Smoke Clouds, Arcing Mortar Shells & Skyfaller Drop Pods / Transport Pods in flight
	if _is_rworld():
		for smk in _state.get("smokeClouds", []):
			_draw_rworld_smoke_cloud(smk)
		for proj in _state.get("projectiles", []):
			_draw_rworld_projectile(proj)
		for dpod in _state.get("dropPods", []):
			_draw_rworld_drop_pod(dpod)

	# Pass 6: Combat, Explosion & Starship Launch Effects + REA FleckMaker Particles + Night Glow Pools + Room/Ancient Badges
	if _is_rworld():
		_draw_rworld_night_lights(tiles, dims, region)
		_draw_rworld_ancient_and_room_badges()
		_draw_rworld_flecks()
	for effect in _state.get("effects", []):
		_draw_effect(effect)

	_draw_target()
	draw_set_transform(Vector2.ZERO)

	# Pass 7: Screen-space Rain/Snow/Space Weather, Victory Banner, Tactical Minimap & Clickable RimWorld Letter Stack
	if _is_rworld() and _state.get("weather") == "rain":
		_draw_rworld_rain()
	elif _is_rworld() and _state.get("weather") == "snow":
		_draw_rworld_snow()
	elif _is_rworld() and _state.get("weather") == "storm":
		_draw_rworld_storm()
	if _is_rworld():
		_draw_rworld_space_condition()
	if _is_rworld() and bool(_state.get("victory", false)):
		_draw_rworld_victory_banner()
	if _is_rworld():
		_draw_rworld_letters()
		if minimap_visible:
			_draw_rworld_minimap(tiles, dims, start, end)

	if Rect2i(Vector2i.ZERO, dims).has_point(_hover):
		_draw_coordinate(_hover, tiles[_hover.y * dims.x + _hover.x])


func _noise(x: int, y: int, channel: int = 0) -> float:
	var sample := x * 173 + y * 919 + channel * 3091
	sample = ((sample ^ (sample >> 11)) * 15485863) & 0x7fffffff
	return float((sample ^ (sample >> 17)) & 1023) / 1023.0


func _water_at(cell: Vector2i, tiles: Array, dims: Vector2i) -> bool:
	return Rect2i(Vector2i.ZERO, dims).has_point(cell) and tiles[cell.y * dims.x + cell.x].get("terrain") == "water"


func _draw_rworld_filth(cell: Vector2i, fl: Dictionary) -> void:
	var pos := Vector2(cell)
	var kind := str(fl.get("kind", "blood"))
	var alpha := clampf(0.45 + float(fl.get("count", 1)) * 0.12, 0.45, 0.85)
	if kind == "firefoam":
		var fvariants: Array[String] = ["things/filth/firefoam/firefoama.png", "things/filth/firefoam/firefoamb.png", "things/filth/firefoam/firefoamc.png"]
		var ftex := _load_rw_tex(fvariants[int(fl.get("variant", 0)) % fvariants.size()])
		if ftex != null:
			draw_texture_rect(ftex, Rect2(pos + Vector2(0.02, 0.02), Vector2(0.96, 0.96)), false, Color(1.0, 0.93, 0.97, 0.92))
		else:
			draw_circle(pos + Vector2(0.5, 0.5), 0.34, Color(0.96, 0.88, 0.93, 0.85))
		return
	if kind == "rubble":
		var rtex := _load_rw_tex("things/filth/rubblerock/rubblea.png")
		if rtex != null:
			draw_texture_rect(rtex, Rect2(pos + Vector2(0.06, 0.06), Vector2(0.88, 0.88)), false, Color(0.28, 0.26, 0.24, alpha * 0.85))
		else:
			draw_circle(pos + Vector2(0.5, 0.5), 0.28, Color(0.24, 0.22, 0.20, alpha * 0.8))
		return
	var variants: Array[String] = ["things/filth/spatter/spattera.png", "things/filth/spatter/spatterb.png", "things/filth/spatter/spatterc.png"]
	var v_idx := int(fl.get("variant", 0)) % variants.size()
	var tex := _load_rw_tex(variants[v_idx])
	var tint := Color(0.56, 0.06, 0.06, alpha)
	if tex != null:
		draw_texture_rect(tex, Rect2(pos + Vector2(0.08, 0.08), Vector2(0.84, 0.84)), false, tint)
	else:
		draw_circle(pos + Vector2(0.5, 0.5), 0.24, tint)


func _draw_rworld_letters() -> void:
	var letters: Array = _state.get("letters", [])
	if letters.is_empty():
		return
	var font := ThemeDB.fallback_font
	var box_w := 134.0
	var box_h := 30.0
	var x0 := size.x - box_w - 12.0
	var y0 := 12.0
	for i in range(mini(letters.size(), 5)):
		var ltr: Dictionary = letters[i]
		var kind := str(ltr.get("kind", "info"))
		var bg := Color("#233b4a")
		var border := Color("#8cc4de")
		var fg := Color("#ebf4fa")
		match kind:
			"threat":
				bg = Color("#6e211b")
				border = Color("#f07665")
				fg = Color("#ffded8")
			"warning":
				bg = Color("#634418")
				border = Color("#ebb860")
				fg = Color("#fff0cf")
			"positive":
				bg = Color("#1b4d34")
				border = Color("#7ae0a5")
				fg = Color("#ddfbe8")
		var rect := Rect2(Vector2(x0, y0 + float(i) * (box_h + 6.0)), Vector2(box_w, box_h))
		_letter_rects.append({"rect": rect, "letter": ltr})
		draw_rect(Rect2(rect.position + Vector2(2.0, 2.0), rect.size), Color(0.0, 0.0, 0.0, 0.35))
		draw_rect(rect, bg)
		draw_rect(rect, border, false, 1.5)
		# Tiny RimWorld envelope glyph on the left
		var env_p := rect.position + Vector2(8.0, 8.0)
		draw_rect(Rect2(env_p, Vector2(18.0, 14.0)), border, false, 1.2)
		draw_line(env_p, env_p + Vector2(9.0, 8.0), border, 1.2, true)
		draw_line(env_p + Vector2(18.0, 0.0), env_p + Vector2(9.0, 8.0), border, 1.2, true)
		draw_string(font, rect.position + Vector2(32.0, 20.0), str(ltr.get("label", "알림")), HORIZONTAL_ALIGNMENT_LEFT, box_w - 38.0, 13, fg)


func _draw_rworld_victory_banner() -> void:
	var font := ThemeDB.fallback_font
	var msg := "★ 우주선 탈출 성공! 변방 행성 궤도 돌파 완료 ★"
	var tw := font.get_string_size(msg, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 18).x
	var bw := tw + 44.0
	var bh := 38.0
	var bx := (size.x - bw) * 0.5
	var by := 14.0
	draw_rect(Rect2(Vector2(bx + 3.0, by + 3.0), Vector2(bw, bh)), Color(0.0, 0.0, 0.0, 0.45))
	draw_rect(Rect2(Vector2(bx, by), Vector2(bw, bh)), Color(0.09, 0.28, 0.20, 0.94))
	draw_rect(Rect2(Vector2(bx, by), Vector2(bw, bh)), Color("#f2d06b"), false, 2.0)
	draw_string(font, Vector2(bx + 22.0, by + 25.0), msg, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 18, Color("#fff3c2"))


func _draw_rworld_night_lights(tiles: Array, dims: Vector2i, region: Rect2i) -> void:
	var sky_glow := float(_state.get("skyGlow", 0.85))
	var darkness := clampf((0.68 - sky_glow) / 0.56, 0.0, 1.0)
	var ship_info: Dictionary = _state.get("ship", {})
	var ship_active := str(ship_info.get("state", "none")) in ["charging", "ready", "launched"]
	if darkness <= 0.02 and not ship_active:
		return
	for y in range(region.position.y, region.end.y):
		for x in range(region.position.x, region.end.x):
			var tile: Dictionary = tiles[y * dims.x + x]
			var b: Variant = tile.get("building")
			if not (b is Dictionary) or not bool(b.get("complete", false)):
				continue
			var dn := str(b.get("defName", ""))
			var center := Vector2(float(x) + 0.5, float(y) + 0.5)
			if dn == "TorchLamp" or dn == "Campfire":
				var pulse := 0.90 + sin(_clock * 6.5 + float(x) * 1.3 + float(y)) * 0.10
				var alpha_k := lerpf(0.08, 0.34, darkness)
				draw_circle(center, 3.1 * pulse, Color(1.0, 0.68, 0.26, alpha_k * 0.42), true, -1.0, true)
				draw_circle(center, 1.85 * pulse, Color(1.0, 0.78, 0.36, alpha_k * 0.68), true, -1.0, true)
				draw_circle(center, 0.85 * pulse, Color(1.0, 0.92, 0.62, alpha_k), true, -1.0, true)
			elif dn == "Heater" and bool(b.get("powered", false)) and darkness > 0.1:
				draw_circle(center, 2.0, Color(1.0, 0.62, 0.28, 0.14 * darkness), true, -1.0, true)
			elif dn == "Ship_Reactor" and (ship_active or darkness > 0.15):
				var spulse := 0.92 + sin(_clock * 4.2) * 0.08
				var sa := 0.34 if ship_active else (0.18 * darkness)
				draw_circle(center, 3.4 * spulse, Color(0.28, 0.84, 1.0, sa * 0.45), true, -1.0, true)
				draw_circle(center, 1.9 * spulse, Color(0.55, 0.94, 1.0, sa * 0.75), true, -1.0, true)
			elif dn == "Ship_ComputerCore" and (ship_active or darkness > 0.15):
				draw_circle(center, 1.6, Color(0.45, 0.90, 1.0, 0.22 if ship_active else 0.12 * darkness), true, -1.0, true)
			elif dn == "SunLamp" and bool(b.get("powered", false)):
				draw_circle(center, 3.6, Color(1.0, 0.92, 0.68, 0.18), true, -1.0, true)
				draw_circle(center, 2.0, Color(1.0, 0.96, 0.82, 0.24), true, -1.0, true)
			elif dn == "Hive" or dn == "GlowPod":
				var gpulse := 0.88 + sin(_clock * 3.8 + float(x)) * 0.12
				draw_circle(center, 2.2 * gpulse, Color(0.45, 0.95, 0.35, 0.18), true, -1.0, true)


func _draw_rworld_world_map() -> void:
	# RimWorld Planet / Multi-Biome World Map View
	var font := ThemeDB.fallback_font
	draw_rect(Rect2(Vector2.ZERO, size), Color("#091016"))
	# Starfield
	for i in range(90):
		var sx := fposmod(float(i * 197 + 31) * 7.31, size.x)
		var sy := fposmod(float(i * 131 + 17) * 5.77, size.y)
		var br := 0.35 + float(i % 5) * 0.14
		draw_circle(Vector2(sx, sy), 1.0 + float(i % 2) * 0.6, Color(0.85, 0.92, 1.0, br))

	var center := size * 0.5 + Vector2(0.0, 6.0)
	var radius := minf(size.x, size.y) * 0.43
	# Outer atmospheric glow & ocean disc
	draw_circle(center, radius + 12.0, Color(0.24, 0.52, 0.74, 0.18), true, -1.0, true)
	draw_circle(center, radius + 5.0, Color(0.36, 0.68, 0.88, 0.28), true, -1.0, true)
	draw_circle(center, radius, Color("#183c54"), true, -1.0, true)

	# Stylized continent biome regions inside the planet globe
	_draw_planet_blob(center + Vector2(-radius * 0.04, -radius * 0.74), radius * 0.58, radius * 0.24, Color("#dce9f2")) # Polar IceSheet
	_draw_planet_blob(center + Vector2(-radius * 0.28, -radius * 0.44), radius * 0.44, radius * 0.23, Color("#3f6350")) # BorealForest
	_draw_planet_blob(center + Vector2(radius * 0.18, -radius * 0.36), radius * 0.38, radius * 0.22, Color("#4a6e54")) # Boreal/Tundra
	_draw_planet_blob(center + Vector2(-radius * 0.04, -radius * 0.02), radius * 0.66, radius * 0.30, Color("#607b47")) # TemperateForest heartland
	_draw_planet_blob(center + Vector2(radius * 0.38, radius * 0.08), radius * 0.34, radius * 0.24, Color("#96854d")) # AridShrubland
	_draw_planet_blob(center + Vector2(-radius * 0.36, radius * 0.16), radius * 0.34, radius * 0.22, Color("#8d7f4b")) # AridShrubland west
	_draw_planet_blob(center + Vector2(radius * 0.08, radius * 0.46), radius * 0.56, radius * 0.26, Color("#c9a86b")) # Southern Desert dunes
	_draw_planet_blob(center + Vector2(-radius * 0.02, radius * 0.78), radius * 0.42, radius * 0.14, Color("#cfdde8")) # South polar cap

	# Latitude & longitude globe arcs
	for lat: float in [-0.55, -0.22, 0.14, 0.48]:
		var ly: float = center.y + radius * lat
		var half_w: float = sqrt(maxf(0.0, radius * radius - pow(radius * lat, 2.0)))
		draw_line(Vector2(center.x - half_w, ly), Vector2(center.x + half_w, ly), Color(0.85, 0.92, 0.96, 0.10), 1.0, true)
	draw_arc(center, radius, 0.0, TAU, 72, Color("#73a8c8"), 2.2, true)

	# Biome region labels on globe (positioned clear of settlement nodes)
	var region_labels: Array = [
		[Vector2(-0.18, -0.78), "극지 빙상", Color("#1b3545")],
		[Vector2(0.06, -0.42), "아한대림", Color("#d7eedf")],
		[Vector2(-0.46, -0.05), "온대림 계곡", Color("#edf5d7")],
		[Vector2(-0.16, 0.48), "사막 지대", Color("#3d2d14")],
	]
	for rl in region_labels:
		var rp: Vector2 = center + rl[0] * radius
		var txt: String = rl[1]
		var tw := font.get_string_size(txt, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 12).x
		draw_string(font, rp - Vector2(tw * 0.5, 0.0), txt, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 12, rl[2])

	# Map world nodes to planet screen positions
	var nodes: Array = _state.get("worldNodes", [])
	var node_pos_by_id: Dictionary = {}
	for n in nodes:
		var nx := (float(n.get("nx", 0.5)) - 0.5) * 1.64
		var ny := (float(n.get("ny", 0.5)) - 0.5) * 1.62
		var p := center + Vector2(nx * radius, ny * radius)
		node_pos_by_id[str(n.get("id", ""))] = p

	# Dotted trade/caravan routes from Player Colony to settlements
	var col_p: Vector2 = node_pos_by_id.get("colony", center)
	for n in nodes:
		var nid := str(n.get("id", ""))
		if nid == "colony":
			continue
		var np: Vector2 = node_pos_by_id[nid]
		var nfac := str(n.get("faction", ""))
		var route_col := Color(1.0, 0.88, 0.36, 0.56) if nfac == "MineralSite" else (Color(0.95, 0.84, 0.55, 0.36) if nfac != "Pirate" else Color(0.92, 0.42, 0.36, 0.32))
		draw_dashed_line(col_p, np, route_col, 2.2 if nfac == "MineralSite" else 1.8, 7.0, true, true)

	# Draw world settlement nodes with extracted RimWorld icons
	var biome_short := {"TemperateForest": "온대림", "Desert": "사막", "AridShrubland": "건조지", "BorealForest": "아한대", "Tundra": "툰드라", "IceSheet": "빙상"}
	for n in nodes:
		var nid := str(n.get("id", ""))
		var np: Vector2 = node_pos_by_id[nid]
		var icon_k := str(n.get("icon", "settlement"))
		var fac := str(n.get("faction", ""))
		var tex_rel := "world/worldobjects/expanding/sites/preciouslump.png" if icon_k == "precious_lump" else ("world/currentmaptile.png" if icon_k == "current" else ("world/worldobjects/tribalsettlement.png" if icon_k == "tribal" else "world/worldobjects/defaultsettlement.png"))
		var tex := _load_rw_tex(tex_rel)
		var tint := Color("#ffd966") if fac == "MineralSite" else (Color("#88f0ff") if fac == "Player" else (Color("#e85d52") if fac == "Pirate" else (Color("#82d8ff") if fac == "Mechanoid" else (Color("#90e4a8") if fac in ["OutlanderCivil", "TribeCivil"] else Color("#f0c674")))))
		if fac == "Player":
			var pulse := 1.0 + sin(_clock * 4.5) * 0.14
			draw_arc(np, 23.0 * pulse, 0.0, TAU, 28, Color(0.55, 0.94, 1.0, 0.72), 2.2, true)
		elif fac == "MineralSite":
			var mpulse := 1.0 + sin(_clock * 5.2) * 0.15
			draw_circle(np, 24.0 * mpulse, Color(1.0, 0.86, 0.32, 0.24), true, -1.0, true)
			draw_arc(np, 23.0 * mpulse, 0.0, TAU, 28, Color(1.0, 0.88, 0.38, 0.88), 2.2, true)
		draw_circle(np, 16.0, Color(0.06, 0.10, 0.12, 0.82), true, -1.0, true)
		if tex != null:
			draw_texture_rect(tex, Rect2(np - Vector2(14.0, 14.0), Vector2(28.0, 28.0)), false, tint)
		else:
			draw_circle(np, 10.0, tint)
		_world_node_rects.append({"center": np, "radius": 22.0, "node": n})

		var b_ko := str(biome_short.get(str(n.get("biome", "")), str(n.get("biome", ""))))
		var label_txt := "%s · %s" % [str(n.get("name", "")), b_ko]
		var tw := font.get_string_size(label_txt, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 12).x
		var pill := Rect2(np + Vector2(-tw * 0.5 - 6.0, 18.0), Vector2(tw + 12.0, 18.0))
		draw_rect(pill, Color(0.07, 0.11, 0.13, 0.88))
		draw_rect(pill, tint, false, 1.1)
		draw_string(font, pill.position + Vector2(6.0, 13.0), label_txt, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 12, Color("#f4eee0"))

	# Draw live traveling caravans & transport pods along routes!
	var caravan_tex := _load_rw_tex("world/worldobjects/caravan.png")
	var pod_world_tex := _load_rw_tex("world/worldobjects/travelingtransportpods.png")
	for cv in _state.get("caravans", []):
		var dest_id := str(cv.get("destNodeId", "outlander"))
		var dp: Vector2 = node_pos_by_id.get(dest_id, center + Vector2(radius * 0.35, -radius * 0.1))
		var prog := clampf(float(cv.get("progress", 0.35)), 0.08, 0.95)
		var cp := col_p.lerp(dp, prog)
		var is_pod := bool(cv.get("isTransportPod", false))
		var line_col := Color("#6ef0ff") if is_pod else Color("#ffe27a")
		draw_line(col_p, cp, line_col, 2.8, true)
		draw_circle(cp, 15.0, Color("#7ae8ff") if is_pod else Color("#f4d678"), true, -1.0, true)
		draw_arc(cp, 15.5, 0.0, TAU, 24, Color("#0a222c") if is_pod else Color("#241b08"), 2.0, true)
		var icon_to_use := pod_world_tex if (is_pod and pod_world_tex != null) else caravan_tex
		if icon_to_use != null:
			draw_texture_rect(icon_to_use, Rect2(cp - Vector2(12.0, 12.0), Vector2(24.0, 24.0)), false, Color("#0d2229") if is_pod else Color("#1f1606"))
		var ctxt := ("%s %d%%" % ["수송포드 비행" if is_pod else "상단 이동", int(round(prog * 100.0))])
		var ctw := font.get_string_size(ctxt, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 12).x
		draw_rect(Rect2(cp + Vector2(-ctw * 0.5 - 5.0, -34.0), Vector2(ctw + 10.0, 18.0)), Color(0.06, 0.18, 0.24, 0.94) if is_pod else Color(0.20, 0.16, 0.05, 0.94))
		draw_rect(Rect2(cp + Vector2(-ctw * 0.5 - 5.0, -34.0), Vector2(ctw + 10.0, 18.0)), line_col, false, 1.0)
		draw_string(font, cp + Vector2(-ctw * 0.5, -21.0), ctxt, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 12, Color("#d4fbff") if is_pod else Color("#fff2b2"))

	# Top title bar & bottom legend card
	var header_txt := "변방 행성 월드맵  ·  현재 바이옴: %s  ·  거점 클릭 시 상단 파견 또는 바이옴 정착 전환" % str(_state.get("biomeLabel", "온대림"))
	draw_rect(Rect2(Vector2(14.0, 12.0), Vector2(size.x - 168.0, 30.0)), Color(0.08, 0.13, 0.16, 0.88))
	draw_rect(Rect2(Vector2(14.0, 12.0), Vector2(size.x - 168.0, 30.0)), Color("#628ca3"), false, 1.2)
	draw_string(font, Vector2(24.0, 32.0), header_txt, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 14, Color("#e8f2f8"))


func _draw_planet_blob(c: Vector2, rx: float, ry: float, col: Color) -> void:
	var pts := PackedVector2Array()
	for i in range(28):
		var a := float(i) * TAU / 28.0
		var wobble := 1.0 + sin(a * 3.0 + c.x * 0.03) * 0.07 + cos(a * 5.0 + c.y * 0.03) * 0.05
		pts.append(c + Vector2(cos(a) * rx * wobble, sin(a) * ry * wobble))
	draw_colored_polygon(pts, col)


func _draw_rworld_rain() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color(0.07, 0.14, 0.22, 0.13))
	var streak_col := Color(0.72, 0.84, 0.94, 0.34)
	var count := 95
	var phase := fposmod(_clock * 540.0, size.y + 80.0)
	for i in range(count):
		var rx := fposmod(float(i * 157 + 43) * 1.37 - phase * 0.28, size.x + 120.0) - 40.0
		var ry := fposmod(float(i * 97 + 19) * 3.11 + phase, size.y + 80.0) - 40.0
		var length := 18.0 + float(i % 3) * 7.0
		draw_line(Vector2(rx, ry), Vector2(rx - length * 0.28, ry + length), streak_col, 1.35, true)


func _draw_rworld_snow() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color(0.78, 0.88, 0.98, 0.08))
	var count := 115
	var fall := _clock * 115.0
	for i in range(count):
		var sway := sin(_clock * 2.1 + float(i) * 0.73) * 18.0
		var sx := fposmod(float(i * 173 + 29) * 2.13 + sway, size.x + 40.0) - 20.0
		var sy := fposmod(float(i * 113 + 11) * 3.07 + fall * (0.75 + float(i % 4) * 0.18), size.y + 40.0) - 20.0
		var r := 1.8 + float(i % 3) * 0.95
		draw_circle(Vector2(sx, sy), r, Color(0.95, 0.98, 1.0, 0.72), true, -1.0, true)


func _draw_rworld_storm() -> void:
	var flash := maxf(0.0, sin(_clock * 7.5) * sin(_clock * 3.1))
	draw_rect(Rect2(Vector2.ZERO, size), Color(0.18, 0.12, 0.30, 0.14 + flash * 0.10))
	if str(_state.get("gameCondition", "")).is_empty():
		var font := ThemeDB.fallback_font
		var banner := Rect2(Vector2(14.0, 12.0), Vector2(442.0, 34.0))
		draw_rect(banner, Color(0.14, 0.09, 0.24, 0.92))
		draw_rect(banner, Color("#c796ff"), false, 1.5)
		draw_string(font, banner.position + Vector2(14.0, 22.0), "⚡ 건조 뇌우 & 화염 폭풍(Flashstorm) · 연속 낙뢰 및 들불 주의!", HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, Color("#efe0ff"))


func _draw_rworld_deep_ores(region: Rect2i) -> void:
	var ores: Array = _state.get("deepOres", [])
	if ores.is_empty():
		return
	var pulse := 0.82 + sin(_clock * 4.2) * 0.18
	var labeled_defs: Dictionary = {}
	var ore_ko := {"Plasteel": "심층 플라스틸", "Uranium": "심층 우라늄", "Jade": "심층 비취"}
	for entry in ores:
		if not (entry is Dictionary):
			continue
		var ox := int(entry.get("x", -1))
		var oy := int(entry.get("y", -1))
		var cell := Vector2i(ox, oy)
		if not region.has_point(cell):
			continue
		var odn := str(entry.get("defName", "Plasteel"))
		var cnt := int(entry.get("count", 0))
		var col := Color("#4ce8ff")
		if odn == "Uranium":
			col = Color("#7af268")
		elif odn == "Jade":
			col = Color("#3ee8a5")
		var pos := Vector2(cell)
		draw_rect(Rect2(pos + Vector2(0.05, 0.05), Vector2(0.90, 0.90)), Color(col.r, col.g, col.b, 0.24 * pulse))
		draw_rect(Rect2(pos + Vector2(0.05, 0.05), Vector2(0.90, 0.90)), Color(col.r, col.g, col.b, 0.82), false, 0.045)
		var otex := _sprite_for_def(odn)
		if otex != null:
			draw_texture_rect(otex, Rect2(pos + Vector2(0.20, 0.18), Vector2(0.60, 0.60)), false, Color(1.0, 1.0, 1.0, 0.90))
		_draw_world_text(pos + Vector2(0.50, 0.86), str(cnt), Color("#f4fff8"), 15)
		if not labeled_defs.has(odn):
			labeled_defs[odn] = true
			var lbl := "%s (%d)" % [str(ore_ko.get(odn, odn)), cnt]
			_draw_name_pill(pos + Vector2(1.0, 2.26), lbl, Color(0.06, 0.20, 0.18, 0.92), col.lightened(0.25))


func _draw_rworld_space_condition() -> void:
	var cond := str(_state.get("gameCondition", ""))
	if cond.is_empty():
		return
	var font := ThemeDB.fallback_font
	if cond == "Eclipse":
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.14, 0.10, 0.30, 0.24))
		# Eclipsed corona emblem + banner at top-left
		var banner := Rect2(Vector2(14.0, 12.0), Vector2(406.0, 34.0))
		draw_rect(banner, Color(0.10, 0.08, 0.22, 0.92))
		draw_rect(banner, Color("#9d88ff"), false, 1.5)
		var corona_c := banner.position + Vector2(22.0, 17.0)
		var cpulse := 1.0 + sin(_clock * 3.5) * 0.12
		draw_circle(corona_c, 11.0 * cpulse, Color(0.68, 0.56, 1.0, 0.45), true, -1.0, true)
		draw_arc(corona_c, 9.0, 0.0, TAU, 24, Color("#ffd98e"), 1.8, true)
		draw_circle(corona_c + Vector2(1.5, -0.5), 7.5, Color("#0b0918"), true, -1.0, true)
		draw_string(font, banner.position + Vector2(40.0, 22.0), "개기 일식 진행 중 · 주간 태양광 차단 (풍력·지열 가동)", HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, Color("#ece4ff"))
	elif cond == "SolarFlare":
		var shimmer := 0.07 + absf(sin(_clock * 5.2)) * 0.06
		draw_rect(Rect2(Vector2.ZERO, Vector2(size.x, 86.0)), Color(1.0, 0.72, 0.24, shimmer))
		var banner := Rect2(Vector2(14.0, 12.0), Vector2(432.0, 34.0))
		draw_rect(banner, Color(0.26, 0.14, 0.05, 0.93))
		draw_rect(banner, Color("#ffbe55"), false, 1.6)
		draw_string(font, banner.position + Vector2(14.0, 22.0), "⚡ 태양 흑점 폭발 (EMP) · 모든 전기 설비·포탑 일시 마비!", HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, Color("#ffe9b8"))
	elif cond == "ToxicFallout":
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.30, 0.52, 0.12, 0.22))
		var fall := _clock * 68.0
		for i in range(72):
			var sway := sin(_clock * 1.6 + float(i) * 0.81) * 24.0
			var tx := fposmod(float(i * 191 + 37) * 2.27 + sway + fall * 0.35, size.x + 40.0) - 20.0
			var ty := fposmod(float(i * 127 + 19) * 3.13 + fall * (0.65 + float(i % 4) * 0.15), size.y + 40.0) - 20.0
			draw_circle(Vector2(tx, ty), 1.9 + float(i % 3) * 0.85, Color(0.76, 0.96, 0.36, 0.58), true, -1.0, true)
		var banner := Rect2(Vector2(14.0, 12.0), Vector2(458.0, 34.0))
		draw_rect(banner, Color(0.11, 0.22, 0.06, 0.93))
		draw_rect(banner, Color("#a6f24b"), false, 1.6)
		draw_string(font, banner.position + Vector2(14.0, 22.0), "☣ 독성 낙진 진행 중 · 야외 노출 시 독성 축적! 지붕 아래로 대피하세요", HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, Color("#e2ffb8"))
	elif cond == "ColdSnap":
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.52, 0.84, 1.0, 0.17))
		for i in range(60):
			var fx := fposmod(float(i * 181 + 23) * 2.41 + sin(_clock * 1.4 + float(i)) * 16.0, size.x + 20.0) - 10.0
			var fy := fposmod(float(i * 109 + 13) * 3.19 + _clock * 52.0, size.y + 20.0) - 10.0
			draw_circle(Vector2(fx, fy), 2.1, Color(0.84, 0.96, 1.0, 0.65), true, -1.0, true)
		var banner := Rect2(Vector2(14.0, 12.0), Vector2(448.0, 34.0))
		draw_rect(banner, Color(0.06, 0.18, 0.28, 0.93))
		draw_rect(banner, Color("#7ad8ff"), false, 1.6)
		draw_string(font, banner.position + Vector2(14.0, 22.0), "❄ 기습 한파 진행 중 (%.0f°C) · 노지 냉해! 실내 전열기·온실 가동" % float(_state.get("outsideTemperature", -3.0)), HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, Color("#dcf4ff"))
	elif cond == "HeatWave":
		draw_rect(Rect2(Vector2.ZERO, size), Color(1.0, 0.50, 0.12, 0.16))
		for i in range(26):
			var wy := fposmod(float(i) * 38.0 - _clock * 26.0, size.y)
			var wx := fposmod(float(i * 137) * 2.3, size.x - 120.0)
			draw_line(Vector2(wx, wy), Vector2(wx + 95.0, wy + sin(_clock * 4.0 + float(i)) * 4.0), Color(1.0, 0.82, 0.42, 0.20), 1.6, true)
		var banner := Rect2(Vector2(14.0, 12.0), Vector2(466.0, 34.0))
		draw_rect(banner, Color(0.30, 0.12, 0.04, 0.93))
		draw_rect(banner, Color("#ff9d47"), false, 1.6)
		draw_string(font, banner.position + Vector2(14.0, 22.0), "☀ 극심한 폭염 진행 중 (%.0f°C) · 열사병 주의! 냉방기·수동 냉각기 가동" % float(_state.get("outsideTemperature", 42.0)), HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, Color("#ffe6c7"))
	elif cond == "VolcanicWinter":
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.18, 0.19, 0.22, 0.28))
		var ash_fall := _clock * 46.0
		for i in range(85):
			var ax := fposmod(float(i * 193 + 31) * 2.19 + sin(_clock * 1.1 + float(i) * 0.7) * 20.0 + ash_fall * 0.45, size.x + 30.0) - 15.0
			var ay := fposmod(float(i * 131 + 17) * 3.07 + ash_fall * (0.7 + float(i % 4) * 0.14), size.y + 30.0) - 15.0
			draw_circle(Vector2(ax, ay), 1.8 + float(i % 3) * 0.7, Color(0.72, 0.70, 0.68, 0.56), true, -1.0, true)
		var banner := Rect2(Vector2(14.0, 12.0), Vector2(468.0, 34.0))
		draw_rect(banner, Color(0.14, 0.14, 0.17, 0.93))
		draw_rect(banner, Color("#b8b2a8"), false, 1.6)
		draw_string(font, banner.position + Vector2(14.0, 22.0), "🌋 화산 겨울 진행 중 (%.0f°C · 일조량 48%%) · 화산재 일조 감소·수력/온실 가동" % float(_state.get("outsideTemperature", 14.0)), HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, Color("#ece8e0"))
	elif cond == "Aurora":
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.12, 0.48, 0.42, 0.14))
		# Shimmering multi-ribbon Aurora Borealis curtains across upper sky!
		var aurora_cols: Array[Color] = [
			Color(0.24, 0.98, 0.68, 0.24),
			Color(0.28, 0.88, 1.0, 0.20),
			Color(0.72, 0.42, 1.0, 0.18),
		]
		for band in range(aurora_cols.size()):
			var acol: Color = aurora_cols[band]
			for sx_i in range(0, int(size.x), 14):
				var fx := float(sx_i)
				var wave := sin(fx * 0.014 + _clock * (1.2 + float(band) * 0.35) + float(band) * 1.7) * 28.0 + cos(fx * 0.029 - _clock * 0.8) * 14.0
				var y_top := 12.0 + float(band) * 26.0 + wave * 0.45
				var curtain_h := 96.0 + sin(fx * 0.022 + _clock * 1.9 + float(band)) * 34.0
				draw_line(Vector2(fx, maxf(0.0, y_top)), Vector2(fx + 4.0, y_top + curtain_h), acol, 12.0, true)
		var banner := Rect2(Vector2(14.0, 12.0), Vector2(468.0, 34.0))
		draw_rect(banner, Color(0.06, 0.22, 0.20, 0.93))
		draw_rect(banner, Color("#62f7c4"), false, 1.6)
		draw_string(font, banner.position + Vector2(14.0, 22.0), "🌌 밤하늘 극광(Aurora) 출현 · 찬란한 오로라 감상으로 기분 +14 상승!", HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, Color("#dcfff2"))
	elif cond == "PsychicDroneHigh":
		var pulse_d := 0.10 + absf(sin(_clock * 3.4)) * 0.08
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.45, 0.10, 0.38, pulse_d))
		for ri_d in range(3):
			var rprog := fposmod(_clock * 0.38 + float(ri_d) / 3.0, 1.0)
			draw_arc(size * 0.5, rprog * maxf(size.x, size.y) * 0.62, 0.0, TAU, 56, Color(0.92, 0.36, 0.82, (1.0 - rprog) * 0.26), 2.2, true)
		var banner := Rect2(Vector2(14.0, 12.0), Vector2(492.0, 34.0))
		draw_rect(banner, Color(0.26, 0.07, 0.24, 0.94))
		draw_rect(banner, Color("#f272e4"), false, 1.6)
		draw_string(font, banner.position + Vector2(14.0, 22.0), "🧠 고강도 정신 드론(-22 기분) · 정신 은박 투구(Psychic Foil Helmet)로 90%% 차폐!", HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, Color("#ffdbfa"))


func _draw_rworld_ancient_and_room_badges() -> void:
	var ad: Dictionary = _state.get("ancientDanger", {})
	if str(ad.get("state", "none")) == "sealed":
		var r_arr: Array = ad.get("rect", [])
		if r_arr.size() >= 4:
			var ac := Vector2(float(r_arr[0]) + float(r_arr[2]) * 0.5, float(r_arr[1]) + float(r_arr[3]) * 0.5)
			var pulse := 0.85 + sin(_clock * 4.0) * 0.15
			draw_circle(ac, 1.8 * pulse, Color(0.68, 0.36, 0.95, 0.18), true, -1.0, true)
			var pill_pos := ac + (Vector2(0.0, -1.55) if overlay == "beauty" else Vector2.ZERO)
			_draw_name_pill(pill_pos, "⚠ 고대 위험 유적 (미개봉)", Color(0.24, 0.11, 0.32, 0.90), Color("#e6b8ff"))
	if overlay == "beauty":
		var role_ko := {
			"DiningRoom": "호화 식당", "RecRoom": "휴게실", "Bedroom": "침실", "Barracks": "생활관",
			"Hospital": "의무실", "PrisonCell": "감방", "Laboratory": "연구실", "Kitchen": "조리실",
			"Workshop": "작업장", "AncientShrine": "고대 석실", "Room": "실내",
		}
		for rm in _state.get("rooms", []):
			var imp := float(rm.get("impressiveness", 0.0))
			var rk := str(rm.get("role", "Room"))
			var r_lbl := str(role_ko.get(rk, rk))
			var tier_lbl := str(rm.get("label", ""))
			var p_bg := Color(0.26, 0.20, 0.06, 0.90) if imp >= 110.0 else (Color(0.09, 0.26, 0.18, 0.88) if imp >= 60.0 else Color(0.14, 0.18, 0.20, 0.86))
			var p_fg := Color("#ffe68a") if imp >= 110.0 else (Color("#98f0b8") if imp >= 60.0 else Color("#d6e2e8"))
			_draw_name_pill(Vector2(float(rm.get("cx", 0.0)), float(rm.get("cy", 0.0))), "%s · %s (%.0f)" % [r_lbl, tier_lbl, imp], p_bg, p_fg)


func _draw_rworld_minimap(tiles: Array, dims: Vector2i, cam_start: Vector2i, cam_end: Vector2i) -> void:
	if dims.x <= 0 or dims.y <= 0:
		return
	var map_w := 158.0
	var map_h := roundf(map_w * float(dims.y) / float(dims.x))
	var mpos := Vector2(size.x - map_w - 12.0, size.y - map_h - 12.0)
	_minimap_rect = Rect2(mpos, Vector2(map_w, map_h))
	draw_rect(Rect2(mpos - Vector2(3.0, 20.0), Vector2(map_w + 6.0, map_h + 23.0)), Color(0.07, 0.10, 0.09, 0.92))
	draw_rect(Rect2(mpos - Vector2(3.0, 20.0), Vector2(map_w + 6.0, map_h + 23.0)), Color("#657a68"), false, 1.3)
	draw_string(ThemeDB.fallback_font, mpos + Vector2(3.0, -5.0), "전술 미니맵 (클릭 이동)", HORIZONTAL_ALIGNMENT_LEFT, map_w, 11, Color("#cfe0d2"))

	var cw := map_w / float(dims.x)
	var ch := map_h / float(dims.y)
	for y in range(dims.y):
		for x in range(dims.x):
			var t: Dictionary = tiles[y * dims.x + x]
			var td := str(t.get("terrainDef", "Soil"))
			var col := Color("#46543b")
			if td == "WaterShallow":
				col = Color("#2b606b")
			elif td == "Sand" or td == "SoftSand":
				col = Color("#baa06a")
			elif td == "Ice":
				col = Color("#cce0ee")
			elif td == "CarpetRed":
				col = Color("#982d32")
			elif td == "SterileTile":
				col = Color("#b8e6ec")
			elif td == "TileMarble":
				col = Color("#dfd8cc")
			elif td == "AncientTile" or td == "PavedTile":
				col = Color("#5b6870")
			elif td == "Bridge":
				col = Color("#9c7850")
			elif td == "WoodPlankFloor":
				col = Color("#7d6448")
			var b: Variant = t.get("building")
			if b is Dictionary and bool(b.get("complete", false)):
				var bdn := str(b.get("defName", ""))
				if bdn.begins_with("Ship_"):
					col = Color("#5ceeff")
				elif bool(b.get("hostileSiege", false)):
					col = Color("#ff5e52")
				elif bdn == "GeothermalGenerator" or bdn == "WindTurbine" or bdn == "WatermillGenerator" or bdn == "VanometricPowerCell":
					col = Color("#6ef5b8")
				elif bdn == "PsychicEmanator":
					col = Color("#7cf2ff")
				elif bdn == "DeepDrill" or bdn == "GroundPenetratingScanner" or bdn == "LongRangeMineralScanner":
					col = Color("#4be8ff")
				elif bdn == "DrugLab" or bdn == "NutrientPasteDispenser" or bdn == "Hopper":
					col = Color("#7ef5d8")
				elif bdn == "DefoliatorShipPart":
					col = Color("#96e84e")
				elif bdn in ["MineableSilver", "MineableUranium", "MineableJade", "MineablePlasteel", "ShipChunk"]:
					col = Color("#dce8f2")
				elif bdn == "Turret_Autocannon" or bdn == "Turret_Sniper" or bdn == "Turret_RocketswarmLauncher":
					col = Color("#ffd268")
				elif bdn in ["HiTechResearchBench", "FabricationBench", "MultiAnalyzer"]:
					col = Color("#72f0ff")
				elif bdn == "FirefoamPopper":
					col = Color("#ff9ec4")
				elif bdn in ["ShieldGeneratorMortar", "ShieldGeneratorBullets", "Turret_AutoMiniTurret"]:
					col = Color("#ff5e52")
				elif bdn in ["BiofuelRefinery", "ChemfuelPoweredGenerator", "WoodFiredGenerator"]:
					col = Color("#ffbe55")
				elif bdn == "Hive" or bdn == "GlowPod":
					col = Color("#8cf24b")
				elif bdn == "HydroponicsBasin":
					col = Color("#64d46e")
				elif bdn == "CrashedPsychicShipPart":
					col = Color("#e85cff")
				elif bdn == "AncientCryptosleepCasket":
					col = Color("#cf8eff")
				elif bdn == "Wall" or bdn == "Granite":
					col = Color("#b8afa0")
			draw_rect(Rect2(mpos + Vector2(float(x) * cw, float(y) * ch), Vector2(cw + 0.6, ch + 0.6)), col)

	for ani in _state.get("animals", []):
		var ap := mpos + Vector2(float(ani.get("x", 0.0)) * cw, float(ani.get("y", 0.0)) * ch)
		draw_circle(ap, 1.8, Color("#e2cb7e"))
	for col_p in _state.get("colonists", []):
		if not bool(col_p.get("dead", false)):
			var cp := mpos + Vector2(float(col_p.get("x", 0.0)) * cw, float(col_p.get("y", 0.0)) * ch)
			draw_circle(cp, 2.6, Color("#6ef592"))
	for al_p in _state.get("allies", []):
		if not bool(al_p.get("dead", false)):
			var alp := mpos + Vector2(float(al_p.get("x", 0.0)) * cw, float(al_p.get("y", 0.0)) * ch)
			draw_circle(alp, 2.6, Color("#5ee8ff"))
	for rd_p in _state.get("raiders", []):
		if not bool(rd_p.get("dead", false)):
			var rp := mpos + Vector2(float(rd_p.get("x", 0.0)) * cw, float(rd_p.get("y", 0.0)) * ch)
			draw_circle(rp, 2.8, Color("#ff5447"))

	var vp_pos := mpos + Vector2(float(cam_start.x) * cw, float(cam_start.y) * ch)
	var vp_sz := Vector2(float(maxi(1, cam_end.x - cam_start.x + 1)) * cw, float(maxi(1, cam_end.y - cam_start.y + 1)) * ch)
	draw_rect(Rect2(vp_pos, vp_sz).intersection(_minimap_rect), Color(1.0, 0.95, 0.78, 0.90), false, 1.3)


func _draw_ground(cell: Vector2i, tile: Dictionary, tiles: Array, dims: Vector2i) -> void:
	var pos := Vector2(cell)
	var terrain = tile.get("terrain", "grass")
	var noise := _noise(cell.x, cell.y)

	if _is_rworld():
		_draw_rworld_ground(cell, tile, tiles, dims, noise)
		return

	var patch := (sin(cell.x * 0.38 + cell.y * 0.16) + cos(cell.y * 0.47 - cell.x * 0.19)) * 0.028
	var shade := Color("#879064").lerp(Color("#68764d"), 0.28 + noise * 0.27 + patch * 4.0)
	match terrain:
		"water":
			shade = Color("#396669").lerp(Color("#2d5359"), noise * 0.40)
		"stone":
			shade = Color("#838579").lerp(Color("#686e61"), noise * 0.65)
		"soil":
			shade = Color("#93805c").lerp(Color("#807151"), noise * 0.65)
	if tile.get("roofed", false):
		shade = Color("#70674f")
	if tile.get("burned", false):
		shade = shade.lerp(Color("#49473d"), 0.62)
	draw_rect(Rect2(pos, Vector2.ONE * 1.011), shade)
	var zone = tile.get("zone")
	if zone == "farm":
		draw_rect(Rect2(pos + Vector2.ONE * 0.035, Vector2.ONE * 0.93), Color("#6a543a"))
		for row in range(4):
			var y := 0.15 + row * 0.22
			_stroke(pos, Vector2(0.06, y), Vector2(0.94, y + 0.02), Color("#9a7c4b"), 0.045)
	elif zone == "stockpile":
		draw_rect(Rect2(pos + Vector2.ONE * 0.04, Vector2.ONE * 0.92), Color("#62736a"))
		draw_rect(Rect2(pos + Vector2.ONE * 0.065, Vector2.ONE * 0.87), Color("#9bab92"), false, 0.025)
		_stroke(pos, Vector2(0.12, 0.78), Vector2(0.78, 0.12), Color("#819186"), 0.035)
		_stroke(pos, Vector2(0.35, 0.88), Vector2(0.88, 0.35), Color("#819186"), 0.035)
	elif terrain == "water":
		_draw_water(cell, tiles, dims, noise)
	elif tile.get("roofed", false):
		for index in range(4):
			var y := 0.1 + index * 0.25
			_stroke(pos, Vector2(0.0, y), Vector2(1.0, y), Color("#857458"), 0.023)
	elif terrain == "stone":
		_stroke(pos, Vector2(0.03, 0.39), Vector2(0.45, 0.51), shade.darkened(0.18), 0.025)
		_stroke(pos, Vector2(0.45, 0.51), Vector2(0.94, 0.25), shade.darkened(0.18), 0.025)
	else:
		_draw_ground_marks(cell, shade, terrain == "grass")
	if overlay == "temperature":
		var temperature := float(tile.get("temperature", _state.get("outsideTemperature", 19.0)))
		var transparent_heat := Color("#4fa8d7").lerp(Color("#e2a14b"), inverse_lerp(0.0, 32.0, clampf(temperature, 0.0, 32.0)))
		transparent_heat.a = 0.42 if tile.get("roofed", false) else 0.21
		draw_rect(Rect2(pos, Vector2.ONE), transparent_heat)
	if grid_visible:
		draw_rect(Rect2(pos, Vector2.ONE), Color(0.08, 0.11, 0.09, 0.27), false, 0.024)


func _draw_rworld_ground(cell: Vector2i, tile: Dictionary, tiles: Array, dims: Vector2i, noise: float) -> void:
	var pos := Vector2(cell)
	var t_def := str(tile.get("terrainDef", "Soil"))
	var sky_glow := float(_state.get("skyGlow", 0.85))
	var rain_dim := 0.90 if _state.get("weather") == "rain" else 1.0
	var is_roofed := bool(tile.get("roofed", false))
	var night_k := clampf((0.65 - sky_glow) / 0.55, 0.0, 1.0)
	var ambient := 0.98 if is_roofed else lerpf(0.46, 1.0, sky_glow) * rain_dim
	var cool_r := 1.0 if is_roofed else lerpf(1.0, 0.74, night_k)
	var cool_g := 1.0 if is_roofed else lerpf(1.0, 0.84, night_k)
	var cool_b := 1.0 if is_roofed else lerpf(1.0, 1.18, night_k)

	if t_def == "WaterShallow" or tile.get("terrain") == "water":
		var w_col := Color("#366770").lerp(Color("#2a545d"), noise * 0.35)
		w_col = Color(w_col.r * ambient * cool_r, w_col.g * ambient * cool_g, w_col.b * ambient * cool_b, 1.0)
		draw_rect(Rect2(pos, Vector2.ONE * 1.012), w_col)
		_draw_water(cell, tiles, dims, noise)
	else:
		var rel := str(TERRAIN_TEX_MAP.get(t_def, "terrain/surfaces/soil.png"))
		var tex := _load_rw_tex(rel)
		if tex != null:
			var tw := float(tex.get_width())
			var th := float(tex.get_height())
			var sub_w := tw / 8.0
			var sub_h := th / 8.0
			var sx := float(cell.x % 8) * sub_w
			var sy := float(cell.y % 8) * sub_h
			var tint := Color(ambient * cool_r, ambient * cool_g, ambient * cool_b, 1.0)
			if t_def == "WoodPlankFloor":
				tint = Color(0.92 * ambient * cool_r, 0.80 * ambient * cool_g, 0.64 * ambient * cool_b, 1.0)
			elif t_def == "Bridge":
				tint = Color(0.88 * ambient * cool_r, 0.72 * ambient * cool_g, 0.52 * ambient * cool_b, 1.0)
			elif t_def == "SoilRich":
				tint = Color(0.86 * ambient * cool_r, 0.82 * ambient * cool_g, 0.74 * ambient * cool_b, 1.0)
			elif t_def == "Soil":
				tint = Color(0.88 * ambient * cool_r, 0.93 * ambient * cool_g, 0.78 * ambient * cool_b, 1.0)
			elif t_def == "Sand":
				tint = Color(0.98 * ambient * cool_r, 0.91 * ambient * cool_g, 0.74 * ambient * cool_b, 1.0)
			elif t_def == "SoftSand":
				tint = Color(1.02 * ambient * cool_r, 0.94 * ambient * cool_g, 0.77 * ambient * cool_b, 1.0)
			elif t_def == "Ice":
				tint = Color(0.86 * ambient * cool_r, 0.95 * ambient * cool_g, 1.02 * ambient * cool_b, 1.0)
			elif t_def == "PavedTile":
				tint = Color(0.76 * ambient * cool_r, 0.80 * ambient * cool_g, 0.84 * ambient * cool_b, 1.0)
			elif t_def == "CarpetRed":
				tint = Color(0.84 * ambient * cool_r, 0.25 * ambient * cool_g, 0.28 * ambient * cool_b, 1.0)
			elif t_def == "SterileTile":
				tint = Color(0.86 * ambient * cool_r, 0.96 * ambient * cool_g, 0.99 * ambient * cool_b, 1.0)
			elif t_def == "TileMarble":
				tint = Color(0.95 * ambient * cool_r, 0.92 * ambient * cool_g, 0.87 * ambient * cool_b, 1.0)
			elif t_def == "AncientTile":
				tint = Color(0.68 * ambient * cool_r, 0.74 * ambient * cool_g, 0.78 * ambient * cool_b, 1.0)
			elif t_def == "Gravel":
				tint = Color(0.84 * ambient * cool_r, 0.84 * ambient * cool_g, 0.82 * ambient * cool_b, 1.0)
			if _state.get("weather") == "snow" and not is_roofed:
				tint = tint.lerp(Color(0.90, 0.95, 1.0, 1.0), 0.28)
			draw_texture_rect_region(tex, Rect2(pos, Vector2.ONE * 1.012), Rect2(sx, sy, sub_w, sub_h), tint)
			if t_def == "Bridge":
				if _water_at(cell + Vector2i.UP, tiles, dims):
					draw_rect(Rect2(pos + Vector2(0.0, 0.01), Vector2(1.01, 0.09)), Color("#543d25"))
					draw_line(pos + Vector2(0.0, 0.09), pos + Vector2(1.01, 0.09), Color("#b58c5c"), 0.025, true)
					draw_rect(Rect2(pos + Vector2(0.14, 0.0), Vector2(0.10, 0.12)), Color("#3d2b19"))
					draw_rect(Rect2(pos + Vector2(0.76, 0.0), Vector2(0.10, 0.12)), Color("#3d2b19"))
				if _water_at(cell + Vector2i.DOWN, tiles, dims):
					draw_rect(Rect2(pos + Vector2(0.14, 0.90), Vector2(0.11, 0.22)), Color("#45311d"))
					draw_rect(Rect2(pos + Vector2(0.75, 0.90), Vector2(0.11, 0.22)), Color("#45311d"))
					draw_rect(Rect2(pos + Vector2(0.0, 0.90), Vector2(1.01, 0.09)), Color("#543d25"))
					draw_line(pos + Vector2(0.0, 0.90), pos + Vector2(1.01, 0.90), Color("#b58c5c"), 0.025, true)
		else:
			draw_rect(Rect2(pos, Vector2.ONE * 1.012), Color("#7a8458") * ambient)

	var zone = tile.get("zone")
	if zone == "farm":
		draw_rect(Rect2(pos + Vector2.ONE * 0.03, Vector2.ONE * 0.94), Color(0.35, 0.56, 0.24, 0.28))
		draw_rect(Rect2(pos + Vector2.ONE * 0.04, Vector2.ONE * 0.92), Color(0.62, 0.86, 0.45, 0.55), false, 0.032)
		for row in range(3):
			var fy := 0.24 + row * 0.26
			_stroke(pos, Vector2(0.10, fy), Vector2(0.90, fy), Color(0.30, 0.22, 0.14, 0.45), 0.04)
	elif zone == "stockpile":
		draw_rect(Rect2(pos + Vector2.ONE * 0.03, Vector2.ONE * 0.94), Color(0.33, 0.54, 0.64, 0.25))
		draw_rect(Rect2(pos + Vector2.ONE * 0.045, Vector2.ONE * 0.91), Color(0.66, 0.84, 0.90, 0.65), false, 0.030)

	if overlay == "temperature":
		var temperature := float(tile.get("temperature", _state.get("outsideTemperature", 19.0)))
		var transparent_heat := Color("#4fa8d7").lerp(Color("#e2a14b"), inverse_lerp(0.0, 32.0, clampf(temperature, 0.0, 32.0)))
		transparent_heat.a = 0.45 if tile.get("roofed", false) else 0.24
		draw_rect(Rect2(pos, Vector2.ONE), transparent_heat)
	elif overlay == "beauty" and bool(tile.get("roofed", false)):
		var r_imp := float(tile.get("roomImpressiveness", 0.0))
		var b_col := Color("#4a6478").lerp(Color("#54d88c"), clampf(r_imp / 90.0, 0.0, 1.0))
		if r_imp >= 100.0:
			b_col = b_col.lerp(Color("#f7d45e"), clampf((r_imp - 90.0) / 55.0, 0.0, 1.0))
		b_col.a = 0.34
		draw_rect(Rect2(pos, Vector2.ONE), b_col)
	elif overlay == "mapgen":
		var el := float(tile.get("elevation", 0.35))
		var ft := float(tile.get("fertility", 0.55))
		var cv := float(tile.get("cave", 0.0))
		var m_col: Color
		if cv > 0.01:
			m_col = Color(0.16, 0.88, 1.0, 0.52)
		elif el >= 0.64:
			m_col = Color("#e06a3b").lerp(Color("#ff3252"), clampf((el - 0.64) / 0.45, 0.0, 1.0))
			m_col.a = 0.48
		elif el >= 0.45:
			m_col = Color("#8bc34a").lerp(Color("#f4b942"), clampf((el - 0.45) / 0.19, 0.0, 1.0))
			m_col.a = 0.34
		else:
			m_col = Color("#2e7d6f").lerp(Color("#76e060"), clampf(ft, 0.0, 1.0))
			m_col.a = 0.32
		draw_rect(Rect2(pos, Vector2.ONE), m_col)
		if cv > 0.01:
			draw_rect(Rect2(pos + Vector2.ONE * 0.05, Vector2.ONE * 0.90), Color(0.55, 0.98, 1.0, 0.85), false, 0.05)
	elif float(tile.get("cave", 0.0)) > 0.01:
		# Subtle dark OverheadMountain cave canopy shading (RimWorld TileMutatorWorker_Caves)
		draw_rect(Rect2(pos, Vector2.ONE), Color(0.05, 0.07, 0.10, 0.28))
		draw_rect(Rect2(pos + Vector2.ONE * 0.04, Vector2.ONE * 0.92), Color(0.24, 0.30, 0.36, 0.22), false, 0.03)
	if grid_visible:
		draw_rect(Rect2(pos, Vector2.ONE), Color(0.08, 0.11, 0.09, 0.25), false, 0.022)


func _draw_ground_marks(cell: Vector2i, shade: Color, grass: bool) -> void:
	var pos := Vector2(cell)
	for index in range(3):
		var point := Vector2(_noise(cell.x, cell.y, index + 2), _noise(cell.x, cell.y, index + 8))
		if grass:
			_stroke(pos, point, point + Vector2(-0.034, -0.088), shade.lightened(0.18), 0.024)
			if index == 1:
				_stroke(pos, point, point + Vector2(0.058, -0.06), shade.darkened(0.21), 0.021)
		else:
			draw_circle(pos + point, 0.025, shade.darkened(0.15))
	if _noise(cell.x, cell.y, 18) > 0.97:
		draw_circle(pos + Vector2(0.45, 0.56), 0.035, Color("#ddcd92"), true, -1.0, true)
		draw_circle(pos + Vector2(0.56, 0.47), 0.023, Color("#ddcd92"), true, -1.0, true)


func _draw_water(cell: Vector2i, tiles: Array, dims: Vector2i, noise: float) -> void:
	var pos := Vector2(cell)
	var sand := Color("#8a8f6f")
	var foam := Color("#9ec0b6")
	if not _water_at(cell + Vector2i.UP, tiles, dims):
		_stroke(pos, Vector2.ZERO, Vector2.RIGHT, sand, 0.10)
		_stroke(pos, Vector2(0.08, 0.09), Vector2(0.92, 0.09), foam, 0.025)
	if not _water_at(cell + Vector2i.DOWN, tiles, dims):
		_stroke(pos, Vector2.DOWN, Vector2.ONE, sand, 0.10)
	if not _water_at(cell + Vector2i.LEFT, tiles, dims):
		_stroke(pos, Vector2.ZERO, Vector2.DOWN, sand, 0.10)
		_stroke(pos, Vector2(0.09, 0.08), Vector2(0.09, 0.91), foam, 0.025)
	if not _water_at(cell + Vector2i.RIGHT, tiles, dims):
		_stroke(pos, Vector2.RIGHT, Vector2.ONE, sand, 0.10)
	var shift := sin(_clock * 0.8 + cell.y * 0.52 + noise * TAU) * 0.07
	_stroke(pos, Vector2(0.22, 0.31 + shift), Vector2(0.62, 0.29 + shift), Color(0.58, 0.72, 0.68, 0.42), 0.025)
	_stroke(pos, Vector2(0.41, 0.72 - shift), Vector2(0.79, 0.69 - shift), Color(0.65, 0.77, 0.72, 0.32), 0.022)


func _draw_tile_contents(cell: Vector2i, tile: Dictionary, tiles: Array, dims: Vector2i) -> void:
	var pos := Vector2(cell)
	if _is_rworld():
		var plant_def := str(tile.get("plantDef", ""))
		var building = tile.get("building")
		var is_hydro := (building is Dictionary) and bool(building.get("complete", false)) and str(building.get("defName", "")) == "HydroponicsBasin"
		if is_hydro:
			_draw_rworld_structure(cell, building, tiles, dims)
		if not plant_def.is_empty():
			_draw_rworld_plant(cell, plant_def, float(tile.get("plantGrowth", 0.5)))
		if building is Dictionary and not is_hydro:
			if building.get("complete", false):
				_draw_rworld_structure(cell, building, tiles, dims)
			else:
				_draw_blueprint(pos, building)
	else:
		var feature = tile.get("feature")
		if feature == "tree":
			_draw_tree(pos, _noise(cell.x, cell.y, 11))
		elif feature == "berry":
			_draw_berry(pos)
		elif feature == "ore":
			_draw_ore(pos)
		var crop = tile.get("crop")
		if crop is Dictionary:
			_draw_crop(pos, float(crop.get("growth", 0.0)))
		var building = tile.get("building")
		if building is Dictionary:
			if building.get("complete", false):
				_draw_structure(pos, building)
			else:
				_draw_blueprint(pos, building)
	if tile.get("designation") != null:
		_draw_designation(pos, str(tile["designation"]))
	var fire := float(tile.get("fire", 0.0))
	if fire > 0.0:
		_draw_fire(pos, fire)


const RW_TREE_TEX_MAP := {
	"Plant_TreeOak": ["things/plant/treeoak/treeoaka.png", "things/plant/treeoak/treeoakb.png"],
	"Plant_TreePoplar": ["things/plant/treepoplar/treepoplara.png", "things/plant/treepoplar/treepoplarb.png"],
	"Plant_TreePine": ["things/plant/treepine/treepinea.png", "things/plant/treepine/treepineb.png"],
	"Plant_TreeBirch": ["things/plant/treebirch/treebircha.png", "things/plant/treebirch/treebirchb.png"],
	"Plant_TreeCecropia": ["things/plant/treececropia/treececropiaa.png", "things/plant/treececropia/treececropiab.png"],
	"Plant_TreePalm": ["things/plant/treepalm/treepalma.png", "things/plant/treepalm/treepalmb.png"],
	"Plant_TreeBamboo": ["things/plant/treebamboo/treebambooa.png", "things/plant/treebamboo/treebamboob.png"],
	"Plant_TreeTeak": ["things/plant/treeteak/treeteaka.png", "things/plant/treeteak/treeteakb.png"],
	"Plant_TreeDrago": ["things/plant/treedrago/treedragoa.png", "things/plant/treedrago/treedragob.png"],
	"Plant_TreeCypress": ["things/plant/treecypress/treecypressa.png", "things/plant/treecypress/treecypressb.png"],
	"Plant_TreeWillow": ["things/plant/treewillow/treewillowa.png", "things/plant/treewillow/treewillowb.png"],
}

const RW_SHRUB_TEX_MAP := {
	"Plant_SaguaroCactus": "things/plant/saguarocactus/saguarocactus.png",
	"Plant_PincushionCactus": "things/plant/pincushioncactus/pincushioncactus.png",
	"Plant_Agave": "things/plant/agave/agavea.png",
	"Plant_Alocasia": "things/plant/alocasia/alocasiaa.png",
	"Plant_Berry": "things/plant/berryplant/berrybusha.png",
	"Plant_HealrootWild": "things/plant/healroot/healroota.png",
	"Plant_Bush": "things/plant/bush/busha.png",
	"Plant_Brambles": "things/plant/brambles/bramblesa.png",
	"Plant_TallGrass": "things/plant/grass/grassa.png",
	"Plant_Grass": "things/plant/grass/grassb.png",
	"Plant_ShrubLow": "things/plant/bush/busha.png",
	"Plant_Clivia": "things/plant/alocasia/alocasiaa.png",
}


func _draw_rworld_plant(cell: Vector2i, plant_def: String, growth: float) -> void:
	var pos := Vector2(cell)
	var g := clampf(growth, 0.15, 1.0)
	if RW_TREE_TEX_MAP.has(plant_def):
		var variants: Array = RW_TREE_TEX_MAP[plant_def]
		var rel: String = variants[0] if (_noise(cell.x, cell.y, 41) > 0.45 or variants.size() < 2) else variants[1]
		var tex := _load_rw_tex(rel)
		if tex == null:
			tex = _load_rw_tex(str(variants[0]))
		draw_circle(pos + Vector2(0.56, 0.72), 0.36 * g, Color(0.10, 0.14, 0.09, 0.34), true, -1.0, true)
		if tex != null:
			var sz := lerpf(0.88, 1.44, g)
			var rect := Rect2(pos + Vector2(0.5 - sz * 0.5, 0.66 - sz * 0.76), Vector2(sz, sz))
			draw_texture_rect(tex, rect, false)
			return
		_draw_tree(pos, _noise(cell.x, cell.y, 11))
	elif RW_SHRUB_TEX_MAP.has(plant_def):
		var srel := str(RW_SHRUB_TEX_MAP[plant_def])
		var stex := _load_rw_tex(srel)
		var is_cactus := plant_def.contains("Cactus")
		draw_circle(pos + Vector2(0.54, 0.68), (0.30 if is_cactus else 0.25) * g, Color(0.10, 0.14, 0.09, 0.28), true, -1.0, true)
		if stex != null:
			var sz_s := lerpf(0.70, 1.18, g) if is_cactus else lerpf(0.52, 0.92, g)
			draw_texture_rect(stex, Rect2(pos + Vector2(0.5 - sz_s * 0.5, 0.56 - sz_s * 0.58), Vector2(sz_s, sz_s)), false)
			return
		_draw_berry(pos)
	elif plant_def == "Plant_Ambrosia":
		var atex := _load_rw_tex("things/plant/ambrosia/ambrosia.png")
		draw_circle(pos + Vector2(0.50, 0.64), 0.34 * g, Color(1.0, 0.82, 0.32, 0.22), true, -1.0, true)
		if atex != null:
			var sz := lerpf(0.60, 1.02, g)
			draw_texture_rect(atex, Rect2(pos + Vector2(0.5 - sz * 0.5, 0.52 - sz * 0.54), Vector2(sz, sz)), false)
			return
		_draw_berry(pos)
	else:
		var tex := _load_rw_tex("things/plant/riceplant/riceplanta.png")
		if tex != null:
			var sz := lerpf(0.45, 0.92, g)
			var tint := Color(0.92, 0.96, 0.82).lerp(Color(1.0, 0.95, 0.72), g)
			draw_texture_rect(tex, Rect2(pos + Vector2(0.5 - sz * 0.5, 0.56 - sz * 0.56), Vector2(sz, sz)), false, tint)
			return
		_draw_crop(pos, g)


func _building_def_at(cell: Vector2i, tiles: Array, dims: Vector2i) -> String:
	if not Rect2i(Vector2i.ZERO, dims).has_point(cell):
		return ""
	var b: Variant = tiles[cell.y * dims.x + cell.x].get("building")
	if b is Dictionary and bool(b.get("complete", false)):
		return str(b.get("defName", ""))
	return ""


func _linked_mask(cell: Vector2i, def_name: String, tiles: Array, dims: Vector2i) -> int:
	var group: Array = [def_name]
	if def_name == "Wall":
		group = WALL_LINK_DEFS
	elif def_name in ROCK_LINK_DEFS:
		group = ROCK_LINK_DEFS
	elif def_name == "PowerConduit":
		group = CONDUIT_LINK_DEFS
	elif def_name == "Sandbags":
		group = ["Sandbags", "Wall"]
	var mask := 0
	if _building_def_at(cell + Vector2i(0, -1), tiles, dims) in group:
		mask |= 1
	if _building_def_at(cell + Vector2i(1, 0), tiles, dims) in group:
		mask |= 2
	if _building_def_at(cell + Vector2i(0, 1), tiles, dims) in group:
		mask |= 4
	if _building_def_at(cell + Vector2i(-1, 0), tiles, dims) in group:
		mask |= 8
	return mask


func _draw_rworld_structure(cell: Vector2i, building: Dictionary, tiles: Array, dims: Vector2i) -> void:
	var pos := Vector2(cell)
	var def_name := str(building.get("defName", ""))
	var stuff := str(building.get("stuff", ""))
	var rot := int(building.get("rotation", 0))

	# 1. Linked 4x4 atlas buildings
	if LINKED_ATLAS_MAP.has(def_name):
		var atlas := _load_rw_tex("things/building/linked/wall/wall_atlas_bricks.png") if (def_name == "Wall" and stuff in ["BlocksGranite", "BlocksMarble"]) else _sprite_for_def(def_name, stuff, rot)
		if atlas != null:
			var mask := _linked_mask(cell, def_name, tiles, dims)
			var col := mask % 4
			var row := 3 - int(mask / 4)
			var cw := float(atlas.get_width()) / 4.0
			var ch := float(atlas.get_height()) / 4.0
			var src := Rect2(float(col) * cw, float(row) * ch, cw, ch)
			var tint := Color.WHITE
			if def_name == "Wall":
				tint = Color("#9e9890") if stuff == "BlocksGranite" else (Color("#ebe6dc") if stuff == "BlocksMarble" else (Color("#d8b082") if stuff == "WoodLog" else Color("#c2c6c2")))
				draw_rect(Rect2(pos + Vector2(0.08, 0.12), Vector2(0.96, 0.94)), Color(0.08, 0.10, 0.08, 0.30))
			elif def_name == "Granite":
				tint = Color("#9b958e")
				draw_rect(Rect2(pos + Vector2(0.08, 0.12), Vector2(0.96, 0.94)), Color(0.08, 0.10, 0.08, 0.34))
			elif def_name == "MineableSteel":
				tint = Color("#b8afa2")
				draw_rect(Rect2(pos + Vector2(0.08, 0.12), Vector2(0.96, 0.94)), Color(0.08, 0.10, 0.08, 0.34))
			elif def_name == "MineableComponentsIndustrial":
				tint = Color("#d4b46a")
				draw_rect(Rect2(pos + Vector2(0.08, 0.12), Vector2(0.96, 0.94)), Color(0.08, 0.10, 0.08, 0.34))
			elif def_name == "MineableSilver":
				tint = Color("#d8e4ee")
				draw_rect(Rect2(pos + Vector2(0.08, 0.12), Vector2(0.96, 0.94)), Color(0.08, 0.10, 0.12, 0.38))
			elif def_name == "MineableUranium":
				tint = Color("#78be88")
				draw_rect(Rect2(pos + Vector2(0.08, 0.12), Vector2(0.96, 0.94)), Color(0.06, 0.12, 0.08, 0.38))
			elif def_name == "MineableJade":
				tint = Color("#4ec982")
				draw_rect(Rect2(pos + Vector2(0.08, 0.12), Vector2(0.96, 0.94)), Color(0.06, 0.12, 0.08, 0.38))
			elif def_name == "MineablePlasteel":
				tint = Color("#76d6ec")
				draw_rect(Rect2(pos + Vector2(0.08, 0.12), Vector2(0.96, 0.94)), Color(0.06, 0.10, 0.12, 0.38))
			elif def_name == "Sandbags":
				tint = Color("#dfd2b0")
			draw_texture_rect_region(atlas, Rect2(pos, Vector2.ONE * 1.015), src, tint)
			if def_name == "MineableSteel":
				draw_circle(pos + Vector2(0.32, 0.42), 0.06, Color("#d4cab8"))
				draw_circle(pos + Vector2(0.66, 0.60), 0.05, Color("#e4dac6"))
			elif def_name == "MineableComponentsIndustrial":
				draw_circle(pos + Vector2(0.35, 0.44), 0.07, Color("#f2cf6d"))
				draw_circle(pos + Vector2(0.66, 0.58), 0.06, Color("#d99a3e"))
			elif def_name == "MineableSilver":
				draw_circle(pos + Vector2(0.34, 0.42), 0.08, Color("#f5fbff"))
				draw_circle(pos + Vector2(0.66, 0.58), 0.065, Color("#b8d0e4"))
			elif def_name == "MineableUranium":
				draw_circle(pos + Vector2(0.34, 0.42), 0.08, Color("#9eff9e"))
				draw_circle(pos + Vector2(0.66, 0.58), 0.065, Color("#5ed678"))
			elif def_name == "MineableJade":
				draw_circle(pos + Vector2(0.34, 0.42), 0.08, Color("#8cfcc0"))
				draw_circle(pos + Vector2(0.66, 0.58), 0.065, Color("#36ba72"))
			elif def_name == "MineablePlasteel":
				draw_circle(pos + Vector2(0.34, 0.42), 0.08, Color("#b4f6ff"))
				draw_circle(pos + Vector2(0.66, 0.58), 0.065, Color("#56cbe6"))
			_draw_building_hp(pos, building)
			return

	# 2. Special RimWorld Turret_MiniTurret (base + rotating gun barrel pointing East at angle 0!)
	if def_name == "Turret_MiniTurret":
		var base_tex := _load_rw_tex("things/building/security/turretmini_base.png")
		var top_tex := _load_rw_tex("things/building/security/turretmini_top.png")
		draw_circle(pos + Vector2(0.50, 0.54), 0.42, Color(0.08, 0.10, 0.08, 0.34), true, -1.0, true)
		if base_tex != null:
			draw_texture_rect(base_tex, Rect2(pos + Vector2(-0.42, -0.42), Vector2(1.84, 1.84)), false, Color("#cfd6cf"))
		if top_tex != null:
			var aim := float(building.get("aimAngle", 0.0))
			var world_scale := _scale()
			var origin := size * 0.5 - _center * world_scale
			var center_px := origin + (pos + Vector2(0.50, 0.48)) * world_scale
			draw_set_transform(center_px, aim, Vector2.ONE * world_scale)
			draw_texture_rect(top_tex, Rect2(Vector2(-0.96, -0.96), Vector2(1.92, 1.92)), false)
			draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
		var led := Color("#6de698") if bool(building.get("powered", false)) else Color("#e06855")
		draw_circle(pos + Vector2(0.80, 0.82), 0.085, led, true, -1.0, true)
		_draw_building_hp(pos, building)
		return

	# 2b. RimWorld Turret_Mortar (heavy 6-leg base + rotating mortar barrel + Pirate Siege banner!)
	if def_name == "Turret_Mortar":
		var m_base := _load_rw_tex("things/building/security/turretmortar_base.png")
		var m_top := _load_rw_tex("things/building/security/turretmortar_top.png")
		var is_siege := bool(building.get("hostileSiege", false))
		draw_circle(pos + Vector2(0.50, 0.56), 0.52, Color(0.08, 0.10, 0.08, 0.36), true, -1.0, true)
		if is_siege:
			draw_arc(pos + Vector2(0.50, 0.52), 0.84, 0.0, TAU, 28, Color(0.98, 0.34, 0.28, 0.78), 0.055, true)
		if m_base != null:
			draw_texture_rect(m_base, Rect2(pos + Vector2(-0.56, -0.56), Vector2(2.12, 2.12)), false, Color("#e0b8b0") if is_siege else Color("#d4dad4"))
		if m_top != null:
			var aim := float(building.get("aimAngle", 0.0))
			var world_scale := _scale()
			var origin := size * 0.5 - _center * world_scale
			var center_px := origin + (pos + Vector2(0.50, 0.48)) * world_scale
			draw_set_transform(center_px, aim, Vector2.ONE * world_scale)
			draw_texture_rect(m_top, Rect2(Vector2(-1.02, -1.02), Vector2(2.04, 2.04)), false)
			draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
		if is_siege:
			_draw_name_pill(pos + Vector2(0.50, -0.68), "💣 해적 박격포 공성진", Color(0.36, 0.09, 0.08, 0.92), Color("#ffb8a8"))
		_draw_building_hp(pos, building)
		return

	# 2c. RimWorld Starship Components (Reactor, Twin Engines, AI Computer Core, Cryptosleep Caskets, Hull Beam)
	if def_name.begins_with("Ship_"):
		var ship_st := str(_state.get("ship", {}).get("state", "none"))
		var ship_active := ship_st in ["charging", "ready", "launched"]
		var ship_tex := _sprite_for_def(def_name, stuff, rot)
		if def_name == "Ship_Reactor":
			draw_circle(pos + Vector2(0.50, 0.56), 1.15, Color(0.05, 0.08, 0.10, 0.45), true, -1.0, true)
			if ship_tex != null:
				draw_texture_rect(ship_tex, Rect2(pos + Vector2(-0.56, -0.56), Vector2(2.12, 2.12)), false)
			var core_col := Color("#5cf2ff") if ship_active else Color("#f0c66c")
			var pulse := 0.85 + sin(_clock * 6.0) * 0.15
			draw_arc(pos + Vector2(0.50, 0.50), 0.58 * pulse, 0.0, TAU, 28, Color(core_col.r, core_col.g, core_col.b, 0.78 if ship_active else 0.35), 0.075, true)
			if ship_active:
				draw_circle(pos + Vector2(0.50, 0.50), 0.36 * pulse, Color(0.55, 0.96, 1.0, 0.55), true, -1.0, true)
			var prog := float(_state.get("ship", {}).get("progress", 0.0))
			if ship_st == "charging" or ship_st == "ready":
				_bar(pos + Vector2(-0.22, 1.48), 1.44, prog, Color("#6beaff"))
		elif def_name == "Ship_Engine":
			draw_rect(Rect2(pos + Vector2(-0.22, -0.35), Vector2(1.44, 1.85)), Color(0.05, 0.07, 0.09, 0.38))
			if ship_active:
				var fl := 0.85 + sin(_clock * 18.0 + pos.x) * 0.20
				var plume_len := (2.25 if ship_st == "launched" else 1.25) * fl
				for nx_off: float in [0.16, 0.84]:
					_poly(pos + Vector2(nx_off, 1.38), [Vector2(-0.24, 0.0), Vector2(0.24, 0.0), Vector2(0.0, plume_len)], Color(1.0, 0.58, 0.18, 0.82))
					_poly(pos + Vector2(nx_off, 1.38), [Vector2(-0.13, 0.0), Vector2(0.13, 0.0), Vector2(0.0, plume_len * 0.68)], Color(0.75, 0.96, 1.0, 0.92))
			if ship_tex != null:
				draw_texture_rect(ship_tex, Rect2(pos + Vector2(-0.26, -0.44), Vector2(1.52, 1.90)), false)
		elif def_name == "Ship_ComputerCore":
			draw_circle(pos + Vector2(0.50, 0.55), 0.72, Color(0.05, 0.08, 0.10, 0.40), true, -1.0, true)
			if ship_tex != null:
				draw_texture_rect(ship_tex, Rect2(pos + Vector2(-0.26, -0.26), Vector2(1.52, 1.52)), false)
			draw_arc(pos + Vector2(0.50, 0.50), 0.34, _clock * 2.0, _clock * 2.0 + PI * 1.3, 18, Color("#76f0ff"), 0.055, true)
		elif def_name == "Ship_CryptosleepCasket":
			draw_rect(Rect2(pos + Vector2(0.06, -0.36), Vector2(0.92, 1.78)), Color(0.05, 0.08, 0.09, 0.35))
			if ship_tex != null:
				draw_texture_rect(ship_tex, Rect2(pos + Vector2(0.02, -0.42), Vector2(0.96, 1.84)), false)
			draw_circle(pos + Vector2(0.50, -0.10), 0.08, Color("#76f0a5") if ship_active else Color("#8cc4de"), true, -1.0, true)
		elif def_name == "Ship_Beam":
			if ship_tex != null:
				draw_texture_rect(ship_tex, Rect2(pos + Vector2(0.06, -0.45), Vector2(0.88, 2.55)), false)
		_draw_building_hp(pos, building)
		return

	# 2d. Art Sculptures, Luxury Furniture & Ancient Cryptosleep Caskets
	if def_name in ["SculptureGrand", "SculptureSmall", "AncientCryptosleepCasket", "Table2x2c", "DiningChair", "PlantPot"]:
		var q_str := str(building.get("quality", "Normal"))
		var is_gold := (stuff == "Gold")
		if def_name == "SculptureGrand":
			var g_tex := _sprite_for_def(def_name, stuff, rot)
			draw_circle(pos + Vector2(0.50, 0.62), 0.62, Color(0.08, 0.08, 0.06, 0.38), true, -1.0, true)
			if q_str in ["Masterwork", "Legendary"]:
				var gl := 0.88 + sin(_clock * 4.5) * 0.12
				draw_circle(pos + Vector2(0.50, 0.45), 0.92 * gl, Color(1.0, 0.86, 0.38, 0.22), true, -1.0, true)
			if g_tex != null:
				draw_texture_rect(g_tex, Rect2(pos + Vector2(-0.24, -0.38), Vector2(1.48, 1.48)), false, Color("#ffd86b") if is_gold else Color("#e6dfd0"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "SculptureSmall":
			var s_tex := _sprite_for_def(def_name, stuff, rot)
			draw_circle(pos + Vector2(0.50, 0.62), 0.40, Color(0.08, 0.08, 0.06, 0.34), true, -1.0, true)
			if s_tex != null:
				draw_texture_rect(s_tex, Rect2(pos + Vector2(-0.04, -0.10), Vector2(1.08, 1.08)), false, Color("#ffd86b") if is_gold else Color("#e4dccb"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "AncientCryptosleepCasket":
			var opened := bool(building.get("opened", false))
			var pod_tex := _load_rw_tex("things/building/ship/shipcryptosleepcasketopendoor_south.png" if opened else "things/building/ruins/ancientcryptosleeppod_south.png")
			draw_rect(Rect2(pos + Vector2(0.04, -0.35), Vector2(0.92, 1.76)), Color(0.05, 0.06, 0.08, 0.42))
			if pod_tex != null:
				draw_texture_rect(pod_tex, Rect2(pos + Vector2(0.0, -0.42), Vector2(1.0, 1.84)), false, Color("#b8c8cc") if opened else Color("#d2c8b8"))
			draw_circle(pos + Vector2(0.50, -0.10), 0.09, Color("#72f0ff") if opened else Color("#d28cff"), true, -1.0, true)
			_draw_building_hp(pos, building)
			return
		elif def_name == "Table2x2c":
			var t_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(0.04, 0.12), Vector2(0.94, 0.86)), Color(0.08, 0.08, 0.06, 0.28))
			if t_tex != null:
				draw_texture_rect(t_tex, Rect2(pos + Vector2(-0.10, -0.06), Vector2(1.20, 1.12)), false, Color("#d6b284"))
			_draw_building_hp(pos, building)
			return

	# 2e. Phase 6: Steam Geyser, Geothermal Generator, Hydroponics Basin, SunLamp, Insectoid Hive/GlowPod & MarriageSpot
	if def_name in ["SteamGeyser", "GeothermalGenerator", "HydroponicsBasin", "SunLamp", "Hive", "GlowPod", "MarriageSpot"]:
		if def_name == "SteamGeyser":
			var gey_tex := _sprite_for_def(def_name, stuff, rot)
			if gey_tex != null:
				draw_texture_rect(gey_tex, Rect2(pos + Vector2(-0.28, -0.28), Vector2(1.56, 1.56)), false)
			for si in range(3):
				var sp := fposmod(_clock * 0.55 + float(si) * 0.33, 1.0)
				draw_circle(pos + Vector2(0.50 + sin(_clock * 2.0 + float(si)) * 0.16, 0.45 - sp * 0.85), 0.18 + sp * 0.24, Color(0.92, 0.95, 0.98, (1.0 - sp) * 0.40), true, -1.0, true)
			return
		elif def_name == "GeothermalGenerator":
			var geo_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(-0.55, -0.50), Vector2(2.15, 2.10)), Color(0.05, 0.08, 0.07, 0.42))
			if geo_tex != null:
				draw_texture_rect(geo_tex, Rect2(pos + Vector2(-0.62, -0.62), Vector2(2.24, 2.24)), false)
			for si in range(3):
				var sp := fposmod(_clock * 0.75 + float(si) * 0.33, 1.0)
				draw_circle(pos + Vector2(0.50 + sin(_clock * 2.8 + float(si)) * 0.14, 0.15 - sp * 1.05), 0.22 + sp * 0.30, Color(0.94, 0.98, 1.0, (1.0 - sp) * 0.48), true, -1.0, true)
			draw_circle(pos + Vector2(1.22, 1.22), 0.11, Color("#6ef5a8"), true, -1.0, true)
			_draw_building_hp(pos, building)
			return
		elif def_name == "HydroponicsBasin":
			var h_tex := _load_rw_tex("things/building/production/hydroponicsbasin_east.png" if (rot % 2 == 1) else "things/building/production/hydroponicsbasin_north.png")
			draw_rect(Rect2(pos + Vector2(0.04, 0.04), Vector2(0.92, 0.92)), Color(0.12, 0.24, 0.22, 0.72))
			if h_tex != null:
				draw_texture_rect(h_tex, Rect2(pos + Vector2(-0.04, -0.14), Vector2(1.08, 1.28)), false)
			if bool(building.get("powered", false)):
				draw_circle(pos + Vector2(0.84, 0.84), 0.07, Color("#76f5a8"), true, -1.0, true)
			_draw_building_hp(pos, building)
			return
		elif def_name == "SunLamp":
			var sl_tex := _sprite_for_def(def_name, stuff, rot)
			if bool(building.get("powered", false)):
				var spulse := 0.92 + sin(_clock * 5.0) * 0.08
				draw_circle(pos + Vector2(0.50, 0.50), 2.6 * spulse, Color(1.0, 0.90, 0.58, 0.15), true, -1.0, true)
				draw_circle(pos + Vector2(0.50, 0.50), 0.95 * spulse, Color(1.0, 0.84, 0.96, 0.32), true, -1.0, true)
			if sl_tex != null:
				draw_texture_rect(sl_tex, Rect2(pos + Vector2(0.06, 0.04), Vector2(0.88, 0.92)), false)
			_draw_building_hp(pos, building)
			return
		elif def_name == "Hive":
			var h_rel := "things/building/natural/hive/hiveb.png" if int(cell.x + cell.y) % 2 == 1 else "things/building/natural/hive/hivea.png"
			var hv_tex := _load_rw_tex(h_rel)
			var hpulse := 0.94 + sin(_clock * 3.6 + pos.x) * 0.06
			draw_circle(pos + Vector2(0.50, 0.58), 0.78 * hpulse, Color(0.38, 0.88, 0.28, 0.24), true, -1.0, true)
			if hv_tex != null:
				var hsz := 1.48 * hpulse
				draw_texture_rect(hv_tex, Rect2(pos + Vector2(0.50 - hsz * 0.5, 0.50 - hsz * 0.52), Vector2(hsz, hsz)), false)
			_draw_building_hp(pos, building)
			return
		elif def_name == "GlowPod":
			var gp_tex := _sprite_for_def(def_name, stuff, rot)
			var gpulse := 0.90 + sin(_clock * 4.4 + pos.y) * 0.10
			draw_circle(pos + Vector2(0.50, 0.50), 1.15 * gpulse, Color(0.46, 0.96, 0.38, 0.26), true, -1.0, true)
			if gp_tex != null:
				draw_texture_rect(gp_tex, Rect2(pos + Vector2(0.08, 0.08), Vector2(0.84, 0.84)), false)
			return
		elif def_name == "MarriageSpot":
			var ms_tex := _sprite_for_def(def_name, stuff, rot)
			if ms_tex != null:
				draw_texture_rect(ms_tex, Rect2(pos + Vector2(-0.08, -0.08), Vector2(1.16, 1.16)), false, Color("#ffe6a8"))
			return

	# 2f. Phase 7: Comms Console, Pod Launcher, Crashed Psychic Ship Part, Brewery, Fermenting Barrel, Sarcophagus & Grand Stele
	if def_name in ["CommsConsole", "PodLauncher", "CrashedPsychicShipPart", "Brewery", "FermentingBarrel", "Sarcophagus", "SteleGrand"]:
		if def_name == "CommsConsole":
			var cm_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(-0.14, 0.08), Vector2(1.28, 0.90)), Color(0.06, 0.09, 0.10, 0.34))
			if cm_tex != null:
				draw_texture_rect(cm_tex, Rect2(pos + Vector2(-0.20, -0.18), Vector2(1.40, 1.28)), false)
			var c_led := Color("#6ef0ff") if bool(building.get("powered", false)) else Color("#945048")
			draw_circle(pos + Vector2(0.84, 0.22), 0.08, c_led, true, -1.0, true)
			_draw_building_hp(pos, building)
			return
		elif def_name == "PodLauncher":
			var pl_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(-0.18, 0.06), Vector2(1.42, 0.90)), Color(0.06, 0.08, 0.09, 0.36))
			if pl_tex != null:
				draw_texture_rect(pl_tex, Rect2(pos + Vector2(-0.22, -0.10), Vector2(1.48, 1.18)), false)
			if bool(building.get("hasPod", false)):
				var pod_t := _load_rw_tex("things/special/droppod.png")
				if pod_t != null:
					draw_texture_rect(pod_t, Rect2(pos + Vector2(0.18, -0.18), Vector2(0.92, 0.92)), false)
			_bar(pos + Vector2(0.08, 0.88), 0.84, clampf(float(building.get("fuel", 0.0)) / 150.0, 0.0, 1.0), Color("#f5b858"))
			return
		elif def_name == "CrashedPsychicShipPart":
			var cs_tex := _sprite_for_def(def_name, stuff, rot)
			for ring_i in range(3):
				var rp := fposmod(_clock * 0.48 + float(ring_i) * 0.33, 1.0)
				draw_arc(pos + Vector2(0.50, 0.50), 0.7 + rp * 3.1, 0.0, TAU, 36, Color(0.86, 0.38, 1.0, (1.0 - rp) * 0.52), 0.065, true)
			draw_circle(pos + Vector2(0.50, 0.58), 1.15, Color(0.24, 0.08, 0.30, 0.42), true, -1.0, true)
			if cs_tex != null:
				draw_texture_rect(cs_tex, Rect2(pos + Vector2(-0.68, -0.36), Vector2(2.36, 1.62)), false)
			_draw_name_pill(pos + Vector2(0.50, -0.58), "☢ 정신파 함선 파동 (-15)", Color(0.28, 0.08, 0.34, 0.92), Color("#f3b8ff"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "Brewery":
			var br_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(-0.08, 0.12), Vector2(1.16, 0.84)), Color(0.08, 0.07, 0.05, 0.32))
			if br_tex != null:
				draw_texture_rect(br_tex, Rect2(pos + Vector2(-0.14, -0.06), Vector2(1.28, 1.12)), false, Color("#dfc298"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "FermentingBarrel":
			var fb_tex := _sprite_for_def(def_name, stuff, rot)
			draw_circle(pos + Vector2(0.50, 0.62), 0.38, Color(0.08, 0.07, 0.05, 0.34), true, -1.0, true)
			if fb_tex != null:
				draw_texture_rect(fb_tex, Rect2(pos + Vector2(0.02, -0.06), Vector2(0.96, 1.06)), false)
			_bar(pos + Vector2(0.14, 0.88), 0.72, float(building.get("fermentProgress", 0.75)), Color("#f2c45a"))
			return
		elif def_name == "Sarcophagus":
			var full := bool(building.get("full", true))
			var sa_tex := _load_rw_tex("things/building/misc/sarcophagusfull_north.png" if full else "things/building/misc/sarcophagus_north.png")
			draw_rect(Rect2(pos + Vector2(0.02, -0.32), Vector2(0.96, 1.68)), Color(0.06, 0.07, 0.08, 0.38))
			if sa_tex != null:
				draw_texture_rect(sa_tex, Rect2(pos + Vector2(-0.02, -0.38), Vector2(1.04, 1.76)), false, Color("#cdc8be"))
			return
		elif def_name == "SteleGrand":
			var st_tex := _sprite_for_def(def_name, stuff, rot)
			draw_circle(pos + Vector2(0.50, 0.56), 0.75, Color(1.0, 0.86, 0.42, 0.18), true, -1.0, true)
			if st_tex != null:
				draw_texture_rect(st_tex, Rect2(pos + Vector2(-0.28, -0.48), Vector2(1.56, 1.66)), false, Color("#f7dc88") if stuff == "Gold" else Color("#ded8cc"))
			return

	# 2g. Phase 8 & 13: Wind Turbine, Heavy Autocannon, Uranium Slug & Rocketswarm Turrets, Deep Drill & Scanner
	if def_name in ["WindTurbine", "Turret_Autocannon", "Turret_Sniper", "Turret_RocketswarmLauncher", "DeepDrill", "GroundPenetratingScanner"]:
		var is_emp := (str(_state.get("gameCondition", "")) == "SolarFlare")
		if def_name == "WindTurbine":
			var wt_body := _sprite_for_def(def_name, stuff, rot)
			var blade_tex := _load_rw_tex("things/building/power/windturbine/windturbineblades.png")
			draw_rect(Rect2(pos + Vector2(-0.52, -0.42), Vector2(2.04, 1.94)), Color(0.05, 0.08, 0.09, 0.38))
			if wt_body != null:
				draw_texture_rect(wt_body, Rect2(pos + Vector2(-0.58, -0.58), Vector2(2.16, 2.16)), false)
			if blade_tex != null:
				var wind_k := clampf(float(_state.get("windIntensity", 0.85)), 0.25, 1.35)
				var spin := _clock * 2.85 * wind_k
				var world_scale := _scale()
				var origin := size * 0.5 - _center * world_scale
				var hub_px := origin + (pos + Vector2(0.50, 0.34)) * world_scale
				var bw := 3.40
				var bh := bw * float(blade_tex.get_height()) / maxf(1.0, float(blade_tex.get_width()))
				for bi in range(3):
					draw_set_transform(hub_px, spin + float(bi) * TAU / 3.0, Vector2.ONE * world_scale)
					draw_texture_rect(blade_tex, Rect2(Vector2(-bw * 0.5, -bh * 0.5), Vector2(bw, bh)), false, Color(0.96, 0.98, 1.0, 0.98))
				draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
				draw_circle(pos + Vector2(0.50, 0.34), 0.14, Color("#cfd8dc"), true, -1.0, true)
				draw_circle(pos + Vector2(0.50, 0.34), 0.07, Color("#566870"), true, -1.0, true)
			var w_led := Color("#e06855") if is_emp else Color("#6ef5b8")
			draw_circle(pos + Vector2(1.06, 1.06), 0.095, w_led, true, -1.0, true)
			if is_emp:
				_draw_emp_sparks(pos + Vector2(0.50, 0.50))
			_draw_building_hp(pos, building)
			return
		elif def_name == "Turret_Autocannon" or def_name == "Turret_Sniper" or def_name == "Turret_RocketswarmLauncher":
			var h_base := _load_rw_tex("things/building/security/turretheavy_base.png")
			var is_rswarm := (def_name == "Turret_RocketswarmLauncher")
			var is_loaded := bool(building.get("loaded", true))
			var top_rel := ("things/building/security/turretrocketfull_top.png" if is_loaded else "things/building/security/turretrocketempty_top.png") if is_rswarm else ("things/building/security/turretautocannon_top.png" if def_name == "Turret_Autocannon" else "things/building/security/turretsniper_top.png")
			var h_top := _load_rw_tex(top_rel)
			draw_circle(pos + Vector2(0.50, 0.58), 0.76, Color(0.06, 0.08, 0.08, 0.44), true, -1.0, true)
			if h_base != null:
				draw_texture_rect(h_base, Rect2(pos + Vector2(-0.62, -0.62), Vector2(2.24, 2.24)), false, Color("#d4dcd8"))
			if h_top != null:
				var aim := float(building.get("aimAngle", 0.0))
				var world_scale := _scale()
				var origin := size * 0.5 - _center * world_scale
				var center_px := origin + (pos + Vector2(0.50, 0.48)) * world_scale
				draw_set_transform(center_px, aim, Vector2.ONE * world_scale)
				var top_sz := 2.22 if is_rswarm else (2.48 if def_name == "Turret_Sniper" else 2.34)
				draw_texture_rect(h_top, Rect2(Vector2(-top_sz * 0.5, -top_sz * 0.5), Vector2(top_sz, top_sz)), false)
				draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
			var powered := bool(building.get("powered", false)) and not is_emp
			var t_led := (Color("#ff9e48") if (is_rswarm and is_loaded) else (Color("#76f0ff") if def_name == "Turret_Sniper" else Color("#6ef598"))) if powered else Color("#e85d4a")
			draw_circle(pos + Vector2(1.08, 1.08), 0.10, t_led, true, -1.0, true)
			if is_emp:
				_draw_emp_sparks(pos + Vector2(0.50, 0.50))
			_draw_building_hp(pos, building)
			return
		elif def_name == "DeepDrill":
			var dd_tex := _sprite_for_def(def_name, stuff, rot)
			var active_d := bool(building.get("powered", false)) and not is_emp
			var vib := Vector2(sin(_clock * 28.0) * 0.025, cos(_clock * 24.0) * 0.02) if active_d else Vector2.ZERO
			draw_circle(pos + Vector2(0.50, 0.58), 0.48, Color(0.06, 0.09, 0.08, 0.40), true, -1.0, true)
			if active_d:
				draw_arc(pos + Vector2(0.50, 0.54), 0.52, 0.0, TAU, 24, Color(0.38, 0.94, 0.78, 0.48), 0.045, true)
			if dd_tex != null:
				draw_texture_rect(dd_tex, Rect2(pos + Vector2(-0.18, -0.22) + vib, Vector2(1.36, 1.36)), false)
			_bar(pos + Vector2(0.10, 0.90), 0.80, float(building.get("drillProgress", 0.65)), Color("#5cf2c0"))
			if is_emp:
				_draw_emp_sparks(pos + Vector2(0.50, 0.50))
			_draw_building_hp(pos, building)
			return
		elif def_name == "GroundPenetratingScanner":
			var gs_tex := _sprite_for_def(def_name, stuff, rot)
			var active_s := bool(building.get("powered", false)) and not is_emp
			draw_rect(Rect2(pos + Vector2(-0.28, -0.20), Vector2(1.56, 1.48)), Color(0.05, 0.09, 0.09, 0.40))
			if active_s:
				for ri in range(2):
					var rp := fposmod(_clock * 0.55 + float(ri) * 0.5, 1.0)
					draw_arc(pos + Vector2(0.50, 0.50), 0.55 + rp * 2.6, 0.0, TAU, 32, Color(0.35, 0.95, 0.75, (1.0 - rp) * 0.50), 0.05, true)
			if gs_tex != null:
				draw_texture_rect(gs_tex, Rect2(pos + Vector2(-0.34, -0.34), Vector2(1.68, 1.68)), false)
			draw_circle(pos + Vector2(0.94, 0.94), 0.09, Color("#5ef5c2") if active_s else Color("#e06855"), true, -1.0, true)
			if is_emp:
				_draw_emp_sparks(pos + Vector2(0.50, 0.50))
			_draw_building_hp(pos, building)
			return

	# 2h. Phase 9: Hi-Tech Research Bench + MultiAnalyzer, Spacer Fabrication Bench & Firefoam Popper
	if def_name in ["HiTechResearchBench", "MultiAnalyzer", "FabricationBench", "FirefoamPopper"]:
		var is_emp9 := (str(_state.get("gameCondition", "")) == "SolarFlare")
		if def_name == "HiTechResearchBench" or def_name == "FabricationBench":
			var b9_tex := _sprite_for_def(def_name, stuff, rot)
			var active9 := bool(building.get("powered", false)) and not is_emp9
			draw_rect(Rect2(pos + Vector2(-0.48, 0.02), Vector2(1.96, 1.02)), Color(0.05, 0.08, 0.09, 0.40))
			if def_name == "HiTechResearchBench" and active9:
				# Draw glowing cyan analyzer link line to nearby MultiAnalyzer
				for dy9 in range(-3, 4):
					for dx9 in range(-3, 4):
						var mc9 := cell + Vector2i(dx9, dy9)
						if _building_def_at(mc9, tiles, dims) == "MultiAnalyzer":
							draw_dashed_line(pos + Vector2(0.50, 0.50), Vector2(mc9) + Vector2(0.50, 0.50), Color(0.45, 0.95, 1.0, 0.72), 0.045, 0.16, true, true)
			if b9_tex != null:
				draw_texture_rect(b9_tex, Rect2(pos + Vector2(-0.54, -0.12), Vector2(2.08, 1.20)), false)
			if def_name == "FabricationBench" and active9:
				var spark_r := 0.09 + absf(sin(_clock * 12.0)) * 0.06
				draw_circle(pos + Vector2(0.50, 0.44), spark_r, Color(0.55, 0.96, 1.0, 0.80), true, -1.0, true)
			draw_circle(pos + Vector2(1.24, 0.88), 0.085, Color("#6ef5ff") if active9 else Color("#e06855"), true, -1.0, true)
			if is_emp9:
				_draw_emp_sparks(pos + Vector2(0.50, 0.50))
			_draw_building_hp(pos, building)
			return
		elif def_name == "MultiAnalyzer":
			var ma_tex := _sprite_for_def(def_name, stuff, rot)
			var active_m := bool(building.get("powered", false)) and not is_emp9
			draw_circle(pos + Vector2(0.50, 0.56), 0.52, Color(0.05, 0.09, 0.09, 0.38), true, -1.0, true)
			if active_m:
				var mp := 0.88 + sin(_clock * 4.8) * 0.12
				draw_arc(pos + Vector2(0.50, 0.50), 0.62 * mp, 0.0, TAU, 24, Color(0.42, 0.96, 0.88, 0.55), 0.045, true)
			if ma_tex != null:
				draw_texture_rect(ma_tex, Rect2(pos + Vector2(-0.14, -0.14), Vector2(1.28, 1.28)), false)
			if is_emp9:
				_draw_emp_sparks(pos + Vector2(0.50, 0.50))
			_draw_building_hp(pos, building)
			return
		elif def_name == "FirefoamPopper":
			var fp_tex := _sprite_for_def(def_name, stuff, rot)
			draw_circle(pos + Vector2(0.50, 0.60), 0.36, Color(0.06, 0.08, 0.07, 0.36), true, -1.0, true)
			draw_arc(pos + Vector2(0.50, 0.50), 0.44, 0.0, TAU, 20, Color(1.0, 0.72, 0.84, 0.45), 0.035, true)
			if fp_tex != null:
				draw_texture_rect(fp_tex, Rect2(pos + Vector2(0.06, 0.02), Vector2(0.88, 0.92)), false)
			_draw_building_hp(pos, building)
			return

	# 2i. Phase 10: Mech Cluster Shield Domes & Auto-Turrets, Biofuel Refinery, Chemfuel/Wood Generators & Passive Cooler
	if def_name in ["ShieldGeneratorMortar", "ShieldGeneratorBullets", "Turret_AutoMiniTurret", "Gloomlight", "BiofuelRefinery", "ChemfuelPoweredGenerator", "WoodFiredGenerator", "PassiveCooler"]:
		if def_name == "ShieldGeneratorMortar" or def_name == "ShieldGeneratorBullets":
			var sg_tex := _sprite_for_def(def_name, stuff, rot)
			var is_mortar_s := (def_name == "ShieldGeneratorMortar")
			var emp_off := int(building.get("empDisabledTicks", 0)) > 0
			var s_rad := float(building.get("shieldRadius", 4.6 if is_mortar_s else 3.4))
			var dome_col := Color(0.42, 0.78, 1.0, 0.44) if is_mortar_s else Color(1.0, 0.56, 0.38, 0.40)
			if not emp_off:
				var sb_dome := _load_rw_tex("other/shieldbubble.png")
				var d_pulse := 0.98 + sin(_clock * 3.2 + pos.x) * 0.02
				var d_sz := s_rad * 2.0 * d_pulse
				if sb_dome != null:
					draw_texture_rect(sb_dome, Rect2(pos + Vector2(0.50 - d_sz * 0.5, 0.50 - d_sz * 0.5), Vector2(d_sz, d_sz)), false, dome_col)
				draw_arc(pos + Vector2(0.50, 0.50), s_rad * d_pulse, 0.0, TAU, 48, Color(dome_col.r, dome_col.g, dome_col.b, 0.82), 0.055, true)
			draw_circle(pos + Vector2(0.50, 0.58), 0.56, Color(0.05, 0.08, 0.12, 0.46), true, -1.0, true)
			if sg_tex != null:
				draw_texture_rect(sg_tex, Rect2(pos + Vector2(-0.22, -0.22), Vector2(1.44, 1.44)), false)
			if emp_off:
				_draw_emp_sparks(pos + Vector2(0.50, 0.50))
			if is_mortar_s:
				var s_txt := "⚡ 방어막 EMP 과부하 해제!" if emp_off else "🛡 메카 박격포·탄도 방어막"
				_draw_name_pill(pos + Vector2(0.50, -0.58), s_txt, Color(0.06, 0.24, 0.34, 0.94) if emp_off else Color(0.08, 0.18, 0.30, 0.92), Color("#7cf4ff") if emp_off else Color("#9be8ff"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "Turret_AutoMiniTurret":
			var mb_tex := _load_rw_tex("things/building/mech/turretmechmini_base.png")
			var mt_tex := _load_rw_tex("things/building/mech/turretmechmini_top.png")
			draw_circle(pos + Vector2(0.50, 0.56), 0.48, Color(0.08, 0.06, 0.08, 0.44), true, -1.0, true)
			if mb_tex != null:
				draw_texture_rect(mb_tex, Rect2(pos + Vector2(-0.32, -0.32), Vector2(1.64, 1.64)), false)
			if mt_tex != null:
				var aim_m := float(building.get("aimAngle", PI))
				var world_scale := _scale()
				var origin := size * 0.5 - _center * world_scale
				var center_px := origin + (pos + Vector2(0.50, 0.48)) * world_scale
				draw_set_transform(center_px, aim_m, Vector2.ONE * world_scale)
				draw_texture_rect(mt_tex, Rect2(Vector2(-0.96, -0.96), Vector2(1.92, 1.92)), false)
				draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
			if int(building.get("empStunTicks", 0)) > 0:
				_draw_emp_sparks(pos + Vector2(0.50, 0.48))
			draw_circle(pos + Vector2(0.84, 0.84), 0.09, Color("#5ee8ff") if int(building.get("empStunTicks", 0)) > 0 else Color("#ff5448"), true, -1.0, true)
			_draw_building_hp(pos, building)
			return
		elif def_name == "Gloomlight":
			var gl_tex := _sprite_for_def(def_name, stuff, rot)
			draw_circle(pos + Vector2(0.50, 0.50), 1.35, Color(0.62, 0.34, 0.98, 0.24), true, -1.0, true)
			if gl_tex != null:
				draw_texture_rect(gl_tex, Rect2(pos + Vector2(0.04, 0.04), Vector2(0.92, 0.92)), false)
			return
		elif def_name == "BiofuelRefinery":
			var rf_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(-0.32, 0.04), Vector2(1.64, 1.02)), Color(0.06, 0.08, 0.07, 0.38))
			if rf_tex != null:
				draw_texture_rect(rf_tex, Rect2(pos + Vector2(-0.38, -0.14), Vector2(1.76, 1.20)), false)
			draw_circle(pos + Vector2(1.12, 0.88), 0.085, Color("#ffc858") if bool(building.get("powered", false)) else Color("#e06855"), true, -1.0, true)
			_draw_building_hp(pos, building)
			return
		elif def_name == "ChemfuelPoweredGenerator" or def_name == "WoodFiredGenerator":
			var gn_tex := _sprite_for_def(def_name, stuff, rot)
			var fuel_r := clampf(float(building.get("fuel", 0.0)) / 75.0, 0.0, 1.0)
			draw_rect(Rect2(pos + Vector2(-0.18, -0.10), Vector2(1.36, 1.24)), Color(0.06, 0.08, 0.07, 0.40))
			if gn_tex != null:
				draw_texture_rect(gn_tex, Rect2(pos + Vector2(-0.24, -0.24), Vector2(1.48, 1.48)), false)
			if bool(building.get("powered", false)):
				var gp := fposmod(_clock * 0.85 + pos.x * 0.3, 1.0)
				draw_circle(pos + Vector2(0.28, -0.12 - gp * 0.55), 0.12 + gp * 0.14, Color(0.92, 0.90, 0.84, (1.0 - gp) * 0.42), true, -1.0, true)
			_bar(pos + Vector2(0.10, 0.92), 0.80, fuel_r, Color("#ffbe55") if def_name == "ChemfuelPoweredGenerator" else Color("#d69b62"))
			draw_circle(pos + Vector2(0.96, 0.84), 0.085, Color("#6ef5a8") if bool(building.get("powered", false)) else Color("#e06855"), true, -1.0, true)
			_draw_building_hp(pos, building)
			return
		elif def_name == "PassiveCooler":
			var pc_tex := _sprite_for_def(def_name, stuff, rot)
			draw_circle(pos + Vector2(0.50, 0.50), 1.25, Color(0.48, 0.88, 1.0, 0.18), true, -1.0, true)
			if pc_tex != null:
				draw_texture_rect(pc_tex, Rect2(pos + Vector2(0.04, 0.04), Vector2(0.92, 0.92)), false)
			_bar(pos + Vector2(0.14, 0.88), 0.72, clampf(float(building.get("fuel", 0.0)) / 50.0, 0.0, 1.0), Color("#7ad8ff"))
			return

	# 2j. Phase 11: River Watermill Generator (Millhouse on bank + animated waterwheel paddles & foam in river!)
	if def_name == "WatermillGenerator":
		var is_emp11 := (str(_state.get("gameCondition", "")) == "SolarFlare")
		var wm_body := _load_rw_tex("things/building/power/watermillgenerator/watermillgeneratorbody_east.png")
		var wm_blade := _load_rw_tex("things/building/power/watermillgenerator/watermillgeneratorblades.png")
		var wheel_c := pos + Vector2(-0.56, 0.50)
		# River whitewater foam wake churned by the spinning waterwheel
		for fi in range(4):
			var fp := fposmod(_clock * 1.35 + float(fi) * 0.25 + pos.y * 0.17, 1.0)
			var fy := wheel_c.y - 0.34 + fp * 1.15
			var fx := wheel_c.x + sin(fp * TAU + float(fi)) * 0.14
			draw_circle(Vector2(fx, fy), 0.11 + (1.0 - fp) * 0.09, Color(0.86, 0.97, 1.0, (1.0 - fp) * 0.55), true, -1.0, true)
		draw_rect(Rect2(pos + Vector2(-0.10, -0.30), Vector2(1.36, 1.64)), Color(0.06, 0.08, 0.07, 0.38))
		if wm_body != null:
			draw_texture_rect(wm_body, Rect2(pos + Vector2(-1.22, -0.78), Vector2(2.60, 2.60)), false)
		if wm_blade != null:
			var bw := 1.46
			var bh := bw * float(wm_blade.get_height()) / maxf(1.0, float(wm_blade.get_width()))
			var world_scale := _scale()
			var origin := size * 0.5 - _center * world_scale
			for bi in range(4):
				var cyc := fposmod(_clock * 1.55 + float(bi) * 0.25, 1.0)
				var ang_w := cyc * TAU
				var y_off := sin(ang_w) * 0.42
				var vis := clampf(0.35 + cos(ang_w) * 0.65, 0.0, 1.0)
				if vis <= 0.08:
					continue
				var b_px := origin + (wheel_c + Vector2(0.0, y_off)) * world_scale
				draw_set_transform(b_px, 0.0, Vector2(world_scale, world_scale * (0.55 + vis * 0.45)))
				draw_texture_rect(wm_blade, Rect2(Vector2(-bw * 0.48, -bh * 0.5), Vector2(bw, bh)), false, Color(0.92, 0.84, 0.72, 0.55 + vis * 0.45))
			draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
		var wm_led := Color("#e06855") if is_emp11 else Color("#6ef5b8")
		draw_circle(pos + Vector2(0.96, 0.96), 0.095, wm_led, true, -1.0, true)
		if is_emp11:
			_draw_emp_sparks(pos + Vector2(0.50, 0.50))
		_draw_building_hp(pos, building)
		return

	# 2k. Phase 12: Archotech Relics — Vanometric Power Cell (1:2 glowing cylinder) & Psychic Emanator (soothing aura waves)
	if def_name == "VanometricPowerCell" or def_name == "PsychicEmanator":
		if def_name == "VanometricPowerCell":
			var vp_tex := _load_rw_tex("things/building/special/vanometricpowercell_east.png" if (rot % 2 == 1) else "things/building/special/vanometricpowercell_north.png")
			var vpulse := 0.90 + sin(_clock * 4.2 + pos.x) * 0.10
			draw_circle(pos + Vector2(0.50, 0.42), 0.92 * vpulse, Color(0.84, 1.0, 0.62, 0.24), true, -1.0, true)
			draw_rect(Rect2(pos + Vector2(0.06, -0.36), Vector2(0.88, 1.68)), Color(0.05, 0.08, 0.07, 0.40))
			if vp_tex != null:
				var vp_rect := Rect2(pos + Vector2(-0.42, 0.02), Vector2(1.84, 0.96)) if (rot % 2 == 1) else Rect2(pos + Vector2(0.02, -0.44), Vector2(0.96, 1.84))
				draw_texture_rect(vp_tex, vp_rect, false)
			draw_circle(pos + Vector2(0.84, 0.86), 0.085, Color("#b8ff72"), true, -1.0, true)
			_draw_building_hp(pos, building)
			return
		elif def_name == "PsychicEmanator":
			var pe_tex := _sprite_for_def(def_name, stuff, rot)
			var active_pe := bool(building.get("powered", false)) and str(_state.get("gameCondition", "")) != "SolarFlare"
			if active_pe:
				draw_circle(pos + Vector2(0.50, 0.50), 2.4, Color(0.38, 0.88, 1.0, 0.11), true, -1.0, true)
				for ri in range(3):
					var rp := fposmod(_clock * 0.45 + float(ri) / 3.0, 1.0)
					draw_arc(pos + Vector2(0.50, 0.50), 0.45 + rp * 2.6, 0.0, TAU, 36, Color(0.52, 0.94, 1.0, (1.0 - rp) * 0.55), 0.045, true)
			draw_circle(pos + Vector2(0.50, 0.58), 0.44, Color(0.05, 0.09, 0.11, 0.38), true, -1.0, true)
			if pe_tex != null:
				draw_texture_rect(pe_tex, Rect2(pos + Vector2(-0.08, -0.10), Vector2(1.16, 1.16)), false)
			_draw_building_hp(pos, building)
			return

	# 2l. Phase 14: Tactical IED Minefield (HE / EMP / Incendiary / Antigrain Warhead IEDs)
	if def_name.begins_with("TrapIED_"):
		var ied_tex := _sprite_for_def(def_name, stuff, rot)
		var is_ag := (def_name == "TrapIED_AntigrainWarhead")
		var ring_c := Color("#ffe875") if is_ag else (Color("#5ee8ff") if def_name == "TrapIED_EMP" else (Color("#ff8844") if def_name == "TrapIED_Incendiary" else Color("#ff6454")))
		var ipulse := 0.88 + sin(_clock * 5.2 + pos.x) * 0.12
		draw_circle(pos + Vector2(0.50, 0.60), 0.36, Color(0.06, 0.08, 0.07, 0.38), true, -1.0, true)
		draw_arc(pos + Vector2(0.50, 0.52), (0.56 if is_ag else 0.42) * ipulse, 0.0, TAU, 24, Color(ring_c.r, ring_c.g, ring_c.b, 0.72), 0.04, true)
		if ied_tex != null:
			var isz := 1.06 if is_ag else 0.92
			draw_texture_rect(ied_tex, Rect2(pos + Vector2(0.50 - isz * 0.5, 0.50 - isz * 0.5), Vector2(isz, isz)), false)
		if is_ag:
			_draw_name_pill(pos + Vector2(0.50, -0.46), "☢ 반물질 지뢰", Color(0.28, 0.20, 0.05, 0.92), Color("#fff29c"))
		_draw_building_hp(pos, building)
		return

	# 2m. Phase 15: Long-Range Mineral Scanner (700W radar dish + golden scan waves) & Chemical Drug Lab
	if def_name == "LongRangeMineralScanner" or def_name == "DrugLab":
		if def_name == "LongRangeMineralScanner":
			var lrs_tex := _sprite_for_def(def_name, stuff, rot)
			var is_emp15 := (str(_state.get("gameCondition", "")) == "SolarFlare")
			var active_lrs := bool(building.get("powered", false)) and not is_emp15
			draw_circle(pos + Vector2(0.50, 0.58), 0.72, Color(0.05, 0.09, 0.10, 0.44), true, -1.0, true)
			if active_lrs:
				for si in range(3):
					var sp := fposmod(_clock * 0.52 + float(si) / 3.0, 1.0)
					var s_col := Color(1.0, 0.86, 0.36, (1.0 - sp) * 0.62) if si == 0 else Color(0.38, 0.94, 0.86, (1.0 - sp) * 0.52)
					draw_arc(pos + Vector2(0.50, 0.44), 0.46 + sp * 2.1, -PI * 0.88, -PI * 0.12, 24, s_col, 0.05, true)
			if lrs_tex != null:
				draw_texture_rect(lrs_tex, Rect2(pos + Vector2(-0.34, -0.42), Vector2(1.68, 1.68)), false)
			if is_emp15:
				_draw_emp_sparks(pos + Vector2(0.50, 0.50))
			draw_circle(pos + Vector2(1.02, 0.96), 0.09, Color("#ffd966") if active_lrs else Color("#e06855"), true, -1.0, true)
			_draw_name_pill(pos + Vector2(0.50, -0.62), "📡 장거리 광물 스캐너 (700W)", Color(0.08, 0.22, 0.24, 0.90), Color("#ffe68a"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "DrugLab":
			var dl_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(-0.32, 0.08), Vector2(1.64, 0.94)), Color(0.06, 0.09, 0.08, 0.38))
			var bpulse := 0.86 + sin(_clock * 5.4 + pos.x) * 0.14
			draw_circle(pos + Vector2(0.46, 0.34), 0.48 * bpulse, Color(0.38, 0.96, 0.82, 0.22), true, -1.0, true)
			if dl_tex != null:
				draw_texture_rect(dl_tex, Rect2(pos + Vector2(-0.38, -0.06), Vector2(1.76, 1.08)), false)
			_draw_name_pill(pos + Vector2(0.50, -0.48), "🧪 화학 약물 연구실", Color(0.06, 0.24, 0.22, 0.90), Color("#92fbe0"))
			_draw_building_hp(pos, building)
			return

	# 2n. Phase 16: Nutrient Paste Dispenser (300W) & Hopper, ShipChunk Salvage, Crashed Defoliator Ship Part & Heavy Auto-Charge Turret
	if def_name in ["NutrientPasteDispenser", "Hopper", "ShipChunk", "DefoliatorShipPart", "Turret_AutoChargeBlaster"]:
		if def_name == "NutrientPasteDispenser":
			var npd_tex := _sprite_for_def(def_name, stuff, rot)
			var is_emp16 := (str(_state.get("gameCondition", "")) == "SolarFlare")
			var active_npd := bool(building.get("powered", false)) and not is_emp16
			draw_rect(Rect2(pos + Vector2(-0.36, -0.28), Vector2(1.72, 1.64)), Color(0.05, 0.09, 0.08, 0.42))
			if active_npd:
				var vpulse := 0.88 + sin(_clock * 4.6 + pos.x) * 0.12
				draw_circle(pos + Vector2(0.50, 0.45), 0.68 * vpulse, Color(0.45, 0.96, 0.66, 0.22), true, -1.0, true)
			if npd_tex != null:
				draw_texture_rect(npd_tex, Rect2(pos + Vector2(-0.42, -0.42), Vector2(1.84, 1.84)), false)
			draw_circle(pos + Vector2(1.04, 1.02), 0.09, Color("#7ef59e") if active_npd else Color("#e06855"), true, -1.0, true)
			_draw_name_pill(pos + Vector2(0.50, -0.64), "🥣 영양 죽 배급기 (300W · 식중독 0%)", Color(0.06, 0.24, 0.16, 0.90), Color("#9ef7b8"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "Hopper":
			var hop_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(0.04, 0.08), Vector2(0.92, 0.88)), Color(0.06, 0.08, 0.08, 0.34))
			if hop_tex != null:
				draw_texture_rect(hop_tex, Rect2(pos + Vector2(0.02, 0.02), Vector2(0.96, 0.96)), false)
			draw_circle(pos + Vector2(0.50, 0.48), 0.16, Color(0.92, 0.84, 0.56, 0.65), true, -1.0, true)
			_draw_building_hp(pos, building)
			return
		elif def_name == "ShipChunk":
			var sc_vars: Array[String] = [
				"things/building/exotic/shipchunk/shipchunka.png",
				"things/building/exotic/shipchunk/shipchunkb.png",
				"things/building/exotic/shipchunk/shipchunkc.png",
			]
			var sc_tex := _load_rw_tex(sc_vars[int(building.get("variant", 0)) % sc_vars.size()])
			draw_circle(pos + Vector2(0.50, 0.58), 0.68, Color(0.06, 0.08, 0.10, 0.42), true, -1.0, true)
			if sc_tex != null:
				draw_texture_rect(sc_tex, Rect2(pos + Vector2(-0.32, -0.32), Vector2(1.64, 1.64)), false)
			_draw_name_pill(pos + Vector2(0.50, -0.52), "🛰 우주선 잔해 (해체: 강철+부품)", Color(0.08, 0.20, 0.28, 0.90), Color("#a8eeff"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "DefoliatorShipPart":
			var def_tex := _sprite_for_def(def_name, stuff, rot)
			var def_info: Dictionary = _state.get("defoliatorShip", {})
			var d_rad := maxf(4.2, float(def_info.get("radius", 4.5)))
			var dpulse := 0.94 + sin(_clock * 3.6) * 0.06
			draw_circle(pos + Vector2(0.50, 0.50), d_rad * 0.65, Color(0.54, 0.86, 0.22, 0.12), true, -1.0, true)
			draw_arc(pos + Vector2(0.50, 0.50), d_rad * dpulse, 0.0, TAU, 48, Color(0.66, 0.96, 0.28, 0.68), 0.06, true)
			draw_circle(pos + Vector2(0.50, 0.58), 0.95, Color(0.08, 0.12, 0.05, 0.48), true, -1.0, true)
			if def_tex != null:
				draw_texture_rect(def_tex, Rect2(pos + Vector2(-0.72, -0.38), Vector2(2.44, 1.68)), false)
			_draw_name_pill(pos + Vector2(0.50, -0.68), "☣ 고엽·독성 함선 (식생 고사 반경 %.1fm)" % d_rad, Color(0.18, 0.28, 0.06, 0.94), Color("#c6ff72"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "Turret_AutoChargeBlaster":
			var lb_tex := _load_rw_tex("things/building/mech/turretmechlarge_base.png")
			var lt_tex := _load_rw_tex("things/building/mech/turretmechmini_top.png")
			draw_circle(pos + Vector2(0.50, 0.58), 0.72, Color(0.06, 0.09, 0.12, 0.48), true, -1.0, true)
			if lb_tex != null:
				draw_texture_rect(lb_tex, Rect2(pos + Vector2(-0.56, -0.56), Vector2(2.12, 2.12)), false)
			if lt_tex != null:
				var aim_b := float(building.get("aimAngle", PI))
				var world_scale := _scale()
				var origin := size * 0.5 - _center * world_scale
				var center_px := origin + (pos + Vector2(0.50, 0.48)) * world_scale
				draw_set_transform(center_px, aim_b, Vector2.ONE * world_scale)
				draw_texture_rect(lt_tex, Rect2(Vector2(-1.18, -1.18), Vector2(2.36, 2.36)), false, Color("#9ee8ff"))
				draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
			if int(building.get("empStunTicks", 0)) > 0:
				_draw_emp_sparks(pos + Vector2(0.50, 0.48))
			draw_circle(pos + Vector2(1.02, 1.02), 0.10, Color("#5ee8ff") if int(building.get("empStunTicks", 0)) > 0 else Color("#ff5448"), true, -1.0, true)
			_draw_building_hp(pos, building)
			return

	# 2o. Phase 17: Sterile Hospital (HospitalBed & 80W VitalsMonitor) & Stonecutter's Table
	if def_name in ["HospitalBed", "VitalsMonitor", "TableStonecutter"]:
		if def_name == "HospitalBed":
			var hb_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(0.04, -0.22), Vector2(0.92, 1.44)), Color(0.06, 0.10, 0.12, 0.28))
			if hb_tex != null:
				draw_texture_rect(hb_tex, Rect2(pos + Vector2(-0.04, -0.34), Vector2(1.08, 1.62)), false)
			draw_circle(pos + Vector2(0.50, 0.72), 0.16, Color("#d44646"), true, -1.0, true)
			_cross(pos + Vector2(0.50, 0.72), 0.10, IVORY)
			_draw_building_hp(pos, building)
			return
		elif def_name == "VitalsMonitor":
			var vm_tex := _sprite_for_def(def_name, stuff, rot)
			var vm_on := bool(building.get("powered", false)) and str(_state.get("gameCondition", "")) != "SolarFlare"
			draw_circle(pos + Vector2(0.50, 0.56), 0.38, Color(0.06, 0.10, 0.10, 0.32), true, -1.0, true)
			if vm_on:
				var ecg_p := 0.86 + sin(_clock * 6.5) * 0.14
				draw_arc(pos + Vector2(0.50, 0.48), 0.56 * ecg_p, 0.0, TAU, 24, Color(0.36, 0.96, 0.86, 0.68), 0.045, true)
			if vm_tex != null:
				draw_texture_rect(vm_tex, Rect2(pos + Vector2(0.02, 0.02), Vector2(0.96, 0.96)), false)
			draw_circle(pos + Vector2(0.76, 0.26), 0.08, Color("#5cf7a8") if vm_on else Color("#e06855"), true, -1.0, true)
			_draw_name_pill(pos + Vector2(0.50, -0.52), "💓 생체신호 모니터 (80W · 무균 병원)", Color(0.05, 0.24, 0.26, 0.92), Color("#8ef7ff"))
			_draw_building_hp(pos, building)
			return
		elif def_name == "TableStonecutter":
			var sc_tex := _sprite_for_def(def_name, stuff, rot)
			draw_rect(Rect2(pos + Vector2(-0.34, 0.06), Vector2(1.68, 0.96)), Color(0.06, 0.08, 0.08, 0.36))
			if sc_tex != null:
				draw_texture_rect(sc_tex, Rect2(pos + Vector2(-0.42, -0.06), Vector2(1.84, 1.10)), false)
			_draw_name_pill(pos + Vector2(0.50, -0.48), "🪨 석재 가공대 (화강암·대리석 벽돌)", Color(0.18, 0.19, 0.20, 0.92), Color("#ebe4d8"))
			_draw_building_hp(pos, building)
			return

	# 3. Regular & multi-directional extracted building sprites
	var sprite := _sprite_for_def(def_name, stuff, rot)
	if sprite != null:
		var draw_rect_box := Rect2(pos + Vector2(0.02, 0.02), Vector2(0.96, 0.96))
		var tint := Color.WHITE
		match def_name:
			"Door", "Autodoor":
				draw_rect(Rect2(pos, Vector2.ONE), Color(0.28, 0.22, 0.16, 0.85))
				tint = Color("#d7b081")
			"Bed":
				tint = Color("#e09952") if bool(building.get("prisoner", false)) else Color("#e3caa0")
			"SimpleResearchBench", "TableButcher":
				draw_rect(Rect2(pos + Vector2(0.04, 0.14), Vector2(0.94, 0.84)), Color(0.08, 0.10, 0.08, 0.26))
				draw_rect_box = Rect2(pos + Vector2(-0.04, 0.04), Vector2(1.08, 0.92))
				tint = Color("#ccb896")
			"ElectricStove":
				draw_rect(Rect2(pos + Vector2(0.04, 0.14), Vector2(0.94, 0.84)), Color(0.08, 0.10, 0.08, 0.26))
				draw_rect_box = Rect2(pos + Vector2(-0.04, 0.04), Vector2(1.08, 0.92))
				tint = Color("#cfd4d0")
			"Cooler":
				tint = Color("#c8d0ce")
			"TrapSpike":
				draw_rect_box = Rect2(pos + Vector2(0.08, 0.08), Vector2(0.84, 0.84))
				tint = Color("#b4bcb8") if stuff == "Steel" else Color("#c2a274")
			"TorchLamp", "Campfire":
				var pulse := 0.88 + sin(_clock * 7.5 + pos.x * 1.7 + pos.y) * 0.12
				draw_circle(pos + Vector2(0.5, 0.5), 1.45 * pulse, Color(1.0, 0.72, 0.32, 0.11), true, -1.0, true)
				draw_circle(pos + Vector2(0.5, 0.5), 0.58 * pulse, Color(1.0, 0.80, 0.42, 0.20), true, -1.0, true)
				draw_rect_box = Rect2(pos + Vector2(0.10, 0.06), Vector2(0.80, 0.88))
			"SolarGenerator":
				draw_rect(Rect2(pos + Vector2(0.04, 0.10), Vector2(0.96, 0.92)), Color(0.08, 0.10, 0.08, 0.28))
				draw_rect_box = Rect2(pos + Vector2(-0.03, -0.03), Vector2(1.06, 1.06))
			"Battery":
				draw_rect(Rect2(pos + Vector2(0.08, 0.12), Vector2(0.88, 0.86)), Color(0.08, 0.10, 0.08, 0.25))
		draw_texture_rect(sprite, draw_rect_box, false, tint)

		if def_name == "Bed" and bool(building.get("medical", false)):
			draw_circle(pos + Vector2(0.5, 0.58), 0.18, Color("#c94c4c"))
			_cross(pos + Vector2(0.5, 0.58), 0.11, IVORY)
		elif def_name == "Bed" and bool(building.get("prisoner", false)):
			draw_rect(Rect2(pos + Vector2(0.32, 0.46), Vector2(0.36, 0.24)), Color("#5a3210"))
			for bx in [0.39, 0.50, 0.61]:
				_stroke(pos, Vector2(bx, 0.47), Vector2(bx, 0.69), Color("#f5c273"), 0.032)
		elif def_name == "Battery":
			var charge := clampf(float(building.get("charge", 0.0)) / BATTERY_CAPACITY, 0.0, 1.0)
			_bar(pos + Vector2(0.18, 0.78), 0.64, charge, Color("#7dd4a0"))
		elif def_name == "Heater":
			draw_circle(pos + Vector2(0.76, 0.76), 0.09, Color("#f2a65a") if bool(building.get("powered", false)) else INK)
		elif def_name == "Cooler":
			draw_circle(pos + Vector2(0.22, 0.5), 0.09, Color("#6bc5e8"))
			draw_circle(pos + Vector2(0.80, 0.5), 0.09, Color("#e87556"))
		if str(_state.get("gameCondition", "")) == "SolarFlare" and def_name in ["SolarGenerator", "Battery", "Heater", "Cooler", "ElectricStove", "OrbitalTradeBeacon", "Autodoor"]:
			_draw_emp_sparks(pos + Vector2(0.5, 0.5))
		_draw_building_hp(pos, building)
		return

	_draw_structure(pos, building)


func _draw_emp_sparks(center: Vector2) -> void:
	var phase := _clock * 9.0 + center.x * 2.3 + center.y * 1.7
	var a1 := fposmod(phase, TAU)
	var p1 := center + Vector2(cos(a1), sin(a1)) * 0.34
	var p2 := center + Vector2(cos(a1 + 2.1), sin(a1 + 2.1)) * 0.28
	draw_line(p1, center + Vector2(0.06, -0.05), Color(0.55, 0.94, 1.0, 0.88), 0.045, true)
	draw_line(center + Vector2(0.06, -0.05), p2, Color(1.0, 0.84, 0.36, 0.88), 0.045, true)


func _draw_building_hp(pos: Vector2, building: Dictionary) -> void:
	var hp_ratio := float(building.get("hp", 1.0)) / maxf(1.0, float(building.get("maxHp", 1.0)))
	if hp_ratio < 0.96:
		_bar(pos + Vector2(0.12, 0.9), 0.76, hp_ratio, Color("#c68a5c"))


func _draw_rworld_item(cell: Vector2i, item: Dictionary, slot: int) -> void:
	var offsets: Array[Vector2] = [Vector2(0.50, 0.52), Vector2(0.28, 0.34), Vector2(0.72, 0.68), Vector2(0.72, 0.32)]
	var center: Vector2 = Vector2(cell) + offsets[slot % offsets.size()]
	var dn := str(item.get("defName", ""))
	var tex := _sprite_for_def(dn)
	if tex != null:
		var sz := 0.68 if slot == 0 else 0.54
		draw_circle(center + Vector2(0.02, 0.06), sz * 0.38, Color(0.08, 0.11, 0.08, 0.32), true, -1.0, true)
		draw_texture_rect(tex, Rect2(center - Vector2.ONE * (sz * 0.5), Vector2.ONE * sz), false)
	else:
		_draw_resource(center, str(item.get("type", "")), 0.28)
	var cnt := int(item.get("count", 1))
	if cnt > 1 and slot == 0:
		_draw_world_text(center + Vector2(0.16, 0.30), str(cnt), Color("#f6eed6"), 15)


func _draw_tex_flipped(tex: Texture2D, rect: Rect2, flip_x: bool, tint: Color = Color.WHITE) -> void:
	if tex == null:
		return
	if flip_x:
		var world_scale := _scale()
		var origin := size * 0.5 - _center * world_scale
		var center_world := rect.position + rect.size * 0.5
		var center_px := origin + center_world * world_scale
		draw_set_transform(center_px, 0.0, Vector2(-world_scale, world_scale))
		draw_texture_rect(tex, Rect2(-rect.size * 0.5, rect.size), false, tint)
		draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
	else:
		draw_texture_rect(tex, rect, false, tint)


func _draw_rworld_animal(animal: Dictionary, pos: Vector2) -> void:
	var sp := str(animal.get("species", "Deer"))
	var spr_base := str(animal.get("sprite", "deer/deermale"))
	var facing := str(animal.get("facing", "south"))
	var flip_x := (facing == "west")
	var dir_suf := "east" if (facing == "east" or facing == "west") else facing
	var tex := _load_rw_tex("things/pawn/animal/%s_%s.png" % [spr_base, dir_suf])
	if tex == null:
		tex = _load_rw_tex("things/pawn/animal/%s_south.png" % spr_base)
	var sz := float(ANIMAL_SCALE.get(sp, 0.95))
	draw_circle(pos + Vector2(0.02, 0.20), 0.30 * sz, Color(0.08, 0.12, 0.08, 0.38), true, -1.0, true)
	if bool(animal.get("manhunter", false)):
		draw_arc(pos + Vector2(0.0, 0.08), 0.44 * sz, 0.0, TAU, 24, Color(0.95, 0.32, 0.26, 0.85), 0.045, true)
	elif bool(animal.get("trainedGuard", false)):
		draw_arc(pos + Vector2(0.0, 0.08), 0.44 * sz, 0.0, TAU, 24, Color(0.46, 0.96, 0.68, 0.80), 0.045, true)
	if tex != null:
		var r := Rect2(pos - Vector2(sz * 0.5, sz * 0.56), Vector2(sz, sz))
		var ani_tint := Color.WHITE
		if sp == "Warg":
			ani_tint = Color("#6a645d")
		elif sp == "Bear_Grizzly":
			ani_tint = Color("#885f3e")
		_draw_tex_flipped(tex, r, flip_x, ani_tint)
	else:
		draw_circle(pos, 0.28, Color("#c6a87a"))

	if _selected_animal == str(animal.get("id", "")) and not _selected_animal.is_empty():
		_corners(pos - Vector2.ONE * (0.48 * sz), Vector2.ONE * (0.96 * sz), AMBER)

	# Hunt / Tame designation badges
	if bool(animal.get("designatedHunt", false)):
		var b := pos + Vector2(0.32, -0.34)
		draw_circle(b, 0.17, Color("#4a2620"), true, -1.0, true)
		draw_arc(b, 0.14, 0.0, TAU, 16, Color("#f28b73"), 0.032, true)
		_cross(b, 0.10, Color("#f28b73"))
	elif bool(animal.get("designatedTame", false)):
		var b := pos + Vector2(0.32, -0.34)
		draw_circle(b, 0.17, Color("#1d3e31"), true, -1.0, true)
		draw_arc(b, 0.14, 0.0, TAU, 16, Color("#7ee0a8"), 0.032, true)
		draw_circle(b, 0.06, Color("#7ee0a8"), true, -1.0, true)

	# Health bar if injured
	var hp := float(animal.get("hp", 50.0))
	var max_hp := float(animal.get("maxHp", 50.0))
	if hp < max_hp - 0.5:
		_bar(pos + Vector2(-0.26, -0.52), 0.52, hp / maxf(1.0, max_hp), Color("#e57d65"))
	if sp == "Boomalope" and bool(animal.get("tamed", false)):
		_bar(pos + Vector2(-0.26, 0.24), 0.52, float(animal.get("chemfuelFullness", 0.5)), Color("#f5c258"))

	# Name pill for rare Thrumbo, Alphabeavers, tamed pets, pack muffalo, or selected/manhunter animals
	if sp == "Thrumbo" or sp == "Alphabeaver" or bool(animal.get("tamed", false)) or bool(animal.get("manhunter", false)) or _selected_animal == str(animal.get("id", "")):
		var bg := Color(0.28, 0.22, 0.06, 0.90) if sp == "Thrumbo" else (Color(0.28, 0.18, 0.07, 0.88) if sp == "Alphabeaver" else (Color(0.34, 0.10, 0.10, 0.84) if bool(animal.get("manhunter", false)) else Color(0.08, 0.24, 0.22, 0.82)))
		var fg := Color("#fff0a6") if sp == "Thrumbo" else (Color("#ffd896") if sp == "Alphabeaver" else (Color("#ffb4a4") if bool(animal.get("manhunter", false)) else Color("#98ebd2")))
		var pill_txt := ("★ %s" % str(animal.get("name", sp))) if sp == "Thrumbo" else str(animal.get("name", sp))
		_draw_name_pill(pos + Vector2(0.0, 0.52 if sp == "Thrumbo" else 0.44), pill_txt, bg, fg)


func _draw_rworld_mechanoid(actor: Dictionary, pos: Vector2) -> void:
	var dead := bool(actor.get("dead", false))
	var sprite_name := str(actor.get("mechSprite", "scyther"))
	var facing := str(actor.get("facing", "west"))
	var flip_x := (facing == "west")
	var dir_suf := "east" if (facing == "east" or facing == "west") else facing
	var tex := _load_rw_tex("things/pawn/mechanoid/%s_%s.png" % [sprite_name, dir_suf])
	if tex == null:
		tex = _load_rw_tex("things/pawn/mechanoid/%s_south.png" % sprite_name)
	var sz := 1.65 if "centipede" in sprite_name else (1.46 if "termite" in sprite_name else (1.24 if "pikeman" in sprite_name else (1.22 if "scyther" in sprite_name else 1.12)))
	draw_circle(pos + Vector2(0.02, 0.20), 0.36 * sz, Color(0.06, 0.09, 0.12, 0.46), true, -1.0, true)
	if bool(actor.get("isBreacher", false)) and not dead:
		draw_arc(pos + Vector2(0.0, 0.06), 0.52 * sz, 0.0, TAU, 24, Color(0.48, 0.95, 1.0, 0.72), 0.045, true)
	elif sprite_name == "centipedeburner" and not dead:
		draw_arc(pos + Vector2(0.0, 0.06), 0.52 * sz, 0.0, TAU, 24, Color(1.0, 0.50, 0.20, 0.78), 0.050, true)
	var fade := 0.45 if dead else 1.0
	var is_emp_stun := int(actor.get("empStunTicks", 0)) > 0 and not dead
	_draw_tex_flipped(tex, Rect2(pos - Vector2(sz * 0.5, sz * 0.55), Vector2(sz, sz)), flip_x, Color(fade, fade, fade, 1.0))
	if is_emp_stun:
		draw_arc(pos + Vector2(0.0, 0.02), 0.54 * sz, 0.0, TAU, 24, Color(0.38, 0.94, 1.0, 0.88), 0.055, true)
		_draw_emp_sparks(pos)
	if dead:
		_cross(pos, 0.18, Color("#7de6ff"))
	else:
		var hp := float(actor.get("health", 100.0))
		_bar(pos + Vector2(-0.32, -0.58 * sz * 0.8), 0.64, hp / 100.0, Color("#5cf2ff") if is_emp_stun else Color("#6be0ff"))
	var m_pill := ("⚡기절 · %s" % str(actor.get("name", "메카노이드"))) if is_emp_stun else str(actor.get("name", "메카노이드"))
	_draw_name_pill(pos + Vector2(0.0, 0.48 * maxf(1.0, sz * 0.72)), m_pill, Color(0.05, 0.24, 0.34, 0.92) if is_emp_stun else Color(0.08, 0.18, 0.28, 0.86), Color("#8beaff"))


func _draw_rworld_insectoid(actor: Dictionary, pos: Vector2) -> void:
	var dead := bool(actor.get("dead", false))
	var spr_base := str(actor.get("insectSprite", "megaspider/megaspider"))
	var facing := str(actor.get("facing", "west"))
	var flip_x := (facing == "west")
	var dir_suf := "east" if (facing == "east" or facing == "west") else facing
	var tex := _load_rw_tex("things/pawn/animal/%s_%s.png" % [spr_base, dir_suf])
	if tex == null:
		tex = _load_rw_tex("things/pawn/animal/%s_south.png" % spr_base)
	var sz := 1.42 if "megaspider" in spr_base else (1.10 if "spelopede" in spr_base else 0.82)
	draw_circle(pos + Vector2(0.02, 0.20), 0.34 * sz, Color(0.08, 0.14, 0.06, 0.46), true, -1.0, true)
	var fade := 0.45 if dead else 1.0
	_draw_tex_flipped(tex, Rect2(pos - Vector2(sz * 0.5, sz * 0.54), Vector2(sz, sz)), flip_x, Color(fade, fade, fade, 1.0))
	if dead:
		_cross(pos, 0.16, Color("#96f268"))
	else:
		var hp := float(actor.get("health", 100.0))
		_bar(pos + Vector2(-0.30, -0.54 * sz * 0.82), 0.60, hp / 100.0, Color("#98f264"))
	_draw_name_pill(pos + Vector2(0.0, 0.46 * maxf(0.95, sz * 0.72)), str(actor.get("name", "군락 곤충")), Color(0.12, 0.24, 0.08, 0.88), Color("#b4ff82"))


func _draw_rworld_projectile(proj: Dictionary) -> void:
	var sx := float(proj.get("start_x", 0.0))
	var sy := float(proj.get("start_y", 0.0))
	var tx := float(proj.get("tx", 0.0))
	var ty := float(proj.get("ty", 0.0))
	var x := float(proj.get("x", 0.0))
	var y := float(proj.get("y", 0.0))
	var z := float(proj.get("z", 0.0))
	var kind := str(proj.get("kind", "Shell_HighExplosive"))
	var is_rkt := bool(proj.get("is_rocket", false))
	var is_orb_sh := bool(proj.get("is_orbital_shell", false))
	var is_mol := bool(proj.get("is_molotov", false))
	var blast_r := float(proj.get("radius", 2.8))
	if is_mol:
		var m_pos := Vector2(x, y - z * 0.36)
		draw_arc(Vector2(tx, ty), blast_r * 0.45, 0.0, TAU, 24, Color(1.0, 0.48, 0.16, 0.80), 0.055, true)
		var m_dir := (Vector2(tx, ty) - Vector2(sx, sy)).normalized()
		draw_line(m_pos - m_dir * 0.55, m_pos, Color(1.0, 0.55, 0.14, 0.88), 0.22, true)
		draw_circle(m_pos + Vector2(0.0, -0.14), 0.22, Color(1.0, 0.86, 0.32, 0.85), true, -1.0, true)
		var mtex := _load_rw_tex("things/projectile/molotov.png")
		if mtex != null:
			var world_scale := _scale()
			var origin := size * 0.5 - _center * world_scale
			var px_m := origin + m_pos * world_scale
			draw_set_transform(px_m, _clock * 12.0, Vector2.ONE * world_scale)
			draw_texture_rect(mtex, Rect2(Vector2(-0.38, -0.38), Vector2(0.76, 0.76)), false)
			draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
		return
	if is_rkt:
		var dir_v := (Vector2(tx, ty) - Vector2(sx, sy)).normalized()
		var draw_pos_r := Vector2(x, y - z * 0.28)
		draw_arc(Vector2(tx, ty), blast_r * 0.32, 0.0, TAU, 28, Color(1.0, 0.38, 0.22, 0.78), 0.055, true)
		# Blazing rocket exhaust smoke & flame trail
		for ti in range(4):
			var back := draw_pos_r - dir_v * (0.32 + float(ti) * 0.34)
			draw_circle(back, 0.18 + float(ti) * 0.06, Color(0.92, 0.88, 0.82, 0.48 - float(ti) * 0.09), true, -1.0, true)
		draw_line(draw_pos_r - dir_v * 0.85, draw_pos_r, Color(1.0, 0.62, 0.18, 0.90), 0.22, true)
		draw_line(draw_pos_r - dir_v * 0.48, draw_pos_r, Color(1.0, 0.96, 0.76, 0.96), 0.11, true)
		var rtex := _load_rw_tex("things/projectile/rocket_big.png" if kind == "Rocket_Doomsday" else "things/projectile/rocket_swarm.png")
		if rtex != null:
			var ang_r := dir_v.angle() + PI * 0.5
			var world_scale := _scale()
			var origin := size * 0.5 - _center * world_scale
			var px_r := origin + draw_pos_r * world_scale
			var rsz := 1.08 if kind == "Rocket_Doomsday" else 0.82
			draw_set_transform(px_r, ang_r, Vector2.ONE * world_scale)
			draw_texture_rect(rtex, Rect2(Vector2(-rsz * 0.5, -rsz * 0.5), Vector2(rsz, rsz)), false)
			draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
		return
	if is_orb_sh:
		draw_arc(Vector2(tx, ty), 0.95, 0.0, TAU, 28, Color(1.0, 0.35, 0.24, 0.82), 0.06, true)
		_cross(Vector2(tx, ty), 0.45, Color(1.0, 0.55, 0.32, 0.85))
		var sky_p := Vector2(x, y - z * 0.55)
		draw_line(sky_p + Vector2(0.45, -2.6), sky_p, Color(1.0, 0.58, 0.22, 0.85), 0.22, true)
		draw_line(sky_p + Vector2(0.24, -1.4), sky_p, Color(1.0, 0.95, 0.78, 0.96), 0.11, true)
		draw_circle(sky_p, 0.24, Color(1.0, 0.88, 0.55, 0.95), true, -1.0, true)
		return
	# Faint parabolic target arc + ground target reticle
	var arc_col := Color(1.0, 0.92, 0.48, 0.65) if kind == "Shell_AntigrainWarhead" else (Color(0.38, 0.90, 1.0, 0.50) if kind == "Shell_EMP" else (Color(1.0, 0.52, 0.24, 0.48) if kind == "Shell_Incendiary" else Color(0.95, 0.72, 0.35, 0.32)))
	draw_dashed_line(Vector2(sx, sy), Vector2(tx, ty), arc_col, 0.04, 0.25, true, true)
	draw_arc(Vector2(tx, ty), 0.90 if kind == "Shell_AntigrainWarhead" else (0.65 if kind == "Shell_EMP" else 0.55), 0.0, TAU, 24, arc_col.lightened(0.15), 0.05, true)
	# Ground shadow & elevated flying mortar shell
	draw_circle(Vector2(x, y + 0.10), 0.22, Color(0.05, 0.06, 0.05, 0.35), true, -1.0, true)
	var draw_pos := Vector2(x, y - z * 0.45)
	var smoke_pos := draw_pos - (Vector2(tx, ty) - Vector2(sx, sy)).normalized() * 0.45
	draw_circle(smoke_pos, 0.18 if kind == "Shell_AntigrainWarhead" else 0.16, Color(1.0, 0.94, 0.58, 0.72) if kind == "Shell_AntigrainWarhead" else (Color(0.55, 0.92, 1.0, 0.55) if kind == "Shell_EMP" else Color(0.85, 0.82, 0.76, 0.45)), true, -1.0, true)
	var sh_rel := "things/projectile/shellantigrainwarhead.png" if kind == "Shell_AntigrainWarhead" else ("things/projectile/shellemp.png" if kind == "Shell_EMP" else ("things/projectile/shellincendiary.png" if kind == "Shell_Incendiary" else "things/projectile/shellhighexplosive.png"))
	var stex := _load_rw_tex(sh_rel)
	if stex != null:
		var ang := (Vector2(tx, ty) - Vector2(sx, sy)).angle() + PI * 0.5
		var world_scale := _scale()
		var origin := size * 0.5 - _center * world_scale
		var px := origin + draw_pos * world_scale
		draw_set_transform(px, ang, Vector2.ONE * world_scale)
		draw_texture_rect(stex, Rect2(Vector2(-0.42, -0.42), Vector2(0.84, 0.84)), false)
		draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)
	else:
		draw_circle(draw_pos, 0.16, Color("#ffaa44"))


func _draw_rworld_smoke_cloud(smk: Dictionary) -> void:
	var cx := float(smk.get("x", 0.0))
	var cy := float(smk.get("y", 0.0))
	var rad := float(smk.get("radius", 3.6))
	var center := Vector2(cx, cy)
	var stex := _load_rw_tex("things/mote/smoke.png")
	draw_circle(center, rad * 0.92, Color(0.76, 0.80, 0.84, 0.32), true, -1.0, true)
	draw_arc(center, rad, 0.0, TAU, 40, Color(0.86, 0.90, 0.94, 0.55), 0.05, true)
	for pi in range(9):
		var ang := float(pi) * TAU / 9.0 + _clock * 0.32
		var dist_p := (0.28 + float(pi % 3) * 0.24) * rad
		var ppos := center + Vector2(cos(ang), sin(ang)) * dist_p
		var psz := rad * (0.72 + float(pi % 2) * 0.22)
		if stex != null:
			draw_texture_rect(stex, Rect2(ppos - Vector2(psz * 0.5, psz * 0.5), Vector2(psz, psz)), false, Color(0.86, 0.90, 0.93, 0.78))
		else:
			draw_circle(ppos, psz * 0.38, Color(0.82, 0.85, 0.88, 0.45), true, -1.0, true)
	_draw_name_pill(center + Vector2(0.0, -rad * 0.75), "💨 연막 차폐 (포탑 조준 차단 · 명중 -70%)", Color(0.16, 0.20, 0.24, 0.90), Color("#e6eef5"))


func _draw_rworld_drop_pod(dpod: Dictionary) -> void:
	var x := float(dpod.get("x", 0.0))
	var y := float(dpod.get("y", 0.0))
	var z := maxf(float(dpod.get("z", 0.0)), 0.0)
	var asc := bool(dpod.get("ascending", false))
	var is_mech := bool(dpod.get("mechanoid", false))
	var is_meteor := bool(dpod.get("is_meteorite", false))
	var is_chunk := bool(dpod.get("is_ship_chunk", false))
	var ground := Vector2(x, y)
	if is_meteor:
		var m_sh := _load_rw_tex("things/skyfaller/skyfallershadowcircle.png")
		var m_sz := clampf(2.2 - z * 0.12, 0.85, 2.2)
		if m_sh != null:
			draw_texture_rect(m_sh, Rect2(ground - Vector2(m_sz * 0.5, m_sz * 0.35), Vector2(m_sz, m_sz * 0.7)), false, Color(0.0, 0.0, 0.0, 0.50))
		draw_arc(ground, 1.25, 0.0, TAU, 32, Color(1.0, 0.58, 0.20, 0.78), 0.06, true)
		var m_sky := ground + Vector2(z * 0.34, -z * 0.76)
		draw_line(m_sky + Vector2(1.15, -2.55), m_sky, Color(1.0, 0.52, 0.16, 0.85), 0.56, true)
		draw_line(m_sky + Vector2(0.65, -1.45), m_sky, Color(1.0, 0.94, 0.70, 0.95), 0.26, true)
		var met_tex := _load_rw_tex("things/skyfaller/meteorite.png")
		if met_tex != null:
			draw_texture_rect(met_tex, Rect2(m_sky - Vector2(1.05, 1.05), Vector2(2.10, 2.10)), false)
		else:
			draw_circle(m_sky, 0.72, Color("#d8b078"))
		return
	if is_chunk:
		var c_sh := _load_rw_tex("things/skyfaller/skyfallershadowrectangle.png")
		if c_sh != null:
			draw_texture_rect(c_sh, Rect2(ground - Vector2(0.85, 0.55), Vector2(1.70, 1.10)), false, Color(0.0, 0.0, 0.0, 0.45))
		draw_arc(ground, 0.85, 0.0, TAU, 24, Color(0.55, 0.88, 1.0, 0.70), 0.05, true)
		var c_sky := ground + Vector2(z * 0.28, -z * 0.72)
		draw_line(c_sky + Vector2(0.85, -1.95), c_sky, Color(1.0, 0.64, 0.24, 0.82), 0.38, true)
		var chk_tex := _load_rw_tex("things/building/exotic/shipchunk/shipchunka.png")
		if chk_tex != null:
			draw_texture_rect(chk_tex, Rect2(c_sky - Vector2(0.82, 0.82), Vector2(1.64, 1.64)), false)
		return
	var sh_tex := _load_rw_tex("things/skyfaller/skyfallershadowdroppod.png")
	var sh_sz := clampf(1.35 - z * 0.08, 0.45, 1.35)
	if sh_tex != null:
		draw_texture_rect(sh_tex, Rect2(ground - Vector2(sh_sz * 0.5, sh_sz * 0.35), Vector2(sh_sz, sh_sz * 0.7)), false, Color(0.0, 0.0, 0.0, 0.42))
	else:
		draw_circle(ground, sh_sz * 0.35, Color(0.05, 0.06, 0.05, 0.38), true, -1.0, true)
	draw_arc(ground, 0.48, 0.0, TAU, 24, Color(0.55, 0.92, 1.0, 0.55) if not asc else Color(1.0, 0.78, 0.38, 0.55), 0.04, true)
	var sky_pos := ground + (Vector2(0.0, -z * 0.72) if asc else Vector2(z * 0.22, -z * 0.68))
	# Thruster flame plume & smoke trail
	_poly(sky_pos + Vector2(0.0, 0.42), [Vector2(-0.22, 0.0), Vector2(0.22, 0.0), Vector2(0.0, 1.15)], Color(1.0, 0.62, 0.20, 0.82))
	_poly(sky_pos + Vector2(0.0, 0.42), [Vector2(-0.11, 0.0), Vector2(0.11, 0.0), Vector2(0.0, 0.72)], Color(0.82, 0.97, 1.0, 0.92))
	var ptex := _load_rw_tex("things/special/droppodmechanoid.png" if is_mech else "things/special/droppod.png")
	if ptex != null:
		draw_texture_rect(ptex, Rect2(sky_pos - Vector2(0.62, 0.62), Vector2(1.24, 1.24)), false)
	else:
		draw_circle(sky_pos, 0.38, Color("#dce6ec"))


func _draw_rworld_pawn(actor: Dictionary, pos: Vector2, kind: String) -> void:
	if actor.get("carriedBy") != null:
		return
	var hostile := (kind == "raider")
	var is_ally := (kind == "ally")
	var is_trader := (kind == "trader")
	var is_guard := (kind == "caravan_guard")
	var is_prisoner := (kind == "prisoner")
	var is_refugee := (kind == "refugee")
	var selected := _selected.has(actor.get("id"))
	var dead := bool(actor.get("dead", false))
	var downed := bool(actor.get("downed", false))
	var facing := str(actor.get("facing", "south"))
	var flip_x := (facing == "west")
	var dir_suf := "east" if (facing == "east" or facing == "west") else facing

	var app: Dictionary = actor.get("appearance", {})
	var gender := str(app.get("gender", "male"))
	var body_type := str(app.get("body_type", "male"))
	var head_type := str(app.get("head_type", "male_average_normal"))
	var hair_style := str(app.get("hair_style", "bravo"))
	var skin_col := Color.from_string(str(app.get("skin_color", "#edc7a7")), Color("#edc7a7"))
	var hair_col := Color.from_string(str(app.get("hair_color", "#36261d")), Color("#36261d"))
	var app_col := Color.from_string(str(app.get("apparel_color", "#b8463c" if hostile else ("#5b8c6b" if is_trader else "#7d8d6a"))), AMBER)
	var app_type := str(app.get("apparel_type", "duster" if (hostile or is_trader) else "flakvest"))

	draw_circle(pos + Vector2(0.02, 0.18), 0.33, Color(0.09, 0.12, 0.08, 0.45), true, -1.0, true)

	var body_tex := _load_rw_tex("things/pawn/humanlike/bodies/naked_%s_%s.png" % [body_type, dir_suf])
	if body_tex == null:
		body_tex = _load_rw_tex("things/pawn/humanlike/bodies/naked_male_south.png")
	var app_tex := _load_rw_tex("things/pawn/humanlike/apparel/%s/%s_%s_%s.png" % [app_type, app_type, body_type, dir_suf])
	if app_tex == null:
		app_tex = _load_rw_tex("things/pawn/humanlike/apparel/flakvest/flakvest_male_%s.png" % dir_suf)
	var head_tex := _load_rw_tex("things/pawn/humanlike/heads/%s/%s_%s.png" % [gender, head_type, dir_suf])
	if head_tex == null:
		head_tex = _load_rw_tex("things/pawn/humanlike/heads/male/male_average_normal_%s.png" % dir_suf)
	var hair_tex := _load_rw_tex("things/pawn/humanlike/hairs/%s_%s.png" % [hair_style, dir_suf])
	if hair_tex == null:
		hair_tex = _load_rw_tex("things/pawn/humanlike/hairs/bob_%s.png" % dir_suf)

	var body_rect := Rect2(pos + Vector2(-0.56, -0.52), Vector2(1.12, 1.12))
	var head_rect := Rect2(pos + Vector2(-0.48, -0.74), Vector2(0.96, 0.96))
	var hair_rect := Rect2(pos + Vector2(-0.48, -0.76), Vector2(0.96, 0.96))

	var fade := 0.55 if (dead or downed) else 1.0
	var ap_list: Array = actor.get("apparelDefs", [])
	var has_power_helmet: bool = (str(app.get("helmet_type", "")) == "powerarmorhelmet") or ("Apparel_PowerArmorHelmet" in ap_list)
	var has_recon_helmet: bool = (str(app.get("helmet_type", "")) == "reconhelmet")
	var has_foil_helmet: bool = (str(app.get("helmet_type", "")) == "psychicfoilhelmet") or ("Apparel_PsychicFoilHelmet" in ap_list)
	var has_warmask: bool = (str(app.get("helmet_type", "")) == "warmask") or ("Apparel_WarMask" in ap_list)
	var has_headdress: bool = (str(app.get("helmet_type", "")) == "tribalheaddress") or ("Apparel_TribalHeaddress" in ap_list)
	var has_smokepop: bool = ("Apparel_SmokepopBelt" in ap_list)
	var has_firefoam_pack: bool = ("Apparel_FirefoamPopPack" in ap_list)
	_draw_tex_flipped(body_tex, body_rect, flip_x, Color(skin_col.r * fade, skin_col.g * fade, skin_col.b * fade, 1.0))
	_draw_tex_flipped(app_tex, body_rect, flip_x, Color(app_col.r * fade, app_col.g * fade, app_col.b * fade, 1.0))
	if has_firefoam_pack:
		var fp_pack_tex := _load_rw_tex("things/pawn/humanlike/apparel/firefoampack/firefoampack_%s.png" % dir_suf)
		if fp_pack_tex != null:
			_draw_tex_flipped(fp_pack_tex, Rect2(pos + Vector2(-0.52, -0.50), Vector2(1.04, 1.04)), flip_x, Color(0.98 * fade, 0.88 * fade, 0.94 * fade, 1.0))
	elif has_smokepop:
		var sp_tex := _load_rw_tex("things/pawn/humanlike/apparel/smokepoppack/smokepoppack_%s.png" % dir_suf)
		if sp_tex != null:
			_draw_tex_flipped(sp_tex, Rect2(pos + Vector2(-0.52, -0.50), Vector2(1.04, 1.04)), flip_x, Color(0.88 * fade, 0.92 * fade, 0.96 * fade, 1.0))
	_draw_tex_flipped(head_tex, head_rect, flip_x, Color(skin_col.r * fade, skin_col.g * fade, skin_col.b * fade, 1.0))
	if has_foil_helmet:
		var foil_tex := _load_rw_tex("things/pawn/humanlike/apparel/psychicfoilhelmet/psychicfoilhelmet_%s.png" % dir_suf)
		if foil_tex != null:
			_draw_tex_flipped(foil_tex, Rect2(pos + Vector2(-0.48, -0.78), Vector2(0.96, 0.96)), flip_x, Color(0.86 * fade, 0.94 * fade, 1.0 * fade, 1.0))
			draw_arc(pos + Vector2(0.0, -0.34), 0.36, 0.0, TAU, 20, Color(0.68, 0.92, 1.0, 0.58), 0.032, true)
	elif has_recon_helmet:
		var rhelm_tex := _load_rw_tex("things/pawn/humanlike/apparel/reconarmorhelmet/reconhelmet_%s.png" % dir_suf)
		if rhelm_tex != null:
			_draw_tex_flipped(rhelm_tex, Rect2(pos + Vector2(-0.48, -0.78), Vector2(0.96, 0.96)), flip_x, Color(0.88 * fade, 0.98 * fade, 0.94 * fade, 1.0))
	elif has_power_helmet:
		var helm_tex := _load_rw_tex("things/pawn/humanlike/apparel/powerarmorhelmet/powerarmorhelmet_%s.png" % dir_suf)
		if helm_tex != null:
			_draw_tex_flipped(helm_tex, Rect2(pos + Vector2(-0.50, -0.78), Vector2(1.00, 1.00)), flip_x, Color(0.90 * fade, 0.95 * fade, 1.0 * fade, 1.0))
	elif has_headdress:
		var hd_tex := _load_rw_tex("things/pawn/humanlike/apparel/tribalheaddress/tribalheaddress_%s.png" % dir_suf)
		if hd_tex != null:
			_draw_tex_flipped(hd_tex, Rect2(pos + Vector2(-0.52, -0.84), Vector2(1.04, 1.04)), flip_x, Color(0.96 * fade, 0.88 * fade, 0.72 * fade, 1.0))
	elif has_warmask:
		var wm_tex := _load_rw_tex("things/pawn/humanlike/apparel/warmask/warmask_%s.png" % dir_suf)
		if wm_tex != null:
			_draw_tex_flipped(wm_tex, Rect2(pos + Vector2(-0.48, -0.76), Vector2(0.96, 0.96)), flip_x, Color(0.94 * fade, 0.84 * fade, 0.72 * fade, 1.0))
	else:
		_draw_tex_flipped(hair_tex, hair_rect, flip_x, Color(hair_col.r * fade, hair_col.g * fade, hair_col.b * fade, 1.0))

	if dead:
		_cross(pos + Vector2(0.0, -0.05), 0.16, Color("#e85d4a"))
	elif bool(actor.get("drafted", false)) or hostile or is_ally or str(actor.get("status", "")) == "사냥":
		var wdef := str(actor.get("weaponDef", "Gun_BoltActionRifle"))
		var wtex := _sprite_for_def(wdef)
		if wtex != null:
			var wx := -0.62 if flip_x else 0.06
			_draw_tex_flipped(wtex, Rect2(pos + Vector2(wx, -0.18), Vector2(0.56, 0.56)), flip_x, Color.WHITE)

	var carry: Variant = actor.get("carry")
	if carry is Dictionary:
		var ctex := _sprite_for_def(str(carry.get("defName", "")))
		if ctex != null:
			draw_texture_rect(ctex, Rect2(pos + Vector2(0.10, -0.02), Vector2(0.42, 0.42)), false)
		else:
			_draw_resource(pos + Vector2(0.28, 0.20), str(carry.get("type", "")), 0.22)

	if actor.get("mentalState") != null or bool(actor.get("berserkHostile", false)):
		draw_circle(pos + Vector2(0.0, -0.78), 0.18, Color("#d938c5") if bool(actor.get("berserkHostile", false)) else Color("#c2553a"), true, -1.0, true)
		_draw_world_text(pos + Vector2(0.0, -0.72), "광란!" if bool(actor.get("berserkHostile", false)) else "!", IVORY, 17)
	elif not str(actor.get("socialMote", "")).is_empty() and not dead:
		var m_icon := str(actor.get("socialMote", ""))
		var bubble_tex := _load_rw_tex("things/mote/speech.png")
		var sym_rel := "things/mote/heart.png" if m_icon == "heart" else ("things/mote/speechsymbols/%s.png" % m_icon)
		var sym_tex := _load_rw_tex(sym_rel)
		var b_center := pos + Vector2(0.42, -0.88 + sin(_clock * 4.5 + pos.x) * 0.05)
		if bubble_tex != null:
			draw_texture_rect(bubble_tex, Rect2(b_center - Vector2(0.32, 0.32), Vector2(0.64, 0.64)), false, Color(1.0, 1.0, 1.0, 0.94))
		if sym_tex != null:
			var sym_tint := Color("#ff6b9d") if m_icon == "heart" else Color.WHITE
			draw_texture_rect(sym_tex, Rect2(b_center - Vector2(0.20, 0.22), Vector2(0.40, 0.40)), false, sym_tint)

	if selected:
		var sel_col := Color("#88e094") if bool(actor.get("drafted", false)) else AMBER
		_corners(pos - Vector2.ONE * 0.50, Vector2.ONE * 1.0, sel_col)
	elif bool(actor.get("drafted", false)):
		draw_arc(pos + Vector2(0.0, 0.16), 0.38, 0.0, TAU, 24, Color(0.52, 0.88, 0.58, 0.72), 0.036, true)

	# Energy Shield Belt Bubble (RimWorld Apparel_ShieldBelt)
	var sh_max := float(actor.get("shieldMax", 0.0))
	var sh_cur := float(actor.get("shieldEnergy", 0.0))
	if sh_max > 0.0 and not dead:
		if sh_cur > 0.0:
			var sb_tex := _load_rw_tex("other/shieldbubble.png")
			var ratio_s := clampf(sh_cur / sh_max, 0.0, 1.0)
			var bsz := (1.42 + ratio_s * 0.24) * (0.97 + sin(_clock * 4.5 + pos.x) * 0.03)
			if sb_tex != null:
				draw_texture_rect(sb_tex, Rect2(pos + Vector2(-bsz * 0.5, -bsz * 0.5 - 0.08), Vector2(bsz, bsz)), false, Color(0.42, 0.92, 1.0, 0.86))
			draw_arc(pos + Vector2(0.0, -0.08), bsz * 0.47, 0.0, TAU, 28, Color(0.58, 0.96, 1.0, 0.68), 0.038, true)
			_bar(pos + Vector2(-0.30, -0.74), 0.60, ratio_s, Color("#62f0ff"))
		else:
			var crk_tex := _load_rw_tex("things/mote/shieldbubble_brokencracks.png")
			if crk_tex != null:
				draw_texture_rect(crk_tex, Rect2(pos + Vector2(-0.74, -0.82), Vector2(1.48, 1.48)), false, Color(0.60, 0.92, 1.0, 0.62))

	if is_refugee and not dead:
		var rbadge := pos + Vector2(0.36, -0.52)
		draw_circle(rbadge, 0.19, Color("#b83b3b"), true, -1.0, true)
		_cross(rbadge, 0.11, IVORY)
	elif not str(actor.get("inspiration", "")).is_empty() and not dead:
		var insp_tex := _load_rw_tex("ui/icons/colonistbar/inspired.png")
		var ib_pos := pos + Vector2(-0.38, -0.80 + sin(_clock * 5.0 + pos.x) * 0.05)
		draw_arc(pos + Vector2(0.0, 0.06), 0.52, 0.0, TAU, 24, Color(1.0, 0.88, 0.36, 0.65), 0.038, true)
		if insp_tex != null:
			draw_texture_rect(insp_tex, Rect2(ib_pos - Vector2(0.22, 0.22), Vector2(0.44, 0.44)), false)

	var job = actor.get("job")
	if job is Dictionary and float(job.get("progress", 0.0)) > 0.0 and actor.get("path", []).is_empty():
		var progress := float(job.get("progress", 0.0)) / maxf(0.001, float(job.get("total", 100.0)))
		_bar(pos + Vector2(-0.28, 0.34), 0.56, progress, AMBER)

	var health := float(actor.get("health", 100.0))
	var max_health := float(actor.get("maxHp", 100.0))
	if not dead and not is_trader and (health < max_health - 1.0 or hostile or is_refugee or is_ally):
		_bar(pos + Vector2(-0.28, -0.62), 0.56, health / maxf(1.0, max_health), Color("#e56d57") if (hostile or is_refugee) else (Color("#6ef2d6") if is_ally else Color("#90cf89")))

	var label_name := ("★ %s" % str(actor.get("name", "동맹 강하병"))) if is_ally else ("상단 대표 상인" if is_trader else (str(actor.get("name", "상단 호위병")) if is_guard else (("구조 대기 · %s" % str(actor.get("name", ""))) if is_refugee else (("%s (저항 %.1f)" % [str(actor.get("name", "")), float(actor.get("resistance", 0.0))]) if is_prisoner else str(actor.get("name", ""))))))
	if not label_name.is_empty():
		var pill_bg := Color(0.06, 0.26, 0.24, 0.90) if is_ally else (Color(0.32, 0.10, 0.09, 0.82) if hostile else (Color(0.08, 0.24, 0.30, 0.86) if is_guard else (Color(0.10, 0.24, 0.36, 0.90) if is_refugee else (Color(0.36, 0.21, 0.06, 0.86) if is_prisoner else (Color(0.10, 0.26, 0.18, 0.84) if is_trader else Color(0.11, 0.14, 0.11, 0.80))))))
		var pill_fg := Color("#8cf7d4") if is_ally else (Color("#ffb4a4") if hostile else (Color("#9ee8ff") if (is_refugee or is_guard) else (Color("#ffd285") if is_prisoner else (Color("#9be6b2") if is_trader else Color("#f4ecd6")))))
		_draw_name_pill(pos + Vector2(0.0, 0.52), label_name, pill_bg, pill_fg)


func _draw_name_pill(pos: Vector2, text: String, bg: Color, fg: Color) -> void:
	const FONT_SIZE := 16
	var font := ThemeDB.fallback_font
	var world_scale := _scale()
	var origin := size * 0.5 - _center * world_scale
	var pixel_pos := origin + pos * world_scale
	var tw := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1.0, FONT_SIZE).x
	var pad_x := 6.0
	var box_w := tw + pad_x * 2.0
	var box_h := 19.0
	draw_set_transform(Vector2.ZERO)
	draw_rect(Rect2(pixel_pos - Vector2(box_w * 0.5, box_h * 0.5), Vector2(box_w, box_h)), bg)
	draw_string(font, pixel_pos + Vector2(-tw * 0.5, 5.0), text, HORIZONTAL_ALIGNMENT_LEFT, -1.0, FONT_SIZE, fg)
	draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)


func _draw_tree(pos: Vector2, seed: float) -> void:
	var tint := Color("#3d5940").lerp(Color("#5c6a43"), seed)
	var leaf := Color("#718754").lerp(Color("#99a262"), seed)
	_poly(pos, [Vector2(0.17, 0.71), Vector2(0.68, 0.49), Vector2(1.05, 0.75), Vector2(0.75, 0.99)], Color(0.17, 0.23, 0.16, 0.32))
	_stroke(pos, Vector2(0.47, 0.75), Vector2(0.53, 0.37), Color("#5a4b36"), 0.12)
	_poly(pos, [Vector2(0.08, 0.55), Vector2(0.16, 0.31), Vector2(0.34, 0.24), Vector2(0.44, 0.09), Vector2(0.68, 0.12), Vector2(0.84, 0.28), Vector2(0.92, 0.54), Vector2(0.76, 0.75), Vector2(0.55, 0.8), Vector2(0.24, 0.73)], tint.darkened(0.16))
	_poly(pos, [Vector2(0.14, 0.47), Vector2(0.21, 0.28), Vector2(0.46, 0.16), Vector2(0.62, 0.16), Vector2(0.8, 0.27), Vector2(0.84, 0.49), Vector2(0.69, 0.66), Vector2(0.47, 0.72), Vector2(0.27, 0.61)], tint)
	_poly(pos, [Vector2(0.23, 0.43), Vector2(0.34, 0.25), Vector2(0.52, 0.17), Vector2(0.71, 0.27), Vector2(0.66, 0.43), Vector2(0.49, 0.49), Vector2(0.40, 0.60)], leaf)
	_stroke(pos, Vector2(0.48, 0.48), Vector2(0.59, 0.62), tint.lightened(0.19), 0.035)
	_stroke(pos, Vector2(0.21, 0.45), Vector2(0.34, 0.31), leaf.lightened(0.20), 0.032)


func _draw_berry(pos: Vector2) -> void:
	draw_circle(pos + Vector2(0.54, 0.60), 0.33, Color("#435745"))
	draw_circle(pos + Vector2(0.37, 0.46), 0.21, Color("#66794f"))
	draw_circle(pos + Vector2(0.61, 0.39), 0.20, Color("#708453"))
	draw_circle(pos + Vector2(0.69, 0.59), 0.17, Color("#536e4e"))
	for berry in [Vector2(0.31, 0.45), Vector2(0.47, 0.62), Vector2(0.69, 0.50), Vector2(0.58, 0.31)]:
		draw_circle(pos + berry, 0.063, Color("#bd775c"), true, -1.0, true)
		draw_circle(pos + berry - Vector2.ONE * 0.017, 0.023, Color("#e7ab78"))


func _draw_ore(pos: Vector2) -> void:
	_poly(pos, [Vector2(0.09, 0.66), Vector2(0.22, 0.29), Vector2(0.55, 0.17), Vector2(0.80, 0.35), Vector2(0.91, 0.69), Vector2(0.74, 0.82), Vector2(0.35, 0.88)], Color("#515b58"))
	_poly(pos, [Vector2(0.14, 0.65), Vector2(0.25, 0.30), Vector2(0.54, 0.18), Vector2(0.60, 0.49), Vector2(0.42, 0.65)], Color("#a2a18b"))
	_poly(pos, [Vector2(0.54, 0.18), Vector2(0.78, 0.35), Vector2(0.87, 0.65), Vector2(0.61, 0.49)], Color("#838f86"))
	_stroke(pos, Vector2(0.23, 0.59), Vector2(0.45, 0.44), Color("#ddd0a2"), 0.048)
	_stroke(pos, Vector2(0.45, 0.44), Vector2(0.68, 0.59), Color("#bcad84"), 0.039)


func _draw_crop(pos: Vector2, growth: float) -> void:
	var reach := lerpf(0.09, 0.23, growth)
	var leaf := Color("#87a262").lerp(Color("#d3b85b"), growth)
	for center in [Vector2(0.30, 0.44), Vector2(0.68, 0.47), Vector2(0.46, 0.79)]:
		var plant: Vector2 = center
		_stroke(pos, plant, plant + Vector2(0.02, -reach), leaf.darkened(0.2), 0.035)
		_stroke(pos, plant + Vector2(0.01, -reach * 0.4), plant + Vector2(-reach * 0.42, -reach * 0.83), leaf, 0.039)
		_stroke(pos, plant + Vector2(0.01, -reach * 0.5), plant + Vector2(reach * 0.43, -reach * 0.86), leaf, 0.036)
		if growth > 0.70:
			draw_circle(pos + plant + Vector2(0.02, -reach), 0.041, AMBER)


func _draw_structure(pos: Vector2, building: Dictionary) -> void:
	var kind := str(building.get("type", "wall"))
	match kind:
		"wall":
			_panel(pos, Rect2(0.0, 0.06, 1.0, 0.88), Color("#7a5d42"), Color("#af8e62"))
			_stroke(pos, Vector2(0.0, 0.54), Vector2(1.0, 0.54), Color("#584c3d"), 0.048)
			_stroke(pos, Vector2(0.20, 0.14), Vector2(0.20, 0.54), Color("#64543f"), 0.036)
			_stroke(pos, Vector2(0.66, 0.54), Vector2(0.66, 0.85), Color("#64543f"), 0.041)
		"door":
			_panel(pos, Rect2(0.06, 0.10, 0.88, 0.78), Color("#4c4c3a"), Color("#ad885e"))
			_panel(pos, Rect2(0.20, 0.17, 0.60, 0.64), Color("#8a6b48"), Color("#c5a16c"))
			for x in [0.35, 0.59]:
				_stroke(pos, Vector2(x, 0.22), Vector2(x, 0.76), Color("#634d39"), 0.030)
			draw_circle(pos + Vector2(0.70, 0.48), 0.047, AMBER)
		"bed":
			_panel(pos, Rect2(0.15, 0.04, 0.70, 0.91), Color("#403e34"), Color("#b89b70"))
			draw_rect(Rect2(pos + Vector2(0.23, 0.13), Vector2(0.54, 0.25)), Color("#ddca9c"))
			draw_rect(Rect2(pos + Vector2(0.23, 0.41), Vector2(0.54, 0.42)), Color("#82928a"))
			_stroke(pos, Vector2(0.25, 0.53), Vector2(0.75, 0.53), Color("#b9bc9c"), 0.045)
			if building.get("medical", false):
				_cross(pos + Vector2(0.5, 0.65), 0.105, IVORY)
		"sandbag":
			for x in [0.12, 0.39, 0.66]:
				_panel(pos, Rect2(x, 0.30, 0.25, 0.43), Color("#a39571"), Color("#c8b98d"))
		"stove":
			_panel(pos, Rect2(0.1, 0.12, 0.80, 0.74), Color("#5e665d"), Color("#9ba093"))
			for burner in [Vector2(0.32, 0.39), Vector2(0.69, 0.39)]:
				draw_circle(pos + burner, 0.13, INK, true, -1.0, true)
				draw_arc(pos + burner, 0.079, 0.0, TAU, 12, Color("#be8a58"), 0.027, true)
			draw_rect(Rect2(pos + Vector2(0.21, 0.61), Vector2(0.58, 0.14)), Color("#464b43"))
		"researchbench", "workbench":
			_panel(pos, Rect2(0.08, 0.13, 0.84, 0.76), Color("#80684a"), Color("#bfa170"))
			if kind == "researchbench":
				draw_rect(Rect2(pos + Vector2(0.16, 0.30), Vector2(0.39, 0.39)), Color("#ceb98a"))
				for row in range(3):
					_stroke(pos, Vector2(0.22, 0.38 + row * 0.1), Vector2(0.48, 0.38 + row * 0.1), Color("#77775e"), 0.019)
				_stroke(pos, Vector2(0.68, 0.31), Vector2(0.79, 0.63), Color("#abccba"), 0.12)
			else:
				_stroke(pos, Vector2(0.22, 0.64), Vector2(0.59, 0.31), Color("#b6b2a0"), 0.095)
				_stroke(pos, Vector2(0.52, 0.28), Vector2(0.68, 0.44), Color("#555b53"), 0.095)
				draw_circle(pos + Vector2(0.73, 0.59), 0.096, Color("#c0aa75"))
		"horseshoes":
			draw_arc(pos + Vector2(0.52, 0.54), 0.29, 0.30, TAU - 0.30, 20, Color("#c5a379"), 0.075, true)
			draw_circle(pos + Vector2(0.52, 0.50), 0.10, Color("#74614f"))
			draw_circle(pos + Vector2(0.50, 0.46), 0.041, Color("#be9f70"))
		"conduit":
			draw_circle(pos + Vector2(0.5, 0.5), 0.15, Color("#4a554d"))
			_cross(pos + Vector2(0.5, 0.5), 0.097, Color("#b2a36e"))
		"solar":
			_panel(pos, Rect2(0.08, 0.14, 0.84, 0.71), Color("#435c62"), Color("#a8ac99"))
			for x in [0.32, 0.55, 0.77]:
				_stroke(pos, Vector2(x, 0.20), Vector2(x, 0.76), Color("#779596"), 0.024)
			_stroke(pos, Vector2(0.13, 0.47), Vector2(0.87, 0.47), Color("#779596"), 0.024)
		"battery", "heater", "cooler":
			_panel(pos, Rect2(0.13, 0.12, 0.74, 0.78), Color("#657269"), Color("#a1a692"))
			var active := Color("#cfa567") if kind == "heater" else Color("#9ac6b9")
			if kind == "battery":
				draw_rect(Rect2(pos + Vector2(0.22, 0.32), Vector2(0.56, 0.37)), INK)
				var charge := clampf(float(building.get("charge", 0.0)) / BATTERY_CAPACITY, 0.0, 1.0)
				draw_rect(Rect2(pos + Vector2(0.26, 0.37), Vector2(0.48 * charge, 0.27)), active)
			else:
				for row in range(4):
					var y := 0.29 + row * 0.137
					_stroke(pos, Vector2(0.22, y), Vector2(0.73, y), INK, 0.050)
				draw_circle(pos + Vector2(0.75, 0.77), 0.049, active if building.get("powered", false) else INK)
		"beacon":
			_panel(pos, Rect2(0.14, 0.12, 0.72, 0.78), Color("#465958"), Color("#a9a78d"))
			draw_arc(pos + Vector2(0.50, 0.46), 0.23, PI, TAU, 16, Color("#c7bd97"), 0.055, true)
			_stroke(pos, Vector2(0.50, 0.45), Vector2(0.50, 0.75), Color("#c7bd97"), 0.065)
			draw_circle(pos + Vector2(0.50, 0.30), 0.050, AMBER)
	_draw_building_hp(pos, building)


func _draw_blueprint(pos: Vector2, building: Dictionary) -> void:
	var color := Color("#b2d4c3")
	draw_rect(Rect2(pos + Vector2.ONE * 0.07, Vector2.ONE * 0.86), Color(0.24, 0.44, 0.42, 0.52))
	_corners(pos, Vector2.ONE, color)
	_stroke(pos, Vector2(0.21, 0.76), Vector2(0.76, 0.23), Color(0.67, 0.84, 0.75, 0.42), 0.034)
	_stroke(pos, Vector2(0.47, 0.82), Vector2(0.82, 0.49), Color(0.67, 0.84, 0.75, 0.34), 0.034)
	_bar(pos + Vector2(0.16, 0.83), 0.68, float(building.get("progress", 0.0)), color)


func _draw_designation(pos: Vector2, designation: String) -> void:
	var badge := pos + Vector2(0.79, 0.22)
	draw_circle(badge, 0.19, Color("#4a4838"), true, -1.0, true)
	draw_arc(badge, 0.185, 0.0, TAU, 20, AMBER, 0.025, true)
	match designation:
		"chop", "mine":
			_stroke(badge, Vector2(-0.085, 0.093), Vector2(0.064, -0.072), AMBER, 0.040)
			_stroke(badge, Vector2(-0.064, -0.092), Vector2(0.079, 0.034), AMBER, 0.042 if designation == "mine" else 0.063)
		"harvest":
			draw_circle(badge, 0.045, AMBER)
			_stroke(badge, Vector2(-0.093, 0.074), Vector2(0.093, -0.074), AMBER, 0.035)


func _draw_fire(pos: Vector2, strength: float) -> void:
	var flicker := sin(_clock * 11.0 + pos.x * 2.0 + pos.y) * 0.07
	var extent := minf(0.78, 0.35 + strength * 0.48)
	var floor_point := Vector2(0.51, 0.77)
	draw_circle(pos + floor_point, 0.31 * extent, Color("#553e32"))
	_poly(pos + floor_point, [Vector2(-0.26, 0.0), Vector2(-0.31, -0.15), Vector2(-0.22, -extent * 0.70), Vector2(-0.11, -0.34), Vector2(flicker, -extent), Vector2(0.16, -0.37), Vector2(0.25, -extent * 0.69), Vector2(0.31, -0.19), Vector2(0.23, 0.01)], Color("#b9583e"))
	_poly(pos + floor_point, [Vector2(-0.17, 0.0), Vector2(-0.14, -0.23), Vector2(0.02, -extent * 0.74), Vector2(0.16, -0.25), Vector2(0.20, 0.0)], Color("#f19b55"))
	_poly(pos + floor_point, [Vector2(-0.075, 0.0), Vector2(0.01, -extent * 0.39), Vector2(0.10, 0.0)], AMBER)
	for i in range(3):
		var rise := fposmod(_clock * 0.62 + i / 3.0 + pos.x * 0.19, 1.0)
		draw_circle(pos + Vector2(0.52 + flicker + i * 0.055, 0.56 - rise), 0.065 + rise * 0.10, Color(0.23, 0.24, 0.20, (1.0 - rise) * 0.32))


func _draw_power(tiles: Array, dims: Vector2i, region: Rect2i) -> void:
	for y in range(region.position.y, region.end.y):
		for x in range(region.position.x, region.end.x):
			var building = tiles[y * dims.x + x].get("building")
			if not building is Dictionary or not building.get("complete", false):
				continue
			var kind = building.get("type")
			if kind not in CONDUCTORS and kind not in CONSUMERS:
				continue
			var pos := Vector2(x, y) + Vector2.ONE * 0.5
			var color := Color("#e1cb75") if building.get("powered", false) else Color("#a89a85")
			var network = building.get("networkId")
			if network != null and kind in CONDUCTORS:
				for direction in [Vector2i.RIGHT, Vector2i.DOWN]:
					var neighbor_cell: Vector2i = Vector2i(x, y) + direction
					if not Rect2i(Vector2i.ZERO, dims).has_point(neighbor_cell):
						continue
					var neighbor = tiles[neighbor_cell.y * dims.x + neighbor_cell.x].get("building")
					if neighbor is Dictionary and neighbor.get("type") in CONDUCTORS and neighbor.get("networkId") == network:
						draw_line(pos, pos + Vector2(direction), color, 0.058, true)
			elif network != null:
				var connection := _consumer_connection(Vector2i(x, y), tiles, dims, network)
				if connection != NO_CELL:
					draw_dashed_line(pos, Vector2(connection) + Vector2.ONE * 0.5, color, 0.045, 0.19, true, true)
			draw_circle(pos, 0.137, INK, true, -1.0, true)
			draw_circle(pos, 0.10, color, true, -1.0, true)


func _consumer_connection(cell: Vector2i, tiles: Array, dims: Vector2i, network: Variant) -> Vector2i:
	var closest := NO_CELL
	var best_distance := 7
	var area := Rect2i(cell - Vector2i.ONE * 6, Vector2i.ONE * 13).intersection(Rect2i(Vector2i.ZERO, dims))
	for y in range(area.position.y, area.end.y):
		for x in range(area.position.x, area.end.x):
			var distance := absi(cell.x - x) + absi(cell.y - y)
			if distance >= best_distance:
				continue
			var building = tiles[y * dims.x + x].get("building")
			if building is Dictionary and building.get("type") in CONDUCTORS and building.get("networkId") == network:
				closest = Vector2i(x, y)
				best_distance = distance
	return closest


func _draw_route(actor: Dictionary) -> void:
	var path: Array = actor.get("path", [])
	var previous := Vector2(float(actor.get("x", 0)), float(actor.get("y", 0)))
	for step in path:
		var next := Vector2(float(step.get("x", 0)), float(step.get("y", 0))) + Vector2.ONE * 0.5
		draw_line(previous, next, Color(0.98, 0.86, 0.56, 0.56), 0.041, true)
		draw_circle(next, 0.047, AMBER)
		previous = next


func _draw_resource(at: Vector2, kind: String, diameter: float) -> void:
	var shade := Color("#ad986d")
	match kind:
		"steel", "armor", "rifle", "tool":
			shade = Color("#a8b6aa")
		"rawfood":
			shade = Color("#aabd75")
		"meals", "silver":
			shade = Color("#d8bb78")
		"medicine":
			shade = Color("#87b3a8")
		"wood":
			shade = Color("#bd8d5d")
	draw_circle(at + Vector2(0.03, 0.05), diameter * 0.79, Color(0.17, 0.20, 0.15, 0.63), true, -1.0, true)
	draw_rect(Rect2(at - Vector2.ONE * diameter * 0.5, Vector2.ONE * diameter), shade)
	draw_rect(Rect2(at - Vector2.ONE * diameter * 0.48, Vector2.ONE * diameter * 0.96), INK, false, 0.025)
	_stroke(at, Vector2(-diameter * 0.43, -diameter * 0.25), Vector2(diameter * 0.42, -diameter * 0.25), shade.lightened(0.24), 0.025)
	if kind == "medicine":
		_cross(at, diameter * 0.27, IVORY)


func _draw_pawn(actor: Dictionary, pos: Vector2, hostile: bool) -> void:
	if actor.get("carriedBy") != null:
		return
	var selected := _selected.has(actor.get("id"))
	var health := float(actor.get("health", 0.0))
	var color := Color("#c87159") if hostile else Color.from_string(str(actor.get("color", "#e5c58e")), AMBER)
	draw_circle(pos + Vector2(0.03, 0.09), 0.32, Color(0.15, 0.18, 0.14, 0.44), true, -1.0, true)
	if actor.get("dead", false) or (health < 15.0 and not hostile):
		_poly(pos, [Vector2(-0.33, 0.03), Vector2(-0.18, -0.18), Vector2(0.23, -0.10), Vector2(0.32, 0.05), Vector2(0.24, 0.21), Vector2(-0.23, 0.18)], color.darkened(0.42))
		draw_circle(pos + Vector2(-0.22, -0.02), 0.12, Color("#c7a186"))
		_cross(pos + Vector2(0.17, 0.00), 0.073, IVORY if health > 0.0 else INK)
	else:
		_stroke(pos, Vector2(-0.11, 0.10), Vector2(-0.14, 0.29), INK, 0.092)
		_stroke(pos, Vector2(0.12, 0.10), Vector2(0.13, 0.28), INK, 0.092)
		_poly(pos, [Vector2(-0.26, 0.07), Vector2(-0.21, -0.13), Vector2(-0.11, -0.18), Vector2(0.12, -0.18), Vector2(0.23, -0.12), Vector2(0.26, 0.07), Vector2(0.16, 0.21), Vector2(-0.17, 0.21)], INK)
		_poly(pos, [Vector2(-0.20, 0.06), Vector2(-0.16, -0.10), Vector2(0.13, -0.10), Vector2(0.20, 0.06), Vector2(0.12, 0.17), Vector2(-0.12, 0.17)], color)
		draw_circle(pos + Vector2(0.0, -0.17), 0.181, INK, true, -1.0, true)
		draw_circle(pos + Vector2(-0.014, -0.16), 0.132, Color("#d2b296"), true, -1.0, true)
		_stroke(pos, Vector2(-0.129, -0.22), Vector2(0.117, -0.24), color.darkened(0.39), 0.074)
		if actor.get("drafted", false) or hostile:
			_stroke(pos, Vector2(0.19, 0.16), Vector2(0.33, -0.22), Color("#363c35"), 0.071)
			_stroke(pos, Vector2(0.26, -0.018), Vector2(0.33, -0.22), Color("#b3b6a5"), 0.039)
	var carry = actor.get("carry")
	if carry is Dictionary:
		_draw_resource(pos + Vector2(0.28, 0.20), str(carry.get("type", "")), 0.22)
	if actor.get("carryingPawnId") != null:
		_cross(pos + Vector2(0.30, 0.15), 0.091, IVORY)
	if selected:
		_corners(pos - Vector2.ONE * 0.48, Vector2.ONE * 0.96, AMBER)
	var job = actor.get("job")
	if job is Dictionary and float(job.get("progress", 0.0)) > 0.0 and actor.get("path", []).is_empty():
		var progress := float(job.get("progress", 0.0)) / maxf(0.001, float(job.get("total", 1.0)))
		_bar(pos + Vector2(-0.26, 0.39), 0.52, progress, AMBER)
	var max_health := float(actor.get("maxHp", 100.0))
	if not actor.get("dead", false) and (health < max_health - 1.0 or hostile):
		_bar(pos + Vector2(-0.26, -0.49), 0.52, health / maxf(1.0, max_health), Color("#d88869") if hostile else Color("#c6bc75"))


var _mote_tex_cache: Dictionary = {}


func _load_rw_mote_tex(rel_path: String) -> Texture2D:
	if rel_path.is_empty():
		return null
	if _mote_tex_cache.has(rel_path):
		return _mote_tex_cache[rel_path]
	var raw_tex := _load_rw_tex(rel_path)
	if raw_tex == null:
		_mote_tex_cache[rel_path] = null
		return null
	var img := raw_tex.get_image()
	if img != null and not img.is_empty():
		var c0 := img.get_pixel(0, 0)
		# Convert Unity additive black-background mote PNGs (alpha==1, rgb~0 at corner) to true luminance-alpha
		if c0.a > 0.9 and maxf(c0.r, maxf(c0.g, c0.b)) < 0.08:
			var conv := img.duplicate() as Image
			if conv.get_format() != Image.FORMAT_RGBA8:
				conv.convert(Image.FORMAT_RGBA8)
			var w := conv.get_width()
			var h := conv.get_height()
			for py in range(h):
				for px in range(w):
					var px_col := conv.get_pixel(px, py)
					var lum := maxf(px_col.r, maxf(px_col.g, px_col.b))
					conv.set_pixel(px, py, Color(px_col.r, px_col.g, px_col.b, clampf(lum * 1.15, 0.0, 1.0)))
			var out_tex := ImageTexture.create_from_image(conv)
			_mote_tex_cache[rel_path] = out_tex
			return out_tex
	_mote_tex_cache[rel_path] = raw_tex
	return raw_tex


func _draw_rworld_flecks() -> void:
	var flecks: Array = _state.get("flecks", [])
	if flecks.is_empty():
		return
	var scale := _scale()
	var origin := size * 0.5 - _center * scale
	for fl in flecks:
		if not (fl is Dictionary):
			continue
		var age := float(fl.get("age", 0.0))
		var fade_in := maxf(0.01, float(fl.get("fade_in", 0.05)))
		var solid := float(fl.get("solid", 0.2))
		var fade_out := maxf(0.01, float(fl.get("fade_out", 0.5)))
		var alpha_mult := 1.0
		if age < fade_in:
			alpha_mult = clampf(age / fade_in, 0.0, 1.0)
		elif age > fade_in + solid:
			alpha_mult = clampf(1.0 - (age - fade_in - solid) / fade_out, 0.0, 1.0)
		if alpha_mult <= 0.02:
			continue
		var pos := Vector2(float(fl.get("x", 0.0)), float(fl.get("y", 0.0)))
		var sz := float(fl.get("scale", 1.0)) + float(fl.get("growth", 0.3)) * age
		var col := Color.from_string(str(fl.get("color", "#ffffffff")), Color.WHITE)
		col.a *= alpha_mult
		var tex := _load_rw_mote_tex(str(fl.get("texture", "")))
		if tex != null:
			var rot := float(fl.get("rot", 0.0))
			var pixel_pos := origin + pos * scale
			draw_set_transform(pixel_pos, rot, Vector2.ONE * scale)
			draw_texture_rect(tex, Rect2(-sz * 0.5, -sz * 0.5, sz, sz), false, col)
			draw_set_transform(origin, 0.0, Vector2.ONE * scale)
		else:
			draw_circle(pos, sz * 0.35, col, true, -1.0, true)


func _draw_effect(effect: Dictionary) -> void:
	var pos := Vector2(float(effect.get("x", 0.0)), float(effect.get("y", 0.0)))
	var age := float(effect.get("age", 0.0))
	var life := maxf(0.001, float(effect.get("life", 0.85)))
	var progress := clampf(age / life, 0.0, 1.0)
	var color := Color.from_string(str(effect.get("color", "#f2d49a")), AMBER)
	color.a *= 1.0 - progress * 0.85
	match effect.get("kind", ""):
		"shot":
			var target := Vector2(float(effect.get("tx", pos.x)), float(effect.get("ty", pos.y)))
			draw_line(pos, target, color, 0.085, true)
			draw_circle(pos, 0.14, Color(1.0, 0.94, 0.65, color.a), true, -1.0, true)
			draw_circle(target, 0.10, color, true, -1.0, true)
		"explosion":
			var max_r := float(effect.get("radius", 3.2))
			var cur_r := lerpf(0.4, max_r, progress)
			draw_circle(pos, cur_r * 0.85, Color(1.0, 0.55, 0.16, (1.0 - progress) * 0.42), true, -1.0, true)
			draw_circle(pos, cur_r * 0.45, Color(1.0, 0.88, 0.46, (1.0 - progress) * 0.68), true, -1.0, true)
			draw_arc(pos, cur_r, 0.0, TAU, 36, Color(1.0, 0.72, 0.30, (1.0 - progress) * 0.95), 0.14, true)
			_draw_world_text(pos + Vector2(0.0, -0.5 - progress * 0.5), str(effect.get("text", "폭발!")), Color("#ffe39b"), 26)
		"ship_launch":
			var max_r := float(effect.get("radius", 3.6))
			var cur_r := lerpf(0.5, max_r, progress)
			draw_circle(pos, cur_r * 0.82, Color(0.42, 0.88, 1.0, (1.0 - progress) * 0.34), true, -1.0, true)
			draw_circle(pos, cur_r * 0.46, Color(1.0, 0.86, 0.42, (1.0 - progress) * 0.65), true, -1.0, true)
			draw_arc(pos, cur_r, 0.0, TAU, 40, Color(1.0, 0.90, 0.52, (1.0 - progress) * 0.95), 0.16, true)
			_draw_world_text(pos + Vector2(0.0, -0.5 - progress * 0.6), str(effect.get("text", "탈출 발사!")), Color("#fff2b2"), 26)
		"firefoam_burst":
			var max_rf := float(effect.get("radius", 3.6))
			var cur_rf := lerpf(0.5, max_rf, progress)
			draw_circle(pos, cur_rf * 0.88, Color(0.98, 0.90, 0.95, (1.0 - progress) * 0.52), true, -1.0, true)
			draw_arc(pos, cur_rf, 0.0, TAU, 36, Color(1.0, 0.96, 0.98, (1.0 - progress) * 0.95), 0.15, true)
			_draw_world_text(pos + Vector2(0.0, -0.5 - progress * 0.5), str(effect.get("text", "소방 거품 분사!")), Color("#fff2fa"), 25)
		"orbital_beam":
			var max_rb := float(effect.get("radius", 4.2))
			var fade_b := clampf(1.0 - progress * 0.65, 0.15, 1.0)
			var beam_w := (1.15 + sin(_clock * 26.0) * 0.18) * fade_b
			# Sky-piercing vertical plasma column from orbit!
			draw_line(pos + Vector2(0.0, -22.0), pos, Color(1.0, 0.62, 0.18, 0.42 * fade_b), beam_w * 2.2, true)
			draw_line(pos + Vector2(0.0, -22.0), pos, Color(1.0, 0.88, 0.42, 0.76 * fade_b), beam_w * 1.15, true)
			draw_line(pos + Vector2(0.0, -22.0), pos, Color(1.0, 0.99, 0.88, 0.96 * fade_b), beam_w * 0.48, true)
			var cur_rb := lerpf(1.2, max_rb, progress)
			draw_circle(pos, cur_rb * 0.82, Color(1.0, 0.65, 0.18, 0.36 * fade_b), true, -1.0, true)
			draw_circle(pos, beam_w * 1.15, Color(1.0, 0.97, 0.78, 0.88 * fade_b), true, -1.0, true)
			draw_arc(pos, cur_rb, 0.0, TAU, 44, Color(1.0, 0.88, 0.45, 0.92 * fade_b), 0.16, true)
			_draw_world_text(pos + Vector2(0.0, -1.2 - progress * 0.5), str(effect.get("text", "★ 궤도 파워빔 타격! ★")), Color("#fff6bd"), 27)
		"mech_serum":
			var max_rm := float(effect.get("radius", 2.0))
			var fade_m := clampf(1.0 - progress * 0.60, 0.18, 1.0)
			var cur_rm := lerpf(0.35, max_rm, progress)
			draw_circle(pos, cur_rm * 0.75, Color(color.r, color.g, color.b, 0.34 * fade_m), true, -1.0, true)
			draw_arc(pos, cur_rm, 0.0, TAU, 36, Color(color.r, color.g, color.b, 0.95 * fade_m), 0.10, true)
			draw_arc(pos, cur_rm * 0.58, 0.0, TAU, 28, Color(1.0, 0.99, 0.92, 0.90 * fade_m), 0.07, true)
			for si in range(6):
				var sa := float(si) * TAU / 6.0 + progress * 2.2
				var sp := pos + Vector2(cos(sa), sin(sa)) * (cur_rm * 0.72) + Vector2(0.0, -progress * 0.45)
				draw_circle(sp, 0.09, Color(1.0, 0.98, 0.88, 0.92 * fade_m), true, -1.0, true)
			_draw_world_text(pos + Vector2(0.0, -0.85 - progress * 0.45), str(effect.get("text", "✦ 메카 혈청 발동! ✦")), color.lightened(0.25), 25)
		"lightning_strike":
			var fade_l := clampf(1.0 - progress * 0.65, 0.15, 1.0)
			# Sky-splitting jagged forked lightning bolt (rendered additively-clean without opaque black box!)
			var pts: Array[Vector2] = [pos + Vector2(sin(pos.x * 3.1) * 1.1, -15.5)]
			for seg in range(1, 8):
				var t_s := float(seg) / 8.0
				var jx := sin(float(seg) * 2.7 + pos.x * 5.3 + pos.y * 2.1) * 0.52 * (1.0 - t_s * 0.4)
				pts.append(pos + Vector2(jx, -15.5 * (1.0 - t_s)))
			pts.append(pos)
			for i_seg in range(pts.size() - 1):
				draw_line(pts[i_seg], pts[i_seg + 1], Color(0.68, 0.42, 1.0, 0.46 * fade_l), 0.42, true)
				draw_line(pts[i_seg], pts[i_seg + 1], Color(0.72, 0.88, 1.0, 0.82 * fade_l), 0.19, true)
				draw_line(pts[i_seg], pts[i_seg + 1], Color(1.0, 0.99, 1.0, 0.98 * fade_l), 0.075, true)
			# Secondary lightning fork branches
			var f1 := pts[4] + Vector2(-1.25, 2.2)
			var f2 := pts[5] + Vector2(1.15, 1.9)
			draw_line(pts[4], f1, Color(0.82, 0.72, 1.0, 0.75 * fade_l), 0.12, true)
			draw_line(pts[5], f2, Color(0.82, 0.72, 1.0, 0.75 * fade_l), 0.11, true)
			var cur_rl := lerpf(0.5, float(effect.get("radius", 1.9)), progress)
			draw_circle(pos, cur_rl * 0.85, Color(0.82, 0.65, 1.0, 0.42 * fade_l), true, -1.0, true)
			draw_circle(pos, 0.45 * fade_l, Color(1.0, 0.98, 1.0, 0.92 * fade_l), true, -1.0, true)
			draw_arc(pos, cur_rl, 0.0, TAU, 32, Color(0.86, 0.76, 1.0, 0.90 * fade_l), 0.11, true)
			var ltxt := str(effect.get("text", ""))
			if not ltxt.is_empty():
				_draw_world_text(pos + Vector2(0.0, -0.95 - progress * 0.4), ltxt, Color("#f2e4ff"), 25)
		"emp_blast":
			var max_re := float(effect.get("radius", 4.5))
			var fade_e := clampf(1.0 - progress * 0.65, 0.15, 1.0)
			var cur_re := lerpf(0.6, max_re, progress)
			draw_circle(pos, cur_re * 0.86, Color(0.28, 0.82, 1.0, 0.30 * fade_e), true, -1.0, true)
			draw_arc(pos, cur_re, 0.0, TAU, 44, Color(0.45, 0.94, 1.0, 0.95 * fade_e), 0.13, true)
			draw_arc(pos, cur_re * 0.62, 0.0, TAU, 36, Color(0.88, 0.99, 1.0, 0.85 * fade_e), 0.075, true)
			for ei in range(8):
				var ea := float(ei) * TAU / 8.0 + progress * 3.0
				var ep1 := pos + Vector2(cos(ea), sin(ea)) * (cur_re * 0.35)
				var ep2 := pos + Vector2(cos(ea + 0.18), sin(ea + 0.18)) * (cur_re * 0.92)
				draw_line(ep1, ep2, Color(0.75, 0.98, 1.0, 0.88 * fade_e), 0.07, true)
			_draw_world_text(pos + Vector2(0.0, -0.8 - progress * 0.45), str(effect.get("text", "⚡ EMP 전자기 폭발!")), Color("#b8f8ff"), 26)
		"antigrain_blast":
			var max_ra := float(effect.get("radius", 6.2))
			var fade_a := clampf(1.0 - progress * 0.55, 0.18, 1.0)
			var cur_ra := lerpf(1.4, max_ra, progress)
			draw_circle(pos, cur_ra * 0.94, Color(0.86, 0.46, 1.0, 0.28 * fade_a), true, -1.0, true)
			draw_circle(pos, cur_ra * 0.68, Color(1.0, 0.84, 0.36, 0.52 * fade_a), true, -1.0, true)
			draw_circle(pos, cur_ra * 0.38, Color(1.0, 0.99, 0.94, 0.90 * fade_a), true, -1.0, true)
			draw_arc(pos, cur_ra, 0.0, TAU, 56, Color(1.0, 0.94, 0.62, 0.96 * fade_a), 0.20, true)
			draw_arc(pos, cur_ra * 0.72, 0.0, TAU, 48, Color(0.82, 0.62, 1.0, 0.88 * fade_a), 0.12, true)
			# Rising antimatter mushroom stem & cap!
			var cap_p := pos + Vector2(0.0, -1.8 - progress * 1.6)
			draw_line(pos, cap_p, Color(1.0, 0.88, 0.48, 0.78 * fade_a), 0.85 * fade_a, true)
			draw_circle(cap_p, 1.45 * fade_a, Color(1.0, 0.72, 0.28, 0.62 * fade_a), true, -1.0, true)
			draw_circle(cap_p + Vector2(0.0, -0.18), 0.92 * fade_a, Color(1.0, 0.97, 0.86, 0.85 * fade_a), true, -1.0, true)
			_draw_world_text(cap_p + Vector2(0.0, -1.1), str(effect.get("text", "☢ 반물질 탄두 대폭발!")), Color("#fffbe0"), 28)
		"smoke_burst":
			var max_rs := float(effect.get("radius", 3.6))
			var fade_s := clampf(1.0 - progress * 0.65, 0.15, 1.0)
			var cur_rs := lerpf(0.8, max_rs, progress)
			draw_circle(pos, cur_rs * 0.85, Color(0.82, 0.86, 0.90, 0.34 * fade_s), true, -1.0, true)
			draw_arc(pos, cur_rs, 0.0, TAU, 36, Color(0.92, 0.95, 0.98, 0.85 * fade_s), 0.11, true)
			_draw_world_text(pos + Vector2(0.0, -0.7 - progress * 0.4), str(effect.get("text", "💨 연막탄 분사!")), Color("#eef4f8"), 24)
		"melee_slash":
			var fade_ms := clampf(1.0 - progress * 0.60, 0.20, 1.0)
			var from_p := Vector2(float(effect.get("tx", pos.x - 0.8)), float(effect.get("ty", pos.y)))
			var slash_ang := (pos - from_p).angle()
			draw_arc(pos, 0.72 + progress * 0.28, slash_ang - 1.15, slash_ang + 1.15, 20, Color(color.r, color.g, color.b, 0.95 * fade_ms), 0.14, true)
			draw_arc(pos, 0.66 + progress * 0.28, slash_ang - 0.85, slash_ang + 0.85, 16, Color(1.0, 1.0, 1.0, 0.95 * fade_ms), 0.065, true)
			_draw_world_text(pos + Vector2(0.0, -0.65 - progress * 0.45), str(effect.get("text", "참격!")), color.lightened(0.25), 24)
		_:
			draw_arc(pos - Vector2.UP * 0.025, 0.14 + progress * 0.42, 0.0, TAU, 20, color, 0.045, true)
			var message := str(effect.get("text", ""))
			if not message.is_empty():
				_draw_world_text(pos + Vector2(0.0, -0.35 - progress * 0.42), message, color, 22)


func _draw_world_text(pos: Vector2, message: String, color: Color, font_size: int = 22) -> void:
	const WORLD_TO_FONT := 0.015
	var font := ThemeDB.fallback_font
	var world_scale := _scale()
	var origin := size * 0.5 - _center * world_scale
	var pixel_pos := origin + pos * world_scale
	var label_scale := world_scale * WORLD_TO_FONT
	var label_width := font.get_string_size(message, HORIZONTAL_ALIGNMENT_LEFT, -1.0, font_size).x
	draw_set_transform(pixel_pos, 0.0, Vector2.ONE * label_scale)
	draw_string(font, Vector2(-label_width * 0.5 + 1.0, 1.0), message, HORIZONTAL_ALIGNMENT_LEFT, -1.0, font_size, Color(0.05, 0.07, 0.05, color.a * 0.85))
	draw_string(font, Vector2(-label_width * 0.5, 0.0), message, HORIZONTAL_ALIGNMENT_LEFT, -1.0, font_size, color)
	draw_set_transform(origin, 0.0, Vector2.ONE * world_scale)


func _draw_target() -> void:
	if _zone_origin != NO_CELL:
		var span := Rect2i(_zone_origin, _zone_end - _zone_origin).abs()
		span.size += Vector2i.ONE
		var fill := Color(0.75, 0.65, 0.25, 0.24) if _tool in FARMS else Color(0.46, 0.78, 0.72, 0.27)
		draw_rect(Rect2(span), fill)
		_corners(Vector2(span.position), Vector2(span.size), AMBER if _tool in FARMS else Color("#a9d6c6"))
	elif _hover != NO_CELL:
		_corners(Vector2(_hover), Vector2.ONE, Color(0.96, 0.87, 0.67, 0.78))


func _draw_coordinate(cell: Vector2i, tile: Dictionary) -> void:
	var message := "%02d / %02d" % [cell.x + 1, cell.y + 1]
	if overlay == "temperature":
		message += "   %d °C" % roundi(float(tile.get("temperature", 19.0)))
	var font := ThemeDB.fallback_font
	var label_width := font.get_string_size(message, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13).x
	var origin := Vector2(13.0, size.y - 40.0)
	draw_rect(Rect2(origin, Vector2(label_width + 20.0, 27.0)), Color(0.14, 0.17, 0.14, 0.9))
	draw_rect(Rect2(origin, Vector2(label_width + 20.0, 27.0)), Color(0.76, 0.67, 0.46, 0.56), false, 1.0)
	draw_string(font, origin + Vector2(10.0, 18.0), message, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 13, AMBER)


func _panel(pos: Vector2, rect: Rect2, fill: Color, top: Color) -> void:
	rect.position += pos
	draw_rect(Rect2(rect.position + Vector2(0.037, 0.067), rect.size), Color(0.19, 0.21, 0.16, 0.48))
	draw_rect(rect, fill)
	draw_rect(rect, Color("#403d32"), false, 0.045)
	draw_line(rect.position + Vector2(0.03, 0.036), Vector2(rect.end.x - 0.035, rect.position.y + 0.036), top, 0.043, true)


func _corners(pos: Vector2, extent: Vector2, color: Color) -> void:
	for direction in [Vector2(1, 1), Vector2(-1, 1), Vector2(1, -1), Vector2(-1, -1)]:
		var edge: Vector2 = pos + (Vector2.ONE - direction) * 0.5 * extent + direction * 0.043
		draw_line(edge, edge + Vector2(direction.x * 0.27, 0), color, 0.038, true)
		draw_line(edge, edge + Vector2(0, direction.y * 0.27), color, 0.038, true)


func _bar(pos: Vector2, width: float, progress: float, color: Color) -> void:
	draw_rect(Rect2(pos, Vector2(width, 0.074)), INK)
	draw_rect(Rect2(pos + Vector2(0.012, 0.013), Vector2((width - 0.024) * clampf(progress, 0, 1), 0.048)), color)


func _cross(pos: Vector2, extent: float, color: Color) -> void:
	draw_line(pos - Vector2.RIGHT * extent, pos + Vector2.RIGHT * extent, color, 0.05, true)
	draw_line(pos - Vector2.DOWN * extent, pos + Vector2.DOWN * extent, color, 0.05, true)


func _stroke(pos: Vector2, from: Vector2, to: Vector2, color: Color, width: float) -> void:
	draw_line(pos + from, pos + to, color, width, true)


func _poly(pos: Vector2, vertices: Array[Vector2], color: Color) -> void:
	var polygon := PackedVector2Array()
	for point in vertices:
		polygon.append(pos + point)
	draw_colored_polygon(polygon, color)
