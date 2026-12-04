extends Node2D
class_name OniRenderer

# 원작 ONI 12-셰이더 GPU 이펙트 렌더링 파이프라인 1:1 복원:
#   Layer -1 (_sky_sprite): oni_space_sky.gdshader (Klei/Stars 3층 패럴랙스 + Klei/NorthernLights 오로라)
#   Layer  0 (self + _backwall_sprite): 바이옴 천연 배경벽 + oni_backwall_array.gdshader (석고보드·열교환판 다이아 격자)
#   Layer  1 (_gas_sprite, 온도모드 시 z=3): oni_gas_volume.gdshader (Klei/GasTest gasSteam01+skullgas + GridCompositor)
#   Layer  1 (_liquid_sprite): oni_water_surface.gdshader (Klei/Liquid Water 89상수·커스틱·2층 기포·노멀굴절·마그마)
#   Layer  2 (_terrain_fg_node + _tile_sheen_sprite): 심리스 암반·오토타일 + oni_tile_surface.gdshader (광택·과열·영하서리)
#   Layer  3 (_biome_fx_sprite): oni_biome_fx.gdshader (3층 방사선안개·비등기포·3층 불씨·3층 서리)
#   Layer  4 (_fg_node): 접촉 그림자 + 원작 KAnim 건물/로켓/간헐천/스위피/생물/대원
#   Layer  5 (_fx_add_node): oni_bloomed_particles.gdshader (2x 가산 블룸 파티클·래드볼트·light_cone·smoke_trail·sparkle)
#   Layer  6 (_light_sprite): oni_light_compositor.gdshader (동적 라이트맵 + FogOfWar, blend_mul)
#   Layer  7 (_bloom_sprite): oni_bloom_lights.gdshader (5탭 가우시안 블룸 + luma^3 3층 동굴 먼지 + lightrays, blend_add)
#   Layer  8 (_overlay_fx_sprite + _area_vis_sprite): oni_overlay_fx.gdshader + oni_area_visualizer.gdshader (배치·AoE·발사경로)
#   Layer  9 (_conduit_fg_node): 선명한 배관(P)·전력(E)·자동화(L)·방(M)·채굴/건설/선택/상태 배지 UI

var world: OniWorld
var overlay_mode := "normal" # normal, gas, temp, pipe, power, room, germ, logic, decor, rad
var hover_cell := Vector2i(-1, -1)
var selected_cell := Vector2i(-1, -1)
var drag_active := false
var drag_start := Vector2i.ZERO
var drag_end := Vector2i.ZERO
var active_tool := "select"
var camera_world_pos := Vector2(768.0, 496.0)

var _anim_time := 0.0
var _gpu_accum := 0.0
var _fx_particles: Array[Dictionary] = []

var _sky_tex: ImageTexture
var _sky_mat: ShaderMaterial
var _sky_sprite: Sprite2D

var _backwall_img: Image
var _backwall_tex: ImageTexture
var _backwall_mat: ShaderMaterial
var _backwall_sprite: Sprite2D

var _gas_img: Image
var _gas_tex: ImageTexture
var _gas_danger_img: Image
var _gas_danger_tex: ImageTexture
var _gas_mat: ShaderMaterial
var _gas_sprite: Sprite2D

var _liquid_img: Image
var _liquid_tex: ImageTexture
var _liquid_meta_img: Image
var _liquid_meta_tex: ImageTexture
var _liquid_mat: ShaderMaterial
var _liquid_sprite: Sprite2D

var _tile_sheen_img: Image
var _tile_sheen_tex: ImageTexture
var _tile_sheen_mat: ShaderMaterial
var _tile_sheen_sprite: Sprite2D

var _dig_dmg_img: Image
var _dig_dmg_tex: ImageTexture
var _dig_dmg_mat: ShaderMaterial
var _dig_dmg_sprite: Sprite2D

var _biome_fx_img: Image
var _biome_fx_tex: ImageTexture
var _biome_fx_mat: ShaderMaterial
var _biome_fx_sprite: Sprite2D

var _fx_add_mat: ShaderMaterial
var _fx_add_node: Node2D

var _light_img: Image
var _light_tex: ImageTexture
var _light_mat: ShaderMaterial
var _light_sprite: Sprite2D

var _bloom_img: Image
var _bloom_tex: ImageTexture
var _bloom_mat: ShaderMaterial
var _bloom_sprite: Sprite2D

var _overlay_fx_img: Image
var _overlay_fx_tex: ImageTexture
var _overlay_fx_mat: ShaderMaterial
var _overlay_fx_sprite: Sprite2D

var _area_vis_img: Image
var _area_vis_tex: ImageTexture
var _area_vis_mat: ShaderMaterial
var _area_vis_sprite: Sprite2D

var _conduit_flow_img: Image
var _conduit_flow_tex: ImageTexture
var _conduit_flow_mat: ShaderMaterial
var _conduit_flow_sprite: Sprite2D

var _vitality_img: Image
var _vitality_tex: ImageTexture
var _vitality_mat: ShaderMaterial
var _vitality_sprite: Sprite2D

var _impactor_img: Image
var _impactor_tex: ImageTexture
var _impactor_mat: ShaderMaterial
var _impactor_sprite: Sprite2D

var _laser_nuclear_img: Image
var _laser_nuclear_tex: ImageTexture
var _laser_nuclear_mat: ShaderMaterial
var _laser_nuclear_sprite: Sprite2D

var _holo_bridge_img: Image
var _holo_bridge_tex: ImageTexture
var _holo_bridge_mat: ShaderMaterial
var _holo_bridge_sprite: Sprite2D

var _thermal_station_img: Image
var _thermal_station_tex: ImageTexture
var _thermal_station_mat: ShaderMaterial
var _thermal_station_sprite: Sprite2D

var _portal_tuneup_img: Image
var _portal_tuneup_tex: ImageTexture
var _portal_tuneup_mat: ShaderMaterial
var _portal_tuneup_sprite: Sprite2D

var _reactor_hep_img: Image
var _reactor_hep_tex: ImageTexture
var _reactor_hep_mat: ShaderMaterial
var _reactor_hep_sprite: Sprite2D

var _campfire_mercury_img: Image
var _campfire_mercury_tex: ImageTexture
var _campfire_mercury_mat: ShaderMaterial
var _campfire_mercury_sprite: Sprite2D

var _water_cubes_img: Image
var _water_cubes_tex: ImageTexture
var _water_cubes_mat: ShaderMaterial
var _water_cubes_sprite: Sprite2D

var _temp_blur_img: Image
var _temp_blur_tex: ImageTexture
var _temp_blur_mat: ShaderMaterial
var _temp_blur_sprite: Sprite2D

var _light2d_cones_img: Image
var _light2d_cones_tex: ImageTexture
var _light2d_cones_mat: ShaderMaterial
var _light2d_cones_sprite: Sprite2D

var _simdebug_lut8_img: Image
var _simdebug_lut8_tex: ImageTexture
var _simdebug_lut8_mat: ShaderMaterial
var _simdebug_lut8_sprite: Sprite2D

var _zone_bg_mat: ShaderMaterial
var _zone_bg_node: Node2D

var _geyser_fx_mat: ShaderMaterial
var _geyser_fx_node: Node2D

var _terrain_fg_node: Node2D
var _fg_node: Node2D
var _conduit_fg_node: Node2D
var _cavity_dist: PackedByteArray = PackedByteArray()

func _ready() -> void:
	OniMedia.ensure_loaded()
	_setup_render_layers()

func _load_shader_mat(path: String) -> ShaderMaterial:
	if ResourceLoader.exists(path):
		var sh: Variant = load(path)
		if sh is Shader:
			var sm := ShaderMaterial.new()
			sm.shader = sh
			return sm
	return null

func get_active_shader_materials() -> Dictionary:
	return {
		"space_sky": _sky_mat,
		"backwall_array": _backwall_mat,
		"gas_volume": _gas_mat,
		"water_surface": _liquid_mat,
		"tile_surface": _tile_sheen_mat,
		"dig_damage": _dig_dmg_mat,
		"biome_fx": _biome_fx_mat,
		"bloomed_particles": _fx_add_mat,
		"light_compositor": _light_mat,
		"bloom_lights": _bloom_mat,
		"overlay_fx": _overlay_fx_mat,
		"area_visualizer": _area_vis_mat,
		"conduit_flow": _conduit_flow_mat,
		"vitality_aura": _vitality_mat,
		"impactor_fx": _impactor_mat,
		"laser_nuclear_fx": _laser_nuclear_mat,
		"holo_bridge_fx": _holo_bridge_mat,
		"thermal_station_fx": _thermal_station_mat,
		"portal_tuneup_fx": _portal_tuneup_mat,
		"reactor_hep_fx": _reactor_hep_mat,
		"campfire_mercury_fx": _campfire_mercury_mat,
		"water_cubes_molten": _water_cubes_mat,
		"temp_blur_postfx": _temp_blur_mat,
		"light2d_cones": _light2d_cones_mat,
		"simdebug_lut8": _simdebug_lut8_mat,
		"zone_bg_parallax": _zone_bg_mat,
		"geyser_eruption_fx": _geyser_fx_mat,
	}

func _setup_render_layers() -> void:
	var ts_f := float(OniWorld.TILE_SIZE)
	var total_w := float(OniWorld.WIDTH) * ts_f

	# Layer -1: Klei/Stars + Klei/NorthernLights 심우주 하늘 & 오로라 커튼 (우주 상공 + 상위 4행)
	var sky_img := Image.create_empty(1, 1, false, Image.FORMAT_RGBA8)
	sky_img.fill(Color.WHITE)
	_sky_tex = ImageTexture.create_from_image(sky_img)
	_sky_sprite = Sprite2D.new()
	_sky_sprite.centered = false
	_sky_sprite.position = Vector2(-480.0, -520.0)
	_sky_sprite.scale = Vector2(total_w + 960.0, 520.0 + ts_f * 4.5)
	_sky_sprite.texture = _sky_tex
	_sky_sprite.z_index = -1
	_sky_mat = _load_shader_mat("res://shaders/oni_space_sky.gdshader")
	if _sky_mat != null:
		_sky_mat.set_shader_parameter("stars_night_tex", OniMedia.get_shader_texture("stars_night"))
		_sky_mat.set_shader_parameter("stars_travel_tex", OniMedia.get_shader_texture("stars_travel"))
		_sky_mat.set_shader_parameter("aurora_0_tex", OniMedia.get_shader_texture("aurora_0"))
		_sky_mat.set_shader_parameter("aurora_1_tex", OniMedia.get_shader_texture("aurora_1"))
		_sky_sprite.material = _sky_mat
	add_child(_sky_sprite)

	# Layer 0b: Klei/BackWallArray 석고보드(진공 기밀) & 열교환판(3x3 고전도 다이아 격자) GPU 배경벽
	_backwall_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_backwall_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_backwall_tex = ImageTexture.create_from_image(_backwall_img)
	_backwall_sprite = Sprite2D.new()
	_backwall_sprite.centered = false
	_backwall_sprite.position = Vector2.ZERO
	_backwall_sprite.scale = Vector2(ts_f, ts_f)
	_backwall_sprite.texture = _backwall_tex
	_backwall_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	_backwall_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_backwall_sprite.z_index = 0
	_backwall_mat = _load_shader_mat("res://shaders/oni_backwall_array.gdshader")
	if _backwall_mat != null:
		_backwall_mat.set_shader_parameter("normal_noise_tex", OniMedia.get_shader_texture("normal_noise"))
		_backwall_sprite.material = _backwall_mat
	add_child(_backwall_sprite)

	# Layer 1a: Klei/GasTest + Flow + GridCompositor GPU 기체 볼륨 / 열화상 셰이더
	_gas_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_gas_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_gas_tex = ImageTexture.create_from_image(_gas_img)
	_gas_danger_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_gas_danger_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_gas_danger_tex = ImageTexture.create_from_image(_gas_danger_img)
	_gas_sprite = Sprite2D.new()
	_gas_sprite.centered = false
	_gas_sprite.position = Vector2.ZERO
	_gas_sprite.scale = Vector2(ts_f, ts_f)
	_gas_sprite.texture = _gas_tex
	_gas_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_gas_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_gas_sprite.z_index = 1
	_gas_mat = _load_shader_mat("res://shaders/oni_gas_volume.gdshader")
	if _gas_mat != null:
		_gas_mat.set_shader_parameter("gas_detail_tex", OniMedia.get_shader_texture("gas_detail"))
		_gas_mat.set_shader_parameter("bad_gas_tex", OniMedia.get_shader_texture("bad_gas"))
		_gas_mat.set_shader_parameter("danger_tex", _gas_danger_tex)
		_gas_sprite.material = _gas_mat
	add_child(_gas_sprite)

	# Layer 1b: Klei/Liquid + Bubbles GPU 다중 액체 볼륨 (암반 경계 뒤 z=1 -> 암반 잉크 외곽선과 완벽 결합)
	_liquid_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_liquid_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_liquid_tex = ImageTexture.create_from_image(_liquid_img)
	_liquid_meta_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_liquid_meta_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_liquid_meta_tex = ImageTexture.create_from_image(_liquid_meta_img)
	_liquid_sprite = Sprite2D.new()
	_liquid_sprite.centered = false
	_liquid_sprite.position = Vector2.ZERO
	_liquid_sprite.scale = Vector2(ts_f, ts_f)
	_liquid_sprite.texture = _liquid_tex
	_liquid_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	_liquid_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_liquid_sprite.z_index = 1
	_liquid_mat = _load_shader_mat("res://shaders/oni_water_surface.gdshader")
	if _liquid_mat != null:
		_liquid_mat.set_shader_parameter("liquid_meta_tex", _liquid_meta_tex)
		_liquid_mat.set_shader_parameter("liquid_bubbles_tex", OniMedia.get_shader_texture("liquid_bubbles"))
		_liquid_mat.set_shader_parameter("normal_noise_tex", OniMedia.get_shader_texture("normal_noise"))
		_liquid_sprite.material = _liquid_mat
	add_child(_liquid_sprite)

	# Layer 2a: 고체 심리스 암반 + 동굴 잉크 크러스트·AO + Klei 16상태 오토타일 바닥
	_terrain_fg_node = Node2D.new()
	_terrain_fg_node.z_index = 2
	_terrain_fg_node.draw.connect(_draw_terrain_foreground)
	add_child(_terrain_fg_node)

	# Layer 2b: Klei/BatchedAnimationShine 금속 광석·금속/유리 타일 광택 & 초고온 발광 림 (blend_add)
	_tile_sheen_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_tile_sheen_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_tile_sheen_tex = ImageTexture.create_from_image(_tile_sheen_img)
	_tile_sheen_sprite = Sprite2D.new()
	_tile_sheen_sprite.centered = false
	_tile_sheen_sprite.position = Vector2.ZERO
	_tile_sheen_sprite.scale = Vector2(ts_f, ts_f)
	_tile_sheen_sprite.texture = _tile_sheen_tex
	_tile_sheen_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_tile_sheen_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_tile_sheen_sprite.z_index = 2
	_tile_sheen_mat = _load_shader_mat("res://shaders/oni_tile_surface.gdshader")
	if _tile_sheen_mat != null:
		_tile_sheen_mat.set_shader_parameter("normal_noise_tex", OniMedia.get_shader_texture("normal_noise"))
		_tile_sheen_sprite.material = _tile_sheen_mat
	add_child(_tile_sheen_sprite)

	# Layer 2c: Klei/Substance + TiledBlock + _BuildingDamagedTex 채굴 균열·파손·낙하모래·일조림 GPU 패스
	_dig_dmg_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_dig_dmg_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_dig_dmg_tex = ImageTexture.create_from_image(_dig_dmg_img)
	_dig_dmg_sprite = Sprite2D.new()
	_dig_dmg_sprite.centered = false
	_dig_dmg_sprite.position = Vector2.ZERO
	_dig_dmg_sprite.scale = Vector2(ts_f, ts_f)
	_dig_dmg_sprite.texture = _dig_dmg_tex
	_dig_dmg_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	_dig_dmg_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_dig_dmg_sprite.z_index = 2
	_dig_dmg_mat = _load_shader_mat("res://shaders/oni_dig_damage.gdshader")
	if _dig_dmg_mat != null:
		_dig_dmg_mat.set_shader_parameter("normal_noise_tex", OniMedia.get_shader_texture("normal_noise"))
		_dig_dmg_sprite.material = _dig_dmg_mat
	add_child(_dig_dmg_sprite)

	# Layer 3: Klei/PostFX/LightBufferCompositor 3층 방사선안개 + 비등기포 + 3층 불씨 + 3층 서리
	_biome_fx_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_biome_fx_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_biome_fx_tex = ImageTexture.create_from_image(_biome_fx_img)
	_biome_fx_sprite = Sprite2D.new()
	_biome_fx_sprite.centered = false
	_biome_fx_sprite.position = Vector2.ZERO
	_biome_fx_sprite.scale = Vector2(ts_f, ts_f)
	_biome_fx_sprite.texture = _biome_fx_tex
	_biome_fx_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_biome_fx_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_biome_fx_sprite.z_index = 3
	_biome_fx_mat = _load_shader_mat("res://shaders/oni_biome_fx.gdshader")
	if _biome_fx_mat != null:
		_biome_fx_mat.set_shader_parameter("bubbles_tex", OniMedia.get_shader_texture("liquid_bubbles"))
		_biome_fx_mat.set_shader_parameter("gas_detail_tex", OniMedia.get_shader_texture("gas_detail"))
		_biome_fx_mat.set_shader_parameter("normal_noise_tex", OniMedia.get_shader_texture("normal_noise"))
		_biome_fx_sprite.material = _biome_fx_mat
	add_child(_biome_fx_sprite)

	# Layer 4: 전경 오브젝트 (건물·생물·대원·비발광 파티클)
	_fg_node = Node2D.new()
	_fg_node.z_index = 4
	_fg_node.draw.connect(_draw_foreground)
	add_child(_fg_node)

	# Layer 4b: Klei/BatchedAnimationHuman + LerpEffect 복제체 초생산성 오라·바이오발광·컨베이어 파동 패스
	_vitality_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_vitality_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_vitality_tex = ImageTexture.create_from_image(_vitality_img)
	_vitality_sprite = Sprite2D.new()
	_vitality_sprite.centered = false
	_vitality_sprite.position = Vector2.ZERO
	_vitality_sprite.scale = Vector2(ts_f, ts_f)
	_vitality_sprite.texture = _vitality_tex
	_vitality_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_vitality_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_vitality_sprite.z_index = 4
	_vitality_mat = _load_shader_mat("res://shaders/oni_vitality_aura.gdshader")
	if _vitality_mat != null:
		_vitality_mat.set_shader_parameter("sparkle_tex", OniMedia.get_shader_texture("sparkle_strip"))
		_vitality_sprite.material = _vitality_mat
	add_child(_vitality_sprite)

	# Layer 5: Klei/BloomedParticleShader 가산 이펙트 (light_cone, sparkle_strip, smoke_trail, falling_water, bubbles)
	_fx_add_node = Node2D.new()
	_fx_add_node.z_index = 5
	_fx_add_mat = _load_shader_mat("res://shaders/oni_bloomed_particles.gdshader")
	if _fx_add_mat != null:
		_fx_add_node.material = _fx_add_mat
	_fx_add_node.draw.connect(_draw_fx_add)
	add_child(_fx_add_node)

	# Layer 5b: Klei/DLC4/LargeImpactorCometShader + Visualizer 데몰리오 낙하·미사일 요격 충격파·태양등 조사광 패스
	_impactor_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_impactor_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_impactor_tex = ImageTexture.create_from_image(_impactor_img)
	_impactor_sprite = Sprite2D.new()
	_impactor_sprite.centered = false
	_impactor_sprite.position = Vector2.ZERO
	_impactor_sprite.scale = Vector2(ts_f, ts_f)
	_impactor_sprite.texture = _impactor_tex
	_impactor_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_impactor_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_impactor_sprite.z_index = 5
	_impactor_mat = _load_shader_mat("res://shaders/oni_impactor_fx.gdshader")
	if _impactor_mat != null:
		_impactor_mat.set_shader_parameter("demolior_rays_tex", OniMedia.get_shader_texture("demolior_rays"))
		_impactor_mat.set_shader_parameter("missile_sparkle_tex", OniMedia.get_shader_texture("missile_sparkle"))
		_impactor_sprite.material = _impactor_mat
	add_child(_impactor_sprite)

	# Layer 4c: Klei/TexturePage + Biome/Unlit Transparent 픽셀팩 RGB 네온·브리지 아크·기념비 다이아몬드 프리즘 패스
	_holo_bridge_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_holo_bridge_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_holo_bridge_tex = ImageTexture.create_from_image(_holo_bridge_img)
	_holo_bridge_sprite = Sprite2D.new()
	_holo_bridge_sprite.centered = false
	_holo_bridge_sprite.position = Vector2.ZERO
	_holo_bridge_sprite.scale = Vector2(ts_f, ts_f)
	_holo_bridge_sprite.texture = _holo_bridge_tex
	_holo_bridge_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_holo_bridge_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_holo_bridge_sprite.z_index = 4
	_holo_bridge_mat = _load_shader_mat("res://shaders/oni_holo_bridge_fx.gdshader")
	if _holo_bridge_mat != null:
		_holo_bridge_mat.set_shader_parameter("diamond_normal_tex", OniMedia.get_shader_texture("diamond_normal"))
		_holo_bridge_mat.set_shader_parameter("ceres_debris_tex", OniMedia.get_shader_texture("ceres_debris"))
		_holo_bridge_sprite.material = _holo_bridge_mat
	add_child(_holo_bridge_sprite)

	# Layer 5c: Klei/AnimationSimple + Sprite2DMask 로보마이너 레이저·우라늄 체렌코프·전도패널 플럭스 패스
	_laser_nuclear_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_laser_nuclear_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_laser_nuclear_tex = ImageTexture.create_from_image(_laser_nuclear_img)
	_laser_nuclear_sprite = Sprite2D.new()
	_laser_nuclear_sprite.centered = false
	_laser_nuclear_sprite.position = Vector2.ZERO
	_laser_nuclear_sprite.scale = Vector2(ts_f, ts_f)
	_laser_nuclear_sprite.texture = _laser_nuclear_tex
	_laser_nuclear_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_laser_nuclear_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_laser_nuclear_sprite.z_index = 5
	_laser_nuclear_mat = _load_shader_mat("res://shaders/oni_laser_nuclear_fx.gdshader")
	if _laser_nuclear_mat != null:
		_laser_nuclear_mat.set_shader_parameter("laser_beam_tex", OniMedia.get_shader_texture("laser_beam"))
		_laser_nuclear_mat.set_shader_parameter("nuclear_glow_tex", OniMedia.get_shader_texture("nuclear_glow"))
		_laser_nuclear_sprite.material = _laser_nuclear_mat
	add_child(_laser_nuclear_sprite)

	# Layer 4d: Wave 10 열조절 화염·제빙 냉결·복사/단열관·방역 미스트 패스
	_thermal_station_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_thermal_station_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_thermal_station_tex = ImageTexture.create_from_image(_thermal_station_img)
	_thermal_station_sprite = Sprite2D.new()
	_thermal_station_sprite.centered = false
	_thermal_station_sprite.position = Vector2.ZERO
	_thermal_station_sprite.scale = Vector2(ts_f, ts_f)
	_thermal_station_sprite.texture = _thermal_station_tex
	_thermal_station_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_thermal_station_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_thermal_station_sprite.z_index = 4
	_thermal_station_mat = _load_shader_mat("res://shaders/oni_thermal_station_fx.gdshader")
	if _thermal_station_mat != null:
		_thermal_station_mat.set_shader_parameter("burner_flame_tex", OniMedia.get_shader_texture("burner_flame"))
		_thermal_station_mat.set_shader_parameter("cryo_spark_tex", OniMedia.get_shader_texture("cryo_spark"))
		_thermal_station_sprite.material = _thermal_station_mat
	add_child(_thermal_station_sprite)

	# Layer 5d: Wave 10 인쇄기 차원소용돌이·엔지니어 튠업·온실 미세영양·전선/논리 브리지 패스
	_portal_tuneup_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_portal_tuneup_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_portal_tuneup_tex = ImageTexture.create_from_image(_portal_tuneup_img)
	_portal_tuneup_sprite = Sprite2D.new()
	_portal_tuneup_sprite.centered = false
	_portal_tuneup_sprite.position = Vector2.ZERO
	_portal_tuneup_sprite.scale = Vector2(ts_f, ts_f)
	_portal_tuneup_sprite.texture = _portal_tuneup_tex
	_portal_tuneup_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_portal_tuneup_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_portal_tuneup_sprite.z_index = 5
	_portal_tuneup_mat = _load_shader_mat("res://shaders/oni_portal_tuneup_fx.gdshader")
	if _portal_tuneup_mat != null:
		_portal_tuneup_mat.set_shader_parameter("portal_swirl_tex", OniMedia.get_shader_texture("portal_swirl"))
		_portal_tuneup_mat.set_shader_parameter("tuneup_spark_tex", OniMedia.get_shader_texture("tuneup_spark"))
		_portal_tuneup_sprite.material = _portal_tuneup_mat
	add_child(_portal_tuneup_sprite)

	# Layer 5e: Wave 11 바이오디젤·고체부스터 플룸·임무관제 빔·4kW변압·디멀티플렉서 패스
	_reactor_hep_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_reactor_hep_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_reactor_hep_tex = ImageTexture.create_from_image(_reactor_hep_img)
	_reactor_hep_sprite = Sprite2D.new()
	_reactor_hep_sprite.centered = false
	_reactor_hep_sprite.position = Vector2.ZERO
	_reactor_hep_sprite.scale = Vector2(ts_f, ts_f)
	_reactor_hep_sprite.texture = _reactor_hep_tex
	_reactor_hep_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_reactor_hep_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_reactor_hep_sprite.z_index = 5
	_reactor_hep_mat = _load_shader_mat("res://shaders/oni_reactor_hep_fx.gdshader")
	if _reactor_hep_mat != null:
		_reactor_hep_mat.set_shader_parameter("tear_vortex_tex", OniMedia.get_shader_texture("tear_vortex"))
		_reactor_hep_mat.set_shader_parameter("hep_projectile_tex", OniMedia.get_shader_texture("hep_projectile"))
		_reactor_hep_sprite.material = _reactor_hep_mat
	add_child(_reactor_hep_sprite)

	# Layer 4e: Wave 11 복사/단열 기체관·진료소/클리닉·브래큰왁스/직조/재수화·동물콘도 패스
	_campfire_mercury_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_campfire_mercury_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_campfire_mercury_tex = ImageTexture.create_from_image(_campfire_mercury_img)
	_campfire_mercury_sprite = Sprite2D.new()
	_campfire_mercury_sprite.centered = false
	_campfire_mercury_sprite.position = Vector2.ZERO
	_campfire_mercury_sprite.scale = Vector2(ts_f, ts_f)
	_campfire_mercury_sprite.texture = _campfire_mercury_tex
	_campfire_mercury_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_campfire_mercury_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_campfire_mercury_sprite.z_index = 4
	_campfire_mercury_mat = _load_shader_mat("res://shaders/oni_campfire_mercury_fx.gdshader")
	if _campfire_mercury_mat != null:
		_campfire_mercury_mat.set_shader_parameter("campfire_ember_tex", OniMedia.get_shader_texture("campfire_ember"))
		_campfire_mercury_mat.set_shader_parameter("sublim_bubble_tex", OniMedia.get_shader_texture("sublim_bubble"))
		_campfire_mercury_sprite.material = _campfire_mercury_mat
	add_child(_campfire_mercury_sprite)

	# Layer 4f: [morluto/rea] WaterCubes(_MoltenMetalColor/_CursorWorldPosition) + SimDLL::UpdateLiquidPropertyTexture(0.45) + WorldDamage.leakEffect
	_water_cubes_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_water_cubes_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_water_cubes_tex = ImageTexture.create_from_image(_water_cubes_img)
	_water_cubes_sprite = Sprite2D.new()
	_water_cubes_sprite.centered = false
	_water_cubes_sprite.position = Vector2.ZERO
	_water_cubes_sprite.scale = Vector2(ts_f, ts_f)
	_water_cubes_sprite.texture = _water_cubes_tex
	_water_cubes_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_water_cubes_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_water_cubes_sprite.z_index = 4
	_water_cubes_mat = _load_shader_mat("res://shaders/oni_water_cubes_molten.gdshader")
	if _water_cubes_mat != null:
		_water_cubes_mat.set_shader_parameter("ember_tex", OniMedia.get_shader_texture("campfire_ember"))
		_water_cubes_mat.set_shader_parameter("bubble_tex", OniMedia.get_shader_texture("sublim_bubble"))
		_water_cubes_mat.set_shader_parameter("grid_size", Vector2(float(OniWorld.WIDTH), float(OniWorld.HEIGHT)))
		_water_cubes_mat.set_shader_parameter("meniscus_offset", OniElements.get_simdll_const("liquid_prop_meniscus", 0.45))
		_water_cubes_mat.set_shader_parameter("forced_alpha", OniElements.get_rea_managed_const("falling_water_forced_alpha", 0.749))
		_water_cubes_sprite.material = _water_cubes_mat
	add_child(_water_cubes_sprite)

	# Layer 5f: [morluto/rea] Klei/PostFX/Blur(_BlurredTemperature 5-tap) + _RadHaze(Linger=4) + 6초 과부하 아크 스파크
	_temp_blur_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_temp_blur_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_temp_blur_tex = ImageTexture.create_from_image(_temp_blur_img)
	_temp_blur_sprite = Sprite2D.new()
	_temp_blur_sprite.centered = false
	_temp_blur_sprite.position = Vector2.ZERO
	_temp_blur_sprite.scale = Vector2(ts_f, ts_f)
	_temp_blur_sprite.texture = _temp_blur_tex
	_temp_blur_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_temp_blur_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_temp_blur_sprite.z_index = 5
	_temp_blur_mat = _load_shader_mat("res://shaders/oni_temp_blur_postfx.gdshader")
	if _temp_blur_mat != null:
		_temp_blur_mat.set_shader_parameter("noise_tex", OniMedia.get_shader_texture("normal_noise"))
		_temp_blur_mat.set_shader_parameter("grid_size", Vector2(float(OniWorld.WIDTH), float(OniWorld.HEIGHT)))
		_temp_blur_sprite.material = _temp_blur_mat
	add_child(_temp_blur_sprite)

	# Layer 5g: [morluto/rea Wave2] Light2D(Falloff=0.5) + NuclearReactor(2400/4800rad) + HEPcollideFX + Bionic 충전링
	_light2d_cones_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_light2d_cones_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_light2d_cones_tex = ImageTexture.create_from_image(_light2d_cones_img)
	_light2d_cones_sprite = Sprite2D.new()
	_light2d_cones_sprite.centered = false
	_light2d_cones_sprite.position = Vector2.ZERO
	_light2d_cones_sprite.scale = Vector2(ts_f, ts_f)
	_light2d_cones_sprite.texture = _light2d_cones_tex
	_light2d_cones_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_light2d_cones_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_light2d_cones_sprite.z_index = 5
	_light2d_cones_mat = _load_shader_mat("res://shaders/oni_light2d_cones.gdshader")
	if _light2d_cones_mat != null:
		_light2d_cones_mat.set_shader_parameter("light_cone_tex", OniMedia.get_shader_texture("light_cone"))
		_light2d_cones_mat.set_shader_parameter("sparkle_tex", OniMedia.get_shader_texture("sparkle_strip"))
		_light2d_cones_mat.set_shader_parameter("grid_size", Vector2(float(OniWorld.WIDTH), float(OniWorld.HEIGHT)))
		_light2d_cones_mat.set_shader_parameter("falloff_rate", OniElements.get_rea_managed_const("light_default_falloff_rate", 0.5))
		_light2d_cones_sprite.material = _light2d_cones_mat
	add_child(_light2d_cones_sprite)

	# Layer 8d: [morluto/rea Wave2] SimDebugView 8-Stop GPU LUT(_Color0..7) + BuildingToBuildingHeatExchange(0.005)
	_simdebug_lut8_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_simdebug_lut8_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_simdebug_lut8_tex = ImageTexture.create_from_image(_simdebug_lut8_img)
	_simdebug_lut8_sprite = Sprite2D.new()
	_simdebug_lut8_sprite.centered = false
	_simdebug_lut8_sprite.position = Vector2.ZERO
	_simdebug_lut8_sprite.scale = Vector2(ts_f, ts_f)
	_simdebug_lut8_sprite.texture = _simdebug_lut8_tex
	_simdebug_lut8_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_simdebug_lut8_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_simdebug_lut8_sprite.z_index = 8
	_simdebug_lut8_mat = _load_shader_mat("res://shaders/oni_simdebug_lut8.gdshader")
	if _simdebug_lut8_mat != null:
		_simdebug_lut8_mat.set_shader_parameter("grid_size", Vector2(float(OniWorld.WIDTH), float(OniWorld.HEIGHT)))
		_simdebug_lut8_sprite.material = _simdebug_lut8_mat
	add_child(_simdebug_lut8_sprite)

	# Layer 0a: [morluto/rea Wave3] SubworldZoneRenderData (_WorldZoneTex) 보로노이 바이옴 시차 암반 배경 셰이더
	_zone_bg_node = Node2D.new()
	_zone_bg_node.z_index = 0
	_zone_bg_mat = _load_shader_mat("res://shaders/oni_zone_bg_parallax.gdshader")
	if _zone_bg_mat != null:
		_zone_bg_node.material = _zone_bg_mat
	_zone_bg_node.draw.connect(_draw_zone_bg_parallax)
	add_child(_zone_bg_node)

	# Layer 4b: [morluto/rea Wave3] GeyserConfigurator 27종 간헐천·화산·유정 분출 플룸 GPU 셰이더
	_geyser_fx_node = Node2D.new()
	_geyser_fx_node.z_index = 4
	_geyser_fx_mat = _load_shader_mat("res://shaders/oni_geyser_eruption_fx.gdshader")
	if _geyser_fx_mat != null:
		_geyser_fx_node.material = _geyser_fx_mat
	_geyser_fx_node.draw.connect(_draw_geyser_eruption_fx)
	add_child(_geyser_fx_node)

	# Layer 6: GPU 실시간 2D 라이트맵 + FogOfWar 합성 (blend_mul)
	_light_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_light_img.fill(Color(1, 1, 1, 1))
	_light_tex = ImageTexture.create_from_image(_light_img)
	_light_sprite = Sprite2D.new()
	_light_sprite.centered = false
	_light_sprite.position = Vector2.ZERO
	_light_sprite.scale = Vector2(ts_f, ts_f)
	_light_sprite.texture = _light_tex
	_light_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_light_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_light_sprite.z_index = 6
	_light_mat = _load_shader_mat("res://shaders/oni_light_compositor.gdshader")
	if _light_mat != null:
		_light_sprite.material = _light_mat
	add_child(_light_sprite)

	# Layer 7: Klei/PostFX/Blur 5탭 가우시안 블룸 + luma^3 3층 동굴 먼지 + lightrays (blend_add)
	_bloom_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_bloom_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_bloom_tex = ImageTexture.create_from_image(_bloom_img)
	_bloom_sprite = Sprite2D.new()
	_bloom_sprite.centered = false
	_bloom_sprite.position = Vector2.ZERO
	_bloom_sprite.scale = Vector2(ts_f, ts_f)
	_bloom_sprite.texture = _bloom_tex
	_bloom_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_bloom_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_bloom_sprite.z_index = 7
	_bloom_mat = _load_shader_mat("res://shaders/oni_bloom_lights.gdshader")
	if _bloom_mat != null:
		_bloom_mat.set_shader_parameter("light_buf_tex", _light_tex)
		_bloom_mat.set_shader_parameter("light_rays_tex", OniMedia.get_shader_texture("light_rays"))
		_bloom_sprite.material = _bloom_mat
	add_child(_bloom_sprite)

	# Layer 8: Klei/Stipple(세균) + ScannerNetwork/SkyVisibility(해칭) + 방사선 체렌코프 GPU 오버레이
	_overlay_fx_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_overlay_fx_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_overlay_fx_tex = ImageTexture.create_from_image(_overlay_fx_img)
	_overlay_fx_sprite = Sprite2D.new()
	_overlay_fx_sprite.centered = false
	_overlay_fx_sprite.position = Vector2.ZERO
	_overlay_fx_sprite.scale = Vector2(ts_f, ts_f)
	_overlay_fx_sprite.texture = _overlay_fx_tex
	_overlay_fx_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR
	_overlay_fx_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_overlay_fx_sprite.z_index = 8
	_overlay_fx_mat = _load_shader_mat("res://shaders/oni_overlay_fx.gdshader")
	if _overlay_fx_mat != null:
		_overlay_fx_mat.set_shader_parameter("stipple_tex", OniMedia.get_shader_texture("bad_gas"))
		_overlay_fx_mat.set_shader_parameter("detail_tex", OniMedia.get_shader_texture("gas_detail"))
		_overlay_fx_sprite.material = _overlay_fx_mat
	add_child(_overlay_fx_sprite)

	# Layer 8b: Klei/Area Visualizer + BuildingCell + RocketLaunchCondition GPU 영역·배치·발사경로 표시기
	_area_vis_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_area_vis_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_area_vis_tex = ImageTexture.create_from_image(_area_vis_img)
	_area_vis_sprite = Sprite2D.new()
	_area_vis_sprite.centered = false
	_area_vis_sprite.position = Vector2.ZERO
	_area_vis_sprite.scale = Vector2(ts_f, ts_f)
	_area_vis_sprite.texture = _area_vis_tex
	_area_vis_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	_area_vis_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_area_vis_sprite.z_index = 8
	_area_vis_mat = _load_shader_mat("res://shaders/oni_area_visualizer.gdshader")
	if _area_vis_mat != null:
		_area_vis_sprite.material = _area_vis_mat
	add_child(_area_vis_sprite)

	# Layer 8c: Klei/ConduitBall + SimDebugViewCompositor 배관·전력·자동화 방향성 에너지 파동 패스
	_conduit_flow_img = Image.create_empty(OniWorld.WIDTH, OniWorld.HEIGHT, false, Image.FORMAT_RGBA8)
	_conduit_flow_img.fill(Color(0.0, 0.0, 0.0, 0.0))
	_conduit_flow_tex = ImageTexture.create_from_image(_conduit_flow_img)
	_conduit_flow_sprite = Sprite2D.new()
	_conduit_flow_sprite.centered = false
	_conduit_flow_sprite.position = Vector2.ZERO
	_conduit_flow_sprite.scale = Vector2(ts_f, ts_f)
	_conduit_flow_sprite.texture = _conduit_flow_tex
	_conduit_flow_sprite.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	_conduit_flow_sprite.texture_repeat = CanvasItem.TEXTURE_REPEAT_DISABLED
	_conduit_flow_sprite.z_index = 8
	_conduit_flow_mat = _load_shader_mat("res://shaders/oni_conduit_flow.gdshader")
	if _conduit_flow_mat != null:
		_conduit_flow_sprite.material = _conduit_flow_mat
	add_child(_conduit_flow_sprite)

	# Layer 9: 배관(P)·전력(E)·자동화(L)·방(M) 오버레이 + 채굴/건설/선택/상태 배지 UI
	_conduit_fg_node = Node2D.new()
	_conduit_fg_node.z_index = 9
	_conduit_fg_node.draw.connect(_draw_overlay_front)
	add_child(_conduit_fg_node)

