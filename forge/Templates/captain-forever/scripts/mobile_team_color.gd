class_name MobileTeamColor
extends RefCounted
## Armor-paint selection shared by the native shader and optional PNG export.
## Hue selection excludes neutral metal, deep joints, and bright saturated lights.

const SOURCE_COLORS: Dictionary = {
	"beam_walker": "#5967c2", "laser_tracks": "#5967c2", "aegis_tide": "#5c607b",
	"crimson_forge": "#a33631", "harbor_bastion": "#897e50", "ivory_lancer": "#b77332"
}


static func defaults(unit_id: String) -> Dictionary:
	return {"enabled": false, "color": "#4d9dff", "strength": 1.0, "tolerance": 0.10,
		"preview_mask": false, "source_color": str(SOURCE_COLORS.get(unit_id, "#3a70a8")),
		"method": "armor_hue_mask_v1"}


static func normalize(config: Dictionary, previous: Dictionary) -> Dictionary:
	var result: Dictionary = previous.duplicate(true)
	for key: String in ["enabled", "preview_mask"]:
		if config.has(key):
			result[key] = bool(config[key])
	for key: String in ["color", "source_color"]:
		if config.has(key):
			var fallback := Color.from_string(str(previous.get(key, "#4d9dff")), Color("4d9dff"))
			var parsed := Color.from_string(str(config[key]), fallback)
			result[key] = "#" + Color(parsed.r, parsed.g, parsed.b, 1.0).to_html(false)
	if config.has("strength"):
		result["strength"] = clampf(float(config["strength"]), 0.0, 1.0)
	if config.has("tolerance"):
		result["tolerance"] = clampf(float(config["tolerance"]), 0.02, 0.35)
	result["method"] = "armor_hue_mask_v1"
	return result


static func mask_weight(pixel: Color, config: Dictionary) -> float:
	var source := Color.from_string(str(config.get("source_color", "#3a70a8")), Color("3a70a8"))
	var tolerance: float = clampf(float(config.get("tolerance", 0.10)), 0.02, 0.35)
	var hue_distance: float = absf(wrapf(pixel.h - source.h, -0.5, 0.5))
	var hue_weight: float = 1.0 - smoothstep(tolerance * 0.50, tolerance, hue_distance)
	var saturation_weight: float = smoothstep(0.12, 0.28, pixel.s)
	var shadow_weight: float = smoothstep(0.08, 0.20, pixel.v)
	var light_weight: float = 1.0 - smoothstep(0.82, 0.98, pixel.v) * smoothstep(0.55, 0.80, pixel.s)
	return hue_weight * saturation_weight * shadow_weight * light_weight


static func shade_color(pixel: Color, config: Dictionary) -> Color:
	if not bool(config.get("enabled", false)):
		return pixel
	var weight: float = mask_weight(pixel, config)
	if bool(config.get("preview_mask", false)):
		return Color(weight, weight, weight, pixel.a)
	var target := Color.from_string(str(config.get("color", "#4d9dff")), Color("4d9dff"))
	# Preserve source shading and alpha. Near-black paint retains surface detail.
	var dyed := Color.from_hsv(target.h, target.s, pixel.v * maxf(0.12, target.v), pixel.a)
	var result: Color = pixel.lerp(dyed, weight * clampf(float(config.get("strength", 1.0)), 0.0, 1.0))
	result.a = pixel.a
	return result


static func apply_image(source: Image, config: Dictionary) -> Image:
	if source == null:
		return null
	var result: Image = source.duplicate()
	result.convert(Image.FORMAT_RGBA8)
	if not bool(config.get("enabled", false)):
		return result
	for y: int in range(result.get_height()):
		for x: int in range(result.get_width()):
			var pixel: Color = result.get_pixel(x, y)
			if pixel.a > 0.0:
				result.set_pixel(x, y, shade_color(pixel, config))
	return result
