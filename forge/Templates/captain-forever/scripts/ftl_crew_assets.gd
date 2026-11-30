class_name FtlCrewAssets
extends RefCounted

## PixelCrew V4 (45×45 탑뷰 24종: FTL 8종 리마스터 + LIVE A LIVE 8종 + METAL SLUG 5종 + FF VI 3종)
## 승조원 스프라이트 로더 및 FTL 네이티브 XML 클립 기반 애니메이션 렌더러.

const SPRITES_JSON_PATH := "res://assets/ftl/crew_sprites.json"
const FRAME_W := 45.0
const FRAME_H := 45.0

const SPECIES_ORDER := ["human", "engi", "mantis", "rock", "zoltan"]
const ALL_CHARACTER_ORDER := [
	# FTL (8)
	"human", "engi", "mantis", "rock", "zoltan", "crystal", "lanius", "slug",
	# LIVE A LIVE (8)
	"lal_pogo", "lal_shifu", "lal_oboromaru", "lal_sundown",
	"lal_masaru", "lal_akira", "lal_cube", "lal_oersted",
	# METAL SLUG (5)
	"ms_marco", "ms_tarma", "ms_eri", "ms_fio", "ms_marspeople",
	# FINAL FANTASY VI (3)
	"ff6_mog", "ff6_lonewolf", "ff6_ultros",
]