func request_redraw() -> void:
	queue_redraw()
	if _zone_bg_node != null:
		_zone_bg_node.queue_redraw()
	if _geyser_fx_node != null:
		_geyser_fx_node.queue_redraw()
	if _terrain_fg_node != null:
		_terrain_fg_node.queue_redraw()
	if _fg_node != null:
		_fg_node.queue_redraw()
	if _fx_add_node != null:
		_fx_add_node.queue_redraw()
	if _conduit_fg_node != null:
		_conduit_fg_node.queue_redraw()

func tick_fx(delta: float) -> void:
	_anim_time += delta
	_gpu_accum += delta
	if _gpu_accum >= 0.08 or _cavity_dist.is_empty():
		_gpu_accum = 0.0
		_update_gpu_textures()

	var is_normal := overlay_mode == "normal"
	var solar_f := world.get_solar_factor() if world != null else 0.8
	var tod := fmod(world.sim_time, OniElements.CYCLE_SECONDS) / OniElements.CYCLE_SECONDS if world != null else 0.35
	var night_f := 1.0 if (world != null and world.is_night()) else clampf(1.0 - solar_f, 0.0, 1.0) * 0.45
	var rocket_tr := 1.0 if (world != null and world.rocket_state in ["LAUNCHING", "IN_SPACE", "LANDING"]) else 0.0

	if _sky_mat != null:
		_sky_mat.set_shader_parameter("time_sec", _anim_time)
		_sky_mat.set_shader_parameter("time_of_day", tod)
		_sky_mat.set_shader_parameter("solar_factor", solar_f)
		_sky_mat.set_shader_parameter("rocket_travel", rocket_tr)
		_sky_mat.set_shader_parameter("camera_world_pos", camera_world_pos)

	if _backwall_mat != null:
		var dim_bw := overlay_mode in ["gas", "pipe", "room", "germ", "logic", "decor", "power", "rad"]
		_backwall_mat.set_shader_parameter("time_sec", _anim_time)
		_backwall_mat.set_shader_parameter("camera_world_pos", camera_world_pos)
		_backwall_mat.set_shader_parameter("dim_factor", 0.55 if dim_bw else 1.0)

	if _gas_mat != null:
		_gas_mat.set_shader_parameter("time_sec", _anim_time)
		var m := 0
		if overlay_mode == "gas":
			m = 1
		elif overlay_mode == "temp":
			m = 2
		elif overlay_mode in ["pipe", "room", "germ", "logic", "decor", "power", "rad"]:
			m = 3
		_gas_mat.set_shader_parameter("mode", m)
		var cpos := Vector2(float(hover_cell.x) + 0.5, float(hover_cell.y) + 0.5) if (world != null and world.in_bounds(hover_cell.x, hover_cell.y)) else Vector2(24.0, 16.0)
		_gas_mat.set_shader_parameter("cursor_cell", cpos)
	if _gas_sprite != null:
		# 온도 오버레이는 암반 위(z=3), 나머지 모드는 암반 뒤(z=1)에 배치해 동굴 벽면 밖 번짐을 0%로 차단
		_gas_sprite.z_index = 3 if overlay_mode == "temp" else 1

	if _liquid_mat != null:
		_liquid_mat.set_shader_parameter("time_sec", _anim_time)
		var la := 0.38 if overlay_mode == "pipe" else (0.55 if overlay_mode in ["gas", "germ", "rad", "power", "logic", "room", "decor"] else 1.0)
		_liquid_mat.set_shader_parameter("overlay_alpha", la)

	if _tile_sheen_mat != null:
		_tile_sheen_mat.set_shader_parameter("time_sec", _anim_time)
		_tile_sheen_mat.set_shader_parameter("camera_world_pos", camera_world_pos)
		_tile_sheen_mat.set_shader_parameter("fx_opacity", 1.0 if is_normal else 0.15)

	if _light_mat != null:
		_light_mat.set_shader_parameter("overlay_bypass", 0.0 if is_normal else 0.88)
		_light_mat.set_shader_parameter("night_factor", night_f)

	if _biome_fx_mat != null:
		_biome_fx_mat.set_shader_parameter("time_sec", _anim_time)
		_biome_fx_mat.set_shader_parameter("camera_world_pos", camera_world_pos)
		_biome_fx_mat.set_shader_parameter("fx_opacity", 1.0 if is_normal else (0.45 if overlay_mode == "rad" else 0.12))

	if _bloom_mat != null:
		_bloom_mat.set_shader_parameter("time_sec", _anim_time)
		_bloom_mat.set_shader_parameter("overlay_fade", 1.0 if is_normal else 0.15)

	if _overlay_fx_mat != null:
		_overlay_fx_mat.set_shader_parameter("time_sec", _anim_time)
		var okind := 0
		if overlay_mode == "germ":
			okind = 1
		elif overlay_mode == "rad":
			okind = 2
		_overlay_fx_mat.set_shader_parameter("overlay_kind", okind)

	if _area_vis_mat != null:
		_area_vis_mat.set_shader_parameter("time_sec", _anim_time)

	if _dig_dmg_mat != null:
		_dig_dmg_mat.set_shader_parameter("time_sec", _anim_time)
		_dig_dmg_mat.set_shader_parameter("fx_opacity", 1.0 if is_normal else 0.18)

	if _conduit_flow_mat != null:
		_conduit_flow_mat.set_shader_parameter("time_sec", _anim_time)
		var cf_i := 0.68 if overlay_mode in ["pipe", "power", "logic"] else (0.18 if is_normal else 0.08)
		_conduit_flow_mat.set_shader_parameter("fx_intensity", cf_i)

	if _vitality_mat != null:
		_vitality_mat.set_shader_parameter("time_sec", _anim_time)
		_vitality_mat.set_shader_parameter("fx_opacity", 1.0 if is_normal else 0.16)

	if _impactor_mat != null:
		_impactor_mat.set_shader_parameter("time_sec", _anim_time)
		_impactor_mat.set_shader_parameter("fx_opacity", 1.0 if is_normal else 0.25)

	if _holo_bridge_mat != null:
		_holo_bridge_mat.set_shader_parameter("anim_time", _anim_time)

	if _laser_nuclear_mat != null:
		_laser_nuclear_mat.set_shader_parameter("anim_time", _anim_time)

	if _thermal_station_mat != null:
		_thermal_station_mat.set_shader_parameter("sim_time", _anim_time)

	if _portal_tuneup_mat != null:
		_portal_tuneup_mat.set_shader_parameter("sim_time", _anim_time)

	if _reactor_hep_mat != null:
		_reactor_hep_mat.set_shader_parameter("sim_time", _anim_time)

	if _campfire_mercury_mat != null:
		_campfire_mercury_mat.set_shader_parameter("sim_time", _anim_time)

	if _water_cubes_mat != null:
		_water_cubes_mat.set_shader_parameter("sim_time", _anim_time)
		_water_cubes_mat.set_shader_parameter("cursor_world_pos", Vector2(float(hover_cell.x) + 0.5, float(hover_cell.y) + 0.5))

	if _temp_blur_mat != null:
		_temp_blur_mat.set_shader_parameter("sim_time", _anim_time)

	if _light2d_cones_mat != null:
		_light2d_cones_mat.set_shader_parameter("sim_time", _anim_time)

	if _simdebug_lut8_mat != null:
		_simdebug_lut8_mat.set_shader_parameter("sim_time", _anim_time)
		var lut_m := 1.0 if overlay_mode == "temp" else (2.0 if overlay_mode == "rad" else 0.0)
		_simdebug_lut8_mat.set_shader_parameter("overlay_active", lut_m)

	if _zone_bg_mat != null:
		_zone_bg_mat.set_shader_parameter("time_sec", _anim_time)
		_zone_bg_mat.set_shader_parameter("cam_parallax", camera_world_pos / 256.0)

	if _geyser_fx_mat != null:
		_geyser_fx_mat.set_shader_parameter("time_sec", _anim_time)

	var alive: Array[Dictionary] = []
	for p: Dictionary in _fx_particles:
		var life: float = float(p["life"]) - delta
		if life <= 0.0:
			continue
		p["life"] = life
		var pos: Vector2 = p["pos"]
		var vel: Vector2 = p["vel"]
		p["pos"] = pos + vel * delta
		alive.append(p)
	_fx_particles = alive

	if world == null or _fx_particles.size() > 72:
		return

	var ts := float(OniWorld.TILE_SIZE)
	for dupe in world.duplicants:
		if (dupe.state == "DIG" or dupe.state == "BUILD" or dupe.state == "DECONSTRUCT" or dupe.state == "MOP" or dupe.state == "REPAIR") and world.in_bounds(dupe.target_cell.x, dupe.target_cell.y):
			if randf() < delta * 10.0:
				var tx := (float(dupe.target_cell.x) + 0.5) * ts
				var ty := (float(dupe.target_cell.y) + 0.5) * ts
				var fcol := Color(1.0, 0.78, 0.32, 0.9) if dupe.state == "DIG" else (Color(1.0, 0.36, 0.32, 0.9) if dupe.state == "DECONSTRUCT" else (Color(0.35, 0.88, 1.0, 0.9) if dupe.state == "MOP" else (Color(0.42, 1.0, 0.62, 0.92) if dupe.state == "REPAIR" else Color(0.45, 0.94, 1.0, 0.9))))
				spawn_fx(
					Vector2(tx + randf_range(-6, 6), ty + randf_range(-6, 6)),
					Vector2(randf_range(-28, 28), randf_range(-38, -8)),
					0.55,
					"bubble" if dupe.state == "MOP" else ("dust" if dupe.state == "DIG" else "spark"),
					fcol
				)

	if randf() < delta * 6.5:
		for y in range(1, OniWorld.HEIGHT - 1):
			for x in range(1, OniWorld.WIDTH - 1):
				var i := world.idx(x, y)
				if world.building_status[i] == "OVERHEAT" or world.building_status[i] == "BROKEN":
					if randf() < 0.45:
						spawn_fx(
							Vector2((float(x) + 0.5) * ts + randf_range(-6, 6), (float(y) + 0.3) * ts),
							Vector2(randf_range(-14, 14), randf_range(-36, -18)),
							0.75,
							"spark",
							Color(1.0, 0.38, 0.14, 0.95)
						)
				elif world.machine_running[i] == 1 and world.building[i] in ["diffuser", "algae_terrarium", "rust_deoxidizer", "ice_fan", "electrolyzer", "geyser_steam", "geyser_hydrogen", "geyser_water", "aetn"]:
					if randf() < 0.35:
						var bid := world.building[i]
						if bid == "geyser_water" or bid == "aetn" or bid == "ice_fan":
							spawn_fx(
								Vector2((float(x) + 0.5) * ts + randf_range(-8, 8), (float(y) + 0.5) * ts),
								Vector2(randf_range(-8, 8), randf_range(12, 28)),
								0.85,
								"drip",
								Color(0.45, 0.88, 1.0, 0.88)
							)
						else:
							var bcol := Color(0.92, 0.58, 0.98, 0.85) if bid == "geyser_hydrogen" else (Color(0.90, 0.94, 0.98, 0.85) if bid == "geyser_steam" else Color(0.55, 0.94, 1.0, 0.85))
							spawn_fx(
								Vector2((float(x) + 0.5) * ts + randf_range(-8, 8), (float(y) + 0.2) * ts),
								Vector2(randf_range(-8, 8), randf_range(-28, -14)),
								0.95,
								"bubble",
								bcol
							)
	# 로켓 분사 배기 연기 & 낙하 운석 스파크 파티클
	if world.rocket_state in ["LAUNCHING", "LANDING"] and randf() < delta * 24.0:
		var rx := 23.5 * ts + randf_range(-10, 10)
		var ry := 4.0 * ts + world.rocket_y_offset + 12.0
		spawn_fx(Vector2(rx, ry), Vector2(randf_range(-26, 26), randf_range(42, 85)), 0.72, "smoke", Color(1.0, 0.62, 0.20, 0.90))
	for m: Dictionary in world.meteors:
		if randf() < delta * 18.0:
			var mp: Vector2 = m["pos"]
			spawn_fx(Vector2(mp.x * ts, mp.y * ts), Vector2(randf_range(-22, 22), randf_range(-26, -6)), 0.48, "spark", Color(1.0, 0.76, 0.26, 0.95))

