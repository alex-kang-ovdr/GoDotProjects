extends RefCounted

## Authentic Cosmoteer .rules Weapon Emitter Rigs (Turret Pivot, Barrel Muzzle Tips, Projectiles & VFX).
## Coordinates use unrotated part cell units (1 cell = 64px in Cosmoteer source, 44px in bundled atlas, 1.0m in combat):
## - pivot_cells: Vector2(x, y) offset of Turret/Weapon pivot from part geometric center (size * 0.5).
## - muzzles: Array of [forward_cells, lateral_cells] in weapon-aim space (+forward along fire_dir, +lateral to starboard).

const RIGS := {
	"cosmoteer.laser_blaster_small": {
		"pivot": Vector2(0.0, -0.85),
		"muzzles": [Vector2(1.12, 0.0)],
		"pattern": "single",
		"is_beam": false,
		"shot_sprite": "shot_laser_small",
		"shot_size": Vector2(1.65, 0.95),
		"muzzle_sprite": "muzzle_laser_small",
		"muzzle_size": Vector2(1.35, 1.35),
		"hit_sprite": "hit_laser_small",
		"glow": "#ff281e",
		"trail": "laser_glow",
	},
	"cosmoteer.laser_blaster_large": {
		"pivot": Vector2(0.0, -1.35),
		"muzzles": [Vector2(1.55, -0.36), Vector2(1.55, 0.36)],
		"pattern": "alternating",
		"is_beam": false,
		"shot_sprite": "shot_laser_large",
		"shot_size": Vector2(2.45, 1.35),
		"muzzle_sprite": "muzzle_laser_large",
		"muzzle_size": Vector2(1.65, 1.65),
		"hit_sprite": "hit_laser_large",
		"glow": "#ff2418",
		"trail": "laser_glow",
	},
	"cosmoteer.disruptor": {
		"pivot": Vector2(0.0, -1.45),
		"muzzles": [Vector2(0.95, 0.0)],
		"pattern": "single",
		"is_beam": false,
		"shot_sprite": "shot_disruptor",
		"shot_size": Vector2(1.25, 1.25),
		"muzzle_sprite": "disruptor_lightning",
		"muzzle_size": Vector2(1.45, 1.15),
		"hit_sprite": "disruptor_lightning",
		"glow": "#d8ff24",
		"trail": "disruptor_arc",
	},
	"cosmoteer.ion_beam_emitter": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(1.75, 0.0)],
		"pattern": "single",
		"is_beam": true,
		"shot_sprite": "ion_spikes",
		"shot_size": Vector2(1.4, 1.4),
		"muzzle_sprite": "ion_spikes",
		"muzzle_size": Vector2(1.45, 1.45),
		"hit_sprite": "ion_hit",
		"glow": "#ff2038",
		"trail": "ion_beam",
	},
	"cosmoteer.ion_beam_prism": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(0.82, 0.0)],
		"pattern": "single",
		"is_beam": true,
		"shot_sprite": "ion_spikes",
		"shot_size": Vector2(1.3, 1.3),
		"muzzle_sprite": "ion_spikes",
		"muzzle_size": Vector2(1.3, 1.3),
		"hit_sprite": "ion_hit",
		"glow": "#ff2c48",
		"trail": "ion_beam",
	},
	"cosmoteer.resonance_beam_turret": {
		"pivot": Vector2(0.0, -0.35),
		"muzzles": [Vector2(1.55, 0.0)],
		"pattern": "single",
		"is_beam": true,
		"shot_sprite": "resonance_beam_tex",
		"shot_size": Vector2(2.2, 1.4),
		"muzzle_sprite": "resonance_hit_aura",
		"muzzle_size": Vector2(1.75, 1.75),
		"hit_sprite": "resonance_hit_aura",
		"glow": "#ff4a14",
		"trail": "resonance_beam",
	},
	"cosmoteer.cannon_med": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(1.85, 0.0)],
		"pattern": "single",
		"is_beam": false,
		"shot_sprite": "shot_bullet_med",
		"shot_size": Vector2(0.68, 0.52),
		"muzzle_sprite": "muzzle_cannon",
		"muzzle_size": Vector2(1.75, 1.05),
		"hit_sprite": "hit_cannon_med",
		"glow": "#ff7818",
		"trail": "cannon_smoke",
	},
	"cosmoteer.cannon_large": {
		"pivot": Vector2(0.0, -0.50),
		"muzzles": [Vector2(2.65, 0.0)],
		"pattern": "single",
		"is_beam": false,
		"shot_sprite": "shot_bullet_large",
		"shot_size": Vector2(1.05, 1.05),
		"muzzle_sprite": "muzzle_cannon",
		"muzzle_size": Vector2(2.35, 1.35),
		"hit_sprite": "hit_cannon_large",
		"glow": "#ff7414",
		"trail": "cannon_smoke",
	},
	"cosmoteer.cannon_deck": {
		"pivot": Vector2(0.0, -0.59),
		"muzzles": [Vector2(3.05, -0.50), Vector2(3.05, 0.50)],
		"pattern": "alternating",
		"is_beam": false,
		"shot_sprite": "shot_bullet_large",
		"shot_size": Vector2(1.42, 1.42),
		"muzzle_sprite": "muzzle_cannon",
		"muzzle_size": Vector2(2.65, 1.55),
		"hit_sprite": "hit_cannon_large",
		"glow": "#ff6a10",
		"trail": "cannon_smoke",
	},
	"cosmoteer.chaingun": {
		"pivot": Vector2(0.0, -1.25),
		"muzzles": [Vector2(1.35, 0.0)],
		"pattern": "single",
		"is_beam": false,
		"shot_sprite": "shot_chaingun",
		"shot_size": Vector2(1.95, 0.44),
		"muzzle_sprite": "muzzle_chaingun",
		"muzzle_size": Vector2(1.55, 1.35),
		"hit_sprite": "hit_chaingun",
		"glow": "#ffa83d",
		"trail": "chaingun_casings",
	},
	"cosmoteer.flak_cannon_large": {
		"pivot": Vector2(0.0, -1.45),
		"muzzles": [Vector2(2.45, -0.50), Vector2(2.45, 0.50)],
		"pattern": "alternating",
		"is_beam": false,
		"shot_sprite": "shot_bullet_med",
		"shot_size": Vector2(0.65, 0.48),
		"muzzle_sprite": "muzzle_pd",
		"muzzle_size": Vector2(1.85, 0.95),
		"hit_sprite": "exp_med",
		"glow": "#ffc85c",
		"trail": "flak_burst",
	},
	"cosmoteer.point_defense": {
		"pivot": Vector2(0.0, -0.35),
		"muzzles": [Vector2(0.98, 0.0)],
		"pattern": "single",
		"is_beam": false,
		"shot_sprite": "shot_pd",
		"shot_size": Vector2(2.15, 0.24),
		"muzzle_sprite": "muzzle_pd",
		"muzzle_size": Vector2(1.25, 0.65),
		"hit_sprite": "exp_spark",
		"glow": "#fff08c",
		"trail": "pd_pulse",
	},
	"cosmoteer.railgun_launcher": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(1.92, 0.0)],
		"pattern": "single",
		"is_beam": false,
		"shot_sprite": "shot_railgun",
		"shot_size": Vector2(1.95, 1.65),
		"muzzle_sprite": "muzzle_railgun",
		"muzzle_size": Vector2(2.45, 2.45),
		"hit_sprite": "hit_railgun",
		"glow": "#62e8ff",
		"trail": "railgun_rings",
	},
	"cosmoteer.missile_launcher": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(1.55, -0.50), Vector2(1.55, 0.0), Vector2(1.55, 0.50)],
		"pattern": "alternating",
		"is_beam": false,
		"shot_sprite": "shot_missile_he",
		"shot_size": Vector2(1.85, 0.92),
		"muzzle_sprite": "muzzle_missile",
		"muzzle_size": Vector2(1.65, 1.65),
		"hit_sprite": "hit_missile_he",
		"glow": "#ff9248",
		"trail": "missile_plume",
	},
	"cosmoteer.missile_launcher_he": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(1.55, -0.50), Vector2(1.55, 0.0), Vector2(1.55, 0.50)],
		"pattern": "alternating",
		"is_beam": false,
		"shot_sprite": "shot_missile_he",
		"shot_size": Vector2(1.85, 0.92),
		"muzzle_sprite": "muzzle_missile",
		"muzzle_size": Vector2(1.65, 1.65),
		"hit_sprite": "hit_missile_he",
		"glow": "#ff9248",
		"trail": "missile_plume",
	},
	"cosmoteer.missile_launcher_emp": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(2.15, 0.0)],
		"pattern": "single",
		"is_beam": false,
		"shot_sprite": "shot_missile_emp",
		"shot_size": Vector2(2.35, 1.20),
		"muzzle_sprite": "disruptor_lightning",
		"muzzle_size": Vector2(1.75, 1.35),
		"hit_sprite": "disruptor_lightning",
		"glow": "#62d8ff",
		"trail": "missile_emp",
	},
	"cosmoteer.missile_launcher_nuke": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(2.35, 0.0)],
		"pattern": "single",
		"is_beam": false,
		"shot_sprite": "shot_missile_nuke",
		"shot_size": Vector2(2.65, 1.38),
		"muzzle_sprite": "muzzle_missile",
		"muzzle_size": Vector2(2.10, 2.10),
		"hit_sprite": "hit_missile_nuke",
		"glow": "#ffd85c",
		"trail": "missile_nuke",
	},
	"cosmoteer.missile_launcher_mine": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(1.65, -0.50), Vector2(1.65, 0.50)],
		"pattern": "alternating",
		"is_beam": false,
		"shot_sprite": "shot_mine",
		"shot_size": Vector2(1.15, 1.15),
		"muzzle_sprite": "muzzle_missile",
		"muzzle_size": Vector2(1.45, 1.45),
		"hit_sprite": "hit_missile_he",
		"glow": "#ff5c66",
		"trail": "mine_spin",
	},
	"cosmoteer.missile_launcher_thermal": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(1.65, -0.50), Vector2(1.65, 0.50)],
		"pattern": "alternating",
		"is_beam": false,
		"shot_sprite": "shot_missile_thermal",
		"shot_size": Vector2(1.95, 0.96),
		"muzzle_sprite": "muzzle_missile",
		"muzzle_size": Vector2(1.65, 1.65),
		"hit_sprite": "resonance_hit_aura",
		"glow": "#ff5e3a",
		"trail": "missile_plume",
	},
	"cosmoteer.mining_laser_small": {
		"pivot": Vector2(0.0, -0.50),
		"muzzles": [Vector2(0.95, -0.44), Vector2(0.95, 0.44)],
		"pattern": "twin_beam",
		"is_beam": true,
		"shot_sprite": "salvage_beam_tex",
		"shot_size": Vector2(1.8, 0.85),
		"muzzle_sprite": "blob_glow",
		"muzzle_size": Vector2(0.85, 0.85),
		"hit_sprite": "exp_spark",
		"glow": "#ffbe3c",
		"trail": "mining_twin",
	},
	"cosmoteer.tractor_beam_emitter": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(1.15, 0.0)],
		"pattern": "single",
		"is_beam": true,
		"shot_sprite": "blob_glow",
		"shot_size": Vector2(2.4, 2.4),
		"muzzle_sprite": "blob_glow",
		"muzzle_size": Vector2(1.85, 1.85),
		"hit_sprite": "blob_glow",
		"glow": "#5ce8ff",
		"trail": "tractor_cone",
	},
	"cosmoteer.manipulator_beam_emitter": {
		"pivot": Vector2(0.0, 0.0),
		"muzzles": [Vector2(0.45, 0.0)],
		"pattern": "single",
		"is_beam": true,
		"shot_sprite": "salvage_beam_tex",
		"shot_size": Vector2(1.2, 0.65),
		"muzzle_sprite": "blob_glow",
		"muzzle_size": Vector2(0.85, 0.85),
		"hit_sprite": "exp_spark",
		"glow": "#48ffaa",
		"trail": "manipulator_beam",
	},
}


