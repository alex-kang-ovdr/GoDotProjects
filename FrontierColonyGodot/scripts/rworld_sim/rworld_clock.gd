class_name RWorldClock
extends RefCounted

## Reproduces Verse.TickManager + RimWorld.GenDate + deterministic xorshift32 RNG.

const TICKS_PER_REAL_SECOND := 60
const TICK_RARE_INTERVAL := 250
const TICK_LONG_INTERVAL := 2000
const NEED_INTERVAL := 150
const SKILL_DECAY_INTERVAL := 200

const TICKS_PER_HOUR := 2500
const HOURS_PER_DAY := 24
const TICKS_PER_DAY := 60000
const DAYS_PER_QUADRUM := 15
const TICKS_PER_QUADRUM := 900000
const DAYS_PER_YEAR := 60
const TICKS_PER_YEAR := 3600000
const GAME_START_HOUR := 6
const DEFAULT_STARTING_YEAR := 5500

const QUADRUM_NAMES := ["Aprimay", "Jugust", "Septober", "Decembary"]
const SPEED_MULTIPLIERS := {0: 0.0, 1: 1.0, 2: 3.0, 3: 6.0, 4: 15.0}

var ticks_game: int = 0
var ticks_abs_offset: int = GAME_START_HOUR * TICKS_PER_HOUR
var speed_level: int = 1
var rng_state: int = 314159
var _accumulator: float = 0.0
var _next_id: int = 1


func _init(seed_value: int = 314159) -> void:
	var s := seed_value & 0xFFFFFFFF
	rng_state = s if s != 0 else 184631


func ticks_abs() -> int:
	return ticks_game + ticks_abs_offset


func day_percent() -> float:
	return float(ticks_abs() % TICKS_PER_DAY) / float(TICKS_PER_DAY)


func hour_of_day() -> int:
	return int((ticks_abs() % TICKS_PER_DAY) / TICKS_PER_HOUR)


func day_of_year() -> int:
	return int((ticks_abs() % TICKS_PER_YEAR) / TICKS_PER_DAY)


func year_percent() -> float:
	return float(ticks_abs() % TICKS_PER_YEAR) / float(TICKS_PER_YEAR)


func quadrum_index() -> int:
	return int(day_of_year() / DAYS_PER_QUADRUM) % 4


func day_of_quadrum() -> int:
	return (day_of_year() % DAYS_PER_QUADRUM) + 1


func current_year() -> int:
	return DEFAULT_STARTING_YEAR + int(ticks_abs() / TICKS_PER_YEAR)


func date_string() -> String:
	return "%d년 %s %d일 %02d:00" % [current_year(), QUADRUM_NAMES[quadrum_index()], day_of_quadrum(), hour_of_day()]


func cur_sky_glow() -> float:
	# Reproduces RimWorld diurnal sunlight curve (bright 06:00-18:00, twilight transition)
	var h := day_percent() * 24.0
	if h < 5.0 or h > 21.0:
		return 0.0
	if h < 8.0:
		return clampf((h - 5.0) / 3.0, 0.0, 1.0)
	if h > 18.0:
		return clampf((21.0 - h) / 3.0, 0.0, 1.0)
	return 1.0


func is_rare_tick() -> bool:
	return ticks_game > 0 and (ticks_game % TICK_RARE_INTERVAL) == 0


func is_long_tick() -> bool:
	return ticks_game > 0 and (ticks_game % TICK_LONG_INTERVAL) == 0


func is_need_tick() -> bool:
	return ticks_game > 0 and (ticks_game % NEED_INTERVAL) == 0


func is_skill_decay_tick() -> bool:
	return ticks_game > 0 and (ticks_game % SKILL_DECAY_INTERVAL) == 0