const SPECIES_STATS := {
	# --- FTL (8종) ---
	"human": {
		"label": "인간 (Human)", "world": "FTL",
		"role": "균형 · 숙련도 성장",
		"max_hp": 100.0, "move": 1.0, "repair": 1.0, "combat": 1.0,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("cfe8ff"),
	},
	"engi": {
		"label": "엔지 (Engi)", "world": "FTL",
		"role": "건설·수리 2.0× · 전투 0.5×",
		"max_hp": 100.0, "move": 1.0, "repair": 2.0, "combat": 0.5,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("86e8d4"),
	},
	"mantis": {
		"label": "맨티스 (Mantis)", "world": "FTL",
		"role": "백병전 1.5× · 이동 1.2×",
		"max_hp": 100.0, "move": 1.2, "repair": 0.5, "combat": 1.5,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("9dff78"),
	},
	"rock": {
		"label": "락맨 (Rock)", "world": "FTL",
		"role": "체력 150 · 화재 면역",
		"max_hp": 150.0, "move": 0.65, "repair": 1.0, "combat": 1.0,
		"fire_immune": true, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("e0a978"),
	},
	"zoltan": {
		"label": "졸탄 (Zoltan)", "world": "FTL",
		"role": "주둔 구획 +300W 발전 · 자폭 15",
		"max_hp": 70.0, "move": 1.0, "repair": 1.0, "combat": 1.0,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 300.0, "tint": Color("8cff66"),
	},
	"crystal": {
		"label": "크리스탈 (Crystal)", "world": "FTL",
		"role": "체력 125 · 저산소 저항",
		"max_hp": 125.0, "move": 0.85, "repair": 1.0, "combat": 1.0,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("84e6ff"),
	},
	"lanius": {
		"label": "라니우스 (Lanius)", "world": "FTL",
		"role": "무산소 생존 · 금속 체질",
		"max_hp": 100.0, "move": 0.85, "repair": 1.0, "combat": 1.0,
		"fire_immune": false, "no_o2": true, "zoltan_watts": 0.0, "tint": Color("b8c6d8"),
	},
	"slug": {
		"label": "슬러그 (Slug)", "world": "FTL",
		"role": "텔레파시 감지",
		"max_hp": 100.0, "move": 1.0, "repair": 1.0, "combat": 1.0,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("d8a4ff"),
	},
	# --- LIVE A LIVE (8종 시안) ---
	"lal_pogo": {
		"label": "포고 (Pogo)", "world": "LAL",
		"role": "원시 돌격 · 백병전 1.35× · 이속 1.15×",
		"max_hp": 115.0, "move": 1.15, "repair": 0.7, "combat": 1.35,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("d6d8c8"),
	},
	"lal_shifu": {
		"label": "심산권 노사 (Shifu)", "world": "LAL",
		"role": "무술 사부 · 백병전 1.40× · 이속 1.10×",
		"max_hp": 105.0, "move": 1.10, "repair": 1.0, "combat": 1.40,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("dfb080"),
	},
	"lal_oboromaru": {
		"label": "오보로마루 (Oboromaru)", "world": "LAL",
		"role": "닌자 기동 · 이속 1.25× · 백병전 1.35×",
		"max_hp": 95.0, "move": 1.25, "repair": 0.9, "combat": 1.35,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("c7b2dc"),
	},
	"lal_sundown": {
		"label": "선다운 키드 (Sundown)", "world": "LAL",
		"role": "속사 건맨 · 전투 1.30× · 이속 1.10×",
		"max_hp": 100.0, "move": 1.10, "repair": 1.0, "combat": 1.30,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("f4ba72"),
	},
	"lal_masaru": {
		"label": "타카하라 마사루 (Masaru)", "world": "LAL",
		"role": "격투가 · HP 135 · 백병전 1.35× · 화재 면역",
		"max_hp": 135.0, "move": 1.0, "repair": 0.8, "combat": 1.35,
		"fire_immune": true, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("e8686a"),
	},
	"lal_akira": {
		"label": "타도코로 아키라 (Akira)", "world": "LAL",
		"role": "초능력 · 수리 1.30× · 전투 1.20×",
		"max_hp": 95.0, "move": 1.05, "repair": 1.30, "combat": 1.20,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("72c9be"),
	},
	"lal_cube": {
		"label": "큐브 (Cube)", "world": "LAL",
		"role": "AI 로봇 · 수리 2.0× · 무산소 생존",
		"max_hp": 110.0, "move": 0.95, "repair": 2.0, "combat": 0.65,
		"fire_immune": false, "no_o2": true, "zoltan_watts": 0.0, "tint": Color("ff8c42"),
	},
	"lal_oersted": {
		"label": "올스테드 (Oersted)", "world": "LAL",
		"role": "기사단장 · HP 130 · 백병전 1.45×",
		"max_hp": 130.0, "move": 1.0, "repair": 0.85, "combat": 1.45,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("fde065"),
	},
	# --- METAL SLUG (5종 시안) ---
	"ms_marco": {
		"label": "마르코 (Marco)", "world": "MS",
		"role": "정규군 대장 · HP 110 · 전투 1.30× · 수리 1.15×",
		"max_hp": 110.0, "move": 1.05, "repair": 1.15, "combat": 1.30,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("f0b47c"),
	},
	"ms_tarma": {
		"label": "타마 (Tarma)", "world": "MS",
		"role": "메카닉 베테랑 · 수리 1.60× · 전투 1.15×",
		"max_hp": 110.0, "move": 1.0, "repair": 1.60, "combat": 1.15,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("e59648"),
	},
	"ms_eri": {
		"label": "에리 (Eri)", "world": "MS",
		"role": "폭발물 특공 · 이속 1.15× · 전투 1.35×",
		"max_hp": 100.0, "move": 1.15, "repair": 1.0, "combat": 1.35,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("dec88a"),
	},
	"ms_fio": {
		"label": "피오 (Fio)", "world": "MS",
		"role": "중화기 지원 · 수리 1.35× · 전투 1.25×",
		"max_hp": 100.0, "move": 1.05, "repair": 1.35, "combat": 1.25,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("f8d6ba"),
	},
	"ms_marspeople": {
		"label": "화성인 (Mars People)", "world": "MS",
		"role": "외계 침략군 · 무산소 생존 · +150W 발전",
		"max_hp": 90.0, "move": 1.05, "repair": 0.9, "combat": 1.15,
		"fire_immune": false, "no_o2": true, "zoltan_watts": 150.0, "tint": Color("a6b874"),
	},
	# --- FINAL FANTASY VI (3종 시안) ---
	"ff6_mog": {
		"label": "모그 (Mog)", "world": "FF6",
		"role": "모글리 · 이속 1.20× · 수리 1.40×",
		"max_hp": 105.0, "move": 1.20, "repair": 1.40, "combat": 1.10,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("f0e2dc"),
	},
	"ff6_lonewolf": {
		"label": "늑대인간 (Lone Wolf)", "world": "FF6",
		"role": "기습 약탈자 · 이속 1.25× · 전투 1.35×",
		"max_hp": 105.0, "move": 1.25, "repair": 0.8, "combat": 1.35,
		"fire_immune": false, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("c9b892"),
	},
	"ff6_ultros": {
		"label": "울트로스 (Ultros)", "world": "FF6",
		"role": "촉수 괴수 · HP 145 · 백병전 1.30× · 화재 면역",
		"max_hp": 145.0, "move": 0.90, "repair": 0.85, "combat": 1.30,
		"fire_immune": true, "no_o2": false, "zoltan_watts": 0.0, "tint": Color("c484b8"),
	},
}

static var _loaded := false
static var _textures: Dictionary = {}
static var _sheet_meta: Dictionary = {}

