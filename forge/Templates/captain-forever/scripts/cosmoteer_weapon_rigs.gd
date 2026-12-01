class_name CosmoteerWeaponRigs
extends RefCounted

## 코스모티어 원작 .rules 무기 회전축(Turret.Location), 포신 끝단 총구(BulletEmitter/BeamEmitter),
## 발사체/머즐/피격 이펙트, 및 morluto/rea 107프레임 무기 모션 샘플러 단일 진실 공급원.
## Forge-GameDev-Cosmoteer (cc054383 / abe89b73)에서 이관.

const WEAPON_MOTIONS_PATH := "res://assets/cosmoteer/data/weapon_motions.json"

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
}

static var _motions_cache: Dictionary = {}

static func resolve_cosmo_id(kind_or_cosmo_id: String) -> String:
	if RIGS.has(kind_or_cosmo_id):
		return kind_or_cosmo_id
	var mapped := CosmoteerAssets.cosmo_id_for_module(kind_or_cosmo_id)
	return mapped if not mapped.is_empty() else kind_or_cosmo_id

static func has_weapon_rig(kind_or_cosmo_id: String) -> bool:
	return RIGS.has(resolve_cosmo_id(kind_or_cosmo_id))

static func get_rig(kind_or_cosmo_id: String, warhead_kind: String = "") -> Dictionary:
	var cid := resolve_cosmo_id(kind_or_cosmo_id)
	if cid == "cosmoteer.missile_launcher" and not warhead_kind.is_empty():
		var wk_id := "cosmoteer.missile_launcher_" + warhead_kind
		if RIGS.has(wk_id):
			return RIGS[wk_id]
	if RIGS.has(cid):
		return RIGS[cid]
	return {}

static func muzzle_local_offset(kind_or_cosmo_id: String, shot_index: int = 0, warhead_kind: String = "") -> Vector2:
	var rig := get_rig(kind_or_cosmo_id, warhead_kind)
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

static func get_motion_manifest() -> Dictionary:
	if not _motions_cache.is_empty():
		return _motions_cache
	if FileAccess.file_exists(WEAPON_MOTIONS_PATH):
		var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(WEAPON_MOTIONS_PATH))
		if parsed is Dictionary:
			_motions_cache = parsed
			return _motions_cache
	return {}

static func get_weapon_motion(kind_or_cosmo_id: String, warhead_kind: String = "") -> Dictionary:
	var cid := resolve_cosmo_id(kind_or_cosmo_id)
	var weapons: Dictionary = get_motion_manifest().get("weapons", {})
	if cid == "cosmoteer.missile_launcher" and not warhead_kind.is_empty():
		var wk_id := "cosmoteer.missile_launcher_" + warhead_kind
		if weapons.has(wk_id):
			return weapons[wk_id]
	if weapons.has(cid):
		return weapons[cid]
	return {}

static func sample_recoil_frame(motion: Dictionary, time_since_shot: float) -> String:
	return sample_sequence_frame(motion, motion.get("fire_sequence", []), time_since_shot)

static func sample_sequence_frame(motion: Dictionary, seq: Array, time_since_shot: float) -> String:
	var rest := str(motion.get("rest_frame", ""))
	if seq.is_empty() or time_since_shot < 0.0:
		return rest
	var interval := maxf(0.01, float(motion.get("animation_interval", 0.0625)))
	var idx := int(floor(time_since_shot / interval))
	if bool(motion.get("clamp_animation", true)):
		if idx >= seq.size():
			return rest
		return str(seq[idx])
	return str(seq[posmod(idx, seq.size())])

static func sample_loop_frame(motion: Dictionary, elapsed: float, speed_mult: float = 1.0) -> String:
	var seq: Array = motion.get("fire_sequence", [])
	if seq.is_empty():
		return str(motion.get("rest_frame", ""))
	var interval := maxf(0.008, float(motion.get("animation_interval", 0.08)) / maxf(0.1, speed_mult))
	var idx := posmod(int(floor(maxf(0.0, elapsed) / interval)), seq.size())
	return str(seq[idx])

static func sample_shell_frame(motion: Dictionary, open_t: float) -> String:
	var shells: Array = motion.get("shell_frames", [])
	if shells.is_empty():
		return ""
	var idx := clampi(int(round(clampf(open_t, 0.0, 1.0) * float(shells.size() - 1))), 0, shells.size() - 1)
	return str(shells[idx])

static func sample_charge_frame(motion: Dictionary, charge_t: float) -> String:
	var seq: Array = motion.get("charge_sequence", [])
	if seq.is_empty():
		return str(motion.get("rest_frame", ""))
	var idx := clampi(int(floor(clampf(charge_t, 0.0, 0.999) * float(seq.size()))), 0, seq.size() - 1)
	return str(seq[idx])

static func sample_overclock_frame(motion: Dictionary, elapsed: float) -> String:
	var seq: Array = motion.get("overclock_sequence", [])
	if seq.is_empty():
		return sample_loop_frame(motion, elapsed, 1.4)
	var interval := maxf(0.02, float(motion.get("animation_interval", 0.09)) * 0.8)
	var idx := posmod(int(floor(maxf(0.0, elapsed) / interval)), seq.size())
	return str(seq[idx])

static func motion_draw_size(tex: Texture2D, cells_spec: Variant, cell_px: float) -> Vector2:
	if cells_spec is Array and (cells_spec as Array).size() == 2:
		return Vector2(float(cells_spec[0]) * cell_px, float(cells_spec[1]) * cell_px)
	if tex != null:
		return tex.get_size() * (cell_px / 44.0)
	return Vector2(cell_px, cell_px)