func advance_real_seconds(delta: float) -> int:
	var mult: float = SPEED_MULTIPLIERS.get(speed_level, 1.0)
	if mult <= 0.0 or delta <= 0.0:
		return 0
	_accumulator += delta * float(TICKS_PER_REAL_SECOND) * mult
	var ticks := int(floor(_accumulator))
	_accumulator -= float(ticks)
	return ticks


func step_one_tick() -> void:
	ticks_game += 1


func next_id(prefix: String) -> String:
	var out := "%s_%d" % [prefix, _next_id]
	_next_id += 1
	return out


func rand_u32() -> int:
	var x := rng_state & 0xFFFFFFFF
	x = (x ^ ((x << 13) & 0xFFFFFFFF)) & 0xFFFFFFFF
	x = (x ^ (x >> 17)) & 0xFFFFFFFF
	x = (x ^ ((x << 5) & 0xFFFFFFFF)) & 0xFFFFFFFF
	rng_state = x if x != 0 else 1
	return rng_state


func randf() -> float:
	return float(rand_u32()) / 4294967296.0


func randf_range(lo: float, hi: float) -> float:
	return lo + (hi - lo) * randf()


func randi_range(lo: int, hi: int) -> int:
	if hi <= lo:
		return lo
	return lo + (rand_u32() % (hi - lo + 1))


func rand_gaussian(mean: float = 0.0, std_dev: float = 1.0) -> float:
	var u1 := maxf(randf(), 1e-7)
	var u2 := randf()
	var z0 := sqrt(-2.0 * log(u1)) * cos(TAU * u2)
	return mean + z0 * std_dev


func rand_gaussian_asymmetric(center: float, lower_width: float, upper_width: float) -> float:
	var g := rand_gaussian(0.0, 1.0)
	return center + (g * lower_width if g < 0.0 else g * upper_width)


func mtb_event_occurs(mtb_days: float, check_duration_ticks: int) -> bool:
	if mtb_days <= 0.0:
		return false
	var mtb_ticks := mtb_days * float(TICKS_PER_DAY)
	var p := 1.0 - exp(-float(check_duration_ticks) / mtb_ticks)
	return randf() < p


static func seeded_float(seed_int: int) -> float:
	var x := (seed_int ^ 0x9E3779B9) & 0xFFFFFFFF
	x = ((x ^ (x >> 16)) * 0x7FEB352D) & 0xFFFFFFFF
	x = ((x ^ (x >> 15)) * 0x846CA68B) & 0xFFFFFFFF
	x = (x ^ (x >> 16)) & 0xFFFFFFFF
	return float(x) / 4294967296.0


static func eval_simple_curve(points: Array, x: float) -> float:
	if points.is_empty():
		return 0.0
	if x <= float(points[0][0]):
		return float(points[0][1])
	var last := points.size() - 1
	if x >= float(points[last][0]):
		return float(points[last][1])
	for i in range(last):
		var x0 := float(points[i][0])
		var y0 := float(points[i][1])
		var x1 := float(points[i + 1][0])
		var y1 := float(points[i + 1][1])
		if x >= x0 and x <= x1:
			var t := (x - x0) / maxf(x1 - x0, 1e-9)
			return lerpf(y0, y1, t)
	return float(points[last][1])


func to_dict() -> Dictionary:
	return {
		"ticks_game": ticks_game,
		"ticks_abs_offset": ticks_abs_offset,
		"speed_level": speed_level,
		"rng_state": rng_state,
		"accumulator": _accumulator,
		"next_id": _next_id,
	}


func from_dict(d: Dictionary) -> void:
	ticks_game = int(d.get("ticks_game", 0))
	ticks_abs_offset = int(d.get("ticks_abs_offset", GAME_START_HOUR * TICKS_PER_HOUR))
	speed_level = int(d.get("speed_level", 1))
	rng_state = int(d.get("rng_state", 314159)) & 0xFFFFFFFF
	_accumulator = float(d.get("accumulator", 0.0))
	_next_id = int(d.get("next_id", 1))