func spawn_fx(pos: Vector2, vel: Vector2, life: float, kind: String, col: Color) -> void:
	if _fx_particles.size() > 90:
		return
	_fx_particles.append({
		"pos": pos,
		"vel": vel,
		"life": life,
		"max_life": life,
		"kind": kind,
		"color": col,
	})

func spawn_burst(cell: Vector2i, kind: String, col: Color) -> void:
	var ts := float(OniWorld.TILE_SIZE)
	var center := Vector2((float(cell.x) + 0.5) * ts, (float(cell.y) + 0.5) * ts)
	for _k in range(7):
		var ang := randf() * TAU
		var spd := randf_range(18.0, 52.0)
		spawn_fx(center, Vector2(cos(ang), sin(ang)) * spd, randf_range(0.35, 0.65), kind, col)

func _update_gpu_textures() -> void:
	if world == null or _gas_img == null or _light_img == null:
		return

	var w := OniWorld.WIDTH
	var h := OniWorld.HEIGHT
	var total := w * h

	# 1) 동굴(열린 공간)로부터의 암반 깊이 거리 계산 (BFS 최대 6칸 -> 자연스러운 지하 암흑 감쇠)
	_cavity_dist.resize(total)
	_cavity_dist.fill(7)
	var q: Array[Vector2i] = []
	for y in range(h):
		for x in range(w):
			var i := world.idx(x, y)
			if not world.is_solid_cell(x, y):
				_cavity_dist[i] = 0
				q.append(Vector2i(x, y))
	var head := 0
	var dirs: Array[Vector2i] = [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
	while head < q.size():
		var cur: Vector2i = q[head]
		head += 1
		var cd: int = _cavity_dist[world.idx(cur.x, cur.y)]
		if cd >= 6:
			continue
		for d: Vector2i in dirs:
			var nx: int = cur.x + d.x
			var ny: int = cur.y + d.y
			if not world.in_bounds(nx, ny):
				continue
			var ni := world.idx(nx, ny)
			if _cavity_dist[ni] > cd + 1:
				_cavity_dist[ni] = cd + 1
				q.append(Vector2i(nx, ny))

	# 동적 광원 수집 (인쇄기, 빛벌레, 가동 설비, 간헐천)
	var lights: Array[Dictionary] = [
		{"pos": Vector2(24.0, 16.0), "radius": 9.8, "color": Color(0.28, 0.36, 0.42)},
	]
	for cr: Dictionary in world.critters:
		if String(cr["id"]) == "critter_lightbug":
			var cp: Vector2 = cr["pos"]
			lights.append({"pos": cp + Vector2(0.5, 0.5), "radius": 6.4, "color": Color(0.46, 0.38, 0.14)})
	for y in range(1, h - 1):
		for x in range(1, w - 1):
			var i := world.idx(x, y)
			if world.liquid_mass[i] > 50.0 and world.liquid_el[i] == "Magma":
				lights.append({"pos": Vector2(x + 0.5, y + 0.5), "radius": 4.4, "color": Color(0.42, 0.16, 0.04)})
			if world.machine_running[i] == 1:
				var b := world.building[i]
				if b == "ceiling_light":
					lights.append({"pos": Vector2(x + 0.5, y + 0.8), "radius": 6.4, "color": Color(0.46, 0.42, 0.26)})
				elif b == "sun_lamp":
					lights.append({"pos": Vector2(x + 0.5, y + 0.5), "radius": 8.4, "color": Color(0.62, 0.54, 0.28)})
				elif b == "research_station" or b == "diffuser" or b == "algae_terrarium" or b == "electrolyzer" or b == "water_sieve" or b == "oxylite_refinery" or b == "geotuner" or b == "algae_distiller" or b == "soda_fountain":
					lights.append({"pos": Vector2(x + 0.5, y + 0.5), "radius": 4.6, "color": Color(0.18, 0.30, 0.36)})
				elif b == "coal_gen" or b == "wood_burner" or b == "electric_grill" or b == "gas_range" or b == "food_dehydrator" or b == "space_heater" or b == "liquid_tepidizer" or b == "glass_forge" or b == "rust_deoxidizer" or b == "ethanol_distiller" or b == "missile_fabricator":
					lights.append({"pos": Vector2(x + 0.5, y + 0.5), "radius": 5.4, "color": Color(0.38, 0.20, 0.06)})
				elif b == "molecular_forge" or b == "wind_tunnel":
					lights.append({"pos": Vector2(x + 0.5, y + 0.5), "radius": 5.2, "color": Color(0.28, 0.22, 0.44)})
				elif b == "aetn":
					lights.append({"pos": Vector2(x + 0.5, y + 0.5), "radius": 5.8, "color": Color(0.18, 0.34, 0.44)})
				elif b == "geyser_steam" or b == "geyser_water" or b == "geyser_hydrogen":
					lights.append({"pos": Vector2(x + 0.5, y + 0.5), "radius": 5.0, "color": Color(0.26, 0.22, 0.30)})
				elif b == "radbolt_gen":
					lights.append({"pos": Vector2(x + 0.5, y + 0.5), "radius": 4.8, "color": Color(0.16, 0.42, 0.18)})

	# 2) 48x32 GPU 필드 텍스처 전체 갱신 (기체+불쾌기체, 액체+메타, 금속광택, 바이옴FX, 라이트+FoW, 5탭 블룸, 오버레이FX)
	var sky_vis_center := Vector2i(-1, -1)
	if overlay_mode == "normal":
		if world.in_bounds(selected_cell.x, selected_cell.y) and world.building[world.idx(selected_cell.x, selected_cell.y)] in ["space_scanner", "telescope", "solar_panel"]:
			sky_vis_center = selected_cell
		elif active_tool in ["space_scanner", "telescope", "solar_panel"] and world.in_bounds(hover_cell.x, hover_cell.y):
			sky_vis_center = hover_cell

	var sky_occ_row: Array[int] = []
	if sky_vis_center.x >= 0:
		sky_occ_row.resize(w)
		sky_occ_row.fill(-1)
		var x0_s := maxi(1, sky_vis_center.x - 4)
		var x1_s := mini(w - 2, sky_vis_center.x + 4)
		for sx in range(x0_s, x1_s + 1):
			var first_blk := -1
			for sy in range(sky_vis_center.y - 1, -1, -1):
				var ci := world.idx(sx, sy)
				var b_s := world.building[ci]
				if not world.solid_el[ci].is_empty() or b_s in ["tile", "insulated_tile", "farm_tile", "hydroponic_tile", "bunker_tile", "metal_tile"] or (b_s == "bunker_door" and world.bunker_closed):
					first_blk = sy
					break
			sky_occ_row[sx] = first_blk

	var bloom_accum := PackedFloat32Array()
	bloom_accum.resize(total * 3)
	bloom_accum.fill(0.0)
	# 동적 에미터 블룸 누적 (인쇄기, 빛벌레, 운석, 로켓 분사)
	var pod_pulse := 0.80 + 0.20 * sin(_anim_time * 2.4)
	for py_b in [15, 16]:
		for px_b in [23, 24]:
			var bi := world.idx(px_b, py_b) * 3
			bloom_accum[bi] += 0.34 * pod_pulse
			bloom_accum[bi + 1] += 0.78 * pod_pulse
			bloom_accum[bi + 2] += 1.00 * pod_pulse
	for cr: Dictionary in world.critters:
		if String(cr["id"]) == "critter_lightbug":
			var cp: Vector2 = cr["pos"]
			var cx_i := clampi(int(round(cp.x)), 0, w - 1)
			var cy_i := clampi(int(round(cp.y)), 0, h - 1)
			var lg := 0.82 + 0.18 * sin(_anim_time * 4.5)
			var bi := world.idx(cx_i, cy_i) * 3
			bloom_accum[bi] += 1.00 * lg
			bloom_accum[bi + 1] += 0.90 * lg
			bloom_accum[bi + 2] += 0.42 * lg
	for m: Dictionary in world.meteors:
		var mp: Vector2 = m["pos"]
		var mx_i := clampi(int(mp.x), 0, w - 1)
		var my_i := clampi(int(mp.y), 0, h - 1)
		var bi := world.idx(mx_i, my_i) * 3
		bloom_accum[bi] += 1.0
		bloom_accum[bi + 1] += 0.56
		bloom_accum[bi + 2] += 0.14
	if world.rocket_state in ["LAUNCHING", "LANDING"]:
		var ry_i := clampi(int(round(4.0 + world.rocket_y_offset / float(OniWorld.TILE_SIZE))), 0, h - 1)
		var bi := world.idx(23, ry_i) * 3
		bloom_accum[bi] += 1.0
		bloom_accum[bi + 1] += 0.62
		bloom_accum[bi + 2] += 0.18
	for rb: Dictionary in world.radbolts:
		var rbp: Vector2 = rb["pos"]
		var rbx_i := clampi(int(round(rbp.x)), 0, w - 1)
		var rby_i := clampi(int(round(rbp.y)), 0, h - 1)
		var bi := world.idx(rbx_i, rby_i) * 3
		bloom_accum[bi] += 0.36
		bloom_accum[bi + 1] += 1.0
		bloom_accum[bi + 2] += 0.30

	for y in range(h):
		for x in range(w):
			var i := world.idx(x, y)
			var sol_el := world.solid_el[i]
			var b_id := world.building[i]
			var lm_v := world.liquid_mass[i]
			var lel_v := world.liquid_el[i]
			var tc_v := world.temp_c[i]
			var is_sol_cell := world.is_solid_cell(x, y)

			# 2a) 기체 + 불쾌 기체(skullgas) 1셀 팽창
			if overlay_mode == "temp":
				var tc := _temp_color(tc_v)
				_gas_img.set_pixel(x, y, Color(tc.r, tc.g, tc.b, 0.85))
				if _gas_danger_img != null:
					_gas_danger_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))
			else:
				if is_sol_cell or lm_v > 50.0:
					var sum_r := 0.0
					var sum_g := 0.0
					var sum_b := 0.0
					var sum_a := 0.0
					var sum_d := 0.0
					var cnt := 0
					for d: Vector2i in dirs:
						var nx: int = x + d.x
						var ny: int = y + d.y
						if world.in_bounds(nx, ny):
							var ni := world.idx(nx, ny)
							if not world.is_solid_cell(nx, ny) and world.liquid_mass[ni] <= 50.0 and world.gas_el[ni] != "Vacuum" and world.gas_mass[ni] >= 0.005:
								var ngel := world.gas_el[ni]
								var nec := OniElements.get_element_color(ngel)
								sum_r += nec.r
								sum_g += nec.g
								sum_b += nec.b
								sum_a += clampf(world.gas_mass[ni] / 1.65, 0.22, 1.0)
								if ngel != "Oxygen":
									sum_d += 1.0
								cnt += 1
					if cnt > 0:
						var inv := 1.0 / float(cnt)
						_gas_img.set_pixel(x, y, Color(sum_r * inv, sum_g * inv, sum_b * inv, sum_a * inv))
						if _gas_danger_img != null:
							_gas_danger_img.set_pixel(x, y, Color(sum_d * inv, 0.0, 0.0, 1.0))
					else:
						_gas_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))
						if _gas_danger_img != null:
							_gas_danger_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))
				else:
					var gel := world.gas_el[i]
					var gm := world.gas_mass[i]
					if gel == "Vacuum" or gm < 0.005:
						_gas_img.set_pixel(x, y, Color(0.04, 0.05, 0.08, 0.12 if overlay_mode == "gas" else 0.0))
						if _gas_danger_img != null:
							_gas_danger_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))
					else:
						var ec := OniElements.get_element_color(gel)
						var dens := clampf(gm / 1.65, 0.22, 1.0)
						_gas_img.set_pixel(x, y, Color(ec.r, ec.g, ec.b, dens))
						if _gas_danger_img != null:
							var is_bad := 0.0 if gel == "Oxygen" else (0.55 if gel == "ContaminatedOxygen" else 1.0)
							_gas_danger_img.set_pixel(x, y, Color(is_bad, 0.0, 0.0, 1.0))

			# 2b) Klei/Liquid GPU 다중 액체 텍스처 + 메타 텍스처
			if _liquid_img != null and _liquid_meta_img != null:
				if sol_el.is_empty() and lm_v > 5.0:
					var lel := lel_v if not lel_v.is_empty() else "Water"
					var h_ratio := clampf(lm_v / 1000.0, 0.18, 1.0)
					var has_above := 1.0 if (world.in_bounds(x, y - 1) and world.liquid_mass[world.idx(x, y - 1)] > 160.0) else 0.0
					var l_col := Color(0.16, 0.58, 0.88, h_ratio)
					var l_kind := 0.0
					var boil_p := 100.0
					var frz_p := 0.0
					if lel == "DirtyWater":
						l_col = Color(0.46, 0.60, 0.18, h_ratio)
						boil_p = 119.0
						frz_p = -20.0
					elif lel == "CrudeOil":
						l_col = Color(0.14, 0.11, 0.16, h_ratio)
						l_kind = 0.5
						boil_p = 399.0
						frz_p = -40.0
					elif lel == "Petroleum":
						l_col = Color(0.92, 0.62, 0.14, h_ratio)
						l_kind = 0.5
						boil_p = 538.0
						frz_p = -57.0
					elif lel == "Ethanol":
						l_col = Color(0.38, 0.88, 0.58, h_ratio)
						boil_p = 78.35
						frz_p = -114.05
					elif lel == "SaltWater":
						l_col = Color(0.20, 0.72, 0.86, h_ratio)
						boil_p = 100.0
						frz_p = -7.5
					elif lel == "Brine":
						l_col = Color(0.42, 0.76, 0.88, h_ratio)
						boil_p = 103.0
						frz_p = -22.5
					elif lel == "SuperCoolant":
						l_col = Color(0.26, 0.96, 0.90, h_ratio)
						boil_p = 436.85
						frz_p = -271.15
					elif lel == "LiquidHydrogen":
						l_col = Color(0.68, 0.92, 1.0, h_ratio)
						boil_p = -252.15
						frz_p = -259.15
					elif lel == "Magma":
						l_col = Color(0.98, 0.42, 0.07, h_ratio)
						l_kind = 1.0
						boil_p = 2356.0
						frz_p = 1409.0
					var boil_f := clampf((tc_v - (boil_p - 32.0)) / 32.0, 0.0, 1.0) if l_kind < 0.75 else 0.0
					var frz_f := clampf(((frz_p + 10.0) - tc_v) / 14.0, 0.0, 1.0) if l_kind < 0.75 else 0.0
					_liquid_img.set_pixel(x, y, l_col)
					_liquid_meta_img.set_pixel(x, y, Color(boil_f, frz_f, l_kind, has_above))
				else:
					_liquid_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))
					_liquid_meta_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))

			# 2b-2) Klei/BackWallArray 석고보드(R) & 열교환판(G) + 국소 온도(B)
			if _backwall_img != null:
				var bw_v: int = world.has_backwall[i]
				if bw_v > 0 and sol_el.is_empty():
					var bw_r := 1.0 if bw_v == 1 else 0.0
					var bw_g := 1.0 if bw_v == 2 else 0.0
					var bw_t := clampf((tc_v + 10.0) / 100.0, 0.0, 1.0)
					_backwall_img.set_pixel(x, y, Color(bw_r, bw_g, bw_t, 1.0))
				else:
					_backwall_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))

			# 2c) Klei/BatchedAnimationShine + BatchedAnimationPstTemperature 광택·과열·영하 서리 림
			if _tile_sheen_img != null:
				var m_sh := 0.0
				var h_gl := 0.0
				var c_sp := 0.0
				var frost_m := 0.0
				if sol_el in ["Cuprite", "GoldAmalgam", "Gold", "IronOre", "Wolframite", "AluminumOre", "Lead", "Steel", "Niobium", "TempConductorSolid"] or b_id in ["metal_tile", "bunker_tile", "bunker_door", "power_transformer", "airflow_tile", "mesh_tile", "molecular_forge"]:
					m_sh = 1.0
				if sol_el in ["Ice", "Snow", "PollutedIce", "Diamond", "Glass", "Fullerene"] or b_id in ["glass_tile", "solar_panel", "glass_forge"]:
					c_sp = 1.0
				if (not sol_el.is_empty() or not b_id.is_empty()) and tc_v > 85.0:
					h_gl = clampf((tc_v - 85.0) / 120.0, 0.0, 1.0)
				if (not b_id.is_empty() or world.has_liquid_pipe[i] == 1 or world.has_gas_pipe[i] == 1) and tc_v < 0.0:
					frost_m = clampf((0.0 - tc_v) / 22.0, 0.0, 1.0)
				elif (b_id == "fridge" or b_id == "ice_fan") and world.machine_running[i] == 1:
					frost_m = 0.35
				_tile_sheen_img.set_pixel(x, y, Color(m_sh, h_gl, c_sp, frost_m))

			# 2c-2) Klei/Substance + TiledBlock + _BuildingDamagedTex 채굴균열(R)·파손(G)·낙하모래(B)·일조림(A)
			if _dig_dmg_img != null:
				var dm_r := clampf(world.dig_progress[i], 0.08, 1.0) if world.dig_order[i] == 1 else 0.0
				var min_hp := world.building_hp[i] if not b_id.is_empty() else 100.0
				if world.has_liquid_pipe[i] == 1:
					min_hp = minf(min_hp, world.lpipe_hp[i])
				if world.has_gas_pipe[i] == 1:
					min_hp = minf(min_hp, world.gpipe_hp[i])
				var dm_g := clampf((100.0 - min_hp) / 65.0, 0.0, 1.0) if min_hp < 98.0 else 0.0
				var dm_b := 1.0 if (not sol_el.is_empty() and OniElements.is_falling_solid(sol_el)) else 0.0
				var dm_a := 0.0
				if y >= 1 and y <= 6 and (not sol_el.is_empty() or world.is_solid_cell(x, y)):
					if world.in_bounds(x, y - 1) and not world.is_solid_cell(x, y - 1):
						dm_a = world.get_solar_factor() * world.get_sky_visibility(x, y, 0)
				_dig_dmg_img.set_pixel(x, y, Color(dm_r, dm_g, dm_b, dm_a))

			# 2c-3) Klei/ConduitBall + SimDebugViewCompositor 배관(R/G)·전선(B)·자동화선(A) 파동 필드
			if _conduit_flow_img != null:
				var fl_r := 0.0
				if world.has_liquid_pipe[i] == 1 and world.lpipe_mass[i] > 0.1:
					fl_r = 0.85 if world.lpipe_el[i] in ["Petroleum", "CrudeOil", "Magma"] else 0.55
				var fl_g := 0.0
				if world.has_gas_pipe[i] == 1 and world.gpipe_mass[i] > 0.01 and world.gpipe_el[i] != "Vacuum":
					fl_g = 0.85 if world.gpipe_el[i] in ["Hydrogen", "Methane"] else 0.55
				var fl_b := 0.0
				if world.has_wire[i] == 1:
					if world.overloaded_cells[i] == 1:
						fl_b = 0.95
					elif world.net_load_at_cell[i] > 1.0 or world.power_produced_w > 1.0:
						fl_b = clampf(world.net_load_at_cell[i] / 1200.0, 0.20, 0.76)
				var fl_a := 0.0
				if world.has_logic_wire[i] == 1:
					fl_a = 0.90 if world.logic_signal[i] == 1 else 0.35
				_conduit_flow_img.set_pixel(x, y, Color(fl_r, fl_g, fl_b, fl_a))

			# 2d) 라이트맵 + FogOfWar(alpha) + 동적 에미터 블룸 수집
			var cd: int = _cavity_dist[i]
			var is_open_space := world.is_space_cell(x, y) and cd == 0
			var night_m := 0.84 if world.is_night() else 1.0
			var base_l := 1.0 if is_open_space else ((0.80 * night_m) if cd == 0 else clampf(0.79 - float(cd - 1) * 0.088, 0.42, 0.79))
			var lr := 1.0 if is_open_space else base_l * (0.92 if world.is_night() else 0.98)
			var lg := 1.0 if is_open_space else base_l * (0.96 if world.is_night() else 1.00)
			var lb := 1.0 if is_open_space else base_l * (1.10 if world.is_night() else 1.05)
			var cell_v := Vector2(float(x) + 0.5, float(y) + 0.5)
			for lt: Dictionary in lights:
				var lp: Vector2 = lt["pos"]
				var rad: float = float(lt["radius"])
				var dist := cell_v.distance_to(lp)
				if dist < rad:
					var att := 1.0 - (dist / rad)
					att = att * att
					var lc: Color = lt["color"]
					lr += lc.r * att
					lg += lc.g * att
					lb += lc.b * att
			var fow_a := 1.0 if cd <= 1 else clampf(1.0 - float(cd - 1) * 0.17, 0.28, 1.0)
			_light_img.set_pixel(x, y, Color(clampf(lr, 0.0, 1.0), clampf(lg, 0.0, 1.0), clampf(lb, 0.0, 1.0), fow_a))

			# 2e) Klei/PostFX/Blur 5탭 가우시안 블룸용 에미터 맵
			if _bloom_img != null:
				var bi := i * 3
				var er := bloom_accum[bi]
				var eg := bloom_accum[bi + 1]
				var eb := bloom_accum[bi + 2]
				if lm_v > 40.0 and lel_v == "Magma":
					er += 0.95
					eg += 0.34
					eb += 0.05
				if world.machine_running[i] == 1:
					if b_id == "ceiling_light":
						er += 0.95
						eg += 0.92
						eb += 0.58
					elif b_id in ["coal_gen", "electric_grill", "kiln", "metal_refinery", "petrol_gen"]:
						er += 0.72
						eg += 0.32
						eb += 0.08
					elif b_id in ["research_station", "super_computer", "diffuser", "electrolyzer", "aetn", "travel_tube_entrance"]:
						er += 0.18
						eg += 0.62
						eb += 0.78
					elif b_id in ["planetarium", "jukebot", "arcade_cabinet"]:
						er += 0.62
						eg += 0.32
						eb += 0.92
					elif b_id == "radbolt_gen":
						er += 0.25
						eg += 0.92
						eb += 0.28
				if b_id == "wheezewort":
					er += 0.16
					eg += 0.56
					eb += 0.42
				elif (b_id == "logic_alarm" and (world.logic_alarm_active or world.meteor_shower_active)) or world.building_status[i] in ["OVERHEAT", "BROKEN"]:
					var ap := 0.55 + 0.45 * sin(_anim_time * 9.0)
					er += 0.95 * ap
					eg += 0.18 * ap
					eb += 0.12 * ap
				_bloom_img.set_pixel(x, y, Color(clampf(er, 0.0, 1.0), clampf(eg, 0.0, 1.0), clampf(eb, 0.0, 1.0), 1.0))

			# 2f) Klei/PostFX/LightBufferCompositor 3층 방사선안개(R) + 비등기포(G) + 3층 불씨(B) + 3층 서리(A)
			if _biome_fx_img != null:
				var rv_f := world.rads[i]
				var r_rad := clampf((rv_f - 25.0) / 220.0, 0.0, 0.95) if (rv_f > 25.0 and not world.is_space_cell(x, y)) else 0.0
				var g_boil := clampf((tc_v - 68.0) / 40.0, 0.0, 1.0) if (lm_v > 15.0 and tc_v > 68.0) else 0.0
				var b_ember := 1.0 if (lm_v > 15.0 and lel_v == "Magma") else (clampf((tc_v - 70.0) / 55.0, 0.0, 0.85) if tc_v > 70.0 else 0.0)
				var a_frost := clampf((2.0 - tc_v) / 20.0, 0.0, 1.0) if (tc_v < 2.0 and not world.is_space_cell(x, y)) else 0.0
				_biome_fx_img.set_pixel(x, y, Color(r_rad, g_boil, b_ember, a_frost))

			# 2g) Klei/Stipple(세균) + ScannerNetwork/SkyVisibility + 방사선 체렌코프 GPU 오버레이 필드
			if _overlay_fx_img != null:
				if overlay_mode == "germ":
					var gc := world.germ_count[i]
					if gc >= 20.0:
						var d_g := clampf(gc / 90000.0, 0.18, 1.0)
						if world.germ_type[i] == "SlimeLung":
							_overlay_fx_img.set_pixel(x, y, Color(0.0, d_g, 0.0, 1.0))
						else:
							_overlay_fx_img.set_pixel(x, y, Color(d_g, 0.0, 0.0, 1.0))
					else:
						_overlay_fx_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))
				elif overlay_mode == "rad":
					var rv := world.rads[i]
					if rv >= 6.0:
						_overlay_fx_img.set_pixel(x, y, Color(clampf(rv / 250.0, 0.12, 1.0), 0.0, 0.0, 1.0))
					else:
						_overlay_fx_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))
				elif sky_vis_center.x >= 0 and abs(x - sky_vis_center.x) <= 4 and y < sky_vis_center.y:
					var blk_y := sky_occ_row[x]
					if blk_y < 0:
						_overlay_fx_img.set_pixel(x, y, Color(1.0, 0.0, 0.0, 1.0))
					else:
						_overlay_fx_img.set_pixel(x, y, Color(0.0, 1.0, 0.0, 1.0))
				else:
					_overlay_fx_img.set_pixel(x, y, Color(0.0, 0.0, 0.0, 0.0))

	# 2h) Klei/Area Visualizer + BuildingCell + RocketLaunchCondition GPU 영역·배치·발사경로 필드
	if _area_vis_img != null:
		_area_vis_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		var is_build_tool := not (active_tool in ["select", "dig", "deconstruct", "mop", "cancel"])
		if is_build_tool and world.in_bounds(hover_cell.x, hover_cell.y):
			var aoe_r := OniElements.get_building_aoe_radius(active_tool)
			if aoe_r > 0:
				for dy_a in range(-aoe_r, aoe_r + 1):
					for dx_a in range(-aoe_r, aoe_r + 1):
						var ax := hover_cell.x + dx_a
						var ay := hover_cell.y + dy_a
						if not world.in_bounds(ax, ay):
							continue
						var d_len := Vector2(float(dx_a), float(dy_a)).length()
						var in_aoe := (maxi(absi(dx_a), absi(dy_a)) <= aoe_r) if aoe_r == 1 else (d_len <= float(aoe_r) + 0.35)
						if in_aoe:
							var fall := clampf(1.0 - d_len / float(aoe_r + 2), 0.26, 0.95)
							_area_vis_img.set_pixel(ax, ay, Color(fall, 0.0, 0.0, 0.5))
			if active_tool.begins_with("rocket_"):
				for rx_c in range(hover_cell.x - 1, hover_cell.x + 2):
					for ry_c in range(0, hover_cell.y):
						if world.in_bounds(rx_c, ry_c):
							var rci := world.idx(rx_c, ry_c)
							var rbs := world.building[rci]
							var blk := not world.solid_el[rci].is_empty() or rbs in ["tile", "insulated_tile", "bunker_tile", "metal_tile", "farm_tile", "hydroponic_tile"] or (rbs == "bunker_door" and world.bunker_closed)
							var prev_p := _area_vis_img.get_pixel(rx_c, ry_c)
							_area_vis_img.set_pixel(rx_c, ry_c, Color(prev_p.r, 0.0 if blk else 0.65, 0.88 if blk else 0.0, 0.5))
			var can_b := world.can_place_building(hover_cell.x, hover_cell.y, active_tool)
			var cur_p := _area_vis_img.get_pixel(hover_cell.x, hover_cell.y)
			_area_vis_img.set_pixel(hover_cell.x, hover_cell.y, Color(cur_p.r, 1.0 if can_b else 0.0, 0.0 if can_b else 1.0, 1.0))
		elif active_tool == "select" and world.in_bounds(selected_cell.x, selected_cell.y):
			var sel_i := world.idx(selected_cell.x, selected_cell.y)
			var sel_b := world.building[sel_i]
			if sel_b.is_empty() and world.has_backwall[sel_i] == 2:
				sel_b = "tempshift_plate"
			var aoe_r2 := OniElements.get_building_aoe_radius(sel_b)
			if aoe_r2 > 0:
				for dy_a in range(-aoe_r2, aoe_r2 + 1):
					for dx_a in range(-aoe_r2, aoe_r2 + 1):
						var ax := selected_cell.x + dx_a
						var ay := selected_cell.y + dy_a
						if not world.in_bounds(ax, ay):
							continue
						var d_len := Vector2(float(dx_a), float(dy_a)).length()
						var in_aoe := (maxi(absi(dx_a), absi(dy_a)) <= aoe_r2) if aoe_r2 == 1 else (d_len <= float(aoe_r2) + 0.35)
						if in_aoe:
							var fall := clampf(1.0 - d_len / float(aoe_r2 + 2), 0.28, 0.95)
							_area_vis_img.set_pixel(ax, ay, Color(fall, 0.0, 0.0, 1.0 if (dx_a == 0 and dy_a == 0) else 0.5))
			if sel_b.begins_with("rocket_"):
				for rx_c in range(selected_cell.x - 1, selected_cell.x + 2):
					for ry_c in range(0, selected_cell.y):
						if world.in_bounds(rx_c, ry_c):
							var rci := world.idx(rx_c, ry_c)
							var rbs := world.building[rci]
							var blk := not world.solid_el[rci].is_empty() or rbs in ["tile", "insulated_tile", "bunker_tile", "metal_tile", "farm_tile", "hydroponic_tile"] or (rbs == "bunker_door" and world.bunker_closed)
							var prev_p := _area_vis_img.get_pixel(rx_c, ry_c)
							_area_vis_img.set_pixel(rx_c, ry_c, Color(prev_p.r, 0.0 if blk else 0.65, 0.88 if blk else 0.0, 0.5))

	if _backwall_tex != null and _backwall_img != null:
		_backwall_tex.update(_backwall_img)
	_gas_tex.update(_gas_img)
	if _gas_danger_tex != null and _gas_danger_img != null:
		_gas_danger_tex.update(_gas_danger_img)
	if _liquid_tex != null and _liquid_img != null:
		_liquid_tex.update(_liquid_img)
	if _liquid_meta_tex != null and _liquid_meta_img != null:
		_liquid_meta_tex.update(_liquid_meta_img)
	if _tile_sheen_tex != null and _tile_sheen_img != null:
		_tile_sheen_tex.update(_tile_sheen_img)
	if _dig_dmg_tex != null and _dig_dmg_img != null:
		_dig_dmg_tex.update(_dig_dmg_img)
	_light_tex.update(_light_img)
	if _bloom_tex != null and _bloom_img != null:
		_bloom_tex.update(_bloom_img)
	if _biome_fx_tex != null and _biome_fx_img != null:
		_biome_fx_tex.update(_biome_fx_img)
	if _overlay_fx_tex != null and _overlay_fx_img != null:
		_overlay_fx_tex.update(_overlay_fx_img)
	if _area_vis_tex != null and _area_vis_img != null:
		_area_vis_tex.update(_area_vis_img)
	if _conduit_flow_tex != null and _conduit_flow_img != null:
		_conduit_flow_tex.update(_conduit_flow_img)

	# 2i) Klei/BatchedAnimationHuman + LerpEffect 복제체 활력 오라·바이오발광·컨베이어 패킷 파동 필드
	if _vitality_img != null and _vitality_tex != null:
		_vitality_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		for vy in range(h):
			for vx in range(w):
				var vi := world.idx(vx, vy)
				var vb := world.building[vi]
				var vg := 0.55 if (world.machine_running[vi] == 1 and vb in ["ethanol_distiller", "algae_distiller", "radbolt_gen"]) else 0.0
				var va := 0.85 if (world.has_solid_rail[vi] == 1 and world.srail_mass[vi] > 0.05) else 0.0
				if vg > 0.0 or va > 0.0:
					_vitality_img.set_pixel(vx, vy, Color(0.0, vg, 0.0, va))
		for dp_v in world.duplicants:
			if world.in_bounds(dp_v.cell.x, dp_v.cell.y):
				var prev_v := _vitality_img.get_pixel(dp_v.cell.x, dp_v.cell.y)
				var vr := 0.92 if (dp_v.overjoyed or dp_v.rec_morale >= 4 or dp_v.espresso_timer > 0.0 or dp_v.soda_sci_timer > 0.0) else (0.35 if dp_v.morale >= 4 else 0.0)
				var vg2 := maxf(prev_v.g, 0.80 if (not dp_v.disease.is_empty() or dp_v.rad_dose >= 50.0) else 0.0)
				var vb2 := 0.90 if (dp_v.thermal_status == "SCALDING" or dp_v.stress >= 55.0) else 0.0
				_vitality_img.set_pixel(dp_v.cell.x, dp_v.cell.y, Color(vr, vg2, vb2, prev_v.a))
		_vitality_tex.update(_vitality_img)

	# 2j) Klei/DLC4/LargeImpactorCometShader + Visualizer 데몰리오 낙하·미사일 요격·태양등 조사광 필드
	if _impactor_img != null and _impactor_tex != null:
		_impactor_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		if world.meteor_shower_active or world.demolior_active:
			for ix_a in range(2, w - 2):
				for iy_a in range(0, 3):
					_impactor_img.set_pixel(ix_a, iy_a, Color(0.0, 0.0, 0.0, 0.85 if world.demolior_active else 0.45))
		for mt_i: Dictionary in world.meteors:
			var mp_i: Vector2 = mt_i["pos"]
			var m_rad := 2 if String(mt_i.get("kind", "")) == "demolior_impactor" else 1
			for dy_m in range(-m_rad, m_rad + 1):
				for dx_m in range(-m_rad, m_rad + 1):
					var mcx := int(round(mp_i.x)) + dx_m
					var mcy := int(round(mp_i.y)) + dy_m
					if world.in_bounds(mcx, mcy):
						var pv_m := _impactor_img.get_pixel(mcx, mcy)
						_impactor_img.set_pixel(mcx, mcy, Color(maxf(pv_m.r, 0.95 if (dx_m == 0 and dy_m == 0) else 0.55), pv_m.g, pv_m.b, pv_m.a))
		for ms_i: Dictionary in world.interceptor_missiles:
			var msp: Vector2 = ms_i["pos"]
			var scx := int(round(msp.x))
			var scy := int(round(msp.y))
			for dy_s in range(-1, 2):
				for dx_s in range(-1, 2):
					if world.in_bounds(scx + dx_s, scy + dy_s):
						var pv_s := _impactor_img.get_pixel(scx + dx_s, scy + dy_s)
						_impactor_img.set_pixel(scx + dx_s, scy + dy_s, Color(pv_s.r, maxf(pv_s.g, 0.95 if (dx_s == 0 and dy_s == 0) else 0.45), pv_s.b, pv_s.a))
		for sy_l in range(1, h - 1):
			for sx_l in range(1, w - 1):
				var sli := world.idx(sx_l, sy_l)
				if world.building[sli] == "sun_lamp" and world.machine_running[sli] == 1:
					for dy_sl in range(-2, 4):
						for dx_sl in range(-3, 4):
							if world.in_bounds(sx_l + dx_sl, sy_l + dy_sl) and not world.is_solid_cell(sx_l + dx_sl, sy_l + dy_sl):
								var pv_l := _impactor_img.get_pixel(sx_l + dx_sl, sy_l + dy_sl)
								var att_l := clampf(1.0 - Vector2(float(dx_sl), float(dy_sl)).length() / 4.5, 0.18, 0.85)
								_impactor_img.set_pixel(sx_l + dx_sl, sy_l + dy_sl, Color(pv_l.r, pv_l.g, maxf(pv_l.b, att_l), pv_l.a))
		_impactor_tex.update(_impactor_img)

	# 2k) Klei/TexturePage + Unlit Transparent 픽셀팩 RGB·배관브리지·기념비 다이아프리즘·MUX 필드
	if _holo_bridge_img != null and _holo_bridge_tex != null:
		_holo_bridge_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		for hy in range(1, h - 1):
			for hx in range(1, w - 1):
				var hi := world.idx(hx, hy)
				var hb := world.building[hi]
				if hb.is_empty():
					continue
				var hr := 0.0
				if hb == "pixel_pack" and world.machine_running[hi] == 1:
					hr = 0.92 if world.logic_signal[hi] == 1 else 0.35
				var hg := 0.85 if hb in ["liquid_bridge", "gas_bridge", "conveyor_bridge"] else 0.0
				var hbl := 0.92 if hb == "great_monument" else 0.0
				var ha := 0.80 if hb in ["logic_multiplexer", "liquid_element_sensor", "gas_element_sensor", "conveyor_element_sensor"] else 0.0
				if hr > 0.0 or hg > 0.0 or hbl > 0.0 or ha > 0.0:
					if hb == "great_monument":
						for dy_gm: int in range(-1, 2):
							for dx_gm: int in range(-1, 2):
								if world.in_bounds(hx + dx_gm, hy + dy_gm):
									var pv_gm := _holo_bridge_img.get_pixel(hx + dx_gm, hy + dy_gm)
									_holo_bridge_img.set_pixel(hx + dx_gm, hy + dy_gm, Color(pv_gm.r, pv_gm.g, maxf(pv_gm.b, 0.92 if (dx_gm == 0 and dy_gm == 0) else 0.48), pv_gm.a))
					else:
						_holo_bridge_img.set_pixel(hx, hy, Color(hr, hg, hbl, ha))
		_holo_bridge_tex.update(_holo_bridge_img)

	# 2l) Klei/AnimationSimple + Sprite2DMask 로보마이너 레이저·우라늄 체렌코프·전도패널 플럭스·유정 필드
	if _laser_nuclear_img != null and _laser_nuclear_tex != null:
		_laser_nuclear_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		for ly in range(1, h - 1):
			for lx in range(1, w - 1):
				var li := world.idx(lx, ly)
				var lb := world.building[li]
				if lb.is_empty():
					continue
				var lr_n := 0.72 if (lb == "auto_miner" and world.machine_running[li] == 1) else 0.0
				var lg_n := 0.92 if (lb == "uranium_centrifuge" and world.machine_running[li] == 1) else (0.35 if lb == "uranium_centrifuge" else 0.0)
				var lb_n := 0.85 if lb == "conductive_panel" else 0.0
				var la_n := 0.85 if (lb == "oil_well" and world.machine_running[li] == 1) else 0.0
				if lr_n > 0.0 or lg_n > 0.0 or lb_n > 0.0 or la_n > 0.0:
					_laser_nuclear_img.set_pixel(lx, ly, Color(lr_n, lg_n, lb_n, la_n))
		for bm_d: Dictionary in world.miner_beams:
			var bto: Vector2 = bm_d["to"]
			var btx := clampi(int(floor(bto.x)), 0, w - 1)
			var bty := clampi(int(floor(bto.y)), 0, h - 1)
			var pv_bm := _laser_nuclear_img.get_pixel(btx, bty)
			_laser_nuclear_img.set_pixel(btx, bty, Color(0.98, pv_bm.g, pv_bm.b, pv_bm.a))
		_laser_nuclear_tex.update(_laser_nuclear_img)

	# 2m) Wave 10 열조절(가스레인지/탈수기/히터/가열기)·제빙 냉결·복사/단열관·손소독/광석세척 미스트 필드
	if _thermal_station_img != null and _thermal_station_tex != null:
		_thermal_station_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		for ty_s in range(1, h - 1):
			for tx_s in range(1, w - 1):
				var ti_s := world.idx(tx_s, ty_s)
				var tb_s := world.building[ti_s]
				var run_s := world.machine_running[ti_s] == 1
				var tr_v := 0.0
				if run_s and tb_s in ["gas_range", "food_dehydrator"]:
					tr_v = 0.92
				elif run_s and tb_s in ["space_heater", "liquid_tepidizer"]:
					tr_v = 0.48
				var tg_v := 0.88 if (run_s and tb_s == "ice_maker") else (0.45 if (run_s and tb_s == "mechanical_surfboard") else 0.0)
				var tb_v := 0.0
				if world.has_liquid_pipe[ti_s] == 1:
					var pt_v := int(world.lpipe_tier[ti_s])
					if pt_v == 1:
						tb_v = 0.86
					elif pt_v == 2:
						tb_v = 0.42
				var ta_v := 0.85 if (tb_s in ["hand_sanitizer", "ore_scrubber"] and (run_s or world.germ_count[ti_s] > 10.0)) else 0.0
				if tr_v > 0.0 or tg_v > 0.0 or tb_v > 0.0 or ta_v > 0.0:
					_thermal_station_img.set_pixel(tx_s, ty_s, Color(tr_v, tg_v, tb_v, ta_v))
		_thermal_station_tex.update(_thermal_station_img)

	# 2n) Wave 10 인쇄기 차원소용돌이·엔지니어 튠업(+50%)·온실 미세영양(2.0x)·전선/논리 브리지 필드
	if _portal_tuneup_img != null and _portal_tuneup_tex != null:
		_portal_tuneup_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		var pod_r := 0.88 if world.print_ready_timer <= 0.0 else 0.42
		for py_p: int in [15, 16]:
			for px_p: int in [23, 24]:
				if world.in_bounds(px_p, py_p) and world.building[world.idx(px_p, py_p)] == "pod":
					_portal_tuneup_img.set_pixel(px_p, py_p, Color(pod_r, 0.0, 0.0, 0.0))
		for py_t in range(1, h - 1):
			for px_t in range(1, w - 1):
				var pi_t := world.idx(px_t, py_t)
				var pb_t := world.building[pi_t]
				if pb_t.is_empty() or pb_t == "pod":
					continue
				var pg_t := 0.0
				if pb_t == "power_control_station" or (world.tuneup_timer > 0.0 and world.machine_running[pi_t] == 1 and pb_t in ["coal_gen", "natgas_gen", "wood_burner", "petrol_gen", "hydrogen_gen", "steam_turbine"]):
					pg_t = 0.90
				var pb_v2 := 0.0
				if pb_t == "farm_station" or pb_t == "spice_grinder" or (world.micronutrient_timer > 0.0 and pb_t in ["farm_tile", "hydroponic_tile", "planter_box"]):
					pb_v2 = 0.86
				var pa_t := 0.0
				if pb_t == "logic_bridge" or (pb_t == "smart_storage" and world.logic_signal[pi_t] == 1):
					pa_t = 0.85
				elif pb_t in ["wire_bridge", "solid_filter", "smart_storage"]:
					pa_t = 0.48
				if pg_t > 0.0 or pb_v2 > 0.0 or pa_t > 0.0:
					_portal_tuneup_img.set_pixel(px_t, py_t, Color(0.0, pg_t, pb_v2, pa_t))
		_portal_tuneup_tex.update(_portal_tuneup_img)

	# 2o) Wave 11 바이오디젤·고체부스터 플룸·임무관제 빔·갠트리·4kW변압·디멀티플렉서 필드
	if _reactor_hep_img != null and _reactor_hep_tex != null:
		_reactor_hep_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		for ry_w in range(1, h - 1):
			for rx_w in range(1, w - 1):
				var ri_w := world.idx(rx_w, ry_w)
				var rb_w := world.building[ri_w]
				if rb_w.is_empty():
					continue
				var rr_w := 0.92 if rb_w == "biodiesel_engine" else (0.52 if rb_w == "solid_booster" else 0.0)
				var rg_w := 0.88 if (rb_w == "mission_control" and world.machine_running[ri_w] == 1) else (0.48 if rb_w in ["gantry", "mission_control"] else 0.0)
				var rbl_w := 0.82 if (rb_w in ["planetarium", "radbolt_gen"] and world.machine_running[ri_w] == 1) else 0.0
				var ra_w := 0.86 if rb_w == "logic_demultiplexer" else (0.50 if rb_w == "large_transformer" else 0.0)
				if rr_w > 0.0 or rg_w > 0.0 or rbl_w > 0.0 or ra_w > 0.0:
					_reactor_hep_img.set_pixel(rx_w, ry_w, Color(rr_w, rg_w, rbl_w, ra_w))
		_reactor_hep_tex.update(_reactor_hep_img)

	# 2p) Wave 11 복사/단열 기체관·진료소/클리닉·브래큰왁스/직조/재수화·소형펌프·동물콘도 필드
	if _campfire_mercury_img != null and _campfire_mercury_tex != null:
		_campfire_mercury_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		for cy_w in range(1, h - 1):
			for cx_w in range(1, w - 1):
				var ci_w := world.idx(cx_w, cy_w)
				var cb_w := world.building[ci_w]
				var run_w := world.machine_running[ci_w] == 1
				var cr_w := 0.88 if (run_w and cb_w in ["food_rehydrator", "milk_press", "egg_cracker"]) else (0.52 if cb_w in ["clothing_loom", "milk_separator"] else 0.0)
				var cg_w := 0.90 if cb_w == "disease_clinic" else (0.54 if cb_w == "doctor_station" else 0.0)
				var cb_v := 0.0
				if world.has_gas_pipe[ci_w] == 1:
					var gt_v := int(world.gpipe_tier[ci_w])
					if gt_v == 1:
						cb_v = 0.86
					elif gt_v == 2:
						cb_v = 0.42
				var ca_w := 0.84 if cb_w == "critter_condo" else (0.48 if (run_w and cb_w in ["mini_liquid_pump", "mini_gas_pump"]) else 0.0)
				if cr_w > 0.0 or cg_w > 0.0 or cb_v > 0.0 or ca_w > 0.0:
					_campfire_mercury_img.set_pixel(cx_w, cy_w, Color(cr_w, cg_w, cb_v, ca_w))
		_campfire_mercury_tex.update(_campfire_mercury_img)

	# 2q) [morluto/rea] WaterCubes 용융·메니스커스(0.45)·정수압 누수(WorldDamage.leakEffect)·승화(1.8kg) 필드
	if _water_cubes_img != null and _water_cubes_tex != null:
		_water_cubes_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		for wy_r in range(1, h - 1):
			for wx_r in range(1, w - 1):
				var wi_r := world.idx(wx_r, wy_r)
				var lm_r := world.liquid_mass[wi_r]
				var wr_r := clampf(lm_r / 1000.0, 0.0, 1.0) if lm_r > 20.0 else 0.0
				var wg_r := 0.95 if (lm_r > 20.0 and (world.liquid_el[wi_r] == "Magma" or world.temp_c[wi_r] > 400.0)) else 0.0
				var wb_r := clampf(world.pressure_damage[wi_r], 0.0, 1.0) if wi_r < world.pressure_damage.size() else 0.0
				var wa_r := clampf(world.sublimation_fx[wi_r], 0.0, 1.0) if wi_r < world.sublimation_fx.size() else 0.0
				if wr_r > 0.0 or wg_r > 0.0 or wb_r > 0.0 or wa_r > 0.0:
					_water_cubes_img.set_pixel(wx_r, wy_r, Color(wr_r, wg_r, wb_r, wa_r))
		_water_cubes_tex.update(_water_cubes_img)

	# 2r) [morluto/rea] Klei/PostFX/Blur 5-tap 열기/냉기 아지랑이·잔류 방사선(Linger=4)·6초 과부하 아크·배경벽 림
	if _temp_blur_img != null and _temp_blur_tex != null:
		_temp_blur_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		for ty_r in range(1, h - 1):
			for tx_r in range(1, w - 1):
				var ti_r := world.idx(tx_r, ty_r)
				var tc_r := world.temp_c[ti_r]
				var tr_r := clampf((tc_r - 60.0) / 80.0, 0.0, 1.0) if tc_r > 60.0 else 0.0
				var tg_r := clampf((0.0 - tc_r) / 35.0, 0.0, 1.0) if tc_r < 0.0 else 0.0
				var tb_r := clampf(world.rads[ti_r] / 260.0, 0.0, 1.0) if world.rads[ti_r] > 18.0 else 0.0
				var ta_r := 0.0
				if world.overloaded_cells[ti_r] == 1 or (ti_r < world.wire_overload_time.size() and world.wire_overload_time[ti_r] > 0.2):
					ta_r = 0.92
				elif world.has_backwall[ti_r] > 0:
					ta_r = 0.30
				if tr_r > 0.0 or tg_r > 0.0 or tb_r > 0.0 or ta_r > 0.0:
					_temp_blur_img.set_pixel(tx_r, ty_r, Color(tr_r, tg_r, tb_r, ta_r))
		_temp_blur_tex.update(_temp_blur_img)

	# 2s) [morluto/rea Wave2] Light2D 콘·원자로(2400/4800rad)·HEPcollideFX·바이오닉 충전/윤활 필드
	if _light2d_cones_img != null and _light2d_cones_tex != null:
		_light2d_cones_img.fill(Color(0.0, 0.0, 0.0, 0.0))
		for ly_2 in range(1, h - 1):
			for lx_2 in range(1, w - 1):
				var li_2 := world.idx(lx_2, ly_2)
				var lb_2 := world.building[li_2]
				var lr_2 := 0.0
				if lb_2 == "pod" or (world.machine_running[li_2] == 1 and lb_2 in ["ceiling_light", "sun_lamp"]):
					lr_2 = 0.95 if lb_2 == "sun_lamp" else 0.72
				var lg_2 := 0.0
				if lb_2 == "nuclear_reactor":
					var md_2 := li_2 < world.reactor_meltdown.size() and world.reactor_meltdown[li_2] == 1
					lg_2 = 0.96 if md_2 else (0.58 if world.machine_running[li_2] == 1 else 0.30)
				var lbl_2 := 0.85 if (lb_2 == "radbolt_gen" and world.machine_running[li_2] == 1) else 0.0
				if lr_2 > 0.0 or lg_2 > 0.0 or lbl_2 > 0.0:
					_light2d_cones_img.set_pixel(lx_2, ly_2, Color(lr_2, lg_2, lbl_2, 0.0))
		for dp_b in world.duplicants:
			if dp_b.is_bionic and world.in_bounds(dp_b.cell.x, dp_b.cell.y):
				var cur_lc := _light2d_cones_img.get_pixel(dp_b.cell.x, dp_b.cell.y)
				var ba_2 := 0.90 if not dp_b.bionic_lubrication_status.is_empty() else 0.55
				_light2d_cones_img.set_pixel(dp_b.cell.x, dp_b.cell.y, Color(cur_lc.r, cur_lc.g, cur_lc.b, ba_2))
		_light2d_cones_tex.update(_light2d_cones_img)

	# 2t) [morluto/rea Wave2] SimDebugView 8-Stop GPU LUT(_Color0..7) + BuildingToBuildingHeatExchange(0.005)
	if _simdebug_lut8_img != null and _simdebug_lut8_tex != null:
		for sy_8 in range(h):
			for sx_8 in range(w):
				var si_8 := world.idx(sx_8, sy_8)
				var tn_8 := clampf((world.temp_c[si_8] + 30.0) / 430.0, 0.0, 1.0)
				var rn_8 := clampf(world.rads[si_8] / 600.0, 0.0, 1.0)
				var b2b_8 := 0.0
				if not world.building[si_8].is_empty() and sx_8 + 1 < w and not world.building[world.idx(sx_8 + 1, sy_8)].is_empty():
					b2b_8 = clampf(absf(world.temp_c[si_8] - world.temp_c[world.idx(sx_8 + 1, sy_8)]) / 45.0, 0.0, 1.0)
				_simdebug_lut8_img.set_pixel(sx_8, sy_8, Color(tn_8, b2b_8, rn_8, 1.0))
		_simdebug_lut8_tex.update(_simdebug_lut8_img)

