extends SceneTree

## Rai Art 워크트리 전용 통합 검증 테스트:
## 1) 격벽 설치 (CrewCombatLabMode Lv.1~3 격실벽 + InteriorCommandMode 방화벽)
## 2) 도어 설치 (CrewCombatLabMode Lv.1~3 방화문 자동개폐/잠금 + InteriorCommandMode 격벽 해치)
## 3) 가스 차단 (밀폐 누출 0% -> 개방/철거 즉시 확산 -> 재잠금 감쇠 + 종족별 저항)
## 4) 크루 전투 테스트 (잠긴 방화문 앞 데드락 회귀 검증, 우회 vs 돌파, 벽 너머 근접/자폭 차단, 공방 승패, 함내 침투전)

func _initialize() -> void:
	call_deferred("_run")

func _fail(msg: String) -> void:
	printerr("FAIL: " + msg)
	quit(1)

func _run() -> void:
	var results: Array[String] = []

	# =========================================================================
	# SECTION 1: 격벽 설치 (Bulkhead / Compartment Wall Installation)
	# =========================================================================
	var cc := (load("res://scenes/crew_combat_lab_mode.tscn") as PackedScene).instantiate() as CrewCombatLabMode
	root.add_child(cc)
	for _i in 3: await process_frame
	cc.battle_running = false
	cc.barriers.clear()
	cc._custom_barriers_dirty = true
	cc.door_locked = true

	# 1a. 격실벽 설치 Lv.1(140HP) -> Lv.2(260HP) -> Lv.3(420HP) + 최대단계 보수 + 제거
	if cc.interact_edge_with_tool(Vector2i(4, 0), Vector2i(5, 0), "wall") != "installed_1":
		_fail("1a: wall install Lv.1 failed"); return
	if cc.interact_edge_with_tool(Vector2i(4, 1), Vector2i(5, 1), "wall") != "installed_1":
		_fail("1a: second wall install Lv.1 failed"); return
	var w1 := cc.get_barrier(Vector2i(4, 1), Vector2i(5, 1))
	if int(w1.level) != 1 or not is_equal_approx(float(w1.max_hp), 140.0):
		_fail("1a: Lv.1 wall HP mismatch: " + str(w1)); return
	if cc.interact_edge_with_tool(Vector2i(4, 1), Vector2i(5, 1), "wall") != "upgraded_2":
		_fail("1a: wall upgrade Lv.2 failed"); return
	var w2 := cc.get_barrier(Vector2i(4, 1), Vector2i(5, 1))
	if int(w2.level) != 2 or not is_equal_approx(float(w2.max_hp), 260.0):
		_fail("1a: Lv.2 wall HP mismatch: " + str(w2)); return
	if cc.upgrade_selected_or_all_barriers() != 3:
		_fail("1a: wall upgrade Lv.3 via upgrade_selected_or_all_barriers failed"); return
	var w3 := cc.get_barrier(Vector2i(4, 1), Vector2i(5, 1))
	if int(w3.level) != 3 or not is_equal_approx(float(w3.max_hp), 420.0):
		_fail("1a: Lv.3 wall HP mismatch: " + str(w3)); return
	# 피해 입은 Lv.3 벽 재업글 시 100% 보수 확인
	w3.hp = 120.0
	if cc.upgrade_barrier(Vector2i(4, 1), Vector2i(5, 1)) != 3 or not is_equal_approx(float(w3.hp), 420.0):
		_fail("1a: Lv.3 wall repair failed"); return
	# 상단(row 0)·중단(row 1) 격실벽 -> 아군·적군 모두 통과 차단 & 하단(row 2) 4방향 우회 경로 생성
	if not cc.is_edge_blocking_unit(Vector2i(4, 1), Vector2i(5, 1), true) or not cc.is_edge_blocking_unit(Vector2i(4, 1), Vector2i(5, 1), false):
		_fail("1a: compartment wall must block both defender and attacker movement"); return
	var detour := cc.find_grid_path(Vector2i(4, 1), Vector2i(5, 1), true, false)
	if detour != [Vector2i(4, 2), Vector2i(5, 2), Vector2i(5, 1)]:
		_fail("1a: wall detour mismatch: " + str(detour)); return
	# 제거 시 즉시 직선 경로 복원
	if cc.interact_edge_with_tool(Vector2i(4, 1), Vector2i(5, 1), "remove") != "removed":
		_fail("1a: wall removal failed"); return
	var direct := cc.find_grid_path(Vector2i(4, 1), Vector2i(5, 1), true, false)
	if direct != [Vector2i(5, 1)]:
		_fail("1a: direct path after wall removal mismatch: " + str(direct)); return

	results.append("1_BULKHEAD_INSTALL_OK(lv1=140,lv2=260,lv3=420,detour=PASS,remove=PASS)")

	# =========================================================================
	# SECTION 2: 도어 설치 (Fire Door Installation, Lock & Friendly Auto-Open)
	# =========================================================================
	cc.barriers.clear()
	cc.door_locked = true
	if cc.interact_edge_with_tool(Vector2i(3, 1), Vector2i(4, 1), "fire_door") != "installed_1":
		_fail("2a: fire_door Lv.1 install failed"); return
	var d1 := cc.get_barrier(Vector2i(3, 1), Vector2i(4, 1))
	if int(d1.level) != 1 or not is_equal_approx(float(d1.max_hp), 90.0) or bool(d1.open):
		_fail("2a: Lv.1 locked fire_door state mismatch: " + str(d1)); return
	if cc.interact_edge_with_tool(Vector2i(3, 1), Vector2i(4, 1), "fire_door") != "upgraded_2":
		_fail("2a: fire_door upgrade Lv.2 failed"); return
	if cc.interact_edge_with_tool(Vector2i(3, 1), Vector2i(4, 1), "fire_door") != "upgraded_3":
		_fail("2a: fire_door upgrade Lv.3 failed"); return
	var d3 := cc.get_barrier(Vector2i(3, 1), Vector2i(4, 1))
	if int(d3.level) != 3 or not is_equal_approx(float(d3.max_hp), 300.0):
		_fail("2a: Lv.3 fire_door HP mismatch: " + str(d3)); return

	# 잠금 상태: 방어조(아군)는 통과 허용, 공격조(적군)는 차단
	if cc.is_edge_blocking_unit(Vector2i(3, 1), Vector2i(4, 1), true):
		_fail("2b: friendly defender must be allowed through locked fire_door"); return
	if not cc.is_edge_blocking_unit(Vector2i(3, 1), Vector2i(4, 1), false):
		_fail("2b: enemy attacker must be blocked by locked fire_door"); return

	# 방어조 수동 이동으로 잠긴 방화문 통과 시 자동 개방(open=true) -> 통과 완료 후 0.40s 뒤 자동 재밀폐(open=false) 검증
	cc.params["atk_count"] = 1.0
	cc.params["def_count"] = 1.0
	cc.bio_gas_active = false
	cc.fire_active = false
	cc.reset_round()
	# 공격조를 먼 구석(0,0)에 격리, 방어조(101)는 (4,1)에서 (3,1)로 방화문 통과 명령
	for u in cc.units:
		if not bool(u.is_defender):
			u.cell = Vector2i(0, 0); u.next_cell = Vector2i(0, 0); u.goal_cell = Vector2i(0, 0); u.path = [] as Array[Vector2i]
	if not cc.command_unit_to_tile(101, Vector2i(3, 1)):
		_fail("2b: defender command across locked fire_door failed"); return
	var saw_auto_open := false
	for _s in 25:
		cc.step_combat(0.05)
		var d_now := cc.get_barrier(Vector2i(3, 1), Vector2i(4, 1))
		if bool(d_now.get("open", false)):
			saw_auto_open = true
	if not saw_auto_open:
		_fail("2b: fire_door did not auto-open when friendly defender crossed"); return
	# 통과 후 0.6s 경과 시 자동 재밀폐
	for _s2 in 12:
		cc._step_gas_diffusion(0.06)
	var d_closed := cc.get_barrier(Vector2i(3, 1), Vector2i(4, 1))
	if bool(d_closed.get("open", true)):
		_fail("2b: fire_door did not auto-close after friendly passage"); return

	# 잠금 해제 시 개방(open=true) & 적군도 자유 통과 가능
	cc.door_locked = false
	cc._apply_door_lock_state()
	if not bool(cc.get_barrier(Vector2i(3, 1), Vector2i(4, 1)).open):
		_fail("2c: unlocking doors must open fire_door"); return
	if cc.is_edge_blocking_unit(Vector2i(3, 1), Vector2i(4, 1), false):
		_fail("2c: unlocked open fire_door must allow movement"); return
	# 문 위에 격실벽 도구 클릭 시 벽으로 교체 설치되는지 확인 후 제거
	if cc.interact_edge_with_tool(Vector2i(3, 1), Vector2i(4, 1), "wall") != "installed_1":
		_fail("2c: replacing fire_door with wall failed"); return
	if cc.interact_edge_with_tool(Vector2i(3, 1), Vector2i(4, 1), "remove") != "removed":
		_fail("2c: removing replaced barrier failed"); return

	results.append("2_DOOR_INSTALL_OK(lv1=90,lv2=180,lv3=300,auto_open_close=PASS,lock_toggle=PASS)")

	# =========================================================================
	# SECTION 3: 가스 차단 (Biochemical Gas Containment & Species Resistance)
	# =========================================================================
	cc.barriers.clear()
	cc.door_locked = true
	cc.cell_gas.clear()
	# 배기구 (4,1) 사방을 격실벽 3면 + 잠긴 방화문 1면으로 완전 밀폐!
	cc.install_barrier(Vector2i(3, 1), Vector2i(4, 1), "fire_door", 2, true)
	cc.install_barrier(Vector2i(4, 1), Vector2i(5, 1), "wall", 3, true)
	cc.install_barrier(Vector2i(4, 0), Vector2i(4, 1), "wall", 2, true)
	cc.install_barrier(Vector2i(4, 1), Vector2i(4, 2), "wall", 1, true)
	cc.bio_gas_active = true
	cc.bio_gas_level = 96.0
	for _g1 in 18:
		cc._step_gas_diffusion(0.1)
	var g_vent := float(cc.cell_gas.get(Vector2i(4, 1), 0.0))
	var g_left := float(cc.cell_gas.get(Vector2i(3, 1), 0.0))
	var g_right := float(cc.cell_gas.get(Vector2i(5, 1), 0.0))
	var g_up := float(cc.cell_gas.get(Vector2i(4, 0), 0.0))
	var g_down := float(cc.cell_gas.get(Vector2i(4, 2), 0.0))
	if g_vent < 85.0 or g_left > 0.01 or g_right > 0.01 or g_up > 0.01 or g_down > 0.01:
		_fail("3a: gas leaked outside sealed pocket! vent=%.1f L=%.1f R=%.1f U=%.1f D=%.1f" % [g_vent, g_left, g_right, g_up, g_down]); return

	# 방화문 잠금 해제(개방) -> 좌측(3,1)으로 독가스 즉시 유입, 격실벽 막힌 우측(5,1)은 여전히 0%!
	cc.door_locked = false
	cc._apply_door_lock_state()
	for _g2 in 18:
		cc._step_gas_diffusion(0.1)
	var g_left_open := float(cc.cell_gas.get(Vector2i(3, 1), 0.0))
	var g_right_still := float(cc.cell_gas.get(Vector2i(5, 1), 0.0))
	if g_left_open < 60.0 or g_right_still > 0.01:
		_fail("3b: door open flood mismatch: left=%.1f right=%.1f" % [g_left_open, g_right_still]); return

	# 방화문 재잠금 -> 좌측(3,1) 독가스 감쇠 소멸!
	cc.door_locked = true
	cc._apply_door_lock_state()
	for _g3 in 35:
		cc._step_gas_diffusion(0.1)
	if float(cc.cell_gas.get(Vector2i(3, 1), 0.0)) > 0.5:
		_fail("3c: re-locking fire_door did not clear isolated gas: " + str(cc.cell_gas.get(Vector2i(3, 1), 0.0))); return

	# 우측 격실벽 제거 -> 우측(5,1)으로 즉시 독가스 확산!
	cc.remove_barrier(Vector2i(4, 1), Vector2i(5, 1))
	for _g4 in 18:
		cc._step_gas_diffusion(0.1)
	if float(cc.cell_gas.get(Vector2i(5, 1), 0.0)) < 60.0:
		_fail("3d: removing wall did not allow gas flood into (5,1)"); return

	# 종족별 독가스 피해/저항 검증: 라니우스 0% 면역, 인간 100% 피해 (거리를 5칸 떨어뜨려 백병전 배제)
	cc.barriers.clear()
	cc.bio_gas_active = true
	cc.bio_gas_level = 100.0
	cc.fire_active = false
	cc.medbay_powered = false
	cc.params["atk_count"] = 1.0
	cc.params["def_count"] = 1.0
	cc.set_matchup("lanius", "human")
	for u in cc.units:
		if bool(u.is_defender):
			u.cell = Vector2i(5, 2); u.next_cell = Vector2i(5, 2); u.goal_cell = Vector2i(5, 2); u.anchor_cell = Vector2i(5, 2)
		else:
			u.cell = Vector2i(2, 0); u.next_cell = Vector2i(2, 0); u.goal_cell = Vector2i(2, 0); u.anchor_cell = Vector2i(2, 0)
	for _gp in 12:
		cc._step_gas_diffusion(0.1)
	var lan_hp0 := 100.0
	var hum_hp0 := 100.0
	for _gr in 8:
		cc.step_combat(0.1)
	var lan_hp1 := 0.0
	var hum_hp1 := 0.0
	for u in cc.units:
		if str(u.species) == "lanius": lan_hp1 = float(u.hp)
		if str(u.species) == "human": hum_hp1 = float(u.hp)
	if not is_equal_approx(lan_hp1, lan_hp0) or hum_hp1 >= hum_hp0 - 4.0:
		_fail("3e: species gas immunity/damage mismatch: lanius=%.1f human=%.1f" % [lan_hp1, hum_hp1]); return

	results.append("3_GAS_CONTAINMENT_OK(sealed_leak=0,open_flood=%.0f,relock_clear=PASS,lanius_immune=PASS)" % g_left_open)

	# =========================================================================
	# SECTION 4: 크루 전투 테스트 (Crew Combat + Breach Deadlock Regression)
	# =========================================================================
	# 4a. 핵심 회귀 검증: 방어조(4,1) 바로 앞 (3,1):(4,1)에 잠긴 방화문 + 상·하단 격실벽 봉쇄!
	# 공격조(맨티스 2명)가 (3,1)에서 데드락 없이 방화문을 타격·돌파한 뒤 백병전을 치러야 함!
	cc.barriers.clear()
	cc._custom_barriers_dirty = true
	cc.door_locked = true
	cc.bio_gas_active = false
	cc.fire_active = false
	cc.medbay_powered = false
	cc.defend_in_medbay = false
	cc.params["atk_count"] = 2.0
	cc.params["def_count"] = 1.0
	cc.params["def_armor_pct"] = 0.0
	cc.install_barrier(Vector2i(3, 0), Vector2i(4, 0), "wall", 3, true)
	cc.install_barrier(Vector2i(3, 1), Vector2i(4, 1), "fire_door", 1, true) # Lv.1 90HP
	cc.install_barrier(Vector2i(3, 2), Vector2i(4, 2), "wall", 3, true)
	cc.set_matchup("mantis", "engi")
	var saw_bash := false
	var breached := false
	for _cb1 in 120:
		cc.step_combat(0.1)
		for u in cc.units:
			if not bool(u.is_defender) and str(u.state) == "sabotage":
				saw_bash = true
		if cc.get_barrier(Vector2i(3, 1), Vector2i(4, 1)).is_empty():
			breached = true
		if cc.outcome != "ongoing":
			break
	if not saw_bash or not breached:
		_fail("4a: attacker deadlocked before locked fire_door! saw_bash=%s breached=%s door=%s" % [str(saw_bash), str(breached), str(cc.get_barrier(Vector2i(3, 1), Vector2i(4, 1)))]); return
	if cc.outcome != "attacker_win" or cc.total_atk_dmg_dealt < 90.0:
		_fail("4a: attackers failed to defeat Engi after breaching fire_door! outcome=%s dmg=%.1f" % [cc.outcome, cc.total_atk_dmg_dealt]); return

	# 4b. 격실벽 너머 근접 공격 차단 & 졸탄 사망 자폭(-15) 격실벽 차단 검증
	cc.barriers.clear()
	cc._custom_barriers_dirty = true
	cc.door_locked = true
	cc.install_barrier(Vector2i(3, 1), Vector2i(4, 1), "wall", 3, true)
	if not cc.is_edge_blocking_melee(Vector2i(3, 1), Vector2i(4, 1)):
		_fail("4b: wall must block melee across edge"); return
	cc.install_barrier(Vector2i(3, 0), Vector2i(4, 0), "fire_door", 1, true)
	if not cc.is_edge_blocking_melee(Vector2i(3, 0), Vector2i(4, 0)):
		_fail("4b: locked fire_door must block melee across edge"); return
	# 졸탄(3,1) 사망 시 격실벽 너머 (4,1) 방어조는 자폭 피해 0!
	cc.params["atk_count"] = 1.0
	cc.params["def_count"] = 1.0
	cc.bio_gas_active = false
	cc.fire_active = false
	cc.set_matchup("zoltan", "human")
	for u in cc.units:
		if not bool(u.is_defender):
			u.cell = Vector2i(3, 1); u.next_cell = Vector2i(3, 1); u.goal_cell = Vector2i(3, 1); u.hp = 1.0
		else:
			u.cell = Vector2i(4, 1); u.next_cell = Vector2i(4, 1); u.goal_cell = Vector2i(4, 1); u.anchor_cell = Vector2i(4, 1); u.hp = 100.0
	cc.cell_gas[Vector2i(3, 1)] = 100.0 # 졸탄만 독가스로 사망 유도
	cc.bio_gas_active = false
	cc.step_combat(0.15)
	var def_hp_after_blast := 0.0
	for u in cc.units:
		if bool(u.is_defender):
			def_hp_after_blast = float(u.hp)
	if cc.zoltan_blasts_triggered < 1 or not is_equal_approx(def_hp_after_blast, 100.0):
		_fail("4b: wall failed to block Zoltan death blast! blasts=%d def_hp=%.1f" % [cc.zoltan_blasts_triggered, def_hp_after_blast]); return

	# 4c. 요새 방어전 승리: Lv.3 격실벽 + Lv.2 방화문 + 초크 독가스 + 의무실 회복 + 락맨 방어조 vs 맨티스 침투조
	cc.barriers.clear()
	cc._custom_barriers_dirty = true
	cc.door_locked = true
	cc.bio_gas_active = true
	cc.fire_active = false
	cc.medbay_powered = true
	cc.defend_in_medbay = true
	cc.params["atk_count"] = 2.0
	cc.params["def_count"] = 2.0
	cc.params["def_armor_pct"] = 45.0
	cc.params["medbay_heal_s"] = 18.0
	cc.install_barrier(Vector2i(2, 0), Vector2i(3, 0), "wall", 3, true)
	cc.install_barrier(Vector2i(2, 1), Vector2i(3, 1), "fire_door", 2, true)
	cc.install_barrier(Vector2i(2, 2), Vector2i(3, 2), "wall", 3, true)
	cc.install_barrier(Vector2i(5, 0), Vector2i(6, 0), "wall", 3, true)
	cc.install_barrier(Vector2i(5, 1), Vector2i(6, 1), "fire_door", 2, true)
	cc.install_barrier(Vector2i(5, 2), Vector2i(6, 2), "wall", 3, true)
	cc.set_matchup("mantis", "rock")
	for _cb2 in 220:
		cc.step_combat(0.1)
		if cc.outcome != "ongoing":
			break
	if cc.outcome != "defender_win" or cc.alive_defender_count() < 1:
		_fail("4c: fortified Rock defenders + gas trap + medbay failed to defeat Mantis! outcome=%s" % cc.outcome); return

	cc.queue_free()
	await process_frame

	# =========================================================================
	# SECTION 5: 함내 통합 관제 (InteriorCommandMode / ShipInteriorSim) 통합 검증
	# =========================================================================
	var ic := (load("res://scenes/interior_command_mode.tscn") as PackedScene).instantiate() as InteriorCommandMode
	root.add_child(ic)
	for _icf in 3: await process_frame
	ic.load_ship_preset("colossal_dreadnought")
	for _icf2 in 2: await process_frame
	var sim: ShipInteriorSim = ic.sim

	# 5a. 격벽 해치 & 방화벽 신규 설치/토글/해체 검증
	var e_a := Vector2i(1, 0)
	var e_b := Vector2i(2, 0)
	sim.interact_bulkhead_edge(e_a, e_b, "firewall")
	if not sim.is_edge_firewall(e_a, e_b) or not sim.is_edge_gas_sealed(e_a, e_b):
		_fail("5a: ShipInteriorSim firewall install failed"); return
	if sim.edge_blast_mult(e_a, e_b) >= 0.4:
		_fail("5a: firewall blast attenuation failed"); return
	sim.interact_bulkhead_edge(e_a, e_b, "door")
	var bkey := ShipInteriorSim.edge_key(e_a, e_b)
	if not sim.bulkheads.has(bkey) or str(sim.bulkheads[bkey].kind) != "door":
		_fail("5a: ShipInteriorSim door install failed"); return
	# 토글: 밀폐(open=false) -> 개방(open=true) -> 재밀폐(open=false)
	sim.interact_bulkhead_edge(e_a, e_b, "door")
	if not bool(sim.bulkheads[bkey].open):
		_fail("5a: ShipInteriorSim door toggle open failed"); return
	sim.interact_bulkhead_edge(e_a, e_b, "door")
	if bool(sim.bulkheads[bkey].open) or not sim.is_edge_gas_sealed(e_a, e_b):
		_fail("5a: ShipInteriorSim door toggle close/seal failed"); return

	# 5b. 함내 가스 차단 -> 도어 개방 후 확산 -> 침투조 격벽 돌파 & 아군 승조원 백병전 격퇴!
	sim.set_all_doors_locked(true)
	sim.inject_biochemical_gas(Vector2i(0, -3), 98.0)
	for _sg1 in 15:
		sim.step(0.1)
	var wing_g := float(sim.bio_gas.get(Vector2i(1, -3), 0.0))
	var spine_leak := float(sim.bio_gas.get(Vector2i(0, -2), 0.0))
	if wing_g < 20.0 or spine_leak > 0.01:
		_fail("5b: Dreadnought gas containment failed: wing=%.1f leak=%.2f" % [wing_g, spine_leak]); return
	# 좌현 해치 (0,-2):(0,-3) 개방 시 (0,-2)로 즉시 유입!
	var wing_door_key := ShipInteriorSim.edge_key(Vector2i(0, -2), Vector2i(0, -3))
	sim.bulkheads[wing_door_key].open = true
	sim.bulkheads[wing_door_key].locked = false
	for _sg2 in 15:
		sim.step(0.1)
	var after_open_g := float(sim.bio_gas.get(Vector2i(0, -2), 0.0))
	if after_open_g < 5.0:
		_fail("5b: opening Dreadnought wing door did not diffuse gas into (0,-2): %.2f" % after_open_g); return

	# 침투조(맨티스) 투입 -> 잠긴 해치 타격 돌파 및 아군 승조원 백병전 격퇴
	sim.bio_gas.clear()
	sim.set_all_doors_locked(true)
	var boarder := sim.spawn_enemy_boarder("mantis", Vector2i(0, -3))
	var hp_door0 := float(sim.bulkheads[wing_door_key].hp)
	var door_bashed := false
	for _sb1 in 40:
		sim.step(0.1)
		if float(sim.bulkheads[wing_door_key].hp) < hp_door0:
			door_bashed = true
	if not door_bashed:
		_fail("5c: boarder did not bash locked Dreadnought door"); return
	# 침투조가 해치 돌파 후 아군 승조원 전투로 최종 격퇴되는지 확인 (해치 개방 지원으로 교전 유도)
	sim.set_all_doors_locked(false)
	for _sb2 in 120:
		sim.step(0.1)
		if float(boarder.hp) <= 0.0:
			break
	if float(boarder.hp) > 0.0:
		_fail("5c: friendly crew did not defeat boarder in ship combat (rem hp=%.1f)" % float(boarder.hp)); return

	ic.queue_free()
	await process_frame

	results.append("4_CREW_COMBAT_OK(breach_no_deadlock=PASS,wall_blast_block=PASS,fortress_def_win=PASS)")
	results.append("5_INTERIOR_SIM_OK(firewall_door=PASS,gas_seal_and_open=PASS,boarder_bash_and_defeat=PASS)")
	print("BULKHEAD_DOOR_GAS_COMBAT_ALL_PASS | " + " | ".join(results))
	quit(0)