static func get_rig(part_id: String, warhead_kind: String = "") -> Dictionary:
	if part_id == "cosmoteer.missile_launcher" and not warhead_kind.is_empty():
		var wk_id := "cosmoteer.missile_launcher_" + warhead_kind
		if RIGS.has(wk_id):
			return RIGS[wk_id]
	if RIGS.has(part_id):
		return RIGS[part_id]
	return {}


static func muzzle_local_offset(part_id: String, shot_index: int = 0, warhead_kind: String = "") -> Vector2:
	var rig := get_rig(part_id, warhead_kind)
	if rig.is_empty():
		return Vector2(0.6, 0.0)
	var muzzles: Array = rig.get("muzzles", [Vector2(0.8, 0.0)])
	if muzzles.is_empty():
		return Vector2(0.6, 0.0)
	return muzzles[posmod(shot_index, muzzles.size())] as Vector2


static func muzzle_world_from_pivot(pivot_pos: Vector2, fire_dir: Vector2, muzzle_fl: Vector2, cell_scale: float = 1.0, recoil_dist: float = 0.0) -> Vector2:
	var fwd := fire_dir.normalized() if fire_dir.length_squared() > 0.0001 else Vector2.RIGHT
	var right := fwd.orthogonal()
	return pivot_pos + fwd * (muzzle_fl.x * cell_scale - recoil_dist) + right * (muzzle_fl.y * cell_scale)


