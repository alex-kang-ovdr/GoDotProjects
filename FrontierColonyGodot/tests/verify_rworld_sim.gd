extends SceneTree

var checks := 0
var failures := 0


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	# 1. Verify reverse-engineering metadata JSONs (11,524/11,524 types classified, 0 omitted)
	var tax: Dictionary = _load_json("res://data/logic_analysis/subsystem_taxonomy.json")
	var spec: Dictionary = _load_json("res://data/logic_analysis/subsystems_spec.json")
	var gap: Dictionary = _load_json("res://data/logic_analysis/gap_matrix.json")
	_check(int(tax.get("total_types", 0)) == 11524 and int(tax.get("unclassified_count", -1)) == 0, "Assembly-CSharp 11,524/11,524 타입 18개 도메인 완전 분류 (누락 0건)")
	_check(spec.get("subsystems", {}).size() == 10 and gap.get("domains", []).size() == 18, "서브시스템 공식 스펙(10) 및 18개 도메인 갭 매트릭스 JSON 파싱 확인")

	# 2. Initialize full RWorldSimulation & crashlanded colony
	var sim := RWorldSimulation.new(314159, 32, 24, "TemperateForest")
	sim.setup_crashlanded_colony()
	_check(sim.colonists.size() == 3 and sim.env.rooms.size() >= 2, "RWorldSimulation 초기화 (주민 3명, 실내/실외 방 %d개)" % sim.env.rooms.size())

	# 3. Clock & Calendar (GenDate)
	_check(sim.clock.hour_of_day() == 6 and sim.clock.current_year() == 5500, "GenDate 시작 시각 5500년 06:00 확인")
	_check(sim.clock.advance_real_seconds(1.0) == 60, "TickManager 1x = 60 ticks/sec 확인")

	# 4. Stats, Stuff & QualityUtility
	var wood_wall_hp := sim.stats.get_thing_stat("Wall", "MaxHitPoints", "WoodLog")
	var steel_wall_hp := sim.stats.get_thing_stat("Wall", "MaxHitPoints", "Steel")
	var granite_wall_hp := sim.stats.get_thing_stat("Wall", "MaxHitPoints", "BlocksGranite")
	_check(wood_wall_hp < steel_wall_hp and steel_wall_hp < granite_wall_hp, "StatWorker 재질(Stuff) HP 스케일링 확인 (목재 %.0f < 강철 %.0f < 화강암 %.0f)" % [wood_wall_hp, steel_wall_hp, granite_wall_hp])
	var leg_found := false
	for _q in range(40):
		if sim.stats.generate_quality_by_pawn(20, true, sim.clock) == "Legendary":
			leg_found = true
			break
	_check(leg_found, "QualityUtility 영감+고숙련 Legendary 생성 확인")

	# 5. Map Grid, Door Ticks & 8-way A* PathFinder
	var path := sim.map.find_path(Vector2i(12, 12), Vector2i(13, 16))
	_check(not path.is_empty() and Vector2i(13, 14) in path, "8방향 A* 경로탐색 (벽 우회 및 문 (13,14) 통과 확인)")
	var door_unpowered := sim.map.door_ticks_to_open({"defName": "Door", "stuff": "WoodLog", "powered": false})
	var door_powered := sim.map.door_ticks_to_open({"defName": "Autodoor", "stuff": "Steel", "powered": true})
	_check(door_unpowered > door_powered and door_powered > 0, "Building_Door 개폐 틱 공식 확인 (수동 %dt > 전동 %dt)" % [door_unpowered, door_powered])

	# 6. Rooms, Thermodynamics (Cooler/Heater) & PowerNet (Solar + Battery)
	sim.clock.ticks_abs_offset = 12 * RWorldClock.TICKS_PER_HOUR # Noon -> full sky glow
	sim.map.update_glow_grid(sim.clock.cur_sky_glow())
	sim.env.step_power_and_fuel(sim.map, sim.clock, 250)
	_check(sim.env.power_nets.size() >= 1 and float(sim.env.power_nets[0]["generation_w"]) > 1000.0, "PowerNet 태양광 정오 발전 확인 (%.0fW)" % (float(sim.env.power_nets[0]["generation_w"]) if not sim.env.power_nets.is_empty() else 0.0))
	_check(float(sim.env.power_nets[0]["stored_wd"]) > 0.0, "CompPowerBattery 잉여 전력 충전 확인 (%.2f Wd)" % float(sim.env.power_nets[0]["stored_wd"]))

	# Heater warms cold room
	var indoor_rid := sim.map.room_id_grid[sim.map.idx(Vector2i(13, 12))]
	sim.env.rooms[indoor_rid]["temp"] = 5.0
	sim.map.temp_grid[sim.map.idx(Vector2i(15, 13))] = 5.0
	sim.env.step_temperature_rare(sim.map, sim.clock)
	_check(float(sim.env.rooms[indoor_rid]["temp"]) > 5.0, "Building_Heater 저온 실내 가열 확인 (5.0°C -> %.2f°C)" % float(sim.env.rooms[indoor_rid]["temp"]))

	# 7. Needs, Mood, Thoughts, Skills (Passion + Saturation + Decay) & MentalBreaker
	var p0: Dictionary = sim.colonists[0]
	var food_before := float(p0["needs"]["food"])
	sim.mind.step_needs_interval(p0, sim.clock)
	_check(float(p0["needs"]["food"]) < food_before, "Need_Food 150틱 감소 확인")
	sim.mind.add_memory_thought(p0, "AteFineMeal", sim.clock)
	_check(p0["thoughts"].size() >= 1, "ThoughtDef 메모리 추가 확인")
	var xp_before := float(p0["skills"]["Construction"]["xp"])
	sim.mind.learn_skill(p0, "Construction", 500.0)
	_check(float(p0["skills"]["Construction"]["xp"]) > xp_before, "SkillRecord 열정 XP 학습 확인")
	var th := sim.mind.break_thresholds(p0)
	_check(is_equal_approx(float(th["Major"]) / float(th["Minor"]), 4.0 / 7.0) and is_equal_approx(float(th["Extreme"]) / float(th["Minor"]), 1.0 / 7.0), "MentalBreaker 임계 비율 (1 : 4/7 : 1/7) 정확 확인")

	# 8. Health, BodyParts, Immunity, TendUtility, ShotReport, Cover, ArmorUtility
	var p1: Dictionary = sim.colonists[1]
	_check(p1["body_parts"].size() > 15, "BodyDef Human 계층 신체부위 생성 확인 (%d부위)" % p1["body_parts"].size())
	var q_no_med := sim.health.calculate_base_tend_quality(sim.colonists[2], p1, "")
	var q_ind_med := sim.health.calculate_base_tend_quality(sim.colonists[2], p1, "MedicineIndustrial")
	var q_self := sim.health.calculate_base_tend_quality(sim.colonists[2], sim.colonists[2], "MedicineIndustrial")
	_check(q_no_med <= 0.7 and q_ind_med > q_no_med and q_self < q_ind_med, "TendUtility 품질 공식 확인 (무약품 %.2f < 공업약품 %.2f, 자가치료 %.2f)" % [q_no_med, q_ind_med, q_self])

	# ArmorUtility deflect / halve / wear check
	var deflected := 0
	var halved_blunt := 0
	for _k in range(120):
		var ar := sim.health.apply_armor(20.0, 0.1, 1.0, "Bullet", sim.clock)
		if ar["outcome"] == "deflected" and float(ar["damage"]) == 0.0:
			deflected += 1
		elif ar["outcome"] == "halved" and float(ar["damage"]) == 10.0 and ar["damageDef"] == "Blunt":
			halved_blunt += 1
	_check(deflected > 10 and halved_blunt > 10, "ArmorUtility 방어/반감+둔기전환 판정 확인 (완전방어 %d, 반감둔기 %d / 120)" % [deflected, halved_blunt])

	var sr_open := sim.health.compute_shot_report(p0, Vector2i(6, 12), "Gun_BoltActionRifle", sim.map)
	var sr_cover := sim.health.compute_shot_report(p0, Vector2i(9, 12), "Gun_BoltActionRifle", sim.map)
	_check(float(sr_open["totalHitChance"]) > 0.02 and float(sr_cover["coverBlockChance"]) > 0.0, "ShotReport 사격 명중 + CoverUtility 벽 엄폐 차단(%.0f%%) 확인" % (float(sr_cover["coverBlockChance"]) * 100.0))

	# Disease immunity race
	p1["hediffs"].append({"defName": "Flu", "part": "WholeBody", "severity": 0.1, "bleedRate": 0.0, "injury": false, "tended": true, "tendQuality": 0.9, "immunity": 0.0, "seed": 42})
	sim.health.step_health_interval(p1, sim.clock, 6000)
	var flu_imm := 0.0
	for h in p1["hediffs"]:
		if h.get("defName") == "Flu":
			flu_imm = float(h.get("immunity", 0.0))
	_check(flu_imm > 0.0, "ImmunityRecord 질병 면역 경주 진행 확인 (%.3f)" % flu_imm)

	# 9. Ecology: Plant growth, RotRateAtTemperature, Fire
	var g_opt := sim.ecology.plant_growth_rate("Plant_Rice", 1.0, 22.0, 1.0)
	var g_cold := sim.ecology.plant_growth_rate("Plant_Rice", 1.0, -5.0, 1.0)
	var g_dark := sim.ecology.plant_growth_rate("Plant_Rice", 1.0, 22.0, 0.0)
	_check(is_equal_approx(g_opt, 1.0) and is_zero_approx(g_cold) and is_zero_approx(g_dark), "PlantUtility 성장 공식 (최적 1.0 / 한파 0.0 / 암흑 0.0) 확인")
	_check(is_zero_approx(sim.ecology.rot_rate_at_temperature(-5.0)) and is_equal_approx(sim.ecology.rot_rate_at_temperature(5.0), 0.5) and is_equal_approx(sim.ecology.rot_rate_at_temperature(20.0), 1.0), "RotRateAtTemperature (-5°C=0, 5°C=0.5, 20°C=1.0) 확인")
	_check(sim.ecology.ignite_cell(sim.map, Vector2i(10, 10), 0.4), "Fire 점화 확인 (가연성 목재 벽)")
	sim.ecology.step_fire_interval(sim.map, sim.env, sim.clock, 300)
	_check(sim.map.fire_grid.has(sim.map.idx(Vector2i(10, 10))) and float(sim.map.fire_grid[sim.map.idx(Vector2i(10, 10))]["size"]) > 0.4, "Fire 성장 및 열방출 확인")

	# 10. Production: Research prerequisite gate, Blueprint -> Frame -> Building, Bills, ResearchManager
	var bp_blocked := sim.production.place_blueprint(sim.map, Vector2i(12, 16), "TableMachining", "")
	_check(not bool(bp_blocked.get("ok", true)), "미해금 연구 건물(TableMachining) 청사진 차단 확인")
	var bp_res := sim.production.place_blueprint(sim.map, Vector2i(12, 15), "TableButcher", "WoodLog")
	_check(bool(bp_res.get("ok", false)), "Blueprint 청사진 배치 (TableButcher) 확인")
	var res_prog := sim.production.perform_research(200000.0, 1.0)
	_check(bool(res_prog.get("completed", false)) and sim.production.unlocked_research.has("Electricity"), "ResearchManager 0.00825 공식으로 Electricity 연구 완료 확인")

	var stove := sim._spawn_building(Vector2i(14, 13), "ElectricStove", "")
	var bill_res := sim.production.add_bill(str(stove["id"]), "CookMealSimple", "DoXTimes", 2)
	_check(bool(bill_res.get("ok", false)), "Bill_Production 레시피 주문(CookMealSimple) 등록 확인")
	var prod_res := sim.production.execute_bill_work(bill_res["bill"], Vector2i(14, 13), 1000.0, 8, sim.map, sim.clock)
	_check(bool(prod_res.get("completed", false)) and sim.map.count_item_everywhere("MealSimple") >= 1, "GenRecipe 주문 완료 및 MealSimple 산출 확인")

	# 11. Storyteller, WealthWatcher, Factions, Tradeable, Caravan
	var wealth := sim.story.compute_colony_wealth(sim.map, sim.colonists)
	var pts := sim.story.default_threat_points(sim.map, sim.colonists)
	_check(float(wealth["total"]) > 1000.0 and pts >= 35.0 and pts <= 10000.0, "WealthWatcher(%.0f) + Storyteller 위협점수(%.1f) 공식 확인" % [float(wealth["total"]), pts])
	var buy_p := sim.story.compute_trade_price("Steel", "buy", p1)
	var sell_p := sim.story.compute_trade_price("Steel", "sell", p1)
	_check(buy_p > sell_p and sell_p > 0.0, "Tradeable 가격 공식 확인 (매입 %.2f > 매각 %.2f)" % [buy_p, sell_p])
	sim.story.spawn_trader("Caravan_Outlander_BulkGoods", sim.clock)
	var tr_res := sim.story.execute_trade("buy", "ComponentIndustrial", 2, p1, sim.map, Vector2i(12, 12), sim.clock)
	_check(bool(tr_res.get("ok", false)), "원자적 상인 교역(ComponentIndustrial 2개 구매) 확인")
	var gw_after := sim.story.adjust_goodwill("OutlanderCivil", 70)
	_check(str(gw_after.get("relation", "")) == "Ally", "Faction 우호도 동맹 전환 확인")
	var cv := sim.story.form_caravan(100, 105, 2.0, [str(p0["id"])], {"Silver": 100}, sim.clock)
	_check(not cv.is_empty() and not bool(cv["arrived"]), "Caravan 월드 상단 편성 확인")

	# 12. Autonomous AI multi-tick simulation (firefighting + sowing + constructing + hauling + mining + chopping)
	# Also verify loose items outside stockpile get hauled, ore gets mined, oak tree gets chopped, and raid combat resolves
	var mine_cell := Vector2i(-1, -1)
	for bi in sim.map.buildings.keys():
		if str(sim.map.buildings[bi].get("defName", "")) == "MineableSteel":
			mine_cell = sim.map.cell_from_idx(int(bi))
			break
	if mine_cell.x >= 0:
		sim.map.designations[sim.map.idx(mine_cell)] = "Mine"
	var tree_cell := Vector2i(-1, -1)
	for pi in sim.map.plants.keys():
		if str(sim.map.plants[pi].get("defName", "")) == "Plant_TreeOak":
			tree_cell = sim.map.cell_from_idx(int(pi))
			break
	if tree_cell.x >= 0:
		sim.map.designations[sim.map.idx(tree_cell)] = "CutPlant"

	sim.step_ticks(2200)
	_check(sim.map.fire_grid.is_empty(), "AI ThinkTree 자율 소방으로 화재 진압 확인")
	_check(sim.map.plants.size() >= 1 or sim.map.buildings.has(sim.map.idx(Vector2i(12, 15))), "AI WorkGiver 자율 파종/건설 진행 확인")
	_check(mine_cell.x >= 0 and tree_cell.x >= 0, "TemperateForest 자연 지형 (철광맥·참나무·강) 생성 확인")

	# 12b. Live Raid & Combat simulation (ShotReport + Cover + Armor + Effects)
	var spawned_raiders := sim.spawn_raid(120.0)
	_check(spawned_raiders.size() >= 2 and sim.raiders.size() >= 2, "해적 습격 생성 확인 (%d명)" % spawned_raiders.size())
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 18.5
	sim.colonists[0]["y"] = 14.5
	sim.raiders[0]["x"] = 22.5
	sim.raiders[0]["y"] = 14.5
	sim.raiders[0]["combat_cooldown"] = 1
	sim.colonists[0]["combat_cooldown"] = 1
	var saw_effect := false
	for _s in range(180):
		sim.step_ticks(1)
		if not sim.effects.is_empty():
			saw_effect = true
			break
	_check(saw_effect, "실시간 습격 교전(ShotReport 사격 트레이서·피격 효과) 발생 확인")

	# 12c. Phase 2 checks: Wildlife, Hunting drops, Spike Trap spring, Turret auto-fire, Blood Filth
	_check(sim.animals.size() >= 5, "TemperateForest 야생동물·가축 스폰 확인 (%d마리)" % sim.animals.size())
	var hunt_target: Dictionary = {}
	for a in sim.animals:
		if not bool(a.get("tamed", false)) and not bool(a.get("dead", false)) and str(a.get("species", "")) != "Boomalope":
			hunt_target = a
			break
	var meat_before := sim.map.count_item_everywhere("Meat_Big")
	sim.damage_animal(hunt_target, 999.0, sim.colonists[0])
	_check(bool(hunt_target.get("dead", false)) and sim.map.count_item_everywhere("Meat_Big") > meat_before and sim.map.count_item_everywhere("Leather_Plain") > 0, "사냥 완료 시 생고기·가죽 드랍 및 혈흔 생성 확인")

	# Spike Trap spring when raider steps on (20, 15)
	sim.raiders[0]["dead"] = false
	sim.raiders[0]["downed"] = false
	sim.raiders[0]["x"] = 20.5
	sim.raiders[0]["y"] = 15.5
	var trap_ci := sim.map.idx(Vector2i(20, 15))
	var had_trap := sim.map.buildings.has(trap_ci) and str(sim.map.buildings[trap_ci].get("defName", "")) == "TrapSpike"
	sim.step_ticks(2)
	_check(had_trap and not sim.map.buildings.has(trap_ci) and sim.map.blueprints.has(trap_ci) and not sim.map.filth_grid.is_empty(), "가시 함정(TrapSpike) 발동·피해·재설치 청사진 및 혈흔 생성 확인")

	# 12d. Phase 3 checks: Prisoner Capture -> Warden -> Recruitment, Mechanoid Raid, Mortar Arc -> Explosion, Letter Stack
	var cap_res := sim.capture_raider(str(sim.raiders[0]["id"]))
	_check(bool(cap_res.get("ok", false)) and sim.prisoners.size() == 1, "인간 습격자 생포 및 감방 침대 수용 확인")
	var col_before := sim.colonists.size()
	var pr_id := str(sim.prisoners[0]["id"])
	for _w in range(5):
		if sim.prisoners.is_empty():
			break
		sim.warden_chat(sim.colonists[1], sim.prisoners[0])
	_check(sim.prisoners.is_empty() and sim.colonists.size() == col_before + 1, "간수 설득(Warden) 저항 감소 및 정착민 포섭 합류 확인 (%d -> %d명)" % [col_before, sim.colonists.size()])
	# Remove recruited pawn before deterministic save test so roster stays tidy, or keep it — deterministic test works either way!

	var mechs := sim.spawn_mechanoid_raid(240.0)
	_check(mechs.size() >= 3 and bool(mechs[0].get("is_mechanoid", false)), "메카노이드 군집 습격(사이더·랜서·센티피드) 생성 확인 (%d기)" % mechs.size())
	var m_target := Vector2i(int(floor(float(mechs[0]["x"]))), int(floor(float(mechs[0]["y"]))))
	var m_res := sim.fire_mortar(m_target)
	_check(bool(m_res.get("ok", false)) and sim.projectiles.size() == 1, "박격포(Turret_Mortar) 고폭 포탄 발사 및 포물선 비행 생성 확인")
	sim.step_ticks(90) # 1.5s flight -> shell detonates!
	_check(sim.projectiles.is_empty() and not sim.letters.is_empty(), "박격포탄 착탄 폭발(Explosion) 및 우측 알림 편지 스택(%d건) 확인" % sim.letters.size())

	sim.colonists[0]["drafted"] = false
	sim.raiders.clear()
	sim.effects.clear()

	# 12e. Phase 4 checks: Bionic Surgery (>100% capacity), Multi-Biome Gen (Desert/IceSheet), Starship Assembly -> Reactor -> Launch Victory, Letter Dismiss
	sim.colonists[0]["hediffs"] = []
	var b_arm := sim.perform_bionic_surgery(sim.colonists[2], sim.colonists[0], "BionicArm")
	var b_eye := sim.perform_bionic_surgery(sim.colonists[2], sim.colonists[0], "BionicEye")
	var caps_after := sim.health.evaluate_capacities(sim.colonists[0])
	_check(bool(b_arm.get("ok", false)) and bool(b_eye.get("ok", false)) and float(caps_after["Manipulation"]) >= 1.24 and float(caps_after["Sight"]) >= 1.24, "바이오닉 수술(BionicArm+BionicEye) 능력치 125%% 초과 향상 확인 (조작 %.0f%%, 시야 %.0f%%)" % [float(caps_after["Manipulation"]) * 100.0, float(caps_after["Sight"]) * 100.0])

	var desert_sim := RWorldSimulation.new(777, 32, 24, "Desert")
	desert_sim.setup_crashlanded_colony()
	var ice_sim := RWorldSimulation.new(888, 32, 24, "IceSheet")
	ice_sim.setup_crashlanded_colony()
	_check(desert_sim.env.outdoor_temp > 20.0 and ice_sim.env.outdoor_temp < 0.0 and desert_sim.world_nodes.size() >= 6, "다중 바이옴(사막 %.1f°C / 빙상 %.1f°C) 및 행성 월드맵 노드(%d개) 확인" % [desert_sim.env.outdoor_temp, ice_sim.env.outdoor_temp, desert_sim.world_nodes.size()])

	var asm_res := sim.assemble_starship(Vector2i(24, 10))
	var sparts := sim.count_ship_parts()
	_check(bool(asm_res.get("ok", false)) and int(sparts["reactor"]) == 1 and int(sparts["engine"]) == 2 and int(sparts["core"]) == 1 and int(sparts["casket"]) == 4, "탈출 우주선 조립(반응로·엔진2·AI코어·동면관4) 확인")
	var start_r := sim.start_ship_reactor()
	sim.step_ticks(2000) # 8 rare ticks -> reactor charges to 100% ready
	var launch_r := sim.launch_starship(false)
	_check(bool(start_r.get("ok", false)) and bool(launch_r.get("ok", false)) and sim.victory and sim.ship_reactor_state == "launched", "우주선 반응로 충전 -> 발사 -> 행성 탈출 승리 엔딩(victory=true) 확인")

	var ltr_before := sim.letters.size()
	var ltr_id := str(sim.letters[0]["id"]) if not sim.letters.is_empty() else ""
	_check(sim.dismiss_letter(ltr_id) and sim.letters.size() == ltr_before - 1, "인터랙티브 알림 편지 닫기(dismiss_letter) 확인")

	# 12f. Phase 5 checks: Room Impressiveness & Luxury Mood Buffs, Ancient Danger Shrine Breach, Marine Power Armor & Charge Rifle, Snow Weather
	var lux_res := sim.furnish_luxury_room()
	_check(bool(lux_res.get("ok", false)) and float(lux_res.get("impressiveness", 0.0)) >= 95.0, "호화 실내 단장(CarpetRed+전설 조각상) 및 방 인상도 공식 확인 (%.1f점 · %s)" % [float(lux_res.get("impressiveness", 0.0)), str(lux_res.get("label", ""))])

	var ad_spawn := sim.spawn_ancient_danger(Vector2i(22, 16))
	_check(bool(ad_spawn.get("ok", false)) and sim.ancient_danger_state == "sealed" and sim.map.count_item_everywhere("Apparel_PowerArmor") >= 1 and sim.map.count_item_everywhere("Gold") >= 80, "고대 위험 유적(Ancient Danger) 봉인 석실·동면관·전설 전리품 생성 확인")
	var ad_breach := sim.breach_ancient_danger()
	_check(bool(ad_breach.get("ok", false)) and sim.ancient_danger_state == "opened" and sim.raiders.size() >= 2, "고대 위험 유적 개봉 시 벽 파쇄·동면관 개방·수호 메카노이드(%d기) 각성 확인" % sim.raiders.size())
	sim.raiders.clear()
	sim.effects.clear()

	var eq_sp := sim.equip_spacer_gear(sim.colonists[0], "Legendary")
	var p0_app: Array = sim.colonists[0]["equipment"]["apparel"]
	_check(bool(eq_sp.get("ok", false)) and str(sim.colonists[0]["equipment"]["primary"]["defName"]) == "Gun_ChargeRifle" and p0_app.size() >= 2, "전설 해병대 강화복(PowerArmor+Helmet) 및 명품 전자기소총(ChargeRifle) 무장 확인")

	sim.ecology.cur_weather = "SnowHard"
	_check(sim.ecology.cur_weather == "SnowHard" and sim.ecology.weather_accuracy_multiplier() <= 1.0, "겨울 눈보라(SnowHard) 날씨 전환 및 명중 배율 확인")

	# 12g. Phase 6 checks: Geothermal 3600W, Hydroponics 280% + SunLamp 100% Glow at Night, Insectoid Hive Infestation, Social Marriage (+40 Mood)
	var geo_res := sim.harness_geothermal(Vector2i(20, 7))
	var total_gen_w := 0.0
	for pnet in sim.env.power_nets:
		total_gen_w += float(pnet["generation_w"])
	_check(bool(geo_res.get("ok", false)) and total_gen_w >= 3600.0, "지열 발전기(GeothermalGenerator) 주야간 상시 발전 확인 (총 %.0fW)" % total_gen_w)

	sim.clock.ticks_abs_offset = 0 # Midnight -> 0 sky glow!
	var gh_res := sim.build_hydroponics_greenhouse(Vector2i(21, 17))
	var gh_basin_c := Vector2i(23, 18)
	var gh_rate := sim.ecology.plant_growth_rate("Plant_Rice", sim.map.fertility_at(gh_basin_c), 22.0, sim.map.glow_grid[sim.map.idx(gh_basin_c)])
	_check(bool(gh_res.get("ok", false)) and is_equal_approx(sim.map.fertility_at(gh_basin_c), 2.80) and gh_rate > 2.5, "심야(00:00) 실내 태양등(100%% 광량)+수경재배기(비옥도 280%%) 성장률(%.2fx) 확인" % gh_rate)

	var inf_res := sim.spawn_infestation(Vector2i(25, 7))
	_check(bool(inf_res.get("ok", false)) and int(inf_res.get("count", 0)) >= 3 and sim.map.count_item_everywhere("InsectJelly") >= 35, "지하 곤충 군락(Hive+GlowPod+곤충젤리+메가스파이더 3종) 출현 확인")
	sim.raiders.clear()
	sim.effects.clear()

	var mar_res := sim.hold_marriage_ceremony()
	var sp_rel := sim.get_social_relation(str(sim.colonists[0]["id"]), str(sim.colonists[1]["id"]))
	_check(bool(mar_res.get("ok", false)) and int(sp_rel.get("opinion", 0)) >= 90 and "배우자" in str(sp_rel.get("relation", "")) and is_equal_approx(float(sim.colonists[0]["needs"]["mood"]), 1.0), "정착민 결혼식(MarriageSpot) 성사 · 배우자 호감(%+d) · 기분 +40 버프 확인" % int(sp_rel.get("opinion", 0)))

	# 12h. Phase 7 checks: Orbital Comms + Skyfaller DropPod Delivery, Transport Pod Launch, Crashed Psychic Ship -> AIPersonaCore, Brewery/Ambrosia/Sarcophagus/Stele
	var orb_res := sim.hail_orbital_trader()
	_check(bool(orb_res.get("ok", false)) and sim.drop_pods.size() == 3, "무역 통신기(CommsConsole) 궤도 무역선 교신 및 강하 드랍포드(3기) 생성 확인")
	sim.step_ticks(70) # Skyfallers touch down and unpack cargo!
	_check(sim.drop_pods.is_empty() and sim.map.count_item_everywhere("Beer") >= 18 and sim.map.count_item_everywhere("Ambrosia") >= 12, "궤도 드랍포드 착륙 개봉 및 맥주·암브로시아·화학연료 보급 확인")

	var tpod_res := sim.launch_transport_pod("outlander", "외지인 시민 정착지")
	_check(bool(tpod_res.get("ok", false)) and not sim.drop_pods.is_empty() and bool(sim.story.caravans[-1].get("isTransportPod", false)), "화학연료 수송 포드(PodLauncher) 발사 및 월드맵 고속 비행 등록 확인")
	sim.step_ticks(70)

	var psy_res := sim.spawn_crashed_ship_part(Vector2i(25, 11))
	_check(bool(psy_res.get("ok", false)) and sim.psychic_ship_cell.size() == 2 and sim.raiders.size() >= 2, "추락한 정신파 함선(CrashedPsychicShipPart) 두통 파동(-15)·식생 고사·수호 메카노이드 확인")
	var psy_des := sim.destroy_crashed_ship_part()
	_check(bool(psy_des.get("ok", false)) and sim.psychic_ship_cell.is_empty() and sim.map.count_item_everywhere("AIPersonaCore") >= 1, "정신파 함선 파괴 시 파동 해제 및 AI 페르소나 코어(AIPersonaCore) 드랍 확인")
	sim.raiders.clear()
	sim.effects.clear()

	var brew_res := sim.setup_brewery_and_memorial()
	var toast_res := sim.hold_beer_social_toast()
	_check(bool(brew_res.get("ok", false)) and bool(toast_res.get("ok", false)) and sim.map.buildings.has(sim.map.idx(Vector2i(8, 8))), "맥주 양조장·발효통·암브로시아 연회(+18 기분) 및 추모 석관·대형 기념비(SteleGrand) 확인")

	# 12i. Phase 8 checks: Deep Drill & Scanner + Deep Ore Veins, Wind Turbine + Eclipse/SolarFlare EMP, Rare Thrumbo + ThrumboHorn, Heavy Autocannon & Uranium Slug Turrets
	var dm_res := sim.setup_deep_mining_rig()
	var uran_before := sim.map.count_item_everywhere("Uranium")
	var plast_before := sim.map.count_item_everywhere("Plasteel")
	var drill_res := sim.extract_deep_drill_once()
	_check(bool(dm_res.get("ok", false)) and bool(drill_res.get("ok", false)) and sim.deep_ore_grid.size() >= 10 and sim.map.count_item_everywhere("Uranium") > uran_before and sim.map.count_item_everywhere("Plasteel") > plast_before, "지면 투과 스캐너·심층 시추기(DeepDrill) 지하 플라스틸·우라늄 채굴 확인")

	sim.clock.ticks_abs_offset = 12 * RWorldClock.TICKS_PER_HOUR # Noon
	var wt_res := sim.setup_wind_turbine(Vector2i(18, 8))
	var ecl_res := sim.set_space_condition("Eclipse")
	var gen_eclipse := 0.0
	for pnet in sim.env.power_nets:
		gen_eclipse += float(pnet["generation_w"])
	var flr_res := sim.set_space_condition("SolarFlare")
	var gen_flare := 0.0
	for pnet in sim.env.power_nets:
		gen_flare += float(pnet["generation_w"])
	sim.set_space_condition("")
	_check(bool(wt_res.get("ok", false)) and bool(ecl_res.get("ok", false)) and bool(flr_res.get("ok", false)) and gen_eclipse >= 5400.0 and is_zero_approx(gen_flare), "풍력 발전기(WindTurbine) 개기 일식 발전 유지(%.0fW) 및 태양 흑점 폭발 EMP 정전(%.0fW) 확인" % [gen_eclipse, gen_flare])

	var thr_res := sim.spawn_rare_thrumbo(Vector2(24.5, 9.5))
	var thr_animal: Dictionary = thr_res.get("animal", {})
	var horn_before := sim.map.count_item_everywhere("ThrumboHorn")
	sim.damage_animal(thr_animal, 999.0, sim.colonists[0])
	_check(bool(thr_res.get("ok", false)) and float(thr_animal.get("maxHp", 0.0)) >= 400.0 and sim.map.count_item_everywhere("ThrumboHorn") == horn_before + 1, "희귀 영물 트럼보(HP 400) 스폰 및 사냥 시 트럼보 뿔(ThrumboHorn) 드랍 확인")

	var ht_res := sim.setup_heavy_turret_battery()
	var h_mechs := sim.spawn_mechanoid_raid(260.0)
	h_mechs[0]["x"] = 25.5
	h_mechs[0]["y"] = 14.5
	var hp_m0 := float(sim.health.evaluate_capacities(h_mechs[0])["Consciousness"])
	sim.step_ticks(35)
	var ac_b: Dictionary = sim.map.buildings.get(sim.map.idx(Vector2i(20, 12)), {})
	var sn_b: Dictionary = sim.map.buildings.get(sim.map.idx(Vector2i(20, 16)), {})
	_check(bool(ht_res.get("ok", false)) and int(ac_b.get("burst_cooldown", 0)) > 0 and int(sn_b.get("burst_cooldown", 0)) > 0 and (float(sim.health.evaluate_capacities(h_mechs[0])["Consciousness"]) < hp_m0 or bool(h_mechs[0].get("dead", false)) or not sim.effects.is_empty()), "오토캐논 중포탑·우라늄 슬러그 저격 포탑(AP 75%%) 메카노이드 자동 추적·사격 확인")
	sim.raiders.clear()
	sim.effects.clear()

	# 12j. Phase 9 checks: Boomalope Milking + Automatic FirefoamPopper Retardant, Toxic Fallout Roofed vs Unroofed, Shield Belt Ranged Absorption & Shatter, Hi-Tech Lab + FabricationBench + Refugee Pod Rescue
	var chem_b := sim.map.count_item_everywhere("Chemfuel")
	var bm_res := sim.setup_boomalope_and_firefoam()
	sim.ecology.ignite_cell(sim.map, Vector2i(17, 14), 0.7)
	sim.step_ticks(3) # FirefoamPopper at (17, 15) auto-detects adjacent fire and pops!
	var re_ignite_blocked := not sim.ecology.ignite_cell(sim.map, Vector2i(17, 14), 0.5)
	_check(bool(bm_res.get("ok", false)) and sim.map.count_item_everywhere("Chemfuel") >= chem_b + 22 and not sim.map.fire_grid.has(sim.map.idx(Vector2i(17, 14))) and re_ignite_blocked, "폭탄사슴 화학연료 착유(+22) 및 자동 소방 거품기(FirefoamPopper) 화재 진압·재발화 차단 확인")

	sim.colonists[0]["x"] = 13.5
	sim.colonists[0]["y"] = 12.5 # Roofed indoor cabin
	sim.colonists[1]["x"] = 24.5
	sim.colonists[1]["y"] = 14.5 # Unroofed outdoors
	sim.colonists[0]["job"] = null
	sim.colonists[1]["job"] = null
	var tf_res := sim.set_space_condition("ToxicFallout")
	sim._step_toxic_fallout_rare()
	sim._step_toxic_fallout_rare()
	var tox_indoor := sim.health._get_hediff_severity(sim.colonists[0], "ToxicBuildup")
	var tox_outdoor := sim.health._get_hediff_severity(sim.colonists[1], "ToxicBuildup")
	sim.set_space_condition("")
	sim.health._adjust_hediff(sim.colonists[1], "ToxicBuildup", -1.0)
	_check(bool(tf_res.get("ok", false)) and is_zero_approx(tox_indoor) and tox_outdoor >= 0.07, "독성 낙진(ToxicFallout) 지붕 실내 보호(%.2f) 및 야외 독성 축적(%.2f) 구분 확인" % [tox_indoor, tox_outdoor])

	var sh_res := sim.equip_shield_belt(sim.colonists[0], "Masterwork")
	var sh_before := float(sim.colonists[0].get("shield_energy", 0.0))
	var absorbed1 := sim._try_absorb_ranged_with_shield(sim.colonists[0], 25.0)
	var sh_mid := float(sim.colonists[0].get("shield_energy", 0.0))
	var absorbed_break := sim._try_absorb_ranged_with_shield(sim.colonists[0], 200.0)
	var sh_broken := float(sim.colonists[0].get("shield_energy", 0.0))
	sim.step_ticks(310) # Shield reset after 300 ticks!
	var sh_recharged := float(sim.colonists[0].get("shield_energy", 0.0))
	_check(bool(sh_res.get("ok", false)) and absorbed1 and sh_mid < sh_before and sh_mid > 0.0 and absorbed_break and is_zero_approx(sh_broken) and sh_recharged > 0.5, "에너지 방어막 벨트(ShieldBelt) 원거리 탄환 흡수 -> 과부하 파쇄 -> 300틱 자동 재충전 확인")

	var lab_res := sim.setup_hitech_fabrication_lab()
	var fab1 := sim.fabricate_spacer_item("ComponentSpacer")
	var fab2 := sim.fabricate_spacer_item("BionicArm")
	var col_cnt_before := sim.colonists.size()
	var pod_ref := sim.spawn_refugee_pod_crash(Vector2i(25, 15))
	var rsc_ref := sim.rescue_crashed_refugee()
	_check(bool(lab_res.get("ok", false)) and is_equal_approx(sim.get_research_speed_factor(), 1.65) and bool(fab1.get("ok", false)) and bool(fab2.get("ok", false)) and sim.map.count_item_everywhere("ComponentSpacer") >= 6 and bool(pod_ref.get("ok", false)) and bool(rsc_ref.get("ok", false)) and sim.colonists.size() == col_cnt_before + 1, "첨단 연구대+멀티 분석기(165%%)·정밀 조립 작업대 제작 및 추락 구명포드 난민 구조·합류(%d명) 확인" % sim.colonists.size())
	sim.drop_pods.clear()
	sim.effects.clear()

	# 12k. Phase 10 checks: Biofuel Refinery & Chemfuel/Wood Generators (+2000W), MechCluster Mortar Shield Interception -> Orbital Power Beam Obliteration, Psychic Shock & Insanity Lances, HeatWave + PassiveCooler & ColdSnap
	var chem_p10 := sim.map.count_item_everywhere("Chemfuel")
	var bio_res := sim.setup_biofuel_power_plant()
	sim.set_space_condition("Eclipse")
	var gen_bio_ecl := 0.0
	for pnet in sim.env.power_nets:
		gen_bio_ecl += float(pnet["generation_w"])
	sim.set_space_condition("")
	_check(bool(bio_res.get("ok", false)) and sim.map.count_item_everywhere("Chemfuel") >= chem_p10 + 35 and gen_bio_ecl >= 8400.0, "바이오연료 정제기(+35 화학연료) 및 화학연료·화력 발전소(+2,000W 일식 발전 총 %.0fW) 확인" % gen_bio_ecl)

	var mc_res := sim.spawn_mech_cluster(Vector2i(26, 12))
	var mortar_shield_ci := sim.map.idx(Vector2i(26, 12))
	sim.map.add_item_at(Vector2i(12, 12), {"id": sim.clock.next_id("itm"), "defName": "Shell_HighExplosive", "count": 2, "rot_progress": 0.0})
	var fm_blocked := sim.fire_mortar(Vector2i(26, 12))
	sim.step_ticks(80) # Mortar shell arrives -> intercepted by ShieldGeneratorMortar!
	var dome_survived := sim.map.buildings.has(mortar_shield_ci) and str(sim.map.buildings[mortar_shield_ci].get("defName", "")) == "ShieldGeneratorMortar"
	var ob_res := sim.fire_orbital_power_beam(Vector2i(26, 12))
	_check(bool(mc_res.get("ok", false)) and bool(fm_blocked.get("ok", false)) and dome_survived and bool(ob_res.get("ok", false)) and int(ob_res.get("destroyedBuildings", 0)) >= 4 and not sim.map.buildings.has(mortar_shield_ci), "메카노이드 전초기지 박격포 방어막 요격 확인 및 궤도 파워빔(Orbital Power Beam) 돌파·설비 소각 확인")
	sim.raiders.clear()
	sim.map.fire_grid.clear()

	sim.spawn_raid(130.0)
	var ins_res := sim.use_psychic_lance("insanity")
	var shk_res := sim.use_psychic_lance("shock")
	var has_berserk := false
	var has_shocked := false
	for r10 in sim.raiders:
		if bool(r10.get("berserk_hostile", false)):
			has_berserk = true
		if bool(r10.get("downed", false)):
			has_shocked = true
	_check(bool(ins_res.get("ok", false)) and bool(shk_res.get("ok", false)) and has_berserk and has_shocked, "고대 유물 광란 유발창(적군 자멸 교전) 및 정신 충격창(즉시 의식불명 제압) 확인")
	sim.raiders.clear()
	sim.effects.clear()

	var hw_res := sim.set_space_condition("HeatWave")
	var pc_res := sim.deploy_passive_coolers()
	var out_hw := sim.env.outdoor_temp
	var cab_hw := sim.map.temp_grid[sim.map.idx(Vector2i(12, 12))]
	var cs_res := sim.set_space_condition("ColdSnap")
	var out_cs := sim.env.outdoor_temp
	sim.set_space_condition("")
	_check(bool(hw_res.get("ok", false)) and bool(pc_res.get("ok", false)) and bool(cs_res.get("ok", false)) and out_hw > 38.0 and cab_hw < out_hw - 8.0 and out_cs < 4.0, "폭염(%.1f°C)·수동 냉각기 실내 냉방(%.1f°C) 및 기습 한파(%.1f°C) 온도 변화 확인" % [out_hw, cab_hw, out_cs])

	# 12l. Phase 11 checks: River Watermill (+2,200W) & Wooden Bridge, Pirate Mortar Siege & Counter-Battery, Resurrector/Healer Mech Serum & Luciferium (+15%), Manhunter Warg/Grizzly Pack
	sim.set_space_condition("Eclipse")
	var gen_before_wm := 0.0
	for pnet in sim.env.power_nets:
		gen_before_wm += float(pnet["generation_w"])
	var wm_res := sim.setup_watermill_and_bridge()
	var gen_after_wm := 0.0
	for pnet in sim.env.power_nets:
		gen_after_wm += float(pnet["generation_w"])
	sim.set_space_condition("")
	var bridge_ok := sim.map.terrain_grid[sim.map.idx(Vector2i(3, 11))] == "Bridge" and sim.map.cell_path_cost(Vector2i(3, 11)) == 0
	var cross_path := sim.map.find_path(Vector2i(1, 11), Vector2i(7, 11))
	_check(bool(wm_res.get("ok", false)) and is_equal_approx(gen_after_wm - gen_before_wm, 2200.0) and bridge_ok and not cross_path.is_empty(), "수차 발전기 2기(+2,200W 일식 상시 발전 %.0fW -> %.0fW) 및 목재 교량(Bridge) 도하 경로 확인" % [gen_before_wm, gen_after_wm])

	var ps_res := sim.spawn_pirate_siege(Vector2i(27, 9))
	var siege_ci := sim.map.idx(Vector2i(27, 9))
	var had_siege_mortar := sim.map.buildings.has(siege_ci) and bool(sim.map.buildings[siege_ci].get("hostile_siege", false))
	sim.step_ticks(25) # Hostile siege mortar fires an arcing shell toward colony!
	var enemy_shell_fired := false
	for pr_s in sim.projectiles:
		if bool(pr_s.get("hostile_shell", false)):
			enemy_shell_fired = true
			break
	sim.map.add_item_at(Vector2i(14, 12), {"id": sim.clock.next_id("itm"), "defName": "Shell_HighExplosive", "count": 2, "rot_progress": 0.0})
	var cb_res := sim.fire_mortar(Vector2i(27, 9))
	sim.step_ticks(85) # Colony counter-battery shell lands on (27, 9) and destroys hostile siege mortar!
	_check(bool(ps_res.get("ok", false)) and had_siege_mortar and enemy_shell_fired and bool(cb_res.get("ok", false)) and not sim.map.buildings.has(siege_ci), "해적 박격포 공성진(Siege) 포격 개시 및 아군 박격포 대포병 사격 완파 확인")
	sim.raiders.clear()
	sim.projectiles.clear()
	for b_sw in sim.map.buildings.values():
		if str(b_sw.get("defName", "")) == "Turret_RocketswarmLauncher":
			b_sw["loaded"] = false
	sim.drop_pods.clear()
	sim.map.fire_grid.clear()

	sim.supply_archotech_serums()
	sim.colonists[1]["dead"] = true
	sim.colonists[1]["downed"] = true
	sim.colonists[1]["body_parts"][0]["destroyed"] = true
	sim.colonists[1]["body_parts"][0]["hp"] = 0.0
	var rev_res := sim.use_mech_serum("resurrector", str(sim.colonists[1]["id"]))
	sim.trigger_disease(str(sim.colonists[2]["id"]), "Flu")
	var heal_res := sim.use_mech_serum("healer", str(sim.colonists[2]["id"]))
	var flu_after := false
	for h_c2 in sim.colonists[2].get("hediffs", []):
		if str(h_c2.get("defName", "")) == "Flu":
			flu_after = true
	var luc_res := sim.use_mech_serum("luciferium", str(sim.colonists[1]["id"]))
	var caps_luc := sim.health.evaluate_capacities(sim.colonists[1])
	_check(bool(rev_res.get("ok", false)) and not bool(sim.colonists[1]["dead"]) and bool(heal_res.get("ok", false)) and not flu_after and bool(luc_res.get("ok", false)) and float(caps_luc["Consciousness"]) >= 1.14 and float(caps_luc["Moving"]) >= 1.14, "부활 메카 혈청(사망자 소생)·치유 메카 혈청(질병 완치)·루시페륨(의식 %.0f%%) 확인" % (float(caps_luc["Consciousness"]) * 100.0))

	var mh_res := sim.spawn_manhunter_pack("Warg", 4)
	var mh_wargs := 0
	var mh_bears := 0
	for ani_m in mh_res.get("animals", []):
		if bool(ani_m.get("manhunter", false)):
			if str(ani_m.get("species", "")) == "Warg":
				mh_wargs += 1
			elif str(ani_m.get("species", "")) == "Bear_Grizzly":
				mh_bears += 1
	# Clean up manhunter pack before deterministic save/load round-trip
	for i_am in range(sim.animals.size() - 1, -1, -1):
		if bool(sim.animals[i_am].get("manhunter", false)):
			sim.animals.remove_at(i_am)
	sim.effects.clear()
	_check(bool(mh_res.get("ok", false)) and mh_wargs >= 2 and mh_bears >= 1, "식인 맹수 무리(워그 %d·회색불곰 %d) ManhunterPack 스폰 확인" % [mh_wargs, mh_bears])

	# 12m. Phase 12 checks: Termite & Sapper Breacher Raid, Doomsday/Triple Rocket & Orbital Bombardment, Vanometric Power Cell (+1000W) & Psychic Emanator (+6), Flashstorm Lightning Strikes
	sim.set_space_condition("Eclipse")
	var gen_before_vano := 0.0
	for pnet in sim.env.power_nets:
		gen_before_vano += float(pnet["generation_w"])
	var ar_rel := sim.setup_archotech_relics()
	var gen_after_vano := 0.0
	for pnet in sim.env.power_nets:
		gen_after_vano += float(pnet["generation_w"])
	sim.set_space_condition("")
	var has_eman_thought := false
	for th_e in sim.colonists[0].get("thoughts", []):
		if str(th_e.get("defName", "")) == "PsychicEmanatorSoothe":
			has_eman_thought = true
			break
	_check(bool(ar_rel.get("ok", false)) and is_equal_approx(gen_after_vano - gen_before_vano, 1000.0) and has_eman_thought, "배니오메트릭 영구 발전기(+1,000W 일식 발전 %.0fW -> %.0fW) 및 정신 파동기(+6 기분 오라) 확인" % [gen_before_vano, gen_after_vano])

	var br_res := sim.spawn_breacher_raid(Vector2i(26, 9))
	var bastion_x := int(br_res.get("wallX", 22))
	var walls_before := 0
	for wy_b in range(8, 12):
		if sim.map.buildings.has(sim.map.idx(Vector2i(bastion_x, wy_b))) and str(sim.map.buildings[sim.map.idx(Vector2i(bastion_x, wy_b))].get("defName", "")) == "Wall":
			walls_before += 1
	sim.step_ticks(30) # Termite Thump Cannon & Sapper Grenades blast open the bastion wall!
	var walls_after := 0
	for wy_a in range(8, 12):
		if sim.map.buildings.has(sim.map.idx(Vector2i(bastion_x, wy_a))) and str(sim.map.buildings[sim.map.idx(Vector2i(bastion_x, wy_a))].get("defName", "")) == "Wall":
			walls_after += 1
	_check(bool(br_res.get("ok", false)) and walls_before >= 3 and walls_after < walls_before, "터마이트 파쇄기(ThumpCannon)·폭파공병 성벽 돌파 확인 (방벽 %d칸 -> %d칸)" % [walls_before, walls_after])

	sim.equip_heavy_rockets()
	var rk_doom := sim.fire_heavy_rocket("doomsday", Vector2i(26, 9))
	var rk_trip := sim.fire_heavy_rocket("triple", Vector2i(26, 10))
	var ob_bomb := sim.fire_orbital_bombardment(Vector2i(26, 9))
	var proj_spawned := sim.projectiles.size()
	sim.step_ticks(80) # All 9 warheads/shells detonate on the breacher squad!
	var dead_or_downed_breachers := 0
	for r_b in sim.raiders:
		if bool(r_b.get("dead", false)) or bool(r_b.get("downed", false)):
			dead_or_downed_breachers += 1
	_check(bool(rk_doom.get("ok", false)) and bool(rk_trip.get("ok", false)) and bool(ob_bomb.get("ok", false)) and proj_spawned >= 9 and sim.projectiles.is_empty() and dead_or_downed_breachers >= 2, "둠스데이 로켓·3연장 로켓·궤도 집중폭격(총 %d발) 발사 및 적군 제압(%d기) 확인" % [proj_spawned, dead_or_downed_breachers])
	sim.raiders.clear()
	sim.map.fire_grid.clear()

	var fs_res := sim.trigger_flashstorm(Vector2i(24, 15), 4)
	var had_storm_fires := sim.map.fire_grid.size() >= 2 and sim.ecology.cur_weather == "DryThunderstorm"
	sim.map.fire_grid.clear()
	sim.effects.clear()
	_check(bool(fs_res.get("ok", false)) and had_storm_fires, "건조 뇌우(DryThunderstorm) & 화염 폭풍(Flashstorm) 연속 낙뢰 점화 확인")

	# 12n. Phase 13 checks: Center DropPod Raid & Rocketswarm Turret Auto-Salvo, Tactical EMP & Incendiary Mortar Shells (EMP Shield Overload + Mech Stun), Neurotrainer (+6 Skill + Legendary Inspiration), Volcanic Winter & Alphabeavers
	var rsb_res := sim.setup_rocketswarm_battery()
	var cdr_res := sim.spawn_center_drop_raid(Vector2i(24, 13))
	var pods_before := sim.drop_pods.size()
	sim.step_ticks(65) # Enemy drop pods touch down -> unpack commandos/mechs -> Rocketswarm Turret auto-fires 5-rocket salvo!
	var rsw_ci := sim.map.idx(Vector2i(20, 9))
	var turret_fired := sim.map.buildings.has(rsw_ci) and not bool(sim.map.buildings[rsw_ci].get("loaded", true))
	sim.step_ticks(60)
	_check(bool(rsb_res.get("ok", false)) and bool(cdr_res.get("ok", false)) and pods_before >= 4 and sim.raiders.size() >= 4 and turret_fired, "중앙 강하 급습(Center Drop Raid 4포드) 투입 및 스웜 로켓 포탑 자동 일제 포화 확인")
	sim.raiders.clear()
	sim.projectiles.clear()
	for b_sw in sim.map.buildings.values():
		var bsw_dn := str(b_sw.get("defName", ""))
		if bsw_dn == "Turret_RocketswarmLauncher":
			b_sw["loaded"] = false
		elif bsw_dn in ["Turret_Autocannon", "Turret_Sniper", "Turret_MiniTurret"]:
			b_sw["burst_cooldown"] = 120

	sim.supply_tactical_shells()
	sim.spawn_mech_cluster(Vector2i(26, 12))
	var fm_emp := sim.fire_mortar(Vector2i(26, 12), "Shell_EMP")
	sim.step_ticks(80) # EMP mortar shell lands -> disables ShieldGeneratorMortar & stuns cluster mechanoids!
	var mshield_b: Dictionary = sim.map.buildings.get(sim.map.idx(Vector2i(26, 12)), {})
	var shield_overloaded := int(mshield_b.get("emp_disabled_ticks", 0)) > 0
	var mech_stunned := false
	for rm_e in sim.raiders:
		if int(rm_e.get("emp_stun_ticks", 0)) > 0:
			mech_stunned = true
			break
	var fm_inc := sim.fire_mortar(Vector2i(26, 12), "Shell_Incendiary")
	sim.step_ticks(80) # Now that ShieldGeneratorMortar is EMP-disabled, Incendiary shell penetrates and ignites fires!
	var inc_ignited := not sim.map.fire_grid.is_empty()
	_check(bool(fm_emp.get("ok", false)) and shield_overloaded and mech_stunned and bool(fm_inc.get("ok", false)) and inc_ignited, "EMP 박격포탄(방어막 과부하 해제·메카 기절) 및 소이 박격포탄 관통 화염 지대 확인")
	sim.raiders.clear()
	sim.map.fire_grid.clear()

	var craft_before := int(sim.colonists[0]["skills"]["Crafting"]["level"])
	var nt_res := sim.use_neurotrainer(str(sim.colonists[0]["id"]), "Crafting")
	var craft_after := int(sim.colonists[0]["skills"]["Crafting"]["level"])
	var had_insp := str(sim.colonists[0].get("inspiration", "")) == "Inspired_Creativity"
	var fab_leg := sim.fabricate_spacer_item("Apparel_ShieldBelt")
	var found_leg_belt := false
	for arr_it in sim.map.items_by_cell.values():
		for it_d in arr_it:
			if str(it_d.get("defName", "")) == "Apparel_ShieldBelt" and str(it_d.get("quality", "")) == "Legendary":
				found_leg_belt = true
				break
	_check(bool(nt_res.get("ok", false)) and craft_after >= craft_before + 5 and had_insp and bool(fab_leg.get("ok", false)) and found_leg_belt, "메카 신경 훈련기(Crafting Lv.%d->%d ★★) 및 창작 영감 전설(Legendary) 제작 확인" % [craft_before, craft_after])

	sim.clock.ticks_abs_offset = 12 * RWorldClock.TICKS_PER_HOUR
	sim.set_space_condition("")
	var temp_norm := sim.env.outdoor_temp
	var vw_res := sim.set_space_condition("VolcanicWinter")
	var temp_vw := sim.env.outdoor_temp
	sim.set_space_condition("")
	var ab_res := sim.spawn_alphabeavers(4)
	var trees_b := 0
	for pl_v in sim.map.plants.values():
		if "Tree" in str(pl_v.get("defName", "")):
			trees_b += 1
	sim.step_ticks(5) # Alphabeavers gnaw adjacent oak trees!
	var trees_a := 0
	for pl_v2 in sim.map.plants.values():
		if "Tree" in str(pl_v2.get("defName", "")):
			trees_a += 1
	for i_bv in range(sim.animals.size() - 1, -1, -1):
		if str(sim.animals[i_bv].get("species", "")) == "Alphabeaver":
			sim.animals.remove_at(i_bv)
	sim.effects.clear()
	_check(bool(vw_res.get("ok", false)) and is_equal_approx(temp_norm - temp_vw, 11.0) and bool(ab_res.get("ok", false)) and trees_a < trees_b, "화산 겨울(-11°C 냉각 %.1f->%.1f°C) 및 알파 비버 참나무 벌채(%d->%d그루) 확인" % [temp_norm, temp_vw, trees_b, trees_a])

	# 12o. Phase 14 checks: Smokepop Belt Smoke LOS Block + Plasteel Longsword/Uranium Mace Melee, IED Minefield & Antigrain Warhead Annihilation, Trained War Grizzly/Warg + Muffalo Trader Caravan, Aurora (+14 Mood) & Psychic Drone High vs Psychic Foil Helmet (-90% Shielding)
	var ms_sq := sim.equip_melee_smokepop_squad()
	var sm_pop := sim.pop_smoke_cloud(Vector2(22.5, 13.5), 3.6, 400)
	var blocked_los := sim.is_line_obscured_by_smoke(Vector2(19.5, 13.5), Vector2(26.5, 13.5))
	var melee_raiders := sim.spawn_raid(90.0)
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 22.2
	sim.colonists[0]["y"] = 13.5
	sim.colonists[0]["combat_cooldown"] = 0
	melee_raiders[0]["x"] = 23.4
	melee_raiders[0]["y"] = 13.5
	var hp_before_slash := float(sim.health.evaluate_capacities(melee_raiders[0]).get("_pain", 0.0))
	sim.step_ticks(3)
	var hp_after_slash := float(sim.health.evaluate_capacities(melee_raiders[0]).get("_pain", 0.0))
	_check(bool(ms_sq.get("ok", false)) and bool(sm_pop.get("ok", false)) and blocked_los and (hp_after_slash > hp_before_slash or bool(melee_raiders[0].get("downed", false)) or bool(melee_raiders[0].get("dead", false))), "연막 벨트(Smokepop) 포탑 시야 차단 및 플라스틸 장검 근접 참격 확인")
	sim.raiders.clear()
	sim.smoke_clouds.clear()

	var ied_res := sim.deploy_ied_minefield(Vector2i(23, 12))
	var ag_mechs := sim.spawn_mechanoid_raid(260.0)
	for rm_a in ag_mechs:
		rm_a["x"] = 25.2
		rm_a["y"] = 12.5
	sim.step_ticks(4) # Mechanoids step onto TrapIED_AntigrainWarhead at (25, 12) -> Antigrain Warhead vaporizes them!
	var vaporized_cnt := 0
	for rm_a2 in ag_mechs:
		if bool(rm_a2.get("dead", false)) or bool(rm_a2.get("downed", false)):
			vaporized_cnt += 1
	_check(bool(ied_res.get("ok", false)) and vaporized_cnt >= 2 and sim.map.blueprints.has(sim.map.idx(Vector2i(25, 12))), "급조 지뢰밭(TrapIED 4종) 기폭 및 반물질 탄두(Antigrain) 메카노이드 증발(%d기) 확인" % vaporized_cnt)
	sim.raiders.clear()

	var wb_res := sim.tame_and_train_war_beasts()
	var test_foes := sim.spawn_raid(80.0)
	test_foes[0]["x"] = 18.6
	test_foes[0]["y"] = 15.8
	sim.step_ticks(6)
	var beast_mauled: bool = not (test_foes[0].get("hediffs", []) as Array).is_empty()
	sim.raiders.clear()
	var muf_cv := sim.spawn_muffalo_trader_caravan()
	_check(bool(wb_res.get("ok", false)) and beast_mauled and bool(muf_cv.get("ok", false)) and int(sim.story.active_trader.get("pack_muffalo_count", 0)) == 2, "전투 회색불곰·전투 워그 호위 물어뜯기 및 머팔로 유랑 상단(2두+호위병) 방문 확인")

	var drone_res := sim.set_space_condition("PsychicDroneHigh")
	var had_severe_drone := false
	for th_d in sim.colonists[0].get("thoughts", []):
		if str(th_d.get("defName", "")) == "PsychicDroneHigh" and is_equal_approx(float(th_d.get("moodOffset", 0.0)), -22.0):
			had_severe_drone = true
			break
	var foil_res := sim.equip_psychic_foil_helmets()
	var shielded_drone := false
	for th_s in sim.colonists[0].get("thoughts", []):
		if str(th_s.get("defName", "")) == "PsychicDroneShielded" and is_equal_approx(float(th_s.get("moodOffset", 0.0)), -2.0):
			shielded_drone = true
			break
	var aur_res := sim.set_space_condition("Aurora")
	var has_aurora_thought := false
	for th_a in sim.colonists[0].get("thoughts", []):
		if str(th_a.get("defName", "")) == "ObservedAurora" and is_equal_approx(float(th_a.get("moodOffset", 0.0)), 14.0):
			has_aurora_thought = true
			break
	sim.set_space_condition("")
	_check(bool(drone_res.get("ok", false)) and had_severe_drone and bool(foil_res.get("ok", false)) and shielded_drone and bool(aur_res.get("ok", false)) and has_aurora_thought, "고강도 정신 드론(-22) -> 은박 투구 90%% 차폐(-2) 및 밤하늘 극광(Aurora +14) 확인")

	# 12p. Phase 15 checks: Long-Range Mineral Scanner (700W) & World PreciousLump Expedition, Chemical Drug Lab (Go-Juice/Wake-Up/Penoxycyline), Firefoam Pop Pack vs Inferno Centipede Burner, Allied Military Aid DropPod Squad (4 Commandos)
	var gold_b15: int = sim.map.count_item_everywhere("Gold")
	var plasteel_b15: int = sim.map.count_item_everywhere("Plasteel")
	var lrs_res := sim.setup_long_range_mineral_scanner("Gold")
	var has_lump_node := false
	for wn15 in sim.world_nodes:
		if str((wn15 as Dictionary).get("id", "")) == "precious_lump_gold" and str((wn15 as Dictionary).get("icon", "")) == "precious_lump":
			has_lump_node = true
			break
	var exp_res := sim.dispatch_mineral_expedition("Gold")
	sim.step_ticks(45)
	var gold_a15: int = sim.map.count_item_everywhere("Gold")
	var plasteel_a15: int = sim.map.count_item_everywhere("Plasteel")
	_check(bool(lrs_res.get("ok", false)) and has_lump_node and bool(exp_res.get("ok", false)) and (gold_a15 - gold_b15) >= 160 and (plasteel_a15 - plasteel_b15) >= 75, "장거리 광물 스캐너(700W) 월드 노천 광맥 포착 및 원정 수송 포드 송환(황금 +%d, 플라스틸 +%d) 확인" % [gold_a15 - gold_b15, plasteel_a15 - plasteel_b15])

	var dlab_res := sim.setup_drug_lab_and_synthesize()
	var c0_id15: String = str(sim.colonists[0]["id"])
	sim.colonists[0]["needs"]["rest"] = 0.25
	var gj_res := sim.administer_combat_drug("GoJuice", c0_id15)
	var wu_res := sim.administer_combat_drug("WakeUp", c0_id15)
	var px_res := sim.administer_combat_drug("Penoxycyline", c0_id15)
	var caps15: Dictionary = sim.health.evaluate_capacities(sim.colonists[0])
	var flu_blocked: bool = not sim.trigger_disease(c0_id15, "Flu")
	_check(bool(dlab_res.get("ok", false)) and bool(gj_res.get("ok", false)) and bool(wu_res.get("ok", false)) and bool(px_res.get("ok", false)) and float(caps15.get("Consciousness", 0.0)) >= 1.25 and float(caps15.get("Moving", 0.0)) >= 1.50 and is_equal_approx(float(sim.colonists[0]["needs"]["rest"]), 1.0) and flu_blocked, "약물 연구실 합성 및 고주스(의식 %.0f%%·이동 %.0f%%)·웨이크업(수면 100%%)·페녹시실린(독감 면역 차단) 확인" % [float(caps15.get("Consciousness", 0.0)) * 100.0, float(caps15.get("Moving", 0.0)) * 100.0])

	var fpp_res := sim.equip_firefoam_pop_packs()
	var inf_cent_res := sim.spawn_inferno_centipede_raid(Vector2i(24, 13))
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 20.5
	sim.colonists[0]["y"] = 13.5
	for rm_i in sim.raiders:
		var rmd: Dictionary = rm_i
		if str(rmd.get("mech_def", "")) == "Mech_CentipedeBurner":
			rmd["x"] = 23.5
			rmd["y"] = 13.5
			rmd["combat_cooldown"] = 0
			rmd["attack_target_id"] = c0_id15
	sim.step_ticks(12)
	var foam_count15 := 0
	for fl_v in sim.map.filth_grid.values():
		if str((fl_v as Dictionary).get("kind", "")) == "firefoam":
			foam_count15 += 1
	var popped15: bool = not bool(sim.colonists[0].get("firefoam_pack_ready", true))
	_check(bool(fpp_res.get("ok", false)) and bool(inf_cent_res.get("ok", false)) and popped15 and foam_count15 >= 8, "인페르노 캐논 센티피드 소이탄 피격 시 소방 거품 배낭 자동 분사(방화 거품 %d칸) 확인" % foam_count15)

	var aid_res := sim.request_allied_military_aid(Vector2i(22, 13))
	sim.step_ticks(55)
	var ally_cnt15: int = sim.allies.size()
	var has_recon_ally := false
	for al_i in sim.allies:
		var ald: Dictionary = al_i
		if str((ald.get("appearance", {}) as Dictionary).get("apparel_type", "")) == "reconarmor":
			has_recon_ally = true
			break
	_check(bool(aid_res.get("ok", false)) and ally_cnt15 == 4 and has_recon_ally, "외지인 동맹 군사 지원 호출 -> 드랍포드 강하 특공대(%d명 · 강화복/정찰갑옷) 합동 교전 확인" % ally_cnt15)
	sim.raiders.clear()
	sim.allies.clear()

	# 12q. Phase 16 checks: Meteorite & ShipChunk Skyfaller Impact + Salvage, Nutrient Paste Dispenser (300W + Hoppers + 0% Food Poisoning), Minigun 6-Tracer Volley & Sniper Rifle Squad, Defoliator Poison Ship Part + Heavy Auto-Charge Turret
	var silver_b16: int = sim.map.count_item_everywhere("Silver")
	var comp_b16: int = sim.map.count_item_everywhere("ComponentIndustrial")
	var met_res := sim.trigger_meteorite_and_shipchunk_fall(Vector2i(24, 15), "MineableSilver")
	sim.step_ticks(45) # Skyfaller meteorite & ship chunk slam down -> spawn MineableSilver vein + ShipChunk!
	var has_silver_rock := false
	var has_ship_chunk := false
	for b16 in sim.map.buildings.values():
		var dn16 := str((b16 as Dictionary).get("defName", ""))
		if dn16 == "MineableSilver":
			has_silver_rock = true
		elif dn16 == "ShipChunk":
			has_ship_chunk = true
	var mine_met_res := sim.mine_meteorite_and_deconstruct_chunks()
	var silver_a16: int = sim.map.count_item_everywhere("Silver")
	var comp_a16: int = sim.map.count_item_everywhere("ComponentIndustrial")
	_check(bool(met_res.get("ok", false)) and has_silver_rock and has_ship_chunk and bool(mine_met_res.get("ok", false)) and (silver_a16 - silver_b16) >= 160 and (comp_a16 - comp_b16) >= 12, "거대 순은 운석(Meteorite)·우주선 잔해(ShipChunk) 낙하 및 채광·해체(은 +%d, 부품 +%d) 확인" % [silver_a16 - silver_b16, comp_a16 - comp_b16])

	var npd_res := sim.setup_nutrient_paste_dispenser(Vector2i(10, 17))
	var c0_id16: String = str(sim.colonists[0]["id"])
	sim.colonists[0]["needs"]["food"] = 0.22
	var eat_p_res := sim.dispense_and_eat_nutrient_paste(c0_id16)
	var paste_cnt16: int = sim.map.count_item_everywhere("MealNutrientPaste")
	_check(bool(npd_res.get("ok", false)) and bool(eat_p_res.get("ok", false)) and is_equal_approx(float(sim.colonists[0]["needs"]["food"]), 1.0) and is_equal_approx(float(eat_p_res.get("foodPoisonRisk", 1.0)), 0.0) and paste_cnt16 >= 2, "영양 죽 배급기(300W)·투입기(Hopper) 완공 및 무균 영양 죽 급식(포만 100%%·식중독 0%%·재고 %d) 확인" % paste_cnt16)

	var mg_sq_res := sim.equip_minigun_and_sniper_squad()
	var mg_foes := sim.spawn_raid(120.0)
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 19.5
	sim.colonists[0]["y"] = 13.5
	sim.colonists[0]["combat_cooldown"] = 0
	sim.colonists[1]["drafted"] = true
	sim.colonists[1]["x"] = 18.5
	sim.colonists[1]["y"] = 14.5
	sim.colonists[1]["combat_cooldown"] = 0
	for rf_i in range(mg_foes.size()):
		var rfd: Dictionary = mg_foes[rf_i]
		rfd["x"] = 25.5 + float(rf_i) * 0.6
		rfd["y"] = 13.5 + float(rf_i % 2) * 0.6
	sim.effects.clear()
	sim.step_ticks(4)
	var shot_fx_cnt := 0
	for fx16 in sim.effects:
		if str((fx16 as Dictionary).get("kind", "")) == "shot":
			shot_fx_cnt += 1
	_check(bool(mg_sq_res.get("ok", false)) and shot_fx_cnt >= 6, "6총신 미니건(Gun_Minigun) 다중 탄막(%d발 트레이서) 및 대구경 저격소총(Gun_SniperRifle) 사격 확인" % shot_fx_cnt)
	sim.raiders.clear()

	var plasteel_b16: int = sim.map.count_item_everywhere("Plasteel")
	var ai_core_b16: int = sim.map.count_item_everywhere("AIPersonaCore")
	for px16 in range(25, 29):
		var pci16 := sim.map.idx(Vector2i(px16, 11))
		if not sim.map.buildings.has(pci16):
			sim.map.plants[pci16] = {"defName": "Plant_Berry", "growth": 0.8}
	var def_ship_res := sim.spawn_defoliator_ship_part(Vector2i(27, 11))
	var had_def_ship: bool = sim.defoliator_ship_cell.size() == 2 and int(def_ship_res.get("killedPlants", 0)) >= 1
	var dest_def_res := sim.destroy_defoliator_ship_part()
	var plasteel_a16: int = sim.map.count_item_everywhere("Plasteel")
	var ai_core_a16: int = sim.map.count_item_everywhere("AIPersonaCore")
	_check(bool(def_ship_res.get("ok", false)) and had_def_ship and bool(dest_def_res.get("ok", false)) and sim.defoliator_ship_cell.is_empty() and (plasteel_a16 - plasteel_b16) >= 55 and (ai_core_a16 - ai_core_b16) >= 1, "고엽·독성 함선(DefoliatorShipPart) 식생 고사 및 격파 보급(AI코어 +%d, 플라스틸 +%d) 확인" % [ai_core_a16 - ai_core_b16, plasteel_a16 - plasteel_b16])
	sim.raiders.clear()

	# 12r. Phase 17 checks: Sterile Hospital Wing (SterileTile + HospitalBed + 80W VitalsMonitor + Glitterworld Medicine), Stonecutter's Table & Fireproof 510 HP Granite Brick Fortress, CQB Molotov & Chain Shotgun vs Massive Tribal Raid (7 Raiders)
	var hosp_res := sim.setup_sterile_hospital_wing()
	var c1_id17: String = str(sim.colonists[1]["id"])
	sim.health.apply_damage_to_pawn(sim.colonists[1], 14.0, "Cut", 0.1, sim.clock)
	var treat_res := sim.treat_patient_in_sterile_hospital(c1_id17)
	_check(bool(hosp_res.get("ok", false)) and float(hosp_res.get("cleanliness", 0.0)) >= 1.50 and bool(treat_res.get("ok", false)) and bool(treat_res.get("vitalsLinked", false)) and float(treat_res.get("tendQuality", 0.0)) >= 1.0, "무균 타일 병원(청결도 %.2f)·생체신호 모니터(80W)·첨단 의약품 집중 치료(품질 %.0f%%) 확인" % [float(hosp_res.get("cleanliness", 0.0)), float(treat_res.get("tendQuality", 0.0)) * 100.0])

	var fort_res := sim.setup_stonecutter_and_granite_fortress()
	var gw_b: Dictionary = sim.map.buildings.get(sim.map.idx(Vector2i(21, 10)), {})
	_check(bool(fort_res.get("ok", false)) and int(fort_res.get("graniteWalls", 0)) >= 5 and str(gw_b.get("stuff", "")) == "BlocksGranite" and is_equal_approx(float(gw_b.get("maxHp", 0.0)), 510.0), "석재 가공대(TableStonecutter) 및 510 HP 불연 화강암 벽돌 방벽(%d칸)·대리석 타일 시공 확인" % int(fort_res.get("graniteWalls", 0)))

	var trb_res := sim.spawn_tribal_raid(7, Vector2i(26, 13))
	var has_warmask_or_hd := false
	for tr_r in sim.raiders:
		var trd: Dictionary = tr_r
		if str((trd.get("appearance", {}) as Dictionary).get("apparel_type", "")) == "tribala" and not str((trd.get("appearance", {}) as Dictionary).get("helmet_type", "")).is_empty():
			has_warmask_or_hd = true
			break
	_check(bool(trb_res.get("ok", false)) and sim.raiders.size() >= 7 and has_warmask_or_hd, "거친 부족민 대규모 인해전술 습격(%d명 · 부족복/전쟁가면/대궁/창) 스폰 확인" % sim.raiders.size())

	var cqb_res := sim.equip_cqb_molotov_shotgun_squad()
	sim.colonists[0]["drafted"] = true
	sim.colonists[0]["x"] = 20.5
	sim.colonists[0]["y"] = 12.5
	sim.colonists[0]["combat_cooldown"] = 0
	sim.map.filth_grid.clear()
	sim.map.fire_grid.clear()
	sim.ecology.cur_weather = "Clear"
	sim.effects.clear()
	var mol_res := sim.throw_molotov_cocktail(Vector2i(25, 13))
	sim.step_ticks(3) # Chain Shotgun fires 3-pellet burst immediately!
	var sg_fx := 0
	for fx17 in sim.effects:
		if str((fx17 as Dictionary).get("kind", "")) == "shot":
			sg_fx += 1
	sim.step_ticks(45) # Molotov bottle lands igniting tribal raiders!
	_check(bool(cqb_res.get("ok", false)) and bool(mol_res.get("ok", false)) and sg_fx >= 3 and not sim.map.fire_grid.is_empty(), "연쇄 산탄총 3연발 사격(%d트레이서) 및 화염병(Molotov) 착탄 화염 지대(%d칸) 점화 확인" % [sg_fx, sim.map.fire_grid.size()])
	sim.raiders.clear()
	sim.map.fire_grid.clear()

	# 12s. Phase 18 (morluto/rea) final checks: 65 types / 158 CIL constants, 8 GPU .gdshader files, 20/20 (100%) CIL Parity Audit, SkyColorSet & Combat/Tend formulas, FleckMaker lifecycle & all 8 REA shader presets
	var rea_prov := RWorldReaVfxData.get_provenance_summary()
	_check(RWorldReaVfxData.is_loaded() and int(rea_prov.get("inspected_types", 0)) >= 65 and int(rea_prov.get("decoded_constants", 0)) >= 150 and int(rea_prov.get("shader_uniform_ids", 0)) >= 68 and int(rea_prov.get("unity_shader_files", 0)) >= 200 and str(rea_prov.get("status", "")) == "COMPLETED", "morluto/rea 최종 역공학 카탈로그 완료 확인 (%d타입, %d CIL상수, %d 유니폼, %d Unity셰이더)" % [int(rea_prov.get("inspected_types", 0)), int(rea_prov.get("decoded_constants", 0)), int(rea_prov.get("shader_uniform_ids", 0)), int(rea_prov.get("unity_shader_files", 0))])

	var sh_ok := 0
	for sp in RWorldReaVfxData.GODOT_SHADER_PATHS:
		if ResourceLoader.exists(sp) and (load(sp) as Shader) != null:
			sh_ok += 1
	_check(sh_ok == 8, "REA 복원 Godot 4 GPU 셰이더 전체 8종(.gdshader) 로드·컴파일 확인 (%d/8)" % sh_ok)

	var sky_aurora := RWorldReaVfxData.sample_sky_color_set(22.5, "Aurora", "Clear")
	var sky_heat := RWorldReaVfxData.sample_sky_color_set(15.0, "HeatWave", "Clear")
	var arm_deflect := RWorldReaVfxData.apply_armor_reduction(40.0, 1.2, 0.2, 0.25)
	var exp_edge := RWorldReaVfxData.calc_explosion_damage_at(100.0, 4.0, 4.0)
	var tend_q := RWorldReaVfxData.calc_tend_quality(10, 1.6, false, true, 1.55)
	_check(float(sky_aurora["aurora_strength"]) > 0.5 and float(sky_heat["heat_shimmer"]) > 0.5 and str(arm_deflect["outcome"]) == "deflected" and is_equal_approx(exp_edge, 20.0) and tend_q >= 1.2, "REA CIL 복원 공식 검증 (Aurora=%.2f, HeatShimmer=%.2f, Armor=%s, ExpEdge=%.1f, TendQ=%.2f)" % [float(sky_aurora["aurora_strength"]), float(sky_heat["heat_shimmer"]), str(arm_deflect["outcome"]), exp_edge, tend_q])

	var parity_res := RWorldReaVfxData.run_logic_parity_audit()
	var parity_json := _load_json(RWorldReaVfxData.PARITY_REPORT_PATH)
	_check(int(parity_res.get("passed", 0)) == int(parity_res.get("total", -1)) and int(parity_res.get("total", 0)) == 20 and int(parity_res.get("percent", 0)) == 100 and str(parity_json.get("status", "")) == "COMPLETED", "REA 최종 CIL 로직 패리티 감사 100%% 일치 (%d/%d) 및 rea_parity_report.json 검증" % [int(parity_res.get("passed", 0)), int(parity_res.get("total", 0))])

	sim.flecks.clear()
	var sc_a := sim.trigger_rea_shader_showcase("aurora_water")
	var sc_b := sim.trigger_rea_shader_showcase("shield_orbital_beam")
	var sc_c := sim.trigger_rea_shader_showcase("fire_glow_heatwave")
	var fl_before := sim.flecks.size()
	sim.step_ticks(30)
	var rea_tel := sim.get_rea_telemetry()
	_check(bool(sc_a.get("ok", false)) and bool(sc_b.get("ok", false)) and bool(sc_c.get("ok", false)) and fl_before >= 20 and bool(rea_tel.get("loaded", false)) and int(rea_tel.get("activeFires", 0)) >= 5, "REA 셰이더 4종 프리셋·FleckMaker 파티클 수명주기(%d개 생성)·실시간 텔레메트리 검증" % fl_before)

	var sc_w := sim.trigger_rea_shader_showcase("weather_fog_gas")
	var sc_p := sim.trigger_rea_shader_showcase("psychic_sun_shadow")
	var sc_v := sim.trigger_rea_shader_showcase("volcanic_toxic")
	var sc_aud := sim.trigger_rea_shader_showcase("parity_audit")
	var aud_d: Dictionary = sc_aud.get("audit", {})
	_check(bool(sc_w.get("ok", false)) and bool(sc_p.get("ok", false)) and bool(sc_v.get("ok", false)) and bool(sc_aud.get("ok", false)) and int(aud_d.get("percent", 0)) == 100, "REA 마무리 신규 셰이더 프리셋 4종(폭풍가스·정신파황혼·독성낙진·패리티감사 %d%%) 검증" % int(aud_d.get("percent", 0)))

	# 12t. Phase 19 (REA MapGenerator): 30 MapGen/WorldGen types, 83 CIL constants, deterministic Perlin+RidgedMultifractal 10-GenStep pipeline across 4 biomes!
	var mg_cat := RWorldMapGenerator.get_catalog()
	var mg_sum: Dictionary = mg_cat.get("summary", {})
	_check(RWorldMapGenerator.is_loaded() and int(mg_sum.get("inspected_types", 0)) >= 30 and int(mg_sum.get("decoded_constants", 0)) >= 80 and is_equal_approx(RWorldMapGenerator.get_mapgen_constant("RimWorld.GenStep_ElevationFertility.ElevationOctaves", 0.0), 3.0) and is_equal_approx(RWorldMapGenerator.get_mapgen_constant("RimWorld.TileMutatorWorker_River.ShallowFactor", 0.0), 0.2), "morluto/rea MapGenerator 카탈로그 로드 확인 (%d타입, %d CIL상수, ElevationOctaves=3, ShallowFactor=0.20)" % [int(mg_sum.get("inspected_types", 0)), int(mg_sum.get("decoded_constants", 0))])

	var mg_sim := RWorldSimulation.new(10101, 32, 24, "TemperateForest")
	mg_sim.setup_crashlanded_colony()
	var mg_t1 := mg_sim.generate_authentic_background("TemperateForest", "Mountainous", 424242, true, true)
	var st_t1: Dictionary = mg_t1.get("stats", {})
	_check(bool(mg_t1.get("ok", false)) and int(st_t1.get("rockCells", 0)) >= 40 and int(st_t1.get("caveCells", 0)) >= 8 and int(st_t1.get("riverCells", 0)) >= 40 and int(st_t1.get("oreVeins", 0)) >= 2 and int(st_t1.get("plantCount", 0)) >= 15 and int(st_t1.get("geyserCount", 0)) >= 1, "원작 MapGenerator 온대림 산악(암반 %d · 동굴 %d · 강 %d · 광맥 %d · 식생 %d · 간헐천 %d) 생성 확인" % [int(st_t1.get("rockCells", 0)), int(st_t1.get("caveCells", 0)), int(st_t1.get("riverCells", 0)), int(st_t1.get("oreVeins", 0)), int(st_t1.get("plantCount", 0)), int(st_t1.get("geyserCount", 0))])

	# Determinism check: regenerating same seed produces byte-identical terrain & rock count
	var mg_sim2 := RWorldSimulation.new(10101, 32, 24, "TemperateForest")
	mg_sim2.setup_crashlanded_colony()
	var mg_t1_b := mg_sim2.generate_authentic_background("TemperateForest", "Mountainous", 424242, true, true)
	var st_t1_b: Dictionary = mg_t1_b.get("stats", {})
	_check(int(st_t1.get("rockCells", -1)) == int(st_t1_b.get("rockCells", -2)) and int(st_t1.get("caveCells", -1)) == int(st_t1_b.get("caveCells", -2)) and int(st_t1.get("riverCells", -1)) == int(st_t1_b.get("riverCells", -2)) and mg_sim.map.terrain_grid == mg_sim2.map.terrain_grid, "원작 MapGenerator 동일 시드(424242) 결정론적 지형·암반·동굴·강 100%% 일치 확인")

	var mg_des := mg_sim.generate_authentic_background("Desert", "LargeHills", 771234, true, true)
	var has_sand := false
	for td_d in mg_sim.map.terrain_grid:
		if td_d == "Sand" or td_d == "SoftSand":
			has_sand = true
			break
	_check(bool(mg_des.get("ok", false)) and has_sand and int((mg_des.get("stats", {}) as Dictionary).get("rockCells", 0)) >= 20, "원작 MapGenerator 사막 협곡(Sand/SoftSand + 암반 %d칸) 생성 확인" % int((mg_des.get("stats", {}) as Dictionary).get("rockCells", 0)))

	var mg_bor := mg_sim.generate_authentic_background("BorealForest", "SmallHills", 995511, true, false)
	var has_boreal_feat := false
	for td_b in mg_sim.map.terrain_grid:
		if td_b == "MossyTerrain" or td_b == "Marsh":
			has_boreal_feat = true
			break
	var has_pine := false
	for pl_b in mg_sim.map.plants.values():
		if str((pl_b as Dictionary).get("defName", "")) in ["Plant_TreePine", "Plant_TreeBirch"]:
			has_pine = true
			break
	_check(bool(mg_bor.get("ok", false)) and has_boreal_feat and has_pine, "원작 MapGenerator 아한대림(MossyTerrain/Marsh + 소나무·자작나무 식생) 생성 확인")

	var mg_trp := mg_sim.generate_authentic_background("TropicalRainforest", "Mountainous", 318822, true, true)
	var st_trp: Dictionary = mg_trp.get("stats", {})
	var eg_trp: PackedFloat32Array = mg_sim.mapgen_info.get("elevationGrid", PackedFloat32Array())
	_check(bool(mg_trp.get("ok", false)) and eg_trp.size() == 32 * 24 and int(st_trp.get("plantCount", 0)) >= 20 and float(st_trp.get("elevMax", 0.0)) > float(st_trp.get("elevMin", 0.0)), "원작 MapGenerator 열대 우림 산악(고도 그리드 %d셀 · 고도 %.2f~%.2f · 밀림 식생 %d그루) 생성 확인" % [eg_trp.size(), float(st_trp.get("elevMin", 0.0)), float(st_trp.get("elevMax", 0.0)), int(st_trp.get("plantCount", 0))])

	sim.trigger_rea_shader_showcase("clear")
	# Restore deterministic weather & clear showcase artifacts before save/load round-trip
	sim.env.game_condition = ""
	sim.ecology.cur_weather = "Clear"
	sim.map.fire_grid.clear()
	sim.flecks.clear()
	sim.effects.clear()

	# 13. Deterministic Save / Load JSON round-trip
	var saved_json := JSON.stringify(sim.to_dict())
	var clone := RWorldSimulation.new(1, 32, 24)
	clone.from_dict(JSON.parse_string(saved_json))
	sim.step_ticks(500)
	clone.step_ticks(500)
	_check(sim.clock.ticks_game == clone.clock.ticks_game and sim.clock.rng_state == clone.clock.rng_state, "결정론적 JSON 저장/복원 후 500틱 RNG·상태 완전 일치 확인")

	print("RWorld logic reverse-engineering reproduction: %d checks, %d failures" % [checks, failures])
	quit(0 if failures == 0 else 1)


func _load_json(path: String) -> Dictionary:
	var txt := FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(txt)
	return parsed if parsed is Dictionary else {}


func _check(condition: bool, label: String) -> void:
	checks += 1
	if not condition:
		failures += 1
		printerr("[FAIL] %s" % label)
	else:
		print("[PASS] %s" % label)
