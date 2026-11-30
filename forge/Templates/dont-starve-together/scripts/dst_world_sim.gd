class_name DSTWorldSim
extends RefCounted

## Don't Starve Together 순수 시뮬레이션 코어 (Headless 테스트 및 런타임 공용).
## 16세그 하루 · 20일 달 주기 · 4계절 · 기온/체온/습기 · 이중 정신력(광기/계몽) ·
## 유령/부활 페널티 · 인벤토리/제작/부패 · 요리냄비 · 7스트레스 농사 · 전투/평면 보스 AI.

var db: DSTDatabase
var rng: RandomNumberGenerator = RandomNumberGenerator.new()

# 시계 / 달 / 계절 상태
var day: int = 1
var season_index: int = 0 # 0=autumn, 1=winter, 2=spring, 3=summer
var day_in_season: int = 1
var time_in_day: float = 0.0 # 0..480
var phase: String = "day" # day / dusk / night
var moon_phase: String = "new"
var world_temperature: float = 28.0
var is_raining: bool = false
var rain_timer: float = 0.0
var time_scale: float = 1.0

# 플레이어 생존 상태
var character_id: String = "wilson"
var player_pos: Vector2 = Vector2.ZERO
var player_vel: Vector2 = Vector2.ZERO
var player_facing: Vector2 = Vector2(1.0, 0.0)

var max_health: float = 150.0
var health: float = 150.0
var health_penalty: float = 0.0 # 0.0 .. 0.75
var max_hunger: float = 150.0
var hunger: float = 150.0
var max_sanity: float = 200.0
var sanity: float = 200.0
var sanity_mode: int = 0 # 0 = INSANITY, 1 = LUNACY
var is_sane: bool = true # INSANITY에서는 정상, LUNACY에서도 비계몽 정상

var temperature: float = 35.0
var moisture: float = 0.0
var is_wet: bool = false
var is_ghost: bool = false
var world_reset_countdown: float = -1.0
var dark_exposure_timer: float = 0.0
var attack_cooldown: float = 0.0
var attack_anim_timer: float = 0.0
var player_hit_flash: float = 0.0
var freeze_timer: float = 0.0

# 보스 특수 패턴 텔레그래프 & 협동 AI 동료 (M2/M3)
var boss_telegraphs: Array = [] # { id, kind, boss_kind, pos: Vector2, radius: float, timer: float, max_timer: float, color: Color }
var coop_ally_active: bool = false
var coop_ally_char: String = "wathgrithr"
var coop_ally_pos: Vector2 = Vector2(-2.5, 1.5)
var _coop_ally_cd: float = 0.0
var _coop_ally_revive_timer: float = 0.0

# 보트 & 바다 항해 (M4 + QA-09)
var boat_active: bool = false
var boat_pos: Vector2 = Vector2(18.0, -14.0)
var boat_hp: float = 200.0
var boat_masts: int = 0 # 0..3 (0.7^k 체감 속도)
var on_boat: bool = false

# 웬디 동반 영혼 아비게일 & WX-78 감전 타이머
var abigail_pos: Vector2 = Vector2(2.0, 2.0)
var _abigail_pulse_timer: float = 0.0
var _wx_shock_timer: float = 0.0
var char_skill_cd: float = 0.0
var char_buff_timer: float = 0.0
var heatrock_temp: float = 35.0
var heatrock_range: int = 3
var riding_beefalo: bool = false
var chester_pos: Vector2 = Vector2(-1.8, -1.6)
var krampus_state: Dictionary = {"actions": 0, "threshold": 32, "timetodecay": 60.0}
var tool_durability: Dictionary = {}
var woodie_were: Dictionary = {"current": 0.0, "weremode": "none"}
var wortox_souls: int = 4
var wanda_age_state: Dictionary = {"age": 38.0, "year_timer": 0.0, "damage_remaining": 0.0, "damage_per_second": 0.0}
var wormwood_bloom: Dictionary = {"level": 0, "timer": 480.0, "is_blooming": false, "fertilizer": 0.0}
var glommer_pos: Vector2 = Vector2(1.9, -1.5)
var antlion_rage_sec: float = 2016.0
var honey_slow_timer: float = 0.0

# 인사이트 스킬트리 (M5)
var insight_points: int = 3
var unlocked_skills: Dictionary = {}

# 지상(master) ↔ 동굴/유적(caves) 2-Shard 및 악몽 주기 (M4)
var shard: String = "master" # "master" | "caves"
var nightmare_phase: String = "calm" # calm -> warn -> wild -> dawn
var nightmare_timer: float = 120.0
var _master_state: Dictionary = {}
var _caves_state: Dictionary = {}

# 마우스/터치 클릭 이동·채집·공격 타겟
var click_target: Dictionary = {} # { mode: "move"|"interact"|"attack", pos: Vector2, uid: int }

# 시각 피드백 큐 (렌더러가 소비)
var floating_events: Array = [] # { pos: Vector2, text: String, color: Color }
var camera_shakes: Array = [] # REA CameraShake 큐: { mode, duration, speed, scale, reason }
var on_ground_creep: bool = false
var _creep_alert_timer: float = 0.0
var hit_stop_timer: float = 0.0

# 인벤토리 & 장비 (4슬롯: hands, head, body, beard) & 프로토타입
var inventory: Dictionary = {} # item_id -> count (단순화하되 15종 슬롯 한도 검사)
var food_freshness: Dictionary = {} # item_id -> 0.0..1.0
var equip_hands: String = ""
var equip_head: Dictionary = {} # { id, absorption, durability, max_durability, planar_defense }
var equip_body: Dictionary = {}
var learned_recipes: Dictionary = {}

# 월드 엔티티 (자원, 구조물, 생물, 농작물)
var resources: Array = [] # { id, kind, pos: Vector2, hp, max_hp, respawn_timer }
var structures: Array = [] # { id, kind, pos: Vector2, fuel, max_fuel, cook_timer, cook_result }
var creatures: Array = [] # { id, kind, pos: Vector2, hp, max_hp, damage, planar_damage, player_dmg_pct, attack_period, cd, speed, range, planar_entity, boss, aggro }
var farm_plots: Array = [] # { id, pos: Vector2, crop, stage, timer, stress_points, hydrated, fertilized, tended, oversized, harvestable }
var event_log: Array = []

var _next_uid: int = 1
var _hunger_accum: float = 0.0
var _perish_accum: float = 0.0
var _hound_timer: float = 240.0
var _total_elapsed: float = 0.0


func init_world(database: DSTDatabase, seed_value: int = 20261126, char_id: String = "wilson") -> void:
	db = database
	rng.seed = seed_value
	_next_uid = 1
	day = 1
	season_index = 0
	day_in_season = 1
	time_in_day = 25.0
	phase = "day"
	is_raining = false
	rain_timer = 140.0
	time_scale = 1.0
	_total_elapsed = 0.0
	_hunger_accum = 0.0
	_perish_accum = 0.0
	_hound_timer = 320.0
	event_log.clear()
	health_penalty = 0.0
	is_ghost = false
	world_reset_countdown = -1.0

	select_character(char_id)
	player_pos = Vector2.ZERO
	player_vel = Vector2.ZERO
	temperature = float(db.data["survival"]["starting_temp"])
	moisture = 0.0
	is_wet = false
	is_ghost = false
	world_reset_countdown = -1.0
	dark_exposure_timer = 0.0
	sanity_mode = 0
	is_sane = true
	player_hit_flash = 0.0
	freeze_timer = 0.0
	boss_telegraphs.clear()
	coop_ally_active = false
	coop_ally_pos = Vector2(-2.5, 1.5)
	_coop_ally_cd = 0.0
	_coop_ally_revive_timer = 0.0
	boat_active = false
	boat_pos = Vector2(18.0, -14.0)
	boat_hp = float(db.data["boat"]["health"])
	boat_masts = 0
	on_boat = false
	riding_beefalo = false
	heatrock_temp = 35.0
	heatrock_range = 3
	chester_pos = Vector2(-1.8, -1.6)
	krampus_state = {"actions": 0, "threshold": 32, "timetodecay": 60.0}
	tool_durability.clear()
	woodie_were = {"current": 0.0, "weremode": "none"}
	wortox_souls = 4
	wanda_age_state = {"age": 38.0, "year_timer": 0.0, "damage_remaining": 0.0, "damage_per_second": 0.0}
	wormwood_bloom = {"level": 0, "timer": 480.0, "is_blooming": false, "fertilizer": 0.0}
	glommer_pos = Vector2(1.9, -1.5)
	antlion_rage_sec = 2016.0
	honey_slow_timer = 0.0
	abigail_pos = Vector2(2.0, 2.0)
	_abigail_pulse_timer = 0.0
	_wx_shock_timer = 0.0
	insight_points = 3
	unlocked_skills.clear()
	floating_events.clear()
	camera_shakes.clear()
	on_ground_creep = false
	_creep_alert_timer = 0.0
	hit_stop_timer = 0.0
	shard = "master"
	nightmare_phase = "calm"
	nightmare_timer = 120.0
	_master_state.clear()
	_caves_state.clear()
	click_target.clear()

	inventory = {
		"twigs": 4,
		"flint": 4,
		"cutgrass": 6,
		"log": 4,
		"berries": 4,
		"carrot": 2,
		"meat": 2,
		"egg": 2,
		"honey": 2,
		"dragonfruit": 1,
		"fish": 1,
		"rocks": 4,
		"goldnugget": 2,
		"pigskin": 1,
		"purebrilliance": 2,
		"thulecite": 2,
		"nightmarefuel": 2,
		"horrorfuel": 2,
		"lightbulb": 1,
		"beefalowool": 2,
		"trinket_4": 1,
		"chester_eyebone": 1,
		"bluegem": 1,
		"redgem": 1,
		"purplegem": 1,
		"honeycomb": 1,
		"gears": 1,
		"saltrock": 3,
	}
	food_freshness = {
		"berries": 1.0,
		"carrot": 1.0,
		"meat": 1.0,
		"egg": 1.0,
		"honey": 1.0,
		"dragonfruit": 1.0,
		"fish": 1.0,
	}
	equip_hands = ""
	equip_head = {}
	equip_body = {}
	learned_recipes.clear()

	resources.clear()
	structures.clear()
	creatures.clear()
	farm_plots.clear()

	_populate_world()
	_update_clock_and_moon()
	push_log("콘스탄트 세계에 도착했습니다. (Day 1, Autumn)")


func select_character(char_id: String) -> void:
	var chars: Dictionary = db.data.get("characters", {})
	if not chars.has(char_id):
		char_id = "wilson"
	character_id = char_id
	var c: Dictionary = chars[char_id]
	max_health = float(c["health"])
	health = min(health, get_max_health_with_penalty()) if health > 0.0 and not is_ghost else max_health
	if health <= 0.0 or not is_ghost:
		health = get_max_health_with_penalty()
	max_hunger = float(c["hunger"])
	hunger = max_hunger
	max_sanity = float(c["sanity"])
	sanity = max_sanity
	push_log("캐릭터 선택: %s (HP %.0f / HU %.0f / SA %.0f)" % [str(c["name"]), max_health, max_hunger, max_sanity])


func get_season_name() -> String:
	var order: Array = db.data["seasons"]["order"]
	return str(order[season_index % order.size()])


func get_season_segs() -> Dictionary:
	if db != null and db.logic != null and db.logic.loaded:
		return DSTLogicEngine.calc_interpolated_season_segs(
			season_index, day_in_season,
			db.data["seasons"]["order"], db.data["seasons"]["lengths"], db.data["seasons"]["clock_segs"]
		)
	return db.data["seasons"]["clock_segs"][get_season_name()]


func get_max_health_with_penalty() -> float:
	return max_health * (1.0 - health_penalty)


func is_insane() -> bool:
	return sanity_mode == 0 and not is_sane


func is_enlightened() -> bool:
	return sanity_mode == 1 and not is_sane


func get_biome_at(pos: Vector2) -> String:
	if shard == "caves":
		return "ruins" if pos.x > 6.0 else "cave"
	if pos.length() > 54.0:
		return "ocean"
	if pos.x > 26.0 and pos.y < -18.0:
		return "moon_island"
	if pos.x < -16.0 and pos.y < -10.0:
		return "rocky"
	if pos.x < -12.0 and pos.y > 12.0:
		return "forest"
	if pos.x > 14.0 and pos.y > 10.0:
		return "savanna"
	return "grass"


func toggle_shard() -> String:
	if is_ghost:
		return shard
	if on_boat:
		on_boat = false
	if shard == "master":
		_master_state = {
			"pos": player_pos,
			"resources": resources.duplicate(true),
			"structures": structures.duplicate(true),
			"creatures": creatures.duplicate(true),
			"farm_plots": farm_plots.duplicate(true),
		}
		shard = "caves"
		if _caves_state.is_empty():
			_populate_caves_shard()
			player_pos = Vector2(0.0, 2.0)
		else:
			player_pos = _caves_state["pos"]
			resources = _caves_state["resources"].duplicate(true)
			structures = _caves_state["structures"].duplicate(true)
			creatures = _caves_state["creatures"].duplicate(true)
			farm_plots = _caves_state["farm_plots"].duplicate(true)
		push_log("동굴/고대 유적(Caves Shard)으로 하강했습니다! (악몽 주기: %s)" % nightmare_phase.to_upper())
		push_floating(player_pos, "CAVES SHARD", Color(0.68, 0.52, 0.96))
	else:
		_caves_state = {
			"pos": player_pos,
			"resources": resources.duplicate(true),
			"structures": structures.duplicate(true),
			"creatures": creatures.duplicate(true),
			"farm_plots": farm_plots.duplicate(true),
		}
		shard = "master"
		player_pos = _master_state.get("pos", Vector2.ZERO)
		resources = _master_state.get("resources", []).duplicate(true)
		structures = _master_state.get("structures", []).duplicate(true)
		creatures = _master_state.get("creatures", []).duplicate(true)
		farm_plots = _master_state.get("farm_plots", []).duplicate(true)
		push_log("지상(Master Shard)으로 복귀했습니다!")
		push_floating(player_pos, "OVERWORLD", Color(0.78, 0.92, 0.55))
	return shard


func _populate_caves_shard() -> void:
	resources.clear()
	structures.clear()
	creatures.clear()
	farm_plots.clear()
	# 동굴 출구(싱크홀) & 고대 의사과학 기지(Tech Lv 3)
	structures.append({"id": _next_uid, "kind": "cave_entrance", "pos": Vector2(0.0, -4.0), "fuel": 0.0, "max_fuel": 0.0, "cook_timer": 0.0, "cook_result": ""}); _next_uid += 1
	structures.append({"id": _next_uid, "kind": "ancient_altar", "pos": Vector2(12.0, 0.0), "fuel": 0.0, "max_fuel": 0.0, "cook_timer": 0.0, "cook_result": ""}); _next_uid += 1
	# 동굴/유적 자원
	for i in range(14):
		var ang: float = float(i) * (TAU / 14.0) + 0.2
		var rad: float = 8.0 + float(i % 3) * 6.0
		resources.append({"id": _next_uid, "kind": "mushtree", "pos": Vector2(cos(ang), sin(ang)) * rad, "hp": 3, "max_hp": 3, "respawn_timer": 0.0}); _next_uid += 1
	for i in range(10):
		var ang: float = float(i) * (TAU / 10.0)
		resources.append({"id": _next_uid, "kind": "lightflower", "pos": Vector2(cos(ang), sin(ang)) * 7.5, "hp": 1, "max_hp": 1, "respawn_timer": 0.0}); _next_uid += 1
	for i in range(6):
		resources.append({"id": _next_uid, "kind": "boulder", "pos": Vector2(14.0 + float(i % 3) * 4.5, -6.0 + float(i / 3) * 11.0), "hp": 3, "max_hp": 3, "respawn_timer": 0.0}); _next_uid += 1
	spawn_creature("crawlinghorror", Vector2(15.0, 5.0))


func push_log(msg: String) -> void:
	event_log.append("[D%d %s] %s" % [day, phase.to_upper(), msg])
	if event_log.size() > 14:
		event_log.pop_front()


func push_floating(pos: Vector2, text: String, col: Color = Color(1.0, 0.95, 0.7)) -> void:
	floating_events.append({"pos": pos, "text": text, "color": col})
	if floating_events.size() > 32:
		floating_events.pop_front()


func get_wolfgang_form() -> String:
	if character_id != "wolfgang":
		return ""
	if hunger >= 150.0:
		return "MIGHTY"
	elif hunger < 70.0:
		return "WIMPY"
	return "NORMAL"


func get_effective_damage_mult() -> float:
	var base_mult: float = float(db.data["characters"][character_id]["damage_mult"])
	if character_id == "wolfgang":
		var f: String = get_wolfgang_form()
		base_mult = 2.0 if (f == "MIGHTY" or char_buff_timer > 0.0) else (0.75 if f == "WIMPY" else 1.0)
	elif character_id == "wathgrithr" and char_buff_timer > 0.0:
		base_mult *= 1.25
	elif character_id == "woodie" and str(woodie_were.get("weremode", "none")) != "none":
		base_mult = 1.45
	elif character_id == "wanda" and float(wanda_age_state.get("age", 38.0)) >= 60.0:
		base_mult *= 1.35
	if unlocked_skills.has("combat_mastery"):
		base_mult *= 1.20
	return base_mult


