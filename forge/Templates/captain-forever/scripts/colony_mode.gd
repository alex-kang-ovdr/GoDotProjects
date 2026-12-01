class_name ColonyMode
extends Node2D

## 복층(1층 심층 코어 · 2층 지하 중층 · 3층 지표면) 48×30 행성 콜로니 모드 (최대 인구 50명).
## - 빌드 모드와 동일한 설치 UX/UI + 표준 Balance.MODULES 파트 데이터 공유(SSOT)
## - ONI 지질 타일 · 동굴 배경벽 · 시야 안개(Fog of War) 1-Draw-Call GPU 셰이더 통합
## - 3계층 Retained 렌더링(Sky / ONI Terrain Shader / Static Buildings / Frustum-Culled Dynamic) 성능 최적화
## - 7대 행성 위험요소(운석 낙하·야생 외계생물·지성 외계함대·질병·자원 부족·온도 관리·식량 부족)

const ColonySimScript = preload("res://scripts/colony_sim.gd")
const BuildModeScript = preload("res://scripts/build_mode.gd")
const ModeSwitcherScript = preload("res://scripts/mode_switcher.gd")
const CosmoteerAssetsScript = preload("res://scripts/cosmoteer_assets.gd")
const FlickScrollScript = preload("res://scripts/flick_scroll_container.gd")
const UiTheme = preload("res://scripts/ui_scale_theme.gd")
const OniTerrainShader = preload("res://shaders/oni_colony_terrain.gdshader")

const MAX_UNDO_HISTORY := 50
const SYMMETRY_CENTER_X := 24

# ==============================================================================
# 건물 썸네일 프리뷰 캔버스 (선택 카드 & 팔레트 카드 공용)
# ==============================================================================

class BuildingPreviewCanvas extends Control:
	var kind: String = "colony_corridor"
	var quarter_turn: int = 0

	func set_building(p_kind: String, p_turn: int = 0) -> void:
		kind = p_kind
		quarter_turn = posmod(p_turn, 4)
		queue_redraw()

	func _draw() -> void:
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.04, 0.08, 0.14, 0.96), true)
		draw_rect(Rect2(Vector2.ZERO, size), Color(0.24, 0.50, 0.72, 0.78), false, 1.5)
		var sp: Dictionary = ColonySimScript.building_spec(kind)
		var raw_fp: Array = sp.get("footprint", [Vector2i.ZERO])
		var cells: Array[Vector2i] = []
		var min_c := Vector2i(99, 99)
		var max_c := Vector2i(-99, -99)
		for off_v in raw_fp:
			var rot: Vector2i = ColonySimScript.rotate_offset(off_v as Vector2i, quarter_turn)
			cells.append(rot)
			min_c.x = mini(min_c.x, rot.x)
			min_c.y = mini(min_c.y, rot.y)
			max_c.x = maxi(max_c.x, rot.x)
			max_c.y = maxi(max_c.y, rot.y)
		var span := Vector2(max_c - min_c + Vector2i.ONE)
		var pad := 7.0
		var cell_px := minf((size.x - pad * 2.0) / maxf(1.0, span.x), (size.y - pad * 2.0) / maxf(1.0, span.y))
		var box_sz := span * cell_px
		var origin := (size - box_sz) * 0.5
		var fill_col := Color(str(sp.get("fill", "264154")))
		var stroke_col := Color(str(sp.get("stroke", "6ce6ff")))
		for c in cells:
			var r := Rect2(origin + Vector2(c - min_c) * cell_px + Vector2(1.0, 1.0), Vector2(cell_px - 2.0, cell_px - 2.0))
			draw_rect(r, fill_col, true)
		var cosmo_id := str(sp.get("cosmo_id", ""))
		var tex: Texture2D = CosmoteerAssetsScript.get_part_texture(cosmo_id, "cutaway") if not cosmo_id.is_empty() else null
		if tex != null:
			var center := origin + box_sz * 0.5
			var draw_sz := box_sz
			if quarter_turn % 2 == 1:
				draw_sz = Vector2(box_sz.y, box_sz.x)
			draw_set_transform(center, float(quarter_turn) * PI * 0.5)
			draw_texture_rect(tex, Rect2(-draw_sz * 0.5, draw_sz), false, Color(1.0, 1.0, 1.0, 0.94))
			draw_set_transform(Vector2.ZERO, 0.0)
		for c in cells:
			var r := Rect2(origin + Vector2(c - min_c) * cell_px + Vector2(0.5, 0.5), Vector2(cell_px - 1.0, cell_px - 1.0))
			draw_rect(r, stroke_col * Color(1.0, 1.0, 1.0, 0.58), false, 1.2)


# ==============================================================================
# Layer 0: 정적 하늘·별·고리행성·3층 복층 경계선 (상태 변경 시에만 1회 리드로우)
# ==============================================================================

class ColonySkyLayer extends Node2D:
	var owner_mode: ColonyMode
	var _star_pts: Array[Dictionary] = []
	var draw_count: int = 0

	func _init() -> void:
		var rng := RandomNumberGenerator.new()
		rng.seed = 80819
		for _i in 72:
			_star_pts.append({
				"x": rng.randf_range(-320.0, float(ColonySimScript.GRID_W) * ColonySimScript.CELL + 320.0),
				"y": rng.randf_range(-360.0, float(ColonySimScript.SURFACE_Y) * ColonySimScript.CELL - 24.0),
				"r": rng.randf_range(0.9, 2.2),
				"a": rng.randf_range(0.35, 0.92),
			})

	func _draw() -> void:
		draw_count += 1
		if owner_mode == null or owner_mode.sim == null:
			return
		var sim: ColonySimScript = owner_mode.sim
		var cell := ColonySimScript.CELL
		var world_w := float(ColonySimScript.GRID_W) * cell
		var world_h := float(ColonySimScript.GRID_H) * cell
		var surf_px := float(ColonySimScript.SURFACE_Y) * cell

		var sky_top := Color("050b16")
		var sky_mid := Color("0c1c34")
		var sky_hor := Color("1e3d5c")
		if sim.thermal_event == "heatwave":
			sky_hor = Color("52251c")
			sky_mid = Color("24141d")
		elif sim.thermal_event == "coldsnap":
			sky_hor = Color("164a6a")
			sky_mid = Color("0b233d")
		draw_rect(Rect2(-640.0, -520.0, world_w + 1280.0, surf_px + 560.0), sky_top, true)
		draw_rect(Rect2(-640.0, -100.0, world_w + 1280.0, surf_px + 120.0), sky_mid, true)
		draw_rect(Rect2(-640.0, surf_px - 150.0, world_w + 1280.0, 175.0), sky_hor * Color(1, 1, 1, 0.55), true)
		# 지하 바깥 여백 (ONI 딥 틸-잉크)
		draw_rect(Rect2(-640.0, surf_px - cell * 0.5, world_w + 1280.0, world_h - surf_px + 640.0), Color("0a1921"), true)

		for st in _star_pts:
			draw_circle(Vector2(float(st.x), float(st.y)), float(st.r), Color(0.84, 0.94, 1.0, float(st.a)))
		var moon_c := Vector2(world_w * 0.70, surf_px - 180.0)
		draw_circle(moon_c, 58.0, Color(0.22, 0.36, 0.56, 0.55))
		draw_circle(moon_c + Vector2(-10.0, -8.0), 48.0, Color(0.32, 0.54, 0.76, 0.32))
		draw_arc(moon_c, 82.0, -0.35, PI + 0.35, 28, Color(0.54, 0.76, 0.94, 0.28), 3.5, true)


# ==============================================================================
# Layer 1: ONI 지질 타일 · 동굴 배경 · 시야 Fog GPU 셰이더 1-Draw-Call 캔버스
# ==============================================================================

class ColonyTerrainLayer extends Node2D:
	var owner_mode: ColonyMode
	var _data_img: Image
	var _fog_img: Image
	var _data_tex: ImageTexture
	var _fog_tex: ImageTexture
	var _base_tex: ImageTexture
	var _mat: ShaderMaterial
	var _last_terrain_rev: int = -1
	var _last_fog_rev: int = -1
	var _last_bldg_rev: int = -1
	var upload_count: int = 0
	var draw_count: int = 0

	func setup_gpu_resources() -> void:
		_data_img = Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_RGBA8)
		_fog_img = Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_R8)
		_data_tex = ImageTexture.create_from_image(_data_img)
		_fog_tex = ImageTexture.create_from_image(_fog_img)
		var white_img := Image.create(2, 2, false, Image.FORMAT_RGBA8)
		white_img.fill(Color.WHITE)
		_base_tex = ImageTexture.create_from_image(white_img)
		_mat = ShaderMaterial.new()
		_mat.shader = OniTerrainShader
		_mat.set_shader_parameter("data_tex", _data_tex)
		_mat.set_shader_parameter("fog_tex", _fog_tex)
		_mat.set_shader_parameter("grid_size", Vector2(float(ColonySimScript.GRID_W), float(ColonySimScript.GRID_H)))
		_mat.set_shader_parameter("surface_y", float(ColonySimScript.SURFACE_Y))
		material = _mat

	func sync_textures_if_dirty(sim: ColonySimScript, vm: String, force: bool = false) -> void:
		if _mat == null or sim == null:
			return
		var need_upload := force or _last_terrain_rev != sim.terrain_revision or _last_fog_rev != sim.fog_revision or _last_bldg_rev != sim.revision
		if need_upload:
			sim.fill_gpu_data_images(_data_img, _fog_img)
			_data_tex.update(_data_img)
			_fog_tex.update(_fog_img)
			_last_terrain_rev = sim.terrain_revision
			_last_fog_rev = sim.fog_revision
			_last_bldg_rev = sim.revision
			upload_count += 1
		var vm_idx := 0
		if vm == "crew_walk":
			vm_idx = 1
		elif vm == "power":
			vm_idx = 2
		elif vm == "thermal_o2":
			vm_idx = 3
		elif vm == "mineral":
			vm_idx = 4
		_mat.set_shader_parameter("view_mode", vm_idx)
		_mat.set_shader_parameter("fog_enabled", 1.0 if sim.fog_enabled else 0.0)
		var tb := 1.0 if sim.thermal_event == "heatwave" else (-1.0 if sim.thermal_event == "coldsnap" else 0.0)
		_mat.set_shader_parameter("thermal_bias", tb)
		_mat.set_shader_parameter("sim_time", sim.sim_time)

	func _draw() -> void:
		draw_count += 1
		if _base_tex == null:
			return
		var cell := ColonySimScript.CELL
		var r := Rect2(Vector2(-cell * 0.5, -cell * 0.5), Vector2(float(ColonySimScript.GRID_W) * cell, float(ColonySimScript.GRID_H) * cell))
		# 1 SINGLE GPU DRAW CALL for all 1,440 ONI geological tiles + cavern backwall + Fog of War!
		draw_texture_rect(_base_tex, r, false, Color.WHITE)


# ==============================================================================
# Layer 2: 정적 건물 · 격벽 · 도어 · 복층 층수 밴드 · 뷰 오버레이 (토폴로지 변경 시에만 리드로우!)
# ==============================================================================