## Authentic Cosmoteer .rules Thruster Nozzle Exit & Plume Rigs (ships/terran/thruster_*/thruster_*.rules).
## - nozzles: Array of [x_cells, y_cells, dir_x, dir_y] in unrotated part space relative to grid center (size * 0.5).
## - plume_size: Vector2(length_cells, width_cells) from particles/thruster_plume_*.rules.
## - lip_offset: Exhaust plume start offset (in cells along exhaust_dir) from MainThruster.Location.
const THRUSTER_RIGS := {
	"cosmoteer.thruster_small": {
		"nozzles": [Vector4(0.0, 0.46875, 0.0, 1.0)],
		"plume_size": Vector2(1.67, 1.0),
		"boost_plume_size": Vector2(2.25, 1.25),
		"light_size": Vector2(2.2, 1.8),
		"lip_offset": -0.03125,
		"protrudes_down": 0.0,
		"ramp_up": 0.15,
		"hot": "#ff9000",
		"cold": "#ff1d00",
		"center": "#ffbc3c",
		"boost_cold": "#ff3b00",
		"boost_center": "#fff4b8",
		"sfx": "thruster_small",
	},
	"cosmoteer.thruster_small_2way": {
		"nozzles": [Vector4(-0.5, 0.46875, 0.0, 1.0), Vector4(0.46875, -0.5, 1.0, 0.0)],
		"plume_size": Vector2(1.67, 1.0),
		"boost_plume_size": Vector2(2.25, 1.25),
		"light_size": Vector2(2.2, 1.8),
		"lip_offset": -0.03125,
		"protrudes_down": 0.0,
		"ramp_up": 0.15,
		"hot": "#ff9000",
		"cold": "#ff1d00",
		"center": "#ffbc3c",
		"boost_cold": "#ff3b00",
		"boost_center": "#fff4b8",
		"sfx": "thruster_small",
	},
	"cosmoteer.thruster_small_3way": {
		"nozzles": [Vector4(0.0, 0.46875, 0.0, 1.0), Vector4(0.96875, -0.5, 1.0, 0.0), Vector4(-0.96875, -0.5, -1.0, 0.0)],
		"plume_size": Vector2(1.67, 1.0),
		"boost_plume_size": Vector2(2.25, 1.25),
		"light_size": Vector2(2.2, 1.8),
		"lip_offset": -0.03125,
		"protrudes_down": 0.0,
		"ramp_up": 0.15,
		"hot": "#ff9000",
		"cold": "#ff1d00",
		"center": "#ffbc3c",
		"boost_cold": "#ff3b00",
		"boost_center": "#fff4b8",
		"sfx": "thruster_small",
	},
	"cosmoteer.thruster_med": {
		"nozzles": [Vector4(0.0, 1.09375, 0.0, 1.0)],
		"plume_size": Vector2(3.93, 1.33),
		"boost_plume_size": Vector2(5.1, 1.68),
		"light_size": Vector2(3.0, 2.2),
		"lip_offset": 0.09375,
		"protrudes_down": 0.0,
		"ramp_up": 1.0,
		"hot": "#ff911c",
		"cold": "#f71d00",
		"center": "#f7ffa0",
		"boost_cold": "#ff4500",
		"boost_center": "#ffffd0",
		"sfx": "thruster_med",
	},
	"cosmoteer.thruster_large": {
		"nozzles": [Vector4(0.0, 1.296875, 0.0, 1.0)],
		"plume_size": Vector2(5.07, 2.40),
		"boost_plume_size": Vector2(6.6, 3.0),
		"light_size": Vector2(4.0, 3.0),
		"lip_offset": 0.296875,
		"protrudes_down": 0.0,
		"ramp_up": 2.0,
		"hot": "#ff911c",
		"cold": "#f71d00",
		"center": "#f7ffa0",
		"boost_cold": "#ff4500",
		"boost_center": "#ffffd0",
		"sfx": "thruster_large",
	},
	"cosmoteer.thruster_huge": {
		"nozzles": [Vector4(0.0, 2.234375, 0.0, 1.0)],
		"plume_size": Vector2(7.27, 3.36),
		"boost_plume_size": Vector2(9.4, 4.2),
		"light_size": Vector2(5.2, 4.0),
		"lip_offset": 0.734375,
		"protrudes_down": 1.0,
		"ramp_up": 4.0,
		"hot": "#ff911c",
		"cold": "#f71d00",
		"center": "#f7ffa0",
		"boost_cold": "#ff4d00",
		"boost_center": "#ffffdc",
		"sfx": "thruster_huge",
	},
	"cosmoteer.thruster_boost": {
		"nozzles": [Vector4(0.0, 2.21875, 0.0, 1.0)],
		"plume_size": Vector2(5.07, 2.40),
		"boost_plume_size": Vector2(10.67, 2.40),
		"light_size": Vector2(4.8, 3.5),
		"lip_offset": 0.21875,
		"protrudes_down": 0.0,
		"ramp_up": 0.35,
		"hot": "#ff911c",
		"cold": "#f71d00",
		"center": "#f7ffa0",
		"boost_cold": "#ffff08",
		"boost_center": "#ffffff",
		"sfx": "thruster_boost",
	},
	"cosmoteer.thruster_rocket_nozzle": {
		"nozzles": [Vector4(0.0, 2.734375, 0.0, 1.0)],
		"plume_size": Vector2(7.27, 3.36),
		"boost_plume_size": Vector2(9.8, 4.3),
		"light_size": Vector2(5.4, 4.2),
		"lip_offset": 0.734375,
		"protrudes_down": 1.0,
		"ramp_up": 4.0,
		"hot": "#ff911c",
		"cold": "#f71d00",
		"center": "#f7ffa0",
		"boost_cold": "#ff5500",
		"boost_center": "#ffffe0",
		"sfx": "thruster_huge",
	},
}


