class_name ColonyMode
extends Node2D

## 3차원 복층 레이어(지표면 0F · B1F · B2F) 행성 콜로니 모드 (36×24 · 최대 인구 50명).
## - 지표면(0F) / B1F / B2F 단일 레이어 전환 방식 (한 화면에 1개 층만 표시, 3층 동시 노출 금지)
## - 빌드 모드(BuildMode)와 100% 동일한 하단 3단 도크·메탈릭 슬롯 카드·선택 파트 창·VectorIcon·설치 UX/UI 재사용
## - 이미지 늘리기 원천 금지(네이티브 종횡비 고정) + 표준 Balance.MODULES 풋프린트 공유 + 전용 더미 텍스처
## - 지표면(0F): 지표 타일 전용 + 태양광 / 지하(B1F·B2F): ONI 지질 + 마인크래프트 던전 3D 동굴 + 동적 2D 조명 + ONI 시야 안개
## - 일반 전투모드 로직 100% 재사용 (이동 조작만 제외): BlueprintLibrary 프리셋 적 함선(EnemyShip) + TargetTrackingVisual 타겟 지정 + Balance.WEAPONS & Projectile 실전 교전

const ColonySimScript = preload("res://scripts/colony_sim.gd")
const BalanceData = preload("res://scripts/balance.gd")
const BuildModeScript = preload("res://scripts/build_mode.gd")
const ModeSwitcherScript = preload("res://scripts/mode_switcher.gd")
const CosmoteerAssetsScript = preload("res://scripts/cosmoteer_assets.gd")
const FtlCrewAssetsScript = preload("res://scripts/ftl_crew_assets.gd")
const FlickScrollScript = preload("res://scripts/flick_scroll_container.gd")
const UiTheme = preload("res://scripts/ui_scale_theme.gd")
const OniTerrainShader = preload("res://shaders/oni_colony_terrain.gdshader")
const OniTileSurfaceShader = preload("res://shaders/oni_tile_surface.gdshader")
const OniUndergroundAtlasTex = preload("res://assets/colony/oni_underground_atlas.webp")
const OniNormalNoiseTex = preload("res://assets/colony/oni_normal_noise.webp")
const MsCatapultAtlasTex = preload("res://assets/colony/ms_catapult_sprites.webp")
const BlueprintLibraryScript = preload("res://scripts/blueprint_library.gd")
const ShipBodyScript = preload("res://scripts/ship_body.gd")
const EnemyShipScript = preload("res://scripts/enemy_ship.gd")
const ProjectileScript = preload("res://scripts/projectile.gd")
const TrackingVisual = preload("res://scripts/target_tracking_visual.gd")
const CombatFxScript = preload("res://scripts/combat_fx.gd")
const CosmoteerSfxScript = preload("res://scripts/cosmoteer_sfx.gd")
const CosmoteerWeaponRigsScript = preload("res://scripts/cosmoteer_weapon_rigs.gd")
const CombatRuntimeScript = preload("res://scripts/combat_runtime.gd")
const HudOverlayScript = preload("res://scripts/hud_overlay.gd")
const SonarPulseScript = preload("res://scripts/sonar_pulse.gd")
const SonarResultPopupScript = preload("res://scripts/sonar_result_popup.gd")
const TouchPinchScript = preload("res://scripts/touch_pinch_helper.gd")

const MAX_UNDO_HISTORY := 50
const SYMMETRY_CENTER_X := 32
const TARGET_LOCK_HOLD_SET_SEC := 0.25
const TARGET_LOCK_ACQUIRE_DURATION := 0.85
const ENEMY_PRESET_POOL := ["starter", "laser_destroyer", "deck_cruiser", "rail_sniper"]

# ==============================================================================
# 공용 렌더링 유틸: 이미지 늘리기 금지(원본 종횡비 고정) + 더미 텍스처 렌더러
# ==============================================================================

class PartRenderUtil:
	static func compute_no_stretch_draw_transform(tex: Texture2D, rect: Rect2, quarter_turn: int) -> Dictionary:
		var center := rect.get_center()
		if tex == null:
			return {"center": center, "rot": float(posmod(quarter_turn, 4)) * PI * 0.5, "size": rect.size}
		var tsz := tex.get_size()
		var tw := maxf(1.0, tsz.x)
		var th := maxf(1.0, tsz.y)
		var q := posmod(quarter_turn, 4)
		var unrot_w := rect.size.x if (q % 2 == 0) else rect.size.y
		var unrot_h := rect.size.y if (q % 2 == 0) else rect.size.x
		var extra_rot := 0.0
		var tex_portrait := th > tw * 1.15
		var tex_landscape := tw > th * 1.15
		var box_landscape := unrot_w > unrot_h * 1.15
		var box_portrait := unrot_h > unrot_w * 1.15
		if (tex_portrait and box_landscape) or (tex_landscape and box_portrait):
			extra_rot = PI * 0.5
		var avail_w := maxf(4.0, (unrot_h if extra_rot > 0.1 else unrot_w) - 2.0)
		var avail_h := maxf(4.0, (unrot_w if extra_rot > 0.1 else unrot_h) - 2.0)
		var scale_u := minf(avail_w / tw, avail_h / th)
		var drawn_sz := Vector2(tw * scale_u, th * scale_u)
		var rot := float(q) * PI * 0.5 + extra_rot
		return {"center": center, "rot": rot, "size": drawn_sz}

	static func draw_dummy_part_texture(
		canvas: CanvasItem,
		sp: Dictionary,
		rect: Rect2,
		cells: Array[Vector2i],
		min_c: Vector2i,
		cell_px: float,
		font: Font,
		alpha: float = 1.0
	) -> void:
		var fill_col := Color(str(sp.get("fill", "264154")))
		var stroke_col := Color(str(sp.get("stroke", "6ce6ff")))
		var tag := str(sp.get("dummy_tag", str(sp.get("name", "PART")).left(4)))

		for c in cells:
			var cr := Rect2(rect.position + Vector2(c - min_c) * cell_px + Vector2(1.5, 1.5), Vector2(cell_px - 3.0, cell_px - 3.0))
			var inner := cr.grow(-3.0)
			canvas.draw_rect(cr, Color(fill_col.r * 0.82, fill_col.g * 0.82, fill_col.b * 0.82, 0.94 * alpha), true)
			canvas.draw_rect(inner, Color(fill_col.r * 1.08, fill_col.g * 1.08, fill_col.b * 1.08, 0.90 * alpha), true)
			canvas.draw_line(inner.position + Vector2(2.0, inner.size.y - 2.0), inner.position + Vector2(inner.size.x - 2.0, 2.0), Color(stroke_col.r, stroke_col.g, stroke_col.b, 0.22 * alpha), 1.2)
			canvas.draw_rect(cr, Color(stroke_col.r, stroke_col.g, stroke_col.b, 0.65 * alpha), false, 1.2)
			var rcol := Color(stroke_col.r, stroke_col.g, stroke_col.b, 0.55 * alpha)
			for rx in [cr.position.x + 3.0, cr.end.x - 3.0]:
				for ry in [cr.position.y + 3.0, cr.end.y - 3.0]:
					canvas.draw_circle(Vector2(rx, ry), 1.3, rcol)

		var badge_w := minf(rect.size.x - 6.0, maxf(24.0, float(tag.length()) * 7.2 + 8.0))
		var badge_h := minf(rect.size.y - 6.0, 17.0)
		var b_rect := Rect2(rect.get_center() - Vector2(badge_w * 0.5, badge_h * 0.5), Vector2(badge_w, badge_h))
		canvas.draw_rect(b_rect, Color(0.03, 0.07, 0.12, 0.88 * alpha), true)
		canvas.draw_rect(b_rect, Color(stroke_col.r, stroke_col.g, stroke_col.b, 0.82 * alpha), false, 1.1)
		if font != null and badge_h >= 11.0:
			var fsz := 10 if cell_px >= 24.0 else 8
			var ts := font.get_string_size(tag, HORIZONTAL_ALIGNMENT_LEFT, -1, fsz)
			var pos := Vector2(b_rect.get_center().x - ts.x * 0.5, b_rect.get_center().y + float(fsz) * 0.36)
			canvas.draw_string(font, pos, tag, HORIZONTAL_ALIGNMENT_LEFT, -1, fsz, Color(0.92, 0.98, 1.0, alpha))

	## ms_catapult_sprites.webp (512x512, 8x8 그리드, 64x64 셀) 단일 스프라이트 모션 프레임 렌더
	static func draw_ms_atlas_cell(canvas: CanvasItem, col: int, row: int, rect: Rect2, modulate: Color = Color.WHITE) -> void:
		if MsCatapultAtlasTex == null:
			return
		var src := Rect2(float(col * 64), float(row * 64), 64.0, 64.0)
		canvas.draw_texture_rect_region(MsCatapultAtlasTex, rect, src, modulate)

	## 3x4 모빌 슈트 / 소형 전투기 전용 파츠 조립체 + 부스터 화염 모션 렌더
	static func draw_ms_craft(canvas: CanvasItem, grid: Dictionary, center: Vector2, tile_px: float, rot: float = 0.0, booster_frame: int = -1) -> void:
		if MsCatapultAtlasTex == null or grid.is_empty():
			return
		canvas.draw_set_transform(center, rot, Vector2.ONE)
		var ox := -float(ColonySimScript.MS_GRID_W) * tile_px * 0.5
		var oy := -float(ColonySimScript.MS_GRID_H) * tile_px * 0.5
		if booster_frame >= 0:
			var f_idx := posmod(booster_frame, 4)
			var flame_r := Rect2(Vector2(-tile_px * 1.15, float(ColonySimScript.MS_GRID_H) * tile_px * 0.40), Vector2(tile_px * 2.3, tile_px * 1.95))
			draw_ms_atlas_cell(canvas, f_idx, 6, flame_r, Color(1.0, 1.0, 1.0, 0.95))
		for c_v in grid.keys():
			var c: Vector2i = c_v
			var pk := str(grid[c_v])
			if not ColonySimScript.MS_PARTS.has(pk):
				continue
			var sp: Dictionary = ColonySimScript.MS_PARTS[pk]
			var r := Rect2(Vector2(ox + float(c.x) * tile_px, oy + float(c.y) * tile_px), Vector2(tile_px, tile_px))
			draw_ms_atlas_cell(canvas, int(sp.get("col", 0)), int(sp.get("row", 4)), r, Color.WHITE)
		canvas.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

static func compute_no_stretch_draw_transform(tex: Texture2D, rect: Rect2, quarter_turn: int) -> Dictionary:
	return PartRenderUtil.compute_no_stretch_draw_transform(tex, rect, quarter_turn)

static func draw_dummy_part_texture(
	canvas: CanvasItem,
	sp: Dictionary,
	rect: Rect2,
	cells: Array[Vector2i],
	min_c: Vector2i,
	cell_px: float,
	font: Font,
	alpha: float = 1.0
) -> void:
	PartRenderUtil.draw_dummy_part_texture(canvas, sp, rect, cells, min_c, cell_px, font, alpha)


# ==============================================================================
# 빌드 모드(BuildMode.PartSlotCard)와 동일한 풋프린트 비례 메탈릭 슬롯 카드
# ==============================================================================

class ColonySlotCard extends Control:
	signal slot_pressed(part_kind: String)

	var kind: String = "colony_corridor"
	var selected: bool = false
	var quarter_turn: int = 0
	var unit_px: float = 28.0
	var grid_cols: int = 1
	var grid_rows: int = 1
	var ui_font: Font = null
	var _press_pos := Vector2.ZERO
	var _pressed_inside := false

	func setup(p_kind: String, p_selected: bool, p_turn: int = 0, p_unit_px: float = 28.0, p_font: Font = null) -> ColonySlotCard:
		kind = p_kind
		selected = p_selected
		ui_font = p_font
		size_flags_vertical = Control.SIZE_SHRINK_CENTER
		mouse_filter = Control.MOUSE_FILTER_PASS
		update_transform(p_turn, p_unit_px)
		return self

	func update_transform(p_turn: int, p_unit_px: float) -> void:
		quarter_turn = posmod(p_turn, 4)
		unit_px = p_unit_px
		var sp: Dictionary = ColonySimScript.building_spec(kind)
		var raw_fp: Array = sp.get("footprint", [Vector2i.ZERO])
		var min_c := Vector2i(99, 99)
		var max_c := Vector2i(-99, -99)
		for off_v in raw_fp:
			var rot: Vector2i = ColonySimScript.rotate_offset(off_v as Vector2i, quarter_turn)
			min_c.x = mini(min_c.x, rot.x)
			min_c.y = mini(min_c.y, rot.y)
			max_c.x = maxi(max_c.x, rot.x)
			max_c.y = maxi(max_c.y, rot.y)
		grid_cols = maxi(1, max_c.x - min_c.x + 1)
		grid_rows = maxi(1, max_c.y - min_c.y + 1)
		var eff_u := minf(unit_px, 60.0 / float(maxi(grid_rows, 1)))
		custom_minimum_size = Vector2(roundf(float(grid_cols) * eff_u + 14.0), roundf(float(grid_rows) * eff_u + 14.0))
		queue_redraw()

	func set_selected(p_sel: bool) -> void:
		if selected != p_sel:
			selected = p_sel
			queue_redraw()

	func _gui_input(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			var mb := event as InputEventMouseButton
			if mb.device == -1:
				return
			if mb.pressed:
				_pressed_inside = true
				_press_pos = mb.global_position
			elif _pressed_inside:
				_pressed_inside = false
				if mb.global_position.distance_to(_press_pos) < 11.0:
					slot_pressed.emit(kind)
					accept_event()
		elif event is InputEventScreenTouch:
			var st := event as InputEventScreenTouch
			if st.pressed:
				_pressed_inside = true
				_press_pos = st.position
			elif _pressed_inside:
				_pressed_inside = false
				if st.position.distance_to(_press_pos) < 12.0:
					slot_pressed.emit(kind)
					accept_event()

	func _draw() -> void:
		var outer := Rect2(Vector2(2, 2), size - Vector2(4, 4))
		var sb := StyleBoxFlat.new()
		sb.bg_color = Color(0.11, 0.15, 0.22, 0.98) if selected else Color(0.06, 0.10, 0.17, 0.96)
		sb.border_color = Color("f6b846") if selected else Color(0.19, 0.30, 0.43, 0.92)
		var bw := 3 if selected else 2
		sb.border_width_left = bw
		sb.border_width_right = bw
		sb.border_width_top = bw
		sb.border_width_bottom = bw
		sb.set_corner_radius_all(9)
		if selected:
			var glow := StyleBoxFlat.new()
			glow.bg_color = Color(0.98, 0.72, 0.24, 0.14)
			glow.border_color = Color(0.98, 0.74, 0.28, 0.42)
			glow.border_width_left = 2
			glow.border_width_right = 2
			glow.border_width_top = 2
			glow.border_width_bottom = 2
			glow.set_corner_radius_all(11)
			draw_style_box(glow, Rect2(Vector2.ZERO, size))
		draw_style_box(sb, outer)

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
		var box_rect := Rect2(origin, box_sz)

		if sp.has("sprite_motion_row"):
			PartRenderUtil.draw_ms_atlas_cell(self, 0, int(sp.get("sprite_motion_row", 0)), box_rect, Color.WHITE)
			return
		var cosmo_id := str(sp.get("cosmo_id", ""))
		var std_k := str(sp.get("std_kind", ""))
		var use_dummy := bool(sp.get("use_dummy_texture", false))
		var tex: Texture2D = null
		if not use_dummy:
			if not cosmo_id.is_empty():
				tex = CosmoteerAssetsScript.get_part_texture(cosmo_id, "cutaway")
			if tex == null and not std_k.is_empty():
				tex = CosmoteerAssetsScript.get_part_texture(std_k, "cutaway")
		if tex != null:
			var fill_col := Color(str(sp.get("fill", "264154")))
			for c in cells:
				var cr := Rect2(origin + Vector2(c - min_c) * cell_px + Vector2(1.0, 1.0), Vector2(cell_px - 2.0, cell_px - 2.0))
				draw_rect(cr, fill_col * Color(0.8, 0.8, 0.8, 0.9), true)
			var xf: Dictionary = PartRenderUtil.compute_no_stretch_draw_transform(tex, box_rect, quarter_turn)
			var dsz: Vector2 = xf.size
			draw_set_transform(xf.center as Vector2, float(xf.rot))
			draw_texture_rect(tex, Rect2(-dsz * 0.5, dsz), false, Color.WHITE)
			var ttex: Texture2D = CosmoteerAssetsScript.get_turret_texture(str(sp.get("std_kind", kind)))
			if ttex != null:
				draw_texture_rect(ttex, Rect2(-dsz * 0.5, dsz), false, Color.WHITE)
			draw_set_transform(Vector2.ZERO, 0.0)
			if grid_cols > 1 or grid_rows > 1:
				var gcol := Color(0.75, 0.92, 1.0, 0.24)
				for cx in range(1, grid_cols):
					var lx := origin.x + float(cx) * cell_px
					draw_line(Vector2(lx, origin.y + 2.0), Vector2(lx, origin.y + box_sz.y - 2.0), gcol, 1.0)
				for cy in range(1, grid_rows):
					var ly := origin.y + float(cy) * cell_px
					draw_line(Vector2(origin.x + 2.0, ly), Vector2(origin.x + box_sz.x - 2.0, ly), gcol, 1.0)
		else:
			PartRenderUtil.draw_dummy_part_texture(self, sp, box_rect, cells, min_c, cell_px, ui_font, 1.0)


# ==============================================================================
# Layer 0: 단일 층 배경 외곽 프레임 (지표 대기 / 지하 암반)
# ==============================================================================

class ColonyBackdropLayer extends Node2D:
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
		var depth_t := clampf(float(absi(sim.active_floor)) / 10.0, 0.0, 1.0)
		var bg := Color("091522") if sim.active_floor == 0 else Color("061016").lerp(Color("160709"), depth_t)
		if sim.active_floor == 0:
			if sim.thermal_event == "heatwave":
				bg = Color("1f1110")
			elif sim.thermal_event == "coldsnap":
				bg = Color("071a29")
		draw_rect(Rect2(-900.0, -700.0, world_w + 1800.0, world_h + 1400.0), bg, true)
		var border_col := ColonySimScript.floor_band_color(sim.active_floor)
		var map_rect := Rect2(-cell * 0.5, -cell * 0.5, world_w, world_h)
		draw_rect(map_rect.grow(3.0), Color(border_col.r, border_col.g, border_col.b, 0.36), false, 3.0)


# ==============================================================================
# Layer 1: 지표면(0F) / ONI 지하(B1F·B2F) + 동적 2D 조명 + Fog 1-Draw-Call GPU 셰이더
# ==============================================================================

class ColonyTerrainLayer extends Node2D:
	var owner_mode: ColonyMode
	var _data_img: Image
	var _fog_img: Image
	var _light_img: Image
	var _sheen_img: Image
	var _data_tex: ImageTexture
	var _fog_tex: ImageTexture
	var _light_tex: ImageTexture
	var _sheen_tex: ImageTexture
	var _base_tex: ImageTexture
	var _mat: ShaderMaterial
	var _sheen_sprite: Sprite2D
	var _sheen_mat: ShaderMaterial
	var _last_terrain_rev: int = -1
	var _last_fog_rev: int = -1
	var _last_bldg_rev: int = -1
	var _last_floor_z: int = 999
	var upload_count: int = 0
	var draw_count: int = 0

	func setup_gpu_resources() -> void:
		_data_img = Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_RGBA8)
		_fog_img = Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_R8)
		_light_img = Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_RGB8)
		_sheen_img = Image.create(ColonySimScript.GRID_W, ColonySimScript.GRID_H, false, Image.FORMAT_RGBA8)
		_data_tex = ImageTexture.create_from_image(_data_img)
		_fog_tex = ImageTexture.create_from_image(_fog_img)
		_light_tex = ImageTexture.create_from_image(_light_img)
		_sheen_tex = ImageTexture.create_from_image(_sheen_img)
		var white_img := Image.create(2, 2, false, Image.FORMAT_RGBA8)
		white_img.fill(Color.WHITE)
		_base_tex = ImageTexture.create_from_image(white_img)
		_mat = ShaderMaterial.new()
		_mat.shader = OniTerrainShader
		_mat.set_shader_parameter("data_tex", _data_tex)
		_mat.set_shader_parameter("fog_tex", _fog_tex)
		_mat.set_shader_parameter("light_tex", _light_tex)
		_mat.set_shader_parameter("oni_atlas_tex", OniUndergroundAtlasTex)
		_mat.set_shader_parameter("normal_noise_tex", OniNormalNoiseTex)
		_mat.set_shader_parameter("use_oni_atlas", 1.0)
		_mat.set_shader_parameter("grid_size", Vector2(float(ColonySimScript.GRID_W), float(ColonySimScript.GRID_H)))
		material = _mat

		# ONI 워크트리에서 포팅한 Klei/BatchedAnimationShine & Temperature 가산 광택·열기·결정 반짝임 패스
		var cell := ColonySimScript.CELL
		_sheen_mat = ShaderMaterial.new()
		_sheen_mat.shader = OniTileSurfaceShader
		_sheen_mat.set_shader_parameter("normal_noise_tex", OniNormalNoiseTex)
		_sheen_mat.set_shader_parameter("grid_size", Vector2(float(ColonySimScript.GRID_W), float(ColonySimScript.GRID_H)))
		_sheen_mat.set_shader_parameter("fx_opacity", 0.58)
		_sheen_sprite = Sprite2D.new()
		_sheen_sprite.name = "OniTileSurfaceSheen"
		_sheen_sprite.centered = false
		_sheen_sprite.position = Vector2(-cell * 0.5, -cell * 0.5)
		_sheen_sprite.scale = Vector2(cell, cell)
		_sheen_sprite.texture = _sheen_tex
		_sheen_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
		_sheen_sprite.material = _sheen_mat
		_sheen_sprite.z_index = 1
		add_child(_sheen_sprite)

	func sync_textures_if_dirty(sim: ColonySimScript, vm: String, force: bool = false) -> void:
		if _mat == null or sim == null:
			return
		var need_upload := force or _last_floor_z != sim.active_floor or _last_terrain_rev != sim.terrain_revision or _last_fog_rev != sim.fog_revision or _last_bldg_rev != sim.revision
		if need_upload:
			sim.fill_gpu_floor_images(sim.active_floor, _data_img, _fog_img, _light_img, _sheen_img)
			_data_tex.update(_data_img)
			_fog_tex.update(_fog_img)
			_light_tex.update(_light_img)
			_sheen_tex.update(_sheen_img)
			_last_floor_z = sim.active_floor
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
		_mat.set_shader_parameter("fog_enabled", 1.0 if (sim.fog_enabled and sim.active_floor < 0) else 0.0)
		_mat.set_shader_parameter("is_surface_floor", 1.0 if sim.active_floor == 0 else 0.0)
		_mat.set_shader_parameter("floor_depth", float(absi(sim.active_floor)))
		var tb := 1.0 if sim.thermal_event == "heatwave" else (-1.0 if sim.thermal_event == "coldsnap" else 0.0)
		_mat.set_shader_parameter("thermal_bias", tb)
		_mat.set_shader_parameter("sim_time", sim.sim_time)
		if _sheen_sprite != null and _sheen_mat != null:
			_sheen_sprite.visible = (sim.active_floor < 0)
			if _sheen_sprite.visible:
				_sheen_mat.set_shader_parameter("time_sec", sim.sim_time)
				if owner_mode != null and owner_mode.camera != null:
					_sheen_mat.set_shader_parameter("camera_world_pos", owner_mode.camera.position)

	func _draw() -> void:
		draw_count += 1
		if _base_tex == null:
			return
		var cell := ColonySimScript.CELL
		var r := Rect2(Vector2(-cell * 0.5, -cell * 0.5), Vector2(float(ColonySimScript.GRID_W) * cell, float(ColonySimScript.GRID_H) * cell))
		draw_texture_rect(_base_tex, r, false, Color.WHITE)