func _biome_backwall_element(x: int, y: int) -> String:
	# [morluto/rea Wave 3] SubworldZoneRenderData.GetSubWorldZoneType() 기반 바이옴 배경벽 원소 매핑
	if world != null and world.zone_type.size() == OniWorld.WIDTH * OniWorld.HEIGHT and world.in_bounds(x, y):
		match int(world.zone_type[world.idx(x, y)]):
			1: return "Ice"             # FrozenWastes
			2: return "SlimeMold"       # BoggyMarsh
			3: return "IgneousRock"     # ToxicJungle
			4: return "Fossil"          # OilField
			5: return "Obsidian"        # MagmaCore
			6: return "MaficRock"       # Space
			7: return "SedimentaryRock" # Ocean
			8: return "Rust"            # Rust
			_: return "SandStone"       # Sandstone
	return "SandStone"

func _draw_zone_bg_parallax() -> void:
	if world == null or _zone_bg_node == null or world.zone_type.size() != OniWorld.WIDTH * OniWorld.HEIGHT:
		return
	var c := _zone_bg_node
	var ts := OniWorld.TILE_SIZE
	var dim_world := overlay_mode in ["gas", "pipe", "room", "germ", "logic", "decor", "power", "rad"]
	var base_a := 0.20 if dim_world else 0.44
	for y in range(4, OniWorld.HEIGHT):
		for x in range(OniWorld.WIDTH):
			var i := world.idx(x, y)
			if not world.solid_el[i].is_empty():
				continue
			var zid := int(world.zone_type[i])
			var bspec := OniElements.get_biome_band_spec(zid)
			var ta: Array = bspec.get("tint", [0.34, 0.27, 0.19]) as Array
			var col := Color(float(ta[0]), float(ta[1]), float(ta[2]), base_a)
			if world.zone_border_mask.size() == OniWorld.WIDTH * OniWorld.HEIGHT and world.zone_border_mask[i] == 1:
				col = col.lerp(Color(0.36, 0.22, 0.44, base_a * 1.15), 0.35)
			c.draw_rect(Rect2(x * ts, y * ts, ts, ts), col, true)