static func get_thruster_rig(part_id: String) -> Dictionary:
	if THRUSTER_RIGS.has(part_id):
		return THRUSTER_RIGS[part_id]
	return {}


static func is_thruster_part(part_id: String) -> bool:
	return THRUSTER_RIGS.has(part_id)


const WEAPON_MOTIONS_PATH := "res://data/weapon_motions.json"
static var _motions_cache: Dictionary = {}


static func get_motion_manifest() -> Dictionary:
	if not _motions_cache.is_empty():
		return _motions_cache
	if FileAccess.file_exists(WEAPON_MOTIONS_PATH):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(WEAPON_MOTIONS_PATH))
		if parsed is Dictionary:
			_motions_cache = parsed
			return _motions_cache
	return {}


static func get_weapon_motion(part_id: String, warhead_kind: String = "") -> Dictionary:
	var weapons: Dictionary = get_motion_manifest().get("weapons", {})
	if part_id == "cosmoteer.missile_launcher" and not warhead_kind.is_empty():
		var wk_id := "cosmoteer.missile_launcher_" + warhead_kind
		if weapons.has(wk_id):
			return weapons[wk_id]
	if weapons.has(part_id):
		return weapons[part_id]
	return {}


## Cosmoteer PartGraphics.UpdateSprites + ResetAnimationTrigger + ClampAnimation frame sampler.
static func sample_recoil_frame(motion: Dictionary, time_since_shot: float) -> String:
	var rest := str(motion.get("rest_frame", ""))
	var seq: Array = motion.get("fire_sequence", [])
	if seq.is_empty() or time_since_shot < 0.0:
		return rest
	var interval := maxf(0.01, float(motion.get("animation_interval", 0.0625)))
	var idx := int(floor(time_since_shot / interval))
	if bool(motion.get("clamp_animation", true)):
		if idx >= seq.size():
			return rest
		return str(seq[idx])
	return str(seq[posmod(idx, seq.size())])