func activate_character_skill() -> Dictionary:
	if is_ghost:
		push_log("유령 상태에서는 고유 능력을 사용할 수 없습니다.")
		return {"ok": false, "kind": "ghost"}
	if char_skill_cd > 0.0:
		push_log("고유 능력 재사용 대기 중 (%.1f초)" % char_skill_cd)
		return {"ok": false, "kind": "cooldown"}

	char_skill_cd = 6.0
	match character_id:
		"wilson":
			if int(inventory.get("rocks", 0)) >= 3:
				consume_item("rocks", 3)
				add_item("goldnugget", 1)
				delta_sanity(8.0)
				push_log("윌슨 연금술 발동: 돌 ×3 → 금괴 ×1 변환!")
			else:
				add_item("twigs", 2)
				add_item("flint", 1)
				delta_sanity(6.0)
				push_log("윌슨 과학 통찰 발동: 잔가지 ×2 · 부싯돌 ×1 합성!")
			push_floating(player_pos, "연금술 변환!", Color(1.0, 0.88, 0.32))
			return {"ok": true, "kind": "alchemy"}
		"willow":
			temperature = clamp(temperature + 16.0, 10.0, 62.0)
			moisture = max(0.0, moisture - 25.0)
			if moisture <= 15.0:
				is_wet = false
			var hits: int = 0
			for ci in range(creatures.size() - 1, -1, -1):
				var cr: Dictionary = creatures[ci]
				if player_pos.distance_to(cr["pos"]) <= 6.8:
					cr["hp"] = float(cr["hp"]) - 65.0
					cr["hit_flash"] = 0.25
					hits += 1
					push_floating(cr["pos"], "🔥 화염 -65", Color(1.0, 0.45, 0.16))
					if float(cr["hp"]) <= 0.0:
						_handle_creature_death(ci)
			push_log("윌로우 화염 방출! (체온 회복 · 건조 · 적 %d체 소각)" % hits)
			push_floating(player_pos, "🔥 베르니 화염!", Color(1.0, 0.52, 0.18))
			return {"ok": true, "kind": "fire", "hits": hits}
		"wolfgang":
			char_buff_timer = 15.0
			delta_sanity(10.0)
			push_log("볼프강 거인 근육 포효! 15초간 MIGHTY(공격력 2.0×) 강제 각성!")
			push_floating(player_pos, "💪 MIGHTY 2.0×!", Color(1.0, 0.78, 0.28))
			return {"ok": true, "kind": "mighty"}
		"wendy":
			var el: Dictionary = db.logic.eval_ghostly_elixir("ghostlyelixir_attack", 15.0) if (db != null and db.logic != null and db.logic.loaded) else {"duration": 15.0}
			char_buff_timer = float(el.get("duration", 15.0))
			apply_health_delta(20.0, "elixir")
			var ahits: int = 0
			for ci in range(creatures.size() - 1, -1, -1):
				var cr: Dictionary = creatures[ci]
				if abigail_pos.distance_to(cr["pos"]) <= 7.2 or player_pos.distance_to(cr["pos"]) <= 6.5:
					cr["hp"] = float(cr["hp"]) - 55.0
					cr["hit_flash"] = 0.25
					ahits += 1
					push_floating(cr["pos"], "영혼 폭발 -55⚡", Color(0.96, 0.68, 0.94))
					if float(cr["hp"]) <= 0.0:
						_handle_creature_death(ci)
			push_log("웬디 망자의 비약 발동! (HP +20 · 아비게일 영혼 폭발 %d체)" % ahits)
			push_floating(player_pos, "👻 망자의 비약!", Color(0.95, 0.72, 0.96))
			return {"ok": true, "kind": "lunar", "hits": ahits}
		"wathgrithr":
			char_buff_timer = 15.0
			apply_health_delta(20.0, "battlesong")
			delta_sanity(15.0)
			push_log("위그프리드 전사의 투쟁가 발동! (HP +20 · SA +15 · 15초 공격력 +25%)")
			push_floating(player_pos, "🎵 전사의 투쟁가!", Color(1.0, 0.62, 0.36))
			return {"ok": true, "kind": "song"}
		"wx78":
			char_buff_timer = 15.0
			var zhits: int = 0
			for ci in range(creatures.size() - 1, -1, -1):
				var cr: Dictionary = creatures[ci]
				if player_pos.distance_to(cr["pos"]) <= 7.0:
					cr["hp"] = float(cr["hp"]) - 60.0
					cr["hit_flash"] = 0.25
					zhits += 1
					push_floating(cr["pos"], "⚡ 과충전 -60", Color(0.52, 0.94, 1.0))
					if float(cr["hp"]) <= 0.0:
						_handle_creature_death(ci)
			push_log("WX-78 과충전 낙뢰 회로 가동! (15초 가속 · 전격 %d체 타격)" % zhits)
			push_floating(player_pos, "⚡ 시스템 과충전!", Color(0.55, 0.96, 1.0))
			return {"ok": true, "kind": "shock", "hits": zhits}
		"woodie":
			if str(woodie_were.get("weremode", "none")) == "none":
				woodie_were = {"current": 100.0, "weremode": "werebeaver"}
				push_log("우디 비버인간(Werebeaver) 변신! (이속 6.6 · 벌목 1타 · 근접 강화)")
				push_floating(player_pos, "🦫 비버인간 변신!", Color(0.92, 0.62, 0.34))
			else:
				woodie_were = {"current": 0.0, "weremode": "none"}
				push_log("우디 인간 형태 복귀!")
				push_floating(player_pos, "인간 복귀", Color(0.88, 0.85, 0.78))
			return {"ok": true, "kind": "mighty"}
		"waxwell":
			var bud: Dictionary = DSTLogicEngine.calc_maxwell_puppet_budget(max_sanity, 1, 1, 0)
			coop_ally_active = true
			coop_ally_pos = player_pos + Vector2(2.2, 1.2)
			var mhits: int = 0
			for ci in range(creatures.size() - 1, -1, -1):
				var cr: Dictionary = creatures[ci]
				if player_pos.distance_to(cr["pos"]) <= 7.0:
					cr["hp"] = float(cr["hp"]) - 75.0
					cr["hit_flash"] = 0.25
					mhits += 1
					push_floating(cr["pos"], "그림자 참격 -75", Color(0.76, 0.36, 0.98))
					if float(cr["hp"]) <= 0.0:
						_handle_creature_death(ci)
			push_log("맥스웰 코덱스 움브라 발동! 그림자 결투사 소환 & 참격 %d체 (예산 %.0f%%)" % [mhits, float(bud.get("effective_penalty", 0.3)) * 100.0])
			push_floating(player_pos, "🌑 코덱스 움브라!", Color(0.78, 0.42, 0.98))
			return {"ok": true, "kind": "lunar", "hits": mhits}
		"wickerbottom":
			var bk: Dictionary = db.logic.can_read_book("book_tentacles", "wickerbottom", sanity) if (db != null and db.logic != null and db.logic.loaded) else {"ok": true, "read_sanity": -33.0}
			delta_sanity(max(-25.0, float(bk.get("read_sanity", -25.0))))
			for fp in farm_plots:
				fp["stage"] = 4
				fp["harvestable"] = true
				fp["oversized"] = true
			var thits: int = 0
			for ci in range(creatures.size() - 1, -1, -1):
				var cr: Dictionary = creatures[ci]
				if player_pos.distance_to(cr["pos"]) <= 7.8:
					cr["hp"] = float(cr["hp"]) - 80.0
					cr["hit_flash"] = 0.25
					thits += 1
					push_floating(cr["pos"], "촉수 마법서 -80", Color(0.68, 0.88, 0.55))
					if float(cr["hp"]) <= 0.0:
						_handle_creature_death(ci)
			push_log("위커바텀 마법서 낭독! (주변 작물 즉시 만개 · 적 %d체 촉수 강타)" % thits)
			push_floating(player_pos, "📖 마법서 발동!", Color(0.75, 0.94, 0.65))
			return {"ok": true, "kind": "alchemy", "hits": thits}
		"webber":
			apply_health_delta(20.0, "spider_call")
			var sp_allies: int = 0
			for cr in creatures:
				if str(cr["kind"]) == "spider":
					cr["hp"] = float(cr["max_hp"])
					cr["aggro"] = false
					sp_allies += 1
			if sp_allies == 0:
				var ns: Dictionary = spawn_creature("spider", player_pos + Vector2(2.0, 1.0))
				ns["aggro"] = false
				sp_allies = 1
			push_log("웨버 거미 무리 소집! (HP +20 · 아군 거미 %d마리 결집)" % sp_allies)
			push_floating(player_pos, "🕷️ 거미 군단!", Color(0.75, 0.72, 0.88))
			return {"ok": true, "kind": "alchemy", "spiders": sp_allies}
		"winona":
			for s in structures:
				if str(s["kind"]) == "campfire":
					s["fuel"] = float(s["max_fuel"])
			var chits: int = 0
			for ci in range(creatures.size() - 1, -1, -1):
				var cr: Dictionary = creatures[ci]
				if player_pos.distance_to(cr["pos"]) <= 9.0:
					cr["hp"] = float(cr["hp"]) - 75.0
					cr["hit_flash"] = 0.25
					chits += 1
					push_floating(cr["pos"], "💥 투석기 포격 -75", Color(1.0, 0.74, 0.28))
					if float(cr["hp"]) <= 0.0:
						_handle_creature_death(ci)
			push_log("위노나 투석기 일제 포격! (반경 9m 적 %d체 폭격 · 거점 화로 완충)" % chits)
			push_floating(player_pos, "⚙️ 투석기 일제사격!", Color(1.0, 0.78, 0.30))
			return {"ok": true, "kind": "fire", "hits": chits}
		"wes":
			var bhits: int = 0
			for ci in range(creatures.size() - 1, -1, -1):
				var cr: Dictionary = creatures[ci]
				if player_pos.distance_to(cr["pos"]) <= 7.5:
					cr["hp"] = float(cr["hp"]) - 65.0
					cr["sleep_timer"] = 4.0
					cr["aggro"] = false
					bhits += 1
					push_floating(cr["pos"], "🎈 풍선 폭발 -65", Color(1.0, 0.48, 0.72))
					if float(cr["hp"]) <= 0.0:
						_handle_creature_death(ci)
			delta_sanity(15.0)
			push_log("웨스 마임 풍선 연쇄 폭발! (적 %d체 기절·폭파 · 정신력 +15)" % bhits)
			push_floating(player_pos, "🎈 마임 풍선쇼!", Color(1.0, 0.56, 0.78))
			return {"ok": true, "kind": "song", "hits": bhits}
	return {"ok": false, "kind": "none"}


func get_boat_speed() -> float:
	if boat_masts <= 0:
		return 4.2 # 노 젓기 기본 속도
	var mvels: Array = []
	for _i in range(boat_masts):
		mvels.append(2.0)
	var b: Dictionary = db.data["boat"]
	var raw_v: float = DSTDatabase.calc_boat_max_velocity(mvels, float(b["max_velocity"]), float(b["max_allowed_velocity"]))
	return 4.2 + raw_v * 1.45


func toggle_boat() -> bool:
	if is_ghost or not boat_active:
		return false
	if on_boat:
		if player_pos.length() > 53.5:
			push_log("바다 한가운데서는 하선할 수 없습니다! 해안으로 접근하세요.")
			return false
		on_boat = false
		push_log("보트에서 하선했습니다.")
		return true
	if player_pos.distance_to(boat_pos) <= 5.5:
		on_boat = true
		player_pos = boat_pos
		push_log("보트 승선! (돛 %d개 · 항해 속도 %.1f)" % [boat_masts, get_boat_speed()])
		push_floating(player_pos, "SAIL!", Color(0.55, 0.88, 1.0))
		return true
	push_log("보트가 너무 멀리 있습니다 (거리 %.1fm)." % player_pos.distance_to(boat_pos))
	return false


func unlock_skill(skill_id: String) -> bool:
	if unlocked_skills.has(skill_id):
		return false
	for sk in db.data.get("skills", []):
		if str(sk["id"]) == skill_id:
			var cost: int = int(sk.get("cost", 1))
			if insight_points < cost:
				push_log("인사이트 포인트가 부족합니다 (필요 %d / 보유 %d)." % [cost, insight_points])
				return false
			insight_points -= cost
			unlocked_skills[skill_id] = true
			push_log("스킬 해금: %s (%s)" % [str(sk["name"]), str(sk["desc"])])
			push_floating(player_pos, "+SKILL: %s" % str(sk["name"]), Color(0.98, 0.85, 0.35))
			return true
	return false


func transmute_rocks_to_gold() -> bool:
	if not (unlocked_skills.has("alchemy_transmute") or character_id == "wilson"):
		push_log("연금술 변환 스킬 또는 윌슨 캐릭터가 필요합니다.")
		return false
	if not consume_item("rocks", 3):
		push_log("돌이 3개 이상 필요합니다.")
		return false
	add_item("goldnugget", 1)
	push_log("연금술 변환 성공: 돌 ×3 → 금덩이 ×1")
	push_floating(player_pos, "+1 GOLD", Color(1.0, 0.86, 0.24))
	return true


func get_active_boss() -> Dictionary:
	for c in creatures:
		if bool(c.get("boss", false)) and (bool(c.get("aggro", false)) or not bool(c.get("neutral", false))):
			return c
	return {}


func toggle_coop_ally() -> bool:
	coop_ally_active = not coop_ally_active
	if coop_ally_active:
		coop_ally_pos = player_pos + Vector2(-2.6, 1.4)
		push_log("협동 동료 참전: 위그프리드 (공동 전투 · 유령 시 고백 심장 자동 부활)")
		push_floating(coop_ally_pos, "CO-OP JOIN!", Color(0.50, 0.96, 0.55))
	else:
		push_log("협동 동료가 캠프로 복귀했습니다.")
	return coop_ally_active


func _populate_world() -> void:
	# 초기 모닥불 자리 근처의 자원 배치
	var kinds: Array = [
		{"kind": "evergreen", "count": 26, "hp": 3, "min_r": 7.0, "max_r": 46.0},
		{"kind": "boulder", "count": 18, "hp": 3, "min_r": 8.0, "max_r": 46.0},
		{"kind": "sapling", "count": 20, "hp": 1, "min_r": 5.0, "max_r": 42.0},
		{"kind": "grass_tuft", "count": 22, "hp": 1, "min_r": 5.0, "max_r": 42.0},
		{"kind": "berrybush", "count": 14, "hp": 1, "min_r": 6.0, "max_r": 40.0},
		{"kind": "lunar_crystal", "count": 6, "hp": 4, "min_r": 32.0, "max_r": 48.0},
		{"kind": "spiderden", "count": 3, "hp": 5, "min_r": 18.0, "max_r": 36.0},
		{"kind": "beehive", "count": 4, "hp": 3, "min_r": 12.0, "max_r": 34.0},
	]
	for spec in kinds:
		for i in range(int(spec["count"])):
			var pos: Vector2
			if str(spec["kind"]) == "lunar_crystal":
				pos = Vector2(rng.randf_range(28.0, 44.0), rng.randf_range(-38.0, -20.0))
			else:
				var ang: float = rng.randf_range(0.0, TAU)
				var rad: float = rng.randf_range(float(spec["min_r"]), float(spec["max_r"]))
				pos = Vector2(cos(ang), sin(ang)) * rad
			resources.append({
				"id": _next_uid,
				"kind": str(spec["kind"]),
				"pos": pos,
				"hp": int(spec["hp"]),
				"max_hp": int(spec["hp"]),
				"respawn_timer": 0.0,
			})
			_next_uid += 1

	# 지상 동굴 입구(싱크홀) & 숲 돼지왕(Pig King) 배치
	structures.append({
		"id": _next_uid, "kind": "cave_entrance", "pos": Vector2(-9.0, -7.0),
		"fuel": 0.0, "max_fuel": 0.0, "cook_timer": 0.0, "cook_result": "",
	})
	_next_uid += 1
	structures.append({
		"id": _next_uid, "kind": "pigking", "pos": Vector2(-20.0, 18.0),
		"fuel": 0.0, "max_fuel": 0.0, "cook_timer": 0.0, "cook_result": "",
	})
	_next_uid += 1
	structures.append({
		"id": _next_uid, "kind": "resurrectionstone", "pos": Vector2(12.0, -14.0),
		"fuel": 0.0, "max_fuel": 0.0, "cook_timer": 0.0, "cook_result": "", "used": false,
	})
	_next_uid += 1
	structures.append({
		"id": _next_uid, "kind": "pighouse", "pos": Vector2(-15.0, 20.5),
		"fuel": 0.0, "max_fuel": 0.0, "cook_timer": 0.0, "cook_result": "",
	})
	_next_uid += 1
	structures.append({
		"id": _next_uid, "kind": "statueglommer", "pos": Vector2(-23.0, 12.0),
		"fuel": 0.0, "max_fuel": 0.0, "cook_timer": 0.0, "cook_result": "", "flower_picked": false,
	})
	_next_uid += 1
	structures.append({
		"id": _next_uid, "kind": "mermhouse", "pos": Vector2(-29.0, 23.0),
		"fuel": 0.0, "max_fuel": 0.0, "cook_timer": 0.0, "cook_result": "",
	})
	_next_uid += 1

	# 초기 거미 4마리 + 사바나 비팔로 무리 3마리 + 숲 돼지인간 2마리 + 키다리새/코알라판트/맥터스크/개구리/나이트/촉수/어인/개미사자 배치
	for i in range(4):
		var ang: float = float(i) * (TAU / 4.0) + 0.5
		spawn_creature("spider", Vector2(cos(ang), sin(ang)) * 22.0)
	for bi in range(3):
		var bf: Dictionary = spawn_creature("beefalo", Vector2(21.0 + float(bi) * 3.2, 16.0 + float(bi % 2) * 2.6))
		bf["obedience"] = 0.0
		bf["domestication"] = 0.0
	for pi in range(2):
		spawn_creature("pigman", Vector2(-17.0 - float(pi) * 3.5, 16.0 + float(pi) * 2.5))
	spawn_creature("tallbird", Vector2(-24.0, -16.0))
	spawn_creature("tallbird", Vector2(-28.0, -21.0))
	spawn_creature("koalefant", Vector2(11.0, 12.0))
	spawn_creature("walrus", Vector2(-26.0, 8.0))
	spawn_creature("frog", Vector2(9.0, -10.0))
	spawn_creature("frog", Vector2(12.0, -9.0))
	spawn_creature("knight", Vector2(-19.0, -19.0))
	spawn_creature("tentacle", Vector2(-28.0, 18.0))
	spawn_creature("tentacle", Vector2(-31.0, 21.0))
	spawn_creature("merm", Vector2(-27.0, 22.0))
	var ant: Dictionary = spawn_creature("antlion", Vector2(-32.0, -6.0))
	ant["aggro"] = false