func _draw_geyser_eruption_fx() -> void:
	if world == null or _geyser_fx_node == null or world.geyser_instances.is_empty():
		return
	var c := _geyser_fx_node
	var ts := float(OniWorld.TILE_SIZE)
	for g: Dictionary in world.geyser_instances:
		var pos: Vector2i = g["pos"] as Vector2i
		if not world.in_bounds(pos.x, pos.y):
			continue
		var ph := String(g.get("phase", "ERUPT"))
		var el := String(g.get("el", "Steam"))
		var shape := int(g.get("shape", 0))
		var pcol := Color(0.84, 0.94, 1.0, 0.85)
		if el == "Methane":
			pcol = Color(0.98, 0.62, 0.22, 0.88)
		elif el == "Hydrogen":
			pcol = Color(0.92, 0.44, 0.96, 0.88)
		elif el == "ChlorineGas":
			pcol = Color(0.64, 0.96, 0.34, 0.85)
		elif el == "DirtyWater" or el == "Brine":
			pcol = Color(0.42, 0.86, 0.98, 0.86)
		elif el == "Water" or el == "SaltWater":
			pcol = Color(0.32, 0.72, 1.0, 0.86)
		elif el == "CrudeOil":
			pcol = Color(0.42, 0.30, 0.18, 0.82)
		elif shape == 2 or el == "Magma" or el.begins_with("Molten"):
			pcol = Color(1.0, 0.46, 0.12, 0.94)
		var mult_a := 0.88 if ph == "ERUPT" else (0.52 if (ph == "PRE_ERUPT" or ph == "POST_ERUPT") else (0.24 if ph == "IDLE" else 0.14))
		pcol.a = mult_a
		var plume_h := ts * (2.6 if ph == "ERUPT" else (1.5 if (ph == "PRE_ERUPT" or ph == "POST_ERUPT") else 0.8))
		var rect := Rect2((float(pos.x) - 0.35) * ts, (float(pos.y) + 0.8) * ts - plume_h, ts * 1.7, plume_h)
		c.draw_rect(rect, pcol, true)

func _draw() -> void:
	if world == null:
		return

	var ts := OniWorld.TILE_SIZE
	var total_w := OniWorld.WIDTH * ts
	var total_h := OniWorld.HEIGHT * ts
	# 지하 구역 어두운 배경 (y < 4*ts 우주 상공은 Layer -1 oni_space_sky.gdshader가 직접 투과 렌더)
	draw_rect(Rect2(0, 4 * ts, total_w, total_h - 4 * ts), Color(0.05, 0.06, 0.09, 1.0), true)

	var dim_world := overlay_mode in ["gas", "pipe", "room", "germ", "logic", "decor", "power", "rad"]

	# Layer 0: 열린 동굴의 바이옴 천연 배경벽 (우주 y<=3은 oni_space_sky.gdshader, 액체는 Layer 1b oni_water_surface.gdshader 전담)
	for y in range(4, OniWorld.HEIGHT):
		for x in range(OniWorld.WIDTH):
			var i := world.idx(x, y)
			if not world.solid_el[i].is_empty():
				continue
			var rect := Rect2(x * ts, y * ts, ts, ts)
			var bw_el := _biome_backwall_element(x, y)
			var bw_tex := OniMedia.get_element_texture(bw_el)
			var bw_mod := Color(0.14, 0.16, 0.20, 1.0) if dim_world else Color(0.24, 0.28, 0.34, 1.0)
			if bw_tex != null:
				_draw_seamless_tile_on(self, bw_tex, rect, x, y, bw_mod)
			else:
				draw_rect(rect, Color(0.11, 0.14, 0.18, 1.0), true)

func _draw_terrain_foreground() -> void:
	if world == null or _terrain_fg_node == null:
		return
	var c := _terrain_fg_node
	var ts := OniWorld.TILE_SIZE
	var dim_world := overlay_mode in ["gas", "pipe", "room", "germ", "logic", "decor", "power", "rad"]

	# 1) 4x4 월드-연속 심리스 고체 암반 (기체 볼륨 Layer 1 위에서 암반 경계로 완벽 마스킹)
	for y in range(OniWorld.HEIGHT):
		for x in range(OniWorld.WIDTH):
			var i := world.idx(x, y)
			var sol := world.solid_el[i]
			if sol.is_empty():
				continue
			var rect := Rect2(x * ts, y * ts, ts, ts)
			var tex := OniMedia.get_element_texture(sol)
			if tex != null:
				var mod := Color(0.32, 0.36, 0.42, 1.0) if dim_world else Color(1.0, 1.0, 1.0, 1.0)
				if overlay_mode == "temp":
					mod = Color(0.55, 0.58, 0.62, 1.0)
				_draw_seamless_tile_on(c, tex, rect, x, y, mod)
			else:
				var base_c: Color = OniElements.get_element_color(sol)
				if dim_world:
					base_c = base_c.darkened(0.65)
				c.draw_rect(rect, base_c, true)

	# 2) 동굴 유기적 잉크 외곽선, 모서리 챔퍼/라운드 크러스트, 상단 림 하이라이트, 접촉 그림자(AO)
	var ink_c := Color(0.05, 0.07, 0.10, 0.94)
	var seam_c := Color(0.04, 0.06, 0.09, 0.38)
	var ao_c := Color(0.02, 0.03, 0.06, 0.36)
	var rim_c := Color(1.0, 0.97, 0.90, 0.24)
	for y in range(OniWorld.HEIGHT):
		for x in range(OniWorld.WIDTH):
			var i := world.idx(x, y)
			var sol := world.solid_el[i]
			var x0 := float(x * ts)
			var y0 := float(y * ts)
			var x1 := x0 + float(ts)
			var y1 := y0 + float(ts)
			if sol.is_empty():
				var s_up := world.in_bounds(x, y - 1) and not world.solid_el[world.idx(x, y - 1)].is_empty()
				var s_dn := world.in_bounds(x, y + 1) and not world.solid_el[world.idx(x, y + 1)].is_empty()
				var s_lf := world.in_bounds(x - 1, y) and not world.solid_el[world.idx(x - 1, y)].is_empty()
				var s_rt := world.in_bounds(x + 1, y) and not world.solid_el[world.idx(x + 1, y)].is_empty()
				var fillet := 7.0
				if s_up and s_lf:
					c.draw_colored_polygon(PackedVector2Array([Vector2(x0, y0), Vector2(x0 + fillet, y0), Vector2(x0, y0 + fillet)]), ink_c)
				if s_up and s_rt:
					c.draw_colored_polygon(PackedVector2Array([Vector2(x1, y0), Vector2(x1 - fillet, y0), Vector2(x1, y0 + fillet)]), ink_c)
				if s_dn and s_lf:
					c.draw_colored_polygon(PackedVector2Array([Vector2(x0, y1), Vector2(x0 + fillet, y1), Vector2(x0, y1 - fillet)]), ink_c)
				if s_dn and s_rt:
					c.draw_colored_polygon(PackedVector2Array([Vector2(x1, y1), Vector2(x1 - fillet, y1), Vector2(x1, y1 - fillet)]), ink_c)
				continue

			var open_up := world.in_bounds(x, y - 1) and world.solid_el[world.idx(x, y - 1)].is_empty() and world.building[world.idx(x, y - 1)] != "tile" and world.building[world.idx(x, y - 1)] != "insulated_tile"
			var open_dn := world.in_bounds(x, y + 1) and world.solid_el[world.idx(x, y + 1)].is_empty() and world.building[world.idx(x, y + 1)] != "tile" and world.building[world.idx(x, y + 1)] != "insulated_tile"
			var open_lf := world.in_bounds(x - 1, y) and world.solid_el[world.idx(x - 1, y)].is_empty() and world.building[world.idx(x - 1, y)] != "tile" and world.building[world.idx(x - 1, y)] != "insulated_tile"
			var open_rt := world.in_bounds(x + 1, y) and world.solid_el[world.idx(x + 1, y)].is_empty() and world.building[world.idx(x + 1, y)] != "tile" and world.building[world.idx(x + 1, y)] != "insulated_tile"

			if open_up:
				c.draw_line(Vector2(x0, y0 + 1.0), Vector2(x1, y0 + 1.0), ink_c, 2.6)
				c.draw_line(Vector2(x0 + 2.0, y0 + 3.2), Vector2(x1 - 2.0, y0 + 3.2), rim_c, 1.5)
				c.draw_rect(Rect2(x0, y0 - 5.0, float(ts), 5.0), ao_c, true)
			elif world.in_bounds(x, y - 1):
				var up_sol := world.solid_el[world.idx(x, y - 1)]
				if up_sol != sol and not up_sol.is_empty():
					c.draw_line(Vector2(x0, y0), Vector2(x1, y0), seam_c, 1.2)
			if open_dn:
				c.draw_line(Vector2(x0, y1 - 1.0), Vector2(x1, y1 - 1.0), ink_c, 2.8)
				c.draw_rect(Rect2(x0, y1, float(ts), 8.0), Color(0.02, 0.03, 0.06, 0.46), true)
			if open_lf:
				c.draw_line(Vector2(x0 + 1.0, y0), Vector2(x0 + 1.0, y1), ink_c, 2.6)
				c.draw_rect(Rect2(x0 - 5.0, y0, 5.0, float(ts)), ao_c, true)
			elif world.in_bounds(x - 1, y):
				var lf_sol := world.solid_el[world.idx(x - 1, y)]
				if lf_sol != sol and not lf_sol.is_empty():
					c.draw_line(Vector2(x0, y0), Vector2(x0, y1), seam_c, 1.2)
			if open_rt:
				c.draw_line(Vector2(x1 - 1.0, y0), Vector2(x1 - 1.0, y1), ink_c, 2.6)
				c.draw_rect(Rect2(x1, y0, 5.0, float(ts)), ao_c, true)

			var c_bevel := 5.0
			if open_up and open_lf:
				c.draw_colored_polygon(PackedVector2Array([Vector2(x0, y0), Vector2(x0 + c_bevel, y0), Vector2(x0, y0 + c_bevel)]), ink_c)
			if open_up and open_rt:
				c.draw_colored_polygon(PackedVector2Array([Vector2(x1, y0), Vector2(x1 - c_bevel, y0), Vector2(x1, y0 + c_bevel)]), ink_c)
			if open_dn and open_lf:
				c.draw_colored_polygon(PackedVector2Array([Vector2(x0, y1), Vector2(x0 + c_bevel, y1), Vector2(x0, y1 - c_bevel)]), ink_c)
			if open_dn and open_rt:
				c.draw_colored_polygon(PackedVector2Array([Vector2(x1, y1), Vector2(x1 - c_bevel, y1), Vector2(x1, y1 - c_bevel)]), ink_c)

	# 3) Klei 16상태 비트마스크 오토타일 (Down=1, Right=2, Left=4, Up=8 -> col=mask%4, row=mask/4)
	for y in range(OniWorld.HEIGHT):
		for x in range(OniWorld.WIDTH):
			var i := world.idx(x, y)
			var b := world.building[i]
			if not (b in ["tile", "insulated_tile", "bunker_tile", "metal_tile", "glass_tile", "airflow_tile", "mesh_tile", "carpet_tile", "plastic_tile"]):
				continue
			var rect := Rect2(x * ts, y * ts, ts, ts)
			var mod := Color(0.46, 0.50, 0.56, 1.0) if dim_world else Color(1.0, 1.0, 1.0, 1.0)
			var btex := OniMedia.get_building_texture(b)
			if btex != null and btex.get_width() >= 128 and btex.get_height() >= 128:
				var dn_same := world.in_bounds(x, y + 1) and world.building[world.idx(x, y + 1)] == b
				var rt_same := world.in_bounds(x + 1, y) and world.building[world.idx(x + 1, y)] == b
				var lf_same := world.in_bounds(x - 1, y) and world.building[world.idx(x - 1, y)] == b
				var up_same := world.in_bounds(x, y - 1) and world.building[world.idx(x, y - 1)] == b
				var mask := (1 if dn_same else 0) | (2 if rt_same else 0) | (4 if lf_same else 0) | (8 if up_same else 0)
				var cell_w := float(btex.get_width()) / 4.0
				var cell_h := float(btex.get_height()) / 4.0
				var col_i: int = mask & 3
				var row_i: int = mask >> 2
				var src := Rect2(float(col_i) * cell_w, float(row_i) * cell_h, cell_w, cell_h)
				# Klei BlockTileRenderer 208/140 오버행 비율에 맞춰 인접 타일이 빈틈없이 하나로 융합
				var dst := rect.grow(float(ts) * 0.235)
				c.draw_texture_rect_region(btex, dst, src, mod)
			elif btex != null:
				c.draw_texture_rect(btex, rect, false, mod)
			else:
				c.draw_rect(rect, Color(0.56, 0.60, 0.66, 1.0) if b == "tile" else Color(0.72, 0.62, 0.48, 1.0), true)

func _draw_seamless_tile_on(c: Node2D, tex: Texture2D, rect: Rect2, gx: int, gy: int, mod: Color) -> void:
	var tw := tex.get_width()
	var th := tex.get_height()
	if tw >= 128 and th >= 128:
		var sub_w := float(tw) / 4.0
		var sub_h := float(th) / 4.0
		var src := Rect2(float(gx % 4) * sub_w, float(gy % 4) * sub_h, sub_w, sub_h)
		c.draw_texture_rect_region(tex, rect, src, mod)
	else:
		c.draw_texture_rect(tex, rect, false, mod)

func _draw_foreground() -> void:
	if world == null or _fg_node == null:
		return
	var ts := OniWorld.TILE_SIZE

	# 기본 모드에서는 배경 전선/배관을 건물 뒤에 아주 은은하게 표시 (시야 방해 제거)
	if overlay_mode != "pipe":
		_draw_conduit_layers_on(_fg_node, ts, false)

	# 건물 (접촉 그림자 + 원작 KAnim 스프라이트)
	for y in range(OniWorld.HEIGHT):
		for x in range(OniWorld.WIDTH):
			var i := world.idx(x, y)
			var b := world.building[i]
			if not b.is_empty() and not (b in ["tile", "insulated_tile", "bunker_tile", "metal_tile", "glass_tile", "airflow_tile", "mesh_tile", "carpet_tile", "plastic_tile"]):
				_draw_building_on(_fg_node, x, y, i, b, ts)

	# 컨베이어 광물 패킷 & 우주 낙하 운석우
	_draw_conveyor_packets_on(_fg_node, ts)
	_draw_meteors_on(_fg_node, ts)

	# 자율 청소 로봇 스위피(SweepBot) + 생물(해치·푸프·빛벌레·드레코 등) & 대원
	var sb_tex := OniMedia.get_building_sprite("sweep_bot", int(floor(_anim_time * 5.0)) % 2 == 1)
	for sb: Dictionary in world.sweep_bots:
		var sbx := (float(sb.get("x", 24.0)) + 0.5) * float(ts)
		var sby := float(int(sb.get("y", 16))) * float(ts)
		var sdir := float(sb.get("dir", 1.0))
		_fg_node.draw_rect(Rect2(sbx - 9.0, sby + float(ts) - 3.0, 18.0, 3.5), Color(0.02, 0.03, 0.05, 0.42), true)
		if sb_tex != null:
			var ssz := 24.0
			var sty := sby + float(ts) - ssz + 1.5
			if sdir < 0.0:
				_fg_node.draw_texture_rect(sb_tex, Rect2(sbx + ssz * 0.5, sty, -ssz, ssz), false)
			else:
				_fg_node.draw_texture_rect(sb_tex, Rect2(sbx - ssz * 0.5, sty, ssz, ssz), false)
		else:
			_fg_node.draw_rect(Rect2(sbx - 8.0, sby + float(ts) - 10.0, 16.0, 8.0), Color(0.82, 0.86, 0.92, 1.0), true)
		_fg_node.draw_circle(Vector2(sbx + sdir * 4.0, sby + float(ts) - 9.0), 2.0, Color(0.32, 0.96, 1.0, 0.95))
	for cr: Dictionary in world.critters:
		_draw_critter_on(_fg_node, cr, ts)
	for dupe in world.duplicants:
		_draw_duplicant_on(_fg_node, dupe, ts)

	# 비발광 먼지 파티클 (발광 파티클·빛 원뿔·연기는 Layer 5 _fx_add_node가 Klei/BloomedParticleShader로 가산 렌더)
	_draw_fx_particles_on(_fg_node)

func _draw_fx_add() -> void:
	if world == null or _fx_add_node == null:
		return
	var c := _fx_add_node
	var ts := OniWorld.TILE_SIZE
	var cone_tex := OniMedia.get_shader_texture("light_cone")
	var spark_tex := OniMedia.get_shader_texture("sparkle_strip")
	var smoke_tex := OniMedia.get_shader_texture("smoke_trail")
	var drip_tex := OniMedia.get_shader_texture("falling_water")
	var bub_tex := OniMedia.get_shader_texture("liquid_bubbles")

	if overlay_mode == "normal":
		# 1) Klei LightCone 원뿔 스포트라이트 (가동 천장 조명)
		if cone_tex != null:
			for y in range(1, OniWorld.HEIGHT - 1):
				for x in range(1, OniWorld.WIDTH - 1):
					var i := world.idx(x, y)
					if world.building[i] == "ceiling_light" and world.machine_running[i] == 1:
						var lcx := (float(x) + 0.5) * float(ts)
						var lcy := (float(y) + 0.35) * float(ts)
						c.draw_texture_rect(cone_tex, Rect2(lcx - 58.0, lcy, 116.0, 96.0), false, Color(1.0, 0.94, 0.62, 0.36))

		# 2) Klei sparkle_strip (4프레임 애니메이션) — 인쇄기·빛벌레·플라네타륨 반짝임
		if spark_tex != null:
			var fw := float(spark_tex.get_width()) / 4.0
			var fh := float(spark_tex.get_height())
			var f_pod := int(floor(_anim_time * 5.0)) % 4
			var pod_c := Vector2(24.0 * float(ts), 15.6 * float(ts))
			c.draw_texture_rect_region(spark_tex, Rect2(pod_c.x - 16.0, pod_c.y - 16.0, 32.0, 32.0), Rect2(float(f_pod) * fw, 0.0, fw, fh), Color(0.45, 0.94, 1.0, 0.55))
			for cr: Dictionary in world.critters:
				if String(cr["id"]) == "critter_lightbug":
					var cp: Vector2 = cr["pos"]
					var lx := (cp.x + 0.5) * float(ts)
					var ly := (cp.y + 0.5) * float(ts) - 5.0
					var f_lb := int(floor(_anim_time * 7.0 + cp.x)) % 4
					c.draw_texture_rect_region(spark_tex, Rect2(lx - 14.0, ly - 14.0, 28.0, 28.0), Rect2(float(f_lb) * fw, 0.0, fw, fh), Color(1.0, 0.92, 0.45, 0.62))

		# 3) 로켓 분사 및 운석 플라즈마 smoke_trail 가산
		if smoke_tex != null and world.rocket_state in ["LAUNCHING", "LANDING"]:
			var rcx := 23.5 * float(ts)
			var rcy := 4.2 * float(ts) + world.rocket_y_offset
			var pulse := 0.85 + 0.15 * sin(_anim_time * 30.0)
			c.draw_texture_rect(smoke_tex, Rect2(rcx - 42.0, rcy, 84.0, 44.0 * pulse), false, Color(1.0, 0.62, 0.18, 0.62))

	# 3b) 고에너지 입자 래드볼트(HighEnergyParticle 50 HEP) 가산 플라즈마 광탄 & 꼬리
	for rb: Dictionary in world.radbolts:
		var rbp: Vector2 = rb["pos"]
		var rbv: Vector2 = rb["vel"]
		var rpx := (rbp.x + 0.5) * float(ts)
		var rpy := (rbp.y + 0.5) * float(ts)
		var rdir := rbv.normalized() if rbv.length_squared() > 0.01 else Vector2(1.0, 0.0)
		var rperp := Vector2(-rdir.y, rdir.x)
		var rhead := Vector2(rpx, rpy)
		c.draw_colored_polygon(PackedVector2Array([rhead + rperp * 5.0, rhead - rperp * 5.0, rhead - rdir * 28.0]), Color(0.28, 1.0, 0.34, 0.58))
		c.draw_circle(rhead, 8.5, Color(0.32, 1.0, 0.38, 0.45))
		c.draw_circle(rhead, 4.5, Color(0.84, 1.0, 0.78, 0.96))
		if spark_tex != null:
			var fw_r := float(spark_tex.get_width()) / 4.0
			var fh_r := float(spark_tex.get_height())
			var fi_r := int(floor(_anim_time * 12.0)) % 4
			c.draw_texture_rect_region(spark_tex, Rect2(rhead.x - 12.0, rhead.y - 12.0, 24.0, 24.0), Rect2(float(fi_r) * fw_r, 0.0, fw_r, fh_r), Color(0.45, 1.0, 0.38, 0.85))

	# 4) 실시간 가산 이펙트 파티클 (스파크·버블·물방울·연기·버스트)
	for p: Dictionary in _fx_particles:
		var kind := String(p["kind"])
		if kind == "dust":
			continue
		var pos: Vector2 = p["pos"]
		var ratio := clampf(float(p["life"]) / maxf(0.01, float(p["max_life"])), 0.0, 1.0)
		var col: Color = p["color"]
		var pc := Color(col.r, col.g, col.b, col.a * ratio)
		if kind == "spark" and spark_tex != null:
			var fw := float(spark_tex.get_width()) / 4.0
			var fh := float(spark_tex.get_height())
			var fi := int(floor((1.0 - ratio) * 4.0)) % 4
			var r := 6.0 + (1.0 - ratio) * 5.0
			c.draw_texture_rect_region(spark_tex, Rect2(pos.x - r, pos.y - r, r * 2.0, r * 2.0), Rect2(float(fi) * fw, 0.0, fw, fh), pc)
		elif kind == "smoke" and smoke_tex != null:
			var rw := 18.0 + (1.0 - ratio) * 26.0
			var rh := 10.0 + (1.0 - ratio) * 14.0
			c.draw_texture_rect(smoke_tex, Rect2(pos.x - rw * 0.5, pos.y - rh * 0.5, rw, rh), false, Color(pc.r, pc.g, pc.b, pc.a * 0.72))
		elif kind == "drip" and drip_tex != null:
			var r := 5.5 + (1.0 - ratio) * 3.0
			c.draw_texture_rect(drip_tex, Rect2(pos.x - r, pos.y - r, r * 2.0, r * 2.0), false, pc)
		elif kind == "bubble" and bub_tex != null:
			var r := 5.0 + (1.0 - ratio) * 5.5
			c.draw_texture_rect(bub_tex, Rect2(pos.x - r, pos.y - r, r * 2.0, r * 2.0), false, Color(pc.r, pc.g, pc.b, pc.a * 0.85))
		elif kind == "burst" and spark_tex != null:
			var fw := float(spark_tex.get_width()) / 4.0
			var fh := float(spark_tex.get_height())
			var fi := int(floor((1.0 - ratio) * 4.0)) % 4
			var r := 10.0 + (1.0 - ratio) * 14.0
			c.draw_texture_rect_region(spark_tex, Rect2(pos.x - r, pos.y - r, r * 2.0, r * 2.0), Rect2(float(fi) * fw, 0.0, fw, fh), pc)