class ColonyBuildingsLayer extends Node2D:
	var owner_mode: ColonyMode
	var draw_count: int = 0

	func _draw() -> void:
		draw_count += 1
		if owner_mode == null or owner_mode.sim == null:
			return
		var sim: ColonySimScript = owner_mode.sim
		var cell := ColonySimScript.CELL
		var world_w := float(ColonySimScript.GRID_W) * cell
		var world_h := float(ColonySimScript.GRID_H) * cell
		var vm := owner_mode.view_mode

		# 1. 복층 3개 층(3층 지표면 / 2층 지하 중층 / 1층 심층 코어) 은은한 층 구분선 및 표식
		for fb in ColonySimScript.FLOOR_BANDS:
			var y_line := (float(int(fb.y_min)) - 0.5) * cell
			var fcol: Color = fb.color
			draw_dashed_line(Vector2(-cell * 0.5, y_line), Vector2(world_w - cell * 0.5, y_line), Color(fcol.r, fcol.g, fcol.b, 0.24), 1.5, 12.0)
			if owner_mode._ui_font != null:
				var lbl := str(fb.label)
				draw_string(owner_mode._ui_font, Vector2(cell * 0.4, y_line + 20.0), lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, 15, Color(fcol.r, fcol.g, fcol.b, 0.78))
				draw_string(owner_mode._ui_font, Vector2(world_w - cell * 4.5, y_line + 20.0), lbl, HORIZONTAL_ALIGNMENT_LEFT, -1, 15, Color(fcol.r, fcol.g, fcol.b, 0.78))

		# 2. 대칭 축 안내선
		if owner_mode.symmetry_enabled:
			var sx := float(SYMMETRY_CENTER_X) * cell
			draw_dashed_line(Vector2(sx, -80.0), Vector2(sx, world_h), Color(0.45, 0.92, 1.0, 0.48), 2.0, 10.0)

		# 3. 설치 가능 녹색 하이라이트 (캐시된 인접 슬롯만 사용!)
		if not owner_mode.remove_mode and not owner_mode.selected_kind.is_empty():
			for nb in sim.get_installable_slots():
				var r := Rect2(Vector2(nb) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
				draw_rect(r.grow(-3.0), Color(0.28, 0.94, 0.62, 0.14), true)
				draw_rect(r.grow(-3.0), Color(0.36, 0.98, 0.72, 0.36), false, 1.0)

		# 4. 콜로니 건물 본체 (Cosmoteer 고화질 단면 텍스처)
		for b in sim.buildings:
			var sp := b.spec()
			var cs := b.cells()
			var min_v := Vector2(INF, INF)
			var max_v := Vector2(-INF, -INF)
			for bc in cs:
				min_v.x = minf(min_v.x, float(bc.x))
				min_v.y = minf(min_v.y, float(bc.y))
				max_v.x = maxf(max_v.x, float(bc.x))
				max_v.y = maxf(max_v.y, float(bc.y))
			var rect := Rect2((min_v - Vector2(0.5, 0.5)) * cell, (max_v - min_v + Vector2.ONE) * cell)
			var base_fill := Color(str(sp.get("fill", "264154")))
			var stroke_col := Color(str(sp.get("stroke", "6ce6ff")))
			draw_rect(rect.grow(-1.0), base_fill, true)

			var cosmo_id := str(sp.get("cosmo_id", ""))
			var tex: Texture2D = CosmoteerAssetsScript.get_part_texture(cosmo_id, "cutaway") if not cosmo_id.is_empty() else null
			if tex != null:
				var center := rect.get_center()
				var draw_sz := rect.size - Vector2(2.0, 2.0)
				if b.quarter_turn % 2 == 1:
					draw_sz = Vector2(draw_sz.y, draw_sz.x)
				var tint := Color(1.0, 1.0, 1.0, 0.95)
				if vm == "crew_walk":
					tint = Color(0.75, 0.80, 0.86, 0.58)
				elif vm == "power" or vm == "thermal_o2":
					tint = Color(0.78, 0.84, 0.90, 0.72)
				draw_set_transform(center, float(b.quarter_turn) * PI * 0.5)
				draw_texture_rect(tex, Rect2(-draw_sz * 0.5, draw_sz), false, tint)
				draw_set_transform(Vector2.ZERO, 0.0)
			draw_rect(rect.grow(-0.5), stroke_col * Color(1.0, 1.0, 1.0, 0.42), false, 1.2)

		# 5. 격벽·도어 & 뷰 모드별 정적 오버레이
		if vm == "crew_walk":
			_draw_crew_walk_overlay_v51(sim, cell)
		else:
			_draw_standard_bulkheads(sim, cell)
			if vm == "power":
				_draw_power_overlay(sim, cell)
			elif vm == "thermal_o2":
				_draw_thermal_o2_overlay(sim, cell)

	func _draw_standard_bulkheads(sim: ColonySimScript, cell: float) -> void:
		for bh_v in sim.bulkheads.values():
			var bh: Dictionary = bh_v
			var a: Vector2i = bh.a
			var b: Vector2i = bh.b
			var is_door := str(bh.get("kind", "")) == "door"
			var mid := (Vector2(a) + Vector2(b)) * 0.5 * cell
			var p0: Vector2
			var p1: Vector2
			if a.x != b.x:
				p0 = mid + Vector2(0.0, -cell * 0.46)
				p1 = mid + Vector2(0.0, cell * 0.46)
			else:
				p0 = mid + Vector2(-cell * 0.46, 0.0)
				p1 = mid + Vector2(cell * 0.46, 0.0)
			if is_door:
				draw_line(p0, p1, Color(0.95, 0.80, 0.32, 0.78), 3.0, true)
			else:
				draw_line(p0, p1, Color(0.46, 0.60, 0.76, 0.52), 2.2, true)

	func _draw_crew_walk_overlay_v51(sim: ColonySimScript, cell: float) -> void:
		var walk := sim.compute_walkability()
		var reachable_set: Dictionary = walk.reachable_set
		var room_set: Dictionary = walk.reachable_room_set
		for bh_v in sim.bulkheads.values():
			var bh: Dictionary = bh_v
			var a: Vector2i = bh.a
			var b: Vector2i = bh.b
			var is_door := str(bh.get("kind", "")) == "door"
			var mid := (Vector2(a) + Vector2(b)) * 0.5 * cell
			var p0: Vector2
			var p1: Vector2
			if a.x != b.x:
				p0 = mid + Vector2(0.0, -cell * 0.48)
				p1 = mid + Vector2(0.0, cell * 0.48)
			else:
				p0 = mid + Vector2(-cell * 0.48, 0.0)
				p1 = mid + Vector2(cell * 0.48, 0.0)
			if is_door:
				draw_line(p0, p1, Color("ffd24a"), 5.5, true)
			else:
				var touches_walk := reachable_set.has(a) or reachable_set.has(b) or room_set.has(a) or room_set.has(b)
				draw_line(p0, p1, Color("ff4757") if touches_walk else Color("c83846"), 4.4 if touches_walk else 3.2, true)
		for c_v in (walk.corridor_cells as Array):
			var c: Vector2i = c_v
			draw_rect(Rect2(Vector2(c) * cell - Vector2(cell * 0.44, cell * 0.44), Vector2(cell * 0.88, cell * 0.88)), Color(0.28, 0.96, 0.64, 0.46), true)
		for c_v in (walk.reachable_room_cells as Array):
			var c: Vector2i = c_v
			draw_rect(Rect2(Vector2(c) * cell - Vector2(cell * 0.44, cell * 0.44), Vector2(cell * 0.88, cell * 0.88)), Color(0.32, 0.78, 1.0, 0.40), true)
		for c_v in (walk.unreachable_cells as Array):
			var c: Vector2i = c_v
			draw_rect(Rect2(Vector2(c) * cell - Vector2(cell * 0.44, cell * 0.44), Vector2(cell * 0.88, cell * 0.88)), Color(1.0, 0.34, 0.38, 0.44), true)
		for bh_v in sim.bulkheads.values():
			var bh: Dictionary = bh_v
			if str(bh.get("kind", "")) != "door":
				continue
			var a: Vector2i = bh.a
			var b: Vector2i = bh.b
			var mid := (Vector2(a) + Vector2(b)) * 0.5 * cell
			var sz := Vector2(8.0, cell * 0.58) if a.x != b.x else Vector2(cell * 0.58, 8.0)
			draw_rect(Rect2(mid - sz * 0.5, sz), Color("ffd24a"), true)

	func _draw_power_overlay(sim: ColonySimScript, cell: float) -> void:
		var gens: Array[Vector2] = []
		var consumers: Array[Vector2] = []
		for b in sim.buildings:
			var sp := b.spec()
			var pw := float(sp.get("power", 0.0)) + float(sp.get("geo_bonus", 0.0))
			var center := b.local_center_px()
			if pw > 0.0:
				gens.append(center)
				for c in b.cells():
					draw_rect(Rect2(Vector2(c) * cell - Vector2(cell * 0.46, cell * 0.46), Vector2(cell * 0.92, cell * 0.92)), Color(1.0, 0.84, 0.25, 0.42), true)
			elif pw < 0.0:
				consumers.append(center)
				for c in b.cells():
					draw_rect(Rect2(Vector2(c) * cell - Vector2(cell * 0.46, cell * 0.46), Vector2(cell * 0.92, cell * 0.92)), Color(0.28, 0.78, 1.0, 0.34), true)
		for cp in consumers:
			var best_g := Vector2.ZERO
			var best_d := INF
			for gp in gens:
				var d := cp.distance_to(gp)
				if d < best_d:
					best_d = d
					best_g = gp
			if best_d < cell * 22.0:
				draw_line(cp, best_g, Color(1.0, 0.86, 0.32, 0.35), 2.0, true)

	func _draw_thermal_o2_overlay(sim: ColonySimScript, cell: float) -> void:
		var global_cold := sim.avg_temp_c <= 8.0
		var global_hot := sim.avg_temp_c >= 38.0
		for b in sim.buildings:
			var sp := b.spec()
			var h := float(sp.get("heat", 0.0))
			var o2 := float(sp.get("o2", 0.0))
			var col := Color(0.26, 0.86, 0.72, 0.28)
			if h > 6.0 or global_hot:
				col = Color(1.0, 0.40, 0.18, 0.46)
			elif h < -6.0 or global_cold:
				col = Color(0.32, 0.82, 1.0, 0.46)
			elif o2 > 0.0:
				col = Color(0.34, 0.98, 0.76, 0.44)
			for c in b.cells():
				draw_rect(Rect2(Vector2(c) * cell - Vector2(cell * 0.46, cell * 0.46), Vector2(cell * 0.92, cell * 0.92)), col, true)


# ==============================================================================
# Layer 3: 카메라 컬링 적용 초경량 동적 엔티티 레이어 (거주민·위험요소·이펙트·호버)
# ==============================================================================

class ColonyDynamicLayer extends Node2D:
	var owner_mode: ColonyMode
	var draw_count: int = 0

	func _mineral_color(mk: String) -> Color:
		match mk:
			"iron": return Color("ffad5c")
			"titanium": return Color("9cd6ff")
			"ice": return Color("5ef2ff")
			"uranium": return Color("7aff66")
			"geothermal": return Color("ff5e36")
		return Color("d6b2ff")

	func _draw() -> void:
		draw_count += 1
		if owner_mode == null or owner_mode.sim == null:
			return
		var sim: ColonySimScript = owner_mode.sim
		var cell := ColonySimScript.CELL
		var t := sim.sim_time
		var vm := owner_mode.view_mode
		var cull_rect := owner_mode.get_camera_world_cull_rect()

		# 1. 방어막 돔 에너지 아크 (캐시된 돔만 순회!)
		if sim.power_efficiency >= 0.35 and vm != "crew_walk":
			for sd in sim._shield_domes_cache:
				var sh_c := sd.local_center_px()
				if not cull_rect.grow(cell * 5.0).has_point(sh_c):
					continue
				var pulse := 0.22 + 0.10 * sin(t * 3.0 + float(sd.uid))
				draw_arc(sh_c, cell * 4.2, PI, TAU, 28, Color(0.42, 0.95, 1.0, pulse + 0.22), 2.8, true)
				draw_circle(sh_c, cell * 4.0, Color(0.32, 0.88, 1.0, pulse * 0.18))

		# 2. 손상된 건물 HP 바 (손상 건물만!)
		for b in sim.buildings:
			if b.hp >= b.max_hp - 0.5:
				continue
			var cp := b.local_center_px()
			if not cull_rect.has_point(cp):
				continue
			var ratio := clampf(b.hp / maxf(1.0, b.max_hp), 0.0, 1.0)
			var bar_r := Rect2(cp.x - 22.0, cp.y - 20.0, 44.0, 5.0)
			draw_rect(bar_r, Color(0.05, 0.07, 0.10, 0.85), true)
			draw_rect(Rect2(bar_r.position, Vector2(bar_r.size.x * ratio, bar_r.size.y)), Color("ff5c66") if ratio < 0.4 else Color("ffd24a"), true)

		# 3. 거주민 (최대 50명, 카메라 컬링)
		if vm != "power":
			var species_cols := {
				"human": Color("ffdcb4"), "engi": Color("7ce8ff"), "rock": Color("d99864"),
				"zoltan": Color("86ff92"), "slug": Color("e0b4ff"), "mantis": Color("ff7c7c"),
			}
			for c_dict in sim.colonists:
				var pos: Vector2 = c_dict.pos
				if not cull_rect.has_point(pos):
					continue
				var bob := sin(float(c_dict.anim_t) * 7.5) * 2.0 if str(c_dict.state) == "walk" else 0.0
				var p := pos + Vector2(0.0, bob)
				var body_col: Color = species_cols.get(str(c_dict.species), Color("ffdcb4"))
				var is_sick := bool(c_dict.get("infected", false))
				if is_sick:
					var pulse := 0.55 + 0.40 * sin(t * 7.0 + float(c_dict.id))
					draw_arc(p, 11.5, 0.0, TAU, 14, Color(0.36, 1.0, 0.62, pulse), 2.4, true)
				draw_circle(pos + Vector2(0.0, 6.0), 5.0, Color(0.0, 0.0, 0.0, 0.40))
				draw_circle(p + Vector2(0.0, 2.0), 5.6, body_col.darkened(0.28))
				draw_circle(p + Vector2(0.0, -3.5), 4.2, body_col)
				draw_rect(Rect2(p + Vector2(-2.2, -5.0), Vector2(4.4, 2.2)), Color("42ecff"), true)
				if is_sick:
					draw_line(p + Vector2(6.0, -9.0), p + Vector2(10.0, -9.0), Color("5effa0"), 2.0)
					draw_line(p + Vector2(8.0, -11.0), p + Vector2(8.0, -7.0), Color("5effa0"), 2.0)

		# 4. 7대 행성 위험요소 엔티티 (운석 · 야생 외계생물 · 지성 외계함대 · 빔 · 로켓 · 폭발)
		for m in sim.active_meteors:
			var mp: Vector2 = m.pos
			var mv: Vector2 = (m.vel as Vector2).normalized()
			var rad := float(m.get("radius", 14.0))
			var res_col := _mineral_color(str(m.get("payload_kind", "iron")))
			draw_line(mp, mp - mv * 78.0, Color(1.0, 0.46, 0.14, 0.42), rad * 1.45, true)
			draw_line(mp, mp - mv * 46.0, Color(1.0, 0.82, 0.34, 0.82), rad * 0.80, true)
			draw_circle(mp, rad, Color("5a3b2c"))
			draw_arc(mp, rad, 0.0, TAU, 14, Color("ff9e42"), 2.4, true)
			draw_circle(mp + Vector2(-3.0, -2.0), rad * 0.42, res_col)
			var tgt_px := Vector2(m.target_cell as Vector2i) * cell
			draw_arc(tgt_px, 18.0 + sin(t * 9.0) * 3.0, 0.0, TAU, 16, Color(1.0, 0.36, 0.24, 0.72), 2.0, true)

		for wa in sim.wild_aliens:
			var wp: Vector2 = wa.pos
			if not cull_rect.has_point(wp):
				continue
			var wiggle := sin(float(wa.anim_t) * 9.0) * 3.0
			draw_circle(wp, 13.0, Color(0.18, 0.48, 0.22, 0.92))
			draw_arc(wp, 13.0, 0.0, TAU, 12, Color("a2ff5e"), 2.2, true)
			for side in [-1.0, 1.0]:
				draw_line(wp + Vector2(side * 8.0, -4.0), wp + Vector2(side * 18.0, -10.0 + wiggle), Color("7ae64a"), 2.4, true)
				draw_line(wp + Vector2(side * 8.0, 4.0), wp + Vector2(side * 18.0, 10.0 - wiggle), Color("7ae64a"), 2.4, true)
			draw_circle(wp + Vector2(-4.0, -3.0), 2.5, Color("ff4d5a"))
			draw_circle(wp + Vector2(4.0, -3.0), 2.5, Color("ff4d5a"))
			var wr := clampf(float(wa.hp) / maxf(1.0, float(wa.max_hp)), 0.0, 1.0)
			draw_rect(Rect2(wp + Vector2(-14.0, -22.0), Vector2(28.0, 4.0)), Color(0.05, 0.08, 0.12, 0.88), true)
			draw_rect(Rect2(wp + Vector2(-14.0, -22.0), Vector2(28.0 * wr, 4.0)), Color("a2ff5e"), true)

		for ship in sim.alien_fleet:
			var sp: Vector2 = ship.pos
			var dir_x := 1.0 if float(ship.vx) >= 0.0 else -1.0
			var hull := PackedVector2Array([
				sp + Vector2(dir_x * 32.0, 0.0), sp + Vector2(dir_x * 6.0, -14.0),
				sp + Vector2(-dir_x * 26.0, -18.0), sp + Vector2(-dir_x * 20.0, 0.0),
				sp + Vector2(-dir_x * 26.0, 18.0), sp + Vector2(dir_x * 6.0, 14.0),
			])
			draw_colored_polygon(hull, Color("442066"))
			draw_polyline(hull + PackedVector2Array([hull[0]]), Color("df78ff"), 2.2, true)
			draw_circle(sp + Vector2(dir_x * 6.0, 0.0), 6.0, Color("ff5ec4"))
			if float(ship.get("shield", 0.0)) > 0.5:
				draw_arc(sp, 36.0, 0.0, TAU, 20, Color(0.54, 0.88, 1.0, 0.52), 2.4, true)
			var sr := clampf(float(ship.hp) / maxf(1.0, float(ship.max_hp)), 0.0, 1.0)
			draw_rect(Rect2(sp + Vector2(-24.0, -28.0), Vector2(48.0, 5.0)), Color(0.05, 0.07, 0.12, 0.90), true)
			draw_rect(Rect2(sp + Vector2(-24.0, -28.0), Vector2(48.0 * sr, 5.0)), Color("df78ff"), true)

		for bm in sim.active_beams:
			var col: Color = bm.color
			draw_line(bm.from as Vector2, bm.to as Vector2, Color(col.r, col.g, col.b, 0.34), 8.0, true)
			draw_line(bm.from as Vector2, bm.to as Vector2, col, 2.8, true)

		for rk in sim.active_rockets:
			var rp: Vector2 = rk.pos
			draw_line(rp + Vector2(0.0, 14.0), rp + Vector2(0.0, 52.0), Color("ff9e42"), 7.0, true)
			draw_colored_polygon(PackedVector2Array([rp + Vector2(0.0, -18.0), rp + Vector2(8.0, 12.0), rp + Vector2(-8.0, 12.0)]), Color("e6f4ff"))

		for imp in sim.active_impacts:
			var ratio := clampf(float(imp.ttl) / maxf(0.01, float(imp.max_ttl)), 0.0, 1.0)
			var r := float(imp.radius) * (1.35 - ratio * 0.75)
			var col: Color = imp.color
			draw_arc(imp.pos as Vector2, r, 0.0, TAU, 20, Color(col.r, col.g, col.b, ratio), 3.4, true)

		# 5. 마우스 호버 건물 설치/제거 미리보기
		_draw_hover_preview(sim, cell)

	func _draw_hover_preview(sim: ColonySimScript, cell: float) -> void:
		if not owner_mode.has_hover_cell:
			return
		var hc := owner_mode.hover_cell
		if not sim.is_in_bounds(hc):
			return
		if owner_mode.remove_mode:
			var target := sim.building_at(hc)
			if target != null:
				for c in target.cells():
					var r := Rect2(Vector2(c) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
					draw_rect(r, Color(1.0, 0.28, 0.34, 0.34), true)
					draw_rect(r, Color("ff5c66"), false, 2.4)
			return
		if owner_mode.selected_kind.is_empty():
			return
		var anchors: Array[Vector2i] = [hc]
		if owner_mode.symmetry_enabled:
			var mc := Vector2i(SYMMETRY_CENTER_X * 2 - hc.x, hc.y)
			if mc != hc:
				anchors.append(mc)
		var sp := ColonySimScript.building_spec(owner_mode.selected_kind)
		var cosmo_id := str(sp.get("cosmo_id", ""))
		var tex: Texture2D = CosmoteerAssetsScript.get_part_texture(cosmo_id, "cutaway") if not cosmo_id.is_empty() else null
		for anc in anchors:
			var can_put := sim.can_place(owner_mode.selected_kind, anc, owner_mode.selected_turn, owner_mode.overwrite_enabled)
			var probe := ColonySimScript.Building.new(0, owner_mode.selected_kind, anc, owner_mode.selected_turn, sp)
			var cs := probe.cells()
			var min_v := Vector2(INF, INF)
			var max_v := Vector2(-INF, -INF)
			for c in cs:
				min_v.x = minf(min_v.x, float(c.x))
				min_v.y = minf(min_v.y, float(c.y))
				max_v.x = maxf(max_v.x, float(c.x))
				max_v.y = maxf(max_v.y, float(c.y))
			var rect := Rect2((min_v - Vector2(0.5, 0.5)) * cell, (max_v - min_v + Vector2.ONE) * cell)
			var tint := Color(0.52, 0.88, 0.72, 0.72) if can_put else Color(0.95, 0.32, 0.36, 0.55)
			if tex != null:
				var center := rect.get_center()
				var draw_sz := rect.size - Vector2(2.0, 2.0)
				if owner_mode.selected_turn % 2 == 1:
					draw_sz = Vector2(draw_sz.y, draw_sz.x)
				draw_set_transform(center, float(owner_mode.selected_turn) * PI * 0.5)
				draw_texture_rect(tex, Rect2(-draw_sz * 0.5, draw_sz), false, tint)
				draw_set_transform(Vector2.ZERO, 0.0)
			else:
				draw_rect(rect, tint, true)
			draw_rect(rect, Color("4ef5a8") if can_put else Color("ff5c66"), false, 2.4)


# ==============================================================================
# ColonyMode 본체
# ==============================================================================

var sim: ColonySimScript
var sky_layer: ColonySkyLayer
var terrain_layer: ColonyTerrainLayer
var buildings_layer: ColonyBuildingsLayer
var dynamic_layer: ColonyDynamicLayer
var world_canvas: Node2D # 하위 호환 별칭 (dynamic_layer)
var camera: Camera2D
var mode_switcher: ModeSwitcher

# Dirty 추적 캐시 (성능 최적화: 정적 레이어 불필요 리드로우 0회!)
var _last_sky_weather: String = ""
var _last_bldg_sig: String = ""
var _last_alert_sig: String = "__init__"
var alert_rebuild_count: int = 0

# 빌드 모드 동일 편집 상태
var selected_category: String = "habitat"
var selected_kind: String = "colony_quarters"
var selected_turn: int = 0
var view_mode: String = "interior"
var symmetry_enabled: bool = false
var overwrite_enabled: bool = false
var remove_mode: bool = false
var has_hover_cell: bool = false
var hover_cell: Vector2i = Vector2i.ZERO
var _undo_stack: Array[Dictionary] = []
var _redo_stack: Array[Dictionary] = []

# 카메라 / 입력 상태
var _panning: bool = false
var _pan_last_pos: Vector2 = Vector2.ZERO
var _painting_left: bool = false
var _last_paint_cell: Vector2i = Vector2i(-999, -999)

# UI 노드 참조
var _ui_layer: CanvasLayer
var _ui_font: Font
var _ui_theme: Theme
var _header_panel: PanelContainer
var _header_back_btn: Button
var _header_gear_btn: Button
var _header_title_label: Label
var _header_subtitle_label: Label
var _top_info_panel: PanelContainer
var _top_stat_labels: Dictionary = {}
var _alert_bar_panel: PanelContainer
var _alert_bar_hbox: HBoxContainer
var _crew_legend_panel: PanelContainer
var _left_quick_panel: PanelContainer
var _recruit_btn: Button
var _speed_btn: Button
var _preset_btn: Button
var _hazard_btn: Button
var _floor_buttons: Dictionary = {}
var _right_rail_panel: PanelContainer
var _view_mode_btn: Button
var _view_mode_popup: PanelContainer
var _view_mode_buttons: Dictionary = {}
var _bottom_dock_panel: PanelContainer
var _selected_card_panel: PanelContainer
var _selected_preview: BuildingPreviewCanvas
var _selected_name_label: Label
var _selected_meta_label: Label
var _category_tabs_hbox: HBoxContainer
var _category_buttons: Dictionary = {}
var _palette_scroll: FlickScrollContainer
var _palette_hbox: HBoxContainer
var _palette_cards: Dictionary = {}
var _action_bar_hbox: HBoxContainer
var _undo_btn: Button
var _redo_btn: Button
var _sym_btn: Button
var _overwrite_btn: Button
var _remove_btn: Button
var _settings_drawer: PanelContainer
var _fog_toggle_btn: Button
var _hazard_drawer: PanelContainer
var _preset_modal: PanelContainer
var _preset_list_vbox: VBoxContainer
var _status_toast_panel: PanelContainer
var _status_toast_label: Label
var _toast_ttl: float = 0.0
var _hud_refresh_accum: float = 0.0
var _open_drawer: String = ""

func _ready() -> void:
	CosmoteerAssetsScript.ensure_loaded()
	_ui_font = UiTheme.load_ui_font()
	_ui_theme = UiTheme.build_theme(true)

	sim = ColonySimScript.new()
	sim.load_preset("subterranean_megacity")

	sky_layer = ColonySkyLayer.new()
	sky_layer.owner_mode = self
	sky_layer.z_index = 0
	add_child(sky_layer)

	terrain_layer = ColonyTerrainLayer.new()
	terrain_layer.owner_mode = self
	terrain_layer.z_index = 1
	terrain_layer.setup_gpu_resources()
	add_child(terrain_layer)

	buildings_layer = ColonyBuildingsLayer.new()
	buildings_layer.owner_mode = self
	buildings_layer.z_index = 2
	add_child(buildings_layer)

	dynamic_layer = ColonyDynamicLayer.new()
	dynamic_layer.owner_mode = self
	dynamic_layer.z_index = 3
	add_child(dynamic_layer)
	world_canvas = dynamic_layer

	camera = Camera2D.new()
	camera.position_smoothing_enabled = false
	add_child(camera)
	if camera.is_inside_tree():
		camera.make_current()

	_ui_layer = CanvasLayer.new()
	_ui_layer.layer = 40
	add_child(_ui_layer)

	_build_header_app_bar()
	_build_top_telemetry_pill()
	_build_hazard_alert_bar()
	_build_crew_walk_legend_pill()
	_build_left_quick_bar()
	_build_right_zoom_view_rail()
	_build_bottom_dock()
	_build_settings_drawer()
	_build_hazard_drawer()
	_build_preset_modal()
	_build_status_toast()

	mode_switcher = ModeSwitcherScript.new()
	mode_switcher.setup("colony")
	mode_switcher.orientation_changed.connect(func(_p: bool) -> void: _sync_responsive_layout())
	add_child(mode_switcher)
	if get_viewport() != null:
		get_viewport().size_changed.connect(_sync_responsive_layout)

	_rebuild_palette_strip()
	select_building_kind(selected_kind, false)
	set_view_mode("interior")
	_sync_action_bar_styles()
	_sync_responsive_layout()
	fit_camera_to_colony()
	_sync_retained_layers(true)
	_refresh_telemetry_hud()

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_MOUSE_EXIT:
		clear_hover_preview()

func clear_hover_preview() -> void:
	if has_hover_cell:
		has_hover_cell = false
		if dynamic_layer != null:
			dynamic_layer.queue_redraw()

func get_camera_world_cull_rect() -> Rect2:
	if camera == null:
		return Rect2(-400.0, -400.0, 3200.0, 2400.0)
	var vp := get_viewport_rect().size if get_viewport() != null else Vector2(1280.0, 720.0)
	var z := maxf(0.20, camera.zoom.x)
	var half := (vp / z) * 0.5 + Vector2(160.0, 160.0)
	return Rect2(camera.position - half, half * 2.0)

func _sync_retained_layers(force: bool = false) -> void:
	if sim == null:
		return
	if sky_layer != null and (force or _last_sky_weather != sim.thermal_event):
		_last_sky_weather = sim.thermal_event
		sky_layer.queue_redraw()
	if terrain_layer != null:
		terrain_layer.sync_textures_if_dirty(sim, view_mode, force)
		if force:
			terrain_layer.queue_redraw()
	if buildings_layer != null:
		var b_sig := "%d|%s|%d|%d|%d" % [sim.revision, view_mode, 1 if symmetry_enabled else 0, 1 if remove_mode else 0, 1 if selected_kind.is_empty() else 0]
		if force or b_sig != _last_bldg_sig:
			_last_bldg_sig = b_sig
			buildings_layer.queue_redraw()

func _process(delta: float) -> void:
	if sim != null:
		sim.step(delta)
	_sync_retained_layers(false)
	if dynamic_layer != null and (sim.sim_speed > 0.0 or has_hover_cell):
		dynamic_layer.queue_redraw()
	_hud_refresh_accum += delta
	if _hud_refresh_accum >= 0.25:
		_hud_refresh_accum = 0.0
		_refresh_telemetry_hud()
	if _toast_ttl > 0.0:
		_toast_ttl = maxf(0.0, _toast_ttl - delta)
		if _toast_ttl <= 0.0 and _status_toast_panel != null:
			_status_toast_panel.visible = false

# ==============================================================================
# 입력 처리 (빌드 모드와 100% 동일한 호버 클리어·배치·회전·팬·줌·단축키)
# ==============================================================================

func _is_point_over_ui(screen_pos: Vector2) -> bool:
	var panels: Array[Control] = [
		_header_panel, _top_info_panel, _alert_bar_panel, _crew_legend_panel,
		_left_quick_panel, _right_rail_panel, _view_mode_popup,
		_bottom_dock_panel, _selected_card_panel,
		_settings_drawer, _hazard_drawer, _preset_modal,
	]
	for p in panels:
		if p != null and p.visible and p.get_global_rect().has_point(screen_pos):
			return true
	if mode_switcher != null and mode_switcher.is_expanded():
		return true
	return false

func _screen_to_cell(screen_pos: Vector2) -> Vector2i:
	var world_pos := get_canvas_transform().affine_inverse() * screen_pos
	return Vector2i(int(round(world_pos.x / ColonySimScript.CELL)), int(round(world_pos.y / ColonySimScript.CELL)))

func _input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if _is_point_over_ui(mm.position):
			clear_hover_preview()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and (event as InputEventKey).pressed and not (event as InputEventKey).echo:
		var k := (event as InputEventKey).keycode
		var ctrl := (event as InputEventKey).ctrl_pressed
		if ctrl and k == KEY_Z:
			undo()
			get_viewport().set_input_as_handled()
			return
		elif ctrl and k == KEY_Y:
			redo()
			get_viewport().set_input_as_handled()
			return
		match k:
			KEY_Q: rotate_selected(-1)
			KEY_E, KEY_R: rotate_selected(1)
			KEY_X: toggle_symmetry()
			KEY_F: toggle_overwrite()
			KEY_DELETE, KEY_BACKSPACE: toggle_remove_mode()
			KEY_SPACE: cycle_sim_speed()
			KEY_1: set_view_mode("interior")
			KEY_2: set_view_mode("crew_walk")
			KEY_3: set_view_mode("power")
			KEY_4: set_view_mode("thermal_o2")
			KEY_5: set_view_mode("mineral")
		return

	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if _is_point_over_ui(mb.position):
			if not mb.pressed:
				_panning = false
				_painting_left = false
			return
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			zoom_by(1.14)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			zoom_by(1.0 / 1.14)
		elif mb.button_index == MOUSE_BUTTON_RIGHT or mb.button_index == MOUSE_BUTTON_MIDDLE:
			_panning = mb.pressed
			_pan_last_pos = mb.position
		elif mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				_set_open_drawer("")
				if _view_mode_popup != null:
					_view_mode_popup.visible = false
				_painting_left = true
				_last_paint_cell = Vector2i(-999, -999)
				var c := _screen_to_cell(mb.position)
				hover_cell = c
				has_hover_cell = sim.is_in_bounds(c)
				_apply_primary_at_cell(c)
			else:
				_painting_left = false
				_last_paint_cell = Vector2i(-999, -999)

	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if _panning:
			var delta_px := (mm.position - _pan_last_pos) / maxf(0.15, camera.zoom.x)
			camera.position -= delta_px
			_pan_last_pos = mm.position
			if dynamic_layer != null:
				dynamic_layer.queue_redraw()
			return
		if _is_point_over_ui(mm.position):
			clear_hover_preview()
			return
		var c := _screen_to_cell(mm.position)
		hover_cell = c
		has_hover_cell = sim.is_in_bounds(c)
		if _painting_left and c != _last_paint_cell:
			_apply_primary_at_cell(c)
		if dynamic_layer != null:
			dynamic_layer.queue_redraw()

# ==============================================================================
# 건설 · 실행취소 · 대칭 · 덮어쓰기 · 제거 · 3층 카메라 포커스
# ==============================================================================

func _push_undo_snapshot() -> void:
	_undo_stack.append(sim.export_snapshot())
	if _undo_stack.size() > MAX_UNDO_HISTORY:
		_undo_stack.pop_front()
	_redo_stack.clear()
	_sync_action_bar_styles()

func undo() -> bool:
	if _undo_stack.is_empty():
		return false
	_redo_stack.append(sim.export_snapshot())
	var prev: Dictionary = _undo_stack.pop_back()
	sim.restore_snapshot(prev, true)
	_sync_action_bar_styles()
	_sync_retained_layers(false)
	_refresh_telemetry_hud()
	return true

func redo() -> bool:
	if _redo_stack.is_empty():
		return false
	_undo_stack.append(sim.export_snapshot())
	var nxt: Dictionary = _redo_stack.pop_back()
	sim.restore_snapshot(nxt, true)
	_sync_action_bar_styles()
	_sync_retained_layers(false)
	_refresh_telemetry_hud()
	return true

func _apply_primary_at_cell(c: Vector2i) -> void:
	if not sim.is_in_bounds(c):
		return
	_last_paint_cell = c
	if remove_mode:
		var targets: Array[Vector2i] = [c]
		if symmetry_enabled:
			targets.append(Vector2i(SYMMETRY_CENTER_X * 2 - c.x, c.y))
		var removed_any := false
		for tc in targets:
			var b := sim.building_at(tc)
			if b != null and sim.can_remove_building(b):
				if not removed_any:
					_push_undo_snapshot()
				if sim.remove_building(b.uid, true):
					removed_any = true
		if removed_any:
			_sync_retained_layers(false)
			_refresh_telemetry_hud()
		return

	var anchors: Array[Vector2i] = [c]
	if symmetry_enabled:
		var mc := Vector2i(SYMMETRY_CENTER_X * 2 - c.x, c.y)
		if mc != c:
			anchors.append(mc)
	var can_any := false
	for anc in anchors:
		if sim.can_place(selected_kind, anc, selected_turn, overwrite_enabled):
			can_any = true
			break
	if not can_any:
		return
	_push_undo_snapshot()
	var placed := 0
	for anc in anchors:
		if sim.place_building(selected_kind, anc, selected_turn, overwrite_enabled, false) != null:
			placed += 1
	if placed == 0:
		_undo_stack.pop_back()
		_show_toast("크레딧 부족 또는 설치 불가 위치입니다.")
	else:
		_sync_retained_layers(false)
		_refresh_telemetry_hud()
		if dynamic_layer != null:
			dynamic_layer.queue_redraw()

func select_category(cat_id: String) -> void:
	selected_category = cat_id
	_rebuild_palette_strip()
	var entries := ColonySimScript.entries_for_category(cat_id)
	if not entries.is_empty():
		select_building_kind(str(entries[0].kind), false)
	_sync_category_styles()

func select_building_kind(kind: String, keep_hover: bool = false) -> void:
	var sp := ColonySimScript.building_spec(kind)
	if sp.is_empty():
		return
	selected_kind = kind
	remove_mode = false
	if not keep_hover:
		clear_hover_preview()
	if _selected_preview != null:
		_selected_preview.set_building(kind, selected_turn)
	if _selected_name_label != null:
		_selected_name_label.text = str(sp.get("name", kind))
	if _selected_meta_label != null:
		var std_tag := str(sp.get("std_kind", ""))
		var prefix := ("[%s] " % std_tag) if not std_tag.is_empty() else ""
		_selected_meta_label.text = "%s%d CR · %s" % [prefix, int(sp.get("cost", 0)), str(sp.get("summary", ""))]
	_sync_palette_selection()
	_sync_action_bar_styles()
	_sync_retained_layers(false)

func rotate_selected(delta_turn: int) -> void:
	selected_turn = posmod(selected_turn + delta_turn, 4)
	if _selected_preview != null:
		_selected_preview.set_building(selected_kind, selected_turn)
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func toggle_symmetry() -> void:
	symmetry_enabled = not symmetry_enabled
	_sync_action_bar_styles()
	_sync_retained_layers(false)

func toggle_overwrite() -> void:
	overwrite_enabled = not overwrite_enabled
	_sync_action_bar_styles()

func toggle_remove_mode() -> void:
	remove_mode = not remove_mode
	_sync_action_bar_styles()
	_sync_retained_layers(false)

func toggle_fog_of_war() -> void:
	sim.fog_enabled = not sim.fog_enabled
	sim.fog_revision += 1
	if _fog_toggle_btn != null:
		_fog_toggle_btn.text = "ONI 시야 안개: %s" % ("ON" if sim.fog_enabled else "OFF")
	_sync_retained_layers(false)
	_show_toast("ONI 시야 안개(Fog): %s" % ("켜짐" if sim.fog_enabled else "꺼짐"))

func focus_floor(floor_num: int) -> void:
	if camera == null:
		return
	var target_y := 9.0
	if floor_num == 2:
		target_y = 15.0
	elif floor_num == 1:
		target_y = 22.5
	camera.position = Vector2(float(SYMMETRY_CENTER_X) * ColonySimScript.CELL, target_y * ColonySimScript.CELL)
	camera.zoom = Vector2(0.92, 0.92)
	for fn in _floor_buttons:
		var fb: Button = _floor_buttons[fn]
		var act := (int(fn) == floor_num)
		_apply_btn_style(fb, Color("184660") if act else Color("0d1c2e"), Color("6ef2ff") if act else Color("2b4a68"), 8, 4, 3)
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func set_view_mode(vm: String) -> void:
	view_mode = vm
	if _crew_legend_panel != null:
		_crew_legend_panel.visible = (vm == "crew_walk")
	if _view_mode_popup != null:
		_view_mode_popup.visible = false
	for row in ColonySimScript.VIEW_MODES:
		if str(row.id) == vm:
			if _header_subtitle_label != null:
				_header_subtitle_label.text = "콜로니 모드 · %s" % str(row.title)
			break
	for k in _view_mode_buttons:
		var btn: Button = _view_mode_buttons[k]
		var active := (str(k) == vm)
		_apply_btn_style(btn, Color("1a4361") if active else Color("0d1c2e"), Color("6ef2ff") if active else Color("2a4560"), 8)
	_sync_retained_layers(false)
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func cycle_sim_speed() -> void:
	if sim.sim_speed <= 0.01:
		sim.sim_speed = 1.0
	elif sim.sim_speed < 1.5:
		sim.sim_speed = 2.0
	elif sim.sim_speed < 3.0:
		sim.sim_speed = 4.0
	else:
		sim.sim_speed = 0.0
	_refresh_telemetry_hud()

func recruit_one_colonist() -> void:
	if sim.colonists.size() >= ColonySimScript.MAX_POPULATION:
		_show_toast("최대 인구 한도(50명)에 도달했습니다!")
		return
	if sim.colonists.size() >= sim.housing_capacity:
		_show_toast("거주 숙소가 부족합니다! 숙소/대형 거주동을 증설하세요.")
		return
	var added := sim.recruit_colonist(1, false)
	if added > 0:
		_show_toast("신규 이주민 합류! (%d / 50명)" % sim.colonists.size())
		_refresh_telemetry_hud()

func zoom_by(factor: float) -> void:
	if camera == null:
		return
	var nz := clampf(camera.zoom.x * factor, 0.42, 2.2)
	camera.zoom = Vector2(nz, nz)
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func fit_camera_to_colony() -> void:
	if camera == null or sim == null:
		return
	var cell := ColonySimScript.CELL
	camera.position = Vector2(float(SYMMETRY_CENTER_X) * cell, 15.8 * cell)
	var vp := get_viewport_rect().size if get_viewport() != null else Vector2(1280.0, 720.0)
	var span := Vector2(34.0 * cell, 22.0 * cell)
	var z := minf((vp.x - 170.0) / span.x, (vp.y - 260.0) / span.y)
	z = clampf(z, 0.56, 1.05)
	camera.zoom = Vector2(z, z)
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func trigger_hazard_and_notify(kind: String) -> void:
	var msg := sim.trigger_hazard(kind)
	if not msg.is_empty():
		_show_toast(msg)
	_sync_retained_layers(false)
	_refresh_telemetry_hud()
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func _show_toast(msg: String) -> void:
	if _status_toast_label == null or _status_toast_panel == null:
		return
	_status_toast_label.text = msg
	_status_toast_panel.visible = true
	_toast_ttl = 3.2

# ==============================================================================
# UI 빌더 (빌드 모드 동일 스타일 · 3층 복층 점프 · 제로 리빌드 알림 바)
# ==============================================================================

func _make_box(bg: Color, border: Color, radius: int = 10, pad_h: int = 10, pad_v: int = 6, bw: int = 1) -> StyleBoxFlat:
	return UiTheme.make_box(bg, border, radius, pad_h, pad_v, bw)

func _apply_btn_style(btn: Button, bg: Color, border: Color, radius: int = 8, pad_h: int = 8, pad_v: int = 5) -> void:
	btn.add_theme_stylebox_override("normal", _make_box(bg, border, radius, pad_h, pad_v, 1))
	btn.add_theme_stylebox_override("hover", _make_box(bg.lightened(0.08), border.lightened(0.14), radius, pad_h, pad_v, 1))
	btn.add_theme_stylebox_override("pressed", _make_box(bg.darkened(0.10), border.lightened(0.20), radius, pad_h, pad_v, 1))
	btn.add_theme_stylebox_override("disabled", _make_box(Color(bg.r * 0.65, bg.g * 0.65, bg.b * 0.65, 0.72), Color(border.r, border.g, border.b, 0.30), radius, pad_h, pad_v, 1))

func _make_btn(text: String, min_sz: Vector2, cb: Callable, font_sz: int = 15, bg: Color = Color("0d1c2e"), border: Color = Color("2b4a68")) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = min_sz
	b.focus_mode = Control.FOCUS_NONE
	b.clip_text = true
	b.add_theme_font_size_override("font_size", font_sz)
	b.add_theme_color_override("font_color", Color("eef6ff"))
	_apply_btn_style(b, bg, border)
	b.pressed.connect(cb)
	return b

func _build_header_app_bar() -> void:
	_header_panel = PanelContainer.new()
	_header_panel.theme = _ui_theme
	var st := StyleBoxFlat.new()
	st.bg_color = Color(0.024, 0.051, 0.094, 0.96)
	st.border_color = Color(0.12, 0.21, 0.31, 0.92)
	st.border_width_bottom = 1
	st.content_margin_left = 10
	st.content_margin_right = 10
	st.content_margin_top = 4
	st.content_margin_bottom = 4
	_header_panel.add_theme_stylebox_override("panel", st)
	_ui_layer.add_child(_header_panel)

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	_header_panel.add_child(row)

	_header_back_btn = Button.new()
	_header_back_btn.custom_minimum_size = Vector2(44, 44)
	_header_back_btn.focus_mode = Control.FOCUS_NONE
	_header_back_btn.flat = true
	_header_back_btn.pressed.connect(func() -> void:
		_set_open_drawer("")
		if mode_switcher != null:
			mode_switcher.external_trigger_rect = _header_back_btn.get_global_rect()
			mode_switcher.toggle_expanded())
	var bc := CenterContainer.new()
	bc.set_anchors_preset(Control.PRESET_FULL_RECT)
	bc.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bc.add_child(BuildModeScript.VectorIcon.new().setup("back", Color("eef6ff"), Vector2(22, 22)))
	_header_back_btn.add_child(bc)
	row.add_child(_header_back_btn)

	var title_col := VBoxContainer.new()
	title_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title_col.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	title_col.add_theme_constant_override("separation", 0)
	title_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(title_col)

	_header_title_label = Label.new()
	_header_title_label.text = "SCRAP TO STARSHIP"
	_header_title_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_header_title_label.add_theme_font_size_override("font_size", 20)
	_header_title_label.add_theme_color_override("font_color", Color("eef6ff"))
	title_col.add_child(_header_title_label)

	_header_subtitle_label = Label.new()
	_header_subtitle_label.text = "콜로니 모드 · 3층 복층"
	_header_subtitle_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_header_subtitle_label.add_theme_font_size_override("font_size", 14)
	_header_subtitle_label.add_theme_color_override("font_color", Color("54d8ec"))
	title_col.add_child(_header_subtitle_label)

	_header_gear_btn = Button.new()
	_header_gear_btn.custom_minimum_size = Vector2(44, 44)
	_header_gear_btn.focus_mode = Control.FOCUS_NONE
	_header_gear_btn.flat = true
	_header_gear_btn.pressed.connect(func() -> void: _toggle_drawer("settings"))
	var gc := CenterContainer.new()
	gc.set_anchors_preset(Control.PRESET_FULL_RECT)
	gc.mouse_filter = Control.MOUSE_FILTER_IGNORE
	gc.add_child(BuildModeScript.VectorIcon.new().setup("gear", Color("dceaf8"), Vector2(24, 24)))
	_header_gear_btn.add_child(gc)
	row.add_child(_header_gear_btn)

func _build_top_telemetry_pill() -> void:
	_top_info_panel = PanelContainer.new()
	_top_info_panel.theme = _ui_theme
	_top_info_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_top_info_panel.add_theme_stylebox_override("panel", _make_box(Color(0.043, 0.086, 0.141, 0.92), Color(0.18, 0.32, 0.46, 0.92), 20, 14, 5, 1))
	_ui_layer.add_child(_top_info_panel)

	var hbox := HBoxContainer.new()
	hbox.alignment = BoxContainer.ALIGNMENT_CENTER
	hbox.add_theme_constant_override("separation", 12)
	hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_top_info_panel.add_child(hbox)

	for key in ["pop", "power", "life", "res", "temp", "cr"]:
		var lbl := Label.new()
		lbl.add_theme_font_size_override("font_size", 14)
		lbl.add_theme_color_override("font_color", Color("e4f4ff"))
		lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hbox.add_child(lbl)
		_top_stat_labels[key] = lbl

func _build_hazard_alert_bar() -> void:
	_alert_bar_panel = PanelContainer.new()
	_alert_bar_panel.theme = _ui_theme
	_alert_bar_panel.visible = false
	_alert_bar_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_alert_bar_panel.add_theme_stylebox_override("panel", _make_box(Color(0.16, 0.05, 0.08, 0.92), Color(0.95, 0.36, 0.38, 0.88), 16, 12, 4, 1))
	_ui_layer.add_child(_alert_bar_panel)

	_alert_bar_hbox = HBoxContainer.new()
	_alert_bar_hbox.alignment = BoxContainer.ALIGNMENT_CENTER
	_alert_bar_hbox.add_theme_constant_override("separation", 8)
	_alert_bar_hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_alert_bar_panel.add_child(_alert_bar_hbox)

func _build_crew_walk_legend_pill() -> void:
	_crew_legend_panel = PanelContainer.new()
	_crew_legend_panel.theme = _ui_theme
	_crew_legend_panel.visible = false
	_crew_legend_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_crew_legend_panel.add_theme_stylebox_override("panel", _make_box(Color(0.04, 0.08, 0.14, 0.92), Color(0.20, 0.36, 0.48, 0.90), 14, 12, 4, 1))
	_ui_layer.add_child(_crew_legend_panel)

	var hb := HBoxContainer.new()
	hb.alignment = BoxContainer.ALIGNMENT_CENTER
	hb.add_theme_constant_override("separation", 10)
	_crew_legend_panel.add_child(hb)
	for item in [
		{"col": Color("48f5a8"), "txt": "이동 통로"},
		{"col": Color("52c7ff"), "txt": "접근 구획"},
		{"col": Color("ffd24a"), "txt": "도어"},
		{"col": Color("ff4757"), "txt": "도어 없는 격벽"},
	]:
		var chip := HBoxContainer.new()
		chip.add_theme_constant_override("separation", 4)
		var sw := ColorRect.new()
		sw.color = item.col
		sw.custom_minimum_size = Vector2(12, 12)
		chip.add_child(sw)
		var lb := Label.new()
		lb.text = str(item.txt)
		lb.add_theme_font_size_override("font_size", 13)
		lb.add_theme_color_override("font_color", Color("dceefa"))
		chip.add_child(lb)
		hb.add_child(chip)

func _build_left_quick_bar() -> void:
	_left_quick_panel = PanelContainer.new()
	_left_quick_panel.theme = _ui_theme
	_left_quick_panel.add_theme_stylebox_override("panel", _make_box(Color(0.035, 0.070, 0.122, 0.92), Color(0.16, 0.28, 0.42, 0.90), 12, 8, 8, 1))
	_ui_layer.add_child(_left_quick_panel)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 5)
	_left_quick_panel.add_child(vb)

	_recruit_btn = _make_btn("+1 이주 (32/50)", Vector2(132, 32), recruit_one_colonist, 13, Color("13344a"), Color("4ed8ff"))
	_speed_btn = _make_btn("배속 1x", Vector2(132, 30), cycle_sim_speed, 13, Color("11253a"), Color("3a6080"))
	_preset_btn = _make_btn("프리셋·저장", Vector2(132, 30), _open_preset_modal, 13, Color("192b42"), Color("6c8eb5"))
	_hazard_btn = _make_btn("위험요소 ⚠", Vector2(132, 30), func() -> void: _toggle_drawer("hazards"), 13, Color("3b1822"), Color("ff6e78"))
	vb.add_child(_recruit_btn)
	vb.add_child(_speed_btn)
	vb.add_child(_preset_btn)
	vb.add_child(_hazard_btn)

	# 3층(지표면) · 2층(중층) · 1층(코어) 복층 퀵 점프 버튼 바
	var f_row := HBoxContainer.new()
	f_row.add_theme_constant_override("separation", 4)
	vb.add_child(f_row)
	for fn in [3, 2, 1]:
		var f_id: int = fn
		var fb := _make_btn("%dF" % f_id, Vector2(40, 28), func() -> void: focus_floor(f_id), 12, Color("122a40"), Color("3e6c8c"))
		fb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_floor_buttons[f_id] = fb
		f_row.add_child(fb)

func _build_right_zoom_view_rail() -> void:
	_right_rail_panel = PanelContainer.new()
	_right_rail_panel.theme = _ui_theme
	_right_rail_panel.add_theme_stylebox_override("panel", _make_box(Color(0.035, 0.070, 0.122, 0.92), Color(0.16, 0.28, 0.42, 0.90), 14, 6, 8, 1))
	_ui_layer.add_child(_right_rail_panel)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	_right_rail_panel.add_child(vb)

	var zin := _make_btn("+", Vector2(42, 42), func() -> void: zoom_by(1.18), 22)
	var zout := _make_btn("-", Vector2(42, 42), func() -> void: zoom_by(1.0 / 1.18), 22)
	_view_mode_btn = _make_btn("👁", Vector2(42, 42), func() -> void:
		if _view_mode_popup != null:
			_view_mode_popup.visible = not _view_mode_popup.visible, 18, Color("14364e"), Color("5ae2ff"))
	vb.add_child(zin)
	vb.add_child(zout)
	vb.add_child(_view_mode_btn)

	_view_mode_popup = PanelContainer.new()
	_view_mode_popup.theme = _ui_theme
	_view_mode_popup.visible = false
	_view_mode_popup.add_theme_stylebox_override("panel", _make_box(Color(0.04, 0.08, 0.14, 0.96), Color(0.24, 0.48, 0.68, 0.94), 12, 8, 8, 1))
	_ui_layer.add_child(_view_mode_popup)

	var pvb := VBoxContainer.new()
	pvb.add_theme_constant_override("separation", 6)
	_view_mode_popup.add_child(pvb)
	for row in ColonySimScript.VIEW_MODES:
		var vid := str(row.id)
		var b := _make_btn(str(row.label), Vector2(126, 34), func() -> void: set_view_mode(vid), 14)
		_view_mode_buttons[vid] = b
		pvb.add_child(b)

func _build_bottom_dock() -> void:
	_selected_card_panel = PanelContainer.new()
	_selected_card_panel.theme = _ui_theme
	_selected_card_panel.add_theme_stylebox_override("panel", _make_box(Color(0.036, 0.074, 0.130, 0.95), Color(0.22, 0.46, 0.66, 0.92), 12, 10, 8, 1))
	_ui_layer.add_child(_selected_card_panel)

	var shb := HBoxContainer.new()
	shb.add_theme_constant_override("separation", 10)
	_selected_card_panel.add_child(shb)

	_selected_preview = BuildingPreviewCanvas.new()
	_selected_preview.custom_minimum_size = Vector2(56, 56)
	shb.add_child(_selected_preview)

	var info_vb := VBoxContainer.new()
	info_vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	info_vb.add_theme_constant_override("separation", 2)
	shb.add_child(info_vb)

	_selected_name_label = Label.new()
	_selected_name_label.add_theme_font_size_override("font_size", 15)
	_selected_name_label.add_theme_color_override("font_color", Color("eef8ff"))
	info_vb.add_child(_selected_name_label)

	_selected_meta_label = Label.new()
	_selected_meta_label.add_theme_font_size_override("font_size", 13)
	_selected_meta_label.add_theme_color_override("font_color", Color("8cd8f5"))
	_selected_meta_label.clip_text = true
	info_vb.add_child(_selected_meta_label)

	var rot_hb := HBoxContainer.new()
	rot_hb.add_theme_constant_override("separation", 6)
	rot_hb.add_child(_make_btn("↺ L", Vector2(48, 36), func() -> void: rotate_selected(-1), 14, Color("133048"), Color("499bc2")))
	rot_hb.add_child(_make_btn("↻ R", Vector2(48, 36), func() -> void: rotate_selected(1), 14, Color("133048"), Color("499bc2")))
	shb.add_child(rot_hb)

	_bottom_dock_panel = PanelContainer.new()
	_bottom_dock_panel.theme = _ui_theme
	_bottom_dock_panel.add_theme_stylebox_override("panel", _make_box(Color(0.025, 0.052, 0.096, 0.96), Color(0.15, 0.27, 0.40, 0.94), 14, 10, 8, 1))
	_ui_layer.add_child(_bottom_dock_panel)

	var dvb := VBoxContainer.new()
	dvb.add_theme_constant_override("separation", 6)
	_bottom_dock_panel.add_child(dvb)

	_category_tabs_hbox = HBoxContainer.new()
	_category_tabs_hbox.add_theme_constant_override("separation", 6)
	dvb.add_child(_category_tabs_hbox)
	for cat in ColonySimScript.CATEGORIES:
		var cid := str(cat.id)
		var tab := _make_btn(str(cat.label), Vector2(96, 32), func() -> void: select_category(cid), 14)
		tab.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_category_buttons[cid] = tab
		_category_tabs_hbox.add_child(tab)

	_palette_scroll = FlickScrollScript.new()
	_palette_scroll.custom_minimum_size = Vector2(0, 84)
	_palette_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
	_palette_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	dvb.add_child(_palette_scroll)

	_palette_hbox = HBoxContainer.new()
	_palette_hbox.add_theme_constant_override("separation", 8)
	_palette_scroll.add_child(_palette_hbox)

	_action_bar_hbox = HBoxContainer.new()
	_action_bar_hbox.add_theme_constant_override("separation", 6)
	dvb.add_child(_action_bar_hbox)
	_undo_btn = _make_btn("UNDO", Vector2(72, 34), undo, 14)
	_redo_btn = _make_btn("REDO", Vector2(72, 34), redo, 14)
	_sym_btn = _make_btn("대칭", Vector2(72, 34), toggle_symmetry, 14)
	_overwrite_btn = _make_btn("덮어쓰기", Vector2(82, 34), toggle_overwrite, 14)
	_remove_btn = _make_btn("제거", Vector2(72, 34), toggle_remove_mode, 14)
	for ab in [_undo_btn, _redo_btn, _sym_btn, _overwrite_btn, _remove_btn]:
		ab.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_action_bar_hbox.add_child(ab)

func _rebuild_palette_strip() -> void:
	for ch in _palette_hbox.get_children():
		ch.queue_free()
	_palette_cards.clear()
	for entry in ColonySimScript.entries_for_category(selected_category):
		var kind := str(entry.kind)
		var btn := Button.new()
		btn.custom_minimum_size = Vector2(150, 76)
		btn.focus_mode = Control.FOCUS_NONE
		btn.pressed.connect(func() -> void: select_building_kind(kind, false))
		_apply_btn_style(btn, Color("0b1829"), Color("22415c"), 10, 6, 4)

		var hb := HBoxContainer.new()
		hb.set_anchors_preset(Control.PRESET_FULL_RECT)
		hb.offset_left = 6
		hb.offset_right = -6
		hb.offset_top = 4
		hb.offset_bottom = -4
		hb.add_theme_constant_override("separation", 6)
		hb.mouse_filter = Control.MOUSE_FILTER_IGNORE
		btn.add_child(hb)

		var pv := BuildingPreviewCanvas.new()
		pv.custom_minimum_size = Vector2(48, 48)
		pv.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		pv.mouse_filter = Control.MOUSE_FILTER_IGNORE
		pv.set_building(kind, 0)
		hb.add_child(pv)

		var tvb := VBoxContainer.new()
		tvb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tvb.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		tvb.add_theme_constant_override("separation", 2)
		tvb.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hb.add_child(tvb)

		var nl := Label.new()
		nl.text = str(entry.name).split(" (")[0]
		nl.clip_text = true
		nl.add_theme_font_size_override("font_size", 13)
		nl.add_theme_color_override("font_color", Color("eef6ff"))
		nl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		tvb.add_child(nl)

		var cl := Label.new()
		cl.text = "%d CR" % int(entry.get("cost", 0))
		cl.add_theme_font_size_override("font_size", 12)
		cl.add_theme_color_override("font_color", Color("ffd466"))
		cl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		tvb.add_child(cl)

		_palette_hbox.add_child(btn)
		_palette_cards[kind] = btn
	_sync_category_styles()
	_sync_palette_selection()

func _sync_category_styles() -> void:
	for cid in _category_buttons:
		var b: Button = _category_buttons[cid]
		var active := (str(cid) == selected_category)
		_apply_btn_style(b, Color("174361") if active else Color("0b1829"), Color("6ef2ff") if active else Color("23405c"), 8)

func _sync_palette_selection() -> void:
	for kind in _palette_cards:
		var b: Button = _palette_cards[kind]
		var active := (str(kind) == selected_kind and not remove_mode)
		_apply_btn_style(b, Color("17425e") if active else Color("0b1829"), Color("6ef2ff") if active else Color("22415c"), 10, 6, 4)

func _sync_action_bar_styles() -> void:
	if _undo_btn != null:
		_undo_btn.disabled = _undo_stack.is_empty()
	if _redo_btn != null:
		_redo_btn.disabled = _redo_stack.is_empty()
	if _sym_btn != null:
		_apply_btn_style(_sym_btn, Color("164860") if symmetry_enabled else Color("0d1c2e"), Color("6ef2ff") if symmetry_enabled else Color("2b4a68"), 8)
	if _overwrite_btn != null:
		_apply_btn_style(_overwrite_btn, Color("473616") if overwrite_enabled else Color("0d1c2e"), Color("ffd24a") if overwrite_enabled else Color("2b4a68"), 8)
	if _remove_btn != null:
		_apply_btn_style(_remove_btn, Color("571c26") if remove_mode else Color("0d1c2e"), Color("ff5c66") if remove_mode else Color("2b4a68"), 8)

func _build_settings_drawer() -> void:
	_settings_drawer = PanelContainer.new()
	_settings_drawer.theme = _ui_theme
	_settings_drawer.visible = false
	_settings_drawer.add_theme_stylebox_override("panel", _make_box(Color(0.036, 0.072, 0.130, 0.96), Color(0.24, 0.46, 0.66, 0.94), 12, 10, 10, 1))
	_ui_layer.add_child(_settings_drawer)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 6)
	_settings_drawer.add_child(vb)

	var hdr := Label.new()
	hdr.text = "콜로니 도구 · ONI 시야 설정"
	hdr.add_theme_font_size_override("font_size", 14)
	hdr.add_theme_color_override("font_color", Color("7ceeff"))
	vb.add_child(hdr)

	_fog_toggle_btn = _make_btn("ONI 시야 안개: ON", Vector2(204, 32), toggle_fog_of_war, 13, Color("13384a"), Color("5ae2ff"))
	vb.add_child(_fog_toggle_btn)
	vb.add_child(_make_btn("전체 3층 카메라 맞춤", Vector2(204, 32), func() -> void:
		fit_camera_to_colony()
		_set_open_drawer(""), 13))
	vb.add_child(_make_btn("새 행성 지층 생성", Vector2(204, 32), func() -> void:
		sim.planet_seed += 137
		sim.load_preset("outpost_alpha")
		fit_camera_to_colony()
		_sync_retained_layers(true)
		_refresh_telemetry_hud()
		_set_open_drawer(""), 13))
	vb.add_child(_make_btn("화면 가로/세로 전환", Vector2(204, 32), func() -> void:
		if mode_switcher != null:
			mode_switcher.toggle_orientation()
		_set_open_drawer(""), 13))