func spawn_creature(kind: String, pos: Vector2) -> Dictionary:
	var cdefs: Dictionary = db.data.get("creatures", {})
	if not cdefs.has(kind):
		return {}
	var d: Dictionary = cdefs[kind]
	var sg: Dictionary = db.logic.get_stategraph_timing(kind) if db.logic.loaded else {}
	var ent: Dictionary = {
		"id": _next_uid,
		"kind": kind,
		"name": str(d["name"]),
		"pos": pos,
		"hp": float(d["health"]),
		"max_hp": float(d["health"]),
		"damage": float(d["damage"]),
		"planar_damage": float(d.get("planar_damage", 0.0)),
		"player_dmg_pct": float(d.get("player_dmg_pct", 1.0)),
		"attack_period": float(d["attack_period"]),
		"cd": 0.6,
		"windup_sec": float(sg.get("attack_windup_sec", 0.4)),
		"windup_timer": -1.0,
		"speed": float(d["speed"]),
		"range": float(d["range"]),
		"planar_entity": bool(d.get("planar_entity", false)),
		"alignment": str(d.get("alignment", "")),
		"boss": bool(d.get("boss", false)),
		"neutral": bool(d.get("neutral", false)),
		"home_pos": pos,
		"loot": d.get("loot", {}),
		"aggro": bool(d.get("boss", false)) and not bool(d.get("neutral", false)),
		"hit_flash": 0.0,
		"shield_timer": 0.0,
		"special_cd": 3.5 if bool(d.get("boss", false)) else 999.0,
	}
	_next_uid += 1
	creatures.append(ent)
	if ent["boss"]:
		push_log("거대 보스 출현: %s (HP %.0f)" % [str(ent["name"]), float(ent["max_hp"])])
	return ent


func step(dt: float, move_input: Vector2 = Vector2.ZERO) -> void:
	var sim_dt: float = dt * time_scale
	_total_elapsed += sim_dt
	attack_cooldown = max(0.0, attack_cooldown - sim_dt)
	attack_anim_timer = max(0.0, attack_anim_timer - dt)
	player_hit_flash = max(0.0, player_hit_flash - dt)
	freeze_timer = max(0.0, freeze_timer - sim_dt)
	honey_slow_timer = max(0.0, honey_slow_timer - sim_dt)
	char_skill_cd = max(0.0, char_skill_cd - sim_dt)
	char_buff_timer = max(0.0, char_buff_timer - sim_dt)

	# 1. 시계 / 달 / 계절 / 동굴 악몽 주기 진행
	var total_day: float = float(db.data["clock"]["total_day_time"])
	time_in_day += sim_dt
	while time_in_day >= total_day:
		time_in_day -= total_day
		_advance_day()
	_update_clock_and_moon()
	_update_nightmare_cycle(sim_dt)

	# 2. 이동 및 경계 (보트 승선 시 바다 항해 허용, WX-78 바이오 회로 이속 +15%, 우디 비버인간 변신)
	if character_id == "woodie":
		woodie_were = DSTLogicEngine.step_woodie_wereness(woodie_were, sim_dt, move_input.length_squared() > 0.01 or attack_anim_timer > 0.0, phase == "night" and moon_phase == "full")
	var move_speed: float = 6.0 # WILSON_RUN_SPEED = 6
	if on_boat:
		move_speed = get_boat_speed()
	elif riding_beefalo:
		move_speed = 8.4 # 비팔로 기승 질주 속도
	elif character_id == "woodie" and str(woodie_were.get("weremode", "none")) != "none":
		move_speed = float(woodie_were.get("run_speed", 6.6))
	else:
		if character_id == "wx78":
			move_speed *= (1.32 if char_buff_timer > 0.0 else 1.15)
		if equip_hands == "cane" or equip_hands == "orangestaff":
			move_speed *= 1.25
		if not equip_body.is_empty():
			var adef: Dictionary = db.data["armors"].get(str(equip_body.get("id", "")), {})
			move_speed *= float(adef.get("speed_mult", 1.0))
		if honey_slow_timer > 0.0:
			move_speed *= 0.55
		if get_season_name() == "summer" and player_pos.x < -22.0 and shard == "master":
			var st_ev: Dictionary = DSTLogicEngine.calc_storm_speed_mult(0.85, str(equip_head.get("id", "")) == "deserthat")
			move_speed *= float(st_ev.get("speed_mult", 1.0))
	# REA GroundCreep.cpp: 거미줄 지면 위 이동 속도 40% 둔화 (웨버 면역) + 거미집 경보
	var creep_cfg: Dictionary = db.get_rea_ground_creep_cfg() if db != null else {"player_speed_mult": 0.60, "immune_characters": ["webber"], "alert_interval_sec": 3.5}
	on_ground_creep = (not on_boat) and (not is_ghost) and is_on_ground_creep(player_pos)
	if on_ground_creep:
		var immune_list: Array = creep_cfg.get("immune_characters", ["webber"])
		if not immune_list.has(character_id):
			move_speed *= float(creep_cfg.get("player_speed_mult", 0.60))
			_creep_alert_timer += sim_dt
			if _creep_alert_timer >= float(creep_cfg.get("alert_interval_sec", 3.5)):
				_creep_alert_timer = 0.0
				for cr in creatures:
					if str(cr.get("kind", "")) == "spider" and player_pos.distance_to(cr["pos"]) <= 12.0:
						cr["aggro"] = true
				push_log("거미줄 크립 감지(GroundCreep)! 주변 거미가 반응합니다.")
	else:
		_creep_alert_timer = 0.0
	if is_ghost:
		move_speed = 7.5
	var max_radius: float = 68.0 if on_boat else 53.0
	if freeze_timer > 0.0 and not is_ghost:
		player_vel = Vector2.ZERO
	elif move_input.length_squared() > 0.001:
		var dir: Vector2 = move_input.normalized()
		player_facing = dir
		var next_pos: Vector2 = player_pos + dir * move_speed * sim_dt
		if next_pos.length() <= max_radius:
			player_pos = next_pos
		if not on_boat and not is_ghost:
			resolve_capsule_collisions()
		if on_boat:
			boat_pos = player_pos
		elif riding_beefalo:
			for bc in creatures:
				if str(bc.get("kind", "")) == "beefalo" and float(bc.get("obedience", 0.0)) >= 0.5:
					bc["pos"] = player_pos - dir * 0.25
					bc["home_pos"] = bc["pos"]
					break
		player_vel = dir * move_speed
	else:
		player_vel = Vector2.ZERO

	# 2b. 체스터 눈뼈(chester_eyebone) 동반 추종 & 악행 자연 감쇠
	if int(inventory.get("chester_eyebone", 0)) > 0 and not is_ghost:
		var ch_goal: Vector2 = player_pos - player_facing.normalized() * 2.1 + Vector2(-0.8, 0.9)
		if chester_pos.distance_to(ch_goal) > 0.25:
			chester_pos = chester_pos.lerp(ch_goal, clamp(dt * 4.6, 0.0, 1.0))
	if int(inventory.get("glommerflower", 0)) > 0 and not is_ghost:
		var gl_goal: Vector2 = player_pos + Vector2(1.9, -1.4)
		if glommer_pos.distance_to(gl_goal) > 0.25:
			glommer_pos = glommer_pos.lerp(gl_goal, clamp(dt * 4.2, 0.0, 1.0))
	if int(krampus_state.get("actions", 0)) > 0 and db != null and db.logic != null and db.logic.loaded:
		krampus_state = db.logic.step_krampus_naughtiness(krampus_state, "", day, sim_dt, rng)

	# 2c. 웬디 아비게일 동반 궤도 및 주변 광역 공격
	if character_id == "wendy" and not is_ghost:
		var orbit_ang: float = _total_elapsed * 1.4
		var target_ab: Vector2 = player_pos + Vector2(cos(orbit_ang), sin(orbit_ang)) * 2.4
		abigail_pos = abigail_pos.lerp(target_ab, clamp(dt * 4.0, 0.0, 1.0))
		_abigail_pulse_timer += sim_dt
		if _abigail_pulse_timer >= 1.5:
			_abigail_pulse_timer = 0.0
			for ci in range(creatures.size() - 1, -1, -1):
				var cr: Dictionary = creatures[ci]
				if abigail_pos.distance_to(cr["pos"]) <= 5.5:
					var ab_dmg: float = 20.0 if phase != "day" else 12.0
					cr["hp"] = float(cr["hp"]) - ab_dmg
					cr["hit_flash"] = 0.2
					push_floating(cr["pos"], "아비게일 -%.0f" % ab_dmg, Color(0.95, 0.62, 0.85))
					if float(cr["hp"]) <= 0.0:
						_handle_creature_death(ci)

	# 3. 달섬 진입 시 달 계몽(LUNACY) 모드 자동 전환
	var biome: String = get_biome_at(player_pos)
	set_sanity_mode(1 if biome == "moon_island" else 0)

	# 4. 구조물 연료 / 조리 업데이트
	var near_fire_power: float = _update_structures(sim_dt)

	# 5. 유령 상태 vs 생존 상태 업데이트
	if is_ghost:
		if world_reset_countdown > 0.0:
			world_reset_countdown -= sim_dt
			if world_reset_countdown <= 0.0:
				push_log("전원 사망 120초 경과 — 세계가 초기화됩니다!")
				world_reset_countdown = 0.0
	else:
		_update_environment_and_stats(sim_dt, near_fire_power)

	# 6. 자원 재생, 부패, 농사, 생물 AI, 보스 특수 텔레그래프, 협동 동료 AI
	_update_resources_and_farms(sim_dt)
	_update_perishables(sim_dt)
	_update_creatures(sim_dt)
	_update_boss_telegraphs(sim_dt)
	_update_coop_ally(sim_dt)


func _advance_day() -> void:
	day += 1
	day_in_season += 1
	if day % 3 == 0 and insight_points < 15:
		insight_points += 1
		push_log("생존 인사이트 포인트 +1 획득! (보유 %d)" % insight_points)
	var sname: String = get_season_name()
	var slen: int = int(db.data["seasons"]["lengths"][sname])
	if day_in_season > slen:
		day_in_season = 1
		season_index = (season_index + 1) % 4
		push_log("계절 전환: %s 시작! (Day %d)" % [get_season_name().to_upper(), day])
	# 겨울 10일차 밤: 외눈사슴 자연 출현 (활성 보스 없을 때)
	if get_season_name() == "winter" and day_in_season == 10 and get_active_boss().is_empty() and not is_ghost:
		spawn_creature("deerclops", player_pos + Vector2(18.0, 0.0))
	var mcycle_d: Array = db.data["clock"]["moon_phase_cycle"]
	if str(mcycle_d[(day - 1) % mcycle_d.size()]) == "full":
		for st in structures:
			if str(st["kind"]) == "statueglommer":
				st["flower_picked"] = false


func _update_clock_and_moon() -> void:
	var seg_time: float = float(db.data["clock"]["seg_time"])
	var segs: Dictionary = get_season_segs()
	var day_end: float = float(segs["day"]) * seg_time
	var dusk_end: float = day_end + float(segs["dusk"]) * seg_time
	var old_phase: String = phase
	if time_in_day < day_end:
		phase = "day"
	elif time_in_day < dusk_end:
		phase = "dusk"
	else:
		phase = "night"
	if old_phase != phase:
		push_log("시간대 전환: %s" % phase.to_upper())

	var mcycle: Array = db.data["clock"]["moon_phase_cycle"]
	moon_phase = str(mcycle[(day - 1) % mcycle.size()])

	var sname: String = get_season_name()
	var base_t: float = float(db.data["seasons"]["base_temp"][sname])
	var phase_t: float = float(db.data["seasons"]["phase_temp"][phase])
	world_temperature = clamp(base_t + phase_t + sin(_total_elapsed * 0.025) * 4.0, -25.0, 95.0)


func _update_nightmare_cycle(dt: float) -> void:
	var nc: Dictionary = db.data.get("nightmare_cycle", {})
	var order: Array = nc.get("order", ["calm", "warn", "wild", "dawn"])
	var durs: Dictionary = nc.get("durations", {"calm": 120.0, "warn": 30.0, "wild": 90.0, "dawn": 30.0})
	nightmare_timer -= dt
	if nightmare_timer <= 0.0:
		var idx: int = (order.find(nightmare_phase) + 1) % order.size()
		nightmare_phase = str(order[idx])
		nightmare_timer = float(durs.get(nightmare_phase, 60.0))
		if shard == "caves":
			push_log("동굴 악몽 주기 전환: %s" % nightmare_phase.to_upper())
			if nightmare_phase == "wild" and creatures.size() < 4 and not is_ghost:
				var tb: Dictionary = spawn_creature("terrorbeak", player_pos + Vector2(11.0, 0.0))
				tb["aggro"] = true
				push_log("악몽 절정(WILD): 공포부리(Terrorbeak)가 균열에서 출현했습니다!")


func set_sanity_mode(mode: int) -> void:
	if sanity_mode == mode:
		return
	sanity_mode = mode
	_evaluate_sanity_thresholds()
	push_log("정신력 모드 전환: %s" % ("달 계몽(LUNACY)" if mode == 1 else "광기(INSANITY)"))


func delta_sanity(amount: float) -> void:
	sanity = clamp(sanity + amount, 0.0, max_sanity)
	_evaluate_sanity_thresholds()


func _evaluate_sanity_thresholds() -> void:
	var pct: float = sanity / max(1.0, max_sanity)
	var surv: Dictionary = db.data["survival"]
	if sanity_mode == 0: # SANITY_MODE_INSANITY
		if is_sane and pct <= float(surv["sanity_insane_enter"]):
			is_sane = false
			push_log("정신력 15% 이하 — 광기(Insane) 상태 진입!")
		elif not is_sane and pct >= float(surv["sanity_insane_exit"]):
			is_sane = true
			push_log("정신력 17.5% 이상 — 이성 회복!")
	else: # SANITY_MODE_LUNACY
		if is_sane and pct >= float(surv["sanity_lunacy_enter"]):
			is_sane = false
			push_log("계몽치 85% 이상 — 계몽(Enlightened) 상태 진입!")
		elif not is_sane and pct <= float(surv["sanity_lunacy_exit"]):
			is_sane = true
			push_log("계몽치 82.5% 이하 — 계몽 해제!")


func update_moisture(dt: float, rain_rate: float, heater_power: float) -> void:
	var surv: Dictionary = db.data["survival"]
	if rain_rate > 0.0:
		# moisture.lua:289 — 강우 중에는 건조율 0
		moisture = min(float(surv["moisture_max"]), moisture + rain_rate * 2.5 * dt)
	else:
		var dry_rate: float = 0.6 + heater_power * 2.2 + max(0.0, world_temperature / 35.0) * 0.5
		moisture = max(0.0, moisture - dry_rate * dt)

	if not is_wet and moisture >= float(surv["moisture_wet_threshold"]):
		is_wet = true
	elif is_wet and moisture <= float(surv["moisture_dry_threshold"]):
		is_wet = false