## Cosmoteer PartGraphics.OnAnimationSpeedFactorChanged continuous loop sampler.
static func sample_loop_frame(motion: Dictionary, elapsed: float, speed_mult: float = 1.0) -> String:
	var seq: Array = motion.get("fire_sequence", [])
	if seq.is_empty():
		return str(motion.get("rest_frame", ""))
	var interval := maxf(0.008, float(motion.get("animation_interval", 0.08)) / maxf(0.1, speed_mult))
	var idx := posmod(int(floor(maxf(0.0, elapsed) / interval)), seq.size())
	return str(seq[idx])


## Cosmoteer PartOpenCloseSprite + PartValueTween defensive_shell sampler (open_t in [0, 1]).
static func sample_shell_frame(motion: Dictionary, open_t: float) -> String:
	var shells: Array = motion.get("shell_frames", [])
	if shells.is_empty():
		return ""
	var idx := clampi(int(round(clampf(open_t, 0.0, 1.0) * float(shells.size() - 1))), 0, shells.size() - 1)
	return str(shells[idx])


## Cosmoteer FireDelay pre-fire charge_sequence sampler (charge_t in [0, 1]).
static func sample_charge_frame(motion: Dictionary, charge_t: float) -> String:
	var seq: Array = motion.get("charge_sequence", [])
	if seq.is_empty():
		return str(motion.get("rest_frame", ""))
	var idx := clampi(int(floor(clampf(charge_t, 0.0, 0.999) * float(seq.size()))), 0, seq.size() - 1)
	return str(seq[idx])


## Overclock lights / boost loop sampler (e.g. Railgun Accelerator OClights1..8).
static func sample_overclock_frame(motion: Dictionary, elapsed: float) -> String:
	var seq: Array = motion.get("overclock_sequence", [])
	if seq.is_empty():
		return sample_loop_frame(motion, elapsed, 1.4)
	var interval := maxf(0.02, float(motion.get("animation_interval", 0.09)) * 0.8)
	var idx := posmod(int(floor(maxf(0.0, elapsed) / interval)), seq.size())
	return str(seq[idx])