func _build_hazard_drawer() -> void:
	_hazard_drawer = PanelContainer.new()
	_hazard_drawer.theme = _ui_theme
	_hazard_drawer.visible = false
	_hazard_drawer.add_theme_stylebox_override("panel", _make_box(Color(0.10, 0.04, 0.07, 0.96), Color(0.95, 0.40, 0.44, 0.92), 12, 10, 10, 1))
	_ui_layer.add_child(_hazard_drawer)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 4)
	_hazard_drawer.add_child(vb)

	var hdr := Label.new()
	hdr.text = "7대 행성 위험요소 테스트"
	hdr.add_theme_font_size_override("font_size", 13)
	hdr.add_theme_color_override("font_color", Color("ff9e78"))
	vb.add_child(hdr)

	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 6)
	grid.add_theme_constant_override("v_separation", 4)
	vb.add_child(grid)

	for row in [
		{"id": "meteor", "label": "☄ 운석 낙하"},
		{"id": "wild_alien", "label": "🪲 야생 외계생물"},
		{"id": "alien_fleet", "label": "🛸 지성 외계함대"},
		{"id": "disease", "label": "🦠 질병 발발"},
		{"id": "heatwave", "label": "🔥 행성 폭염"},
		{"id": "coldsnap", "label": "❄ 극저온 한파"},
		{"id": "food_shortage", "label": "🌾 식량 부족"},
		{"id": "resource_shortage", "label": "⛏ 자원 부족"},
		{"id": "all_demo", "label": "⚠ 복합 재난"},
	]:
		var hid := str(row.id)
		grid.add_child(_make_btn(str(row.label), Vector2(152, 26), func() -> void:
			trigger_hazard_and_notify(hid), 12, Color("29141d"), Color("c75460")))
	grid.add_child(_make_btn("✓ 위험 초기화", Vector2(152, 26), func() -> void:
		sim.clear_hazards()
		sim.food_stock = maxf(sim.food_stock, 180.0)
		sim.ore_stock = maxf(sim.ore_stock, 220.0)
		sim.alloy_stock = maxf(sim.alloy_stock, 180.0)
		sim.water_stock = maxf(sim.water_stock, 180.0)
		_sync_retained_layers(false)
		_show_toast("모든 위험요소가 해소되었습니다.")
		_refresh_telemetry_hud()
		_set_open_drawer(""), 12, Color("13382c"), Color("4ef5a8")))