func _update_structures(dt: float) -> float:
	var heater_power: float = 0.0
	for s in structures:
		if str(s["kind"]) == "campfire":
			if float(s["fuel"]) > 0.0:
				var fb: Dictionary = DSTLogicEngine.step_fueled_burn(float(s["fuel"]), dt, is_raining, 1.0 if is_raining else 0.0)
				s["fuel"] = float(fb["fuel_sec"])
				var dist: float = player_pos.distance_to(s["pos"])
				if dist < 9.0:
					heater_power = max(heater_power, 1.0 - dist / 9.0)
		elif str(s["kind"]) == "cookpot" and float(s.get("cook_timer", 0.0)) > 0.0:
			s["cook_timer"] = max(0.0, float(s["cook_timer"]) - dt)
			if float(s["cook_timer"]) <= 0.0 and str(s.get("cook_result", "")) != "":
				var fid: String = str(s["cook_result"])
				add_item(fid, 1)
				food_freshness[fid] = 1.0
				push_log("요리 완성: %s" % fid)
				s["cook_result"] = ""
		elif str(s["kind"]) == "meatrack" and str(s.get("dry_item", "")) != "" and not bool(s.get("dry_done", false)):
			var dr_state: Dictionary = {"item_id": str(s["dry_item"]), "remaining_sec": float(s.get("dry_timer", 20.0))}
			var dr_next: Dictionary = db.logic.step_drying_rack(dr_state, dt * 18.0, is_raining) if (db != null and db.logic != null and db.logic.loaded) else {"remaining_sec": max(0.0, float(s.get("dry_timer", 20.0)) - (0.0 if is_raining else dt)), "done": float(s.get("dry_timer", 20.0)) <= dt, "product": "meat_dried"}
			s["dry_timer"] = float(dr_next.get("remaining_sec", 0.0))
			if bool(dr_next.get("done", false)):
				s["dry_done"] = true
				s["dry_product"] = str(dr_next.get("product", "meat_dried"))
				push_log("건조대 육포 완성: %s (Space/클릭 수확)" % str(s["dry_product"]))
				push_floating(s["pos"], "육포 완성!", Color(0.95, 0.76, 0.42))
		elif str(s["kind"]) == "beebox" and phase == "day" and get_season_name() != "winter":
			s["honey_timer"] = float(s.get("honey_timer", 0.0)) + dt
			if float(s["honey_timer"]) >= 30.0:
				s["honey_timer"] = 0.0
				var cur_h: int = int(s.get("honey_stored", 0))
				if cur_h < 6:
					s["honey_stored"] = cur_h + 1
		elif str(s["kind"]) == "firesuppressor":
			for fp in farm_plots:
				if fp["pos"].distance_to(s["pos"]) < 9.5:
					fp["hydrated"] = true
			if player_pos.distance_to(s["pos"]) < 8.5 and temperature > 55.0:
				temperature = max(35.0, temperature - 5.0 * dt)
		elif str(s["kind"]) == "eyeturret":
			s["atk_flash"] = max(0.0, float(s.get("atk_flash", 0.0)) - dt)
			s["turret_cd"] = max(0.0, float(s.get("turret_cd", 0.0)) - dt)
			if float(s["turret_cd"]) <= 0.0:
				var best_ci: int = -1
				var best_cd: float = 12.5
				for ci in range(creatures.size()):
					var cr: Dictionary = creatures[ci]
					if bool(cr.get("neutral", false)) and not bool(cr.get("aggro", false)):
						continue
					var d_t: float = s["pos"].distance_to(cr["pos"])
					if d_t < best_cd:
						best_cd = d_t
						best_ci = ci
				if best_ci != -1:
					s["turret_cd"] = 1.8
					s["atk_flash"] = 0.4
					var t_cr: Dictionary = creatures[best_ci]
					t_cr["hp"] = float(t_cr["hp"]) - 65.0
					t_cr["hit_flash"] = 0.22
					push_floating(t_cr["pos"], "👁 포탑 -65", Color(0.98, 0.86, 0.35))
					if float(t_cr["hp"]) <= 0.0:
						_handle_creature_death(best_ci)
	return heater_power


func _update_environment_and_stats(dt: float, fire_power: float) -> void:
	var surv: Dictionary = db.data["survival"]
	var cdef: Dictionary = db.data["characters"][character_id]

	# 비 전환
	rain_timer -= dt
	if rain_timer <= 0.0:
		var sname: String = get_season_name()
		is_raining = (sname == "spring" and rng.randf() < 0.55) or (rng.randf() < 0.15)
		rain_timer = rng.randf_range(60.0, 140.0)

	# 습기 업데이트 (눈우산 100% 방수 반영)
	var head_id: String = str(equip_head.get("id", ""))
	var has_eyebrella: bool = (head_id == "eyebrellahat")
	update_moisture(dt, 0.0 if has_eyebrella else (1.0 if is_raining else 0.0), fire_power)

	# 보온석(Thermal Stone) 5단계 상대온도 시뮬레이션 (components/heatrock.lua)
	var hr_bonus_temp: float = 0.0
	if int(inventory.get("heatrock", 0)) > 0:
		var hr_goal: float = max(world_temperature, 68.0) if fire_power > 0.15 else world_temperature
		heatrock_temp = move_toward(heatrock_temp, hr_goal, dt * (6.5 if fire_power > 0.15 else 0.85))
		var hr_ev: Dictionary = DSTLogicEngine.eval_heatrock_state(heatrock_temp, world_temperature, heatrock_range, 1.0)
		heatrock_range = int(hr_ev["range"])
		if heatrock_range >= 4:
			hr_bonus_temp = (heatrock_temp - temperature) * 0.45

	# 체온 업데이트 (components/temperature.lua:71-80 원작 단열 열관성 공식 적용)
	var moist_penalty: float = -(moisture / 100.0) * float(surv["moisture_temp_penalty"])
	var target_temp: float = world_temperature + moist_penalty + fire_power * 48.0 + hr_bonus_temp
	var winter_insul: float = 135.0 if character_id == "wilson" else 0.0 # 윌슨 수염 겨울 단열 135
	if head_id == "beefalohat":
		winter_insul += 240.0
	elif head_id == "walrushat":
		winter_insul += 120.0
	var summer_insul: float = 240.0 if has_eyebrella else (120.0 if head_id == "deserthat" else 0.0)
	if unlocked_skills.has("survival_insulation"):
		winter_insul += 120.0
		summer_insul += 120.0
	var raw_diff: float = clamp(target_temp - temperature, -1.0, 1.0) * dt * 1.2
	var eff_delta: float = DSTLogicEngine.calc_insulated_temp_delta(raw_diff, winter_insul, summer_insul, 30.0)
	temperature = clamp(temperature + eff_delta, float(surv["min_entity_temp"]), float(surv["max_entity_temp"]))

	if temperature < float(surv["freezing_temp"]):
		apply_health_delta(-(max_health / float(surv["freezing_kill_time"])) * dt, "cold")
	elif temperature > float(surv["overheat_temp"]):
		apply_health_delta(-(max_health / float(surv["freezing_kill_time"])) * dt, "hot")

	# WX-78 습기 감전 취약
	if character_id == "wx78" and is_wet:
		_wx_shock_timer += dt
		if _wx_shock_timer >= 3.0:
			_wx_shock_timer = 0.0
			apply_health_delta(-2.5, "wet_shock")
			push_floating(player_pos, "감전 -2.5", Color(0.45, 0.88, 1.0))

	# 허기 1초 주기 갱신 (hunger.lua:4 UPDATE_PERIOD = 1)
	_hunger_accum += dt
	while _hunger_accum >= 1.0:
		_hunger_accum -= 1.0
		var rate: float = (float(surv["calories_per_day"]) / float(db.data["clock"]["total_day_time"])) * float(cdef["hunger_rate_mult"])
		hunger = max(0.0, hunger - rate)
		if hunger <= 0.0:
			apply_health_delta(-(max_health / float(surv["starve_kill_time"])), "hunger")

	# 빛 & 어둠(찰리) & 정신력 (윌로우 라이터, 동굴 빛꽃/고대제단 광원 포함)
	var near_cave_light: bool = false
	if shard == "caves":
		for r in resources:
			if str(r["kind"]) == "lightflower" and int(r["hp"]) > 0 and player_pos.distance_to(r["pos"]) < 11.0:
				near_cave_light = true
				break
	var has_minerhat: bool = str(equip_head.get("id", "")) == "minerhat"
	var has_magi: bool = str(equip_body.get("id", "")) == "yellowamulet"
	var has_glowing_stone: bool = int(inventory.get("heatrock", 0)) > 0 and heatrock_range >= 5
	var has_light: bool = (phase != "night" and shard != "caves") or near_cave_light or (moon_phase == "full" and shard != "caves") or (fire_power > 0.05) or (character_id == "willow") or has_minerhat or has_magi or has_glowing_stone or (int(inventory.get("torch", 0)) > 0 and equip_hands == "torch")
	var san_delta: float = 0.0
	if sanity_mode == 0:
		if phase == "dusk" or (phase == "night" and has_light):
			san_delta -= 0.083 * float(cdef["sanity_drain_mult"])
		elif phase == "night" and not has_light:
			san_delta -= 0.833 * float(cdef["sanity_drain_mult"])
		if character_id == "willow" and fire_power > 0.1:
			san_delta += 0.25
	else:
		if phase == "day":
			san_delta += 0.025
		elif phase == "night" and not has_light:
			san_delta -= 0.16

	if is_wet:
		san_delta -= 0.055 * (moisture / 100.0)
	if head_id == "walrushat":
		san_delta += 0.111
	if has_magi:
		san_delta += 0.055
	if int(inventory.get("glommerflower", 0)) > 0:
		san_delta += 0.104
	if character_id == "waxwell":
		san_delta += 0.111
	if equip_hands == "nightsword":
		san_delta -= 0.33
	if head_id == "hivehat" and san_delta < 0.0:
		san_delta = abs(san_delta) * 0.5
	delta_sanity(san_delta * dt)

	# 어둠(찰리) 공격
	if not has_light and phase == "night":
		dark_exposure_timer += dt
		if dark_exposure_timer >= 4.0:
			dark_exposure_timer = 0.0
			push_log("어둠 속 찰리에게 습격당했습니다! (-50 HP, -20 정신력)")
			receive_attack(50.0, 0.0, "charlie")
			delta_sanity(-20.0)
	else:
		dark_exposure_timer = 0.0


func apply_health_delta(amount: float, cause: String = "") -> void:
	if is_ghost:
		return
	health = clamp(health + amount, 0.0, get_max_health_with_penalty())
	if health <= 0.0:
		_become_ghost(cause)


func _become_ghost(cause: String) -> void:
	if consume_item("amulet", 1):
		is_ghost = false
		world_reset_countdown = -1.0
		health = max(50.0, get_max_health_with_penalty() * 0.5)
		hunger = max(hunger, max_hunger * 0.5)
		sanity = max(sanity, max_sanity * 0.5)
		push_log("생명을 주는 부적(Life Giving Amulet) 발동! 죽음을 거스르고 즉시 부활했습니다!")
		push_floating(player_pos, "❤️ 부적 즉시부활!", Color(1.0, 0.36, 0.48))
		return
	is_ghost = true
	health = 0.0
	world_reset_countdown = float(db.data["survival"]["world_reset_time"])
	push_log("사망(%s) → 유령화! 120초 내 부활하지 않으면 세계가 초기화됩니다." % cause)


func revive_player(apply_penalty: bool = true) -> void:
	if not is_ghost:
		return
	is_ghost = false
	world_reset_countdown = -1.0
	if apply_penalty:
		var max_pen: float = float(db.data["survival"]["max_health_penalty"])
		var rev_pen: float = float(db.data["survival"]["revive_health_penalty"])
		health_penalty = clamp(health_penalty + rev_pen, 0.0, max_pen)
	health = get_max_health_with_penalty()
	hunger = max(hunger, max_hunger * 0.5)
	sanity = max(sanity, max_sanity * 0.5)
	push_log("부활 완료! (최대 체력 페널티 %.0f%%, 현재 최대체력 %.0f)" % [health_penalty * 100.0, get_max_health_with_penalty()])


func receive_attack(raw_damage: float, raw_planar: float = 0.0, source_name: String = "enemy", source_alignment: String = "") -> Dictionary:
	var armors: Array = []
	var has_lunar_set: bool = (str(equip_head.get("id", "")) == "lunarplanthat" and str(equip_body.get("id", "")) == "armor_lunarplant")
	var has_shadow_set: bool = (str(equip_head.get("id", "")) == "voidclothhat" and str(equip_body.get("id", "")) == "armor_voidcloth")
	var align_resist: float = 1.0
	if source_alignment == "lunar" and has_lunar_set:
		align_resist = 0.90 # 브라이트셰이드 세트 달 진영 저항 -10%
	elif source_alignment == "shadow" and has_shadow_set:
		align_resist = 0.90 # 공허 세트 그림자 진영 저항 -10%

	if not equip_head.is_empty():
		var h_copy: Dictionary = equip_head.duplicate()
		if (has_lunar_set or has_shadow_set):
			h_copy["planar_defense"] = float(h_copy.get("planar_defense", 0.0)) + 5.0
		armors.append(h_copy)
	if not equip_body.is_empty():
		armors.append(equip_body)

	var res: Dictionary = DSTLogicEngine.resolve_combat_hit(raw_damage, raw_planar, armors, align_resist, false)
	var wear: Dictionary = res["armor_wear"]
	for slot_armor in [equip_head, equip_body]:
		if not slot_armor.is_empty():
			var aid: String = str(slot_armor["id"])
			if wear.has(aid):
				slot_armor["durability"] = max(0.0, float(slot_armor["durability"]) - float(wear[aid]))
	if not equip_head.is_empty() and float(equip_head["durability"]) <= 0.0:
		push_log("투구 파손: %s" % str(equip_head["id"]))
		equip_head = {}
	if not equip_body.is_empty() and float(equip_body["durability"]) <= 0.0:
		push_log("갑옷 파손: %s" % str(equip_body["id"]))
		equip_body = {}

	apply_health_delta(-float(res["total_damage"]), source_name)
	player_hit_flash = 0.25
	push_camera_shake("boss_slam" if float(res["total_damage"]) >= 35.0 else "player_hit", source_name)
	if float(res["total_damage"]) >= 35.0:
		hit_stop_timer = max(hit_stop_timer, 0.04)
	push_floating(player_pos, "-%.0f HP" % float(res["total_damage"]), Color(1.0, 0.32, 0.28))
	return res


func _handle_creature_death(idx: int) -> void:
	if idx < 0 or idx >= creatures.size():
		return
	var target: Dictionary = creatures[idx]
	var vkind: String = str(target.get("kind", ""))
	if vkind == "klaus" and not bool(target.get("unchained", false)):
		target["unchained"] = true
		target["hp"] = 5000.0
		target["max_hp"] = 5000.0
		target["speed"] = 6.0
		target["damage"] = 180.0
		push_log("클라우스의 황금 족쇄가 파괴되었습니다! 2페이즈 폭주 부활 (5000 HP)!")
		push_floating(target["pos"], "⛓️ 2페이즈 사슬 해방!", Color(1.0, 0.28, 0.22))
		return
	var vname: String = str(target.get("name", vkind))
	var vpos: Vector2 = target["pos"]
	var is_boss: bool = bool(target.get("boss", false))
	var loot: Dictionary = target.get("loot", {})
	for lk in loot.keys():
		add_item(str(lk), int(loot[lk]))
	creatures.remove_at(idx)
	if is_boss:
		insight_points = min(15, insight_points + 2)
		push_log("거대 보스 %s 처치! 전리품 + 인사이트 포인트 +2!" % vname)
		push_floating(vpos, "BOSS SLAIN! +2 INSIGHT", Color(1.0, 0.88, 0.30))
	else:
		push_log("%s 처치 완료! 전리품 획득." % vname)
		var nvals: Dictionary = db.logic.krampus.get("naughty_values", {}) if (db != null and db.logic != null and db.logic.loaded) else {}
		var fallback_n: int = int(db.data.get("creatures", {}).get(vkind, {}).get("naughty", 0))
		if nvals.has(vkind) and db != null and db.logic != null and db.logic.loaded:
			krampus_state = db.logic.step_krampus_naughtiness(krampus_state, vkind, day, 0.0, rng)
		elif fallback_n > 0:
			var cur_act: int = int(krampus_state.get("actions", 0)) + fallback_n
			var thr: int = max(1, int(krampus_state.get("threshold", 32)))
			var sp_k: int = 0
			if cur_act >= thr:
				cur_act = 0
				thr = 30 + rng.randi_range(1, 20)
				sp_k = 2 if day > 50 else 1
			krampus_state = {"actions": cur_act, "threshold": thr, "timetodecay": 60.0, "krampus_spawned": sp_k, "warning_level": 2 if (thr - cur_act) < 10 else 0}
		var k_cnt: int = int(krampus_state.get("krampus_spawned", 0))
		if k_cnt > 0:
			krampus_state["krampus_spawned"] = 0
			for ki in range(k_cnt):
				var kr: Dictionary = spawn_creature("krampus", player_pos + Vector2(6.5 + float(ki) * 2.0, -3.5))
				kr["aggro"] = true
			push_log("악행 임계치 초과! 크람푸스 ×%d 출현!" % k_cnt)
			push_floating(player_pos, "😈 크람푸스 출현!", Color(1.0, 0.25, 0.28))
		elif int(krampus_state.get("warning_level", 0)) >= 2:
			push_log("크람푸스의 불길한 쉭쉭거림이 들립니다... (악행 %d/%d)" % [int(krampus_state.get("actions", 0)), int(krampus_state.get("threshold", 32))])