static func ensure_loaded() -> bool:
	if _loaded:
		return not _textures.is_empty()
	_loaded = true
	if not FileAccess.file_exists(SPRITES_JSON_PATH):
		return false
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(SPRITES_JSON_PATH))
	if not (parsed is Dictionary) or not (parsed as Dictionary).has("sheets"):
		return false
	var default_fw := float((parsed as Dictionary).get("frame_size", FRAME_W))
	var sheets: Dictionary = (parsed as Dictionary).get("sheets", {})
	for key in sheets.keys():
		var rec: Dictionary = sheets[key]
		var b64 := str(rec.get("png_b64", ""))
		if b64.is_empty():
			continue
		var raw := Marshalls.base64_to_raw(b64)
		if raw.is_empty():
			continue
		var img := Image.new()
		if img.load_png_from_buffer(raw) == OK:
			var sk := str(key)
			_textures[sk] = ImageTexture.create_from_image(img)
			_sheet_meta[sk] = {
				"fw": float(rec.get("frame_w", default_fw)),
				"fh": float(rec.get("frame_h", default_fw)),
				"clips": rec.get("clips", {}),
			}
	return not _textures.is_empty()

static func loaded_sheet_count() -> int:
	ensure_loaded()
	return _textures.size()

static func get_sheet(species: String) -> Texture2D:
	ensure_loaded()
	if _textures.has(species):
		return _textures[species]
	return _textures.get("human", null)

static func get_sheet_meta(species: String) -> Dictionary:
	ensure_loaded()
	if _sheet_meta.has(species):
		return _sheet_meta[species]
	return _sheet_meta.get("human", {"fw": FRAME_W, "fh": FRAME_H, "clips": {}})

static func species_spec(species: String) -> Dictionary:
	return SPECIES_STATS.get(species, SPECIES_STATS["human"])

static func _resolve_clip(clips: Dictionary, candidates: Array[String]) -> Array:
	for ck in candidates:
		if clips.has(ck):
			var arr: Variant = clips[ck]
			if arr is Array and (arr as Array).size() >= 3:
				return arr
	return []

static func get_icon_atlas(species: String) -> AtlasTexture:
	var sheet := get_sheet(species)
	if sheet == null:
		return null
	var meta := get_sheet_meta(species)
	var fw := float(meta.get("fw", FRAME_W))
	var fh := float(meta.get("fh", FRAME_H))
	var clips: Dictionary = meta.get("clips", {})
	var sx := 0.0
	var sy := 0.0
	var clip := _resolve_clip(clips, ["walk_down", "portrait"])
	if not clip.is_empty():
		sx = float(int(clip[0])) * fw
		sy = float(int(clip[1])) * fh
	var at := AtlasTexture.new()
	at.atlas = sheet
	at.region = Rect2(sx, sy, minf(fw, float(sheet.get_width())), minf(fh, float(sheet.get_height())))
	return at

static func _facing_dir_key(facing: Vector2) -> String:
	if absf(facing.x) > absf(facing.y):
		return "right" if facing.x >= 0.0 else "left"
	return "down" if facing.y >= 0.0 else "up"