func _draw_overlay_front() -> void:
	if world == null or _conduit_fg_node == null:
		return
	var ts := OniWorld.TILE_SIZE

	# 방(M) 오버레이: 구획된 원작 방(막사/식당/화장실/연구실/발전실) 색상 채움 + 중앙 배지
	if overlay_mode == "room":
		for y in range(1, OniWorld.HEIGHT - 1):
			for x in range(1, OniWorld.WIDTH - 1):
				var rid: int = world.room_id[world.idx(x, y)]
				if rid >= 0 and rid < world.rooms_list.size():
					var rc: Color = world.rooms_list[rid]["color"]
					var rrect := Rect2(x * ts, y * ts, ts, ts)
					_conduit_fg_node.draw_rect(rrect, Color(rc.r, rc.g, rc.b, 0.34), true)
					_conduit_fg_node.draw_rect(rrect, Color(rc.r, rc.g, rc.b, 0.65), false, 1.0)
		var rfont := ThemeDB.fallback_font
		if rfont != null:
			for rm: Dictionary in world.rooms_list:
				var cpos: Vector2 = rm["center"]
				var bx := cpos.x * float(ts)
				var by := cpos.y * float(ts)
				var mor: int = int(rm["morale"])
				var lbl := "%s (%d칸%s)" % [String(rm["name_ko"]), int(rm["size"]), (" · 사기+%d" % mor) if mor > 0 else ""]
				var bw := maxf(108.0, float(lbl.length()) * 8.5 + 16.0)
				var bcol: Color = rm["color"]
				_conduit_fg_node.draw_rect(Rect2(bx - bw * 0.5, by - 11.0, bw, 22.0), Color(0.05, 0.08, 0.13, 0.88), true)
				_conduit_fg_node.draw_rect(Rect2(bx - bw * 0.5, by - 11.0, bw, 22.0), Color(bcol.r, bcol.g, bcol.b, 0.95), false, 1.5)
				_conduit_fg_node.draw_string(rfont, Vector2(bx - bw * 0.5 + 6.0, by + 4.0), lbl, HORIZONTAL_ALIGNMENT_CENTER, int(bw - 12.0), 11, Color(0.98, 0.99, 1.0, 1.0))

	# 세균(J) 오버레이: GPU Klei/Stipple(Layer 8) 위에 선명한 부유 포자 핵만 보강
	if overlay_mode == "germ":
		for y in range(1, OniWorld.HEIGHT - 1):
			for x in range(1, OniWorld.WIDTH - 1):
				var i := world.idx(x, y)
				var gc := world.germ_count[i]
				if gc < 20.0:
					continue
				var gt := world.germ_type[i]
				var dens := clampf(gc / 90000.0, 0.20, 0.95)
				var gcol := Color(0.76, 0.96, 0.22, dens) if gt == "SlimeLung" else Color(0.28, 0.94, 0.42, dens)
				var rect := Rect2(x * ts, y * ts, ts, ts)
				for k in range(2):
					var ang := _anim_time * (1.8 + float(k) * 0.5) + float(x * 7 + y * 13 + k * 5)
					var gx := rect.position.x + 16.0 + cos(ang) * (6.0 + float(k) * 2.5)
					var gy := rect.position.y + 16.0 + sin(ang * 1.2) * (6.0 + float(k) * 2.0)
					_conduit_fg_node.draw_circle(Vector2(gx, gy), 2.2 + dens * 1.4, Color(gcol.r, gcol.g, gcol.b, 0.85))

	# 배관(P) 오버레이: 라이트맵 위에서 선명하게 전선·액체관·기체관·패킷 표시
	if overlay_mode == "pipe":
		_draw_conduit_layers_on(_conduit_fg_node, ts, true)

	# 전력망(E) 오버레이: 황금 발광 전력선 (과부하 회로 크림슨 점멸) + 발전기/소비기/배터리 노드 + 실시간 부하(W) 배지
	if overlay_mode == "power":
		var pdirs: Array[Vector2i] = [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
		var ov_pulse := 0.55 + 0.45 * sin(_anim_time * 10.0)
		for y in range(1, OniWorld.HEIGHT - 1):
			for x in range(1, OniWorld.WIDTH - 1):
				var i := world.idx(x, y)
				var b := world.building[i]
				var is_pw := world.has_wire[i] == 1
				var is_gen := b in ["generator", "coal_gen", "wood_burner", "natgas_gen", "hydrogen_gen", "steam_turbine", "solar_panel", "petrol_gen"]
				var is_con := b in ["diffuser", "deodorizer", "rust_deoxidizer", "electrolyzer", "co2_skimmer", "water_sieve", "desalinator", "fridge", "radbolt_gen", "power_transformer", "ceiling_light", "sun_lamp", "microbe_musher", "electric_grill", "thermo_aquatuner", "thermo_regulator", "metal_refinery", "glass_forge", "oxylite_refinery", "molecular_forge", "fertilizer_maker", "ethanol_distiller", "algae_distiller", "geotuner", "oil_refinery", "polymer_press", "rock_crusher", "missile_fabricator", "meteor_blaster", "liquid_pump", "gas_pump", "liquid_shutoff", "gas_shutoff", "solid_shutoff", "research_station", "super_computer", "planetarium", "telescope", "auto_sweeper", "sweep_station", "incubator", "space_scanner", "bunker_door", "massage_table", "jukebot", "arcade_cabinet", "espresso_machine", "wind_tunnel", "soda_fountain", "juicer", "sauna", "hottub", "gas_filter", "liquid_filter", "suit_maker", "suit_dock", "jetsuit_dock", "oxygen_dock", "travel_tube_entrance"]
				var is_bat := b == "battery" or b == "smart_battery"
				if not is_pw and not is_gen and not is_con and not is_bat:
					continue
				var cx := float(x * ts) + float(ts) * 0.5
				var cy := float(y * ts) + float(ts) * 0.5
				var is_ov := world.overloaded_cells[i] == 1
				var wtier := int(world.wire_tier[i])
				var base_wc := Color(1.0, 0.45, 0.16, 0.98) if wtier >= 3 else (Color(0.32, 0.94, 1.0, 0.96) if wtier == 2 else Color(1.0, 0.84, 0.22, 0.96))
				var wc := Color(1.0, 0.22, 0.22, ov_pulse) if is_ov else base_wc
				var ww := 6.6 if wtier >= 3 else (5.0 if wtier == 2 else 4.2)
				if is_pw:
					_conduit_fg_node.draw_circle(Vector2(cx, cy), 4.8 if wtier >= 3 else 3.6, wc)
					for d: Vector2i in pdirs:
						var nx: int = x + d.x
						var ny: int = y + d.y
						if world.in_bounds(nx, ny):
							var ni := world.idx(nx, ny)
							if world._is_power_node(ni):
								var p1 := Vector2(cx, cy)
								var p2 := Vector2(cx + float(d.x) * float(ts) * 0.5, cy + float(d.y) * float(ts) * 0.5)
								_conduit_fg_node.draw_line(p1, p2, wc, ww)
								if world.power_produced_w > 1.0 and (d.x > 0 or d.y > 0):
									var efrac := fmod(_anim_time * 1.8 + float(x + y) * 0.23, 1.0)
									_conduit_fg_node.draw_circle(p1.lerp(p2, efrac), 2.3, Color(1.0, 0.98, 0.72, 0.96))
				if is_gen or is_con or is_bat:
					var nc := Color(0.28, 0.96, 0.48, 0.96) if is_gen else (Color(0.36, 0.86, 1.0, 0.96) if is_con else Color(1.0, 0.92, 0.34, 0.96))
					_conduit_fg_node.draw_circle(Vector2(cx, cy), 7.0, Color(0.05, 0.08, 0.12, 0.92))
					_conduit_fg_node.draw_circle(Vector2(cx, cy), 4.6, nc)
					_conduit_fg_node.draw_arc(Vector2(cx, cy), 7.0, 0.0, TAU, 14, nc, 1.4)
		var pfont := ThemeDB.fallback_font
		if pfont != null:
			var ov_tag := " [과부하!]" if world.circuit_overloaded else ""
			var plbl := "전력망 최대 %.0f/1000W%s (발전 %.0fW · 태양 %.0f%% · 축전 %.1fkJ)" % [world.max_circuit_load_w, ov_tag, world.power_produced_w, world.get_solar_factor() * 100.0, world.total_battery_j / 1000.0]
			var bx := 24.0 * float(ts)
			var by := 13.4 * float(ts)
			var bborder := Color(1.0, 0.25, 0.25, 0.96) if world.circuit_overloaded else Color(1.0, 0.84, 0.22, 0.92)
			_conduit_fg_node.draw_rect(Rect2(bx - 185.0, by - 12.0, 370.0, 24.0), Color(0.06, 0.09, 0.14, 0.92), true)
			_conduit_fg_node.draw_rect(Rect2(bx - 185.0, by - 12.0, 370.0, 24.0), bborder, false, 1.5)
			_conduit_fg_node.draw_string(pfont, Vector2(bx - 178.0, by + 4.0), plbl, HORIZONTAL_ALIGNMENT_CENTER, 356, 10, Color(1.0, 0.96, 0.78, 1.0))

	# 자동화(L) 오버레이: ONI 네온 초록(활성)/크림슨 빨강(대기) 논리 회로 리본 + 게이트 진리표 배지(AND/OR/NOT/BUF/ALM)
	if overlay_mode == "logic":
		var ldirs: Array[Vector2i] = [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
		var lfont := ThemeDB.fallback_font
		for y in range(1, OniWorld.HEIGHT - 1):
			for x in range(1, OniWorld.WIDTH - 1):
				var i := world.idx(x, y)
				var is_lw := world.has_logic_wire[i] == 1
				var b := world.building[i]
				var is_lb := b in ["smart_battery", "smart_storage", "logic_bridge", "logic_demultiplexer", "gantry", "atmo_sensor", "thermo_sensor", "wattage_sensor", "time_sensor", "germ_sensor", "hydro_sensor", "critter_sensor", "motion_sensor", "light_sensor", "liquid_element_sensor", "gas_element_sensor", "conveyor_element_sensor", "pixel_pack", "mech_door", "space_scanner", "bunker_door", "liquid_shutoff", "gas_shutoff", "solid_shutoff", "logic_switch", "logic_and", "logic_or", "logic_not", "logic_xor", "logic_buffer", "logic_filter", "memory_toggle", "logic_counter", "logic_multiplexer", "logic_alarm"]
				if not is_lw and not is_lb:
					continue
				var sig := world.logic_signal[i] == 1
				var lc := Color(0.22, 0.98, 0.44, 0.96) if sig else Color(0.98, 0.24, 0.30, 0.96)
				var cx := float(x * ts) + float(ts) * 0.5
				var cy := float(y * ts) + float(ts) * 0.5
				if is_lw:
					_conduit_fg_node.draw_circle(Vector2(cx, cy), 4.0, lc)
					for d: Vector2i in ldirs:
						var nx: int = x + d.x
						var ny: int = y + d.y
						if world.in_bounds(nx, ny):
							var ni := world.idx(nx, ny)
							if world._is_logic_node(ni) or world.building[ni] in ["generator", "coal_gen", "petrol_gen", "hydrogen_gen", "diffuser", "electrolyzer", "co2_skimmer", "thermo_aquatuner"]:
								_conduit_fg_node.draw_line(Vector2(cx, cy), Vector2(cx + float(d.x) * float(ts) * 0.5, cy + float(d.y) * float(ts) * 0.5), lc, 4.2)
				if is_lb:
					_conduit_fg_node.draw_circle(Vector2(cx, cy), 8.0, Color(0.05, 0.08, 0.12, 0.94))
					_conduit_fg_node.draw_circle(Vector2(cx, cy), 5.2, lc)
					_conduit_fg_node.draw_arc(Vector2(cx, cy), 8.0, 0.0, TAU, 14, Color(0.95, 0.98, 1.0, 0.9), 1.5)
					if lfont != null:
						var gtag := ""
						if b == "logic_and":
							gtag = "AND"
						elif b == "logic_or":
							gtag = "OR"
						elif b == "logic_not":
							gtag = "NOT"
						elif b == "logic_xor":
							gtag = "XOR"
						elif b == "logic_buffer":
							gtag = "BUF%.0f" % world.logic_buffer_timer[i] if world.logic_buffer_timer[i] > 0.1 else "BUF"
						elif b == "logic_filter":
							gtag = "FLT%.0f" % world.logic_filter_timer[i] if world.logic_filter_timer[i] > 0.1 else "FLT"
						elif b == "liquid_shutoff" or b == "gas_shutoff":
							gtag = "VLV"
						elif b == "logic_alarm":
							gtag = "ALM"
						elif b == "logic_switch":
							gtag = "SW"
						elif b == "wattage_sensor":
							gtag = "WAT"
						elif b == "time_sensor":
							gtag = "TMR"
						elif b == "germ_sensor":
							gtag = "GRM"
						elif b == "memory_toggle":
							gtag = "MEM"
						elif b == "logic_counter":
							gtag = "CNT%d" % int(world.counter_val[i])
						elif b == "hydro_sensor":
							gtag = "HYD"
						elif b == "critter_sensor":
							gtag = "CRT"
						elif b == "motion_sensor":
							gtag = "MOT"
						elif b == "light_sensor":
							gtag = "LUX"
						elif b == "solid_shutoff":
							gtag = "SVL"
						elif b == "logic_multiplexer":
							gtag = "MUX"
						elif b == "liquid_element_sensor":
							gtag = "LES"
						elif b == "gas_element_sensor":
							gtag = "GES"
						elif b == "conveyor_element_sensor":
							gtag = "CES"
						elif b == "pixel_pack":
							gtag = "PXL"
						elif b == "smart_storage":
							gtag = "SST"
						elif b == "logic_bridge":
							gtag = "LBR"
						elif b == "logic_demultiplexer":
							gtag = "DMX"
						elif b == "gantry":
							gtag = "GNT"
						if not gtag.is_empty():
							_conduit_fg_node.draw_rect(Rect2(cx - 15.0, cy - 19.0, 30.0, 12.0), Color(0.05, 0.08, 0.14, 0.92), true)
							_conduit_fg_node.draw_string(lfont, Vector2(cx - 14.0, cy - 10.0), gtag, HORIZONTAL_ALIGNMENT_CENTER, 28, 8, lc)

	# 장식(K) 오버레이: ONI 에메랄드 녹색(고장식) ↔ 크림슨 적색(저해 장식) 히트맵
	if overlay_mode == "decor":
		for y in range(1, OniWorld.HEIGHT - 1):
			for x in range(1, OniWorld.WIDTH - 1):
				if world.is_solid_cell(x, y):
					continue
				var dv := world.decor_val[world.idx(x, y)]
				if absf(dv) < 1.5:
					continue
				var rect := Rect2(x * ts, y * ts, ts, ts)
				if dv > 0.0:
					var k := clampf(dv / 55.0, 0.16, 0.72)
					_conduit_fg_node.draw_rect(rect, Color(0.20, 0.92, 0.52, k * 0.68), true)
				else:
					var k := clampf(-dv / 40.0, 0.16, 0.72)
					_conduit_fg_node.draw_rect(rect, Color(0.96, 0.24, 0.28, k * 0.68), true)

	# 방사선(X) 오버레이: GPU 체렌코프 방사장(Layer 8) 위에 발원지 파동 링 + 안내 배지 표시
	if overlay_mode == "rad":
		for y in range(1, OniWorld.HEIGHT - 1):
			for x in range(1, OniWorld.WIDTH - 1):
				var b := world.building[world.idx(x, y)]
				if b == "wheezewort" or b == "planetarium" or b == "radbolt_gen":
					var wc := Vector2((float(x) + 0.5) * float(ts), (float(y) + 0.5) * float(ts))
					var rad_r := 18.0 + fmod(_anim_time * 36.0, 62.0)
					var a := clampf(1.0 - rad_r / 82.0, 0.0, 0.75)
					_conduit_fg_node.draw_arc(wc, rad_r, 0.0, TAU, 24, Color(0.55, 1.0, 0.36, a), 2.0)
		var rfont2 := ThemeDB.fallback_font
		if rfont2 != null:
			var bx := 24.0 * float(ts)
			var by := 12.6 * float(ts)
			_conduit_fg_node.draw_rect(Rect2(bx - 160.0, by - 12.0, 320.0, 24.0), Color(0.04, 0.10, 0.08, 0.92), true)
			_conduit_fg_node.draw_rect(Rect2(bx - 160.0, by - 12.0, 320.0, 24.0), Color(0.45, 1.0, 0.35, 0.92), false, 1.5)
			_conduit_fg_node.draw_string(rfont2, Vector2(bx - 154.0, by + 4.0), "방사선(X): 우주 260rad(벙커 차폐) · 씨근풀 480rad · 플라네타륨 110rad", HORIZONTAL_ALIGNMENT_CENTER, 308, 10, Color(0.84, 1.0, 0.72, 1.0))

	# 채굴 / 건설 / 해체 / 닦기 지시 + 우선순위 배지 오버레이
	var efont := ThemeDB.fallback_font
	for y in range(OniWorld.HEIGHT):
		for x in range(OniWorld.WIDTH):
			var i := world.idx(x, y)
			var rect := Rect2(x * ts, y * ts, ts, ts)
			var has_err := false
			if world.dig_order[i] == 1:
				has_err = true
				_conduit_fg_node.draw_rect(rect.grow(-2), Color(0.98, 0.62, 0.20, 0.25), true)
				_conduit_fg_node.draw_rect(rect.grow(-2), Color(1.0, 0.70, 0.24, 0.95), false, 2.0)
				_conduit_fg_node.draw_line(rect.position + Vector2(6, 6), rect.end - Vector2(6, 6), Color(1.0, 0.75, 0.30, 0.85), 2.0)
				_conduit_fg_node.draw_line(Vector2(rect.end.x - 6, rect.position.y + 6), Vector2(rect.position.x + 6, rect.end.y - 6), Color(1.0, 0.75, 0.30, 0.85), 2.0)
				if world.dig_progress[i] > 0.01:
					# Klei/Substance _DigMap 4단계 암반 균열 오버레이
					var dp := clampf(world.dig_progress[i], 0.0, 1.0)
					var cr_col := Color(0.06, 0.05, 0.04, 0.75 + 0.22 * dp)
					var cc := rect.get_center()
					_conduit_fg_node.draw_line(cc, cc + Vector2(-8, -9) * dp, cr_col, 1.8)
					if dp > 0.25:
						_conduit_fg_node.draw_line(cc, cc + Vector2(9, -6) * dp, cr_col, 1.8)
						_conduit_fg_node.draw_line(cc + Vector2(-4, -5) * dp, cc + Vector2(-11, 2) * dp, cr_col, 1.4)
					if dp > 0.55:
						_conduit_fg_node.draw_line(cc, cc + Vector2(7, 10) * dp, cr_col, 2.0)
						_conduit_fg_node.draw_line(cc, cc + Vector2(-9, 8) * dp, cr_col, 1.8)
					if dp > 0.80:
						_conduit_fg_node.draw_rect(rect.grow(-4), Color(1.0, 0.92, 0.68, 0.18), true)
					_conduit_fg_node.draw_rect(Rect2(rect.position.x + 3, rect.end.y - 6, (ts - 6) * dp, 4), Color(1.0, 0.85, 0.25, 1.0), true)

			var bo := world.build_order[i]
			if not bo.is_empty():
				has_err = true
				var bc: Color = OniElements.get_building(bo).get("color", Color(0.4, 0.8, 1.0))
				_conduit_fg_node.draw_rect(rect.grow(-2), Color(bc.r, bc.g, bc.b, 0.28), true)
				_conduit_fg_node.draw_rect(rect.grow(-2), Color(0.45, 0.88, 1.0, 0.95), false, 2.0)
				if world.build_progress[i] > 0.01:
					_conduit_fg_node.draw_rect(Rect2(rect.position.x + 3, rect.end.y - 6, (ts - 6) * clampf(world.build_progress[i], 0.0, 1.0), 4), Color(0.35, 0.95, 0.55, 1.0), true)

			if world.deconstruct_order[i] == 1:
				has_err = true
				_conduit_fg_node.draw_rect(rect.grow(-2), Color(0.98, 0.24, 0.28, 0.28), true)
				_conduit_fg_node.draw_rect(rect.grow(-2), Color(1.0, 0.32, 0.34, 0.96), false, 2.0)
				_conduit_fg_node.draw_line(rect.position + Vector2(5, 5), rect.end - Vector2(5, 5), Color(1.0, 0.42, 0.42, 0.92), 2.2)
				_conduit_fg_node.draw_line(Vector2(rect.end.x - 5, rect.position.y + 5), Vector2(rect.position.x + 5, rect.end.y - 5), Color(1.0, 0.42, 0.42, 0.92), 2.2)
				if world.deconstruct_progress[i] > 0.01:
					_conduit_fg_node.draw_rect(Rect2(rect.position.x + 3, rect.end.y - 6, (ts - 6) * clampf(world.deconstruct_progress[i], 0.0, 1.0), 4), Color(1.0, 0.35, 0.35, 1.0), true)

			if world.mop_order[i] == 1:
				has_err = true
				_conduit_fg_node.draw_rect(rect.grow(-2), Color(0.20, 0.84, 0.98, 0.26), true)
				_conduit_fg_node.draw_rect(rect.grow(-2), Color(0.32, 0.94, 1.0, 0.95), false, 2.0)
				_conduit_fg_node.draw_line(rect.position + Vector2(5, 20), rect.position + Vector2(14, 15), Color(0.55, 0.96, 1.0, 0.95), 2.0)
				_conduit_fg_node.draw_line(rect.position + Vector2(14, 15), rect.position + Vector2(26, 20), Color(0.55, 0.96, 1.0, 0.95), 2.0)
				if world.mop_progress[i] > 0.01:
					_conduit_fg_node.draw_rect(Rect2(rect.position.x + 3, rect.end.y - 6, (ts - 6) * clampf(world.mop_progress[i], 0.0, 1.0), 4), Color(0.32, 0.96, 1.0, 1.0), true)

			if has_err and efont != null and int(world.tile_priority[i]) != 5:
				var pval := int(world.tile_priority[i])
				var pcol := Color(1.0, 0.35, 0.25, 0.95) if pval >= 8 else (Color(1.0, 0.84, 0.28, 0.95) if pval >= 6 else Color(0.68, 0.78, 0.88, 0.92))
				_conduit_fg_node.draw_rect(Rect2(rect.position.x + 1, rect.position.y + 1, 12, 12), Color(0.05, 0.08, 0.12, 0.90), true)
				_conduit_fg_node.draw_string(efont, Vector2(rect.position.x + 3, rect.position.y + 10), str(pval), HORIZONTAL_ALIGNMENT_LEFT, 10, 9, pcol)

			# Klei/StatusItem 건물 부유 상태 배지 (과열/파손/침수/무전력/연료) + 손상 HP 바
			if not world.building[i].is_empty():
				if world.building_hp[i] < 99.0:
					var hpr := clampf(world.building_hp[i] / 100.0, 0.0, 1.0)
					_conduit_fg_node.draw_rect(Rect2(rect.position.x + 3, rect.position.y + 1, ts - 6, 4), Color(0.08, 0.06, 0.08, 0.92), true)
					_conduit_fg_node.draw_rect(Rect2(rect.position.x + 3, rect.position.y + 1, (ts - 6) * hpr, 4), Color(1.0, 0.32, 0.24, 1.0) if hpr < 0.4 else Color(1.0, 0.76, 0.24, 1.0), true)
				var bst := world.building_status[i]
				if not bst.is_empty() and bst != "OVERPRESSURE" and efont != null:
					var st_txt := "과열!" if bst == "OVERHEAT" else ("파손!" if bst == "BROKEN" else ("침수" if bst == "FLOODED" else ("무전력" if bst == "NO_POWER" else "연료")))
					var st_col := Color(1.0, 0.28, 0.22, 0.96) if (bst == "OVERHEAT" or bst == "BROKEN") else (Color(0.32, 0.78, 1.0, 0.95) if bst == "FLOODED" else Color(1.0, 0.80, 0.22, 0.95))
					var bob_s := sin(_anim_time * 5.0 + float(x)) * 1.5
					var srect_b := Rect2(rect.position.x - 2.0, rect.position.y - 14.0 + bob_s, 36.0, 12.0)
					_conduit_fg_node.draw_rect(srect_b, Color(0.05, 0.07, 0.11, 0.90), true)
					_conduit_fg_node.draw_rect(srect_b, st_col, false, 1.2)
					_conduit_fg_node.draw_string(efont, Vector2(srect_b.position.x + 2.0, srect_b.position.y + 9.5), st_txt, HORIZONTAL_ALIGNMENT_CENTER, 32, 8, st_col)

	# 호버 / 선택 / 드래그 프리뷰
	if world.in_bounds(selected_cell.x, selected_cell.y):
		var srect := Rect2(selected_cell.x * ts, selected_cell.y * ts, ts, ts)
		_conduit_fg_node.draw_rect(srect, Color(1.0, 0.95, 0.45, 0.95), false, 2.5)

	if world.in_bounds(hover_cell.x, hover_cell.y):
		var hrect := Rect2(hover_cell.x * ts, hover_cell.y * ts, ts, ts)
		_conduit_fg_node.draw_rect(hrect, Color(0.75, 0.92, 1.0, 0.65), false, 1.5)

	if drag_active:
		var x0: int = mini(drag_start.x, drag_end.x)
		var x1: int = maxi(drag_start.x, drag_end.x)
		var y0: int = mini(drag_start.y, drag_end.y)
		var y1: int = maxi(drag_start.y, drag_end.y)
		var drect := Rect2(x0 * ts, y0 * ts, (x1 - x0 + 1) * ts, (y1 - y0 + 1) * ts)
		var col := Color(1.0, 0.65, 0.20, 0.25) if active_tool == "dig" else (Color(0.98, 0.26, 0.28, 0.28) if (active_tool == "cancel" or active_tool == "deconstruct") else (Color(0.24, 0.90, 1.0, 0.28) if active_tool == "mop" else Color(0.35, 0.85, 1.0, 0.25)))
		_conduit_fg_node.draw_rect(drect, col, true)
		_conduit_fg_node.draw_rect(drect, Color(col.r, col.g, col.b, 0.95), false, 2.0)

func _draw_conduit_layers_on(c: Node2D, ts: int, bright: bool) -> void:
	var dirs: Array[Vector2i] = [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]
	var wire_a := 0.95 if bright else 0.30
	var pipe_a := 1.0 if bright else 0.26
	var pipe_w := 5.0 if bright else 2.2

	for y in range(OniWorld.HEIGHT):
		for x in range(OniWorld.WIDTH):
			var i := world.idx(x, y)
			var cx := x * ts + ts * 0.5
			var cy := y * ts + ts * 0.5

			if world.has_wire[i] == 1:
				var wc := Color(0.96, 0.58, 0.22, wire_a)
				var wy := cy + (0.0 if bright else 10.0)
				c.draw_circle(Vector2(cx, wy), 2.5 if bright else 1.6, wc)
				for d: Vector2i in dirs:
					var nx: int = x + d.x
					var ny: int = y + d.y
					if world.in_bounds(nx, ny):
						var ni := world.idx(nx, ny)
						if world.has_wire[ni] == 1 or world.building[ni] in ["generator", "coal_gen", "hydrogen_gen", "steam_turbine", "battery", "diffuser", "electrolyzer", "liquid_pump", "gas_pump", "research_station"]:
							c.draw_line(Vector2(cx, wy), Vector2(cx + d.x * ts * 0.5, wy + d.y * ts * 0.5), wc, 3.0 if bright else 1.8)

			if world.has_liquid_pipe[i] == 1:
				var lp_dmg := world.lpipe_hp[i] < 95.0
				var lp_pulse := 0.55 + 0.45 * sin(_anim_time * 9.0)
				var lp_tier_i := int(world.lpipe_tier[i])
				var base_lpc := Color(0.98, 0.72, 0.24, pipe_a) if lp_tier_i == 1 else (Color(0.76, 0.66, 0.52, pipe_a) if lp_tier_i == 2 else Color(0.24, 0.64, 0.98, pipe_a))
				var lpc := Color(1.0, 0.24, 0.22, lp_pulse) if lp_dmg else base_lpc
				var offset := Vector2(-4, -4)
				c.draw_circle(Vector2(cx, cy) + offset, pipe_w * 0.6, lpc)
				for d: Vector2i in dirs:
					var nx: int = x + d.x
					var ny: int = y + d.y
					if world.in_bounds(nx, ny) and world.has_liquid_pipe[world.idx(nx, ny)] == 1:
						c.draw_line(Vector2(cx, cy) + offset, Vector2(cx + d.x * ts * 0.5, cy + d.y * ts * 0.5) + offset, lpc, pipe_w)
				if bright and lp_dmg:
					c.draw_arc(Vector2(cx, cy) + offset, 7.5, 0.0, TAU, 12, Color(1.0, 0.30, 0.24, lp_pulse), 1.8)
				if bright and world.lpipe_mass[i] > 0.1:
					var lpel := world.lpipe_el[i] if not world.lpipe_el[i].is_empty() else "Water"
					var lcol := Color(0.55, 0.88, 1.0, 0.95)
					if lpel == "DirtyWater":
						lcol = Color(0.68, 0.82, 0.28, 0.95)
					elif lpel == "CrudeOil":
						lcol = Color(0.36, 0.24, 0.42, 0.98)
					elif lpel == "Petroleum":
						lcol = Color(0.98, 0.68, 0.18, 0.96)
					elif lpel == "Magma":
						lcol = Color(1.0, 0.42, 0.12, 0.98)
					elif lpel == "SuperCoolant":
						lcol = Color(0.28, 0.98, 0.92, 0.98)
					elif lpel == "LiquidHydrogen":
						lcol = Color(0.72, 0.92, 1.0, 0.98)
					# Klei/ConduitBall 원작 utilities_gas_ball 유동 패킷 스프라이트
					var pflow := fmod(_anim_time * 1.15 + float(x + y) * 0.37, 1.0)
					var foff := Vector2.ZERO
					for d2: Vector2i in dirs:
						if world.in_bounds(x + d2.x, y + d2.y) and world.has_liquid_pipe[world.idx(x + d2.x, y + d2.y)] == 1:
							foff = Vector2(float(d2.x), float(d2.y)) * float(ts) * 0.42 * (pflow - 0.5)
							break
					var ball_tex := OniMedia.get_shader_texture("conduit_ball")
					var bp := Vector2(cx, cy) + offset + foff
					if ball_tex != null:
						c.draw_texture_rect_region(ball_tex, Rect2(bp.x - 6.0, bp.y - 6.0, 12.0, 12.0), Rect2(0.0, 0.0, float(ball_tex.get_width()) * 0.5, float(ball_tex.get_height())), lcol)
					else:
						c.draw_circle(bp, 4.8, lcol)
					c.draw_circle(bp + Vector2(-1.4, -1.4), 1.5, Color(1.0, 1.0, 1.0, 0.75))

			if world.has_gas_pipe[i] == 1:
				var gp_dmg := world.gpipe_hp[i] < 95.0
				var gp_pulse := 0.55 + 0.45 * sin(_anim_time * 9.0)
				var gp_tier_i := int(world.gpipe_tier[i])
				var base_gpc := Color(0.56, 0.98, 0.44, pipe_a) if gp_tier_i == 1 else (Color(0.86, 0.74, 0.52, pipe_a) if gp_tier_i == 2 else Color(0.36, 0.90, 0.78, pipe_a))
				var gpc := Color(1.0, 0.24, 0.22, gp_pulse) if gp_dmg else base_gpc
				var offset := Vector2(4, 4)
				c.draw_circle(Vector2(cx, cy) + offset, pipe_w * 0.6, gpc)
				for d: Vector2i in dirs:
					var nx: int = x + d.x
					var ny: int = y + d.y
					if world.in_bounds(nx, ny) and world.has_gas_pipe[world.idx(nx, ny)] == 1:
						c.draw_line(Vector2(cx, cy) + offset, Vector2(cx + d.x * ts * 0.5, cy + d.y * ts * 0.5) + offset, gpc, pipe_w)
				if bright and gp_dmg:
					c.draw_arc(Vector2(cx, cy) + offset, 7.5, 0.0, TAU, 12, Color(1.0, 0.30, 0.24, gp_pulse), 1.8)
				if bright and world.gpipe_mass[i] > 0.01 and world.gpipe_el[i] != "Vacuum":
					var pec: Color = OniElements.get_element_color(world.gpipe_el[i])
					var gflow := fmod(_anim_time * 1.35 + float(x - y) * 0.31, 1.0)
					var goff := Vector2.ZERO
					for d2: Vector2i in dirs:
						if world.in_bounds(x + d2.x, y + d2.y) and world.has_gas_pipe[world.idx(x + d2.x, y + d2.y)] == 1:
							goff = Vector2(float(d2.x), float(d2.y)) * float(ts) * 0.42 * (gflow - 0.5)
							break
					var ball_tex_g := OniMedia.get_shader_texture("conduit_ball")
					var gp_pos := Vector2(cx, cy) + offset + goff
					if ball_tex_g != null:
						var bw_g := float(ball_tex_g.get_width()) * 0.5
						c.draw_texture_rect_region(ball_tex_g, Rect2(gp_pos.x - 6.0, gp_pos.y - 6.0, 12.0, 12.0), Rect2(bw_g, 0.0, bw_g, float(ball_tex_g.get_height())), pec)
					else:
						c.draw_circle(gp_pos, 4.6, pec)
					c.draw_arc(gp_pos, 4.8, 0.0, TAU, 10, Color(1.0, 1.0, 1.0, 0.60), 1.0)

			if world.has_solid_rail[i] == 1:
				var src_col := Color(0.92, 0.72, 0.34, 0.94 if bright else 0.42)
				var roff := Vector2(0.0, -9.0)
				c.draw_circle(Vector2(cx, cy) + roff, 2.2, src_col)
				for d_r: Vector2i in dirs:
					var rnx: int = x + d_r.x
					var rny: int = y + d_r.y
					if world.in_bounds(rnx, rny) and world.has_solid_rail[world.idx(rnx, rny)] == 1:
						c.draw_line(Vector2(cx, cy) + roff, Vector2(cx + d_r.x * ts * 0.5, cy + d_r.y * ts * 0.5) + roff, src_col, 3.2 if bright else 2.0)
				if world.srail_mass[i] > 0.05:
					var s_ec: Color = OniElements.get_element_color(world.srail_el[i])
					var crate_p := Vector2(cx, cy) + roff
					c.draw_rect(Rect2(crate_p.x - 4.5, crate_p.y - 4.5, 9.0, 9.0), Color(s_ec.r, s_ec.g, s_ec.b, 0.96), true)
					c.draw_rect(Rect2(crate_p.x - 4.5, crate_p.y - 4.5, 9.0, 9.0), Color(1.0, 0.94, 0.72, 0.92), false, 1.2)

func _draw_building_on(c: Node2D, x: int, y: int, i: int, b: String, ts: int) -> void:
	var rect := Rect2(x * ts, y * ts, ts, ts)
	var p := rect.position
	var running := world.machine_running[i] == 1
	var dim := overlay_mode in ["gas", "pipe", "room", "germ", "logic", "decor", "power", "rad"]
	var mod := Color(0.55, 0.58, 0.65, 1.0) if dim else Color(1.0, 1.0, 1.0, 1.0)

	# 인쇄기 (2x2 멀티타일 + 다층 방사형 발광 후광)
	if b == "pod":
		if x == 23 and y == 15:
			var pod_rect := Rect2(x * ts - 12, y * ts - 16, ts * 2 + 24, ts * 2 + 18)
			var pulse := 0.75 + 0.25 * sin(_anim_time * 2.4)
			var center := Vector2((x + 1) * ts, (y + 1) * ts - 8)
			if not dim:
				c.draw_circle(center, 66.0, Color(0.32, 0.78, 1.0, 0.07 * pulse))
				c.draw_circle(center, 40.0, Color(0.45, 0.88, 1.0, 0.14 * pulse))
				c.draw_circle(center, 22.0, Color(0.70, 0.96, 1.0, 0.24 * pulse))
			# 발밑 접지 그림자
			c.draw_rect(Rect2(x * ts - 4, (y + 2) * ts - 4, ts * 2 + 8, 5), Color(0.02, 0.03, 0.05, 0.45), true)
			var pod_tex := OniMedia.get_building_sprite("pod", int(floor(_anim_time * 2.0)) % 2 == 1)
			if pod_tex != null:
				c.draw_texture_rect(pod_tex, pod_rect, false, mod)
		return

	# 수송 튜브(travel_tube): 반투명 청록 공압 튜브 벽면 + 상승 공압 펄스 링
	if b == "travel_tube":
		var tube_r := Rect2(p.x + 6.0, p.y, float(ts) - 12.0, float(ts))
		c.draw_rect(tube_r, Color(0.26, 0.78, 0.96, 0.28), true)
		c.draw_line(Vector2(tube_r.position.x, p.y), Vector2(tube_r.position.x, p.y + float(ts)), Color(0.56, 0.94, 1.0, 0.85), 2.2)
		c.draw_line(Vector2(tube_r.end.x, p.y), Vector2(tube_r.end.x, p.y + float(ts)), Color(0.56, 0.94, 1.0, 0.85), 2.2)
		var ring_y := p.y + float(ts) - fmod(_anim_time * 42.0 + float(y) * 9.0, float(ts))
		c.draw_line(Vector2(tube_r.position.x + 2.0, ring_y), Vector2(tube_r.end.x - 2.0, ring_y), Color(0.72, 0.98, 1.0, 0.68), 1.8)
		return

	var use_work := running and (int(floor(_anim_time * 4.5)) % 2 == 1)
	var ktex := OniMedia.get_building_sprite(b, use_work)
	if ktex != null:
		var draw_r := rect
		if b in ["rocket_steam_engine", "rocket_petroleum_engine", "rocket_hydrogen_engine", "rocket_fuel_tank", "rocket_oxidizer_tank", "rocket_research_module", "rocket_command_module", "rocket_cargo_bay"]:
			if world.rocket_state == "IN_SPACE":
				return
			var dw := float(ts) * 2.15
			var dh := float(ts) * 1.45 if b in ["rocket_steam_engine", "rocket_petroleum_engine", "rocket_hydrogen_engine"] else (float(ts) * 1.35 if b in ["rocket_research_module", "rocket_cargo_bay", "rocket_fuel_tank", "rocket_oxidizer_tank"] else float(ts) * 1.65)
			var lift := world.rocket_y_offset
			var shake := sin(_anim_time * 50.0) * 1.8 if world.rocket_state in ["LAUNCHING", "LANDING"] else 0.0
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5 + shake, p.y + float(ts) - dh + 2.0 + lift, dw, dh)
			if b in ["rocket_steam_engine", "rocket_petroleum_engine", "rocket_hydrogen_engine"] and world.rocket_state in ["LAUNCHING", "LANDING"]:
				var fx_c := Vector2(draw_r.position.x + dw * 0.5, draw_r.end.y)
				var fl := 32.0 + 18.0 * sin(_anim_time * 36.0)
				var pl_outer := Color(0.22, 0.72, 1.0, 0.85) if b == "rocket_hydrogen_engine" else Color(1.0, 0.45, 0.08, 0.82)
				var pl_inner := Color(0.84, 0.98, 1.0, 0.96) if b == "rocket_hydrogen_engine" else Color(1.0, 0.88, 0.28, 0.92)
				c.draw_colored_polygon(PackedVector2Array([fx_c + Vector2(-18, 0), fx_c + Vector2(18, 0), fx_c + Vector2(0, fl + 24)]), pl_outer)
				c.draw_colored_polygon(PackedVector2Array([fx_c + Vector2(-11, 0), fx_c + Vector2(11, 0), fx_c + Vector2(0, fl + 8)]), pl_inner)
				c.draw_circle(fx_c + Vector2(0, fl * 0.5), 14.0, Color(0.92, 0.95, 1.0, 0.42))
		elif b in ["aetn", "great_monument"]:
			var dw := float(ts) * 2.1
			var dh := float(ts) * (2.35 if b == "great_monument" else 2.1)
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5, p.y + float(ts) - dh + 2.0, dw, dh)
		elif b in ["geyser_steam", "geyser_water", "geyser_hydrogen", "oil_well"]:
			var dw := float(ts) * 1.7
			var dh := float(ts) * 1.7
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5, p.y + float(ts) - dh + 2.0, dw, dh)
		elif b in ["diffuser", "algae_terrarium", "rust_deoxidizer", "deodorizer", "electrolyzer", "co2_skimmer", "water_sieve", "desalinator", "generator", "coal_gen", "wood_burner", "natgas_gen", "hydrogen_gen", "steam_turbine", "solar_panel", "petrol_gen", "power_transformer", "research_station", "super_computer", "planetarium", "cot", "outhouse", "microbe_musher", "electric_grill", "fridge", "compost", "fertilizer_maker", "ethanol_distiller", "algae_distiller", "ice_fan", "geotuner", "liquid_reservoir", "gas_reservoir", "thermo_aquatuner", "thermo_regulator", "metal_refinery", "glass_forge", "oxylite_refinery", "molecular_forge", "oil_refinery", "chlorinator", "uranium_centrifuge", "shearing_station", "milking_station", "polymer_press", "rock_crusher", "kiln", "missile_fabricator", "meteor_blaster", "sun_lamp", "poi_vending", "poi_desk", "telescope", "ranch_station", "incubator", "oxygen_dock", "suit_dock", "suit_checkpoint", "jetsuit_dock", "jetsuit_checkpoint", "travel_tube_entrance", "sweep_station", "space_scanner", "medical_cot", "apothecary", "massage_table", "shower", "jukebot", "arcade_cabinet", "espresso_machine", "wind_tunnel", "soda_fountain", "juicer", "sauna", "hottub", "beach_chair", "wheezewort", "suit_maker"]:
			var scale_w := 1.56 if b in ["planetarium", "super_computer", "sauna", "hottub", "beach_chair", "polymer_press", "molecular_forge", "glass_forge", "wind_tunnel", "meteor_blaster", "uranium_centrifuge", "shearing_station", "milking_station"] else (1.48 if b in ["steam_turbine", "solar_panel", "petrol_gen", "natgas_gen", "wood_burner", "ethanol_distiller", "algae_distiller", "chlorinator", "missile_fabricator", "sun_lamp", "desalinator", "research_station", "cot", "generator", "water_sieve", "liquid_reservoir", "gas_reservoir", "thermo_aquatuner", "thermo_regulator", "metal_refinery", "oxylite_refinery", "fertilizer_maker", "geotuner", "oil_refinery", "rock_crusher", "kiln", "poi_desk", "telescope", "ranch_station", "space_scanner", "medical_cot", "massage_table", "suit_maker", "compost"] else (1.15 if b in ["suit_dock", "suit_checkpoint", "jetsuit_dock", "jetsuit_checkpoint", "wheezewort", "deodorizer", "algae_terrarium", "fridge", "power_transformer"] else 1.30))
			var scale_h := 1.54 if b in ["planetarium", "super_computer", "travel_tube_entrance", "sauna", "beach_chair", "desalinator", "molecular_forge", "wind_tunnel", "meteor_blaster", "sun_lamp", "uranium_centrifuge"] else (1.42 if b in ["diffuser", "rust_deoxidizer", "ice_fan", "geotuner", "glass_forge", "oxylite_refinery", "fertilizer_maker", "ethanol_distiller", "algae_distiller", "chlorinator", "shearing_station", "milking_station", "wood_burner", "missile_fabricator", "espresso_machine", "soda_fountain", "juicer", "electrolyzer", "generator", "steam_turbine", "petrol_gen", "natgas_gen", "polymer_press", "thermo_regulator", "fridge", "outhouse", "water_sieve", "poi_vending", "oil_refinery", "rock_crusher", "telescope", "incubator", "oxygen_dock", "suit_dock", "suit_checkpoint", "jetsuit_dock", "jetsuit_checkpoint", "space_scanner", "apothecary", "shower", "wheezewort", "suit_maker"] else 1.26)
			var dw := float(ts) * scale_w
			var dh := float(ts) * scale_h
			var jitter := sin(_anim_time * 20.0) * 0.7 if running else 0.0
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5 + jitter, p.y + float(ts) - dh + 1.0, dw, dh)
		elif b == "door" or b == "mech_door" or b == "bunker_door":
			var dw := float(ts) * (1.45 if b == "bunker_door" else 0.95)
			var dh := float(ts) * (0.95 if b == "bunker_door" else 1.32)
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5, p.y + float(ts) - dh + 1.0, dw, dh)
		elif b == "fire_pole":
			draw_r = Rect2(p.x + 2.0, p.y, float(ts) - 4.0, float(ts))
		elif b == "auto_sweeper" or b == "auto_miner":
			var dw := float(ts) * 1.25
			var dh := float(ts) * 1.05
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5, p.y + (float(ts) - dh) * 0.5, dw, dh)
		elif b == "ceiling_light" or b == "high_pressure_vent":
			var dw := float(ts) * 0.92
			var dh := float(ts) * 0.92
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5, p.y - 2.0, dw, dh)
		elif b == "decor_painting" or b == "pixel_pack":
			var dw := float(ts) * 1.08
			var dh := float(ts) * 1.08
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5, p.y + (float(ts) - dh) * 0.5, dw, dh)
		elif b in ["atmo_sensor", "thermo_sensor", "wattage_sensor", "time_sensor", "germ_sensor", "hydro_sensor", "critter_sensor", "motion_sensor", "light_sensor", "liquid_element_sensor", "gas_element_sensor", "conveyor_element_sensor", "logic_switch", "logic_and", "logic_or", "logic_not", "logic_xor", "logic_buffer", "logic_filter", "memory_toggle", "logic_counter", "logic_multiplexer", "logic_alarm", "gas_filter", "liquid_filter", "liquid_shutoff", "gas_shutoff", "solid_shutoff", "liquid_bridge", "gas_bridge", "conveyor_bridge", "conductive_panel", "conveyor_chute"]:
			var dw := float(ts) * (0.86 if b in ["atmo_sensor", "thermo_sensor", "wattage_sensor", "time_sensor", "germ_sensor", "hydro_sensor", "critter_sensor", "motion_sensor", "light_sensor", "liquid_element_sensor", "gas_element_sensor", "conveyor_element_sensor", "logic_switch", "logic_and", "logic_or", "logic_not", "logic_xor", "logic_buffer", "logic_filter", "memory_toggle", "logic_counter", "logic_multiplexer", "logic_alarm"] else 1.12)
			var dh := float(ts) * (0.86 if b in ["atmo_sensor", "thermo_sensor", "wattage_sensor", "time_sensor", "germ_sensor", "hydro_sensor", "critter_sensor", "motion_sensor", "light_sensor", "liquid_element_sensor", "gas_element_sensor", "conveyor_element_sensor", "logic_switch", "logic_and", "logic_or", "logic_not", "logic_xor", "logic_buffer", "logic_filter", "memory_toggle", "logic_counter", "logic_multiplexer", "logic_alarm"] else 1.08)
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5, p.y + (float(ts) - dh) * 0.5, dw, dh)
		elif b in ["battery", "smart_battery", "storage", "liquid_pump", "gas_pump", "wash_basin", "wash_sink", "water_cooler", "flush_toilet", "mess_table", "ration_box", "flower_pot", "sculpture", "conveyor_loader"]:
			var dw := float(ts) * 1.15
			var dh := float(ts) * 1.18
			draw_r = Rect2(p.x + (float(ts) - dw) * 0.5, p.y + float(ts) - dh + 1.0, dw, dh)

		# 접지 그림자
		if b != "ladder" and b != "fire_pole" and b != "liquid_vent" and b != "gas_vent" and b != "ceiling_light" and b != "decor_painting" and b != "atmo_sensor" and b != "thermo_sensor" and b != "auto_sweeper" and not b.begins_with("rocket_"):
			c.draw_rect(Rect2(draw_r.position.x + 4.0, p.y + float(ts) - 3.0, draw_r.size.x - 8.0, 4.0), Color(0.02, 0.03, 0.05, 0.42), true)
		c.draw_texture_rect(ktex, draw_r, false, mod)
		if b == "great_monument":
			var mtop_tex := OniMedia.get_building_sprite("monument_top", false)
			if mtop_tex != null:
				var tw_m := float(ts) * 1.55
				var th_m := float(ts) * 1.55
				c.draw_texture_rect(mtop_tex, Rect2(p.x + (float(ts) - tw_m) * 0.5, draw_r.position.y - th_m * 0.62, tw_m, th_m), false, mod)

		# 우주 스캐너 레이더 스캔 콘 & 벙커 문 자동 장갑 셔터
		if b == "space_scanner":
			var sc := Vector2(p.x + float(ts) * 0.5, p.y - 4.0)
			var ang := -PI * 0.5 + sin(_anim_time * (4.5 if world.meteor_shower_active else 1.4)) * 0.55
			var ray := Vector2(cos(ang), sin(ang)) * 78.0
			var ray_l := Vector2(cos(ang - 0.18), sin(ang - 0.18)) * 78.0
			var ray_r := Vector2(cos(ang + 0.18), sin(ang + 0.18)) * 78.0
			var rcol := Color(1.0, 0.34, 0.24, 0.24) if world.meteor_shower_active else Color(0.28, 0.94, 0.88, 0.16)
			c.draw_colored_polygon(PackedVector2Array([sc, sc + ray_l, sc + ray, sc + ray_r]), rcol)
			c.draw_circle(sc, 3.2, Color(1.0, 0.28, 0.22, 0.95) if world.meteor_shower_active else Color(0.28, 0.96, 0.65, 0.90))
		elif b == "bunker_door" and world.bunker_closed:
			var shield_r := Rect2(p.x - float(ts) * 0.55, p.y - 3.0, float(ts) * 2.1, 8.0)
			c.draw_rect(shield_r, Color(0.32, 0.38, 0.46, 0.95), true)
			c.draw_rect(shield_r, Color(1.0, 0.72, 0.22, 0.95), false, 1.5)
			c.draw_circle(Vector2(p.x + float(ts) * 0.5, p.y + 1.0), 3.0, Color(1.0, 0.76, 0.22, 1.0))
		elif b == "door" or b == "mech_door":
			var d_open := world.is_door_open_for_fluid(x, y)
			var d_lock := (world.door_state[i] == 2) or (b == "mech_door" and world.door_logic_driven[i] == 1 and world.logic_signal[i] == 0)
			var d_col := Color(0.28, 0.96, 0.52, 0.92) if d_open else (Color(1.0, 0.26, 0.24, 0.96) if d_lock else Color(0.42, 0.80, 1.0, 0.85))
			c.draw_rect(Rect2(p.x + float(ts) * 0.5 - 3.0, p.y + 2.0, 6.0, 4.0), d_col, true)
			if d_lock:
				c.draw_line(Vector2(p.x + 6.0, p.y + 8.0), Vector2(p.x + float(ts) - 6.0, p.y + float(ts) - 8.0), Color(1.0, 0.28, 0.24, 0.85), 2.0)
		elif b == "jukebot" and not dim:
			var jp := 0.65 + 0.35 * sin(_anim_time * 5.2)
			c.draw_circle(p + Vector2(float(ts) * 0.5, float(ts) * 0.4), 20.0, Color(0.76, 0.38, 1.0, 0.10 * jp))
		elif b == "logic_switch":
			var sw_on := bool(world.logic_switch_state.get(i, false))
			c.draw_circle(p + Vector2(float(ts) * 0.5, 6.0), 3.2, Color(0.22, 0.98, 0.44, 1.0) if sw_on else Color(0.98, 0.24, 0.30, 1.0))
		elif b == "logic_alarm" and (world.logic_alarm_active or world.meteor_shower_active):
			var ap := 0.5 + 0.5 * sin(_anim_time * 12.0)
			c.draw_circle(p + Vector2(float(ts) * 0.5, 6.0), 10.0, Color(1.0, 0.22, 0.18, 0.35 * ap))
			c.draw_circle(p + Vector2(float(ts) * 0.5, 6.0), 3.5, Color(1.0, 0.35, 0.25, 0.98))

		if running and b in ["diffuser", "algae_terrarium", "rust_deoxidizer", "deodorizer", "electrolyzer", "co2_skimmer", "water_sieve", "desalinator", "generator", "coal_gen", "natgas_gen", "petrol_gen", "hydrogen_gen", "steam_turbine", "solar_panel", "power_transformer", "liquid_pump", "gas_pump", "research_station", "super_computer", "planetarium", "microbe_musher", "electric_grill", "fridge", "compost", "fertilizer_maker", "ice_fan", "geotuner", "thermo_aquatuner", "thermo_regulator", "metal_refinery", "glass_forge", "oxylite_refinery", "molecular_forge", "oil_refinery", "polymer_press", "rock_crusher", "kiln", "aetn", "space_scanner", "sweep_station"]:
			c.draw_circle(p + Vector2(ts * 0.5, 4), 2.8, Color(0.38, 0.96, 0.65, 0.92))
		if b == "fridge":
			var chill_r := clampf((20.0 - world.fridge_temp_c[i]) / 19.0, 0.0, 1.0)
			var ch_h := (ts - 8) * chill_r
			c.draw_rect(Rect2(p.x + ts - 6, p.y + 4, 4, ts - 8), Color(0.08, 0.14, 0.20, 0.85), true)
			c.draw_rect(Rect2(p.x + ts - 5, p.y + ts - 4 - ch_h, 2, ch_h), Color(0.38, 0.92, 1.0, 1.0), true)
		if b == "liquid_reservoir" or b == "gas_reservoir":
			var cap_r := 5000.0 if b == "liquid_reservoir" else 150.0
			var rr := clampf(world.reservoir_mass[i] / cap_r, 0.0, 1.0)
			var rh := (ts - 8) * rr
			c.draw_rect(Rect2(p.x + ts - 6, p.y + 4, 4, ts - 8), Color(0.10, 0.14, 0.18, 0.85), true)
			c.draw_rect(Rect2(p.x + ts - 5, p.y + ts - 4 - rh, 2, rh), Color(0.32, 0.84, 1.0, 1.0) if b == "liquid_reservoir" else Color(0.95, 0.62, 0.32, 1.0), true)
		if b == "battery" or b == "smart_battery":
			var ratio := clampf(world.battery_j[i] / OniElements.BATTERY_CAPACITY_J, 0.0, 1.0)
			var bh := (ts - 8) * ratio
			c.draw_rect(Rect2(p.x + ts - 6, p.y + 4, 4, ts - 8), Color(0.10, 0.14, 0.18, 0.85), true)
			c.draw_rect(Rect2(p.x + ts - 5, p.y + ts - 4 - bh, 2, bh), Color(0.32, 0.94, 0.46, 1.0), true)
			if b == "smart_battery":
				var led := Color(0.22, 0.98, 0.44, 1.0) if world.logic_signal[i] == 1 else Color(0.98, 0.24, 0.30, 1.0)
				c.draw_circle(p + Vector2(6, 6), 3.0, led)
		elif b == "farm_tile" or b == "hydroponic_tile" or b == "planter_box":
			var crop_key := world.farm_crop[i] if not world.farm_crop[i].is_empty() else "mealwood"
			var sprite_key := crop_key if crop_key in ["mealwood", "bristle_blossom", "sleet_wheat", "dusk_cap", "pincha_pepper", "oxy_fern", "thimble_reed", "arbor_tree"] else "mealwood"
			var plant_tex := OniMedia.get_building_sprite(sprite_key, false)
			var g := clampf(world.farm_growth[i], 0.35, 1.0)
			if plant_tex != null:
				var pw := float(ts) * (0.72 + 0.45 * g)
				var ph := float(ts) * (0.72 + 0.55 * g)
				var sway := sin(_anim_time * 2.2 + float(x)) * 1.5
				c.draw_texture_rect(plant_tex, Rect2(p.x + (float(ts) - pw) * 0.5 + sway, p.y - ph + 4.0, pw, ph), false, mod)
		elif b == "incubator" and not world.egg_incubations.is_empty():
			var egg_p := clampf(float(world.egg_incubations[0].get("progress", 0.0)), 0.0, 1.0)
			c.draw_rect(Rect2(p.x + 4, p.y + ts - 6, ts - 8, 4), Color(0.08, 0.12, 0.16, 0.90), true)
			c.draw_rect(Rect2(p.x + 4, p.y + ts - 6, (ts - 8) * egg_p, 4), Color(1.0, 0.86, 0.38, 1.0), true)
		elif b == "travel_tube_entrance":
			var tr := clampf(world.tube_charge_j[i] / 40000.0, 0.0, 1.0)
			c.draw_rect(Rect2(p.x + 4, p.y + ts - 6, ts - 8, 4), Color(0.08, 0.12, 0.16, 0.90), true)
			c.draw_rect(Rect2(p.x + 4, p.y + ts - 6, (ts - 8) * tr, 4), Color(0.32, 0.94, 1.0, 1.0), true)
		elif b == "wheezewort" and not dim:
			var cp := 0.5 + 0.5 * sin(_anim_time * 3.0 + float(x))
			c.draw_circle(p + Vector2(float(ts) * 0.5, float(ts) * 0.35), 22.0, Color(0.38, 0.90, 1.0, 0.12 * cp))
		elif b == "planetarium" and not dim:
			var pp := 0.65 + 0.35 * sin(_anim_time * 2.6)
			c.draw_circle(p + Vector2(float(ts) * 0.5, float(ts) * 0.3), 26.0, Color(0.72, 0.42, 1.0, 0.14 * pp))
	else:
		# Spaced Out DLC 전용 래드볼트 생성기(HighEnergyParticleSpawner) 파라볼라 접시 + HEP 충전 바
		if b == "radbolt_gen":
			c.draw_rect(Rect2(p.x + 3.0, p.y + float(ts) - 8.0, float(ts) - 6.0, 8.0), Color(0.24, 0.28, 0.34, 1.0) * mod, true)
			c.draw_rect(Rect2(p.x + 3.0, p.y + float(ts) - 8.0, float(ts) - 6.0, 8.0), Color(0.08, 0.10, 0.14, 0.95), false, 1.4)
			var dish_c := p + Vector2(float(ts) * 0.5, float(ts) * 0.44)
			c.draw_arc(dish_c, 11.5, 0.25, PI - 0.25, 16, Color(0.32, 0.92, 0.44, 0.95) * mod, 3.0)
			c.draw_line(dish_c + Vector2(0.0, 10.0), p + Vector2(float(ts) * 0.5, float(ts) - 8.0), Color(0.46, 0.52, 0.60, 1.0) * mod, 3.0)
			var gp := 0.65 + 0.35 * sin(_anim_time * 6.0) if running else 0.25
			c.draw_circle(dish_c + Vector2(0.0, -3.0), 4.2, Color(0.45, 1.0, 0.38, gp))
			var hep_r := clampf(world.hep_buffer[i] / 50.0, 0.0, 1.0)
			c.draw_rect(Rect2(p.x + 4.0, p.y + float(ts) - 5.5, float(ts) - 8.0, 3.5), Color(0.06, 0.10, 0.08, 0.92), true)
			c.draw_rect(Rect2(p.x + 4.0, p.y + float(ts) - 5.5, (float(ts) - 8.0) * hep_r, 3.5), Color(0.42, 1.0, 0.36, 1.0), true)
		else:
			var fb_col: Color = OniElements.get_building(b).get("color", Color(0.48, 0.56, 0.66))
			c.draw_rect(rect.grow(-2.0), fb_col * mod, true)
			c.draw_rect(rect.grow(-2.0), Color(0.08, 0.10, 0.14, 0.92), false, 1.5)