func player_attack_nearest() -> Dictionary:
	if is_ghost or attack_cooldown > 0.0:
		return {"hit": false}
	var w_id: String = equip_hands if db.data["weapons"].has(equip_hands) else "unarmed"
	var w: Dictionary = db.data["weapons"][w_id]
	var atk_range: float = float(w.get("range", 2.2))

	var best_idx: int = -1
	var best_dist: float = atk_range + 1.5
	for i in range(creatures.size()):
		var c: Dictionary = creatures[i]
		var d: float = player_pos.distance_to(c["pos"])
		if d < best_dist:
			best_dist = d
			best_idx = i
	if best_idx == -1:
		attack_anim_timer = 0.22
		return {"hit": false}

	attack_cooldown = float(db.data["survival"]["wilson_attack_period"])
	attack_anim_timer = 0.25
	var target: Dictionary = creatures[best_idx]
	if float(target.get("shield_timer", 0.0)) > 0.0:
		push_floating(target["pos"], "그림자 방패 무효!", Color(0.76, 0.35, 0.95))
		push_log("%s의 그림자 방패가 공격을 완전히 차단했습니다!" % str(target["name"]))
		return {"hit": false, "blocked": true}
	var char_mult: float = get_effective_damage_mult()
	var phys_dmg: float = float(w["damage"]) * char_mult
	var planar_dmg: float = float(w.get("planar_damage", 0.0))
	var w_align: String = str(w.get("alignment", ""))
	var t_align: String = str(target.get("alignment", ""))
	# 진영 상성 보너스 (달 무기 vs 그림자 적 +10%, 그림자 무기 vs 달 적 +10%, 세트 추가 +10%)
	if (w_align == "lunar" and t_align == "shadow") or (w_align == "shadow" and t_align == "lunar"):
		phys_dmg *= 1.10
		planar_dmg *= 1.10
	if t_align == "shadow" and str(equip_head.get("id", "")) == "lunarplanthat" and str(equip_body.get("id", "")) == "armor_lunarplant":
		phys_dmg *= 1.10
	elif t_align == "lunar" and str(equip_head.get("id", "")) == "voidclothhat" and str(equip_body.get("id", "")) == "armor_voidcloth":
		phys_dmg *= 1.10
	if unlocked_skills.has("affinity_lunar"):
		planar_dmg += 12.0
	if unlocked_skills.has("affinity_shadow") and (bool(target.get("boss", false)) or bool(target.get("planar_entity", false))):
		phys_dmg *= 1.25

	if bool(target.get("planar_entity", false)):
		phys_dmg = DSTDatabase.planar_entity_absorb(phys_dmg)

	var total_dmg: float = phys_dmg + planar_dmg
	var ranged_elem: String = str(w.get("ranged", ""))
	var was_frozen: bool = float(target.get("frozen_timer", 0.0)) > 0.0
	target["hp"] = float(target["hp"]) - total_dmg
	target["sleep_timer"] = 0.0
	target["aggro"] = true
	target["hit_flash"] = 0.22
	if ranged_elem == "ice":
		var fz_cur: Dictionary = target.get("freezable", {"state": "NORMAL", "coldness": 0.0, "resistance": 2.0, "wearofftime": 6.0, "damage_to_break": 35.0})
		var fz_next: Dictionary = DSTLogicEngine.step_freezable(fz_cur, 1.2, 0.0, 0.0)
		target["freezable"] = fz_next
		if str(fz_next.get("state", "")) == "FROZEN":
			target["frozen_timer"] = 5.0
			push_floating(target["pos"], "❄ 완전 빙결!", Color(0.52, 0.94, 1.0))
		else:
			push_floating(target["pos"], "❄ 냉기 -%.0f" % total_dmg, Color(0.65, 0.92, 1.0))
	elif ranged_elem == "fire":
		target["burn_timer"] = 4.0
		target["frozen_timer"] = 0.0
		push_floating(target["pos"], "🔥 화염구 -%.0f" % total_dmg, Color(1.0, 0.46, 0.16))
	else:
		if was_frozen and total_dmg >= 30.0:
			target["frozen_timer"] = 0.0
			target["freezable"] = {"state": "NORMAL", "coldness": 0.0, "resistance": 2.0, "wearofftime": 6.0, "damage_to_break": 35.0}
			push_floating(target["pos"], "💥 빙결 파쇄 -%.0f" % total_dmg, Color(0.75, 0.96, 1.0))
		elif planar_dmg > 0.0:
			push_floating(target["pos"], "-%.0f (+%.0f⚡)" % [phys_dmg, planar_dmg], Color(0.50, 0.94, 1.0))
		else:
			push_floating(target["pos"], "-%.0f" % total_dmg, Color(1.0, 0.90, 0.45))
	# 비팔로 무리 협공 (Herd Mentality)
	if str(target.get("kind", "")) == "beefalo":
		riding_beefalo = false
		for oc in creatures:
			if str(oc.get("kind", "")) == "beefalo" and oc["pos"].distance_to(target["pos"]) <= 15.0:
				oc["aggro"] = true

	# 도구·지팡이 유한 내구도 차감 (finiteuses.lua)
	var max_w_uses: int = int(w.get("uses", 999999))
	if w_id != "unarmed" and max_w_uses < 9000:
		var cur_u: int = int(tool_durability.get(w_id, max_w_uses))
		var td_ev: Dictionary = db.logic.step_tool_durability(w_id, cur_u, 1) if (db != null and db.logic != null and db.logic.loaded) else {"uses": max(0, cur_u - 1), "broken": cur_u - 1 <= 0}
		var rem_u: int = int(td_ev.get("uses", max(0, cur_u - 1)))
		if rem_u <= 0:
			tool_durability.erase(w_id)
			consume_item(w_id, 1)
			if int(inventory.get(w_id, 0)) <= 0:
				equip_hands = ""
			push_log("장비 내구도 소진 파손: %s" % str(w["name"]))
		else:
			tool_durability[w_id] = rem_u

	# 위그프리드 전투 흡혈 패시브
	if character_id == "wathgrithr":
		apply_health_delta(2.0, "lifesteal")
		delta_sanity(1.5)

	push_log("%s 타격: 물리 %.1f + 평면 %.1f = %.1f (잔여 HP %.0f)" % [str(target["name"]), phys_dmg, planar_dmg, total_dmg, max(0.0, float(target["hp"]))])
	if total_dmg >= 45.0 or bool(target.get("boss", false)):
		push_camera_shake("player_crit", "attack:" + str(target.get("kind", "")))
		hit_stop_timer = max(hit_stop_timer, 0.03)

	if float(target["hp"]) <= 0.0:
		_handle_creature_death(best_idx)
	return {"hit": true, "phys": phys_dmg, "planar": planar_dmg, "total": total_dmg}


func use_panflute() -> bool:
	if is_ghost or int(inventory.get("panflute", 0)) <= 0:
		return false
	var slept_cnt: int = 0
	for c in creatures:
		if player_pos.distance_to(c["pos"]) <= 12.5:
			var slp_cur: Dictionary = c.get("sleeper", {"is_asleep": false, "sleepiness": 0.0, "resistance": 1.0, "extra_resist": 0.0, "sleep_timer": 0.0, "decay_accum": 0.0})
			var slp_next: Dictionary = DSTLogicEngine.step_sleeper_diminishing(slp_cur, 2.0, 10.0, 0.0)
			c["sleeper"] = slp_next
			c["sleep_timer"] = float(slp_next.get("sleep_timer", 10.0))
			c["aggro"] = false
			slept_cnt += 1
			push_floating(c["pos"], "💤 수면!", Color(0.68, 0.88, 1.0))
	var cur_pf: int = int(tool_durability.get("panflute", 10)) - 1
	if cur_pf <= 0:
		tool_durability.erase("panflute")
		consume_item("panflute", 1)
	else:
		tool_durability["panflute"] = cur_pf
	push_log("판 플루트 연주! 반경 12.5m 생물 %d체 최면 수면 (남은 횟수 %d)" % [slept_cnt, max(0, cur_pf)])
	push_floating(player_pos, "🎶 판 플루트 수면!", Color(0.62, 0.96, 0.78))
	return true


func blink_with_orangestaff(dest_override: Vector2 = Vector2(9999.0, 9999.0)) -> bool:
	if is_ghost or (equip_hands != "orangestaff" and int(inventory.get("orangestaff", 0)) <= 0):
		return false
	equip_hands = "orangestaff"
	var max_r: float = 68.0 if on_boat else 52.5
	var dest: Vector2 = dest_override if dest_override.x < 1000.0 else (player_pos + player_facing.normalized() * 7.5)
	if dest.length() > max_r:
		dest = dest.normalized() * max_r
	player_pos = dest
	if on_boat:
		boat_pos = player_pos
	delta_sanity(-15.0)
	var cur_os: int = int(tool_durability.get("orangestaff", 20)) - 1
	if cur_os <= 0:
		tool_durability.erase("orangestaff")
		consume_item("orangestaff", 1)
		if int(inventory.get("orangestaff", 0)) <= 0:
			equip_hands = ""
	else:
		tool_durability["orangestaff"] = cur_os
	push_log("게으른 탐험가 순간이동(Blink)! (-15 정신력 · 남은 횟수 %d)" % max(0, cur_os))
	push_floating(player_pos, "✨ 순간이동!", Color(1.0, 0.68, 0.24))
	push_camera_shake("blink_teleport", "orangestaff")
	return true