func _toggle_drawer(name_id: String) -> void:
	_set_open_drawer("" if _open_drawer == name_id else name_id)

func _set_open_drawer(name_id: String) -> void:
	_open_drawer = name_id
	if _settings_drawer != null:
		_settings_drawer.visible = (name_id == "settings")
	if _hazard_drawer != null:
		_hazard_drawer.visible = (name_id == "hazards")

func _build_preset_modal() -> void:
	_preset_modal = PanelContainer.new()
	_preset_modal.theme = _ui_theme
	_preset_modal.visible = false
	_preset_modal.add_theme_stylebox_override("panel", _make_box(Color(0.032, 0.066, 0.120, 0.97), Color(0.32, 0.62, 0.84, 0.95), 14, 14, 12, 2))
	_ui_layer.add_child(_preset_modal)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	_preset_modal.add_child(vb)

	var top := HBoxContainer.new()
	var title := Label.new()
	title.text = "3층 복층 콜로니 프리셋 · 내 저장 슬롯"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.add_theme_font_size_override("font_size", 16)
	title.add_theme_color_override("font_color", Color("7ceeff"))
	top.add_child(title)
	top.add_child(_make_btn("닫기", Vector2(64, 30), func() -> void: _preset_modal.visible = false, 14))
	vb.add_child(top)

	var save_row := HBoxContainer.new()
	save_row.add_theme_constant_override("separation", 6)
	for slot_i in [1, 2, 3]:
		var sidx: int = slot_i
		var sb := _make_btn("슬롯 %d 저장" % sidx, Vector2(110, 32), func() -> void:
			ColonySimScript.save_user_slot(sidx, "내 콜로니 #%d (%d명)" % [sidx, sim.colonists.size()], sim.export_snapshot())
			_show_toast("슬롯 %d에 현재 콜로니 저장 완료!" % sidx)
			_rebuild_preset_modal_rows(), 13, Color("143b4f"), Color("5ae2ff"))
		sb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		save_row.add_child(sb)
	vb.add_child(save_row)

	var sc := ScrollContainer.new()
	sc.custom_minimum_size = Vector2(0, 250)
	vb.add_child(sc)

	_preset_list_vbox = VBoxContainer.new()
	_preset_list_vbox.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_preset_list_vbox.add_theme_constant_override("separation", 6)
	sc.add_child(_preset_list_vbox)