func _draw_critter_on(c: Node2D, cr: Dictionary, ts: int) -> void:
	var cid := String(cr["id"])
	var pos: Vector2 = cr["pos"]
	var dir: float = float(cr["dir"])
	var px := pos.x * float(ts) + float(ts) * 0.5
	var py := pos.y * float(ts) + float(ts) * 0.5
	if cid == "critter_lightbug":
		var glow := 0.78 + 0.22 * sin(_anim_time * 4.5)
		c.draw_circle(Vector2(px, py - 4), 42.0, Color(1.0, 0.92, 0.48, 0.10 * glow))
		c.draw_circle(Vector2(px, py - 4), 20.0, Color(1.0, 0.96, 0.65, 0.22 * glow))
	else:
		c.draw_rect(Rect2(px - 10, pos.y * float(ts) + float(ts) - 3, 20, 4), Color(0.02, 0.03, 0.05, 0.36), true)
	var ctex := OniMedia.get_building_sprite(cid, int(floor(_anim_time * 3.5)) % 2 == 1)
	if ctex != null:
		var sz := 32.0
		var top_y := pos.y * float(ts) + float(ts) - sz + 2.0
		if dir < 0.0:
			c.draw_texture_rect(ctex, Rect2(px + sz * 0.5, top_y, -sz, sz), false)
		else:
			c.draw_texture_rect(ctex, Rect2(px - sz * 0.5, top_y, sz, sz), false)