func interact_nearest() -> bool:
	if is_ghost:
		for s in structures:
			if str(s["kind"]) == "resurrectionstone" and not bool(s.get("used", false)) and player_pos.distance_to(s["pos"]) < 5.0:
				s["used"] = true
				revive_player(false)
				push_log("부활 제단(Touch Stone) 가동 — 최대 체력 페널티 없이 부활했습니다!")
				push_floating(s["pos"], "무페널티 부활!", Color(0.58, 0.98, 0.80))
				return true
		revive_player(true)
		return true

	# 1. 동굴 입구, 모닥불, 돼지왕 금화 교역, 건조대, 양봉장, 새장, 천막 상호작용 (플레이어 최근접 구조물 우선 순회)
	var hint_msg: String = ""
	var near_structs: Array = structures.duplicate()
	near_structs.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return player_pos.distance_to(a["pos"]) < player_pos.distance_to(b["pos"]))
	for s in near_structs:
		if str(s["kind"]) == "cave_entrance" and player_pos.distance_to(s["pos"]) < 3.6:
			toggle_shard()
			return true
		if str(s["kind"]) == "campfire" and player_pos.distance_to(s["pos"]) < 3.2:
			if consume_item("log", 1):
				s["fuel"] = min(float(s["max_fuel"]), float(s["fuel"]) + 90.0)
				push_log("모닥불에 통나무 투입 (+90초)")
				return true
		if str(s["kind"]) == "pigking" and player_pos.distance_to(s["pos"]) < 4.4:
			for k_v in inventory.keys():
				var ik: String = str(k_v)
				if ik.begins_with("trinket_") and int(inventory.get(ik, 0)) > 0:
					var g_amt: int = max(2, db.logic.get_pigking_gold_payout(ik) if (db != null and db.logic != null and db.logic.loaded) else 5)
					consume_item(ik, 1)
					add_item("goldnugget", g_amt)
					delta_sanity(10.0)
					push_log("돼지왕 장신구 교역(%s) → 금덩이 ×%d 하사!" % [ik, g_amt])
					push_floating(s["pos"], "+%d 금덩이!" % g_amt, Color(1.0, 0.88, 0.24))
					return true
			for offer in ["meat", "fish", "egg", "monstermeat"]:
				if consume_item(offer, 1):
					var g_cnt: int = 2 if offer == "meat" else 1
					add_item("goldnugget", g_cnt)
					push_log("돼지왕 공물 바침(%s) → 금덩이 ×%d 획득!" % [offer, g_cnt])
					push_floating(s["pos"], "+%d 금덩이!" % g_cnt, Color(1.0, 0.88, 0.24))
					return true
			hint_msg = "돼지왕에게 바칠 고기·계란·생선 또는 장신구가 필요합니다."
		if str(s["kind"]) == "meatrack" and player_pos.distance_to(s["pos"]) < 3.4:
			if bool(s.get("dry_done", false)):
				var prod: String = str(s.get("dry_product", "meat_dried"))
				add_item(prod, 1)
				food_freshness[prod] = 1.0
				s["dry_item"] = ""
				s["dry_done"] = false
				s["dry_product"] = ""
				push_log("건조대 수확: %s ×1" % prod)
				push_floating(s["pos"], "+1 %s" % prod, Color(0.95, 0.78, 0.45))
				return true
			elif str(s.get("dry_item", "")) == "":
				for raw_m in ["meat", "monstermeat"]:
					if consume_item(raw_m, 1):
						s["dry_item"] = raw_m
						s["dry_timer"] = 480.0
						s["dry_done"] = false
						push_log("건조대에 %s 거치 완료! (비 오면 일시정지)" % raw_m)
						push_floating(s["pos"], "건조 시작!", Color(0.92, 0.74, 0.48))
						return true
				hint_msg = "건조대에 걸 고기(meat/monstermeat)가 필요합니다."
		if str(s["kind"]) == "beebox" and player_pos.distance_to(s["pos"]) < 3.5:
			var h_cnt: int = int(s.get("honey_stored", 0))
			if h_cnt > 0:
				add_item("honey", h_cnt)
				food_freshness["honey"] = 1.0
				s["honey_stored"] = 0
				push_log("양봉장 꿀 수확: 꿀 ×%d 획득!" % h_cnt)
				push_floating(s["pos"], "+%d 꿀!" % h_cnt, Color(1.0, 0.84, 0.24))
				return true
			hint_msg = "양봉장에 아직 수확할 꿀이 없습니다 (낮 시간 자동 숙성)."
		if str(s["kind"]) == "birdcage" and player_pos.distance_to(s["pos"]) < 3.4:
			for bird_food in ["monstermeat", "monstermeat_dried", "meat"]:
				if consume_item(bird_food, 1):
					add_item("egg", 1)
					food_freshness["egg"] = 1.0
					push_log("새장 급여(%s) → 신선한 알 ×1 변환 완료!" % bird_food)
					push_floating(s["pos"], "+1 알!", Color(1.0, 0.96, 0.78))
					return true
			hint_msg = "새장에 먹일 괴물고기 또는 고기가 필요합니다."
		if str(s["kind"]) == "tent" and player_pos.distance_to(s["pos"]) < 3.8:
			if phase != "day" and hunger >= 20.0:
				hunger = max(0.0, hunger - 20.0)
				apply_health_delta(40.0, "tent")
				delta_sanity(50.0)
				temperature = clamp(temperature + 15.0, 22.0, 45.0)
				push_log("천막 숙면 완료! (HP +40 · 정신력 +50 · 허기 -20)")
				push_floating(s["pos"], "💤 숙면 회복!", Color(0.68, 0.95, 0.78))
				return true
			hint_msg = "천막은 황혼이나 밤에 허기 20 이상일 때 사용할 수 있습니다."
		if str(s["kind"]) == "statueglommer" and player_pos.distance_to(s["pos"]) < 3.8:
			if not bool(s.get("flower_picked", false)):
				s["flower_picked"] = true
				add_item("glommerflower", 1)
				push_log("글로머 조각상에서 글로머의 꽃 채집! 글로머가 동행하며 정신력을 회복시킵니다!")
				push_floating(s["pos"], "🌸 글로머 합류!", Color(0.96, 0.72, 0.98))
				return true
			hint_msg = "글로머의 꽃은 다음 보름달 밤에 다시 피어납니다."

	# 1a-0. 사막 개미사자(Antlion) 평화 공물 헌납 -> 사막석 & 사막 고글 하사
	for c in creatures:
		if str(c.get("kind", "")) == "antlion" and not bool(c.get("aggro", false)) and player_pos.distance_to(c["pos"]) < 4.8:
			for trib in ["trinket_4", "heatrock", "rocks"]:
				if consume_item(trib, 1):
					var ar: Dictionary = DSTLogicEngine.step_antlion_rage(antlion_rage_sec, 0.0, 960.0)
					antlion_rage_sec = float(ar.get("rage_sec", 2880.0))
					add_item("townportaltalisman", 2)
					if int(inventory.get("deserthat", 0)) == 0:
						add_item("deserthat", 1)
					push_log("개미사자 공물 헌납(%s) 완료! 사막석 ×2 · 사막 고글 하사 (분노 유예 %.0fs)" % [trib, antlion_rage_sec])
					push_floating(c["pos"], "+2 사막석 +사막고글!", Color(1.0, 0.84, 0.36))
					return true

	# 1a. 해안가/보트 바다 낚시 (oceanfishingrod)
	if int(inventory.get("oceanfishingrod", 0)) > 0 and (on_boat or player_pos.length() >= 45.0):
		var _f_ev: Dictionary = db.logic.step_ocean_fish_reel("oceanfish_small_1", {"stamina": 0.0, "distance": 0.4, "struggling": false}, true, 0.5) if (db != null and db.logic != null and db.logic.loaded) else {"caught": true}
		add_item("fish", 1)
		food_freshness["fish"] = 1.0
		push_log("바다 낚시 성공! 신선한 생선 ×1 어획!")
		push_floating(player_pos, "🎣 +1 생선!", Color(0.55, 0.92, 1.0))
		return true

	# 1b. 사바나 비팔로 먹이주기·길들이기 및 기승 토글
	for c in creatures:
		if str(c.get("kind", "")) == "beefalo" and not bool(c.get("aggro", false)) and player_pos.distance_to(c["pos"]) < 3.6:
			var ob: float = float(c.get("obedience", 0.0))
			if riding_beefalo:
				riding_beefalo = false
				push_log("비팔로에서 하마했습니다.")
				return true
			elif ob >= 0.5:
				riding_beefalo = true
				push_log("길들인 비팔로에 기승했습니다! (이동속도 8.4 고속 질주)")
				push_floating(player_pos, "비팔로 기승!", Color(0.95, 0.82, 0.45))
				return true
			elif consume_item("cutgrass", 1) or consume_item("twigs", 1):
				var dm: Dictionary = DSTLogicEngine.step_beefalo_domestication(
					{"domestication": float(c.get("domestication", 0.0)), "obedience": ob, "tendencies": {"RIDER": 0.2}},
					true, "RIDER", 0.1, 10.0
				)
				c["obedience"] = min(1.0, float(dm.get("obedience", ob)) + 0.52)
				c["domestication"] = min(1.0, float(dm.get("domestication", 0.0)) + 0.15)
				push_log("비팔로 먹이주기 완료! (순종도 %.0f%% — 50%% 이상 시 Space로 기승)" % (float(c["obedience"]) * 100.0))
				push_floating(c["pos"], "순종 %.0f%%" % (float(c["obedience"]) * 100.0), Color(0.75, 0.96, 0.58))
				return true

	for fp in farm_plots:
		if player_pos.distance_to(fp["pos"]) < 3.2:
			if bool(fp["harvestable"]):
				var is_big: bool = bool(fp["oversized"])
				add_item("carrot", 3 if is_big else 1)
				food_freshness["carrot"] = 1.0
				fp["stage"] = 0
				fp["timer"] = 0.0
				fp["stress_points"] = 0
				fp["harvestable"] = false
				fp["oversized"] = false
				push_log("작물 수확: %s" % ("거대 당근(×3)!" if is_big else "일반 당근(×1)"))
				return true
			else:
				fp["hydrated"] = true
				fp["fertilized"] = true
				fp["tended"] = true
				push_log("농경지 돌봄 완료 (수분·영양·행복 충족)")
				return true

	# 2. 가장 가까운 자원 채집
	var best_idx: int = -1
	var best_dist: float = 3.5
	for i in range(resources.size()):
		var r: Dictionary = resources[i]
		if int(r["hp"]) <= 0:
			continue
		var d: float = player_pos.distance_to(r["pos"])
		if d < best_dist:
			best_dist = d
			best_idx = i
	if best_idx == -1:
		if hint_msg != "":
			push_log(hint_msg)
		return false

	var res: Dictionary = resources[best_idx]
	var r_kind: String = str(res["kind"])
	var hit_work: int = 1
	if character_id == "woodie" and (r_kind == "evergreen" or r_kind == "mushtree"):
		hit_work = 3 if str(woodie_were.get("weremode", "none")) != "none" else 2
	res["hp"] = max(0, int(res["hp"]) - hit_work)
	var bonus: int = 1 if unlocked_skills.has("harvest_bounty") else 0
	if int(res["hp"]) <= 0:
		res["respawn_timer"] = 180.0
		match str(res["kind"]):
			"evergreen":
				add_item("log", 3 + bonus)
				push_log("상록수 벌목: 통나무 ×%d" % (3 + bonus))
				push_floating(res["pos"], "+%d 통나무" % (3 + bonus), Color(0.85, 0.72, 0.45))
			"boulder":
				add_item("rocks", 3 + bonus)
				add_item("flint", 1)
				add_item("goldnugget", 1)
				push_log("바위 채광: 돌 ×%d, 부싯돌 ×1, 금 ×1" % (3 + bonus))
				push_floating(res["pos"], "+%d 돌 +1 금" % (3 + bonus), Color(0.92, 0.85, 0.42))
			"sapling":
				add_item("twigs", 2 + bonus)
				push_log("묘목 채집: 잔가지 ×%d" % (2 + bonus))
				push_floating(res["pos"], "+%d 잔가지" % (2 + bonus), Color(0.82, 0.74, 0.50))
			"grass_tuft":
				add_item("cutgrass", 2 + bonus)
				push_log("풀 채집: 풀 ×%d" % (2 + bonus))
				push_floating(res["pos"], "+%d 풀" % (2 + bonus), Color(0.75, 0.90, 0.42))
			"berrybush":
				add_item("berries", 2 + bonus)
				food_freshness["berries"] = 1.0
				push_log("베리 수확: 베리 ×%d" % (2 + bonus))
				push_floating(res["pos"], "+%d 베리" % (2 + bonus), Color(0.96, 0.40, 0.42))
			"lunar_crystal":
				add_item("purebrilliance", 2 + bonus)
				push_log("순수한 광채 결정 채광: ×%d" % (2 + bonus))
				push_floating(res["pos"], "+%d 광채" % (2 + bonus), Color(0.55, 0.95, 1.0))
			"mushtree":
				add_item("log", 2 + bonus)
				push_log("버섯나무 벌목: 통나무 ×%d" % (2 + bonus))
				push_floating(res["pos"], "+%d 통나무" % (2 + bonus), Color(0.55, 0.85, 0.95))
			"lightflower":
				add_item("lightbulb", 2 + bonus)
				push_log("빛꽃 채집: 빛구근 ×%d" % (2 + bonus))
				push_floating(res["pos"], "+%d 빛구근" % (2 + bonus), Color(1.0, 0.96, 0.55))
			"spiderden":
				add_item("silk", 2 + bonus)
				add_item("monstermeat", 1)
				food_freshness["monstermeat"] = 1.0
				push_log("거미집 철거: 거미줄 ×%d, 괴물고기 ×1" % (2 + bonus))
				push_floating(res["pos"], "+%d 거미줄" % (2 + bonus), Color(0.92, 0.92, 0.96))
			"beehive":
				add_item("honeycomb", 1)
				add_item("honey", 2 + bonus)
				food_freshness["honey"] = 1.0
				push_log("야생 벌집 채집: 벌집 조각 ×1, 꿀 ×%d" % (2 + bonus))
				push_floating(res["pos"], "+1 벌집 +%d 꿀" % (2 + bonus), Color(1.0, 0.85, 0.28))
	else:
		push_floating(res["pos"], "채집 (%d/%d)" % [int(res["max_hp"]) - int(res["hp"]), int(res["max_hp"])], Color(0.9, 0.9, 0.85))
	return true


func get_nearby_tech_level() -> int:
	var lvl: int = 1 if character_id == "wickerbottom" else 0
	for s in structures:
		var sk: String = str(s["kind"])
		if sk == "researchlab" and player_pos.distance_to(s["pos"]) < 7.0:
			lvl = max(lvl, 1)
		elif (sk == "researchlab2" or sk == "researchlab4" or sk == "lunar_forge") and player_pos.distance_to(s["pos"]) < 7.5:
			lvl = max(lvl, 2)
		elif (sk == "ancient_altar" or sk == "researchlab3") and player_pos.distance_to(s["pos"]) < 8.5:
			lvl = max(lvl, 3)
	if get_biome_at(player_pos) == "moon_island":
		lvl = max(lvl, 2)
	return lvl


func can_craft(recipe_id: String) -> bool:
	if is_ghost or not db.recipes_by_id.has(recipe_id):
		return false
	var r: Dictionary = db.recipes_by_id[recipe_id]
	var req_tech: int = int(r.get("tech", 0))
	if req_tech > 0 and not learned_recipes.has(recipe_id) and get_nearby_tech_level() < req_tech:
		return false
	var ings: Dictionary = r.get("ingredients", {})
	for k in ings.keys():
		if int(inventory.get(str(k), 0)) < int(ings[k]):
			return false
	if r.has("hp_cost") and health <= float(r["hp_cost"]):
		return false
	return true


func craft_recipe(recipe_id: String) -> bool:
	if not can_craft(recipe_id):
		return false
	var r: Dictionary = db.recipes_by_id[recipe_id]
	var ings: Dictionary = r.get("ingredients", {})
	for k in ings.keys():
		consume_item(str(k), int(ings[k]))
	if r.has("hp_cost"):
		apply_health_delta(-float(r["hp_cost"]), "craft")
	if int(r.get("tech", 0)) > 0 and not learned_recipes.has(recipe_id):
		learned_recipes[recipe_id] = true
		delta_sanity(15.0) # 최초 프로토타입 정신력 +15 보너스

	var rtype: String = str(r.get("result_type", "item"))
	if rtype == "structure":
		var pos: Vector2 = player_pos + player_facing.normalized() * 2.6
		for attempt in range(10):
			var overlap: bool = false
			for ex_s in structures:
				if pos.distance_to(ex_s["pos"]) < 2.0:
					overlap = true
					break
			if not overlap:
				break
			var ang_s: float = float(attempt + 1) * 0.85
			pos = player_pos + Vector2(cos(ang_s), sin(ang_s)) * 3.2
		if recipe_id == "farm_plot":
			farm_plots.append({
				"id": _next_uid, "pos": pos, "crop": "carrot", "stage": 0, "timer": 0.0,
				"stress_points": 0, "hydrated": true, "fertilized": true, "tended": true,
				"soil_nutrients": [50.0, 50.0, 50.0],
				"oversized": false, "harvestable": false,
			})
			_next_uid += 1
		else:
			structures.append({
				"id": _next_uid, "kind": recipe_id, "pos": pos,
				"fuel": 180.0 if recipe_id == "campfire" else 0.0,
				"max_fuel": 240.0 if recipe_id == "campfire" else 0.0,
				"cook_timer": 0.0, "cook_result": "",
			})
			_next_uid += 1
		push_log("건설 완료: %s" % str(r["name"]))
	elif rtype == "boat":
		boat_active = true
		boat_pos = player_pos + player_facing.normalized() * 3.0
		boat_hp = float(db.data["boat"]["health"])
		push_log("보트 진수 완료! B 키로 승선/하선 및 바다 항해 가능.")
		push_floating(boat_pos, "BOAT READY!", Color(0.55, 0.88, 1.0))
	elif rtype == "mast":
		if not boat_active:
			boat_active = true
			boat_pos = player_pos + player_facing.normalized() * 3.0
		boat_masts = min(3, boat_masts + 1)
		push_log("보트에 돛 장착! (현재 돛 %d/3 · 항해 속도 %.1f)" % [boat_masts, get_boat_speed()])
		push_floating(boat_pos, "MAST %d/3" % boat_masts, Color(0.95, 0.92, 0.72))
	elif rtype == "weapon":
		add_item(recipe_id, 1)
		equip_hands = recipe_id
		push_log("제작 및 장착: %s" % str(r["name"]))
	elif rtype == "armor":
		add_item(recipe_id, 1)
		equip_armor(recipe_id)
		push_log("방어구 제작 및 착용: %s" % str(r["name"]))
	else:
		add_item(recipe_id, 1)
		if recipe_id == "torch":
			equip_hands = "torch"
		push_log("제작 완료: %s" % str(r["name"]))
	return true


func equip_armor(armor_id: String) -> bool:
	var armors_def: Dictionary = db.data.get("armors", {})
	if not armors_def.has(armor_id):
		return false
	var d: Dictionary = armors_def[armor_id]
	var inst: Dictionary = {
		"id": armor_id,
		"name": str(d["name"]),
		"slot": str(d["slot"]),
		"absorption": float(d["absorption"]),
		"durability": float(d["durability"]),
		"max_durability": float(d["durability"]),
		"planar_defense": float(d.get("planar_defense", 0.0)),
	}
	if str(d["slot"]) == "head":
		equip_head = inst
	else:
		equip_body = inst
	return true


func cook_in_pot(ingredients: Array) -> Dictionary:
	if ingredients.size() != 4:
		return {}
	for it in ingredients:
		if int(inventory.get(str(it), 0)) <= 0:
			return {}
	for it in ingredients:
		consume_item(str(it), 1)
	var result: Dictionary = db.calculate_crockpot_recipe(ingredients, rng.randf())
	var fid: String = str(result.get("id", "wetgoop"))
	# 근처 요리 냄비가 있으면 타이머 조리, 없으면 즉시 완성(시뮬 테스트 편의)
	for s in structures:
		if str(s["kind"]) == "cookpot" and player_pos.distance_to(s["pos"]) < 6.0:
			s["cook_timer"] = float(result.get("cooktime", 1.0)) * 10.0
			s["cook_result"] = fid
			push_log("냄비 조리 시작 → 예상 결과: %s" % fid)
			return result
	add_item(fid, 1)
	food_freshness[fid] = 1.0
	push_log("요리 완성: %s" % fid)
	return result


func eat_food(food_id: String) -> bool:
	if is_ghost or int(inventory.get(food_id, 0)) <= 0 or not db.foods_by_id.has(food_id):
		return false
	# 위그프리드 육식 전용 규칙 (채소·과일 거부)
	if character_id == "wathgrithr" and (food_id == "berries" or food_id == "carrot"):
		push_log("위그프리드는 육식만 섭취할 수 있습니다! (%s 거부)" % food_id)
		push_floating(player_pos, "육식 전용!", Color(0.95, 0.45, 0.40))
		return false
	consume_item(food_id, 1)
	var f: Dictionary = db.foods_by_id[food_id]
	var fresh: float = float(food_freshness.get(food_id, 1.0))
	var ed: Dictionary = DSTLogicEngine.eval_edible_with_spoilage(f, fresh, character_id)
	var fav_bonus: float = db.logic.eval_favorite_food_bonus(character_id, food_id) if (db != null and db.logic != null and db.logic.loaded) else 0.0
	var eff_hp: float = float(ed["health"])
	var eff_hu: float = float(ed["hunger"]) + fav_bonus
	var sa_val: float = float(ed["sanity"])
	if character_id == "webber" and (food_id == "monstermeat" or food_id == "monstermeat_dried" or food_id == "monsterlasagna"):
		eff_hp = max(0.0, eff_hp)
		sa_val = max(0.0, sa_val)

	apply_health_delta(eff_hp, "food")
	hunger = clamp(hunger + eff_hu, 0.0, max_hunger)
	delta_sanity(sa_val)
	push_log("섭취: %s (HP%+.0f HU%+.0f SA%+.0f)" % [str(f.get("name", food_id)), eff_hp, eff_hu, sa_val])
	return true


func add_item(item_id: String, count: int) -> void:
	inventory[item_id] = int(inventory.get(item_id, 0)) + count


func consume_item(item_id: String, count: int) -> bool:
	var cur: int = int(inventory.get(item_id, 0))
	if cur < count:
		return false
	if cur == count:
		inventory.erase(item_id)
	else:
		inventory[item_id] = cur - count
	return true


func _update_resources_and_farms(dt: float) -> void:
	for r in resources:
		if int(r["hp"]) <= 0:
			r["respawn_timer"] = float(r["respawn_timer"]) - dt
			if float(r["respawn_timer"]) <= 0.0:
				r["hp"] = int(r["max_hp"])

	for fp in farm_plots:
		if bool(fp["harvestable"]):
			continue
		fp["timer"] = float(fp["timer"]) + dt
		if float(fp["timer"]) >= 45.0:
			fp["timer"] = 0.0
			var add_stress: int = 0
			if db.logic.loaded:
				var soil: Array = fp.get("soil_nutrients", [50.0, 50.0, 50.0])
				if bool(fp["fertilized"]):
					soil = [max(50.0, float(soil[0])), max(50.0, float(soil[1])), max(50.0, float(soil[2]))]
				var ev: Dictionary = db.logic.evaluate_farm_checkpoint(
					str(fp.get("crop", "carrot")), get_season_name(), soil,
					bool(fp["hydrated"]), bool(fp["tended"]), 4, 0, false
				)
				add_stress = int(ev["stress_added"])
				fp["soil_nutrients"] = ev["soil_after"]
			else:
				if not bool(fp["hydrated"]): add_stress += 1
				if not bool(fp["fertilized"]): add_stress += 1
				if not bool(fp["tended"]): add_stress += 1
			fp["stress_points"] = int(fp["stress_points"]) + add_stress
			fp["hydrated"] = is_raining
			fp["tended"] = false
			fp["stage"] = int(fp["stage"]) + 1
			if int(fp["stage"]) >= 4:
				var state: String = DSTDatabase.calc_farm_stress_state(int(fp["stress_points"]))
				fp["harvestable"] = true
				fp["oversized"] = (state == "NONE")
				push_log("농작물 성숙 완료! 등급: %s" % ("거대 작물(Oversized)!" if bool(fp["oversized"]) else state))