func _open_preset_modal() -> void:
	_set_open_drawer("")
	_rebuild_preset_modal_rows()
	_preset_modal.visible = true

func _rebuild_preset_modal_rows() -> void:
	for ch in _preset_list_vbox.get_children():
		ch.queue_free()
	var slots := ColonySimScript.load_user_slots()
	if not slots.is_empty():
		var u_hdr := Label.new()
		u_hdr.text = "★ 내 저장 콜로니"
		u_hdr.add_theme_font_size_override("font_size", 14)
		u_hdr.add_theme_color_override("font_color", Color("ffd466"))
		_preset_list_vbox.add_child(u_hdr)
		var keys := slots.keys()
		keys.sort()
		for k in keys:
			var entry: Dictionary = slots[k]
			var sidx := int(k)
			var row := HBoxContainer.new()
			row.add_theme_constant_override("separation", 6)
			var load_b := _make_btn(str(entry.get("name", "내 콜로니 #%d" % sidx)), Vector2(260, 34), func() -> void:
				sim.restore_snapshot(entry, false)
				_undo_stack.clear()
				_redo_stack.clear()
				fit_camera_to_colony()
				_sync_retained_layers(true)
				_refresh_telemetry_hud()
				_preset_modal.visible = false
				_show_toast("저장 슬롯 %d 불러오기 완료!" % sidx), 14, Color("16364d"), Color("ffd466"))
			load_b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			row.add_child(load_b)
			row.add_child(_make_btn("삭제", Vector2(56, 34), func() -> void:
				ColonySimScript.delete_user_slot(sidx)
				_rebuild_preset_modal_rows(), 13, Color("471c24"), Color("ff6c78")))
			_preset_list_vbox.add_child(row)

	var b_hdr := Label.new()
	b_hdr.text = "기본 3층 복층 콜로니 프리셋"
	b_hdr.add_theme_font_size_override("font_size", 14)
	b_hdr.add_theme_color_override("font_color", Color("7ceeff"))
	_preset_list_vbox.add_child(b_hdr)
	for pr in ColonySimScript.get_presets():
		var pid := str(pr.id)
		var b := _make_btn("%s — %s" % [str(pr.name), str(pr.desc)], Vector2(360, 38), func() -> void:
			sim.load_preset(pid)
			_undo_stack.clear()
			_redo_stack.clear()
			fit_camera_to_colony()
			_sync_retained_layers(true)
			_refresh_telemetry_hud()
			_preset_modal.visible = false
			_show_toast("프리셋 '%s' 로드 완료!" % str(pr.name)), 13, Color("0f253b"), Color("3b6a94"))
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_preset_list_vbox.add_child(b)