func _draw_duplicant_on(c: Node2D, dupe: OniDuplicant, ts: int) -> void:
	var moving := dupe.state == "MOVE"
	var bob := sin(_anim_time * 9.0 + float(dupe.id) * 2.1) * (1.8 if moving else 0.4)
	var px := dupe.pos.x * ts + ts * 0.5
	var py := dupe.pos.y * ts + ts * 0.5 + bob

	# 접지 그림자
	c.draw_rect(Rect2(px - 11, dupe.pos.y * ts + float(ts) - 3, 22, 4), Color(0.02, 0.03, 0.05, 0.48), true)

	var dtex := OniMedia.get_duplicant_sprite(dupe.id, moving, _anim_time + float(dupe.id) * 0.3, dupe.wearing_suit, dupe.wearing_jetsuit)
	if dtex != null:
		var dw := 42.0
		var dh := 46.0
		var top_y := dupe.pos.y * ts + float(ts) - dh + 2.0 + bob
		if dupe.wearing_jetsuit:
			# 제트복(Jet Suit) 듀얼 추진 화염 이펙트
			var fl := 7.0 + 4.0 * sin(_anim_time * 28.0 + float(dupe.id))
			var jx := px + (7.0 if dupe.facing_left else -7.0)
			var jy := top_y + 30.0
			c.draw_colored_polygon(PackedVector2Array([Vector2(jx - 3.5, jy), Vector2(jx + 3.5, jy), Vector2(jx, jy + fl + 5.0)]), Color(1.0, 0.52, 0.12, 0.85))
			c.draw_colored_polygon(PackedVector2Array([Vector2(jx - 2.0, jy), Vector2(jx + 2.0, jy), Vector2(jx, jy + fl)]), Color(0.55, 0.94, 1.0, 0.92))
		if dupe.facing_left:
			c.draw_texture_rect(dtex, Rect2(px + dw * 0.5, top_y, -dw, dh), false)
		else:
			c.draw_texture_rect(dtex, Rect2(px - dw * 0.5, top_y, dw, dh), false)
		if dupe.wearing_jetsuit:
			# 제트복 주황·금색 가압 헬멧 바이저
			var hc := Vector2(px, top_y + 14.5)
			c.draw_circle(hc, 12.0, Color(1.0, 0.68, 0.22, 0.22))
			c.draw_arc(hc, 12.0, 0.0, TAU, 20, Color(1.0, 0.78, 0.32, 0.92), 1.7)
			c.draw_arc(hc, 9.2, -2.5, -1.1, 10, Color(1.0, 1.0, 1.0, 0.78), 1.5)
		elif dupe.wearing_suit:
			# 원작 환경 특수복(Atmo Suit) 투명 가압 유리 헬멧 돔 + 청록 하이라이트 림
			var hc := Vector2(px, top_y + 14.5)
			c.draw_circle(hc, 11.8, Color(0.36, 0.86, 1.0, 0.18))
			c.draw_arc(hc, 11.8, 0.0, TAU, 20, Color(0.56, 0.94, 1.0, 0.85), 1.6)
			c.draw_arc(hc, 9.2, -2.5, -1.1, 10, Color(1.0, 1.0, 1.0, 0.72), 1.5)

	if (dupe.state == "DIG" or dupe.state == "BUILD" or dupe.state == "DECONSTRUCT" or dupe.state == "MOP" or dupe.state == "REPAIR") and world.in_bounds(dupe.target_cell.x, dupe.target_cell.y):
		var tx := dupe.target_cell.x * ts + ts * 0.5
		var ty := dupe.target_cell.y * ts + ts * 0.5
		var pulse := 0.65 + 0.35 * sin(_anim_time * 24.0)
		var beam_c := Color(1.0, 0.72, 0.25, pulse) if dupe.state == "DIG" else (Color(1.0, 0.32, 0.32, pulse) if dupe.state == "DECONSTRUCT" else (Color(0.32, 0.94, 1.0, pulse) if dupe.state == "MOP" else (Color(0.42, 1.0, 0.62, pulse) if dupe.state == "REPAIR" else Color(0.35, 0.92, 1.0, pulse))))
		c.draw_line(Vector2(px, py - 4), Vector2(tx, ty), beam_c, 3.0)
		c.draw_circle(Vector2(tx, ty), 5.0 * pulse, beam_c)

	if dupe.breath < 85.0:
		var bw := 20.0 * clampf(dupe.breath / 100.0, 0.0, 1.0)
		c.draw_rect(Rect2(px - 10, py - 30, 20, 3), Color(0.12, 0.14, 0.18, 0.9), true)
		c.draw_rect(Rect2(px - 10, py - 30, bw, 3), Color(0.35, 0.88, 1.0, 1.0), true)

	# 깔끔한 다크 필 배경 + 대원 이름표 + Klei/StatusItem 부유 상태 배지
	var font := ThemeDB.fallback_font
	if font != null:
		var pill := Rect2(px - 17, py - 38, 34, 13)
		c.draw_rect(pill, Color(0.05, 0.08, 0.12, 0.78), true)
		c.draw_rect(pill, Color(0.38, 0.56, 0.72, 0.58), false, 1.0)
		c.draw_string(font, Vector2(px - 15, py - 28), dupe.dupe_name, HORIZONTAL_ALIGNMENT_CENTER, 30, 10, Color(0.96, 0.98, 1.0, 0.96))
		if dupe.thermal_status == "SCALDING":
			var hpill := Rect2(px - 22, py - 52, 44, 12)
			c.draw_rect(hpill, Color(0.75, 0.16, 0.10, 0.95), true)
			c.draw_string(font, Vector2(px - 20, py - 43), "화상!", HORIZONTAL_ALIGNMENT_CENTER, 40, 9, Color(1.0, 0.92, 0.72, 1.0))
		elif dupe.thermal_status == "CHILLY":
			var cpill := Rect2(px - 22, py - 52, 44, 12)
			c.draw_rect(cpill, Color(0.10, 0.36, 0.65, 0.92), true)
			c.draw_string(font, Vector2(px - 20, py - 43), "저체온", HORIZONTAL_ALIGNMENT_CENTER, 40, 9, Color(0.82, 0.96, 1.0, 1.0))
		elif dupe.disease == "RadiationSickness" or dupe.rad_dose >= 100.0:
			var rpill := Rect2(px - 24, py - 52, 48, 12)
			c.draw_rect(rpill, Color(0.18, 0.52, 0.08, 0.94), true)
			c.draw_string(font, Vector2(px - 22, py - 43), "방사능!", HORIZONTAL_ALIGNMENT_CENTER, 44, 9, Color(0.75, 1.0, 0.35, 1.0))
		elif dupe.bladder >= 80.0:
			var bpill := Rect2(px - 22, py - 52, 44, 12)
			c.draw_rect(bpill, Color(0.65, 0.48, 0.10, 0.92), true)
			c.draw_string(font, Vector2(px - 20, py - 43), "화장실!", HORIZONTAL_ALIGNMENT_CENTER, 40, 9, Color(1.0, 0.96, 0.78, 1.0))
		elif not dupe.disease.is_empty():
			var dpill := Rect2(px - 22, py - 52, 44, 12)
			c.draw_rect(dpill, Color(0.28, 0.45, 0.08, 0.92), true)
			c.draw_string(font, Vector2(px - 20, py - 43), dupe.get_disease_ko(), HORIZONTAL_ALIGNMENT_CENTER, 40, 9, Color(0.92, 1.0, 0.55, 1.0))
		elif dupe.stress >= 30.0:
			var spill := Rect2(px - 22, py - 52, 44, 12)
			c.draw_rect(spill, Color(0.55, 0.14, 0.18, 0.92), true)
			c.draw_string(font, Vector2(px - 20, py - 43), "스트%.0f%%" % dupe.stress, HORIZONTAL_ALIGNMENT_CENTER, 40, 9, Color(1.0, 0.88, 0.88, 1.0))
		elif dupe.breath <= 10.0 and not dupe.wearing_suit:
			var sp2 := Rect2(px - 22, py - 52, 44, 12)
			c.draw_rect(sp2, Color(0.75, 0.10, 0.25, 0.96), true)
			c.draw_string(font, Vector2(px - 20, py - 43), "질식!", HORIZONTAL_ALIGNMENT_CENTER, 40, 9, Color(1.0, 0.92, 0.95, 1.0))
		elif dupe.eardrums_popped:
			var epill := Rect2(px - 22, py - 52, 44, 12)
			c.draw_rect(epill, Color(0.68, 0.26, 0.14, 0.92), true)
			c.draw_string(font, Vector2(px - 20, py - 43), "고막!", HORIZONTAL_ALIGNMENT_CENTER, 40, 9, Color(1.0, 0.92, 0.78, 1.0))
		elif not dupe.wet_status.is_empty():
			var wpill := Rect2(px - 22, py - 52, 44, 12)
			c.draw_rect(wpill, Color(0.12, 0.42, 0.76, 0.90), true)
			c.draw_string(font, Vector2(px - 20, py - 43), "젖음", HORIZONTAL_ALIGNMENT_CENTER, 40, 9, Color(0.84, 0.96, 1.0, 1.0))
		elif dupe.overjoyed:
			var jpill := Rect2(px - 24, py - 52, 48, 12)
			c.draw_rect(jpill, Color(0.45, 0.34, 0.06, 0.90), true)
			c.draw_string(font, Vector2(px - 22, py - 43), "초생산★", HORIZONTAL_ALIGNMENT_CENTER, 44, 9, Color(1.0, 0.92, 0.42, 1.0))
		elif dupe.state == "HEAL":
			c.draw_circle(Vector2(px, py - 44), 4.0, Color(0.35, 0.98, 0.62, 0.92))

func _draw_meteors_on(c: Node2D, ts: int) -> void:
	for bm: Dictionary in world.miner_beams:
		var bf: Vector2 = bm["from"] * float(ts)
		var bt: Vector2 = bm["to"] * float(ts)
		var bpulse := 0.70 + 0.30 * sin(_anim_time * 28.0)
		c.draw_line(bf, bt, Color(1.0, 0.52, 0.16, 0.68 * bpulse), 4.2)
		c.draw_line(bf, bt, Color(1.0, 0.95, 0.55, 0.96 * bpulse), 2.0)
		c.draw_circle(bt, 4.8 * bpulse, Color(1.0, 0.88, 0.36, 0.92))
	for msl: Dictionary in world.interceptor_missiles:
		var msp: Vector2 = msl["pos"]
		var msv: Vector2 = msl["vel"]
		var p_m := Vector2(msp.x * float(ts), msp.y * float(ts))
		var mdir := msv.normalized() if msv.length_squared() > 0.01 else Vector2(0.0, -1.0)
		var mperp := Vector2(-mdir.y, mdir.x)
		c.draw_colored_polygon(PackedVector2Array([p_m + mperp * 3.5, p_m - mperp * 3.5, p_m - mdir * 26.0]), Color(0.28, 0.96, 1.0, 0.85))
		var msl_tex := OniMedia.get_building_sprite("missile", true)
		if msl_tex != null:
			c.draw_texture_rect(msl_tex, Rect2(p_m.x - 11.0, p_m.y - 11.0, 22.0, 22.0), false)
		else:
			c.draw_circle(p_m, 4.5, Color(0.75, 0.98, 1.0, 1.0))
	if world.meteors.is_empty():
		return
	for m: Dictionary in world.meteors:
		var pos: Vector2 = m["pos"]
		var vel: Vector2 = m["vel"]
		var kind := String(m.get("kind", "meteor_rock"))
		var mp := Vector2(pos.x * float(ts), pos.y * float(ts))
		var back := -vel.normalized()
		var perp := Vector2(-back.y, back.x)
		var is_dem := kind == "demolior_impactor"
		var tail_mul := 1.9 if is_dem else 1.0
		# 원작 스타일 테이퍼 화염 꼬리 (외곽 오렌지 -> 중심 백열)
		c.draw_colored_polygon(PackedVector2Array([mp + perp * 10.0 * tail_mul, mp - perp * 10.0 * tail_mul, mp + back * 86.0 * tail_mul]), Color(1.0, 0.28 if is_dem else 0.36, 0.06, 0.55))
		c.draw_colored_polygon(PackedVector2Array([mp + perp * 5.5 * tail_mul, mp - perp * 5.5 * tail_mul, mp + back * 56.0 * tail_mul]), Color(1.0, 0.76, 0.22, 0.82))
		c.draw_colored_polygon(PackedVector2Array([mp + perp * 2.5 * tail_mul, mp - perp * 2.5 * tail_mul, mp + back * 28.0 * tail_mul]), Color(1.0, 0.96, 0.82, 0.95))
		c.draw_circle(mp, 30.0 if is_dem else 16.0, Color(1.0, 0.45, 0.12, 0.32))
		var mtex := OniMedia.get_shader_texture("demolior_body") if is_dem else OniMedia.get_building_sprite(kind, int(floor(_anim_time * 8.0)) % 2 == 1)
		if mtex != null:
			var msz := 68.0 if is_dem else 38.0
			c.draw_texture_rect(mtex, Rect2(mp.x - msz * 0.5, mp.y - msz * 0.5, msz, msz), false)
		else:
			c.draw_circle(mp, 18.0 if is_dem else 9.0, Color(1.0, 0.65, 0.22, 1.0))

func _draw_conveyor_packets_on(c: Node2D, ts: int) -> void:
	# 바닥 채굴 잔해(Solid Debris) 렌더링 (자동 청소기 수거 대상)
	for db: Dictionary in world.debris:
		var dp: Vector2i = db["pos"]
		var dx := (float(dp.x) + 0.5) * float(ts)
		var dy := (float(dp.y) + 0.82) * float(ts)
		var dcol: Color = OniElements.get_element_color(String(db.get("el", "SandStone")))
		c.draw_circle(Vector2(dx - 3.0, dy), 3.2, dcol)
		c.draw_circle(Vector2(dx + 3.0, dy + 1.0), 2.5, dcol.lightened(0.18))
		c.draw_arc(Vector2(dx - 3.0, dy), 3.2, 0.0, TAU, 8, Color(0.05, 0.07, 0.10, 0.8), 0.9)
	for p: Dictionary in world.conveyor_packets:
		var pos: Vector2 = p["pos"]
		var px := (pos.x + 0.5) * float(ts)
		var py := (pos.y + 0.5) * float(ts)
		c.draw_rect(Rect2(px - 6.0, py - 6.0, 12.0, 12.0), Color(0.22, 0.24, 0.28, 0.92), true)
		c.draw_rect(Rect2(px - 6.0, py - 6.0, 12.0, 12.0), Color(0.95, 0.72, 0.30, 0.95), false, 1.5)
		c.draw_circle(Vector2(px, py), 3.0, Color(0.92, 0.78, 0.36, 1.0))

func _draw_fx_particles_on(c: Node2D) -> void:
	# 비발광 채굴 먼지 파티클만 전경 Layer 4에 렌더 (발광 스파크·버블·물방울·연기는 Layer 5 _fx_add_node 전담)
	var dust_tex := OniMedia.get_fx_texture("contact_dust_fx_0")
	for p: Dictionary in _fx_particles:
		var kind := String(p["kind"])
		if kind != "dust":
			continue
		var pos: Vector2 = p["pos"]
		var ratio := clampf(float(p["life"]) / maxf(0.01, float(p["max_life"])), 0.0, 1.0)
		var col: Color = p["color"]
		var pc := Color(col.r, col.g, col.b, col.a * ratio)
		var r := 4.5 + (1.0 - ratio) * 4.0
		if dust_tex != null:
			c.draw_texture_rect(dust_tex, Rect2(pos.x - r, pos.y - r, r * 2.0, r * 2.0), false, pc)
		else:
			c.draw_circle(pos, 2.2 + ratio * 1.8, pc)

func _temp_color(t_c: float) -> Color:
	if t_c <= 0.0:
		var k := clampf((t_c + 25.0) / 25.0, 0.0, 1.0)
		return Color(0.12, 0.35, 0.95).lerp(Color(0.20, 0.78, 0.96), k)
	elif t_c <= 30.0:
		var k := clampf(t_c / 30.0, 0.0, 1.0)
		return Color(0.20, 0.78, 0.96).lerp(Color(0.28, 0.82, 0.42), k)
	elif t_c <= 70.0:
		var k := clampf((t_c - 30.0) / 40.0, 0.0, 1.0)
		return Color(0.28, 0.82, 0.42).lerp(Color(0.96, 0.78, 0.22), k)
	else:
		var k := clampf((t_c - 70.0) / 60.0, 0.0, 1.0)
		return Color(0.96, 0.78, 0.22).lerp(Color(0.96, 0.24, 0.22), k)