func _update_perishables(dt: float) -> void:
	_perish_accum += dt
	if _perish_accum < 5.0:
		return
	var step_dt: float = _perish_accum
	_perish_accum = 0.0
	var pm: Dictionary = db.data["perish_mults"]
	var mult: float = 1.0
	var has_saltbox: bool = false
	var has_icebox: bool = false
	for s in structures:
		var sk_p: String = str(s["kind"])
		if sk_p == "saltbox":
			has_saltbox = true
		elif sk_p == "icebox":
			has_icebox = true
	if has_saltbox:
		mult *= float(pm.get("saltbox", 0.25))
	elif has_icebox:
		mult *= float(pm.get("fridge", 0.5))
	if is_wet:
		mult *= float(pm["wet"])
	if world_temperature < 0.0:
		mult *= float(pm["winter"])
	elif world_temperature > 70.0:
		mult *= float(pm["summer"])
	var total_day: float = float(db.data["clock"]["total_day_time"])
	for fid in food_freshness.keys():
		if not inventory.has(fid) or not db.foods_by_id.has(fid):
			continue
		var pdays: float = float(db.foods_by_id[fid].get("perish_days", 10.0))
		food_freshness[fid] = max(0.0, float(food_freshness[fid]) - (step_dt * mult) / (pdays * total_day))


func _update_creatures(dt: float) -> void:
	# 주기적 하운드 습격 (components/hounded.lua 에스컬레이션 규칙)
	_hound_timer -= dt
	if _hound_timer <= 0.0 and not is_ghost and shard == "master":
		var wave: Dictionary = db.logic.calc_hound_wave(day, get_season_name(), rng) if db.logic.loaded else {"tier": "intro", "spawn_count": 1, "variant": "hound"}
		_hound_timer = 420.0
		var scnt: int = min(3, int(wave.get("spawn_count", 1)))
		for _hi in range(scnt):
			var ang: float = rng.randf_range(0.0, TAU)
			var h: Dictionary = spawn_creature("hound", player_pos + Vector2(cos(ang), sin(ang)) * 18.0)
			h["aggro"] = true
		push_log("하운드 습격 경보 [%s · %s ×%d]! 접근 중입니다." % [str(wave.get("tier", "intro")).to_upper(), str(wave.get("variant", "hound")), scnt])

	for ci in range(creatures.size() - 1, -1, -1):
		var c: Dictionary = creatures[ci]
		c["cd"] = max(0.0, float(c["cd"]) - dt)
		c["hit_flash"] = max(0.0, float(c.get("hit_flash", 0.0)) - dt)
		c["shield_timer"] = max(0.0, float(c.get("shield_timer", 0.0)) - dt)
		var b_rem: float = float(c.get("burn_timer", 0.0))
		if b_rem > 0.0:
			c["burn_timer"] = max(0.0, b_rem - dt)
			c["hp"] = float(c["hp"]) - 8.0 * dt
			if float(c["hp"]) <= 0.0:
				_handle_creature_death(ci)
				continue
		var f_rem: float = float(c.get("frozen_timer", 0.0))
		if f_rem > 0.0:
			c["frozen_timer"] = max(0.0, f_rem - dt)
			if float(c["frozen_timer"]) <= 0.0:
				c["freezable"] = {"state": "NORMAL", "coldness": 0.0, "resistance": 2.0, "wearofftime": 6.0, "damage_to_break": 35.0}
			continue
		var s_rem: float = float(c.get("sleep_timer", 0.0))
		if s_rem > 0.0:
			c["sleep_timer"] = max(0.0, s_rem - dt)
			continue
		# 보름달 밤 돼지인간 <-> 늑대돼지 자동 변신 (werepig)
		if shard == "master":
			if str(c["kind"]) == "pigman" and phase == "night" and moon_phase == "full":
				c["kind"] = "werepig"
				c["name"] = "늑대돼지"
				c["damage"] = 40.0
				c["speed"] = 6.2
				c["neutral"] = false
				c["aggro"] = true
				c["loot"] = {"meat": 2, "pigskin": 1}
				push_log("보름달의 저주로 돼지인간이 늑대돼지(Werepig)로 변신했습니다!")
			elif str(c["kind"]) == "werepig" and phase == "day":
				c["kind"] = "pigman"
				c["name"] = "돼지인간"
				c["damage"] = 33.0
				c["speed"] = 5.0
				c["neutral"] = true
				c["aggro"] = false
				c["loot"] = {"meat": 1, "pigskin": 1}
		var dist: float = player_pos.distance_to(c["pos"])
		var is_neutral: bool = bool(c.get("neutral", false))
		if not is_ghost and not is_neutral and dist < (14.0 if bool(c["boss"]) else 8.5):
			if not (character_id == "webber" and str(c["kind"]) == "spider"):
				c["aggro"] = true
		if is_ghost or dist > 28.0:
			if not bool(c["boss"]):
				c["aggro"] = false
		# 중립 생물(비팔로/돼지인간) 평화 배회
		if is_neutral and not bool(c["aggro"]):
			var hpos: Vector2 = c.get("home_pos", c["pos"])
			var wander: Vector2 = hpos + Vector2(sin(_total_elapsed * 0.4 + float(c["id"])), cos(_total_elapsed * 0.35 + float(c["id"]))) * 2.6
			c["pos"] = c["pos"].lerp(wander, clamp(dt * 0.8, 0.0, 1.0))

		if bool(c["aggro"]) and not is_ghost:
			# 보스 특수 패턴 텔레그래프 발동
			if bool(c.get("boss", false)):
				c["special_cd"] = max(0.0, float(c.get("special_cd", 4.0)) - dt)
				if float(c["special_cd"]) <= 0.0 and dist < 11.0:
					c["special_cd"] = 6.0
					_trigger_boss_telegraph(c)

			var r_atk: float = float(c["range"])
			var wt: float = float(c.get("windup_timer", -1.0))
			if wt > 0.0:
				# 30Hz StateGraph 공격 선딜 진행 -> 히트프레임 도달 시 사거리 재판정(카이팅 회피!)
				wt -= dt
				if wt <= 0.0:
					c["windup_timer"] = -1.0
					c["cd"] = float(c["attack_period"])
					if player_pos.distance_to(c["pos"]) <= r_atk + 0.6:
						var eff_dmg: float = float(c["damage"]) * float(c["player_dmg_pct"])
						var p_dmg: float = float(c["planar_damage"])
						var res: Dictionary = receive_attack(eff_dmg, p_dmg, str(c["name"]), str(c.get("alignment", "")))
						push_log("%s의 공격! 피해 %.1f (흡수 %.0f%%)" % [str(c["name"]), float(res["total_damage"]), float(res["absorbed_percent"]) * 100.0])
					else:
						push_floating(player_pos, "회피! (카이팅)", Color(0.55, 0.96, 0.72))
				else:
					c["windup_timer"] = wt
			elif dist > r_atk * 0.85:
				var dir: Vector2 = (player_pos - c["pos"]).normalized()
				c["pos"] = c["pos"] + dir * float(c["speed"]) * dt
			elif float(c["cd"]) <= 0.0:
				c["windup_timer"] = float(c.get("windup_sec", 0.4))


func _trigger_boss_telegraph(boss: Dictionary) -> void:
	var bk: String = str(boss["kind"])
	var t_kind: String = "ice_slam"
	var rad: float = 5.5
	var windup: float = 1.15
	var col: Color = Color(0.45, 0.88, 1.0, 0.55)
	var center: Vector2 = player_pos
	match bk:
		"deerclops", "mutated_deerclops":
			t_kind = "ice_slam"; rad = 5.5; windup = 1.15; col = Color(0.45, 0.88, 1.0, 0.55); center = player_pos
		"bearger":
			t_kind = "ground_pound"; rad = 6.8; windup = 1.25; col = Color(0.95, 0.58, 0.18, 0.55); center = boss["pos"]
		"dragonfly":
			t_kind = "lava_ring"; rad = 6.2; windup = 1.15; col = Color(1.0, 0.28, 0.12, 0.58); center = boss["pos"]
		"moose":
			t_kind = "honk_gust"; rad = 6.5; windup = 1.10; col = Color(0.55, 0.96, 0.85, 0.52); center = boss["pos"]
		"beequeen":
			t_kind = "honey_snare"; rad = 6.2; windup = 1.15; col = Color(1.0, 0.82, 0.18, 0.58); center = player_pos
		"klaus":
			t_kind = "klaus_dual_cast"; rad = 6.4; windup = 1.15; col = Color(0.95, 0.32, 0.36, 0.58); center = player_pos
		"antlion":
			t_kind = "sand_spike"; rad = 6.0; windup = 1.10; col = Color(0.88, 0.68, 0.32, 0.58); center = player_pos
		"toadstool":
			t_kind = "spore_bomb"; rad = 6.5; windup = 1.20; col = Color(0.58, 0.92, 0.32, 0.58); center = player_pos
		"malbatross":
			t_kind = "tidal_swoop"; rad = 6.4; windup = 1.10; col = Color(0.38, 0.78, 1.0, 0.58); center = player_pos
		"fuelweaver":
			boss["shield_timer"] = 3.5
			push_floating(boss["pos"], "그림자 방패 3.5s!", Color(0.75, 0.30, 0.96))
			t_kind = "shadow_snare"; rad = 6.5; windup = 1.25; col = Color(0.58, 0.16, 0.82, 0.58); center = player_pos
		"celestial_champion":
			t_kind = "gestalt_barrage"; rad = 6.8; windup = 1.20; col = Color(0.42, 0.92, 1.0, 0.58); center = player_pos
	boss_telegraphs.append({
		"id": _next_uid, "kind": t_kind, "boss_kind": bk,
		"pos": center, "radius": rad, "timer": windup, "max_timer": windup, "color": col,
	})
	_next_uid += 1
	push_log("보스 특수 패턴 예고: %s (%s)" % [str(boss["name"]), t_kind.to_upper()])


func _update_boss_telegraphs(dt: float) -> void:
	for i in range(boss_telegraphs.size() - 1, -1, -1):
		var tg: Dictionary = boss_telegraphs[i]
		tg["timer"] = float(tg["timer"]) - dt
		if float(tg["timer"]) <= 0.0:
			var tpos: Vector2 = tg["pos"]
			var rad: float = float(tg["radius"])
			var tkind: String = str(tg["kind"])
			var in_zone: bool = (not is_ghost) and (player_pos.distance_to(tpos) <= rad)
			match tkind:
				"ice_slam":
					if in_zone:
						var p_dmg: float = 25.0 if str(tg["boss_kind"]) == "mutated_deerclops" else 0.0
						receive_attack(45.0, p_dmg, "ice_slam")
						freeze_timer = 1.8
						temperature = max(-10.0, temperature - 14.0)
						push_floating(player_pos, "❄ 빙결!", Color(0.50, 0.92, 1.0))
						push_log("외눈사슴 빙결 브레스 피격! 1.8초 빙결!")
				"ground_pound":
					# 원작 곰소리 충격파: 반경 내 나무/바위 자동 파괴 + 자원 드랍!
					var felled: int = 0
					for r in resources:
						if int(r["hp"]) > 0 and r["pos"].distance_to(tpos) <= rad + 2.0:
							r["hp"] = 0
							r["respawn_timer"] = 180.0
							if str(r["kind"]) == "evergreen":
								add_item("log", 2)
							elif str(r["kind"]) == "boulder":
								add_item("rocks", 2)
							felled += 1
					if felled > 0:
						push_floating(tpos, "충격파 파괴 ×%d!" % felled, Color(1.0, 0.72, 0.30))
					if in_zone:
						receive_attack(60.0, 0.0, "ground_pound")
						var kb: Vector2 = (player_pos - tpos).normalized() * 4.5
						if (player_pos + kb).length() <= 53.0:
							player_pos += kb
				"lava_ring":
					if in_zone:
						if character_id == "willow":
							push_floating(player_pos, "화염 면역!", Color(1.0, 0.70, 0.30))
							push_log("윌로우 화염 면역으로 용파리 용암 링을 무효화했습니다!")
						else:
							receive_attack(55.0, 0.0, "lava_ring")
							temperature = min(90.0, temperature + 24.0)
							push_floating(player_pos, "🔥 용암 화상!", Color(1.0, 0.38, 0.16))
				"honk_gust":
					if in_zone:
						receive_attack(35.0, 0.0, "honk_gust")
						var kb: Vector2 = (player_pos - tpos).normalized() * 6.0
						if (player_pos + kb).length() <= 53.0:
							player_pos += kb
						push_floating(player_pos, "강풍 넉백!", Color(0.65, 0.98, 0.90))
				"shadow_snare":
					if in_zone:
						receive_attack(40.0, 25.0, "shadow_snare", "shadow")
						delta_sanity(-15.0)
						push_floating(player_pos, "그림자 속박!", Color(0.75, 0.32, 0.98))
				"gestalt_barrage":
					if in_zone:
						receive_attack(35.0, 35.0, "gestalt_barrage", "lunar")
						if sanity_mode == 1:
							delta_sanity(15.0)
						push_floating(player_pos, "달 게슈탈트⚡", Color(0.45, 0.94, 1.0))
				"honey_snare":
					if in_zone:
						receive_attack(35.0, 0.0, "honey_snare")
						honey_slow_timer = 4.0
						push_floating(player_pos, "🍯 끈적한 꿀 감속!", Color(1.0, 0.84, 0.22))
				"klaus_dual_cast":
					if in_zone:
						receive_attack(45.0, 0.0, "klaus_dual_cast")
						freeze_timer = 1.2
						push_floating(player_pos, "❄️🔥 클라우스 마법진!", Color(0.95, 0.45, 0.52))
				"sand_spike":
					if in_zone:
						receive_attack(50.0, 0.0, "sand_spike")
						push_floating(player_pos, "🏜️ 모래 가시 분출!", Color(0.92, 0.74, 0.36))
				"spore_bomb":
					if in_zone:
						receive_attack(45.0, 0.0, "spore_bomb")
						push_floating(player_pos, "🍄 독성 포자 폭발!", Color(0.62, 0.96, 0.36))
				"tidal_swoop":
					if in_zone:
						receive_attack(40.0, 0.0, "tidal_swoop")
						if str(equip_head.get("id", "")) != "eyebrellahat":
							moisture = min(100.0, moisture + 30.0)
							is_wet = moisture >= 35.0
						push_floating(player_pos, "🌊 해일 급강하!", Color(0.45, 0.85, 1.0))
			boss_telegraphs.remove_at(i)


func _update_coop_ally(dt: float) -> void:
	if not coop_ally_active:
		return
	_coop_ally_cd = max(0.0, _coop_ally_cd - dt)
	# 플레이어가 유령화되면 협동 동료가 달려와 고백 심장으로 자동 부활!
	if is_ghost:
		var d_p: float = coop_ally_pos.distance_to(player_pos)
		if d_p > 1.8:
			coop_ally_pos += (player_pos - coop_ally_pos).normalized() * 6.8 * dt
		else:
			_coop_ally_revive_timer += dt
			if _coop_ally_revive_timer >= 1.5:
				_coop_ally_revive_timer = 0.0
				revive_player(true)
				push_floating(player_pos, "동료 부활!", Color(0.55, 1.0, 0.65))
				push_log("협동 동료 위그프리드가 고백 심장으로 부활시켰습니다!")
		return
	_coop_ally_revive_timer = 0.0

	# 반경 14m 내 가장 가까운 적 추적 및 공동 타격
	var best_idx: int = -1
	var best_d: float = 14.0
	for i in range(creatures.size()):
		var d: float = coop_ally_pos.distance_to(creatures[i]["pos"])
		if d < best_d:
			best_d = d
			best_idx = i
	if best_idx != -1:
		var t: Dictionary = creatures[best_idx]
		if best_d > 2.4:
			coop_ally_pos += (t["pos"] - coop_ally_pos).normalized() * 6.4 * dt
		elif _coop_ally_cd <= 0.0:
			_coop_ally_cd = 0.85
			var dmg: float = 42.5
			if bool(t.get("planar_entity", false)):
				dmg = DSTDatabase.planar_entity_absorb(dmg)
			t["hp"] = float(t["hp"]) - dmg
			t["hit_flash"] = 0.18
			push_floating(t["pos"], "동료 -%.0f" % dmg, Color(0.52, 0.96, 0.58))
			if float(t["hp"]) <= 0.0:
				_handle_creature_death(best_idx)
	else:
		var follow_target: Vector2 = player_pos + Vector2(-2.4, 1.6)
		if coop_ally_pos.distance_to(follow_target) > 0.6:
			coop_ally_pos = coop_ally_pos.lerp(follow_target, clamp(dt * 3.8, 0.0, 1.0))