func _build_status_toast() -> void:
	_status_toast_panel = PanelContainer.new()
	_status_toast_panel.theme = _ui_theme
	_status_toast_panel.visible = false
	_status_toast_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_status_toast_panel.add_theme_stylebox_override("panel", _make_box(Color(0.06, 0.14, 0.22, 0.94), Color(0.45, 0.92, 1.0, 0.90), 14, 14, 6, 1))
	_ui_layer.add_child(_status_toast_panel)
	_status_toast_label = Label.new()
	_status_toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_status_toast_label.add_theme_font_size_override("font_size", 14)
	_status_toast_label.add_theme_color_override("font_color", Color("eefaff"))
	_status_toast_panel.add_child(_status_toast_label)

func _refresh_telemetry_hud() -> void:
	if sim == null or _top_stat_labels.is_empty():
		return
	var pop_lbl: Label = _top_stat_labels["pop"]
	pop_lbl.text = "인구 %d/%d(MAX50)" % [sim.colonists.size(), sim.housing_capacity]
	var pw_lbl: Label = _top_stat_labels["power"]
	pw_lbl.text = "전력 %+.0f/%.0f" % [sim.power_supply, sim.power_demand]
	pw_lbl.add_theme_color_override("font_color", Color("ff6c78") if sim.power_efficiency < 0.85 else Color("ffd466"))
	var life_lbl: Label = _top_stat_labels["life"]
	life_lbl.text = "O2 %.0f%% · 식량 %.0f" % [sim.oxygen_pct, sim.food_stock]
	life_lbl.add_theme_color_override("font_color", Color("ff6270") if sim.starvation_active else Color("78f5c4"))
	var res_lbl: Label = _top_stat_labels["res"]
	res_lbl.text = "광 %.0f · 합 %.0f · 돌 %.0f" % [sim.ore_stock, sim.alloy_stock, sim.stone_stock]
	var temp_lbl: Label = _top_stat_labels["temp"]
	temp_lbl.text = "%.0f°C" % sim.avg_temp_c
	temp_lbl.add_theme_color_override("font_color", Color("ff6e42") if sim.thermal_state == "overheat" else (Color("6ce8ff") if sim.thermal_state == "freezing" else Color("dceefa")))
	var cr_lbl: Label = _top_stat_labels["cr"]
	cr_lbl.text = "%d CR" % int(sim.credits)

	if _recruit_btn != null:
		_recruit_btn.text = "+1 이주 (%d/50)" % sim.colonists.size()
	if _speed_btn != null:
		_speed_btn.text = "일시정지 ❚❚" if sim.sim_speed <= 0.01 else ("배속 %.0fx" % sim.sim_speed)

	# 7대 위험요소 알림 배너: 시그니처 변경 시에만 노드 재구성 (GC/레이아웃 낭비 0!)
	var alerts := sim.get_active_hazard_alerts()
	var sig_parts := PackedStringArray()
	for al in alerts:
		sig_parts.append(str(al.label))
	var sig := "|".join(sig_parts)
	if sig != _last_alert_sig and _alert_bar_panel != null and _alert_bar_hbox != null:
		_last_alert_sig = sig
		alert_rebuild_count += 1
		for ch in _alert_bar_hbox.get_children():
			ch.queue_free()
		_alert_bar_panel.visible = not alerts.is_empty()
		for al in alerts:
			var badge := PanelContainer.new()
			var col: Color = al.color
			badge.add_theme_stylebox_override("panel", _make_box(Color(col.r * 0.24, col.g * 0.24, col.b * 0.24, 0.92), col, 10, 8, 2, 1))
			var lb := Label.new()
			lb.text = "⚠ " + str(al.label)
			lb.add_theme_font_size_override("font_size", 13)
			lb.add_theme_color_override("font_color", col.lightened(0.22))
			badge.add_child(lb)
			_alert_bar_hbox.add_child(badge)