# ==============================================================================
# Layer 2: 활성 단일 층 건물 · 수직 갱도 표식 · 격벽 · 도어 · 오버레이 (Retained)
# ==============================================================================

class ColonyBuildingsLayer extends Node2D:
	var owner_mode: ColonyMode
	var draw_count: int = 0

	func _draw() -> void:
		draw_count += 1
		if owner_mode == null or owner_mode.sim == null:
			return
		var sim: ColonySimScript = owner_mode.sim
		var fz := sim.active_floor
		var cell := ColonySimScript.CELL
		var vm := owner_mode.view_mode

		# 1. 0m~-100m 수직 갱도(Vertical Shafts) 3D 정렬 포털 표식 (콜로니 모드에서는 대칭 중심선 숨김)
		for sc in sim.vertical_shafts:
			var spx := Vector2(sc) * cell
			var r_sh := Rect2(spx - Vector2(cell * 0.44, cell * 0.44), Vector2(cell * 0.88, cell * 0.88))
			draw_rect(r_sh, Color(0.28, 0.88, 1.0, 0.55), false, 2.0)
			if owner_mode._ui_font != null and sim.building_at(sc, fz) == null:
				draw_string(owner_mode._ui_font, spx + Vector2(-13.0, 4.0), "SHAFT", HORIZONTAL_ALIGNMENT_LEFT, -1, 9, Color("8cf4ff"))

		# 3. 설치 가능 녹색 하이라이트 (전투 모드 중에는 숨김, 건설 모드일 때만 표시!)
		if not owner_mode.is_surface_combat_active() and not owner_mode.remove_mode and not owner_mode.selected_kind.is_empty():
			for nb in sim.get_installable_slots(fz):
				var r := Rect2(Vector2(nb) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
				draw_rect(r.grow(-3.0), Color(0.28, 0.94, 0.62, 0.14), true)
				draw_rect(r.grow(-3.0), Color(0.36, 0.98, 0.72, 0.36), false, 1.0)

		# 4. 현재 층(active_floor) 건물 렌더링
		# 지표면(0F) 표준 파트(ShipBody)는 실전 surface_colony_ship(ShipBody)이 직접 렌더링하므로 중복 렌더 생략!
		for b in sim.buildings:
			if b.floor_z != fz:
				continue
			var sp := b.spec()
			if fz == 0 and owner_mode.surface_colony_ship != null and not bool(sp.get("use_dummy_texture", false)) and not str(sp.get("std_kind", "")).is_empty():
				if b.uid == owner_mode.selected_installed_uid:
					var cs_sel := b.cells()
					var mn_s := Vector2i(999, 999)
					var mx_s := Vector2i(-999, -999)
					for bc in cs_sel:
						mn_s.x = mini(mn_s.x, bc.x); mn_s.y = mini(mn_s.y, bc.y)
						mx_s.x = maxi(mx_s.x, bc.x); mx_s.y = maxi(mx_s.y, bc.y)
					var r_sel := Rect2((Vector2(mn_s) - Vector2(0.5, 0.5)) * cell, Vector2(mx_s - mn_s + Vector2i.ONE) * cell)
					draw_rect(r_sel.grow(2.0), Color("52e8ff"), false, 2.6)
				continue
			var cs := b.cells()
			var min_c := Vector2i(999, 999)
			var max_c := Vector2i(-999, -999)
			for bc in cs:
				min_c.x = mini(min_c.x, bc.x)
				min_c.y = mini(min_c.y, bc.y)
				max_c.x = maxi(max_c.x, bc.x)
				max_c.y = maxi(max_c.y, bc.y)
			var rect := Rect2((Vector2(min_c) - Vector2(0.5, 0.5)) * cell, (Vector2(max_c - min_c + Vector2i.ONE)) * cell)
			var base_fill := Color(str(sp.get("fill", "264154")))
			var stroke_col := Color(str(sp.get("stroke", "6ce6ff")))

			var cosmo_id := str(sp.get("cosmo_id", ""))
			var std_k := str(sp.get("std_kind", ""))
			var use_dummy := bool(sp.get("use_dummy_texture", false))
			var tex: Texture2D = null
			if not use_dummy:
				if not cosmo_id.is_empty():
					tex = CosmoteerAssetsScript.get_part_texture(cosmo_id, "cutaway")
				if tex == null and not std_k.is_empty():
					tex = CosmoteerAssetsScript.get_part_texture(std_k, "cutaway")
			var tint := Color(1.0, 1.0, 1.0, 0.96)
			if vm == "crew_walk":
				tint = Color(0.75, 0.80, 0.86, 0.58)
			elif vm == "power" or vm == "thermal_o2":
				tint = Color(0.78, 0.84, 0.90, 0.74)

			if sp.has("sprite_motion_row"):
				PartRenderUtil.draw_ms_atlas_cell(self, 0, int(sp.get("sprite_motion_row", 0)), rect, Color.WHITE)
			elif tex != null:
				draw_rect(rect.grow(-1.0), base_fill * Color(0.75, 0.75, 0.75, 0.92), true)
				var xf: Dictionary = PartRenderUtil.compute_no_stretch_draw_transform(tex, rect, b.quarter_turn)
				var dsz: Vector2 = xf.size
				draw_set_transform(xf.center as Vector2, float(xf.rot))
				draw_texture_rect(tex, Rect2(-dsz * 0.5, dsz), false, tint)
				var ttex: Texture2D = CosmoteerAssetsScript.get_turret_texture(str(sp.get("std_kind", b.kind)))
				if ttex != null:
					draw_texture_rect(ttex, Rect2(-dsz * 0.5, dsz), false, tint)
				draw_set_transform(Vector2.ZERO, 0.0)
				draw_rect(rect.grow(-0.5), stroke_col * Color(1.0, 1.0, 1.0, 0.42), false, 1.2)
			else:
				PartRenderUtil.draw_dummy_part_texture(self, sp, rect, cs, min_c, cell, owner_mode._ui_font, tint.a)

			# 빌드 모드 동일: 기존 설치물 선택 하이라이트 (재탭 시 장착해제·재설치)
			if b.uid == owner_mode.selected_installed_uid:
				draw_rect(rect.grow(2.0), Color("52e8ff"), false, 2.6)

		# 5. 격벽·도어 & 뷰 모드별 정적 오버레이 (현재 층 전용)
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
		for c_v in (walk.corridor_cells as Array):
			var r := Rect2(Vector2(c_v as Vector2i) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
			draw_rect(r.grow(-2.0), Color(0.28, 0.96, 0.66, 0.30), true)
			draw_rect(r.grow(-2.0), Color(0.38, 1.0, 0.74, 0.74), false, 1.3)
		for c_v in (walk.reachable_room_cells as Array):
			var r := Rect2(Vector2(c_v as Vector2i) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
			draw_rect(r.grow(-2.0), Color(0.32, 0.78, 1.0, 0.28), true)
			draw_rect(r.grow(-2.0), Color(0.42, 0.86, 1.0, 0.70), false, 1.3)
		for c_v in (walk.unreachable_cells as Array):
			var r := Rect2(Vector2(c_v as Vector2i) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
			draw_rect(r.grow(-2.0), Color(1.0, 0.28, 0.34, 0.34), true)
			draw_rect(r.grow(-2.0), Color(1.0, 0.42, 0.46, 0.82), false, 1.5)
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
				draw_line(p0, p1, Color(1.0, 0.84, 0.28, 0.96), 4.6, true)
			else:
				draw_line(p0, p1, Color(1.0, 0.26, 0.32, 0.92), 3.8, true)

	func _draw_power_overlay(sim: ColonySimScript, cell: float) -> void:
		var fz := sim.active_floor
		for b in sim.buildings:
			if b.floor_z != fz:
				continue
			var pw := float(b.spec().get("power", 0.0))
			var col := Color(0.4, 0.85, 1.0, 0.16)
			if pw > 0.0:
				col = Color(1.0, 0.86, 0.25, 0.36)
			elif pw < 0.0:
				col = Color(1.0, 0.45, 0.28, 0.32)
			for bc in b.cells():
				var r := Rect2(Vector2(bc) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
				draw_rect(r.grow(-2.0), col, true)

	func _draw_thermal_o2_overlay(sim: ColonySimScript, cell: float) -> void:
		var fz := sim.active_floor
		for b in sim.buildings:
			if b.floor_z != fz:
				continue
			var sp := b.spec()
			var heat := float(sp.get("heat", 0.0))
			var o2 := float(sp.get("o2", 0.0))
			var col := Color(0.32, 0.88, 0.98, 0.24)
			if heat > 6.0:
				col = Color(1.0, 0.34, 0.22, 0.40)
			elif heat < -5.0:
				col = Color(0.28, 0.88, 1.0, 0.42)
			elif o2 > 0.0:
				col = Color(0.36, 1.0, 0.72, 0.36)
			for bc in b.cells():
				var r := Rect2(Vector2(bc) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
				draw_rect(r.grow(-2.0), col, true)


# ==============================================================================
# Layer 3: 동적 엔티티 · 락온 레티클 · 타겟 사선 · 호버 프리뷰 (현재 층 전용)
# ==============================================================================

class ColonyDynamicLayer extends Node2D:
	var owner_mode: ColonyMode
	var draw_count: int = 0

	func _draw() -> void:
		draw_count += 1
		if owner_mode == null or owner_mode.sim == null:
			return
		var sim: ColonySimScript = owner_mode.sim
		var fz := sim.active_floor
		var cell := ColonySimScript.CELL
		var vis_rect := owner_mode._get_camera_world_rect().grow(180.0)

		# 1. 현재 층 손상 건물 HP 바
		for b in sim.buildings:
			if b.floor_z != fz or b.hp >= b.max_hp * 0.99:
				continue
			var cp := b.local_center_px()
			if not vis_rect.has_point(cp):
				continue
			var bw := cell * 0.9
			var bp := cp + Vector2(-bw * 0.5, -cell * 0.52)
			draw_rect(Rect2(bp, Vector2(bw, 4.0)), Color(0.12, 0.06, 0.08, 0.85), true)
			draw_rect(Rect2(bp, Vector2(bw * clampf(b.hp / maxf(1.0, b.max_hp), 0.0, 1.0), 4.0)), Color("ff6e54"), true)

		# 2. 현재 층 거주민 (FTL 고화질 스프라이트 + 감염 표시)
		for c_dict in sim.colonists:
			if int(c_dict.get("floor_z", 0)) != fz:
				continue
			var p: Vector2 = c_dict.pos
			if not vis_rect.has_point(p):
				continue
			var sp_name := str(c_dict.get("species", "human"))
			var st := str(c_dict.get("state", "idle"))
			var anim_t := float(c_dict.get("anim_t", 0.0))
			var infected := bool(c_dict.get("infected", false))
			var facing: Vector2 = c_dict.get("facing", Vector2.RIGHT)
			var hp_r := clampf(float(c_dict.get("hp", 100.0)) / maxf(1.0, float(c_dict.get("max_hp", 100.0))), 0.0, 1.0)
			draw_circle(p + Vector2(0.0, 9.0), 6.5, Color(0.0, 0.0, 0.0, 0.35))
			FtlCrewAssetsScript.draw_crew_sprite(self, p, sp_name, st, facing, anim_t, true, hp_r, false, 24.0)
			if infected:
				draw_arc(p, 11.0 + sin(anim_t * 6.0) * 1.5, 0.0, TAU, 14, Color("5eff9e"), 1.6, true)

		# 3. 0F 낙하 운석 (랜덤 광물 + 돌)
		if fz == 0:
			for m in sim.active_meteors:
				var mp: Vector2 = m.pos
				var mvel: Vector2 = m.vel
				var rad := float(m.get("radius", 14.0))
				var tail := -mvel.normalized() * 38.0
				draw_line(mp, mp + tail, Color(1.0, 0.56, 0.20, 0.72), 6.5, true)
				draw_line(mp, mp + tail * 0.55, Color(1.0, 0.88, 0.45, 0.90), 3.2, true)
				draw_circle(mp, rad, Color("705246"))
				draw_arc(mp, rad, 0.0, TAU, 16, Color("ffb25c"), 2.0, true)
				var tgt_px := Vector2(m.target_cell as Vector2i) * cell
				draw_arc(tgt_px, 16.0 + sin(sim.sim_time * 9.0) * 3.0, 0.0, TAU, 18, Color(1.0, 0.36, 0.24, 0.78), 1.8, true)

		# 4. 지표면(0F) 야생 외계 생명체 (콜로니 전투는 오직 지표면 0F에서만 발생!)
		if fz == 0:
			for wa in sim.wild_aliens:
				var wp: Vector2 = wa.pos
				if not vis_rect.has_point(wp):
					continue
				var wt := float(wa.get("anim_t", 0.0))
				var pulse := 1.0 + sin(wt * 8.0) * 0.14
				draw_circle(wp, 10.5 * pulse, Color("3c6e26"))
				draw_circle(wp, 6.2, Color("9cff54"))
				for leg in range(4):
					var la := float(leg) * PI * 0.5 + sin(wt * 10.0 + float(leg)) * 0.3
					draw_line(wp, wp + Vector2.from_angle(la) * 14.0, Color("c8ff7a"), 1.8, true)
				var hpr := clampf(float(wa.hp) / maxf(1.0, float(wa.max_hp)), 0.0, 1.0)
				draw_rect(Rect2(wp + Vector2(-12.0, -17.0), Vector2(24.0 * hpr, 3.0)), Color("a6ff5e"), true)

		# 5. 0m 궤도 화물 로켓
		if fz == 0:
			for rk in sim.active_rockets:
				var rp: Vector2 = rk.pos
				draw_circle(rp + Vector2(0.0, 12.0), 7.5, Color(1.0, 0.65, 0.25, 0.78))
				var body := PackedVector2Array([rp + Vector2(0, -14), rp + Vector2(7, 8), rp + Vector2(-7, 8)])
				draw_colored_polygon(body, Color("e6f4ff"))

		# 5B. 카타펄트/출격 도어/정비 통로/3x4 MS 도크 실시간 스프라이트 모션 & 수직 사출·0m 출격 유닛 렌더!
		var launching_now := not sim.active_launches.is_empty()
		var t_now := sim.sim_time
		for b in sim.buildings:
			if b.floor_z != fz:
				continue
			var bsp := b.spec()
			if not bsp.has("sprite_motion_row"):
				continue
			var srow := int(bsp.get("sprite_motion_row", 0))
			var bcells := b.cells()
			var min_c := Vector2i(999, 999)
			var max_c := Vector2i(-999, -999)
			for bc in bcells:
				min_c.x = mini(min_c.x, bc.x)
				min_c.y = mini(min_c.y, bc.y)
				max_c.x = maxi(max_c.x, bc.x)
				max_c.y = maxi(max_c.y, bc.y)
			var brect := Rect2((Vector2(min_c) - Vector2(0.5, 0.5)) * cell, Vector2(max_c - min_c + Vector2i.ONE) * cell)
			var frame_col := 0
			match b.kind:
				"colony_launch_door":
					frame_col = clampi(int(round(sim.launch_door_open * 3.0)), 0, 3)
				"colony_catapult_rail":
					frame_col = int(floor(t_now * (16.0 if launching_now else 3.5))) % 4
				"colony_catapult_passage":
					frame_col = int(floor(t_now * (10.0 if launching_now else 2.5))) % 4
				"colony_ms_bay":
					if launching_now:
						frame_col = 2 + (int(floor(t_now * 10.0)) % 2)
					else:
						frame_col = int(floor(t_now * 2.2)) % 2
			PartRenderUtil.draw_ms_atlas_cell(self, frame_col, srow, brect, Color.WHITE)
			# -100m MS 격납 도크 내부에 현재 빌드된 3x4 모빌 슈트 / 소형 전투기 실시간 표시!
			if b.kind == "colony_ms_bay":
				var bay_has_ascending := false
				for L in sim.active_launches:
					if str(L.phase) != "clamp_release":
						bay_has_ascending = true
						break
				if not bay_has_ascending and not sim.ms_blueprint_grid.is_empty():
					var b_frame := (int(floor(t_now * 18.0)) % 4) if launching_now else -1
					PartRenderUtil.draw_ms_craft(self, sim.ms_blueprint_grid, brect.get_center(), cell * 0.72, 0.0, b_frame)
				if owner_mode._ui_font != null:
					draw_string(owner_mode._ui_font, brect.position + Vector2(6.0, -5.0), "3×4 MS 도크 · %s (클릭: 편집)" % sim.ms_blueprint_name, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("7ef4ff"))
			elif b.kind == "colony_launch_door" and owner_mode._ui_font != null:
				var d_txt := "0m 출격 해치 · 개방 %d%%" % int(round(sim.launch_door_open * 100.0)) if sim.launch_door_open > 0.05 else "0m 출격 도어 (대기)"
				draw_string(owner_mode._ui_font, brect.position + Vector2(-4.0, -5.0), d_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("ffe27a") if sim.launch_door_open > 0.05 else Color("7ed8f0"))

		# 수직 카타펄트 사출 중인 기체 (-100m -> 0m 상승 & 0m 도어 수직 분출!)
		var cur_depth_m := float(ColonySimScript.floor_depth_meters(fz))
		for L in sim.active_launches:
			var l_depth: float = float(L.current_depth_m)
			var ph := str(L.phase)
			var b_f := int(floor(t_now * 22.0)) % 4
			if fz == 0 and ph == "ejecting":
				var e_pos: Vector2 = (L.door_pos as Vector2) + Vector2(0.0, float(L.eject_offset_y))
				draw_line(L.door_pos as Vector2, e_pos, Color(0.45, 0.94, 1.0, 0.72), 16.0, true)
				draw_line(L.door_pos as Vector2, e_pos, Color(1.0, 0.94, 0.68, 0.92), 6.0, true)
				PartRenderUtil.draw_ms_craft(self, L.grid as Dictionary, e_pos, 18.0, 0.0, b_f)
				if owner_mode._ui_font != null:
					draw_string(owner_mode._ui_font, e_pos + Vector2(-48.0, -44.0), "▲ 카타펄트 사출! %s" % str(L.name), HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color("8ef8ff"))
			elif fz < 0 and ph == "ascending" and absf(l_depth - cur_depth_m) <= 14.0:
				var rel_y := (cur_depth_m - l_depth) * 9.0
				var a_pos: Vector2 = (L.bay_pos as Vector2) + Vector2(0.0, rel_y)
				draw_line(a_pos + Vector2(0.0, 95.0), a_pos, Color(0.38, 0.94, 1.0, 0.75), 14.0, true)
				PartRenderUtil.draw_ms_craft(self, L.grid as Dictionary, a_pos, 22.0, 0.0, b_f)
				if owner_mode._ui_font != null:
					draw_string(owner_mode._ui_font, a_pos + Vector2(-44.0, -52.0), "▲ %dm 수직 가속 중!" % int(round(l_depth)), HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("ffd86e"))

		# 0m 지상 출격 완료된 자율 전투 모빌 슈트 / 소형 전투기 편대 렌더!
		if fz == 0:
			var sf := int(floor(t_now * 20.0)) % 4
			for u in sim.active_sorties:
				var upos: Vector2 = u.pos
				var urot: float = float(u.get("rot", -PI * 0.5)) + PI * 0.5
				PartRenderUtil.draw_ms_craft(self, u.grid as Dictionary, upos, 13.0, urot, sf)
				var hpr := clampf(float(u.hp) / maxf(1.0, float(u.max_hp)), 0.0, 1.0)
				draw_rect(Rect2(upos + Vector2(-22.0, -34.0), Vector2(44.0, 4.0)), Color(0.06, 0.12, 0.18, 0.85), true)
				draw_rect(Rect2(upos + Vector2(-22.0, -34.0), Vector2(44.0 * hpr, 4.0)), Color("5cf5ff"), true)
				if owner_mode._ui_font != null:
					draw_string(owner_mode._ui_font, upos + Vector2(-26.0, -38.0), str(u.name), HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color("9ef6ff"))

		# 6. 현재 층 빔 & 폭발 충격파
		for bm in sim.active_beams:
			if int(bm.get("floor_z", fz)) != fz:
				continue
			var bcol: Color = bm.color
			draw_line(bm.from as Vector2, bm.to as Vector2, Color(bcol.r, bcol.g, bcol.b, 0.32), 5.5, true)
			draw_line(bm.from as Vector2, bm.to as Vector2, bcol, 2.2, true)
		for imp in sim.active_impacts:
			if int(imp.get("floor_z", fz)) != fz:
				continue
			var t_n := clampf(float(imp.ttl) / maxf(0.01, float(imp.max_ttl)), 0.0, 1.0)
			var rad := float(imp.radius) * (1.35 - t_n * 0.65)
			var ic: Color = imp.color
			draw_arc(imp.pos as Vector2, rad, 0.0, TAU, 24, Color(ic.r, ic.g, ic.b, t_n * 0.88), 3.0 * t_n + 1.0, true)

		# 7. 0F 일반 전투모드와 100% 동일한 오비탈 락온 레티클(TargetTrackingVisual) + 콜로니 포탑 조준선!
		if fz == 0 and owner_mode.selected_target_enemy != null and is_instance_valid(owner_mode.selected_target_enemy) and owner_mode.selected_target_enemy.alive():
			var tgt_e: EnemyShip = owner_mode.selected_target_enemy
			var epos := tgt_e.global_position
			var erad := maxf(32.0, tgt_e.hull_bound_radius)
			TrackingVisual.draw_orbital_lock_reticle(
				self,
				epos,
				erad,
				owner_mode.target_lock_stage,
				owner_mode.target_lock_progress,
				owner_mode._target_lock_anim_time,
				owner_mode._ui_font,
				owner_mode._target_lock_flash_timer
			)
			# 활성 0F 콜로니 무기 포탑에서 타겟 적 함선까지 은은한 조준선 표시
			var line_col := TrackingVisual.LOCK_COLOR_LOCKED if owner_mode.target_lock_stage == TrackingVisual.LockStage.LOCKED else TrackingVisual.LOCK_COLOR_ACQUIRING
			for wb in sim.get_weapon_buildings(0):
				draw_dashed_line(wb.local_center_px(), epos, Color(line_col.r, line_col.g, line_col.b, 0.34), 1.4, 8.0)

		# 8. 호버 프리뷰 (이미지 늘리기 금지 + 더미 텍스처 + 설치 가능 여부 색상)
		if owner_mode.has_hover_cell and sim.is_in_bounds(owner_mode.hover_cell):
			_draw_hover_preview(sim, cell)

	func _draw_hover_preview(sim: ColonySimScript, cell: float) -> void:
		var hc := owner_mode.hover_cell
		var fz := sim.active_floor
		if owner_mode.remove_mode:
			var r := Rect2(Vector2(hc) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
			draw_rect(r, Color(1.0, 0.28, 0.34, 0.34), true)
			draw_rect(r, Color(1.0, 0.42, 0.48, 0.92), false, 2.2)
			return
		if owner_mode.selected_kind.is_empty():
			if fz < 0 and sim.can_excavate_cell(hc, fz):
				var r_dig := Rect2(Vector2(hc) * cell - Vector2(cell * 0.5, cell * 0.5), Vector2(cell, cell))
				draw_rect(r_dig, Color(1.0, 0.78, 0.28, 0.24), true)
				draw_rect(r_dig, Color(1.0, 0.86, 0.42, 0.92), false, 2.0)
				if owner_mode._ui_font != null:
					draw_string(owner_mode._ui_font, r_dig.position + Vector2(2.0, -5.0), "클릭: 굴착", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("ffd878"))
			return
		var anchors: Array[Vector2i] = [hc]
		if owner_mode.symmetry_enabled:
			var mc := Vector2i(SYMMETRY_CENTER_X * 2 - hc.x, hc.y)
			if mc != hc and sim.is_in_bounds(mc):
				anchors.append(mc)
		var sp := ColonySimScript.building_spec(owner_mode.selected_kind)
		var cosmo_id := str(sp.get("cosmo_id", ""))
		var std_k := str(sp.get("std_kind", ""))
		var use_dummy := bool(sp.get("use_dummy_texture", false))
		var tex: Texture2D = null
		if not use_dummy:
			if not cosmo_id.is_empty():
				tex = CosmoteerAssetsScript.get_part_texture(cosmo_id, "cutaway")
			if tex == null and not std_k.is_empty():
				tex = CosmoteerAssetsScript.get_part_texture(std_k, "cutaway")
		for anc in anchors:
			var block_reason := sim.get_placement_block_reason(owner_mode.selected_kind, anc, owner_mode.selected_turn, owner_mode.overwrite_enabled, fz)
			var ok := block_reason.is_empty()
			var probe := ColonySimScript.Building.new(0, owner_mode.selected_kind, anc, owner_mode.selected_turn, sp, fz)
			var pcells := probe.cells()
			var min_c := Vector2i(999, 999)
			var max_c := Vector2i(-999, -999)
			for pc in pcells:
				min_c.x = mini(min_c.x, pc.x)
				min_c.y = mini(min_c.y, pc.y)
				max_c.x = maxi(max_c.x, pc.x)
				max_c.y = maxi(max_c.y, pc.y)
			var rect := Rect2((Vector2(min_c) - Vector2(0.5, 0.5)) * cell, Vector2(max_c - min_c + Vector2i.ONE) * cell)
			var fill := Color(0.28, 0.96, 0.66, 0.24) if ok else Color(1.0, 0.28, 0.34, 0.26)
			var edge := Color(0.45, 1.0, 0.78, 0.92) if ok else Color(1.0, 0.42, 0.48, 0.92)
			draw_rect(rect, fill, true)
			if sp.has("sprite_motion_row"):
				PartRenderUtil.draw_ms_atlas_cell(self, 0, int(sp.get("sprite_motion_row", 0)), rect, Color.WHITE)
			elif tex != null:
				var xf: Dictionary = PartRenderUtil.compute_no_stretch_draw_transform(tex, rect, owner_mode.selected_turn)
				var dsz: Vector2 = xf.size
				draw_set_transform(xf.center as Vector2, float(xf.rot))
				draw_texture_rect(tex, Rect2(-dsz * 0.5, dsz), false, Color(0.85, 1.0, 0.92, 0.62) if ok else Color(1.0, 0.55, 0.58, 0.62))
				draw_set_transform(Vector2.ZERO, 0.0)
			else:
				PartRenderUtil.draw_dummy_part_texture(self, sp, rect, pcells, min_c, cell, owner_mode._ui_font, 0.58)
			draw_rect(rect, edge, false, 2.2)
			if not ok and owner_mode._ui_font != null and anc == hc:
				var reason_txt := "설치 불가"
				match block_reason:
					"unexplored": reason_txt = "미탐색 구역 · 설치 불가"
					"not_buildable_tile": reason_txt = "설치 불가 타일 (암석 굴착 필요)"
					"surface_only": reason_txt = "지표면(0m) 전용"
					"underground_only": reason_txt = "지하(-10m 이하) 전용"
					"occupied": reason_txt = "이미 시설 존재"
					"engine_forbidden": reason_txt = "추진기 설치 불가"
				draw_string(owner_mode._ui_font, rect.position + Vector2(0.0, -6.0), reason_txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("ff7a86"))


# ==============================================================================
# ColonyMode 메인 상태 & 실전 전투(EnemyShip + Projectile + TargetTracking) 통합
# ==============================================================================

var sim: ColonySimScript
var camera: Camera2D
var mode_switcher: ModeSwitcher
var backdrop_layer: ColonyBackdropLayer
var terrain_layer: ColonyTerrainLayer
var buildings_layer: ColonyBuildingsLayer
var combat_layer: Node2D
var dynamic_layer: ColonyDynamicLayer
var combat_fx: CombatFxLayer
var cosmo_sfx: CosmoteerSfx

# 일반 전투모드 동일 실전 전투 상태 (SSOT CombatRuntime + HudOverlay 공용 · 이동 조작만 없음!)
var surface_colony_ship: ShipBody
var active_sonar: SonarPulse
var sonar_popup: SonarResultPopup
var sonar_cooldown: float = 0.0
var _sonar_quick_btn: Button
var _ms_quick_btn: Button
var _ms_modal: PanelContainer
var _ms_grid_btns: Dictionary = {} # Vector2i -> Button
var _ms_part_btns: Dictionary = {} # part_kind -> Button
var _ms_selected_part: String = "ms_arm_beam"
var _ms_stats_label: Label
var _ms_infra_label: Label
var _ms_launch_btn: Button
var combat_hud: HudOverlay
var _surface_combat_ui_active: bool = false
var active_enemies: Array[EnemyShip] = []
var selected_target_enemy: EnemyShip = null
var target_lock_stage: int = TrackingVisual.LockStage.NONE
var target_lock_progress: float = 0.0
var _target_lock_hold_timer: float = 0.0
var _target_lock_flash_timer: float = 0.0
var _target_lock_anim_time: float = 0.0
var _ram_cooldowns: Dictionary = {}
var _last_ship_sync_rev: int = -1
var _enemy_spawn_cursor: int = 0

var selected_category: String = "structure"
var selected_kind: String = "colony_corridor"
var selected_turn: int = 0
var selected_installed_uid: int = -1
var symmetry_enabled: bool = true
var overwrite_enabled: bool = false
var remove_mode: bool = false
var view_mode: String = "interior"
var hover_cell := Vector2i(-1, -1)
var has_hover_cell: bool = false

var _undo_stack: Array[Dictionary] = []
var _redo_stack: Array[Dictionary] = []
var _panning: bool = false
var _pan_last_pos := Vector2.ZERO
var _pinch: TouchPinchHelper = TouchPinchScript.new()
var _touch_points: Dictionary = _pinch.touches
var _touch_pan_active: bool = false
var _touch_pan_pointer: int = -1
var _touch_pan_start_screen := Vector2.ZERO
var _touch_pan_prev_screen := Vector2.ZERO
var _touch_pan_moved: bool = false
var _touch_pan_was_unselected: bool = false
var _last_touch_action_msec: int = -100000
var _last_touch_action_index: int = -1
var _last_touch_action_undo_size: int = -1
var _painting_left: bool = false
var _last_paint_cell := Vector2i(-999, -999)
var _palette_empty_press: bool = false
var _palette_empty_press_pos := Vector2.ZERO
var _hud_refresh_accum: float = 0.0
var _open_drawer: String = ""
var _last_backdrop_sig: String = ""
var _last_bldg_sig: String = ""
var _last_alert_sig: String = ""
var alert_rebuild_count: int = 0

var _ui_layer: CanvasLayer
var _ui_theme: Theme
var _ui_font: Font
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
var _floor_buttons: Dictionary = {} # floor_z (0, -1, -2) -> Button
var _right_rail_panel: PanelContainer
var _view_mode_btn: Button
var _view_mode_popup: PanelContainer
var _view_mode_buttons: Dictionary = {}

# BuildMode와 100% 동일한 하단 3단 도크 + 좌측 플로팅 선택 파트 창
var _bottom_dock_panel: Control
var _category_tabs_row: HBoxContainer
var _category_buttons: Dictionary = {}
var _category_icons: Dictionary = {}
var _strip_panel: PanelContainer
var _part_title_label: Label
var _part_stat_hint_label: Label
var _palette_scroll: FlickScrollContainer
var _palette_hbox: HBoxContainer
var _palette_cards: Dictionary = {} # kind -> ColonySlotCard
var _bottom_action_panel: Control
var _undo_btn: Button
var _redo_btn: Button
var _sym_btn: Button
var _sym_icon: Control
var _sym_label: Label
var _overwrite_btn: Button
var _overwrite_icon: Control
var _overwrite_label: Label
var _remove_btn: Button
var _remove_label: Label
var _reinstall_panel: PanelContainer
var _reinstall_card: ColonySlotCard
var _reinstall_title_label: Label
var _selected_part_rot_l_btn: Button
var _selected_part_rot_r_btn: Button

var _settings_drawer: PanelContainer
var _fog_toggle_btn: Button
var _hazard_drawer: PanelContainer
var _preset_modal: PanelContainer
var _preset_list_vbox: VBoxContainer
var _status_toast_panel: PanelContainer
var _status_toast_label: Label
var _toast_ttl: float = 0.0

func _ready() -> void:
	_ui_theme = UiTheme.build_theme(16)
	_ui_font = UiTheme.load_ui_font()

	sim = ColonySimScript.new()
	sim.external_combat_managed = true
	sim.load_preset("subterranean_megacity")

	backdrop_layer = ColonyBackdropLayer.new()
	backdrop_layer.owner_mode = self
	backdrop_layer.z_index = -30
	add_child(backdrop_layer)

	terrain_layer = ColonyTerrainLayer.new()
	terrain_layer.owner_mode = self
	terrain_layer.z_index = -20
	terrain_layer.setup_gpu_resources()
	add_child(terrain_layer)

	buildings_layer = ColonyBuildingsLayer.new()
	buildings_layer.owner_mode = self
	buildings_layer.z_index = -10
	add_child(buildings_layer)

	# 0F 실전 전투 레이어 (EnemyShip + Projectile + CombatFxLayer — 0F에서만 표시!)
	combat_layer = Node2D.new()
	combat_layer.name = "ColonyCombatLayer"
	combat_layer.z_index = 5
	add_child(combat_layer)

	combat_fx = CombatFxScript.new()
	combat_fx.z_index = 18
	combat_layer.add_child(combat_fx)

	cosmo_sfx = CosmoteerSfxScript.new()
	add_child(cosmo_sfx)

	_setup_surface_colony_ship()

	dynamic_layer = ColonyDynamicLayer.new()
	dynamic_layer.owner_mode = self
	dynamic_layer.z_index = 25
	add_child(dynamic_layer)

	camera = Camera2D.new()
	camera.enabled = true
	add_child(camera)
	fit_camera_to_colony()

	_ui_layer = CanvasLayer.new()
	_ui_layer.layer = 20
	add_child(_ui_layer)

	mode_switcher = ModeSwitcherScript.new()
	add_child(mode_switcher)
	mode_switcher.setup("colony")
	if mode_switcher._panel != null:
		mode_switcher._panel.visible = false

	sonar_popup = SonarResultPopupScript.new()
	add_child(sonar_popup)

	_build_header_app_bar()
	_build_top_telemetry_pill()
	_build_hazard_alert_bar()
	_build_crew_walk_legend_pill()
	_build_left_quick_bar()
	_build_right_floating_rail()
	_build_bottom_mockup_dock()
	_build_reinstall_floating_panel()
	_build_surface_combat_hud()
	_build_settings_drawer()
	_build_hazard_drawer()
	_build_preset_modal()
	_build_ms_hangar_modal()
	_build_status_toast()

	select_category("structure")
	select_building_kind("colony_corridor", false)
	switch_floor(0)
	set_view_mode("interior")
	_sync_action_bar_styles()
	_sync_surface_combat_ui_mode(true)
	_sync_retained_layers(true)
	_refresh_telemetry_hud()
	_sync_responsive_layout()
	if get_viewport() != null and not get_viewport().size_changed.is_connected(_sync_responsive_layout):
		get_viewport().size_changed.connect(_sync_responsive_layout)

func _setup_surface_colony_ship() -> void:
	surface_colony_ship = ShipBodyScript.new()
	surface_colony_ship.name = "SurfaceColonyFortressShip"
	surface_colony_ship.is_player = true
	surface_colony_ship.freeze = true
	surface_colony_ship.freeze_mode = RigidBody2D.FREEZE_MODE_STATIC
	surface_colony_ship.allow_turret_aim_while_frozen = true
	surface_colony_ship.gravity_scale = 0.0
	surface_colony_ship.collision_layer = 1
	surface_colony_ship.collision_mask = 1
	surface_colony_ship.contact_monitor = true
	surface_colony_ship.max_contacts_reported = 16
	surface_colony_ship.position = Vector2(float(ColonySimScript.CENTER_X) * ColonySimScript.CELL, float(ColonySimScript.CENTER_Y) * ColonySimScript.CELL)
	combat_layer.add_child(surface_colony_ship)
	sync_surface_colony_ship_from_sim(true)

## sim.buildings_on_floor(0) ↔ 실전 고정 ShipBody(surface_colony_ship) 1:1 SSOT 동기화
## 초거대 함선 프리셋(엔진·추진기 제거) 선체·충돌체·방어막·무기 포탑이 일반 전투모드와 100% 동일하게 동작한다!
func sync_surface_colony_ship_from_sim(force: bool = false) -> void:
	if surface_colony_ship == null or sim == null:
		return
	if not force and _last_ship_sync_rev == sim.revision:
		return
	_last_ship_sync_rev = sim.revision
	surface_colony_ship.model.parts.clear()
	surface_colony_ship.model.diagonal_45 = false
	var cx := ColonySimScript.CENTER_X
	var cy := ColonySimScript.CENTER_Y
	for b in sim.buildings:
		if b.floor_z != 0:
			continue
		var sp := b.spec()
		var std_k := str(sp.get("std_kind", ""))
		if std_k.is_empty() or CombatRuntimeScript.is_engine_or_thruster_kind(std_k):
			continue
		var local_c := Vector2i(b.cell.x - cx, b.cell.y - cy)
		surface_colony_ship.model.add(std_k, local_c, b.quarter_turn)
	if surface_colony_ship.model.core_part() == null:
		surface_colony_ship.model.add("cosmo_cockpit", Vector2i.ZERO, 0)
	surface_colony_ship.shield_layers = surface_colony_ship.model.shield_capacity()
	surface_colony_ship.gravity_scale = 0.0
	surface_colony_ship.collision_layer = 1
	surface_colony_ship.collision_mask = 1
	surface_colony_ship.render_view_mode = view_mode if view_mode in ["interior", "exterior", "crew_walk", "power", "cooling"] else "interior"
	surface_colony_ship.refresh_mass()
	surface_colony_ship.rebuild_exhaust_particles()
	surface_colony_ship.rebuild_voxel_renderer()
	surface_colony_ship.queue_redraw()

func clear_hover_preview() -> void:
	if has_hover_cell:
		has_hover_cell = false
		hover_cell = Vector2i(-1, -1)
		if dynamic_layer != null:
			dynamic_layer.queue_redraw()

func _get_camera_world_rect() -> Rect2:
	var vp := get_viewport_rect().size if get_viewport() != null else Vector2(1280.0, 720.0)
	if camera == null:
		return Rect2(Vector2.ZERO, vp)
	var z := maxf(0.15, camera.zoom.x)
	var half := vp * (0.5 / z)
	return Rect2(camera.position - half, half * 2.0)

func _sync_retained_layers(force: bool = false) -> void:
	if sim == null:
		return
	if backdrop_layer != null:
		var b_sig0 := "%d|%s" % [sim.active_floor, sim.thermal_event]
		if force or b_sig0 != _last_backdrop_sig:
			_last_backdrop_sig = b_sig0
			backdrop_layer.queue_redraw()
	if terrain_layer != null:
		terrain_layer.sync_textures_if_dirty(sim, view_mode, force)
		if force:
			terrain_layer.queue_redraw()
	if buildings_layer != null:
		var b_sig := "%d|%d|%d|%d|%s|%d|%d|%d|%d|%d" % [
			sim.active_floor, sim.revision, sim.terrain_revision, sim.fog_revision, view_mode,
			1 if symmetry_enabled else 0,
			1 if remove_mode else 0,
			1 if selected_kind.is_empty() else 0,
			selected_installed_uid,
			1 if is_surface_combat_active() else 0,
		]
		if force or b_sig != _last_bldg_sig:
			_last_bldg_sig = b_sig
			buildings_layer.queue_redraw()
	if combat_layer != null:
		combat_layer.visible = (sim.active_floor == 0)
	sync_surface_colony_ship_from_sim(force)

func _process(delta: float) -> void:
	if sonar_cooldown > 0.0:
		sonar_cooldown = maxf(0.0, sonar_cooldown - delta)
	if sim != null:
		sim.step(delta)
		if sim.pending_fleet_spawns > 0:
			var n := sim.pending_fleet_spawns
			sim.pending_fleet_spawns = 0
			for _i in range(n):
				spawn_preset_enemy_ship()
	_step_colony_combat(delta)
	_sync_surface_combat_ui_mode(false)
	_sync_retained_layers(false)
	if dynamic_layer != null and (sim.sim_speed > 0.0 or has_hover_cell or not active_enemies.is_empty()):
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
# 일반 전투모드 실전 전투 로직 100% 재사용 (프리셋 적 함선 · 타겟 지정 · 무기 발사체)
# ==============================================================================

func spawn_preset_enemy_ship(preset_id: String = "") -> EnemyShip:
	if combat_layer == null or surface_colony_ship == null:
		return null
	var presets := BlueprintLibraryScript.get_presets()
	var chosen_id := preset_id
	if chosen_id.is_empty():
		chosen_id = ENEMY_PRESET_POOL[_enemy_spawn_cursor % ENEMY_PRESET_POOL.size()]
		_enemy_spawn_cursor += 1
	var preset: Dictionary = BlueprintLibraryScript.get_preset_by_id(chosen_id)
	if preset.is_empty() and not presets.is_empty():
		preset = presets[0]

	var enemy := EnemyShipScript.new()
	var cell := ColonySimScript.CELL
	var side := -1.0 if (_enemy_spawn_cursor % 2 == 1) else 1.0
	var spawn_x := float(ColonySimScript.CENTER_X) * cell + side * (cell * 20.0)
	var spawn_y := float(6 + (_enemy_spawn_cursor % 3) * 5) * cell
	enemy.position = Vector2(spawn_x, spawn_y)
	enemy.rotation = (surface_colony_ship.position - enemy.position).angle()
	combat_layer.add_child(enemy)

	# SSOT CombatRuntime으로 BlueprintLibrary 프리셋 그대로 조립 (일반 전투모드 100% 동일!)
	enemy.setup(2 + (_enemy_spawn_cursor % 3), "", "aggressive")
	CombatRuntimeScript.apply_blueprint_to_ship(enemy, preset, false, 0.78)
	enemy.enemy_name = str(preset.get("name", "RAIDER")).split(" (")[0]
	enemy.ship_class_label = "침공 프리셋 함선"
	enemy.target_ship = surface_colony_ship
	enemy.begin_attack()
	active_enemies.append(enemy)
	_sync_sim_alien_fleet_summary()
	return enemy

func clear_combat_entities() -> void:
	for e in active_enemies:
		if is_instance_valid(e):
			e.queue_free()
	active_enemies.clear()
	selected_target_enemy = null
	_reset_target_lock()
	_toast_ttl = 0.0
	if _status_toast_panel != null:
		_status_toast_panel.visible = false
	if active_sonar != null and is_instance_valid(active_sonar):
		active_sonar.queue_free()
		active_sonar = null
	if sonar_popup != null and is_instance_valid(sonar_popup):
		sonar_popup.hide_popup()
	if combat_layer != null:
		for ch in combat_layer.get_children():
			if ch is Projectile:
				ch.queue_free()
	_sync_sim_alien_fleet_summary()

func _sync_sim_alien_fleet_summary() -> void:
	if sim == null:
		return
	sim.alien_fleet.clear()
	for e in active_enemies:
		if is_instance_valid(e) and e.alive():
			var core := e.model.core_part()
			sim.alien_fleet.append({
				"id": e.get_instance_id(),
				"floor_z": 0,
				"name": e.enemy_name,
				"pos": e.global_position,
				"hp": core.hp if core != null else 0.0,
				"max_hp": core.max_hp if core != null else 100.0,
				"shield": float(e.shield_layers) * 20.0,
			})

func _reset_target_lock() -> void:
	target_lock_stage = TrackingVisual.LockStage.NONE
	target_lock_progress = 0.0
	_target_lock_hold_timer = 0.0
	_target_lock_flash_timer = 0.0

func select_enemy_target(enemy: EnemyShip) -> void:
	if enemy == null or not is_instance_valid(enemy) or not enemy.alive():
		return
	if selected_target_enemy != enemy:
		selected_target_enemy = enemy
		target_lock_stage = TrackingVisual.LockStage.TARGET_SET
		target_lock_progress = 0.0
		_target_lock_hold_timer = TARGET_LOCK_HOLD_SET_SEC
		_target_lock_flash_timer = 0.0
	_show_toast("타겟 지정 · %s · 콜로니 무기 화력 집중!" % enemy.enemy_name)
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func nearest_enemy_at(world_point: Vector2, pad: float = 28.0) -> EnemyShip:
	if sim == null or sim.active_floor != 0:
		return null
	return CombatRuntimeScript.nearest_enemy_at(active_enemies, world_point, pad)

func _step_target_lock(delta: float) -> void:
	_target_lock_anim_time += delta
	if _target_lock_flash_timer > 0.0:
		_target_lock_flash_timer = maxf(0.0, _target_lock_flash_timer - delta)
	if selected_target_enemy == null or not is_instance_valid(selected_target_enemy) or not selected_target_enemy.alive():
		selected_target_enemy = null
		_reset_target_lock()
		return
	if _target_lock_hold_timer > 0.0:
		_target_lock_hold_timer = maxf(0.0, _target_lock_hold_timer - delta)
		target_lock_stage = TrackingVisual.LockStage.TARGET_SET
		target_lock_progress = 0.0
		return
	target_lock_progress = minf(1.0, target_lock_progress + delta / TARGET_LOCK_ACQUIRE_DURATION)
	if target_lock_progress >= 1.0:
		if target_lock_stage != TrackingVisual.LockStage.LOCKED:
			_target_lock_flash_timer = 0.36
			_show_toast("락온 성공 · %s · 전 포탑 집중 사격!" % selected_target_enemy.enemy_name)
		target_lock_stage = TrackingVisual.LockStage.LOCKED
	else:
		target_lock_stage = TrackingVisual.LockStage.ACQUIRING

func _step_colony_combat(delta: float) -> void:
	if sim == null or surface_colony_ship == null or delta <= 0.0:
		return
	var dt := minf(delta, 0.08) * maxf(sim.sim_speed, 0.0)
	_step_target_lock(delta)
	if dt <= 0.0:
		return

	var audio_on := (sim.active_floor == 0)
	var center_px := surface_colony_ship.global_position

	# 1) 충각 쿨다운 감소 + 함선 간(요새↔적함선, 적함선↔적함선) 실전 물리 충돌/충각 처리 (SSOT CombatRuntime!)
	for rk in _ram_cooldowns.keys():
		var left := float(_ram_cooldowns[rk]) - dt
		if left <= 0.0:
			_ram_cooldowns.erase(rk)
		else:
			_ram_cooldowns[rk] = left

	for ei in range(active_enemies.size() - 1, -1, -1):
		var enemy: EnemyShip = active_enemies[ei]
		if not is_instance_valid(enemy) or not enemy.alive():
			if is_instance_valid(enemy):
				sim.record_enemy_ship_killed(enemy.global_position, enemy.enemy_name)
				enemy.queue_free()
			active_enemies.remove_at(ei)
			continue
		# 적 함선이 대형 64×40 지표면 맵 밖으로 벗어나지 않도록 상공 선회 유지
		var off := enemy.global_position - center_px
		if off.length() > 1240.0:
			enemy.global_position = center_px + off.normalized() * 1200.0
		# 적 함선 실전 주무장 사격 (SSOT CombatRuntime!)
		if enemy.ready_to_fire():
			CombatRuntimeScript.fire_ship_primary(enemy, center_px, combat_layer, combat_fx, cosmo_sfx, "enemy", audio_on)
		# 콜로니 초거대 함선 요새 ↔ 적 함선 실전 충각 충돌 (일반 전투모드 100% 동일!)
		var ram_res := CombatRuntimeScript.resolve_ship_ramming_pair(surface_colony_ship, enemy, _ram_cooldowns, combat_fx if audio_on else null, false)
		if bool(ram_res.get("b_destroyed", false)):
			sim.record_enemy_ship_killed(enemy.global_position, enemy.enemy_name)
			if selected_target_enemy == enemy:
				selected_target_enemy = null
				_reset_target_lock()
			active_enemies.remove_at(ei)
			enemy.queue_free()
			continue

	# 적 함선 ↔ 적 함선 상호 충돌·충각 처리 (우주선끼리 충돌 그대로 적용!)
	for i in range(active_enemies.size()):
		for j in range(i + 1, active_enemies.size()):
			var ea: EnemyShip = active_enemies[i]
			var eb: EnemyShip = active_enemies[j]
			if is_instance_valid(ea) and is_instance_valid(eb):
				CombatRuntimeScript.resolve_ship_ramming_pair(ea, eb, _ram_cooldowns, combat_fx if audio_on else null, true)
	_sync_sim_alien_fleet_summary()

	# 2) 콜로니 초거대 요새(surface_colony_ship) 실시간 포탑 조준 회전 & 전 무기 일제 사격 (SSOT CombatRuntime!)
	var primary_enemy: EnemyShip = selected_target_enemy
	if primary_enemy == null or not is_instance_valid(primary_enemy) or not primary_enemy.alive():
		primary_enemy = CombatRuntimeScript.pick_nearest_enemy(active_enemies, center_px)

	var aim_pos := Vector2.ZERO
	var has_target := false
	if primary_enemy != null:
		aim_pos = primary_enemy.global_position
		has_target = true
	elif not sim.active_meteors.is_empty():
		aim_pos = sim.active_meteors[0].pos as Vector2
		has_target = true
	else:
		for wa in sim.wild_aliens:
			if int(wa.get("floor_z", 0)) == 0:
				aim_pos = wa.pos as Vector2
				has_target = true
				break

	# 포탑 회전은 전력/사격 쿨다운과 무관하게 항상 타겟(또는 0F 마우스 조준점)을 향해 부드럽게 추적한다!
	if has_target:
		surface_colony_ship.turret_target = aim_pos
	elif sim.active_floor == 0 and get_viewport() != null:
		var mouse_world := get_global_mouse_position()
		if mouse_world != Vector2.ZERO:
			surface_colony_ship.turret_target = mouse_world

	if has_target and sim.power_efficiency >= 0.35:
		CombatRuntimeScript.fire_ship_primary(surface_colony_ship, aim_pos, combat_layer, combat_fx if audio_on else null, cosmo_sfx, "player", audio_on)
		if primary_enemy != null:
			CombatRuntimeScript.fire_ship_auto_missiles(surface_colony_ship, primary_enemy, combat_layer, combat_fx if audio_on else null, cosmo_sfx, audio_on)

	# 3) 0m 지상 출격 모빌 슈트 / 소형 전투기 자율 요격 & 실전 발사체 사격 (SSOT CombatRuntime!)
	_step_ms_sortie_combat(dt)

	# 4) 실전 발사체 비행 및 명중 판정 (SSOT CombatRuntime!)
	_resolve_colony_projectiles(dt)

func _step_ms_sortie_combat(dt: float) -> void:
	if sim == null or surface_colony_ship == null or combat_layer == null or sim.active_sorties.is_empty():
		return
	var audio_on := (sim.active_floor == 0)
	var center_px := surface_colony_ship.global_position
	var primary_enemy: EnemyShip = selected_target_enemy
	if primary_enemy == null or not is_instance_valid(primary_enemy) or not primary_enemy.alive():
		primary_enemy = CombatRuntimeScript.pick_nearest_enemy(active_enemies, center_px)

	for u in sim.active_sorties:
		var upos: Vector2 = u.pos
		var st: Dictionary = u.stats
		var spd := float(st.get("speed", 240.0))
		var tgt_pos := Vector2.ZERO
		var has_tgt := false
		if primary_enemy != null and is_instance_valid(primary_enemy) and primary_enemy.alive():
			tgt_pos = primary_enemy.global_position
			has_tgt = true
		elif not sim.active_meteors.is_empty():
			tgt_pos = sim.active_meteors[0].pos as Vector2
			has_tgt = true
		else:
			for wa in sim.wild_aliens:
				if int(wa.get("floor_z", 0)) == 0:
					tgt_pos = wa.pos as Vector2
					has_tgt = true
					break

		u.orbit_angle = float(u.get("orbit_angle", 0.0)) + dt * (1.35 if str(u.craft_type) == "fighter" else 0.95)
		var desired_pos: Vector2
		if has_tgt:
			var stand_r := 180.0 if str(u.craft_type) == "fighter" else 145.0
			desired_pos = tgt_pos + Vector2.from_angle(float(u.orbit_angle)) * stand_r
		else:
			desired_pos = center_px + Vector2.from_angle(float(u.orbit_angle)) * 380.0

		var to_des := desired_pos - upos
		var move_dir := to_des.normalized() if to_des.length_squared() > 4.0 else Vector2.UP
		var vel: Vector2 = (u.vel as Vector2).lerp(move_dir * spd, clampf(dt * 4.5, 0.0, 1.0))
		upos += vel * dt
		u.pos = upos
		u.vel = vel
		var aim_dir := (tgt_pos - upos).normalized() if (has_tgt and upos.distance_squared_to(tgt_pos) > 16.0) else vel.normalized()
		if aim_dir.length_squared() > 0.01:
			u.rot = aim_dir.angle()

		if has_tgt and float(u.fire_cd) <= 0.0 and upos.distance_to(tgt_pos) <= 680.0:
			u.fire_cd = 0.42 if str(u.craft_type) == "fighter" else 0.55
			var dmg := float(st.get("damage", 24.0))
			var beam_info := {
				"position": upos + aim_dir * 20.0,
				"velocity": vel * 0.25 + aim_dir * 820.0,
				"fire_dir": aim_dir,
				"damage": dmg,
				"color": Color("ff7ef2") if str(u.craft_type) == "mobile_suit" else Color("6ef2ff"),
				"team": "player",
				"kind": "laser",
				"life": 1.6,
				"shield_mult": 1.0,
				"penetration": 2.0,
			}
			CombatRuntimeScript.spawn_projectile(combat_layer, beam_info)
			if audio_on and combat_fx != null:
				combat_fx.spawn_muzzle_for_shot(beam_info, aim_dir * 820.0)
		if has_tgt and bool(st.get("has_missile", false)) and float(u.missile_cd) <= 0.0 and primary_enemy != null:
			u.missile_cd = 2.6
			var m_info := {
				"position": upos + aim_dir * 16.0,
				"velocity": vel * 0.2 + aim_dir * 460.0,
				"damage": float(st.get("damage", 26.0)) * 1.15,
				"color": Color("ffd466"),
				"team": "player",
				"kind": "mini_missile",
				"guided": true,
				"target": tgt_pos,
				"target_ship": primary_enemy,
				"turn_speed": 4.2,
				"max_range": 780.0,
				"life": 2.4,
			}
			CombatRuntimeScript.spawn_projectile(combat_layer, m_info)

func _resolve_colony_projectiles(dt: float) -> void:
	if combat_layer == null or surface_colony_ship == null:
		return
	var audio_on := (sim.active_floor == 0)
	for node in combat_layer.get_children():
		if not (node is Projectile) or node.is_queued_for_deletion():
			continue
		var proj := node as Projectile
		proj.advance(dt)
		if proj.team == "player":
			var hit_ship: EnemyShip = null
			var hit_part: PartData = null
			var best_frac := INF
			for enemy in active_enemies:
				if not is_instance_valid(enemy) or enemy.is_destroying or not enemy.alive():
					continue
				var hit: Dictionary = enemy.projectile_hit(proj.previous_position, proj.global_position)
				if not hit.is_empty() and float(hit.fraction) < best_frac:
					best_frac = float(hit.fraction)
					hit_ship = enemy
					hit_part = hit.part
			if hit_ship != null and hit_part != null:
				var res := CombatRuntimeScript.resolve_projectile_hit_on_ship(proj, hit_ship, hit_part, best_frac, combat_fx if audio_on else null, cosmo_sfx, audio_on)
				if bool(res.get("core_destroyed", false)):
					sim.record_enemy_ship_killed(hit_ship.global_position, hit_ship.enemy_name)
					if audio_on and cosmo_sfx != null:
						cosmo_sfx.play("destroyed")
					if selected_target_enemy == hit_ship:
						selected_target_enemy = null
						_reset_target_lock()
					active_enemies.erase(hit_ship)
					hit_ship.queue_free()
					_sync_sim_alien_fleet_summary()
				proj.queue_free()
				continue

			# 낙하 운석 요격 판정
			var hit_meteor := false
			for mi in range(sim.active_meteors.size() - 1, -1, -1):
				var m: Dictionary = sim.active_meteors[mi]
				var mp: Vector2 = m.pos
				if proj.global_position.distance_to(mp) <= float(m.get("radius", 14.0)) + 16.0:
					m.hp = float(m.hp) - proj.damage
					if audio_on and combat_fx != null:
						combat_fx.spawn_hit(mp, proj.velocity, proj.tint, false, proj.damage, proj.hit_sprite)
					if float(m.hp) <= 0.0:
						sim.meteors_intercepted += 1
						sim.stone_stock = minf(sim.storage_cap, sim.stone_stock + float(m.get("stone_amt", 35.0)) * 0.6)
						if str(m.get("payload_kind", "iron")) == "ice":
							sim.water_stock = minf(sim.storage_cap, sim.water_stock + 26.0)
						else:
							sim.ore_stock = minf(sim.storage_cap, sim.ore_stock + 32.0)
						sim.active_impacts.append({"pos": mp, "floor_z": 0, "radius": 34.0, "color": Color("ffd264"), "ttl": 0.55, "max_ttl": 0.55})
						sim.active_meteors.remove_at(mi)
					proj.queue_free()
					hit_meteor = true
					break
			if hit_meteor:
				continue

			# 0F 야생 외계 생명체 요격 판정
			var hit_wa := false
			for wi in range(sim.wild_aliens.size() - 1, -1, -1):
				var wa: Dictionary = sim.wild_aliens[wi]
				if int(wa.get("floor_z", 0)) != 0:
					continue
				var wp: Vector2 = wa.pos
				if proj.global_position.distance_to(wp) <= 22.0:
					wa.hp = float(wa.hp) - proj.damage
					if audio_on and combat_fx != null:
						combat_fx.spawn_hit(wp, proj.velocity, proj.tint, false, proj.damage, proj.hit_sprite)
					if float(wa.hp) <= 0.0:
						sim.wild_aliens_defeated += 1
						sim.credits += 55.0
						sim.ore_stock = minf(sim.storage_cap, sim.ore_stock + 14.0)
						sim.active_impacts.append({"pos": wp, "floor_z": 0, "radius": 24.0, "color": Color("9dff5e"), "ttl": 0.5, "max_ttl": 0.5})
						sim.wild_aliens.remove_at(wi)
					proj.queue_free()
					hit_wa = true
					break
			if hit_wa:
				continue
		else:
			# 적 함선 발사체 → 콜로니 초거대 요새(surface_colony_ship) 실전 명중 판정 (SSOT CombatRuntime!)
			var hit_c: Dictionary = surface_colony_ship.projectile_hit(proj.previous_position, proj.global_position)
			if not hit_c.is_empty():
				CombatRuntimeScript.resolve_projectile_hit_on_ship(proj, surface_colony_ship, hit_c.part, float(hit_c.fraction), combat_fx if audio_on else null, cosmo_sfx, audio_on)
				var core_c := surface_colony_ship.model.core_part()
				if core_c != null and core_c.hp < 10.0:
					core_c.hp = 10.0
				proj.queue_free()
				continue

		if proj.life <= 0.0:
			proj.queue_free()

# ==============================================================================
# 입력 처리 (빌드 모드 UX + 전투 타겟 지정 클릭, 이동 조작 없음)
# ==============================================================================

func _build_surface_combat_hud() -> void:
	combat_hud = HudOverlayScript.new()
	combat_hud.colony_combat_mode = true
	combat_hud.visible = false
	combat_hud.input_enabled = false
	combat_hud.ship = surface_colony_ship
	combat_hud.z_index = 5
	combat_hud.weapon_requested.connect(_on_combat_hud_weapon)
	combat_hud.utility_requested.connect(_on_combat_hud_utility)
	_ui_layer.add_child(combat_hud)

func is_surface_combat_active() -> bool:
	return sim != null and sim.active_floor == 0 and not active_enemies.is_empty()

## 지표면(0F) 함선 교전 발생 시 빌드 모드 UI → 전투 모드 UI(HudOverlay SSOT) 자동 전환!
## 교전 종료 또는 지하층(B1F/B2F) 전환 시 즉시 빌드 모드 UI로 자동 복귀!
func _sync_surface_combat_ui_mode(force: bool = false) -> void:
	if combat_hud == null or sim == null:
		return
	var combat_on := is_surface_combat_active()
	if combat_on and surface_colony_ship != null:
		combat_hud.ship = surface_colony_ship
		combat_hud.hostile_count = active_enemies.size()
		combat_hud.kills = sim.alien_ships_defeated
		combat_hud.laser_ready = (surface_colony_ship.laser_cooldown <= 0.0 and surface_colony_ship.heat <= 100.0)
		combat_hud.heat = surface_colony_ship.heat
		combat_hud.missile_ammo = surface_colony_ship.model.ammo_total("missile")
		combat_hud.missile_status = "AMMO %d / -2" % combat_hud.missile_ammo if surface_colony_ship.has_part("missile_launcher") else "NO RACK"
		if selected_target_enemy != null and is_instance_valid(selected_target_enemy) and selected_target_enemy.alive():
			if target_lock_stage == TrackingVisual.LockStage.LOCKED:
				combat_hud.target_label = "락온 성공 · %s" % selected_target_enemy.enemy_name
			elif target_lock_stage == TrackingVisual.LockStage.ACQUIRING:
				combat_hud.target_label = "조준 중 %d%% · %s" % [clampi(roundi(target_lock_progress * 100.0), 1, 99), selected_target_enemy.enemy_name]
			else:
				combat_hud.target_label = "타겟 지정 · %s" % selected_target_enemy.enemy_name
		else:
			combat_hud.target_label = "적 함선 클릭 → 타겟 지정"

	if not force and combat_on == _surface_combat_ui_active:
		return
	var was_combat := _surface_combat_ui_active
	_surface_combat_ui_active = combat_on
	if _bottom_dock_panel != null:
		_bottom_dock_panel.visible = not combat_on
	if _reinstall_panel != null:
		_reinstall_panel.visible = (not combat_on) and (not selected_kind.is_empty()) and (not remove_mode)
	combat_hud.visible = combat_on
	combat_hud.input_enabled = combat_on
	if not combat_on:
		combat_hud.open_group = ""
		combat_hud.primary_held = false
	else:
		clear_hover_preview()
		_painting_left = false
		selected_installed_uid = -1
		if not force:
			_show_toast("적 함대 교전 발생! 지표면 전투 모드 UI로 자동 전환")
	if was_combat and not combat_on and not force and sim.active_floor == 0:
		_show_toast("교전 종료 · 지표면 건설 모드 UI로 복귀")
	_sync_header_subtitle()
	_sync_responsive_layout()
	fit_camera_to_colony()
	_sync_retained_layers(true)

## 원형 소나 파동 발신 (일반 전투모드 SSOT CombatRuntime.launch_sonar_pulse 100% 공용!)
func trigger_sonar_pulse() -> SonarPulse:
	if sim == null or surface_colony_ship == null or combat_layer == null:
		return null
	if sim.active_floor != 0:
		_show_toast("SONAR · 지표면(0F)에서만 소나 파동을 발신할 수 있습니다")
		return null
	if sonar_cooldown > 0.0:
		_show_toast("SONAR · 재충전 중 (%.1fs)" % sonar_cooldown)
		return null
	sonar_cooldown = float(BalanceData.SONAR.cooldown)
	var scan_range := maxf(float(BalanceData.SONAR.max_range), 2200.0)
	var surface_landmarks: Array = []
	for sc in sim.vertical_shafts:
		surface_landmarks.append({
			"id": "shaft_%d_%d" % [sc.x, sc.y],
			"name": "수직 갱도 입구 (%d,%d)" % [sc.x, sc.y],
			"position": Vector2(sc) * ColonySimScript.CELL,
		})
	active_sonar = CombatRuntimeScript.launch_sonar_pulse(
		active_sonar,
		combat_layer,
		surface_colony_ship,
		active_enemies,
		surface_landmarks,
		[],
		scan_range,
		sonar_popup,
		func(ship: EnemyShip, entered_attack: bool) -> void:
			if entered_attack:
				_show_toast("SONAR ALERT · %s 적대 함선 탐지!" % ship.enemy_name)
	)
	_show_toast("SONAR PULSE · 지표면 원형 소나 파동 발신 (반경 %.0fm)" % scan_range)
	return active_sonar

func _on_combat_hud_weapon(kind: String) -> void:
	if not is_surface_combat_active() or surface_colony_ship == null:
		return
	var tgt_e: EnemyShip = selected_target_enemy
	if tgt_e == null or not is_instance_valid(tgt_e) or not tgt_e.alive():
		tgt_e = CombatRuntimeScript.pick_nearest_enemy(active_enemies, surface_colony_ship.global_position)
	var aim_pt := tgt_e.global_position if tgt_e != null else get_global_mouse_position()
	match kind:
		"primary":
			surface_colony_ship.turret_target = aim_pt
			CombatRuntimeScript.fire_ship_primary(surface_colony_ship, aim_pt, combat_layer, combat_fx, cosmo_sfx, "player", true)
		"missile":
			if tgt_e != null:
				CombatRuntimeScript.fire_ship_auto_missiles(surface_colony_ship, tgt_e, combat_layer, combat_fx, cosmo_sfx, true)
		"sonar":
			trigger_sonar_pulse()
		"overdrive":
			surface_colony_ship.overdrive_active = not surface_colony_ship.overdrive_active
			combat_hud.overdrive_active = surface_colony_ship.overdrive_active
			_show_toast("요새 화력 오버드라이브 %s" % ("활성!" if surface_colony_ship.overdrive_active else "해제"))

func _on_combat_hud_utility(action: String) -> void:
	match action:
		"power_grid":
			set_view_mode("interior" if view_mode == "power" else "power")
		"repair":
			if surface_colony_ship != null:
				surface_colony_ship.repair_all()
				_show_toast("지표면 요새 긴급 수리 완료!")
		"pause":
			cycle_sim_speed()

func _is_point_over_ui(screen_pos: Vector2) -> bool:
	if combat_hud != null and combat_hud.is_point_over_hud(screen_pos):
		return true
	if sonar_popup != null and sonar_popup.is_showing() and sonar_popup._panel != null and sonar_popup._panel.get_global_rect().has_point(screen_pos):
		return true
	var panels: Array[Control] = [
		_header_panel, _top_info_panel, _alert_bar_panel, _crew_legend_panel,
		_left_quick_panel, _right_rail_panel, _view_mode_popup,
		_bottom_dock_panel, _reinstall_panel,
		_settings_drawer, _hazard_drawer, _preset_modal, _ms_modal,
	]
	for p in panels:
		if p != null and p.visible and p.get_global_rect().has_point(screen_pos):
			return true
	if mode_switcher != null and mode_switcher.is_point_inside(screen_pos):
		return true
	return false

func _screen_to_world(screen_pos: Vector2) -> Vector2:
	return get_canvas_transform().affine_inverse() * screen_pos

func _screen_to_cell(screen_pos: Vector2) -> Vector2i:
	var world_pos := _screen_to_world(screen_pos)
	return Vector2i(int(round(world_pos.x / ColonySimScript.CELL)), int(round(world_pos.y / ColonySimScript.CELL)))

func _on_palette_area_gui_input(event: InputEvent) -> void:
	# 빌드 모드와 동일: 팔레트 빈 공간 탭 시 파츠 선택 해제
	if event is InputEventMouseButton and (event as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT:
		var mb := event as InputEventMouseButton
		if mb.pressed:
			_palette_empty_press = true
			_palette_empty_press_pos = mb.global_position
		elif _palette_empty_press:
			_palette_empty_press = false
			if mb.global_position.distance_to(_palette_empty_press_pos) < 10.0:
				deselect_building_kind()

func is_modal_open() -> bool:
	return (_preset_modal != null and _preset_modal.visible) or (_ms_modal != null and _ms_modal.visible)

func _reset_touch_pan() -> void:
	_touch_pan_active = false
	_touch_pan_pointer = -1
	_touch_pan_moved = false
	_touch_pan_was_unselected = false

func _is_cell_non_installable_for_pan(c: Vector2i) -> bool:
	if is_surface_combat_active():
		return true
	if remove_mode:
		return not sim.is_in_bounds(c)
	if selected_kind.is_empty():
		return true
	if not sim.is_in_bounds(c):
		return true
	return not sim.can_place(selected_kind, c, selected_turn, overwrite_enabled, sim.active_floor)

func _apply_pinch_zoom_pan(step: Dictionary) -> void:
	if camera == null or not bool(step.get("apply", false)):
		return
	var old_z := maxf(0.14, camera.zoom.x)
	var new_z := clampf(old_z * float(step.get("zoom_ratio", 1.0)), 0.14, 2.40)
	var prev_mid: Vector2 = step.get("prev_mid", Vector2.ZERO)
	var curr_mid: Vector2 = step.get("curr_mid", Vector2.ZERO)
	var vp_sz := get_viewport_rect().size if get_viewport() != null else Vector2(1280.0, 720.0)
	camera.position = TouchPinchScript.compute_anchored_position(
		camera.position, vp_sz, old_z, new_z, prev_mid, curr_mid
	)
	camera.zoom = Vector2(new_z, new_z)
	camera.force_update_scroll()
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func _zoom_camera_at_screen(target_z: float, screen_pos: Vector2) -> void:
	if camera == null:
		return
	var old_z := maxf(0.14, camera.zoom.x)
	var new_z := clampf(target_z, 0.14, 2.40)
	if is_equal_approx(old_z, new_z):
		return
	var vp_sz := get_viewport_rect().size if get_viewport() != null else Vector2(1280.0, 720.0)
	camera.position = TouchPinchScript.compute_anchored_position(
		camera.position, vp_sz, old_z, new_z, screen_pos, screen_pos
	)
	camera.zoom = Vector2(new_z, new_z)
	camera.force_update_scroll()
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func _on_pinch_started_cleanup(second_finger_idx: int) -> void:
	_panning = false
	_painting_left = false
	_last_paint_cell = Vector2i(-999, -999)
	_reset_touch_pan()
	clear_hover_preview()
	# 2손가락 핀치 직전 200ms 이내 첫 손가락의 의도치 않은 건설/제거를 카메라 유지한 채 롤백
	if _last_touch_action_index != -1 and _last_touch_action_index != second_finger_idx and (Time.get_ticks_msec() - _last_touch_action_msec) <= 200 and _undo_stack.size() == _last_touch_action_undo_size:
		_last_touch_action_index = -1
		undo()

func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT or what == NOTIFICATION_WM_WINDOW_FOCUS_OUT:
		clear_hover_preview()
		_pinch.reset()
		_panning = false
		_painting_left = false
		_reset_touch_pan()
		_last_touch_action_index = -1

func _input(event: InputEvent) -> void:
	# 빌드 모드와 동일: 터치 릴리스/취소·2손가락 핀치 착지·드래그를 최우선 처리하여 화면 튐·끊김 원천 차단
	if event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if not st.pressed or st.canceled:
			var was_pinch := _pinch.is_pinching()
			_pinch.on_touch_release(st.index)
			if was_pinch:
				_painting_left = false
				_reset_touch_pan()
			elif _touch_pan_active and _touch_pan_pointer == st.index and (st.canceled or _touch_pan_moved or _is_point_over_ui(st.position)):
				_reset_touch_pan()
		elif not is_modal_open() and _pinch.touch_count() >= 1 and not _pinch.has_touch(st.index):
			if _pinch.on_touch_press(st.index, st.position):
				_on_pinch_started_cleanup(st.index)
				get_viewport().set_input_as_handled()
				return
	elif event is InputEventScreenDrag and not is_modal_open():
		var sd := event as InputEventScreenDrag
		if _pinch.is_two_finger_active() and _pinch.has_touch(sd.index):
			var step := _pinch.on_touch_drag(sd.index, sd.position)
			_apply_pinch_zoom_pan(step)
			get_viewport().set_input_as_handled()
			return
		if _pinch.has_touch(sd.index):
			_pinch.sync_drag_position(sd.index, sd.position)
			if _pinch.is_pinching():
				get_viewport().set_input_as_handled()
				return
	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if mm.device != -1 and _is_point_over_ui(mm.position):
			clear_hover_preview()
	elif event is InputEventMouseButton:
		var mb_in := event as InputEventMouseButton
		if mb_in.device != -1 and not mb_in.pressed and mb_in.button_index == MOUSE_BUTTON_LEFT:
			if _touch_pan_active and _touch_pan_pointer == -1 and (_touch_pan_moved or _is_point_over_ui(mb_in.position)):
				_reset_touch_pan()

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouse and event.device == -1:
		return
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
			KEY_X:
				if is_surface_combat_active():
					trigger_sonar_pulse()
				else:
					toggle_symmetry()
			KEY_L: trigger_ms_catapult_launch()
			KEY_F: toggle_overwrite()
			KEY_DELETE, KEY_BACKSPACE: toggle_remove_mode()
			KEY_ESCAPE: deselect_building_kind()
			KEY_SPACE: cycle_sim_speed()
			KEY_EQUAL, KEY_KP_ADD: zoom_by(1.15)
			KEY_MINUS, KEY_KP_SUBTRACT: zoom_by(1.0 / 1.15)
			KEY_PAGEUP, KEY_BRACKETLEFT: switch_floor(mini(ColonySimScript.MAX_FLOOR, sim.active_floor + 1))
			KEY_PAGEDOWN, KEY_BRACKETRIGHT: switch_floor(maxi(ColonySimScript.MIN_FLOOR, sim.active_floor - 1))
			KEY_1: set_view_mode("interior")
			KEY_2: set_view_mode("crew_walk")
			KEY_3: set_view_mode("power")
			KEY_4: set_view_mode("thermal_o2")
			KEY_5: set_view_mode("mineral")
		return

	if event is InputEventMagnifyGesture and not is_modal_open():
		if _pinch.should_ignore_magnify():
			return
		var mg := event as InputEventMagnifyGesture
		var safe_factor := clampf(float(mg.factor), 0.80, 1.25)
		_zoom_camera_at_screen(camera.zoom.x * safe_factor, mg.position)
		return

	if event is InputEventPanGesture and not is_modal_open():
		var pg := event as InputEventPanGesture
		if camera != null:
			camera.position += pg.delta * 26.0 / maxf(0.14, camera.zoom.x)
			camera.force_update_scroll()
			if dynamic_layer != null:
				dynamic_layer.queue_redraw()
		return

	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if _is_point_over_ui(mb.position):
			if not mb.pressed:
				_panning = false
				_painting_left = false
				_reset_touch_pan()
			return
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			_zoom_camera_at_screen(camera.zoom.x * 1.14, mb.position)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			_zoom_camera_at_screen(camera.zoom.x / 1.14, mb.position)
		elif mb.button_index == MOUSE_BUTTON_RIGHT or mb.button_index == MOUSE_BUTTON_MIDDLE:
			_panning = mb.pressed
			_pan_last_pos = mb.position
		elif mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				_set_open_drawer("")
				if _view_mode_popup != null:
					_view_mode_popup.visible = false
				var world_pt := _screen_to_world(mb.position)
				# 일반 전투모드와 동일: 0F 상공 적 함선 클릭 시 타겟 지정!
				var hit_enemy := nearest_enemy_at(world_pt, 24.0)
				if hit_enemy != null:
					select_enemy_target(hit_enemy)
					return
				var c := _screen_to_cell(mb.position)
				# 빌드 모드 동일: 전투 모드 / 미선택 / 설치 불가 영역 좌드래그는 카메라 이동(팬)!
				if _is_cell_non_installable_for_pan(c):
					_touch_pan_active = true
					_touch_pan_pointer = -1
					_touch_pan_start_screen = mb.position
					_touch_pan_prev_screen = mb.position
					_touch_pan_moved = false
					_touch_pan_was_unselected = selected_kind.is_empty() and not remove_mode
					return
				_painting_left = true
				_last_paint_cell = Vector2i(-999, -999)
				hover_cell = c
				has_hover_cell = sim.is_in_bounds(c)
				_apply_primary_at_cell(c)
			else:
				_painting_left = false
				_last_paint_cell = Vector2i(-999, -999)
				if _touch_pan_active and _touch_pan_pointer == -1:
					var was_moved := _touch_pan_moved
					var was_unsel := _touch_pan_was_unselected
					_reset_touch_pan()
					if not was_moved and not is_surface_combat_active():
						if was_unsel:
							_apply_primary_at_cell(_screen_to_cell(mb.position))
						elif not selected_kind.is_empty() or selected_installed_uid != -1:
							deselect_building_kind()

	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if _touch_pan_active and _touch_pan_pointer == -1:
			if not _touch_pan_moved and mm.position.distance_to(_touch_pan_start_screen) >= 6.0:
				_touch_pan_moved = true
			if _touch_pan_moved:
				var d_scr := mm.position - _touch_pan_prev_screen
				_touch_pan_prev_screen = mm.position
				camera.position -= d_scr / maxf(0.14, camera.zoom.x)
				camera.force_update_scroll()
				if dynamic_layer != null:
					dynamic_layer.queue_redraw()
				return
			_touch_pan_prev_screen = mm.position
		if _panning:
			var delta_px := (mm.position - _pan_last_pos) / maxf(0.14, camera.zoom.x)
			camera.position -= delta_px
			camera.force_update_scroll()
			_pan_last_pos = mm.position
			if dynamic_layer != null:
				dynamic_layer.queue_redraw()
			return
		if _is_point_over_ui(mm.position) or is_surface_combat_active():
			clear_hover_preview()
			return
		var c := _screen_to_cell(mm.position)
		hover_cell = c
		has_hover_cell = sim.is_in_bounds(c)
		if _painting_left and c != _last_paint_cell:
			_apply_primary_at_cell(c)
		if dynamic_layer != null:
			dynamic_layer.queue_redraw()

	elif event is InputEventScreenTouch and not is_modal_open():
		var st := event as InputEventScreenTouch
		if st.pressed and not st.canceled:
			if _is_point_over_ui(st.position):
				return
			var became_pinch := _pinch.on_touch_press(st.index, st.position)
			if became_pinch:
				_on_pinch_started_cleanup(st.index)
				return
			if _pinch.is_in_grace():
				return
			_set_open_drawer("")
			if _view_mode_popup != null:
				_view_mode_popup.visible = false
			var world_pt := _screen_to_world(st.position)
			var hit_enemy := nearest_enemy_at(world_pt, 32.0)
			if hit_enemy != null:
				select_enemy_target(hit_enemy)
				return
			var c := _screen_to_cell(st.position)
			if _is_cell_non_installable_for_pan(c):
				_touch_pan_active = true
				_touch_pan_pointer = st.index
				_touch_pan_start_screen = st.position
				_touch_pan_prev_screen = st.position
				_touch_pan_moved = false
				_touch_pan_was_unselected = selected_kind.is_empty() and not remove_mode
				return
			var undo_before := _undo_stack.size()
			_painting_left = true
			_last_paint_cell = Vector2i(-999, -999)
			hover_cell = c
			has_hover_cell = sim.is_in_bounds(c)
			_apply_primary_at_cell(c)
			if _undo_stack.size() > undo_before:
				_last_touch_action_msec = Time.get_ticks_msec()
				_last_touch_action_index = st.index
				_last_touch_action_undo_size = _undo_stack.size()
		else:
			var was_pinch := _pinch.is_pinching()
			_pinch.on_touch_release(st.index)
			_painting_left = false
			_last_paint_cell = Vector2i(-999, -999)
			if was_pinch:
				_reset_touch_pan()
				return
			if _touch_pan_active and _touch_pan_pointer == st.index:
				var was_moved := _touch_pan_moved
				var was_unsel := _touch_pan_was_unselected
				_reset_touch_pan()
				if not st.canceled and not was_moved and not is_surface_combat_active():
					if was_unsel:
						_apply_primary_at_cell(_screen_to_cell(st.position))
					elif not selected_kind.is_empty() or selected_installed_uid != -1:
						deselect_building_kind()

	elif event is InputEventScreenDrag and not is_modal_open():
		var sd := event as InputEventScreenDrag
		if _pinch.is_two_finger_active() and _pinch.has_touch(sd.index):
			var step := _pinch.on_touch_drag(sd.index, sd.position)
			_apply_pinch_zoom_pan(step)
			return
		if _pinch.is_pinching():
			_pinch.sync_drag_position(sd.index, sd.position)
			return
		_pinch.sync_drag_position(sd.index, sd.position)
		if _touch_pan_active and _touch_pan_pointer == sd.index:
			if not _touch_pan_moved and sd.position.distance_to(_touch_pan_start_screen) >= 8.0:
				_touch_pan_moved = true
			if _touch_pan_moved:
				var delta_scr := sd.position - _touch_pan_prev_screen
				_touch_pan_prev_screen = sd.position
				camera.position -= delta_scr / maxf(0.14, camera.zoom.x)
				camera.force_update_scroll()
				if dynamic_layer != null:
					dynamic_layer.queue_redraw()
				return
			_touch_pan_prev_screen = sd.position
			return
		if _painting_left and not _is_point_over_ui(sd.position) and not is_surface_combat_active():
			var c := _screen_to_cell(sd.position)
			hover_cell = c
			has_hover_cell = sim.is_in_bounds(c)
			if c != _last_paint_cell:
				_apply_primary_at_cell(c)
			if dynamic_layer != null:
				dynamic_layer.queue_redraw()

# ==============================================================================
# 건설 · 실행취소 · 대칭 · 덮어쓰기 · 제거 · 3층 레이어 전환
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
	selected_installed_uid = -1
	_sync_floor_button_styles()
	_sync_action_bar_styles()
	_sync_retained_layers(true)
	_refresh_telemetry_hud()
	return true

func redo() -> bool:
	if _redo_stack.is_empty():
		return false
	_undo_stack.append(sim.export_snapshot())
	var nxt: Dictionary = _redo_stack.pop_back()
	sim.restore_snapshot(nxt, true)
	selected_installed_uid = -1
	_sync_floor_button_styles()
	_sync_action_bar_styles()
	_sync_retained_layers(true)
	_refresh_telemetry_hud()
	return true

func _apply_primary_at_cell(c: Vector2i) -> void:
	if not sim.is_in_bounds(c):
		return
	var fz := sim.active_floor
	_last_paint_cell = c
	if remove_mode:
		var targets: Array[Vector2i] = [c]
		if symmetry_enabled:
			targets.append(Vector2i(SYMMETRY_CENTER_X * 2 - c.x, c.y))
		var removed_any := false
		for tc in targets:
			var b := sim.building_at(tc, fz)
			if b != null and sim.can_remove_building(b):
				if not removed_any:
					_push_undo_snapshot()
				if sim.remove_building(b.uid, true):
					removed_any = true
		if removed_any:
			selected_installed_uid = -1
			_sync_retained_layers(false)
			_refresh_telemetry_hud()
		return

	# 빌드 모드 동일: 파츠 미선택 상태에서 기존 건물 클릭 → 하이라이트 → 재클릭 시 장착해제/재설치!
	# (단, -100m MS 격납 도크 클릭 시 즉시 3x4 모빌 슈트/전투기 빌더·출격 창 오픈!)
	if selected_kind.is_empty():
		var ex_b := sim.building_at(c, fz)
		if ex_b != null:
			if ex_b.kind == "colony_ms_bay":
				_open_ms_hangar_modal()
				return
			if selected_installed_uid == ex_b.uid and sim.can_remove_building(ex_b):
				var pick_kind := ex_b.kind
				var pick_turn := ex_b.quarter_turn
				_push_undo_snapshot()
				sim.remove_building(ex_b.uid, true)
				selected_installed_uid = -1
				selected_turn = pick_turn
				select_building_kind(pick_kind, true)
				_show_toast("설치 해제 · 원하는 위치에 재설치하세요")
				_sync_retained_layers(false)
				_refresh_telemetry_hud()
			else:
				selected_installed_uid = ex_b.uid
				_show_toast("%s 선택됨 · 한 번 더 클릭하면 해제 후 재설치" % str(ex_b.spec().get("name", ex_b.kind)))
				_sync_retained_layers(false)
		else:
			selected_installed_uid = -1
			if fz < 0 and sim.can_excavate_cell(c, fz):
				var dig_res := sim.excavate_cell(c, fz)
				if bool(dig_res.get("ok", false)):
					var gain_msg := "암석 굴착 완료 · 돌 +%.0f" % float(dig_res.get("stone", 0.0))
					if float(dig_res.get("ore", 0.0)) > 0.0:
						gain_msg += " · 광물 +%.0f" % float(dig_res.get("ore", 0.0))
					if float(dig_res.get("water", 0.0)) > 0.0:
						gain_msg += " · 물 +%.0f" % float(dig_res.get("water", 0.0))
					_show_toast(gain_msg)
					_sync_retained_layers(false)
					_refresh_telemetry_hud()
					if dynamic_layer != null:
						dynamic_layer.queue_redraw()
					return
			_sync_retained_layers(false)
		return

	var anchors: Array[Vector2i] = [c]
	if symmetry_enabled:
		var mc := Vector2i(SYMMETRY_CENTER_X * 2 - c.x, c.y)
		if mc != c:
			anchors.append(mc)
	var can_any := false
	for anc in anchors:
		if sim.can_place(selected_kind, anc, selected_turn, overwrite_enabled, fz):
			can_any = true
			break
	if not can_any:
		var reason := sim.get_placement_block_reason(selected_kind, c, selected_turn, overwrite_enabled, fz)
		match reason:
			"unexplored": _show_toast("미탐색 구역에는 설치할 수 없습니다.")
			"not_buildable_tile": _show_toast("설치 가능 타일에만 설치할 수 있습니다 (암석 굴착 필요).")
			"surface_only": _show_toast("지표면(0m) 전용 시설입니다.")
			"underground_only": _show_toast("지하(-10m 이하) 전용 시설입니다.")
			"engine_forbidden": _show_toast("콜로니 요새에는 엔진·추진기를 설치할 수 없습니다.")
		return
	_push_undo_snapshot()
	var placed := 0
	for anc in anchors:
		if sim.place_building(selected_kind, anc, selected_turn, overwrite_enabled, false, fz) != null:
			placed += 1
	if placed == 0:
		_undo_stack.pop_back()
		_show_toast("크레딧 부족 또는 설치 불가 위치입니다.")
	else:
		selected_installed_uid = -1
		_sync_retained_layers(false)
		_refresh_telemetry_hud()
		if dynamic_layer != null:
			dynamic_layer.queue_redraw()

func select_category(cat_id: String) -> void:
	selected_category = cat_id
	if _palette_scroll != null:
		_palette_scroll._set_scroll_x_clamped(0.0)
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
	selected_installed_uid = -1
	remove_mode = false
	if not keep_hover:
		clear_hover_preview()
	_refresh_selected_part_ui()
	_sync_palette_selection()
	_sync_action_bar_styles()
	_sync_retained_layers(false)

func deselect_building_kind() -> void:
	selected_kind = ""
	selected_installed_uid = -1
	remove_mode = false
	clear_hover_preview()
	_refresh_selected_part_ui()
	_sync_palette_selection()
	_sync_action_bar_styles()
	_sync_retained_layers(false)

func _refresh_selected_part_ui() -> void:
	var has_sel := (not is_surface_combat_active()) and (not selected_kind.is_empty()) and (not remove_mode)
	if _reinstall_panel != null:
		_reinstall_panel.visible = has_sel
	if not has_sel:
		if _part_title_label != null:
			_part_title_label.text = "파츠를 선택하세요"
		if _part_stat_hint_label != null:
			_part_stat_hint_label.text = "기존 시설 클릭: 선택/재설치"
		return
	var sp := ColonySimScript.building_spec(selected_kind)
	var disp_name := str(sp.get("name", selected_kind))
	var std_tag := str(sp.get("std_kind", ""))
	var w_tag := " · 표준무기" if BalanceData.WEAPONS.has(std_tag) or std_tag == "missile_launcher" else (" · 표준공유" if not std_tag.is_empty() else " · 더미타일")
	if _part_title_label != null:
		_part_title_label.text = disp_name
	if _part_stat_hint_label != null:
		_part_stat_hint_label.text = "%d CR · %s%s" % [int(sp.get("cost", 0)), str(sp.get("summary", "")), w_tag]
	if _reinstall_card != null:
		_reinstall_card.kind = selected_kind
		_reinstall_card.update_transform(selected_turn, 20.0)
	if _reinstall_title_label != null:
		_reinstall_title_label.text = disp_name.split(" (")[0]
	_sync_responsive_layout()

func rotate_selected(delta_turn: int) -> void:
	selected_turn = posmod(selected_turn + delta_turn, 4)
	if _reinstall_card != null and not selected_kind.is_empty():
		_reinstall_card.update_transform(selected_turn, 20.0)
	for kind in _palette_cards:
		var card: ColonySlotCard = _palette_cards[kind]
		card.update_transform(selected_turn, 26.0)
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
	_refresh_selected_part_ui()
	_sync_palette_selection()
	_sync_action_bar_styles()
	_sync_retained_layers(false)

func toggle_fog_of_war() -> void:
	sim.fog_enabled = not sim.fog_enabled
	sim.fog_revision += 1
	if _fog_toggle_btn != null:
		_fog_toggle_btn.text = "ONI 시야 안개: %s" % ("ON" if sim.fog_enabled else "OFF")
	_sync_retained_layers(false)
	_show_toast("ONI 시야 안개(Fog): %s" % ("켜짐" if sim.fog_enabled else "꺼짐"))

## 단일 레이어 층 전환 (0=지표면, -1=B1F ~ -10=B10F) — 한 화면에 1개 층만 표시!
func switch_floor(floor_z: int) -> void:
	if sim == null:
		return
	var target_z := clampi(floor_z, ColonySimScript.MIN_FLOOR, ColonySimScript.MAX_FLOOR)
	sim.set_active_floor(target_z)
	selected_installed_uid = -1
	if target_z != 0 and sonar_popup != null and is_instance_valid(sonar_popup):
		sonar_popup.hide_popup()
	if _sonar_quick_btn != null:
		_sonar_quick_btn.visible = (target_z == 0)
	_sync_floor_button_styles()
	_sync_surface_combat_ui_mode(true)
	_sync_header_subtitle()
	_sync_retained_layers(true)
	fit_camera_to_colony()
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

## 기존 호환 래퍼 (음수 그대로 전달, 3->0F 지표면, 2->B1F, 1->B2F)
func focus_floor(floor_num: int) -> void:
	if floor_num <= 0:
		switch_floor(floor_num)
	elif floor_num == 3:
		switch_floor(0)
	elif floor_num == 2:
		switch_floor(-1)
	else:
		switch_floor(-2)

func _sync_floor_button_styles() -> void:
	if sim == null:
		return
	for fz in _floor_buttons:
		var fb: Button = _floor_buttons[fz]
		var act := (int(fz) == sim.active_floor)
		var border_col := ColonySimScript.floor_band_color(int(fz))
		_apply_btn_style(fb, Color("184660") if act else Color("0d1c2e"), border_col if act else Color("2b4a68"), 6, 4, 3)

func _sync_header_subtitle() -> void:
	if _header_subtitle_label == null or sim == null:
		return
	var f_lbl := ColonySimScript.floor_label(sim.active_floor)
	if is_surface_combat_active():
		_header_subtitle_label.text = "%s · 전투 모드 (적함 %d척 교전 중)" % [f_lbl, active_enemies.size()]
		_header_subtitle_label.add_theme_color_override("font_color", Color("ff7888"))
		return
	_header_subtitle_label.add_theme_color_override("font_color", Color("54d8ec"))
	var vm_lbl := "콜로니 건설"
	for row in ColonySimScript.VIEW_MODES:
		if str(row.id) == view_mode:
			vm_lbl = str(row.title)
			break
	_header_subtitle_label.text = "%s · %s" % [f_lbl, vm_lbl]

func set_view_mode(vm: String) -> void:
	view_mode = vm
	if _crew_legend_panel != null:
		_crew_legend_panel.visible = (vm == "crew_walk")
	if _view_mode_popup != null:
		_view_mode_popup.visible = false
	if surface_colony_ship != null:
		surface_colony_ship.render_view_mode = vm if vm in ["interior", "exterior", "crew_walk", "power", "cooling"] else "interior"
		surface_colony_ship.queue_redraw()
	_sync_header_subtitle()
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
	var nz := clampf(camera.zoom.x * factor, 0.14, 2.40)
	camera.zoom = Vector2(nz, nz)
	camera.force_update_scroll()
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

## 지표면(0F): 64×40 대형 맵 전체가 UI에 가려지지 않고 한 화면에 100% 다 보이게 광학 중심 맞춤!
## 지하층(B1F/B2F): 중심 콜로니·동굴이 선명하게 보이도록 최적화 프레이밍 (줌아웃으로 64×40 전체 열람 가능)
func fit_camera_to_colony() -> void:
	if camera == null or sim == null:
		return
	var cell := ColonySimScript.CELL
	var vp := get_viewport_rect().size if get_viewport() != null else Vector2(1280.0, 720.0)
	var portrait := vp.y > vp.x or vp.x < 920.0
	var left_m := 16.0 if portrait else 200.0
	var right_m := 66.0 if portrait else 74.0
	var top_m := 102.0
	var bottom_m := 116.0 if is_surface_combat_active() else 224.0
	var avail_w := maxf(240.0, vp.x - left_m - right_m)
	var avail_h := maxf(180.0, vp.y - top_m - bottom_m)
	var play_center := Vector2((left_m + (vp.x - right_m)) * 0.5, (top_m + (vp.y - bottom_m)) * 0.5)
	var screen_center := vp * 0.5
	var map_center := Vector2((float(ColonySimScript.GRID_W) - 1.0) * 0.5 * cell, (float(ColonySimScript.GRID_H) - 1.0) * 0.5 * cell)

	var z := 0.35
	if sim.active_floor == 0:
		# 지표면(0F) 전체 64×40 맵 4모서리 전부 가시 영역 안에 100% 맞춤!
		var full_w := float(ColonySimScript.GRID_W) * cell * 1.03
		var full_h := float(ColonySimScript.GRID_H) * cell * 1.03
		z = clampf(minf(avail_w / full_w, avail_h / full_h), 0.18, 1.25)
	else:
		# 지하층(B1F/B2F): 탐사된 콜로니·동굴 중심부가 선명하게 보이도록 맞춤
		var sub_w := 34.0 * cell
		var sub_h := 20.0 * cell
		z = clampf(minf(avail_w / sub_w, avail_h / sub_h), 0.28, 0.95)
	camera.zoom = Vector2(z, z)
	camera.position = map_center - (play_center - screen_center) / z
	if dynamic_layer != null:
		dynamic_layer.queue_redraw()

func trigger_hazard_and_notify(kind: String) -> void:
	var msg := sim.trigger_hazard(kind)
	if sim.pending_fleet_spawns > 0:
		var n := sim.pending_fleet_spawns
		sim.pending_fleet_spawns = 0
		for _i in range(n):
			spawn_preset_enemy_ship()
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
# UI 빌더 (BuildMode 100% 동일 UI/UX · VectorIcon · 메탈릭 슬롯 카드 · 3층 레이어 전환)
# ==============================================================================

func _make_box(bg: Color, border: Color, radius: int = 10, pad_h: int = 10, pad_v: int = 6, bw: int = 1) -> StyleBoxFlat:
	return UiTheme.make_box(bg, border, radius, pad_h, pad_v, bw)

func _apply_btn_style(btn: Button, bg: Color, border: Color, radius: int = 8, pad_h: int = 8, pad_v: int = 5, bw: int = 1) -> void:
	btn.add_theme_stylebox_override("normal", _make_box(bg, border, radius, pad_h, pad_v, bw))
	btn.add_theme_stylebox_override("hover", _make_box(bg.lightened(0.08), border.lightened(0.14), radius, pad_h, pad_v, bw))
	btn.add_theme_stylebox_override("pressed", _make_box(bg.darkened(0.10), border.lightened(0.20), radius, pad_h, pad_v, bw))
	btn.add_theme_stylebox_override("disabled", _make_box(Color(bg.r * 0.65, bg.g * 0.65, bg.b * 0.65, 0.72), Color(border.r, border.g, border.b, 0.30), radius, pad_h, pad_v, bw))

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
	_header_subtitle_label.text = "지표면 (0F) · 콜로니 건설"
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

	# 단일 깊이 레이어 전환 3x4 그리드 (0m 지표면 ~ -100m 마그마 코어, 기존 1층=10m)
	var f_grid := GridContainer.new()
	f_grid.columns = 3
	f_grid.add_theme_constant_override("h_separation", 4)
	f_grid.add_theme_constant_override("v_separation", 3)
	vb.add_child(f_grid)
	for fb_def in ColonySimScript.FLOOR_BANDS:
		var fz: int = int(fb_def.floor)
		var fb := _make_btn(str(fb_def.short), Vector2(52, 24), func() -> void: switch_floor(fz), 11, Color("122a40"), Color("3e6c8c"))
		fb.clip_text = false
		fb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_floor_buttons[fz] = fb
		f_grid.add_child(fb)
	var step_dn_btn := _make_btn("▼-10m", Vector2(52, 24), func() -> void:
		var next_z := sim.active_floor - 1 if sim.active_floor > ColonySimScript.MIN_FLOOR else ColonySimScript.MAX_FLOOR
		switch_floor(next_z), 10, Color("1b2a3e"), Color("5a84a8"))
	step_dn_btn.clip_text = false
	step_dn_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	f_grid.add_child(step_dn_btn)

	_recruit_btn = _make_btn("+1 이주 (32/50)", Vector2(166, 25), recruit_one_colonist, 12, Color("13344a"), Color("4ed8ff"))
	_speed_btn = _make_btn("배속 1x", Vector2(166, 25), cycle_sim_speed, 12, Color("11253a"), Color("3a6080"))
	_preset_btn = _make_btn("프리셋·저장", Vector2(166, 25), _open_preset_modal, 12, Color("192b42"), Color("6c8eb5"))
	_ms_quick_btn = _make_btn("MS 격납·출격 (L)", Vector2(166, 25), _open_ms_hangar_modal, 12, Color("18344e"), Color("ffd45e"))
	_sonar_quick_btn = _make_btn("소나 발신 (X)", Vector2(166, 25), func() -> void: trigger_sonar_pulse(), 12, Color("123244"), Color("6ef2ff"))
	_hazard_btn = _make_btn("위험요소 ⚠", Vector2(166, 25), func() -> void: _toggle_drawer("hazards"), 12, Color("3b1822"), Color("ff6e78"))
	vb.add_child(_recruit_btn)
	vb.add_child(_speed_btn)
	vb.add_child(_preset_btn)
	vb.add_child(_ms_quick_btn)
	vb.add_child(_sonar_quick_btn)
	vb.add_child(_hazard_btn)

func _build_right_floating_rail() -> void:
	_right_rail_panel = PanelContainer.new()
	_right_rail_panel.theme = _ui_theme
	_right_rail_panel.add_theme_stylebox_override("panel", _make_box(Color(0.035, 0.070, 0.122, 0.92), Color(0.16, 0.28, 0.42, 0.90), 14, 6, 8, 1))
	_ui_layer.add_child(_right_rail_panel)

	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 8)
	_right_rail_panel.add_child(vb)

	for item in [
		{"icon": "plus", "cb": func() -> void: zoom_by(1.18), "bg": Color("0d1c2e"), "bd": Color("2b4a68"), "col": Color("e2f2ff")},
		{"icon": "minus", "cb": func() -> void: zoom_by(1.0 / 1.18), "bg": Color("0d1c2e"), "bd": Color("2b4a68"), "col": Color("e2f2ff")},
		{"icon": "eye", "cb": func() -> void:
			if _view_mode_popup != null:
				_view_mode_popup.visible = not _view_mode_popup.visible, "bg": Color("14364e"), "bd": Color("5ae2ff"), "col": Color("72f2ff")},
	]:
		var btn := Button.new()
		btn.custom_minimum_size = Vector2(42, 42)
		btn.focus_mode = Control.FOCUS_NONE
		_apply_btn_style(btn, item.bg as Color, item.bd as Color, 10, 4, 4, 1)
		btn.pressed.connect(item.cb as Callable)
		var cc := CenterContainer.new()
		cc.set_anchors_preset(Control.PRESET_FULL_RECT)
		cc.mouse_filter = Control.MOUSE_FILTER_IGNORE
		cc.add_child(BuildModeScript.VectorIcon.new().setup(str(item.icon), item.col as Color, Vector2(20, 20)))
		btn.add_child(cc)
		vb.add_child(btn)
		if str(item.icon) == "eye":
			_view_mode_btn = btn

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

## BuildMode._build_bottom_mockup_dock()과 100% 동일한 하단 3단 도크 UI/UX 재사용!
func _build_bottom_mockup_dock() -> void:
	_bottom_dock_panel = Control.new()
	_bottom_dock_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_bottom_dock_panel.theme = _ui_theme
	_ui_layer.add_child(_bottom_dock_panel)

	var root_col := VBoxContainer.new()
	root_col.set_anchors_preset(Control.PRESET_FULL_RECT)
	root_col.add_theme_constant_override("separation", 5)
	root_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_bottom_dock_panel.add_child(root_col)

	# Tier 1: 5대 카테고리 탭 (BuildMode VectorIcon + 라벨 동일 구성)
	_category_tabs_row = HBoxContainer.new()
	_category_tabs_row.add_theme_constant_override("separation", 5)
	root_col.add_child(_category_tabs_row)

	for cat in ColonySimScript.CATEGORIES:
		var cid := str(cat.id)
		var tb := Button.new()
		tb.custom_minimum_size = Vector2(0, 36)
		tb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tb.focus_mode = Control.FOCUS_NONE
		tb.pressed.connect(func() -> void: select_category(cid))

		var inner := HBoxContainer.new()
		inner.set_anchors_preset(Control.PRESET_FULL_RECT)
		inner.alignment = BoxContainer.ALIGNMENT_CENTER
		inner.add_theme_constant_override("separation", 5)
		inner.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var ic := BuildModeScript.VectorIcon.new().setup(str(cat.icon), Color("c4d8ec"), Vector2(16, 16))
		inner.add_child(ic)
		var lbl := Label.new()
		lbl.text = str(cat.label)
		lbl.clip_text = false
		lbl.add_theme_font_size_override("font_size", 15)
		lbl.add_theme_color_override("font_color", Color("d8e8f8"))
		inner.add_child(lbl)
		tb.add_child(inner)

		_category_tabs_row.add_child(tb)
		_category_buttons[cid] = tb
		_category_icons[cid] = {"icon": ic, "label": lbl}

	# Tier 2: 골드 액센트 헤더 + 가로 풋프린트 비례 메탈릭 슬롯 스트립 (BuildMode 동일!)
	_strip_panel = PanelContainer.new()
	_strip_panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_strip_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	_strip_panel.gui_input.connect(_on_palette_area_gui_input)
	_strip_panel.add_theme_stylebox_override("panel", _make_box(Color(0.039, 0.078, 0.133, 0.95), Color(0.145, 0.243, 0.349, 0.94), 12, 10, 7, 1))
	root_col.add_child(_strip_panel)

	var strip_col := VBoxContainer.new()
	strip_col.add_theme_constant_override("separation", 5)
	strip_col.mouse_filter = Control.MOUSE_FILTER_PASS
	_strip_panel.add_child(strip_col)

	var title_row := HBoxContainer.new()
	title_row.add_theme_constant_override("separation", 8)
	strip_col.add_child(title_row)

	var gold_bar := ColorRect.new()
	gold_bar.color = Color("f5b342")
	gold_bar.custom_minimum_size = Vector2(4, 18)
	gold_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	title_row.add_child(gold_bar)

	_part_title_label = Label.new()
	_part_title_label.text = "통로 복도"
	_part_title_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_part_title_label.clip_text = true
	_part_title_label.add_theme_font_size_override("font_size", 17)
	_part_title_label.add_theme_color_override("font_color", Color("eef6ff"))
	title_row.add_child(_part_title_label)

	_part_stat_hint_label = Label.new()
	_part_stat_hint_label.text = ""
	_part_stat_hint_label.clip_text = true
	_part_stat_hint_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_part_stat_hint_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_part_stat_hint_label.size_flags_stretch_ratio = 1.1
	_part_stat_hint_label.add_theme_font_size_override("font_size", 13)
	_part_stat_hint_label.add_theme_color_override("font_color", Color("89adc9"))
	title_row.add_child(_part_stat_hint_label)

	_palette_scroll = FlickScrollScript.new()
	_palette_scroll.set_horizontal_mode(true)
	_palette_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_palette_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_palette_scroll.custom_minimum_size = Vector2(0, 68)
	_palette_scroll.gui_input.connect(_on_palette_area_gui_input)
	strip_col.add_child(_palette_scroll)

	_palette_hbox = HBoxContainer.new()
	_palette_hbox.add_theme_constant_override("separation", 8)
	_palette_hbox.mouse_filter = Control.MOUSE_FILTER_PASS
	_palette_hbox.gui_input.connect(_on_palette_area_gui_input)
	_palette_scroll.add_child(_palette_hbox)

	# Tier 3: 하단 5버튼 액션바 (BuildMode VectorIcon 동일: UNDO | REDO | 대칭 ON | 덮어쓰기 OFF | 제거)
	var act_row := HBoxContainer.new()
	act_row.add_theme_constant_override("separation", 5)
	_bottom_action_panel = act_row
	root_col.add_child(act_row)

	# 1) UNDO
	_undo_btn = Button.new()
	_undo_btn.custom_minimum_size = Vector2(0, 46)
	_undo_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_undo_btn.size_flags_stretch_ratio = 0.68
	_undo_btn.focus_mode = Control.FOCUS_NONE
	_undo_btn.pressed.connect(func() -> void: undo())
	_apply_btn_style(_undo_btn, Color(0.051, 0.094, 0.153, 0.95), Color(0.169, 0.278, 0.392, 0.94), 10, 4, 4, 1)
	var u_col := VBoxContainer.new()
	u_col.set_anchors_preset(Control.PRESET_FULL_RECT)
	u_col.alignment = BoxContainer.ALIGNMENT_CENTER
	u_col.add_theme_constant_override("separation", 1)
	u_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	u_col.add_child(BuildModeScript.VectorIcon.new().setup("act_undo", Color("cde0f2"), Vector2(17, 17)))
	var u_lbl := Label.new()
	u_lbl.text = "UNDO"
	u_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	u_lbl.add_theme_font_size_override("font_size", 12)
	u_lbl.add_theme_color_override("font_color", Color("d4e6f6"))
	u_col.add_child(u_lbl)
	_undo_btn.add_child(u_col)
	act_row.add_child(_undo_btn)

	# 2) REDO
	_redo_btn = Button.new()
	_redo_btn.custom_minimum_size = Vector2(0, 46)
	_redo_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_redo_btn.size_flags_stretch_ratio = 0.68
	_redo_btn.focus_mode = Control.FOCUS_NONE
	_redo_btn.pressed.connect(func() -> void: redo())
	_apply_btn_style(_redo_btn, Color(0.051, 0.094, 0.153, 0.95), Color(0.169, 0.278, 0.392, 0.94), 10, 4, 4, 1)
	var r_col := VBoxContainer.new()
	r_col.set_anchors_preset(Control.PRESET_FULL_RECT)
	r_col.alignment = BoxContainer.ALIGNMENT_CENTER
	r_col.add_theme_constant_override("separation", 1)
	r_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	r_col.add_child(BuildModeScript.VectorIcon.new().setup("act_redo", Color("cde0f2"), Vector2(17, 17)))
	var r_lbl := Label.new()
	r_lbl.text = "REDO"
	r_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	r_lbl.add_theme_font_size_override("font_size", 12)
	r_lbl.add_theme_color_override("font_color", Color("d4e6f6"))
	r_col.add_child(r_lbl)
	_redo_btn.add_child(r_col)
	act_row.add_child(_redo_btn)

	# 3) 대칭 ON/OFF
	_sym_btn = Button.new()
	_sym_btn.custom_minimum_size = Vector2(0, 46)
	_sym_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sym_btn.size_flags_stretch_ratio = 1.15
	_sym_btn.focus_mode = Control.FOCUS_NONE
	_sym_btn.pressed.connect(toggle_symmetry)
	var s_row := HBoxContainer.new()
	s_row.set_anchors_preset(Control.PRESET_FULL_RECT)
	s_row.alignment = BoxContainer.ALIGNMENT_CENTER
	s_row.add_theme_constant_override("separation", 4)
	s_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_sym_icon = BuildModeScript.VectorIcon.new().setup("act_sym", Color("66ecff"), Vector2(17, 17))
	s_row.add_child(_sym_icon)
	_sym_label = Label.new()
	_sym_label.text = "대칭 ON"
	_sym_label.add_theme_font_size_override("font_size", 14)
	_sym_label.add_theme_color_override("font_color", Color("7ef2ff"))
	s_row.add_child(_sym_label)
	_sym_btn.add_child(s_row)
	act_row.add_child(_sym_btn)

	# 4) 덮어쓰기 OFF/ON
	_overwrite_btn = Button.new()
	_overwrite_btn.custom_minimum_size = Vector2(0, 46)
	_overwrite_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_overwrite_btn.size_flags_stretch_ratio = 1.18
	_overwrite_btn.focus_mode = Control.FOCUS_NONE
	_overwrite_btn.pressed.connect(toggle_overwrite)
	var ov_row := HBoxContainer.new()
	ov_row.set_anchors_preset(Control.PRESET_FULL_RECT)
	ov_row.alignment = BoxContainer.ALIGNMENT_CENTER
	ov_row.add_theme_constant_override("separation", 4)
	ov_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_overwrite_icon = BuildModeScript.VectorIcon.new().setup("act_overwrite", Color("9cb4ca"), Vector2(17, 17))
	ov_row.add_child(_overwrite_icon)
	_overwrite_label = Label.new()
	_overwrite_label.text = "덮어쓰기 OFF"
	_overwrite_label.add_theme_font_size_override("font_size", 14)
	_overwrite_label.add_theme_color_override("font_color", Color("a8c0d6"))
	ov_row.add_child(_overwrite_label)
	_overwrite_btn.add_child(ov_row)
	act_row.add_child(_overwrite_btn)

	# 5) 제거
	_remove_btn = Button.new()
	_remove_btn.custom_minimum_size = Vector2(0, 46)
	_remove_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_remove_btn.size_flags_stretch_ratio = 0.92
	_remove_btn.focus_mode = Control.FOCUS_NONE
	_remove_btn.pressed.connect(toggle_remove_mode)
	var rem_row := HBoxContainer.new()
	rem_row.set_anchors_preset(Control.PRESET_FULL_RECT)
	rem_row.alignment = BoxContainer.ALIGNMENT_CENTER
	rem_row.add_theme_constant_override("separation", 4)
	rem_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	rem_row.add_child(BuildModeScript.VectorIcon.new().setup("act_trash", Color.WHITE, Vector2(17, 17)))
	_remove_label = Label.new()
	_remove_label.text = "제거"
	_remove_label.add_theme_font_size_override("font_size", 14)
	_remove_label.add_theme_color_override("font_color", Color.WHITE)
	rem_row.add_child(_remove_label)
	_remove_btn.add_child(rem_row)
	act_row.add_child(_remove_btn)

## BuildMode._build_reinstall_floating_panel()과 100% 동일한 좌측 하단 '선택된 파트 창' (L회전 / R회전 내장)
func _build_reinstall_floating_panel() -> void:
	_reinstall_panel = PanelContainer.new()
	_reinstall_panel.visible = true
	_reinstall_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	_reinstall_panel.theme = _ui_theme
	_reinstall_panel.add_theme_stylebox_override("panel", _make_box(Color(0.055, 0.118, 0.184, 0.96), Color("52e8ff"), 11, 8, 6, 2))
	_ui_layer.add_child(_reinstall_panel)

	var hbox := HBoxContainer.new()
	hbox.add_theme_constant_override("separation", 7)
	hbox.alignment = BoxContainer.ALIGNMENT_CENTER
	_reinstall_panel.add_child(hbox)

	_reinstall_card = ColonySlotCard.new().setup("colony_corridor", true, 0, 20.0, _ui_font)
	_reinstall_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hbox.add_child(_reinstall_card)

	var info_col := VBoxContainer.new()
	info_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	info_col.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	info_col.add_theme_constant_override("separation", 2)
	hbox.add_child(info_col)

	_reinstall_title_label = Label.new()
	_reinstall_title_label.text = "통로 복도"
	_reinstall_title_label.clip_text = true
	_reinstall_title_label.add_theme_font_size_override("font_size", 14)
	_reinstall_title_label.add_theme_color_override("font_color", Color("eef8ff"))
	info_col.add_child(_reinstall_title_label)

	var btn_box := HBoxContainer.new()
	btn_box.add_theme_constant_override("separation", 5)
	btn_box.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	hbox.add_child(btn_box)

	_selected_part_rot_l_btn = _make_btn("L회전", Vector2(54, 34), func() -> void: rotate_selected(-1), 13, Color(0.065, 0.155, 0.235, 0.96), Color("46d8ea"))
	_selected_part_rot_r_btn = _make_btn("R회전", Vector2(54, 34), func() -> void: rotate_selected(1), 13, Color(0.065, 0.155, 0.235, 0.96), Color("46d8ea"))
	btn_box.add_child(_selected_part_rot_l_btn)
	btn_box.add_child(_selected_part_rot_r_btn)

func _rebuild_palette_strip() -> void:
	for ch in _palette_hbox.get_children():
		ch.queue_free()
	_palette_cards.clear()
	for entry in ColonySimScript.entries_for_category(selected_category):
		var kind := str(entry.kind)
		var card := ColonySlotCard.new().setup(kind, kind == selected_kind and not remove_mode, selected_turn, 26.0, _ui_font)
		card.slot_pressed.connect(func(pk: String) -> void: select_building_kind(pk, false))
		_palette_hbox.add_child(card)
		_palette_cards[kind] = card
	_sync_category_styles()
	_sync_palette_selection()

func _sync_category_styles() -> void:
	for cid in _category_buttons:
		var b: Button = _category_buttons[cid]
		var active := (str(cid) == selected_category)
		_apply_btn_style(b, Color(0.08, 0.22, 0.34, 0.98) if active else Color(0.04, 0.08, 0.14, 0.94), Color("5eeeff") if active else Color(0.15, 0.26, 0.38, 0.90), 9, 6, 4, 1)
		if _category_icons.has(cid):
			var d: Dictionary = _category_icons[cid]
			(d.icon as BuildModeScript.VectorIcon).set_tint(Color("78f4ff") if active else Color("a8c2da"))
			(d.label as Label).add_theme_color_override("font_color", Color("eefaff") if active else Color("b4cbe0"))

func _sync_palette_selection() -> void:
	for kind in _palette_cards:
		var card: ColonySlotCard = _palette_cards[kind]
		card.set_selected(str(kind) == selected_kind and not remove_mode)

func _sync_action_bar_styles() -> void:
	if _undo_btn != null:
		_undo_btn.disabled = _undo_stack.is_empty()
	if _redo_btn != null:
		_redo_btn.disabled = _redo_stack.is_empty()
	if _sym_btn != null:
		_apply_btn_style(_sym_btn, Color(0.07, 0.22, 0.31, 0.96) if symmetry_enabled else Color(0.051, 0.094, 0.153, 0.95), Color("5eeeff") if symmetry_enabled else Color(0.169, 0.278, 0.392, 0.94), 10, 4, 4, 1)
		if _sym_label != null:
			_sym_label.text = "대칭 ON" if symmetry_enabled else "대칭 OFF"
			_sym_label.add_theme_color_override("font_color", Color("7ef2ff") if symmetry_enabled else Color("9db4ca"))
		if _sym_icon != null:
			(_sym_icon as BuildModeScript.VectorIcon).set_tint(Color("66ecff") if symmetry_enabled else Color("8fa8c0"))
	if _overwrite_btn != null:
		_apply_btn_style(_overwrite_btn, Color(0.28, 0.20, 0.08, 0.96) if overwrite_enabled else Color(0.051, 0.094, 0.153, 0.95), Color("ffd24a") if overwrite_enabled else Color(0.169, 0.278, 0.392, 0.94), 10, 4, 4, 1)
		if _overwrite_label != null:
			_overwrite_label.text = "덮어쓰기 ON" if overwrite_enabled else "덮어쓰기 OFF"
			_overwrite_label.add_theme_color_override("font_color", Color("ffe078") if overwrite_enabled else Color("a8c0d6"))
		if _overwrite_icon != null:
			(_overwrite_icon as BuildModeScript.VectorIcon).set_tint(Color("ffd24a") if overwrite_enabled else Color("9cb4ca"))
	if _remove_btn != null:
		_apply_btn_style(_remove_btn, Color(0.42, 0.11, 0.16, 0.98) if remove_mode else Color(0.22, 0.09, 0.12, 0.94), Color("ff5c66") if remove_mode else Color("8c3642"), 10, 4, 4, 1)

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
	vb.add_child(_make_btn("현재 층 카메라 맞춤", Vector2(204, 32), func() -> void:
		fit_camera_to_colony()
		_set_open_drawer(""), 13))
	vb.add_child(_make_btn("새 행성 3D 지층 생성", Vector2(204, 32), func() -> void:
		clear_combat_entities()
		sim.planet_seed += 137
		sim.load_preset("outpost_alpha")
		switch_floor(0)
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
	hdr.text = "7대 행성 위험요소 · 프리셋 적 침공"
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
		{"id": "alien_fleet", "label": "🛸 프리셋 적 함대"},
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
		clear_combat_entities()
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
	title.text = "3D 복층 콜로니 프리셋 · 내 저장 슬롯"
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
				clear_combat_entities()
				sim.restore_snapshot(entry, false)
				_undo_stack.clear()
				_redo_stack.clear()
				switch_floor(sim.active_floor)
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
	b_hdr.text = "기본 3D 복층 콜로니 프리셋"
	b_hdr.add_theme_font_size_override("font_size", 14)
	b_hdr.add_theme_color_override("font_color", Color("7ceeff"))
	_preset_list_vbox.add_child(b_hdr)
	for pr in ColonySimScript.get_presets():
		var pid := str(pr.id)
		var b := _make_btn("%s — %s" % [str(pr.name), str(pr.desc)], Vector2(360, 38), func() -> void:
			clear_combat_entities()
			sim.load_preset(pid)
			_undo_stack.clear()
			_redo_stack.clear()
			switch_floor(0)
			fit_camera_to_colony()
			_sync_retained_layers(true)
			_refresh_telemetry_hud()
			_preset_modal.visible = false
			_show_toast("프리셋 '%s' 로드 완료!" % str(pr.name)), 13, Color("0f253b"), Color("3b6a94"))
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_preset_list_vbox.add_child(b)

func _make_ms_atlas_icon(col: int, row: int) -> AtlasTexture:
	var at := AtlasTexture.new()
	at.atlas = MsCatapultAtlasTex
	at.region = Rect2(float(col * 64), float(row * 64), 64.0, 64.0)
	return at

## -100m 3x4 모빌 슈트 / 소형 전투기 전용 빌드 & 수직 카타펄트 출격 모달
func _build_ms_hangar_modal() -> void:
	_ms_modal = PanelContainer.new()
	_ms_modal.theme = _ui_theme
	_ms_modal.visible = false
	_ms_modal.add_theme_stylebox_override("panel", _make_box(Color(0.036, 0.074, 0.130, 0.97), Color("6ef2ff"), 14, 14, 12, 2))
	_ui_layer.add_child(_ms_modal)

	var root_vb := VBoxContainer.new()
	root_vb.add_theme_constant_override("separation", 8)
	_ms_modal.add_child(root_vb)

	var top_hb := HBoxContainer.new()
	root_vb.add_child(top_hb)
	var title := Label.new()
	title.text = "-100m 3×4 모빌 슈트 · 소형 전투기 격납고 & 수직 카타펄트"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.add_theme_font_size_override("font_size", 15)
	title.add_theme_color_override("font_color", Color("8ef8ff"))
	top_hb.add_child(title)
	top_hb.add_child(_make_btn("닫기", Vector2(56, 26), func() -> void: _ms_modal.visible = false, 12, Color("241822"), Color("b86c7a")))

	# 기체 프리셋 3종 버튼 바
	var pre_hb := HBoxContainer.new()
	pre_hb.add_theme_constant_override("separation", 6)
	root_vb.add_child(pre_hb)
	for mp in ColonySimScript.MS_PRESETS:
		var pid := str(mp.id)
		var pb := _make_btn(str(mp.name), Vector2(150, 28), func() -> void:
			sim.load_ms_preset(pid)
			_refresh_ms_hangar_modal()
			if dynamic_layer != null:
				dynamic_layer.queue_redraw(), 12, Color("132e46"), Color("5ce2ff"))
		pb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		pre_hb.add_child(pb)

	var body_hb := HBoxContainer.new()
	body_hb.add_theme_constant_override("separation", 14)
	body_hb.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root_vb.add_child(body_hb)

	# 좌측: 3x4 전용 MS/전투기 빌드 그리드 (12칸)
	var left_vb := VBoxContainer.new()
	left_vb.add_theme_constant_override("separation", 6)
	body_hb.add_child(left_vb)
	var glbl := Label.new()
	glbl.text = "3×4 기체 조립 그리드 (클릭: 설치 / 우클릭: 제거)"
	glbl.add_theme_font_size_override("font_size", 12)
	glbl.add_theme_color_override("font_color", Color("bfe8ff"))
	left_vb.add_child(glbl)

	var grid := GridContainer.new()
	grid.columns = ColonySimScript.MS_GRID_W
	grid.add_theme_constant_override("h_separation", 4)
	grid.add_theme_constant_override("v_separation", 4)
	left_vb.add_child(grid)
	_ms_grid_btns.clear()
	for gy in range(ColonySimScript.MS_GRID_H):
		for gx in range(ColonySimScript.MS_GRID_W):
			var cell_v := Vector2i(gx, gy)
			var cb := Button.new()
			cb.custom_minimum_size = Vector2(64, 64)
			cb.focus_mode = Control.FOCUS_NONE
			cb.expand_icon = true
			cb.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
			_apply_btn_style(cb, Color("0d1c2e"), Color("386080"), 8, 4, 4, 1)
			cb.pressed.connect(func() -> void:
				if _ms_selected_part == "__erase__":
					sim.clear_ms_part(cell_v)
				else:
					sim.set_ms_part(cell_v, _ms_selected_part)
				_refresh_ms_hangar_modal()
				if dynamic_layer != null:
					dynamic_layer.queue_redraw())
			cb.gui_input.connect(func(ev: InputEvent) -> void:
				if ev is InputEventMouseButton and (ev as InputEventMouseButton).pressed and (ev as InputEventMouseButton).button_index == MOUSE_BUTTON_RIGHT:
					sim.clear_ms_part(cell_v)
					_refresh_ms_hangar_modal()
					if dynamic_layer != null:
						dynamic_layer.queue_redraw())
			grid.add_child(cb)
			_ms_grid_btns[cell_v] = cb

	# 우측: 10종 모빌 슈트 전용 파츠 팔레트 + 스탯 + 카타펄트 발사 버튼
	var right_vb := VBoxContainer.new()
	right_vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right_vb.add_theme_constant_override("separation", 6)
	body_hb.add_child(right_vb)

	var plbl := Label.new()
	plbl.text = "모빌 슈트 · 소형 전투기 전용 파츠 (10종)"
	plbl.add_theme_font_size_override("font_size", 12)
	plbl.add_theme_color_override("font_color", Color("ffd878"))
	right_vb.add_child(plbl)

	var p_grid := GridContainer.new()
	p_grid.columns = 2
	p_grid.add_theme_constant_override("h_separation", 5)
	p_grid.add_theme_constant_override("v_separation", 4)
	right_vb.add_child(p_grid)
	_ms_part_btns.clear()
	for pk in ColonySimScript.MS_PARTS.keys():
		var psp: Dictionary = ColonySimScript.MS_PARTS[pk]
		var pb := Button.new()
		pb.text = str(psp.name)
		pb.icon = _make_ms_atlas_icon(int(psp.col), int(psp.row))
		pb.expand_icon = true
		pb.add_theme_constant_override("icon_max_width", 26)
		pb.custom_minimum_size = Vector2(152, 34)
		pb.focus_mode = Control.FOCUS_NONE
		pb.add_theme_font_size_override("font_size", 12)
		pb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var cap_k := str(pk)
		pb.pressed.connect(func() -> void:
			_ms_selected_part = cap_k
			_refresh_ms_hangar_modal())
		p_grid.add_child(pb)
		_ms_part_btns[cap_k] = pb

	var erase_btn := _make_btn("지우기 도구", Vector2(150, 28), func() -> void:
		_ms_selected_part = "__erase__"
		_refresh_ms_hangar_modal(), 12, Color("321620"), Color("d85a68"))
	erase_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	p_grid.add_child(erase_btn)
	_ms_part_btns["__erase__"] = erase_btn

	_ms_stats_label = Label.new()
	_ms_stats_label.add_theme_font_size_override("font_size", 12)
	_ms_stats_label.add_theme_color_override("font_color", Color("dceefa"))
	right_vb.add_child(_ms_stats_label)

	_ms_infra_label = Label.new()
	_ms_infra_label.add_theme_font_size_override("font_size", 11)
	_ms_infra_label.add_theme_color_override("font_color", Color("8ef8be"))
	right_vb.add_child(_ms_infra_label)

	var act_hb := HBoxContainer.new()
	act_hb.add_theme_constant_override("separation", 6)
	right_vb.add_child(act_hb)
	_ms_launch_btn = _make_btn("▲ -100m → 0m 카타펄트 수직 사출 출격!", Vector2(220, 36), func() -> void:
		_ms_modal.visible = false
		trigger_ms_catapult_launch(), 13, Color("14485c"), Color("72f8ff"))
	_ms_launch_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	act_hb.add_child(_ms_launch_btn)
	act_hb.add_child(_make_btn("-100m 도크 보기", Vector2(110, 36), func() -> void:
		_ms_modal.visible = false
		switch_floor(ColonySimScript.MIN_FLOOR), 12, Color("2e1d26"), Color("ff7a52")))

func _open_ms_hangar_modal() -> void:
	if _ms_modal == null:
		return
	_set_open_drawer("")
	if _preset_modal != null:
		_preset_modal.visible = false
	_refresh_ms_hangar_modal()
	_ms_modal.visible = true

func _refresh_ms_hangar_modal() -> void:
	if sim == null or _ms_grid_btns.is_empty():
		return
	for c_v in _ms_grid_btns.keys():
		var c: Vector2i = c_v
		var btn: Button = _ms_grid_btns[c]
		if sim.ms_blueprint_grid.has(c):
			var pk := str(sim.ms_blueprint_grid[c])
			var psp: Dictionary = ColonySimScript.MS_PARTS.get(pk, {})
			btn.icon = _make_ms_atlas_icon(int(psp.get("col", 0)), int(psp.get("row", 4)))
			btn.text = ""
			_apply_btn_style(btn, Color("143248"), Color("6ef2ff"), 8, 4, 4, 2)
		else:
			btn.icon = null
			btn.text = "+"
			_apply_btn_style(btn, Color("0b1724"), Color("264258"), 8, 4, 4, 1)

	for pk in _ms_part_btns.keys():
		var pb: Button = _ms_part_btns[pk]
		var sel := (str(pk) == _ms_selected_part)
		var bg := Color("1a4a62") if sel else (Color("321620") if pk == "__erase__" else Color("102234"))
		var bd := Color("7ef8ff") if sel else (Color("c85a68") if pk == "__erase__" else Color("345470"))
		_apply_btn_style(pb, bg, bd, 7, 6, 4, 2 if sel else 1)

	var st := sim.get_ms_blueprint_stats()
	var infra := sim.has_catapult_infrastructure()
	if _ms_stats_label != null:
		_ms_stats_label.text = "%s · 파츠 %d/12 · HP %.0f · 실드 %.0f · 화력 %.0f · 속도 %.0f%s" % [
			sim.ms_blueprint_name,
			int(st.part_count),
			float(st.hp),
			float(st.shield),
			float(st.damage),
			float(st.speed),
			"" if bool(st.has_core) else " [코어 콕핏 필수!]",
		]
	if _ms_infra_label != null:
		_ms_infra_label.text = "카타펄트: 0m 도어 %s · 지하 선로 %d구간 · %dm 3×4 도크 %s · 출격 중 %d기" % [
			"OK" if bool(infra.has_door) else "미설치",
			int(infra.rail_count),
			int(infra.bay_depth_m),
			"OK" if bool(infra.has_bay) else "미설치",
			sim.active_sorties.size(),
		]
	if _ms_launch_btn != null:
		_ms_launch_btn.disabled = not (bool(st.valid) and bool(infra.ready))

func trigger_ms_catapult_launch(preset_override: String = "") -> Dictionary:
	if sim == null:
		return {"ok": false}
	var res := sim.launch_mobile_suit(preset_override)
	if bool(res.get("ok", false)):
		var infra := sim.has_catapult_infrastructure()
		_show_toast("▲ 카타펄트 출격! %s · %dm → 0m 도어 개방 수직 사출!" % [sim.ms_blueprint_name, int(infra.get("bay_depth_m", -100))])
		if dynamic_layer != null:
			dynamic_layer.queue_redraw()
	else:
		var reason := str(res.get("reason", ""))
		if reason == "missing_catapult":
			_show_toast("카타펄트 출격 불가: 0m 출격 도어·지하 선로·-100m 3×4 도크 필요")
		else:
			_show_toast("3×4 기체에 필수 코어 콕핏을 포함해 2개 이상 파츠를 장착하세요")
	return res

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
	if _header_panel == null:
		return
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

	_left_quick_panel.size = Vector2(184.0, 306.0)
	_left_quick_panel.position = Vector2(10.0, header_h + 48.0 if portrait else header_h + 12.0)

	_right_rail_panel.size = Vector2(56.0, 158.0)
	_right_rail_panel.position = Vector2(vp.x - 66.0, header_h + 48.0 if portrait else header_h + 12.0)

	_view_mode_popup.size = Vector2(146.0, 214.0)
	_view_mode_popup.position = Vector2(_right_rail_panel.position.x - 154.0, _right_rail_panel.position.y)

	var dock_w := minf(vp.x - 16.0, 700.0 if portrait else 960.0)
	var dock_h := 204.0
	_bottom_dock_panel.size = Vector2(dock_w, dock_h)
	_bottom_dock_panel.position = Vector2((vp.x - dock_w) * 0.5, vp.y - dock_h - 8.0)

	# BuildMode와 동일: 좌측 하단 '구조' 탭 바로 위 플로팅 선택 파트 창
	if _reinstall_panel != null:
		var card_w := minf(dock_w, 340.0)
		var card_h := 64.0
		_reinstall_panel.size = Vector2(card_w, card_h)
		_reinstall_panel.position = Vector2(_bottom_dock_panel.position.x, _bottom_dock_panel.position.y - card_h - 6.0)

	_settings_drawer.size = Vector2(226.0, 196.0)
	_settings_drawer.position = Vector2(vp.x - 236.0, header_h + 8.0)

	_hazard_drawer.size = Vector2(332.0, 198.0)
	_hazard_drawer.position = Vector2(_left_quick_panel.position.x + 190.0, header_h + 84.0)

	var mod_w := minf(vp.x - 32.0, 560.0)
	var mod_h := minf(vp.y - 96.0, 470.0)
	_preset_modal.size = Vector2(mod_w, mod_h)
	_preset_modal.position = Vector2((vp.x - mod_w) * 0.5, (vp.y - mod_h) * 0.5)

	if _ms_modal != null:
		var ms_w := minf(vp.x - 28.0, 660.0)
		var ms_h := minf(vp.y - 84.0, 440.0)
		_ms_modal.size = Vector2(ms_w, ms_h)
		_ms_modal.position = Vector2((vp.x - ms_w) * 0.5, (vp.y - ms_h) * 0.5)

	var toast_w := minf(vp.x - 40.0, 460.0)
	_status_toast_panel.size = Vector2(toast_w, 34.0)
	var toast_y := (vp.y - 148.0) if is_surface_combat_active() else ((_reinstall_panel.position.y - 42.0) if (_reinstall_panel != null and _reinstall_panel.visible) else (_bottom_dock_panel.position.y - 42.0))
	_status_toast_panel.position = Vector2((vp.x - toast_w) * 0.5, toast_y)