## 마우스/터치 클릭 이동·채집·공격 타겟 설정 및 자동 추적 벡터
func set_click_target(world_pos: Vector2) -> Dictionary:
	# 1. 생물 클릭 판정 -> 자동 추격 공격
	for c in creatures:
		if world_pos.distance_to(c["pos"]) <= (3.6 if bool(c.get("boss", false)) else 2.4):
			click_target = {"mode": "attack", "pos": c["pos"], "uid": int(c["id"])}
			return click_target
	# 2. 구조물/자원/농경지 클릭 판정 -> 자동 접근 상호작용
	for s in structures:
		if world_pos.distance_to(s["pos"]) <= 2.6:
			click_target = {"mode": "interact", "pos": s["pos"], "uid": int(s["id"])}
			return click_target
	for r in resources:
		if int(r["hp"]) > 0 and world_pos.distance_to(r["pos"]) <= 2.4:
			click_target = {"mode": "interact", "pos": r["pos"], "uid": int(r["id"])}
			return click_target
	for fp in farm_plots:
		if world_pos.distance_to(fp["pos"]) <= 2.5:
			click_target = {"mode": "interact", "pos": fp["pos"], "uid": int(fp["id"])}
			return click_target
	click_target = {"mode": "move", "pos": world_pos, "uid": -1}
	return click_target


func resolve_click_move_vector() -> Dictionary:
	if click_target.is_empty():
		return {"move": Vector2.ZERO, "event": ""}
	var mode: String = str(click_target.get("mode", "move"))
	var tpos: Vector2 = click_target["pos"]
	var uid: int = int(click_target.get("uid", -1))
	if mode == "attack":
		var found: bool = false
		for c in creatures:
			if int(c["id"]) == uid:
				tpos = c["pos"]
				click_target["pos"] = tpos
				found = true
				break
		if not found:
			click_target.clear()
			return {"move": Vector2.ZERO, "event": ""}
		if player_pos.distance_to(tpos) <= 3.1:
			var res: Dictionary = player_attack_nearest()
			return {"move": Vector2.ZERO, "event": "attack" if bool(res.get("hit", false)) else ""}
		return {"move": (tpos - player_pos).normalized(), "event": ""}
	elif mode == "interact":
		if player_pos.distance_to(tpos) <= 2.8:
			var ok: bool = interact_nearest()
			click_target.clear()
			return {"move": Vector2.ZERO, "event": "gather" if ok else ""}
		return {"move": (tpos - player_pos).normalized(), "event": ""}
	else:
		if player_pos.distance_to(tpos) <= 0.65:
			click_target.clear()
			return {"move": Vector2.ZERO, "event": ""}
		return {"move": (tpos - player_pos).normalized(), "event": ""}


## 월드 전체 상태 JSON 직렬화 / 역직렬화 (세이브/로드 & M3 스냅샷 공용)
static func _v2_to_arr(v: Vector2) -> Array:
	return [snapped(v.x, 0.01), snapped(v.y, 0.01)]


static func _arr_to_v2(a: Variant) -> Vector2:
	if a is Array and a.size() >= 2:
		return Vector2(float(a[0]), float(a[1]))
	return Vector2.ZERO


static func _pack_entities(arr: Array) -> Array:
	var out: Array = []
	for it in arr:
		var d: Dictionary = it.duplicate(true)
		if d.has("pos") and d["pos"] is Vector2:
			d["pos"] = _v2_to_arr(d["pos"])
		out.append(d)
	return out


static func _unpack_entities(arr: Variant) -> Array:
	var out: Array = []
	if not (arr is Array):
		return out
	for it in arr:
		if it is Dictionary:
			var d: Dictionary = it.duplicate(true)
			if d.has("pos"):
				d["pos"] = _arr_to_v2(d["pos"])
			out.append(d)
	return out


func serialize_state() -> Dictionary:
	return {
		"version": 1,
		"day": day, "season_index": season_index, "day_in_season": day_in_season,
		"time_in_day": time_in_day, "phase": phase, "moon_phase": moon_phase,
		"shard": shard, "nightmare_phase": nightmare_phase, "nightmare_timer": nightmare_timer,
		"character_id": character_id, "player_pos": _v2_to_arr(player_pos),
		"health": health, "max_health": max_health, "health_penalty": health_penalty,
		"hunger": hunger, "max_hunger": max_hunger,
		"sanity": sanity, "max_sanity": max_sanity, "sanity_mode": sanity_mode, "is_sane": is_sane,
		"temperature": temperature, "moisture": moisture, "is_wet": is_wet, "is_ghost": is_ghost,
		"world_reset_countdown": world_reset_countdown,
		"inventory": inventory.duplicate(true), "food_freshness": food_freshness.duplicate(true),
		"equip_hands": equip_hands, "equip_head": equip_head.duplicate(true), "equip_body": equip_body.duplicate(true),
		"learned_recipes": learned_recipes.duplicate(true),
		"boat_active": boat_active, "boat_pos": _v2_to_arr(boat_pos), "boat_masts": boat_masts, "on_boat": on_boat,
		"riding_beefalo": riding_beefalo, "heatrock_temp": heatrock_temp, "heatrock_range": heatrock_range,
		"insight_points": insight_points, "unlocked_skills": unlocked_skills.duplicate(true),
		"coop_ally_active": coop_ally_active, "coop_ally_pos": _v2_to_arr(coop_ally_pos),
		"resources": _pack_entities(resources), "structures": _pack_entities(structures),
		"creatures": _pack_entities(creatures), "farm_plots": _pack_entities(farm_plots),
	}


func deserialize_state(st: Dictionary) -> bool:
	if st.is_empty() or not st.has("day"):
		return false
	day = int(st.get("day", 1))
	season_index = int(st.get("season_index", 0))
	day_in_season = int(st.get("day_in_season", 1))
	time_in_day = float(st.get("time_in_day", 25.0))
	phase = str(st.get("phase", "day"))
	moon_phase = str(st.get("moon_phase", "new"))
	shard = str(st.get("shard", "master"))
	nightmare_phase = str(st.get("nightmare_phase", "calm"))
	nightmare_timer = float(st.get("nightmare_timer", 120.0))
	character_id = str(st.get("character_id", "wilson"))
	player_pos = _arr_to_v2(st.get("player_pos", [0.0, 0.0]))
	health = float(st.get("health", 150.0))
	max_health = float(st.get("max_health", 150.0))
	health_penalty = float(st.get("health_penalty", 0.0))
	hunger = float(st.get("hunger", 150.0))
	max_hunger = float(st.get("max_hunger", 150.0))
	sanity = float(st.get("sanity", 200.0))
	max_sanity = float(st.get("max_sanity", 200.0))
	sanity_mode = int(st.get("sanity_mode", 0))
	is_sane = bool(st.get("is_sane", true))
	temperature = float(st.get("temperature", 35.0))
	moisture = float(st.get("moisture", 0.0))
	is_wet = bool(st.get("is_wet", false))
	is_ghost = bool(st.get("is_ghost", false))
	world_reset_countdown = float(st.get("world_reset_countdown", -1.0))
	inventory = st.get("inventory", {}).duplicate(true)
	food_freshness = st.get("food_freshness", {}).duplicate(true)
	equip_hands = str(st.get("equip_hands", ""))
	equip_head = st.get("equip_head", {}).duplicate(true)
	equip_body = st.get("equip_body", {}).duplicate(true)
	learned_recipes = st.get("learned_recipes", {}).duplicate(true)
	boat_active = bool(st.get("boat_active", false))
	boat_pos = _arr_to_v2(st.get("boat_pos", [18.0, -14.0]))
	boat_masts = int(st.get("boat_masts", 0))
	on_boat = bool(st.get("on_boat", false))
	riding_beefalo = bool(st.get("riding_beefalo", false))
	heatrock_temp = float(st.get("heatrock_temp", 35.0))
	heatrock_range = int(st.get("heatrock_range", 3))
	insight_points = int(st.get("insight_points", 3))
	unlocked_skills = st.get("unlocked_skills", {}).duplicate(true)
	coop_ally_active = bool(st.get("coop_ally_active", false))
	coop_ally_pos = _arr_to_v2(st.get("coop_ally_pos", [-2.5, 1.5]))
	resources = _unpack_entities(st.get("resources", []))
	structures = _unpack_entities(st.get("structures", []))
	creatures = _unpack_entities(st.get("creatures", []))
	farm_plots = _unpack_entities(st.get("farm_plots", []))
	click_target.clear()
	boss_telegraphs.clear()
	push_log("저장 데이터 불러오기 완료 (Day %d · %s · %s)" % [day, get_season_name().to_upper(), shard.to_upper()])
	return true


func save_to_disk(path: String = "user://dst_save.json") -> bool:
	var f: FileAccess = FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(JSON.stringify(serialize_state()))
	f.close()
	push_log("월드 저장 완료: %s (Day %d)" % [path, day])
	push_floating(player_pos, "SAVED!", Color(0.55, 0.96, 0.65))
	return true


func load_from_disk(path: String = "user://dst_save.json") -> bool:
	if not FileAccess.file_exists(path):
		push_log("저장 파일이 없습니다: %s" % path)
		return false
	var raw: String = FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(raw)
	if parsed is Dictionary:
		return deserialize_state(parsed)
	return false


# ==============================================================================
# REA (morluto/rea v7.0.0) 네이티브 엔진 추출 복원 로직
# (PostProcessor ColourCube, AmbientLighting, CameraShake, Physics:SetCapsule, GroundCreep)
# ==============================================================================

func push_camera_shake(preset_id: String, reason: String = "") -> void:
	var preset: Dictionary = db.get_rea_shake_preset(preset_id) if db != null else {}
	var ev: Dictionary = {
		"mode": str(preset.get("mode", "FULL")),
		"duration": float(preset.get("duration", 0.35)),
		"speed": float(preset.get("speed", 0.03)),
		"scale": float(preset.get("scale", 0.40)),
		"preset": preset_id,
		"reason": reason,
	}
	camera_shakes.append(ev)


func consume_camera_shakes() -> Array:
	if camera_shakes.is_empty():
		return []
	var out: Array = camera_shakes.duplicate(true)
	camera_shakes.clear()
	return out


func get_ground_creep_zones() -> Array:
	var cfg: Dictionary = db.get_rea_ground_creep_cfg() if db != null else {}
	var radius: float = float(cfg.get("spiderden_radius", 5.8))
	var zones: Array = []
	for r in resources:
		if str(r.get("kind", "")) == "spiderden" and int(r.get("hp", 0)) > 0:
			zones.append({"id": int(r["id"]), "pos": r["pos"], "radius": radius})
	return zones


func is_on_ground_creep(pos: Vector2) -> bool:
	var zones: Array = get_ground_creep_zones()
	for z in zones:
		var zpos: Vector2 = z["pos"]
		var zr: float = float(z["radius"])
		if pos.distance_to(zpos) <= zr:
			return true
	return false


## Physics:SetCapsule 기반 장애물·거대 보스 충돌 분리 (겹침 방지 + 접선 슬라이드)
func resolve_capsule_collisions() -> int:
	if db == null:
		return 0
	var p_rad: float = float(db.get_rea_engine_tables().get("physics_capsules", {}).get("player_radius", 0.5))
	var pushed: int = 0
	# 1. 자원 (상록수, 바위, 거미집 등)
	for r in resources:
		if int(r.get("hp", 0)) <= 0:
			continue
		var orad: float = db.get_rea_capsule_radius(str(r.get("kind", "")), false)
		if orad <= 0.01:
			continue
		var delta: Vector2 = player_pos - r["pos"]
		var dist: float = delta.length()
		var min_d: float = p_rad + orad
		if dist < min_d:
			var n: Vector2 = delta / dist if dist > 0.0001 else Vector2(1.0, 0.0)
			player_pos = r["pos"] + n * min_d
			pushed += 1
	# 2. 구조물 (과학기계, 모닥불, 돼지왕 등)
	for s in structures:
		var srad: float = db.get_rea_capsule_radius(str(s.get("kind", "")), false)
		if srad <= 0.01:
			continue
		var delta: Vector2 = player_pos - s["pos"]
		var dist: float = delta.length()
		var min_d: float = p_rad + srad
		if dist < min_d:
			var n: Vector2 = delta / dist if dist > 0.0001 else Vector2(1.0, 0.0)
			player_pos = s["pos"] + n * min_d
			pushed += 1
	# 3. 거대 보스 캡슐 충돌
	for c in creatures:
		if not bool(c.get("boss", false)):
			continue
		var crad: float = db.get_rea_capsule_radius(str(c.get("kind", "")), true)
		if crad <= 0.01:
			continue
		var delta: Vector2 = player_pos - c["pos"]
		var dist: float = delta.length()
		var min_d: float = p_rad + crad
		if dist < min_d:
			var n: Vector2 = delta / dist if dist > 0.0001 else Vector2(1.0, 0.0)
			player_pos = c["pos"] + n * min_d
			pushed += 1
	return pushed


## colourcube.lua + ambientlighting.lua 원작 규칙에 따른 실시간 LUT & 앰비언트 RGB 계산
func get_active_colourcube_spec() -> Dictionary:
	var cc_tbl: Dictionary = db.get_rea_colourcube_table() if db != null else {}
	var amb_tbl: Dictionary = db.get_rea_ambient_table() if db != null else {}
	var sname: String = get_season_name()
	var is_full_moon: bool = (phase == "night" and moon_phase == "full")
	var phase_key: String = "full_moon" if is_full_moon else phase

	var primary_lut: String = "day05_cc"
	if shard == "caves":
		primary_lut = str(cc_tbl.get("cave_colourcubes", {}).get("default", "caves_default"))
	else:
		var sc: Dictionary = cc_tbl.get("season_colourcubes", {}).get(sname, {})
		primary_lut = str(sc.get(phase_key, "day05_cc"))

	var secondary_lut: String = primary_lut
	var secondary_lerp: float = 0.0
	if character_id == "woodie" and str(woodie_were.get("weremode", "none")) != "none":
		secondary_lut = "beaver_vision_cc"
		secondary_lerp = 0.85
	elif sanity_mode == 1:
		var lun_ratio: float = clamp((sanity / max(1.0, max_sanity) - 0.35) / 0.50, 0.0, 1.0)
		if lun_ratio > 0.02:
			secondary_lut = "purple_moon_cc" if is_full_moon else "lunacy_regular_cc"
			secondary_lerp = clamp(lun_ratio * 0.85, 0.0, 0.88)
	else:
		var ins_ratio: float = clamp((0.60 - sanity / max(1.0, max_sanity)) / 0.45, 0.0, 1.0)
		if ins_ratio > 0.02:
			var ic: Dictionary = cc_tbl.get("insanity_colourcubes", {})
			secondary_lut = str(ic.get(phase_key, "insane_day_cc"))
			secondary_lerp = clamp(ins_ratio * 0.85, 0.0, 0.88)

	# ambientlighting.lua RGB 추출
	var amb_rgb: Array = [1.0, 0.902, 0.620]
	if shard == "caves":
		amb_rgb = amb_tbl.get("cave", {}).get("rgb", [0.18, 0.20, 0.28])
		# 동굴 가시성 최소 바이어스 보존 (렌더러와 조화)
		if float(amb_rgb[0]) < 0.05:
			amb_rgb = [0.22, 0.25, 0.34]
	elif is_full_moon:
		amb_rgb = amb_tbl.get("full_moon", {}).get("rgb", [0.329, 0.478, 0.612])
	else:
		var set_key: String = "spring" if sname == "spring" else "default"
		var p_entry: Dictionary = amb_tbl.get(set_key, {}).get(phase, {})
		amb_rgb = p_entry.get("rgb", amb_rgb)
		if phase == "night" and float(amb_rgb[0]) < 0.05:
			amb_rgb = [0.14, 0.17, 0.28]

	var blend_sec: float = float(cc_tbl.get("phase_blend_times_sec", {}).get(phase_key, 4.0))
	return {
		"primary_lut": primary_lut,
		"secondary_lut": secondary_lut,
		"secondary_lerp": secondary_lerp,
		"ambient_rgb": Color(float(amb_rgb[0]), float(amb_rgb[1]), float(amb_rgb[2])),
		"blend_sec": blend_sec,
	}


func get_rea_engine_state() -> Dictionary:
	var cc: Dictionary = get_active_colourcube_spec()
	var ev: Dictionary = db.rea_data.get("rea_evidence", {}) if db != null else {}
	return {
		"rea_loaded": db != null and db.rea_loaded,
		"binary_sha256": str(ev.get("binary_sha256", "")),
		"unwind_total_functions": int(ev.get("unwind_functions", {}).get("total_entries", 0)),
		"colourcube_primary": str(cc["primary_lut"]),
		"colourcube_secondary": str(cc["secondary_lut"]),
		"colourcube_secondary_lerp": float(cc["secondary_lerp"]),
		"on_ground_creep": on_ground_creep,
		"ground_creep_zones": get_ground_creep_zones().size(),
		"pending_shakes": camera_shakes.size(),
	}