func _sync_responsive_layout() -> void:
	var vp := get_viewport_rect().size if get_viewport() != null else Vector2(1280.0, 720.0)
	var portrait := vp.y > vp.x or vp.x < 920.0
	var header_h := 56.0
	_header_panel.position = Vector2(0.0, 0.0)
	_header_panel.size = Vector2(vp.x, header_h)

	var pill_w := minf(vp.x - 24.0, 690.0 if portrait else 880.0)
	_top_info_panel.size = Vector2(pill_w, 34.0)
	_top_info_panel.position = Vector2((vp.x - pill_w) * 0.5, header_h + 6.0)

	var alert_w := minf(vp.x - 24.0, 680.0 if portrait else 840.0)
	_alert_bar_panel.size = Vector2(alert_w, 30.0)
	_alert_bar_panel.position = Vector2((vp.x - alert_w) * 0.5, header_h + 44.0)

	var leg_w := minf(vp.x - 24.0, 440.0)
	_crew_legend_panel.size = Vector2(leg_w, 28.0)
	_crew_legend_panel.position = Vector2((vp.x - leg_w) * 0.5, header_h + 78.0)

	_left_quick_panel.size = Vector2(148.0, 194.0)
	_left_quick_panel.position = Vector2(10.0, header_h + 48.0 if portrait else header_h + 12.0)

	_right_rail_panel.size = Vector2(56.0, 158.0)
	_right_rail_panel.position = Vector2(vp.x - 66.0, header_h + 48.0 if portrait else header_h + 12.0)

	_view_mode_popup.size = Vector2(146.0, 214.0)
	_view_mode_popup.position = Vector2(_right_rail_panel.position.x - 154.0, _right_rail_panel.position.y)

	var dock_w := minf(vp.x - 16.0, 700.0 if portrait else 960.0)
	var dock_h := 178.0
	_bottom_dock_panel.size = Vector2(dock_w, dock_h)
	_bottom_dock_panel.position = Vector2((vp.x - dock_w) * 0.5, vp.y - dock_h - 8.0)

	var card_w := minf(dock_w, 480.0)
	var card_h := 72.0
	_selected_card_panel.size = Vector2(card_w, card_h)
	_selected_card_panel.position = Vector2(_bottom_dock_panel.position.x, _bottom_dock_panel.position.y - card_h - 6.0)

	_settings_drawer.size = Vector2(226.0, 196.0)
	_settings_drawer.position = Vector2(vp.x - 236.0, header_h + 8.0)

	_hazard_drawer.size = Vector2(332.0, 198.0)
	_hazard_drawer.position = Vector2(_left_quick_panel.position.x + 154.0, header_h + 84.0)

	var mod_w := minf(vp.x - 32.0, 560.0)
	var mod_h := minf(vp.y - 120.0, 410.0)
	_preset_modal.size = Vector2(mod_w, mod_h)
	_preset_modal.position = Vector2((vp.x - mod_w) * 0.5, (vp.y - mod_h) * 0.5)

	var toast_w := minf(vp.x - 40.0, 460.0)
	_status_toast_panel.size = Vector2(toast_w, 34.0)
	_status_toast_panel.position = Vector2((vp.x - toast_w) * 0.5, _selected_card_panel.position.y - 42.0)