static func draw_crew_sprite(
	canvas: CanvasItem,
	pos: Vector2,
	species: String,
	state: String,
	facing: Vector2,
	anim_t: float,
	is_friendly: bool,
	hp_ratio: float,
	selected: bool = false,
	draw_size: float = 32.0
) -> void:
	if selected:
		canvas.draw_circle(pos, draw_size * 0.48, Color(0.28, 1.0, 0.48, 0.26))
		canvas.draw_arc(pos, draw_size * 0.48, 0.0, TAU, 18, Color(0.38, 1.0, 0.56, 0.95), 1.8)
	elif not is_friendly:
		canvas.draw_circle(pos, draw_size * 0.44, Color(1.0, 0.24, 0.24, 0.22))
		canvas.draw_arc(pos, draw_size * 0.44, 0.0, TAU, 16, Color(1.0, 0.36, 0.36, 0.85), 1.5)

	var tex := get_sheet(species)
	if tex != null:
		var meta := get_sheet_meta(species)
		var fw := maxf(1.0, float(meta.get("fw", FRAME_W)))
		var fh := maxf(1.0, float(meta.get("fh", FRAME_H)))
		var tw := float(tex.get_width())
		var th := float(tex.get_height())
		var cols := maxi(1, int(round(tw / fw)))
		var rows := maxi(1, int(round(th / fh)))
		var clips: Dictionary = meta.get("clips", {})
		var dir_k := _facing_dir_key(facing)

		var sx := 0.0
		var sy := 0.0
		var clip: Array = []
		var fps := 8.0
		var static_frame := false

		if not clips.is_empty():
			if state == "walk":
				clip = _resolve_clip(clips, ["walk_" + dir_k, "walk_down"])
				fps = 8.0
			elif state == "repair" or state == "build":
				clip = _resolve_clip(clips, ["repair", "fire_" + dir_k, "walk_down"])
				fps = 7.5
			elif state == "fire":
				clip = _resolve_clip(clips, ["fire_" + dir_k, "fire_down", "repair"])
				fps = 7.0
			elif state == "fight" or state == "sabotage":
				if dir_k == "up":
					clip = _resolve_clip(clips, ["punch_up", "shoot_up", "punch_down"])
				elif dir_k == "left":
					clip = _resolve_clip(clips, ["shoot_left", "punch_down", "punch_up"])
				elif dir_k == "right":
					clip = _resolve_clip(clips, ["shoot_right", "punch_down", "punch_up"])
				else:
					clip = _resolve_clip(clips, ["punch_down", "shoot_down", "punch_up"])
				fps = 8.5
			elif state == "man":
				clip = _resolve_clip(clips, ["type_" + dir_k, "type_up", "walk_up"])
				fps = 4.5
			else:
				clip = _resolve_clip(clips, ["walk_" + dir_k, "walk_down"])
				static_frame = true

		if not clip.is_empty():
			var base_col := int(clip[0])
			var base_row := int(clip[1])
			var clen := maxi(1, int(clip[2]))
			var f_idx := 0 if static_frame else posmod(int(floor(maxf(0.0, anim_t) * fps)), clen)
			var c_col := (base_col + f_idx) % cols
			var c_row := mini(rows - 1, base_row + int((base_col + f_idx) / cols))
			sx = float(c_col) * fw
			sy = float(c_row) * fh
		else:
			# 레거시 35×35 폴백(boarder_drone 등)
			var row := 0
			var frame := 0
			if state == "walk":
				row = 1 if (absf(facing.x) > absf(facing.y) and facing.x >= 0.0) else (3 if absf(facing.x) > absf(facing.y) else (0 if facing.y >= 0.0 else 2))
				frame = int(anim_t * 8.0) & 3
			elif state == "repair" or state == "build" or state == "fire":
				row = 4
				frame = int(anim_t * 6.5) & 3
			elif state == "fight" or state == "sabotage":
				row = 5
				frame = int(anim_t * 7.5) & 3
			elif state == "man":
				row = 2
				frame = 0
			sy = float(mini(row, rows - 1)) * fh
			sx = fmod(float(frame) * fw, maxf(fw, tw))

		var src := Rect2(sx, sy, minf(fw, tw), minf(fh, th))
		var tint := Color.WHITE if is_friendly else Color(1.0, 0.56, 0.56)
		canvas.draw_texture_rect_region(tex, Rect2(pos - Vector2(draw_size, draw_size) * 0.5, Vector2(draw_size, draw_size)), src, tint)
	else:
		var sp := species_spec(species)
		var c: Color = sp.get("tint", Color("cfe8ff")) if is_friendly else Color("ff5c5c")
		canvas.draw_circle(pos, draw_size * 0.28, c)
		canvas.draw_arc(pos, draw_size * 0.28, 0.0, TAU, 12, Color.BLACK, 1.4)

	# State spark / combat flash
	if (state == "repair" or state == "build") and fmod(anim_t * 5.0, 1.0) < 0.45:
		canvas.draw_circle(pos + Vector2(draw_size * 0.26, -draw_size * 0.16), 2.6, Color("ffd866", 0.9))
	elif (state == "fight" or state == "sabotage") and fmod(anim_t * 6.0, 1.0) < 0.4:
		canvas.draw_circle(pos + Vector2(draw_size * 0.24, -draw_size * 0.10), 3.0, Color("ff5c5c", 0.92))

	# Crew HP bar above head
	var clamped_hp := clampf(hp_ratio, 0.0, 1.0)
	if clamped_hp < 0.995 or selected or not is_friendly:
		var bw := maxf(18.0, draw_size * 0.76)
		var br := Rect2(pos + Vector2(-bw * 0.5, -draw_size * 0.56), Vector2(bw, 3.6))
		canvas.draw_rect(br, Color(0.06, 0.08, 0.11, 0.92), true)
		var hcol := (Color("56ff84") if clamped_hp > 0.45 else Color("ffae42")) if is_friendly else Color("ff5252")
		canvas.draw_rect(Rect2(br.position, Vector2(bw * clamped_hp, br.size.y)), hcol, true)
